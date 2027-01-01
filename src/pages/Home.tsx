import React, { useState, useEffect, useRef, Suspense, lazy } from 'react';
import { videoService } from '../services/videoService';
import { recommendationService, NOT_INTERESTED_EVENT } from '../services/recommendationService';
import { blockService } from '../services/blockService';
import { Video } from '../types';
import { VideoGrid } from '../components/VideoGrid';
import { useApp } from '../context/AppContext';
import { useRouter } from '../hooks/useRouter';
import { adService } from '../services/adService';
import { AdCampaign } from '../types';
import { Play, RotateCw, ArrowDown, ChevronLeft, ChevronRight, MoreVertical, Share2, ArrowDownToLine, Bookmark, Clock, Ban, Flag, WifiOff } from 'lucide-react';
import { useTranslation } from '../i18n';
import { ShortsLogo } from '../components/ShortsLogo';
import { Subscriptions } from './Subscriptions';
import { Trending } from './Trending';
const LazyCommunityPage = lazy(() => import('./Community').then((m) => ({ default: m.CommunityPage })));
import { prewarmVideoPlayback } from '../utils/videoUtils';
import { ActiveDownloadItem, downloadService } from '../services/downloadService';
import { savedVideoService } from '../services/savedVideoService';
import { playlistService } from '../services/playlistService';
import { openShareModal } from '../components/ShareModal';
import { MediaActionMenu } from '../components/MediaActionMenu';
import { SaveToPlaylistModal } from '../components/SaveToPlaylistModal';
import { ReportVideoModal } from '../components/ReportVideoModal';
import { AdSenseSlot } from '../components/ads/AdSenseSlot';
import { PUBLIC_ADS_DISABLED } from '../config/adsConfig';
import { resetBodyScrollIfIdle } from '../utils/scrollLock';

export const categoriesList = [
  'All', 'Music', 'Gaming', 'Technology', 'Education', 'News', 'Sports', 'Entertainment', 'Coding', 'Lifestyle', 'Science', 'Vlogs', 'Comedy',
  'Travel', 'Food'
];

export const categoryHindiMap: Record<string, string> = {
  'All': 'सभी',
  'Music': 'संगीत',
  'Gaming': 'गेमिंग',
  'Technology': 'तकनीक',
  'Education': 'शिक्षा',
  'News': 'समाचार',
  'Sports': 'खेल',
  'Entertainment': 'मनोरंजन',
  'Coding': 'कोडिंग',
  'Lifestyle': 'लाइफस्टाइल',
  'Science': 'विज्ञान',
  'Vlogs': 'व्लॉग्स',
  'Comedy': 'कॉमेडी',
  'Travel': 'यात्रा',
  'Food': 'खान-पान'
};


// Helper to filter videos strictly by category in 0ms (sub-millisecond)
// 'All' shows all videos. Specific category shows ONLY videos belonging to that exact category!
export const getFilteredVideosForCategory = (category: string, sourceVideos: Video[]): Video[] => {
  if (!category || category === 'All') return sourceVideos;
  const target = category.toLowerCase().trim();
  const targetHindi = categoryHindiMap[category] ? categoryHindiMap[category].toLowerCase().trim() : '';

  return sourceVideos.filter(v => {
    const vCat = (v.category || '').toLowerCase().trim();
    return vCat === target || (Boolean(targetHindi) && vCat === targetHindi);
  });
};

// Persistent in-memory Home feed state (preserves master videos, shorts, category, and scroll position like YouTube)
let persistentMasterVideos: Video[] = [];
let persistentRankedVideos: Video[] = [];
let persistentExtraMoreVideos: Video[] = [];
let persistentMoreDisplayCount = 3;
let persistentHomeShorts: Video[] | null = null;
let persistentHomeCategory = 'All';
let persistentHomeScrollY = 0;
let persistentLastVideoDoc: any = null;
let persistentHasMoreVideos = true;
let hasLoadedHomeOnce = false;
let hasFetchedShortsOnce = false;

interface HomeClipCardProps {
  short: Video;
  idx: number;
  isHindi: boolean;
  onOpen: (videoId: string) => void;
  currentUserUid?: string;
  onRequireSignIn: () => void;
  addToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  t: (key: string, fallback?: string) => string;
}

