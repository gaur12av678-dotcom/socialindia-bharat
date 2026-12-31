import React, { useState, useEffect, useRef } from 'react';
import { Video } from '../types';
import { formatViews, formatTimeAgo, formatDuration, getInitials, extractVideoThumbnail, prewarmVideoPlayback } from '../utils/videoUtils';
import { useRouter } from '../hooks/useRouter';
import { useApp } from '../context/AppContext';
import { ActiveDownloadItem, downloadService } from '../services/downloadService';
import { savedVideoService } from '../services/savedVideoService';
import { playlistService } from '../services/playlistService';
import { videoService } from '../services/videoService';
import { recommendationService } from '../services/recommendationService';
import { UserAvatar } from './UserAvatar';
import { SaveToPlaylistModal } from './SaveToPlaylistModal';
import { ReportVideoModal } from './ReportVideoModal';
import { ShortsLogo } from './ShortsLogo';
import { userService } from '../services/userService';
import { playbackProgressService } from '../services/playbackProgressService';
import { liveBroadcastService } from '../services/liveBroadcastService';
import { useTranslation } from '../i18n';
import { isUserVerified } from '../utils/userUtils';
import { openShareModal } from './ShareModal';
import { MediaActionMenu, MediaActionMenuItem } from './MediaActionMenu';
import { 
  MoreVertical, 
  Share2, 
  ArrowDownToLine, 
  Bookmark, 
  Clock, 
  Ban,
  Flag,
  Play
} from 'lucide-react';

interface CacheEntry {
  verified: boolean;
  expiry: number;
}

// Simple in-memory cache to store verified creator status with 5-minute TTL
const creatorVerificationCache: Record<string, CacheEntry> = {};
const creatorProfileRefreshes = new Map<string, ReturnType<typeof userService.getUserProfile>>();

const getFreshCreatorProfile = (uid: string) => {
  const pending = creatorProfileRefreshes.get(uid);
  if (pending) return pending;

  const request = userService.getUserProfile(uid, false).finally(() => {
    creatorProfileRefreshes.delete(uid);
  });
  creatorProfileRefreshes.set(uid, request);
  return request;
};

interface VideoCardProps {
  video: Video;
  index?: number;
  priority?: boolean;
  hideNotInterested?: boolean;
  showResumeBar?: boolean;
  disableResume?: boolean;
  fullBleedMobile?: boolean;
}

