import React, { useState, useEffect, useRef } from 'react';
import { SoundTrack, Video } from '../types';
import { soundService } from '../services/soundService';
import { useRouter } from '../hooks/useRouter';
import { useTranslation } from '../i18n';
import { Play, Pause, Music, X, Sparkles, Film, Eye, Flame } from 'lucide-react';
import { formatViews, STOP_ALL_MEDIA_EVENT, registerManagedAudio, unregisterManagedAudio, shouldPauseMediaInBackground } from '../utils/videoUtils';

interface SoundDetailsModalProps {
  soundId: string | null;
  isOpen: boolean;
  onClose: () => void;
  onUseSound: (sound: SoundTrack) => void;
  fallbackShort?: Video | null;
}

export const SoundDetailsModal: React.FC<SoundDetailsModalProps> = ({
  soundId,
  isOpen,
  onClose,
  onUseSound,
  fallbackShort = null,
}) => {
  const { navigate } = useRouter();
  const { isHindi } = useTranslation();
  const [sound, setSound] = useState<SoundTrack | null>(null);
  const [videos, setVideos] = useState<Video[]>([]);
  const [loading, setLoading] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);

  const stopAudio = () => {
    if (audioRef.current) {
      unregisterManagedAudio(audioRef.current);
      try {
        audioRef.current.pause();
        audioRef.current.muted = true;
        audioRef.current.volume = 0;
        audioRef.current.currentTime = 0;
        audioRef.current.removeAttribute('src');
        audioRef.current.load();
      } catch {}
      audioRef.current = null;
    }
    if (previewVideoRef.current) {
      unregisterManagedAudio(previewVideoRef.current);
      try {
        previewVideoRef.current.pause();
        previewVideoRef.current.muted = true;
        previewVideoRef.current.volume = 0;
        previewVideoRef.current.currentTime = 0;
        previewVideoRef.current.removeAttribute('src');
        previewVideoRef.current.load();
      } catch {}
      previewVideoRef.current = null;
    }
    setIsPlaying(false);
  };

  useEffect(() => {
    const handleStop = () => stopAudio();
    const handleVisibility = () => {
      if (shouldPauseMediaInBackground()) {
        stopAudio();
      }
    };
    window.addEventListener(STOP_ALL_MEDIA_EVENT, handleStop);
    window.addEventListener('pagehide', handleStop);
    document.addEventListener('visibilitychange', handleVisibility);
    document.addEventListener('freeze', handleStop);
    return () => {
      window.removeEventListener(STOP_ALL_MEDIA_EVENT, handleStop);
      window.removeEventListener('pagehide', handleStop);
      document.removeEventListener('visibilitychange', handleVisibility);
      document.removeEventListener('freeze', handleStop);
      stopAudio();
    };
  }, []);

  useEffect(() => {
    if (isOpen && soundId) {
      loadSoundDetails();
    } else {
      stopAudio();
    }
  }, [isOpen, soundId, fallbackShort?.videoId]);

  const loadSoundDetails = async () => {
    if (!soundId) return;
    setLoading(true);
    try {
      const res = await soundService.getSoundWithVideos(soundId);
      if (res.sound) {
        setSound(res.sound);
        setVideos(
          res.videos.length > 0
            ? res.videos
            : fallbackShort
            ? [fallbackShort]
            : []
        );
      } else if (fallbackShort) {
        const creatorLabel = fallbackShort.creatorDisplayName || fallbackShort.creatorUsername || 'Creator';
        setSound({
          soundId,
          title: fallbackShort.soundTitle || `Original Sound - ${creatorLabel}`,
          artist: fallbackShort.soundArtist || `@${fallbackShort.creatorUsername || 'creator'}`,
          coverUrl:
            fallbackShort.soundCoverUrl ||
            fallbackShort.thumbnailUrl ||
            fallbackShort.creatorPhotoURL ||
            'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300&q=80',
          audioUrl: fallbackShort.soundAudioUrl || fallbackShort.videoUrl || '',
          category: 'Original Sound',
          duration: fallbackShort.duration || 30,
          isOriginalSound: true,
          creatorUid: fallbackShort.creatorId,
          usesCount: 1,
        });
        setVideos(res.videos.length > 0 ? res.videos : [fallbackShort]);
      } else {
        setSound(null);
        setVideos(res.videos);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const toggleAudio = () => {
    if (!sound?.audioUrl) return;

    if (isPlaying) {
      stopAudio();
      return;
    }

    stopAudio();
    const url = sound.audioUrl;
    const isVideoStream = /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url) || url.includes('/video/upload/');
    if (isVideoStream) {
      const vid = document.createElement('video');
      vid.src = url;
      vid.playsInline = true;
      vid.preload = 'auto';
      registerManagedAudio(vid);
      previewVideoRef.current = vid;
      vid.onended = () => setIsPlaying(false);
      vid.onerror = () => setIsPlaying(false);
      vid.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    } else {
      const newAudio = new Audio(url);
      registerManagedAudio(newAudio);
      audioRef.current = newAudio;
      newAudio.onended = () => setIsPlaying(false);
      newAudio.onerror = () => setIsPlaying(false);
      newAudio.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    }
  };

  if (!isOpen || !soundId) return null;

  return (
    <div
      onClick={() => {
        stopAudio();
        onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#334155] rounded-3xl w-full max-w-3xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]"
      >
        
        {/* Header */}
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Music className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h3 className="text-base font-black text-slate-900 dark:text-white uppercase tracking-tight">
              {isHindi ? 'साउंड ट्रैक विवरण' : 'Sound Track Details'}
            </h3>
          </div>

          <button
            onClick={() => {
              stopAudio();
              onClose();
            }}
            className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          
          {loading ? (
            <div className="py-12 text-center space-y-3">
              <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs font-bold text-slate-500">
                {isHindi ? 'साउंड विवरण लोड हो रहा है...' : 'Loading sound details...'}
              </p>
            </div>
          ) : sound ? (
            <>
              {/* Sound Header Card */}
              <div className="flex flex-col sm:flex-row items-center gap-6 p-5 bg-slate-50 dark:bg-[#1E293B]/50 rounded-3xl border border-slate-200 dark:border-slate-800">
                
                {/* Album Cover Thumbnail */}
                <div className="relative w-28 h-28 rounded-2xl overflow-hidden shadow-xl border-2 border-slate-200 dark:border-slate-700 shrink-0 group">
                  <img src={sound.coverUrl} alt={sound.title} className="w-full h-full object-cover" />
                  <button
                    onClick={toggleAudio}
                    className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-90 group-hover:opacity-100 transition-opacity cursor-pointer"
                  >
                    {isPlaying ? (
                      <Pause className="w-8 h-8 text-white fill-current animate-pulse" />
                    ) : (
                      <Play className="w-8 h-8 text-white fill-current ml-1" />
                    )}
                  </button>
                </div>

                {/* Info & Stats */}
                <div className="min-w-0 flex-1 space-y-2 text-center sm:text-left">
                  <div>
                    <h2 className="text-lg font-black text-slate-900 dark:text-white leading-snug">
                      {sound.title}
                    </h2>
                    <p className="text-xs font-bold text-blue-600 dark:text-blue-400 mt-0.5">
                      {sound.artist} • <span className="text-slate-500">{sound.category}</span>
                    </p>
                  </div>

                  {/* Real Usage Counter */}
                  <div className="flex items-center justify-center sm:justify-start gap-3">
                    <span className="text-xs font-black text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 px-3 py-1 rounded-full border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 shadow-2xs">
                      <Film className="w-3.5 h-3.5 text-blue-500" />
                      <span>{sound.usesCount || videos.length} {isHindi ? 'वास्तविक क्लिप्स' : 'REAL Clips'}</span>
                    </span>

                    {sound.isOriginalSound && (
                      <span className="text-[10px] font-black bg-amber-500/10 text-amber-500 border border-amber-500/20 px-2.5 py-1 rounded-full">
                        {isHindi ? 'मूल क्रिएटर साउंड' : 'Original Creator Sound'}
                      </span>
                    )}
                  </div>

                  {/* CTA Button */}
                  <div className="pt-2">
                    <button
                      onClick={() => {
                        stopAudio();
                        onUseSound(sound);
                        onClose();
                      }}
                      className="px-6 py-3 bg-[#065fd4] hover:bg-[#054fb1] text-white font-black text-xs rounded-2xl shadow-lg transition-all active:scale-95 cursor-pointer flex items-center justify-center sm:justify-start gap-2 w-full sm:w-auto"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>{isHindi ? '📹 इस साउंड का अपनी क्लिप में उपयोग करें' : '📹 Use This Sound in My Clip'}</span>
                    </button>
                  </div>
                </div>

              </div>

              {/* Grid of Shorts made with this sound */}
              <div className="space-y-3">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  {isHindi ? `इस साउंड से बने क्लिप्स (${videos.length})` : `Clips created with this sound (${videos.length})`}
                </h3>

                {videos.length === 0 ? (
                  <div className="p-8 text-center bg-slate-50 dark:bg-slate-900/30 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 space-y-2">
                    <Film className="w-8 h-8 text-slate-400 mx-auto" />
                    <p className="text-xs font-extrabold text-slate-600 dark:text-slate-300">
                      {isHindi ? 'इस साउंड से क्लिप बनाने वाले पहले क्रिएटर बनें!' : 'Be the first creator to make a Clip with this sound!'}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {videos.map((v) => (
                      <div
                        key={v.videoId}
                        onClick={() => {
                          stopAudio();
                          onClose();
                          navigate('clips', v.videoId);
                        }}
                        className="group relative aspect-[9/16] rounded-2xl overflow-hidden bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer shadow-md hover:scale-[1.02] transition-all"
                      >
                        <img src={v.thumbnailUrl} alt={v.title} className="w-full h-full object-cover" />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent p-3 flex flex-col justify-end text-white">
                          <p className="text-xs font-black truncate drop-shadow-md">{v.title}</p>
                          <div className="flex items-center gap-1 text-[10px] font-bold text-slate-300 mt-1">
                            <Eye className="w-3 h-3 text-blue-400" />
                            <span>{formatViews(v.viewsCount)} {isHindi ? 'दृश्य' : 'views'}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="py-8 text-center text-xs font-bold text-slate-500">
              {isHindi ? 'साउंड ट्रैक नहीं मिला।' : 'Sound track not found.'}
            </div>
          )}

        </div>

      </div>
    </div>
  );
};
