import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Maximize,
  Minimize,
  MoreVertical,
  Pause,
  Play,
  Repeat,
  Reply,
  RotateCcw,
  RotateCw,
  Share2,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
  Check,
  AlertCircle,
  Film,
} from 'lucide-react';
import {
  downloadChatMedia,
  shareChatMedia,
} from '../../utils/mediaDownloadShare';
import { formatDuration, STOP_ALL_MEDIA_EVENT, shouldPauseMediaInBackground } from '../../utils/videoUtils';
import {
  appendImageRetryParam,
  getOptimizedChatImageUrl,
  normalizeRemoteImageUrl,
} from '../../utils/imageUtils';

export interface ChatMediaItem {
  id: string;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  senderName: string;
  senderPhotoURL?: string;
  createdAt: string;
  text?: string;
}

interface ChatMediaLightboxProps {
  items: ChatMediaItem[];
  initialMessageId: string;
  isHindi: boolean;
  onClose: () => void;
  onReplyMessage?: (messageId: string) => void;
  onToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const PLAYBACK_RATES = [0.5, 1, 1.25, 1.5, 2];

/**
 * Generates an instant JPG frame URL for Cloudinary chat videos (at 0.5s)
 * so filmstrip thumbnails show a real scene instead of a black box.
 */
function getChatVideoThumbnailUrl(mediaUrl?: string | null): string {
  const normalized = normalizeRemoteImageUrl(mediaUrl);
  if (!normalized || normalized.startsWith('blob:') || normalized.startsWith('data:')) {
    return '';
  }

  const marker = '/video/upload/';
  if (normalized.includes('res.cloudinary.com') && normalized.includes(marker)) {
    const idx = normalized.indexOf(marker);
    const prefix = normalized.slice(0, idx + marker.length);
    const rest = normalized.slice(idx + marker.length);
    const firstSegment = rest.split('/')[0] || '';
    const hasExistingTransforms =
      /^(?:f_|q_|w_|h_|c_|fl_|e_|ar_|dpr_|so_|vc_|ac_)/.test(firstSegment) ||
      (firstSegment.includes(',') && /[a-z]+_[^/]+/.test(firstSegment));
    const cleanRest = hasExistingTransforms ? rest.slice(firstSegment.length + 1) : rest;
    const withoutQuery = cleanRest.split('?')[0].split('#')[0];
    const jpgPath = /\.(mp4|mov|webm|m4v|mkv|ogv|3gp)$/i.test(withoutQuery)
      ? withoutQuery.replace(/\.(mp4|mov|webm|m4v|mkv|ogv|3gp)$/i, '.jpg')
      : `${withoutQuery}.jpg`;
    return `${prefix}so_0.5,f_jpg,q_auto,w_160,h_160,c_fill/${jpgPath}`;
  }

  return '';
}

const ChatVideoThumbPreview: React.FC<{ mediaUrl: string }> = ({ mediaUrl }) => {
  const posterUrl = React.useMemo(() => getChatVideoThumbnailUrl(mediaUrl), [mediaUrl]);
  const [posterFailed, setPosterFailed] = useState(false);
  const [frameReady, setFrameReady] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);

  const normalizedUrl = normalizeRemoteImageUrl(mediaUrl);
  const videoFrameSrc =
    normalizedUrl && !normalizedUrl.includes('#') ? `${normalizedUrl}#t=0.5` : normalizedUrl;

