import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { useRouter } from '../../hooks/useRouter';
import { postService } from '../../services/postService';
import { videoService, MAX_VIDEO_SIZE_BYTES, MAX_VIDEO_SIZE_LABEL } from '../../services/videoService';
import { compressImage } from '../../utils/imageUtils';
import { useTranslation } from '../../i18n';
import { 
  ImagePlus,
  Video,
  Smile,
  BarChart2,
  Plus,
  X, 
  Loader2, 
  ArrowRight,
  CheckCircle2,
  Film,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

const FEELINGS = [
  { emoji: '😊', label: 'Happy', labelHi: 'खुश' },
  { emoji: '🤩', label: 'Excited', labelHi: 'उत्साहित' },
  { emoji: '🙏', label: 'Grateful', labelHi: 'आभारी' },
  { emoji: '✨', label: 'Inspired', labelHi: 'प्रेरित' },
  { emoji: '😎', label: 'Chill', labelHi: 'कूल' },
  { emoji: '🇮🇳', label: 'Proud', labelHi: 'गर्वित' },
];

interface CreatePostBoxProps {
  onPostCreated?: () => void;
  className?: string;
}

export const CreatePostBox: React.FC<CreatePostBoxProps> = ({ onPostCreated, className = '' }) => {
  const { currentUser, currentUserProfile } = useApp();
  const { navigate } = useRouter();
  const { isHindi } = useTranslation();

  const [content, setContent] = useState('');
  const [selectedFeeling, setSelectedFeeling] = useState<string | null>(null);
  const [showFeelingPicker, setShowFeelingPicker] = useState(false);

  // Poll builder (2 to 4 options)
  const [showPollBuilder, setShowPollBuilder] = useState(false);
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  
  // Image attachments (Instagram-style up to 10 slides)
  const [images, setImages] = useState<string[]>([]);
  const [activePreviewIndex, setActivePreviewIndex] = useState(0);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Video attachment (Instagram-style gallery pick)
  const [selectedVideoFile, setSelectedVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [uploadStageText, setUploadStageText] = useState<string>('');
  const videoInputRef = useRef<HTMLInputElement>(null);

  // Clean up object URL on unmount or replacement
  useEffect(() => {
    return () => {
      if (videoPreviewUrl) {
        URL.revokeObjectURL(videoPreviewUrl);
      }
    };
  }, [videoPreviewUrl]);

  // Submit state
  const [isPosting, setIsPosting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const activeUser = currentUser || (currentUserProfile?.uid ? {
    uid: currentUserProfile.uid,
    displayName: currentUserProfile.displayName,
    photoURL: currentUserProfile.photoURL,
    email: currentUserProfile.email
  } : null);

  if (!activeUser) {
    return (
      <div className={`bg-white dark:bg-[#121215] border border-slate-200 dark:border-slate-800 rounded-xl p-4 text-center ${className}`}>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-2.5">
          {isHindi ? 'कम्युनिटी पोस्ट, इमेज या वीडियो शेयर करने के लिए साइन इन करें।' : 'Sign in to publish community posts, share photos, or post videos.'}
        </p>
        <button
          onClick={() => navigate('signin')}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer transition-colors"
        >
          {isHindi ? 'साइन इन करें' : 'Sign In'}
        </button>
      </div>
    );
  }

  const handleImageFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    if (images.length + files.length > 10) {
      setStatusMsg({ text: isHindi ? 'आप एक पोस्ट में अधिकतम 10 फ़ोटो जोड़ सकते हैं।' : 'You can attach up to 10 photos per carousel post.', type: 'error' });
      return;
    }

    // Clear selected video or poll if switching to photo post
    if (selectedVideoFile) {
      handleRemoveVideo();
    }
    if (showPollBuilder) {
      setShowPollBuilder(false);
      setPollOptions(['', '']);
    }

    setIsProcessingImage(true);
    setStatusMsg(null);
    try {
      const compressedList: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const compressed = await compressImage(files[i], 1080, 1080, 0.82);
        compressedList.push(compressed);
      }
      setImages(prev => {
        const next = [...prev, ...compressedList].slice(0, 10);
        if (prev.length === 0) setActivePreviewIndex(0);
        return next;
      });
    } catch {
      setStatusMsg({ text: isHindi ? 'इमेज प्रोसेस करने में विफल।' : 'Failed to process image file.', type: 'error' });
    } finally {
      setIsProcessingImage(false);
    }
  };

  const handleRemoveImage = (index: number) => {
    setImages(prev => {
      const next = prev.filter((_, i) => i !== index);
      setActivePreviewIndex(cur => Math.max(0, Math.min(cur, next.length - 1)));
      return next;
    });
  };

  const handleVideoFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('video/')) {
      setStatusMsg({
        text: isHindi ? 'कृपया केवल वैध वीडियो फ़ाइल चुनें।' : 'Please select a valid video file from your gallery.',
        type: 'error'
      });
      return;
    }

    if (file.size > MAX_VIDEO_SIZE_BYTES) {
      setStatusMsg({
        text: isHindi
          ? `कृपया ${MAX_VIDEO_SIZE_LABEL} से कम साइज का वीडियो अपलोड करें।`
          : `Please upload a video smaller than ${MAX_VIDEO_SIZE_LABEL}.`,
        type: 'error'
      });
      return;
    }

    // Replace any selected photos or poll when choosing a video (Instagram-style)
    if (images.length > 0) {
      setImages([]);
    }
    if (showPollBuilder) {
      setShowPollBuilder(false);
      setPollOptions(['', '']);
    }
    if (videoPreviewUrl) {
      URL.revokeObjectURL(videoPreviewUrl);
    }

    setStatusMsg(null);
    setSelectedVideoFile(file);
    setVideoPreviewUrl(URL.createObjectURL(file));
  };

  const handleRemoveVideo = () => {
    if (videoPreviewUrl) {
      URL.revokeObjectURL(videoPreviewUrl);
    }
    setSelectedVideoFile(null);
    setVideoPreviewUrl(null);
    setUploadProgress(0);
    setUploadStageText('');
  };

  const handleTogglePoll = () => {
    setStatusMsg(null);
    setShowPollBuilder(prev => {
      const next = !prev;
      if (next) {
        if (images.length > 0) setImages([]);
        if (selectedVideoFile) handleRemoveVideo();
        setPollOptions(opts => (opts.length >= 2 ? opts : ['', '']));
      } else {
        setPollOptions(['', '']);
      }
      return next;
    });
  };

  const handlePollOptionChange = (index: number, value: string) => {
    setPollOptions(prev => prev.map((opt, idx) => (idx === index ? value : opt)));
  };

  const handleAddPollOption = () => {
    setPollOptions(prev => (prev.length < 4 ? [...prev, ''] : prev));
  };

  const handleRemovePollOption = (index: number) => {
    setPollOptions(prev => (prev.length > 2 ? prev.filter((_, idx) => idx !== index) : prev));
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isPosting) return;

    if (selectedVideoFile && selectedVideoFile.size > MAX_VIDEO_SIZE_BYTES) {
      setStatusMsg({
        text: isHindi
          ? `कृपया ${MAX_VIDEO_SIZE_LABEL} से कम साइज का वीडियो अपलोड करें।`
          : `Please upload a video smaller than ${MAX_VIDEO_SIZE_LABEL}.`,
        type: 'error'
      });
      return;
    }

    const trimmedBase = content.trim();
    const feelingPrefix = selectedFeeling ? `${selectedFeeling} ` : '';
    const finalContent = trimmedBase ? `${feelingPrefix}${trimmedBase}`.trim() : selectedFeeling || '';

    const cleanedPollOptions = showPollBuilder
      ? pollOptions.map(opt => opt.trim()).filter(Boolean)
      : [];

    if (showPollBuilder) {
      if (!finalContent) {
        setStatusMsg({
          text: isHindi ? 'कृपया पोल के लिए अपना सवाल लिखें।' : 'Please ask a question for your poll.',
          type: 'error'
        });
        return;
      }
      if (cleanedPollOptions.length < 2) {
        setStatusMsg({
          text: isHindi ? 'पोल के लिए कम से कम 2 विकल्प लिखें।' : 'Please enter at least 2 poll options.',
          type: 'error'
        });
        return;
      }
    }

    if (!finalContent && images.length === 0 && !selectedVideoFile && !showPollBuilder) {
      setStatusMsg({
        text: isHindi ? 'कृपया पोस्ट में कुछ लिखें, फ़ोटो/वीडियो जोड़ें या पोल बनाएं।' : 'Please write something, attach a photo/video, or create a poll.',
        type: 'error'
      });
      return;
    }

    setIsPosting(true);
    setStatusMsg(null);
    setUploadProgress(0);
    setUploadStageText('');

    try {
      let uploadedVideoUrl: string | undefined = undefined;
      let effectiveType: 'text' | 'image' | 'video' | 'poll' = showPollBuilder
        ? 'poll'
        : images.length > 0
          ? 'image'
          : 'text';

      // 1. Upload Video
      if (selectedVideoFile) {
        effectiveType = 'video';
        setUploadProgress(1);
        setUploadStageText(isHindi ? 'वीडियो अपलोड हो रहा है... 1%' : 'Uploading video... 1%');
        const uploadRes = await videoService.uploadVideo(
          selectedVideoFile,
          (progress) => {
            setUploadProgress((prev) => {
              const next = Math.max(prev, Math.min(100, progress));
              setUploadStageText(
                next >= 100
                  ? (isHindi ? 'वीडियो प्रोसेस हो रहा है...' : 'Processing video...')
                  : (isHindi ? `वीडियो अपलोड हो रहा है... ${next}%` : `Uploading video... ${next}%`)
              );
              return next;
            });
          },
          { allowMultiPart: false }
        );
        uploadedVideoUrl = uploadRes.videoUrl;
      }

      // 2. Upload Photos in parallel (Strictly prevents large Base64 in Firestore & cuts wait time)
      let uploadedImageUrls: string[] = [];
      if (effectiveType === 'image' && images.length > 0) {
        setUploadStageText(isHindi ? 'फोटो अपलोड हो रही है...' : 'Uploading photos...');
        const progressByIndex = new Array<number>(images.length).fill(0);
        uploadedImageUrls = await Promise.all(
          images.map(async (imgItem, idx) => {
            if (imgItem.startsWith('http://') || imgItem.startsWith('https://')) {
              progressByIndex[idx] = 100;
              return imgItem;
            }
            const cloudUrl = await postService.uploadPostMedia(imgItem, false, (pct) => {
              progressByIndex[idx] = pct;
              const avgPct = Math.round(
                progressByIndex.reduce((sum, val) => sum + val, 0) / images.length
              );
              setUploadProgress(avgPct);
              setUploadStageText(
                isHindi
                  ? `फोटो अपलोड हो रही है... ${avgPct}%`
                  : `Uploading ${images.length > 1 ? `${images.length} photos` : 'photo'}... ${avgPct}%`
              );
            });
            progressByIndex[idx] = 100;
            return cloudUrl;
          })
        );
      }

      await postService.createPost({
        authorId: activeUser.uid,
        authorUsername: currentUserProfile?.username || (activeUser.displayName ? activeUser.displayName.trim().replace(/\s+/g, '').toLowerCase() : '') || activeUser.email?.split('@')[0] || activeUser.uid,
        authorDisplayName: currentUserProfile?.displayName || activeUser.displayName || currentUserProfile?.username || activeUser.email?.split('@')[0] || 'SocialIndia User',
        authorPhotoURL: currentUserProfile?.photoURL || activeUser.photoURL || '',
        authorRole: currentUserProfile?.role || 'user',
        content: finalContent,
        postType: effectiveType,
        images: effectiveType === 'image' && uploadedImageUrls.length > 0 ? uploadedImageUrls : undefined,
        videoUrl: effectiveType === 'video' ? uploadedVideoUrl : undefined,
        pollOptions: effectiveType === 'poll' ? cleanedPollOptions : undefined,
      });

      setStatusMsg({
        text: isHindi ? '🎉 पोस्ट सफलतापूर्वक प्रकाशित और सिंक हो गई!' : '🎉 Post published & synced to cloud successfully!',
        type: 'success'
      });
      setTimeout(() => setStatusMsg(null), 4000);
      
      // Reset form
      setContent('');
      setImages([]);
      handleRemoveVideo();
      setSelectedFeeling(null);
      setShowFeelingPicker(false);
      setShowPollBuilder(false);
      setPollOptions(['', '']);

      onPostCreated?.();
    } catch (err: any) {
      console.error('Community post publish failed:', err);
      const errorMsg = typeof err?.message === 'string' && err.message ? err.message : '';
      const errorCode = typeof err?.code === 'string' ? err.code : '';
      setStatusMsg({
        text: isHindi
          ? `पोस्ट सेव करने में त्रुटि हुई। ${errorMsg || errorCode}`.trim()
          : `Error saving post. ${errorMsg || errorCode}`.trim(),
        type: 'error'
      });
    } finally {
      setIsPosting(false);
      setUploadProgress(0);
      setUploadStageText('');
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`bg-white dark:bg-[#121215] rounded-xl px-4 py-3.5 sm:px-5 sm:py-4 border border-slate-200 dark:border-slate-800 ${className}`}
    >
      {/* Hidden file input for images */}
      <input 
        type="file"
        ref={fileInputRef}
        onChange={handleImageFileSelect}
        onClick={(e) => { (e.target as HTMLInputElement).value = ''; }}
        accept="image/*"
        multiple
        disabled={isPosting}
        className="hidden"
      />

      {/* Hidden file input for device gallery videos */}
      <input
        type="file"
        ref={videoInputRef}
        onChange={handleVideoFileSelect}
        onClick={(e) => { (e.target as HTMLInputElement).value = ''; }}
        accept="video/*"
        disabled={isPosting}
        className="hidden"
      />

      {/* Clean Editorial Text Input */}
      <textarea
        id="community-post-input"
        rows={2}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        disabled={isPosting}
        placeholder={
          showPollBuilder
            ? (isHindi ? 'अपना पोल सवाल पूछें...' : 'Ask a question for your poll...')
            : (isHindi ? 'फोटो, वीडियो या पोल शेयर करें...' : 'Write a caption, ask a poll question, or share photos & videos...')
        }
        className="w-full resize-none rounded-xl bg-slate-50 dark:bg-[#1a1a20] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-blue-500 dark:focus:border-blue-400 transition-colors"
      />

      {/* Selected Feeling Tag */}
      {selectedFeeling && (
        <div className="mt-2.5 flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs font-medium border border-amber-200/80 dark:border-amber-800/50">
            <span>{selectedFeeling}</span>
            <button
              type="button"
              onClick={() => setSelectedFeeling(null)}
              className="hover:text-amber-950 dark:hover:text-white cursor-pointer"
              aria-label="Remove feeling"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </span>
        </div>
      )}

      {/* Feeling Picker Row */}
      {showFeelingPicker && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 p-2.5 rounded-xl bg-slate-50 dark:bg-[#18181d] border border-slate-200 dark:border-slate-800">
          {FEELINGS.map((f) => {
            const tag = `${f.emoji} ${isHindi ? f.labelHi : f.label}`;
            const active = selectedFeeling === tag;
            return (
              <button
                key={f.label}
                type="button"
                onClick={() => {
                  setSelectedFeeling(active ? null : tag);
                  setShowFeelingPicker(false);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700'
                    : 'bg-white dark:bg-[#121215] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700'
                }`}
              >
                {tag}
              </button>
            );
          })}
        </div>
      )}

      {/* Poll Builder UI (2 to 4 Options) */}
      {showPollBuilder && (
        <div className="mt-3 p-3.5 rounded-xl bg-slate-50 dark:bg-[#18181d] border border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <BarChart2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              {isHindi ? 'पोल विकल्प जोड़ें' : 'Poll options'}
            </span>
            <button
              type="button"
              onClick={() => {
                setShowPollBuilder(false);
                setPollOptions(['', '']);
              }}
              disabled={isPosting}
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer transition-colors"
              title={isHindi ? 'पोल हटाएं' : 'Remove poll'}
              aria-label={isHindi ? 'पोल हटाएं' : 'Remove poll'}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-2">
            {pollOptions.map((optionText, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-md bg-white dark:bg-[#121215] border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0 tabular-nums">
                  {idx + 1}
                </span>
                <input
                  type="text"
                  value={optionText}
                  onChange={(e) => handlePollOptionChange(idx, e.target.value)}
                  disabled={isPosting}
                  maxLength={80}
                  placeholder={isHindi ? `विकल्प ${idx + 1}` : `Option ${idx + 1}`}
                  className="flex-1 rounded-lg bg-white dark:bg-[#121215] border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-500 dark:focus:border-blue-400 transition-colors"
                />
                {pollOptions.length > 2 && (
                  <button
                    type="button"
                    onClick={() => handleRemovePollOption(idx)}
                    disabled={isPosting}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer transition-colors shrink-0"
                    title={isHindi ? 'विकल्प हटाएं' : 'Remove option'}
                    aria-label={isHindi ? 'विकल्प हटाएं' : 'Remove option'}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between pt-1">
            {pollOptions.length < 4 ? (
              <button
                type="button"
                onClick={handleAddPollOption}
                disabled={isPosting}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 px-2.5 py-1.5 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isHindi ? 'विकल्प जोड़ें' : 'Add option'}</span>
              </button>
            ) : (
              <span className="text-[11px] font-medium text-slate-400">
                {isHindi ? 'अधिकतम 4 विकल्प पूरे हुए' : 'Maximum 4 options added'}
              </span>
            )}
            <span className="text-[11px] text-slate-400 tabular-nums">
              {pollOptions.length}/4
            </span>
          </div>
        </div>
      )}

      {/* Uncropped Instagram-Style Image Carousel Preview */}
      {images.length > 0 && (
        <div className="mt-3">
          <div className="relative rounded-xl overflow-hidden bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-slate-800">
            <img
              src={images[Math.min(activePreviewIndex, images.length - 1)]}
              alt={`Attachment ${activePreviewIndex + 1}`}
              className="block mx-auto w-full h-auto max-h-[380px] object-contain"
            />

            {images.length > 1 && (
              <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-black/70 text-white text-[11px] font-semibold tabular-nums">
                {Math.min(activePreviewIndex, images.length - 1) + 1} / {images.length}
              </div>
            )}

            <button
              type="button"
              onClick={() => handleRemoveImage(Math.min(activePreviewIndex, images.length - 1))}
              disabled={isPosting}
              className="absolute top-2.5 right-2.5 h-8 w-8 flex items-center justify-center bg-black/70 hover:bg-rose-600 text-white rounded-full transition-colors cursor-pointer"
              title={isHindi ? 'फ़ोटो हटाएं' : 'Remove photo'}
            >
              <X className="w-4 h-4" />
            </button>

            {images.length > 1 && activePreviewIndex > 0 && (
              <button
                type="button"
                onClick={() => setActivePreviewIndex((idx) => Math.max(0, idx - 1))}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 h-9 w-9 flex items-center justify-center rounded-full bg-black/65 hover:bg-black/85 text-white transition-colors cursor-pointer"
                aria-label={isHindi ? 'पिछली फ़ोटो' : 'Previous photo'}
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}

            {images.length > 1 && activePreviewIndex < images.length - 1 && (
              <button
                type="button"
                onClick={() => setActivePreviewIndex((idx) => Math.min(images.length - 1, idx + 1))}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 h-9 w-9 flex items-center justify-center rounded-full bg-black/65 hover:bg-black/85 text-white transition-colors cursor-pointer"
                aria-label={isHindi ? 'अगली फ़ोटो' : 'Next photo'}
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>

          {images.length > 1 && (
            <div className="mt-2 flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
              {images.map((img, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setActivePreviewIndex(idx)}
                  className={`relative h-12 w-12 shrink-0 rounded-lg overflow-hidden border transition-all cursor-pointer bg-slate-100 dark:bg-zinc-900 ${
                    idx === activePreviewIndex
                      ? 'border-blue-600 ring-2 ring-blue-500/30'
                      : 'border-slate-200 dark:border-slate-800 opacity-70 hover:opacity-100'
                  }`}
                >
                  <img src={img} alt={`Slide ${idx + 1}`} className="w-full h-full object-contain" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Uncropped Video Preview Card */}
      {videoPreviewUrl && selectedVideoFile && (
        <div className="mt-3 relative rounded-xl overflow-hidden bg-black border border-slate-200 dark:border-slate-800">
          <video
            src={videoPreviewUrl}
            controls
            playsInline
            muted
            className="block mx-auto w-full h-auto max-h-[380px] object-contain bg-black"
          />
          {!isPosting && (
            <button
              type="button"
              onClick={handleRemoveVideo}
              className="absolute top-2.5 right-2.5 h-8 w-8 flex items-center justify-center bg-black/75 hover:bg-rose-600 text-white rounded-full transition-colors cursor-pointer"
              title={isHindi ? 'वीडियो हटाएं' : 'Remove video'}
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <div className="px-3 py-2 bg-[#111114] text-slate-200 text-xs flex items-center justify-between gap-2 border-t border-white/10">
            <span className="flex items-center gap-1.5 truncate font-medium">
              <Film className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span className="truncate">{selectedVideoFile.name}</span>
            </span>
            <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
              {(selectedVideoFile.size / (1024 * 1024)).toFixed(1)} MB
            </span>
          </div>
        </div>
      )}

      {/* Upload Progress Bar */}
      {isPosting && (selectedVideoFile || images.length > 0) && uploadStageText && (
        <div className="mt-3 p-3 rounded-xl bg-slate-50 dark:bg-[#18181d] border border-slate-200 dark:border-slate-800 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
            <span>{uploadStageText}</span>
            <span className="tabular-nums">{uploadProgress}%</span>
          </div>
          <progress
            value={Math.max(4, uploadProgress)}
            max={100}
            className="block w-full h-1.5 rounded-full overflow-hidden appearance-none bg-slate-200 dark:bg-slate-700 [&::-webkit-progress-bar]:bg-slate-200 dark:[&::-webkit-progress-bar]:bg-slate-700 [&::-webkit-progress-value]:bg-blue-600 [&::-moz-progress-bar]:bg-blue-600"
          />
        </div>
      )}

      {/* Divider + Bottom Action Bar */}
      <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
        {/* Left Action Items */}
        <div className="flex items-center gap-3 sm:gap-5">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isProcessingImage || isPosting}
            className="flex items-center gap-1.5 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer py-1.5 px-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/70 disabled:opacity-50"
          >
            {isProcessingImage ? (
              <Loader2 className="w-4 h-4 animate-spin text-emerald-600 shrink-0" />
            ) : (
              <ImagePlus className="w-4 h-4 text-[#16a34a] shrink-0" />
            )}
            <span>{isHindi ? 'फोटो' : 'Photo'}</span>
          </button>

          <button
            type="button"
            onClick={() => videoInputRef.current?.click()}
            disabled={isPosting}
            className="flex items-center gap-1.5 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer py-1.5 px-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/70 disabled:opacity-50"
          >
            <Video className="w-4 h-4 text-[#ef4444] shrink-0" />
            <span>{isHindi ? 'वीडियो' : 'Video'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowFeelingPicker(prev => !prev)}
            disabled={isPosting}
            className="flex items-center gap-1.5 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer py-1.5 px-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/70 disabled:opacity-50"
          >
            <Smile className="w-4 h-4 text-[#f59e0b] shrink-0" />
            <span>{isHindi ? 'फीलिंग' : 'Feeling'}</span>
          </button>

          <button
            type="button"
            onClick={handleTogglePoll}
            disabled={isPosting}
            className={`flex items-center gap-1.5 text-xs sm:text-sm font-medium transition-colors cursor-pointer py-1.5 px-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/70 disabled:opacity-50 ${
              showPollBuilder
                ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400'
                : 'text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white'
            }`}
          >
            <BarChart2 className="w-4 h-4 text-[#2563eb] shrink-0" />
            <span>{isHindi ? 'पोल' : 'Poll'}</span>
          </button>
        </div>

        {/* Right Submit Button */}
        <button
          type="submit"
          disabled={isPosting}
          className="px-4 py-2 bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-200 text-white dark:text-slate-950 rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-1.5 cursor-pointer transition-colors active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed shrink-0"
        >
          {isPosting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{isHindi ? 'पोस्ट...' : 'Posting...'}</span>
            </>
          ) : (
            <>
              <span>{isHindi ? 'पोस्ट' : 'Share'}</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </div>

      {/* Inline Feedback Banner */}
      {statusMsg && (
        <div className={`mt-3 p-3 rounded-xl text-xs font-semibold flex items-center gap-2 ${
          statusMsg.type === 'success' 
            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800' 
            : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800'
        }`}>
          {statusMsg.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" /> : <X className="w-4 h-4 shrink-0 text-rose-500" />}
          <span className="flex-1">{statusMsg.text}</span>
        </div>
      )}
    </form>
  );
};
