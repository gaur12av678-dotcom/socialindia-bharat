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
import { ShortsLogo } from './ShortsLogo';
import { userService } from '../services/userService';
import { playbackProgressService } from '../services/playbackProgressService';
import { liveBroadcastService } from '../services/liveBroadcastService';
import { useTranslation } from '../i18n';
import { isUserVerified } from '../utils/userUtils';
import { openShareModal } from './ShareModal';
import { 
  MoreVertical, 
  Share2, 
  ArrowDownToLine, 
  Bookmark, 
  Clock, 
  Ban 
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
}

const VideoCardComponent: React.FC<VideoCardProps> = ({
  video,
  index = 0,
  priority = false,
  hideNotInterested = false,
  showResumeBar = false,
  disableResume = true,
}) => {
  const { navigate } = useRouter();
  const { currentUser, addToast } = useApp();
  const { t, isHindi, formatTime } = useTranslation();
  const [imageLoaded, setImageLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setImageLoaded(false);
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
  const [openMenuUpward, setOpenMenuUpward] = useState(false);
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
    if (!showMenu) return;
    const handleOutsideClick = () => setShowMenu(false);
    window.addEventListener('click', handleOutsideClick);
    return () => window.removeEventListener('click', handleOutsideClick);
  }, [showMenu]);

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
      });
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
        className={`relative block w-full ${video.isShort ? 'aspect-[9/16] max-w-[240px]' : 'aspect-video'} bg-slate-100 dark:bg-[#1a2333] shrink-0 rounded-xl overflow-hidden cursor-pointer`}
      >
        {/* Progressive shimmer placeholder while image loads */}
        {!imageLoaded && (
          <div className="absolute inset-0 bg-slate-200 dark:bg-slate-800 animate-pulse flex items-center justify-center">
            <div className="w-8 h-8 rounded-full bg-slate-300 dark:bg-slate-700/50" />
          </div>
        )}

        <img 
          ref={imgRef}
          src={video.thumbnailUrl} 
          alt={video.title} 
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : 'auto'}
          decoding="async"
          draggable={false}
          onLoad={() => setImageLoaded(true)}
          className={`w-full h-full object-cover transition-opacity duration-200 pointer-events-none select-none ${
            imageLoaded ? 'opacity-100' : 'opacity-0'
          }`}
          onError={(e) => {
            if (e.currentTarget.dataset.fallbackApplied) {
              setImageLoaded(true);
              return;
            }
            e.currentTarget.dataset.fallbackApplied = '1';
            const fallbackThumb = extractVideoThumbnail(video.videoUrl);
            e.currentTarget.src = fallbackThumb || "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=800&auto=format&fit=crop&q=60";
          }}
        />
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

      {/* Content block */}
      <div className="mt-3 flex items-start gap-3">
        {imageLoaded ? (
          <a
            href={creatorUrl}
            onClick={handleCreatorClick}
            className="shrink-0 block"
            title={video.creatorDisplayName || video.creatorUsername}
          >
            <UserAvatar
              uid={video.creatorId}
              fallbackPhotoURL={video.creatorPhotoURL}
              fallbackDisplayName={video.creatorDisplayName || video.creatorUsername}
              size="sm"
              className="border border-slate-100 dark:border-slate-800 shadow-xs cursor-pointer hover:opacity-90"
            />
          </a>
        ) : (
          <div className="w-9 h-9 rounded-full bg-[#dbe2ee] dark:bg-slate-800 shrink-0 animate-pulse" />
        )}

        {/* Video metadata */}
        <div className="flex-1 min-w-0 pr-1">
          <a
            href={watchUrl}
            onPointerDown={handleCardPointerDown}
            onClick={handleCardClick}
            draggable={true}
            title={video.title}
            className="block text-[14px] font-bold text-slate-900 dark:text-white leading-snug line-clamp-2 mb-1 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors cursor-pointer"
          >
            {video.title}
          </a>
          <div className="flex flex-col text-[12px] text-slate-600 dark:text-slate-400 font-medium leading-relaxed">
            <a 
              href={creatorUrl}
              onClick={handleCreatorClick}
              className="hover:text-slate-900 dark:hover:text-white transition-colors truncate w-fit font-semibold flex items-center gap-1 cursor-pointer"
            >
              <span>{video.creatorDisplayName || video.creatorUsername || 'Creator'}</span>
              {isVerified && (
                <span className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white shadow-sm" title="Verified Creator" aria-label="Verified Creator">
                  <svg className="h-2.5 w-2.5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="m5 12.5 4.2 4.2L19 7" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              )}
            </a>
            <div className="flex items-center gap-1 mt-0.5 text-slate-500 dark:text-slate-400">
              {isLive ? (
                <span className="text-red-600 dark:text-red-400 font-bold flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-red-600 animate-pulse" />
                  {formatViews(video.viewsCount || 0)} {isHindi ? 'लाइव देख रहे हैं' : 'watching now'}
                </span>
              ) : (
                <>
                  <span>{formatViews(video.viewsCount)} {isHindi ? 'व्यूज़' : ''}</span>
                  <span className="text-[8px] opacity-40">•</span>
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
            onClick={(e) => {
              e.stopPropagation();
              const nextOpen = !showMenu;
              if (nextOpen) {
                window.dispatchEvent(new CustomEvent('socialindia:close-card-menus', {
                  detail: { videoId: video.videoId }
                }));
                if (menuButtonRef.current) {
                  const rect = menuButtonRef.current.getBoundingClientRect();
                  const spaceBelow = window.innerHeight - rect.bottom;
                  setOpenMenuUpward(spaceBelow < 230 && rect.top > 230);
                } else {
                  setOpenMenuUpward(false);
                }
              }
              setShowMenu(nextOpen);
            }}
            className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-white rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
            title={isHindi ? 'वीडियो विकल्प' : 'Video options'}
          >
            <MoreVertical className="w-4 h-4" />
          </button>

          {/* 3-Dots Dropdown Popover */}
          {showMenu && (
            <div 
              onClick={(e) => e.stopPropagation()}
              className={`absolute right-0 ${openMenuUpward ? 'bottom-8' : 'top-7'} w-52 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl py-1.5 z-[70] text-xs animate-in fade-in`}
            >
              <button
                onClick={() => {
                  const shareUrl = `${window.location.origin}/${video.isShort ? 'shorts' : 'watch'}/${encodeURIComponent(video.videoId)}`;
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
                }}
                className="w-full px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 text-left text-slate-800 dark:text-slate-200 font-bold cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5 text-blue-500" />
                <span>{t('action_share', 'Share')}</span>
              </button>

              <button
                onClick={async () => {
                  setShowMenu(false);
                  try {
                    await downloadService.downloadVideo(video);
                    addToast(isHindi ? 'वीडियो डाउनलोड्स में सहेज लिया गया!' : 'Video saved to Downloads!', 'success');
                  } catch {
                    addToast(isHindi ? 'वीडियो डाउनलोड नहीं हो सका।' : 'Could not download this video.', 'error');
                  }
                }}
                disabled={downloadState?.status === 'downloading'}
                className="w-full px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 text-left text-slate-800 dark:text-slate-200 font-bold cursor-pointer disabled:opacity-60"
              >
                <ArrowDownToLine className={`w-3.5 h-3.5 text-emerald-500 ${downloadState?.status === 'downloading' ? 'animate-bounce' : ''}`} />
                <span>
                  {downloadState?.status === 'downloading'
                    ? (isHindi ? `डाउनलोड हो रहा है (${downloadState.progress}%)` : `Downloading (${downloadState.progress}%)`)
                    : t('action_download', 'Download')}
                </span>
              </button>

              <button
                onClick={() => {
                  setShowMenu(false);
                  if (!currentUser) {
                    addToast(isHindi ? 'वीडियो सहेजने के लिए कृपया साइन इन करें' : 'Please sign in to save videos', 'info');
                    navigate('signin');
                    return;
                  }
                  setPlaylistModalOpen(true);
                }}
                className="w-full px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 text-left text-slate-800 dark:text-slate-200 font-bold cursor-pointer"
              >
                <Bookmark className="w-3.5 h-3.5 text-purple-500" />
                <span>{isHindi ? 'प्लेलिस्ट में सहेजें' : 'Save to Playlist'}</span>
              </button>

              <button
                onClick={() => {
                  setShowMenu(false);
                  if (!currentUser) {
                    addToast(isHindi ? 'वीडियो सहेजने के लिए कृपया साइन इन करें' : 'Please sign in to save videos', 'info');
                    navigate('signin');
                    return;
                  }
                  savedVideoService.saveVideo(currentUser.uid, video);
                  playlistService.syncVideoInSavedPlaylist(currentUser.uid, video, true).catch(console.warn);
                  addToast(isHindi ? 'बाद में देखने के लिए सहेजा गया!' : 'Saved to Watch Later!', 'success');
                }}
                className="w-full px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 text-left text-slate-800 dark:text-slate-200 font-bold cursor-pointer"
              >
                <Clock className="w-3.5 h-3.5 text-amber-500" />
                <span>{isHindi ? 'बाद में देखें (Watch Later)' : 'Save to Watch Later'}</span>
              </button>

              {!hideNotInterested && (
                <>
                  <div className="h-px bg-slate-100 dark:bg-slate-700 my-1" />

                  <button
                    onClick={() => {
                      recommendationService.markNotInterested(video, currentUser?.uid);
                      addToast(
                        isHindi
                          ? 'यह वीडियो 1 महीने के लिए होम और सुझाव फ़ीड से हटा दिया गया है।'
                          : 'Removed from Home & recommendations for 30 days.',
                        'info'
                      );
                      setShowMenu(false);
                    }}
                    className="w-full px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 text-left text-slate-500 font-medium cursor-pointer"
                  >
                    <Ban className="w-3.5 h-3.5 text-slate-400" />
                    <span>{isHindi ? 'रुचि नहीं है' : 'Not interested'}</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {playlistModalOpen && (
        <SaveToPlaylistModal
          video={video}
          isOpen={playlistModalOpen}
          onClose={() => setPlaylistModalOpen(false)}
        />
      )}
    </div>
  );
};

export const VideoCard = React.memo(VideoCardComponent);
