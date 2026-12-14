import React, { useEffect, useRef } from 'react';

interface AdSenseSlotProps {
  publisherId?: string;
  slotId?: string;
  className?: string;
  format?: 'auto' | 'rectangle' | 'horizontal';
}

declare global {
  interface Window {
    adsbygoogle?: any[];
  }
}

export const AdSenseSlot: React.FC<AdSenseSlotProps> = ({
  publisherId,
  slotId,
  className = '',
  format = 'auto',
}) => {
  const insRef = useRef<HTMLModElement | null>(null);
  const pushedKeyRef = useRef<string>('');
  const cleanPub = (publisherId || '').trim();
  const cleanSlot = (slotId || '').trim();
  const slotKey = `${cleanPub}:${cleanSlot}`;

  useEffect(() => {
    if (!cleanPub || !cleanSlot) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const scriptId = 'si-adsense-script';
    const existingScript =
      document.getElementById(scriptId) ||
      document.querySelector('script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]');

    if (!existingScript) {
      const s = document.createElement('script');
      s.id = scriptId;
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(cleanPub)}`;
      document.head.appendChild(s);
    }

    const insEl = insRef.current;
    if (insEl && pushedKeyRef.current !== slotKey && !insEl.dataset.adsbygoogleStatus) {
      pushedKeyRef.current = slotKey;
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch {
        // Ignore AdSense push errors when blocked by adblockers or hidden container
      }
    }
  }, [cleanPub, cleanSlot, slotKey]);

  if (!cleanPub || !cleanSlot) return null;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;

  return (
    <div
      className={`w-full overflow-hidden rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#111827] p-2.5 ${className}`}
    >
      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1 pb-1">
        Advertisement
      </p>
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
  );
};