const HomeClipCard: React.FC<HomeClipCardProps> = React.memo(({
  short,
  idx,
  isHindi,
  onOpen,
  currentUserUid,
  onRequireSignIn,
  addToast,
  t
}) => {
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [playlistModalOpen, setPlaylistModalOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [downloadState, setDownloadState] = useState<ActiveDownloadItem | undefined>(() =>
    downloadService.getDownloadState(short.videoId)
  );
  const clipCardRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    return downloadService.subscribeDownloads((items) => {
      const next = items.find((d) => d.videoId === short.videoId);
      setDownloadState((prev) => {
        if (prev === next) return prev;
        if (!prev && !next) return prev;
        if (prev && next && prev.status === next.status && prev.progress === next.progress) return prev;
        return next;
      });
    });
  }, [short.videoId]);

  useEffect(() => {
    setImgLoaded(false);
    setImgFailed(false);
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      setImgLoaded(true);
    }
  }, [short.videoId, short.thumbnailUrl]);

  useEffect(() => {
    const handleCloseAllMenus = (e: Event) => {
      const customEvent = e as CustomEvent<{ videoId?: string }>;
      if (customEvent.detail?.videoId !== short.videoId) {
        setShowMenu(false);
      }
    };
    window.addEventListener('socialindia:close-card-menus', handleCloseAllMenus);
    return () => window.removeEventListener('socialindia:close-card-menus', handleCloseAllMenus);
  }, [short.videoId]);

  const savedDuration = Number(short.duration);
  const displayDuration = Number.isFinite(savedDuration) && savedDuration > 0 ? savedDuration : 0;

  const clipUrl = `/clips/${encodeURIComponent(short.videoId)}`;
  const handleClipClick = (e: React.MouseEvent) => {
    if (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    onOpen(short.videoId);
  };

  return (
    <div
      ref={clipCardRef}
      style={{
        animationDelay: `${(idx % 3) * 35}ms`,
        animationFillMode: 'both'
      }}
      className={`si-card-animate w-[42vw] min-w-[148px] max-w-[172px] shrink-0 snap-start md:w-full md:min-w-0 md:max-w-none md:shrink group relative select-none ${showMenu ? 'z-[60]' : 'z-0'}`}
    >
      <a
        href={clipUrl}
        draggable={true}
        title={short.title}
        onPointerDown={(e) => {
          if (e.pointerType === 'touch') return;
          videoService.cacheVideo(short);
          prewarmVideoPlayback(short.videoUrl, {
            isShort: true,
            fileSizeBytes: short.fileSizeBytes,
            duration: short.duration,
          });
        }}
        onClick={handleClipClick}
        className="block relative aspect-[9/16] w-full rounded-xl overflow-hidden bg-[#f2f2f2] dark:bg-[#212121] cursor-pointer transition-transform duration-150 active:scale-[0.98]"
      >
        {short.thumbnailUrl && !imgLoaded && !imgFailed && (
          <div className="absolute inset-0 bg-[#e5e5e5] dark:bg-[#272727] animate-pulse z-0" />
        )}
        {short.thumbnailUrl && !imgFailed ? (
          <img
            ref={imgRef}
            src={short.thumbnailUrl}
            alt={short.title}
            loading={idx < 3 ? 'eager' : 'lazy'}
            fetchPriority={idx < 3 ? 'high' : 'auto'}
            decoding="async"
            draggable={false}
            referrerPolicy="no-referrer"
            onLoad={() => setImgLoaded(true)}
            onError={() => {
              setImgFailed(true);
              setImgLoaded(true);
            }}
            className={`w-full h-full object-cover group-hover:scale-[1.03] transition-[transform,opacity] duration-200 pointer-events-none select-none ${
              imgLoaded ? 'opacity-100' : 'opacity-0'
            }`}
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-[#212121] via-[#181818] to-[#0f0f0f] flex flex-col items-center justify-center p-3 text-center pointer-events-none">
            <ShortsLogo className="w-8 h-8 mb-1.5" />
            <span className="text-[11px] text-white/75 font-medium line-clamp-2 max-w-[90%]">{short.title}</span>
          </div>
        )}

        {/* Subtle bottom scrim */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent group-hover:from-black/55 transition-colors pointer-events-none" />

        {/* Duration Badge */}
        {Number.isFinite(displayDuration) && displayDuration > 0 && (() => {
          const totalSecs = Math.floor(displayDuration);
          return (
            <div className="duration-badge">
              {`${Math.floor(totalSecs / 60)}:${(totalSecs % 60).toString().padStart(2, '0')}`}
            </div>
          );
        })()}

        {/* Active Offline Download Overlay */}
        {downloadState?.status === 'downloading' && (
          <div className="absolute inset-x-0 bottom-0 bg-slate-950/85 backdrop-blur-xs px-2.5 py-1.5 z-20 pointer-events-none space-y-1">
            <div className="flex items-center justify-between text-[10px] font-bold text-white">
              <span className="flex items-center gap-1">
                <ArrowDownToLine className="w-3 h-3 text-emerald-400 animate-bounce" />
                {isHindi ? 'डाउनलोड...' : 'Downloading...'}
              </span>
              <span className="text-emerald-400 tabular-nums">{downloadState.progress}%</span>
            </div>
            <div className="w-full h-1 bg-white/20 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-400 transition-all duration-200"
                style={{ width: `${Math.max(4, downloadState.progress)}%` }}
              />
            </div>
          </div>
        )}
      </a>

      {/* Short Title, Views & 3-Dots Menu (Authentic YouTube Shorts Style) */}
      <div className="mt-2.5 flex items-start gap-1">
        <a
          href={clipUrl}
          draggable={true}
          title={short.title}
          onClick={handleClipClick}
          className="flex-1 min-w-0 space-y-0.5 cursor-pointer block"
        >
          <p className="text-[14px] sm:text-[15px] font-medium sm:font-semibold text-[#0f0f0f] dark:text-[#f1f1f1] line-clamp-2 leading-[1.35]">
            {short.title}
          </p>
          <p className="text-[12px] sm:text-[13px] text-[#606060] dark:text-[#aaaaaa] font-normal tabular-nums truncate">
            {(() => {
              const count = Number(short.viewsCount);
              const safeCount = Number.isFinite(count) && count > 0 ? count : 0;
              let formatted: string;
              if (safeCount >= 1_000_000) {
                formatted = `${(safeCount / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
              } else if (safeCount >= 1_000) {
                formatted = `${(safeCount / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
              } else {
                formatted = `${Math.round(safeCount)}`;
              }
              return isHindi ? `${formatted} व्यूज़` : `${formatted} views`;
            })()}
          </p>
        </a>

        {/* 3-Dots Menu Button (⋮) */}
        <div className="relative shrink-0">
          <button
            ref={menuButtonRef}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              const nextOpen = !showMenu;
              if (nextOpen) {
                window.dispatchEvent(new CustomEvent('socialindia:close-card-menus', {
                  detail: { videoId: short.videoId }
                }));
              }
              setShowMenu(nextOpen);
            }}
            className="w-8 h-8 -mr-2 -mt-0.5 flex items-center justify-center text-[#0f0f0f] dark:text-[#f1f1f1] sm:opacity-80 sm:group-hover:opacity-100 rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.1] active:scale-95 cursor-pointer transition-all"
            title={isHindi ? 'क्लिप विकल्प' : 'Clip options'}
            aria-label={isHindi ? 'क्लिप विकल्प' : 'Clip options'}
            aria-haspopup="menu"
            aria-expanded={showMenu}
          >
            <MoreVertical className="w-[18px] h-[18px]" />
          </button>

          <MediaActionMenu
            isOpen={showMenu}
            onClose={() => setShowMenu(false)}
            anchorRef={menuButtonRef}
            ariaLabel={isHindi ? 'क्लिप विकल्प' : 'Clip options'}
            cancelLabel={isHindi ? 'रद्द करें' : 'Cancel'}
            media={{
              title: short.title,
              subtitle: short.creatorDisplayName || short.creatorUsername,
              thumbnailUrl: short.thumbnailUrl,
              isShort: true,
            }}
            items={[
              {
                id: 'share',
                label: t('action_share', 'Share'),
                icon: <Share2 className="w-4 h-4" />,
                onClick: () => {
                  const shareUrl = `${window.location.origin}/clips/${encodeURIComponent(short.videoId)}`;
                  openShareModal({
                    url: shareUrl,
                    title: short.title,
                    description: short.description,
                    thumbnailUrl: short.thumbnailUrl,
                    mediaType: 'clip',
                    videoId: short.videoId,
                    videoUrl: short.videoUrl,
                    isShort: true,
                    isPaid: short.isPaid,
                    creatorId: short.creatorId,
                    creatorUsername: short.creatorUsername,
                    creatorDisplayName: short.creatorDisplayName,
                  });
                  setShowMenu(false);
                },
              },
              {
                id: 'download',
                label: downloadState?.status === 'downloading'
                  ? (isHindi ? 'डाउनलोड हो रहा है' : 'Downloading')
                  : t('action_download', 'Download'),
                sublabel: downloadState?.status === 'downloading' ? `${downloadState.progress}%` : undefined,
                icon: <ArrowDownToLine className={`w-4 h-4 ${downloadState?.status === 'downloading' ? 'animate-bounce' : ''}`} />,
                disabled: downloadState?.status === 'downloading',
                onClick: async () => {
                  setShowMenu(false);
                  try {
                    await downloadService.downloadVideo(short);
                    addToast(isHindi ? 'क्लिप डाउनलोड्स में सहेजी गई!' : 'Clip saved to Downloads!', 'success');
                  } catch {
                    addToast(isHindi ? 'क्लिप डाउनलोड नहीं हो सकी।' : 'Could not download this clip.', 'error');
                  }
                },
              },
              {
                id: 'playlist',
                label: isHindi ? 'प्लेलिस्ट में सहेजें' : 'Save to Playlist',
                icon: <Bookmark className="w-4 h-4" />,
                onClick: () => {
                  setShowMenu(false);
                  if (!currentUserUid) {
                    addToast(isHindi ? 'वीडियो सहेजने के लिए कृपया साइन इन करें' : 'Please sign in to save videos', 'info');
                    onRequireSignIn();
                    return;
                  }
                  setPlaylistModalOpen(true);
                },
              },
              {
                id: 'watch-later',
                label: isHindi ? 'बाद में देखें (Watch Later)' : 'Save to Watch Later',
                icon: <Clock className="w-4 h-4" />,
                onClick: () => {
                  setShowMenu(false);
                  if (!currentUserUid) {
                    addToast(isHindi ? 'वीडियो सहेजने के लिए कृपया साइन इन करें' : 'Please sign in to save videos', 'info');
                    onRequireSignIn();
                    return;
                  }
                  savedVideoService.saveVideo(currentUserUid, short);
                  playlistService.syncVideoInSavedPlaylist(currentUserUid, short, true).catch(console.warn);
                  addToast(isHindi ? 'बाद में देखने के लिए सहेजा गया!' : 'Saved to Watch Later!', 'success');
                },
              },
              {
                id: 'not-interested',
                label: isHindi ? 'रुचि नहीं है' : 'Not interested',
                icon: <Ban className="w-4 h-4" />,
                dividerBefore: true,
                onClick: () => {
                  recommendationService.markNotInterested(short, currentUserUid);
                  addToast(
                    isHindi
                      ? 'यह क्लिप 1 महीने के लिए होम और सुझाव फ़ीड से हटा दी गई है।'
                      : 'Removed from Home & recommendations for 30 days.',
                    'info'
                  );
                  setShowMenu(false);
                },
              },
              {
                id: 'report',
                label: isHindi ? 'क्लिप रिपोर्ट करें' : 'Report Clip',
                icon: <Flag className="w-4 h-4" />,
                tone: 'danger',
                onClick: () => {
                  setShowMenu(false);
                  if (!currentUserUid) {
                    addToast(isHindi ? 'रिपोर्ट करने के लिए कृपया साइन इन करें' : 'Please sign in to report content', 'info');
                    onRequireSignIn();
                    return;
                  }
                  setReportModalOpen(true);
                },
              },
            ]}
          />
        </div>
      </div>
      {playlistModalOpen && (
        <SaveToPlaylistModal
          video={short}
          isOpen={playlistModalOpen}
          onClose={() => setPlaylistModalOpen(false)}
        />
      )}
      {reportModalOpen && (
        <ReportVideoModal
          video={short}
          isOpen={reportModalOpen}
          onClose={() => setReportModalOpen(false)}
          isClip={true}
        />
      )}
    </div>
  );
});

export const Home: React.FC = () => {
  const { currentUser, currentUserProfile, addToast } = useApp();
  const { route, navigate } = useRouter();
  const { t, isHindi } = useTranslation();
  const openHomeShort = React.useCallback((id: string) => navigate('shorts', id), [navigate]);
  const openSignInFromCard = React.useCallback(() => navigate('signin'), [navigate]);
  const [selectedCategory, setSelectedCategory] = useState(route.searchParams?.category || persistentHomeCategory || 'All');
  const [mobileFeedTab, setMobileFeedTab] = useState<'all' | 'explore' | 'following' | 'trending'>('all');
  const mobileFilterScrollRef = useRef<HTMLDivElement>(null);
  const [trendingRefreshSignal, setTrendingRefreshSignal] = useState(0);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  // Master in-memory video repository for instant 0ms filtering
  const initialAllCached = videoService.getCachedVideos({ isShort: false });
  const initialCachedShorts = videoService.getCachedVideos({ isShort: true });

  const masterVideosRef = useRef<Video[]>(
    persistentMasterVideos.length > 0 
      ? persistentMasterVideos 
      : (initialAllCached.length > 0 ? initialAllCached : [])
  );
  if (persistentMasterVideos.length === 0 && initialAllCached.length > 0) {
    persistentMasterVideos = initialAllCached;
  }

  const [videos, setVideos] = useState<Video[]>(() => {
    const source = masterVideosRef.current.length > 0
      ? masterVideosRef.current
      : persistentRankedVideos.length > 0
        ? persistentRankedVideos
        : initialAllCached;
    if (source.length > 0) {
      const filtered = getFilteredVideosForCategory(selectedCategory, source);
      const ranked = recommendationService.rankAndFilterVideos(filtered, {
        userUid: currentUser?.uid,
        rotateTop: true
      });
      persistentRankedVideos = ranked;
      return ranked;
    }
    return [];
  });

  const [shorts, setShorts] = useState<Video[]>(() => {
    if (persistentHomeShorts && persistentHomeShorts.length > 0) {
      const candidates = new Map<string, Video>();
      [...persistentHomeShorts, ...initialCachedShorts].forEach(short => {
        if (short.videoId) candidates.set(short.videoId, short);
      });
      const ranked = recommendationService.getShortsRecommendations({
        allShorts: [...candidates.values()],
        userUid: currentUser?.uid,
        limit: 5
      });
      persistentHomeShorts = ranked;
      return ranked;
    }
    if (initialCachedShorts.length > 0) {
      const rankedInitialShorts = recommendationService.getShortsRecommendations({
        allShorts: initialCachedShorts,
        userUid: currentUser?.uid,
        limit: 5
      });
      persistentHomeShorts = rankedInitialShorts;
      return rankedInitialShorts;
    }
    return [];
  });

  const [loading, setLoading] = useState(() =>
    typeof navigator !== 'undefined' && !navigator.onLine
      ? false
      : !(masterVideosRef.current.length > 0 || initialAllCached.length > 0 || persistentRankedVideos.length > 0)
  );
  const [loadingShorts, setLoadingShorts] = useState(() => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
    if (persistentHomeShorts && persistentHomeShorts.length > 0) return false;
    if (initialCachedShorts.length > 0) return false;
    return true;
  });
  const [extraMoreVideos, setExtraMoreVideos] = useState<Video[]>(() => {
    const blocked = recommendationService.getNotInterestedIds(currentUser?.uid);
    return persistentExtraMoreVideos.filter(v => !blocked.has(v.videoId));
  });
  const [moreDisplayCount, setMoreDisplayCount] = useState<number>(() => persistentMoreDisplayCount);
  const [hasMorePlatformVideos, setHasMorePlatformVideos] = useState<boolean>(() => persistentHasMoreVideos);
  const [isLoadingMoreVideos, setIsLoadingMoreVideos] = useState<boolean>(false);
  const [notInterestedVersion, setNotInterestedVersion] = useState<number>(0);
  const [blockedUsersVersion, setBlockedUsersVersion] = useState<number>(0);

  useEffect(() => {
    return blockService.subscribeBlockedUsers(() => setBlockedUsersVersion((v) => v + 1));
  }, []);
  const moreSentinelRef = useRef<HTMLDivElement>(null);
  const lastMoreRevealScrollYRef = useRef(-1);
  const lastVideoDocRef = useRef<any>(persistentLastVideoDoc);
  const categoryLastVideoDocRef = useRef<any>(null);
  const isFetchingMoreRef = useRef<boolean>(false);
  const didInitCategoryEffectRef = useRef<boolean>(false);
  const hasMoreSelectedCategoryRef = useRef<boolean>(true);

  const [activeAds, setActiveAds] = useState<AdCampaign[]>([]);
  const [adDismissed, setAdDismissed] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      if (masterVideosRef.current.length === 0 || shorts.length === 0) {
        void fetchHomeVideos(true);
        void fetchHomeShorts(true);
      }
      if (!PUBLIC_ADS_DISABLED && activeAds.length === 0) {
        adService.getActiveAds(5).then(setActiveAds).catch(() => {});
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
      setLoading(false);
      setLoadingShorts(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [shorts.length, activeAds.length]);

  // Mobile Pull-to-Refresh Gesture Refs/States (DOM-driven to avoid 60Hz full-feed React re-renders)
  const [isPulling, setIsPulling] = useState(false);
  const touchStartY = useRef(0);
  const touchStartX = useRef(0);
  const pullEligibleRef = useRef(false);
  const pullDistanceRef = useRef(0);
  const pullIndicatorRef = useRef<HTMLDivElement>(null);
  const pullArrowRef = useRef<HTMLDivElement>(null);
  const pullRafRef = useRef<number | null>(null);

  // Category Filter Chips Horizontal Scroll State (Desktop & Mobile)
  const filterScrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [canScrollMobileLeft, setCanScrollMobileLeft] = useState(false);
  const [canScrollMobileRight, setCanScrollMobileRight] = useState(true);

  const checkFilterScroll = () => {
    if (filterScrollRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = filterScrollRef.current;
      setCanScrollLeft(scrollLeft > 6);
      setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 6);
    }
  };

  const checkMobileFilterScroll = () => {
    if (mobileFilterScrollRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = mobileFilterScrollRef.current;
      setCanScrollMobileLeft(scrollLeft > 4);
      setCanScrollMobileRight(scrollLeft + clientWidth < scrollWidth - 4);
    }
  };

  const scrollFilter = (direction: 'left' | 'right') => {
    if (filterScrollRef.current) {
      const scrollAmount = direction === 'left' ? -260 : 260;
      filterScrollRef.current.scrollBy({ left: scrollAmount, behavior: 'smooth' });
      setTimeout(checkFilterScroll, 220);
    }
  };

  const scrollMobileFilter = (direction: 'left' | 'right') => {
    if (mobileFilterScrollRef.current) {
      const scrollAmount = direction === 'left' ? -200 : 200;
      mobileFilterScrollRef.current.scrollBy({ left: scrollAmount, behavior: 'smooth' });
      setTimeout(checkMobileFilterScroll, 220);
    }
  };

  useEffect(() => {
    checkFilterScroll();
    checkMobileFilterScroll();
    const raf = requestAnimationFrame(checkMobileFilterScroll);
    const handleResize = () => {
      setIsMobileViewport(window.innerWidth < 768);
      checkFilterScroll();
      checkMobileFilterScroll();
    };
    window.addEventListener('resize', handleResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  // Keep the active mobile filter chip scrolled comfortably into view
  useEffect(() => {
    if (!isMobileViewport) return;
    const container = mobileFilterScrollRef.current;
    if (!container) return;
    const activeKey = mobileFeedTab === 'all' ? `cat:${selectedCategory}` : `tab:${mobileFeedTab}`;
    const escapedKey =
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(activeKey)
        : activeKey.replace(/"/g, '\\"');
    const target = container.querySelector<HTMLElement>(`[data-filter-key="${escapedKey}"]`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
      setTimeout(checkMobileFilterScroll, 260);
    }
  }, [isMobileViewport, mobileFeedTab, selectedCategory]);

  // Sync category with URL query param if present
  useEffect(() => {
    if (route.searchParams?.category) {
      setSelectedCategory(route.searchParams.category);
    }
  }, [route.searchParams?.category]);

  // Ensure body scroll is unlocked when entering Home & restore scroll position like YouTube
  useEffect(() => {
    resetBodyScrollIfIdle();
    const handleResetGesture = () => {
      resetPullGesture();
      resetBodyScrollIfIdle();
    };
    window.addEventListener('blur', handleResetGesture);
    document.addEventListener('visibilitychange', handleResetGesture);
    let raf: number | null = null;
    if (persistentHomeScrollY > 0) {
      raf = requestAnimationFrame(() => {
        window.scrollTo({ top: persistentHomeScrollY, behavior: 'instant' });
      });
    }
    return () => {
      window.removeEventListener('blur', handleResetGesture);
      document.removeEventListener('visibilitychange', handleResetGesture);
      if (raf !== null) cancelAnimationFrame(raf);
    };
  }, []);

  // Track scroll position
  useEffect(() => {
    const handleScroll = () => {
      persistentHomeScrollY = window.scrollY;
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      persistentHomeScrollY = window.scrollY;
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  useEffect(() => {
    if (PUBLIC_ADS_DISABLED || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    adService.getActiveAds(5).then(setActiveAds).catch(console.warn);
  }, []);

  const handleCategorySelect = (cat: string) => {
    if (selectedCategory === cat) return;
    setSelectedCategory(cat);
    persistentHomeCategory = cat;
    lastMoreRevealScrollYRef.current = -1;
    categoryLastVideoDocRef.current = null;
    hasMoreSelectedCategoryRef.current = true;
    setExtraMoreVideos([]);
    setMoreDisplayCount(3);

    // Scroll to top of main container or window
    const mainEl = document.querySelector('main');
    if (mainEl) {
      mainEl.scrollTo({ top: 0, behavior: 'instant' });
    }
    window.scrollTo({ top: 0, behavior: 'instant' });

    // 100% INSTANT 0ms filter from masterVideos in memory
    const instantFiltered = getFilteredVideosForCategory(cat, masterVideosRef.current);
    const ranked = recommendationService.rankAndFilterVideos(instantFiltered, {
      userUid: currentUser?.uid,
      rotateTop: true
    });
    persistentRankedVideos = ranked;
    setVideos(ranked);
    setLoading(
      cat !== 'All' &&
      instantFiltered.length === 0 &&
      (typeof navigator === 'undefined' || navigator.onLine)
    );
  };

  const selectedCategoryRef = useRef(selectedCategory);
  selectedCategoryRef.current = selectedCategory;

  const fetchHomeVideos = async (forceFresh = false) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setLoading(false);
      return;
    }

    const hadCachedBeforeFetch = masterVideosRef.current.length > 0;

    // If videos are already loaded in memory from network in this session and user is not pulling to refresh, do not re-fetch!
    if (hadCachedBeforeFetch && !forceFresh && hasLoadedHomeOnce) {
      setLoading(false);
      return;
    }

    if (!hadCachedBeforeFetch || forceFresh) {
      setLoading(true);
    }

    try {
      const page = await videoService.getVideosPage({ isShort: false, limit: 3 });

      const fetchedVideos = page.videos;
      lastVideoDocRef.current = page.lastDoc;
      persistentLastVideoDoc = page.lastDoc;
      persistentHasMoreVideos = page.hasMore;
      setHasMorePlatformVideos(page.hasMore);

      if (fetchedVideos && fetchedVideos.length > 0) {
        const currentIds = new Set(masterVideosRef.current.map(video => video.videoId));
        const newVideos = fetchedVideos.filter(video => !currentIds.has(video.videoId));
        const mergedById = new Map(
          masterVideosRef.current.map(video => [video.videoId, video])
        );
        fetchedVideos.forEach(video => mergedById.set(video.videoId, video));
        const updatedMaster = [...mergedById.values()];
        masterVideosRef.current = updatedMaster;
        persistentMasterVideos = updatedMaster;

        if (forceFresh || !hadCachedBeforeFetch) {
          persistentExtraMoreVideos = [];
          persistentMoreDisplayCount = 3;
          setExtraMoreVideos([]);
          setMoreDisplayCount(3);
        }

        if (forceFresh || !hadCachedBeforeFetch) {
          const filtered = getFilteredVideosForCategory(
            selectedCategoryRef.current,
            updatedMaster
          );
          const ranked = recommendationService.rankAndFilterVideos(filtered, {
            userUid: currentUser?.uid,
            rotateTop: true
          });
          persistentRankedVideos = ranked;
          setVideos(ranked);
        } else if (newVideos.length > 0 && selectedCategoryRef.current === 'All') {
          const blocked = recommendationService.getNotInterestedIds(currentUser?.uid);
          setExtraMoreVideos(previous => {
            const ids = new Set(previous.map(video => video.videoId));
            const additions = newVideos.filter(video => !ids.has(video.videoId) && !blocked.has(video.videoId));
            return additions.length > 0 ? [...previous, ...additions] : previous;
          });
        }
        hasLoadedHomeOnce = true;
      }

      // Prefetch a few small pages while the initial row stays visible.
      if (page.hasMore && page.lastDoc) {
        isFetchingMoreRef.current = true;
        setIsLoadingMoreVideos(true);

        void (async () => {
          let cursor = page.lastDoc;
          let hasMore = page.hasMore;
          let batchesLoaded = 0;

          try {
            while (hasMore && cursor && batchesLoaded < 2) {
              const nextPage = await videoService.getVideosPage({
                isShort: false,
                limit: 6,
                afterDoc: cursor
              });
              cursor = nextPage.lastDoc;
              hasMore = nextPage.hasMore;
              batchesLoaded += 1;

              const existingIds = new Set(masterVideosRef.current.map(video => video.videoId));
              const newBatch = nextPage.videos.filter(video => !existingIds.has(video.videoId));
              if (newBatch.length > 0) {
                const updatedMaster = [...masterVideosRef.current, ...newBatch];
                masterVideosRef.current = updatedMaster;
                persistentMasterVideos = updatedMaster;

                if (selectedCategoryRef.current === 'All') {
                  const rankedBatch = recommendationService.rankAndFilterVideos(newBatch, {
                    userUid: currentUser?.uid
                  });
                  setExtraMoreVideos(previous => {
                    const ids = new Set(previous.map(video => video.videoId));
                    const additions = rankedBatch.filter(video => !ids.has(video.videoId));
                    return additions.length > 0 ? [...previous, ...additions] : previous;
                  });
                }
              }
            }

            lastVideoDocRef.current = cursor;
            persistentLastVideoDoc = cursor;
            persistentHasMoreVideos = hasMore;
            setHasMorePlatformVideos(hasMore);
          } catch (err) {
            console.warn('Background video loading failed:', err);
            lastVideoDocRef.current = cursor;
            persistentLastVideoDoc = cursor;
            persistentHasMoreVideos = hasMore;
            setHasMorePlatformVideos(hasMore);
          } finally {
            isFetchingMoreRef.current = false;
            setIsLoadingMoreVideos(false);
          }
        })();
      }
    } catch (err) {
      console.error(err);
      if (masterVideosRef.current.length === 0 && (typeof navigator === 'undefined' || navigator.onLine)) {
        addToast('Failed to load videos.', 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  const fetchMorePlatformVideos = async () => {
    if (isFetchingMoreRef.current || !hasMorePlatformVideos) return;
    isFetchingMoreRef.current = true;
    setIsLoadingMoreVideos(true);

    try {
      let cursor = lastVideoDocRef.current;
      let hasMore: boolean = hasMorePlatformVideos;
      const accumulatedNew: Video[] = [];
      let attempts = 0;

      // Advance cursor until we find unseen platform videos or reach end of collection
      while (hasMore && attempts < 3) {
        attempts += 1;
        const page = await videoService.getVideosPage({
          isShort: false,
          limit: 6,
          afterDoc: cursor
        });

        cursor = page.lastDoc;
        hasMore = page.hasMore;
        lastVideoDocRef.current = cursor;
        persistentLastVideoDoc = cursor;
        persistentHasMoreVideos = hasMore;
        setHasMorePlatformVideos(hasMore);

        if (page.videos.length > 0) {
          const existingMasterIds = new Set([
            ...masterVideosRef.current.map(v => v.videoId),
            ...accumulatedNew.map(v => v.videoId)
          ]);
          const newUnique = page.videos.filter(v => !existingMasterIds.has(v.videoId));
          if (newUnique.length > 0) {
            accumulatedNew.push(...newUnique);
            break;
          }
        }
      }

      if (accumulatedNew.length > 0) {
        const updatedMaster = [...masterVideosRef.current, ...accumulatedNew];
        masterVideosRef.current = updatedMaster;
        persistentMasterVideos = updatedMaster;

        const rankedBatch = recommendationService.getHomeMoreVideosRecommendations({
          allVideos: accumulatedNew,
          firstRowIds: [],
          userUid: currentUser?.uid
        });

        setExtraMoreVideos(prev => {
          const prevIds = new Set(prev.map(v => v.videoId));
          const cleanAppend = rankedBatch.filter(v => !prevIds.has(v.videoId));
          return cleanAppend.length > 0 ? [...prev, ...cleanAppend] : prev;
        });
        setMoreDisplayCount(prev => prev + 3);
      }
    } catch (err) {
      console.warn('Could not load additional platform videos:', err);
    } finally {
      isFetchingMoreRef.current = false;
      setIsLoadingMoreVideos(false);
    }
  };

  const fetchMoreSelectedCategoryVideos = async () => {
    if (isFetchingMoreRef.current || selectedCategory === 'All' || !hasMoreSelectedCategoryRef.current) return;
    isFetchingMoreRef.current = true;
    setIsLoadingMoreVideos(true);

    try {
      const page = await videoService.getVideosPage({
        category: selectedCategory,
        isShort: false,
        limit: 24,
        afterDoc: categoryLastVideoDocRef.current
      });

      if (!page.videos.length) {
        hasMoreSelectedCategoryRef.current = false;
        return;
      }

      const existingIds = new Set(masterVideosRef.current.map(v => v.videoId));
      const newUnique = page.videos.filter(v => !existingIds.has(v.videoId));

      if (newUnique.length > 0) {
        const updatedMaster = [...masterVideosRef.current, ...newUnique];
        masterVideosRef.current = updatedMaster;
        persistentMasterVideos = updatedMaster;

        const rankedBatch = recommendationService.rankAndFilterVideos(
          getFilteredVideosForCategory(selectedCategory, newUnique),
          {
            userUid: currentUser?.uid
          }
        );

        setVideos(prev => {
          const currentIds = new Set(prev.map(v => v.videoId));
          const additions = rankedBatch.filter(v => !currentIds.has(v.videoId));
          const merged = additions.length > 0 ? [...prev, ...additions] : prev;
          persistentRankedVideos = merged;
          return merged;
        });
      }

      categoryLastVideoDocRef.current = page.lastDoc;
      hasMoreSelectedCategoryRef.current = page.hasMore;
    } catch (err) {
      console.warn('Could not load more category videos:', err);
    } finally {
      isFetchingMoreRef.current = false;
      setIsLoadingMoreVideos(false);
    }
  };

  const fetchHomeShorts = async (forceFresh = false) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setLoadingShorts(false);
      return;
    }

    const hadCachedShorts = Boolean(persistentHomeShorts && persistentHomeShorts.length > 0);
    if (
      hadCachedShorts &&
      !forceFresh &&
      hasFetchedShortsOnce &&
      initialCachedShorts.length >= 10
    ) {
      setLoadingShorts(false);
      return;
    }

    if (!hadCachedShorts || forceFresh) {
      setLoadingShorts(true);
    }

    try {
      // Fetch enough clips to fill the shelf while keeping the request lightweight.
      const shortsPage = await videoService.getVideosPage({ isShort: true, limit: 10 });
      const fetchedShorts = shortsPage.videos;
      hasFetchedShortsOnce = true;
      if (fetchedShorts && fetchedShorts.length > 0) {
        const candidates = new Map<string, Video>();
        [...initialCachedShorts, ...fetchedShorts].forEach(short => {
          if (short.videoId) candidates.set(short.videoId, short);
        });
        if (forceFresh || shorts.length === 0) {
          const rankedShorts = recommendationService.getShortsRecommendations({
            allShorts: [...candidates.values()],
            userUid: currentUser?.uid,
            limit: 5
          });
          setShorts(rankedShorts);
          persistentHomeShorts = rankedShorts;
        } else if (shorts.length < 5) {
          const existingIds = shorts.map(short => short.videoId);
          const additions = recommendationService.getShortsRecommendations({
            allShorts: [...candidates.values()],
            excludeIds: existingIds,
            userUid: currentUser?.uid,
            limit: 5 - shorts.length
          });
          const merged = [...shorts, ...additions].slice(0, 5);
          setShorts(merged);
          persistentHomeShorts = merged;
        }
      }
    } catch (err) {
      console.error(err);
      setShorts(prev => {
        if (prev.length > 0) return prev;
        if (persistentHomeShorts && persistentHomeShorts.length > 0) return persistentHomeShorts;
        return [];
      });
    } finally {
      setLoadingShorts(false);
    }
  };

  // YouTube-style feed refresh handler
  const handleRefreshFeed = async (_showToast = false) => {
    if (isRefreshing) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      pullDistanceRef.current = 0;
      setIsPulling(false);
      addToast(isHindi ? 'आप ऑफ़लाइन हैं। अपना कनेक्शन जांचें।' : "You're offline. Check your connection.", 'info');
      return;
    }
    setIsRefreshing(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    persistentHomeScrollY = 0;
    lastMoreRevealScrollYRef.current = -1;
    lastVideoDocRef.current = null;
    persistentLastVideoDoc = null;
    persistentHasMoreVideos = true;
    setHasMorePlatformVideos(true);
    try {
      if (isMobileViewport && mobileFeedTab === 'trending') {
        setTrendingRefreshSignal(prev => prev + 1);
      } else {
        await fetchHomeVideos(true);
        await fetchHomeShorts(true);
      }
    } finally {
      setIsRefreshing(false);
      pullDistanceRef.current = 0;
      setIsPulling(false);
    }
  };

  // Listen for Home/Logo click while already on Home to trigger refresh
  useEffect(() => {
    const onHomeRefreshEvent = () => {
      handleRefreshFeed(false);
    };
    window.addEventListener('socialindia:refresh-home', onHomeRefreshEvent);
    return () => window.removeEventListener('socialindia:refresh-home', onHomeRefreshEvent);
  }, [selectedCategory, isMobileViewport, mobileFeedTab]);

  // Sync 30-day Not Interested preferences from cloud when signed in & react immediately on click
  useEffect(() => {
    if (currentUser?.uid) {
      void recommendationService.syncNotInterestedFromCloud(currentUser.uid);
    }
  }, [currentUser?.uid]);

  useEffect(() => {
    const onNotInterestedUpdated = () => {
      const blocked = recommendationService.getNotInterestedIds(currentUser?.uid);
      if (blocked.size === 0) return;

      masterVideosRef.current = masterVideosRef.current.filter(v => !blocked.has(v.videoId));
      persistentMasterVideos = persistentMasterVideos.filter(v => !blocked.has(v.videoId));
      persistentRankedVideos = persistentRankedVideos.filter(v => !blocked.has(v.videoId));
      persistentExtraMoreVideos = persistentExtraMoreVideos.filter(v => !blocked.has(v.videoId));
      if (persistentHomeShorts) {
        persistentHomeShorts = persistentHomeShorts.filter(v => !blocked.has(v.videoId));
      }

      setVideos(prev => {
        const next = prev.filter(v => !blocked.has(v.videoId));
        return next.length !== prev.length ? next : prev;
      });
      setExtraMoreVideos(prev => {
        const next = prev.filter(v => !blocked.has(v.videoId));
        return next.length !== prev.length ? next : prev;
      });
      let needsMoreShorts = false;
      setShorts(prev => {
        const kept = prev.filter(v => !blocked.has(v.videoId));
        if (kept.length === prev.length) return prev;
        let next = kept;
        if (kept.length < 5) {
          const cachedShorts = videoService.getCachedVideos({ isShort: true });
          const additions = recommendationService.getShortsRecommendations({
            allShorts: cachedShorts,
            excludeIds: kept.map(s => s.videoId),
            userUid: currentUser?.uid,
            limit: 5 - kept.length
          });
          next = [...kept, ...additions].slice(0, 5);
        }
        persistentHomeShorts = next;
        if (next.length < 5) needsMoreShorts = true;
        return next;
      });
      setNotInterestedVersion(v => v + 1);

      if (needsMoreShorts) {
        void fetchHomeShorts(true);
      }

      if (selectedCategoryRef.current === 'All') {
        if (hasMorePlatformVideos && !isFetchingMoreRef.current) {
          void fetchMorePlatformVideos();
        }
      } else if (hasMoreSelectedCategoryRef.current && !isFetchingMoreRef.current) {
        void fetchMoreSelectedCategoryVideos();
      }
    };

    window.addEventListener(NOT_INTERESTED_EVENT, onNotInterestedUpdated);
    return () => window.removeEventListener(NOT_INTERESTED_EVENT, onNotInterestedUpdated);
  }, [currentUser?.uid, hasMorePlatformVideos]);

  // Persist paginated More Videos state across Home remounts
  useEffect(() => {
    persistentExtraMoreVideos = extraMoreVideos;
  }, [extraMoreVideos]);

  useEffect(() => {
    persistentMoreDisplayCount = moreDisplayCount;
  }, [moreDisplayCount]);

  // Show cached category videos immediately and fetch that category directly.
  useEffect(() => {
    persistentHomeCategory = selectedCategory;

    let cancelled = false;

    const cachedCategoryVideos = getFilteredVideosForCategory(
      selectedCategory,
      masterVideosRef.current
    );

    if (selectedCategory !== 'All') {
      if (cachedCategoryVideos.length > 0) {
        const ranked = recommendationService.rankAndFilterVideos(cachedCategoryVideos, {
          userUid: currentUser?.uid,
          rotateTop: true
        });
        persistentRankedVideos = ranked;
        setVideos(ranked);
        setLoading(false);
      } else {
        setVideos([]);
        setLoading(typeof navigator === 'undefined' || navigator.onLine);
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsLoadingMoreVideos(false);
        return () => {
          cancelled = true;
        };
      }

      const loadSelectedCategory = async () => {
        categoryLastVideoDocRef.current = null;
        hasMoreSelectedCategoryRef.current = true;
        if (cachedCategoryVideos.length > 0) {
          setIsLoadingMoreVideos(true);
        }

        try {
          const page = await videoService.getVideosPage({
            category: selectedCategory,
            isShort: false,
            limit: 24
          });

          if (cancelled) return;

          const existingIds = new Set(masterVideosRef.current.map(v => v.videoId));
          const additions = page.videos.filter(v => !existingIds.has(v.videoId));
          const updatedMaster = [...masterVideosRef.current, ...additions];

          if (additions.length > 0) {
            masterVideosRef.current = updatedMaster;
            persistentMasterVideos = updatedMaster;
          }

          categoryLastVideoDocRef.current = page.lastDoc;
          hasMoreSelectedCategoryRef.current = page.hasMore;

          if (additions.length > 0) {
            const rankedBatch = recommendationService.rankAndFilterVideos(
              getFilteredVideosForCategory(selectedCategory, additions),
              { userUid: currentUser?.uid }
            );

            setVideos(prev => {
              const currentIds = new Set(prev.map(v => v.videoId));
              const newVideos = rankedBatch.filter(v => !currentIds.has(v.videoId));
              const merged = newVideos.length > 0 ? [...prev, ...newVideos] : prev;
              persistentRankedVideos = merged;
              return merged;
            });
          }
        } catch (err) {
          console.error('Category video loading failed:', err);
          if (!cancelled && (typeof navigator === 'undefined' || navigator.onLine)) {
            addToast(
              isHindi ? 'इस श्रेणी के वीडियो लोड नहीं हो सके।' : 'Could not load videos for this category.',
              'error'
            );
          }
        } finally {
          if (!cancelled) {
            setLoading(false);
            setIsLoadingMoreVideos(false);
          }
        }
      };

      void loadSelectedCategory();

      return () => {
        cancelled = true;
      };
    }

    if (didInitCategoryEffectRef.current) {
      const ranked = recommendationService.rankAndFilterVideos(cachedCategoryVideos, {
        userUid: currentUser?.uid,
        rotateTop: true
      });
      persistentRankedVideos = ranked;
      setVideos(ranked);
      setLoading(false);
    }

    didInitCategoryEffectRef.current = true;

    const loadHomeFeedInOrder = async () => {
      const shouldFetchVideos = !hasLoadedHomeOnce || masterVideosRef.current.length === 0;
      const shouldFetchShorts = !hasFetchedShortsOnce || initialCachedShorts.length < 10;
      const videosPromise = shouldFetchVideos ? fetchHomeVideos() : Promise.resolve();
      const shortsPromise = shouldFetchShorts ? fetchHomeShorts() : Promise.resolve();
      await Promise.all([videosPromise, shortsPromise]);
    };

    void loadHomeFeedInOrder();

    return () => {
      cancelled = true;
    };
  }, [selectedCategory]);

  // Failsafe: dismiss skeleton quickly if videos or cached data already exist
  useEffect(() => {
    if (!loading) return;
    const hasVideosForSelection = selectedCategory === 'All'
      ? masterVideosRef.current.length > 0 || videos.length > 0
      : videos.length > 0;
    if (hasVideosForSelection) {
      setLoading(false);
      return;
    }
    const timer = setTimeout(() => {
      setLoading(false);
    }, 8000);
    return () => clearTimeout(timer);
  }, [loading, selectedCategory, videos.length]);

  // Only dismiss shorts skeleton automatically if shorts have populated (never hide section mid-fetch!)
  useEffect(() => {
    if (loadingShorts && shorts.length > 0) {
      setLoadingShorts(false);
    }
  }, [loadingShorts, shorts.length]);

  // Touch handlers for Mobile Pull-to-Refresh (zero React re-renders during drag)
  const applyPullTransform = () => {
    if (pullRafRef.current !== null) return;
    pullRafRef.current = requestAnimationFrame(() => {
      pullRafRef.current = null;
      const d = pullDistanceRef.current;
      if (pullIndicatorRef.current) {
        pullIndicatorRef.current.style.transform = `translate3d(-50%, ${d}px, 0)`;
        pullIndicatorRef.current.style.opacity = d > 6 || isRefreshing ? '1' : '0';
      }
      if (pullArrowRef.current) {
        pullArrowRef.current.style.transform = `rotate(${Math.min(d * 4, 180)}deg)`;
      }
    });
  };

  const resetPullGesture = () => {
    touchStartY.current = 0;
    touchStartX.current = 0;
    pullEligibleRef.current = false;
    pullDistanceRef.current = 0;
    setIsPulling(false);
    if (pullIndicatorRef.current) {
      pullIndicatorRef.current.style.transform = 'translate3d(-50%, 0px, 0)';
      pullIndicatorRef.current.style.opacity = '0';
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (isRefreshing || e.touches.length !== 1) {
      resetPullGesture();
      return;
    }

    const targetEl = e.target instanceof Element ? e.target : null;
    if (
      targetEl &&
      targetEl.closest(
        '[role="dialog"], [aria-modal="true"], [data-no-pull-refresh], .overflow-x-auto, input, textarea, select'
      )
    ) {
      pullEligibleRef.current = false;
      touchStartY.current = 0;
      return;
    }

    const docScrollTop = document.documentElement ? document.documentElement.scrollTop : 0;
    const topPos = Math.max(window.scrollY || 0, docScrollTop || 0);

    if (topPos <= 0) {
      touchStartY.current = e.touches[0].clientY;
      touchStartX.current = e.touches[0].clientX;
      pullEligibleRef.current = true;
      pullDistanceRef.current = 0;
    } else {
      pullEligibleRef.current = false;
      touchStartY.current = 0;
      touchStartX.current = 0;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!pullEligibleRef.current || !touchStartY.current || isRefreshing) return;
    if (e.touches.length !== 1) {
      resetPullGesture();
      return;
    }

    const docScrollTop = document.documentElement ? document.documentElement.scrollTop : 0;
    const topPos = Math.max(window.scrollY || 0, docScrollTop || 0);
    if (topPos > 0) {
      resetPullGesture();
      return;
    }

    const currentY = e.touches[0].clientY;
    const currentX = e.touches[0].clientX;
    const diffY = currentY - touchStartY.current;
    const diffX = Math.abs(currentX - touchStartX.current);

    // If user is swiping horizontally or scrolling down the feed, cancel pull-to-refresh immediately
    if (diffY <= 0 || (!isPulling && diffX > Math.max(8, diffY * 0.75))) {
      if (diffX > 12 || diffY < -6) {
        pullEligibleRef.current = false;
      }
      if (pullDistanceRef.current > 0) {
        pullDistanceRef.current = 0;
        applyPullTransform();
      }
      return;
    }

    if (diffY > 22) {
      if (!isPulling) setIsPulling(true);
      const damped = Math.min((diffY - 22) * 0.45, 80);
      pullDistanceRef.current = damped;
      applyPullTransform();
    }
  };

  const handleTouchEnd = () => {
    if (!touchStartY.current || isRefreshing) {
      pullEligibleRef.current = false;
      return;
    }
    const finalDist = pullDistanceRef.current;
    touchStartY.current = 0;
    touchStartX.current = 0;
    pullEligibleRef.current = false;
    if (finalDist >= 55) {
      handleRefreshFeed(true);
    } else {
      pullDistanceRef.current = 0;
      setIsPulling(false);
    }
  };

  const isFollowingFeed = isMobileViewport && mobileFeedTab === 'following';
  const isTrendingFeed = isMobileViewport && mobileFeedTab === 'trending';
  const isExploreFeed = isMobileViewport && mobileFeedTab === 'explore';

  const blockedCreatorIds = React.useMemo(
    () => blockService.getBlockedIds(currentUser?.uid),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentUser?.uid, blockedUsersVersion]
  );

  // Stable YouTube-style feed layout:
  // For 'All': Top 3 videos in Row 1 above Shorts shelf, then More Videos below Shorts.
  // For specific category: all filtered category videos in Row 1.
  const firstRowVideos = React.useMemo(() => {
    const visible = blockedCreatorIds.size === 0
      ? videos
      : videos.filter((v) => !v.creatorId || !blockedCreatorIds.has(v.creatorId));
    return selectedCategory === 'All' ? visible.slice(0, 3) : visible;
  }, [selectedCategory, videos, blockedCreatorIds]);

  const firstRowIdsKey = React.useMemo(() => {
    return selectedCategory === 'All' ? firstRowVideos.map(v => v.videoId).join(',') : '';
  }, [selectedCategory, firstRowVideos]);

  useEffect(() => {
    if (selectedCategory === 'All' && firstRowVideos.length > 0) {
      recommendationService.recordHomeRecommendations(
        firstRowVideos.slice(0, 3).map(video => video.videoId)
      );
    }
  }, [firstRowIdsKey, selectedCategory]);

  // Base "More Videos For You" recommendation list from initial feed (stable while scrolling)
  const baseMoreVideos = React.useMemo(() => {
    if (isFollowingFeed || isTrendingFeed || selectedCategory !== 'All' || videos.length === 0) return [];
    return recommendationService.getHomeMoreVideosRecommendations({
      allVideos: videos,
      firstRowIds: firstRowVideos.map(v => v.videoId),
      userUid: currentUser?.uid
    });
  }, [isFollowingFeed, isTrendingFeed, selectedCategory, firstRowIdsKey, currentUser?.uid, videos, notInterestedVersion]);

  // Combine initial More Videos with cursor-paginated extra platform videos (without reordering already-seen items)
  const allMoreVideos = React.useMemo(() => {
    const blocked = recommendationService.getNotInterestedIds(currentUser?.uid);
    const seen = new Set(firstRowVideos.map(v => v.videoId));
    const uniqueVideos: Video[] = [];
    for (const video of [...baseMoreVideos, ...extraMoreVideos]) {
      if (
        !video.videoId ||
        seen.has(video.videoId) ||
        blocked.has(video.videoId) ||
        (video.creatorId && blockedCreatorIds.has(video.creatorId))
      ) continue;
      seen.add(video.videoId);
      uniqueVideos.push(video);
    }
    return uniqueVideos;
  }, [baseMoreVideos, extraMoreVideos, firstRowVideos, currentUser?.uid, notInterestedVersion, blockedCreatorIds]);

  const displayedMoreVideos = React.useMemo(() => {
    return allMoreVideos.slice(0, moreDisplayCount);
  }, [allMoreVideos, moreDisplayCount]);

  const canRevealOrFetchMore =
    moreDisplayCount < allMoreVideos.length || hasMorePlatformVideos;

  // Reveal small batches as the user scrolls and prefetch before the buffer runs out.
  useEffect(() => {
    const sentinel = moreSentinelRef.current;
    if (!sentinel || loading) return;

    const loadNextBatch = () => {
      if (selectedCategory !== 'All') return;
      const bufferedVideos = allMoreVideos.length - moreDisplayCount;
      if (bufferedVideos > 0) {
        setMoreDisplayCount(previous => Math.min(previous + 3, allMoreVideos.length));
      }
      if (
        bufferedVideos <= 6 &&
        hasMorePlatformVideos &&
        !isFetchingMoreRef.current
      ) {
        void fetchMorePlatformVideos();
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0] || !entries[0].isIntersecting) return;

        if (selectedCategory === 'All') {
          loadNextBatch();
          return;
        }

        if (!isFetchingMoreRef.current && hasMoreSelectedCategoryRef.current) {
          void fetchMoreSelectedCategoryVideos();
        }
      },
      { root: null, rootMargin: '900px 0px' }
    );
    observer.observe(sentinel);
    return () => {
      observer.disconnect();
    };
  }, [
    isFollowingFeed,
    selectedCategory,
    loading,
    moreDisplayCount,
    allMoreVideos.length,
    hasMorePlatformVideos,
    isLoadingMoreVideos,
    hasMoreSelectedCategoryRef.current,
    videos.length
  ]);

  return (
    <div 
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={resetPullGesture}
      className="relative min-h-screen bg-white dark:bg-[#0f0f0f]"
    >
      {/* YouTube-style Pull to Refresh Spinner Indicator */}
      {(isPulling || isRefreshing) && (
        <div 
          ref={pullIndicatorRef}
          style={{ transform: `translate3d(-50%, ${isRefreshing ? 36 : pullDistanceRef.current}px, 0)` }}
          className="fixed top-16 left-1/2 z-50 pointer-events-none transition-opacity duration-100 ease-out"
        >
          <div className="w-10 h-10 rounded-full bg-white dark:bg-[#1f2024] shadow-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-[#2563eb]">
            {isRefreshing ? (
              <RotateCw className="w-5 h-5 animate-spin" />
            ) : (
              <div ref={pullArrowRef}>
                <ArrowDown className="w-5 h-5" />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Top Filter Bar: Mobile Priority Tabs + Scrollable Categories & Sheet | Desktop YouTube-style Category Chips */}
      <div
        data-no-pull-refresh="true"
        className="si-filter-bar sticky top-0 z-20 bg-white/98 dark:bg-[#0f0f0f]/98 md:bg-white/95 md:dark:bg-[#0f0f0f] md:backdrop-blur-md border-b border-[#e5e5e5] dark:border-[#262626] transition-colors shadow-2xs"
      >
        <div className="relative max-w-7xl mx-auto px-0 md:px-6">
          {/* Mobile Only: Swipeable Priority Feeds (All · Explore · Following · Trending) + Divider + All Categories + Arrows */}
          <div className="relative flex md:hidden items-center h-12 w-full">
            {/* Mobile Left Scroll Arrow */}
            {canScrollMobileLeft && (
              <div className="si-filter-fade-left absolute left-0 top-0 bottom-0 z-10 flex items-center pl-1.5 pr-4 bg-gradient-to-r from-white via-white/95 to-transparent dark:from-[#0f0f0f] dark:via-[#0f0f0f]">
                <button
                  type="button"
                  onClick={() => scrollMobileFilter('left')}
                  className="w-7 h-7 rounded-full bg-white dark:bg-[#272727] hover:bg-slate-100 dark:hover:bg-[#3f3f3f] shadow-sm border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer transition-all active:scale-95"
                  aria-label={isHindi ? 'बाएँ स्क्रॉल करें' : 'Scroll left'}
                >
                  <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
                </button>
              </div>
            )}

            <div
              ref={mobileFilterScrollRef}
              onScroll={checkMobileFilterScroll}
              role="navigation"
              aria-label={isHindi ? 'होम फ़ीड और श्रेणियाँ' : 'Home feed and categories'}
              data-no-scrollbar="true"
              style={{ scrollbarWidth: 'none', msOverflowStyle: 'none', WebkitOverflowScrolling: 'touch' }}
              className={`flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto touch-pan-x scrollbar-none no-scrollbar py-1.5 scroll-smooth select-none ${
                canScrollMobileLeft ? 'pl-9' : 'pl-3'
              } ${canScrollMobileRight ? 'pr-9' : 'pr-3'}`}
            >
              {/* Priority Feed Buttons */}
              {(
                [
                  { id: 'all', label: isHindi ? 'सभी' : 'All' },
                  { id: 'explore', label: isHindi ? 'एक्सप्लोर' : 'Explore' },
                  { id: 'following', label: isHindi ? 'फ़ॉलोइंग' : 'Following' },
                  { id: 'trending', label: isHindi ? 'ट्रेंडिंग' : 'Trending' },
                ] as const
              ).map((tab) => {
                const isSelected =
                  tab.id === 'all'
                    ? mobileFeedTab === 'all' && selectedCategory === 'All'
                    : mobileFeedTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-filter-key={tab.id === 'all' ? 'cat:All' : `tab:${tab.id}`}
                    aria-current={isSelected ? 'true' : undefined}
                    onClick={() => {
                      setMobileFeedTab(tab.id);
                      if (tab.id === 'all' && selectedCategory !== 'All') {
                        handleCategorySelect('All');
                      }
                      window.scrollTo({ top: 0, behavior: 'instant' });
                    }}
                    className={`h-8 px-3 rounded-lg text-[12.5px] whitespace-nowrap shrink-0 flex items-center justify-center border transition-colors duration-150 cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      isSelected
                        ? 'si-chip-active shadow-xs'
                        : 'si-chip-inactive'
                    }`}
                  >
                    <span className="font-semibold">{tab.label}</span>
                  </button>
                );
              })}

              {/* Subtle Hairline Divider between Priority Feeds and Topic Categories */}
              <span
                aria-hidden="true"
                className="w-px h-5 bg-slate-200 dark:bg-white/15 shrink-0 mx-0.5"
              />

              {/* Remaining Topic Categories */}
              {categoriesList
                .filter((cat) => cat !== 'All')
                .map((cat) => {
                  const isSelected = mobileFeedTab === 'all' && selectedCategory === cat;
                  const label = isHindi ? (categoryHindiMap[cat] || cat) : cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      data-filter-key={`cat:${cat}`}
                      aria-pressed={isSelected}
                      onClick={() => {
                        setMobileFeedTab('all');
                        if (selectedCategory !== cat) {
                          handleCategorySelect(cat);
                        } else {
                          window.scrollTo({ top: 0, behavior: 'instant' });
                        }
                      }}
                      className={`h-8 px-3 rounded-lg text-[12.5px] whitespace-nowrap shrink-0 flex items-center justify-center border transition-colors duration-150 cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                        isSelected
                          ? 'si-chip-active shadow-xs'
                          : 'si-chip-inactive'
                      }`}
                    >
                      <span>{label}</span>
                    </button>
                  );
                })}
            </div>

            {/* Mobile Right Scroll Arrow */}
            {canScrollMobileRight && (
              <div className="si-filter-fade-right absolute right-0 top-0 bottom-0 z-10 flex items-center pl-4 pr-1.5 bg-gradient-to-l from-white via-white/95 to-transparent dark:from-[#0f0f0f] dark:via-[#0f0f0f]">
                <button
                  type="button"
                  onClick={() => scrollMobileFilter('right')}
                  className="w-7 h-7 rounded-full bg-white dark:bg-[#272727] hover:bg-slate-100 dark:hover:bg-[#3f3f3f] shadow-sm border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer transition-all active:scale-95"
                  aria-label={isHindi ? 'दाएँ स्क्रॉल करें' : 'Scroll right'}
                >
                  <ChevronRight className="w-4 h-4 stroke-[2.5]" />
                </button>
              </div>
            )}
          </div>

          {/* Desktop Only: Left Scroll Button with Gradient Fade */}
          {canScrollLeft && (
            <div className="si-filter-fade-left hidden md:flex absolute left-0 top-0 bottom-0 z-10 items-center pr-3 pl-2 bg-gradient-to-r from-white via-white/95 to-transparent dark:from-[#0f0f0f] dark:via-[#0f0f0f]">
              <button
                type="button"
                onClick={() => scrollFilter('left')}
                className="w-8 h-8 rounded-full bg-white dark:bg-[#272727] hover:bg-slate-100 dark:hover:bg-[#3f3f3f] shadow-md border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer transition-all active:scale-95"
                aria-label="Scroll left"
              >
                <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
              </button>
            </div>
          )}

          {/* Desktop Only: Category Chips Container */}
          <div 
            ref={filterScrollRef}
            onScroll={checkFilterScroll}
            data-no-scrollbar="true"
            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
            className="hidden md:flex items-center gap-2 overflow-x-auto scrollbar-none no-scrollbar py-2.5 px-0.5 scroll-smooth select-none"
          >
            {categoriesList.map((cat) => {
              const isSelected = selectedCategory === cat;
              const label = isHindi ? (categoryHindiMap[cat] || cat) : cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => handleCategorySelect(cat)}
                  className={`h-8 px-3.5 rounded-lg text-xs whitespace-nowrap transition-all duration-150 cursor-pointer select-none active:scale-95 shrink-0 flex items-center justify-center border ${
                    isSelected
                      ? 'si-chip-active shadow-xs'
                      : 'si-chip-inactive'
                  }`}
                  aria-pressed={isSelected}
                >
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>

          {/* Desktop Only: Right Scroll Button with Gradient Fade */}
          {canScrollRight && (
            <div className="si-filter-fade-right hidden md:flex absolute right-0 top-0 bottom-0 z-10 items-center pl-3 pr-2 bg-gradient-to-l from-white via-white/95 to-transparent dark:from-[#0f0f0f] dark:via-[#0f0f0f]">
              <button
                type="button"
                onClick={() => scrollFilter('right')}
                className="w-8 h-8 rounded-full bg-white dark:bg-[#272727] hover:bg-slate-100 dark:hover:bg-[#3f3f3f] shadow-md border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer transition-all active:scale-95"
                aria-label="Scroll right"
              >
                <ChevronRight className="w-4 h-4 stroke-[2.5]" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Home Feed Content */}
      {!isOnline && firstRowVideos.length === 0 && shorts.length === 0 && !loading ? (
        <div className="flex flex-col items-center justify-center py-20 px-6 text-center max-w-md mx-auto">
          <div className="w-20 h-20 rounded-full bg-slate-100 dark:bg-[#212121] text-slate-700 dark:text-slate-200 flex items-center justify-center mb-5">
            <WifiOff className="w-9 h-9" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {isHindi ? 'आप ऑफ़लाइन हैं' : "You're offline"}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
            {isHindi
              ? 'अपने डाउनलोड किए गए वीडियो और क्लिप्स बिना इंटरनेट के देखें।'
              : 'Watch your downloaded videos and Clips without an internet connection.'}
          </p>
          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('downloads')}
              className="px-5 py-2.5 rounded-full bg-[#065fd4] dark:bg-[#3ea6ff] text-white dark:text-[#0f0f0f] text-xs font-bold cursor-pointer shadow-sm"
            >
              {isHindi ? 'डाउनलोड्स पर जाएं' : 'Go to Downloads'}
            </button>
            <button
              type="button"
              onClick={() => void handleRefreshFeed(false)}
              className="px-4 py-2.5 rounded-full border border-slate-300 dark:border-white/20 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            >
              {isHindi ? 'पुनः प्रयास करें' : 'Try again'}
            </button>
          </div>
        </div>
      ) : isTrendingFeed ? (
        <Trending embedded refreshSignal={trendingRefreshSignal} />
      ) : isExploreFeed ? (
        <Suspense
          fallback={
            <div className="max-w-[600px] mx-auto px-3 py-4 space-y-3 animate-pulse">
              <div className="h-24 rounded-2xl bg-slate-200 dark:bg-slate-800" />
              <div className="h-44 rounded-2xl bg-slate-200 dark:bg-slate-800" />
            </div>
          }
        >
          <LazyCommunityPage embedded />
        </Suspense>
      ) : isFollowingFeed ? (
        <Subscriptions
          embedded
          onSwitchToAll={() => {
            setMobileFeedTab('all');
            window.scrollTo({ top: 0, behavior: 'instant' });
          }}
        />
      ) : (
      <div className="w-full max-w-[1800px] mx-auto px-0 pt-0 pb-5 sm:px-6 sm:pt-6 sm:pb-10 space-y-6 sm:space-y-8">
        {/* 1. Primary Video Feed (YouTube edge-to-edge on mobile, spacious multi-column grid on desktop) */}
        <div className="space-y-4 sm:space-y-6">
          {!loading && firstRowVideos.length === 0 && (selectedCategory !== 'All' || shorts.length === 0) ? (
            <div className="flex flex-col items-center justify-center py-16 px-6 text-center max-w-md mx-auto">
              <div className="w-16 h-16 rounded-full bg-[#f2f2f2] dark:bg-[#272727] text-[#606060] dark:text-[#aaaaaa] flex items-center justify-center mb-4">
                <Play className="w-7 h-7" />
              </div>
              <h2 className="text-base sm:text-lg font-semibold text-[#0f0f0f] dark:text-[#f1f1f1]">
                {selectedCategory !== 'All'
                  ? (isHindi ? `${categoryHindiMap[selectedCategory] || selectedCategory} में अभी कोई वीडियो नहीं` : `No videos in ${selectedCategory} yet`)
                  : (isHindi ? 'अभी कोई वीडियो उपलब्ध नहीं है' : 'No videos available yet')}
              </h2>
              <p className="text-xs sm:text-sm text-[#606060] dark:text-[#aaaaaa] mt-1.5 leading-relaxed">
                {selectedCategory !== 'All'
                  ? (isHindi ? 'अन्य वीडियो देखने के लिए सभी श्रेणी चुनें।' : 'Try another category or browse all videos on SocialIndia.')
                  : (isHindi ? 'सोशलइंडिया पर प्रकाशित वीडियो यहां दिखाई देंगे।' : 'Videos published on SocialIndia will appear here.')}
              </p>
              {selectedCategory !== 'All' && (
                <button
                  type="button"
                  onClick={() => handleCategorySelect('All')}
                  className="mt-5 px-5 py-2.5 rounded-full bg-[#0f0f0f] dark:bg-white text-white dark:text-[#0f0f0f] text-xs sm:text-sm font-medium cursor-pointer hover:opacity-90 transition-opacity"
                >
                  {isHindi ? 'सभी वीडियो देखें' : 'Browse all videos'}
                </button>
              )}
            </div>
          ) : (
            <VideoGrid 
              videos={firstRowVideos} 
              loading={loading} 
              skeletonCount={selectedCategory === 'All' ? 3 : 6}
              priorityCount={3}
              fullBleedMobile={true}
              activeAds={PUBLIC_ADS_DISABLED || adDismissed ? [] : activeAds}
              onDismissAd={() => setAdDismissed(true)}
              gridColsClass="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-y-5 sm:gap-x-4 sm:gap-y-8 lg:gap-y-9"
              emptyHeading={isHindi ? 'अभी कोई वीडियो उपलब्ध नहीं है' : 'No videos available yet'}
              emptyMessage={isHindi ? 'सोशलइंडिया पर प्रकाशित वीडियो यहां दिखाई देंगे।' : 'Videos published on SocialIndia will appear here.'}
            />
          )}

          {selectedCategory !== 'All' && !loading && videos.length > 0 && (
            <>
              {isLoadingMoreVideos && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-y-5 sm:gap-x-4 sm:gap-y-8 lg:gap-y-9" aria-label={isHindi ? 'वीडियो लोड हो रहे हैं' : 'Loading more videos'}>
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div
                      key={idx}
                      style={{ animationDelay: `${idx * 65}ms` }}
                      className="flex flex-col animate-pulse"
                    >
                      <div className="aspect-video bg-[#e5e5e5] dark:bg-[#272727] rounded-none sm:rounded-xl" />
                      <div className="flex items-start gap-3 pt-3 px-3 sm:px-0">
                        <div className="w-9 h-9 rounded-full bg-[#e5e5e5] dark:bg-[#272727] shrink-0" />
                        <div className="flex-1 space-y-2 pt-0.5">
                          <div className="h-4 bg-[#e5e5e5] dark:bg-[#272727] rounded-md w-[88%]" />
                          <div className="h-3 bg-[#e5e5e5] dark:bg-[#272727] rounded-md w-[60%]" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {hasMoreSelectedCategoryRef.current && (
                <div ref={moreSentinelRef} className="h-1 w-full" aria-hidden="true" />
              )}
            </>
          )}
        </div>

        {/* 2. Clips Shelf (YouTube Shorts style with clean hairline dividers) */}
        {selectedCategory === 'All' && (loadingShorts || shorts.length > 0) && (
          <section className="space-y-4 border-y border-black/[0.08] dark:border-white/[0.1] py-5 sm:py-6">
            <div className="flex items-center justify-between px-3 sm:px-0">
              <div className="flex items-center gap-2">
                <ShortsLogo className="w-7 h-7 sm:w-8 sm:h-8 shrink-0" />
                <h2 className="text-[18px] sm:text-[20px] font-bold tracking-tight text-[#0f0f0f] dark:text-[#f1f1f1]">
                  {t('nav_shorts', 'Clips')}
                </h2>
              </div>

              <a 
                href="/clips"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                    e.preventDefault();
                    navigate('clips');
                  }
                }}
                className="px-3 py-1.5 rounded-full text-[13px] font-medium text-[#065fd4] dark:text-[#3ea6ff] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <span>{isHindi ? 'सभी देखें' : 'View all'}</span>
                <ChevronRight className="w-4 h-4" />
              </a>
            </div>

            {loadingShorts && shorts.length === 0 ? (
              <div
                data-no-scrollbar="true"
                style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                className="flex gap-3 overflow-x-hidden md:grid md:grid-cols-5 md:gap-4 px-3 sm:px-0"
              >
                {[...Array(5)].map((_, i) => (
                  <div 
                    key={i} 
                    style={{ animationDelay: `${i * 70}ms` }}
                    className="w-[42vw] min-w-[148px] max-w-[172px] shrink-0 md:w-full md:min-w-0 md:max-w-none md:shrink flex flex-col space-y-2.5 animate-pulse"
                  >
                    <div className="aspect-[9/16] w-full rounded-xl bg-[#e5e5e5] dark:bg-[#272727]" />
                    <div className="space-y-1.5">
                      <div className="h-3.5 bg-[#e5e5e5] dark:bg-[#272727] rounded-md w-[85%]" />
                      <div className="h-3 bg-[#e5e5e5] dark:bg-[#272727] rounded-md w-[50%]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div
                data-no-scrollbar="true"
                style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                className="flex gap-3 overflow-x-auto snap-x snap-mandatory scrollbar-none no-scrollbar scroll-smooth md:grid md:grid-cols-5 md:gap-4 md:overflow-visible px-3 sm:px-0"
              >
                {shorts.map((short, idx) => (
                  <HomeClipCard
                    key={short.videoId}
                    short={short}
                    idx={idx}
                    isHindi={isHindi}
                    onOpen={openHomeShort}
                    currentUserUid={currentUser?.uid}
                    onRequireSignIn={openSignInFromCard}
                    addToast={addToast}
                    t={t}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {/* Google AdSense Home Display Ad (skipped for ad-free Pro members or when public ads are disabled) */}
        {!PUBLIC_ADS_DISABLED &&
          selectedCategory === 'All' &&
          isOnline &&
          !loading &&
          !currentUserProfile?.isPro &&
          (firstRowVideos.length > 0 || shorts.length > 0) && (
            <AdSenseSlot
              publisherId="ca-pub-8758374442417722"
              slotId="3854157394"
              format="auto"
              wrapperClassName="px-3 sm:px-0"
            />
          )}

        {/* 3. Seamless Feed Continuation (YouTube style — no extra heading clutter) */}
        {selectedCategory === 'All' && (allMoreVideos.length > 0 || loading || isLoadingMoreVideos) && (
          <div className="space-y-4 sm:space-y-6">
            <VideoGrid 
              videos={displayedMoreVideos} 
              loading={loading && allMoreVideos.length === 0} 
              skeletonCount={3}
              priorityCount={0}
              fullBleedMobile={true}
              activeAds={[]}
              gridColsClass="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-y-5 sm:gap-x-4 sm:gap-y-8 lg:gap-y-9"
              emptyHeading={isHindi ? 'कोई और वीडियो नहीं' : 'No more videos'}
              emptyMessage={isHindi ? 'अधिक वीडियो प्रकाशित होने पर यहां दिखाई देंगे।' : 'More videos will appear here.'}
            />

            {/* Infinite Scroll Sentinel & Loading State */}
            {!loading && canRevealOrFetchMore && (
              <div ref={moreSentinelRef} className="pt-2 pb-6 flex flex-col items-center justify-center gap-3">
                {isLoadingMoreVideos ? (
                  <div className="w-full grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-y-5 sm:gap-x-4 sm:gap-y-8 lg:gap-y-9">
                    {[0, 1, 2].map((idx) => (
                      <div key={idx} className="flex flex-col animate-pulse">
                        <div className="aspect-video bg-[#e5e5e5] dark:bg-[#272727] rounded-none sm:rounded-xl" />
                        <div className="flex items-start gap-3 pt-3 px-3 sm:px-0">
                          <div className="w-9 h-9 rounded-full bg-[#e5e5e5] dark:bg-[#272727] shrink-0" />
                          <div className="flex-1 space-y-2 pt-0.5">
                            <div className="h-4 bg-[#e5e5e5] dark:bg-[#272727] rounded-md w-[85%]" />
                            <div className="h-3 bg-[#e5e5e5] dark:bg-[#272727] rounded-md w-[55%]" />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="h-1 w-full" aria-hidden="true" />
                )}
              </div>
            )}
          </div>
        )}
      </div>
      )}
    </div>
  );
};
