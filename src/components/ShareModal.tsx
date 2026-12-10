import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Link2,
  Loader2,
  Mail,
  MessageCircle,
  Send,
  Share2,
  X
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useRouter } from '../hooks/useRouter';
import { useTranslation } from '../i18n';
import { downloadService } from '../services/downloadService';
import { paidVideoService } from '../services/paidVideoService';
import { postService } from '../services/postService';
import { videoService } from '../services/videoService';
import { Video } from '../types';

export const OPEN_SHARE_MODAL_EVENT = 'socialindia:open-share-modal';

export interface ShareModalPayload {
  url: string;
  title?: string;
  description?: string;
  thumbnailUrl?: string;
  startTimeSeconds?: number;
  mediaType?: 'video' | 'clip' | 'channel' | 'playlist' | 'post';
  videoId?: string;
  videoUrl?: string;
  isShort?: boolean;
  isPaid?: boolean;
  creatorId?: string;
  creatorUsername?: string;
  creatorDisplayName?: string;
}

export function openShareModal(payload: ShareModalPayload): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<ShareModalPayload>(OPEN_SHARE_MODAL_EVENT, { detail: payload }));
}

function extractVideoIdFromUrl(rawUrl: string): string | undefined {
  if (!rawUrl) return undefined;
  const match = rawUrl.match(/\/(?:watch|shorts|clips)\/([^/?#]+)/i);
  if (match && match[1]) {
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  }
  return undefined;
}

function formatTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function appendTimeParam(rawUrl: string, seconds: number): string {
  if (!seconds || seconds <= 0) return rawUrl;
  const cleanSec = Math.floor(seconds);
  const hashIdx = rawUrl.indexOf('#');
  if (hashIdx >= 0) {
    const base = rawUrl.slice(0, hashIdx);
    const hash = rawUrl.slice(hashIdx);
    const qIdx = hash.indexOf('?');
    if (qIdx >= 0) {
      const hashPath = hash.slice(0, qIdx);
      const params = new URLSearchParams(hash.slice(qIdx + 1));
      params.set('t', String(cleanSec));
      return `${base}${hashPath}?${params.toString()}`;
    }
    return `${base}${hash}?t=${cleanSec}`;
  }
  try {
    const u = new URL(rawUrl);
    u.searchParams.set('t', String(cleanSec));
    return u.toString();
  } catch {
    const sep = rawUrl.includes('?') ? '&' : '?';
    return `${rawUrl}${sep}t=${cleanSec}`;
  }
}

export const ShareModal: React.FC = () => {
  const { currentUser, currentUserProfile, addToast } = useApp();
  const { navigate } = useRouter();
  const { isHindi } = useTranslation();
  const [payload, setPayload] = useState<ShareModalPayload | null>(null);
  const [includeStartTime, setIncludeStartTime] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showExploreComposer, setShowExploreComposer] = useState(false);
  const [exploreCaption, setExploreCaption] = useState('');
  const [sharingToExplore, setSharingToExplore] = useState(false);
  const [isDownloaded, setIsDownloaded] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const captionRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const handleOpen = (e: Event) => {
      const detail = (e as CustomEvent<ShareModalPayload>).detail;
      if (!detail?.url) return;
      setPayload(detail);
      setIncludeStartTime(false);
      setCopied(false);
      setShowExploreComposer(false);
      setExploreCaption('');
      setSharingToExplore(false);
      setIsDownloaded(false);
      setDownloadProgress(null);
    };
    window.addEventListener(OPEN_SHARE_MODAL_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_SHARE_MODAL_EVENT, handleOpen);
  }, []);

  useEffect(() => {
    if (!payload) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPayload(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [payload]);

  useEffect(() => {
    if (showExploreComposer) {
      const t = window.setTimeout(() => captionRef.current?.focus(), 60);
      return () => window.clearTimeout(t);
    }
  }, [showExploreComposer]);

  const startSeconds = useMemo(() => {
    const raw = Number(payload?.startTimeSeconds || 0);
    return Number.isFinite(raw) && raw >= 5 ? Math.floor(raw) : 0;
  }, [payload?.startTimeSeconds]);

  const finalUrl = useMemo(() => {
    if (!payload?.url) return '';
    return includeStartTime && startSeconds > 0
      ? appendTimeParam(payload.url, startSeconds)
      : payload.url;
  }, [payload?.url, includeStartTime, startSeconds]);

  const candidateVideoId = useMemo(() => {
    if (!payload) return undefined;
    return payload.videoId || extractVideoIdFromUrl(payload.url);
  }, [payload]);

  useEffect(() => {
    if (!payload || (payload.mediaType !== 'video' && payload.mediaType !== 'clip') || !candidateVideoId) {
      setIsDownloaded(false);
      setDownloadProgress(null);
      return;
    }

    let cancelled = false;
    downloadService
      .isDownloaded(candidateVideoId)
      .then((saved) => {
        if (!cancelled) setIsDownloaded(saved);
      })
      .catch(() => {});

    const syncActive = (items: ReturnType<typeof downloadService.getActiveDownloads>) => {
      if (cancelled) return;
      const active = items.find((item) => item.videoId === candidateVideoId);
      if (!active) return;
      if (active.status === 'downloading') {
        setDownloadProgress(active.progress);
      } else if (active.status === 'completed') {
        setDownloadProgress(null);
        setIsDownloaded(true);
      } else if (active.status === 'error') {
        setDownloadProgress(null);
      }
    };

    syncActive(downloadService.getActiveDownloads());
    const unsubscribe = downloadService.subscribeDownloads(syncActive);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [payload, candidateVideoId]);

  if (!payload) return null;

  const shareTitle = (payload.title || 'SocialIndia').trim();
  const shareText = payload.description
    ? `${shareTitle} — ${payload.description.slice(0, 100)}`
    : shareTitle;

  const isShareableToExplore =
    payload.mediaType === 'video' || payload.mediaType === 'clip';

  const handleOpenExploreComposer = () => {
    if (!currentUser) {
      addToast(
        isHindi ? 'एक्सप्लोर पर शेयर करने के लिए कृपया साइन इन करें।' : 'Please sign in to share to Explore.',
        'info'
      );
      setPayload(null);
      navigate('signin');
      return;
    }
    setShowExploreComposer((prev) => !prev);
  };

  const handleConfirmShareToExplore = async () => {
    if (!currentUser || sharingToExplore) {
      if (!currentUser) {
        addToast(
          isHindi ? 'एक्सप्लोर पर शेयर करने के लिए कृपया साइन इन करें।' : 'Please sign in to share to Explore.',
          'info'
        );
        setPayload(null);
        navigate('signin');
      }
      return;
    }

    setSharingToExplore(true);
    try {
      const candidateVideoId = payload.videoId || extractVideoIdFromUrl(payload.url);
      let resolvedVideoUrl = payload.videoUrl?.trim() || '';
      let resolvedThumbUrl = payload.thumbnailUrl?.trim() || '';
      let resolvedTitle = shareTitle;
      let resolvedIsShort = Boolean(payload.isShort || payload.mediaType === 'clip');
      let resolvedIsPaid = Boolean(payload.isPaid);
      let resolvedCreatorId = payload.creatorId || '';
      let resolvedCreatorUsername = payload.creatorUsername || '';
      let resolvedCreatorDisplayName = payload.creatorDisplayName || '';

      if ((!resolvedVideoUrl || !resolvedCreatorUsername) && candidateVideoId) {
        const fetched =
          videoService.getCachedVideo(candidateVideoId) ||
          (await videoService.getVideo(candidateVideoId));
        if (fetched) {
          resolvedVideoUrl = resolvedVideoUrl || fetched.videoUrl || '';
          resolvedThumbUrl = resolvedThumbUrl || fetched.thumbnailUrl || '';
          resolvedTitle = resolvedTitle || fetched.title || '';
          resolvedIsShort = fetched.isShort ?? resolvedIsShort;
          resolvedIsPaid = Boolean(fetched.isPaid);
          resolvedCreatorId = resolvedCreatorId || fetched.creatorId || '';
          resolvedCreatorUsername = resolvedCreatorUsername || fetched.creatorUsername || '';
          resolvedCreatorDisplayName = resolvedCreatorDisplayName || fetched.creatorDisplayName || '';
        }
      }

      if (resolvedIsPaid && resolvedCreatorId && resolvedCreatorId !== currentUser.uid) {
        addToast(
          isHindi ? 'पेड वीडियो को एक्सप्लोर पर शेयर नहीं किया जा सकता।' : 'Paid videos cannot be shared directly to Explore.',
          'info'
        );
        return;
      }

      if (!resolvedVideoUrl) {
        addToast(
          isHindi ? 'इस वीडियो का प्लेबैक लिंक उपलब्ध नहीं है।' : 'Video source is unavailable for Explore sharing.',
          'error'
        );
        return;
      }

      const activeUsername =
        currentUserProfile?.username ||
        (currentUser.displayName ? currentUser.displayName.trim().replace(/\s+/g, '').toLowerCase() : '') ||
        currentUser.email?.split('@')[0] ||
        currentUser.uid;
      const activeDisplayName =
        currentUserProfile?.displayName ||
        currentUser.displayName ||
        activeUsername ||
        'SocialIndia User';

      await postService.createPost({
        authorId: currentUser.uid,
        authorUsername: activeUsername,
        authorDisplayName: activeDisplayName,
        authorPhotoURL: currentUserProfile?.photoURL || currentUser.photoURL || '',
        authorRole: currentUserProfile?.role || 'user',
        content: exploreCaption.trim() || resolvedTitle,
        postType: 'video',
        videoUrl: resolvedVideoUrl,
        videoThumbnailUrl: resolvedThumbUrl || undefined,
        sharedVideoId: candidateVideoId || undefined,
        sharedMediaType: resolvedIsShort ? 'clip' : 'video',
        originalCreatorUsername: resolvedCreatorUsername || undefined,
        originalCreatorDisplayName: resolvedCreatorDisplayName || undefined,
      });

      addToast(
        isHindi ? 'वीडियो एक्सप्लोर पर शेयर हो गया!' : 'Shared to Explore feed!',
        'success'
      );
      setPayload(null);
    } catch (err: any) {
      addToast(
        err?.message || (isHindi ? 'एक्सप्लोर पर शेयर नहीं हो सका।' : 'Could not share to Explore.'),
        'error'
      );
    } finally {
      setSharingToExplore(false);
    }
  };

  const handleDownloadFromShare = async () => {
    if (downloadProgress !== null) return;
    if (!candidateVideoId && !payload.videoUrl) {
      addToast(
        isHindi ? 'डाउनलोड के लिए वीडियो स्रोत उपलब्ध नहीं है।' : 'Video source is unavailable for download.',
        'error'
      );
      return;
    }

    try {
      let targetVideo: Video | null = candidateVideoId
        ? videoService.getCachedVideo(candidateVideoId) || (await videoService.getVideo(candidateVideoId))
        : null;

      if (!targetVideo && payload.videoUrl) {
        const now = new Date().toISOString();
        targetVideo = {
          videoId: candidateVideoId || `dl_${Date.now()}`,
          title: shareTitle,
          description: payload.description || '',
          videoUrl: payload.videoUrl,
          thumbnailUrl: payload.thumbnailUrl || '',
          duration: 0,
          creatorId: payload.creatorId || '',
          creatorUsername: payload.creatorUsername || '',
          creatorDisplayName: payload.creatorDisplayName || '',
          creatorPhotoURL: '',
          category: 'General',
          tags: [],
          visibility: 'public',
          viewsCount: 0,
          likesCount: 0,
          commentsCount: 0,
          sharesCount: 0,
          isShort: Boolean(payload.isShort || payload.mediaType === 'clip'),
          isPaid: Boolean(payload.isPaid),
          status: 'published',
          createdAt: now,
          updatedAt: now,
        };
      }

      if (!targetVideo || !targetVideo.videoUrl) {
        addToast(
          isHindi ? 'इस वीडियो का डाउनलोड लिंक उपलब्ध नहीं है।' : 'Video stream is unavailable for download.',
          'error'
        );
        return;
      }

      if (
        targetVideo.isPaid &&
        (targetVideo.price || 0) > 0 &&
        currentUser?.uid !== targetVideo.creatorId &&
        currentUserProfile?.role !== 'admin'
      ) {
        const unlocked = currentUser?.uid
          ? await paidVideoService.hasUserPurchasedVideo(currentUser.uid, targetVideo.videoId).catch(() => false)
          : false;
        if (!unlocked) {
          addToast(
            isHindi ? 'डाउनलोड करने से पहले इस पेड वीडियो को अनलॉक करें।' : 'Unlock this paid video before downloading.',
            'info'
          );
          return;
        }
      }

      if (isDownloaded) {
        const offlineRecord = await downloadService.getDownloadedVideo(targetVideo.videoId);
        addToast(
          isHindi ? 'MP4 डिवाइस में सहेजा जा रहा है...' : 'Saving MP4 to device...',
          'info'
        );
        await downloadService.exportToDevice(offlineRecord || targetVideo);
        return;
      }

      setDownloadProgress(1);
      addToast(
        targetVideo.isShort
          ? (isHindi ? 'क्लिप ऑफ़लाइन देखने के लिए डाउनलोड हो रही है...' : 'Downloading Clip for offline viewing...')
          : (isHindi ? 'वीडियो ऑफ़लाइन देखने के लिए डाउनलोड हो रहा है...' : 'Downloading video for offline viewing...'),
        'info'
      );

      await downloadService.downloadVideo(targetVideo, (pct) => {
        setDownloadProgress(pct);
      });

      setIsDownloaded(true);
      setDownloadProgress(null);
      addToast(
        targetVideo.isShort
          ? (isHindi ? 'क्लिप डाउनलोड हो गई!' : 'Clip saved to Downloads!')
          : (isHindi ? 'वीडियो डाउनलोड हो गया!' : 'Video saved to Downloads!'),
        'success'
      );
    } catch (err: any) {
      setDownloadProgress(null);
      addToast(
        err?.message || (isHindi ? 'वीडियो डाउनलोड नहीं हो सका।' : 'Could not download this video.'),
        'error'
      );
    }
  };

  const handleCopyLink = async () => {
    if (!finalUrl) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(finalUrl);
      } else if (inputRef.current) {
        inputRef.current.select();
        document.execCommand('copy');
      }
      setCopied(true);
      addToast(isHindi ? 'लिंक क्लिपबोर्ड पर कॉपी हो गया!' : 'Link copied to clipboard!', 'success');
      setTimeout(() => setCopied(false), 2200);
    } catch {
      if (inputRef.current) {
        inputRef.current.select();
        try {
          document.execCommand('copy');
          setCopied(true);
          addToast(isHindi ? 'लिंक क्लिपबोर्ड पर कॉपी हो गया!' : 'Link copied to clipboard!', 'success');
          setTimeout(() => setCopied(false), 2200);
        } catch {
          addToast(isHindi ? 'लिंक कॉपी नहीं हो सका।' : 'Could not copy link.', 'error');
        }
      }
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator === 'undefined' || !navigator.share) return;
    try {
      await navigator.share({
        title: shareTitle,
        text: shareText,
        url: finalUrl,
      });
    } catch {
      // User cancelled native share sheet
    }
  };

  const encodedUrl = encodeURIComponent(finalUrl);
  const encodedText = encodeURIComponent(`${shareTitle} ${finalUrl}`);
  const encodedTitle = encodeURIComponent(shareTitle);

  const shareTargets = [
    {
      id: 'whatsapp',
      label: 'WhatsApp',
      href: `https://wa.me/?text=${encodedText}`,
      bgClass: 'bg-[#25D366] text-white',
      icon: <MessageCircle className="w-5 h-5" />,
    },
    {
      id: 'telegram',
      label: 'Telegram',
      href: `https://t.me/share/url?url=${encodedUrl}&text=${encodedTitle}`,
      bgClass: 'bg-[#229ED9] text-white',
      icon: <Send className="w-5 h-5" />,
    },
    {
      id: 'x',
      label: 'X',
      href: `https://twitter.com/intent/tweet?text=${encodedTitle}&url=${encodedUrl}`,
      bgClass: 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900',
      icon: <span className="text-base font-black leading-none">𝕏</span>,
    },
    {
      id: 'facebook',
      label: 'Facebook',
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
      bgClass: 'bg-[#1877F2] text-white',
      icon: <span className="text-lg font-black leading-none">f</span>,
    },
    {
      id: 'email',
      label: isHindi ? 'ईमेल' : 'Email',
      href: `mailto:?subject=${encodedTitle}&body=${encodeURIComponent(`${shareTitle}\n\n${finalUrl}`)}`,
      bgClass: 'bg-slate-600 text-white',
      icon: <Mail className="w-5 h-5" />,
    },
  ];

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in"
      onClick={() => setPayload(null)}
      role="dialog"
      aria-modal="true"
      aria-label={isHindi ? 'शेयर करें' : 'Share'}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[460px] bg-white dark:bg-[#212121] border border-slate-200 dark:border-white/10 rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden text-slate-900 dark:text-white animate-zoom-in"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-slate-100 dark:border-white/10">
          <h3 className="text-base font-extrabold tracking-tight">
            {isHindi ? 'शेयर करें' : 'Share'}
          </h3>
          <button
            type="button"
            onClick={() => setPayload(null)}
            className="p-1.5 rounded-full text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
            aria-label={isHindi ? 'बंद करें' : 'Close'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Compact Title / Preview Strip */}
          {shareTitle && (
            <div className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-100 dark:border-white/10">
              {payload.thumbnailUrl ? (
                <img
                  src={payload.thumbnailUrl}
                  alt={shareTitle}
                  referrerPolicy="no-referrer"
                  className="w-14 h-9 rounded-lg object-cover shrink-0 bg-slate-200 dark:bg-slate-800"
                />
              ) : (
                <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <Link2 className="w-4 h-4" />
                </div>
              )}
              <p className="text-xs font-bold text-slate-800 dark:text-slate-100 line-clamp-2 leading-snug">
                {shareTitle}
              </p>
            </div>
          )}

          {/* Horizontal Circular Share Targets (Explore & Download first for Videos & Clips) */}
          <div className="flex items-start gap-4 overflow-x-auto pb-1 scrollbar-none">
            {isShareableToExplore && (
              <>
                <button
                  type="button"
                  onClick={handleOpenExploreComposer}
                  className="flex flex-col items-center gap-1.5 shrink-0 w-14 group cursor-pointer"
                >
                  <div
                    className={`w-12 h-12 rounded-full flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform bg-[#065fd4] [background-image:linear-gradient(to_top_right,#065fd4,#0284c7)] text-white ${
                      showExploreComposer ? 'ring-2 ring-offset-2 ring-[#065fd4] dark:ring-offset-[#212121]' : ''
                    }`}
                  >
                    <Compass className="w-5 h-5 text-white shrink-0" aria-hidden="true" />
                  </div>
                  <span className="text-[11px] font-bold text-[#065fd4] dark:text-blue-400 text-center truncate w-full">
                    {isHindi ? 'एक्सप्लोर' : 'Explore'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadFromShare}
                  disabled={downloadProgress !== null}
                  className="flex flex-col items-center gap-1.5 shrink-0 w-14 group cursor-pointer disabled:cursor-wait"
                  title={
                    isDownloaded
                      ? (isHindi ? 'डिवाइस में सहेजें' : 'Save MP4 to device')
                      : (isHindi ? 'ऑफ़लाइन डाउनलोड करें' : 'Download offline')
                  }
                >
                  <div
                    className={`w-12 h-12 rounded-full flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform border ${
                      isDownloaded
                        ? 'bg-emerald-600 text-white border-emerald-500'
                        : 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-800 dark:border-white/20'
                    }`}
                  >
                    {downloadProgress !== null ? (
                      <Loader2 className="w-5 h-5 animate-spin shrink-0" aria-hidden="true" />
                    ) : isDownloaded ? (
                      <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                    ) : (
                      <ArrowDownToLine className="w-5 h-5 shrink-0" aria-hidden="true" />
                    )}
                  </div>
                  <span
                    className={`text-[11px] font-bold text-center truncate w-full tabular-nums ${
                      isDownloaded ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {downloadProgress !== null
                      ? `${downloadProgress}%`
                      : isDownloaded
                        ? (isHindi ? 'सहेजा गया' : 'Saved')
                        : (isHindi ? 'डाउनलोड' : 'Download')}
                  </span>
                </button>
              </>
            )}

            {shareTargets.map((target) => (
              <a
                key={target.id}
                href={target.href}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-col items-center gap-1.5 shrink-0 w-14 group cursor-pointer"
              >
                <div className={`w-12 h-12 rounded-full flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform ${target.bgClass}`}>
                  {target.icon}
                </div>
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 text-center truncate w-full">
                  {target.label}
                </span>
              </a>
            ))}

            {canNativeShare && (
              <button
                type="button"
                onClick={handleNativeShare}
                className="flex flex-col items-center gap-1.5 shrink-0 w-14 group cursor-pointer"
              >
                <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-white/10 text-slate-800 dark:text-white flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform border border-slate-200 dark:border-white/15">
                  <Share2 className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 text-center truncate w-full">
                  {isHindi ? 'अन्य' : 'More'}
                </span>
              </button>
            )}
          </div>

          {/* Inline Share-to-Explore Composer */}
          {isShareableToExplore && showExploreComposer && (
            <div className="pt-3.5 border-t border-slate-100 dark:border-white/10 space-y-3 animate-in fade-in duration-150">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-900 dark:text-white">
                  {isHindi ? 'एक्सप्लोर फ़ीड पर शेयर करें' : 'Share to Explore feed'}
                </span>
                {payload.creatorUsername && (
                  <span className="text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                    @{payload.creatorUsername}
                  </span>
                )}
              </div>

              <textarea
                ref={captionRef}
                rows={2}
                value={exploreCaption}
                onChange={(e) => setExploreCaption(e.target.value)}
                placeholder={
                  isHindi
                    ? 'एक्सप्लोर के लिए कैप्शन लिखें (खाली छोड़ने पर टाइटल दिखेगा)...'
                    : 'Write a caption for Explore (optional)...'
                }
                className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#121212] px-3 py-2.5 text-xs font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#065fd4]/50 resize-none"
              />

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={sharingToExplore}
                  onClick={() => setShowExploreComposer(false)}
                  className="px-4 py-2 rounded-full text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isHindi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="button"
                  disabled={sharingToExplore}
                  onClick={handleConfirmShareToExplore}
                  className="px-5 py-2 rounded-full bg-[#065fd4] hover:bg-[#054fb1] text-white text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 disabled:opacity-60"
                >
                  {sharingToExplore ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Compass className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {sharingToExplore
                      ? (isHindi ? 'शेयर हो रहा है...' : 'Sharing...')
                      : (isHindi ? 'एक्सप्लोर पर पोस्ट करें' : 'Post to Explore')}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Copy Link Input + Pill Button (YouTube Style) */}
          <div className="flex items-center gap-2 bg-slate-100 dark:bg-[#121212] border border-slate-200 dark:border-white/15 rounded-xl p-1.5 pl-3">
            <input
              ref={inputRef}
              type="text"
              readOnly
              value={finalUrl}
              onClick={(e) => e.currentTarget.select()}
              className="flex-1 min-w-0 bg-transparent text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none truncate select-all"
              aria-label={isHindi ? 'शेयर लिंक' : 'Share URL'}
            />
            <button
              type="button"
              onClick={handleCopyLink}
              className={`px-4 py-2 rounded-full text-xs font-extrabold transition-all cursor-pointer shrink-0 flex items-center gap-1.5 active:scale-95 ${
                copied
                  ? 'bg-emerald-600 text-white'
                  : 'bg-[#065fd4] hover:bg-[#054fb1] text-white'
              }`}
            >
              {copied ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? (isHindi ? 'कॉपी हो गया' : 'Copied') : (isHindi ? 'कॉपी करें' : 'Copy')}</span>
            </button>
          </div>

          {/* YouTube-style "Start at" Checkbox for Watch Videos */}
          {payload.mediaType === 'video' && startSeconds > 0 && (
            <label className="flex items-center gap-2.5 pt-1 border-t border-slate-100 dark:border-white/10 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeStartTime}
                onChange={(e) => {
                  setIncludeStartTime(e.target.checked);
                  setCopied(false);
                }}
                className="w-4 h-4 rounded border-slate-300 text-[#065fd4] focus:ring-[#065fd4] cursor-pointer"
              />
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {isHindi
                  ? `${formatTimestamp(startSeconds)} से शुरू करें`
                  : `Start at ${formatTimestamp(startSeconds)}`}
              </span>
            </label>
          )}
        </div>
      </div>
    </div>
  );
};
