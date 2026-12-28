import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { SkipForward } from 'lucide-react';
import { ADSTERRA_ADS_ENABLED } from '../../config/adsConfig';

// Adsterra 300x250 rich banner unit rendered inside the full-frame YouTube-style player ad stage
export const ADSTERRA_PLAYER_FULL_BANNER = {
  key: 'ccae10195e294c81346cb1778cc17697',
  scriptSrc: 'https://bicea.org/22/ccae10195e294c81346cb1778cc17697',
  width: 300,
  height: 250,
} as const;

export const DEFAULT_NATIVE_AD_DURATION_SECONDS = 10;
export const SKIP_AD_UNLOCK_SECONDS = 5;
const CREATIVE_LOAD_TIMEOUT_MS = 7000;

export type NativeAdRenderStatus = 'loading' | 'rendered' | 'unavailable';

export interface AdsterraNativePlayerOverlayProps {
  isVisible: boolean;
  durationSeconds?: number;
  liftAboveControls?: boolean;
  isHindi?: boolean;
  onRendered?: () => void;
  onDismiss: () => void;
  onUnavailable?: (reason: string) => void;
}

function formatAdCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

export const AdsterraNativePlayerOverlay: React.FC<AdsterraNativePlayerOverlayProps> = ({
  isVisible,
  durationSeconds = DEFAULT_NATIVE_AD_DURATION_SECONDS,
  isHindi = false,
  onRendered,
  onDismiss,
  onUnavailable,
}) => {
  const totalDuration = Math.max(
    SKIP_AD_UNLOCK_SECONDS,
    Math.round(durationSeconds || DEFAULT_NATIVE_AD_DURATION_SECONDS)
  );
  const instanceId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const onRenderedRef = useRef(onRendered);
  const onDismissRef = useRef(onDismiss);
  const onUnavailableRef = useRef(onUnavailable);
  onRenderedRef.current = onRendered;
  onDismissRef.current = onDismiss;
  onUnavailableRef.current = onUnavailable;

  const [adStatus, setAdStatus] = useState<NativeAdRenderStatus>('loading');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>(() => ({
    width: typeof window !== 'undefined' ? Math.min(window.innerWidth, 854) : 640,
    height: typeof window !== 'undefined' ? Math.round(Math.min(window.innerWidth, 854) * (9 / 16)) : 360,
  }));

  // Measure the full 16:9 video player container so the centered 300x250 ad scales big & clean on mobile and desktop
  useEffect(() => {
    const parent = rootRef.current?.parentElement;
    if (!parent) return;

    const measure = () => {
      const w = parent.clientWidth || 640;
      const h = parent.clientHeight || Math.round(w * (9 / 16));
      if (w > 0 && h > 0) {
        setStageSize({ width: w, height: h });
      }
    };
    measure();

    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(parent);
    return () => ro.disconnect();
  }, [isVisible]);

  // Leave generous breathing room for the bottom YouTube-style Sponsored / Skip bar & top edge
  const scale = useMemo(() => {
    const bottomReserve = stageSize.height < 260 ? 52 : 68;
    const topReserve = stageSize.height < 260 ? 10 : 18;
    const horizReserve = stageSize.width < 420 ? 24 : 48;

    const maxW = Math.max(120, stageSize.width - horizReserve);
    const maxH = Math.max(100, stageSize.height - bottomReserve - topReserve);

    const fitScale = Math.min(maxW / ADSTERRA_PLAYER_FULL_BANNER.width, maxH / ADSTERRA_PLAYER_FULL_BANNER.height);
    // Allow modest crisp upscaling on desktop/fullscreen without making the creative blurry
    return Math.max(0.45, Math.min(1.45, fitScale));
  }, [stageSize.width, stageSize.height]);

  const scaledWidth = Math.round(ADSTERRA_PLAYER_FULL_BANNER.width * scale);
  const scaledHeight = Math.round(ADSTERRA_PLAYER_FULL_BANNER.height * scale);

  const srcDoc = useMemo(() => {
    const safeKey = ADSTERRA_PLAYER_FULL_BANNER.key.replace(/[^a-zA-Z0-9_-]/g, '');
    const safeSrc = encodeURI(ADSTERRA_PLAYER_FULL_BANNER.scriptSrc);
    const safeId = JSON.stringify(instanceId);

    return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      html, body {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 100%;
        overflow: hidden;
        background: transparent;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      body > *:not(script):not(style) {
        margin: 0 auto !important;
        display: block;
      }
      iframe, img, ins, a {
        max-width: 100%;
        border: 0;
      }
    </style>
  </head>
  <body>
    <script>
      (function() {
        var adInstanceId = ${safeId};
        var settled = false;

        function notifyParent(status) {
          if (settled) return;
          settled = true;
          try {
            window.parent.postMessage({
              type: 'si-full-player-ad-status',
              id: adInstanceId,
              status: status
            }, '*');
          } catch (e) {}
        }

        function isVisibleCreative(el) {
          if (!el || el.nodeType !== 1) return false;
          var tag = (el.tagName || '').toUpperCase();
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'LINK' || tag === 'META') {
            return false;
          }
          var rect = el.getBoundingClientRect ? el.getBoundingClientRect() : { width: 0, height: 0 };
          var attrW = parseInt(el.getAttribute && el.getAttribute('width') || '0', 10) || 0;
          var attrH = parseInt(el.getAttribute && el.getAttribute('height') || '0', 10) || 0;
          var w = Math.max(rect.width || 0, el.offsetWidth || 0, attrW);
          var h = Math.max(rect.height || 0, el.offsetHeight || 0, attrH);

          // Ignore tiny 1x1 tracking pixels; require an actual ad creative footprint
          if (tag === 'IFRAME' || tag === 'INS' || tag === 'OBJECT' || tag === 'EMBED' || tag === 'CANVAS' || tag === 'VIDEO') {
            return w >= 50 && h >= 50;
          }
          if (tag === 'IMG') {
            if (el.complete) {
              return w >= 50 && h >= 50 && el.naturalWidth >= 50;
            }
            if (!el.__siWatched) {
              el.__siWatched = true;
              el.addEventListener('load', scanForCreative);
            }
            return false;
          }
          if (el.querySelector) {
            var nested = el.querySelector('iframe, img, ins, a, object, embed, canvas, video');
            if (nested && isVisibleCreative(nested)) return true;
          }
          return w >= 50 && h >= 50 && ((el.children && el.children.length > 0) || (el.textContent || '').trim().length > 0);
        }

        function scanForCreative() {
          if (settled || !document.body) return false;
          var nodes = document.body.children;
          for (var i = 0; i < nodes.length; i++) {
            if (isVisibleCreative(nodes[i])) {
              notifyParent('loaded');
              return true;
            }
          }
          return false;
        }

        window.__siAdScriptError = function() {
          notifyParent('empty');
        };

        window.__siAdScriptLoaded = function() {
          scanForCreative();
        };

        if (typeof MutationObserver !== 'undefined') {
          var observer = new MutationObserver(function() {
            if (scanForCreative()) {
              observer.disconnect();
            }
          });
          observer.observe(document.documentElement, { childList: true, subtree: true });
        }

        setTimeout(function() {
          if (!scanForCreative()) {
            notifyParent('empty');
          }
        }, 6000);
      })();
    </script>
    <script>
      atOptions = {
        'key' : '${safeKey}',
        'format' : 'iframe',
        'height' : ${ADSTERRA_PLAYER_FULL_BANNER.height},
        'width' : ${ADSTERRA_PLAYER_FULL_BANNER.width},
        'params' : {}
      };
    </script>
    <script
      data-cfasync="false"
      src="${safeSrc}"
      onload="window.__siAdScriptLoaded && window.__siAdScriptLoaded()"
      onerror="window.__siAdScriptError && window.__siAdScriptError()"
    ></script>
  </body>
</html>`;
  }, [instanceId]);

  useEffect(() => {
    if (!ADSTERRA_ADS_ENABLED) {
      setAdStatus('unavailable');
      return;
    }
    if (!isVisible) {
      setAdStatus('loading');
      setElapsedSeconds(0);
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setAdStatus('unavailable');
      onUnavailableRef.current?.('Offline: Adsterra player ad skipped.');
      return;
    }

    let settled = false;
    setAdStatus('loading');
    setElapsedSeconds(0);

    const handleMessage = (event: MessageEvent) => {
      if (settled) return;
      const data = event.data;
      if (!data || data.type !== 'si-full-player-ad-status' || data.id !== instanceId) return;
      settled = true;
      window.clearTimeout(fallbackTimer);
      if (data.status === 'loaded') {
        setAdStatus('rendered');
        onRenderedRef.current?.();
      } else {
        setAdStatus('unavailable');
        onUnavailableRef.current?.('Adsterra player ad did not return a creative.');
      }
    };

    window.addEventListener('message', handleMessage);

    const fallbackTimer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      setAdStatus('unavailable');
      onUnavailableRef.current?.('Adsterra player ad timed out.');
    }, CREATIVE_LOAD_TIMEOUT_MS);

    return () => {
      window.removeEventListener('message', handleMessage);
      window.clearTimeout(fallbackTimer);
    };
  }, [isVisible, instanceId]);

  // Countdown + auto-dismiss starts only once the real banner has rendered.
  // Updates once per second while the yellow progress bar animates smoothly on the GPU.
  useEffect(() => {
    if (!isVisible || adStatus !== 'rendered') return;

    let elapsed = 0;
    const interval = window.setInterval(() => {
      elapsed += 1;
      setElapsedSeconds(Math.min(totalDuration, elapsed));
      if (elapsed >= totalDuration) {
        window.clearInterval(interval);
        onDismissRef.current();
      }
    }, 1000);

    return () => {
      window.clearInterval(interval);
    };
  }, [isVisible, adStatus, totalDuration]);

  if (!ADSTERRA_ADS_ENABLED || !isVisible || adStatus === 'unavailable') {
    return null;
  }

  const isRendered = adStatus === 'rendered';
  const remainingTotal = Math.max(0, Math.ceil(totalDuration - elapsedSeconds));
  const remainingToSkip = Math.max(0, Math.ceil(SKIP_AD_UNLOCK_SECONDS - elapsedSeconds));
  const canSkip = remainingToSkip <= 0;

  return (
    <div
      ref={rootRef}
      data-testid="adsterra-native-overlay"
      data-ad-status={adStatus}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      aria-hidden={!isRendered}
      className={`absolute inset-0 z-[48] flex flex-col justify-between overflow-hidden transition-opacity duration-200 select-none ${
        isRendered
          ? 'opacity-100 pointer-events-auto bg-[#070b14]'
          : 'opacity-0 pointer-events-none bg-transparent'
      }`}
    >
      {/* Subtle ambient glow behind the centered full ad creative */}
      {isRendered && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 44%, rgba(37, 99, 235, 0.22) 0%, rgba(15, 23, 42, 0.55) 45%, rgba(7, 11, 20, 0.96) 100%)',
          }}
        />
      )}

      {/* Centered big Adsterra 300x250 creative scaled cleanly to fill the video player */}
      <div className="relative z-10 flex-1 min-h-0 w-full flex items-center justify-center px-3 pt-2 sm:pt-3">
        <div
          className={`overflow-hidden rounded-xl shadow-[0_12px_40px_rgba(0,0,0,0.65)] ${
            isRendered ? 'ring-1 ring-white/15 bg-black/20' : ''
          }`}
          style={{ width: scaledWidth, height: scaledHeight }}
        >
          <iframe
            title={isHindi ? 'विज्ञापन' : 'Sponsored advertisement'}
            srcDoc={srcDoc}
            width={ADSTERRA_PLAYER_FULL_BANNER.width}
            height={ADSTERRA_PLAYER_FULL_BANNER.height}
            scrolling="no"
            frameBorder={0}
            className="border-0 overflow-hidden block shrink-0"
            style={{
              width: ADSTERRA_PLAYER_FULL_BANNER.width,
              height: ADSTERRA_PLAYER_FULL_BANNER.height,
              transform: scale !== 1 ? `scale(${scale})` : undefined,
              transformOrigin: 'top left',
            }}
          />
        </div>
      </div>

      {/* YouTube-style bottom ad bar: Sponsored • countdown | Skip pill | Yellow progress bar */}
      <div className="relative z-20 w-full bg-gradient-to-t from-black via-black/85 to-transparent pt-3 sm:pt-5 shrink-0">
        <div className="px-3 sm:px-4 pb-2 sm:pb-3 flex items-center justify-between gap-3">
          {/* Left: Sponsored label + countdown */}
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[12px] sm:text-[13px] font-bold text-white tracking-tight leading-none shrink-0">
              {isHindi ? 'प्रायोजित' : 'Sponsored'}
            </span>
            <span aria-hidden="true" className="text-white/50 text-xs leading-none">•</span>
            <span className="text-[11px] sm:text-xs font-semibold text-white/85 tabular-nums leading-none shrink-0">
              {formatAdCountdown(remainingTotal)}
            </span>
          </div>

          {/* Right: YouTube-style rounded Skip pill */}
          <button
            type="button"
            disabled={!canSkip}
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              if (canSkip) onDismiss();
            }}
            className={`shrink-0 whitespace-nowrap h-8 sm:h-9 px-3.5 sm:px-4 rounded-full text-[12px] sm:text-[13px] font-bold flex items-center gap-1.5 border shadow-xl transition-all ${
              canSkip
                ? 'bg-black/90 hover:bg-neutral-900 text-white border-white/35 cursor-pointer active:scale-95'
                : 'bg-black/70 text-white/90 border-white/20 cursor-default'
            }`}
          >
            {canSkip ? (
              <>
                <span>{isHindi ? 'विज्ञापन छोड़ें' : 'Skip'}</span>
                <SkipForward className="w-3.5 h-3.5 fill-current" />
              </>
            ) : (
              <span className="tabular-nums">
                {isHindi ? `${remainingToSkip}s में छोड़ें` : `Skip in ${remainingToSkip}`}
              </span>
            )}
          </button>
        </div>

        {/* Flush full-width yellow YouTube ad progress bar */}
        <div className="w-full h-[3px] bg-white/25 overflow-hidden">
          {isRendered && (
            <div
              data-testid="adsterra-progress-bar"
              className="h-full w-full bg-amber-400 origin-left"
              style={{
                animation: `si-ad-progress ${totalDuration}s linear forwards`,
                willChange: 'transform',
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
};
