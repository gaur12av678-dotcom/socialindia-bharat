import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { useRouter } from '../hooks/useRouter';
import { adminService } from '../services/adminService';
import { feedbackService, FeedbackEntry } from '../services/feedbackService';
import { User, Video, Report, TrashItem, SoundTrack, VideoPurchase, WithdrawalRequest } from '../types';
import { trashService } from '../services/trashService';
import { soundService } from '../services/soundService';
import { userService } from '../services/userService';
import { paidVideoService } from '../services/paidVideoService';
import { payoutService } from '../services/payoutService';
import { isUserVerified, isUserCurrentlyOnline, formatWhatsAppPresence } from '../utils/userUtils';
import { getUserAppStatus } from '../utils/clientPlatform';
import { resolveUserLocationDisplay } from '../utils/clientLocation';
import { safeCopyToClipboard } from '../utils/safeStorage';
import { 
  Users, 
  Download, 
  Wallet, 
  DollarSign,
  Gift,
  Video as VideoIcon, 
  AlertTriangle, 
  LayoutDashboard, 
  Search, 
  CheckCircle, 
  XCircle, 
  MoreVertical,
  MessageSquare,
  Sparkles,
  ShieldCheck,
  ShieldAlert,
  UserX,
  Eye,
  EyeOff,
  Trash2,
  Edit3,
  ExternalLink,
  ChevronRight,
  TrendingUp,
  BarChart3,
  Cloud,
  Database,
  Save,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Key,
  Folder,
  Server,
  HelpCircle,
  Info,
  Loader2,
  Archive,
  RotateCcw,
  History,
  Calendar,
  FileText,
  Layers,
  Film,
  Zap,
  Check,
  Clock,
  Wrench,
  Megaphone,
  Activity,
  Radio,
  Sliders,
  CheckSquare,
  Music,
  Play,
  Pause,
  Plus,
  X,
  Palette,
  ArrowLeft,
  BookOpen,
  FolderTree,
  Globe,
  Smartphone,
  Map as MapIcon,
  Subtitles,
  MonitorPlay,
  Copy,
  Menu,
  Phone,
  Mail,
  Send,
  Bell,
  MapPin
} from 'lucide-react';
import { formatViews, formatTimeAgo, getInitials, parseDateMs, formatShortDate } from '../utils/videoUtils';
import { AdminExtraTabs } from '../components/AdminExtraTabs';
import { AdminQuickTools } from '../components/AdminQuickTools';
import { CaptionEditorModal } from '../components/CaptionEditorModal';
import { FirebaseVideoEditor } from '../components/admin/FirebaseVideoEditor';
import { verificationService } from '../services/verificationService';
import { monetizationService } from '../services/monetizationService';
import { VerificationRequest, NewsletterCampaign, MonetizationRequest } from '../types';
import { notificationService } from '../services/notificationService';
import { videoService } from '../services/videoService';
import { GrievanceManagement } from '../components/admin/GrievanceManagement';
import { AppUpdateManager } from '../components/admin/AppUpdateManager';
import { CreatorStudio } from './Studio';

type AdminSection = 
  | 'dashboard' 
  | 'users' 
  | 'locations'
  | 'user_studio'
  | 'videos' 
  | 'subtitles'
  | 'firebase_edit'
  | 'paid_videos'
  | 'withdrawals'
  | 'monetization_requests'
  | 'verification_requests'
  | 'newsletter'
  | 'reports' 
  | 'grievances'
  | 'help_requests'
  | 'feedback' 
  | 'storage' 
  | 'trash' 
  | 'tools' 
  | 'sounds' 
  | 'advertising' 
  | 'pro_members'
  | 'settings'
  | 'payments_ads'
  | 'languages'
  | 'movies'
  | 'articles'
  | 'categories'
  | 'design'
  | 'pages'
  | 'sitemap'
  | 'mobile_api'
  | 'backup'
  | 'system_status'
  | 'changelogs'
  | 'faq_docs';

const readImagePreview = (file: File): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => typeof reader.result === 'string'
    ? resolve(reader.result)
    : reject(new Error('Could not read the selected image.'));
  reader.onerror = () => reject(reader.error || new Error('Could not read the selected image.'));
  reader.readAsDataURL(file);
});

const safeFiniteDuration = (val: unknown): number => {
  const num = Number(val);
  return Number.isFinite(num) && num > 0 && num < 864000 ? Math.round(num) : 0;
};

const extractVideoIdFromSearch = (raw: string): string => {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const routeMatch = trimmed.match(/(?:watch|clips|shorts|video)\/([a-zA-Z0-9_-]+)/i);
  if (routeMatch?.[1]) return routeMatch[1].toLowerCase();
  const queryMatch = trimmed.match(/[?&](?:v|id)=([a-zA-Z0-9_-]+)/i);
  if (queryMatch?.[1]) return queryMatch[1].toLowerCase();
  return '';
};

const matchesVideoSearchOrLink = (v: Video, rawQuery: string): boolean => {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const extractedId = extractVideoIdFromSearch(rawQuery);
  const vid = (v.videoId || '').toLowerCase();
  if (extractedId && (vid === extractedId || vid.includes(extractedId))) {
    return true;
  }
  const haystack = `${v.title || ''} ${v.videoId || ''} ${v.videoUrl || ''} ${v.creatorUsername || ''} ${v.creatorDisplayName || ''}`.toLowerCase();
  return haystack.includes(q);
};

const isExternalEmbedUrl = (url?: string): boolean => {
  if (!url) return false;
  const lower = url.toLowerCase();
  return (
    lower.includes('youtube.com') ||
    lower.includes('youtu.be') ||
    lower.includes('drive.google.com') ||
    lower.includes('docs.google.com') ||
    lower.includes('vimeo.com') ||
    lower.includes('ytimg.com') ||
    lower.includes('googleusercontent.com') ||
    lower.includes('unsplash.com')
  );
};

const isPlatformHostedMediaUrl = (url?: string): boolean => {
  if (!url || isExternalEmbedUrl(url)) return false;
  const lower = url.toLowerCase();
  return (
    lower.includes('res.cloudinary.com') ||
    lower.includes('firebasestorage.googleapis.com') ||
    lower.includes('storage.googleapis.com') ||
    /\.(mp4|webm|mov|m4v|jpg|jpeg|png|webp)(\?|#|$)/i.test(lower)
  );
};

const formatStorageBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  const mb = bytes / (1024 * 1024);
  if (mb < 1024) {
    return `${mb >= 100 ? Math.round(mb) : mb.toFixed(1)} MB`;
  }
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
};

