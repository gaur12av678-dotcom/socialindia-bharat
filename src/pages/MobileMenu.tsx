import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { useRouter } from '../hooks/useRouter';
import { historyService } from '../services/historyService';
import { HistoryItem } from '../types';
import {
  User as UserIcon,
  Settings,
  Bookmark,
  LogOut,
  RefreshCw,
  ListVideo,
  ArrowDownToLine,
  ThumbsUp,
  Clapperboard,
  ShieldCheck,
  HelpCircle,
  MessageSquare,
  Search,
  FileText,
  ChevronRight,
  Pencil,
  CheckCircle2,
  Film,
  Bell,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { UserAvatar } from '../components/UserAvatar';

const persistentMobileHistoryByUid = new Map<string, HistoryItem[]>();

interface HistoryThumbnailProps {
  src?: string;
  alt: string;
}

const HistoryThumbnail: React.FC<HistoryThumbnailProps> = ({ src, alt }) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-slate-100 dark:bg-white/[0.06] text-slate-400 dark:text-slate-500">
        <Film className="w-5 h-5 stroke-[1.75]" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      className="w-full h-full object-cover transition-opacity duration-200 group-active:opacity-85"
    />
  );
};

interface MenuRowProps {
  icon: React.ReactNode;
  label: string;
  subtitle?: string;
  onClick: () => void;
  trailing?: React.ReactNode;
  tone?: 'default' | 'danger';
  showChevron?: boolean;
  insetDivider?: boolean;
}

const MenuRow: React.FC<MenuRowProps> = ({
  icon,
  label,
  subtitle,
  onClick,
  trailing,
  tone = 'default',
  showChevron = true,
  insetDivider = false,
}) => {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 active:bg-slate-100 dark:active:bg-white/[0.06] hover:bg-slate-50 dark:hover:bg-white/[0.04] ${
        insetDivider ? 'relative after:content-[""] after:absolute after:bottom-0 after:right-4 after:left-[52px] after:h-px after:bg-slate-100 dark:after:bg-white/[0.06]' : ''
      }`}
    >
      <div className="flex items-center gap-4 min-w-0 flex-1">
        <span
          className={`w-5 h-5 flex items-center justify-center shrink-0 ${
            tone === 'danger'
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-slate-700 dark:text-slate-300'
          }`}
        >
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <p
            className={`text-[14px] leading-snug font-medium truncate ${
              tone === 'danger'
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {label}
          </p>
          {subtitle && (
            <p className="text-[12px] leading-snug text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {trailing ? (
        <div className="shrink-0">{trailing}</div>
      ) : showChevron ? (
        <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0 stroke-[1.85]" />
      ) : null}
    </button>
  );
};

