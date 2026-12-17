import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Playlist, Video } from '../types';
import { playlistService } from '../services/playlistService';
import { savedVideoService } from '../services/savedVideoService';
import { useApp } from '../context/AppContext';
import { useRouter } from '../hooks/useRouter';
import { useTranslation } from '../i18n';
import {
  Plus,
  Lock,
  Globe,
  Check,
  X,
  Loader2,
  Bookmark,
  Clock,
  ListVideo,
  Search,
  Film,
} from 'lucide-react';

interface SaveToPlaylistModalProps {
  video: Video | null;
  isOpen: boolean;
  onClose: () => void;
  onSavedChange?: (saved: boolean) => void;
}

export const SaveToPlaylistModal: React.FC<SaveToPlaylistModalProps> = ({
  video,
  isOpen,
  onClose,
  onSavedChange,
}) => {
  const { currentUser, currentUserProfile, addToast } = useApp();
  const { navigate } = useRouter();
  const { isHindi } = useTranslation();

  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [loading, setLoading] = useState(true);
  const [isInWatchLater, setIsInWatchLater] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // New playlist form states
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [updatingPlaylistIds, setUpdatingPlaylistIds] = useState<Set<string>>(new Set());
  const [thumbFailed, setThumbFailed] = useState(false);

  const titleInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen || !video) return;

    setThumbFailed(false);
    setSearchQuery('');
    setShowCreateForm(false);
    setNewTitle('');

    if (!currentUser) {
      setLoading(false);
      setPlaylists([]);
      setIsInWatchLater(false);
      return;
    }

    const cachedList = playlistService.getCachedUserPlaylists(currentUser.uid);
    if (cachedList.length > 0) {
      setPlaylists(cachedList);
      setLoading(false);
    }

    setIsInWatchLater(savedVideoService.isSavedSync(currentUser.uid, video.videoId));
    savedVideoService.isSaved(currentUser.uid, video.videoId).then(setIsInWatchLater).catch(() => {});
    loadPlaylists();
  }, [isOpen, currentUser?.uid, video?.videoId]);

  useEffect(() => {
    if (showCreateForm) {
      const id = window.setTimeout(() => titleInputRef.current?.focus(), 40);
      return () => window.clearTimeout(id);
    }
  }, [showCreateForm]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showCreateForm) {
          setShowCreateForm(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, showCreateForm, onClose]);

  const computeAnySaved = (watchLater: boolean, list: Playlist[], videoId: string) => {
    return watchLater || list.some((p) => (p.videoIds || []).includes(videoId));
  };

  const loadPlaylists = async () => {
    if (!currentUser) {
      setLoading(false);
      return;
    }
    if (playlists.length === 0) setLoading(true);
    try {
      const list = await playlistService.getUserPlaylists(
        currentUser.uid,
        currentUserProfile?.username,
        currentUserProfile?.displayName
      );
      setPlaylists(list);
    } catch (err) {
      console.error(err);
      addToast(isHindi ? 'प्लेलिस्ट लोड करने में विफल' : 'Failed to load playlists.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleWatchLater = async () => {
    if (!currentUser || !video) return;
    const previousPlaylists = playlists;
    const previousWatchLater = isInWatchLater;
    const nextSaved = !isInWatchLater;

    const updatedPlaylists = playlists.map((p) => {
      if ((p.title || '').trim().toLowerCase() !== 'saved videos') return p;
      const existingIds = p.videoIds || [];
      return {
        ...p,
        videoIds: nextSaved
          ? existingIds.includes(video.videoId)
            ? existingIds
            : [...existingIds, video.videoId]
          : existingIds.filter((id) => id !== video.videoId),
      };
    });

    setIsInWatchLater(nextSaved);
    setPlaylists(updatedPlaylists);
    onSavedChange?.(computeAnySaved(nextSaved, updatedPlaylists, video.videoId));

    try {
      if (nextSaved) {
        await Promise.all([
          savedVideoService.saveVideo(currentUser.uid, video),
          playlistService.syncVideoInSavedPlaylist(
            currentUser.uid,
            video,
            true,
            currentUserProfile?.username,
            currentUserProfile?.displayName
          ),
        ]);
        addToast(isHindi ? 'सहेजे गए वीडियो में जोड़ा गया' : 'Saved to Watch Later', 'success');
      } else {
        await Promise.all([
          savedVideoService.unsaveVideo(currentUser.uid, video.videoId),
          playlistService.syncVideoInSavedPlaylist(
            currentUser.uid,
            video,
            false,
            currentUserProfile?.username,
            currentUserProfile?.displayName
          ),
        ]);
        addToast(isHindi ? 'सहेजे गए वीडियो से हटाया गया' : 'Removed from Watch Later', 'info');
      }
    } catch (err) {
      console.error(err);
      setIsInWatchLater(previousWatchLater);
      setPlaylists(previousPlaylists);
      onSavedChange?.(computeAnySaved(previousWatchLater, previousPlaylists, video.videoId));
    }
  };

  const handleTogglePlaylist = async (pl: Playlist) => {
    if (!video || !currentUser || updatingPlaylistIds.has(pl.playlistId)) return;
    const previousPlaylists = playlists;
    const previousWatchLater = isInWatchLater;
    const isChecked = (pl.videoIds || []).includes(video.videoId);
    const updatedPlaylists = playlists.map((p) => {
      if (p.playlistId !== pl.playlistId) return p;
      return {
        ...p,
        videoIds: isChecked
          ? (p.videoIds || []).filter((id) => id !== video.videoId)
          : [...(p.videoIds || []), video.videoId],
      };
    });
    setPlaylists(updatedPlaylists);

    const isSavedVideosPlaylist = pl.title.trim().toLowerCase() === 'saved videos';
    const nextWatchLater = isSavedVideosPlaylist ? !isChecked : isInWatchLater;
    if (isSavedVideosPlaylist) {
      setIsInWatchLater(nextWatchLater);
    }
    onSavedChange?.(computeAnySaved(nextWatchLater, updatedPlaylists, video.videoId));
    setUpdatingPlaylistIds((prev) => new Set(prev).add(pl.playlistId));

    try {
      if (isChecked) {
        await playlistService.removeVideoFromPlaylist(pl.playlistId, video.videoId);
        if (isSavedVideosPlaylist) {
          await savedVideoService.unsaveVideo(currentUser.uid, video.videoId);
        }
        addToast(isHindi ? `"${pl.title}" से हटाया गया` : `Removed from "${pl.title}"`, 'info');
      } else {
        await playlistService.addVideoToPlaylist(pl.playlistId, video.videoId, video.thumbnailUrl);
        if (isSavedVideosPlaylist) {
          await savedVideoService.saveVideo(currentUser.uid, video);
        }
        addToast(isHindi ? `"${pl.title}" में सहेजा गया` : `Saved to "${pl.title}"`, 'success');
      }
    } catch (err) {
      setPlaylists(previousPlaylists);
      setIsInWatchLater(previousWatchLater);
      onSavedChange?.(computeAnySaved(previousWatchLater, previousPlaylists, video.videoId));
      addToast(isHindi ? 'प्लेलिस्ट अपडेट करने में विफल' : 'Failed to update playlist', 'error');
    } finally {
      setUpdatingPlaylistIds((prev) => {
        const next = new Set(prev);
        next.delete(pl.playlistId);
        return next;
      });
    }
  };

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !newTitle.trim() || !video) return;

    setCreating(true);
    try {
      const created = await playlistService.createPlaylist({
        title: newTitle.trim(),
        creatorId: currentUser.uid,
        creatorUsername: currentUserProfile?.username || currentUser.email?.split('@')[0] || 'user',
        creatorDisplayName: currentUserProfile?.displayName || currentUser.displayName || 'User',
        creatorPhotoURL: currentUserProfile?.photoURL || currentUser.photoURL || '',
        isPrivate,
        initialVideoId: video.videoId,
        thumbnailUrl: video.thumbnailUrl,
      });

      const nextPlaylists = [created, ...playlists];
      setPlaylists(nextPlaylists);
      onSavedChange?.(computeAnySaved(isInWatchLater, nextPlaylists, video.videoId));
      addToast(isHindi ? `प्लेलिस्ट "${created.title}" बनाई गई!` : `Playlist "${created.title}" created!`, 'success');
      setNewTitle('');
      setIsPrivate(false);
      setShowCreateForm(false);
    } catch (err) {
      addToast(isHindi ? 'प्लेलिस्ट बनाने में विफल' : 'Failed to create playlist', 'error');
    } finally {
      setCreating(false);
    }
  };

  const filteredPlaylists = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return playlists;
    return playlists.filter((pl) => (pl.title || '').toLowerCase().includes(q));
  }, [playlists, searchQuery]);

  const savedCollectionsCount = useMemo(() => {
    if (!video) return 0;
    const inPlaylists = playlists.filter((p) => (p.videoIds || []).includes(video.videoId)).length;
    const hasSavedPlaylistDoc = playlists.some(
      (p) => (p.title || '').trim().toLowerCase() === 'saved videos' && (p.videoIds || []).includes(video.videoId)
    );
    return inPlaylists + (isInWatchLater && !hasSavedPlaylistDoc ? 1 : 0);
  }, [playlists, isInWatchLater, video]);

  if (!isOpen || !video || typeof document === 'undefined') return null;

  return createPortal(
    <div
      onClick={onClose}
      role="presentation"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/65 backdrop-blur-sm wa-backdrop-fade"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-playlist-dialog-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[440px] max-h-[88dvh] sm:max-h-[84vh] bg-white dark:bg-[#12141a] text-slate-900 dark:text-slate-100 rounded-t-2xl sm:rounded-2xl border-t sm:border border-slate-200/90 dark:border-white/10 shadow-[0_24px_60px_-15px_rgba(0,0,0,0.45)] flex flex-col overflow-hidden wa-tray-slide-up sm:wa-modal-pop"
      >
        {/* Mobile bottom-sheet grab handle */}
        <div className="sm:hidden pt-2.5 pb-0.5 flex justify-center shrink-0" aria-hidden="true">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-white/20" />
        </div>

        {/* Header */}
        <div className="px-5 pt-3.5 pb-3 sm:pt-4 border-b border-slate-100 dark:border-white/[0.07] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3
              id="save-playlist-dialog-title"
              className="text-base font-bold tracking-tight text-slate-900 dark:text-white leading-snug"
            >
              {isHindi ? 'प्लेलिस्ट में सहेजें' : 'Save to playlist'}
            </h3>
            {currentUser && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {savedCollectionsCount > 0 ? (
                  isHindi ? (
                    `${savedCollectionsCount} प्लेलिस्ट में सहेजा गया`
                  ) : (
                    `Saved in ${savedCollectionsCount} ${savedCollectionsCount === 1 ? 'list' : 'lists'}`
                  )
                ) : (
                  isHindi ? 'अपनी प्लेलिस्ट चुनें या नई बनाएं' : 'Select playlists or create a new one'
                )}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isHindi ? 'बंद करें' : 'Close'}
            className="w-10 h-10 -mr-1.5 rounded-full flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.08] hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Video Context Strip */}
        <div className="px-5 py-3 bg-slate-50/70 dark:bg-white/[0.025] border-b border-slate-100 dark:border-white/[0.07] flex items-center gap-3 shrink-0">
          <div className="w-16 aspect-video rounded-md overflow-hidden bg-slate-900 border border-slate-200/80 dark:border-white/10 shrink-0 flex items-center justify-center">
            {video.thumbnailUrl && !thumbFailed ? (
              <img
                src={video.thumbnailUrl}
                alt={video.title}
                referrerPolicy="no-referrer"
                onError={() => setThumbFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <Film className="w-4 h-4 text-slate-400" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 truncate leading-snug">
              {video.title}
            </p>
            <p className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {video.creatorDisplayName || `@${video.creatorUsername || 'creator'}`}
            </p>
          </div>
        </div>

        {/* Body */}
        {!currentUser ? (
          <div className="p-7 text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
              <Bookmark className="w-6 h-6" />
            </div>
            <div className="space-y-1 max-w-xs mx-auto">
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                {isHindi ? 'वीडियो सहेजने के लिए साइन इन करें' : 'Sign in to save this video'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {isHindi
                  ? 'बाद में देखने और अपनी कस्टम प्लेलिस्ट बनाने के लिए साइन इन करें।'
                  : 'Organize videos into Watch Later and custom playlists across your devices.'}
              </p>
            </div>
            <div className="pt-1">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate('signin');
                }}
                className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl shadow-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                {isHindi ? 'साइन इन करें' : 'Sign in'}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Search bar when user has 4+ playlists */}
            {!loading && playlists.length >= 4 && (
              <div className="px-5 pt-3 pb-1.5 shrink-0">
                <div className="relative flex items-center">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={isHindi ? 'प्लेलिस्ट खोजें...' : 'Search your playlists...'}
                    className="w-full h-10 pl-9 pr-9 bg-slate-100/80 dark:bg-white/[0.05] border border-slate-200/80 dark:border-white/[0.08] rounded-xl text-[13px] font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 dark:focus:border-blue-400 transition-colors"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label={isHindi ? 'खोज साफ़ करें' : 'Clear search'}
                      className="w-8 h-8 right-1 absolute flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Scrollable Playlist Rows */}
            <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-100 dark:divide-white/[0.06]">
              {/* Watch Later Quick Row */}
              <button
                type="button"
                onClick={handleToggleWatchLater}
                role="checkbox"
                aria-checked={isInWatchLater}
                className="w-full px-5 py-3.5 min-h-[60px] flex items-center justify-between gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-white/[0.04] active:bg-slate-100/80 dark:active:bg-white/[0.07] transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-blue-50/70 dark:focus-visible:bg-blue-500/10"
              >
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  <div
                    className={`w-11 h-8 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                      isInWatchLater
                        ? 'bg-blue-600/10 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400'
                        : 'bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Clock className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-semibold text-slate-900 dark:text-slate-100 truncate leading-snug">
                      {isHindi ? 'बाद में देखें (Saved Videos)' : 'Watch Later'}
                    </p>
                    <p className="text-[11.5px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5 truncate">
                      <Lock className="w-3 h-3 shrink-0 text-slate-400" />
                      <span>{isHindi ? 'निजी · सहेजे गए वीडियो' : 'Private · Saved Videos library'}</span>
                    </p>
                  </div>
                </div>

                <span
                  aria-hidden="true"
                  className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-all duration-150 ${
                    isInWatchLater
                      ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
                      : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-transparent'
                  }`}
                >
                  {isInWatchLater && <Check className="w-3.5 h-3.5 stroke-[2.75]" />}
                </span>
              </button>

              {/* Playlists Section */}
              {loading ? (
                <div className="px-5 py-3 space-y-3" aria-busy="true">
                  {[0, 1, 2].map((idx) => (
                    <div key={idx} className="flex items-center justify-between gap-3.5 py-1.5 animate-pulse">
                      <div className="flex items-center gap-3.5 flex-1 min-w-0">
                        <div className="w-11 h-8 rounded-md bg-slate-100 dark:bg-white/[0.06] shrink-0" />
                        <div className="space-y-1.5 flex-1">
                          <div className="h-3.5 w-36 rounded bg-slate-100 dark:bg-white/[0.06]" />
                          <div className="h-2.5 w-24 rounded bg-slate-100 dark:bg-white/[0.05]" />
                        </div>
                      </div>
                      <div className="w-5 h-5 rounded-md bg-slate-100 dark:bg-white/[0.06] shrink-0" />
                    </div>
                  ))}
                </div>
              ) : playlists.length === 0 ? (
                <div className="px-5 py-7 text-center space-y-1.5">
                  <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-white/[0.05] text-slate-400 flex items-center justify-center mx-auto">
                    <ListVideo className="w-5 h-5" />
                  </div>
                  <p className="text-[13px] font-semibold text-slate-700 dark:text-slate-300">
                    {isHindi ? 'अभी कोई कस्टम प्लेलिस्ट नहीं है' : 'No custom playlists yet'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isHindi ? 'नीचे बटन से अपनी पहली प्लेलिस्ट बनाएं।' : 'Create a playlist below to organize videos your way.'}
                  </p>
                </div>
              ) : filteredPlaylists.length === 0 ? (
                <div className="px-5 py-6 text-center">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {isHindi ? `"${searchQuery}" से कोई प्लेलिस्ट नहीं मिली` : `No playlists match "${searchQuery}"`}
                  </p>
                </div>
              ) : (
                filteredPlaylists.map((pl) => {
                  const isSaved = (pl.videoIds || []).includes(video.videoId);
                  const isUpdating = updatingPlaylistIds.has(pl.playlistId);
                  const itemCount = (pl.videoIds || []).length;

                  return (
                    <button
                      type="button"
                      key={pl.playlistId}
                      onClick={() => handleTogglePlaylist(pl)}
                      disabled={isUpdating}
                      role="checkbox"
                      aria-checked={isSaved}
                      className={`w-full px-5 py-3 min-h-[58px] flex items-center justify-between gap-3.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-blue-50/70 dark:focus-visible:bg-blue-500/10 ${
                        isSaved
                          ? 'bg-blue-50/40 dark:bg-blue-500/[0.06] hover:bg-blue-50/80 dark:hover:bg-blue-500/[0.1]'
                          : 'hover:bg-slate-50 dark:hover:bg-white/[0.04] active:bg-slate-100/80 dark:active:bg-white/[0.07]'
                      } ${isUpdating ? 'opacity-65 cursor-wait' : ''}`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0 flex-1">
                        <div className="w-11 h-8 rounded-md overflow-hidden bg-slate-100 dark:bg-white/[0.06] border border-slate-200/70 dark:border-white/[0.08] flex items-center justify-center shrink-0">
                          {pl.thumbnailUrl ? (
                            <img
                              src={pl.thumbnailUrl}
                              alt={pl.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <ListVideo className="w-4 h-4 text-slate-400" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="text-[13.5px] font-semibold text-slate-900 dark:text-slate-100 truncate leading-snug">
                            {pl.title}
                          </p>
                          <p className="text-[11.5px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5 tabular-nums">
                            {pl.isPrivate ? (
                              <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                            ) : (
                              <Globe className="w-3 h-3 text-slate-400 shrink-0" />
                            )}
                            <span>{pl.isPrivate ? (isHindi ? 'निजी' : 'Private') : (isHindi ? 'सार्वजनिक' : 'Public')}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {itemCount} {isHindi ? 'वीडियो' : itemCount === 1 ? 'video' : 'videos'}
                            </span>
                          </p>
                        </div>
                      </div>

                      <span
                        aria-hidden="true"
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-all duration-150 ${
                          isUpdating
                            ? 'border-blue-500/40 bg-transparent text-blue-600'
                            : isSaved
                            ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
                            : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-transparent'
                        }`}
                      >
                        {isUpdating ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : isSaved ? (
                          <Check className="w-3.5 h-3.5 stroke-[2.75]" />
                        ) : null}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            {/* Footer: Create New Playlist / Done */}
            <div className="px-5 py-4 pb-safe border-t border-slate-100 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] shrink-0">
              {!showCreateForm ? (
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowCreateForm(true)}
                    className="flex-1 h-11 px-4 bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white text-xs sm:text-[13px] font-semibold rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                    <span>{isHindi ? 'नई प्लेलिस्ट बनाएं' : 'New playlist'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="h-11 px-5 bg-white dark:bg-white/[0.06] hover:bg-slate-100 dark:hover:bg-white/[0.1] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 text-xs sm:text-[13px] font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {isHindi ? 'हो गया' : 'Done'}
                  </button>
                </div>
              ) : (
                <form onSubmit={handleCreatePlaylist} className="space-y-3.5">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label
                        htmlFor="new-playlist-title-input"
                        className="font-semibold text-slate-700 dark:text-slate-200"
                      >
                        {isHindi ? 'प्लेलिस्ट का नाम' : 'Playlist name'}
                      </label>
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        {newTitle.length}/80
                      </span>
                    </div>
                    <input
                      id="new-playlist-title-input"
                      ref={titleInputRef}
                      type="text"
                      required
                      maxLength={80}
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder={isHindi ? 'जैसे: पसंदीदा गाने, टेक गाइड्स...' : 'e.g. Weekend Watchlist, Tutorials...'}
                      className="w-full h-11 px-3.5 bg-white dark:bg-[#1a1d26] border border-slate-200 dark:border-white/15 rounded-xl text-[13px] font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors"
                    />
                  </div>

                  {/* Visibility Segmented Control */}
                  <div className="space-y-1.5">
                    <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {isHindi ? 'गोपनीयता' : 'Visibility'}
                    </span>
                    <div
                      role="group"
                      aria-label={isHindi ? 'प्लेलिस्ट गोपनीयता' : 'Playlist visibility'}
                      className="grid grid-cols-2 gap-1.5 p-1 bg-slate-200/70 dark:bg-white/[0.06] rounded-xl"
                    >
                      <button
                        type="button"
                        aria-pressed={!isPrivate}
                        onClick={() => setIsPrivate(false)}
                        className={`h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                          !isPrivate
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <Globe className="w-3.5 h-3.5" />
                        <span>{isHindi ? 'सार्वजनिक' : 'Public'}</span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={isPrivate}
                        onClick={() => setIsPrivate(true)}
                        className={`h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                          isPrivate
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>{isHindi ? 'निजी' : 'Private'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowCreateForm(false);
                        setNewTitle('');
                      }}
                      className="h-10 px-4 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/[0.08] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {isHindi ? 'रद्द करें' : 'Cancel'}
                    </button>
                    <button
                      type="submit"
                      disabled={creating || !newTitle.trim()}
                      className="h-10 px-5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-xl shadow-xs transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap"
                    >
                      {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>{isHindi ? 'बनाएं और सहेजें' : 'Create & Save'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
};
