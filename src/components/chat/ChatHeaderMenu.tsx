import React, { useEffect, useRef, useState } from 'react';
import {
  Search,
  Info,
  Link2,
  Share2,
  Pin,
  PinOff,
  Palette,
  BookmarkPlus,
  Trash2,
  X,
  Check,
  Bell,
  BellOff,
  Upload,
  ExternalLink,
  Image as ImageIcon,
  HardDrive,
  UsersRound,
  ChevronRight,
  ArrowLeft,
  Download,
  UserX,
} from 'lucide-react';
import { ChatMessage, ChatSession } from '../../types';
import { UserAvatar } from '../UserAvatar';
import { sealLocalJson, unsealLocalJson } from '../../utils/messageCrypto';

export interface ChatUserPrefs {
  pinnedIds: string[];
  mutedIds: string[];
  shortcutIds: string[];
  backgrounds: Record<string, string>; // chatId -> presetId or 'custom:<dataUrl>', '__default__' for global
}

const DEFAULT_PREFS: ChatUserPrefs = {
  pinnedIds: [],
  mutedIds: [],
  shortcutIds: [],
  backgrounds: {},
};

const prefsStorageKey = (uid: string) => `si_chat_prefs_${uid}`;

export function loadChatPrefs(uid: string): ChatUserPrefs {
  if (!uid || typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = localStorage.getItem(prefsStorageKey(uid));
    if (!raw) return DEFAULT_PREFS;
    const parsed = unsealLocalJson<Partial<ChatUserPrefs>>(`chat_prefs_${uid}`, raw);
    return {
      pinnedIds: Array.isArray(parsed?.pinnedIds) ? parsed.pinnedIds : [],
      mutedIds: Array.isArray(parsed?.mutedIds) ? parsed.mutedIds : [],
      shortcutIds: Array.isArray(parsed?.shortcutIds) ? parsed.shortcutIds : [],
      backgrounds: parsed?.backgrounds && typeof parsed.backgrounds === 'object' ? parsed.backgrounds : {},
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveChatPrefs(uid: string, prefs: ChatUserPrefs): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    localStorage.setItem(prefsStorageKey(uid), sealLocalJson(`chat_prefs_${uid}`, prefs));
  } catch {
    // Ignore storage quota errors
  }
}

// Subtle vector doodle pattern SVG (inspired by Image 1 & 2)
const DOODLE_SVG = encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="24" cy="24" r="9"/><path d="M70 18 l6 12 h-12 z"/><path d="M126 20 c6-6 14 2 8 10 c-6 6-14-2-8-10 z"/><rect x="18" y="70" width="16" height="16" rx="4" transform="rotate(15 26 78)"/><path d="M76 74 q10-12 20 0 q-10 12-20 0 z"/><path d="M126 72 c8 0 12 8 6 14 c-6 6-14 0-12-8"/><path d="M24 128 l4 8 l8 2 l-6 6 l2 8 l-8-4 l-8 4 l2-8 l-6-6 l8-2 z"/><circle cx="84" cy="132" r="10"/><path d="M124 126 h18 v14 h-18 z"/></svg>`
);

const DOODLE_SVG_DARK_STROKE = encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160" fill="none" stroke="rgba(15,23,42,0.06)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="24" cy="24" r="9"/><path d="M70 18 l6 12 h-12 z"/><path d="M126 20 c6-6 14 2 8 10 c-6 6-14-2-8-10 z"/><rect x="18" y="70" width="16" height="16" rx="4" transform="rotate(15 26 78)"/><path d="M76 74 q10-12 20 0 q-10 12-20 0 z"/><path d="M126 72 c8 0 12 8 6 14 c-6 6-14 0-12-8"/><path d="M24 128 l4 8 l8 2 l-6 6 l2 8 l-8-4 l-8 4 l2-8 l-6-6 l8-2 z"/><circle cx="84" cy="132" r="10"/><path d="M124 126 h18 v14 h-18 z"/></svg>`
);

