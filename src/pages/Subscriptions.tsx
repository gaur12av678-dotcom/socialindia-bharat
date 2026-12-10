import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { useRouter } from '../hooks/useRouter';
import { subscriptionService } from '../services/subscriptionService';
import { videoService } from '../services/videoService';
import { playbackProgressService } from '../services/playbackProgressService';
import { Video, Subscription } from '../types';
import { VideoCard } from '../components/VideoCard';
import { UserAvatar } from '../components/UserAvatar';
import { useTranslation } from '../i18n';
import { formatViews, formatTimeAgo, formatDuration } from '../utils/videoUtils';
import {
  Users,
  Compass,
  LayoutGrid,
  List,
  Bell,
  BellRing,
  BellOff,
  ChevronRight,
  Check,
  X,
  Loader2,
  ExternalLink,
  User as UserIcon,
  RotateCcw,
  Search,
  SlidersHorizontal
} from 'lucide-react';

type SubscriptionsFilter = 'all' | 'today' | 'videos' | 'shorts' | 'continue' | 'unwatched';
type ViewMode = 'grid' | 'list';
type BellState = 'all' | 'personalized' | 'none';

interface SubscriptionsProps {
  embedded?: boolean;
  onSwitchToAll?: () => void;
}

const OFFICIAL_SOCIALINDIA_UID = 'RTUVtjrw5sPWaiq10OIMiloF8HQ2';

const isOfficialSocialIndia = (val?: string): boolean => {
  if (!val) return false;
  const clean = val.toLowerCase().trim().replace(/^@/, '');
  return clean === 'socialindia' || clean === OFFICIAL_SOCIALINDIA_UID.toLowerCase();
};

const doesVideoBelongToCreator = (
  video: Video,
  creatorId: string,
  creatorUsername?: string
): boolean => {
  const vId = (video.creatorId || '').toLowerCase().trim();
  const vUser = (video.creatorUsername || '').toLowerCase().trim().replace(/^@/, '');
  const targetId = (creatorId || '').toLowerCase().trim();
  const targetUser = (creatorUsername || '').toLowerCase().trim().replace(/^@/, '');

  if (targetId && (vId === targetId || vUser === targetId)) return true;
  if (targetUser && (vUser === targetUser || vId === targetUser)) return true;

  if (
    (isOfficialSocialIndia(targetId) || isOfficialSocialIndia(targetUser)) &&
    (isOfficialSocialIndia(vId) || isOfficialSocialIndia(vUser))
  ) {
    return true;
  }

  return false;
};

const doesVideoBelongToSubscriptions = (
  video: Video,
  subscriptions: Subscription[]
): boolean => {
  if (!subscriptions || subscriptions.length === 0) return false;
  return subscriptions.some(sub =>
    doesVideoBelongToCreator(video, sub.creatorId, sub.creatorUsername)
  );
};

// Clean, calm skeleton loaders
const FollowingGridSkeleton: React.FC = () => (
  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-5 gap-y-6 animate-pulse">
    {[...Array(8)].map((_, i) => (
      <div key={i} className="space-y-3">
        <div className="relative aspect-video bg-slate-200 dark:bg-zinc-800 rounded-xl overflow-hidden" />
        <div className="flex gap-3 px-0.5">
          <div className="w-9 h-9 rounded-full bg-slate-200 dark:bg-zinc-800 shrink-0" />
          <div className="flex-1 space-y-2 pt-0.5">
            <div className="h-3.5 bg-slate-200 dark:bg-zinc-800 rounded w-11/12" />
            <div className="h-3 bg-slate-200 dark:bg-zinc-800 rounded w-2/3" />
          </div>
        </div>
      </div>
    ))}
  </div>
);

const FollowingListSkeleton: React.FC = () => (
  <div className="space-y-3 animate-pulse">
    {[...Array(4)].map((_, i) => (
      <div
        key={i}
        className="bg-white dark:bg-[#161618] border border-slate-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col sm:flex-row gap-4"
      >
        <div className="w-full sm:w-60 aspect-video bg-slate-200 dark:bg-zinc-800 rounded-lg shrink-0" />
        <div className="flex-1 space-y-2.5 pt-1">
          <div className="h-4 bg-slate-200 dark:bg-zinc-800 rounded w-3/4" />
          <div className="h-3 bg-slate-200 dark:bg-zinc-800 rounded w-1/3" />
          <div className="h-3 bg-slate-200 dark:bg-zinc-800 rounded w-full hidden sm:block" />
        </div>
      </div>
    ))}
  </div>
);

const FollowingCreatorsSkeleton: React.FC = () => (
  <div className="flex items-center gap-3 overflow-x-auto no-scrollbar py-1 animate-pulse">
    {[...Array(7)].map((_, i) => (
      <div key={i} className="flex flex-col items-center gap-1.5 shrink-0 w-16">
        <div className="w-12 h-12 rounded-full bg-slate-200 dark:bg-zinc-800" />
        <div className="w-11 h-2.5 bg-slate-200 dark:bg-zinc-800 rounded" />
      </div>
    ))}
  </div>
);

const persistentSubsByUid = new Map<string, Subscription[]>();
let persistentSubAllVideos: Video[] = [];

