import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { useRouter } from '../hooks/useRouter';
import { ToastContainer } from './Toast';
import { AuthModal } from './AuthModal';
import { SocialIndiaLogo } from './SocialIndiaLogo';
import { ShortsLogo } from './ShortsLogo';
import { SantaCap, useChristmasActive } from './ChristmasCelebration';
import { safeSessionSet } from '../utils/safeStorage';
import { 
  Home, 
  ArrowLeft,
  TrendingUp, 
  Film, 
  Zap,
  Users, 
  History, 
  Bookmark, 
  PlusSquare, 
  Bell, 
  Settings, 
  LogOut, 
  Menu, 
  Search, 
  Moon, 
  Sun, 
  User as UserIcon,
  UserCircle2,
  ShieldAlert,
  ShieldCheck,
  Check,
  Plus,
  HelpCircle,
  MessageSquare,
  Sparkles,
  MoreVertical,
  ArrowDownToLine,
  WifiOff,
  Info,
  Upload,
  UserCheck,
  ChevronRight,
  LayoutDashboard,
  Flame,
  Clock,
  Music,
  Gamepad2,
  Cpu,
  GraduationCap,
  Newspaper,
  Trophy,
  Rocket,
  MoreHorizontal,
  Tv,
  ListVideo,
  MessageCircle,
  Globe,
  ThumbsUp,
  X,
  ArrowUpLeft,
  Trash2,
  Loader2,
  Smartphone,
  UserPlus
} from 'lucide-react';
import { getInitials, formatTimeAgo, formatShortDate, stopAllMediaPlayback } from '../utils/videoUtils';
import { authService } from '../services/authService';
import { accountService, SavedAccount } from '../services/accountService';
import { UserAvatar } from './UserAvatar';
import { searchHistoryService, SearchHistoryEntry, POPULAR_SEARCH_SUGGESTIONS } from '../services/searchHistoryService';
import { CreateActionSheet } from './shorts/CreateActionSheet';
import { MobileShortsStudio } from './shorts/MobileShortsStudio';
import { chatService } from '../services/chatService';
import { hasCreatorUploadedLocally } from '../utils/creatorEncouragement';
import { setPendingUploadFile } from '../utils/pendingUploadMedia';

interface AppShellProps {
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const { 
    currentUser, 
    currentUserProfile, 
    loading: authLoading,
    theme, 
    setTheme, 
    language,
    setLanguage,
    t,
    notifications, 
    unreadCount, 
    markNotificationsAsRead,
    addToast,
    refreshProfile,
    openSwitchAccount,
    logout
  } = useApp();
  const activeUid = currentUser?.uid || currentUserProfile?.uid || '';
  const isHindi = language === 'hi';
  const isChristmas = useChristmasActive();
  const [profileDropdownView, setProfileDropdownView] = useState<'main' | 'accounts'>('main');
  const [switchingUid, setSwitchingUid] = useState<string | null>(null);
  
  const { route, navigate } = useRouter();
  const isShortsPage = route.path === 'shorts';
  const isWatchPage = route.path === 'watch';
  const isSettingsPage = route.path === 'settings';
  const isChatPage = route.path === 'chat' || route.path === 'messages';
  const isNotificationsPage = route.path === 'notifications' || route.path === 'notification';
  const isDownloadsPage = route.path === 'downloads';
  const isProfilePage = route.path === 'creator' || route.path === 'channel' || route.path === 'profile-menu';
  const [isWatchAmbientActive, setIsWatchAmbientActive] = useState<boolean>(() => {
    try {
      return localStorage.getItem('socialindia_ambient_mode') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const handleAmbientChange = (event: Event) => {
      const enabled = (event as CustomEvent<{ enabled?: boolean }>).detail?.enabled;
      if (typeof enabled === 'boolean') {
        setIsWatchAmbientActive(enabled);
      } else {
        try {
          setIsWatchAmbientActive(localStorage.getItem('socialindia_ambient_mode') === 'true');
        } catch {}
      }
    };
    window.addEventListener('socialindia:ambient-mode-change', handleAmbientChange);
    return () => window.removeEventListener('socialindia:ambient-mode-change', handleAmbientChange);
  }, []);

  const [isChatThreadOpen, setIsChatThreadOpen] = useState(false);

  useEffect(() => {
    const handleChatThreadChange = (event: Event) => {
      const isOpen = Boolean((event as CustomEvent<{ isOpen?: boolean }>).detail?.isOpen);
      setIsChatThreadOpen(isOpen);
    };
    window.addEventListener('socialindia:chat-thread-change', handleChatThreadChange);
    return () => window.removeEventListener('socialindia:chat-thread-change', handleChatThreadChange);
  }, []);

  useEffect(() => {
    if (!isChatPage) {
      setIsChatThreadOpen(false);
    }
  }, [isChatPage]);

  // Mobile bottom bar & tools hidden on:
  // 1. Settings ('settings')
  // 2. Search ('search' and when mobile search bar is active)
  // 3. Admin Hub ('admin')
  // 4. Watch ('watch')
  // 5. Active chat conversation thread (kept visible on chat directory list)
  const shouldHideBottomNav = 
    isWatchPage ||
    (isChatPage && isChatThreadOpen) ||
    route.path === 'upload' ||
    route.path === 'settings' ||
    route.path === 'search' ||
    isNotificationsPage ||
    route.path === 'admin';
  const [sidebarOpen, setSidebarOpen] = useState(typeof window !== 'undefined' ? window.innerWidth >= 768 : false);
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [searchSuggestionsOpen, setSearchSuggestionsOpen] = useState(false);
  const [searchHistory, setSearchHistory] = useState<SearchHistoryEntry[]>(() => searchHistoryService.getHistory());
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);
  const mobileVideoPickerRef = useRef<HTMLInputElement>(null);
  const [notifDropdownOpen, setNotifDropdownOpen] = useState(false);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [guestMenuOpen, setGuestMenuOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authSuccessCallback, setAuthSuccessCallback] = useState<(() => void) | undefined>(undefined);
  const [followedCreators, setFollowedCreators] = useState<any[]>([]);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [createActionSheetOpen, setCreateActionSheetOpen] = useState(false);
  const [mobileShortsStudioOpen, setMobileShortsStudioOpen] = useState(false);

  // Global listener to trigger mobile shorts studio or mobile search overlay from anywhere
  useEffect(() => {
    const handleOpenStudio = () => {
      stopAllMediaPlayback();
      setMobileShortsStudioOpen(true);
    };
    const handleOpenMobileSearch = () => {
      setMobileSearchOpen(true);
    };
    window.addEventListener('socialindia:open-shorts-studio', handleOpenStudio);
    window.addEventListener('socialindia:open-mobile-search', handleOpenMobileSearch);
    return () => {
      window.removeEventListener('socialindia:open-shorts-studio', handleOpenStudio);
      window.removeEventListener('socialindia:open-mobile-search', handleOpenMobileSearch);
    };
  }, []);

  // Lock background scroll & focus input when mobile search overlay is open
  useEffect(() => {
    if (!mobileSearchOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => {
      mobileSearchInputRef.current?.focus();
    }, 30);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileSearchOpen]);

  // Automatically open shorts camera studio if navigated to create-short
  useEffect(() => {
    if (route.path === 'create-short') {
      stopAllMediaPlayback();
      setMobileShortsStudioOpen(true);
    }
  }, [route.path]);

  // Keep native Android SwipeRefreshLayout disabled inside the SPA (Home provides its own top-only pull-to-refresh)
  useEffect(() => {
    try {
      (window as any).SocialIndiaAndroid?.setPullToRefreshAllowed?.(false);
    } catch {}
  }, [route.path, mobileShortsStudioOpen, createActionSheetOpen]);

