import React, { useMemo, useState, useEffect } from 'react';
import { X, Snowflake } from 'lucide-react';
import { useRouter } from '../hooks/useRouter';
import { useTranslation } from '../i18n';

/**
 * One-day Christmas celebration master toggle.
 * Preserves the original site design: set to false or remove this module
 * anytime, and it also auto-expires automatically after Dec 25, 2026.
 */
export const CHRISTMAS_ENABLED = true;

// Covers Dec 24–25, 2026 across all timezones (ends Dec 26 08:00 UTC / Dec 25 midnight PST)
const CHRISTMAS_START_MS = Date.UTC(2026, 11, 24, 0, 0, 0);
const CHRISTMAS_END_MS = Date.UTC(2026, 11, 26, 8, 0, 0);
const LEGACY_CHRISTMAS_DISMISS_KEY = 'socialindia_christmas_dismissed_2026';
const CHRISTMAS_PREF_EVENT = 'socialindia:christmas-pref-change';

// In-memory only: dismissing hides decorations until the user reloads the page
let christmasDismissedThisLoad = false;

// Clean up any previously persisted dismissal flag so reloads always bring decorations back
try {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(LEGACY_CHRISTMAS_DISMISS_KEY);
  }
} catch {
  // Ignore storage errors
}

export function isChristmasCelebrationActive(now: number = Date.now()): boolean {
  if (!CHRISTMAS_ENABLED) return false;
  return now >= CHRISTMAS_START_MS && now <= CHRISTMAS_END_MS;
}

export function isChristmasDismissed(): boolean {
  return christmasDismissedThisLoad;
}

export function useChristmasActive(): boolean {
  const [active, setActive] = useState<boolean>(
    () => isChristmasCelebrationActive() && !isChristmasDismissed()
  );

  useEffect(() => {
    if (!isChristmasCelebrationActive()) {
      setActive(false);
      return;
    }

    const syncPref = () => {
      setActive(isChristmasCelebrationActive() && !isChristmasDismissed());
    };

    // Auto-disable seamlessly the moment the one-day celebration window ends
    const remainingMs = CHRISTMAS_END_MS - Date.now();
    let expiryTimer: number | undefined;
    if (remainingMs > 0 && remainingMs < 2_147_483_647) {
      expiryTimer = window.setTimeout(() => setActive(false), remainingMs + 500);
    }

    window.addEventListener(CHRISTMAS_PREF_EVENT, syncPref);
    return () => {
      window.removeEventListener(CHRISTMAS_PREF_EVENT, syncPref);
      if (expiryTimer !== undefined) window.clearTimeout(expiryTimer);
    };
  }, []);

  return active;
}

interface SantaCapProps {
  className?: string;
  flip?: boolean;
  style?: React.CSSProperties;
}

/**
 * Crisp vector Santa cap designed to perch cleanly on logos and avatars.
 * Uses subtle shading and a cool-toned fur underside so it reads sharply
 * on both light and dark backgrounds.
 */
