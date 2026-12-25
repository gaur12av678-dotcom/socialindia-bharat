import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Play, Volume2, VolumeX } from 'lucide-react';
import { useTranslation } from '../../i18n';
import {
  claimMediaPlaybackSession,
  getOptimizedVideoStreamUrl,
  markCloudinaryTransformFailed,
  parseVideoUrl,
  releaseMediaPlaybackSession,
  STOP_ALL_MEDIA_EVENT,
  StopAllMediaDetail,
  shouldPauseMediaInBackground,
} from '../../utils/videoUtils';

interface CommunityVideoPlayerProps {
  src: string;
  poster?: string;
  isClip?: boolean;
}

type ExplorePlayerController = {
  getElement: () => HTMLDivElement | null;
  getRatio: () => number;
  isUserPaused: () => boolean;
  isPlaying: () => boolean;
  startFromCoordinator: () => void;
  pauseFromCoordinator: () => void;
};

const explorePlayers = new Map<symbol, ExplorePlayerController>();
let activeExplorePlayerId: symbol | null = null;
let globalExploreMuted = false;
const EXPLORE_MUTE_SYNC_EVENT = 'socialindia:explore-mute-sync';

const broadcastExploreMute = (muted: boolean) => {
  globalExploreMuted = muted;
  window.dispatchEvent(
    new CustomEvent<boolean>(EXPLORE_MUTE_SYNC_EVENT, { detail: muted })
  );
};

const pauseAllExplorePlayersExcept = (keepId: symbol | null) => {
  explorePlayers.forEach((ctrl, id) => {
    if (id !== keepId) {
      ctrl.pauseFromCoordinator();
    }
  });
  activeExplorePlayerId = keepId;
};

const evaluateBestExplorePlayer = () => {
  if (shouldPauseMediaInBackground()) {
    pauseAllExplorePlayersExcept(null);
    return;
  }

  const viewportCenter = typeof window !== 'undefined' ? window.innerHeight * 0.48 : 400;
  let bestId: symbol | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;

  explorePlayers.forEach((ctrl, id) => {
    const ratio = ctrl.getRatio();
    const el = ctrl.getElement();
    if (!el || ratio < 0.55 || ctrl.isUserPaused()) {
      return;
    }

    const rect = el.getBoundingClientRect();
    const center = rect.top + rect.height / 2;
    const distancePenalty = Math.abs(center - viewportCenter) / Math.max(viewportCenter, 1);
    const activeBonus = id === activeExplorePlayerId ? 0.12 : 0;
    const score = ratio - distancePenalty * 0.45 + activeBonus;

    if (score > bestScore) {
      bestScore = score;
      bestId = id;
    }
  });

  if (!bestId) {
    if (activeExplorePlayerId) {
      const current = explorePlayers.get(activeExplorePlayerId);
      if (current && current.getRatio() < 0.2) {
        current.pauseFromCoordinator();
        activeExplorePlayerId = null;
      }
    }
    return;
  }

  pauseAllExplorePlayersExcept(bestId);
  const winner = explorePlayers.get(bestId);
  if (winner && !winner.isPlaying()) {
    winner.startFromCoordinator();
  }
};