export interface ChatBgPreset {
  id: string;
  name: string;
  hindiName: string;
  swatchClass: string;
  boardClass: string;
  swatchBgColor?: string;
  boardBgColor?: string;
  gradientCss?: string;
  patternUrl?: string;
}

export const CHAT_BG_PRESETS: ChatBgPreset[] = [
  {
    id: 'default',
    name: 'Classic',
    hindiName: 'क्लासिक',
    swatchClass: 'bg-[#f4f6f9] dark:bg-[#0b0e14]',
    boardClass: 'bg-[#f4f6f9] dark:bg-[#0b0e14]',
  },
  {
    id: 'doodle_dark',
    name: 'Arattai Doodle',
    hindiName: 'डूडल डार्क',
    swatchClass: 'bg-[#121214]',
    boardClass: 'bg-[#111214]',
    swatchBgColor: '#121214',
    boardBgColor: '#111214',
    patternUrl: `url("data:image/svg+xml,${DOODLE_SVG}")`,
  },
  {
    id: 'doodle_light',
    name: 'Light Doodle',
    hindiName: 'डूडल लाइट',
    swatchClass: 'bg-[#f4f1ea]',
    boardClass: 'bg-[#f4f1ea]',
    swatchBgColor: '#f4f1ea',
    boardBgColor: '#f4f1ea',
    patternUrl: `url("data:image/svg+xml,${DOODLE_SVG_DARK_STROKE}")`,
  },
  {
    id: 'ember',
    name: 'Warm Saffron',
    hindiName: 'केसरिया',
    swatchClass: 'bg-[#431407]',
    boardClass: 'bg-[#2a1006]',
    swatchBgColor: '#431407',
    boardBgColor: '#2a1006',
    gradientCss: 'linear-gradient(135deg, #9a3412 0%, #431407 52%, #1c0a04 100%)',
    patternUrl: `url("data:image/svg+xml,${DOODLE_SVG}")`,
  },
  {
    id: 'ocean',
    name: 'Midnight Ocean',
    hindiName: 'नीला सागर',
    swatchClass: 'bg-[#0c2744]',
    boardClass: 'bg-[#0b1b2e]',
    swatchBgColor: '#0c2744',
    boardBgColor: '#0b1b2e',
    gradientCss: 'linear-gradient(135deg, #0369a1 0%, #0c2744 52%, #09111e 100%)',
    patternUrl: `url("data:image/svg+xml,${DOODLE_SVG}")`,
  },
  {
    id: 'emerald',
    name: 'Forest Green',
    hindiName: 'हरा जंगल',
    swatchClass: 'bg-[#06382b]',
    boardClass: 'bg-[#08221b]',
    swatchBgColor: '#06382b',
    boardBgColor: '#08221b',
    gradientCss: 'linear-gradient(135deg, #047857 0%, #06382b 52%, #061714 100%)',
    patternUrl: `url("data:image/svg+xml,${DOODLE_SVG}")`,
  },
  {
    id: 'royal',
    name: 'Royal Indigo',
    hindiName: 'रॉयल इंडिगो',
    swatchClass: 'bg-[#2e1654]',
    boardClass: 'bg-[#1c1033]',
    swatchBgColor: '#2e1654',
    boardBgColor: '#1c1033',
    gradientCss: 'linear-gradient(135deg, #5b21b6 0%, #2e1654 52%, #130b24 100%)',
    patternUrl: `url("data:image/svg+xml,${DOODLE_SVG}")`,
  },
];