  // Close sidebar on mobile navigation or when entering Watch page (YouTube behavior)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      if (window.innerWidth < 768 || isWatchPage) {
        setSidebarOpen(false);
      } else {
        setSidebarOpen(true);
      }
    }
  }, [route.path, route.param, isWatchPage]);

  // YouTube-style Home Click: If already on home, refresh feed and scroll smoothly to top
  const handleHomeClick = () => {
    if (route.path === 'home') {
      window.dispatchEvent(new CustomEvent('socialindia:refresh-home'));
    } else {
      navigate('home');
    }
  };

  const executeSearch = (termToSearch: string) => {
    const trimmed = termToSearch.trim();
    if (trimmed) {
      searchHistoryService.addQuery(trimmed);
      setSearchQuery(trimmed);
      setSearchSuggestionsOpen(false);
      setMobileSearchOpen(false);
      navigate('search', undefined, { q: trimmed });
    }
  };

  // Sync search history on custom event
  useEffect(() => {
    const handleHistoryUpdate = () => {
      setSearchHistory(searchHistoryService.getHistory());
    };
    window.addEventListener('socialindia:search_history_updated', handleHistoryUpdate);
    return () => {
      window.removeEventListener('socialindia:search_history_updated', handleHistoryUpdate);
    };
  }, []);

  // Handle clicking outside search container to close desktop dropdown
  useEffect(() => {
    const handleSearchOutside = (e: MouseEvent | TouchEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setSearchSuggestionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleSearchOutside);
    document.addEventListener('touchstart', handleSearchOutside);
    return () => {
      document.removeEventListener('mousedown', handleSearchOutside);
      document.removeEventListener('touchstart', handleSearchOutside);
    };
  }, []);

  // Close dropdowns on route change
  useEffect(() => {
    setNotifDropdownOpen(false);
    setProfileDropdownOpen(false);
    setGuestMenuOpen(false);
    setMobileSearchOpen(false);
    setSearchSuggestionsOpen(false);
  }, [route.path, route.param]);

  // Escape key handler to close all menus
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNotifDropdownOpen(false);
        setProfileDropdownOpen(false);
        setGuestMenuOpen(false);
        setMobileSearchOpen(false);
        setSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const guestRef = useRef<HTMLDivElement>(null);

  // Load followed creators for sidebar
  useEffect(() => {
    if (activeUid) {
      import('../services/subscriptionService').then(({ subscriptionService }) => {
        subscriptionService.getSubscriptions(activeUid).then(setFollowedCreators).catch(console.error);
      });
    } else {
      setFollowedCreators([]);
    }
  }, [activeUid]);

  // Listen to real-time unread chat messages count; defer Chat chunk/directory warming to idle time so Home boot doesn't lag
  useEffect(() => {
    const authUid = currentUser?.uid;
    if (!authUid) {
      setUnreadChatCount(0);
      return;
    }
    const unsubscribe = chatService.listenToUnreadCount(authUid, setUnreadChatCount);
    let idleHandle: number | null = null;
    const warmTimer = window.setTimeout(() => {
      const runWarm = () => {
        void import('../pages/Chat').catch(() => {});
        void chatService.warmUserChats(authUid);
      };
      const ric = (window as any).requestIdleCallback as ((cb: () => void, opts?: { timeout: number }) => number) | undefined;
      if (typeof ric === 'function') {
        idleHandle = ric(runWarm, { timeout: 3000 });
      } else {
        runWarm();
      }
    }, 4000);
    return () => {
      unsubscribe();
      window.clearTimeout(warmTimer);
      const cic = (window as any).cancelIdleCallback as ((id: number) => void) | undefined;
      if (idleHandle !== null && typeof cic === 'function') {
        cic(idleHandle);
      }
    };
  }, [currentUser?.uid]);

  // Flush any queued offline chat messages automatically when returning online
  useEffect(() => {
    const handleOnline = () => {
      if (activeUid) {
        void chatService.flushOutbox(activeUid);
      }
    };
    if (typeof navigator !== 'undefined' && navigator.onLine && activeUid) {
      void chatService.flushOutbox(activeUid);
    }
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
    };
  }, [activeUid]);

  // Global Admin Announcement Broadcast state
  const [announcement, setAnnouncement] = useState<{ active: boolean; message: string; type: string; linkText?: string; linkUrl?: string } | null>(null);
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);

  useEffect(() => {
    import('../services/adminService').then(({ adminService }) => {
      adminService.getAnnouncement().then(ann => {
        if (ann && ann.active && ann.message) {
          setAnnouncement(ann);
        }
      }).catch(console.error);
    });
  }, []);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (notifRef.current && !notifRef.current.contains(target)) {
        setNotifDropdownOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(target)) {
        setProfileDropdownOpen(false);
        setProfileDropdownView('main');
      }
      if (guestRef.current && !guestRef.current.contains(target)) {
        setGuestMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
    };
  }, []);

  useEffect(() => {
    if (route.path === 'search' && route.searchParams?.q) {
      setSearchQuery(route.searchParams.q);
    }
  }, [route]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeSearch(searchQuery);
  };

  const handleSignOut = async () => {
    try {
      setProfileDropdownOpen(false);
      await logout();
      addToast(isHindi ? 'सफलतापूर्वक साइन आउट किया गया' : 'Signed out successfully!', 'info');
      navigate('home');
    } catch (err) {
      addToast('Failed to sign out.', 'error');
    }
  };

  const pendingProtectedActionRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!pendingProtectedActionRef.current) return;
    if (activeUid) {
      const pending = pendingProtectedActionRef.current;
      pendingProtectedActionRef.current = null;
      pending();
    } else if (!authLoading) {
      pendingProtectedActionRef.current = null;
      navigate('signin');
    }
  }, [activeUid, authLoading, navigate]);

  const triggerProtectedAction = (action: () => void) => {
    if (activeUid) {
      action();
    } else if (authLoading) {
      pendingProtectedActionRef.current = action;
    } else {
      navigate('signin');
    }
  };

  const menuItems = [
    { label: t('nav_home', 'Home'), path: 'home', icon: Home },
    { label: t('nav_shorts', 'Clips'), path: 'shorts', icon: ShortsLogo },
    { label: t('nav_trending', 'Trending'), path: 'trending', icon: TrendingUp },
    { label: t('nav_chat', 'Direct Messages'), path: 'chat', icon: MessageSquare, protected: true },
    { label: t('nav_downloads', 'Downloads'), path: 'downloads', icon: ArrowDownToLine },
    { label: t('nav_subscriptions', 'Following'), path: 'subscriptions', icon: Users, protected: true },
    { label: t('nav_saved', 'Saved Videos'), path: 'saved', icon: Bookmark, protected: true },
    { label: t('nav_history', 'Watch History'), path: 'history', icon: History, protected: true },
  ];

  const studioItems = [
    { label: t('upload_video_btn', 'Upload Video'), path: 'upload', icon: Upload, protected: true },
    { label: t('nav_studio', 'Creator Studio'), path: 'studio', icon: PlusSquare, protected: true },
    { label: t('nav_settings', 'Settings'), path: 'settings', icon: Settings, protected: true },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-white dark:bg-[#0f0f0f] text-[#0f0f0f] dark:text-[#f1f1f1] font-sans antialiased">

      {/* GLOBAL ADMIN BROADCAST ANNOUNCEMENT BANNER */}
      {announcement && announcement.active && !announcementDismissed && (
        <div className={`px-4 py-2 text-xs font-bold flex items-center justify-between z-40 shadow-sm transition-all text-white ${
          announcement.type === 'alert'
            ? 'bg-amber-600'
            : announcement.type === 'success'
              ? 'bg-emerald-600'
              : 'bg-blue-600'
        }`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-white shrink-0 animate-ping" />
            <span className="truncate">{announcement.message}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {announcement.linkText && (
              <button
                onClick={() => {
                  if (announcement.linkUrl?.startsWith('#/') || (announcement.linkUrl?.startsWith('/') && !announcement.linkUrl.startsWith('//'))) {
                    const cleanTarget = announcement.linkUrl.replace(/^#/, '').replace(/^\//, '');
                    navigate(cleanTarget || 'home');
                  } else if (announcement.linkUrl) {
                    try {
                      const a = document.createElement('a');
                      a.href = announcement.linkUrl;
                      a.target = '_blank';
                      a.rel = 'noopener noreferrer';
                      document.body.appendChild(a);
                      a.click();
                      document.body.removeChild(a);
                    } catch {
                      window.location.href = announcement.linkUrl;
                    }
                  } else {
                    navigate('home');
                  }
                }}
                className="px-2.5 py-0.5 bg-white/20 hover:bg-white/30 rounded text-[11px] font-black underline cursor-pointer"
              >
                {announcement.linkText}
              </button>
            )}
            <button
              onClick={() => setAnnouncementDismissed(true)}
              className="p-1 hover:bg-white/20 rounded cursor-pointer opacity-80 hover:opacity-100"
              title="Dismiss announcement"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* HEADER / NAVIGATION BAR */}
      <header className={`px-2.5 sm:px-4 h-14 items-center justify-between gap-2 max-w-full relative overflow-visible transition-all duration-300 z-40 safe-bottom ${
            isChatPage
              ? 'hidden'
              : isWatchPage && isWatchAmbientActive
                ? 'hidden md:flex sticky top-0 si-watch-ambient-header backdrop-blur-xl border-b border-slate-900/5 dark:border-white/10'
                : isProfilePage || isWatchPage || isSettingsPage || isDownloadsPage || isNotificationsPage || route.path === 'upload' || route.path === 'search'
                  ? 'hidden md:flex sticky top-0 bg-white dark:bg-[#0f0f0f] border-b border-slate-100 dark:border-slate-800'
                  : isShortsPage 
                    ? 'hidden md:flex md:sticky top-0 bg-white dark:bg-[#0f0f0f] border-b border-slate-100 dark:border-slate-800 shadow-none' 
                    : 'flex sticky top-0 bg-white dark:bg-[#0f0f0f] border-b border-slate-100 dark:border-slate-800'
          }`}>
            
              <>
                {/* Left Section */}
                <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSidebarOpen(prev => !prev)}
                    className={`${route.path === 'chat' ? 'hidden' : 'hidden md:flex'} p-2 -ml-1 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1e293b] rounded-xl transition-colors cursor-pointer items-center justify-center shrink-0 active:scale-95` }
                    aria-label={sidebarOpen ? (isHindi ? 'मेनू बंद करें' : 'Close Menu') : (isHindi ? 'मेनू खोलें' : 'Open Menu')}
                    title={isHindi ? 'मेनू' : 'Menu'}
                  >
                    <Menu className="w-5 h-5 sm:w-5.5 sm:h-5.5 stroke-[2.2]" />
                  </button>
                  <SocialIndiaLogo 
                    onClick={handleHomeClick}
                    forceWhiteText={false}
                  />
                </div>

                {/* Center Desktop Search Bar */}
                <div className="hidden md:flex flex-1 min-w-0 items-center justify-center px-3 lg:px-6">
                  <div ref={searchContainerRef} className="relative w-full max-w-[440px] lg:max-w-[480px] xl:max-w-[520px]">
                    <form onSubmit={handleSearchSubmit} className="w-full">
                      <div className="flex items-center w-full h-[38px] rounded-full border border-slate-300/80 dark:border-white/[0.14] bg-white dark:bg-[#121212] hover:border-slate-300 dark:hover:border-white/[0.24] focus-within:border-[#065fd4] dark:focus-within:border-[#3ea6ff] focus-within:ring-2 focus-within:ring-[#065fd4]/15 dark:focus-within:ring-[#3ea6ff]/15 overflow-hidden transition-colors">
                        <input
                          type="text"
                          placeholder={isHindi ? 'खोजें' : 'Search'}
                          value={searchQuery}
                          onFocus={() => setSearchSuggestionsOpen(true)}
                          onChange={(e) => {
                            setSearchQuery(e.target.value);
                            setSearchSuggestionsOpen(true);
                          }}
                          className="flex-1 min-w-0 h-full pl-4 pr-2 bg-transparent text-[13.5px] font-normal text-slate-900 dark:text-[#f1f1f1] placeholder:text-slate-500 dark:placeholder:text-[#888888] focus:outline-none"
                        />

                        {searchQuery && (
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery('');
                              setSearchSuggestionsOpen(true);
                            }}
                            className="w-7 h-7 mr-1 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-white/[0.08] cursor-pointer transition-colors shrink-0"
                            aria-label={isHindi ? 'साफ़ करें' : 'Clear search'}
                            title={isHindi ? 'साफ़ करें' : 'Clear text'}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}

                        <button
                          type="submit"
                          className="w-12 h-full bg-slate-50 hover:bg-slate-100 dark:bg-white/[0.06] dark:hover:bg-white/[0.11] border-l border-slate-200/80 dark:border-white/[0.12] text-slate-600 hover:text-slate-900 dark:text-[#d4d4d4] dark:hover:text-white transition-colors cursor-pointer flex items-center justify-center shrink-0"
                          aria-label={t('search_button', 'Search')}
                          title={t('search_button', 'Search')}
                        >
                          <Search className="w-4 h-4 stroke-[2]" />
                        </button>
                      </div>
                    </form>

                    {/* Search History & Suggestions Dropdown */}
                    {searchSuggestionsOpen && (
                      <div className="absolute left-0 right-0 top-full mt-1.5 bg-white dark:bg-[#1c1d22] border border-slate-200/90 dark:border-slate-800 rounded-xl shadow-xl py-2 z-50 overflow-hidden text-sm">
                        {(() => {
                          const queryTrim = searchQuery.trim().toLowerCase();
                          const matchedHistory = queryTrim
                            ? searchHistory.filter(h => h.query.toLowerCase().includes(queryTrim))
                            : searchHistory;

                          const matchedSuggestions = queryTrim
                            ? POPULAR_SEARCH_SUGGESTIONS.filter(s => s.toLowerCase().includes(queryTrim) && !matchedHistory.some(h => h.query.toLowerCase() === s.toLowerCase()))
                            : (matchedHistory.length === 0 ? POPULAR_SEARCH_SUGGESTIONS : []);

                          return (
                            <>
                              {matchedHistory.length > 0 && (
                                <div>
                                  <div className="flex items-center justify-between px-4 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-400">
                                    <span className="flex items-center gap-1.5">
                                      <Clock className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                                      {isHindi ? 'हाल की खोजें' : 'Search History'}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        searchHistoryService.clearHistory();
                                      }}
                                      className="text-[10px] font-bold text-rose-500 hover:text-rose-600 hover:underline cursor-pointer"
                                    >
                                      {isHindi ? 'साफ़ करें' : 'Clear All'}
                                    </button>
                                  </div>

                                  <div className="py-1">
                                    {matchedHistory.map((item) => (
                                      <div
                                        key={item.id}
                                        onClick={() => executeSearch(item.query)}
                                        className="flex items-center justify-between px-4 py-2 hover:bg-slate-100 dark:hover:bg-[#282a30] cursor-pointer group transition-colors"
                                      >
                                        <div className="flex items-center gap-3 min-w-0 flex-1">
                                          <Clock className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" />
                                          <span className="font-semibold text-slate-800 dark:text-slate-100 truncate text-xs sm:text-sm">
                                            {item.query}
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setSearchQuery(item.query);
                                            }}
                                            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                                            title={isHindi ? 'सर्च बॉक्स में भरें' : 'Fill into search'}
                                          >
                                            <ArrowUpLeft className="w-3.5 h-3.5" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              searchHistoryService.removeQuery(item.id);
                                            }}
                                            className="px-2 py-0.5 text-[11px] font-bold text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer rounded"
                                            title={isHindi ? 'हटाएं' : 'Remove'}
                                          >
                                            {isHindi ? 'हटाएं' : 'Remove'}
                                          </button>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {matchedSuggestions.length > 0 && (
                                <div className={matchedHistory.length > 0 ? 'mt-1 pt-2 border-t border-slate-100 dark:border-slate-800' : ''}>
                                  <div className="px-4 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-400 flex items-center gap-1.5">
                                    <Flame className="w-3.5 h-3.5 text-orange-500" />
                                    {isHindi ? 'लोकप्रिय खोज सुझाव' : 'Trending Suggestions'}
                                  </div>
                                  <div className="py-1">
                                    {matchedSuggestions.map((term, idx) => (
                                      <div
                                        key={idx}
                                        onClick={() => executeSearch(term)}
                                        className="flex items-center justify-between px-4 py-2 hover:bg-slate-100 dark:hover:bg-[#282a30] cursor-pointer group transition-colors"
                                      >
                                        <div className="flex items-center gap-3 min-w-0 flex-1">
                                          <Search className="w-4 h-4 text-slate-400 shrink-0" />
                                          <span className="font-medium text-slate-700 dark:text-slate-200 truncate text-xs sm:text-sm">
                                            {term}
                                          </span>
                                        </div>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setSearchQuery(term);
                                          }}
                                          className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                                          title={isHindi ? 'सर्च बॉक्स में भरें' : 'Fill into search'}
                                        >
                                          <ArrowUpLeft className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Controls */}
                <div className="flex items-center gap-1 sm:gap-2.5 shrink-0">
                  {/* Mobile Search Button (hidden on web) */}
                  <button 
                    onClick={() => setMobileSearchOpen(true)}
                    className={`min-w-10 min-h-10 p-1.5 sm:p-2 rounded-xl transition-colors cursor-pointer flex md:hidden items-center justify-center ${
                      isShortsPage 
                        ? 'hover:bg-white/10 text-white' 
                        : 'hover:bg-[#eff6ff] dark:hover:bg-[#1e293b] text-slate-700 dark:text-slate-300'
                    }`}
                    aria-label={t('search_button', 'Search')}
                  >
                    <Search className="w-5 h-5" />
                  </button>

              {/* Upload Video Button matching Capture_09ce5585.PNG (only when signed in) */}
              {activeUid && (
                <button
                  onClick={() => navigate('upload')}
                  className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full hover:bg-blue-50/80 dark:hover:bg-blue-950/40 text-[#2563eb] dark:text-[#3b82f6] transition-all cursor-pointer active:scale-95 group"
                  title={t('upload_video_btn', 'Upload')}
                >
                  <svg 
                    className="w-5 h-5 fill-[#2563eb] dark:fill-[#3b82f6] text-[#2563eb] dark:text-[#3b82f6] shrink-0 transition-transform group-hover:scale-105" 
                    viewBox="0 0 24 24"
                  >
                    <path d="M4 6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-2.5l4 2.5a1 1 0 0 0 1.5-.86V8.86a1 1 0 0 0-1.5-.86L17 10.5V8a2 2 0 0 0-2-2H4z" />
                  </svg>
                  <span className="text-base font-bold text-[#2563eb] dark:text-[#3b82f6] tracking-tight">
                    {isHindi ? 'अपलोड' : 'Upload'}
                  </span>
                </button>
              )}

              {/* Notifications Button / Desktop Dropdown (only when signed in) */}
              {activeUid && (
                <div ref={notifRef} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof window !== 'undefined' && window.innerWidth < 768) {
                        setNotifDropdownOpen(false);
                        navigate('notifications');
                        return;
                      }
                      const opening = !notifDropdownOpen;
                      setNotifDropdownOpen(opening);
                      if (opening && unreadCount > 0) void markNotificationsAsRead();
                    }}
                    className={`min-w-10 min-h-10 p-2 rounded-xl transition-colors cursor-pointer relative flex items-center justify-center ${
                      isShortsPage
                        ? 'hover:bg-white/10 text-white'
                        : 'hover:bg-[#eff6ff] dark:hover:bg-[#1e293b] text-slate-700 dark:text-slate-300'
                    }`}
                    aria-label={t('notifications', 'Notifications')}
                    title={t('notifications', 'Notifications')}
                  >
                    <Bell className="w-5 h-5" />
                    {unreadCount > 0 && (
                      <span className="absolute top-1 right-1 min-w-4 h-4 px-0.5 bg-[#2563eb] text-white border-2 border-white dark:border-[#111827] rounded-full flex items-center justify-center text-[9px] font-black tabular-nums">
                        {unreadCount > 99 ? '99+' : unreadCount}
                      </span>
                    )}
                  </button>

                  {notifDropdownOpen && (
                    <div className="fixed inset-x-3 top-16 md:inset-x-auto md:absolute md:right-0 md:top-full md:mt-2 md:w-[22rem] max-h-[min(75dvh,34rem)] bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#334155] rounded-2xl shadow-2xl z-50 overflow-hidden flex flex-col">
                      <div className="p-4 border-b border-slate-100 dark:border-[#334155] flex items-center justify-between gap-2">
                        <span className="font-extrabold text-xs uppercase tracking-wider text-slate-900 dark:text-slate-100">{t('notifications', 'Notifications')}</span>
                        <div className="flex items-center gap-3">
                          {unreadCount > 0 && (
                            <button
                              type="button"
                              onClick={markNotificationsAsRead}
                              className="text-xs font-semibold text-[#2563eb] dark:text-[#3b82f6] hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <Check className="w-3.5 h-3.5" />
                              {t('mark_all_read', 'Mark all read')}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setNotifDropdownOpen(false);
                              navigate('notifications');
                            }}
                            className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:underline cursor-pointer whitespace-nowrap"
                          >
                            {isHindi ? 'सभी देखें' : 'View all'}
                          </button>
                        </div>
                      </div>
                      <div className="min-h-0 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                        {notifications.length === 0 ? (
                          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                            {t('no_notifications', 'No notifications yet.')}
                          </div>
                        ) : (
                          notifications.map((n) => {
                            const isSystem =
                              n.type === 'system' ||
                              n.actorId === 'system' ||
                              n.actorUsername === 'team_socialindia' ||
                              n.actorDisplayName === 'Team SocialIndia' ||
                              n.actorDisplayName === 'SocialIndia System';
                            return (
                              <div
                                key={n.notificationId}
                                onClick={() => {
                                  setNotifDropdownOpen(false);
                                  if (n.type === 'system' && n.title?.startsWith('Admin Alert:')) {
                                    navigate('admin');
                                  } else if (n.videoId) {
                                    navigate('watch', n.videoId);
                                  } else if (n.type === 'follow' && n.actorUsername && n.actorUsername !== 'team_socialindia') {
                                    navigate('creator', n.actorUsername);
                                  } else if (
                                    n.type === 'system' &&
                                    (n.title?.toLowerCase().includes('first video') ||
                                      n.title?.toLowerCase().includes('starter points') ||
                                      n.title?.includes('पहला वीडियो'))
                                  ) {
                                    navigate('upload');
                                  }
                                }}
                                className={`p-3.5 hover:bg-[#eff6ff] dark:hover:bg-[#1e293b] transition-colors cursor-pointer flex gap-3 items-start ${!n.read ? 'bg-[#eff6ff] dark:bg-blue-950/20' : ''}`}
                              >
                                <UserAvatar
                                  uid={isSystem ? 'system' : n.actorId}
                                  fallbackPhotoURL={isSystem ? '/socialindia-icon.png' : n.actorPhotoURL}
                                  fallbackDisplayName={isSystem ? 'Team SocialIndia' : (n.actorDisplayName || n.actorUsername)}
                                  size="xs"
                                  className="w-8 h-8 rounded-full shrink-0"
                                />
                                <div className="flex-1 min-w-0">
                                  <p className="text-[11px] font-extrabold text-slate-900 dark:text-slate-100 truncate">
                                    {isSystem ? 'Team SocialIndia' : (n.actorDisplayName || n.actorUsername || 'SocialIndia')}
                                  </p>
                                  {(n.title || (n.type === 'system' && n.actorDisplayName !== 'Team SocialIndia' && n.actorDisplayName !== 'SocialIndia System' ? n.actorDisplayName : '')) && (
                                    <p className="text-[10px] font-bold text-slate-600 dark:text-slate-300 mt-0.5">{n.title || n.actorDisplayName}</p>
                                  )}
                                  <p className="text-xs text-slate-700 dark:text-slate-200 font-medium leading-normal mt-0.5 break-words whitespace-pre-wrap">{n.message}</p>
                                  <span className="text-[10px] text-slate-400 dark:text-slate-500 block mt-1">{formatTimeAgo(n.createdAt) || formatShortDate(n.createdAt)}</span>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Quick Chat Access Button right next to Notifications (only when signed in) */}
              {activeUid && (
                <button
                  type="button"
                  onMouseEnter={() => {
                    void import('../pages/Chat');
                    void chatService.warmUserChats(activeUid);
                  }}
                  onPointerDown={() => {
                    void import('../pages/Chat');
                  }}
                  onFocus={() => {
                    void import('../pages/Chat');
                  }}
                  onClick={() => navigate('chat')}
                  className={`hidden md:inline-flex items-center justify-center p-2 rounded-xl transition-colors cursor-pointer relative ${
                    isShortsPage
                      ? 'hover:bg-white/10 text-white'
                      : 'hover:bg-[#eff6ff] dark:hover:bg-[#1e293b] text-slate-700 dark:text-slate-300'
                  }`}
                  aria-label={isHindi ? 'मैसेज और चैट' : 'Messages & Chat'}
                  title={isHindi ? 'चैट खोलें' : 'Chat'}
                >
                  <MessageCircle className="w-5 h-5" />
                </button>
              )}

          {/* User Account / Profile Area (Hidden on mobile top bar, accessible via YouTube-style 'You' bottom tab) */}
          {activeUid ? (
            <div ref={profileRef} className="hidden md:block relative">
              <button
                onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
                className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center ring-2 ring-transparent hover:ring-[#2563eb]/40 focus:ring-[#2563eb]/50 transition-all duration-200 shadow-xs cursor-pointer select-none active:scale-95 overflow-visible"
                aria-label="User account menu"
                aria-expanded={profileDropdownOpen}
              >
                <span className="w-full h-full rounded-full overflow-hidden flex items-center justify-center">
                  <UserAvatar 
                    key={activeUid}
                    uid={activeUid}
                    fallbackPhotoURL={currentUserProfile?.photoURL}
                    fallbackDisplayName={currentUserProfile?.displayName || currentUserProfile?.username}
                    size="sm"
                    className="w-full h-full text-xs"
                  />
                </span>
                {isChristmas && (
                  <SantaCap
                    className="absolute -top-[10px] -right-[4px] w-[24px] h-[18px] z-10"
                    style={{ transform: 'rotate(18deg)' }}
                  />
                )}
              </button>

              {profileDropdownOpen && (
                <div className="absolute right-0 top-full mt-2.5 w-[290px] sm:w-[320px] max-w-[calc(100vw-24px)] bg-white dark:bg-[#16171a] border border-slate-200/90 dark:border-[#27272a] rounded-2xl shadow-[0_12px_42px_rgba(0,0,0,0.12),0_4px_14px_rgba(0,0,0,0.06)] dark:shadow-[0_16px_48px_rgba(0,0,0,0.7)] z-50 overflow-hidden select-none animate-in fade-in zoom-in-95 duration-150 origin-top-right">
                  
                  {profileDropdownView === 'accounts' ? (
                    <div>
                      {/* Sub-menu Top Bar */}
                      <div className="flex items-center gap-2.5 px-3 py-3 border-b border-slate-100 dark:border-zinc-800/80 bg-slate-50/70 dark:bg-zinc-900/40">
                        <button
                          onClick={() => setProfileDropdownView('main')}
                          className="p-1 -ml-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-zinc-800 rounded-full transition-colors cursor-pointer"
                          title={isHindi ? 'वापस' : 'Back'}
                        >
                          <ArrowLeft className="w-4 h-4" />
                        </button>
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {isHindi ? 'खाते' : 'Accounts'}
                        </span>
                      </div>

                      {/* Current Active Account */}
                      <div className="p-2 border-b border-slate-100 dark:border-zinc-800/80">
                        <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                          {isHindi ? 'सक्रिय खाता' : 'Current account'}
                        </div>
                        <div className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200/50 dark:border-blue-900/40">
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <div className="relative shrink-0">
                              <UserAvatar 
                                key={`cur_${activeUid}`}
                                uid={activeUid}
                                fallbackPhotoURL={currentUserProfile?.photoURL}
                                fallbackDisplayName={currentUserProfile?.displayName || currentUserProfile?.username}
                                size="sm"
                                className="w-9 h-9 ring-2 ring-[#2563eb]"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                {currentUserProfile?.displayName || currentUserProfile?.username || 'User'}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                @{currentUserProfile?.username}
                                {typeof currentUserProfile?.followersCount === 'number' && (
                                  <span> · {currentUserProfile.followersCount} {isHindi ? 'फ़ॉलोअर्स' : 'followers'}</span>
                                )}
                              </p>
                            </div>
                          </div>
                          <div className="w-6 h-6 rounded-full bg-[#2563eb] text-white flex items-center justify-center shrink-0">
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </div>
                        </div>
                      </div>

                      {/* Other Saved Accounts List */}
                      {(() => {
                        const saved = accountService.getSavedAccounts().filter(a => a.uid !== activeUid);
                        return (
                          <div className="p-1.5 max-h-[200px] overflow-y-auto">
                            {saved.length > 0 && (
                              <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                                {isHindi ? 'अन्य खाते' : 'Other accounts'}
                              </div>
                            )}
                            {saved.map((acc) => (
                              <button
                                key={acc.uid}
                                disabled={switchingUid !== null}
                                onClick={async () => {
                                  if (currentUser || currentUserProfile) {
                                    accountService.syncCurrentProfile(currentUserProfile);
                                  }
                                  setSwitchingUid(acc.uid);
                                  const res = await accountService.switchToAccount(acc);
                                  setSwitchingUid(null);
                                  if (res.success) {
                                    setProfileDropdownOpen(false);
                                    setProfileDropdownView('main');
                                    void refreshProfile();
                                    addToast(isHindi ? `${acc.displayName || acc.username} में स्विच किया गया` : `Switched to ${acc.displayName || acc.username}`, 'success');
                                  } else if (res.requiresPassword) {
                                    setProfileDropdownOpen(false);
                                    setProfileDropdownView('main');
                                    openSwitchAccount();
                                  } else if (res.error) {
                                    addToast(res.error, 'error');
                                  }
                                }}
                                className="w-full px-2.5 py-2 rounded-xl hover:bg-slate-100/80 dark:hover:bg-[#25262c] flex items-center justify-between gap-2.5 transition-colors duration-150 cursor-pointer group text-left"
                              >
                                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                  <UserAvatar 
                                    key={acc.uid}
                                    uid={acc.uid}
                                    fallbackPhotoURL={acc.photoURL}
                                    fallbackDisplayName={acc.displayName || acc.username}
                                    size="sm"
                                    className="w-8 h-8 shrink-0"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 group-hover:text-[#2563eb] dark:group-hover:text-[#3b82f6] truncate">
                                      {acc.displayName || acc.username}
                                    </p>
                                    <p className="text-[10px] text-slate-400 dark:text-slate-500 truncate">
                                      @{acc.username}
                                      {typeof acc.subscribersCount === 'number' && (
                                        <span> · {acc.subscribersCount} {isHindi ? 'फ़ॉलोअर्स' : 'followers'}</span>
                                      )}
                                    </p>
                                  </div>
                                </div>
                                {switchingUid === acc.uid && (
                                  <Loader2 className="w-4 h-4 text-[#2563eb] animate-spin shrink-0" />
                                )}
                              </button>
                            ))}
                          </div>
                        );
                      })()}

                      {/* Footer Actions: Add Account & Sign Out */}
                      <div className="border-t border-slate-100 dark:border-[#27272a] p-1.5 space-y-0.5">
                        <button
                          onClick={() => {
                            setProfileDropdownOpen(false);
                            setProfileDropdownView('main');
                            safeSessionSet('si_skip_account_chooser', '1');
                            navigate('signin');
                          }}
                          className="w-full px-3 py-2 rounded-xl hover:bg-slate-100/80 dark:hover:bg-[#25262c] flex items-center gap-3 transition-colors duration-150 cursor-pointer group text-left"
                        >
                          <div className="w-5 h-5 flex items-center justify-center shrink-0 text-slate-500 dark:text-slate-400 group-hover:text-[#2563eb] dark:group-hover:text-[#3b82f6]">
                            <Plus className="w-4 h-4 stroke-[2.5]" />
                          </div>
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 group-hover:text-[#2563eb] dark:group-hover:text-[#3b82f6] flex-1">
                            {isHindi ? 'खाता जोड़ें' : 'Add account'}
                          </span>
                        </button>

                        <button
                          onClick={() => {
                            setProfileDropdownOpen(false);
                            setProfileDropdownView('main');
                            navigate('create-account');
                          }}
                          className="w-full px-3 py-2 rounded-xl hover:bg-slate-100/80 dark:hover:bg-[#25262c] flex items-center gap-3 transition-colors duration-150 cursor-pointer group text-left"
                        >
                          <div className="w-5 h-5 flex items-center justify-center shrink-0 text-slate-500 dark:text-slate-400 group-hover:text-[#2563eb] dark:group-hover:text-[#3b82f6]">
                            <UserPlus className="w-4 h-4 stroke-[2.2]" />
                          </div>
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 group-hover:text-[#2563eb] dark:group-hover:text-[#3b82f6] flex-1">
                            {isHindi ? 'खाता बनाएं' : 'Create account'}
                          </span>
                        </button>

                        <button
                          onClick={async () => {
                            setProfileDropdownOpen(false);
                            setProfileDropdownView('main');
                            await accountService.clearAllVaultSessions();
                            await handleSignOut();
                          }}
                          className="w-full px-3 py-2 rounded-xl hover:bg-rose-50/80 dark:hover:bg-rose-950/30 flex items-center gap-3 transition-colors duration-150 cursor-pointer group text-slate-700 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 text-left"
                        >
                          <div className="w-5 h-5 flex items-center justify-center shrink-0 text-slate-400 group-hover:text-rose-600 dark:group-hover:text-rose-400">
                            <LogOut className="w-4 h-4" />
                          </div>
                          <span className="text-xs font-semibold flex-1">
                            {isHindi ? 'सभी खातों से साइन आउट करें' : 'Sign out of all accounts'}
                          </span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      {/* 1. Profile Header (Clickable -> My Channel) */}
                      <div 
                        onClick={() => {
                          setProfileDropdownOpen(false);
                          navigate('creator', currentUserProfile?.username || activeUid);
                        }}
                        className="p-3.5 bg-slate-50/90 dark:bg-zinc-900/60 border-b border-slate-100 dark:border-zinc-800/80 hover:bg-slate-100/90 dark:hover:bg-zinc-900/90 transition-colors cursor-pointer group flex items-center gap-3"
                        title="View your channel"
                      >
                        <div className="relative w-10 h-10 shrink-0 overflow-visible">
                          <div className="w-10 h-10 rounded-full overflow-hidden border border-slate-200/80 dark:border-zinc-700 shadow-xs">
                            <UserAvatar 
                              key={`hdr_${activeUid}`}
                              uid={activeUid}
                              fallbackPhotoURL={currentUserProfile?.photoURL}
                              fallbackDisplayName={currentUserProfile?.displayName || currentUserProfile?.username}
                              size="md"
                              className="w-full h-full text-xs"
                            />
                          </div>
                          {isChristmas && (
                            <SantaCap
                              className="absolute -top-[10px] -left-[5px] w-[26px] h-[20px] z-10"
                              style={{ transform: 'rotate(-16deg)' }}
                            />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate group-hover:text-[#2563eb] dark:group-hover:text-[#3b82f6] transition-colors">
                            {currentUserProfile?.displayName || 'SocialIndia Creator'}
                          </p>
                          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                            @{currentUserProfile?.username || 'creator'}
                          </p>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 group-hover:text-[#2563eb] dark:group-hover:text-[#3b82f6] group-hover:translate-x-0.5 transition-all shrink-0 ml-auto" />
                      </div>

                      {/* 2. Account / Creator Group */}
                      <div className="p-1.5">
                        <button
                          onClick={() => {
                            setProfileDropdownOpen(false);
                            navigate('creator', currentUserProfile?.username || activeUid);
                          }}
                          className="w-full px-3 py-2 rounded-xl hover:bg-slate-100/80 dark:hover:bg-[#25262c] flex items-center gap-3 transition-colors duration-150 cursor-pointer group"
                        >
                          <div className="w-5 h-5 flex items-center justify-center shrink-0 text-slate-500 dark:text-slate-400 group-hover:text-[#2563eb] dark:group-hover:text-[#3b82f6] transition-colors">
                            <UserIcon className="w-4 h-4" />
                          </div>
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 group-hover:text-slate-900 dark:group-hover:text-white transition-colors flex-1 text-left">
                            {t('menu_your_channel', 'My Channel')}
                          </span>
                        </button>

                        <button
                          onClick={() => {
                            setProfileDropdownOpen(false);
                            navigate('studio');
                          }}
                          className="w-full px-3 py-2 rounded-xl hover:bg-slate-100/80 dark:hover:bg-[#25262c] flex items-center gap-3 transition-colors duration-150 cursor-pointer group"
                        >
                          <div className="w-5 h-5 flex items-center justify-center shrink-0 text-slate-500 dark:text-slate-400 group-hover:text-[#2563eb] dark:group-hover:text-[#3b82f6] transition-colors">
                            <LayoutDashboard className="w-4 h-4" />
                          </div>
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 group-hover:text-slate-900 dark:group-hover:text-white transition-colors flex-1 text-left">
                            {t('menu_creator_studio', 'Creator Studio')}
                          </span>
                        </button>
                      </div>

                      {/* 3. Platform Group */}
                      <div className="border-t border-slate-100 dark:border-[#27272a] p-1.5">
                        <button
                          onClick={() => {
                            const isDarkActive = document.documentElement.classList.contains('dark');
                            setTheme(isDarkActive ? 'light' : 'dark');
                          }}
                          className="w-full px-3 py-2 rounded-xl hover:bg-slate-100/80 dark:hover:bg-[#25262c] flex items-center gap-3 transition-colors duration-150 cursor-pointer group"
                        >
                          <div className="w-5 h-5 flex items-center justify-center shrink-0 text-slate-500 dark:text-slate-400 group-hover:text-[#2563eb] dark:group-hover:text-[#3b82f6] transition-colors">
                            {theme === 'dark' || (typeof window !== 'undefined' && document.documentElement.classList.contains('dark')) ? (
                              <Sun className="w-4 h-4 text-amber-400" />
                            ) : (
                              <Moon className="w-4 h-4 text-[#065fd4]" />
                            )}
                          </div>
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 group-hover:text-slate-900 dark:group-hover:text-white transition-colors flex-1 text-left">
                            {isHindi ? 'दिखावट: ' + (theme === 'dark' ? 'डार्क थीम' : 'लाइट थीम') : 'Appearance: ' + (theme === 'dark' ? 'Dark' : 'Light')}
                          </span>
                        </button>

                        <button
                          onClick={() => {
                            setProfileDropdownOpen(false);
                            navigate('settings');
                          }}
                          className="w-full px-3 py-2 rounded-xl hover:bg-slate-100/80 dark:hover:bg-[#25262c] flex items-center gap-3 transition-colors duration-150 cursor-pointer group"
                        >
                          <div className="w-5 h-5 flex items-center justify-center shrink-0 text-slate-500 dark:text-slate-400 group-hover:text-[#2563eb] dark:group-hover:text-[#3b82f6] transition-colors">
                            <Settings className="w-4 h-4" />
                          </div>
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 group-hover:text-slate-900 dark:group-hover:text-white transition-colors flex-1 text-left">
                            {t('menu_settings', 'Settings')}
                          </span>
                        </button>

                        <button
                          onClick={() => {
                            setProfileDropdownOpen(false);
                            navigate('settings', 'app_download');
                          }}
                          className="w-full px-3 py-2 rounded-xl hover:bg-emerald-50/80 dark:hover:bg-emerald-950/30 flex items-center gap-3 transition-colors duration-150 cursor-pointer group"
                        >
                          <div className="w-5 h-5 flex items-center justify-center shrink-0 text-emerald-600 dark:text-emerald-400">
                            <Smartphone className="w-4 h-4" />
                          </div>
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 group-hover:text-slate-900 dark:group-hover:text-white transition-colors flex-1 text-left flex items-center justify-between">
                            <span>{isHindi ? 'ऐप डाउनलोड करें (APK)' : 'Download App (APK)'}</span>
                            <span className="px-1.5 py-0.2 rounded-md bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 text-[9px] font-black uppercase">
                              APK
                            </span>
                          </span>
                        </button>

                        {currentUserProfile?.role === 'admin' && (
                          <button
                            onClick={() => {
                              setProfileDropdownOpen(false);
                              navigate('admin');
                            }}
                            className="w-full px-3 py-2 rounded-xl hover:bg-blue-50/70 dark:hover:bg-blue-950/30 flex items-center gap-3 transition-colors duration-150 cursor-pointer group"
                          >
                            <div className="w-5 h-5 flex items-center justify-center shrink-0 text-[#2563eb] dark:text-[#3b82f6]">
                              <ShieldCheck className="w-4 h-4" />
                            </div>
                            <span className="text-xs font-semibold text-[#2563eb] dark:text-[#3b82f6] flex-1 text-left">
                              {isHindi ? 'एडमिन हब' : 'Admin Hub'}
                            </span>
                          </button>
                        )}
                      </div>

                      {/* 4. Support Group */}
                      <div className="border-t border-slate-100 dark:border-[#27272a] p-1.5">
                        <button
                          onClick={() => {
                            setProfileDropdownOpen(false);
                            navigate('help');
                          }}
                          className="w-full px-3 py-2 rounded-xl hover:bg-slate-100/80 dark:hover:bg-[#25262c] flex items-center gap-3 transition-colors duration-150 cursor-pointer group"
                        >
                          <div className="w-5 h-5 flex items-center justify-center shrink-0 text-slate-500 dark:text-slate-400 group-hover:text-[#2563eb] dark:group-hover:text-[#3b82f6] transition-colors">
                            <HelpCircle className="w-4 h-4" />
                          </div>
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 group-hover:text-slate-900 dark:group-hover:text-white transition-colors flex-1 text-left">
                            {isHindi ? 'सहायता केंद्र' : 'Help Center'}
                          </span>
                        </button>

                        <button
                          onClick={() => {
                            setProfileDropdownOpen(false);
                            navigate('feedback');
                          }}
                          className="w-full px-3 py-2 rounded-xl hover:bg-slate-100/80 dark:hover:bg-[#25262c] flex items-center gap-3 transition-colors duration-150 cursor-pointer group"
                        >
                          <div className="w-5 h-5 flex items-center justify-center shrink-0 text-slate-500 dark:text-slate-400 group-hover:text-[#2563eb] dark:group-hover:text-[#3b82f6] transition-colors">
                            <MessageSquare className="w-4 h-4" />
                          </div>
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 group-hover:text-slate-900 dark:group-hover:text-white transition-colors flex-1 text-left">
                            {isHindi ? 'फ़ीडबैक भेजें' : 'Send Feedback'}
                          </span>
                        </button>
                      </div>

                      {/* 5. Account Switch & Sign Out */}
                      <div className="border-t border-slate-100 dark:border-[#27272a] p-1.5">
                        <button
                          onClick={() => setProfileDropdownView('accounts')}
                          className="w-full px-3 py-2 rounded-xl hover:bg-slate-100/80 dark:hover:bg-[#25262c] flex items-center gap-3 transition-colors duration-150 cursor-pointer group"
                        >
                          <div className="w-5 h-5 flex items-center justify-center shrink-0 text-slate-500 dark:text-slate-400 group-hover:text-[#2563eb] dark:group-hover:text-[#3b82f6] transition-colors">
                            <UserCheck className="w-4 h-4" />
                          </div>
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 group-hover:text-slate-900 dark:group-hover:text-white transition-colors flex-1 text-left">
                            {t('menu_switch_account', 'Switch Account')}
                          </span>
                          <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 group-hover:text-[#2563eb] dark:group-hover:text-[#3b82f6] group-hover:translate-x-0.5 transition-all shrink-0 ml-auto" />
                        </button>

                        <button
                          onClick={handleSignOut}
                          className="w-full px-3 py-2 rounded-xl hover:bg-rose-50/80 dark:hover:bg-rose-950/30 flex items-center gap-3 transition-colors duration-150 cursor-pointer group text-slate-700 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400"
                        >
                          <div className="w-5 h-5 flex items-center justify-center shrink-0 text-slate-400 group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors">
                            <LogOut className="w-4 h-4" />
                          </div>
                          <span className="text-xs font-semibold flex-1 text-left">
                            {t('sign_out', 'Sign Out')}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}

                </div>
              )}
            </div>
          ) : authLoading ? (
            <div className="hidden md:flex items-center gap-2 shrink-0">
              <div
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-slate-200 dark:bg-slate-800 animate-pulse"
                aria-label="Loading account"
              />
            </div>
          ) : (
            <div ref={guestRef} className="flex items-center gap-2 relative">
              <button
                type="button"
                onClick={() => navigate('signin')}
                className={`px-3 sm:px-3.5 py-1.5 rounded-full border font-semibold text-xs sm:text-sm flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 shrink-0 ${
                  isShortsPage
                    ? 'border-white/30 text-white hover:bg-white/10'
                    : 'border-slate-300/90 dark:border-slate-700 bg-transparent text-[#065fd4] dark:text-[#3ea6ff] hover:bg-blue-50/90 dark:hover:bg-blue-950/40 hover:border-blue-200 dark:hover:border-blue-800'
                }`}
              >
                <UserCircle2 className="w-5 h-5 shrink-0" />
                <span>{t('sign_in', 'Sign in')}</span>
              </button>
            </div>
          )}
                </div>
              </>
      </header>

      {/* MAIN LAYOUT */}
      <div className="flex flex-1 min-w-0 w-full relative">
        
        {/* Watch Page Drawer Overlay Backdrop (YouTube Style: keeps video full width without pushing) */}
        {isWatchPage && sidebarOpen && (
          <div 
            className="fixed inset-0 bg-black/40 z-[999] transition-opacity backdrop-blur-[2px]"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* SIDEBAR (Desktop Rail / Expanded Sidebar, or Watch Page Overlay Drawer) */}
        {(() => {
          const isMiniRail = !isWatchPage && (isChatPage || !sidebarOpen);
          const isHomeActive = route.path === 'home' && !route.searchParams?.category;
          const isExploreActive = route.path === 'explore' || route.path === 'community';
          const isTrendingActive = route.path === 'trending';
          const isClipsActive = route.path === 'shorts' && !route.param;
          const isFollowingActive = route.path === 'subscriptions';
          const isChatActive = route.path === 'chat' || route.path === 'messages';
          const isHistoryActive = route.path === 'history';
          const isLikedActive = route.path === 'liked' || route.path === 'liked-videos';
          const isPlaylistsActive = route.path === 'playlists' || route.path === 'playlist';
          const isSavedActive = route.path === 'saved';
          const isDownloadsActive = route.path === 'downloads';
          const isGetAppActive =
            route.path === 'settings' && (route.param === 'app_download' || route.param === 'download');
          const isAdminActive = route.path === 'admin';

          const navItemClass = (active: boolean) =>
            `w-full h-10 flex items-center justify-between gap-2 px-3 rounded-lg text-[13.5px] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40 ${
              active
                ? 'bg-slate-100 dark:bg-white/[0.1] text-slate-950 dark:text-white font-semibold'
                : 'text-slate-700 dark:text-slate-300 font-medium hover:bg-slate-100/75 dark:hover:bg-white/[0.06] hover:text-slate-950 dark:hover:text-white'
            }`;

          const navIconClass = (active: boolean) =>
            `w-[18px] h-[18px] shrink-0 transition-colors duration-150 ${
              active
                ? 'text-slate-950 dark:text-white'
                : 'text-slate-500 dark:text-slate-400'
            }`;

          const railItemClass = (active: boolean) =>
            `w-full py-2.5 px-1 rounded-lg flex flex-col items-center justify-center gap-1 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40 relative ${
              active
                ? 'bg-slate-100 dark:bg-white/[0.1] text-slate-950 dark:text-white font-semibold'
                : 'text-slate-600 dark:text-slate-400 font-medium hover:bg-slate-100/75 dark:hover:bg-white/[0.06] hover:text-slate-950 dark:hover:text-white'
            }`;

          const warmChat = () => {
            void import('../pages/Chat');
            if (activeUid) void chatService.warmUserChats(activeUid);
          };

          const handleNavLinkClick = (e: React.MouseEvent, action: () => void) => {
            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
              e.preventDefault();
              action();
            }
          };

          return (
            <aside
              aria-label={isHindi ? 'साइडबार नेविगेशन' : 'Sidebar navigation'}
              className={
                isWatchPage
                  ? `fixed inset-y-0 left-0 h-screen w-[248px] bg-white dark:bg-[#0f0f0f] border-r border-slate-200/80 dark:border-white/[0.08] z-[1000] transition-transform duration-200 ease-out select-none shadow-[0_12px_32px_rgba(0,0,0,0.18)] flex flex-col ${
                      sidebarOpen ? 'translate-x-0' : '-translate-x-full'
                    }`
                  : `hidden md:block shrink-0 bg-white dark:bg-[#0f0f0f] border-r border-slate-200/75 dark:border-white/[0.08] transition-[width] duration-200 ease-out z-30 select-none ${
                      isMiniRail ? 'w-[72px]' : 'w-[240px]'
                    }`
              }
            >
              {isWatchPage && (
                <div className="h-16 shrink-0 flex items-center justify-between px-4 border-b border-slate-200/75 dark:border-white/[0.08]">
                  <SocialIndiaLogo onClick={handleHomeClick} forceWhiteText={false} />
                  <button
                    type="button"
                    onClick={() => setSidebarOpen(false)}
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                    aria-label={isHindi ? 'मेनू बंद करें' : 'Close menu'}
                    title={isHindi ? 'बंद करें' : 'Close'}
                  >
                    <X className="w-[18px] h-[18px]" />
                  </button>
                </div>
              )}

              {isMiniRail ? (
                <nav
                  className={`${
                    isChatPage ? 'sticky top-0 h-screen' : 'sticky top-16 h-[calc(100vh-4rem)]'
                  } overflow-y-auto px-1.5 py-2.5 flex flex-col items-center gap-0.5 scrollbar-none`}
                >
                  <a
                    href="/"
                    onClick={(e) => handleNavLinkClick(e, handleHomeClick)}
                    aria-current={isHomeActive ? 'page' : undefined}
                    className={railItemClass(isHomeActive)}
                  >
                    <Home className="w-[19px] h-[19px]" strokeWidth={isHomeActive ? 2.25 : 1.75} />
                    <span className="text-[10.5px] leading-none truncate max-w-full">
                      {t('nav_home', 'Home')}
                    </span>
                  </a>

                  <a
                    href="/explore"
                    onClick={(e) => handleNavLinkClick(e, () => navigate('explore'))}
                    aria-current={isExploreActive ? 'page' : undefined}
                    className={railItemClass(isExploreActive)}
                  >
                    <Globe className="w-[19px] h-[19px]" strokeWidth={isExploreActive ? 2.25 : 1.75} />
                    <span className="text-[10.5px] leading-none truncate max-w-full">
                      {isHindi ? 'एक्सप्लोर' : 'Explore'}
                    </span>
                  </a>

                  <a
                    href="/trending"
                    onClick={(e) => handleNavLinkClick(e, () => navigate('trending'))}
                    aria-current={isTrendingActive ? 'page' : undefined}
                    className={railItemClass(isTrendingActive)}
                  >
                    <Flame className="w-[19px] h-[19px]" strokeWidth={isTrendingActive ? 2.25 : 1.75} />
                    <span className="text-[10.5px] leading-none truncate max-w-full">
                      {t('nav_trending', 'Trending')}
                    </span>
                  </a>

                  <a
                    href="/clips"
                    onClick={(e) => handleNavLinkClick(e, () => navigate('clips'))}
                    aria-current={isClipsActive ? 'page' : undefined}
                    className={railItemClass(isClipsActive)}
                  >
                    <ShortsLogo className="w-[19px] h-[19px]" />
                    <span className="text-[10.5px] leading-none truncate max-w-full">
                      {t('nav_shorts', 'Clips')}
                    </span>
                  </a>

                  <button
                    type="button"
                    onClick={() => navigate('subscriptions')}
                    aria-current={isFollowingActive ? 'page' : undefined}
                    className={railItemClass(isFollowingActive)}
                  >
                    <Users className="w-[19px] h-[19px]" strokeWidth={isFollowingActive ? 2.25 : 1.75} />
                    <span className="text-[10.5px] leading-none truncate max-w-full">
                      {isHindi ? 'फ़ॉलो' : 'Following'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate('chat')}
                    onMouseEnter={warmChat}
                    onPointerDown={() => { void import('../pages/Chat'); }}
                    onFocus={() => { void import('../pages/Chat'); }}
                    aria-current={isChatActive ? 'page' : undefined}
                    className={railItemClass(isChatActive)}
                  >
                    <span className="relative flex items-center justify-center">
                      <MessageCircle className="w-[19px] h-[19px]" strokeWidth={isChatActive ? 2.25 : 1.75} />
                      {unreadChatCount > 0 && (
                        <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-blue-600 text-white text-[9.5px] font-semibold tabular-nums flex items-center justify-center">
                          {unreadChatCount > 9 ? '9+' : unreadChatCount}
                        </span>
                      )}
                    </span>
                    <span className="text-[10.5px] leading-none truncate max-w-full">
                      {isHindi ? 'चैट' : 'Chat'}
                    </span>
                  </button>

                  <div className="w-8 h-px bg-slate-200/80 dark:bg-white/[0.08] my-1.5" />

                  <button
                    type="button"
                    onClick={() => navigate('history')}
                    aria-current={isHistoryActive ? 'page' : undefined}
                    className={railItemClass(isHistoryActive)}
                  >
                    <Clock className="w-[19px] h-[19px]" strokeWidth={isHistoryActive ? 2.25 : 1.75} />
                    <span className="text-[10.5px] leading-none truncate max-w-full">
                      {isHindi ? 'इतिहास' : 'History'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate('playlists')}
                    aria-current={isPlaylistsActive ? 'page' : undefined}
                    className={railItemClass(isPlaylistsActive)}
                  >
                    <ListVideo className="w-[19px] h-[19px]" strokeWidth={isPlaylistsActive ? 2.25 : 1.75} />
                    <span className="text-[10.5px] leading-none truncate max-w-full">
                      {isHindi ? 'प्लेलिस्ट' : 'Playlists'}
                    </span>
                  </button>

                  <a
                    href="/downloads"
                    onClick={(e) => handleNavLinkClick(e, () => navigate('downloads'))}
                    aria-current={isDownloadsActive ? 'page' : undefined}
                    className={railItemClass(isDownloadsActive)}
                  >
                    <ArrowDownToLine className="w-[19px] h-[19px]" strokeWidth={isDownloadsActive ? 2.25 : 1.75} />
                    <span className="text-[10.5px] leading-none truncate max-w-full">
                      {isHindi ? 'ऑफ़लाइन' : 'Offline'}
                    </span>
                  </a>
                </nav>
              ) : (
                <nav
                  className={`${
                    isWatchPage
                      ? 'flex-1 min-h-0 overflow-y-auto'
                      : 'sticky top-16 h-[calc(100vh-4rem)] overflow-y-auto'
                  } px-3 py-3 flex flex-col justify-between gap-4 scrollbar-none`}
                >
                  <div className="space-y-4">
                    {/* Primary Navigation */}
                    <div className="space-y-0.5">
                      <a
                        href="/"
                        onClick={(e) => handleNavLinkClick(e, handleHomeClick)}
                        aria-current={isHomeActive ? 'page' : undefined}
                        className={navItemClass(isHomeActive)}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <Home className={navIconClass(isHomeActive)} strokeWidth={isHomeActive ? 2.2 : 1.8} />
                          <span className="truncate">{t('nav_home', 'Home')}</span>
                        </span>
                      </a>

                      <a
                        href="/explore"
                        onClick={(e) => handleNavLinkClick(e, () => navigate('explore'))}
                        aria-current={isExploreActive ? 'page' : undefined}
                        className={navItemClass(isExploreActive)}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <Globe className={navIconClass(isExploreActive)} strokeWidth={isExploreActive ? 2.2 : 1.8} />
                          <span className="truncate">{isHindi ? 'एक्सप्लोर' : 'Explore'}</span>
                        </span>
                      </a>

                      <a
                        href="/trending"
                        onClick={(e) => handleNavLinkClick(e, () => navigate('trending'))}
                        aria-current={isTrendingActive ? 'page' : undefined}
                        className={navItemClass(isTrendingActive)}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <Flame className={navIconClass(isTrendingActive)} strokeWidth={isTrendingActive ? 2.2 : 1.8} />
                          <span className="truncate">{t('nav_trending', 'Trending')}</span>
                        </span>
                      </a>

                      <a
                        href="/clips"
                        onClick={(e) => handleNavLinkClick(e, () => navigate('clips'))}
                        aria-current={isClipsActive ? 'page' : undefined}
                        className={navItemClass(isClipsActive)}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <ShortsLogo className={`w-[18px] h-[18px] shrink-0 ${isClipsActive ? 'opacity-100' : 'opacity-85'}`} />
                          <span className="truncate">{t('nav_shorts', 'Clips')}</span>
                        </span>
                      </a>
                    </div>

                    <div className="h-px bg-slate-200/75 dark:bg-white/[0.07] mx-1" />

                    {/* Network */}
                    <div className="space-y-0.5">
                      <p className="px-3 pb-1 text-[12px] font-semibold text-slate-500 dark:text-slate-400">
                        {isHindi ? 'नेटवर्क' : 'Network'}
                      </p>

                      <button
                        type="button"
                        onClick={() => navigate('subscriptions')}
                        aria-current={isFollowingActive ? 'page' : undefined}
                        className={navItemClass(isFollowingActive)}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <Users className={navIconClass(isFollowingActive)} strokeWidth={isFollowingActive ? 2.2 : 1.8} />
                          <span className="truncate">{t('nav_subscriptions', 'Following')}</span>
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => navigate('chat')}
                        onMouseEnter={warmChat}
                        onPointerDown={() => { void import('../pages/Chat'); }}
                        onFocus={() => { void import('../pages/Chat'); }}
                        aria-current={isChatActive ? 'page' : undefined}
                        className={navItemClass(isChatActive)}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <MessageCircle className={navIconClass(isChatActive)} strokeWidth={isChatActive ? 2.2 : 1.8} />
                          <span className="truncate">{t('nav_chat', 'Messages')}</span>
                        </span>
                        {unreadChatCount > 0 && (
                          <span
                            aria-label={isHindi ? `${unreadChatCount} अपठित संदेश` : `${unreadChatCount} unread messages`}
                            className="min-w-[20px] h-5 px-1.5 rounded-full bg-blue-600 text-white text-[11px] font-semibold tabular-nums inline-flex items-center justify-center shrink-0"
                          >
                            {unreadChatCount > 99 ? '99+' : unreadChatCount}
                          </span>
                        )}
                      </button>
                    </div>

                    <div className="h-px bg-slate-200/75 dark:bg-white/[0.07] mx-1" />

                    {/* Library */}
                    <div className="space-y-0.5">
                      <p className="px-3 pb-1 text-[12px] font-semibold text-slate-500 dark:text-slate-400">
                        {isHindi ? 'आपकी लाइब्रेरी' : 'Library'}
                      </p>

                      <button
                        type="button"
                        onClick={() => navigate('history')}
                        aria-current={isHistoryActive ? 'page' : undefined}
                        className={navItemClass(isHistoryActive)}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <Clock className={navIconClass(isHistoryActive)} strokeWidth={isHistoryActive ? 2.2 : 1.8} />
                          <span className="truncate">{t('nav_history', 'Watch history')}</span>
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => navigate('liked')}
                        aria-current={isLikedActive ? 'page' : undefined}
                        className={navItemClass(isLikedActive)}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <ThumbsUp className={navIconClass(isLikedActive)} strokeWidth={isLikedActive ? 2.2 : 1.8} />
                          <span className="truncate">{t('nav_liked_videos', isHindi ? 'पसंद किए गए' : 'Liked videos')}</span>
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => navigate('playlists')}
                        aria-current={isPlaylistsActive ? 'page' : undefined}
                        className={navItemClass(isPlaylistsActive)}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <ListVideo className={navIconClass(isPlaylistsActive)} strokeWidth={isPlaylistsActive ? 2.2 : 1.8} />
                          <span className="truncate">{t('nav_playlists', 'Playlists')}</span>
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => navigate('saved')}
                        aria-current={isSavedActive ? 'page' : undefined}
                        className={navItemClass(isSavedActive)}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <Bookmark className={navIconClass(isSavedActive)} strokeWidth={isSavedActive ? 2.2 : 1.8} />
                          <span className="truncate">{isHindi ? 'बाद में देखें' : 'Watch later'}</span>
                        </span>
                      </button>

                      <a
                        href="/downloads"
                        onClick={(e) => handleNavLinkClick(e, () => navigate('downloads'))}
                        aria-current={isDownloadsActive ? 'page' : undefined}
                        className={navItemClass(isDownloadsActive)}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <ArrowDownToLine className={navIconClass(isDownloadsActive)} strokeWidth={isDownloadsActive ? 2.2 : 1.8} />
                          <span className="truncate">{t('nav_downloads', 'Downloads')}</span>
                        </span>
                      </a>
                    </div>

                    <div className="h-px bg-slate-200/75 dark:bg-white/[0.07] mx-1" />

                    {/* App & Admin */}
                    <div className="space-y-0.5">
                      <button
                        type="button"
                        onClick={() => navigate('settings', 'app_download')}
                        aria-current={isGetAppActive ? 'page' : undefined}
                        className={navItemClass(isGetAppActive)}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <Smartphone className={navIconClass(isGetAppActive)} strokeWidth={isGetAppActive ? 2.2 : 1.8} />
                          <span className="truncate">{isHindi ? 'मोबाइल ऐप' : 'Get app'}</span>
                        </span>
                        <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 shrink-0">
                          Android
                        </span>
                      </button>

                      {currentUserProfile?.role === 'admin' && (
                        <button
                          type="button"
                          onClick={() => navigate('admin')}
                          aria-current={isAdminActive ? 'page' : undefined}
                          className={`w-full h-10 flex items-center gap-3 px-3 rounded-lg text-[13.5px] transition-colors duration-150 cursor-pointer ${
                            isAdminActive
                              ? 'bg-red-50 dark:bg-red-950/35 text-red-700 dark:text-red-400 font-semibold'
                              : 'text-red-600 dark:text-red-400 font-medium hover:bg-red-50/70 dark:hover:bg-red-950/25'
                          }`}
                        >
                          <ShieldCheck className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
                          <span className="truncate">{t('nav_admin', 'Admin Hub')}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Quiet Footer Links */}
                  <div className="pt-3.5 pb-1 border-t border-slate-200/75 dark:border-white/[0.07] px-3 space-y-2.5">
                    {[
                      [
                        [t('nav_about', 'About'), 'about'],
                        [isHindi ? 'संपर्क' : 'Contact', 'contact'],
                        [t('nav_help', 'Help'), 'help'],
                        [isHindi ? 'सामान्य प्रश्न' : 'FAQ', 'faq'],
                      ],
                      [
                        [isHindi ? 'शर्तें' : 'Terms', 'terms'],
                        [isHindi ? 'गोपनीयता' : 'Privacy', 'privacy'],
                        [isHindi ? 'शिकायत निवारण' : 'Grievance', 'grievance'],
                      ],
                    ].map((group, idx) => (
                      <div
                        key={idx}
                        className="flex flex-wrap gap-x-2.5 gap-y-1 text-[11.5px] leading-snug text-slate-500 dark:text-slate-400"
                      >
                        {group.map(([label, path]) => {
                          const href = path === 'home' ? '/' : `/${path}`;
                          const isActive = route.path === path;
                          return (
                            <a
                              key={path}
                              href={href}
                              onClick={(e) => handleNavLinkClick(e, () => navigate(path))}
                              className={`transition-colors cursor-pointer whitespace-nowrap hover:text-slate-900 dark:hover:text-white ${
                                isActive ? 'text-slate-900 dark:text-white font-semibold' : ''
                              }`}
                            >
                              {label}
                            </a>
                          );
                        })}
                      </div>
                    ))}
                    <p className="text-[11px] text-slate-400 dark:text-slate-500">
                      © {new Date().getFullYear()} SocialIndia · {isHindi ? 'भारत द्वारा निर्मित' : 'Built by Bharat'}
                    </p>
                  </div>
                </nav>
              )}
            </aside>
          );
        })()}

        {/* CONTENT VIEWPORT */}
        <main className={`flex-1 min-w-0 ${isChatPage ? 'pb-0 overflow-hidden' : isShortsPage ? 'pb-0 md:pb-8 overflow-hidden md:overflow-x-clip md:overflow-y-visible' : isWatchPage ? 'pb-0 md:pb-8 overflow-x-clip overflow-y-visible' : shouldHideBottomNav ? 'pb-0 md:pb-8 overflow-x-clip overflow-y-visible' : 'pb-16 md:pb-8 overflow-x-clip overflow-y-visible'}`}>
          {children}
        </main>
      </div>

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <nav
        aria-label={isHindi ? 'मुख्य नेविगेशन' : 'Mobile navigation'}
        className={`${shouldHideBottomNav ? 'hidden' : 'block md:hidden'} fixed bottom-0 left-0 right-0 pb-safe z-40 select-none backdrop-blur-md transition-colors duration-150 ${
          isShortsPage
            ? 'border-t border-white/10 bg-[#090a0d]/95 text-white'
            : 'border-t border-slate-200/80 dark:border-white/[0.08] bg-white/95 dark:bg-[#0f0f0f]/95 text-slate-900 dark:text-slate-100'
        }`}
      >
        <div className="mx-auto grid h-[56px] w-full max-w-xl grid-cols-5 items-stretch">
          {(() => {
            const isHomeActive = route.path === 'home' && !route.searchParams?.category;
            const isClipsActive = route.path === 'shorts';
            const isChatTabActive = route.path === 'chat' || route.path === 'messages';
            const isYouActive =
              route.path === 'profile-menu' || route.path === 'creator' || route.path === 'channel';

            const inactiveTone = isShortsPage
              ? 'text-white/60 hover:text-white'
              : 'text-slate-500 dark:text-[#9ca3af] hover:text-slate-900 dark:hover:text-white';
            const activeTone = isShortsPage
              ? 'text-white'
              : 'text-blue-600 dark:text-white';
            const indicatorTone = isShortsPage
              ? 'bg-white'
              : 'bg-blue-600 dark:bg-white';

            return (
              <>
                {/* Home */}
                <button
                  type="button"
                  onClick={handleHomeClick}
                  aria-current={isHomeActive ? 'page' : undefined}
                  className={`relative flex flex-col items-center justify-center gap-0.5 min-w-0 h-full px-1 transition-colors duration-150 active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 cursor-pointer ${
                    isHomeActive ? activeTone : inactiveTone
                  }`}
                >
                  {isHomeActive && (
                    <span
                      aria-hidden="true"
                      className={`absolute top-0 left-1/2 -translate-x-1/2 w-5 h-[2.5px] rounded-b-full ${indicatorTone}`}
                    />
                  )}
                  <span className="h-6 w-6 flex items-center justify-center">
                    <Home className="w-[21px] h-[21px]" strokeWidth={isHomeActive ? 2.4 : 1.85} />
                  </span>
                  <span className={`text-[10.5px] leading-none truncate max-w-full ${isHomeActive ? 'font-bold' : 'font-medium'}`}>
                    {t('nav_home', 'Home')}
                  </span>
                </button>

                {/* Clips */}
                <button
                  type="button"
                  onClick={() => navigate('clips')}
                  aria-current={isClipsActive ? 'page' : undefined}
                  className={`relative flex flex-col items-center justify-center gap-0.5 min-w-0 h-full px-1 transition-colors duration-150 active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 cursor-pointer ${
                    isClipsActive ? activeTone : inactiveTone
                  }`}
                >
                  {isClipsActive && (
                    <span
                      aria-hidden="true"
                      className={`absolute top-0 left-1/2 -translate-x-1/2 w-5 h-[2.5px] rounded-b-full ${indicatorTone}`}
                    />
                  )}
                  <span className="h-6 w-6 flex items-center justify-center">
                    <ShortsLogo className="w-[22px] h-[22px]" />
                  </span>
                  <span className={`text-[10.5px] leading-none truncate max-w-full ${isClipsActive ? 'font-bold' : 'font-medium'}`}>
                    {t('nav_shorts', 'Clips')}
                  </span>
                </button>

                {/* Create (+) */}
                <button
                  type="button"
                  onClick={() => triggerProtectedAction(() => setCreateActionSheetOpen(true))}
                  aria-label={t('create_video', 'Create')}
                  title={t('create_video', 'Create')}
                  className="flex items-center justify-center min-w-0 h-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 cursor-pointer"
                >
                  <span
                    className={`w-10 h-10 rounded-full flex items-center justify-center transition-transform duration-150 active:scale-95 shadow-xs ${
                      isShortsPage
                        ? 'bg-white text-slate-950'
                        : 'bg-slate-900 dark:bg-white text-white dark:text-[#0f0f0f]'
                    }`}
                  >
                    <Plus className="w-5 h-5 stroke-[2.5]" />
                  </span>
                </button>

                {/* Chat (moved from top bar, replacing Explore) */}
                <button
                  type="button"
                  onPointerDown={() => {
                    void import('../pages/Chat');
                    if (activeUid) void chatService.warmUserChats(activeUid);
                  }}
                  onClick={() => navigate('chat')}
                  aria-current={isChatTabActive ? 'page' : undefined}
                  aria-label={isHindi ? 'मैसेज और चैट' : 'Messages & Chat'}
                  className={`relative flex flex-col items-center justify-center gap-0.5 min-w-0 h-full px-1 transition-colors duration-150 active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 cursor-pointer ${
                    isChatTabActive ? activeTone : inactiveTone
                  }`}
                >
                  {isChatTabActive && (
                    <span
                      aria-hidden="true"
                      className={`absolute top-0 left-1/2 -translate-x-1/2 w-5 h-[2.5px] rounded-b-full ${indicatorTone}`}
                    />
                  )}
                  <span className="relative h-6 w-6 flex items-center justify-center">
                    <MessageCircle className="w-[21px] h-[21px]" strokeWidth={isChatTabActive ? 2.4 : 1.85} />
                    {unreadChatCount > 0 && (
                      <span
                        aria-label={isHindi ? `${unreadChatCount} अपठित संदेश` : `${unreadChatCount} unread messages`}
                        className="absolute -top-1 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-red-600 text-white text-[9.5px] font-bold leading-none flex items-center justify-center ring-2 ring-white dark:ring-[#0f0f0f]"
                      >
                        {unreadChatCount > 99 ? '99+' : unreadChatCount}
                      </span>
                    )}
                  </span>
                  <span className={`text-[10.5px] leading-none truncate max-w-full ${isChatTabActive ? 'font-bold' : 'font-medium'}`}>
                    {isHindi ? 'चैट' : 'Chat'}
                  </span>
                </button>

                {/* You */}
                <button
                  type="button"
                  onClick={() => navigate('profile-menu')}
                  aria-current={isYouActive ? 'page' : undefined}
                  className={`relative flex flex-col items-center justify-center gap-0.5 min-w-0 h-full px-1 transition-colors duration-150 active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 cursor-pointer ${
                    isYouActive ? activeTone : inactiveTone
                  }`}
                >
                  {isYouActive && (
                    <span
                      aria-hidden="true"
                      className={`absolute top-0 left-1/2 -translate-x-1/2 w-5 h-[2.5px] rounded-b-full ${indicatorTone}`}
                    />
                  )}
                  <span className="h-6 w-6 flex items-center justify-center">
                    {activeUid ? (
                      <span className="relative w-6 h-6 flex items-center justify-center overflow-visible">
                        <span
                          className={`w-6 h-6 rounded-full overflow-hidden flex items-center justify-center transition-shadow ${
                            isYouActive
                              ? isShortsPage
                                ? 'ring-2 ring-white'
                                : 'ring-2 ring-blue-600 dark:ring-white'
                              : isShortsPage
                                ? 'ring-1 ring-white/30'
                                : 'ring-1 ring-slate-300/80 dark:ring-white/20'
                          }`}
                        >
                          <UserAvatar
                            key={`bot_${activeUid}`}
                            uid={activeUid}
                            fallbackPhotoURL={currentUserProfile?.photoURL}
                            fallbackDisplayName={currentUserProfile?.displayName || currentUserProfile?.username}
                            size="xs"
                            className="h-full w-full text-[10px]"
                          />
                        </span>
                        {isChristmas && (
                          <SantaCap
                            className="absolute -top-[8px] -right-[3px] w-[17px] h-[13px] z-10"
                            style={{ transform: 'rotate(16deg)' }}
                          />
                        )}
                      </span>
                    ) : (
                      <UserIcon className="w-[21px] h-[21px]" strokeWidth={isYouActive ? 2.4 : 1.85} />
                    )}
                  </span>
                  <span className={`text-[10.5px] leading-none truncate max-w-full ${isYouActive ? 'font-bold' : 'font-medium'}`}>
                    {isHindi ? 'आप' : 'You'}
                  </span>
                </button>
              </>
            );
          })()}
        </div>
      </nav>

      {/* TOAST PANEL */}
      <ToastContainer />

      {/* SIGN IN/SIGN UP OVERLAY */}
      <AuthModal 
        isOpen={authModalOpen} 
        onClose={() => setAuthModalOpen(false)}
        onSuccess={() => {
          if (authSuccessCallback) {
            authSuccessCallback();
            setAuthSuccessCallback(undefined);
          }
        }}
      />

      {/* MOBILE FULL-SCREEN NATIVE SEARCH SCREEN */}
      {mobileSearchOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isHindi ? 'खोजें' : 'Search SocialIndia'}
          className="fixed inset-0 z-[120] md:hidden bg-white dark:bg-[#0f0f0f] text-slate-900 dark:text-[#f1f1f1] flex flex-col pt-safe animate-in fade-in duration-150"
        >
          {/* Native Mobile Top Search Bar */}
          <form
            onSubmit={handleSearchSubmit}
            className="h-14 pl-2 pr-3 flex items-center gap-1.5 border-b border-slate-100 dark:border-white/[0.06] shrink-0"
          >
            <button
              type="button"
              onClick={() => setMobileSearchOpen(false)}
              className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-slate-900 dark:text-white active:bg-slate-100 dark:active:bg-white/10 cursor-pointer shrink-0 transition-colors"
              aria-label={isHindi ? 'वापस जाएं' : 'Back'}
            >
              <ArrowLeft className="w-5 h-5 stroke-[2.2]" />
            </button>

            <div className="flex-1 min-w-0 h-10 px-3.5 rounded-full bg-[#f2f2f2] dark:bg-[#222222] flex items-center gap-2">
              <input
                ref={mobileSearchInputRef}
                type="search"
                enterKeyHint="search"
                autoFocus
                placeholder={isHindi ? 'SocialIndia पर खोजें' : 'Search SocialIndia'}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full min-w-0 bg-transparent text-[15px] font-normal text-slate-900 dark:text-[#f1f1f1] placeholder:text-slate-500 dark:placeholder:text-[#888888] focus:outline-none [&::-webkit-search-cancel-button]:hidden"
              />
              {searchQuery && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      mobileSearchInputRef.current?.focus();
                    }}
                    className="min-w-[32px] min-h-[32px] rounded-full flex items-center justify-center text-slate-500 dark:text-[#aaaaaa] active:bg-slate-200 dark:active:bg-white/10 cursor-pointer shrink-0"
                    aria-label={isHindi ? 'साफ़ करें' : 'Clear search'}
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <button
                    type="submit"
                    className="min-w-[32px] min-h-[32px] rounded-full flex items-center justify-center text-slate-900 dark:text-white active:bg-slate-200 dark:active:bg-white/10 cursor-pointer shrink-0"
                    aria-label={isHindi ? 'खोजें' : 'Submit search'}
                  >
                    <Search className="w-4 h-4 stroke-[2.2]" />
                  </button>
                </>
              )}
            </div>
          </form>

          {/* Flat Native Recent Searches & Suggestions List */}
          <div className="flex-1 overflow-y-auto pb-safe overscroll-contain">
            {(() => {
              const queryTrim = searchQuery.trim().toLowerCase();
              const matchedHistory = queryTrim
                ? searchHistory.filter(h => h.query.toLowerCase().includes(queryTrim))
                : searchHistory;

              const matchedSuggestions = queryTrim
                ? POPULAR_SEARCH_SUGGESTIONS.filter(
                    s =>
                      s.toLowerCase().includes(queryTrim) &&
                      !matchedHistory.some(h => h.query.toLowerCase() === s.toLowerCase())
                  )
                : matchedHistory.length === 0
                  ? POPULAR_SEARCH_SUGGESTIONS
                  : [];

              return (
                <div>
                  {matchedHistory.length > 0 && (
                    <div>
                      <div className="px-4 pt-3.5 pb-1.5 flex items-center justify-between gap-3">
                        <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-[#aaaaaa]">
                          {isHindi ? 'हाल की खोजें' : 'RECENT SEARCHES'}
                        </span>
                        <button
                          type="button"
                          onClick={() => searchHistoryService.clearHistory()}
                          className="text-xs font-medium text-red-600 dark:text-[#ff4e45] py-1 px-1 cursor-pointer active:opacity-70"
                        >
                          {isHindi ? 'इतिहास साफ़ करें' : 'Clear history'}
                        </button>
                      </div>

                      <div>
                        {matchedHistory.map((item) => (
                          <div
                            key={item.id}
                            onClick={() => executeSearch(item.query)}
                            className="min-h-[48px] px-4 flex items-center justify-between gap-3 active:bg-slate-100 dark:active:bg-white/[0.06] cursor-pointer transition-colors"
                          >
                            <History className="w-[18px] h-[18px] text-slate-500 dark:text-[#aaaaaa] shrink-0" />
                            <span className="flex-1 min-w-0 text-[15px] font-normal text-slate-900 dark:text-[#f1f1f1] truncate">
                              {item.query}
                            </span>
                            <div className="flex items-center shrink-0 -mr-2">
                              {queryTrim && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSearchQuery(item.query);
                                    mobileSearchInputRef.current?.focus();
                                  }}
                                  className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-500 dark:text-[#aaaaaa] active:text-slate-900 dark:active:text-white cursor-pointer"
                                  aria-label={isHindi ? 'सर्च बॉक्स में भरें' : 'Insert search'}
                                >
                                  <ArrowUpLeft className="w-[18px] h-[18px]" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  searchHistoryService.removeQuery(item.id);
                                }}
                                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-500 dark:text-[#aaaaaa] active:text-slate-900 dark:active:text-white cursor-pointer"
                                aria-label={isHindi ? 'हटाएं' : 'Remove'}
                              >
                                <X className="w-[18px] h-[18px]" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {matchedSuggestions.length > 0 && (
                    <div className={matchedHistory.length > 0 ? 'mt-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]' : ''}>
                      {matchedHistory.length === 0 && (
                        <div className="px-4 pt-3.5 pb-1.5">
                          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-[#aaaaaa]">
                            {isHindi ? 'लोकप्रिय खोजें' : 'POPULAR SEARCHES'}
                          </span>
                        </div>
                      )}
                      <div>
                        {matchedSuggestions.map((term, i) => (
                          <div
                            key={i}
                            onClick={() => executeSearch(term)}
                            className="min-h-[48px] px-4 flex items-center justify-between gap-3 active:bg-slate-100 dark:active:bg-white/[0.06] cursor-pointer transition-colors"
                          >
                            <Search className="w-[18px] h-[18px] text-slate-500 dark:text-[#aaaaaa] shrink-0" />
                            <span className="flex-1 min-w-0 text-[15px] font-normal text-slate-900 dark:text-[#f1f1f1] truncate">
                              {term}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSearchQuery(term);
                                mobileSearchInputRef.current?.focus();
                              }}
                              className="min-w-[40px] min-h-[40px] -mr-2 flex items-center justify-center text-slate-500 dark:text-[#aaaaaa] active:text-slate-900 dark:active:text-white cursor-pointer shrink-0"
                              aria-label={isHindi ? 'सर्च बॉक्स में भरें' : 'Insert search'}
                            >
                              <ArrowUpLeft className="w-[18px] h-[18px]" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Hidden Native Mobile Video Gallery Picker (Mounted in AppShell so it persists after sheet closes) */}
      <input
        ref={mobileVideoPickerRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) {
            setPendingUploadFile(file);
            navigate('upload', undefined, { mode: 'video' });
          }
        }}
      />

      {/* MOBILE CREATE ACTION SHEET (YouTube-style: Create Short vs Upload Video vs Post) */}
      <CreateActionSheet 
        isOpen={createActionSheetOpen}
        onClose={() => setCreateActionSheetOpen(false)}
        onCreateShort={() => {
          stopAllMediaPlayback();
          setMobileShortsStudioOpen(true);
        }}
        onUploadVideo={() => {
          if (typeof window !== 'undefined' && window.innerWidth < 768 && mobileVideoPickerRef.current) {
            mobileVideoPickerRef.current.value = '';
            mobileVideoPickerRef.current.click();
          } else {
            navigate('upload', undefined, { mode: 'video' });
          }
        }}
        isFirstTimeCreator={Boolean(
          activeUid &&
          currentUserProfile &&
          (currentUserProfile.videosCount ?? 0) === 0 &&
          !hasCreatorUploadedLocally(activeUid)
        )}
        onCreatePost={() => {
          setCreateActionSheetOpen(false);
          if (!activeUid) {
            setAuthModalOpen(true);
            return;
          }
          const handle = currentUserProfile?.username || (currentUser?.email ? currentUser.email.split('@')[0] : (currentUser?.uid || activeUid));
          navigate('creator', handle, { tab: 'posts' });
        }}
      />

      {/* MOBILE DEDICATED YOUTUBE SHORTS CREATION STUDIO */}
      <MobileShortsStudio
        isOpen={mobileShortsStudioOpen}
        onClose={() => setMobileShortsStudioOpen(false)}
      />
    </div>
  );
};
