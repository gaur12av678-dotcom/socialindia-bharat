import React, { useState, useEffect, useRef, useMemo } from 'react';
import { DownloadedVideo } from '../types';
import { downloadService } from '../services/downloadService';
import { playbackProgressService } from '../services/playbackProgressService';
import { useRouter } from '../hooks/useRouter';
import { useApp } from '../context/AppContext';
import { formatDuration, formatTimeAgo } from '../utils/videoUtils';
import {
  Trash2,
  Play,
  Film,
  ArrowDownToLine,
  ArrowLeft,
  Search,
  Settings,
  MoreVertical,
  X,
  HardDrive,
  RefreshCw,
  Download
} from 'lucide-react';
import { useTranslation } from '../i18n';

export const Downloads: React.FC = () => {
  const { navigate } = useRouter();
  const { addToast } = useApp();
  const { t, isHindi } = useTranslation();

  const [downloads, setDownloads] = useState<DownloadedVideo[]>([]);
  const [thumbnailUrls, setThumbnailUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'videos' | 'shorts'>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [activeRowMenuId, setActiveRowMenuId] = useState<string | null>(null);
  const [storageModalOpen, setStorageModalOpen] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [isClearingAll, setIsClearingAll] = useState(false);
  const [progressVersion, setProgressVersion] = useState(0);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const createdThumbUrlsRef = useRef<string[]>([]);

  const revokeThumbUrls = () => {
    createdThumbUrlsRef.current.forEach((url) => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore cleanup errors
      }
    });
    createdThumbUrlsRef.current = [];
  };

  const loadDownloads = async () => {
    setLoading(true);
    try {
      const items = await downloadService.getAllDownloads();
      revokeThumbUrls();
      const thumbMap: Record<string, string> = {};
      for (const item of items) {
        if (item.thumbnailBlob) {
          const objectUrl = URL.createObjectURL(item.thumbnailBlob);
          createdThumbUrlsRef.current.push(objectUrl);
          thumbMap[item.videoId] = objectUrl;
        } else if (item.thumbnailUrl) {
          thumbMap[item.videoId] = item.thumbnailUrl;
        }
      }
      setThumbnailUrls(thumbMap);
      setDownloads(items);
    } catch (err) {
      console.error('Failed to load downloads:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDownloads();
    const handleDownloadsChanged = () => {
      void loadDownloads();
    };
    const handleProgressUpdated = () => {
      setProgressVersion((v) => v + 1);
    };
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('socialindia:downloads_changed', handleDownloadsChanged);
    window.addEventListener('socialindia:playback-progress-updated', handleProgressUpdated);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('socialindia:downloads_changed', handleDownloadsChanged);
      window.removeEventListener('socialindia:playback-progress-updated', handleProgressUpdated);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      revokeThumbUrls();
    };
  }, []);

  useEffect(() => {
    if (!headerMenuOpen && !activeRowMenuId) return;
    const handleOutside = () => {
      setHeaderMenuOpen(false);
      setActiveRowMenuId(null);
    };
    window.addEventListener('click', handleOutside);
    return () => window.removeEventListener('click', handleOutside);
  }, [headerMenuOpen, activeRowMenuId]);

  const formatFileSize = (bytes: number): string => {
    if (!bytes || bytes === 0) return '0 MB';
    const mb = bytes / (1024 * 1024);
    if (mb < 1000) {
      return `${mb.toFixed(1)} MB`;
    }
    return `${(mb / 1024).toFixed(2)} GB`;
  };

  const totalStorageBytes = useMemo(
    () => downloads.reduce((acc, item) => acc + (item.sizeBytes || 0), 0),
    [downloads]
  );

  const videosCount = useMemo(() => downloads.filter((d) => !d.isShort).length, [downloads]);
  const clipsCount = useMemo(() => downloads.filter((d) => d.isShort).length, [downloads]);

  const handleDelete = async (videoId: string, title: string) => {
    setActiveRowMenuId(null);
    try {
      await downloadService.deleteDownload(videoId);
      setDownloads((prev) => prev.filter((d) => d.videoId !== videoId));
      addToast(
        isHindi ? `"${title}" को ऑफ़लाइन स्टोरेज से हटा दिया गया।` : `"${title}" removed from Downloads.`,
        'info'
      );
    } catch {
      addToast(isHindi ? 'डाउनलोड हटाने में विफल।' : 'Failed to remove download.', 'error');
    }
  };

  const handleExportToDevice = async (item: DownloadedVideo) => {
    setActiveRowMenuId(null);
    try {
      await downloadService.exportToDevice(item);
      addToast(isHindi ? 'डिवाइस पर सेव हो रहा है...' : 'Saving video to your device...', 'success');
    } catch {
      addToast(isHindi ? 'फ़ाइल एक्सपोर्ट नहीं हो सकी।' : 'Could not export video file.', 'error');
    }
  };

  const handleClearAllDownloads = async () => {
    setIsClearingAll(true);
    try {
      await downloadService.clearAllOfflineDownloads();
      setDownloads([]);
      revokeThumbUrls();
      setThumbnailUrls({});
      setConfirmClearAll(false);
      setStorageModalOpen(false);
      addToast(isHindi ? 'सभी ऑफ़लाइन डाउनलोड हटा दिए गए।' : 'All downloads deleted.', 'info');
    } catch {
      addToast(isHindi ? 'डाउनलोड साफ़ करने में विफल।' : 'Failed to clear downloads.', 'error');
    } finally {
      setIsClearingAll(false);
    }
  };

  const handlePlayDownloaded = (item: DownloadedVideo) => {
    if (item.isShort) {
      navigate('shorts', item.videoId);
    } else {
      navigate('watch', item.videoId);
    }
  };

  const filteredDownloads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return downloads.filter((d) => {
      if (filter === 'videos' && d.isShort) return false;
      if (filter === 'shorts' && !d.isShort) return false;
      if (q) {
        const hay = `${d.title} ${d.creatorDisplayName || ''} ${d.creatorUsername || ''}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [downloads, filter, searchQuery]);

  return (
    <div className="min-h-full bg-white dark:bg-[#0f0f0f] text-[#0f0f0f] dark:text-[#f1f1f1]">
      {/* YOUTUBE-STYLE MOBILE HEADER BAR */}
      <div className="md:hidden sticky top-0 z-30 bg-white/95 dark:bg-[#0f0f0f]/95 backdrop-blur-md px-3 h-14 flex items-center justify-between gap-2 border-b border-slate-100 dark:border-white/10">
        {searchOpen ? (
          <div className="flex-1 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSearchOpen(false);
                setSearchQuery('');
              }}
              className="p-2 -ml-1 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-800 dark:text-white cursor-pointer"
              aria-label={isHindi ? 'बंद करें' : 'Close search'}
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isHindi ? 'डाउनलोड्स खोजें...' : 'Search downloads'}
              className="flex-1 h-9 px-3.5 rounded-full bg-slate-100 dark:bg-[#212121] text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="p-2 rounded-full text-slate-500 dark:text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => navigate('home')}
                className="p-2 -ml-1 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-900 dark:text-white cursor-pointer shrink-0"
                title={isHindi ? 'होम पर वापस जाएं' : 'Back to Home'}
                aria-label={isHindi ? 'होम पर वापस जाएं' : 'Back to Home'}
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h1 className="text-[19px] font-bold tracking-tight truncate">
                {t('downloads_title', 'Downloads')}
              </h1>
            </div>

            <div className="flex items-center gap-0.5 shrink-0 relative">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="p-2.5 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-800 dark:text-white cursor-pointer"
                aria-label={isHindi ? 'खोजें' : 'Search downloads'}
              >
                <Search className="w-[21px] h-[21px] stroke-[2]" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmClearAll(false);
                  setStorageModalOpen(true);
                }}
                className="p-2.5 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-800 dark:text-white cursor-pointer"
                aria-label={isHindi ? 'डाउनलोड सेटिंग्स' : 'Download settings'}
              >
                <Settings className="w-[21px] h-[21px] stroke-[2]" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveRowMenuId(null);
                  setHeaderMenuOpen((prev) => !prev);
                }}
                className="p-2.5 -mr-1 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-800 dark:text-white cursor-pointer"
                aria-label={isHindi ? 'अधिक विकल्प' : 'More options'}
              >
                <MoreVertical className="w-[21px] h-[21px] stroke-[2]" />
              </button>

              {headerMenuOpen && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute right-0 top-12 w-52 bg-white dark:bg-[#212121] border border-slate-200 dark:border-white/10 rounded-xl shadow-2xl py-1.5 z-50 text-sm"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      void loadDownloads();
                    }}
                    className="w-full px-4 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-3 font-medium cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>{isHindi ? 'रीफ़्रेश करें' : 'Refresh'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      setConfirmClearAll(false);
                      setStorageModalOpen(true);
                    }}
                    className="w-full px-4 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-3 font-medium cursor-pointer"
                  >
                    <HardDrive className="w-4 h-4" />
                    <span>{isHindi ? 'स्टोरेज और सेटिंग्स' : 'Storage & settings'}</span>
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <div className="max-w-5xl mx-auto px-3.5 sm:px-6 pt-3 sm:pt-6 pb-8 space-y-4">
        {/* DESKTOP HEADER + SEARCH / SETTINGS CONTROLS */}
        <div className="hidden md:flex items-center justify-between gap-4 pb-2 border-b border-slate-200 dark:border-white/10">
          <div>
            <h1 className="text-2xl font-black tracking-tight">
              {t('downloads_title', 'Downloads')}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-medium">
              {isHindi
                ? `${downloads.length} आइटम • ${formatFileSize(totalStorageBytes)} उपयोग किया गया`
                : `${downloads.length} items • ${formatFileSize(totalStorageBytes)} used`}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isHindi ? 'डाउनलोड्स खोजें...' : 'Search downloads...'}
                className="pl-9 pr-8 py-2 w-60 rounded-full bg-slate-100 dark:bg-[#212121] text-xs font-medium text-slate-900 dark:text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setConfirmClearAll(false);
                setStorageModalOpen(true);
              }}
              className="px-3.5 py-2 rounded-full bg-slate-100 dark:bg-[#212121] hover:bg-slate-200 dark:hover:bg-[#303030] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Settings className="w-4 h-4" />
              <span>{isHindi ? 'स्टोरेज' : 'Settings'}</span>
            </button>
          </div>
        </div>

        {/* "Your downloads" HEADING + COMPACT FILTER CHIPS */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h2 className="text-[16px] sm:text-lg font-bold tracking-tight">
            {isHindi ? 'आपके डाउनलोड्स' : 'Your downloads'}
          </h2>

          {downloads.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                  filter === 'all'
                    ? 'bg-[#0f0f0f] text-white dark:bg-white dark:text-[#0f0f0f]'
                    : 'bg-slate-100 dark:bg-[#272727] text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-[#3f3f3f]'
                }`}
              >
                {isHindi ? `सभी (${downloads.length})` : `All (${downloads.length})`}
              </button>
              <button
                type="button"
                onClick={() => setFilter('videos')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                  filter === 'videos'
                    ? 'bg-[#0f0f0f] text-white dark:bg-white dark:text-[#0f0f0f]'
                    : 'bg-slate-100 dark:bg-[#272727] text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-[#3f3f3f]'
                }`}
              >
                {isHindi ? `वीडियो (${videosCount})` : `Videos (${videosCount})`}
              </button>
              <button
                type="button"
                onClick={() => setFilter('shorts')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                  filter === 'shorts'
                    ? 'bg-[#0f0f0f] text-white dark:bg-white dark:text-[#0f0f0f]'
                    : 'bg-slate-100 dark:bg-[#272727] text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-[#3f3f3f]'
                }`}
              >
                {isHindi ? `क्लिप्स (${clipsCount})` : `Clips (${clipsCount})`}
              </button>
            </div>
          )}
        </div>

        {/* DOWNLOADS LIST */}
        {loading ? (
          <div className="space-y-3.5">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="flex gap-3 animate-pulse">
                <div className="w-40 sm:w-48 aspect-video rounded-xl bg-slate-200 dark:bg-[#212121] shrink-0" />
                <div className="flex-1 space-y-2 py-1">
                  <div className="h-4 bg-slate-200 dark:bg-[#212121] rounded w-11/12" />
                  <div className="h-4 bg-slate-200 dark:bg-[#212121] rounded w-3/5" />
                  <div className="h-3 bg-slate-200 dark:bg-[#212121] rounded w-2/5 mt-1" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredDownloads.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
            <div className="w-20 h-20 rounded-full bg-slate-100 dark:bg-[#212121] text-slate-700 dark:text-slate-200 flex items-center justify-center mb-4">
              <ArrowDownToLine className="w-9 h-9" />
            </div>
            <h3 className="text-base sm:text-lg font-bold">
              {searchQuery.trim()
                ? (isHindi ? 'कोई मेल खाने वाला डाउनलोड नहीं मिला' : 'No matching downloads')
                : t('downloads_empty', isHindi ? 'कोई डाउनलोड नहीं है' : 'Videos you download will appear here')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-sm mt-1.5 leading-relaxed">
              {searchQuery.trim()
                ? (isHindi ? 'कोई अन्य कीवर्ड आज़माएँ या खोज साफ़ करें।' : 'Try a different keyword or clear your search filter.')
                : (isHindi
                    ? 'ऑफ़लाइन देखने के लिए किसी भी वीडियो या क्लिप पर डाउनलोड बटन दबाएं।'
                    : 'Download videos and Clips while online to watch them anytime without an internet connection.')}
            </p>
            {searchQuery.trim() ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="mt-5 px-5 py-2 rounded-full bg-[#065fd4] dark:bg-[#3ea6ff] text-white dark:text-[#0f0f0f] text-xs font-bold cursor-pointer"
              >
                {isHindi ? 'खोज साफ़ करें' : 'Clear search'}
              </button>
            ) : isOnline ? (
              <button
                type="button"
                onClick={() => navigate('home')}
                className="mt-5 px-5 py-2.5 rounded-full bg-[#065fd4] dark:bg-[#3ea6ff] text-white dark:text-[#0f0f0f] text-xs font-bold cursor-pointer shadow-sm"
              >
                {isHindi ? 'वीडियो खोजें' : 'Find videos to watch'}
              </button>
            ) : null}
          </div>
        ) : (
          <div className="space-y-3.5" data-progress-version={progressVersion}>
            {filteredDownloads.map((item) => {
              const thumbSrc = thumbnailUrls[item.videoId] || item.thumbnailUrl;
              const progressPct = playbackProgressService.getProgressPercent(item.videoId, item.duration);
              const isMenuOpen = activeRowMenuId === item.videoId;

              return (
                <div
                  key={item.videoId}
                  onClick={() => handlePlayDownloaded(item)}
                  className="flex items-start gap-3 sm:gap-4 rounded-xl hover:bg-slate-50 dark:hover:bg-white/[0.04] p-1 -mx-1 transition-colors cursor-pointer group relative"
                >
                  {/* 16:9 Thumbnail + Duration + Red Resume Bar (YouTube Mobile Layout) */}
                  <div className="relative w-40 sm:w-48 aspect-video rounded-xl overflow-hidden bg-slate-900 shrink-0">
                    {thumbSrc ? (
                      <img
                        src={thumbSrc}
                        alt={item.title}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-800 to-slate-950 text-white p-2">
                        <Film className="w-7 h-7 text-slate-400" />
                      </div>
                    )}

                    {/* Clips indicator badge */}
                    {item.isShort && (
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 text-white text-[10px] font-bold">
                        {isHindi ? 'क्लिप' : 'Clip'}
                      </span>
                    )}

                    {/* Duration pill */}
                    {item.duration > 0 && (
                      <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-white text-[10px] font-bold tracking-tight">
                        {formatDuration(item.duration)}
                      </span>
                    )}

                    {/* YouTube-style Watch Progress Red Bar */}
                    {progressPct > 0 && (
                      <div className="absolute bottom-0 inset-x-0 h-[3px] bg-white/30">
                        <div
                          className="h-full bg-[#ff0000]"
                          style={{ width: `${Math.min(100, Math.max(4, progressPct))}%` }}
                        />
                      </div>
                    )}
                  </div>

                  {/* Metadata Column */}
                  <div className="flex-1 min-w-0 pt-0.5 space-y-1">
                    <h3 className="text-[13.5px] sm:text-[15px] font-semibold leading-[1.3] line-clamp-2 text-[#0f0f0f] dark:text-[#f1f1f1]">
                      {item.title}
                    </h3>

                    <div className="flex items-center gap-1.5 text-xs text-[#606060] dark:text-[#aaaaaa] min-w-0">
                      <span
                        className="w-4 h-4 rounded-full bg-slate-700 dark:bg-[#aaaaaa] text-white dark:text-[#0f0f0f] flex items-center justify-center shrink-0"
                        title={isHindi ? 'डाउनलोड किया गया' : 'Downloaded'}
                      >
                        <ArrowDownToLine className="w-2.5 h-2.5 stroke-[2.8]" />
                      </span>
                      <span className="truncate font-medium">
                        {item.creatorDisplayName || item.creatorUsername}
                      </span>
                    </div>

                    <p className="text-[11.5px] text-[#606060] dark:text-[#aaaaaa] truncate">
                      {formatFileSize(item.sizeBytes)} • {formatTimeAgo(item.downloadedAt)}
                    </p>
                  </div>

                  {/* 3-Dot Action Menu */}
                  <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        setActiveRowMenuId(isMenuOpen ? null : item.videoId);
                      }}
                      className="p-2 -mr-1.5 rounded-full hover:bg-slate-200/70 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 cursor-pointer"
                      aria-label={isHindi ? 'वीडियो विकल्प' : 'Video options'}
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>

                    {isMenuOpen && (
                      <div className="absolute right-0 top-9 w-52 bg-white dark:bg-[#212121] border border-slate-200 dark:border-white/10 rounded-xl shadow-2xl py-1.5 z-40 text-xs sm:text-sm">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveRowMenuId(null);
                            handlePlayDownloaded(item);
                          }}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-3 font-medium cursor-pointer"
                        >
                          <Play className="w-4 h-4" />
                          <span>{isHindi ? 'चलाएं' : 'Play'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleExportToDevice(item)}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-3 font-medium cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                          <span>{isHindi ? 'डिवाइस में सेव करें (.mp4)' : 'Save to device (.mp4)'}</span>
                        </button>
                        <div className="h-px bg-slate-100 dark:bg-white/10 my-1" />
                        <button
                          type="button"
                          onClick={() => void handleDelete(item.videoId, item.title)}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 flex items-center gap-3 font-semibold cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>{isHindi ? 'डाउनलोड से हटाएं' : 'Delete from downloads'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* OFFLINE STORAGE & SETTINGS MODAL */}
      {storageModalOpen && (
        <div
          onClick={() => setStorageModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white dark:bg-[#212121] rounded-t-2xl sm:rounded-2xl p-5 space-y-4 shadow-2xl border border-slate-200 dark:border-white/10"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <HardDrive className="w-5 h-5 text-blue-600 dark:text-[#3ea6ff]" />
                <h3 className="text-base font-bold">
                  {isHindi ? 'डाउनलोड स्टोरेज' : 'Downloads & Storage'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setStorageModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#161616] border border-slate-200/80 dark:border-white/10 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-slate-600 dark:text-slate-400">
                  {isHindi ? 'ऑफ़लाइन उपयोग किया गया स्टोरेज' : 'Offline storage used'}
                </span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {formatFileSize(totalStorageBytes)}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{isHindi ? 'वीडियो' : 'Videos'}: {videosCount}</span>
                <span>{isHindi ? 'क्लिप्स' : 'Clips'}: {clipsCount}</span>
              </div>
            </div>

            {downloads.length > 0 && (
              <div className="pt-1">
                {!confirmClearAll ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(true)}
                    className="w-full py-2.5 px-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/50 text-rose-600 dark:text-rose-400 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>{isHindi ? 'सभी डाउनलोड हटाएं' : 'Delete all downloads'}</span>
                  </button>
                ) : (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 space-y-2.5">
                    <p className="text-xs font-semibold text-rose-700 dark:text-rose-300 text-center">
                      {isHindi
                        ? `क्या आप वाकई सभी ${downloads.length} डाउनलोड हटाना चाहते हैं?`
                        : `Delete all ${downloads.length} downloaded items from this device?`}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmClearAll(false)}
                        className="flex-1 py-2 rounded-lg bg-white dark:bg-[#2b2b2b] text-xs font-bold cursor-pointer"
                      >
                        {isHindi ? 'रद्द करें' : 'Cancel'}
                      </button>
                      <button
                        type="button"
                        disabled={isClearingAll}
                        onClick={() => void handleClearAllDownloads()}
                        className="flex-1 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                      >
                        {isClearingAll
                          ? (isHindi ? 'हटाया जा रहा है...' : 'Deleting...')
                          : (isHindi ? 'हां, सभी हटाएं' : 'Delete all')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
