import React, { useEffect, useRef, useState } from 'react';
import { X, SkipForward } from 'lucide-react';
import { PUBLIC_ADS_DISABLED } from '../../config/adsConfig';

export const ADSTERRA_NATIVE_SCRIPT_SRC = 'https://bicea.org/21/54ca87428faf977517e752914b3108df';
export const ADSTERRA_NATIVE_CONTAINER_ID = 'container-54ca87428faf977517e752914b3108df';
export const DEFAULT_NATIVE_AD_DURATION_SECONDS = 5;
export const SKIP_AD_UNLOCK_SECONDS = 5;
const CREATIVE_LOAD_TIMEOUT_MS = 9000;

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

function isElementRenderableCreative(el: Element): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName.toUpperCase();
  if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'LINK' || tag === 'META') {
    return false;
  }

  // Support Shadow DOM encapsulation if Adsterra uses a shadowRoot
  if (el.shadowRoot && el.shadowRoot.children.length > 0) {
    return true;
  }

  const rect = el.getBoundingClientRect();
  const textLen = (el.textContent || '').trim().length;
  const mediaEl = el.matches('img, iframe, a, ins, canvas, video')
    ? el
    : el.querySelector('img, iframe, a, ins, canvas, video');

  if (mediaEl instanceof HTMLImageElement) {
    if (mediaEl.complete && mediaEl.naturalWidth >= 24 && mediaEl.naturalHeight >= 24) {
      return true;
    }
    if ((rect.width >= 24 && rect.height >= 24) || textLen > 2) {
      return true;
    }
    return false;
  }

  if (mediaEl) {
    const mRect = mediaEl.getBoundingClientRect();
    if ((mRect.width >= 24 && mRect.height >= 24) || (rect.width >= 24 && rect.height >= 24) || textLen > 2) {
      return true;
    }
  }

  try {
    const bg = window.getComputedStyle(el).backgroundImage;
    if (bg && bg !== 'none' && rect.width >= 32 && rect.height >= 24) {
      return true;
    }
  } catch {
    // Ignore computed style errors in non-standard environments
  }

  if (rect.width >= 40 && rect.height >= 24 && (textLen > 2 || el.children.length > 0)) {
    return true;
  }

  // Fallback for JS environments without full layout metrics (e.g. unit test DOMs)
  if (textLen > 2) {
    return true;
  }

  return false;
}

function hasVisibleNativeCreative(container: HTMLElement | null, host: HTMLElement | null): boolean {
  const roots = [container, host].filter((node): node is HTMLElement => Boolean(node));
  for (const root of roots) {
    const children = Array.from(root.children);
    for (const child of children) {
      // Skip the container itself when scanning hostEl
      if (child === container) continue;
      if (isElementRenderableCreative(child)) {
        return true;
      }
    }
  }
  return false;
}

function hardenAdLinks(root: HTMLElement | null): void {
  if (!root) return;
  root.querySelectorAll('a').forEach((anchor) => {
    const rel = anchor.getAttribute('rel') || '';
    const tokens = new Set(rel.split(/\s+/).filter(Boolean));
    tokens.add('noopener');
    tokens.add('noreferrer');
    anchor.setAttribute('rel', Array.from(tokens).join(' '));
  });
}

