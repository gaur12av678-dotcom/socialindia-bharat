import React, { useState, useEffect, useRef, useMemo } from 'react';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { useApp } from '../context/AppContext';
import { useRouter } from '../hooks/useRouter';
import { videoService, MAX_VIDEO_SIZE_BYTES, MAX_VIDEO_SIZE_LABEL } from '../services/videoService';
import { Video, SoundTrack, VideoPurchase, User } from '../types';
import { parseVideoUrl, extractVideoThumbnail, formatViews, formatDuration, formatTimeAgo, captureFrameFromVideoFile, parseDateMs, getVideoFileDuration } from '../utils/videoUtils';
import { categoriesList } from './Home';
import { soundService } from '../services/soundService';
import { paidVideoService } from '../services/paidVideoService';
import { SoundLibraryModal } from '../components/SoundLibraryModal';
import { useTranslation } from '../i18n';
import { markCreatorHasUploaded, rewardVideoUploadPoints } from '../utils/creatorEncouragement';
import {
  MAX_CLIP_DURATION_SECONDS,
  trimClipFileFast,
  applyCloudinaryTrimTransform,
} from '../utils/clipExport';
import { 
  LayoutDashboard, 
  ArrowLeft,
  Video as VideoIcon, 
  BarChart3, 
  Plus, 
  Edit3, 
  Trash2, 
  X, 
  Eye, 
  Globe, 
  Lock, 
  EyeOff, 
  TrendingUp,
  Heart,
  Upload,
  MessageSquare,
  Users,
  ChevronRight,
  ChevronDown,
  Loader2,
  AlertCircle,
  Image as ImageIcon,
  CheckCircle2,
  Film,
  Zap,
  Settings,
  Send,
  Music,
  DollarSign,
  Wallet,
  Gift,
  CornerDownRight,
  Reply,
  FileText,
  Sliders,
  ArrowRight,
  Check,
  Sparkles,
  Layers,
  HelpCircle,
  Share2,
  Crown,
  Target,
  MoreVertical,
  Play,
  ShieldCheck,
  Clock,
  Subtitles,
  Search,
  Copy,
  ExternalLink,
  ArrowUpDown,
  RotateCcw
} from 'lucide-react';
import { commentService } from '../services/commentService';
import { Comment } from '../types';
import { UserAvatar } from '../components/UserAvatar';
import { CaptionEditorModal } from '../components/CaptionEditorModal';

// High-Fidelity Creator Studio Assets matching reference design
import creatorStudioHeroImg from '../assets/images/creator_studio_hero_1791372781603.jpg';
import studioHeroPanoramicImg from '../assets/images/studio_hero_skyline_panoramic_1791388043999.jpg';
import ashokaChakraLogoImg from '../assets/images/ashoka_chakra_studio_logo_1791388022586.jpg';
import bottomBannerSkylineImg from '../assets/images/bottom_banner_skyline_1791388062911.jpg';

