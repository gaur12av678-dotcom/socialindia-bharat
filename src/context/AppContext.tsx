import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo, ReactNode } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import { auth } from '../firebase';
import { authService } from '../services/authService';
import { userService } from '../services/userService';
import { notificationService } from '../services/notificationService';
import { User, Notification, PrivateUserInfo } from '../types';
import { translations, LanguageCode, Translations } from '../i18n/translations';

import { accountService } from '../services/accountService';
import { SwitchAccountModal } from '../components/SwitchAccountModal';
import { isOfficialSocialIndiaAccount } from '../utils/userUtils';
import {
  ensureFirstVideoWelcomeNotification,
  hasCreatorUploadedLocally,
  isFirstVideoWelcomeNotification,
  verifyCreatorUploadStatus,
} from '../utils/creatorEncouragement';
import {
  safeLocalGet,
  safeLocalRemove,
  safeLocalSet,
  safeMatchMedia,
} from '../utils/safeStorage';

export interface Toast {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info';
}

interface AppContextType {
  currentUser: FirebaseUser | null;
  currentUserProfile: User | null;
  loading: boolean;
  theme: 'light' | 'dark' | 'system';
  setTheme: (theme: 'light' | 'dark' | 'system') => void;
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  t: (key: keyof Translations | string, fallback?: string) => string;
  notifications: Notification[];
  unreadCount: number;
  refreshProfile: () => Promise<void>;
  updateUserProfileState: (updates: Partial<User>) => void;
  refreshNotifications: () => Promise<void>;
  toasts: Toast[];
  addToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  removeToast: (id: string) => void;
  markNotificationAsRead: (notificationId: string) => Promise<void>;
  markNotificationsAsRead: () => Promise<void>;
  isSwitchAccountOpen: boolean;
  openSwitchAccount: () => void;
  closeSwitchAccount: () => void;
  logout: () => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const getProfileCacheKey = (uid: string) => `socialindia_cached_profile_${uid}`;
const getThemeCacheKey = (uid: string) => `socialindia_theme_${uid}`;

const readCachedProfile = (uid: string | null): User | null => {
  if (!uid) return null;
  try {
    const raw = safeLocalGet(getProfileCacheKey(uid))
      || safeLocalGet('socialindia_cached_profile');
    if (raw) {
      const parsed = JSON.parse(raw) as User;
      if (parsed?.uid === uid) {
        if (!parsed.email || parsed.email.endsWith('@socialindia.com') || parsed.emailVerified) {
          return parsed;
        }
      }
    }
  } catch {}

  try {
    const cached = userService.getCachedUserProfile(uid);
    if (cached && cached.uid === uid) {
      return cached;
    }
  } catch {}

  try {
    const saved = accountService.getSavedAccounts().find((a) => a.uid === uid);
    if (saved) {
      return {
        uid: saved.uid,
        email: saved.email || '',
        emailVerified: true,
        username: saved.username || '',
        displayName: saved.displayName || saved.username || 'User',
        photoURL: saved.photoURL || '',
        followersCount: saved.subscribersCount || 0,
        followingCount: 0,
        videosCount: 0,
        role: (saved.role as User['role']) || 'user',
        status: 'active',
        points: saved.points || 0,
        walletBalance: saved.walletBalance || 0,
        createdAt: '',
        updatedAt: ''
      };
    }
  } catch {}

  return null;
};

const readThemePreference = (uid: string | null): 'light' | 'dark' | 'system' => {
  const themeOwnerUid = safeLocalGet('socialindia_theme_owner_uid');
  const saved = uid
    ? safeLocalGet(getThemeCacheKey(uid))
      || (themeOwnerUid === uid ? safeLocalGet('socialindia_theme') : null)
    : safeLocalGet('socialindia_theme');
  return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'system';
};

const cacheProfile = (profile: User) => {
  try {
    const serialized = JSON.stringify(profile);
    safeLocalSet(getProfileCacheKey(profile.uid), serialized);
    safeLocalSet('socialindia_cached_profile', serialized);
  } catch {}
};

const cacheThemePreference = (uid: string | null, value: 'light' | 'dark' | 'system') => {
  if (uid) {
    safeLocalSet(getThemeCacheKey(uid), value);
    safeLocalSet('socialindia_theme_owner_uid', uid);
  }
  safeLocalSet('socialindia_theme', value);
};

const getStoredActiveUid = (): string | null => {
  const uid = safeLocalGet('socialindia_active_uid');
  return uid && uid.trim() ? uid.trim() : null;
};

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<FirebaseUser | null>(() => auth.currentUser || null);
  const [currentUserProfile, setCurrentUserProfile] = useState<User | null>(() =>
    readCachedProfile(auth.currentUser?.uid || getStoredActiveUid())
  );
  const [loading, setLoading] = useState(true);
  const [theme, setThemeState] = useState<'light' | 'dark' | 'system'>(() =>
    readThemePreference(auth.currentUser?.uid || getStoredActiveUid())
  );
  const [language, setLanguageState] = useState<LanguageCode>(() => {
    const saved = safeLocalGet('socialindia_language');
    if (saved === 'hi' || saved === 'en') return saved;
    try {
      if (typeof navigator !== 'undefined' && navigator.language && navigator.language.startsWith('hi')) {
        return 'hi';
      }
    } catch {}
    return 'en';
  });
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [isSwitchAccountOpen, setIsSwitchAccountOpen] = useState(false);

