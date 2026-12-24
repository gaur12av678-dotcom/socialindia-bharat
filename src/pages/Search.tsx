import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useRouter } from '../hooks/useRouter';
import { videoService } from '../services/videoService';
import { Video, User } from '../types';
import {
  Search as SearchIcon,
  ArrowLeft,
  Clock,
  History,
  X,
  Check,
  Film,
  Play,
  Users,
  TrendingUp,
  Mic,
} from 'lucide-react';
import { userService } from '../services/userService';
import { subscriptionService } from '../services/subscriptionService';
import {
  formatSubscribers,
  formatViews,
  formatTimeAgo,
  formatDuration,
} from '../utils/videoUtils';
import { isUserVerified } from '../utils/userUtils';
import { useTranslation } from '../i18n';
import { UserAvatar } from '../components/UserAvatar';
import { VoiceSearchModal } from '../components/VoiceSearchModal';
import {
  searchHistoryService,
  SearchHistoryEntry,
  POPULAR_SEARCH_SUGGESTIONS,
} from '../services/searchHistoryService';
import { useApp } from '../context/AppContext';

const ChannelSearchRow: React.FC<{ user: User }> = React.memo(({ user }) => {
  const { navigate } = useRouter();
  const { currentUser, currentUserProfile, addToast } = useApp();
  const { isHindi } = useTranslation();
  const activeUid = currentUser?.uid || currentUserProfile?.uid || '';

  const [isSubbed, setIsSubbed] = useState<boolean>(() =>
    activeUid ? subscriptionService.isSubscribedSync(activeUid, user.uid, user.username) : false
  );
  const [subCount, setSubCount] = useState<number>(user.followersCount || 0);
  const [isTogglingSub, setIsTogglingSub] = useState(false);

  useEffect(() => {
    if (!activeUid) {
      setIsSubbed(false);
      return;
    }
    setIsSubbed(subscriptionService.isSubscribedSync(activeUid, user.uid, user.username));
    if (currentUser?.uid) {
      subscriptionService
        .isSubscribed(currentUser.uid, user.uid, user.username)
        .then(setIsSubbed)
        .catch(() => {});
    }
  }, [activeUid, currentUser?.uid, user.uid, user.username]);

  const handleSubClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentUser) {
      navigate('signin');
      return;
    }
    if (currentUser.uid === user.uid) {
      addToast(
        isHindi ? 'आप अपने स्वयं के चैनल को फ़ॉलो नहीं कर सकते' : 'You cannot follow your own channel',
        'info'
      );
      return;
    }

    setIsTogglingSub(true);
    const willSub = !isSubbed;
    setIsSubbed(willSub);
    setSubCount((prev) => (willSub ? prev + 1 : Math.max(0, prev - 1)));

    try {
      const res = await subscriptionService.toggleSubscription(currentUser.uid, user.uid, user, willSub);
      setIsSubbed(res);
      addToast(
        res
          ? isHindi
            ? `${user.displayName} को फ़ॉलो किया गया!`
            : `Following ${user.displayName}`
          : isHindi
            ? `${user.displayName} को अनफ़ॉलो किया गया`
            : `Unfollowed ${user.displayName}`,
        res ? 'success' : 'info'
      );
    } catch {
      setIsSubbed(!willSub);
      setSubCount((prev) => (willSub ? Math.max(0, prev - 1) : prev + 1));
      addToast(
        isHindi ? 'फ़ॉलो स्थिति अपडेट करने में विफल' : 'Failed to update follow status',
        'error'
      );
    } finally {
      setIsTogglingSub(false);
    }
  };

  return (
    <div
      onClick={() => navigate('creator', user.username)}
      className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-4 px-1 border-b border-slate-200/80 dark:border-white/[0.08] cursor-pointer group"
    >
      <div className="flex items-center gap-4 min-w-0">
        <UserAvatar
          uid={user.uid}
          fallbackPhotoURL={user.photoURL}
          fallbackDisplayName={user.displayName}
          size="xl"
          className="w-16 h-16 sm:w-20 sm:h-20 text-xl shrink-0"
        />

        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <a
              href={`/@${encodeURIComponent(user.username)}`}
              onClick={(e) => {
                e.stopPropagation();
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  navigate('creator', user.username);
                }
              }}
              className="text-base sm:text-lg font-semibold text-slate-900 dark:text-[#f1f1f1] group-hover:text-blue-600 dark:group-hover:text-[#3ea6ff] transition-colors truncate"
            >
              {user.displayName}
            </a>
            {isUserVerified(user) && (
              <span
                className="w-4 h-4 rounded-full bg-slate-600 dark:bg-slate-300 text-white dark:text-[#0f0f0f] inline-flex items-center justify-center shrink-0"
                title={isHindi ? 'सत्यापित चैनल' : 'Verified channel'}
              >
                <Check className="w-2.5 h-2.5 stroke-[3]" />
              </span>
            )}
          </div>

          <p className="text-xs text-slate-500 dark:text-[#aaaaaa] tabular-nums truncate">
            @{user.username} · {formatSubscribers(subCount)} · {user.videosCount || 0}{' '}
            {isHindi ? 'वीडियो' : 'videos'}
          </p>

          {user.bio && (
            <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 max-w-2xl leading-relaxed">
              {user.bio}
            </p>
          )}
        </div>
      </div>

      <div className="shrink-0 sm:pl-4">
        <button
          type="button"
          onClick={handleSubClick}
          disabled={isTogglingSub}
          className={`w-full sm:w-auto min-h-[40px] px-5 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            isSubbed
              ? 'bg-slate-100 dark:bg-white/[0.1] text-slate-900 dark:text-[#f1f1f1] hover:bg-slate-200 dark:hover:bg-white/[0.16]'
              : 'bg-[#0f0f0f] dark:bg-[#f1f1f1] text-white dark:text-[#0f0f0f] hover:opacity-90'
          }`}
        >
          {isSubbed ? (isHindi ? 'फ़ॉलो कर रहे हैं' : 'Following') : isHindi ? 'फ़ॉलो करें' : 'Follow'}
        </button>
      </div>
    </div>
  );
});