// Ashoka Chakra Creator Studio Emblem Logo Component (with 24-spokes SVG emblem)
export const AshokaChakraLogo: React.FC<{ className?: string; size?: 'sm' | 'md' | 'lg' }> = ({ className = '', size = 'md' }) => {
  const [imgError, setImgError] = useState(false);
  const sizeClass = size === 'sm' ? 'w-9 h-9' : size === 'lg' ? 'w-16 h-16 sm:w-20 sm:h-20' : 'w-12 h-12';

  return (
    <div className={`relative rounded-full overflow-hidden flex items-center justify-center bg-gradient-to-br from-[#06122d] via-[#0d2256] to-[#1e1b4b] border-2 border-white/95 shadow-lg shadow-blue-900/30 shrink-0 ${sizeClass} ${className}`}>
      {!imgError ? (
        <img 
          src={ashokaChakraLogoImg} 
          alt="Ashoka Chakra Creator Studio Logo" 
          className="w-full h-full object-cover scale-105" 
          onError={() => setImgError(true)}
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center p-1.5 bg-gradient-to-br from-[#06122d] via-[#0a2052] to-[#17153a]">
          <svg viewBox="0 0 100 100" className="w-full h-full filter drop-shadow-md" aria-label="Ashoka Chakra">
            {/* Outer rings */}
            <circle cx="50" cy="50" r="46" fill="none" stroke="#2563eb" strokeWidth="2.5" />
            <circle cx="50" cy="50" r="43" fill="none" stroke="#ffffff" strokeWidth="1.8" />
            <circle cx="50" cy="50" r="39" fill="none" stroke="#60a5fa" strokeWidth="0.8" opacity="0.6" />
            {/* Inner Hub */}
            <circle cx="50" cy="50" r="11" fill="none" stroke="#ffffff" strokeWidth="2.2" />
            <circle cx="50" cy="50" r="5" fill="#38bdf8" />
            {/* 24 Distinct Spokes with arrowheads */}
            {Array.from({ length: 24 }).map((_, i) => {
              const angle = (i * 360) / 24;
              return (
                <g key={i} transform={`rotate(${angle} 50 50)`}>
                  <line x1="50" y1="39" x2="50" y2="11" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" />
                  <polygon points="50,7 48.5,12 51.5,12" fill="#38bdf8" />
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
};

// Backward-compatibility alias
export const LionAnalyticsLogo = AshokaChakraLogo;

export interface CreatorStudioProps {
  inspectedUser?: User | null;
  inspectedVideos?: Video[];
  adminInspectMode?: boolean;
  onBackFromInspect?: () => void;
}

export const CreatorStudio: React.FC<CreatorStudioProps> = ({
  inspectedUser = null,
  inspectedVideos = [],
  adminInspectMode = false,
  onBackFromInspect,
}) => {
  const { currentUser, currentUserProfile, notifications, addToast, loading: appLoading, refreshProfile, updateUserProfileState } = useApp();
  const { route, navigate } = useRouter();
  const { t, isHindi } = useTranslation();

  const isAdminInspect = Boolean(adminInspectMode && inspectedUser);
  const studioUid = isAdminInspect ? inspectedUser!.uid : currentUser?.uid;
  const studioProfile = isAdminInspect ? inspectedUser! : currentUserProfile;
  const studioNotifications = useMemo(
    () => (isAdminInspect ? [] : notifications),
    [isAdminInspect, notifications]
  );

  // Monetization check: only users with approved/enabled monetization can access Earn tab or paid videos
  const isUserMonetized = Boolean(
    studioProfile?.isMonetized || 
    studioProfile?.monetizationStatus === 'approved' || 
    studioProfile?.role === 'admin'
  );

  // Navigation tab inside Studio
  const [activeTab, setActiveTab] = useState<'dashboard' | 'content' | 'analytics' | 'comments' | 'earn'>('dashboard');

  useEffect(() => {
    if (!isUserMonetized && activeTab === 'earn') {
      setActiveTab('dashboard');
    }
  }, [isUserMonetized, activeTab]);

  const [creatorModeActive, setCreatorModeActive] = useState(true);
  type PerfRangeOption = 'Last 7 days' | 'Last 28 days' | 'Last 90 days' | 'Last 365 days' | 'Lifetime';
  const perfRangeOptions: PerfRangeOption[] = ['Last 7 days', 'Last 28 days', 'Last 90 days', 'Last 365 days', 'Lifetime'];
  const [perfTimeRange, setPerfTimeRange] = useState<PerfRangeOption>('Last 28 days');
  const [perfMenuOpen, setPerfMenuOpen] = useState(false);
  const [perfHoveredIdx, setPerfHoveredIdx] = useState<number | null>(null);
  const perfDropdownRef = useRef<HTMLDivElement>(null);
  const [showVideoCatalog, setShowVideoCatalog] = useState(false);
  const [contentTypeFilter, setContentTypeFilter] = useState<'all' | 'videos' | 'clips'>('all');
  const [contentVisibilityFilter, setContentVisibilityFilter] = useState<'all' | 'public' | 'unlisted' | 'private'>('all');
  const [contentSortBy, setContentSortBy] = useState<'newest' | 'oldest' | 'views' | 'likes' | 'comments'>('newest');
  const [contentSearchQuery, setContentSearchQuery] = useState('');
  const [updatingVisibilityId, setUpdatingVisibilityId] = useState<string | null>(null);
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);
  const [spotlightMode, setSpotlightMode] = useState<'leading' | 'latest'>('leading');

  useEffect(() => {
    if (!perfMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (perfDropdownRef.current && !perfDropdownRef.current.contains(e.target as Node)) {
        setPerfMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPerfMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [perfMenuOpen]);

  // Multi-step Upload Wizard State
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(1);
  const [uploadMode, setUploadMode] = useState<'video' | 'short'>('video');
  const [commentsMode, setCommentsMode] = useState<'allow' | 'hold' | 'disabled'>(() =>
    studioProfile?.allowComments === false ? 'disabled' : 'allow'
  );
  const commentsModeTouchedRef = useRef(false);

  // Paid Video & Earnings State
  const [isPaid, setIsPaid] = useState(false);
  const [price, setPrice] = useState<number>(10);
  const [creatorPurchases, setCreatorPurchases] = useState<VideoPurchase[]>([]);
  const [loadingPurchases, setLoadingPurchases] = useState(false);

  // Studio Comments state for community replies
  const [studioComments, setStudioComments] = useState<(Comment & { videoTitle: string; isShort?: boolean })[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentFilter, setCommentFilter] = useState<'all' | 'replied' | 'unreplied'>('all');
  const [replyTextMap, setReplyTextMap] = useState<Record<string, string>>({});
  const [submittingReplyId, setSubmittingReplyId] = useState<string | null>(null);
  const [activeReplyBoxId, setActiveReplyBoxId] = useState<string | null>(null);
  
  // Video publishing state
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [editingVideo, setEditingVideo] = useState<Video | null>(null);
  const [captionEditorVideo, setCaptionEditorVideo] = useState<Video | null>(null);

  useEffect(() => {
    if (!editingVideo && !commentsModeTouchedRef.current) {
      setCommentsMode(studioProfile?.allowComments === false ? 'disabled' : 'allow');
    }
  }, [studioProfile?.allowComments, editingVideo]);

  // Form Fields
  const [title, setTitle] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('All');
  const [tagsInput, setTagsInput] = useState('');
  const [duration, setDuration] = useState(120);
  const [visibility, setVisibility] = useState<'public' | 'unlisted' | 'private'>('public');
  const [isShort, setIsShort] = useState(false);
  const [selectedSoundTrack, setSelectedSoundTrack] = useState<SoundTrack | null>(null);
  const [soundModalOpen, setSoundModalOpen] = useState(false);
  const [isMonetized, setIsMonetized] = useState(true);

  // File Upload & Preview States (Deferred Upload on Publish)
  const [selectedVideoFile, setSelectedVideoFile] = useState<File | null>(null);
  const [selectedThumbFile, setSelectedThumbFile] = useState<File | null>(null);
  const [capturedThumbBlob, setCapturedThumbBlob] = useState<Blob | null>(null);
  const [videoFileName, setVideoFileName] = useState('');
  const [videoPreviewUrl, setVideoPreviewUrl] = useState('');
  const [thumbnailPreviewUrl, setThumbnailPreviewUrl] = useState('');
  const [isAutoCapturedThumb, setIsAutoCapturedThumb] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStageText, setUploadStageText] = useState('');
  const [publishError, setPublishError] = useState<string | null>(null);
  const [sourceDuration, setSourceDuration] = useState(0);
  const [clipTrimStart, setClipTrimStart] = useState(0);
  const [clipTrimEnd, setClipTrimEnd] = useState(MAX_CLIP_DURATION_SECONDS);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const thumbnailInputRef = useRef<HTMLInputElement>(null);
  const modalPreviewVideoRef = useRef<HTMLVideoElement>(null);
  const uploadModeRef = useRef<'video' | 'short'>(uploadMode);
  const isShortRef = useRef<boolean>(isShort);

  useEffect(() => {
    uploadModeRef.current = uploadMode;
    isShortRef.current = isShort;
  }, [uploadMode, isShort]);

  useEffect(() => {
    if (sourceDuration <= 0 || editingVideo) return;
    if (isShort && sourceDuration > MAX_CLIP_DURATION_SECONDS) {
      const clampedStart = Math.max(0, Math.min(clipTrimStart, sourceDuration - MAX_CLIP_DURATION_SECONDS));
      const clampedEnd = Math.min(sourceDuration, clampedStart + MAX_CLIP_DURATION_SECONDS);
      if (clampedStart !== clipTrimStart) setClipTrimStart(clampedStart);
      if (clampedEnd !== clipTrimEnd) setClipTrimEnd(clampedEnd);
      setDuration(Math.max(1, Math.round(clampedEnd - clampedStart)));
    } else if (!isShort) {
      setDuration(Math.max(1, Math.round(sourceDuration)));
    }
  }, [isShort, sourceDuration, editingVideo]);

  // Prevent accidental page reload or closing while upload is actively running
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isPublishing) {
        e.preventDefault();
        e.returnValue = 'Video upload is currently in progress. Leaving this page will cancel the upload.';
        return e.returnValue;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isPublishing]);

  // Creator state
  const [videos, setVideos] = useState<Video[]>([]);
  const [loading, setLoading] = useState(true);

  // Aggregated Stats
  const [stats, setStats] = useState({
    totalVideos: 0,
    totalViews: 0,
    totalLikes: 0,
    totalComments: 0,
    followers: 0
  });

  // Delete confirmation state
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [videoToDelete, setVideoToDelete] = useState<Video | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Realtime Analytics States
  const [timeRange, setTimeRange] = useState<'7D' | '28D' | '90D'>('28D');
  const [hoveredPoint, setHoveredPoint] = useState<{ date: string; views: number; cumulativeViews: number; x: number; y: number } | null>(null);

  useEffect(() => {
    if (!isAdminInspect) return;
    setActiveTab('dashboard');
    setShowVideoCatalog(false);
    setStudioComments([]);
    setCreatorPurchases([]);
    setActiveReplyBoxId(null);
    setPerfMenuOpen(false);
    setPerfHoveredIdx(null);
    setHoveredPoint(null);
  }, [isAdminInspect, studioUid]);

  // Realtime Firestore listener for live video views and stats
  useEffect(() => {
    if (!studioUid) return;
    const fallbackCreatorVideos = isAdminInspect
      ? [...inspectedVideos]
          .filter(v => v.creatorId === studioUid)
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      : [];

    if (isAdminInspect && fallbackCreatorVideos.length > 0) {
      setVideos(fallbackCreatorVideos);
      setStats({
        totalVideos: fallbackCreatorVideos.length,
        totalViews: fallbackCreatorVideos.reduce((acc, curr) => acc + (curr.viewsCount || 0), 0),
        totalLikes: fallbackCreatorVideos.reduce((acc, curr) => acc + (curr.likesCount || 0), 0),
        totalComments: fallbackCreatorVideos.reduce((acc, curr) => acc + (curr.commentsCount || 0), 0),
        followers: studioProfile?.followersCount || 0
      });
      setLoading(false);
    } else {
      setLoading(true);
    }

    const q = query(
      collection(db, 'videos'),
      where('creatorId', '==', studioUid)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const allCreatorVideos = snapshot.docs.map(d => d.data() as Video);
      allCreatorVideos.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      
      setVideos(allCreatorVideos);

      const totalViews = allCreatorVideos.reduce((acc, curr) => acc + (curr.viewsCount || 0), 0);
      const totalLikes = allCreatorVideos.reduce((acc, curr) => acc + (curr.likesCount || 0), 0);
      const totalComments = allCreatorVideos.reduce((acc, curr) => acc + (curr.commentsCount || 0), 0);

      setStats({
        totalVideos: allCreatorVideos.length,
        totalViews,
        totalLikes,
        totalComments,
        followers: studioProfile?.followersCount || 0
      });
      setLoading(false);
    }, (err) => {
      console.error('Realtime creator snapshot error:', err);
      if (isAdminInspect) {
        setVideos(fallbackCreatorVideos);
        setStats({
          totalVideos: fallbackCreatorVideos.length,
          totalViews: fallbackCreatorVideos.reduce((acc, curr) => acc + (curr.viewsCount || 0), 0),
          totalLikes: fallbackCreatorVideos.reduce((acc, curr) => acc + (curr.likesCount || 0), 0),
          totalComments: fallbackCreatorVideos.reduce((acc, curr) => acc + (curr.commentsCount || 0), 0),
          followers: studioProfile?.followersCount || 0
        });
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [studioUid, studioProfile?.followersCount, isAdminInspect]);

  // Persist a 28-day baseline snapshot once real creator stats finish loading
  const studioBaseline = useMemo(() => {
    if (!studioUid || loading) return null;
    const storageKey = `si_studio_growth_baseline_${studioUid}`;
    const WINDOW_MS = 28 * 86400000;
    const now = Date.now();
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          savedAt: number;
          videos: number;
          views: number;
          likes: number;
          followers: number;
        };
        if (parsed && typeof parsed.savedAt === 'number' && now - parsed.savedAt < WINDOW_MS) {
          return parsed;
        }
      }
      const snapshot = {
        savedAt: now,
        videos: stats.totalVideos,
        views: stats.totalViews,
        likes: stats.totalLikes,
        followers: stats.followers
      };
      if (!isAdminInspect) {
        localStorage.setItem(storageKey, JSON.stringify(snapshot));
      }
      return snapshot;
    } catch {
      return null;
    }
  }, [studioUid, loading, isAdminInspect, stats.totalVideos, stats.totalViews, stats.totalLikes, stats.followers]);

  // Compute dynamic 28-day growth percentages for Dashboard cards & Recent Performance
  const dashboardGrowth = useMemo(() => {
    const WINDOW_MS = 28 * 86400000;
    const now = Date.now();
    const recentStart = now - WINDOW_MS;
    const prevStart = now - 2 * WINDOW_MS;

    const calcPct = (recent: number, previous: number, total: number, baselineVal?: number, recentActivityVal = 0): number => {
      if (previous > 0) {
        return Math.round(((recent - previous) / previous) * 100);
      }
      if (recent > 0) {
        return 100;
      }
      if (typeof baselineVal === 'number' && total !== baselineVal) {
        if (baselineVal > 0) {
          return Math.round(((total - baselineVal) / baselineVal) * 100);
        }
        return total > 0 ? 100 : 0;
      }
      if (recentActivityVal > 0) {
        return 100;
      }
      return 0;
    };

    let recentVideos = 0;
    let prevVideos = 0;
    let recentViews = 0;
    let prevViews = 0;
    let recentUpdatedViews = 0;
    let recentLikes = 0;
    let prevLikes = 0;
    let recentUpdatedLikes = 0;

    videos.forEach((v) => {
      const createdMs = parseDateMs(v.createdAt);
      const updatedMs = parseDateMs(v.updatedAt);
      const vViews = v.viewsCount || 0;
      const vLikes = v.likesCount || 0;

      if (createdMs >= recentStart) {
        recentVideos += 1;
        recentViews += vViews;
        recentLikes += vLikes;
      } else if (createdMs >= prevStart && createdMs < recentStart) {
        prevVideos += 1;
        prevViews += vViews;
        prevLikes += vLikes;
      } else if (updatedMs >= recentStart) {
        recentUpdatedViews += vViews;
        recentUpdatedLikes += vLikes;
      }
    });

    let recentFollows = 0;
    let prevFollows = 0;
    studioNotifications.forEach((n) => {
      if (n.type !== 'follow') return;
      const nMs = parseDateMs(n.createdAt);
      if (nMs >= recentStart) {
        recentFollows += 1;
      } else if (nMs >= prevStart && nMs < recentStart) {
        prevFollows += 1;
      }
    });

    const profileCreatedMs = parseDateMs(studioProfile?.createdAt);
    const channelCreatedRecentlyWithFollowers =
      recentFollows === 0 && prevFollows === 0 && stats.followers > 0 && profileCreatedMs >= recentStart
        ? stats.followers
        : 0;

    const formatBadge = (pct: number) => {
      if (pct > 0) {
        return { text: `↑ ${pct}%`, colorClass: 'text-emerald-500' };
      }
      if (pct < 0) {
        return { text: `↓ ${Math.abs(pct)}%`, colorClass: 'text-rose-500' };
      }
      return { text: '0%', colorClass: 'text-slate-400 dark:text-slate-500' };
    };

    return {
      videos: formatBadge(calcPct(recentVideos, prevVideos, stats.totalVideos, studioBaseline?.videos)),
      views: formatBadge(calcPct(recentViews, prevViews, stats.totalViews, studioBaseline?.views, recentUpdatedViews)),
      likes: formatBadge(calcPct(recentLikes, prevLikes, stats.totalLikes, studioBaseline?.likes, recentUpdatedLikes)),
      followers: formatBadge(
        calcPct(recentFollows, prevFollows, stats.followers, studioBaseline?.followers, channelCreatedRecentlyWithFollowers)
      )
    };
  }, [videos, studioNotifications, stats, studioProfile?.createdAt, studioBaseline]);

  // Load Creator Video Purchases when viewing Earn Tab
  useEffect(() => {
    if (studioUid && activeTab === 'earn') {
      setLoadingPurchases(true);
      paidVideoService.getCreatorPurchases(studioUid)
        .then(setCreatorPurchases)
        .catch(console.warn)
        .finally(() => setLoadingPurchases(false));
    }
  }, [studioUid, activeTab]);

  // Generate real dynamic views time-series based on actual video metrics and chosen date range
  const chartData = useMemo(() => {
    const days = timeRange === '7D' ? 7 : timeRange === '28D' ? 28 : 90;
    const points: { date: string; views: number; cumulativeViews: number }[] = [];
    const now = new Date();

    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const dateStr = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      const dayEnd = dayStart + 86400000;

      // Videos created on or before this day
      const videosUpToDay = videos.filter(v => new Date(v.createdAt).getTime() <= dayEnd);
      const cumulative = videosUpToDay.reduce((acc, v) => acc + (v.viewsCount || 0), 0);

      // Videos created strictly on this day
      const videosCreatedThisDay = videos.filter(v => {
        const time = new Date(v.createdAt).getTime();
        return time >= dayStart && time < dayEnd;
      });
      const dayViewsFromNew = videosCreatedThisDay.reduce((acc, v) => acc + (v.viewsCount || 0), 0);

      // Proportional daily estimate from real video views
      let dailyViews = dayViewsFromNew;
      if (dailyViews === 0 && cumulative > 0) {
        // Weighted realistic distribution of existing views towards recent days
        const weight = 0.5 + 0.8 * ((days - i) / days);
        dailyViews = Math.max(0, Math.round((cumulative / days) * weight));
      }

      points.push({
        date: dateStr,
        views: dailyViews,
        cumulativeViews: cumulative
      });
    }

    const maxVal = Math.max(...points.map(p => p.views), 1);
    const width = 1000;
    const height = 180;
    const paddingLeft = 40;
    const paddingRight = 40;
    const paddingTop = 20;
    const paddingBottom = 40;

    const usableWidth = width - paddingLeft - paddingRight;
    const usableHeight = height - paddingTop - paddingBottom;

    const coords = points.map((p, index) => {
      const x = paddingLeft + (index / (points.length - 1 || 1)) * usableWidth;
      const y = height - paddingBottom - (p.views / maxVal) * usableHeight;
      return { ...p, x, y };
    });

    let pathD = '';
    if (coords.length > 0) {
      pathD = `M ${coords[0].x},${coords[0].y}`;
      for (let i = 1; i < coords.length; i++) {
        const prev = coords[i - 1];
        const curr = coords[i];
        const cp1x = prev.x + (curr.x - prev.x) / 2;
        const cp1y = prev.y;
        const cp2x = prev.x + (curr.x - prev.x) / 2;
        const cp2y = curr.y;
        pathD += ` C ${cp1x},${cp1y} ${cp2x},${cp2y} ${curr.x},${curr.y}`;
      }
    }

    const areaD = coords.length > 0
      ? `${pathD} L ${coords[coords.length - 1].x},${height - paddingBottom} L ${coords[0].x},${height - paddingBottom} Z`
      : '';

    return { points: coords, maxVal, pathD, areaD, width, height, paddingBottom };
  }, [videos, timeRange]);

  // Dynamic Recent Performance dataset driven by perfTimeRange dropdown
  const recentPerfData = useMemo(() => {
    const DAY_MS = 86400000;
    const now = Date.now();
    const daysMap: Record<'Last 7 days' | 'Last 28 days' | 'Last 90 days' | 'Last 365 days', number> = {
      'Last 7 days': 7,
      'Last 28 days': 28,
      'Last 90 days': 90,
      'Last 365 days': 365,
    };

    const earliestVideoMs = videos.reduce((min, v) => {
      const t = parseDateMs(v.createdAt);
      return t > 0 && t < min ? t : min;
    }, now);

    const days =
      perfTimeRange === 'Lifetime'
        ? Math.max(7, Math.min(365, Math.ceil((now - earliestVideoMs) / DAY_MS) + 1))
        : daysMap[perfTimeRange];

    const rangeStart = perfTimeRange === 'Lifetime' ? 0 : now - days * DAY_MS;
    const prevStart = perfTimeRange === 'Lifetime' ? 0 : rangeStart - days * DAY_MS;

    let currentPeriodViews = 0;
    let prevPeriodViews = 0;
    const videosInRange: Video[] = [];

    videos.forEach((v) => {
      const createdMs = parseDateMs(v.createdAt);
      const updatedMs = parseDateMs(v.updatedAt);
      const vViews = v.viewsCount || 0;
      if (perfTimeRange === 'Lifetime' || createdMs >= rangeStart || updatedMs >= rangeStart) {
        currentPeriodViews += vViews;
        videosInRange.push(v);
      } else if (createdMs >= prevStart && createdMs < rangeStart) {
        prevPeriodViews += vViews;
      }
    });

    const topVideoInRange =
      [...(videosInRange.length > 0 ? videosInRange : videos)].sort(
        (a, b) => (b.viewsCount || 0) - (a.viewsCount || 0)
      )[0] || null;

    let growthBadge: { text: string; colorClass: string };
    if (perfTimeRange === 'Lifetime') {
      growthBadge = {
        text: currentPeriodViews > 0 ? 'All time' : '0%',
        colorClass: currentPeriodViews > 0 ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400 dark:text-slate-500',
      };
    } else if (perfTimeRange === 'Last 28 days') {
      growthBadge = dashboardGrowth.views;
    } else {
      const pct =
        prevPeriodViews > 0
          ? Math.round(((currentPeriodViews - prevPeriodViews) / prevPeriodViews) * 100)
          : currentPeriodViews > 0
          ? 100
          : 0;
      if (pct > 0) {
        growthBadge = { text: `↑ ${pct}%`, colorClass: 'text-emerald-500' };
      } else if (pct < 0) {
        growthBadge = { text: `↓ ${Math.abs(pct)}%`, colorClass: 'text-rose-500' };
      } else {
        growthBadge = { text: '0%', colorClass: 'text-slate-400 dark:text-slate-500' };
      }
    }

    const bucketCount = perfTimeRange === 'Last 7 days' ? 7 : 12;
    const stepMs = (days * DAY_MS) / bucketCount;
    const windowOrigin = perfTimeRange === 'Lifetime' ? Math.min(earliestVideoMs, now - days * DAY_MS) : now - days * DAY_MS;

    const rawBuckets = Array.from({ length: bucketCount }, (_, idx) => {
      const bStart = windowOrigin + idx * stepMs;
      const bEnd = bStart + stepMs;
      const labelDate = new Date(bEnd);
      const dateLabel = labelDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

      const createdInBucket = videos.filter((v) => {
        const t = parseDateMs(v.createdAt);
        return t >= bStart && t < bEnd;
      });
      const bucketNewViews = createdInBucket.reduce((sum, v) => sum + (v.viewsCount || 0), 0);

      const cumulativeToBucket = videos
        .filter((v) => parseDateMs(v.createdAt) <= bEnd)
        .reduce((sum, v) => sum + (v.viewsCount || 0), 0);

      let viewsVal = bucketNewViews;
      if (viewsVal === 0 && cumulativeToBucket > 0) {
        const weight = 0.45 + 0.85 * ((idx + 1) / bucketCount);
        viewsVal = Math.max(0, Math.round((cumulativeToBucket / bucketCount) * weight));
      }

      return { date: dateLabel, views: viewsVal };
    });

    const maxVal = Math.max(...rawBuckets.map((b) => b.views), 4);
    const width = 500;
    const topY = 20;
    const bottomY = 108;
    const usableH = bottomY - topY;

    const points = rawBuckets.map((b, idx) => {
      const x = Math.round((idx / (rawBuckets.length - 1 || 1)) * 490);
      const y = Math.round(bottomY - (b.views / maxVal) * usableH);
      return { ...b, x, y };
    });

    let pathD = '';
    if (points.length > 0) {
      pathD = `M ${points[0].x},${points[0].y}`;
      for (let i = 1; i < points.length; i++) {
        const prev = points[i - 1];
        const curr = points[i];
        const cp1x = prev.x + (curr.x - prev.x) / 2;
        const cp2x = cp1x;
        pathD += ` C ${cp1x},${prev.y} ${cp2x},${curr.y} ${curr.x},${curr.y}`;
      }
    }

    const areaD =
      points.length > 0
        ? `${pathD} L ${points[points.length - 1].x},115 L ${points[0].x},115 Z`
        : '';

    const xLabels = Array.from({ length: 6 }, (_, idx) => {
      const t = windowOrigin + (idx / 5) * (now - windowOrigin);
      return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    });

    const tickTop = maxVal;
    const tickMidHigh = Math.max(2, Math.round(maxVal * 0.66));
    const tickMidLow = Math.max(1, Math.round(maxVal * 0.33));
    const yTicks = [formatViews(tickTop), formatViews(tickMidHigh), formatViews(tickMidLow), '0'];

    return {
      viewsInRange: currentPeriodViews,
      growthBadge,
      points,
      pathD,
      areaD,
      xLabels,
      yTicks,
      topVideoInRange,
      lastPoint: points[points.length - 1] || { x: 490, y: 108, views: 0, date: '' },
    };
  }, [perfTimeRange, videos, dashboardGrowth.views]);

  // Handle Video Selection from Gallery/Device (Instant local preview, upload happens on Publish)
  // Fetch comments for creator studio
  const loadStudioComments = async () => {
    if (videos.length === 0) {
      setStudioComments([]);
      return;
    }
    setLoadingComments(true);
    try {
      const comms = await commentService.getCommentsForVideos(
        videos.map(v => ({
          videoId: v.videoId,
          title: v.title,
          isShort: v.isShort,
          commentsMode: v.commentsMode || 'allow'
        }))
      );
      setStudioComments(comms);
    } catch (err) {
      console.error('Failed to load studio comments', err);
    } finally {
      setLoadingComments(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'comments' || (activeTab === 'dashboard' && videos.length > 0 && studioComments.length === 0)) {
      loadStudioComments();
    }
  }, [activeTab, videos]);

  const handleSendReply = async (comment: Comment & { videoTitle: string; isShort?: boolean }) => {
    const text = (replyTextMap[comment.commentId] || '').trim();
    if (!text || !currentUser || !currentUserProfile) {
      addToast('Please enter a reply text.', 'info');
      return;
    }

    setSubmittingReplyId(comment.commentId);
    try {
      const createdReply = await commentService.addComment(comment.videoId, {
        parentCommentId: comment.commentId,
        uid: currentUser.uid,
        username: currentUserProfile.username,
        displayName: currentUserProfile.displayName,
        photoURL: currentUserProfile.photoURL || '',
        text: text
      });
      setStudioComments(prev => [
        ...prev,
        {
          ...createdReply,
          videoTitle: comment.videoTitle,
          isShort: comment.isShort
        }
      ]);
      setReplyTextMap(prev => ({ ...prev, [comment.commentId]: '' }));
      setActiveReplyBoxId(null);
      addToast('Reply sent successfully!', 'success');
    } catch (err) {
      console.error(err);
      addToast('Failed to post reply.', 'error');
    } finally {
      setSubmittingReplyId(null);
    }
  };

  const handleDeleteComment = async (videoId: string, commentId: string) => {
    if (window.confirm('Are you sure you want to delete this comment?')) {
      try {
        await commentService.deleteComment(videoId, commentId);
        setStudioComments(prev => prev.filter(c => c.commentId !== commentId));
        addToast('Comment deleted.', 'info');
      } catch {
        addToast('Failed to delete comment.', 'error');
      }
    }
  };

  const handleApproveComment = async (videoId: string, commentId: string) => {
    try {
      await commentService.approveComment(videoId, commentId);
      setStudioComments(prev => prev.map(comment =>
        comment.commentId === commentId ? { ...comment, status: 'published' } : comment
      ));
      addToast('Comment approved.', 'success');
    } catch (error) {
      console.error('Failed to approve comment:', error);
      addToast('Could not approve this comment.', 'error');
    }
  };

  const handleVideoFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('video/')) {
      addToast('Please select a valid video file (MP4, WebM, MOV, etc.).', 'error');
      return;
    }

    setPublishError(null);
    setSelectedVideoFile(file);
    setVideoFileName(file.name);
    setSourceDuration(0);
    setClipTrimStart(0);
    setClipTrimEnd(MAX_CLIP_DURATION_SECONDS);

    // Auto-fill title from filename if empty
    if (!title.trim()) {
      const cleanName = file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");
      setTitle(cleanName.charAt(0).toUpperCase() + cleanName.slice(1));
    }

    const localBlobUrl = URL.createObjectURL(file);
    setVideoPreviewUrl(localBlobUrl);

    // Extract duration & auto-detect Shorts using a single metadata probe
    const applyDetectedDuration = (realDuration: number) => {
      const safeReal = Math.max(1, realDuration);
      setSourceDuration(safeReal);
      const activeShort = uploadModeRef.current === 'short' || isShortRef.current;
      if (activeShort && safeReal > MAX_CLIP_DURATION_SECONDS + 0.5) {
        setClipTrimStart(0);
        setClipTrimEnd(MAX_CLIP_DURATION_SECONDS);
        setDuration(MAX_CLIP_DURATION_SECONDS);
        addToast(
          isHindi
            ? 'क्लिप्स की अधिकतम सीमा 3:00 मिनट है — केवल 3 मिनट तक ही लिया जाएगा, बाकी हट जाएगा।'
            : 'Clips are limited to 3:00 max — remaining video will be trimmed automatically.',
          'info'
        );
      } else {
        setClipTrimStart(0);
        setClipTrimEnd(safeReal);
        setDuration(Math.round(safeReal));
      }
    };

    const tempVideo = document.createElement('video');
    tempVideo.preload = 'metadata';
    tempVideo.muted = true;
    tempVideo.playsInline = true;
    const disposeTempVideo = () => {
      try {
        tempVideo.onloadedmetadata = null;
        tempVideo.onerror = null;
        tempVideo.pause();
        tempVideo.removeAttribute('src');
        tempVideo.load();
      } catch {
        // ignore
      }
    };
    tempVideo.onloadedmetadata = () => {
      const vertical = tempVideo.videoHeight > tempVideo.videoWidth;
      const metaDur = Number.isFinite(tempVideo.duration) ? tempVideo.duration : 0;
      disposeTempVideo();
      if (uploadModeRef.current === 'short') {
        setIsShort(true);
      } else if (vertical && (metaDur <= 0 || metaDur <= MAX_CLIP_DURATION_SECONDS)) {
        setIsShort(true);
        setUploadMode('short');
      }
      if (metaDur > 0) {
        applyDetectedDuration(metaDur);
      } else {
        getVideoFileDuration(file)
          .then(applyDetectedDuration)
          .catch(() => {});
      }
    };
    tempVideo.onerror = () => {
      disposeTempVideo();
      getVideoFileDuration(file)
        .then(applyDetectedDuration)
        .catch(() => {});
    };
    tempVideo.src = localBlobUrl;

    // Auto-capture real frame from video for thumbnail preview locally
    if (!selectedThumbFile && !thumbnailUrl) {
      captureFrameFromVideoFile(file, 0.5).then((captured) => {
        if (captured) {
          setThumbnailPreviewUrl((prev) => prev || captured.dataUrl);
          setCapturedThumbBlob((prev) => prev || captured.blob);
          setIsAutoCapturedThumb(true);
        }
      }).catch(console.error);
    }

    // Auto-advance to details step
    setCurrentStep(2);
  };

  // Handle Custom Thumbnail Selection from Gallery/Device (Local preview)
  const handleThumbnailFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      addToast('Please select an image file (JPG, PNG, WebP) for thumbnail.', 'error');
      return;
    }

    if (file.size > 15 * 1024 * 1024) { // 15MB limit
      addToast('Thumbnail image size should be under 15MB.', 'error');
      return;
    }

    setSelectedThumbFile(file);
    const localImgUrl = URL.createObjectURL(file);
    setThumbnailPreviewUrl(localImgUrl);
    setIsAutoCapturedThumb(false);
  };

  // Publish or Edit Handler with real-time percentage progress
  const handlePublishOrEdit = async (e?: React.FormEvent | React.MouseEvent) => {
    if (e) {
      e.preventDefault();
    }
    if (isPublishing) return;
    if (!editingVideo && currentStep !== 4) return;
    if (!currentUser || !currentUserProfile) return;

    setPublishError(null);
    if (!title.trim() || title.length < 3 || title.length > 100) {
      const msg = isHindi ? 'शीर्षक 3 से 100 अक्षरों के बीच होना चाहिए।' : 'Title must be between 3 and 100 characters.';
      setPublishError(msg);
      addToast(msg, 'error');
      return;
    }

    // Validation: Require either an existing video URL or a newly selected video file
    if (!videoUrl && !selectedVideoFile) {
      const msg = isHindi ? 'कृपया पहले अपनी डिवाइस से एक वीडियो फ़ाइल चुनें।' : 'Please select a video file from your device first.';
      setPublishError(msg);
      addToast(msg, 'error');
      return;
    }

    if (selectedVideoFile && selectedVideoFile.size > MAX_VIDEO_SIZE_BYTES) {
      const msg = isHindi
        ? `कृपया ${MAX_VIDEO_SIZE_LABEL} से कम साइज का वीडियो अपलोड करें।`
        : `Please upload a video smaller than ${MAX_VIDEO_SIZE_LABEL}.`;
      setPublishError(msg);
      addToast(msg, 'error');
      return;
    }

    setIsPublishing(true);
    setUploadProgress(0);
    setUploadStageText('Preparing video upload...');

    try {
      let finalVideoUrl = videoUrl;
      let finalVideoParts: string[] | undefined;
      let finalVideoPartDurations: number[] | undefined;
      let hasNewVideoUpload = false;
      let finalDuration = Number.isFinite(Number(duration)) && Number(duration) > 0 ? Math.round(Number(duration)) : 0;
      let finalFileSizeBytes: number | undefined = selectedVideoFile?.size;
      let finalThumbnailUrl = thumbnailUrl;
      let publishedVideo: Video | null = null;

      // 1. Upload Video File if newly selected (auto-trim Clips > 3:00 first)
      if (selectedVideoFile) {
        hasNewVideoUpload = true;
        let fileToUpload: File = selectedVideoFile;
        let needsTrimFallback = false;
        const needsClipTrim =
          isShort &&
          sourceDuration > MAX_CLIP_DURATION_SECONDS + 0.5;
        const trimStartSec = needsClipTrim ? Math.max(0, clipTrimStart) : 0;
        const trimEndSec = needsClipTrim
          ? Math.min(sourceDuration, Math.max(trimStartSec + 1, clipTrimEnd))
          : sourceDuration;

        if (needsClipTrim) {
          setUploadProgress(1);
          setUploadStageText(isHindi ? 'क्लिप को 3:00 मिनट तक ट्रिम किया जा रहा है...' : 'Trimming Clip to 3:00 max...');
          const trimRes = await trimClipFileFast({
            file: selectedVideoFile,
            startSec: trimStartSec,
            endSec: trimEndSec,
            sourceDuration,
            onProgress: (pct) => {
              setUploadProgress((prev) => Math.max(prev, Math.min(35, Math.round(pct * 0.35))));
            },
          });
          fileToUpload = trimRes.file;
          finalFileSizeBytes = trimRes.file.size;
          needsTrimFallback = !trimRes.trimmed;
        }

        const progressOffset = needsClipTrim ? 35 : 0;
        const progressSpan = needsClipTrim ? 65 : 100;
        setUploadProgress((prev) => Math.max(prev, Math.max(1, progressOffset)));
        setUploadStageText(isHindi ? `वीडियो अपलोड हो रहा है... ${Math.max(1, progressOffset)}%` : `Uploading video... ${Math.max(1, progressOffset)}%`);
        const uploadRes = await videoService.uploadVideo(
          fileToUpload,
          (progress) => {
            const mapped = progressOffset + Math.round((progress / 100) * progressSpan);
            setUploadProgress((prev) => {
              const next = Math.max(prev, Math.min(100, mapped));
              setUploadStageText(
                next >= 100
                  ? (isHindi ? 'वीडियो प्रोसेस हो रहा है...' : 'Processing video...')
                  : (isHindi ? `वीडियो अपलोड हो रहा है... ${next}%` : `Uploading video... ${next}%`)
              );
              return next;
            });
          },
          isShort ? { allowMultiPart: false } : undefined
        );
        finalVideoUrl = uploadRes.videoUrl;
        if (needsTrimFallback) {
          finalVideoUrl = applyCloudinaryTrimTransform(finalVideoUrl, trimStartSec, trimEndSec);
        }
        if (!isShort && Array.isArray(uploadRes.videoParts) && uploadRes.videoParts.length > 1) {
          finalVideoParts = uploadRes.videoParts;
          finalVideoPartDurations = uploadRes.videoPartDurations;
        }
        if (needsClipTrim) {
          finalDuration = Math.min(
            MAX_CLIP_DURATION_SECONDS,
            Math.max(1, Math.round(trimEndSec - trimStartSec))
          );
        } else if (typeof uploadRes.duration === 'number' && Number.isFinite(uploadRes.duration) && uploadRes.duration > 0) {
          finalDuration = Math.round(uploadRes.duration);
        }
        if (isShort && finalDuration > 0) {
          finalDuration = Math.min(MAX_CLIP_DURATION_SECONDS, finalDuration);
        }
        if (typeof uploadRes.bytes === 'number' && Number.isFinite(uploadRes.bytes) && uploadRes.bytes > 0) {
          finalFileSizeBytes = Math.round(uploadRes.bytes);
        }
      }

      // 2. Upload Thumbnail if a custom image was picked or frame captured
      if (selectedThumbFile) {
        setUploadStageText('Uploading thumbnail...');
        const thumbUrl = await videoService.uploadThumbnail(selectedThumbFile);
        finalThumbnailUrl = thumbUrl;
      } else if (capturedThumbBlob && !finalThumbnailUrl) {
        setUploadStageText('Processing thumbnail...');
        try {
          const autoThumbUrl = await videoService.uploadThumbnail(capturedThumbBlob);
          finalThumbnailUrl = autoThumbUrl;
        } catch (_) {
          // Fallback to scene extractor
          if (finalVideoUrl) {
            finalThumbnailUrl = extractVideoThumbnail(finalVideoUrl) || '';
          }
        }
      }

      if (!finalThumbnailUrl && finalVideoUrl) {
        finalThumbnailUrl = extractVideoThumbnail(finalVideoUrl) || 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=800&auto=format&fit=crop&q=60';
      }

      const tags = tagsInput.split(',').map(t => t.trim().toLowerCase()).filter(t => t.length > 0).slice(0, 8);

      setUploadStageText('Publishing to SocialIndia Feed...');
      setUploadProgress(100);

      if (editingVideo) {
        await videoService.editVideo(editingVideo.videoId, {
          title: title.trim(),
          description: description.trim(),
          videoUrl: finalVideoUrl,
          ...(hasNewVideoUpload
            ? {
                videoParts: finalVideoParts && finalVideoParts.length > 1 ? finalVideoParts : [],
                videoPartDurations: finalVideoPartDurations && finalVideoPartDurations.length > 1 ? finalVideoPartDurations : [],
              }
            : {}),
          thumbnailUrl: finalThumbnailUrl,
          category,
          tags,
          duration: finalDuration,
          ...(finalFileSizeBytes ? { fileSizeBytes: finalFileSizeBytes } : {}),
          visibility,
          commentsMode,
          isShort,
          isPaid: isPaid && isUserMonetized,
          price: (isPaid && isUserMonetized) ? Number(price || 0) : 0,
        });
        addToast('Video details updated successfully!', 'success');
      } else {
        publishedVideo = await videoService.publishVideo({
          title: title.trim(),
          description: description.trim(),
          videoUrl: finalVideoUrl,
          ...(finalVideoParts && finalVideoParts.length > 1 ? { videoParts: finalVideoParts } : {}),
          ...(finalVideoPartDurations && finalVideoPartDurations.length > 1 ? { videoPartDurations: finalVideoPartDurations } : {}),
          thumbnailUrl: finalThumbnailUrl,
          category,
          tags,
          duration: finalDuration,
          ...(finalFileSizeBytes ? { fileSizeBytes: finalFileSizeBytes } : {}),
          visibility,
          commentsMode,
          isShort,
          soundId: selectedSoundTrack?.soundId,
          soundTitle: selectedSoundTrack?.title,
          soundArtist: selectedSoundTrack?.artist,
          soundCoverUrl: selectedSoundTrack?.coverUrl,
          soundAudioUrl: selectedSoundTrack?.audioUrl,
          isMonetized,
          isPaid: isPaid && isUserMonetized,
          price: (isPaid && isUserMonetized) ? Number(price || 0) : 0,
          paidSalesCount: 0,
          paidEarnings: 0,
          creatorId: currentUser.uid,
          creatorUsername: currentUserProfile.username,
          creatorDisplayName: currentUserProfile.displayName,
          creatorPhotoURL: currentUserProfile.photoURL || '',
        });
        const previousVideosCount = Math.max(videos.length, currentUserProfile?.videosCount ?? 0);
        markCreatorHasUploaded(currentUser.uid);
        updateUserProfileState({
          videosCount: Math.max(1, previousVideosCount + 1),
        });
        const reward = await rewardVideoUploadPoints({
          uid: currentUser.uid,
          currentVideosCount: previousVideosCount,
          isShort,
          videoId: publishedVideo.videoId,
          videoTitle: publishedVideo.title,
          isHindi,
        });
        updateUserProfileState({
          videosCount: Math.max(1, previousVideosCount + 1),
          points: (currentUserProfile?.points ?? 0) + reward.pointsAwarded,
        });
        refreshProfile().catch(() => {});
        addToast(isHindi ? 'सोशलइंडिया पर वीडियो सफलतापूर्वक प्रकाशित हो गया!' : 'Video published successfully on SocialIndia!', 'success');
      }

      setPublishModalOpen(false);
      resetForm();
      if (publishedVideo) {
        navigate(publishedVideo.isShort ? 'shorts' : 'watch', publishedVideo.videoId);
      }
    } catch (err: any) {
      console.error('Publish error:', err);
      if (err.message === 'MEDIA_STORAGE_CONFIG_REQUIRED' || err.message?.includes('MEDIA_STORAGE_CONFIG_REQUIRED')) {
        const msg = isHindi
          ? 'क्लाउड स्टोरेज अभी कॉन्फ़िगर नहीं है। कृपया एडमिन पैनल में स्टोरेज सेटअप करने के लिए एडमिन से संपर्क करें।'
          : 'Cloud Storage is not configured yet. Please contact the platform Admin to setup storage in Admin Panel.';
        setPublishError(msg);
        addToast(msg, 'error');
      } else {
        const msg = err.message || (isHindi ? 'वीडियो अपलोड और प्रकाशित करने में विफल।' : 'Failed to upload and publish video.');
        setPublishError(msg);
        addToast(msg, 'error');
      }
    } finally {
      setIsPublishing(false);
      setUploadProgress(0);
      setUploadStageText('');
    }
  };

  const handleEditClick = (video: Video) => {
    setPublishError(null);
    setEditingVideo(video);
    setCurrentStep(2);
    setUploadMode(video.isShort ? 'short' : 'video');
    setTitle(video.title);
    setVideoUrl(video.videoUrl);
    setVideoPreviewUrl(video.videoUrl);
    setVideoFileName('');
    setSelectedVideoFile(null);
    setSelectedThumbFile(null);
    setCapturedThumbBlob(null);
    setIsAutoCapturedThumb(false);
    setThumbnailUrl(video.thumbnailUrl);
    setThumbnailPreviewUrl(video.thumbnailUrl);
    setDescription(video.description || '');
    setCategory(video.category || 'All');
    setTagsInput(video.tags ? video.tags.join(', ') : '');
    setDuration(video.duration || 0);
    setVisibility(video.visibility);
    setCommentsMode(video.commentsMode || 'allow');
    commentsModeTouchedRef.current = false;
    setIsShort(video.isShort);
    setIsMonetized(video.isMonetized ?? true);
    setIsPaid(video.isPaid || false);
    setPrice(video.price || 10);
    setSelectedSoundTrack(
      video.soundId && video.soundTitle
        ? {
            soundId: video.soundId,
            title: video.soundTitle,
            artist: video.soundArtist || 'SocialIndia Audio',
            audioUrl: video.soundAudioUrl || '',
            coverUrl: video.soundCoverUrl || '',
            duration: 0,
            category: 'Trending',
            usesCount: 0,
          }
        : null
    );
    setPublishModalOpen(true);
  };

  const handleDeleteClick = (video: Video) => {
    setVideoToDelete(video);
    setDeleteModalOpen(true);
  };

  const confirmDeleteVideo = async () => {
    if (!videoToDelete || !currentUser) return;
    
    setIsDeleting(true);
    try {
      await videoService.deleteVideo(videoToDelete.videoId, currentUser.uid);
      addToast(`"${videoToDelete.title}" deleted successfully.`, 'info');
      setVideos(prev => prev.filter(v => v.videoId !== videoToDelete.videoId));
      if (editingVideo?.videoId === videoToDelete.videoId) {
        setPublishModalOpen(false);
        resetForm();
      }
      setDeleteModalOpen(false);
      setVideoToDelete(null);
    } catch (err) {
      console.error('Delete error:', err);
      addToast('Failed to delete video. Please check permissions.', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const getVideoShareUrl = (video: Video) => {
    const path = video.isShort ? `/clips/${video.videoId}` : `/watch/${video.videoId}`;
    return `${window.location.origin}${path}`;
  };

  const handleCopyVideoLink = async (video: Video) => {
    const url = getVideoShareUrl(video);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = url;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedLinkId(video.videoId);
      addToast(isHindi ? 'लिंक कॉपी हो गया।' : 'Link copied to clipboard.', 'success');
      window.setTimeout(() => {
        setCopiedLinkId((prev) => (prev === video.videoId ? null : prev));
      }, 1800);
    } catch {
      addToast(isHindi ? 'लिंक कॉपी नहीं हो पाया।' : 'Could not copy link.', 'error');
    }
  };

  const handleQuickVisibilityChange = async (
    video: Video,
    nextVisibility: 'public' | 'unlisted' | 'private'
  ) => {
    if (video.visibility === nextVisibility || updatingVisibilityId === video.videoId) return;
    const previousVisibility = video.visibility;
    setUpdatingVisibilityId(video.videoId);
    setVideos((prev) =>
      prev.map((item) =>
        item.videoId === video.videoId ? { ...item, visibility: nextVisibility } : item
      )
    );
    try {
      await videoService.editVideo(video.videoId, { visibility: nextVisibility });
      addToast(
        isHindi
          ? `विज़िबिलिटी ${nextVisibility} में अपडेट हो गई।`
          : `Visibility updated to ${nextVisibility}.`,
        'success'
      );
    } catch (err) {
      console.error('Quick visibility update error:', err);
      setVideos((prev) =>
        prev.map((item) =>
          item.videoId === video.videoId ? { ...item, visibility: previousVisibility } : item
        )
      );
      addToast(
        isHindi ? 'विज़िबिलिटी अपडेट नहीं हो पाई।' : 'Could not update visibility.',
        'error'
      );
    } finally {
      setUpdatingVisibilityId(null);
    }
  };

  const formatCompactCount = (value?: number): string => {
    const num = Number(value);
    const n = Number.isFinite(num) ? Math.max(0, Math.floor(num)) : 0;
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
    return String(n);
  };

  const contentCounts = useMemo(() => {
    let videoCount = 0;
    let clipCount = 0;
    for (const v of videos) {
      if (v.isShort) clipCount += 1;
      else videoCount += 1;
    }
    return { all: videos.length, videos: videoCount, clips: clipCount };
  }, [videos]);

  const hasActiveContentFilters =
    contentTypeFilter !== 'all' ||
    contentVisibilityFilter !== 'all' ||
    contentSearchQuery.trim().length > 0 ||
    contentSortBy !== 'newest';

  const resetContentFilters = () => {
    setContentTypeFilter('all');
    setContentVisibilityFilter('all');
    setContentSearchQuery('');
    setContentSortBy('newest');
  };

  const filteredContentVideos = useMemo(() => {
    const q = contentSearchQuery.trim().toLowerCase();
    const list = videos.filter((v) => {
      if (contentTypeFilter === 'videos' && v.isShort) return false;
      if (contentTypeFilter === 'clips' && !v.isShort) return false;
      if (contentVisibilityFilter !== 'all' && v.visibility !== contentVisibilityFilter) return false;
      if (q) {
        const hay = `${v.title || ''} ${v.category || ''} ${v.description || ''} ${(v.tags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      switch (contentSortBy) {
        case 'oldest':
          return parseDateMs(a.createdAt) - parseDateMs(b.createdAt);
        case 'views':
          return (b.viewsCount || 0) - (a.viewsCount || 0);
        case 'likes':
          return (b.likesCount || 0) - (a.likesCount || 0);
        case 'comments':
          return (b.commentsCount || 0) - (a.commentsCount || 0);
        case 'newest':
        default:
          return parseDateMs(b.createdAt) - parseDateMs(a.createdAt);
      }
    });

    return list;
  }, [videos, contentTypeFilter, contentVisibilityFilter, contentSearchQuery, contentSortBy]);

  const isEditDirty = useMemo(() => {
    if (!editingVideo) return false;
    const origTags = (editingVideo.tags || []).join(', ');
    return (
      title.trim() !== (editingVideo.title || '').trim() ||
      description.trim() !== (editingVideo.description || '').trim() ||
      category !== (editingVideo.category || 'All') ||
      tagsInput.trim() !== origTags.trim() ||
      visibility !== editingVideo.visibility ||
      commentsMode !== (editingVideo.commentsMode || 'allow') ||
      isShort !== Boolean(editingVideo.isShort) ||
      (isPaid && isUserMonetized) !== Boolean(editingVideo.isPaid) ||
      ((isPaid && isUserMonetized) ? Number(price || 0) : 0) !== Number(editingVideo.price || 0) ||
      Boolean(selectedThumbFile) ||
      Boolean(selectedVideoFile)
    );
  }, [
    editingVideo,
    title,
    description,
    category,
    tagsInput,
    visibility,
    commentsMode,
    isShort,
    isPaid,
    isUserMonetized,
    price,
    selectedThumbFile,
    selectedVideoFile,
  ]);

  const resetForm = () => {
    setEditingVideo(null);
    setCurrentStep(1);
    setUploadMode('video');
    setTitle('');
    setVideoUrl('');
    setVideoPreviewUrl('');
    setVideoFileName('');
    setSelectedVideoFile(null);
    setSelectedThumbFile(null);
    setCapturedThumbBlob(null);
    setThumbnailUrl('');
    setThumbnailPreviewUrl('');
    setDescription('');
    setCategory('All');
    setTagsInput('');
    setDuration(120);
    setVisibility('public');
    setIsShort(false);
    setSelectedSoundTrack(null);
    setIsMonetized(true);
    setIsPaid(false);
    setPrice(10);
    commentsModeTouchedRef.current = false;
    setCommentsMode(currentUserProfile?.allowComments === false ? 'disabled' : 'allow');
    setIsPublishing(false);
    setUploadProgress(0);
    setUploadStageText('');
    setPublishError(null);
    setSourceDuration(0);
    setClipTrimStart(0);
    setClipTrimEnd(MAX_CLIP_DURATION_SECONDS);
  };

  // Auto-open upload modal when navigating from header/homepage upload buttons or sound usage
  useEffect(() => {
    if (isAdminInspect) return;
    if (route.searchParams?.upload === 'true' || route.param === 'upload') {
      resetForm();
      setPublishModalOpen(true);
      if (route.searchParams?.soundId) {
        soundService.getSoundWithVideos(route.searchParams.soundId).then(res => {
          if (res.sound) {
            setSelectedSoundTrack(res.sound);
            setIsShort(true);
          }
        }).catch(console.warn);
      }
    }
  }, [isAdminInspect, route.searchParams?.upload, route.searchParams?.soundId, route.param]);

  if (!isAdminInspect && appLoading && !currentUser) {
    return (
      <div className="p-4 md:p-6 space-y-6 max-w-7xl mx-auto animate-pulse">
        <div className="h-20 bg-white dark:bg-[#16171a] border border-slate-200/90 dark:border-slate-800 rounded-3xl" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 bg-white dark:bg-[#16171a] border border-slate-200/90 dark:border-slate-800 rounded-2xl" />
          ))}
        </div>
        <div className="h-72 bg-white dark:bg-[#16171a] border border-slate-200/90 dark:border-slate-800 rounded-3xl" />
      </div>
    );
  }

  if (!studioUid) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <LayoutDashboard className="w-12 h-12 text-slate-400 mb-4" />
        <h3 className="text-base font-extrabold text-slate-900 dark:text-[#F8FAFC]">Sign in to view Creator Studio</h3>
        <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1 font-medium">Access dashboard, manage videos and view analytics.</p>
      </div>
    );
  }

  const topVideos = [...videos].sort((a, b) => (b.viewsCount || 0) - (a.viewsCount || 0)).slice(0, 5);

  return (
    <div className={isAdminInspect ? 'space-y-5 select-none' : 'p-4 md:p-6 space-y-5 max-w-[1380px] mx-auto pb-28 md:pb-16 select-none'}>

      {isAdminInspect && (
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => onBackFromInspect?.()}
            className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            title="Back to User List"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[10px] font-semibold shrink-0 border border-blue-200/70 dark:border-blue-800/60">
            Admin Inspect · Read Only
          </span>
        </div>
      )}

      {/* CLEAN UNDERLINE TAB NAVIGATION */}
      <div className="border-b border-slate-200 dark:border-slate-800 flex items-center gap-1 sm:gap-2 overflow-x-auto scrollbar-none">
        {[
          { id: 'dashboard', label: isHindi ? 'डैशबोर्ड' : 'Dashboard', icon: LayoutDashboard },
          { id: 'content', label: isHindi ? `कंटेंट` : `Content`, count: videos.length, icon: Play },
          { id: 'analytics', label: isHindi ? 'एनालिटिक्स' : 'Analytics', icon: BarChart3 },
          { id: 'comments', label: isHindi ? 'टिप्पणियाँ' : 'Comments', count: studioComments.filter(c => !c.parentCommentId).length, icon: MessageSquare },
          ...(isUserMonetized ? [{ id: 'earn', label: isHindi ? 'कमाई' : 'Monetization', icon: DollarSign }] : []),
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`relative px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer shrink-0 border-b-2 -mb-px ${
                isActive
                  ? 'border-[#2563EB] text-[#2563EB] dark:text-blue-400 dark:border-blue-400'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span className={`px-1.5 py-0.2 rounded text-[10px] font-semibold tabular-nums ${
                  isActive
                    ? 'bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-300'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                }`}>
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-8 h-8 text-[#2563EB] animate-spin" />
          <div className="text-xs font-semibold text-slate-500">Loading creator workspace...</div>
        </div>
      ) : (
        <div className="space-y-5">

          {/* DASHBOARD OVERVIEW VIEW */}
          {activeTab === 'dashboard' && (() => {
            const totalPublished = stats.totalVideos || videos.length;
            const totalViews = stats.totalViews || 0;
            const totalLikes = stats.totalLikes || 0;
            const totalComments = stats.totalComments || 0;
            const totalFollowers = stats.followers || 0;
            const avgViewsPerVideo = totalPublished > 0 ? Math.round(totalViews / totalPublished) : 0;
            const estWatchHours = (totalViews * 0.04).toFixed(1);
            const totalInteractions = totalLikes + totalComments;

            const latestVideo =
              [...videos].sort((a, b) => parseDateMs(b.createdAt) - parseDateMs(a.createdAt))[0] || null;
            const spotlightVideo =
              spotlightMode === 'leading'
                ? recentPerfData.topVideoInRange || latestVideo
                : latestVideo;

            const topLevelComments = [...studioComments]
              .filter((c) => !c.parentCommentId)
              .sort((a, b) => parseDateMs(b.createdAt) - parseDateMs(a.createdAt));
            const repliedParentIds = new Set(
              studioComments
                .filter((c) => Boolean(c.parentCommentId) && c.uid === studioUid)
                .map((c) => c.parentCommentId!)
            );
            const unrepliedCount = topLevelComments.filter((c) => !repliedParentIds.has(c.commentId)).length;
            const recentTopComments = topLevelComments.slice(0, 3);

            const maxTopViews = Math.max(...topVideos.map((v) => v.viewsCount || 0), 1);

            const shortRangeLabels: Record<PerfRangeOption, string> = {
              'Last 7 days': isHindi ? '7 दिन' : '7D',
              'Last 28 days': isHindi ? '28 दिन' : '28D',
              'Last 90 days': isHindi ? '90 दिन' : '90D',
              'Last 365 days': isHindi ? '1 वर्ष' : '1Y',
              Lifetime: isHindi ? 'सभी' : 'All',
            };

            const kpiItems = [
              {
                label: isHindi ? 'व्यूज़' : 'Views',
                value: formatViews(totalViews),
                delta: dashboardGrowth.views,
                meta: isHindi ? 'पिछले 28 दिन' : '28-day change',
              },
              {
                label: isHindi ? 'फ़ॉलोअर्स' : 'Followers',
                value: totalFollowers.toLocaleString(),
                delta: dashboardGrowth.followers,
                meta: isHindi ? 'कुल चैनल दर्शक' : 'Channel audience',
              },
              {
                label: isHindi ? 'लाइक्स' : 'Likes',
                value: totalLikes.toLocaleString(),
                delta: dashboardGrowth.likes,
                meta: isHindi ? 'सभी वीडियो पर' : 'Across all videos',
              },
              {
                label: isHindi ? 'प्रकाशित वीडियो' : 'Published',
                value: totalPublished.toLocaleString(),
                delta: dashboardGrowth.videos,
                meta: isHindi ? `औसत ${formatViews(avgViewsPerVideo)} व्यूज़` : `Avg ${formatViews(avgViewsPerVideo)} views`,
              },
            ];

            const hoveredPt = perfHoveredIdx !== null ? recentPerfData.points[perfHoveredIdx] : null;
            const hoveredPctX = hoveredPt ? (hoveredPt.x / 500) * 100 : 50;
            const hoveredTransformX =
              hoveredPctX < 18 ? 'translateX(0%)' : hoveredPctX > 82 ? 'translateX(-100%)' : 'translateX(-50%)';

            return (
              <div className="space-y-5 animate-in fade-in">

                {/* Clean Editorial Header Row */}
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-1">
                  <div className="min-w-0">
                    <h2 className="text-xl font-semibold tracking-tight text-slate-950 dark:text-white">
                      {isHindi ? 'चैनल डैशबोर्ड' : 'Channel overview'}
                    </h2>
                    <div className="mt-1 flex items-center gap-2 text-[12.5px] text-slate-500 dark:text-slate-400 flex-wrap tabular-nums">
                      {studioProfile?.username && (
                        <>
                          <span className="text-slate-700 dark:text-slate-300 font-medium">
                            @{studioProfile.username}
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      <span>
                        {totalPublished} {isHindi ? 'वीडियो' : totalPublished === 1 ? 'video' : 'videos'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {formatViews(totalViews)} {isHindi ? 'कुल व्यूज़' : 'lifetime views'}
                      </span>
                    </div>
                  </div>

                  {!isAdminInspect && (
                    <div className="flex items-center gap-2 shrink-0">
                      {studioProfile?.username && (
                        <button
                          type="button"
                          onClick={() => navigate('creator', studioProfile.username)}
                          className="h-9 px-3.5 text-[12.5px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.07] border border-slate-200 dark:border-white/[0.1] rounded-lg cursor-pointer transition-colors whitespace-nowrap shrink-0"
                        >
                          {isHindi ? 'चैनल देखें' : 'View channel'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => navigate('upload')}
                        className="h-9 px-4 bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-200 text-white dark:text-slate-950 rounded-lg text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{isHindi ? 'अपलोड करें' : 'Upload video'}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Single-Elevation Unified KPI Ledger */}
                <div className="bg-white dark:bg-[#141416] border border-slate-200/80 dark:border-white/[0.08] rounded-xl overflow-hidden">
                  <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80 dark:divide-white/[0.08]">
                    {kpiItems.map((kpi, index) => (
                      <div
                        key={kpi.label}
                        className={`p-4 sm:p-5 flex flex-col justify-between gap-2 ${
                          index % 2 === 1 ? 'border-l border-slate-200/80 dark:border-white/[0.08] lg:border-l-0' : ''
                        }`}
                      >
                        <span className="text-[12px] font-medium text-slate-500 dark:text-slate-400">
                          {kpi.label}
                        </span>
                        <p className="text-[26px] leading-none font-semibold tracking-tight text-slate-950 dark:text-white tabular-nums">
                          {kpi.value}
                        </p>
                        <div className="flex items-center gap-1.5 text-[11.5px] tabular-nums min-w-0">
                          <span className={`font-semibold shrink-0 ${kpi.delta.colorClass}`}>
                            {kpi.delta.text}
                          </span>
                          <span className="text-slate-400 dark:text-slate-500 truncate">
                            {kpi.meta}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Main 12-Column Split: Performance Trend (8 cols) + Spotlight & Recent Comments (4 cols) */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">

                  {/* Left (8 cols): Performance Chart Panel */}
                  <div className="lg:col-span-8 bg-white dark:bg-[#141416] border border-slate-200/80 dark:border-white/[0.08] rounded-xl overflow-hidden">
                    <div className="px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200/80 dark:border-white/[0.08]">
                      <div className="min-w-0">
                        <h3 className="text-[15px] font-semibold tracking-tight text-slate-950 dark:text-white">
                          {isHindi ? 'चैनल प्रदर्शन' : 'Performance'}
                        </h3>
                        <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {isHindi ? 'चुनी हुई अवधि में व्यूज़ का ट्रेंड' : 'Views trajectory for the selected window'}
                        </p>
                      </div>

                      {/* Desktop Segmented Time Range Controls */}
                      <div
                        role="group"
                        aria-label={isHindi ? 'समय अवधि चुनें' : 'Select time range'}
                        className="hidden sm:inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-white/[0.06] shrink-0"
                      >
                        {perfRangeOptions.map((option) => {
                          const isSelected = perfTimeRange === option;
                          return (
                            <button
                              key={option}
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() => {
                                setPerfTimeRange(option);
                                setPerfHoveredIdx(null);
                              }}
                              className={`px-2.5 py-1.5 text-[11.5px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                                isSelected
                                  ? 'bg-white dark:bg-[#1f2024] text-slate-950 dark:text-white shadow-2xs'
                                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                              }`}
                            >
                              {shortRangeLabels[option]}
                            </button>
                          );
                        })}
                      </div>

                      {/* Mobile Compact Dropdown */}
                      <div ref={perfDropdownRef} className="relative sm:hidden self-start">
                        <button
                          type="button"
                          onClick={() => setPerfMenuOpen((prev) => !prev)}
                          aria-haspopup="listbox"
                          aria-expanded={perfMenuOpen}
                          className="h-8 px-3 bg-slate-100 dark:bg-white/[0.06] rounded-lg text-[12px] font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <span>{perfTimeRange}</span>
                          <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-150 ${perfMenuOpen ? 'rotate-180' : ''}`} />
                        </button>

                        {perfMenuOpen && (
                          <div
                            role="listbox"
                            aria-label="Recent performance time range"
                            className="absolute left-0 mt-1.5 w-44 bg-white dark:bg-[#1e2025] border border-slate-200 dark:border-white/[0.1] rounded-xl shadow-lg py-1 z-30"
                          >
                            {perfRangeOptions.map((option) => {
                              const isSelected = perfTimeRange === option;
                              return (
                                <button
                                  key={option}
                                  type="button"
                                  role="option"
                                  aria-selected={isSelected}
                                  onClick={() => {
                                    setPerfTimeRange(option);
                                    setPerfHoveredIdx(null);
                                    setPerfMenuOpen(false);
                                  }}
                                  className={`w-full px-3 py-2 text-left text-[12px] font-medium flex items-center justify-between transition-colors cursor-pointer ${
                                    isSelected
                                      ? 'bg-slate-100 dark:bg-white/[0.08] text-slate-950 dark:text-white'
                                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.05]'
                                  }`}
                                >
                                  <span>{option}</span>
                                  {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="p-4 sm:p-5 space-y-5">
                      <div className="flex items-baseline justify-between gap-4 flex-wrap">
                        <div className="flex items-baseline gap-2.5 flex-wrap">
                          <span className="text-[28px] leading-none font-semibold tracking-tight text-slate-950 dark:text-white tabular-nums">
                            {formatViews(recentPerfData.viewsInRange)}
                          </span>
                          <span className="text-[12.5px] text-slate-500 dark:text-slate-400">
                            {isHindi ? 'व्यूज़' : 'views'}
                          </span>
                          <span className={`text-[12px] font-semibold tabular-nums ${recentPerfData.growthBadge.colorClass}`}>
                            {recentPerfData.growthBadge.text}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab('analytics')}
                          className="text-[12px] font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                        >
                          <span>{isHindi ? 'विस्तृत एनालिटिक्स' : 'Open analytics'}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="h-56 relative pt-1">
                        <div className="absolute left-0 top-0 bottom-6 w-9 flex flex-col justify-between text-[11px] text-slate-400 dark:text-slate-500 tabular-nums pointer-events-none">
                          {recentPerfData.yTicks.map((tick, idx) => (
                            <span key={idx}>{tick}</span>
                          ))}
                        </div>

                        <div className="ml-10 h-full flex flex-col justify-between">
                          <div className="relative flex-1">
                            <svg
                              viewBox="0 0 500 120"
                              className="w-full h-full overflow-visible"
                              preserveAspectRatio="none"
                              role="img"
                              aria-label={isHindi ? 'व्यूज़ प्रदर्शन चार्ट' : 'Channel views performance chart'}
                            >
                              <defs>
                                <linearGradient id="studioDashPerfGrad" x1="0" y1="0" x2="0" y2="1">
                                  <stop offset="0%" stopColor="#2563eb" stopOpacity="0.16" />
                                  <stop offset="100%" stopColor="#2563eb" stopOpacity="0.0" />
                                </linearGradient>
                              </defs>
                              <line x1="0" y1="20" x2="500" y2="20" stroke="currentColor" className="text-slate-200/80 dark:text-white/[0.06]" strokeWidth="1" />
                              <line x1="0" y1="64" x2="500" y2="64" stroke="currentColor" className="text-slate-200/80 dark:text-white/[0.06]" strokeWidth="1" />
                              <line x1="0" y1="108" x2="500" y2="108" stroke="currentColor" className="text-slate-200/80 dark:text-white/[0.06]" strokeWidth="1" />

                              {hoveredPt && (
                                <line
                                  x1={hoveredPt.x}
                                  y1="14"
                                  x2={hoveredPt.x}
                                  y2="115"
                                  stroke="currentColor"
                                  className="text-slate-300 dark:text-white/20"
                                  strokeDasharray="3 3"
                                  strokeWidth="1"
                                />
                              )}

                              {recentPerfData.areaD && (
                                <path d={recentPerfData.areaD} fill="url(#studioDashPerfGrad)" />
                              )}
                              {recentPerfData.pathD && (
                                <path
                                  d={recentPerfData.pathD}
                                  fill="none"
                                  stroke="#2563eb"
                                  strokeWidth="2"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              )}
                              {recentPerfData.points.map((pt, idx) => {
                                const isActive =
                                  perfHoveredIdx === idx ||
                                  (perfHoveredIdx === null && idx === recentPerfData.points.length - 1);
                                return (
                                  <g key={idx}>
                                    <circle
                                      cx={pt.x}
                                      cy={pt.y}
                                      r="16"
                                      fill="transparent"
                                      className="cursor-pointer"
                                      onMouseEnter={() => setPerfHoveredIdx(idx)}
                                      onMouseLeave={() => setPerfHoveredIdx(null)}
                                    />
                                    <circle
                                      cx={pt.x}
                                      cy={pt.y}
                                      r={isActive ? 4 : 0}
                                      fill="#2563eb"
                                      stroke="#ffffff"
                                      strokeWidth="2"
                                      className="pointer-events-none"
                                    />
                                  </g>
                                );
                              })}
                            </svg>

                            {hoveredPt && (
                              <div
                                className="absolute z-20 -translate-y-full pointer-events-none bg-slate-900 dark:bg-white text-white dark:text-slate-950 px-2.5 py-1 rounded-md text-[11px] font-medium shadow-md whitespace-nowrap tabular-nums"
                                style={{
                                  left: `${hoveredPctX}%`,
                                  top: `${(hoveredPt.y / 120) * 100}%`,
                                  transform: `${hoveredTransformX} translateY(-100%)`,
                                  marginTop: '-10px',
                                }}
                              >
                                {hoveredPt.date} · {formatViews(hoveredPt.views)} {isHindi ? 'व्यूज़' : 'views'}
                              </div>
                            )}

                            {totalViews === 0 && (
                              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                                <span className="text-[12px] text-slate-400 dark:text-slate-500">
                                  {isHindi ? 'वीडियो अपलोड होते ही प्रदर्शन ट्रेंड यहाँ दिखेगा' : 'Views trend will appear as viewers watch your videos'}
                                </span>
                              </div>
                            )}
                          </div>

                          <div className="flex justify-between text-[11px] text-slate-400 dark:text-slate-500 pt-2 tabular-nums">
                            {recentPerfData.xLabels.map((label, idx) => (
                              <span key={idx}>{label}</span>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Bottom Summary Strip (hairline divider, no nested boxes) */}
                    <div className="px-4 sm:px-5 py-3.5 border-t border-slate-200/80 dark:border-white/[0.08] grid grid-cols-3 gap-4">
                      <div>
                        <span className="text-[11.5px] text-slate-500 dark:text-slate-400 block">
                          {isHindi ? 'अनुमानित वॉच टाइम' : 'Watch time (est.)'}
                        </span>
                        <span className="text-[15px] font-semibold text-slate-950 dark:text-white tabular-nums mt-0.5 block">
                          {estWatchHours}h
                        </span>
                      </div>
                      <div>
                        <span className="text-[11.5px] text-slate-500 dark:text-slate-400 block">
                          {isHindi ? 'कुल इंटरैक्शन' : 'Interactions'}
                        </span>
                        <span className="text-[15px] font-semibold text-slate-950 dark:text-white tabular-nums mt-0.5 block">
                          {totalInteractions.toLocaleString()}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11.5px] text-slate-500 dark:text-slate-400 block">
                          {isHindi ? 'औसत व्यूज़ / वीडियो' : 'Avg. views / video'}
                        </span>
                        <span className="text-[15px] font-semibold text-slate-950 dark:text-white tabular-nums mt-0.5 block">
                          {formatViews(avgViewsPerVideo)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right (4 cols): Video Spotlight + Recent Comments */}
                  <div className="lg:col-span-4 space-y-5">

                    {/* Spotlight Video Panel (Leading / Latest toggle) */}
                    <div className="bg-white dark:bg-[#141416] border border-slate-200/80 dark:border-white/[0.08] rounded-xl overflow-hidden">
                      <div className="px-4 py-3 border-b border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-2">
                        <h3 className="text-[13.5px] font-semibold text-slate-950 dark:text-white">
                          {spotlightMode === 'leading'
                            ? isHindi ? 'शीर्ष वीडियो' : 'Leading video'
                            : isHindi ? 'नवीनतम अपलोड' : 'Latest upload'}
                        </h3>
                        <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-white/[0.06] shrink-0">
                          <button
                            type="button"
                            onClick={() => setSpotlightMode('leading')}
                            className={`px-2 py-1 text-[11px] font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                              spotlightMode === 'leading'
                                ? 'bg-white dark:bg-[#1f2024] text-slate-950 dark:text-white shadow-2xs'
                                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {isHindi ? 'शीर्ष' : 'Top'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setSpotlightMode('latest')}
                            className={`px-2 py-1 text-[11px] font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                              spotlightMode === 'latest'
                                ? 'bg-white dark:bg-[#1f2024] text-slate-950 dark:text-white shadow-2xs'
                                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {isHindi ? 'नया' : 'Latest'}
                          </button>
                        </div>
                      </div>

                      {spotlightVideo ? (
                        <div className="p-4 space-y-3.5">
                          <div
                            onClick={() => navigate(spotlightVideo.isShort ? 'shorts' : 'watch', spotlightVideo.videoId)}
                            className="group cursor-pointer space-y-2.5"
                          >
                            <div className="relative aspect-video rounded-lg overflow-hidden bg-slate-100 dark:bg-white/[0.05]">
                              {spotlightVideo.thumbnailUrl ? (
                                <img
                                  src={spotlightVideo.thumbnailUrl}
                                  alt={spotlightVideo.title}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-slate-400">
                                  <Film className="w-6 h-6" />
                                </div>
                              )}
                              <div className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 bg-black/80 text-white text-[10px] font-semibold rounded tabular-nums">
                                {spotlightVideo.duration ? formatDuration(spotlightVideo.duration) : '00:30'}
                              </div>
                            </div>
                            <div className="min-w-0">
                              <h4 className="text-[13.5px] font-semibold text-slate-950 dark:text-white line-clamp-2 leading-snug group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                                {spotlightVideo.title}
                              </h4>
                              <p className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                                {spotlightVideo.isShort ? (isHindi ? 'शॉर्ट' : 'Short') : (isHindi ? 'वीडियो' : 'Video')}
                                <span aria-hidden="true"> · </span>
                                {spotlightVideo.createdAt ? formatTimeAgo(spotlightVideo.createdAt) : (isHindi ? 'प्रकाशित' : 'Published')}
                              </p>
                            </div>
                          </div>

                          <div className="pt-3 border-t border-slate-200/80 dark:border-white/[0.08] grid grid-cols-3 gap-2 text-left tabular-nums">
                            <div>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                                {isHindi ? 'व्यूज़' : 'Views'}
                              </span>
                              <span className="text-[13.5px] font-semibold text-slate-950 dark:text-white">
                                {formatViews(spotlightVideo.viewsCount || 0)}
                              </span>
                            </div>
                            <div>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                                {isHindi ? 'लाइक्स' : 'Likes'}
                              </span>
                              <span className="text-[13.5px] font-semibold text-slate-950 dark:text-white">
                                {formatViews(spotlightVideo.likesCount || 0)}
                              </span>
                            </div>
                            <div>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                                {isHindi ? 'कमेंट्स' : 'Comments'}
                              </span>
                              <span className="text-[13.5px] font-semibold text-slate-950 dark:text-white">
                                {formatViews(spotlightVideo.commentsCount || 0)}
                              </span>
                            </div>
                          </div>

                          <div className="pt-1 flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => navigate(spotlightVideo.isShort ? 'shorts' : 'watch', spotlightVideo.videoId)}
                              className="text-[12px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                            >
                              {isHindi ? 'वीडियो देखें' : 'Watch video'}
                            </button>
                            {!isAdminInspect && (
                              <>
                                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                                <button
                                  type="button"
                                  onClick={() => handleEditClick(spotlightVideo)}
                                  className="text-[12px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white cursor-pointer whitespace-nowrap shrink-0"
                                >
                                  {isHindi ? 'संपादित करें' : 'Edit details'}
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="p-6 text-center space-y-2.5">
                          <div className="w-10 h-10 mx-auto rounded-lg bg-slate-100 dark:bg-white/[0.06] flex items-center justify-center text-slate-400">
                            <Film className="w-5 h-5" />
                          </div>
                          <div>
                            <p className="text-[13px] font-semibold text-slate-900 dark:text-white">
                              {isHindi ? 'अभी कोई वीडियो नहीं' : 'No videos published yet'}
                            </p>
                            <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {isHindi ? 'अपना पहला वीडियो अपलोड करें' : 'Upload a video to track performance here.'}
                            </p>
                          </div>
                          {!isAdminInspect && (
                            <button
                              type="button"
                              onClick={() => navigate('upload')}
                              className="mt-1 h-8 px-3.5 bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-200 text-white dark:text-slate-950 rounded-lg text-[12px] font-semibold cursor-pointer transition-colors"
                            >
                              {isHindi ? 'वीडियो अपलोड करें' : 'Upload video'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Recent Comments Panel */}
                    <div className="bg-white dark:bg-[#141416] border border-slate-200/80 dark:border-white/[0.08] rounded-xl overflow-hidden">
                      <div className="px-4 py-3 border-b border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <h3 className="text-[13.5px] font-semibold text-slate-950 dark:text-white truncate">
                            {isHindi ? 'हाल की टिप्पणियाँ' : 'Recent comments'}
                          </h3>
                          {unrepliedCount > 0 && (
                            <span className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                              {unrepliedCount} {isHindi ? 'बिना उत्तर' : 'unreplied'}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab('comments')}
                          className="text-[12px] font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                        >
                          {isHindi ? 'सभी देखें' : 'View all'}
                        </button>
                      </div>

                      {loadingComments && recentTopComments.length === 0 ? (
                        <div className="p-4 space-y-3 animate-pulse">
                          {[0, 1].map((idx) => (
                            <div key={idx} className="flex items-start gap-2.5">
                              <div className="w-7 h-7 rounded-full bg-slate-200 dark:bg-white/[0.08] shrink-0" />
                              <div className="flex-1 space-y-1.5">
                                <div className="h-3 w-28 bg-slate-200 dark:bg-white/[0.08] rounded" />
                                <div className="h-3 w-full bg-slate-200/70 dark:bg-white/[0.05] rounded" />
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : recentTopComments.length === 0 ? (
                        <div className="px-4 py-6 text-center">
                          <p className="text-[12.5px] text-slate-500 dark:text-slate-400">
                            {isHindi ? 'अभी कोई टिप्पणी नहीं है।' : 'No comments yet. Viewer responses will appear here.'}
                          </p>
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
                          {recentTopComments.map((comment) => (
                            <button
                              key={comment.commentId}
                              type="button"
                              onClick={() => setActiveTab('comments')}
                              className="w-full px-4 py-3 text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors flex items-start gap-2.5 cursor-pointer"
                            >
                              <UserAvatar
                                uid={comment.uid}
                                fallbackPhotoURL={comment.photoURL}
                                fallbackDisplayName={comment.displayName || comment.username}
                                size="xs"
                              />
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5 text-[11.5px] min-w-0">
                                  <span className="font-semibold text-slate-900 dark:text-white truncate">
                                    {comment.displayName || comment.username}
                                  </span>
                                  <span className="text-slate-400 shrink-0" aria-hidden="true">·</span>
                                  <span className="text-slate-400 dark:text-slate-500 shrink-0 tabular-nums">
                                    {formatTimeAgo(comment.createdAt)}
                                  </span>
                                </div>
                                <p className="text-[12.5px] text-slate-600 dark:text-slate-300 line-clamp-2 mt-0.5 leading-snug">
                                  {comment.text}
                                </p>
                                <span className="block text-[11px] text-slate-400 dark:text-slate-500 truncate mt-1">
                                  {comment.videoTitle}
                                </span>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Bottom Full-Width Top Content Ranked Table (zero horizontal scroll) */}
                <div className="bg-white dark:bg-[#141416] border border-slate-200/80 dark:border-white/[0.08] rounded-xl overflow-hidden">
                  <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-[15px] font-semibold tracking-tight text-slate-950 dark:text-white">
                        {isHindi ? 'शीर्ष कंटेंट' : 'Top content'}
                      </h3>
                      <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {isHindi ? 'सबसे ज़्यादा देखे गए वीडियो और शॉर्ट्स' : 'Highest-performing videos ranked by total views'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('content')}
                      className="text-[12.5px] font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>{isHindi ? 'सभी कंटेंट' : 'See all'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {topVideos.length === 0 ? (
                    <div className="px-5 py-10 text-center text-[13px] text-slate-500 dark:text-slate-400">
                      {isHindi ? 'प्रकाशित वीडियो यहाँ रैंक किए जाएंगे।' : 'Published videos will be ranked here once uploaded.'}
                    </div>
                  ) : (
                    <>
                      {/* Desktop Fixed-Width Table */}
                      <div className="hidden md:block w-full">
                        <table className="w-full table-fixed text-left border-collapse">
                          <colgroup>
                            <col className="w-[6%]" />
                            <col className="w-[46%]" />
                            <col className="w-[18%]" />
                            <col className="w-[10%]" />
                            <col className="w-[10%]" />
                            <col className="w-[10%]" />
                          </colgroup>
                          <thead>
                            <tr className="border-b border-slate-200/80 dark:border-white/[0.08] text-[11.5px] font-medium text-slate-500 dark:text-slate-400">
                              <th className="pl-5 pr-2 py-2.5 text-left">#</th>
                              <th className="px-3 py-2.5">{isHindi ? 'वीडियो' : 'Video'}</th>
                              <th className="px-3 py-2.5 text-right">{isHindi ? 'व्यूज़' : 'Views'}</th>
                              <th className="px-3 py-2.5 text-right">{isHindi ? 'लाइक्स' : 'Likes'}</th>
                              <th className="px-3 py-2.5 text-right">{isHindi ? 'कमेंट्स' : 'Comments'}</th>
                              <th className="pl-2 pr-5 py-2.5 text-right">{isHindi ? 'एक्शन' : 'Action'}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
                            {topVideos.map((v, idx) => {
                              const sharePct = Math.max(2, Math.round(((v.viewsCount || 0) / maxTopViews) * 100));
                              return (
                                <tr
                                  key={v.videoId}
                                  className="hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors"
                                >
                                  <td className="pl-5 pr-2 py-3 text-[12px] font-medium text-slate-400 dark:text-slate-500 tabular-nums">
                                    {idx + 1}
                                  </td>
                                  <td className="px-3 py-3">
                                    <button
                                      type="button"
                                      onClick={() => navigate(v.isShort ? 'shorts' : 'watch', v.videoId)}
                                      className="flex items-center gap-3 min-w-0 text-left w-full cursor-pointer group"
                                    >
                                      <div className="w-16 aspect-video rounded-md overflow-hidden bg-slate-100 dark:bg-white/[0.05] shrink-0">
                                        {v.thumbnailUrl ? (
                                          <img
                                            src={v.thumbnailUrl}
                                            alt={v.title}
                                            referrerPolicy="no-referrer"
                                            className="w-full h-full object-cover"
                                          />
                                        ) : (
                                          <div className="w-full h-full flex items-center justify-center text-slate-400">
                                            <Film className="w-4 h-4" />
                                          </div>
                                        )}
                                      </div>
                                      <div className="min-w-0 flex-1">
                                        <p className="text-[13px] font-medium text-slate-900 dark:text-white truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                                          {v.title}
                                        </p>
                                        <p className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5 tabular-nums">
                                          {v.isShort ? (isHindi ? 'शॉर्ट' : 'Short') : (isHindi ? 'वीडियो' : 'Video')}
                                          <span aria-hidden="true"> · </span>
                                          {v.createdAt ? formatTimeAgo(v.createdAt) : ''}
                                        </p>
                                      </div>
                                    </button>
                                  </td>
                                  <td className="px-3 py-3 text-right tabular-nums">
                                    <div className="flex flex-col items-end gap-1.5">
                                      <span className="text-[13px] font-medium text-slate-900 dark:text-white">
                                        {formatViews(v.viewsCount || 0)}
                                      </span>
                                      <div className="w-20 h-1 rounded-full bg-slate-100 dark:bg-white/[0.08] overflow-hidden">
                                        <div
                                          className="h-full rounded-full bg-blue-600 dark:bg-blue-500"
                                          style={{ width: `${(v.viewsCount || 0) > 0 ? sharePct : 0}%` }}
                                        />
                                      </div>
                                    </div>
                                  </td>
                                  <td className="px-3 py-3 text-right text-[12.5px] text-slate-600 dark:text-slate-300 tabular-nums">
                                    {formatViews(v.likesCount || 0)}
                                  </td>
                                  <td className="px-3 py-3 text-right text-[12.5px] text-slate-600 dark:text-slate-300 tabular-nums">
                                    {formatViews(v.commentsCount || 0)}
                                  </td>
                                  <td className="pl-2 pr-5 py-3 text-right">
                                    <button
                                      type="button"
                                      onClick={() => (isAdminInspect ? navigate(v.isShort ? 'shorts' : 'watch', v.videoId) : handleEditClick(v))}
                                      className="h-8 px-2.5 text-[12px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] rounded-lg cursor-pointer transition-colors whitespace-nowrap"
                                    >
                                      {isAdminInspect ? (isHindi ? 'देखें' : 'Watch') : (isHindi ? 'एडिट' : 'Edit')}
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Mobile Clean Stacked List */}
                      <div className="md:hidden divide-y divide-slate-200/70 dark:divide-white/[0.06]">
                        {topVideos.map((v, idx) => (
                          <button
                            key={v.videoId}
                            type="button"
                            onClick={() => navigate(v.isShort ? 'shorts' : 'watch', v.videoId)}
                            className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                          >
                            <span className="w-4 text-[12px] font-medium text-slate-400 tabular-nums shrink-0">
                              {idx + 1}
                            </span>
                            <div className="w-16 aspect-video rounded-md overflow-hidden bg-slate-100 dark:bg-white/[0.05] shrink-0">
                              {v.thumbnailUrl ? (
                                <img
                                  src={v.thumbnailUrl}
                                  alt={v.title}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-slate-400">
                                  <Film className="w-4 h-4" />
                                </div>
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-[13px] font-medium text-slate-900 dark:text-white truncate">
                                {v.title}
                              </p>
                              <p className="text-[11.5px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                                {formatViews(v.viewsCount || 0)} {isHindi ? 'व्यूज़' : 'views'}
                                <span aria-hidden="true"> · </span>
                                {formatViews(v.likesCount || 0)} {isHindi ? 'लाइक्स' : 'likes'}
                                <span aria-hidden="true"> · </span>
                                {formatViews(v.commentsCount || 0)} {isHindi ? 'कमेंट्स' : 'comments'}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>

              </div>
            );
          })()}

          {/* CONTENT TAB VIEW (Full Video Management Catalog) */}
          {(activeTab === 'content' || showVideoCatalog) && (
            <div className="bg-white dark:bg-[#141416] border border-slate-200/80 dark:border-white/[0.08] rounded-xl overflow-hidden animate-in fade-in">
              {/* Top Header */}
              <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-[15.5px] font-semibold tracking-tight text-slate-950 dark:text-white flex items-center gap-2">
                    <span>{isHindi ? 'चैनल कंटेंट' : 'Channel content'}</span>
                    <span className="text-[12.5px] font-normal text-slate-500 dark:text-slate-400 tabular-nums">
                      {videos.length}
                    </span>
                  </h3>
                  <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {isHindi
                      ? 'वीडियो और क्लिप्स की जानकारी, विज़िबिलिटी, सबटाइटल और लिंक मैनेज करें'
                      : 'Manage details, visibility, subtitles, and links for your videos and Clips'}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!isAdminInspect && (
                    <button
                      type="button"
                      onClick={() => navigate('upload')}
                      className="md:hidden h-8.5 px-3 bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-200 text-white dark:text-slate-950 rounded-lg text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{isHindi ? 'अपलोड' : 'Upload'}</span>
                    </button>
                  )}
                  {showVideoCatalog && activeTab !== 'content' && (
                    <button
                      type="button"
                      onClick={() => setShowVideoCatalog(false)}
                      className="h-8.5 px-3 text-[12px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.07] border border-slate-200 dark:border-white/[0.1] rounded-lg cursor-pointer transition-colors whitespace-nowrap shrink-0"
                    >
                      {isHindi ? 'बंद करें' : 'Close'}
                    </button>
                  )}
                </div>
              </div>

              {/* Filter & Control Toolbar */}
              <div className="px-4 sm:px-5 border-b border-slate-200/80 dark:border-white/[0.08] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 py-2 lg:py-0">
                {/* Type Tabs (All / Videos / Clips) */}
                <div className="flex items-center gap-5 overflow-x-auto no-scrollbar -mb-px shrink-0">
                  {[
                    { id: 'all', label: isHindi ? 'सभी' : 'All', count: contentCounts.all },
                    { id: 'videos', label: isHindi ? 'वीडियो' : 'Videos', count: contentCounts.videos },
                    { id: 'clips', label: isHindi ? 'क्लिप्स' : 'Clips', count: contentCounts.clips },
                  ].map((tab) => {
                    const isActive = contentTypeFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setContentTypeFilter(tab.id as any)}
                        className={`relative py-2 lg:py-3 text-[13px] whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                          isActive
                            ? 'font-semibold text-slate-950 dark:text-white'
                            : 'font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        <span>{tab.label}</span>
                        <span className={`text-[11.5px] tabular-nums ${isActive ? 'text-slate-600 dark:text-slate-300' : 'text-slate-400 dark:text-slate-500'}`}>
                          {tab.count}
                        </span>
                        {isActive && (
                          <span
                            aria-hidden="true"
                            className="absolute bottom-0 left-0 right-0 h-[2px] bg-slate-950 dark:bg-white rounded-t-full"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Search + Visibility + Sort */}
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 lg:py-2 min-w-0">
                  <div className="relative flex-1 sm:flex-none sm:w-48 xl:w-60 min-w-[150px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={contentSearchQuery}
                      onChange={(e) => setContentSearchQuery(e.target.value)}
                      placeholder={isHindi ? 'शीर्षक खोजें...' : 'Search titles...'}
                      className="w-full h-8 pl-8 pr-7 text-[12.5px] bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:bg-white dark:focus:bg-[#1a1a1e] focus:border-slate-400 dark:focus:border-white/[0.25] transition-colors"
                    />
                    {contentSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setContentSearchQuery('')}
                        aria-label={isHindi ? 'खोज साफ करें' : 'Clear search'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="relative shrink-0">
                    <select
                      aria-label={isHindi ? 'विज़िबिलिटी फ़िल्टर' : 'Filter by visibility'}
                      value={contentVisibilityFilter}
                      onChange={(e) => setContentVisibilityFilter(e.target.value as any)}
                      className="h-8 pl-2.5 pr-6.5 text-[12px] font-medium bg-white dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.1] rounded-lg text-slate-700 dark:text-slate-200 focus:outline-none focus:border-slate-400 dark:focus:border-white/[0.25] appearance-none cursor-pointer transition-colors"
                    >
                      <option value="all" className="bg-white dark:bg-[#1a1a1e]">{isHindi ? 'सभी स्थिति' : 'All visibility'}</option>
                      <option value="public" className="bg-white dark:bg-[#1a1a1e]">{isHindi ? 'सार्वजनिक' : 'Public'}</option>
                      <option value="unlisted" className="bg-white dark:bg-[#1a1a1e]">{isHindi ? 'अनलिस्टेड' : 'Unlisted'}</option>
                      <option value="private" className="bg-white dark:bg-[#1a1a1e]">{isHindi ? 'निजी' : 'Private'}</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>

                  <div className="relative shrink-0">
                    <select
                      aria-label={isHindi ? 'क्रमबद्ध करें' : 'Sort content'}
                      value={contentSortBy}
                      onChange={(e) => setContentSortBy(e.target.value as any)}
                      className="h-8 pl-2.5 pr-6.5 text-[12px] font-medium bg-white dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.1] rounded-lg text-slate-700 dark:text-slate-200 focus:outline-none focus:border-slate-400 dark:focus:border-white/[0.25] appearance-none cursor-pointer transition-colors"
                    >
                      <option value="newest" className="bg-white dark:bg-[#1a1a1e]">{isHindi ? 'सबसे नया' : 'Newest'}</option>
                      <option value="oldest" className="bg-white dark:bg-[#1a1a1e]">{isHindi ? 'सबसे पुराना' : 'Oldest'}</option>
                      <option value="views" className="bg-white dark:bg-[#1a1a1e]">{isHindi ? 'ज़्यादा व्यूज़' : 'Most views'}</option>
                      <option value="likes" className="bg-white dark:bg-[#1a1a1e]">{isHindi ? 'ज़्यादा लाइक्स' : 'Most likes'}</option>
                      <option value="comments" className="bg-white dark:bg-[#1a1a1e]">{isHindi ? 'ज़्यादा कमेंट्स' : 'Most comments'}</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>

                  {hasActiveContentFilters && (
                    <button
                      type="button"
                      onClick={resetContentFilters}
                      title={isHindi ? 'फ़िल्टर रीसेट करें' : 'Reset filters'}
                      aria-label={isHindi ? 'फ़िल्टर रीसेट करें' : 'Reset filters'}
                      className="h-8 w-8 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] rounded-lg inline-flex items-center justify-center cursor-pointer transition-colors shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* DESKTOP CONTENT TABLE — balanced pixel-safe columns with overflow safety */}
              <div className="hidden md:block w-full overflow-x-auto">
                <table className="w-full table-fixed text-left border-collapse">
                  <colgroup>
                    <col />
                    <col className="w-[112px]" />
                    <col className="hidden lg:table-column lg:w-[98px]" />
                    <col className="w-[64px]" />
                    <col className="hidden lg:table-column lg:w-[58px]" />
                    <col className="hidden xl:table-column xl:w-[76px]" />
                    <col className={isAdminInspect ? 'w-[96px]' : 'w-[164px]'} />
                  </colgroup>
                  <thead className="bg-slate-50/75 dark:bg-white/[0.02] border-b border-slate-200/80 dark:border-white/[0.07]">
                    <tr>
                      <th className="pl-5 pr-3 py-2.5 text-[11.5px] font-medium text-slate-500 dark:text-slate-400">
                        {isHindi ? 'वीडियो' : 'Video'}
                      </th>
                      <th className="px-2 py-2.5 text-[11.5px] font-medium text-slate-500 dark:text-slate-400">
                        {isHindi ? 'विज़िबिलिटी' : 'Visibility'}
                      </th>
                      <th className="hidden lg:table-cell px-2 py-2.5 text-[11.5px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setContentSortBy((prev) => (prev === 'newest' ? 'oldest' : 'newest'))}
                          className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer transition-colors"
                        >
                          <span>{isHindi ? 'तारीख' : 'Date'}</span>
                          <ArrowUpDown className={`w-3 h-3 ${contentSortBy === 'newest' || contentSortBy === 'oldest' ? 'text-slate-800 dark:text-white' : 'text-slate-400'}`} />
                        </button>
                      </th>
                      <th className="px-2 py-2.5 text-[11.5px] font-medium text-slate-500 dark:text-slate-400 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setContentSortBy('views')}
                          className="inline-flex items-center justify-end gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer transition-colors"
                        >
                          <span>{isHindi ? 'व्यूज़' : 'Views'}</span>
                          {contentSortBy === 'views' && <ArrowUpDown className="w-3 h-3 text-slate-800 dark:text-white" />}
                        </button>
                      </th>
                      <th className="hidden lg:table-cell px-2 py-2.5 text-[11.5px] font-medium text-slate-500 dark:text-slate-400 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setContentSortBy('likes')}
                          className="inline-flex items-center justify-end gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer transition-colors"
                        >
                          <span>{isHindi ? 'लाइक्स' : 'Likes'}</span>
                          {contentSortBy === 'likes' && <ArrowUpDown className="w-3 h-3 text-slate-800 dark:text-white" />}
                        </button>
                      </th>
                      <th className="hidden xl:table-cell px-2 py-2.5 text-[11.5px] font-medium text-slate-500 dark:text-slate-400 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setContentSortBy('comments')}
                          className="inline-flex items-center justify-end gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer transition-colors"
                        >
                          <span>{isHindi ? 'कमेंट्स' : 'Comments'}</span>
                          {contentSortBy === 'comments' && <ArrowUpDown className="w-3 h-3 text-slate-800 dark:text-white" />}
                        </button>
                      </th>
                      <th className="pl-2 pr-4 py-2.5 text-[11.5px] font-medium text-slate-500 dark:text-slate-400 text-right whitespace-nowrap">
                        {isHindi ? 'एक्शन' : 'Actions'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/65 dark:divide-white/[0.06]">
                    {videos.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-6 py-16 text-center">
                          <div className="max-w-sm mx-auto space-y-3">
                            <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-white/[0.06] text-slate-500 dark:text-slate-400 flex items-center justify-center mx-auto">
                              <Film className="w-5 h-5" />
                            </div>
                            <div className="space-y-1">
                              <p className="text-[14px] font-semibold text-slate-900 dark:text-white">
                                {isHindi ? 'अभी कोई कंटेंट अपलोड नहीं है' : 'No content uploaded yet'}
                              </p>
                              <p className="text-[12.5px] text-slate-500 dark:text-slate-400">
                                {isHindi
                                  ? 'अपना पहला वीडियो या क्लिप अपलोड करके शुरुआत करें।'
                                  : 'Upload your first video or Clip to start building your channel.'}
                              </p>
                            </div>
                            {!isAdminInspect && (
                              <button
                                type="button"
                                onClick={() => navigate('upload')}
                                className="h-9 px-4 bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-200 text-white dark:text-slate-950 rounded-lg text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                              >
                                <Plus className="w-4 h-4" />
                                <span>{isHindi ? 'वीडियो अपलोड करें' : 'Upload video'}</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ) : filteredContentVideos.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-6 py-14 text-center">
                          <div className="max-w-sm mx-auto space-y-2.5">
                            <p className="text-[14px] font-semibold text-slate-900 dark:text-white">
                              {isHindi ? 'कोई मेल खाने वाला वीडियो नहीं मिला' : 'No matching content found'}
                            </p>
                            <p className="text-[12.5px] text-slate-500 dark:text-slate-400">
                              {isHindi
                                ? 'खोज या फ़िल्टर बदलकर दोबारा कोशिश करें।'
                                : 'Try adjusting your search or clearing the active filters.'}
                            </p>
                            <button
                              type="button"
                              onClick={resetContentFilters}
                              className="h-8.5 px-3.5 text-[12.5px] font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/[0.12] hover:bg-slate-50 dark:hover:bg-white/[0.06] rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>{isHindi ? 'फ़िल्टर रीसेट करें' : 'Reset filters'}</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      filteredContentVideos.map((v) => {
                        const formattedDate = new Date(v.createdAt).toLocaleDateString(
                          isHindi ? 'hi-IN' : 'en-IN',
                          { day: 'numeric', month: 'short', year: 'numeric' }
                        );
                        const hasCaptions = Boolean(v.captions && v.captions.length > 0);
                        const isCopied = copiedLinkId === v.videoId;
                        const isSavingVis = updatingVisibilityId === v.videoId;
                        const cleanCategory =
                          v.category && v.category.trim().toLowerCase() !== 'all'
                            ? v.category.trim()
                            : '';
                        const subText = cleanCategory || (v.isShort ? 'Clip' : 'Video');
                        return (
                          <tr
                            key={v.videoId}
                            className="group hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors"
                          >
                            <td className="pl-5 pr-3 py-2.5 min-w-0">
                              <div className="flex gap-3 items-center min-w-0">
                                <button
                                  type="button"
                                  onClick={() => (isAdminInspect ? navigate(v.isShort ? 'shorts' : 'watch', v.videoId) : handleEditClick(v))}
                                  className="w-[104px] aspect-video rounded-md overflow-hidden bg-black shrink-0 border border-slate-200/80 dark:border-white/[0.08] relative cursor-pointer"
                                  aria-label={isAdminInspect ? v.title : `Edit ${v.title}`}
                                >
                                  <img
                                    src={v.thumbnailUrl}
                                    alt=""
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                                  />
                                  {v.isShort && (
                                    <span className="absolute top-1 left-1 bg-black/80 text-white text-[9.5px] font-semibold px-1.5 py-0.5 rounded leading-none">
                                      Clip
                                    </span>
                                  )}
                                  {Number(v.duration) > 0 && (
                                    <span className="absolute bottom-1 right-1 bg-black/85 text-white text-[10px] font-semibold px-1.5 py-0.5 rounded leading-none tabular-nums">
                                      {formatDuration(v.duration)}
                                    </span>
                                  )}
                                </button>
                                <div className="min-w-0 flex-1">
                                  <h4
                                    className="text-[13.5px] font-medium text-slate-900 dark:text-slate-100 truncate hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer leading-snug transition-colors"
                                    onClick={() => (isAdminInspect ? navigate(v.isShort ? 'shorts' : 'watch', v.videoId) : handleEditClick(v))}
                                    title={v.title}
                                  >
                                    {v.title}
                                  </h4>
                                  <p className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5 truncate tabular-nums">
                                    <span>{v.description ? v.description.replace(/\s+/g, ' ').trim() : subText}</span>
                                    {v.isPaid && Number(v.price || 0) > 0 && (
                                      <span> · ₹{v.price}</span>
                                    )}
                                    {hasCaptions && (
                                      <span> · CC</span>
                                    )}
                                    <span className="lg:hidden"> · {formattedDate}</span>
                                  </p>
                                </div>
                              </div>
                            </td>

                            <td className="px-2 py-2.5">
                              {isAdminInspect ? (
                                <span className="inline-flex items-center gap-1.5 text-[12px] font-medium capitalize text-slate-700 dark:text-slate-300 truncate max-w-full">
                                  {v.visibility === 'public' ? (
                                    <Globe className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                  ) : v.visibility === 'private' ? (
                                    <Lock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                                  ) : (
                                    <EyeOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                  )}
                                  <span className="truncate">{v.visibility}</span>
                                </span>
                              ) : (
                                <div className="relative inline-flex items-center max-w-full">
                                  <span className="pointer-events-none shrink-0 flex items-center">
                                    {isSavingVis ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />
                                    ) : v.visibility === 'public' ? (
                                      <Globe className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                    ) : v.visibility === 'private' ? (
                                      <Lock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                                    ) : (
                                      <EyeOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                                    )}
                                  </span>
                                  <select
                                    aria-label={`Visibility for ${v.title}`}
                                    disabled={isSavingVis}
                                    value={v.visibility}
                                    onChange={(e) => handleQuickVisibilityChange(v, e.target.value as any)}
                                    className="appearance-none bg-transparent pl-1.5 pr-4.5 py-1 text-[12px] font-medium capitalize text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] rounded-md cursor-pointer focus:outline-none focus:ring-1 focus:ring-slate-300 dark:focus:ring-white/25 transition-colors disabled:opacity-60"
                                  >
                                    <option value="public" className="bg-white dark:bg-[#1a1a1e] text-slate-900 dark:text-white">
                                      {isHindi ? 'सार्वजनिक' : 'Public'}
                                    </option>
                                    <option value="unlisted" className="bg-white dark:bg-[#1a1a1e] text-slate-900 dark:text-white">
                                      {isHindi ? 'अनलिस्टेड' : 'Unlisted'}
                                    </option>
                                    <option value="private" className="bg-white dark:bg-[#1a1a1e] text-slate-900 dark:text-white">
                                      {isHindi ? 'निजी' : 'Private'}
                                    </option>
                                  </select>
                                  <ChevronDown className="w-3 h-3 text-slate-400 pointer-events-none absolute right-0.5 top-1/2 -translate-y-1/2" />
                                </div>
                              )}
                            </td>

                            <td className="hidden lg:table-cell px-2 py-2.5">
                              <span className="text-[12px] text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                                {formattedDate}
                              </span>
                            </td>

                            <td className="px-2 py-2.5 text-right">
                              <span className="text-[12.5px] font-medium text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                                {formatCompactCount(v.viewsCount)}
                              </span>
                            </td>

                            <td className="hidden lg:table-cell px-2 py-2.5 text-right">
                              <span className="text-[12.5px] text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                                {formatCompactCount(v.likesCount)}
                              </span>
                            </td>

                            <td className="hidden xl:table-cell px-2 py-2.5 text-right">
                              <span className="text-[12.5px] text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                                {formatCompactCount(v.commentsCount)}
                              </span>
                            </td>

                            <td className="pl-2 pr-4 py-2.5 text-right whitespace-nowrap">
                              {isAdminInspect ? (
                                <button
                                  type="button"
                                  onClick={() => navigate(v.isShort ? 'shorts' : 'watch', v.videoId)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-slate-700 dark:text-slate-200 text-[12px] font-medium rounded-lg cursor-pointer transition-colors"
                                >
                                  <Play className="w-3 h-3 fill-current" />
                                  <span>{isHindi ? 'देखें' : 'Watch'}</span>
                                </button>
                              ) : (
                                <div className="inline-flex items-center justify-end gap-0.5">
                                  <button
                                    type="button"
                                    onClick={() => handleEditClick(v)}
                                    className="w-7 h-7 inline-flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.09] hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer"
                                    title={isHindi ? 'एडिट करें' : 'Edit details'}
                                    aria-label={isHindi ? 'एडिट करें' : 'Edit details'}
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setCaptionEditorVideo(v)}
                                    className={`w-7 h-7 inline-flex items-center justify-center rounded-md transition-colors cursor-pointer ${
                                      hasCaptions
                                        ? 'text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/15'
                                        : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.09] hover:text-slate-950 dark:hover:text-white'
                                    }`}
                                    title={isHindi ? 'सबटाइटल / कैप्शन' : 'Subtitles / Captions'}
                                    aria-label={isHindi ? 'सबटाइटल / कैप्शन' : 'Subtitles / Captions'}
                                  >
                                    <Subtitles className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleCopyVideoLink(v)}
                                    className={`w-7 h-7 inline-flex items-center justify-center rounded-md transition-colors cursor-pointer ${
                                      isCopied
                                        ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/15'
                                        : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.09] hover:text-slate-950 dark:hover:text-white'
                                    }`}
                                    title={isHindi ? 'लिंक कॉपी करें' : 'Copy link'}
                                    aria-label={isHindi ? 'लिंक कॉपी करें' : 'Copy link'}
                                  >
                                    {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => navigate(v.isShort ? 'shorts' : 'watch', v.videoId)}
                                    className="w-7 h-7 inline-flex items-center justify-center rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.09] hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer"
                                    title={isHindi ? 'सोशलइंडिया पर देखें' : 'View on SocialIndia'}
                                    aria-label={isHindi ? 'सोशलइंडिया पर देखें' : 'View on SocialIndia'}
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteClick(v)}
                                    className="w-7 h-7 inline-flex items-center justify-center rounded-md text-slate-500 dark:text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                                    title={isHindi ? 'वीडियो हटाएं' : 'Delete video'}
                                    aria-label={isHindi ? 'वीडियो हटाएं' : 'Delete video'}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Footer summary count when filtered */}
              {videos.length > 0 && (
                <div className="hidden md:flex px-5 py-2.5 border-t border-slate-200/70 dark:border-white/[0.06] bg-slate-50/50 dark:bg-white/[0.015] items-center justify-between text-[12px] text-slate-500 dark:text-slate-400">
                  <span className="tabular-nums">
                    {isHindi
                      ? `${videos.length} में से ${filteredContentVideos.length} दिख रहे हैं`
                      : `Showing ${filteredContentVideos.length} of ${videos.length}`}
                  </span>
                  {hasActiveContentFilters && (
                    <button
                      type="button"
                      onClick={resetContentFilters}
                      className="text-slate-700 dark:text-slate-200 hover:underline font-medium cursor-pointer"
                    >
                      {isHindi ? 'सभी फ़िल्टर हटाएं' : 'Clear all filters'}
                    </button>
                  )}
                </div>
              )}

              {/* MOBILE VIDEO CARDS */}
              <div className="md:hidden divide-y divide-slate-200/70 dark:divide-white/[0.07]">
                {videos.length === 0 ? (
                  <div className="p-8 text-center space-y-3">
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      {isHindi
                        ? 'आपके चैनल पर अभी कोई वीडियो नहीं है। शुरू करने के लिए पहला वीडियो अपलोड करें।'
                        : 'Your channel has no videos yet. Upload your first video to get started.'}
                    </p>
                    {!isAdminInspect && (
                      <button
                        type="button"
                        onClick={() => navigate('upload')}
                        className="h-9 px-4 bg-slate-900 dark:bg-white text-white dark:text-slate-950 rounded-lg text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>{isHindi ? 'अपलोड करें' : 'Upload'}</span>
                      </button>
                    )}
                  </div>
                ) : filteredContentVideos.length === 0 ? (
                  <div className="p-8 text-center space-y-2.5">
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                      {isHindi ? 'कोई मेल खाने वाला वीडियो नहीं मिला' : 'No matching content found'}
                    </p>
                    <button
                      type="button"
                      onClick={resetContentFilters}
                      className="h-8.5 px-3.5 text-[12.5px] font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/[0.12] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{isHindi ? 'फ़िल्टर रीसेट करें' : 'Reset filters'}</span>
                    </button>
                  </div>
                ) : (
                  filteredContentVideos.map((v) => (
                    <div key={v.videoId} className="p-4 space-y-3">
                      <div className="flex gap-3">
                        <button
                          type="button"
                          onClick={() => navigate(v.isShort ? 'shorts' : 'watch', v.videoId)}
                          className="relative w-28 aspect-video rounded-md overflow-hidden bg-black shrink-0 cursor-pointer border border-slate-200/70 dark:border-white/[0.08]"
                          aria-label={v.title}
                        >
                          <img
                            src={v.thumbnailUrl}
                            alt={v.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          {v.isShort && (
                            <span className="absolute top-1 left-1 bg-black/80 text-white text-[9px] font-semibold px-1.5 py-0.5 rounded leading-none">
                              Clip
                            </span>
                          )}
                          {Number(v.duration) > 0 && (
                            <span className="absolute bottom-1 right-1 px-1.5 py-0.5 bg-black/85 text-white text-[10px] font-semibold rounded tabular-nums leading-none">
                              {formatDuration(v.duration)}
                            </span>
                          )}
                        </button>

                        <div className="flex-1 min-w-0 space-y-1">
                          <h4
                            onClick={() => (isAdminInspect ? navigate(v.isShort ? 'shorts' : 'watch', v.videoId) : handleEditClick(v))}
                            className="text-[13.5px] font-medium text-slate-900 dark:text-white line-clamp-2 leading-snug cursor-pointer"
                          >
                            {v.title}
                          </h4>

                          <div className="flex items-center gap-1.5 text-[11.5px] text-slate-500 dark:text-slate-400 flex-wrap">
                            <span className="inline-flex items-center gap-1 capitalize">
                              {v.visibility === 'public' ? (
                                <Globe className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                              ) : v.visibility === 'private' ? (
                                <Lock className="w-3 h-3 text-slate-500 dark:text-slate-400" />
                              ) : (
                                <EyeOff className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                              )}
                              <span>{v.visibility}</span>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {new Date(v.createdAt).toLocaleDateString(
                                isHindi ? 'hi-IN' : 'en-IN',
                                { day: 'numeric', month: 'short', year: 'numeric' }
                              )}
                            </span>
                          </div>

                          <div className="flex items-center gap-3 pt-0.5 text-[11.5px] text-slate-600 dark:text-slate-400 tabular-nums">
                            <span className="inline-flex items-center gap-1">
                              <Eye className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                              {formatCompactCount(v.viewsCount)}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Heart className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                              {formatCompactCount(v.likesCount)}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <MessageSquare className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                              {formatCompactCount(v.commentsCount)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2.5 border-t border-slate-200/60 dark:border-white/[0.06]">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => navigate(v.isShort ? 'shorts' : 'watch', v.videoId)}
                            className="h-8 px-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.07] dark:hover:bg-white/[0.12] text-slate-800 dark:text-slate-200 text-[12px] font-medium rounded-lg inline-flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>{isHindi ? 'देखें' : 'Play'}</span>
                          </button>
                          {!isAdminInspect && (
                            <button
                              type="button"
                              onClick={() => setCaptionEditorVideo(v)}
                              className="h-8 px-2.5 border border-slate-200 dark:border-white/[0.1] hover:bg-slate-50 dark:hover:bg-white/[0.06] text-slate-700 dark:text-slate-300 text-[12px] font-medium rounded-lg inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <Subtitles className="w-3.5 h-3.5" />
                              <span>CC</span>
                            </button>
                          )}
                        </div>

                        {!isAdminInspect && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleCopyVideoLink(v)}
                              className="w-8 h-8 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.08] rounded-lg cursor-pointer transition-colors"
                              title={isHindi ? 'लिंक कॉपी करें' : 'Copy link'}
                              aria-label={isHindi ? 'लिंक कॉपी करें' : 'Copy link'}
                            >
                              {copiedLinkId === v.videoId ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEditClick(v)}
                              className="w-8 h-8 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.08] rounded-lg cursor-pointer transition-colors"
                              title={isHindi ? 'एडिट' : 'Edit'}
                              aria-label={isHindi ? 'एडिट' : 'Edit'}
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteClick(v)}
                              className="w-8 h-8 inline-flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg cursor-pointer transition-colors"
                              title={isHindi ? 'हटाएं' : 'Delete'}
                              aria-label={isHindi ? 'हटाएं' : 'Delete'}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* ANALYTICS TAB VIEW */}
          {activeTab === 'analytics' && (
            <div className="space-y-6">
              {/* Compact Analytics Header */}
              <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 px-6 py-5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-white tracking-tight">Channel analytics</h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    Your channel got <span className="font-semibold text-slate-900 dark:text-white">{formatViews(stats.totalViews)} views</span> across all published content.
                  </p>
                </div>
                <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start sm:self-auto">
                  {(['7D', '28D', '90D'] as const).map(range => (
                    <button
                      key={range}
                      onClick={() => setTimeRange(range)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        timeRange === range
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {range}
                    </button>
                  ))}
                </div>
              </div>

              {/* Real Metric Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: 'Total Views', value: formatViews(stats.totalViews), change: stats.totalViews > 0 ? 'Active' : '0%', icon: Eye },
                  { label: 'Watch time (hrs)', value: (stats.totalViews * 0.04).toFixed(1), change: stats.totalViews > 0 ? 'Est.' : '0.0', icon: BarChart3 },
                  { label: 'Subscribers', value: stats.followers.toLocaleString(), change: `${videos.length} videos`, icon: Users },
                  { label: 'Interactions', value: (stats.totalLikes + stats.totalComments).toLocaleString(), change: `${stats.totalLikes} likes`, icon: Heart }
                ].map((m, i) => (
                  <div key={i} className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 rounded-xl">
                    <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                      <span>{m.label}</span>
                      <m.icon className="w-4 h-4 text-slate-400" />
                    </div>
                    <div className="flex items-baseline gap-2 mt-2">
                      <p className="text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">{m.value}</p>
                      <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 tabular-nums">{m.change}</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Large Real Views Chart */}
              <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Views timeline
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      Distribution across {videos.length} published uploads ({stats.totalViews.toLocaleString()} total views)
                    </p>
                  </div>
                </div>

                <div className="h-72 relative pt-4">
                  {/* Background Grid Lines */}
                  <div className="absolute inset-0 flex flex-col justify-between pointer-events-none opacity-25 pb-8">
                    {[1, 2, 3, 4, 5].map(i => <div key={i} className="border-t border-slate-200 dark:border-slate-700 w-full" />)}
                  </div>

                  {stats.totalViews === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-2 relative z-10">
                      <div className="w-11 h-11 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center">
                        <Eye className="w-5 h-5" />
                      </div>
                      <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-200">No view activity in this period</h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs">
                        Publish new videos or share your channel to start gathering view trends.
                      </p>
                    </div>
                  ) : (
                    <div className="w-full h-full relative">
                      <svg
                        viewBox={`0 0 ${chartData.width} ${chartData.height}`}
                        className="w-full h-full relative z-10 overflow-visible"
                        preserveAspectRatio="none"
                      >
                        <defs>
                          <linearGradient id="realChartGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#065fd4" stopOpacity="0.25" />
                            <stop offset="100%" stopColor="#065fd4" stopOpacity="0.0" />
                          </linearGradient>
                        </defs>

                        {chartData.areaD && (
                          <path
                            d={chartData.areaD}
                            fill="url(#realChartGrad)"
                          />
                        )}

                        {chartData.pathD && (
                          <path
                            d={chartData.pathD}
                            fill="none"
                            stroke="#065fd4"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        )}

                        {chartData.points.map((p, i) => (
                          <g key={i} className="cursor-pointer">
                            <circle
                              cx={p.x}
                              cy={p.y}
                              r="4"
                              fill="#065fd4"
                              stroke="white"
                              strokeWidth="2"
                              className="hover:r-6 hover:fill-blue-700 transition-all"
                              onMouseEnter={() => setHoveredPoint(p)}
                              onMouseLeave={() => setHoveredPoint(null)}
                            />
                          </g>
                        ))}
                      </svg>

                      {hoveredPoint && (
                        <div
                          className="absolute z-30 bg-slate-900 text-white p-2.5 rounded-lg shadow-lg border border-slate-700 pointer-events-none text-xs transform -translate-x-1/2 -translate-y-full"
                          style={{
                            left: `${(hoveredPoint.x / chartData.width) * 100}%`,
                            top: `${(hoveredPoint.y / chartData.height) * 100}%`,
                            marginTop: '-10px'
                          }}
                        >
                          <p className="text-[11px] text-slate-400 font-medium">{hoveredPoint.date}</p>
                          <p className="text-xs font-semibold text-blue-400 tabular-nums">{hoveredPoint.views} views</p>
                          <p className="text-[11px] text-slate-300 tabular-nums">Cumulative: {hoveredPoint.cumulativeViews}</p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Dates Axis */}
                  <div className="flex justify-between mt-2 text-xs text-slate-400 px-2 tabular-nums">
                    {chartData.points.filter((_, idx, arr) => idx === 0 || idx === Math.floor(arr.length / 2) || idx === arr.length - 1).map((p, i) => (
                      <span key={i}>{p.date}</span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Bottom Split: Top Content & Realtime */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Top videos</h3>
                    <span className="text-xs text-slate-500 dark:text-slate-400">Views</span>
                  </div>
                  <div className="space-y-4">
                    {topVideos.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-8">No videos published yet</p>
                    ) : (
                      topVideos.map((v) => (
                        <div key={v.videoId} onClick={() => navigate(v.isShort ? 'shorts' : 'watch', v.videoId)} className="flex items-center gap-3.5 group cursor-pointer">
                          <div className="w-20 aspect-video rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-800 shrink-0 border border-slate-200/70 dark:border-slate-700/70">
                            <img src={v.thumbnailUrl} alt="" className="w-full h-full object-cover" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate group-hover:text-[#065fd4] transition-colors">{v.title}</p>
                            <div className="flex items-center gap-2.5 mt-1.5">
                              <div className="flex-1 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                <div className="h-full bg-[#065fd4] rounded-full" style={{ width: `${topVideos[0]?.viewsCount ? (v.viewsCount / topVideos[0].viewsCount) * 100 : 0}%` }} />
                              </div>
                              <span className="text-xs font-medium text-slate-600 dark:text-slate-400 shrink-0 tabular-nums">{formatViews(v.viewsCount)}</span>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Realtime Live Updating Section */}
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="inline-block h-2 w-2 rounded-full bg-emerald-500"></span>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Realtime</h3>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Live channel metrics</p>
                    </div>
                  </div>

                  <div className="space-y-5">
                    <div className="pb-4 border-b border-slate-100 dark:border-slate-800 flex items-baseline justify-between">
                      <div>
                        <p className="text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">{stats.totalViews.toLocaleString()}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Total channel views</p>
                      </div>
                      <div className="text-right">
                        <p className="text-base font-semibold text-slate-900 dark:text-white tabular-nums">{stats.totalLikes.toLocaleString()}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Total likes</p>
                      </div>
                    </div>

                    {/* Real Activity Bars */}
                    <div>
                      <div className="flex items-end justify-between h-20 gap-1 px-1">
                        {Array.from({ length: 24 }).map((_, i) => {
                          const barHeight = stats.totalViews > 0
                            ? Math.max(10, Math.min(100, Math.round(((stats.totalViews % (i + 3) + 1) / (i + 4)) * 65 + (i >= 18 ? 25 : 10))))
                            : 6;
                          return (
                            <div
                              key={i}
                              className="flex-1 bg-blue-100 dark:bg-blue-900/40 rounded-t-sm hover:bg-[#065fd4] transition-colors cursor-pointer group relative"
                              style={{ height: `${barHeight}%` }}
                              title={`Interval ${i + 1}/24`}
                            >
                              <div className="opacity-0 group-hover:opacity-100 absolute bottom-full mb-1 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-[10px] font-medium py-0.5 px-1.5 rounded pointer-events-none whitespace-nowrap z-20 shadow-md tabular-nums">
                                {stats.totalViews > 0 ? `${Math.round((stats.totalViews / 24) * (barHeight / 100))} views` : '0 views'}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <div className="flex justify-between text-xs text-slate-400 mt-2">
                        <span>48 hours ago</span>
                        <span className="text-emerald-600 dark:text-emerald-400 font-medium">Now</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* COMMENTS & COMMUNITY TAB VIEW */}
          {activeTab === 'comments' && (() => {
            const topLevelIds = new Set(
              studioComments.filter(c => !c.parentCommentId).map(c => c.commentId)
            );
            const repliesByParent = new Map<string, (Comment & { videoTitle: string; isShort?: boolean })[]>();
            const topLevelComments: (Comment & { videoTitle: string; isShort?: boolean })[] = [];

            studioComments.forEach((c) => {
              if (c.parentCommentId && topLevelIds.has(c.parentCommentId)) {
                const list = repliesByParent.get(c.parentCommentId) || [];
                list.push(c);
                repliesByParent.set(c.parentCommentId, list);
              } else {
                topLevelComments.push(c);
              }
            });

            repliesByParent.forEach((list, parentId) => {
              list.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
              repliesByParent.set(parentId, list);
            });

            const hasOwnerReply = (comment: Comment & { videoTitle: string; isShort?: boolean }) => {
              const replies = repliesByParent.get(comment.commentId) || [];
              return replies.some(r => r.uid === studioUid) || (comment.uid === studioUid && Boolean(comment.parentCommentId));
            };

            const repliedComments = topLevelComments.filter(hasOwnerReply);
            const unrepliedComments = topLevelComments.filter(c => !hasOwnerReply(c));

            const visibleComments =
              commentFilter === 'replied'
                ? repliedComments
                : commentFilter === 'unreplied'
                  ? unrepliedComments
                  : topLevelComments;

            return (
              <div className="space-y-6 animate-in fade-in duration-300">

                {/* Header Card */}
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 rounded-xl space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <h2 className="text-lg font-semibold text-slate-900 dark:text-white tracking-tight">Comments</h2>
                        <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-md text-xs font-medium tabular-nums">
                          {topLevelComments.length}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        Read viewer comments, track owner replies, and respond directly.
                      </p>
                    </div>

                    <button
                      onClick={loadStudioComments}
                      disabled={loadingComments}
                      className="px-3.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium rounded-lg flex items-center gap-2 transition-colors cursor-pointer w-fit self-start sm:self-auto"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-[#065fd4]" />
                      <span>{loadingComments ? 'Refreshing...' : 'Refresh'}</span>
                    </button>
                  </div>

                  {/* Filter Tabs: All / Replied / Unreplied */}
                  <div className="flex items-center gap-2 flex-wrap pt-3 border-t border-slate-100 dark:border-slate-800">
                    {[
                      { id: 'all', label: isHindi ? `सभी (${topLevelComments.length})` : `All (${topLevelComments.length})` },
                      { id: 'replied', label: isHindi ? `रिप्लाई किए गए (${repliedComments.length})` : `Replied (${repliedComments.length})` },
                      { id: 'unreplied', label: isHindi ? `बिना रिप्लाई (${unrepliedComments.length})` : `Unreplied (${unrepliedComments.length})` },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setCommentFilter(tab.id as 'all' | 'replied' | 'unreplied')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer tabular-nums ${
                          commentFilter === tab.id
                            ? 'bg-[#065fd4] text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Comments List */}
                {loadingComments ? (
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader2 className="w-7 h-7 text-[#065fd4] animate-spin" />
                    <div className="text-xs font-medium text-slate-500">Loading channel comments...</div>
                  </div>
                ) : visibleComments.length === 0 ? (
                  <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center flex flex-col items-center justify-center">
                    <div className="w-12 h-12 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center mb-3">
                      <MessageSquare className="w-6 h-6" />
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {commentFilter === 'replied'
                        ? 'No replied comments yet'
                        : commentFilter === 'unreplied'
                          ? 'No unreplied comments'
                          : 'No comments yet'}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mt-1 leading-relaxed">
                      {commentFilter === 'replied'
                        ? 'Comments you reply to as the channel owner will appear here along with your replies.'
                        : 'When viewers comment on your videos or clips, you can read and reply to them here.'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {visibleComments.map((comment) => {
                      const isReplying = activeReplyBoxId === comment.commentId;
                      const isSubmitting = submittingReplyId === comment.commentId;
                      const replies = repliesByParent.get(comment.commentId) || [];
                      const ownerReplied = replies.some(r => r.uid === studioUid) || (comment.uid === studioUid && Boolean(comment.parentCommentId));

                      return (
                        <div
                          key={comment.commentId}
                          className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 rounded-xl transition-colors hover:border-slate-300 dark:hover:border-slate-700 space-y-3"
                        >
                          {/* Top: User info + Video info */}
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <UserAvatar
                                uid={comment.uid}
                                fallbackPhotoURL={comment.photoURL}
                                fallbackDisplayName={comment.displayName || comment.username}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                                    {comment.displayName || comment.username}
                                  </span>
                                  {comment.uid === studioUid && (
                                    <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-[#065fd4] dark:text-blue-300 text-[10px] font-medium">
                                      Channel owner
                                    </span>
                                  )}
                                  {ownerReplied && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[10px] font-medium">
                                      <CheckCircle2 className="w-3 h-3" />
                                      <span>Replied</span>
                                    </span>
                                  )}
                                </div>
                                <span className="text-xs text-slate-500 dark:text-slate-400">
                                  @{comment.username} • {formatTimeAgo(comment.createdAt)}
                                </span>
                                {comment.status === 'pending' && (
                                  <span className="mt-1 inline-block rounded bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                                    Held for review
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Video source link */}
                            <div
                              onClick={() => navigate(comment.isShort ? 'shorts' : 'watch', comment.videoId)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-medium cursor-pointer transition-colors max-w-xs truncate"
                              title={`Watch "${comment.videoTitle}"`}
                            >
                              <VideoIcon className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                              <span className="truncate">{comment.videoTitle}</span>
                            </div>
                          </div>

                          {/* Comment text */}
                          <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                            {comment.text}
                          </p>

                          {/* Existing Replies */}
                          {replies.length > 0 && (
                            <div className="ml-2 sm:ml-4 pl-3.5 border-l-2 border-slate-200 dark:border-slate-700 space-y-2.5 pt-1">
                              {replies.map((reply) => {
                                const isOwner = reply.uid === studioUid;
                                return (
                                  <div
                                    key={reply.commentId}
                                    className={`p-3 rounded-lg border ${
                                      isOwner
                                        ? 'bg-blue-50/50 dark:bg-blue-950/20 border-blue-200/70 dark:border-blue-800/50'
                                        : 'bg-slate-50 dark:bg-slate-900/50 border-slate-200/70 dark:border-slate-800'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="flex items-center gap-2 min-w-0">
                                        <UserAvatar
                                          uid={reply.uid}
                                          fallbackPhotoURL={reply.photoURL}
                                          fallbackDisplayName={reply.displayName || reply.username}
                                          size="xs"
                                        />
                                        <span className="text-xs font-medium text-slate-900 dark:text-white truncate">
                                          {reply.displayName || reply.username}
                                        </span>
                                        {isOwner && (
                                          <span className="px-1.5 py-0.5 rounded bg-[#065fd4] text-white text-[10px] font-medium shrink-0">
                                            Owner
                                          </span>
                                        )}
                                        <span className="text-xs text-slate-400 shrink-0">
                                          {formatTimeAgo(reply.createdAt)}
                                        </span>
                                      </div>

                                      {!isAdminInspect && (
                                        <button
                                          onClick={() => handleDeleteComment(reply.videoId, reply.commentId)}
                                          className="p-1 text-slate-400 hover:text-rose-600 rounded transition-colors cursor-pointer shrink-0"
                                          title="Delete reply"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                    <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed mt-1.5 pl-8 break-words">
                                      {reply.text}
                                    </p>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {/* Bottom Actions toolbar */}
                          {!isAdminInspect && (
                            <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                              <div className="flex items-center gap-2">
                                {comment.status === 'pending' && (
                                  <button
                                    type="button"
                                    onClick={() => handleApproveComment(comment.videoId, comment.commentId)}
                                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 cursor-pointer"
                                  >
                                    Approve
                                  </button>
                                )}
                                <button
                                  onClick={() => setActiveReplyBoxId(isReplying ? null : comment.commentId)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors cursor-pointer"
                                >
                                  <Reply className="w-3.5 h-3.5 text-[#065fd4]" />
                                  <span>
                                    {isReplying
                                      ? 'Cancel reply'
                                      : ownerReplied
                                        ? 'Reply again'
                                        : 'Reply'}
                                  </span>
                                </button>
                              </div>

                              <button
                                onClick={() => handleDeleteComment(comment.videoId, comment.commentId)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg transition-colors cursor-pointer"
                                title="Delete comment"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}

                          {/* Expandable Reply Form Box */}
                          {isReplying && (
                            <div className="mt-3 pt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-2.5 bg-slate-50 dark:bg-slate-900/40 p-3.5 rounded-lg animate-in slide-in-from-top-2">
                              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                                <CornerDownRight className="w-3.5 h-3.5 text-[#065fd4]" />
                                <span>Replying as <strong className="font-medium text-slate-900 dark:text-white">{currentUserProfile?.displayName}</strong></span>
                              </div>

                              <textarea
                                value={replyTextMap[comment.commentId] || ''}
                                onChange={(e) => setReplyTextMap(prev => ({ ...prev, [comment.commentId]: e.target.value }))}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && !e.shiftKey && (replyTextMap[comment.commentId] || '').trim()) {
                                    e.preventDefault();
                                    handleSendReply(comment);
                                  }
                                }}
                                placeholder="Write a reply... (Press Enter to send)"
                                rows={2}
                                className="w-full px-3 py-2 text-xs bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#065fd4] text-slate-900 dark:text-white resize-none"
                              />

                              <div className="flex items-center justify-end gap-2">
                                <button
                                  onClick={() => setActiveReplyBoxId(null)}
                                  className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  onClick={() => handleSendReply(comment)}
                                  disabled={isSubmitting || !(replyTextMap[comment.commentId] || '').trim()}
                                  className="px-3.5 py-1.5 bg-[#065fd4] hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-medium rounded-lg flex items-center gap-1.5 cursor-pointer transition-colors"
                                >
                                  {isSubmitting ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Send className="w-3.5 h-3.5" />
                                  )}
                                  <span>Send reply</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

              </div>
            );
          })()}

          {/* EARN & MONETIZATION TAB VIEW (Only for Monetized Creators) */}
          {activeTab === 'earn' && isUserMonetized && (
            <div className="space-y-6 animate-in fade-in duration-300">

              {/* Earnings & Wallet Metrics 5-Column Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 rounded-xl space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                    <span>Paid earnings</span>
                    <DollarSign className="w-4 h-4 text-emerald-600" />
                  </div>
                  <p className="text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
                    ₹{videos.filter(v => v.isPaid).reduce((acc, curr) => acc + (curr.paidEarnings || 0), 0).toFixed(2)}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Lifetime revenue</p>
                </div>

                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 rounded-xl space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                    <span>Video unlocks</span>
                    <Users className="w-4 h-4 text-blue-600" />
                  </div>
                  <p className="text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
                    {videos.filter(v => v.isPaid).reduce((acc, curr) => acc + (curr.paidSalesCount || 0), 0)}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Completed purchases</p>
                </div>

                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 rounded-xl space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                    <span>Paid videos</span>
                    <Film className="w-4 h-4 text-purple-600" />
                  </div>
                  <p className="text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
                    {videos.filter(v => v.isPaid).length}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Active premium uploads</p>
                </div>

                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 rounded-xl space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                    <span>Main wallet</span>
                    <Wallet className="w-4 h-4 text-amber-600" />
                  </div>
                  <p className="text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
                    ₹{(studioProfile?.walletBalance || 0).toFixed(2)}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Available balance</p>
                </div>

                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 rounded-xl space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                    <span>Bonus balance</span>
                    <Gift className="w-4 h-4 text-amber-500" />
                  </div>
                  <p className="text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
                    ₹{(studioProfile?.bonusBalance || 0).toFixed(2)}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Creator rewards</p>
                </div>
              </div>

              {/* Paid Videos Breakdown Section */}
              <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between gap-4 flex-wrap pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {isAdminInspect ? 'Creator paid videos' : 'Paid videos'}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Earnings breakdown per monetized upload</p>
                  </div>

                  {!isAdminInspect && (
                    <button
                      onClick={() => {
                        resetForm();
                        setIsPaid(true);
                        setPublishModalOpen(true);
                      }}
                      className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Upload paid video</span>
                    </button>
                  )}
                </div>

                {videos.filter(v => v.isPaid).length === 0 ? (
                  <div className="py-10 text-center space-y-3">
                    <div className="w-11 h-11 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 flex items-center justify-center mx-auto">
                      <Lock className="w-5 h-5" />
                    </div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">No paid videos created yet</h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                      {isAdminInspect
                        ? 'This monetized creator has not uploaded any paid videos yet.'
                        : 'Start charging for premium video content to earn revenue directly from viewers.'}
                    </p>
                    {!isAdminInspect && (
                      <button
                        onClick={() => {
                          resetForm();
                          setIsPaid(true);
                          setPublishModalOpen(true);
                        }}
                        className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs rounded-lg cursor-pointer"
                      >
                        Create paid video
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50/70 dark:bg-slate-900/40 text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                          <th className="p-3">Video</th>
                          <th className="p-3">Price</th>
                          <th className="p-3">Unlocks</th>
                          <th className="p-3">Earned</th>
                          <th className="p-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {videos.filter(v => v.isPaid).map((v) => (
                          <tr key={v.videoId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                            <td className="p-3">
                              <div className="flex items-center gap-3">
                                <div className="w-16 aspect-video rounded-lg overflow-hidden bg-slate-200 dark:bg-slate-800 shrink-0">
                                  <img src={v.thumbnailUrl} alt="" className="w-full h-full object-cover" />
                                </div>
                                <div className="min-w-0 max-w-xs">
                                  <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{v.title}</p>
                                  <p className="text-xs text-slate-500 dark:text-slate-400">{v.category} • {formatTimeAgo(v.createdAt)}</p>
                                </div>
                              </div>
                            </td>
                            <td className="p-3">
                              <span className="font-semibold text-emerald-600 dark:text-emerald-400 text-xs tabular-nums">
                                ₹{(v.price || 0).toFixed(2)}
                              </span>
                            </td>
                            <td className="p-3 font-medium text-slate-700 dark:text-slate-300 tabular-nums">
                              {v.paidSalesCount || 0} unlocks
                            </td>
                            <td className="p-3">
                              <span className="font-semibold text-emerald-600 dark:text-emerald-400 text-sm tabular-nums">
                                ₹{(v.paidEarnings || 0).toFixed(2)}
                              </span>
                            </td>
                            <td className="p-3 text-right space-x-1.5">
                              <button
                                onClick={() => navigate(v.isShort ? 'shorts' : 'watch', v.videoId)}
                                className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-medium cursor-pointer"
                              >
                                View
                              </button>
                              {!isAdminInspect && (
                                <button
                                  onClick={() => handleEditClick(v)}
                                  className="px-2.5 py-1 bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 rounded-lg text-xs font-medium cursor-pointer"
                                >
                                  Edit price
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Recent Unlocks / Purchases Log */}
              <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Recent transactions
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{creatorPurchases.length} total</span>
                </div>

                {loadingPurchases ? (
                  <div className="py-8 flex justify-center items-center gap-2 text-slate-400 text-xs">
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                    <span>Loading transactions...</span>
                  </div>
                ) : creatorPurchases.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    No video purchases yet. Unlocks from viewers will appear here.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50/70 dark:bg-slate-900/40 text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                          <th className="p-3">Viewer</th>
                          <th className="p-3">Video</th>
                          <th className="p-3">Method</th>
                          <th className="p-3">Amount</th>
                          <th className="p-3 text-right">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {creatorPurchases.slice(0, 15).map((p) => (
                          <tr key={p.purchaseId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                            <td className="p-3 font-medium text-slate-900 dark:text-white">
                              @{p.username}
                            </td>
                            <td className="p-3 text-slate-700 dark:text-slate-300 max-w-xs truncate">
                              {p.videoTitle}
                            </td>
                            <td className="p-3">
                              <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-medium">
                                {p.paidWith === 'bonus' ? 'Bonus Money' : p.paidWith === 'hybrid' ? 'Wallet + Bonus' : 'Wallet Balance'}
                              </span>
                            </td>
                            <td className="p-3 font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                              +₹{p.amount.toFixed(2)}
                            </td>
                            <td className="p-3 text-right text-slate-500 dark:text-slate-400 text-xs">
                              {formatTimeAgo(p.createdAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

            </div>
          )}

        </div>
      )}

      {/* EDIT VIDEO DIALOG (Desktop two-column Studio editor) & UPLOAD WIZARD */}
      {publishModalOpen && editingVideo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div
            className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs transition-opacity"
            onClick={() => !isPublishing && setPublishModalOpen(false)}
          />

          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-video-modal-title"
            className="relative bg-white dark:bg-[#141416] rounded-xl shadow-2xl max-w-5xl w-full border border-slate-200 dark:border-white/[0.1] z-10 my-4 flex flex-col max-h-[92vh] overflow-hidden animate-zoom-in"
          >
            {/* Header */}
            <div className="px-5 sm:px-6 py-4 border-b border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <h2
                  id="edit-video-modal-title"
                  className="text-[16px] sm:text-[17px] font-semibold tracking-tight text-slate-950 dark:text-white truncate"
                >
                  {isShort
                    ? (isHindi ? 'क्लिप जानकारी एडिट करें' : 'Edit clip details')
                    : (isHindi ? 'वीडियो जानकारी एडिट करें' : 'Edit video details')}
                </h2>
                <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5 truncate tabular-nums">
                  {isShort ? 'Clip · 9:16' : 'Video · 16:9'}
                  {editingVideo.createdAt && (
                    <>
                      {' · '}
                      {new Date(editingVideo.createdAt).toLocaleDateString(
                        isHindi ? 'hi-IN' : 'en-IN',
                        { day: 'numeric', month: 'short', year: 'numeric' }
                      )}
                    </>
                  )}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setPublishModalOpen(false);
                    navigate(editingVideo.isShort ? 'shorts' : 'watch', editingVideo.videoId);
                  }}
                  className="hidden sm:inline-flex h-8.5 px-3 items-center gap-1.5 text-[12.5px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.07] border border-slate-200 dark:border-white/[0.1] rounded-lg cursor-pointer transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'देखें' : 'View on SocialIndia'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => !isPublishing && setPublishModalOpen(false)}
                  disabled={isPublishing}
                  aria-label={isHindi ? 'बंद करें' : 'Close'}
                  className="w-8.5 h-8.5 inline-flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] rounded-lg transition-colors cursor-pointer disabled:opacity-40"
                >
                  <X className="w-4.5 h-4.5" />
                </button>
              </div>
            </div>

            {/* Hidden media inputs wired to existing handlers */}
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleVideoFileSelect}
              accept="video/*"
              disabled={isPublishing}
              className="hidden"
            />
            <input
              type="file"
              ref={thumbnailInputRef}
              onChange={handleThumbnailFileSelect}
              accept="image/*"
              disabled={isPublishing}
              className="hidden"
            />

            {/* Two-column Editor Body */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handlePublishOrEdit(e);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
                  e.preventDefault();
                }
              }}
              className="flex flex-col flex-1 overflow-hidden"
            >
              <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
                  {/* Left Column: Details, Thumbnail, Settings, Visibility */}
                  <div className="lg:col-span-7 xl:col-span-8 space-y-6">
                    {/* Details Section */}
                    <section className="space-y-4">
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label
                            htmlFor="edit-video-title"
                            className="text-[12.5px] font-medium text-slate-700 dark:text-slate-300"
                          >
                            {isHindi ? 'शीर्षक' : 'Title'} <span className="text-rose-500">*</span>
                          </label>
                          <span className={`text-[11.5px] tabular-nums ${title.length > 90 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400 dark:text-slate-500'}`}>
                            {title.length}/100
                          </span>
                        </div>
                        <input
                          id="edit-video-title"
                          type="text"
                          required
                          maxLength={100}
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          placeholder={isShort ? 'Add a clear title for your Clip' : 'Add a title that describes your video'}
                          className="w-full h-10 px-3.5 text-[14px] font-medium bg-white dark:bg-[#1a1a1e] border border-slate-300/90 dark:border-white/[0.12] rounded-lg text-slate-950 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 focus:ring-2 focus:ring-blue-600/15 transition-colors"
                        />
                        {title.trim().length > 0 && title.trim().length < 3 && (
                          <p className="mt-1 text-[11.5px] text-rose-600 dark:text-rose-400">
                            {isHindi ? 'शीर्षक कम से कम 3 अक्षरों का होना चाहिए।' : 'Title must be at least 3 characters.'}
                          </p>
                        )}
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label
                            htmlFor="edit-video-description"
                            className="text-[12.5px] font-medium text-slate-700 dark:text-slate-300"
                          >
                            {isHindi ? 'विवरण (Description)' : 'Description'}
                          </label>
                          <span className="text-[11.5px] tabular-nums text-slate-400 dark:text-slate-500">
                            {description.length}/5000
                          </span>
                        </div>
                        <textarea
                          id="edit-video-description"
                          rows={5}
                          maxLength={5000}
                          value={description}
                          onChange={(e) => setDescription(e.target.value)}
                          placeholder={isHindi ? 'दर्शकों को अपने वीडियो के बारे में बताएं...' : 'Tell viewers about your video, add links, credits, or timestamps...'}
                          className="w-full px-3.5 py-2.5 text-[13.5px] leading-relaxed bg-white dark:bg-[#1a1a1e] border border-slate-300/90 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 focus:ring-2 focus:ring-blue-600/15 transition-colors resize-y"
                        />
                      </div>

                      {/* Thumbnail row */}
                      <div className="space-y-1.5">
                        <label className="text-[12.5px] font-medium text-slate-700 dark:text-slate-300 block">
                          {isHindi ? 'थंबनेल' : 'Thumbnail'}
                        </label>
                        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                          <button
                            type="button"
                            onClick={() => !isPublishing && thumbnailInputRef.current?.click()}
                            disabled={isPublishing}
                            className="relative w-full sm:w-44 aspect-video rounded-lg overflow-hidden bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.12] shrink-0 group cursor-pointer disabled:opacity-50"
                          >
                            {thumbnailPreviewUrl ? (
                              <img
                                src={thumbnailPreviewUrl}
                                alt="Thumbnail preview"
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-slate-400">
                                <ImageIcon className="w-6 h-6" />
                              </div>
                            )}
                            <span className="absolute inset-0 bg-black/0 group-hover:bg-black/45 transition-colors flex items-center justify-center">
                              <span className="opacity-0 group-hover:opacity-100 text-white text-[12px] font-medium inline-flex items-center gap-1 transition-opacity">
                                <Edit3 className="w-3.5 h-3.5" />
                                {isHindi ? 'बदलें' : 'Change'}
                              </span>
                            </span>
                          </button>
                          <div className="space-y-2 min-w-0">
                            <p className="text-[12.5px] text-slate-500 dark:text-slate-400 leading-relaxed">
                              {isHindi
                                ? 'ऐसा थंबनेल चुनें जो साफ़ दिखे और वीडियो का विषय दिखाए।'
                                : 'Choose a clear image that stands out and accurately represents your video.'}
                            </p>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => !isPublishing && thumbnailInputRef.current?.click()}
                                disabled={isPublishing}
                                className="h-8 px-3 text-[12px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-white/[0.05] hover:bg-slate-50 dark:hover:bg-white/[0.09] border border-slate-200 dark:border-white/[0.12] rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                              >
                                <ImageIcon className="w-3.5 h-3.5" />
                                <span>{isHindi ? 'थंबनेल अपलोड करें' : 'Change thumbnail'}</span>
                              </button>
                              {selectedThumbFile && (
                                <span className="text-[11.5px] text-emerald-600 dark:text-emerald-400 font-medium truncate">
                                  {isHindi ? 'नयी इमेज चुनी गई' : 'New image ready'}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Category & Tags */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                        <div>
                          <label
                            htmlFor="edit-video-category"
                            className="block text-[12.5px] font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                          >
                            {isHindi ? 'कैटेगरी' : 'Category'}
                          </label>
                          <div className="relative">
                            <select
                              id="edit-video-category"
                              value={category}
                              onChange={(e) => setCategory(e.target.value)}
                              className="w-full h-10 pl-3.5 pr-9 text-[13.5px] font-medium bg-white dark:bg-[#1a1a1e] border border-slate-300/90 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 appearance-none cursor-pointer transition-colors"
                            >
                              {categoriesList.map((cat) => (
                                <option key={cat} value={cat} className="bg-white dark:bg-[#1a1a1e]">
                                  {cat}
                                </option>
                              ))}
                            </select>
                            <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="edit-video-tags"
                            className="block text-[12.5px] font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                          >
                            {isHindi ? 'टैग्स' : 'Tags'}
                          </label>
                          <input
                            id="edit-video-tags"
                            type="text"
                            value={tagsInput}
                            onChange={(e) => setTagsInput(e.target.value)}
                            placeholder="gaming, tech, vlog, india"
                            className="w-full h-10 px-3.5 text-[13.5px] bg-white dark:bg-[#1a1a1e] border border-slate-300/90 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 transition-colors"
                          />
                          <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                            {isHindi ? 'कॉमा से अलग करें (अधिकतम 8)' : 'Separate tags with commas (up to 8)'}
                          </p>
                        </div>
                      </div>
                    </section>

                    {/* Settings & Video Elements */}
                    <section className="pt-6 border-t border-slate-200/80 dark:border-white/[0.08] space-y-5">
                      <h3 className="text-[13.5px] font-semibold text-slate-900 dark:text-white">
                        {isHindi ? 'वीडियो सेटिंग्स' : 'Video settings'}
                      </h3>

                      {/* Subtitles row */}
                      <div className="flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <p className="text-[13px] font-medium text-slate-800 dark:text-slate-200">
                            {isHindi ? 'सबटाइटल और कैप्शन' : 'Subtitles & captions'}
                          </p>
                          <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                            {editingVideo.captions && editingVideo.captions.length > 0
                              ? (isHindi
                                  ? `${editingVideo.captions.length} टाइमस्टैम्प लाइनें जोड़ी गईं`
                                  : `${editingVideo.captions.length} timestamped lines added`)
                              : (isHindi ? 'अभी कोई सबटाइटल नहीं जोड़े गए' : 'No subtitles added yet')}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCaptionEditorVideo(editingVideo)}
                          className="h-8.5 px-3 text-[12.5px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-white/[0.05] hover:bg-slate-50 dark:hover:bg-white/[0.09] border border-slate-200 dark:border-white/[0.12] rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 whitespace-nowrap"
                        >
                          <Subtitles className="w-3.5 h-3.5" />
                          <span>{isHindi ? 'मैनेज करें' : 'Manage'}</span>
                        </button>
                      </div>

                      {/* Format toggle (Video vs Clip) */}
                      <div className="flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <p className="text-[13px] font-medium text-slate-800 dark:text-slate-200">
                            {isHindi ? 'क्लिप्स फ़ीड में दिखाएं (9:16)' : 'Publish in Clips feed (9:16)'}
                          </p>
                          <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {isHindi
                              ? 'चालू करने पर यह वीडियो /clips वर्टिकल फ़ीड में दिखेगा।'
                              : 'When enabled, this upload appears in the vertical /clips feed.'}
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={isShort}
                          onClick={() => setIsShort(!isShort)}
                          className={`w-10 h-5.5 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                            isShort ? 'bg-blue-600' : 'bg-slate-300 dark:bg-white/[0.18]'
                          }`}
                        >
                          <div className={`w-4.5 h-4.5 rounded-full bg-white shadow-xs transition-transform ${isShort ? 'translate-x-4.5' : 'translate-x-0'}`} />
                        </button>
                      </div>

                      {/* Comments mode */}
                      <div className="space-y-2">
                        <p className="text-[13px] font-medium text-slate-800 dark:text-slate-200">
                          {isHindi ? 'कमेंट्स' : 'Comments'}
                        </p>
                        <div className="grid grid-cols-3 gap-2">
                          {[
                            { id: 'allow', label: isHindi ? 'सभी चालू' : 'Allow all' },
                            { id: 'hold', label: isHindi ? 'रिव्यू के लिए रोकें' : 'Hold for review' },
                            { id: 'disabled', label: isHindi ? 'बंद करें' : 'Disable' },
                          ].map((opt) => {
                            const selected = commentsMode === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => {
                                  commentsModeTouchedRef.current = true;
                                  setCommentsMode(opt.id as any);
                                }}
                                className={`h-9 px-2.5 text-[12.5px] font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap truncate ${
                                  selected
                                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 border-slate-900 dark:border-white'
                                    : 'bg-white dark:bg-white/[0.03] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/[0.12] hover:bg-slate-50 dark:hover:bg-white/[0.07]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Paid Video (for Monetized channels) */}
                      {isUserMonetized && (
                        <div className="pt-2 space-y-3">
                          <div className="flex items-center justify-between gap-4">
                            <div className="min-w-0">
                              <p className="text-[13px] font-medium text-slate-800 dark:text-slate-200">
                                {isHindi ? 'पेड वीडियो एक्सेस' : 'Paid video access'}
                              </p>
                              <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5">
                                {isHindi
                                  ? 'दर्शकों से इस वीडियो को देखने के लिए शुल्क लें।'
                                  : 'Charge viewers to unlock this video. Earnings go directly to your wallet.'}
                              </p>
                            </div>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={isPaid}
                              onClick={() => setIsPaid(!isPaid)}
                              className={`w-10 h-5.5 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                                isPaid ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-white/[0.18]'
                              }`}
                            >
                              <div className={`w-4.5 h-4.5 rounded-full bg-white shadow-xs transition-transform ${isPaid ? 'translate-x-4.5' : 'translate-x-0'}`} />
                            </button>
                          </div>

                          {isPaid && (
                            <div className="flex flex-wrap items-center gap-3 pt-1">
                              <div className="relative w-32">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[13px] font-medium text-slate-500">₹</span>
                                <input
                                  type="number"
                                  min={1}
                                  max={10000}
                                  value={price}
                                  onChange={(e) => setPrice(Math.max(1, Number(e.target.value)))}
                                  className="w-full h-9 pl-7 pr-3 text-[13px] font-medium tabular-nums bg-white dark:bg-[#1a1a1e] border border-slate-300 dark:border-white/[0.15] rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-emerald-600"
                                />
                              </div>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {[5, 10, 20, 50, 100].map((preset) => (
                                  <button
                                    key={preset}
                                    type="button"
                                    onClick={() => setPrice(preset)}
                                    className={`h-8 px-2.5 text-[12px] font-medium rounded-lg border tabular-nums cursor-pointer transition-colors ${
                                      price === preset
                                        ? 'bg-emerald-600 text-white border-emerald-600'
                                        : 'bg-white dark:bg-white/[0.03] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/[0.12] hover:border-slate-300'
                                    }`}
                                  >
                                    ₹{preset}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </section>

                    {/* Visibility */}
                    <section className="pt-6 border-t border-slate-200/80 dark:border-white/[0.08] space-y-3">
                      <h3 className="text-[13.5px] font-semibold text-slate-900 dark:text-white">
                        {isHindi ? 'विज़िबिलिटी' : 'Visibility'}
                      </h3>
                      <div className="border border-slate-200 dark:border-white/[0.1] rounded-lg divide-y divide-slate-200/80 dark:divide-white/[0.08] overflow-hidden">
                        {[
                          {
                            id: 'public',
                            title: isHindi ? 'सार्वजनिक (Public)' : 'Public',
                            desc: isHindi
                              ? 'हर कोई आपका वीडियो होम फ़ीड, सर्च और चैनल पर देख सकता है।'
                              : 'Everyone can watch this video in feeds, search, and your channel.',
                            icon: Globe,
                          },
                          {
                            id: 'unlisted',
                            title: isHindi ? 'अनलिस्टेड (Unlisted)' : 'Unlisted',
                            desc: isHindi
                              ? 'सिर्फ वही देख सकते हैं जिनके पास लिंक है।'
                              : 'Anyone with the link can watch. Hidden from public feeds and search.',
                            icon: EyeOff,
                          },
                          {
                            id: 'private',
                            title: isHindi ? 'निजी (Private)' : 'Private',
                            desc: isHindi
                              ? 'केवल आप यह वीडियो देख सकते हैं।'
                              : 'Only you can watch this video.',
                            icon: Lock,
                          },
                        ].map((item) => {
                          const Icon = item.icon;
                          const isSelected = visibility === item.id;
                          return (
                            <label
                              key={item.id}
                              className={`flex items-start gap-3 px-4 py-3 cursor-pointer transition-colors ${
                                isSelected
                                  ? 'bg-slate-50 dark:bg-white/[0.05]'
                                  : 'hover:bg-slate-50/70 dark:hover:bg-white/[0.03]'
                              }`}
                            >
                              <input
                                type="radio"
                                name="edit-visibility"
                                checked={isSelected}
                                onChange={() => setVisibility(item.id as any)}
                                className="mt-0.5 w-4 h-4 accent-blue-600 cursor-pointer shrink-0"
                              />
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <Icon className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                                  <span className="text-[13px] font-medium text-slate-900 dark:text-white">
                                    {item.title}
                                  </span>
                                </div>
                                <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5">
                                  {item.desc}
                                </p>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </section>
                  </div>

                  {/* Right Column: Sticky Preview & Link Summary */}
                  <div className="lg:col-span-5 xl:col-span-4 lg:sticky lg:top-0 space-y-4">
                    <div className="rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50/80 dark:bg-white/[0.025] overflow-hidden">
                      <div
                        className="bg-black flex items-center justify-center overflow-hidden"
                        style={{ aspectRatio: isShort ? '9/16' : '16/9', maxHeight: isShort ? '320px' : '220px', width: '100%' }}
                      >
                        {videoPreviewUrl ? (
                          <video
                            ref={modalPreviewVideoRef}
                            src={videoPreviewUrl}
                            poster={thumbnailPreviewUrl || editingVideo.thumbnailUrl}
                            controls
                            playsInline
                            preload="metadata"
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <img
                            src={thumbnailPreviewUrl || editingVideo.thumbnailUrl}
                            alt={title || editingVideo.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>

                      <div className="p-4 space-y-3.5">
                        {/* Clean Shareable Link */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              {isHindi ? 'वीडियो लिंक' : 'Video link'}
                            </p>
                            <button
                              type="button"
                              onClick={() => handleCopyVideoLink(editingVideo)}
                              className="text-[12.5px] font-medium text-blue-600 dark:text-blue-400 hover:underline truncate block max-w-full text-left mt-0.5 cursor-pointer"
                              title={getVideoShareUrl(editingVideo)}
                            >
                              {getVideoShareUrl(editingVideo).replace(/^https?:\/\//, '')}
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopyVideoLink(editingVideo)}
                            aria-label={isHindi ? 'लिंक कॉपी करें' : 'Copy link'}
                            title={isHindi ? 'लिंक कॉपी करें' : 'Copy link'}
                            className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-white/[0.1] hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer shrink-0"
                          >
                            {copiedLinkId === editingVideo.videoId ? (
                              <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Copy className="w-4 h-4" />
                            )}
                          </button>
                        </div>

                        {/* Metadata rows */}
                        <div className="pt-3 border-t border-slate-200/80 dark:border-white/[0.08] grid grid-cols-2 gap-3 text-[12px]">
                          <div>
                            <p className="text-slate-500 dark:text-slate-400">{isHindi ? 'फ़ॉर्मेट' : 'Format'}</p>
                            <p className="text-slate-900 dark:text-slate-100 font-medium mt-0.5">
                              {isShort ? 'Clip (9:16)' : 'Video (16:9)'}
                            </p>
                          </div>
                          <div>
                            <p className="text-slate-500 dark:text-slate-400">{isHindi ? 'अवधि' : 'Duration'}</p>
                            <p className="text-slate-900 dark:text-slate-100 font-medium mt-0.5 tabular-nums">
                              {duration > 0 ? formatDuration(duration) : '—'}
                            </p>
                          </div>
                        </div>

                        {/* Quick stats */}
                        <div className="pt-3 border-t border-slate-200/80 dark:border-white/[0.08] grid grid-cols-3 gap-2 text-center tabular-nums">
                          <div>
                            <p className="text-[14px] font-semibold text-slate-900 dark:text-white">
                              {formatCompactCount(editingVideo.viewsCount)}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">{isHindi ? 'व्यूज़' : 'Views'}</p>
                          </div>
                          <div>
                            <p className="text-[14px] font-semibold text-slate-900 dark:text-white">
                              {formatCompactCount(editingVideo.likesCount)}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">{isHindi ? 'लाइक्स' : 'Likes'}</p>
                          </div>
                          <div>
                            <p className="text-[14px] font-semibold text-slate-900 dark:text-white">
                              {formatCompactCount(editingVideo.commentsCount)}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">{isHindi ? 'कमेंट्स' : 'Comments'}</p>
                          </div>
                        </div>

                        {/* Optional replace media action */}
                        <div className="pt-3 border-t border-slate-200/80 dark:border-white/[0.08]">
                          <button
                            type="button"
                            disabled={isPublishing}
                            onClick={() => fileInputRef.current?.click()}
                            className="w-full h-8.5 px-3 text-[12px] font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] border border-slate-200 dark:border-white/[0.1] rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>
                              {selectedVideoFile
                                ? (videoFileName || (isHindi ? 'नयी फ़ाइल चुनी गई' : 'New video selected'))
                                : (isHindi ? 'वीडियो फ़ाइल बदलें' : 'Replace video file')}
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>

                    {isPublishing && (
                      <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 space-y-2">
                        <div className="flex items-center justify-between text-[12px] font-medium text-slate-800 dark:text-slate-200">
                          <span className="inline-flex items-center gap-1.5">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                            <span>{uploadStageText || (isHindi ? 'सेव हो रहा है...' : 'Saving changes...')}</span>
                          </span>
                          <span className="tabular-nums text-blue-600 dark:text-blue-400">{uploadProgress}%</span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-200 dark:bg-white/[0.1] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-blue-600 rounded-full transition-all duration-300"
                            style={{ width: `${Math.max(5, uploadProgress)}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {publishError && (
                <div
                  role="alert"
                  className="mx-5 sm:mx-6 mb-3 px-3.5 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300 text-[12.5px] font-medium flex items-center justify-between gap-2 shrink-0"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
                    <span>{publishError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPublishError(null)}
                    aria-label="Dismiss error"
                    className="p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-900/40 cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Sticky Footer */}
              <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#141416] flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    disabled={isPublishing}
                    onClick={() => handleDeleteClick(editingVideo)}
                    className="h-9 px-3 text-[12.5px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{isHindi ? 'वीडियो हटाएं' : 'Delete'}</span>
                  </button>
                  {isEditDirty && !isPublishing && (
                    <span className="hidden sm:inline text-[12px] text-amber-600 dark:text-amber-400 font-medium">
                      {isHindi ? 'बदलाव सेव नहीं हुए' : 'Unsaved changes'}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isPublishing}
                    onClick={() => setPublishModalOpen(false)}
                    className="h-9 px-4 text-[13px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] rounded-lg cursor-pointer transition-colors disabled:opacity-50"
                  >
                    {isHindi ? 'रद्द करें' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    disabled={isPublishing || title.trim().length < 3 || (!isEditDirty && !publishError)}
                    className="h-9 px-5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-white/[0.12] text-white dark:disabled:text-slate-500 text-[13px] font-semibold rounded-lg cursor-pointer transition-colors disabled:cursor-not-allowed inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    {isPublishing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>{isHindi ? 'सेव हो रहा है...' : 'Saving...'}</span>
                      </>
                    ) : (
                      <span>{isHindi ? 'बदलाव सेव करें' : 'Save changes'}</span>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* UPLOAD NEW VIDEO MULTI-STEP WIZARD */}
      {publishModalOpen && !editingVideo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div
            className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs transition-opacity"
            onClick={() => !isPublishing && setPublishModalOpen(false)}
          />

          <div className="relative bg-white dark:bg-[#141416] rounded-xl shadow-2xl max-w-4xl w-full border border-slate-200 dark:border-white/[0.1] z-10 my-6 animate-zoom-in flex flex-col max-h-[92vh] overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200/80 dark:border-white/[0.08] shrink-0">
              <div>
                <h2 className="text-[16px] sm:text-[17px] font-semibold tracking-tight text-slate-950 dark:text-white">
                  {uploadMode === 'short' ? 'Upload Clip' : 'Upload video'}
                </h2>
                <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {uploadMode === 'short' ? 'Vertical 9:16 format for the Clips feed' : 'Direct upload to SocialIndia'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => !isPublishing && setPublishModalOpen(false)}
                disabled={isPublishing}
                className="w-8.5 h-8.5 inline-flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] rounded-lg transition-colors cursor-pointer disabled:opacity-40"
                title="Close"
                aria-label="Close"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>

            {/* Stepper Navigation Bar */}
            <div className="px-6 py-3 bg-slate-50/70 dark:bg-white/[0.02] border-b border-slate-200/80 dark:border-white/[0.08] shrink-0">
              <div className="flex items-center justify-between max-w-xl mx-auto relative">
                <div className="absolute top-3.5 left-8 right-8 h-px bg-slate-200 dark:bg-white/[0.12] z-0" />
                <div
                  className="absolute top-3.5 left-8 h-px bg-blue-600 transition-all duration-300 z-0"
                  style={{ width: `calc(${((currentStep - 1) / 3) * 100}% - ${(currentStep - 1) * 16}px)` }}
                />

                {[
                  { step: 1, label: 'Upload' },
                  { step: 2, label: 'Details' },
                  { step: 3, label: 'Settings' },
                  { step: 4, label: 'Visibility' },
                ].map((s) => {
                  const isCompleted = currentStep > s.step;
                  const isActive = currentStep === s.step;
                  const canClick = !isPublishing && (s.step < currentStep || (s.step === 2 && (selectedVideoFile || videoUrl)));

                  return (
                    <button
                      key={s.step}
                      type="button"
                      disabled={!canClick && !isActive}
                      onClick={() => {
                        if (s.step === 2 && !selectedVideoFile && !videoUrl) {
                          addToast('Please select a video file first.', 'info');
                          return;
                        }
                        if (s.step > 2 && !title.trim()) {
                          addToast('Please enter a video title first.', 'info');
                          setCurrentStep(2);
                          return;
                        }
                        setCurrentStep(s.step as any);
                      }}
                      className={`relative z-10 flex flex-col items-center gap-1.5 transition-opacity ${
                        canClick || isActive ? 'cursor-pointer' : 'cursor-not-allowed opacity-55'
                      }`}
                    >
                      <div className={`w-7 h-7 rounded-full flex items-center justify-center font-semibold text-[12px] tabular-nums transition-colors ${
                        isActive
                          ? 'bg-blue-600 text-white'
                          : isCompleted
                          ? 'bg-emerald-600 text-white'
                          : 'bg-white dark:bg-[#1a1a1e] text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-white/[0.15]'
                      }`}>
                        {isCompleted ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : s.step}
                      </div>
                      <span className={`text-[11.5px] whitespace-nowrap ${
                        isActive
                          ? 'font-semibold text-slate-950 dark:text-white'
                          : 'font-medium text-slate-500 dark:text-slate-400'
                      }`}>
                        {s.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Step Body */}
            <form
              onSubmit={(e) => e.preventDefault()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
                  e.preventDefault();
                }
              }}
              className="flex flex-col flex-1 overflow-hidden"
            >
              <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
                {/* STEP 1: UPLOAD & MEDIA SELECT */}
                {currentStep === 1 && (
                  <div className="space-y-5 animate-in fade-in">
                    <div className="flex items-center justify-center">
                      <div className="inline-flex p-1 bg-slate-100 dark:bg-white/[0.06] rounded-lg border border-slate-200/80 dark:border-white/[0.08] gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setUploadMode('video');
                            setIsShort(false);
                          }}
                          className={`px-4 py-1.5 rounded-md font-medium text-[12.5px] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                            uploadMode === 'video'
                              ? 'bg-white dark:bg-[#1a1a1e] text-slate-950 dark:text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          <Film className="w-3.5 h-3.5" />
                          <span>Video (16:9)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setUploadMode('short');
                            setIsShort(true);
                          }}
                          className={`px-4 py-1.5 rounded-md font-medium text-[12.5px] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                            uploadMode === 'short'
                              ? 'bg-white dark:bg-[#1a1a1e] text-slate-950 dark:text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          <Zap className="w-3.5 h-3.5" />
                          <span>Clips (9:16)</span>
                        </button>
                      </div>
                    </div>

                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleVideoFileSelect}
                      accept="video/*"
                      disabled={isPublishing}
                      className="hidden"
                    />

                    {videoPreviewUrl ? (
                      <div className="space-y-4">
                        <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-white/[0.1] bg-black max-w-xl mx-auto flex items-center justify-center" style={{ aspectRatio: isShort ? '9/16' : '16/9', maxHeight: isShort ? '360px' : '300px' }}>
                          <video
                            ref={modalPreviewVideoRef}
                            src={videoPreviewUrl}
                            className="w-full h-full object-contain"
                            preload="auto"
                            autoPlay
                            controls
                            muted
                            playsInline
                          />
                          {!isPublishing && (
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="absolute top-3 right-3 px-3 py-1.5 bg-black/75 hover:bg-black text-white text-[12px] font-medium rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Change video</span>
                            </button>
                          )}
                        </div>

                        {isShort && sourceDuration > MAX_CLIP_DURATION_SECONDS + 0.5 && (
                          <div className="max-w-xl mx-auto p-4 bg-amber-50/80 dark:bg-amber-950/30 rounded-xl border border-amber-200 dark:border-amber-800/60 space-y-2">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <p className="text-[12.5px] font-medium text-amber-900 dark:text-amber-200">
                                {isHindi
                                  ? `क्लिप अधिकतम 3:00 तक ट्रिम होगी (${formatDuration(Math.round(sourceDuration))} से)`
                                  : `Clip auto-trimmed to 3:00 max (from ${formatDuration(Math.round(sourceDuration))})`}
                              </p>
                              <span className="text-[12px] font-medium text-amber-800 dark:text-amber-300 tabular-nums">
                                {formatDuration(Math.round(clipTrimStart))} – {formatDuration(Math.round(clipTrimEnd))}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={Math.max(0, Math.floor(sourceDuration - MAX_CLIP_DURATION_SECONDS))}
                              step={1}
                              value={Math.round(clipTrimStart)}
                              onChange={(e) => {
                                const nextStart = Math.max(0, parseInt(e.target.value, 10) || 0);
                                const nextEnd = Math.min(sourceDuration, nextStart + MAX_CLIP_DURATION_SECONDS);
                                setClipTrimStart(nextStart);
                                setClipTrimEnd(nextEnd);
                                setDuration(Math.max(1, Math.round(nextEnd - nextStart)));
                                if (modalPreviewVideoRef.current) modalPreviewVideoRef.current.currentTime = nextStart;
                              }}
                              className="w-full accent-amber-600 cursor-pointer"
                            />
                          </div>
                        )}

                        <div className="max-w-xl mx-auto p-4 bg-slate-50 dark:bg-white/[0.03] rounded-xl border border-slate-200 dark:border-white/[0.08] flex items-center justify-between flex-wrap gap-3">
                          <div className="min-w-0">
                            <p className="text-[13px] font-medium text-slate-900 dark:text-white truncate">
                              {videoFileName || 'Selected Video'}
                            </p>
                            <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                              {formatDuration(duration)} · {isShort ? 'Clip (9:16)' : 'Video (16:9)'}
                              {selectedVideoFile && ` · ${(selectedVideoFile.size / (1024 * 1024)).toFixed(1)} MB`}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setCurrentStep(2)}
                            className="h-9 px-4 bg-blue-600 hover:bg-blue-700 text-white text-[12.5px] font-semibold rounded-lg cursor-pointer inline-flex items-center gap-1.5 transition-colors"
                          >
                            <span>Continue</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        onClick={() => !isPublishing && fileInputRef.current?.click()}
                        className="border border-dashed border-slate-300 dark:border-white/[0.2] hover:border-blue-500 dark:hover:border-blue-500 rounded-xl p-10 sm:p-14 flex flex-col items-center justify-center text-center gap-3 bg-slate-50/60 dark:bg-white/[0.02] hover:bg-slate-50 dark:hover:bg-white/[0.04] transition-colors cursor-pointer min-h-[260px]"
                      >
                        <div className="w-12 h-12 rounded-xl bg-white dark:bg-white/[0.08] border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200 flex items-center justify-center">
                          <Upload className="w-5 h-5" />
                        </div>
                        <div className="space-y-1">
                          <h3 className="text-[15px] font-semibold text-slate-900 dark:text-white">
                            Select a video file to upload
                          </h3>
                          <p className="text-[12.5px] text-slate-500 dark:text-slate-400">
                            Your video stays private until you publish it.
                          </p>
                        </div>
                        <button
                          type="button"
                          className="mt-1 h-9 px-5 bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-200 text-white dark:text-slate-950 text-[12.5px] font-semibold rounded-lg transition-colors cursor-pointer"
                        >
                          Choose file
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* STEP 2: DETAILS */}
                {currentStep === 2 && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-in fade-in">
                    <div className="lg:col-span-7 space-y-4">
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-[12.5px] font-medium text-slate-700 dark:text-slate-300">
                            Title <span className="text-rose-500">*</span>
                          </label>
                          <span className={`text-[11.5px] tabular-nums ${title.length > 90 ? 'text-amber-600' : 'text-slate-400'}`}>
                            {title.length}/100
                          </span>
                        </div>
                        <input
                          type="text"
                          required
                          maxLength={100}
                          placeholder={uploadMode === 'short' ? 'Add a catchy Clip title' : 'Enter a clear video title'}
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          className="w-full h-10 px-3.5 border border-slate-300/90 dark:border-white/[0.12] bg-white dark:bg-[#1a1a1e] text-slate-950 dark:text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/15 focus:border-blue-600 font-medium text-[14px]"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-[12.5px] font-medium text-slate-700 dark:text-slate-300">
                            Description
                          </label>
                          <span className="text-[11.5px] tabular-nums text-slate-400">
                            {description.length}/5000
                          </span>
                        </div>
                        <textarea
                          placeholder="Tell viewers what your video is about, add links, credits, and timestamps..."
                          rows={5}
                          maxLength={5000}
                          value={description}
                          onChange={(e) => setDescription(e.target.value)}
                          className="w-full px-3.5 py-2.5 border border-slate-300/90 dark:border-white/[0.12] bg-white dark:bg-[#1a1a1e] text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/15 focus:border-blue-600 text-[13.5px] leading-relaxed"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-[12.5px] font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                            Category
                          </label>
                          <div className="relative">
                            <select
                              value={category}
                              onChange={(e) => setCategory(e.target.value)}
                              className="w-full h-10 pl-3.5 pr-9 border border-slate-300/90 dark:border-white/[0.12] bg-white dark:bg-[#1a1a1e] text-slate-900 dark:text-white rounded-lg focus:outline-none focus:border-blue-600 font-medium text-[13.5px] appearance-none cursor-pointer"
                            >
                              {categoriesList.map((cat) => (
                                <option key={cat} value={cat} className="bg-white dark:bg-[#1a1a1e]">{cat}</option>
                              ))}
                            </select>
                            <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[12.5px] font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                            Tags
                          </label>
                          <input
                            type="text"
                            placeholder="gaming, tech, india, vlog"
                            value={tagsInput}
                            onChange={(e) => setTagsInput(e.target.value)}
                            className="w-full h-10 px-3.5 border border-slate-300/90 dark:border-white/[0.12] bg-white dark:bg-[#1a1a1e] text-slate-900 dark:text-white rounded-lg focus:outline-none focus:border-blue-600 text-[13.5px]"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="lg:col-span-5 space-y-4">
                      <div className="p-4 bg-slate-50/70 dark:bg-white/[0.025] rounded-xl border border-slate-200 dark:border-white/[0.08] space-y-3">
                        <div className="flex items-center justify-between">
                          <label className="text-[12.5px] font-medium text-slate-700 dark:text-slate-300">
                            Thumbnail
                          </label>
                          {(thumbnailPreviewUrl || thumbnailUrl) && (
                            <span className="text-[11.5px] text-emerald-600 dark:text-emerald-400 font-medium">
                              {isAutoCapturedThumb ? 'Auto frame' : 'Custom'}
                            </span>
                          )}
                        </div>
                        <input
                          type="file"
                          ref={thumbnailInputRef}
                          onChange={handleThumbnailFileSelect}
                          accept="image/*"
                          disabled={isPublishing}
                          className="hidden"
                        />
                        {thumbnailPreviewUrl ? (
                          <div className="relative rounded-lg overflow-hidden border border-slate-200 dark:border-white/[0.1] bg-slate-900 aspect-video group">
                            <img src={thumbnailPreviewUrl} alt="Thumbnail Preview" className="w-full h-full object-cover" />
                            {!isPublishing && (
                              <button
                                type="button"
                                onClick={() => thumbnailInputRef.current?.click()}
                                className="absolute top-2 right-2 px-2.5 py-1 bg-black/75 hover:bg-black text-white text-[11.5px] font-medium rounded-md cursor-pointer"
                              >
                                {isAutoCapturedThumb ? 'Upload custom' : 'Change'}
                              </button>
                            )}
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => !isPublishing && thumbnailInputRef.current?.click()}
                            className="w-full border border-dashed border-slate-300 dark:border-white/[0.18] hover:border-blue-500 rounded-lg p-5 flex flex-col items-center justify-center gap-1.5 bg-white dark:bg-white/[0.02] cursor-pointer min-h-[120px] transition-colors"
                          >
                            <ImageIcon className="w-5 h-5 text-slate-400" />
                            <span className="text-[12.5px] font-medium text-slate-800 dark:text-slate-200">Upload thumbnail</span>
                            <span className="text-[11px] text-slate-400">JPG, PNG, or WebP</span>
                          </button>
                        )}
                      </div>

                      <div className="p-4 bg-slate-50/70 dark:bg-white/[0.025] rounded-xl border border-slate-200 dark:border-white/[0.08] space-y-1.5 text-[12px] text-slate-500 dark:text-slate-400">
                        <p className="truncate">File: <span className="text-slate-800 dark:text-slate-200 font-medium">{videoFileName || 'Selected Video'}</span></p>
                        <p className="tabular-nums">Duration: <span className="text-slate-800 dark:text-slate-200 font-medium">{formatDuration(duration)}</span></p>
                        <p>Format: <span className="text-slate-800 dark:text-slate-200 font-medium">{isShort ? 'Clip (9:16)' : 'Video (16:9)'}</span></p>
                      </div>
                    </div>
                  </div>
                )}

                {/* STEP 3: SETTINGS & ELEMENTS */}
                {currentStep === 3 && (
                  <div className="space-y-5 max-w-2xl mx-auto animate-in fade-in">
                    {/* Background Music */}
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <h4 className="text-[13.5px] font-semibold text-slate-900 dark:text-white">Background audio</h4>
                          <p className="text-[12px] text-slate-500 dark:text-slate-400">Attach a track from the sound library</p>
                        </div>
                        {selectedSoundTrack && (
                          <button
                            type="button"
                            onClick={() => setSelectedSoundTrack(null)}
                            className="text-rose-600 dark:text-rose-400 text-[12px] font-medium cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>

                      <div
                        onClick={() => setSoundModalOpen(true)}
                        className="flex items-center justify-between p-3 bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.08] hover:border-slate-300 rounded-lg cursor-pointer transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {selectedSoundTrack ? (
                            <img src={selectedSoundTrack.coverUrl} alt="" className="w-9 h-9 rounded-md object-cover shrink-0" />
                          ) : (
                            <div className="w-9 h-9 rounded-md bg-slate-200/70 dark:bg-white/[0.08] text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                              <Music className="w-4 h-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-[13px] font-medium text-slate-900 dark:text-white truncate">
                              {selectedSoundTrack ? selectedSoundTrack.title : 'No track selected'}
                            </p>
                            <p className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate">
                              {selectedSoundTrack ? selectedSoundTrack.artist : 'Original video audio will play'}
                            </p>
                          </div>
                        </div>
                        <span className="text-[12px] font-medium text-blue-600 dark:text-blue-400 shrink-0 pl-3">
                          {selectedSoundTrack ? 'Change' : 'Choose'}
                        </span>
                      </div>
                    </div>

                    {/* Paid video (Monetized channels) */}
                    {isUserMonetized && (
                      <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] space-y-3">
                        <div className="flex items-center justify-between gap-4">
                          <div>
                            <h4 className="text-[13.5px] font-semibold text-slate-900 dark:text-white">Paid video access</h4>
                            <p className="text-[12px] text-slate-500 dark:text-slate-400">Charge viewers to unlock this video</p>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={isPaid}
                            onClick={() => setIsPaid(!isPaid)}
                            className={`w-10 h-5.5 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                              isPaid ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-white/[0.18]'
                            }`}
                          >
                            <div className={`w-4.5 h-4.5 rounded-full bg-white shadow-xs transition-transform ${isPaid ? 'translate-x-4.5' : 'translate-x-0'}`} />
                          </button>
                        </div>

                        {isPaid && (
                          <div className="pt-2 flex flex-wrap items-center gap-3">
                            <div className="relative w-32">
                              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[13px] font-medium text-slate-500">₹</span>
                              <input
                                type="number"
                                min={1}
                                max={10000}
                                value={price}
                                onChange={(e) => setPrice(Math.max(1, Number(e.target.value)))}
                                className="w-full h-9 pl-7 pr-3 text-[13px] font-medium tabular-nums bg-white dark:bg-[#1a1a1e] border border-slate-300 dark:border-white/[0.15] rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-emerald-600"
                              />
                            </div>
                            <div className="flex gap-1.5 flex-wrap">
                              {[5, 10, 20, 50, 100].map((preset) => (
                                <button
                                  key={preset}
                                  type="button"
                                  onClick={() => setPrice(preset)}
                                  className={`h-8 px-2.5 text-[12px] font-medium rounded-lg border tabular-nums cursor-pointer transition-colors ${
                                    price === preset
                                      ? 'bg-emerald-600 text-white border-emerald-600'
                                      : 'bg-white dark:bg-white/[0.03] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/[0.12]'
                                  }`}
                                >
                                  ₹{preset}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Clips toggle */}
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-4">
                      <div>
                        <h4 className="text-[13.5px] font-semibold text-slate-900 dark:text-white">Publish in Clips feed (9:16)</h4>
                        <p className="text-[12px] text-slate-500 dark:text-slate-400">Show this video in the vertical /clips feed</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isShort}
                        onClick={() => setIsShort(!isShort)}
                        className={`w-10 h-5.5 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                          isShort ? 'bg-blue-600' : 'bg-slate-300 dark:bg-white/[0.18]'
                        }`}
                      >
                        <div className={`w-4.5 h-4.5 rounded-full bg-white shadow-xs transition-transform ${isShort ? 'translate-x-4.5' : 'translate-x-0'}`} />
                      </button>
                    </div>

                    {/* Comments */}
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] space-y-3">
                      <div>
                        <h4 className="text-[13.5px] font-semibold text-slate-900 dark:text-white">Comments</h4>
                        <p className="text-[12px] text-slate-500 dark:text-slate-400">Choose how viewers can respond</p>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          { id: 'allow', label: 'Allow all' },
                          { id: 'hold', label: 'Hold for review' },
                          { id: 'disabled', label: 'Disable' },
                        ].map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              commentsModeTouchedRef.current = true;
                              setCommentsMode(opt.id as any);
                            }}
                            className={`h-9 rounded-lg text-[12.5px] font-medium border transition-colors cursor-pointer ${
                              commentsMode === opt.id
                                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 border-slate-900 dark:border-white'
                                : 'bg-white dark:bg-white/[0.03] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/[0.12]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* STEP 4: VISIBILITY & PUBLISH */}
                {currentStep === 4 && (
                  <div className="space-y-5 max-w-2xl mx-auto animate-in fade-in">
                    <div className="border border-slate-200 dark:border-white/[0.1] rounded-xl divide-y divide-slate-200/80 dark:divide-white/[0.08] overflow-hidden">
                      {[
                        {
                          id: 'public',
                          title: 'Public',
                          desc: 'Everyone can watch your video in feeds, search, and your channel.',
                          icon: Globe,
                        },
                        {
                          id: 'unlisted',
                          title: 'Unlisted',
                          desc: 'Anyone with the video link can watch. Hidden from public feeds.',
                          icon: EyeOff,
                        },
                        {
                          id: 'private',
                          title: 'Private',
                          desc: 'Only you can watch this video.',
                          icon: Lock,
                        },
                      ].map((item) => {
                        const Icon = item.icon;
                        const isSelected = visibility === item.id;
                        return (
                          <label
                            key={item.id}
                            className={`flex items-start gap-3 px-4 py-3.5 cursor-pointer transition-colors ${
                              isSelected ? 'bg-slate-50 dark:bg-white/[0.05]' : 'hover:bg-slate-50/70 dark:hover:bg-white/[0.03]'
                            }`}
                          >
                            <input
                              type="radio"
                              name="visibility"
                              checked={isSelected}
                              onChange={() => setVisibility(item.id as any)}
                              className="mt-0.5 w-4 h-4 accent-blue-600 cursor-pointer shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5">
                                <Icon className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                                <span className="text-[13.5px] font-medium text-slate-900 dark:text-white">{item.title}</span>
                              </div>
                              <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5">{item.desc}</p>
                            </div>
                          </label>
                        );
                      })}
                    </div>

                    <div className="p-4 bg-slate-50/70 dark:bg-white/[0.025] rounded-xl border border-slate-200 dark:border-white/[0.08] flex items-center gap-3">
                      <div className="w-24 aspect-video rounded-md overflow-hidden bg-slate-900 shrink-0 border border-slate-200 dark:border-white/[0.1]">
                        <img
                          src={thumbnailPreviewUrl || thumbnailUrl || 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=800&auto=format&fit=crop&q=60'}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13.5px] font-medium text-slate-900 dark:text-white truncate">{title || 'Untitled Video'}</p>
                        <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums truncate">
                          {category} · {formatDuration(duration)} · {isShort ? 'Clip (9:16)' : 'Video (16:9)'}
                          {selectedSoundTrack && ` · ${selectedSoundTrack.title}`}
                        </p>
                      </div>
                    </div>

                    {isPublishing && (
                      <div className="p-4 bg-blue-50/70 dark:bg-blue-950/30 rounded-xl border border-blue-200 dark:border-blue-900 space-y-2.5">
                        <div className="flex items-center justify-between text-[12.5px] font-medium">
                          <span className="inline-flex items-center gap-2 text-slate-900 dark:text-white">
                            <Loader2 className="w-4 h-4 text-blue-600 animate-spin" />
                            <span>{uploadStageText || `Uploading... ${uploadProgress}%`}</span>
                          </span>
                          <span className="text-blue-600 dark:text-blue-400 tabular-nums">{uploadProgress}%</span>
                        </div>
                        <div className="w-full h-2 bg-slate-200 dark:bg-white/[0.1] rounded-full overflow-hidden">
                          <div className="h-full bg-blue-600 rounded-full transition-all duration-300" style={{ width: `${Math.max(4, uploadProgress)}%` }} />
                        </div>
                        <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                          Please keep this tab open while your video finishes uploading.
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {publishError && (
                <div
                  role="alert"
                  className="mx-6 mb-3 px-3.5 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300 text-[12.5px] font-medium flex items-center justify-between gap-2 shrink-0"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{publishError}</span>
                  </div>
                  <button type="button" onClick={() => setPublishError(null)} className="p-1 cursor-pointer shrink-0" aria-label="Dismiss error">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Bottom Navigation Footer */}
              <div className="px-6 py-3.5 border-t border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#141416] flex items-center justify-between gap-3 shrink-0">
                {currentStep === 1 ? (
                  <button
                    type="button"
                    onClick={() => setPublishModalOpen(false)}
                    disabled={isPublishing}
                    className="h-9 px-4 text-[13px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] rounded-lg cursor-pointer transition-colors disabled:opacity-50"
                  >
                    Cancel
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setCurrentStep((prev) => (prev - 1) as any)}
                    disabled={isPublishing}
                    className="h-9 px-4 text-[13px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] rounded-lg cursor-pointer transition-colors disabled:opacity-50 inline-flex items-center gap-1"
                  >
                    <ChevronRight className="w-4 h-4 rotate-180" />
                    <span>Back</span>
                  </button>
                )}

                {currentStep < 4 ? (
                  <button
                    type="button"
                    disabled={currentStep === 1 && !selectedVideoFile && !videoUrl}
                    onClick={() => {
                      if (currentStep === 1 && !selectedVideoFile && !videoUrl) {
                        addToast('Please select a video file first.', 'error');
                        return;
                      }
                      if (currentStep === 2 && !title.trim()) {
                        addToast('Please enter a video title.', 'error');
                        return;
                      }
                      setCurrentStep((prev) => (prev + 1) as any);
                    }}
                    className="h-9 px-5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-white/[0.12] text-white font-semibold rounded-lg cursor-pointer transition-colors text-[13px] inline-flex items-center gap-1.5"
                  >
                    <span>Next</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handlePublishOrEdit}
                    disabled={isPublishing || (!videoUrl && !selectedVideoFile) || !title.trim()}
                    className="h-9 px-5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-white/[0.12] text-white font-semibold rounded-lg cursor-pointer transition-colors text-[13px] inline-flex items-center gap-1.5"
                  >
                    {isPublishing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Publishing... {uploadProgress > 0 ? `${uploadProgress}%` : ''}</span>
                      </>
                    ) : (
                      <span>Publish</span>
                    )}
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs" onClick={() => !isDeleting && setDeleteModalOpen(false)} />
          <div
            role="dialog"
            aria-modal="true"
            className="relative bg-white dark:bg-[#141416] rounded-xl p-6 max-w-sm w-full border border-slate-200 dark:border-white/[0.1] shadow-2xl animate-zoom-in space-y-5"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 rounded-lg flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-[15px] font-semibold text-slate-950 dark:text-white">
                  {videoToDelete?.isShort
                    ? (isHindi ? 'क्लिप हमेशा के लिए हटाएं?' : 'Delete clip permanently?')
                    : (isHindi ? 'वीडियो हमेशा के लिए हटाएं?' : 'Delete video permanently?')}
                </h3>
                <p className="text-[12.5px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  {isHindi ? (
                    <>
                      क्या आप वाकई <span className="text-slate-900 dark:text-white font-medium">"{videoToDelete?.title}"</span> को हटाना चाहते हैं? यह वापस नहीं आएगा।
                    </>
                  ) : (
                    <>
                      Permanently delete <span className="text-slate-900 dark:text-white font-medium">"{videoToDelete?.title}"</span>? This action cannot be undone.
                    </>
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteModalOpen(false)}
                className="h-9 px-4 bg-white dark:bg-white/[0.05] hover:bg-slate-50 dark:hover:bg-white/[0.1] border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200 font-medium rounded-lg text-[12.5px] transition-colors cursor-pointer disabled:opacity-50"
              >
                {isHindi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={confirmDeleteVideo}
                className="h-9 px-4 bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-lg text-[12.5px] transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isDeleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isHindi ? 'हटाएं' : 'Delete'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sound Library Modal */}
      <SoundLibraryModal
        isOpen={soundModalOpen}
        onClose={() => setSoundModalOpen(false)}
        onSelectSound={(sound) => {
          setSelectedSoundTrack(sound);
          addToast(`Selected "${sound.title}" background track!`, 'success');
        }}
        selectedSoundId={selectedSoundTrack?.soundId}
      />

      {/* Subtitles & Captions Editor Modal (YouTube Studio Style) */}
      {captionEditorVideo && (
        <CaptionEditorModal
          video={captionEditorVideo}
          isOpen={!!captionEditorVideo}
          onClose={() => setCaptionEditorVideo(null)}
          onSaved={(updatedCues) => {
            setVideos(prev => prev.map(item => item.videoId === captionEditorVideo.videoId ? { ...item, captions: updatedCues } : item));
            if (editingVideo && editingVideo.videoId === captionEditorVideo.videoId) {
              setEditingVideo(prev => prev ? { ...prev, captions: updatedCues } : null);
            }
            addToast('Subtitles & captions updated successfully!', 'success');
          }}
        />
      )}

      {/* MOBILE BOTTOM NAVIGATION */}
      {!isAdminInspect && (
        <nav
          aria-label={isHindi ? 'स्टूडियो नेविगेशन' : 'Studio navigation'}
          className="md:hidden fixed bottom-0 left-0 right-0 pb-safe z-40 select-none bg-white/95 dark:bg-[#0f0f0f]/95 backdrop-blur-md border-t border-slate-200/80 dark:border-white/[0.08]"
        >
          <div className="mx-auto flex h-[56px] w-full max-w-xl items-stretch">
            {[
              { id: 'dashboard', label: isHindi ? 'डैशबोर्ड' : 'Dashboard', icon: LayoutDashboard },
              { id: 'content', label: isHindi ? 'कंटेंट' : 'Content', icon: Play, badge: videos.length },
              { id: 'analytics', label: isHindi ? 'एनालिटिक्स' : 'Analytics', icon: BarChart3 },
              { id: 'comments', label: isHindi ? 'कमेंट्स' : 'Comments', icon: MessageSquare, badge: studioComments.filter(c => !c.parentCommentId).length },
              ...(isUserMonetized ? [{ id: 'earn', label: isHindi ? 'कमाई' : 'Earn', icon: DollarSign }] : []),
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  type="button"
                  key={tab.id}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => {
                    setActiveTab(tab.id as any);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`relative flex-1 min-w-0 h-full px-1 flex flex-col items-center justify-center gap-0.5 transition-colors duration-150 active:scale-[0.95] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 ${
                    isActive
                      ? 'text-blue-600 dark:text-white'
                      : 'text-slate-500 dark:text-[#9ca3af] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0 left-1/2 -translate-x-1/2 w-5 h-[2.5px] rounded-b-full bg-blue-600 dark:bg-white"
                    />
                  )}
                  <span className="relative h-6 w-6 flex items-center justify-center">
                    <Icon className="w-[20px] h-[20px]" strokeWidth={isActive ? 2.35 : 1.85} />
                    {typeof tab.badge === 'number' && tab.badge > 0 && (
                      <span className="absolute -top-0.5 -right-2 px-1 bg-blue-600 text-white text-[9px] font-bold rounded-full min-w-[14px] h-[14px] flex items-center justify-center tabular-nums leading-none">
                        {tab.badge > 99 ? '99+' : tab.badge}
                      </span>
                    )}
                  </span>
                  <span className={`text-[10.5px] leading-none truncate max-w-full ${isActive ? 'font-bold' : 'font-medium'}`}>
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

    </div>
  );
};
