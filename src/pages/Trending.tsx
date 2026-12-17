import React, { useState, useEffect, useRef } from 'react';
import { videoService } from '../services/videoService';
import { Video } from '../types';
import { VideoGrid } from '../components/VideoGrid';
import { Flame } from 'lucide-react';
import { useTranslation } from '../i18n';

const rankTrending = (list: Video[]): Video[] => {
  return [...list]
    .filter(v => v && !v.isShort)
    .sort((a, b) => {
      const rankA = (a.viewsCount || 0) * 1.5 + (a.likesCount || 0) * 3;
      const rankB = (b.viewsCount || 0) * 1.5 + (b.likesCount || 0) * 3;
      return rankB - rankA;
    });
};

let persistentTrendingVideos: Video[] = [];
let persistentTrendingLastDoc: any = null;
let persistentTrendingHasMore = true;
let hasLoadedTrendingOnce = false;

interface TrendingProps {
  embedded?: boolean;
  refreshSignal?: number;
}

export const Trending: React.FC<TrendingProps> = ({ embedded = false, refreshSignal = 0 }) => {
  const { t, isHindi } = useTranslation();

  const initialCached = videoService.getCachedVideos({ isShort: false });
  const [videos, setVideos] = useState<Video[]>(() => {
    if (persistentTrendingVideos.length > 0) {
      return persistentTrendingVideos;
    }
    if (initialCached.length > 0) {
      const ranked = rankTrending(initialCached);
      persistentTrendingVideos = ranked;
      return ranked;
    }
    return [];
  });
  const [loading, setLoading] = useState<boolean>(() => {
    if (persistentTrendingVideos.length > 0 || initialCached.length > 0) return false;
    return true;
  });
  const [hasMore, setHasMore] = useState<boolean>(() => persistentTrendingHasMore);
  const [loadingMore, setLoadingMore] = useState(false);
  const lastDocRef = useRef<any>(persistentTrendingLastDoc);
  const isFetchingMoreRef = useRef(false);
  const lastHandledRefreshRef = useRef<number>(refreshSignal);

  useEffect(() => {
    const isManualRefresh = refreshSignal !== lastHandledRefreshRef.current;
    lastHandledRefreshRef.current = refreshSignal;

    if (!isManualRefresh && hasLoadedTrendingOnce && persistentTrendingVideos.length > 0) {
      setLoading(false);
      return;
    }

    let isMounted = true;
    const fetchTrendingVideos = async () => {
      const hadCache = !isManualRefresh && persistentTrendingVideos.length > 0;
      if (!hadCache) setLoading(true);

      try {
        const page = await videoService.getVideosPage({ isShort: false, limit: 60 });
        if (!isMounted) return;

        lastDocRef.current = page.lastDoc;
        persistentTrendingLastDoc = page.lastDoc;
        persistentTrendingHasMore = page.hasMore;
        setHasMore(page.hasMore);

        const rankedPage = rankTrending(page.videos);
        if (hadCache && persistentTrendingVideos.length > 0) {
          // Silently append unseen videos without jarring UI jump
          const existingIds = new Set(persistentTrendingVideos.map(v => v.videoId));
          const unseen = rankedPage.filter(v => !existingIds.has(v.videoId));
          if (unseen.length > 0) {
            const merged = [...persistentTrendingVideos, ...unseen];
            persistentTrendingVideos = merged;
            setVideos(merged);
          }
        } else {
          persistentTrendingVideos = rankedPage;
          setVideos(rankedPage);
        }
        hasLoadedTrendingOnce = true;
      } catch (err) {
        console.error(err);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchTrendingVideos();
    return () => { isMounted = false; };
  }, [refreshSignal]);

  const handleLoadMore = async () => {
    if (isFetchingMoreRef.current || !hasMore) return;
    isFetchingMoreRef.current = true;
    setLoadingMore(true);

    try {
      const page = await videoService.getVideosPage({
        isShort: false,
        limit: 60,
        afterDoc: lastDocRef.current
      });
      lastDocRef.current = page.lastDoc;
      persistentTrendingLastDoc = page.lastDoc;
      persistentTrendingHasMore = page.hasMore;
      setHasMore(page.hasMore);

      const rankedBatch = rankTrending(page.videos);
      if (rankedBatch.length > 0) {
        setVideos(prev => {
          const existingIds = new Set(prev.map(v => v.videoId));
          const fresh = rankedBatch.filter(v => !existingIds.has(v.videoId));
          const updated = [...prev, ...fresh];
          persistentTrendingVideos = updated;
          return updated;
        });
      }
    } catch (err) {
      console.warn('Could not load more trending videos:', err);
    } finally {
      isFetchingMoreRef.current = false;
      setLoadingMore(false);
    }
  };

  return (
    <div className={embedded ? 'px-0 py-3 sm:p-4 md:p-6 space-y-4 sm:space-y-6 max-w-7xl mx-auto' : 'p-4 md:p-6 space-y-6 max-w-7xl mx-auto'}>
      
      {/* Title Header (Full page only; embedded mobile tab already shows active Trending tab) */}
      {!embedded && (
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/40 text-rose-500 flex items-center justify-center shrink-0">
            <Flame className="w-4 h-4 fill-rose-500 text-rose-500" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base md:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight truncate">
              {t('trending_title', 'Trending Now')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {isHindi
                ? 'आज भारत भर में सबसे लोकप्रिय वीडियो'
                : 'Most watched and popular videos across India today'}
            </p>
          </div>
        </div>
      )}

      {/* Video Feed */}
      <VideoGrid 
        videos={videos} 
        loading={loading} 
        skeletonCount={6}
        priorityCount={3}
        fullBleedMobile={embedded}
        gridColsClass={embedded ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-y-4 sm:gap-6' : undefined}
        hideNotInterested={true}
        emptyHeading={isHindi ? 'कोई ट्रेंडिंग वीडियो नहीं' : 'No trending videos yet'}
        emptyMessage={isHindi ? 'अभी कोई ट्रेंडिंग वीडियो उपलब्ध नहीं है।' : 'No trending video entries calculated yet.'}
      />

      {/* Load More Trending Videos */}
      {!loading && hasMore && (
        <div className="pt-2 pb-6 flex justify-center px-3.5 sm:px-0">
          <button
            type="button"
            onClick={handleLoadMore}
            disabled={loadingMore}
            className="px-5 py-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer disabled:opacity-60"
          >
            {loadingMore
              ? (isHindi ? 'लोड हो रहा है...' : 'Loading...')
              : (isHindi ? 'और ट्रेंडिंग वीडियो देखें' : 'Load more trending videos')}
          </button>
        </div>
      )}
    </div>
  );
};