export const MobileMenu: React.FC = () => {
  const { currentUser, currentUserProfile, unreadCount, addToast, openSwitchAccount, logout, loading: appLoading } = useApp();
  const { navigate } = useRouter();
  const { t, isHindi } = useTranslation();
  const activeUid = currentUser?.uid || currentUserProfile?.uid || '';

  const [historyItems, setHistoryItems] = useState<HistoryItem[]>(() => {
    if (activeUid) {
      return persistentMobileHistoryByUid.get(activeUid) || [];
    }
    return [];
  });
  const [historyLoading, setHistoryLoading] = useState<boolean>(() => {
    if (!activeUid) return false;
    return !(persistentMobileHistoryByUid.get(activeUid)?.length);
  });

  useEffect(() => {
    if (!activeUid) {
      if (!appLoading) {
        setHistoryItems([]);
        setHistoryLoading(false);
      }
      return;
    }
    let isMounted = true;
    const cached = persistentMobileHistoryByUid.get(activeUid);
    if (cached && cached.length > 0) {
      setHistoryItems(cached);
      setHistoryLoading(false);
    } else {
      setHistoryItems([]);
      setHistoryLoading(typeof navigator === 'undefined' || navigator.onLine);
    }

    if (!currentUser?.uid) {
      return () => {
        isMounted = false;
      };
    }

    historyService
      .getHistory(currentUser.uid)
      .then((items) => {
        if (isMounted) {
          const top8 = items.slice(0, 8);
          persistentMobileHistoryByUid.set(currentUser.uid, top8);
          setHistoryItems(top8);
        }
      })
      .catch((err) => {
        console.warn('Failed to load history for MobileMenu:', err);
      })
      .finally(() => {
        if (isMounted) setHistoryLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [activeUid, currentUser?.uid, appLoading]);

  const handleLogout = async () => {
    try {
      await logout();
      addToast(isHindi ? 'सफलतापूर्वक साइन आउट किया गया।' : 'Signed out successfully.', 'success');
      navigate('home');
    } catch {
      addToast(isHindi ? 'साइन आउट करने में विफल।' : 'Failed to sign out.', 'error');
    }
  };

  // --------------------------------------------------------------------------
  // AUTH HYDRATING SKELETON
  // --------------------------------------------------------------------------
  if (appLoading && !currentUserProfile) {
    return (
      <div className="bg-white dark:bg-[#0f0f0f] min-h-screen pb-28 animate-pulse">
        <div className="max-w-2xl mx-auto">
          <div className="h-14 px-4 border-b border-slate-100 dark:border-white/[0.06] flex items-center justify-between">
            <div className="h-5 w-14 rounded bg-slate-200 dark:bg-white/[0.08]" />
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-full bg-slate-200 dark:bg-white/[0.08]" />
              <div className="w-9 h-9 rounded-full bg-slate-200 dark:bg-white/[0.08]" />
            </div>
          </div>

          <div className="px-4 pt-5 pb-4 space-y-4 border-b border-slate-100 dark:border-white/[0.06]">
            <div className="flex items-center gap-3.5">
              <div className="w-16 h-16 rounded-full bg-slate-200 dark:bg-white/[0.08] shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-36 rounded bg-slate-200 dark:bg-white/[0.08]" />
                <div className="h-3 w-28 rounded bg-slate-100 dark:bg-white/[0.06]" />
                <div className="h-3 w-32 rounded bg-slate-100 dark:bg-white/[0.06]" />
              </div>
            </div>
            <div className="flex gap-2">
              <div className="h-9 w-28 rounded-lg bg-slate-100 dark:bg-white/[0.08]" />
              <div className="h-9 w-24 rounded-lg bg-slate-100 dark:bg-white/[0.08]" />
              <div className="h-9 w-28 rounded-lg bg-slate-100 dark:bg-white/[0.08]" />
            </div>
          </div>

          <div className="px-4 py-4 space-y-3 border-b border-slate-100 dark:border-white/[0.06]">
            <div className="h-4 w-20 rounded bg-slate-200 dark:bg-white/[0.08]" />
            <div className="flex gap-3 overflow-hidden">
              {[0, 1, 2].map((i) => (
                <div key={i} className="w-[152px] shrink-0 space-y-2">
                  <div className="aspect-video rounded-lg bg-slate-200 dark:bg-white/[0.08]" />
                  <div className="h-3 w-4/5 rounded bg-slate-100 dark:bg-white/[0.06]" />
                </div>
              ))}
            </div>
          </div>

          <div className="py-2 space-y-1">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-[52px] px-4 flex items-center gap-4">
                <div className="w-5 h-5 rounded bg-slate-200 dark:bg-white/[0.08]" />
                <div className="h-3.5 w-32 rounded bg-slate-200 dark:bg-white/[0.08]" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // LOGGED OUT VIEW
  // --------------------------------------------------------------------------
  if (!activeUid || !currentUserProfile) {
    return (
      <div className="min-h-screen bg-white dark:bg-[#0f0f0f] text-slate-900 dark:text-slate-100 pb-28 select-none">
        <div className="max-w-2xl mx-auto min-h-[calc(100vh-7rem)] flex flex-col justify-between">
          <div>
            {/* Compact Top App Bar */}
            <header className="sticky top-0 z-20 h-14 px-4 bg-white/98 dark:bg-[#0f0f0f]/98 md:backdrop-blur-md border-b border-slate-200/70 dark:border-white/[0.08] flex items-center justify-between">
              <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
                {isHindi ? 'आप' : 'You'}
              </h1>
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== 'undefined' && window.innerWidth < 768) {
                    window.dispatchEvent(new CustomEvent('socialindia:open-mobile-search'));
                  } else {
                    navigate('search');
                  }
                }}
                className="min-w-[44px] min-h-[44px] -mr-2 rounded-full hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer transition-colors active:scale-95"
                aria-label={isHindi ? 'खोजें' : 'Search'}
              >
                <Search className="w-5 h-5 stroke-[1.85]" />
              </button>
            </header>

            {/* Sign-in Prompt */}
            <div className="px-4 py-10 border-b border-slate-200/70 dark:border-white/[0.08] flex flex-col items-start gap-4">
              <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 flex items-center justify-center">
                <UserIcon className="w-6 h-6 stroke-[1.75]" />
              </div>
              <div className="space-y-1.5 max-w-sm">
                <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
                  {isHindi ? 'अपने खाते में साइन इन करें' : 'Sign in to SocialIndia'}
                </h2>
                <p className="text-[13px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  {isHindi
                    ? 'अपनी वॉच हिस्ट्री, प्लेलिस्ट, क्रिएटर स्टूडियो और व्यक्तिगत सेटिंग्स देखने के लिए साइन इन करें।'
                    : 'Access your watch history, saved videos, playlists, and Creator Studio across devices.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('login')}
                className="min-h-[44px] px-6 bg-[#2563eb] hover:bg-[#1d4ed8] text-white font-medium text-sm rounded-lg cursor-pointer active:scale-[0.98] transition-all"
              >
                {isHindi ? 'साइन इन करें' : 'Sign in'}
              </button>
            </div>

            {/* Support & Offline Library Links */}
            <div className="py-1 border-b border-slate-200/70 dark:border-white/[0.08]">
              <MenuRow
                icon={<ArrowDownToLine className="w-5 h-5 stroke-[1.75]" />}
                label={isHindi ? 'डाउनलोड्स' : 'Downloads'}
                subtitle={isHindi ? 'ऑफ़लाइन देखने के लिए सहेजे गए वीडियो' : 'Videos saved for offline viewing'}
                onClick={() => navigate('downloads')}
                insetDivider
              />
              <MenuRow
                icon={<HelpCircle className="w-5 h-5 stroke-[1.75]" />}
                label={isHindi ? 'सहायता केंद्र' : 'Help & FAQ'}
                onClick={() => navigate('help')}
                insetDivider
              />
              <MenuRow
                icon={<MessageSquare className="w-5 h-5 stroke-[1.75]" />}
                label={isHindi ? 'फ़ीडबैक भेजें' : 'Send feedback'}
                onClick={() => navigate('feedback')}
                insetDivider
              />
              <MenuRow
                icon={<FileText className="w-5 h-5 stroke-[1.75]" />}
                label={isHindi ? 'कम्युनिटी दिशानिर्देश' : 'Community guidelines'}
                onClick={() => navigate('guidelines')}
              />
            </div>
          </div>

          {/* Footer */}
          <footer className="px-4 pt-6 pb-4 space-y-2.5 text-center">
            <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
              <button type="button" onClick={() => navigate('about')} className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer">
                {isHindi ? 'हमारे बारे में' : 'About'}
              </button>
              <span aria-hidden="true">·</span>
              <button type="button" onClick={() => navigate('privacy')} className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer">
                {isHindi ? 'गोपनीयता' : 'Privacy'}
              </button>
              <span aria-hidden="true">·</span>
              <button type="button" onClick={() => navigate('terms')} className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer">
                {isHindi ? 'शर्तें' : 'Terms'}
              </button>
              <span aria-hidden="true">·</span>
              <button type="button" onClick={() => navigate('contact')} className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer">
                {isHindi ? 'संपर्क' : 'Contact'}
              </button>
              <span aria-hidden="true">·</span>
              <button type="button" onClick={() => navigate('grievance')} className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer">
                {isHindi ? 'शिकायत निवारण' : 'Grievance Redressal'}
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              © {new Date().getFullYear()} SocialIndia. {isHindi ? 'सर्वाधिकार सुरक्षित।' : 'All rights reserved.'}
              <span aria-hidden="true" className="mx-1.5">·</span>
              {isHindi ? 'भारत द्वारा निर्मित' : 'Built by Bharat'}
            </p>
          </footer>
        </div>
      </div>
    );
  }

  const isAdmin = currentUserProfile.role === 'admin';
  const isVerified = Boolean(currentUserProfile.isVerified || currentUserProfile.verified);
  const followersCount = currentUserProfile.followersCount || 0;
  const videosCount = currentUserProfile.videosCount || 0;

  // --------------------------------------------------------------------------
  // LOGGED-IN PROFILE MENU
  // --------------------------------------------------------------------------
  return (
    <div className="bg-white dark:bg-[#0f0f0f] min-h-screen text-slate-900 dark:text-slate-100 pb-28 select-none">
      <div className="max-w-2xl mx-auto md:border-x md:border-slate-200/70 dark:md:border-white/[0.06] min-h-screen">

        {/* 1. STICKY TOP BAR */}
        <header className="sticky top-0 z-20 h-14 px-4 bg-white/98 dark:bg-[#0f0f0f]/98 md:backdrop-blur-md border-b border-slate-200/70 dark:border-white/[0.08] flex items-center justify-between">
          <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
            {isHindi ? 'आप' : 'You'}
          </h1>

          <div className="flex items-center -mr-2">
            <button
              type="button"
              onClick={() => navigate('notifications')}
              className="min-w-[44px] min-h-[44px] rounded-full hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer transition-colors active:scale-95 relative"
              aria-label={t('notifications', 'Notifications')}
              title={t('notifications', 'Notifications')}
            >
              <Bell className="w-5 h-5 stroke-[1.85]" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-4 h-4 px-0.5 bg-[#2563eb] text-white border-2 border-white dark:border-[#0f0f0f] rounded-full flex items-center justify-center text-[9px] font-black tabular-nums">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined' && window.innerWidth < 768) {
                  window.dispatchEvent(new CustomEvent('socialindia:open-mobile-search'));
                } else {
                  navigate('search');
                }
              }}
              className="min-w-[44px] min-h-[44px] rounded-full hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer transition-colors active:scale-95"
              aria-label={isHindi ? 'खोजें' : 'Search'}
              title={isHindi ? 'खोजें' : 'Search'}
            >
              <Search className="w-5 h-5 stroke-[1.85]" />
            </button>
            <button
              type="button"
              onClick={() => navigate('settings')}
              className="min-w-[44px] min-h-[44px] rounded-full hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer transition-colors active:scale-95"
              aria-label={isHindi ? 'सेटिंग्स' : 'Settings'}
              title={isHindi ? 'सेटिंग्स' : 'Settings'}
            >
              <Settings className="w-5 h-5 stroke-[1.85]" />
            </button>
          </div>
        </header>

        {/* 2. PROFILE IDENTITY & QUICK ACTIONS */}
        <section className="border-b border-slate-200/70 dark:border-white/[0.08]">
          <button
            type="button"
            onClick={() => navigate('creator', currentUserProfile.username || activeUid)}
            className="w-full px-4 pt-5 pb-3.5 flex items-center gap-3.5 text-left cursor-pointer hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors"
          >
            <UserAvatar
              key={currentUserProfile.uid}
              uid={currentUserProfile.uid}
              fallbackPhotoURL={currentUserProfile.photoURL}
              fallbackDisplayName={currentUserProfile.displayName || currentUserProfile.username}
              size="xl"
              className="w-16 h-16 min-w-[64px] min-h-[64px] text-xl border border-slate-200/80 dark:border-white/[0.1]"
            />

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-[19px] font-bold tracking-tight text-slate-900 dark:text-white truncate leading-snug">
                  {currentUserProfile.displayName || currentUserProfile.username}
                </h2>
                {isVerified && (
                  <CheckCircle2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                )}
              </div>

              <div className="flex items-center gap-1.5 text-[13px] text-slate-500 dark:text-slate-400 mt-0.5 min-w-0">
                <span className="truncate">@{currentUserProfile.username}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-0.5 text-slate-600 dark:text-slate-300 font-medium whitespace-nowrap shrink-0">
                  {isHindi ? 'चैनल देखें' : 'View channel'}
                  <ChevronRight className="w-3.5 h-3.5 stroke-[2]" />
                </span>
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-1">
                {followersCount.toLocaleString()} {isHindi ? 'फ़ॉलोअर्स' : 'followers'}
                <span aria-hidden="true" className="mx-1.5">·</span>
                {videosCount.toLocaleString()} {isHindi ? 'वीडियो' : 'videos'}
                {isAdmin && (
                  <>
                    <span aria-hidden="true" className="mx-1.5">·</span>
                    <span className="text-slate-700 dark:text-slate-300 font-medium">Admin</span>
                  </>
                )}
              </p>
            </div>
          </button>

          {/* Horizontal Quick Action Strip */}
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-none px-4 pb-4">
            <button
              type="button"
              onClick={openSwitchAccount}
              className="min-h-[38px] px-3.5 rounded-lg bg-slate-100 hover:bg-slate-200/80 dark:bg-white/[0.08] dark:hover:bg-white/[0.12] text-slate-800 dark:text-slate-100 text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] transition-all"
            >
              <RefreshCw className="w-3.5 h-3.5 stroke-[2]" />
              <span>{isHindi ? 'खाता बदलें' : 'Switch account'}</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('settings', 'profile')}
              className="min-h-[38px] px-3.5 rounded-lg bg-slate-100 hover:bg-slate-200/80 dark:bg-white/[0.08] dark:hover:bg-white/[0.12] text-slate-800 dark:text-slate-100 text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] transition-all"
            >
              <Pencil className="w-3.5 h-3.5 stroke-[2]" />
              <span>{isHindi ? 'चैनल संपादित करें' : 'Edit channel'}</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('studio')}
              className="min-h-[38px] px-3.5 rounded-lg bg-slate-100 hover:bg-slate-200/80 dark:bg-white/[0.08] dark:hover:bg-white/[0.12] text-slate-800 dark:text-slate-100 text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] transition-all"
            >
              <Clapperboard className="w-3.5 h-3.5 stroke-[2]" />
              <span>{isHindi ? 'क्रिएटर स्टूडियो' : 'Creator Studio'}</span>
            </button>
          </div>
        </section>

        {/* 3. WATCH HISTORY STRIP */}
        <section className="pt-4 pb-4 border-b border-slate-200/70 dark:border-white/[0.08]">
          <div className="px-4 pb-2.5 flex items-center justify-between">
            <h3 className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white">
              {isHindi ? 'वॉच हिस्ट्री' : 'History'}
            </h3>
            <button
              type="button"
              onClick={() => navigate('history')}
              className="min-h-[36px] px-2 -mr-2 text-[13px] font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 inline-flex items-center gap-0.5 cursor-pointer"
            >
              <span>{isHindi ? 'सभी देखें' : 'View all'}</span>
              <ChevronRight className="w-4 h-4 stroke-[1.85]" />
            </button>
          </div>

          {historyLoading && historyItems.length === 0 ? (
            <div className="flex items-start gap-3 overflow-x-hidden px-4 animate-pulse">
              {[0, 1, 2].map((i) => (
                <div key={i} className="w-[152px] shrink-0 space-y-2">
                  <div className="aspect-video rounded-lg bg-slate-200 dark:bg-white/[0.08]" />
                  <div className="h-3 w-4/5 rounded bg-slate-200 dark:bg-white/[0.08]" />
                  <div className="h-2.5 w-1/2 rounded bg-slate-100 dark:bg-white/[0.06]" />
                </div>
              ))}
            </div>
          ) : historyItems.length > 0 ? (
            <div className="flex items-start gap-3 overflow-x-auto scrollbar-none px-4">
              {historyItems.map((item) => (
                <button
                  type="button"
                  key={item.videoId}
                  onClick={() =>
                    navigate(
                      'watch',
                      item.videoId,
                      item.progressSeconds && item.progressSeconds >= 5
                        ? { t: String(Math.floor(item.progressSeconds)) }
                        : { resume: '0' }
                    )
                  }
                  className="w-[152px] shrink-0 text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-lg"
                >
                  <div className="relative aspect-video rounded-lg overflow-hidden bg-slate-100 dark:bg-white/[0.06] border border-slate-200/70 dark:border-white/[0.08]">
                    <HistoryThumbnail src={item.thumbnailUrl} alt={item.title} />
                  </div>
                  <p className="text-[13px] font-medium text-slate-900 dark:text-slate-100 line-clamp-2 leading-[1.3] mt-1.5 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                    {item.title}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {item.creatorDisplayName || item.creatorUsername}
                  </p>
                </button>
              ))}
            </div>
          ) : (
            <div className="px-4 py-2 flex items-center justify-between gap-4">
              <p className="text-[13px] text-slate-500 dark:text-slate-400">
                {isHindi ? 'आपके देखे गए वीडियो यहाँ दिखाई देंगे।' : 'Videos you watch will appear here.'}
              </p>
              <button
                type="button"
                onClick={() => navigate('home')}
                className="min-h-[38px] px-3.5 rounded-lg border border-slate-200 dark:border-white/[0.12] text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isHindi ? 'वीडियो देखें' : 'Browse videos'}
              </button>
            </div>
          )}
        </section>

        {/* 4. LIBRARY & PLAYLISTS */}
        <section className="pt-3 pb-1 border-b border-slate-200/70 dark:border-white/[0.08]">
          <div className="px-4 pb-1 flex items-center justify-between">
            <h3 className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white">
              {isHindi ? 'लाइब्रेरी एवं प्लेलिस्ट' : 'Library'}
            </h3>
            <button
              type="button"
              onClick={() => navigate('playlists')}
              className="min-h-[36px] px-2 -mr-2 text-[13px] font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 inline-flex items-center gap-0.5 cursor-pointer"
            >
              <span>{isHindi ? 'सभी देखें' : 'View all'}</span>
              <ChevronRight className="w-4 h-4 stroke-[1.85]" />
            </button>
          </div>

          <MenuRow
            icon={<ThumbsUp className="w-5 h-5 stroke-[1.75]" />}
            label={isHindi ? 'पसंद किए गए वीडियो' : 'Liked videos'}
            onClick={() => navigate('liked')}
            insetDivider
          />
          <MenuRow
            icon={<Bookmark className="w-5 h-5 stroke-[1.75]" />}
            label={isHindi ? 'बाद में देखें' : 'Watch later'}
            onClick={() => navigate('saved')}
            insetDivider
          />
          <MenuRow
            icon={<ListVideo className="w-5 h-5 stroke-[1.75]" />}
            label={isHindi ? 'मेरी प्लेलिस्ट' : 'Playlists'}
            onClick={() => navigate('playlists')}
            insetDivider
          />
          <MenuRow
            icon={<ArrowDownToLine className="w-5 h-5 stroke-[1.75]" />}
            label={isHindi ? 'डाउनलोड्स' : 'Downloads'}
            onClick={() => navigate('downloads')}
          />
        </section>

        {/* 5. CREATOR STUDIO & ADMIN */}
        <section className="py-1 border-b border-slate-200/70 dark:border-white/[0.08]">
          <MenuRow
            icon={<Clapperboard className="w-5 h-5 stroke-[1.75] text-blue-600 dark:text-blue-400" />}
            label={isHindi ? 'सोशल इंडिया स्टूडियो' : 'SocialIndia Studio'}
            subtitle={isHindi ? 'एनालिटिक्स, वीडियो प्रबंधन और कमाई' : 'Analytics, uploads & earnings'}
            onClick={() => navigate('studio')}
            insetDivider={isAdmin}
          />
          {isAdmin && (
            <MenuRow
              icon={<ShieldCheck className="w-5 h-5 stroke-[1.75] text-rose-600 dark:text-rose-400" />}
              label={isHindi ? 'एडमिन हब' : 'Admin Hub'}
              subtitle={isHindi ? 'प्लेटफ़ॉर्म प्रबंधन और मॉडरेशन' : 'Platform moderation & controls'}
              onClick={() => navigate('admin')}
            />
          )}
        </section>

        {/* 6. SETTINGS & SUPPORT */}
        <section className="py-1 border-b border-slate-200/70 dark:border-white/[0.08]">
          <MenuRow
            icon={<Settings className="w-5 h-5 stroke-[1.75]" />}
            label={isHindi ? 'चैनल सेटिंग्स' : 'Settings'}
            subtitle={isHindi ? 'प्रोफ़ाइल, भाषा, सुरक्षा और भुगतान' : 'Account, language, security & payouts'}
            onClick={() => navigate('settings')}
            insetDivider
          />
          <MenuRow
            icon={<HelpCircle className="w-5 h-5 stroke-[1.75]" />}
            label={isHindi ? 'सहायता केंद्र एवं प्रश्न' : 'Help & FAQ'}
            onClick={() => navigate('help')}
            insetDivider
          />
          <MenuRow
            icon={<MessageSquare className="w-5 h-5 stroke-[1.75]" />}
            label={isHindi ? 'फ़ीडबैक भेजें' : 'Send feedback'}
            onClick={() => navigate('feedback')}
            insetDivider
          />
          <MenuRow
            icon={<FileText className="w-5 h-5 stroke-[1.75]" />}
            label={isHindi ? 'कम्युनिटी दिशानिर्देश' : 'Community guidelines'}
            onClick={() => navigate('guidelines')}
          />
        </section>

        {/* 7. ACCOUNT ACTIONS */}
        <section className="py-1 border-b border-slate-200/70 dark:border-white/[0.08]">
          <MenuRow
            icon={<RefreshCw className="w-5 h-5 stroke-[1.75]" />}
            label={isHindi ? 'चैनल / खाता बदलें' : 'Switch account'}
            onClick={openSwitchAccount}
            insetDivider
          />
          <MenuRow
            icon={<LogOut className="w-5 h-5 stroke-[1.75]" />}
            label={t('sign_out', 'Sign out')}
            onClick={handleLogout}
            tone="danger"
            showChevron={false}
          />
        </section>

        {/* 8. FOOTER & COPYRIGHT */}
        <footer className="px-4 pt-6 pb-4 space-y-2.5 text-center">
          <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
            <button
              type="button"
              onClick={() => navigate('about')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              {isHindi ? 'हमारे बारे में' : 'About'}
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => navigate('help')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              {isHindi ? 'सहायता' : 'Help'}
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => navigate('privacy')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              {isHindi ? 'गोपनीयता' : 'Privacy'}
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => navigate('terms')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              {isHindi ? 'शर्तें' : 'Terms'}
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => navigate('contact')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              {isHindi ? 'संपर्क' : 'Contact'}
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => navigate('grievance')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              {isHindi ? 'शिकायत निवारण' : 'Grievance Redressal'}
            </button>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            © {new Date().getFullYear()} SocialIndia. {isHindi ? 'सर्वाधिकार सुरक्षित।' : 'All rights reserved.'}
            <span aria-hidden="true" className="mx-1.5">·</span>
            {isHindi ? 'भारत द्वारा निर्मित' : 'Built by Bharat'}
          </p>
        </footer>

      </div>
    </div>
  );
};