function buildLayeredBgStyle(
  preset: ChatBgPreset,
  mode: 'swatch' | 'board'
): React.CSSProperties | undefined {
  const bgColor = mode === 'swatch' ? preset.swatchBgColor : preset.boardBgColor;
  const tileSize = mode === 'swatch' ? '100px 100px' : '160px 160px';

  if (preset.patternUrl && preset.gradientCss) {
    return {
      backgroundColor: bgColor,
      backgroundImage: `${preset.patternUrl}, ${preset.gradientCss}`,
      backgroundRepeat: 'repeat, no-repeat',
      backgroundSize: `${tileSize}, 100% 100%`,
    };
  }
  if (preset.patternUrl) {
    return {
      backgroundColor: bgColor,
      backgroundImage: preset.patternUrl,
      backgroundRepeat: 'repeat',
      backgroundSize: tileSize,
    };
  }
  if (preset.gradientCss) {
    return {
      backgroundColor: bgColor,
      backgroundImage: preset.gradientCss,
      backgroundRepeat: 'no-repeat',
      backgroundSize: '100% 100%',
    };
  }
  return bgColor ? { backgroundColor: bgColor } : undefined;
}

export function resolveChatBoardBackground(bgValue?: string): {
  className: string;
  style?: React.CSSProperties;
} {
  if (!bgValue || bgValue === 'default') {
    return { className: 'bg-[#f4f6f9] dark:bg-[#0b0e14]' };
  }
  if (bgValue.startsWith('custom:')) {
    const imgUrl = bgValue.slice(7);
    return {
      className: 'bg-slate-900',
      style: {
        backgroundColor: '#0f172a',
        backgroundImage: `linear-gradient(rgba(0,0,0,0.28), rgba(0,0,0,0.28)), url("${imgUrl}")`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      },
    };
  }
  const preset = CHAT_BG_PRESETS.find((p) => p.id === bgValue);
  if (!preset) {
    return { className: 'bg-[#f4f6f9] dark:bg-[#0b0e14]' };
  }
  return {
    className: preset.boardClass,
    style: buildLayeredBgStyle(preset, 'board'),
  };
}

interface ChatThreeDotMenuProps {
  isOpen: boolean;
  onClose: () => void;
  toggleButtonRef: React.RefObject<HTMLButtonElement | null>;
  contextAnchor?: { x: number; y: number } | null;
  isGroup: boolean;
  isOfficialCommunity?: boolean;
  isPocket: boolean;
  isPinned: boolean;
  isMuted: boolean;
  hasShortcut: boolean;
  isHindi: boolean;
  onSearch: () => void;
  onOpenInfo: () => void;
  onCopyLink: () => void;
  onShare: () => void;
  onTogglePin: () => void;
  onToggleMute: () => void;
  onOpenBackground: () => void;
  onToggleShortcut: () => void;
  onClearHistory?: () => void;
  isBlocked?: boolean;
  onToggleBlock?: () => void;
  autoSavePhotos?: boolean;
  onToggleAutoSavePhotos?: () => void;
}

