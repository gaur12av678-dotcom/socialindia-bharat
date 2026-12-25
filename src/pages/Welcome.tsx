import React from 'react';
import { ChevronRight, Globe } from 'lucide-react';
import { useRouter } from '../hooks/useRouter';
import { useTranslation } from '../i18n';
import { SantaCap, useChristmasActive } from '../components/ChristmasCelebration';
import heartSunsetImg from '../assets/images/welcome_heart_sunset_1797226075217.webp?inline';
import friendsSelfieImg from '../assets/images/welcome_friends_selfie_1797226075509.webp?inline';
import mountainOverlookImg from '../assets/images/welcome_mountain_overlook_1797226075210.webp?inline';
import phoneOceanImg from '../assets/images/welcome_phone_ocean_1797226077894.webp?inline';
import portraitPeaceImg from '../assets/images/welcome_portrait_peace_1797226078170.webp?inline';
import beachSmileyImg from '../assets/images/welcome_beach_smiley_1797226077753.webp?inline';

interface CollageTileProps {
  src: string;
  alt: string;
  aspectClass: string;
  radiusClass: string;
  gradientClass: string;
}

const CollageTile: React.FC<CollageTileProps> = ({
  src,
  alt,
  aspectClass,
  radiusClass,
  gradientClass,
}) => (
  <div
    className={`group relative w-full overflow-hidden ${aspectClass} ${radiusClass} ${gradientClass} ring-1 ring-white/80 dark:ring-white/10 shadow-[0_12px_28px_-10px_rgba(15,23,42,0.18)] dark:shadow-[0_14px_30px_-10px_rgba(0,0,0,0.65)]`}
  >
    <img
      src={src}
      alt={alt}
      loading="eager"
      decoding="sync"
      fetchPriority="high"
      referrerPolicy="no-referrer"
      draggable={false}
      className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
    />
  </div>
);

const WelcomePlayMark: React.FC<{ className?: string }> = ({ className = 'w-13 h-13' }) => {
  const isChristmas = useChristmasActive();
  return (
    <span className="relative inline-flex shrink-0 overflow-visible">
      <svg
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className={`${className} shrink-0 drop-shadow-[0_8px_18px_rgba(11,87,208,0.35)]`}
      >
        <defs>
          <linearGradient id="siWelcomeMarkGrad" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1670f0" />
            <stop offset="100%" stopColor="#0847b2" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#siWelcomeMarkGrad)" />
        <path
          d="M25.5 21.2c0-1.65 1.8-2.67 3.22-1.82l16.95 10.14a2.12 2.12 0 0 1 0 3.64L28.72 43.3c-1.42.85-3.22-.17-3.22-1.82V21.2Z"
          fill="#ffffff"
        />
      </svg>
      {isChristmas && (
        <SantaCap
          className="absolute -top-[14px] -left-[9px] w-[36px] h-[27px] sm:w-[40px] sm:h-[30px] z-10"
          style={{ transform: 'rotate(-18deg)' }}
        />
      )}
    </span>
  );
};

