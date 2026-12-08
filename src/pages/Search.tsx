import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useRouter } from '../hooks/useRouter';
import { videoService } from '../services/videoService';
import { Video, User } from '../types';
import {
  Search as SearchIcon,
  ArrowLeft,
  Clock,
  X,
  Check,
  Film,
  Play,
  Users,
  TrendingUp,
} from 'lucide-react';
import { userService } from '../services/userService';
import { subscriptionService } from '../services/subscriptionService';
import { playbackProgressService } from '../services/playbackProgressService';
import {
  formatSubscribers,
  formatViews,
  formatTimeAgo,
  formatDuration,
} from '../utils/videoUtils';
import { isUserVerified } from '../utils/userUtils';
import { useTranslation } from '../i18n';
import { UserAvatar } from '../components/UserAvatar';
import {
  searchHistoryService,
  SearchHistoryEntry,
  POPULAR_SEARCH_SUGGESTIONS,
} from '../services/searchHistoryService';
import { useApp } from '../context/AppContext';

const ChannelSearchRow: React.FC<{ user: User }> = ({ user }) => {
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
};

const ShortSearchCard: React.FC<{ video: Video }> = ({ video }) => {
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
};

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

const VideoSearchRow: React.FC<{ video: Video; priority?: boolean }> = ({
  video,
  priority = false,
}) => {
  const { navigate } = useRouter();
  const { isHindi } = useTranslation();
  const [isVerified, setIsVerified] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);
  const imageRef = useRef<HTMLImageElement>(null);
  const [watchProgress] = useState<number>(() =>
    playbackProgressService.getProgressPercent(video.videoId, video.duration)
  );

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
      onClick={() => navigate('watch', video.videoId)}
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

        {watchProgress > 0 && (
          <div className="absolute bottom-0 inset-x-0 h-[3px] bg-white/25">
            <div
              className="h-full bg-[#ff0000]"
              style={{ width: `${Math.min(100, Math.max(3, watchProgress))}%` }}
            />
          </div>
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
              navigate('watch', video.videoId);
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
};

export const Search: React.FC = () => {
  const { route, navigate } = useRouter();
  const { isHindi } = useTranslation();

  const [searchTerm, setSearchTerm] = useState('');
  const [videos, setVideos] = useState<Video[]>([]);
  const [matchingUsers, setMatchingUsers] = useState<User[]>([]);
  const [loadingVideos, setLoadingVideos] = useState(false);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const searchRequestId = useRef(0);
  const [searchFilter, setSearchFilter] = useState<'all' | 'channels' | 'videos' | 'shorts'>('all');
  const [recentSearches, setRecentSearches] = useState<SearchHistoryEntry[]>(() =>
    searchHistoryService.getHistory()
  );

  useEffect(() => {
    const handleUpdate = () => {
      setRecentSearches(searchHistoryService.getHistory());
    };
    window.addEventListener('socialindia:search_history_updated', handleUpdate);
    return () => {
      window.removeEventListener('socialindia:search_history_updated', handleUpdate);
    };
  }, []);

  const executeSearch = async (term: string) => {
    const requestId = ++searchRequestId.current;
    const cleanTerm = term.trim().toLowerCase();

    if (!cleanTerm) {
      setVideos([]);
      setMatchingUsers([]);
      setLoadingVideos(false);
      setLoadingUsers(false);
      return;
    }

    const cachedMatches = videoService.searchCachedVideos(cleanTerm);
    setVideos(cachedMatches);
    setMatchingUsers([]);
    setLoadingVideos(true);
    setLoadingUsers(true);

    const videoTask = videoService
      .searchVideos(term)
      .then((results) => {
        if (requestId === searchRequestId.current) setVideos(results);
      })
      .catch((err) => console.error('Video search failed:', err))
      .finally(() => {
        if (requestId === searchRequestId.current) setLoadingVideos(false);
      });

    const userTask = userService
      .searchUsers(term)
      .then((results) => {
        if (requestId === searchRequestId.current) setMatchingUsers(results);
      })
      .catch((err) => console.error('Channel search failed:', err))
      .finally(() => {
        if (requestId === searchRequestId.current) setLoadingUsers(false);
      });

    await Promise.all([videoTask, userTask]);

    if (requestId === searchRequestId.current) {
      searchHistoryService.addQuery(term.trim());
    }
  };

  useEffect(() => {
    const q = route.searchParams?.q || '';
    setSearchTerm(q);
    setSearchFilter('all');
    void executeSearch(q);
  }, [route.searchParams?.q]);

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

  const regularVideos = useMemo(() => videos.filter((v) => !v.isShort), [videos]);
  const shortsVideos = useMemo(() => videos.filter((v) => v.isShort), [videos]);

  const activeQuery = route.searchParams?.q || '';
  const isFetching = loadingUsers || loadingVideos;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-6">
      {/* Mobile Search Bar */}
      <div className="flex items-center gap-2 md:hidden">
        <button
          type="button"
          onClick={() => navigate('home')}
          aria-label={isHindi ? 'वापस जाएं' : 'Back to Home'}
          className="min-w-[44px] min-h-[44px] -ml-2 rounded-full flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/10 text-slate-800 dark:text-white cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <form onSubmit={handleFormSubmit} className="flex-1 relative">
          <input
            type="text"
            required
            placeholder={
              isHindi ? 'वीडियो, चैनल, क्लिप्स खोजें...' : 'Search videos, channels, clips...'
            }
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full h-11 pl-4 pr-20 bg-slate-100 dark:bg-[#212121] border border-transparent focus:border-blue-600/50 dark:focus:border-white/25 rounded-full text-sm text-slate-900 dark:text-[#f1f1f1] placeholder:text-slate-500 dark:placeholder:text-[#aaaaaa] focus:outline-none transition-colors"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              aria-label={isHindi ? 'खोज साफ़ करें' : 'Clear search input'}
              className="absolute right-10 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            type="submit"
            aria-label={isHindi ? 'खोजें' : 'Search'}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[38px] min-h-[38px] flex items-center justify-center rounded-full text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer"
          >
            <SearchIcon className="w-4 h-4" />
          </button>
        </form>
      </div>

      {/* Empty Query View: Clean Recent Searches & Trending Suggestions */}
      {!activeQuery && (
        <div className="space-y-8 max-w-2xl">
          {recentSearches.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-white/[0.08] pb-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-[#f1f1f1]">
                  {isHindi ? 'हाल की खोजें' : 'Recent searches'}
                </h2>
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="text-xs font-medium text-blue-600 dark:text-[#3ea6ff] hover:underline cursor-pointer"
                >
                  {isHindi ? 'सभी हटाएं' : 'Clear all'}
                </button>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {recentSearches.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => handleRecentClick(item.query)}
                    className="flex items-center justify-between gap-3 min-h-[44px] py-2 px-1 hover:bg-slate-50 dark:hover:bg-white/[0.03] rounded-lg cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                      <span className="text-sm text-slate-800 dark:text-slate-200 truncate">
                        {item.query}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleRemoveItem(item.id, e)}
                      aria-label={isHindi ? 'खोज हटाएं' : 'Remove search'}
                      className="min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/10 cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-3">
            <div className="flex items-center gap-2 border-b border-slate-200/80 dark:border-white/[0.08] pb-2">
              <TrendingUp className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#f1f1f1]">
                {isHindi ? 'लोकप्रिय खोज सुझाव' : 'Popular searches'}
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {POPULAR_SEARCH_SUGGESTIONS.map((sug, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => handleRecentClick(sug)}
                  className="min-h-[36px] px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.07] dark:hover:bg-white/[0.12] text-slate-800 dark:text-slate-200 rounded-lg text-xs font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0"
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
                {matchingUsers.length} {isHindi ? 'चैनल' : 'channels'} · {videos.length}{' '}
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
                  {(searchFilter === 'all' ? matchingUsers.slice(0, 2) : matchingUsers).map(
                    (user) => (
                      <ChannelSearchRow key={user.uid} user={user} />
                    )
                  )}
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
              </section>
            )}

            {/* 2. Clips Shelf */}
            {(searchFilter === 'all' || searchFilter === 'shorts') &&
              (shortsVideos.length > 0 || loadingVideos) && (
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
                    {(searchFilter === 'all' ? shortsVideos.slice(0, 6) : shortsVideos).map(
                      (short) => (
                        <ShortSearchCard key={short.videoId} video={short} />
                      )
                    )}
                    {loadingVideos &&
                      Array.from({ length: shortsVideos.length > 0 ? 2 : 4 }).map((_, idx) => (
                        <div key={`short-skeleton-${idx}`} className="animate-pulse">
                          <div className="aspect-[9/16] rounded-xl bg-slate-200 dark:bg-white/[0.08]" />
                          <div className="mt-2 space-y-1.5">
                            <div className="h-3 rounded bg-slate-200 dark:bg-white/[0.08] w-[85%]" />
                            <div className="h-2.5 rounded bg-slate-200 dark:bg-white/[0.06] w-[50%]" />
                          </div>
                        </div>
                      ))}
                  </div>
                </section>
              )}

            {/* 3. Long-Form Video Results */}
            {(searchFilter === 'all' || searchFilter === 'videos') && (
              <section className="space-y-2">
                {regularVideos.length > 0 ? (
                  <div className="divide-y divide-slate-100 dark:divide-white/[0.06] sm:divide-y-0">
                    {regularVideos.map((video, idx) => (
                      <VideoSearchRow key={video.videoId} video={video} priority={idx < 2} />
                    ))}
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

                {loadingVideos && (
                  <div
                    className="space-y-2"
                    aria-label={isHindi ? 'वीडियो परिणाम लोड हो रहे हैं' : 'Loading video results'}
                  >
                    {Array.from({ length: regularVideos.length > 0 ? 2 : 4 }).map((_, idx) => (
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
    </div>
  );
};
