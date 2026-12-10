import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Search,
  X,
  Smile,
  Sticker as StickerIcon,
  Plus,
  Trash2,
  Upload,
  Loader2,
} from 'lucide-react';
import { EMOJI_CATEGORIES } from './EmojiPicker';
import { TwemojiImg } from '../EmojiGraphic';
import {
  STICKER_PACKS,
  GIF_LIBRARY,
  CustomStickerItem,
  CustomGifItem,
  isImageOrGifFile,
  loadCustomStickers,
  loadCustomStickersAsync,
  saveCustomStickersAsync,
  createCustomStickerFromFile,
  loadCustomGifs,
  loadCustomGifsAsync,
  saveCustomGifsAsync,
  createCustomGifFromFile,
  getSvgDataUri,
  getStickerItemSrc,
  getStickerPackIconSrc,
} from './ChatStickersAndGifs';

export type ChatTrayTab = 'emoji' | 'sticker' | 'gif';

interface ChatTrayProps {
  activeUid: string;
  activeTab: ChatTrayTab;
  onTabChange: (tab: ChatTrayTab) => void;
  onSelectEmoji: (emoji: string) => void;
  onSelectSticker: (mediaUrl: string) => void;
  onSelectGif: (mediaUrl: string) => void;
  onUploadGifFile: (file: File) => void;
  onClose: () => void;
  isHindi: boolean;
  onToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const ChatTray: React.FC<ChatTrayProps> = ({
  activeUid,
  activeTab,
  onTabChange,
  onSelectEmoji,
  onSelectSticker,
  onSelectGif,
  onUploadGifFile,
  onClose,
  isHindi,
  onToast,
}) => {
  const [showSearchBar, setShowSearchBar] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeEmojiCat, setActiveEmojiCat] = useState('smileys');
  const [activeStickerPack, setActiveStickerPack] = useState('custom');
  const [customStickers, setCustomStickers] = useState<CustomStickerItem[]>(() =>
    loadCustomStickers(activeUid)
  );
  const [creatingSticker, setCreatingSticker] = useState(false);
  const [customGifs, setCustomGifs] = useState<CustomGifItem[]>(() =>
    loadCustomGifs(activeUid)
  );
  const [creatingGif, setCreatingGif] = useState(false);
  const [inlineNotice, setInlineNotice] = useState<{
    text: string;
    tone: 'success' | 'error';
  } | null>(null);

