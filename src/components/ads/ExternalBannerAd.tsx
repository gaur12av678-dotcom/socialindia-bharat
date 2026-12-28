import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { ADSTERRA_ADS_ENABLED } from '../../config/adsConfig';

interface ExternalBannerAdProps {
  adKey?: string;
  scriptSrc?: string;
  width?: number;
  height?: number;
  className?: string;
  label?: string;
}

type AdLoadStatus = 'loading' | 'loaded' | 'empty';

export const ExternalBannerAd: React.FC<ExternalBannerAdProps> = ({
  adKey = 'a87583553f4aeee22f68cfeda92d3612',
  scriptSrc = 'https://bicea.org/22/a87583553f4aeee22f68cfeda92d3612',
  width = 320,
  height = 50,
  className = '',
  label = 'Sponsored',
}) => {
  const instanceId = useId();
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [adStatus, setAdStatus] = useState<AdLoadStatus>(ADSTERRA_ADS_ENABLED ? 'loading' : 'empty');
  const [dismissed, setDismissed] = useState(false);
  const [scale, setScale] = useState(1);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDismissed(false);
  }, [adKey, scriptSrc]);

  useEffect(() => {
    if (!ADSTERRA_ADS_ENABLED || dismissed) return;
    const el = wrapperRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateScale = () => {
      const available = Math.max(0, el.clientWidth - 2);
      if (available > 0 && available < width) {
        setScale(Math.max(0.7, available / width));
      } else {
        setScale(1);
      }
    };
    updateScale();
    const ro = new ResizeObserver(updateScale);
    ro.observe(el);
    return () => ro.disconnect();
  }, [width, adStatus, dismissed]);

  useEffect(() => {
    if (!ADSTERRA_ADS_ENABLED || dismissed) return;
    const handleOnline = () => {
      setIsOnline(true);
      setAdStatus('loading');
    };
    const handleOffline = () => {
      setIsOnline(false);
      setAdStatus('empty');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [dismissed]);

  useEffect(() => {
    if (!ADSTERRA_ADS_ENABLED || dismissed || !isOnline) {
      setAdStatus('empty');
      return;
    }

    setAdStatus('loading');

    const handleMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || data.type !== 'si-external-ad-status' || data.id !== instanceId) return;
      if (data.status === 'loaded') {
        setAdStatus('loaded');
      } else if (data.status === 'empty') {
        setAdStatus('empty');
      }
    };

    window.addEventListener('message', handleMessage);

    // Hard safety fallback in case the third-party script stalls completely
    const fallbackTimer = window.setTimeout(() => {
      setAdStatus((prev) => (prev === 'loading' ? 'empty' : prev));
    }, 6500);

    return () => {
      window.removeEventListener('message', handleMessage);
      window.clearTimeout(fallbackTimer);
    };
  }, [instanceId, isOnline, adKey, scriptSrc, dismissed]);

  const srcDoc = useMemo(() => {
    const safeKey = adKey.replace(/[^a-zA-Z0-9_-]/g, '');
    const safeSrc = encodeURI(scriptSrc);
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
              type: 'si-external-ad-status',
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

          var minW = Math.min(120, Math.round(${width} * 0.5));
          var minH = Math.min(50, Math.round(${height} * 0.7));

          // Ignore tiny 1x1 tracking pixels; require an actual ad creative footprint
          if (tag === 'IFRAME' || tag === 'INS' || tag === 'OBJECT' || tag === 'EMBED' || tag === 'CANVAS' || tag === 'VIDEO') {
            return w >= minW && h >= minH;
          }
          if (tag === 'IMG') {
            if (el.complete) {
              return w >= minW && h >= minH && el.naturalWidth >= minW;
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
          return w >= minW && h >= minH && ((el.children && el.children.length > 0) || (el.textContent || '').trim().length > 0);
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
        }, 5500);
      })();
    </script>
    <script>
      atOptions = {
        'key' : '${safeKey}',
        'format' : 'iframe',
        'height' : ${height},
        'width' : ${width},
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
  }, [adKey, scriptSrc, width, height, instanceId]);

  if (!ADSTERRA_ADS_ENABLED || dismissed || !isOnline || adStatus === 'empty') {
    return null;
  }

  const isLoading = adStatus === 'loading';
  const scaledWidth = Math.round(width * scale);
  const scaledHeight = Math.round(height * scale);

  return (
    <div
      ref={wrapperRef}
      aria-hidden={isLoading}
      style={
        isLoading
          ? {
              height: 0,
              minHeight: 0,
              margin: 0,
              padding: 0,
              overflow: 'hidden',
              opacity: 0,
              pointerEvents: 'none',
            }
          : undefined
      }
      className={isLoading ? 'w-full' : `w-full flex justify-center ${className}`}
    >
      <div
        className={
          isLoading
            ? ''
            : 'overflow-hidden rounded-xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#111827] flex flex-col'
        }
        style={isLoading ? undefined : { width: scaledWidth + 2 }}
      >
        {!isLoading && (
          <div className="h-5 px-2 flex items-center justify-between border-b border-slate-100 dark:border-white/[0.08] bg-slate-50/80 dark:bg-white/[0.04]">
            <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 leading-none">
              {label}
            </span>
            <button
              type="button"
              onClick={() => setDismissed(true)}
              aria-label="Close advertisement"
              className="w-4 h-4 rounded flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}
        <div
          className="overflow-hidden flex items-start justify-center"
          style={{ width: scaledWidth, height: scaledHeight }}
        >
          <iframe
            title={label}
            srcDoc={srcDoc}
            width={width}
            height={height}
            scrolling="no"
            frameBorder={0}
            className="border-0 overflow-hidden block shrink-0"
            style={{
              width,
              height,
              transform: scale < 1 ? `scale(${scale})` : undefined,
              transformOrigin: 'top center',
            }}
          />
        </div>
      </div>
    </div>
  );
};