  const openSwitchAccount = useCallback(() => setIsSwitchAccountOpen(true), []);
  const closeSwitchAccount = useCallback(() => setIsSwitchAccountOpen(false), []);

  // Refs for tracking timeouts & theme state across listener closures without stale references
  const toastTimeoutsRef = useRef<Record<string, any>>({});
  const themeRef = useRef(theme);
  const authStateSequenceRef = useRef(0);
  const notificationsRef = useRef<Notification[]>([]);
  const currentUserProfileRef = useRef<User | null>(currentUserProfile);
  const privateInfoRef = useRef<PrivateUserInfo | null>(null);
  const notifSeededUidRef = useRef<string | null>(null);
  const notifiedIdsRef = useRef<Set<string>>(new Set());

  const filterNotificationsForProfile = useCallback(
    (list: Notification[], uid: string | null | undefined, videosCount?: number): Notification[] => {
      const hasUploaded = Boolean((videosCount ?? 0) > 0 || (uid && hasCreatorUploadedLocally(uid)));
      if (!hasUploaded) return list;
      return list.filter((item) => !isFirstVideoWelcomeNotification(item));
    },
    []
  );

  // Keep themeRef in sync with actual theme state changes
  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    notificationsRef.current = notifications;
  }, [notifications]);

  useEffect(() => {
    currentUserProfileRef.current = currentUserProfile;
    const uid = currentUserProfile?.uid || currentUser?.uid;
    if (!uid) return;
    if ((currentUserProfile?.videosCount ?? 0) > 0 || hasCreatorUploadedLocally(uid)) {
      setNotifications((prev) => {
        const filtered = prev.filter((item) => !isFirstVideoWelcomeNotification(item));
        if (filtered.length === prev.length) return prev;
        setUnreadCount(filtered.filter((item) => !item.read).length);
        return filtered;
      });
    }
  }, [currentUserProfile, currentUser?.uid]);

  // Remove Toast with callback to avoid stale refs & clear timers cleanly
  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    if (toastTimeoutsRef.current[id]) {
      clearTimeout(toastTimeoutsRef.current[id]);
      delete toastTimeoutsRef.current[id];
    }
  }, []);

  // Add Toast - Silenced per user preference to prevent popups on like, refresh, signin, or any action
  const addToast = useCallback((_message: string, _type: 'success' | 'error' | 'info' = 'info') => {
    // Intentionally suppressed: actions perform silently without popup notifications
  }, []);

  // Clean up timeouts on unmount
  useEffect(() => {
    return () => {
      Object.values(toastTimeoutsRef.current).forEach(clearTimeout);
    };
  }, []);

  // Sync theme helper
  const applyTheme = useCallback((themeValue: 'light' | 'dark' | 'system') => {
    try {
      const root = window.document.documentElement;
      root.classList.remove('light', 'dark');

      const prefersDark = Boolean(safeMatchMedia('(prefers-color-scheme: dark)')?.matches);
      const effectiveTheme = themeValue === 'system'
        ? (prefersDark ? 'dark' : 'light')
        : themeValue;

      root.classList.add(effectiveTheme);
      root.style.colorScheme = effectiveTheme === 'dark' ? 'dark' : 'light';
    } catch {}
  }, []);

  const setTheme = useCallback((newTheme: 'light' | 'dark' | 'system') => {
    setThemeState(newTheme);
    cacheThemePreference(authService.getCurrentUserUid(), newTheme);
    applyTheme(newTheme);

    // Persist private settings in firestore if user is logged in
    if (authService.getCurrentUserUid()) {
      const uid = authService.getCurrentUserUid();
      if (uid) {
        userService.getPrivateInfo(uid).then((info) => {
          if (info) {
            userService.setPrivateInfo(uid, {
              ...info,
              theme: newTheme
            });
          }
        });
      }
    }
  }, [applyTheme]);

  const setLanguage = useCallback((newLang: LanguageCode) => {
    setLanguageState(newLang);
    safeLocalSet('socialindia_language', newLang);
    try {
      document.documentElement.lang = newLang;
      window.dispatchEvent(new CustomEvent('socialindia_language_changed', { detail: { language: newLang } }));
    } catch {}

    // Persist language preference in firestore if user is logged in
    if (authService.getCurrentUserUid()) {
      const uid = authService.getCurrentUserUid();
      if (uid) {
        userService.getPrivateInfo(uid).then((info) => {
          if (info) {
            userService.setPrivateInfo(uid, {
              ...info,
              language: newLang,
            });
          }
        });
      }
    }
  }, []);

  // Sync html lang tag on mount or state change
  useEffect(() => {
    try {
      document.documentElement.lang = language;
    } catch {}
  }, [language]);

  // Fast translation function
  const t = useCallback((key: keyof Translations | string, fallback?: string): string => {
    const currentDict = translations[language] || translations.en;
    if (key in currentDict) {
      return (currentDict as any)[key];
    }
    const enDict = translations.en;
    if (key in enDict) {
      return (enDict as any)[key];
    }
    return fallback || (typeof key === 'string' ? key : '');
  }, [language]);

  const refreshProfile = useCallback(async () => {
    const uid = authService.getCurrentUserUid();
    if (uid) {
      let profile = await userService.getUserProfile(uid, true);
      if (profile && authService.getCurrentUserUid() === uid) {
        const enrichedProfile = {
          ...profile,
          emailVerified: Boolean(profile.emailVerified || auth.currentUser?.emailVerified)
        };
        setCurrentUserProfile(enrichedProfile);
        try {
          cacheProfile(enrichedProfile);
          accountService.syncCurrentProfile(enrichedProfile);
          void accountService.snapshotAuthSession(auth.currentUser);
        } catch {}
      }
    } else if (!authService.getCurrentUserUid()) {
      setCurrentUserProfile(null);
      safeLocalRemove('socialindia_cached_profile');
    }
  }, []);

  const updateUserProfileState = useCallback((updates: Partial<User>) => {
    setCurrentUserProfile((prev) => {
      if (!prev || prev.uid !== authService.getCurrentUserUid()) return prev;
      const updated = { ...prev, ...updates };
      try {
        cacheProfile(updated);
      } catch {}
      return updated;
    });
  }, []);

  const refreshNotifications = useCallback(async () => {
    const uid = authService.getCurrentUserUid();
    if (uid) {
      const rawList = await notificationService.getNotifications(uid);
      if (authService.getCurrentUserUid() !== uid) return;
      const list = filterNotificationsForProfile(rawList, uid, currentUserProfileRef.current?.videosCount);
      setNotifications(list);
      setUnreadCount(list.filter((n) => !n.read).length);
    } else if (!authService.getCurrentUserUid()) {
      setNotifications([]);
      setUnreadCount(0);
    }
  }, [filterNotificationsForProfile]);

  const markNotificationAsRead = useCallback(async (notificationId: string) => {
    const uid = authService.getCurrentUserUid();
    if (!uid || !notificationId) return;
    const previousNotifications = notificationsRef.current;
    const target = previousNotifications.find((item) => item.notificationId === notificationId);
    if (!target || target.read) return;

    const updated = previousNotifications.map((item) =>
      item.notificationId === notificationId ? { ...item, read: true } : item
    );
    setNotifications(updated);
    setUnreadCount(updated.filter((item) => !item.read).length);

    try {
      await notificationService.markAsRead(uid, notificationId);
    } catch (error) {
      console.error('Failed to mark notification as read:', error);
      setNotifications(previousNotifications);
      setUnreadCount(previousNotifications.filter((item) => !item.read).length);
    }
  }, []);

  const markNotificationsAsRead = useCallback(async () => {
    const uid = authService.getCurrentUserUid();
    if (uid) {
      const previousNotifications = notificationsRef.current;
      setNotifications((current) => current.map((notification) => ({ ...notification, read: true })));
      setUnreadCount(0);
      try {
        await notificationService.markAllAsRead(uid);
      } catch (error) {
        console.error('Failed to mark notifications as read:', error);
        setNotifications(previousNotifications);
        setUnreadCount(previousNotifications.filter((notification) => !notification.read).length);
      }
    }
  }, []);

  const logout = useCallback(async () => {
    setLoading(true);
    const uid = authService.getCurrentUserUid();
    if (uid) {
      await userService.updatePresence(uid, false).catch(() => {});
      await accountService.clearVaultSession(uid).catch(() => {});
    }
    try {
      await authService.logout();
    } catch (e) {
      console.warn('Logout error:', e);
    } finally {
      setCurrentUser(null);
      setCurrentUserProfile(null);
      try {
        localStorage.removeItem('socialindia_cached_profile');
      } catch {}
      setNotifications([]);
      setUnreadCount(0);
      setLoading(false);
    }
  }, []);

  // Handle auth state changes
  useEffect(() => {
    // 1. Initial theme load
    const initialTheme = readThemePreference(authService.getCurrentUserUid());
    setThemeState(initialTheme);
    applyTheme(initialTheme);

    // Ensure Live India broadcast channel and video are primed
    import('../services/liveBroadcastService').then(({ liveBroadcastService }) => {
      liveBroadcastService.ensureLiveIndiaSeeded().catch(() => {});
    });

    let notifUnsubscribe: (() => void) | null = null;

    const unsubscribe = authService.onAuthStateChanged(async (user) => {
      if (notifUnsubscribe) {
        notifUnsubscribe();
        notifUnsubscribe = null;
      }
      const requestSequence = ++authStateSequenceRef.current;
      const isCurrentRequest = () =>
        requestSequence === authStateSequenceRef.current &&
        authService.getCurrentUserUid() === (user?.uid || null);

      // If registration is actively creating and saving profile documents, do not interfere
      if (authService.isRegistrationInProgress()) {
        return;
      }

      setLoading(true);
      setCurrentUser(user);
      const cachedProfile = readCachedProfile(user?.uid || null);
      setCurrentUserProfile(cachedProfile);
      const activeUid = user?.uid || null;
      const preferredTheme = readThemePreference(activeUid);
      try {
        if (activeUid) safeLocalSet('socialindia_active_uid', activeUid);
        else safeLocalRemove('socialindia_active_uid');
      } catch {}
      setThemeState(preferredTheme);
      applyTheme(preferredTheme);
      setNotifications([]);
      setUnreadCount(0);
      if (user) {
        const isRealEmail = Boolean(user.email && !user.email.endsWith('@socialindia.com'));
        if (isRealEmail && !user.emailVerified) {
          try {
            await user.reload();
          } catch {}
          if (!isCurrentRequest()) return;
          if (!user.emailVerified) {
            console.warn('Unverified user session detected. Signing out:', user.email);
            await authService.logout();
            if (!isCurrentRequest()) return;
            setCurrentUser(null);
            setCurrentUserProfile(null);
            safeLocalRemove('socialindia_cached_profile');
            safeLocalRemove('socialindia_active_uid');
            setLoading(false);
            return;
          }
        }

        // Sync cached or Firebase Auth fallback immediately so outgoing switches never drop the account
        try {
          accountService.syncCurrentProfile(cachedProfile);
          void accountService.snapshotAuthSession(user);
        } catch {}

        // Immediately publish authenticated user so UI & Follow/Like states never reset on reload
        setLoading(false);

        // Fetch fresh public profile from Firestore in background
        try {
          let profile = await userService.getUserProfile(user.uid, true);
          if (!profile) {
            profile = await userService.recoverOrCreateProfile(user);
          }
          if (profile && isCurrentRequest()) {
            const needsNewsletterBackfill = profile.newsletter === undefined;
            if (needsNewsletterBackfill) {
              userService.updateProfile(user.uid, { newsletter: true }).catch(() => {});
            }
            const enrichedProfile = {
              ...profile,
              newsletter: profile.newsletter ?? true,
              emailVerified: Boolean(profile.emailVerified || user.emailVerified)
            };
            setCurrentUserProfile(enrichedProfile);
            try {
              cacheProfile(enrichedProfile);
            } catch {}
            try {
              accountService.syncCurrentProfile(enrichedProfile);
            } catch {}
            userService.ensureDefaultSubscription(user.uid).catch(() => {});
            userService.syncClientPlatform(user.uid, enrichedProfile).catch(() => {});
            if ((enrichedProfile.videosCount ?? 0) === 0 && !hasCreatorUploadedLocally(user.uid)) {
              const langIsHindi = safeLocalGet('socialindia_language') === 'hi';
              void verifyCreatorUploadStatus(user.uid, enrichedProfile.username, 0).then((status) => {
                if (!isCurrentRequest()) return;
                if (status.hasUploaded) {
                  if (status.verifiedCount && status.verifiedCount > 0) {
                    const healedProfile = { ...enrichedProfile, videosCount: status.verifiedCount };
                    setCurrentUserProfile(healedProfile);
                    try {
                      cacheProfile(healedProfile);
                      accountService.syncCurrentProfile(healedProfile);
                    } catch {}
                  }
                  return;
                }
                if (status.verifiedCount === 0) {
                  void ensureFirstVideoWelcomeNotification(enrichedProfile, langIsHindi);
                }
              });
            }
          }
        } catch (err) {
          console.warn('Profile fetch warning on auth change:', err);
        }

        // Fetch private info for theme, language & notification preferences
        privateInfoRef.current = null;
        try {
          const pInfo = await userService.getPrivateInfo(user.uid);
          if (!isCurrentRequest()) return;
          privateInfoRef.current = pInfo;
          if (pInfo?.theme) {
            setThemeState(pInfo.theme);
            cacheThemePreference(user.uid, pInfo.theme);
            applyTheme(pInfo.theme);
          } else {
            cacheThemePreference(user.uid, preferredTheme);
          }
          if (pInfo?.language === 'hi' || pInfo?.language === 'en') {
            setLanguageState(pInfo.language);
            safeLocalSet('socialindia_language', pInfo.language);
            try {
              document.documentElement.lang = pInfo.language;
            } catch {}
          }
        } catch (err) {
          console.warn('Private info fetch warning:', err);
        }

        // Seed known OS-notified IDs from localStorage so initial load doesn't re-alert old items
        notifSeededUidRef.current = null;
        try {
          const storedIdsRaw = safeLocalGet(`socialindia_os_notified_${user.uid}`);
          const parsedIds = storedIdsRaw ? JSON.parse(storedIdsRaw) : [];
          notifiedIdsRef.current = new Set(Array.isArray(parsedIds) ? parsedIds.slice(-150) : []);
        } catch {
          notifiedIdsRef.current = new Set();
        }

        const resolveNotificationRoute = (n: Notification): string => {
          if (n.videoId) return `/watch/${encodeURIComponent(n.videoId)}`;
          if (n.type === 'follow' && n.actorUsername && n.actorUsername !== 'team_socialindia') {
            return `/@${encodeURIComponent(n.actorUsername)}`;
          }
          if (
            n.type === 'system' &&
            (n.title?.toLowerCase().includes('first video') ||
              n.title?.toLowerCase().includes('starter points') ||
              n.title?.includes('पहला वीडियो'))
          ) {
            return '/upload';
          }
          return '/notifications';
        };

        const isNotificationTypeAllowed = (n: Notification): boolean => {
          const info = privateInfoRef.current;
          if (!info) return true;
          if (n.type === 'like' && info.allowNotificationLikes === false) return false;
          if (n.type === 'comment' && info.allowNotificationComments === false) return false;
          if (n.type === 'follow' && info.allowNotificationFollowers === false) return false;
          if (n.type === 'upload' && info.allowNotificationUploads === false) return false;
          return true;
        };

        const dispatchDeviceNotification = (n: Notification) => {
          const title = n.type === 'system'
            ? (n.title || 'Team SocialIndia')
            : (n.actorDisplayName || n.actorUsername || 'SocialIndia');
          const body = n.message || '';
          const routePath = resolveNotificationRoute(n);
          const androidBridge = (window as any).SocialIndiaAndroid;

          if (androidBridge && typeof androidBridge.showNotification === 'function') {
            try {
              const hasNativePerm = typeof androidBridge.hasNotificationPermission === 'function'
                ? androidBridge.hasNotificationPermission()
                : true;
              if (hasNativePerm) {
                androidBridge.showNotification(n.notificationId, title, body, routePath);
              }
            } catch {}
            return;
          }

          if (typeof window !== 'undefined' && 'Notification' in window && window.Notification.permission === 'granted') {
            const icon = n.actorPhotoURL || '/icon-192.png';
            if ('serviceWorker' in navigator) {
              navigator.serviceWorker.ready
                .then((reg) => {
                  if (reg && typeof reg.showNotification === 'function') {
                    return reg.showNotification(title, {
                      body,
                      icon,
                      badge: '/icon-192.png',
                      tag: n.notificationId,
                      data: { url: routePath },
                    });
                  }
                  new window.Notification(title, { body, icon, tag: n.notificationId });
                  return undefined;
                })
                .catch(() => {
                  try {
                    new window.Notification(title, { body, icon, tag: n.notificationId });
                  } catch {}
                });
            } else {
              try {
                new window.Notification(title, { body, icon, tag: n.notificationId });
              } catch {}
            }
          }
        };

        // Listen to notifications in real time (plus fallback fetch)
        try {
          notifUnsubscribe = notificationService.subscribeToNotifications(user.uid, (rawList) => {
            if (!isCurrentRequest()) return;
            const list = filterNotificationsForProfile(
              rawList,
              user.uid,
              currentUserProfileRef.current?.videosCount
            );
            setNotifications(list);
            setUnreadCount(list.filter((n) => !n.read).length);

            if (notifSeededUidRef.current !== user.uid) {
              notifSeededUidRef.current = user.uid;
              list.forEach((item) => notifiedIdsRef.current.add(item.notificationId));
              try {
                const recent = Array.from(notifiedIdsRef.current).slice(-150);
                safeLocalSet(`socialindia_os_notified_${user.uid}`, JSON.stringify(recent));
              } catch {}
              return;
            }

            let addedNew = false;
            list.forEach((item) => {
              if (!item.read && !notifiedIdsRef.current.has(item.notificationId)) {
                notifiedIdsRef.current.add(item.notificationId);
                addedNew = true;
                if (isNotificationTypeAllowed(item)) {
                  dispatchDeviceNotification(item);
                }
              }
            });
            if (addedNew) {
              try {
                const recent = Array.from(notifiedIdsRef.current).slice(-150);
                safeLocalSet(`socialindia_os_notified_${user.uid}`, JSON.stringify(recent));
              } catch {}
            }
          });
        } catch (err) {
          console.warn('Notification listener warning, falling back to one-time fetch:', err);
          try {
            const rawList = await notificationService.getNotifications(user.uid);
            if (!isCurrentRequest()) return;
            const list = filterNotificationsForProfile(
              rawList,
              user.uid,
              currentUserProfileRef.current?.videosCount
            );
            setNotifications(list);
            setUnreadCount(list.filter((n) => !n.read).length);
          } catch (fetchErr) {
            console.warn('Notification fetch warning:', fetchErr);
          }
        }
      } else {
        privateInfoRef.current = null;
        notifSeededUidRef.current = null;
        notifiedIdsRef.current = new Set();
        setCurrentUser(null);
        setCurrentUserProfile(null);
        safeLocalRemove('socialindia_cached_profile');
        safeLocalRemove('socialindia_active_uid');
        setNotifications([]);
        setUnreadCount(0);
      }
      if (isCurrentRequest()) setLoading(false);
    });

    // Listen to system theme preference shifts safely
    const systemThemeMediaQuery = safeMatchMedia('(prefers-color-scheme: dark)');
    const handleSystemThemeChange = () => {
      if (themeRef.current === 'system') {
        applyTheme('system');
      }
    };
    try {
      if (systemThemeMediaQuery?.addEventListener) {
        systemThemeMediaQuery.addEventListener('change', handleSystemThemeChange);
      } else if (systemThemeMediaQuery && 'addListener' in systemThemeMediaQuery) {
        (systemThemeMediaQuery as any).addListener(handleSystemThemeChange);
      }
    } catch {}

    return () => {
      unsubscribe();
      if (notifUnsubscribe) {
        notifUnsubscribe();
        notifUnsubscribe = null;
      }
      try {
        if (systemThemeMediaQuery?.removeEventListener) {
          systemThemeMediaQuery.removeEventListener('change', handleSystemThemeChange);
        } else if (systemThemeMediaQuery && 'removeListener' in systemThemeMediaQuery) {
          (systemThemeMediaQuery as any).removeListener(handleSystemThemeChange);
        }
      } catch {}
    };
  }, [applyTheme]);

  // Real-time online / offline presence tracking for Chat
  const isOfficialAccount = isOfficialSocialIndiaAccount({
    uid: currentUser?.uid,
    username: currentUserProfile?.username
  });
  useEffect(() => {
    const uid = currentUser?.uid;
    if (!uid || isOfficialAccount) return;

    const markOnline = () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        userService.updatePresence(uid, false).catch(() => {});
        return;
      }
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      userService.updatePresence(uid, true).catch(() => {});
    };

    const markOffline = () => {
      userService.updatePresence(uid, false).catch(() => {});
    };

    markOnline();
    const heartbeat = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        userService.updatePresence(uid, true).catch(() => {});
      }
    }, 45_000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        markOnline();
      } else {
        markOffline();
      }
    };

    const handleAppInstalled = () => {
      userService.syncClientPlatform(uid, currentUserProfileRef.current, 'pwa').catch(() => {});
    };

    window.addEventListener('online', markOnline);
    window.addEventListener('offline', markOffline);
    window.addEventListener('focus', markOnline);
    window.addEventListener('pagehide', markOffline);
    window.addEventListener('beforeunload', markOffline);
    window.addEventListener('appinstalled', handleAppInstalled);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(heartbeat);
      window.removeEventListener('online', markOnline);
      window.removeEventListener('offline', markOffline);
      window.removeEventListener('focus', markOnline);
      window.removeEventListener('pagehide', markOffline);
      window.removeEventListener('beforeunload', markOffline);
      window.removeEventListener('appinstalled', handleAppInstalled);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (authService.getCurrentUserUid() === uid) {
        markOffline();
      }
    };
  }, [currentUser?.uid, isOfficialAccount]);

  const safeCurrentUserProfile = useMemo(() => (
    currentUser?.uid
      ? (currentUserProfile?.uid === currentUser.uid ? currentUserProfile : readCachedProfile(currentUser.uid))
      : null
  ), [currentUser?.uid, currentUserProfile]);

  const contextValue = useMemo<AppContextType>(() => ({
    currentUser,
    currentUserProfile: safeCurrentUserProfile,
    loading,
    theme,
    setTheme,
    language,
    setLanguage,
    t,
    notifications,
    unreadCount,
    refreshProfile,
    updateUserProfileState,
    refreshNotifications,
    toasts,
    addToast,
    removeToast,
    markNotificationAsRead,
    markNotificationsAsRead,
    isSwitchAccountOpen,
    openSwitchAccount,
    closeSwitchAccount,
    logout,
  }), [
    currentUser,
    safeCurrentUserProfile,
    loading,
    theme,
    setTheme,
    language,
    setLanguage,
    t,
    notifications,
    unreadCount,
    refreshProfile,
    updateUserProfileState,
    refreshNotifications,
    toasts,
    addToast,
    removeToast,
    markNotificationAsRead,
    markNotificationsAsRead,
    isSwitchAccountOpen,
    openSwitchAccount,
    closeSwitchAccount,
    logout,
  ]);

  return (
    <AppContext.Provider value={contextValue}>
      {children}
      <SwitchAccountModal isOpen={isSwitchAccountOpen} onClose={closeSwitchAccount} />
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (context === undefined) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
