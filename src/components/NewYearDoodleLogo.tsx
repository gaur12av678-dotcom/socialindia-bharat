import React, { useEffect, useState } from 'react';

// 2-day New Year celebration window (covers Dec 31, 2026 & Jan 1, 2027 across IST/UTC/PST)
const NEW_YEAR_DOODLE_START = Date.UTC(2026, 11, 30, 0, 0, 0);
const NEW_YEAR_DOODLE_END = Date.UTC(2027, 0, 2, 8, 0, 0);

export function isNewYearDoodleActive(now: number = Date.now()): boolean {
  return now >= NEW_YEAR_DOODLE_START && now < NEW_YEAR_DOODLE_END;
}

export function useNewYearDoodleActive(): boolean {
  const [active, setActive] = useState<boolean>(() => isNewYearDoodleActive());

  useEffect(() => {
    const now = Date.now();
    if (!isNewYearDoodleActive(now)) {
      setActive(false);
      return;
    }
    setActive(true);
    const remaining = Math.min(NEW_YEAR_DOODLE_END - now, 2147483647);
    const timer = window.setTimeout(() => setActive(false), remaining);
    return () => window.clearTimeout(timer);
  }, []);

  return active;
}

/** Crisp 3D metallic gold foil balloon SVG for "26" or "27" */
const GoldFoilPair: React.FC<{ pair: '26' | '27'; uid: string }> = ({ pair, uid }) => {
  const gradId = `si-foil-gold-${uid}-${pair}`;
  const innerGradId = `si-foil-inner-${uid}-${pair}`;
  const sheenId = `si-foil-sheen-${uid}-${pair}`;
  const shadowId = `si-foil-shadow-${uid}-${pair}`;

  return (
    <svg
      viewBox="0 0 88 54"
      className="w-full h-full overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fff3b0" />
          <stop offset="18%" stopColor="#f7c844" />
          <stop offset="40%" stopColor="#c47e0e" />
          <stop offset="60%" stopColor="#ffdc6b" />
          <stop offset="82%" stopColor="#a86407" />
          <stop offset="100%" stopColor="#f5c94c" />
        </linearGradient>
        <radialGradient id={innerGradId} cx="35%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#fffbe0" stopOpacity="0.92" />
          <stop offset="32%" stopColor="#f8cc4e" stopOpacity="0.55" />
          <stop offset="72%" stopColor="#b56f0a" stopOpacity="0.25" />
          <stop offset="100%" stopColor="#6e3e03" stopOpacity="0.45" />
        </radialGradient>
        <linearGradient id={sheenId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="45%" stopColor="#fff6c4" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <filter id={shadowId} x="-25%" y="-25%" width="150%" height="160%">
          <feDropShadow dx="0" dy="2.5" stdDeviation="2.2" floodColor="#7c4706" floodOpacity="0.38" />
        </filter>
      </defs>

      <g filter={`url(#${shadowId})`}>
        {/* First balloon: puffy metallic gold "2" */}
        <g transform="translate(2, 2) rotate(-5 21 25)">
          <path
            d="M11 19 C9.5 10.5, 16.5 5.5, 25 6 C33.5 6.5, 38 12, 36.5 19.5 C35 26, 26.5 30.5, 20.5 35.5 L34.5 35.5 C38 35.5, 39.5 39.5, 37.5 42.5 C36 44.8, 33 45.5, 28.5 45.5 L12.5 45.5 C8.5 45.5, 6.2 42.5, 7 38.5 C7.8 34, 12.5 29.5, 19.8 24.8 C24.8 21.5, 26.8 19.2, 26.2 16.6 C25.7 14.3, 23.2 13.4, 21.1 14.8 C19.5 15.8, 19.5 18.2, 18.2 20.2 C16.2 22.8, 11.8 22.5, 11 19 Z"
            fill={`url(#${gradId})`}
            stroke="#8e5407"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M11 19 C9.5 10.5, 16.5 5.5, 25 6 C33.5 6.5, 38 12, 36.5 19.5 C35 26, 26.5 30.5, 20.5 35.5 L34.5 35.5 C38 35.5, 39.5 39.5, 37.5 42.5 C36 44.8, 33 45.5, 28.5 45.5 L12.5 45.5 C8.5 45.5, 6.2 42.5, 7 38.5 C7.8 34, 12.5 29.5, 19.8 24.8 C24.8 21.5, 26.8 19.2, 26.2 16.6 C25.7 14.3, 23.2 13.4, 21.1 14.8 C19.5 15.8, 19.5 18.2, 18.2 20.2 C16.2 22.8, 11.8 22.5, 11 19 Z"
            fill={`url(#${innerGradId})`}
          />
          {/* Glossy foil specular highlights */}
          <path
            d="M14.5 13.5 C16.5 9.2, 21.5 7.8, 27.5 8.5"
            fill="none"
            stroke={`url(#${sheenId})`}
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <path
            d="M12.5 37.5 C16 32.5, 21.5 28.8, 27 25.2"
            fill="none"
            stroke="#fff7cb"
            strokeOpacity="0.65"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <path
            d="M16 41.2 L32.2 41.2"
            fill="none"
            stroke="#fff6c2"
            strokeOpacity="0.55"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          {/* Subtle foil seam crease */}
          <path
            d="M27.5 19.5 C29.5 20.5, 31 22, 31.8 23.6"
            fill="none"
            stroke="#7c4706"
            strokeOpacity="0.38"
            strokeWidth="1.1"
            strokeLinecap="round"
          />
        </g>

        {/* Second balloon: "6" or "7" */}
        {pair === '26' ? (
          <g transform="translate(42, 1) rotate(6 21 25)">
            <path
              d="M26.5 6.2 C16.5 6, 8.5 14.5, 8 27.2 C7.5 39, 14.2 46, 24 45.8 C33.5 45.5, 39.2 38.8, 38.8 29.8 C38.5 21.8, 32.8 17.5, 25 18 C22.5 18.2, 20.4 19, 19 20.1 C20.2 16.4, 23.4 14.5, 27.5 14.6 C31.2 14.7, 34 12.6, 33.8 9.6 C33.6 7.1, 30.8 6.2, 26.5 6.2 Z M23.5 37 C20.2 37, 18.2 34.8, 18.2 31.5 C18.2 28.4, 20.4 26.4, 23.6 26.4 C26.8 26.4, 28.6 28.4, 28.6 31.6 C28.6 34.8, 26.6 37, 23.5 37 Z"
              fill={`url(#${gradId})`}
              fillRule="evenodd"
              stroke="#8e5407"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <path
              d="M26.5 6.2 C16.5 6, 8.5 14.5, 8 27.2 C7.5 39, 14.2 46, 24 45.8 C33.5 45.5, 39.2 38.8, 38.8 29.8 C38.5 21.8, 32.8 17.5, 25 18 C22.5 18.2, 20.4 19, 19 20.1 C20.2 16.4, 23.4 14.5, 27.5 14.6 C31.2 14.7, 34 12.6, 33.8 9.6 C33.6 7.1, 30.8 6.2, 26.5 6.2 Z M23.5 37 C20.2 37, 18.2 34.8, 18.2 31.5 C18.2 28.4, 20.4 26.4, 23.6 26.4 C26.8 26.4, 28.6 28.4, 28.6 31.6 C28.6 34.8, 26.6 37, 23.5 37 Z"
              fill={`url(#${innerGradId})`}
              fillRule="evenodd"
            />
            <path
              d="M12.5 22 C13 13.8, 17.8 9.2, 25 8.5"
              fill="none"
              stroke={`url(#${sheenId})`}
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <path
              d="M32 23.5 C34.5 25.8, 35.8 29.2, 35.2 33.5"
              fill="none"
              stroke="#fff7cb"
              strokeOpacity="0.6"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path
              d="M15 39.5 C17.8 42.2, 21.5 43.2, 25.8 42.8"
              fill="none"
              stroke="#7c4706"
              strokeOpacity="0.34"
              strokeWidth="1.1"
              strokeLinecap="round"
            />
          </g>
        ) : (
          <g transform="translate(42, 1) rotate(6 21 25)">
            <path
              d="M10.5 6.5 L34.5 6.5 C38.5 6.5, 40.5 10.2, 38.5 14.5 L24.5 42.5 C23 45.2, 20 46, 17 45.5 C13.5 44.8, 12.2 41.2, 13.8 37.8 L24.8 16.2 L10.5 16.2 C7 16.2, 5.2 13.8, 5.5 10.8 C5.8 8, 7.6 6.5, 10.5 6.5 Z"
              fill={`url(#${gradId})`}
              stroke="#8e5407"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <path
              d="M10.5 6.5 L34.5 6.5 C38.5 6.5, 40.5 10.2, 38.5 14.5 L24.5 42.5 C23 45.2, 20 46, 17 45.5 C13.5 44.8, 12.2 41.2, 13.8 37.8 L24.8 16.2 L10.5 16.2 C7 16.2, 5.2 13.8, 5.5 10.8 C5.8 8, 7.6 6.5, 10.5 6.5 Z"
              fill={`url(#${innerGradId})`}
            />
            <path
              d="M9.8 9.8 L32.2 9.8"
              fill="none"
              stroke={`url(#${sheenId})`}
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <path
              d="M32.8 15 L20.2 38.8"
              fill="none"
              stroke="#fff7cb"
              strokeOpacity="0.65"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path
              d="M25.5 14.8 L28.5 16.5"
              fill="none"
              stroke="#7c4706"
              strokeOpacity="0.35"
              strokeWidth="1.1"
              strokeLinecap="round"
            />
          </g>
        )}
      </g>
    </svg>
  );
};

interface ConfettiDot {
  x: string;
  y: string;
  dx: string;
  dy: string;
  rot: string;
  color: string;
  shape: 'rect' | 'dot';
}

const DOODLE_CONFETTI: ConfettiDot[] = [
  { x: '44%', y: '18%', dx: '-16px', dy: '-13px', rot: '-35deg', color: '#2563eb', shape: 'rect' },
  { x: '52%', y: '14%', dx: '-9px', dy: '-16px', rot: '25deg', color: '#ef4444', shape: 'dot' },
  { x: '61%', y: '12%', dx: '3px', dy: '-16px', rot: '42deg', color: '#f59e0b', shape: 'rect' },
  { x: '70%', y: '16%', dx: '13px', dy: '-13px', rot: '-28deg', color: '#16a34a', shape: 'rect' },
  { x: '78%', y: '28%', dx: '17px', dy: '-4px', rot: '50deg', color: '#3b82f6', shape: 'dot' },
  { x: '44%', y: '58%', dx: '-15px', dy: '9px', rot: '30deg', color: '#f59e0b', shape: 'dot' },
  { x: '55%', y: '68%', dx: '-7px', dy: '12px', rot: '-40deg', color: '#16a34a', shape: 'rect' },
  { x: '67%', y: '66%', dx: '11px', dy: '11px', rot: '22deg', color: '#ef4444', shape: 'rect' },
  { x: '76%', y: '54%', dx: '16px', dy: '6px', rot: '-30deg', color: '#2563eb', shape: 'dot' },
];

interface NewYearDoodleLogoProps {
  size: 'md' | 'lg' | 'xl';
  iconSizeClass: string;
  textSizeClass: string;
  fullLogoHeightClass: string;
}

/**
 * Google Doodle-style 2-day New Year's Eve 2026 -> 2027 logo animation.
 * Keeps the exact same footprint, height, and alt/brand semantics as the normal logo
 * so layout, UI, header height, and Search Console/SEO are completely unaffected.
 */
export const NewYearDoodleLogo: React.FC<NewYearDoodleLogoProps> = ({
  size,
  iconSizeClass,
  textSizeClass,
  fullLogoHeightClass,
}) => {
  const uid = React.useId().replace(/:/g, '');
  const balloonSizeClass =
    size === 'xl'
      ? 'w-[104px] h-[64px]'
      : size === 'lg'
        ? 'w-[80px] h-[49px]'
        : 'w-[62px] h-[38px] sm:w-[68px] sm:h-[42px]';

  const socialLetters = ['S', 'o', 'c', 'i', 'a', 'l'];
  const indiaLetters = ['I', 'n', 'd', 'i', 'a'];

  return (
    <span
      className={`si-doodle-root relative inline-flex items-center gap-1.5 sm:gap-2 shrink-0 overflow-visible ${fullLogoHeightClass}`}
      aria-label="SocialIndia"
    >
      {/* Play icon gently nudges & tilts during the balloon pop */}
      <span className="si-doodle-icon relative inline-flex shrink-0">
        <img
          src="/socialindia-icon.png"
          alt="SocialIndia"
          className={`${iconSizeClass} object-contain shrink-0 drop-shadow-xs`}
          draggable={false}
        />
      </span>

      {/* Wordmark letters stay crisp & aligned at rest, playfully bounce aside as gold 26->27 pops */}
      <span
        className={`si-doodle-wordmark tracking-[-0.025em] ${textSizeClass} inline-flex items-center leading-none select-none`}
        aria-hidden="true"
      >
        <span className="inline-flex items-center text-[#0d1526] dark:text-white">
          {socialLetters.map((ch, idx) => (
            <span
              key={`s-${idx}`}
              className={`si-doodle-letter si-doodle-left-${idx} inline-block`}
            >
              {ch}
            </span>
          ))}
        </span>
        <span className="inline-flex items-center text-[#235DE5] dark:text-[#3b82f6]">
          {indiaLetters.map((ch, idx) => (
            <span
              key={`i-${idx}`}
              className={`si-doodle-letter si-doodle-right-${idx} inline-block`}
            >
              {ch}
            </span>
          ))}
        </span>
      </span>

      {/* Center gold foil balloon "26" -> flips into "27" (strictly inside logo bounds) */}
      <span
        className={`si-doodle-balloons pointer-events-none absolute left-[62%] top-1/2 -translate-x-1/2 -translate-y-1/2 ${balloonSizeClass} z-10`}
        style={{ perspective: '320px' }}
        aria-hidden="true"
      >
        <span className="si-doodle-26 absolute inset-0 block">
          <GoldFoilPair pair="26" uid={uid} />
        </span>
        <span className="si-doodle-27 absolute inset-0 block">
          <GoldFoilPair pair="27" uid={uid} />
        </span>
      </span>

      {/* Tiny confetti burst strictly around the balloons when 26 flips to 27 */}
      <span className="pointer-events-none absolute inset-0 overflow-visible z-20" aria-hidden="true">
        {DOODLE_CONFETTI.map((dot, i) => (
          <span
            key={i}
            className="si-doodle-confetti absolute block"
            style={{
              left: dot.x,
              top: dot.y,
              width: dot.shape === 'rect' ? '4.5px' : '3.5px',
              height: dot.shape === 'rect' ? '2.5px' : '3.5px',
              borderRadius: dot.shape === 'rect' ? '1px' : '9999px',
              backgroundColor: dot.color,
              ['--si-dx' as string]: dot.dx,
              ['--si-dy' as string]: dot.dy,
              ['--si-rot' as string]: dot.rot,
            }}
          />
        ))}
      </span>
    </span>
  );
};
