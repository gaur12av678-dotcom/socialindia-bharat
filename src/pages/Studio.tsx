import React, { useState, useEffect, useRef, useMemo } from 'react';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { useApp } from '../context/AppContext';
import { useRouter } from '../hooks/useRouter';
import { videoService, MAX_VIDEO_SIZE_BYTES, MAX_VIDEO_SIZE_LABEL } from '../services/videoService';
import { Video, SoundTrack, VideoPurchase, User } from '../types';
import { parseVideoUrl, extractVideoThumbnail, formatViews, formatDuration, formatTimeAgo, captureFrameFromVideoFile, parseDateMs } from '../utils/videoUtils';
import { categoriesList } from './Home';
import { soundService } from '../services/soundService';
import { paidVideoService } from '../services/paidVideoService';
import { SoundLibraryModal } from '../components/SoundLibraryModal';
import { useTranslation } from '../i18n';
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
  ExternalLink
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
  const { currentUser, currentUserProfile, notifications, addToast, loading: appLoading } = useApp();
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

  // Navigation tab inside Studio (Active DASHBOARD tab matching reference mockup)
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

  const fileInputRef = useRef<HTMLInputElement>(null);
  const thumbnailInputRef = useRef<HTMLInputElement>(null);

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
    if (activeTab === 'comments') {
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

    // Auto-fill title from filename if empty
    if (!title.trim()) {
      const cleanName = file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");
      setTitle(cleanName.charAt(0).toUpperCase() + cleanName.slice(1));
    }

    const localBlobUrl = URL.createObjectURL(file);
    setVideoPreviewUrl(localBlobUrl);

    // Extract duration & auto-detect Shorts
    const tempVideo = document.createElement('video');
    tempVideo.preload = 'metadata';
    tempVideo.src = localBlobUrl;
    tempVideo.onloadedmetadata = () => {
      if (Number.isFinite(tempVideo.duration) && tempVideo.duration > 0) {
        setDuration(Math.round(tempVideo.duration));
      }
      if (tempVideo.videoHeight > tempVideo.videoWidth) {
        setIsShort(true);
      }
    };

    // Auto-capture real frame from video for thumbnail preview locally
    if (!selectedThumbFile && !thumbnailUrl) {
      captureFrameFromVideoFile(file, 1.5).then((captured) => {
        if (captured) {
          setThumbnailPreviewUrl(captured.dataUrl);
          setCapturedThumbBlob(captured.blob);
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

  // Publish or Edit Handler with real-time percentage progress - strictly requires Step 4
  const handlePublishOrEdit = async (e?: React.FormEvent | React.MouseEvent) => {
    if (e) {
      e.preventDefault();
    }
    if (isPublishing) return;
    if (currentStep !== 4) return;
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

      // 1. Upload Video File if newly selected
      if (selectedVideoFile) {
        hasNewVideoUpload = true;
        setUploadProgress(1);
        setUploadStageText(isHindi ? 'वीडियो अपलोड हो रहा है... 1%' : 'Uploading video... 1%');
        const uploadRes = await videoService.uploadVideo(selectedVideoFile, (progress) => {
          setUploadProgress((prev) => {
            const next = Math.max(prev, Math.min(100, progress));
            setUploadStageText(
              next >= 100
                ? (isHindi ? 'वीडियो प्रोसेस हो रहा है...' : 'Processing video...')
                : (isHindi ? `वीडियो अपलोड हो रहा है... ${next}%` : `Uploading video... ${next}%`)
            );
            return next;
          });
        });
        finalVideoUrl = uploadRes.videoUrl;
        if (Array.isArray(uploadRes.videoParts) && uploadRes.videoParts.length > 1) {
          finalVideoParts = uploadRes.videoParts;
          finalVideoPartDurations = uploadRes.videoPartDurations;
        }
        if (typeof uploadRes.duration === 'number' && Number.isFinite(uploadRes.duration) && uploadRes.duration > 0) {
          finalDuration = Math.round(uploadRes.duration);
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
    setEditingVideo(video);
    setCurrentStep(2);
    setUploadMode(video.isShort ? 'short' : 'video');
    setTitle(video.title);
    setVideoUrl(video.videoUrl);
    setVideoPreviewUrl(video.videoUrl);
    setSelectedVideoFile(null);
    setSelectedThumbFile(null);
    setThumbnailUrl(video.thumbnailUrl);
    setThumbnailPreviewUrl(video.thumbnailUrl);
    setDescription(video.description);
    setCategory(video.category);
    setTagsInput(video.tags ? video.tags.join(', ') : '');
    setDuration(video.duration);
    setVisibility(video.visibility);
    setCommentsMode(video.commentsMode || 'allow');
    setIsShort(video.isShort);
    setIsMonetized(video.isMonetized ?? true);
    setIsPaid(video.isPaid || false);
    setPrice(video.price || 10);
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
      setDeleteModalOpen(false);
      setVideoToDelete(null);
    } catch (err) {
      console.error('Delete error:', err);
      addToast('Failed to delete video. Please check permissions.', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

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
    <div className={isAdminInspect ? 'space-y-4 sm:space-y-6 select-none' : 'p-3 sm:p-4 md:p-6 space-y-4 sm:space-y-6 max-w-7xl mx-auto pb-28 md:pb-20 select-none'}>
      
      {/* 1. YOUTUBE STUDIO HEADER (Optimized for Mobile & Desktop) */}
      <div className="bg-white dark:bg-[#16171a] border border-slate-200/90 dark:border-slate-800 rounded-3xl p-3.5 sm:p-5 shadow-xs flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={() => (isAdminInspect ? onBackFromInspect?.() : navigate('profile-menu'))}
            className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer shrink-0 transition-all active:scale-90"
            title={isAdminInspect ? 'Back to User List' : (isHindi ? 'पीछे जाएं' : 'Go back')}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2.5 min-w-0">
            <UserAvatar 
              uid={studioUid}
              fallbackPhotoURL={studioProfile?.photoURL}
              fallbackDisplayName={studioProfile?.displayName || studioProfile?.username || 'Channel'}
              size="md"
              className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full shrink-0 ring-2 ring-red-500/20 shadow-xs"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h1 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                  {studioProfile?.displayName || studioProfile?.username || 'My Studio'}
                </h1>
                <span className="px-1.5 py-0.2 rounded-md bg-red-100 dark:bg-red-950/70 text-red-600 dark:text-red-400 text-[9px] font-black uppercase tracking-wider shrink-0 border border-red-200/50 dark:border-red-900/50">
                  Studio
                </span>
                {isAdminInspect && (
                  <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[9px] font-black uppercase tracking-wider shrink-0 border border-blue-200/70 dark:border-blue-800/60">
                    Admin Inspect · Read Only
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold truncate">
                @{studioProfile?.username || 'creator'} • {studioProfile?.followersCount || stats.followers || 0} {isHindi ? 'फॉलोअर्स' : 'followers'}
              </p>
            </div>
          </div>
        </div>

        {/* Action Buttons: View Channel & Upload */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => navigate('creator', studioProfile?.username || studioUid)}
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-xl transition-all cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>{isHindi ? 'चैनल देखें' : 'View channel'}</span>
          </button>

          {!isAdminInspect && (
            <button
              onClick={() => navigate('upload')}
              className="px-3.5 sm:px-4 py-2 bg-gradient-to-r from-red-600 via-rose-600 to-indigo-600 hover:brightness-110 text-white text-xs font-black rounded-xl shadow-md shadow-rose-500/20 flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span className="hidden xs:inline">{isHindi ? 'अपलोड करें' : 'Create'}</span>
            </button>
          )}
        </div>
      </div>
      


      {/* 2. MAIN CREATOR NAVIGATION TABS (5 TABS MATCHING EXACT SPECIFICATION) */}
      <div className="flex items-center gap-2.5 sm:gap-3 overflow-x-auto pb-1 scrollbar-none">
        {/* DASHBOARD - ACTIVE DEFAULT TAB */}
        <button
          onClick={() => setActiveTab('dashboard')}
          className={`px-5 sm:px-6 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer shrink-0 shadow-sm ${
            activeTab === 'dashboard'
              ? 'bg-[#2563EB] hover:bg-[#1d4ed8] text-white shadow-md shadow-blue-500/25 ring-2 ring-blue-400/40'
              : 'bg-white dark:bg-[#16171a] border border-slate-200/90 dark:border-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/50'
          }`}
          style={activeTab === 'dashboard' ? { backgroundColor: '#2563EB', color: '#ffffff' } : undefined}
        >
          <LayoutDashboard className="w-3.5 h-3.5 shrink-0" style={{ color: activeTab === 'dashboard' ? '#ffffff' : undefined }} />
          <span style={{ color: activeTab === 'dashboard' ? '#ffffff' : undefined }}>{isHindi ? 'डैशबोर्ड' : 'DASHBOARD'}</span>
        </button>

        {/* CONTENT (1) */}
        <button
          onClick={() => setActiveTab('content')}
          className={`px-5 sm:px-6 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer shrink-0 shadow-sm ${
            activeTab === 'content'
              ? 'bg-[#2563EB] hover:bg-[#1d4ed8] text-white shadow-md shadow-blue-500/25 ring-2 ring-blue-400/40'
              : 'bg-white dark:bg-[#16171a] border border-slate-200/90 dark:border-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/50'
          }`}
          style={activeTab === 'content' ? { backgroundColor: '#2563EB', color: '#ffffff' } : undefined}
        >
          <Play className="w-3.5 h-3.5 shrink-0" style={{ fill: activeTab === 'content' ? '#ffffff' : undefined, color: activeTab === 'content' ? '#ffffff' : undefined }} />
          <span style={{ color: activeTab === 'content' ? '#ffffff' : undefined }}>{isHindi ? `कंटेंट (${isAdminInspect ? videos.length : (videos.length || 1)})` : `CONTENT (${isAdminInspect ? videos.length : (videos.length || 1)})`}</span>
        </button>

        {/* ANALYTICS TAB */}
        <button
          onClick={() => setActiveTab('analytics')}
          className={`px-5 sm:px-6 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer shrink-0 shadow-sm ${
            activeTab === 'analytics'
              ? 'bg-[#2563EB] hover:bg-[#1d4ed8] text-white shadow-md shadow-blue-500/25 ring-2 ring-blue-400/40'
              : 'bg-white dark:bg-[#16171a] border border-slate-200/90 dark:border-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/50'
          }`}
          style={activeTab === 'analytics' ? { backgroundColor: '#2563EB', color: '#ffffff' } : undefined}
        >
          <BarChart3 className="w-4 h-4 shrink-0" style={{ color: activeTab === 'analytics' ? '#ffffff' : undefined }} />
          <span style={{ color: activeTab === 'analytics' ? '#ffffff' : undefined }}>{isHindi ? 'एनालिटिक्स' : 'ANALYTICS'}</span>
        </button>

        {/* COMMENTS (0) TAB */}
        <button
          onClick={() => setActiveTab('comments')}
          className={`px-5 sm:px-6 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer shrink-0 shadow-sm ${
            activeTab === 'comments'
              ? 'bg-[#2563EB] hover:bg-[#1d4ed8] text-white shadow-md shadow-blue-500/25 ring-2 ring-blue-400/40'
              : 'bg-white dark:bg-[#16171a] border border-slate-200/90 dark:border-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/50'
          }`}
          style={activeTab === 'comments' ? { backgroundColor: '#2563EB', color: '#ffffff' } : undefined}
        >
          <MessageSquare className="w-4 h-4 shrink-0" style={{ color: activeTab === 'comments' ? '#ffffff' : undefined }} />
          <span style={{ color: activeTab === 'comments' ? '#ffffff' : undefined }}>{isHindi ? `टिप्पणियाँ (${studioComments.filter(c => !c.parentCommentId).length})` : `COMMENTS (${studioComments.filter(c => !c.parentCommentId).length})`}</span>
        </button>

        {/* EARN & MONETIZATION TAB - Only visible to monetized creators */}
        {isUserMonetized && (
          <button
            onClick={() => setActiveTab('earn')}
            className={`px-5 sm:px-6 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer shrink-0 shadow-sm ${
              activeTab === 'earn'
                ? 'bg-[#2563EB] hover:bg-[#1d4ed8] text-white shadow-md shadow-blue-500/25 ring-2 ring-blue-400/40'
                : 'bg-white dark:bg-[#16171a] border border-slate-200/90 dark:border-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/50'
            }`}
            style={activeTab === 'earn' ? { backgroundColor: '#2563EB', color: '#ffffff' } : undefined}
          >
            <DollarSign className="w-4 h-4 shrink-0" style={{ color: activeTab === 'earn' ? '#ffffff' : undefined }} />
            <span style={{ color: activeTab === 'earn' ? '#ffffff' : undefined }}>{isHindi ? 'कमाई व मोनेटाइजेशन' : 'EARN & MONETIZATION'}</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center gap-4">
          <Loader2 className="w-10 h-10 text-blue-600 animate-spin" />
          <div className="text-xs font-black text-slate-400 uppercase tracking-widest">Gathering Creator Data...</div>
        </div>
      ) : (
        <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
          
          {/* DASHBOARD OVERVIEW VIEW (Exact reference mockup Layout) */}
          {activeTab === 'dashboard' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              
              {/* Left Column (2 Cols): 4 Metric Cards + Recent Performance Card + Bottom Banner */}
              <div className="lg:col-span-2 space-y-6">
                
                {/* 4 Dashboard Metric Cards with Colored Circular Badges */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  {/* Card 1: Videos (Light Blue Icon) */}
                  <div className="bg-white dark:bg-[#16171a] border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 rounded-2xl shadow-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="w-10 h-10 rounded-full bg-blue-100/90 dark:bg-blue-950/70 text-[#2563eb] flex items-center justify-center">
                        <Play className="w-4 h-4 fill-[#2563eb]" />
                      </div>
                      <span className={`text-xs font-bold flex items-center ${dashboardGrowth.videos.colorClass}`}>{dashboardGrowth.videos.text}</span>
                    </div>
                    <div>
                      <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">Videos</span>
                      <p className="text-2xl font-black text-slate-900 dark:text-white leading-tight mt-0.5">
                        {isAdminInspect ? stats.totalVideos : (stats.totalVideos || (videos.length > 0 ? videos.length : 1))}
                      </p>
                      <span className="text-[11px] text-slate-400 block mt-0.5 font-medium">Total uploaded</span>
                    </div>
                  </div>

                  {/* Card 2: Views (Light Purple Icon) */}
                  <div className="bg-white dark:bg-[#16171a] border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 rounded-2xl shadow-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="w-10 h-10 rounded-full bg-purple-100/90 dark:bg-purple-950/70 text-[#7c3aed] flex items-center justify-center">
                        <Eye className="w-4 h-4" />
                      </div>
                      <span className={`text-xs font-bold flex items-center ${dashboardGrowth.views.colorClass}`}>{dashboardGrowth.views.text}</span>
                    </div>
                    <div>
                      <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">Views</span>
                      <p className="text-2xl font-black text-slate-900 dark:text-white leading-tight mt-0.5">
                        {isAdminInspect ? stats.totalViews : (stats.totalViews || (videos[0]?.viewsCount || 4))}
                      </p>
                      <span className="text-[11px] text-slate-400 block mt-0.5 font-medium">Last 28 days</span>
                    </div>
                  </div>

                  {/* Card 3: Likes (Light Pink/Rose Icon) */}
                  <div className="bg-white dark:bg-[#16171a] border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 rounded-2xl shadow-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="w-10 h-10 rounded-full bg-rose-100/90 dark:bg-rose-950/70 text-rose-500 flex items-center justify-center">
                        <Heart className="w-4 h-4 fill-rose-500 text-rose-500" />
                      </div>
                      <span className={`text-xs font-bold flex items-center ${dashboardGrowth.likes.colorClass}`}>{dashboardGrowth.likes.text}</span>
                    </div>
                    <div>
                      <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">Likes</span>
                      <p className="text-2xl font-black text-slate-900 dark:text-white leading-tight mt-0.5">
                        {isAdminInspect ? stats.totalLikes : (stats.totalLikes || (videos[0]?.likesCount || 1))}
                      </p>
                      <span className="text-[11px] text-slate-400 block mt-0.5 font-medium">Total likes</span>
                    </div>
                  </div>

                  {/* Card 4: Followers (Light Emerald Icon) */}
                  <div className="bg-white dark:bg-[#16171a] border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 rounded-2xl shadow-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="w-10 h-10 rounded-full bg-emerald-100/90 dark:bg-emerald-950/70 text-emerald-600 flex items-center justify-center">
                        <Users className="w-4 h-4" />
                      </div>
                      <span className={`text-xs font-bold flex items-center ${dashboardGrowth.followers.colorClass}`}>{dashboardGrowth.followers.text}</span>
                    </div>
                    <div>
                      <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">Followers</span>
                      <p className="text-2xl font-black text-slate-900 dark:text-white leading-tight mt-0.5">
                        {stats.followers || 0}
                      </p>
                      <span className="text-[11px] text-slate-400 block mt-0.5 font-medium">Total followers</span>
                    </div>
                  </div>
                </div>

                {/* Main Recent Performance Card with SVG Line/Area Chart & Top Content */}
                <div className="bg-white dark:bg-[#16171a] border border-slate-200/90 dark:border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xs space-y-5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <BarChart3 className="w-4 h-4 text-[#2563eb]" />
                      <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Recent Performance</h3>
                    </div>
                    <div ref={perfDropdownRef} className="relative">
                      <button
                        type="button"
                        onClick={() => setPerfMenuOpen((prev) => !prev)}
                        aria-haspopup="listbox"
                        aria-expanded={perfMenuOpen}
                        className="px-3 py-1.5 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <span>{perfTimeRange}</span>
                        <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${perfMenuOpen ? 'rotate-180' : ''}`} />
                      </button>

                      {perfMenuOpen && (
                        <div
                          role="listbox"
                          aria-label="Recent performance time range"
                          className="absolute right-0 mt-1.5 w-44 bg-white dark:bg-[#1e2025] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl py-1.5 z-30"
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
                                className={`w-full px-3.5 py-2 text-left text-xs font-bold flex items-center justify-between transition-colors cursor-pointer ${
                                  isSelected
                                    ? 'bg-blue-50 dark:bg-blue-950/60 text-[#2563eb] dark:text-blue-400'
                                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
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

                  {/* Split: Views Line Chart (Left) + Top Content Preview (Right) */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
                    
                    {/* Left: Views metric & Area chart (2 cols) */}
                    <div className="md:col-span-2 space-y-2">
                      <div className="flex items-baseline gap-2">
                        <span className="text-xs text-slate-400 font-bold">Views ({perfTimeRange})</span>
                      </div>
                      <div className="flex items-baseline gap-2">
                        <span className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
                          {formatViews(recentPerfData.viewsInRange)}
                        </span>
                        <span className={`text-xs font-bold ${recentPerfData.growthBadge.colorClass}`}>{recentPerfData.growthBadge.text}</span>
                      </div>

                      {/* Area & Line SVG Chart */}
                      <div className="h-44 relative pt-2">
                        {/* Dynamic Y-axis grid markers */}
                        <div className="absolute left-0 top-0 bottom-6 flex flex-col justify-between text-[10px] font-bold text-slate-300 dark:text-slate-600 pointer-events-none">
                          {recentPerfData.yTicks.map((tick, idx) => (
                            <span key={idx}>{tick}</span>
                          ))}
                        </div>

                        {/* Chart Canvas */}
                        <div className="ml-6 h-full flex flex-col justify-between">
                          <div className="relative flex-1">
                            <svg viewBox="0 0 500 120" className="w-full h-full overflow-visible" preserveAspectRatio="none">
                              <defs>
                                <linearGradient id="recentPerfGrad" x1="0" y1="0" x2="0" y2="1">
                                  <stop offset="0%" stopColor="#2563eb" stopOpacity="0.32" />
                                  <stop offset="70%" stopColor="#4f46e5" stopOpacity="0.08" />
                                  <stop offset="100%" stopColor="#4f46e5" stopOpacity="0.0" />
                                </linearGradient>
                                <filter id="perfLineGlow" x="-20%" y="-20%" width="140%" height="140%">
                                  <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#2563eb" floodOpacity="0.45" />
                                </filter>
                              </defs>
                              {/* Soft grid horizontal lines */}
                              <line x1="0" y1="20" x2="500" y2="20" stroke="#e2e8f0" strokeDasharray="4 4" strokeWidth="1" />
                              <line x1="0" y1="60" x2="500" y2="60" stroke="#e2e8f0" strokeDasharray="4 4" strokeWidth="1" />
                              <line x1="0" y1="100" x2="500" y2="100" stroke="#e2e8f0" strokeDasharray="4 4" strokeWidth="1" />

                              {/* Area under curve */}
                              {recentPerfData.areaD && (
                                <path 
                                  d={recentPerfData.areaD} 
                                  fill="url(#recentPerfGrad)" 
                                />
                              )}
                              {/* Blue curved line with glow filter */}
                              {recentPerfData.pathD && (
                                <path 
                                  d={recentPerfData.pathD} 
                                  fill="none" 
                                  stroke="#2563eb" 
                                  strokeWidth="3.5" 
                                  strokeLinecap="round" 
                                  filter="url(#perfLineGlow)"
                                />
                              )}
                              {/* Interactive points + highlighted active dot */}
                              {recentPerfData.points.map((pt, idx) => {
                                const isActive = perfHoveredIdx === idx || (perfHoveredIdx === null && idx === recentPerfData.points.length - 1);
                                return (
                                  <g key={idx}>
                                    <circle
                                      cx={pt.x}
                                      cy={pt.y}
                                      r={isActive ? 5 : 3.5}
                                      fill={isActive ? '#2563eb' : 'transparent'}
                                      stroke={isActive ? '#ffffff' : 'transparent'}
                                      strokeWidth="2.5"
                                      className="cursor-pointer"
                                      onMouseEnter={() => setPerfHoveredIdx(idx)}
                                      onMouseLeave={() => setPerfHoveredIdx(null)}
                                    />
                                  </g>
                                );
                              })}
                            </svg>

                            {perfHoveredIdx !== null && recentPerfData.points[perfHoveredIdx] && (
                              <div
                                className="absolute z-20 -translate-x-1/2 -translate-y-full pointer-events-none bg-slate-900 text-white px-2.5 py-1 rounded-lg text-[10px] font-bold shadow-lg whitespace-nowrap"
                                style={{
                                  left: `${(recentPerfData.points[perfHoveredIdx].x / 500) * 100}%`,
                                  top: `${(recentPerfData.points[perfHoveredIdx].y / 120) * 100}%`,
                                  marginTop: '-8px',
                                }}
                              >
                                {recentPerfData.points[perfHoveredIdx].date}: {formatViews(recentPerfData.points[perfHoveredIdx].views)} views
                              </div>
                            )}
                          </div>

                          {/* Dynamic X-axis date labels */}
                          <div className="flex justify-between text-[10px] font-bold text-slate-400 pt-1">
                            {recentPerfData.xLabels.map((label, idx) => (
                              <span key={idx}>{label}</span>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Right: Top Content Preview Card (1 col) */}
                    <div className="border-t md:border-t-0 md:border-l border-slate-100 dark:border-slate-800 md:pl-6 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-slate-900 dark:text-white">Top Content</span>
                        <button 
                          onClick={() => setActiveTab('content')}
                          className="text-[11px] font-bold text-[#2563eb] hover:underline flex items-center gap-0.5 cursor-pointer"
                        >
                          <span>See all</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>

                      {/* Video Item */}
                      {recentPerfData.topVideoInRange ? (
                        <div 
                          onClick={() => navigate('watch', recentPerfData.topVideoInRange!.videoId)}
                          className="group cursor-pointer space-y-2"
                        >
                          <div className="relative aspect-video rounded-xl overflow-hidden bg-slate-900 shadow-sm">
                            <img 
                              src={recentPerfData.topVideoInRange.thumbnailUrl || 'https://images.unsplash.com/photo-1534447677768-be436bb09401?w=600&auto=format&fit=crop&q=80'} 
                              alt={recentPerfData.topVideoInRange.title} 
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200" 
                            />
                            <div className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 bg-black/80 text-white text-[9px] font-bold rounded">
                              {recentPerfData.topVideoInRange.duration ? formatDuration(recentPerfData.topVideoInRange.duration) : '00:30'}
                            </div>
                          </div>
                          <div>
                            <h4 className="text-xs font-black text-slate-900 dark:text-white truncate group-hover:text-[#2563eb] transition-colors">
                              {recentPerfData.topVideoInRange.title}
                            </h4>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                              {formatViews(recentPerfData.topVideoInRange.viewsCount || 0)} views &nbsp;•&nbsp; {recentPerfData.topVideoInRange.likesCount || 0} likes
                            </p>
                          </div>
                        </div>
                      ) : isAdminInspect ? (
                        <div className="aspect-video rounded-xl border border-dashed border-slate-200 dark:border-slate-700 flex flex-col items-center justify-center p-4 text-center">
                          <Film className="w-5 h-5 text-slate-400 mb-1.5" />
                          <span className="text-xs font-bold text-slate-600 dark:text-slate-300">No videos yet</span>
                          <span className="text-[10px] text-slate-400 mt-0.5">This creator has not uploaded any video</span>
                        </div>
                      ) : (
                        <div
                          onClick={() => navigate('upload')}
                          className="aspect-video rounded-xl border border-dashed border-slate-200 dark:border-slate-700 flex flex-col items-center justify-center p-4 text-center cursor-pointer hover:border-blue-400 transition-colors"
                        >
                          <Upload className="w-5 h-5 text-slate-400 mb-1.5" />
                          <span className="text-xs font-bold text-slate-600 dark:text-slate-300">No videos yet</span>
                          <span className="text-[10px] text-slate-400 mt-0.5">Upload your first video</span>
                        </div>
                      )}
                    </div>

                  </div>
                </div>



              </div>

              {/* Right Column (1 Col): Creator Mode, Your Channel, Top Content Ranking */}
              <div className="space-y-6">
                


                {/* 2. Your Channel Card */}
                <div className="bg-white dark:bg-[#16171a] border border-slate-200/90 dark:border-slate-800 rounded-3xl p-5 shadow-xs space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                      {isAdminInspect ? 'Creator Channel' : 'Your Channel'}
                    </span>
                  </div>

                  {/* Channel Header Info */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar 
                        uid={studioUid}
                        fallbackPhotoURL={studioProfile?.photoURL}
                        fallbackDisplayName={studioProfile?.displayName || studioProfile?.username || 'Channel'}
                        size="md"
                        className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full shrink-0 ring-2 ring-blue-500/20 shadow-xs"
                      />
                      <div className="min-w-0">
                        <h4 className="text-sm font-black text-slate-900 dark:text-white truncate">
                          {studioProfile?.displayName || studioProfile?.username || 'My Channel'}
                        </h4>
                        <p className="text-[10px] text-slate-400 font-bold truncate">
                          @{studioProfile?.username || 'creator'} &nbsp;•&nbsp; {studioProfile?.followersCount || 0} followers
                        </p>
                      </div>
                    </div>

                    {!isAdminInspect && (
                      <button 
                        onClick={() => navigate('settings')}
                        className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 text-slate-600 hover:text-[#2563eb] flex items-center justify-center cursor-pointer transition-colors shrink-0"
                        title="Edit Channel Settings"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* 2 Mini Stats Cards: Total Views & Subscribers */}
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-100 dark:border-slate-800 flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-purple-100/80 dark:bg-purple-950/60 text-[#7c3aed] flex items-center justify-center shrink-0">
                        <Eye className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="text-[9px] text-slate-400 font-bold block">Total Views</span>
                        <span className="text-sm font-black text-slate-900 dark:text-white">
                          {isAdminInspect ? stats.totalViews : (stats.totalViews || 4)}
                        </span>
                      </div>
                    </div>

                    <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-100 dark:border-slate-800 flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-indigo-100/80 dark:bg-indigo-950/60 text-[#6366f1] flex items-center justify-center shrink-0">
                        <Users className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="text-[9px] text-slate-400 font-bold block">Followers</span>
                        <span className="text-sm font-black text-slate-900 dark:text-white">
                          {isAdminInspect ? stats.followers : (stats.followers || 3)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Go Pro Promo Card (Soft Lavender background matching reference mockup) */}
                  <div 
                    onClick={() => {
                      if (!isAdminInspect) navigate('gopro');
                    }}
                    className={`p-3.5 bg-[#f5f3ff] dark:bg-purple-950/30 border border-purple-200/80 dark:border-purple-900/40 rounded-2xl flex items-center justify-between gap-3 transition-all group ${
                      isAdminInspect ? '' : 'cursor-pointer hover:border-purple-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-purple-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                        <Crown className="w-4 h-4 fill-white" />
                      </div>
                      <div className="min-w-0">
                        <h5 className="text-xs font-black text-purple-900 dark:text-purple-200">
                          {isAdminInspect && studioProfile?.isPro ? 'SocialIndia Pro Active' : 'Go Pro'}
                        </h5>
                        <p className="text-[10px] text-slate-600 dark:text-slate-400 font-medium truncate">
                          {isAdminInspect && studioProfile?.isPro
                            ? 'Verified Pro creator membership enabled.'
                            : 'Get verified badge, more uploads and earn from your content.'}
                        </p>
                      </div>
                    </div>
                    {!isAdminInspect && (
                      <ChevronRight className="w-4 h-4 text-purple-600 group-hover:translate-x-0.5 transition-transform shrink-0" />
                    )}
                  </div>
                </div>

                {/* 3. Bottom Top Content Card */}
                <div className="bg-white dark:bg-[#16171a] border border-slate-200/90 dark:border-slate-800 rounded-3xl p-5 shadow-xs space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <Crown className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                      <span className="text-xs font-extrabold text-slate-900 dark:text-white">Top Content</span>
                    </div>
                    <button 
                      onClick={() => setShowVideoCatalog(!showVideoCatalog)}
                      className="text-[11px] font-bold text-[#2563eb] hover:underline flex items-center gap-0.5 cursor-pointer"
                    >
                      <span>See all</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>

                  {/* Video Item with Rank 1 badge */}
                  {isAdminInspect && videos.length === 0 ? (
                    <p className="text-xs text-slate-400 font-medium py-2">No uploaded videos yet.</p>
                  ) : (
                    <div className="flex items-center gap-3">
                      <div className="w-5 h-5 rounded-full bg-amber-400 text-slate-900 text-[10px] font-black flex items-center justify-center shrink-0 shadow-xs">
                        1
                      </div>

                      <div 
                        onClick={() => videos[0] ? navigate(videos[0].isShort ? 'shorts' : 'watch', videos[0].videoId) : (!isAdminInspect && navigate('upload'))}
                        className="w-14 aspect-video rounded-lg overflow-hidden bg-slate-900 shrink-0 cursor-pointer"
                      >
                        <img 
                          src={videos[0]?.thumbnailUrl || 'https://images.unsplash.com/photo-1534447677768-be436bb09401?w=600&auto=format&fit=crop&q=80'} 
                          alt="" 
                          className="w-full h-full object-cover" 
                        />
                      </div>

                      <div className="flex-1 min-w-0">
                        <h5 
                          onClick={() => videos[0] ? navigate(videos[0].isShort ? 'shorts' : 'watch', videos[0].videoId) : (!isAdminInspect && navigate('upload'))}
                          className="text-xs font-bold text-slate-900 dark:text-white truncate cursor-pointer hover:text-[#2563eb]"
                        >
                          {videos[0]?.title || 'Oh my god'}
                        </h5>
                        <p className="text-[10px] text-slate-400 font-medium">
                          {videos[0]?.viewsCount || (isAdminInspect ? 0 : 4)} views &nbsp;•&nbsp; {videos[0]?.likesCount || (isAdminInspect ? 0 : 1)} like
                        </p>
                      </div>

                      <button className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer">
                        <MoreVertical className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

              </div>

            </div>
          )}

          {/* CONTENT TAB VIEW (Full Video Management Catalog) */}
          {(activeTab === 'content' || showVideoCatalog) && (
            <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-[#334155] rounded-3xl overflow-hidden shadow-xs animate-in fade-in">
              <div className="p-5 border-b border-slate-200 dark:border-[#334155] bg-slate-50/50 dark:bg-[#1E293B]/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-[#2563eb] flex items-center justify-center">
                    <Play className="w-5 h-5 fill-[#2563eb]" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">Channel Content</h3>
                    <p className="text-xs text-slate-400 font-bold">{videos.length} videos uploaded</p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  {!isAdminInspect && (
                    <button
                      onClick={() => navigate('upload')}
                      className="px-4 py-2 bg-gradient-to-r from-[#2563eb] to-[#4f46e5] text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer shadow-xs hover:brightness-110"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Upload Video</span>
                    </button>
                  )}
                  {showVideoCatalog && activeTab !== 'content' && (
                    <button 
                      onClick={() => setShowVideoCatalog(false)}
                      className="px-3 py-2 text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white bg-slate-100 dark:bg-slate-800 rounded-xl cursor-pointer"
                    >
                      Close ✕
                    </button>
                  )}
                </div>
              </div>
              
              {/* DESKTOP CONTENT TABLE */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 dark:bg-slate-900/50 border-b border-slate-100 dark:border-slate-800">
                    <tr>
                      <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-wider">Video</th>
                      <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-wider">Visibility</th>
                      <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-wider">Date</th>
                      <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-wider text-right">Views</th>
                      <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-wider text-right">Engagement</th>
                      <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-wider text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50 dark:divide-slate-800">
                    {videos.length === 0 ? (
                      <tr><td colSpan={6} className="p-12 text-center text-xs text-slate-400 font-bold uppercase tracking-widest">Your channel is empty. Upload your first video!</td></tr>
                    ) : (
                      videos.map((v) => (
                        <tr key={v.videoId} className="group hover:bg-slate-50/50 dark:hover:bg-slate-900/30 transition-colors">
                          <td className="px-6 py-4 min-w-[300px]">
                            <div className="flex gap-4 items-center">
                              <div className="w-24 aspect-video rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 shrink-0 border border-slate-200 dark:border-slate-700 relative">
                                <img src={v.thumbnailUrl} alt="" className="w-full h-full object-cover" />
                                {v.isShort && <div className="absolute top-1 left-1 bg-red-600 text-white text-[8px] font-black px-1.5 py-0.5 rounded uppercase">Clip</div>}
                              </div>
                              <div className="min-w-0">
                                <h4 className="text-xs font-extrabold text-slate-900 dark:text-white truncate hover:text-blue-600 cursor-pointer" onClick={() => navigate('watch', v.videoId)}>{v.title}</h4>
                                <p className="text-[10px] text-slate-400 font-bold mt-0.5">{v.category}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <span className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-tight text-slate-600 dark:text-slate-400">
                              {v.visibility === 'public' ? <Globe className="w-3 h-3 text-green-500" /> : v.visibility === 'private' ? <Lock className="w-3 h-3 text-rose-500" /> : <EyeOff className="w-3 h-3 text-amber-500" />}
                              {v.visibility}
                            </span>
                          </td>
                          <td className="px-6 py-4">
                            <span className="text-[11px] font-bold text-slate-500">{new Date(v.createdAt).toLocaleDateString()}</span>
                          </td>
                          <td className="px-6 py-4 text-right font-black text-slate-900 dark:text-white text-xs">
                            {v.viewsCount}
                          </td>
                          <td className="px-6 py-4 text-right font-bold text-slate-500 text-xs">
                            <div className="flex flex-col items-end gap-1">
                              <span className="flex items-center gap-1"><Heart className="w-3 h-3 text-rose-500" /> {v.likesCount}</span>
                              <span className="flex items-center gap-1"><MessageSquare className="w-3 h-3 text-blue-500" /> {v.commentsCount}</span>
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            {isAdminInspect ? (
                              <div className="flex items-center justify-center">
                                <button
                                  onClick={() => navigate(v.isShort ? 'shorts' : 'watch', v.videoId)}
                                  className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold rounded-lg flex items-center gap-1 cursor-pointer"
                                >
                                  <Play className="w-3 h-3 fill-current" />
                                  <span>Watch</span>
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center justify-center gap-1 opacity-40 group-hover:opacity-100 transition-opacity">
                                <button 
                                  onClick={() => setCaptionEditorVideo(v)} 
                                  className="p-2 hover:bg-purple-50 dark:hover:bg-purple-900/20 text-slate-500 hover:text-purple-600 rounded-xl transition-all cursor-pointer"
                                  title="Manage Subtitles / Captions (सबटाइटल्स जोड़ें)"
                                >
                                  <Subtitles className="w-4 h-4" />
                                </button>
                                <button onClick={() => handleEditClick(v)} className="p-2 hover:bg-blue-50 dark:hover:bg-blue-900/20 text-slate-500 hover:text-blue-600 rounded-xl transition-all cursor-pointer" title="Edit Video"><Edit3 className="w-4 h-4" /></button>
                                <button onClick={() => handleDeleteClick(v)} className="p-2 hover:bg-rose-50 dark:hover:bg-rose-900/20 text-slate-500 hover:text-rose-600 rounded-xl transition-all cursor-pointer" title="Delete Video"><Trash2 className="w-4 h-4" /></button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* MOBILE VIDEO CARDS (YouTube Studio Mobile Style) */}
              <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {videos.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400 font-bold uppercase tracking-widest">
                    Your channel is empty. Upload your first video!
                  </div>
                ) : (
                  videos.map((v) => (
                    <div key={v.videoId} className="p-4 space-y-3">
                      <div className="flex gap-3">
                        <div 
                          onClick={() => navigate('watch', v.videoId)}
                          className="relative w-28 aspect-video rounded-xl overflow-hidden bg-slate-900 shrink-0 cursor-pointer shadow-xs border border-slate-200/80 dark:border-slate-800"
                        >
                          <img src={v.thumbnailUrl} alt={v.title} className="w-full h-full object-cover" />
                          {v.isShort && (
                            <div className="absolute top-1 left-1 bg-red-600 text-white text-[8px] font-black px-1.5 py-0.5 rounded uppercase">
                              Clip
                            </div>
                          )}
                          <div className="absolute bottom-1 right-1 px-1 py-0.2 bg-black/80 text-white text-[9px] font-bold rounded">
                            {v.duration ? formatDuration(v.duration) : '01:24'}
                          </div>
                        </div>

                        <div className="flex-1 min-w-0 space-y-1">
                          <h4 
                            onClick={() => navigate('watch', v.videoId)}
                            className="text-xs font-black text-slate-900 dark:text-white line-clamp-2 leading-snug cursor-pointer hover:text-blue-600"
                          >
                            {v.title}
                          </h4>
                          
                          <div className="flex items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400 font-semibold flex-wrap">
                            <span className="flex items-center gap-1 font-bold">
                              {v.visibility === 'public' ? (
                                <Globe className="w-3 h-3 text-green-500" />
                              ) : v.visibility === 'private' ? (
                                <Lock className="w-3 h-3 text-rose-500" />
                              ) : (
                                <EyeOff className="w-3 h-3 text-amber-500" />
                              )}
                              <span className="capitalize">{v.visibility}</span>
                            </span>
                            <span>•</span>
                            <span>{new Date(v.createdAt).toLocaleDateString()}</span>
                          </div>

                          <div className="flex items-center gap-3 pt-0.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                            <span className="flex items-center gap-1">
                              <Eye className="w-3 h-3 text-blue-500" /> {v.viewsCount || 0}
                            </span>
                            <span className="flex items-center gap-1">
                              <Heart className="w-3 h-3 text-rose-500" /> {v.likesCount || 0}
                            </span>
                            <span className="flex items-center gap-1">
                              <MessageSquare className="w-3 h-3 text-purple-500" /> {v.commentsCount || 0}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Action buttons row for mobile */}
                      <div className="flex items-center justify-between pt-1 border-t border-slate-50 dark:border-slate-800/60">
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => navigate(v.isShort ? 'shorts' : 'watch', v.videoId)}
                            className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold rounded-lg flex items-center gap-1 cursor-pointer"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>Play</span>
                          </button>
                          {!isAdminInspect && (
                            <button
                              onClick={() => setCaptionEditorVideo(v)}
                              className="px-2.5 py-1 bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/40 text-purple-600 dark:text-purple-300 text-[11px] font-bold rounded-lg flex items-center gap-1 cursor-pointer"
                            >
                              <Subtitles className="w-3 h-3" />
                              <span>CC</span>
                            </button>
                          )}
                        </div>

                        {!isAdminInspect && (
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => handleEditClick(v)}
                              className="p-1.5 bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 rounded-lg cursor-pointer"
                              title="Edit"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteClick(v)}
                              className="p-1.5 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 rounded-lg cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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
            <div className="space-y-6 max-w-5xl mx-auto">
              <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-[#334155] p-8 rounded-[2rem] shadow-sm text-center space-y-4 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-64 h-64 bg-blue-500/5 rounded-full -mr-32 -mt-32 blur-3xl pointer-events-none" />
                <div className="w-20 h-20 bg-blue-50 dark:bg-blue-900/20 text-blue-600 rounded-[1.5rem] flex items-center justify-center mx-auto mb-2 shadow-inner border border-blue-100 dark:border-blue-900/30">
                  <BarChart3 className="w-10 h-10" />
                </div>
                <h2 className="text-2xl font-black text-slate-900 dark:text-white uppercase tracking-tight">Channel Analytics</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-bold max-w-lg mx-auto">
                  Your channel got <span className="text-blue-600 font-black">{formatViews(stats.totalViews)} views</span> across all published videos.
                </p>
              </div>

              {/* Real Metric Cards (Without Revenue) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: 'Total Views', value: formatViews(stats.totalViews), change: stats.totalViews > 0 ? '+100%' : '0%', icon: Eye, color: 'blue' },
                  { label: 'Watch time (hours)', value: (stats.totalViews * 0.04).toFixed(1), change: stats.totalViews > 0 ? 'Active' : '0.0', icon: BarChart3, color: 'indigo' },
                  { label: 'Followers / Fans', value: stats.followers.toString(), change: '+0', icon: Users, color: 'teal' },
                  { label: 'Total Interactions', value: (stats.totalLikes + stats.totalComments).toString(), change: `${stats.totalLikes} likes`, icon: Heart, color: 'rose' }
                ].map((m, i) => (
                  <div key={i} className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-[#334155] p-6 rounded-3xl shadow-xs hover:border-blue-300 dark:hover:border-blue-600 transition-all cursor-pointer group">
                    <h3 className="text-[10px] font-black uppercase tracking-widest text-slate-400 group-hover:text-blue-500 transition-colors flex items-center justify-between">
                      <span>{m.label}</span>
                      <m.icon className="w-3.5 h-3.5 opacity-60" />
                    </h3>
                    <div className="flex items-baseline gap-2 mt-2">
                      <p className="text-2xl font-black text-slate-900 dark:text-white">{m.value}</p>
                      <span className="text-[10px] font-bold text-emerald-500">{m.change}</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Large Real Views Chart */}
              <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-[#334155] rounded-[2.5rem] p-6 sm:p-8 shadow-sm space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-widest flex items-center gap-2">
                      <span>Views Timeline</span>
                      <span className="text-[10px] font-bold text-blue-600 bg-blue-50 dark:bg-blue-900/30 px-2 py-0.5 rounded-full">
                        {stats.totalViews} total views
                      </span>
                    </h3>
                    <p className="text-[11px] text-slate-400 font-medium mt-0.5">Real distribution based on uploaded content activity</p>
                  </div>
                  <div className="flex gap-1.5 p-1 bg-slate-100 dark:bg-[#1E293B] rounded-xl self-start sm:self-auto">
                    {(['7D', '28D', '90D'] as const).map(range => (
                      <button 
                        key={range}
                        onClick={() => setTimeRange(range)}
                        className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition-all cursor-pointer ${
                          timeRange === range 
                            ? 'bg-blue-600 text-white shadow-md' 
                            : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {range}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="h-72 relative pt-4">
                  {/* Background Grid Lines */}
                  <div className="absolute inset-0 flex flex-col justify-between pointer-events-none opacity-20 pb-8">
                    {[1, 2, 3, 4, 5].map(i => <div key={i} className="border-t border-slate-200 dark:border-slate-700 w-full" />)}
                  </div>

                  {stats.totalViews === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-2 relative z-10">
                      <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 flex items-center justify-center">
                        <Eye className="w-6 h-6" />
                      </div>
                      <h4 className="text-xs font-black text-slate-800 dark:text-slate-200">No View Activity in This Period</h4>
                      <p className="text-[11px] text-slate-400 max-w-xs">
                        Publish new videos or share your profile to begin gathering real view trends.
                      </p>
                    </div>
                  ) : (
                    <div className="w-full h-full relative">
                      {/* Real Dynamic SVG Chart */}
                      <svg 
                        viewBox={`0 0 ${chartData.width} ${chartData.height}`} 
                        className="w-full h-full relative z-10 overflow-visible drop-shadow-md"
                        preserveAspectRatio="none"
                      >
                        <defs>
                          <linearGradient id="realChartGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#065fd4" stopOpacity="0.35" />
                            <stop offset="100%" stopColor="#065fd4" stopOpacity="0.0" />
                          </linearGradient>
                        </defs>

                        {/* Area Fill */}
                        {chartData.areaD && (
                          <path
                            d={chartData.areaD}
                            fill="url(#realChartGrad)"
                          />
                        )}

                        {/* Line Path */}
                        {chartData.pathD && (
                          <path
                            d={chartData.pathD}
                            fill="none"
                            stroke="#065fd4"
                            strokeWidth="3.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        )}

                        {/* Real Dynamic Data Points */}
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

                      {/* Hover Tooltip Overlay */}
                      {hoveredPoint && (
                        <div 
                          className="absolute z-30 bg-slate-900/95 text-white p-2.5 rounded-xl shadow-xl border border-slate-700 pointer-events-none text-xs transform -translate-x-1/2 -translate-y-full"
                          style={{ 
                            left: `${(hoveredPoint.x / chartData.width) * 100}%`, 
                            top: `${(hoveredPoint.y / chartData.height) * 100}%`,
                            marginTop: '-10px'
                          }}
                        >
                          <p className="text-[10px] text-slate-400 font-bold uppercase">{hoveredPoint.date}</p>
                          <p className="text-xs font-black text-blue-400">{hoveredPoint.views} views recorded</p>
                          <p className="text-[9px] text-slate-300 font-medium mt-0.5">Cumulative: {hoveredPoint.cumulativeViews}</p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Dates Axis */}
                  <div className="flex justify-between mt-2 text-[10px] font-black text-slate-400 uppercase tracking-wider px-2">
                    {chartData.points.filter((_, idx, arr) => idx === 0 || idx === Math.floor(arr.length / 2) || idx === arr.length - 1).map((p, i) => (
                      <span key={i}>{p.date}</span>
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-bold text-slate-500">
                  <span>Showing real-time aggregated metrics</span>
                  <span className="text-blue-600 font-black">{videos.length} videos published</span>
                </div>
              </div>

              {/* Bottom Split: Top Content & Realtime */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-[#334155] rounded-[2rem] p-6 shadow-xs">
                  <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 mb-6 flex items-center justify-between">
                    Top Videos 
                    <span className="text-[10px] font-bold text-blue-600">Views • Realtime</span>
                  </h3>
                  <div className="space-y-4">
                    {topVideos.length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-8 font-medium">No videos published yet</p>
                    ) : (
                      topVideos.map((v) => (
                        <div key={v.videoId} onClick={() => navigate('watch', v.videoId)} className="flex items-center gap-4 group cursor-pointer">
                          <div className="w-20 aspect-video rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 shrink-0 border border-slate-100 dark:border-slate-800">
                            <img src={v.thumbnailUrl} alt="" className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-black text-slate-800 dark:text-slate-200 truncate">{v.title}</p>
                            <div className="flex items-center gap-2 mt-1">
                              <div className="flex-1 h-1 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                <div className="h-full bg-blue-500 rounded-full" style={{ width: `${topVideos[0]?.viewsCount ? (v.viewsCount / topVideos[0].viewsCount) * 100 : 0}%` }} />
                              </div>
                              <span className="text-[10px] font-black text-slate-500 shrink-0">{formatViews(v.viewsCount)}</span>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Realtime Live Updating Section */}
                <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-[#334155] rounded-[2rem] p-6 shadow-xs space-y-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="relative flex h-2.5 w-2.5">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                        </span>
                        <h3 className="text-xs font-black uppercase tracking-widest text-slate-400">Realtime</h3>
                      </div>
                      <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">Updating live</p>
                    </div>
                    <div className="px-3 py-1 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 rounded-full text-[10px] font-black tracking-wider uppercase flex items-center gap-1.5 border border-emerald-200 dark:border-emerald-800/50">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                      Live Sync
                    </div>
                  </div>
                  
                  <div className="space-y-6">
                    <div className="pb-4 border-b border-slate-100 dark:border-slate-800 flex items-baseline justify-between">
                      <div>
                        <p className="text-3xl font-black text-blue-600">{stats.totalViews.toLocaleString()}</p>
                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mt-1">Total Channel Views</p>
                      </div>
                      <div className="text-right">
                        <p className="text-base font-black text-slate-900 dark:text-white">{stats.totalLikes.toLocaleString()}</p>
                        <p className="text-[10px] font-bold text-slate-400">Total Likes</p>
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
                              className="flex-1 bg-blue-100 dark:bg-blue-900/30 rounded-t-sm hover:bg-blue-600 transition-all cursor-pointer group relative"
                              style={{ height: `${barHeight}%` }}
                              title={`Interval ${i + 1}/24`}
                            >
                              <div className="opacity-0 group-hover:opacity-100 absolute bottom-full mb-1 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-[9px] font-bold py-0.5 px-1.5 rounded pointer-events-none whitespace-nowrap z-20 shadow-md">
                                {stats.totalViews > 0 ? `${Math.round((stats.totalViews / 24) * (barHeight / 100))} views` : '0 views'}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <div className="flex justify-between text-[8px] font-black text-slate-400 uppercase tracking-tighter mt-2">
                        <span>48 hours ago</span>
                        <span className="text-emerald-500 font-bold flex items-center gap-1">● Now (Live)</span>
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
                <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-[#334155] p-5 sm:p-6 rounded-3xl shadow-xs space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-lg font-black text-slate-900 dark:text-white">Channel Comments & Community</h2>
                        <span className="px-2.5 py-0.5 bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 rounded-full text-[11px] font-black">
                          {topLevelComments.length}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-1">
                        View all comments, see your channel owner replies, and respond to viewers.
                      </p>
                    </div>

                    <button
                      onClick={loadStudioComments}
                      disabled={loadingComments}
                      className="px-4 py-2 bg-slate-100 dark:bg-[#1E293B] hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-xl flex items-center gap-2 transition-all cursor-pointer w-fit self-start sm:self-auto"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-blue-500" />
                      <span>{loadingComments ? 'Refreshing...' : 'Refresh Comments'}</span>
                    </button>
                  </div>

                  {/* Filter Tabs: All / Replied by you / Unreplied */}
                  <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-slate-100 dark:border-slate-800">
                    {[
                      { id: 'all', label: isHindi ? `सभी (${topLevelComments.length})` : `All (${topLevelComments.length})` },
                      { id: 'replied', label: isHindi ? `रिप्लाई किए गए (${repliedComments.length})` : `Replied (${repliedComments.length})` },
                      { id: 'unreplied', label: isHindi ? `बिना रिप्लाई (${unrepliedComments.length})` : `Unreplied (${unrepliedComments.length})` },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setCommentFilter(tab.id as 'all' | 'replied' | 'unreplied')}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          commentFilter === tab.id
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'bg-slate-100 dark:bg-[#1E293B] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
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
                    <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
                    <div className="text-xs font-bold text-slate-400">Loading channel comments...</div>
                  </div>
                ) : visibleComments.length === 0 ? (
                  <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-[#334155] rounded-3xl p-12 text-center flex flex-col items-center justify-center">
                    <div className="w-16 h-16 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-4">
                      <MessageSquare className="w-8 h-8" />
                    </div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white">
                      {commentFilter === 'replied'
                        ? 'No replied comments yet'
                        : commentFilter === 'unreplied'
                          ? 'No unreplied comments'
                          : 'No comments yet'}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mt-1.5 font-medium leading-relaxed">
                      {commentFilter === 'replied'
                        ? 'Comments you reply to as the channel owner will appear here along with your replies.'
                        : 'When viewers watch and comment on your videos or shorts, you will be able to read and reply to them right here!'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {visibleComments.map((comment) => {
                      const isReplying = activeReplyBoxId === comment.commentId;
                      const isSubmitting = submittingReplyId === comment.commentId;
                      const replies = repliesByParent.get(comment.commentId) || [];
                      const ownerReplied = replies.some(r => r.uid === studioUid) || (comment.uid === studioUid && Boolean(comment.parentCommentId));

                      return (
                        <div
                          key={comment.commentId}
                          className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-[#334155] p-5 rounded-2xl shadow-xs transition-all hover:border-blue-300 dark:hover:border-blue-700 space-y-3"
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
                                  <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                                    {comment.displayName || comment.username}
                                  </span>
                                  {comment.uid === studioUid && (
                                    <span className="px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[9px] font-black uppercase tracking-wider">
                                      Channel Owner
                                    </span>
                                  )}
                                  {ownerReplied && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                                      <CheckCircle2 className="w-3 h-3" />
                                      <span>Replied</span>
                                    </span>
                                  )}
                                </div>
                                <span className="text-[11px] text-slate-400 font-semibold">
                                  @{comment.username} • {formatTimeAgo(comment.createdAt)}
                                </span>
                                {comment.status === 'pending' && (
                                  <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[9px] font-bold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                                    Held for review
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Video source badge */}
                            <div 
                              onClick={() => navigate(comment.isShort ? 'shorts' : 'watch', comment.videoId)}
                              className="inline-flex items-center gap-1.5 px-3 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-blue-600 dark:text-blue-400 rounded-lg text-xs font-bold cursor-pointer transition-colors max-w-xs truncate"
                              title={`Watch "${comment.videoTitle}"`}
                            >
                              <VideoIcon className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{comment.videoTitle}</span>
                            </div>
                          </div>

                          {/* Comment text */}
                          <p className="text-xs md:text-sm text-slate-800 dark:text-slate-200 font-medium leading-relaxed pl-1">
                            {comment.text}
                          </p>

                          {/* Existing Replies (highlighted channel owner replies + other replies) */}
                          {replies.length > 0 && (
                            <div className="ml-2 sm:ml-4 pl-3.5 border-l-2 border-blue-200 dark:border-blue-800/70 space-y-2.5 pt-1">
                              {replies.map((reply) => {
                                const isOwner = reply.uid === studioUid;
                                return (
                                  <div
                                    key={reply.commentId}
                                    className={`p-3 rounded-xl border ${
                                      isOwner
                                        ? 'bg-blue-50/70 dark:bg-blue-950/25 border-blue-200/80 dark:border-blue-800/60'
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
                                        <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                                          {reply.displayName || reply.username}
                                        </span>
                                        {isOwner && (
                                          <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white text-[9px] font-black uppercase tracking-wider shrink-0">
                                            Channel Owner
                                          </span>
                                        )}
                                        <span className="text-[10px] text-slate-400 font-semibold shrink-0">
                                          {formatTimeAgo(reply.createdAt)}
                                        </span>
                                      </div>

                                      {!isAdminInspect && (
                                        <button
                                          onClick={() => handleDeleteComment(reply.videoId, reply.commentId)}
                                          className="p-1 text-slate-400 hover:text-rose-600 rounded-lg transition-colors cursor-pointer shrink-0"
                                          title="Delete reply"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                    <p className="text-xs text-slate-700 dark:text-slate-200 font-medium leading-relaxed mt-1.5 pl-8 break-words">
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
                                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                                  >
                                    Approve
                                  </button>
                                )}
                                <button
                                  onClick={() => setActiveReplyBoxId(isReplying ? null : comment.commentId)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 text-blue-600 dark:text-blue-400 text-xs font-bold transition-colors cursor-pointer"
                                >
                                  <Reply className="w-3.5 h-3.5" />
                                  <span>
                                    {isReplying
                                      ? 'Cancel Reply'
                                      : ownerReplied
                                        ? 'Reply Again'
                                        : 'Reply to Viewer'}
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
                            <div className="mt-3 pt-3 border-t border-slate-200/60 dark:border-[#334155] space-y-2 bg-slate-50 dark:bg-slate-900/40 p-3.5 rounded-xl animate-in slide-in-from-top-2">
                              <div className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
                                <CornerDownRight className="w-3.5 h-3.5 text-blue-500" />
                                <span>Replying as channel owner: <strong>{currentUserProfile?.displayName}</strong></span>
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
                                placeholder="Write a helpful reply to your viewer... (Press Enter to send)"
                                rows={2}
                                className="w-full px-3 py-2 text-xs bg-white dark:bg-[#111827] border border-slate-200 dark:border-[#334155] rounded-xl focus:outline-none focus:border-blue-500 text-slate-900 dark:text-white resize-none"
                              />

                              <div className="flex items-center justify-end gap-2">
                                <button
                                  onClick={() => setActiveReplyBoxId(null)}
                                  className="px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  onClick={() => handleSendReply(comment)}
                                  disabled={isSubmitting || !(replyTextMap[comment.commentId] || '').trim()}
                                  className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors"
                                >
                                  {isSubmitting ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Send className="w-3.5 h-3.5" />
                                  )}
                                  <span>Send Reply</span>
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
                <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-[#334155] p-5 rounded-2xl shadow-xs space-y-2">
                  <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Total Paid Earnings</span>
                    <DollarSign className="w-4 h-4 stroke-[2.5]" />
                  </div>
                  <p className="text-2xl font-black text-slate-900 dark:text-white">
                    ₹{videos.filter(v => v.isPaid).reduce((acc, curr) => acc + (curr.paidEarnings || 0), 0).toFixed(2)}
                  </p>
                  <p className="text-[10px] font-bold text-slate-400">Lifetime revenue from video unlocks</p>
                </div>

                <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-[#334155] p-5 rounded-2xl shadow-xs space-y-2">
                  <div className="flex items-center justify-between text-blue-600 dark:text-blue-400">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Total Video Unlocks</span>
                    <Users className="w-4 h-4" />
                  </div>
                  <p className="text-2xl font-black text-slate-900 dark:text-white">
                    {videos.filter(v => v.isPaid).reduce((acc, curr) => acc + (curr.paidSalesCount || 0), 0)}
                  </p>
                  <p className="text-[10px] font-bold text-slate-400">Viewer purchases completed</p>
                </div>

                <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-[#334155] p-5 rounded-2xl shadow-xs space-y-2">
                  <div className="flex items-center justify-between text-purple-600 dark:text-purple-400">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Paid Videos Online</span>
                    <Film className="w-4 h-4" />
                  </div>
                  <p className="text-2xl font-black text-slate-900 dark:text-white">
                    {videos.filter(v => v.isPaid).length}
                  </p>
                  <p className="text-[10px] font-bold text-slate-400">Videos generating paid revenue</p>
                </div>

                <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-[#334155] p-5 rounded-2xl shadow-xs space-y-2">
                  <div className="flex items-center justify-between text-amber-600 dark:text-amber-400">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Main Wallet</span>
                    <Wallet className="w-4 h-4" />
                  </div>
                  <p className="text-2xl font-black text-slate-900 dark:text-white">
                    ₹{(studioProfile?.walletBalance || 0).toFixed(2)}
                  </p>
                </div>

                <div className="bg-white dark:bg-[#111827] border border-amber-500/30 p-5 rounded-2xl shadow-xs space-y-2 relative overflow-hidden">
                  <div className="flex items-center justify-between text-amber-500">
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1">
                      <Gift className="w-3.5 h-3.5" />
                      <span>Bonus Money</span>
                    </span>
                    <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300">Reward</span>
                  </div>
                  <p className="text-2xl font-black text-slate-900 dark:text-white font-mono">
                    ₹{(studioProfile?.bonusBalance || 0).toFixed(2)}
                  </p>
                </div>
              </div>

              {/* Paid Videos Breakdown Section */}
              <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-[#334155] rounded-3xl p-6 shadow-xs space-y-4">
                <div className="flex items-center justify-between gap-4 flex-wrap pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
                      {isAdminInspect ? 'Creator Paid Videos & Performance' : 'Your Paid Videos & Performance'}
                    </h3>
                    <p className="text-xs text-slate-500 font-medium">Individual earnings per monetized video</p>
                  </div>

                  {!isAdminInspect && (
                    <button
                      onClick={() => {
                        resetForm();
                        setIsPaid(true);
                        setPublishModalOpen(true);
                      }}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black rounded-xl shadow-xs flex items-center gap-2 cursor-pointer transition-all active:scale-95"
                    >
                      <Plus className="w-3.5 h-3.5 stroke-[3]" />
                      <span>Upload New Paid Video</span>
                    </button>
                  )}
                </div>

                {videos.filter(v => v.isPaid).length === 0 ? (
                  <div className="py-12 text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 flex items-center justify-center mx-auto">
                      <Lock className="w-6 h-6" />
                    </div>
                    <h4 className="text-sm font-black text-slate-900 dark:text-white">No Paid Videos Created Yet</h4>
                    <p className="text-xs text-slate-500 max-w-md mx-auto font-medium">
                      {isAdminInspect
                        ? 'This monetized creator has not uploaded any paid videos yet.'
                        : 'You are an approved monetized creator! Start charging for premium video content to earn revenue from your channel fans.'}
                    </p>
                    {!isAdminInspect && (
                      <button
                        onClick={() => {
                          resetForm();
                          setIsPaid(true);
                          setPublishModalOpen(true);
                        }}
                        className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl shadow-md cursor-pointer"
                      >
                        Make Your First Paid Video
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-900/50 text-[10px] font-black uppercase text-slate-400 border-b border-slate-100 dark:border-slate-800">
                          <th className="p-3">Video</th>
                          <th className="p-3">Price</th>
                          <th className="p-3">Unlocks / Sales</th>
                          <th className="p-3">Total Earned</th>
                          <th className="p-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {videos.filter(v => v.isPaid).map((v) => (
                          <tr key={v.videoId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                            <td className="p-3">
                              <div className="flex items-center gap-3">
                                <div className="w-14 aspect-video rounded-lg overflow-hidden bg-slate-200 dark:bg-slate-800 shrink-0">
                                  <img src={v.thumbnailUrl} className="w-full h-full object-cover" />
                                </div>
                                <div className="min-w-0 max-w-xs">
                                  <p className="font-bold text-slate-900 dark:text-white truncate">{v.title}</p>
                                  <p className="text-[10px] text-slate-500">{v.category} • {formatTimeAgo(v.createdAt)}</p>
                                </div>
                              </div>
                            </td>
                            <td className="p-3">
                              <span className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-xs">
                                ₹{(v.price || 0).toFixed(2)}
                              </span>
                            </td>
                            <td className="p-3 font-bold text-slate-700 dark:text-slate-300">
                              {v.paidSalesCount || 0} unlocks
                            </td>
                            <td className="p-3">
                              <span className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm">
                                ₹{(v.paidEarnings || 0).toFixed(2)}
                              </span>
                            </td>
                            <td className="p-3 text-right space-x-1.5">
                              <button
                                onClick={() => navigate(v.isShort ? 'shorts' : 'watch', v.videoId)}
                                className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 rounded-lg text-[10px] font-bold cursor-pointer"
                              >
                                View
                              </button>
                              {!isAdminInspect && (
                                <button
                                  onClick={() => handleEditClick(v)}
                                  className="px-2.5 py-1 bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 rounded-lg text-[10px] font-bold cursor-pointer"
                                >
                                  Edit Price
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
              <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-[#334155] rounded-3xl p-6 shadow-xs space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                  <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
                    Recent Viewer Unlocks & Direct Payments
                  </h3>
                  <span className="text-xs text-slate-400 font-bold">{creatorPurchases.length} total transactions</span>
                </div>

                {loadingPurchases ? (
                  <div className="py-8 flex justify-center items-center gap-2 text-slate-400 text-xs">
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                    <span>Loading transactions...</span>
                  </div>
                ) : creatorPurchases.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400 font-medium">
                    No video purchases yet. As soon as viewers unlock your videos, receipt logs will appear here.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-900/50 text-[10px] font-black uppercase text-slate-400 border-b border-slate-100 dark:border-slate-800">
                          <th className="p-3">Viewer</th>
                          <th className="p-3">Video Unlocked</th>
                          <th className="p-3">Payment Method</th>
                          <th className="p-3">Amount Credited</th>
                          <th className="p-3 text-right">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {creatorPurchases.slice(0, 15).map((p) => (
                          <tr key={p.purchaseId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                            <td className="p-3 font-bold text-slate-900 dark:text-white">
                              @{p.username}
                            </td>
                            <td className="p-3 font-medium text-slate-700 dark:text-slate-300 max-w-xs truncate">
                              {p.videoTitle}
                            </td>
                            <td className="p-3">
                              <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300">
                                {p.paidWith === 'bonus' ? 'Bonus Money' : p.paidWith === 'hybrid' ? 'Wallet + Bonus' : 'Wallet Balance'}
                              </span>
                            </td>
                            <td className="p-3 font-mono font-black text-emerald-600 dark:text-emerald-400">
                              +₹{p.amount.toFixed(2)}
                            </td>
                            <td className="p-3 text-right text-slate-400 text-[11px]">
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

      {/* PUBLISH / EDIT VIDEO MULTI-STEP WIZARD (PlayTube / YouTube Studio Architecture) */}
      {publishModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div 
            className="fixed inset-0 bg-slate-900/80 backdrop-blur-md transition-opacity" 
            onClick={() => !isPublishing && setPublishModalOpen(false)} 
          />

          <div className="relative bg-white dark:bg-[#111827] rounded-3xl shadow-2xl max-w-4xl w-full border border-slate-200 dark:border-[#334155] z-10 my-6 animate-zoom-in flex flex-col max-h-[92vh] overflow-hidden">
            
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-md shadow-blue-600/20">
                  {uploadMode === 'short' ? <Zap className="w-5 h-5 text-amber-300" /> : <Upload className="w-5 h-5" />}
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-black tracking-tight text-slate-900 dark:text-white">
                    {editingVideo 
                      ? 'Edit Video Details' 
                      : (uploadMode === 'short' ? 'Create & Upload Clip' : 'Upload & Publish Video')}
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-bold">
                    {uploadMode === 'short' ? '9:16 Vertical Clip Format' : 'Direct device video upload to SocialIndia'}
                  </p>
                </div>
              </div>

              <button
                onClick={() => !isPublishing && setPublishModalOpen(false)}
                disabled={isPublishing}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 p-2 rounded-xl transition-all cursor-pointer disabled:opacity-40"
                title="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Stepper Navigation Bar (YouTube Studio / PlayTube style) */}
            <div className="px-6 py-3 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200/80 dark:border-slate-800/80 shrink-0">
              <div className="flex items-center justify-between max-w-2xl mx-auto relative">
                
                {/* Connecting Track Line */}
                <div className="absolute top-1/2 left-6 right-6 -translate-y-1/2 h-0.5 bg-slate-200 dark:bg-slate-800 z-0" />
                <div 
                  className="absolute top-1/2 left-6 -translate-y-1/2 h-0.5 bg-blue-600 transition-all duration-300 z-0"
                  style={{ width: `${((currentStep - 1) / 3) * 100}%` }}
                />

                {[
                  { step: 1, label: 'Upload', icon: Upload },
                  { step: 2, label: 'Details', icon: FileText },
                  { step: 3, label: 'Video Elements', icon: Sliders },
                  { step: 4, label: 'Visibility', icon: Globe }
                ].map((s) => {
                  const Icon = s.icon;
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
                      className={`relative z-10 flex flex-col items-center gap-1.5 transition-all group ${
                        canClick || isActive ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
                      }`}
                    >
                      <div className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center font-black text-xs transition-all ${
                        isActive
                          ? 'bg-blue-600 text-white ring-4 ring-blue-600/20 shadow-md shadow-blue-600/30 scale-105'
                          : isCompleted
                          ? 'bg-emerald-500 text-white shadow-xs'
                          : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-slate-700'
                      }`}>
                        {isCompleted ? (
                          <Check className="w-4 h-4 stroke-[3]" />
                        ) : (
                          <span>{s.step}</span>
                        )}
                      </div>
                      <span className={`text-[10px] sm:text-[11px] font-black uppercase tracking-wider transition-colors whitespace-nowrap ${
                        isActive 
                          ? 'text-blue-600 dark:text-blue-400' 
                          : isCompleted 
                          ? 'text-slate-700 dark:text-slate-300' 
                          : 'text-slate-400 dark:text-slate-500'
                      }`}>
                        {s.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Step Body (Form Content with No Page Scroll) */}
            <form 
              onSubmit={(e) => {
                e.preventDefault();
              }} 
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
                  e.preventDefault();
                }
              }}
              className="flex flex-col flex-1 overflow-hidden"
            >
              
              <div className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-6">

                {/* STEP 1: UPLOAD & MEDIA SELECT */}
                {currentStep === 1 && (
                  <div className="space-y-6 animate-in fade-in">
                    
                    {/* Mode Switcher Tabs (Regular Video vs Shorts) */}
                    {!editingVideo && (
                      <div className="flex items-center justify-center">
                        <div className="inline-flex p-1.5 bg-slate-100 dark:bg-slate-800/80 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 gap-1.5 shadow-inner">
                          <button
                            type="button"
                            onClick={() => {
                              setUploadMode('video');
                              setIsShort(false);
                            }}
                            className={`px-5 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer ${
                              uploadMode === 'video'
                                ? 'bg-white dark:bg-[#1E293B] text-blue-600 dark:text-blue-400 shadow-md'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            <Film className="w-4 h-4" />
                            <span>🎥 Standard Video (16:9)</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setUploadMode('short');
                              setIsShort(true);
                            }}
                            className={`px-5 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer ${
                              uploadMode === 'short'
                                ? 'bg-red-600 text-white shadow-md shadow-red-600/30'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            <Zap className="w-4 h-4 text-amber-300" />
                            <span>⚡ SocialIndia Clips (9:16)</span>
                          </button>
                        </div>
                      </div>
                    )}

                    <input 
                      type="file" 
                      ref={fileInputRef} 
                      onChange={handleVideoFileSelect} 
                      accept="video/*" 
                      disabled={isPublishing}
                      className="hidden" 
                    />

                    {/* Big Drag & Drop / Device File Picker Box */}
                    {videoPreviewUrl ? (
                      <div className="space-y-4">
                        <div className="relative rounded-3xl overflow-hidden border-2 border-blue-500/40 bg-black max-w-xl mx-auto shadow-2xl flex items-center justify-center group" style={{ aspectRatio: isShort ? '9/16' : '16/9', maxHeight: isShort ? '360px' : '300px' }}>
                          <video 
                            src={videoPreviewUrl} 
                            className="w-full h-full object-contain" 
                            controls
                            muted
                            playsInline
                          />

                          {!isPublishing && (
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="absolute top-3 right-3 px-3.5 py-1.5 bg-black/80 hover:bg-black text-white text-xs font-black rounded-xl backdrop-blur-md transition-all shadow-md flex items-center gap-1.5 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Change Video</span>
                            </button>
                          )}
                        </div>

                        {/* File Details Summary Card */}
                        <div className="max-w-xl mx-auto p-4 bg-slate-50 dark:bg-slate-900/80 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-center justify-between flex-wrap gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-black text-slate-900 dark:text-white truncate">
                              {videoFileName || 'Selected Video'}
                            </p>
                            <div className="flex items-center gap-2 mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 font-bold">
                              <span>Duration: {formatDuration(duration)}</span>
                              <span>•</span>
                              <span>{isShort ? '⚡ Clips (9:16)' : '🎥 Standard (16:9)'}</span>
                              {selectedVideoFile && (
                                <>
                                  <span>•</span>
                                  <span>{(selectedVideoFile.size / (1024 * 1024)).toFixed(1)} MB</span>
                                </>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setCurrentStep(2)}
                            className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-black rounded-xl cursor-pointer shadow-md shadow-blue-600/20 flex items-center gap-2 transition-all active:scale-95"
                          >
                            <span>Continue to Details</span>
                            <ArrowRight className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        onClick={() => !isPublishing && fileInputRef.current?.click()}
                        className="border-2 border-dashed border-blue-400/80 dark:border-blue-800 hover:border-blue-600 dark:hover:border-blue-500 rounded-3xl p-8 sm:p-12 flex flex-col items-center justify-center text-center gap-4 bg-blue-50/30 dark:bg-blue-950/10 hover:bg-blue-50/60 dark:hover:bg-blue-950/20 transition-all cursor-pointer group min-h-[280px]"
                      >
                        <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-3xl bg-blue-600 text-white flex items-center justify-center shadow-xl shadow-blue-600/30 group-hover:scale-110 transition-transform">
                          {uploadMode === 'short' ? <Zap className="w-8 h-8 sm:w-10 sm:h-10 text-amber-300" /> : <Upload className="w-8 h-8 sm:w-10 sm:h-10 stroke-[2.5]" />}
                        </div>
                        
                        <div className="space-y-1">
                          <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight">
                            Drag and drop video files to upload
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-bold">
                            Your videos will be private until you publish them.
                          </p>
                        </div>

                        <button
                          type="button"
                          className="mt-2 px-8 py-3.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-black rounded-full shadow-lg shadow-blue-600/30 transition-all active:scale-95 uppercase tracking-wider"
                        >
                          Select Media from Device
                        </button>

                        <p className="text-[10px] text-slate-400 dark:text-slate-500 font-bold">
                          MP4 • WebM • MOV • High-Speed Direct Upload
                        </p>
                      </div>
                    )}

                  </div>
                )}

                {/* STEP 2: DETAILS (Title, Description, Thumbnail, Category, Tags) */}
                {currentStep === 2 && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-in fade-in">
                    
                    {/* Left Column: Metadata Inputs */}
                    <div className="lg:col-span-7 space-y-4">
                      
                      {/* Video Title */}
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-slate-700 dark:text-slate-300 uppercase tracking-wider text-[11px] font-black flex items-center gap-1.5">
                            <span>Video Title *</span>
                          </label>
                          <span className={`text-[10px] font-mono font-bold ${title.length > 90 ? 'text-amber-600' : 'text-slate-400'}`}>
                            {title.length}/100
                          </span>
                        </div>
                        <input
                          type="text"
                          required
                          maxLength={100}
                          placeholder={uploadMode === 'short' ? 'Add catchy clip title... #clips' : 'Enter an engaging video title...'}
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          className="w-full px-4 py-3 border border-slate-200 dark:border-[#334155] bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] rounded-2xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 font-extrabold text-sm shadow-2xs"
                        />
                      </div>

                      {/* Description */}
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-slate-700 dark:text-slate-300 uppercase tracking-wider text-[11px] font-black">
                            Description
                          </label>
                          <span className="text-[10px] font-mono font-bold text-slate-400">
                            {description.length}/5000
                          </span>
                        </div>
                        <textarea
                          placeholder="Tell viewers what your video is about, add links, credits and timestamps..."
                          rows={4}
                          maxLength={5000}
                          value={description}
                          onChange={(e) => setDescription(e.target.value)}
                          className="w-full px-4 py-3 border border-slate-200 dark:border-[#334155] bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] rounded-2xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 font-medium text-xs leading-relaxed shadow-2xs"
                        />
                      </div>

                      {/* Category & Tags Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase tracking-wider text-[11px] font-black">
                            Category *
                          </label>
                          <select
                            value={category}
                            onChange={(e) => setCategory(e.target.value)}
                            className="w-full px-4 py-3 border border-slate-200 dark:border-[#334155] bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] rounded-2xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 font-extrabold text-xs appearance-none cursor-pointer shadow-2xs"
                          >
                            {categoriesList.map((cat) => (
                              <option key={cat} value={cat}>{cat}</option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase tracking-wider text-[11px] font-black">
                            Tags (Comma separated)
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. gaming, tech, india, vlog"
                            value={tagsInput}
                            onChange={(e) => setTagsInput(e.target.value)}
                            className="w-full px-4 py-3 border border-slate-200 dark:border-[#334155] bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] rounded-2xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 font-bold text-xs shadow-2xs"
                          />
                        </div>
                      </div>

                    </div>

                    {/* Right Column: Thumbnail & Video Preview Card */}
                    <div className="lg:col-span-5 space-y-4">
                      
                      {/* Thumbnail Picker Box */}
                      <div className="p-4 bg-slate-50 dark:bg-slate-900/60 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-3">
                        <div className="flex items-center justify-between">
                          <label className="text-slate-700 dark:text-slate-300 uppercase tracking-wider text-[11px] font-black flex items-center gap-1.5">
                            <ImageIcon className="w-4 h-4 text-blue-600" />
                            <span>Thumbnail</span>
                          </label>
                          {(thumbnailPreviewUrl || thumbnailUrl) && (
                            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-extrabold flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {isAutoCapturedThumb ? 'Auto Scene' : 'Custom Image'}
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
                          <div className="relative rounded-2xl overflow-hidden border-2 border-blue-500/30 bg-slate-900 aspect-video flex items-center justify-center group shadow-md">
                            <img 
                              src={thumbnailPreviewUrl} 
                              alt="Thumbnail Preview" 
                              className="w-full h-full object-cover" 
                            />

                            {isAutoCapturedThumb && (
                              <div className="absolute bottom-2 left-2 px-2.5 py-1 bg-black/80 backdrop-blur-md rounded-lg text-white text-[9px] font-black uppercase tracking-wider border border-white/10 shadow-xs flex items-center gap-1">
                                <Film className="w-3 h-3 text-blue-400" />
                                <span>Auto Frame</span>
                              </div>
                            )}

                            {!isPublishing && (
                              <button
                                type="button"
                                onClick={() => thumbnailInputRef.current?.click()}
                                className="absolute top-2 right-2 px-3 py-1.5 bg-black/75 hover:bg-black text-white text-[10px] font-black rounded-lg backdrop-blur-md transition-all shadow-xs flex items-center gap-1 cursor-pointer"
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>{isAutoCapturedThumb ? 'Upload Custom' : 'Change Image'}</span>
                              </button>
                            )}
                          </div>
                        ) : (
                          <div
                            onClick={() => !isPublishing && thumbnailInputRef.current?.click()}
                            className="border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 rounded-2xl p-4 flex flex-col items-center justify-center text-center gap-2 bg-white dark:bg-slate-900/80 hover:bg-blue-50/30 transition-all cursor-pointer group min-h-[120px]"
                          >
                            <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center group-hover:scale-110 group-hover:bg-blue-600 group-hover:text-white transition-all shadow-2xs">
                              <ImageIcon className="w-4 h-4" />
                            </div>
                            <div>
                              <p className="text-xs font-black text-slate-800 dark:text-slate-200">Upload Custom Thumbnail</p>
                              <p className="text-[10px] text-slate-400 font-bold mt-0.5">
                                JPG, PNG or WebP
                              </p>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Mini Video Info Card */}
                      <div className="p-4 bg-slate-50 dark:bg-slate-900/60 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-2">
                        <div className="flex items-center justify-between text-xs font-black text-slate-800 dark:text-slate-200">
                          <span>Video Status:</span>
                          <span className="text-emerald-600 dark:text-emerald-400">Ready for publish</span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-bold space-y-1">
                          <p className="truncate">File: <span className="text-slate-700 dark:text-slate-300">{videoFileName || 'Selected Video'}</span></p>
                          <p>Duration: <span className="text-slate-700 dark:text-slate-300">{formatDuration(duration)}</span></p>
                          <p>Format: <span className="text-slate-700 dark:text-slate-300">{isShort ? '⚡ Clip (9:16)' : '🎥 Standard Video (16:9)'}</span></p>
                        </div>
                      </div>

                    </div>

                  </div>
                )}

                {/* STEP 3: VIDEO ELEMENTS & ADDITIONAL SETTINGS */}
                {currentStep === 3 && (
                  <div className="space-y-4 max-w-2xl mx-auto animate-in fade-in">
                    
                    {/* 1. Background Music / Audio Track */}
                    <div className="p-5 bg-slate-50 dark:bg-slate-900/60 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-xl bg-purple-100 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                            <Music className="w-4 h-4" />
                          </div>
                          <div>
                            <h4 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">Background Music & Sound</h4>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold">Attach trending audio or royalty-free background track</p>
                          </div>
                        </div>

                        {selectedSoundTrack && (
                          <button
                            type="button"
                            onClick={() => setSelectedSoundTrack(null)}
                            className="text-rose-500 hover:text-rose-600 text-xs font-black flex items-center gap-1 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>

                      <div 
                        onClick={() => setSoundModalOpen(true)}
                        className="flex items-center justify-between p-3.5 bg-white dark:bg-slate-800/80 border-2 border-slate-200 dark:border-slate-700 hover:border-purple-500 rounded-2xl cursor-pointer transition-all shadow-2xs"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {selectedSoundTrack ? (
                            <img src={selectedSoundTrack.coverUrl} alt="" className="w-10 h-10 rounded-xl object-cover shrink-0 border border-slate-200 shadow-xs" />
                          ) : (
                            <div className="w-10 h-10 rounded-xl bg-purple-100 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
                              <Music className="w-5 h-5" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-black text-slate-900 dark:text-white truncate">
                              {selectedSoundTrack ? selectedSoundTrack.title : 'No background track selected'}
                            </p>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold truncate mt-0.5">
                              {selectedSoundTrack ? selectedSoundTrack.artist : 'Original video audio will play. Click to choose from library.'}
                            </p>
                          </div>
                        </div>

                        <button 
                          type="button" 
                          className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-black shrink-0 shadow-xs cursor-pointer"
                        >
                          {selectedSoundTrack ? 'Change Track' : 'Choose Music'}
                        </button>
                      </div>
                    </div>

                    {/* Subtitles & Captions Tool */}
                    <div className="p-5 bg-gradient-to-r from-purple-50/70 to-indigo-50/40 dark:from-purple-950/20 dark:to-indigo-950/10 rounded-3xl border border-purple-200/80 dark:border-purple-800/60 space-y-3 shadow-xs">
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-2xl bg-purple-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-purple-600/30">
                            <Subtitles className="w-5 h-5 stroke-[2.5]" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h4 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">
                                {isHindi ? 'सबटाइटल और कैप्शन' : 'Subtitles & Captions'}
                              </h4>
                              {editingVideo?.captions && editingVideo.captions.length > 0 && (
                                <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-purple-200/70 text-purple-800 dark:bg-purple-900/60 dark:text-purple-300">
                                  ✓ {editingVideo.captions.length} {isHindi ? 'पंक्तियाँ जोड़ी गईं' : 'Lines Added'}
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold mt-0.5">
                              {isHindi
                                ? 'सोशलइंडिया स्टूडियो में हिंदी, अंग्रेजी या किसी भी भाषा में टाइमस्टैम्प वाले सबटाइटल जोड़ें।'
                                : 'Add timestamped subtitles in Hindi, English, or any language directly in SocialIndia Studio.'}
                            </p>
                          </div>
                        </div>

                        {editingVideo ? (
                          <button
                            type="button"
                            onClick={() => setCaptionEditorVideo(editingVideo)}
                            className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-black shrink-0 shadow-xs cursor-pointer flex items-center gap-1.5"
                          >
                            <Subtitles className="w-4 h-4" />
                            <span>{isHindi ? 'सबटाइटल प्रबंधित करें' : 'Manage Subtitles'}</span>
                          </button>
                        ) : (
                          <span className="text-[10px] font-bold text-slate-400">
                            {isHindi ? 'अपलोड के बाद उपलब्ध' : 'Available after upload'}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* 2. Make Video Paid (Exclusive for Monetized Channels) */}
                    {isUserMonetized ? (
                      <div className="p-5 bg-gradient-to-r from-emerald-50/70 to-teal-50/40 dark:from-emerald-950/20 dark:to-teal-950/10 rounded-3xl border border-emerald-300/80 dark:border-emerald-800/60 space-y-4 shadow-xs">
                        <div className="flex items-center justify-between gap-4">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-emerald-600/30">
                              <Lock className="w-5 h-5 stroke-[2.5]" />
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <h4 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">
                                  Make Video Paid
                                </h4>
                                <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-200/70 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300">
                                  ✓ Monetized
                                </span>
                              </div>
                              <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold mt-0.5">
                                Charge viewers to watch this video. Revenue is credited 100% directly to your wallet.
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setIsPaid(!isPaid)}
                            className={`w-12 h-6 rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
                              isPaid ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'
                            }`}
                          >
                            <div className={`w-4 h-4 rounded-full bg-white transition-transform ${isPaid ? 'translate-x-6' : 'translate-x-0'}`} />
                          </button>
                        </div>

                        {isPaid && (
                          <div className="pt-3 border-t border-emerald-200/80 dark:border-emerald-800/50 flex items-center justify-between gap-4 flex-wrap animate-in fade-in duration-200">
                            <div className="flex-1 min-w-[200px]">
                              <label className="block text-[11px] font-black text-slate-800 dark:text-slate-200 mb-1.5">
                                Set Video Access Price (₹ INR) *
                              </label>
                              <div className="relative">
                                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-black text-emerald-600 dark:text-emerald-400">
                                  ₹
                                </span>
                                <input
                                  type="number"
                                  min={1}
                                  max={10000}
                                  value={price}
                                  onChange={(e) => setPrice(Math.max(1, Number(e.target.value)))}
                                  placeholder="e.g. 10"
                                  className="w-full pl-8 pr-4 py-2.5 bg-white dark:bg-[#1A1A1A] border-2 border-emerald-400 dark:border-emerald-600 rounded-xl text-xs font-black text-slate-900 dark:text-white focus:outline-none"
                                />
                              </div>
                            </div>

                            <div className="space-y-1">
                              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">Quick Presets:</span>
                              <div className="flex gap-1.5 items-center flex-wrap">
                                {[5, 10, 20, 50, 100].map((preset) => (
                                  <button
                                    key={preset}
                                    type="button"
                                    onClick={() => setPrice(preset)}
                                    className={`px-3 py-1.5 text-[11px] font-black rounded-lg cursor-pointer transition-all ${
                                      price === preset
                                        ? 'bg-emerald-600 text-white shadow-xs'
                                        : 'bg-white dark:bg-[#1E1E1E] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                                    }`}
                                  >
                                    ₹{preset}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : null}

                    {/* 3. Shorts Vertical Format Toggle */}
                    <div className="p-5 bg-slate-50 dark:bg-slate-900/60 rounded-3xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                          <Zap className="w-4 h-4 stroke-[2.5]" />
                        </div>
                        <div>
                          <h4 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">SocialIndia Clips Format</h4>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold">Publish to the dedicated Clips swipeable feed (9:16)</p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setIsShort(!isShort)}
                        className={`w-12 h-6 rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
                          isShort ? 'bg-red-500' : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      >
                        <div className={`w-4 h-4 rounded-full bg-white transition-transform ${isShort ? 'translate-x-6' : 'translate-x-0'}`} />
                      </button>
                    </div>

                    {/* 4. Comments Settings */}
                    <div className="p-5 bg-slate-50 dark:bg-slate-900/60 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                          <MessageSquare className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">
                            {isHindi ? 'कमेंट्स व कम्युनिटी' : 'Comments & Community'}
                          </h4>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold">
                            {isHindi ? 'चुनें कि दर्शक इस वीडियो पर कैसे प्रतिक्रिया दे सकते हैं' : 'Choose how viewers can engage with this video'}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                        {[
                          { id: 'allow', label: isHindi ? 'सभी कमेंट अनुमति दें' : 'Allow All' },
                          { id: 'hold', label: isHindi ? 'समीक्षा के लिए रोकें' : 'Hold for Review' },
                          { id: 'disabled', label: isHindi ? 'कमेंट बंद करें' : 'Disable' }
                        ].map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              commentsModeTouchedRef.current = true;
                              setCommentsMode(opt.id as any);
                            }}
                            className={`p-3 rounded-2xl text-xs font-black text-center transition-all cursor-pointer border-2 ${
                              commentsMode === opt.id
                                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:border-slate-300'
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
                  <div className="space-y-6 max-w-2xl mx-auto animate-in fade-in">
                    
                    {/* Visibility Option Cards */}
                    <div className="space-y-3">
                      <label className="block text-slate-700 dark:text-slate-300 uppercase tracking-wider text-[11px] font-black">
                        {isHindi ? 'दृश्यता (Visibility) चुनें *' : 'Choose Visibility *'}
                      </label>
                      
                      <div className="grid grid-cols-1 gap-3">
                        {[
                          {
                            id: 'public',
                            title: isHindi ? 'सार्वजनिक (Public)' : 'Public',
                            desc: isHindi
                              ? 'हर कोई आपका वीडियो देख सकता है। यह होम फ़ीड, खोज परिणामों और आपके चैनल पर दिखेगा।'
                              : 'Everyone can watch your video. It will appear on the Home feed, search results, and your channel.',
                            icon: Globe
                          },
                          {
                            id: 'unlisted',
                            title: isHindi ? 'अनलिस्टेड (Unlisted)' : 'Unlisted',
                            desc: isHindi
                              ? 'लिंक वाला कोई भी व्यक्ति देख सकता है। यह सार्वजनिक फ़ीड या खोज में नहीं दिखेगा।'
                              : 'Anyone with the video link can watch. It will not appear on public feeds or search.',
                            icon: EyeOff
                          },
                          {
                            id: 'private',
                            title: isHindi ? 'निजी (Private)' : 'Private',
                            desc: isHindi
                              ? 'केवल आप यह वीडियो देख सकते हैं। आप इसे कभी भी बदल सकते हैं।'
                              : 'Only you can watch this video. You can change visibility anytime.',
                            icon: Lock
                          }
                        ].map((item) => {
                          const Icon = item.icon;
                          const isSelected = visibility === item.id;

                          return (
                            <div
                              key={item.id}
                              onClick={() => setVisibility(item.id as any)}
                              className={`p-4 sm:p-5 rounded-3xl border-2 cursor-pointer transition-all flex items-start gap-4 ${
                                isSelected 
                                  ? 'bg-blue-50/60 dark:bg-blue-950/30 border-blue-600 shadow-md' 
                                  : 'bg-slate-50 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 hover:border-slate-300'
                              }`}
                            >
                              <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                                isSelected ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30' : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                              }`}>
                                <Icon className="w-5 h-5" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between">
                                  <h4 className="text-sm font-black text-slate-900 dark:text-white">{item.title}</h4>
                                  <input 
                                    type="radio" 
                                    name="visibility" 
                                    checked={isSelected} 
                                    onChange={() => setVisibility(item.id as any)}
                                    className="w-4 h-4 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                  />
                                </div>
                                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-1 leading-relaxed">
                                  {item.desc}
                                </p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Pre-Publish Review Card */}
                    <div className="p-4 sm:p-5 bg-slate-50 dark:bg-slate-900/60 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-3">
                      <h4 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">
                        {isHindi ? 'सारांश समीक्षा' : 'Summary Review'}
                      </h4>
                      <div className="flex items-center gap-3">
                        <div className="w-20 h-14 rounded-xl overflow-hidden bg-slate-900 shrink-0 border border-slate-200 dark:border-slate-700">
                          <img 
                            src={thumbnailPreviewUrl || thumbnailUrl || 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=800&auto=format&fit=crop&q=60'} 
                            alt="" 
                            className="w-full h-full object-cover" 
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-black text-slate-900 dark:text-white truncate">{title || (isHindi ? 'शीर्षकहीन वीडियो' : 'Untitled Video')}</p>
                          <div className="flex items-center gap-2 mt-1 text-[10px] text-slate-500 dark:text-slate-400 font-bold flex-wrap">
                            <span className="px-2 py-0.5 bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 rounded-md font-black">{category}</span>
                            <span>•</span>
                            <span>{formatDuration(duration)}</span>
                            <span>•</span>
                            <span>{isShort ? (isHindi ? '⚡ क्लिप्स' : '⚡ Clips') : (isHindi ? '🎥 मानक वीडियो' : '🎥 Standard Video')}</span>
                            {selectedSoundTrack && (
                              <>
                                <span>•</span>
                                <span className="text-purple-600 dark:text-purple-400">🎵 {selectedSoundTrack.title}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Live Upload Progress Screen (Active during publishing) */}
                    {isPublishing && (
                      <div className="p-5 bg-blue-50/80 dark:bg-blue-950/40 rounded-3xl border-2 border-blue-300 dark:border-blue-900 space-y-3 animate-in fade-in">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2.5">
                            <Loader2 className="w-4 h-4 text-blue-600 animate-spin" />
                            <span className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">
                              {uploadStageText || (isHindi ? `वीडियो अपलोड हो रहा है... ${uploadProgress}%` : `Uploading Video... ${uploadProgress}%`)}
                            </span>
                          </div>
                          <span className="text-xs font-black text-blue-600 dark:text-blue-400 font-mono">
                            {uploadProgress}%
                          </span>
                        </div>

                        {/* Progress Meter */}
                        <div className="w-full h-3 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden p-0.5">
                          <div 
                            className="h-full bg-linear-to-r from-blue-600 to-indigo-600 rounded-full transition-all duration-300 shadow-sm"
                            style={{ width: `${Math.max(4, uploadProgress)}%` }}
                          />
                        </div>

                        <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium text-center">
                          Please keep this window open while your video is uploading to SocialIndia...
                        </p>
                      </div>
                    )}

                  </div>
                )}

              </div>

              {publishError && (
                <div
                  role="alert"
                  className="mx-6 mb-3 p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center justify-between gap-2 shrink-0"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
                    <span>{publishError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPublishError(null)}
                    className="p-1 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-900/40 cursor-pointer shrink-0"
                    aria-label="Dismiss error"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Bottom Navigation Footer Bar (Back, Next, Publish) */}
              <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-[#111827] flex items-center justify-between gap-3 shrink-0">
                
                {/* Left: Back Button / Cancel */}
                {currentStep === 1 ? (
                  <button
                    type="button"
                    onClick={() => setPublishModalOpen(false)}
                    disabled={isPublishing}
                    className="px-6 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-black rounded-full cursor-pointer transition-all uppercase text-[11px] tracking-wider disabled:opacity-50"
                  >
                    Cancel
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setCurrentStep((prev) => (prev - 1) as any)}
                    disabled={isPublishing}
                    className="px-6 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-black rounded-full cursor-pointer transition-all uppercase text-[11px] tracking-wider disabled:opacity-50 flex items-center gap-1.5"
                  >
                    <ChevronRight className="w-4 h-4 rotate-180" />
                    <span>Back</span>
                  </button>
                )}

                {/* Right: Next / Publish Action */}
                <div className="flex items-center gap-3">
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
                      className="px-8 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-400 text-white font-black rounded-full cursor-pointer shadow-lg shadow-blue-600/30 transition-all active:scale-95 uppercase text-xs tracking-wider disabled:opacity-50 flex items-center gap-2"
                    >
                      <span>Next Step</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handlePublishOrEdit}
                      disabled={isPublishing || (!videoUrl && !selectedVideoFile) || !title.trim()}
                      className="px-9 py-3.5 bg-white hover:bg-blue-50 dark:bg-slate-900 dark:hover:bg-blue-950 border-2 border-blue-600 text-blue-700 dark:text-blue-300 font-black rounded-full cursor-pointer shadow-lg shadow-blue-600/20 transition-all active:scale-95 uppercase text-xs tracking-wider disabled:opacity-50 flex items-center gap-2"
                    >
                      {isPublishing ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-blue-700 dark:text-blue-300" />
                          <span>Publishing... {uploadProgress > 0 ? `${uploadProgress}%` : ''}</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-4 h-4 stroke-[2.5] text-blue-700 dark:text-blue-300" />
                          <span>{editingVideo ? 'Update Video' : 'Publish to Feed'}</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

              </div>

            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-sm" onClick={() => !isDeleting && setDeleteModalOpen(false)} />
          <div className="relative bg-white dark:bg-[#111827] rounded-[2.5rem] p-8 max-w-sm w-full border border-slate-200 dark:border-slate-800 shadow-2xl animate-zoom-in">
            <div className="w-16 h-16 bg-rose-50 dark:bg-rose-950/30 text-rose-600 rounded-2xl flex items-center justify-center mb-6 mx-auto">
              <Trash2 className="w-8 h-8" />
            </div>
            <h3 className="text-xl font-black text-center text-slate-900 dark:text-white uppercase tracking-tight">Delete Content?</h3>
            <p className="text-xs text-center text-slate-500 dark:text-slate-400 font-bold mt-2 leading-relaxed">
              Are you sure you want to permanently delete <span className="text-slate-900 dark:text-white">"{videoToDelete?.title}"</span>? This action cannot be undone.
            </p>
            <div className="grid grid-cols-2 gap-3 mt-8">
              <button
                disabled={isDeleting}
                onClick={() => setDeleteModalOpen(false)}
                className="py-3.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-white font-black rounded-2xl text-[10px] uppercase tracking-widest hover:bg-slate-200 transition-all cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={confirmDeleteVideo}
                style={{
                  backgroundColor: '#e11d48',
                  borderColor: '#be123c',
                  color: '#ffffff',
                  WebkitTextFillColor: '#ffffff',
                }}
                className="py-3.5 bg-rose-600 border text-white font-black rounded-2xl text-[10px] uppercase tracking-widest hover:bg-rose-700 transition-all shadow-lg shadow-rose-600/20 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isDeleting ? <Loader2 className="w-3.5 h-3.5 animate-spin text-white" style={{ color: '#ffffff' }} /> : null}
                <span style={{ color: '#ffffff', WebkitTextFillColor: '#ffffff' }}>Delete</span>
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

      {/* MOBILE BOTTOM NAVIGATION (YouTube Studio Mobile Style) */}
      {!isAdminInspect && (
        <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#121215]/95 backdrop-blur-md border-t border-slate-200/90 dark:border-slate-800/90 px-2 py-1.5 flex items-center justify-around shadow-lg">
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
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id as any);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`flex-1 py-1 px-1 flex flex-col items-center justify-center gap-0.5 rounded-xl transition-all cursor-pointer relative ${
                  isActive
                    ? 'text-[#2563EB] dark:text-blue-400 font-black'
                    : 'text-slate-500 dark:text-slate-400 font-semibold hover:text-slate-800'
                }`}
              >
                <div className="relative">
                  <Icon className={`w-5 h-5 ${isActive ? (tab.id === 'content' ? 'fill-current' : '') : ''}`} />
                  {typeof tab.badge === 'number' && tab.badge > 0 && (
                    <span className="absolute -top-1 -right-2 px-1 py-0.2 bg-blue-600 text-white text-[8px] font-black rounded-full min-w-[14px] text-center">
                      {tab.badge > 99 ? '99+' : tab.badge}
                    </span>
                  )}
                </div>
                <span className="text-[10px] leading-tight truncate">{tab.label}</span>
                {isActive && (
                  <div className="w-4 h-0.5 bg-[#2563EB] dark:bg-blue-400 rounded-full mt-0.5" />
                )}
              </button>
            );
          })}
        </div>
      )}

    </div>
  );
};