export const Subscriptions: React.FC<SubscriptionsProps> = ({ embedded = false, onSwitchToAll }) => {
  const { currentUser, currentUserProfile, addToast, loading: appLoading } = useApp();
  const { navigate } = useRouter();
  const { t, isHindi } = useTranslation();
  const activeUid = currentUser?.uid || currentUserProfile?.uid || '';

  const cachedSubs = useMemo(() => {
    if (!activeUid) return [];
    return persistentSubsByUid.get(activeUid) || subscriptionService.getCachedSubscriptions(activeUid);
  }, [activeUid]);

  const initialAllVideos = useMemo(() => {
    if (persistentSubAllVideos.length > 0) return persistentSubAllVideos;
    return videoService.getCachedVideos();
  }, []);

  const initialCachedVideos = useMemo(() => {
    if (initialAllVideos.length > 0 && cachedSubs.length > 0) {
      return initialAllVideos.filter(v => doesVideoBelongToSubscriptions(v, cachedSubs));
    }
    return [];
  }, [initialAllVideos, cachedSubs]);

  const [followedCreators, setFollowedCreators] = useState<Subscription[]>(() => cachedSubs);
  const [allVideos, setAllVideos] = useState<Video[]>(() => initialAllVideos);
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(() => {
    if (appLoading && !activeUid) return true;
    return cachedSubs.length === 0 && initialCachedVideos.length === 0;
  });

  const [selectedCreatorId, setSelectedCreatorId] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<SubscriptionsFilter>('all');
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    if (typeof window !== 'undefined') {
      return (localStorage.getItem('socialindia_subs_view') as ViewMode) || 'grid';
    }
    return 'grid';
  });

  // Manage Following Modal / Bottom Sheet
  const [showManageModal, setShowManageModal] = useState(false);
  const [manageQuery, setManageQuery] = useState('');
  const [unsubscribingId, setUnsubscribingId] = useState<string | null>(null);

  // Notification preferences per creator
  const [bellPreferences, setBellPreferences] = useState<Record<string, BellState>>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('socialindia_sub_bells');
        return raw ? JSON.parse(raw) : {};
      } catch {}
    }
    return {};
  });
  const [activeBellDropdownId, setActiveBellDropdownId] = useState<string | null>(null);

  const handleToggleViewMode = (mode: ViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem('socialindia_subs_view', mode);
    } catch {}
  };

  const handleSetBell = (creatorId: string, state: BellState) => {
    const updated = { ...bellPreferences, [creatorId]: state };
    setBellPreferences(updated);
    setActiveBellDropdownId(null);
    try {
      localStorage.setItem('socialindia_sub_bells', JSON.stringify(updated));
    } catch {}

    const label =
      state === 'all'
        ? (isHindi ? 'सभी सूचनाएं चालू की गईं' : 'All notifications enabled')
        : state === 'personalized'
          ? (isHindi ? 'निजीकृत सूचनाएं सेट की गईं' : 'Personalized notifications set')
          : (isHindi ? 'सूचनाएं बंद की गईं' : 'Notifications muted');
    addToast(label, 'info');
  };

  const handleSelectCreator = (creatorId: string | null) => {
    if (selectedCreatorId === creatorId) return;
    setSelectedCreatorId(creatorId);
  };

  const handleSelectFilter = (filter: SubscriptionsFilter) => {
    if (activeFilter === filter) return;
    setActiveFilter(filter);
  };

  // Load followed creators + videos in parallel
  useEffect(() => {
    if (!activeUid) {
      if (!appLoading) {
        setIsInitialLoading(false);
      }
      return;
    }

    let isMounted = true;
    const hasExisting = followedCreators.length > 0 || cachedSubs.length > 0;
    if (!hasExisting) {
      setIsInitialLoading(true);
    }

    const loadSubscriptionsFeed = async () => {
      try {
        const [subs, regularVideos, shortVideos] = await Promise.all([
          currentUser?.uid
            ? subscriptionService.getSubscriptions(currentUser.uid)
            : Promise.resolve(subscriptionService.getCachedSubscriptions(activeUid)),
          videoService.getVideos({ isShort: false, limit: 120 }),
          videoService.getVideos({ isShort: true, limit: 40 })
        ]);

        if (!isMounted) return;

        const mergedVideosMap = new Map<string, Video>();
        [...regularVideos, ...shortVideos].forEach(v => {
          if (v && v.videoId) mergedVideosMap.set(v.videoId, v);
        });
        const combinedVideos = Array.from(mergedVideosMap.values());

        persistentSubsByUid.set(activeUid, subs);
        persistentSubAllVideos = combinedVideos;
        setFollowedCreators(subs);
        setAllVideos(combinedVideos);
      } catch (err) {
        console.error('Failed to load following feed:', err);
      } finally {
        if (isMounted) {
          setIsInitialLoading(false);
        }
      }
    };

    loadSubscriptionsFeed();

    const handleSubChanged = () => {
      loadSubscriptionsFeed();
    };
    window.addEventListener('socialindia:subscription_changed', handleSubChanged);

    return () => {
      isMounted = false;
      window.removeEventListener('socialindia:subscription_changed', handleSubChanged);
    };
  }, [activeUid, currentUser?.uid, appLoading]);

  const handleUnsubscribe = async (creatorId: string, creatorName: string) => {
    if (!currentUser) return;
    setUnsubscribingId(creatorId);
    try {
      await subscriptionService.toggleSubscription(currentUser.uid, creatorId, { displayName: creatorName }, false);
      const updated = followedCreators.filter(c => c.creatorId !== creatorId);
      setFollowedCreators(updated);
      persistentSubsByUid.set(activeUid, updated);
      if (selectedCreatorId === creatorId) {
        setSelectedCreatorId(null);
      }
      addToast(isHindi ? `${creatorName} को अनफ़ॉलो किया गया` : `Unfollowed ${creatorName}`, 'info');
    } catch {
      addToast(isHindi ? 'अनफ़ॉलो नहीं हो सका।' : 'Failed to unfollow.', 'error');
    } finally {
      setUnsubscribingId(null);
    }
  };

  // All videos from followed creators
  const followedVideos = useMemo(() => {
    if (followedCreators.length === 0) return [];
    return allVideos.filter(v => doesVideoBelongToSubscriptions(v, followedCreators));
  }, [allVideos, followedCreators]);

  // Real recent activity lookup per creator (last 48h)
  const creatorHasRecentUpload = useMemo(() => {
    const cutoff = Date.now() - 48 * 60 * 60 * 1000;
    const recentCreatorIds = new Set<string>();
    followedVideos.forEach(v => {
      const ts = v.createdAt ? new Date(v.createdAt).getTime() : 0;
      if (ts >= cutoff) {
        if (v.creatorId) recentCreatorIds.add(v.creatorId.toLowerCase());
        if (v.creatorUsername) recentCreatorIds.add(v.creatorUsername.toLowerCase().replace(/^@/, ''));
      }
    });
    return (sub: Subscription) => {
      const id = (sub.creatorId || '').toLowerCase();
      const user = (sub.creatorUsername || '').toLowerCase().replace(/^@/, '');
      return (id && recentCreatorIds.has(id)) || (user && recentCreatorIds.has(user));
    };
  }, [followedVideos]);

  const selectedCreator = useMemo(() => {
    if (!selectedCreatorId) return null;
    return followedCreators.find(
      c =>
        c.creatorId === selectedCreatorId ||
        (c.creatorUsername && c.creatorUsername.toLowerCase() === selectedCreatorId.toLowerCase())
    );
  }, [selectedCreatorId, followedCreators]);

  const scopedVideos = useMemo(() => {
    if (!selectedCreator) return followedVideos;
    return allVideos.filter(v =>
      doesVideoBelongToCreator(v, selectedCreator.creatorId, selectedCreator.creatorUsername)
    );
  }, [selectedCreator, allVideos, followedVideos]);

  const { filteredVideos, hasFilterFallback, fallbackFilterName } = useMemo(() => {
    if (scopedVideos.length === 0) {
      return { filteredVideos: [], hasFilterFallback: false, fallbackFilterName: '' };
    }

    const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
    let result: Video[] = [];

    switch (activeFilter) {
      case 'today':
        result = scopedVideos.filter(v => {
          const vDate = v.createdAt ? new Date(v.createdAt).getTime() : 0;
          return vDate >= oneDayAgo;
        });
        break;
      case 'videos':
        result = scopedVideos.filter(v => !v.isShort && (v.duration || 0) > 60);
        break;
      case 'shorts':
        result = scopedVideos.filter(
          v => v.isShort || (v.duration || 0) <= 60 || (v.title || '').toLowerCase().includes('#shorts')
        );
        break;
      case 'continue':
        result = scopedVideos.filter(v => {
          const pct = playbackProgressService.getProgressPercent(v.videoId, v.duration);
          return pct > 5 && pct < 90;
        });
        break;
      case 'unwatched':
        result = scopedVideos.filter(v => {
          const pct = playbackProgressService.getProgressPercent(v.videoId, v.duration);
          return pct === 0;
        });
        break;
      case 'all':
      default:
        result = scopedVideos;
        break;
    }

    if (result.length === 0 && scopedVideos.length > 0 && activeFilter !== 'all') {
      return {
        filteredVideos: scopedVideos,
        hasFilterFallback: true,
        fallbackFilterName: activeFilter
      };
    }

    return { filteredVideos: result, hasFilterFallback: false, fallbackFilterName: '' };
  }, [scopedVideos, activeFilter]);

  // Chronological Sections
  const chronologicalGroups = useMemo(() => {
    if (selectedCreatorId || activeFilter === 'shorts' || hasFilterFallback) {
      return null;
    }

    const now = Date.now();
    const oneDay = 24 * 60 * 60 * 1000;
    const twoDays = 48 * 60 * 60 * 1000;
    const sevenDays = 7 * oneDay;

    const todayVideos: Video[] = [];
    const yesterdayVideos: Video[] = [];
    const thisWeekVideos: Video[] = [];
    const olderVideos: Video[] = [];

    filteredVideos.forEach(v => {
      const vTime = v.createdAt ? new Date(v.createdAt).getTime() : 0;
      const diff = now - vTime;
      if (diff <= oneDay) todayVideos.push(v);
      else if (diff <= twoDays) yesterdayVideos.push(v);
      else if (diff <= sevenDays) thisWeekVideos.push(v);
      else olderVideos.push(v);
    });

    const groups: { key: string; title: string; videos: Video[] }[] = [];
    if (todayVideos.length > 0) groups.push({ key: 'today', title: isHindi ? 'आज' : 'Today', videos: todayVideos });
    if (yesterdayVideos.length > 0) groups.push({ key: 'yesterday', title: isHindi ? 'कल' : 'Yesterday', videos: yesterdayVideos });
    if (thisWeekVideos.length > 0) groups.push({ key: 'week', title: isHindi ? 'इस सप्ताह' : 'This week', videos: thisWeekVideos });
    if (olderVideos.length > 0) groups.push({ key: 'older', title: isHindi ? 'पहले के' : 'Earlier', videos: olderVideos });

    return groups.length > 0 ? groups : null;
  }, [filteredVideos, selectedCreatorId, activeFilter, hasFilterFallback, isHindi]);

  const filterOptions: { id: SubscriptionsFilter; label: string }[] = useMemo(
    () => [
      { id: 'all', label: isHindi ? 'सभी' : 'All' },
      { id: 'today', label: isHindi ? 'आज' : 'Today' },
      { id: 'videos', label: isHindi ? 'वीडियो' : 'Videos' },
      { id: 'shorts', label: isHindi ? 'क्लिप्स' : 'Clips' },
      { id: 'continue', label: isHindi ? 'जारी रखें' : 'Continue' },
      { id: 'unwatched', label: isHindi ? 'अनदेखे' : 'Unwatched' }
    ],
    [isHindi]
  );

  const filteredManageCreators = useMemo(() => {
    const q = manageQuery.trim().toLowerCase();
    if (!q) return followedCreators;
    return followedCreators.filter(
      c =>
        (c.creatorDisplayName || '').toLowerCase().includes(q) ||
        (c.creatorUsername || '').toLowerCase().includes(q)
    );
  }, [followedCreators, manageQuery]);

  // =========================================================================
  // 1. AUTH HYDRATING SKELETON
  // =========================================================================
  if (appLoading && !activeUid) {
    return (
      <div className="min-h-screen bg-white dark:bg-[#0f0f0f] pb-24">
        <div className="border-b border-slate-200 dark:border-zinc-800/80">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3">
            <FollowingCreatorsSkeleton />
          </div>
        </div>
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-6">
          <FollowingGridSkeleton />
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. NOT SIGNED IN STATE
  // =========================================================================
  if (!activeUid) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-white dark:bg-[#161618] border border-slate-200 dark:border-zinc-800 rounded-2xl p-7 sm:p-9 text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-zinc-800/90 border border-slate-200/80 dark:border-zinc-700/80 flex items-center justify-center text-slate-800 dark:text-slate-100 mx-auto">
            <BellRing className="w-6 h-6 stroke-[1.9]" />
          </div>

          <div className="space-y-1.5">
            <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              {isHindi ? 'अपनी फ़ॉलोइंग फ़ीड देखें' : 'Your Following feed'}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed max-w-xs mx-auto">
              {isHindi
                ? 'अपने पसंदीदा क्रिएटर्स के नए वीडियो और क्लिप्स एक जगह देखने के लिए साइन इन करें।'
                : 'Sign in to see new uploads and clips from the creators you follow.'}
            </p>
          </div>

          <div className="pt-1 flex flex-col sm:flex-row items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate('signin')}
              className="w-full sm:w-auto min-h-[44px] px-6 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-200 text-white dark:text-slate-950 text-sm font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
            >
              <UserIcon className="w-4 h-4" />
              <span>{isHindi ? 'साइन इन करें' : 'Sign in'}</span>
            </button>

            {onSwitchToAll && (
              <button
                type="button"
                onClick={onSwitchToAll}
                className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl border border-slate-200 dark:border-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-800 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
              >
                {isHindi ? 'सभी वीडियो देखें' : 'Browse All'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 3. SIGNED IN WITH 0 FOLLOWED CREATORS
  // =========================================================================
  if (!isInitialLoading && followedCreators.length === 0) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-white dark:bg-[#161618] border border-slate-200 dark:border-zinc-800 rounded-2xl p-7 sm:p-9 text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-zinc-800/90 border border-slate-200/80 dark:border-zinc-700/80 flex items-center justify-center text-slate-700 dark:text-slate-200 mx-auto">
            <Users className="w-6 h-6 stroke-[1.9]" />
          </div>

          <div className="space-y-1.5">
            <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              {isHindi ? 'अभी कोई फ़ॉलोइंग नहीं है' : 'No creators followed yet'}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed max-w-xs mx-auto">
              {isHindi
                ? 'पसंदीदा क्रिएटर्स को फ़ॉलो करें ताकि उनके नए वीडियो और क्लिप्स यहाँ अपने आप जुड़ जाएं।'
                : 'Follow creators you enjoy to build a clean feed of their latest videos and clips.'}
            </p>
          </div>

          <div className="pt-1 flex flex-col sm:flex-row items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate('trending')}
              className="w-full sm:w-auto min-h-[44px] px-6 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-200 text-white dark:text-slate-950 text-sm font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
            >
              <Compass className="w-4 h-4" />
              <span>{isHindi ? 'क्रिएटर्स खोजें' : 'Discover Creators'}</span>
            </button>

            <button
              type="button"
              onClick={() => (onSwitchToAll ? onSwitchToAll() : navigate('home'))}
              className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl border border-slate-200 dark:border-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-800 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
            >
              {isHindi ? 'होम पर जाएं' : 'Back to Home'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Reusable editorial List row renderer
  const renderListVideoRow = (video: Video) => {
    const watchUrl = video.isShort
      ? `/clips/${encodeURIComponent(video.videoId)}`
      : `/watch/${encodeURIComponent(video.videoId)}`;
    const creatorUrl = video.creatorUsername
      ? `/@${encodeURIComponent(video.creatorUsername)}`
      : `/creator/${encodeURIComponent(video.creatorId)}`;

    return (
      <article
        key={video.videoId}
        className="group bg-white dark:bg-[#161618] border border-slate-200/80 dark:border-zinc-800/80 hover:border-slate-300 dark:hover:border-zinc-700 rounded-xl p-3 sm:p-3.5 flex flex-col sm:flex-row gap-3.5 sm:gap-4 transition-colors"
      >
        <a
          href={watchUrl}
          title={video.title}
          onClick={e => {
            if (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey) return;
            e.preventDefault();
            videoService.cacheVideo(video);
            navigate(video.isShort ? 'clips' : 'watch', video.videoId);
          }}
          className="relative w-full sm:w-60 md:w-64 aspect-video bg-slate-950 rounded-lg overflow-hidden shrink-0 cursor-pointer block"
        >
          <img
            src={video.thumbnailUrl}
            alt={video.title}
            draggable={false}
            loading="lazy"
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200 select-none"
          />
          {!video.isLive && (video.duration || 0) > 0 && (
            <span className="absolute bottom-1.5 right-1.5 bg-black/85 text-white text-[11px] font-semibold px-1.5 py-0.5 rounded tabular-nums">
              {formatDuration(video.duration || 0)}
            </span>
          )}
        </a>

        <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5 space-y-2">
          <div className="space-y-1.5">
            <a
              href={watchUrl}
              title={video.title}
              onClick={e => {
                if (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey) return;
                e.preventDefault();
                videoService.cacheVideo(video);
                navigate(video.isShort ? 'clips' : 'watch', video.videoId);
              }}
              className="block text-sm sm:text-base font-semibold text-slate-900 dark:text-white line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors leading-snug cursor-pointer"
            >
              {video.title}
            </a>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <a
                href={creatorUrl}
                onClick={e => {
                  if (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey) return;
                  e.preventDefault();
                  navigate('creator', video.creatorUsername || video.creatorId);
                }}
                className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white cursor-pointer"
              >
                <UserAvatar
                  uid={video.creatorId}
                  fallbackPhotoURL={video.creatorPhotoURL}
                  fallbackDisplayName={video.creatorDisplayName}
                  size="sm"
                  className="w-5 h-5"
                />
                <span className="truncate max-w-[160px]">
                  {video.creatorDisplayName || video.creatorUsername}
                </span>
              </a>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {formatViews(video.viewsCount || 0)} {isHindi ? 'व्यूज' : 'views'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatTimeAgo(video.createdAt)}</span>
            </div>
          </div>

          {video.description && (
            <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed hidden sm:block">
              {video.description}
            </p>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className={`min-h-screen bg-white dark:bg-[#0f0f0f] text-slate-900 dark:text-[#f1f1f1] ${embedded ? 'pb-20' : 'pb-24'}`}>
      {/* ===================================================================== */}
      {/* 1. FOLLOWED CREATORS STRIP (Mobile + Web)                             */}
      {/* ===================================================================== */}
      <section
        aria-label={isHindi ? 'फ़ॉलो किए गए क्रिएटर्स' : 'Followed creators'}
        className={`bg-white/95 dark:bg-[#0f0f0f]/95 backdrop-blur-md border-b border-slate-200/80 dark:border-zinc-800/80 ${
          embedded ? 'relative z-10' : 'sticky top-14 sm:top-16 z-20'
        }`}
      >
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-2.5 sm:py-3 flex items-center gap-2 sm:gap-3">
          {isInitialLoading && followedCreators.length === 0 ? (
            <FollowingCreatorsSkeleton />
          ) : (
            <>
              {/* Scrollable creators rail */}
              <div className="flex-1 min-w-0 flex items-center gap-2.5 sm:gap-3.5 overflow-x-auto no-scrollbar py-0.5">
                {/* "All" Switcher */}
                <button
                  type="button"
                  onClick={() => handleSelectCreator(null)}
                  className="flex flex-col items-center gap-1 shrink-0 min-w-[56px] min-h-[44px] group cursor-pointer focus:outline-none"
                >
                  <div
                    className={`w-12 h-12 rounded-full flex items-center justify-center transition-all border ${
                      selectedCreatorId === null
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 border-slate-900 dark:border-white'
                        : 'bg-slate-100 dark:bg-zinc-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-zinc-800 group-hover:border-slate-300 dark:group-hover:border-zinc-700'
                    }`}
                  >
                    <Users className="w-5 h-5" />
                  </div>
                  <span
                    className={`text-[11px] truncate max-w-[60px] ${
                      selectedCreatorId === null
                        ? 'font-semibold text-slate-900 dark:text-white'
                        : 'font-medium text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {isHindi ? 'सभी' : 'All'}
                  </span>
                </button>

                {/* Individual Creators */}
                {followedCreators.map(sub => {
                  const isSelected =
                    selectedCreatorId === sub.creatorId ||
                    (Boolean(sub.creatorUsername) && selectedCreatorId === sub.creatorUsername);
                  const hasNew = creatorHasRecentUpload(sub);
                  const displayName = sub.creatorDisplayName || sub.creatorUsername || 'Creator';

                  return (
                    <button
                      key={sub.creatorId}
                      type="button"
                      onClick={() => handleSelectCreator(isSelected ? null : sub.creatorId)}
                      onDoubleClick={() => navigate('creator', sub.creatorUsername || sub.creatorId)}
                      title={displayName}
                      className="flex flex-col items-center gap-1 shrink-0 min-w-[56px] min-h-[44px] group cursor-pointer focus:outline-none"
                    >
                      <div
                        className={`relative rounded-full p-[2px] transition-all ${
                          isSelected
                            ? 'ring-2 ring-blue-600 dark:ring-blue-400'
                            : 'ring-1 ring-transparent group-hover:ring-slate-300 dark:group-hover:ring-zinc-700'
                        }`}
                      >
                        <UserAvatar
                          uid={sub.creatorId}
                          fallbackPhotoURL={sub.creatorPhotoURL}
                          fallbackDisplayName={displayName}
                          size="md"
                          className="w-11 h-11 sm:w-12 sm:h-12"
                        />
                        {hasNew && (
                          <span
                            aria-hidden="true"
                            className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-blue-600 dark:bg-blue-400 ring-2 ring-white dark:ring-[#0f0f0f]"
                          />
                        )}
                      </div>
                      <span
                        className={`text-[11px] truncate max-w-[64px] ${
                          isSelected
                            ? 'font-semibold text-blue-600 dark:text-blue-400'
                            : 'font-medium text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {displayName}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Mobile quick Manage button at end of rail */}
              <button
                type="button"
                onClick={() => setShowManageModal(true)}
                aria-label={isHindi ? 'फ़ॉलोइंग प्रबंधित करें' : 'Manage following'}
                className="sm:hidden shrink-0 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{isHindi ? 'प्रबंधित' : 'Manage'}</span>
              </button>
            </>
          )}
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 2. HEADER BAR & SEGMENTED FILTERS                                     */}
      {/* ===================================================================== */}
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 pt-4 sm:pt-6">
        <div className="flex items-center justify-between gap-3 mb-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
                {selectedCreator
                  ? (selectedCreator.creatorDisplayName || selectedCreator.creatorUsername)
                  : t('nav_subscriptions', 'Following')}
              </h1>

              {selectedCreator && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => navigate('creator', selectedCreator.creatorUsername || selectedCreator.creatorId)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    <span>{isHindi ? 'चैनल देखें' : 'View channel'}</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                  <span className="text-slate-300 dark:text-zinc-700" aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => setSelectedCreatorId(null)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{isHindi ? 'सभी दिखाएं' : 'Show all'}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Unboxed metadata summary (zero-pill discipline) */}
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {followedCreators.length} {isHindi ? 'क्रिएटर्स' : followedCreators.length === 1 ? 'creator' : 'creators'}
              <span className="mx-1.5" aria-hidden="true">·</span>
              {scopedVideos.length} {isHindi ? 'वीडियो' : scopedVideos.length === 1 ? 'video' : 'videos'}
            </p>
          </div>

          {/* Desktop Controls: Manage + Grid/List View Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowManageModal(true)}
              className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-slate-200 dark:border-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-900 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{isHindi ? 'प्रबंधित करें' : 'Manage'}</span>
            </button>

            <div className="hidden sm:flex items-center bg-slate-100 dark:bg-zinc-900 border border-slate-200/80 dark:border-zinc-800 p-0.5 rounded-lg">
              <button
                type="button"
                onClick={() => handleToggleViewMode('grid')}
                title={isHindi ? 'ग्रिड व्यू' : 'Grid view'}
                aria-label={isHindi ? 'ग्रिड व्यू' : 'Grid view'}
                className={`h-8 w-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleToggleViewMode('list')}
                title={isHindi ? 'लिस्ट व्यू' : 'List view'}
                aria-label={isHindi ? 'लिस्ट व्यू' : 'List view'}
                className={`h-8 w-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Single-line Horizontal Filter Bar */}
        <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar pb-3 border-b border-slate-200/80 dark:border-zinc-800/80">
          {filterOptions.map(option => {
            const isActive = activeFilter === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => handleSelectFilter(option.id)}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                  isActive
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-950 dark:border-white font-semibold'
                    : 'bg-slate-100/80 dark:bg-zinc-900 text-slate-700 dark:text-slate-300 border-slate-200/80 dark:border-zinc-800 hover:bg-slate-200/70 dark:hover:bg-zinc-800 font-medium'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 3. VIDEO FEED                                                         */}
      {/* ===================================================================== */}
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 pt-5">
        {hasFilterFallback && (
          <div className="mb-5 px-4 py-3 bg-slate-50 dark:bg-[#161618] border border-slate-200 dark:border-zinc-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
            <span className="text-slate-600 dark:text-slate-300">
              {isHindi
                ? 'इस फ़िल्टर के लिए कोई नया वीडियो नहीं मिला। फ़ॉलो किए गए क्रिएटर्स के हालिया वीडियो दिखाए जा रहे हैं।'
                : `No matches for "${fallbackFilterName}". Showing all recent uploads from creators you follow.`}
            </span>
            <button
              type="button"
              onClick={() => handleSelectFilter('all')}
              className="self-start sm:self-auto px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-950 font-semibold cursor-pointer whitespace-nowrap"
            >
              {isHindi ? 'सभी देखें' : 'Reset filter'}
            </button>
          </div>
        )}

        {isInitialLoading && scopedVideos.length === 0 ? (
          viewMode === 'list' ? <FollowingListSkeleton /> : <FollowingGridSkeleton />
        ) : filteredVideos.length === 0 ? (
          <div className="py-16 text-center bg-slate-50/70 dark:bg-[#161618] rounded-2xl border border-slate-200 dark:border-zinc-800 px-6 space-y-3">
            <Users className="w-8 h-8 text-slate-400 mx-auto" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              {isHindi ? 'कोई वीडियो उपलब्ध नहीं है' : 'No videos yet'}
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              {selectedCreator
                ? (isHindi
                    ? `${selectedCreator.creatorDisplayName || selectedCreator.creatorUsername} ने अभी तक कोई वीडियो अपलोड नहीं किया है।`
                    : `${selectedCreator.creatorDisplayName || selectedCreator.creatorUsername} hasn't posted any videos yet.`)
                : (isHindi
                    ? 'आपके द्वारा फ़ॉलो किए गए क्रिएटर्स ने अभी कोई वीडियो प्रकाशित नहीं किया है।'
                    : "Creators you follow haven't published any videos yet.")}
            </p>
            <div className="pt-2 flex flex-wrap justify-center gap-2.5">
              {(selectedCreator || activeFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCreatorId(null);
                    setActiveFilter('all');
                  }}
                  className="min-h-[40px] px-4 text-xs font-semibold rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  {isHindi ? 'फ़िल्टर रीसेट करें' : 'Show all following'}
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate('trending')}
                className="min-h-[40px] px-4 text-xs font-semibold rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-slate-200 cursor-pointer"
              >
                {isHindi ? 'ट्रेंडिंग देखें' : 'Explore Trending'}
              </button>
            </div>
          </div>
        ) : chronologicalGroups ? (
          <div className="space-y-8">
            {chronologicalGroups.map(group => (
              <section key={group.key} className="space-y-4">
                <div className="flex items-baseline justify-between border-b border-slate-200/80 dark:border-zinc-800/80 pb-2">
                  <h2 className="text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-white">
                    {group.title}
                  </h2>
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {group.videos.length} {isHindi ? 'वीडियो' : group.videos.length === 1 ? 'video' : 'videos'}
                  </span>
                </div>

                {viewMode === 'list' ? (
                  <div className="space-y-3">
                    {group.videos.map(renderListVideoRow)}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-5 gap-y-6">
                    {group.videos.map(video => (
                      <VideoCard key={video.videoId} video={video} hideNotInterested />
                    ))}
                  </div>
                )}
              </section>
            ))}
          </div>
        ) : viewMode === 'list' ? (
          <div className="space-y-3">
            {filteredVideos.map(renderListVideoRow)}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-5 gap-y-6">
            {filteredVideos.map(video => (
              <VideoCard key={video.videoId} video={video} hideNotInterested />
            ))}
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* 4. MANAGE FOLLOWING MODAL / MOBILE SHEET                              */}
      {/* ===================================================================== */}
      {showManageModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-xs"
          onClick={() => {
            setShowManageModal(false);
            setActiveBellDropdownId(null);
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-white dark:bg-[#161618] rounded-t-2xl sm:rounded-2xl max-w-lg w-full border border-slate-200 dark:border-zinc-800 shadow-2xl max-h-[85vh] flex flex-col overflow-hidden"
          >
            {/* Mobile Sheet Handle */}
            <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0">
              <span className="w-10 h-1 rounded-full bg-slate-300 dark:bg-zinc-700" />
            </div>

            {/* Header */}
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {isHindi ? 'फ़ॉलोइंग प्रबंधित करें' : 'Manage Following'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {followedCreators.length} {isHindi ? 'क्रिएटर्स' : followedCreators.length === 1 ? 'creator' : 'creators'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowManageModal(false);
                  setActiveBellDropdownId(null);
                }}
                aria-label={isHindi ? 'बंद करें' : 'Close'}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Search filter for long following lists */}
            {followedCreators.length > 5 && (
              <div className="px-5 py-2.5 border-b border-slate-100 dark:border-zinc-800/80 shrink-0">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={manageQuery}
                    onChange={e => setManageQuery(e.target.value)}
                    placeholder={isHindi ? 'क्रिएटर खोजें...' : 'Search followed creators...'}
                    className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-lg bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            )}

            {/* Creators List */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-zinc-800/80 px-5">
              {filteredManageCreators.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  {isHindi ? 'कोई क्रिएटर नहीं मिला।' : 'No matching creators found.'}
                </p>
              ) : (
                filteredManageCreators.map(creator => {
                  const bellState = bellPreferences[creator.creatorId] || 'personalized';
                  const isBellOpen = activeBellDropdownId === creator.creatorId;
                  const displayName = creator.creatorDisplayName || creator.creatorUsername || 'Creator';

                  return (
                    <div
                      key={creator.creatorId}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setShowManageModal(false);
                          navigate('creator', creator.creatorUsername || creator.creatorId);
                        }}
                        className="flex items-center gap-3 min-w-0 text-left cursor-pointer group flex-1"
                      >
                        <UserAvatar
                          uid={creator.creatorId}
                          fallbackPhotoURL={creator.creatorPhotoURL}
                          fallbackDisplayName={displayName}
                          size="md"
                          className="w-10 h-10 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 truncate">
                            {displayName}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            @{creator.creatorUsername || 'creator'}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0 relative">
                        <button
                          type="button"
                          onClick={() => setActiveBellDropdownId(isBellOpen ? null : creator.creatorId)}
                          title={
                            bellState === 'all'
                              ? (isHindi ? 'सभी सूचनाएं' : 'All notifications')
                              : bellState === 'none'
                                ? (isHindi ? 'बंद' : 'Notifications muted')
                                : (isHindi ? 'निजीकृत' : 'Personalized')
                          }
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                        >
                          {bellState === 'all' ? (
                            <BellRing className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                          ) : bellState === 'none' ? (
                            <BellOff className="w-4 h-4 text-slate-400" />
                          ) : (
                            <Bell className="w-4 h-4" />
                          )}
                        </button>

                        {isBellOpen && (
                          <div className="absolute right-24 top-11 w-44 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 rounded-xl shadow-xl p-1 z-50">
                            <button
                              type="button"
                              onClick={() => handleSetBell(creator.creatorId, 'all')}
                              className="w-full px-3 py-2 text-left text-xs font-medium rounded-lg flex items-center justify-between hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-800 dark:text-slate-200 cursor-pointer"
                            >
                              <span className="flex items-center gap-2">
                                <BellRing className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                                {isHindi ? 'सभी सूचनाएं' : 'All'}
                              </span>
                              {bellState === 'all' && <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />}
                            </button>

                            <button
                              type="button"
                              onClick={() => handleSetBell(creator.creatorId, 'personalized')}
                              className="w-full px-3 py-2 text-left text-xs font-medium rounded-lg flex items-center justify-between hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-800 dark:text-slate-200 cursor-pointer"
                            >
                              <span className="flex items-center gap-2">
                                <Bell className="w-3.5 h-3.5" />
                                {isHindi ? 'निजीकृत' : 'Personalized'}
                              </span>
                              {bellState === 'personalized' && <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />}
                            </button>

                            <button
                              type="button"
                              onClick={() => handleSetBell(creator.creatorId, 'none')}
                              className="w-full px-3 py-2 text-left text-xs font-medium rounded-lg flex items-center justify-between hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-800 dark:text-slate-200 cursor-pointer"
                            >
                              <span className="flex items-center gap-2">
                                <BellOff className="w-3.5 h-3.5 text-slate-400" />
                                {isHindi ? 'बंद' : 'Muted'}
                              </span>
                              {bellState === 'none' && <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />}
                            </button>
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={unsubscribingId === creator.creatorId}
                          onClick={() => handleUnsubscribe(creator.creatorId, displayName)}
                          className="min-h-[36px] px-3.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-[#f8fafc] hover:bg-rose-50 hover:border-rose-200 hover:text-rose-600 dark:bg-zinc-900 dark:hover:bg-rose-950/40 dark:hover:border-rose-900 dark:hover:text-rose-400 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer group/btn"
                        >
                          {unsubscribingId === creator.creatorId ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <>
                              <span className="group-hover/btn:hidden">{isHindi ? 'फ़ॉलोइंग' : 'Following'}</span>
                              <span className="hidden group-hover/btn:inline">{isHindi ? 'अनफ़ॉलो' : 'Unfollow'}</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3 border-t border-slate-200 dark:border-zinc-800 flex items-center justify-between shrink-0 bg-slate-50/70 dark:bg-zinc-900/40">
              <button
                type="button"
                onClick={() => {
                  setShowManageModal(false);
                  navigate('trending');
                }}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>{isHindi ? 'नए क्रिएटर्स खोजें' : 'Find more creators'}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowManageModal(false);
                  setActiveBellDropdownId(null);
                }}
                className="min-h-[38px] px-5 bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-200 text-white dark:text-slate-950 text-xs font-semibold rounded-xl cursor-pointer transition-colors"
              >
                {isHindi ? 'पूर्ण' : 'Done'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
