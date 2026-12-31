import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { useRouter } from '../hooks/useRouter';
import { videoService } from '../services/videoService';
import { recommendationService } from '../services/recommendationService';
import { openShareModal } from '../components/ShareModal';
import { MediaActionMenu, MediaActionMenuItem } from '../components/MediaActionMenu';
import { FollowSnowman } from '../components/ChristmasCelebration';
import { userService } from '../services/userService';
import { likeService } from '../services/likeService';
import { commentService } from '../services/commentService';
import { downloadService } from '../services/downloadService';
import { subscriptionService } from '../services/subscriptionService';
import { savedVideoService } from '../services/savedVideoService';
import { playlistService } from '../services/playlistService';
import { dailyMissionService } from '../services/dailyMissionService';
import { Video, Comment, User } from '../types';
import {
  parseVideoUrl,
  getInitials,
  formatTimeAgo,
  formatViews,
  getOptimizedVideoStreamUrl,
  markCloudinaryTransformFailed,
  STOP_ALL_MEDIA_EVENT,
  StopAllMediaDetail,
  stopAllMediaPlayback,
  claimMediaPlaybackSession,
  releaseMediaPlaybackSession,
  isMediaPlaybackOwner,
  ensureYouTubeIframeApi,
  areMediaUrlsEquivalent,
  shouldPauseMediaInBackground,
} from '../utils/videoUtils';
import { isUserVerified } from '../utils/userUtils';
import { UserAvatar } from '../components/UserAvatar';
import { useTranslation } from '../i18n';
import {
  SITE_URL,
  DEFAULT_TITLE,
  DEFAULT_DESCRIPTION,
  applySeoMetadata,
  truncateSeoDescription,
} from '../utils/seo';
import { 
  Heart, 
  MessageSquare, 
  Share2, 
  ChevronUp, 
  ChevronDown, 
  AlertTriangle, 
  AlertCircle,
  Film, 
  Zap,
  X, 
  Send, 
  Play, 
  Pause, 
  Volume2, 
  VolumeX,
  MoreVertical,
  ArrowDownToLine,
  CheckCircle2,
  Loader2,
  Save,
  Flag,
  Copy,
  Music,
  Bookmark,
  Lock,
  Wallet,
  Sparkles,
  ArrowLeft,
  ThumbsUp,
  ThumbsDown,
  WifiOff,
  FileText,
  Ban,
  RotateCcw,
  Subtitles
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { paidVideoService } from '../services/paidVideoService';
import { SoundLibraryModal } from '../components/SoundLibraryModal';
import { SoundDetailsModal } from '../components/SoundDetailsModal';
import { SaveToPlaylistModal } from '../components/SaveToPlaylistModal';
import { ShortsLogo } from '../components/ShortsLogo';
import { RichText } from '../components/RichText';

declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady: () => void;
  }
}

const isDocumentBackgrounded = (): boolean => shouldPauseMediaInBackground();

const pauseForeignMediaElements = (
  allowedVideo: HTMLVideoElement | null,
  allowedAudio: HTMLAudioElement | null,
  allowedYtHost: HTMLDivElement | null,
  allowedDriveIframe: HTMLIFrameElement | null
) => {
  if (typeof document === 'undefined') return;
  try {
    document.querySelectorAll('video, audio').forEach((node) => {
      if (node === allowedVideo || node === allowedAudio) return;
      const media = node as HTMLMediaElement;
      try {
        media.pause();
        media.muted = true;
        media.defaultMuted = true;
        media.volume = 0;
      } catch (_) {}
    });
  } catch (_) {}

  try {
    document.querySelectorAll('iframe').forEach((frame) => {
      if (frame === allowedDriveIframe) return;
      if (allowedYtHost && allowedYtHost.contains(frame)) return;
      const src = frame.getAttribute('src') || '';
      if (src.includes('youtube.com/embed') || src.includes('youtube-nocookie.com/embed')) {
        try {
          frame.contentWindow?.postMessage('{"event":"command","func":"mute","args":[]}', '*');
          frame.contentWindow?.postMessage('{"event":"command","func":"pauseVideo","args":[]}', '*');
          frame.contentWindow?.postMessage('{"event":"command","func":"stopVideo","args":[]}', '*');
        } catch (_) {}
      }
    });
  } catch (_) {}
};

