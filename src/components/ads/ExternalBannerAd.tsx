import React, { useEffect, useId, useMemo, useState } from 'react';
import { PUBLIC_ADS_DISABLED } from '../../config/adsConfig';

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
  adKey = 'ccae10195e294c81346cb1778cc17697',
  scriptSrc = 'https://bicea.org/22/ccae10195e294c81346cb1778cc17697',
  width = 300,
  height = 250,
  className = '',
  label = 'Advertisement',
}) => {
  const instanceId = useId();
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [adStatus, setAdStatus] = useState<AdLoadStatus>(PUBLIC_ADS_DISABLED ? 'empty' : 'loading');

  useEffect(() => {
    if (PUBLIC_ADS_DISABLED) return;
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
  }, []);

  useEffect(() => {
    if (PUBLIC_ADS_DISABLED || !isOnline) {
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
  }, [instanceId, isOnline, adKey, scriptSrc]);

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

  if (PUBLIC_ADS_DISABLED || !isOnline || adStatus === 'empty') {
    return null;
  }

  const isLoading = adStatus === 'loading';

  return (
    <div
      aria-hidden={isLoading}
      style={
        isLoading
          ? {
              height: 0,
              minHeight: 0,
              marginTop: 0,
              marginBottom: 0,
              paddingTop: 0,
              paddingBottom: 0,
              borderWidth: 0,
              overflow: 'hidden',
              opacity: 0,
              pointerEvents: 'none',
            }
          : undefined
      }
      className={
        isLoading
          ? 'w-full'
          : `w-full overflow-hidden rounded-2xl border border-slate-200/70 dark:border-[#334155] bg-white dark:bg-[#111827] p-2.5 flex flex-col items-center justify-center ${className}`
      }
    >
      {!isLoading && (
        <p className="w-full text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1 pb-1.5 text-left">
          {label}
        </p>
      )}
      <div className="w-full flex items-center justify-center">
        <div
          className="mx-auto flex items-center justify-center overflow-hidden rounded-xl max-w-full"
          style={{ width, height }}
        >
          <iframe
            title={label}
            srcDoc={srcDoc}
            width={width}
            height={height}
            scrolling="no"
            frameBorder={0}
            className="border-0 overflow-hidden block mx-auto max-w-full"
            style={{ width, height }}
          />
        </div>
      </div>
    </div>
  );
};
