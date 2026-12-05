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
  const pushedRef = useRef(false);
  const cleanPub = (publisherId || '').trim();
  const cleanSlot = (slotId || '').trim();

  useEffect(() => {
    if (!cleanPub || !cleanSlot) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const scriptId = 'si-adsense-script';
    if (!document.getElementById(scriptId)) {
      const s = document.createElement('script');
      s.id = scriptId;
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(cleanPub)}`;
      document.head.appendChild(s);
    }

    if (!pushedRef.current) {
      pushedRef.current = true;
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch {
        // Ignore AdSense push errors when blocked by adblockers
      }
    }
  }, [cleanPub, cleanSlot]);

  if (!cleanPub || !cleanSlot) return null;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;

  return (
    <div className={`w-full overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-2 ${className}`}>
      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1 pb-1">
        Advertisement
      </p>
      <ins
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
