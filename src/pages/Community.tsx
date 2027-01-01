import React, { useState, useEffect, useRef, useCallback } from 'react';
import type { QueryDocumentSnapshot, DocumentData } from 'firebase/firestore';
import { CommunityPost } from '../types';
import { postService } from '../services/postService';
import { blockService } from '../services/blockService';
import { useApp } from '../context/AppContext';
import { PostCard } from '../components/community/PostCard';
import { CreatePostBox } from '../components/community/CreatePostBox';
import { useTranslation } from '../i18n';
import { MessageSquare, Image as ImageIcon, Video as VideoIcon, BarChart2, Loader2, RefreshCw } from 'lucide-react';

const PAGE_SIZE = 5;

const FILTER_OPTIONS: Array<{
  id: 'all' | 'video' | 'image' | 'poll';
  labelEn: string;
  labelHi: string;
}> = [
  { id: 'all', labelEn: 'All', labelHi: 'सभी' },
  { id: 'video', labelEn: 'Videos', labelHi: 'वीडियो' },
  { id: 'image', labelEn: 'Photos', labelHi: 'फ़ोटो' },
  { id: 'poll', labelEn: 'Polls', labelHi: 'पोल' },
];

export const CommunityPage: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { isHindi } = useTranslation();
  const { currentUser } = useApp();
  const initialCached = React.useMemo(
    () => postService.getCachedPostsPage({ pageSize: PAGE_SIZE, postType: 'all' }),
    []
  );
  const hasInitialCloudPosts = initialCached.isCloudBacked && initialCached.posts.length > 0;
  const [posts, setPosts] = useState<CommunityPost[]>(hasInitialCloudPosts ? initialCached.posts : []);
  const [loading, setLoading] = useState(!hasInitialCloudPosts);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(hasInitialCloudPosts ? initialCached.hasMore : false);
  const [filterType, setFilterType] = useState<'all' | 'video' | 'image' | 'poll'>('all');
  const [blockedUsersVersion, setBlockedUsersVersion] = useState(0);

  useEffect(() => {
    return blockService.subscribeBlockedUsers(() => setBlockedUsersVersion((v) => v + 1));
  }, []);

  const visiblePosts = React.useMemo(() => {
    const blocked = blockService.getBlockedIds(currentUser?.uid);
    if (blocked.size === 0) return posts;
    return posts.filter((p) => !p.authorId || !blocked.has(p.authorId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [posts, currentUser?.uid, blockedUsersVersion]);

  const cursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const localOffsetRef = useRef<number>(hasInitialCloudPosts ? initialCached.nextLocalOffset : 0);
  const requestSeqRef = useRef<number>(0);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const loadInitialPosts = useCallback(async (activeFilter: 'all' | 'video' | 'image' | 'poll' = filterType, options?: { forceSpinner?: boolean }) => {
    const seq = ++requestSeqRef.current;
    const cached = postService.getCachedPostsPage({
      pageSize: PAGE_SIZE,
      postType: activeFilter
    });
    const canUseCached = cached.isCloudBacked && cached.posts.length > 0 && !options?.forceSpinner;

    if (canUseCached) {
      setPosts(cached.posts);
      setHasMore(cached.hasMore);
      localOffsetRef.current = cached.nextLocalOffset;
      setLoading(false);
      setRefreshing(true);
    } else {
      setPosts([]);
      setHasMore(false);
      localOffsetRef.current = 0;
      setLoading(true);
      setRefreshing(false);
    }
    cursorRef.current = null;

    try {
      const page = await postService.getPostsPage({
        pageSize: PAGE_SIZE,
        cursor: null,
        localOffset: 0,
        postType: activeFilter
      });
      if (seq !== requestSeqRef.current) return;
      setPosts(prev => {
        if (
          prev.length === page.posts.length &&
          prev.length > 0 &&
          prev.every((p, idx) => p.postId === page.posts[idx]?.postId)
        ) {
          return page.posts.map((fresh, idx) => {
            const existing = prev[idx];
            if (
              existing.likesCount === fresh.likesCount &&
              existing.dislikesCount === fresh.dislikesCount &&
              existing.commentsCount === fresh.commentsCount &&
              existing.sharesCount === fresh.sharesCount &&
              existing.updatedAt === fresh.updatedAt
            ) {
              return existing;
            }
            return fresh;
          });
        }
        return page.posts;
      });
      cursorRef.current = page.cursor;
      localOffsetRef.current = page.nextLocalOffset;
      setHasMore(page.hasMore);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      console.error('Failed to load community posts:', err);
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [filterType]);

  const loadMorePosts = useCallback(async () => {
    if (loading || loadingMore || !hasMore) return;
    const seq = requestSeqRef.current;
    setLoadingMore(true);

    try {
      const page = await postService.getPostsPage({
        pageSize: PAGE_SIZE,
        cursor: cursorRef.current,
        localOffset: localOffsetRef.current,
        postType: filterType
      });
      if (seq !== requestSeqRef.current) return;

      setPosts(prev => {
        const seen = new Set(prev.map(p => p.postId));
        const nextPosts = page.posts.filter(p => !seen.has(p.postId));
        return [...prev, ...nextPosts];
      });
      cursorRef.current = page.cursor;
      localOffsetRef.current = page.nextLocalOffset;
      setHasMore(page.hasMore);
    } catch (err) {
      console.error('Failed to load more posts:', err);
    } finally {
      if (seq === requestSeqRef.current) {
        setLoadingMore(false);
      }
    }
  }, [loading, loadingMore, hasMore, filterType]);

  useEffect(() => {
    loadInitialPosts(filterType);
  }, [filterType, loadInitialPosts]);

  useEffect(() => {
    const handlePostCreated = (e: any) => {
      const newPost = e.detail?.post as CommunityPost | undefined;
      if (newPost) {
        if (filterType === 'all' || newPost.postType === filterType) {
          setPosts(prev => [newPost, ...prev.filter(p => p.postId !== newPost.postId)]);
        }
      } else {
        loadInitialPosts(filterType);
      }
    };

    const handlePostDeleted = (e: any) => {
      const deletedId = e.detail?.postId as string | undefined;
      if (deletedId) {
        setPosts(prev => prev.filter(p => p.postId !== deletedId));
      }
    };

    window.addEventListener('socialindia:post_created', handlePostCreated);
    window.addEventListener('socialindia:post_deleted', handlePostDeleted);
    return () => {
      window.removeEventListener('socialindia:post_created', handlePostCreated);
      window.removeEventListener('socialindia:post_deleted', handlePostDeleted);
    };
  }, [filterType, loadInitialPosts]);

  // Progressive infinite scroll: load next batch of 5 posts when sentinel enters viewport
  useEffect(() => {
    if (!hasMore || loading || loadingMore) return;
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadMorePosts();
        }
      },
      { rootMargin: '350px', threshold: 0.05 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, loading, loadingMore, loadMorePosts]);

  return (
    <div className={`max-w-[600px] mx-auto px-3 sm:px-4 ${embedded ? 'py-3 space-y-3' : 'py-4 sm:py-6 space-y-4'}`}>
      
      {/* Clean Editorial Header */}
      {!embedded && (
        <div className="flex items-center justify-between gap-4 px-0.5">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
              {isHindi ? 'एक्सप्लोर' : 'Explore'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isHindi ? 'फ़ोटो, वीडियो और पोस्ट के ज़रिए सबके साथ जुड़ें' : 'Photos, videos and updates from the community'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => loadInitialPosts(filterType)}
            disabled={loading || refreshing}
            className="h-9 w-9 flex items-center justify-center border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121215] hover:bg-slate-50 dark:hover:bg-slate-800/80 rounded-lg text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
            title={isHindi ? 'फ़ीड रीफ़्रेश करें' : 'Refresh Feed'}
            aria-label={isHindi ? 'फ़ीड रीफ़्रेश करें' : 'Refresh Feed'}
          >
            <RefreshCw className={`w-4 h-4 ${loading || refreshing ? 'animate-spin text-blue-600' : ''}`} />
          </button>
        </div>
      )}

      {/* Create Community Post Box */}
      <CreatePostBox />

      {/* Sticky Home-style Filter Chip Bar */}
      <div className={`si-filter-bar sticky ${embedded ? 'top-10 z-10' : 'top-0 z-20'} -mx-3 sm:-mx-4 px-3 sm:px-4 bg-white/95 dark:bg-[#0f0f0f]/95 backdrop-blur-md border-b border-[#e5e5e5] dark:border-[#262626] transition-colors`}>
        <div
          aria-label={isHindi ? 'एक्सप्लोर फ़िल्टर' : 'Explore filters'}
          data-no-scrollbar="true"
          className="flex items-center gap-2 overflow-x-auto scrollbar-none no-scrollbar py-2.5 scroll-smooth select-none"
        >
          {FILTER_OPTIONS.map((opt) => {
            const isSelected = filterType === opt.id;
            const label = isHindi ? opt.labelHi : opt.labelEn;
            const Icon =
              opt.id === 'video'
                ? VideoIcon
                : opt.id === 'image'
                  ? ImageIcon
                  : opt.id === 'poll'
                    ? BarChart2
                    : null;

            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  if (filterType !== opt.id) {
                    setFilterType(opt.id);
                  }
                }}
                className={`h-8 px-3.5 rounded-lg text-xs whitespace-nowrap transition-all duration-150 cursor-pointer select-none active:scale-95 shrink-0 flex items-center justify-center gap-1.5 border ${
                  isSelected
                    ? 'si-chip-active shadow-xs'
                    : 'si-chip-inactive'
                }`}
              >
                {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Posts List Feed */}
      {loading ? (
        <div className="space-y-4">
          {[...Array(3)].map((_, i) => (
            <div
              key={i}
              className="rounded-xl bg-white dark:bg-[#121215] border border-slate-200 dark:border-slate-800 p-4 space-y-3 animate-pulse"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-slate-200 dark:bg-[#23232a] shrink-0" />
                <div className="space-y-1.5 flex-1">
                  <div className="h-3.5 w-32 rounded bg-slate-200 dark:bg-[#23232a]" />
                  <div className="h-2.5 w-20 rounded bg-slate-100 dark:bg-[#1c1c22]" />
                </div>
              </div>
              <div className="space-y-2">
                <div className="h-3 w-full rounded bg-slate-100 dark:bg-[#1c1c22]" />
                <div className="h-3 w-4/5 rounded bg-slate-100 dark:bg-[#1c1c22]" />
              </div>
              <div className="h-44 w-full rounded-lg bg-slate-100 dark:bg-[#1c1c22]" />
            </div>
          ))}
        </div>
      ) : visiblePosts.length === 0 ? (
        <div className="py-16 text-center text-slate-400 space-y-3 bg-white dark:bg-[#121215] rounded-xl border border-slate-200 dark:border-slate-800 px-4">
          <MessageSquare className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            {isHindi ? 'अभी कोई पोस्ट उपलब्ध नहीं है' : 'No posts in this category yet'}
          </p>
          <p className="text-xs text-slate-500 max-w-xs mx-auto">
            {isHindi ? 'ऊपर दिए गए बॉक्स से अपनी पहली कम्युनिटी पोस्ट प्रकाशित करें!' : 'Publish the first post from the composer above.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visiblePosts.map((post) => (
            <PostCard
              key={post.postId}
              post={post}
              showFollowButton
              onPostDeleted={() => {
                setPosts(prev => prev.filter(p => p.postId !== post.postId));
              }}
            />
          ))}

          {/* Sentinel for infinite scroll */}
          <div ref={sentinelRef} className="h-2 w-full pointer-events-none" />

          {hasMore && (
            <div className="flex justify-center pt-2 pb-4">
              {loadingMore ? (
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400 py-2">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                  <span>{isHindi ? 'और पोस्ट लोड हो रहे हैं...' : 'Loading more posts...'}</span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={loadMorePosts}
                  className="px-5 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121215] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer transition-colors"
                >
                  {isHindi ? 'और पोस्ट देखें' : 'Load more posts'}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
