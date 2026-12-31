import React, { useEffect, Suspense, lazy } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { AppShell } from './components/AppShell';
import { needsUserOnboarding } from './utils/creatorEncouragement';
import { useRouter } from './hooks/useRouter';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AndroidOAuthBridge } from './components/AndroidOAuthBridge';
import { AppUpdateModal } from './components/AppUpdateModal';
import { ShareModal } from './components/ShareModal';
import { ChristmasCelebration } from './components/ChristmasCelebration';
import {
  ROUTE_SEO_META,
  SITE_URL,
  DEFAULT_TITLE,
  DEFAULT_DESCRIPTION,
  applySeoMetadata,
} from './utils/seo';
import { installGlobalMediaLifecycleListeners, stopAllMediaPlayback } from './utils/videoUtils';
import { isAndroidApkWebView } from './utils/mediaDownloadShare';
import { authService } from './services/authService';
import { accountService } from './services/accountService';

// Eager Home for 0ms public boot and fast crawler rendering
import { Home } from './pages/Home';

const WelcomePage = lazyWithRetry(() => import('./pages/Welcome').then(m => ({ default: m.WelcomePage })));
const SignInPage = lazyWithRetry(() => import('./pages/SignIn').then(m => ({ default: m.SignInPage })));
const Downloads = lazyWithRetry(() => import('./pages/Downloads').then(m => ({ default: m.Downloads })));
const ChatPage = lazyWithRetry(() => import('./pages/Chat').then(m => ({ default: m.ChatPage })));
const GetAppPage = lazyWithRetry(() => import('./pages/GetApp').then(m => ({ default: m.GetAppPage })));
const DeleteAccountPage = lazyWithRetry(() => import('./pages/DeleteAccount').then(m => ({ default: m.DeleteAccountPage })));
const PlayStoreKitPage = lazyWithRetry(() => import('./pages/PlayStoreKit').then(m => ({ default: m.PlayStoreKitPage })));

const CHUNK_RELOAD_GUARD_KEY = 'socialindia_chunk_reload_at';

function isDynamicImportError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error || '');
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('Loading chunk') ||
    msg.includes('ChunkLoadError')
  );
}

function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    const delays = [300, 900];
    let lastError: unknown;

    for (let attempt = 0; attempt <= delays.length; attempt++) {
      try {
        return await importer();
      } catch (err) {
        lastError = err;
        if (!isDynamicImportError(err) || attempt === delays.length) {
          break;
        }
        await new Promise(resolve => setTimeout(resolve, delays[attempt]));
      }
    }

    if (typeof window !== 'undefined' && navigator.onLine && isDynamicImportError(lastError)) {
      try {
        const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY) || '0');
        const now = Date.now();
        if (!lastReload || now - lastReload > 15000) {
          sessionStorage.setItem(CHUNK_RELOAD_GUARD_KEY, String(now));
          if ('caches' in window) {
            const keys = await caches.keys().catch(() => [] as string[]);
            await Promise.all(keys.map(key => caches.delete(key).catch(() => false)));
          }
          window.location.reload();
          return new Promise<{ default: T }>(() => {});
        }
      } catch {
        // Ignore storage/cache errors and let ErrorBoundary handle fallback UI
      }
    }

    throw lastError;
  });
}