const ShortSearchCard: React.FC<{ video: Video }> = React.memo(({ video }) => {
  const { navigate } = useRouter();
  const [thumbFailed, setThumbFailed] = useState(false);

  return (
    <a
      href={`/clips/${encodeURIComponent(video.videoId)}`}
      onClick={(e) => {
        if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
          e.preventDefault();
          navigate('clips', video.videoId);
        }
      }}
      className="group block cursor-pointer"
    >
      <div className="relative aspect-[9/16] w-full rounded-xl overflow-hidden bg-slate-900">
        {video.thumbnailUrl && !thumbFailed ? (
          <img
            src={video.thumbnailUrl}
            alt={video.title}
            referrerPolicy="no-referrer"
            loading="lazy"
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
            onError={() => setThumbFailed(true)}
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-800 to-slate-950 text-slate-400 p-3 text-center">
            <Film className="w-7 h-7 mb-1.5 opacity-80" />
            <span className="text-[11px] font-medium line-clamp-2 text-slate-300">{video.title}</span>
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent flex flex-col justify-end p-2.5">
          <h4 className="text-xs sm:text-[13px] font-semibold text-white line-clamp-2 leading-snug">
            {video.title}
          </h4>
          <p className="text-[11px] text-white/80 tabular-nums mt-0.5">
            {formatViews(video.viewsCount || 0)}
          </p>
        </div>

        <div className="hidden sm:flex absolute inset-0 items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
          <div className="w-10 h-10 rounded-full bg-black/70 text-white flex items-center justify-center">
            <Play className="w-4 h-4 fill-white ml-0.5" />
          </div>
        </div>
      </div>
    </a>
  );
});

const SearchVideoSkeleton: React.FC = () => (
  <div className="flex flex-col sm:flex-row gap-3.5 sm:gap-5 py-3 animate-pulse" aria-hidden="true">
    <div className="w-full sm:w-72 md:w-80 aspect-video shrink-0 rounded-xl bg-slate-200 dark:bg-white/[0.08]" />
    <div className="flex-1 space-y-2.5 py-0.5">
      <div className="h-4 w-4/5 rounded bg-slate-200 dark:bg-white/[0.08]" />
      <div className="h-3 w-2/5 rounded bg-slate-200 dark:bg-white/[0.08]" />
      <div className="flex items-center gap-2 pt-1">
        <div className="w-6 h-6 rounded-full bg-slate-200 dark:bg-white/[0.08]" />
        <div className="h-3 w-28 rounded bg-slate-200 dark:bg-white/[0.08]" />
      </div>
      <div className="h-3 w-full rounded bg-slate-200 dark:bg-white/[0.06]" />
    </div>
  </div>
);

const VideoSearchRow: React.FC<{ video: Video; priority?: boolean }> = React.memo(({
  video,
  priority = false,
}) => {
  const { navigate } = useRouter();
  const { isHindi } = useTranslation();
  const [isVerified, setIsVerified] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);
  const imageRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setThumbFailed(false);
    if (!video.thumbnailUrl) {
      setImageLoaded(true);
      setThumbFailed(true);
      return;
    }
    setImageLoaded(false);
    if (imageRef.current && imageRef.current.complete && imageRef.current.naturalWidth > 0) {
      setImageLoaded(true);
    }
  }, [video.videoId, video.thumbnailUrl]);

  useEffect(() => {
    if (video.creatorId) {
      const profile = userService.getCachedUserProfile(video.creatorId);
      if (profile) setIsVerified(isUserVerified(profile));
    }
  }, [video.creatorId]);

  const cleanTags = (video.tags || [])
    .slice(0, 3)
    .map((tag) => `#${tag.replace(/^#/, '').trim()}`)
    .filter((t) => t.length > 1);

  return (
    <article
      onClick={() => navigate('watch', video.videoId, { resume: '0' })}
      className="flex flex-col sm:flex-row gap-3.5 sm:gap-5 py-2.5 sm:py-3 rounded-xl sm:hover:bg-slate-50/80 sm:dark:hover:bg-white/[0.03] sm:px-2 sm:-mx-2 transition-colors cursor-pointer group"
    >
      {/* 16:9 Thumbnail */}
      <div className="relative w-full sm:w-72 md:w-80 aspect-video shrink-0 rounded-xl overflow-hidden bg-slate-900">
        {!thumbFailed && video.thumbnailUrl ? (
          <>
            <img
              ref={imageRef}
              src={video.thumbnailUrl}
              alt={video.title}
              referrerPolicy="no-referrer"
              loading={priority ? 'eager' : 'lazy'}
              fetchPriority={priority ? 'high' : 'auto'}
              decoding="async"
              className={`w-full h-full object-cover transition-opacity duration-200 ${
                imageLoaded ? 'opacity-100' : 'opacity-0'
              }`}
              onLoad={() => setImageLoaded(true)}
              onError={() => {
                setThumbFailed(true);
                setImageLoaded(true);
              }}
            />
            {!imageLoaded && (
              <div className="absolute inset-0 animate-pulse bg-slate-200 dark:bg-white/[0.08]" />
            )}
          </>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-800 to-slate-950 text-slate-400 p-4 text-center">
            <Film className="w-8 h-8 mb-1.5 opacity-80" />
            <span className="text-xs font-medium line-clamp-1 text-slate-300">{video.title}</span>
          </div>
        )}

        {video.duration > 0 && (
          <span className="absolute bottom-1.5 right-1.5 bg-black/85 text-white text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded">
            {formatDuration(video.duration)}
          </span>
        )}
      </div>

      {/* Video Details (Zero-Pill Metadata Discipline) */}
      <div className="flex-1 min-w-0 space-y-1.5 pt-0.5">
        <a
          href={`/watch/${encodeURIComponent(video.videoId)}`}
          onClick={(e) => {
            e.stopPropagation();
            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
              e.preventDefault();
              navigate('watch', video.videoId, { resume: '0' });
            }
          }}
          className="block text-[15px] sm:text-[17px] font-semibold text-slate-900 dark:text-[#f1f1f1] line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-[#3ea6ff] transition-colors leading-snug"
        >
          {video.title}
        </a>

        <p className="text-xs text-slate-500 dark:text-[#aaaaaa] tabular-nums flex flex-wrap items-center gap-x-1.5">
          <span>{formatViews(video.viewsCount || 0)}</span>
          <span aria-hidden="true">·</span>
          <span>{formatTimeAgo(video.createdAt)}</span>
          {video.isPaid && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-amber-600 dark:text-amber-400">
                {isHindi ? `पेड ₹${video.price || 0}` : `Paid ₹${video.price || 0}`}
              </span>
            </>
          )}
        </p>

        {/* Channel line */}
        <a
          href={
            video.creatorUsername
              ? `/@${encodeURIComponent(video.creatorUsername)}`
              : `/creator/${encodeURIComponent(video.creatorId)}`
          }
          onClick={(e) => {
            e.stopPropagation();
            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
              e.preventDefault();
              navigate('creator', video.creatorUsername || video.creatorId);
            }
          }}
          className="inline-flex items-center gap-2 py-1 hover:opacity-85 transition-opacity w-fit max-w-full"
        >
          <UserAvatar
            uid={video.creatorId}
            fallbackPhotoURL={video.creatorPhotoURL}
            fallbackDisplayName={video.creatorDisplayName}
            size="sm"
            className="w-6 h-6 text-[10px] shrink-0"
          />
          <span className="text-xs font-medium text-slate-600 dark:text-[#aaaaaa] truncate">
            {video.creatorDisplayName}
          </span>
          {isVerified && (
            <span
              className="w-3.5 h-3.5 rounded-full bg-slate-600 dark:bg-slate-300 text-white dark:text-[#0f0f0f] inline-flex items-center justify-center shrink-0"
              title={isHindi ? 'सत्यापित क्रिएटर' : 'Verified creator'}
            >
              <Check className="w-2.5 h-2.5 stroke-[3]" />
            </span>
          )}
        </a>

        {video.description && (
          <p className="text-xs text-slate-500 dark:text-[#aaaaaa] line-clamp-2 leading-relaxed">
            {video.description}
          </p>
        )}

        {(video.category || cleanTags.length > 0) && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate pt-0.5">
            {video.category && <span>{video.category}</span>}
            {video.category && cleanTags.length > 0 && <span aria-hidden="true"> · </span>}
            {cleanTags.length > 0 && (
              <span className="text-blue-600 dark:text-[#3ea6ff]">{cleanTags.join(' ')}</span>
            )}
          </p>
        )}
      </div>
    </article>
  );
});

