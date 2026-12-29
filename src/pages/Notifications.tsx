import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BellOff,
  Check,
  ChevronRight,
  Film,
  Heart,
  Megaphone,
  MessageCircle,
  Settings,
  UserPlus,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useRouter } from '../hooks/useRouter';
import { useTranslation } from '../i18n';
import { UserAvatar } from '../components/UserAvatar';
import { Notification } from '../types';
import { formatShortDate, formatTimeAgo } from '../utils/videoUtils';

type NotificationFilter = 'all' | 'unread' | 'system';

export const NotificationsPage: React.FC = () => {
  const {
    currentUser,
    currentUserProfile,
    loading: appLoading,
    notifications,
    unreadCount,
    markNotificationAsRead,
    markNotificationsAsRead,
  } = useApp();
  const { navigate, back } = useRouter();
  const { t, isHindi } = useTranslation();

  const [filter, setFilter] = useState<NotificationFilter>('all');
  const activeUid = currentUser?.uid || currentUserProfile?.uid || '';

  const [deviceNotifEnabled, setDeviceNotifEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const bridge = (window as any).SocialIndiaAndroid;
    if (bridge && typeof bridge.hasNotificationPermission === 'function') {
      try {
        return Boolean(bridge.hasNotificationPermission());
      } catch {
        return true;
      }
    }
    if ('Notification' in window) {
      return window.Notification.permission === 'granted';
    }
    return true;
  });

  useEffect(() => {
    const syncPermission = () => {
      const bridge = (window as any).SocialIndiaAndroid;
      if (bridge && typeof bridge.hasNotificationPermission === 'function') {
        try {
          setDeviceNotifEnabled(Boolean(bridge.hasNotificationPermission()));
          return;
        } catch {}
      }
      if ('Notification' in window) {
        setDeviceNotifEnabled(window.Notification.permission === 'granted');
      }
    };

    const handlePermEvent = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (typeof detail?.granted === 'boolean') {
        setDeviceNotifEnabled(detail.granted);
      } else {
        syncPermission();
      }
    };

    window.addEventListener('socialindia:notification-permission', handlePermEvent);
    window.addEventListener('focus', syncPermission);
    return () => {
      window.removeEventListener('socialindia:notification-permission', handlePermEvent);
      window.removeEventListener('focus', syncPermission);
    };
  }, []);

  const handleEnableDeviceNotifications = async () => {
    const bridge = (window as any).SocialIndiaAndroid;
    if (bridge && typeof bridge.requestNotificationPermission === 'function') {
      try {
        bridge.requestNotificationPermission();
      } catch {}
      return;
    }
    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        const res = await window.Notification.requestPermission();
        setDeviceNotifEnabled(res === 'granted');
      } catch {}
    }
  };

  const systemCount = useMemo(
    () => notifications.filter((item) => item.type === 'system').length,
    [notifications]
  );

  const filteredNotifications = useMemo(() => {
    if (filter === 'unread') {
      return notifications.filter((item) => !item.read);
    }
    if (filter === 'system') {
      return notifications.filter((item) => item.type === 'system');
    }
    return notifications;
  }, [notifications, filter]);

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      back();
    } else {
      navigate('home');
    }
  };

  const getTypeLabel = (type: Notification['type']): string => {
    switch (type) {
      case 'like':
        return isHindi ? 'पसंद' : 'Like';
      case 'comment':
        return isHindi ? 'टिप्पणी' : 'Comment';
      case 'follow':
        return isHindi ? 'फ़ॉलो' : 'Follow';
      case 'upload':
        return isHindi ? 'नया वीडियो' : 'New video';
      case 'system':
      default:
        return isHindi ? 'अपडेट' : 'Update';
    }
  };

  const getTypeIcon = (type: Notification['type']) => {
    switch (type) {
      case 'like':
        return <Heart className="w-3 h-3 text-rose-500 fill-rose-500" />;
      case 'comment':
        return <MessageCircle className="w-3 h-3 text-blue-600 dark:text-blue-400" />;
      case 'follow':
        return <UserPlus className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />;
      case 'upload':
        return <Film className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />;
      case 'system':
      default:
        return <Megaphone className="w-3 h-3 text-amber-600 dark:text-amber-400" />;
    }
  };

  const getNotificationDestination = (n: Notification): boolean => {
    if (n.type === 'system' && n.title?.startsWith('Admin Alert:')) return true;
    if (n.videoId) return true;
    if (n.type === 'follow' && n.actorUsername && n.actorUsername !== 'team_socialindia') return true;
    if (
      n.type === 'system' &&
      (n.title?.toLowerCase().includes('first video') ||
        n.title?.toLowerCase().includes('starter points') ||
        n.title?.includes('पहला वीडियो'))
    ) {
      return true;
    }
    return false;
  };

  const handleNotificationTap = (n: Notification) => {
    if (!n.read) {
      void markNotificationAsRead(n.notificationId);
    }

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
  };

  if (appLoading && !activeUid) {
    return (
      <div className="min-h-screen bg-white dark:bg-[#0f0f0f] text-slate-900 dark:text-slate-100">
        <div className="max-w-3xl mx-auto md:border-x md:border-slate-200/70 dark:md:border-white/[0.06] min-h-screen animate-pulse">
          <div className="h-14 px-4 border-b border-slate-200/70 dark:border-white/[0.08] flex items-center justify-between">
            <div className="h-5 w-32 rounded bg-slate-200 dark:bg-white/[0.08]" />
            <div className="h-9 w-24 rounded-lg bg-slate-200 dark:bg-white/[0.08]" />
          </div>
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="px-4 py-4 flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-full bg-slate-200 dark:bg-white/[0.08] shrink-0" />
                <div className="flex-1 space-y-2 pt-0.5">
                  <div className="h-3.5 w-40 rounded bg-slate-200 dark:bg-white/[0.08]" />
                  <div className="h-3.5 w-full rounded bg-slate-100 dark:bg-white/[0.06]" />
                  <div className="h-3 w-24 rounded bg-slate-100 dark:bg-white/[0.06]" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!activeUid) {
    return (
      <div className="min-h-screen bg-white dark:bg-[#0f0f0f] text-slate-900 dark:text-slate-100">
        <div className="max-w-3xl mx-auto md:border-x md:border-slate-200/70 dark:md:border-white/[0.06] min-h-screen flex flex-col">
          <header className="sticky top-0 z-30 h-14 px-3 sm:px-4 bg-white/98 dark:bg-[#0f0f0f]/98 md:backdrop-blur-md border-b border-slate-200/70 dark:border-white/[0.08] flex items-center gap-2">
            <button
              type="button"
              onClick={handleBack}
              className="min-w-[44px] min-h-[44px] -ml-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer transition-colors active:scale-95"
              aria-label={isHindi ? 'वापस जाएं' : 'Go back'}
            >
              <ArrowLeft className="w-5 h-5 stroke-[2]" />
            </button>
            <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate">
              {t('notifications', 'Notifications')}
            </h1>
          </header>

          <div className="flex-1 flex flex-col items-center justify-center px-6 py-16 text-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-200 flex items-center justify-center">
              <Bell className="w-6 h-6 stroke-[1.8]" />
            </div>
            <div className="space-y-1.5 max-w-sm">
              <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                {isHindi ? 'सूचनाएं देखने के लिए साइन इन करें' : 'Sign in to view notifications'}
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                {isHindi
                  ? 'नए वीडियो, टिप्पणियां, लाइक्स और क्रिएटर अपडेट देखने के लिए अपने खाते में साइन इन करें।'
                  : 'Stay up to date with new uploads, comments, likes, and updates from creators you follow.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('signin')}
              className="min-h-[44px] px-6 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-sm font-semibold cursor-pointer active:scale-[0.98] transition-all"
            >
              {isHindi ? 'साइन इन करें' : 'Sign in'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white dark:bg-[#0f0f0f] text-slate-900 dark:text-slate-100 pb-10">
      <div className="max-w-3xl mx-auto md:border-x md:border-slate-200/70 dark:md:border-white/[0.06] min-h-screen">
        {/* Compact 56px Sticky Top Bar */}
        <header className="sticky top-0 z-30 h-14 px-3 sm:px-4 bg-white/98 dark:bg-[#0f0f0f]/98 md:backdrop-blur-md border-b border-slate-200/70 dark:border-white/[0.08] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={handleBack}
              className="min-w-[44px] min-h-[44px] -ml-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer transition-colors active:scale-95 shrink-0"
              aria-label={isHindi ? 'वापस जाएं' : 'Go back'}
            >
              <ArrowLeft className="w-5 h-5 stroke-[2]" />
            </button>
            <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate">
              {t('notifications', 'Notifications')}
            </h1>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markNotificationsAsRead()}
                className="min-h-[40px] px-3 rounded-lg text-xs font-semibold text-[#2563eb] dark:text-[#60a5fa] hover:bg-blue-50 dark:hover:bg-blue-950/30 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <Check className="w-3.5 h-3.5 stroke-[2.2]" />
                <span>{t('mark_all_read', 'Mark all read')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('settings')}
              className="min-w-[44px] min-h-[44px] -mr-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer transition-colors active:scale-95"
              aria-label={isHindi ? 'सूचना सेटिंग्स' : 'Notification settings'}
              title={isHindi ? 'सेटिंग्स' : 'Settings'}
            >
              <Settings className="w-5 h-5 stroke-[1.85]" />
            </button>
          </div>
        </header>

        {/* Segmented Filter Bar */}
        <div className="px-4 py-3 border-b border-slate-100 dark:border-white/[0.06]">
          <div
            role="tablist"
            aria-label={isHindi ? 'सूचना फ़िल्टर' : 'Notification filters'}
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/[0.06] max-w-full overflow-x-auto scrollbar-none"
          >
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'all'}
              onClick={() => setFilter('all')}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors tabular-nums ${
                filter === 'all'
                  ? 'bg-white dark:bg-[#1e2430] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isHindi ? `सभी (${notifications.length})` : `All (${notifications.length})`}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={filter === 'unread'}
              onClick={() => setFilter('unread')}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors tabular-nums ${
                filter === 'unread'
                  ? 'bg-white dark:bg-[#1e2430] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isHindi ? `अपठित (${unreadCount})` : `Unread (${unreadCount})`}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={filter === 'system'}
              onClick={() => setFilter('system')}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors tabular-nums ${
                filter === 'system'
                  ? 'bg-white dark:bg-[#1e2430] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isHindi ? `टीम अपडेट (${systemCount})` : `Updates (${systemCount})`}
            </button>
          </div>
        </div>

        {/* Device Push Notification Permission Prompt */}
        {!deviceNotifEnabled && (
          <div className="mx-4 mt-3 px-3.5 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800/60 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Bell className="w-4 h-4 text-[#2563eb] dark:text-[#60a5fa] shrink-0" />
              <p className="text-xs font-medium text-slate-800 dark:text-slate-200 leading-snug">
                {isHindi
                  ? 'मोबाइल पर तुरंत अलर्ट पाने के लिए डिवाइस नोटिफ़िकेशन चालू करें।'
                  : 'Turn on device notifications to receive alerts on your phone even outside the app.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleEnableDeviceNotifications()}
              className="px-3 py-1.5 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all"
            >
              {isHindi ? 'चालू करें' : 'Enable'}
            </button>
          </div>
        )}

        {/* Notifications List */}
        {filteredNotifications.length === 0 ? (
          <div className="px-6 py-20 text-center flex flex-col items-center space-y-3.5">
            <div className="w-14 h-14 rounded-full bg-slate-100 dark:bg-white/[0.06] text-slate-500 dark:text-slate-400 flex items-center justify-center">
              <BellOff className="w-6 h-6 stroke-[1.75]" />
            </div>
            <div className="space-y-1 max-w-xs">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {filter === 'unread'
                  ? (isHindi ? 'कोई अपठित सूचना नहीं' : 'All caught up')
                  : filter === 'system'
                    ? (isHindi ? 'कोई प्लेटफ़ॉर्म अपडेट नहीं' : 'No platform updates yet')
                    : t('no_notifications', 'No notifications yet')}
              </h2>
              <p className="text-[13px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {filter === 'unread'
                  ? (isHindi
                      ? 'आपने अपनी सभी हालिया सूचनाएं पढ़ ली हैं।'
                      : 'You have read all of your recent notifications.')
                  : (isHindi
                      ? 'जब कोई आपके वीडियो को लाइक, कमेंट या आपके चैनल को फ़ॉलो करेगा, तो वह यहाँ दिखेगा।'
                      : 'Likes, comments, new followers, and creator updates will appear here.')}
              </p>
            </div>
            {filter !== 'all' && notifications.length > 0 && (
              <button
                type="button"
                onClick={() => setFilter('all')}
                className="min-h-[40px] px-4 rounded-lg border border-slate-200 dark:border-white/[0.12] text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] cursor-pointer transition-colors"
              >
                {isHindi ? 'सभी सूचनाएं देखें' : 'Show all notifications'}
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {filteredNotifications.map((n) => {
              const isSystem =
                n.type === 'system' ||
                n.actorId === 'system' ||
                n.actorUsername === 'team_socialindia' ||
                n.actorDisplayName === 'Team SocialIndia' ||
                n.actorDisplayName === 'SocialIndia System';
              const senderName = isSystem
                ? 'Team SocialIndia'
                : (n.actorDisplayName || n.actorUsername || 'SocialIndia');
              const subtitleTitle =
                n.title ||
                (isSystem &&
                n.actorDisplayName !== 'Team SocialIndia' &&
                n.actorDisplayName !== 'SocialIndia System'
                  ? n.actorDisplayName
                  : '');
              const hasNavTarget = getNotificationDestination(n);
              const timestamp = formatTimeAgo(n.createdAt) || formatShortDate(n.createdAt);

              return (
                <button
                  key={n.notificationId}
                  type="button"
                  onClick={() => handleNotificationTap(n)}
                  className={`w-full min-h-[72px] px-4 py-3.5 text-left flex items-start gap-3.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 active:bg-slate-100/80 dark:active:bg-white/[0.06] ${
                    !n.read
                      ? 'bg-blue-50/75 hover:bg-blue-50 dark:bg-blue-950/25 dark:hover:bg-blue-950/35'
                      : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                  }`}
                >
                  {/* Avatar + Activity Type Badge */}
                  <div className="relative shrink-0 mt-0.5">
                    <UserAvatar
                      uid={isSystem ? 'system' : n.actorId}
                      fallbackPhotoURL={
                        isSystem ? '/socialindia-icon.png' : n.actorPhotoURL
                      }
                      fallbackDisplayName={senderName}
                      size="md"
                      className="w-11 h-11 rounded-full border border-slate-200/70 dark:border-white/[0.1]"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-white dark:bg-[#141820] border border-slate-200/80 dark:border-slate-700 flex items-center justify-center shadow-xs"
                    >
                      {getTypeIcon(n.type)}
                    </span>
                  </div>

                  {/* Notification Text Body */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <p
                        className={`text-[13px] truncate ${
                          !n.read
                            ? 'font-bold text-slate-950 dark:text-white'
                            : 'font-semibold text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {senderName}
                      </p>
                      {!n.read && (
                        <span className="text-[11px] font-semibold text-[#2563eb] dark:text-[#60a5fa] whitespace-nowrap shrink-0">
                          {isHindi ? 'नई' : 'Unread'}
                        </span>
                      )}
                    </div>

                    {subtitleTitle && (
                      <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mt-0.5 break-words">
                        {subtitleTitle}
                      </p>
                    )}

                    <p className="text-[13.5px] leading-[1.45] text-slate-700 dark:text-slate-200 mt-0.5 break-words whitespace-pre-wrap">
                      {n.message}
                    </p>

                    <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
                      <span>{getTypeLabel(n.type)}</span>
                      {timestamp && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{timestamp}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {hasNavTarget && (
                    <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0 self-center" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
