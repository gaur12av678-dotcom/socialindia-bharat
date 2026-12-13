import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { useRouter } from '../hooks/useRouter';
import { savedVideoService } from '../services/savedVideoService';
import { playlistService } from '../services/playlistService';
import { SavedVideo } from '../types';
import { Bookmark, X } from 'lucide-react';
import { useTranslation } from '../i18n';

export const SavedVideos: React.FC = () => {
  const { currentUser, currentUserProfile, addToast, loading: appLoading } = useApp();
  const { navigate } = useRouter();
  const { t, isHindi, formatTime } = useTranslation();
  const activeUid = currentUser?.uid || currentUserProfile?.uid || '';

  const [savedVideos, setSavedVideos] = useState<SavedVideo[]>(() =>
    activeUid ? savedVideoService.getCachedSavedVideos(activeUid) : []
  );
  const [loading, setLoading] = useState(() =>
    activeUid ? savedVideoService.getCachedSavedVideos(activeUid).length === 0 : true
  );

  const fetchSaved = async () => {
    if (!activeUid) {
      if (!appLoading) {
        setSavedVideos([]);
        setLoading(false);
      }
      return;
    }
    const cached = savedVideoService.getCachedSavedVideos(activeUid);
    if (cached.length > 0) {
      setSavedVideos(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    if (!currentUser?.uid) return;
    try {
      const [items, userPlaylists] = await Promise.all([
        savedVideoService.getSavedVideos(currentUser.uid),
        playlistService.getUserPlaylists(
          currentUser.uid,
          currentUserProfile?.username,
          currentUserProfile?.displayName
        ).catch(() => [])
      ]);

      const mergedMap = new Map<string, SavedVideo>();
      items.forEach(item => {
        if (item?.videoId) mergedMap.set(item.videoId, item);
      });

      const savedPlaylist = userPlaylists.find(
        p => (p.title || '').trim().toLowerCase() === 'saved videos'
      );
      if (savedPlaylist && savedPlaylist.videoIds && savedPlaylist.videoIds.length > 0) {
        const missingIds = savedPlaylist.videoIds.filter(id => id && !mergedMap.has(id));
        if (missingIds.length > 0) {
          const { videos } = await playlistService.getPlaylistWithVideos(savedPlaylist.playlistId, false);
          for (const vid of videos) {
            if (!vid?.videoId || mergedMap.has(vid.videoId)) continue;
            if (!savedVideoService.isSavedSync(currentUser.uid, vid.videoId)) {
              savedVideoService.saveVideo(currentUser.uid, vid).catch(() => {});
            }
            mergedMap.set(vid.videoId, {
              videoId: vid.videoId,
              title: vid.title || 'Video',
              thumbnailUrl: vid.thumbnailUrl || '',
              creatorUsername: vid.creatorUsername || '',
              creatorDisplayName: vid.creatorDisplayName || 'Creator',
              savedAt: savedPlaylist.updatedAt || new Date().toISOString()
            });
          }
        }
      }

      const mergedList = Array.from(mergedMap.values()).sort(
        (a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime()
      );
      setSavedVideos(mergedList);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSaved();
    const handleSavedChanged = () => {
      if (activeUid) {
        setSavedVideos(savedVideoService.getCachedSavedVideos(activeUid));
      }
    };
    const handlePlaylistChanged = () => {
      fetchSaved();
    };
    window.addEventListener('socialindia:saved_changed', handleSavedChanged);
    window.addEventListener('socialindia:playlist_changed', handlePlaylistChanged);
    return () => {
      window.removeEventListener('socialindia:saved_changed', handleSavedChanged);
      window.removeEventListener('socialindia:playlist_changed', handlePlaylistChanged);
    };
  }, [activeUid, currentUser?.uid, appLoading]);

  const handleUnsave = async (e: React.MouseEvent, videoId: string) => {
    e.stopPropagation();
    if (!currentUser) return;
    try {
      await Promise.all([
        savedVideoService.unsaveVideo(currentUser.uid, videoId),
        playlistService.syncVideoInSavedPlaylist(
          currentUser.uid,
          { videoId },
          false,
          currentUserProfile?.username,
          currentUserProfile?.displayName
        )
      ]);
      setSavedVideos(prev => prev.filter(item => item.videoId !== videoId));
      addToast(isHindi ? 'सहेजे गए वीडियो से हटा दिया गया।' : 'Removed from saved videos.', 'info');
    } catch (err) {
      addToast(isHindi ? 'हटाने में विफल।' : 'Failed to unsave video.', 'error');
    }
  };

  if (appLoading && !activeUid) {
    return (
      <div className="p-4 md:p-6 space-y-6 max-w-4xl mx-auto animate-pulse">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-200 dark:bg-slate-800" />
          <div className="space-y-1.5">
            <div className="h-4 w-36 rounded-lg bg-slate-200 dark:bg-slate-800" />
            <div className="h-3 w-52 rounded-lg bg-slate-200 dark:bg-slate-800" />
          </div>
        </div>
        <div className="space-y-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="flex gap-4 p-4 border border-slate-100 dark:border-slate-800 rounded-2xl">
              <div className="w-40 aspect-video bg-slate-200 dark:bg-slate-800 rounded-xl" />
              <div className="flex-1 space-y-2 py-1">
                <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded-lg w-2/3" />
                <div className="h-3 bg-slate-200 dark:bg-slate-800 rounded-lg w-1/3" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!activeUid) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <Bookmark className="w-12 h-12 text-slate-400 mb-4" />
        <h3 className="text-base font-extrabold text-slate-800 dark:text-slate-100">
          {isHindi ? 'सहेजे गए वीडियो देखने के लिए साइन इन करें' : 'Sign in to view saved videos'}
        </h3>
        <p className="text-xs text-slate-500 mt-1">
          {isHindi ? 'बाद में देखने के लिए सहेजे गए वीडियो की सूची रखें।' : "Keep track of videos you've saved for later watch."}
        </p>
        <button
          onClick={() => navigate('signin')}
          className="mt-5 px-6 py-2.5 bg-[#065fd4] hover:bg-[#054fb1] text-white font-bold text-xs rounded-full shadow-md cursor-pointer"
        >
          {t('sign_in', 'Sign In')}
        </button>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-4xl mx-auto">
      
      {/* Title Header */}
      <div className="flex items-center gap-2.5">
        <div className="p-2.5 bg-blue-50 dark:bg-blue-950/20 border border-blue-100 dark:border-blue-900/30 text-blue-500 rounded-xl">
          <Bookmark className="w-5 h-5 text-blue-500" />
        </div>
        <div>
          <h2 className="text-base font-extrabold text-slate-800 dark:text-slate-100 uppercase tracking-tight">
            {t('saved_title', 'Saved Videos')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-500 mt-0.5">
            {isHindi ? 'SocialIndia पर बाद में देखने के लिए आपका निजी संग्रह' : 'Your personal watch later collection of videos on SocialIndia'}
          </p>
        </div>
      </div>

      {loading ? (
        <div className="space-y-4 animate-pulse">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="flex gap-4 p-4 border border-slate-100 rounded-2xl">
              <div className="w-40 aspect-video bg-slate-200 dark:bg-slate-800 rounded-xl" />
              <div className="flex-1 space-y-2 py-1">
                <div className="h-4.5 bg-slate-200 dark:bg-slate-800 rounded-lg w-2/3" />
                <div className="h-3.5 bg-slate-200 dark:bg-slate-800 rounded-lg w-1/3" />
              </div>
            </div>
          ))}
        </div>
      ) : savedVideos.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
          <div className="w-16 h-16 bg-blue-50 dark:bg-blue-900/10 text-blue-500 rounded-2xl flex items-center justify-center mb-4 border border-blue-100 dark:border-blue-900/20 shadow-sm">
            <Bookmark className="w-7 h-7" />
          </div>
          <h4 className="text-base font-extrabold text-slate-800 dark:text-slate-100 uppercase tracking-tight">
            {t('saved_empty', "You haven't saved any videos")}
          </h4>
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-1 max-w-sm">
            {isHindi ? 'किसी भी वीडियो के पेज पर "सेव" बटन दबाकर उसे यहाँ जोड़ें!' : 'Tap the "Save" bookmark button on any video watch page to save it for later review!'}
          </p>
          <button
            onClick={() => navigate('home')}
            className="mt-4 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-md cursor-pointer"
          >
            {isHindi ? 'वीडियो खोजें' : 'Find Videos to Save'}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {savedVideos.map((item) => {
            const watchUrl = `#/watch/${item.videoId}`;
            return (
              <div
                key={item.videoId}
                className="flex gap-4 p-3 bg-white dark:bg-[#0f0f0f] border border-slate-100 dark:border-[#272727] rounded-2xl hover:shadow-md transition-all group relative"
              >
                <a 
                  href={watchUrl}
                  draggable={true}
                  title={item.title}
                  onClick={(e) => {
                    if (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey) return;
                    e.preventDefault();
                    navigate('watch', item.videoId, { resume: '0' });
                  }}
                  className="w-32 sm:w-44 aspect-video bg-slate-100 dark:bg-[#272727] rounded-xl overflow-hidden shrink-0 block cursor-pointer"
                >
                  <img 
                    src={item.thumbnailUrl} 
                    alt={item.title} 
                    draggable={false} 
                    className="w-full h-full object-cover pointer-events-none select-none" 
                  />
                </a>
                <div className="flex-1 min-w-0 flex flex-col justify-between py-1 pr-8">
                  <div>
                    <a
                      href={watchUrl}
                      draggable={true}
                      title={item.title}
                      onClick={(e) => {
                        if (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey) return;
                        e.preventDefault();
                        navigate('watch', item.videoId, { resume: '0' });
                      }}
                      className="block text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-100 leading-snug line-clamp-2 group-hover:text-blue-600 transition-colors cursor-pointer"
                    >
                      {item.title}
                    </a>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold mt-1 truncate">
                      {item.creatorDisplayName}
                    </p>
                  </div>
                  <p className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">
                    {isHindi ? `${formatTime(item.savedAt)} सहेजा गया` : `Saved ${formatTime(item.savedAt)}`}
                  </p>
                </div>

              {/* Remove button from Saved list row */}
              <button
                onClick={(e) => handleUnsave(e, item.videoId)}
                className="absolute top-3 right-3 p-1.5 bg-slate-50 hover:bg-rose-50 text-slate-400 hover:text-rose-500 dark:bg-slate-950 dark:hover:bg-rose-950/20 rounded-lg cursor-pointer transition-colors"
                title={isHindi ? 'सहेजे गए वीडियो से हटाएं' : 'Remove from Saved'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