const teardownShortMediaElement = (el: HTMLMediaElement | null, unloadSrc: boolean) => {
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

interface ShortVideoMediaHandle {
  unlockAudio: () => void;
  stopImmediate: () => void;
}

// Inner player for Shorts that autoplays reliably, handles browser audio autoplay restrictions, and synchronizes playback
const ShortVideoMedia = React.memo(React.forwardRef<ShortVideoMediaHandle, {
  short: Video;
  isPlaying: boolean;
  volume: number;
  isMuted: boolean;
  onMediaReady: () => void;
  onPlaybackStateChange?: (playing: boolean) => void;
  onAutoMuteFallback?: () => void;
  onTimeUpdate?: (currentTime: number) => void;
}>(({ short, isPlaying, volume, isMuted, onMediaReady, onPlaybackStateChange, onAutoMuteFallback, onTimeUpdate }, ref) => {
  const [useFallbackSource, setUseFallbackSource] = useState(false);
  const effectiveShortUrl =
    useFallbackSource && short.fallbackVideoUrl ? short.fallbackVideoUrl : short.videoUrl;
  const parsedMedia = parseVideoUrl(effectiveShortUrl);
  const instanceTokenRef = useRef<symbol>(Symbol('short-media-instance'));
  const ytHostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<any>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const soundAudioRef = useRef<HTMLAudioElement>(null);
  const driveIframeRef = useRef<HTMLIFrameElement>(null);
  const mountedMediaElsRef = useRef<Set<HTMLMediaElement>>(new Set());
  const isMountedRef = useRef(true);
  const isPlayingRef = useRef(isPlaying);
  const isMutedRef = useRef(isMuted);
  const volumeRef = useRef(volume);
  const mediaErrorRef = useRef(false);
  const resolvedSoundAudioUrlRef = useRef<string | null>(null);
  const ytWatchdogRef = useRef<number | null>(null);
  const playSessionIdRef = useRef(0);
  const videoPlayInFlightRef = useRef<Promise<void> | null>(null);
  const audioPlayInFlightRef = useRef<Promise<void> | null>(null);
  const onMediaReadyRef = useRef(onMediaReady);
  const onPlaybackStateChangeRef = useRef(onPlaybackStateChange);
  const onAutoMuteFallbackRef = useRef(onAutoMuteFallback);
  const onTimeUpdateRef = useRef(onTimeUpdate);

  isPlayingRef.current = isPlaying;
  isMutedRef.current = isMuted;
  volumeRef.current = volume;
  onMediaReadyRef.current = onMediaReady;
  onPlaybackStateChangeRef.current = onPlaybackStateChange;
  onAutoMuteFallbackRef.current = onAutoMuteFallback;
  onTimeUpdateRef.current = onTimeUpdate;

  const claimClipPlaybackLock = useCallback(() => {
    if (isDocumentBackgrounded() || !isMountedRef.current || !isPlayingRef.current) {
      return false;
    }
    claimMediaPlaybackSession(instanceTokenRef.current, {
      video: videoRef.current,
      audio: soundAudioRef.current,
      ytHost: ytHostRef.current,
      driveIframe: driveIframeRef.current,
    });
    return true;
  }, []);

  const canContinueClipPlayback = useCallback(() => {
    return (
      isMountedRef.current &&
      isPlayingRef.current &&
      !isDocumentBackgrounded() &&
      !mediaErrorRef.current &&
      isMediaPlaybackOwner(instanceTokenRef.current)
    );
  }, []);

  const syncMediaAudioProps = useCallback((forceUnmuted = false) => {
    const effectiveMuted = forceUnmuted ? false : isMutedRef.current;
    const rawVol = volumeRef.current;
    const effectiveVol = effectiveMuted ? 0 : Math.max(0.05, rawVol > 0 ? rawVol : 1);
    const hasCustomSoundtrack = Boolean(resolvedSoundAudioUrlRef.current);

    if (videoRef.current) {
      const v = videoRef.current;
      const vidMuted = hasCustomSoundtrack ? true : effectiveMuted;
      v.muted = vidMuted;
      v.defaultMuted = vidMuted;
      v.volume = hasCustomSoundtrack ? 0 : effectiveVol;
    }

    if (soundAudioRef.current) {
      const a = soundAudioRef.current;
      a.muted = effectiveMuted;
      a.defaultMuted = effectiveMuted;
      a.volume = effectiveVol;
    }

    if (playerRef.current && typeof playerRef.current.setVolume === 'function') {
      try {
        if (hasCustomSoundtrack || effectiveMuted) {
          playerRef.current.mute?.();
        } else {
          playerRef.current.unMute?.();
          playerRef.current.setVolume?.(Math.round(effectiveVol * 100));
        }
      } catch (_) {}
    }
  }, []);

  const attachVideoRef = useCallback((el: HTMLVideoElement | null) => {
    if (videoRef.current && videoRef.current !== el) {
      mountedMediaElsRef.current.delete(videoRef.current);
      teardownShortMediaElement(videoRef.current, true);
    }
    videoRef.current = el;
    if (!el) return;
    mountedMediaElsRef.current.add(el);
    syncMediaAudioProps();
    return () => {
      mountedMediaElsRef.current.delete(el);
      teardownShortMediaElement(el, true);
      if (videoRef.current === el) {
        videoRef.current = null;
      }
    };
  }, [syncMediaAudioProps]);

  const attachSoundAudioRef = useCallback((el: HTMLAudioElement | null) => {
    if (soundAudioRef.current && soundAudioRef.current !== el) {
      mountedMediaElsRef.current.delete(soundAudioRef.current);
      teardownShortMediaElement(soundAudioRef.current, true);
    }
    soundAudioRef.current = el;
    if (!el) return;
    mountedMediaElsRef.current.add(el);
    syncMediaAudioProps();
    return () => {
      mountedMediaElsRef.current.delete(el);
      teardownShortMediaElement(el, true);
      if (soundAudioRef.current === el) {
        soundAudioRef.current = null;
      }
    };
  }, [syncMediaAudioProps]);

  const clearYtWatchdog = useCallback(() => {
    if (ytWatchdogRef.current !== null) {
      window.clearTimeout(ytWatchdogRef.current);
      ytWatchdogRef.current = null;
    }
  }, []);

  const stopShortMedia = useCallback((unloadSrc: boolean) => {
    playSessionIdRef.current += 1;
    videoPlayInFlightRef.current = null;
    audioPlayInFlightRef.current = null;
    releaseMediaPlaybackSession(instanceTokenRef.current);
    clearYtWatchdog();
    mountedMediaElsRef.current.forEach((el) => {
      teardownShortMediaElement(el, unloadSrc);
    });
    teardownShortMediaElement(videoRef.current, unloadSrc);
    teardownShortMediaElement(soundAudioRef.current, unloadSrc);
    if (unloadSrc) {
      mountedMediaElsRef.current.clear();
    }
    if (playerRef.current) {
      try {
        playerRef.current.mute?.();
        playerRef.current.pauseVideo?.();
        if (unloadSrc) {
          playerRef.current.stopVideo?.();
          playerRef.current.destroy?.();
          playerRef.current = null;
        }
      } catch (_) {}
    }
    if (unloadSrc) {
      const host = ytHostRef.current;
      if (host) {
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
      }
    }
    if (unloadSrc && driveIframeRef.current) {
      try {
        driveIframeRef.current.src = 'about:blank';
      } catch (_) {}
    }
  }, [clearYtWatchdog]);

  useEffect(() => {
    isMountedRef.current = true;
    const onStopEvent = (e: Event) => {
      const detail = (e as CustomEvent<StopAllMediaDetail>).detail;
      if (detail?.skipOrigin === 'shorts-mount') return;
      const unload = detail?.unload !== false;
      stopShortMedia(unload);
    };
    const onUnloadStop = () => {
      stopShortMedia(true);
    };
    window.addEventListener(STOP_ALL_MEDIA_EVENT, onStopEvent);
    window.addEventListener('pagehide', onUnloadStop);
    document.addEventListener('freeze', onUnloadStop);
    return () => {
      isMountedRef.current = false;
      window.removeEventListener(STOP_ALL_MEDIA_EVENT, onStopEvent);
      window.removeEventListener('pagehide', onUnloadStop);
      document.removeEventListener('freeze', onUnloadStop);
      stopShortMedia(true);
    };
  }, [stopShortMedia]);

  const [isFrameReady, setIsFrameReady] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [forceRaw, setForceRaw] = useState(false);
  const [mediaError, setMediaError] = useState(false);
  mediaErrorRef.current = mediaError;
  const [isWideMedia, setIsWideMedia] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const bufferingTimerRef = useRef<NodeJS.Timeout | null>(null);
  const autoRetryTimerRef = useRef<number | null>(null);
  const autoNetworkRetriedRef = useRef(false);
  const isFrameReadyRef = useRef(false);
  const isBufferingRef = useRef(false);

  const markFrameReady = useCallback(() => {
    if (!isFrameReadyRef.current) {
      isFrameReadyRef.current = true;
      setIsFrameReady(true);
    }
  }, []);

  const markBuffering = useCallback((next: boolean) => {
    if (isBufferingRef.current !== next) {
      isBufferingRef.current = next;
      setIsBuffering(next);
    }
  }, []);

  const clearBufferingTimer = () => {
    if (bufferingTimerRef.current) {
      clearTimeout(bufferingTimerRef.current);
      bufferingTimerRef.current = null;
    }
  };

  const scheduleBuffering = () => {
    clearBufferingTimer();
    bufferingTimerRef.current = setTimeout(() => {
      const vid = videoRef.current;
      if (vid && isMountedRef.current && isPlayingRef.current && vid.readyState < 3) {
        markBuffering(true);
      }
    }, 450);
  };

  useEffect(() => {
    playSessionIdRef.current += 1;
    autoNetworkRetriedRef.current = false;
    if (autoRetryTimerRef.current !== null) {
      window.clearTimeout(autoRetryTimerRef.current);
      autoRetryTimerRef.current = null;
    }
    isFrameReadyRef.current = false;
    isBufferingRef.current = false;
    setUseFallbackSource(false);
    setIsFrameReady(false);
    setIsBuffering(false);
    setForceRaw(false);
    setMediaError(false);
    setIsWideMedia(false);
    clearBufferingTimer();
    return () => {
      clearBufferingTimer();
      if (autoRetryTimerRef.current !== null) {
        window.clearTimeout(autoRetryTimerRef.current);
        autoRetryTimerRef.current = null;
      }
    };
  }, [short.videoId, short.videoUrl]);

  const activeDirectSrc = forceRaw
    ? parsedMedia.embedUrl
    : getOptimizedVideoStreamUrl(parsedMedia.embedUrl, {
        isShort: true,
        fileSizeBytes: short.fileSizeBytes,
        duration: short.duration,
      });

  // Startup stall watchdog for direct Shorts streams (only show spinner if genuinely stalling on slow network)
  useEffect(() => {
    if (parsedMedia.type !== 'direct' || !isPlaying || mediaError || !activeDirectSrc) return;

    const isLocalBlob = activeDirectSrc.startsWith('blob:');
    const slowStartupTimer = isLocalBlob
      ? null
      : window.setTimeout(() => {
          const vid = videoRef.current;
          if (vid && isMountedRef.current && isPlayingRef.current && !isFrameReadyRef.current && vid.readyState < 2) {
            markBuffering(true);
          }
        }, 900);

    const stallTimer = window.setTimeout(() => {
      const vid = videoRef.current;
      if (!vid || !canContinueClipPlayback()) return;
      if (vid.readyState >= 2) return;

      if (isLocalBlob && !useFallbackSource && short.fallbackVideoUrl) {
        setUseFallbackSource(true);
        setForceRaw(false);
        markBuffering(true);
        return;
      }

      if (!forceRaw && activeDirectSrc !== parsedMedia.embedUrl) {
        markCloudinaryTransformFailed(activeDirectSrc);
        setForceRaw(true);
      } else if (vid.networkState !== 2) {
        try {
          vid.load();
          vid.play().catch(() => {
            if (!canContinueClipPlayback()) return;
            vid.muted = true;
            onAutoMuteFallbackRef.current?.();
            vid.play().catch(() => {});
          });
        } catch {
          // Ignore reload error
        }
      }
    }, 4500);

    return () => {
      if (slowStartupTimer) window.clearTimeout(slowStartupTimer);
      window.clearTimeout(stallTimer);
    };
  }, [parsedMedia.type, parsedMedia.embedUrl, activeDirectSrc, forceRaw, useFallbackSource, short.fallbackVideoUrl, isPlaying, mediaError, retryKey, short.videoId, markBuffering, canContinueClipPlayback]);

  // A custom soundtrack is only used when the short explicitly references a distinct audio track.
  const resolvedSoundAudioUrl = useMemo(() => {
    // If sound belongs to this video itself or matches videoUrl/fallbackVideoUrl, the sound is already inside the video!
    if (!short.soundId || short.soundId === `orig_sound_${short.videoId}`) {
      return null;
    }
    const url = short.soundAudioUrl;
    if (!url) return null;
    if (
      areMediaUrlsEquivalent(url, short.videoUrl) ||
      areMediaUrlsEquivalent(url, short.fallbackVideoUrl)
    ) {
      return null;
    }

    if (!url.includes('pixabay.com') && !url.includes('soundhelix.com') && !url.includes('youtube.com') && !url.includes('youtu.be')) {
      return url;
    }
    return null;
  }, [short.soundAudioUrl, short.soundId, short.videoId, short.videoUrl, short.fallbackVideoUrl]);

  resolvedSoundAudioUrlRef.current = resolvedSoundAudioUrl;

  const syncSoundToVideo = useCallback((forceSnap = false) => {
    const aud = soundAudioRef.current;
    if (!aud || !resolvedSoundAudioUrl) return;
    let vTime = 0;
    let rate = 1;
    if (parsedMedia.type === 'direct' && videoRef.current) {
      const vid = videoRef.current;
      if (!forceSnap && (vid.paused || vid.seeking || vid.readyState < 2)) {
        return;
      }
      vTime = vid.currentTime || 0;
      rate = vid.playbackRate || 1;
    } else if (parsedMedia.type === 'youtube' && playerRef.current) {
      try {
        vTime = Number(playerRef.current.getCurrentTime?.() || 0);
        rate = Number(playerRef.current.getPlaybackRate?.() || 1);
      } catch (_) {}
    } else {
      return;
    }
    if (Number.isFinite(rate) && rate > 0 && Math.abs(aud.playbackRate - rate) > 0.01) {
      aud.playbackRate = rate;
    }
    const audDur = Number.isFinite(aud.duration) && aud.duration > 0 ? aud.duration : 0;
    const targetTime = audDur > 0 ? (vTime % audDur) : Math.max(0, vTime);
    const threshold = forceSnap ? 0.08 : (parsedMedia.type === 'youtube' ? 0.35 : 0.28);
    if (aud.readyState >= 1 && Number.isFinite(targetTime) && Math.abs(aud.currentTime - targetTime) > threshold) {
      try {
        aud.currentTime = targetTime;
      } catch (_) {}
    }
  }, [parsedMedia.type, resolvedSoundAudioUrl]);

  const playSoundtrackSafely = useCallback((forceSnap = false) => {
    const aud = soundAudioRef.current;
    if (!aud || !resolvedSoundAudioUrlRef.current || !canContinueClipPlayback() || isMutedRef.current) {
      return;
    }
    const effVol = Math.max(0.05, volumeRef.current > 0 ? volumeRef.current : 1);
    aud.muted = false;
    aud.defaultMuted = false;
    aud.volume = effVol;

    if (!aud.paused) {
      if (forceSnap) syncSoundToVideo(true);
      return;
    }
    if (audioPlayInFlightRef.current) return;

    const session = playSessionIdRef.current;
    syncSoundToVideo(true);
    const p = aud.play();
    if (p !== undefined) {
      audioPlayInFlightRef.current = p;
      p.then(() => {
        if (audioPlayInFlightRef.current === p) {
          audioPlayInFlightRef.current = null;
        }
        if (session !== playSessionIdRef.current || !canContinueClipPlayback() || isMutedRef.current) {
          aud.pause();
        }
      }).catch((err) => {
        if (audioPlayInFlightRef.current === p) {
          audioPlayInFlightRef.current = null;
        }
        if (session !== playSessionIdRef.current || !canContinueClipPlayback()) return;
        const errName = err instanceof DOMException ? err.name : '';
        if (errName === 'NotAllowedError') {
          onAutoMuteFallbackRef.current?.();
        }
      });
    }
  }, [syncSoundToVideo, canContinueClipPlayback]);

  const attemptDirectVideoPlay = useCallback(() => {
    const video = videoRef.current;
    if (!video || parsedMedia.type !== 'direct') return;
    if (!isMountedRef.current || !isPlayingRef.current || isDocumentBackgrounded() || mediaErrorRef.current) {
      video.pause();
      return;
    }
    if (!claimClipPlaybackLock()) {
      video.pause();
      return;
    }
    syncMediaAudioProps();
    if (!video.paused || videoPlayInFlightRef.current) return;

    const session = playSessionIdRef.current;
    const playPromise = video.play();
    if (playPromise !== undefined) {
      videoPlayInFlightRef.current = playPromise;
      playPromise
        .then(() => {
          if (videoPlayInFlightRef.current === playPromise) {
            videoPlayInFlightRef.current = null;
          }
          if (session !== playSessionIdRef.current || !canContinueClipPlayback()) {
            video.pause();
            return;
          }
          syncMediaAudioProps();
          markFrameReady();
        })
        .catch((err) => {
          if (videoPlayInFlightRef.current === playPromise) {
            videoPlayInFlightRef.current = null;
          }
          if (session !== playSessionIdRef.current || !canContinueClipPlayback()) return;
          const errName = err instanceof DOMException ? err.name : '';
          if (errName !== 'NotAllowedError') return;
          console.warn('Playback with audio restricted by browser policy, falling back to muted playback:', err);
          video.muted = true;
          video.defaultMuted = true;
          video.volume = 0;
          onAutoMuteFallbackRef.current?.();
          if (videoPlayInFlightRef.current) return;
          const mutedPromise = video.play();
          if (mutedPromise !== undefined) {
            videoPlayInFlightRef.current = mutedPromise;
            mutedPromise
              .then(() => {
                if (videoPlayInFlightRef.current === mutedPromise) {
                  videoPlayInFlightRef.current = null;
                }
                if (session !== playSessionIdRef.current || !canContinueClipPlayback()) {
                  video.pause();
                  return;
                }
                markFrameReady();
              })
              .catch(e => {
                if (videoPlayInFlightRef.current === mutedPromise) {
                  videoPlayInFlightRef.current = null;
                }
                console.error('Muted playback retry failed:', e);
              });
          }
        });
    }
  }, [parsedMedia.type, claimClipPlaybackLock, syncMediaAudioProps, canContinueClipPlayback, markFrameReady]);

  React.useImperativeHandle(ref, () => ({
    stopImmediate: () => {
      stopShortMedia(true);
    },
    unlockAudio: () => {
      syncMediaAudioProps(true);
      if (!claimClipPlaybackLock()) return;
      if (resolvedSoundAudioUrlRef.current) {
        if (videoRef.current) {
          videoRef.current.muted = true;
          videoRef.current.defaultMuted = true;
          videoRef.current.volume = 0;
        }
        if (soundAudioRef.current) {
          const aud = soundAudioRef.current;
          aud.muted = false;
          aud.defaultMuted = false;
          aud.volume = Math.max(0.05, volumeRef.current > 0 ? volumeRef.current : 1);
          syncSoundToVideo(true);
          if (aud.paused) {
            aud.play().catch(() => {});
          }
        }
      } else if (parsedMedia.type === 'direct' && videoRef.current) {
        const v = videoRef.current;
        v.muted = false;
        v.defaultMuted = false;
        v.volume = Math.max(0.05, volumeRef.current > 0 ? volumeRef.current : 1);
        if (v.paused) {
          attemptDirectVideoPlay();
        }
      } else if (parsedMedia.type === 'youtube' && playerRef.current) {
        try {
          playerRef.current.unMute?.();
          playerRef.current.setVolume?.(Math.round(Math.max(0.05, volumeRef.current > 0 ? volumeRef.current : 1) * 100));
          playerRef.current.playVideo?.();
        } catch (_) {}
      }
    },
  }), [parsedMedia.type, stopShortMedia, syncMediaAudioProps, syncSoundToVideo, claimClipPlaybackLock, attemptDirectVideoPlay]);

  // Sync volume and mute for direct video across state, resume, and clip changes
  useEffect(() => {
    syncMediaAudioProps();
    const video = videoRef.current;
    if (video && !isMuted && isPlaying && !isDocumentBackgrounded() && video.paused && parsedMedia.type === 'direct') {
      attemptDirectVideoPlay();
    }
  }, [volume, isMuted, resolvedSoundAudioUrl, isPlaying, short.videoId, retryKey, parsedMedia.type, syncMediaAudioProps, attemptDirectVideoPlay]);

  // Sync play/pause for direct video with coordinated single-play lock
  useEffect(() => {
    const video = videoRef.current;
    if (!video || parsedMedia.type !== 'direct') return;

    if (isPlaying && !isDocumentBackgrounded()) {
      attemptDirectVideoPlay();
    } else {
      video.pause();
    }
  }, [isPlaying, short.videoId, retryKey, parsedMedia.type, attemptDirectVideoPlay]);

  // Sync volume and mute for attached sound track
  useEffect(() => {
    syncMediaAudioProps();
  }, [volume, isMuted, resolvedSoundAudioUrl, syncMediaAudioProps]);

  // Sync play/pause for attached sound track with coordinated lock
  useEffect(() => {
    const audio = soundAudioRef.current;
    if (!audio || !resolvedSoundAudioUrl) return;
    const directVideoReady = parsedMedia.type !== 'direct' || (
      Boolean(videoRef.current) &&
      !videoRef.current!.paused &&
      !videoRef.current!.seeking &&
      videoRef.current!.readyState >= 2
    );
    if (isPlaying && !isMuted && directVideoReady && !isDocumentBackgrounded()) {
      if (!claimClipPlaybackLock()) {
        audio.pause();
        return;
      }
      playSoundtrackSafely(true);
    } else {
      audio.pause();
    }
    return () => {
      audio.pause();
    };
  }, [isPlaying, isMuted, resolvedSoundAudioUrl, parsedMedia.type, claimClipPlaybackLock, playSoundtrackSafely]);

  // Sync for embedded iframe player
  useEffect(() => {
    syncMediaAudioProps();
  }, [volume, isMuted, resolvedSoundAudioUrl, syncMediaAudioProps]);

  useEffect(() => {
    if (playerRef.current && typeof playerRef.current.pauseVideo === 'function') {
      if (isPlaying && !isDocumentBackgrounded()) {
        try {
          if (!claimClipPlaybackLock()) return;
          syncMediaAudioProps();
          playerRef.current.playVideo();
        } catch (_) {}
      } else {
        clearYtWatchdog();
        try { playerRef.current.pauseVideo(); } catch (_) {}
      }
    }
  }, [isPlaying, syncMediaAudioProps, clearYtWatchdog, claimClipPlaybackLock]);

  // Immediately stop all Clips audio when app/tab moves to background so audio never continues in background
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (isDocumentBackgrounded()) {
        stopShortMedia(false);
        onPlaybackStateChangeRef.current?.(false);
      }
    };
    const handleFreeze = () => {
      stopShortMedia(true);
      onPlaybackStateChangeRef.current?.(false);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('freeze', handleFreeze);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('freeze', handleFreeze);
    };
  }, [stopShortMedia]);

  useEffect(() => {
    if (parsedMedia.type !== 'youtube' || !parsedMedia.youtubeId) return;

    let isMounted = true;
    let initialized = false;
    let pollInterval: any = null;
    let pollTimeout: any = null;
    let ytSyncInterval: any = null;

    const initShortPlayer = () => {
      if (!isMounted || !isMountedRef.current || initialized) return;
      if (!window.YT || !window.YT.Player) return;

      const host = ytHostRef.current;
      if (!host) return;

      if (playerRef.current && playerRef.current.destroy) {
        try {
          playerRef.current.mute?.();
          playerRef.current.pauseVideo?.();
          playerRef.current.stopVideo?.();
          playerRef.current.destroy();
        } catch (_) {}
        playerRef.current = null;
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
      mountTarget.className = 'w-full h-full';
      host.appendChild(mountTarget);
      initialized = true;

      playerRef.current = new window.YT.Player(mountTarget, {
        videoId: parsedMedia.youtubeId,
        playerVars: {
          autoplay: (!isDocumentBackgrounded() && isPlayingRef.current) ? 1 : 0,
          mute: (resolvedSoundAudioUrl || isMutedRef.current) ? 1 : 0,
          controls: 0,
          modestbranding: 1,
          rel: 0,
          showinfo: 0,
          iv_load_policy: 3,
          loop: 1,
          playlist: parsedMedia.youtubeId,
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
            onMediaReadyRef.current();
            if (resolvedSoundAudioUrl || isMutedRef.current) {
              try { event.target.mute(); } catch (_) {}
            } else {
              try {
                event.target.unMute();
                event.target.setVolume(Math.round(Math.max(0.05, volumeRef.current || 1) * 100));
              } catch (_) {}
            }
            if (isPlayingRef.current && !isDocumentBackgrounded() && claimClipPlaybackLock()) {
              try {
                event.target.playVideo();
              } catch (_) {}
              clearYtWatchdog();
              const player = event.target;
              ytWatchdogRef.current = window.setTimeout(() => {
                if (!isMounted || !canContinueClipPlayback() || playerRef.current !== player) return;
                let st: number | undefined;
                try { st = player.getPlayerState?.(); } catch (_) {}
                if (st !== 1 && st !== 3) {
                  try {
                    player.mute?.();
                    onAutoMuteFallbackRef.current?.();
                    player.playVideo?.();
                  } catch (_) {}
                }
              }, 700);
            } else {
              try {
                event.target.pauseVideo();
              } catch (_) {}
            }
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
            if (event.data === 1) { // Playing
              clearYtWatchdog();
              if (!isPlayingRef.current || isDocumentBackgrounded() || !claimClipPlaybackLock()) {
                try {
                  event.target.mute?.();
                  event.target.pauseVideo();
                } catch (_) {}
                return;
              }
              markFrameReady();
              onMediaReadyRef.current();
              onPlaybackStateChangeRef.current?.(true);
              if (!isMutedRef.current && !resolvedSoundAudioUrl) {
                try {
                  event.target.unMute();
                  event.target.setVolume(Math.round(Math.max(0.05, volumeRef.current || 1) * 100));
                } catch (_) {}
              } else if (resolvedSoundAudioUrl || isMutedRef.current) {
                try { event.target.mute(); } catch (_) {}
              }
              if (soundAudioRef.current && !isMutedRef.current && resolvedSoundAudioUrl) {
                playSoundtrackSafely();
              }
            } else if (event.data === 3) { // Buffering
              if (soundAudioRef.current) {
                soundAudioRef.current.pause();
              }
            } else if (event.data === 2) { // Paused
              onPlaybackStateChangeRef.current?.(false);
              if (soundAudioRef.current) {
                soundAudioRef.current.pause();
              }
            } else if (event.data === 0) { // Ended
              if (canContinueClipPlayback()) {
                event.target.playVideo(); // Loop
                if (soundAudioRef.current && !isMutedRef.current) {
                  soundAudioRef.current.currentTime = 0;
                  soundAudioRef.current.play().catch(() => {});
                }
              }
            }
          }
        }
      });

      if (resolvedSoundAudioUrl) {
        ytSyncInterval = setInterval(() => {
          if (!isMounted || !isMountedRef.current || !isPlayingRef.current || isMutedRef.current) return;
          try {
            if (playerRef.current?.getPlayerState?.() === 1) {
              syncSoundToVideo(false);
            }
          } catch (_) {}
        }, 250);
      }
    };

    let unregisterYtApi: (() => void) | null = null;
    if (window.YT && window.YT.Player) {
      initShortPlayer();
    } else {
      pollInterval = setInterval(() => {
        if (!isMounted) {
          clearInterval(pollInterval);
          clearTimeout(pollTimeout);
          return;
        }
        if (window.YT && window.YT.Player) {
          clearInterval(pollInterval);
          clearTimeout(pollTimeout);
          initShortPlayer();
        }
      }, 60);
      pollTimeout = setTimeout(() => {
        clearInterval(pollInterval);
      }, 10000);

      unregisterYtApi = ensureYouTubeIframeApi(() => {
        clearInterval(pollInterval);
        clearTimeout(pollTimeout);
        if (isMounted && isMountedRef.current) {
          initShortPlayer();
        }
      });
    }

    return () => {
      isMounted = false;
      unregisterYtApi?.();
      clearYtWatchdog();
      if (pollInterval) clearInterval(pollInterval);
      if (pollTimeout) clearTimeout(pollTimeout);
      if (ytSyncInterval) clearInterval(ytSyncInterval);
      if (playerRef.current) {
        try {
          playerRef.current.mute?.();
          playerRef.current.pauseVideo?.();
          playerRef.current.stopVideo?.();
          playerRef.current.destroy?.();
        } catch (e) {}
        playerRef.current = null;
      }
      const host = ytHostRef.current;
      if (host) {
        host.querySelectorAll('iframe').forEach((frame) => {
          try {
            frame.contentWindow?.postMessage('{"event":"command","func":"mute","args":""}', '*');
            frame.contentWindow?.postMessage('{"event":"command","func":"pauseVideo","args":""}', '*');
            frame.src = 'about:blank';
            frame.remove();
          } catch (_) {}
        });
        host.replaceChildren();
      }
      if (soundAudioRef.current) {
        soundAudioRef.current.pause();
      }
    };
  }, [short.videoId, short.videoUrl, resolvedSoundAudioUrl, syncSoundToVideo, claimClipPlaybackLock, canContinueClipPlayback, clearYtWatchdog, playSoundtrackSafely]);

  const handleMediaReadyAndPlay = () => {
    markFrameReady();
    onMediaReadyRef.current();
    attemptDirectVideoPlay();
  };

  return (
    <div className="absolute inset-0 overflow-hidden flex items-center justify-center bg-black">
      {/* Instant poster thumbnail backdrop until first live video frame renders */}
      {!isFrameReady && short.thumbnailUrl && (
        <img
          src={short.thumbnailUrl}
          alt={short.title}
          className="absolute inset-0 w-full h-full object-contain z-0 pointer-events-none"
        />
      )}
      {isBuffering && !mediaError && (
        <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none bg-black/25">
          <div className="w-11 h-11 rounded-full bg-black/60 flex items-center justify-center border border-white/15 shadow-lg">
            <Loader2 className="w-5 h-5 text-white animate-spin" />
          </div>
        </div>
      )}
      {mediaError && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-2.5 bg-black/75 px-4 text-center">
          <p className="text-xs font-bold text-slate-200">Could not load this Clip.</p>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              autoNetworkRetriedRef.current = false;
              setMediaError(false);
              markBuffering(true);
              if (!useFallbackSource && activeDirectSrc?.startsWith('blob:') && short.fallbackVideoUrl) {
                setUseFallbackSource(true);
                setForceRaw(false);
              } else {
                setForceRaw(true);
              }
              setRetryKey((k) => k + 1);
            }}
            className="px-4 py-1.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Attached Sound Library Audio Element (only if custom track selected) */}
      {resolvedSoundAudioUrl && (
        <audio
          key={`aud-${short.videoId}-${resolvedSoundAudioUrl}`}
          ref={attachSoundAudioRef}
          src={resolvedSoundAudioUrl}
          loop
          playsInline
          preload="auto"
          onCanPlay={() => {
            const aud = soundAudioRef.current;
            const videoReady = parsedMedia.type !== 'direct' || (
              Boolean(videoRef.current) &&
              !videoRef.current!.paused &&
              !videoRef.current!.seeking
            );
            if (canContinueClipPlayback() && !isMutedRef.current && aud && videoReady) {
              playSoundtrackSafely();
            }
          }}
        />
      )}

      {parsedMedia.type === 'youtube' ? (
        <div className="relative z-10 w-full h-full flex items-center justify-center bg-black">
          <div ref={ytHostRef} className="w-full h-full" />
        </div>
      ) : parsedMedia.type === 'drive' ? (
        <iframe
          ref={driveIframeRef}
          src={`${parsedMedia.embedUrl}?autoplay=1`}
          title={short.title}
          frameBorder="0"
          allow="autoplay; encrypted-media"
          onLoad={() => {
            markFrameReady();
            onMediaReadyRef.current();
          }}
          className="relative z-10 w-full h-full object-cover scale-110"
        />
      ) : parsedMedia.type === 'direct' ? (
        <video
          key={`${short.videoId}-${activeDirectSrc}-${retryKey}`}
          ref={attachVideoRef}
          src={activeDirectSrc}
          loop
          playsInline
          // @ts-ignore
          webkit-playsinline="true"
          preload="auto"
          muted={resolvedSoundAudioUrl ? true : isMuted}
          onVolumeChange={(e) => {
            const v = e.currentTarget;
            if (resolvedSoundAudioUrl && (!v.muted || v.volume !== 0)) {
              v.muted = true;
              v.defaultMuted = true;
              v.volume = 0;
            }
          }}
          onWaiting={() => {
            scheduleBuffering();
            soundAudioRef.current?.pause();
          }}
          onStalled={() => {
            scheduleBuffering();
            soundAudioRef.current?.pause();
          }}
          onSeeking={() => {
            scheduleBuffering();
            soundAudioRef.current?.pause();
          }}
          onSeeked={() => {
            clearBufferingTimer();
            markBuffering(false);
            if (soundAudioRef.current && !isMutedRef.current && canContinueClipPlayback() && resolvedSoundAudioUrl) {
              playSoundtrackSafely(true);
            }
          }}
          onCanPlay={() => {
            clearBufferingTimer();
            markBuffering(false);
            handleMediaReadyAndPlay();
          }}
          onCanPlayThrough={() => {
            clearBufferingTimer();
            markBuffering(false);
            markFrameReady();
            onMediaReadyRef.current();
          }}
          onLoadedData={() => {
            clearBufferingTimer();
            markBuffering(false);
            handleMediaReadyAndPlay();
          }}
          onLoadedMetadata={(event) => {
            const v = event.currentTarget;
            if (v.videoWidth && v.videoHeight) {
              setIsWideMedia(v.videoWidth / v.videoHeight > 0.68);
            }
            syncMediaAudioProps();
            onMediaReadyRef.current();
          }}
          onError={(e) => {
            const targetEl = e.currentTarget;
            if (!isMountedRef.current || targetEl !== videoRef.current) return;
            if (!targetEl.getAttribute('src')) return;
            if (targetEl.error?.code === 1) return;

            clearBufferingTimer();
            soundAudioRef.current?.pause();
            if (!useFallbackSource && activeDirectSrc?.startsWith('blob:') && short.fallbackVideoUrl) {
              setUseFallbackSource(true);
              setForceRaw(false);
              setMediaError(false);
              markBuffering(true);
              return;
            }
            if (!forceRaw && activeDirectSrc !== parsedMedia.embedUrl) {
              markCloudinaryTransformFailed(activeDirectSrc);
              setForceRaw(true);
              return;
            }
            if (!autoNetworkRetriedRef.current && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
              autoNetworkRetriedRef.current = true;
              setMediaError(false);
              markBuffering(true);
              if (autoRetryTimerRef.current !== null) window.clearTimeout(autoRetryTimerRef.current);
              autoRetryTimerRef.current = window.setTimeout(() => {
                autoRetryTimerRef.current = null;
                if (isMountedRef.current) setRetryKey((k) => k + 1);
              }, 450);
              return;
            }
            markBuffering(false);
            markFrameReady();
            setMediaError(true);
            onMediaReadyRef.current();
          }}
          onPlaying={(e) => {
            if (!isMountedRef.current || !isPlayingRef.current || isDocumentBackgrounded() || !claimClipPlaybackLock()) {
              e.currentTarget.pause();
              soundAudioRef.current?.pause();
              return;
            }
            syncMediaAudioProps();
            clearBufferingTimer();
            markBuffering(false);
            markFrameReady();
            setMediaError(false);
            onMediaReadyRef.current();
            onPlaybackStateChangeRef.current?.(true);
            if (soundAudioRef.current && !isMutedRef.current && resolvedSoundAudioUrl) {
              playSoundtrackSafely();
            }
          }}
          onPlay={(e) => {
            if (!isMountedRef.current || !isPlayingRef.current || isDocumentBackgrounded() || !claimClipPlaybackLock()) {
              e.currentTarget.pause();
              soundAudioRef.current?.pause();
              return;
            }
            syncMediaAudioProps();
            clearBufferingTimer();
            markBuffering(false);
            markFrameReady();
            onMediaReadyRef.current();
            onPlaybackStateChangeRef.current?.(true);
            if (soundAudioRef.current && !isMutedRef.current && resolvedSoundAudioUrl) {
              playSoundtrackSafely();
            }
          }}
          onPause={() => {
            clearBufferingTimer();
            markBuffering(false);
            onPlaybackStateChangeRef.current?.(false);
            if (soundAudioRef.current) {
              soundAudioRef.current.pause();
            }
          }}
          onTimeUpdate={() => {
            if (videoRef.current) {
              if ((short.captions?.length || 0) > 0 && onTimeUpdateRef.current) {
                onTimeUpdateRef.current(videoRef.current.currentTime || 0);
              }
              if (videoRef.current.currentTime > 0) {
                clearBufferingTimer();
                if (isBufferingRef.current) {
                  markBuffering(false);
                }
                if (!isFrameReadyRef.current) {
                  markFrameReady();
                }
              }
            }
            if (videoRef.current && soundAudioRef.current && resolvedSoundAudioUrl) {
              syncSoundToVideo(false);
            }
          }}
          className={`relative z-10 w-full h-full transform-gpu ${isWideMedia ? 'object-contain' : 'object-cover'}`}
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-slate-400">
          <AlertCircle className="w-10 h-10 text-rose-500 mb-2" />
          <p className="text-xs font-bold text-white">Media player error.</p>
        </div>
      )}
    </div>
  );
}));