export const AdsterraNativePlayerOverlay: React.FC<AdsterraNativePlayerOverlayProps> = ({
  isVisible,
  durationSeconds = DEFAULT_NATIVE_AD_DURATION_SECONDS,
  liftAboveControls = false,
  isHindi = false,
  onRendered,
  onDismiss,
  onUnavailable,
}) => {
  const totalDuration = Math.max(DEFAULT_NATIVE_AD_DURATION_SECONDS, Math.round(durationSeconds || DEFAULT_NATIVE_AD_DURATION_SECONDS));
  const [adStatus, setAdStatus] = useState<NativeAdRenderStatus>('loading');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const slotHostRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const onRenderedRef = useRef(onRendered);
  const onDismissRef = useRef(onDismiss);
  const onUnavailableRef = useRef(onUnavailable);
  onRenderedRef.current = onRendered;
  onDismissRef.current = onDismiss;
  onUnavailableRef.current = onUnavailable;

  useEffect(() => {
    if (PUBLIC_ADS_DISABLED) {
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
      onUnavailableRef.current?.('Offline: Adsterra native banner skipped.');
      return;
    }

    const hostEl = slotHostRef.current;
    const containerEl = containerRef.current;
    if (!hostEl || !containerEl) return;

    let active = true;
    let settled = false;
    setAdStatus('loading');
    setElapsedSeconds(0);

    // Clear any previous injected DOM inside container or sibling nodes before fresh mount
    containerEl.innerHTML = '';
    Array.from(hostEl.children).forEach((child) => {
      if (child !== containerEl) {
        child.remove();
      }
    });

    let observer: MutationObserver | null = null;

    const checkCreative = (): boolean => {
      if (!active || settled) return false;
      if (hasVisibleNativeCreative(containerEl, hostEl)) {
        settled = true;
        observer?.disconnect();
        hardenAdLinks(hostEl);
        setAdStatus('rendered');
        onRenderedRef.current?.();
        return true;
      }
      return false;
    };

    const watchMediaLoads = () => {
      hostEl.querySelectorAll('img, iframe').forEach((node) => {
        const el = node as HTMLElement & { __siAdLoadBound?: boolean };
        if (el.__siAdLoadBound) return;
        el.__siAdLoadBound = true;
        el.addEventListener('load', () => {
          checkCreative();
        });
      });
    };

    const failAsUnavailable = (reason: string) => {
      if (!active || settled) return;
      settled = true;
      observer?.disconnect();
      setAdStatus('unavailable');
      onUnavailableRef.current?.(reason);
    };

    observer =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => {
            hardenAdLinks(hostEl);
            watchMediaLoads();
            checkCreative();
          })
        : null;

    observer?.observe(hostEl, { childList: true, subtree: true });

    // Preserve Adsterra's exact original script tag attributes and URL
    const script = document.createElement('script');
    script.async = true;
    script.setAttribute('fetchpriority', 'high');
    script.setAttribute('data-cfasync', 'false');
    script.src = ADSTERRA_NATIVE_SCRIPT_SRC;

    let onloadTimer: number | null = null;
    let pollTimer: number | null = null;

    script.onload = () => {
      if (!active || settled) return;
      watchMediaLoads();
      checkCreative();
      onloadTimer = window.setTimeout(() => {
        watchMediaLoads();
        checkCreative();
      }, 300);
    };

    script.onerror = () => {
      failAsUnavailable('Adsterra native script failed to load (blocked, 403, or network error).');
    };

    hostEl.insertBefore(script, containerEl);

    // Lightweight periodic check while waiting for delayed async render / shadow DOM
    pollTimer = window.setInterval(() => {
      watchMediaLoads();
      checkCreative();
    }, 450);

    const loadTimeout = window.setTimeout(() => {
      if (!checkCreative()) {
        failAsUnavailable('Adsterra native banner produced no renderable creative within timeout.');
      }
    }, CREATIVE_LOAD_TIMEOUT_MS);

    return () => {
      active = false;
      observer?.disconnect();
      if (onloadTimer !== null) {
        window.clearTimeout(onloadTimer);
      }
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
      }
      window.clearTimeout(loadTimeout);
      if (script.parentNode) {
        script.parentNode.removeChild(script);
      }
      if (containerEl) {
        containerEl.innerHTML = '';
      }
      Array.from(hostEl.children).forEach((child) => {
        if (child !== containerEl) {
          child.remove();
        }
      });
    };
  }, [isVisible]);

  // Countdown + auto-dismiss timer starts ONLY after genuine Adsterra creative has rendered
  useEffect(() => {
    if (!isVisible || adStatus !== 'rendered') return;

    const startedAt = Date.now();
    const interval = window.setInterval(() => {
      const nextElapsed = Math.min(totalDuration, (Date.now() - startedAt) / 1000);
      setElapsedSeconds(nextElapsed);
      if (nextElapsed >= totalDuration) {
        window.clearInterval(interval);
        onDismissRef.current();
      }
    }, 100);

    return () => {
      window.clearInterval(interval);
    };
  }, [isVisible, adStatus, totalDuration]);

  if (PUBLIC_ADS_DISABLED || !isVisible || adStatus === 'unavailable') {
    return null;
  }

  const isRendered = adStatus === 'rendered';
  const progressPercent = Math.min(100, Math.max(0, (elapsedSeconds / totalDuration) * 100));
  const remainingTotal = Math.max(0, Math.ceil(totalDuration - elapsedSeconds));
  const requiresExtendedDuration = totalDuration > SKIP_AD_UNLOCK_SECONDS;
  const remainingToSkip = Math.max(0, Math.ceil(SKIP_AD_UNLOCK_SECONDS - elapsedSeconds));
  const canSkipAfterDelay = remainingToSkip <= 0;

  return (
    <div
      data-testid="adsterra-native-overlay"
      data-ad-status={adStatus}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      aria-hidden={!isRendered}
      className={`absolute z-40 inset-x-2 sm:inset-x-auto sm:left-3 sm:right-auto sm:w-[min(440px,calc(100%-24px))] flex flex-col transition-all duration-200 ${
        liftAboveControls
          ? 'bottom-12 sm:bottom-14 max-h-[calc(100%-56px)] sm:max-h-[calc(100%-64px)]'
          : 'bottom-2 sm:bottom-3 max-h-[calc(100%-16px)]'
      } ${
        isRendered
          ? 'opacity-100 translate-y-0 pointer-events-auto'
          : 'opacity-0 translate-y-1 pointer-events-none'
      }`}
    >
      <div className="w-full max-h-full flex flex-col rounded-[8px] overflow-hidden bg-[#0b1120]/95 backdrop-blur-md border border-[#2563eb]/40 shadow-2xl text-white">
        {/* Top bar: 10px ADVERTISEMENT label + timer + Skip / Close controls */}
        <div className="flex items-center justify-between gap-2 px-2 py-1 sm:px-2.5 sm:py-1.5 bg-[#0f172a]/90 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center px-1.5 py-0.5 rounded-[4px] bg-[#2563eb] text-white text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider leading-none shrink-0">
              ADVERTISEMENT
            </span>
            {isRendered && (
              <span className="text-[10px] sm:text-[11px] font-semibold text-slate-300 tabular-nums">
                {remainingTotal}s
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {requiresExtendedDuration && isRendered && (
              <button
                type="button"
                disabled={!canSkipAfterDelay}
                onClick={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  if (canSkipAfterDelay) onDismiss();
                }}
                className={`px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-[6px] text-[10px] sm:text-[11px] font-bold flex items-center gap-1 whitespace-nowrap transition-colors ${
                  canSkipAfterDelay
                    ? 'bg-[#2563eb] hover:bg-[#1d4ed8] text-white cursor-pointer'
                    : 'bg-white/10 text-slate-300 cursor-default'
                }`}
              >
                {canSkipAfterDelay ? (
                  <>
                    <span>{isHindi ? 'विज्ञापन छोड़ें' : 'Skip Ad'}</span>
                    <SkipForward className="w-3 h-3 fill-current" />
                  </>
                ) : (
                  <span className="tabular-nums">
                    {isHindi ? `${remainingToSkip}s में छोड़ें` : `Skip in ${remainingToSkip}s`}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onDismiss();
              }}
              aria-label={isHindi ? 'विज्ञापन बंद करें' : 'Close advertisement'}
              title={isHindi ? 'बंद करें' : 'Close'}
              className="w-5 h-5 sm:w-6 sm:h-6 rounded-[6px] bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            </button>
          </div>
        </div>

        {/* Exact Adsterra Native Banner Target Host */}
        <div ref={slotHostRef} className="w-full px-2 py-1.5 sm:px-2.5 sm:py-2 overflow-y-auto overflow-x-hidden min-h-0">
          <div
            id={ADSTERRA_NATIVE_CONTAINER_ID}
            ref={containerRef}
            className="si-adsterra-native-slot w-full min-h-[32px]"
          />
        </div>

        {/* Red progress indicator at bottom of overlay */}
        <div className="w-full h-[3px] bg-white/15 overflow-hidden shrink-0">
          <div
            data-testid="adsterra-progress-bar"
            className="h-full bg-red-600 transition-[width] duration-100 ease-linear"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>
    </div>
  );
};