export const SantaCap: React.FC<SantaCapProps> = ({
  className = '',
  flip = false,
  style,
}) => {
  const uid = useMemo(() => `sc_${Math.random().toString(36).slice(2, 8)}`, []);
  return (
    <svg
      viewBox="0 0 64 48"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none select-none shrink-0 drop-shadow-[0_2px_4px_rgba(15,23,42,0.28)] ${className}`}
      style={{
        transform: flip ? `${style?.transform ? `${style.transform} ` : ''}scaleX(-1)` : style?.transform,
        ...style,
      }}
    >
      <defs>
        <linearGradient id={`${uid}_red`} x1="12" y1="6" x2="48" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f43f5e" />
          <stop offset="40%" stopColor="#dc2626" />
          <stop offset="100%" stopColor="#991b1b" />
        </linearGradient>
        <linearGradient id={`${uid}_fur`} x1="8" y1="30" x2="50" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="72%" stopColor="#f8fafc" />
          <stop offset="100%" stopColor="#cbd5e1" />
        </linearGradient>
        <radialGradient id={`${uid}_pom`} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="75%" stopColor="#f1f5f9" />
          <stop offset="100%" stopColor="#cbd5e1" />
        </radialGradient>
      </defs>

      {/* Main curved red felt hat */}
      <path
        d="M11 35 C12 19, 21 7, 36 8 C46 8.6, 52 15, 55 24 L47 26 C44.5 19.5, 40 16, 35 16.5 C39 20.5, 42 27, 43 35 Z"
        fill={`url(#${uid}_red)`}
      />
      {/* Subtle folded top drape shadow */}
      <path
        d="M36 8 C44 8.5, 51 14, 54.5 23 L48.5 24.5 C46 18.5, 41.5 14, 35 13 Z"
        fill="#7f1d1d"
        fillOpacity="0.22"
      />
      {/* Soft top velvet highlight */}
      <path
        d="M17.5 26 C20.5 16.5, 27 11, 35 10.6"
        stroke="#fecdd3"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeOpacity="0.65"
      />

      {/* Fluffy white fur brim cuff */}
      <rect
        x="7"
        y="31.5"
        width="40"
        height="11.5"
        rx="5.75"
        fill={`url(#${uid}_fur)`}
        stroke="#cbd5e1"
        strokeWidth="0.9"
      />
      {/* Subtle scalloped puff detail */}
      <path
        d="M12 36.5 Q16 33.5 20 36.5 Q24 33.5 28 36.5 Q32 33.5 36 36.5 Q40 33.5 43.5 36.5"
        stroke="#e2e8f0"
        strokeWidth="1.2"
        strokeLinecap="round"
        fill="none"
      />

      {/* Fluffy dangling white pom-pom */}
      <circle
        cx="54"
        cy="26.5"
        r="5.6"
        fill={`url(#${uid}_pom)`}
        stroke="#cbd5e1"
        strokeWidth="0.9"
      />
    </svg>
  );
};

interface SnowmanProps {
  className?: string;
  size?: number;
}

/**
 * Cute crisp vector Snowman to sit beside Follow / Following buttons
 * during the one-day Christmas celebration.
 */
export const Snowman: React.FC<SnowmanProps> = ({ className = '', size }) => {
  const uid = useMemo(() => `sm_${Math.random().toString(36).slice(2, 8)}`, []);
  return (
    <svg
      viewBox="0 0 48 56"
      width={size}
      height={size ? Math.round((size * 56) / 48) : undefined}
      fill="none"
      aria-hidden="true"
      className={`si-snowman-bob pointer-events-none select-none shrink-0 drop-shadow-[0_2px_4px_rgba(15,23,42,0.22)] ${className}`}
    >
      <defs>
        <radialGradient id={`${uid}_body`} cx="35%" cy="30%" r="72%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="72%" stopColor="#f1f5f9" />
          <stop offset="100%" stopColor="#cbd5e1" />
        </radialGradient>
        <linearGradient id={`${uid}_scarf`} x1="12" y1="24" x2="36" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ef4444" />
          <stop offset="100%" stopColor="#b91c1c" />
        </linearGradient>
      </defs>

      {/* Subtle snowy base shadow */}
      <ellipse cx="24" cy="52" rx="13" ry="2.6" fill="#94a3b8" fillOpacity="0.32" />

      {/* Twig arms */}
      <path
        d="M12.5 34.5 L4.5 29 M7.5 31 L5 26 M8 31.4 L4 32.5"
        stroke="#78350f"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M35.5 34.5 L43.5 29 M40.5 31 L43 26 M40 31.4 L44 32.5"
        stroke="#78350f"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Lower body snowball */}
      <circle cx="24" cy="39" r="12.5" fill={`url(#${uid}_body)`} stroke="#94a3b8" strokeWidth="1.2" />

      {/* Coal buttons */}
      <circle cx="24" cy="35.8" r="1.45" fill="#1e293b" />
      <circle cx="24" cy="40.5" r="1.45" fill="#1e293b" />
      <circle cx="24" cy="45.2" r="1.35" fill="#1e293b" />

      {/* Head snowball */}
      <circle cx="24" cy="21" r="8.8" fill={`url(#${uid}_body)`} stroke="#94a3b8" strokeWidth="1.2" />

      {/* Rosy cheeks */}
      <circle cx="19" cy="22.8" r="1.45" fill="#fda4af" fillOpacity="0.85" />
      <circle cx="29" cy="22.8" r="1.45" fill="#fda4af" fillOpacity="0.85" />

      {/* Coal eyes */}
      <circle cx="20.8" cy="19.5" r="1.25" fill="#0f172a" />
      <circle cx="27.2" cy="19.5" r="1.25" fill="#0f172a" />

      {/* Bright orange carrot nose */}
      <path d="M24 21.1 L31.2 22.8 L24 23.6 Z" fill="#f97316" stroke="#c2410c" strokeWidth="0.45" strokeLinejoin="round" />

      {/* Warm smile */}
      <path d="M21 25.3 Q24 27 27 25.3" stroke="#1e293b" strokeWidth="1.15" strokeLinecap="round" fill="none" />

      {/* Cozy red scarf + dangling tail */}
      <path
        d="M15.6 27.6 Q24 30.8 32.4 27.6 L33.2 31.1 Q24 34.1 14.8 31.1 Z"
        fill={`url(#${uid}_scarf)`}
      />
      <path d="M28.2 30.2 L32.2 39.2 L27.3 40.3 L24.8 31.5 Z" fill="#dc2626" />
      <path d="M27.3 40.3 L32.2 39.2" stroke="#fca5a5" strokeWidth="1.2" strokeLinecap="round" />

      {/* Classic mini top hat with red ribbon */}
      <rect x="13.8" y="12.2" width="20.4" height="2.8" rx="1.4" fill="#1e293b" />
      <rect x="17.2" y="3.5" width="13.6" height="9.4" rx="2" fill="#0f172a" />
      <rect x="17.2" y="9.8" width="13.6" height="2.6" fill="#dc2626" />
      {/* Tiny holly berry accent */}
      <circle cx="28.6" cy="11.1" r="1.25" fill="#fbbf24" />
    </svg>
  );
};

