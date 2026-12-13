import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Film, PlaySquare, X } from 'lucide-react';

export interface MediaActionMenuItem {
  id: string;
  label: string;
  sublabel?: string;
  icon: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  tone?: 'default' | 'accent' | 'positive' | 'danger';
  dividerBefore?: boolean;
}

export interface MediaActionMenuPreview {
  title: string;
  subtitle?: string;
  thumbnailUrl?: string;
  isShort?: boolean;
}

interface MediaActionMenuProps {
  isOpen: boolean;
  onClose: () => void;
  anchorRef: React.RefObject<HTMLElement | null>;
  items: MediaActionMenuItem[];
  media?: MediaActionMenuPreview;
  cancelLabel?: string;
  ariaLabel?: string;
}

const POPOVER_WIDTH = 248;
const VIEWPORT_MARGIN = 12;

export const MediaActionMenu: React.FC<MediaActionMenuProps> = ({
  isOpen,
  onClose,
  anchorRef,
  items,
  media,
  cancelLabel = 'Cancel',
  ariaLabel = 'Options menu',
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [thumbFailed, setThumbFailed] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; ready: boolean }>({
    top: 0,
    left: 0,
    ready: false,
  });

  useEffect(() => {
    setThumbFailed(false);
  }, [media?.thumbnailUrl, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const updateViewport = () => {
      setIsMobile(window.innerWidth < 768);
    };
    updateViewport();
    window.addEventListener('resize', updateViewport);
    return () => window.removeEventListener('resize', updateViewport);
  }, [isOpen]);

  // Compute clamped desktop popover position anchored to trigger button
  useLayoutEffect(() => {
    if (!isOpen || isMobile) {
      setCoords((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }

    const computePosition = () => {
      const anchorEl = anchorRef.current;
      const menuEl = menuRef.current;
      if (!anchorEl) return;

      const anchorRect = anchorEl.getBoundingClientRect();
      const menuWidth = menuEl?.offsetWidth || POPOVER_WIDTH;
      const estimatedHeight = menuEl?.offsetHeight || Math.min(380, items.length * 44 + 24);

      const spaceBelow = window.innerHeight - anchorRect.bottom - VIEWPORT_MARGIN;
      const spaceAbove = anchorRect.top - VIEWPORT_MARGIN;

      let top: number;
      if (spaceBelow >= estimatedHeight || spaceBelow >= spaceAbove) {
        top = Math.min(
          window.innerHeight - estimatedHeight - VIEWPORT_MARGIN,
          anchorRect.bottom + 6
        );
      } else {
        top = Math.max(VIEWPORT_MARGIN, anchorRect.top - estimatedHeight - 6);
      }

      // Prefer right-aligned to anchor, clamped inside viewport
      let left = anchorRect.right - menuWidth;
      if (left < VIEWPORT_MARGIN) {
        left = Math.min(
          window.innerWidth - menuWidth - VIEWPORT_MARGIN,
          anchorRect.left
        );
      }
      left = Math.max(VIEWPORT_MARGIN, Math.min(left, window.innerWidth - menuWidth - VIEWPORT_MARGIN));

      setCoords({ top, left, ready: true });
    };

    computePosition();
    const rafId = window.requestAnimationFrame(computePosition);

    const handleReposition = () => computePosition();
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [isOpen, isMobile, anchorRef, items.length]);

  // Escape & outside-click listeners
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (menuRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onClose();
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [isOpen, onClose, anchorRef]);

  // Prevent background scrolling while mobile bottom sheet is open
  useEffect(() => {
    if (!isOpen || !isMobile) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, isMobile]);

  if (!isOpen || typeof document === 'undefined') return null;

  const getToneClasses = (tone: MediaActionMenuItem['tone'] = 'default') => {
    switch (tone) {
      case 'danger':
        return {
          row: 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/12 active:bg-rose-100/80 dark:active:bg-rose-500/20',
          iconWrap: 'bg-rose-50 dark:bg-rose-500/12 text-rose-600 dark:text-rose-400',
          iconInline: 'text-rose-600 dark:text-rose-400',
        };
      case 'positive':
        return {
          row: 'text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50/70 dark:hover:bg-emerald-500/10 active:bg-emerald-100/70',
          iconWrap: 'bg-emerald-50 dark:bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
          iconInline: 'text-emerald-600 dark:text-emerald-400',
        };
      case 'accent':
        return {
          row: 'text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.07] active:bg-slate-200/70 dark:active:bg-white/[0.12]',
          iconWrap: 'bg-blue-50 dark:bg-blue-500/12 text-blue-600 dark:text-blue-400',
          iconInline: 'text-blue-600 dark:text-blue-400',
        };
      default:
        return {
          row: 'text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.07] active:bg-slate-200/70 dark:active:bg-white/[0.12]',
          iconWrap: 'bg-slate-100 dark:bg-white/[0.07] text-slate-700 dark:text-slate-200',
          iconInline: 'text-slate-600 dark:text-slate-300',
        };
    }
  };

  if (isMobile) {
    return createPortal(
      <div
        className="fixed inset-0 z-[150] flex items-end justify-center"
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        onTouchStart={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
      >
        {/* Backdrop */}
        <div className="fixed inset-0 bg-black/55 backdrop-blur-[2px] animate-in fade-in duration-150" />

        {/* Mobile Bottom Sheet */}
        <div
          ref={menuRef}
          onClick={(e) => e.stopPropagation()}
          className="relative z-10 w-full max-w-lg max-h-[82dvh] flex flex-col bg-white dark:bg-[#16181f] text-slate-900 dark:text-slate-100 rounded-t-3xl border-t border-slate-200/80 dark:border-white/10 shadow-[0_-18px_48px_-12px_rgba(0,0,0,0.35)] overflow-hidden animate-in slide-in-from-bottom-6 duration-200 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          {/* Grab Handle */}
          <div className="pt-2.5 pb-1.5 flex justify-center shrink-0">
            <span className="w-10 h-1 rounded-full bg-slate-300 dark:bg-white/20" />
          </div>

          {/* Media Preview Header */}
          {media && (
            <div className="px-4 py-2.5 border-b border-slate-100 dark:border-white/[0.08] flex items-center gap-3 shrink-0">
              <div
                className={`relative rounded-xl overflow-hidden bg-slate-100 dark:bg-white/[0.06] shrink-0 border border-slate-200/70 dark:border-white/10 ${
                  media.isShort ? 'w-10 h-13' : 'w-14 h-9'
                }`}
              >
                {media.thumbnailUrl && !thumbFailed ? (
                  <img
                    src={media.thumbnailUrl}
                    alt={media.title}
                    referrerPolicy="no-referrer"
                    onError={() => setThumbFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-400 dark:text-slate-500">
                    {media.isShort ? <Film className="w-4 h-4" /> : <PlaySquare className="w-4 h-4" />}
                  </div>
                )}
              </div>

              <div className="flex-1 min-w-0">
                <p className="text-[13.5px] font-semibold text-slate-900 dark:text-white line-clamp-2 leading-snug">
                  {media.title}
                </p>
                {media.subtitle && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {media.subtitle}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label={cancelLabel}
                className="w-9 h-9 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] shrink-0 cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Action Rows */}
          <div className="flex-1 overflow-y-auto px-2 py-2 space-y-0.5">
            {items.map((item) => {
              const tone = getToneClasses(item.tone);
              return (
                <React.Fragment key={item.id}>
                  {item.dividerBefore && (
                    <div className="h-px bg-slate-100 dark:bg-white/[0.08] mx-3 my-1.5" />
                  )}
                  <button
                    type="button"
                    disabled={item.disabled}
                    onClick={(e) => {
                      e.stopPropagation();
                      item.onClick();
                    }}
                    className={`w-full min-h-[48px] px-3 py-2 rounded-2xl flex items-center gap-3.5 text-left transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${tone.row}`}
                  >
                    <span
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${tone.iconWrap}`}
                    >
                      {item.icon}
                    </span>
                    <span className="flex-1 min-w-0 text-[14px] font-medium truncate">
                      {item.label}
                    </span>
                    {item.sublabel && (
                      <span className="text-xs text-slate-400 dark:text-slate-500 font-medium tabular-nums shrink-0">
                        {item.sublabel}
                      </span>
                    )}
                  </button>
                </React.Fragment>
              );
            })}
          </div>

          {/* Bottom Cancel Action */}
          <div className="px-4 pt-1.5 pb-1 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              className="w-full min-h-[46px] rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.12] text-slate-800 dark:text-slate-100 text-sm font-semibold transition-colors cursor-pointer active:scale-[0.99]"
            >
              {cancelLabel}
            </button>
          </div>
        </div>
      </div>,
      document.body
    );
  }

  // Desktop: Viewport-Clamped Floating Popover
  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={ariaLabel}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        top: `${coords.top}px`,
        left: `${coords.left}px`,
        width: `${POPOVER_WIDTH}px`,
        opacity: coords.ready ? 1 : 0,
      }}
      className="fixed z-[150] bg-white dark:bg-[#191c24] border border-slate-200/90 dark:border-white/10 rounded-2xl shadow-[0_16px_44px_-12px_rgba(0,0,0,0.22)] dark:shadow-[0_22px_52px_-12px_rgba(0,0,0,0.72)] py-1.5 transition-opacity duration-100"
    >
      {items.map((item) => {
        const tone = getToneClasses(item.tone);
        return (
          <React.Fragment key={item.id}>
            {item.dividerBefore && (
              <div className="h-px bg-slate-100 dark:bg-white/[0.08] mx-3 my-1" />
            )}
            <button
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={(e) => {
                e.stopPropagation();
                item.onClick();
              }}
              className={`w-[calc(100%-0.75rem)] mx-1.5 min-h-[40px] px-2.5 py-2 rounded-xl flex items-center gap-3 text-left transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${tone.row}`}
            >
              <span className={`w-5 h-5 flex items-center justify-center shrink-0 ${tone.iconInline}`}>
                {item.icon}
              </span>
              <span className="flex-1 min-w-0 text-[13px] font-medium truncate">
                {item.label}
              </span>
              {item.sublabel && (
                <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium tabular-nums shrink-0">
                  {item.sublabel}
                </span>
              )}
            </button>
          </React.Fragment>
        );
      })}
    </div>,
    document.body
  );
};