export const ChatThreeDotMenu: React.FC<ChatThreeDotMenuProps> = ({
  isOpen,
  onClose,
  toggleButtonRef,
  contextAnchor,
  isGroup,
  isOfficialCommunity = false,
  isPocket,
  isPinned,
  isMuted,
  hasShortcut,
  isHindi,
  onSearch,
  onOpenInfo,
  onCopyLink,
  onShare,
  onTogglePin,
  onToggleMute,
  onOpenBackground,
  onToggleShortcut,
  onClearHistory,
  isBlocked = false,
  onToggleBlock,
  autoSavePhotos = true,
  onToggleAutoSavePhotos,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [showMoreSubmenu, setShowMoreSubmenu] = useState(false);

  const clampedContextStyle: React.CSSProperties | undefined =
    contextAnchor && typeof window !== 'undefined'
      ? {
          position: 'fixed',
          left: Math.max(8, Math.min(contextAnchor.x, window.innerWidth - 236)),
          top: Math.max(8, Math.min(contextAnchor.y, window.innerHeight - 330)),
          right: 'auto',
        }
      : undefined;

  useEffect(() => {
    if (!isOpen) {
      setShowMoreSubmenu(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        (!toggleButtonRef.current || !toggleButtonRef.current.contains(target))
      ) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isOpen, onClose, toggleButtonRef]);

  if (!isOpen) return null;

  // 1) GROUP / CHANNEL 3-DOT MENU
  if (isGroup) {
    const groupItems = [
      {
        id: 'search',
        label: isHindi ? 'खोजें' : 'Search',
        icon: <Search className="w-4 h-4 opacity-70" />,
        onClick: () => {
          onClose();
          onSearch();
        },
      },
      {
        id: 'info',
        label: isOfficialCommunity
          ? (isHindi ? 'कम्युनिटी जानकारी' : 'Community info')
          : (isHindi ? 'चैनल / ग्रुप जानकारी' : 'Channel info'),
        icon: <Info className="w-4 h-4 opacity-70" />,
        onClick: () => {
          onClose();
          onOpenInfo();
        },
      },
      {
        id: 'copy',
        label: isOfficialCommunity
          ? (isHindi ? 'कम्युनिटी लिंक कॉपी करें' : 'Copy community link')
          : (isHindi ? 'चैनल लिंक कॉपी करें' : 'Copy channel link'),
        icon: <Link2 className="w-4 h-4 opacity-70" />,
        onClick: () => {
          onClose();
          onCopyLink();
        },
      },
      {
        id: 'share',
        label: isHindi ? 'शेयर करें' : 'Share',
        icon: <Share2 className="w-4 h-4 opacity-70" />,
        onClick: () => {
          onClose();
          onShare();
        },
      },
      {
        id: 'pin',
        label: isPinned
          ? isOfficialCommunity
            ? (isHindi ? 'कम्युनिटी अनपिन करें' : 'Unpin community')
            : (isHindi ? 'चैनल अनपिन करें' : 'Unpin channel')
          : isOfficialCommunity
            ? (isHindi ? 'कम्युनिटी पिन करें' : 'Pin community')
            : (isHindi ? 'चैनल पिन करें' : 'Pin channel'),
        icon: isPinned ? (
          <PinOff className="w-4 h-4 text-blue-600 dark:text-blue-400" />
        ) : (
          <Pin className="w-4 h-4 opacity-70" />
        ),
        onClick: () => {
          onClose();
          onTogglePin();
        },
      },
      {
        id: 'bg',
        label: isHindi ? 'चैट बैकग्राउंड' : 'Chat background',
        icon: <Palette className="w-4 h-4 opacity-70" />,
        onClick: () => {
          onClose();
          onOpenBackground();
        },
      },
      {
        id: 'shortcut',
        label: hasShortcut
          ? isHindi
            ? 'शॉर्टकट हटाएं'
            : 'Remove shortcut'
          : isHindi
          ? 'शॉर्टकट जोड़ें'
          : 'Add shortcut',
        icon: <BookmarkPlus className={`w-4 h-4 ${hasShortcut ? 'text-blue-600 dark:text-blue-400' : 'opacity-70'}`} />,
        onClick: () => {
          onClose();
          onToggleShortcut();
        },
      },
      ...(onToggleAutoSavePhotos
        ? [
            {
              id: 'autosave',
              label: isHindi
                ? `फ़ोटो ऑटो-सेव: ${autoSavePhotos ? 'चालू' : 'बंद'}`
                : `Auto-save photos: ${autoSavePhotos ? 'ON' : 'OFF'}`,
              icon: (
                <Download
                  className={`w-4 h-4 ${autoSavePhotos ? 'text-emerald-600 dark:text-emerald-400' : 'opacity-70'}`}
                />
              ),
              onClick: () => {
                onClose();
                onToggleAutoSavePhotos();
              },
            },
          ]
        : []),
    ];

    return (
      <div
        ref={menuRef}
        role="menu"
        style={clampedContextStyle}
        className={`z-[90] w-56 rounded-2xl bg-white dark:bg-[#1f2023] border border-slate-200 dark:border-[#32343a] shadow-2xl py-2 text-slate-900 dark:text-white ${
          contextAnchor ? 'wa-context-pop' : 'absolute right-2 top-12 wa-menu-pop'
        }`}
      >
        {groupItems.map((item) => (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            onClick={item.onClick}
            className="w-full px-4 py-2.5 text-left text-[13px] font-semibold flex items-center gap-3 hover:bg-slate-100 dark:hover:bg-white/10 active:scale-[0.98] transition-all cursor-pointer"
          >
            {item.icon}
            <span className="flex-1 truncate">{item.label}</span>
          </button>
        ))}
      </div>
    );
  }

  // 2) NORMAL USER (DM) & POCKET 3-DOT MENU (Matches attached Image 2)
  const normalPrimaryItems = [
    {
      id: 'search',
      label: isHindi ? 'खोजें' : 'Search',
      icon: <Search className="w-4 h-4 opacity-70" />,
      onClick: () => {
        onClose();
        onSearch();
      },
    },
    {
      id: 'pin',
      label: isPinned
        ? isHindi
          ? 'चैट अनपिन करें'
          : 'Unpin chat'
        : isHindi
        ? 'चैट पिन करें'
        : 'Pin chat',
      icon: isPinned ? (
        <PinOff className="w-4 h-4 text-blue-600 dark:text-blue-400" />
      ) : (
        <Pin className="w-4 h-4 opacity-70" />
      ),
      onClick: () => {
        onClose();
        onTogglePin();
      },
    },
    ...(!isPocket
      ? [
          {
            id: 'mute',
            label: isMuted
              ? isHindi
                ? 'म्यूट हटाएं'
                : 'Unmute notifications'
              : isHindi
              ? 'सूचनाएं म्यूट करें'
              : 'Mute notifications',
            icon: isMuted ? (
              <BellOff className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            ) : (
              <Bell className="w-4 h-4 opacity-70" />
            ),
            onClick: () => {
              onClose();
              onToggleMute();
            },
          },
        ]
      : []),
    {
      id: 'bg',
      label: isHindi ? 'चैट बैकग्राउंड' : 'Chat background',
      icon: <Palette className="w-4 h-4 opacity-70" />,
      onClick: () => {
        onClose();
        onOpenBackground();
      },
    },
  ];

  const moreSubmenuItems = [
    {
      id: 'info',
      label: isPocket
        ? isHindi
          ? 'पॉकेट जानकारी'
          : 'Pocket info'
        : isHindi
        ? 'चैट जानकारी'
        : 'Chat info',
      icon: <Info className="w-4 h-4 opacity-70" />,
      onClick: () => {
        onClose();
        onOpenInfo();
      },
    },
    {
      id: 'copy',
      label: isHindi ? 'चैट लिंक कॉपी करें' : 'Copy chat link',
      icon: <Link2 className="w-4 h-4 opacity-70" />,
      onClick: () => {
        onClose();
        onCopyLink();
      },
    },
    {
      id: 'share',
      label: isHindi ? 'शेयर करें' : 'Share',
      icon: <Share2 className="w-4 h-4 opacity-70" />,
      onClick: () => {
        onClose();
        onShare();
      },
    },
    {
      id: 'shortcut',
      label: hasShortcut
        ? isHindi
          ? 'शॉर्टकट हटाएं'
          : 'Remove shortcut'
        : isHindi
        ? 'शॉर्टकट जोड़ें'
        : 'Add shortcut',
      icon: <BookmarkPlus className={`w-4 h-4 ${hasShortcut ? 'text-blue-600 dark:text-blue-400' : 'opacity-70'}`} />,
      onClick: () => {
        onClose();
        onToggleShortcut();
      },
    },
    ...(!isPocket && onToggleAutoSavePhotos
      ? [
          {
            id: 'autosave',
            label: isHindi
              ? `फ़ोटो ऑटो-सेव: ${autoSavePhotos ? 'चालू' : 'बंद'}`
              : `Auto-save photos: ${autoSavePhotos ? 'ON' : 'OFF'}`,
            icon: (
              <Download
                className={`w-4 h-4 ${autoSavePhotos ? 'text-emerald-600 dark:text-emerald-400' : 'opacity-70'}`}
              />
            ),
            onClick: () => {
              onClose();
              onToggleAutoSavePhotos();
            },
          },
        ]
      : []),
  ];

  return (
    <div
      ref={menuRef}
      role="menu"
      style={clampedContextStyle}
      className={`z-[90] w-56 rounded-2xl bg-white dark:bg-[#1f2023] border border-slate-200 dark:border-[#32343a] shadow-2xl py-2 text-slate-900 dark:text-white ${
        contextAnchor ? 'wa-context-pop' : 'absolute right-2 top-12 wa-menu-pop'
      }`}
    >
      {!showMoreSubmenu ? (
        <div key="menu-main" className="wa-submenu-slide">
          {normalPrimaryItems.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              onClick={item.onClick}
              className="w-full px-4 py-2.5 text-left text-[13px] font-semibold flex items-center gap-3 hover:bg-slate-100 dark:hover:bg-white/10 active:scale-[0.98] transition-all cursor-pointer"
            >
              {item.icon}
              <span className="flex-1 truncate">{item.label}</span>
            </button>
          ))}

          <div className="my-1.5 border-t border-slate-200 dark:border-[#34363c]" />

          <button
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            onClick={() => setShowMoreSubmenu(true)}
            className="w-full px-4 py-2.5 text-left text-[13px] font-semibold flex items-center justify-between hover:bg-slate-100 dark:hover:bg-white/10 active:scale-[0.98] transition-all cursor-pointer"
          >
            <span>{isHindi ? 'अधिक' : 'More'}</span>
            <ChevronRight className="w-4 h-4 opacity-70" />
          </button>
        </div>
      ) : (
        <div key="menu-more" className="wa-submenu-slide">
          <button
            type="button"
            onClick={() => setShowMoreSubmenu(false)}
            className="w-full px-4 py-2 text-left text-xs font-black text-slate-500 dark:text-slate-400 flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{isHindi ? 'वापस' : 'More'}</span>
          </button>
          <div className="my-1 border-t border-slate-100 dark:border-[#2e3036]" />

          {moreSubmenuItems.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              onClick={item.onClick}
              className="w-full px-4 py-2.5 text-left text-[13px] font-semibold flex items-center gap-3 hover:bg-slate-100 dark:hover:bg-white/10 active:scale-[0.98] transition-all cursor-pointer"
            >
              {item.icon}
              <span className="flex-1 truncate">{item.label}</span>
            </button>
          ))}

          {!isPocket && onToggleBlock && (
            <>
              <div className="my-1 border-t border-slate-100 dark:border-[#2e3036]" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onClose();
                  onToggleBlock();
                }}
                className="w-full px-4 py-2.5 text-left text-[13px] font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-3 hover:bg-rose-50 dark:hover:bg-rose-950/30 active:scale-[0.98] transition-all cursor-pointer"
              >
                <UserX className="w-4 h-4" />
                <span>
                  {isBlocked
                    ? isHindi ? 'यूज़र अनब्लॉक करें' : 'Unblock user'
                    : isHindi ? 'यूज़र ब्लॉक करें' : 'Block user'}
                </span>
              </button>
            </>
          )}

          {onClearHistory && (
            <>
              <div className="my-1 border-t border-slate-100 dark:border-[#2e3036]" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onClose();
                  onClearHistory();
                }}
                className="w-full px-4 py-2.5 text-left text-[13px] font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-3 hover:bg-rose-50 dark:hover:bg-rose-950/30 active:scale-[0.98] transition-all cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>{isHindi ? 'चैट साफ़ करें' : 'Clear chat history'}</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};