const probeMediaContentLength = async (url: string): Promise<number | null> => {
  if (!url || !isPlatformHostedMediaUrl(url)) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(url, { method: 'HEAD', signal: controller.signal });
    if (!res.ok) return null;
    const rawLen = res.headers.get('content-length');
    if (rawLen) {
      const parsed = Number(rawLen);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
};

let persistentAdminSnapshot: {
  users: User[];
  videos: Video[];
  reports: Report[];
  feedback: FeedbackEntry[];
  trashItems: TrashItem[];
  sounds: SoundTrack[];
  adCampaigns: any[];
  withdrawalRequests: WithdrawalRequest[];
  verificationRequests: VerificationRequest[];
  monetizationRequests: MonetizationRequest[];
  cloudName: string;
  uploadPreset: string;
  storageUpdatedAt?: string;
} | null = null;

export const AdminPanel: React.FC = () => {
  const { currentUser, currentUserProfile, addToast, refreshProfile } = useApp();
  const { navigate } = useRouter();

  const [activeSection, setActiveSection] = useState<AdminSection>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [isRefreshingAll, setIsRefreshingAll] = useState(false);
  const adminMainRef = React.useRef<HTMLElement>(null);
  const [loading, setLoading] = useState(!persistentAdminSnapshot);
  const [users, setUsers] = useState<User[]>(() => persistentAdminSnapshot?.users || []);
  const [videos, setVideos] = useState<Video[]>(() => persistentAdminSnapshot?.videos || []);
  const [reports, setReports] = useState<Report[]>(() => persistentAdminSnapshot?.reports || []);
  const [feedback, setFeedback] = useState<FeedbackEntry[]>(() => persistentAdminSnapshot?.feedback || []);
  const [previewFeedbackImage, setPreviewFeedbackImage] = useState<string | null>(null);
  const [trashItems, setTrashItems] = useState<TrashItem[]>(() => persistentAdminSnapshot?.trashItems || []);
  const [adCampaigns, setAdCampaigns] = useState<any[]>(() => persistentAdminSnapshot?.adCampaigns || []);
  const [withdrawalRequests, setWithdrawalRequests] = useState<WithdrawalRequest[]>(() => persistentAdminSnapshot?.withdrawalRequests || []);
  const [isProcessingPayoutId, setIsProcessingPayoutId] = useState<string | null>(null);
  const [withdrawalFilter, setWithdrawalFilter] = useState<'all' | 'pending' | 'completed' | 'rejected'>('all');

  // Verification Requests States
  const [verificationRequests, setVerificationRequests] = useState<VerificationRequest[]>(() => persistentAdminSnapshot?.verificationRequests || []);
  const [verificationFilter, setVerificationFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [verificationSearch, setVerificationSearch] = useState('');
  const [isProcessingVerificationId, setIsProcessingVerificationId] = useState<string | null>(null);
  const [togglingBlueTickUid, setTogglingBlueTickUid] = useState<string | null>(null);
  const [rejectModalRequest, setRejectModalRequest] = useState<VerificationRequest | null>(null);
  const [rejectReasonInput, setRejectReasonInput] = useState('');

  // Monetization Review Queue States
  const [monetizationRequests, setMonetizationRequests] = useState<MonetizationRequest[]>(() => persistentAdminSnapshot?.monetizationRequests || []);
  const [monetizationFilter, setMonetizationFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [monetizationSearch, setMonetizationSearch] = useState('');
  const [isProcessingMonetizationId, setIsProcessingMonetizationId] = useState<string | null>(null);
  const [rejectMonetizationRequest, setRejectMonetizationRequest] = useState<MonetizationRequest | null>(null);
  const [rejectMonetizationReason, setRejectMonetizationReason] = useState('');

  const [searchTerm, setSearchTerm] = useState('');
  const [subtitleSearch, setSubtitleSearch] = useState('');
  const [subtitleTypeFilter, setSubtitleTypeFilter] = useState<'all' | 'videos' | 'clips'>('all');
  const [togglingSubtitleDoneId, setTogglingSubtitleDoneId] = useState<string | null>(null);
  const [videoToDelete, setVideoToDelete] = useState<Video | null>(null);
  const [captionEditorVideo, setCaptionEditorVideo] = useState<Video | null>(null);
  const [isDeletingVideo, setIsDeletingVideo] = useState(false);
  const [userToDelete, setUserToDelete] = useState<User | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);

  // User Studio Inspector States
  const [selectedStudioUserId, setSelectedStudioUserId] = useState<string>('');
  const [studioUserSearch, setStudioUserSearch] = useState<string>('');
  const [studioUserFilter, setStudioUserFilter] = useState<'all' | 'monetized' | 'with_videos' | 'verified'>('all');

  // Trash & Compliance Vault States
  const [selectedTrashDetail, setSelectedTrashDetail] = useState<TrashItem | null>(null);
  const [trashSubFilter, setTrashSubFilter] = useState<'all' | 'video' | 'short' | 'user'>('all');
  const [isRestoringTrashId, setIsRestoringTrashId] = useState<string | null>(null);
  const [isPurgingTrashId, setIsPurgingTrashId] = useState<string | null>(null);

  // Global Cloud Storage Settings State
  const [cloudName, setCloudName] = useState('');
  const [uploadPreset, setUploadPreset] = useState('');
  const [showStorageSecrets, setShowStorageSecrets] = useState(false);
  const [storageUpdatedAt, setStorageUpdatedAt] = useState<string | undefined>();
  const [isSavingStorage, setIsSavingStorage] = useState(false);
  const [isTestingStorage, setIsTestingStorage] = useState(false);
  const [storageTestStatus, setStorageTestStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [storageTestMessage, setStorageTestMessage] = useState('');
  const [probedMediaBytes, setProbedMediaBytes] = useState<Record<string, number>>({});
  const [isProbingStorage, setIsProbingStorage] = useState(false);
  const [storageProbeNonce, setStorageProbeNonce] = useState(0);

  // Sound Library Management States
  const [sounds, setSounds] = useState<SoundTrack[]>([]);
  const [newSongTitle, setNewSongTitle] = useState('');
  const [newSongArtist, setNewSongArtist] = useState('');
  const [newSongCoverUrl, setNewSongCoverUrl] = useState('');
  const [newSongCoverFile, setNewSongCoverFile] = useState<File | null>(null);
  const [newSongCoverPreview, setNewSongCoverPreview] = useState('');
  const [newSongAudioUrl, setNewSongAudioUrl] = useState('');
  const [newSongCategory, setNewSongCategory] = useState('Punjabi & Bollywood');
  const [isAddingSong, setIsAddingSong] = useState(false);
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const audioRefRef = React.useRef<HTMLAudioElement | null>(null);

  // Admin Wallet Credit Modal state
  const [walletModalUser, setWalletModalUser] = useState<User | null>(null);
  const [creditAmount, setCreditAmount] = useState<number>(10);
  const [isCrediting, setIsCrediting] = useState(false);

  // Admin Bonus Money Modal state
  const [bonusModalUser, setBonusModalUser] = useState<User | null>(null);
  const [bonusAmount, setBonusAmount] = useState<number>(50);
  const [bonusCreditTarget, setBonusCreditTarget] = useState<'bonus' | 'wallet'>('bonus');
  const [bonusReason, setBonusReason] = useState<string>('Admin Promotion Bonus');
  const [isAddingBonus, setIsAddingBonus] = useState(false);

  // Paid Videos oversight state
  const [paidVideosList, setPaidVideosList] = useState<Video[]>([]);
  const [purchasesList, setPurchasesList] = useState<VideoPurchase[]>([]);
  const [loadingPaidVideos, setLoadingPaidVideos] = useState(false);

  // In-app Payout Modal state (prevents iframe popup blocking!)
  const [payoutModalState, setPayoutModalState] = useState<{
    isOpen: boolean;
    type: 'approve' | 'reject';
    request: WithdrawalRequest | null;
    notes: string;
  }>({
    isOpen: false,
    type: 'approve',
    request: null,
    notes: ''
  });

  // Sound Track Edit Modal state
  const [editingSound, setEditingSound] = useState<SoundTrack | null>(null);
  const [editingSoundCoverFile, setEditingSoundCoverFile] = useState<File | null>(null);
  const [editingSoundCoverPreview, setEditingSoundCoverPreview] = useState('');
  const [isUpdatingSound, setIsUpdatingSound] = useState(false);
  const [reportMessages, setReportMessages] = useState<Record<string, string>>({});
  const [sendingReportUpdateId, setSendingReportUpdateId] = useState<string | null>(null);
  const [feedbackReplies, setFeedbackReplies] = useState<Record<string, string>>({});
  const [sendingFeedbackReplyId, setSendingFeedbackReplyId] = useState<string | null>(null);
  const [feedbackFilter, setFeedbackFilter] = useState<'all' | 'help' | 'feedback' | 'pending'>('all');

  // Newsletter Tool State
  const [newsletterTitle, setNewsletterTitle] = useState('');
  const [newsletterMessage, setNewsletterMessage] = useState('');
  const [isSendingNewsletter, setIsSendingNewsletter] = useState(false);
  const [isBackfillingNewsletter, setIsBackfillingNewsletter] = useState(false);
  const [newsletterCampaigns, setNewsletterCampaigns] = useState<NewsletterCampaign[]>([]);
  const [newsletterResultMsg, setNewsletterResultMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [newsletterTargetMode, setNewsletterTargetMode] = useState<'all' | 'single'>('all');
  const [newsletterSingleUserQuery, setNewsletterSingleUserQuery] = useState('');
  const [newsletterSelectedUserId, setNewsletterSelectedUserId] = useState('');

  // Dashboard Online / Offline Users Presence State
  const [presenceFilter, setPresenceFilter] = useState<'all' | 'online' | 'offline'>('all');
  const [presenceSearch, setPresenceSearch] = useState('');
  const [presenceTick, setPresenceTick] = useState(0);

  // Dashboard App Downloads & Platform Breakdown State
  const [appUsersFilter, setAppUsersFilter] = useState<'app_installed' | 'android_apk' | 'pwa' | 'apk_downloaded' | 'web_only'>('app_installed');
  const [appUsersSearch, setAppUsersSearch] = useState('');

  // User Locations & Countries Tool State
  const [locationSearch, setLocationSearch] = useState('');
  const [locationCountryFilter, setLocationCountryFilter] = useState('all');
  const [locationStatusFilter, setLocationStatusFilter] = useState<'all' | 'online' | 'city_detected' | 'missing'>('all');
  const [locationSortBy, setLocationSortBy] = useState<'newest' | 'country' | 'online' | 'followers'>('country');

  // Security Check: Only admins allowed
  useEffect(() => {
    if (currentUser && currentUserProfile && currentUserProfile.role !== 'admin') {
      addToast('Unauthorized access. Admins only.', 'error');
      navigate('home');
    }
  }, [currentUser, currentUserProfile]);

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (currentUserProfile?.role !== 'admin') return;
    const unsubscribe = adminService.subscribeAllUsers((liveUsers) => {
      setUsers(liveUsers);
      if (persistentAdminSnapshot) {
        persistentAdminSnapshot.users = liveUsers;
      }
    });
    const timer = window.setInterval(() => {
      setPresenceTick((prev) => prev + 1);
    }, 30_000);
    return () => {
      unsubscribe();
      window.clearInterval(timer);
    };
  }, [currentUserProfile?.role]);

  useEffect(() => {
    adminMainRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [activeSection]);

  useEffect(() => {
    if (activeSection !== 'storage' || videos.length === 0) return;
    let cancelled = false;
    const urlsToProbe = new Set<string>();
    videos.forEach(v => {
      if (
        v.videoUrl &&
        !(typeof v.fileSizeBytes === 'number' && Number.isFinite(v.fileSizeBytes) && v.fileSizeBytes > 0) &&
        isPlatformHostedMediaUrl(v.videoUrl) &&
        probedMediaBytes[v.videoUrl] === undefined
      ) {
        urlsToProbe.add(v.videoUrl);
      }
      if (
        v.thumbnailUrl &&
        isPlatformHostedMediaUrl(v.thumbnailUrl) &&
        probedMediaBytes[v.thumbnailUrl] === undefined
      ) {
        urlsToProbe.add(v.thumbnailUrl);
      }
    });

    if (urlsToProbe.size === 0) return;

    const queue = Array.from(urlsToProbe);
    setIsProbingStorage(true);

    const runProbes = async () => {
      const results: Record<string, number> = {};
      const CONCURRENCY = 5;
      let cursor = 0;
      const worker = async () => {
        while (!cancelled && cursor < queue.length) {
          const idx = cursor++;
          const url = queue[idx];
          const bytes = await probeMediaContentLength(url);
          if (bytes !== null && bytes > 0) {
            results[url] = bytes;
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => worker()));
      if (!cancelled && Object.keys(results).length > 0) {
        setProbedMediaBytes(prev => ({ ...prev, ...results }));
      }
      if (!cancelled) {
        setIsProbingStorage(false);
      }
    };

    void runProbes();
    return () => {
      cancelled = true;
    };
  }, [activeSection, videos, storageProbeNonce]);

  const loadData = async () => {
    if (!persistentAdminSnapshot) {
      setLoading(true);
    }
    try {
      const loadResource = <T,>(
        resource: Promise<T>,
        update: (value: T) => void,
        previous: T,
        label: string
      ): Promise<T> => resource.then(value => {
        update(value);
        return value;
      }).catch(error => {
        console.error(`Failed to load admin ${label}:`, error);
        return previous;
      });

      const usersPromise = loadResource<User[]>(adminService.getAllUsers(), setUsers, users, 'users');
      const videosPromise = loadResource<Video[]>(adminService.getAllVideos(), setVideos, videos, 'videos');
      const reportsPromise = loadResource<Report[]>(adminService.getAllReports(), setReports, reports, 'reports');
      const coreDataPromise = Promise.all([usersPromise, videosPromise, reportsPromise]);

      const secondaryDataPromise = Promise.all([
        loadResource<WithdrawalRequest[]>(
          payoutService.getWithdrawalRequests(),
          setWithdrawalRequests,
          withdrawalRequests,
          'payout requests'
        ),
        loadResource<VerificationRequest[]>(
          verificationService.getAllVerificationRequests(),
          value => setVerificationRequests(value || []),
          verificationRequests,
          'verification requests'
        ),
        loadResource<MonetizationRequest[]>(
          monetizationService.getAllMonetizationRequests(),
          value => setMonetizationRequests(value || []),
          monetizationRequests,
          'monetization requests'
        ),
        loadResource<FeedbackEntry[]>(feedbackService.getAllFeedback(), setFeedback, feedback, 'feedback'),
        loadResource<{ cloudName: string; uploadPreset: string; updatedAt?: string }>(
          adminService.getStorageConfig(),
          value => {
            setCloudName(value.cloudName || '');
            setUploadPreset(value.uploadPreset || '');
            setStorageUpdatedAt(value.updatedAt);
          },
          { cloudName, uploadPreset, updatedAt: storageUpdatedAt },
          'storage settings'
        ),
        loadResource<TrashItem[]>(trashService.getAllTrash(), setTrashItems, trashItems, 'trash'),
        loadResource<SoundTrack[]>(soundService.getSounds(), setSounds, sounds, 'sounds'),
        loadResource<any[]>(adminService.getAllAdCampaigns(), setAdCampaigns, adCampaigns, 'ad campaigns')
      ]);

      await Promise.race([usersPromise, videosPromise, reportsPromise]);
      setLoading(false);

      const [nextUsers, nextVideos, nextReports] = await coreDataPromise;
      const [nextPayouts, nextVReqs, nextMReqs, nextFeedback, nextStorage, nextTrash, nextSounds, nextAds] = await secondaryDataPromise;

      persistentAdminSnapshot = {
        users: nextUsers,
        videos: nextVideos,
        reports: nextReports,
        feedback: nextFeedback,
        trashItems: nextTrash,
        sounds: nextSounds,
        adCampaigns: nextAds,
        withdrawalRequests: nextPayouts,
        verificationRequests: nextVReqs,
        monetizationRequests: nextMReqs,
        cloudName: nextStorage.cloudName || '',
        uploadPreset: nextStorage.uploadPreset || '',
        storageUpdatedAt: nextStorage.updatedAt
      };
    } catch (err) {
      if (!persistentAdminSnapshot) {
        addToast('Failed to load administrative data.', 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  // Approve Verification Request & Grant Blue Tick
  const handleApproveVerification = async (req: VerificationRequest) => {
    setIsProcessingVerificationId(req.id);
    try {
      await verificationService.approveVerificationRequest(req, currentUser?.uid);
      addToast(`Approved verification for @${req.username} & granted Blue Tick badge!`, 'success');
      const [updatedReqs, updatedUsers] = await Promise.all([
        verificationService.getAllVerificationRequests(),
        adminService.getAllUsers()
      ]);
      setVerificationRequests(updatedReqs);
      setUsers(updatedUsers);
    } catch (err) {
      console.error(err);
      addToast('Failed to approve verification request.', 'error');
    } finally {
      setIsProcessingVerificationId(null);
    }
  };

  // Open Reject Modal for Verification Request
  const handleOpenRejectVerificationModal = (req: VerificationRequest) => {
    setRejectModalRequest(req);
    setRejectReasonInput('Document proof is unclear or details do not match public identity.');
  };

  // Confirm Reject Verification Request
  const handleConfirmRejectVerification = async () => {
    if (!rejectModalRequest) return;
    setIsProcessingVerificationId(rejectModalRequest.id);
    try {
      await verificationService.rejectVerificationRequest(
        rejectModalRequest,
        rejectReasonInput || 'Application does not meet current verification criteria.',
        currentUser?.uid
      );
      addToast(`Verification request rejected for @${rejectModalRequest.username}.`, 'info');
      setRejectModalRequest(null);
      const [updatedReqs, updatedUsers] = await Promise.all([
        verificationService.getAllVerificationRequests(),
        adminService.getAllUsers()
      ]);
      setVerificationRequests(updatedReqs);
      setUsers(updatedUsers);
    } catch (err) {
      console.error(err);
      addToast('Failed to reject verification request.', 'error');
    } finally {
      setIsProcessingVerificationId(null);
    }
  };

  // Revoke User Verification
  const handleRevokeVerification = async (userId: string, requestId?: string) => {
    try {
      await verificationService.revokeVerification(userId, requestId);
      addToast('Verification badge revoked.', 'info');
      const [updatedReqs, updatedUsers] = await Promise.all([
        verificationService.getAllVerificationRequests(),
        adminService.getAllUsers()
      ]);
      setVerificationRequests(updatedReqs);
      setUsers(updatedUsers);
    } catch (err) {
      console.error(err);
      addToast('Failed to revoke verification.', 'error');
    }
  };

  // Approve Monetization Application
  const handleApproveMonetization = async (req: MonetizationRequest) => {
    setIsProcessingMonetizationId(req.id);
    try {
      await monetizationService.approveMonetizationRequest(req, currentUser?.uid);
      addToast(`Approved monetization for @${req.username}. Paid Videos & Paid Clips are now unlocked.`, 'success');
      const [updatedReqs, updatedUsers] = await Promise.all([
        monetizationService.getAllMonetizationRequests(),
        adminService.getAllUsers(),
      ]);
      setMonetizationRequests(updatedReqs);
      setUsers(updatedUsers);
    } catch (err) {
      console.error(err);
      addToast('Failed to approve monetization request.', 'error');
    } finally {
      setIsProcessingMonetizationId(null);
    }
  };

  const handleOpenRejectMonetizationModal = (req: MonetizationRequest) => {
    setRejectMonetizationRequest(req);
    setRejectMonetizationReason('Channel does not meet valid watch-time or original content requirements.');
  };

  const handleConfirmRejectMonetization = async () => {
    if (!rejectMonetizationRequest) return;
    setIsProcessingMonetizationId(rejectMonetizationRequest.id);
    try {
      await monetizationService.rejectMonetizationRequest(
        rejectMonetizationRequest,
        rejectMonetizationReason || 'Application does not meet current monetization criteria.',
        currentUser?.uid
      );
      addToast(`Monetization request rejected for @${rejectMonetizationRequest.username}.`, 'info');
      setRejectMonetizationRequest(null);
      const [updatedReqs, updatedUsers] = await Promise.all([
        monetizationService.getAllMonetizationRequests(),
        adminService.getAllUsers(),
      ]);
      setMonetizationRequests(updatedReqs);
      setUsers(updatedUsers);
    } catch (err) {
      console.error(err);
      addToast('Failed to reject monetization request.', 'error');
    } finally {
      setIsProcessingMonetizationId(null);
    }
  };

  const handleRevokeMonetization = async (userId: string, requestId?: string) => {
    try {
      await monetizationService.revokeMonetization(
        userId,
        'Channel monetization paused following platform policy review.',
        requestId,
        currentUser?.uid
      );
      addToast('Channel monetization paused.', 'info');
      const [updatedReqs, updatedUsers] = await Promise.all([
        monetizationService.getAllMonetizationRequests(),
        adminService.getAllUsers(),
      ]);
      setMonetizationRequests(updatedReqs);
      setUsers(updatedUsers);
    } catch (err) {
      console.error(err);
      addToast('Failed to pause monetization.', 'error');
    }
  };

  // Open Modal to Approve & Mark Withdrawal as Paid
  const handleOpenApproveModal = (req: WithdrawalRequest) => {
    setPayoutModalState({
      isOpen: true,
      type: 'approve',
      request: req,
      notes: 'Paid via Paytm / UPI app'
    });
  };

  // Open Modal to Reject Withdrawal & Refund
  const handleOpenRejectModal = (req: WithdrawalRequest) => {
    setPayoutModalState({
      isOpen: true,
      type: 'reject',
      request: req,
      notes: 'Invalid UPI ID or account verification needed'
    });
  };

  // Execute Payout Decision from Modal
  const handleConfirmPayoutAction = async () => {
    const { type, request, notes } = payoutModalState;
    if (!request) return;

    setIsProcessingPayoutId(request.id);
    try {
      if (type === 'approve') {
        await payoutService.approveWithdrawal(request.id, notes.trim() || 'Paid via Paytm / UPI app');
        setWithdrawalRequests(prev => prev.map(r => r.id === request.id ? { 
          ...r, 
          status: 'completed', 
          paidAt: new Date().toISOString(), 
          adminNotes: notes.trim() || 'Paid via Paytm / UPI' 
        } : r));
        addToast(`✓ Payout of ₹${request.amount.toFixed(2)} marked as Paid to @${request.username}!`, 'success');
      } else {
        await payoutService.rejectWithdrawal(request.id, notes.trim() || 'Rejected by Admin');
        setWithdrawalRequests(prev => prev.map(r => r.id === request.id ? { 
          ...r, 
          status: 'rejected', 
          adminNotes: notes.trim() || 'Rejected by Admin', 
          rejectedAt: new Date().toISOString() 
        } : r));
        addToast(`Withdrawal of ₹${request.amount.toFixed(2)} rejected and refunded to @${request.username}'s Balance.`, 'info');
        // refresh users list to show updated balance
        adminService.getAllUsers().then(setUsers);
      }
      setPayoutModalState({ isOpen: false, type: 'approve', request: null, notes: '' });
    } catch (err: any) {
      addToast(err.message || 'Operation failed. Please try again.', 'error');
    } finally {
      setIsProcessingPayoutId(null);
    }
  };

  // Permanently delete a fake or test withdrawal request
  const handleDeleteWithdrawalRequest = async (req: WithdrawalRequest) => {
    if (!window.confirm(`Permanently delete withdrawal request of ₹${req.amount.toFixed(2)} from @${req.username}? This cannot be undone.`)) {
      return;
    }
    try {
      await payoutService.deleteWithdrawalRequest(req.id);
      setWithdrawalRequests(prev => prev.filter(r => r.id !== req.id));
      addToast(`Permanently deleted withdrawal request for @${req.username}.`, 'info');
    } catch (err: any) {
      addToast(err.message || 'Failed to delete request.', 'error');
    }
  };

  const handleAddSong = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSongTitle.trim() || !newSongArtist.trim() || !newSongAudioUrl.trim()) {
      addToast('Please fill Song Title, Artist and Audio MP3 URL', 'error');
      return;
    }
    setIsAddingSong(true);
    try {
      const coverUrl = newSongCoverFile
        ? await videoService.uploadThumbnail(newSongCoverFile)
        : newSongCoverUrl.trim() || '';
      const added = await soundService.addSoundTrack({
        title: newSongTitle.trim(),
        artist: newSongArtist.trim(),
        coverUrl,
        audioUrl: newSongAudioUrl.trim(),
        category: newSongCategory,
        duration: 30
      });
      setSounds(prev => [added, ...prev]);
      addToast(`Added "${added.title}" to platform Sound Library!`, 'success');
      setNewSongTitle('');
      setNewSongArtist('');
      setNewSongCoverUrl('');
      setNewSongCoverFile(null);
      setNewSongCoverPreview('');
      setNewSongAudioUrl('');
    } catch (err) {
      addToast('Failed to add sound track to library.', 'error');
    } finally {
      setIsAddingSong(false);
    }
  };

  const handleDeleteSong = async (soundId: string) => {
    try {
      await soundService.deleteSoundTrack(soundId);
      setSounds(prev => prev.filter(s => s.soundId !== soundId));
      addToast('Sound track removed from library.', 'info');
    } catch (err) {
      addToast('Failed to delete sound track.', 'error');
    }
  };

  const handleUpdateSong = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSound) return;
    if (!editingSound.title.trim() || !editingSound.artist.trim() || !editingSound.audioUrl.trim()) {
      addToast('Please fill Song Title, Artist and Audio MP3 URL', 'error');
      return;
    }
    setIsUpdatingSound(true);
    try {
      const coverUrl = editingSoundCoverFile
        ? await videoService.uploadThumbnail(editingSoundCoverFile)
        : editingSound.coverUrl.trim();
      await soundService.updateSoundTrack(editingSound.soundId, {
        title: editingSound.title.trim(),
        artist: editingSound.artist.trim(),
        category: editingSound.category,
        coverUrl,
        audioUrl: editingSound.audioUrl.trim(),
        duration: Number(editingSound.duration) || 30
      });
      setSounds(prev => prev.map(s => s.soundId === editingSound.soundId ? { ...s, ...editingSound, coverUrl } : s));
      addToast(`Sound "${editingSound.title}" updated successfully!`, 'success');
      setEditingSound(null);
      setEditingSoundCoverFile(null);
      setEditingSoundCoverPreview('');
    } catch (err: any) {
      addToast(err.message || 'Failed to update sound track.', 'error');
    } finally {
      setIsUpdatingSound(false);
    }
  };

  const handleRestoreTrash = async (item: TrashItem) => {
    setIsRestoringTrashId(item.id);
    try {
      await trashService.restoreItem(item.id);
      addToast(`"${item.title}" successfully restored to active platform!`, 'success');
      setTrashItems(prev => prev.map(t => t.id === item.id ? { ...t, status: 'restored' } : t));
      // Refresh live collections
      const [updatedUsers, updatedVideos] = await Promise.all([
        adminService.getAllUsers(),
        adminService.getAllVideos()
      ]);
      setUsers(updatedUsers);
      setVideos(updatedVideos);
    } catch (err: any) {
      addToast(`Failed to restore item: ${err?.message || 'Error'}`, 'error');
    } finally {
      setIsRestoringTrashId(null);
    }
  };

  const handlePurgeTrash = async (item: TrashItem) => {
    if (!window.confirm(`Permanently purge "${item.title}" from Compliance Archive? This will completely destroy all metadata.`)) {
      return;
    }
    setIsPurgingTrashId(item.id);
    try {
      await trashService.permanentlyPurge(item.id);
      setTrashItems(prev => prev.filter(t => t.id !== item.id));
      if (selectedTrashDetail?.id === item.id) {
        setSelectedTrashDetail(null);
      }
      addToast(`"${item.title}" permanently purged from storage.`, 'info');
    } catch (err) {
      addToast('Failed to permanently purge item.', 'error');
    } finally {
      setIsPurgingTrashId(null);
    }
  };

  const handleAdminCreditWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!walletModalUser || creditAmount <= 0) return;
    if (!walletModalUser.isMonetized) {
      addToast('Wallet Credit can only be granted to Monetized Creators.', 'error');
      return;
    }
    setIsCrediting(true);
    try {
      const current = walletModalUser.walletBalance || 0;
      const newBal = Number((current + creditAmount).toFixed(2));
      await userService.updateProfile(walletModalUser.uid, { walletBalance: newBal });
      addToast(`Added $${creditAmount.toFixed(2)} to @${walletModalUser.username}'s wallet!`, 'success');
      setWalletModalUser(null);
      const updated = await adminService.getAllUsers();
      setUsers(updated);
    } catch (err) {
      addToast('Failed to credit user wallet balance.', 'error');
    } finally {
      setIsCrediting(false);
    }
  };

  const handleAdminAddBonus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bonusModalUser || bonusAmount <= 0) return;
    if (!bonusModalUser.isMonetized) {
      addToast('Admin Reward can only be given to Monetized users. Please enable monetization first.', 'error');
      return;
    }
    setIsAddingBonus(true);
    try {
      const res = await paidVideoService.addBonusMoney(
        bonusModalUser.uid, 
        bonusAmount, 
        bonusReason,
        bonusCreditTarget
      );
      setUsers(prev => prev.map(u => u.uid === bonusModalUser.uid ? { 
        ...u, 
        bonusBalance: res.newBonus, 
        walletBalance: res.newWallet 
      } : u));

      if (bonusModalUser.uid === currentUser?.uid) {
        await refreshProfile();
      }

      addToast(
        bonusCreditTarget === 'bonus'
          ? `Added ₹${bonusAmount.toFixed(2)} Bonus Money to @${bonusModalUser.username}'s account!`
          : `Added ₹${bonusAmount.toFixed(2)} Direct Cash to @${bonusModalUser.username}'s wallet!`,
        'success'
      );
      setBonusModalUser(null);
    } catch (err: any) {
      addToast(err.message || 'Failed to credit funds.', 'error');
    } finally {
      setIsAddingBonus(false);
    }
  };

  // Load Paid Videos & Purchases when viewing paid_videos section
  useEffect(() => {
    if (activeSection === 'paid_videos') {
      setLoadingPaidVideos(true);
      Promise.all([
        paidVideoService.getAllPaidVideos(),
        paidVideoService.getAllPurchases()
      ]).then(([pv, purchases]) => {
        setPaidVideosList(pv);
        setPurchasesList(purchases);
      }).catch(console.warn).finally(() => setLoadingPaidVideos(false));
    }
  }, [activeSection]);

  // Load Newsletter campaigns & ensure legacy users missing newsletter field are activated
  useEffect(() => {
    if (activeSection === 'newsletter') {
      notificationService.getNewsletterCampaigns().then(setNewsletterCampaigns).catch(console.warn);
      const missingCount = users.filter((u) => u.newsletter === undefined).length;
      if (missingCount > 0) {
        notificationService.activateNewsletterForMissingUsers(users).then((updated) => {
          if (updated > 0) {
            setUsers((prev) => prev.map((u) => (u.newsletter === undefined ? { ...u, newsletter: true } : u)));
          }
        }).catch(console.warn);
      }
    }
  }, [activeSection, users.length]);

  const handleActivateNewsletterForAllMissing = async () => {
    setIsBackfillingNewsletter(true);
    setNewsletterResultMsg(null);
    try {
      const updated = await notificationService.activateNewsletterForMissingUsers(users);
      setUsers((prev) => prev.map((u) => (u.newsletter === undefined ? { ...u, newsletter: true } : u)));
      const msg = updated > 0
        ? `Activated newsletter for ${updated} existing user account(s).`
        : 'All existing users already have their newsletter preference active!';
      setNewsletterResultMsg({ type: 'success', text: msg });
      addToast(msg, 'success');
    } catch (err: any) {
      const msg = err?.message || 'Failed to activate newsletter for existing users.';
      setNewsletterResultMsg({ type: 'error', text: msg });
      addToast(msg, 'error');
    } finally {
      setIsBackfillingNewsletter(false);
    }
  };

  const handleSendNewsletterTip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newsletterTitle.trim() || !newsletterMessage.trim()) {
      setNewsletterResultMsg({ type: 'error', text: 'Please enter both a tip title and message.' });
      return;
    }

    if (newsletterTargetMode === 'single') {
      const targetUser = users.find((u) => u.uid === newsletterSelectedUserId);
      if (!targetUser) {
        setNewsletterResultMsg({ type: 'error', text: 'Please select a user to send this notification to.' });
        return;
      }

      setIsSendingNewsletter(true);
      setNewsletterResultMsg(null);
      try {
        const res = await notificationService.sendSingleUserNotificationTip(
          targetUser,
          newsletterTitle,
          newsletterMessage,
          currentUser?.uid
        );
        setNewsletterCampaigns((prev) => [res.campaign, ...prev]);
        setNewsletterTitle('');
        setNewsletterMessage('');
        const targetLabel = targetUser.displayName || targetUser.username || 'user';
        const msg = `Notification sent as Team SocialIndia to ${targetLabel}${targetUser.username ? ` (@${targetUser.username})` : ''}!`;
        setNewsletterResultMsg({ type: 'success', text: msg });
        addToast(msg, 'success');
      } catch (err: any) {
        const msg = err?.message || 'Failed to send notification to selected user.';
        setNewsletterResultMsg({ type: 'error', text: msg });
        addToast(msg, 'error');
      } finally {
        setIsSendingNewsletter(false);
      }
      return;
    }

    setIsSendingNewsletter(true);
    setNewsletterResultMsg(null);
    try {
      const res = await notificationService.sendNewsletterTips(
        users,
        newsletterTitle,
        newsletterMessage,
        currentUser?.uid
      );
      setUsers((prev) => prev.map((u) => (u.newsletter === undefined ? { ...u, newsletter: true } : u)));
      setNewsletterCampaigns((prev) => [res.campaign, ...prev]);
      setNewsletterTitle('');
      setNewsletterMessage('');
      const msg = `Tip sent as Team SocialIndia to ${res.recipientCount} active subscriber(s)!`;
      setNewsletterResultMsg({ type: 'success', text: msg });
      addToast(msg, 'success');
    } catch (err: any) {
      const msg = err?.message || 'Failed to send newsletter tip notifications.';
      setNewsletterResultMsg({ type: 'error', text: msg });
      addToast(msg, 'error');
    } finally {
      setIsSendingNewsletter(false);
    }
  };

  const handleSaveStorage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!cloudName.trim() || !uploadPreset.trim()) {
      addToast('Please enter both Cloud Name and Upload Preset.', 'error');
      return;
    }
    setIsSavingStorage(true);
    try {
      await adminService.saveStorageConfig(cloudName.trim(), uploadPreset.trim());
      setStorageUpdatedAt(new Date().toISOString());
      addToast('Global cloud storage configuration saved! All users will now upload using these credentials.', 'success');
    } catch (err) {
      addToast('Failed to save cloud storage configuration.', 'error');
    } finally {
      setIsSavingStorage(false);
    }
  };

  const handleTestStorageConnection = async () => {
    if (!cloudName.trim() || !uploadPreset.trim()) {
      addToast('Please enter both Cloud Name and Upload Preset to test.', 'error');
      return;
    }
    setIsTestingStorage(true);
    setStorageTestStatus('idle');
    setStorageTestMessage('');

    try {
      // Test Media CDN endpoint reachability
      const testFormData = new FormData();
      testFormData.append('upload_preset', uploadPreset.trim());
      // 1x1 transparent GIF base64 as tiny test payload
      testFormData.append('file', 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7');

      const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName.trim()}/image/upload`, {
        method: 'POST',
        body: testFormData
      });

      if (res.ok) {
        await res.json();
        setStorageTestStatus('success');
        setStorageTestMessage(`Connection verified! Successfully uploaded test asset to "${cloudName.trim()}".`);
        addToast('Media CDN connection test successful!', 'success');
      } else {
        const errJson = await res.json().catch(() => ({}));
        const errMsg = errJson?.error?.message || `HTTP status ${res.status}`;
        setStorageTestStatus('error');
        setStorageTestMessage(`Media CDN responded with error: ${errMsg}. Please ensure the profile is set to 'Unsigned'.`);
        addToast(`Test failed: ${errMsg}`, 'error');
      }
    } catch (err: any) {
      setStorageTestStatus('error');
      setStorageTestMessage(`Network error connecting to Media CDN: ${err?.message || 'Check your internet connection and Account ID.'}`);
      addToast('Network error testing Media CDN connection.', 'error');
    } finally {
      setIsTestingStorage(false);
    }
  };

  const handleToggleMonetization = async (uid: string, currentMonetized: boolean) => {
    const nextMonetized = !currentMonetized;
    try {
      await userService.updateProfile(uid, {
        isMonetized: nextMonetized,
        monetizationStatus: nextMonetized ? 'approved' : 'not_eligible'
      });
      setUsers(prev => prev.map(u => u.uid === uid ? { ...u, isMonetized: nextMonetized, monetizationStatus: nextMonetized ? 'approved' : 'not_eligible' } : u));
      addToast(nextMonetized ? 'Monetization instantly activated!' : 'Monetization deactivated.', 'success');
    } catch {
      addToast('Failed to toggle user monetization.', 'error');
    }
  };

  const handleToggleBlueTick = async (targetUser: User) => {
    if (togglingBlueTickUid === targetUser.uid) return;
    const currentlyVerified = isUserVerified(targetUser);
    const cleanUsername = (targetUser.username || '').trim().toLowerCase();

    if (currentlyVerified) {
      if (cleanUsername === 'socialindia') {
        addToast('Official SocialIndia account always keeps the Blue Tick.', 'info');
        return;
      }
      if (targetUser.role === 'admin') {
        addToast('Admin accounts automatically keep the verified Blue Tick.', 'info');
        return;
      }
      if (targetUser.isPro) {
        addToast('Blue Tick is active via Pro status. Manage it from Pro Users tab.', 'info');
        return;
      }
    }

    const nextVerified = !currentlyVerified;
    const nextVerificationStatus: User['verificationStatus'] = nextVerified ? 'approved' : 'none';
    setTogglingBlueTickUid(targetUser.uid);
    try {
      await adminService.updateUserVerification(targetUser.uid, nextVerified);
      setUsers(prev => {
        const nextList: User[] = prev.map(u =>
          u.uid === targetUser.uid
            ? {
                ...u,
                isVerified: nextVerified,
                verificationStatus: nextVerificationStatus,
              }
            : u
        );
        if (persistentAdminSnapshot) {
          persistentAdminSnapshot = { ...persistentAdminSnapshot, users: nextList };
        }
        return nextList;
      });
      addToast(
        nextVerified
          ? `Blue Tick granted to @${targetUser.username || 'user'}!`
          : `Blue Tick removed from @${targetUser.username || 'user'}.`,
        nextVerified ? 'success' : 'info'
      );
    } catch {
      addToast('Failed to update Blue Tick status.', 'error');
    } finally {
      setTogglingBlueTickUid(null);
    }
  };

  const handleUpdateUserStatus = async (uid: string, currentStatus: User['status']) => {
    const newStatus = currentStatus === 'active' ? 'suspended' : 'active';
    try {
      await adminService.updateUserStatus(uid, newStatus);
      setUsers(prev => prev.map(u => u.uid === uid ? { ...u, status: newStatus } : u));
      addToast(`User ${newStatus === 'active' ? 'activated' : 'suspended'} successfully.`, 'success');
    } catch (err) {
      addToast('Failed to update user status.', 'error');
    }
  };

  const handleUpdateVideoStatus = async (videoId: string, currentStatus: Video['status']) => {
    const newStatus = currentStatus === 'published' ? 'hidden' : 'published';
    try {
      await adminService.updateVideoStatus(videoId, newStatus);
      setVideos(prev => prev.map(v => v.videoId === videoId ? { ...v, status: newStatus } : v));
      addToast(`Video ${newStatus === 'published' ? 'published' : 'hidden'} successfully.`, 'success');
    } catch (err) {
      addToast('Failed to update video status.', 'error');
    }
  };

  const handleToggleSubtitleDone = async (video: Video) => {
    const nextDone = !Boolean(video.subtitleDone);
    const nextDoneAt = nextDone ? new Date().toISOString() : '';
    setTogglingSubtitleDoneId(video.videoId);
    try {
      await videoService.editVideo(video.videoId, {
        subtitleDone: nextDone,
        subtitleDoneAt: nextDoneAt,
      });
      setVideos((prev) => {
        const nextList = prev.map((item) =>
          item.videoId === video.videoId
            ? { ...item, subtitleDone: nextDone, subtitleDoneAt: nextDoneAt }
            : item
        );
        if (persistentAdminSnapshot) {
          persistentAdminSnapshot = { ...persistentAdminSnapshot, videos: nextList };
        }
        return nextList;
      });
      addToast(
        nextDone
          ? `Marked "${video.title}" subtitles as Done.`
          : `Moved "${video.title}" back to Pending Subtitles.`,
        nextDone ? 'success' : 'info'
      );
    } catch {
      addToast('Could not update subtitle status. Please try again.', 'error');
    } finally {
      setTogglingSubtitleDoneId(null);
    }
  };

  const handleConfirmDeleteVideo = async () => {
    if (!videoToDelete) return;
    setIsDeletingVideo(true);
    try {
      await adminService.deleteVideo(videoToDelete.videoId, videoToDelete.creatorId, currentUser?.uid || 'admin');
      setVideos(prev => prev.filter(v => v.videoId !== videoToDelete.videoId));
      const updatedTrash = await trashService.getAllTrash();
      setTrashItems(updatedTrash);
      addToast('Video permanently deleted from platform & moved to 180-Day Compliance Vault.', 'success');
      setVideoToDelete(null);
    } catch (err: any) {
      console.error('Delete video error:', err);
      // Optimistically remove from state if deleteDoc completed
      setVideos(prev => prev.filter(v => v.videoId !== videoToDelete.videoId));
      setVideoToDelete(null);
      addToast('Video removed from platform feed.', 'info');
    } finally {
      setIsDeletingVideo(false);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!userToDelete) return;
    setIsDeletingUser(true);
    try {
      await adminService.deleteUser(userToDelete.uid, currentUser?.uid || 'admin');
      setUsers(prev => prev.filter(u => u.uid !== userToDelete.uid));
      const updatedTrash = await trashService.getAllTrash();
      setTrashItems(updatedTrash);
      addToast(`User @${userToDelete.username} permanently deleted from platform & archived to 180-Day Compliance Vault.`, 'success');
      setUserToDelete(null);
    } catch (err: any) {
      console.error('Delete user error:', err);
      setUsers(prev => prev.filter(u => u.uid !== userToDelete.uid));
      setUserToDelete(null);
      addToast('User removed from platform.', 'info');
    } finally {
      setIsDeletingUser(false);
    }
  };

  const handleReportUpdate = async (report: Report, status: Report['status']) => {
    const message = (reportMessages[report.reportId] || '').trim();
    try {
      await adminService.updateReportStatus(report.reportId, status, message);
      await notificationService.sendSystemNotification(
        report.reporterId,
        'Update on your report',
        message || `Your report about ${report.targetTitle || `${report.targetType} ${report.targetId}`} was marked ${status}.`
      );
      setReports(prev => prev.map(r => r.reportId === report.reportId
        ? { ...r, status, adminResponse: message }
        : r));
      setReportMessages(prev => ({ ...prev, [report.reportId]: '' }));
      addToast(`Report marked as ${status}.`, 'success');
    } catch (err) {
      addToast('Failed to update report or notify its reporter.', 'error');
    }
  };

  const handleSendReportUpdate = async (report: Report) => {
    const message = (reportMessages[report.reportId] || '').trim();
    if (!message) return;
    setSendingReportUpdateId(report.reportId);
    try {
      await adminService.updateReportStatus(report.reportId, report.status, message);
      await notificationService.sendSystemNotification(
        report.reporterId,
        'Update on your report',
        message
      );
      setReports(prev => prev.map(r => r.reportId === report.reportId
        ? { ...r, adminResponse: message }
        : r));
      setReportMessages(prev => ({ ...prev, [report.reportId]: '' }));
      addToast('Report update sent to the reporter.', 'success');
    } catch (err) {
      addToast('Failed to send report update.', 'error');
    } finally {
      setSendingReportUpdateId(null);
    }
  };

  const isRegisteredFeedbackUser = (uid?: string) =>
    Boolean(uid && uid !== 'guest-feedback' && uid !== 'guest-ticket');

  const parseHelpDetails = (entry: FeedbackEntry) => {
    const rawMsg = (entry.message || '').trim();
    const emailMatch = rawMsg.match(/^Email:\s*(.+)$/im);
    const categoryMatch = rawMsg.match(/^Category:\s*(.+)$/im);
    const subjectCatMatch = (entry.subject || '').match(/^\[([^\]]+)\]\s*(.*)$/);

    const email = (entry.email || (emailMatch ? emailMatch[1].trim() : '') || '').trim();
    const category = (
      entry.category ||
      (categoryMatch ? categoryMatch[1].trim() : '') ||
      (subjectCatMatch ? subjectCatMatch[1].trim() : '')
    ).trim();

    let detailedDescription = (entry.detailedDescription || '').trim();
    if (!detailedDescription) {
      const stripped = rawMsg
        .replace(/^Email:\s*.*\n?/im, '')
        .replace(/^Category:\s*.*\n?/im, '')
        .trim();
      detailedDescription = stripped || rawMsg;
    }

    const cleanSubject = subjectCatMatch && subjectCatMatch[2]
      ? subjectCatMatch[2].trim()
      : entry.subject;

    return {
      email: email && email !== 'Not provided' ? email : '',
      category,
      cleanSubject,
      detailedDescription
    };
  };

  const handleSendFeedbackReply = async (entry: FeedbackEntry) => {
    if (!entry.id) return;
    const replyText = (feedbackReplies[entry.id] || '').trim();
    if (!replyText) return;

    setSendingFeedbackReplyId(entry.id);
    try {
      const nextStatus: FeedbackEntry['status'] = entry.status === 'resolved' ? 'resolved' : 'reviewed';
      await feedbackService.replyToFeedback(
        entry.id,
        replyText,
        nextStatus,
        currentUserProfile?.username || currentUser?.uid || 'admin'
      );

      let notified = false;
      if (isRegisteredFeedbackUser(entry.uid)) {
        const label = entry.type === 'help' ? 'help request' : 'feedback';
        await notificationService.sendSystemNotification(
          entry.uid,
          `Reply to your ${label}${entry.subject ? ` (${entry.subject})` : ''}`,
          replyText
        );
        notified = true;
      }

      const nowIso = new Date().toISOString();
      setFeedback(prev => prev.map(f => f.id === entry.id
        ? { ...f, adminReply: replyText, repliedAt: nowIso, status: nextStatus }
        : f));
      setFeedbackReplies(prev => ({ ...prev, [entry.id!]: '' }));
      addToast(
        notified
          ? 'Reply sent to the user via notification!'
          : 'Reply saved (guest submission — no user account for notification).',
        notified ? 'success' : 'info'
      );
    } catch (err) {
      addToast('Failed to send reply.', 'error');
    } finally {
      setSendingFeedbackReplyId(null);
    }
  };

  const handleResolveFeedback = async (entry: FeedbackEntry, status: FeedbackEntry['status']) => {
    if (!entry.id) return;
    const typedReply = (feedbackReplies[entry.id] || '').trim();
    try {
      if (typedReply) {
        await feedbackService.replyToFeedback(
          entry.id,
          typedReply,
          status,
          currentUserProfile?.username || currentUser?.uid || 'admin'
        );
      } else {
        await feedbackService.updateFeedbackStatus(entry.id, status);
      }

      const canNotify = isRegisteredFeedbackUser(entry.uid);
      if (canNotify) {
        const isHelp = entry.type === 'help';
        const statusMsg = status === 'resolved'
          ? `Your ${isHelp ? 'support request' : 'feedback'} has been reviewed and resolved by Team SocialIndia. Thank you for reaching out!`
          : `Thank you! Team SocialIndia has received and reviewed your ${isHelp ? 'support request' : 'feedback'}.`;
        await notificationService.sendSystemNotification(
          entry.uid,
          `${isHelp ? 'Help Request' : 'Feedback'} ${status === 'resolved' ? 'Resolved' : 'Acknowledged'}`,
          typedReply || statusMsg
        );
      }

      const nowIso = new Date().toISOString();
      setFeedback(prev => prev.map(f => f.id === entry.id
        ? {
            ...f,
            status,
            ...(typedReply ? { adminReply: typedReply, repliedAt: nowIso } : {})
          }
        : f));
      if (typedReply) {
        setFeedbackReplies(prev => ({ ...prev, [entry.id!]: '' }));
      }
      addToast(
        canNotify
          ? `${entry.type === 'help' ? 'Help request' : 'Feedback'} marked as ${status} & user notified.`
          : `${entry.type === 'help' ? 'Help request' : 'Feedback'} marked as ${status}.`,
        'success'
      );
    } catch (err) {
      addToast('Failed to update status.', 'error');
    }
  };

  // Platform Tools & Broadcast Announcement State
  const [announcementActive, setAnnouncementActive] = useState(false);
  const [announcementText, setAnnouncementText] = useState('');
  const [announcementType, setAnnouncementType] = useState<'info' | 'alert' | 'success'>('info');
  const [announcementLinkText, setAnnouncementLinkText] = useState('');
  const [announcementLinkUrl, setAnnouncementLinkUrl] = useState('');
  const [isSavingAnnouncement, setIsSavingAnnouncement] = useState(false);

  // User Role Management Tool State
  const [selectedUserForRole, setSelectedUserForRole] = useState<string>('');
  const [selectedNewRole, setSelectedNewRole] = useState<User['role']>('creator');
  const [isUpdatingUserRole, setIsUpdatingUserRole] = useState(false);

  // Content Health Audit Scanner
  const [auditRunning, setAuditRunning] = useState(false);
  const [auditStats, setAuditStats] = useState<{
    totalVideos: number;
    shortsCount: number;
    standardCount: number;
    missingThumbnails: number;
    emptyDescriptions: number;
    totalPlatformViews: number;
    totalLikes: number;
  } | null>(null);

  useEffect(() => {
    adminService.getAnnouncement().then(ann => {
      if (ann) {
        setAnnouncementActive(Boolean(ann.active));
        setAnnouncementText(typeof ann.message === 'string' ? ann.message : String(ann.message ?? ''));
        setAnnouncementType(ann.type === 'alert' || ann.type === 'success' ? ann.type : 'info');
        setAnnouncementLinkText(typeof ann.linkText === 'string' ? ann.linkText : String(ann.linkText ?? ''));
        setAnnouncementLinkUrl(typeof ann.linkUrl === 'string' ? ann.linkUrl : String(ann.linkUrl ?? ''));
      }
    }).catch(console.error);
  }, []);

  const handleSaveAnnouncement = async () => {
    setIsSavingAnnouncement(true);
    try {
      await adminService.saveAnnouncement({
        active: announcementActive,
        message: String(announcementText ?? '').trim(),
        type: announcementType,
        linkText: String(announcementLinkText ?? '').trim(),
        linkUrl: String(announcementLinkUrl ?? '').trim()
      });
      addToast('Broadcast announcement updated successfully!', 'success');
    } catch {
      addToast('Failed to update broadcast.', 'error');
    } finally {
      setIsSavingAnnouncement(false);
    }
  };

  const handleQuickRoleChange = async () => {
    if (!selectedUserForRole) {
      addToast('Please choose a user to update.', 'info');
      return;
    }
    setIsUpdatingUserRole(true);
    try {
      await adminService.updateUserRole(selectedUserForRole, selectedNewRole);
      setUsers(prev => prev.map(u => u.uid === selectedUserForRole ? { ...u, role: selectedNewRole } : u));
      addToast(`Role updated to "${selectedNewRole}".`, 'success');
    } catch {
      addToast('Failed to update user role.', 'error');
    } finally {
      setIsUpdatingUserRole(false);
    }
  };

  const handleRunAuditScan = () => {
    setAuditRunning(true);
    setTimeout(() => {
      const shorts = videos.filter(v => v.isShort).length;
      const standard = videos.filter(v => !v.isShort).length;
      const missingThumbs = videos.filter(v => !v.thumbnailUrl || v.thumbnailUrl.trim() === '').length;
      const emptyDescs = videos.filter(v => !v.description || v.description.trim() === '').length;
      const totalViews = videos.reduce((acc, v) => acc + (v.viewsCount || 0), 0);
      const totalLikes = videos.reduce((acc, v) => acc + (v.likesCount || 0), 0);

      setAuditStats({
        totalVideos: videos.length,
        shortsCount: shorts,
        standardCount: standard,
        missingThumbnails: missingThumbs,
        emptyDescriptions: emptyDescs,
        totalPlatformViews: totalViews,
        totalLikes: totalLikes
      });
      setAuditRunning(false);
      addToast('Platform diagnostic scan complete!', 'success');
    }, 600);
  };

  const sortedUsers = React.useMemo(() => {
    return [...users].sort((a, b) => {
      const createdDiff = parseDateMs(b.createdAt) - parseDateMs(a.createdAt);
      if (createdDiff !== 0) return createdDiff;
      const updatedDiff = parseDateMs(b.updatedAt) - parseDateMs(a.updatedAt);
      if (updatedDiff !== 0) return updatedDiff;
      return (a.username || '').localeCompare(b.username || '');
    });
  }, [users]);

  const newestCreators = React.useMemo(() => sortedUsers.slice(0, 10), [sortedUsers]);

  const { onlinePresenceUsers, offlinePresenceUsers } = React.useMemo(() => {
    const online: User[] = [];
    const offline: User[] = [];
    users.forEach((u) => {
      if (isUserCurrentlyOnline(u.isOnline, u.lastSeen)) {
        online.push(u);
      } else {
        offline.push(u);
      }
    });

    online.sort((a, b) => {
      const seenDiff = parseDateMs(b.lastSeen) - parseDateMs(a.lastSeen);
      if (seenDiff !== 0) return seenDiff;
      return (a.displayName || a.username || '').localeCompare(b.displayName || b.username || '');
    });

    offline.sort((a, b) => {
      const aSeen = parseDateMs(a.lastSeen);
      const bSeen = parseDateMs(b.lastSeen);
      if (aSeen !== bSeen) return bSeen - aSeen;
      const updatedDiff = parseDateMs(b.updatedAt) - parseDateMs(a.updatedAt);
      if (updatedDiff !== 0) return updatedDiff;
      return (a.displayName || a.username || '').localeCompare(b.displayName || b.username || '');
    });

    return { onlinePresenceUsers: online, offlinePresenceUsers: offline };
  }, [users, presenceTick]);

  const filteredPresenceUsers = React.useMemo(() => {
    const q = presenceSearch.trim().toLowerCase();
    const matchesQuery = (u: User) =>
      !q || `${u.displayName || ''} ${u.username || ''} ${u.email || ''}`.toLowerCase().includes(q);

    const onlineList = presenceFilter === 'offline' ? [] : onlinePresenceUsers.filter(matchesQuery);
    const offlineList = presenceFilter === 'online' ? [] : offlinePresenceUsers.filter(matchesQuery);
    return {
      onlineList,
      offlineList,
      combined: [
        ...onlineList.map((user) => ({ user, isOnline: true as const })),
        ...offlineList.map((user) => ({ user, isOnline: false as const })),
      ],
    };
  }, [onlinePresenceUsers, offlinePresenceUsers, presenceFilter, presenceSearch]);

  const platformBreakdown = React.useMemo(() => {
    const appInstalled: User[] = [];
    const androidApk: User[] = [];
    const pwa: User[] = [];
    const apkDownloadedOnly: User[] = [];
    const webOnly: User[] = [];

    users.forEach((u) => {
      const status = getUserAppStatus(u);
      if (status.hasInstalledApp) {
        appInstalled.push(u);
      }
      if (status.hasAndroidApk) {
        androidApk.push(u);
      }
      if (status.hasPwa) {
        pwa.push(u);
      }
      if (!status.hasInstalledApp && status.hasApkDownloadClick) {
        apkDownloadedOnly.push(u);
      }
      if (!status.hasInstalledApp && !status.hasApkDownloadClick) {
        webOnly.push(u);
      }
    });

    const sortByRecentAppActivity = (list: User[]) =>
      [...list].sort((a, b) => {
        const aAppMs = Math.max(parseDateMs(a.lastAppSeenAt), parseDateMs(a.apkDownloadedAt), parseDateMs(a.lastSeen), parseDateMs(a.updatedAt));
        const bAppMs = Math.max(parseDateMs(b.lastAppSeenAt), parseDateMs(b.apkDownloadedAt), parseDateMs(b.lastSeen), parseDateMs(b.updatedAt));
        if (aAppMs !== bAppMs) return bAppMs - aAppMs;
        return (a.displayName || a.username || '').localeCompare(b.displayName || b.username || '');
      });

    return {
      appInstalled: sortByRecentAppActivity(appInstalled),
      androidApk: sortByRecentAppActivity(androidApk),
      pwa: sortByRecentAppActivity(pwa),
      apkDownloadedOnly: sortByRecentAppActivity(apkDownloadedOnly),
      webOnly: sortByRecentAppActivity(webOnly),
    };
  }, [users]);

  const filteredAppPlatformUsers = React.useMemo(() => {
    const baseList =
      appUsersFilter === 'android_apk'
        ? platformBreakdown.androidApk
        : appUsersFilter === 'pwa'
          ? platformBreakdown.pwa
          : appUsersFilter === 'apk_downloaded'
            ? platformBreakdown.apkDownloadedOnly
            : appUsersFilter === 'web_only'
              ? platformBreakdown.webOnly
              : platformBreakdown.appInstalled;

    const q = appUsersSearch.trim().toLowerCase();
    if (!q) return baseList;
    return baseList.filter((u) =>
      `${u.displayName || ''} ${u.username || ''} ${u.email || ''} ${u.appVersionName || ''} ${u.lastDeviceType || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [platformBreakdown, appUsersFilter, appUsersSearch]);

  const sortedStandardVideos = React.useMemo(() => {
    return [...videos]
      .filter(v => !v.isShort)
      .sort((a, b) => {
        const createdDiff = parseDateMs(b.createdAt) - parseDateMs(a.createdAt);
        if (createdDiff !== 0) return createdDiff;
        return parseDateMs(b.updatedAt) - parseDateMs(a.updatedAt);
      });
  }, [videos]);

  const newestVideos = React.useMemo(() => sortedStandardVideos.slice(0, 10), [sortedStandardVideos]);

  const sortedClips = React.useMemo(() => {
    return [...videos]
      .filter(v => Boolean(v.isShort))
      .sort((a, b) => {
        const createdDiff = parseDateMs(b.createdAt) - parseDateMs(a.createdAt);
        if (createdDiff !== 0) return createdDiff;
        return parseDateMs(b.updatedAt) - parseDateMs(a.updatedAt);
      });
  }, [videos]);

  const newestClips = React.useMemo(() => sortedClips.slice(0, 10), [sortedClips]);

  const normalizedSearchTerm = searchTerm.trim().toLowerCase();
  const filteredUsers = sortedUsers.filter(u =>
    `${u.username || ''} ${u.displayName || ''}`.toLowerCase().includes(normalizedSearchTerm)
  );

  const filteredVideos = videos.filter(v =>
    `${v.title || ''} ${v.creatorUsername || ''}`.toLowerCase().includes(normalizedSearchTerm)
  );

  const subtitleFilteredAll = React.useMemo(() => {
    return [...videos]
      .filter((v) => {
        if (subtitleTypeFilter === 'videos' && v.isShort) return false;
        if (subtitleTypeFilter === 'clips' && !v.isShort) return false;
        return matchesVideoSearchOrLink(v, subtitleSearch);
      })
      .sort((a, b) => {
        const createdDiff = parseDateMs(b.createdAt) - parseDateMs(a.createdAt);
        if (createdDiff !== 0) return createdDiff;
        return parseDateMs(b.updatedAt) - parseDateMs(a.updatedAt);
      });
  }, [videos, subtitleTypeFilter, subtitleSearch]);

  const pendingSubtitleVideos = React.useMemo(
    () => subtitleFilteredAll.filter((v) => !v.subtitleDone),
    [subtitleFilteredAll]
  );

  const doneSubtitleVideos = React.useMemo(() => {
    return subtitleFilteredAll
      .filter((v) => Boolean(v.subtitleDone))
      .sort((a, b) => parseDateMs(b.subtitleDoneAt) - parseDateMs(a.subtitleDoneAt));
  }, [subtitleFilteredAll]);

  const userVideoStatsMap = React.useMemo(() => {
    const map = new Map<string, { count: number; views: number; likes: number }>();
    videos.forEach((v) => {
      if (!v.creatorId) return;
      const prev = map.get(v.creatorId) || { count: 0, views: 0, likes: 0 };
      prev.count += 1;
      prev.views += Number(v.viewsCount || 0);
      prev.likes += Number(v.likesCount || 0);
      map.set(v.creatorId, prev);
    });
    return map;
  }, [videos]);

  const selectedStudioUser = React.useMemo(
    () => users.find((u) => u.uid === selectedStudioUserId) || null,
    [users, selectedStudioUserId]
  );

  const selectedStudioUserVideos = React.useMemo(
    () => (selectedStudioUser ? videos.filter((v) => v.creatorId === selectedStudioUser.uid) : []),
    [videos, selectedStudioUser]
  );

  const filteredStudioUsers = React.useMemo(() => {
    const q = studioUserSearch.trim().toLowerCase();
    return sortedUsers.filter((u) => {
      if (q) {
        const haystack = `${u.displayName || ''} ${u.username || ''} ${u.email || ''} ${u.uid || ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      const vStats = userVideoStatsMap.get(u.uid);
      const totalVideos = vStats?.count || u.videosCount || 0;
      if (studioUserFilter === 'monetized' && !u.isMonetized) return false;
      if (studioUserFilter === 'with_videos' && totalVideos <= 0) return false;
      if (studioUserFilter === 'verified' && !isUserVerified(u)) return false;
      return true;
    });
  }, [sortedUsers, studioUserSearch, studioUserFilter, userVideoStatsMap]);

  if (currentUserProfile?.role !== 'admin') {
    return (
      <div className="flex flex-col items-center justify-center py-36 px-4 text-center">
        <div className="w-14 h-14 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 flex items-center justify-center mb-4">
          <ShieldAlert className="w-7 h-7 text-rose-600 dark:text-rose-400" />
        </div>
        <h3 className="text-lg font-semibold text-slate-900 dark:text-white">Access Denied</h3>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5 max-w-sm">
          You do not have administrative privileges to access this console.
        </p>
      </div>
    );
  }

  const pendingWithdrawalsCount = withdrawalRequests.filter(r => r.status === 'pending').length;
  const pendingMonetizationsCount = monetizationRequests.filter(r => r.status === 'pending').length;
  const pendingVerificationsCount = verificationRequests.filter(r => r.status === 'pending').length;
  const pendingHelpCount = feedback.filter(f => f.type === 'help' && f.status === 'pending').length;
  const pendingFeedbackCount = feedback.filter(f => f.type !== 'help' && f.status === 'pending').length;
  const pendingReportsCount = reports.filter(r => r.status === 'pending').length;

  const navGroups: Array<{
    heading: string;
    items: Array<{
      id: AdminSection;
      label: string;
      icon: any;
      badge?: number;
      badgeTone?: 'amber' | 'blue' | 'rose';
      tag?: string;
    }>;
  }> = [
    {
      heading: 'Overview',
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      ],
    },
    {
      heading: 'Monetization & Payouts',
      items: [
        { id: 'monetization_requests', label: 'Monetization Queue', icon: ShieldCheck, badge: pendingMonetizationsCount, badgeTone: 'amber' },
        { id: 'withdrawals', label: 'Withdrawals (UPI)', icon: DollarSign, badge: pendingWithdrawalsCount, badgeTone: 'amber' },
        { id: 'paid_videos', label: 'Paid Videos & Earnings', icon: DollarSign },
        { id: 'payments_ads', label: 'Payments & Ads Setup', icon: Wallet },
        { id: 'advertising', label: 'Ad Campaigns', icon: Megaphone },
        { id: 'pro_members', label: 'Pro System (GoPro)', icon: Sparkles },
        { id: 'verification_requests', label: 'Verification Requests', icon: ShieldCheck, badge: pendingVerificationsCount, badgeTone: 'blue' },
      ],
    },
    {
      heading: 'Content & Creators',
      items: [
        { id: 'users', label: 'User Accounts', icon: Users },
        { id: 'locations', label: 'User Locations', icon: MapPin },
        { id: 'user_studio', label: 'User Studio Inspector', icon: MonitorPlay },
        { id: 'videos', label: 'Videos & Clips', icon: VideoIcon },
        { id: 'subtitles', label: 'Subtitles & Captions', icon: Subtitles },
        { id: 'sounds', label: 'Sound Library', icon: Music },
      ],
    },
    {
      heading: 'Compliance & Operations',
      items: [
        { id: 'reports', label: 'Reports', icon: AlertTriangle, badge: pendingReportsCount, badgeTone: 'amber' },
        { id: 'grievances', label: 'Grievance Management', icon: ShieldAlert },
        { id: 'help_requests', label: 'Help Requests', icon: HelpCircle, badge: pendingHelpCount, badgeTone: 'amber' },
        { id: 'feedback', label: 'Feedback', icon: MessageSquare, badge: pendingFeedbackCount, badgeTone: 'blue' },
        { id: 'storage', label: 'Cloud Storage', icon: Cloud },
        { id: 'trash', label: 'Trash Vault', icon: Archive },
        { id: 'newsletter', label: 'Newsletter & Tips', icon: Mail },
        { id: 'tools', label: 'Platform Tools', icon: Wrench },
        { id: 'mobile_api', label: 'Mobile App & APK', icon: Smartphone, tag: 'APK' },
        { id: 'firebase_edit', label: 'Firebase Live Editor', icon: Database, tag: 'Live' },
      ],
    },
  ];

  const sectionMeta: Record<AdminSection, { title: string; subtitle: string }> = {
    dashboard: {
      title: 'Dashboard',
      subtitle: 'Live overview of platform activity, presence, and queues requiring review.',
    },
    users: {
      title: 'User Accounts',
      subtitle: 'Inspect creator accounts, verification status, roles, and wallet balances.',
    },
    locations: {
      title: 'User Locations & Countries',
      subtitle: 'See which country, city, state, and timezone each registered user comes from.',
    },
    user_studio: {
      title: 'User Studio Inspector',
      subtitle: 'Read-only mirror of any creator’s Studio tabs — Dashboard, Content, Analytics, Comments, and Earn.',
    },
    videos: {
      title: 'Videos & Clips',
      subtitle: 'Moderate published videos and shorts, edit captions, or archive items to the vault.',
    },
    subtitles: {
      title: 'Subtitles & Captions',
      subtitle: 'Search any video by title or link, add viewer captions (CC), and tick completed videos to move them to Done.',
    },
    firebase_edit: {
      title: 'Firebase Live Video Editor',
      subtitle: 'Directly inspect and update real video titles, views, likes, and metrics in Firestore.',
    },
    paid_videos: {
      title: 'Paid Videos & Earnings',
      subtitle: 'Track paid video unlocks, pricing, and creator wallet settlement totals.',
    },
    withdrawals: {
      title: 'Creator Withdrawals',
      subtitle: 'Review pending UPI withdrawal requests, settle payouts, or refund declined claims.',
    },
    monetization_requests: {
      title: 'Monetization Review Queue',
      subtitle: 'Audit creator eligibility (500 followers + 1,000 watch hours or 1M Clips views), watch authenticity, and approve Partner Program access.',
    },
    verification_requests: {
      title: 'Verification Requests',
      subtitle: 'Audit creator identity submissions and manage verified Blue Tick channel badges.',
    },
    newsletter: {
      title: 'Newsletter & Tips',
      subtitle: 'Broadcast official Team SocialIndia notifications to subscribed creators.',
    },
    reports: {
      title: 'Reports',
      subtitle: 'Review flagged content and account reports and send status updates to reporters.',
    },
    grievances: {
      title: 'Grievance Management',
      subtitle: 'Review private grievance submissions and record administrative resolutions.',
    },
    help_requests: {
      title: 'Help & Support Requests',
      subtitle: 'Review Help Center tickets, contact details, and reply via user notifications.',
    },
    feedback: {
      title: 'Feedback & Support',
      subtitle: 'Review community feedback and support submissions.',
    },
    storage: {
      title: 'Cloud Storage & CDN',
      subtitle: 'Monitor CDN usage across uploaded videos and configure global upload credentials.',
    },
    trash: {
      title: '180-Day Compliance Vault',
      subtitle: 'Restore accidentally removed records or permanently purge archived items.',
    },
    tools: {
      title: 'Operations & Diagnostics',
      subtitle: 'Manage site-wide announcements, run content diagnostics, and update user roles.',
    },
    sounds: {
      title: 'Sound Library',
      subtitle: 'Manage background audio tracks and cover artwork for Clips creators.',
    },
    advertising: {
      title: 'Ad Campaigns',
      subtitle: 'Monitor active sponsored campaigns, spend limits, and engagement metrics.',
    },
    pro_members: {
      title: 'Pro Members',
      subtitle: 'Manage creator Pro packages and verified badge status.',
    },
    payments_ads: {
      title: 'Payments & Ads Setup',
      subtitle: 'Configure monetization rules, AdSense units, and review payout activity.',
    },
    settings: { title: 'Settings', subtitle: 'Platform configuration.' },
    languages: { title: 'Languages', subtitle: 'Language preferences.' },
    movies: { title: 'Movies', subtitle: 'Movies catalog.' },
    articles: { title: 'Articles', subtitle: 'Articles management.' },
    categories: { title: 'Categories', subtitle: 'Content categories.' },
    design: { title: 'Design', subtitle: 'Design preferences.' },
    pages: { title: 'Pages', subtitle: 'Static pages.' },
    sitemap: { title: 'Sitemap', subtitle: 'Sitemap index.' },
    mobile_api: {
      title: 'Mobile App & APK Updates',
      subtitle: 'Manage Android APK version rollout, release notes, and mandatory in-app updates.',
    },
    backup: { title: 'Backup', subtitle: 'Backup snapshots.' },
    system_status: { title: 'System Status', subtitle: 'Runtime health.' },
    changelogs: { title: 'Changelogs', subtitle: 'Release notes.' },
    faq_docs: { title: 'FAQ & Docs', subtitle: 'Documentation.' },
  };

  const currentMeta = sectionMeta[activeSection] || sectionMeta.dashboard;

  const handleSelectSection = (id: AdminSection) => {
    setActiveSection(id);
    setMobileNavOpen(false);
  };

  const handleManualRefresh = async () => {
    setIsRefreshingAll(true);
    try {
      await loadData();
      addToast('Admin data refreshed.', 'info');
    } finally {
      setIsRefreshingAll(false);
    }
  };

  return (
    <div className="admin-workspace flex min-h-screen flex-col gap-5 px-3 py-4 sm:px-5 lg:flex-row lg:gap-6 lg:px-6 lg:py-6">
      {/* Mobile Section Trigger Bar */}
      <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#111318] lg:hidden">
        <button
          type="button"
          onClick={() => setMobileNavOpen((prev) => !prev)}
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
        >
          <Menu className="w-4 h-4 text-slate-500" />
          <span>Menu: {currentMeta.title}</span>
        </button>
        <button
          type="button"
          onClick={handleManualRefresh}
          disabled={isRefreshingAll}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingAll ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Responsive Sidebar Navigation */}
      <aside
        className={`${
          mobileNavOpen ? 'block' : 'hidden'
        } lg:block w-full shrink-0 self-start rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#111318] lg:sticky lg:top-20 lg:w-64 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto scrollbar-none select-none`}
      >
        <nav aria-label="Admin sections" className="space-y-4">
          {navGroups.map((group) => (
            <div key={group.heading} className="space-y-0.5">
              <p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {group.heading}
              </p>
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                const isDestructive = item.id === 'trash';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectSection(item.id)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
                      isActive
                        ? isDestructive
                          ? 'bg-rose-600 text-white font-semibold'
                          : 'bg-blue-600 text-white font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive
                            ? 'text-white'
                            : isDestructive
                              ? 'text-rose-500'
                              : 'text-slate-400 dark:text-slate-500'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[11px] font-mono font-semibold tabular-nums shrink-0 ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : item.badgeTone === 'amber'
                              ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                              : 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                    {item.tag && !item.badge && (
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide shrink-0 ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                        }`}
                      >
                        {item.tag}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>

      {/* Main Content Area */}
      <main
        ref={adminMainRef}
        className="admin-main min-w-0 flex-1 space-y-6"
      >
        {/* Console Section Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mb-1">
              <span>Admin</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              <span className="font-medium text-slate-700 dark:text-slate-200">{currentMeta.title}</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              {currentMeta.title}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              {currentMeta.subtitle}
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {(activeSection === 'users' || activeSection === 'videos') && (
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder={`Search ${activeSection}...`}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            )}

            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={isRefreshingAll}
              className="hidden lg:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#111318] dark:text-slate-200 dark:hover:bg-slate-800/80 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingAll ? 'animate-spin' : ''}`} />
              <span>{isRefreshingAll ? 'Refreshing...' : 'Refresh'}</span>
            </button>
          </div>
        </div>

        {loading ? (
          <div className="space-y-6 animate-pulse">
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="h-24 rounded-xl bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div className="h-3 w-20 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-6 w-14 rounded bg-slate-200 dark:bg-slate-800" />
                </div>
              ))}
            </div>
            <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="flex items-center gap-4">
                  <div className="w-9 h-9 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-2/5 rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="h-2.5 w-1/4 rounded bg-slate-200 dark:bg-slate-800" />
                  </div>
                  <div className="h-7 w-20 rounded-lg bg-slate-200 dark:bg-slate-800" />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            {/* Monetization & Ads Setup Panel */}
            {activeSection === 'payments_ads' && (
              <AdminExtraTabs
                activeSection={activeSection}
                users={users}
                withdrawalRequests={withdrawalRequests}
                onApproveWithdrawal={handleOpenApproveModal}
                onRejectWithdrawal={handleOpenRejectModal}
                onDeleteWithdrawal={handleDeleteWithdrawalRequest}
                onNavigateSection={setActiveSection}
                addToast={addToast}
              />
            )}

            {/* Dashboard Section */}
            {activeSection === 'dashboard' && (
              <div className="space-y-6">
                {/* Actionable Alert Strips */}
                {(pendingWithdrawalsCount > 0 || pendingVerificationsCount > 0 || pendingMonetizationsCount > 0) && (
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    {pendingMonetizationsCount > 0 && (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-white dark:bg-[#111318] p-4">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                            <ShieldCheck className="w-4.5 h-4.5" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                                Monetization Review Queue
                              </h4>
                              <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 tabular-nums">
                                {pendingMonetizationsCount} pending
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              Creators awaiting Partner Program approval and Paid Video/Clip unlock.
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveSection('monetization_requests')}
                          className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer transition-colors shrink-0"
                        >
                          Review monetization
                        </button>
                      </div>
                    )}

                    {pendingWithdrawalsCount > 0 && (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-200 dark:border-amber-900/50 border-l-4 border-l-amber-500 bg-white dark:bg-[#111318] p-4">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                            <DollarSign className="w-4.5 h-4.5" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                                Pending UPI Payouts
                              </h4>
                              <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 tabular-nums">
                                {pendingWithdrawalsCount} pending
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                              Total <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">₹{withdrawalRequests.filter(r => r.status === 'pending').reduce((acc, r) => acc + (r.amount || 0), 0).toFixed(2)}</span> awaiting Paytm / UPI settlement.
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveSection('withdrawals')}
                          className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold cursor-pointer transition-colors shrink-0"
                        >
                          Review payouts
                        </button>
                      </div>
                    )}

                    {pendingVerificationsCount > 0 && (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-blue-200 dark:border-blue-900/50 border-l-4 border-l-blue-600 bg-white dark:bg-[#111318] p-4">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                            <ShieldCheck className="w-4.5 h-4.5" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                                Channel Verification Queue
                              </h4>
                              <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 tabular-nums">
                                {pendingVerificationsCount} pending
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              Creator identity documents submitted for Blue Tick review.
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveSection('verification_requests')}
                          className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer transition-colors shrink-0"
                        >
                          Review applications
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Stats Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
                  <StatCard icon={Users} label="Total Users" value={users.length} color="blue" />
                  <StatCard icon={Smartphone} label="App Users" value={platformBreakdown.appInstalled.length} color="emerald" />
                  <StatCard icon={ShieldCheck} label="Pending Verifications" value={pendingVerificationsCount} color="indigo" />
                  <StatCard icon={VideoIcon} label="Total Videos" value={videos.length} color="indigo" />
                  <StatCard icon={DollarSign} label="Pending Payouts" value={pendingWithdrawalsCount} color="emerald" />
                  <StatCard icon={AlertTriangle} label="Pending Reports" value={pendingReportsCount} color="amber" />
                </div>

                {/* Live Online & Offline Users */}
                <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-5 overflow-hidden">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800 mb-3">
                    <div className="flex items-center gap-3 flex-wrap">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                        <span>User Presence</span>
                      </h3>
                      <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200/70 dark:border-emerald-900/50">
                          {onlinePresenceUsers.length} online
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                          {offlinePresenceUsers.length} offline
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={presenceSearch}
                          onChange={(e) => setPresenceSearch(e.target.value)}
                          placeholder="Filter by name or handle..."
                          className="pl-8 pr-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 w-48 sm:w-56"
                        />
                      </div>

                      <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        {(['all', 'online', 'offline'] as const).map((tab) => (
                          <button
                            key={tab}
                            type="button"
                            onClick={() => setPresenceFilter(tab)}
                            className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer ${
                              presenceFilter === tab
                                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {tab}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="max-h-[400px] overflow-y-auto pr-1 space-y-1">
                    {filteredPresenceUsers.onlineList.length > 0 && (
                      <div className="px-2 pt-1 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        <span>Online Now ({filteredPresenceUsers.onlineList.length})</span>
                      </div>
                    )}

                    {filteredPresenceUsers.onlineList.map((u) => {
                      const presence = formatWhatsAppPresence(u.isOnline, u.lastSeen);
                      const lastSeenMs = parseDateMs(u.lastSeen);
                      const exactLastSeen = lastSeenMs ? new Date(lastSeenMs).toLocaleString() : 'Active now';
                      const appStatus = getUserAppStatus(u);
                      const isUsingAppNow = appStatus.currentPlatform === 'android_apk' || appStatus.currentPlatform === 'pwa';
                      return (
                        <div
                          key={u.uid}
                          onClick={() => navigate('creator', u.username)}
                          className="py-2 px-3 flex items-center justify-between gap-3 rounded-lg bg-emerald-50/40 dark:bg-emerald-950/15 hover:bg-emerald-50 dark:hover:bg-emerald-950/25 border border-emerald-200/60 dark:border-emerald-900/30 transition-colors cursor-pointer group"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="relative shrink-0">
                              <div className="w-9 h-9 rounded-full bg-slate-800 dark:bg-slate-700 text-white flex items-center justify-center font-semibold text-xs overflow-hidden">
                                {u.photoURL ? (
                                  <img src={u.photoURL} alt={u.displayName || u.username} className="w-full h-full object-cover" />
                                ) : (
                                  getInitials(u.displayName || u.username || 'U')
                                )}
                              </div>
                              <span
                                title="Online"
                                className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#111318]"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                  {u.displayName || u.username || 'Unnamed User'}
                                </p>
                                {isUserVerified(u) && (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                @{u.username}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0" title={exactLastSeen}>
                            {appStatus.currentPlatform && (
                              <span
                                className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                                  isUsingAppNow
                                    ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200/70 dark:border-blue-800'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                {isUsingAppNow ? <Smartphone className="w-3 h-3" /> : <Globe className="w-3 h-3" />}
                                {appStatus.currentPlatform === 'android_apk'
                                  ? `APK${appStatus.appVersionName ? ` v${appStatus.appVersionName}` : ''}`
                                  : appStatus.currentPlatform === 'pwa'
                                    ? 'PWA App'
                                    : 'Web'}
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              {presence.label}
                            </span>
                            <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-slate-700 dark:group-hover:text-white" />
                          </div>
                        </div>
                      );
                    })}

                    {filteredPresenceUsers.offlineList.length > 0 && (
                      <div className={`px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5 ${
                        filteredPresenceUsers.onlineList.length > 0 ? 'pt-4 mt-2 border-t border-slate-100 dark:border-slate-800' : 'pt-1'
                      }`}>
                        <span className="w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-slate-600" />
                        <span>Offline Users ({filteredPresenceUsers.offlineList.length})</span>
                      </div>
                    )}

                    {filteredPresenceUsers.offlineList.map((u) => {
                      const presence = formatWhatsAppPresence(u.isOnline, u.lastSeen);
                      const lastSeenMs = parseDateMs(u.lastSeen);
                      const exactLastSeen = lastSeenMs ? new Date(lastSeenMs).toLocaleString() : 'Last seen unavailable';
                      const relLastSeen = lastSeenMs ? formatTimeAgo(u.lastSeen) : '';
                      const appStatus = getUserAppStatus(u);
                      const hasApp = appStatus.hasInstalledApp;
                      return (
                        <div
                          key={u.uid}
                          onClick={() => navigate('creator', u.username)}
                          className="py-2 px-3 flex items-center justify-between gap-3 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-900/60 border border-transparent hover:border-slate-200 dark:hover:border-slate-800 transition-colors cursor-pointer group"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="relative shrink-0">
                              <div className="w-9 h-9 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center font-semibold text-xs overflow-hidden">
                                {u.photoURL ? (
                                  <img src={u.photoURL} alt={u.displayName || u.username} className="w-full h-full object-cover opacity-90" />
                                ) : (
                                  getInitials(u.displayName || u.username || 'U')
                                )}
                              </div>
                              <span
                                title="Offline"
                                className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-slate-400 dark:bg-slate-600 ring-2 ring-white dark:ring-[#111318]"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                  {u.displayName || u.username || 'Unnamed User'}
                                </p>
                                {isUserVerified(u) && (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                @{u.username}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 text-right" title={exactLastSeen}>
                            {(hasApp || appStatus.currentPlatform) && (
                              <span
                                className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                                  hasApp
                                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/70 dark:border-emerald-900/50'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                {hasApp ? <Smartphone className="w-3 h-3" /> : <Globe className="w-3 h-3" />}
                                {appStatus.hasAndroidApk
                                  ? `APK${appStatus.appVersionName ? ` v${appStatus.appVersionName}` : ''}`
                                  : appStatus.hasPwa
                                    ? 'PWA App'
                                    : 'Web'}
                              </span>
                            )}
                            <div className="flex flex-col items-end">
                              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                                {lastSeenMs ? presence.label : 'Offline'}
                              </span>
                              {relLastSeen && (
                                <span className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5 pr-1 tabular-nums">
                                  {relLastSeen}
                                </span>
                              )}
                            </div>
                            <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-slate-700 dark:group-hover:text-white" />
                          </div>
                        </div>
                      );
                    })}

                    {filteredPresenceUsers.combined.length === 0 && (
                      <div className="py-10 text-center text-xs font-medium text-slate-500 dark:text-slate-400">
                        {presenceFilter === 'online'
                          ? 'No users are currently online.'
                          : presenceFilter === 'offline'
                            ? 'No offline users match your filter.'
                            : 'No users found.'}
                      </div>
                    )}
                  </div>
                </div>

                {/* App Downloads & Installed Platform Users */}
                <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-5 overflow-hidden">
                  <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800 mb-3">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                          <Smartphone className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span>App Users &amp; Platform Breakdown</span>
                        </h3>
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200/70 dark:border-emerald-900/50 tabular-nums">
                          {platformBreakdown.appInstalled.length} installed
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums">
                        <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-900/50">
                          {platformBreakdown.androidApk.length} Android APK
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-900/50">
                          {platformBreakdown.pwa.length} PWA App
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-900/50">
                          {platformBreakdown.apkDownloadedOnly.length} APK Downloaded
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                          {platformBreakdown.webOnly.length} Web Only
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={appUsersSearch}
                          onChange={(e) => setAppUsersSearch(e.target.value)}
                          placeholder="Search user or version..."
                          className="pl-8 pr-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 w-44 sm:w-52"
                        />
                      </div>

                      <div className="inline-flex flex-wrap items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        {([
                          { id: 'app_installed', label: 'App Installed' },
                          { id: 'android_apk', label: 'Android APK' },
                          { id: 'pwa', label: 'PWA' },
                          { id: 'apk_downloaded', label: 'Downloaded APK' },
                          { id: 'web_only', label: 'Web Only' },
                        ] as const).map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setAppUsersFilter(tab.id)}
                            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                              appUsersFilter === tab.id
                                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="max-h-[380px] overflow-y-auto pr-1 space-y-1.5">
                    {filteredAppPlatformUsers.map((u) => {
                      const status = getUserAppStatus(u);
                      const isOnlineNow = isUserCurrentlyOnline(u.isOnline, u.lastSeen);
                      const lastAppActivity = u.lastAppSeenAt || u.apkDownloadedAt || u.lastSeen;
                      const relAppActivity = lastAppActivity ? formatTimeAgo(lastAppActivity) : '';
                      const deviceLabel =
                        status.deviceType === 'android'
                          ? 'Android'
                          : status.deviceType === 'ios'
                            ? 'iOS'
                            : status.deviceType === 'desktop'
                              ? 'Desktop'
                              : '';

                      return (
                        <div
                          key={u.uid}
                          onClick={() => navigate('creator', u.username)}
                          className="py-2.5 px-3 flex items-center justify-between gap-3 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-900/60 border border-slate-100 dark:border-slate-800/80 transition-colors cursor-pointer group"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="relative shrink-0">
                              <div className="w-9 h-9 rounded-full bg-slate-800 dark:bg-slate-700 text-white flex items-center justify-center font-semibold text-xs overflow-hidden">
                                {u.photoURL ? (
                                  <img src={u.photoURL} alt={u.displayName || u.username} className="w-full h-full object-cover" />
                                ) : (
                                  getInitials(u.displayName || u.username || 'U')
                                )}
                              </div>
                              <span
                                title={isOnlineNow ? 'Online' : 'Offline'}
                                className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full ring-2 ring-white dark:ring-[#111318] ${
                                  isOnlineNow ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-slate-600'
                                }`}
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                  {u.displayName || u.username || 'Unnamed User'}
                                </p>
                                {isUserVerified(u) && (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                @{u.username}
                                {deviceLabel ? ` · ${deviceLabel}` : ''}
                                {status.currentPlatform === 'web' && status.hasInstalledApp ? ' · Currently on Web' : ''}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 text-right">
                            <div className="flex flex-col items-end gap-0.5">
                              {status.hasAndroidApk ? (
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-900/50 tabular-nums">
                                  <Smartphone className="w-3 h-3 shrink-0" />
                                  Android APK{status.appVersionName ? ` v${status.appVersionName}` : ''}
                                </span>
                              ) : status.hasPwa ? (
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-900/50">
                                  <Smartphone className="w-3 h-3 shrink-0" />
                                  PWA App
                                </span>
                              ) : status.hasApkDownloadClick ? (
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-900/50">
                                  <Download className="w-3 h-3 shrink-0" />
                                  APK Downloaded
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                  <Globe className="w-3 h-3 shrink-0" />
                                  Web Browser
                                </span>
                              )}

                              {relAppActivity && (
                                <span className="text-[10px] text-slate-400 dark:text-slate-500 pr-0.5 tabular-nums">
                                  {status.hasInstalledApp ? `App active ${relAppActivity}` : status.hasApkDownloadClick ? `Downloaded ${relAppActivity}` : `Seen ${relAppActivity}`}
                                </span>
                              )}
                            </div>
                            <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-slate-700 dark:group-hover:text-white" />
                          </div>
                        </div>
                      );
                    })}

                    {filteredAppPlatformUsers.length === 0 && (
                      <div className="py-10 text-center text-xs font-medium text-slate-500 dark:text-slate-400">
                        {appUsersFilter === 'app_installed'
                          ? 'No users detected on the installed Android APK or PWA yet. Users appear automatically as soon as they open the app.'
                          : appUsersFilter === 'android_apk'
                            ? 'No Android APK sessions recorded yet.'
                            : appUsersFilter === 'pwa'
                              ? 'No installed PWA sessions recorded yet.'
                              : appUsersFilter === 'apk_downloaded'
                                ? 'No pending APK download clicks.'
                                : 'No web-only users match your filter.'}
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  {/* Newest Creators */}
                  <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-5 overflow-hidden">
                    <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 dark:border-slate-800 mb-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                        <Users className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <span>Newest Creators</span>
                      </h3>
                      <button type="button" onClick={() => setActiveSection('users')} className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer tabular-nums">
                        View all ({sortedUsers.length})
                      </button>
                    </div>

                    <div className="divide-y divide-slate-100 dark:divide-slate-800/70 max-h-[360px] overflow-y-auto pr-1">
                      {newestCreators.map(u => {
                        const joinedLabel = formatTimeAgo(u.createdAt) || (parseDateMs(u.createdAt) ? formatShortDate(u.createdAt) : '');
                        return (
                          <div key={u.uid} className="py-2.5 flex items-center justify-between gap-2 group hover:bg-slate-50 dark:hover:bg-slate-900/50 px-2 rounded-lg transition-colors">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-full bg-slate-800 dark:bg-slate-700 text-white flex items-center justify-center font-semibold text-xs shrink-0 overflow-hidden">
                                {u.photoURL ? <img src={u.photoURL} className="w-full h-full object-cover" /> : getInitials(u.displayName)}
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{u.displayName || u.username}</p>
                                <p className="text-[11px] text-slate-500 truncate">
                                  @{u.username}{joinedLabel ? ` · ${joinedLabel}` : ''}
                                </p>
                              </div>
                            </div>
                            <button type="button" onClick={() => navigate('creator', u.username)} className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg transition-colors cursor-pointer shrink-0">
                              <ChevronRight className="w-4 h-4" />
                            </button>
                          </div>
                        );
                      })}
                      {newestCreators.length === 0 && (
                        <div className="py-10 text-center text-xs font-medium text-slate-500 dark:text-slate-400">
                          No registered creators found yet.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Urgent Reports */}
                  <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-5 overflow-hidden">
                    <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 dark:border-slate-800 mb-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-500" />
                        <span>Urgent Reports</span>
                      </h3>
                      <button type="button" onClick={() => setActiveSection('reports')} className="text-xs font-medium text-amber-600 dark:text-amber-400 hover:underline cursor-pointer">
                        View all
                      </button>
                    </div>

                    <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {reports.filter(r => r.status === 'pending').slice(0, 5).map(r => (
                        <div key={r.reportId} className="py-3 space-y-1.5 hover:bg-slate-50 dark:hover:bg-slate-900/50 px-2 rounded-lg transition-colors">
                          <div className="flex justify-between items-center gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-900/40 px-2 py-0.5 rounded-md">
                              {r.reason}
                            </span>
                            <span className="text-[11px] text-slate-400 tabular-nums">{formatTimeAgo(r.createdAt)}</span>
                          </div>
                          <p className="text-xs text-slate-700 dark:text-slate-300 line-clamp-1">{r.details || 'No details provided'}</p>
                          <button type="button" onClick={() => setActiveSection('reports')} className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">
                            Review report &rarr;
                          </button>
                        </div>
                      ))}
                      {reports.filter(r => r.status === 'pending').length === 0 && (
                        <div className="py-12 text-center">
                          <CheckCircle className="w-8 h-8 text-emerald-500 mx-auto mb-2 opacity-70" />
                          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">All caught up. No pending reports.</p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Newest Videos & Newest Clips */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  {/* Newest Videos */}
                  <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-5 overflow-hidden">
                    <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 dark:border-slate-800 mb-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                        <VideoIcon className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <span>Newest Videos</span>
                      </h3>
                      <button type="button" onClick={() => setActiveSection('videos')} className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer tabular-nums">
                        View all ({sortedStandardVideos.length})
                      </button>
                    </div>

                    <div className="divide-y divide-slate-100 dark:divide-slate-800/70 max-h-[360px] overflow-y-auto pr-1">
                      {newestVideos.map(v => {
                        const uploadedLabel = formatTimeAgo(v.createdAt) || (parseDateMs(v.createdAt) ? formatShortDate(v.createdAt) : '');
                        return (
                          <div
                            key={v.videoId}
                            onClick={() => navigate('watch', v.videoId)}
                            className="py-2.5 flex items-center justify-between gap-3 group hover:bg-slate-50 dark:hover:bg-slate-900/50 px-2 rounded-lg transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <div className="relative w-20 h-11 rounded-lg bg-slate-200 dark:bg-slate-800 overflow-hidden shrink-0 border border-slate-200/70 dark:border-slate-700/60">
                                {v.thumbnailUrl ? (
                                  <img src={v.thumbnailUrl} alt={v.title} className="w-full h-full object-cover" loading="lazy" />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center text-slate-400">
                                    <Play className="w-4 h-4" />
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate group-hover:text-blue-600 dark:group-hover:text-blue-400">
                                  {v.title || 'Untitled Video'}
                                </p>
                                <div className="flex items-center gap-1.5 text-[11px] text-slate-500 truncate mt-0.5 tabular-nums">
                                  <span className="truncate">@{v.creatorUsername || 'creator'}</span>
                                  {uploadedLabel && <span>· {uploadedLabel}</span>}
                                  <span>· {formatViews(v.viewsCount || 0)} views</span>
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase ${
                                v.status === 'published'
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                              }`}>
                                {v.status}
                              </span>
                              <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-slate-700 dark:group-hover:text-white" />
                            </div>
                          </div>
                        );
                      })}
                      {newestVideos.length === 0 && (
                        <div className="py-10 text-center text-xs font-medium text-slate-500 dark:text-slate-400">
                          No videos uploaded yet.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Newest Clips */}
                  <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-5 overflow-hidden">
                    <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 dark:border-slate-800 mb-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                        <Film className="w-4 h-4 text-rose-500" />
                        <span>Newest Clips</span>
                      </h3>
                      <button type="button" onClick={() => setActiveSection('videos')} className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline cursor-pointer tabular-nums">
                        View all ({sortedClips.length})
                      </button>
                    </div>

                    <div className="divide-y divide-slate-100 dark:divide-slate-800/70 max-h-[360px] overflow-y-auto pr-1">
                      {newestClips.map(clip => {
                        const uploadedLabel = formatTimeAgo(clip.createdAt) || (parseDateMs(clip.createdAt) ? formatShortDate(clip.createdAt) : '');
                        return (
                          <div
                            key={clip.videoId}
                            onClick={() => navigate('shorts', clip.videoId)}
                            className="py-2.5 flex items-center justify-between gap-3 group hover:bg-slate-50 dark:hover:bg-slate-900/50 px-2 rounded-lg transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <div className="relative w-10 h-14 rounded-lg bg-slate-200 dark:bg-slate-800 overflow-hidden shrink-0 border border-slate-200/70 dark:border-slate-700/60">
                                {clip.thumbnailUrl ? (
                                  <img src={clip.thumbnailUrl} alt={clip.title} className="w-full h-full object-cover" loading="lazy" />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center text-slate-400">
                                    <Film className="w-4 h-4" />
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate group-hover:text-rose-600 dark:group-hover:text-rose-400">
                                  {clip.title || 'Untitled Clip'}
                                </p>
                                <div className="flex items-center gap-1.5 text-[11px] text-slate-500 truncate mt-0.5 tabular-nums">
                                  <span className="truncate">@{clip.creatorUsername || 'creator'}</span>
                                  {uploadedLabel && <span>· {uploadedLabel}</span>}
                                  <span>· {formatViews(clip.viewsCount || 0)} views</span>
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase ${
                                clip.status === 'published'
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                              }`}>
                                {clip.status}
                              </span>
                              <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-slate-700 dark:group-hover:text-white" />
                            </div>
                          </div>
                        );
                      })}
                      {newestClips.length === 0 && (
                        <div className="py-10 text-center text-xs font-medium text-slate-500 dark:text-slate-400">
                          No clips uploaded yet.
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Quick Browser Tools */}
                <div className="pt-2">
                  <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Quick Browser Tools
                  </h3>
                  <AdminQuickTools addToast={addToast} />
                </div>
              </div>
            )}

            {/* Users Section */}
            {activeSection === 'users' && (
              <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between flex-wrap gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Registered Accounts & Security Audits</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Manage user accounts, credit wallet funds, and review password audit details.</p>
                  </div>
                  <span className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                    {filteredUsers.length} accounts
                  </span>
                </div>

                <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                  {filteredUsers.map(u => {
                    const userStatus = u.status || 'active';
                    const userRole = String(u.role || 'user');
                    const isVerifiedCreator = isUserVerified(u);
                    const hasPendingVerification = !isVerifiedCreator && verificationRequests.some(r => r.userId === u.uid && r.status === 'pending');

                    return (
                      <div
                        key={u.uid}
                        className="p-4 sm:px-5 sm:py-4 hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors flex flex-col gap-3"
                      >
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
                          {/* User Identity */}
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center font-semibold text-xs shrink-0 overflow-hidden border border-slate-200 dark:border-slate-700">
                              {u.photoURL ? <img src={u.photoURL} alt={u.displayName || u.username || 'User'} className="w-full h-full object-cover" /> : getInitials(u.displayName || u.username || 'U')}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <p className="font-semibold text-sm text-slate-900 dark:text-white truncate max-w-[220px] sm:max-w-xs">
                                  {u.displayName || u.username || 'Unnamed User'}
                                </p>
                                <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide ${userStatus === 'active' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400' : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400'}`}>
                                  {userStatus}
                                </span>
                                <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-medium text-slate-600 dark:text-slate-300 uppercase">
                                  {userRole}
                                </span>
                                {isVerifiedCreator ? (
                                  <span className="px-1.5 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-400 font-semibold text-[10px] inline-flex items-center gap-1" title="Verified Blue Tick">
                                    <CheckCircle2 className="w-3 h-3 text-sky-500" />
                                    Verified
                                  </span>
                                ) : hasPendingVerification ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setActiveSection('verification_requests');
                                      setVerificationFilter('pending');
                                      setVerificationSearch(u.username || '');
                                    }}
                                    className="px-1.5 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 font-semibold text-[10px] cursor-pointer hover:underline inline-flex items-center gap-1"
                                    title="Verification request pending review"
                                  >
                                    <Clock className="w-3 h-3" />
                                    Review Req
                                  </button>
                                ) : null}
                              </div>
                              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                @{u.username || 'user'}{u.email ? ` • ${u.email}` : ''}
                              </p>
                            </div>
                          </div>

                          {/* Action Buttons */}
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedStudioUserId(u.uid);
                                setActiveSection('user_studio');
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                              className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-medium cursor-pointer inline-flex items-center gap-1 transition-colors"
                              title="Inspect what shows in this user's Creator Studio"
                            >
                              <MonitorPlay className="w-3.5 h-3.5" />
                              <span>Studio</span>
                            </button>

                            <button
                              type="button"
                              disabled={togglingBlueTickUid === u.uid}
                              onClick={() => handleToggleBlueTick(u)}
                              className={`px-2.5 py-1.5 rounded-lg font-medium text-xs transition-colors cursor-pointer border inline-flex items-center gap-1 disabled:opacity-60 ${
                                isVerifiedCreator
                                  ? 'bg-sky-50 border-sky-200 text-sky-700 hover:bg-sky-100 dark:bg-sky-950/30 dark:border-sky-800 dark:text-sky-300'
                                  : 'bg-sky-600 hover:bg-sky-700 border-sky-600 text-white'
                              }`}
                              title={isVerifiedCreator ? 'Click to revoke Blue Tick badge' : 'Click to grant Blue Tick badge'}
                            >
                              {togglingBlueTickUid === u.uid ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>{isVerifiedCreator ? 'Blue Tick' : '+ Blue Tick'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleMonetization(u.uid, u.isMonetized || false)}
                              className={`px-2.5 py-1.5 rounded-lg font-medium text-xs transition-colors cursor-pointer border inline-flex items-center gap-1 ${
                                u.isMonetized
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-400'
                                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300'
                              }`}
                              title="Click to instantly bypass criteria and toggle monetization"
                            >
                              {u.isMonetized ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Monetized</span>
                                </>
                              ) : (
                                <span>Enable Monetization</span>
                              )}
                            </button>

                            {u.isMonetized ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setBonusModalUser(u);
                                  setBonusAmount(50);
                                  setBonusReason('Admin Promotion Bonus');
                                }}
                                className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-lg text-xs font-medium cursor-pointer inline-flex items-center gap-1 transition-colors"
                                title="Add Admin Reward / Bonus Funds to monetized user"
                              >
                                <Gift className="w-3.5 h-3.5" />
                                <span>+ Reward (₹)</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  addToast('Monetization Required: Enable monetization to award Admin Rewards to this creator.', 'info');
                                }}
                                className="px-2.5 py-1.5 bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer opacity-80 hover:opacity-100"
                                title="Admin Reward is only available for Monetized Users. Click Enable Monetization first."
                              >
                                <Gift className="w-3.5 h-3.5 text-slate-400" />
                                <span>Reward (Locked)</span>
                              </button>
                            )}

                            {u.isMonetized ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setWalletModalUser(u);
                                  setCreditAmount(10);
                                }}
                                className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-medium cursor-pointer inline-flex items-center gap-1 transition-colors"
                                title="Give money to monetized user wallet"
                              >
                                <Wallet className="w-3.5 h-3.5" />
                                <span>+ Wallet (₹)</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  addToast('Monetization Required: Enable monetization to credit user wallet balance.', 'info');
                                }}
                                className="px-2.5 py-1.5 bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer opacity-80 hover:opacity-100"
                                title="Wallet Credit is only available for Monetized Users. Click Enable Monetization first."
                              >
                                <span>Wallet (Locked)</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleUpdateUserStatus(u.uid, userStatus)}
                              className={`p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer ${userStatus === 'active' ? 'text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30' : 'text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'}`}
                              title={userStatus === 'active' ? 'Suspend User' : 'Activate User'}
                            >
                              {userStatus === 'active' ? <UserX className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4" />}
                            </button>

                            <button
                              type="button"
                              onClick={() => setUserToDelete(u)}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 transition-colors cursor-pointer"
                              title="Delete user to 180-Day Trash Vault"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* Secondary Account Metrics Strip */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs">
                          <div>
                            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Wallet & Points</p>
                            <p className="font-mono font-semibold text-blue-600 dark:text-blue-400 mt-0.5 tabular-nums">
                              ₹{(u.walletBalance || 0).toFixed(2)}
                              {(u.bonusBalance || 0) > 0 && (
                                <span className="ml-1.5 text-[11px] text-amber-600 dark:text-amber-400">+₹{(u.bonusBalance || 0).toFixed(2)}</span>
                              )}
                            </p>
                            <p className="text-[11px] font-mono text-slate-400 tabular-nums">{u.points || 0} pts</p>
                          </div>

                          <div>
                            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Channel Stats</p>
                            <p className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5 tabular-nums">{u.videosCount || 0} videos</p>
                            <p className="text-[11px] text-slate-400 tabular-nums">{u.followersCount || 0} followers</p>
                          </div>

                          <div className="col-span-2">
                            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Security Audit</p>
                            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                              {u.lastPasswordChangedAt
                                ? `Password changed: ${new Date(u.lastPasswordChangedAt).toLocaleDateString()}`
                                : 'No recent password change'}
                            </p>
                            <p className="text-[11px] text-slate-400">Joined {formatShortDate(u.createdAt)}</p>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {filteredUsers.length === 0 && (
                    <div className="py-12 text-center text-xs font-medium text-slate-400">
                      No matching user accounts found.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* SECTION: USER LOCATIONS & COUNTRIES */}
            {activeSection === 'locations' && (() => {
              const userGeoRows = users.map((u) => {
                const geo = resolveUserLocationDisplay(u);
                const appInfo = getUserAppStatus(u);
                const platformLabel = appInfo.hasAndroidApk
                  ? 'Android APK'
                  : appInfo.hasPwa
                    ? 'PWA App'
                    : appInfo.deviceType === 'android'
                      ? 'Mobile Web (Android)'
                      : appInfo.deviceType === 'ios'
                        ? 'Mobile Web (iOS)'
                        : 'Web';
                const online = isUserCurrentlyOnline(u.isOnline, u.lastSeen);
                return {
                  user: u,
                  geo,
                  platformLabel,
                  online,
                };
              });

              const countryCountsMap = new Map<string, { country: string; flag: string; count: number; onlineCount: number }>();
              userGeoRows.forEach(({ geo, online }) => {
                const key = geo.country;
                const existing = countryCountsMap.get(key);
                if (existing) {
                  existing.count += 1;
                  if (online) existing.onlineCount += 1;
                } else {
                  countryCountsMap.set(key, {
                    country: key,
                    flag: geo.flag,
                    count: 1,
                    onlineCount: online ? 1 : 0,
                  });
                }
              });

              const allCountryStats = Array.from(countryCountsMap.values()).sort((a, b) => {
                if (a.country === 'Not Set') return 1;
                if (b.country === 'Not Set') return -1;
                if (b.count !== a.count) return b.count - a.count;
                return a.country.localeCompare(b.country);
              });

              const knownCountries = allCountryStats.filter((c) => c.country !== 'Not Set');
              const topCountry = knownCountries[0] || null;
              const unknownLocationCount = userGeoRows.filter((r) => !r.geo.hasLocation).length;
              const cityDetectedCount = userGeoRows.filter((r) => Boolean(r.geo.cityRegionLabel)).length;

              const locQuery = locationSearch.trim().toLowerCase();
              const filteredGeoRows = userGeoRows
                .filter(({ user, geo, online }) => {
                  if (locationCountryFilter !== 'all' && geo.country !== locationCountryFilter) {
                    return false;
                  }
                  if (locationStatusFilter === 'online' && !online) return false;
                  if (locationStatusFilter === 'city_detected' && !geo.cityRegionLabel) return false;
                  if (locationStatusFilter === 'missing' && geo.hasLocation) return false;
                  if (!locQuery) return true;
                  return (
                    (user.displayName || '').toLowerCase().includes(locQuery) ||
                    (user.username || '').toLowerCase().includes(locQuery) ||
                    (user.email || '').toLowerCase().includes(locQuery) ||
                    geo.country.toLowerCase().includes(locQuery) ||
                    geo.cityRegionLabel.toLowerCase().includes(locQuery) ||
                    (geo.timezone || '').toLowerCase().includes(locQuery)
                  );
                })
                .sort((a, b) => {
                  if (locationSortBy === 'country') {
                    if (a.geo.country === 'Not Set' && b.geo.country !== 'Not Set') return 1;
                    if (b.geo.country === 'Not Set' && a.geo.country !== 'Not Set') return -1;
                    const cDiff = a.geo.country.localeCompare(b.geo.country);
                    if (cDiff !== 0) return cDiff;
                    return (a.user.displayName || a.user.username || '').localeCompare(b.user.displayName || b.user.username || '');
                  }
                  if (locationSortBy === 'online') {
                    if (a.online !== b.online) return a.online ? -1 : 1;
                    return parseDateMs(b.user.lastSeen) - parseDateMs(a.user.lastSeen);
                  }
                  if (locationSortBy === 'followers') {
                    return (b.user.followersCount || 0) - (a.user.followersCount || 0);
                  }
                  return parseDateMs(b.user.createdAt) - parseDateMs(a.user.createdAt);
                });

              const handleExportLocationsCsv = () => {
                const headers = ['Display Name', 'Username', 'Email', 'Country', 'City', 'State/Region', 'Timezone', 'Location Source', 'Online', 'Last Seen', 'Platform'];
                const escapeCsv = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
                const lines = [
                  headers.join(','),
                  ...filteredGeoRows.map(({ user, geo, platformLabel, online }) =>
                    [
                      user.displayName || '',
                      user.username ? `@${user.username}` : '',
                      user.email || '',
                      geo.country,
                      geo.city || '',
                      geo.region || '',
                      geo.timezone || '',
                      geo.source,
                      online ? 'Online' : 'Offline',
                      user.lastSeen || '',
                      platformLabel,
                    ]
                      .map(escapeCsv)
                      .join(',')
                  ),
                ];
                const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `socialindia-user-locations-${new Date().toISOString().slice(0, 10)}.csv`;
                a.click();
                URL.revokeObjectURL(url);
                addToast(`Exported ${filteredGeoRows.length} user location row(s) to CSV.`, 'success');
              };

              return (
                <div className="space-y-5">
                  {/* Top Summary Metrics */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Countries</p>
                      <p className="text-2xl font-semibold text-blue-600 dark:text-blue-400 mt-1 tabular-nums">
                        {knownCountries.length}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">Active regions</p>
                    </div>

                    <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Top Country</p>
                      <p className="text-lg font-semibold text-slate-900 dark:text-white mt-1 truncate">
                        {topCountry ? `${topCountry.flag} ${topCountry.country}` : '—'}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {topCountry
                          ? `${topCountry.count} user${topCountry.count === 1 ? '' : 's'} (${users.length ? Math.round((topCountry.count / users.length) * 100) : 0}%)`
                          : 'No country data yet'}
                      </p>
                    </div>

                    <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">City &amp; State Captured</p>
                      <p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
                        {cityDetectedCount}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">Auto-captured on session</p>
                    </div>

                    <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Pending Location</p>
                      <p className="text-2xl font-semibold text-amber-600 dark:text-amber-400 mt-1 tabular-nums">
                        {unknownLocationCount}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">Updates on user’s next open</p>
                    </div>
                  </div>

                  {/* Country Breakdown Bar List */}
                  <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                          <Globe className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                          <span>Users by Country</span>
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Click any country below to filter the user list.
                        </p>
                      </div>
                      {locationCountryFilter !== 'all' && (
                        <button
                          type="button"
                          onClick={() => setLocationCountryFilter('all')}
                          className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          Show all countries
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {allCountryStats.map((item) => {
                        const pct = users.length > 0 ? Math.round((item.count / users.length) * 100) : 0;
                        const isSelected = locationCountryFilter === item.country;
                        return (
                          <button
                            key={item.country}
                            type="button"
                            onClick={() =>
                              setLocationCountryFilter((prev) => (prev === item.country ? 'all' : item.country))
                            }
                            className={`text-left p-3 rounded-lg border transition-colors cursor-pointer space-y-2 ${
                              isSelected
                                ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30 dark:border-blue-500'
                                : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                                <span>{item.flag}</span>
                                <span className="truncate">{item.country}</span>
                              </span>
                              <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums shrink-0">
                                {item.count} ({pct}%)
                              </span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${item.country === 'Not Set' ? 'bg-amber-500' : 'bg-blue-600'}`}
                                style={{ width: `${Math.max(4, pct)}%` }}
                              />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Every User Location Table */}
                  <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                          <MapPin className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                          <span>Every User’s Location</span>
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Showing {filteredGeoRows.length} of {users.length} users with country, city/state, and timezone.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleExportLocationsCsv}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Export CSV</span>
                        </button>
                      </div>
                    </div>

                    {/* Filters Bar */}
                    <div className="px-5 py-3 bg-slate-50/70 dark:bg-slate-900/40 border-b border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={locationSearch}
                          onChange={(e) => setLocationSearch(e.target.value)}
                          placeholder="Search user, city, state, country..."
                          className="w-full pl-8 pr-7 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111318] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                        />
                        {locationSearch && (
                          <button
                            type="button"
                            onClick={() => setLocationSearch('')}
                            aria-label="Clear location search"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <select
                        value={locationCountryFilter}
                        onChange={(e) => setLocationCountryFilter(e.target.value)}
                        aria-label="Filter by country"
                        className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111318] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 cursor-pointer"
                      >
                        <option value="all">All Countries ({users.length})</option>
                        {allCountryStats.map((c) => (
                          <option key={c.country} value={c.country}>
                            {c.flag} {c.country} ({c.count})
                          </option>
                        ))}
                      </select>

                      <select
                        value={locationStatusFilter}
                        onChange={(e) => setLocationStatusFilter(e.target.value as any)}
                        aria-label="Filter by location status"
                        className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111318] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 cursor-pointer"
                      >
                        <option value="all">All Statuses</option>
                        <option value="online">Online Now</option>
                        <option value="city_detected">City / State Detected</option>
                        <option value="missing">Pending / Not Set</option>
                      </select>

                      <select
                        value={locationSortBy}
                        onChange={(e) => setLocationSortBy(e.target.value as any)}
                        aria-label="Sort user locations"
                        className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111318] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 cursor-pointer"
                      >
                        <option value="country">Sort: Country (A–Z)</option>
                        <option value="online">Sort: Online First</option>
                        <option value="newest">Sort: Newest Users</option>
                        <option value="followers">Sort: Most Followers</option>
                      </select>
                    </div>

                    {filteredGeoRows.length === 0 ? (
                      <div className="py-12 text-center text-xs font-medium text-slate-400">
                        No users match your location filter.
                      </div>
                    ) : (
                      <>
                        {/* Desktop Table */}
                        <div className="hidden md:block overflow-x-auto">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-400 bg-slate-50/40 dark:bg-slate-900/20">
                                <th className="py-3 px-5">User</th>
                                <th className="py-3 px-4">Country</th>
                                <th className="py-3 px-4">City / State</th>
                                <th className="py-3 px-4">Timezone &amp; Platform</th>
                                <th className="py-3 px-4">Activity</th>
                                <th className="py-3 px-5 text-right">Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 text-xs">
                              {filteredGeoRows.map(({ user, geo, platformLabel, online }) => {
                                const presence = formatWhatsAppPresence(user.isOnline, user.lastSeen);
                                return (
                                  <tr key={user.uid} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors">
                                    <td className="py-3 px-5">
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <div className="relative w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center font-semibold text-[11px] shrink-0 overflow-hidden">
                                          {user.photoURL ? (
                                            <img src={user.photoURL} alt={user.displayName || user.username || 'User'} className="w-full h-full object-cover" />
                                          ) : (
                                            getInitials(user.displayName || user.username || 'U')
                                          )}
                                        </div>
                                        <div className="min-w-0">
                                          <p className="font-semibold text-slate-900 dark:text-white truncate max-w-[180px]">
                                            {user.displayName || user.username || 'Unnamed User'}
                                          </p>
                                          <p className="text-[11px] text-slate-500 truncate max-w-[180px]">
                                            @{user.username || 'user'}
                                          </p>
                                        </div>
                                      </div>
                                    </td>

                                    <td className="py-3 px-4">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                                          {geo.flag} {geo.country}
                                        </span>
                                        <span
                                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                            geo.source === 'profile'
                                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                              : geo.source === 'auto' || geo.source === 'timezone'
                                                ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                                                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                                          }`}
                                        >
                                          {geo.source === 'profile'
                                            ? 'Profile'
                                            : geo.source === 'auto'
                                              ? 'Auto'
                                              : geo.source === 'timezone'
                                                ? 'Timezone'
                                                : 'Pending'}
                                        </span>
                                      </div>
                                    </td>

                                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                                      {geo.cityRegionLabel ? (
                                        <span className="font-medium text-slate-800 dark:text-slate-200">
                                          {geo.cityRegionLabel}
                                        </span>
                                      ) : (
                                        <span className="text-slate-400">
                                          {geo.hasLocation ? 'Country only' : 'Waiting for next session'}
                                        </span>
                                      )}
                                    </td>

                                    <td className="py-3 px-4 text-slate-500 dark:text-slate-400">
                                      <p className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                                        {geo.timezone || '—'}
                                      </p>
                                      <p className="text-[11px] text-slate-400">{platformLabel}</p>
                                    </td>

                                    <td className="py-3 px-4">
                                      <span
                                        className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${
                                          online ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
                                        }`}
                                      >
                                        <span className={`w-1.5 h-1.5 rounded-full ${online ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'}`} />
                                        <span>{online ? 'Online' : presence.label || 'Offline'}</span>
                                      </span>
                                    </td>

                                    <td className="py-3 px-5 text-right">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSelectedStudioUserId(user.uid);
                                          setActiveSection('user_studio');
                                        }}
                                        className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-medium cursor-pointer transition-colors"
                                      >
                                        Studio
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        {/* Mobile Cards */}
                        <div className="md:hidden divide-y divide-slate-200/70 dark:divide-slate-800/70">
                          {filteredGeoRows.map(({ user, geo, platformLabel, online }) => {
                            const presence = formatWhatsAppPresence(user.isOnline, user.lastSeen);
                            return (
                              <div key={user.uid} className="p-4 space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center font-semibold text-[11px] shrink-0 overflow-hidden">
                                      {user.photoURL ? (
                                        <img src={user.photoURL} alt={user.displayName || user.username || 'User'} className="w-full h-full object-cover" />
                                      ) : (
                                        getInitials(user.displayName || user.username || 'U')
                                      )}
                                    </div>
                                    <div className="min-w-0">
                                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                        {user.displayName || user.username || 'Unnamed User'}
                                      </p>
                                      <p className="text-[11px] text-slate-500 truncate">
                                        @{user.username || 'user'} · {online ? 'Online' : presence.label || 'Offline'}
                                      </p>
                                    </div>
                                  </div>
                                  <span className="text-xs font-semibold text-slate-900 dark:text-white shrink-0">
                                    {geo.flag} {geo.country}
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                                  <span>
                                    {geo.cityRegionLabel || (geo.hasLocation ? 'Country only' : 'Waiting for next session')}
                                    {geo.timezone ? ` · ${geo.timezone}` : ''}
                                  </span>
                                  <span>{platformLabel}</span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* User Studio Inspector Section */}
            {activeSection === 'user_studio' && (
              <div className="space-y-5">
                {!selectedStudioUser ? (
                  <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                          <MonitorPlay className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                          <span>Select Any Creator Account to View Their Studio</span>
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          Live mirror of each user&apos;s Creator Studio tabs — Dashboard, Content, Analytics, Comments, and Earn.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <div className="relative w-full sm:w-64">
                          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                          <input
                            type="text"
                            placeholder="Search name, @username, email..."
                            value={studioUserSearch}
                            onChange={(e) => setStudioUserSearch(e.target.value)}
                            className="w-full pl-9 pr-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Filter Tabs */}
                    <div className="px-5 py-3 bg-slate-50/70 dark:bg-slate-900/40 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            { id: 'all', label: `All Creators (${users.length})` },
                            { id: 'with_videos', label: `With Videos (${users.filter(u => (userVideoStatsMap.get(u.uid)?.count || u.videosCount || 0) > 0).length})` },
                            { id: 'monetized', label: `Monetized (${users.filter(u => u.isMonetized).length})` },
                            { id: 'verified', label: `Verified (${users.filter(u => isUserVerified(u)).length})` },
                          ] as const
                        ).map((pill) => {
                          const isActive = studioUserFilter === pill.id;
                          return (
                            <button
                              key={pill.id}
                              type="button"
                              onClick={() => setStudioUserFilter(pill.id)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer border ${
                                isActive
                                  ? 'bg-blue-600 text-white border-blue-600'
                                  : 'bg-white dark:bg-[#111318] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              {pill.label}
                            </button>
                          );
                        })}
                      </div>
                      <span className="text-xs font-medium text-slate-500 tabular-nums">
                        Showing {filteredStudioUsers.length} creators
                      </span>
                    </div>

                    {/* Creators Directory Grid */}
                    <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                      {filteredStudioUsers.map((u) => {
                        const vStats = userVideoStatsMap.get(u.uid);
                        const videoCount = vStats?.count ?? u.videosCount ?? 0;
                        const viewCount = vStats?.views ?? 0;
                        const totalWallet = (u.walletBalance || 0) + (u.bonusBalance || 0);
                        const verified = isUserVerified(u);

                        return (
                          <div
                            key={u.uid}
                            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111318] p-4 flex flex-col justify-between gap-3.5 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center font-semibold text-xs shrink-0 overflow-hidden border border-slate-200 dark:border-slate-700">
                                {u.photoURL ? (
                                  <img
                                    src={u.photoURL}
                                    alt={u.displayName || u.username || 'User'}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  getInitials(u.displayName || u.username || 'U')
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate max-w-[160px]">
                                    {u.displayName || u.username || 'Unnamed User'}
                                  </p>
                                  {verified && (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                                  )}
                                  {u.isMonetized && (
                                    <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 text-[10px] font-semibold uppercase">
                                      Monetized
                                    </span>
                                  )}
                                  {u.isPro && (
                                    <span className="px-1.5 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 text-[10px] font-semibold uppercase">
                                      Pro
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                  @{u.username || 'user'}
                                </p>
                                {u.email && (
                                  <p className="text-[11px] text-slate-400 truncate">{u.email}</p>
                                )}
                              </div>
                            </div>

                            <div className="grid grid-cols-3 gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 text-center">
                              <div>
                                <p className="text-[10px] font-medium uppercase text-slate-400">Videos</p>
                                <p className="text-xs font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                                  {videoCount}
                                </p>
                              </div>
                              <div>
                                <p className="text-[10px] font-medium uppercase text-slate-400">Views</p>
                                <p className="text-xs font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                                  {formatViews(viewCount)}
                                </p>
                              </div>
                              <div>
                                <p className="text-[10px] font-medium uppercase text-slate-400">Wallet</p>
                                <p className="text-xs font-semibold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
                                  ₹{totalWallet.toFixed(0)}
                                </p>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setSelectedStudioUserId(u.uid);
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                              className="w-full py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <MonitorPlay className="w-3.5 h-3.5" />
                              <span>Open User Studio</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    {filteredStudioUsers.length === 0 && (
                      <div className="py-12 text-center text-xs font-medium text-slate-400">
                        No creators match this search or filter.
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Inspector Top Switcher Strip */}
                    <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sm:px-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => setSelectedStudioUserId('')}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>All Creators</span>
                        </button>

                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="px-2.5 py-1 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-semibold">
                            Inspecting @{selectedStudioUser.username || 'user'}
                          </span>
                          <span className={`px-2 py-1 rounded-md text-[11px] font-semibold uppercase ${
                            selectedStudioUser.isMonetized
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                          }`}>
                            {selectedStudioUser.isMonetized ? 'Monetized' : 'Not Monetized'}
                          </span>
                          <span className="px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-mono tabular-nums">
                            Wallet: ₹{((selectedStudioUser.walletBalance || 0) + (selectedStudioUser.bonusBalance || 0)).toFixed(2)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <label htmlFor="admin-studio-user-switch" className="text-xs font-medium text-slate-500 whitespace-nowrap">
                          Switch User:
                        </label>
                        <select
                          id="admin-studio-user-switch"
                          value={selectedStudioUser.uid}
                          onChange={(e) => setSelectedStudioUserId(e.target.value)}
                          className="max-w-[230px] px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 cursor-pointer"
                        >
                          {sortedUsers.map((u) => (
                            <option key={u.uid} value={u.uid}>
                              {u.displayName || u.username || 'User'} (@{u.username || 'user'})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Embedded Read-Only Creator Studio */}
                    <CreatorStudio
                      inspectedUser={selectedStudioUser}
                      inspectedVideos={selectedStudioUserVideos}
                      adminInspectMode
                      onBackFromInspect={() => setSelectedStudioUserId('')}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Videos Section */}
            {activeSection === 'videos' && (
              <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-900/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:border-slate-800">
                        <th className="px-5 py-3">Video</th>
                        <th className="px-5 py-3">Creator</th>
                        <th className="px-5 py-3">Stats</th>
                        <th className="px-5 py-3">Status</th>
                        <th className="px-5 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                      {filteredVideos.map(v => (
                        <tr key={v.videoId} className="text-xs hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors">
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-3">
                              <div className="w-16 aspect-video rounded-md bg-slate-200 dark:bg-slate-800 shrink-0 overflow-hidden border border-slate-200 dark:border-slate-700">
                                <img src={v.thumbnailUrl} alt={v.title} className="w-full h-full object-cover" />
                              </div>
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-900 dark:text-white truncate max-w-xs">{v.title}</p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">{v.category} • {v.visibility}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-5 py-3.5 font-medium text-slate-600 dark:text-slate-300">@{v.creatorUsername}</td>
                          <td className="px-5 py-3.5 text-slate-500 dark:text-slate-400 tabular-nums">
                            <div className="flex flex-col gap-0.5">
                              <span className="font-semibold text-slate-800 dark:text-slate-200">{formatViews(v.viewsCount)} views</span>
                              <span className="text-[11px]">{v.likesCount} likes</span>
                            </div>
                          </td>
                          <td className="px-5 py-3.5">
                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide ${v.status === 'published' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400' : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400'}`}>
                              {v.status}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-right whitespace-nowrap space-x-1.5">
                            <button 
                              onClick={() => setCaptionEditorVideo(v)}
                              className="p-2 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 rounded-lg text-indigo-600 dark:text-indigo-400 transition-colors cursor-pointer"
                              title="Manage Video Captions & Subtitles (सबटाइटल्स जोड़ें)"
                            >
                              <Subtitles className="w-4 h-4" />
                            </button>
                            <button 
                              onClick={() => handleUpdateVideoStatus(v.videoId, v.status)}
                              className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-amber-600 dark:text-amber-400 cursor-pointer"
                              title={v.status === 'published' ? 'Hide Video' : 'Publish Video'}
                            >
                              {v.status === 'published' ? <EyeOff className="w-4 h-4" /> : <CheckCircle className="w-4 h-4" />}
                            </button>
                            <button 
                              onClick={() => setVideoToDelete(v)}
                              className="p-2 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg text-rose-600 dark:text-rose-400 transition-colors cursor-pointer"
                              title="Delete Video Permanently"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                            <button onClick={() => navigate('watch', v.videoId)} className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer" title="Open video">
                              <ExternalLink className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Subtitles & Captions Manager Section */}
            {activeSection === 'subtitles' && (
              <div className="space-y-6">
                {/* Summary Row */}
                <div className="grid grid-cols-3 gap-3 sm:gap-4">
                  <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">All Videos</p>
                    <p className="text-2xl font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">
                      {videos.length}
                    </p>
                  </div>
                  <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-amber-600 dark:text-amber-400">Pending</p>
                    <p className="text-2xl font-semibold text-amber-600 dark:text-amber-400 mt-1 tabular-nums">
                      {videos.filter((v) => !v.subtitleDone).length}
                    </p>
                  </div>
                  <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-emerald-600 dark:text-emerald-400">Done</p>
                    <p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
                      {videos.filter((v) => Boolean(v.subtitleDone)).length}
                    </p>
                  </div>
                </div>

                {/* Clean Search & Filter Bar */}
                <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={subtitleSearch}
                      onChange={(e) => setSubtitleSearch(e.target.value)}
                      placeholder="Search by video title, video link / URL, or creator..."
                      className="w-full pl-10 pr-9 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 transition-colors"
                    />
                    {subtitleSearch && (
                      <button
                        type="button"
                        onClick={() => setSubtitleSearch('')}
                        aria-label="Clear subtitle search"
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-900 p-1 rounded-lg border border-slate-200 dark:border-slate-800 shrink-0 self-start sm:self-auto">
                    {([
                      { id: 'all', label: 'All' },
                      { id: 'videos', label: 'Videos' },
                      { id: 'clips', label: 'Clips' },
                    ] as const).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setSubtitleTypeFilter(tab.id)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                          subtitleTypeFilter === tab.id
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Pending Subtitles List */}
                <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                        <Subtitles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <span>Add Subtitles</span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-semibold tabular-nums">
                          {pendingSubtitleVideos.length}
                        </span>
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Add captions viewers see when CC is turned on. Tick a video once done to move it below.
                      </p>
                    </div>
                  </div>

                  {pendingSubtitleVideos.length === 0 ? (
                    <div className="px-5 py-10 text-center space-y-1.5">
                      <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto" />
                      <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                        {subtitleSearch.trim()
                          ? 'No pending videos matched that title or link.'
                          : 'All videos are marked Done!'}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {subtitleSearch.trim()
                          ? 'Check the Done section below or clear your search.'
                          : 'New uploads will appear here automatically.'}
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                      {pendingSubtitleVideos.map((v) => {
                        const cueCount = v.captions?.length || 0;
                        const isToggling = togglingSubtitleDoneId === v.videoId;
                        return (
                          <div
                            key={v.videoId}
                            className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors"
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={() => handleToggleSubtitleDone(v)}
                                disabled={isToggling}
                                title="Tick as Done"
                                aria-label={`Mark ${v.title} subtitles as done`}
                                className="w-6 h-6 rounded-md border-2 border-slate-300 dark:border-slate-600 hover:border-emerald-500 dark:hover:border-emerald-400 bg-white dark:bg-slate-900 flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-50"
                              >
                                {isToggling && <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />}
                              </button>

                              <div className="relative w-20 aspect-video rounded-md bg-slate-200 dark:bg-slate-800 shrink-0 overflow-hidden border border-slate-200 dark:border-slate-700">
                                <img src={v.thumbnailUrl} alt={v.title} className="w-full h-full object-cover" />
                                <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/75 text-white text-[9px] font-semibold uppercase">
                                  {v.isShort ? 'Clip' : 'Video'}
                                </span>
                              </div>

                              <div className="min-w-0 flex-1">
                                <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                                  {v.title}
                                </p>
                                <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                  <span>@{v.creatorUsername || 'creator'}</span>
                                  <span>•</span>
                                  <span
                                    className={`px-1.5 py-0.5 rounded font-medium ${
                                      cueCount > 0
                                        ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                                    }`}
                                  >
                                    {cueCount > 0 ? `${cueCount} caption ${cueCount === 1 ? 'line' : 'lines'}` : 'No captions yet'}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 pl-9 sm:pl-0 shrink-0">
                              <button
                                type="button"
                                onClick={() => setCaptionEditorVideo(v)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                                  cueCount > 0
                                    ? 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                                    : 'bg-blue-600 hover:bg-blue-700 text-white'
                                }`}
                              >
                                <Subtitles className="w-3.5 h-3.5" />
                                <span>{cueCount > 0 ? 'Edit Subtitles' : 'Add Subtitles'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleToggleSubtitleDone(v)}
                                disabled={isToggling}
                                className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                                title="Mark Done"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Done</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => navigate(v.isShort ? 'shorts' : 'watch', v.videoId)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                title="Open video"
                                aria-label={`Open ${v.title}`}
                              >
                                <ExternalLink className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Done Section */}
                <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-emerald-50/40 dark:bg-emerald-950/15">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        <span>Done</span>
                        <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold tabular-nums">
                          {doneSubtitleVideos.length}
                        </span>
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Videos with completed subtitles. Untick anytime to move a video back above.
                      </p>
                    </div>
                  </div>

                  {doneSubtitleVideos.length === 0 ? (
                    <div className="px-5 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      {subtitleSearch.trim()
                        ? 'No completed videos matched your search.'
                        : 'No videos marked Done yet. Tick any video above after adding subtitles.'}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                      {doneSubtitleVideos.map((v) => {
                        const cueCount = v.captions?.length || 0;
                        const isToggling = togglingSubtitleDoneId === v.videoId;
                        return (
                          <div
                            key={v.videoId}
                            className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors"
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={() => handleToggleSubtitleDone(v)}
                                disabled={isToggling}
                                title="Untick to move back to Pending"
                                aria-label={`Untick ${v.title} from Done`}
                                className="w-6 h-6 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-50"
                              >
                                {isToggling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-4 h-4 stroke-[2.5]" />}
                              </button>

                              <div className="relative w-20 aspect-video rounded-md bg-slate-200 dark:bg-slate-800 shrink-0 overflow-hidden border border-slate-200 dark:border-slate-700">
                                <img src={v.thumbnailUrl} alt={v.title} className="w-full h-full object-cover" />
                                <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/75 text-white text-[9px] font-semibold uppercase">
                                  {v.isShort ? 'Clip' : 'Video'}
                                </span>
                              </div>

                              <div className="min-w-0 flex-1">
                                <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                                  {v.title}
                                </p>
                                <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                  <span>@{v.creatorUsername || 'creator'}</span>
                                  <span>•</span>
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 font-medium">
                                    {cueCount > 0 ? `${cueCount} caption ${cueCount === 1 ? 'line' : 'lines'}` : 'Marked done'}
                                  </span>
                                  {v.subtitleDoneAt && (
                                    <span>• {formatShortDate(v.subtitleDoneAt)}</span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 pl-9 sm:pl-0 shrink-0">
                              <button
                                type="button"
                                onClick={() => setCaptionEditorVideo(v)}
                                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                              >
                                <Subtitles className="w-3.5 h-3.5" />
                                <span>Edit</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => navigate(v.isShort ? 'shorts' : 'watch', v.videoId)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                title="Open video"
                                aria-label={`Open ${v.title}`}
                              >
                                <ExternalLink className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* WITHDRAWAL REQUESTS & PAYOUT QUEUE SECTION */}
            {activeSection === 'withdrawals' && (
              <div className="space-y-5">
                
                {/* Header Panel */}
                <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 border-l-4 border-l-emerald-600 p-5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1 max-w-2xl">
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      <DollarSign className="w-3.5 h-3.5" />
                      <span>Payouts & UPI Settlement</span>
                    </div>
                    <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
                      Creator Withdrawal Requests & UPI Settlement
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      Review creator payout requests, transfer funds via UPI to the verified VPA, and confirm settlement to update creator ledger balances.
                    </p>
                  </div>
                </div>

                {/* Stat Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 p-4 rounded-xl space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-amber-600 dark:text-amber-400">Pending Payouts</span>
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 tabular-nums">
                        {withdrawalRequests.filter(r => r.status === 'pending').length} Requests
                      </span>
                    </div>
                    <p className="text-2xl font-semibold font-mono text-amber-600 dark:text-amber-400 tabular-nums">
                      ₹{withdrawalRequests.filter(r => r.status === 'pending').reduce((acc, r) => acc + (r.amount || 0), 0).toFixed(2)}
                    </p>
                    <p className="text-xs text-slate-400">Awaiting UPI transfer</p>
                  </div>

                  <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 p-4 rounded-xl space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-emerald-600 dark:text-emerald-400">Total Settled (Paid)</span>
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {withdrawalRequests.filter(r => r.status === 'completed').length} Paid
                      </span>
                    </div>
                    <p className="text-2xl font-semibold font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
                      ₹{withdrawalRequests.filter(r => r.status === 'completed').reduce((acc, r) => acc + (r.amount || 0), 0).toFixed(2)}
                    </p>
                    <p className="text-xs text-slate-400">Disbursed to creators</p>
                  </div>

                  <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 p-4 rounded-xl space-y-1.5">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Total Lifetime Requests</span>
                    <p className="text-2xl font-semibold font-mono text-slate-900 dark:text-white tabular-nums">{withdrawalRequests.length}</p>
                    <p className="text-xs text-slate-400">All creator withdrawal attempts</p>
                  </div>
                </div>

                {/* Filter Controls */}
                <div className="flex items-center justify-between gap-4 flex-wrap">
                  <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
                    {(['all', 'pending', 'completed', 'rejected'] as const).map(tab => (
                      <button
                        key={tab}
                        onClick={() => setWithdrawalFilter(tab)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer tabular-nums ${
                          withdrawalFilter === tab
                            ? 'bg-white dark:bg-[#111318] text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700'
                            : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {tab} ({withdrawalRequests.filter(r => tab === 'all' ? true : r.status === tab).length})
                      </button>
                    ))}
                  </div>

                  <button
                    onClick={() => {
                      payoutService.getWithdrawalRequests().then(setWithdrawalRequests);
                      addToast('Withdrawal queue refreshed.', 'info');
                    }}
                    className="px-3 py-1.5 bg-white dark:bg-[#111318] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium text-xs rounded-lg border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Refresh Queue</span>
                  </button>
                </div>

                {/* Withdrawal Requests Table */}
                <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {withdrawalRequests.filter(r => withdrawalFilter === 'all' ? true : r.status === withdrawalFilter).length === 0 ? (
                    <div className="py-16 text-center text-slate-400 space-y-2">
                      <DollarSign className="w-9 h-9 mx-auto text-slate-300 dark:text-slate-600" />
                      <p className="text-xs font-medium">No withdrawal requests found under &quot;{withdrawalFilter}&quot;.</p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 text-[11px] uppercase font-semibold tracking-wider">
                          <tr>
                            <th className="px-5 py-3">Creator / User</th>
                            <th className="px-5 py-3">Amount to Pay</th>
                            <th className="px-5 py-3">UPI Payment ID</th>
                            <th className="px-5 py-3">Requested At</th>
                            <th className="px-5 py-3">Status</th>
                            <th className="px-5 py-3 text-right">Admin Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                          {withdrawalRequests
                            .filter(r => withdrawalFilter === 'all' ? true : r.status === withdrawalFilter)
                            .map((req) => (
                              <tr key={req.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors">
                                <td className="px-5 py-3.5">
                                  <div className="flex items-center gap-3">
                                    <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center font-semibold text-xs shrink-0 overflow-hidden border border-slate-200 dark:border-slate-700">
                                      {req.userPhotoURL ? <img src={req.userPhotoURL} alt={req.displayName} className="w-full h-full object-cover" /> : getInitials(req.displayName)}
                                    </div>
                                    <div className="min-w-0">
                                      <p className="font-semibold text-slate-900 dark:text-white truncate">{req.displayName}</p>
                                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">@{req.username} • {req.userEmail}</p>
                                      {req.phone && (
                                        <p className="text-[11px] font-mono text-slate-400 inline-flex items-center gap-1 mt-0.5">
                                          <Phone className="w-3 h-3" />
                                          <span>{req.phone}</span>
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                </td>

                                <td className="px-5 py-3.5">
                                  <p className="text-sm font-semibold font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
                                    ₹{req.amount.toFixed(2)}
                                  </p>
                                </td>

                                <td className="px-5 py-3.5">
                                  <div className="space-y-1">
                                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md">
                                      <span className="font-mono font-medium text-slate-900 dark:text-white select-all text-xs">
                                        {req.upiId}
                                      </span>
                                      <button
                                        onClick={() => {
                                          void safeCopyToClipboard(req.upiId);
                                          addToast(`Copied UPI ID: ${req.upiId}`, 'info');
                                        }}
                                        className="text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer p-0.5"
                                        title="Copy UPI ID"
                                      >
                                        <Copy className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                    {req.accountHolderName && (
                                      <p className="text-[11px] text-slate-500">Name: <span className="font-medium text-slate-700 dark:text-slate-300">{req.accountHolderName}</span></p>
                                    )}
                                  </div>
                                </td>

                                <td className="px-5 py-3.5 text-slate-500 tabular-nums">
                                  <p className="font-medium text-slate-700 dark:text-slate-300">
                                    {new Date(req.createdAt).toLocaleDateString()}
                                  </p>
                                  <p className="text-[11px] text-slate-400">
                                    {new Date(req.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                  </p>
                                </td>

                                <td className="px-5 py-3.5">
                                  {req.status === 'pending' && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400">
                                      <Clock className="w-3 h-3" />
                                      <span>Pending Transfer</span>
                                    </span>
                                  )}
                                  {req.status === 'completed' && (
                                    <div className="space-y-0.5">
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
                                        <Check className="w-3 h-3" />
                                        <span>Paid (Settled)</span>
                                      </span>
                                      {req.paidAt && (
                                        <p className="text-[10px] text-slate-400 font-mono tabular-nums">
                                          {new Date(req.paidAt).toLocaleDateString()}
                                        </p>
                                      )}
                                    </div>
                                  )}
                                  {req.status === 'rejected' && (
                                    <div className="space-y-0.5">
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400">
                                        <X className="w-3 h-3" />
                                        <span>Rejected & Refunded</span>
                                      </span>
                                      {req.adminNotes && (
                                        <p className="text-[10px] text-rose-600 dark:text-rose-400 font-medium truncate max-w-xs">{req.adminNotes}</p>
                                      )}
                                    </div>
                                  )}
                                </td>

                                <td className="px-5 py-3.5 text-right">
                                  <div className="inline-flex items-center justify-end gap-1.5">
                                    {req.status === 'pending' ? (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => handleOpenApproveModal(req)}
                                          disabled={isProcessingPayoutId === req.id}
                                          className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs rounded-lg transition-colors cursor-pointer flex items-center gap-1"
                                          title="Click after transferring money via Paytm / UPI"
                                        >
                                          {isProcessingPayoutId === req.id ? (
                                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                          ) : (
                                            <Check className="w-3.5 h-3.5" />
                                          )}
                                          <span>Mark as Paid</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleOpenRejectModal(req)}
                                          disabled={isProcessingPayoutId === req.id}
                                          className="px-2.5 py-1.5 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-900/40 text-rose-700 dark:text-rose-400 font-medium text-xs rounded-lg border border-rose-200 dark:border-rose-900/50 transition-colors cursor-pointer flex items-center gap-1"
                                          title="Reject and refund money to user balance"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                          <span>Reject</span>
                                        </button>
                                      </>
                                    ) : req.status === 'completed' ? (
                                      <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 mr-1.5 inline-flex items-center gap-1">
                                        <Check className="w-3.5 h-3.5" />
                                        <span>Settled</span>
                                      </span>
                                    ) : (
                                      <span className="text-xs font-medium text-slate-400 mr-1.5">
                                        Refunded
                                      </span>
                                    )}

                                    <button
                                      type="button"
                                      onClick={() => handleDeleteWithdrawalRequest(req)}
                                      className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg transition-colors cursor-pointer"
                                      title="Permanently delete test or fake request"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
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

            {/* Paid Videos & Earnings Oversight Section */}
            {activeSection === 'paid_videos' && (
              <div className="space-y-5">
                
                {/* Header Panel */}
                <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 border-l-4 border-l-blue-600 p-5 rounded-xl">
                  <div className="space-y-1 max-w-2xl">
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                      <DollarSign className="w-3.5 h-3.5" />
                      <span>Platform Monetization & Paid Videos</span>
                    </div>
                    <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
                      Paid Videos & Creator Revenue Oversight
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Monitor all paid video content, track viewer purchases, and oversee creator wallet earnings across SocialIndia.
                    </p>
                  </div>
                </div>

                {/* 4 Overview Stat Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 p-4 rounded-xl space-y-1">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Total Paid Videos</span>
                    <p className="text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">{paidVideosList.length}</p>
                    <p className="text-xs text-slate-400">Published with access price</p>
                  </div>

                  <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 p-4 rounded-xl space-y-1">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Total Unlocks Completed</span>
                    <p className="text-2xl font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                      {purchasesList.length}
                    </p>
                    <p className="text-xs text-slate-400">Viewer wallet transactions</p>
                  </div>

                  <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 p-4 rounded-xl space-y-1">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Total Volume Generated</span>
                    <p className="text-2xl font-semibold font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
                      ₹{purchasesList.reduce((acc, curr) => acc + (curr.amount || 0), 0).toFixed(2)}
                    </p>
                    <p className="text-xs text-slate-400">Transferred to creator wallets</p>
                  </div>

                  <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 p-4 rounded-xl space-y-1">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Monetized Channels</span>
                    <p className="text-2xl font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums">
                      {users.filter(u => u.isMonetized).length}
                    </p>
                    <p className="text-xs text-slate-400">Approved for paid content</p>
                  </div>
                </div>

                {/* Table 1: All Available Paid Videos */}
                <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Available Paid Videos
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">All videos charging an unlock fee</p>
                    </div>
                    <span className="px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 rounded-md text-xs font-medium tabular-nums">
                      {paidVideosList.length} Active Paid Videos
                    </span>
                  </div>

                  {loadingPaidVideos ? (
                    <div className="py-12 flex justify-center items-center gap-2 text-slate-400 text-xs">
                      <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
                      <span>Loading paid videos...</span>
                    </div>
                  ) : paidVideosList.length === 0 ? (
                    <div className="py-12 text-center text-xs text-slate-400 font-medium">
                      No paid videos published yet on the platform.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-slate-900/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:border-slate-800">
                            <th className="px-5 py-3">Video</th>
                            <th className="px-5 py-3">Creator</th>
                            <th className="px-5 py-3">Price</th>
                            <th className="px-5 py-3">Sales / Unlocks</th>
                            <th className="px-5 py-3">Total Revenue</th>
                            <th className="px-5 py-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                          {paidVideosList.map((v) => (
                            <tr key={v.videoId} className="text-xs hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors">
                              <td className="px-5 py-3.5">
                                <div className="flex items-center gap-3">
                                  <div className="w-16 aspect-video rounded-md bg-slate-200 dark:bg-slate-800 shrink-0 overflow-hidden border border-slate-200 dark:border-slate-700">
                                    <img src={v.thumbnailUrl} alt={v.title} className="w-full h-full object-cover" />
                                  </div>
                                  <div className="min-w-0 max-w-xs">
                                    <p className="font-semibold text-slate-900 dark:text-white truncate">{v.title}</p>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">{v.category} • {formatViews(v.viewsCount)} views</p>
                                  </div>
                                </div>
                              </td>
                              <td className="px-5 py-3.5 font-medium text-slate-700 dark:text-slate-300">
                                @{v.creatorUsername}
                              </td>
                              <td className="px-5 py-3.5">
                                <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                  ₹{(v.price || 0).toFixed(2)}
                                </span>
                              </td>
                              <td className="px-5 py-3.5 font-medium text-slate-700 dark:text-slate-300 tabular-nums">
                                {v.paidSalesCount || 0} unlocks
                              </td>
                              <td className="px-5 py-3.5">
                                <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                  ₹{(v.paidEarnings || 0).toFixed(2)}
                                </span>
                              </td>
                              <td className="px-5 py-3.5 text-right">
                                <button
                                  onClick={() => navigate(v.isShort ? 'shorts' : 'watch', v.videoId)}
                                  className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-blue-600 dark:text-blue-400 cursor-pointer"
                                  title="Watch Video"
                                >
                                  <ExternalLink className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Table 2: Real-time Purchases Ledger */}
                <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Platform Video Purchases & Unlocks Ledger
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Real-time purchase transactions across all users</p>
                    </div>
                    <span className="text-xs text-slate-400 font-medium tabular-nums">{purchasesList.length} Total Unlocks</span>
                  </div>

                  {purchasesList.length === 0 ? (
                    <div className="py-12 text-center text-xs text-slate-400 font-medium">
                      No video purchase transactions recorded yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-slate-900/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:border-slate-800">
                            <th className="px-5 py-3">Buyer</th>
                            <th className="px-5 py-3">Video Unlocked</th>
                            <th className="px-5 py-3">Creator Credited</th>
                            <th className="px-5 py-3">Method</th>
                            <th className="px-5 py-3">Amount</th>
                            <th className="px-5 py-3 text-right">Date</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                          {purchasesList.map((p) => (
                            <tr key={p.purchaseId} className="text-xs hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors">
                              <td className="px-5 py-3.5 font-semibold text-slate-900 dark:text-white">
                                @{p.username}
                              </td>
                              <td className="px-5 py-3.5 font-medium text-slate-700 dark:text-slate-300 max-w-xs truncate">
                                {p.videoTitle}
                              </td>
                              <td className="px-5 py-3.5 font-medium text-slate-600 dark:text-slate-400">
                                @{p.creatorUsername}
                              </td>
                              <td className="px-5 py-3.5">
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                                  {p.paidWith === 'bonus' ? 'Bonus Money' : p.paidWith === 'hybrid' ? 'Wallet + Bonus' : 'Wallet Balance'}
                                </span>
                              </td>
                              <td className="px-5 py-3.5 font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                ₹{p.amount.toFixed(2)}
                              </td>
                              <td className="px-5 py-3.5 text-right text-slate-400 text-[11px] tabular-nums">
                                {new Date(p.createdAt).toLocaleString()}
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

            {/* Reports Section */}
            {activeSection === 'reports' && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {reports.map(r => (
                  <div key={r.reportId} className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 relative overflow-hidden">
                    {r.status === 'pending' && <div className="absolute top-0 left-0 w-1 h-full bg-amber-500" />}
                    
                    <div className="flex justify-between items-start gap-2">
                      <div className="space-y-1">
                        <span className="text-[11px] font-medium uppercase text-slate-400 tracking-wider">{r.targetType} Report</span>
                        <h4 className="text-xs font-semibold text-amber-600 dark:text-amber-400 uppercase tracking-tight">{r.reason}</h4>
                      </div>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide ${r.status === 'pending' ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400' : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'}`}>
                        {r.status}
                      </span>
                    </div>

                    <div className="bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 rounded-lg p-3">
                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed italic">
                        &ldquo;{r.details || 'No further details provided.'}&rdquo;
                      </p>
                    </div>

                    {r.targetType === 'video' && (
                      <button
                        type="button"
                        onClick={() => navigate('watch', r.targetId)}
                        className="w-full overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-left hover:border-blue-500 transition-colors cursor-pointer"
                      >
                        {videos.find(video => video.videoId === r.targetId)?.thumbnailUrl && (
                          <img
                            src={videos.find(video => video.videoId === r.targetId)?.thumbnailUrl}
                            alt=""
                            className="aspect-video w-full object-cover"
                          />
                        )}
                        <span className="block px-3 py-2 text-xs font-medium text-blue-600 dark:text-blue-400 truncate">
                          View reported video: {videos.find(video => video.videoId === r.targetId)?.title || r.targetTitle || r.targetId}
                        </span>
                      </button>
                    )}

                    <div className="pt-1 flex flex-col gap-1 text-[11px] text-slate-500">
                      <div className="flex justify-between gap-2">
                        <span>Reporter ID</span>
                        <span className="font-mono text-slate-900 dark:text-white truncate max-w-[140px]">{r.reporterId}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>Target ID</span>
                        <span className="font-mono text-slate-900 dark:text-white truncate max-w-[140px]">{r.targetId}</span>
                      </div>
                      <div className="flex justify-between gap-2 tabular-nums">
                        <span>Submitted</span>
                        <span className="text-slate-900 dark:text-white">{new Date(r.createdAt).toLocaleDateString()}</span>
                      </div>
                    </div>

                    {r.adminResponse && (
                      <p className="rounded-lg bg-blue-50 p-3 text-xs text-blue-800 dark:bg-blue-950/30 dark:text-blue-200 border border-blue-200/70 dark:border-blue-900/50">
                        Last update sent: {r.adminResponse}
                      </p>
                    )}
                    <div className="space-y-2">
                      <textarea
                        value={reportMessages[r.reportId] || ''}
                        onChange={event => setReportMessages(prev => ({
                          ...prev,
                          [r.reportId]: event.target.value
                        }))}
                        rows={2}
                        placeholder="Write an update for the person who submitted this report"
                        className="w-full resize-y rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-2.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500"
                      />
                      <button
                        type="button"
                        onClick={() => handleSendReportUpdate(r)}
                        disabled={!reportMessages[r.reportId]?.trim() || sendingReportUpdateId === r.reportId}
                        className="w-full rounded-lg bg-blue-600 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                      >
                        {sendingReportUpdateId === r.reportId ? 'Sending update…' : 'Send update to reporter'}
                      </button>
                    </div>

                    <div className="pt-2 flex gap-2">
                      <button 
                        onClick={() => handleReportUpdate(r, 'resolved')}
                        disabled={r.status === 'resolved'}
                        className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-medium text-xs rounded-lg transition-colors cursor-pointer"
                      >
                        Resolve
                      </button>
                      <button 
                        onClick={() => handleReportUpdate(r, 'reviewed')}
                        disabled={r.status === 'reviewed' || r.status === 'resolved'}
                        className="flex-1 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-300 font-medium text-xs rounded-lg transition-colors cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                ))}

                {reports.length === 0 && (
                  <div className="col-span-full py-16 text-center bg-white dark:bg-[#111318] border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
                    <CheckCircle className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-2.5" />
                    <h4 className="text-sm font-semibold text-slate-500 dark:text-slate-300">System Clean</h4>
                    <p className="text-xs text-slate-400 mt-0.5">No reports have been submitted yet.</p>
                  </div>
                )}
              </div>
            )}

            {/* Grievances Section */}
            {activeSection === 'grievances' && <GrievanceManagement />}

            {/* Help Requests & Feedback Section */}
            {(activeSection === 'feedback' || activeSection === 'help_requests') && (() => {
              const isHelpTab = activeSection === 'help_requests';
              const visibleItems = feedback.filter(item => {
                if (isHelpTab) return item.type === 'help';
                if (feedbackFilter === 'help') return item.type === 'help';
                if (feedbackFilter === 'feedback') return item.type !== 'help';
                if (feedbackFilter === 'pending') return item.status === 'pending';
                return true;
              });

              return (
                <div className="space-y-5">
                  {!isHelpTab && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[
                        { id: 'all', label: `All (${feedback.length})` },
                        { id: 'feedback', label: `User Feedback (${feedback.filter(f => f.type !== 'help').length})` },
                        { id: 'help', label: `Help Requests (${feedback.filter(f => f.type === 'help').length})` },
                        { id: 'pending', label: `Pending (${feedback.filter(f => f.status === 'pending').length})` },
                      ].map(tab => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setFeedbackFilter(tab.id as any)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer tabular-nums ${
                            feedbackFilter === tab.id
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-white dark:bg-[#111318] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {visibleItems.map(f => {
                      const isHelp = f.type === 'help';
                      const helpDetails = isHelp ? parseHelpDetails(f) : null;
                      const canNotifyUser = isRegisteredFeedbackUser(f.uid);

                      return (
                        <div key={f.id} className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 relative overflow-hidden flex flex-col">
                          {f.status === 'pending' && <div className={`absolute top-0 left-0 w-1 h-full ${isHelp ? 'bg-blue-600' : 'bg-indigo-600'}`} />}

                          <div className="flex justify-between items-start gap-2">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide ${
                                  isHelp
                                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400'
                                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                                }`}>
                                  {isHelp ? 'Help Request' : 'User Feedback'}
                                </span>
                                {helpDetails?.category && (
                                  <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                                    {helpDetails.category}
                                  </span>
                                )}
                              </div>
                              <h4 className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 uppercase tracking-tight break-words">
                                {helpDetails ? helpDetails.cleanSubject : f.subject}
                              </h4>
                            </div>
                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide shrink-0 ${f.status === 'pending' ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-400' : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'}`}>
                              {f.status}
                            </span>
                          </div>

                          {isHelp && helpDetails ? (
                            <div className="space-y-2.5">
                              {helpDetails.email && (
                                <div className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 rounded-lg px-3 py-2 text-xs">
                                  <span className="font-medium text-slate-500">Email</span>
                                  <a
                                    href={`mailto:${helpDetails.email}`}
                                    className="font-medium text-blue-600 dark:text-blue-400 hover:underline truncate"
                                  >
                                    {helpDetails.email}
                                  </a>
                                </div>
                              )}
                              <div className="bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 rounded-lg p-3 space-y-1">
                                <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                  Detailed Description
                                </span>
                                <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap break-words">
                                  {helpDetails.detailedDescription}
                                </p>
                              </div>
                            </div>
                          ) : (
                            <div className="bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 rounded-lg p-3 space-y-1">
                              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                Feedback Description
                              </span>
                              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap break-words">
                                {f.message}
                              </p>
                            </div>
                          )}

                          {(() => {
                            const shots = (f.screenshotUrls && f.screenshotUrls.length > 0)
                              ? f.screenshotUrls
                              : f.screenshotUrl
                                ? [f.screenshotUrl]
                                : [];
                            if (shots.length === 0) return null;
                            return (
                              <div className="grid grid-cols-3 gap-2">
                                {shots.map((shotUrl, idx) => (
                                  <button
                                    key={idx}
                                    type="button"
                                    onClick={() => setPreviewFeedbackImage(shotUrl)}
                                    className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900 aspect-video hover:opacity-90 transition-opacity cursor-pointer"
                                    title="Click to enlarge screenshot"
                                  >
                                    <img
                                      src={shotUrl}
                                      alt={`Attachment ${idx + 1}`}
                                      className="w-full h-full object-cover"
                                    />
                                  </button>
                                ))}
                              </div>
                            );
                          })()}

                          <div className="pt-1 flex flex-col gap-1 text-[11px] text-slate-500">
                            <div className="flex justify-between gap-2">
                              <span>User</span>
                              <span className="font-medium text-slate-900 dark:text-white truncate max-w-[170px]">
                                {f.userDisplayName ? `${f.userDisplayName} (@${f.username})` : `@${f.username}`}
                              </span>
                            </div>
                            <div className="flex justify-between gap-2">
                              <span>Account</span>
                              <span className={canNotifyUser ? 'font-medium text-emerald-600 dark:text-emerald-400' : 'font-medium text-amber-600 dark:text-amber-400'}>
                                {canNotifyUser ? 'Signed-in (Notifications enabled)' : 'Guest submission'}
                              </span>
                            </div>
                            <div className="flex justify-between gap-2 tabular-nums">
                              <span>Submitted</span>
                              <span className="text-slate-900 dark:text-white">{new Date(f.createdAt).toLocaleString()}</span>
                            </div>
                          </div>

                          {f.adminReply && (
                            <div className="rounded-lg bg-blue-50 p-3 text-xs text-blue-800 dark:bg-blue-950/30 dark:text-blue-200 border border-blue-200/70 dark:border-blue-900/50 space-y-1">
                              <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                                <span>Reply Sent (Notification)</span>
                                {f.repliedAt && <span className="tabular-nums">{new Date(f.repliedAt).toLocaleDateString()}</span>}
                              </div>
                              <p className="whitespace-pre-wrap leading-relaxed break-words">{f.adminReply}</p>
                            </div>
                          )}

                          <div className="space-y-2 pt-1 mt-auto">
                            <textarea
                              value={(f.id && feedbackReplies[f.id]) || ''}
                              onChange={(e) => {
                                if (!f.id) return;
                                const val = e.target.value;
                                setFeedbackReplies(prev => ({ ...prev, [f.id!]: val }));
                              }}
                              rows={2}
                              placeholder={
                                canNotifyUser
                                  ? 'Write a reply to send directly to this user’s Notifications...'
                                  : 'Write a note (guest submission — cannot deliver in-app notification)'
                              }
                              className="w-full resize-y rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-2.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500"
                            />
                            <button
                              type="button"
                              onClick={() => handleSendFeedbackReply(f)}
                              disabled={!f.id || !feedbackReplies[f.id]?.trim() || sendingFeedbackReplyId === f.id}
                              className="w-full rounded-lg bg-blue-600 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              <span>
                                {sendingFeedbackReplyId === f.id
                                  ? 'Sending reply…'
                                  : canNotifyUser
                                    ? 'Send reply via Notification'
                                    : 'Save reply'}
                              </span>
                            </button>
                          </div>

                          <div className="pt-1 flex gap-2">
                            <button 
                              onClick={() => handleResolveFeedback(f, 'resolved')}
                              disabled={f.status === 'resolved'}
                              className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-medium text-xs rounded-lg transition-colors cursor-pointer"
                            >
                              Resolve
                            </button>
                            <button 
                              onClick={() => handleResolveFeedback(f, 'reviewed')}
                              disabled={f.status === 'reviewed' || f.status === 'resolved'}
                              className="flex-1 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-300 font-medium text-xs rounded-lg transition-colors cursor-pointer"
                            >
                              Acknowledge
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {visibleItems.length === 0 && (
                      <div className="col-span-full py-16 text-center bg-white dark:bg-[#111318] border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
                        <Sparkles className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-2.5" />
                        <h4 className="text-sm font-semibold text-slate-500 dark:text-slate-300">Inbox Clear</h4>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {isHelpTab ? 'No help requests yet.' : 'No feedback or help requests match this filter.'}
                        </p>
                      </div>
                    )}

                    {previewFeedbackImage && (
                      <div
                        onClick={() => setPreviewFeedbackImage(null)}
                        className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
                      >
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="relative max-w-3xl w-full bg-slate-950 rounded-xl border border-slate-700 p-2"
                        >
                          <button
                            type="button"
                            onClick={() => setPreviewFeedbackImage(null)}
                            className="absolute top-3 right-3 w-8 h-8 rounded-lg bg-black/70 hover:bg-black text-white flex items-center justify-center cursor-pointer"
                            aria-label="Close preview"
                          >
                            <XCircle className="w-5 h-5" />
                          </button>
                          <img
                            src={previewFeedbackImage}
                            alt="Feedback screenshot preview"
                            className="w-full max-h-[80vh] object-contain rounded-lg"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* CLOUD STORAGE MANAGEMENT SECTION */}
            {activeSection === 'storage' && (() => {
              const getVideoAssetMetrics = (v: Video) => {
                const durationSec = safeFiniteDuration(v.duration);
                const isExternal = isExternalEmbedUrl(v.videoUrl) || (!isPlatformHostedMediaUrl(v.videoUrl) && Boolean(v.videoUrl));

                let videoBytes = 0;
                let isExactVideoSize = true;

                if (!isExternal && v.videoUrl) {
                  if (typeof v.fileSizeBytes === 'number' && Number.isFinite(v.fileSizeBytes) && v.fileSizeBytes > 0) {
                    videoBytes = Math.round(v.fileSizeBytes);
                  } else if (probedMediaBytes[v.videoUrl] && probedMediaBytes[v.videoUrl] > 0) {
                    videoBytes = probedMediaBytes[v.videoUrl];
                  } else {
                    isExactVideoSize = false;
                    // Conservative finite bitrate estimate only when CORS/HEAD size unavailable
                    videoBytes = durationSec > 0 ? Math.round((durationSec / 60) * 2.2 * 1024 * 1024) : 0;
                  }
                }

                let thumbBytes = 0;
                if (v.thumbnailUrl && isPlatformHostedMediaUrl(v.thumbnailUrl)) {
                  if (probedMediaBytes[v.thumbnailUrl] && probedMediaBytes[v.thumbnailUrl] > 0) {
                    thumbBytes = probedMediaBytes[v.thumbnailUrl];
                  } else {
                    thumbBytes = 180 * 1024;
                  }
                }

                return {
                  video: v,
                  durationSec,
                  isExternal,
                  videoBytes,
                  thumbBytes,
                  totalBytes: videoBytes + thumbBytes,
                  isExactVideoSize
                };
              };

              const assetMetrics = videos.map(getVideoAssetMetrics);
              const hostedAssets = assetMetrics.filter(a => !a.isExternal);
              const externalEmbedCount = assetMetrics.filter(a => a.isExternal).length;
              const hostedLongAssets = hostedAssets.filter(a => !a.video.isShort);
              const hostedShortAssets = hostedAssets.filter(a => a.video.isShort);

              const totalSeconds = assetMetrics.reduce((acc, a) => acc + a.durationSec, 0);
              const totalHours = (totalSeconds / 3600).toFixed(1);
              const totalMins = Math.round(totalSeconds / 60);

              const longBytes = hostedLongAssets.reduce((acc, a) => acc + a.videoBytes, 0);
              const shortBytes = hostedShortAssets.reduce((acc, a) => acc + a.videoBytes, 0);
              const thumbBytes = assetMetrics.reduce((acc, a) => acc + a.thumbBytes, 0);
              const totalBytes = longBytes + shortBytes + thumbBytes;
              const totalMB = Number((totalBytes / (1024 * 1024)).toFixed(1));
              const exactVerifiedCount = hostedAssets.filter(a => a.isExactVideoSize).length;

              const freeQuotaGB = 25; // Cloudinary free tier 25GB
              const quotaBytes = freeQuotaGB * 1024 * 1024 * 1024;
              const quotaUsedPercent = totalBytes > 0
                ? Math.min(100, Number(((totalBytes / quotaBytes) * 100).toFixed(3)))
                : 0;

              const topVideos = [...assetMetrics]
                .sort((a, b) => b.totalBytes - a.totalBytes || b.durationSec - a.durationSec)
                .slice(0, 6);

              return (
              <div className="space-y-5 max-w-5xl">
                {/* Real Storage Analytics Header */}
                <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 border-t-2 border-t-blue-600 p-5 sm:p-6 rounded-xl space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 text-[11px] font-semibold uppercase tracking-wider">
                          <Activity className="w-3.5 h-3.5" />
                          <span>Live CDN & Firestore Media Storage</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setStorageProbeNonce(n => n + 1)}
                          disabled={isProbingStorage}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium cursor-pointer transition-colors disabled:opacity-60"
                          title="Re-check real Content-Length headers from Media CDN / Cloud Storage"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isProbingStorage ? 'animate-spin' : ''}`} />
                          <span>{isProbingStorage ? 'Checking CDN sizes...' : 'Verify Live Sizes'}</span>
                        </button>
                      </div>
                      <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Platform Real Storage Metrics</h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xl">
                        {hostedAssets.length > 0
                          ? `Measured from ${exactVerifiedCount}/${hostedAssets.length} verified CDN media files (${externalEmbedCount} external embed links use 0 MB CDN).`
                          : `${externalEmbedCount} external embed videos (Drive / Stream) • 0 MB platform CDN storage consumed.`}
                      </p>
                    </div>

                    <div className="p-3.5 bg-slate-50 dark:bg-slate-900/60 rounded-lg border border-slate-200 dark:border-slate-800 shrink-0 text-left sm:text-right">
                      <p className="text-[11px] uppercase font-medium tracking-wider text-slate-400">Total CDN Storage Used</p>
                      <p className="text-xl font-semibold font-mono text-slate-900 dark:text-white mt-0.5 tabular-nums">
                        {formatStorageBytes(totalBytes)}
                      </p>
                      <p className="text-[11px] text-slate-400 tabular-nums">of {freeQuotaGB} GB CDN Free Tier</p>
                    </div>
                  </div>

                  {/* Quota Progress Bar */}
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs font-medium flex-wrap gap-2 tabular-nums">
                      <span className="text-blue-600 dark:text-blue-400">Storage Capacity Utilized: {quotaUsedPercent}%</span>
                      <span className="text-slate-500 dark:text-slate-400 font-mono">{totalMB} MB / {freeQuotaGB * 1024} MB ({freeQuotaGB} GB)</span>
                    </div>
                    <div className="w-full h-2.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-blue-600 rounded-full transition-all duration-500"
                        style={{ width: `${totalBytes > 0 ? Math.max(2, quotaUsedPercent) : 0}%` }}
                      />
                    </div>
                  </div>

                  {/* 4 Storage Breakdown Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                    <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                      <p className="text-[11px] font-medium uppercase text-slate-400">Hosted Videos</p>
                      <p className="text-base font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">{hostedLongAssets.length} files</p>
                      <p className="text-[11px] text-slate-500 font-mono tabular-nums">{formatStorageBytes(longBytes)}</p>
                    </div>
                    <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                      <p className="text-[11px] font-medium uppercase text-slate-400">Hosted Clips</p>
                      <p className="text-base font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">{hostedShortAssets.length} files</p>
                      <p className="text-[11px] text-slate-500 font-mono tabular-nums">{formatStorageBytes(shortBytes)}</p>
                    </div>
                    <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                      <p className="text-[11px] font-medium uppercase text-slate-400">CDN Posters</p>
                      <p className="text-base font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">{assetMetrics.filter(a => a.thumbBytes > 0).length} files</p>
                      <p className="text-[11px] text-slate-500 font-mono tabular-nums">{formatStorageBytes(thumbBytes)}</p>
                    </div>
                    <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                      <p className="text-[11px] font-medium uppercase text-slate-400">Total Playtime</p>
                      <p className="text-base font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">{totalHours} hrs</p>
                      <p className="text-[11px] text-slate-500 tabular-nums">{totalMins} mins • {externalEmbedCount} external</p>
                    </div>
                  </div>
                </div>

                {/* Top Media Files in Database */}
                {topVideos.length > 0 && (
                  <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div>
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
                          <Film className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                          <span>Top Storage-Consuming Media Assets</span>
                        </h4>
                        <p className="text-xs text-slate-400 mt-0.5">Actual uploaded file sizes from Media CDN / Cloud Storage (external embeds count as 0 MB).</p>
                      </div>
                      <span className="text-xs font-medium text-slate-400 tabular-nums">{topVideos.length} listed</span>
                    </div>

                    <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                      {topVideos.map((asset, idx) => {
                        const vid = asset.video;
                        return (
                        <div key={vid.videoId || idx} className="py-3 flex items-center justify-between gap-3 flex-wrap">
                          <div className="flex items-center gap-3 min-w-0">
                            <img 
                              src={vid.thumbnailUrl} 
                              alt={vid.title} 
                              className="w-14 h-9 rounded-md object-cover bg-slate-100 dark:bg-slate-800 shrink-0 border border-slate-200 dark:border-slate-700" 
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate max-w-sm">{vid.title}</p>
                              <p className="text-[11px] text-slate-400 tabular-nums">
                                @{vid.creatorUsername || 'creator'} • {vid.isShort ? 'Clip' : 'Video'} • {Math.floor(asset.durationSec / 60)}m {asset.durationSec % 60}s
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5">
                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase ${
                              asset.isExternal
                                ? 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                                : asset.isExactVideoSize
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400'
                            }`}>
                              {asset.isExternal ? 'External' : asset.isExactVideoSize ? 'Exact' : 'Est.'}
                            </span>
                            <span className="text-xs font-semibold font-mono text-blue-600 dark:text-blue-400 tabular-nums">
                              {asset.isExternal ? '0 MB CDN' : `${asset.isExactVideoSize ? '' : '~'}${formatStorageBytes(asset.totalBytes)}`}
                            </span>
                            <a
                              href={`/#/watch/${vid.videoId}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 text-slate-400 hover:text-blue-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                              title="Inspect video"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Status Card */}
                <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-3.5">
                      <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center border border-blue-100 dark:border-blue-900/50 shrink-0">
                        <Cloud className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-white">Cloud Storage & CDN Settings</h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Global Media Cloud CDN credentials for all platform video and thumbnail uploads.</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowStorageSecrets((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                      >
                        {showStorageSecrets ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        <span>{showStorageSecrets ? 'Hide Keys' : 'Reveal Keys'}</span>
                      </button>
                      {cloudName && uploadPreset ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/40">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Active & Configured</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-900/40">
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>Setup Required</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Form */}
                  <form onSubmit={handleSaveStorage} className="pt-5 space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                          <Key className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          <span>Media Account ID *</span>
                        </label>
                        <input
                          type={showStorageSecrets ? 'text' : 'password'}
                          autoComplete="off"
                          placeholder="e.g. si_media_id"
                          value={cloudName}
                          onChange={(e) => setCloudName(e.target.value)}
                          className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600 transition-colors"
                          required
                        />
                        <p className="text-[11px] text-slate-400 mt-1.5">
                          Found in your Media Cloud CDN dashboard home screen.
                        </p>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                          <Folder className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          <span>Upload Profile (Unsigned) *</span>
                        </label>
                        <input
                          type={showStorageSecrets ? 'text' : 'password'}
                          autoComplete="off"
                          placeholder="e.g. socialindia_preset"
                          value={uploadPreset}
                          onChange={(e) => setUploadPreset(e.target.value)}
                          className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600 transition-colors"
                          required
                        />
                        <p className="text-[11px] text-slate-400 mt-1.5">
                          Must be configured with Signing Mode = &quot;Unsigned&quot;.
                        </p>
                      </div>
                    </div>

                    {storageUpdatedAt && (
                      <p className="text-xs text-slate-400 flex items-center gap-1.5 tabular-nums">
                        <Info className="w-3.5 h-3.5 text-slate-400" />
                        <span>Last updated by admin on: {new Date(storageUpdatedAt).toLocaleString()}</span>
                      </p>
                    )}

                    {/* Test Result Message */}
                    {storageTestStatus !== 'idle' && (
                      <div className={`p-3.5 rounded-lg text-xs font-medium flex items-start gap-3 border ${
                        storageTestStatus === 'success'
                          ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                          : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400'
                      }`}>
                        {storageTestStatus === 'success' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                        )}
                        <div>
                          <p className="font-semibold">{storageTestStatus === 'success' ? 'Verification Passed' : 'Verification Failed'}</p>
                          <p className="text-[11px] mt-0.5">{storageTestMessage}</p>
                        </div>
                      </div>
                    )}

                    {/* Action Buttons */}
                    <div className="flex flex-col sm:flex-row items-center gap-3 pt-1">
                      <button
                        type="submit"
                        disabled={isSavingStorage}
                        className="w-full sm:w-auto px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        {isSavingStorage ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Save className="w-4 h-4" />
                        )}
                        <span>Save Global Storage Settings</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleTestStorageConnection}
                        disabled={isTestingStorage || !cloudName.trim() || !uploadPreset.trim()}
                        className="w-full sm:w-auto px-5 py-2.5 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-medium rounded-lg transition-colors border border-slate-200 dark:border-slate-700 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        {isTestingStorage ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <RefreshCw className="w-4 h-4" />
                        )}
                        <span>Test Connection</span>
                      </button>
                    </div>
                  </form>
                </div>

                {/* Free Setup Guide */}
                <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white">
                    <HelpCircle className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <h4 className="text-xs font-semibold uppercase tracking-wider">How Media Cloud CDN Setup Works (1-Minute Guide)</h4>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Saving these credentials here securely stores them in the database. When creators upload videos or thumbnails from anywhere on the platform (Studio or Homepage), their uploads will automatically use this storage without asking them for any keys.
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
                    <div className="p-4 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2">
                      <div className="w-6 h-6 rounded-md bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 font-semibold text-xs flex items-center justify-center">1</div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">Create Storage Account</p>
                      <p className="text-[11px] text-slate-500">
                        Use your Media Cloud CDN provider account (25GB free CDN storage & bandwidth).
                      </p>
                    </div>

                    <div className="p-4 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2">
                      <div className="w-6 h-6 rounded-md bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 font-semibold text-xs flex items-center justify-center">2</div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">Copy Account ID</p>
                      <p className="text-[11px] text-slate-500">
                        On your Media Cloud CDN dashboard home, copy your unique <strong className="font-semibold text-slate-700 dark:text-slate-300">&quot;Account / Cloud ID&quot;</strong>.
                      </p>
                    </div>

                    <div className="p-4 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2">
                      <div className="w-6 h-6 rounded-md bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 font-semibold text-xs flex items-center justify-center">3</div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">Create Unsigned Profile</p>
                      <p className="text-[11px] text-slate-500">
                        Go to <strong className="font-semibold text-slate-700 dark:text-slate-300">Settings ➔ Upload ➔ Add upload profile</strong>. Set Signing Mode to <strong className="font-semibold text-slate-700 dark:text-slate-300">&quot;Unsigned&quot;</strong>, save, and paste profile name above.
                      </p>
                    </div>
                  </div>
                  <div className="p-3.5 bg-blue-50/70 dark:bg-blue-950/20 border border-blue-200/80 dark:border-blue-900/40 rounded-lg text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
                    <strong className="font-semibold text-blue-700 dark:text-blue-400">Videos &gt; 100 MB (Up to 2 GB):</strong> Videos larger than 20 MB are automatically streamed to the Media CDN in 20 MB chunks with auto-retry. If your CDN tier has a 100 MB/video cap, videos above 100 MB automatically fall back to secondary cloud storage so creators never get blocked.
                  </div>
                </div>
              </div>
              );
            })()}

            {/* TRASH & 180-DAY COMPLIANCE VAULT SECTION */}
            {activeSection === 'trash' && (
              <div className="space-y-5">
                {/* Legal Compliance Banner */}
                <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 border-l-4 border-l-rose-600 p-5 rounded-xl space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/50 flex items-center justify-center shrink-0">
                        <Archive className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-white">Indian IT Rules 2021 Compliance Vault</h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Rule 3(1)(h) 180-Day Legal Data Retention & Instant Recovery Hub</p>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/40 rounded-md text-[11px] font-semibold tracking-wide uppercase">
                      180 Days Active Protection
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Whenever a creator or admin deletes a video, Clip, or account, it is moved here to the Compliance Vault. Metadata and media links are securely held for 180 days before permanent purging. If anything was deleted by mistake, you can <strong className="text-emerald-600 dark:text-emerald-400 font-semibold">Resume / Restore</strong> it back to the active platform with 1 click.
                  </p>
                </div>

                {/* Sub Filters */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="flex items-center gap-1 p-1 bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto w-full sm:w-auto">
                    {[
                      { id: 'all', label: `All (${trashItems.length})`, icon: Layers },
                      { id: 'video', label: `Videos (${trashItems.filter(t => t.itemType === 'video').length})`, icon: VideoIcon },
                      { id: 'short', label: `Clips (${trashItems.filter(t => t.itemType === 'short').length})`, icon: Zap },
                      { id: 'user', label: `Accounts (${trashItems.filter(t => t.itemType === 'user').length})`, icon: Users },
                    ].map(f => {
                      const Icon = f.icon;
                      const isSelected = trashSubFilter === f.id;
                      return (
                        <button
                          key={f.id}
                          onClick={() => setTrashSubFilter(f.id as any)}
                          className={`px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                            isSelected 
                              ? 'bg-rose-600 text-white' 
                              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span>{f.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Trash Items Table */}
                <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-900/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:border-slate-800">
                          <th className="px-5 py-3">Item & Title</th>
                          <th className="px-5 py-3">Type</th>
                          <th className="px-5 py-3">Deleted Date</th>
                          <th className="px-5 py-3">180-Day Vault Status</th>
                          <th className="px-5 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                        {trashItems
                          .filter(t => trashSubFilter === 'all' || t.itemType === trashSubFilter)
                          .filter(t => (t.title || '').toLowerCase().includes(searchTerm.toLowerCase()) || (t.subtitle || '').toLowerCase().includes(searchTerm.toLowerCase()))
                          .map((item) => {
                            const daysLeft = trashService.getDaysRemaining(item.scheduledPurgeDate);
                            const isRestored = item.status === 'restored';
                            return (
                              <tr key={item.id} className="text-xs hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors">
                                <td className="px-5 py-3.5">
                                  <div className="flex items-center gap-3">
                                    <div className="w-14 aspect-video rounded-md overflow-hidden bg-slate-200 dark:bg-slate-800 shrink-0 border border-slate-200 dark:border-slate-700">
                                      {item.thumbnailUrl ? (
                                        <img src={item.thumbnailUrl} alt={item.title} className="w-full h-full object-cover" />
                                      ) : item.photoURL ? (
                                        <img src={item.photoURL} alt={item.title} className="w-full h-full object-cover" />
                                      ) : (
                                        <div className="w-full h-full flex items-center justify-center text-slate-400 font-semibold text-[10px]">
                                          {String(item.itemType || 'item').toUpperCase()}
                                        </div>
                                      )}
                                    </div>
                                    <div className="min-w-0 max-w-xs">
                                      <p className="font-semibold text-slate-900 dark:text-white truncate">{item.title}</p>
                                      <p className="text-[11px] text-slate-500 truncate mt-0.5">{item.subtitle || `ID: ${item.itemId}`}</p>
                                    </div>
                                  </div>
                                </td>

                                <td className="px-5 py-3.5">
                                  <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide ${
                                    item.itemType === 'video' 
                                      ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400' 
                                      : item.itemType === 'short' 
                                      ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400'
                                      : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                                  }`}>
                                    {item.itemType}
                                  </span>
                                </td>

                                <td className="px-5 py-3.5 text-slate-500 tabular-nums">
                                  <div className="flex flex-col gap-0.5">
                                    <span className="font-medium text-slate-900 dark:text-white">{new Date(item.deletedAt).toLocaleDateString()}</span>
                                    <span className="text-[11px] text-slate-400">By: {item.deletedByName || item.deletedBy}</span>
                                  </div>
                                </td>

                                <td className="px-5 py-3.5">
                                  {isRestored ? (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                                      <Check className="w-3 h-3" />
                                      <span>Restored to Live</span>
                                    </span>
                                  ) : (
                                    <div className="flex flex-col gap-1">
                                      <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-semibold w-fit tabular-nums ${
                                        daysLeft > 30 
                                          ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 border border-amber-200 dark:border-amber-800' 
                                          : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400 border border-rose-200 dark:border-rose-800'
                                      }`}>
                                        <Clock className="w-3 h-3" />
                                        <span>{daysLeft} Days Remaining</span>
                                      </span>
                                      <span className="text-[10px] text-slate-400 tabular-nums">
                                        Purge on: {new Date(item.scheduledPurgeDate).toLocaleDateString()}
                                      </span>
                                    </div>
                                  )}
                                </td>

                                <td className="px-5 py-3.5 text-right whitespace-nowrap space-x-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedTrashDetail(item)}
                                    className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-medium text-xs rounded-lg transition-colors cursor-pointer"
                                    title="View full metadata details"
                                  >
                                    Details
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleRestoreTrash(item)}
                                    disabled={isRestoringTrashId === item.id || isRestored}
                                    className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-medium text-xs rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed inline-flex items-center gap-1"
                                    title="Restore and resume item back to platform"
                                  >
                                    {isRestoringTrashId === item.id ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <RotateCcw className="w-3 h-3" />
                                    )}
                                    <span>{isRestored ? 'Restored' : 'Resume'}</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handlePurgeTrash(item)}
                                    disabled={isPurgingTrashId === item.id}
                                    className="p-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 rounded-lg transition-colors cursor-pointer"
                                    title="Purge permanently from archive"
                                  >
                                    {isPurgingTrashId === item.id ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Trash2 className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}

                        {trashItems.length === 0 && (
                          <tr>
                            <td colSpan={5} className="py-16 text-center text-slate-400">
                              <Archive className="w-10 h-10 mx-auto mb-2.5 text-slate-300 dark:text-slate-600" />
                              <p className="text-sm text-slate-600 dark:text-slate-300 font-semibold">Compliance Vault is Empty</p>
                              <p className="text-xs text-slate-400 mt-1">No deleted videos, clips, or accounts in the 180-day trash archive.</p>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* PLATFORM TOOLS & BROADCAST SECTION */}
            {activeSection === 'tools' && (
              <div className="space-y-5">

                {/* FEATURED TOOL: FIREBASE VIDEO & VIEWS/LIKES EDITOR */}
                <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 border-l-4 border-l-amber-500 rounded-xl p-5 sm:p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
                  <div className="flex items-start gap-4">
                    <div className="p-3 bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-900/50 rounded-lg shrink-0">
                      <Database className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <div className="inline-flex items-center gap-2 px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-[10px] font-semibold uppercase tracking-wider">
                        <span>Direct Database Tool</span>
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      </div>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                        Firebase Video Editor (Views & Likes Live Editor)
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xl">
                        Search any video, inspect thumbnail, and directly update real <strong className="font-semibold text-slate-700 dark:text-slate-300">views</strong>, <strong className="font-semibold text-slate-700 dark:text-slate-300">likes</strong>, <strong className="font-semibold text-slate-700 dark:text-slate-300">comments</strong>, or <strong className="font-semibold text-slate-700 dark:text-slate-300">title</strong> inside Firestore.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveSection('firebase_edit')}
                    className="px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-2 shrink-0 self-stretch md:self-auto justify-center"
                  >
                    <Edit3 className="w-4 h-4" />
                    <span>Open Firebase Video Editor</span>
                  </button>
                </div>
                
                {/* TOOL 1: SITE-WIDE BROADCAST ANNOUNCEMENT */}
                <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-3">
                      <div className="p-2.5 bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 rounded-lg">
                        <Megaphone className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-white">Site-Wide Broadcast Announcement</h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Display an important alert or welcome banner across the top of the platform for all users.</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 self-start sm:self-auto">
                      <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Active Status:</label>
                      <button
                        type="button"
                        onClick={() => setAnnouncementActive(!announcementActive)}
                        className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                          announcementActive 
                            ? 'bg-emerald-600 text-white' 
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${announcementActive ? 'bg-white' : 'bg-slate-400'}`} />
                        <span>{announcementActive ? 'Live on Site' : 'Disabled'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Live Preview Box */}
                  <div>
                    <label className="block text-[11px] font-semibold uppercase text-slate-400 tracking-wider mb-2">Live Banner Preview</label>
                    <div className={`p-3.5 rounded-lg flex items-center justify-between gap-3 text-xs font-medium transition-colors ${
                      !announcementActive 
                        ? 'bg-slate-100 dark:bg-slate-900 text-slate-500 border border-dashed border-slate-300 dark:border-slate-700'
                        : announcementType === 'alert'
                          ? 'bg-amber-600 text-white'
                          : announcementType === 'success'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-blue-600 text-white'
                    }`}>
                      <div className="flex items-center gap-2 min-w-0">
                        <Megaphone className="w-4 h-4 shrink-0" />
                        <span className="truncate">
                          {String(announcementText ?? '').trim() || 'No announcement message entered yet. Enter text below to preview.'}
                        </span>
                      </div>
                      {String(announcementLinkText ?? '').trim() && (
                        <span className="px-2.5 py-1 bg-white/20 rounded-md text-[11px] font-semibold underline shrink-0">
                          {announcementLinkText}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Form Controls */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5 md:col-span-2">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Announcement Message</label>
                      <textarea
                        value={announcementText}
                        onChange={(e) => setAnnouncementText(e.target.value)}
                        placeholder="e.g. Welcome to SocialIndia! Upload your first video or clip today and get featured."
                        rows={2}
                        className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Banner Theme Color</label>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setAnnouncementType('info')}
                          className={`flex-1 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                            announcementType === 'info'
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          Info (Blue)
                        </button>
                        <button
                          type="button"
                          onClick={() => setAnnouncementType('success')}
                          className={`flex-1 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                            announcementType === 'success'
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          Success (Green)
                        </button>
                        <button
                          type="button"
                          onClick={() => setAnnouncementType('alert')}
                          className={`flex-1 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                            announcementType === 'alert'
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          Alert (Amber)
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Button / Link (Optional)</label>
                      <input
                        type="text"
                        value={announcementLinkText}
                        onChange={(e) => setAnnouncementLinkText(e.target.value)}
                        placeholder="Button text e.g. Explore Now"
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={handleSaveAnnouncement}
                      disabled={isSavingAnnouncement}
                      className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      {isSavingAnnouncement ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                      <span>Save & Publish Broadcast</span>
                    </button>
                  </div>
                </div>

                {/* TOOL 2: CONTENT HEALTH & DIAGNOSTIC SCANNER */}
                <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-3">
                      <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 rounded-lg">
                        <Activity className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-white">Platform Health & Diagnostic Scanner</h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Check the current video list for missing thumbnails, descriptions and engagement totals.</p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleRunAuditScan}
                      disabled={auditRunning}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium rounded-lg transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-50 self-start sm:self-auto"
                    >
                      {auditRunning ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                      <span>{auditRunning ? 'Scanning...' : 'Run Diagnostics Scan'}</span>
                    </button>
                  </div>

                  {auditStats ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                      <div className="p-4 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg">
                        <p className="text-[11px] font-medium uppercase text-slate-400">Total Videos</p>
                        <p className="text-2xl font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">{auditStats.totalVideos}</p>
                        <p className="text-xs text-slate-500 mt-1 tabular-nums">
                          {auditStats.standardCount} videos • {auditStats.shortsCount} clips
                        </p>
                      </div>

                      <div className="p-4 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg">
                        <p className="text-[11px] font-medium uppercase text-slate-400">Platform Views</p>
                        <p className="text-2xl font-semibold text-blue-600 dark:text-blue-400 mt-1 tabular-nums">{formatViews(auditStats.totalPlatformViews)}</p>
                        <p className="text-xs text-slate-500 mt-1 tabular-nums">{auditStats.totalLikes} total likes</p>
                      </div>

                      <div className="p-4 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg">
                        <p className="text-[11px] font-medium uppercase text-slate-400">Thumbnail Health</p>
                        <p className={`text-2xl font-semibold mt-1 tabular-nums ${auditStats.missingThumbnails > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                          {auditStats.missingThumbnails === 0 ? '100% OK' : `${auditStats.missingThumbnails} Missing`}
                        </p>
                        <p className="text-xs text-slate-500 mt-1">Posters verified</p>
                      </div>

                      <div className="p-4 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg">
                        <p className="text-[11px] font-medium uppercase text-slate-400">Empty descriptions</p>
                        <p className={`text-2xl font-semibold mt-1 tabular-nums ${auditStats.emptyDescriptions > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                          {auditStats.emptyDescriptions}
                        </p>
                        <p className="text-xs text-slate-500 mt-1">In the current video list</p>
                      </div>
                    </div>
                  ) : (
                    <div className="p-8 text-center bg-slate-50 dark:bg-slate-900/60 rounded-lg border border-dashed border-slate-200 dark:border-slate-700">
                      <p className="text-xs text-slate-500 font-medium">Run a content check against the videos currently loaded in this panel.</p>
                    </div>
                  )}
                </div>

                {/* TOOL 3: QUICK USER ROLE & PRIVILEGE MANAGER */}
                <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
                  <div className="flex items-center gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                    <div className="p-2.5 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 rounded-lg">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white">Quick User Privilege & Role Manager</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Promote users to Creator, Moderator, or Admin instantly.</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="space-y-1.5 md:col-span-2">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Select User Account</label>
                      <select
                        value={selectedUserForRole}
                        onChange={(e) => setSelectedUserForRole(e.target.value)}
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 cursor-pointer"
                      >
                        <option value="">-- Choose User to Update --</option>
                        {users.map(u => (
                          <option key={u.uid} value={u.uid}>
                            {u.displayName || u.username || 'Unnamed User'} (@{u.username || 'user'}) • Current: {String(u.role || 'user').toUpperCase()}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">New Target Role</label>
                      <select
                        value={selectedNewRole}
                        onChange={(e) => setSelectedNewRole(e.target.value as any)}
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 cursor-pointer"
                      >
                        <option value="creator">Creator (Verified Channel)</option>
                        <option value="moderator">Moderator (Flag & Report Control)</option>
                        <option value="admin">Administrator (Full Access)</option>
                        <option value="user">Standard User</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={handleQuickRoleChange}
                      disabled={isUpdatingUserRole || !selectedUserForRole}
                      className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-medium rounded-lg transition-colors flex items-center gap-2 cursor-pointer"
                    >
                      {isUpdatingUserRole ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                      <span>Assign Role</span>
                    </button>
                  </div>
                </div>

              </div>
            )}

            {/* SECTION: NEWSLETTER & TIPS BROADCAST TO NOTIFICATIONS */}
            {activeSection === 'newsletter' && (() => {
              const activeSubscribers = users.filter((u) => u.newsletter !== false && u.status !== 'suspended');
              const optedOutUsers = users.filter((u) => u.newsletter === false);
              const missingLegacyUsers = users.filter((u) => u.newsletter === undefined);
              const selectedNewsletterUser = users.find((u) => u.uid === newsletterSelectedUserId) || null;
              const selectedUserVideos = selectedNewsletterUser
                ? videos.filter((v) => v.creatorId === selectedNewsletterUser.uid)
                : [];
              const selectedUserStats = selectedNewsletterUser
                ? {
                    videoCount: Math.max(selectedUserVideos.length, selectedNewsletterUser.videosCount || 0),
                    clipsCount: selectedUserVideos.filter((v) => v.isShort).length,
                    longCount: selectedUserVideos.filter((v) => !v.isShort).length,
                    totalViews: selectedUserVideos.reduce((sum, v) => sum + (Number(v.viewsCount) || 0), 0),
                    totalLikes: selectedUserVideos.reduce((sum, v) => sum + (Number(v.likesCount) || 0), 0),
                    totalComments: selectedUserVideos.reduce((sum, v) => sum + (Number(v.commentsCount) || 0), 0),
                    followers: selectedNewsletterUser.followersCount || 0,
                  }
                : null;
              const trimmedUserQuery = newsletterSingleUserQuery.trim().toLowerCase();
              const matchingTargetUsers = users
                .filter((u) => {
                  if (!trimmedUserQuery) return true;
                  return (
                    (u.displayName || '').toLowerCase().includes(trimmedUserQuery) ||
                    (u.username || '').toLowerCase().includes(trimmedUserQuery) ||
                    (u.email || '').toLowerCase().includes(trimmedUserQuery)
                  );
                })
                .slice(0, 40);

              return (
                <div className="space-y-5">
                  {/* Subscriber Summary Stats */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Active Subscribers</p>
                      <p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
                        {activeSubscribers.length}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">Receive Team SocialIndia tips</p>
                    </div>

                    <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Opted Out (Inactive)</p>
                      <p className="text-2xl font-semibold text-slate-700 dark:text-slate-300 mt-1 tabular-nums">
                        {optedOutUsers.length}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">Turned off in Settings</p>
                    </div>

                    <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Total Users</p>
                      <p className="text-2xl font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">
                        {users.length}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">Default newsletter: Active</p>
                    </div>

                    <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Tips Sent</p>
                      <p className="text-2xl font-semibold text-blue-600 dark:text-blue-400 mt-1 tabular-nums">
                        {newsletterCampaigns.length}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">Delivered to Notifications</p>
                    </div>
                  </div>

                  {/* Legacy Sync Action Card if any users lack the field */}
                  {missingLegacyUsers.length > 0 && (
                    <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="text-xs font-medium text-blue-900 dark:text-blue-200 tabular-nums">
                        {missingLegacyUsers.length} existing user account(s) don&apos;t have a saved newsletter status yet. Activate newsletter for all of them now.
                      </div>
                      <button
                        type="button"
                        onClick={handleActivateNewsletterForAllMissing}
                        disabled={isBackfillingNewsletter}
                        className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                      >
                        {isBackfillingNewsletter ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                        <span>Activate Missing Users</span>
                      </button>
                    </div>
                  )}

                  {/* Compose Newsletter Tip Card */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                    <form
                      onSubmit={handleSendNewsletterTip}
                      className="lg:col-span-2 bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                        <div className="flex items-center gap-3">
                          <div className="p-2.5 bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 rounded-lg">
                            <Mail className="w-5 h-5" />
                          </div>
                          <div>
                            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                              Send Newsletter Notification
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Sent from <strong className="font-semibold text-slate-700 dark:text-slate-300">Team SocialIndia</strong> to {newsletterTargetMode === 'single' ? 'a selected creator’s Notification Bell' : 'all active subscribers’ Notification Bell'}.
                            </p>
                          </div>
                        </div>

                        {/* Recipient Mode Toggle: All Subscribers vs Single User */}
                        <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shrink-0 self-start sm:self-center">
                          <button
                            type="button"
                            onClick={() => {
                              setNewsletterTargetMode('all');
                              setNewsletterResultMsg(null);
                            }}
                            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                              newsletterTargetMode === 'all'
                                ? 'bg-blue-600 text-white'
                                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            All Users ({activeSubscribers.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setNewsletterTargetMode('single');
                              setNewsletterResultMsg(null);
                            }}
                            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                              newsletterTargetMode === 'single'
                                ? 'bg-blue-600 text-white'
                                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            Single User
                          </button>
                        </div>
                      </div>

                      {newsletterResultMsg && (
                        <div className={`p-3 rounded-lg text-xs font-medium flex items-center gap-2 border ${
                          newsletterResultMsg.type === 'success'
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                            : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                        }`}>
                          {newsletterResultMsg.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                          <span>{newsletterResultMsg.text}</span>
                        </div>
                      )}

                      {/* Single User Selector */}
                      {newsletterTargetMode === 'single' && (
                        <div className="space-y-2.5 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
                          <div className="flex items-center justify-between gap-2">
                            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                              Select Target User
                            </label>
                            {selectedNewsletterUser && (
                              <button
                                type="button"
                                onClick={() => setNewsletterSelectedUserId('')}
                                className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                              >
                                Change user
                              </button>
                            )}
                          </div>

                          {selectedNewsletterUser ? (
                            <div className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-white dark:bg-[#111318] border border-blue-300 dark:border-blue-800">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center text-xs font-semibold shrink-0 overflow-hidden">
                                  {selectedNewsletterUser.photoURL ? (
                                    <img
                                      src={selectedNewsletterUser.photoURL}
                                      alt={selectedNewsletterUser.displayName || selectedNewsletterUser.username || 'User'}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    getInitials(selectedNewsletterUser.displayName || selectedNewsletterUser.username || 'U')
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                    {selectedNewsletterUser.displayName || selectedNewsletterUser.username || 'User'}
                                  </p>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                    @{selectedNewsletterUser.username || 'user'}
                                    {selectedNewsletterUser.email ? ` • ${selectedNewsletterUser.email}` : ''}
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => setNewsletterSelectedUserId('')}
                                aria-label="Clear selected user"
                                className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <div className="relative">
                                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <input
                                  type="text"
                                  value={newsletterSingleUserQuery}
                                  onChange={(e) => setNewsletterSingleUserQuery(e.target.value)}
                                  placeholder="Search by channel name, @username, or email (e.g. Rumble TV, surkim)..."
                                  className="w-full pl-8 pr-8 py-2 bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                                />
                                {newsletterSingleUserQuery && (
                                  <button
                                    type="button"
                                    onClick={() => setNewsletterSingleUserQuery('')}
                                    aria-label="Clear user search"
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>

                              <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111318] divide-y divide-slate-100 dark:divide-slate-800/70">
                                {matchingTargetUsers.length === 0 ? (
                                  <p className="p-3 text-xs text-slate-500 text-center">
                                    No matching user found.
                                  </p>
                                ) : (
                                  matchingTargetUsers.map((u) => (
                                    <button
                                      key={u.uid}
                                      type="button"
                                      onClick={() => setNewsletterSelectedUserId(u.uid)}
                                      className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-blue-50/70 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <div className="w-7 h-7 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center text-[11px] font-semibold shrink-0 overflow-hidden">
                                          {u.photoURL ? (
                                            <img src={u.photoURL} alt={u.displayName || u.username || 'User'} className="w-full h-full object-cover" />
                                          ) : (
                                            getInitials(u.displayName || u.username || 'U')
                                          )}
                                        </div>
                                        <div className="min-w-0">
                                          <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                            {u.displayName || u.username || 'User'}
                                          </p>
                                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                            @{u.username || 'user'}
                                            {u.email ? ` • ${u.email}` : ''}
                                          </p>
                                        </div>
                                      </div>
                                      <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400 shrink-0">
                                        Select
                                      </span>
                                    </button>
                                  ))
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Quick Tip Starters */}
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Quick Tip Ideas</p>
                        <div className="flex flex-wrap gap-2">
                          {newsletterTargetMode === 'single' && selectedNewsletterUser && selectedUserStats && (
                            <button
                              type="button"
                              onClick={() => {
                                const firstName = (selectedNewsletterUser.displayName || selectedNewsletterUser.username || 'Creator').trim().split(' ')[0];
                                setNewsletterTitle(`Your SocialIndia Recap & Creator Tips, ${firstName}!`);
                                setNewsletterMessage(
                                  `Hi ${firstName}! Your Recap: ${selectedUserStats.videoCount} videos (${selectedUserStats.clipsCount} Clips, ${selectedUserStats.longCount} full), ${selectedUserStats.totalViews} views, ${selectedUserStats.totalLikes} likes & ${selectedUserStats.followers} followers.\n\nTips to grow faster: Upload more videos consistently (2-3 Clips of 30-60s + full videos weekly), use bold thumbnails & reply to comments to boost reach!`
                                );
                              }}
                              className="px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 text-xs font-semibold transition-colors cursor-pointer"
                            >
                              + Creator Recap & Upload Note
                            </button>
                          )}
                          {[
                            {
                              label: 'Creator Growth Tip',
                              title: 'Creator Tip from Team SocialIndia',
                              message: 'Use clear custom thumbnails and relevant hashtags on your videos and Clips to boost discovery across India!'
                            },
                            {
                              label: 'Clips Engagement Tip',
                              title: 'Boost Your Clips Reach',
                              message: 'Upload 3-4 short original Clips (20-45 sec) every week and reply to comments in Creator Studio to grow faster!'
                            },
                            {
                              label: 'Channel Safety Tip',
                              title: 'Account Safety Tip',
                              message: 'Keep your channel secure, add your profile photo & banner, and verify your public details so viewers trust your channel.'
                            }
                          ].map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => {
                                setNewsletterTitle(preset.title);
                                setNewsletterMessage(preset.message);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 text-xs font-medium transition-colors cursor-pointer"
                            >
                              + {preset.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Notification Title
                        </label>
                        <input
                          type="text"
                          value={newsletterTitle}
                          onChange={(e) => setNewsletterTitle(e.target.value)}
                          placeholder="e.g. Creator Growth Tip from Team SocialIndia"
                          maxLength={120}
                          className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Notification Message
                        </label>
                        <textarea
                          rows={4}
                          value={newsletterMessage}
                          onChange={(e) => setNewsletterMessage(e.target.value)}
                          placeholder="Write useful tips, feature highlights, or creator advice to appear in the notification..."
                          maxLength={800}
                          className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 resize-none"
                        />
                        <div className="flex justify-between text-[11px] text-slate-400 tabular-nums">
                          <span>
                            {newsletterTargetMode === 'single'
                              ? 'Delivers directly to the selected user’s Notification Bell.'
                              : 'Only users with Newsletter = Active will receive this notification.'}
                          </span>
                          <span>{newsletterMessage.length}/800</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                        <button
                          type="button"
                          disabled={!newsletterMessage.trim()}
                          onClick={async () => {
                            const fullNote = newsletterTitle.trim()
                              ? `${newsletterTitle.trim()}\n\n${newsletterMessage.trim()}`
                              : newsletterMessage.trim();
                            const copied = await safeCopyToClipboard(fullNote);
                            if (copied) {
                              addToast('Note copied! You can paste it in Notification or DM.', 'success');
                            } else {
                              addToast('Could not copy note automatically.', 'error');
                            }
                          }}
                          className="px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-200 text-xs font-medium rounded-lg flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Note</span>
                        </button>
                        <button
                          type="submit"
                          disabled={
                            isSendingNewsletter ||
                            !newsletterTitle.trim() ||
                            !newsletterMessage.trim() ||
                            (newsletterTargetMode === 'all' ? activeSubscribers.length === 0 : !selectedNewsletterUser)
                          }
                          className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-medium rounded-lg flex items-center gap-2 transition-colors cursor-pointer tabular-nums"
                        >
                          {isSendingNewsletter ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                          <span>
                            {newsletterTargetMode === 'single'
                              ? selectedNewsletterUser
                                ? `Send Notification to @${selectedNewsletterUser.username || selectedNewsletterUser.displayName}`
                                : 'Select a User to Send'
                              : `Send Tip to ${activeSubscribers.length} Active User${activeSubscribers.length === 1 ? '' : 's'}`}
                          </span>
                        </button>
                      </div>
                    </form>

                    {/* Live Notification Preview */}
                    <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 h-fit">
                      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        <Bell className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <span>Notification Preview</span>
                      </div>

                      <div className="p-3.5 rounded-lg bg-blue-50/70 dark:bg-blue-950/25 border border-blue-200/80 dark:border-blue-800/60 flex gap-3 items-start">
                        <img
                          src="/socialindia-icon.png"
                          alt="Team SocialIndia"
                          className="w-8 h-8 rounded-lg object-cover shrink-0 border border-blue-200 dark:border-blue-800 bg-white"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            Team SocialIndia
                          </p>
                          <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 mt-0.5 break-words">
                            {newsletterTitle.trim() || 'Tip Title preview'}
                          </p>
                          <p className="text-xs text-slate-700 dark:text-slate-200 leading-normal mt-1 break-words">
                            {newsletterMessage.trim() || 'Your tip message will appear right here inside the Notification bell.'}
                          </p>
                          <span className="text-[10px] text-slate-400 block mt-1.5">Just now</span>
                        </div>
                      </div>

                      <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 space-y-1 tabular-nums">
                        <p className="font-semibold text-slate-800 dark:text-slate-100">Delivery Rules</p>
                        <p>• Sender shown: <strong>Team SocialIndia</strong></p>
                        {newsletterTargetMode === 'single' ? (
                          <p>
                            • Target:{' '}
                            <strong>
                              {selectedNewsletterUser
                                ? `${selectedNewsletterUser.displayName || selectedNewsletterUser.username} (@${selectedNewsletterUser.username || 'user'})`
                                : 'No user selected yet'}
                            </strong>
                          </p>
                        ) : (
                          <>
                            <p>• Targets: <strong>{activeSubscribers.length}</strong> active subscribers</p>
                            <p>• Skips: <strong>{optedOutUsers.length}</strong> opted-out user(s)</p>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Previously Sent Newsletter Tips History */}
                  <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                        <History className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <span>Sent Newsletter Tips History</span>
                      </h3>
                      <span className="text-xs font-medium text-slate-400 tabular-nums">
                        {newsletterCampaigns.length} sent
                      </span>
                    </div>

                    {newsletterCampaigns.length === 0 ? (
                      <div className="p-8 text-center rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-dashed border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-500">
                        No newsletter tips sent yet. Use the form above to send your first tip from Team SocialIndia!
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                        {newsletterCampaigns.map((camp) => (
                          <div key={camp.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="space-y-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-semibold text-slate-900 dark:text-white">{camp.title}</span>
                                <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-[10px] font-medium">
                                  {camp.senderName || 'Team SocialIndia'}
                                </span>
                                {camp.targetMode === 'single' && (
                                  <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 text-[10px] font-medium">
                                    Single User: {camp.targetDisplayName || camp.targetUsername || 'User'}
                                    {camp.targetUsername ? ` (@${camp.targetUsername})` : ''}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-600 dark:text-slate-300 break-words">{camp.message}</p>
                            </div>
                            <div className="text-right shrink-0 space-y-0.5 tabular-nums">
                              <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                                {camp.targetMode === 'single' ? '1 user notified' : `${camp.recipientCount} users notified`}
                              </span>
                              <p className="text-[11px] text-slate-400">
                                {formatTimeAgo(camp.sentAt) || formatShortDate(camp.sentAt)}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* SECTION: FIREBASE VIDEO & METRICS EDIT TOOL */}
            {activeSection === 'firebase_edit' && (
              <div>
                <FirebaseVideoEditor 
                  addToast={addToast} 
                  onRefreshParentVideos={() => {
                    adminService.getAllVideos().then(setVideos);
                  }}
                />
              </div>
            )}

            {/* SECTION: MOBILE APP & APK UPDATES */}
            {activeSection === 'mobile_api' && (
              <AppUpdateManager addToast={addToast} />
            )}

            {/* SECTION: SOUND LIBRARY MANAGER */}
            {activeSection === 'sounds' && (
              <div className="space-y-5">
                {/* Add New Song Form Card */}
                <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
                  <div className="flex items-center gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                    <div className="p-2.5 bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 rounded-lg">
                      <Music className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white">Add New Music / Sound Track</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Upload or add new background music tracks for creators to use in Clips.</p>
                    </div>
                  </div>

                  <form onSubmit={handleAddSong} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Song Title *
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. Desi Bass & Dhol Beats"
                          value={newSongTitle}
                          onChange={(e) => setNewSongTitle(e.target.value)}
                          className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Artist / Musician *
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. DJ Bharat Swag"
                          value={newSongArtist}
                          onChange={(e) => setNewSongArtist(e.target.value)}
                          className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Cover Image (URL or upload)
                        </label>
                        <input
                          type="text"
                          placeholder="https://cdn.example.com/cover.jpg"
                          value={newSongCoverUrl}
                          onChange={(e) => {
                            setNewSongCoverUrl(e.target.value);
                            setNewSongCoverFile(null);
                            setNewSongCoverPreview('');
                          }}
                          className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                        />
                        <input
                          type="file"
                          accept="image/*"
                          aria-label="Upload sound cover image"
                          onChange={async event => {
                            const file = event.currentTarget.files?.[0];
                            if (!file) return;
                            if (!file.type.startsWith('image/')) {
                              addToast('Choose an image file for the sound cover.', 'error');
                              return;
                            }
                            try {
                              const preview = await readImagePreview(file);
                              setNewSongCoverFile(file);
                              setNewSongCoverPreview(preview);
                            } catch (error) {
                              addToast(error instanceof Error ? error.message : 'Could not read the selected image.', 'error');
                            }
                          }}
                          className="mt-2 block w-full text-xs text-slate-500 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-blue-700"
                        />
                        {newSongCoverPreview && (
                          <img src={newSongCoverPreview} alt="Selected cover preview" className="mt-2 h-12 w-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700" />
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Audio MP3 File URL *
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="https://cdn.example.com/audio/track.mp3"
                          value={newSongAudioUrl}
                          onChange={(e) => setNewSongAudioUrl(e.target.value)}
                          className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Category
                        </label>
                        <select
                          value={newSongCategory}
                          onChange={(e) => setNewSongCategory(e.target.value)}
                          className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 cursor-pointer"
                        >
                          <option value="Punjabi & Bollywood">Punjabi & Bollywood</option>
                          <option value="Lo-Fi & Chill">Lo-Fi & Chill</option>
                          <option value="Gaming & Tech">Gaming & Tech</option>
                          <option value="Trending Viral">Trending Viral</option>
                          <option value="Romantic & Acoustic">Romantic & Acoustic</option>
                          <option value="Classical & Fusion">Classical & Fusion</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex justify-end pt-1">
                      <button
                        type="submit"
                        disabled={isAddingSong}
                        className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium text-xs rounded-lg cursor-pointer transition-colors flex items-center gap-1.5 disabled:opacity-50"
                      >
                        {isAddingSong ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                        <span>Add Song to Library</span>
                      </button>
                    </div>
                  </form>
                </div>

                {/* Sound Library Catalog Table */}
                <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 tabular-nums">
                      Platform Sound Catalog ({sounds.length} Tracks)
                    </h3>
                  </div>

                  <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                    {sounds.map((s) => (
                      <div key={s.soundId} className="p-4 flex items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors">
                        <div className="flex items-center gap-3.5 min-w-0">
                          <img src={s.coverUrl} alt={s.title} className="w-11 h-11 rounded-lg object-cover shrink-0 border border-slate-200 dark:border-slate-700" />
                          <div className="min-w-0">
                            <h4 className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {s.title}
                            </h4>
                            <p className="text-xs text-slate-500 truncate mt-0.5">
                              {s.artist} • <span className="text-blue-600 dark:text-blue-400">{s.category}</span>
                            </p>
                            <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium mt-0.5 tabular-nums inline-flex items-center gap-1">
                              <TrendingUp className="w-3 h-3" />
                              <span>{s.usesCount || 0} Clips created</span>
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSound(s);
                              setEditingSoundCoverFile(null);
                              setEditingSoundCoverPreview('');
                            }}
                            className="px-2.5 py-1.5 text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 text-xs font-medium"
                            title="Edit sound track details"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Edit Details</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSong(s.soundId)}
                            className="p-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg transition-colors cursor-pointer"
                            title="Delete sound track"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* SECTION: AD CAMPAIGNS MANAGER */}
            {activeSection === 'advertising' && (
              <div className="space-y-5">
                {/* Stats Header Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <div className="p-4 rounded-xl bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800">
                    <p className="text-[11px] font-medium uppercase text-slate-400">Total Campaigns</p>
                    <p className="text-2xl font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">{adCampaigns.length}</p>
                    <p className="text-xs text-blue-600 dark:text-blue-400 mt-1">Platform Promotions</p>
                  </div>
                  <div className="p-4 rounded-xl bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800">
                    <p className="text-[11px] font-medium uppercase text-slate-400">Active Ads</p>
                    <p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">{adCampaigns.filter(a => a.status === 'active' || !a.status).length}</p>
                    <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1">Live in feed</p>
                  </div>
                  <div className="p-4 rounded-xl bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800">
                    <p className="text-[11px] font-medium uppercase text-slate-400">Total Ad Revenue</p>
                    <p className="text-2xl font-semibold font-mono text-sky-600 dark:text-sky-400 mt-1 tabular-nums">
                      ${adCampaigns.reduce((acc, a) => acc + (a.totalLimit || a.spent || 0), 0).toFixed(2)}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">Wallet deducted</p>
                  </div>
                  <div className="p-4 rounded-xl bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800">
                    <p className="text-[11px] font-medium uppercase text-slate-400">Total Ad Clicks</p>
                    <p className="text-2xl font-semibold text-indigo-600 dark:text-indigo-400 mt-1 tabular-nums">
                      {adCampaigns.reduce((acc, a) => acc + (a.results || 0), 0)}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">User Engagements</p>
                  </div>
                </div>

                {/* Ad Campaigns Table */}
                <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                        User Ad Campaigns Hub ({adCampaigns.length})
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Manage and audit sponsored video and banner ads across SocialIndia.</p>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-500 text-[11px] font-semibold uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="px-5 py-3">Status</th>
                          <th className="px-5 py-3">Ad Title / Sponsor</th>
                          <th className="px-5 py-3">Placement</th>
                          <th className="px-5 py-3">Target Country</th>
                          <th className="px-5 py-3">Pricing</th>
                          <th className="px-5 py-3">Spent / Total Limit</th>
                          <th className="px-5 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 text-slate-800 dark:text-slate-200">
                        {adCampaigns.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-14 text-center text-slate-400 font-medium">
                              No advertising campaigns created yet.
                            </td>
                          </tr>
                        ) : (
                          adCampaigns.map((ad, idx) => (
                            <tr key={ad.adId || idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors">
                              <td className="px-5 py-3.5">
                                <span className="px-2 py-0.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 rounded-md font-semibold text-[10px] uppercase">
                                  {ad.status || 'Active'}
                                </span>
                              </td>
                              <td className="px-5 py-3.5">
                                <p className="font-semibold text-slate-900 dark:text-white">{ad.sponsorName || ad.headline || 'Untitled Ad'}</p>
                                <p className="text-[11px] text-slate-400 truncate max-w-xs">{ad.description || ad.targetUrl}</p>
                              </td>
                              <td className="px-5 py-3.5">{ad.placement || 'Video Ad'}</td>
                              <td className="px-5 py-3.5 font-medium text-blue-600 dark:text-blue-400">{ad.targetCountry || 'Global'}</td>
                              <td className="px-5 py-3.5">
                                <span className="px-2 py-0.5 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 rounded-md text-[10px] font-semibold uppercase">
                                  {ad.pricingType === 'view' ? 'Pay Per View' : 'Pay Per Click ($0.7)'}
                                </span>
                              </td>
                              <td className="px-5 py-3.5 font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                ${(ad.spent || 0).toFixed(2)} / ${(ad.totalLimit || 0).toFixed(2)}
                              </td>
                              <td className="px-5 py-3.5 text-right">
                                <a
                                  href={ad.targetUrl || '#'}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-md text-xs font-medium cursor-pointer"
                                >
                                  <span>View Link</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* SECTION: PRO MEMBERS MANAGER ($10) */}
            {activeSection === 'pro_members' && (
              <div className="space-y-5">
                {/* Stats Header Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800">
                    <p className="text-[11px] font-medium uppercase text-slate-400">Total Pro Members</p>
                    <p className="text-2xl font-semibold text-amber-600 dark:text-amber-400 mt-1 tabular-nums">
                      {users.filter(u => u.role === 'creator' || u.role === 'admin').length}
                    </p>
                    <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">Verified Channel Badge</p>
                  </div>
                  <div className="p-4 rounded-xl bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800">
                    <p className="text-[11px] font-medium uppercase text-slate-400">Estimated Pro Revenue</p>
                    <p className="text-2xl font-semibold font-mono text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
                      ${(users.filter(u => u.role === 'creator' || u.role === 'admin').length * 10).toFixed(2)} USD
                    </p>
                    <p className="text-xs text-slate-500 mt-1">$10 / Member Subscription</p>
                  </div>
                  <div className="p-4 rounded-xl bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800">
                    <p className="text-[11px] font-medium uppercase text-slate-400">Standard Free Members</p>
                    <p className="text-2xl font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">
                      {users.filter(u => u.role !== 'creator' && u.role !== 'admin').length}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">Eligible for Pro Upgrade</p>
                  </div>
                </div>

                {/* Pro Members Table */}
                <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Pro Package ($10) Subscribed Members
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Manage Pro subscriptions, grant verified channel badges, and view wallet balances.</p>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-500 text-[11px] font-semibold uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="px-5 py-3">User</th>
                          <th className="px-5 py-3">Role</th>
                          <th className="px-5 py-3">Verified Badge</th>
                          <th className="px-5 py-3">Wallet Balance</th>
                          <th className="px-5 py-3">Points</th>
                          <th className="px-5 py-3 text-right">Pro Status Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 text-slate-800 dark:text-slate-200">
                        {users.map((u) => {
                          const isProUser = isUserVerified(u);
                          return (
                            <tr key={u.uid} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors">
                              <td className="px-5 py-3.5">
                                <div className="flex items-center gap-3">
                                  <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center font-semibold text-xs shrink-0 overflow-hidden border border-slate-200 dark:border-slate-700">
                                    {u.photoURL ? <img src={u.photoURL} alt={u.displayName || u.username} className="w-full h-full object-cover" /> : getInitials(u.displayName)}
                                  </div>
                                  <div>
                                    <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1">
                                      <span>{u.displayName || u.username}</span>
                                      {isProUser && <CheckCircle2 className="w-3.5 h-3.5 text-sky-500" />}
                                    </p>
                                    <p className="text-[11px] text-slate-400">@{u.username}</p>
                                  </div>
                                </div>
                              </td>
                              <td className="px-5 py-3.5 uppercase font-semibold text-[10px]">
                                <span className={`px-2 py-0.5 rounded-md ${isProUser ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
                                  {u.role}
                                </span>
                              </td>
                              <td className="px-5 py-3.5">
                                {isProUser ? (
                                  <span className="text-emerald-600 dark:text-emerald-400 font-medium inline-flex items-center gap-1 text-xs">
                                    <Check className="w-3.5 h-3.5" /> Active Verified
                                  </span>
                                ) : (
                                  <span className="text-slate-400 text-xs">Free Member</span>
                                )}
                              </td>
                              <td className="px-5 py-3.5 font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                                ${(u.walletBalance || 0).toFixed(2)} USD
                              </td>
                              <td className="px-5 py-3.5 font-mono font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                                {u.points || 0} pts
                              </td>
                              <td className="px-5 py-3.5 text-right">
                                {!isProUser ? (
                                  <button
                                    onClick={async () => {
                                      try {
                                        await adminService.updateUserProStatus(u.uid, true);
                                        addToast(`Granted Pro status & Blue Tick to @${u.username}`, 'success');
                                        const updated = await adminService.getAllUsers();
                                        setUsers(updated);
                                      } catch (err) {
                                        addToast('Failed to grant Pro status.', 'error');
                                      }
                                    }}
                                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-medium transition-colors cursor-pointer"
                                  >
                                    Grant Pro Package
                                  </button>
                                ) : (
                                  <button
                                    onClick={async () => {
                                      try {
                                        await adminService.updateUserProStatus(u.uid, false);
                                        addToast(`Revoked Pro status for @${u.username}`, 'info');
                                        const updated = await adminService.getAllUsers();
                                        setUsers(updated);
                                      } catch (err) {
                                        addToast('Failed to revoke Pro status.', 'error');
                                      }
                                    }}
                                    className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-rose-600 hover:text-white text-slate-600 dark:text-slate-300 rounded-lg text-xs font-medium transition-colors cursor-pointer"
                                  >
                                    Revoke Pro
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* SECTION: MONETIZATION REVIEW QUEUE */}
            {activeSection === 'monetization_requests' && (() => {
              const pendingCount = monetizationRequests.filter(r => r.status === 'pending').length;
              const approvedCount = monetizationRequests.filter(r => r.status === 'approved').length;
              const rejectedCount = monetizationRequests.filter(r => r.status === 'rejected').length;

              const filteredMonetization = monetizationRequests.filter((req) => {
                if (monetizationFilter !== 'all' && req.status !== monetizationFilter) return false;
                if (monetizationSearch.trim()) {
                  const q = monetizationSearch.toLowerCase();
                  return Boolean(
                    req.displayName?.toLowerCase().includes(q) ||
                    req.username?.toLowerCase().includes(q) ||
                    req.userEmail?.toLowerCase().includes(q) ||
                    req.selectedPath?.toLowerCase().includes(q)
                  );
                }
                return true;
              });

              return (
                <div className="space-y-6">
                  {/* Stats Counter Bar */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                    <div className="p-4 rounded-xl bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800">
                      <p className="text-[11px] font-medium uppercase text-slate-400">Total Applications</p>
                      <p className="text-2xl font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">
                        {monetizationRequests.length}
                      </p>
                      <p className="text-xs text-slate-500 mt-1">Submitted for review</p>
                    </div>

                    <div className="p-4 rounded-xl bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800">
                      <p className="text-[11px] font-medium uppercase text-amber-600 dark:text-amber-400">Pending Review</p>
                      <p className="text-2xl font-semibold text-amber-600 dark:text-amber-400 mt-1 tabular-nums">
                        {pendingCount}
                      </p>
                      <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">Awaiting Admin Approval</p>
                    </div>

                    <div className="p-4 rounded-xl bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800">
                      <p className="text-[11px] font-medium uppercase text-emerald-600 dark:text-emerald-400">Approved Partners</p>
                      <p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
                        {approvedCount}
                      </p>
                      <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1">Paid Videos & Clips Unlocked</p>
                    </div>

                    <div className="p-4 rounded-xl bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800">
                      <p className="text-[11px] font-medium uppercase text-rose-600 dark:text-rose-400">Rejected</p>
                      <p className="text-2xl font-semibold text-rose-600 dark:text-rose-400 mt-1 tabular-nums">
                        {rejectedCount}
                      </p>
                      <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">Declined or Paused</p>
                    </div>
                  </div>

                  {/* Filter & Search Bar */}
                  <div className="p-3.5 bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col md:flex-row items-center justify-between gap-3">
                    <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg overflow-x-auto w-full md:w-auto scrollbar-none">
                      {(['all', 'pending', 'approved', 'rejected'] as const).map((filter) => {
                        const count =
                          filter === 'all'
                            ? monetizationRequests.length
                            : filter === 'pending'
                            ? pendingCount
                            : filter === 'approved'
                            ? approvedCount
                            : rejectedCount;
                        return (
                          <button
                            key={filter}
                            type="button"
                            onClick={() => setMonetizationFilter(filter)}
                            className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 ${
                              monetizationFilter === filter
                                ? 'bg-white dark:bg-[#111318] text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            <span>{filter}</span>
                            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="relative w-full md:w-72">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={monetizationSearch}
                        onChange={(e) => setMonetizationSearch(e.target.value)}
                        placeholder="Search creator, handle, or email..."
                        className="w-full pl-9 pr-4 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  {/* Requests List */}
                  {filteredMonetization.length === 0 ? (
                    <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-2">
                      <DollarSign className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto" />
                      <h4 className="text-sm font-semibold text-slate-700 dark:text-slate-300">No Monetization Requests Found</h4>
                      <p className="text-xs text-slate-500 max-w-sm mx-auto">
                        {monetizationFilter === 'pending'
                          ? 'No pending creator monetization requests in queue.'
                          : 'No applications match your current search or filter query.'}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {filteredMonetization.map((req) => {
                        const isProcessing = isProcessingMonetizationId === req.id;
                        const targetUser = users.find((u) => u.uid === req.userId);
                        const liveVerified = targetUser ? isUserVerified(targetUser) : req.isAccountVerifiedSnapshot;
                        const creatorVideos = videos.filter((v) => v.creatorId === req.userId);
                        const creatorVideoIds = new Set(creatorVideos.map((v) => v.videoId));
                        const liveRemovedCount = creatorVideos.filter((v) => v.status === 'removed').length;
                        const creatorReportsCount = reports.filter(
                          (rep) =>
                            rep.targetId === req.userId ||
                            rep.targetCreatorId === req.userId ||
                            (rep.targetType === 'video' && creatorVideoIds.has(rep.targetId))
                        ).length;

                        const audit = req.auditSummary;
                        const suspiciousHrs = audit ? (audit.suspiciousWatchSeconds12m / 3600).toFixed(2) : '0.00';
                        const hasFraudAlert = Boolean(
                          audit &&
                            (audit.suspiciousWatchSeconds12m > 0 ||
                              audit.flaggedAccountsCount > 0 ||
                              (audit.anomalyFlags && audit.anomalyFlags.length > 0))
                        );

                        return (
                          <div
                            key={req.id}
                            className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-5 hover:border-slate-300 dark:hover:border-slate-700 transition-colors space-y-4"
                          >
                            {/* Card Header */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200/70 dark:border-slate-800">
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 flex items-center justify-center font-semibold text-xs shrink-0 overflow-hidden">
                                  {req.userPhotoURL ? (
                                    <img src={req.userPhotoURL} alt={req.displayName} className="w-full h-full object-cover" />
                                  ) : (
                                    getInitials(req.displayName || req.username)
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                      {req.displayName || req.username}
                                    </h4>
                                    {liveVerified && (
                                      <span title="Verified Account">
                                        <CheckCircle2 className="w-4 h-4 text-sky-500 shrink-0" />
                                      </span>
                                    )}
                                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold uppercase text-slate-600 dark:text-slate-400">
                                      {req.selectedPath === 'clips_views_90d' ? 'Path 2: Clips (90 Days)' : 'Path 1: Watch Hours (12 Months)'}
                                    </span>
                                  </div>
                                  <p className="text-xs text-slate-500 flex items-center gap-2 mt-0.5 flex-wrap">
                                    <span>@{req.username}</span>
                                    <span>•</span>
                                    <span>{req.userEmail || targetUser?.email || 'No email'}</span>
                                    <span>•</span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedStudioUserId(req.userId);
                                        setActiveSection('user_studio');
                                      }}
                                      className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer font-medium"
                                    >
                                      Inspect Studio
                                    </button>
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
                                {req.status === 'pending' ? (
                                  <span className="px-2.5 py-1 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-amber-700 dark:text-amber-300 font-semibold text-[11px] flex items-center gap-1.5">
                                    <Clock className="w-3.5 h-3.5" />
                                    <span>Pending Review</span>
                                  </span>
                                ) : req.status === 'approved' ? (
                                  <span className="px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 font-semibold text-[11px] flex items-center gap-1.5">
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Approved Partner</span>
                                  </span>
                                ) : (
                                  <span className="px-2.5 py-1 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400 font-semibold text-[11px] flex items-center gap-1.5">
                                    <XCircle className="w-3.5 h-3.5" />
                                    <span>Rejected</span>
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Eligibility & Policy Audit Grid */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 dark:bg-slate-900/50 p-4 rounded-lg border border-slate-200/70 dark:border-slate-800">
                              <div>
                                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Followers (Min 500)</p>
                                <p className="font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">
                                  {(targetUser?.followersCount ?? req.followersSnapshot).toLocaleString()}
                                </p>
                              </div>

                              <div>
                                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Valid Watch Hours (12 Months)</p>
                                <p className="font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">
                                  {req.validWatchHoursSnapshot.toLocaleString(undefined, { maximumFractionDigits: 2 })} hrs
                                </p>
                              </div>

                              <div>
                                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Valid Clips Views (90 Days)</p>
                                <p className="font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">
                                  {req.validClipsViewsSnapshot.toLocaleString()}
                                </p>
                              </div>

                              <div>
                                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Policy & Verification</p>
                                <p className="font-semibold mt-1 tabular-nums text-slate-800 dark:text-slate-200">
                                  {liveVerified ? 'Verified' : 'Unverified'} · {liveRemovedCount} removed · {creatorReportsCount} reports
                                </p>
                              </div>
                            </div>

                            {/* Admin-Only Watch-Time Fraud Audit Box */}
                            {hasFraudAlert && audit && (
                              <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs space-y-1">
                                <div className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                                  <AlertTriangle className="w-4 h-4 shrink-0" />
                                  <span>Admin Anti-Fraud Watch-Time Audit</span>
                                </div>
                                <p className="text-amber-800 dark:text-amber-200 tabular-nums">
                                  Excluded suspicious watch time: <strong>{suspiciousHrs} hrs</strong> across{' '}
                                  <strong>{audit.flaggedAccountsCount}</strong> flagged account(s) (hidden from creator progress).
                                </p>
                                {audit.anomalyFlags.length > 0 && (
                                  <p className="text-[11px] font-mono text-amber-700 dark:text-amber-300">
                                    Flags: {audit.anomalyFlags.join(', ')}
                                  </p>
                                )}
                              </div>
                            )}

                            {req.creatorNotes && (
                              <div className="text-xs bg-white dark:bg-[#0f1115] p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                                <span className="font-semibold text-slate-900 dark:text-white">Creator Note: </span>
                                "{req.creatorNotes}"
                              </div>
                            )}

                            {req.status === 'rejected' && req.rejectionReason && (
                              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400 text-xs">
                                <span className="font-semibold">Rejection Reason: </span>
                                <span>"{req.rejectionReason}"</span>
                              </div>
                            )}

                            {/* Footer & Actions */}
                            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-1">
                              <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                                Submitted: {new Date(req.submittedAt).toLocaleString()}
                                {req.reviewedAt && (
                                  <span className="ml-2">• Reviewed: {new Date(req.reviewedAt).toLocaleDateString()}</span>
                                )}
                              </p>

                              <div className="flex items-center gap-2 self-end sm:self-center">
                                {req.status === 'pending' && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={isProcessing}
                                      onClick={() => handleOpenRejectMonetizationModal(req)}
                                      className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/30 dark:hover:bg-rose-950/60 dark:text-rose-400 font-medium text-xs rounded-lg border border-rose-200 dark:border-rose-900 flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                                    >
                                      <XCircle className="w-3.5 h-3.5" />
                                      <span>Reject</span>
                                    </button>

                                    <button
                                      type="button"
                                      disabled={isProcessing}
                                      onClick={() => handleApproveMonetization(req)}
                                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs rounded-lg flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                                    >
                                      {isProcessing ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : (
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                      )}
                                      <span>Approve Monetization</span>
                                    </button>
                                  </>
                                )}

                                {req.status === 'approved' && (
                                  <button
                                    type="button"
                                    onClick={() => handleRevokeMonetization(req.userId, req.id)}
                                    className="px-3.5 py-2 bg-slate-100 hover:bg-rose-50 hover:text-rose-600 dark:bg-slate-800 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 text-slate-600 dark:text-slate-300 font-medium text-xs rounded-lg transition-colors cursor-pointer"
                                  >
                                    Pause Monetization
                                  </button>
                                )}

                                {req.status === 'rejected' && (
                                  <button
                                    type="button"
                                    disabled={isProcessing}
                                    onClick={() => handleApproveMonetization(req)}
                                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium text-xs rounded-lg flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                                  >
                                    {isProcessing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                                    <span>Re-approve Monetization</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* SECTION: VERIFICATION REQUESTS */}
            {activeSection === 'verification_requests' && (() => {
              const pendingCount = verificationRequests.filter(r => r.status === 'pending').length;
              const approvedCount = verificationRequests.filter(r => r.status === 'approved').length;
              const rejectedCount = verificationRequests.filter(r => r.status === 'rejected').length;

              const filteredRequests = verificationRequests.filter((req) => {
                if (verificationFilter !== 'all' && req.status !== verificationFilter) return false;
                if (verificationSearch.trim()) {
                  const q = verificationSearch.toLowerCase();
                  const matchName = req.fullName?.toLowerCase().includes(q);
                  const matchChannel = req.channelName?.toLowerCase().includes(q);
                  const matchUsername = req.username?.toLowerCase().includes(q);
                  const matchCategory = req.category?.toLowerCase().includes(q);
                  const matchDoc = req.documentNumberOrLink?.toLowerCase().includes(q);
                  return Boolean(matchName || matchChannel || matchUsername || matchCategory || matchDoc);
                }
                return true;
              });

              return (
                <div className="space-y-6">
                  {/* Stats Counter Bar */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                    <div className="p-4 rounded-xl bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800">
                      <p className="text-[11px] font-medium uppercase text-slate-400">Total Applications</p>
                      <p className="text-2xl font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">
                        {verificationRequests.length}
                      </p>
                      <p className="text-xs text-slate-500 mt-1">Received all time</p>
                    </div>

                    <div className="p-4 rounded-xl bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800">
                      <p className="text-[11px] font-medium uppercase text-amber-600 dark:text-amber-400">Pending Review</p>
                      <p className="text-2xl font-semibold text-amber-600 dark:text-amber-400 mt-1 tabular-nums">
                        {pendingCount}
                      </p>
                      <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">Awaiting Admin Action</p>
                    </div>

                    <div className="p-4 rounded-xl bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800">
                      <p className="text-[11px] font-medium uppercase text-emerald-600 dark:text-emerald-400">Approved & Verified</p>
                      <p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
                        {approvedCount}
                      </p>
                      <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1">Active Blue Ticks Granted</p>
                    </div>

                    <div className="p-4 rounded-xl bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800">
                      <p className="text-[11px] font-medium uppercase text-rose-600 dark:text-rose-400">Rejected Applications</p>
                      <p className="text-2xl font-semibold text-rose-600 dark:text-rose-400 mt-1 tabular-nums">
                        {rejectedCount}
                      </p>
                      <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">Declined by Admin</p>
                    </div>
                  </div>

                  {/* Filter & Search Bar */}
                  <div className="p-3.5 bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col md:flex-row items-center justify-between gap-3">
                    <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg overflow-x-auto w-full md:w-auto scrollbar-none">
                      {(['all', 'pending', 'approved', 'rejected'] as const).map((filter) => {
                        const count = filter === 'all'
                          ? verificationRequests.length
                          : filter === 'pending'
                          ? pendingCount
                          : filter === 'approved'
                          ? approvedCount
                          : rejectedCount;
                        return (
                          <button
                            key={filter}
                            type="button"
                            onClick={() => setVerificationFilter(filter)}
                            className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 ${
                              verificationFilter === filter
                                ? 'bg-white dark:bg-[#111318] text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            <span>{filter}</span>
                            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="relative w-full md:w-72">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={verificationSearch}
                        onChange={(e) => setVerificationSearch(e.target.value)}
                        placeholder="Search applicant, channel, or ID..."
                        className="w-full pl-9 pr-4 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  {/* Requests List */}
                  {filteredRequests.length === 0 ? (
                    <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-2">
                      <ShieldCheck className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto" />
                      <h4 className="text-sm font-semibold text-slate-700 dark:text-slate-300">No Verification Requests Found</h4>
                      <p className="text-xs text-slate-500 max-w-sm mx-auto">
                        {verificationFilter === 'pending'
                          ? 'All verification requests have been processed. No pending applications in queue.'
                          : 'No applications match your current search or filter query.'}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {filteredRequests.map((req) => {
                        const isProcessing = isProcessingVerificationId === req.id;
                        const isDocUrl = req.documentNumberOrLink?.startsWith('http') || req.documentNumberOrLink?.startsWith('www') || req.documentNumberOrLink?.includes('drive.google.com');
                        const targetUser = users.find(u => u.uid === req.userId);
                        const userHasBadge = targetUser ? isUserVerified(targetUser) : req.status === 'approved';

                        return (
                          <div
                            key={req.id}
                            className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-5 hover:border-slate-300 dark:hover:border-slate-700 transition-colors space-y-4"
                          >
                            {/* Card Top: User Info & Status */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200/70 dark:border-slate-800">
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 flex items-center justify-center font-semibold text-xs shrink-0 overflow-hidden">
                                  {req.userPhotoURL ? <img src={req.userPhotoURL} className="w-full h-full object-cover" /> : getInitials(req.displayName || req.fullName)}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                      {req.fullName}
                                    </h4>
                                    {userHasBadge && (
                                      <span title="Active Verified Badge">
                                        <CheckCircle2 className="w-4 h-4 text-sky-500 shrink-0" />
                                      </span>
                                    )}
                                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold uppercase text-slate-600 dark:text-slate-400">
                                      {targetUser?.role || 'User'}
                                    </span>
                                  </div>
                                  <p className="text-xs text-slate-500 flex items-center gap-2 mt-0.5 flex-wrap">
                                    <span>@{req.username}</span>
                                    <span>•</span>
                                    <span>{req.userEmail || 'No email provided'}</span>
                                    {req.contactPhone && (
                                      <>
                                        <span>•</span>
                                        <span className="font-mono text-slate-600 dark:text-slate-400 inline-flex items-center gap-1">
                                          <Phone className="w-3 h-3" />
                                          {req.contactPhone}
                                        </span>
                                      </>
                                    )}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
                                {req.status === 'pending' ? (
                                  <span className="px-2.5 py-1 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-amber-700 dark:text-amber-300 font-semibold text-[11px] flex items-center gap-1.5">
                                    <Clock className="w-3.5 h-3.5" />
                                    <span>Pending Review</span>
                                  </span>
                                ) : req.status === 'approved' ? (
                                  <span className="px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 font-semibold text-[11px] flex items-center gap-1.5">
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Approved & Verified</span>
                                  </span>
                                ) : (
                                  <span className="px-2.5 py-1 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400 font-semibold text-[11px] flex items-center gap-1.5">
                                    <XCircle className="w-3.5 h-3.5" />
                                    <span>Rejected</span>
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Card Body: Details Grid */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs bg-slate-50 dark:bg-slate-900/50 p-4 rounded-lg border border-slate-200/70 dark:border-slate-800">
                              <div>
                                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Channel / Brand Name</p>
                                <p className="font-semibold text-slate-900 dark:text-white mt-1 text-xs">{req.channelName}</p>
                              </div>

                              <div>
                                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Category</p>
                                <p className="font-medium text-blue-600 dark:text-blue-400 mt-1">{req.category}</p>
                              </div>

                              <div className="sm:col-span-2">
                                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Identity Document Proof</p>
                                <div className="flex items-center gap-2 mt-1 flex-wrap">
                                  <span className="font-medium text-slate-800 dark:text-slate-200">{req.documentType}:</span>
                                  <span className="font-mono text-slate-600 dark:text-slate-300 bg-white dark:bg-[#111318] px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                                    {req.documentNumberOrLink}
                                  </span>
                                  {isDocUrl && (
                                    <a
                                      href={req.documentNumberOrLink.startsWith('http') ? req.documentNumberOrLink : `https://${req.documentNumberOrLink}`}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 font-medium hover:underline"
                                    >
                                      <span>View Document</span>
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                  )}
                                </div>
                              </div>

                              {req.socialLinks && (
                                <div className="sm:col-span-2 lg:col-span-4">
                                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Social Media & Public Reference Links</p>
                                  <p className="font-medium text-blue-600 dark:text-blue-400 mt-1 break-all bg-white dark:bg-[#111318] p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                                    {req.socialLinks}
                                  </p>
                                </div>
                              )}

                              <div className="sm:col-span-2 lg:col-span-4">
                                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Reason / Bio Pitch for Verification</p>
                                <div className="mt-1 bg-white dark:bg-[#111318] p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 leading-relaxed">
                                  "{req.reason}"
                                </div>
                              </div>

                              {req.status === 'rejected' && req.rejectionReason && (
                                <div className="sm:col-span-2 lg:col-span-4 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400">
                                  <span className="font-semibold">Rejection Reason Provided: </span>
                                  <span>"{req.rejectionReason}"</span>
                                </div>
                              )}
                            </div>

                            {/* Card Footer: Timestamps and Action Buttons */}
                            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-1">
                              <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                                Submitted: {new Date(req.submittedAt).toLocaleString()}
                                {req.reviewedAt && (
                                  <span className="ml-2">
                                    • Reviewed: {new Date(req.reviewedAt).toLocaleDateString()}
                                  </span>
                                )}
                              </p>

                              <div className="flex items-center gap-2 self-end sm:self-center">
                                {req.status === 'pending' && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={isProcessing}
                                      onClick={() => handleOpenRejectVerificationModal(req)}
                                      className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/30 dark:hover:bg-rose-950/60 dark:text-rose-400 font-medium text-xs rounded-lg border border-rose-200 dark:border-rose-900 flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                                    >
                                      <XCircle className="w-3.5 h-3.5" />
                                      <span>Reject</span>
                                    </button>

                                    <button
                                      type="button"
                                      disabled={isProcessing}
                                      onClick={() => handleApproveVerification(req)}
                                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs rounded-lg flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                                    >
                                      {isProcessing ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : (
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                      )}
                                      <span>Approve & Grant Blue Tick</span>
                                    </button>
                                  </>
                                )}

                                {req.status === 'approved' && (
                                  <button
                                    type="button"
                                    onClick={() => handleRevokeVerification(req.userId, req.id)}
                                    className="px-3.5 py-2 bg-slate-100 hover:bg-rose-50 hover:text-rose-600 dark:bg-slate-800 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 text-slate-600 dark:text-slate-300 font-medium text-xs rounded-lg transition-colors cursor-pointer"
                                  >
                                    Revoke Blue Tick
                                  </button>
                                )}

                                {req.status === 'rejected' && (
                                  <button
                                    type="button"
                                    disabled={isProcessing}
                                    onClick={() => handleApproveVerification(req)}
                                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium text-xs rounded-lg flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                                  >
                                    {isProcessing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                                    <span>Re-approve & Grant Badge</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}
          </>
        )}

        {/* TRASH ITEM DETAIL MODAL */}
        {selectedTrashDetail && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl max-w-2xl w-full p-6 shadow-lg space-y-5 my-6 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 rounded-lg border border-blue-200/70 dark:border-blue-900">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">Compliance Archive Metadata</h3>
                    <p className="text-xs text-slate-500">Snapshot preserved under Indian IT Rules 2021</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedTrashDetail(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <XCircle className="w-5 h-5" />
                </button>
              </div>

              {/* Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 space-y-1">
                  <p className="text-[11px] font-medium uppercase text-slate-400 tracking-wider">Item Details</p>
                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{selectedTrashDetail.title}</p>
                  <p className="text-[11px] text-slate-500">{selectedTrashDetail.subtitle}</p>
                  <span className="inline-block mt-1 px-2 py-0.5 rounded text-[10px] font-semibold uppercase bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                    Type: {selectedTrashDetail.itemType}
                  </span>
                </div>

                <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 space-y-1">
                  <p className="text-[11px] font-medium uppercase text-slate-400 tracking-wider">Audit Timestamps</p>
                  <p className="text-[11px] text-slate-700 dark:text-slate-300 font-mono">
                    <strong>Deleted:</strong> {new Date(selectedTrashDetail.deletedAt).toLocaleString()}
                  </p>
                  <p className="text-[11px] text-slate-700 dark:text-slate-300 font-mono">
                    <strong>Auto-Purge Date:</strong> {new Date(selectedTrashDetail.scheduledPurgeDate).toLocaleDateString()}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    <strong>Deleted By:</strong> {selectedTrashDetail.deletedByName || selectedTrashDetail.deletedBy}
                  </p>
                </div>
              </div>

              {/* Data Snapshot JSON Viewer */}
              <div>
                <label className="block text-[11px] font-medium uppercase text-slate-400 tracking-wider mb-2">
                  Complete Lossless Database Snapshot (JSON)
                </label>
                <div className="p-4 bg-slate-950 text-slate-100 rounded-lg text-[11px] font-mono overflow-x-auto max-h-56 overflow-y-auto border border-slate-800">
                  <pre>{JSON.stringify(selectedTrashDetail.dataSnapshot, null, 2)}</pre>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setSelectedTrashDetail(null)}
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-medium rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  Close
                </button>
                {selectedTrashDetail.status !== 'restored' && (
                  <button
                    type="button"
                    onClick={async () => {
                      await handleRestoreTrash(selectedTrashDetail);
                      setSelectedTrashDetail(null);
                    }}
                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Resume & Restore Item</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* User Delete Confirmation Modal */}
        {userToDelete && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 shadow-lg space-y-5">
              <div className="flex items-center gap-3 text-rose-600 dark:text-rose-400">
                <div className="p-2.5 bg-rose-50 dark:bg-rose-950/40 rounded-lg border border-rose-200/70 dark:border-rose-900">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">Delete User Account</h3>
                  <p className="text-xs text-slate-500">180-Day Compliance Vault Archive</p>
                </div>
              </div>

              <div className="flex items-center gap-3 p-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="w-9 h-9 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center font-semibold text-xs shrink-0 overflow-hidden">
                  {userToDelete.photoURL ? <img src={userToDelete.photoURL} className="w-full h-full object-cover" /> : getInitials(userToDelete.displayName)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{userToDelete.displayName}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">@{userToDelete.username} • {userToDelete.role}</p>
                </div>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Deleting this user will deactivate their public profile. Their full profile snapshot will be safely preserved in the <strong className="text-slate-900 dark:text-white font-semibold">180-Day Compliance Trash Vault</strong> where you can restore it anytime if needed.
              </p>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setUserToDelete(null)}
                  disabled={isDeletingUser}
                  className="flex-1 py-2.5 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteUser}
                  disabled={isDeletingUser}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isDeletingUser ? 'Archiving...' : 'Move to Trash Vault'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Video Delete Confirmation Modal */}
        {videoToDelete && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 shadow-lg space-y-5">
              <div className="flex items-center gap-3 text-rose-600 dark:text-rose-400">
                <div className="p-2.5 bg-rose-50 dark:bg-rose-950/40 rounded-lg border border-rose-200/70 dark:border-rose-900">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">Delete Video (Archive to Vault)</h3>
                  <p className="text-xs text-slate-500">Safely retained in 180-Day Compliance Vault.</p>
                </div>
              </div>

              <div className="flex items-center gap-3 p-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="w-20 aspect-video rounded-md overflow-hidden bg-slate-200 dark:bg-slate-800 shrink-0">
                  <img src={videoToDelete.thumbnailUrl} alt={videoToDelete.title} className="w-full h-full object-cover" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{videoToDelete.title}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">By @{videoToDelete.creatorUsername}</p>
                </div>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                This video will be removed from public feeds and archived in the <strong className="text-slate-900 dark:text-white font-semibold">180-Day Compliance Trash Vault</strong>. You can resume or permanently purge it from there at any time.
              </p>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setVideoToDelete(null)}
                  disabled={isDeletingVideo}
                  className="flex-1 py-2.5 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteVideo}
                  disabled={isDeletingVideo}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isDeletingVideo ? 'Archiving...' : 'Move to Trash Vault'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ADMIN WALLET CREDIT MODAL */}
        {walletModalUser && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 shadow-lg space-y-5">
              <div className="flex items-center gap-3 text-emerald-600 dark:text-emerald-400">
                <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/40 rounded-lg border border-emerald-200/70 dark:border-emerald-900">
                  <Wallet className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">Credit Money to User Wallet</h3>
                  <p className="text-xs text-slate-500">Direct Admin Funds Allocation</p>
                </div>
              </div>

              <div className="flex items-center gap-3 p-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="w-9 h-9 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center font-semibold text-xs shrink-0 overflow-hidden">
                  {walletModalUser.photoURL ? <img src={walletModalUser.photoURL} className="w-full h-full object-cover" /> : getInitials(walletModalUser.displayName)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{walletModalUser.displayName}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                    @{walletModalUser.username} • Balance: ₹{(walletModalUser.walletBalance || 0).toFixed(2)} INR
                  </p>
                </div>
              </div>

              <form onSubmit={handleAdminCreditWallet} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Amount to Add (₹ INR)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">₹</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={creditAmount}
                      onChange={(e) => setCreditAmount(parseFloat(e.target.value) || 0)}
                      className="w-full pl-8 pr-4 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="flex gap-2">
                  {[5, 10, 25, 50, 100].map((amt) => (
                    <button
                      type="button"
                      key={amt}
                      onClick={() => setCreditAmount(amt)}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-mono font-medium border transition-colors cursor-pointer ${
                        creditAmount === amt
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      +₹{amt}
                    </button>
                  ))}
                </div>

                <div className="flex gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setWalletModalUser(null)}
                    disabled={isCrediting}
                    className="flex-1 py-2.5 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isCrediting || creditAmount <= 0}
                    className="flex-1 py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {isCrediting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                    <span>Add ₹{creditAmount.toFixed(2)} to Wallet</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* BONUS MONEY CREDIT MODAL */}
        {bonusModalUser && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 shadow-lg space-y-5">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border border-amber-200/70 dark:border-amber-900 flex items-center justify-center">
                    <Gift className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Add Bonus Money</h3>
                    <p className="text-xs text-slate-500">Reward bonus funds into user account</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setBonusModalUser(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* User details card */}
              <div className="p-3.5 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center font-semibold text-xs shrink-0 overflow-hidden">
                  {bonusModalUser.photoURL ? <img src={bonusModalUser.photoURL} className="w-full h-full object-cover" /> : getInitials(bonusModalUser.displayName)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{bonusModalUser.displayName}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                    @{bonusModalUser.username} • Bonus: ₹{(bonusModalUser.bonusBalance || 0).toFixed(2)} • Wallet: ₹{(bonusModalUser.walletBalance || 0).toFixed(2)}
                  </p>
                </div>
              </div>

              <form onSubmit={handleAdminAddBonus} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Credit Destination
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setBonusCreditTarget('bonus')}
                      className={`p-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                        bonusCreditTarget === 'bonus'
                          ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-500 text-amber-700 dark:text-amber-400'
                          : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-500'
                      }`}
                    >
                      <Gift className="w-3.5 h-3.5" />
                      <span>Bonus Money (₹)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBonusCreditTarget('wallet')}
                      className={`p-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                        bonusCreditTarget === 'wallet'
                          ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-500 text-emerald-700 dark:text-emerald-400'
                          : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-500'
                      }`}
                    >
                      <Wallet className="w-3.5 h-3.5" />
                      <span>Main Wallet (₹)</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1.5">
                    {bonusCreditTarget === 'bonus'
                      ? 'Bonus Money can be used to unlock & watch paid videos/clips.'
                      : 'Direct cash added to creator wallet balance, withdrawable anytime.'}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Amount to Add (₹ INR) *
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-emerald-600">₹</span>
                    <input
                      type="number"
                      step="1"
                      min="1"
                      max="100000"
                      required
                      value={bonusAmount}
                      onChange={(e) => setBonusAmount(parseFloat(e.target.value) || 0)}
                      className="w-full pl-8 pr-4 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div className="flex gap-2">
                  {[20, 50, 100, 200, 500].map((amt) => (
                    <button
                      type="button"
                      key={amt}
                      onClick={() => setBonusAmount(amt)}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-mono font-medium border transition-colors cursor-pointer ${
                        bonusAmount === amt
                          ? 'bg-amber-500 text-slate-950 border-amber-500'
                          : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      +₹{amt}
                    </button>
                  ))}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Reason / Description
                  </label>
                  <input
                    type="text"
                    value={bonusReason}
                    onChange={(e) => setBonusReason(e.target.value)}
                    placeholder="e.g. Creator Welcome Gift, Festival Bonus"
                    className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="flex gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setBonusModalUser(null)}
                    disabled={isAddingBonus}
                    className="flex-1 py-2.5 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isAddingBonus || bonusAmount <= 0}
                    className="flex-1 py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {isAddingBonus ? <Loader2 className="w-4 h-4 animate-spin" /> : <Gift className="w-4 h-4" />}
                    <span>Add ₹{bonusAmount.toFixed(2)} Bonus</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* PAYOUT DECISION / CONFIRMATION MODAL */}
        {payoutModalState.isOpen && payoutModalState.request && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl max-w-lg w-full p-6 shadow-lg space-y-5">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
                <div className="flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center border ${
                    payoutModalState.type === 'approve'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-200/70 dark:border-emerald-900'
                      : 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border-rose-200/70 dark:border-rose-900'
                  }`}>
                    {payoutModalState.type === 'approve' ? <Check className="w-4 h-4" /> : <X className="w-4 h-4" />}
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {payoutModalState.type === 'approve' ? 'Approve & Settle Payout' : 'Reject & Refund Withdrawal'}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {payoutModalState.type === 'approve'
                        ? 'Confirm payment after transferring funds to creator UPI'
                        : 'Decline request and automatically refund money to creator balance'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPayoutModalState({ isOpen: false, type: 'approve', request: null, notes: '' })}
                  disabled={isProcessingPayoutId === payoutModalState.request.id}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Creator details card */}
              <div className="p-4 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center font-semibold text-xs shrink-0 overflow-hidden">
                      {payoutModalState.request.userPhotoURL ? <img src={payoutModalState.request.userPhotoURL} className="w-full h-full object-cover" /> : getInitials(payoutModalState.request.displayName)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{payoutModalState.request.displayName}</p>
                      <p className="text-[11px] text-slate-500 truncate">@{payoutModalState.request.username} • {payoutModalState.request.userEmail}</p>
                      {payoutModalState.request.phone && (
                        <p className="text-[11px] text-slate-400 font-mono inline-flex items-center gap-1 mt-0.5">
                          <Phone className="w-3 h-3" />
                          <span>{payoutModalState.request.phone}</span>
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-[10px] uppercase font-medium text-slate-400 block">Amount</span>
                    <span className="text-xl font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      ₹{payoutModalState.request.amount.toFixed(2)}
                    </span>
                  </div>
                </div>

                {/* UPI details */}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between bg-white dark:bg-[#111318] p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                    <div>
                      <p className="text-[10px] font-medium uppercase text-slate-400 tracking-wider">UPI ID / VPA</p>
                      <p className="font-mono font-semibold text-sm text-slate-900 dark:text-white select-all">
                        {payoutModalState.request.upiId}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void safeCopyToClipboard(payoutModalState.request!.upiId);
                        addToast(`Copied UPI ID: ${payoutModalState.request!.upiId}`, 'info');
                      }}
                      className="px-2.5 py-1.5 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 text-blue-600 dark:text-blue-400 rounded-md text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </button>
                  </div>

                  {payoutModalState.type === 'approve' && (
                    <a
                      href={`upi://pay?pa=${encodeURIComponent(payoutModalState.request.upiId)}&pn=${encodeURIComponent(payoutModalState.request.displayName)}&am=${payoutModalState.request.amount}&cu=INR&tn=${encodeURIComponent('SocialIndia Creator Payout')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-blue-500" />
                      <span>Open in UPI App (Paytm / PhonePe / GPay)</span>
                    </a>
                  )}
                </div>
              </div>

              {/* Notes / Reason input */}
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {payoutModalState.type === 'approve' ? 'Transaction UTR / Settlement Reference Notes' : 'Reason for Rejection (Visible to User)'}
                </label>
                <input
                  type="text"
                  value={payoutModalState.notes}
                  onChange={(e) => setPayoutModalState(prev => ({ ...prev, notes: e.target.value }))}
                  placeholder={payoutModalState.type === 'approve' ? 'e.g. Paid via Paytm / UPI - UTR 412345678901' : 'e.g. Invalid UPI ID or verification required'}
                  className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              {/* Action buttons */}
              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setPayoutModalState({ isOpen: false, type: 'approve', request: null, notes: '' })}
                  disabled={isProcessingPayoutId === payoutModalState.request.id}
                  className="flex-1 py-2.5 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmPayoutAction}
                  disabled={isProcessingPayoutId === payoutModalState.request.id}
                  className={`flex-1 py-2.5 px-4 rounded-lg text-white text-xs font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${
                    payoutModalState.type === 'approve'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {isProcessingPayoutId === payoutModalState.request.id ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : payoutModalState.type === 'approve' ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <X className="w-4 h-4" />
                  )}
                  <span>
                    {payoutModalState.type === 'approve'
                      ? `Confirm & Mark ₹${payoutModalState.request.amount.toFixed(2)} Paid`
                      : `Confirm Reject & Refund ₹${payoutModalState.request.amount.toFixed(2)}`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* REJECT VERIFICATION MODAL */}
        {rejectModalRequest && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl max-w-lg w-full p-6 shadow-lg space-y-5">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200/70 dark:border-rose-900 flex items-center justify-center">
                    <XCircle className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Reject Verification Application
                    </h3>
                    <p className="text-xs text-slate-500">
                      Provide a clear reason so the creator can correct their details and re-apply.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRejectModalRequest(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs">
                <p className="font-semibold text-slate-900 dark:text-white">
                  Applicant: {rejectModalRequest.fullName} (@{rejectModalRequest.username})
                </p>
                <p className="text-slate-500">
                  Channel: <span className="font-medium text-slate-700 dark:text-slate-300">{rejectModalRequest.channelName}</span> • {rejectModalRequest.category}
                </p>
                <p className="text-slate-500 font-mono text-[11px]">
                  Document: {rejectModalRequest.documentType} ({rejectModalRequest.documentNumberOrLink})
                </p>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Reason for Rejection *
                </label>
                <textarea
                  rows={3}
                  required
                  value={rejectReasonInput}
                  onChange={(e) => setRejectReasonInput(e.target.value)}
                  placeholder="e.g. Identity document unreadable, or social links do not verify channel ownership."
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {[
                    'Document proof is unclear or unreadable',
                    'Name does not match identity document',
                    'Insufficient public media presence',
                    'Please provide official government ID link'
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setRejectReasonInput(preset)}
                      className="text-[11px] font-medium px-2.5 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setRejectModalRequest(null)}
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-medium text-xs rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isProcessingVerificationId === rejectModalRequest.id || !rejectReasonInput.trim()}
                  onClick={handleConfirmRejectVerification}
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-medium text-xs rounded-lg cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isProcessingVerificationId === rejectModalRequest.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5" />
                  )}
                  <span>Confirm Rejection</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* REJECT MONETIZATION MODAL */}
        {rejectMonetizationRequest && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl max-w-lg w-full p-6 shadow-lg space-y-5">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200/70 dark:border-rose-900 flex items-center justify-center">
                    <XCircle className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Reject Monetization Application
                    </h3>
                    <p className="text-xs text-slate-500">
                      Explain what the creator needs to fix before re-applying.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRejectMonetizationRequest(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1 text-xs">
                <p className="font-semibold text-slate-900 dark:text-white">
                  Creator: {rejectMonetizationRequest.displayName} (@{rejectMonetizationRequest.username})
                </p>
                <p className="text-slate-500 tabular-nums">
                  Followers: {rejectMonetizationRequest.followersSnapshot.toLocaleString()} · Watch Hours: {rejectMonetizationRequest.validWatchHoursSnapshot}h · Clips Views: {rejectMonetizationRequest.validClipsViewsSnapshot.toLocaleString()}
                </p>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Reason for Rejection *
                </label>
                <textarea
                  rows={3}
                  required
                  value={rejectMonetizationReason}
                  onChange={(e) => setRejectMonetizationReason(e.target.value)}
                  placeholder="Specify why the application was declined..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {[
                    'Watch-time or view manipulation anomaly detected',
                    'Reused or non-original content detected',
                    'Insufficient valid watch hours or Clips views',
                    'Active Community Guidelines policy issue',
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setRejectMonetizationReason(preset)}
                      className="text-[11px] font-medium px-2.5 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setRejectMonetizationRequest(null)}
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-medium text-xs rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isProcessingMonetizationId === rejectMonetizationRequest.id || !rejectMonetizationReason.trim()}
                  onClick={handleConfirmRejectMonetization}
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-medium text-xs rounded-lg cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isProcessingMonetizationId === rejectMonetizationRequest.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5" />
                  )}
                  <span>Confirm Rejection</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* SOUND TRACK EDIT MODAL */}
        {editingSound && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl max-w-lg w-full p-6 shadow-lg space-y-5">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border border-blue-200/70 dark:border-blue-900 flex items-center justify-center">
                    <Music className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Edit Sound Track Details</h3>
                    <p className="text-xs text-slate-500">Update track title, artist, audio link, or category in platform library</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingSound(null);
                    setEditingSoundCoverFile(null);
                    setEditingSoundCoverPreview('');
                  }}
                  disabled={isUpdatingSound}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleUpdateSong} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Track Title *</label>
                    <input
                      type="text"
                      required
                      value={editingSound.title}
                      onChange={(e) => setEditingSound(prev => prev ? { ...prev, title: e.target.value } : null)}
                      className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Artist / Creator *</label>
                    <input
                      type="text"
                      required
                      value={editingSound.artist}
                      onChange={(e) => setEditingSound(prev => prev ? { ...prev, artist: e.target.value } : null)}
                      className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Category / Genre</label>
                    <select
                      value={editingSound.category}
                      onChange={(e) => setEditingSound(prev => prev ? { ...prev, category: e.target.value } : null)}
                      className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                    >
                      <option value="Punjabi & Bollywood">Punjabi & Bollywood</option>
                      <option value="Trending Viral">Trending Viral</option>
                      <option value="Bhojpuri & Folk">Bhojpuri & Folk</option>
                      <option value="Lo-Fi & Chill">Lo-Fi & Chill</option>
                      <option value="Romantic & Acoustic">Romantic & Acoustic</option>
                      <option value="Classical & Fusion">Classical & Fusion</option>
                      <option value="Gaming & Tech">Gaming & Tech</option>
                      <option value="Devotional & Spiritual">Devotional & Spiritual</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Duration (Seconds)</label>
                    <input
                      type="number"
                      min="5"
                      max="300"
                      value={editingSound.duration || 30}
                      onChange={(e) => setEditingSound(prev => prev ? { ...prev, duration: parseInt(e.target.value) || 30 } : null)}
                      className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Audio MP3 URL *</label>
                  <input
                    type="url"
                    required
                    value={editingSound.audioUrl}
                    onChange={(e) => setEditingSound(prev => prev ? { ...prev, audioUrl: e.target.value } : null)}
                    placeholder="https://... audio stream file"
                    className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                  />
                  {editingSound.audioUrl && (
                    <div className="mt-2 p-2.5 bg-slate-50 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
                      <p className="text-[11px] font-medium text-slate-400 mb-1">Live Audio Preview:</p>
                      <audio src={editingSound.audioUrl} controls className="w-full h-8" />
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Cover Artwork URL</label>
                  <div className="flex gap-3 items-center">
                    {editingSoundCoverPreview || editingSound.coverUrl ? (
                      <img
                        src={editingSoundCoverPreview || editingSound.coverUrl}
                        alt="Cover preview"
                        className="w-11 h-11 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-400 shrink-0">
                        <Music className="w-5 h-5" />
                      </div>
                    )}
                    <input
                      type="url"
                      value={editingSound.coverUrl}
                      onChange={(e) => {
                        setEditingSound(prev => prev ? { ...prev, coverUrl: e.target.value } : null);
                        setEditingSoundCoverFile(null);
                        setEditingSoundCoverPreview('');
                      }}
                      placeholder="https://cdn.example.com/cover.jpg"
                      className="flex-1 px-3.5 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    aria-label="Upload sound cover image"
                    onChange={async event => {
                      const file = event.currentTarget.files?.[0];
                      if (!file) return;
                      if (!file.type.startsWith('image/')) {
                        addToast('Choose an image file for the sound cover.', 'error');
                        return;
                      }
                      try {
                        const preview = await readImagePreview(file);
                        setEditingSoundCoverFile(file);
                        setEditingSoundCoverPreview(preview);
                      } catch (error) {
                        addToast(error instanceof Error ? error.message : 'Could not read the selected image.', 'error');
                      }
                    }}
                    className="mt-2 block w-full text-xs text-slate-500 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-blue-700 dark:file:bg-blue-950/40 dark:file:text-blue-400"
                  />
                </div>

                <div className="flex gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSound(null);
                      setEditingSoundCoverFile(null);
                      setEditingSoundCoverPreview('');
                    }}
                    disabled={isUpdatingSound}
                    className="flex-1 py-2.5 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isUpdatingSound}
                    className="flex-1 py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {isUpdatingSound ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    <span>Save Sound Changes</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Subtitles & Captions Editor Modal (Admin Tool) */}
        {captionEditorVideo && (
          <CaptionEditorModal
            key={captionEditorVideo.videoId}
            video={captionEditorVideo}
            isOpen={!!captionEditorVideo}
            showMarkDoneAction={!captionEditorVideo.subtitleDone}
            onClose={() => setCaptionEditorVideo(null)}
            onSaved={(updatedCues, markedDone) => {
              const nowIso = markedDone ? new Date().toISOString() : undefined;
              setVideos((prev) => {
                const nextList = prev.map((item) =>
                  item.videoId === captionEditorVideo.videoId
                    ? {
                        ...item,
                        captions: updatedCues,
                        ...(markedDone ? { subtitleDone: true, subtitleDoneAt: nowIso } : {}),
                      }
                    : item
                );
                if (persistentAdminSnapshot) {
                  persistentAdminSnapshot = { ...persistentAdminSnapshot, videos: nextList };
                }
                return nextList;
              });
              addToast(
                markedDone
                  ? 'Subtitles saved and marked Done!'
                  : 'Subtitles saved! Viewers can turn on CC to see them.',
                'success'
              );
            }}
          />
        )}
      </main>
    </div>
  );
};

// Helper Components
const StatCard: React.FC<{ icon: any, label: string, value: number, color: 'blue' | 'indigo' | 'amber' | 'emerald' }> = ({ icon: Icon, label, value, color }) => {
  const colorMap = {
    blue: 'bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400 border-blue-200/70 dark:border-blue-900',
    indigo: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-400 border-indigo-200/70 dark:border-indigo-900',
    amber: 'bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400 border-amber-200/70 dark:border-amber-900',
    emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400 border-emerald-200/70 dark:border-emerald-900',
  };

  return (
    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111318] flex items-center gap-3.5">
      <div className={`p-2.5 rounded-lg border shrink-0 ${colorMap[color]}`}>
        <Icon className="w-4 h-4" />
      </div>
      <div>
        <p className="text-[11px] font-medium uppercase text-slate-400 dark:text-slate-500 tracking-wider mb-0.5">{label}</p>
        <p className="text-2xl font-semibold text-slate-900 dark:text-white leading-none tabular-nums">{value.toLocaleString()}</p>
      </div>
    </div>
  );
};

const LoaderIcon: React.FC<{ className?: string }> = ({ className }) => (
  <BarChart3 className={className} />
);
