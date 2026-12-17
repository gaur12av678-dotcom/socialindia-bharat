import React, { useEffect, useRef, useState } from 'react';
import { PUBLIC_ADS_DISABLED } from '../../config/adsConfig';

interface AdSenseSlotProps {
  publisherId?: string;
  slotId?: string;
  className?: string;
  wrapperClassName?: string;
  format?: 'auto' | 'rectangle' | 'horizontal';
}

declare global {
  interface Window {
    adsbygoogle?: any[];
  }
}

type AdSenseStatus = 'loading' | 'filled' | 'unfilled';

const AD_FILL_TIMEOUT_MS = 4500;

export const AdSenseSlot: React.FC<AdSenseSlotProps> = ({
  publisherId,
  slotId,
  className = '',
  wrapperClassName = '',
  format = 'auto',
}) => {
  const insRef = useRef<HTMLModElement | null>(null);
  const pushedKeyRef = useRef<string>('');
  const cleanPub = (publisherId || '').trim();
  const cleanSlot = (slotId || '').trim();
  const slotKey = `${cleanPub}:${cleanSlot}`;

  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  const [adStatus, setAdStatus] = useState<AdSenseStatus>(() =>
    PUBLIC_ADS_DISABLED || !cleanPub || !cleanSlot || isOffline ? 'unfilled' : 'loading'
  );

  useEffect(() => {
    if (PUBLIC_ADS_DISABLED || !cleanPub || !cleanSlot || isOffline) {
      setAdStatus('unfilled');
      return;
    }

    setAdStatus('loading');
    pushedKeyRef.current = '';

    let active = true;
    let settled = false;

    const settle = (next: 'filled' | 'unfilled') => {
      if (!active || settled) return;
      settled = true;
      setAdStatus(next);
    };

    const evaluateSlot = () => {
      if (!active || settled) return;
      const insEl = insRef.current;
      if (!insEl) return;

      const attrStatus = insEl.getAttribute('data-ad-status');
      if (attrStatus === 'unfilled') {
        settle('unfilled');
        return;
      }

      const iframe = insEl.querySelector('iframe');
      const iframeRect = iframe ? iframe.getBoundingClientRect() : null;
      const insRect = insEl.getBoundingClientRect();

      if (
        attrStatus === 'filled' &&
        ((iframeRect && iframeRect.height >= 20 && iframeRect.width >= 50) ||
          (insRect.height >= 20 && insRect.width >= 50))
      ) {
        settle('filled');
        return;
      }

      if (
        attrStatus !== 'unfilled' &&
        iframe &&
        iframeRect &&
        iframeRect.height >= 30 &&
        iframeRect.width >= 100
      ) {
        try {
          if (window.getComputedStyle(iframe).display !== 'none') {
            settle('filled');
          }
        } catch {
          settle('filled');
        }
      }
    };

    const scriptId = 'si-adsense-script';
    const existingScript =
      (document.getElementById(scriptId) as HTMLScriptElement | null) ||
      (document.querySelector(
        'script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]'
      ) as HTMLScriptElement | null);

    let attachedScript: HTMLScriptElement | null = null;
    const handleScriptError = () => {
      settle('unfilled');
    };

    if (!existingScript) {
      const s = document.createElement('script');
      s.id = scriptId;
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(cleanPub)}`;
      s.addEventListener('error', handleScriptError);
      attachedScript = s;
      document.head.appendChild(s);
    } else {
      existingScript.addEventListener('error', handleScriptError);
      attachedScript = existingScript;
    }

    const insEl = insRef.current;
    let mutationObserver: MutationObserver | null = null;
    let resizeObserver: ResizeObserver | null = null;

    if (insEl) {
      if (typeof MutationObserver !== 'undefined') {
        mutationObserver = new MutationObserver(() => {
          evaluateSlot();
        });
        mutationObserver.observe(insEl, {
          attributes: true,
          attributeFilter: ['data-ad-status', 'data-adsbygoogle-status', 'style'],
          childList: true,
          subtree: true,
        });
      }

      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => {
          evaluateSlot();
        });
        resizeObserver.observe(insEl);
      }

      if (pushedKeyRef.current !== slotKey && !insEl.dataset.adsbygoogleStatus) {
        pushedKeyRef.current = slotKey;
        try {
          (window.adsbygoogle = window.adsbygoogle || []).push({});
        } catch {
          settle('unfilled');
        }
      }
    }

    const pollInterval = window.setInterval(evaluateSlot, 400);
    const fillTimeout = window.setTimeout(() => {
      if (!settled) {
        evaluateSlot();
        if (!settled) {
          settle('unfilled');
        }
      }
    }, AD_FILL_TIMEOUT_MS);

    return () => {
      active = false;
      mutationObserver?.disconnect();
      resizeObserver?.disconnect();
      window.clearInterval(pollInterval);
      window.clearTimeout(fillTimeout);
      if (attachedScript) {
        attachedScript.removeEventListener('error', handleScriptError);
      }
    };
  }, [cleanPub, cleanSlot, slotKey, isOffline]);

  if (PUBLIC_ADS_DISABLED || !cleanPub || !cleanSlot || isOffline || adStatus === 'unfilled') {
    return null;
  }

  const isLoading = adStatus === 'loading';

  return (
    <div
      aria-hidden={isLoading}
      className={isLoading ? 'w-full' : wrapperClassName}
      style={
        isLoading
          ? {
              height: 0,
              minHeight: 0,
              margin: 0,
              padding: 0,
              borderWidth: 0,
              overflow: 'hidden',
              opacity: 0,
              pointerEvents: 'none',
            }
          : undefined
      }
    >
      <div
        className={
          isLoading
            ? 'w-full'
            : `w-full overflow-hidden rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#111827] p-2.5 ${className}`
        }
      >
        {!isLoading && (
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1 pb-1">
            Advertisement
          </p>
        )}
        <ins
          key={slotKey}
          ref={insRef}
          className="adsbygoogle block w-full"
          style={{ display: 'block' }}
          data-ad-client={cleanPub}
          data-ad-slot={cleanSlot}
          data-ad-format={format}
          data-full-width-responsive="true"
        />
      </div>
    </div>
  );
};
