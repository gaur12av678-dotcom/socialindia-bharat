import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, PlaySquare, Clock, User as UserIcon } from 'lucide-react';
import { Video, User } from '../types';
import { RichText, parseTimestampToSeconds } from './RichText';
import { UserAvatar } from './UserAvatar';
import { formatSubscribers, formatDuration } from '../utils/videoUtils';
import { isUserVerified } from '../utils/userUtils';

export interface ParsedChapter {
  seconds: number;
  timeLabel: string;
  title: string;
}

const CHAPTER_LINE_REGEX = /^\s*(?:\[|\()?(?<time>(?:\d{1,2}:)?\d{1,2}:\d{2})(?:\]|\))?\s*(?:[-–—:|•]\s*)?(?<title>.+?)\s*$/;

export function parseChaptersFromDescription(description?: string): ParsedChapter[] {
  if (!description) return [];
  const chapters: ParsedChapter[] = [];
  const seen = new Set<number>();

  for (const line of description.split(/\r?\n/)) {
    const match = line.match(CHAPTER_LINE_REGEX);
    if (!match?.groups) continue;
    const timeLabel = match.groups.time.trim();
    const title = match.groups.title.trim();
    if (!title || title.length > 90) continue;
    const seconds = parseTimestampToSeconds(timeLabel);
    if (Number.isNaN(seconds) || seen.has(seconds)) continue;
    seen.add(seconds);
    chapters.push({ seconds, timeLabel, title });
  }

  return chapters.length >= 2 ? chapters.sort((a, b) => a.seconds - b.seconds) : [];
}

function formatCompactStat(count: number): string {
  const n = Math.max(0, Number(count) || 0);
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return n.toLocaleString();
}

interface VideoDescriptionProps {
  mode: 'sheet' | 'inline';
  video: Video;
  creator: User | null;
  isHindi: boolean;
  isExpanded?: boolean;
  onToggleExpand?: (next: boolean) => void;
  isOpen?: boolean;
  topOffsetPx?: number;
  onClose?: () => void;
  formatLocalizedViews: (count: number) => string;
  onTimestampClick: (seconds: number) => void;
  onNavigateCreator: () => void;
  onNavigateCategory: (category: string) => void;
  onNavigateTag: (tag: string) => void;
}

