import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Video } from '../types';
import {
  parseVideoUrl,
  formatDuration,
  getInitials,
  getOptimizedVideoStreamUrl,
  markCloudinaryTransformFailed,
  STOP_ALL_MEDIA_EVENT,
  stopAllMediaPlayback,
} from '../utils/videoUtils';
import { useRouter } from '../hooks/useRouter';
import { useTranslation } from '../i18n';
import { playbackProgressService } from '../services/playbackProgressService';
import { liveBroadcastService } from '../services/liveBroadcastService';
import { userService } from '../services/userService';
import { UserAvatar } from './UserAvatar';
import { isUserVerified } from '../utils/userUtils';
import { getAndroidBridge, isAndroidApkWebView } from '../utils/mediaDownloadShare';
import { safeCopyToClipboard } from '../utils/safeStorage';
import { 
  Play, 
  PlayCircle,
  Pause, 
  Volume2, 
  VolumeX, 
  Maximize, 
  Minimize, 
  RotateCcw, 
  RotateCw,
  ChevronsLeft,
  ChevronsRight,
  Tv,
  SkipForward,
  SkipBack,
  Settings,
  Clock,
  Share2,
  MoreVertical,
  Check,
  Repeat,
  Subtitles,
  ChevronRight,
  ChevronDown,
  ArrowLeft as ArrowLeftIcon,
  X as XIcon,
  Copy,
  Sliders,
  Gauge,
  Sparkles,
  Sun,
  Flag,
  Lock,
  Unlock,
  ExternalLink
} from 'lucide-react';
import { AdCampaign, PlayableVideoAd, User, VideoAdsConfig } from '../types';
import { videoAdEngine } from '../services/videoAdEngine';
import {
  evaluateNativePlayerAdEligibility,
  confirmNativePlayerAdRendered,
  releaseFailedNativePlayerAdAttempt,
} from '../services/nativeAdFrequencyService';
import { AdsterraNativePlayerOverlay } from './ads/AdsterraNativePlayerOverlay';

interface CustomVideoPlayerProps {
  video: Video;
  onEnded?: () => void;
  isTheaterMode?: boolean;
  onToggleTheaterMode?: () => void;
  seekToTime?: number;
  seekTrigger?: number;
  onNextVideo?: () => void;
  onPreviousVideo?: () => void;
  hasNextVideo?: boolean;
  hasPreviousVideo?: boolean;
  onReport?: () => void;
  onProgress?: (seconds: number) => void;
  viewerProfile?: User | null;
  activeAds?: AdCampaign[];
  videoAdsConfig?: VideoAdsConfig | null;
  onFullscreenChange?: (isFullscreen: boolean) => void;
}

declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady: () => void;
  }
}

const isDocumentBackgrounded = (): boolean => {
  if (typeof document === 'undefined') return false;
  return Boolean(document.hidden || document.visibilityState === 'hidden');
};

const teardownMediaElement = (el: HTMLMediaElement | null, unloadSrc: boolean) => {
  if (!el) return;
  try {
    el.pause();
    el.muted = true;
    el.defaultMuted = true;
    el.volume = 0;
    if (unloadSrc) {
      el.removeAttribute('src');
      el.load();
    }
  } catch (_) {}
};