/**
 * Self-gated snowman for placement beside Follow / Following buttons.
 * Automatically disappears once the one-day Christmas celebration ends.
 */
export const FollowSnowman: React.FC<{ className?: string }> = ({ className = '' }) => {
  const isChristmas = useChristmasActive();
  if (!isChristmas) return null;
  return <Snowman className={className} />;
};

interface SnowflakeSpec {
  id: number;
  leftPct: number;
  sizePx: number;
  fallDurationS: number;
  swayDurationS: number;
  delayS: number;
  swayPx: number;
  opacity: number;
  kind: 'crystal' | 'dot';
}

function buildSnowflakes(count: number): SnowflakeSpec[] {
  // Deterministic pseudo-random generator so positions stay stable across re-renders
  let seed = 20261225;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  return Array.from({ length: count }, (_, id) => {
    const kind: 'crystal' | 'dot' = id % 3 === 0 ? 'crystal' : 'dot';
    const sizePx =
      kind === 'crystal'
        ? Math.round(9 + rand() * 5) // 9–14px delicate crystal flakes
        : Math.round(3 + rand() * 4.5); // 3–7.5px soft snow flurries
    return {
      id,
      leftPct: Number((rand() * 98 + 1).toFixed(2)),
      sizePx,
      fallDurationS: Number((15 + rand() * 16).toFixed(1)), // Slow, peaceful 15s–31s fall
      swayDurationS: Number((4.5 + rand() * 4.5).toFixed(1)),
      delayS: Number((-rand() * 28).toFixed(1)), // Negative delay so sky is softly filled on load
      swayPx: Math.round(14 + rand() * 26) * (rand() > 0.5 ? 1 : -1),
      opacity: Number((kind === 'crystal' ? 0.5 + rand() * 0.35 : 0.42 + rand() * 0.43).toFixed(2)),
      kind,
    };
  });
}