// Lazy-loaded pages to keep initial bundle lightweight and fast on live mobile/app
const Search = lazyWithRetry(() => import('./pages/Search').then(m => ({ default: m.Search })));
const Watch = lazyWithRetry(() => import('./pages/Watch').then(m => ({ default: m.Watch })));
const Shorts = lazyWithRetry(() => import('./pages/Shorts').then(m => ({ default: m.Shorts })));
const Trending = lazyWithRetry(() => import('./pages/Trending').then(m => ({ default: m.Trending })));
const Subscriptions = lazyWithRetry(() => import('./pages/Subscriptions').then(m => ({ default: m.Subscriptions })));
const WatchHistory = lazyWithRetry(() => import('./pages/History').then(m => ({ default: m.WatchHistory })));
const SavedVideos = lazyWithRetry(() => import('./pages/Saved').then(m => ({ default: m.SavedVideos })));
const LikedVideos = lazyWithRetry(() => import('./pages/Liked').then(m => ({ default: m.LikedVideos })));
const PlaylistsPage = lazyWithRetry(() => import('./pages/Playlists').then(m => ({ default: m.PlaylistsPage })));
const CreatorProfile = lazyWithRetry(() => import('./pages/Creator').then(m => ({ default: m.CreatorProfile })));
const CreatorStudio = lazyWithRetry(() => import('./pages/Studio').then(m => ({ default: m.CreatorStudio })));
const Settings = lazyWithRetry(() => import('./pages/Settings').then(m => ({ default: m.Settings })));
const AdminPanel = lazyWithRetry(() => import('./pages/Admin').then(m => ({ default: m.AdminPanel })));
const HelpPage = lazyWithRetry(() => import('./pages/Help').then(m => ({ default: m.HelpPage })));
const FeedbackPage = lazyWithRetry(() => import('./pages/Feedback').then(m => ({ default: m.FeedbackPage })));
const AboutPage = lazyWithRetry(() => import('./pages/About').then(m => ({ default: m.AboutPage })));
const UploadPage = lazyWithRetry(() => import('./pages/Upload').then(m => ({ default: m.UploadPage })));
const NotificationsPage = lazyWithRetry(() => import('./pages/Notifications').then(m => ({ default: m.NotificationsPage })));
const MobileMenu = lazyWithRetry(() => import('./pages/MobileMenu').then(m => ({ default: m.MobileMenu })));
const CommunityPage = lazyWithRetry(() => import('./pages/Community').then(m => ({ default: m.CommunityPage })));
const OnboardingPage = lazyWithRetry(() => import('./pages/Onboarding').then(m => ({ default: m.OnboardingPage })));

// Standalone policy components
const PrivacyPolicyPage = lazyWithRetry(() => import('./pages/PrivacyPolicy').then(m => ({ default: m.PrivacyPolicyPage })));
const TermsPage = lazyWithRetry(() => import('./pages/Terms').then(m => ({ default: m.TermsPage })));
const FAQPage = lazyWithRetry(() => import('./pages/FAQ').then(m => ({ default: m.FAQPage })));
const ContactUsPage = lazyWithRetry(() => import('./pages/ContactUs').then(m => ({ default: m.ContactUsPage })));
const GrievancePage = lazyWithRetry(() => import('./pages/Grievance').then(m => ({ default: m.GrievancePage })));
const LanguageSettingsPage = lazyWithRetry(() => import('./pages/LanguageSettings').then(m => ({ default: m.LanguageSettingsPage })));
const CommunityGuidelinesPage = lazyWithRetry(() => import('./pages/CommunityGuidelines').then(m => ({ default: m.CommunityGuidelinesPage })));

import { ArrowLeft, Home as HomeIcon, ShieldCheck } from 'lucide-react';
import { SocialIndiaLogo } from './components/SocialIndiaLogo';