  const customStickerInputRef = useRef<HTMLInputElement>(null);
  const customGifInputRef = useRef<HTMLInputElement>(null);
  const gifFileInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const stickerScrollRef = useRef<HTMLDivElement>(null);
  const packSectionRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    let active = true;
    setCustomStickers(loadCustomStickers(activeUid));
    setCustomGifs(loadCustomGifs(activeUid));
    if (!activeUid) return;
    void loadCustomStickersAsync(activeUid).then((items) => {
      if (active) setCustomStickers(items);
    });
    void loadCustomGifsAsync(activeUid).then((items) => {
      if (active) setCustomGifs(items);
    });
    return () => {
      active = false;
    };
  }, [activeUid]);

  useEffect(() => {
    if (!inlineNotice) return;
    const timer = window.setTimeout(() => setInlineNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [inlineNotice]);

  useEffect(() => {
    if (showSearchBar) {
      setTimeout(() => searchInputRef.current?.focus(), 30);
    }
  }, [showSearchBar]);

  const showTrayNotice = (msg: string, tone: 'success' | 'error') => {
    setInlineNotice({ text: msg, tone });
    onToast?.(msg, tone);
  };

  const handleTabSwitch = (nextTab: ChatTrayTab) => {
    onTabChange(nextTab);
    setSearchQuery('');
    setInlineNotice(null);
  };

  const handleCreateCustomSticker = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isImageOrGifFile(file)) {
      showTrayNotice(
        isHindi ? 'कृपया कोई इमेज चुनें।' : 'Please choose a valid image file.',
        'error'
      );
      return;
    }
    setCreatingSticker(true);
    setInlineNotice(null);
    try {
      const dataUrl = await createCustomStickerFromFile(file);
      const newItem: CustomStickerItem = {
        id: `cs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name.replace(/\.[^.]+$/, '') || 'Sticker',
        dataUrl,
        createdAt: new Date().toISOString(),
      };
      const updated = [newItem, ...customStickers].slice(0, 40);
      const ok = await saveCustomStickersAsync(activeUid, updated);
      if (!ok) {
        showTrayNotice(
          isHindi
            ? 'डिवाइस स्टोरेज में सेव नहीं हो सका। कोई पुराना स्टिकर हटाकर फिर कोशिश करें।'
            : 'Could not save to device storage. Delete an older sticker and retry.',
          'error'
        );
        return;
      }
      setCustomStickers(updated);
      setActiveStickerPack('custom');
      setSearchQuery('');
      showTrayNotice(
        isHindi ? 'कस्टम स्टिकर सिर्फ़ आपके डिवाइस पर सेव हो गया!' : 'Custom sticker saved on this device!',
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : '';
      showTrayNotice(
        msg.includes('Invalid')
          ? isHindi
            ? 'यह इमेज फ़ाइल सपोर्टेड नहीं है। PNG/JPG/WebP चुनें।'
            : 'Unsupported image format. Please choose PNG, JPG, or WebP.'
          : isHindi
          ? 'स्टिकर बनाने में त्रुटि हुई। कृपया दूसरी इमेज चुनें।'
          : 'Could not create sticker. Please try another image.',
        'error'
      );
    } finally {
      setCreatingSticker(false);
      if (customStickerInputRef.current) customStickerInputRef.current.value = '';
    }
  };

  const handleDeleteCustomSticker = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = customStickers.filter((s) => s.id !== id);
    setCustomStickers(updated);
    void saveCustomStickersAsync(activeUid, updated);
  };

  const handleCreateCustomGif = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isImageOrGifFile(file)) {
      showTrayNotice(
        isHindi ? 'कृपया GIF या इमेज चुनें।' : 'Please choose a GIF or image file.',
        'error'
      );
      return;
    }
    setCreatingGif(true);
    setInlineNotice(null);
    try {
      const dataUrl = await createCustomGifFromFile(file);
      const newItem: CustomGifItem = {
        id: `cg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name.replace(/\.[^.]+$/, '') || 'GIF',
        dataUrl,
        createdAt: new Date().toISOString(),
      };
      const updated = [newItem, ...customGifs].slice(0, 30);
      const ok = await saveCustomGifsAsync(activeUid, updated);
      if (!ok) {
        showTrayNotice(
          isHindi
            ? 'डिवाइस स्टोरेज में सेव नहीं हो सका। कोई पुराना GIF हटाकर फिर कोशिश करें।'
            : 'Could not save to device storage. Delete an older GIF and retry.',
          'error'
        );
        return;
      }
      setCustomGifs(updated);
      setSearchQuery('');
      showTrayNotice(
        isHindi ? 'कस्टम GIF सिर्फ़ आपके डिवाइस पर सेव हो गया!' : 'Custom GIF saved on this device!',
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : '';
      showTrayNotice(
        msg.includes('8 MB')
          ? isHindi
            ? 'डिवाइस पर सेव करने के लिए GIF फ़ाइल 8 MB से कम होनी चाहिए।'
            : 'GIF must be under 8 MB to save on this device.'
          : msg.includes('Invalid')
          ? isHindi
            ? 'यह इमेज/GIF फ़ाइल सपोर्टेड नहीं है।'
            : 'Unsupported GIF or image file.'
          : isHindi
          ? 'GIF सेव करने में त्रुटि।'
          : 'Could not create GIF on device.',
        'error'
      );
    } finally {
      setCreatingGif(false);
      if (customGifInputRef.current) customGifInputRef.current.value = '';
    }
  };

  const handleDeleteCustomGif = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = customGifs.filter((g) => g.id !== id);
    setCustomGifs(updated);
    void saveCustomGifsAsync(activeUid, updated);
  };

  const scrollToPack = (packId: string) => {
    setActiveStickerPack(packId);
    const el = packSectionRefs.current[packId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (stickerScrollRef.current) {
      stickerScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Filtered Emojis
  const displayedEmojis = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      const cat = EMOJI_CATEGORIES.find((c) => c.id === activeEmojiCat) || EMOJI_CATEGORIES[0];
      return cat.emojis.map((item) => item.emoji);
    }
    const matched: string[] = [];
    for (const cat of EMOJI_CATEGORIES) {
      for (const item of cat.emojis) {
        if (item.keywords.some((k) => k.includes(q)) || item.emoji === q) {
          if (!matched.includes(item.emoji)) matched.push(item.emoji);
        }
      }
    }
    return matched;
  }, [searchQuery, activeEmojiCat]);

  // Filtered Stickers
  const filteredPacks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return STICKER_PACKS;
    return STICKER_PACKS.map((pack) => ({
      ...pack,
      stickers: pack.stickers.filter(
        (s) =>
          s.label.toLowerCase().includes(q) ||
          s.keywords.some((k) => k.includes(q))
      ),
    })).filter((p) => p.stickers.length > 0);
  }, [searchQuery]);

  // Filtered Custom Stickers (device-local)
  const displayedCustomStickers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return customStickers;
    return customStickers.filter((cs) => cs.name.toLowerCase().includes(q));
  }, [customStickers, searchQuery]);

  // Filtered Custom GIFs (device-local)
  const displayedCustomGifs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return customGifs;
    return customGifs.filter((g) => g.name.toLowerCase().includes(q));
  }, [customGifs, searchQuery]);

  // Filtered Built-in GIFs
  const displayedGifs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return GIF_LIBRARY;
    return GIF_LIBRARY.filter(
      (g) =>
        g.title.toLowerCase().includes(q) ||
        g.keywords.some((k) => k.includes(q))
    );
  }, [searchQuery]);

  return (
    <div className="shrink-0 bg-white dark:bg-[#12151c] border-t border-slate-200/80 dark:border-white/[0.08] rounded-t-2xl shadow-2xl flex flex-col overflow-hidden select-none wa-tray-slide-up">
      {/* Hidden inputs for Custom Sticker, Custom GIF & GIF file upload */}
      <input
        ref={customStickerInputRef}
        type="file"
        accept="image/*,.png,.jpg,.jpeg,.webp,.gif,.svg,.avif"
        className="hidden"
        onClick={(e) => {
          e.currentTarget.value = '';
        }}
        onChange={(e) => void handleCreateCustomSticker(e)}
      />
      <input
        ref={customGifInputRef}
        type="file"
        accept="image/gif,image/webp,image/*,.gif,.webp,.png,.jpg,.jpeg"
        className="hidden"
        onClick={(e) => {
          e.currentTarget.value = '';
        }}
        onChange={(e) => void handleCreateCustomGif(e)}
      />
      <input
        ref={gifFileInputRef}
        type="file"
        accept="image/gif,image/webp,.gif,.webp"
        className="hidden"
        onClick={(e) => {
          e.currentTarget.value = '';
        }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            if (f.size <= 8 * 1024 * 1024) {
              void createCustomGifFromFile(f)
                .then((dataUrl) => {
                  const newItem: CustomGifItem = {
                    id: `cg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                    name: f.name.replace(/\.[^.]+$/, '') || 'GIF',
                    dataUrl,
                    createdAt: new Date().toISOString(),
                  };
                  const next = [newItem, ...customGifs.filter((x) => x.dataUrl !== dataUrl)].slice(0, 30);
                  setCustomGifs(next);
                  void saveCustomGifsAsync(activeUid, next);
                })
                .catch(() => {});
            }
            onUploadGifFile(f);
            if (gifFileInputRef.current) gifFileInputRef.current.value = '';
          }
        }}
      />

      {/* Top Drag Handle */}
      <div className="flex justify-center pt-2 pb-1">
        <span className="w-10 h-1 rounded-full bg-slate-300 dark:bg-white/20" />
      </div>

      {/* Top Controls Row: Search | [ Emoji | Sticker | GIF ] | Close */}
      <div className="px-3 pb-2.5 flex items-center justify-between gap-2 border-b border-slate-100 dark:border-white/[0.06]">
        <button
          type="button"
          onClick={() => {
            setShowSearchBar((prev) => !prev);
            if (showSearchBar) setSearchQuery('');
          }}
          className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl transition-colors cursor-pointer shrink-0 ${
            showSearchBar
              ? 'bg-blue-600/12 text-blue-600 dark:text-blue-400'
              : 'text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
          }`}
          title={isHindi ? 'खोजें' : 'Search'}
          aria-label={isHindi ? 'खोजें' : 'Search'}
        >
          <Search className="w-4 h-4" />
        </button>

        {/* 3-Segment Switcher */}
        <div
          className="inline-flex items-center rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-100 dark:bg-[#1a1f28] p-0.5 gap-0.5"
          role="tablist"
          aria-label={isHindi ? 'इमोजी, स्टिकर और GIF' : 'Emoji, Sticker, and GIF tabs'}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'emoji'}
            onClick={() => handleTabSwitch('emoji')}
            className={`px-5 sm:px-7 py-1.5 rounded-lg flex items-center justify-center transition-all cursor-pointer ${
              activeTab === 'emoji'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/[0.06]'
            }`}
            title={isHindi ? 'इमोजी' : 'Emojis'}
            aria-label={isHindi ? 'इमोजी' : 'Emojis'}
          >
            <Smile className="w-4 h-4" />
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sticker'}
            onClick={() => handleTabSwitch('sticker')}
            className={`px-5 sm:px-7 py-1.5 rounded-lg flex items-center justify-center transition-all cursor-pointer ${
              activeTab === 'sticker'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/[0.06]'
            }`}
            title={isHindi ? 'स्टिकर्स' : 'Stickers'}
            aria-label={isHindi ? 'स्टिकर्स' : 'Stickers'}
          >
            <StickerIcon className="w-4 h-4" />
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'gif'}
            onClick={() => handleTabSwitch('gif')}
            className={`px-5 sm:px-7 py-1.5 rounded-lg flex items-center justify-center transition-all cursor-pointer ${
              activeTab === 'gif'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/[0.06]'
            }`}
            title="GIF"
            aria-label="GIF"
          >
            <span className="px-1.5 py-0.5 rounded border border-current text-[10px] font-bold leading-none tracking-tight">
              GIF
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer shrink-0 transition-colors"
          title={isHindi ? 'बंद करें' : 'Close'}
          aria-label={isHindi ? 'बंद करें' : 'Close'}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Expandable Search Input */}
      {showSearchBar && (
        <div className="px-3 py-2 border-b border-slate-100 dark:border-white/[0.06] bg-slate-50/70 dark:bg-[#0e1116]">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                activeTab === 'emoji'
                  ? isHindi
                    ? 'इमोजी खोजें...'
                    : 'Search emojis (smile, love, fire)...'
                  : activeTab === 'sticker'
                  ? isHindi
                    ? 'स्टिकर खोजें...'
                    : 'Search stickers (namaste, berry, lol)...'
                  : isHindi
                  ? 'GIF खोजें...'
                  : 'Search GIFs (party, lol, namaste)...'
              }
              className="w-full pl-8 pr-8 py-1.5 rounded-xl bg-white dark:bg-[#1a1f28] border border-slate-200/80 dark:border-white/[0.08] text-xs font-medium text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Visible Inline Tray Notice Banner (shown directly inside tray) */}
      {inlineNotice && (
        <div
          className={`mx-3 mt-2 px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center justify-between gap-2 wa-reply-slide ${
            inlineNotice.tone === 'error'
              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border border-rose-500/30'
              : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
          }`}
        >
          <span className="truncate">{inlineNotice.text}</span>
          <button
            type="button"
            onClick={() => setInlineNotice(null)}
            className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer shrink-0"
            aria-label={isHindi ? 'बंद करें' : 'Dismiss'}
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* TAB 1: EMOJI */}
      {activeTab === 'emoji' && (
        <div key="tab-emoji" className="flex flex-col h-[260px] sm:h-[290px] wa-tab-fade">
          {!searchQuery && (
            <div className="flex items-center justify-around px-2 py-1.5 border-b border-slate-100 dark:border-white/[0.06] bg-slate-50 dark:bg-[#161a22]">
              {EMOJI_CATEGORIES.map((cat) => {
                const isActive = activeEmojiCat === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveEmojiCat(cat.id)}
                    className={`p-1.5 rounded-xl transition-all cursor-pointer ${
                      isActive
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-white/[0.08]'
                    }`}
                    title={isHindi ? cat.hindiName : cat.name}
                  >
                    {cat.icon}
                  </button>
                );
              })}
            </div>
          )}
          <div className="flex-1 overflow-y-auto p-3 grid grid-cols-8 sm:grid-cols-10 gap-1.5 content-start">
            {displayedEmojis.length === 0 ? (
              <div className="col-span-full py-10 text-center text-xs text-slate-400">
                {isHindi ? `"${searchQuery}" के लिए कोई इमोजी नहीं मिला` : `No emojis found for "${searchQuery}"`}
              </div>
            ) : (
              displayedEmojis.map((emoji, idx) => (
                <button
                  key={`${emoji}-${idx}`}
                  type="button"
                  onClick={() => onSelectEmoji(emoji)}
                  aria-label={emoji}
                  className="w-9 h-9 mx-auto flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.06] active:scale-90 transition-transform cursor-pointer"
                >
                  <TwemojiImg emoji={emoji} className="w-6 h-6 pointer-events-none" />
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 2: STICKERS */}
      {activeTab === 'sticker' && (
        <div key="tab-sticker" className="flex flex-col h-[280px] sm:h-[310px] wa-tab-fade">
          <div ref={stickerScrollRef} className="flex-1 overflow-y-auto p-3 space-y-4">
            {/* Custom Stickers Section (Device-local only) */}
            {(!searchQuery.trim() || displayedCustomStickers.length > 0) && (
              <div
                ref={(el) => {
                  packSectionRefs.current['custom'] = el;
                }}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {isHindi ? 'कस्टम स्टिकर्स' : 'Custom stickers'}
                  </p>
                  <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500">
                    {isHindi ? 'सिर्फ़ आपके डिवाइस में सेव' : 'Saved on this device only'}
                  </span>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2.5">
                  {!searchQuery.trim() && (
                    <button
                      type="button"
                      disabled={creatingSticker}
                      onClick={() => customStickerInputRef.current?.click()}
                      className="si-create-sticker-btn aspect-square rounded-2xl bg-blue-600 hover:bg-blue-700 text-white flex flex-col items-center justify-center gap-1.5 shadow-sm transition-transform active:scale-95 cursor-pointer disabled:opacity-60"
                    >
                      {creatingSticker ? (
                        <Loader2 className="w-6 h-6 animate-spin" />
                      ) : (
                        <div className="w-7 h-7 rounded-full border-2 border-white flex items-center justify-center">
                          <Plus className="w-4 h-4 stroke-[2.5]" />
                        </div>
                      )}
                      <span className="text-[11px] font-semibold">
                        {isHindi ? 'बनाएं' : 'Create'}
                      </span>
                    </button>
                  )}

                  {displayedCustomStickers.map((cs) => (
                    <div
                      key={cs.id}
                      className="relative group aspect-square rounded-2xl bg-slate-100 dark:bg-[#1a1f28] p-1.5 flex items-center justify-center hover:ring-2 hover:ring-blue-600 transition-all cursor-pointer"
                      onClick={() => onSelectSticker(cs.dataUrl)}
                      title={cs.name}
                    >
                      <img
                        src={cs.dataUrl}
                        alt={cs.name}
                        className="w-full h-full object-contain rounded-xl"
                      />
                      <button
                        type="button"
                        onClick={(e) => handleDeleteCustomSticker(cs.id, e)}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100 flex items-center justify-center shadow cursor-pointer transition-opacity"
                        title={isHindi ? 'हटाएं' : 'Delete sticker'}
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Built-in Sticker Packs */}
            {filteredPacks.length === 0 && displayedCustomStickers.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                {isHindi ? `"${searchQuery}" के लिए कोई स्टिकर नहीं मिला` : `No stickers found for "${searchQuery}"`}
              </div>
            ) : (
              filteredPacks.map((pack) => (
                <div
                  key={pack.id}
                  ref={(el) => {
                    packSectionRefs.current[pack.id] = el;
                  }}
                >
                  <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mb-2">
                    {isHindi ? pack.hindiName : pack.name}
                  </p>
                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-2.5">
                    {pack.stickers.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => onSelectSticker(`sticker://${st.id}`)}
                        title={st.label}
                        className="aspect-square rounded-2xl p-1.5 hover:bg-slate-100 dark:hover:bg-[#25252a] active:scale-90 transition-all cursor-pointer flex items-center justify-center"
                      >
                        <img
                          src={getStickerItemSrc(st)}
                          alt={st.label}
                          className="w-full h-full object-contain pointer-events-none"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Bottom Pack Switcher Strip */}
          <div className="px-3 py-1.5 border-t border-slate-100 dark:border-white/[0.06] bg-slate-50 dark:bg-[#0e1116] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => scrollToPack('custom')}
                className={`p-1.5 rounded-lg border-b-2 transition-colors cursor-pointer shrink-0 ${
                  activeStickerPack === 'custom'
                    ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                    : 'border-transparent text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
                }`}
                title={isHindi ? 'कस्टम स्टिकर्स' : 'Custom stickers'}
              >
                <StickerIcon className="w-5 h-5" />
              </button>

              {STICKER_PACKS.map((pack) => (
                <button
                  key={pack.id}
                  type="button"
                  onClick={() => scrollToPack(pack.id)}
                  className={`p-1 rounded-lg border-b-2 transition-colors cursor-pointer shrink-0 ${
                    activeStickerPack === pack.id
                      ? 'border-blue-600 bg-blue-600/10'
                      : 'border-transparent hover:bg-slate-200/60 dark:hover:bg-white/[0.06]'
                  }`}
                  title={isHindi ? pack.hindiName : pack.name}
                >
                  <img
                    src={getStickerPackIconSrc(pack)}
                    alt={pack.name}
                    className="w-6 h-6 object-contain"
                  />
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => customStickerInputRef.current?.click()}
              className="p-1.5 rounded-lg text-slate-500 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/[0.08] cursor-pointer shrink-0"
              title={isHindi ? 'कस्टम स्टिकर जोड़ें' : 'Add custom sticker'}
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: GIFs (Device-local Custom GIFs + Upload) */}
      {activeTab === 'gif' && (
        <div key="tab-gif" className="flex flex-col h-[280px] sm:h-[310px] wa-tab-fade">
          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {isHindi ? 'कस्टम GIF' : 'Custom GIFs'}
              </p>
              <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500">
                {isHindi ? 'सिर्फ़ आपके डिवाइस में सेव' : 'Saved on this device only'}
              </span>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
              {/* Create & save custom GIF strictly on this device */}
              <button
                type="button"
                disabled={creatingGif}
                onClick={() => customGifInputRef.current?.click()}
                className="si-create-sticker-btn h-24 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white flex flex-col items-center justify-center gap-1.5 shadow-sm transition-transform active:scale-95 cursor-pointer disabled:opacity-60"
              >
                {creatingGif ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <div className="w-7 h-7 rounded-full border-2 border-white flex items-center justify-center">
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                  </div>
                )}
                <span className="text-[11px] font-semibold">
                  {isHindi ? 'GIF बनाएं' : 'Create GIF'}
                </span>
              </button>

              {/* Upload & send .GIF directly */}
              <button
                type="button"
                onClick={() => gifFileInputRef.current?.click()}
                className="h-24 rounded-2xl border-2 border-dashed border-blue-500/45 bg-blue-500/[0.06] hover:bg-blue-500/12 text-blue-600 dark:text-blue-400 flex flex-col items-center justify-center gap-1.5 transition-colors cursor-pointer active:scale-95"
              >
                <Upload className="w-5 h-5" />
                <span className="text-[11px] font-semibold text-center px-1">
                  {isHindi ? 'GIF भेजें' : 'Upload .GIF'}
                </span>
              </button>

              {displayedCustomGifs.map((cg) => (
                <div
                  key={cg.id}
                  onClick={() => onSelectGif(cg.dataUrl)}
                  className="relative group h-24 rounded-2xl overflow-hidden bg-slate-100 dark:bg-[#1a1f28] hover:ring-2 hover:ring-blue-600 active:scale-95 transition-all cursor-pointer"
                  title={cg.name}
                >
                  <img
                    src={cg.dataUrl}
                    alt={cg.name}
                    className="w-full h-full object-cover pointer-events-none"
                  />
                  <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/65 text-[9px] font-bold text-white">
                    GIF
                  </span>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteCustomGif(cg.id, e)}
                    className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white opacity-0 group-hover:opacity-100 flex items-center justify-center shadow cursor-pointer transition-opacity"
                    title={isHindi ? 'हटाएं' : 'Delete GIF'}
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                </div>
              ))}

              {displayedGifs.map((gif) => (
                <button
                  key={gif.id}
                  type="button"
                  onClick={() => onSelectGif(`gif://${gif.id}`)}
                  className="relative h-24 rounded-2xl overflow-hidden bg-slate-900 hover:ring-2 hover:ring-blue-600 active:scale-95 transition-all cursor-pointer group"
                  title={gif.title}
                >
                  <img
                    src={getSvgDataUri(gif.svg)}
                    alt={gif.title}
                    className="w-full h-full object-cover pointer-events-none"
                  />
                  <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/60 text-[9px] font-bold text-white">
                    GIF
                  </span>
                </button>
              ))}
            </div>

            {displayedCustomGifs.length === 0 && displayedGifs.length === 0 && (
              <div className="py-6 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                {searchQuery.trim()
                  ? isHindi
                    ? `"${searchQuery}" के लिए कोई GIF नहीं मिला`
                    : `No GIFs found for "${searchQuery}"`
                  : isHindi
                  ? 'आपके बनाए हुए कस्टम GIF सिर्फ़ इसी डिवाइस में सेव रहते हैं। नया GIF बनाने या भेजने के लिए ऊपर टैप करें।'
                  : 'Custom GIFs you create are saved only on this device. Tap above to create or send a GIF.'}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
