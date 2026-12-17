import React, { useState, useEffect, useMemo } from 'react';
import { Video } from '../../types';
import { adminService } from '../../services/adminService';
import { videoService } from '../../services/videoService';
import { db } from '../../firebase';
import { doc, getDoc, collection, getDocs } from 'firebase/firestore';
import { safeCopyToClipboard } from '../../utils/safeStorage';
import { 
  Database, 
  Search, 
  RefreshCw, 
  Edit3, 
  Check, 
  X, 
  ExternalLink, 
  Copy, 
  Eye, 
  ThumbsUp, 
  MessageSquare, 
  Share2, 
  Film, 
  Smartphone, 
  Sparkles, 
  Flame, 
  AlertCircle, 
  CheckCircle2, 
  Lock, 
  Globe, 
  TrendingUp, 
  Plus, 
  SlidersHorizontal,
  FileCode2,
  Play
} from 'lucide-react';
import { formatViews, formatDuration, formatTimeAgo, getInitials } from '../../utils/videoUtils';
import { useRouter } from '../../hooks/useRouter';

interface Props {
  addToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  onRefreshParentVideos?: () => void;
}

export const FirebaseVideoEditor: React.FC<Props> = ({ addToast, onRefreshParentVideos }) => {
  const { navigate } = useRouter();

  const [videos, setVideos] = useState<Video[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'video' | 'short' | 'high_views' | 'low_views' | 'high_likes'>('all');
  
  // Direct Document ID Lookup
  const [docIdInput, setDocIdInput] = useState('');
  const [isSearchingDocId, setIsSearchingDocId] = useState(false);

  // Active editing modal state
  const [editingVideo, setEditingVideo] = useState<Video | null>(null);
  const [formViews, setFormViews] = useState<number>(0);
  const [formLikes, setFormLikes] = useState<number>(0);
  const [formComments, setFormComments] = useState<number>(0);
  const [formShares, setFormShares] = useState<number>(0);
  const [formTitle, setFormTitle] = useState('');
  const [formThumbnailUrl, setFormThumbnailUrl] = useState('');
  const [formCategory, setFormCategory] = useState('Entertainment');
  const [formVisibility, setFormVisibility] = useState<Video['visibility']>('public');
  const [formStatus, setFormStatus] = useState<Video['status']>('published');
  const [formIsShort, setFormIsShort] = useState(false);
  const [formDescription, setFormDescription] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [quickBoostingId, setQuickBoostingId] = useState<string | null>(null);

  // Fetch all videos directly from Firestore
  const loadVideosFromFirestore = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);

    try {
      const snap = await getDocs(collection(db, 'videos'));
      const list = snap.docs.map(d => ({ ...(d.data() as Video), videoId: d.id }));
      setVideos(list);
      if (isManual) {
        addToast(`Synced ${list.length} videos live from Firebase Firestore!`, 'success');
        if (onRefreshParentVideos) onRefreshParentVideos();
      }
    } catch (err: any) {
      console.error('Failed to fetch videos from Firestore:', err);
      addToast(`Error loading from Firestore: ${err?.message || 'Permission or network error'}`, 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadVideosFromFirestore();
  }, []);

  // Quick direct ID search
  const handleLookupDocId = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = docIdInput.trim();
    if (!id) return;

    setIsSearchingDocId(true);
    try {
      const snap = await getDoc(doc(db, 'videos', id));
      if (snap.exists()) {
        const found = { ...(snap.data() as Video), videoId: snap.id };
        openEditModal(found);
        addToast(`Document "${id}" loaded from Firestore!`, 'success');
      } else {
        addToast(`Document ID "${id}" not found in "videos" collection.`, 'error');
      }
    } catch (err: any) {
      addToast(`Lookup failed: ${err.message}`, 'error');
    } finally {
      setIsSearchingDocId(false);
    }
  };

  // Open edit modal and populate fields
  const openEditModal = (video: Video) => {
    setEditingVideo(video);
    setFormViews(video.viewsCount || 0);
    setFormLikes(video.likesCount || 0);
    setFormComments(video.commentsCount || 0);
    setFormShares(video.sharesCount || 0);
    setFormTitle(video.title || '');
    setFormThumbnailUrl(video.thumbnailUrl || '');
    setFormCategory(video.category || 'Entertainment');
    setFormVisibility(video.visibility || 'public');
    setFormStatus(video.status || 'published');
    setFormIsShort(Boolean(video.isShort));
    setFormDescription(video.description || '');
  };

  // Quick 1-click Boost directly in Firestore
  const handleQuickBoost = async (videoId: string, field: 'views' | 'likes', amount: number) => {
    setQuickBoostingId(videoId);
    try {
      const target = videos.find(v => v.videoId === videoId);
      if (!target) return;

      const currentVal = field === 'views' ? (target.viewsCount || 0) : (target.likesCount || 0);
      const newVal = Math.max(0, currentVal + amount);

      await adminService.updateVideoDetails(videoId, {
        [field === 'views' ? 'viewsCount' : 'likesCount']: newVal
      });

      // Update local state instantly
      setVideos(prev => prev.map(v => v.videoId === videoId ? {
        ...v,
        [field === 'views' ? 'viewsCount' : 'likesCount']: newVal
      } : v));

      addToast(`Updated Firestore! +${amount.toLocaleString()} ${field} added to "${target.title.slice(0, 25)}..."`, 'success');
      if (onRefreshParentVideos) onRefreshParentVideos();
    } catch (err: any) {
      console.error(err);
      addToast(`Boost failed: ${err?.message || 'Database error'}`, 'error');
    } finally {
      setQuickBoostingId(null);
    }
  };

  // Save full edits to Firestore
  const handleSaveToFirestore = async () => {
    if (!editingVideo) return;
    setIsSaving(true);

    try {
      await adminService.updateVideoDetails(editingVideo.videoId, {
        viewsCount: formViews,
        likesCount: formLikes,
        commentsCount: formComments,
        sharesCount: formShares,
        title: formTitle,
        thumbnailUrl: formThumbnailUrl,
        category: formCategory,
        visibility: formVisibility,
        status: formStatus,
        isShort: formIsShort,
        description: formDescription
      });

      // Update local list
      setVideos(prev => prev.map(v => v.videoId === editingVideo.videoId ? {
        ...v,
        viewsCount: formViews,
        likesCount: formLikes,
        commentsCount: formComments,
        sharesCount: formShares,
        title: formTitle,
        thumbnailUrl: formThumbnailUrl,
        category: formCategory,
        visibility: formVisibility,
        status: formStatus,
        isShort: formIsShort,
        description: formDescription
      } : v));

      addToast(`✅ Real changes saved to Firestore! Views: ${formViews.toLocaleString()}, Likes: ${formLikes.toLocaleString()}`, 'success');
      setEditingVideo(null);
      if (onRefreshParentVideos) onRefreshParentVideos();
    } catch (err: any) {
      console.error('Failed to save to Firestore:', err);
      addToast(`Save failed: ${err?.message || 'Failed to update document'}`, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  // Filtered and searched videos
  const filteredVideos = useMemo(() => {
    let result = [...videos];

    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      result = result.filter(v => 
        (v.title || '').toLowerCase().includes(q) ||
        (v.videoId || '').toLowerCase().includes(q) ||
        (v.creatorUsername || '').toLowerCase().includes(q) ||
        (v.creatorDisplayName || '').toLowerCase().includes(q) ||
        (v.category || '').toLowerCase().includes(q)
      );
    }

    if (filterType === 'short') {
      result = result.filter(v => v.isShort);
    } else if (filterType === 'video') {
      result = result.filter(v => !v.isShort);
    } else if (filterType === 'high_views') {
      result = result.filter(v => (v.viewsCount || 0) >= 10000);
      result.sort((a, b) => (b.viewsCount || 0) - (a.viewsCount || 0));
    } else if (filterType === 'low_views') {
      result = result.filter(v => (v.viewsCount || 0) < 1000);
      result.sort((a, b) => (a.viewsCount || 0) - (b.viewsCount || 0));
    } else if (filterType === 'high_likes') {
      result.sort((a, b) => (b.likesCount || 0) - (a.likesCount || 0));
    }

    return result;
  }, [videos, searchTerm, filterType]);

  // Platform statistics
  const totalViews = useMemo(() => videos.reduce((acc, v) => acc + (v.viewsCount || 0), 0), [videos]);
  const totalLikes = useMemo(() => videos.reduce((acc, v) => acc + (v.likesCount || 0), 0), [videos]);
  const totalShorts = useMemo(() => videos.filter(v => v.isShort).length, [videos]);

  const copyToClipboard = (text: string, label: string) => {
    void safeCopyToClipboard(text);
    addToast(`${label} copied to clipboard!`, 'info');
  };

  return (
    <div className="space-y-5">
      {/* Top Console Tool Header & KPI Strip */}
      <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400 border border-amber-200/70 dark:border-amber-900/50">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Firebase Video Editor
                </h2>
                <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  Firestore Direct Sync
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
                Directly update live video metrics (views, likes, comments, shares), titles, thumbnails, and visibility inside Firestore.
              </p>
            </div>
          </div>
        </div>

        {/* Hairline 4-Column Metric Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 dark:divide-slate-800">
          <div className="p-4">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">Total Videos</span>
            <span className="mt-1 text-xl font-semibold tabular-nums font-mono text-slate-900 dark:text-slate-100 block">{videos.length.toLocaleString()}</span>
          </div>
          <div className="p-4">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">Clips Count</span>
            <span className="mt-1 text-xl font-semibold tabular-nums font-mono text-slate-900 dark:text-slate-100 block">{totalShorts.toLocaleString()}</span>
          </div>
          <div className="p-4">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">Platform Views</span>
            <span className="mt-1 text-xl font-semibold tabular-nums font-mono text-blue-600 dark:text-blue-400 block">{formatViews(totalViews)}</span>
          </div>
          <div className="p-4">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">Platform Likes</span>
            <span className="mt-1 text-xl font-semibold tabular-nums font-mono text-slate-900 dark:text-slate-100 block">{totalLikes.toLocaleString()}</span>
          </div>
        </div>
      </div>

      {/* Control Strip & Search */}
      <div className="bg-white dark:bg-[#111318] p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Main search bar */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input 
              type="text"
              placeholder="Search by title, video ID, creator username, or category..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-9 pl-9 pr-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium focus:outline-none focus:border-blue-500 text-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Direct Doc ID Fetch Bar */}
          <form onSubmit={handleLookupDocId} className="flex flex-wrap items-center gap-2">
            <input 
              type="text"
              placeholder="Direct Firestore ID..."
              value={docIdInput}
              onChange={(e) => setDocIdInput(e.target.value)}
              className="w-48 sm:w-52 h-9 px-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono focus:outline-none focus:border-blue-500 text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={isSearchingDocId || !docIdInput.trim()}
              className="h-9 px-3.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5"
            >
              {isSearchingDocId ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Database className="w-3.5 h-3.5" />}
              <span>Fetch Doc</span>
            </button>

            {/* Sync Firestore button */}
            <button
              type="button"
              onClick={() => loadVideosFromFirestore(true)}
              disabled={refreshing}
              className="h-9 px-3.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5"
              title="Pull fresh snapshots directly from Firestore"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-blue-600' : ''}`} />
              <span className="hidden sm:inline">Sync Live</span>
            </button>
          </form>
        </div>

        {/* Segmented Filter Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-slate-900 p-1 rounded-lg">
            {([
              { id: 'all', label: `All (${videos.length})` },
              { id: 'video', label: `Videos (${videos.length - totalShorts})` },
              { id: 'short', label: `Clips (${totalShorts})` },
              { id: 'high_views', label: '10k+ Views' },
              { id: 'low_views', label: '<1k Views' },
              { id: 'high_likes', label: 'Top Liked' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterType(tab.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  filterType === tab.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
            Showing {filteredVideos.length} matching documents
          </span>
        </div>
      </div>

      {/* Videos List */}
      {loading ? (
        <div className="py-20 text-center space-y-3">
          <RefreshCw className="w-6 h-6 animate-spin text-blue-600 mx-auto" />
          <p className="text-xs font-medium text-slate-500">Loading videos from Firebase Firestore...</p>
        </div>
      ) : filteredVideos.length === 0 ? (
        <div className="bg-white dark:bg-[#111318] p-12 text-center rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
          <Database className="w-8 h-8 text-slate-400 mx-auto" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">No videos matched</h3>
          <p className="text-xs text-slate-500">Try adjusting your search query or reset filter to All.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {filteredVideos.map((video) => (
            <div 
              key={video.videoId}
              className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-xl p-4 transition-colors flex flex-col md:flex-row gap-4 items-start md:items-center justify-between"
            >
              {/* Left: Thumbnail & Main Info */}
              <div className="flex items-start gap-3.5 min-w-0 flex-1">
                {/* Thumbnail */}
                <div 
                  onClick={() => openEditModal(video)}
                  className="relative w-28 sm:w-32 aspect-video shrink-0 rounded-lg overflow-hidden bg-slate-900 cursor-pointer group border border-slate-200/70 dark:border-slate-800 flex items-center justify-center"
                >
                  {video.thumbnailUrl ? (
                    <img 
                      src={video.thumbnailUrl} 
                      alt={video.title} 
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                    />
                  ) : (
                    <Film className="w-5 h-5 text-slate-500" />
                  )}
                  <div className="absolute inset-0 bg-black/40 transition-opacity flex items-center justify-center opacity-0 group-hover:opacity-100">
                    <Edit3 className="w-5 h-5 text-white" />
                  </div>
                  {video.isShort ? (
                    <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-semibold">
                      Clip
                    </span>
                  ) : (
                    <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/80 text-white text-[10px] font-mono tabular-nums">
                      {formatDuration(video.duration)}
                    </span>
                  )}
                </div>

                {/* Details */}
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      {video.category || 'General'}
                    </span>
                    <span className={`px-2 py-0.5 rounded text-[11px] font-medium capitalize ${
                      video.visibility === 'public' 
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' 
                        : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                    }`}>
                      {video.visibility || 'public'}
                    </span>
                    <button
                      onClick={() => copyToClipboard(video.videoId, 'Video ID')}
                      className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                      title="Click to copy Firestore Document ID"
                    >
                      <span>{video.videoId.slice(0, 14)}...</span>
                      <Copy className="w-3 h-3" />
                    </button>
                  </div>

                  <h4 
                    onClick={() => openEditModal(video)}
                    className="text-sm font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer line-clamp-1"
                    title={video.title}
                  >
                    {video.title}
                  </h4>

                  <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <span>@{video.creatorUsername}</span>
                    <span>•</span>
                    <span>{formatTimeAgo(video.createdAt)}</span>
                  </p>

                  {/* Live Firestore metrics tags */}
                  <div className="flex flex-wrap items-center gap-4 pt-1 text-xs tabular-nums">
                    <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                      <Eye className="w-3.5 h-3.5 text-blue-500" />
                      <strong className="font-mono font-semibold text-slate-900 dark:text-slate-100">{(video.viewsCount || 0).toLocaleString()}</strong> views
                    </span>

                    <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                      <ThumbsUp className="w-3.5 h-3.5 text-rose-500" />
                      <strong className="font-mono font-semibold text-slate-900 dark:text-slate-100">{(video.likesCount || 0).toLocaleString()}</strong> likes
                    </span>

                    <span className="hidden sm:inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                      <MessageSquare className="w-3.5 h-3.5 text-emerald-500" />
                      <strong className="font-mono font-semibold text-slate-900 dark:text-slate-100">{(video.commentsCount || 0).toLocaleString()}</strong>
                    </span>
                  </div>
                </div>
              </div>

              {/* Right: Quick Boost Actions & Full Edit Button */}
              <div className="flex flex-wrap md:flex-col lg:flex-row items-center gap-1.5 w-full md:w-auto shrink-0 pt-3 md:pt-0 border-t md:border-t-0 border-slate-100 dark:border-slate-800">
                {/* Quick Views Boosters */}
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => handleQuickBoost(video.videoId, 'views', 500)}
                    disabled={quickBoostingId === video.videoId}
                    className="h-8 px-2.5 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/40 dark:hover:bg-blue-900/40 text-blue-700 dark:text-blue-300 rounded-lg text-xs font-medium tabular-nums transition-colors cursor-pointer border border-blue-200/70 dark:border-blue-900/50"
                    title="Add 500 views directly in Firestore"
                  >
                    +500 Views
                  </button>
                  <button
                    onClick={() => handleQuickBoost(video.videoId, 'views', 1000)}
                    disabled={quickBoostingId === video.videoId}
                    className="h-8 px-2.5 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/40 dark:hover:bg-blue-900/40 text-blue-700 dark:text-blue-300 rounded-lg text-xs font-medium tabular-nums transition-colors cursor-pointer border border-blue-200/70 dark:border-blue-900/50"
                    title="Add 1,000 views directly in Firestore"
                  >
                    +1K Views
                  </button>
                </div>

                {/* Quick Likes Boosters */}
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => handleQuickBoost(video.videoId, 'likes', 100)}
                    disabled={quickBoostingId === video.videoId}
                    className="h-8 px-2.5 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/40 text-rose-700 dark:text-rose-300 rounded-lg text-xs font-medium tabular-nums transition-colors cursor-pointer border border-rose-200/70 dark:border-rose-900/50"
                    title="Add 100 likes directly in Firestore"
                  >
                    +100 Likes
                  </button>
                  <button
                    onClick={() => handleQuickBoost(video.videoId, 'likes', 500)}
                    disabled={quickBoostingId === video.videoId}
                    className="h-8 px-2.5 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/40 text-rose-700 dark:text-rose-300 rounded-lg text-xs font-medium tabular-nums transition-colors cursor-pointer border border-rose-200/70 dark:border-rose-900/50"
                    title="Add 500 likes directly in Firestore"
                  >
                    +500 Likes
                  </button>
                </div>

                {/* Primary Edit Button */}
                <button
                  onClick={() => openEditModal(video)}
                  className="h-8 px-3.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ml-auto md:ml-0"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit Doc</span>
                </button>

                {/* Watch video link */}
                <button
                  onClick={() => video.isShort ? navigate('shorts') : navigate('watch', undefined, { v: video.videoId })}
                  className="h-8 w-8 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  title="Watch on SocialIndia"
                >
                  <ExternalLink className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* FULL FIRESTORE DOCUMENT EDIT MODAL */}
      {editingVideo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-3xl max-h-[92vh] overflow-y-auto flex flex-col">
            
            {/* Modal Header */}
            <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between sticky top-0 bg-white dark:bg-[#111318] z-10">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 rounded-lg">
                  <Database className="w-4.5 h-4.5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2 flex-wrap">
                    Firestore Video Editor
                    <span className="text-[11px] font-mono font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-2 py-0.5 rounded">
                      videos/{editingVideo.videoId}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500">Edit live document fields. Changes persist immediately to Firestore.</p>
                </div>
              </div>

              <button
                onClick={() => setEditingVideo(null)}
                className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-5 flex-1">
              
              {/* Thumbnail & Video Header Preview */}
              <div className="flex flex-col sm:flex-row gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800">
                <div className="w-full sm:w-44 aspect-video rounded-lg overflow-hidden bg-slate-900 shrink-0 relative flex items-center justify-center">
                  {(formThumbnailUrl || editingVideo.thumbnailUrl) ? (
                    <img 
                      src={formThumbnailUrl || editingVideo.thumbnailUrl} 
                      alt="Preview" 
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                    />
                  ) : (
                    <Film className="w-6 h-6 text-slate-500" />
                  )}
                  <div className="absolute bottom-1 right-1 bg-black/80 text-white text-[10px] font-mono px-1.5 py-0.5 rounded">
                    {formIsShort ? 'CLIP' : formatDuration(editingVideo.duration)}
                  </div>
                </div>

                <div className="space-y-1 min-w-0 flex-1">
                  <span className="text-[11px] font-medium text-slate-400 block">Live Preview</span>
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 line-clamp-2">
                    {formTitle || editingVideo.title}
                  </h4>
                  <p className="text-xs text-slate-500">
                    @{editingVideo.creatorUsername} ({editingVideo.creatorDisplayName})
                  </p>
                  <p className="text-[11px] text-slate-400 font-mono">
                    Created: {new Date(editingVideo.createdAt).toLocaleString()}
                  </p>
                </div>
              </div>

              {/* 1. VIEWS COUNT EDITOR */}
              <div className="bg-slate-50/80 dark:bg-[#1b1c20] p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black uppercase text-blue-600 dark:text-blue-400 tracking-wider flex items-center gap-1.5">
                    <Eye className="w-4 h-4" />
                    <span>Views Count (viewsCount)</span>
                  </label>
                  <span className="text-xs font-mono font-bold text-slate-500">
                    Current: {(editingVideo.viewsCount || 0).toLocaleString()}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <input 
                    type="number"
                    min="0"
                    step="1"
                    value={formViews}
                    onChange={(e) => setFormViews(Math.max(0, parseInt(e.target.value) || 0))}
                    className="w-full px-4 py-2.5 bg-white dark:bg-[#25262b] border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-black text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                  />
                  <span className="text-xs font-bold text-slate-400 shrink-0">
                    ≈ {formatViews(formViews)}
                  </span>
                </div>

                {/* Quick Preset / Add Buttons */}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <span className="text-[10px] font-bold text-slate-400 self-center mr-1">Quick Add:</span>
                  {[+100, +500, +1000, +5000, +10000, +50000].map(add => (
                    <button
                      key={add}
                      type="button"
                      onClick={() => setFormViews(v => Math.max(0, v + add))}
                      className="px-2.5 py-1 bg-blue-100 hover:bg-blue-200 dark:bg-blue-950/60 dark:hover:bg-blue-900 text-blue-700 dark:text-blue-300 text-[10px] font-black rounded-lg cursor-pointer transition-colors"
                    >
                      +{add >= 1000 ? `${add / 1000}K` : add}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setFormViews(0)}
                    className="px-2 py-1 bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 text-[10px] font-bold rounded-lg cursor-pointer ml-auto"
                  >
                    Reset (0)
                  </button>
                </div>
              </div>

              {/* 2. LIKES COUNT EDITOR */}
              <div className="bg-slate-50/80 dark:bg-slate-900/50 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                    <ThumbsUp className="w-4 h-4" />
                    <span>Likes Count (likesCount)</span>
                  </label>
                  <span className="text-xs font-mono text-slate-500 tabular-nums">
                    Current: {(editingVideo.likesCount || 0).toLocaleString()}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <input 
                    type="number"
                    min="0"
                    step="1"
                    value={formLikes}
                    onChange={(e) => setFormLikes(Math.max(0, parseInt(e.target.value) || 0))}
                    className="w-full px-3.5 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                  />
                  <span className="text-xs font-medium text-slate-400 shrink-0 tabular-nums">
                    {formLikes.toLocaleString()} likes
                  </span>
                </div>

                {/* Quick Add Buttons */}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <span className="text-[11px] font-medium text-slate-400 self-center mr-1">Quick Add:</span>
                  {[+20, +50, +100, +500, +1000, +5000].map(add => (
                    <button
                      key={add}
                      type="button"
                      onClick={() => setFormLikes(l => Math.max(0, l + add))}
                      className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 text-[11px] font-medium rounded-md cursor-pointer transition-colors"
                    >
                      +{add >= 1000 ? `${add / 1000}K` : add}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setFormLikes(0)}
                    className="px-2 py-1 bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 text-[11px] font-medium rounded-md cursor-pointer ml-auto"
                  >
                    Reset (0)
                  </button>
                </div>
              </div>

              {/* 3. COMMENTS & SHARES METRICS */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Comments Count</label>
                  <input 
                    type="number"
                    min="0"
                    value={formComments}
                    onChange={(e) => setFormComments(Math.max(0, parseInt(e.target.value) || 0))}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#202124] border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Shares Count</label>
                  <input 
                    type="number"
                    min="0"
                    value={formShares}
                    onChange={(e) => setFormShares(Math.max(0, parseInt(e.target.value) || 0))}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#202124] border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {/* 4. TITLE & THUMBNAIL URL */}
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Video Title (title)</label>
                  <input 
                    type="text"
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#202124] border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Thumbnail Image URL (thumbnailUrl)</label>
                  <input 
                    type="text"
                    value={formThumbnailUrl}
                    onChange={(e) => setFormThumbnailUrl(e.target.value)}
                    placeholder="https://example.com/thumbnail.jpg"
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#202124] border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono font-medium focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {/* 5. CATEGORY, VISIBILITY, FORMAT & STATUS */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Category</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#202124] border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold focus:outline-none focus:border-amber-500"
                  >
                    <option value="Entertainment">Entertainment</option>
                    <option value="Music">Music</option>
                    <option value="Gaming">Gaming</option>
                    <option value="Comedy">Comedy</option>
                    <option value="News & Politics">News & Politics</option>
                    <option value="Education">Education</option>
                    <option value="Tech & Gadgets">Tech & Gadgets</option>
                    <option value="Vlog & Lifestyle">Vlog & Lifestyle</option>
                    <option value="Sports">Sports</option>
                    <option value="Film & Animation">Film & Animation</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Visibility</label>
                  <select
                    value={formVisibility}
                    onChange={(e) => setFormVisibility(e.target.value as any)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#202124] border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold focus:outline-none focus:border-amber-500"
                  >
                    <option value="public">Public (Visible to All)</option>
                    <option value="unlisted">Unlisted (Link Only)</option>
                    <option value="private">Private (Only Creator)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Video Format Type</label>
                  <div className="flex items-center gap-1.5 pt-0.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setFormIsShort(false)}
                      className={`flex-1 py-1.5 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        !formIsShort 
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white' 
                          : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      <Film className="w-3.5 h-3.5" />
                      <span>Video</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormIsShort(true)}
                      className={`flex-1 py-1.5 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        formIsShort 
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white' 
                          : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>Clip</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* 6. CHANGES DIFF SUMMARY */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-xs space-y-1.5">
                <span className="font-semibold text-slate-700 dark:text-slate-200 block text-xs">
                  Firestore Commit Preview
                </span>
                <div className="grid grid-cols-2 gap-2 font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                  <div>
                    Views: {(editingVideo.viewsCount || 0).toLocaleString()} → <strong>{formViews.toLocaleString()}</strong> ({formViews - (editingVideo.viewsCount || 0) >= 0 ? `+${(formViews - (editingVideo.viewsCount || 0)).toLocaleString()}` : (formViews - (editingVideo.viewsCount || 0)).toLocaleString()})
                  </div>
                  <div>
                    Likes: {(editingVideo.likesCount || 0).toLocaleString()} → <strong>{formLikes.toLocaleString()}</strong> ({formLikes - (editingVideo.likesCount || 0) >= 0 ? `+${(formLikes - (editingVideo.likesCount || 0)).toLocaleString()}` : (formLikes - (editingVideo.likesCount || 0)).toLocaleString()})
                  </div>
                </div>
              </div>

            </div>

            {/* Modal Footer */}
            <div className="p-4 sm:px-5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2.5 bg-slate-50 dark:bg-[#111318] rounded-b-xl">
              <button
                type="button"
                onClick={() => setEditingVideo(null)}
                className="h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleSaveToFirestore}
                disabled={isSaving}
                className="h-9 px-5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5"
              >
                {isSaving ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Save to Firestore</span>
                  </>
                )}
              </button>
            </div>

          </div>
        </div>
      )}
    </div>
  );
};