const RouteFallback: React.FC<{ path?: string }> = ({ path }) => {
  if (path === 'shorts') {
    return (
      <div className="flex flex-col items-center justify-center p-0 md:p-4 h-[calc(100dvh-3.5rem)] md:h-[calc(100vh-4.5rem)] max-w-6xl mx-auto">
        <div className="w-full max-w-full md:max-w-[390px] h-[calc(100dvh-3.5rem)] md:h-[min(calc(100vh-5.5rem),660px)] md:aspect-[9/16] bg-[#dbe2ee] dark:bg-[#181a20] rounded-none md:rounded-[2rem] animate-pulse p-5 flex flex-col justify-end space-y-3">
          <div className="h-4 w-36 rounded-full bg-slate-300/80 dark:bg-slate-800" />
          <div className="h-3 w-52 rounded-full bg-slate-300/80 dark:bg-slate-800" />
        </div>
      </div>
    );
  }
  if (path === 'profile-menu') {
    return (
      <div className="max-w-2xl mx-auto bg-white dark:bg-[#0f0f0f] min-h-screen animate-pulse">
        <div className="h-14 px-4 border-b border-slate-100 dark:border-white/[0.06] flex items-center justify-between">
          <div className="h-5 w-14 rounded bg-slate-200 dark:bg-white/[0.08]" />
          <div className="flex gap-2">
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
            </div>
          </div>
          <div className="flex gap-2">
            <div className="h-9 w-28 rounded-lg bg-slate-100 dark:bg-white/[0.08]" />
            <div className="h-9 w-24 rounded-lg bg-slate-100 dark:bg-white/[0.08]" />
          </div>
        </div>
        <div className="px-4 py-4 flex gap-3 overflow-hidden border-b border-slate-100 dark:border-white/[0.06]">
          {[0, 1, 2].map((i) => (
            <div key={i} className="w-[152px] aspect-video rounded-lg bg-slate-200 dark:bg-white/[0.08] shrink-0" />
          ))}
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
    );
  }
  if (path === 'creator' || path === 'channel' || path === 'user' || path === 'profile' || path === 'c') {
    return (
      <div className="p-4 md:p-6 max-w-6xl mx-auto space-y-6 animate-pulse">
        <div className="h-44 md:h-64 rounded-3xl bg-slate-200 dark:bg-slate-800" />
        <div className="flex items-center gap-4 px-2">
          <div className="w-20 h-20 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
          <div className="space-y-2 flex-1">
            <div className="h-5 w-44 rounded-full bg-slate-200 dark:bg-slate-800" />
            <div className="h-3.5 w-28 rounded-full bg-slate-200 dark:bg-slate-800" />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
          {[0, 1, 2].map((i) => (
            <div key={i} className="aspect-video rounded-2xl bg-slate-200 dark:bg-slate-800" />
          ))}
        </div>
      </div>
    );
  }
  if (path === 'watch') {
    return (
      <div className="max-w-7xl mx-auto p-4 md:p-6 grid grid-cols-1 lg:grid-cols-3 gap-6 animate-pulse">
        <div className="lg:col-span-2 space-y-4">
          <div className="aspect-video rounded-2xl bg-slate-200 dark:bg-slate-800" />
          <div className="h-6 w-3/4 rounded-full bg-slate-200 dark:bg-slate-800" />
          <div className="h-12 w-full rounded-2xl bg-slate-200 dark:bg-slate-800" />
        </div>
        <div className="space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-xl bg-slate-200 dark:bg-slate-800" />
          ))}
        </div>
      </div>
    );
  }
  if (path === 'chat' || path === 'messages') {
    return (
      <div className="h-[100dvh] flex bg-white dark:bg-[#0f0f0f] overflow-hidden animate-pulse">
        <div className="w-full md:w-80 border-r border-slate-200 dark:border-[#222] p-4 space-y-4">
          <div className="h-9 bg-slate-200 dark:bg-slate-800 rounded-xl w-full" />
          <div className="space-y-3 pt-2">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex items-center gap-3 p-2">
                <div className="w-11 h-11 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 bg-slate-200 dark:bg-slate-800 rounded-full w-2/3" />
                  <div className="h-3 bg-slate-200 dark:bg-slate-800 rounded-full w-1/2" />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="hidden md:flex flex-1 items-center justify-center p-8 bg-[#efeae2]/40 dark:bg-[#0b141a]">
          <div className="w-56 h-24 rounded-2xl bg-slate-200/70 dark:bg-slate-800/60" />
        </div>
      </div>
    );
  }
  if (path === 'notifications' || path === 'notification') {
    return (
      <div className="max-w-3xl mx-auto bg-white dark:bg-[#0f0f0f] min-h-screen animate-pulse">
        <div className="h-14 px-4 border-b border-slate-100 dark:border-white/[0.06] flex items-center justify-between">
          <div className="h-5 w-32 rounded bg-slate-200 dark:bg-white/[0.08]" />
          <div className="h-8 w-20 rounded-lg bg-slate-200 dark:bg-white/[0.08]" />
        </div>
        <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="px-4 py-4 flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-full bg-slate-200 dark:bg-white/[0.08] shrink-0" />
              <div className="flex-1 space-y-2 pt-0.5">
                <div className="h-3.5 w-36 rounded bg-slate-200 dark:bg-white/[0.08]" />
                <div className="h-3.5 w-full rounded bg-slate-100 dark:bg-white/[0.06]" />
                <div className="h-3 w-24 rounded bg-slate-100 dark:bg-white/[0.06]" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6 animate-pulse">
      <div className="h-6 w-48 rounded-full bg-slate-200 dark:bg-slate-800" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
        {[0, 1, 2].map((i) => (
          <div key={i} className="space-y-3">
            <div className="aspect-video rounded-2xl bg-slate-200 dark:bg-slate-800" />
            <div className="flex gap-2.5 items-start">
              <div className="w-9 h-9 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 rounded-full bg-slate-200 dark:bg-slate-800 w-5/6" />
                <div className="h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 w-1/2" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

const POST_LOGIN_ROUTE_KEY = 'socialindia_post_login_route';

function getStoredActiveUid(): string | null {
  try {
    const uid = localStorage.getItem('socialindia_active_uid');
    return uid && uid.trim() ? uid.trim() : null;
  } catch {
    return null;
  }
}

function MainAppContent() {
  const { route, navigate } = useRouter();
  const { currentUser, currentUserProfile, loading: appLoading, addToast, refreshProfile } = useApp();

  useEffect(() => {
    installGlobalMediaLifecycleListeners();
  }, []);

  // Complete same-tab Google OAuth redirect even if the browser returned to / instead of /signin
  useEffect(() => {
    let active = true;
    authService
      .checkRedirectResult()
      .then(async (res) => {
        if (!active || !res?.userProfile) return;
        accountService.saveAccount(res.userProfile, undefined, 'google');
        await accountService.snapshotAuthSession();
        void refreshProfile();
        addToast(
          `Welcome to SocialIndia, ${res.userProfile.displayName || res.userProfile.username}!`,
          'success'
        );
        if (res.isNewUser || needsUserOnboarding(res.userProfile)) {
          try {
            sessionStorage.removeItem(POST_LOGIN_ROUTE_KEY);
          } catch {}
          navigate('onboarding');
          return;
        }
        try {
          const raw = sessionStorage.getItem(POST_LOGIN_ROUTE_KEY);
          if (raw) {
            sessionStorage.removeItem(POST_LOGIN_ROUTE_KEY);
            const saved = JSON.parse(raw) as {
              path?: string;
              param?: string;
              searchParams?: Record<string, string>;
            };
            if (saved?.path) {
              navigate(saved.path, saved.param, saved.searchParams);
              return;
            }
          }
        } catch {}
        if (route.path === 'signin' || route.path === 'login') {
          navigate('home');
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
    // Run once on initial boot
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Notify native Android WebView wrapper as soon as the first ready screen (Welcome or authenticated view) is painted
  useEffect(() => {
    const waitingForStoredSession = !currentUser?.uid && appLoading && Boolean(getStoredActiveUid()) && route.path !== 'welcome';
    if (waitingForStoredSession) return;
    try {
      requestAnimationFrame(() => {
        try {
          (window as any).SocialIndiaAndroid?.notifyAppReady?.();
        } catch {}
      });
    } catch {}
  }, [appLoading, currentUser?.uid, route.path]);

  // YouTube-style offline launch: open Downloads directly only when signed in and starting offline on Home
  useEffect(() => {
    const hasSignedInUser = Boolean(currentUser?.uid || getStoredActiveUid());
    if (typeof window !== 'undefined' && !navigator.onLine && route.path === 'home' && hasSignedInUser) {
      try {
        window.history.replaceState(null, '', '/downloads');
        window.dispatchEvent(new Event('socialindia:routechange'));
      } catch {
        navigate('downloads');
      }
    }
    // Only evaluate on initial launch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Warm Watch, Shorts, Chat, and MobileMenu chunks gently during browser idle so initial mobile boot stays fast
  useEffect(() => {
    if (typeof window === 'undefined' || !navigator.onLine) return;
    const conn = (navigator as any).connection;
    if (conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g') {
      return;
    }

    let idleHandle: number | null = null;
    const warmChunks = () => {
      void import('./pages/Watch').catch(() => {});
      void import('./pages/Shorts').catch(() => {});
      void import('./pages/MobileMenu').catch(() => {});
    };

    const timer = window.setTimeout(() => {
      const ric = (window as any).requestIdleCallback as ((cb: () => void, opts?: { timeout: number }) => number) | undefined;
      if (typeof ric === 'function') {
        idleHandle = ric(warmChunks, { timeout: 3000 });
      } else {
        warmChunks();
      }
    }, 3500);

    return () => {
      window.clearTimeout(timer);
      const cic = (window as any).cancelIdleCallback as ((id: number) => void) | undefined;
      if (idleHandle !== null && typeof cic === 'function') {
        cic(idleHandle);
      }
    };
  }, []);

  // Scroll to top on route change, EXCEPT when returning to Home (preserves Home scroll position like YouTube)
  // Cleanup ensures leaving a route stops any lingering audio/video/iframe streams.
  useEffect(() => {
    if (route.path !== 'home') {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
    return () => {
      stopAllMediaPlayback();
    };
  }, [route.path, route.param]);

  // Dynamically sync Canonical link, robots tag, description, OG/Twitter tags, and Title
  useEffect(() => {
    try {
      const isRemovedSample =
        route.path === 'watch' &&
        (route.param === 'sample-short-1' || route.param === 'sample-short-2');

      if (isRemovedSample) {
        const sampleUrl = `${SITE_URL}/watch/${encodeURIComponent(route.param || '')}`;
        applySeoMetadata({
          title: 'Video Removed – SocialIndia',
          description: 'This sample video is no longer available on SocialIndia.',
          canonicalUrl: sampleUrl,
          noIndex: true,
        });
        return;
      }

      const routeMeta = ROUTE_SEO_META[route.path];
      let canonicalUrl = `${SITE_URL}/`;
      if (route.path === 'creator' && route.param) {
        canonicalUrl = `${SITE_URL}/@${encodeURIComponent(route.param)}`;
      } else if ((route.path === 'watch' || route.path === 'shorts') && route.param) {
        const publicSegment = route.path === 'shorts' ? 'clips' : route.path;
        canonicalUrl = `${SITE_URL}/${publicSegment}/${encodeURIComponent(route.param)}`;
      } else if (routeMeta) {
        canonicalUrl = routeMeta.canonicalPath
          ? `${SITE_URL}/${routeMeta.canonicalPath}`
          : `${SITE_URL}/`;
      }

      if (route.path === 'watch' || route.path === 'shorts' || route.path === 'creator') {
        const currentCanonical =
          document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '';
        const hasPrerenderedEntityMeta =
          Boolean(route.param) &&
          currentCanonical === canonicalUrl &&
          Boolean(document.title) &&
          document.title !== DEFAULT_TITLE;
        if (hasPrerenderedEntityMeta) {
          return;
        }
        const fallbackTitle = routeMeta?.title || DEFAULT_TITLE;
        const fallbackDescription = routeMeta?.description || DEFAULT_DESCRIPTION;
        applySeoMetadata({
          title: fallbackTitle,
          description: fallbackDescription,
          canonicalUrl,
          ogType: route.path === 'watch' || (route.path === 'shorts' && route.param) ? 'video.other' : 'website',
          noIndex: route.path === 'creator' && !route.param,
        });
        return;
      }

      applySeoMetadata({
        title: routeMeta?.title || DEFAULT_TITLE,
        description: routeMeta?.description || DEFAULT_DESCRIPTION,
        canonicalUrl,
        noIndex: Boolean(routeMeta?.noIndex),
      });
    } catch {}
  }, [route.path, route.param]);

  // Persist deep-link target when an unauthenticated user hits a gated route so they return after signing in
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (currentUser?.uid || appLoading) return;
    const exemptPaths = new Set([
      'home',
      'welcome',
      'login',
      'signin',
      'signup',
      'register',
      'create-account',
      'forgot-password',
      'reset-password',
      'onboarding',
      'about',
      'privacy',
      'terms',
      'faq',
      'contact',
      'grievance',
      'language',
      'guidelines',
      'help',
      'download-app',
      'get-app',
      'apk',
      'app',
      'delete-account',
      'account-deletion',
      'playstore-kit',
    ]);
    if (!exemptPaths.has(route.path)) {
      try {
        sessionStorage.setItem(
          POST_LOGIN_ROUTE_KEY,
          JSON.stringify({
            path: route.path,
            param: route.param,
            searchParams: route.searchParams,
          })
        );
      } catch {}
    }
  }, [appLoading, currentUser?.uid, route.path, route.param, route.searchParams]);

  // Auth routes (accessible both signed-out and when switching/adding accounts)
  if (
    route.path === 'login' || 
    route.path === 'signin' || 
    route.path === 'signup' || 
    route.path === 'register' || 
    route.path === 'create-account' ||
    route.path === 'forgot-password' ||
    route.path === 'reset-password'
  ) {
    let mode: 'login' | 'register' | 'forgot-password' = 'login';
    if (route.path === 'signup' || route.path === 'register' || route.path === 'create-account') {
      mode = 'register';
    } else if (route.path === 'forgot-password' || route.path === 'reset-password') {
      mode = 'forgot-password';
    }
    return (
      <Suspense fallback={<RouteFallback />}>
        <SignInPage initialMode={mode} />
      </Suspense>
    );
  }

  // Public legal, support, and policy pages (linked from Welcome & SignIn)
  if (route.path === 'about') {
    return <Suspense fallback={<RouteFallback />}><AboutPage /></Suspense>;
  }
  if (route.path === 'privacy') {
    return <Suspense fallback={<RouteFallback />}><PrivacyPolicyPage /></Suspense>;
  }
  if (route.path === 'terms') {
    return <Suspense fallback={<RouteFallback />}><TermsPage /></Suspense>;
  }
  if (route.path === 'faq') {
    return <Suspense fallback={<RouteFallback />}><FAQPage /></Suspense>;
  }
  if (route.path === 'contact') {
    return <Suspense fallback={<RouteFallback />}><ContactUsPage /></Suspense>;
  }
  if (route.path === 'grievance') {
    return <Suspense fallback={<RouteFallback />}><GrievancePage /></Suspense>;
  }
  if (route.path === 'language') {
    return <Suspense fallback={<RouteFallback />}><LanguageSettingsPage /></Suspense>;
  }
  if (route.path === 'guidelines') {
    return <Suspense fallback={<RouteFallback />}><CommunityGuidelinesPage /></Suspense>;
  }
  if (route.path === 'help') {
    return <Suspense fallback={<RouteFallback />}><HelpPage /></Suspense>;
  }
  if (route.path === 'delete-account' || route.path === 'account-deletion') {
    return <Suspense fallback={<RouteFallback />}><DeleteAccountPage /></Suspense>;
  }
  if (route.path === 'playstore-kit') {
    return <Suspense fallback={<RouteFallback />}><PlayStoreKitPage /></Suspense>;
  }
  if (
    route.path === 'download-app' ||
    route.path === 'get-app' ||
    route.path === 'apk' ||
    route.path === 'app'
  ) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <GetAppPage />
      </Suspense>
    );
  }

  const isNativeAndroidApp = isAndroidApkWebView();

  // Hard Auth Gate (Android APK only): Web visitors can explore freely like YouTube without signing in.
  if (!currentUser?.uid && isNativeAndroidApp) {
    if (appLoading && Boolean(getStoredActiveUid()) && route.path !== 'welcome') {
      return (
        <div className="min-h-[100dvh] w-full bg-[#f7faff] dark:bg-[#090d16] flex flex-col items-center justify-center p-6">
          <div className="animate-pulse flex flex-col items-center gap-4">
            <SocialIndiaLogo size="lg" />
          </div>
        </div>
      );
    }
    return (
      <Suspense fallback={<RouteFallback />}>
        <WelcomePage />
      </Suspense>
    );
  }

  // Visiting /welcome goes directly to Home (signed-in users and all web visitors)
  if (route.path === 'welcome') {
    return (
      <ErrorBoundary>
        <AppShell>
          <Home />
        </AppShell>
      </ErrorBoundary>
    );
  }

  // Standalone Admin Panel Workspace with Back to Main Website Header (requires signed-in user)
  if (route.path === 'admin') {
    if (!currentUser?.uid) {
      return (
        <Suspense fallback={<RouteFallback />}>
          <SignInPage initialMode="login" />
        </Suspense>
      );
    }
    return (
      <div className="min-h-screen bg-[#f8fafc] dark:bg-[#0b0d11] text-slate-900 dark:text-slate-100 flex flex-col font-sans">
        {/* Top Standalone Admin Bar */}
        <header className="h-14 bg-white dark:bg-[#111318] border-b border-slate-200 dark:border-slate-800/80 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-50">
          <div className="flex items-center gap-3 min-w-0">
            <SocialIndiaLogo onClick={() => navigate('home')} />
            <span className="text-slate-300 dark:text-slate-700 hidden sm:inline" aria-hidden="true">/</span>
            <div className="hidden sm:flex items-center gap-1.5 text-[13px] font-semibold text-slate-700 dark:text-slate-200">
              <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Admin Console</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden md:inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              Live Firebase Session
            </span>

            <button
              type="button"
              onClick={() => navigate('home')}
              className="h-9 px-3.5 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-xs rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              title="Return to SocialIndia Main Website"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Exit to site</span>
            </button>
          </div>
        </header>

        {/* Full-width standalone Admin Workspace */}
        <main className="flex-1 min-w-0">
          <ErrorBoundary>
            <Suspense fallback={<RouteFallback path={route.path} />}>
              <AdminPanel />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
    );
  }

  if (
    currentUser?.uid &&
    (
      route.path === 'onboarding' ||
      (
        !appLoading &&
        Boolean(currentUserProfile) &&
        needsUserOnboarding(currentUserProfile) &&
        route.path !== 'upload' &&
        route.path !== 'studio' &&
        route.path !== 'shorts' &&
        route.path !== 'clips' &&
        route.path !== 'downloads'
      )
    )
  ) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <OnboardingPage />
      </Suspense>
    );
  }

  // Route selector mapping
  const renderRoute = () => {
    switch (route.path) {
      case 'home':
        return <Home />;
      case 'explore':
        return <CommunityPage />;
      case 'upload':
        return <UploadPage />;
      case 'downloads':
        return <Downloads />;
      case 'admin':
        return <AdminPanel />;
      case 'search':
        return <Search />;
      case 'watch':
        return <Watch />;
      case 'shorts':
      case 'clips':
        return <Shorts />;
      case 'trending':
        return <Trending />;
      case 'subscriptions':
        return <Subscriptions />;
      case 'history':
        return <WatchHistory />;
      case 'saved':
        return <SavedVideos />;
      case 'liked':
      case 'liked-videos':
        return <LikedVideos />;
      case 'playlists':
      case 'playlist':
        return <PlaylistsPage />;
      case 'creator':
      case 'channel':
      case 'user':
      case 'profile':
      case 'c':
        return <CreatorProfile key={`creator_${route.param || 'me'}`} />;
      case 'studio':
        return <CreatorStudio />;
      case 'settings':
        return <Settings />;
      case 'download-app':
      case 'app':
      case 'apk':
      case 'get-app':
        return <Settings initialTab="app_download" />;
      case 'profile-menu':
        return <MobileMenu />;
      case 'chat':
      case 'messages':
        return <ChatPage />;
      case 'notifications':
      case 'notification':
        return <NotificationsPage />;
      case 'community':
      case 'posts':
        return <CommunityPage />;
      case 'help':
        return <HelpPage />;
      case 'feedback':
        return <FeedbackPage />;
      case 'adinfo':
      case 'ad-info':
      case 'advertising':
      case 'gopro':
      case 'pro':
      case 'refund':
      case 'developers':
        return (
          <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-4">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
              This page has been removed
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              The page you requested is no longer available on SocialIndia.
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => navigate('home')}
                className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-200 text-white dark:text-slate-950 text-xs font-semibold cursor-pointer transition-colors"
              >
                Go to Home
              </button>
              <button
                type="button"
                onClick={() => navigate('trending')}
                className="h-9 px-4 rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] text-xs font-medium cursor-pointer transition-colors"
              >
                Explore Trending
              </button>
            </div>
          </div>
        );
      default:
        return <Home />;
    }
  };

  return (
    <ErrorBoundary>
      <AppShell>
        <Suspense fallback={<RouteFallback path={route.path} />}>
          {renderRoute()}
        </Suspense>
      </AppShell>
    </ErrorBoundary>
  );
}

function isAndroidOAuthFlow(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('android_oauth') === '1') return true;
    return sessionStorage.getItem('socialindia_android_oauth') === '1';
  } catch {
    return false;
  }
}

export default function App() {
  if (isAndroidOAuthFlow()) {
    return <AndroidOAuthBridge />;
  }

  return (
    <AppProvider>
      <MainAppContent />
      <AppUpdateModal />
      <ShareModal />
      <ChristmasCelebration />
    </AppProvider>
  );
}