export const Search: React.FC = () => {
  const { route, navigate } = useRouter();
  const { isHindi } = useTranslation();

  const [searchTerm, setSearchTerm] = useState('');
  const [voiceSearchOpen, setVoiceSearchOpen] = useState(false);
  const [videos, setVideos] = useState<Video[]>([]);
  const [matchingUsers, setMatchingUsers] = useState<User[]>([]);
  const [loadingVideos, setLoadingVideos] = useState(false);
  const [loadingMoreVideos, setLoadingMoreVideos] = useState(false);
  const [hasMoreServerVideos, setHasMoreServerVideos] = useState(false);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [loadingMoreUsers, setLoadingMoreUsers] = useState(false);
  const [hasMoreServerUsers, setHasMoreServerUsers] = useState(false);
  const searchRequestId = useRef(0);
  const loadingMoreVideosRef = useRef(false);
  const loadingMoreUsersRef = useRef(false);
  const [searchFilter, setSearchFilter] = useState<'all' | 'channels' | 'videos' | 'shorts'>('all');
  const [recentSearches, setRecentSearches] = useState<SearchHistoryEntry[]>(() =>
    searchHistoryService.getHistory()
  );

  // YouTube-style paginated display windows (loads more only on scroll or click)
  const VIDEO_PAGE_SIZE = 8;
  const SHORT_TAB_INITIAL = 12;
  const SHORT_PAGE_STEP = 6;
  const CHANNEL_TAB_INITIAL = 8;
  const CHANNEL_PAGE_STEP = 8;

  const [videoWindowLimit, setVideoWindowLimit] = useState(VIDEO_PAGE_SIZE);
  const [shortWindowLimit, setShortWindowLimit] = useState(SHORT_TAB_INITIAL);
  const [channelWindowLimit, setChannelWindowLimit] = useState(CHANNEL_TAB_INITIAL);
  const loadMoreVideosSentinelRef = useRef<HTMLDivElement>(null);
  const loadMoreShortsSentinelRef = useRef<HTMLDivElement>(null);
  const loadMoreChannelsSentinelRef = useRef<HTMLDivElement>(null);
  const preloadedThumbsRef = useRef<Set<string>>(new Set());
  const preloadedCreatorsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const handleUpdate = () => {
      setRecentSearches(searchHistoryService.getHistory());
    };
    window.addEventListener('socialindia:search_history_updated', handleUpdate);
    return () => {
      window.removeEventListener('socialindia:search_history_updated', handleUpdate);
    };
  }, []);

  const regularVideos = useMemo(() => videos.filter((v) => !v.isShort), [videos]);
  const shortsVideos = useMemo(() => videos.filter((v) => v.isShort), [videos]);

  // Background prefetcher: warms upcoming thumbnails & creator verification profiles for visible/next batch only
  const prefetchUpcomingResults = useCallback((items: Video[], fromIdx: number, count: number) => {
    if (typeof window === 'undefined' || items.length === 0) return;
    const slice = items.slice(fromIdx, fromIdx + count);
    slice.forEach((v) => {
      if (v.thumbnailUrl && !preloadedThumbsRef.current.has(v.thumbnailUrl)) {
        preloadedThumbsRef.current.add(v.thumbnailUrl);
        const img = new Image();
        img.referrerPolicy = 'no-referrer';
        img.decoding = 'async';
        img.src = v.thumbnailUrl;
      }
      if (v.creatorId && !preloadedCreatorsRef.current.has(v.creatorId)) {
        preloadedCreatorsRef.current.add(v.creatorId);
        if (!userService.getCachedUserProfile(v.creatorId)) {
          userService.getUserProfile(v.creatorId, false).catch(() => {});
        }
      }
    });
  }, []);

  const activeQuery = route.searchParams?.q || '';

  const executeSearch = async (term: string) => {
    const requestId = ++searchRequestId.current;
    const cleanTerm = term.trim().toLowerCase();

    loadingMoreVideosRef.current = false;
    loadingMoreUsersRef.current = false;
    setLoadingMoreVideos(false);
    setLoadingMoreUsers(false);

    if (!cleanTerm) {
      setVideos([]);
      setMatchingUsers([]);
      setLoadingVideos(false);
      setLoadingUsers(false);
      setHasMoreServerVideos(false);
      setHasMoreServerUsers(false);
      setVideoWindowLimit(VIDEO_PAGE_SIZE);
      setShortWindowLimit(SHORT_TAB_INITIAL);
      setChannelWindowLimit(CHANNEL_TAB_INITIAL);
      return;
    }

    // Reset pagination windows for fast first batch
    setVideoWindowLimit(VIDEO_PAGE_SIZE);
    setShortWindowLimit(SHORT_TAB_INITIAL);
    setChannelWindowLimit(CHANNEL_TAB_INITIAL);

    // 0ms instant render from cache
    const cachedMatches = videoService.searchCachedVideos(cleanTerm);
    const cachedUsers = userService.searchCachedUsers(cleanTerm);
    setVideos(cachedMatches);
    setMatchingUsers(cachedUsers);
    if (cachedMatches.length > 0) {
      prefetchUpcomingResults(cachedMatches, 0, 6);
    }

    setLoadingVideos(true);
    setLoadingUsers(true);
    setHasMoreServerVideos(videoService.hasMoreSearchCatalog());
    setHasMoreServerUsers(userService.hasMoreUsersSearch());

    // Fire fast indexed channel search & cursor-paginated video search independently
    userService
      .searchUsersProgressive(term, (results, isFinal, hasMore) => {
        if (requestId !== searchRequestId.current) return;
        setMatchingUsers(results);
        if (typeof hasMore === 'boolean') setHasMoreServerUsers(hasMore);
        if (isFinal) setLoadingUsers(false);
      })
      .catch((err) => console.error('Channel search failed:', err))
      .finally(() => {
        if (requestId === searchRequestId.current) setLoadingUsers(false);
      });

    videoService
      .searchVideosProgressive(term, (partialResults, isFinal, hasMore) => {
        if (requestId !== searchRequestId.current) return;
        setVideos((prev) => {
          // Keep already-displayed initial cached matches stable when server adds new docs
          if (prev.length === 0) return partialResults;
          const seen = new Set(prev.map((v) => v.videoId));
          const merged = [...prev];
          let addedAny = false;
          partialResults.forEach((v) => {
            if (v?.videoId && !seen.has(v.videoId)) {
              seen.add(v.videoId);
              merged.push(v);
              addedAny = true;
            }
          });
          // If prev was only tiny cache (< 4 items), allow relevance re-rank for better first screen
          if (prev.length < 4 && partialResults.length > prev.length) {
            return partialResults;
          }
          return addedAny ? merged : prev;
        });
        if (partialResults.length > 0) {
          prefetchUpcomingResults(partialResults, 0, 6);
        }
        if (typeof hasMore === 'boolean') setHasMoreServerVideos(hasMore);
        if (isFinal) {
          setLoadingVideos(false);
        }
      })
      .catch((err) => console.error('Video search failed:', err))
      .finally(() => {
        if (requestId === searchRequestId.current) setLoadingVideos(false);
      });

    searchHistoryService.addQuery(term.trim());
  };

  // Load next batch of videos on scroll / click (true YouTube pagination)
  const handleLoadMoreVideos = useCallback(async () => {
    if (!activeQuery.trim() || loadingMoreVideosRef.current || loadingVideos) return;

    const currentBuffered = regularVideos.length;
    const nextLimit = videoWindowLimit + VIDEO_PAGE_SIZE;

    // 1. Reveal next buffered batch immediately if already available
    if (videoWindowLimit < currentBuffered) {
      setVideoWindowLimit(nextLimit);
      prefetchUpcomingResults(regularVideos, videoWindowLimit, VIDEO_PAGE_SIZE);
    }

    // 2. If running low on buffered items and Firestore still has more pages, fetch ONE batch
    if (nextLimit >= currentBuffered - 2 && hasMoreServerVideos) {
      const requestId = searchRequestId.current;
      loadingMoreVideosRef.current = true;
      setLoadingMoreVideos(true);
      try {
        const existingIds = new Set(videos.map((v) => v.videoId));
        const res = await videoService.searchVideosPage(activeQuery, {
          pageSize: 24,
          targetNewMatches: 6,
          maxScanPages: 2,
          existingIds,
        });
        if (requestId !== searchRequestId.current) return;
        setHasMoreServerVideos(res.hasMoreServer);
        if (res.newMatches.length > 0) {
          setVideos((prev) => {
            const seen = new Set(prev.map((v) => v.videoId));
            const appended = res.newMatches.filter((v) => v?.videoId && !seen.has(v.videoId));
            return appended.length > 0 ? [...prev, ...appended] : prev;
          });
          setVideoWindowLimit(nextLimit);
          prefetchUpcomingResults(res.newMatches, 0, 6);
        }
      } catch (err) {
        console.error('Load more search videos failed:', err);
      } finally {
        if (requestId === searchRequestId.current) {
          loadingMoreVideosRef.current = false;
          setLoadingMoreVideos(false);
        }
      }
    }
  }, [
    activeQuery,
    loadingVideos,
    regularVideos,
    videoWindowLimit,
    hasMoreServerVideos,
    videos,
    prefetchUpcomingResults,
  ]);

  // Load next batch of Clips on Clips tab scroll / click
  const handleLoadMoreShorts = useCallback(async () => {
    if (!activeQuery.trim() || loadingMoreVideosRef.current || loadingVideos) return;

    const currentBuffered = shortsVideos.length;
    const nextLimit = shortWindowLimit + SHORT_PAGE_STEP;

    if (shortWindowLimit < currentBuffered) {
      setShortWindowLimit(nextLimit);
      prefetchUpcomingResults(shortsVideos, shortWindowLimit, SHORT_PAGE_STEP);
    }

    if (nextLimit >= currentBuffered - 2 && hasMoreServerVideos) {
      const requestId = searchRequestId.current;
      loadingMoreVideosRef.current = true;
      setLoadingMoreVideos(true);
      try {
        const existingIds = new Set(videos.map((v) => v.videoId));
        const res = await videoService.searchVideosPage(activeQuery, {
          pageSize: 24,
          targetNewMatches: 6,
          maxScanPages: 2,
          existingIds,
        });
        if (requestId !== searchRequestId.current) return;
        setHasMoreServerVideos(res.hasMoreServer);
        if (res.newMatches.length > 0) {
          setVideos((prev) => {
            const seen = new Set(prev.map((v) => v.videoId));
            const appended = res.newMatches.filter((v) => v?.videoId && !seen.has(v.videoId));
            return appended.length > 0 ? [...prev, ...appended] : prev;
          });
          setShortWindowLimit(nextLimit);
        }
      } catch (err) {
        console.error('Load more search clips failed:', err);
      } finally {
        if (requestId === searchRequestId.current) {
          loadingMoreVideosRef.current = false;
          setLoadingMoreVideos(false);
        }
      }
    }
  }, [
    activeQuery,
    loadingVideos,
    shortsVideos,
    shortWindowLimit,
    hasMoreServerVideos,
    videos,
    prefetchUpcomingResults,
  ]);

  // Load next batch of Channels on Channels tab scroll / click
  const handleLoadMoreChannels = useCallback(async () => {
    if (!activeQuery.trim() || loadingMoreUsersRef.current || loadingUsers) return;

    const nextLimit = channelWindowLimit + CHANNEL_PAGE_STEP;
    if (channelWindowLimit < matchingUsers.length) {
      setChannelWindowLimit(nextLimit);
    }

    if (nextLimit >= matchingUsers.length && hasMoreServerUsers) {
      const requestId = searchRequestId.current;
      loadingMoreUsersRef.current = true;
      setLoadingMoreUsers(true);
      try {
        const res = await userService.loadMoreUsersForSearch(activeQuery);
        if (requestId !== searchRequestId.current) return;
        setHasMoreServerUsers(res.hasMoreServer);
        if (res.users.length > 0) {
          setMatchingUsers((prev) => {
            const seen = new Set(prev.map((u) => u.uid));
            const appended = res.users.filter((u) => u?.uid && !seen.has(u.uid));
            return appended.length > 0 ? [...prev, ...appended] : prev;
          });
          setChannelWindowLimit(nextLimit);
        }
      } catch (err) {
        console.error('Load more channels failed:', err);
      } finally {
        if (requestId === searchRequestId.current) {
          loadingMoreUsersRef.current = false;
          setLoadingMoreUsers(false);
        }
      }
    }
  }, [activeQuery, loadingUsers, channelWindowLimit, matchingUsers.length, hasMoreServerUsers]);

  useEffect(() => {
    const q = route.searchParams?.q || '';
    setSearchTerm(q);
    setSearchFilter('all');
    void executeSearch(q);
  }, [route.searchParams?.q]);

  // IntersectionObserver sentinels — ONLY loads next batch when user actually scrolls near the bottom
  useEffect(() => {
    const el = loadMoreVideosSentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    if (searchFilter !== 'all' && searchFilter !== 'videos') return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          void handleLoadMoreVideos();
        }
      },
      { rootMargin: '350px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [handleLoadMoreVideos, searchFilter, regularVideos.length, videoWindowLimit, hasMoreServerVideos]);

  useEffect(() => {
    const el = loadMoreShortsSentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    if (searchFilter !== 'shorts') return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          void handleLoadMoreShorts();
        }
      },
      { rootMargin: '350px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [handleLoadMoreShorts, searchFilter, shortsVideos.length, shortWindowLimit, hasMoreServerVideos]);

  useEffect(() => {
    const el = loadMoreChannelsSentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    if (searchFilter !== 'channels') return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          void handleLoadMoreChannels();
        }
      },
      { rootMargin: '350px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [handleLoadMoreChannels, searchFilter, matchingUsers.length, channelWindowLimit, hasMoreServerUsers]);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchTerm.trim()) {
      searchHistoryService.addQuery(searchTerm.trim());
      navigate('search', undefined, { q: searchTerm.trim() });
    }
  };

  const handleRecentClick = (term: string) => {
    setSearchTerm(term);
    searchHistoryService.addQuery(term);
    navigate('search', undefined, { q: term });
  };

  const handleRemoveItem = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    searchHistoryService.removeQuery(id);
  };

  const handleClearAll = () => {
    searchHistoryService.clearHistory();
  };

  const visibleChannels = useMemo(
    () =>
      searchFilter === 'all'
        ? matchingUsers.slice(0, 2)
        : matchingUsers.slice(0, channelWindowLimit),
    [matchingUsers, searchFilter, channelWindowLimit]
  );
  const visibleShorts = useMemo(
    () =>
      searchFilter === 'all'
        ? shortsVideos.slice(0, 6)
        : shortsVideos.slice(0, shortWindowLimit),
    [shortsVideos, searchFilter, shortWindowLimit]
  );
  const visibleRegularVideos = useMemo(
    () => regularVideos.slice(0, videoWindowLimit),
    [regularVideos, videoWindowLimit]
  );

  const canLoadMoreVideos =
    visibleRegularVideos.length < regularVideos.length || hasMoreServerVideos;
  const canLoadMoreShorts =
    searchFilter === 'shorts' &&
    (visibleShorts.length < shortsVideos.length || hasMoreServerVideos);
  const canLoadMoreChannels =
    searchFilter === 'channels' &&
    (visibleChannels.length < matchingUsers.length || hasMoreServerUsers);
  const isFetching = loadingUsers || loadingVideos;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-2 sm:py-6 space-y-4 sm:space-y-6">
      {/* Mobile Native Top Search Bar */}
      <div className="flex items-center gap-1.5 md:hidden -mx-2">
        <button
          type="button"
          onClick={() => navigate('home')}
          aria-label={isHindi ? 'वापस जाएं' : 'Back to Home'}
          className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center active:bg-slate-100 dark:active:bg-white/10 text-slate-900 dark:text-white cursor-pointer transition-colors shrink-0"
        >
          <ArrowLeft className="w-5 h-5 stroke-[2.2]" />
        </button>

        <form onSubmit={handleFormSubmit} className="flex-1 min-w-0 h-10 px-3.5 rounded-full bg-[#f2f2f2] dark:bg-[#222222] flex items-center gap-2">
          <input
            type="search"
            enterKeyHint="search"
            required
            placeholder={isHindi ? 'SocialIndia पर खोजें' : 'Search SocialIndia'}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full min-w-0 bg-transparent text-[15px] text-slate-900 dark:text-[#f1f1f1] placeholder:text-slate-500 dark:placeholder:text-[#888888] focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {searchTerm && (
            <>
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label={isHindi ? 'खोज साफ़ करें' : 'Clear search input'}
                className="min-w-[32px] min-h-[32px] flex items-center justify-center text-slate-500 dark:text-[#aaaaaa] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
              <button
                type="submit"
                aria-label={isHindi ? 'खोजें' : 'Search'}
                className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-full text-slate-900 dark:text-white cursor-pointer shrink-0"
              >
                <SearchIcon className="w-4 h-4 stroke-[2.2]" />
              </button>
            </>
          )}
        </form>

        <button
          type="button"
          onClick={() => setVoiceSearchOpen(true)}
          aria-label={isHindi ? 'बोलकर खोजें' : 'Voice search'}
          className="min-w-[40px] min-h-[40px] rounded-full bg-[#f2f2f2] dark:bg-[#222222] text-slate-900 dark:text-white active:scale-95 flex items-center justify-center cursor-pointer shrink-0 transition-transform"
        >
          <Mic className="w-[18px] h-[18px] stroke-[2.1]" />
        </button>
      </div>

      {/* Empty Query View: Native Flat Recent Searches on Mobile, Structured on Desktop */}
      {!activeQuery && (
        <div className="space-y-6 sm:space-y-8 max-w-2xl -mx-4 sm:mx-0">
          {recentSearches.length > 0 && (
            <section className="space-y-1 sm:space-y-3">
              <div className="flex items-center justify-between px-4 sm:px-0 sm:border-b sm:border-slate-200/80 sm:dark:border-white/[0.08] sm:pb-2">
                <h2 className="text-[11px] sm:text-sm font-semibold uppercase sm:normal-case tracking-[0.06em] sm:tracking-normal text-slate-500 dark:text-[#aaaaaa] sm:text-slate-900 sm:dark:text-[#f1f1f1]">
                  {isHindi ? 'हाल की खोजें' : 'Recent searches'}
                </h2>
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="text-xs font-medium text-red-600 dark:text-[#ff4e45] sm:text-blue-600 sm:dark:text-[#3ea6ff] hover:underline cursor-pointer py-1"
                >
                  {isHindi ? 'इतिहास साफ़ करें' : 'Clear history'}
                </button>
              </div>

              <div className="sm:divide-y sm:divide-slate-100 sm:dark:divide-white/[0.06]">
                {recentSearches.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => handleRecentClick(item.query)}
                    className="flex items-center justify-between gap-3 min-h-[48px] px-4 sm:px-1 py-2 active:bg-slate-100 dark:active:bg-white/[0.06] sm:hover:bg-slate-50 sm:dark:hover:bg-white/[0.03] sm:rounded-lg cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <History className="w-[18px] h-[18px] sm:hidden text-slate-500 dark:text-[#aaaaaa] shrink-0" />
                      <Clock className="hidden sm:block w-4 h-4 text-slate-400 shrink-0" />
                      <span className="text-[15px] sm:text-sm text-slate-900 dark:text-[#f1f1f1] sm:text-slate-800 sm:dark:text-slate-200 truncate">
                        {item.query}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleRemoveItem(item.id, e)}
                      aria-label={isHindi ? 'खोज हटाएं' : 'Remove search'}
                      className="min-w-[40px] min-h-[40px] sm:min-w-[36px] sm:min-h-[36px] -mr-2 sm:mr-0 rounded-full flex items-center justify-center text-slate-500 dark:text-[#aaaaaa] sm:text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer shrink-0"
                    >
                      <X className="w-[18px] h-[18px] sm:w-4 sm:h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-3 px-4 sm:px-0">
            <div className="flex items-center gap-2 sm:border-b sm:border-slate-200/80 sm:dark:border-white/[0.08] sm:pb-2">
              <TrendingUp className="hidden sm:block w-4 h-4 text-slate-500 dark:text-slate-400" />
              <h2 className="text-[11px] sm:text-sm font-semibold uppercase sm:normal-case tracking-[0.06em] sm:tracking-normal text-slate-500 dark:text-[#aaaaaa] sm:text-slate-900 sm:dark:text-[#f1f1f1]">
                {isHindi ? 'लोकप्रिय खोज सुझाव' : 'Popular searches'}
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {POPULAR_SEARCH_SUGGESTIONS.map((sug, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => handleRecentClick(sug)}
                  className="min-h-[36px] px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.12] text-slate-800 dark:text-slate-200 rounded-full sm:rounded-lg text-xs font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0"
                >
                  {sug}
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Search Results */}
      {activeQuery && (
        <div className="space-y-5">
          {/* Segmented Filter Bar + Unboxed Result Summary */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-white/[0.08]">
            <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-0.5 sm:pb-0">
              <button
                type="button"
                onClick={() => setSearchFilter('all')}
                className={`h-9 px-3.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  searchFilter === 'all'
                    ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f]'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/[0.08] dark:text-slate-200 dark:hover:bg-white/[0.14]'
                }`}
              >
                {isHindi ? 'सभी' : 'All'}
              </button>

              <button
                type="button"
                onClick={() => setSearchFilter('channels')}
                className={`h-9 px-3.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                  searchFilter === 'channels'
                    ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f]'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/[0.08] dark:text-slate-200 dark:hover:bg-white/[0.14]'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span className="tabular-nums">
                  {isHindi ? `चैनल (${matchingUsers.length})` : `Channels (${matchingUsers.length})`}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSearchFilter('videos')}
                className={`h-9 px-3.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                  searchFilter === 'videos'
                    ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f]'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/[0.08] dark:text-slate-200 dark:hover:bg-white/[0.14]'
                }`}
              >
                <Film className="w-3.5 h-3.5" />
                <span className="tabular-nums">
                  {isHindi ? `वीडियो (${regularVideos.length})` : `Videos (${regularVideos.length})`}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSearchFilter('shorts')}
                className={`h-9 px-3.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                  searchFilter === 'shorts'
                    ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f]'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/[0.08] dark:text-slate-200 dark:hover:bg-white/[0.14]'
                }`}
              >
                <Play className="w-3.5 h-3.5" />
                <span className="tabular-nums">
                  {isHindi ? `क्लिप्स (${shortsVideos.length})` : `Clips (${shortsVideos.length})`}
                </span>
              </button>
            </div>

            {!isFetching && (
              <p className="text-xs text-slate-500 dark:text-[#aaaaaa] tabular-nums whitespace-nowrap shrink-0">
                {matchingUsers.length}{hasMoreServerUsers ? '+' : ''} {isHindi ? 'चैनल' : 'channels'} · {videos.length}{hasMoreServerVideos ? '+' : ''}{' '}
                {isHindi ? 'वीडियो' : 'videos'}
              </p>
            )}
          </div>

          <div className="space-y-7">
            {/* 1. Matching Channels */}
            {(searchFilter === 'all' || searchFilter === 'channels') && matchingUsers.length > 0 && (
              <section className="space-y-2">
                {searchFilter === 'channels' && (
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-[#f1f1f1]">
                    {isHindi ? 'मिलते-जुलते चैनल' : 'Channels'}
                  </h2>
                )}

                <div>
                  {visibleChannels.map((user) => (
                    <ChannelSearchRow key={user.uid} user={user} />
                  ))}
                </div>

                {searchFilter === 'all' && matchingUsers.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setSearchFilter('channels')}
                    className="pt-1 text-xs font-medium text-blue-600 dark:text-[#3ea6ff] hover:underline cursor-pointer"
                  >
                    {isHindi
                      ? `सभी ${matchingUsers.length} चैनल देखें`
                      : `View all ${matchingUsers.length} channels`}
                  </button>
                )}

                {canLoadMoreChannels && (
                  <div ref={loadMoreChannelsSentinelRef} className="pt-2 flex justify-center">
                    <button
                      type="button"
                      onClick={() => void handleLoadMoreChannels()}
                      disabled={loadingMoreUsers}
                      className="h-9 px-5 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-xs font-medium text-slate-800 dark:text-[#f1f1f1] transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {loadingMoreUsers
                        ? (isHindi ? 'और चैनल लोड हो रहे हैं...' : 'Loading more channels...')
                        : (isHindi ? 'और चैनल दिखाएँ' : 'Show more channels')}
                    </button>
                  </div>
                )}
              </section>
            )}

            {/* 2. Clips Shelf */}
            {(searchFilter === 'all' || searchFilter === 'shorts') &&
              (shortsVideos.length > 0 || (loadingVideos && videos.length === 0)) && (
                <section className="space-y-3 pb-2 border-b border-slate-200/80 dark:border-white/[0.08]">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-[#f1f1f1]">
                      {isHindi ? 'क्लिप्स' : 'Clips'}
                    </h2>
                    {searchFilter === 'all' && shortsVideos.length > 6 && (
                      <button
                        type="button"
                        onClick={() => setSearchFilter('shorts')}
                        className="text-xs font-medium text-blue-600 dark:text-[#3ea6ff] hover:underline cursor-pointer"
                      >
                        {isHindi
                          ? `सभी देखें (${shortsVideos.length})`
                          : `View all (${shortsVideos.length})`}
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                    {visibleShorts.map((short) => (
                      <ShortSearchCard key={short.videoId} video={short} />
                    ))}
                    {(loadingVideos && shortsVideos.length === 0) &&
                      Array.from({ length: 4 }).map((_, idx) => (
                        <div key={`short-skeleton-${idx}`} className="animate-pulse">
                          <div className="aspect-[9/16] rounded-xl bg-slate-200 dark:bg-white/[0.08]" />
                          <div className="mt-2 space-y-1.5">
                            <div className="h-3 rounded bg-slate-200 dark:bg-white/[0.08] w-[85%]" />
                            <div className="h-2.5 rounded bg-slate-200 dark:bg-white/[0.06] w-[50%]" />
                          </div>
                        </div>
                      ))}
                  </div>
                  {canLoadMoreShorts && (
                    <div ref={loadMoreShortsSentinelRef} className="pt-2 flex justify-center">
                      <button
                        type="button"
                        onClick={() => void handleLoadMoreShorts()}
                        disabled={loadingMoreVideos}
                        className="h-9 px-5 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-xs font-medium text-slate-800 dark:text-[#f1f1f1] transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {loadingMoreVideos
                          ? (isHindi ? 'और क्लिप्स लोड हो रहे हैं...' : 'Loading more clips...')
                          : (isHindi ? 'और क्लिप्स दिखाएँ' : 'Show more clips')}
                      </button>
                    </div>
                  )}
                </section>
              )}

            {/* 3. Long-Form Video Results */}
            {(searchFilter === 'all' || searchFilter === 'videos') && (
              <section className="space-y-2">
                {regularVideos.length > 0 ? (
                  <div className="divide-y divide-slate-100 dark:divide-white/[0.06] sm:divide-y-0">
                    {visibleRegularVideos.map((video, idx) => (
                      <VideoSearchRow key={video.videoId} video={video} priority={idx < 2} />
                    ))}

                    {canLoadMoreVideos && (
                      <div ref={loadMoreVideosSentinelRef} className="pt-2">
                        {loadingMoreVideos ? (
                          <SearchVideoSkeleton />
                        ) : (
                          <div className="flex justify-center py-2">
                            <button
                              type="button"
                              onClick={() => void handleLoadMoreVideos()}
                              className="h-9 px-6 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-xs font-medium text-slate-800 dark:text-[#f1f1f1] transition-colors cursor-pointer"
                            >
                              {isHindi ? 'और वीडियो लोड करें' : 'Load more results'}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  searchFilter === 'videos' &&
                  !loadingVideos && (
                    <div className="py-12 text-center space-y-2">
                      <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                        {isHindi
                          ? 'इस खोज के लिए कोई वीडियो नहीं मिला'
                          : 'No videos matched this search'}
                      </p>
                      <button
                        type="button"
                        onClick={() => setSearchFilter('all')}
                        className="text-xs font-medium text-blue-600 dark:text-[#3ea6ff] hover:underline cursor-pointer"
                      >
                        {isHindi ? 'सभी परिणाम देखें' : 'Show all results'}
                      </button>
                    </div>
                  )
                )}

                {loadingVideos && regularVideos.length === 0 && (
                  <div
                    className="space-y-2"
                    aria-label={isHindi ? 'वीडियो परिणाम लोड हो रहे हैं' : 'Loading video results'}
                  >
                    {Array.from({ length: 3 }).map((_, idx) => (
                      <SearchVideoSkeleton key={idx} />
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Empty State when nothing matched across selected filter */}
            {!loadingUsers &&
              !loadingVideos &&
              ((searchFilter === 'all' && matchingUsers.length === 0 && videos.length === 0) ||
                (searchFilter === 'channels' && matchingUsers.length === 0) ||
                (searchFilter === 'shorts' && shortsVideos.length === 0)) && (
                <div className="py-16 text-center space-y-2.5">
                  <SearchIcon className="w-10 h-10 text-slate-400 mx-auto stroke-[1.5]" />
                  <h3 className="text-base font-semibold text-slate-900 dark:text-[#f1f1f1]">
                    {isHindi ? 'कोई परिणाम नहीं मिला' : 'No results found'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-[#aaaaaa] max-w-md mx-auto leading-relaxed">
                    {isHindi
                      ? 'कृपया अलग कीवर्ड आज़माएँ या अपनी वर्तनी जांचें।'
                      : 'Try different keywords or check your spelling.'}
                  </p>
                  {searchFilter !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setSearchFilter('all')}
                      className="mt-1 px-4 py-2 rounded-full bg-slate-100 dark:bg-white/[0.08] text-xs font-medium text-slate-800 dark:text-[#f1f1f1] cursor-pointer"
                    >
                      {isHindi ? 'सभी फ़िल्टर साफ़ करें' : 'Show all result types'}
                    </button>
                  )}
                </div>
              )}
          </div>
        </div>
      )}
      <VoiceSearchModal
        isOpen={voiceSearchOpen}
        onClose={() => setVoiceSearchOpen(false)}
        onTranscript={(transcript) => handleRecentClick(transcript)}
      />
    </div>
  );
};