const VideoCardComponent: React.FC<VideoCardProps> = ({
  video,
  index = 0,
  priority = false,
  hideNotInterested = false,
  showResumeBar = false,
  disableResume = true,
  fullBleedMobile = false,
}) => {
  const { navigate } = useRouter();
  const { currentUser, addToast } = useApp();
  const { t, isHindi, formatTime, formatViews: formatLocalizedViews } = useTranslation();
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setImageLoaded(false);
    setImageFailed(false);
    if (imgRef.current) {
      delete imgRef.current.dataset.fallbackApplied;
    }
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      setImageLoaded(true);
    }
  }, [video.videoId, video.thumbnailUrl]);
  const [isVerified, setIsVerified] = useState<boolean>(() => {
    if (!video.creatorId) return false;
    const cached = creatorVerificationCache[video.creatorId];
    if (cached) return cached.verified;
    const profile = userService.getCachedUserProfile(video.creatorId);
    if (profile) return isUserVerified(profile);
    return false;
  });
  const [showMenu, setShowMenu] = useState(false);
  const [playlistModalOpen, setPlaylistModalOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  // Dynamic live stream status - reacts immediately when live stream ends
  const [isLive, setIsLive] = useState<boolean>(() => 
    Boolean(video.isLive && !liveBroadcastService.isLiveEnded(video.videoId))
  );
  const [videoDuration, setVideoDuration] = useState<number>(video.duration || 0);
  const [downloadState, setDownloadState] = useState<ActiveDownloadItem | undefined>(() =>
    downloadService.getDownloadState(video.videoId)
  );

  useEffect(() => {
    return downloadService.subscribeDownloads((items) => {
      const next = items.find((d) => d.videoId === video.videoId);
      setDownloadState((prev) => {
        if (prev === next) return prev;
        if (!prev && !next) return prev;
        if (prev && next && prev.status === next.status && prev.progress === next.progress) return prev;
        return next;
      });
    });
  }, [video.videoId]);

  useEffect(() => {
    setIsLive(Boolean(video.isLive && !liveBroadcastService.isLiveEnded(video.videoId)));
    setVideoDuration(video.duration || 0);
  }, [video.videoId, video.isLive, video.duration]);

  useEffect(() => {
    const handleStreamEnded = (e: any) => {
      if (!e.detail?.videoId || e.detail.videoId === video.videoId) {
        setIsLive(false);
        if (e.detail?.duration) {
          setVideoDuration(e.detail.duration);
        }
      }
    };
    window.addEventListener('socialindia:live-stream-ended', handleStreamEnded);
    return () => window.removeEventListener('socialindia:live-stream-ended', handleStreamEnded);
  }, [video.videoId]);

  // Watch progress percentage (only tracked when explicitly enabled)
  const [watchProgressPercent, setWatchProgressPercent] = useState<number>(() => {
    if (!showResumeBar) return 0;
    return playbackProgressService.getProgressPercent(video.videoId, video.duration);
  });

  useEffect(() => {
    if (!showResumeBar) {
      setWatchProgressPercent(0);
      return;
    }
    setWatchProgressPercent(playbackProgressService.getProgressPercent(video.videoId, video.duration));
    const onProgressUpdated = (e: any) => {
      if (!e.detail?.videoId || e.detail.videoId === video.videoId) {
        const nextPct = playbackProgressService.getProgressPercent(video.videoId, video.duration);
        setWatchProgressPercent((prev) => (prev === nextPct ? prev : nextPct));
      }
    };
    window.addEventListener('socialindia:playback-progress-updated', onProgressUpdated);
    return () => window.removeEventListener('socialindia:playback-progress-updated', onProgressUpdated);
  }, [showResumeBar, video.videoId, video.duration]);

  useEffect(() => {
    const handleCloseAllMenus = (e: Event) => {
      const customEvent = e as CustomEvent<{ videoId?: string }>;
      if (customEvent.detail?.videoId !== video.videoId) {
        setShowMenu(false);
      }
    };
    window.addEventListener('socialindia:close-card-menus', handleCloseAllMenus);
    return () => window.removeEventListener('socialindia:close-card-menus', handleCloseAllMenus);
  }, [video.videoId]);

  useEffect(() => {
    if (!video.creatorId) return;

    // Pre-cache creator profile info for instant loading across channels, avatars and names
    if (video.creatorDisplayName || video.creatorPhotoURL || video.creatorUsername) {
      const cachedProfile = userService.getCachedUserProfile(video.creatorId);
      userService.cacheUserProfile({
        ...cachedProfile,
        uid: video.creatorId,
        displayName: video.creatorDisplayName || cachedProfile?.displayName || '',
        username: video.creatorUsername || cachedProfile?.username || '',
        photoURL: video.creatorPhotoURL || cachedProfile?.photoURL || ''
      }, { partial: true });
    }
    
    const now = Date.now();
    const existing = userService.getCachedUserProfile(video.creatorId);
    if (existing && isUserVerified(existing)) {
      creatorVerificationCache[video.creatorId] = {
        verified: true,
        expiry: now + 10 * 60 * 1000
      };
      setIsVerified(true);
      return;
    }

    const cached = creatorVerificationCache[video.creatorId];
    if (cached && cached.expiry > now) {
      setIsVerified(cached.verified);
      return;
    }

    if (existing) {
      setIsVerified(false);
    }

    let active = true;
    getFreshCreatorProfile(video.creatorId).then(profile => {
      const verified = isUserVerified(profile);
      creatorVerificationCache[video.creatorId] = {
        verified,
        expiry: Date.now() + (verified ? 10 : 5) * 60 * 1000
      };
      if (active) setIsVerified(verified);
    }).catch(error => {
      console.error(`Could not load verification status for creator ${video.creatorId}:`, error);
    });
    return () => {
      active = false;
    };
  }, [video.creatorId, video.creatorDisplayName, video.creatorPhotoURL, video.creatorUsername]);

  const watchUrl = video.isShort
    ? `/clips/${encodeURIComponent(video.videoId)}`
    : `/watch/${encodeURIComponent(video.videoId)}`;
  const creatorUrl = video.creatorUsername
    ? `/@${encodeURIComponent(video.creatorUsername)}`
    : `/creator/${encodeURIComponent(video.creatorId)}`;

  const handleCardClick = (e?: React.MouseEvent) => {
    // If middle click or Cmd/Ctrl/Shift key, let the browser handle opening in a new tab natively!
    if (e && (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey)) {
      return;
    }
    if (e) e.preventDefault();
    videoService.cacheVideo(video);
    if (video.creatorId) {
      userService.getUserProfile(video.creatorId, false).catch(() => {});
    }
    if (video.isShort) {
      navigate('clips', video.videoId);
    } else {
      navigate('watch', video.videoId, disableResume ? { resume: '0' } : undefined);
    }
  };

  const handleCreatorClick = (e: React.MouseEvent) => {
    if (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey) {
      return;
    }
    e.stopPropagation();
    e.preventDefault();
    navigate('creator', video.creatorUsername || video.creatorId);
  };

  const handleCardPointerDown = (e: React.PointerEvent) => {
    // On mobile touch screens, pointerdown fires on every scroll swipe; skip prewarming during touch scroll
    if (e.pointerType === 'touch') return;
    videoService.cacheVideo(video);
    if (video.creatorId) {
      userService.getUserProfile(video.creatorId, false).catch(() => {});
    }
    prewarmVideoPlayback(video.videoUrl, {
      isShort: video.isShort,
      fileSizeBytes: video.fileSizeBytes,
      duration: video.duration,
    });
  };

  return (
    <div
      style={{ animationDelay: `${(index % 3) * 35}ms` }}
      className={`si-card-animate group flex flex-col w-full relative ${showMenu ? 'z-[60]' : 'z-0'}`}
    >
      {/* Thumbnail area with duration badge (wrapped in anchor tag with draggable image disabled so dragging transfers the video watch link, opening the actual video page with title & creator!) */}
      <a
        href={watchUrl}
        onPointerDown={handleCardPointerDown}
        onClick={handleCardClick}
        draggable={true}
        title={video.title}
        className={`relative block w-full ${video.isShort ? 'aspect-[9/16] max-w-[240px]' : 'aspect-video'} bg-[#f2f2f2] dark:bg-[#212121] shrink-0 ${
          fullBleedMobile && !video.isShort ? 'rounded-none sm:rounded-xl sm:group-hover:rounded-lg' : 'rounded-xl sm:group-hover:rounded-lg'
        } overflow-hidden cursor-pointer transition-[border-radius] duration-200`}
      >
        {/* Progressive shimmer placeholder while image loads */}
        {!imageLoaded && !imageFailed && (
          <div className="absolute inset-0 bg-[#e5e5e5] dark:bg-[#272727] animate-pulse" />
        )}

        {video.thumbnailUrl && !imageFailed ? (
          <img 
            ref={imgRef}
            src={video.thumbnailUrl} 
            alt={video.title} 
            loading={priority ? 'eager' : 'lazy'}
            fetchPriority={priority ? 'high' : 'auto'}
            decoding="async"
            draggable={false}
            referrerPolicy="no-referrer"
            onLoad={() => setImageLoaded(true)}
            className={`w-full h-full object-cover transition-opacity duration-200 pointer-events-none select-none ${
              imageLoaded ? 'opacity-100' : 'opacity-0'
            }`}
            onError={(e) => {
              if (!e.currentTarget.dataset.fallbackApplied) {
                e.currentTarget.dataset.fallbackApplied = '1';
                const fallbackThumb = extractVideoThumbnail(video.videoUrl);
                if (fallbackThumb && fallbackThumb !== e.currentTarget.src) {
                  e.currentTarget.src = fallbackThumb;
                  return;
                }
              }
              setImageFailed(true);
              setImageLoaded(true);
            }}
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-[#212121] via-[#181818] to-[#0f0f0f] flex flex-col items-center justify-center p-4 text-center pointer-events-none">
            <div className="w-11 h-11 rounded-full bg-white/15 backdrop-blur-xs flex items-center justify-center text-white mb-2">
              <Play className="w-5 h-5 fill-current ml-0.5" />
            </div>
            <span className="text-xs font-medium text-white/80 line-clamp-1 max-w-[85%]">{video.title}</span>
          </div>
        )}

        {/* Desktop hover Watch Later quick action (YouTube style) */}
        {!video.isShort && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (!currentUser) {
                addToast(isHindi ? 'वीडियो सहेजने के लिए कृपया साइन इन करें' : 'Please sign in to save videos', 'info');
                navigate('signin');
                return;
              }
              savedVideoService.saveVideo(currentUser.uid, video);
              playlistService.syncVideoInSavedPlaylist(currentUser.uid, video, true).catch(console.warn);
              addToast(isHindi ? 'बाद में देखने के लिए सहेजा गया!' : 'Saved to Watch Later!', 'success');
            }}
            title={isHindi ? 'बाद में देखें' : 'Watch later'}
            aria-label={isHindi ? 'बाद में देखें' : 'Save to Watch Later'}
            className="hidden sm:flex absolute top-2 right-2 z-10 w-8 h-8 rounded-sm bg-black/80 hover:bg-black text-white items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity duration-150 cursor-pointer"
          >
            <Clock className="w-4 h-4 stroke-[2]" />
          </button>
        )}
        {isLive ? (
          <div className="absolute bottom-2 right-2 px-2 py-0.5 bg-red-600 text-white font-black text-[10px] rounded-md tracking-wider shadow-md flex items-center gap-1.5 uppercase pointer-events-none">
            <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
            LIVE
          </div>
        ) : (
          <div className="duration-badge">
            {formatDuration(videoDuration)}
          </div>
        )}
        
        {video.isShort && (
          <div className="absolute top-2 left-2 px-2 py-0.5 bg-blue-600 text-white font-black text-[9px] rounded-md uppercase tracking-widest shadow-sm pointer-events-none flex items-center gap-1.5">
            <ShortsLogo className="w-3 h-3" />
            <span>Clips</span>
          </div>
        )}
        {video.visibility !== 'public' && currentUser?.uid === video.creatorId && (
          <div className="absolute top-2 right-2 px-2 py-0.5 bg-black/75 text-white font-bold text-[9px] rounded-md capitalize shadow-sm pointer-events-none">
            {video.visibility}
          </div>
        )}

        {/* Watch Progress Bar (only when explicitly enabled) */}
        {showResumeBar && watchProgressPercent > 0 && !video.isShort && !isLive && (
          <progress
            value={watchProgressPercent}
            max={100}
            aria-label="Watch progress"
            className="absolute bottom-0 left-0 right-0 block w-full h-1 appearance-none overflow-hidden bg-white/25 z-10 pointer-events-none [&::-webkit-progress-bar]:bg-white/25 [&::-webkit-progress-value]:bg-red-600 [&::-moz-progress-bar]:bg-red-600"
          />
        )}

        {/* Active Offline Download Overlay */}
        {downloadState?.status === 'downloading' && (
          <div className="absolute inset-x-0 bottom-0 bg-slate-950/85 backdrop-blur-xs px-2.5 py-1.5 z-20 pointer-events-none space-y-1">
            <div className="flex items-center justify-between text-[10px] font-black text-white">
              <span className="flex items-center gap-1">
                <ArrowDownToLine className="w-3 h-3 text-emerald-400 animate-bounce" />
                {isHindi ? 'डाउनलोड हो रहा है...' : 'Downloading...'}
              </span>
              <span className="text-emerald-400">{downloadState.progress}%</span>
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

      {/* Content block (YouTube mobile & desktop anatomy) */}
      <div
        className={
          fullBleedMobile
            ? 'px-3 pt-3 pb-0.5 sm:px-0 sm:pt-3 sm:pb-0 flex items-start gap-3'
            : 'pt-3 flex items-start gap-3'
        }
      >
        <a
          href={creatorUrl}
          onClick={handleCreatorClick}
          className="shrink-0 block mt-0.5 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          title={video.creatorDisplayName || video.creatorUsername}
        >
          <UserAvatar
            uid={video.creatorId}
            fallbackPhotoURL={video.creatorPhotoURL}
            fallbackDisplayName={video.creatorDisplayName || video.creatorUsername}
            size="sm"
            className="w-9 h-9 cursor-pointer hover:opacity-90 transition-opacity"
          />
        </a>

        {/* Video metadata */}
        <div className="flex-1 min-w-0 pr-0.5">
          <a
            href={watchUrl}
            onPointerDown={handleCardPointerDown}
            onClick={handleCardClick}
            draggable={true}
            title={video.title}
            className="block text-[15px] sm:text-[16px] font-medium sm:font-semibold text-[#0f0f0f] dark:text-[#f1f1f1] leading-[1.35] sm:leading-[1.375] line-clamp-2 mb-1 cursor-pointer"
          >
            {video.title}
          </a>

          {/* Mobile: Crisp YouTube-style single metadata line (Channel · views · time) */}
          <div className="flex sm:hidden items-center gap-1 text-[12px] leading-[1.35] text-[#606060] dark:text-[#aaaaaa] font-normal min-w-0 overflow-hidden">
            <a
              href={creatorUrl}
              onClick={handleCreatorClick}
              className="inline-flex items-center gap-1 min-w-0 shrink hover:text-[#0f0f0f] dark:hover:text-white transition-colors cursor-pointer"
            >
              <span className="truncate">{video.creatorDisplayName || video.creatorUsername || 'Creator'}</span>
              {isVerified && (
                <span className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-[#606060] dark:bg-[#aaaaaa] text-white dark:text-[#0f0f0f]" title="Verified Creator" aria-label="Verified Creator">
                  <svg className="h-2.5 w-2.5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="m5 12.5 4.2 4.2L19 7" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              )}
            </a>
            <span aria-hidden="true" className="shrink-0">·</span>
            {isLive ? (
              <span className="shrink-0 text-red-600 dark:text-red-400 font-medium whitespace-nowrap tabular-nums">
                {formatLocalizedViews(video.viewsCount || 0)} {isHindi ? 'लाइव' : 'watching'}
              </span>
            ) : (
              <>
                <span className="shrink-0 whitespace-nowrap tabular-nums">
                  {formatLocalizedViews(video.viewsCount || 0)}
                </span>
                <span aria-hidden="true" className="shrink-0">·</span>
                <span className="shrink-0 whitespace-nowrap">
                  {formatTime(video.createdAt)}
                </span>
              </>
            )}
          </div>

          {/* Desktop: Classic YouTube 2-line creator + views · time */}
          <div className="hidden sm:flex flex-col text-[14px] text-[#606060] dark:text-[#aaaaaa] font-normal leading-[1.4]">
            <a 
              href={creatorUrl}
              onClick={handleCreatorClick}
              className="hover:text-[#0f0f0f] dark:hover:text-white transition-colors truncate w-fit flex items-center gap-1 cursor-pointer"
            >
              <span className="truncate">{video.creatorDisplayName || video.creatorUsername || 'Creator'}</span>
              {isVerified && (
                <span className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-[#606060] dark:bg-[#aaaaaa] text-white dark:text-[#0f0f0f]" title="Verified Creator" aria-label="Verified Creator">
                  <svg className="h-2.5 w-2.5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="m5 12.5 4.2 4.2L19 7" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              )}
            </a>
            <div className="flex items-center gap-1">
              {isLive ? (
                <span className="text-red-600 dark:text-red-400 font-medium flex items-center gap-1.5 tabular-nums">
                  <span className="w-2 h-2 rounded-full bg-red-600 animate-pulse" />
                  {formatLocalizedViews(video.viewsCount || 0)} {isHindi ? 'लाइव देख रहे हैं' : 'watching now'}
                </span>
              ) : (
                <>
                  <span className="tabular-nums">{formatLocalizedViews(video.viewsCount || 0)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatTime(video.createdAt)}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* 3-Dots Menu Button (⋮) */}
        <div className="relative shrink-0">
          <button
            ref={menuButtonRef}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              const nextOpen = !showMenu;
              if (nextOpen) {
                window.dispatchEvent(new CustomEvent('socialindia:close-card-menus', {
                  detail: { videoId: video.videoId }
                }));
              }
              setShowMenu(nextOpen);
            }}
            className="w-10 h-10 -mr-2.5 -mt-1.5 sm:w-9 sm:h-9 sm:-mr-2 sm:-mt-1 flex items-center justify-center text-[#0f0f0f] dark:text-[#f1f1f1] sm:opacity-80 sm:group-hover:opacity-100 rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.1] active:scale-95 cursor-pointer transition-all"
            title={isHindi ? 'वीडियो विकल्प' : 'Video options'}
            aria-label={isHindi ? 'वीडियो विकल्प' : 'Video options'}
            aria-haspopup="menu"
            aria-expanded={showMenu}
          >
            <MoreVertical className="w-5 h-5" />
          </button>

          <MediaActionMenu
            isOpen={showMenu}
            onClose={() => setShowMenu(false)}
            anchorRef={menuButtonRef}
            ariaLabel={isHindi ? 'वीडियो विकल्प' : 'Video options'}
            cancelLabel={isHindi ? 'रद्द करें' : 'Cancel'}
            media={{
              title: video.title,
              subtitle: video.creatorDisplayName || video.creatorUsername,
              thumbnailUrl: video.thumbnailUrl,
              isShort: Boolean(video.isShort),
            }}
            items={[
              {
                id: 'share',
                label: t('action_share', 'Share'),
                icon: <Share2 className="w-4 h-4" />,
                onClick: () => {
                  const shareUrl = `${window.location.origin}/${video.isShort ? 'clips' : 'watch'}/${encodeURIComponent(video.videoId)}`;
                  openShareModal({
                    url: shareUrl,
                    title: video.title,
                    description: video.description,
                    thumbnailUrl: video.thumbnailUrl,
                    mediaType: video.isShort ? 'clip' : 'video',
                    videoId: video.videoId,
                    videoUrl: video.videoUrl,
                    isShort: video.isShort,
                    isPaid: video.isPaid,
                    creatorId: video.creatorId,
                    creatorUsername: video.creatorUsername,
                    creatorDisplayName: video.creatorDisplayName,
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
                    await downloadService.downloadVideo(video);
                    addToast(isHindi ? 'वीडियो डाउनलोड्स में सहेज लिया गया!' : 'Video saved to Downloads!', 'success');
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
                  setShowMenu(false);
                  if (!currentUser) {
                    addToast(isHindi ? 'वीडियो सहेजने के लिए कृपया साइन इन करें' : 'Please sign in to save videos', 'info');
                    navigate('signin');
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
                  if (!currentUser) {
                    addToast(isHindi ? 'वीडियो सहेजने के लिए कृपया साइन इन करें' : 'Please sign in to save videos', 'info');
                    navigate('signin');
                    return;
                  }
                  savedVideoService.saveVideo(currentUser.uid, video);
                  playlistService.syncVideoInSavedPlaylist(currentUser.uid, video, true).catch(console.warn);
                  addToast(isHindi ? 'बाद में देखने के लिए सहेजा गया!' : 'Saved to Watch Later!', 'success');
                },
              },
              ...(!hideNotInterested
                ? [{
                    id: 'not-interested',
                    label: isHindi ? 'रुचि नहीं है' : 'Not interested',
                    icon: <Ban className="w-4 h-4" />,
                    dividerBefore: true,
                    onClick: () => {
                      recommendationService.markNotInterested(video, currentUser?.uid);
                      addToast(
                        isHindi
                          ? 'यह वीडियो 1 महीने के लिए होम और सुझाव फ़ीड से हटा दिया गया है।'
                          : 'Removed from Home & recommendations for 30 days.',
                        'info'
                      );
                      setShowMenu(false);
                    },
                  } satisfies MediaActionMenuItem]
                : []),
              {
                id: 'report',
                label: isHindi ? 'रिपोर्ट करें' : 'Report',
                icon: <Flag className="w-4 h-4" />,
                tone: 'danger',
                dividerBefore: hideNotInterested,
                onClick: () => {
                  setShowMenu(false);
                  if (!currentUser) {
                    addToast(isHindi ? 'रिपोर्ट करने के लिए कृपया साइन इन करें' : 'Please sign in to report content', 'info');
                    navigate('signin');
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
          video={video}
          isOpen={playlistModalOpen}
          onClose={() => setPlaylistModalOpen(false)}
        />
      )}

      {reportModalOpen && (
        <ReportVideoModal
          video={video}
          isOpen={reportModalOpen}
          onClose={() => setReportModalOpen(false)}
          isClip={Boolean(video.isShort)}
        />
      )}
    </div>
  );
};

export const VideoCard = React.memo(VideoCardComponent);