  if (posterUrl && !posterFailed) {
    return (
      <img
        src={posterUrl}
        alt=""
        loading="eager"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setPosterFailed(true)}
        className="w-full h-full object-cover"
      />
    );
  }

  return (
    <div className="relative w-full h-full bg-neutral-900 flex items-center justify-center overflow-hidden">
      {!frameReady && (
        <Film className="w-4 h-4 text-neutral-400" />
      )}
      {!videoFailed && videoFrameSrc && (
        <video
          src={videoFrameSrc}
          muted
          playsInline
          preload="metadata"
          onLoadedData={() => setFrameReady(true)}
          onError={() => setVideoFailed(true)}
          className={`absolute inset-0 w-full h-full object-cover pointer-events-none transition-opacity duration-200 ${
            frameReady ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </div>
  );
};

export const ChatMediaLightbox: React.FC<ChatMediaLightboxProps> = ({
  items,
  initialMessageId,
  isHindi,
  onClose,
  onReplyMessage,
  onToast,
}) => {
  const initialIdx = Math.max(
    0,
    items.findIndex((item) => item.id === initialMessageId)
  );
  const [activeIndex, setActiveIndex] = useState(initialIdx);
  const activeItem = items[activeIndex] || items[0];

  // Chrome & menu state
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadDone, setDownloadDone] = useState(false);
  const [isSharing, setIsSharing] = useState(false);

  // Image viewer state
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [imageError, setImageError] = useState(false);
  const [imageLoading, setImageLoading] = useState(false);
  const [useRawImageFallback, setUseRawImageFallback] = useState(false);
  const [imageRetryCount, setImageRetryCount] = useState(0);
  const isPanningRef = useRef(false);
  const panStartRef = useRef({ x: 0, y: 0, origX: 0, origY: 0 });

  // Video player state
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const isMountedRef = useRef(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedPercent, setBufferedPercent] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isLooping, setIsLooping] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [seekFeedback, setSeekFeedback] = useState<'back' | 'forward' | null>(null);
  const seekFeedbackTimerRef = useRef<number | null>(null);
  const [playPulse, setPlayPulse] = useState<'play' | 'pause' | null>(null);
  const playPulseTimerRef = useRef<number | null>(null);
  const singleTapTimerRef = useRef<number | null>(null);

  // Touch swipe / double-tap refs
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number } | null>(null);
  const thumbItemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const hasPrev = activeIndex > 0;
  const hasNext = activeIndex < items.length - 1;

  // Keep active thumbnail smoothly centered in the bottom filmstrip
  useEffect(() => {
    const activeId = activeItem?.id;
    if (!activeId) return;
    const btn = thumbItemRefs.current.get(activeId);
    if (btn) {
      btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [activeItem?.id, activeIndex]);

  // Cleanup feedback timers on unmount
  useEffect(() => {
    return () => {
      if (playPulseTimerRef.current) window.clearTimeout(playPulseTimerRef.current);
      if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
      if (seekFeedbackTimerRef.current) window.clearTimeout(seekFeedbackTimerRef.current);
    };
  }, []);

  // Reset per-media state on item change
  useEffect(() => {
    setZoom(1);
    setRotation(0);
    setPan({ x: 0, y: 0 });
    setImageError(false);
    setUseRawImageFallback(false);
    setImageRetryCount(0);
    setImageLoading(activeItem?.mediaType === 'image');
    setVideoError(false);
    setCurrentTime(0);
    setDuration(0);
    setBufferedPercent(0);
    setIsPlaying(false);
    setIsBuffering(activeItem?.mediaType === 'video');
    setPlayPulse(null);
    setMoreMenuOpen(false);
    setDownloadDone(false);
  }, [activeIndex, activeItem?.id, activeItem?.mediaType]);

  // Sync activeIndex if items array shrinks
  useEffect(() => {
    if (activeIndex >= items.length && items.length > 0) {
      setActiveIndex(items.length - 1);
    }
  }, [items.length, activeIndex]);

  // Track fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement || (document as unknown as { webkitFullscreenElement?: Element }).webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  const goPrev = useCallback(() => {
    if (activeIndex > 0) setActiveIndex((i) => i - 1);
  }, [activeIndex]);

  const goNext = useCallback(() => {
    if (activeIndex < items.length - 1) setActiveIndex((i) => i + 1);
  }, [activeIndex, items.length]);

  const triggerPlayPulse = useCallback((state: 'play' | 'pause') => {
    setPlayPulse(state);
    if (playPulseTimerRef.current) window.clearTimeout(playPulseTimerRef.current);
    playPulseTimerRef.current = window.setTimeout(() => {
      setPlayPulse(null);
    }, 520);
  }, []);

  const togglePlay = useCallback(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused || vid.ended) {
      triggerPlayPulse('play');
      vid.play().catch(() => {
        // Autoplay with audio blocked fallback: mute and retry
        vid.muted = true;
        setIsMuted(true);
        vid.play().catch(() => {});
      });
    } else {
      triggerPlayPulse('pause');
      vid.pause();
    }
  }, [triggerPlayPulse]);

  const seekBy = useCallback((deltaSeconds: number) => {
    const vid = videoRef.current;
    if (!vid) return;
    const target = Math.max(0, Math.min(vid.duration || 0, vid.currentTime + deltaSeconds));
    vid.currentTime = target;
    setCurrentTime(target);
    setSeekFeedback(deltaSeconds < 0 ? 'back' : 'forward');
    if (seekFeedbackTimerRef.current) window.clearTimeout(seekFeedbackTimerRef.current);
    seekFeedbackTimerRef.current = window.setTimeout(() => setSeekFeedback(null), 650);
  }, []);

  const stopLightboxVideo = useCallback((unloadSrc = false) => {
    const vid = videoRef.current;
    if (vid) {
      try {
        vid.pause();
        vid.muted = true;
        vid.defaultMuted = true;
        vid.volume = 0;
        if (unloadSrc) {
          vid.removeAttribute('src');
          vid.load();
        }
      } catch {}
    }
    setIsPlaying(false);
  }, []);

  const handleClose = useCallback(() => {
    stopLightboxVideo(true);
    onClose();
  }, [onClose, stopLightboxVideo]);

  useEffect(() => {
    isMountedRef.current = true;
    const handleGlobalStop = () => {
      stopLightboxVideo(false);
    };
    const handleVisibility = () => {
      if (shouldPauseMediaInBackground()) {
        stopLightboxVideo(false);
      }
    };
    window.addEventListener(STOP_ALL_MEDIA_EVENT, handleGlobalStop);
    window.addEventListener('pagehide', handleGlobalStop);
    document.addEventListener('visibilitychange', handleVisibility);
    document.addEventListener('freeze', handleGlobalStop);
    return () => {
      isMountedRef.current = false;
      window.removeEventListener(STOP_ALL_MEDIA_EVENT, handleGlobalStop);
      window.removeEventListener('pagehide', handleGlobalStop);
      document.removeEventListener('visibilitychange', handleVisibility);
      document.removeEventListener('freeze', handleGlobalStop);
      stopLightboxVideo(true);
    };
  }, [stopLightboxVideo]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (moreMenuOpen) {
          setMoreMenuOpen(false);
          return;
        }
        if (zoom > 1) {
          setZoom(1);
          setPan({ x: 0, y: 0 });
          return;
        }
        handleClose();
      } else if (e.key === 'ArrowLeft') {
        if (e.shiftKey && activeItem?.mediaType === 'video') {
          seekBy(-10);
        } else {
          goPrev();
        }
      } else if (e.key === 'ArrowRight') {
        if (e.shiftKey && activeItem?.mediaType === 'video') {
          seekBy(10);
        } else {
          goNext();
        }
      } else if (e.key === ' ' && activeItem?.mediaType === 'video') {
        e.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [handleClose, moreMenuOpen, zoom, goPrev, goNext, seekBy, togglePlay, activeItem?.mediaType]);

  // Autoplay video cleanly when opening or switching to a video
  useEffect(() => {
    if (activeItem?.mediaType !== 'video') {
      stopLightboxVideo(true);
      return;
    }
    const vid = videoRef.current;
    if (!vid) return;
    let active = true;
    vid.playbackRate = playbackRate;
    vid.loop = isLooping;
    vid.muted = isMuted;
    vid.defaultMuted = isMuted;
    vid.volume = isMuted ? 0 : volume;

    if (shouldPauseMediaInBackground()) {
      stopLightboxVideo(false);
      return;
    }

    const playPromise = vid.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          if (!active || !isMountedRef.current || shouldPauseMediaInBackground() || videoRef.current !== vid) {
            try {
              vid.pause();
              vid.muted = true;
              vid.volume = 0;
            } catch {}
          }
        })
        .catch(() => {
          if (!active) return;
          // Wait for user tap if browser blocks unmuted autoplay
          setIsPlaying(false);
          setIsBuffering(false);
        });
    }
    return () => {
      active = false;
      try {
        vid.pause();
        vid.muted = true;
        vid.volume = 0;
      } catch {}
    };
  }, [activeItem?.id, activeItem?.mediaType, stopLightboxVideo]);

  const handleVideoTimeUpdate = () => {
    const vid = videoRef.current;
    if (!vid) return;
    setCurrentTime(vid.currentTime || 0);
    if (vid.buffered && vid.buffered.length > 0 && vid.duration > 0) {
      const end = vid.buffered.end(vid.buffered.length - 1);
      setBufferedPercent(Math.min(100, (end / vid.duration) * 100));
    }
  };

  const handleSeekInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    const vid = videoRef.current;
    if (!vid) return;
    vid.currentTime = val;
    setCurrentTime(val);
  };

  const toggleMute = () => {
    const vid = videoRef.current;
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (vid) {
      vid.muted = nextMuted;
      if (!nextMuted && vid.volume === 0) {
        vid.volume = 0.8;
        setVolume(0.8);
      }
    }
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    setVolume(val);
    setIsMuted(val === 0);
    if (videoRef.current) {
      videoRef.current.volume = val;
      videoRef.current.muted = val === 0;
    }
  };

  const cyclePlaybackRate = () => {
    const idx = PLAYBACK_RATES.indexOf(playbackRate);
    const nextRate = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
    setPlaybackRate(nextRate);
    if (videoRef.current) {
      videoRef.current.playbackRate = nextRate;
    }
  };

  const toggleLoop = () => {
    const next = !isLooping;
    setIsLooping(next);
    if (videoRef.current) {
      videoRef.current.loop = next;
    }
  };

  const toggleFullscreen = async () => {
    const el = containerRef.current as (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> }) | null;
    if (!el) return;
    try {
      if (!document.fullscreenElement && !(document as unknown as { webkitFullscreenElement?: Element }).webkitFullscreenElement) {
        if (el.requestFullscreen) await el.requestFullscreen();
        else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
      } else {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if ((document as unknown as { webkitExitFullscreen?: () => Promise<void> }).webkitExitFullscreen) {
          await (document as unknown as { webkitExitFullscreen: () => Promise<void> }).webkitExitFullscreen();
        }
      }
    } catch {
      // Ignore fullscreen errors on restricted webviews
    }
  };

  const handleDownload = async () => {
    if (!activeItem || isDownloading) return;
    setIsDownloading(true);
    setMoreMenuOpen(false);
    try {
      const mode = await downloadChatMedia({
        url: activeItem.mediaUrl,
        mediaType: activeItem.mediaType,
        id: activeItem.id,
      });
      setDownloadDone(true);
      window.setTimeout(() => setDownloadDone(false), 2500);
      if (mode === 'direct' || mode === 'bridge') {
        onToast(
          isHindi
            ? 'डाउनलोड शुरू हो गया है!'
            : 'Download started!',
          'success'
        );
      } else {
        onToast(
          activeItem.mediaType === 'video'
            ? (isHindi ? 'वीडियो आपके डिवाइस में सेव हो गया!' : 'Video saved to your device!')
            : (isHindi ? 'फ़ोटो आपके डिवाइस में सेव हो गई!' : 'Photo saved to your device!'),
          'success'
        );
      }
    } catch (err) {
      console.error('Chat media download failed:', err);
      onToast(
        isHindi ? 'डाउनलोड करने में समस्या आई। कृपया पुनः प्रयास करें।' : 'Could not download media. Please try again.',
        'error'
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const handleShare = async () => {
    if (!activeItem || isSharing) return;
    setIsSharing(true);
    setMoreMenuOpen(false);
    try {
      const result = await shareChatMedia({
        url: activeItem.mediaUrl,
        mediaType: activeItem.mediaType,
        text: activeItem.text,
        id: activeItem.id,
        title: isHindi ? 'SocialIndia मीडिया' : 'SocialIndia Media',
      });
      if (result === 'copied') {
        onToast(isHindi ? 'मीडिया लिंक कॉपी हो गया!' : 'Media link copied to clipboard!', 'success');
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      console.error('Chat media share failed:', err);
      onToast(isHindi ? 'शेयर करने में समस्या आई।' : 'Could not share media.', 'error');
    } finally {
      setIsSharing(false);
    }
  };

  const handleZoomIn = () => {
    setZoom((z) => Math.min(3, Number((z + 0.5).toFixed(1))));
  };

  const handleZoomOut = () => {
    setZoom((z) => {
      const next = Math.max(1, Number((z - 0.5).toFixed(1)));
      if (next === 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  const handleImageTap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isPanningRef.current) return;
    const now = Date.now();
    const last = lastTapRef.current;
    if (last && now - last.time < 280) {
      // Double tap toggles zoom
      if (zoom > 1) {
        setZoom(1);
        setPan({ x: 0, y: 0 });
      } else {
        setZoom(2);
      }
      lastTapRef.current = null;
    } else {
      lastTapRef.current = { time: now, x: e.clientX };
    }
  };

  const handleVideoSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
    const now = Date.now();
    const last = lastTapRef.current;

    if (last && now - last.time < 260) {
      if (singleTapTimerRef.current) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      if (relX < 0.35) {
        seekBy(-10);
      } else if (relX > 0.65) {
        seekBy(10);
      } else {
        togglePlay();
      }
      lastTapRef.current = null;
      return;
    }

    lastTapRef.current = { time: now, x: e.clientX };
    // Smooth single-click play/pause toggle without interfering with double-tap seek
    if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
    singleTapTimerRef.current = window.setTimeout(() => {
      singleTapTimerRef.current = null;
      togglePlay();
    }, 180);
  };

  // Horizontal swipe to navigate between media items (when not zoomed)
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now() };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || zoom > 1 || e.changedTouches.length !== 1) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const dt = Date.now() - start.time;
    if (dt < 500 && Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0) goNext();
      else goPrev();
    }
  };

  const formatTimestamp = (iso: string) => {
    try {
      const d = new Date(iso);
      return d.toLocaleString(isHindi ? 'hi-IN' : 'en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  };

  if (!activeItem) return null;

  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-[120] bg-[#eef2f6] dark:bg-[#0f1318] text-slate-900 dark:text-white flex flex-col select-none overflow-hidden"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      role="dialog"
      aria-modal="true"
      aria-label={activeItem.mediaType === 'video' ? 'Video player' : 'Photo viewer'}
    >
      {/* TOP BAR (clean non-overlapping header, theme-aware) */}
      <header className="shrink-0 z-30 bg-white dark:bg-[#161b22] border-b border-slate-200/90 dark:border-white/[0.08] px-2 sm:px-4 pt-safe">
        <div className="h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={handleClose}
              className="w-10 h-10 flex items-center justify-center rounded-full text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
              aria-label={isHindi ? 'बंद करें' : 'Close'}
              title={isHindi ? 'बंद करें' : 'Close'}
            >
              <ArrowLeft className="w-5 h-5" />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {activeItem.senderName}
                </span>
                {items.length > 1 && (
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                    · {activeIndex + 1}/{items.length}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {formatTimestamp(activeItem.createdAt)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0 relative">
            {activeItem.mediaType === 'image' && (
              <>
                <button
                  type="button"
                  onClick={zoom > 1 ? handleZoomOut : handleZoomIn}
                  className="hidden sm:flex w-10 h-10 items-center justify-center rounded-full text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                  title={zoom > 1 ? (isHindi ? 'ज़ूम आउट' : 'Zoom out') : (isHindi ? 'ज़ूम इन' : 'Zoom in')}
                  aria-label={zoom > 1 ? 'Zoom out' : 'Zoom in'}
                >
                  {zoom > 1 ? <ZoomOut className="w-5 h-5" /> : <ZoomIn className="w-5 h-5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="hidden sm:flex w-10 h-10 items-center justify-center rounded-full text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                  title={isHindi ? 'घुमाएं' : 'Rotate'}
                  aria-label="Rotate"
                >
                  <RotateCw className="w-5 h-5" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setMoreMenuOpen((v) => !v)}
              className="w-10 h-10 flex items-center justify-center rounded-full text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
              title={isHindi ? 'और विकल्प' : 'More options'}
              aria-label="More options"
            >
              <MoreVertical className="w-5 h-5" />
            </button>

            {moreMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setMoreMenuOpen(false)}
                />
                <div
                  className="absolute right-0 top-12 w-52 rounded-xl bg-white dark:bg-[#1e242d] border border-slate-200 dark:border-white/[0.1] shadow-xl py-1.5 z-50 text-xs font-semibold text-slate-800 dark:text-slate-100"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => void handleDownload()}
                    className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-slate-100 dark:hover:bg-white/[0.08] text-left cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{isHindi ? 'डिवाइस में सेव करें' : 'Save to device'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleShare()}
                    className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-slate-100 dark:hover:bg-white/[0.08] text-left cursor-pointer"
                  >
                    <Share2 className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
                    <span>{isHindi ? 'शेयर करें' : 'Share'}</span>
                  </button>
                  {onReplyMessage && (
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onReplyMessage(activeItem.id);
                        handleClose();
                      }}
                      className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-slate-100 dark:hover:bg-white/[0.08] text-left cursor-pointer"
                    >
                      <Reply className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span>{isHindi ? 'इस पर जवाब दें' : 'Reply'}</span>
                    </button>
                  )}
                  {activeItem.mediaType === 'image' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setRotation((r) => (r + 90) % 360);
                      }}
                      className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-slate-100 dark:hover:bg-white/[0.08] text-left cursor-pointer sm:hidden"
                    >
                      <RotateCw className="w-4 h-4 text-slate-500 dark:text-slate-300 shrink-0" />
                      <span>{isHindi ? 'फ़ोटो घुमाएं' : 'Rotate photo'}</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* MAIN MEDIA STAGE (clean soft background in light mode for BOTH images and videos) */}
      <div
        className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden bg-[#eef2f6] dark:bg-[#0f1318] p-3 sm:p-5"
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => {
          if (moreMenuOpen) setMoreMenuOpen(false);
        }}
      >
        {/* PREV / NEXT GALLERY ARROWS (Desktop) */}
        {hasPrev && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 z-30 w-11 h-11 rounded-full items-center justify-center transition-colors cursor-pointer bg-white hover:bg-slate-50 border border-slate-200/90 text-slate-700 shadow-md dark:bg-[#1f2630] dark:hover:bg-[#2a3340] dark:border-white/15 dark:text-white"
            aria-label={isHindi ? 'पिछला' : 'Previous'}
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}
        {hasNext && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 z-30 w-11 h-11 rounded-full items-center justify-center transition-colors cursor-pointer bg-white hover:bg-slate-50 border border-slate-200/90 text-slate-700 shadow-md dark:bg-[#1f2630] dark:hover:bg-[#2a3340] dark:border-white/15 dark:text-white"
            aria-label={isHindi ? 'अगला' : 'Next'}
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}

        {activeItem.mediaType === 'image' ? (
          <div
            className="w-full h-full flex items-center justify-center overflow-hidden cursor-pointer"
            onClick={handleImageTap}
            onMouseDown={(e) => {
              if (zoom <= 1) return;
              isPanningRef.current = true;
              panStartRef.current = { x: e.clientX, y: e.clientY, origX: pan.x, origY: pan.y };
            }}
            onMouseMove={(e) => {
              if (!isPanningRef.current || zoom <= 1) return;
              setPan({
                x: panStartRef.current.origX + (e.clientX - panStartRef.current.x),
                y: panStartRef.current.origY + (e.clientY - panStartRef.current.y),
              });
            }}
            onMouseUp={() => {
              window.setTimeout(() => {
                isPanningRef.current = false;
              }, 20);
            }}
          >
            {imageError ? (
              <div className="flex flex-col items-center gap-3 text-center px-6">
                <div className="w-16 h-16 rounded-2xl bg-slate-200/80 dark:bg-white/10 flex items-center justify-center">
                  <AlertCircle className="w-8 h-8 text-rose-500 dark:text-rose-400" />
                </div>
                <p className="text-sm font-semibold text-slate-800 dark:text-white/90">
                  {isHindi ? 'फ़ोटो लोड नहीं हो सकी' : 'Could not load photo'}
                </p>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setUseRawImageFallback(false);
                      setImageError(false);
                      setImageLoading(true);
                      setImageRetryCount((c) => c + 1);
                    }}
                    className="px-4 py-2 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    {isHindi ? 'फिर लोड करें' : 'Retry'}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDownload();
                    }}
                    className="px-4 py-2 rounded-full bg-white border border-slate-200 text-slate-800 text-xs font-bold cursor-pointer hover:bg-slate-50"
                  >
                    {isHindi ? 'डाउनलोड करके देखें' : 'Download instead'}
                  </button>
                </div>
              </div>
            ) : (() => {
              const rawImageUrl = normalizeRemoteImageUrl(activeItem.mediaUrl);
              const optimizedImageUrl = getOptimizedChatImageUrl(rawImageUrl, 1600);
              const hasDistinctOptimized = Boolean(optimizedImageUrl && optimizedImageUrl !== rawImageUrl);
              const baseImageUrl = useRawImageFallback || !hasDistinctOptimized ? rawImageUrl : optimizedImageUrl;
              const activeImageSrc = appendImageRetryParam(baseImageUrl, imageRetryCount);
              return (
                <div className="relative flex items-center justify-center w-full h-full">
                  {imageLoading && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="w-11 h-11 rounded-full bg-white/90 dark:bg-black/60 shadow-sm flex items-center justify-center">
                        <Loader2 className="w-6 h-6 text-blue-600 dark:text-white animate-spin" />
                      </div>
                    </div>
                  )}
                  <img
                    src={activeImageSrc}
                    alt={activeItem.text || 'Shared photo'}
                    loading="eager"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    draggable={false}
                    onLoad={() => {
                      setImageLoading(false);
                      setImageError(false);
                    }}
                    onError={() => {
                      if (!useRawImageFallback && hasDistinctOptimized) {
                        setUseRawImageFallback(true);
                        setImageLoading(true);
                      } else {
                        setImageLoading(false);
                        setImageError(true);
                      }
                    }}
                    style={{
                      transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom}) rotate(${rotation}deg)`,
                    }}
                    className="max-h-full max-w-full object-contain rounded-lg shadow-md transition-transform duration-150 ease-out"
                  />
                </div>
              );
            })()}
          </div>
        ) : (
          /* CLEAN VIDEO CARD (no harsh black sides in light mode, no Cast/PiP/Live Caption overlay, no right-click URL leak) */
          <div className="relative h-full w-full flex items-center justify-center">
            {videoError ? (
              <div className="flex flex-col items-center gap-3 text-center px-6 z-20">
                <div className="w-16 h-16 rounded-2xl bg-slate-200/80 dark:bg-white/10 flex items-center justify-center">
                  <AlertCircle className="w-8 h-8 text-rose-500 dark:text-rose-400" />
                </div>
                <p className="text-sm font-semibold text-slate-800 dark:text-white">
                  {isHindi ? 'वीडियो प्ले नहीं हो सका' : 'Could not play video'}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setVideoError(false);
                      videoRef.current?.load();
                    }}
                    className="px-4 py-2 rounded-full bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer dark:bg-neutral-700 dark:border-neutral-600 dark:text-white"
                  >
                    {isHindi ? 'पुनः प्रयास करें' : 'Retry'}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDownload();
                    }}
                    className="px-4 py-2 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                  >
                    {isHindi ? 'डाउनलोड करें' : 'Download'}
                  </button>
                </div>
              </div>
            ) : (
              <div
                className="relative max-h-full max-w-full rounded-xl overflow-hidden shadow-lg bg-black flex items-center justify-center cursor-pointer"
                onClick={handleVideoSurfaceClick}
                onContextMenu={(e) => e.preventDefault()}
              >
                <video
                  key={activeItem.id}
                  ref={videoRef}
                  src={activeItem.mediaUrl}
                  poster={getChatVideoThumbnailUrl(activeItem.mediaUrl) || undefined}
                  playsInline
                  preload="auto"
                  loop={isLooping}
                  draggable={false}
                  disablePictureInPicture
                  disableRemotePlayback
                  controlsList="nodownload noplaybackrate noremoteplayback"
                  onContextMenu={(e) => e.preventDefault()}
                  onPlay={(e) => {
                    if (!isMountedRef.current || shouldPauseMediaInBackground()) {
                      e.currentTarget.pause();
                      e.currentTarget.muted = true;
                      e.currentTarget.volume = 0;
                      return;
                    }
                    setIsPlaying(true);
                    setIsBuffering(false);
                  }}
                  onPause={() => {
                    setIsPlaying(false);
                  }}
                  onEnded={() => {
                    setIsPlaying(false);
                  }}
                  onLoadedMetadata={() => {
                    if (videoRef.current) {
                      setDuration(videoRef.current.duration || 0);
                    }
                  }}
                  onCanPlay={() => setIsBuffering(false)}
                  onWaiting={() => setIsBuffering(true)}
                  onPlaying={() => setIsBuffering(false)}
                  onTimeUpdate={handleVideoTimeUpdate}
                  onError={() => {
                    setIsBuffering(false);
                    setVideoError(true);
                  }}
                  className="max-h-full max-w-full w-auto h-auto object-contain block"
                />

                {/* Double-tap seek feedback */}
                {seekFeedback && (
                  <div
                    className={`absolute top-1/2 -translate-y-1/2 z-20 px-3.5 py-2 rounded-full bg-black/75 text-white text-xs font-semibold flex items-center gap-1.5 pointer-events-none ${
                      seekFeedback === 'back' ? 'left-4' : 'right-4'
                    }`}
                  >
                    {seekFeedback === 'back' ? (
                      <>
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>-10s</span>
                      </>
                    ) : (
                      <>
                        <span>+10s</span>
                        <RotateCw className="w-3.5 h-3.5" />
                      </>
                    )}
                  </div>
                )}

                {/* Smooth subtle center feedback: shows cleanly when buffering, paused, or briefly pulsing on toggle */}
                <div
                  className={`pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity duration-300 ease-out ${
                    isBuffering || !isPlaying || playPulse ? 'opacity-100' : 'opacity-0'
                  }`}
                >
                  <div
                    className={`w-14 h-14 rounded-full bg-black/60 text-white flex items-center justify-center transition-transform duration-300 ease-out ${
                      playPulse ? 'scale-110' : 'scale-100'
                    }`}
                  >
                    {isBuffering ? (
                      <Loader2 className="w-7 h-7 animate-spin text-white" />
                    ) : playPulse === 'play' ? (
                      <Play className="w-6 h-6 fill-white text-white ml-0.5" />
                    ) : playPulse === 'pause' ? (
                      <Pause className="w-6 h-6 fill-white text-white" />
                    ) : (
                      <Play className="w-6 h-6 fill-white text-white ml-0.5" />
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* BOTTOM BAR (clean normal-flow footer — video controls, caption, filmstrip & actions NEVER overlap media) */}
      <footer
        className="shrink-0 z-30 bg-white dark:bg-[#161b22] border-t border-slate-200/90 dark:border-white/[0.08] px-3 sm:px-6 pb-safe pt-2.5"
        onContextMenu={(e) => e.preventDefault()}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Always-visible crisp Video Controls Bar (readable on white in light mode, dark in dark mode, zero PiP/Live Caption) */}
        {activeItem.mediaType === 'video' && !videoError && (
          <div className="max-w-3xl mx-auto mb-2.5 space-y-1.5">
            {/* Seekbar */}
            <div className="relative h-4 flex items-center group">
              <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-white/20 overflow-hidden relative">
                <div
                  className="absolute inset-y-0 left-0 bg-slate-300 dark:bg-white/35 rounded-full"
                  style={{ width: `${bufferedPercent}%` }}
                />
                <div
                  className="absolute inset-y-0 left-0 bg-blue-600 dark:bg-blue-500 rounded-full"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={duration || 0}
                step={0.1}
                value={currentTime}
                onChange={handleSeekInput}
                aria-label="Seek video"
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </div>

            {/* Controls Row */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-0.5 sm:gap-1">
                <button
                  type="button"
                  onClick={togglePlay}
                  className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-full text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.1] cursor-pointer transition-colors"
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                >
                  {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
                </button>

                <button
                  type="button"
                  onClick={() => seekBy(-10)}
                  className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-full text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.1] cursor-pointer transition-colors"
                  title="-10s"
                  aria-label="Rewind 10 seconds"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => seekBy(10)}
                  className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-full text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.1] cursor-pointer transition-colors"
                  title="+10s"
                  aria-label="Forward 10 seconds"
                >
                  <RotateCw className="w-4 h-4" />
                </button>

                <div className="flex items-center gap-1.5 pl-0.5">
                  <button
                    type="button"
                    onClick={toggleMute}
                    className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-full text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.1] cursor-pointer transition-colors"
                    aria-label={isMuted ? 'Unmute' : 'Mute'}
                  >
                    {isMuted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={isMuted ? 0 : volume}
                    onChange={handleVolumeChange}
                    aria-label="Volume"
                    className="hidden sm:block w-16 h-1 accent-blue-600 dark:accent-blue-500 cursor-pointer"
                  />
                </div>

                <span className="text-[11px] sm:text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 pl-1.5 whitespace-nowrap">
                  {formatDuration(Math.floor(currentTime))} / {formatDuration(Math.floor(duration || 0))}
                </span>
              </div>

              <div className="flex items-center gap-0.5 sm:gap-1">
                <button
                  type="button"
                  onClick={cyclePlaybackRate}
                  className="h-8 px-2.5 rounded-full text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.1] text-xs font-bold tabular-nums cursor-pointer transition-colors"
                  title={isHindi ? 'प्लेबैक स्पीड' : 'Playback speed'}
                >
                  {playbackRate}x
                </button>

                <button
                  type="button"
                  onClick={toggleLoop}
                  className={`w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-full hover:bg-slate-100 dark:hover:bg-white/[0.1] cursor-pointer transition-colors ${
                    isLooping ? 'text-blue-600 dark:text-blue-400' : 'text-slate-700 dark:text-slate-200'
                  }`}
                  title={isHindi ? 'लूप' : 'Loop'}
                  aria-label="Toggle loop"
                >
                  <Repeat className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => void toggleFullscreen()}
                  className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-full text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.1] cursor-pointer transition-colors"
                  title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                  aria-label="Toggle fullscreen"
                >
                  {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Message Caption */}
        {activeItem.text && (
          <p className="max-w-2xl mx-auto text-center text-xs sm:text-sm text-slate-700 dark:text-slate-200 font-medium mb-2 line-clamp-2 px-2">
            {activeItem.text}
          </p>
        )}

        <div className="max-w-4xl mx-auto flex flex-col gap-2 pb-2.5">
          {/* Multi-Media Gallery Strip with REAL video scene frames */}
          {items.length > 1 && (
            <div className="flex items-center justify-center gap-1.5 overflow-x-auto scrollbar-none py-1 px-1">
              {items.map((item, idx) => {
                const isSelected = idx === activeIndex;
                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      if (el) thumbItemRefs.current.set(item.id, el);
                      else thumbItemRefs.current.delete(item.id);
                    }}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    onContextMenu={(e) => e.preventDefault()}
                    draggable={false}
                    className={`relative w-12 h-12 sm:w-14 sm:h-14 rounded-lg overflow-hidden shrink-0 cursor-pointer transition-all bg-black ${
                      isSelected
                        ? 'ring-2 ring-blue-600 dark:ring-blue-400 ring-offset-2 ring-offset-white dark:ring-offset-[#161b22] opacity-100 scale-[1.03]'
                        : 'opacity-65 hover:opacity-100'
                    }`}
                    aria-label={`View media ${idx + 1}`}
                  >
                    {item.mediaType === 'image' ? (
                      <img
                        src={getOptimizedChatImageUrl(item.mediaUrl, 160)}
                        alt=""
                        loading="eager"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        draggable={false}
                        onContextMenu={(e) => e.preventDefault()}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ChatVideoThumbPreview mediaUrl={item.mediaUrl} />
                    )}
                    {item.mediaType === 'video' && (
                      <span className="pointer-events-none absolute bottom-1 right-1 bg-black/80 text-white rounded-full w-4 h-4 flex items-center justify-center">
                        <Play className="w-2.5 h-2.5 fill-white text-white ml-[1px]" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Clean Action Bar */}
          <div className="flex items-center justify-center gap-2 sm:gap-4 border-t border-slate-100 dark:border-white/[0.06] pt-2">
            <button
              type="button"
              onClick={() => void handleDownload()}
              disabled={isDownloading}
              className="h-9 px-3.5 flex items-center gap-2 rounded-full text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors"
            >
              {isDownloading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : downloadDone ? (
                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>{isHindi ? 'डाउनलोड' : 'Download'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleShare()}
              disabled={isSharing}
              className="h-9 px-3.5 flex items-center gap-2 rounded-full text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors"
            >
              {isSharing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Share2 className="w-4 h-4" />}
              <span>{isHindi ? 'शेयर' : 'Share'}</span>
            </button>

            {onReplyMessage && (
              <button
                type="button"
                onClick={() => {
                  onReplyMessage(activeItem.id);
                  onClose();
                }}
                className="h-9 px-3.5 flex items-center gap-2 rounded-full text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors"
              >
                <Reply className="w-4 h-4" />
                <span>{isHindi ? 'जवाब' : 'Reply'}</span>
              </button>
            )}

            {activeItem.mediaType === 'image' && (
              <button
                type="button"
                onClick={() => (zoom > 1 ? handleZoomOut() : handleZoomIn())}
                className="sm:hidden h-9 px-3.5 flex items-center gap-2 rounded-full text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors"
              >
                {zoom > 1 ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
                <span>{zoom > 1 ? '1x' : (isHindi ? 'ज़ूम' : 'Zoom')}</span>
              </button>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
};