const FAIRY_LIGHTS = Array.from({ length: 24 }, (_, idx) => {
  const palette = ['#ef4444', '#f59e0b', '#10b981', '#38bdf8'];
  return {
    id: idx,
    color: palette[idx % palette.length],
    delay: `${((idx * 0.37) % 3.2).toFixed(2)}s`,
    duration: `${(2.8 + ((idx * 0.29) % 1.8)).toFixed(2)}s`,
  };
});

const CrystalFlakeSvg: React.FC<{ size: number }> = ({ size }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <path d="M12 2v20M2 12h20M4.93 4.93l14.14 14.14M19.07 4.93L4.93 19.07" />
    <path d="M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5M4.5 9.5L7 12l-2.5 2.5M19.5 9.5L17 12l2.5 2.5" strokeWidth="1.35" />
  </svg>
);

function buildRoundedRectSubpath(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, w / 2, h / 2);
  return `M${x + rr},${y} H${x + w - rr} A${rr},${rr} 0 0 1 ${x + w},${y + rr} V${y + h - rr} A${rr},${rr} 0 0 1 ${x + w - rr},${y + h} H${x + rr} A${rr},${rr} 0 0 1 ${x},${y + h - rr} V${y + rr} A${rr},${rr} 0 0 1 ${x + rr},${y} Z`;
}