const WelcomeCollage: React.FC<{ variant: 'mobile' | 'desktop' }> = ({ variant }) => {
  const gapClass = variant === 'mobile' ? 'gap-2.5' : 'gap-4';

  return (
    <div
      aria-hidden="true"
      className={`grid grid-cols-3 items-center ${gapClass} select-none`}
    >
      {/* Left Column */}
      <div className={`flex flex-col ${gapClass}`}>
        <CollageTile
          src={heartSunsetImg}
          alt="Creator framing golden mountain sunset"
          aspectClass={variant === 'mobile' ? 'aspect-[4/2.9]' : 'aspect-[4/3]'}
          radiusClass="rounded-[20px] sm:rounded-[22px] rounded-tl-[12px] rounded-tr-[28px]"
          gradientClass="bg-gradient-to-br from-amber-200 to-orange-300 dark:from-amber-950 dark:to-slate-900"
        />
        <CollageTile
          src={mountainOverlookImg}
          alt="Traveler overlooking misty valley peaks"
          aspectClass={variant === 'mobile' ? 'aspect-[4/3.9]' : 'aspect-[3/3.6]'}
          radiusClass="rounded-[20px] sm:rounded-[22px] rounded-bl-[14px] rounded-br-[26px]"
          gradientClass="bg-gradient-to-br from-sky-200 to-indigo-300 dark:from-slate-800 dark:to-indigo-950"
        />
      </div>

      {/* Center Column (staggered vertically for organic editorial rhythm) */}
      <div className={`flex flex-col ${gapClass} translate-y-1.5 sm:translate-y-4`}>
        <CollageTile
          src={phoneOceanImg}
          alt="Capturing coastal sunset waves on mobile"
          aspectClass={variant === 'mobile' ? 'aspect-[3/3.6]' : 'aspect-[3/4]'}
          radiusClass="rounded-[20px] sm:rounded-[22px] rounded-tl-[26px] rounded-br-[24px]"
          gradientClass="bg-gradient-to-br from-rose-200 to-indigo-300 dark:from-slate-900 dark:to-purple-950"
        />
        <CollageTile
          src={beachSmileyImg}
          alt="Smiley face drawn in golden sunset sand"
          aspectClass={variant === 'mobile' ? 'aspect-[4/3.3]' : 'aspect-[4/3.3]'}
          radiusClass="rounded-[20px] sm:rounded-[22px] rounded-tr-[26px] rounded-bl-[24px]"
          gradientClass="bg-gradient-to-br from-amber-200 to-sky-200 dark:from-amber-950 dark:to-slate-900"
        />
      </div>

      {/* Right Column */}
      <div className={`flex flex-col ${gapClass}`}>
        <CollageTile
          src={friendsSelfieImg}
          alt="Friends taking an outdoor group selfie"
          aspectClass={variant === 'mobile' ? 'aspect-[4/3.1]' : 'aspect-[4/3.1]'}
          radiusClass="rounded-[20px] sm:rounded-[22px] rounded-tr-[12px] rounded-bl-[26px]"
          gradientClass="bg-gradient-to-br from-sky-200 to-emerald-200 dark:from-sky-950 dark:to-slate-900"
        />
        <CollageTile
          src={portraitPeaceImg}
          alt="Smiling creator flashing a peace sign outdoors"
          aspectClass={variant === 'mobile' ? 'aspect-[3/3.6]' : 'aspect-[3/3.8]'}
          radiusClass="rounded-[20px] sm:rounded-[22px] rounded-tl-[26px] rounded-br-[14px]"
          gradientClass="bg-gradient-to-br from-emerald-200 to-violet-200 dark:from-emerald-950 dark:to-slate-900"
        />
      </div>
    </div>
  );
};