export const Shorts: React.FC = () => {
  const { route, navigate } = useRouter();
  const { currentUser, currentUserProfile, addToast, refreshProfile } = useApp();
  const { t, isHindi, formatTime } = useTranslation();
  const targetShortId = route.param || route.searchParams?.v || route.searchParams?.id;
  const scopedCreatorId = route.searchParams?.creator || '';

  // Instant synchronous cache retrieval (0ms initial frame render)
  const initialCachedShort = targetShortId ? videoService.getCachedVideo(targetShortId) : null;
  const initialCachedShorts = useMemo(
    () => (scopedCreatorId
      ? videoService.getCachedVideos({ creatorId: scopedCreatorId, isShort: true })
      : videoService.getCachedVideos({ isShort: true })),
    []
  );
  const allShortsPoolRef = useRef<Video[]>(initialCachedShorts);
  const nextCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const hasMoreServerShortsRef = useRef<boolean>(true);
  const isExpandingRef = useRef(false);
  const expandPromiseRef = useRef<Promise<boolean> | null>(null);
  const userNavigatedRef = useRef(false);
  const swipeAnimTimerRef = useRef<number | null>(null);
  const mediaSettleTimerRef = useRef<number | null>(null);
  const clipSyncVersionRef = useRef(0);
  const offlineBlobUrlsRef = useRef<string[]>([]);
  const optionsButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    stopAllMediaPlayback({
      unload: true,
      excludeContainer: playerStageRef.current,
      skipOrigin: 'shorts-mount',
    });
    return () => {
      stopAllMediaPlayback({ unload: true });
      if (swipeAnimTimerRef.current) window.clearTimeout(swipeAnimTimerRef.current);
      if (mediaSettleTimerRef.current) window.clearTimeout(mediaSettleTimerRef.current);
      offlineBlobUrlsRef.current.forEach(url => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // Ignore cleanup errors
        }
      });
      offlineBlobUrlsRef.current = [];
    };
  }, []);

  const sortCreatorClips = useCallback((list: Video[]): Video[] => {
    const parseTime = (dateVal: any): number => {
      if (!dateVal) return 0;
      if (typeof dateVal === 'number') return dateVal;
      if (typeof dateVal?.toDate === 'function') return dateVal.toDate().getTime();
      if (dateVal?.seconds) return dateVal.seconds * 1000;
      const ms = new Date(dateVal).getTime();
      return Number.isNaN(ms) ? 0 : ms;
    };
    return [...list].sort((a, b) => parseTime(b.createdAt) - parseTime(a.createdAt));
  }, []);

  const initialSeed = useMemo(() => {
    if (scopedCreatorId) {
      const creatorMap = new Map<string, Video>();
      initialCachedShorts
        .filter(s => s.creatorId === scopedCreatorId)
        .forEach(s => creatorMap.set(s.videoId, s));
      if (initialCachedShort && initialCachedShort.creatorId === scopedCreatorId && initialCachedShort.isShort) {
        creatorMap.set(initialCachedShort.videoId, initialCachedShort);
      }
      const list = sortCreatorClips(Array.from(creatorMap.values()));
      const idx = targetShortId ? Math.max(0, list.findIndex(s => s.videoId === targetShortId)) : 0;
      return { list, idx };
    }
    if (initialCachedShort) {
      const otherCached = initialCachedShorts.filter(s => s.videoId !== initialCachedShort.videoId);
      const rankedOthers = recommendationService.getShortsRecommendations({
        allShorts: otherCached,
        currentShortId: initialCachedShort.videoId,
        userUid: currentUser?.uid,
        limit: 8
      });
      return { list: [initialCachedShort, ...rankedOthers], idx: 0 };
    }
    if (initialCachedShorts.length > 0) {
      return {
        list: recommendationService.getShortsRecommendations({
          allShorts: initialCachedShorts,
          userUid: currentUser?.uid,
          limit: 8
        }),
        idx: 0
      };
    }
    return { list: [], idx: 0 };
  }, []);

  const shortMediaRef = useRef<ShortVideoMediaHandle | null>(null);
  const playerStageRef = useRef<HTMLDivElement | null>(null);
  const [shorts, setShorts] = useState<Video[]>(initialSeed.list);
  const shortsRef = useRef<Video[]>(initialSeed.list);
  shortsRef.current = shorts;
  const [feedExhausted, setFeedExhausted] = useState(false);
  const [loading, setLoading] = useState<boolean>(() => initialSeed.list.length === 0);
  const [currentIndex, setCurrentIndex] = useState(initialSeed.idx);
  const [settledVideoId, setSettledVideoId] = useState<string>(() => initialSeed.list[initialSeed.idx]?.videoId || '');
  const [swipeDirection, setSwipeDirection] = useState<'up' | 'down' | null>(null);
  const [isMediaReady, setIsMediaReady] = useState(false);
  const [userMuted, setUserMuted] = useState(false);
  const [autoMutedByPolicy, setAutoMutedByPolicy] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [volume, setVolume] = useState(1);
  const [shortCurrentTime, setShortCurrentTime] = useState(0);
  const [isCaptionsOn, setIsCaptionsOn] = useState<boolean>(() => {
    try {
      return localStorage.getItem('socialindia_captions') === 'true';
    } catch {
      return false;
    }
  });
  const toggleShortsCaptions = useCallback(() => {
    setIsCaptionsOn((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('socialindia_captions', String(next));
        window.dispatchEvent(new CustomEvent('socialindia:captions-change', { detail: { enabled: next } }));
      } catch {}
      return next;
    });
  }, []);
  useEffect(() => {
    const onCaptionsChange = (e: Event) => {
      const detail = (e as CustomEvent<{ enabled?: boolean }>).detail;
      if (typeof detail?.enabled === 'boolean') setIsCaptionsOn(detail.enabled);
    };
    window.addEventListener('socialindia:captions-change', onCaptionsChange);
    return () => window.removeEventListener('socialindia:captions-change', onCaptionsChange);
  }, []);
  useEffect(() => {
    setShortCurrentTime(0);
  }, [currentIndex]);
  const effectiveMuted = userMuted || autoMutedByPolicy || volume === 0;
  const handleMediaReady = useCallback(() => setIsMediaReady(true), []);
  const handleAutoMuteFallback = useCallback(() => {
    setAutoMutedByPolicy(true);
  }, []);
  const stopAllClipMediaImmediately = useCallback((unload = true) => {
    shortMediaRef.current?.stopImmediate();
    if (playerStageRef.current) {
      playerStageRef.current.querySelectorAll('video, audio').forEach((el) => {
        teardownShortMediaElement(el as HTMLMediaElement, unload);
      });
    }
    pauseForeignMediaElements(null, null, null, null);
  }, []);
  const [creator, setCreator] = useState<User | null>(null);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

  // Like & Comment drawer state
  const [isLiked, setIsLiked] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [likesCount, setLikesCount] = useState(0);
  const [commentsCount, setCommentsCount] = useState(0);
  const likeSyncVersionRef = useRef(0);
  const subscriptionSyncVersionRef = useRef(0);

  const COMMENTS_PAGE_SIZE = 10;
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<Comment[]>([]);
  const [visibleCommentsCount, setVisibleCommentsCount] = useState<number>(COMMENTS_PAGE_SIZE);
  const [newCommentText, setNewCommentText] = useState('');
  const [loadingComments, setLoadingComments] = useState(false);
  const [submittingComment, setSubmittingComment] = useState(false);

  // Comment reactions state (YouTube Thumbs Up & Thumbs Down)
  const [likedCommentIds, setLikedCommentIds] = useState<Set<string>>(new Set());
  const [dislikedCommentIds, setDislikedCommentIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (currentUser?.uid) {
      const { likedCommentIds: lIds, dislikedCommentIds: dIds } = commentService.getUserReactions(currentUser.uid);
      setLikedCommentIds(lIds);
      setDislikedCommentIds(dIds);
    } else {
      setLikedCommentIds(new Set());
      setDislikedCommentIds(new Set());
    }
  }, [currentUser?.uid]);

  // Offline Download state & 3-dot menu state
  const [isDownloaded, setIsDownloaded] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [optionsMenuOpen, setOptionsMenuOpen] = useState(false);
  const [showDescriptionModal, setShowDescriptionModal] = useState(false);
  const [soundModalOpen, setSoundModalOpen] = useState(false);
  const [soundDetailsModalOpen, setSoundDetailsModalOpen] = useState(false);
  const [playlistModalOpen, setPlaylistModalOpen] = useState(false);

  // Paid Short Unlock States
  const [isShortUnlocked, setIsShortUnlocked] = useState(false);
  const [isPurchasingShort, setIsPurchasingShort] = useState(false);
  const [shortUnlockError, setShortUnlockError] = useState('');

  const activeUid = currentUser?.uid || currentUserProfile?.uid || '';

  // Subscription State
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [subscribing, setSubscribing] = useState(false);

  const effectiveUserProfile: User | null = currentUser
    ? (currentUserProfile || {
        uid: currentUser.uid,
        username: currentUser.email?.split('@')[0] || 'user',
        displayName: currentUser.displayName || currentUser.email?.split('@')[0] || 'User',
        photoURL: currentUser.photoURL || '',
        role: 'user',
        isVerified: false,
        isPro: false,
        status: 'active',
        followersCount: 0,
        followingCount: 0,
        videosCount: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      })
    : null;

  const fetchShorts = async () => {
    const syncCachedList = scopedCreatorId
      ? videoService.getCachedVideos({ creatorId: scopedCreatorId, isShort: true })
      : videoService.getCachedVideos({ isShort: true });
    const hasInitialShorts = (shorts.length > 0 && (!scopedCreatorId || shorts.every(s => s.creatorId === scopedCreatorId))) || syncCachedList.length > 0;
    if (!hasInitialShorts) {
      setLoading(true);
    }

    // Load offline downloads in parallel so IndexedDB never blocks live creator/public clip retrieval
    const buildOfflineShortMap = async (): Promise<Map<string, Video>> => {
      const map = new Map<string, Video>();
      try {
        const allDownloads = await downloadService.getAllDownloads();
        for (const d of allDownloads) {
          if (!d.isShort && d.videoId !== targetShortId) continue;
          if (scopedCreatorId && d.creatorId !== scopedCreatorId) continue;
          let blobVideoUrl = d.videoUrl || '';
          if (d.videoBlob && d.videoBlob.size > 0) {
            const mime = d.videoBlob.type && d.videoBlob.type.startsWith('video/') ? d.videoBlob.type : 'video/mp4';
            const playable = mime === d.videoBlob.type ? d.videoBlob : new Blob([d.videoBlob], { type: mime });
            blobVideoUrl = URL.createObjectURL(playable);
            offlineBlobUrlsRef.current.push(blobVideoUrl);
          }
          let blobThumbUrl = d.thumbnailUrl || '';
          if (d.thumbnailBlob) {
            blobThumbUrl = URL.createObjectURL(d.thumbnailBlob);
            offlineBlobUrlsRef.current.push(blobThumbUrl);
          }
          map.set(d.videoId, {
            videoId: d.videoId,
            title: d.title,
            description: d.description || '',
            videoUrl: blobVideoUrl,
            fallbackVideoUrl: d.videoUrl && blobVideoUrl !== d.videoUrl ? d.videoUrl : undefined,
            thumbnailUrl: blobThumbUrl,
            duration: Number.isFinite(d.duration) ? d.duration : 0,
            creatorId: d.creatorId,
            creatorUsername: d.creatorUsername,
            creatorDisplayName: d.creatorDisplayName,
            creatorPhotoURL: d.creatorPhotoURL,
            category: d.category || 'General',
            tags: [],
            visibility: 'public',
            viewsCount: 0,
            likesCount: 0,
            commentsCount: 0,
            sharesCount: 0,
            isShort: true,
            status: 'published',
            createdAt: d.downloadedAt,
            updatedAt: d.downloadedAt
          });
        }
      } catch (offlineErr) {
        console.warn('Could not load offline shorts:', offlineErr);
      }
      return map;
    };

    let cachedOfflineMapPromise: Promise<Map<string, Video>> | null = null;
    const getOfflineShortMap = (): Promise<Map<string, Video>> => {
      if (!cachedOfflineMapPromise) {
        cachedOfflineMapPromise = buildOfflineShortMap();
      }
      return cachedOfflineMapPromise;
    };

    const applyOfflineMediaWithMap = (item: Video, offlineMap?: Map<string, Video>): Video => {
      if (!offlineMap) return item;
      const offline = offlineMap.get(item.videoId);
      if (!offline) return item;
      return {
        ...item,
        videoUrl: offline.videoUrl || item.videoUrl,
        fallbackVideoUrl: item.videoUrl || offline.fallbackVideoUrl,
        thumbnailUrl: offline.thumbnailUrl || item.thumbnailUrl
      };
    };

    // Short-circuit immediately when offline so downloaded Clips play with zero network delay
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const offlineShortMap = await getOfflineShortMap();
      const offlineList = Array.from(offlineShortMap.values());
      allShortsPoolRef.current = offlineList;
      if (offlineList.length > 0) {
        if (scopedCreatorId) {
          const sortedOffline = sortCreatorClips(offlineList);
          setShorts(sortedOffline);
          if (!userNavigatedRef.current) {
            const idx = targetShortId ? sortedOffline.findIndex(s => s.videoId === targetShortId) : 0;
            setCurrentIndex(idx !== -1 ? idx : 0);
          }
        } else if (targetShortId && offlineShortMap.has(targetShortId)) {
          const target = offlineShortMap.get(targetShortId)!;
          setShorts([target, ...offlineList.filter(s => s.videoId !== targetShortId)]);
          if (!userNavigatedRef.current) setCurrentIndex(0);
        } else {
          setShorts(offlineList);
          if (!userNavigatedRef.current) setCurrentIndex(0);
        }
      } else {
        setShorts([]);
      }
      setLoading(false);
      return;
    }

    try {
      // Profile-scoped Clips mode: fetch creator clips directly without scanning all IndexedDB blobs while online
      if (scopedCreatorId) {
        const includePrivate = currentUser?.uid === scopedCreatorId;
        const creatorVideos = await videoService.getCreatorVideos(scopedCreatorId, undefined, includePrivate);
        const creatorMap = new Map<string, Video>();
        creatorVideos
          .filter(v => v.isShort)
          .forEach(v => creatorMap.set(v.videoId, v));

        if (targetShortId && !creatorMap.has(targetShortId)) {
          const singleShort = await videoService.getVideo(targetShortId);
          if (singleShort && singleShort.isShort && singleShort.creatorId === scopedCreatorId) {
            creatorMap.set(singleShort.videoId, singleShort);
          }
        }

        if (creatorMap.size === 0) {
          const offlineShortMap = await getOfflineShortMap();
          offlineShortMap.forEach((v, id) => {
            if (!creatorMap.has(id)) creatorMap.set(id, v);
          });
        }

        const creatorShorts = sortCreatorClips(Array.from(creatorMap.values()));
        allShortsPoolRef.current = creatorShorts;
        setShorts(creatorShorts);
        if (!userNavigatedRef.current) {
          const idx = targetShortId ? creatorShorts.findIndex(s => s.videoId === targetShortId) : 0;
          setCurrentIndex(idx !== -1 ? idx : 0);
        }
        return;
      }

      // Paginated fetch (limit: 30) prevents UI lag while allowing full catalog swipe without repeating
      const page = await videoService.getVideosPage({ isShort: true, limit: 30 });
      const hydratedData = page.videos;
      nextCursorRef.current = page.lastDoc;
      hasMoreServerShortsRef.current = page.hasMore;
      setFeedExhausted(false);

      const poolMap = new Map<string, Video>();
      hydratedData.forEach(item => {
        if (item?.videoId) poolMap.set(item.videoId, item);
      });
      allShortsPoolRef.current = Array.from(poolMap.values());

      const dedupeList = (list: Video[]): Video[] => {
        const seen = new Set<string>();
        return list.filter(item => {
          if (!item?.videoId || seen.has(item.videoId)) return false;
          seen.add(item.videoId);
          return true;
        });
      };

      if (hydratedData.length > 0) {
        const ranked = recommendationService.getShortsRecommendations({
          allShorts: hydratedData,
          currentShortId: targetShortId,
          userUid: currentUser?.uid
        });

        // Keep currently loaded queue intact while hydrating fresh metadata & appending unseen clips
        if (hasInitialShorts) {
          setShorts(prev => {
            if (prev.length === 0) {
              const initial = dedupeList(ranked.slice(0, 8));
              shortsRef.current = initial;
              return initial;
            }
            const mergedPrev = prev.map(item => {
              const live = hydratedData.find(h => h.videoId === item.videoId);
              return live ? applyOfflineMediaWithMap(live) : item;
            });
            const existingIds = new Set(mergedPrev.map(s => s.videoId));
            const newTail = ranked.filter(s => !existingIds.has(s.videoId)).slice(0, 8);
            const next = dedupeList(newTail.length > 0 ? [...mergedPrev, ...newTail] : mergedPrev);
            shortsRef.current = next;
            return next;
          });
          return;
        }

        // If route specifies a short ID, put it first
        if (targetShortId) {
          const target = hydratedData.find(s => s.videoId === targetShortId);
          if (target) {
            const others = ranked.filter(s => s.videoId !== targetShortId).slice(0, 8);
            const next = dedupeList([target, ...others]);
            shortsRef.current = next;
            setShorts(next);
            if (!userNavigatedRef.current) setCurrentIndex(0);
          } else {
            const singleShort = await videoService.getVideo(targetShortId);
            if (singleShort && singleShort.isShort) {
              const others = ranked.filter(s => s.videoId !== singleShort.videoId).slice(0, 8);
              const next = dedupeList([singleShort, ...others]);
              shortsRef.current = next;
              setShorts(next);
              if (!userNavigatedRef.current) setCurrentIndex(0);
            } else {
              const offlineShortMap = await getOfflineShortMap();
              const offlineTarget = offlineShortMap.get(targetShortId);
              if (offlineTarget) {
                const others = ranked.filter(s => s.videoId !== offlineTarget.videoId).slice(0, 8);
                const next = dedupeList([offlineTarget, ...others]);
                shortsRef.current = next;
                setShorts(next);
              } else {
                const next = dedupeList(ranked.slice(0, 8));
                shortsRef.current = next;
                setShorts(next);
              }
              if (!userNavigatedRef.current) setCurrentIndex(0);
            }
          }
        } else {
          const next = dedupeList(ranked.slice(0, 8));
          shortsRef.current = next;
          setShorts(next);
          if (!userNavigatedRef.current) {
            setCurrentIndex(0);
            if (!isDocumentBackgrounded()) setIsPlaying(true);
          }
        }
      } else {
        const offlineShortMap = await getOfflineShortMap();
        if (offlineShortMap.size > 0) {
          const offlineList = Array.from(offlineShortMap.values());
          if (targetShortId && offlineShortMap.has(targetShortId)) {
            const target = offlineShortMap.get(targetShortId)!;
            setShorts([target, ...offlineList.filter(s => s.videoId !== targetShortId)]);
          } else {
            setShorts(offlineList);
          }
          if (!userNavigatedRef.current) setCurrentIndex(0);
        } else if (!hasInitialShorts) {
          setShorts([]);
          setCurrentIndex(0);
        }
      }
    } catch (err) {
      console.error(err);
      const offlineShortMap = await getOfflineShortMap();
      if (offlineShortMap.size > 0) {
        const offlineList = Array.from(offlineShortMap.values());
        if (scopedCreatorId) {
          const sortedOffline = sortCreatorClips(offlineList);
          setShorts(sortedOffline);
          if (!userNavigatedRef.current) {
            const idx = targetShortId ? sortedOffline.findIndex(s => s.videoId === targetShortId) : 0;
            setCurrentIndex(idx !== -1 ? idx : 0);
          }
        } else if (targetShortId && offlineShortMap.has(targetShortId)) {
          const target = offlineShortMap.get(targetShortId)!;
          setShorts([target, ...offlineList.filter(s => s.videoId !== targetShortId)]);
          if (!userNavigatedRef.current) setCurrentIndex(0);
        } else if (shorts.length === 0) {
          setShorts(offlineList);
          if (!userNavigatedRef.current) setCurrentIndex(0);
        }
      } else if (shorts.length === 0) {
        setShorts([]);
        setCurrentIndex(0);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    userNavigatedRef.current = false;
    if (scopedCreatorId) {
      const creatorMap = new Map<string, Video>();
      videoService.getCachedVideos({ creatorId: scopedCreatorId, isShort: true })
        .filter(s => s.creatorId === scopedCreatorId)
        .forEach(s => creatorMap.set(s.videoId, s));
      const targetCached = targetShortId ? videoService.getCachedVideo(targetShortId) : null;
      if (targetCached && targetCached.creatorId === scopedCreatorId && targetCached.isShort) {
        creatorMap.set(targetCached.videoId, targetCached);
      }
      const cachedCreatorShorts = sortCreatorClips(Array.from(creatorMap.values()));
      if (cachedCreatorShorts.length > 0) {
        setShorts(cachedCreatorShorts);
        const idx = targetShortId ? cachedCreatorShorts.findIndex(s => s.videoId === targetShortId) : 0;
        const resolvedIdx = idx !== -1 ? idx : 0;
        setCurrentIndex(resolvedIdx);
        setSettledVideoId(cachedCreatorShorts[resolvedIdx]?.videoId || '');
        setLoading(false);
      } else {
        setShorts([]);
        setCurrentIndex(0);
        setSettledVideoId('');
      }
    } else if (targetShortId && shorts.length > 0 && shorts[currentIndex]?.videoId !== targetShortId) {
      const existingIdx = shorts.findIndex(s => s.videoId === targetShortId);
      if (existingIdx !== -1) {
        setCurrentIndex(existingIdx);
        setSettledVideoId(targetShortId);
      } else {
        const cached = videoService.getCachedVideo(targetShortId);
        if (cached) {
          setShorts(prev => [cached, ...prev.filter(s => s.videoId !== targetShortId)]);
          setCurrentIndex(0);
          setSettledVideoId(cached.videoId);
        }
      }
    }
    fetchShorts();
  }, [targetShortId, scopedCreatorId]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      if (shorts.length === 0) {
        void fetchShorts();
      }
    };
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [shorts.length, targetShortId, scopedCreatorId]);

  useEffect(() => {
    const onStopEvent = (e: Event) => {
      const detail = (e as CustomEvent<StopAllMediaDetail>).detail;
      if (detail?.skipOrigin === 'shorts-mount') return;
      const unload = detail?.unload !== false;
      stopAllClipMediaImmediately(unload);
      setIsPlaying(false);
    };
    const handleUnloadStop = () => {
      stopAllClipMediaImmediately(true);
      setIsPlaying(false);
    };
    const handleVisibilityBackground = () => {
      if (isDocumentBackgrounded()) {
        stopAllClipMediaImmediately(false);
        setIsPlaying(false);
      }
    };
    const handleWindowBlur = () => {
      window.setTimeout(() => {
        if (isDocumentBackgrounded()) {
          stopAllClipMediaImmediately(false);
          setIsPlaying(false);
        }
      }, 0);
    };
    window.addEventListener(STOP_ALL_MEDIA_EVENT, onStopEvent);
    window.addEventListener('pagehide', handleUnloadStop);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('visibilitychange', handleVisibilityBackground);
    document.addEventListener('freeze', handleUnloadStop);
    return () => {
      window.removeEventListener(STOP_ALL_MEDIA_EVENT, onStopEvent);
      window.removeEventListener('pagehide', handleUnloadStop);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('visibilitychange', handleVisibilityBackground);
      document.removeEventListener('freeze', handleUnloadStop);
    };
  }, [stopAllClipMediaImmediately]);

  const activeShort = shorts[currentIndex];
  const isAtStart = currentIndex <= 0;
  const isAtEnd = (Boolean(scopedCreatorId) || feedExhausted) && currentIndex >= Math.max(0, shorts.length - 1);

  // Sync document title and social/SEO metadata with active Clip
  useEffect(() => {
    if (activeShort?.title) {
      const creatorPart = activeShort.creatorDisplayName ? ` - ${activeShort.creatorDisplayName}` : '';
      const pageTitle = `${activeShort.title}${creatorPart} | Clips - SocialIndia`;
      const canonicalUrl = targetShortId || activeShort.videoId
        ? `${SITE_URL}/clips/${encodeURIComponent(targetShortId || activeShort.videoId)}`
        : `${SITE_URL}/clips`;
      applySeoMetadata({
        title: pageTitle,
        description: truncateSeoDescription(
          activeShort.description,
          `Watch "${activeShort.title}" Clips on SocialIndia, India’s own social media and video platform.`
        ),
        canonicalUrl,
        image: activeShort.thumbnailUrl || undefined,
        imageAlt: activeShort.title,
        ogType: 'video.other',
        noIndex: activeShort.visibility === 'private' || activeShort.visibility === 'unlisted',
      });
    }
    return () => {
      applySeoMetadata({
        title: DEFAULT_TITLE,
        description: DEFAULT_DESCRIPTION,
        canonicalUrl: `${SITE_URL}/`,
      });
    };
  }, [
    targetShortId,
    activeShort?.videoId,
    activeShort?.title,
    activeShort?.creatorDisplayName,
    activeShort?.description,
    activeShort?.thumbnailUrl,
    activeShort?.visibility,
  ]);

  const isShortOwner = currentUser?.uid === activeShort?.creatorId;
  const isShortAdmin = currentUserProfile?.role === 'admin';
  const isShortPaid = !!(activeShort?.isPaid && (activeShort?.price || 0) > 0);
  const isShortLocked = isShortPaid && !isShortOwner && !isShortAdmin && !isShortUnlocked;
  const viewerTotalBalance = (currentUserProfile?.walletBalance || 0) + (currentUserProfile?.bonusBalance || 0);

  // Settle-debounce network analytics/comments fetch ONLY (media itself mounts immediately with 0ms delay)
  useEffect(() => {
    if (!activeShort?.videoId) return;
    if (mediaSettleTimerRef.current) {
      window.clearTimeout(mediaSettleTimerRef.current);
      mediaSettleTimerRef.current = null;
    }
    if (!userNavigatedRef.current) {
      setSettledVideoId(activeShort.videoId);
      return;
    }
    mediaSettleTimerRef.current = window.setTimeout(() => {
      setSettledVideoId(activeShort.videoId);
      mediaSettleTimerRef.current = null;
    }, 120);
    return () => {
      if (mediaSettleTimerRef.current) {
        window.clearTimeout(mediaSettleTimerRef.current);
        mediaSettleTimerRef.current = null;
      }
    };
  }, [activeShort?.videoId]);

  // If browser autoplay policy muted initial load before interaction, unlock audio on first tap/gesture
  useEffect(() => {
    if (userMuted || !autoMutedByPolicy) return;
    const handleGestureUnlock = (event: Event) => {
      if (
        event.target instanceof Element &&
        event.target.closest('[data-clips-mute-btn="true"]')
      ) {
        return;
      }
      setAutoMutedByPolicy(false);
      shortMediaRef.current?.unlockAudio();
    };
    window.addEventListener('pointerdown', handleGestureUnlock, { capture: true, passive: true });
    window.addEventListener('keydown', handleGestureUnlock, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleGestureUnlock, true);
      window.removeEventListener('keydown', handleGestureUnlock, true);
    };
  }, [userMuted, autoMutedByPolicy]);

  // Synchronous UI hydration when switching clips (0ms UI update, zero network chatter during fast scroll)
  useEffect(() => {
    if (!activeShort) return;
    setLikesCount(activeShort.likesCount || 0);
    setCommentsCount(activeShort.commentsCount || 0);
    setShowComments(false);
    setVisibleCommentsCount(COMMENTS_PAGE_SIZE);
    setCreator(userService.getCachedUserProfile(activeShort.creatorId));
    setOptionsMenuOpen(false);
    setShowDescriptionModal(false);

    if (activeShort.commentsMode === 'disabled') {
      setComments([]);
    } else {
      const cachedComms = commentService.getCachedComments(activeShort.videoId, isShortOwner);
      setComments(cachedComms);
      if (cachedComms.length > 0) {
        setCommentsCount(prev => Math.max(prev, cachedComms.filter(comment => comment.status !== 'pending').length));
      }
    }

    if (activeUid) {
      setIsLiked(likeService.hasLikedSync(activeShort.videoId, activeUid));
      const inCachedPl = playlistService.getCachedUserPlaylists(activeUid).some(
        p => (p.videoIds || []).includes(activeShort.videoId)
      );
      setIsSaved(savedVideoService.isSavedSync(activeUid, activeShort.videoId) || inCachedPl);
    } else {
      setIsLiked(false);
      setIsSaved(false);
    }

    if (activeUid && activeShort.creatorId && activeUid !== activeShort.creatorId) {
      setIsSubscribed(subscriptionService.isSubscribedSync(activeUid, activeShort.creatorId, activeShort.creatorUsername));
    } else {
      setIsSubscribed(false);
    }

    if (activeShort.isPaid && (activeShort.price || 0) > 0) {
      if (currentUser?.uid === activeShort.creatorId || currentUserProfile?.role === 'admin') {
        setIsShortUnlocked(true);
      } else {
        setIsShortUnlocked(false);
      }
    } else {
      setIsShortUnlocked(true);
    }
  }, [activeShort?.videoId, activeShort?.creatorId, activeUid, currentUser?.uid, currentUserProfile?.role, activeShort?.commentsMode, isShortOwner]);

  // Network metadata & analytics sync ONLY once user stops on a clip (never for skipped clips)
  useEffect(() => {
    if (!activeShort || settledVideoId !== activeShort.videoId) return;
    const clipSyncVersion = ++clipSyncVersionRef.current;
    const likeSyncVersion = ++likeSyncVersionRef.current;
    const subscriptionSyncVersion = ++subscriptionSyncVersionRef.current;
    const targetVid = activeShort.videoId;

    videoService.incrementViewCount(targetVid).catch(console.error);
    recommendationService.recordVideoWatch(targetVid, currentUser?.uid);
    if (currentUser?.uid) {
      dailyMissionService.recordProgress(currentUser.uid, 'watch_clips', targetVid, {
        isSelfContent: currentUser.uid === activeShort.creatorId,
      });
    }

    if (activeShort.commentsMode !== 'disabled') {
      commentService.getComments(targetVid, isShortOwner, activeShort.commentsMode === 'hold').then(comms => {
        if (clipSyncVersionRef.current !== clipSyncVersion) return;
        setComments(prev => {
          const seen = new Set(comms.map(c => c.commentId));
          const pending = prev.filter(c => c.commentId.startsWith('temp-') && !seen.has(c.commentId));
          return [...pending, ...comms];
        });
        setCommentsCount(prev => Math.max(prev, comms.filter(comment => comment.status !== 'pending').length));
      }).catch(console.error);
    }

    userService.getUserProfile(activeShort.creatorId, false).then(crProfile => {
      if (clipSyncVersionRef.current !== clipSyncVersion || !crProfile) return;
      setCreator(crProfile);
      if (activeShort.creatorPhotoURL !== crProfile.photoURL ||
          activeShort.creatorDisplayName !== crProfile.displayName ||
          activeShort.creatorUsername !== crProfile.username) {
        videoService.editVideo(targetVid, {
          creatorPhotoURL: crProfile.photoURL,
          creatorDisplayName: crProfile.displayName,
          creatorUsername: crProfile.username
        }).catch(console.error);
      }
    }).catch(console.error);

    if (currentUser?.uid) {
      likeService.hasLiked(targetVid, currentUser.uid)
        .then(liked => {
          if (clipSyncVersionRef.current === clipSyncVersion && likeSyncVersionRef.current === likeSyncVersion) {
            setIsLiked(liked);
          }
        })
        .catch(console.error);
      Promise.all([
        savedVideoService.isSaved(currentUser.uid, targetVid).catch(() => false),
        playlistService.getUserPlaylists(currentUser.uid, currentUserProfile?.username, currentUserProfile?.displayName).catch(() => [])
      ]).then(([saved, userPlaylists]) => {
        if (clipSyncVersionRef.current !== clipSyncVersion) return;
        const inAnyPlaylist = userPlaylists.some(p => (p.videoIds || []).includes(targetVid));
        setIsSaved(Boolean(saved || inAnyPlaylist));
      }).catch(console.error);
    }

    downloadService.isDownloaded(targetVid)
      .then(dl => {
        if (clipSyncVersionRef.current === clipSyncVersion) setIsDownloaded(dl);
      })
      .catch(() => {});

    if (activeUid && activeShort.creatorId && activeUid !== activeShort.creatorId && currentUser?.uid) {
      subscriptionService.isSubscribed(currentUser.uid, activeShort.creatorId, activeShort.creatorUsername)
        .then(subscribed => {
          if (clipSyncVersionRef.current === clipSyncVersion && subscriptionSyncVersionRef.current === subscriptionSyncVersion) {
            setIsSubscribed(subscribed);
          }
        })
        .catch(() => {});
    }

    if (activeShort.isPaid && (activeShort.price || 0) > 0 && currentUser && currentUser.uid !== activeShort.creatorId && currentUserProfile?.role !== 'admin') {
      paidVideoService.hasUserPurchasedVideo(currentUser.uid, targetVid)
        .then(unlocked => {
          if (clipSyncVersionRef.current === clipSyncVersion) setIsShortUnlocked(unlocked);
        })
        .catch(() => {
          if (clipSyncVersionRef.current === clipSyncVersion) setIsShortUnlocked(false);
        });
    }
  }, [settledVideoId, activeShort?.videoId, activeShort?.creatorId, activeUid, currentUser?.uid, currentUserProfile?.role, activeShort?.commentsMode, isShortOwner]);

  const handleSubscribeToggle = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentUser) {
      addToast('Please sign in to follow creators.', 'info');
      navigate('signin');
      return;
    }
    if (subscribing) return;
    if (!activeShort?.creatorId || activeShort.creatorId === currentUser.uid) {
      return;
    }
    const subscriptionActionVersion = ++subscriptionSyncVersionRef.current;
    const nextSub = !isSubscribed;
    setIsSubscribed(nextSub);
    setSubscribing(true);
    try {
      const newStatus = await subscriptionService.toggleSubscription(
        currentUser.uid,
        activeShort.creatorId,
        {
          username: activeShort.creatorUsername,
          displayName: activeShort.creatorDisplayName,
          photoURL: activeShort.creatorPhotoURL
        },
        nextSub
      );
      if (subscriptionSyncVersionRef.current === subscriptionActionVersion) {
        setIsSubscribed(newStatus);
      }
    } catch (err) {
      console.warn('Shorts subscription sync warning:', err);
    } finally {
      setSubscribing(false);
    }
  };

  const handleUnlockShort = async () => {
    if (!currentUser) {
      addToast('Please sign in to unlock this exclusive Clip.', 'info');
      navigate('signin');
      return;
    }
    if (!activeShort) return;

    const walletBal = currentUserProfile?.walletBalance || 0;
    const bonusBal = currentUserProfile?.bonusBalance || 0;
    const totalBal = Number((walletBal + bonusBal).toFixed(2));
    const price = activeShort.price || 0;

    if (totalBal < price) {
      addToast(`Insufficient balance! Price is ₹${price}, your balance is ₹${totalBal.toFixed(2)}. Please top up your wallet.`, 'error');
      return;
    }

    setIsPurchasingShort(true);
    setShortUnlockError('');
    try {
      await paidVideoService.purchaseVideo(currentUser.uid, activeShort);
      setIsShortUnlocked(true);
      setIsPlaying(true);
      await refreshProfile();
      addToast(`🎉 Payment successful! Clip unlocked for ₹${price}. Enjoy watching!`, 'success');
    } catch (err: any) {
      setShortUnlockError(err.message || 'Payment failed.');
      addToast(err.message || 'Payment failed.', 'error');
    } finally {
      setIsPurchasingShort(false);
    }
  };

  const handleDownloadShort = async () => {
    if (!activeShort) return;

    if (isDownloaded) {
      if (window.confirm('Delete this clip from offline downloads?')) {
        try {
          await downloadService.deleteDownload(activeShort.videoId);
          setIsDownloaded(false);
          addToast('Clip removed from offline downloads.', 'info');
        } catch {
          addToast('Failed to remove download.', 'error');
        }
      }
      return;
    }

    if (downloadProgress !== null) return;
    setDownloadProgress(0);
    addToast('Downloading Clip for offline viewing...', 'info');

    try {
      await downloadService.downloadVideo(activeShort, (percent) => {
        setDownloadProgress(percent);
      });
      setIsDownloaded(true);
      setDownloadProgress(null);
      addToast('Clip downloaded! Watch offline anytime in Downloads.', 'success');
    } catch (err) {
      console.error('Download error:', err);
      setDownloadProgress(null);
      addToast('Failed to download clip stream.', 'error');
    }
  };

  const expandShortsQueue = async (advance = false) => {
    if (scopedCreatorId) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine && allShortsPoolRef.current.length === 0) return;

    const advanceToNextClip = () => {
      stopAllClipMediaImmediately();
      userNavigatedRef.current = true;
      if (!userMuted && autoMutedByPolicy) setAutoMutedByPolicy(false);
      if (swipeAnimTimerRef.current) window.clearTimeout(swipeAnimTimerRef.current);
      setSwipeDirection('up');
      setIsMediaReady(false);
      setCurrentIndex(prev => prev + 1);
      setIsPlaying(true);
      swipeAnimTimerRef.current = window.setTimeout(() => {
        setSwipeDirection(null);
        swipeAnimTimerRef.current = null;
      }, 110);
    };

    if (isExpandingRef.current && expandPromiseRef.current) {
      if (advance) {
        const added = await expandPromiseRef.current;
        if (added && shortsRef.current.length > currentIndex + 1) {
          advanceToNextClip();
        } else if (!hasMoreServerShortsRef.current) {
          addToast(
            isHindi ? 'आपने सभी उपलब्ध क्लिप्स देख ली हैं।' : "You've watched all available clips.",
            'info'
          );
        }
      }
      return;
    }

    isExpandingRef.current = true;
    const runExpansion = (async (): Promise<boolean> => {
      try {
        const currentIds = new Set(shortsRef.current.map(s => s.videoId));
        const notInterestedIds = recommendationService.getNotInterestedIds(currentUser?.uid);

        const mergeIntoPool = (incoming: Video[]) => {
          const map = new Map<string, Video>();
          allShortsPoolRef.current.forEach(item => {
            if (item?.videoId) map.set(item.videoId, item);
          });
          incoming.forEach(item => {
            if (item?.videoId) map.set(item.videoId, item);
          });
          allShortsPoolRef.current = Array.from(map.values());
        };

        const getUnseenCandidates = () =>
          allShortsPoolRef.current.filter(
            s => s?.videoId && !currentIds.has(s.videoId) && !notInterestedIds.has(s.videoId)
          );

        if (allShortsPoolRef.current.length === 0) {
          const firstPage = await videoService.getVideosPage({ isShort: true, limit: 30 });
          nextCursorRef.current = firstPage.lastDoc;
          hasMoreServerShortsRef.current = firstPage.hasMore;
          if (firstPage.videos.length > 0) {
            mergeIntoPool(firstPage.videos);
          }
        }

        let remaining = getUnseenCandidates();

        // Fetch deeper pages from Firestore until we have unseen clips or exhaust the catalog
        while (remaining.length < 6 && hasMoreServerShortsRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
          const page = await videoService.getVideosPage({
            isShort: true,
            limit: 30,
            afterDoc: nextCursorRef.current,
          });
          nextCursorRef.current = page.lastDoc;
          hasMoreServerShortsRef.current = page.hasMore;
          if (page.videos.length > 0) {
            mergeIntoPool(page.videos);
            remaining = getUnseenCandidates();
          }
          if (!page.lastDoc || !page.hasMore || page.videos.length === 0) {
            hasMoreServerShortsRef.current = false;
            break;
          }
        }

        let nextBatch: Video[] = [];
        if (remaining.length > 0) {
          nextBatch = recommendationService
            .getShortsRecommendations({
              allShorts: remaining,
              userUid: currentUser?.uid,
              limit: 6,
            })
            .filter(s => !currentIds.has(s.videoId));
        }

        if (nextBatch.length > 0) {
          setFeedExhausted(false);
          setShorts(prev => {
            const seen = new Set<string>();
            const merged = [...prev, ...nextBatch].filter(item => {
              if (!item?.videoId || seen.has(item.videoId)) return false;
              seen.add(item.videoId);
              return true;
            });
            shortsRef.current = merged;
            return merged;
          });
          return true;
        }

        if (!hasMoreServerShortsRef.current) {
          setFeedExhausted(true);
        }
        return false;
      } catch (e) {
        console.warn('Could not expand shorts queue:', e);
        return false;
      } finally {
        isExpandingRef.current = false;
        expandPromiseRef.current = null;
      }
    })();

    expandPromiseRef.current = runExpansion;
    const added = await runExpansion;

    if (advance) {
      if (added) {
        advanceToNextClip();
      } else if (!hasMoreServerShortsRef.current) {
        addToast(
          isHindi ? 'आपने सभी उपलब्ध क्लिप्स देख ली हैं।' : "You've watched all available clips.",
          'info'
        );
      }
    }
  };

  const handleNext = () => {
    if (currentIndex < shorts.length - 1) {
      stopAllClipMediaImmediately();
      userNavigatedRef.current = true;
      if (!userMuted && autoMutedByPolicy) setAutoMutedByPolicy(false);
      if (swipeAnimTimerRef.current) window.clearTimeout(swipeAnimTimerRef.current);
      setSwipeDirection('up');
      setIsMediaReady(false);
      setCurrentIndex(prev => prev + 1);
      setIsPlaying(true);
      swipeAnimTimerRef.current = window.setTimeout(() => {
        setSwipeDirection(null);
        swipeAnimTimerRef.current = null;
      }, 110);
    } else if (!scopedCreatorId && shorts.length > 0) {
      if (feedExhausted) {
        addToast(
          isHindi ? 'आपने सभी उपलब्ध क्लिप्स देख ली हैं।' : "You've watched all available clips.",
          'info'
        );
        return;
      }
      void expandShortsQueue(true);
    }
  };

  const handlePrev = () => {
    if (currentIndex > 0) {
      stopAllClipMediaImmediately();
      userNavigatedRef.current = true;
      if (!userMuted && autoMutedByPolicy) setAutoMutedByPolicy(false);
      if (swipeAnimTimerRef.current) window.clearTimeout(swipeAnimTimerRef.current);
      setSwipeDirection('down');
      setIsMediaReady(false);
      setCurrentIndex(prev => prev - 1);
      setIsPlaying(true);
      swipeAnimTimerRef.current = window.setTimeout(() => {
        setSwipeDirection(null);
        swipeAnimTimerRef.current = null;
      }, 110);
    }
  };

  const handleReplayFromStart = () => {
    if (shorts.length === 0) return;
    stopAllClipMediaImmediately();
    userNavigatedRef.current = true;
    setSwipeDirection('down');
    setIsMediaReady(false);
    setCurrentIndex(0);
    setIsPlaying(true);
    if (swipeAnimTimerRef.current) window.clearTimeout(swipeAnimTimerRef.current);
    swipeAnimTimerRef.current = window.setTimeout(() => {
      setSwipeDirection(null);
      swipeAnimTimerRef.current = null;
    }, 110);
  };

  // Background infinite buffer: disabled when browsing a single creator's profile clips
  useEffect(() => {
    if (scopedCreatorId || feedExhausted) return;
    if (shorts.length > 0 && currentIndex >= shorts.length - 3) {
      void expandShortsQueue(false);
    }
  }, [currentIndex, shorts.length, scopedCreatorId, feedExhausted]);

  // Pre-warm the next short's poster image for zero-latency instant transition
  useEffect(() => {
    const nextShort = shorts[currentIndex + 1];
    if (nextShort?.thumbnailUrl) {
      const img = new Image();
      img.src = nextShort.thumbnailUrl;
    }
  }, [currentIndex, shorts]);

  const hasOpenOverlay = optionsMenuOpen || showComments || showDescriptionModal || playlistModalOpen || soundDetailsModalOpen || soundModalOpen;

  // Touch Swipe (Mobile / Tablet)
  const touchStartY = useRef<number | null>(null);
  const touchEndY = useRef<number | null>(null);
  const lastWheelTime = useRef<number>(0);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (hasOpenOverlay) return;
    touchStartY.current = e.touches[0].clientY;
    touchEndY.current = null;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (hasOpenOverlay) return;
    touchEndY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = () => {
    if (hasOpenOverlay) {
      touchStartY.current = null;
      touchEndY.current = null;
      return;
    }
    if (touchStartY.current !== null && touchEndY.current !== null) {
      const diffY = touchStartY.current - touchEndY.current;
      const minSwipeDistance = 35; // Sensitive YouTube-like mobile swipe threshold
      if (diffY > minSwipeDistance) {
        // Swiped UP -> Next Short
        handleNext();
      } else if (diffY < -minSwipeDistance) {
        // Swiped DOWN -> Previous Short
        handlePrev();
      }
    }
    touchStartY.current = null;
    touchEndY.current = null;
  };

  // Mouse Wheel Scroll (Web)
  const handleWheel = (e: React.WheelEvent) => {
    if (hasOpenOverlay) return;
    const now = Date.now();
    if (now - lastWheelTime.current < 240) return;
    if (Math.abs(e.deltaY) >= 28) {
      lastWheelTime.current = now;
      if (e.deltaY > 0) {
        handleNext();
      } else {
        handlePrev();
      }
    }
  };

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (hasOpenOverlay) return;
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        handlePrev();
      } else if (e.key === ' ') {
        e.preventDefault();
        setIsPlaying(p => !p);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentIndex, shorts.length, hasOpenOverlay, feedExhausted]);

  const handleLikeToggle = async () => {
    if (!currentUser) {
      addToast('Please sign in to like Clips.', 'info');
      navigate('signin');
      return;
    }

    likeSyncVersionRef.current += 1;
    try {
      if (isLiked) {
        setIsLiked(false);
        setLikesCount(prev => Math.max(0, prev - 1));
        await likeService.unlikeVideo(activeShort.videoId, currentUser.uid);
      } else {
        setIsLiked(true);
        setLikesCount(prev => prev + 1);
        const isSelfClip = Boolean(activeShort.creatorId && currentUser.uid === activeShort.creatorId);
        if (isSelfClip) {
          addToast(
            isHindi
              ? 'खुद के क्लिप का लाइक डेली मिशन में गिना नहीं जाता।'
              : "Liking your own clip doesn't count toward daily missions.",
            'info'
          );
        } else {
          dailyMissionService.recordProgress(currentUser.uid, 'like_videos', activeShort.videoId);
        }
        await likeService.likeVideo(activeShort.videoId, currentUser.uid, activeShort);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleComments = async () => {
    const nextShow = !showComments;
    setShowComments(nextShow);

    if (nextShow && activeShort && activeShort.commentsMode !== 'disabled') {
      const cached = commentService.getCachedComments(activeShort.videoId, isShortOwner);
      if (cached.length > 0) {
        setComments(cached);
        setLoadingComments(false);
      } else {
        setLoadingComments(true);
      }
      try {
        const comms = await commentService.getComments(activeShort.videoId, isShortOwner, activeShort.commentsMode === 'hold');
        setComments(prev => {
          const seen = new Set(comms.map(c => c.commentId));
          const pending = prev.filter(c => c.commentId.startsWith('temp-') && !seen.has(c.commentId));
          return [...pending, ...comms];
        });
        setCommentsCount(prev => Math.max(prev, comms.filter(comment => comment.status !== 'pending').length));
      } catch (err) {
        console.error(err);
      } finally {
        setLoadingComments(false);
      }
    }
  };

  const handleShare = () => {
    if (!activeShort) return;
    const shareUrl = `${window.location.origin}/clips/${activeShort.videoId}`;
    openShareModal({
      url: shareUrl,
      title: activeShort.title,
      description: activeShort.description,
      thumbnailUrl: activeShort.thumbnailUrl,
      mediaType: 'clip',
      videoId: activeShort.videoId,
      videoUrl: activeShort.videoUrl,
      isShort: true,
      isPaid: activeShort.isPaid,
      creatorId: activeShort.creatorId,
      creatorUsername: activeShort.creatorUsername,
      creatorDisplayName: activeShort.creatorDisplayName,
    });
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const textToPost = newCommentText.trim();
    if (!textToPost) return;

    if (!currentUser || !effectiveUserProfile) {
      addToast('Please sign in to comment.', 'info');
      navigate('signin');
      return;
    }
    if (activeShort.commentsMode === 'disabled') return;
    if (submittingComment) return;

    setSubmittingComment(true);
    const tempCommentId = `temp-${Date.now()}`;
    const now = new Date().toISOString();
    const tempComment: Comment = {
      commentId: tempCommentId,
      videoId: activeShort.videoId,
      uid: currentUser.uid,
      username: effectiveUserProfile.username,
      displayName: effectiveUserProfile.displayName,
      photoURL: effectiveUserProfile.photoURL || '',
      text: textToPost,
      status: activeShort.commentsMode === 'hold' ? 'pending' : 'published',
      likesCount: 0,
      createdAt: now,
      updatedAt: now
    };

    setComments(prev => [tempComment, ...prev]);
    setVisibleCommentsCount(prev => Math.max(prev, COMMENTS_PAGE_SIZE));
    if (tempComment.status === 'published') {
      setCommentsCount(prev => prev + 1);
    }
    setNewCommentText('');

    try {
      const created = await commentService.addComment(activeShort.videoId, {
        uid: currentUser.uid,
        username: effectiveUserProfile.username,
        displayName: effectiveUserProfile.displayName,
        photoURL: effectiveUserProfile.photoURL || '',
        text: textToPost,
        status: activeShort.commentsMode === 'hold' ? 'pending' : 'published'
      });

      setComments(prev => prev.map(c => c.commentId === tempCommentId ? created : c));
      if (created.status !== 'pending') {
        dailyMissionService.recordProgress(currentUser.uid, 'comment_videos', activeShort.videoId, {
          isSelfContent: currentUser.uid === activeShort.creatorId,
        });
      }
      addToast(created.status === 'pending' ? 'Your comment was sent for review.' : 'Comment posted!', created.status === 'pending' ? 'info' : 'success');
    } catch (err) {
      console.warn('Shorts comment sync warning:', err);
    } finally {
      setSubmittingComment(false);
    }
  };

  // Helper to render text with clickable links
  const renderCommentText = (text: string) => {
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    return text.split(urlRegex).map((part, i) => {
      if (part.match(urlRegex)) {
        return (
          <a 
            key={i} 
            href={part} 
            target="_blank" 
            rel="noopener noreferrer" 
            className="text-blue-400 hover:underline break-all"
          >
            {part}
          </a>
        );
      }
      return part;
    });
  };

  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');

  const handlePostReply = async (parentCommentId: string) => {
    if (!currentUser || !effectiveUserProfile) {
      addToast('Please sign in to reply.', 'info');
      navigate('signin');
      return;
    }
    if (activeShort.commentsMode === 'disabled') return;
    if (!replyText.trim()) return;
    const currentReplyText = replyText.trim();
    const tempReplyId = `temp-reply-${Date.now()}`;
    const now = new Date().toISOString();

    const tempReply: Comment = {
      commentId: tempReplyId,
      videoId: activeShort.videoId,
      uid: currentUser.uid,
      username: effectiveUserProfile.username,
      displayName: effectiveUserProfile.displayName,
      photoURL: effectiveUserProfile.photoURL || '',
      text: currentReplyText,
      status: activeShort.commentsMode === 'hold' ? 'pending' : 'published',
      likesCount: 0,
      parentCommentId,
      createdAt: now,
      updatedAt: now
    };

    // 100% INSTANT OPTIMISTIC UPDATE (0ms latency!)
    setComments(prev => [...prev, tempReply]);
    if (tempReply.status === 'published') {
      setCommentsCount(prev => prev + 1);
    }
    setReplyText('');
    setReplyingTo(null);
    addToast(tempReply.status === 'pending' ? 'Your reply was sent for review.' : 'Reply posted!', tempReply.status === 'pending' ? 'info' : 'success');

    try {
      const created = await commentService.addComment(activeShort.videoId, {
        uid: currentUser.uid,
        username: effectiveUserProfile.username,
        displayName: effectiveUserProfile.displayName,
        photoURL: effectiveUserProfile.photoURL || '',
        text: currentReplyText,
        status: activeShort.commentsMode === 'hold' ? 'pending' : 'published',
        parentCommentId
      });
      setComments(prev => prev.map(c => c.commentId === tempReplyId ? created : c));
    } catch (err) {
      console.warn('Shorts reply sync warning:', err);
    }
  };

  const handleCommentDelete = async (commentId: string) => {
    if (window.confirm('Delete this comment?')) {
      try {
        const deletedComment = comments.find(comment => comment.commentId === commentId);
        await commentService.deleteComment(activeShort.videoId, commentId);
        setComments(prev => prev.filter(c => c.commentId !== commentId));
        if (deletedComment?.status !== 'pending') {
          setCommentsCount(prev => Math.max(0, prev - 1));
        }
        addToast('Comment deleted', 'info');
      } catch (err) {
        addToast('Failed to delete', 'error');
      }
    }
  };

  const handleApproveComment = async (commentId: string) => {
    if (!activeShort || !isShortOwner) return;
    try {
      await commentService.approveComment(activeShort.videoId, commentId);
      setComments(prev => prev.map(comment =>
        comment.commentId === commentId ? { ...comment, status: 'published' } : comment
      ));
      setCommentsCount(prev => prev + 1);
      addToast('Comment approved.', 'success');
    } catch (error) {
      console.error('Failed to approve Clip comment:', error);
      addToast('Could not approve this comment.', 'error');
    }
  };

  const handleLikeComment = async (targetComment: Comment) => {
    if (!currentUser) {
      addToast('Please sign in to like comments.', 'info');
      navigate('signin');
      return;
    }
    const isCurrentlyLiked = likedCommentIds.has(targetComment.commentId);
    const isCurrentlyDisliked = dislikedCommentIds.has(targetComment.commentId);

    setLikedCommentIds(prev => {
      const next = new Set(prev);
      if (isCurrentlyLiked) next.delete(targetComment.commentId);
      else next.add(targetComment.commentId);
      return next;
    });

    if (isCurrentlyDisliked) {
      setDislikedCommentIds(prev => {
        const next = new Set(prev);
        next.delete(targetComment.commentId);
        return next;
      });
    }

    setComments(prev => prev.map(c => {
      if (c.commentId === targetComment.commentId) {
        const diff = isCurrentlyLiked ? -1 : 1;
        return {
          ...c,
          likesCount: Math.max(0, (c.likesCount || 0) + diff)
        };
      }
      return c;
    }));

    try {
      if (isCurrentlyLiked) {
        await commentService.unlikeComment(activeShort.videoId, targetComment.commentId, currentUser.uid);
      } else {
        await commentService.likeComment(activeShort.videoId, targetComment.commentId, currentUser.uid);
      }
    } catch (err) {
      console.warn('Failed to like comment:', err);
    }
  };

  const handleDislikeComment = async (targetComment: Comment) => {
    if (!currentUser) {
      addToast('Please sign in to dislike comments.', 'info');
      navigate('signin');
      return;
    }
    const isCurrentlyDisliked = dislikedCommentIds.has(targetComment.commentId);
    const isCurrentlyLiked = likedCommentIds.has(targetComment.commentId);

    setDislikedCommentIds(prev => {
      const next = new Set(prev);
      if (isCurrentlyDisliked) next.delete(targetComment.commentId);
      else next.add(targetComment.commentId);
      return next;
    });

    if (isCurrentlyLiked) {
      setLikedCommentIds(prev => {
        const next = new Set(prev);
        next.delete(targetComment.commentId);
        return next;
      });
      setComments(prev => prev.map(c => {
        if (c.commentId === targetComment.commentId) {
          return {
            ...c,
            likesCount: Math.max(0, (c.likesCount || 0) - 1)
          };
        }
        return c;
      }));
    }

    try {
      if (isCurrentlyDisliked) {
        await commentService.undislikeComment(activeShort.videoId, targetComment.commentId, currentUser.uid);
      } else {
        await commentService.dislikeComment(activeShort.videoId, targetComment.commentId, currentUser.uid);
      }
    } catch (err) {
      console.warn('Failed to dislike comment:', err);
    }
  };

  const handleHeartComment = async (targetComment: Comment) => {
    if (!currentUser || currentUser.uid !== activeShort?.creatorId) return;
    const nextHeart = !targetComment.hasCreatorHeart;

    setComments(prev => prev.map(c => {
      if (c.commentId === targetComment.commentId) {
        return { ...c, hasCreatorHeart: nextHeart };
      }
      return c;
    }));

    try {
      await commentService.heartComment(activeShort.videoId, targetComment.commentId, nextHeart);
      addToast(nextHeart ? 'Loved this comment ❤️' : 'Removed heart from comment', 'success');
    } catch (err) {
      console.warn('Failed to heart comment:', err);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center p-0 md:p-4 h-[calc(100dvh-3.5rem)] md:h-[calc(100vh-4.5rem)] max-w-6xl mx-auto">
        <div className="relative w-full max-w-full md:max-w-[390px] h-[calc(100dvh-3.5rem)] md:h-[min(calc(100vh-5.5rem),660px)] md:aspect-[9/16] bg-[#dbe2ee] dark:bg-[#181a20] rounded-none md:rounded-[2rem] overflow-hidden animate-pulse flex flex-col justify-between p-5">
          <div className="flex items-center justify-between">
            <div className="h-7 w-20 rounded-full bg-slate-300/80 dark:bg-slate-800" />
            <div className="flex gap-2">
              <div className="w-8 h-8 rounded-full bg-slate-300/80 dark:bg-slate-800" />
              <div className="w-8 h-8 rounded-full bg-slate-300/80 dark:bg-slate-800" />
            </div>
          </div>

          <div className="flex items-end justify-between gap-4 pb-2">
            <div className="flex-1 space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-slate-300/80 dark:bg-slate-800 shrink-0" />
                <div className="h-3.5 w-28 rounded-full bg-slate-300/80 dark:bg-slate-800" />
                <div className="h-7 w-16 rounded-full bg-slate-300/80 dark:bg-slate-800" />
              </div>
              <div className="h-3.5 w-4/5 rounded-full bg-slate-300/80 dark:bg-slate-800" />
              <div className="h-3 w-3/5 rounded-full bg-slate-300/80 dark:bg-slate-800" />
            </div>

            <div className="flex flex-col items-center gap-4 pb-1">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="w-10 h-10 rounded-full bg-slate-300/80 dark:bg-slate-800" />
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (shorts.length === 0 || !activeShort) {
    const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;
    return (
      <div className="flex flex-col items-center justify-center py-20 px-4 text-center min-h-[calc(100vh-8rem)]">
        {isOfflineNow ? (
          <>
            <div className="w-16 h-16 rounded-full bg-slate-100 dark:bg-[#212121] text-slate-700 dark:text-slate-200 flex items-center justify-center mb-4">
              <WifiOff className="w-8 h-8" />
            </div>
            <h4 className="text-base font-extrabold text-slate-900 dark:text-[#F8FAFC]">
              {isHindi ? 'आप ऑफ़लाइन हैं' : "You're offline"}
            </h4>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1 max-w-sm font-medium">
              {isHindi
                ? 'कोई डाउनलोड की गई क्लिप नहीं मिली। अपने सहेजे गए वीडियो देखने के लिए डाउनलोड्स खोलें।'
                : 'No downloaded Clips found. Open Downloads to watch your saved videos offline.'}
            </p>
            <button
              onClick={() => navigate('downloads')}
              className="mt-5 px-5 py-2.5 bg-[#065fd4] dark:bg-[#3ea6ff] text-white dark:text-[#0f0f0f] font-bold rounded-full text-xs shadow-xs cursor-pointer"
            >
              {isHindi ? 'डाउनलोड्स पर जाएं' : 'Go to Downloads'}
            </button>
          </>
        ) : (
          <>
            <div className="w-16 h-16 bg-blue-50 dark:bg-blue-950/40 rounded-2xl flex items-center justify-center mb-4 border border-blue-100 dark:border-blue-900/30 shadow-xs">
              <ShortsLogo className="w-10 h-10" />
            </div>
            <h4 className="text-base font-extrabold text-slate-900 dark:text-[#F8FAFC]">No clips available yet</h4>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1 max-w-sm font-medium">
              Vertical clips published on SocialIndia will appear here.
            </p>
            <button
              onClick={() => navigate('studio')}
              className="mt-4 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-xs"
            >
              Publish a Clip
            </button>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-start md:justify-center p-0 md:p-3 md:py-2 h-[calc(100dvh-3.5rem)] md:h-[calc(100vh-4.5rem)] relative select-none max-w-6xl mx-auto overflow-hidden">
      
      <div className={`flex flex-col md:flex-row items-center md:items-center justify-center gap-6 w-full h-[calc(100dvh-3.5rem)] md:h-[min(calc(100vh-5.5rem),660px)] transition-transform duration-300 ${showComments ? 'md:-translate-x-40' : ''}`}>
        
        {/* Navigation Arrows for desktop (Left side) */}
        <div className="hidden md:flex flex-col justify-center gap-4 shrink-0">
          <button
            type="button"
            disabled={isAtStart}
            onClick={handlePrev}
            className="p-4 bg-white dark:bg-[#111827] hover:bg-blue-50 dark:hover:bg-slate-800 disabled:hover:bg-white dark:disabled:hover:bg-[#111827] border border-slate-200 dark:border-[#334155] rounded-[1.5rem] disabled:opacity-20 disabled:cursor-not-allowed cursor-pointer shadow-xl transition-all active:scale-90 disabled:active:scale-100"
            title={isAtStart ? 'First Clip' : 'Previous Clip'}
          >
            <ChevronUp className="w-6 h-6 text-slate-700 dark:text-slate-300 stroke-[2.5]" />
          </button>
          <button
            type="button"
            disabled={isAtEnd}
            onClick={handleNext}
            className="p-4 bg-white dark:bg-[#111827] hover:bg-blue-50 dark:hover:bg-slate-800 disabled:hover:bg-white dark:disabled:hover:bg-[#111827] border border-slate-200 dark:border-[#334155] rounded-[1.5rem] disabled:opacity-20 disabled:cursor-not-allowed cursor-pointer shadow-xl transition-all active:scale-90 disabled:active:scale-100"
            title={isAtEnd ? 'Last Clip' : 'Next Clip'}
          >
            <ChevronDown className="w-6 h-6 text-slate-700 dark:text-slate-300 stroke-[2.5]" />
          </button>
        </div>

        {/* Vertical Clips Player Container (Full Screen Edge-to-Edge on Mobile) */}
        <div 
          ref={playerStageRef}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onWheel={handleWheel}
          className="relative w-full max-w-full md:max-w-[390px] h-[calc(100dvh-3.5rem)] md:h-[min(calc(100vh-5.5rem),660px)] md:aspect-[9/16] bg-black rounded-none md:rounded-[2rem] shadow-2xl border-none md:border border-slate-200 dark:border-[#334155] overflow-hidden flex flex-col group touch-none select-none shrink-0"
        >
          {/* Top Mobile Overlay: Back to Home Button */}
          <div className="absolute top-3 left-3 md:hidden z-35 flex items-center gap-2">
            <button
              onClick={() => {
                stopAllClipMediaImmediately(true);
                stopAllMediaPlayback({ unload: true });
                navigate('home');
              }}
              className="w-9 h-9 rounded-full bg-black/55 flex items-center justify-center text-white border border-white/15 hover:bg-black/75 transition-colors cursor-pointer shadow-lg active:scale-95"
              title={isHindi ? 'होम पर वापस जाएं' : 'Back to Home'}
            >
              <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
            </button>
            <span className="text-xs font-black uppercase tracking-wider text-white drop-shadow-md">
              {isHindi ? 'क्लिप्स' : 'Clips'}
            </span>
          </div>
          
          {/* Media Player Component Wrapper with instant 0ms switch */}
          <div className={`w-full h-full transition-transform duration-150 ease-out transform-gpu ${
            swipeDirection === 'up' 
              ? '-translate-y-2' 
              : swipeDirection === 'down' 
              ? 'translate-y-2' 
              : 'translate-y-0'
          }`}>
            <ShortVideoMedia 
              ref={shortMediaRef}
              key={activeShort.videoId} 
              short={activeShort} 
              isPlaying={isPlaying && !isShortLocked && !soundDetailsModalOpen && !soundModalOpen}
              volume={volume}
              isMuted={effectiveMuted}
              onMediaReady={handleMediaReady}
              onPlaybackStateChange={setIsPlaying}
              onAutoMuteFallback={handleAutoMuteFallback}
              onTimeUpdate={setShortCurrentTime}
            />
            {isMediaReady && shorts[currentIndex + 1] && (() => {
              const nextParsed = parseVideoUrl(shorts[currentIndex + 1].videoUrl);
              if (nextParsed.type !== 'direct') return null;
              const nextSrc = getOptimizedVideoStreamUrl(nextParsed.embedUrl, {
                isShort: true,
                fileSizeBytes: shorts[currentIndex + 1].fileSizeBytes,
                duration: shorts[currentIndex + 1].duration,
              });
              return (
                <video
                  key={`preload-${shorts[currentIndex + 1].videoId}`}
                  ref={(el) => {
                    if (!el) return;
                    el.pause();
                    el.muted = true;
                    el.defaultMuted = true;
                    el.volume = 0;
                    return () => teardownShortMediaElement(el, true);
                  }}
                  src={nextSrc}
                  autoPlay={false}
                  preload="auto"
                  muted
                  playsInline
                  onPlay={(e) => {
                    const v = e.currentTarget;
                    v.pause();
                    v.muted = true;
                    v.defaultMuted = true;
                    v.volume = 0;
                  }}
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
              );
            })()}
          </div>

          {/* PAID SHORT PAYWALL OVERLAY */}
          {isShortLocked && (
            <div className="absolute inset-0 z-40 bg-slate-950/90 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center text-white">
              {activeShort.thumbnailUrl && (
                <img 
                  src={activeShort.thumbnailUrl} 
                  alt={activeShort.title} 
                  className="absolute inset-0 w-full h-full object-cover blur-2xl opacity-20 scale-110 pointer-events-none"
                />
              )}
              <div className="relative z-10 max-w-xs w-full space-y-4">
                <div className="w-14 h-14 rounded-3xl bg-linear-to-tr from-amber-500 to-emerald-500 text-white flex items-center justify-center mx-auto shadow-xl shadow-amber-500/25">
                  <Lock className="w-7 h-7 stroke-[2.5]" />
                </div>

                <div className="space-y-1">
                  <span className="inline-block px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-400 border border-amber-500/30">
                              Exclusive Paid Clip
                  </span>
                  <h3 className="text-base font-black tracking-tight line-clamp-2">{activeShort.title}</h3>
                  <p className="text-xs text-slate-300 font-medium">
                    By <strong>@{activeShort.creatorUsername}</strong>
                  </p>
                </div>

                <div className="p-3.5 bg-white/10 backdrop-blur-md rounded-2xl border border-white/10 space-y-2 text-left text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-300 font-bold">Access Price:</span>
                    <span className="font-mono font-black text-emerald-400 text-base">
                      ₹{activeShort.price} INR
                    </span>
                  </div>
                  <div className="h-px bg-white/10" />
                  <div className="flex items-center justify-between text-[11px] text-slate-300">
                    <span>Wallet Balance:</span>
                    <span className="font-mono font-bold text-white">
                      ₹{(currentUserProfile?.walletBalance || 0).toFixed(2)}
                    </span>
                  </div>
                  {(currentUserProfile?.bonusBalance || 0) > 0 && (
                    <div className="flex items-center justify-between text-[11px] text-amber-300">
                      <span>Bonus Money:</span>
                      <span className="font-mono font-bold">
                        +₹{(currentUserProfile?.bonusBalance || 0).toFixed(2)}
                      </span>
                    </div>
                  )}
                </div>

                {shortUnlockError && (
                  <div className="p-2 bg-rose-500/20 border border-rose-500/40 rounded-xl text-rose-300 text-xs font-bold">
                    {shortUnlockError}
                  </div>
                )}

                <div className="pt-1">
                  {viewerTotalBalance >= (activeShort.price || 0) ? (
                    <button
                      onClick={handleUnlockShort}
                      disabled={isPurchasingShort}
                      className="w-full py-3 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-lg shadow-emerald-500/30 transition-all cursor-pointer flex items-center justify-center gap-2 active:scale-95"
                    >
                      {isPurchasingShort ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                      <span>Pay ₹{activeShort.price} & Unlock</span>
                    </button>
                  ) : (
                    <button
                      onClick={() => navigate('settings')}
                      className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
                    >
                      <Wallet className="w-4 h-4" />
                      <span>Go to Wallet (Need ₹{((activeShort.price || 0) - viewerTotalBalance).toFixed(2)})</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TOP BAR: Create Short Shortcut, Sound / Volume Button & YouTube-style 3-Dot More Options Menu */}
          <div className="absolute top-4 right-4 z-35 flex items-center gap-2">
            <button
              onClick={(e) => {
                e.stopPropagation();
                window.dispatchEvent(new CustomEvent('socialindia:open-shorts-studio'));
              }}
              className="w-8.5 h-8.5 bg-black/55 rounded-full flex items-center justify-center text-white border border-white/15 hover:bg-black/75 transition-colors cursor-pointer shadow-lg active:scale-95"
              title={isHindi ? 'नई क्लिप बनाएं' : 'Create a Clip'}
              aria-label="Create a Clip"
            >
              <Zap className="w-4 h-4 text-rose-400 fill-rose-400" />
            </button>

            <div className="group/vol relative flex items-center">
              <button
                type="button"
                data-clips-mute-btn="true"
                onClick={(e) => {
                  e.stopPropagation();
                  if (effectiveMuted) {
                    setUserMuted(false);
                    setAutoMutedByPolicy(false);
                    if (volume === 0) setVolume(1);
                    shortMediaRef.current?.unlockAudio();
                  } else {
                    setUserMuted(true);
                    setAutoMutedByPolicy(false);
                  }
                }}
                className={`w-8.5 h-8.5 rounded-full flex items-center justify-center text-white border transition-all cursor-pointer shadow-lg active:scale-90 ${
                  effectiveMuted
                    ? 'bg-black/60 border-white/20 hover:bg-black/80'
                    : 'bg-black/60 border-blue-400/55 ring-2 ring-blue-400/25 hover:bg-black/80'
                }`}
                title={effectiveMuted ? 'Unmute Sound' : 'Mute Sound'}
                aria-label={effectiveMuted ? 'Unmute sound' : 'Mute sound'}
              >
                {effectiveMuted ? (
                  <VolumeX className="w-4 h-4 text-white/90 transition-transform duration-150 scale-100" />
                ) : (
                  <Volume2 className="w-4 h-4 text-blue-300 transition-transform duration-150 scale-105" />
                )}
              </button>

              {/* Horizontal Volume Slider on Hover for Desktop */}
              <div className="hidden md:group-hover/vol:flex absolute right-10 items-center bg-black/80 px-3 py-1.5 rounded-full border border-white/15 shadow-xl">
                <input 
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={effectiveMuted ? 0 : volume}
                  data-clips-mute-btn="true"
                  onChange={(e) => {
                    e.stopPropagation();
                    const val = parseFloat(e.target.value);
                    setVolume(val);
                    setUserMuted(val === 0);
                    setAutoMutedByPolicy(false);
                    if (val > 0) {
                      shortMediaRef.current?.unlockAudio();
                    }
                  }}
                  className="w-20 h-1.5 accent-blue-500 cursor-pointer"
                  title={`Volume: ${Math.round((effectiveMuted ? 0 : volume) * 100)}%`}
                />
              </div>
            </div>

            <button
              ref={optionsButtonRef}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setOptionsMenuOpen(!optionsMenuOpen);
              }}
              className="w-10 h-10 md:w-9 md:h-9 bg-black/55 backdrop-blur-md rounded-full flex items-center justify-center text-white border border-white/15 hover:bg-black/75 transition-colors cursor-pointer shadow-lg active:scale-95"
              title={isHindi ? 'क्लिप विकल्प' : 'Clip options'}
              aria-label={isHindi ? 'क्लिप विकल्प' : 'Clip options'}
              aria-haspopup="menu"
              aria-expanded={optionsMenuOpen}
            >
              <MoreVertical className="w-[18px] h-[18px] text-white" />
            </button>

            <MediaActionMenu
              isOpen={optionsMenuOpen}
              onClose={() => setOptionsMenuOpen(false)}
              anchorRef={optionsButtonRef}
              ariaLabel={isHindi ? 'क्लिप विकल्प' : 'Clip options'}
              cancelLabel={isHindi ? 'रद्द करें' : 'Cancel'}
              media={{
                title: activeShort.title,
                subtitle: activeShort.creatorDisplayName || `@${activeShort.creatorUsername}`,
                thumbnailUrl: activeShort.thumbnailUrl,
                isShort: true,
              }}
              items={[
                {
                  id: 'captions',
                  label: isCaptionsOn
                    ? (isHindi ? 'कैप्शन / सबटाइटल्स: चालू' : 'Captions / Subtitles: ON')
                    : (isHindi ? 'कैप्शन / सबटाइटल्स: बंद' : 'Captions / Subtitles: OFF'),
                  icon: <Subtitles className="w-4 h-4" />,
                  tone: isCaptionsOn ? 'positive' : 'default',
                  onClick: () => {
                    setOptionsMenuOpen(false);
                    toggleShortsCaptions();
                  },
                },
                {
                  id: 'description',
                  label: isHindi ? 'विवरण' : 'Description',
                  icon: <FileText className="w-4 h-4" />,
                  onClick: () => {
                    setOptionsMenuOpen(false);
                    setShowDescriptionModal(true);
                  },
                },
                {
                  id: 'download',
                  label: downloadProgress !== null
                    ? (isHindi ? 'डाउनलोड हो रहा है' : 'Downloading')
                    : isDownloaded
                    ? (isHindi ? 'ऑफ़लाइन डाउनलोड किया गया' : 'Downloaded Offline')
                    : (isHindi ? 'क्लिप डाउनलोड करें' : 'Download Clip'),
                  sublabel: downloadProgress !== null ? `${downloadProgress}%` : undefined,
                  icon: downloadProgress !== null
                    ? <Loader2 className="w-4 h-4 animate-spin" />
                    : isDownloaded
                    ? <CheckCircle2 className="w-4 h-4" />
                    : <ArrowDownToLine className="w-4 h-4" />,
                  tone: isDownloaded ? 'positive' : 'default',
                  disabled: downloadProgress !== null,
                  onClick: () => {
                    setOptionsMenuOpen(false);
                    handleDownloadShort();
                  },
                },
                ...(currentUser?.uid && (currentUser.uid === activeShort.creatorId || currentUser.uid === (activeShort as any).userId)
                  ? [{
                      id: 'save-device',
                      label: isHindi ? 'फ़ोन / पीसी में सहेजें' : 'Save to Phone / PC',
                      icon: <Save className="w-4 h-4" />,
                      onClick: () => {
                        setOptionsMenuOpen(false);
                        downloadService.exportToDevice(activeShort);
                        addToast(isHindi ? 'MP4 डिवाइस में सहेजा जा रहा है...' : 'Saving MP4 to device...', 'success');
                      },
                    } satisfies MediaActionMenuItem]
                  : []),
                {
                  id: 'playlist',
                  label: isHindi ? 'प्लेलिस्ट में सहेजें' : 'Save to Playlist',
                  icon: <Bookmark className="w-4 h-4" />,
                  onClick: () => {
                    setOptionsMenuOpen(false);
                    if (!currentUser) {
                      addToast(isHindi ? 'क्लिप सहेजने के लिए कृपया साइन इन करें' : 'Please sign in to save clips', 'info');
                      navigate('signin');
                      return;
                    }
                    setPlaylistModalOpen(true);
                  },
                },
                {
                  id: 'copy-link',
                  label: isHindi ? 'क्लिप लिंक कॉपी करें' : 'Copy Clip Link',
                  icon: <Copy className="w-4 h-4" />,
                  onClick: () => {
                    setOptionsMenuOpen(false);
                    handleShare();
                  },
                },
                ...(!scopedCreatorId
                  ? [{
                      id: 'not-interested',
                      label: isHindi ? 'रुचि नहीं है' : 'Not interested',
                      icon: <Ban className="w-4 h-4" />,
                      dividerBefore: true,
                      onClick: () => {
                        setOptionsMenuOpen(false);
                        const removedId = activeShort.videoId;
                        recommendationService.markNotInterested(activeShort, currentUser?.uid);
                        allShortsPoolRef.current = allShortsPoolRef.current.filter(s => s.videoId !== removedId);
                        const nextList = shorts.filter(s => s.videoId !== removedId);
                        shortsRef.current = nextList;
                        setShorts(nextList);
                        if (nextList.length > 0 && currentIndex >= nextList.length) {
                          setCurrentIndex(nextList.length - 1);
                        }
                        addToast(
                          isHindi ? 'यह क्लिप आपके फ़ीड से हटा दी गई है।' : 'Removed from your Clips feed.',
                          'info'
                        );
                        if (nextList.length - currentIndex <= 3 && !feedExhausted) {
                          void expandShortsQueue(false);
                        }
                      },
                    } satisfies MediaActionMenuItem]
                  : []),
                {
                  id: 'report',
                  label: isHindi ? 'क्लिप की रिपोर्ट करें' : 'Report Clip',
                  icon: <Flag className="w-4 h-4" />,
                  tone: 'danger',
                  dividerBefore: Boolean(scopedCreatorId),
                  onClick: () => {
                    setOptionsMenuOpen(false);
                    addToast(isHindi ? 'समीक्षा के लिए रिपोर्ट भेजी गई।' : 'Report submitted for review.', 'info');
                  },
                },
              ]}
            />
          </div>

          {feedExhausted && !scopedCreatorId && currentIndex >= Math.max(0, shorts.length - 1) && shorts.length > 1 && (
            <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleReplayFromStart();
                }}
                className="px-3.5 py-1.5 rounded-xl bg-black/65 hover:bg-black/85 backdrop-blur-md border border-white/20 text-white text-xs font-medium flex items-center gap-1.5 shadow-lg cursor-pointer whitespace-nowrap transition-colors active:scale-95"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isHindi ? 'सभी क्लिप्स देख लीं · फिर से देखें' : 'All caught up · Watch again'}</span>
              </button>
            </div>
          )}

          {/* TAP TO UNMUTE PROMPT (when browser autoplay policy forced muted playback) */}
          {autoMutedByPolicy && !userMuted && isPlaying && !isShortLocked && (
            <button
              type="button"
              data-clips-mute-btn="true"
              onClick={(e) => {
                e.stopPropagation();
                setUserMuted(false);
                setAutoMutedByPolicy(false);
                if (volume === 0) setVolume(1);
                shortMediaRef.current?.unlockAudio();
              }}
              className="absolute top-14 right-4 z-35 px-3 py-1.5 rounded-full bg-black/75 hover:bg-black/90 text-white text-[11px] font-bold border border-white/20 backdrop-blur-md shadow-lg flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
            >
              <VolumeX className="w-3.5 h-3.5 text-blue-400" />
              <span>{isHindi ? 'आवाज़ चालू करें' : 'Tap to unmute'}</span>
            </button>
          )}

          {/* PLAY/PAUSE OVERLAY ON VIDEO */}
          <div 
            onClick={() => {
              if (isShortLocked) return;
              if (!userMuted && autoMutedByPolicy) {
                setAutoMutedByPolicy(false);
                if (volume === 0) setVolume(1);
                shortMediaRef.current?.unlockAudio();
                if (isPlaying) return;
              }
              setIsPlaying(!isPlaying);
            }}
            className="absolute inset-0 z-20 cursor-pointer flex items-center justify-center"
          >
            {!isPlaying && !isShortLocked && (
              <div className="w-20 h-20 bg-black/55 rounded-full flex items-center justify-center text-white animate-zoom-in">
                <Play className="w-10 h-10 fill-current ml-1" />
              </div>
            )}
          </div>

          {/* Interaction Side Overlay */}
          <div className="absolute right-1.5 sm:right-2 bottom-[164px] w-12 sm:w-14 flex flex-col items-center gap-1.5 sm:gap-2 text-white z-30 md:hidden">
            {/* LIKE BUTTON */}
            <button 
              onClick={handleLikeToggle}
              className="group/btn w-full flex flex-col items-center gap-1 cursor-pointer"
            >
              <div className={`w-9 h-9 sm:w-10 sm:h-10 bg-black/55 rounded-full flex items-center justify-center border border-white/10 transition-transform hover:scale-110 active:scale-95 ${isLiked ? 'bg-rose-600/40 border-rose-500/60' : 'hover:bg-black/75'}`}>
                <Heart className={`w-5 h-5 transition-colors ${isLiked ? 'text-rose-500 fill-rose-500' : 'text-white'}`} />
              </div>
              <span className="text-[9px] sm:text-[10px] leading-none font-bold whitespace-nowrap drop-shadow-md">
                {likesCount > 0 ? likesCount : t('action_like', 'Like')}
              </span>
            </button>

            {/* COMMENTS BUTTON */}
            <button 
              onClick={handleToggleComments}
              className="group/btn w-full flex flex-col items-center gap-1 cursor-pointer"
            >
              <div className={`w-9 h-9 sm:w-10 sm:h-10 bg-black/55 rounded-full flex items-center justify-center border border-white/10 transition-transform hover:scale-110 active:scale-95 ${showComments ? 'bg-blue-600/40 border-blue-500/60' : 'hover:bg-black/75'}`}>
                <MessageSquare className="w-5 h-5 text-white" />
              </div>
              <span className="text-[9px] sm:text-[10px] leading-none font-bold whitespace-nowrap drop-shadow-md">
                {commentsCount > 0 ? commentsCount : (isHindi ? 'कमेंट' : 'Comment')}
              </span>
            </button>

            {/* SHARE BUTTON */}
            <button 
              onClick={handleShare}
              className="group/btn w-full flex flex-col items-center gap-1 cursor-pointer"
            >
              <div className="w-9 h-9 sm:w-10 sm:h-10 bg-black/55 hover:bg-black/75 rounded-full flex items-center justify-center border border-white/10 transition-transform hover:scale-110 active:scale-95">
                <Share2 className="w-5 h-5 text-white" />
              </div>
              <span className="text-[9px] sm:text-[10px] leading-none font-bold whitespace-nowrap drop-shadow-md">{t('action_share', 'Share')}</span>
            </button>

            {/* DOWNLOAD BUTTON */}
            <button 
              onClick={handleDownloadShort}
              disabled={downloadProgress !== null}
              className="group/btn w-full flex flex-col items-center gap-1 cursor-pointer"
              title={isDownloaded ? "Downloaded offline" : "Download clip"}
            >
              <div className={`w-9 h-9 sm:w-10 sm:h-10 bg-black/55 rounded-full flex items-center justify-center border border-white/10 transition-transform hover:scale-110 active:scale-95 ${
                isDownloaded ? 'bg-emerald-600/40 border-emerald-500/60' : 'hover:bg-black/75'
              }`}>
                {downloadProgress !== null ? (
                  <Loader2 className="w-5 h-5 text-blue-400 animate-spin" />
                ) : isDownloaded ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                ) : (
                  <ArrowDownToLine className="w-5 h-5 text-white" />
                )}
              </div>
              <span className="text-[9px] sm:text-[10px] leading-none font-bold whitespace-nowrap drop-shadow-md">
                {downloadProgress !== null ? `${downloadProgress}%` : isDownloaded ? (isHindi ? 'सहेजा गया' : 'Saved') : (isHindi ? 'डाउनलोड' : 'Download')}
              </span>
            </button>

            {/* SAVE TO PLAYLIST BUTTON */}
            <button 
              onClick={() => setPlaylistModalOpen(true)}
              className="group/btn w-full flex flex-col items-center gap-1 cursor-pointer"
              title={isHindi ? 'प्लेलिस्ट में सहेजें' : 'Save to Playlist'}
            >
              <div className={`w-9 h-9 sm:w-10 sm:h-10 bg-black/55 rounded-full flex items-center justify-center border border-white/10 transition-transform hover:scale-110 active:scale-95 ${
                isSaved ? 'bg-blue-600/40 border-blue-400/60' : 'hover:bg-black/75'
              }`}>
                <Bookmark className={`w-5 h-5 ${isSaved ? 'text-blue-400 fill-blue-400' : 'text-white'}`} />
              </div>
              <span className="text-[9px] sm:text-[10px] leading-none font-bold whitespace-nowrap drop-shadow-md">
                {isSaved ? (isHindi ? 'सहेजा गया' : 'Saved') : (isHindi ? 'सहेजें' : 'Save')}
              </span>
            </button>
          </div>

          {/* LIVE CAPTIONS / SUBTITLES OVERLAY FOR CLIPS */}
          {isCaptionsOn && !isShortLocked && (() => {
            const cue = (activeShort.captions || []).find(
              (c) => shortCurrentTime >= c.start && shortCurrentTime <= c.end
            );
            if (!cue) return null;
            return (
              <div className="absolute bottom-[154px] sm:bottom-[168px] inset-x-0 z-30 flex items-center justify-center pointer-events-none px-4 pr-16 md:pr-4">
                <div className="bg-black/85 text-white text-xs sm:text-sm font-semibold px-3 py-1.5 rounded-lg shadow-lg backdrop-blur-xs text-center max-w-xs border border-white/10">
                  {cue.text}
                </div>
              </div>
            );
          })()}

          {/* Details Overlay bottom */}
          <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black via-black/85 to-transparent p-4 sm:p-5 pb-4 sm:pb-5 md:pb-4 text-white flex flex-col gap-2 z-25 pointer-events-none">
            {/* Creator Row + Subscribe Button */}
            <div className="flex items-center justify-start gap-2.5 pr-16 md:pr-0 pointer-events-auto">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <UserAvatar 
                  uid={activeShort.creatorId}
                  fallbackPhotoURL={activeShort.creatorPhotoURL}
                  fallbackDisplayName={activeShort.creatorDisplayName}
                  size="md"
                  onClick={() => navigate('creator', activeShort.creatorUsername)}
                  className="rounded-full border-2 border-white/20 shadow-lg shrink-0 cursor-pointer"
                />
                <div className="min-w-0">
                  <h4 onClick={() => navigate('creator', activeShort.creatorUsername)} className="text-xs sm:text-sm font-black hover:underline cursor-pointer truncate drop-shadow-md flex items-center gap-1">
                    <span>{activeShort.creatorDisplayName}</span>
                    {(isUserVerified(creator) || isUserVerified(userService.getCachedUserProfile(activeShort.creatorId))) && (
                      <span className="inline-flex items-center justify-center bg-blue-600 dark:bg-blue-500 text-white text-[8px] w-3.5 h-3.5 rounded-full font-black shrink-0 shadow-md" title="Verified Creator">✓</span>
                    )}
                  </h4>
                  <p className="text-[11px] text-white/80 font-bold truncate drop-shadow-sm">@{activeShort.creatorUsername}</p>
                </div>
              </div>

              {/* Follow button */}
              {activeUid !== activeShort.creatorId && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={handleSubscribeToggle}
                    disabled={subscribing}
                    className={`px-4 py-1.5 rounded-full border text-xs font-black transition-all shadow-md active:scale-95 cursor-pointer shrink-0 ${
                      isSubscribed ? 'si-btn-following-overlay' : 'si-btn-follow'
                    }`}
                  >
                    {isSubscribed ? t('action_subscribed', 'Following') : t('action_subscribe', 'Follow')}
                  </button>
                  <FollowSnowman className="w-6 h-7 -mt-1" />
                </div>
              )}
            </div>

            <div className="pr-16 md:pr-0">
              <h3 className="text-xs sm:text-[13px] font-bold leading-relaxed line-clamp-2 drop-shadow-lg">
                {activeShort.title}
              </h3>

              {/* Sound / Music Track Banner & Rotating Vinyl Disk */}
              {(() => {
                const isSoundPlaying = isPlaying && !effectiveMuted && volume > 0 && !isShortLocked && !soundDetailsModalOpen;
                const soundLabel = activeShort.soundTitle
                  ? `${activeShort.soundTitle}${activeShort.soundArtist ? ` • ${activeShort.soundArtist}` : ''}`
                  : `Original Sound • ${activeShort.creatorDisplayName || activeShort.creatorUsername || 'Creator'}`;
                return (
                  <div className="flex items-center justify-between gap-3 pt-2 pointer-events-auto">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSoundDetailsModalOpen(true);
                      }}
                      className="flex items-center gap-2 bg-black/60 px-3 py-1.5 rounded-full border border-white/15 cursor-pointer hover:bg-black/80 transition-colors active:scale-95 w-fit max-w-[230px] shadow-lg"
                      title={soundLabel}
                    >
                      {isSoundPlaying ? (
                        <span className="inline-flex items-end gap-[2px] h-3 shrink-0" aria-hidden="true">
                          <span className="w-[2.5px] bg-blue-400 rounded-full si-sound-bar-1" />
                          <span className="w-[2.5px] bg-blue-300 rounded-full si-sound-bar-2" />
                          <span className="w-[2.5px] bg-blue-400 rounded-full si-sound-bar-3" />
                        </span>
                      ) : (
                        <Music className="w-3.5 h-3.5 text-white/75 shrink-0" />
                      )}
                      <span className="text-[10px] font-bold text-white/95 truncate">
                        {soundLabel}
                      </span>
                    </button>

                    {/* Rotating Vinyl Record Disk Icon */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSoundDetailsModalOpen(true);
                      }}
                      className="shrink-0 cursor-pointer active:scale-90 transition-transform"
                      title="View Sound Track Details"
                      aria-label="View Sound Track Details"
                    >
                      <div
                        style={{ animationPlayState: isSoundPlaying ? 'running' : 'paused' }}
                        className="relative w-9 h-9 rounded-full bg-slate-900 border-2 border-slate-700 shadow-2xl overflow-hidden flex items-center justify-center si-vinyl-spin"
                      >
                        <img
                          src={activeShort.soundCoverUrl || activeShort.creatorPhotoURL || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=100&q=80'}
                          alt="Sound Cover"
                          className="w-full h-full object-cover rounded-full"
                        />
                        <span className="absolute w-2.5 h-2.5 rounded-full bg-slate-950 border border-white/70 pointer-events-none" />
                      </div>
                    </button>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>

        {/* Desktop actions stay beside the player instead of covering the video. */}
        <div className="hidden md:flex self-end mb-5 flex-col items-center gap-2 text-slate-800 dark:text-slate-100 shrink-0">
          <button onClick={handleLikeToggle} className="flex w-16 flex-col items-center gap-1 rounded-xl p-2 hover:bg-slate-100 dark:hover:bg-slate-800" title="Like">
            <Heart className={`h-6 w-6 ${isLiked ? 'fill-rose-500 text-rose-500' : ''}`} />
            <span className="text-[10px] font-bold">{likesCount > 0 ? likesCount : t('action_like', 'Like')}</span>
          </button>
          <button onClick={handleToggleComments} className="flex w-16 flex-col items-center gap-1 rounded-xl p-2 hover:bg-slate-100 dark:hover:bg-slate-800" title="Comment">
            <MessageSquare className="h-6 w-6" />
            <span className="text-[10px] font-bold">{commentsCount > 0 ? commentsCount : (isHindi ? 'कमेंट' : 'Comment')}</span>
          </button>
          <button onClick={handleShare} className="flex w-16 flex-col items-center gap-1 rounded-xl p-2 hover:bg-slate-100 dark:hover:bg-slate-800" title={t('action_share', 'Share')}>
            <Share2 className="h-6 w-6" />
            <span className="text-[10px] font-bold">{t('action_share', 'Share')}</span>
          </button>
          <button onClick={() => setPlaylistModalOpen(true)} className="flex w-16 flex-col items-center gap-1 rounded-xl p-2 hover:bg-slate-100 dark:hover:bg-slate-800" title={isHindi ? 'सहेजें' : 'Save'}>
            <Bookmark className={`h-6 w-6 ${isSaved ? 'fill-blue-500 text-blue-500' : ''}`} />
            <span className="text-[10px] font-bold">{isSaved ? (isHindi ? 'सहेजा गया' : 'Saved') : (isHindi ? 'सहेजें' : 'Save')}</span>
          </button>
          <button onClick={handleDownloadShort} disabled={downloadProgress !== null} className="flex w-16 flex-col items-center gap-1 rounded-xl p-2 hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800" title={isHindi ? 'डाउनलोड' : 'Download'}>
            {downloadProgress !== null ? <Loader2 className="h-6 w-6 animate-spin" /> : <ArrowDownToLine className="h-6 w-6" />}
            <span className="text-[10px] font-bold">{downloadProgress !== null ? `${downloadProgress}%` : (isHindi ? 'डाउनलोड' : 'Download')}</span>
          </button>
        </div>

        {/* Sound Details Modal (Sound Landing Page) */}
        <SoundDetailsModal 
          soundId={activeShort.soundId || `orig_sound_${activeShort.videoId}`}
          fallbackShort={activeShort}
          isOpen={soundDetailsModalOpen}
          onClose={() => setSoundDetailsModalOpen(false)}
          onUseSound={(sound) => {
            navigate('studio', undefined, { upload: 'true', soundId: sound.soundId });
          }}
        />

        {/* Save to Playlist Modal */}
        <SaveToPlaylistModal
          video={activeShort}
          isOpen={playlistModalOpen}
          onClose={() => setPlaylistModalOpen(false)}
          onSavedChange={setIsSaved}
        />

        {/* Sound Library Modal */}
        <SoundLibraryModal 
          isOpen={soundModalOpen}
          onClose={() => setSoundModalOpen(false)}
          onSelectSound={(sound) => {
            addToast(`Selected "${sound.title}" sound track!`, 'success');
          }}
          selectedSoundId={activeShort.soundId}
        />

        {/* INSTAGRAM-STYLE DESCRIPTION SHEET */}
        {showDescriptionModal && (
          <div
            onClick={() => setShowDescriptionModal(false)}
            className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px] flex items-end md:items-center justify-center p-0 md:p-4 animate-in fade-in"
            role="dialog"
            aria-modal="true"
            aria-label={isHindi ? 'क्लिप विवरण' : 'Clip Description'}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full md:max-w-[420px] max-h-[78vh] bg-white dark:bg-[#16181f] text-slate-900 dark:text-white rounded-t-3xl md:rounded-3xl border border-slate-200 dark:border-white/10 shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom-10 duration-200 pb-safe"
            >
              {/* Drag Handle */}
              <div className="w-10 h-1 bg-slate-300 dark:bg-white/20 rounded-full mx-auto mt-2.5 md:hidden" />

              {/* Header */}
              <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/10 flex items-center justify-between">
                <h4 className="text-sm font-bold tracking-tight">
                  {isHindi ? 'विवरण' : 'Description'}
                </h4>
                <button
                  type="button"
                  onClick={() => setShowDescriptionModal(false)}
                  className="p-1.5 rounded-full text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
                  aria-label={isHindi ? 'बंद करें' : 'Close'}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Scrollable Content */}
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
                {/* Creator Identity */}
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setShowDescriptionModal(false);
                      navigate('creator', activeShort.creatorUsername);
                    }}
                    className="flex items-center gap-3 min-w-0 text-left cursor-pointer group"
                  >
                    <UserAvatar
                      uid={activeShort.creatorId}
                      fallbackPhotoURL={activeShort.creatorPhotoURL}
                      fallbackDisplayName={activeShort.creatorDisplayName}
                      size="md"
                      className="rounded-full shrink-0 border border-slate-200 dark:border-white/15"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate flex items-center gap-1 group-hover:underline">
                        <span>{activeShort.creatorDisplayName}</span>
                        {(isUserVerified(creator) || isUserVerified(userService.getCachedUserProfile(activeShort.creatorId))) && (
                          <span className="inline-flex items-center justify-center bg-blue-600 text-white text-[8px] w-3.5 h-3.5 rounded-full font-black shrink-0">✓</span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        @{activeShort.creatorUsername} · {formatTimeAgo(activeShort.createdAt)}
                      </p>
                    </div>
                  </button>
                </div>

                {/* Title */}
                {activeShort.title && (
                  <h3 className="text-[15px] font-bold text-slate-900 dark:text-white leading-snug break-words">
                    {activeShort.title}
                  </h3>
                )}

                {/* Engagement Metrics Row */}
                <div className={`grid ${likesCount > 0 ? 'grid-cols-3' : 'grid-cols-2'} gap-2 py-3 border-y border-slate-100 dark:border-white/10 text-center`}>
                  {likesCount > 0 && (
                    <div>
                      <p className="text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
                        {formatViews(likesCount)}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isHindi ? 'पसंद' : 'Likes'}
                      </p>
                    </div>
                  )}
                  <div>
                    <p className="text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
                      {formatViews(activeShort.viewsCount || 0)}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isHindi ? 'व्यूज़' : 'Views'}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
                      {new Date(activeShort.createdAt).toLocaleDateString(isHindi ? 'hi-IN' : 'en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isHindi ? 'पोस्ट तिथि' : 'Posted'}
                    </p>
                  </div>
                </div>

                {/* Caption / Description Body */}
                <div className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap break-words">
                  {activeShort.description && activeShort.description.trim().length > 0 ? (
                    <RichText text={activeShort.description} />
                  ) : (
                    <p className="text-xs text-slate-400 dark:text-slate-500 italic">
                      {isHindi ? 'इस क्लिप के लिए कोई विवरण नहीं जोड़ा गया है।' : 'No description provided for this clip.'}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* CLIPS OVERLAY COMMENTS DRAWER */}
        {showComments && (
          <div className="fixed inset-x-0 bottom-14 md:bottom-4 top-1/3 md:top-1/2 md:-translate-y-1/2 md:right-4 md:inset-x-auto md:w-[380px] md:h-[min(580px,calc(100dvh-2rem))] bg-white dark:bg-[#111827] rounded-t-3xl md:rounded-3xl border border-slate-200 dark:border-[#334155] shadow-2xl flex flex-col overflow-hidden z-50 animate-in slide-in-from-bottom-10 duration-250">
            {/* Top Drag Handle indicator for Mobile */}
            <div className="w-12 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 md:hidden" />
            {/* Comments Header */}
            <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-900/20">
              <div>
                {activeShort.commentsMode !== 'disabled' && (
                  <>
                    <h4 className="text-xs font-black uppercase tracking-widest text-slate-900 dark:text-white">
                      {isHindi ? 'टिप्पणियां' : 'Comments'}
                    </h4>
                    {commentsCount > 0 && (
                      <p className="text-[9px] font-bold text-slate-400 uppercase mt-0.5">
                        {commentsCount} {isHindi ? 'प्रतिक्रियाएं' : 'interactions'}
                      </p>
                    )}
                  </>
                )}
              </div>
              <button 
                onClick={() => setShowComments(false)}
                className="p-2 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-xl text-slate-500 hover:text-rose-600 cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {activeShort.commentsMode === 'disabled' ? (
              <p className="flex-1 px-5 py-8 text-center text-xs font-medium text-slate-500 dark:text-slate-400">
                {isHindi ? 'इस क्लिप के लिए टिप्पणियां बंद हैं।' : 'This comment section is disabled.'}
              </p>
            ) : (
              <>
            {/* Scrollable Comment List */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5 no-scrollbar">
              {loadingComments ? (
                <div className="space-y-5 py-2" aria-label={isHindi ? 'टिप्पणियां लोड हो रही हैं' : 'Loading comments'}>
                  {[0, 1, 2, 3].map((skelIdx) => (
                    <div key={skelIdx} className="flex gap-3.5 items-start animate-pulse">
                      <div className="w-10 h-10 rounded-2xl bg-slate-200 dark:bg-[#272727] shrink-0" />
                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="h-3 w-24 rounded-full bg-slate-200 dark:bg-[#2f2f2f]" />
                          <div className="h-2.5 w-12 rounded-full bg-slate-200/80 dark:bg-[#272727]" />
                        </div>
                        <div className={`h-3 rounded-full bg-slate-200 dark:bg-[#2f2f2f] ${skelIdx % 2 === 0 ? 'w-11/12' : 'w-4/5'}`} />
                        <div className={`h-3 rounded-full bg-slate-200/80 dark:bg-[#272727] ${skelIdx === 1 ? 'w-3/5' : 'w-2/3'}`} />
                        <div className="flex items-center gap-4 pt-1">
                          <div className="h-2.5 w-9 rounded-full bg-slate-200/80 dark:bg-[#272727]" />
                          <div className="h-2.5 w-8 rounded-full bg-slate-200/80 dark:bg-[#272727]" />
                          <div className="h-2.5 w-10 rounded-full bg-slate-200/80 dark:bg-[#272727]" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : comments.length === 0 ? (
                <div className="text-center py-20 px-6 space-y-3">
                  <MessageSquare className="w-12 h-12 text-slate-100 dark:text-slate-800 mx-auto" />
                  <p className="text-[11px] font-black text-slate-400 uppercase tracking-[0.2em]">
                    {!isOnline
                      ? (isHindi ? 'ऑफ़लाइन हैं' : 'Offline')
                      : (isHindi ? 'कोई टिप्पणी नहीं' : 'Silent Zone')}
                  </p>
                  <p className="text-[10px] text-slate-500 font-bold">
                    {!isOnline
                      ? (isHindi ? 'ऑफ़लाइन होने पर टिप्पणियां उपलब्ध नहीं हैं।' : 'Comments are unavailable offline.')
                      : (isHindi ? 'पहली टिप्पणी करने वाले बनें!' : 'Be the first to break the silence!')}
                  </p>
                </div>
              ) : (
                (() => {
                  const topLevelShortsComments = comments.filter(c => !c.parentCommentId);
                  const visibleShortsComments = topLevelShortsComments.slice(0, visibleCommentsCount);
                  const remainingShortsComments = topLevelShortsComments.length - visibleShortsComments.length;
                  return (
                    <>
                      {visibleShortsComments.map(c => (
                  <div key={c.commentId} className="space-y-4">
                    <div className="flex gap-4 items-start">
                      <UserAvatar 
                        uid={c.uid}
                        fallbackPhotoURL={c.photoURL}
                        fallbackDisplayName={c.displayName}
                        size="md"
                        className="rounded-2xl shrink-0 shadow-lg border border-white/10"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="font-black text-[11px] text-slate-900 dark:text-white truncate">@{c.username}</span>
                          <span className="text-[9px] text-slate-400 font-bold shrink-0">{formatTimeAgo(c.createdAt)}</span>
                        </div>
                        {c.status === 'pending' && isShortOwner && (
                          <span className="inline-block mb-1 rounded-full bg-amber-100 px-2 py-0.5 text-[9px] font-bold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                            {isHindi ? 'समीक्षा के लिए रोका गया' : 'Held for review'}
                          </span>
                        )}
                        <p className="text-slate-600 dark:text-slate-300 text-xs leading-relaxed font-medium break-words">
                          {renderCommentText(c.text)}
                        </p>
                        {/* Comment Action Row */}
                        <div className="flex items-center gap-2 mt-2.5 flex-wrap">
                          {isShortOwner && c.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => handleApproveComment(c.commentId)}
                              className="rounded-full bg-emerald-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-emerald-700"
                            >
                              {isHindi ? 'मंज़ूर करें' : 'Approve'}
                            </button>
                          )}
                          {/* Thumbs Up (Like) */}
                          <button
                            onClick={() => handleLikeComment(c)}
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-bold transition-all cursor-pointer active:scale-90 ${
                              likedCommentIds.has(c.commentId)
                                ? 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60'
                                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                            title={isHindi ? 'पसंद करें' : 'Like'}
                          >
                            <ThumbsUp className={`w-3.5 h-3.5 ${likedCommentIds.has(c.commentId) ? 'fill-current scale-110' : ''}`} />
                            {(c.likesCount || 0) > 0 && (
                              <span className="text-[10px] font-bold">
                                {formatViews(c.likesCount)}
                              </span>
                            )}
                          </button>

                          {/* Thumbs Down (Dislike) */}
                          <button
                            onClick={() => handleDislikeComment(c)}
                            className={`p-1.5 rounded-full text-xs transition-all cursor-pointer active:scale-90 ${
                              dislikedCommentIds.has(c.commentId)
                                ? 'text-slate-900 dark:text-white bg-slate-200 dark:bg-slate-700'
                                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                            title={isHindi ? 'नापसंद करें' : 'Dislike'}
                          >
                            <ThumbsDown className={`w-3.5 h-3.5 ${dislikedCommentIds.has(c.commentId) ? 'fill-current scale-110' : ''}`} />
                          </button>

                          {/* Creator Heart */}
                          {currentUser?.uid === activeShort.creatorId ? (
                            <button
                              onClick={() => handleHeartComment(c)}
                              className={`p-1.5 rounded-full transition-all cursor-pointer active:scale-90 ${
                                c.hasCreatorHeart
                                  ? 'text-rose-500 bg-rose-50 dark:bg-rose-950/40'
                                  : 'text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                              title={c.hasCreatorHeart ? "Remove heart" : "Heart this comment"}
                            >
                              <Heart className={`w-3.5 h-3.5 ${c.hasCreatorHeart ? 'fill-rose-500 text-rose-500' : ''}`} />
                            </button>
                          ) : c.hasCreatorHeart ? (
                            <div 
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/40 text-[9px] font-bold text-rose-500"
                              title={`Loved by ${activeShort.creatorDisplayName}`}
                            >
                              <UserAvatar
                                uid={activeShort.creatorId}
                                fallbackPhotoURL={activeShort.creatorPhotoURL}
                                fallbackDisplayName={activeShort.creatorDisplayName}
                                size="xs"
                                className="w-3.5 h-3.5 rounded-full"
                              />
                              <Heart className="w-2.5 h-2.5 fill-rose-500 text-rose-500" />
                            </div>
                          ) : null}

                          {/* Reply Button */}
                          <button 
                            onClick={() => setReplyingTo(c.commentId)}
                            className="px-2 py-0.5 text-[10px] font-extrabold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-colors cursor-pointer"
                          >
                            {isHindi ? 'जवाब दें' : 'Reply'}
                          </button>

                          {/* Delete if owner */}
                          {currentUser?.uid === c.uid && (
                            <button 
                              onClick={() => handleCommentDelete(c.commentId)}
                              className="px-2 py-0.5 text-[10px] font-bold text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                            >
                              {isHindi ? 'हटाएं' : 'Delete'}
                            </button>
                          )}
                        </div>

                        {/* Reply Input Form */}
                        {replyingTo === c.commentId && (
                          <div className="mt-4 flex gap-2">
                            <input
                              type="text"
                              autoFocus
                              placeholder={isHindi ? 'जवाब लिखें...' : 'Write a reply...'}
                              value={replyText}
                              onChange={(e) => setReplyText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey && replyText.trim()) {
                                  e.preventDefault();
                                  handlePostReply(c.commentId);
                                }
                              }}
                              className="flex-1 px-4 py-2 text-xs border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 rounded-xl font-bold focus:outline-none focus:ring-1 focus:ring-blue-500"
                            />
                            <button
                              type="button"
                              onClick={() => handlePostReply(c.commentId)}
                              disabled={!replyText.trim()}
                              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-[10px] font-black uppercase rounded-xl cursor-pointer transition-colors"
                            >
                              {isHindi ? 'भेजें' : 'Send'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReplyingTo(null);
                                setReplyText('');
                              }}
                              className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-700 dark:hover:text-white text-[10px] font-black uppercase rounded-xl cursor-pointer transition-colors"
                            >
                              ✕
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Nested Replies */}
                    <div className="ml-14 space-y-4">
                      {comments.filter(r => r.parentCommentId === c.commentId).map(r => (
                        <div key={r.commentId} className="flex gap-3 items-start group">
                          <UserAvatar 
                            uid={r.uid}
                            fallbackPhotoURL={r.photoURL}
                            fallbackDisplayName={r.displayName}
                            size="xs"
                            className="shrink-0 border border-slate-200 dark:border-slate-800"
                          />
                          <div className="flex-1 min-w-0 bg-slate-50/50 dark:bg-slate-900/30 p-3 rounded-2xl border border-slate-100 dark:border-slate-800">
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-[10px] font-black text-slate-900 dark:text-white truncate">@{r.username}</span>
                              <span className="text-[8px] text-slate-400 font-bold">{formatTimeAgo(r.createdAt)}</span>
                            </div>
                            {r.status === 'pending' && isShortOwner && (
                              <span className="inline-block mb-1 rounded-full bg-amber-100 px-2 py-0.5 text-[9px] font-bold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                                {isHindi ? 'समीक्षा के लिए रोका गया' : 'Held for review'}
                              </span>
                            )}
                            <p className="text-[11px] text-slate-600 dark:text-slate-400 font-medium break-words">{renderCommentText(r.text)}</p>
                            
                            <div className="flex items-center gap-2 mt-2">
                              {isShortOwner && r.status === 'pending' && (
                                <button
                                  type="button"
                                  onClick={() => handleApproveComment(r.commentId)}
                                  className="rounded-full bg-emerald-600 px-2 py-1 text-[9px] font-bold text-white hover:bg-emerald-700"
                                >
                                  {isHindi ? 'मंज़ूर करें' : 'Approve'}
                                </button>
                              )}
                              <button
                                onClick={() => handleLikeComment(r)}
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-xs font-bold transition-all cursor-pointer active:scale-90 ${
                                  likedCommentIds.has(r.commentId)
                                    ? 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60'
                                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                                }`}
                                title={isHindi ? 'पसंद करें' : 'Like'}
                              >
                                <ThumbsUp className={`w-3 h-3 ${likedCommentIds.has(r.commentId) ? 'fill-current' : ''}`} />
                                {(r.likesCount || 0) > 0 && (
                                  <span className="text-[9px] font-bold">{formatViews(r.likesCount)}</span>
                                )}
                              </button>

                              <button
                                onClick={() => handleDislikeComment(r)}
                                className={`p-1 rounded-full text-xs transition-all cursor-pointer active:scale-90 ${
                                  dislikedCommentIds.has(r.commentId)
                                    ? 'text-slate-900 dark:text-white bg-slate-200 dark:bg-slate-700'
                                    : 'text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                                }`}
                                title={isHindi ? 'नापसंद करें' : 'Dislike'}
                              >
                                <ThumbsDown className={`w-3 h-3 ${dislikedCommentIds.has(r.commentId) ? 'fill-current' : ''}`} />
                              </button>

                              {currentUser?.uid === activeShort.creatorId ? (
                                <button
                                  onClick={() => handleHeartComment(r)}
                                  className={`p-1 rounded-full transition-all cursor-pointer active:scale-90 ${
                                    r.hasCreatorHeart
                                      ? 'text-rose-500'
                                      : 'text-slate-400 hover:text-rose-500'
                                  }`}
                                  title={r.hasCreatorHeart ? "Remove heart" : "Heart reply"}
                                >
                                  <Heart className={`w-3 h-3 ${r.hasCreatorHeart ? 'fill-rose-500 text-rose-500' : ''}`} />
                                </button>
                              ) : r.hasCreatorHeart ? (
                                <div 
                                  className="inline-flex items-center gap-1 px-1 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/40 text-[8px] font-bold text-rose-500"
                                  title={`Loved by ${activeShort.creatorDisplayName}`}
                                >
                                  <Heart className="w-2 h-2 fill-rose-500 text-rose-500" />
                                </div>
                              ) : null}

                              {currentUser?.uid === r.uid && (
                                <button onClick={() => handleCommentDelete(r.commentId)} className="text-[9px] font-bold text-slate-400 hover:text-rose-600 transition-colors ml-auto cursor-pointer">{isHindi ? 'हटाएं' : 'Delete'}</button>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                      ))}
                      {remainingShortsComments > 0 && (
                        <div className="pt-2 flex justify-center">
                          <button
                            type="button"
                            onClick={() => setVisibleCommentsCount(prev => prev + 10)}
                            className="px-4 py-2 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-extrabold text-blue-600 dark:text-blue-400 border border-slate-200 dark:border-slate-700 transition-all cursor-pointer active:scale-95 flex items-center gap-1.5"
                          >
                            <ChevronDown className="w-3.5 h-3.5" />
                            <span>
                              {isHindi
                                ? `और कमेंट देखें (${remainingShortsComments} बाकी)`
                                : `Show more comments (${remainingShortsComments} remaining)`}
                            </span>
                          </button>
                        </div>
                      )}
                    </>
                  );
                })()
              )}
            </div>

            {/* Comment Input Form */}
            <form onSubmit={handlePostComment} className="p-5 border-t border-slate-100 dark:border-slate-800 flex gap-3 items-center bg-slate-50/50 dark:bg-[#0f0f0f]/40">
              <input
                type="text"
                placeholder={isHindi ? 'अपनी राय लिखें...' : 'Share your thoughts...'}
                value={newCommentText}
                onChange={(e) => setNewCommentText(e.target.value)}
                className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder-slate-400 text-xs rounded-2xl px-5 py-4 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 font-bold transition-all shadow-inner"
              />
              <button
                type="submit"
                disabled={submittingComment || !newCommentText.trim()}
                className="w-12 h-12 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded-2xl flex items-center justify-center cursor-pointer shadow-xl shadow-blue-600/20 transition-all active:scale-90 shrink-0"
              >
                <Send className="w-5 h-5" />
              </button>
            </form>
              </>
            )}
          </div>
        )}

      </div>
    </div>
  );
};