export const ChristmasCelebration: React.FC = () => {
  const active = useChristmasActive();
  const { route } = useRouter();
  const { isHindi } = useTranslation();

  const snowflakes = useMemo(() => buildSnowflakes(32), []);
  const [cutoutPath, setCutoutPath] = useState<string>('');

  // Completely hide falling snow on dedicated video player pages (Watch & Shorts/Clips)
  const isVideoPlayerRoute = route.path === 'watch' || route.path === 'shorts';
  const isImmersiveRoute =
    isVideoPlayerRoute ||
    route.path === 'chat' ||
    route.path === 'messages';

  // Punch transparent holes in the snow layer over any inline video player boxes (e.g., Community feed)
  useEffect(() => {
    if (!active || isVideoPlayerRoute || typeof window === 'undefined') {
      setCutoutPath('');
      return;
    }

    let rafId = 0;

    const computeCutout = () => {
      rafId = 0;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const nodes = document.querySelectorAll<HTMLElement>('[data-si-video-player="true"], video');
      const holes: string[] = [];

      nodes.forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.width < 40 || rect.height < 40) return;
        if (rect.bottom <= 0 || rect.top >= vh || rect.right <= 0 || rect.left >= vw) return;
        const pad = 4;
        const x = Math.max(0, Math.round(rect.left - pad));
        const y = Math.max(0, Math.round(rect.top - pad));
        const w = Math.min(vw - x, Math.round(rect.width + pad * 2));
        const h = Math.min(vh - y, Math.round(rect.height + pad * 2));
        if (w > 0 && h > 0) {
          holes.push(buildRoundedRectSubpath(x, y, w, h, 12));
        }
      });

      if (holes.length === 0) {
        setCutoutPath((prev) => (prev === '' ? prev : ''));
      } else {
        const next = `M0,0 H${vw} V${vh} H0 Z ${holes.join(' ')}`;
        setCutoutPath((prev) => (prev === next ? prev : next));
      }
    };

    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(computeCutout);
    };

    schedule();
    window.addEventListener('scroll', schedule, { passive: true, capture: true });
    window.addEventListener('resize', schedule, { passive: true });
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      observer.disconnect();
    };
  }, [active, isVideoPlayerRoute, route.path]);

  if (!active) return null;

  const handleDismiss = () => {
    christmasDismissedThisLoad = true;
    window.dispatchEvent(new CustomEvent(CHRISTMAS_PREF_EVENT));
  };

  return (
    <>
      {/* Zero-size SVG clip-path so snow never falls over inline video players */}
      {cutoutPath && !isVideoPlayerRoute && (
        <svg
          width="0"
          height="0"
          aria-hidden="true"
          className="pointer-events-none fixed top-0 left-0"
        >
          <defs>
            <clipPath id="si-snow-cutout" clipPathUnits="userSpaceOnUse">
              <path d={cutoutPath} clipRule="evenodd" />
            </clipPath>
          </defs>
        </svg>
      )}

      {/* Ultra-subtle twinkling fairy light string along the very top edge */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-0 inset-x-0 z-[75] flex items-start justify-around px-1 sm:px-3 overflow-hidden"
      >
        {FAIRY_LIGHTS.map((bulb) => (
          <span
            key={bulb.id}
            className="si-christmas-bulb flex flex-col items-center shrink-0"
            style={{
              animationDelay: bulb.delay,
              animationDuration: bulb.duration,
            }}
          >
            <span className="w-[1px] h-[3px] bg-slate-400/50 dark:bg-slate-600/70" />
            <span
              className="w-[5px] h-[5px] sm:w-[6px] sm:h-[6px] rounded-full"
              style={{
                backgroundColor: bulb.color,
                boxShadow: `0 0 6px 1px ${bulb.color}`,
              }}
            />
          </span>
        ))}
      </div>

      {/* Slow, gentle falling snowfall overlay (completely disabled on Watch/Shorts video players) */}
      {!isVideoPlayerRoute && (
        <div
          aria-hidden="true"
          className={`si-snow-layer pointer-events-none fixed inset-0 overflow-hidden z-[60] ${
            isImmersiveRoute ? 'opacity-40' : 'opacity-100'
          }`}
          style={cutoutPath ? { clipPath: 'url(#si-snow-cutout)' } : undefined}
        >
          {snowflakes.map((flake) => (
            <div
              key={flake.id}
              className="si-snow-fall absolute top-0 will-change-transform"
              style={{
                left: `${flake.leftPct}%`,
                animationDuration: `${flake.fallDurationS}s`,
                animationDelay: `${flake.delayS}s`,
                opacity: flake.opacity,
              }}
            >
              <div
                className="si-snow-sway will-change-transform"
                style={{
                  ['--si-sway-x' as string]: `${flake.swayPx}px`,
                  animationDuration: `${flake.swayDurationS}s`,
                  animationDelay: `${(flake.id % 5) * -0.8}s`,
                }}
              >
                {flake.kind === 'crystal' ? (
                  <span className="si-snow-crystal inline-flex items-center justify-center">
                    <CrystalFlakeSvg size={flake.sizePx} />
                  </span>
                ) : (
                  <span
                    className="si-snow-dot block rounded-full"
                    style={{ width: `${flake.sizePx}px`, height: `${flake.sizePx}px` }}
                  />
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Minimal, dismissible 1-day Christmas badge (hidden on Watch/Shorts/Chat) */}
      {!isImmersiveRoute && (
        <div className="fixed bottom-20 md:bottom-4 left-3 z-[65] flex items-center gap-1.5 pl-2 pr-1.5 py-1 rounded-full bg-white/85 dark:bg-[#171923]/85 backdrop-blur-md border border-slate-200/80 dark:border-white/15 shadow-[0_6px_20px_-4px_rgba(15,23,42,0.18)] text-[11px] font-semibold text-slate-700 dark:text-slate-100 select-none">
          <SantaCap className="w-5 h-4 -mt-0.5 -ml-0.5" />
          <span className="tracking-tight whitespace-nowrap">
            {isHindi ? 'मेरी क्रिसमस' : 'Merry Christmas'}
          </span>
          <Snowflake className="w-3 h-3 text-sky-500 dark:text-sky-300 shrink-0" />
          <button
            type="button"
            onClick={handleDismiss}
            aria-label={isHindi ? 'क्रिसमस सजावट बंद करें' : 'Hide Christmas decorations'}
            title={isHindi ? 'सजावट बंद करें' : 'Hide decorations'}
            className="ml-0.5 w-5 h-5 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}
    </>
  );
};
