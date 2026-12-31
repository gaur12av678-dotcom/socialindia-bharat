import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import type { QueryDocumentSnapshot, DocumentData } from 'firebase/firestore';
import { useRouter, buildRoutePath } from '../hooks/useRouter';
import { useApp } from '../context/AppContext';
import { videoService } from '../services/videoService';
import { userService } from '../services/userService';
import { commentService } from '../services/commentService';
import { likeService } from '../services/likeService';
import { subscriptionService } from '../services/subscriptionService';
import { savedVideoService } from '../services/savedVideoService';
import { historyService } from '../services/historyService';
import { notificationService } from '../services/notificationService';
import { reportService } from '../services/reportService';
import { downloadService, createPlayableVideoBlobUrl } from '../services/downloadService';
import { paidVideoService } from '../services/paidVideoService';
import { adService } from '../services/adService';
import { adminService } from '../services/adminService';
import { playlistService } from '../services/playlistService';
import { recommendationService, NOT_INTERESTED_EVENT, WATCHED_COOLDOWN_EVENT } from '../services/recommendationService';
import { openShareModal } from '../components/ShareModal';
import { playbackProgressService } from '../services/playbackProgressService';
import { monetizationService } from '../services/monetizationService';
import { dailyMissionService } from '../services/dailyMissionService';
import { Video, Comment, User, AdCampaign, Playlist, VideoAdsConfig } from '../types';
import { SponsoredAdCard } from '../components/ads/SponsoredAdCard';
import { AdSenseSlot } from '../components/ads/AdSenseSlot';
import { FollowSnowman } from '../components/ChristmasCelebration';
import { PUBLIC_ADS_DISABLED } from '../config/adsConfig';
import { CustomVideoPlayer } from '../components/CustomVideoPlayer';
import { SaveToPlaylistModal } from '../components/SaveToPlaylistModal';
import { ReportVideoModal } from '../components/ReportVideoModal';
import { MediaActionMenu } from '../components/MediaActionMenu';
import { UserAvatar } from '../components/UserAvatar';
import { VideoCommentsPanel } from '../components/VideoCommentsPanel';
import { VideoDescription, parseChaptersFromDescription } from '../components/VideoDescription';
import { parseVideoUrl, formatViews, formatTimeAgo, formatDuration, formatSubscribers, getInitials, prewarmVideoPlayback, stopAllMediaPlayback, areMediaUrlsEquivalent } from '../utils/videoUtils';
import { liveBroadcastService } from '../services/liveBroadcastService';
import { isUserVerified } from '../utils/userUtils';
import { isAndroidApkWebView } from '../utils/mediaDownloadShare';
import { RichText } from '../components/RichText';
import { useTranslation } from '../i18n';
import {
  SITE_URL,
  DEFAULT_TITLE,
  DEFAULT_DESCRIPTION,
  applySeoMetadata,
  truncateSeoDescription,
} from '../utils/seo';
import { 
  Heart, 
  Share2, 
  Bookmark, 
  Flag, 
  Trash2, 
  Edit3,
  Send,
  MoreVertical,
  MoreHorizontal,
  AlertTriangle,
  X,
  ArrowDownToLine,
  CheckCircle2,
  Loader2,
  Pin,
  Lock,
  Wallet,
  Sparkles,
  ChevronUp,
  ChevronDown,
  ThumbsUp,
  ThumbsDown,
  Clock,
  Ban,
  Check,
  ListVideo,
  Shuffle,
  Repeat,
  Play as PlayIcon,
  SkipForward,
  WifiOff
} from 'lucide-react';

function formatCompactCount(count: number): string {
  const n = Math.max(0, Number(count) || 0);
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return n.toLocaleString();
}

