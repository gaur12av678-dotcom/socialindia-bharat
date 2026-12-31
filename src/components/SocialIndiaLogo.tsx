import React from 'react';
import { SantaCap, useChristmasActive } from './ChristmasCelebration';
import { NewYearDoodleLogo, useNewYearDoodleActive } from './NewYearDoodleLogo';

interface SocialIndiaLogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showText?: boolean;
  onClick?: () => void;
  forceWhiteText?: boolean;
}

export const SocialIndiaLogo: React.FC<SocialIndiaLogoProps> = ({ 
  className = '', 
  size = 'md',
  showText = true,
  onClick,
  forceWhiteText = false
}) => {
  const isChristmas = useChristmasActive();
  const isNewYearDoodle = useNewYearDoodleActive();

  const iconSizes = {
    sm: 'w-6 h-6',
    md: 'w-7.5 h-7.5 sm:w-8 sm:h-8',
    lg: 'w-9 h-9 sm:w-10 sm:h-10',
    xl: 'w-12 h-12 sm:w-14 sm:h-14'
  };

  const fullLogoHeights = {
    sm: 'h-10',
    md: 'h-11 sm:h-12',
    lg: 'h-14 sm:h-16',
    xl: 'h-20 sm:h-24'
  };

  const textSizes = {
    sm: 'text-base font-extrabold',
    md: 'text-[19px] sm:text-[20px] font-extrabold',
    lg: 'text-2xl font-extrabold',
    xl: 'text-4xl font-extrabold'
  };

  const iconCapClass = {
    sm: 'w-[18px] h-[14px] -top-[7px] -left-[4px]',
    md: 'w-[22px] h-[17px] -top-[9px] -left-[5px]',
    lg: 'w-[28px] h-[21px] -top-[11px] -left-[6px]',
    xl: 'w-[38px] h-[28px] -top-[15px] -left-[8px]',
  };

  return (
    <div 
      onClick={onClick}
      className={`flex items-center gap-2 select-none group overflow-visible ${onClick ? 'cursor-pointer' : ''} ${className}`}
    >
      {showText && !forceWhiteText ? (
        !isChristmas && isNewYearDoodle && size !== 'sm' ? (
          <NewYearDoodleLogo
            size={size}
            iconSizeClass={iconSizes[size]}
            textSizeClass={textSizes[size]}
            fullLogoHeightClass={fullLogoHeights[size]}
          />
        ) : (
        <>
          {/* Light mode: official full uncropped transparent logo */}
          <span className="relative inline-flex shrink-0 dark:hidden overflow-visible">
            <img
              src="/socialindia-logo.png"
              alt="SocialIndia"
              className={`${fullLogoHeights[size]} w-auto object-contain shrink-0 transition-transform duration-200 group-hover:scale-[1.02] active:scale-95`}
              draggable={false}
            />
            {isChristmas && (
              <SantaCap
                className="absolute z-10 w-[16%] h-auto"
                style={{ left: '5%', top: '-4%', transform: 'rotate(-16deg)' }}
              />
            )}
          </span>
          {/* Dark mode: balanced icon + high-contrast wordmark */}
          <div className="hidden dark:flex items-center gap-2 overflow-visible">
            <span className="relative inline-flex shrink-0 overflow-visible">
              <img 
                src="/socialindia-icon.png"
                alt="SocialIndia"
                className={`${iconSizes[size]} object-contain shrink-0 transition-transform duration-200 group-hover:scale-105 active:scale-95 drop-shadow-xs`}
                draggable={false}
              />
              {isChristmas && (
                <SantaCap
                  className={`absolute z-10 ${iconCapClass[size]}`}
                  style={{ transform: 'rotate(-18deg)' }}
                />
              )}
            </span>
            <span className={`tracking-tight ${textSizes[size]} flex items-center leading-none select-none`}>
              <span className="text-white">Social</span>
              <span className="text-[#3b82f6]">India</span>
            </span>
          </div>
        </>
        )
      ) : (
        <>
          {/* Official SocialIndia Logo Icon */}
          <span className="relative inline-flex shrink-0 overflow-visible">
            <img 
              src="/socialindia-icon.png"
              alt="SocialIndia"
              className={`${iconSizes[size]} object-contain shrink-0 transition-transform duration-200 group-hover:scale-105 active:scale-95 drop-shadow-xs`}
              draggable={false}
            />
            {isChristmas && (
              <SantaCap
                className={`absolute z-10 ${iconCapClass[size]}`}
                style={{ transform: 'rotate(-18deg)' }}
              />
            )}
          </span>

          {showText && (
            <span 
              className={`tracking-tight ${textSizes[size]} flex items-center leading-none select-none`}
            >
              <span 
                style={{ color: forceWhiteText ? '#ffffff' : undefined }}
                className={forceWhiteText ? 'text-white' : 'text-slate-900 dark:text-white'}
              >
                Social
              </span>
              <span 
                style={{ color: forceWhiteText ? '#93C5FD' : undefined }}
                className={forceWhiteText ? 'text-[#93C5FD]' : 'text-[#235DE5] dark:text-[#3b82f6]'}
              >
                India
              </span>
            </span>
          )}
        </>
      )}
    </div>
  );
};