export const CustomVideoPlayer: React.FC<CustomVideoPlayerProps> = ({ 
  video, 
  onEnded, 
  isTheaterMode = false, 
  onToggleTheaterMode,
  seekToTime,
  seekTrigger,
  onNextVideo,
  onPreviousVideo,
  hasNextVideo = false,
  hasPreviousVideo = false,
  onReport,
  onProgress,
  viewerProfile,
  activeAds,
  videoAdsConfig,
  onFullscreenChange,
}) => {
  const { navigate } = useRouter();
  const { t, isHindi } = useTranslation();
  const [useFallbackSource, setUseFallbackSource] = useState(false);
  const effectiveSourceUrl =
    useFallbackSource && video.fallbackVideoUrl ? video.fallbackVideoUrl : video.videoUrl;
  const parsedMedia = parseVideoUrl(effectiveSourceUrl);
  const videoParts = React.useMemo(() => {
    if (parsedMedia.type !== 'direct') return null;
    const candidateParts = useFallbackSource ? video.fallbackVideoParts : video.videoParts;
    return Array.isArray(candidateParts) && candidateParts.length > 1 ? candidateParts : null;
  }, [parsedMedia.type, useFallbackSource, video.videoParts, video.fallbackVideoParts]);

  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const driveIframeRef = useRef<HTMLIFrameElement>(null);
  const ytHostRef = useRef<HTMLDivElement>(null);
  const ytPlayerRef = useRef<any>(null);
  const isMountedRef = useRef<boolean>(true);
  const isUserPausedRef = useRef<boolean>(false);
  const hasStartedInitialAutoplayRef = useRef<boolean>(false);
  const pendingPartSeekRef = useRef<{ partIndex: number; localTime: number; shouldPlay: boolean } | null>(null);

  // Ambient Mode (Enhanced YouTube Ambient Light)
  const ambientVideoRef = useRef<HTMLVideoElement>(null);
  const ambientCanvasRef = useRef<HTMLCanvasElement>(null);
  const ytAmbientHostRef = useRef<HTMLDivElement>(null);
  const ytAmbientPlayerRef = useRef<any>(null);
  const mountedMediaElsRef = useRef<Set<HTMLMediaElement>>(new Set());

  const attachVideoRef = React.useCallback((el: HTMLVideoElement | null) => {
    if (videoRef.current && videoRef.current !== el) {
      mountedMediaElsRef.current.delete(videoRef.current);
      teardownMediaElement(videoRef.current, true);
    }
    videoRef.current = el;
    if (!el) return;
    const muted = isMutedRef.current;
    const vol = muted ? 0 : Math.max(0.05, volumeRef.current || 1);
    el.muted = muted;
    el.defaultMuted = muted;
    el.volume = vol;
    mountedMediaElsRef.current.add(el);
    return () => {
      mountedMediaElsRef.current.delete(el);
      teardownMediaElement(el, true);
      if (videoRef.current === el) {
        videoRef.current = null;
      }
    };
  }, []);

  const attachAmbientVideoRef = React.useCallback((el: HTMLVideoElement | null) => {
    if (ambientVideoRef.current && ambientVideoRef.current !== el) {
      mountedMediaElsRef.current.delete(ambientVideoRef.current);
      teardownMediaElement(ambientVideoRef.current, true);
    }
    ambientVideoRef.current = el;
    if (!el) return;
    el.muted = true;
    el.defaultMuted = true;
    el.volume = 0;
    mountedMediaElsRef.current.add(el);
    return () => {
      mountedMediaElsRef.current.delete(el);
      teardownMediaElement(el, true);
      if (ambientVideoRef.current === el) {
        ambientVideoRef.current = null;
      }
    };
  }, []);

  const attachAdVideoRef = React.useCallback((el: HTMLVideoElement | null) => {
    if (adVideoRef.current && adVideoRef.current !== el) {
      mountedMediaElsRef.current.delete(adVideoRef.current);
      teardownMediaElement(adVideoRef.current, true);
    }
    adVideoRef.current = el;
    if (!el) return;
    mountedMediaElsRef.current.add(el);
    return () => {
      mountedMediaElsRef.current.delete(el);
      teardownMediaElement(el, true);
      if (adVideoRef.current === el) {
        adVideoRef.current = null;
      }
    };
  }, []);

  const attachHiddenPreloadVideoRef = React.useCallback((el: HTMLVideoElement | null) => {
    if (!el) return;
    el.muted = true;
    el.defaultMuted = true;
    el.volume = 0;
    mountedMediaElsRef.current.add(el);
    return () => {
      mountedMediaElsRef.current.delete(el);
      teardownMediaElement(el, true);
    };
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    const handleResize = () => {
      setIsMobileViewport(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize, { passive: true });
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const [isAmbientMode, setIsAmbientMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('socialindia_ambient_mode');
      return saved === 'true';
    } catch {
      return false;
    }
  });

  const effectiveAmbientMode = isAmbientMode && !isMobileViewport;

  useEffect(() => {
    try {
      window.dispatchEvent(new CustomEvent('socialindia:ambient-mode-change', { detail: { enabled: effectiveAmbientMode } }));
    } catch {}
  }, [effectiveAmbientMode]);

  const [ambientIntensity, setAmbientIntensity] = useState<'subtle' | 'balanced' | 'ultra'>(() => {
    try {
      const saved = localStorage.getItem('socialindia_ambient_intensity');
      return (saved === 'subtle' || saved === 'balanced' || saved === 'ultra') ? saved : 'balanced';
    } catch {
      return 'balanced';
    }
  });

  const toggleAmbientMode = () => {
    setIsAmbientMode(prev => {
      const next = !prev;
      try {
        localStorage.setItem('socialindia_ambient_mode', String(next));
      } catch {}
      return next;
    });
  };

  const handleAmbientIntensityChange = (level: 'subtle' | 'balanced' | 'ultra') => {
    setAmbientIntensity(level);
    try {
      localStorage.setItem('socialindia_ambient_intensity', level);
    } catch {}
  };

  const [isMediaReady, setIsMediaReady] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [selectedQuality, setSelectedQuality] = useState('Auto');
  const [forceRawPlayback, setForceRawPlayback] = useState(false);
  const [retrySeed, setRetrySeed] = useState(0);
  const [autoMutedByPolicy, setAutoMutedByPolicy] = useState(false);
  const bufferingTimerRef = useRef<NodeJS.Timeout | null>(null);
  const autoRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasRetriedLoadRef = useRef(false);
  const autoNetworkRetriedRef = useRef(false);
  const hasPlayedPastStartRef = useRef(false);
  const lastSeekTriggerRef = useRef<number | undefined>(seekTrigger);

  const clearBufferingTimer = React.useCallback(() => {
    if (bufferingTimerRef.current) {
      clearTimeout(bufferingTimerRef.current);
      bufferingTimerRef.current = null;
    }
  }, []);

  const scheduleBufferingSpinner = React.useCallback(() => {
    clearBufferingTimer();
    bufferingTimerRef.current = setTimeout(() => {
      const vid = videoRef.current;
      if (vid && !isUserPausedRef.current && !activeAdRef.current && (vid.readyState < 3 || vid.seeking)) {
        setIsBuffering(true);
      }
    }, 550);
  }, [clearBufferingTimer]);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(video.duration || 0);
  const controlsVisibleRef = useRef(true);
  const lastUiTimeUpdateRef = useRef(0);
  const lastOnProgressCallRef = useRef(0);
  const lastDurationSetRef = useRef(video.duration || 0);
  const [activePartIndex, setActivePartIndex] = useState(0);
  const [partDurations, setPartDurations] = useState<number[]>(() => {
    if (!videoParts) return [];
    const sourcePartDurations = useFallbackSource ? video.fallbackVideoPartDurations : video.videoPartDurations;
    if (Array.isArray(sourcePartDurations) && sourcePartDurations.length === videoParts.length) {
      return sourcePartDurations.map((d) => (Number.isFinite(Number(d)) && Number(d) > 0 ? Number(d) : 0));
    }
    const fallbackPerPart = (video.duration || 0) / videoParts.length;
    return videoParts.map(() => fallbackPerPart);
  });

  const rawActivePartSrc = videoParts ? (videoParts[activePartIndex] || parsedMedia.embedUrl) : parsedMedia.embedUrl;
  const approxPartBytes = videoParts && video.fileSizeBytes
    ? Math.round(video.fileSizeBytes / videoParts.length)
    : video.fileSizeBytes;
  const approxPartDuration = videoParts
    ? (partDurations[activePartIndex] || Math.round((video.duration || 0) / videoParts.length))
    : video.duration;
  const activePartSrc = forceRawPlayback
    ? rawActivePartSrc
    : getOptimizedVideoStreamUrl(rawActivePartSrc, {
        quality: selectedQuality,
        isShort: video.isShort,
        fileSizeBytes: approxPartBytes,
        duration: approxPartDuration,
      });

  const partOffsets = React.useMemo(() => {
    if (!videoParts) return [0];
    const offsets: number[] = [];
    let acc = 0;
    for (let i = 0; i < videoParts.length; i++) {
      offsets.push(acc);
      acc += partDurations[i] || 0;
    }
    return offsets;
  }, [videoParts, partDurations]);

  const totalMultiPartDuration = React.useMemo(() => {
    if (!videoParts) return 0;
    const sum = partDurations.reduce((a, b) => a + (b || 0), 0);
    return sum > 0 ? sum : (video.duration || 0);
  }, [videoParts, partDurations, video.duration]);
  const [isCreatorVerified, setIsCreatorVerified] = useState(() =>
    isUserVerified(userService.getCachedUserProfile(video.creatorId))
  );
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const isMutedRef = useRef(false);
  const volumeRef = useRef(1);
  isMutedRef.current = isMuted;
  volumeRef.current = volume;
  const ytAutoplayWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const isAppFallbackFullscreenRef = useRef(false);
  const isAndroidApp = React.useMemo(() => isAndroidApkWebView(), []);
  const [isViewportPortrait, setIsViewportPortrait] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false
  );
  const isCssLandscapeRotated = isAndroidApp && isFullscreen && isViewportPortrait;
  const [showControls, setShowControls] = useState(true);

  useEffect(() => {
    onFullscreenChange?.(isFullscreen);
  }, [isFullscreen, onFullscreenChange]);

  // YouTube-Style Skippable Pre-Roll & Mid-Roll Video Ad State
  const [activePlayerAd, setActivePlayerAd] = useState<PlayableVideoAd | null>(null);
  const [adElapsedSeconds, setAdElapsedSeconds] = useState(0);
  const [adMuted, setAdMuted] = useState(false);
  const [adMediaDuration, setAdMediaDuration] = useState(15);
  const adVideoRef = useRef<HTMLVideoElement>(null);
  const activeAdRef = useRef<PlayableVideoAd | null>(null);
  const preRollPendingRef = useRef<boolean>(false);
  const [isPreRollPending, setIsPreRollPending] = useState<boolean>(false);
  const preRollAttemptedForVideoRef = useRef<string | null>(null);
  const lastMidRollSlotRef = useRef<number>(0);

  useEffect(() => {
    activeAdRef.current = activePlayerAd;
  }, [activePlayerAd]);

  // Adsterra Native Banner Overlay State (non-interruptive, 1 ad per 3 eligible views)
  const [showNativeOverlayAd, setShowNativeOverlayAd] = useState(false);
  const nativeAdDecisionRef = useRef<{ videoId: string; shouldShow: boolean } | null>(null);
  const nativeAdDismissedRef = useRef<string | null>(null);

  // YouTube Mobile Features State
  const [isScreenLocked, setIsScreenLocked] = useState(false);
  const [showUnlockPill, setShowUnlockPill] = useState(false);
  const unlockPillTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [isHolding2x, setIsHolding2x] = useState(false);
  const [isAutoplay, setIsAutoplay] = useState<boolean>(() => {
    try {
      return localStorage.getItem('socialindia_autoplay') !== 'false';
    } catch {
      return true;
    }
  });
  const [isDraggingTimeline, setIsDraggingTimeline] = useState(false);
  const [dragPreviewTime, setDragPreviewTime] = useState<number | null>(null);
  const isPlayingRef = useRef(false);
  const isDraggingTimelineRef = useRef(false);
  const isTimelineHoveredRef = useRef(false);
  const showPlayerMenuRef = useRef(false);
  const lastTouchInputTimeRef = useRef(0);
  const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const pointerStartPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const pointerMovedRef = useRef(false);
  const isLongPressTriggeredRef = useRef(false);

  useEffect(() => {
    let active = true;
    const cachedProfile = userService.getCachedUserProfile(video.creatorId);
    setIsCreatorVerified(isUserVerified(cachedProfile));

    userService.getUserProfile(video.creatorId, false)
      .then(profile => {
        if (active) setIsCreatorVerified(isUserVerified(profile));
      })
      .catch(error => console.error('Failed to load creator verification status:', error));

    return () => {
      active = false;
    };
  }, [video.creatorId]);

  // Reset the player UI immediately when navigating to a different video.
  // This prevents the previous video's ready/playing state leaking into the next one.
  useEffect(() => {
    isUserPausedRef.current = false;
    hasStartedInitialAutoplayRef.current = false;
    pendingPartSeekRef.current = null;
    hasRetriedLoadRef.current = false;
    autoNetworkRetriedRef.current = false;
    if (autoRetryTimerRef.current) {
      clearTimeout(autoRetryTimerRef.current);
      autoRetryTimerRef.current = null;
    }
    hasPlayedPastStartRef.current = false;
    clearBufferingTimer();
    setUseFallbackSource(false);
    setAutoMutedByPolicy(false);
    setForceRawPlayback(false);
    setMediaError(null);
    setActivePartIndex(0);
    const initialParts = Array.isArray(video.videoParts) && video.videoParts.length > 1 ? video.videoParts : null;
    if (initialParts) {
      if (Array.isArray(video.videoPartDurations) && video.videoPartDurations.length === initialParts.length) {
        setPartDurations(video.videoPartDurations.map((d) => (Number.isFinite(Number(d)) && Number(d) > 0 ? Number(d) : 0)));
      } else {
        const fallbackPerPart = (video.duration || 0) / initialParts.length;
        setPartDurations(initialParts.map(() => fallbackPerPart));
      }
    } else {
      setPartDurations([]);
    }
    setIsMediaReady(false);
    setIsBuffering(false);
    setIsPlaying(false);
    setCurrentTime(0);
    lastUiTimeUpdateRef.current = 0;
    lastOnProgressCallRef.current = 0;
    const initDur = video.duration || 0;
    lastDurationSetRef.current = initDur;
    setDuration(initDur);
    setShowControls(true);
    setIsScreenLocked(false);
    setShowUnlockPill(false);
    setIsHolding2x(false);
    setIsDraggingTimeline(false);
    isDraggingTimelineRef.current = false;
    setDragPreviewTime(null);
    setActivePlayerAd(null);
    activeAdRef.current = null;
    preRollPendingRef.current = false;
    setIsPreRollPending(false);
    setAdElapsedSeconds(0);
    setShowNativeOverlayAd(false);
    nativeAdDecisionRef.current = null;
    nativeAdDismissedRef.current = null;
    lastMidRollSlotRef.current = 0;
    hasAppliedSeekRef.current = false;
    setShowResumeBadge(false);
  }, [video.videoId, video.videoUrl, clearBufferingTimer]);

  // Strict media cleanup on unmount, stop-all event, or source change so audio never leaks in background
  const clearYtAutoplayWatchdog = React.useCallback(() => {
    if (ytAutoplayWatchdogRef.current) {
      clearTimeout(ytAutoplayWatchdogRef.current);
      ytAutoplayWatchdogRef.current = null;
    }
  }, []);

  const stopAllPlayerMedia = React.useCallback((unloadSrc: boolean) => {
    clearYtAutoplayWatchdog();
    mountedMediaElsRef.current.forEach((el) => {
      teardownMediaElement(el, unloadSrc);
    });
    teardownMediaElement(videoRef.current, unloadSrc);
    teardownMediaElement(ambientVideoRef.current, unloadSrc);
    teardownMediaElement(adVideoRef.current, unloadSrc);
    if (unloadSrc) {
      mountedMediaElsRef.current.clear();
    }

    if (ytPlayerRef.current) {
      try {
        ytPlayerRef.current.mute?.();
        ytPlayerRef.current.pauseVideo?.();
        if (unloadSrc) {
          ytPlayerRef.current.stopVideo?.();
          ytPlayerRef.current.destroy?.();
          ytPlayerRef.current = null;
        }
      } catch (_) {}
    }
    if (ytAmbientPlayerRef.current) {
      try {
        ytAmbientPlayerRef.current.mute?.();
        ytAmbientPlayerRef.current.pauseVideo?.();
        if (unloadSrc) {
          ytAmbientPlayerRef.current.stopVideo?.();
          ytAmbientPlayerRef.current.destroy?.();
          ytAmbientPlayerRef.current = null;
        }
      } catch (_) {}
    }
    if (unloadSrc) {
      const clearYtHost = (host: HTMLDivElement | null) => {
        if (!host) return;
        host.querySelectorAll('iframe').forEach((frame) => {
          try {
            frame.contentWindow?.postMessage('{"event":"command","func":"mute","args":""}', '*');
            frame.contentWindow?.postMessage('{"event":"command","func":"pauseVideo","args":""}', '*');
            frame.contentWindow?.postMessage('{"event":"command","func":"stopVideo","args":""}', '*');
            frame.src = 'about:blank';
            frame.remove();
          } catch (_) {}
        });
        host.replaceChildren();
      };
      clearYtHost(ytHostRef.current);
      clearYtHost(ytAmbientHostRef.current);
    }
    if (unloadSrc && driveIframeRef.current) {
      try {
        driveIframeRef.current.src = 'about:blank';
      } catch (_) {}
    }
  }, [clearYtAutoplayWatchdog]);

  useEffect(() => {
    const handleGlobalStop = (unload = false) => {
      isUserPausedRef.current = true;
      preRollPendingRef.current = false;
      activeAdRef.current = null;
      setIsPreRollPending(false);
      setActivePlayerAd(null);
      setIsPlaying(false);
      setIsBuffering(false);
      clearBufferingTimer();
      if (autoRetryTimerRef.current) {
        clearTimeout(autoRetryTimerRef.current);
        autoRetryTimerRef.current = null;
      }
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      if (singleClickTimeoutRef.current) {
        clearTimeout(singleClickTimeoutRef.current);
        singleClickTimeoutRef.current = null;
      }
      stopAllPlayerMedia(unload);
    };
    const onStopEvent = () => handleGlobalStop(false);
    const onPageHide = () => handleGlobalStop(true);
    const handleVisibilityChange = () => {
      if (isDocumentBackgrounded()) {
        handleGlobalStop(false);
      }
    };
    window.addEventListener(STOP_ALL_MEDIA_EVENT, onStopEvent);
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('freeze', onStopEvent);
    return () => {
      window.removeEventListener(STOP_ALL_MEDIA_EVENT, onStopEvent);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('freeze', onStopEvent);
    };
  }, [stopAllPlayerMedia, clearBufferingTimer]);

  // Only tear down all player media on component unmount; individual <video> swaps are
  // cleaned up via attachVideoRef's per-element ref cleanup so a URL transition never wipes the new <video>.
  useEffect(() => {
    return () => {
      isMountedRef.current = false;
      clearBufferingTimer();
      clearYtAutoplayWatchdog();
      if (autoRetryTimerRef.current) {
        clearTimeout(autoRetryTimerRef.current);
        autoRetryTimerRef.current = null;
      }
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      if (singleClickTimeoutRef.current) {
        clearTimeout(singleClickTimeoutRef.current);
        singleClickTimeoutRef.current = null;
      }
      if (doubleTapFeedbackTimeoutRef.current) {
        clearTimeout(doubleTapFeedbackTimeoutRef.current);
        doubleTapFeedbackTimeoutRef.current = null;
      }
      if (unlockPillTimerRef.current) {
        clearTimeout(unlockPillTimerRef.current);
        unlockPillTimerRef.current = null;
      }
      stopAllPlayerMedia(true);
    };
  }, [stopAllPlayerMedia, clearBufferingTimer, clearYtAutoplayWatchdog]);

  // Dynamic Live Stream Status (auto-detects when stream ends on YouTube)
  const [isLiveStream, setIsLiveStream] = useState<boolean>(() =>
    Boolean(video.isLive && !liveBroadcastService.isLiveEnded(video.videoId))
  );

  useEffect(() => {
    setIsLiveStream(Boolean(video.isLive && !liveBroadcastService.isLiveEnded(video.videoId)));
  }, [video.videoId, video.isLive]);

  useEffect(() => {
    const handleStreamEnded = (e: any) => {
      if (!e.detail?.videoId || e.detail.videoId === video.videoId) {
        setIsLiveStream(false);
        if (e.detail?.duration) {
          setDuration(e.detail.duration);
        }
      }
    };
    window.addEventListener('socialindia:live-stream-ended', handleStreamEnded);
    return () => window.removeEventListener('socialindia:live-stream-ended', handleStreamEnded);
  }, [video.videoId]);

  // Resume Playback from Last Watched Position (YouTube Style)
  const [showResumeBadge, setShowResumeBadge] = useState(false);
  const hasAppliedSeekRef = useRef(false);

  // Reset seek applied state when switching videos
  useEffect(() => {
    hasAppliedSeekRef.current = false;
    setShowResumeBadge(false);
  }, [video.videoId]);

  // Auto-dismiss resume notification badge after 6 seconds
  useEffect(() => {
    if (showResumeBadge) {
      const timer = setTimeout(() => setShowResumeBadge(false), 6000);
      return () => clearTimeout(timer);
    }
  }, [showResumeBadge]);

  const seekToGlobalTime = React.useCallback((targetTime: number, shouldPlayAfterSeek?: boolean) => {
    const clampedTarget = Math.max(0, targetTime);
    setCurrentTime(clampedTarget);

    if (parsedMedia.type === 'youtube' && ytPlayerRef.current?.seekTo) {
      try {
        ytPlayerRef.current.seekTo(clampedTarget, true);
        if (ytAmbientPlayerRef.current?.seekTo) {
          ytAmbientPlayerRef.current.seekTo(clampedTarget, true);
        }
        if (shouldPlayAfterSeek && !isUserPausedRef.current) {
          ytPlayerRef.current.playVideo?.();
          if (effectiveAmbientMode) ytAmbientPlayerRef.current?.playVideo?.();
          setIsPlaying(true);
        }
      } catch (err) {
        console.warn('YT seek failed:', err);
      }
      return;
    }

    if (videoParts && videoParts.length > 1) {
      let targetIdx = videoParts.length - 1;
      for (let i = 0; i < videoParts.length; i++) {
        const start = partOffsets[i] || 0;
        const end = start + (partDurations[i] || 0);
        if (clampedTarget < end || i === videoParts.length - 1) {
          targetIdx = i;
          break;
        }
      }
      const localTime = Math.max(0, clampedTarget - (partOffsets[targetIdx] || 0));
      if (targetIdx === activePartIndex && videoRef.current) {
        videoRef.current.currentTime = localTime;
        if (ambientVideoRef.current) {
          ambientVideoRef.current.currentTime = localTime;
        }
        if (shouldPlayAfterSeek && !isUserPausedRef.current) {
          videoRef.current.play().then(() => {
            if (!isMountedRef.current || isUserPausedRef.current) {
              videoRef.current?.pause();
              return;
            }
            if (effectiveAmbientMode) ambientVideoRef.current?.play().catch(() => {});
            setIsPlaying(true);
          }).catch(() => {});
        }
      } else {
        pendingPartSeekRef.current = {
          partIndex: targetIdx,
          localTime,
          shouldPlay: shouldPlayAfterSeek ?? !isUserPausedRef.current,
        };
        setIsBuffering(true);
        setActivePartIndex(targetIdx);
      }
      return;
    }

    if (videoRef.current) {
      videoRef.current.currentTime = clampedTarget;
      if (ambientVideoRef.current) {
        ambientVideoRef.current.currentTime = clampedTarget;
      }
      if (shouldPlayAfterSeek && !isUserPausedRef.current) {
        videoRef.current.play().then(() => {
          if (!isMountedRef.current || isUserPausedRef.current) {
            videoRef.current?.pause();
            return;
          }
          if (effectiveAmbientMode) ambientVideoRef.current?.play().catch(() => {});
          setIsPlaying(true);
        }).catch(() => {});
      }
    }
  }, [parsedMedia.type, videoParts, partOffsets, partDurations, activePartIndex, effectiveAmbientMode]);

  // Apply initial resume seek ONCE before playback progresses (never hijack active playback on background history hydration)
  useEffect(() => {
    if (!seekToTime || seekToTime <= 5 || hasAppliedSeekRef.current || hasPlayedPastStartRef.current) return;
    if (parsedMedia.type === 'youtube' && ytPlayerRef.current?.seekTo) {
      try {
        seekToGlobalTime(seekToTime, false);
        hasAppliedSeekRef.current = true;
        setShowResumeBadge(true);
      } catch (_) {}
    } else if (videoRef.current && videoRef.current.readyState >= 1) {
      try {
        seekToGlobalTime(seekToTime, false);
        hasAppliedSeekRef.current = true;
        setShowResumeBadge(true);
      } catch (_) {}
    }
  }, [seekToTime, parsedMedia.type, seekToGlobalTime]);

  // Monitor network connectivity for automatic buffering indication (skip local offline blobs)
  useEffect(() => {
    const handleOffline = () => {
      if (activePartSrc?.startsWith('blob:') || rawActivePartSrc?.startsWith('blob:')) return;
      setIsBuffering(true);
    };
    const handleOnline = () => {
      if (isPlaying) setIsBuffering(false);
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [isPlaying, activePartSrc, rawActivePartSrc]);

  // Dynamic ambient glow spread, blur, and opacity settings based on user-chosen intensity
  const ambientConfig = React.useMemo(() => {
    switch (ambientIntensity) {
      case 'subtle':
        return {
          blur: 'blur(36px)',
          saturate: 'saturate(150%)',
          opacity: isPlaying ? 0.6 : 0.35,
          scale: 'scale(1.08)',
          spreadClass: '-top-12 sm:-inset-5 md:-inset-8 md:-top-16'
        };
      case 'ultra':
        return {
          blur: 'blur(76px)',
          saturate: 'saturate(220%)',
          opacity: isPlaying ? 0.95 : 0.55,
          scale: 'scale(1.22)',
          spreadClass: '-inset-8 sm:-inset-12 md:-inset-18'
        };
      case 'balanced':
      default:
        return {
          blur: 'blur(56px)',
          saturate: 'saturate(180%)',
          opacity: isPlaying ? 0.8 : 0.45,
          scale: 'scale(1.15)',
          spreadClass: '-inset-5 -top-12 sm:-inset-8 md:-inset-12 md:-top-16'
        };
    }
  }, [ambientIntensity, isPlaying]);

  // Keep ambient video element paused unless both ambient mode and primary playback are active
  useEffect(() => {
    const amb = ambientVideoRef.current;
    if (!amb) return;
    if (isPlaying && effectiveAmbientMode && !isUserPausedRef.current) {
      if (videoRef.current) {
        amb.currentTime = videoRef.current.currentTime;
      }
      amb.play().catch(() => {});
    } else {
      amb.pause();
    }
  }, [isPlaying, effectiveAmbientMode]);

  // Handle explicit timestamp clicks from video title/description without causing extra seeks on initial load
  useEffect(() => {
    if (seekTrigger === undefined || seekTrigger === lastSeekTriggerRef.current) return;
    lastSeekTriggerRef.current = seekTrigger;
    if (seekToTime !== undefined && seekToTime >= 0) {
      hasAppliedSeekRef.current = true;
      seekToGlobalTime(seekToTime, true);
    }
  }, [seekTrigger, seekToTime, seekToGlobalTime]);

  const startYouTubePlaybackWithFallback = React.useCallback((player: any, isRetryMuted = false) => {
    if (!player || !isMountedRef.current || isDocumentBackgrounded() || isUserPausedRef.current || activeAdRef.current || preRollPendingRef.current) {
      return;
    }
    clearYtAutoplayWatchdog();
    hasStartedInitialAutoplayRef.current = true;
    try {
      if (isMutedRef.current || isRetryMuted) {
        player.mute?.();
      } else {
        player.unMute?.();
        player.setVolume?.(Math.round(Math.max(0.05, volumeRef.current || 1) * 100));
      }
      player.playVideo?.();
      if (effectiveAmbientMode) {
        ytAmbientPlayerRef.current?.mute?.();
        ytAmbientPlayerRef.current?.playVideo?.();
      }
    } catch (_) {}

    // YouTube's playVideo() postMessage does not throw when browsers block unmuted autoplay;
    // detect UNSTARTED (-1), CUED (5), or silently PAUSED (2) and fall back to muted autoplay cleanly.
    ytAutoplayWatchdogRef.current = setTimeout(() => {
      if (
        !isMountedRef.current ||
        isDocumentBackgrounded() ||
        isUserPausedRef.current ||
        activeAdRef.current ||
        preRollPendingRef.current ||
        ytPlayerRef.current !== player
      ) {
        return;
      }
      let state: number | undefined;
      try {
        state = player.getPlayerState?.();
      } catch (_) {}

      if (state === 1) {
        return;
      }
      if (state === 3) {
        // Still buffering; check once more shortly before forcing mute
        ytAutoplayWatchdogRef.current = setTimeout(() => {
          if (
            !isMountedRef.current ||
            isDocumentBackgrounded() ||
            isUserPausedRef.current ||
            activeAdRef.current ||
            preRollPendingRef.current ||
            ytPlayerRef.current !== player
          ) {
            return;
          }
          let lateState: number | undefined;
          try {
            lateState = player.getPlayerState?.();
          } catch (_) {}
          if (lateState !== 1 && lateState !== 3 && !isRetryMuted) {
            try {
              player.mute?.();
              isMutedRef.current = true;
              setIsMuted(true);
              setAutoMutedByPolicy(true);
              player.playVideo?.();
              if (effectiveAmbientMode) {
                ytAmbientPlayerRef.current?.mute?.();
                ytAmbientPlayerRef.current?.playVideo?.();
              }
            } catch (_) {}
          }
        }, 900);
        return;
      }

      if (!isRetryMuted) {
        try {
          player.mute?.();
          isMutedRef.current = true;
          setIsMuted(true);
          setAutoMutedByPolicy(true);
          player.playVideo?.();
          if (effectiveAmbientMode) {
            ytAmbientPlayerRef.current?.mute?.();
            ytAmbientPlayerRef.current?.playVideo?.();
          }
          setIsPlaying(true);
        } catch (_) {}
      } else {
        setIsPlaying(false);
      }
    }, isRetryMuted ? 700 : 650);
  }, [clearYtAutoplayWatchdog, effectiveAmbientMode]);

  // Direct HTML5 startup stall-recovery watchdog (prevents infinite spinning circle on slow/hanging streams)
  const attemptDirectPlay = React.useCallback(() => {
    const vid = videoRef.current;
    if (!vid || !isMountedRef.current || isDocumentBackgrounded() || isUserPausedRef.current || activeAdRef.current || preRollPendingRef.current) return;
    const muted = isMutedRef.current;
    const vol = muted ? 0 : Math.max(0.05, volumeRef.current || 1);
    vid.muted = muted;
    vid.defaultMuted = muted;
    vid.volume = vol;

    const playPromise = vid.play();
    if (playPromise !== undefined) {
      playPromise
        .then(() => {
          if (!isMountedRef.current || isDocumentBackgrounded() || isUserPausedRef.current || activeAdRef.current || videoRef.current !== vid) {
            teardownMediaElement(vid, videoRef.current !== vid);
            return;
          }
          hasStartedInitialAutoplayRef.current = true;
          clearBufferingTimer();
          setIsBuffering(false);
          setIsMediaReady(true);
          setIsPlaying(true);
        })
        .catch(() => {
          if (!isMountedRef.current || isDocumentBackgrounded() || isUserPausedRef.current || activeAdRef.current || videoRef.current !== vid) {
            teardownMediaElement(vid, videoRef.current !== vid);
            return;
          }
          vid.muted = true;
          vid.defaultMuted = true;
          vid.volume = 0;
          isMutedRef.current = true;
          setIsMuted(true);
          setAutoMutedByPolicy(true);
          vid.play()
            .then(() => {
              if (!isMountedRef.current || isDocumentBackgrounded() || isUserPausedRef.current || activeAdRef.current || videoRef.current !== vid) {
                teardownMediaElement(vid, videoRef.current !== vid);
                return;
              }
              hasStartedInitialAutoplayRef.current = true;
              clearBufferingTimer();
              setIsBuffering(false);
              setIsMediaReady(true);
              setIsPlaying(true);
            })
            .catch(() => {
              setIsPlaying(false);
            });
        });
    } else {
      hasStartedInitialAutoplayRef.current = true;
    }
  }, [clearBufferingTimer]);

  useEffect(() => {
    if (parsedMedia.type !== 'direct' || isMediaReady || mediaError) return;

    const isLocalBlob = Boolean(activePartSrc?.startsWith('blob:') || rawActivePartSrc?.startsWith('blob:'));
    const slowStartupTimer = isLocalBlob
      ? null
      : setTimeout(() => {
          const vid = videoRef.current;
          if (
            isMountedRef.current &&
            vid &&
            vid.readyState < 2 &&
            !isUserPausedRef.current &&
            !activeAdRef.current
          ) {
            setIsBuffering(true);
          }
        }, 900);

    const fastFallbackTimer = setTimeout(() => {
      const vid = videoRef.current;
      if (!isMountedRef.current || !vid || vid.readyState >= 2 || isUserPausedRef.current) return;

      if (isLocalBlob && !useFallbackSource && video.fallbackVideoUrl) {
        setUseFallbackSource(true);
        setForceRawPlayback(false);
        setActivePartIndex(0);
        setIsMediaReady(false);
        setIsBuffering(true);
        hasStartedInitialAutoplayRef.current = false;
        return;
      }

      if (!forceRawPlayback && activePartSrc !== rawActivePartSrc) {
        markCloudinaryTransformFailed(activePartSrc);
        pendingPartSeekRef.current = {
          partIndex: activePartIndex,
          localTime: vid.currentTime || 0,
          shouldPlay: !isUserPausedRef.current,
        };
        setForceRawPlayback(true);
        return;
      }

      if (!hasRetriedLoadRef.current && vid.networkState !== 2) {
        hasRetriedLoadRef.current = true;
        try {
          vid.load();
          attemptDirectPlay();
        } catch {}
      }
    }, 4500);

    return () => {
      if (slowStartupTimer) clearTimeout(slowStartupTimer);
      clearTimeout(fastFallbackTimer);
    };
  }, [
    parsedMedia.type,
    isMediaReady,
    mediaError,
    forceRawPlayback,
    activePartSrc,
    rawActivePartSrc,
    activePartIndex,
    retrySeed,
    attemptDirectPlay,
  ]);

  // Immediately sync readyState for fast local offline blobs whose events may fire synchronously on mount
  useEffect(() => {
    if (parsedMedia.type !== 'direct') return;
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.readyState >= 2) {
      clearBufferingTimer();
      setIsMediaReady(true);
      setIsBuffering(false);
      setMediaError(null);
      if (!hasStartedInitialAutoplayRef.current && !isUserPausedRef.current && !pendingPartSeekRef.current) {
        attemptDirectPlay();
      }
    }
  }, [parsedMedia.type, activePartSrc, retrySeed, clearBufferingTimer, attemptDirectPlay]);

  // Custom Timeline & Controls State
  const timelineRef = useRef<HTMLDivElement>(null);
  const [isTimelineHovered, setIsTimelineHovered] = useState(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPercent, setHoverPercent] = useState<number>(0);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [isCaptionsOn, setIsCaptionsOn] = useState<boolean>(() => {
    try {
      return localStorage.getItem('socialindia_captions') === 'true';
    } catch {
      return false;
    }
  });
  const [isSavedWatchLater, setIsSavedWatchLater] = useState(false);
  const [showPlayerMenu, setShowPlayerMenu] = useState(false);
  const [playerMenuAnchor, setPlayerMenuAnchor] = useState<'top' | 'bottom'>('top');
  const [playerSubMenu, setPlayerSubMenu] = useState<'main' | 'speed' | 'quality' | 'ambient'>('main');
  const [isLooping, setIsLooping] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const toggleAutoplaySetting = () => {
    setIsAutoplay((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('socialindia_autoplay', String(next));
        window.dispatchEvent(new CustomEvent('socialindia:autoplay-change', { detail: { enabled: next } }));
      } catch {}
      return next;
    });
  };

  const toggleCaptionsSetting = () => {
    setIsCaptionsOn((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('socialindia_captions', String(next));
        window.dispatchEvent(new CustomEvent('socialindia:captions-change', { detail: { enabled: next } }));
      } catch {}
      return next;
    });
  };

  const toggleLoop = () => {
    setIsLooping(prev => {
      const next = !prev;
      if (videoRef.current) {
        videoRef.current.loop = !videoParts && next;
      }
      return next;
    });
  };

  const handleCopyLink = () => {
    const shareUrl = video.isShort
      ? `${window.location.origin}/#/clips/${video.videoId}`
      : window.location.href;
    void safeCopyToClipboard(shareUrl);
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2200);
  };


  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    showPlayerMenuRef.current = showPlayerMenu;
  }, [showPlayerMenu]);

  useEffect(() => {
    const onAutoplayChange = (e: Event) => {
      const detail = (e as CustomEvent<{ enabled?: boolean }>).detail;
      if (typeof detail?.enabled === 'boolean') setIsAutoplay(detail.enabled);
    };
    const onCaptionsChange = (e: Event) => {
      const detail = (e as CustomEvent<{ enabled?: boolean }>).detail;
      if (typeof detail?.enabled === 'boolean') setIsCaptionsOn(detail.enabled);
    };
    window.addEventListener('socialindia:autoplay-change', onAutoplayChange);
    window.addEventListener('socialindia:captions-change', onCaptionsChange);
    return () => {
      window.removeEventListener('socialindia:autoplay-change', onAutoplayChange);
      window.removeEventListener('socialindia:captions-change', onCaptionsChange);
    };
  }, []);

  useEffect(() => {
    if (!showPlayerMenu || !isMobileViewport || isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowPlayerMenu(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showPlayerMenu, isMobileViewport, isFullscreen]);

  useEffect(() => {
    isTimelineHoveredRef.current = isTimelineHovered;
  }, [isTimelineHovered]);

  const hideControlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const clearControlsHideTimer = React.useCallback(() => {
    if (hideControlsTimeoutRef.current) {
      clearTimeout(hideControlsTimeoutRef.current);
      hideControlsTimeoutRef.current = null;
    }
  }, []);

  const scheduleControlsAutoHide = React.useCallback((delayMs: number = 3600) => {
    clearControlsHideTimer();
    if (
      isPlayingRef.current &&
      !isDraggingTimelineRef.current &&
      !isTimelineHoveredRef.current &&
      !showPlayerMenuRef.current &&
      !activeAdRef.current
    ) {
      hideControlsTimeoutRef.current = setTimeout(() => {
        if (
          isPlayingRef.current &&
          !isDraggingTimelineRef.current &&
          !isTimelineHoveredRef.current &&
          !showPlayerMenuRef.current &&
          !activeAdRef.current
        ) {
          setShowControls(false);
        }
      }, delayMs);
    }
  }, [clearControlsHideTimer]);

  const keepControlsVisible = React.useCallback((delayMs: number = 3600) => {
    setShowControls(true);
    scheduleControlsAutoHide(delayMs);
  }, [scheduleControlsAutoHide]);

  const getTimelineRatioFromClientXY = (clientX: number, clientY: number): number => {
    if (!timelineRef.current) return 0;
    const rect = timelineRef.current.getBoundingClientRect();
    if (isCssLandscapeRotated) {
      if (!rect.height) return 0;
      return Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    }
    if (!rect.width) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  const handleTimelineMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!timelineRef.current || !duration) return;
    if (Date.now() - lastTouchInputTimeRef.current < 700) return;
    const pos = getTimelineRatioFromClientXY(e.clientX, e.clientY);
    setHoverPercent(pos * 100);
    setHoverTime(pos * duration);
    isTimelineHoveredRef.current = true;
    setIsTimelineHovered(true);
    clearControlsHideTimer();
  };

  const handleTimelineMouseLeave = () => {
    isTimelineHoveredRef.current = false;
    setIsTimelineHovered(false);
    if (!isDraggingTimelineRef.current) {
      setHoverTime(null);
      scheduleControlsAutoHide(3200);
    }
  };

  const handleTimelineTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    lastTouchInputTimeRef.current = Date.now();
    clearControlsHideTimer();
    isDraggingTimelineRef.current = true;
    setIsDraggingTimeline(true);
    setShowControls(true);
    const touch = e.touches[0];
    if (touch && duration) {
      const pos = getTimelineRatioFromClientXY(touch.clientX, touch.clientY);
      const targetTime = pos * duration;
      setHoverPercent(pos * 100);
      setHoverTime(targetTime);
      setDragPreviewTime(targetTime);
      isTimelineHoveredRef.current = true;
      setIsTimelineHovered(true);
    }
  };

  const handleTimelineTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!timelineRef.current || !duration) return;
    const touch = e.touches[0];
    if (!touch) return;
    const pos = getTimelineRatioFromClientXY(touch.clientX, touch.clientY);
    const targetTime = pos * duration;
    setHoverPercent(pos * 100);
    setHoverTime(targetTime);
    setDragPreviewTime(targetTime);
    isTimelineHoveredRef.current = true;
    setIsTimelineHovered(true);
  };

  const handleTimelineTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    lastTouchInputTimeRef.current = Date.now();
    const finalTime = dragPreviewTime;
    isDraggingTimelineRef.current = false;
    setIsDraggingTimeline(false);
    isTimelineHoveredRef.current = false;
    setIsTimelineHovered(false);
    setHoverTime(null);
    setDragPreviewTime(null);
    if (finalTime !== null && Number.isFinite(finalTime)) {
      seekToGlobalTime(finalTime);
    }
    scheduleControlsAutoHide(3600);
  };

  const handleTimelineSeekClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!timelineRef.current || !duration) return;
    const pos = getTimelineRatioFromClientXY(e.clientX, e.clientY);
    const targetTime = pos * duration;
    seekToGlobalTime(targetTime);
    keepControlsVisible(3200);
  };

  const handleSpeedChange = (speed: number) => {
    setPlaybackSpeed(speed);
    if (parsedMedia.type === 'youtube' && ytPlayerRef.current?.setPlaybackRate) {
      ytPlayerRef.current.setPlaybackRate(speed);
      try {
        ytAmbientPlayerRef.current?.setPlaybackRate(speed);
      } catch (_) {}
    } else if (videoRef.current) {
      videoRef.current.playbackRate = speed;
      if (ambientVideoRef.current) {
        ambientVideoRef.current.playbackRate = speed;
      }
    }
    setShowPlayerMenu(false);
  };

  // Auto-hide controls smoothly after mouse inactivity on desktop (ignores synthetic post-tap mouse events)
  const handleMouseMove = () => {
    if (Date.now() - lastTouchInputTimeRef.current < 700) return;
    keepControlsVisible(3000);
  };

  const handleMouseLeave = () => {
    if (Date.now() - lastTouchInputTimeRef.current < 700) return;
    if (isPlayingRef.current && !isDraggingTimelineRef.current && !showPlayerMenuRef.current) {
      setShowControls(false);
    }
  };

  useEffect(() => {
    if (isPlaying && !showPlayerMenu) {
      scheduleControlsAutoHide(3600);
    } else {
      setShowControls(true);
      clearControlsHideTimer();
    }
    return () => {
      clearControlsHideTimer();
    };
  }, [isPlaying, showPlayerMenu, scheduleControlsAutoHide, clearControlsHideTimer]);

  // Trigger YouTube-Style Skippable Pre-Roll Video Ad when loading a non-live video
  useEffect(() => {
    if (preRollAttemptedForVideoRef.current === video.videoId) return;
    preRollAttemptedForVideoRef.current = video.videoId;

    let active = true;
    let completed = false;
    const isOfflineMedia = Boolean(activePartSrc?.startsWith('blob:') || rawActivePartSrc?.startsWith('blob:'));
    const adsExplicitlyDisabled =
      videoAdsConfig?.enabled === false || videoAdsConfig?.preRollEnabled === false;
    const mightHavePreRoll = !video.isLive && !isOfflineMedia && !adsExplicitlyDisabled;

    if (!mightHavePreRoll) {
      preRollPendingRef.current = false;
      setIsPreRollPending(false);
      completed = true;
      return;
    }

    preRollPendingRef.current = true;
    setIsPreRollPending(true);

    videoAdEngine
      .resolvePreRollAd(video, viewerProfile, activeAds)
      .then(({ ad }) => {
        if (!active || !isMountedRef.current) return;
        completed = true;
        preRollPendingRef.current = false;
        setIsPreRollPending(false);
        if (!ad) {
          if (!isDocumentBackgrounded() && !isUserPausedRef.current && !activeAdRef.current) {
            if (parsedMedia.type === 'youtube' && ytPlayerRef.current) {
              startYouTubePlaybackWithFallback(ytPlayerRef.current);
            } else if (videoRef.current) {
              attemptDirectPlay();
            }
          }
          return;
        }
        if (isDocumentBackgrounded() || isUserPausedRef.current) {
          return;
        }
        activeAdRef.current = ad;
        setActivePlayerAd(ad);
        setAdElapsedSeconds(0);
        setAdMediaDuration(ad.durationSeconds || 15);
        setAdMuted(false);
        videoAdEngine.recordAdStart(ad);

        // Pause main media cleanly while ad plays
        clearYtAutoplayWatchdog();
        try {
          ytPlayerRef.current?.pauseVideo?.();
          ytAmbientPlayerRef.current?.pauseVideo?.();
        } catch (_) {}
        if (videoRef.current && !videoRef.current.paused) {
          videoRef.current.pause();
        }
        ambientVideoRef.current?.pause();
      })
      .catch(() => {
        if (!active || !isMountedRef.current) return;
        completed = true;
        preRollPendingRef.current = false;
        setIsPreRollPending(false);
        if (!isDocumentBackgrounded() && !isUserPausedRef.current && !activeAdRef.current) {
          if (parsedMedia.type === 'youtube' && ytPlayerRef.current) {
            startYouTubePlaybackWithFallback(ytPlayerRef.current);
          } else if (videoRef.current) {
            attemptDirectPlay();
          }
        }
      });

    return () => {
      active = false;
      preRollPendingRef.current = false;
      if (!completed && preRollAttemptedForVideoRef.current === video.videoId) {
        preRollAttemptedForVideoRef.current = null;
      }
    };
  }, [video.videoId]);

  // Safety net: start YouTube-style autoplay as soon as media is ready & pre-roll gate is clear
  useEffect(() => {
    if (
      isPreRollPending ||
      activePlayerAd ||
      isUserPausedRef.current ||
      mediaError ||
      hasStartedInitialAutoplayRef.current
    ) {
      return;
    }
    if (parsedMedia.type === 'direct') {
      const vid = videoRef.current;
      if (vid && vid.paused && vid.readyState >= 2) {
        attemptDirectPlay();
      }
    } else if (parsedMedia.type === 'youtube' && isMediaReady && ytPlayerRef.current) {
      let state: number | undefined;
      try {
        state = ytPlayerRef.current.getPlayerState?.();
      } catch (_) {}
      if (state !== 1 && state !== 3) {
        startYouTubePlaybackWithFallback(ytPlayerRef.current);
      }
    }
  }, [
    isPreRollPending,
    isMediaReady,
    activePlayerAd,
    mediaError,
    parsedMedia.type,
    activePartSrc,
    attemptDirectPlay,
    startYouTubePlaybackWithFallback,
  ]);

  // Trigger Adsterra Native Banner overlay once playback actually starts (every 3 eligible views)
  useEffect(() => {
    if (videoAdsConfig?.enabled === false) {
      setShowNativeOverlayAd(false);
      return;
    }
    if (!isPlaying || !isMediaReady || activePlayerAd || mediaError) {
      return;
    }
    if (nativeAdDismissedRef.current === video.videoId) {
      return;
    }

    if (nativeAdDecisionRef.current?.videoId === video.videoId) {
      if (nativeAdDecisionRef.current.shouldShow) {
        setShowNativeOverlayAd(true);
      }
      return;
    }

    const decision = evaluateNativePlayerAdEligibility({
      videoId: video.videoId,
      isLive: Boolean(video.isLive),
      viewerUid: viewerProfile?.uid || null,
      isPro: Boolean(viewerProfile?.isPro),
      videoAdsConfig,
    });
    nativeAdDecisionRef.current = { videoId: video.videoId, shouldShow: decision.shouldShowAd };
    if (decision.shouldShowAd) {
      setShowNativeOverlayAd(true);
    }
  }, [
    video.videoId,
    video.isLive,
    isPlaying,
    isMediaReady,
    activePlayerAd,
    mediaError,
    viewerProfile?.uid,
    viewerProfile?.isPro,
    videoAdsConfig,
  ]);

  const finishActiveAd = React.useCallback(() => {
    if (!activeAdRef.current) return;
    activeAdRef.current = null;
    setActivePlayerAd(null);
    setAdElapsedSeconds(0);

    // Resume main video playback cleanly after ad finishes or is skipped
    if (isMountedRef.current && !isDocumentBackgrounded() && !isUserPausedRef.current) {
      if (parsedMedia.type === 'youtube' && ytPlayerRef.current) {
        startYouTubePlaybackWithFallback(ytPlayerRef.current);
      } else if (videoRef.current) {
        attemptDirectPlay();
      }
    }
  }, [parsedMedia.type, attemptDirectPlay, startYouTubePlaybackWithFallback]);

  // Advance ad timer smoothly for both image ads and fallback safety when video ad plays
  useEffect(() => {
    if (!activePlayerAd) return;
    const interval = setInterval(() => {
      if (activePlayerAd.mediaType === 'video' && adVideoRef.current) {
        const vid = adVideoRef.current;
        if (!vid.paused && !vid.ended) {
          setAdElapsedSeconds(vid.currentTime);
          if (Number.isFinite(vid.duration) && vid.duration > 0) {
            setAdMediaDuration(vid.duration);
          }
        }
      } else {
        setAdElapsedSeconds((prev) => {
          const next = prev + 0.25;
          if (next >= (activePlayerAd.durationSeconds || 15)) {
            setTimeout(() => finishActiveAd(), 0);
          }
          return next;
        });
      }
    }, 250);
    return () => clearInterval(interval);
  }, [activePlayerAd, finishActiveAd]);

  // Handle YouTube IFrame API Initialization (Primary Player + Synchronized Ambient Player)
  useEffect(() => {
    if (parsedMedia.type !== 'youtube' || !parsedMedia.youtubeId) return;

    let isMounted = true;
    let initialized = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const initYTPlayer = () => {
      if (!isMounted || !isMountedRef.current || initialized) return;
      if (!window.YT || !window.YT.Player) {
        retryTimer = setTimeout(() => {
          if (isMounted) initYTPlayer();
        }, 100);
        return;
      }

      const host = ytHostRef.current;
      if (!host) return;

      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.mute?.();
          ytPlayerRef.current.pauseVideo?.();
          ytPlayerRef.current.stopVideo?.();
          ytPlayerRef.current.destroy?.();
        } catch (_) {}
        ytPlayerRef.current = null;
      }
      host.querySelectorAll('iframe').forEach((frame) => {
        try {
          frame.contentWindow?.postMessage('{"event":"command","func":"mute","args":""}', '*');
          frame.contentWindow?.postMessage('{"event":"command","func":"pauseVideo","args":""}', '*');
          frame.src = 'about:blank';
          frame.remove();
        } catch (_) {}
      });
      host.replaceChildren();
      const mountTarget = document.createElement('div');
      mountTarget.className = 'relative w-full h-full';
      host.appendChild(mountTarget);
      initialized = true;

      ytPlayerRef.current = new window.YT.Player(mountTarget, {
        videoId: parsedMedia.youtubeId,
        playerVars: {
          autoplay: isUserPausedRef.current || activeAdRef.current || preRollPendingRef.current ? 0 : 1,
          mute: isMutedRef.current ? 1 : 0,
          // Keep YouTube's native controls hidden for ALL videos, including live streams.
          // SocialIndia renders its own timeline, playback controls, and fullscreen button.
          controls: 0,
          rel: 0,
          iv_load_policy: 3,
          disablekb: 1,
          fs: 0,
          playsinline: 1,
          enablejsapi: 1,
          origin: typeof window !== 'undefined' ? window.location.origin : undefined
        },
        events: {
          onReady: (event: any) => {
            if (!isMounted || !isMountedRef.current) {
              try {
                event.target.mute?.();
                event.target.pauseVideo?.();
                event.target.stopVideo?.();
                event.target.destroy?.();
              } catch (_) {}
              return;
            }
            // Force the YouTube iframe to fill the responsive 16:9 player frame.
            const playerIframe = event.target.getIframe?.();
            if (playerIframe) {
              playerIframe.style.width = '100%';
              playerIframe.style.height = '100%';
              playerIframe.style.position = 'absolute';
              playerIframe.style.inset = '0';
            }
            setIsMediaReady(true);
            setIsBuffering(false);
            const d = event.target.getDuration();
            if (d) setDuration(d);

            // Resume from last watched position if seekToTime is provided
            if (seekToTime && seekToTime > 5 && !hasAppliedSeekRef.current) {
              try {
                event.target.seekTo(seekToTime, true);
                setCurrentTime(seekToTime);
                hasAppliedSeekRef.current = true;
                setShowResumeBadge(true);
              } catch (_) {}
            }

            if (isDocumentBackgrounded() || isUserPausedRef.current || activeAdRef.current || preRollPendingRef.current) {
              try {
                event.target.pauseVideo();
                ytAmbientPlayerRef.current?.pauseVideo();
              } catch (_) {}
              if (!activeAdRef.current) setIsPlaying(false);
              return;
            }

            // Try YouTube-style autoplay with automatic muted fallback if browser blocks audio
            startYouTubePlaybackWithFallback(event.target);
          },
          onStateChange: (event: any) => {
            if (!isMounted || !isMountedRef.current) {
              try {
                event.target.mute?.();
                event.target.pauseVideo?.();
                event.target.stopVideo?.();
                event.target.destroy?.();
              } catch (_) {}
              return;
            }
            if (event.data === 1) { // PLAYING
              clearYtAutoplayWatchdog();
              if (isDocumentBackgrounded() || isUserPausedRef.current || activeAdRef.current || preRollPendingRef.current) {
                try {
                  event.target.mute?.();
                  event.target.pauseVideo();
                  ytAmbientPlayerRef.current?.pauseVideo();
                } catch (_) {}
                return;
              }
              hasStartedInitialAutoplayRef.current = true;
              clearBufferingTimer();
              setIsMediaReady(true);
              setIsPlaying(true);
              setIsBuffering(false);
              try {
                ytAmbientPlayerRef.current?.playVideo();
              } catch (_) {}
            } else if (event.data === 2) { // PAUSED
              clearBufferingTimer();
              setIsMediaReady(true);
              setIsPlaying(false);
              setIsBuffering(false);
              try {
                ytAmbientPlayerRef.current?.pauseVideo();
              } catch (_) {}
            } else if (event.data === -1 || event.data === 5) { // UNSTARTED / CUED (e.g. autoplay blocked on mobile)
              clearBufferingTimer();
              setIsMediaReady(true);
              setIsBuffering(false);
            } else if (event.data === 3) { // BUFFERING (only show spinner if genuinely stalling > 600ms)
              clearBufferingTimer();
              bufferingTimerRef.current = setTimeout(() => {
                if (isMounted && !isUserPausedRef.current && !activeAdRef.current) {
                  setIsBuffering(true);
                }
              }, 600);
            } else if (event.data === 0) { // ENDED
              clearBufferingTimer();
              setIsPlaying(false);
              setIsBuffering(false);
              try {
                ytAmbientPlayerRef.current?.pauseVideo();
              } catch (_) {}
              // When stream ends on YouTube, transition to regular video
              if (isLiveStream) {
                const finalDur = event.target.getDuration?.() || duration || 0;
                liveBroadcastService.markLiveEnded(video.videoId, finalDur);
                setIsLiveStream(false);
                if (finalDur) setDuration(finalDur);
              }
              if (onEnded) onEnded();
            }
          }
        }
      });
    };

    if (window.YT && window.YT.Player) {
      initYTPlayer();
    } else {
      const existingCb = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof existingCb === 'function') existingCb();
        if (isMounted) initYTPlayer();
      };
      if (!document.querySelector('script[src*="iframe_api"]')) {
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        const firstScriptTag = document.getElementsByTagName('script')[0];
        firstScriptTag?.parentNode?.insertBefore(tag, firstScriptTag);
      }
    }

    return () => {
      isMounted = false;
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.mute?.();
          ytPlayerRef.current.pauseVideo?.();
          ytPlayerRef.current.stopVideo?.();
          ytPlayerRef.current.destroy?.();
        } catch (e) {
          console.error(e);
        }
        ytPlayerRef.current = null;
      }
      const element = ytHostRef.current;
      if (element) {
        element.querySelectorAll('iframe').forEach((frame) => {
          try {
            frame.contentWindow?.postMessage('{"event":"command","func":"mute","args":""}', '*');
            frame.contentWindow?.postMessage('{"event":"command","func":"pauseVideo","args":""}', '*');
            frame.src = 'about:blank';
            frame.remove();
          } catch (_) {}
        });
        element.replaceChildren();
      }
    };
  }, [video.videoId, video.videoUrl]);

  // Only initialize Ambient YouTube Player when Ambient Mode is explicitly enabled (prevents 2x bandwidth waste!)
  useEffect(() => {
    if (!effectiveAmbientMode || parsedMedia.type !== 'youtube' || !parsedMedia.youtubeId) {
      if (ytAmbientPlayerRef.current) {
        try {
          ytAmbientPlayerRef.current.mute?.();
          ytAmbientPlayerRef.current.pauseVideo?.();
          ytAmbientPlayerRef.current.stopVideo?.();
          ytAmbientPlayerRef.current.destroy?.();
        } catch (_) {}
        ytAmbientPlayerRef.current = null;
      }
      if (ytAmbientHostRef.current) {
        ytAmbientHostRef.current.querySelectorAll('iframe').forEach((frame) => {
          try {
            frame.src = 'about:blank';
            frame.remove();
          } catch (_) {}
        });
        ytAmbientHostRef.current.replaceChildren();
      }
      return;
    }

    let isMounted = true;
    let initialized = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const initAmbientYT = () => {
      if (!isMounted || !isMountedRef.current || initialized) return;
      if (!window.YT || !window.YT.Player) {
        retryTimer = setTimeout(initAmbientYT, 150);
        return;
      }
      const ambientEl = ytAmbientHostRef.current;
      if (!ambientEl) return;

      if (ytAmbientPlayerRef.current) {
        try {
          ytAmbientPlayerRef.current.mute?.();
          ytAmbientPlayerRef.current.pauseVideo?.();
          ytAmbientPlayerRef.current.stopVideo?.();
          ytAmbientPlayerRef.current.destroy?.();
        } catch (_) {}
        ytAmbientPlayerRef.current = null;
      }
      ambientEl.querySelectorAll('iframe').forEach((frame) => {
        try {
          frame.src = 'about:blank';
          frame.remove();
        } catch (_) {}
      });
      ambientEl.replaceChildren();
      const mountTarget = document.createElement('div');
      mountTarget.className = 'w-full h-full pointer-events-none';
      ambientEl.appendChild(mountTarget);
      initialized = true;

      try {
        ytAmbientPlayerRef.current = new window.YT.Player(mountTarget, {
          videoId: parsedMedia.youtubeId,
          playerVars: {
            autoplay: isUserPausedRef.current || activeAdRef.current || preRollPendingRef.current ? 0 : 1,
            controls: 0,
            modestbranding: 1,
            rel: 0,
            showinfo: 0,
            iv_load_policy: 3,
            disablekb: 1,
            fs: 0,
            mute: 1,
            playsinline: 1,
            loop: 1,
            playlist: parsedMedia.youtubeId,
            enablejsapi: 1,
            origin: typeof window !== 'undefined' ? window.location.origin : undefined
          },
          events: {
            onReady: (event: any) => {
              if (!isMounted || !isMountedRef.current) {
                try {
                  event.target.mute?.();
                  event.target.pauseVideo?.();
                  event.target.stopVideo?.();
                  event.target.destroy?.();
                } catch (_) {}
                return;
              }
              try {
                event.target.mute?.();
                event.target.setVolume?.(0);
                const mainTime = ytPlayerRef.current?.getCurrentTime?.();
                if (typeof mainTime === 'number' && mainTime > 0) {
                  event.target.seekTo?.(mainTime, true);
                }
                if (!isUserPausedRef.current && !activeAdRef.current) {
                  event.target.playVideo();
                } else {
                  event.target.pauseVideo();
                }
              } catch (_) {}
            },
            onStateChange: (event: any) => {
              if (!isMounted || !isMountedRef.current) {
                try {
                  event.target.mute?.();
                  event.target.pauseVideo?.();
                  event.target.stopVideo?.();
                  event.target.destroy?.();
                } catch (_) {}
                return;
              }
              try {
                event.target.mute?.();
                event.target.setVolume?.(0);
              } catch (_) {}
            }
          }
        });
      } catch (e) {
        console.warn('Ambient YT player init error:', e);
      }
    };

    initAmbientYT();

    return () => {
      isMounted = false;
      if (retryTimer) clearTimeout(retryTimer);
      if (ytAmbientPlayerRef.current) {
        try {
          ytAmbientPlayerRef.current.mute?.();
          ytAmbientPlayerRef.current.pauseVideo?.();
          ytAmbientPlayerRef.current.stopVideo?.();
          ytAmbientPlayerRef.current.destroy?.();
        } catch (_) {}
        ytAmbientPlayerRef.current = null;
      }
      const ambientEl = ytAmbientHostRef.current;
      if (ambientEl) {
        ambientEl.querySelectorAll('iframe').forEach((frame) => {
          try {
            frame.src = 'about:blank';
            frame.remove();
          } catch (_) {}
        });
        ambientEl.replaceChildren();
      }
    };
  }, [effectiveAmbientMode, parsedMedia.type, parsedMedia.youtubeId, video.videoId]);

  // Track YouTube Player Progress & trigger optional Mid-Roll ads
  useEffect(() => {
    if (parsedMedia.type !== 'youtube') return;

    const interval = setInterval(() => {
      if (isDraggingTimelineRef.current || activeAdRef.current) return;
      if (ytPlayerRef.current && typeof ytPlayerRef.current.getCurrentTime === 'function') {
        try {
          const cur = ytPlayerRef.current.getCurrentTime();
          const dur = ytPlayerRef.current.getDuration();
          if (cur !== undefined) {
            setCurrentTime(cur);
            if (onProgress) onProgress(cur);
          }
          if (dur && Math.abs(lastDurationSetRef.current - dur) > 0.5) {
            lastDurationSetRef.current = dur;
            setDuration(dur);
          }
        } catch (e) {
          // ignore
        }
      }
    }, 900);

    return () => clearInterval(interval);
  }, [parsedMedia.type, isLiveStream, video.videoId]);

  // Mid-roll trigger for long videos when enabled in Admin Ads config
  useEffect(() => {
    const midRollInterval = videoAdsConfig?.midRollIntervalSeconds || 300;
    if (
      !videoAdsConfig?.enabled ||
      !videoAdsConfig?.midRollEnabled ||
      isLiveStream ||
      activePlayerAd ||
      midRollInterval < 60 ||
      currentTime < midRollInterval
    ) {
      return;
    }
    const currentSlot = Math.floor(currentTime / midRollInterval);
    if (currentSlot > lastMidRollSlotRef.current && duration - currentTime > 20) {
      lastMidRollSlotRef.current = currentSlot;
      videoAdEngine.resolveMidRollAd(video, viewerProfile, activeAds).then((ad) => {
        if (!ad || !isMountedRef.current || activeAdRef.current) return;
        activeAdRef.current = ad;
        setActivePlayerAd(ad);
        setAdElapsedSeconds(0);
        setAdMediaDuration(ad.durationSeconds || 15);
        setAdMuted(false);
        videoAdEngine.recordAdStart(ad);
        try {
          ytPlayerRef.current?.pauseVideo?.();
          ytAmbientPlayerRef.current?.pauseVideo?.();
        } catch (_) {}
        if (videoRef.current && !videoRef.current.paused) {
          videoRef.current.pause();
        }
        ambientVideoRef.current?.pause();
      }).catch(() => {});
    }
  }, [currentTime, duration, videoAdsConfig, isLiveStream, activePlayerAd, video, viewerProfile, activeAds]);

  // Real-time Canvas Frame Sampling for authentic Ambient Light (Direct Videos, desktop only)
  useEffect(() => {
    if (!effectiveAmbientMode || parsedMedia.type !== 'direct') return;

    let animId: number;
    const canvas = ambientCanvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: false });
    if (!canvas || !ctx) return;

    const renderCanvas = () => {
      if (
        videoRef.current &&
        !videoRef.current.paused &&
        !videoRef.current.ended &&
        videoRef.current.readyState >= 2
      ) {
        try {
          ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
        } catch (_) {
          // If canvas tainted by remote CORS, the blurred background video element handles it natively
        }
      }
      animId = requestAnimationFrame(renderCanvas);
    };

    if (isPlaying) {
      animId = requestAnimationFrame(renderCanvas);
    }

    return () => {
      if (animId) cancelAnimationFrame(animId);
    };
  }, [effectiveAmbientMode, isPlaying, parsedMedia.type]);

  // Direct HTML5 Video Handlers (supports both single MP4 and seamless multi-part segments)
  const handleDirectTimeUpdate = () => {
    if (videoRef.current) {
      const localCur = videoRef.current.currentTime;
      if (localCur > 2) {
        hasPlayedPastStartRef.current = true;
      }
      if (videoRef.current.readyState >= 2) {
        clearBufferingTimer();
        setIsBuffering(false);
        setIsMediaReady(true);
        setMediaError(null);
      }
      const globalCur = videoParts ? (partOffsets[activePartIndex] || 0) + localCur : localCur;
      const totalDur = videoParts
        ? (totalMultiPartDuration || video.duration || videoRef.current.duration || 0)
        : (videoRef.current.duration || video.duration || 0);
      const now = Date.now();
      const uiThrottleMs = controlsVisibleRef.current ? 250 : 1000;
      if (!isDraggingTimelineRef.current && now - lastUiTimeUpdateRef.current >= uiThrottleMs) {
        lastUiTimeUpdateRef.current = now;
        setCurrentTime(globalCur);
      }
      if (Math.abs(lastDurationSetRef.current - totalDur) > 0.5) {
        lastDurationSetRef.current = totalDur;
        setDuration(totalDur);
      }
      if (onProgress && now - lastOnProgressCallRef.current >= 1000) {
        lastOnProgressCallRef.current = now;
        onProgress(globalCur);
      }

      if (ambientVideoRef.current && effectiveAmbientMode) {
        const diff = Math.abs(ambientVideoRef.current.currentTime - localCur);
        if (diff > 0.35) {
          ambientVideoRef.current.currentTime = localCur;
        }
      }
    }
  };

  const togglePlay = () => {
    if (parsedMedia.type === 'youtube' && ytPlayerRef.current) {
      if (isPlaying) {
        isUserPausedRef.current = true;
        clearYtAutoplayWatchdog();
        try {
          ytPlayerRef.current.pauseVideo();
          ytAmbientPlayerRef.current?.pauseVideo();
        } catch (_) {}
        setIsPlaying(false);
      } else {
        isUserPausedRef.current = false;
        try {
          if (isMutedRef.current) {
            ytPlayerRef.current.mute?.();
          } else {
            ytPlayerRef.current.unMute?.();
            ytPlayerRef.current.setVolume?.(Math.round(Math.max(0.05, volumeRef.current || 1) * 100));
          }
          ytPlayerRef.current.playVideo();
          if (effectiveAmbientMode) {
            ytAmbientPlayerRef.current?.playVideo();
          }
        } catch (_) {}
        setIsPlaying(true);
      }
    } else if (videoRef.current) {
      if (isPlaying) {
        isUserPausedRef.current = true;
        videoRef.current.pause();
        ambientVideoRef.current?.pause();
        setIsPlaying(false);
      } else {
        isUserPausedRef.current = false;
        const vid = videoRef.current;
        const muted = isMutedRef.current;
        const vol = muted ? 0 : Math.max(0.05, volumeRef.current || 1);
        vid.muted = muted;
        vid.defaultMuted = muted;
        vid.volume = vol;
        vid.play().then(() => {
          if (!isMountedRef.current || isUserPausedRef.current) {
            vid.pause();
            ambientVideoRef.current?.pause();
            return;
          }
          if (effectiveAmbientMode) {
            ambientVideoRef.current?.play().catch(() => {});
          }
          setIsPlaying(true);
        }).catch(() => {
          vid.muted = true;
          vid.defaultMuted = true;
          vid.volume = 0;
          isMutedRef.current = true;
          setIsMuted(true);
          setAutoMutedByPolicy(true);
          vid.play().then(() => setIsPlaying(true)).catch(() => {});
        });
      }
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const targetTime = parseFloat(e.target.value);
    seekToGlobalTime(targetTime);
  };

  const toggleMute = () => {
    const nextMuted = !isMuted;
    const restoredVol = !nextMuted && volume === 0 ? 1 : volume;
    if (!nextMuted && volume === 0) {
      volumeRef.current = 1;
      setVolume(1);
    }
    isMutedRef.current = nextMuted;
    setIsMuted(nextMuted);
    if (!nextMuted) {
      setAutoMutedByPolicy(false);
    }

    if (parsedMedia.type === 'youtube' && ytPlayerRef.current) {
      if (nextMuted) {
        ytPlayerRef.current.mute();
      } else {
        ytPlayerRef.current.unMute();
        ytPlayerRef.current.setVolume(restoredVol * 100);
      }
    } else if (videoRef.current) {
      videoRef.current.muted = nextMuted;
      videoRef.current.defaultMuted = nextMuted;
      if (!nextMuted) {
        videoRef.current.volume = Math.max(0.05, restoredVol);
      }
    }
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newVol = parseFloat(e.target.value);
    volumeRef.current = newVol;
    isMutedRef.current = newVol === 0;
    setVolume(newVol);
    setIsMuted(newVol === 0);
    if (newVol > 0) setAutoMutedByPolicy(false);

    if (parsedMedia.type === 'youtube' && ytPlayerRef.current) {
      ytPlayerRef.current.setVolume(newVol * 100);
      if (newVol === 0) ytPlayerRef.current.mute();
      else ytPlayerRef.current.unMute();
    } else if (videoRef.current) {
      videoRef.current.volume = newVol;
      videoRef.current.muted = newVol === 0;
      videoRef.current.defaultMuted = newVol === 0;
    }
  };

  useEffect(() => {
    const syncViewportOrientation = () => {
      if (typeof window === 'undefined') return;
      setIsViewportPortrait(window.innerHeight > window.innerWidth);
    };
    syncViewportOrientation();
    window.addEventListener('resize', syncViewportOrientation);
    window.addEventListener('orientationchange', syncViewportOrientation);
    return () => {
      window.removeEventListener('resize', syncViewportOrientation);
      window.removeEventListener('orientationchange', syncViewportOrientation);
    };
  }, []);

  useEffect(() => {
    const releaseAppOrientation = () => {
      if (!isAndroidApp) return;
      const bridge = getAndroidBridge();
      try {
        bridge?.exitLandscapeFullscreen?.();
      } catch {}
      if (window.screen && window.screen.orientation && typeof window.screen.orientation.unlock === 'function') {
        try {
          window.screen.orientation.unlock();
        } catch {}
      }
    };

    const handleFullscreenChange = () => {
      const isNativeFull = Boolean(document.fullscreenElement || (document as any).webkitFullscreenElement);
      if (isNativeFull) {
        isAppFallbackFullscreenRef.current = false;
        setIsFullscreen(true);
      } else if (!isAppFallbackFullscreenRef.current) {
        setIsFullscreen(false);
        releaseAppOrientation();
      }
    };

    const handleAppExitFullscreen = () => {
      isAppFallbackFullscreenRef.current = false;
      setIsFullscreen(false);
      releaseAppOrientation();
      const hasNativeFull = Boolean(document.fullscreenElement || (document as any).webkitFullscreenElement);
      if (hasNativeFull) {
        try {
          if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
          else if ((document as any).webkitExitFullscreen) (document as any).webkitExitFullscreen();
        } catch {}
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    window.addEventListener('socialindia:exit-app-fullscreen', handleAppExitFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      window.removeEventListener('socialindia:exit-app-fullscreen', handleAppExitFullscreen);
      if (isAndroidApp && (isFullscreen || isAppFallbackFullscreenRef.current)) {
        releaseAppOrientation();
      }
    };
  }, [isAndroidApp, isFullscreen]);

  const toggleFullscreen = () => {
    if (!containerRef.current) return;

    const nativeFullscreenEl = document.fullscreenElement || (document as any).webkitFullscreenElement;
    const currentlyFullscreen = Boolean(nativeFullscreenEl) || isAppFallbackFullscreenRef.current || isFullscreen;
    const bridge = isAndroidApp ? getAndroidBridge() : null;

    if (!currentlyFullscreen) {
      if (isAndroidApp) {
        try {
          bridge?.enterLandscapeFullscreen?.();
        } catch {}
        if (window.screen && window.screen.orientation && typeof (window.screen.orientation as any).lock === 'function') {
          (window.screen.orientation as any).lock('landscape').catch(() => {
            // Handled natively via Android bridge or CSS horizontal fallback when viewport remains portrait
          });
        }
      }

      const enterPromise = containerRef.current.requestFullscreen
        ? containerRef.current.requestFullscreen()
        : (containerRef.current as any).webkitRequestFullscreen
        ? (containerRef.current as any).webkitRequestFullscreen()
        : null;

      if (enterPromise && typeof (enterPromise as Promise<void>).then === 'function') {
        Promise.resolve(enterPromise)
          .then(() => {
            isAppFallbackFullscreenRef.current = false;
            setIsFullscreen(true);
            setIsViewportPortrait(window.innerHeight > window.innerWidth);
          })
          .catch(() => {
            if (isAndroidApp) {
              isAppFallbackFullscreenRef.current = true;
              setIsFullscreen(true);
              setIsViewportPortrait(window.innerHeight > window.innerWidth);
            }
          });
      } else {
        isAppFallbackFullscreenRef.current = true;
        setIsFullscreen(true);
        setIsViewportPortrait(window.innerHeight > window.innerWidth);
      }
    } else {
      isAppFallbackFullscreenRef.current = false;
      setIsFullscreen(false);

      if (isAndroidApp) {
        try {
          bridge?.exitLandscapeFullscreen?.();
        } catch {}
        if (window.screen && window.screen.orientation && typeof window.screen.orientation.unlock === 'function') {
          try {
            window.screen.orientation.unlock();
          } catch {}
        }
      }

      if (nativeFullscreenEl) {
        const exitPromise = document.exitFullscreen
          ? document.exitFullscreen()
          : (document as any).webkitExitFullscreen
          ? (document as any).webkitExitFullscreen()
          : Promise.resolve();

        Promise.resolve(exitPromise).catch(console.error);
      }
    }
  };

  const skipSeconds = (seconds: number) => {
    const newTime = Math.max(0, Math.min(duration || 0, currentTime + seconds));
    seekToGlobalTime(newTime);
  };

  // Double-tap & Keyboard Seeking Feedback state (YouTube Style)
  const [doubleTapFeedback, setDoubleTapFeedback] = useState<{
    side: 'left' | 'right';
    amount: number;
    key: number;
  } | null>(null);

  const lastTapRef = useRef<{ time: number; side: 'left' | 'right' | 'center' }>({ time: 0, side: 'center' });
  const singleClickTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const doubleTapFeedbackTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const seekAccumulatorRef = useRef<{ side: 'left' | 'right'; amount: number }>({ side: 'right', amount: 0 });

  const triggerFeedback = (side: 'left' | 'right', amount: number = 10) => {
    setDoubleTapFeedback({
      side,
      amount,
      key: Date.now()
    });
    if (doubleTapFeedbackTimeoutRef.current) {
      clearTimeout(doubleTapFeedbackTimeoutRef.current);
    }
    doubleTapFeedbackTimeoutRef.current = setTimeout(() => {
      setDoubleTapFeedback(null);
      seekAccumulatorRef.current = { side: 'right', amount: 0 };
    }, 750);
  };

  // Keyboard Navigation & Shortcuts (ArrowLeft, ArrowRight, J, L, Space, K, F, M, ArrowUp, ArrowDown)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Do not trigger shortcuts when typing in inputs/textareas
      const activeEl = document.activeElement;
      if (
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          (activeEl as HTMLElement).isContentEditable)
      ) {
        return;
      }

      switch (e.key) {
        case 'ArrowRight':
        case 'l':
        case 'L':
          e.preventDefault();
          skipSeconds(10);
          triggerFeedback('right', 10);
          break;
        case 'ArrowLeft':
        case 'j':
        case 'J':
          e.preventDefault();
          skipSeconds(-10);
          triggerFeedback('left', 10);
          break;
        case ' ':
        case 'k':
        case 'K':
          e.preventDefault();
          togglePlay();
          break;
        case 'f':
        case 'F':
          e.preventDefault();
          toggleFullscreen();
          break;
        case 'm':
        case 'M':
          e.preventDefault();
          toggleMute();
          break;
        case 'ArrowUp':
          e.preventDefault();
          setVolume((prev) => {
            const next = Math.min(1, Math.round((prev + 0.1) * 10) / 10);
            if (videoRef.current) videoRef.current.volume = next;
            if (ytPlayerRef.current?.setVolume) ytPlayerRef.current.setVolume(next * 100);
            return next;
          });
          break;
        case 'ArrowDown':
          e.preventDefault();
          setVolume((prev) => {
            const next = Math.max(0, Math.round((prev - 0.1) * 10) / 10);
            if (videoRef.current) videoRef.current.volume = next;
            if (ytPlayerRef.current?.setVolume) ytPlayerRef.current.setVolume(next * 100);
            return next;
          });
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [duration, currentTime, isPlaying, isMuted, volume]);

  // Handle pointer down (both mouse double-click and mobile touch double-tap, plus YouTube 2x speed long-press)
  const handleShieldPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Only primary mouse click or any touch/pen tap
    if ((e.pointerType === 'mouse' && e.button !== 0) || activeAdRef.current) return;

    const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
    if (isTouch) {
      lastTouchInputTimeRef.current = Date.now();
    }

    if (isScreenLocked) {
      setShowUnlockPill(true);
      if (unlockPillTimerRef.current) clearTimeout(unlockPillTimerRef.current);
      unlockPillTimerRef.current = setTimeout(() => setShowUnlockPill(false), 3000);
      return;
    }

    pointerStartPosRef.current = { x: e.clientX, y: e.clientY };
    pointerMovedRef.current = false;
    isLongPressTriggeredRef.current = false;

    // Start 2x speed long-press timer if media is playing
    if (isPlaying) {
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = setTimeout(() => {
        if (!pointerMovedRef.current) {
          isLongPressTriggeredRef.current = true;
          setIsHolding2x(true);
          if (parsedMedia.type === 'youtube' && ytPlayerRef.current?.setPlaybackRate) {
            try { ytPlayerRef.current.setPlaybackRate(2); } catch (_) {}
          } else if (videoRef.current) {
            videoRef.current.playbackRate = 2;
          }
          if (navigator.vibrate) {
            try { navigator.vibrate(20); } catch (_) {}
          }
        }
      }, 420);
    }

    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const relativeX = isCssLandscapeRotated ? e.clientY - rect.top : e.clientX - rect.left;
    const width = isCssLandscapeRotated ? rect.height : rect.width;

    let side: 'left' | 'right' | 'center' = 'center';
    if (relativeX < width * 0.35) side = 'left';
    else if (relativeX > width * 0.65) side = 'right';

    const now = Date.now();
    const isDouble =
      (e.detail >= 2 && (side === 'left' || side === 'right')) ||
      (now - lastTapRef.current.time < 320 &&
        lastTapRef.current.side === side &&
        (side === 'left' || side === 'right'));

    if (isDouble && (side === 'left' || side === 'right')) {
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
      if (singleClickTimeoutRef.current) {
        clearTimeout(singleClickTimeoutRef.current);
        singleClickTimeoutRef.current = null;
      }

      const isSameRecent =
        seekAccumulatorRef.current.side === side && now - lastTapRef.current.time < 800;
      const newAmount = isSameRecent ? seekAccumulatorRef.current.amount + 10 : 10;
      seekAccumulatorRef.current = { side, amount: newAmount };

      skipSeconds(side === 'left' ? -10 : 10);
      triggerFeedback(side, newAmount);
      lastTapRef.current = { time: now, side };
    } else {
      lastTapRef.current = { time: now, side };

      if (singleClickTimeoutRef.current) {
        clearTimeout(singleClickTimeoutRef.current);
      }
      singleClickTimeoutRef.current = setTimeout(() => {
        if (isLongPressTriggeredRef.current || pointerMovedRef.current) return;
        if (isTouch) {
          // On mobile touch: clean toggle without conflicting outer onTouchStart race
          setShowControls((prev) => {
            const next = !prev;
            if (next) {
              scheduleControlsAutoHide(3800);
            } else {
              clearControlsHideTimer();
            }
            return next;
          });
        } else {
          togglePlay();
        }
        singleClickTimeoutRef.current = null;
      }, 220);
    }
  };

  const handleShieldPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const dx = Math.abs(e.clientX - pointerStartPosRef.current.x);
    const dy = Math.abs(e.clientY - pointerStartPosRef.current.y);
    if (dx > 12 || dy > 12) {
      pointerMovedRef.current = true;
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
      }
    }
  };

  const handleShieldPointerUp = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
    }
    if (isLongPressTriggeredRef.current) {
      // Restore playback rate
      if (parsedMedia.type === 'youtube' && ytPlayerRef.current?.setPlaybackRate) {
        try { ytPlayerRef.current.setPlaybackRate(playbackSpeed); } catch (_) {}
      } else if (videoRef.current) {
        videoRef.current.playbackRate = playbackSpeed;
      }
      setIsHolding2x(false);
      isLongPressTriggeredRef.current = false;
    }
  };

  const controlsVisible =
    (showControls || !isPlaying || isDraggingTimeline || showPlayerMenu) &&
    !isScreenLocked &&
    !activePlayerAd &&
    !mediaError;
  controlsVisibleRef.current = controlsVisible;

  const displayedTimelineTime = dragPreviewTime !== null ? dragPreviewTime : currentTime;
  const displayedProgressPercent = Math.min(100, Math.max(0, (displayedTimelineTime / (duration || 1)) * 100));

  return (
    <div 
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`group select-none transition-all ${
        isFullscreen 
          ? 'fixed inset-0 z-[9999] h-screen w-screen bg-black overflow-hidden flex items-center justify-center' 
          : isTheaterMode
            ? 'relative w-full h-[min(calc(100vh-140px),56.25vw)] min-h-[380px] sm:min-h-[480px] max-h-[calc(100vh-100px)] bg-black flex items-center justify-center'
            : 'relative aspect-video w-full max-h-[calc(100vh-169px)] min-h-[220px] sm:min-h-[360px]'
      }`}
    >
      {/* REAL AMBIENT LIGHT BACKDROP (Desktop only to prevent dual-decoder mobile lag) */}
      {effectiveAmbientMode && (
      <div 
        className={`absolute pointer-events-none select-none z-0 transition-all duration-700 ease-out ${
          isFullscreen || isTheaterMode ? 'inset-0 overflow-hidden' : `${ambientConfig.spreadClass} overflow-visible`
        } opacity-100`}
        style={{
          opacity: ambientConfig.opacity,
          filter: `${ambientConfig.blur} ${ambientConfig.saturate}`,
          transform: `${ambientConfig.scale} translateZ(0)`,
          willChange: 'filter, transform, opacity'
        }}
      >
        {parsedMedia.type === 'youtube' ? (
          <div className="w-full h-full scale-125 overflow-hidden flex items-center justify-center opacity-90">
            <div ref={ytAmbientHostRef} className="w-full h-full pointer-events-none" />
          </div>
        ) : parsedMedia.type === 'direct' ? (
          <div className="w-full h-full scale-125 overflow-hidden flex items-center justify-center">
            <video
              key={`amb-${video.videoId}-${activePartIndex}-${retrySeed}-${activePartSrc}`}
              ref={attachAmbientVideoRef}
              src={activePartSrc}
              muted
              playsInline
              preload="metadata"
              loop={isLooping && !videoParts}
              onVolumeChange={(e) => {
                const v = e.currentTarget;
                if (!v.muted || v.volume !== 0) {
                  v.muted = true;
                  v.defaultMuted = true;
                  v.volume = 0;
                }
              }}
              className="w-full h-full object-cover pointer-events-none"
            />
          </div>
        ) : video.thumbnailUrl ? (
          <img
            src={video.thumbnailUrl}
            alt=""
            className="w-full h-full object-cover scale-125"
          />
        ) : null}
        <canvas ref={ambientCanvasRef} className="hidden" width={64} height={36} />
      </div>
      )}

      {/* INNER VIDEO BOX */}
      <div 
        className={`z-10 bg-slate-950 overflow-hidden shadow-2xl ${
          isCssLandscapeRotated
            ? 'absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rotate-90 w-[100vh] h-[100vw] rounded-none border-none flex items-center justify-center'
            : isFullscreen || isTheaterMode
              ? 'relative w-full h-full rounded-none border-none flex items-center justify-center' 
              : 'relative w-full h-full rounded-none sm:rounded-2xl border-none sm:border border-slate-200 dark:border-[#334155]'
        }`}
      >
      {/* SOCIALINDIA LIVE STATUS BADGE — stays visible inside the video frame */}
      {isLiveStream && (
        <div className="absolute top-4 left-4 z-40 inline-flex items-center gap-2 rounded-full bg-red-600 px-3 py-1.5 text-white text-xs font-black tracking-wider shadow-lg pointer-events-none">
          <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
          LIVE
        </div>
      )}

      {/* YOUTUBE-STYLE RESUME PLAYBACK NOTIFICATION BADGE */}
      <AnimatePresence>
        {showResumeBadge && seekToTime && seekToTime > 5 && (
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="absolute top-14 left-3 sm:top-16 sm:left-4 z-40 bg-black/90 sm:backdrop-blur-md text-white text-xs px-3 py-1.5 rounded-xl flex items-center gap-2 shadow-2xl border border-white/20 select-none"
          >
            <Clock className="w-3.5 h-3.5 text-blue-400 shrink-0" />
            <span className="font-semibold text-[11px] sm:text-xs">
              {isHindi 
                ? `${formatDuration(seekToTime)} से फिर से शुरू किया गया` 
                : `Resumed from ${formatDuration(seekToTime)}`}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                seekToGlobalTime(0, true);
                setShowResumeBadge(false);
                playbackProgressService.clearProgress(video.videoId);
              }}
              className="ml-1 text-[11px] font-bold text-blue-400 hover:text-blue-300 underline cursor-pointer"
            >
              {isHindi ? 'शुरू से चलाएं' : 'Start over'}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowResumeBadge(false);
              }}
              className="p-0.5 hover:bg-white/20 rounded-md text-slate-400 hover:text-white cursor-pointer ml-1"
              aria-label="Dismiss resume notice"
            >
              <XIcon className="w-3 h-3" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* YOUTUBE-STYLE TAP TO UNMUTE PILL (shown only when browser policy forced muted autoplay) */}
      <AnimatePresence>
        {autoMutedByPolicy && isMuted && isPlaying && !mediaError && !activePlayerAd && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: -8, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.95 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => {
              e.stopPropagation();
              toggleMute();
            }}
            className="absolute top-14 right-3 sm:top-16 sm:right-4 z-45 px-3 py-1.5 rounded-full bg-black/85 hover:bg-black text-white text-xs font-extrabold border border-white/25 sm:backdrop-blur-md shadow-2xl flex items-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
          >
            <VolumeX className="w-3.5 h-3.5 text-blue-400" />
            <span>{isHindi ? 'आवाज़ चालू करें' : 'Tap to unmute'}</span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* YOUTUBE-STYLE SKIPPABLE PRE-ROLL / MID-ROLL VIDEO AD OVERLAY */}
      {activePlayerAd && (
        <div
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute inset-0 z-[55] bg-black flex flex-col justify-between overflow-hidden"
        >
          {/* Ad Media Layer */}
          {activePlayerAd.mediaType === 'video' ? (
            <video
              key={activePlayerAd.id}
              ref={attachAdVideoRef}
              src={activePlayerAd.mediaUrl}
              autoPlay={!isDocumentBackgrounded()}
              muted={adMuted}
              playsInline
              onLoadedMetadata={(e) => {
                const dur = e.currentTarget.duration;
                if (Number.isFinite(dur) && dur > 0) setAdMediaDuration(dur);
              }}
              onPlay={(e) => {
                if (!isMountedRef.current || isDocumentBackgrounded() || isUserPausedRef.current) {
                  teardownMediaElement(e.currentTarget, false);
                  return;
                }
                setAdMuted(Boolean(adVideoRef.current?.muted));
              }}
              onError={() => finishActiveAd()}
              onEnded={() => finishActiveAd()}
              className="w-full h-full object-contain bg-black"
            />
          ) : (
            <div className="relative w-full h-full flex items-center justify-center bg-slate-950">
              <img
                src={activePlayerAd.mediaUrl}
                alt={activePlayerAd.headline}
                referrerPolicy="no-referrer"
                onError={() => finishActiveAd()}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/40" />
            </div>
          )}

          {/* Top Bar during Ad: Mute + Fullscreen */}
          <div className="absolute top-2 right-2 sm:top-3 sm:right-3 z-20 flex items-center gap-1.5 sm:gap-2">
            {activePlayerAd.mediaType === 'video' && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const next = !adMuted;
                  setAdMuted(next);
                  if (adVideoRef.current) adVideoRef.current.muted = next;
                }}
                className="p-1.5 sm:p-2 rounded-full bg-black/75 text-white border border-white/20 backdrop-blur-md cursor-pointer"
                title={adMuted ? 'Unmute ad' : 'Mute ad'}
              >
                {adMuted ? <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleFullscreen();
              }}
              className="p-1.5 sm:p-2 rounded-full bg-black/75 text-white border border-white/20 backdrop-blur-md cursor-pointer"
              title="Fullscreen"
            >
              {isFullscreen ? <Minimize className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Maximize className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
            </button>
          </div>

          {/* YouTube-Style Compact Bottom Ad Metadata + Skip Button + Progress Track */}
          <div className="absolute bottom-0 inset-x-0 z-20 bg-gradient-to-t from-black/95 via-black/65 to-transparent pt-6 sm:pt-8">
            <div className="px-2.5 sm:px-4 pb-2 sm:pb-2.5 flex items-end justify-between gap-2 sm:gap-3">
              {/* Sponsor info & CTA */}
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-bold text-slate-200 min-w-0">
                  <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 font-black text-[9px] sm:text-[10px] uppercase tracking-wider shrink-0 leading-none">
                    {isHindi ? 'विज्ञापन' : 'Sponsored'}
                  </span>
                  <span className="tabular-nums text-slate-300 shrink-0">
                    {formatDuration(Math.max(0, Math.ceil(adMediaDuration - adElapsedSeconds)))}
                  </span>
                  <span className="truncate text-slate-200 font-semibold min-w-0">{activePlayerAd.sponsorName}</span>
                </div>
                <p className="text-[11px] sm:text-sm font-bold text-white truncate">
                  {activePlayerAd.headline}
                </p>
                {activePlayerAd.ctaUrl && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      videoAdEngine.recordAdClick(activePlayerAd);
                      if (activePlayerAd.targetSocialVideoId) {
                        finishActiveAd();
                        navigate('watch', activePlayerAd.targetSocialVideoId);
                      } else if (activePlayerAd.ctaUrl.startsWith('#/ad-info/') && activePlayerAd.campaignId) {
                        navigate('ad-info', activePlayerAd.campaignId);
                      } else if (activePlayerAd.ctaUrl.startsWith('http')) {
                        const a = document.createElement('a');
                        a.href = activePlayerAd.ctaUrl;
                        a.target = '_blank';
                        a.rel = 'noopener noreferrer';
                        document.body.appendChild(a);
                        a.click();
                        document.body.removeChild(a);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-[11px] sm:text-xs font-extrabold shadow-md cursor-pointer transition-colors max-w-full"
                  >
                    <span className="truncate max-w-[140px] sm:max-w-none">{activePlayerAd.ctaText}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </button>
                )}
              </div>

              {/* Skip Ad / Countdown Button */}
              {(() => {
                const remainingToSkip = Math.max(0, Math.ceil((activePlayerAd.skipAfterSeconds || 5) - adElapsedSeconds));
                const canSkip = remainingToSkip <= 0;
                return (
                  <button
                    type="button"
                    disabled={!canSkip}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (canSkip) finishActiveAd();
                    }}
                    className={`shrink-0 whitespace-nowrap px-3 py-1.5 sm:px-4 sm:py-2 rounded-full text-[11px] sm:text-xs font-black flex items-center gap-1.5 border backdrop-blur-md shadow-xl transition-all ${
                      canSkip
                        ? 'bg-black/85 hover:bg-black text-white border-white/30 cursor-pointer active:scale-95'
                        : 'bg-black/65 text-slate-200 border-white/15 cursor-default'
                    }`}
                  >
                    {canSkip ? (
                      <>
                        <span>{isHindi ? 'विज्ञापन छोड़ें' : 'Skip'}</span>
                        <SkipForward className="w-3.5 h-3.5 fill-current" />
                      </>
                    ) : (
                      <span className="tabular-nums">
                        {isHindi ? `${remainingToSkip} सेकंड में छोड़ें` : `Skip in ${remainingToSkip}`}
                      </span>
                    )}
                  </button>
                );
              })()}
            </div>

            {/* Flush Yellow YouTube Ad Progress Bar */}
            <div className="w-full h-[3px] bg-white/25 overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all duration-200"
                style={{
                  width: `${Math.min(100, Math.max(0, (adElapsedSeconds / (adMediaDuration || 1)) * 100))}%`,
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* ADSTERRA NATIVE BANNER PLAYER OVERLAY (non-interruptive, 5s auto-dismiss, 1 per 3 views) */}
      <AdsterraNativePlayerOverlay
        key={`adsterra-native-${video.videoId}`}
        isVisible={showNativeOverlayAd && !activePlayerAd && !mediaError}
        durationSeconds={videoAdsConfig?.nativeOverlayDurationSeconds || 5}
        liftAboveControls={controlsVisible}
        isHindi={isHindi}
        onRendered={() => {
          confirmNativePlayerAdRendered({
            videoId: video.videoId,
            viewerUid: viewerProfile?.uid || null,
          });
        }}
        onDismiss={() => {
          nativeAdDismissedRef.current = video.videoId;
          setShowNativeOverlayAd(false);
        }}
        onUnavailable={() => {
          releaseFailedNativePlayerAdAttempt({
            videoId: video.videoId,
            viewerUid: viewerProfile?.uid || null,
          });
          nativeAdDismissedRef.current = video.videoId;
          setShowNativeOverlayAd(false);
        }}
      />

      {/* YOUTUBE-STYLE CENTER CIRCULAR BUFFER SPINNER */}
      {isBuffering && !mediaError && !activePlayerAd && (
        <div className="absolute inset-0 z-35 flex items-center justify-center pointer-events-none transition-opacity duration-150">
          <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full border-[3.5px] border-white/25 border-t-[#2563eb] animate-spin drop-shadow-xl" />
        </div>
      )}

      {/* MEDIA ERROR / NETWORK RECOVERY OVERLAY */}
      {mediaError && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute inset-0 z-45 flex flex-col items-center justify-center gap-3 bg-black/80 px-4 text-center"
        >
          <p className="text-xs sm:text-sm font-bold text-slate-200 max-w-sm">{mediaError}</p>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              hasRetriedLoadRef.current = false;
              autoNetworkRetriedRef.current = false;
              isUserPausedRef.current = false;
              hasStartedInitialAutoplayRef.current = false;
              if (autoRetryTimerRef.current) {
                clearTimeout(autoRetryTimerRef.current);
                autoRetryTimerRef.current = null;
              }
              setMediaError(null);
              setIsMediaReady(false);
              setIsBuffering(true);
              const isBlobActive = Boolean(activePartSrc?.startsWith('blob:') || rawActivePartSrc?.startsWith('blob:'));
              if (!useFallbackSource && isBlobActive && video.fallbackVideoUrl) {
                setUseFallbackSource(true);
                setForceRawPlayback(false);
                setActivePartIndex(0);
              } else {
                setForceRawPlayback(true);
              }
              setRetrySeed((s) => s + 1);
            }}
            className="px-4 py-2 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-lg cursor-pointer transition-colors"
          >
            {isHindi ? 'फिर से चलाएं (Retry)' : 'Retry Video'}
          </button>
        </div>
      )}

      {/* VIDEO IFRAME / VIDEO LAYER */}
      <div className="absolute inset-0 overflow-hidden flex items-center justify-center bg-black">
        {/* Crisp poster thumbnail shown while media buffers to prevent black flash */}
        {!isMediaReady && video.thumbnailUrl && (
          <img
            src={video.thumbnailUrl}
            alt={video.title}
            className="absolute inset-0 w-full h-full object-cover z-5 pointer-events-none"
          />
        )}

        {parsedMedia.type === 'youtube' ? (
          <div className="w-full h-full flex items-center justify-center">
            <div ref={ytHostRef} className="relative w-full h-full" />
          </div>
        ) : parsedMedia.type === 'drive' ? (
          <iframe
            ref={driveIframeRef}
            src={parsedMedia.embedUrl}
            title={video.title}
            frameBorder="0"
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            onLoad={() => {
              setIsMediaReady(true);
              setIsBuffering(false);
            }}
            // Drive is cross-origin: its native player must receive clicks and
            // report its own real duration. Keep it above SocialIndia's custom
            // click shield and controls, which cannot control a Drive iframe.
            className="relative z-[60] w-full h-full"
          />
        ) : (
          <>
            <video
              key={`${video.videoId}-${activePartIndex}-${retrySeed}-${activePartSrc}`}
              ref={attachVideoRef}
              src={activePartSrc}
              autoPlay={!isUserPausedRef.current && !activePlayerAd && !isPreRollPending}
              playsInline
              preload="auto"
              onWaiting={() => scheduleBufferingSpinner()}
              onStalled={() => {
                if (videoRef.current && videoRef.current.readyState < 3 && !isUserPausedRef.current) {
                  scheduleBufferingSpinner();
                }
              }}
              onSeeking={() => scheduleBufferingSpinner()}
              onSeeked={() => {
                clearBufferingTimer();
                setIsBuffering(false);
              }}
              onLoadedData={() => {
                clearBufferingTimer();
                setIsMediaReady(true);
                setIsBuffering(false);
                setMediaError(null);
                if (!hasStartedInitialAutoplayRef.current && !isDocumentBackgrounded() && !isUserPausedRef.current && !pendingPartSeekRef.current && !activeAdRef.current && !preRollPendingRef.current) {
                  attemptDirectPlay();
                }
              }}
              onCanPlayThrough={() => {
                clearBufferingTimer();
                setIsMediaReady(true);
                setIsBuffering(false);
                setMediaError(null);
              }}
              onError={(e) => {
                const targetEl = e.currentTarget;
                if (!isMountedRef.current || targetEl !== videoRef.current) return;
                if (!targetEl.getAttribute('src')) return;
                if (targetEl.error?.code === 1) return; // MEDIA_ERR_ABORTED is not a playback failure

                clearBufferingTimer();
                const isBlobActive = Boolean(activePartSrc?.startsWith('blob:') || rawActivePartSrc?.startsWith('blob:'));
                if (!useFallbackSource && isBlobActive && video.fallbackVideoUrl) {
                  setUseFallbackSource(true);
                  setForceRawPlayback(false);
                  setActivePartIndex(0);
                  setIsMediaReady(false);
                  setIsBuffering(true);
                  setMediaError(null);
                  hasStartedInitialAutoplayRef.current = false;
                  return;
                }

                if (!forceRawPlayback && activePartSrc !== rawActivePartSrc) {
                  markCloudinaryTransformFailed(activePartSrc);
                  pendingPartSeekRef.current = {
                    partIndex: activePartIndex,
                    localTime: videoRef.current?.currentTime || 0,
                    shouldPlay: !isUserPausedRef.current,
                  };
                  setForceRawPlayback(true);
                  return;
                }

                if (!autoNetworkRetriedRef.current && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
                  autoNetworkRetriedRef.current = true;
                  setIsMediaReady(false);
                  setIsBuffering(true);
                  setMediaError(null);
                  if (autoRetryTimerRef.current) clearTimeout(autoRetryTimerRef.current);
                  autoRetryTimerRef.current = setTimeout(() => {
                    autoRetryTimerRef.current = null;
                    if (isMountedRef.current) {
                      hasStartedInitialAutoplayRef.current = false;
                      setRetrySeed((s) => s + 1);
                    }
                  }, 450);
                  return;
                }

                setIsBuffering(false);
                setIsMediaReady(true);
                setMediaError(
                  isHindi
                    ? 'नेटवर्क धीमा है या वीडियो लोड नहीं हो सका। कृपया पुनः प्रयास करें।'
                    : 'Video could not load due to slow network or stream error.'
                );
              }}
              onPlay={() => {
                if (!isMountedRef.current || isDocumentBackgrounded() || isUserPausedRef.current || activeAdRef.current || preRollPendingRef.current) {
                  videoRef.current?.pause();
                  ambientVideoRef.current?.pause();
                  return;
                }
                setIsPlaying(true);
                setMediaError(null);
                if (effectiveAmbientMode) {
                  ambientVideoRef.current?.play().catch(() => {});
                }
              }}
              onPause={() => {
                setIsPlaying(false);
                if (!videoRef.current?.seeking) {
                  clearBufferingTimer();
                  setIsBuffering(false);
                }
                ambientVideoRef.current?.pause();
              }}
              onPlaying={() => {
                if (!isMountedRef.current || isDocumentBackgrounded() || isUserPausedRef.current || activeAdRef.current || preRollPendingRef.current) {
                  videoRef.current?.pause();
                  ambientVideoRef.current?.pause();
                  return;
                }
                clearBufferingTimer();
                setIsBuffering(false);
                setIsPlaying(true);
                setIsMediaReady(true);
                setMediaError(null);
              }}
              onLoadedMetadata={() => {
                if (videoRef.current) {
                  const dur = videoRef.current.duration;
                  if (videoParts) {
                    if (Number.isFinite(dur) && dur > 0) {
                      setPartDurations((prev) => {
                        if (Math.abs((prev[activePartIndex] || 0) - dur) < 0.1) return prev;
                        const next = [...prev];
                        next[activePartIndex] = dur;
                        const newTotal = next.reduce((a, b) => a + (b || 0), 0);
                        if (newTotal > 0) setDuration(newTotal);
                        return next;
                      });
                    }
                  } else if (dur) {
                    setDuration(dur);
                  }
                  videoRef.current.playbackRate = isHolding2x ? 2 : playbackSpeed;
                  videoRef.current.muted = isMuted;
                  videoRef.current.volume = volume;

                  const pending = pendingPartSeekRef.current;
                  if (pending && pending.partIndex === activePartIndex) {
                    videoRef.current.currentTime = pending.localTime;
                    if (ambientVideoRef.current) {
                      ambientVideoRef.current.currentTime = pending.localTime;
                    }
                    setCurrentTime((partOffsets[activePartIndex] || 0) + pending.localTime);
                  } else if (seekToTime && seekToTime > 5 && !hasAppliedSeekRef.current) {
                    hasAppliedSeekRef.current = true;
                    seekToGlobalTime(seekToTime, false);
                    setShowResumeBadge(true);
                  }
                }
              }}
              onCanPlay={() => {
                clearBufferingTimer();
                setIsMediaReady(true);
                setIsBuffering(false);
                setMediaError(null);
                if (videoRef.current) {
                  videoRef.current.playbackRate = isHolding2x ? 2 : playbackSpeed;
                  videoRef.current.muted = isMuted;
                  videoRef.current.volume = volume;

                  const pending = pendingPartSeekRef.current;
                  if (pending && pending.partIndex === activePartIndex) {
                    pendingPartSeekRef.current = null;
                    if (Math.abs(videoRef.current.currentTime - pending.localTime) > 0.35) {
                      videoRef.current.currentTime = pending.localTime;
                    }
                    if (pending.shouldPlay && !isUserPausedRef.current && isMountedRef.current) {
                      attemptDirectPlay();
                    }
                    return;
                  }

                  if (seekToTime && seekToTime > 5 && !hasAppliedSeekRef.current) {
                    hasAppliedSeekRef.current = true;
                    seekToGlobalTime(seekToTime, false);
                    setShowResumeBadge(true);
                  }
                  if (!hasStartedInitialAutoplayRef.current && !isDocumentBackgrounded() && !isUserPausedRef.current && isMountedRef.current && !activeAdRef.current && !preRollPendingRef.current) {
                    attemptDirectPlay();
                  }
                }
              }}
              onTimeUpdate={handleDirectTimeUpdate}
              onEnded={() => {
                clearBufferingTimer();
                setIsBuffering(false);
                if (videoParts && activePartIndex < videoParts.length - 1) {
                  const nextIdx = activePartIndex + 1;
                  pendingPartSeekRef.current = {
                    partIndex: nextIdx,
                    localTime: 0,
                    shouldPlay: !isUserPausedRef.current,
                  };
                  setIsBuffering(true);
                  setActivePartIndex(nextIdx);
                  return;
                }
                if (isLooping) {
                  if (videoParts && activePartIndex !== 0) {
                    pendingPartSeekRef.current = {
                      partIndex: 0,
                      localTime: 0,
                      shouldPlay: !isUserPausedRef.current,
                    };
                    setActivePartIndex(0);
                  } else if (videoRef.current && !isUserPausedRef.current && isMountedRef.current) {
                    videoRef.current.currentTime = 0;
                    videoRef.current.play().catch(() => {});
                  }
                  return;
                }
                setIsPlaying(false);
                ambientVideoRef.current?.pause();
                if (onEnded) {
                  onEnded();
                } else if (isAutoplay && hasNextVideo && onNextVideo) {
                  onNextVideo();
                }
              }}
              className="w-full h-full object-contain"
            />
            {videoParts && activePartIndex + 1 < videoParts.length && isMediaReady && (
              <video
                key={videoParts[activePartIndex + 1]}
                ref={attachHiddenPreloadVideoRef}
                src={videoParts[activePartIndex + 1]}
                preload={
                  (partDurations[activePartIndex] || 0) > 0 &&
                  currentTime - (partOffsets[activePartIndex] || 0) >= Math.max(0, (partDurations[activePartIndex] || 0) - 25)
                    ? 'auto'
                    : 'none'
                }
                muted
                playsInline
                onVolumeChange={(e) => {
                  const v = e.currentTarget;
                  if (!v.muted || v.volume !== 0) {
                    v.muted = true;
                    v.defaultMuted = true;
                    v.volume = 0;
                  }
                }}
                className="hidden"
                aria-hidden="true"
              />
            )}
          </>
        )}
      </div>

      {/* INVISIBLE CLICK SHIELD (Single-tap play/pause, Double-click / Double-tap 10s seek, Long-press 2x speed) */}
      <div 
        onPointerDown={handleShieldPointerDown}
        onPointerMove={handleShieldPointerMove}
        onPointerUp={handleShieldPointerUp}
        onPointerCancel={handleShieldPointerUp}
        className="absolute inset-0 z-20 cursor-pointer"
      />

      {/* DOUBLE TAP ANIMATED OVERLAYS (YouTube Style) */}
      <AnimatePresence>
        {doubleTapFeedback && doubleTapFeedback.side === 'left' && (
          <motion.div
            key={`left-${doubleTapFeedback.key}`}
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            transition={{ duration: 0.2 }}
            className="absolute top-0 bottom-0 left-0 w-2/5 flex items-center justify-center z-35 pointer-events-none rounded-r-full bg-white/10 backdrop-blur-xs"
          >
            <div className="flex flex-col items-center justify-center text-white drop-shadow-md">
              <div className="flex items-center -space-x-1 text-white">
                <ChevronsLeft className="w-10 h-10 animate-pulse text-white" />
              </div>
              <span className="text-xs font-black tracking-wider mt-1 text-white uppercase">
                -{doubleTapFeedback.amount} seconds
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {doubleTapFeedback && doubleTapFeedback.side === 'right' && (
          <motion.div
            key={`right-${doubleTapFeedback.key}`}
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            transition={{ duration: 0.2 }}
            className="absolute top-0 bottom-0 right-0 w-2/5 flex items-center justify-center z-35 pointer-events-none rounded-l-full bg-white/10 backdrop-blur-xs"
          >
            <div className="flex flex-col items-center justify-center text-white drop-shadow-md">
              <div className="flex items-center -space-x-1 text-white">
                <ChevronsRight className="w-10 h-10 animate-pulse text-white" />
              </div>
              <span className="text-xs font-black tracking-wider mt-1 text-white uppercase">
                +{doubleTapFeedback.amount} seconds
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2X SPEED LONG PRESS BADGE (YouTube Mobile signature) */}
      <AnimatePresence>
        {isHolding2x && (
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.9 }}
            transition={{ duration: 0.15 }}
            className="absolute top-4 inset-x-0 mx-auto w-max z-40 bg-black/85 backdrop-blur-md text-white text-xs font-black px-4 py-1.5 rounded-full flex items-center gap-1.5 border border-white/20 shadow-2xl pointer-events-none select-none"
          >
            <span>2X Speed</span>
            <ChevronsRight className="w-4 h-4 text-blue-400 animate-pulse" />
          </motion.div>
        )}
      </AnimatePresence>

      {/* SCREEN LOCKED UNLOCK PILL (YouTube Mobile signature) */}
      <AnimatePresence>
        {isScreenLocked && showUnlockPill && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.9 }}
            transition={{ duration: 0.15 }}
            className="absolute bottom-6 inset-x-0 mx-auto w-max z-45"
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsScreenLocked(false);
                setShowUnlockPill(false);
              }}
              className="px-4 py-2 bg-black/90 hover:bg-black text-white text-xs font-extrabold rounded-full border border-white/20 backdrop-blur-md flex items-center gap-2 shadow-2xl active:scale-95 transition-transform cursor-pointer"
            >
              <Unlock className="w-4 h-4 text-blue-400" />
              <span>{isHindi ? 'स्क्रीन अनलॉक करें' : 'Tap to unlock'}</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* TOP HEADER OVERLAY (Smooth YouTube Mobile Fade — zero layout jump) */}
      <div
        onPointerDown={(e) => {
          e.stopPropagation();
          keepControlsVisible(3600);
        }}
        onTouchStart={(e) => {
          e.stopPropagation();
          lastTouchInputTimeRef.current = Date.now();
          keepControlsVisible(3600);
        }}
        className={`absolute top-0 inset-x-0 z-[42] p-2.5 sm:p-4 ${
          effectiveAmbientMode
            ? 'bg-[linear-gradient(to_bottom,rgba(0,0,0,0.78),rgba(0,0,0,0.28),transparent)] backdrop-blur-[2px]'
            : 'bg-[linear-gradient(to_bottom,rgba(0,0,0,0.78),rgba(0,0,0,0.28),transparent)]'
        } flex items-center justify-between transition-opacity duration-200 ease-out ${
          controlsVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Left: Minimize / Back Arrow + Video Details */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              isUserPausedRef.current = true;
              setIsPlaying(false);
              stopAllPlayerMedia(true);
              stopAllMediaPlayback();
              if (window.history.length > 1) {
                window.history.back();
              } else {
                navigate('home');
              }
            }}
            className="w-10 h-10 sm:w-9 sm:h-9 rounded-full bg-black/45 sm:bg-black/35 hover:bg-black/70 active:scale-95 text-white border border-white/15 backdrop-blur-[2px] shadow-[0_2px_8px_rgba(0,0,0,0.5)] transition-all cursor-pointer shrink-0 flex items-center justify-center"
            title={isHindi ? "पीछे जाएं / मिनिमाइज़" : "Back / Minimize"}
            aria-label={isHindi ? "पीछे जाएं / मिनिमाइज़" : "Back / Minimize"}
          >
            <ChevronDown className="w-5 h-5 sm:w-5 sm:h-5 stroke-[2.5] drop-shadow" />
          </button>

          <UserAvatar
            uid={video.creatorId}
            fallbackPhotoURL={video.creatorPhotoURL}
            fallbackDisplayName={video.creatorDisplayName || video.creatorUsername}
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              navigate('creator', video.creatorUsername);
            }}
            className="hidden sm:flex w-8 h-8 cursor-pointer border border-white/20 shadow-xs hover:scale-105 transition-transform shrink-0 text-xs"
          />
          <div className={`min-w-0 ${isFullscreen ? 'block' : 'hidden sm:block'}`}>
            <h3 className="text-xs sm:text-sm font-extrabold text-white truncate max-w-[170px] sm:max-w-md drop-shadow-md">
              {video.title}
            </h3>
            <p
              onClick={(e) => {
                e.stopPropagation();
                navigate('creator', video.creatorUsername);
              }}
              style={{ color: '#d1d5db' }}
              className="text-[10px] sm:text-[11px] text-gray-300 font-bold hover:underline drop-shadow-sm cursor-pointer truncate"
            >
              {video.creatorDisplayName} (@{video.creatorUsername})
              {isCreatorVerified && (
                <span
                  className="ml-1 inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-blue-600 align-middle text-[8px] font-black text-white shadow-sm"
                  title="Verified Creator"
                  aria-label="Verified Creator"
                >
                  ✓
                </span>
              )}
            </p>
          </div>
        </div>

        {/* Right: Desktop Autoplay Toggle & Mobile Settings Gear */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0 relative">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              keepControlsVisible(3600);
              toggleAutoplaySetting();
            }}
            className="hidden sm:flex items-center gap-1.5 p-1.5 hover:bg-white/10 rounded-full cursor-pointer transition-transform active:scale-95"
            title={isAutoplay ? (isHindi ? "ऑटो-प्ले चालू है" : "Autoplay: ON") : (isHindi ? "ऑटो-प्ले बंद है" : "Autoplay: OFF")}
            aria-label={isAutoplay ? "Autoplay ON" : "Autoplay OFF"}
            aria-pressed={isAutoplay}
          >
            <div className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${isAutoplay ? 'bg-blue-600' : 'bg-white/30'}`}>
              <div className={`w-3 h-3 rounded-full bg-white transition-transform flex items-center justify-center shadow-xs ${isAutoplay ? 'translate-x-3' : 'translate-x-0'}`}>
                <Play className="w-1.5 h-1.5 fill-current text-blue-600" />
              </div>
            </div>
            <span className="text-[9px] font-extrabold text-white">{isAutoplay ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              clearControlsHideTimer();
              setPlayerMenuAnchor('top');
              setShowPlayerMenu(!showPlayerMenu);
              setPlayerSubMenu('main');
            }}
            className="sm:hidden w-10 h-10 rounded-full bg-black/45 hover:bg-black/70 active:scale-95 text-white border border-white/15 backdrop-blur-[2px] shadow-[0_2px_8px_rgba(0,0,0,0.5)] transition-all cursor-pointer flex items-center justify-center"
            title={isHindi ? 'सेटिंग्स' : 'Settings'}
            aria-label="Playback Settings"
          >
            <Settings className="w-5 h-5 drop-shadow" />
          </button>
        </div>
      </div>

      {/* CENTER CONTROLS TRIO (YouTube Mobile Style — Smooth opacity fade, zero scale pop) */}
      <div
        className={`absolute inset-0 z-[38] flex items-center justify-center gap-6 sm:gap-10 pointer-events-none transition-opacity duration-200 ease-out ${
          controlsVisible && !isBuffering ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            if (hasPreviousVideo && onPreviousVideo) {
              onPreviousVideo();
            } else {
              skipSeconds(-10);
              triggerFeedback('left', 10);
            }
            keepControlsVisible(3600);
          }}
          className={`relative w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-black/35 sm:bg-black/55 hover:bg-black/75 text-white flex items-center justify-center border border-white/15 sm:border-white/25 sm:backdrop-blur-sm shadow-lg active:scale-95 transition-transform cursor-pointer ${
            controlsVisible && !isBuffering ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
          title={hasPreviousVideo ? "Previous Video" : "Rewind 10 seconds"}
        >
          {hasPreviousVideo ? (
            <SkipBack className="w-5 h-5 sm:w-6 sm:h-6 fill-current" />
          ) : (
            <>
              <RotateCcw className="w-5 h-5 sm:w-6 sm:h-6" />
              <span className="absolute bottom-1 text-[8px] font-black leading-none">10</span>
            </>
          )}
        </button>

        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            togglePlay();
            keepControlsVisible(3600);
          }}
          className={`w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-black/45 sm:bg-black/65 hover:bg-black/80 text-white flex items-center justify-center shadow-2xl border border-white/20 sm:border-white/30 sm:backdrop-blur-sm active:scale-95 transition-transform cursor-pointer ${
            controlsVisible && !isBuffering ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
          title={isPlaying ? "Pause" : "Play"}
        >
          {isPlaying ? (
            <Pause className="w-6 h-6 sm:w-8 sm:h-8 fill-current" />
          ) : (
            <Play className="w-6 h-6 sm:w-8 sm:h-8 fill-current ml-0.5 sm:ml-1" />
          )}
        </button>

        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            if (hasNextVideo && onNextVideo) {
              onNextVideo();
            } else {
              skipSeconds(10);
              triggerFeedback('right', 10);
            }
            keepControlsVisible(3600);
          }}
          className={`relative w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-black/35 sm:bg-black/55 hover:bg-black/75 text-white flex items-center justify-center border border-white/15 sm:border-white/25 sm:backdrop-blur-sm shadow-lg active:scale-95 transition-transform cursor-pointer ${
            controlsVisible && !isBuffering ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
          title={hasNextVideo ? "Next Video" : "Forward 10 seconds"}
        >
          {hasNextVideo ? (
            <SkipForward className="w-5 h-5 sm:w-6 sm:h-6 fill-current" />
          ) : (
            <>
              <RotateCw className="w-5 h-5 sm:w-6 sm:h-6" />
              <span className="absolute bottom-1 text-[8px] font-black leading-none">10</span>
            </>
          )}
        </button>
      </div>

      {/* BOTTOM CONTROLS & TIMELINE BAR (Smooth YouTube Mobile Opacity Fade + 60fps Touch Scrubbing) */}
      <div
        onPointerDown={(e) => {
          e.stopPropagation();
          keepControlsVisible(3600);
        }}
        onTouchStart={(e) => {
          e.stopPropagation();
          lastTouchInputTimeRef.current = Date.now();
          keepControlsVisible(3600);
        }}
        className={`absolute bottom-0 inset-x-0 z-[42] px-0 sm:px-4 pt-8 pb-1 sm:py-3 ${
          effectiveAmbientMode
            ? 'bg-gradient-to-t from-black/80 via-black/40 to-transparent backdrop-blur-[2px]'
            : 'bg-gradient-to-t from-black/90 via-black/55 to-transparent'
        } flex flex-col-reverse sm:flex-col gap-0.5 sm:gap-1.5 transition-opacity duration-200 ease-out ${
          controlsVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        {!isLiveStream && (
          <div
            ref={timelineRef}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleTimelineSeekClick}
            onMouseMove={handleTimelineMouseMove}
            onMouseLeave={handleTimelineMouseLeave}
            onTouchStart={handleTimelineTouchStart}
            onTouchMove={handleTimelineTouchMove}
            onTouchEnd={handleTimelineTouchEnd}
            onTouchCancel={handleTimelineTouchEnd}
            className="relative w-full h-5 sm:h-6 flex items-center group/timeline cursor-pointer touch-none select-none"
          >
            {/* Floating Timestamp Preview Tooltip during Hover or Mobile Finger Drag */}
            {(isTimelineHovered || isDraggingTimeline) && hoverTime !== null && (
              <div
                className="absolute bottom-7 sm:bottom-6 -translate-x-1/2 px-2.5 py-1 bg-black/90 text-white text-[11px] font-extrabold tabular-nums rounded-lg shadow-xl pointer-events-none whitespace-nowrap border border-white/15"
                style={{ left: `${Math.min(92, Math.max(8, hoverPercent))}%` }}
              >
                {formatDuration(hoverTime)}
              </div>
            )}

            <div
              className={`relative w-full rounded-full bg-white/30 transition-all duration-150 overflow-visible ${
                isDraggingTimeline || isTimelineHovered ? 'h-1.5 sm:h-2' : 'h-[3px] sm:h-1 sm:group-hover/timeline:h-2'
              }`}
            >
              <div
                className={`absolute left-0 top-0 bottom-0 rounded-full bg-[#2563eb] pointer-events-none ${
                  isDraggingTimeline ? '' : 'transition-[width] duration-100 ease-linear'
                }`}
                style={{ width: `${displayedProgressPercent}%` }}
              />
              {/* YouTube-style Blue Scrubber Ball */}
              <div
                className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 sm:w-3.5 sm:h-3.5 rounded-full bg-[#2563eb] ring-2 ring-white shadow-[0_0_8px_rgba(0,0,0,0.7)] pointer-events-none transition-transform duration-150 ease-out opacity-100 ${
                  isDraggingTimeline || isTimelineHovered ? 'scale-125' : 'scale-100'
                }`}
                style={{ left: `clamp(6px, ${displayedProgressPercent}%, calc(100% - 6px))` }}
              />
            </div>
          </div>
        )}

        {/* Controls Bar */}
        <div className="flex items-center justify-between text-white text-xs px-3 pb-0.5 sm:px-0 sm:pb-0">
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                togglePlay();
                keepControlsVisible(3600);
              }}
              className="hidden sm:flex p-1.5 bg-black/65 hover:bg-black/90 rounded-lg transition-colors cursor-pointer text-white opacity-100 shadow-md"
              title={isPlaying ? "Pause" : "Play"}
            >
              {isPlaying ? <Pause className="w-4 h-4 fill-current text-white opacity-100" /> : <Play className="w-4 h-4 fill-current text-white opacity-100" />}
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                keepControlsVisible(3600);
                if (hasNextVideo && onNextVideo) {
                  onNextVideo();
                } else {
                  skipSeconds(10);
                }
              }}
              className="hidden sm:flex p-1.5 bg-black/55 hover:bg-black/90 rounded-lg transition-colors cursor-pointer text-white opacity-100 shrink-0 shadow-md"
              title={hasNextVideo ? "Next Video in Playlist (Shift+N)" : "Skip 10s"}
            >
              <SkipForward className="w-4 h-4 fill-current text-white opacity-100" />
            </button>

            {isLiveStream ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (ytPlayerRef.current?.seekTo) {
                    try {
                      const dur = ytPlayerRef.current.getDuration();
                      ytPlayerRef.current.seekTo(dur || 999999, true);
                      ytPlayerRef.current.playVideo();
                    } catch (_) {}
                  }
                }}
                className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-red-600 hover:bg-red-700 text-white text-[11px] font-black tracking-wider shadow-sm transition-all cursor-pointer"
                title="Jump to live edge"
              >
                <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                <span>LIVE</span>
              </button>
            ) : (
              <div className="text-[12px] sm:text-[11px] font-semibold sm:font-bold tabular-nums tracking-wide text-slate-100 whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                <span>{formatDuration(displayedTimelineTime)}</span>
                <span className="mx-1 text-slate-300">/</span>
                <span className="text-slate-200">{formatDuration(duration)}</span>
              </div>
            )}

            <div className="hidden sm:flex items-center gap-2 bg-black/55 hover:bg-black/80 px-2 py-1 rounded-lg transition-colors group/vol shadow-md">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleMute();
                }}
                className="p-0.5 text-white opacity-100 cursor-pointer flex items-center justify-center shrink-0"
                title={isMuted || volume === 0 ? "Unmute (m)" : "Mute (m)"}
                aria-label={isMuted || volume === 0 ? "Unmute" : "Mute"}
              >
                {isMuted || volume === 0 ? <VolumeX className="w-4 h-4 text-white opacity-100" /> : <Volume2 className="w-4 h-4 text-white opacity-100" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={handleVolumeChange}
                aria-label="Volume"
                style={{
                  background: `linear-gradient(to right, #3ea6ff 0%, #3ea6ff ${Math.round((isMuted ? 0 : volume) * 100)}%, rgba(255, 255, 255, 0.28) ${Math.round((isMuted ? 0 : volume) * 100)}%, rgba(255, 255, 255, 0.28) 100%)`
                }}
                className="w-20 h-1.5 rounded-full appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-[0_0_4px_rgba(0,0,0,0.8)] [&::-webkit-slider-thumb]:border [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:transition-transform hover:[&::-webkit-slider-thumb]:scale-110 [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:shadow-[0_0_4px_rgba(0,0,0,0.8)]"
              />
              <span className="text-[10px] font-bold text-slate-200 tabular-nums min-w-[2.1rem] text-right select-none">
                {Math.round((isMuted ? 0 : volume) * 100)}%
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                clearControlsHideTimer();
                setPlayerMenuAnchor('bottom');
                setShowPlayerMenu(!showPlayerMenu);
                setPlayerSubMenu('main');
              }}
              className="hidden sm:flex p-1.5 bg-black/55 hover:bg-black/90 rounded-lg transition-colors cursor-pointer items-center gap-1 text-white opacity-100 shadow-md"
              title="Playback Settings"
            >
              <Settings className="w-4 h-4" />
              <span className="text-[9px] font-black bg-[#2563eb] text-white px-1 py-0.2 rounded shadow-xs">
                HD
              </span>
            </button>

            {onToggleTheaterMode && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleTheaterMode();
                }}
                className={`hidden sm:flex p-1.5 rounded-lg transition-colors cursor-pointer ${
                  isTheaterMode ? 'bg-[#2563eb] text-white' : 'hover:bg-white/20 text-slate-200'
                }`}
                title={isTheaterMode ? "Default View (t)" : "Theater Mode (t)"}
              >
                <Tv className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleFullscreen();
                keepControlsVisible(3600);
              }}
              className="w-10 h-10 sm:w-auto sm:h-auto sm:p-1.5 rounded-full sm:rounded-lg bg-black/45 sm:bg-black/55 hover:bg-black/85 active:scale-95 text-white border border-white/15 sm:border-transparent backdrop-blur-[2px] shadow-[0_2px_8px_rgba(0,0,0,0.5)] transition-all cursor-pointer opacity-100 shrink-0 flex items-center justify-center"
              title="Toggle Fullscreen (f)"
              aria-label="Toggle Fullscreen"
            >
              {isFullscreen ? <Minimize className="w-5 h-5 sm:w-4 sm:h-4 drop-shadow" /> : <Maximize className="w-5 h-5 sm:w-4 sm:h-4 drop-shadow" />}
            </button>
          </div>
        </div>
      </div>

      {/* LIVE CAPTIONS / SUBTITLES OVERLAY (YouTube Style with Timestamps) */}
      {isCaptionsOn && (
        <div className="absolute bottom-[76px] sm:bottom-[88px] inset-x-0 z-[35] flex items-center justify-center pointer-events-none px-4">
          {(() => {
            const cue = (video.captions || []).find(
              (c) => currentTime >= c.start && currentTime <= c.end
            );
            if (cue) {
              return (
                <div className="bg-black/85 text-white text-xs sm:text-sm font-semibold px-3 py-1 rounded shadow-lg backdrop-blur-xs text-center max-w-lg border border-white/10 animate-in fade-in">
                  {cue.text}
                </div>
              );
            }
            return null;
          })()}
        </div>
      )}

      {/* PLAYBACK SETTINGS — Native Mobile Bottom Sheet (Portal) & Desktop/Fullscreen Popover */}
      {(() => {
        const useMobileSheetPortal = isMobileViewport && !isFullscreen && typeof document !== 'undefined';

        const menuInnerContent = (
          <>
            {/* Drag Handle (mobile sheet only) */}
            {useMobileSheetPortal && (
              <div className="pt-2.5 pb-1 shrink-0 flex justify-center">
                <div className="w-9 h-1 rounded-full bg-white/25" />
              </div>
            )}

            {playerSubMenu === 'main' && (
              <div className="flex flex-col min-h-0 flex-1">
                {/* Clean Header */}
                <div className="flex items-center justify-between px-4 sm:px-3.5 py-2.5 sm:py-2 border-b border-white/[0.08] shrink-0">
                  <span className="text-[15px] sm:text-[13px] font-semibold tracking-tight text-white">
                    {isHindi ? 'सेटिंग्स' : 'Settings'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowPlayerMenu(false)}
                    className="w-8 h-8 sm:w-7 sm:h-7 -mr-1 rounded-full flex items-center justify-center text-neutral-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    aria-label={t('close', 'Close')}
                  >
                    <XIcon className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  </button>
                </div>

                {/* Settings Rows */}
                <div className="overflow-y-auto overscroll-contain p-1.5 sm:p-1.5 space-y-0.5">
                  {/* 1. Quality */}
                  <button
                    type="button"
                    onClick={() => setPlayerSubMenu('quality')}
                    className="w-full min-h-[48px] sm:min-h-[38px] px-3 sm:px-2.5 rounded-xl flex items-center justify-between gap-3 hover:bg-white/[0.07] active:bg-white/[0.12] transition-colors cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Sliders className="w-[18px] h-[18px] sm:w-4 sm:h-4 text-neutral-300 shrink-0" />
                      <span className="text-[14px] sm:text-[12.5px] font-medium text-white truncate">
                        {t('player_quality', 'Quality')}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 text-[13px] sm:text-[11.5px] text-neutral-400 shrink-0">
                      <span>{selectedQuality.split(' ')[0]}</span>
                      <ChevronRight className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-neutral-500" />
                    </div>
                  </button>

                  {/* 2. Playback Speed */}
                  <button
                    type="button"
                    onClick={() => setPlayerSubMenu('speed')}
                    className="w-full min-h-[48px] sm:min-h-[38px] px-3 sm:px-2.5 rounded-xl flex items-center justify-between gap-3 hover:bg-white/[0.07] active:bg-white/[0.12] transition-colors cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Gauge className="w-[18px] h-[18px] sm:w-4 sm:h-4 text-neutral-300 shrink-0" />
                      <span className="text-[14px] sm:text-[12.5px] font-medium text-white truncate">
                        {t('player_speed', 'Playback speed')}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 text-[13px] sm:text-[11.5px] text-neutral-400 shrink-0">
                      <span>{playbackSpeed === 1 ? (isHindi ? 'सामान्य' : 'Normal') : `${playbackSpeed}x`}</span>
                      <ChevronRight className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-neutral-500" />
                    </div>
                  </button>

                  {/* 3. Autoplay (Switch) */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isAutoplay}
                    onClick={toggleAutoplaySetting}
                    className="w-full min-h-[48px] sm:min-h-[38px] px-3 sm:px-2.5 rounded-xl flex items-center justify-between gap-3 hover:bg-white/[0.07] active:bg-white/[0.12] transition-colors cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <PlayCircle className="w-[18px] h-[18px] sm:w-4 sm:h-4 text-neutral-300 shrink-0" />
                      <span className="text-[14px] sm:text-[12.5px] font-medium text-white truncate">
                        {isHindi ? 'ऑटो-प्ले' : 'Autoplay'}
                      </span>
                    </div>
                    <div
                      className={`relative inline-flex h-[22px] w-10 sm:h-[18px] sm:w-8 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 ${
                        isAutoplay ? 'bg-[#2563eb]' : 'bg-white/25'
                      }`}
                    >
                      <span
                        className={`inline-block h-[18px] w-[18px] sm:h-[14px] sm:w-[14px] rounded-full bg-white shadow-sm transition-transform duration-200 ${
                          isAutoplay ? 'translate-x-[18px] sm:translate-x-[14px]' : 'translate-x-0'
                        }`}
                      />
                    </div>
                  </button>

                  {/* 4. Captions (Switch) */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isCaptionsOn}
                    onClick={toggleCaptionsSetting}
                    className="w-full min-h-[48px] sm:min-h-[38px] px-3 sm:px-2.5 rounded-xl flex items-center justify-between gap-3 hover:bg-white/[0.07] active:bg-white/[0.12] transition-colors cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Subtitles className="w-[18px] h-[18px] sm:w-4 sm:h-4 text-neutral-300 shrink-0" />
                      <span className="text-[14px] sm:text-[12.5px] font-medium text-white truncate">
                        {t('player_captions', 'Captions')}
                      </span>
                    </div>
                    <div
                      className={`relative inline-flex h-[22px] w-10 sm:h-[18px] sm:w-8 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 ${
                        isCaptionsOn ? 'bg-[#2563eb]' : 'bg-white/25'
                      }`}
                    >
                      <span
                        className={`inline-block h-[18px] w-[18px] sm:h-[14px] sm:w-[14px] rounded-full bg-white shadow-sm transition-transform duration-200 ${
                          isCaptionsOn ? 'translate-x-[18px] sm:translate-x-[14px]' : 'translate-x-0'
                        }`}
                      />
                    </div>
                  </button>

                  {/* 5. Loop Video (Switch) */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isLooping}
                    onClick={toggleLoop}
                    className="w-full min-h-[48px] sm:min-h-[38px] px-3 sm:px-2.5 rounded-xl flex items-center justify-between gap-3 hover:bg-white/[0.07] active:bg-white/[0.12] transition-colors cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Repeat className="w-[18px] h-[18px] sm:w-4 sm:h-4 text-neutral-300 shrink-0" />
                      <span className="text-[14px] sm:text-[12.5px] font-medium text-white truncate">
                        {t('player_loop', 'Loop video')}
                      </span>
                    </div>
                    <div
                      className={`relative inline-flex h-[22px] w-10 sm:h-[18px] sm:w-8 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 ${
                        isLooping ? 'bg-[#2563eb]' : 'bg-white/25'
                      }`}
                    >
                      <span
                        className={`inline-block h-[18px] w-[18px] sm:h-[14px] sm:w-[14px] rounded-full bg-white shadow-sm transition-transform duration-200 ${
                          isLooping ? 'translate-x-[18px] sm:translate-x-[14px]' : 'translate-x-0'
                        }`}
                      />
                    </div>
                  </button>

                  {/* 6. Lock Screen */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsScreenLocked(true);
                      setShowPlayerMenu(false);
                      setShowUnlockPill(true);
                      if (unlockPillTimerRef.current) clearTimeout(unlockPillTimerRef.current);
                      unlockPillTimerRef.current = setTimeout(() => setShowUnlockPill(false), 3000);
                    }}
                    className="w-full min-h-[48px] sm:min-h-[38px] px-3 sm:px-2.5 rounded-xl flex items-center justify-between gap-3 hover:bg-white/[0.07] active:bg-white/[0.12] transition-colors cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Lock className="w-[18px] h-[18px] sm:w-4 sm:h-4 text-neutral-300 shrink-0" />
                      <span className="text-[14px] sm:text-[12.5px] font-medium text-white truncate">
                        {isHindi ? 'स्क्रीन लॉक करें' : 'Lock screen'}
                      </span>
                    </div>
                  </button>

                  {/* 7. Ambient Mode (Desktop only, matches effectiveAmbientMode) */}
                  <button
                    type="button"
                    onClick={() => setPlayerSubMenu('ambient')}
                    className="hidden sm:flex w-full min-h-[38px] px-2.5 rounded-xl items-center justify-between gap-3 hover:bg-white/[0.07] active:bg-white/[0.12] transition-colors cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Sun className="w-4 h-4 text-neutral-300 shrink-0" />
                      <span className="text-[12.5px] font-medium text-white truncate">
                        {t('player_ambient_mode', 'Ambient mode')}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 text-[11.5px] text-neutral-400 shrink-0">
                      <span>{isAmbientMode ? (isHindi ? 'चालू' : 'On') : (isHindi ? 'बंद' : 'Off')}</span>
                      <ChevronRight className="w-3.5 h-3.5 text-neutral-500" />
                    </div>
                  </button>

                  {/* Divider */}
                  <div className="my-1.5 mx-2 border-t border-white/[0.08]" />

                  {/* 8. Watch Later */}
                  <button
                    type="button"
                    onClick={() => setIsSavedWatchLater(!isSavedWatchLater)}
                    className="w-full min-h-[48px] sm:min-h-[38px] px-3 sm:px-2.5 rounded-xl flex items-center justify-between gap-3 hover:bg-white/[0.07] active:bg-white/[0.12] transition-colors cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Clock className="w-[18px] h-[18px] sm:w-4 sm:h-4 text-neutral-300 shrink-0" />
                      <span className="text-[14px] sm:text-[12.5px] font-medium text-white truncate">
                        {isSavedWatchLater
                          ? (isHindi ? 'वॉच लेटर में सहेजा गया' : 'Saved to Watch later')
                          : (isHindi ? 'बाद में देखें' : 'Save to Watch later')}
                      </span>
                    </div>
                    {isSavedWatchLater && <Check className="w-4 h-4 text-blue-400 shrink-0" />}
                  </button>

                  {/* 9. Copy Link */}
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="w-full min-h-[48px] sm:min-h-[38px] px-3 sm:px-2.5 rounded-xl flex items-center justify-between gap-3 hover:bg-white/[0.07] active:bg-white/[0.12] transition-colors cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Copy className="w-[18px] h-[18px] sm:w-4 sm:h-4 text-neutral-300 shrink-0" />
                      <span className="text-[14px] sm:text-[12.5px] font-medium text-white truncate">
                        {isHindi ? 'वीडियो लिंक कॉपी करें' : 'Copy video link'}
                      </span>
                    </div>
                    {linkCopied && (
                      <span className="text-[12px] sm:text-[11px] font-medium text-emerald-400 flex items-center gap-1 shrink-0">
                        <Check className="w-3.5 h-3.5" />
                        {isHindi ? 'कॉपी' : 'Copied'}
                      </span>
                    )}
                  </button>

                  {/* 10. Report */}
                  <button
                    type="button"
                    onClick={() => {
                      setShowPlayerMenu(false);
                      if (onReport) {
                        onReport();
                      } else {
                        const event = new CustomEvent('socialindia_report_video', { detail: { videoId: video.videoId } });
                        window.dispatchEvent(event);
                      }
                    }}
                    className="w-full min-h-[48px] sm:min-h-[38px] px-3 sm:px-2.5 rounded-xl flex items-center gap-3 hover:bg-rose-500/10 active:bg-rose-500/15 text-rose-400 transition-colors cursor-pointer text-left"
                  >
                    <Flag className="w-[18px] h-[18px] sm:w-4 sm:h-4 shrink-0" />
                    <span className="text-[14px] sm:text-[12.5px] font-medium">
                      {t('action_report', 'Report video')}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* Sub-menu: Quality */}
            {playerSubMenu === 'quality' && (
              <div className="flex flex-col min-h-0 flex-1">
                <div className="flex items-center gap-2 px-3 sm:px-2.5 py-2.5 sm:py-2 border-b border-white/[0.08] shrink-0">
                  <button
                    type="button"
                    onClick={() => setPlayerSubMenu('main')}
                    className="w-9 h-9 sm:w-7 sm:h-7 rounded-full hover:bg-white/10 flex items-center justify-center text-neutral-300 hover:text-white transition-colors cursor-pointer"
                    aria-label={isHindi ? 'वापस' : 'Back'}
                  >
                    <ArrowLeftIcon className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  </button>
                  <span className="text-[15px] sm:text-[13px] font-semibold text-white">
                    {t('player_quality', 'Quality')}
                  </span>
                </div>

                <div className="overflow-y-auto overscroll-contain p-1.5 space-y-0.5">
                  {['Auto', '1080p HD', '720p HD', '480p High', '360p Data Saver'].map((q) => {
                    const isActive = selectedQuality === q;
                    return (
                      <button
                        key={q}
                        type="button"
                        onClick={() => {
                          if (q !== selectedQuality) {
                            if (parsedMedia.type === 'direct' && videoRef.current) {
                              pendingPartSeekRef.current = {
                                partIndex: activePartIndex,
                                localTime: videoRef.current.currentTime || 0,
                                shouldPlay: isPlaying && !isUserPausedRef.current,
                              };
                              setIsBuffering(true);
                              setForceRawPlayback(false);
                            }
                            setSelectedQuality(q);
                          }
                          setPlayerSubMenu('main');
                        }}
                        className="w-full min-h-[46px] sm:min-h-[36px] px-3.5 sm:px-3 rounded-xl hover:bg-white/[0.07] active:bg-white/[0.12] flex items-center justify-between transition-colors cursor-pointer text-left"
                      >
                        <span className={`text-[14px] sm:text-[12.5px] ${isActive ? 'font-semibold text-white' : 'font-normal text-neutral-300'}`}>
                          {q === 'Auto' ? (isHindi ? 'ऑटो (अनुशंसित)' : 'Auto (Recommended)') : q}
                        </span>
                        {isActive && <Check className="w-4 h-4 text-blue-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Sub-menu: Playback Speed */}
            {playerSubMenu === 'speed' && (
              <div className="flex flex-col min-h-0 flex-1">
                <div className="flex items-center gap-2 px-3 sm:px-2.5 py-2.5 sm:py-2 border-b border-white/[0.08] shrink-0">
                  <button
                    type="button"
                    onClick={() => setPlayerSubMenu('main')}
                    className="w-9 h-9 sm:w-7 sm:h-7 rounded-full hover:bg-white/10 flex items-center justify-center text-neutral-300 hover:text-white transition-colors cursor-pointer"
                    aria-label={isHindi ? 'वापस' : 'Back'}
                  >
                    <ArrowLeftIcon className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  </button>
                  <span className="text-[15px] sm:text-[13px] font-semibold text-white">
                    {t('player_speed', 'Playback speed')}
                  </span>
                </div>

                <div className="overflow-y-auto overscroll-contain p-1.5 space-y-0.5">
                  {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((s) => {
                    const isActive = playbackSpeed === s;
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          handleSpeedChange(s);
                          setPlayerSubMenu('main');
                        }}
                        className="w-full min-h-[46px] sm:min-h-[36px] px-3.5 sm:px-3 rounded-xl hover:bg-white/[0.07] active:bg-white/[0.12] flex items-center justify-between transition-colors cursor-pointer text-left"
                      >
                        <span className={`text-[14px] sm:text-[12.5px] ${isActive ? 'font-semibold text-white' : 'font-normal text-neutral-300'}`}>
                          {s === 1 ? (isHindi ? 'सामान्य (1x)' : 'Normal') : `${s}x`}
                        </span>
                        {isActive && <Check className="w-4 h-4 text-blue-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Sub-menu: Ambient Mode */}
            {playerSubMenu === 'ambient' && (
              <div className="flex flex-col min-h-0 flex-1">
                <div className="flex items-center gap-2 px-3 sm:px-2.5 py-2.5 sm:py-2 border-b border-white/[0.08] shrink-0">
                  <button
                    type="button"
                    onClick={() => setPlayerSubMenu('main')}
                    className="w-9 h-9 sm:w-7 sm:h-7 rounded-full hover:bg-white/10 flex items-center justify-center text-neutral-300 hover:text-white transition-colors cursor-pointer"
                    aria-label={isHindi ? 'वापस' : 'Back'}
                  >
                    <ArrowLeftIcon className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  </button>
                  <span className="text-[15px] sm:text-[13px] font-semibold text-white">
                    {t('player_ambient_mode', 'Ambient mode')}
                  </span>
                </div>

                <div className="p-3 space-y-3 overflow-y-auto overscroll-contain">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isAmbientMode}
                    onClick={toggleAmbientMode}
                    className="w-full p-3 bg-white/[0.04] hover:bg-white/[0.07] rounded-xl border border-white/[0.08] flex items-center justify-between gap-3 cursor-pointer text-left transition-colors"
                  >
                    <div className="space-y-0.5">
                      <p className="text-[13px] font-medium text-white">
                        {isHindi ? 'अम्बिएंट लाइटिंग' : 'Ambient lighting'}
                      </p>
                      <p className="text-[11px] text-neutral-400 leading-snug">
                        {isHindi
                          ? 'वीडियो के रंगों से प्लेयर के आसपास हल्की रोशनी दिखाता है'
                          : 'Softly samples video colors behind the player'}
                      </p>
                    </div>
                    <div
                      className={`relative inline-flex h-[20px] w-9 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 ${
                        isAmbientMode ? 'bg-[#2563eb]' : 'bg-white/25'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                          isAmbientMode ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </div>
                  </button>

                  {isAmbientMode && (
                    <div className="space-y-1.5">
                      <span className="text-[11.5px] font-medium text-neutral-400 px-0.5 block">
                        {isHindi ? 'रोशनी की तीव्रता' : 'Glow intensity'}
                      </span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[
                          { id: 'subtle', label: isHindi ? 'सूक्ष्म' : 'Subtle' },
                          { id: 'balanced', label: isHindi ? 'संतुलित' : 'Balanced' },
                          { id: 'ultra', label: isHindi ? 'गहरा' : 'Rich' },
                        ].map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleAmbientIntensityChange(item.id as 'subtle' | 'balanced' | 'ultra')}
                            className={`py-2 px-2 rounded-lg text-[12px] border transition-colors cursor-pointer ${
                              ambientIntensity === item.id
                                ? 'bg-blue-600/20 border-blue-500/50 text-white font-semibold'
                                : 'bg-white/[0.04] border-white/[0.08] text-neutral-300 hover:bg-white/[0.08]'
                            }`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        );

        if (useMobileSheetPortal) {
          return createPortal(
            <AnimatePresence>
              {showPlayerMenu && (
                <div
                  className="fixed inset-0 z-[140] flex items-end justify-center"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowPlayerMenu(false);
                  }}
                >
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18 }}
                    className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
                  />
                  <motion.div
                    onClick={(e) => e.stopPropagation()}
                    initial={{ y: '100%' }}
                    animate={{ y: 0 }}
                    exit={{ y: '100%' }}
                    transition={{ type: 'spring', stiffness: 420, damping: 38 }}
                    className="relative z-10 w-full max-w-lg bg-[#161618] border-t border-white/10 rounded-t-[20px] max-h-[80dvh] flex flex-col overflow-hidden text-white select-none shadow-[0_-12px_40px_rgba(0,0,0,0.65)] pb-[max(0.75rem,env(safe-area-inset-bottom))]"
                  >
                    {menuInnerContent}
                  </motion.div>
                </div>
              )}
            </AnimatePresence>,
            document.body
          );
        }

        return (
          <AnimatePresence>
            {showPlayerMenu && (
              <>
                <div
                  onClick={() => setShowPlayerMenu(false)}
                  className="absolute inset-0 z-45 cursor-default bg-black/40 backdrop-blur-[1px]"
                />
                <motion.div
                  onClick={(e) => e.stopPropagation()}
                  initial={{ opacity: 0, scale: 0.96, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: 10 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  className={`absolute z-50 bg-[#161618]/95 backdrop-blur-xl border border-white/15 text-white select-none shadow-2xl overflow-hidden flex flex-col max-h-[85%] ${
                    isFullscreen
                      ? 'bottom-14 right-4 w-72 rounded-2xl'
                      : 'w-72 rounded-2xl ' +
                        (playerMenuAnchor === 'top' ? 'top-12 right-3' : 'bottom-12 right-3')
                  }`}
                >
                  {menuInnerContent}
                </motion.div>
              </>
            )}
          </AnimatePresence>
        );
      })()}

      </div>
    </div>
  );
};
