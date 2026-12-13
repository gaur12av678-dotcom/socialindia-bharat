import React, { useEffect, useState } from 'react';
import { Play, RotateCcw, X, Film } from 'lucide-react';
import { HistoryItem, Video } from '../types';
import { playbackProgressService, VideoPlaybackProgress } from '../services/playbackProgressService';
import { videoService } from '../services/videoService';
import { useApp } from '../context/AppContext';
import { useRouter } from '../hooks/useRouter';
import { useTranslation } from '../i18n';
import { formatDuration } from '../utils/videoUtils';

interface ResumeVideoCardProps {
  variant: 'home' | 'profile';
  candidateVideos?: Video[];
  historyItems?: HistoryItem[];
  className?: string;
}

interface ResolvedResumeTarget {
  videoId: string;
  title: string;
  thumbnailUrl?: string;
  creatorName: string;
  duration: number;
  isShort?: boolean;
  isLive?: boolean;
  cachedVideo?: Video;
}

export const ResumeVideoCard: React.FC<ResumeVideoCardProps> = ({
  variant,
  candidateVideos = [],
  historyItems = [],
  className = '',
}) => {
  const { currentUser } = useApp();
  const { navigate } = useRouter();
  const { isHindi } = useTranslation();

  const [latestProgress, setLatestProgress] = useState<VideoPlaybackProgress | null>(() =>
    playbackProgressService.getLatestProgress()
  );
  const [resolved, setResolved] = useState<ResolvedResumeTarget | null>(null);
  const [thumbFailed, setThumbFailed] = useState(false);

  useEffect(() => {
    const syncLatest = () => {
      setLatestProgress(playbackProgressService.getLatestProgress());
    };
    window.addEventListener('socialindia:playback-progress-updated', syncLatest);
    return () => window.removeEventListener('socialindia:playback-progress-updated', syncLatest);
  }, []);

  useEffect(() => {
    setThumbFailed(false);
    if (!latestProgress?.videoId) {
      setResolved(null);
      return;
    }

    const vid = latestProgress.videoId;
    const fromCandidates = candidateVideos.find((v) => v.videoId === vid);
    const fromCache = fromCandidates || videoService.getCachedVideo(vid);

    if (fromCache) {
      if (fromCache.isShort || fromCache.isLive) {
        setResolved(null);
        return;
      }
      setResolved({
        videoId: vid,
        title: fromCache.title,
        thumbnailUrl: fromCache.thumbnailUrl,
        creatorName: fromCache.creatorDisplayName || fromCache.creatorUsername || 'Creator',
        duration: fromCache.duration || latestProgress.duration || 0,
        isShort: fromCache.isShort,
        isLive: fromCache.isLive,
        cachedVideo: fromCache,
      });
      return;
    }

    const fromHistory = historyItems.find((h) => h.videoId === vid);
    if (fromHistory) {
      setResolved({
        videoId: vid,
        title: fromHistory.title,
        thumbnailUrl: fromHistory.thumbnailUrl,
        creatorName: fromHistory.creatorDisplayName || fromHistory.creatorUsername || 'Creator',
        duration: latestProgress.duration || 0,
      });
    }

    let cancelled = false;
    videoService
      .getVideo(vid)
      .then((fetched) => {
        if (cancelled || !fetched) return;
        if (fetched.isShort || fetched.isLive) {
          setResolved(null);
          return;
        }
        setResolved({
          videoId: fetched.videoId,
          title: fetched.title,
          thumbnailUrl: fetched.thumbnailUrl,
          creatorName: fetched.creatorDisplayName || fetched.creatorUsername || 'Creator',
          duration: fetched.duration || latestProgress.duration || 0,
          isShort: fetched.isShort,
          isLive: fetched.isLive,
          cachedVideo: fetched,
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [latestProgress?.videoId, latestProgress?.duration, candidateVideos, historyItems]);

  if (!latestProgress || !resolved || resolved.isShort || resolved.isLive) {
    return null;
  }

  const effectiveDuration = resolved.duration || latestProgress.duration || 0;
  const percentWatched =
    effectiveDuration > 0
      ? Math.min(95, Math.max(4, Math.round((latestProgress.progressSeconds / effectiveDuration) * 100)))
      : 28;
  const remainingSeconds =
    effectiveDuration > latestProgress.progressSeconds
      ? Math.max(0, effectiveDuration - latestProgress.progressSeconds)
      : 0;

  const handleResume = (e?: React.MouseEvent) => {
    if (e && (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey)) return;
    if (e) e.preventDefault();
    if (resolved.cachedVideo) {
      videoService.cacheVideo(resolved.cachedVideo);
    }
    navigate('watch', resolved.videoId);
  };

  const handleStartOver = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (resolved.cachedVideo) {
      videoService.cacheVideo(resolved.cachedVideo);
    }
    playbackProgressService.clearProgress(resolved.videoId, currentUser?.uid);
    navigate('watch', resolved.videoId, { resume: '0' });
  };

  const handleDismiss = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    playbackProgressService.clearProgress(resolved.videoId, currentUser?.uid);
  };

  const cardBody = (
    <div
      className={`group relative flex items-stretch gap-3 sm:gap-3.5 rounded-xl border border-slate-200/85 dark:border-white/[0.08] bg-white dark:bg-[#17171a] hover:border-slate-300 dark:hover:border-white/[0.16] transition-colors p-2.5 sm:p-3 ${
        variant === 'home' ? 'max-w-2xl' : ''
      }`}
    >
      {/* Thumbnail with clean bottom progress indicator */}
      <a
        href={`/watch/${encodeURIComponent(resolved.videoId)}`}
        onClick={handleResume}
        className="relative w-32 sm:w-40 aspect-video rounded-lg overflow-hidden bg-slate-100 dark:bg-white/[0.06] shrink-0 block cursor-pointer"
      >
        {resolved.thumbnailUrl && !thumbFailed ? (
          <img
            src={resolved.thumbnailUrl}
            alt={resolved.title}
            referrerPolicy="no-referrer"
            loading="eager"
            draggable={false}
            onError={() => setThumbFailed(true)}
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200 select-none"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-slate-900 text-slate-400">
            <Film className="w-5 h-5" />
          </div>
        )}

        {/* Quiet center play hover cue */}
        <div className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/25 transition-colors pointer-events-none">
          <div className="w-8 h-8 rounded-full bg-black/75 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
          </div>
        </div>

        {/* Remaining or total duration */}
        <span className="absolute bottom-2 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-white text-[10px] font-semibold tabular-nums">
          {remainingSeconds > 0
            ? isHindi
              ? `${formatDuration(remainingSeconds)} शेष`
              : `${formatDuration(remainingSeconds)} left`
            : formatDuration(latestProgress.progressSeconds)}
        </span>

        {/* Thin authentic progress bar */}
        <progress
          value={percentWatched}
          max={100}
          aria-label="Watch progress"
          className="absolute bottom-0 inset-x-0 block w-full h-[3px] appearance-none overflow-hidden bg-white/25 [&::-webkit-progress-bar]:bg-white/25 [&::-webkit-progress-value]:bg-[#ff0000] [&::-moz-progress-bar]:bg-[#ff0000]"
        />
      </a>

      {/* Editorial text & controls */}
      <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
        <div className="min-w-0 pr-7">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
            <span className="font-semibold text-[#065fd4] dark:text-[#3ea6ff] whitespace-nowrap shrink-0">
              {isHindi ? 'देखना जारी रखें' : 'Continue watching'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums whitespace-nowrap shrink-0">
              {isHindi
                ? `${formatDuration(latestProgress.progressSeconds)} से`
                : `from ${formatDuration(latestProgress.progressSeconds)}`}
            </span>
          </div>

          <a
            href={`/watch/${encodeURIComponent(resolved.videoId)}`}
            onClick={handleResume}
            className="mt-1 block text-[13.5px] sm:text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2 group-hover:text-[#065fd4] dark:group-hover:text-[#3ea6ff] transition-colors cursor-pointer"
          >
            {resolved.title}
          </a>
        </div>

        <div className="mt-1.5 flex items-center justify-between gap-2 min-w-0">
          <span className="text-[12px] text-slate-500 dark:text-slate-400 truncate">
            {resolved.creatorName}
          </span>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleStartOver}
              className="min-h-[32px] sm:min-h-0 px-1 -mx-1 text-[11px] font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3 h-3 stroke-[2]" />
              <span>{isHindi ? 'शुरू से' : 'Start over'}</span>
            </button>
            <button
              type="button"
              onClick={handleResume}
              className="hidden sm:inline-flex items-center gap-1 text-[12px] font-semibold text-[#065fd4] dark:text-[#3ea6ff] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3 h-3 fill-current" />
              <span>{isHindi ? 'चलाएं' : 'Resume'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Subtle dismiss action with comfortable touch target */}
      <button
        type="button"
        onClick={handleDismiss}
        title={isHindi ? 'हटाएं' : 'Dismiss'}
        aria-label={isHindi ? 'हटाएं' : 'Dismiss resume card'}
        className="absolute top-1 right-1 min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px] rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] flex items-center justify-center transition-colors cursor-pointer"
      >
        <X className="w-4 h-4 stroke-[1.9]" />
      </button>
    </div>
  );

  if (variant === 'profile') {
    return (
      <section className={`px-4 pt-4 pb-4 border-b border-slate-200/70 dark:border-white/[0.08] ${className}`}>
        <h3 className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white mb-2.5">
          {isHindi ? 'आगे देखें' : 'Resume watching'}
        </h3>
        {cardBody}
      </section>
    );
  }

  return (
    <section aria-label={isHindi ? 'आगे देखें' : 'Continue watching'} className={className}>
      {cardBody}
    </section>
  );
};