interface ChatBackgroundModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentBg: string;
  onSelectBg: (bgValue: string, applyAll: boolean) => void;
  isHindi: boolean;
}

export const ChatBackgroundModal: React.FC<ChatBackgroundModalProps> = ({
  isOpen,
  onClose,
  currentBg,
  onSelectBg,
  isHindi,
}) => {
  const [applyAll, setApplyAll] = useState(true);
  const bgFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setApplyAll(true);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleUploadWallpaper = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) return;
      const img = new Image();
      img.onload = () => {
        const maxW = 900;
        const scale = Math.min(1, maxW / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
          onSelectBg(`custom:${dataUrl}`, applyAll);
          onClose();
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
    if (bgFileInputRef.current) bgFileInputRef.current.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm wa-backdrop-fade"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#161920] border border-slate-200/80 dark:border-white/[0.08] shadow-2xl overflow-hidden wa-modal-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="px-5 py-4 border-b border-slate-100 dark:border-white/[0.07] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Palette className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {isHindi ? 'चैट बैकग्राउंड चुनें' : 'Chat Background'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer transition-colors"
            aria-label={isHindi ? 'बंद करें' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="p-5 space-y-4">
          <input
            ref={bgFileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleUploadWallpaper}
          />

          <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
            {CHAT_BG_PRESETS.map((preset) => {
              const selected = (currentBg || 'default') === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    onSelectBg(preset.id, applyAll);
                    onClose();
                  }}
                  className="group flex flex-col items-center gap-1.5 cursor-pointer"
                >
                  <div
                    className={`relative w-full aspect-[3/4] rounded-xl border-2 transition-all overflow-hidden ${preset.swatchClass} ${
                      selected
                        ? 'border-blue-600 ring-2 ring-blue-600/25 scale-[1.02]'
                        : 'border-slate-200 dark:border-white/[0.1] hover:border-blue-400'
                    }`}
                    style={buildLayeredBgStyle(preset, 'swatch')}
                  >
                    {selected && (
                      <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center shadow">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 truncate max-w-full">
                    {isHindi ? preset.hindiName : preset.name}
                  </span>
                </button>
              );
            })}

            {/* Custom Photo Wallpaper Button */}
            <button
              type="button"
              onClick={() => bgFileInputRef.current?.click()}
              className="flex flex-col items-center gap-1.5 cursor-pointer"
            >
              <div className="w-full aspect-[3/4] rounded-xl border-2 border-dashed border-blue-500/45 bg-blue-500/[0.06] hover:bg-blue-500/12 text-blue-600 dark:text-blue-400 flex flex-col items-center justify-center gap-1.5 transition-colors">
                <Upload className="w-5 h-5" />
                <ImageIcon className="w-4 h-4 opacity-70" />
              </div>
              <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                {isHindi ? 'अपनी फ़ोटो' : 'Custom'}
              </span>
            </button>
          </div>

          <label className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/[0.06] px-3.5 py-2.5 cursor-pointer">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {isHindi ? 'सभी चैट्स पर लागू करें' : 'Apply to all chats'}
            </span>
            <input
              type="checkbox"
              checked={applyAll}
              onChange={(e) => setApplyAll(e.target.checked)}
              className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
            />
          </label>
        </div>
      </section>
    </div>
  );
};

interface ChatInfoModalProps {
  isOpen: boolean;
  onClose: () => void;
  session: ChatSession;
  messages: ChatMessage[];
  isMuted: boolean;
  isPinned: boolean;
  isHindi: boolean;
  onToggleMute: () => void;
  onTogglePin: () => void;
  onOpenBackground: () => void;
  onClearHistory: () => void;
  onViewProfile?: (username: string) => void;
}

export const ChatInfoModal: React.FC<ChatInfoModalProps> = ({
  isOpen,
  onClose,
  session,
  messages,
  isMuted,
  isPinned,
  isHindi,
  onToggleMute,
  onTogglePin,
  onOpenBackground,
  onClearHistory,
  onViewProfile,
}) => {
  if (!isOpen) return null;

  const mediaCount = messages.filter(
    (m) => m.mediaUrl && (m.mediaType === 'image' || m.mediaType === 'video')
  ).length;
  const stickerGifCount = messages.filter(
    (m) => m.mediaType === 'sticker' || m.mediaType === 'gif'
  ).length;

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm wa-backdrop-fade"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#161920] border border-slate-200/80 dark:border-white/[0.08] shadow-2xl overflow-hidden wa-modal-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="px-5 py-4 border-b border-slate-100 dark:border-white/[0.07] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {session.isPocket
                ? isHindi
                  ? 'पॉकेट जानकारी'
                  : 'Pocket Info'
                : isHindi
                ? 'चैट जानकारी'
                : 'Chat Info'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer transition-colors"
            aria-label={isHindi ? 'बंद करें' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
          <div className="flex flex-col items-center text-center space-y-2">
            {session.isPocket ? (
              <div className="w-20 h-20 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 flex items-center justify-center shadow-sm">
                <HardDrive className="w-9 h-9" />
              </div>
            ) : session.isGroup ? (
              <div className="w-20 h-20 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300 flex items-center justify-center shadow-sm">
                <UsersRound className="w-9 h-9" />
              </div>
            ) : (
              <UserAvatar
                uid={session.userId}
                fallbackPhotoURL={session.photoURL}
                fallbackDisplayName={session.displayName || session.username}
                size="lg"
                className="w-20 h-20"
              />
            )}

            <div className="flex items-center gap-1.5">
              <h4 className="text-base font-bold text-slate-900 dark:text-white">
                {session.displayName}
              </h4>
              {session.isVerified && (
                <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-blue-600 text-white">
                  <Check className="h-2.5 w-2.5 text-white" stroke="#ffffff" strokeWidth={3.5} />
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 font-medium">
              {session.isPocket ? session.username : `@${session.username}`}
            </p>
            {!session.isPocket && !session.isGroup && onViewProfile && session.username && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onViewProfile(session.username);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 text-xs font-semibold hover:bg-blue-100 dark:hover:bg-blue-950/60 transition-colors cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{isHindi ? 'प्रोफ़ाइल देखें' : 'View Creator Channel'}</span>
              </button>
            )}
          </div>

          {/* Stats row */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200/60 dark:border-white/[0.06] p-3">
              <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">{messages.length}</p>
              <p className="text-[11px] font-medium text-slate-500">
                {isHindi ? 'संदेश' : 'Messages'}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200/60 dark:border-white/[0.06] p-3">
              <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">{mediaCount}</p>
              <p className="text-[11px] font-medium text-slate-500">
                {isHindi ? 'फ़ोटो/वीडियो' : 'Media'}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200/60 dark:border-white/[0.06] p-3">
              <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">{stickerGifCount}</p>
              <p className="text-[11px] font-medium text-slate-500">
                {isHindi ? 'स्टिकर/GIF' : 'Stickers/GIF'}
              </p>
            </div>
          </div>

          {/* Quick toggles */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={onToggleMute}
              className="w-full min-h-[44px] flex items-center justify-between px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3 text-xs font-semibold text-slate-800 dark:text-slate-200">
                {isMuted ? <BellOff className="w-4 h-4 text-blue-600 dark:text-blue-400" /> : <Bell className="w-4 h-4 text-slate-500" />}
                <span>{isHindi ? 'सूचनाएं म्यूट करें' : 'Mute notifications'}</span>
              </span>
              <span className={`text-[11px] font-semibold ${isMuted ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'}`}>
                {isMuted ? (isHindi ? 'चालू' : 'Muted') : (isHindi ? 'बंद' : 'On')}
              </span>
            </button>

            <button
              type="button"
              onClick={onTogglePin}
              className="w-full min-h-[44px] flex items-center justify-between px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Pin className={`w-4 h-4 ${isPinned ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500'}`} />
                <span>{isPinned ? (isHindi ? 'चैट अनपिन करें' : 'Unpin chat') : (isHindi ? 'चैट पिन करें' : 'Pin chat to top')}</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenBackground();
              }}
              className="w-full min-h-[44px] flex items-center justify-between px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Palette className="w-4 h-4 text-slate-500" />
                <span>{isHindi ? 'चैट बैकग्राउंड बदलें' : 'Chat background'}</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onClearHistory();
              }}
              className="w-full min-h-[44px] flex items-center gap-3 px-4 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/50 text-rose-600 dark:text-rose-400 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>{isHindi ? 'बातचीत का इतिहास हटाएं' : 'Clear conversation history'}</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