export const Watch: React.FC = () => {
  const { route, navigate } = useRouter();
  const { currentUser, currentUserProfile, addToast, refreshProfile } = useApp();
  const { t, isHindi, formatTime, formatViews: formatLocalizedViews } = useTranslation();
  const videoId = route.param || route.searchParams?.v || route.searchParams?.id;

  const activeUid = currentUser?.uid || currentUserProfile?.uid || '';

  // Instant synchronous cache resolution online; offline waits for local IndexedDB blob first
  const isInitiallyOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  const cachedInitialVid = isInitiallyOffline ? null : videoService.getCachedVideo(videoId);
  const [video, setVideo] = useState<Video | null>(() => cachedInitialVid);
  const [creator, setCreator] = useState<User | null>(() => {
    if (cachedInitialVid?.creatorId) {
      return userService.getCachedUserProfile(cachedInitialVid.creatorId);
    }
    return null;
  });
  const [creatorFollowersReadyUid, setCreatorFollowersReadyUid] = useState<string | null>(() => {
    if (cachedInitialVid?.creatorId && userService.hasFullUserProfile(cachedInitialVid.creatorId)) {
      return cachedInitialVid.creatorId;
    }
    return null;
  });
  const COMMENTS_PAGE_SIZE = 8;
  const [comments, setComments] = useState<Comment[]>(() => (
    videoId && cachedInitialVid?.commentsMode !== 'disabled'
      ? commentService.getCachedComments(videoId, cachedInitialVid?.creatorId === currentUser?.uid)
      : []
  ));
  const [commentsLoading, setCommentsLoading] = useState<boolean>(() => {
    if (!videoId || cachedInitialVid?.commentsMode === 'disabled') return false;
    return commentService.getCachedComments(videoId, cachedInitialVid?.creatorId === currentUser?.uid).length === 0;
  });
  const [visibleCommentsCount, setVisibleCommentsCount] = useState<number>(COMMENTS_PAGE_SIZE);
  const [newCommentText, setNewCommentText] = useState('');
  const getInitialSidebarCount = () =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 4 : 6;
  const SIDEBAR_SCROLL_BATCH_SIZE = 6;
  const SIDEBAR_REMOTE_PAGE_SIZE = 16;

  const [candidateVideoPool, setCandidateVideoPool] = useState<Video[]>(() => {
    if (isInitiallyOffline) return [];
    return videoService.getCachedVideos({ isShort: false });
  });
  const [sidebarDisplayCount, setSidebarDisplayCount] = useState<number>(getInitialSidebarCount);
  const [isLoadingMoreSidebar, setIsLoadingMoreSidebar] = useState<boolean>(false);
  const [isFetchingRemoteSidebar, setIsFetchingRemoteSidebar] = useState<boolean>(false);
  const [hasMoreRemoteSidebar, setHasMoreRemoteSidebar] = useState<boolean>(() => !isInitiallyOffline);
  const [sidebarOrderedVideos, setSidebarOrderedVideos] = useState<Video[]>([]);
  const sidebarSentinelRef = useRef<HTMLDivElement>(null);
  const hasUserScrolledSidebarRef = useRef<boolean>(false);
  const [isDescriptionExpanded, setIsDescriptionExpanded] = useState(false);

  interface SidebarPaginationEntry {
    cursor: QueryDocumentSnapshot<DocumentData> | null;
    hasMore: boolean;
    inFlight: boolean;
    fetchedOnce: boolean;
    includeIsShortFilter: boolean;
    fallbackGeneralCursor: QueryDocumentSnapshot<DocumentData> | null;
    fallbackGeneralHasMore: boolean;
  }

  const sidebarPaginationRef = useRef<Record<string, SidebarPaginationEntry>>({});
  const sidebarOrderedMapRef = useRef<Record<string, Video[]>>({});
  const activeSidebarListKeyRef = useRef<string>('');
  const currentVideoRef = useRef<Video | null>(video);
  const candidateVideoPoolRef = useRef<Video[]>(candidateVideoPool);
  const sidebarDisplayCountRef = useRef<number>(sidebarDisplayCount);
  const filteredSidebarVideosRef = useRef<Video[]>([]);
  const isLoadingMoreSidebarRef = useRef<boolean>(false);
  
  // Status states - instantly ready if video was in cache
  const [loading, setLoading] = useState<boolean>(() => !cachedInitialVid);
  const [liked, setLiked] = useState<boolean>(() => {
    return !!(activeUid && videoId && likeService.hasLikedSync(videoId, activeUid));
  });
  const [saved, setSaved] = useState<boolean>(() => {
    return !!(activeUid && videoId && savedVideoService.isSavedSync(activeUid, videoId));
  });
  const [subscribed, setSubscribed] = useState<boolean>(() => {
    return !!(activeUid && cachedInitialVid?.creatorId && subscriptionService.isSubscribedSync(activeUid, cachedInitialVid.creatorId, cachedInitialVid.creatorUsername));
  });
  const likeSyncVersionRef = useRef(0);
  const subscriptionSyncVersionRef = useRef(0);
  const [isSubscribing, setIsSubscribing] = useState(false);
  const [isPostingComment, setIsPostingComment] = useState(false);
  const [showMoreActions, setShowMoreActions] = useState(false);
  const [activeRelatedMenuId, setActiveRelatedMenuId] = useState<string | null>(null);
  const moreActionsBtnRef = useRef<HTMLButtonElement>(null);
  const relatedMenuAnchorRef = useRef<HTMLButtonElement | null>(null);
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('All');
  const [savedWatchLaterMap, setSavedWatchLaterMap] = useState<Record<string, boolean>>({});
  const [notInterestedVersion, setNotInterestedVersion] = useState(0);
  const [watchedCooldownVersion, setWatchedCooldownVersion] = useState(0);

  useEffect(() => {
    if (currentUser?.uid) {
      void recommendationService.syncNotInterestedFromCloud(currentUser.uid);
    }
  }, [currentUser?.uid]);

  useEffect(() => {
    const onNotInterestedUpdated = () => {
      setNotInterestedVersion(v => v + 1);
    };
    const onWatchedUpdated = () => {
      setWatchedCooldownVersion(v => v + 1);
    };
    window.addEventListener(NOT_INTERESTED_EVENT, onNotInterestedUpdated);
    window.addEventListener(WATCHED_COOLDOWN_EVENT, onWatchedUpdated);
    return () => {
      window.removeEventListener(NOT_INTERESTED_EVENT, onNotInterestedUpdated);
      window.removeEventListener(WATCHED_COOLDOWN_EVENT, onWatchedUpdated);
    };
  }, []);

  // Automatically re-evaluate the Up Next "All" feed right when the oldest 10-minute watch cooldown expires
  useEffect(() => {
    const remainingMs = recommendationService.getNextCooldownExpiryMs(currentUser?.uid);
    if (remainingMs === null) return;
    const timer = window.setTimeout(() => {
      setWatchedCooldownVersion(v => v + 1);
    }, Math.min(remainingMs + 250, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [currentUser?.uid, watchedCooldownVersion, video?.videoId]);

  const getSidebarFilterKey = useCallback((filter: string, currentVid: Video | null) => {
    if (!filter || filter === 'All') return 'All';
    if (filter.startsWith('From') || filter === 'FromCreator') {
      return `FromCreator::${currentVid?.creatorId || currentVid?.creatorUsername || ''}`;
    }
    if (filter === 'Related') {
      return `Related::${currentVid?.category?.trim().toLowerCase() || ''}`;
    }
    return `cat::${filter.trim().toLowerCase()}`;
  }, []);

  const getOrCreatePaginationEntry = useCallback((filterKey: string): SidebarPaginationEntry => {
    const existing = sidebarPaginationRef.current[filterKey];
    if (existing) return existing;
    const fresh: SidebarPaginationEntry = {
      cursor: null,
      hasMore: true,
      inFlight: false,
      fetchedOnce: false,
      includeIsShortFilter: true,
      fallbackGeneralCursor: null,
      fallbackGeneralHasMore: true,
    };
    sidebarPaginationRef.current[filterKey] = fresh;
    return fresh;
  }, []);

  const mergeIntoCandidatePool = useCallback((incoming: Video[]) => {
    if (!incoming || incoming.length === 0) return;
    const existing = candidateVideoPoolRef.current;
    const byId = new Map(existing.map(v => [v.videoId, v]));
    let added = false;
    incoming.forEach(v => {
      if (v && v.videoId && !v.isShort && !byId.has(v.videoId)) {
        byId.set(v.videoId, v);
        added = true;
      }
    });
    if (added) {
      const merged = Array.from(byId.values());
      candidateVideoPoolRef.current = merged;
      setCandidateVideoPool(merged);
    }
  }, []);

  const appendToStableSidebarList = useCallback((
    listKey: string,
    filter: string,
    currentVid: Video,
    incoming: Video[],
    rankFilterOverride?: string
  ): number => {
    const existing = sidebarOrderedMapRef.current[listKey] || [];
    const seen = new Set(existing.map(v => v.videoId));
    const uniqueIncoming = incoming.filter(
      v => v && v.videoId && !v.isShort && v.videoId !== currentVid.videoId && !seen.has(v.videoId)
    );
    if (uniqueIncoming.length === 0) return 0;

    const rankedNew = recommendationService.getWatchSidebarRecommendations({
      currentVideo: currentVid,
      allVideos: uniqueIncoming,
      selectedCategory: rankFilterOverride ?? filter,
      userUid: currentUser?.uid,
    });

    if (rankedNew.length === 0) return 0;

    const existingAfterRank = new Set(existing.map(v => v.videoId));
    const cleanAppend = rankedNew.filter(v => !existingAfterRank.has(v.videoId));
    if (cleanAppend.length === 0) return 0;

    const combined = [...existing, ...cleanAppend];
    const updated =
      filter === 'All'
        ? recommendationService.tierWatchAllFeed(combined, currentVid, currentUser?.uid)
        : combined;
    sidebarOrderedMapRef.current[listKey] = updated;
    if (activeSidebarListKeyRef.current === listKey) {
      setSidebarOrderedVideos(updated);
    }
    return cleanAppend.length;
  }, [currentUser?.uid]);

  useEffect(() => {
    currentVideoRef.current = video;
  }, [video]);

  useEffect(() => {
    candidateVideoPoolRef.current = candidateVideoPool;
  }, [candidateVideoPool]);

  useEffect(() => {
    sidebarDisplayCountRef.current = sidebarDisplayCount;
  }, [sidebarDisplayCount]);

  // Keep stable alias for player onEnded/onNextVideo callbacks
  const recommendedSidebarVideos = sidebarOrderedVideos;

  // Filter dismissed videos and apply live 10-minute cooldown + same-category tiering on "All"
  const filteredSidebarVideos = React.useMemo(() => {
    const blocked = recommendationService.getNotInterestedIds(currentUser?.uid);
    const unblocked = blocked.size === 0
      ? recommendedSidebarVideos
      : recommendedSidebarVideos.filter(v => !blocked.has(v.videoId));

    if (selectedCategoryFilter === 'All' && video) {
      const mergedMap = new Map<string, Video>();
      unblocked.forEach(v => {
        if (v?.videoId) mergedMap.set(v.videoId, v);
      });
      // Pull in any videos from candidate pool whose 10-minute cooldown just expired
      candidateVideoPoolRef.current.forEach(v => {
        if (v?.videoId && !v.isShort && v.videoId !== video.videoId && !blocked.has(v.videoId) && !mergedMap.has(v.videoId)) {
          mergedMap.set(v.videoId, v);
        }
      });
      return recommendationService.tierWatchAllFeed(Array.from(mergedMap.values()), video, currentUser?.uid);
    }

    return unblocked;
  }, [recommendedSidebarVideos, notInterestedVersion, watchedCooldownVersion, currentUser?.uid, selectedCategoryFilter, video?.videoId, video?.category]);

  useEffect(() => {
    filteredSidebarVideosRef.current = filteredSidebarVideos;
  }, [filteredSidebarVideos]);

  const displayedSidebarVideos = React.useMemo(() => {
    return filteredSidebarVideos.slice(0, sidebarDisplayCount);
  }, [filteredSidebarVideos, sidebarDisplayCount]);

  const hasMoreSidebarBuffered = sidebarDisplayCount < filteredSidebarVideos.length;
  const hasMoreSidebarVideos = hasMoreSidebarBuffered || hasMoreRemoteSidebar;

  const fetchNextSidebarRemotePages = useCallback(async (
    targetFilter: string,
    currentVid: Video,
    minNewItems = 1,
    maxPages = 3
  ) => {
    if (!currentVid || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      setHasMoreRemoteSidebar(false);
      return;
    }

    const filterKey = getSidebarFilterKey(targetFilter, currentVid);
    const listKey = `${currentVid.videoId}__${filterKey}`;
    const entry = getOrCreatePaginationEntry(filterKey);

    if (entry.inFlight) return;
    const isRelatedFilter = targetFilter === 'Related';
    const hasRelatedCategory = Boolean(
      currentVid.category && currentVid.category !== 'All' && currentVid.category !== 'Other'
    );
    const canFetchMore = entry.hasMore || (isRelatedFilter && entry.fallbackGeneralHasMore);
    if (!canFetchMore) {
      if (activeSidebarListKeyRef.current === listKey) {
        setHasMoreRemoteSidebar(false);
      }
      return;
    }

    entry.inFlight = true;
    if (activeSidebarListKeyRef.current === listKey) {
      setIsFetchingRemoteSidebar(true);
    }

    try {
      let totalAdded = 0;
      let pagesFetched = 0;
      const blocked = recommendationService.getNotInterestedIds(currentUser?.uid);

      while (pagesFetched < maxPages && totalAdded < minNewItems) {
        const useGeneralFallback = isRelatedFilter && (!hasRelatedCategory || !entry.hasMore);
        if (useGeneralFallback && !entry.fallbackGeneralHasMore) break;
        if (!useGeneralFallback && !entry.hasMore) break;

        pagesFetched += 1;

        const baseParams: {
          category?: string;
          creatorId?: string;
          limit: number;
          afterDoc: QueryDocumentSnapshot<DocumentData> | null;
        } = {
          limit: SIDEBAR_REMOTE_PAGE_SIZE,
          afterDoc: useGeneralFallback ? entry.fallbackGeneralCursor : entry.cursor,
        };

        if (!useGeneralFallback) {
          if (targetFilter === 'All') {
            // No category/creator filter
          } else if (targetFilter.startsWith('From') || targetFilter === 'FromCreator') {
            if (!currentVid.creatorId) {
              entry.hasMore = false;
              entry.fetchedOnce = true;
              break;
            }
            baseParams.creatorId = currentVid.creatorId;
          } else if (isRelatedFilter) {
            baseParams.category = currentVid.category;
          } else {
            baseParams.category = targetFilter.trim();
          }
        }

        let page: {
          videos: Video[];
          lastDoc: QueryDocumentSnapshot<DocumentData> | null;
          hasMore: boolean;
        };

        try {
          page = await videoService.getVideosPage({
            ...baseParams,
            ...(entry.includeIsShortFilter ? { isShort: false } : {}),
          });
        } catch (err) {
          if (entry.includeIsShortFilter) {
            entry.includeIsShortFilter = false;
            page = await videoService.getVideosPage(baseParams);
          } else {
            throw err;
          }
        }

        const publicLongVideos = page.videos.filter(v => v && v.videoId && !v.isShort);

        if (useGeneralFallback) {
          entry.fallbackGeneralCursor = page.lastDoc;
          entry.fallbackGeneralHasMore = page.hasMore;
        } else {
          entry.cursor = page.lastDoc;
          entry.hasMore = page.hasMore;
          entry.fetchedOnce = true;
        }

        if (publicLongVideos.length > 0) {
          mergeIntoCandidatePool(publicLongVideos);
          const addedCount = appendToStableSidebarList(
            listKey,
            targetFilter,
            currentVid,
            publicLongVideos,
            useGeneralFallback || (isRelatedFilter && pagesFetched > 1) ? 'All' : targetFilter
          );
          const visibleAdded = publicLongVideos.filter(
            v => v.videoId !== currentVid.videoId && !blocked.has(v.videoId)
          ).length;
          totalAdded += Math.min(addedCount, visibleAdded);
        }

        if (!page.hasMore && !useGeneralFallback && isRelatedFilter && entry.fallbackGeneralHasMore) {
          continue;
        }
        if (!page.hasMore) {
          break;
        }
      }

      if (activeSidebarListKeyRef.current === listKey) {
        const stillHasMore = entry.hasMore || (isRelatedFilter && entry.fallbackGeneralHasMore);
        setHasMoreRemoteSidebar(stillHasMore);
      }
    } catch (err) {
      console.warn('Could not load additional sidebar videos:', err);
      if (activeSidebarListKeyRef.current === listKey) {
        setHasMoreRemoteSidebar(false);
      }
    } finally {
      entry.inFlight = false;
      if (activeSidebarListKeyRef.current === listKey) {
        setIsFetchingRemoteSidebar(false);
      }
    }
  }, [
    appendToStableSidebarList,
    currentUser?.uid,
    getOrCreatePaginationEntry,
    getSidebarFilterKey,
    mergeIntoCandidatePool,
  ]);

  const loadMoreSidebarItems = useCallback(() => {
    if (isLoadingMoreSidebarRef.current) return;
    const currentVid = video;
    const currentFilteredLen = filteredSidebarVideosRef.current.length;
    const currentDisplay = sidebarDisplayCountRef.current;
    const hasBuffered = currentDisplay < currentFilteredLen;
    const filterKey = getSidebarFilterKey(selectedCategoryFilter, currentVid);
    const entry = sidebarPaginationRef.current[filterKey];
    const canFetchRemote = Boolean(
      currentVid &&
      (typeof navigator === 'undefined' || navigator.onLine) &&
      (!entry || entry.hasMore || (selectedCategoryFilter === 'Related' && entry.fallbackGeneralHasMore))
    );

    if (!hasBuffered && !canFetchRemote) return;

    isLoadingMoreSidebarRef.current = true;
    setIsLoadingMoreSidebar(true);

    const nextDisplay = currentDisplay + SIDEBAR_SCROLL_BATCH_SIZE;
    if (hasBuffered) {
      setSidebarDisplayCount(nextDisplay);
    }

    const needsRemoteFetch = canFetchRemote && (nextDisplay + 4 >= currentFilteredLen || !hasBuffered);

    Promise.resolve()
      .then(async () => {
        if (needsRemoteFetch && currentVid) {
          await fetchNextSidebarRemotePages(
            selectedCategoryFilter,
            currentVid,
            hasBuffered ? 1 : SIDEBAR_SCROLL_BATCH_SIZE,
            3
          );
          if (!hasBuffered) {
            setSidebarDisplayCount(prev => prev + SIDEBAR_SCROLL_BATCH_SIZE);
          }
        }
      })
      .finally(() => {
        isLoadingMoreSidebarRef.current = false;
        setIsLoadingMoreSidebar(false);
      });
  }, [fetchNextSidebarRemotePages, getSidebarFilterKey, selectedCategoryFilter, video]);

  // Seed active sidebar list stably whenever video or category filter changes;
  // never reshuffle already-rendered cards when extra pages arrive.
  useEffect(() => {
    if (!video) {
      setSidebarOrderedVideos([]);
      return;
    }

    const filterKey = getSidebarFilterKey(selectedCategoryFilter, video);
    const listKey = `${video.videoId}__${filterKey}`;
    activeSidebarListKeyRef.current = listKey;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const offlineRanked = recommendationService.getWatchSidebarRecommendations({
        currentVideo: video,
        allVideos: candidateVideoPoolRef.current,
        selectedCategory: selectedCategoryFilter,
        userUid: currentUser?.uid,
      });
      sidebarOrderedMapRef.current[listKey] = offlineRanked;
      setSidebarOrderedVideos(offlineRanked);
      setHasMoreRemoteSidebar(false);
      setIsFetchingRemoteSidebar(false);
      return;
    }

    const existingList = sidebarOrderedMapRef.current[listKey];
    if (existingList && existingList.length > 0) {
      setSidebarOrderedVideos(existingList);
    } else {
      const seedSources = [
        ...candidateVideoPoolRef.current,
        ...videoService.getCachedVideos({ isShort: false }),
      ];
      const seedMap = new Map(seedSources.filter(v => v?.videoId && !v.isShort).map(v => [v.videoId, v]));
      const seeded = recommendationService.getWatchSidebarRecommendations({
        currentVideo: video,
        allVideos: Array.from(seedMap.values()),
        selectedCategory: selectedCategoryFilter,
        userUid: currentUser?.uid,
      });
      sidebarOrderedMapRef.current[listKey] = seeded;
      setSidebarOrderedVideos(seeded);
    }

    const entry = getOrCreatePaginationEntry(filterKey);
    const isRelatedFilter = selectedCategoryFilter === 'Related';
    setHasMoreRemoteSidebar(entry.hasMore || (isRelatedFilter && entry.fallbackGeneralHasMore));

    // Fetch page 1 from Firestore for any specific category / creator / Related pill not yet fetched
    if (selectedCategoryFilter !== 'All' && !entry.fetchedOnce && entry.hasMore) {
      const initialNeed = Math.max(
        1,
        getInitialSidebarCount() - (sidebarOrderedMapRef.current[listKey]?.length || 0)
      );
      void fetchNextSidebarRemotePages(selectedCategoryFilter, video, initialNeed, 3);
    }
  }, [
    video?.videoId,
    video?.category,
    video?.creatorId,
    selectedCategoryFilter,
    currentUser?.uid,
    fetchNextSidebarRemotePages,
    getOrCreatePaginationEntry,
    getSidebarFilterKey,
  ]);

  // Scroll-gated infinite loading for Watch sidebar:
  // On initial load (scrollY === 0), do NOT pre-load extra batches until user scrolls.
  // On web, scrolling through comments loads sidebar videos in parallel; on mobile, scrolling below collapsed comments loads them.
  useEffect(() => {
    if (!hasMoreSidebarVideos) return;

    const checkAndLoad = () => {
      if (!hasUserScrolledSidebarRef.current || isLoadingMoreSidebarRef.current) return;
      const el = sidebarSentinelRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.top <= window.innerHeight + 280) {
        loadMoreSidebarItems();
      }
    };

    const handleScroll = () => {
      if (window.scrollY > 20) {
        hasUserScrolledSidebarRef.current = true;
      }
      checkAndLoad();
    };

    window.addEventListener('scroll', handleScroll, { passive: true });

    const observer = new IntersectionObserver((entries) => {
      if (entries[0] && entries[0].isIntersecting && hasUserScrolledSidebarRef.current) {
        loadMoreSidebarItems();
      }
    }, { rootMargin: '250px' });

    const el = sidebarSentinelRef.current;
    if (el) {
      observer.observe(el);
    }

    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (el) observer.unobserve(el);
      observer.disconnect();
    };
  }, [hasMoreSidebarVideos, isLoadingMoreSidebar, isFetchingRemoteSidebar, loadMoreSidebarItems, displayedSidebarVideos.length]);

  // Dynamic category pills list for Watch page sidebar (also inspects local cache so lightweight initial fetch still discovers categories)
  const categoryPills = React.useMemo(() => {
    const pills: { id: string; label: string }[] = [
      { id: 'All', label: isHindi ? 'सभी' : 'All' }
    ];

    if (video?.category && video.category !== 'All' && video.category !== 'Other') {
      pills.push({
        id: video.category,
        label: video.category
      });
    }

    if (video?.creatorDisplayName) {
      const creatorFirstName = video.creatorDisplayName.split(' ')[0] || 'Creator';
      pills.push({
        id: `From ${video.creatorDisplayName}`,
        label: isHindi ? `${creatorFirstName} से` : `From ${creatorFirstName}`
      });
    }

    // Add popular categories present in pool or local RAM cache
    const popularCats = ['Music', 'Gaming', 'Technology', 'Education', 'Entertainment', 'News', 'Comedy', 'Sports', 'Science'];
    const discoveryPool =
      typeof navigator !== 'undefined' && !navigator.onLine
        ? candidateVideoPool
        : [...candidateVideoPool, ...videoService.getCachedVideos({ isShort: false })];
    const presentCats = new Set(
      discoveryPool
        .map(v => v.category?.trim())
        .filter((c): c is string => !!c && c !== 'All' && c !== 'Other' && c !== video?.category)
    );

    for (const cat of popularCats) {
      if (presentCats.has(cat) && !pills.some(p => p.id.toLowerCase() === cat.toLowerCase())) {
        pills.push({ id: cat, label: cat });
      }
      if (pills.length >= 7) break;
    }

    // Always include 'Related' as fallback
    if (!pills.some(p => p.id === 'Related')) {
      pills.push({ id: 'Related', label: isHindi ? 'संबंधित' : 'Related' });
    }

    return pills;
  }, [video?.category, video?.creatorDisplayName, candidateVideoPool, isHindi]);

  const handleCategoryFilterChange = (newCat: string) => {
    setSelectedCategoryFilter(newCat);
    setSidebarDisplayCount(getInitialSidebarCount());
    if (typeof window !== 'undefined' && window.scrollY > 20) {
      hasUserScrolledSidebarRef.current = true;
    }
  };
  
  // Reporting state
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportType, setReportType] = useState<'video' | 'comment'>('video');
  const [reportTargetId, setReportTargetId] = useState('');
  const [reportReason, setReportReason] = useState<'spam' | 'misleading' | 'harassment' | 'copyright' | 'inappropriate' | 'other'>('spam');
  const [reportDetails, setReportDetails] = useState('');
  const [reportTargetVideo, setReportTargetVideo] = useState<Video | null>(null);

  // Offline Download & Theater Mode state
  const [isDownloaded, setIsDownloaded] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [playlistModalOpen, setPlaylistModalOpen] = useState(false);
  const [saveModalVideo, setSaveModalVideo] = useState<Video | null>(null);
  const [isTheaterMode, setIsTheaterMode] = useState(false);
  const [isPlayerFullscreen, setIsPlayerFullscreen] = useState(false);
  const isPlaylistPlayback = Boolean(route.searchParams?.list);
  const [seekState, setSeekState] = useState<{ videoId?: string; time?: number; trigger: number }>(() => {
    if (isPlaylistPlayback || cachedInitialVid?.isLive) return { videoId, time: undefined, trigger: 0 };
    const explicitT = Number(route.searchParams?.t || 0);
    return {
      videoId,
      time: Number.isFinite(explicitT) && explicitT > 0 ? Math.floor(explicitT) : undefined,
      trigger: 0,
    };
  });
  const seekToTime = seekState.videoId === videoId ? seekState.time : undefined;
  const seekTrigger = seekState.videoId === videoId ? seekState.trigger : 0;
  const handleTimestampSeek = (seconds: number) => {
    setSeekState((prev) => ({
      videoId,
      time: seconds,
      trigger: (prev.videoId === videoId ? prev.trigger : 0) + 1,
    }));
  };

  // Paid Video Unlock & Paywall states
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [checkingUnlock, setCheckingUnlock] = useState(true);
  const [isPurchasing, setIsPurchasing] = useState(false);
  const [unlockError, setUnlockError] = useState('');

  // Active User-Sponsored Ads & Global Video Ads Configuration
  const [activeAds, setActiveAds] = useState<AdCampaign[]>([]);
  const [videoAdsConfig, setVideoAdsConfig] = useState<VideoAdsConfig | null>(null);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

  useEffect(() => {
    const loadOfflineOnlyPool = () => {
      downloadService.getAllDownloads().then((allDownloads) => {
        const offlinePool: Video[] = allDownloads
          .filter((d) => !d.isShort && d.videoId !== videoId && Boolean(d.videoBlob && d.videoBlob.size > 0))
          .map((d) => {
            let thumbUrl = d.thumbnailUrl || '';
            if (d.thumbnailBlob) {
              thumbUrl = URL.createObjectURL(d.thumbnailBlob);
              offlineBlobUrlsRef.current.push(thumbUrl);
            }
            return {
              videoId: d.videoId,
              title: d.title,
              description: d.description || '',
              videoUrl: d.videoUrl || '',
              thumbnailUrl: thumbUrl,
              duration: d.duration || 0,
              creatorId: d.creatorId,
              creatorUsername: d.creatorUsername,
              creatorDisplayName: d.creatorDisplayName,
              creatorPhotoURL: d.creatorPhotoURL,
              category: d.category || 'General',
              tags: [],
              visibility: 'public',
              viewsCount: 0,
              likesCount: 0,
              commentsCount: 0,
              sharesCount: 0,
              isShort: false,
              status: 'published',
              createdAt: d.downloadedAt,
              updatedAt: d.downloadedAt,
            };
          });
        setCandidateVideoPool(offlinePool);
        candidateVideoPoolRef.current = offlinePool;
        const activeVid = currentVideoRef.current;
        if (activeVid) {
          const listKey = `${activeVid.videoId}__All`;
          sidebarOrderedMapRef.current[listKey] = offlinePool;
          setSidebarOrderedVideos(offlinePool);
          setHasMoreRemoteSidebar(false);
        }
      }).catch(() => {
        setCandidateVideoPool([]);
        setSidebarOrderedVideos([]);
        setHasMoreRemoteSidebar(false);
      });
    };

    const handleOnline = () => {
      setIsOnline(true);
      setSelectedCategoryFilter('All');
      if (!PUBLIC_ADS_DISABLED) {
        adService.getActiveAds(5).then(setActiveAds).catch(() => {});
      }
      adminService.getVideoAdsConfig().then(setVideoAdsConfig).catch(() => {});
      sidebarPaginationRef.current = {};
      sidebarOrderedMapRef.current = {};
      hasUserScrolledSidebarRef.current = false;
      setSidebarDisplayCount(getInitialSidebarCount());
      const initialLimit = typeof window !== 'undefined' && window.innerWidth < 768 ? 8 : 12;
      videoService.getVideosPage({ isShort: false, limit: initialLimit }).then((page) => {
        const allEntry = getOrCreatePaginationEntry('All');
        allEntry.cursor = page.lastDoc;
        allEntry.hasMore = page.hasMore;
        allEntry.fetchedOnce = true;
        setHasMoreRemoteSidebar(page.hasMore);
        if (page.videos.length > 0) {
          mergeIntoCandidatePool(page.videos);
          const activeVid = currentVideoRef.current;
          if (activeVid) {
            const listKey = `${activeVid.videoId}__All`;
            activeSidebarListKeyRef.current = listKey;
            appendToStableSidebarList(listKey, 'All', activeVid, page.videos);
          }
        }
      }).catch(() => {});
    };

    const handleOffline = () => {
      setIsOnline(false);
      setSelectedCategoryFilter('All');
      loadOfflineOnlyPool();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    if (typeof navigator === 'undefined' || navigator.onLine) {
      if (!PUBLIC_ADS_DISABLED) {
        adService.getActiveAds(5).then(setActiveAds).catch(console.warn);
      }
      adminService.getVideoAdsConfig().then(setVideoAdsConfig).catch(() => {});
    }
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [videoId]);

  // Listen for live broadcast completion to transition to normal recorded video immediately
  useEffect(() => {
    const handleStreamEnded = (e: any) => {
      if (!e.detail?.videoId || (video && e.detail.videoId === video.videoId)) {
        setVideo(prev => {
          if (!prev) return null;
          return {
            ...prev,
            isLive: false,
            duration: e.detail?.duration || prev.duration || 3600
          };
        });
      }
    };
    window.addEventListener('socialindia:live-stream-ended', handleStreamEnded);
    return () => window.removeEventListener('socialindia:live-stream-ended', handleStreamEnded);
  }, [video?.videoId]);

  // Update document title and social/SEO metadata for Watch page
  useEffect(() => {
    if (video?.title) {
      const creatorPart = video.creatorDisplayName ? ` - ${video.creatorDisplayName}` : '';
      const pageTitle = `${video.title}${creatorPart} - SocialIndia`;
      applySeoMetadata({
        title: pageTitle,
        description: truncateSeoDescription(
          video.description,
          `Watch "${video.title}" on SocialIndia, India’s own social media and video platform.`
        ),
        canonicalUrl: `${SITE_URL}/watch/${encodeURIComponent(video.videoId)}`,
        image: video.thumbnailUrl || undefined,
        imageAlt: video.title,
        ogType: 'video.other',
        noIndex: video.visibility === 'private' || video.visibility === 'unlisted',
      });
    }
    return () => {
      applySeoMetadata({
        title: DEFAULT_TITLE,
        description: DEFAULT_DESCRIPTION,
        canonicalUrl: `${SITE_URL}/`,
      });
    };
  }, [video?.videoId, video?.title, video?.creatorDisplayName, video?.description, video?.thumbnailUrl, video?.visibility]);

  // Mobile YouTube-style comments bottom sheet state (docked directly below player)
  const playerSlotRef = useRef<HTMLDivElement | null>(null);
  const [mobileCommentsSheetOpen, setMobileCommentsSheetOpen] = useState(false);
  const [mobileDescSheetOpen, setMobileDescSheetOpen] = useState(false);
  const [mobileCommentsTopPx, setMobileCommentsTopPx] = useState(240);

  const measurePlayerBottomPx = () => {
    if (typeof window === 'undefined') return 240;
    const rect = playerSlotRef.current?.getBoundingClientRect();
    if (rect && rect.bottom > 120) {
      return Math.round(rect.bottom);
    }
    return Math.round(Math.min(window.innerWidth * (9 / 16), window.innerHeight * 0.42));
  };

  const openMobileCommentsSheet = () => {
    setMobileDescSheetOpen(false);
    setMobileCommentsTopPx(measurePlayerBottomPx());
    setMobileCommentsSheetOpen(true);
  };

  const openMobileDescSheet = () => {
    setMobileCommentsSheetOpen(false);
    setMobileCommentsTopPx(measurePlayerBottomPx());
    setMobileDescSheetOpen(true);
  };

  useEffect(() => {
    if ((!mobileCommentsSheetOpen && !mobileDescSheetOpen) || typeof window === 'undefined') return;
    const syncTop = () => setMobileCommentsTopPx(measurePlayerBottomPx());
    syncTop();
    window.addEventListener('resize', syncTop);
    window.addEventListener('scroll', syncTop, { passive: true });
    return () => {
      window.removeEventListener('resize', syncTop);
      window.removeEventListener('scroll', syncTop);
    };
  }, [mobileCommentsSheetOpen, mobileDescSheetOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if typing inside input, textarea, or contentEditable
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName) || (e.target as HTMLElement)?.isContentEditable) {
        return;
      }
      if (e.key === 't' || e.key === 'T') {
        setIsTheaterMode(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Comment edit state
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentText, setEditingCommentText] = useState('');
  const [expandedReplies, setExpandedReplies] = useState<Record<string, boolean>>({});

  // Comment reactions state (YouTube-Style likes, dislikes)
  const [likedCommentIds, setLikedCommentIds] = useState<Set<string>>(new Set());
  const [dislikedCommentIds, setDislikedCommentIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (currentUser?.uid) {
      const { likedCommentIds: lIds, dislikedCommentIds: dIds } = commentService.getUserReactions(currentUser.uid);
      setLikedCommentIds(lIds);
      setDislikedCommentIds(dIds);
    } else {
      setLikedCommentIds(new Set());
      setDislikedCommentIds(new Set());
    }
  }, [currentUser?.uid]);

  // Active Playlist Queue State (YouTube Style) with 0ms instant cache display & real Fisher-Yates Shuffle
  const playlistId = route.searchParams?.list;
  const playlistShuffleParam = route.searchParams?.shuffle === '1' || route.searchParams?.shuffle === 'true';

  const readStoredShuffleIds = (plId?: string): string[] => {
    if (!plId || typeof window === 'undefined') return [];
    try {
      const raw = sessionStorage.getItem(`si_playlist_shuffle_${plId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.filter((id): id is string => typeof id === 'string');
      }
    } catch {}
    return [];
  };

  const writeStoredShuffleIds = (plId: string, ids: string[]) => {
    if (!plId || typeof window === 'undefined') return;
    try {
      sessionStorage.setItem(`si_playlist_shuffle_${plId}`, JSON.stringify(ids));
    } catch {}
  };

  const buildFisherYatesOrder = (ids: string[], keepFirstId?: string): string[] => {
    const unique = Array.from(new Set(ids.filter(Boolean)));
    const rest = keepFirstId && unique.includes(keepFirstId)
      ? unique.filter(id => id !== keepFirstId)
      : unique;
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    return keepFirstId && unique.includes(keepFirstId) ? [keepFirstId, ...rest] : rest;
  };

  const [activePlaylist, setActivePlaylist] = useState<Playlist | null>(() => {
    return playlistId ? playlistService.getCachedPlaylist(playlistId) : null;
  });
  const [playlistVideos, setPlaylistVideos] = useState<Video[]>(() => {
    if (!playlistId) return [];
    const cached = playlistService.getCachedPlaylist(playlistId);
    if (!cached || !cached.videoIds) return [];
    return cached.videoIds
      .map(id => videoService.getCachedVideo(id))
      .filter((v): v is Video => v !== null && v !== undefined);
  });
  const [isPlaylistLoop, setIsPlaylistLoop] = useState(false);
  const [isPlaylistShuffle, setIsPlaylistShuffle] = useState<boolean>(() => Boolean(playlistShuffleParam));
  const [shuffledOrderIds, setShuffledOrderIds] = useState<string[]>(() =>
    playlistId && playlistShuffleParam ? readStoredShuffleIds(playlistId) : []
  );
  const [isPlaylistPanelOpen, setIsPlaylistPanelOpen] = useState(true);

  useEffect(() => {
    if (!playlistId) {
      setIsPlaylistShuffle(false);
      setShuffledOrderIds([]);
      return;
    }
    if (playlistShuffleParam) {
      setIsPlaylistShuffle(true);
      const stored = readStoredShuffleIds(playlistId);
      if (stored.length > 0) {
        setShuffledOrderIds(stored);
      }
    }
  }, [playlistId, playlistShuffleParam]);

  // Load Playlist details & videos if playlistId is present (parallel non-blocking)
  useEffect(() => {
    if (!playlistId) {
      setActivePlaylist(null);
      setPlaylistVideos([]);
      return;
    }
    let isMounted = true;
    
    // Fast initial check: if cache exists, hydrate immediately
    const cachedPl = playlistService.getCachedPlaylist(playlistId);
    if (cachedPl && isMounted) {
      setActivePlaylist(cachedPl);
      if (cachedPl.videoIds) {
        const cachedVids = cachedPl.videoIds
          .map(id => videoService.getCachedVideo(id))
          .filter((v): v is Video => v !== null && v !== undefined);
        if (cachedVids.length > 0) {
          setPlaylistVideos(cachedVids);
        }
      }
    }

    playlistService.getPlaylistWithVideos(playlistId, true).then(({ playlist, videos }) => {
      if (isMounted) {
        if (playlist) {
          setActivePlaylist(playlist);
        } else if (videos.length > 0) {
          setActivePlaylist({
            playlistId,
            title: 'Playlist Queue',
            description: '',
            creatorId: '',
            creatorUsername: 'playlist',
            creatorDisplayName: 'SocialIndia',
            creatorPhotoURL: '',
            videoIds: videos.map(v => v.videoId),
            isPrivate: false,
            thumbnailUrl: videos[0]?.thumbnailUrl || '',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });
        }
        if (videos && videos.length > 0) {
          setPlaylistVideos(videos);
        }
      }
    }).catch(err => {
      console.warn('Failed to load playlist queue:', err);
    });

    return () => { isMounted = false; };
  }, [playlistId]);

  // Keep shuffled order reconciled whenever playlistVideos load while Shuffle is active
  useEffect(() => {
    if (!playlistId || !isPlaylistShuffle || playlistVideos.length === 0) return;
    const allIds = playlistVideos.map(v => v.videoId);
    const allSet = new Set(allIds);
    const stored = shuffledOrderIds.length > 0 ? shuffledOrderIds : readStoredShuffleIds(playlistId);
    const validExisting = stored.filter(id => allSet.has(id));
    const missingIds = allIds.filter(id => !validExisting.includes(id));

    let nextOrder: string[];
    if (validExisting.length === 0) {
      nextOrder = buildFisherYatesOrder(allIds, videoId);
    } else if (missingIds.length > 0) {
      nextOrder = [...validExisting, ...buildFisherYatesOrder(missingIds)];
    } else {
      nextOrder = validExisting;
    }

    const changed =
      nextOrder.length !== shuffledOrderIds.length ||
      nextOrder.some((id, idx) => shuffledOrderIds[idx] !== id);
    if (changed) {
      setShuffledOrderIds(nextOrder);
      writeStoredShuffleIds(playlistId, nextOrder);
    }
  }, [playlistId, isPlaylistShuffle, playlistVideos, videoId]);

  const orderedPlaylistVideos = useMemo(() => {
    if (!isPlaylistShuffle || playlistVideos.length <= 1 || shuffledOrderIds.length === 0) {
      return playlistVideos;
    }
    const videoById = new Map(playlistVideos.map(v => [v.videoId, v]));
    const ordered: Video[] = [];
    const seen = new Set<string>();
    for (const id of shuffledOrderIds) {
      const vid = videoById.get(id);
      if (vid && !seen.has(id)) {
        ordered.push(vid);
        seen.add(id);
      }
    }
    for (const vid of playlistVideos) {
      if (!seen.has(vid.videoId)) {
        ordered.push(vid);
      }
    }
    return ordered;
  }, [isPlaylistShuffle, playlistVideos, shuffledOrderIds]);

  const handleTogglePlaylistShuffle = () => {
    if (!playlistId) return;
    const nextShuffle = !isPlaylistShuffle;
    if (nextShuffle) {
      const nextOrder = buildFisherYatesOrder(
        playlistVideos.map(v => v.videoId),
        videoId
      );
      setShuffledOrderIds(nextOrder);
      writeStoredShuffleIds(playlistId, nextOrder);
      setIsPlaylistShuffle(true);
      try {
        window.history.replaceState(null, '', buildRoutePath('watch', videoId, { list: playlistId, shuffle: '1' }));
      } catch {}
    } else {
      try {
        sessionStorage.removeItem(`si_playlist_shuffle_${playlistId}`);
      } catch {}
      setShuffledOrderIds([]);
      setIsPlaylistShuffle(false);
      try {
        window.history.replaceState(null, '', buildRoutePath('watch', videoId, { list: playlistId }));
      } catch {}
    }
  };

  const playlistNavParams = playlistId
    ? (isPlaylistShuffle ? { list: playlistId, shuffle: '1' } : { list: playlistId })
    : undefined;

  // Current Playlist Navigation Logic (uses shuffled order when Shuffle is ON)
  const currentPlaylistIndex = orderedPlaylistVideos.findIndex(v => v.videoId === videoId);
  const hasNextPlaylistVideo = orderedPlaylistVideos.length > 1 && (
    (currentPlaylistIndex >= 0 && currentPlaylistIndex < orderedPlaylistVideos.length - 1) || isPlaylistLoop
  );
  const nextPlaylistVideo = currentPlaylistIndex >= 0
    ? (currentPlaylistIndex < orderedPlaylistVideos.length - 1
        ? orderedPlaylistVideos[currentPlaylistIndex + 1]
        : (isPlaylistLoop ? orderedPlaylistVideos[0] : null))
    : (orderedPlaylistVideos.length > 0 ? orderedPlaylistVideos[0] : null);

  const handlePlayNextInPlaylist = () => {
    if (nextPlaylistVideo) {
      stopAllMediaPlayback({ unload: true });
      navigate('watch', nextPlaylistVideo.videoId, playlistNavParams);
    }
  };

  const previousPlaylistVideo = currentPlaylistIndex > 0
    ? orderedPlaylistVideos[currentPlaylistIndex - 1]
    : (isPlaylistLoop && orderedPlaylistVideos.length > 0 ? orderedPlaylistVideos[orderedPlaylistVideos.length - 1] : null);

  const handlePlayPreviousInPlaylist = () => {
    if (previousPlaylistVideo) {
      stopAllMediaPlayback({ unload: true });
      navigate('watch', previousPlaylistVideo.videoId, playlistNavParams);
    }
  };

  const isVideoOwner = !!(
    currentUser &&
    video &&
    video.creatorId &&
    (currentUser.uid === video.creatorId ||
      (currentUserProfile &&
        currentUserProfile.username &&
        video.creatorUsername &&
        currentUserProfile.username === video.creatorUsername))
  );

  const commentDropdownRef = useRef<Record<string, boolean>>({});
  const lastSavedProgressRef = useRef<number>(0);
  const watchTelemetryRef = useRef<{
    videoId: string;
    lastMediaSec: number | null;
    lastWallMs: number | null;
    bufferedSec: number;
    isSuspiciousTick: boolean;
  }>({
    videoId: '',
    lastMediaSec: null,
    lastWallMs: null,
    bufferedSec: 0,
    isSuspiciousTick: false,
  });
  const offlineBlobUrlsRef = useRef<string[]>([]);
  const [, forceUpdate] = useState({});

  const revokeOfflineBlobUrls = () => {
    offlineBlobUrlsRef.current.forEach(url => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore cleanup errors
      }
    });
    offlineBlobUrlsRef.current = [];
  };

  useEffect(() => {
    return () => {
      revokeOfflineBlobUrls();
    };
  }, []);

  useEffect(() => {
    if (!videoId) return;

    let isMounted = true;
    lastSavedProgressRef.current = 0;
    watchTelemetryRef.current = {
      videoId,
      lastMediaSec: null,
      lastWallMs: null,
      bufferedSec: 0,
      isSuspiciousTick: false,
    };
    revokeOfflineBlobUrls();

    const loadVideoDetails = async () => {
      const cached = videoService.getCachedVideo(videoId);
      const syncExplicitT = Number(route.searchParams?.t || 0);
      setSeekState({
        videoId,
        time: !isPlaylistPlayback && !cached?.isLive && Number.isFinite(syncExplicitT) && syncExplicitT > 0
          ? Math.floor(syncExplicitT)
          : undefined,
        trigger: 0,
      });
      setVisibleCommentsCount(COMMENTS_PAGE_SIZE);
      setSidebarDisplayCount(getInitialSidebarCount());
      hasUserScrolledSidebarRef.current = false;
      setMobileCommentsSheetOpen(false);
      setMobileDescSheetOpen(false);
      setIsDescriptionExpanded(false);
      const initialCachedComments = cached?.commentsMode === 'disabled'
        ? []
        : commentService.getCachedComments(videoId, cached?.creatorId === currentUser?.uid);
      setComments(initialCachedComments);
      setCommentsLoading(
        cached?.commentsMode !== 'disabled' &&
        initialCachedComments.length === 0 &&
        (typeof navigator === 'undefined' || navigator.onLine)
      );

      const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;
      const isAndroidWebView = isAndroidApkWebView();
      let prefetchedCreatorId: string | null = null;
      if (cached && !isOfflineNow) {
        setVideo(cached);
        setLoading(false);
        if (cached.creatorId) {
          const cr = userService.getCachedUserProfile(cached.creatorId);
          if (cr) setCreator(cr);
          setCreatorFollowersReadyUid(userService.hasFullUserProfile(cached.creatorId) ? cached.creatorId : null);
          // Fire creator profile fetch IMMEDIATELY in parallel (do NOT wait behind video/IndexedDB fetches)
          prefetchedCreatorId = cached.creatorId;
          userService.getUserProfile(cached.creatorId, true).then(crProfile => {
            if (!isMounted || !crProfile) return;
            setCreator(crProfile);
            setCreatorFollowersReadyUid(cached.creatorId);
          }).catch(console.error);
        } else {
          setCreatorFollowersReadyUid(null);
        }
      } else {
        // When offline, resolve IndexedDB blob before mounting player so remote URL never stalls first
        setVideo(null);
        setCreator(null);
        setCreatorFollowersReadyUid(null);
        setLoading(true);
      }

      const offlinePromise = downloadService.getDownloadedVideo(videoId).then(offlineRecord => {
        if (!isMounted || !offlineRecord) return null;

        if (offlineRecord.isShort) {
          navigate('shorts', videoId);
          return { redirectedToShort: true as const };
        }

        let blobVideoUrl: string | null = null;
        let thumbUrl: string | undefined = offlineRecord.thumbnailUrl;

        if (offlineRecord.videoBlob && offlineRecord.videoBlob.size > 0) {
          blobVideoUrl = createPlayableVideoBlobUrl(offlineRecord.videoBlob);
          offlineBlobUrlsRef.current.push(blobVideoUrl);
        }
        if (offlineRecord.thumbnailBlob) {
          thumbUrl = URL.createObjectURL(offlineRecord.thumbnailBlob);
          offlineBlobUrlsRef.current.push(thumbUrl);
        }

        if (isOfflineNow && !blobVideoUrl) {
          return null;
        }

        const remoteFallbackUrl = cached?.videoUrl || offlineRecord.videoUrl || '';
        const preferRemoteOnlineInAndroidWebView = !isOfflineNow && isAndroidWebView && Boolean(remoteFallbackUrl);
        const primaryVideoUrl = preferRemoteOnlineInAndroidWebView
          ? remoteFallbackUrl
          : (blobVideoUrl || remoteFallbackUrl);
        const backupVideoUrl = preferRemoteOnlineInAndroidWebView
          ? (blobVideoUrl || undefined)
          : (blobVideoUrl && remoteFallbackUrl ? remoteFallbackUrl : undefined);
        const usingBlobAsPrimary = Boolean(blobVideoUrl) && primaryVideoUrl === blobVideoUrl;

        const fallback: Video = {
          ...(cached || {}),
          videoId: offlineRecord.videoId,
          title: offlineRecord.title,
          description: offlineRecord.description || cached?.description || '',
          videoUrl: primaryVideoUrl,
          videoParts: usingBlobAsPrimary ? undefined : cached?.videoParts,
          videoPartDurations: usingBlobAsPrimary ? undefined : cached?.videoPartDurations,
          fallbackVideoUrl: backupVideoUrl,
          fallbackVideoParts: usingBlobAsPrimary ? cached?.videoParts : undefined,
          fallbackVideoPartDurations: usingBlobAsPrimary ? cached?.videoPartDurations : undefined,
          thumbnailUrl: thumbUrl || cached?.thumbnailUrl || '',
          duration: Number.isFinite(offlineRecord.duration) ? offlineRecord.duration : (cached?.duration || 0),
          creatorId: offlineRecord.creatorId,
          creatorUsername: offlineRecord.creatorUsername,
          creatorDisplayName: offlineRecord.creatorDisplayName,
          creatorPhotoURL: offlineRecord.creatorPhotoURL,
          category: offlineRecord.category || cached?.category || 'General',
          tags: cached?.tags || [],
          visibility: cached?.visibility || 'public',
          viewsCount: cached?.viewsCount || 0,
          likesCount: cached?.likesCount || 0,
          commentsCount: cached?.commentsCount || 0,
          sharesCount: cached?.sharesCount || 0,
          isShort: false,
          status: 'published',
          createdAt: cached?.createdAt || offlineRecord.downloadedAt,
          updatedAt: cached?.updatedAt || offlineRecord.downloadedAt
        };

        setVideo(fallback);
        setLoading(false);
        setIsDownloaded(true);
        setIsUnlocked(true);
        setCheckingUnlock(false);

        return { redirectedToShort: false as const, blobVideoUrl, thumbUrl, fallback };
      }).catch(offlineErr => {
        console.warn('Offline video lookup failed:', offlineErr);
        return null;
      });

      if (isOfflineNow) {
        const offlineResult = await offlinePromise;
        if (!isMounted) return;
        if (offlineResult?.redirectedToShort) return;

        downloadService.getAllDownloads().then((allDownloads) => {
          if (!isMounted) return;
          const offlinePool: Video[] = allDownloads
            .filter((d) => !d.isShort && d.videoId !== videoId && Boolean(d.videoBlob && d.videoBlob.size > 0))
            .map((d) => {
              let thumbUrl = d.thumbnailUrl || '';
              if (d.thumbnailBlob) {
                thumbUrl = URL.createObjectURL(d.thumbnailBlob);
                offlineBlobUrlsRef.current.push(thumbUrl);
              }
              return {
                videoId: d.videoId,
                title: d.title,
                description: d.description || '',
                videoUrl: d.videoUrl || '',
                thumbnailUrl: thumbUrl,
                duration: d.duration || 0,
                creatorId: d.creatorId,
                creatorUsername: d.creatorUsername,
                creatorDisplayName: d.creatorDisplayName,
                creatorPhotoURL: d.creatorPhotoURL,
                category: d.category || 'General',
                tags: [],
                visibility: 'public',
                viewsCount: 0,
                likesCount: 0,
                commentsCount: 0,
                sharesCount: 0,
                isShort: false,
                status: 'published',
                createdAt: d.downloadedAt,
                updatedAt: d.downloadedAt
              };
            });
          // Strictly replace sidebar with actual downloaded videos only (even if empty [])
          setCandidateVideoPool(offlinePool);
        }).catch(() => {
          if (isMounted) setCandidateVideoPool([]);
        });

        if (offlineResult?.fallback) {
          const explicitTimeParam = Number(route.searchParams?.t || 0);
          setSeekState((prev) => ({
            videoId,
            time: Number.isFinite(explicitTimeParam) && explicitTimeParam > 0
              ? Math.floor(explicitTimeParam)
              : undefined,
            trigger: prev.videoId === videoId ? prev.trigger : 0,
          }));
          setComments([]);
          setCommentsLoading(false);
          return;
        }

        setVideo(null);
        setLoading(false);
        setCommentsLoading(false);
        setCheckingUnlock(false);
        return;
      }

      const remotePromise = videoService.getVideo(videoId);

      try {
        const [offlineResult, vid] = await Promise.all([offlinePromise, remotePromise]);
        if (!isMounted) return;
        if (offlineResult?.redirectedToShort) return;

        const offlineVideoUrl = offlineResult?.blobVideoUrl || null;
        const offlineThumbUrl = offlineResult?.thumbUrl;
        const offlineVideoFallback = offlineResult?.fallback || null;

        if (!vid) {
          if (!cached && !offlineVideoFallback) setVideo(null);
          setLoading(false);
          setCommentsLoading(false);
          return;
        }

        // If this is a short video, redirect to vertical Shorts viewer!
        if (vid.isShort) {
          navigate('shorts', videoId);
          return;
        }

        const preferRemoteOnlineInAndroidWebView = !isOfflineNow && isAndroidWebView && Boolean(vid.videoUrl);
        const mergedVideo: Video = preferRemoteOnlineInAndroidWebView
          ? {
              ...vid,
              fallbackVideoUrl: offlineVideoUrl || undefined,
              thumbnailUrl: offlineThumbUrl || vid.thumbnailUrl,
            }
          : offlineVideoUrl
            ? {
                ...vid,
                videoUrl: offlineVideoUrl,
                videoParts: undefined,
                videoPartDurations: undefined,
                fallbackVideoUrl: vid.videoUrl || undefined,
                fallbackVideoParts: vid.videoParts,
                fallbackVideoPartDurations: vid.videoPartDurations,
                thumbnailUrl: offlineThumbUrl || vid.thumbnailUrl,
              }
            : vid;

        // Set video object and close page loading IMMEDIATELY without restarting an already equivalent playable stream
        setVideo((prev) => {
          if (prev && prev.videoId === mergedVideo.videoId) {
            const sameSingleUrl =
              areMediaUrlsEquivalent(prev.videoUrl, mergedVideo.videoUrl) &&
              (prev.videoParts?.length || 0) === (mergedVideo.videoParts?.length || 0);
            if (sameSingleUrl) {
              return {
                ...mergedVideo,
                videoUrl: prev.videoUrl,
                videoParts: prev.videoParts,
                videoPartDurations: prev.videoPartDurations,
              };
            }
          }
          return mergedVideo;
        });
        setLoading(false);
        if (mergedVideo.commentsMode === 'disabled') {
          setComments([]);
          setCommentsLoading(false);
        } else {
          const isOwner = currentUser?.uid === mergedVideo.creatorId;
          if (commentService.getCachedComments(videoId, isOwner).length === 0) {
            setCommentsLoading(true);
          }
          commentService.getComments(videoId, isOwner, mergedVideo.commentsMode === 'hold').then(commList => {
            if (!isMounted) return;
            setComments(prev => {
              const unsynced = prev.filter(c =>
                c.commentId.startsWith('temp-') &&
                !commList.some(remote => remote.commentId === c.commentId)
              );
              return [...unsynced, ...commList];
            });
            setVideo(prev => prev ? {
              ...prev,
              commentsCount: Math.max(prev.commentsCount || 0, commList.filter(c => c.status !== 'pending').length)
            } : prev);
            setCommentsLoading(false);
          }).catch(err => {
            console.error(err);
            if (isMounted) setCommentsLoading(false);
          });
        }

        // Check Paid Video Access
        if (mergedVideo.isPaid && (mergedVideo.price || 0) > 0 && !offlineVideoFallback) {
          if (currentUser?.uid === mergedVideo.creatorId || currentUserProfile?.role === 'admin') {
            setIsUnlocked(true);
            setCheckingUnlock(false);
          } else if (currentUser) {
            paidVideoService.hasUserPurchasedVideo(currentUser.uid, mergedVideo.videoId).then(unlocked => {
              if (isMounted) {
                setIsUnlocked(unlocked);
                setCheckingUnlock(false);
              }
            }).catch(() => {
              if (isMounted) setCheckingUnlock(false);
            });
          } else {
            setIsUnlocked(false);
            setCheckingUnlock(false);
          }
        } else {
          setIsUnlocked(true);
          setCheckingUnlock(false);
        }

        // Secondary background fetches (Non-blocking)
        videoService.incrementViewCount(videoId).catch(console.error);
        recommendationService.recordVideoWatch(videoId, currentUser?.uid);
        
        // Only seek on explicit ?t= timestamp (such as History items or timestamped share links)
        const isLiveVideo = Boolean(mergedVideo.isLive);
        const explicitTimeParam = Number(route.searchParams?.t || 0);
        if (Number.isFinite(explicitTimeParam) && explicitTimeParam > 0 && !isLiveVideo) {
          setSeekState((prev) => ({
            videoId,
            time: Math.floor(explicitTimeParam),
            trigger: prev.videoId === videoId ? prev.trigger : 0,
          }));
        } else {
          setSeekState((prev) => ({
            videoId,
            time: undefined,
            trigger: prev.videoId === videoId ? prev.trigger : 0,
          }));
          if (isLiveVideo) {
            playbackProgressService.clearProgress(videoId, currentUser?.uid);
          }
        }

        if (mergedVideo.creatorId && mergedVideo.creatorId !== prefetchedCreatorId) {
          userService.getUserProfile(mergedVideo.creatorId, true).then(crProfile => {
            if (isMounted && crProfile) {
              setCreator(crProfile);
              setCreatorFollowersReadyUid(mergedVideo.creatorId);
              
              // NEW: Lazy migration - Sync video metadata if it's outdated
              if (mergedVideo.creatorPhotoURL !== crProfile.photoURL || 
                  mergedVideo.creatorDisplayName !== crProfile.displayName || 
                  mergedVideo.creatorUsername !== crProfile.username) {
                videoService.editVideo(mergedVideo.videoId, {
                  creatorPhotoURL: crProfile.photoURL,
                  creatorDisplayName: crProfile.displayName,
                  creatorUsername: crProfile.username
                }).catch(console.error);
              }
            }
          }).catch(console.error);
        }

        // Check offline downloaded status
        downloadService.isDownloaded(videoId).then(isD => {
          if (isMounted) setIsDownloaded(isD || Boolean(offlineVideoFallback));
        }).catch(console.error);

        // Fetch only a lightweight initial batch of public videos; additional pages lazy-load on scroll or category filter selection
        const sidebarInitialLimit = typeof window !== 'undefined' && window.innerWidth < 768 ? 8 : 12;
        const allEntry = getOrCreatePaginationEntry('All');
        if (!allEntry.fetchedOnce && !allEntry.inFlight) {
          allEntry.inFlight = true;
          videoService.getVideosPage({ isShort: false, limit: sidebarInitialLimit }).then((page) => {
            allEntry.cursor = page.lastDoc;
            allEntry.hasMore = page.hasMore;
            allEntry.fetchedOnce = true;
            if (!isMounted) return;
            if (selectedCategoryFilter === 'All') {
              setHasMoreRemoteSidebar(page.hasMore);
            }
            if (page.videos.length > 0) {
              mergeIntoCandidatePool(page.videos);
              const activeVid = currentVideoRef.current;
              if (activeVid && activeSidebarListKeyRef.current === `${activeVid.videoId}__All`) {
                appendToStableSidebarList(`${activeVid.videoId}__All`, 'All', activeVid, page.videos);
              }
            }
          }).catch(console.error).finally(() => {
            allEntry.inFlight = false;
          });
        }

      } catch (err) {
        console.error('Watch loading error:', err);
        if (isMounted) {
          setLoading(false);
          setCommentsLoading(false);
        }
      }
    };

    loadVideoDetails();

    return () => {
      isMounted = false;
    };
  }, [videoId]);

  // Separate non-blocking user interaction checks (liked, saved, subscribed, history)
  useEffect(() => {
    const likeSyncVersion = ++likeSyncVersionRef.current;
    const subscriptionSyncVersion = ++subscriptionSyncVersionRef.current;
    if (!videoId || !activeUid) {
      setLiked(false);
      setSaved(false);
      setSubscribed(false);
      return;
    }
    let isMounted = true;

    // Synchronous instant state from local cache before async revalidation (prevents Follow reset flash on reload)
    setLiked(likeService.hasLikedSync(videoId, activeUid));
    const cachedPlaylists = playlistService.getCachedUserPlaylists(activeUid);
    const inCachedPlaylist = cachedPlaylists.some(p => (p.videoIds || []).includes(videoId));
    setSaved(savedVideoService.isSavedSync(activeUid, videoId) || inCachedPlaylist);
    if (video?.creatorId) {
      setSubscribed(subscriptionService.isSubscribedSync(activeUid, video.creatorId, video.creatorUsername));
    }

    if (currentUser?.uid && (typeof navigator === 'undefined' || navigator.onLine)) {
      if (video) {
        if (!isPlaylistPlayback && !video.isLive) {
          const explicitTimeParam = Number(route.searchParams?.t || 0);
          const initialHistoryProgress =
            Number.isFinite(explicitTimeParam) && explicitTimeParam > 0
              ? Math.floor(explicitTimeParam)
              : undefined;
          historyService.addToHistory(currentUser.uid, video, initialHistoryProgress).catch(console.error);
        } else {
          historyService.addToHistory(currentUser.uid, video, 0).catch(console.error);
        }
      }
      likeService.hasLiked(videoId, currentUser.uid)
        .then(isL => {
          if (isMounted && likeSyncVersionRef.current === likeSyncVersion) setLiked(isL);
        })
        .catch(console.error);
      Promise.all([
        savedVideoService.isSaved(currentUser.uid, videoId).catch(() => false),
        playlistService.getUserPlaylists(currentUser.uid, currentUserProfile?.username, currentUserProfile?.displayName).catch(() => [])
      ]).then(([isWatchLaterSaved, userPlaylists]) => {
        if (!isMounted) return;
        const inAnyPlaylist = userPlaylists.some(p => (p.videoIds || []).includes(videoId));
        setSaved(Boolean(isWatchLaterSaved || inAnyPlaylist));
      }).catch(console.error);
      if (video?.creatorId) {
        subscriptionService.isSubscribed(currentUser.uid, video.creatorId, video.creatorUsername)
          .then(isSub => {
            if (isMounted && subscriptionSyncVersionRef.current === subscriptionSyncVersion) setSubscribed(isSub);
          })
          .catch(console.error);
      }
      // Track unique daily watch mission progress (prevents repeat-refresh farming)
      if (video?.videoId) {
        dailyMissionService.recordProgress(currentUser.uid, 'watch_videos', video.videoId, {
          isSelfContent: currentUser.uid === video.creatorId,
        });
      }
    }

    return () => {
      isMounted = false;
    };
  }, [videoId, activeUid, currentUser?.uid, video?.videoId, video?.creatorId, video?.creatorUsername]);

  // Save playback progress & flush valid watch telemetry on page exit, back button, or tab switch
  useEffect(() => {
    const flushWatchTelemetry = () => {
      const t = watchTelemetryRef.current;
      if (
        video &&
        !video.isShort &&
        !video.isLive &&
        t.videoId === video.videoId &&
        t.bufferedSec >= 3 &&
        !(currentUser?.uid && currentUser.uid === video.creatorId)
      ) {
        const deltaSeconds = t.bufferedSec;
        const suspicious = t.isSuspiciousTick;
        t.bufferedSec = 0;
        t.isSuspiciousTick = false;
        void monetizationService.recordWatchHeartbeat({
          videoId: video.videoId,
          creatorId: video.creatorId,
          viewerUid: currentUser?.uid,
          deltaSeconds,
          videoDuration: video.duration || 0,
          isShort: video.isShort,
          isLive: video.isLive,
          isAnomalySuspected: suspicious,
        });
      }
    };

    const handleSaveCurrentProgress = () => {
      const isLiveVideo = Boolean(video?.isLive);
      if (video && !isPlaylistPlayback && !isLiveVideo && lastSavedProgressRef.current > 0) {
        playbackProgressService.saveProgress(video.videoId, lastSavedProgressRef.current, video.duration || 0, currentUser?.uid);
      }
      flushWatchTelemetry();
    };
    window.addEventListener('beforeunload', handleSaveCurrentProgress);
    document.addEventListener('visibilitychange', handleSaveCurrentProgress);
    return () => {
      window.removeEventListener('beforeunload', handleSaveCurrentProgress);
      document.removeEventListener('visibilitychange', handleSaveCurrentProgress);
      handleSaveCurrentProgress();
    };
  }, [video, currentUser?.uid]);

  const isVideoSwitching = Boolean(videoId && video && video.videoId !== videoId);
  if (loading || isVideoSwitching) {
    return (
      <div className="w-full max-w-[1750px] 2xl:max-w-[1800px] mx-auto p-0 sm:px-4 md:px-6 lg:px-8 pb-12">
        <div className="flex flex-col lg:flex-row gap-6 items-start justify-center">
          <div className="w-full flex-1 min-w-0 max-w-[1280px] space-y-4">
            <div className="w-full aspect-video max-h-[calc(100vh-169px)] min-h-[220px] sm:min-h-[360px] bg-slate-900 dark:bg-[#0f0f0f] animate-pulse rounded-none sm:rounded-2xl relative overflow-hidden" />
            <div className="space-y-3 pt-4 px-4 sm:px-0">
              <div className="h-8 bg-slate-100 dark:bg-[#1e293b] rounded-2xl w-3/4 animate-pulse" />
              <div className="flex gap-2">
                <div className="h-10 w-10 bg-slate-100 dark:bg-[#1e293b] rounded-full animate-pulse" />
                <div className="space-y-2 flex-1">
                  <div className="h-4 bg-slate-100 dark:bg-[#1e293b] rounded-lg w-1/4 animate-pulse" />
                  <div className="h-3 bg-slate-100 dark:bg-[#1e293b] rounded-lg w-1/6 animate-pulse" />
                </div>
              </div>
            </div>
          </div>
          <div className="w-full lg:w-[376px] xl:w-[400px] shrink-0 space-y-3.5 px-0 sm:px-0">
            <div className="px-3.5 sm:px-0 flex items-center gap-2">
              <div className="h-8 w-16 rounded-lg bg-slate-100 dark:bg-white/[0.06] animate-pulse" />
              <div className="h-8 w-20 rounded-lg bg-slate-100 dark:bg-white/[0.06] animate-pulse" />
              <div className="h-8 w-16 rounded-lg bg-slate-100 dark:bg-white/[0.06] animate-pulse" />
            </div>
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="flex flex-col md:flex-row gap-3 animate-pulse">
                <div className="w-full md:w-[168px] aspect-video bg-slate-100 dark:bg-white/[0.06] rounded-none sm:rounded-lg shrink-0" />
                <div className="flex items-start gap-3 flex-1 px-3.5 sm:px-0 md:py-0.5">
                  <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-white/[0.06] shrink-0 md:hidden" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 bg-slate-100 dark:bg-white/[0.06] rounded w-11/12" />
                    <div className="h-3 bg-slate-100 dark:bg-white/[0.06] rounded w-2/3" />
                    <div className="h-2.5 bg-slate-100 dark:bg-white/[0.06] rounded w-1/2" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!video) {
    const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;
    if (typeof document !== 'undefined') {
      document.title = isOfflineNow ? "You're offline – SocialIndia" : 'Video Removed or Not Available – SocialIndia';
      let robotsMeta = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
      if (robotsMeta) {
        robotsMeta.setAttribute('content', 'noindex, nofollow');
      }
    }
    return (
      <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
        {isOfflineNow ? (
          <>
            <div className="w-16 h-16 rounded-full bg-slate-100 dark:bg-[#212121] text-slate-700 dark:text-slate-200 flex items-center justify-center mb-4">
              <WifiOff className="w-8 h-8" />
            </div>
            <h3 className="text-lg font-bold">{isHindi ? 'आप ऑफ़लाइन हैं' : "You're offline"}</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
              {isHindi
                ? 'यह वीडियो डाउनलोड नहीं है। अपने सहेजे गए वीडियो देखने के लिए डाउनलोड्स खोलें।'
                : "This video isn't downloaded. Open Downloads to watch your saved videos offline."}
            </p>
            <button
              onClick={() => navigate('downloads')}
              className="mt-5 px-5 py-2.5 bg-[#065fd4] dark:bg-[#3ea6ff] text-white dark:text-[#0f0f0f] font-bold rounded-full text-xs cursor-pointer"
            >
              {isHindi ? 'डाउनलोड्स पर जाएं' : 'Go to Downloads'}
            </button>
          </>
        ) : (
          <>
            <AlertTriangle className="w-12 h-12 text-amber-500 mb-4" />
            <h3 className="text-lg font-bold">Video Could Not Be Found</h3>
            <p className="text-sm text-slate-500 mt-1 max-w-sm">This video may have been removed or set to private by the creator.</p>
            <button 
              onClick={() => navigate('home')}
              className="mt-4 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl text-xs cursor-pointer"
            >
              Return Home
            </button>
          </>
        )}
      </div>
    );
  }

  const parsedMedia = parseVideoUrl(video.videoUrl);

  const effectiveUserProfile: User | null = currentUser
    ? (currentUserProfile || {
        uid: currentUser.uid,
        username: currentUser.email?.split('@')[0] || 'user',
        displayName: currentUser.displayName || currentUser.email?.split('@')[0] || 'User',
        photoURL: currentUser.photoURL || '',
        role: 'user',
        isVerified: false,
        isPro: false,
        status: 'active',
        followersCount: 0,
        followingCount: 0,
        videosCount: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      })
    : null;

  const handleLikeToggle = async () => {
    if (!currentUser || !effectiveUserProfile) {
      addToast('Please sign in to like videos.', 'info');
      navigate('signin');
      return;
    }

    const previouslyLiked = liked;
    likeSyncVersionRef.current += 1;

    // Optimistic Update (INSTANT reaction!)
    setLiked(!previouslyLiked);
    setVideo(prev => {
      if (!prev) return null;
      return {
        ...prev,
        likesCount: Math.max(0, prev.likesCount + (previouslyLiked ? -1 : 1))
      };
    });

    try {
      if (previouslyLiked) {
        await likeService.unlikeVideo(video.videoId, currentUser.uid);
      } else {
        const isSelfVideo = Boolean(video.creatorId && currentUser.uid === video.creatorId);
        if (isSelfVideo) {
          addToast(
            isHindi
              ? 'खुद के वीडियो का लाइक डेली मिशन में गिना नहीं जाता।'
              : "Liking your own video doesn't count toward daily missions.",
            'info'
          );
        } else {
          dailyMissionService.recordProgress(currentUser.uid, 'like_videos', video.videoId);
        }
        await likeService.likeVideo(video.videoId, currentUser.uid, video);

        notificationService.createNotification(video.creatorId, effectiveUserProfile, 'like', {
          videoId: video.videoId,
          videoTitle: video.title
        }).catch(console.error);
      }
    } catch (err) {
      console.warn('Like sync warning:', err);
    }
  };

  const handleSaveToggle = async () => {
    if (!currentUser) {
      addToast('Please sign in to save videos.', 'info');
      navigate('signin');
      return;
    }

    const nextSaved = !saved;
    setSaved(nextSaved);
    try {
      if (!nextSaved) {
        await savedVideoService.unsaveVideo(currentUser.uid, video.videoId);
      } else {
        await savedVideoService.saveVideo(currentUser.uid, video);
      }
    } catch (err) {
      console.warn('Save sync warning:', err);
    }
  };

  const handleSubscribeToggle = async () => {
    if (!currentUser || !effectiveUserProfile) {
      addToast('Please sign in to follow this creator.', 'info');
      navigate('signin');
      return;
    }
    if (isSubscribing) return;
    setIsSubscribing(true);
    const subscriptionActionVersion = ++subscriptionSyncVersionRef.current;

    const previousSubState = subscribed;
    const nextSubState = !previousSubState;

    // 100% INSTANT OPTIMISTIC UPDATE (0ms latency, YouTube style!)
    setSubscribed(nextSubState);
    setCreator(prev => prev ? { 
      ...prev, 
      followersCount: Math.max(0, (prev.followersCount || 0) + (nextSubState ? 1 : -1)) 
    } : null);

    try {
      const isSub = await subscriptionService.toggleSubscription(currentUser.uid, video.creatorId, {
        username: video.creatorUsername,
        displayName: video.creatorDisplayName,
        photoURL: video.creatorPhotoURL
      }, nextSubState);
      if (subscriptionSyncVersionRef.current === subscriptionActionVersion) {
        setSubscribed(isSub);
      }

      if (isSub) {
        notificationService.createNotification(video.creatorId, effectiveUserProfile, 'follow', {}).catch(console.error);
      }
    } catch (err) {
      console.warn('Subscription sync warning:', err);
    } finally {
      setIsSubscribing(false);
    }
  };

  const handleShare = () => {
    if (!video) return;
    const shareUrl = `${window.location.origin}/watch/${video.videoId}`;
    const currentProgress = Math.max(0, Math.floor(lastSavedProgressRef.current || 0));
    openShareModal({
      url: shareUrl,
      title: video.title,
      description: video.description,
      thumbnailUrl: video.thumbnailUrl,
      startTimeSeconds: currentProgress,
      mediaType: 'video',
      videoId: video.videoId,
      videoUrl: video.videoUrl,
      isShort: video.isShort,
      isPaid: video.isPaid,
      creatorId: video.creatorId,
      creatorUsername: video.creatorUsername,
      creatorDisplayName: video.creatorDisplayName,
    });
  };

  const handleDownloadToggle = async () => {
    if (!video) return;

    if (isDownloaded) {
      if (window.confirm(isHindi ? 'क्या इस वीडियो को ऑफ़लाइन डाउनलोड्स से हटाएं?' : 'Delete this video from offline downloads?')) {
        try {
          await downloadService.deleteDownload(video.videoId);
          setIsDownloaded(false);
          addToast(isHindi ? 'वीडियो ऑफ़लाइन डाउनलोड्स से हटा दिया गया।' : 'Video removed from offline downloads.', 'info');
        } catch (err) {
          addToast(isHindi ? 'डाउनलोड हटाने में विफल।' : 'Failed to remove download.', 'error');
        }
      }
      return;
    }

    if (downloadProgress !== null) return; // already in progress

    setDownloadProgress(3);
    addToast(isHindi ? 'ऑफ़लाइन डाउनलोड शुरू हो रहा है...' : 'Starting offline download...', 'info');

    try {
      await downloadService.downloadVideo(video, (percent) => {
        setDownloadProgress(percent);
      });
      setIsDownloaded(true);
      setDownloadProgress(null);
      addToast(isHindi ? 'वीडियो डाउनलोड हो गया! अब आप इसे डाउनलोड्स में बिना इंटरनेट देख सकते हैं।' : 'Video downloaded! You can now watch it offline without internet in Downloads.', 'success');
    } catch (err) {
      console.error('Download error:', err);
      setDownloadProgress(null);
      addToast(isHindi ? 'वीडियो डाउनलोड करने में विफल।' : 'Failed to download video stream.', 'error');
    }
  };

  const handleWatchLaterToggle = async (targetVideo: Video) => {
    if (!currentUser) {
      setActiveRelatedMenuId(null);
      navigate('signin');
      return;
    }
    const isCurrentlySaved = !!savedWatchLaterMap[targetVideo.videoId] || savedVideoService.isSavedSync(currentUser.uid, targetVideo.videoId);
    const nextSaved = !isCurrentlySaved;
    setSavedWatchLaterMap(prev => ({
      ...prev,
      [targetVideo.videoId]: nextSaved
    }));
    if (targetVideo.videoId === video.videoId) {
      setSaved(nextSaved);
    }
    setActiveRelatedMenuId(null);

    try {
      if (nextSaved) {
        await Promise.all([
          savedVideoService.saveVideo(currentUser.uid, targetVideo),
          playlistService.syncVideoInSavedPlaylist(
            currentUser.uid,
            targetVideo,
            true,
            currentUserProfile?.username,
            currentUserProfile?.displayName
          )
        ]);
      } else {
        await Promise.all([
          savedVideoService.unsaveVideo(currentUser.uid, targetVideo.videoId),
          playlistService.syncVideoInSavedPlaylist(
            currentUser.uid,
            targetVideo,
            false,
            currentUserProfile?.username,
            currentUserProfile?.displayName
          )
        ]);
      }
    } catch (err) {
      console.warn('Watch later sync warning:', err);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!video || video.commentsMode === 'disabled') return;
    if (!currentUser || !effectiveUserProfile) {
      addToast('Please sign in to leave comments.', 'info');
      navigate('signin');
      return;
    }
    if (isPostingComment) return;
    const textToPost = newCommentText.trim();
    if (!textToPost) return;

    setIsPostingComment(true);

    const tempCommentId = `temp-${Date.now()}`;
    const now = new Date().toISOString();
    const tempComment: Comment = {
      commentId: tempCommentId,
      videoId: video.videoId,
      uid: currentUser.uid,
      username: effectiveUserProfile.username,
      displayName: effectiveUserProfile.displayName,
      photoURL: effectiveUserProfile.photoURL || '',
      text: textToPost,
      status: video.commentsMode === 'hold' ? 'pending' : 'published',
      likesCount: 0,
      createdAt: now,
      updatedAt: now
    };

    // Optimistic state update (0 milliseconds!)
    setComments(prev => [tempComment, ...prev]);
    setVisibleCommentsCount(prev => Math.max(prev, COMMENTS_PAGE_SIZE));
    setNewCommentText('');
    if (tempComment.status === 'published') {
      setVideo(prev => prev ? { ...prev, commentsCount: prev.commentsCount + 1 } : null);
    }

    try {
      const realComment = await commentService.addComment(video.videoId, {
        uid: currentUser.uid,
        username: effectiveUserProfile.username,
        displayName: effectiveUserProfile.displayName,
        photoURL: effectiveUserProfile.photoURL || '',
        text: textToPost,
        status: video.commentsMode === 'hold' ? 'pending' : 'published'
      });

      // Replace the temporary comment with the persisted comment
      setComments(prev => prev.map(c => c.commentId === tempCommentId ? realComment : c));

      if (realComment.status === 'pending') {
        addToast('Your comment was sent for review.', 'info');
      } else {
        dailyMissionService.recordProgress(currentUser.uid, 'comment_videos', video.videoId, {
          isSelfContent: currentUser.uid === video.creatorId,
        });
        notificationService.createNotification(video.creatorId, effectiveUserProfile, 'comment', {
          videoId: video.videoId,
          commentId: realComment.commentId,
          message: textToPost
        }).catch(console.error);
      }
    } catch (err) {
      console.warn('Comment sync warning:', err);
    } finally {
      setIsPostingComment(false);
    }
  };

  const handleApproveComment = async (commentId: string) => {
    if (!video || !isVideoOwner) return;
    try {
      await commentService.approveComment(video.videoId, commentId);
      setComments(prev => prev.map(comment =>
        comment.commentId === commentId ? { ...comment, status: 'published' } : comment
      ));
      setVideo(prev => prev ? { ...prev, commentsCount: (prev.commentsCount || 0) + 1 } : prev);
      addToast('Comment approved.', 'success');
    } catch (error) {
      console.error('Failed to approve comment:', error);
      addToast('Could not approve this comment.', 'error');
    }
  };

  const handleCommentDelete = async (commentId: string) => {
    if (window.confirm('Delete this comment?')) {
      try {
        const deletedComment = comments.find(comment => comment.commentId === commentId);
        await commentService.deleteComment(video.videoId, commentId);
        setComments(prev => prev.filter(c => c.commentId !== commentId));
        if (deletedComment?.status !== 'pending') {
          setVideo(prev => prev ? { ...prev, commentsCount: Math.max(0, prev.commentsCount - 1) } : null);
        }
        addToast('Comment deleted.', 'info');
      } catch (err) {
        addToast('Failed to delete comment.', 'error');
      }
    }
  };

  const handleCommentEdit = async (commentId: string) => {
    if (!editingCommentText.trim()) return;
    try {
      await commentService.editComment(video.videoId, commentId, editingCommentText.trim());
      setComments(prev => prev.map(c => c.commentId === commentId ? { ...c, text: editingCommentText.trim() } : c));
      setEditingCommentId(null);
      addToast('Comment updated successfully.', 'success');
    } catch (err) {
      addToast('Failed to edit comment.', 'error');
    }
  };

  const handleLikeComment = async (targetComment: Comment) => {
    if (!currentUser) {
      addToast('Please sign in to like comments.', 'info');
      navigate('signin');
      return;
    }
    const isCurrentlyLiked = likedCommentIds.has(targetComment.commentId);
    const isCurrentlyDisliked = dislikedCommentIds.has(targetComment.commentId);

    // Optimistic reaction update
    setLikedCommentIds(prev => {
      const next = new Set(prev);
      if (isCurrentlyLiked) {
        next.delete(targetComment.commentId);
      } else {
        next.add(targetComment.commentId);
      }
      return next;
    });

    if (isCurrentlyDisliked) {
      setDislikedCommentIds(prev => {
        const next = new Set(prev);
        next.delete(targetComment.commentId);
        return next;
      });
    }

    setComments(prev => prev.map(c => {
      if (c.commentId === targetComment.commentId) {
        const diff = isCurrentlyLiked ? -1 : 1;
        return {
          ...c,
          likesCount: Math.max(0, (c.likesCount || 0) + diff)
        };
      }
      return c;
    }));

    try {
      if (isCurrentlyLiked) {
        await commentService.unlikeComment(video.videoId, targetComment.commentId, currentUser.uid);
      } else {
        await commentService.likeComment(video.videoId, targetComment.commentId, currentUser.uid);
      }
    } catch (err) {
      console.warn('Failed to update comment like:', err);
    }
  };

  const handleDislikeComment = async (targetComment: Comment) => {
    if (!currentUser) {
      addToast('Please sign in to dislike comments.', 'info');
      navigate('signin');
      return;
    }
    const isCurrentlyDisliked = dislikedCommentIds.has(targetComment.commentId);
    const isCurrentlyLiked = likedCommentIds.has(targetComment.commentId);

    // Optimistic reaction update
    setDislikedCommentIds(prev => {
      const next = new Set(prev);
      if (isCurrentlyDisliked) {
        next.delete(targetComment.commentId);
      } else {
        next.add(targetComment.commentId);
      }
      return next;
    });

    if (isCurrentlyLiked) {
      setLikedCommentIds(prev => {
        const next = new Set(prev);
        next.delete(targetComment.commentId);
        return next;
      });
      setComments(prev => prev.map(c => {
        if (c.commentId === targetComment.commentId) {
          return {
            ...c,
            likesCount: Math.max(0, (c.likesCount || 0) - 1)
          };
        }
        return c;
      }));
    }

    try {
      if (isCurrentlyDisliked) {
        await commentService.undislikeComment(video.videoId, targetComment.commentId, currentUser.uid);
      } else {
        await commentService.dislikeComment(video.videoId, targetComment.commentId, currentUser.uid);
      }
    } catch (err) {
      console.warn('Failed to update comment dislike:', err);
    }
  };

  const handleHeartComment = async (targetComment: Comment) => {
    if (!currentUser || currentUser.uid !== video?.creatorId) return;
    const nextHeart = !targetComment.hasCreatorHeart;

    // Optimistic heart update
    setComments(prev => prev.map(c => {
      if (c.commentId === targetComment.commentId) {
        return {
          ...c,
          hasCreatorHeart: nextHeart
        };
      }
      return c;
    }));

    try {
      await commentService.heartComment(video.videoId, targetComment.commentId, nextHeart);
      addToast(nextHeart ? 'Loved this comment ❤️' : 'Removed heart from comment', 'success');
    } catch (err) {
      console.warn('Failed to heart comment:', err);
    }
  };

  const handlePinComment = async (commentId: string, shouldPin: boolean) => {
    if (!video) return;
    try {
      await commentService.pinComment(video.videoId, commentId, shouldPin);
      setComments(prev => {
        const updated = prev.map(c => {
          if (c.commentId === commentId) {
            return { ...c, isPinned: shouldPin };
          }
          if (shouldPin && c.isPinned) {
            return { ...c, isPinned: false };
          }
          return c;
        });
        return updated.sort((a, b) => {
          if (a.isPinned && !b.isPinned) return -1;
          if (!a.isPinned && b.isPinned) return 1;
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        });
      });
      addToast(shouldPin ? 'Comment pinned to the top!' : 'Comment unpinned.', 'success');
    } catch (err) {
      console.error('Pin error', err);
      addToast('Failed to update pinned comment.', 'error');
    }
  };

  const submitReportHandler = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      addToast('Please sign in to report content.', 'info');
      return;
    }

    try {
      await reportService.submitReport(
        currentUser.uid,
        reportType,
        reportTargetId,
        reportReason,
        reportDetails
      );
      setReportModalOpen(false);
      setReportDetails('');
      addToast('Content reported successfully. Review team has been notified.', 'success');
    } catch (err) {
      addToast('Failed to submit report.', 'error');
    }
  };

  // Helper to render text with clickable links and hashtags
  const renderCommentText = (text: string) => {
    return <RichText text={text} />;
  };

  const handleReplyClick = (commentId: string) => {
    setEditingCommentId(`reply-${commentId}`);
    setEditingCommentText('');
  };

  const handleUnlockVideo = async () => {
    if (!currentUser) {
      addToast('Please sign in to unlock this video.', 'info');
      navigate('signin');
      return;
    }
    if (!video) return;

    const walletBal = currentUserProfile?.walletBalance || 0;
    const bonusBal = currentUserProfile?.bonusBalance || 0;
    const totalBal = Number((walletBal + bonusBal).toFixed(2));
    const price = video.price || 0;

    if (totalBal < price) {
      addToast(`Insufficient balance! Price is ₹${price}, your balance is ₹${totalBal.toFixed(2)}. Please top up your wallet.`, 'error');
      return;
    }

    setIsPurchasing(true);
    setUnlockError('');
    try {
      await paidVideoService.purchaseVideo(currentUser.uid, video);
      setIsUnlocked(true);
      await refreshProfile();
      addToast(`🎉 Payment successful! Video unlocked for ₹${price}. Enjoy watching!`, 'success');
    } catch (err: any) {
      setUnlockError(err.message || 'Payment failed.');
      addToast(err.message || 'Payment failed.', 'error');
    } finally {
      setIsPurchasing(false);
    }
  };

  const handlePostReply = async (parentCommentId: string) => {
    if (!video || video.commentsMode === 'disabled') return;
    if (!currentUser || !effectiveUserProfile) {
      addToast('Please sign in to reply.', 'info');
      navigate('signin');
      return;
    }
    if (!editingCommentText.trim()) return;

    const replyText = editingCommentText.trim();
    const tempReplyId = `temp-reply-${Date.now()}`;
    const now = new Date().toISOString();

    const tempReply: Comment = {
      commentId: tempReplyId,
      videoId: video!.videoId,
      uid: currentUser.uid,
      username: effectiveUserProfile.username,
      displayName: effectiveUserProfile.displayName,
      photoURL: effectiveUserProfile.photoURL || '',
      text: replyText,
      status: video.commentsMode === 'hold' ? 'pending' : 'published',
      likesCount: 0,
      parentCommentId,
      createdAt: now,
      updatedAt: now
    };

    // Instant optimistic render (0ms!)
    setComments(prev => [...prev, tempReply]);
    setExpandedReplies(prev => ({ ...prev, [parentCommentId]: true }));
    setEditingCommentId(null);
    setEditingCommentText('');
    if (tempReply.status === 'published') {
      setVideo(prev => prev ? { ...prev, commentsCount: prev.commentsCount + 1 } : null);
    }

    try {
      const newReply = await commentService.addComment(video!.videoId, {
        uid: currentUser.uid,
        username: effectiveUserProfile.username,
        displayName: effectiveUserProfile.displayName,
        photoURL: effectiveUserProfile.photoURL || '',
        text: replyText,
        status: video.commentsMode === 'hold' ? 'pending' : 'published',
        parentCommentId
      });

      setComments(prev => prev.map(c => c.commentId === tempReplyId ? newReply : c));
    } catch (err) {
      console.warn('Reply sync warning:', err);
    }
  };

  const toggleCommentDropdown = (id: string) => {
    commentDropdownRef.current[id] = !commentDropdownRef.current[id];
    forceUpdate({});
  };

  const renderPlayer = () => {
    if (video?.isPaid && (video?.price || 0) > 0 && !isUnlocked && !isVideoOwner && currentUserProfile?.role !== 'admin') {
      return (
      <div className={`relative w-full ${isTheaterMode ? 'h-[min(calc(100vh-140px),56.25vw)] min-h-[380px] sm:min-h-[480px] max-h-[calc(100vh-100px)] rounded-none' : 'aspect-video max-h-[calc(100vh-169px)] min-h-[220px] sm:min-h-[360px] rounded-none sm:rounded-2xl'} overflow-hidden bg-slate-900 border border-slate-800 shadow-2xl flex items-center justify-center p-6 text-center`}>
        {video.thumbnailUrl && (
          <img 
            src={video.thumbnailUrl} 
            alt={video.title} 
            className="absolute inset-0 w-full h-full object-cover blur-xl opacity-25 scale-105"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/85 to-slate-900/60" />

        <div className="relative z-10 max-w-md w-full space-y-4 text-white">
          <div className="w-14 h-14 rounded-3xl bg-gradient-to-tr from-amber-500 to-emerald-500 text-white flex items-center justify-center mx-auto shadow-xl shadow-amber-500/25">
            <Lock className="w-7 h-7 stroke-[2.5]" />
          </div>

          <div className="space-y-1">
            <span className="inline-block px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-400 border border-amber-500/30">
              Exclusive Paid Video
            </span>
            <h2 className="text-lg sm:text-xl font-black tracking-tight line-clamp-1">{video.title}</h2>
            <p className="text-xs text-slate-300 font-medium">
              By <strong>@{video.creatorUsername}</strong>. Unlock full video access for lifetime.
            </p>
          </div>

          <div className="p-4 bg-white/10 backdrop-blur-md rounded-2xl border border-white/10 space-y-2 text-left">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-300">Access Fee:</span>
              <span className="text-xl font-black font-mono text-emerald-400">
                ₹{video.price} INR
              </span>
            </div>

            <div className="h-px bg-white/10" />

            <div className="flex items-center justify-between text-[11px] font-medium text-slate-300">
              <span>Your Wallet Balance:</span>
              <span className="font-mono font-bold text-white">
                ₹{(currentUserProfile?.walletBalance || 0).toFixed(2)}
              </span>
            </div>
            {(currentUserProfile?.bonusBalance || 0) > 0 && (
              <div className="flex items-center justify-between text-[11px] font-medium text-amber-300">
                <span>Bonus Money Available:</span>
                <span className="font-mono font-bold">
                  +₹{(currentUserProfile?.bonusBalance || 0).toFixed(2)}
                </span>
              </div>
            )}
          </div>

          {unlockError && (
            <div className="p-2.5 bg-rose-500/20 border border-rose-500/40 rounded-xl text-rose-300 text-xs font-bold">
              {unlockError}
            </div>
          )}

          <div className="flex flex-col gap-2.5 pt-1">
            {((currentUserProfile?.walletBalance || 0) + (currentUserProfile?.bonusBalance || 0)) >= (video.price || 0) ? (
              <button
                onClick={handleUnlockVideo}
                disabled={isPurchasing}
                className="w-full py-3.5 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white font-black text-xs uppercase tracking-wider rounded-2xl shadow-lg shadow-emerald-500/30 transition-all cursor-pointer flex items-center justify-center gap-2 active:scale-95"
              >
                {isPurchasing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>Pay ₹{video.price} & Unlock Video</span>
              </button>
            ) : (
              <div className="space-y-2">
                <div className="p-2 bg-amber-500/20 border border-amber-500/30 rounded-xl text-[11px] font-bold text-amber-300">
                  Insufficient Balance (Need ₹{((video.price || 0) - ((currentUserProfile?.walletBalance || 0) + (currentUserProfile?.bonusBalance || 0))).toFixed(2)} more)
                </div>
                <button
                  onClick={() => navigate('settings')}
                  className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-black text-xs uppercase tracking-wider rounded-2xl shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
                >
                  <Wallet className="w-4 h-4" />
                  <span>Go to Wallet</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <CustomVideoPlayer 
      key={video.videoId}
      video={video} 
      viewerProfile={currentUserProfile}
      activeAds={PUBLIC_ADS_DISABLED ? [] : activeAds}
      videoAdsConfig={videoAdsConfig}
      isTheaterMode={isTheaterMode}
      onToggleTheaterMode={() => setIsTheaterMode(prev => !prev)}
      onFullscreenChange={setIsPlayerFullscreen}
      seekToTime={seekToTime}
      seekTrigger={seekTrigger}
      onEnded={() => {
        if (activePlaylist && nextPlaylistVideo) {
          handlePlayNextInPlaylist();
        } else if (recommendedSidebarVideos.length > 0) {
          const nextVid = recommendedSidebarVideos[0];
          if (nextVid) {
            stopAllMediaPlayback({ unload: true });
            navigate('watch', nextVid.videoId);
          }
        }
      }}
      onNextVideo={() => {
        if (activePlaylist && nextPlaylistVideo) {
          handlePlayNextInPlaylist();
        } else if (recommendedSidebarVideos.length > 0) {
          const nextVid = recommendedSidebarVideos[0];
          if (nextVid) {
            stopAllMediaPlayback({ unload: true });
            navigate('watch', nextVid.videoId);
          }
        }
      }}
      hasNextVideo={Boolean(nextPlaylistVideo || recommendedSidebarVideos.length > 0)}
      onPreviousVideo={previousPlaylistVideo ? handlePlayPreviousInPlaylist : undefined}
      hasPreviousVideo={Boolean(previousPlaylistVideo)}
      onReport={() => {
        setReportType('video');
        setReportTargetId(video.videoId);
        setReportModalOpen(true);
      }}
      onProgress={(seconds) => {
        if (video && !isPlaylistPlayback && !video.isLive) {
          lastSavedProgressRef.current = seconds;
          playbackProgressService.saveProgress(video.videoId, seconds, video.duration || 0, currentUser?.uid);
        }

        // Valid watch-time telemetry for standard videos (excludes creator self-watches, Shorts, Live, and seek jumps)
        if (
          video &&
          !video.isShort &&
          !video.isLive &&
          !(currentUser?.uid && currentUser.uid === video.creatorId) &&
          (typeof document === 'undefined' || !document.hidden)
        ) {
          const nowMs = Date.now();
          const t = watchTelemetryRef.current;
          if (t.videoId !== video.videoId || t.lastMediaSec === null || t.lastWallMs === null) {
            t.videoId = video.videoId;
            t.lastMediaSec = seconds;
            t.lastWallMs = nowMs;
          } else {
            const mediaDelta = seconds - t.lastMediaSec;
            const wallDeltaSec = (nowMs - t.lastWallMs) / 1000;
            t.lastMediaSec = seconds;
            t.lastWallMs = nowMs;

            if (mediaDelta >= 0.4 && mediaDelta <= 12 && wallDeltaSec >= 0.35 && wallDeltaSec <= 15) {
              if (mediaDelta > wallDeltaSec * 2.25 + 1.5) {
                t.isSuspiciousTick = true;
                t.bufferedSec += Math.min(mediaDelta, 10);
              } else {
                const credibleStep = Math.min(mediaDelta, wallDeltaSec * 1.5 + 0.5);
                t.bufferedSec += credibleStep;
              }

              if (t.bufferedSec >= 20) {
                const deltaToSend = t.bufferedSec;
                const suspicious = t.isSuspiciousTick;
                t.bufferedSec = 0;
                t.isSuspiciousTick = false;
                void monetizationService.recordWatchHeartbeat({
                  videoId: video.videoId,
                  creatorId: video.creatorId,
                  viewerUid: currentUser?.uid,
                  deltaSeconds: deltaToSend,
                  videoDuration: video.duration || 0,
                  isShort: video.isShort,
                  isLive: video.isLive,
                  isAnomalySuspected: suspicious,
                });
              }
            }
          }
        }
      }}
    />
  );
};

  return (
    <div className="w-full pb-12 transition-all">
      {/* UNIFIED YOUTUBE LAYOUT GRID (Single React tree for Player so Theater Mode never restarts playback) */}
      <div
        className={`grid grid-cols-1 lg:grid-rows-[auto_1fr] transition-all ${
          isTheaterMode
            ? 'lg:grid-cols-[minmax(2rem,calc((100%-1750px)/2))_minmax(0,1fr)_380px_minmax(2rem,calc((100%-1750px)/2))] xl:grid-cols-[minmax(2rem,calc((100%-1750px)/2))_minmax(0,1fr)_402px_minmax(2rem,calc((100%-1750px)/2))] 2xl:grid-cols-[minmax(2rem,calc((100%-1800px)/2))_minmax(0,1fr)_402px_minmax(2rem,calc((100%-1800px)/2))]'
            : 'max-w-[1750px] 2xl:max-w-[1800px] mx-auto px-0 sm:px-4 md:px-6 lg:px-8 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_402px] lg:gap-x-6'
        }`}
      >
        {/* VIDEO PLAYER SLOT (Always identical DOM path to preserve instance across Default/Theater switches) */}
        <div
          ref={playerSlotRef}
          className={
            isPlayerFullscreen
              ? 'fixed inset-0 z-[9999] bg-black'
              : isTheaterMode
                ? 'col-span-full row-start-1 w-full bg-black flex justify-center py-0 sm:py-2 mb-3 md:mb-6 shadow-2xl relative z-10'
                : 'sticky top-0 z-30 sm:relative sm:top-auto sm:z-0 lg:col-start-1 lg:row-start-1 w-full mb-2.5 sm:mb-4 md:mb-6 bg-transparent shadow-none'
          }
        >
          <div
            className={
              isTheaterMode
                ? 'w-full max-w-[1750px] 2xl:max-w-[1800px] mx-auto px-0 sm:px-4 md:px-6 lg:px-8'
                : 'w-full'
            }
          >
            {renderPlayer()}
          </div>
        </div>

        {/* PRIMARY COLUMN: Details + Comments (Elevated above Ambient Light backdrop) */}
        <div
          className={`w-full min-w-0 max-w-[1280px] space-y-3 md:space-y-6 relative z-20 ${
            isTheaterMode
              ? 'lg:col-start-2 lg:row-start-2 px-0 sm:px-4 md:px-6 lg:px-0 lg:pr-6'
              : 'lg:col-start-1 lg:row-start-2'
          }`}
        >

        {/* MOBILE COLLAPSIBLE PLAYLIST BAR (YouTube Style) */}
        {activePlaylist && (
          <div className="block lg:hidden px-3.5 sm:px-0">
            <div 
              onClick={() => setIsPlaylistPanelOpen(!isPlaylistPanelOpen)}
              className="bg-white dark:bg-[#111827] text-slate-900 dark:text-white p-3 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 cursor-pointer shadow-sm"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <ListVideo className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-black truncate text-slate-900 dark:text-white">
                    Playlist: {activePlaylist.title}
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                    Video {currentPlaylistIndex >= 0 ? currentPlaylistIndex + 1 : 1} of {orderedPlaylistVideos.length} • @{activePlaylist.creatorUsername}
                    {isPlaylistShuffle ? (isHindi ? ' • शफ़ल चालू' : ' • Shuffled') : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsPlaylistLoop(!isPlaylistLoop);
                  }}
                  className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                    isPlaylistLoop
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                  title={isPlaylistLoop ? 'Loop Playlist (On)' : 'Loop Playlist (Off)'}
                >
                  <Repeat className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleTogglePlaylistShuffle();
                  }}
                  className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                    isPlaylistShuffle
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                  title={isPlaylistShuffle ? 'Shuffle (On)' : 'Shuffle (Off)'}
                >
                  <Shuffle className="w-3.5 h-3.5" />
                </button>
                {hasNextPlaylistVideo && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePlayNextInPlaylist();
                    }}
                    className="p-1.5 bg-blue-600 hover:bg-blue-700 rounded-lg text-white transition-all cursor-pointer shadow-xs active:scale-95"
                    title="Next in Playlist"
                  >
                    <SkipForward className="w-3.5 h-3.5 fill-current" />
                  </button>
                )}
                {isPlaylistPanelOpen ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
              </div>
            </div>

            {isPlaylistPanelOpen && (
              <div className="mt-2 bg-white dark:bg-[#111827] text-slate-900 dark:text-white p-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 max-h-64 overflow-y-auto space-y-1.5 scrollbar-thin">
                {orderedPlaylistVideos.map((pVid, pIdx) => {
                  const isCurrent = pVid.videoId === videoId;
                  return (
                    <div
                      key={pVid.videoId}
                      onClick={() => navigate('watch', pVid.videoId, playlistNavParams)}
                      className={`flex items-center gap-2.5 p-2 rounded-xl transition-all cursor-pointer ${
                        isCurrent
                          ? 'bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/80 font-bold'
                          : 'hover:bg-slate-100 dark:hover:bg-slate-800/60 text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      <div className="w-5 text-center shrink-0">
                        {isCurrent ? (
                          <PlayIcon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 fill-current mx-auto animate-pulse" />
                        ) : (
                          <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500">{pIdx + 1}</span>
                        )}
                      </div>
                      <img src={pVid.thumbnailUrl} alt={pVid.title} loading="lazy" decoding="async" className="w-16 aspect-video rounded-lg object-cover shrink-0 border border-slate-200 dark:border-slate-800" />
                      <div className="min-w-0 flex-1">
                        <p className={`text-xs truncate ${isCurrent ? 'text-blue-600 dark:text-blue-400 font-black' : 'text-slate-900 dark:text-slate-100 font-bold'}`}>
                          {pVid.title}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">{pVid.creatorDisplayName}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Video Title, Metadata summary, Action Pills & Creator Row */}
        <div className="px-3.5 sm:px-0 space-y-3 min-w-0 w-full">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-start gap-2">
              {video.isLive && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-red-600 text-white text-xs font-black rounded-lg uppercase tracking-wider shadow-sm shrink-0">
                  <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                  {isHindi ? 'लाइव' : 'LIVE'}
                </span>
              )}
              <h1 className="text-[18px] sm:text-lg md:text-[20px] font-bold md:leading-[1.35] md:tracking-tight text-[#0f0f0f] dark:text-[#F8FAFC] md:dark:text-[#f1f1f1] leading-[1.3] flex-1 min-w-0 break-words">
                <RichText text={video.title} onTimestampClick={handleTimestampSeek} />
              </h1>
            </div>

            {/* Mobile YouTube-style 1-line metadata summary + ...more sheet trigger */}
            <button
              type="button"
              onClick={openMobileDescSheet}
              aria-expanded={mobileDescSheetOpen}
              className="md:hidden w-full text-left flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12.5px] leading-[1.35] text-[#606060] dark:text-[#aaaaaa] font-normal cursor-pointer active:opacity-80"
            >
              {video.isLive ? (
                <span className="text-red-600 dark:text-red-400 font-semibold tabular-nums">
                  {formatLocalizedViews(video.viewsCount || 0)} {isHindi ? 'लाइव देख रहे हैं' : 'watching now'}
                </span>
              ) : (
                <span className="tabular-nums">{formatLocalizedViews(video.viewsCount || 0)}</span>
              )}
              <span aria-hidden="true">•</span>
              <span>
                {video.isLive
                  ? (isHindi ? 'लाइव' : 'Live now')
                  : formatTime(video.createdAt)}
              </span>
              {video.category && (
                <>
                  <span aria-hidden="true">•</span>
                  <span>{video.category}</span>
                </>
              )}
              <span className="ml-0.5 font-semibold text-[#0f0f0f] dark:text-[#f1f1f1]">
                {isHindi ? '...और' : '...more'}
              </span>
            </button>
          </div>

          <div className="flex flex-col md:flex-row md:flex-wrap md:items-center md:justify-between gap-3 md:gap-4 pt-0.5 pb-1 md:py-0 min-w-0 w-full">
            {/* Creator Channel Row (Order 2 on mobile below action pills, Order 1 on desktop left) */}
            <div className="order-2 md:order-1 flex items-center justify-between md:justify-start gap-3 min-w-0 w-full md:w-auto">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 md:flex-none">
                <UserAvatar 
                  uid={video.creatorId}
                  fallbackPhotoURL={video.creatorPhotoURL}
                  fallbackDisplayName={video.creatorDisplayName}
                  size="md"
                  onClick={() => navigate('creator', video.creatorUsername)}
                  className="w-9 h-9 sm:w-11 sm:h-11 md:w-10 md:h-10 rounded-full shadow-xs md:shadow-none cursor-pointer hover:scale-105 md:hover:scale-100 transition-transform shrink-0"
                />
                <div className="min-w-0 flex-1 md:flex-none md:max-w-[260px]">
                  <h4 
                    onClick={() => navigate('creator', video.creatorUsername)}
                    className="text-[14px] sm:text-sm md:text-[16px] font-bold sm:font-black md:font-semibold text-[#0f0f0f] dark:text-[#F8FAFC] md:dark:text-[#f1f1f1] hover:underline cursor-pointer truncate flex items-center gap-1.5 md:leading-[1.3]"
                  >
                    <span className="truncate">{video.creatorDisplayName || video.creatorUsername || "Creator"}</span>
                    {(isUserVerified(creator) || isUserVerified(userService.getCachedUserProfile(video.creatorId))) && (
                      <span className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-blue-600 md:bg-[#606060] md:dark:bg-[#aaaaaa] text-white md:dark:text-[#0f0f0f] shadow-sm md:shadow-none" title="Verified Creator" aria-label="Verified Creator">
                        <svg className="h-2.5 w-2.5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <path d="m5 12.5 4.2 4.2L19 7" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </span>
                    )}
                  </h4>
                  <p className="hidden sm:block md:hidden text-[11px] font-semibold text-blue-600 dark:text-blue-400 leading-tight mt-0.5 truncate">
                    @{video.creatorUsername || 'creator'}
                  </p>
                  <p className="text-[11.5px] sm:text-[10px] md:text-[12px] text-[#606060] dark:text-[#94A3B8] md:dark:text-[#aaaaaa] font-medium md:font-normal leading-tight mt-0.5 md:mt-0 tabular-nums min-h-[15px]">
                    {(() => {
                      const hasRealFollowers = Boolean(
                        video.creatorId && (
                          creatorFollowersReadyUid === video.creatorId ||
                          userService.hasFullUserProfile(video.creatorId) ||
                          (creator && creator.uid === video.creatorId && typeof creator.followersCount === 'number' && creator.followersCount > 0)
                        )
                      );
                      if (!hasRealFollowers) {
                        return (
                          <span
                            aria-hidden="true"
                            className="inline-block h-3 w-16 rounded bg-black/[0.08] dark:bg-white/[0.12] animate-pulse align-middle"
                          />
                        );
                      }
                      const count = typeof creator?.followersCount === 'number' ? creator.followersCount : 0;
                      return isHindi
                        ? `${formatSubscribers(count).replace(/followers?|subscribers?/i, '').trim()} फ़ॉलोअर्स`
                        : formatSubscribers(count);
                    })()}
                  </p>
                </div>
              </div>

              {activeUid === video.creatorId ? (
                <button
                  type="button"
                  onClick={() => navigate('studio')}
                  className="ml-auto md:ml-3 shrink-0 px-4 py-2 md:h-9 md:py-0 text-xs md:text-[14px] font-bold md:font-medium rounded-full bg-[#f2f2f2] hover:bg-[#e5e5e5] dark:bg-[#1E293B] md:dark:bg-[#272727] dark:hover:bg-slate-800 md:dark:hover:bg-[#3f3f3f] text-[#0f0f0f] dark:text-[#F8FAFC] md:dark:text-[#f1f1f1] border border-slate-200 dark:border-slate-700 md:border-0 transition-all cursor-pointer shadow-xs md:shadow-none active:scale-95"
                  title={t('nav_studio', 'Creator Studio')}
                >
                  {t('nav_studio', 'Creator Studio')}
                </button>
              ) : (
                <div className="ml-auto md:ml-3 flex items-center gap-1.5 shrink-0">
                  {/* Mobile Follow Button (untouched) */}
                  <button
                    type="button"
                    onClick={handleSubscribeToggle}
                    disabled={isSubscribing}
                    className={`md:hidden shrink-0 px-4 sm:px-5 py-2 text-xs font-extrabold rounded-full border transition-all cursor-pointer shadow-xs active:scale-95 disabled:opacity-60 ${
                      subscribed ? 'si-btn-following' : 'si-btn-follow'
                    }`}
                    title={subscribed ? 'Following' : 'Follow'}
                  >
                    {subscribed ? t('action_subscribed', 'Following') : t('action_subscribe', 'Follow')}
                  </button>
                  {/* Desktop YouTube-style monochrome Follow / Following Pill */}
                  <button
                    type="button"
                    onClick={handleSubscribeToggle}
                    disabled={isSubscribing}
                    className={`hidden md:inline-flex shrink-0 h-9 px-4 items-center justify-center text-[14px] font-medium rounded-full transition-colors cursor-pointer active:scale-[0.98] disabled:opacity-60 whitespace-nowrap ${
                      subscribed
                        ? 'bg-[#f2f2f2] hover:bg-[#e5e5e5] text-[#0f0f0f] dark:bg-[#272727] dark:hover:bg-[#3f3f3f] dark:text-[#f1f1f1]'
                        : 'bg-[#0f0f0f] hover:bg-[#272727] text-white dark:bg-[#f1f1f1] dark:hover:bg-[#d9d9d9] dark:text-[#0f0f0f]'
                    }`}
                    title={subscribed ? 'Following' : 'Follow'}
                  >
                    {subscribed ? t('action_subscribed', 'Following') : t('action_subscribe', 'Follow')}
                  </button>
                  <FollowSnowman className="w-7 h-8 -mt-1 md:hidden" />
                </div>
              )}
            </div>

            {/* Video Social controls (Order 1 on mobile directly under metadata, Order 2 on desktop right) */}
            <div className="order-1 md:order-2 relative w-full md:w-auto max-w-full min-w-0">
              <div className="flex flex-nowrap sm:flex-wrap md:flex-nowrap items-center gap-2 pb-0.5 md:pb-0 w-full max-w-full min-w-0 overflow-x-auto sm:overflow-visible [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                {/* Like Pill */}
                <div className="h-9 bg-[#f2f2f2] hover:bg-[#e5e5e5] dark:bg-[#272727] dark:hover:bg-[#3f3f3f] rounded-full flex items-center text-xs md:text-[14px] font-semibold sm:font-bold md:font-medium text-[#0f0f0f] dark:text-[#f1f1f1] transition-colors shrink-0">
                  <button
                    onClick={handleLikeToggle}
                    className="h-full flex items-center gap-1.5 md:gap-2 px-3.5 sm:px-4 rounded-full cursor-pointer transition-colors"
                    title={t('action_like', 'Like')}
                    aria-label={t('action_like', 'Like')}
                  >
                    <ThumbsUp className={`w-4 h-4 md:w-[18px] md:h-[18px] ${liked ? 'fill-[#2563eb] text-[#2563eb]' : ''}`} />
                    {(video.likesCount || 0) > 0 ? (
                      <>
                        <span className="md:hidden tabular-nums">{(video.likesCount || 0).toLocaleString()}</span>
                        <span className="hidden md:inline tabular-nums">{formatCompactCount(video.likesCount || 0)}</span>
                      </>
                    ) : (
                      <span>{t('action_like', 'Like')}</span>
                    )}
                  </button>
                </div>

                {/* Share (Pill on Mobile, Circular Icon on Web) */}
                <button
                  onClick={handleShare}
                  className="h-9 md:w-9 md:h-9 md:px-0 md:justify-center bg-[#f2f2f2] hover:bg-[#e5e5e5] dark:bg-[#272727] dark:hover:bg-[#3f3f3f] rounded-full px-3.5 sm:px-4 flex items-center gap-1.5 text-xs font-semibold sm:font-bold text-[#0f0f0f] dark:text-[#f1f1f1] transition-colors cursor-pointer shrink-0"
                  title={t('action_share', 'Share')}
                  aria-label={t('action_share', 'Share')}
                >
                  <Share2 className="w-4 h-4 md:w-[18px] md:h-[18px]" />
                  <span className="md:hidden">{t('action_share', 'Share')}</span>
                </button>

                {/* Download (Pill on Mobile, Circular Icon on Web; shows % while downloading) */}
                <button
                  onClick={handleDownloadToggle}
                  disabled={downloadProgress !== null}
                  className={`h-9 rounded-full flex items-center gap-1.5 text-xs font-semibold sm:font-bold transition-colors cursor-pointer shrink-0 ${
                    downloadProgress !== null
                      ? 'px-3.5 sm:px-4 md:px-3'
                      : 'px-3.5 sm:px-4 md:w-9 md:h-9 md:px-0 md:justify-center'
                  } ${
                    isDownloaded
                      ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                      : 'bg-[#f2f2f2] hover:bg-[#e5e5e5] dark:bg-[#272727] dark:hover:bg-[#3f3f3f] text-[#0f0f0f] dark:text-[#f1f1f1]'
                  }`}
                  title={isDownloaded ? t('action_downloaded', 'Downloaded') : t('action_download', 'Download')}
                  aria-label={isDownloaded ? t('action_downloaded', 'Downloaded') : t('action_download', 'Download')}
                >
                  {downloadProgress !== null ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                      <span className="tabular-nums">{downloadProgress}%</span>
                    </>
                  ) : isDownloaded ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 md:w-[18px] md:h-[18px] text-emerald-500" />
                      <span className="md:hidden">{t('action_downloaded', 'Downloaded')}</span>
                    </>
                  ) : (
                    <>
                      <ArrowDownToLine className="w-4 h-4 md:w-[18px] md:h-[18px]" />
                      <span className="md:hidden">{t('action_download', 'Download')}</span>
                    </>
                  )}
                </button>

                {/* Save (Pill on Mobile, Circular Icon on Web) */}
                <button
                  onClick={() => {
                    setSaveModalVideo(video);
                    setPlaylistModalOpen(true);
                  }}
                  className={`h-9 md:w-9 md:h-9 md:px-0 md:justify-center rounded-full px-3.5 sm:px-4 flex items-center gap-1.5 text-xs font-semibold sm:font-bold transition-colors cursor-pointer shrink-0 ${
                    saved
                      ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                      : 'bg-[#f2f2f2] hover:bg-[#e5e5e5] dark:bg-[#272727] dark:hover:bg-[#3f3f3f] text-[#0f0f0f] dark:text-[#f1f1f1]'
                  }`}
                  title={saved ? t('action_saved', 'Saved') : (isHindi ? 'प्लेलिस्ट में सहेजें' : 'Save to Playlist')}
                  aria-label={saved ? t('action_saved', 'Saved') : (isHindi ? 'प्लेलिस्ट में सहेजें' : 'Save to Playlist')}
                >
                  <Bookmark className={`w-4 h-4 md:w-[18px] md:h-[18px] ${saved ? 'fill-current' : ''}`} />
                  <span className="md:hidden">{saved ? t('action_saved', 'Saved') : t('action_save', 'Save')}</span>
                </button>

                {/* 3-Dots More Button (YouTube Style) */}
                <div className="relative shrink-0">
                  <button
                    ref={moreActionsBtnRef}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowMoreActions(!showMoreActions);
                    }}
                    className={`rounded-full w-9 h-9 flex items-center justify-center transition-colors cursor-pointer ${
                      showMoreActions 
                        ? 'bg-blue-600 text-white md:bg-[#e5e5e5] md:text-[#0f0f0f] md:dark:bg-[#3f3f3f] md:dark:text-[#f1f1f1]' 
                        : 'bg-[#f2f2f2] hover:bg-[#e5e5e5] dark:bg-[#272727] dark:hover:bg-[#3f3f3f] text-[#0f0f0f] dark:text-[#f1f1f1]'
                    }`}
                    title={isHindi ? 'अधिक विकल्प' : 'More actions'}
                    aria-label={isHindi ? 'अधिक विकल्प' : 'More actions'}
                    aria-haspopup="menu"
                    aria-expanded={showMoreActions}
                  >
                    <MoreHorizontal className="w-[18px] h-[18px]" />
                  </button>
                </div>
              </div>

              <MediaActionMenu
                isOpen={showMoreActions}
                onClose={() => setShowMoreActions(false)}
                anchorRef={moreActionsBtnRef}
                ariaLabel={isHindi ? 'अधिक विकल्प' : 'More actions'}
                cancelLabel={isHindi ? 'रद्द करें' : 'Cancel'}
                media={{
                  title: video.title,
                  subtitle: video.creatorDisplayName || video.creatorUsername,
                  thumbnailUrl: video.thumbnailUrl,
                  isShort: Boolean(video.isShort),
                }}
                items={[
                  {
                    id: 'download',
                    label: downloadProgress !== null
                      ? (isHindi ? 'डाउनलोड हो रहा है' : 'Downloading')
                      : isDownloaded
                      ? (isHindi ? 'ऑफ़लाइन सहेजा गया' : 'Downloaded')
                      : t('action_download', 'Download'),
                    sublabel: downloadProgress !== null ? `${downloadProgress}%` : undefined,
                    icon: downloadProgress !== null
                      ? <Loader2 className="w-4 h-4 animate-spin" />
                      : isDownloaded
                      ? <CheckCircle2 className="w-4 h-4" />
                      : <ArrowDownToLine className="w-4 h-4" />,
                    tone: isDownloaded ? 'positive' : 'default',
                    disabled: downloadProgress !== null,
                    onClick: () => {
                      handleDownloadToggle();
                      setShowMoreActions(false);
                    },
                  },
                  {
                    id: 'playlist',
                    label: isHindi ? 'प्लेलिस्ट में सहेजें' : 'Save to Playlist',
                    icon: <Bookmark className="w-4 h-4" />,
                    onClick: () => {
                      setSaveModalVideo(video);
                      setPlaylistModalOpen(true);
                      setShowMoreActions(false);
                    },
                  },
                  {
                    id: 'copy-link',
                    label: isHindi ? 'वीडियो लिंक कॉपी करें' : 'Copy video link',
                    icon: <Share2 className="w-4 h-4" />,
                    onClick: () => {
                      handleShare();
                      setShowMoreActions(false);
                    },
                  },
                  {
                    id: 'report',
                    label: t('action_report', 'Report'),
                    icon: <Flag className="w-4 h-4" />,
                    tone: 'danger',
                    dividerBefore: true,
                    onClick: () => {
                      setReportType('video');
                      setReportTargetId(video.videoId);
                      setReportModalOpen(true);
                      setShowMoreActions(false);
                    },
                  },
                ]}
              />
            </div>
          </div>
        </div>

        {/* Video Description Box (Desktop — YouTube Web Flat Card) */}
        {(() => {
          const desktopChapters = parseChaptersFromDescription(video.description);
          const hasDesc = Boolean(video.description && video.description.trim().length > 0);
          const hasExtra = Boolean(
            video.category ||
              (video.tags && video.tags.length > 0) ||
              desktopChapters.length > 0 ||
              (video.description && (video.description.length > 160 || video.description.split(/\r?\n/).length > 2))
          );

          return (
            <div
              onClick={() => {
                if (!isDescriptionExpanded) setIsDescriptionExpanded(true);
              }}
              role={!isDescriptionExpanded ? 'button' : undefined}
              tabIndex={!isDescriptionExpanded ? 0 : undefined}
              onKeyDown={(e) => {
                if (!isDescriptionExpanded && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  setIsDescriptionExpanded(true);
                }
              }}
              aria-expanded={isDescriptionExpanded}
              className={`hidden md:block px-3.5 py-3 rounded-xl bg-[#f2f2f2] dark:bg-[#272727] transition-colors space-y-1.5 ${
                !isDescriptionExpanded ? 'hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f] cursor-pointer' : ''
              }`}
            >
              {/* Top Stats Line: Views + Relative Date (collapsed) or Full Date (expanded) */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] leading-snug">
                {video.isLive ? (
                  <span className="text-red-600 dark:text-red-400 inline-flex items-center gap-1.5 font-semibold tabular-nums">
                    <span className="w-1.5 h-1.5 rounded-full bg-red-600 animate-pulse" />
                    {formatLocalizedViews(video.viewsCount || 0)} {isHindi ? 'लाइव देख रहे हैं' : 'watching now'}
                  </span>
                ) : (
                  <span className="font-semibold text-[#0f0f0f] dark:text-[#f1f1f1] tabular-nums">
                    {`${formatLocalizedViews(video.viewsCount || 0)} ${isHindi ? 'व्यूज़' : ((video.viewsCount || 0) === 1 ? 'view' : 'views')}`}
                  </span>
                )}
                <span className="font-semibold text-[#0f0f0f] dark:text-[#f1f1f1]">
                  {video.isLive
                    ? (isHindi ? 'लाइव प्रसारण जारी है' : 'Live Stream Active')
                    : isDescriptionExpanded
                    ? (video.createdAt
                        ? new Date(video.createdAt).toLocaleDateString(isHindi ? 'hi-IN' : 'en-GB', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })
                        : (isHindi ? 'अभी-अभी' : 'Just now'))
                    : formatTime(video.createdAt)}
                </span>
                {isDescriptionExpanded && video.category && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate('home', undefined, { category: video.category });
                    }}
                    className="font-medium text-[#065fd4] dark:text-[#3ea6ff] hover:underline cursor-pointer"
                  >
                    #{video.category}
                  </button>
                )}
                {isDescriptionExpanded && video.tags && video.tags.length > 0 && video.tags.map((tag, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate('search', undefined, { q: `#${tag}` });
                    }}
                    className="font-medium text-[#065fd4] dark:text-[#3ea6ff] hover:underline cursor-pointer"
                  >
                    #{tag}
                  </button>
                ))}
              </div>

              {/* Description Text */}
              <div className="text-[14px] text-[#0f0f0f] dark:text-[#f1f1f1] font-normal leading-[1.45] break-words">
                {hasDesc ? (
                  isDescriptionExpanded ? (
                    <div className="space-y-3">
                      <div className="whitespace-pre-wrap">
                        <RichText text={video.description} onTimestampClick={handleTimestampSeek} />
                      </div>

                      {desktopChapters.length > 0 && (
                        <div className="pt-3 border-t border-black/[0.08] dark:border-white/[0.1] space-y-2">
                          <div className="flex items-center gap-1.5 text-[14px] font-semibold text-[#0f0f0f] dark:text-[#f1f1f1]">
                            <Clock className="w-4 h-4 text-[#606060] dark:text-[#aaaaaa]" />
                            <span>{isHindi ? 'चैप्टर्स' : 'Chapters'}</span>
                          </div>
                          <div className="space-y-1">
                            {desktopChapters.map((ch) => (
                              <button
                                key={ch.seconds}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleTimestampSeek(ch.seconds);
                                }}
                                className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-3 text-left hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                              >
                                <span className="text-[13px] font-medium tabular-nums text-[#065fd4] dark:text-[#3ea6ff] shrink-0">
                                  {ch.timeLabel || formatDuration(ch.seconds)}
                                </span>
                                <span className="text-[13.5px] text-[#0f0f0f] dark:text-[#f1f1f1] truncate">
                                  {ch.title}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setIsDescriptionExpanded(false);
                        }}
                        className="pt-1 font-semibold text-[#0f0f0f] dark:text-[#f1f1f1] hover:underline cursor-pointer block text-[14px]"
                      >
                        {isHindi ? 'कम दिखाएं' : 'Show less'}
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-end gap-2 min-w-0">
                      <p className="line-clamp-3 whitespace-pre-wrap flex-1 min-w-0">
                        {video.description}
                      </p>
                      {hasExtra && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setIsDescriptionExpanded(true);
                          }}
                          className="font-semibold text-[#0f0f0f] dark:text-[#f1f1f1] cursor-pointer shrink-0 text-[14px]"
                        >
                          {isHindi ? 'और' : 'more'}
                        </button>
                      )}
                    </div>
                  )
                ) : (
                  <p className="text-[#606060] dark:text-[#aaaaaa] italic text-[14px]">
                    {isHindi ? 'इस वीडियो के लिए कोई विवरण नहीं दिया गया है।' : 'No description provided for this video.'}
                  </p>
                )}
              </div>
            </div>
          );
        })()}

        <VideoDescription
          mode="sheet"
          video={video}
          creator={creator || userService.getCachedUserProfile(video.creatorId) || null}
          isHindi={isHindi}
          isOpen={mobileDescSheetOpen}
          topOffsetPx={mobileCommentsTopPx}
          onClose={() => setMobileDescSheetOpen(false)}
          formatLocalizedViews={formatLocalizedViews}
          onTimestampClick={handleTimestampSeek}
          onNavigateCreator={() => navigate('creator', video.creatorUsername)}
          onNavigateCategory={(category) => navigate('home', undefined, { category })}
          onNavigateTag={(tag) => navigate('search', undefined, { q: `#${tag}` })}
        />

        {/* Comments Section: YouTube Preview Card + Docked Bottom Sheet on Mobile | Clean Inline Thread on Desktop */}
        {video.commentsMode === 'disabled' ? (
          <div className="mx-3.5 sm:mx-0 bg-[#f2f2f2] dark:bg-[#1e1e1e] px-4 py-3 rounded-xl">
            <p className="py-1 text-center text-xs font-medium text-[#606060] dark:text-[#aaaaaa]">
              {isHindi ? 'इस वीडियो के लिए कमेंट्स बंद हैं।' : 'Comments are turned off for this video.'}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Compact Preview Card — opens YouTube-style Comments bottom sheet below video */}
            <button
              type="button"
              onClick={openMobileCommentsSheet}
              className="md:hidden w-[calc(100%-1.75rem)] mx-3.5 sm:w-full sm:mx-0 text-left bg-[#f2f2f2] active:bg-[#e5e5e5] dark:bg-[#272727]/85 dark:active:bg-[#333333] px-3.5 py-3 rounded-xl transition-colors cursor-pointer"
              aria-label={isHindi ? 'कमेंट्स खोलें' : 'Open comments'}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-[14px] font-bold text-[#0f0f0f] dark:text-white">
                    {t('comments', 'Comments')}
                  </h3>
                  {(video.commentsCount || 0) > 0 && (
                    <span className="text-[13px] font-normal text-[#606060] dark:text-[#aaaaaa] tabular-nums">
                      {formatViews(video.commentsCount)}
                    </span>
                  )}
                </div>
                <ChevronDown className="w-4 h-4 text-[#606060] dark:text-[#aaaaaa] shrink-0" />
              </div>

              {(() => {
                const previewComment = comments.find((c) => !c.parentCommentId && c.status !== 'pending');
                return (
                  <div className="mt-2 flex items-center gap-2.5">
                    {previewComment ? (
                      <>
                        <UserAvatar
                          uid={previewComment.uid}
                          fallbackPhotoURL={previewComment.photoURL}
                          fallbackDisplayName={previewComment.displayName || previewComment.username}
                          size="sm"
                          className="w-6 h-6 shrink-0 text-[10px]"
                        />
                        <p className="text-[13px] text-[#0f0f0f] dark:text-[#f1f1f1] line-clamp-1 flex-1 min-w-0 font-normal">
                          {previewComment.text}
                        </p>
                      </>
                    ) : (
                      <>
                        <UserAvatar
                          uid={currentUser?.uid}
                          fallbackPhotoURL={currentUserProfile?.photoURL}
                          fallbackDisplayName={currentUserProfile?.displayName || currentUserProfile?.username || 'You'}
                          size="sm"
                          className="w-6 h-6 shrink-0 text-[10px]"
                        />
                        <p className="text-[13px] text-[#606060] dark:text-[#aaaaaa] line-clamp-1 flex-1 min-w-0">
                          {!isOnline
                            ? (isHindi ? 'ऑफ़लाइन होने पर कमेंट्स उपलब्ध नहीं हैं' : 'Comments unavailable offline')
                            : (isHindi ? 'कमेंट लिखें...' : 'Add a comment...')}
                        </p>
                      </>
                    )}
                  </div>
                );
              })()}
            </button>

            {/* Mobile Docked YouTube-Style Comments Bottom Sheet */}
            <VideoCommentsPanel
              mode="sheet"
              isOpen={mobileCommentsSheetOpen}
              topOffsetPx={mobileCommentsTopPx}
              video={video}
              comments={comments}
              commentsLoading={commentsLoading}
              visibleCommentsCount={visibleCommentsCount}
              isOnline={isOnline}
              isHindi={isHindi}
              isVideoOwner={isVideoOwner}
              currentUserUid={currentUser?.uid}
              currentUserProfile={effectiveUserProfile}
              newCommentText={newCommentText}
              setNewCommentText={setNewCommentText}
              isPostingComment={isPostingComment}
              likedCommentIds={likedCommentIds}
              dislikedCommentIds={dislikedCommentIds}
              expandedReplies={expandedReplies}
              setExpandedReplies={setExpandedReplies}
              editingCommentId={editingCommentId}
              setEditingCommentId={setEditingCommentId}
              editingCommentText={editingCommentText}
              setEditingCommentText={setEditingCommentText}
              renderCommentText={renderCommentText}
              onClose={() => setMobileCommentsSheetOpen(false)}
              onLoadMore={() => setVisibleCommentsCount((prev) => prev + 10)}
              onPostComment={handlePostComment}
              onPostReply={handlePostReply}
              onStartReply={handleReplyClick}
              onApproveComment={handleApproveComment}
              onLikeComment={handleLikeComment}
              onDislikeComment={handleDislikeComment}
              onHeartComment={handleHeartComment}
              onPinComment={handlePinComment}
              onEditComment={handleCommentEdit}
              onDeleteComment={handleCommentDelete}
              onReportComment={(id) => {
                setReportType('comment');
                setReportTargetId(id);
                setReportModalOpen(true);
              }}
              onRequireAuth={() => {
                addToast(isHindi ? 'कमेंट करने के लिए साइन इन करें।' : 'Please sign in to leave comments.', 'info');
                navigate('signin');
              }}
            />

            {/* Desktop Clean YouTube Inline Comments Thread */}
            <div className="hidden md:block pt-1">
              <VideoCommentsPanel
                mode="inline"
                video={video}
                comments={comments}
                commentsLoading={commentsLoading}
                visibleCommentsCount={visibleCommentsCount}
                isOnline={isOnline}
                isHindi={isHindi}
                isVideoOwner={isVideoOwner}
                currentUserUid={currentUser?.uid}
                currentUserProfile={effectiveUserProfile}
                newCommentText={newCommentText}
                setNewCommentText={setNewCommentText}
                isPostingComment={isPostingComment}
                likedCommentIds={likedCommentIds}
                dislikedCommentIds={dislikedCommentIds}
                expandedReplies={expandedReplies}
                setExpandedReplies={setExpandedReplies}
                editingCommentId={editingCommentId}
                setEditingCommentId={setEditingCommentId}
                editingCommentText={editingCommentText}
                setEditingCommentText={setEditingCommentText}
                renderCommentText={renderCommentText}
                onLoadMore={() => setVisibleCommentsCount((prev) => prev + 10)}
                onPostComment={handlePostComment}
                onPostReply={handlePostReply}
                onStartReply={handleReplyClick}
                onApproveComment={handleApproveComment}
                onLikeComment={handleLikeComment}
                onDislikeComment={handleDislikeComment}
                onHeartComment={handleHeartComment}
                onPinComment={handlePinComment}
                onEditComment={handleCommentEdit}
                onDeleteComment={handleCommentDelete}
                onReportComment={(id) => {
                  setReportType('comment');
                  setReportTargetId(id);
                  setReportModalOpen(true);
                }}
                onRequireAuth={() => {
                  addToast(isHindi ? 'कमेंट करने के लिए साइन इन करें।' : 'Please sign in to leave comments.', 'info');
                  navigate('signin');
                }}
              />
            </div>
          </>
        )}
      </div>

      {/* SECONDARY COLUMN: Recommended Sidebar (Elevated above Ambient Light backdrop) */}
      <aside
        aria-label={isHindi ? 'सुझाए गए वीडियो और प्लेलिस्ट' : 'Up next and playlist'}
        className={`w-full lg:w-[376px] xl:w-[400px] shrink-0 space-y-4 relative z-20 mt-6 lg:mt-0 ${
          isTheaterMode
            ? 'lg:col-start-3 lg:row-start-2 px-0 sm:px-6 lg:px-0'
            : 'lg:col-start-2 lg:row-start-1 lg:row-span-2 px-0'
        }`}
      >
        
        {/* PLAYLIST QUEUE PANEL (Desktop) */}
        {activePlaylist && (
          <div className="hidden lg:block bg-white dark:bg-[#141416] border border-slate-200/80 dark:border-white/[0.09] rounded-xl overflow-hidden">
            {/* Playlist Header */}
            <div className="px-4 py-3.5 border-b border-slate-200/75 dark:border-white/[0.08] flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-[15px] font-semibold tracking-tight text-slate-950 dark:text-white truncate" title={activePlaylist.title}>
                  {activePlaylist.title}
                </h3>
                <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5 truncate tabular-nums">
                  {activePlaylist.creatorUsername ? `@${activePlaylist.creatorUsername}` : (isHindi ? 'प्लेलिस्ट' : 'Playlist')}
                  <span aria-hidden="true"> · </span>
                  {currentPlaylistIndex >= 0 ? currentPlaylistIndex + 1 : 1} / {orderedPlaylistVideos.length}
                  {isPlaylistShuffle ? (isHindi ? ' · शफ़ल' : ' · Shuffled') : ''}
                </p>
              </div>

              {/* Action Buttons: Loop, Shuffle, Collapse */}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsPlaylistLoop(!isPlaylistLoop)}
                  className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                    isPlaylistLoop
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08]'
                  }`}
                  title={isPlaylistLoop ? 'Loop playlist (on)' : 'Loop playlist (off)'}
                  aria-label={isPlaylistLoop ? 'Disable playlist loop' : 'Enable playlist loop'}
                >
                  <Repeat className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleTogglePlaylistShuffle}
                  className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                    isPlaylistShuffle
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08]'
                  }`}
                  title={isPlaylistShuffle ? 'Shuffle (on)' : 'Shuffle (off)'}
                  aria-label={isPlaylistShuffle ? 'Disable shuffle' : 'Enable shuffle'}
                >
                  <Shuffle className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsPlaylistPanelOpen(!isPlaylistPanelOpen)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                  title={isPlaylistPanelOpen ? 'Collapse queue' : 'Expand queue'}
                  aria-label={isPlaylistPanelOpen ? 'Collapse playlist queue' : 'Expand playlist queue'}
                >
                  {isPlaylistPanelOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Scrollable Playlist Video Queue */}
            {isPlaylistPanelOpen && (
              <div className="max-h-96 overflow-y-auto p-1.5 space-y-0.5 scrollbar-thin">
                {orderedPlaylistVideos.map((pVid, pIdx) => {
                  const isCurrent = pVid.videoId === videoId;
                  const queueItemUrl = buildRoutePath('watch', pVid.videoId, playlistNavParams);
                  return (
                    <div
                      key={pVid.videoId}
                      onPointerDown={(e) => {
                        if (e.pointerType === 'touch') return;
                        videoService.cacheVideo(pVid);
                        prewarmVideoPlayback(pVid.videoUrl, { fileSizeBytes: pVid.fileSizeBytes, duration: pVid.duration });
                      }}
                      onClick={() => navigate('watch', pVid.videoId, playlistNavParams)}
                      className={`flex items-center gap-2.5 p-2 rounded-lg transition-colors cursor-pointer ${
                        isCurrent
                          ? 'bg-slate-100 dark:bg-white/[0.09]'
                          : 'hover:bg-slate-100/65 dark:hover:bg-white/[0.05]'
                      }`}
                    >
                      {/* Track index / Playing indicator */}
                      <div className="w-5 text-center shrink-0">
                        {isCurrent ? (
                          <PlayIcon className="w-3 h-3 text-slate-900 dark:text-white fill-current mx-auto" />
                        ) : (
                          <span className="text-[11.5px] font-medium text-slate-400 dark:text-slate-500 tabular-nums">
                            {pIdx + 1}
                          </span>
                        )}
                      </div>

                      {/* Thumbnail (Draggable Link) */}
                      <a
                        href={queueItemUrl}
                        draggable={true}
                        title={pVid.title}
                        onClick={(e) => {
                          if (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey) return;
                          e.preventDefault();
                          e.stopPropagation();
                          navigate('watch', pVid.videoId, playlistNavParams);
                        }}
                        className="relative w-[92px] aspect-video rounded-md overflow-hidden bg-slate-900 shrink-0 cursor-pointer block"
                      >
                        <img
                          src={pVid.thumbnailUrl}
                          alt={pVid.title}
                          loading="lazy"
                          decoding="async"
                          draggable={false}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover pointer-events-none select-none"
                        />
                        {pVid.duration ? (
                          <span className="duration-badge">
                            {formatDuration(pVid.duration)}
                          </span>
                        ) : null}
                      </a>

                      {/* Info */}
                      <div className="min-w-0 flex-1">
                        <a
                          href={queueItemUrl}
                          draggable={true}
                          title={pVid.title}
                          onClick={(e) => {
                            if (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey) return;
                            e.preventDefault();
                            e.stopPropagation();
                            navigate('watch', pVid.videoId, playlistNavParams);
                          }}
                          className={`text-[12.5px] line-clamp-2 leading-snug cursor-pointer ${
                            isCurrent
                              ? 'font-semibold text-slate-950 dark:text-white'
                              : 'font-medium text-slate-800 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white'
                          }`}
                        >
                          {pVid.title}
                        </a>
                        <p className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {pVid.creatorDisplayName}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
        {/* Promoted / Sponsored User Ad */}
        {!PUBLIC_ADS_DISABLED && isOnline && activeAds.length > 0 && (
          <div className="px-3.5 sm:px-0">
            <SponsoredAdCard ad={activeAds[0]} layout="sidebar" />
          </div>
        )}

        {/* Google AdSense Watch Sidebar Banner (when Admin configured and viewer is not ad-free GoPro) */}
        {!PUBLIC_ADS_DISABLED &&
          isOnline &&
          videoAdsConfig?.enabled &&
          videoAdsConfig?.adsensePublisherId &&
          videoAdsConfig?.adsenseBannerSlotId &&
          !(videoAdsConfig?.skipForGoPro && currentUserProfile?.isPro) && (
            <AdSenseSlot
              publisherId={videoAdsConfig.adsensePublisherId}
              slotId={videoAdsConfig.adsenseBannerSlotId}
              wrapperClassName="px-3.5 sm:px-0"
              className="rounded-2xl overflow-hidden bg-white dark:bg-[#111827] border border-slate-200/70 dark:border-[#334155] p-2"
            />
          )}

        {/* Category Filter Bar (Desktop) */}
        {(isOnline || displayedSidebarVideos.length > 0) && (
          <div className="hidden md:flex items-center gap-2 overflow-x-auto pb-0.5 scrollbar-none">
            {categoryPills.map((pill) => {
              const isActive = selectedCategoryFilter === pill.id;
              return (
                <button
                  type="button"
                  key={pill.id}
                  onClick={() => handleCategoryFilterChange(pill.id)}
                  className={`h-8 px-3 rounded-lg text-[12.5px] font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40 ${
                    isActive
                      ? 'bg-slate-950 dark:bg-white text-white dark:text-slate-950'
                      : 'bg-slate-100 dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-white/[0.14]'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        )}

        {(isOnline || displayedSidebarVideos.length > 0) && (
          <div className="px-3.5 sm:px-0 pt-0.5 flex items-center justify-between">
            <h2 className="text-[15px] font-semibold tracking-tight text-slate-950 dark:text-white">
              {!isOnline
                ? (isHindi ? 'ऑफ़लाइन डाउनलोड्स' : 'Offline downloads')
                : (
                  <>
                    <span className="md:hidden">{isHindi ? 'आगे देखें' : 'Up next'}</span>
                    <span className="hidden md:inline">{isHindi ? 'सुझाए गए वीडियो' : 'Up next'}</span>
                  </>
                )}
            </h2>
          </div>
        )}
        
        {/* Related Videos List */}
        <div className="space-y-4 md:space-y-2">
          {displayedSidebarVideos.length === 0 ? (
            !isOnline ? (
              <div className="mx-3.5 sm:mx-0 py-6 px-4 text-center bg-slate-50 dark:bg-white/[0.04] rounded-xl border border-slate-200/80 dark:border-white/[0.08] space-y-2.5">
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  {isHindi
                    ? 'कोई अन्य ऑफ़लाइन डाउनलोड वीडियो उपलब्ध नहीं है।'
                    : 'No other downloaded videos available offline.'}
                </p>
                <button
                  type="button"
                  onClick={() => navigate('downloads')}
                  className="px-4 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-[#0f0f0f] text-xs font-semibold cursor-pointer"
                >
                  {isHindi ? 'डाउनलोड्स खोलें' : 'Open Downloads'}
                </button>
              </div>
            ) : isFetchingRemoteSidebar ? (
              <div className="mx-3.5 sm:mx-0 py-8 px-4 text-center bg-slate-50/80 dark:bg-white/[0.03] rounded-xl border border-slate-200/80 dark:border-white/[0.08] flex items-center justify-center gap-2 text-[13px] text-slate-500 dark:text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{isHindi ? 'वीडियो लोड हो रहे हैं...' : 'Loading videos...'}</span>
              </div>
            ) : (
              <div className="mx-3.5 sm:mx-0 py-8 px-4 text-center bg-slate-50/80 dark:bg-white/[0.03] rounded-xl border border-slate-200/80 dark:border-white/[0.08]">
                <p className="text-[13px] text-slate-500 dark:text-slate-400">
                  {isHindi ? 'इस श्रेणी में कोई संबंधित वीडियो नहीं है।' : 'No related videos in this category.'}
                </p>
                {selectedCategoryFilter !== 'All' && (
                  <button
                    type="button"
                    onClick={() => handleCategoryFilterChange('All')}
                    className="mt-2.5 text-[12.5px] text-slate-900 dark:text-white font-semibold hover:underline cursor-pointer"
                  >
                    {isHindi ? 'सभी वीडियो देखें' : 'Show all videos'}
                  </button>
                )}
              </div>
            )
          ) : (
            displayedSidebarVideos.map((v) => {
              const relWatchUrl = `/watch/${v.videoId}`;
              const relCreatorUrl = v.creatorUsername ? `/@${v.creatorUsername}` : `/@${v.creatorId}`;
              const cachedRelCreator = v.creatorId ? userService.getCachedUserProfile(v.creatorId) : null;
              const isRelVerified = cachedRelCreator ? isUserVerified(cachedRelCreator) : false;
              return (
                <div
                  key={v.videoId}
                  className={`flex flex-col md:flex-row md:items-start gap-0 md:gap-3 bg-transparent p-0 md:p-1.5 md:-mx-1.5 rounded-none md:rounded-xl md:hover:bg-slate-100/70 md:dark:hover:bg-white/[0.04] transition-colors duration-150 group relative ${
                    activeRelatedMenuId === v.videoId ? 'z-[60] md:bg-slate-100/70 md:dark:bg-white/[0.04]' : 'z-0'
                  }`}
                >
                  {/* 16:9 Thumbnail with Duration Badge */}
                  <a
                    href={relWatchUrl}
                    draggable={true}
                    title={v.title}
                    onPointerDown={(e) => {
                      if (e.pointerType === 'touch') return;
                      videoService.cacheVideo(v);
                      if (isOnline) {
                        prewarmVideoPlayback(v.videoUrl, { fileSizeBytes: v.fileSizeBytes, duration: v.duration });
                      }
                    }}
                    onClick={(e) => {
                      if (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey) return;
                      e.preventDefault();
                      navigate('watch', v.videoId);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="relative block w-full md:w-[168px] aspect-video bg-slate-900 shrink-0 rounded-none sm:rounded-xl md:rounded-lg overflow-hidden cursor-pointer"
                  >
                    {v.thumbnailUrl ? (
                      <img
                        src={v.thumbnailUrl}
                        alt={v.title}
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:brightness-95 transition-[filter] duration-150 pointer-events-none select-none"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 flex flex-col items-center justify-center p-3 text-center">
                        <PlayIcon className="w-6 h-6 text-white/50 mb-1" />
                        <span className="text-[11px] font-medium text-white/75 line-clamp-1 max-w-[85%]">{v.title}</span>
                      </div>
                    )}
                    {/* Duration Badge */}
                    {v.duration ? (
                      <span className="duration-badge tabular-nums">
                        {formatDuration(v.duration)}
                      </span>
                    ) : null}
                  </a>

                  {/* Mobile: Avatar + Title/Meta + 3-Dots row below thumbnail | Desktop: Video Info + 3-Dots beside thumbnail */}
                  <div className="flex items-start gap-3 flex-1 min-w-0 w-full px-3.5 pt-3 pb-1 sm:px-0 sm:pt-3 sm:pb-0 md:p-0">
                    {/* Creator Avatar (YouTube Mobile Style) */}
                    <a
                      href={relCreatorUrl}
                      onClick={(e) => {
                        if (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey) return;
                        e.preventDefault();
                        navigate('creator', v.creatorUsername || v.creatorId);
                      }}
                      className="md:hidden shrink-0 mt-0.5 block"
                      title={v.creatorDisplayName || v.creatorUsername}
                    >
                      <UserAvatar
                        uid={v.creatorId}
                        fallbackPhotoURL={v.creatorPhotoURL}
                        fallbackDisplayName={v.creatorDisplayName || v.creatorUsername}
                        size="sm"
                        className="border border-slate-100 dark:border-slate-800 shadow-xs"
                      />
                    </a>

                    {/* Video Info */}
                    <div className="min-w-0 flex-1 flex flex-col justify-start pr-0.5 md:pr-0 md:py-0.5">
                      <a
                        href={relWatchUrl}
                        draggable={true}
                        title={v.title}
                        onPointerDown={() => {
                          videoService.cacheVideo(v);
                          if (isOnline) {
                            prewarmVideoPlayback(v.videoUrl, { fileSizeBytes: v.fileSizeBytes, duration: v.duration });
                          }
                        }}
                        onClick={(e) => {
                          if (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey) return;
                          e.preventDefault();
                          navigate('watch', v.videoId);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="text-[15px] sm:text-[14px] md:text-[13.5px] font-medium text-slate-950 dark:text-[#f1f1f1] leading-[1.3] line-clamp-2 mb-0.5 md:mb-0 cursor-pointer"
                      >
                        {v.title}
                      </a>
                      
                      {/* Mobile YouTube-style single-line metadata (Channel • views • time) */}
                      <div className="flex md:hidden items-center gap-1 text-[12px] leading-[1.35] text-[#606060] dark:text-[#aaaaaa] font-normal min-w-0 overflow-hidden">
                        <a
                          href={relCreatorUrl}
                          onClick={(e) => {
                            if (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey) return;
                            e.preventDefault();
                            navigate('creator', v.creatorUsername || v.creatorId);
                          }}
                          className="inline-flex items-center gap-1 min-w-0 shrink hover:text-[#0f0f0f] dark:hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="truncate">{v.creatorDisplayName || v.creatorUsername || 'Creator'}</span>
                          {isRelVerified && (
                            <span className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white" title="Verified Creator" aria-label="Verified Creator">
                              <svg className="h-2.5 w-2.5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                <path d="m5 12.5 4.2 4.2L19 7" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            </span>
                          )}
                        </a>
                        <span aria-hidden="true" className="shrink-0">•</span>
                        <span className="shrink-0 whitespace-nowrap tabular-nums">
                          {formatLocalizedViews(v.viewsCount || 0)}
                        </span>
                        <span aria-hidden="true" className="shrink-0">•</span>
                        <span className="shrink-0 whitespace-nowrap">
                          {formatTime(v.createdAt)}
                        </span>
                      </div>

                      {/* Desktop Sidebar stacked metadata */}
                      <div className="mt-1 space-y-0.5 hidden md:block">
                        {/* Creator Display Name */}
                        <a
                          href={relCreatorUrl}
                          onClick={(e) => {
                            if (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey) return;
                            e.preventDefault();
                            navigate('creator', v.creatorUsername || v.creatorId);
                          }}
                          className="text-[12px] text-slate-600 dark:text-slate-400 font-normal truncate flex items-center gap-1 hover:text-slate-950 dark:hover:text-white cursor-pointer"
                        >
                          <span className="truncate">{v.creatorDisplayName || v.creatorUsername || 'Creator'}</span>
                          {isRelVerified && (
                            <span className="inline-flex h-3 w-3 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white" title="Verified Creator" aria-label="Verified Creator">
                              <svg className="h-2 w-2" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                <path d="m5 12.5 4.2 4.2L19 7" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            </span>
                          )}
                        </a>

                        {/* Views Count and Upload Date */}
                        <p className="text-[12px] text-slate-500 dark:text-slate-400 font-normal tabular-nums">
                          {formatLocalizedViews(v.viewsCount || 0)}
                          <span aria-hidden="true"> · </span>
                          {formatTime(v.createdAt)}
                        </p>
                      </div>
                    </div>

                    {/* 3-Dots Menu Button (⋮) */}
                    <div className="relative shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          relatedMenuAnchorRef.current = e.currentTarget;
                          setActiveRelatedMenuId(activeRelatedMenuId === v.videoId ? null : v.videoId);
                        }}
                        className={`w-10 h-10 -mr-2.5 -mt-1.5 md:w-7 md:h-7 md:-mr-0.5 md:-mt-0.5 flex items-center justify-center text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white rounded-lg hover:bg-slate-200/70 dark:hover:bg-white/[0.1] active:scale-95 cursor-pointer transition-all duration-150 ${
                          activeRelatedMenuId === v.videoId
                            ? 'opacity-100'
                            : 'opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100'
                        }`}
                        title={isHindi ? 'वीडियो विकल्प' : 'Video options'}
                        aria-label={isHindi ? 'वीडियो विकल्प' : 'Video options'}
                        aria-haspopup="menu"
                        aria-expanded={activeRelatedMenuId === v.videoId}
                      >
                        <MoreVertical className="w-[17px] h-[17px]" />
                      </button>
                    </div>
                  </div>
                </div>
              );
          })
          )}

          {(() => {
            const activeRelatedVideo = activeRelatedMenuId
              ? displayedSidebarVideos.find((item) => item.videoId === activeRelatedMenuId)
              : null;
            if (!activeRelatedVideo) return null;
            const isSavedLater =
              savedWatchLaterMap[activeRelatedVideo.videoId] ||
              (currentUser ? savedVideoService.isSavedSync(currentUser.uid, activeRelatedVideo.videoId) : false);
            return (
              <MediaActionMenu
                isOpen={true}
                onClose={() => setActiveRelatedMenuId(null)}
                anchorRef={relatedMenuAnchorRef}
                ariaLabel={isHindi ? 'वीडियो विकल्प' : 'Video options'}
                cancelLabel={isHindi ? 'रद्द करें' : 'Cancel'}
                media={{
                  title: activeRelatedVideo.title,
                  subtitle: activeRelatedVideo.creatorDisplayName || activeRelatedVideo.creatorUsername,
                  thumbnailUrl: activeRelatedVideo.thumbnailUrl,
                  isShort: Boolean(activeRelatedVideo.isShort),
                }}
                items={[
                  {
                    id: 'share',
                    label: t('action_share', 'Share'),
                    icon: <Share2 className="w-4 h-4" />,
                    onClick: () => {
                      const shareUrl = `${window.location.origin}/watch/${activeRelatedVideo.videoId}`;
                      openShareModal({
                        url: shareUrl,
                        title: activeRelatedVideo.title,
                        description: activeRelatedVideo.description,
                        thumbnailUrl: activeRelatedVideo.thumbnailUrl,
                        mediaType: 'video',
                        videoId: activeRelatedVideo.videoId,
                        videoUrl: activeRelatedVideo.videoUrl,
                        isShort: activeRelatedVideo.isShort,
                        isPaid: activeRelatedVideo.isPaid,
                        creatorId: activeRelatedVideo.creatorId,
                        creatorUsername: activeRelatedVideo.creatorUsername,
                        creatorDisplayName: activeRelatedVideo.creatorDisplayName,
                      });
                      setActiveRelatedMenuId(null);
                    },
                  },
                  {
                    id: 'download',
                    label: t('action_download', 'Download'),
                    icon: <ArrowDownToLine className="w-4 h-4" />,
                    onClick: async () => {
                      setActiveRelatedMenuId(null);
                      try {
                        await downloadService.downloadVideo(activeRelatedVideo);
                        addToast(isHindi ? 'वीडियो डाउनलोड्स में सहेजा गया!' : 'Video saved to Downloads!', 'success');
                      } catch {
                        addToast(isHindi ? 'वीडियो डाउनलोड नहीं हो सका।' : 'Could not download this video.', 'error');
                      }
                    },
                  },
                  {
                    id: 'playlist',
                    label: isHindi ? 'प्लेलिस्ट में सहेजें' : 'Save to Playlist',
                    icon: <Bookmark className="w-4 h-4" />,
                    onClick: () => {
                      if (!currentUser) {
                        setActiveRelatedMenuId(null);
                        addToast(isHindi ? 'वीडियो सहेजने के लिए कृपया साइन इन करें' : 'Please sign in to save videos', 'info');
                        navigate('signin');
                        return;
                      }
                      setSaveModalVideo(activeRelatedVideo);
                      setPlaylistModalOpen(true);
                      setActiveRelatedMenuId(null);
                    },
                  },
                  {
                    id: 'watch-later',
                    label: isSavedLater
                      ? (isHindi ? 'बाद में देखें से हटाएं' : 'Remove Watch Later')
                      : (isHindi ? 'बाद में देखें में सहेजें' : 'Save to Watch Later'),
                    icon: <Clock className="w-4 h-4" />,
                    onClick: () => {
                      handleWatchLaterToggle(activeRelatedVideo);
                    },
                  },
                  {
                    id: 'not-interested',
                    label: isHindi ? 'रुचि नहीं है' : 'Not interested',
                    icon: <Ban className="w-4 h-4" />,
                    dividerBefore: true,
                    onClick: () => {
                      recommendationService.markNotInterested(activeRelatedVideo, currentUser?.uid);
                      addToast(
                        isHindi
                          ? 'यह वीडियो 1 महीने के लिए होम और सुझाव फ़ीड से हटा दिया गया है।'
                          : 'Removed from Home & recommendations for 30 days.',
                        'info'
                      );
                      setActiveRelatedMenuId(null);
                    },
                  },
                  {
                    id: 'report',
                    label: isHindi ? 'रिपोर्ट करें' : 'Report',
                    icon: <Flag className="w-4 h-4" />,
                    tone: 'danger',
                    onClick: () => {
                      setActiveRelatedMenuId(null);
                      if (!currentUser) {
                        addToast(isHindi ? 'रिपोर्ट करने के लिए कृपया साइन इन करें' : 'Please sign in to report content', 'info');
                        navigate('signin');
                        return;
                      }
                      setReportTargetVideo(activeRelatedVideo);
                    },
                  },
                ]}
              />
            );
          })()}

          {/* Infinite Scroll Sentinel & Loader */}
          {(hasMoreSidebarVideos || isFetchingRemoteSidebar || isLoadingMoreSidebar) && (
            <div ref={sidebarSentinelRef} className="py-4 flex flex-col items-center justify-center gap-2 text-slate-400">
              {(isFetchingRemoteSidebar || isLoadingMoreSidebar) ? (
                <div className="flex items-center gap-2 text-[12px] font-medium text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-500 dark:text-slate-400" />
                  <span>{isHindi ? 'और वीडियो लोड हो रहे हैं...' : 'Loading more videos...'}</span>
                </div>
              ) : (
                <div className="h-4 w-full" aria-hidden="true" />
              )}
            </div>
          )}

          {!hasMoreSidebarVideos && !isFetchingRemoteSidebar && !isLoadingMoreSidebar && displayedSidebarVideos.length >= 4 && (
            <div className="py-4 text-center text-[12px] font-medium text-slate-400 dark:text-slate-500 flex items-center justify-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
              <span>{isHindi ? 'सभी संबंधित वीडियो लोड हो चुके हैं' : 'You are all caught up'}</span>
            </div>
          )}
        </div>
      </aside>
      </div>

      {/* Content Reporting Modal Popups */}
      {reportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setReportModalOpen(false)} />
          <div className="relative bg-white dark:bg-[#111827] rounded-3xl p-6 shadow-2xl max-w-sm w-full border border-slate-200 dark:border-[#334155]">
            <h3 className="text-sm font-extrabold uppercase text-slate-900 dark:text-[#F8FAFC] mb-4">
              Report Inappropriate Content
            </h3>
            <form onSubmit={submitReportHandler} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-bold mb-1.5">Select Reason</label>
                <select
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value as any)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-[#334155] bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] rounded-xl font-semibold"
                >
                  <option value="spam">Spam / Advertisements</option>
                  <option value="misleading">Misleading or Scam</option>
                  <option value="harassment">Harassment or Hate Speech</option>
                  <option value="copyright">Intellectual Property Theft</option>
                  <option value="inappropriate">Inappropriate adult content</option>
                  <option value="other">Other issues</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-bold mb-1.5">Details (optional)</label>
                <textarea
                  placeholder="Explain your concern clearly..."
                  rows={3}
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-[#334155] bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] rounded-xl font-medium"
                />
              </div>
              <div className="flex gap-2 pt-2 justify-end">
                <button
                  type="button"
                  onClick={() => setReportModalOpen(false)}
                  className="px-3.5 py-2 bg-slate-100 dark:bg-[#1E293B] text-slate-700 dark:text-[#F8FAFC] rounded-xl font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold cursor-pointer"
                >
                  Submit Report
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Save to Playlist Modal */}
      <SaveToPlaylistModal
        video={saveModalVideo || video}
        isOpen={playlistModalOpen}
        onClose={() => {
          setPlaylistModalOpen(false);
          setSaveModalVideo(null);
        }}
        onSavedChange={(isNowSaved) => {
          const target = saveModalVideo || video;
          if (!target) return;
          if (target.videoId === video.videoId) {
            setSaved(isNowSaved);
          }
          setSavedWatchLaterMap(prev => ({ ...prev, [target.videoId]: isNowSaved }));
        }}
      />

      {reportTargetVideo && (
        <ReportVideoModal
          video={reportTargetVideo}
          isOpen={Boolean(reportTargetVideo)}
          onClose={() => setReportTargetVideo(null)}
          isClip={Boolean(reportTargetVideo.isShort)}
        />
      )}
    </div>
  );
};
