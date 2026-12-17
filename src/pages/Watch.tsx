import React, { useState, useEffect, useRef, useMemo } from 'react';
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
import { recommendationService, NOT_INTERESTED_EVENT } from '../services/recommendationService';
import { openShareModal } from '../components/ShareModal';
import { playbackProgressService } from '../services/playbackProgressService';
import { monetizationService } from '../services/monetizationService';
import { Video, Comment, User, AdCampaign, Playlist, VideoAdsConfig } from '../types';
import { SponsoredAdCard } from '../components/ads/SponsoredAdCard';
import { AdSenseSlot } from '../components/ads/AdSenseSlot';
import { ExternalBannerAd } from '../components/ads/ExternalBannerAd';
import { PUBLIC_ADS_DISABLED } from '../config/adsConfig';
import { CustomVideoPlayer } from '../components/CustomVideoPlayer';
import { SaveToPlaylistModal } from '../components/SaveToPlaylistModal';
import { MediaActionMenu } from '../components/MediaActionMenu';
import { UserAvatar } from '../components/UserAvatar';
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
  const [candidateVideoPool, setCandidateVideoPool] = useState<Video[]>(() => {
    if (isInitiallyOffline) return [];
    return videoService.getCachedVideos({ isShort: false });
  });
  const [sidebarDisplayCount, setSidebarDisplayCount] = useState<number>(8);
  const [isLoadingMoreSidebar, setIsLoadingMoreSidebar] = useState<boolean>(false);
  const sidebarSentinelRef = useRef<HTMLDivElement>(null);
  const [isDescriptionExpanded, setIsDescriptionExpanded] = useState(false);
  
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

  useEffect(() => {
    if (currentUser?.uid) {
      void recommendationService.syncNotInterestedFromCloud(currentUser.uid);
    }
  }, [currentUser?.uid]);

  useEffect(() => {
    const onNotInterestedUpdated = () => {
      setNotInterestedVersion(v => v + 1);
    };
    window.addEventListener(NOT_INTERESTED_EVENT, onNotInterestedUpdated);
    return () => window.removeEventListener(NOT_INTERESTED_EVENT, onNotInterestedUpdated);
  }, []);

  // YouTube-style smart recommendation algorithm for Watch sidebar
  const recommendedSidebarVideos = React.useMemo(() => {
    if (!video || candidateVideoPool.length === 0) return [];
    return recommendationService.getWatchSidebarRecommendations({
      currentVideo: video,
      allVideos: candidateVideoPool,
      selectedCategory: selectedCategoryFilter,
      userUid: currentUser?.uid,
    });
  }, [video, candidateVideoPool, selectedCategoryFilter, currentUser?.uid]);

  // Filter newly dismissed videos without re-running random jitter so next video slides right into the slot
  const filteredSidebarVideos = React.useMemo(() => {
    const blocked = recommendationService.getNotInterestedIds(currentUser?.uid);
    if (blocked.size === 0) return recommendedSidebarVideos;
    return recommendedSidebarVideos.filter(v => !blocked.has(v.videoId));
  }, [recommendedSidebarVideos, notInterestedVersion, currentUser?.uid]);

  const displayedSidebarVideos = React.useMemo(() => {
    return filteredSidebarVideos.slice(0, sidebarDisplayCount);
  }, [filteredSidebarVideos, sidebarDisplayCount]);

  const hasMoreSidebarVideos = sidebarDisplayCount < filteredSidebarVideos.length;

  // Infinite scroll trigger for Watch sidebar videos
  useEffect(() => {
    if (!hasMoreSidebarVideos || isLoadingMoreSidebar) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0] && entries[0].isIntersecting) {
        setIsLoadingMoreSidebar(true);
        setTimeout(() => {
          setSidebarDisplayCount(prev => prev + 8);
          setIsLoadingMoreSidebar(false);
        }, 180);
      }
    }, { rootMargin: '300px' });

    const el = sidebarSentinelRef.current;
    if (el) {
      observer.observe(el);
    }
    return () => {
      if (el) observer.unobserve(el);
      observer.disconnect();
    };
  }, [hasMoreSidebarVideos, isLoadingMoreSidebar, filteredSidebarVideos.length]);

  // Dynamic category pills list for Watch page sidebar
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

    // Add popular categories from candidate video pool that have videos
    const popularCats = ['Music', 'Gaming', 'Technology', 'Education', 'Entertainment', 'News', 'Comedy', 'Sports', 'Science'];
    const presentCats = new Set(
      candidateVideoPool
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
    setSidebarDisplayCount(8);
  };
  
  // Reporting state
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportType, setReportType] = useState<'video' | 'comment'>('video');
  const [reportTargetId, setReportTargetId] = useState('');
  const [reportReason, setReportReason] = useState<'spam' | 'misleading' | 'harassment' | 'copyright' | 'inappropriate' | 'other'>('spam');
  const [reportDetails, setReportDetails] = useState('');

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
      }).catch(() => {
        setCandidateVideoPool([]);
      });
    };

    const handleOnline = () => {
      setIsOnline(true);
      setSelectedCategoryFilter('All');
      if (!PUBLIC_ADS_DISABLED) {
        adService.getActiveAds(5).then(setActiveAds).catch(() => {});
      }
      adminService.getVideoAdsConfig().then(setVideoAdsConfig).catch(() => {});
      videoService.getVideos({ isShort: false, limit: 120 }).then((pool) => {
        if (pool.length > 0) setCandidateVideoPool(pool);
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

  // Keyboard shortcut listener for 't' (Theater Mode)
  const [commentsCollapsed, setCommentsCollapsed] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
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
      setCommentsCollapsed(typeof window !== 'undefined' ? window.innerWidth < 768 : false);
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
      if (cached && !isOfflineNow) {
        setVideo(cached);
        setLoading(false);
        if (cached.creatorId) {
          const cr = userService.getCachedUserProfile(cached.creatorId);
          if (cr) setCreator(cr);
        }
      } else {
        // When offline, resolve IndexedDB blob before mounting player so remote URL never stalls first
        setVideo(null);
        setCreator(null);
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

        userService.getUserProfile(mergedVideo.creatorId, false).then(crProfile => {
          if (isMounted && crProfile) {
            setCreator(crProfile);
            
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

        // Check offline downloaded status
        downloadService.isDownloaded(videoId).then(isD => {
          if (isMounted) setIsDownloaded(isD || Boolean(offlineVideoFallback));
        }).catch(console.error);

        // Fetch public videos for sidebar recommendation algorithm (smaller batch on mobile)
        const sidebarFetchLimit = typeof window !== 'undefined' && window.innerWidth < 768 ? 45 : 80;
        videoService.getVideos({ isShort: false, limit: sidebarFetchLimit }).then(pool => {
          if (isMounted && pool.length > 0) {
            setCandidateVideoPool(pool);
          }
        }).catch(console.error);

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
      // Award 2 points for watching quietly
      userService.awardPoints(currentUser.uid, 2).catch(console.error);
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
          <div className="w-full lg:w-[380px] xl:w-[402px] shrink-0 space-y-4 px-0 sm:px-0">
            <div className="px-3.5 sm:px-0">
              <div className="h-4 bg-slate-100 dark:bg-[#1e293b] rounded-lg w-1/3 animate-pulse mb-2" />
            </div>
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="flex flex-col md:flex-row gap-3 animate-pulse">
                <div className="w-full md:w-40 aspect-video bg-slate-100 dark:bg-[#1e293b] rounded-none sm:rounded-xl shrink-0" />
                <div className="flex items-start gap-3 flex-1 px-3.5 sm:px-0 md:py-1">
                  <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-[#1e293b] shrink-0 md:hidden" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 bg-slate-100 dark:bg-[#1e293b] rounded-lg" />
                    <div className="h-3 bg-slate-100 dark:bg-[#1e293b] rounded-lg w-2/3" />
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
        await likeService.likeVideo(video.videoId, currentUser.uid, video);
        // Award 5 points for liking video quietly in background
        userService.awardPoints(currentUser.uid, 5).catch(console.error);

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
    const shareUrl = `${window.location.origin}/#/watch/${video.videoId}`;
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
        userService.awardPoints(currentUser.uid, 10).catch(console.warn);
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
              <h1 className="text-[18px] sm:text-lg md:text-xl font-bold md:font-extrabold text-[#0f0f0f] dark:text-[#F8FAFC] leading-[1.3] md:leading-snug flex-1 min-w-0 break-words">
                <RichText text={video.title} onTimestampClick={handleTimestampSeek} />
              </h1>
            </div>

            {/* Mobile YouTube-style 1-line metadata summary + ...more trigger */}
            <button
              type="button"
              onClick={() => setIsDescriptionExpanded(prev => !prev)}
              aria-expanded={isDescriptionExpanded}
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
                {isDescriptionExpanded
                  ? (isHindi ? 'कम दिखाएं' : 'less')
                  : (isHindi ? '...और' : '...more')}
              </span>
            </button>
          </div>

          <div className="flex flex-col md:flex-row md:flex-wrap md:items-center md:justify-between gap-3 md:gap-4 pt-0.5 pb-1 md:py-2 md:border-y md:border-slate-200 md:dark:border-[#334155] min-w-0 w-full">
            {/* Creator Channel Row (Order 2 on mobile below action pills, Order 1 on desktop left) */}
            <div className="order-2 md:order-1 flex items-center justify-between gap-3 min-w-0 w-full md:w-auto">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                <UserAvatar 
                  uid={video.creatorId}
                  fallbackPhotoURL={video.creatorPhotoURL}
                  fallbackDisplayName={video.creatorDisplayName}
                  size="md"
                  onClick={() => navigate('creator', video.creatorUsername)}
                  className="w-9 h-9 sm:w-11 sm:h-11 rounded-full shadow-xs cursor-pointer hover:scale-105 transition-transform shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <h4 
                    onClick={() => navigate('creator', video.creatorUsername)}
                    className="text-[14px] sm:text-sm font-bold sm:font-black text-[#0f0f0f] dark:text-[#F8FAFC] hover:underline cursor-pointer truncate flex items-center gap-1.5"
                  >
                    <span className="truncate">{video.creatorDisplayName || video.creatorUsername || "Creator"}</span>
                    {(isUserVerified(creator) || isUserVerified(userService.getCachedUserProfile(video.creatorId))) && (
                      <span className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white shadow-sm" title="Verified Creator" aria-label="Verified Creator">
                        <svg className="h-2.5 w-2.5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <path d="m5 12.5 4.2 4.2L19 7" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </span>
                    )}
                  </h4>
                  <p className="hidden sm:block text-[11px] font-semibold text-blue-600 dark:text-blue-400 leading-tight mt-0.5 truncate">
                    @{video.creatorUsername || 'creator'}
                  </p>
                  <p className="text-[11.5px] sm:text-[10px] text-[#606060] dark:text-[#94A3B8] font-medium leading-tight mt-0.5 tabular-nums">
                    {creator ? (isHindi ? `${formatSubscribers(creator.followersCount).replace(/followers?|subscribers?/i, '').trim()} फ़ॉलोअर्स` : formatSubscribers(creator.followersCount)) : (isHindi ? '0 फ़ॉलोअर्स' : '0 followers')}
                  </p>
                </div>
              </div>

              {activeUid === video.creatorId ? (
                <button
                  type="button"
                  onClick={() => navigate('studio')}
                  className="ml-auto md:ml-3 shrink-0 px-4 py-2 text-xs font-bold rounded-full bg-[#f2f2f2] hover:bg-[#e5e5e5] dark:bg-[#1E293B] dark:hover:bg-slate-800 text-[#0f0f0f] dark:text-[#F8FAFC] border border-slate-200 dark:border-slate-700 transition-all cursor-pointer shadow-xs active:scale-95"
                  title={t('nav_studio', 'Creator Studio')}
                >
                  {t('nav_studio', 'Creator Studio')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSubscribeToggle}
                  disabled={isSubscribing}
                  className={`ml-auto md:ml-3 shrink-0 px-4 sm:px-5 py-2 text-xs font-extrabold rounded-full border transition-all cursor-pointer shadow-xs active:scale-95 disabled:opacity-60 ${
                    subscribed ? 'si-btn-following' : 'si-btn-follow'
                  }`}
                  title={subscribed ? 'Following' : 'Follow'}
                >
                  {subscribed ? t('action_subscribed', 'Following') : t('action_subscribe', 'Follow')}
                </button>
              )}
            </div>

            {/* Video Social controls (Order 1 on mobile directly under metadata, Order 2 on desktop right) */}
            <div className="order-1 md:order-2 relative w-full xl:w-auto max-w-full min-w-0">
              <div className="flex flex-nowrap sm:flex-wrap items-center gap-2 pb-0.5 w-full max-w-full min-w-0 overflow-x-auto sm:overflow-visible [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                {/* Like Pill */}
                <div className="h-9 bg-[#f2f2f2] hover:bg-[#e5e5e5] dark:bg-[#272727] dark:hover:bg-[#3f3f3f] rounded-full flex items-center text-xs font-semibold sm:font-bold text-[#0f0f0f] dark:text-[#f1f1f1] transition-colors shrink-0">
                  <button
                    onClick={handleLikeToggle}
                    className="h-full flex items-center gap-1.5 px-3.5 sm:px-4 rounded-full cursor-pointer transition-colors"
                    title={t('action_like', 'Like')}
                  >
                    <ThumbsUp className={`w-4 h-4 ${liked ? 'fill-[#2563eb] text-[#2563eb]' : ''}`} />
                    <span className="tabular-nums">{(video.likesCount || 0).toLocaleString()}</span>
                  </button>
                </div>

                {/* Share Pill */}
                <button
                  onClick={handleShare}
                  className="h-9 bg-[#f2f2f2] hover:bg-[#e5e5e5] dark:bg-[#272727] dark:hover:bg-[#3f3f3f] rounded-full px-3.5 sm:px-4 flex items-center gap-1.5 text-xs font-semibold sm:font-bold text-[#0f0f0f] dark:text-[#f1f1f1] transition-colors cursor-pointer shrink-0"
                  title={t('action_share', 'Share')}
                >
                  <Share2 className="w-4 h-4" />
                  <span>{t('action_share', 'Share')}</span>
                </button>

                {/* Download Pill */}
                <button
                  onClick={handleDownloadToggle}
                  disabled={downloadProgress !== null}
                  className={`h-9 rounded-full px-3.5 sm:px-4 flex items-center gap-1.5 text-xs font-semibold sm:font-bold transition-colors cursor-pointer shrink-0 ${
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
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      <span>{t('action_downloaded', 'Downloaded')}</span>
                    </>
                  ) : (
                    <>
                      <ArrowDownToLine className="w-4 h-4" />
                      <span>{t('action_download', 'Download')}</span>
                    </>
                  )}
                </button>

                {/* Save Pill */}
                <button
                  onClick={() => {
                    setSaveModalVideo(video);
                    setPlaylistModalOpen(true);
                  }}
                  className={`h-9 rounded-full px-3.5 sm:px-4 flex items-center gap-1.5 text-xs font-semibold sm:font-bold transition-colors cursor-pointer shrink-0 ${
                    saved
                      ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                      : 'bg-[#f2f2f2] hover:bg-[#e5e5e5] dark:bg-[#272727] dark:hover:bg-[#3f3f3f] text-[#0f0f0f] dark:text-[#f1f1f1]'
                  }`}
                  title={isHindi ? 'प्लेलिस्ट में सहेजें' : 'Save to Playlist'}
                >
                  <Bookmark className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
                  <span>{saved ? t('action_saved', 'Saved') : t('action_save', 'Save')}</span>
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
                        ? 'bg-blue-600 text-white' 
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

        {/* Video Description Box (Always visible on md+; expands cleanly on mobile when ...more tapped) */}
        <div className={`${isDescriptionExpanded ? 'block' : 'hidden md:block'} mx-3.5 sm:mx-0 p-3.5 sm:p-4 bg-[#f2f2f2] md:bg-slate-100/90 dark:bg-[#1e1e1e] md:dark:bg-[#1E293B]/70 rounded-xl sm:rounded-2xl border border-transparent md:border-slate-200/70 md:dark:border-slate-800 shadow-xs space-y-2`}>
          <div className="flex flex-wrap items-center gap-2 text-xs font-black text-slate-900 dark:text-white">
            {video.isLive ? (
              <span className="text-red-600 dark:text-red-400 flex items-center gap-1.5 font-black">
                <span className="w-2 h-2 rounded-full bg-red-600 animate-pulse" />
                {formatLocalizedViews(video.viewsCount || 0)} {isHindi ? 'लाइव देख रहे हैं' : 'watching now'}
              </span>
            ) : (
              <span>{formatLocalizedViews(video.viewsCount || 0)}</span>
            )}
            <span>•</span>
            <span>
              {video.isLive 
                ? (isHindi ? 'लाइव प्रसारण जारी है' : 'Live Stream Active')
                : (video.createdAt ? (isHindi ? new Date(video.createdAt).toLocaleDateString('hi-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : new Date(video.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })) : (isHindi ? 'अभी-अभी' : 'Just now'))}
            </span>
            {video.category && (
              <>
                <span>•</span>
                <span 
                  onClick={() => navigate('home', undefined, { category: video.category })}
                  className="uppercase text-[#0070f3] dark:text-[#00d2ff] hover:text-[#005cd6] dark:hover:text-[#67e8f9] hover:underline cursor-pointer font-bold transition-colors"
                >
                  #{video.category}
                </span>
              </>
            )}
          </div>

          {/* Real Hashtags from Database if tags exist (Electric Blue) */}
          {video.tags && video.tags.length > 0 && (
            <div className="flex flex-wrap gap-2 text-xs font-bold">
              {video.tags.map((t, idx) => (
                <span 
                  key={idx}
                  onClick={() => navigate('search', undefined, { q: `#${t}` })}
                  className="text-[#0070f3] dark:text-[#00d2ff] hover:text-[#005cd6] dark:hover:text-[#67e8f9] hover:underline cursor-pointer transition-colors"
                >
                  #{t}
                </span>
              ))}
            </div>
          )}

          {/* Real Video Description from Database */}
          <div className="text-xs text-slate-700 dark:text-slate-300 font-medium leading-relaxed pt-1">
            {video.description ? (
              video.description.length <= 150 ? (
                <div>
                  <RichText text={video.description} onTimestampClick={handleTimestampSeek} />
                  {isDescriptionExpanded && (
                    <button
                      type="button"
                      onClick={() => setIsDescriptionExpanded(false)}
                      className="md:hidden mt-2 font-black text-[#0070f3] dark:text-[#00d2ff] hover:underline cursor-pointer block text-xs"
                    >
                      {isHindi ? 'कम दिखाएं' : 'Show less'}
                    </button>
                  )}
                </div>
              ) : isDescriptionExpanded ? (
                <div>
                  <RichText text={video.description} onTimestampClick={handleTimestampSeek} />
                  <button
                    type="button"
                    onClick={() => setIsDescriptionExpanded(false)}
                    className="mt-2 font-black text-[#0070f3] dark:text-[#00d2ff] hover:underline cursor-pointer block text-xs"
                  >
                    {isHindi ? 'कम दिखाएं' : 'Show less'}
                  </button>
                </div>
              ) : (
                <div>
                  <RichText text={video.description.slice(0, 150) + '...'} onTimestampClick={handleTimestampSeek} className="inline" />
                  <button
                    type="button"
                    onClick={() => setIsDescriptionExpanded(true)}
                    className="ml-1 font-black text-[#0070f3] dark:text-[#00d2ff] hover:underline cursor-pointer inline-block text-xs"
                  >
                    {isHindi ? '...और दिखाएं' : '...more'}
                  </button>
                </div>
              )
            ) : (
              <div>
                <p className="text-slate-400 dark:text-slate-500 italic">{isHindi ? 'इस वीडियो के लिए कोई विवरण नहीं दिया गया है।' : 'No description provided for this video.'}</p>
                {isDescriptionExpanded && (
                  <button
                    type="button"
                    onClick={() => setIsDescriptionExpanded(false)}
                    className="md:hidden mt-2 font-black text-[#0070f3] dark:text-[#00d2ff] hover:underline cursor-pointer block text-xs"
                  >
                    {isHindi ? 'कम दिखाएं' : 'Show less'}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Comments Section (Compact Preview Card on Mobile, Full Inline Thread when Expanded) */}
        <div className="mx-3.5 sm:mx-0 space-y-3 md:space-y-4 bg-[#f2f2f2] md:bg-white dark:bg-[#1e1e1e] md:dark:bg-[#111827] px-3.5 py-3 md:p-4 rounded-xl sm:rounded-2xl border border-transparent md:border-slate-200/80 md:dark:border-[#334155] shadow-none md:shadow-xs">
          {video.commentsMode === 'disabled' ? (
            <p className="py-2 text-center text-xs font-medium text-slate-500 dark:text-slate-400">
              {isHindi ? 'इस वीडियो के लिए कमेंट्स बंद हैं।' : 'This comment section is disabled.'}
            </p>
          ) : (
            <>
          <div 
            onClick={() => setCommentsCollapsed(!commentsCollapsed)}
            className="cursor-pointer select-none"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h3 className="text-[14px] md:text-xs font-bold md:font-extrabold md:uppercase text-[#0f0f0f] dark:text-[#F8FAFC] md:tracking-wider">
                  {t('comments', 'Comments')}
                </h3>
                <span className="text-xs font-semibold text-[#606060] dark:text-[#aaaaaa] tabular-nums">
                  {video.commentsCount}
                </span>
              </div>

              <button
                type="button"
                aria-label={commentsCollapsed ? (isHindi ? 'कमेंट्स खोलें' : 'Expand comments') : (isHindi ? 'कमेंट्स बंद करें' : 'Collapse comments')}
                className="p-1 hover:bg-black/5 dark:hover:bg-white/10 rounded-full text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
              >
                {commentsCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
              </button>
            </div>

            {commentsCollapsed && (() => {
              const previewComment = comments.find(c => !c.parentCommentId && c.status !== 'pending');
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
                      <p className="text-xs text-[#0f0f0f] dark:text-[#f1f1f1] line-clamp-1 flex-1 min-w-0 font-normal">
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
                      <p className="text-xs text-[#606060] dark:text-[#aaaaaa] line-clamp-1 flex-1 min-w-0">
                        {!isOnline
                          ? (isHindi ? 'ऑफ़लाइन होने पर कमेंट्स उपलब्ध नहीं हैं' : 'Comments unavailable offline')
                          : (isHindi ? 'पब्लिक कमेंट जोड़ें...' : 'Add a comment...')}
                      </p>
                    </>
                  )}
                </div>
              );
            })()}
          </div>

          {!commentsCollapsed && (
            <>
              {/* Form to submit comment */}
              <form onSubmit={handlePostComment} className="flex gap-2 sm:gap-3">
            <UserAvatar 
              uid={currentUser?.uid}
              fallbackPhotoURL={currentUserProfile?.photoURL}
              fallbackDisplayName={currentUserProfile?.displayName || currentUserProfile?.username}
              size="sm"
              className="max-sm:hidden hidden sm:flex w-9 h-9 border border-slate-200 dark:border-slate-700 shrink-0"
            />
            <div className="flex-1 flex gap-2">
              <input
                type="text"
                placeholder={t('add_comment_placeholder', 'Add a public comment...')}
                value={newCommentText}
                onChange={(e) => setNewCommentText(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#334155] bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 text-xs font-medium"
              />
              <button 
                type="submit"
                disabled={isPostingComment || !newCommentText.trim()}
                className="px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl flex items-center justify-center cursor-pointer shadow-xs transition-colors"
                title={t('comment_btn', 'Comment')}
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>

          {/* Comments List (YouTube-style Skeleton + Smooth Reveal) */}
          <div className="space-y-4">
            {commentsLoading && comments.length === 0 ? (
              <div className="space-y-4 py-2" aria-label={isHindi ? 'टिप्पणियां लोड हो रही हैं' : 'Loading comments'}>
                {[0, 1, 2, 3].map((skelIdx) => (
                  <div key={skelIdx} className="flex gap-3 items-start animate-pulse">
                    <div className="w-9 h-9 rounded-full bg-slate-200 dark:bg-[#272727] shrink-0" />
                    <div className="flex-1 min-w-0 bg-slate-50/80 dark:bg-[#1a1a1a] p-4 rounded-2xl border border-slate-200/70 dark:border-[#2a2a2a] space-y-2.5">
                      <div className="flex items-center gap-2">
                        <div className="h-3 w-24 rounded-full bg-slate-200 dark:bg-[#2f2f2f]" />
                        <div className="h-2.5 w-16 rounded-full bg-slate-200/80 dark:bg-[#272727]" />
                      </div>
                      <div className={`h-3 rounded-full bg-slate-200 dark:bg-[#2f2f2f] ${skelIdx % 2 === 0 ? 'w-11/12' : 'w-4/5'}`} />
                      <div className={`h-3 rounded-full bg-slate-200/80 dark:bg-[#272727] ${skelIdx === 1 ? 'w-2/3' : 'w-1/2'}`} />
                      <div className="flex items-center gap-4 pt-1">
                        <div className="h-3 w-10 rounded-full bg-slate-200/80 dark:bg-[#272727]" />
                        <div className="h-3 w-8 rounded-full bg-slate-200/80 dark:bg-[#272727]" />
                        <div className="h-3 w-12 rounded-full bg-slate-200/80 dark:bg-[#272727]" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : comments.length === 0 ? (
              <p className="text-xs text-slate-400 dark:text-[#94A3B8] py-6 text-center font-medium">
                {!isOnline
                  ? (isHindi ? 'ऑफ़लाइन होने पर कमेंट्स उपलब्ध नहीं हैं।' : 'Comments are unavailable offline.')
                  : t('be_first_comment', 'No comments yet. Be the first to share your thoughts!')}
              </p>
            ) : (
              (() => {
                const topLevelComments = comments.filter(c => !c.parentCommentId);
                const visibleTopLevelComments = topLevelComments.slice(0, visibleCommentsCount);
                const remainingCount = topLevelComments.length - visibleTopLevelComments.length;
                return (
                  <>
                    {visibleTopLevelComments.map((comm, commIdx) => (
                <div
                  key={comm.commentId}
                  style={{ animationDelay: `${Math.min(commIdx, 8) * 35}ms` }}
                  className="space-y-3 si-card-animate"
                >
                  <div className="flex gap-3 items-start group">
                    {/* User Avatar with real-time profile sync */}
                    <UserAvatar 
                      uid={comm.uid}
                      fallbackPhotoURL={comm.photoURL}
                      fallbackDisplayName={comm.displayName}
                      size="sm"
                      className="shrink-0 border border-slate-200 dark:border-slate-800"
                    />

                    {/* Body content */}
                    <div className="flex-1 min-w-0 bg-white dark:bg-[#111827] p-4 rounded-2xl border border-slate-200/80 dark:border-[#334155] relative shadow-xs hover:border-blue-300 dark:hover:border-blue-700 transition-colors">
                      {comm.isPinned && (
                        <div className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400 text-[11px] font-black mb-1.5">
                          <Pin className="w-3.5 h-3.5 rotate-45 fill-current" />
                          <span>Pinned by {video.creatorDisplayName}</span>
                        </div>
                      )}

                      <div className="flex items-center gap-1.5 mb-1.5 flex-wrap">
                        <span className="text-xs font-black text-slate-900 dark:text-[#F8FAFC]">
                          {comm.displayName}
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-[#94A3B8] font-bold truncate">
                          @{comm.username}
                        </span>
                        <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">
                          • {formatTimeAgo(comm.createdAt)}
                        </span>
                        {comm.status === 'pending' && isVideoOwner && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[9px] font-bold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                            Held for review
                          </span>
                        )}
                      </div>

                      {editingCommentId === comm.commentId ? (
                        <div className="flex gap-2 mt-2">
                          <input
                            type="text"
                            value={editingCommentText}
                            onChange={(e) => setEditingCommentText(e.target.value)}
                            className="flex-1 px-4 py-2 text-xs border border-slate-200 dark:border-[#334155] bg-slate-50 dark:bg-[#1E293B] rounded-xl font-bold"
                          />
                          <button
                            onClick={() => handleCommentEdit(comm.commentId)}
                            className="px-4 py-2 bg-blue-600 text-white text-[10px] font-black uppercase rounded-xl"
                          >
                            Save
                          </button>
                          <button
                            onClick={() => setEditingCommentId(null)}
                            className="px-4 py-2 bg-slate-100 text-slate-700 text-[10px] font-black uppercase rounded-xl"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed font-medium">
                            {renderCommentText(comm.text)}
                          </p>
                          
                          {/* YouTube-Style Comment Action Row: Like, Dislike, Creator Heart, Reply */}
                          <div className="flex items-center gap-1 sm:gap-2 mt-3 flex-wrap">
                            {isVideoOwner && comm.status === 'pending' && (
                              <button
                                type="button"
                                onClick={() => handleApproveComment(comm.commentId)}
                                className="rounded-full bg-emerald-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-emerald-700"
                              >
                                Approve
                              </button>
                            )}
                            {/* Like (Thumbs Up) */}
                            <button
                              onClick={() => handleLikeComment(comm)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold transition-all cursor-pointer active:scale-90 ${
                                likedCommentIds.has(comm.commentId)
                                  ? 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60'
                                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                              title="Like"
                              aria-label="Like comment"
                            >
                              <ThumbsUp
                                className={`w-3.5 h-3.5 transition-transform ${
                                  likedCommentIds.has(comm.commentId) ? 'fill-current scale-110' : ''
                                }`}
                              />
                              {(comm.likesCount || 0) > 0 && (
                                <span className="text-[11px] font-bold">
                                  {formatViews(comm.likesCount)}
                                </span>
                              )}
                            </button>

                            {/* Dislike (Thumbs Down) */}
                            <button
                              onClick={() => handleDislikeComment(comm)}
                              className={`p-1.5 rounded-full text-xs transition-all cursor-pointer active:scale-90 ${
                                dislikedCommentIds.has(comm.commentId)
                                  ? 'text-slate-900 dark:text-white bg-slate-200 dark:bg-slate-700'
                                  : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                              title="Dislike"
                              aria-label="Dislike comment"
                            >
                              <ThumbsDown
                                className={`w-3.5 h-3.5 transition-transform ${
                                  dislikedCommentIds.has(comm.commentId) ? 'fill-current scale-110' : ''
                                }`}
                              />
                            </button>

                            {/* Creator Heart: if channel owner, clickable; otherwise creator badge */}
                            {isVideoOwner ? (
                              <button
                                onClick={() => handleHeartComment(comm)}
                                className={`p-1.5 rounded-full transition-all cursor-pointer active:scale-90 relative ${
                                  comm.hasCreatorHeart
                                    ? 'text-rose-500 bg-rose-50 dark:bg-rose-950/40'
                                    : 'text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                                }`}
                                title={comm.hasCreatorHeart ? "Remove creator heart" : "Heart this comment as creator"}
                              >
                                <Heart className={`w-3.5 h-3.5 ${comm.hasCreatorHeart ? 'fill-rose-500 text-rose-500' : ''}`} />
                              </button>
                            ) : comm.hasCreatorHeart ? (
                              <div 
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/40 border border-rose-200/50 dark:border-rose-900/50 text-[10px] font-bold text-rose-600 dark:text-rose-400"
                                title={`Loved by ${video.creatorDisplayName}`}
                              >
                                <UserAvatar
                                  uid={video.creatorId}
                                  fallbackPhotoURL={video.creatorPhotoURL}
                                  fallbackDisplayName={video.creatorDisplayName}
                                  size="xs"
                                  className="w-3.5 h-3.5 rounded-full"
                                />
                                <Heart className="w-2.5 h-2.5 fill-rose-500 text-rose-500" />
                              </div>
                            ) : null}

                            {/* Reply Button */}
                            <button 
                              onClick={() => handleReplyClick(comm.commentId)}
                              className="px-2.5 py-1 text-[11px] font-extrabold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-all cursor-pointer"
                            >
                              Reply
                            </button>
                          </div>
                        </>
                      )}

                      {/* Reply Input Form */}
                      {editingCommentId === `reply-${comm.commentId}` && (
                        <div className="mt-4 flex gap-2">
                          <input
                            type="text"
                            autoFocus
                            placeholder="Write a reply..."
                            value={editingCommentText}
                            onChange={(e) => setEditingCommentText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey && editingCommentText.trim()) {
                                e.preventDefault();
                                handlePostReply(comm.commentId);
                              }
                            }}
                            className="flex-1 px-4 py-2 text-xs border border-slate-200 dark:border-[#334155] bg-slate-50 dark:bg-[#1E293B] rounded-xl font-bold focus:outline-none focus:ring-1 focus:ring-blue-500"
                          />
                          <button
                            type="button"
                            onClick={() => handlePostReply(comm.commentId)}
                            disabled={!editingCommentText.trim()}
                            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-[10px] font-black uppercase rounded-xl cursor-pointer transition-colors shadow-xs"
                          >
                            Reply
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCommentId(null);
                              setEditingCommentText('');
                            }}
                            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-black uppercase rounded-xl cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      )}

                      {/* Dropdown controls */}
                      <div className="absolute top-3 right-3 flex items-center">
                        <button
                          onClick={() => toggleCommentDropdown(comm.commentId)}
                          className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 rounded-xl cursor-pointer"
                        >
                          <MoreVertical className="w-3.5 h-3.5" />
                        </button>

                        {commentDropdownRef.current[comm.commentId] && (
                          <div className="absolute right-0 top-8 bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#334155] rounded-xl shadow-xl z-10 py-1.5 min-w-36 text-[10px] font-black uppercase tracking-widest overflow-hidden">
                            {/* Pin / Unpin Button (Channel Creator or Admin only) */}
                            {isVideoOwner && (
                              <button
                                onClick={() => {
                                  handlePinComment(comm.commentId, !comm.isPinned);
                                  toggleCommentDropdown(comm.commentId);
                                }}
                                className="w-full px-4 py-2 hover:bg-blue-50 dark:hover:bg-slate-800 text-left flex items-center gap-2 text-blue-600 dark:text-blue-400 transition-colors"
                              >
                                <Pin className={`w-3.5 h-3.5 rotate-45 ${comm.isPinned ? 'fill-current' : ''}`} />
                                {comm.isPinned ? 'Unpin Comment' : 'Pin Comment'}
                              </button>
                            )}

                            {currentUser?.uid === comm.uid ? (
                              <>
                                <button
                                  onClick={() => {
                                    setEditingCommentId(comm.commentId);
                                    setEditingCommentText(comm.text);
                                    toggleCommentDropdown(comm.commentId);
                                  }}
                                  className="w-full px-4 py-2 hover:bg-blue-50 dark:hover:bg-slate-800 text-left flex items-center gap-2 text-slate-700 dark:text-slate-300 transition-colors"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  Edit
                                </button>
                                <button
                                  onClick={() => {
                                    handleCommentDelete(comm.commentId);
                                    toggleCommentDropdown(comm.commentId);
                                  }}
                                  className="w-full px-4 py-2 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 text-left flex items-center gap-2 transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  Delete
                                </button>
                              </>
                            ) : isVideoOwner ? (
                              <button
                                onClick={() => {
                                  handleCommentDelete(comm.commentId);
                                  toggleCommentDropdown(comm.commentId);
                                }}
                                className="w-full px-4 py-2 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 text-left flex items-center gap-2 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Delete
                              </button>
                            ) : (
                              <button
                                onClick={() => {
                                  setReportType('comment');
                                  setReportTargetId(comm.commentId);
                                  setReportModalOpen(true);
                                  toggleCommentDropdown(comm.commentId);
                                }}
                                className="w-full px-4 py-2 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 text-left flex items-center gap-2 transition-colors"
                              >
                                <Flag className="w-3.5 h-3.5" />
                                Report
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Render Replies (Collapsible YouTube-Style) */}
                  {(() => {
                    const commentReplies = comments.filter(reply => reply.parentCommentId === comm.commentId);
                    const repliesCount = commentReplies.length;
                    const isExpanded = expandedReplies[comm.commentId];

                    if (repliesCount === 0) return null;

                    return (
                      <div className="ml-12 mt-2 space-y-3">
                        <button
                          onClick={() => setExpandedReplies(prev => ({ ...prev, [comm.commentId]: !isExpanded }))}
                          className="text-xs font-black text-blue-600 dark:text-blue-400 hover:text-blue-700 flex items-center gap-1.5 cursor-pointer transition-colors select-none py-1 focus:outline-none"
                        >
                          <span className="text-[10px]">{isExpanded ? '▲' : '▼'}</span>
                          <span>{isExpanded ? 'Hide replies' : `Show ${repliesCount} ${repliesCount === 1 ? 'reply' : 'replies'}`}</span>
                        </button>

                        {isExpanded && (
                          <div className="space-y-3 pt-2 animate-in slide-in-from-top-2 duration-200">
                            {commentReplies.map(reply => (
                              <div key={reply.commentId} className="flex gap-3 items-start group">
                                <UserAvatar 
                                  uid={reply.uid}
                                  fallbackPhotoURL={reply.photoURL}
                                  fallbackDisplayName={reply.displayName}
                                  size="xs"
                                  className="shrink-0 border border-slate-200 dark:border-slate-800"
                                />
                                <div className="flex-1 min-w-0 bg-slate-50/50 dark:bg-[#0f0f0f]/40 p-3 rounded-2xl border border-slate-100 dark:border-slate-800 relative">
                                  <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                                    <span className="text-[11px] font-black text-slate-900 dark:text-[#F8FAFC]">{reply.displayName}</span>
                                    <span className="text-[9px] text-slate-400 font-medium">• {formatTimeAgo(reply.createdAt)}</span>
                                    {reply.status === 'pending' && isVideoOwner && (
                                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[9px] font-bold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                                        Held for review
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs text-slate-600 dark:text-slate-400 font-medium leading-relaxed">
                                    {renderCommentText(reply.text)}
                                  </p>

                                  {/* Action row for reply */}
                                  <div className="flex items-center gap-1 sm:gap-2 mt-2">
                                    {isVideoOwner && reply.status === 'pending' && (
                                      <button
                                        type="button"
                                        onClick={() => handleApproveComment(reply.commentId)}
                                        className="rounded-full bg-emerald-600 px-2 py-1 text-[9px] font-bold text-white hover:bg-emerald-700"
                                      >
                                        Approve
                                      </button>
                                    )}
                                    <button
                                      onClick={() => handleLikeComment(reply)}
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold transition-all cursor-pointer active:scale-90 ${
                                        likedCommentIds.has(reply.commentId)
                                          ? 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60'
                                          : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                                      }`}
                                      title="Like reply"
                                    >
                                      <ThumbsUp className={`w-3 h-3 ${likedCommentIds.has(reply.commentId) ? 'fill-current' : ''}`} />
                                      {(reply.likesCount || 0) > 0 && (
                                        <span className="text-[10px]">
                                          {formatViews(reply.likesCount)}
                                        </span>
                                      )}
                                    </button>

                                    <button
                                      onClick={() => handleDislikeComment(reply)}
                                      className={`p-1 rounded-full text-xs transition-all cursor-pointer active:scale-90 ${
                                        dislikedCommentIds.has(reply.commentId)
                                          ? 'text-slate-900 dark:text-white bg-slate-200 dark:bg-slate-700'
                                          : 'text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                                      }`}
                                      title="Dislike reply"
                                    >
                                      <ThumbsDown className={`w-3 h-3 ${dislikedCommentIds.has(reply.commentId) ? 'fill-current' : ''}`} />
                                    </button>

                                    {isVideoOwner ? (
                                      <button
                                        onClick={() => handleHeartComment(reply)}
                                        className={`p-1 rounded-full transition-all cursor-pointer active:scale-90 ${
                                          reply.hasCreatorHeart
                                            ? 'text-rose-500 bg-rose-50 dark:bg-rose-950/40'
                                            : 'text-slate-400 hover:text-rose-500'
                                        }`}
                                        title={reply.hasCreatorHeart ? "Remove heart" : "Heart reply"}
                                      >
                                        <Heart className={`w-3 h-3 ${reply.hasCreatorHeart ? 'fill-rose-500 text-rose-500' : ''}`} />
                                      </button>
                                    ) : reply.hasCreatorHeart ? (
                                      <div 
                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/40 text-[9px] font-bold text-rose-500"
                                        title={`Loved by ${video.creatorDisplayName}`}
                                      >
                                        <Heart className="w-2.5 h-2.5 fill-rose-500 text-rose-500" />
                                      </div>
                                    ) : null}
                                  </div>
                                  
                                  {/* Dropdown for replies (only delete for owner) */}
                                  {currentUser?.uid === reply.uid && (
                                    <button 
                                      onClick={() => handleCommentDelete(reply.commentId)}
                                      className="absolute top-2 right-2 p-1 text-slate-300 hover:text-rose-500 transition-colors opacity-0 group-hover:opacity-100 cursor-pointer"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
                    ))}
                    {remainingCount > 0 && (
                      <div className="pt-2 flex justify-center">
                        <button
                          type="button"
                          onClick={() => setVisibleCommentsCount(prev => prev + 10)}
                          className="px-5 py-2.5 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-[#1E293B] dark:hover:bg-slate-800 text-xs font-extrabold text-blue-600 dark:text-blue-400 border border-slate-200 dark:border-slate-700 transition-all cursor-pointer active:scale-95 flex items-center gap-2"
                        >
                          <ChevronDown className="w-4 h-4" />
                          <span>
                            {isHindi
                              ? `और कमेंट देखें (${remainingCount} बाकी)`
                              : `Show more comments (${remainingCount} remaining)`}
                          </span>
                        </button>
                      </div>
                    )}
                  </>
                );
              })()
            )}
          </div>
        </>
      )}
            </>
          )}
    </div>
      </div>

      {/* SECONDARY COLUMN: Recommended Sidebar (Elevated above Ambient Light backdrop) */}
      <div
        className={`w-full lg:w-[380px] xl:w-[402px] shrink-0 space-y-4 relative z-20 mt-6 lg:mt-0 ${
          isTheaterMode
            ? 'lg:col-start-3 lg:row-start-2 px-0 sm:px-6 lg:px-0'
            : 'lg:col-start-2 lg:row-start-1 lg:row-span-2 px-0'
        }`}
      >
        
        {/* YOUTUBE-STYLE PLAYLIST QUEUE CARD (Desktop) */}
        {activePlaylist && (
          <div className="hidden lg:block bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-sm overflow-hidden">
            {/* Playlist Header */}
            <div className="p-3.5 sm:p-4 bg-slate-50 dark:bg-[#1a2234] border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 mb-1 text-[#2563eb] dark:text-[#38bdf8]">
                  <ListVideo className="w-4 h-4 shrink-0" />
                  <span className="text-[10px] font-black uppercase tracking-wider">
                    {isHindi ? 'प्लेलिस्ट' : 'Now Playing Playlist'}
                  </span>
                </div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white truncate" title={activePlaylist.title}>
                  {activePlaylist.title}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold mt-0.5 truncate">
                  @{activePlaylist.creatorUsername} • {currentPlaylistIndex >= 0 ? currentPlaylistIndex + 1 : 1} / {orderedPlaylistVideos.length}
                  {isPlaylistShuffle ? (isHindi ? ' • शफ़ल चालू' : ' • Shuffled') : ''}
                </p>
              </div>

              {/* Action Buttons: Loop, Shuffle, Collapse */}
              <div className="flex items-center gap-1 shrink-0 pt-0.5">
                <button
                  onClick={() => setIsPlaylistLoop(!isPlaylistLoop)}
                  className={`p-1.5 rounded-xl transition-all cursor-pointer ${
                    isPlaylistLoop 
                      ? 'bg-blue-600 text-white shadow-xs' 
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-700/60'
                  }`}
                  title={isPlaylistLoop ? "Loop Playlist (On)" : "Loop Playlist (Off)"}
                >
                  <Repeat className="w-4 h-4" />
                </button>
                <button
                  onClick={handleTogglePlaylistShuffle}
                  className={`p-1.5 rounded-xl transition-all cursor-pointer ${
                    isPlaylistShuffle 
                      ? 'bg-blue-600 text-white shadow-xs' 
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-700/60'
                  }`}
                  title={isPlaylistShuffle ? "Shuffle (On)" : "Shuffle (Off)"}
                >
                  <Shuffle className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setIsPlaylistPanelOpen(!isPlaylistPanelOpen)}
                  className="p-1.5 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-700/60 transition-colors cursor-pointer"
                  title={isPlaylistPanelOpen ? "Collapse Queue" : "Expand Queue"}
                >
                  {isPlaylistPanelOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Scrollable Playlist Video Queue */}
            {isPlaylistPanelOpen && (
              <div className="max-h-96 overflow-y-auto p-2 space-y-1 scrollbar-thin">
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
                      className={`flex items-center gap-2.5 p-2 rounded-2xl transition-all cursor-pointer ${
                        isCurrent
                          ? 'bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/80 shadow-xs'
                          : 'hover:bg-slate-100/80 dark:hover:bg-slate-800/60 border border-transparent'
                      }`}
                    >
                      {/* Track index / Playing indicator */}
                      <div className="w-5 text-center shrink-0">
                        {isCurrent ? (
                          <PlayIcon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 fill-current mx-auto animate-pulse" />
                        ) : (
                          <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500">{pIdx + 1}</span>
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
                        className="relative w-20 aspect-video rounded-lg overflow-hidden bg-slate-900 shrink-0 border border-slate-200 dark:border-slate-800 cursor-pointer block"
                      >
                        <img 
                          src={pVid.thumbnailUrl} 
                          alt={pVid.title} 
                          loading="lazy"
                          decoding="async"
                          draggable={false}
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
                          className={`block text-xs line-clamp-2 leading-snug cursor-pointer ${
                            isCurrent 
                              ? 'font-extrabold text-blue-600 dark:text-blue-400' 
                              : 'font-bold text-slate-900 dark:text-slate-100 hover:text-blue-500'
                          }`}
                        >
                          {pVid.title}
                        </a>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium truncate mt-0.5">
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

        {/* Category Filter Pills (YouTube Style - online or when offline downloads exist) */}
        {(isOnline || displayedSidebarVideos.length > 0) && (
          <div className="hidden md:flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
            {categoryPills.map((pill) => {
              const isActive = selectedCategoryFilter === pill.id;
              return (
                <button
                  type="button"
                  key={pill.id}
                  onClick={() => handleCategoryFilterChange(pill.id)}
                  className={`px-3.5 py-1.5 rounded-xl border text-xs shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? 'si-chip-active shadow-xs'
                      : 'si-chip-inactive'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        )}

        {/* External Native / Iframe Ad Banner (300x250 above Suggested videos) */}
        {!PUBLIC_ADS_DISABLED && isOnline && (
          <div className="px-3.5 sm:px-0">
            <ExternalBannerAd
              key={video.videoId}
              label={isHindi ? 'विज्ञापन' : 'Advertisement'}
            />
          </div>
        )}

        {(isOnline || displayedSidebarVideos.length > 0) && (
          <div className="px-3.5 sm:px-1 pb-0.5 text-[15px] md:text-xs font-bold text-[#0f0f0f] dark:text-[#f1f1f1] md:text-slate-800 md:dark:text-slate-200">
            {!isOnline
              ? (isHindi ? 'ऑफ़लाइन डाउनलोड्स' : 'Offline downloads')
              : (
                <>
                  <span className="md:hidden">{isHindi ? 'आगे देखें' : 'Up Next'}</span>
                  <span className="hidden md:inline">{isHindi ? 'सुझाए गए वीडियो' : 'Suggested videos'}</span>
                </>
              )}
          </div>
        )}
        
        {/* Related Videos List with YouTube-style Dynamic Algorithm & Infinite Scroll */}
        <div className="space-y-4 md:space-y-2.5">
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
                  className="px-4 py-1.5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-[#0f0f0f] text-xs font-semibold cursor-pointer"
                >
                  {isHindi ? 'डाउनलोड्स खोलें' : 'Open Downloads'}
                </button>
              </div>
            ) : (
              <div className="mx-3.5 sm:mx-0 py-8 px-4 text-center bg-slate-50 dark:bg-slate-900/50 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
                <p className="text-xs text-slate-500 font-medium">
                  {isHindi ? 'इस श्रेणी में कोई संबंधित वीडियो नहीं है।' : 'No related videos in this category.'}
                </p>
                {selectedCategoryFilter !== 'All' && (
                  <button
                    onClick={() => handleCategoryFilterChange('All')}
                    className="mt-2 text-xs text-blue-600 dark:text-blue-400 font-bold hover:underline cursor-pointer"
                  >
                    {isHindi ? 'सभी वीडियो देखें' : 'View all videos'}
                  </button>
                )}
              </div>
            )
          ) : (
            displayedSidebarVideos.map((v) => {
              const relWatchUrl = `#/watch/${v.videoId}`;
              const relCreatorUrl = v.creatorUsername ? `#/@${v.creatorUsername}` : `#/creator/${v.creatorId}`;
              const cachedRelCreator = v.creatorId ? userService.getCachedUserProfile(v.creatorId) : null;
              const isRelVerified = cachedRelCreator ? isUserVerified(cachedRelCreator) : false;
              return (
                <div 
                  key={v.videoId}
                  className={`flex flex-col md:flex-row md:items-start gap-0 md:gap-2.5 bg-transparent border-0 p-0 rounded-none sm:rounded-xl transition-colors group relative ${activeRelatedMenuId === v.videoId ? 'z-[60]' : 'z-0'}`}
                >
                  {/* 16:9 Thumbnail with Duration Badge (Link with draggable false on img) */}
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
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 pointer-events-none select-none" 
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-slate-800 via-slate-900 to-blue-950 flex flex-col items-center justify-center p-3 text-center">
                        <PlayIcon className="w-6 h-6 text-white/50 mb-1" />
                        <span className="text-[11px] font-semibold text-white/75 line-clamp-1 max-w-[85%]">{v.title}</span>
                      </div>
                    )}
                    {/* Duration Badge */}
                    {v.duration ? (
                      <span className="duration-badge">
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
                    <div className="min-w-0 flex-1 flex flex-col justify-between pr-0.5 md:pr-0 md:py-0.5">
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
                        className="block text-[15px] sm:text-[14px] md:text-xs font-medium sm:font-bold text-[#0f0f0f] dark:text-[#f1f1f1] leading-[1.35] sm:leading-snug line-clamp-2 mb-0.5 md:mb-0 group-hover:text-blue-600 dark:group-hover:text-blue-400 cursor-pointer"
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
                          className="text-[11px] text-slate-500 dark:text-[#94A3B8] font-medium truncate flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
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
                        <p className="text-[11px] text-slate-500 dark:text-[#94A3B8] font-medium tabular-nums">
                          {formatLocalizedViews(v.viewsCount || 0)} • {formatTime(v.createdAt)}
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
                        className="w-10 h-10 -mr-2.5 -mt-1.5 md:w-8 md:h-8 md:-mr-1.5 md:-mt-1 flex items-center justify-center text-[#0f0f0f]/80 hover:text-[#0f0f0f] dark:text-[#aaaaaa] dark:hover:text-white rounded-full hover:bg-slate-100 dark:hover:bg-white/[0.08] active:scale-95 cursor-pointer transition-colors"
                        title={isHindi ? 'वीडियो विकल्प' : 'Video options'}
                        aria-label={isHindi ? 'वीडियो विकल्प' : 'Video options'}
                        aria-haspopup="menu"
                        aria-expanded={activeRelatedMenuId === v.videoId}
                      >
                        <MoreVertical className="w-[18px] h-[18px]" />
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
                      const shareUrl = `${window.location.origin}/#/watch/${activeRelatedVideo.videoId}`;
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
                ]}
              />
            );
          })()}

          {/* Infinite Scroll Sentinel & Loader */}
          {hasMoreSidebarVideos && (
            <div ref={sidebarSentinelRef} className="py-4 flex flex-col items-center justify-center gap-2 text-slate-400">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                <span>{isHindi ? 'और वीडियो लोड हो रहे हैं...' : 'Loading more videos...'}</span>
              </div>
            </div>
          )}

          {!hasMoreSidebarVideos && displayedSidebarVideos.length >= 8 && (
            <div className="py-4 text-center text-[11px] font-semibold text-slate-400 dark:text-slate-500 flex items-center justify-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-blue-500" />
              <span>{isHindi ? 'सभी संबंधित वीडियो लोड हो चुके हैं' : 'You are all caught up'}</span>
            </div>
          )}
        </div>
      </div>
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
    </div>
  );
};
