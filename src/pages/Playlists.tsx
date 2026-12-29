import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { useRouter } from '../hooks/useRouter';
import { playlistService } from '../services/playlistService';
import { savedVideoService } from '../services/savedVideoService';
import { videoService } from '../services/videoService';
import { Playlist, Video } from '../types';
import { formatTimeAgo, formatViews, formatDuration } from '../utils/videoUtils';
import { isUserVerified } from '../utils/userUtils';
import { UserAvatar } from '../components/UserAvatar';
import { openShareModal } from '../components/ShareModal';
import { 
  ListVideo, 
  Play, 
  Plus, 
  Trash2, 
  Lock, 
  Globe, 
  Clock, 
  ArrowLeft, 
  X, 
  Loader2, 
  FolderPlus,
  Film,
  Sparkles,
  Share2,
  Bookmark,
  Shuffle,
  Edit3,
  MoreVertical,
  Check,
  Search,
  Eye,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  CheckCircle2,
  ExternalLink
} from 'lucide-react';
import { useTranslation } from '../i18n';

const persistentPlaylistsByUid = new Map<string, Playlist[]>();
const persistentPlaylistVideosById = new Map<string, Video[]>();

export const PlaylistsPage: React.FC = () => {
  const { currentUser, currentUserProfile, addToast, loading: appLoading } = useApp();
  const { navigate, route } = useRouter();
  const { t, isHindi } = useTranslation();
  const activeUid = currentUser?.uid || currentUserProfile?.uid || '';

  const initialPlaylists = useMemo(() => {
    if (!activeUid) return [];
    return persistentPlaylistsByUid.get(activeUid) || playlistService.getCachedUserPlaylists(activeUid);
  }, [activeUid]);

  const [playlists, setPlaylists] = useState<Playlist[]>(() => initialPlaylists);
  const [loading, setLoading] = useState<boolean>(() => {
    if (appLoading && !activeUid) return true;
    return initialPlaylists.length === 0;
  });
  const [selectedPlaylist, setSelectedPlaylist] = useState<Playlist | null>(() => {
    if (!route.param) return null;
    const found = initialPlaylists.find(p => p.playlistId === route.param);
    return found || playlistService.getCachedPlaylist(route.param);
  });
  const [playlistVideos, setPlaylistVideos] = useState<Video[]>(() => {
    if (route.param) {
      return persistentPlaylistVideosById.get(route.param) || [];
    }
    return [];
  });
  const [loadingVideos, setLoadingVideos] = useState(false);

  // Search & Filter Toolbar
  const [playlistSearch, setPlaylistSearch] = useState('');
  const [videoSearch, setVideoSearch] = useState('');
  const [filterPrivacy, setFilterPrivacy] = useState<'all' | 'public' | 'private'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'az' | 'videos'>('newest');
  const [videoSortBy, setVideoSortBy] = useState<'default' | 'views' | 'az' | 'newest'>('default');

  // Description expand toggle
  const [isDescExpanded, setIsDescExpanded] = useState(false);

  // Create playlist modal state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [creating, setCreating] = useState(false);

  // Edit playlist modal state
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editIsPrivate, setEditIsPrivate] = useState(false);
  const [updating, setUpdating] = useState(false);

  // Options Dropdown Menu for Playlist
  const [playlistMenuOpen, setPlaylistMenuOpen] = useState(false);

  // Load playlists for user (instant cache first, silent background sync)
  const loadPlaylists = async () => {
    if (!activeUid) {
      if (!appLoading) {
        setLoading(false);
      }
      return;
    }

    const cached = persistentPlaylistsByUid.get(activeUid) || playlistService.getCachedUserPlaylists(activeUid);
    if (cached.length > 0) {
      setPlaylists(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }

    if (!currentUser?.uid) {
      return;
    }

    try {
      const list = await playlistService.getUserPlaylists(
        currentUser.uid,
        currentUserProfile?.username,
        currentUserProfile?.displayName
      );
      persistentPlaylistsByUid.set(currentUser.uid, list);
      setPlaylists(list);

      // If route has param for specific playlist ID, select it
      if (route.param) {
        const found = list.find(p => p.playlistId === route.param);
        if (found) {
          selectPlaylist(found);
        } else {
          // Try fetching playlist by ID from backend if not in user's list (e.g. shared playlist link)
          playlistService.getPlaylistWithVideos(route.param, true).then(({ playlist, videos }) => {
            if (playlist) {
              setSelectedPlaylist(playlist);
              setPlaylistVideos(videos);
              persistentPlaylistVideosById.set(playlist.playlistId, videos);
            }
          }).catch(console.error);
        }
      } else if (selectedPlaylist) {
        const refreshed = list.find(p => p.playlistId === selectedPlaylist.playlistId);
        if (refreshed) {
          setSelectedPlaylist(refreshed);
          const { playlist: freshPl, videos } = await playlistService.getPlaylistWithVideos(refreshed.playlistId, true);
          if (freshPl) setSelectedPlaylist(freshPl);
          persistentPlaylistVideosById.set(refreshed.playlistId, videos);
          setPlaylistVideos(videos);
        }
      }
    } catch (err) {
      console.error('Failed to load playlists:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPlaylists();
  }, [activeUid, currentUser?.uid, appLoading, route.param]);

  // Keep in-memory playlist caches fresh whenever playlists change anywhere in the app
  useEffect(() => {
    const handlePlaylistChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<{ playlistId?: string; playlist?: Playlist | null; deleted?: boolean }>).detail;
      const changedId = detail?.playlistId;
      if (!changedId) return;

      persistentPlaylistVideosById.delete(changedId);
      if (activeUid) {
        const updatedCache = playlistService.getCachedUserPlaylists(activeUid);
        if (updatedCache.length > 0) {
          persistentPlaylistsByUid.set(activeUid, updatedCache);
          setPlaylists(updatedCache);
        } else if (detail?.deleted) {
          setPlaylists(prev => prev.filter(p => p.playlistId !== changedId));
        }
      }

      if (detail?.deleted && selectedPlaylist?.playlistId === changedId) {
        setSelectedPlaylist(null);
        setPlaylistVideos([]);
        return;
      }

      if (selectedPlaylist?.playlistId === changedId) {
        playlistService.getPlaylistWithVideos(changedId, true).then(({ playlist: freshPl, videos }) => {
          if (freshPl) setSelectedPlaylist(freshPl);
          persistentPlaylistVideosById.set(changedId, videos);
          setPlaylistVideos(videos);
        }).catch(console.error);
      }
    };

    window.addEventListener('socialindia:playlist_changed', handlePlaylistChanged);
    return () => window.removeEventListener('socialindia:playlist_changed', handlePlaylistChanged);
  }, [activeUid, selectedPlaylist?.playlistId]);

  // Load videos for selected playlist (instant from cache if available, then always revalidate fresh from Firestore)
  const selectPlaylist = async (playlist: Playlist) => {
    setSelectedPlaylist(playlist);
    setIsDescExpanded(false);
    setVideoSearch('');
    const cachedVids = persistentPlaylistVideosById.get(playlist.playlistId);
    if (cachedVids && cachedVids.length > 0) {
      setPlaylistVideos(cachedVids);
      setLoadingVideos(false);
    } else {
      setPlaylistVideos([]);
      setLoadingVideos(true);
    }
    try {
      const { playlist: freshPlaylist, videos } = await playlistService.getPlaylistWithVideos(playlist.playlistId, true);
      if (freshPlaylist) {
        setSelectedPlaylist(freshPlaylist);
        setPlaylists(prev => prev.map(p => p.playlistId === freshPlaylist.playlistId ? freshPlaylist : p));
        if (activeUid) {
          const prevList = persistentPlaylistsByUid.get(activeUid) || [];
          if (prevList.length > 0) {
            persistentPlaylistsByUid.set(
              activeUid,
              prevList.map(p => p.playlistId === freshPlaylist.playlistId ? freshPlaylist : p)
            );
          }
        }
      }
      persistentPlaylistVideosById.set(playlist.playlistId, videos);
      setPlaylistVideos(videos);
    } catch (err) {
      console.error('Failed to load playlist videos:', err);
    } finally {
      setLoadingVideos(false);
    }
  };

  // Filtered & Sorted playlists for Grid view
  const filteredPlaylists = useMemo(() => {
    return [...playlists]
      .filter(p => {
        const matchesSearch = p.title.toLowerCase().includes(playlistSearch.toLowerCase()) ||
          (p.description || '').toLowerCase().includes(playlistSearch.toLowerCase());
        const matchesPrivacy = filterPrivacy === 'all' 
          ? true 
          : filterPrivacy === 'private' ? p.isPrivate : !p.isPrivate;
        return matchesSearch && matchesPrivacy;
      })
      .sort((a, b) => {
        if (sortBy === 'az') return a.title.localeCompare(b.title);
        if (sortBy === 'videos') return (b.videoIds?.length || 0) - (a.videoIds?.length || 0);
        const ta = new Date(a.createdAt || 0).getTime();
        const tb = new Date(b.createdAt || 0).getTime();
        return sortBy === 'newest' ? tb - ta : ta - tb;
      });
  }, [playlists, playlistSearch, filterPrivacy, sortBy]);

  // Filtered & Sorted videos within selected playlist
  const displayedVideos = useMemo(() => {
    let list = [...playlistVideos];
    if (videoSearch.trim()) {
      const q = videoSearch.toLowerCase();
      list = list.filter(v => v.title.toLowerCase().includes(q) || (v.creatorDisplayName || '').toLowerCase().includes(q));
    }
    if (videoSortBy === 'views') {
      list.sort((a, b) => (b.viewsCount || 0) - (a.viewsCount || 0));
    } else if (videoSortBy === 'az') {
      list.sort((a, b) => a.title.localeCompare(b.title));
    } else if (videoSortBy === 'newest') {
      list.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    }
    return list;
  }, [playlistVideos, videoSearch, videoSortBy]);

  // Total views across playlist videos
  const totalPlaylistViews = useMemo(() => {
    return playlistVideos.reduce((acc, v) => acc + (v.viewsCount || 0), 0);
  }, [playlistVideos]);

  // Create new playlist handler
  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !newTitle.trim()) return;

    setCreating(true);
    try {
      const created = await playlistService.createPlaylist({
        title: newTitle.trim(),
        description: newDescription.trim(),
        creatorId: currentUser.uid,
        creatorUsername: currentUserProfile?.username || 'user',
        creatorDisplayName: currentUserProfile?.displayName || 'SocialIndia Creator',
        creatorPhotoURL: currentUserProfile?.photoURL || '',
        isPrivate
      });

      setPlaylists(prev => [created, ...prev]);
      setCreateModalOpen(false);
      setNewTitle('');
      setNewDescription('');
      setIsPrivate(false);
      addToast(isHindi ? `प्लेलिस्ट "${created.title}" बनाई गई!` : `Playlist "${created.title}" created!`, 'success');
      selectPlaylist(created);
    } catch (err) {
      console.error(err);
      addToast(isHindi ? 'प्लेलिस्ट बनाने में विफल।' : 'Failed to create playlist.', 'error');
    } finally {
      setCreating(false);
    }
  };

  // Open Edit Modal
  const openEditModal = () => {
    if (!selectedPlaylist) return;
    setEditTitle(selectedPlaylist.title);
    setEditDescription(selectedPlaylist.description || '');
    setEditIsPrivate(!!selectedPlaylist.isPrivate);
    setEditModalOpen(true);
    setPlaylistMenuOpen(false);
  };

  // Save Playlist Edits
  const handleUpdatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlaylist || !editTitle.trim()) return;

    setUpdating(true);
    try {
      const updates = {
        title: editTitle.trim(),
        description: editDescription.trim(),
        isPrivate: editIsPrivate
      };
      await playlistService.updatePlaylist(selectedPlaylist.playlistId, updates);
      
      const updated: Playlist = {
        ...selectedPlaylist,
        ...updates,
        updatedAt: new Date().toISOString()
      };

      setSelectedPlaylist(updated);
      setPlaylists(prev => prev.map(p => p.playlistId === updated.playlistId ? updated : p));
      setEditModalOpen(false);
      addToast(isHindi ? 'प्लेलिस्ट विवरण अपडेट हो गया!' : 'Playlist updated successfully!', 'success');
    } catch (err) {
      console.error(err);
      addToast('Failed to update playlist.', 'error');
    } finally {
      setUpdating(false);
    }
  };

  // Delete playlist handler
  const handleDeletePlaylist = async (playlistId: string, title: string) => {
    if (!window.confirm(isHindi ? `क्या आप वाकई प्लेलिस्ट "${title}" हटाना चाहते हैं?` : `Are you sure you want to delete "${title}"?`)) {
      return;
    }
    try {
      await playlistService.deletePlaylist(playlistId);
      setPlaylists(prev => prev.filter(p => p.playlistId !== playlistId));
      if (selectedPlaylist?.playlistId === playlistId) {
        setSelectedPlaylist(null);
        setPlaylistVideos([]);
      }
      addToast(isHindi ? `प्लेलिस्ट "${title}" हटा दी गई।` : 'Playlist deleted.', 'info');
    } catch (err) {
      console.error(err);
      addToast(isHindi ? 'प्लेलिस्ट हटाने में विफल।' : 'Failed to delete playlist.', 'error');
    }
  };

  // Remove video from playlist
  const handleRemoveVideo = async (videoId: string) => {
    if (!selectedPlaylist) return;

    try {
      await playlistService.removeVideoFromPlaylist(selectedPlaylist.playlistId, videoId);
      if ((selectedPlaylist.title || '').trim().toLowerCase() === 'saved videos' && currentUser?.uid) {
        savedVideoService.unsaveVideo(currentUser.uid, videoId).catch(console.warn);
      }
      const updatedIds = selectedPlaylist.videoIds.filter(id => id !== videoId);
      const updatedPlaylist = { ...selectedPlaylist, videoIds: updatedIds };
      const remainingVideos = playlistVideos.filter(v => v.videoId !== videoId);
      persistentPlaylistVideosById.set(selectedPlaylist.playlistId, remainingVideos);
      setSelectedPlaylist(updatedPlaylist);
      setPlaylistVideos(remainingVideos);
      setPlaylists(prev => prev.map(p => p.playlistId === selectedPlaylist.playlistId ? updatedPlaylist : p));
      addToast(isHindi ? 'वीडियो प्लेलिस्ट से हटा दिया गया।' : 'Video removed from playlist.', 'info');
    } catch (err) {
      console.error(err);
      addToast('Failed to remove video.', 'error');
    }
  };

  // YouTube Play All: Starts watch page on first video with playlist queue
  const handlePlayAll = () => {
    const queue = displayedVideos.length > 0 ? displayedVideos : playlistVideos;
    if (queue.length > 0 && selectedPlaylist) {
      try {
        sessionStorage.removeItem(`si_playlist_shuffle_${selectedPlaylist.playlistId}`);
      } catch {}
      navigate('watch', queue[0].videoId, { list: selectedPlaylist.playlistId });
    } else {
      addToast(isHindi ? 'इस प्लेलिस्ट में अभी कोई वीडियो नहीं है।' : 'This playlist has no videos yet.', 'info');
    }
  };

  // YouTube Shuffle: Build real Fisher-Yates shuffled queue order and launch Watch with shuffle=1
  const handleShufflePlay = () => {
    const pool = [...(displayedVideos.length > 0 ? displayedVideos : playlistVideos)];
    if (pool.length > 0 && selectedPlaylist) {
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      try {
        sessionStorage.setItem(
          `si_playlist_shuffle_${selectedPlaylist.playlistId}`,
          JSON.stringify(pool.map(v => v.videoId))
        );
      } catch {}
      navigate('watch', pool[0].videoId, { list: selectedPlaylist.playlistId, shuffle: '1' });
    } else {
      addToast(isHindi ? 'इस प्लेलिस्ट में कोई वीडियो नहीं है।' : 'This playlist has no videos yet.', 'info');
    }
  };

  // Share playlist link
  const handleSharePlaylist = (playlist: Playlist) => {
    const url = `${window.location.origin}/playlists/${playlist.playlistId}`;
    openShareModal({
      url,
      title: playlist.title,
      description: playlist.description,
      thumbnailUrl: playlistVideos[0]?.thumbnailUrl || playlist.thumbnailUrl,
      mediaType: 'playlist'
    });
  };

  // Show Playlist Grid Skeleton while Firebase Auth hydrates (never flash Sign-In)
  if (appLoading && !activeUid) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0f0f0f] p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6 animate-pulse">
        <div className="flex items-center justify-between">
          <div className="h-8 w-44 rounded-xl bg-slate-200 dark:bg-slate-800" />
          <div className="h-10 w-36 rounded-full bg-slate-200 dark:bg-slate-800" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="space-y-3">
              <div className="aspect-video rounded-2xl bg-[#dbe2ee] dark:bg-slate-800" />
              <div className="h-4 w-3/4 rounded-full bg-[#dbe2ee] dark:bg-slate-800" />
              <div className="h-3 w-1/2 rounded-full bg-[#dbe2ee] dark:bg-slate-800" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!activeUid) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] p-6 text-center">
        <div className="w-20 h-20 rounded-3xl bg-blue-50 dark:bg-blue-950/40 text-[#2563eb] dark:text-[#38bdf8] flex items-center justify-center mb-5 shadow-sm border border-blue-100 dark:border-blue-900/50">
          <ListVideo className="w-10 h-10" />
        </div>
        <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
          {isHindi ? 'प्लेलिस्ट के लिए साइन इन करें' : 'Sign in to access playlists'}
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mt-2.5 leading-relaxed font-medium">
          {isHindi 
            ? 'कस्टम प्लेलिस्ट बनाएं, पसंदीदा वीडियो सेव करें और कभी भी अपनी पसंदीदा सामग्री देखें।'
            : 'Create custom playlists, save videos to watch later, and organize your favorite creator content.'}
        </p>
        <button
          onClick={() => navigate('signin')}
          className="mt-6 px-8 py-3 bg-[#2563eb] hover:bg-[#1d4ed8] text-white font-extrabold text-xs uppercase tracking-wider rounded-full shadow-lg shadow-blue-500/25 transition-all cursor-pointer active:scale-95"
        >
          {isHindi ? 'साइन इन करें' : 'Sign In Now'}
        </button>
      </div>
    );
  }

  // Cover image for selected playlist
  const coverThumbnail = playlistVideos[0]?.thumbnailUrl || selectedPlaylist?.thumbnailUrl || '';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0f0f0f] text-slate-900 dark:text-slate-100">
      
      {/* =========================================================
          VIEW 1: YOUTUBE 2-PANEL PLAYLIST DETAIL VIEW
          ========================================================= */}
      {selectedPlaylist ? (
        <div className="max-w-[1700px] mx-auto p-4 sm:p-6 lg:p-8">
          
          {/* Top Breadcrumb Navigation */}
          <div className="flex items-center justify-between gap-3 pb-4 mb-5 border-b border-slate-200/80 dark:border-white/[0.08]">
            <button
              type="button"
              onClick={() => {
                setSelectedPlaylist(null);
                setPlaylistVideos([]);
              }}
              className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-[#2563eb] dark:hover:text-blue-400 cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{isHindi ? 'सभी प्लेलिस्ट पर वापस जाएं' : 'Back to playlists'}</span>
            </button>

            <button
              type="button"
              onClick={openEditModal}
              className="h-9 px-3.5 rounded-full border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#1a1b20] hover:bg-slate-50 dark:hover:bg-white/[0.08] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{isHindi ? 'संपादित करें' : 'Edit'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">

            {/* LEFT COLUMN: CLEAN THEME-AWARE PLAYLIST SUMMARY CARD */}
            <div className="lg:col-span-4 lg:sticky lg:top-20">
              <div className="rounded-2xl p-5 bg-white dark:bg-[#16171b] border border-slate-200/90 dark:border-white/[0.08] shadow-xs">

                {/* Main Playlist 16:9 Cover */}
                <div className="relative mb-4 pt-2">
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[88%] h-2.5 bg-slate-200/75 dark:bg-white/[0.08] rounded-t-xl" />
                  <div className="absolute top-1 left-1/2 -translate-x-1/2 w-[94%] h-2.5 bg-slate-300/65 dark:bg-white/[0.12] rounded-t-xl" />
                  <div className="relative">
                    <button
                      type="button"
                      onClick={handlePlayAll}
                      className={`block aspect-video w-full rounded-xl overflow-hidden relative border border-slate-200/80 dark:border-white/[0.08] cursor-pointer group ${
                        coverThumbnail ? 'bg-black' : 'bg-slate-100 dark:bg-[#22242c]'
                      }`}
                    >
                      {coverThumbnail ? (
                        <img
                          src={coverThumbnail}
                          alt={selectedPlaylist.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 dark:text-slate-500">
                          <Film className="w-10 h-10 mb-1.5" />
                          <span className="text-xs font-medium">{isHindi ? 'खाली प्लेलिस्ट' : 'Empty playlist'}</span>
                        </div>
                      )}

                      {/* Clean hover scrim (no blur) */}
                      {coverThumbnail && (
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                          <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-black/85 text-white text-xs font-semibold">
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>{isHindi ? 'सभी चलाएं' : 'Play all'}</span>
                          </span>
                        </div>
                      )}
                    </button>

                    {/* Crisp video count badge (outside button so light-mode button rules never darken it) */}
                    <span className="pointer-events-none absolute bottom-2 right-2 px-2 py-1 bg-black/85 rounded-md text-[11px] font-semibold inline-flex items-center gap-1.5 text-white tabular-nums">
                      <ListVideo className="w-3.5 h-3.5" />
                      <span>{selectedPlaylist.videoIds.length} {isHindi ? 'वीडियो' : selectedPlaylist.videoIds.length === 1 ? 'video' : 'videos'}</span>
                    </span>
                  </div>
                </div>

                {/* Playlist Info */}
                <div className="space-y-3">
                  <h1 className="text-xl font-bold text-slate-900 dark:text-white leading-snug tracking-tight">
                    {selectedPlaylist.title}
                  </h1>

                  {/* Creator Info + Quick Actions (Share & More) */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <UserAvatar
                        uid={selectedPlaylist.creatorId}
                        fallbackPhotoURL={selectedPlaylist.creatorPhotoURL}
                        fallbackDisplayName={selectedPlaylist.creatorDisplayName}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {selectedPlaylist.creatorDisplayName}
                          </span>
                          {isUserVerified(selectedPlaylist.creatorUsername) && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-blue-500 fill-blue-500/15 shrink-0" />
                          )}
                        </div>
                        <span className="block text-xs text-slate-500 dark:text-slate-400 truncate">@{selectedPlaylist.creatorUsername}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleSharePlaylist(selectedPlaylist)}
                        className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] dark:text-white flex items-center justify-center transition-colors cursor-pointer"
                        title={isHindi ? 'शेयर करें' : 'Share playlist'}
                        aria-label={isHindi ? 'शेयर करें' : 'Share playlist'}
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>

                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setPlaylistMenuOpen(!playlistMenuOpen)}
                          className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] dark:text-white flex items-center justify-center transition-colors cursor-pointer"
                          title={isHindi ? 'अधिक विकल्प' : 'More options'}
                          aria-label={isHindi ? 'अधिक विकल्प' : 'More options'}
                        >
                          <MoreVertical className="w-3.5 h-3.5" />
                        </button>

                        {playlistMenuOpen && (
                          <>
                            <div
                              className="fixed inset-0 z-20"
                              onClick={() => setPlaylistMenuOpen(false)}
                            />
                            <div className="absolute right-0 top-full mt-2 w-48 bg-white dark:bg-[#1e1f26] border border-slate-200 dark:border-white/[0.1] rounded-xl shadow-lg py-1.5 z-30 text-slate-800 dark:text-slate-100 text-sm font-medium">
                              <button
                                type="button"
                                onClick={openEditModal}
                                className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-white/[0.06] flex items-center gap-2.5 cursor-pointer"
                              >
                                <Edit3 className="w-4 h-4 text-slate-500" />
                                <span>{isHindi ? 'प्लेलिस्ट संपादित करें' : 'Edit details'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setPlaylistMenuOpen(false);
                                  handleSharePlaylist(selectedPlaylist);
                                }}
                                className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-white/[0.06] flex items-center gap-2.5 cursor-pointer"
                              >
                                <Share2 className="w-4 h-4 text-slate-500" />
                                <span>{isHindi ? 'लिंक कॉपी करें' : 'Copy link'}</span>
                              </button>
                              <div className="h-px bg-slate-100 dark:bg-white/[0.08] my-1" />
                              <button
                                type="button"
                                onClick={() => {
                                  setPlaylistMenuOpen(false);
                                  handleDeletePlaylist(selectedPlaylist.playlistId, selectedPlaylist.title);
                                }}
                                className="w-full px-3.5 py-2 text-left hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center gap-2.5 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                                <span>{isHindi ? 'प्लेलिस्ट हटाएं' : 'Delete playlist'}</span>
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Clean Metadata Block (no dangling trailing bullet) */}
                  <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 pt-0.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium border ${
                        selectedPlaylist.isPrivate
                          ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60'
                      }`}>
                        {selectedPlaylist.isPrivate ? (
                          <>
                            <Lock className="w-3 h-3" />
                            <span>{isHindi ? 'निजी' : 'Private'}</span>
                          </>
                        ) : (
                          <>
                            <Globe className="w-3 h-3" />
                            <span>{isHindi ? 'सार्वजनिक' : 'Public'}</span>
                          </>
                        )}
                      </span>
                      <span className="tabular-nums">{selectedPlaylist.videoIds.length} {isHindi ? 'वीडियो' : selectedPlaylist.videoIds.length === 1 ? 'video' : 'videos'}</span>
                      <span>•</span>
                      <span className="tabular-nums">{formatViews(totalPlaylistViews)}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isHindi ? 'अपडेट' : 'Updated'} {formatTimeAgo(selectedPlaylist.updatedAt)}
                    </p>
                  </div>

                  {/* Description with Expand toggle */}
                  {selectedPlaylist.description && (
                    <div className="pt-1 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      <p className={isDescExpanded ? 'whitespace-pre-line' : 'line-clamp-3'}>
                        {selectedPlaylist.description}
                      </p>
                      {selectedPlaylist.description.length > 120 && (
                        <button
                          type="button"
                          onClick={() => setIsDescExpanded(!isDescExpanded)}
                          className="mt-1 text-xs font-semibold text-[#2563eb] dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          {isDescExpanded ? (isHindi ? 'कम दिखाएं' : 'Show less') : (isHindi ? 'और दिखाएं' : 'Show more')}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Primary Action Buttons — balanced 2-column row that never overflows */}
                  <div className="pt-2 grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={handlePlayAll}
                      disabled={playlistVideos.length === 0}
                      className="h-10 px-3 bg-[#2563eb] hover:bg-[#1d4ed8] text-white font-semibold text-sm rounded-full transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap min-w-0"
                    >
                      <Play className="w-4 h-4 fill-current shrink-0" />
                      <span className="truncate">{isHindi ? 'सभी चलाएं' : 'Play all'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleShufflePlay}
                      disabled={playlistVideos.length === 0}
                      className="h-10 px-3 bg-slate-100 hover:bg-slate-200 text-slate-800 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] dark:text-white font-medium text-sm rounded-full transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap min-w-0"
                      title="Shuffle Playlist"
                    >
                      <Shuffle className="w-4 h-4 shrink-0" />
                      <span className="truncate">{isHindi ? 'शफ़ल' : 'Shuffle'}</span>
                    </button>
                  </div>

                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: CLEAN VIDEO LIST */}
            <div className="lg:col-span-8 space-y-3">

              {/* List Toolbar: Search & Sort inside Playlist */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[200px] max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder={isHindi ? 'प्लेलिस्ट में खोजें...' : 'Filter videos in playlist...'}
                    value={videoSearch}
                    onChange={(e) => setVideoSearch(e.target.value)}
                    className="w-full h-10 pl-10 pr-8 bg-white dark:bg-[#16171b] border border-slate-200 dark:border-white/[0.1] rounded-full text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-blue-500 transition-colors"
                  />
                  {videoSearch && (
                    <button
                      type="button"
                      onClick={() => setVideoSearch('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      aria-label="Clear search"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-slate-400" />
                  <select
                    value={videoSortBy}
                    onChange={(e) => setVideoSortBy(e.target.value as any)}
                    className="h-10 px-3.5 bg-white dark:bg-[#16171b] border border-slate-200 dark:border-white/[0.1] rounded-full text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer focus:outline-none focus:border-blue-500"
                  >
                    <option value="default">{isHindi ? 'डिफ़ॉल्ट क्रम' : 'Default order'}</option>
                    <option value="views">{isHindi ? 'सबसे लोकप्रिय' : 'Most popular'}</option>
                    <option value="newest">{isHindi ? 'हाल ही में जोड़े गए' : 'Date added'}</option>
                    <option value="az">A → Z</option>
                  </select>
                </div>
              </div>

              {/* Video List Items */}
              {loadingVideos && playlistVideos.length === 0 ? (
                <div className="bg-white dark:bg-[#16171b] border border-slate-200/90 dark:border-white/[0.08] rounded-2xl divide-y divide-slate-100 dark:divide-white/[0.06] animate-pulse overflow-hidden">
                  {[...Array(5)].map((_, idx) => (
                    <div
                      key={idx}
                      style={{ animationDelay: `${idx * 65}ms` }}
                      className="p-3 sm:p-3.5 flex items-center gap-3.5"
                    >
                      <div className="w-5 h-3 rounded bg-slate-200 dark:bg-slate-800 shrink-0" />
                      <div className="w-36 sm:w-44 aspect-video rounded-lg bg-[#dbe2ee] dark:bg-slate-800 shrink-0" />
                      <div className="flex-1 space-y-2 min-w-0">
                        <div className="h-4 w-4/5 rounded-full bg-[#dbe2ee] dark:bg-slate-800" />
                        <div className="h-3 w-1/2 rounded-full bg-[#dbe2ee] dark:bg-slate-800" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : displayedVideos.length === 0 ? (
                <div className="bg-white dark:bg-[#16171b] border border-slate-200/90 dark:border-white/[0.08] rounded-2xl p-10 text-center space-y-3">
                  <Film className="w-10 h-10 text-slate-400 mx-auto" />
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {videoSearch ? (isHindi ? 'कोई वीडियो नहीं मिला' : 'No matching videos found') : (isHindi ? 'इस प्लेलिस्ट में अभी कोई वीडियो नहीं है' : 'No videos in this playlist yet')}
                  </h3>
                  <p className="text-sm text-slate-500 max-w-sm mx-auto">
                    {isHindi
                      ? 'वीडियो देखते समय "सेव" बटन पर क्लिक करके उन्हें इस प्लेलिस्ट में जोड़ें।'
                      : 'Browse videos and tap Save below the player to add them to this playlist.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate('home')}
                    className="mt-1 px-5 py-2.5 bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-sm font-semibold rounded-full cursor-pointer transition-colors"
                  >
                    {isHindi ? 'वीडियो खोजें' : 'Browse videos'}
                  </button>
                </div>
              ) : (
                <div className="bg-white dark:bg-[#16171b] border border-slate-200/90 dark:border-white/[0.08] rounded-2xl overflow-hidden divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {displayedVideos.map((vid, idx) => {
                    const vidWatchUrl = `/watch/${vid.videoId}?list=${selectedPlaylist.playlistId}`;
                    return (
                      <div
                        key={vid.videoId}
                        className="px-3 py-3 sm:px-4 hover:bg-slate-50/90 dark:hover:bg-white/[0.03] flex items-center gap-3 sm:gap-4 transition-colors group"
                      >
                        {/* Index Number or Hover Play Button */}
                        <div className="w-6 text-center shrink-0 flex items-center justify-center">
                          <span className="text-xs font-semibold text-slate-400 tabular-nums group-hover:hidden">
                            {idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => navigate('watch', vid.videoId, { list: selectedPlaylist.playlistId })}
                            className="hidden group-hover:flex items-center justify-center w-6 h-6 text-[#2563eb] dark:text-blue-400 cursor-pointer"
                            title="Play"
                          >
                            <Play className="w-4 h-4 fill-current" />
                          </button>
                        </div>

                        {/* 16:9 Thumbnail with crisp Duration Pill */}
                        <a
                          href={vidWatchUrl}
                          title={vid.title}
                          onClick={(e) => {
                            if (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey) return;
                            e.preventDefault();
                            navigate('watch', vid.videoId, { list: selectedPlaylist.playlistId });
                          }}
                          className="relative block w-28 sm:w-40 aspect-video bg-black rounded-lg overflow-hidden shrink-0 border border-slate-200/70 dark:border-white/[0.08] cursor-pointer"
                        >
                          <img
                            src={vid.thumbnailUrl}
                            alt={vid.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                          />
                          {Number(vid.duration) > 0 && (
                            <span className="absolute bottom-1 right-1 px-1.5 py-0.5 bg-black/85 rounded text-[10px] font-semibold text-white tabular-nums leading-none">
                              {formatDuration(vid.duration)}
                            </span>
                          )}
                        </a>

                        {/* Video Metadata */}
                        <div className="flex-1 min-w-0 pr-1">
                          <a
                            href={vidWatchUrl}
                            title={vid.title}
                            onClick={(e) => {
                              if (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey) return;
                              e.preventDefault();
                              navigate('watch', vid.videoId, { list: selectedPlaylist.playlistId });
                            }}
                            className="block text-sm font-semibold text-slate-900 dark:text-slate-100 group-hover:text-[#2563eb] dark:group-hover:text-blue-400 transition-colors line-clamp-2 leading-snug cursor-pointer"
                          >
                            {vid.title}
                          </a>

                          <div className="flex items-center gap-1 mt-1">
                            <span
                              className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (vid.creatorUsername) navigate('creator', vid.creatorUsername);
                              }}
                            >
                              {vid.creatorDisplayName}
                            </span>
                            {isUserVerified(vid.creatorUsername) && (
                              <CheckCircle2 className="w-3 h-3 text-blue-500 fill-blue-500/15 shrink-0" />
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                            <span>{formatViews(vid.viewsCount || 0)}</span>
                            <span>•</span>
                            <span>{formatTimeAgo(vid.createdAt)}</span>
                          </div>
                        </div>

                        {/* Remove Action */}
                        <div className="flex items-center shrink-0">
                          <button
                            type="button"
                            onClick={() => handleRemoveVideo(vid.videoId)}
                            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                            title={isHindi ? 'प्लेलिस्ट से हटाएं' : 'Remove from playlist'}
                            aria-label={isHindi ? 'प्लेलिस्ट से हटाएं' : 'Remove from playlist'}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

          </div>
        </div>
      ) : (
        /* =========================================================
            VIEW 2: YOUTUBE PLAYLISTS OVERVIEW & GRID VIEW
            ========================================================= */
        <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
          
          {/* Header Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-white/[0.08]">
            <div>
              <h1 className="text-2xl sm:text-[28px] font-bold text-slate-900 dark:text-white tracking-tight">
                {isHindi ? 'मेरी प्लेलिस्ट' : 'My Playlists'}
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                {playlists.length} {playlists.length === 1 ? 'playlist' : 'playlists'} • {isHindi ? 'अपनी पसंदीदा वीडियो व्यवस्थित करें' : 'Organize and share your favorite videos'}
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setCreateModalOpen(true)}
                className="h-9 px-4 bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-sm font-semibold rounded-full flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>{isHindi ? 'नई प्लेलिस्ट' : 'New playlist'}</span>
              </button>

              <button
                type="button"
                onClick={() => navigate('downloads')}
                className="h-9 px-4 bg-white dark:bg-[#1a1b20] hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-700 dark:text-slate-200 text-sm font-medium rounded-full border border-slate-200 dark:border-white/[0.12] transition-colors cursor-pointer"
              >
                {isHindi ? 'डाउनलोड्स' : 'Downloads'}
              </button>
            </div>
          </div>

          {/* Filter Chips & Search Bar */}
          {playlists.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Filter Chips matching Home & Explore */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
                <button
                  type="button"
                  onClick={() => setFilterPrivacy('all')}
                  className={`px-3.5 py-1.5 rounded-lg text-[13px] border transition-colors cursor-pointer whitespace-nowrap ${
                    filterPrivacy === 'all' ? 'si-chip-active' : 'si-chip-inactive'
                  }`}
                >
                  {isHindi ? 'सभी' : 'All'}
                </button>
                <button
                  type="button"
                  onClick={() => setFilterPrivacy('public')}
                  className={`px-3.5 py-1.5 rounded-lg text-[13px] border transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                    filterPrivacy === 'public' ? 'si-chip-active' : 'si-chip-inactive'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'सार्वजनिक' : 'Public'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFilterPrivacy('private')}
                  className={`px-3.5 py-1.5 rounded-lg text-[13px] border transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                    filterPrivacy === 'private' ? 'si-chip-active' : 'si-chip-inactive'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'निजी' : 'Private'}</span>
                </button>
              </div>

              {/* Search input & Sort */}
              <div className="flex items-center gap-2 flex-1 min-w-[240px] max-w-md ml-auto">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder={isHindi ? 'प्लेलिस्ट खोजें...' : 'Search playlists...'}
                    value={playlistSearch}
                    onChange={(e) => setPlaylistSearch(e.target.value)}
                    className="w-full h-9 pl-9 pr-3 bg-white dark:bg-[#16171b] border border-slate-200 dark:border-white/[0.1] rounded-full text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-blue-500 transition-colors"
                  />
                </div>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="h-9 px-3 bg-white dark:bg-[#16171b] border border-slate-200 dark:border-white/[0.1] rounded-full text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer focus:outline-none focus:border-blue-500"
                >
                  <option value="newest">{isHindi ? 'नई पहले' : 'Newest'}</option>
                  <option value="oldest">{isHindi ? 'पुरानी पहले' : 'Oldest'}</option>
                  <option value="az">A → Z</option>
                  <option value="videos">{isHindi ? 'सबसे ज़्यादा वीडियो' : 'Most videos'}</option>
                </select>
              </div>
            </div>
          )}

          {/* PLAYLISTS GRID */}
          {loading && playlists.length === 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 animate-pulse">
              {[...Array(8)].map((_, idx) => (
                <div key={idx} style={{ animationDelay: `${idx * 60}ms` }} className="space-y-2.5">
                  <div className="relative pt-2">
                    <div className="mx-3 h-2 rounded-t-xl bg-slate-200 dark:bg-slate-700/70" />
                    <div className="aspect-video rounded-xl bg-[#dbe2ee] dark:bg-slate-800 relative overflow-hidden">
                      <div className="absolute bottom-2 right-2 h-5 w-16 rounded-md bg-slate-300/80 dark:bg-slate-700" />
                    </div>
                  </div>
                  <div className="space-y-2 px-0.5">
                    <div className="h-4 w-4/5 rounded-full bg-[#dbe2ee] dark:bg-slate-800" />
                    <div className="h-3 w-1/2 rounded-full bg-[#dbe2ee] dark:bg-slate-800" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredPlaylists.length === 0 ? (
            <div className="bg-white dark:bg-[#16171b] border border-slate-200/90 dark:border-white/[0.08] rounded-2xl p-10 text-center space-y-3.5 max-w-md mx-auto">
              <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-[#2563eb] flex items-center justify-center mx-auto">
                <FolderPlus className="w-7 h-7" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {playlistSearch ? (isHindi ? 'कोई प्लेलिस्ट नहीं मिली' : 'No playlists match your search') : (isHindi ? 'अभी कोई प्लेलिस्ट नहीं है' : 'No playlists yet')}
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                {isHindi
                  ? 'अपनी पसंदीदा संगीत, समाचार, कॉमेडी या क्रिएटर वीडियो को एक जगह इकट्ठा करने के लिए पहली प्लेलिस्ट बनाएं!'
                  : 'Organize your favorite music, tutorials, and creators into playlists for easy replay.'}
              </p>
              <button
                type="button"
                onClick={() => setCreateModalOpen(true)}
                className="px-5 py-2.5 bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-sm font-semibold rounded-full inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>{isHindi ? 'पहली प्लेलिस्ट बनाएं' : 'Create first playlist'}</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-5 gap-y-7">
              {filteredPlaylists.map((pl) => {
                const videoCount = pl.videoIds?.length || 0;
                return (
                  <div
                    key={pl.playlistId}
                    onClick={() => selectPlaylist(pl)}
                    className="group cursor-pointer flex flex-col gap-2.5"
                  >
                    {/* Clean Stacked Thumbnail Card (full uncropped image, zero split blur strip) */}
                    <div className="relative pt-2">
                      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[88%] h-2.5 bg-slate-200/80 dark:bg-white/[0.08] rounded-t-xl transition-transform duration-200 group-hover:-translate-y-0.5" />
                      <div className="absolute top-1 left-1/2 -translate-x-1/2 w-[94%] h-2.5 bg-slate-300/75 dark:bg-white/[0.12] rounded-t-xl transition-transform duration-200 group-hover:-translate-y-0.5" />

                      <div className={`relative aspect-video rounded-xl overflow-hidden border border-slate-200/80 dark:border-white/[0.08] ${
                        pl.thumbnailUrl ? 'bg-black' : 'bg-slate-100 dark:bg-[#1e2028]'
                      }`}>
                        {pl.thumbnailUrl ? (
                          <img
                            src={pl.thumbnailUrl}
                            alt={pl.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 dark:text-slate-500 gap-1">
                            <ListVideo className="w-8 h-8" />
                            <span className="text-xs font-medium">{isHindi ? 'कोई वीडियो नहीं' : 'No videos yet'}</span>
                          </div>
                        )}

                        {/* Clean hover scrim (no blur) */}
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/85 text-white text-xs font-semibold">
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>{isHindi ? 'सभी चलाएं' : 'Play all'}</span>
                          </span>
                        </div>

                        {/* Subtle Private lock badge only when private */}
                        {pl.isPrivate && (
                          <span className="absolute top-2 left-2 px-2 py-0.5 bg-black/80 rounded-md text-[10px] font-semibold text-white inline-flex items-center gap-1 leading-none">
                            <Lock className="w-2.5 h-2.5" />
                            <span>{isHindi ? 'निजी' : 'Private'}</span>
                          </span>
                        )}

                        {/* Clean bottom-right video count pill */}
                        <span className="absolute bottom-2 right-2 px-2 py-1 bg-black/85 rounded-md text-[11px] font-semibold text-white inline-flex items-center gap-1 tabular-nums leading-none">
                          <ListVideo className="w-3 h-3" />
                          <span>{videoCount} {isHindi ? 'वीडियो' : videoCount === 1 ? 'video' : 'videos'}</span>
                        </span>
                      </div>
                    </div>

                    {/* Clean Metadata Footer */}
                    <div className="flex items-start justify-between gap-2 px-0.5">
                      <div className="min-w-0 flex-1">
                        <h3 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100 group-hover:text-[#2563eb] dark:group-hover:text-blue-400 transition-colors line-clamp-1 leading-snug">
                          {pl.title}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          {pl.isPrivate ? (isHindi ? 'निजी' : 'Private') : (isHindi ? 'सार्वजनिक' : 'Public')} • {isHindi ? 'अपडेट' : 'Updated'} {formatTimeAgo(pl.updatedAt)}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeletePlaylist(pl.playlistId, pl.title);
                        }}
                        className="w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer shrink-0"
                        title={isHindi ? 'प्लेलिस्ट हटाएं' : 'Delete playlist'}
                        aria-label={isHindi ? 'प्लेलिस्ट हटाएं' : 'Delete playlist'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

        </div>
      )}

      {/* =========================================================
          CREATE PLAYLIST MODAL (crisp scrim, zero backdrop blur)
          ========================================================= */}
      {createModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 dark:bg-black/65 flex items-center justify-center p-4"
          onClick={() => setCreateModalOpen(false)}
        >
          <div
            className="bg-white dark:bg-[#18191e] border border-slate-200 dark:border-white/[0.1] rounded-2xl w-full max-w-md overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-white/[0.08]">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {isHindi ? 'नई प्लेलिस्ट बनाएं' : 'New playlist'}
              </h3>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="w-8 h-8 hover:bg-slate-100 dark:hover:bg-white/[0.08] rounded-full text-slate-500 hover:text-slate-800 dark:hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreatePlaylist} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {isHindi ? 'शीर्षक *' : 'Title *'}
                </label>
                <input
                  type="text"
                  required
                  maxLength={150}
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder={isHindi ? 'जैसे: मेरी पसंदीदा संगीत, टेक वीडियो...' : 'e.g. My favorite music, Tech tutorials...'}
                  className="w-full h-10 px-3.5 bg-white dark:bg-[#111216] border border-slate-200 dark:border-white/[0.12] rounded-xl text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {isHindi ? 'विवरण (वैकल्पिक)' : 'Description (optional)'}
                </label>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder={isHindi ? 'इस प्लेलिस्ट के बारे में कुछ बताएं...' : 'Tell viewers about this playlist...'}
                  className="w-full px-3.5 py-2.5 bg-white dark:bg-[#111216] border border-slate-200 dark:border-white/[0.12] rounded-xl text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-blue-500 resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {isHindi ? 'गोपनीयता' : 'Privacy'}
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsPrivate(false)}
                    className={`p-3 rounded-xl border text-left flex items-start gap-2.5 cursor-pointer transition-colors ${
                      !isPrivate
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/35 text-[#2563eb] dark:text-blue-400'
                        : 'border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <Globe className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-semibold">{isHindi ? 'सार्वजनिक' : 'Public'}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                        {isHindi ? 'कोई भी खोज सकता है' : 'Anyone can view'}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsPrivate(true)}
                    className={`p-3 rounded-xl border text-left flex items-start gap-2.5 cursor-pointer transition-colors ${
                      isPrivate
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/35 text-[#2563eb] dark:text-blue-400'
                        : 'border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-semibold">{isHindi ? 'निजी' : 'Private'}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                        {isHindi ? 'केवल आप देख सकते हैं' : 'Only you can view'}
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="h-9 px-4 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.08] rounded-full cursor-pointer transition-colors"
                >
                  {isHindi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={creating || !newTitle.trim()}
                  className="h-9 px-5 bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-sm font-semibold rounded-full transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center gap-2"
                >
                  {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isHindi ? 'बनाएं' : 'Create'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================
          EDIT PLAYLIST MODAL (crisp scrim, zero backdrop blur)
          ========================================================= */}
      {editModalOpen && selectedPlaylist && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 dark:bg-black/65 flex items-center justify-center p-4"
          onClick={() => setEditModalOpen(false)}
        >
          <div
            className="bg-white dark:bg-[#18191e] border border-slate-200 dark:border-white/[0.1] rounded-2xl w-full max-w-md overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-white/[0.08]">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {isHindi ? 'प्लेलिस्ट संपादित करें' : 'Edit playlist'}
              </h3>
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                className="w-8 h-8 hover:bg-slate-100 dark:hover:bg-white/[0.08] rounded-full text-slate-500 hover:text-slate-800 dark:hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUpdatePlaylist} className="p-5 space-y-4">
              {/* Compact preview */}
              {coverThumbnail && (
                <div className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/[0.06]">
                  <div className="w-20 aspect-video rounded-lg overflow-hidden bg-black shrink-0">
                    <img
                      src={coverThumbnail}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {editTitle || selectedPlaylist.title}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      {selectedPlaylist.videoIds.length} {isHindi ? 'वीडियो' : selectedPlaylist.videoIds.length === 1 ? 'video' : 'videos'}
                    </p>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {isHindi ? 'शीर्षक *' : 'Title *'}
                </label>
                <input
                  type="text"
                  required
                  maxLength={150}
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full h-10 px-3.5 bg-white dark:bg-[#111216] border border-slate-200 dark:border-white/[0.12] rounded-xl text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {isHindi ? 'विवरण' : 'Description'}
                </label>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  placeholder={isHindi ? 'इस प्लेलिस्ट के बारे में कुछ लिखें...' : 'Add a description...'}
                  className="w-full px-3.5 py-2.5 bg-white dark:bg-[#111216] border border-slate-200 dark:border-white/[0.12] rounded-xl text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-blue-500 resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {isHindi ? 'गोपनीयता' : 'Privacy'}
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setEditIsPrivate(false)}
                    className={`p-3 rounded-xl border text-left flex items-start gap-2.5 cursor-pointer transition-colors ${
                      !editIsPrivate
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/35 text-[#2563eb] dark:text-blue-400'
                        : 'border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <Globe className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-semibold">{isHindi ? 'सार्वजनिक' : 'Public'}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                        {isHindi ? 'कोई भी खोज सकता है' : 'Anyone can view'}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEditIsPrivate(true)}
                    className={`p-3 rounded-xl border text-left flex items-start gap-2.5 cursor-pointer transition-colors ${
                      editIsPrivate
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/35 text-[#2563eb] dark:text-blue-400'
                        : 'border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-semibold">{isHindi ? 'निजी' : 'Private'}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                        {isHindi ? 'केवल आप देख सकते हैं' : 'Only you can view'}
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setEditModalOpen(false)}
                  className="h-9 px-4 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.08] rounded-full cursor-pointer transition-colors"
                >
                  {isHindi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={updating || !editTitle.trim()}
                  className="h-9 px-5 bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-sm font-semibold rounded-full transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center gap-2"
                >
                  {updating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isHindi ? 'सहेजें' : 'Save'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