export const VideoDescription: React.FC<VideoDescriptionProps> = ({
  mode,
  video,
  creator,
  isHindi,
  isExpanded = false,
  onToggleExpand,
  isOpen = false,
  topOffsetPx = 240,
  onClose,
  formatLocalizedViews,
  onTimestampClick,
  onNavigateCreator,
  onNavigateCategory,
  onNavigateTag,
}) => {
  const isSheet = mode === 'sheet';
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartYRef = useRef<number | null>(null);

  const chapters = useMemo(
    () => parseChaptersFromDescription(video.description),
    [video.description]
  );

  const creatorVerified = Boolean(isUserVerified(creator));
  const followersLabel = creator
    ? isHindi
      ? `${formatSubscribers(creator.followersCount).replace(/followers?|subscribers?/i, '').trim()} फ़ॉलोअर्स`
      : formatSubscribers(creator.followersCount)
    : isHindi
    ? '0 फ़ॉलोअर्स'
    : '0 followers';

  const dateObj = video.createdAt ? new Date(video.createdAt) : null;
  const hasValidDate = Boolean(dateObj && !Number.isNaN(dateObj.getTime()));

  const fullFormattedDate = video.isLive
    ? isHindi
      ? 'लाइव प्रसारण जारी है'
      : 'Streaming live'
    : hasValidDate && dateObj
    ? dateObj.toLocaleDateString(isHindi ? 'hi-IN' : 'en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : isHindi
    ? 'अभी-अभी'
    : 'Just now';

  const shortMonthDay = hasValidDate && dateObj
    ? dateObj.toLocaleDateString(isHindi ? 'hi-IN' : 'en-US', {
        day: 'numeric',
        month: 'short',
      })
    : '—';

  const yearLabel = hasValidDate && dateObj ? String(dateObj.getFullYear()) : '';

  const hasDescription = Boolean(video.description && video.description.trim().length > 0);
  const isLongDescription = Boolean(
    video.description && (video.description.length > 180 || video.description.split(/\r?\n/).length > 3)
  );

  // Lock body scroll & close on Escape while mobile description sheet is open
  useEffect(() => {
    if (!isSheet || !isOpen) {
      setDragOffsetY(0);
      setIsDragging(false);
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isSheet, isOpen, onClose]);

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    dragStartYRef.current = e.clientY;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || dragStartYRef.current === null) return;
    const delta = e.clientY - dragStartYRef.current;
    setDragOffsetY(delta > 0 ? delta : 0);
  };

  const handleHeaderPointerUp = () => {
    if (!isDragging) return;
    setIsDragging(false);
    dragStartYRef.current = null;
    if (dragOffsetY > 90) {
      setDragOffsetY(0);
      onClose?.();
    } else {
      setDragOffsetY(0);
    }
  };

  const handleCreatorTap = () => {
    if (isSheet) onClose?.();
    onNavigateCreator();
  };

  const handleCategoryTap = (cat: string) => {
    if (isSheet) onClose?.();
    onNavigateCategory(cat);
  };

  const handleTagTap = (tag: string) => {
    if (isSheet) onClose?.();
    onNavigateTag(tag);
  };

  const renderChapters = () => {
    if (chapters.length === 0) return null;
    return (
      <div className="pt-4 border-t border-black/[0.08] dark:border-white/[0.1] space-y-2.5">
        <div className="flex items-center gap-1.5 text-[13.5px] font-semibold text-[#0f0f0f] dark:text-[#f1f1f1]">
          <Clock className="w-4 h-4 text-[#606060] dark:text-[#aaaaaa]" />
          <span>{isHindi ? 'चैप्टर्स' : 'Chapters'}</span>
          <span className="text-[12px] font-normal text-[#606060] dark:text-[#aaaaaa] tabular-nums">
            {chapters.length}
          </span>
        </div>

        <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06] rounded-xl bg-white/80 dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.08] overflow-hidden">
          {chapters.map((ch) => (
            <button
              key={ch.seconds}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTimestampClick(ch.seconds);
              }}
              className="w-full px-3 py-2.5 flex items-center gap-3 text-left hover:bg-black/[0.04] dark:hover:bg-white/[0.06] active:bg-black/[0.07] transition-colors cursor-pointer"
            >
              <span className="text-[12px] font-semibold tabular-nums text-[#065fd4] dark:text-[#3ea6ff] bg-blue-50 dark:bg-[#065fd4]/15 px-2 py-0.5 rounded shrink-0">
                {ch.timeLabel || formatDuration(ch.seconds)}
              </span>
              <span className="text-[13px] font-medium text-[#0f0f0f] dark:text-[#f1f1f1] truncate">
                {ch.title}
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  };

  const renderCreatorFooter = () => (
    <div className="pt-4 border-t border-black/[0.08] dark:border-white/[0.1] space-y-3">
      <div className="flex items-center gap-3">
        <UserAvatar
          uid={video.creatorId}
          fallbackPhotoURL={video.creatorPhotoURL}
          fallbackDisplayName={video.creatorDisplayName}
          size="md"
          onClick={handleCreatorTap}
          className="w-10 h-10 rounded-full shrink-0 cursor-pointer"
        />
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={handleCreatorTap}
            className="text-[14.5px] font-semibold text-[#0f0f0f] dark:text-white hover:underline flex items-center gap-1.5 min-w-0 cursor-pointer text-left"
          >
            <span className="truncate">
              {video.creatorDisplayName || video.creatorUsername || 'Creator'}
            </span>
            {creatorVerified && (
              <span
                className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white"
                title="Verified Creator"
              >
                <svg className="h-2.5 w-2.5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="m5 12.5 4.2 4.2L19 7" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            )}
          </button>
          <p className="text-[12px] text-[#606060] dark:text-[#aaaaaa] tabular-nums truncate">
            {followersLabel}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleCreatorTap}
          className="flex-1 sm:flex-none h-9 px-4 rounded-full border border-black/15 dark:border-white/20 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-[13px] font-semibold text-[#0f0f0f] dark:text-[#f1f1f1] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
        >
          <PlaySquare className="w-4 h-4" />
          <span>{isHindi ? 'वीडियो' : 'Videos'}</span>
        </button>
        <button
          type="button"
          onClick={handleCreatorTap}
          className="flex-1 sm:flex-none h-9 px-4 rounded-full border border-black/15 dark:border-white/20 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-[13px] font-semibold text-[#0f0f0f] dark:text-[#f1f1f1] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
        >
          <UserIcon className="w-4 h-4" />
          <span>{isHindi ? 'चैनल देखें' : 'About'}</span>
        </button>
      </div>
    </div>
  );

  // ========================================================
  // MODE 1: MOBILE YOUTUBE-STYLE DOCKED DESCRIPTION SHEET
  // ========================================================
  if (isSheet) {
    if (!isOpen || typeof document === 'undefined') return null;

    const clampedTop = Math.max(180, Math.min(topOffsetPx, Math.round(window.innerHeight * 0.48)));

    return createPortal(
      <div
        className="md:hidden fixed inset-x-0 bottom-0 z-[130] flex flex-col bg-white dark:bg-[#0f0f0f] text-[#0f0f0f] dark:text-[#f1f1f1] shadow-[0_-8px_32px_rgba(0,0,0,0.28)] dark:shadow-[0_-8px_32px_rgba(0,0,0,0.65)] border-t border-black/10 dark:border-white/10"
        style={{
          top: `${clampedTop}px`,
          transform: dragOffsetY > 0 ? `translateY(${dragOffsetY}px)` : undefined,
          transition: isDragging ? 'none' : 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        role="dialog"
        aria-modal="true"
        aria-label={isHindi ? 'विवरण' : 'Description'}
      >
        {/* Drag Handle + Header */}
        <div
          onPointerDown={handleHeaderPointerDown}
          onPointerMove={handleHeaderPointerMove}
          onPointerUp={handleHeaderPointerUp}
          onPointerCancel={handleHeaderPointerUp}
          className="shrink-0 px-4 pt-2 pb-2.5 border-b border-black/[0.08] dark:border-white/[0.08] space-y-2 select-none touch-none bg-white dark:bg-[#0f0f0f]"
        >
          <div className="flex justify-center">
            <div className="w-10 h-1 rounded-full bg-black/20 dark:bg-white/25" />
          </div>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[19px] font-bold tracking-tight text-[#0f0f0f] dark:text-white leading-none">
              {isHindi ? 'विवरण' : 'Description'}
            </h3>
            <button
              type="button"
              onClick={onClose}
              aria-label={isHindi ? 'बंद करें' : 'Close description'}
              className="min-w-[40px] min-h-[40px] -mr-1.5 rounded-full flex items-center justify-center text-[#0f0f0f] dark:text-[#f1f1f1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" strokeWidth={2} />
            </button>
          </div>
        </div>

        {/* Scrollable Sheet Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-4">
          {/* Video Title */}
          <h2 className="text-[17px] font-bold leading-[1.35] text-[#0f0f0f] dark:text-white break-words">
            {video.title}
          </h2>

          {/* Compact Creator Row */}
          <button
            type="button"
            onClick={handleCreatorTap}
            className="flex items-center gap-2.5 text-left cursor-pointer active:opacity-80"
          >
            <UserAvatar
              uid={video.creatorId}
              fallbackPhotoURL={video.creatorPhotoURL}
              fallbackDisplayName={video.creatorDisplayName}
              size="xs"
              className="w-6 h-6 rounded-full shrink-0"
            />
            <span className="text-[13px] font-semibold text-[#0f0f0f] dark:text-[#f1f1f1] truncate">
              {video.creatorDisplayName || video.creatorUsername || 'Creator'}
            </span>
            {creatorVerified && (
              <span className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white">
                <svg className="h-2.5 w-2.5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="m5 12.5 4.2 4.2L19 7" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            )}
          </button>

          {/* YouTube-Style 3-Column Stats Strip */}
          <div className="grid grid-cols-3 gap-2 py-2.5 border-y border-black/[0.08] dark:border-white/[0.08] text-center tabular-nums">
            <div>
              <p className="text-[17px] font-bold text-[#0f0f0f] dark:text-white leading-tight">
                {formatCompactStat(video.likesCount || 0)}
              </p>
              <p className="text-[11.5px] text-[#606060] dark:text-[#aaaaaa] mt-0.5">
                {isHindi ? 'लाइक्स' : 'Likes'}
              </p>
            </div>
            <div>
              <p className="text-[17px] font-bold text-[#0f0f0f] dark:text-white leading-tight">
                {formatCompactStat(video.viewsCount || 0)}
              </p>
              <p className="text-[11.5px] text-[#606060] dark:text-[#aaaaaa] mt-0.5">
                {video.isLive ? (isHindi ? 'देख रहे हैं' : 'Watching') : (isHindi ? 'व्यूज़' : 'Views')}
              </p>
            </div>
            <div>
              <p className={`text-[17px] font-bold leading-tight ${video.isLive ? 'text-red-600 dark:text-red-400' : 'text-[#0f0f0f] dark:text-white'}`}>
                {video.isLive ? (isHindi ? 'लाइव' : 'LIVE') : shortMonthDay}
              </p>
              <p className="text-[11.5px] text-[#606060] dark:text-[#aaaaaa] mt-0.5">
                {video.isLive ? (isHindi ? 'प्रसारण' : 'Now') : yearLabel || (isHindi ? 'प्रकाशित' : 'Published')}
              </p>
            </div>
          </div>

          {/* Description Body Card */}
          <div className="p-3.5 rounded-xl bg-[#f2f2f2] dark:bg-[#212121] space-y-2.5">
            {(video.category || (video.tags && video.tags.length > 0)) && (
              <div className="flex flex-wrap gap-x-2 gap-y-1 text-[13px] font-medium">
                {video.category && (
                  <button
                    type="button"
                    onClick={() => handleCategoryTap(video.category)}
                    className="text-[#065fd4] dark:text-[#3ea6ff] hover:underline cursor-pointer"
                  >
                    #{video.category}
                  </button>
                )}
                {video.tags?.map((tag, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleTagTap(tag)}
                    className="text-[#065fd4] dark:text-[#3ea6ff] hover:underline cursor-pointer"
                  >
                    #{tag}
                  </button>
                ))}
              </div>
            )}

            <div className="text-[13.5px] text-[#0f0f0f] dark:text-[#f1f1f1] leading-[1.6] whitespace-pre-wrap break-words">
              {hasDescription ? (
                <RichText text={video.description} onTimestampClick={onTimestampClick} />
              ) : (
                <p className="text-[#606060] dark:text-[#aaaaaa] italic">
                  {isHindi ? 'इस वीडियो के लिए कोई विवरण नहीं दिया गया है।' : 'No description provided for this video.'}
                </p>
              )}
            </div>
          </div>

          {/* Real Chapters (only if 2+ timestamp lines exist) */}
          {renderChapters()}

          {/* Creator Channel Footer */}
          {renderCreatorFooter()}
        </div>
      </div>,
      document.body
    );
  }

  // ========================================================
  // MODE 2: DESKTOP YOUTUBE-STYLE EXPANDABLE DESCRIPTION BOX
  // ========================================================
  return (
    <div
      onClick={() => {
        if (!isExpanded) onToggleExpand?.(true);
      }}
      role={!isExpanded ? 'button' : undefined}
      tabIndex={!isExpanded ? 0 : undefined}
      onKeyDown={(e) => {
        if (!isExpanded && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onToggleExpand?.(true);
        }
      }}
      aria-expanded={isExpanded}
      className={`hidden md:block p-3.5 sm:p-4 rounded-xl bg-[#f2f2f2] dark:bg-[#212121] transition-colors space-y-2 ${
        !isExpanded ? 'hover:bg-[#e5e5e5] dark:hover:bg-[#2c2c2c] cursor-pointer' : ''
      }`}
    >
      {/* Metadata Header Line (Views · Date · Category / Hashtags) */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13.5px] leading-snug">
        {video.isLive ? (
          <span className="text-red-600 dark:text-red-400 font-semibold inline-flex items-center gap-1.5 tabular-nums">
            <span className="w-1.5 h-1.5 rounded-full bg-red-600 animate-pulse" />
            {formatLocalizedViews(video.viewsCount || 0)} {isHindi ? 'लाइव देख रहे हैं' : 'watching now'}
          </span>
        ) : (
          <span className="font-semibold text-[#0f0f0f] dark:text-[#f1f1f1] tabular-nums">
            {formatLocalizedViews(video.viewsCount || 0)}
          </span>
        )}
        <span className="font-semibold text-[#0f0f0f] dark:text-[#f1f1f1]">
          {fullFormattedDate}
        </span>
        {video.category && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleCategoryTap(video.category);
            }}
            className="font-medium text-[#065fd4] dark:text-[#3ea6ff] hover:underline cursor-pointer"
          >
            #{video.category}
          </button>
        )}
        {video.tags?.slice(0, isExpanded ? video.tags.length : 3).map((tag, idx) => (
          <button
            key={idx}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleTagTap(tag);
            }}
            className="font-medium text-[#065fd4] dark:text-[#3ea6ff] hover:underline cursor-pointer"
          >
            #{tag}
          </button>
        ))}
      </div>

      {/* Description Content */}
      <div className="text-[14px] text-[#0f0f0f] dark:text-[#f1f1f1] leading-[1.6] break-words">
        {hasDescription ? (
          isExpanded ? (
            <div className="whitespace-pre-wrap">
              <RichText text={video.description} onTimestampClick={onTimestampClick} />
            </div>
          ) : (
            <div className="space-y-1">
              <div className="line-clamp-3 whitespace-pre-wrap">
                <RichText text={video.description} onTimestampClick={onTimestampClick} />
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleExpand?.(true);
                }}
                className="text-[13.5px] font-semibold text-[#0f0f0f] dark:text-white hover:underline cursor-pointer"
              >
                {isHindi ? '...और' : '...more'}
              </button>
            </div>
          )
        ) : (
          <p className="text-[#606060] dark:text-[#aaaaaa] italic text-[13.5px]">
            {isHindi ? 'इस वीडियो के लिए कोई विवरण नहीं दिया गया है।' : 'No description provided for this video.'}
          </p>
        )}
      </div>

      {/* Expanded-only: Real Chapters + Creator Footer + Show less */}
      {isExpanded && (
        <div className="space-y-4 pt-1">
          {renderChapters()}
          {renderCreatorFooter()}

          {(isLongDescription || chapters.length > 0 || hasDescription) && (
            <div className="pt-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleExpand?.(false);
                }}
                className="text-[13.5px] font-semibold text-[#0f0f0f] dark:text-white hover:underline cursor-pointer"
              >
                {isHindi ? 'कम दिखाएं' : 'Show less'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