export const WelcomePage: React.FC = () => {
  const { navigate } = useRouter();
  const { isHindi, language, setLanguage } = useTranslation();

  const handleGetStarted = () => {
    navigate('signin');
  };

  const handleCreateAccount = () => {
    navigate('create-account');
  };

  const toggleLanguage = () => {
    setLanguage(language === 'hi' ? 'en' : 'hi');
  };

  return (
    <div className="relative min-h-[100dvh] w-full overflow-x-hidden bg-gradient-to-b from-[#eff5fd] via-[#f7faff] to-[#ebf2ff] dark:from-[#090d16] dark:via-[#0d1424] dark:to-[#080c14] text-[#0f172a] dark:text-slate-100 font-['Plus_Jakarta_Sans',sans-serif] flex flex-col">
      {/* Subtle Ambient Light Wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-[540px] h-[360px] rounded-full bg-blue-400/10 dark:bg-blue-500/10 blur-3xl" />
        <div className="absolute bottom-0 right-0 w-[420px] h-[320px] rounded-full bg-sky-300/15 dark:bg-indigo-600/10 blur-3xl" />
      </div>

      {/* Subtle Language Toggle */}
      <div className="relative z-20 flex justify-end px-4 pt-2 sm:px-8 sm:pt-5">
        <button
          type="button"
          onClick={toggleLanguage}
          aria-label={isHindi ? 'Switch language to English' : 'भाषा हिन्दी में बदलें'}
          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 rounded-full text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
        >
          <Globe className="w-3.5 h-3.5 text-[#0b57d0] dark:text-[#60a5fa]" />
          <span>{isHindi ? 'English' : 'हिन्दी'}</span>
        </button>
      </div>

      {/* MOBILE / COMPACT PORTRAIT VIEW (< md): Matches Reference Layout */}
      <main className="relative z-10 flex-1 flex flex-col justify-center gap-6 sm:gap-8 md:hidden w-full max-w-[440px] mx-auto px-4 pb-6 pt-1">
        {/* Top Organic Bento Collage */}
        <div className="w-full">
          <WelcomeCollage variant="mobile" />
        </div>

        {/* Bottom Brand Lockup + Hero Copy + CTA + Legal */}
        <div className="w-full flex flex-col items-center text-center">
          {/* SocialIndia Play Emblem + Wordmark */}
          <div className="flex items-center justify-center gap-3 mb-3.5 select-none">
            <WelcomePlayMark className="w-12 h-12 sm:w-14 sm:h-14" />
            <span className="text-[30px] sm:text-[32px] font-extrabold tracking-tight leading-none flex items-center">
              <span className="text-[#0f172a] dark:text-white">Social</span>
              <span className="text-[#2563eb] dark:text-[#3b82f6]">India</span>
            </span>
          </div>

          {/* Headline */}
          <h1 className="text-[29px] sm:text-[34px] font-extrabold tracking-tight text-[#0f172a] dark:text-white leading-[1.14]">
            {isHindi ? 'बाहर निकलें. जुड़ें.' : 'Get Out. Get Social.'}
          </h1>

          {/* Subtitle */}
          <p className="mt-2 text-[14.5px] sm:text-base font-medium text-slate-600 dark:text-slate-300 leading-snug max-w-[360px]">
            {isHindi
              ? 'खोजें. जुड़ें. साझा करें. एक साथ भारत को जानें।'
              : 'Explore. Connect. Share. Discover India Together.'}
          </p>

          {/* Primary Pill CTA Button */}
          <div className="w-full mt-5">
            <button
              type="button"
              onClick={handleGetStarted}
              className="si-welcome-cta-btn relative w-full h-14 rounded-full bg-blue-600 hover:bg-blue-700 text-white font-bold text-[17px] tracking-tight shadow-[0_12px_26px_-6px_rgba(11,87,208,0.48)] active:scale-[0.985] transition-transform flex items-center justify-center cursor-pointer touch-manipulation select-none"
            >
              <span>{isHindi ? 'शुरू करें' : 'Get Started'}</span>
              <ChevronRight className="w-5 h-5 stroke-[2.6] absolute right-6" />
            </button>
          </div>

          {/* Legal Notice */}
          <p className="mt-4 text-[12px] sm:text-[12.5px] leading-relaxed text-slate-600 dark:text-slate-400 max-w-[330px]">
            {isHindi ? (
              <>
                जारी रखकर, आप हमारी{' '}
                <button
                  type="button"
                  onClick={() => navigate('privacy')}
                  className="font-semibold text-[#0b57d0] dark:text-[#60a5fa] underline underline-offset-2 cursor-pointer"
                >
                  गोपनीयता नीति
                </button>{' '}
                और{' '}
                <button
                  type="button"
                  onClick={() => navigate('terms')}
                  className="font-semibold text-[#0b57d0] dark:text-[#60a5fa] underline underline-offset-2 cursor-pointer"
                >
                  सेवा की शर्तों
                </button>{' '}
                से सहमत होते हैं।
              </>
            ) : (
              <>
                By continuing, you agree to our{' '}
                <button
                  type="button"
                  onClick={() => navigate('privacy')}
                  className="font-semibold text-[#0b57d0] dark:text-[#60a5fa] underline underline-offset-2 cursor-pointer"
                >
                  Privacy Policy
                </button>{' '}
                and{' '}
                <button
                  type="button"
                  onClick={() => navigate('terms')}
                  className="font-semibold text-[#0b57d0] dark:text-[#60a5fa] underline underline-offset-2 cursor-pointer"
                >
                  Terms of Service
                </button>
                .
              </>
            )}
          </p>
        </div>
      </main>

      {/* DESKTOP / WEB / TABLET SPLIT VIEW (>= md): Centered Full-Viewport Editorial Split */}
      <main className="relative z-10 hidden md:grid md:grid-cols-12 md:items-center md:content-center md:gap-8 lg:gap-12 xl:gap-16 flex-1 w-full max-w-7xl mx-auto px-6 lg:px-10 xl:px-12 pb-10 pt-2">
        {/* Left Column: Brand Lockup, Hero Statement, CTA & Legal */}
        <div className="md:col-span-5 flex flex-col items-start text-left">
          <div className="flex items-center gap-3 lg:gap-3.5 mb-5 lg:mb-7 select-none">
            <WelcomePlayMark className="w-12 h-12 lg:w-14 lg:h-14" />
            <span className="text-[30px] lg:text-[36px] font-extrabold tracking-tight leading-none flex items-center">
              <span className="text-[#0f172a] dark:text-white">Social</span>
              <span className="text-[#2563eb] dark:text-[#3b82f6]">India</span>
            </span>
          </div>

          <h1 className="text-[38px] lg:text-[48px] xl:text-[54px] font-extrabold tracking-tight text-[#0f172a] dark:text-white leading-[1.08]">
            {isHindi ? 'बाहर निकलें. जुड़ें.' : 'Get Out. Get Social.'}
          </h1>

          <p className="mt-3.5 lg:mt-4 text-base lg:text-lg font-medium text-slate-600 dark:text-slate-300 leading-relaxed max-w-md">
            {isHindi
              ? 'खोजें. जुड़ें. साझा करें. एक साथ भारत को जानें — वीडियो, क्लिप्स और कम्युनिटी पोस्ट देखने के लिए साइन इन करें।'
              : 'Explore. Connect. Share. Discover India Together. Sign in to watch videos, short clips, and follow your favorite creators.'}
          </p>

          <div className="mt-8 w-full max-w-sm space-y-3.5">
            <button
              type="button"
              onClick={handleGetStarted}
              className="si-welcome-cta-btn relative w-full h-14 rounded-full bg-blue-600 hover:bg-blue-700 text-white font-bold text-[17px] tracking-tight shadow-[0_14px_30px_-8px_rgba(11,87,208,0.48)] active:scale-[0.985] transition-transform flex items-center justify-center cursor-pointer touch-manipulation select-none"
            >
              <span>{isHindi ? 'शुरू करें' : 'Get Started'}</span>
              <ChevronRight className="w-5 h-5 stroke-[2.6] absolute right-6" />
            </button>

            <div className="flex items-center justify-between px-2 text-sm text-slate-600 dark:text-slate-400">
              <span>{isHindi ? 'नए उपयोगकर्ता हैं?' : 'New to SocialIndia?'}</span>
              <button
                type="button"
                onClick={handleCreateAccount}
                className="font-semibold text-[#0b57d0] dark:text-[#60a5fa] hover:underline cursor-pointer"
              >
                {isHindi ? 'खाता बनाएं' : 'Create an account'}
              </button>
            </div>
          </div>

          <p className="mt-8 text-xs leading-relaxed text-slate-500 dark:text-slate-400 max-w-sm">
            {isHindi ? (
              <>
                जारी रखकर, आप हमारी{' '}
                <button
                  type="button"
                  onClick={() => navigate('privacy')}
                  className="font-semibold text-[#0b57d0] dark:text-[#60a5fa] underline underline-offset-2 cursor-pointer"
                >
                  गोपनीयता नीति
                </button>{' '}
                और{' '}
                <button
                  type="button"
                  onClick={() => navigate('terms')}
                  className="font-semibold text-[#0b57d0] dark:text-[#60a5fa] underline underline-offset-2 cursor-pointer"
                >
                  सेवा की शर्तों
                </button>{' '}
                से सहमत होते हैं।
              </>
            ) : (
              <>
                By continuing, you agree to our{' '}
                <button
                  type="button"
                  onClick={() => navigate('privacy')}
                  className="font-semibold text-[#0b57d0] dark:text-[#60a5fa] underline underline-offset-2 cursor-pointer"
                >
                  Privacy Policy
                </button>{' '}
                and{' '}
                <button
                  type="button"
                  onClick={() => navigate('terms')}
                  className="font-semibold text-[#0b57d0] dark:text-[#60a5fa] underline underline-offset-2 cursor-pointer"
                >
                  Terms of Service
                </button>
                .
              </>
            )}
          </p>
        </div>

        {/* Right Column: Editorial Bento Collage Showcase */}
        <div className="md:col-span-7 flex items-center justify-center">
          <div className="w-full max-w-[660px]">
            <WelcomeCollage variant="desktop" />
          </div>
        </div>
      </main>
    </div>
  );
};