export const CommunityVideoPlayer: React.FC<CommunityVideoPlayerProps> = ({
  src,
  poster,
  isClip = false
}) => {
  const { isHindi } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const youtubeHostRef = useRef<HTMLDivElement>(null);
  const driveIframeRef = useRef<HTMLIFrameElement>(null);
  const playerRef = useRef<HTMLDivElement>(null);
  const visibilityRatioRef = useRef(0);
  const userPausedRef = useRef(false);
  const autoplayFallbackMutedRef = useRef(false);
  const stoppedGloballyRef = useRef(false);
  const isMountedRef = useRef(true);
  const playerIdRef = useRef(Symbol('community-video-player'));
  const playbackOwnerRef = useRef(Symbol('community-global-media-owner'));

  const parts = useMemo(() => {
    const split = (src || '')
      .split('||')
      .map((s) => s.trim())
      .filter(Boolean);
    return split.length > 0 ? split : [src];
  }, [src]);

  const [partIndex, setPartIndex] = useState(0);
  const activeRawSrc = parts[partIndex] || parts[0] || '';
  const parsedMedia = useMemo(() => parseVideoUrl(activeRawSrc), [activeRawSrc]);

  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState<boolean>(() => globalExploreMuted);
  const [progressPercent, setProgressPercent] = useState(0);
  const [hasError, setHasError] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [forceRaw, setForceRaw] = useState(false);
  const [isPortraitMedia, setIsPortraitMedia] = useState(isClip);

  const mediaTypeRef = useRef(parsedMedia.type);
  mediaTypeRef.current = parsedMedia.type;

  const playingRef = useRef(playing);
  playingRef.current = playing;

  const effectiveSrc =
    parsedMedia.type === 'direct'
      ? forceRaw
        ? activeRawSrc
        : getOptimizedVideoStreamUrl(activeRawSrc, { isShort: isClip })
      : parsedMedia.embedUrl;

  const applyVideoAudioState = (video: HTMLVideoElement | null, shouldMute: boolean) => {
    if (!video) return;
    video.muted = shouldMute;
    video.defaultMuted = shouldMute;
    video.volume = shouldMute ? 0 : 1;
  };

  const sendYouTubeCommand = (
    func: 'playVideo' | 'pauseVideo' | 'mute' | 'unMute' | 'setVolume',
    args: Array<string | number> = []
  ) => {
    try {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func, args }),
        '*'
      );
    } catch {
      // Ignore cross-origin postMessage errors before iframe mounts
    }
  };

  const pausePlayback = () => {
    autoplayFallbackMutedRef.current = false;
    releaseMediaPlaybackSession(playbackOwnerRef.current);
    if (mediaTypeRef.current === 'youtube') {
      sendYouTubeCommand('pauseVideo');
      setPlaying(false);
      return;
    }
    const video = videoRef.current;
    if (video && !video.paused) {
      video.pause();
    }
    setPlaying(false);
  };

  const startPlayback = async () => {
    if (!isMountedRef.current || shouldPauseMediaInBackground()) return;
    stoppedGloballyRef.current = false;
    claimMediaPlaybackSession(playbackOwnerRef.current, {
      video: videoRef.current,
      ytHost: youtubeHostRef.current,
      driveIframe: driveIframeRef.current,
      extraElements: [],
    });

    if (mediaTypeRef.current === 'youtube') {
      if (globalExploreMuted) {
        sendYouTubeCommand('mute');
      } else {
        sendYouTubeCommand('unMute');
        sendYouTubeCommand('setVolume', [100]);
      }
      sendYouTubeCommand('playVideo');
      if (isMountedRef.current) {
        setMuted(globalExploreMuted);
        setPlaying(true);
      }
      return;
    }

    const video = videoRef.current;
    if (!video || !isMountedRef.current) return;

    autoplayFallbackMutedRef.current = false;
    applyVideoAudioState(video, globalExploreMuted);
    setMuted(globalExploreMuted);

    try {
      await video.play();
      if (!isMountedRef.current || stoppedGloballyRef.current || (activeExplorePlayerId !== playerIdRef.current && explorePlayers.has(playerIdRef.current) && activeExplorePlayerId !== null)) {
        video.pause();
        return;
      }
      if (!globalExploreMuted && !autoplayFallbackMutedRef.current) {
        applyVideoAudioState(video, false);
      }
      setPlaying(true);
    } catch (error) {
      if (!isMountedRef.current || stoppedGloballyRef.current) return;
      const errName = error instanceof DOMException ? error.name : '';
      if (!globalExploreMuted && errName === 'NotAllowedError') {
        try {
          autoplayFallbackMutedRef.current = true;
          applyVideoAudioState(video, true);
          setMuted(true);
          await video.play();
          if (!isMountedRef.current || stoppedGloballyRef.current) {
            video.pause();
            applyVideoAudioState(video, true);
            return;
          }
          setPlaying(true);
        } catch {
          autoplayFallbackMutedRef.current = false;
          if (isMountedRef.current) setPlaying(false);
        }
      } else {
        setPlaying(false);
      }
    }
  };

  const startPlaybackRef = useRef(startPlayback);
  startPlaybackRef.current = startPlayback;

  const pausePlaybackRef = useRef(pausePlayback);
  pausePlaybackRef.current = pausePlayback;

  useEffect(() => {
    const handleMuteSync = (event: Event) => {
      const nextMuted = (event as CustomEvent<boolean>).detail;
      autoplayFallbackMutedRef.current = false;
      setMuted(nextMuted);
      if (mediaTypeRef.current === 'youtube') {
        if (nextMuted) {
          sendYouTubeCommand('mute');
        } else {
          sendYouTubeCommand('unMute');
          sendYouTubeCommand('setVolume', [100]);
        }
      } else if (videoRef.current) {
        applyVideoAudioState(videoRef.current, nextMuted);
      }
    };

    window.addEventListener(EXPLORE_MUTE_SYNC_EVENT, handleMuteSync);
    return () => window.removeEventListener(EXPLORE_MUTE_SYNC_EVENT, handleMuteSync);
  }, []);

  // If browser policy forced silent autoplay before any user tap, unlock sound on first interaction
  useEffect(() => {
    const unlockSoundOnGesture = (event: Event) => {
      if (
        event.target instanceof Element &&
        event.target.closest('[data-explore-mute-btn="true"]')
      ) {
        return;
      }
      if (
        autoplayFallbackMutedRef.current &&
        !globalExploreMuted &&
        activeExplorePlayerId === playerIdRef.current
      ) {
        autoplayFallbackMutedRef.current = false;
        setMuted(false);
        if (mediaTypeRef.current === 'youtube') {
          sendYouTubeCommand('unMute');
          sendYouTubeCommand('setVolume', [100]);
        } else if (videoRef.current) {
          applyVideoAudioState(videoRef.current, false);
        }
      }
    };

    window.addEventListener('pointerdown', unlockSoundOnGesture, { passive: true });
    window.addEventListener('keydown', unlockSoundOnGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockSoundOnGesture);
      window.removeEventListener('keydown', unlockSoundOnGesture);
    };
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    userPausedRef.current = false;
    setPartIndex(0);
    setPlaying(false);
    setProgressPercent(0);
    setHasError(false);
    setIsBuffering(false);
    setForceRaw(false);
    setIsPortraitMedia(isClip);
    if (video) {
      video.pause();
      video.currentTime = 0;
      video.load();
    }
    return () => {
      if (video) {
        try {
          video.pause();
          video.muted = true;
          video.removeAttribute('src');
          video.load();
        } catch {
          // Ignore cleanup errors
        }
      }
    };
  }, [src, isClip]);

  useEffect(() => {
    isMountedRef.current = true;
    const containerEl = playerRef.current;
    const stopAll = (unload = false) => {
      stoppedGloballyRef.current = true;
      userPausedRef.current = true;
      pausePlaybackRef.current();
      if (activeExplorePlayerId === playerIdRef.current) {
        activeExplorePlayerId = null;
      }
      const ytIframe = iframeRef.current;
      if (ytIframe) {
        try {
          ytIframe.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: 'mute', args: [] }), '*');
          ytIframe.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }), '*');
          ytIframe.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: 'stopVideo', args: [] }), '*');
          if (unload) {
            ytIframe.src = 'about:blank';
          }
        } catch {}
      }
      if (driveIframeRef.current && unload) {
        try {
          driveIframeRef.current.src = 'about:blank';
        } catch {}
      }
    };

    const onStopEvent = (e: Event) => {
      const unload = (e as CustomEvent<StopAllMediaDetail>).detail?.unload !== false;
      stopAll(unload);
    };
    const onPageHide = () => stopAll(true);

    window.addEventListener(STOP_ALL_MEDIA_EVENT, onStopEvent);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      isMountedRef.current = false;
      window.removeEventListener(STOP_ALL_MEDIA_EVENT, onStopEvent);
      window.removeEventListener('pagehide', onPageHide);
      stopAll(true);
      if (containerEl) {
        containerEl.querySelectorAll('video').forEach((v) => {
          try {
            v.pause();
            v.muted = true;
            v.removeAttribute('src');
            v.load();
          } catch {}
        });
        containerEl.querySelectorAll('iframe').forEach((f) => {
          try {
            f.src = 'about:blank';
          } catch {}
        });
      }
    };
  }, []);

  useEffect(() => {
    const playerId = playerIdRef.current;
    if (parsedMedia.type === 'drive' || parsedMedia.type === 'unsupported') {
      return;
    }

    explorePlayers.set(playerId, {
      getElement: () => playerRef.current,
      getRatio: () => visibilityRatioRef.current,
      isUserPaused: () => userPausedRef.current,
      isPlaying: () =>
        mediaTypeRef.current === 'youtube'
          ? playingRef.current
          : Boolean(videoRef.current && !videoRef.current.paused),
      startFromCoordinator: () => {
        void startPlaybackRef.current();
      },
      pauseFromCoordinator: () => {
        pausePlaybackRef.current();
      }
    });

    const handleVisibilityChange = () => {
      if (shouldPauseMediaInBackground()) {
        pauseAllExplorePlayersExcept(null);
      } else if (document.visibilityState === 'visible') {
        evaluateBestExplorePlayer();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      pausePlaybackRef.current();
      explorePlayers.delete(playerId);
      if (activeExplorePlayerId === playerId) {
        activeExplorePlayerId = null;
      }
    };
  }, [parsedMedia.type]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || typeof IntersectionObserver === 'undefined') return;
    if (parsedMedia.type === 'drive' || parsedMedia.type === 'unsupported') return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        visibilityRatioRef.current = entry.isIntersecting ? entry.intersectionRatio : 0;

        if (visibilityRatioRef.current < 0.15) {
          userPausedRef.current = false;
          pausePlaybackRef.current();
          if (activeExplorePlayerId === playerIdRef.current) {
            activeExplorePlayerId = null;
          }
        }

        evaluateBestExplorePlayer();
      },
      { threshold: [0, 0.15, 0.35, 0.55, 0.75, 0.9] }
    );

    observer.observe(player);
    return () => observer.disconnect();
  }, [effectiveSrc, parsedMedia.type]);

  const togglePlayback = () => {
    const currentlyPlaying =
      mediaTypeRef.current === 'youtube'
        ? playingRef.current
        : Boolean(videoRef.current && !videoRef.current.paused);

    if (currentlyPlaying) {
      userPausedRef.current = true;
      pausePlayback();
      if (activeExplorePlayerId === playerIdRef.current) {
        activeExplorePlayerId = null;
      }
      return;
    }

    userPausedRef.current = false;
    pauseAllExplorePlayersExcept(playerIdRef.current);
    void startPlayback();
  };

  const toggleMute = (e: React.MouseEvent | React.PointerEvent) => {
    e.stopPropagation();
    if (e.type === 'pointerdown') return;
    const nextMuted = !muted;
    autoplayFallbackMutedRef.current = false;
    setMuted(nextMuted);
    if (mediaTypeRef.current === 'youtube') {
      if (nextMuted) {
        sendYouTubeCommand('mute');
      } else {
        sendYouTubeCommand('unMute');
        sendYouTubeCommand('setVolume', [100]);
      }
    } else if (videoRef.current) {
      applyVideoAudioState(videoRef.current, nextMuted);
    }
    broadcastExploreMute(nextMuted);
  };

  const youtubeFeedEmbedUrl = useMemo(() => {
    if (parsedMedia.type !== 'youtube' || !parsedMedia.youtubeId) return '';
    const id = parsedMedia.youtubeId;
    const initialMuteParam = globalExploreMuted ? 1 : 0;
    return `https://www.youtube.com/embed/${id}?autoplay=0&mute=${initialMuteParam}&controls=0&modestbranding=1&rel=0&iv_load_policy=3&disablekb=1&fs=0&playsinline=1&loop=1&playlist=${id}&enablejsapi=1`;
  }, [parsedMedia.type, parsedMedia.youtubeId]);

  return (
    <div
      ref={playerRef}
      data-si-video-player="true"
      onClick={parsedMedia.type === 'drive' ? undefined : togglePlayback}
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      className="relative mb-3 w-full overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-black select-none [-webkit-touch-callout:none] cursor-pointer"
    >
      {parsedMedia.type === 'youtube' && youtubeFeedEmbedUrl ? (
        <div
          ref={youtubeHostRef}
          className={`relative w-full ${isClip ? 'aspect-[9/16] max-h-[min(78vh,680px)] mx-auto' : 'aspect-video'}`}
        >
          <iframe
            ref={iframeRef}
            src={youtubeFeedEmbedUrl}
            title={isHindi ? 'एक्सप्लोर वीडियो' : 'Explore video'}
            allow="autoplay; encrypted-media; picture-in-picture"
            onLoad={() => {
              if (!isMountedRef.current || stoppedGloballyRef.current || shouldPauseMediaInBackground()) return;
              if (globalExploreMuted) {
                sendYouTubeCommand('mute');
              } else {
                sendYouTubeCommand('unMute');
                sendYouTubeCommand('setVolume', [100]);
              }
              if (
                visibilityRatioRef.current >= 0.55 &&
                !userPausedRef.current &&
                (activeExplorePlayerId === null || activeExplorePlayerId === playerIdRef.current)
              ) {
                claimMediaPlaybackSession(playbackOwnerRef.current, {
                  ytHost: youtubeHostRef.current,
                });
                pauseAllExplorePlayersExcept(playerIdRef.current);
                if (!globalExploreMuted) {
                  sendYouTubeCommand('unMute');
                  sendYouTubeCommand('setVolume', [100]);
                }
                sendYouTubeCommand('playVideo');
                setPlaying(true);
              }
            }}
            className="h-full w-full pointer-events-none"
          />
          {/* Transparent Instagram-style tap shield so native YouTube UI stays hidden */}
          <div
            className="absolute inset-0 z-10"
            onContextMenu={(e) => e.preventDefault()}
            onDragStart={(e) => e.preventDefault()}
          />
        </div>
      ) : parsedMedia.type === 'drive' && parsedMedia.embedUrl ? (
        <div className={`relative w-full ${isClip ? 'aspect-[9/16] max-h-[min(78vh,680px)] mx-auto' : 'aspect-video'}`}>
          <iframe
            ref={driveIframeRef}
            src={parsedMedia.embedUrl}
            title={isHindi ? 'एक्सप्लोर वीडियो' : 'Explore video'}
            allow="autoplay; encrypted-media; picture-in-picture"
            className="h-full w-full"
          />
        </div>
      ) : (
        <video
          key={`${src}-${partIndex}`}
          ref={videoRef}
          src={effectiveSrc}
          poster={poster}
          playsInline
          loop={parts.length === 1}
          preload="metadata"
          muted={muted}
          controlsList="nodownload noplaybackrate noremoteplayback"
          disablePictureInPicture
          disableRemotePlayback
          draggable={false}
          onContextMenu={(e) => e.preventDefault()}
          onDragStart={(e) => e.preventDefault()}
          onWaiting={() => setIsBuffering(true)}
          onCanPlay={() => setIsBuffering(false)}
          onLoadedData={() => setIsBuffering(false)}
          onPlaying={(event) => {
            setIsBuffering(false);
            if (!globalExploreMuted && !autoplayFallbackMutedRef.current) {
              applyVideoAudioState(event.currentTarget, false);
            }
          }}
          onPlay={(event) => {
            setPlaying(true);
            if (!globalExploreMuted && !autoplayFallbackMutedRef.current) {
              applyVideoAudioState(event.currentTarget, false);
            }
            pauseAllExplorePlayersExcept(playerIdRef.current);
          }}
          onPause={() => {
            setPlaying(false);
            setIsBuffering(false);
          }}
          onLoadedMetadata={(event) => {
            const vid = event.currentTarget;
            if (vid.videoWidth && vid.videoHeight) {
              setIsPortraitMedia(vid.videoHeight >= vid.videoWidth);
            }
          }}
          onTimeUpdate={(event) => {
            const vid = event.currentTarget;
            if (vid.readyState >= 2) setIsBuffering(false);
            if (vid.duration && Number.isFinite(vid.duration)) {
              const partWeight = 1 / parts.length;
              const pct = ((partIndex + vid.currentTime / vid.duration) * partWeight) * 100;
              setProgressPercent(Math.min(100, Math.max(0, pct)));
            }
          }}
          onEnded={() => {
            if (parts.length > 1) {
              const nextPart = (partIndex + 1) % parts.length;
              setPartIndex(nextPart);
              setTimeout(() => {
                if (!userPausedRef.current) {
                  void startPlaybackRef.current();
                }
              }, 50);
            }
          }}
          onError={() => {
            setIsBuffering(false);
            if (!forceRaw && effectiveSrc !== activeRawSrc) {
              markCloudinaryTransformFailed(effectiveSrc);
              setForceRaw(true);
              return;
            }
            setHasError(true);
          }}
          className={`pointer-events-none select-none block mx-auto w-full h-auto max-h-[min(78vh,680px)] object-contain ${
            isPortraitMedia ? 'bg-black' : 'bg-black'
          }`}
        />
      )}

      {hasError ? (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/80 px-5 text-center text-sm text-rose-200">
          {isHindi ? 'यह वीडियो नहीं चलाया जा सका।' : 'This video could not be played.'}
        </div>
      ) : parsedMedia.type !== 'drive' ? (
        <>
          {parsedMedia.type === 'direct' && (
            <div
              className="absolute inset-0 z-10"
              onContextMenu={(e) => e.preventDefault()}
              onDragStart={(e) => e.preventDefault()}
            />
          )}
          {isBuffering && playing && (
            <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/20">
              <Loader2 className="h-8 w-8 animate-spin text-white" />
            </div>
          )}

          {/* Crisp centered Play indicator only when paused (Instagram style) */}
          {!playing && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                togglePlayback();
              }}
              className="absolute inset-0 z-20 m-auto flex h-14 w-14 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm transition-transform hover:scale-105 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white cursor-pointer"
              aria-label={isHindi ? 'वीडियो चलाएं' : 'Play video'}
            >
              <Play className="ml-1 h-6 w-6 fill-current" />
            </button>
          )}

          {/* Instagram-style floating Mute/Unmute button */}
          <button
            type="button"
            data-explore-mute-btn="true"
            onPointerDown={toggleMute}
            onClick={toggleMute}
            className="absolute bottom-3 right-3 z-20 flex h-10 w-10 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-transform hover:bg-black/80 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white cursor-pointer"
            aria-label={
              muted
                ? isHindi
                  ? 'आवाज़ चालू करें'
                  : 'Unmute video'
                : isHindi
                  ? 'आवाज़ बंद करें'
                  : 'Mute video'
            }
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          {/* Subtle hairline feed progress indicator along the bottom edge */}
          {parsedMedia.type === 'direct' && (
            <progress
              value={progressPercent}
              max={100}
              aria-label={isHindi ? 'वीडियो प्रगति' : 'Video progress'}
              className="pointer-events-none absolute inset-x-0 bottom-0 z-20 block h-[3px] w-full appearance-none bg-white/20 [&::-webkit-progress-bar]:bg-white/20 [&::-webkit-progress-value]:bg-white/95 [&::-moz-progress-bar]:bg-white/95"
            />
          )}
        </>
      ) : null}
    </div>
  );
};
