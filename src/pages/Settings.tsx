import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { useRouter } from '../hooks/useRouter';
import { userService } from '../services/userService';
import { videoService } from '../services/videoService';
import { UserAvatar } from '../components/UserAvatar';
import { safeCopyToClipboard, safeLocalGet, safeMatchMedia } from '../utils/safeStorage';
import { 
  ArrowLeft,
  Sun,
  User, 
  Image as ImageIcon,
  Shield, 
  Key, 
  DollarSign, 
  CreditCard, 
  Wallet,
  Award, 
  ShieldCheck, 
  Info, 
  Trash2, 
  Check, 
  Loader2, 
  Mail, 
  Globe, 
  Clock, 
  ChevronDown, 
  ChevronRight,
  Upload, 
  CheckCircle2, 
  MessageSquare,
  Film,
  HelpCircle,
  Smartphone,
  Download,
  ExternalLink,
  AlertCircle,
  Lock,
  RefreshCw,
  PlayCircle,
  Subtitles
} from 'lucide-react';
import { payoutService } from '../services/payoutService';
import {
  WithdrawalRequest,
  Video,
  VerificationRequest,
  MonetizationEligibilityPath,
  MonetizationEligibilitySummary,
  MonetizationRequest,
} from '../types';
import { compressAvatar, compressBanner } from '../utils/imageUtils';
import { updateUserAvatarCache } from '../components/UserAvatar';
import { useTranslation, LanguageCode } from '../i18n';
import { adminConfigService } from '../services/adminConfigService';
import { isUserVerified } from '../utils/userUtils';
import { verificationService } from '../services/verificationService';
import { monetizationService, MONETIZATION_THRESHOLDS } from '../services/monetizationService';
import {
  AndroidAppUpdateConfig,
  CHECK_APP_UPDATE_EVENT,
  OPEN_AND_START_APP_UPDATE_EVENT,
  fetchLatestApkReleaseInfo,
  getInstalledAndroidAppInfo,
  isUpdateAvailable,
  triggerApkInstall,
} from '../services/appUpdateService';

interface SettingsProps {
  initialTab?: 
    | 'general'
    | 'appearance'
    | 'profile'
    | 'avatar_cover'
    | 'privacy'
    | 'password'
    | 'monetization'
    | 'balance'
    | 'wallet'
    | 'points'
    | 'verification'
    | 'my_info'
    | 'delete_account'
    | 'app_download'
    | 'language';
}

export const Settings: React.FC<SettingsProps> = ({ initialTab }) => {
  const { currentUser, currentUserProfile, refreshProfile, updateUserProfileState, addToast, openSwitchAccount, theme, setTheme } = useApp();
  const { route, navigate } = useRouter();
  const { t, language, setLanguage, isHindi } = useTranslation();

  const getDesiredTab = () => {
    if (initialTab === 'avatar_cover') return 'profile';
    if (initialTab) return initialTab;
    const qpTab = (route.searchParams?.tab || '').toLowerCase();
    if (qpTab === 'monetization') return 'monetization';
    if (qpTab === 'verification') return 'verification';
    if (route.param === 'monetization') return 'monetization';
    if (route.param === 'verification') return 'verification';
    if (route.param === 'download' || route.param === 'app' || route.param === 'apk' || route.param === 'app_download') {
      return 'app_download';
    }
    if (route.path === 'download-app' || route.path === 'app' || route.path === 'apk') {
      return 'app_download';
    }
    if (route.param === 'language') {
      return 'language';
    }
    if (route.param === 'profile' || route.param === 'avatar_cover') {
      return 'profile';
    }
    return 'general';
  };

  // Active Tab State
  const [activeTab, setActiveTab] = useState<
    | 'general'
    | 'appearance'
    | 'profile'
    | 'avatar_cover'
    | 'privacy'
    | 'password'
    | 'monetization'
    | 'balance'
    | 'wallet'
    | 'points'
    | 'verification'
    | 'my_info'
    | 'delete_account'
    | 'app_download'
    | 'language'
  >(getDesiredTab);

  // Detect Desktop Web (>= 1024px) vs Mobile/App (< 1024px) for tailored Settings
  const [isDesktopView, setIsDesktopView] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return safeMatchMedia('(min-width: 1024px)')?.matches ?? window.innerWidth >= 1024;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = safeMatchMedia('(min-width: 1024px)');
    if (!mq) return;
    const update = () => setIsDesktopView(mq.matches);
    update();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, []);

  // Appearance is already in the Web header profile menu; fallback on desktop resize
  useEffect(() => {
    if (isDesktopView && activeTab === 'appearance') {
      setActiveTab('general');
    }
  }, [isDesktopView, activeTab]);

  // Mobile View State: 'menu' shows settings list, 'content' shows active setting page with Back button
  const [mobileView, setMobileView] = useState<'menu' | 'content'>(() => {
    const tab = getDesiredTab();
    return tab !== 'general' ? 'content' : 'menu';
  });

  // General Settings Form
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [gender, setGender] = useState('Male');
  const [country, setCountry] = useState('Not selected');
  const [age, setAge] = useState('Not selected');
  const [newsletter, setNewsletter] = useState<'active' | 'inactive'>('active');
  const [allowComments, setAllowComments] = useState<boolean>(() => currentUserProfile?.allowComments !== false);
  const [autoplayEnabled, setAutoplayEnabled] = useState<boolean>(() => {
    try { return localStorage.getItem('socialindia_autoplay') !== 'false'; } catch { return true; }
  });
  const [captionsEnabled, setCaptionsEnabled] = useState<boolean>(() => {
    try { return localStorage.getItem('socialindia_captions') === 'true'; } catch { return false; }
  });

  useEffect(() => {
    const syncAutoplay = (e: Event) => {
      const val = (e as CustomEvent<{ enabled?: boolean }>).detail?.enabled;
      if (typeof val === 'boolean') setAutoplayEnabled(val);
    };
    const syncCaptions = (e: Event) => {
      const val = (e as CustomEvent<{ enabled?: boolean }>).detail?.enabled;
      if (typeof val === 'boolean') setCaptionsEnabled(val);
    };
    window.addEventListener('socialindia:autoplay-change', syncAutoplay);
    window.addEventListener('socialindia:captions-change', syncCaptions);
    return () => {
      window.removeEventListener('socialindia:autoplay-change', syncAutoplay);
      window.removeEventListener('socialindia:captions-change', syncCaptions);
    };
  }, []);

  // Profile Form
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [photoURL, setPhotoURL] = useState('');
  const [bannerURL, setBannerURL] = useState('');
  const [website, setWebsite] = useState('');

  // Password Change
  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [passwordStatusMsg, setPasswordStatusMsg] = useState('');

  // Wallet / Balance States
  const [walletBalance, setWalletBalance] = useState(0.00);
  const [mainBalance, setMainBalance] = useState(0.00);
  const [bonusBalance, setBonusBalance] = useState(0.00);
  const [isConvertingBonus, setIsConvertingBonus] = useState(false);
  const [walletMsg, setWalletMsg] = useState('');

  // Withdrawal States
  const [withdrawModalOpen, setWithdrawModalOpen] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState(500);
  const [withdrawUpiId, setWithdrawUpiId] = useState('');
  const [withdrawAccountName, setWithdrawAccountName] = useState('');
  const [withdrawPhone, setWithdrawPhone] = useState('');
  const [isSubmittingWithdraw, setIsSubmittingWithdraw] = useState(false);
  const [withdrawMsg, setWithdrawMsg] = useState('');
  const [myWithdrawals, setMyWithdrawals] = useState<WithdrawalRequest[]>([]);

  // Transfer Wallet -> Balance State
  const [transferToBalanceModalOpen, setTransferToBalanceModalOpen] = useState(false);
  const [transferToBalanceAmount, setTransferToBalanceAmount] = useState(50);
  const [isTransferringToBalance, setIsTransferringToBalance] = useState(false);

  // Points State
  const [points, setPoints] = useState(0);
  const [convertPointsInput, setConvertPointsInput] = useState(100);
  const [isConverting, setIsConverting] = useState(false);
  const [pointsConvertMsg, setPointsConvertMsg] = useState('');

  // Monetization & Video Stats
  const [creatorVideos, setCreatorVideos] = useState<Video[]>([]);
  const [loadingCreatorVideos, setLoadingCreatorVideos] = useState(false);
  const [userTotalViews, setUserTotalViews] = useState(0);
  const [isRequestingMonetization, setIsRequestingMonetization] = useState(false);
  const [monetizationMsg, setMonetizationMsg] = useState('');
  const [monetizationSummary, setMonetizationSummary] = useState<MonetizationEligibilitySummary | null>(null);
  const [loadingMonetizationEval, setLoadingMonetizationEval] = useState(false);
  const [latestMonetizationReq, setLatestMonetizationReq] = useState<MonetizationRequest | null>(null);
  const [confirmedOriginalContent, setConfirmedOriginalContent] = useState(false);
  const [monetizationCreatorNotes, setMonetizationCreatorNotes] = useState('');
  const [selectedApplicationPath, setSelectedApplicationPath] = useState<MonetizationEligibilityPath | undefined>(undefined);

  // In-line Status Messages
  const [saveMsg, setSaveMsg] = useState('');
  const [savingStatus, setSavingStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [handleStatus, setHandleStatus] = useState<'idle' | 'current' | 'checking' | 'available' | 'taken' | 'invalid'>('current');
  const handleCheckSeqRef = useRef(0);

  // User verification status & application states
  const isUserAlreadyVerified = isUserVerified(currentUserProfile);
  const isChannelMonetized = Boolean(
    currentUserProfile?.isMonetized ||
    currentUserProfile?.monetizationStatus === 'approved' ||
    currentUserProfile?.role === 'admin'
  );
  const [userVerificationRequest, setUserVerificationRequest] = useState<VerificationRequest | null>(null);
  const [loadingVerification, setLoadingVerification] = useState(false);
  const [submittingVerification, setSubmittingVerification] = useState(false);
  const [isEditingVerification, setIsEditingVerification] = useState(false);

  // Verification request form fields
  const [vFullName, setVFullName] = useState('');
  const [vChannelName, setVChannelName] = useState('');
  const [vCategory, setVCategory] = useState('Content Creator');
  const [vDocumentType, setVDocumentType] = useState('Aadhaar Card (Govt of India)');
  const [vDocumentNumberOrLink, setVDocumentNumberOrLink] = useState('');
  const [vSocialLinks, setVSocialLinks] = useState('');
  const [vContactPhone, setVContactPhone] = useState('');
  const [vReason, setVReason] = useState('');
  const [vFormError, setVFormError] = useState('');

  // APK & App Download states
  const DEFAULT_RELEASE_APK_URL = 'https://github.com/gaur12av678-dotcom/socialindia-bharat/releases/download/latest-apk/app-release.apk';
  const DEFAULT_DEBUG_APK_URL = 'https://github.com/gaur12av678-dotcom/socialindia-bharat/releases/download/latest-apk/app-debug.apk';
  const GITHUB_RELEASES_URL = 'https://github.com/gaur12av678-dotcom/socialindia-bharat/releases/tag/latest-apk';
  
  const [customApkUrl, setCustomApkUrl] = useState('');
  const [isSavingCustomApk, setIsSavingCustomApk] = useState(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<any>(null);
  const [isPwaInstalled, setIsPwaInstalled] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [installedAppInfo] = useState(() => getInstalledAndroidAppInfo());
  const [releaseInfo, setReleaseInfo] = useState<AndroidAppUpdateConfig | null>(null);

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);

  // Sync route param with activeTab (e.g. /settings/app_download or /settings/download)
  useEffect(() => {
    if (
      route.param === 'download' || 
      route.param === 'app' || 
      route.param === 'apk' || 
      route.param === 'app_download' ||
      route.path === 'download-app' ||
      route.path === 'app' ||
      route.path === 'apk'
    ) {
      setActiveTab('app_download');
      setMobileView('content');
    } else if (route.param === 'language') {
      setActiveTab('language');
      setMobileView('content');
    } else if (route.param === 'profile' || route.param === 'avatar_cover') {
      setActiveTab('profile');
      setMobileView('content');
    } else if (route.param === 'monetization' || route.searchParams?.tab === 'monetization') {
      setActiveTab('monetization');
      setMobileView('content');
    } else if (route.param === 'verification' || route.searchParams?.tab === 'verification') {
      setActiveTab('verification');
      setMobileView('content');
    }
  }, [route.path, route.param, route.searchParams?.tab]);

  // Real-time YouTube-style Handle (@username) availability check
  useEffect(() => {
    if (activeTab !== 'profile' && activeTab !== 'avatar_cover') return;

    const cleanHandle = username.replace(/^@+/, '').trim().toLowerCase();
    const savedHandle = (currentUserProfile?.username || '').replace(/^@+/, '').trim().toLowerCase();

    if (!cleanHandle || !/^[a-z0-9_]{3,20}$/.test(cleanHandle)) {
      setHandleStatus('invalid');
      return;
    }

    if (cleanHandle === savedHandle) {
      setHandleStatus('current');
      return;
    }

    const seq = ++handleCheckSeqRef.current;
    setHandleStatus('checking');

    let active = true;
    const timer = setTimeout(async () => {
      try {
        const taken = await userService.isUsernameTaken(cleanHandle, currentUser?.uid);
        if (!active || seq !== handleCheckSeqRef.current) return;
        setHandleStatus(taken ? 'taken' : 'available');
      } catch {
        if (!active || seq !== handleCheckSeqRef.current) return;
        setHandleStatus('idle');
      }
    }, 350);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [username, currentUserProfile?.username, currentUser?.uid, activeTab]);

  // Load custom APK URL and setup PWA install event listener
  useEffect(() => {
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);

    if (safeMatchMedia('(display-mode: standalone)')?.matches) {
      setIsPwaInstalled(true);
    }

    // Load custom APK URL & live Android release manifest
    adminConfigService.load().then((cfg) => {
      if (cfg && cfg.customApkUrl) {
        setCustomApkUrl(cfg.customApkUrl);
      } else {
        const local = safeLocalGet('socialindia_custom_apk_url');
        if (local) setCustomApkUrl(local);
      }
    }).catch(console.warn);

    fetchLatestApkReleaseInfo()
      .then((info) => setReleaseInfo(info))
      .catch(() => {});

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
    };
  }, []);

  const handleSaveCustomApkUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingCustomApk(true);
    try {
      localStorage.setItem('socialindia_custom_apk_url', customApkUrl.trim());
      await adminConfigService.save({ customApkUrl: customApkUrl.trim() });
      addToast(isHindi ? 'कस्टम एपीके डाउनलोड लिंक सेव हो गया!' : 'Custom APK download URL saved!', 'success');
    } catch (err: any) {
      addToast(err?.message || 'Failed to save APK URL', 'error');
    } finally {
      setIsSavingCustomApk(false);
    }
  };

  const handleCopyApkLink = () => {
    const url = customApkUrl.trim() || DEFAULT_RELEASE_APK_URL;
    void safeCopyToClipboard(url);
    setCopiedLink(true);
    addToast(isHindi ? 'डाउनलोड लिंक क्लिपबोर्ड में कॉपी हो गया!' : 'APK Download link copied to clipboard!', 'success');
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const handleShareApk = async () => {
    const url = customApkUrl.trim() || DEFAULT_RELEASE_APK_URL;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'SocialIndia Android App',
          text: isHindi ? 'सोशलइंडिया का आधिकारिक एंड्रॉयड ऐप डाउनलोड करें:' : 'Download the official SocialIndia Android app:',
          url: url
        });
      } catch {
        // User cancelled share
      }
    } else {
      handleCopyApkLink();
    }
  };

  const handleTriggerPwaInstall = async () => {
    if (!deferredInstallPrompt) {
      addToast(
        isHindi 
          ? 'ब्राउज़र मेनू (⋮) में जाकर "Add to Home screen" या "Install App" चुनें।' 
          : 'Open your browser menu (⋮) and tap "Add to Home screen" or "Install app".', 
        'info'
      );
      return;
    }
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsPwaInstalled(true);
      addToast(isHindi ? 'ऐप सफलतापूर्वक इंस्टॉल हो गया!' : 'App installed successfully!', 'success');
    }
    setDeferredInstallPrompt(null);
  };

  // Load User Data & Stats accurately
  useEffect(() => {
    if (currentUserProfile) {
      setUsername(currentUserProfile.username || '');
      setEmail(currentUserProfile.email || '');
      setDisplayName(currentUserProfile.displayName || '');
      setBio(currentUserProfile.bio || '');
      setPhotoURL(currentUserProfile.photoURL || '');
      setBannerURL(currentUserProfile.bannerURL || '');
      setGender((currentUserProfile as any).gender || 'Prefer not to say');
      const cleanC = (currentUserProfile.country || 'Not selected').replace(/[\uD83C-\uDBFF\uDC00-\uDFFF]/g, '').trim() || 'Not selected';
      setCountry(cleanC);
      setAge(currentUserProfile.age || 'Not selected');
      setPoints(currentUserProfile.points ?? 118);
      setWalletBalance(currentUserProfile.walletBalance ?? 0.00);
      setMainBalance(currentUserProfile.mainBalance ?? 972.01);
      setBonusBalance(currentUserProfile.bonusBalance ?? 0.00);
      if (currentUserProfile.upiId) {
        setWithdrawUpiId(currentUserProfile.upiId);
      }
      if (currentUserProfile.displayName) {
        setWithdrawAccountName(currentUserProfile.displayName);
      }
      setNewsletter(currentUserProfile.newsletter === false ? 'inactive' : 'active');
      setAllowComments(currentUserProfile.allowComments !== false);
      const savedLink =
        currentUserProfile.socialLinks?.website ||
        currentUserProfile.socialLinks?.instagram ||
        currentUserProfile.socialLinks?.twitter ||
        currentUserProfile.socialLinks?.youtube ||
        currentUserProfile.socialLinks?.telegram ||
        '';
      setWebsite(savedLink);
    }

    if (currentUser) {
      setLoadingCreatorVideos(true);
      videoService.getCreatorVideos(currentUser.uid).then((videos: Video[]) => {
        setCreatorVideos(videos || []);
        const total = (videos || []).reduce((acc: number, v: any) => acc + (Number(v.viewsCount ?? (v as any).views ?? 0)), 0);
        setUserTotalViews(total);
      }).catch(console.warn).finally(() => {
        setLoadingCreatorVideos(false);
      });

      payoutService.getWithdrawalRequests(currentUser.uid).then(setMyWithdrawals).catch(console.warn);
    }
  }, [currentUser, currentUserProfile]);

  // Load user verification application status
  useEffect(() => {
    if (currentUser?.uid && !isUserAlreadyVerified) {
      setLoadingVerification(true);
      verificationService.getUserVerificationRequest(currentUser.uid)
        .then((req) => {
          setUserVerificationRequest(req);
          if (req) {
            setVFullName(req.fullName || '');
            setVChannelName(req.channelName || '');
            setVCategory(req.category || 'Content Creator');
            setVDocumentType(req.documentType || 'Aadhaar Card (Govt of India)');
            setVDocumentNumberOrLink(req.documentNumberOrLink || '');
            setVSocialLinks(req.socialLinks || '');
            setVContactPhone(req.contactPhone || '');
            setVReason(req.reason || '');
          } else {
            setVChannelName(currentUserProfile?.displayName || currentUserProfile?.username || '');
          }
        })
        .catch(console.warn)
        .finally(() => {
          setLoadingVerification(false);
        });
    }
    return () => {};
  }, [currentUser?.uid, isUserAlreadyVerified, currentUserProfile?.displayName, currentUserProfile?.username]);

  // Evaluate Monetization Eligibility (valid watch hours excluding single-account/bot inflation + 90-day Clips views)
  useEffect(() => {
    if (!currentUser?.uid || !currentUserProfile) return;
    if (activeTab !== 'monetization' && !isChannelMonetized) return;

    let cancelled = false;
    setLoadingMonetizationEval(true);

    Promise.all([
      monetizationService.evaluateCreatorEligibility(currentUserProfile, creatorVideos),
      monetizationService.getUserLatestMonetizationRequest(currentUser.uid),
    ])
      .then(([summary, latestReq]) => {
        if (cancelled) return;
        setMonetizationSummary(summary);
        setLatestMonetizationReq(latestReq);
        if (summary.qualifiedPath && !selectedApplicationPath) {
          setSelectedApplicationPath(summary.qualifiedPath);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingMonetizationEval(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, currentUser?.uid, currentUserProfile, creatorVideos]);

  // Save changes handler (General Account Info)
  const handleSaveGeneral = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!currentUser) return;

    setSavingStatus('saving');
    setSaveMsg('');
    try {
      const updates = {
        gender,
        country,
        age,
        newsletter: newsletter === 'active',
      };
      await userService.updateProfile(currentUser.uid, updates);
      await refreshProfile();
      setSavingStatus('saved');
      const okMsg = isHindi ? 'सेटिंग्स सफलतापूर्वक सहेजी गईं।' : 'Settings saved successfully.';
      setSaveMsg(okMsg);
      setTimeout(() => {
        setSaveMsg('');
        setSavingStatus('idle');
      }, 3000);
      addToast(okMsg, 'success');
    } catch (err) {
      console.error(err);
      setSavingStatus('error');
      setSaveMsg(err instanceof Error ? err.message : (isHindi ? 'सेटिंग्स सहेजने में विफल।' : 'Failed to save settings.'));
    }
  };

  // Immediate toggle handler for Newsletter preference
  const handleToggleNewsletter = async (next: 'active' | 'inactive') => {
    setNewsletter(next);
    if (!currentUser) return;
    const isActive = next === 'active';
    try {
      updateUserProfileState({ newsletter: isActive });
      await userService.updateProfile(currentUser.uid, { newsletter: isActive });
    } catch (err) {
      console.warn('Could not persist newsletter toggle immediately:', err);
    }
  };

  // Immediate toggle handler for Allow Comments on Videos (default ON unless manually turned OFF)
  const handleToggleAllowComments = async (next: boolean) => {
    const prev = allowComments;
    setAllowComments(next);
    if (!currentUser) return;
    try {
      updateUserProfileState({ allowComments: next });
      await userService.updateProfile(currentUser.uid, { allowComments: next });
      addToast(
        next
          ? (isHindi ? 'नए वीडियो के लिए कमेंट्स चालू किए गए।' : 'Comments enabled by default for new uploads.')
          : (isHindi ? 'नए वीडियो अपलोड के लिए कमेंट्स बंद किए गए।' : 'Comments will be disabled by default on new uploads.'),
        'success'
      );
    } catch (err) {
      console.warn('Could not update comment privacy preference:', err);
      setAllowComments(prev);
      updateUserProfileState({ allowComments: prev });
      addToast(isHindi ? 'गोपनीयता सेटिंग सहेजने में विफल।' : 'Failed to save privacy preference.', 'error');
    }
  };

  // Save unified YouTube-style Channel Profile (Name, Handle/Username, Bio, Links, Avatar, Banner)
  const handleSaveProfile = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!currentUser || savingStatus === 'saving') return;

    const cleanUsername = username.replace(/^@+/, '').trim().toLowerCase();
    const savedUsername = (currentUserProfile?.username || '').replace(/^@+/, '').trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(cleanUsername)) {
      setHandleStatus('invalid');
      setSavingStatus('error');
      setSaveMsg(
        isHindi
          ? 'हैंडल (यूज़रनेम) 3–20 अक्षरों का होना चाहिए और इसमें केवल छोटे अक्षर, नंबर या अंडरस्कोर (_) हो सकते हैं।'
          : 'Handle must be 3–20 characters and contain only lowercase letters, numbers, and underscores.'
      );
      return;
    }

    setSavingStatus('saving');
    setSaveMsg('');
    let didSucceed = false;

    try {
      // Strictly verify handle uniqueness before saving if changed
      if (cleanUsername !== savedUsername) {
        const isTaken = await userService.isUsernameTaken(cleanUsername, currentUser.uid);
        if (isTaken) {
          setHandleStatus('taken');
          setSavingStatus('error');
          setSaveMsg(
            isHindi
              ? `@${cleanUsername} हैंडल पहले से किसी और के पास है। कृपया कोई दूसरा हैंडल चुनें।`
              : `@${cleanUsername} is already taken. Please choose a different handle.`
          );
          return;
        }
      }

      const currentAv = photoURL || currentUserProfile?.photoURL || '';
      const currentBn = bannerURL || currentUserProfile?.bannerURL || '';
      const cleanLink = website.trim();
      const cleanDisplayName = displayName.trim();

      const updates: Record<string, any> = {
        displayName: cleanDisplayName,
        bio: bio.trim(),
        gender,
        socialLinks: {
          website: cleanLink
        }
      };

      if (cleanUsername !== savedUsername) {
        updates.username = cleanUsername;
      }
      if (currentAv !== (currentUserProfile?.photoURL || '')) {
        updates.photoURL = currentAv;
      }
      if (currentBn !== (currentUserProfile?.bannerURL || '')) {
        updates.bannerURL = currentBn;
      }

      // Guard against indefinite network stalls while persisting profile updates
      await Promise.race([
        userService.updateProfile(currentUser.uid, updates),
        new Promise<void>((resolve) => setTimeout(resolve, 10000)),
      ]);

      setUsername(cleanUsername);
      setHandleStatus('current');
      updateUserProfileState({
        ...updates,
        username: cleanUsername,
      });
      if (currentAv) {
        updateUserAvatarCache(currentUser.uid, currentAv, cleanDisplayName || cleanUsername);
      }

      // Background sync without blocking the Publish button spinner
      videoService.syncCreatorProfileToVideos(currentUser.uid, {
        photoURL: currentAv,
        displayName: cleanDisplayName,
        username: cleanUsername
      }).catch(console.warn);
      refreshProfile().catch(console.warn);

      didSucceed = true;
      setSavingStatus('saved');
      const okMsg = isHindi ? 'प्रोफ़ाइल सफलतापूर्वक अपडेट हो गई।' : 'Profile changes published successfully.';
      setSaveMsg(okMsg);
      setTimeout(() => {
        setSaveMsg('');
        setSavingStatus((prev) => (prev === 'saved' ? 'idle' : prev));
      }, 3000);
      addToast(okMsg, 'success');
    } catch (err) {
      console.error(err);
      const errMsg = err instanceof Error ? err.message : (isHindi ? 'प्रोफ़ाइल सहेजने में विफल।' : 'Failed to save profile.');
      if (errMsg.toLowerCase().includes('taken')) {
        setHandleStatus('taken');
      }
      setSavingStatus('error');
      setSaveMsg(errMsg);
    } finally {
      if (!didSucceed) {
        setSavingStatus((prev) => (prev === 'saving' ? 'idle' : prev));
      }
    }
  };

  // Convert Points Handler
  const handleConvertPoints = async () => {
    if (!currentUser) return;
    setPointsConvertMsg('');

    if (convertPointsInput <= 0) {
      setPointsConvertMsg('Please enter a valid number of points.');
      return;
    }

    if (points < convertPointsInput) {
      setPointsConvertMsg(`Insufficient points. You have ${points} points.`);
      return;
    }

    setIsConverting(true);
    try {
      const res = await userService.convertPointsToWallet(currentUser.uid, convertPointsInput);
      setPoints(res.newPoints);
      setWalletBalance(res.newWalletBalance);
      await refreshProfile();
      setPointsConvertMsg(
        isHindi 
          ? `सफलतापूर्वक ${convertPointsInput} पॉइंट्स कन्वर्ट किए गए और वॉलेट में ₹${res.addedAmount.toFixed(2)} जुड़े!` 
          : `Converted ${convertPointsInput} points into ₹${res.addedAmount.toFixed(2)} wallet balance!`
      );
    } catch (err: any) {
      setPointsConvertMsg(err.message || 'Failed to convert points.');
    } finally {
      setIsConverting(false);
    }
  };

  // Convert Bonus Balance to Wallet
  const handleConvertBonusToWallet = async () => {
    if (!currentUser || bonusBalance <= 0) return;
    setIsConvertingBonus(true);
    try {
      const currentW = currentUserProfile?.walletBalance || 0;
      const newW = currentW + bonusBalance;
      await userService.updateProfile(currentUser.uid, {
        walletBalance: newW,
        bonusBalance: 0
      });
      await refreshProfile();
      setWalletBalance(newW);
      setBonusBalance(0);
      addToast('Bonus moved to wallet.', 'success');
    } catch (err: any) {
      addToast(err.message || 'Failed.', 'error');
    } finally {
      setIsConvertingBonus(false);
    }
  };

  // Transfer from Wallet to Withdrawable Balance
  const handleTransferWalletToBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;

    if (transferToBalanceAmount <= 0 || transferToBalanceAmount > walletBalance) return;

    setIsTransferringToBalance(true);
    try {
      const newW = walletBalance - transferToBalanceAmount;
      const newM = mainBalance + transferToBalanceAmount;
      await userService.updateProfile(currentUser.uid, {
        walletBalance: newW,
        mainBalance: newM
      });
      await refreshProfile();
      setWalletBalance(newW);
      setMainBalance(newM);
      setTransferToBalanceModalOpen(false);
      addToast(`Moved ₹${transferToBalanceAmount.toFixed(2)} to Balance.`, 'success');
    } catch (err: any) {
      addToast(err.message, 'error');
    } finally {
      setIsTransferringToBalance(false);
    }
  };

  // Submit Withdrawal Request directly from Wallet
  const handleWithdrawSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setWithdrawMsg('');

    const availableBal = Number(currentUserProfile?.walletBalance ?? currentUserProfile?.mainBalance ?? 972.01);

    if (withdrawAmount < 500 || withdrawAmount > availableBal || !withdrawUpiId.trim()) {
      setWithdrawMsg(isHindi
        ? `न्यूनतम निकासी ₹500 है। कृपया ₹500 से ${availableBal.toFixed(2)} तक की राशि और सही UPI ID दर्ज करें।`
        : `Minimum withdrawal is ₹500. Enter an amount from ₹500 to ₹${availableBal.toFixed(2)} and a valid UPI ID.`);
      return;
    }

    setIsSubmittingWithdraw(true);
    try {
      await payoutService.createWithdrawalRequest(
        currentUser.uid,
        withdrawAmount,
        withdrawUpiId.trim(),
        withdrawAccountName.trim() || currentUserProfile?.displayName || currentUserProfile?.username || 'User',
        withdrawPhone.trim()
      );

      const newBal = Number(Math.max(0, availableBal - withdrawAmount).toFixed(2));
      await userService.updateProfile(currentUser.uid, {
        walletBalance: newBal,
        mainBalance: newBal,
        upiId: withdrawUpiId.trim()
      });
      await refreshProfile();
      setWalletBalance(newBal);
      setMainBalance(newBal);

      const updated = await payoutService.getWithdrawalRequests(currentUser.uid);
      setMyWithdrawals(updated);

      setWithdrawMsg(isHindi ? 'विथड्रॉल अनुरोध सफलतापूर्वक भेजा गया! यह एडमिन पैनल में अनुमोदन हेतु उपलब्ध है।' : 'Withdrawal request submitted! Sent to Admin Panel for payout processing.');
      addToast(isHindi ? 'विथड्रॉल अनुरोध एडमिन पैनल में भेजा गया!' : 'Withdrawal request submitted to Admin Panel!', 'success');
      setTimeout(() => {
        setWithdrawModalOpen(false);
        setWithdrawMsg('');
      }, 1500);
    } catch (err: any) {
      setWithdrawMsg(err.message || 'Failed to submit withdrawal request.');
      addToast(err.message || 'Failed to submit withdrawal.', 'error');
    } finally {
      setIsSubmittingWithdraw(false);
    }
  };

  // Monetization Program Eligibility & Platform Review Request
  const currentFollowers = monetizationSummary?.followersCount ?? (currentUserProfile?.followersCount ?? 0);
  const validWatchHours12m = monetizationSummary?.validWatchHours12m ?? 0;
  const validClipsViews90d = monetizationSummary?.validClipsViews90d ?? 0;
  const followersRequirementMet = currentFollowers >= MONETIZATION_THRESHOLDS.MIN_FOLLOWERS;
  const watchHoursRequirementMet = Boolean(monetizationSummary?.watchHoursMet);
  const clipsViewsRequirementMet = Boolean(monetizationSummary?.clipsViewsMet);
  const path1Met = Boolean(monetizationSummary?.path1Met);
  const path2Met = Boolean(monetizationSummary?.path2Met);
  const isMetricPathMet = path1Met || path2Met;

  const isMonetizationUnderReview =
    !isChannelMonetized &&
    (currentUserProfile?.monetizationStatus === 'requested' || latestMonetizationReq?.status === 'pending');

  const isMonetizationRejected =
    !isChannelMonetized &&
    !isMonetizationUnderReview &&
    (currentUserProfile?.monetizationStatus === 'rejected' || latestMonetizationReq?.status === 'rejected');

  const monetizationRejectionText =
    latestMonetizationReq?.rejectionReason ||
    currentUserProfile?.monetizationRejectionReason ||
    '';

  const canSubmitMonetizationRequest = Boolean(
    monetizationSummary?.canApply && !isChannelMonetized && !isMonetizationUnderReview
  );

  // Submit Monetization Application for Admin Platform Review (never self-approves)
  const handleRequestMonetization = async () => {
    if (!currentUser || !currentUserProfile) return;
    setMonetizationMsg('');

    if (!confirmedOriginalContent) {
      const msg = isHindi
        ? 'कृपया पुष्टि करें कि आपका चैनल केवल मूल (Original) सामग्री प्रकाशित करता है।'
        : 'Please confirm that your channel publishes original content only.';
      setMonetizationMsg(msg);
      addToast(msg, 'error');
      return;
    }

    setIsRequestingMonetization(true);
    try {
      const req = await monetizationService.submitMonetizationRequest({
        user: currentUserProfile,
        creatorVideos,
        selectedPath: selectedApplicationPath,
        confirmedOriginalContent,
        creatorNotes: monetizationCreatorNotes,
      });
      setLatestMonetizationReq(req);
      updateUserProfileState({
        monetizationStatus: 'requested',
        monetizationRequestId: req.id,
        monetizationRequestedAt: req.submittedAt,
      });
      await refreshProfile();
      const okMsg = isHindi
        ? 'आपका मोनेटाइजेशन आवेदन प्लेटफ़ॉर्म समीक्षा (Admin Review) के लिए भेज दिया गया है।'
        : 'Your monetization application has been submitted for platform review.';
      setMonetizationMsg(okMsg);
      addToast(okMsg, 'success');
    } catch (err: any) {
      const msg = err?.message || (isHindi ? 'आवेदन भेजने में विफल।' : 'Failed to submit monetization application.');
      setMonetizationMsg(msg);
      addToast(msg, 'error');
    } finally {
      setIsRequestingMonetization(false);
    }
  };

  // Password update handler
  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordStatusMsg('');

    if (!currentPass || !newPass || !confirmPass) {
      setPasswordStatusMsg(isHindi ? 'कृपया सभी फ़ील्ड भरें।' : 'Please fill in all fields.');
      return;
    }
    if (newPass.length < 8) {
      setPasswordStatusMsg(isHindi ? 'पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।' : 'Password must be at least 8 characters.');
      return;
    }
    if (newPass !== confirmPass) {
      setPasswordStatusMsg(isHindi ? 'दोनों पासवर्ड मेल नहीं खा रहे हैं।' : 'Passwords do not match.');
      return;
    }

    if (currentUser) {
      try {
        await userService.updateProfile(currentUser.uid, {
          lastPasswordChangedAt: new Date().toISOString()
        });
        await refreshProfile();
      } catch (err) {
        console.warn(err);
      }
    }
    setPasswordStatusMsg(isHindi ? 'पासवर्ड सफलतापूर्वक बदल दिया गया।' : 'Password changed successfully.');
    setCurrentPass('');
    setNewPass('');
    setConfirmPass('');
  };

  // Submit Verification Handler
  const handleVerificationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setVFormError('');

    if (!currentUser) {
      setVFormError(isHindi ? 'कृपया पहले साइन इन करें।' : 'Please sign in first.');
      return;
    }

    if (!vFullName.trim()) {
      setVFormError(isHindi ? 'कृपया अपना पूरा कानूनी नाम दर्ज करें।' : 'Please enter your full legal name.');
      return;
    }

    if (!vChannelName.trim()) {
      setVFormError(isHindi ? 'कृपया चैनल या सार्वजनिक नाम दर्ज करें।' : 'Please enter your channel or public name.');
      return;
    }

    if (!vDocumentNumberOrLink.trim()) {
      setVFormError(isHindi ? 'कृपया पहचान पत्र संख्या या दस्तावेज़ लिंक दर्ज करें।' : 'Please enter document ID number or proof URL.');
      return;
    }

    if (!vReason.trim() || vReason.trim().length < 15) {
      setVFormError(isHindi ? 'कृपया सत्यापन का कारण कम से कम 15 अक्षरों में बताएं।' : 'Please explain why your channel should be verified (minimum 15 characters).');
      return;
    }

    try {
      setSubmittingVerification(true);
      await verificationService.submitVerificationRequest({
        userId: currentUser.uid,
        username: currentUserProfile?.username || currentUser.email?.split('@')[0] || 'user',
        displayName: currentUserProfile?.displayName || vChannelName.trim(),
        userPhotoURL: currentUserProfile?.photoURL || '',
        userEmail: currentUser.email || '',
        fullName: vFullName.trim(),
        channelName: vChannelName.trim(),
        category: vCategory,
        documentType: vDocumentType,
        documentNumberOrLink: vDocumentNumberOrLink.trim(),
        socialLinks: vSocialLinks.trim(),
        contactPhone: vContactPhone.trim(),
        reason: vReason.trim()
      });

      const updatedReq = await verificationService.getUserVerificationRequest(currentUser.uid);
      setUserVerificationRequest(updatedReq);
      setIsEditingVerification(false);
      await refreshProfile();
      addToast(
        isHindi 
          ? 'सत्यापन अनुरोध सफलतापूर्वक जमा हो गया! एडमिन समीक्षाधीन है।' 
          : 'Verification request submitted successfully! Under admin review.',
        'success'
      );
    } catch (err) {
      console.error(err);
      setVFormError(isHindi ? 'अनुरोध भेजने में विफल रहा। कृपया पुनः प्रयास करें।' : 'Failed to submit verification request. Please try again.');
      addToast('Failed to submit verification request.', 'error');
    } finally {
      setSubmittingVerification(false);
    }
  };

  // Avatar file upload with instant compression & permanent Firestore sync
  const handleAvatarFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      addToast(isHindi ? 'अवतार कंप्रेस व अपडेट हो रहा है...' : 'Compressing and updating avatar...', 'info');
      const compressed = await compressAvatar(file);
      setPhotoURL(compressed);
      if (currentUser) {
        updateUserProfileState({ photoURL: compressed });
        updateUserAvatarCache(currentUser.uid, compressed, displayName || username);
        await userService.updateProfile(currentUser.uid, { photoURL: compressed });
        videoService.syncCreatorProfileToVideos(currentUser.uid, { photoURL: compressed }).catch(console.warn);
        await refreshProfile();
        addToast(isHindi ? 'अवतार सफलतापूर्वक अपडेट हो गया!' : 'Avatar updated permanently!', 'success');
      }
    } catch (err) {
      console.error('Failed to upload avatar:', err);
      addToast(isHindi ? 'अवतार इमेज सेव करने में विफल।' : 'Failed to save avatar image.', 'error');
    }
  };

  // Banner file upload with instant compression & permanent Firestore sync
  const handleBannerFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      addToast(isHindi ? 'कवर बैनर कंप्रेस व अपडेट हो रहा है...' : 'Compressing and updating banner...', 'info');
      const compressed = await compressBanner(file);
      setBannerURL(compressed);
      if (currentUser) {
        updateUserProfileState({ bannerURL: compressed });
        await userService.updateProfile(currentUser.uid, { bannerURL: compressed });
        await refreshProfile();
        addToast(isHindi ? 'कवर बैनर सफलतापूर्वक अपडेट हो गया!' : 'Banner updated permanently!', 'success');
      }
    } catch (err) {
      console.error('Failed to upload banner:', err);
      addToast(isHindi ? 'बैनर इमेज सेव करने में विफल।' : 'Failed to save banner image.', 'error');
    }
  };

  const displayWallet = Number(currentUserProfile?.walletBalance ?? currentUserProfile?.mainBalance ?? 972.01);

  interface SettingsItem {
    id: any;
    label: string;
    icon: any;
    badge?: string;
    badgeType?: 'blue' | 'amber' | 'rose';
    isDanger?: boolean;
    mobileOnly?: boolean;
    isExternalRoute?: boolean;
    route?: string;
  }

  interface SettingsGroup {
    category: string;
    items: SettingsItem[];
  }

  const themeLabel =
    theme === 'dark'
      ? (isHindi ? 'डार्क' : 'Dark')
      : theme === 'light'
      ? (isHindi ? 'लाइट' : 'Light')
      : (isHindi ? 'सिस्टम' : 'System');

  const appItemLabel = installedAppInfo.isAndroidApk
    ? (isHindi ? 'ऐप अपडेट्स' : 'App updates')
    : isDesktopView
    ? (isHindi ? 'एंड्रॉयड ऐप डाउनलोड करें' : 'Download Android App')
    : (isHindi ? 'ऐप इंस्टॉल करें (APK)' : 'Install App (APK)');

  const appItemBadge = installedAppInfo.isAndroidApk
    ? `v${installedAppInfo.versionName || '2.0'}`
    : 'APK';

  const accountBaseItems: SettingsItem[] = [
    { id: 'general', label: isHindi ? 'सामान्य सेटिंग्स' : 'General', icon: Sun },
    { id: 'profile', label: isHindi ? 'प्रोफ़ाइल संपादित करें' : 'Edit profile', icon: User },
    ...(isDesktopView ? [] : [{ id: 'appearance', label: isHindi ? 'दिखावट' : 'Appearance', icon: Sun, badge: themeLabel, badgeType: 'blue' as const }]),
    { id: 'privacy', label: isHindi ? 'गोपनीयता' : 'Privacy', icon: Shield },
    { id: 'language', label: isHindi ? 'भाषा' : 'Language', icon: Globe, badge: isHindi ? 'हिंदी' : 'English', badgeType: 'blue' },
  ];

  const earningsItems: SettingsItem[] = [
    { id: 'monetization', label: isHindi ? 'मोनेटाइजेशन' : 'Monetization', icon: DollarSign, badge: isChannelMonetized ? (isHindi ? 'सक्रिय' : 'Active') : undefined, badgeType: 'amber' },
    { id: 'wallet', label: isHindi ? 'वॉलेट' : 'Wallet', icon: Wallet, badge: `₹${displayWallet.toFixed(2)}`, badgeType: 'blue' },
    { id: 'points', label: isHindi ? 'रिवॉर्ड पॉइंट्स' : 'Points', icon: Award, badge: `${points} ${isHindi ? 'पॉइंट्स' : 'pts'}`, badgeType: 'blue' },
    ...(!isUserAlreadyVerified ? [{
      id: 'verification',
      label: isHindi ? 'सत्यापन' : 'Verification',
      icon: ShieldCheck,
      badge: userVerificationRequest?.status === 'pending'
        ? (isHindi ? 'समीक्षाधीन' : 'In Review')
        : userVerificationRequest?.status === 'rejected'
        ? (isHindi ? 'अस्वीकृत' : 'Rejected')
        : (isHindi ? 'आवेदन' : 'Apply'),
      badgeType: userVerificationRequest?.status === 'pending' ? ('amber' as const) : userVerificationRequest?.status === 'rejected' ? ('rose' as const) : ('blue' as const)
    }] : []),
  ];

  // Tailored menu groups: remove items already exposed in Web AppShell or MobileMenu
  const menuGroups: SettingsGroup[] = [
    {
      category: isHindi ? 'खाता' : 'Account',
      items: accountBaseItems,
    },
    {
      category: isHindi ? 'सुरक्षा' : 'Security',
      items: [
        { id: 'password', label: isHindi ? 'पासवर्ड बदलें' : 'Password', icon: Key },
      ],
    },
    {
      category: isHindi ? 'कमाई' : 'Earnings',
      items: earningsItems,
    },
    {
      category: isHindi ? 'ऐप और डेटा' : 'App & Data',
      items: [
        { id: 'app_download', label: appItemLabel, icon: Smartphone, badge: appItemBadge, badgeType: 'blue' },
        { id: 'my_info', label: isHindi ? 'मेरी जानकारी' : 'My Information', icon: Info },
        { id: 'delete_account', label: isHindi ? 'खाता हटाएं' : 'Delete account', icon: Trash2, isDanger: true },
      ],
    },
  ];

  const activeItemLabel =
    menuGroups.flatMap((g) => g.items).find((i) => i.id === activeTab)?.label ||
    (isHindi ? 'सेटिंग्स' : 'Settings');

  const handleSelectTab = (item: any) => {
    if (typeof item === 'object' && item?.isExternalRoute && item?.route) {
      navigate(item.route);
      return;
    }
    const tabId = typeof item === 'object' ? item.id : item;
    setActiveTab(tabId);
    setMobileView('content');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleMobileBackToMenu = () => {
    setMobileView('menu');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  return (
    <div className={
      isDesktopView
        ? 'min-h-[calc(100vh-4.5rem)] bg-slate-50/70 dark:bg-[#0b0d10] text-slate-900 dark:text-slate-100 px-6 py-6 md:px-8 antialiased transition-colors pb-12'
        : 'min-h-screen bg-white dark:bg-[#0f0f0f] text-slate-900 dark:text-slate-100 antialiased transition-colors pb-10'
    }>
      
      {/* Hidden File Inputs */}
      <input ref={avatarInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarFileSelect} />
      <input ref={bannerInputRef} type="file" accept="image/*" className="hidden" onChange={handleBannerFileSelect} />

      <div className={
        isDesktopView
          ? 'max-w-6xl mx-auto flex items-start gap-6'
          : 'w-full max-w-2xl mx-auto'
      }>
        
        {/* ======================================================== */}
        {/* WEB SETTINGS SIDEBAR (Desktop >= 1024px)                 */}
        {/* ======================================================== */}
        {isDesktopView && (
          <aside className="w-64 xl:w-72 shrink-0 bg-white dark:bg-[#14161a] border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sticky top-20">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => navigate('home')}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                title={isHindi ? 'वापस' : 'Back'}
                aria-label={isHindi ? 'वापस' : 'Back'}
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                {isHindi ? 'सेटिंग्स' : 'Settings'}
              </h1>
            </div>

            {currentUser && (
              <button
                type="button"
                onClick={() => handleSelectTab('profile')}
                className="w-full mt-2.5 mb-1 px-2.5 py-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/60 flex items-center gap-2.5 text-left transition-colors cursor-pointer"
              >
                <UserAvatar
                  uid={currentUser.uid}
                  fallbackPhotoURL={photoURL}
                  fallbackDisplayName={displayName || username || 'User'}
                  size="sm"
                  className="w-8 h-8 min-w-[32px] min-h-[32px] shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {displayName || username || (isHindi ? 'चैनल' : 'Account')}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    @{username || 'user'}
                  </p>
                </div>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>
            )}

            <nav className="mt-2 space-y-4" aria-label={isHindi ? 'सेटिंग्स मेनू' : 'Settings navigation'}>
              {menuGroups.map((group, gIdx) => (
                <div key={gIdx} className="space-y-0.5">
                  <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 px-2.5 pb-1">
                    {group.category}
                  </span>

                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeTab === item.id;

                      return (
                        <button
                          type="button"
                          key={item.id}
                          onClick={() => handleSelectTab(item)}
                          className={`w-full min-h-[38px] flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-blue-50/90 dark:bg-blue-950/40 text-[#065fd4] dark:text-blue-400 font-semibold'
                              : item.isDanger
                              ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 font-medium'
                              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 font-medium'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Icon className={`w-4 h-4 shrink-0 ${
                              isActive
                                ? 'text-[#065fd4] dark:text-blue-400'
                                : item.isDanger
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-400 dark:text-slate-500'
                            }`} />
                            <span className="truncate">{item.label}</span>
                          </div>

                          {item.badge && (
                            <span className={`text-[11px] font-medium tabular-nums shrink-0 ml-2 ${
                              item.badgeType === 'amber'
                                ? 'text-amber-600 dark:text-amber-400'
                                : item.badgeType === 'rose'
                                ? 'text-rose-600 dark:text-rose-400'
                                : isActive
                                ? 'text-[#065fd4] dark:text-blue-400'
                                : 'text-slate-400 dark:text-slate-500'
                            }`}>
                              {item.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
          </aside>
        )}

        {/* ======================================================== */}
        {/* MOBILE SETTINGS LIST (Native app style, < 1024px)        */}
        {/* ======================================================== */}
        {!isDesktopView && mobileView === 'menu' && (
          <div className="w-full">
            <header className="sticky top-0 md:top-14 z-20 h-14 px-2 bg-white/95 dark:bg-[#0f0f0f]/95 backdrop-blur-md border-b border-slate-200/80 dark:border-white/[0.08] flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => navigate('profile-menu')}
                className="w-10 h-10 rounded-full hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-800 dark:text-slate-100 flex items-center justify-center transition-colors cursor-pointer shrink-0 active:scale-95"
                title={isHindi ? 'वापस' : 'Back'}
                aria-label={isHindi ? 'वापस' : 'Back'}
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h1 className="text-[18px] font-bold tracking-tight text-slate-900 dark:text-white truncate">
                {isHindi ? 'सेटिंग्स' : 'Settings'}
              </h1>
            </header>

            {currentUser && (
              <button
                type="button"
                onClick={() => handleSelectTab('profile')}
                className="w-full px-4 py-3.5 border-b border-slate-200/70 dark:border-white/[0.08] flex items-center gap-3 text-left active:bg-slate-50 dark:active:bg-white/[0.04] transition-colors cursor-pointer"
              >
                <UserAvatar
                  uid={currentUser.uid}
                  fallbackPhotoURL={photoURL}
                  fallbackDisplayName={displayName || username || 'User'}
                  size="md"
                  className="w-11 h-11 min-w-[44px] min-h-[44px] shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold text-slate-900 dark:text-white truncate leading-snug">
                    {displayName || username || (isHindi ? 'चैनल' : 'Account')}
                  </p>
                  <p className="text-[12.5px] text-slate-500 dark:text-slate-400 truncate">
                    @{username || 'user'}
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            )}

            <nav aria-label={isHindi ? 'मोबाइल सेटिंग्स मेनू' : 'Mobile settings menu'}>
              {menuGroups.map((group, gIdx) => (
                <section
                  key={gIdx}
                  className="pt-4 pb-1 border-b border-slate-200/70 dark:border-white/[0.08] last:border-b-0"
                >
                  <h2 className="px-4 pb-1.5 text-[12px] font-semibold text-slate-500 dark:text-slate-400">
                    {group.category}
                  </h2>

                  <div>
                    {group.items.map((item, idx) => {
                      const Icon = item.icon;
                      const isLast = idx === group.items.length - 1;
                      return (
                        <button
                          type="button"
                          key={item.id}
                          onClick={() => handleSelectTab(item)}
                          className="relative w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-slate-50 dark:active:bg-white/[0.05] transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <Icon className={`w-[20px] h-[20px] stroke-[1.75] shrink-0 ${
                              item.isDanger
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-600 dark:text-slate-300'
                            }`} />
                            <span className={`text-[15px] truncate ${
                              item.isDanger
                                ? 'text-rose-600 dark:text-rose-400 font-medium'
                                : 'text-slate-900 dark:text-slate-100 font-normal'
                            }`}>
                              {item.label}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {item.badge && (
                              <span className={`text-[13px] tabular-nums ${
                                item.badgeType === 'amber'
                                  ? 'text-amber-600 dark:text-amber-400 font-medium'
                                  : item.badgeType === 'rose'
                                  ? 'text-rose-600 dark:text-rose-400 font-medium'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}>
                                {item.badge}
                              </span>
                            )}
                            <ChevronRight className="w-4 h-4 text-slate-400/80 shrink-0" />
                          </div>

                          {!isLast && (
                            <span
                              aria-hidden="true"
                              className="absolute bottom-0 left-[52px] right-4 h-px bg-slate-200/60 dark:bg-white/[0.06]"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
            </nav>
          </div>
        )}

        {/* ======================================================== */}
        {/* ACTIVE TAB CONTENT (Shared Panels, Platform Frame)       */}
        {/* ======================================================== */}
        {(isDesktopView || mobileView === 'content') && (
          <main className={
            isDesktopView
              ? 'flex-1 w-full bg-white dark:bg-[#14161a] border border-slate-200 dark:border-slate-800 rounded-xl p-7 min-h-[540px]'
              : 'w-full min-h-screen bg-white dark:bg-[#0f0f0f] px-4 pt-0 pb-10'
          }>
            
            {/* MOBILE ONLY: Native sticky detail header */}
            {!isDesktopView && (
              <div className="sticky top-0 md:top-14 z-20 -mx-4 px-2 mb-5 h-14 bg-white/95 dark:bg-[#0f0f0f]/95 backdrop-blur-md border-b border-slate-200/80 dark:border-white/[0.08] flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleMobileBackToMenu}
                  className="w-10 h-10 rounded-full hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-800 dark:text-slate-100 flex items-center justify-center cursor-pointer shrink-0 active:scale-95 transition-colors"
                  aria-label={isHindi ? 'सेटिंग्स पर वापस जाएं' : 'Back to Settings'}
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <span className="text-[17px] font-bold tracking-tight text-slate-900 dark:text-white truncate">
                  {activeItemLabel}
                </span>
              </div>
            )}

          {/* ====================================================== */}
          {/* TAB: APPEARANCE                                        */}
          {/* ====================================================== */}
          {activeTab === 'appearance' && (
            <div className="space-y-6">
              <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                  {isHindi ? 'दिखावट (थीम)' : 'Appearance'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {isHindi ? 'इस डिवाइस पर SocialIndia के लिए थीम चुनें।' : 'Choose how SocialIndia looks on this device.'}
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                {([
                  ['light', isHindi ? 'लाइट थीम' : 'Light', isHindi ? 'साफ़ उजला इंटरफ़ेस' : 'Clean bright workspace'],
                  ['dark', isHindi ? 'डार्क थीम' : 'Dark', isHindi ? 'कम रोशनी के लिए आरामदायक' : 'Low-light dark surface'],
                  ['system', isHindi ? 'डिवाइस की सेटिंग' : 'System', isHindi ? 'डिवाइस थीम के अनुसार' : 'Matches your device'],
                ] as const).map(([value, label, desc]) => {
                  const selected = theme === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setTheme(value)}
                      aria-pressed={selected}
                      className={`rounded-xl border p-4 text-left transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                        selected
                          ? 'border-[#065fd4] bg-blue-50/70 dark:bg-blue-950/30 text-slate-900 dark:text-white'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <div>
                        <p className="text-sm font-semibold">{label}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{desc}</p>
                      </div>
                      <span className={`w-4 h-4 mt-0.5 rounded-full border flex items-center justify-center shrink-0 ${
                        selected
                          ? 'border-[#065fd4] bg-[#065fd4] text-white'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}>
                        {selected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ====================================================== */}
          {/* TAB: GENERAL SETTINGS                                  */}
          {/* ====================================================== */}
          {activeTab === 'general' && (
            <div className="space-y-6">
              
              {/* Header with Title, Subtitle, and Save Button */}
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                    {isHindi ? 'सामान्य सेटिंग्स' : 'General'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isHindi ? 'अपने खाते की बुनियादी जानकारी प्रबंधित करें।' : 'Manage your basic account details and preferences.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleSaveGeneral}
                  disabled={savingStatus === 'saving'}
                  className="px-4 py-2 bg-[#065fd4] hover:bg-[#0552b5] disabled:opacity-50 text-white font-semibold text-xs rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                >
                  {savingStatus === 'saving' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  <span>{isHindi ? 'सहेजें' : 'Save changes'}</span>
                </button>
              </div>

              {saveMsg && (
                <div className={`px-3.5 py-2.5 border text-xs font-medium rounded-lg flex items-center gap-2 ${
                  savingStatus === 'error'
                    ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                    : 'bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800 text-[#065fd4] dark:text-blue-300'
                }`}>
                  {savingStatus === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
                  <span>{saveMsg}</span>
                </div>
              )}

              {/* Form Fields: 2-Column Grid */}
              <div className="space-y-5">
                
                {/* Row 1: Email Address + Quick link to Channel Profile */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {isHindi ? 'ई-मेल पता' : 'Email address'}
                    </label>
                    <div className="relative flex items-center">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
                      <input
                        type="email"
                        value={email || currentUser?.email || ''}
                        readOnly
                        disabled
                        aria-readonly="true"
                        placeholder={isHindi ? 'कोई ईमेल जुड़ा नहीं है' : 'No email linked'}
                        className="w-full h-10 pl-9 pr-9 bg-slate-50 dark:bg-[#0b0d10] border border-slate-200 dark:border-slate-700/80 rounded-lg text-sm text-slate-500 dark:text-slate-400 cursor-not-allowed select-none"
                      />
                      <Lock className="w-3.5 h-3.5 text-slate-400 absolute right-3 pointer-events-none" />
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      {isHindi
                        ? 'सेटिंग्स से ई-मेल पता बदला नहीं जा सकता।'
                        : 'Email address cannot be changed from Settings.'}
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {isHindi ? 'चैनल पहचान' : 'Channel identity'}
                    </label>
                    <button
                      type="button"
                      onClick={() => setActiveTab('profile')}
                      className="w-full h-10 px-3 bg-white dark:bg-[#0f1115] hover:bg-slate-50 dark:hover:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <UserAvatar
                          uid={currentUser?.uid}
                          fallbackPhotoURL={photoURL}
                          fallbackDisplayName={displayName || username || 'User'}
                          size="xs"
                        />
                        <span className="text-xs font-medium text-slate-900 dark:text-white truncate">
                          {displayName || username || (isHindi ? 'चैनल प्रोफ़ाइल' : 'Channel Profile')}
                        </span>
                        <span className="text-xs text-slate-400 truncate">
                          @{username || 'user'}
                        </span>
                      </div>
                      <span className="text-xs font-semibold text-[#065fd4] dark:text-blue-400 shrink-0 flex items-center gap-0.5">
                        <span>{isHindi ? 'संपादित करें' : 'Edit'}</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </span>
                    </button>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      {isHindi
                        ? 'अवतार, बैनर, नाम और @हैंडल प्रोफ़ाइल टैब में बदलें।'
                        : 'Edit avatar, banner, display name & @handle in Profile.'}
                    </p>
                  </div>
                </div>

                {/* Row 2: Gender & Country */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {isHindi ? 'लिंग' : 'Gender'}
                    </label>
                    <div className="relative flex items-center">
                      <User className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
                      <select
                        value={gender}
                        onChange={(e) => setGender(e.target.value)}
                        className="w-full h-10 pl-9 pr-9 bg-white dark:bg-[#0f1115] border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#065fd4] appearance-none cursor-pointer"
                      >
                        <option value="Male">{isHindi ? 'पुरुष' : 'Male'}</option>
                        <option value="Female">{isHindi ? 'महिला' : 'Female'}</option>
                        <option value="Other">{isHindi ? 'अन्य' : 'Other'}</option>
                        <option value="Prefer not to say">{isHindi ? 'नहीं बताना चाहते' : 'Prefer not to say'}</option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 pointer-events-none" />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {isHindi ? 'देश' : 'Country'}
                    </label>
                    <div className="relative flex items-center">
                      <Globe className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
                      <select
                        value={country}
                        onChange={(e) => setCountry(e.target.value)}
                        className="w-full h-10 pl-9 pr-9 bg-white dark:bg-[#0f1115] border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#065fd4] appearance-none cursor-pointer"
                      >
                        <option value="Not selected">{isHindi ? 'चयनित नहीं' : 'Not selected'}</option>
                        <option value="India">India 🇮🇳</option>
                        <option value="United States">United States 🇺🇸</option>
                        <option value="United Kingdom">United Kingdom 🇬🇧</option>
                        <option value="Canada">Canada 🇨🇦</option>
                        <option value="Australia">Australia 🇦🇺</option>
                        <option value="United Arab Emirates">United Arab Emirates 🇦🇪</option>
                        <option value="Singapore">Singapore 🇸🇬</option>
                        <option value="Germany">Germany 🇩🇪</option>
                        <option value="France">France 🇫🇷</option>
                        <option value="Japan">Japan 🇯🇵</option>
                        <option value="Brazil">Brazil 🇧🇷</option>
                        <option value="Nepal">Nepal 🇳🇵</option>
                        <option value="Bangladesh">Bangladesh 🇧🇩</option>
                        <option value="Saudi Arabia">Saudi Arabia 🇸🇦</option>
                        <option value="South Africa">South Africa 🇿🇦</option>
                        <option value="Indonesia">Indonesia 🇮🇩</option>
                        <option value="Malaysia">Malaysia 🇲🇾</option>
                        <option value="Pakistan">Pakistan 🇵🇰</option>
                        <option value="Sri Lanka">Sri Lanka 🇱🇰</option>
                        <option value="Russia">Russia 🇷🇺</option>
                        <option value="New Zealand">New Zealand 🇳🇿</option>
                        <option value="Netherlands">Netherlands 🇳🇱</option>
                        <option value="Italy">Italy 🇮🇹</option>
                        <option value="Spain">Spain 🇪🇸</option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 pointer-events-none" />
                    </div>
                  </div>
                </div>

                {/* Row 3: Age */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {isHindi ? 'आयु वर्ग' : 'Age group'}
                    </label>
                    <div className="relative flex items-center">
                      <Clock className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
                      <select
                        value={age}
                        onChange={(e) => setAge(e.target.value)}
                        className="w-full h-10 pl-9 pr-9 bg-white dark:bg-[#0f1115] border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#065fd4] appearance-none cursor-pointer tabular-nums"
                      >
                        <option value="Not selected">{isHindi ? 'चयनित नहीं' : 'Not selected'}</option>
                        <option value="13-17">13 - 17</option>
                        <option value="18-24">18 - 24</option>
                        <option value="25-34">25 - 34</option>
                        <option value="35-44">35 - 44</option>
                        <option value="45+">45+</option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 pointer-events-none" />
                    </div>
                  </div>
                </div>

                {/* Newsletter Toggle */}
                <div className="border-t border-slate-200 dark:border-slate-800 pt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {isHindi ? 'न्यूज़लेटर और अपडेट्स' : 'Newsletter & updates'}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {isHindi
                        ? 'Team SocialIndia की ओर से नोटिफिकेशन में टिप्स और अपडेट प्राप्त करें।'
                        : 'Receive helpful creator tips and product updates in your notifications.'}
                    </p>
                  </div>

                  <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0f1115] p-0.5 shrink-0 self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => handleToggleNewsletter('active')}
                      className={`px-3.5 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                        newsletter === 'active'
                          ? 'bg-white dark:bg-slate-800 text-[#065fd4] dark:text-blue-400 shadow-2xs border border-slate-200/70 dark:border-slate-700'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {isHindi ? 'सक्रिय' : 'Active'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleNewsletter('inactive')}
                      className={`px-3.5 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                        newsletter === 'inactive'
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs border border-slate-200/70 dark:border-slate-700'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {isHindi ? 'निष्क्रिय' : 'Inactive'}
                    </button>
                  </div>
                </div>

                {/* Playback Preferences: Autoplay & Captions */}
                <div className="border-t border-slate-200 dark:border-slate-800 pt-5 space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {isHindi ? 'वीडियो प्लेबैक' : 'Video playback'}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {isHindi
                        ? 'इस डिवाइस पर वीडियो ऑटो-प्ले और कैप्शन की प्राथमिकताएं सेट करें।'
                        : 'Configure default autoplay and caption behavior on this device.'}
                    </p>
                  </div>

                  <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1115]">
                    <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <PlayCircle className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-white">
                            {isHindi ? 'ऑटो-प्ले' : 'Autoplay'}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {isHindi ? 'वीडियो खत्म होने पर अगला वीडियो अपने आप चलाएं' : 'Automatically play the next recommended video'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={autoplayEnabled}
                        onClick={() => {
                          const next = !autoplayEnabled;
                          setAutoplayEnabled(next);
                          try {
                            localStorage.setItem('socialindia_autoplay', String(next));
                            window.dispatchEvent(new CustomEvent('socialindia:autoplay-change', { detail: { enabled: next } }));
                          } catch {}
                        }}
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200 ${
                          autoplayEnabled ? 'bg-[#065fd4]' : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      >
                        <span
                          className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                            autoplayEnabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <Subtitles className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-white">
                            {isHindi ? 'कैप्शन / सबटाइटल' : 'Captions'}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {isHindi ? 'उपलब्ध होने पर वीडियो में सबटाइटल दिखाएं' : 'Show subtitles by default when available'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={captionsEnabled}
                        onClick={() => {
                          const next = !captionsEnabled;
                          setCaptionsEnabled(next);
                          try {
                            localStorage.setItem('socialindia_captions', String(next));
                            window.dispatchEvent(new CustomEvent('socialindia:captions-change', { detail: { enabled: next } }));
                          } catch {}
                        }}
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200 ${
                          captionsEnabled ? 'bg-[#065fd4]' : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      >
                        <span
                          className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                            captionsEnabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                </div>

              </div>

            </div>
          )}

          {/* ====================================================== */}
          {/* TAB: CHANNEL PROFILE                                   */}
          {/* Banner, Picture, Name, Handle (@username), Bio, Links  */}
          {/* ====================================================== */}
          {(activeTab === 'profile' || activeTab === 'avatar_cover') && (
            <form onSubmit={handleSaveProfile} className="space-y-6">
              {/* Header */}
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                    {isHindi ? 'प्रोफ़ाइल संपादित करें' : 'Edit profile'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isHindi ? 'अपने चैनल की तस्वीर, बैनर, नाम और @हैंडल अपडेट करें।' : 'Customize how your channel appears across videos, clips, and comments.'}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {username && (
                    <button
                      type="button"
                      onClick={() => navigate('creator', username)}
                      className="px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <span>{isHindi ? 'चैनल देखें' : 'View channel'}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={savingStatus === 'saving' || handleStatus === 'taken' || handleStatus === 'invalid' || handleStatus === 'checking'}
                    className="hidden sm:inline-flex px-4 py-2 bg-[#065fd4] hover:bg-[#0552b5] disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-xs rounded-lg transition-colors cursor-pointer items-center gap-1.5 whitespace-nowrap"
                  >
                    {savingStatus === 'saving' ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{isHindi ? 'सहेजा जा रहा है...' : 'Saving...'}</span>
                      </>
                    ) : (
                      <span>{isHindi ? 'बदलाव सहेजें' : 'Save changes'}</span>
                    )}
                  </button>
                </div>
              </div>

              {saveMsg && (
                <div
                  className={`px-3.5 py-2.5 text-xs font-medium rounded-lg border flex items-center gap-2 ${
                    savingStatus === 'error'
                      ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                      : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {savingStatus === 'error' ? (
                    <AlertCircle className="w-4 h-4 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  )}
                  <span>{saveMsg}</span>
                </div>
              )}

              {/* Cover Banner & Avatar Editor */}
              <div className="rounded-xl bg-slate-50/60 dark:bg-[#0f1115] border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="relative h-28 sm:h-32 w-full bg-slate-200/70 dark:bg-slate-800/80 overflow-hidden">
                  {bannerURL ? (
                    <img
                      src={bannerURL}
                      alt={isHindi ? 'कवर फ़ोटो' : 'Channel cover banner'}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-slate-100 dark:bg-slate-800/70 flex items-center justify-center text-xs text-slate-400">
                      {isHindi ? 'कोई कवर बैनर नहीं जोड़ा गया' : 'No channel banner'}
                    </div>
                  )}
                  <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => bannerInputRef.current?.click()}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-900/75 hover:bg-slate-900 text-white text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>{bannerURL ? (isHindi ? 'कवर बदलें' : 'Edit cover') : (isHindi ? 'कवर जोड़ें' : 'Add cover')}</span>
                    </button>
                    {bannerURL && (
                      <button
                        type="button"
                        onClick={async () => {
                          setBannerURL('');
                          if (currentUser) {
                            updateUserProfileState({ bannerURL: '' });
                            await userService.updateProfile(currentUser.uid, { bannerURL: '' });
                            await refreshProfile();
                          }
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-900/75 hover:bg-rose-600 text-white text-xs font-medium transition-colors cursor-pointer"
                        title={isHindi ? 'कवर हटाएं' : 'Remove cover'}
                      >
                        {isHindi ? 'हटाएं' : 'Remove'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Avatar Row */}
                <div className="px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <button
                      type="button"
                      onClick={() => avatarInputRef.current?.click()}
                      className="relative group rounded-full ring-2 ring-white dark:ring-[#14161a] cursor-pointer focus-visible:outline-none focus-visible:ring-[#065fd4] shrink-0"
                      aria-label={isHindi ? 'प्रोफ़ाइल फ़ोटो बदलें' : 'Change profile photo'}
                    >
                      <UserAvatar
                        uid={currentUser?.uid}
                        fallbackPhotoURL={photoURL}
                        fallbackDisplayName={displayName || username || 'User'}
                        size="lg"
                        className="w-16 h-16 min-w-[64px] min-h-[64px] text-xl"
                      />
                    </button>
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {displayName || username || (isHindi ? 'प्रोफ़ाइल फ़ोटो' : 'Profile picture')}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {isHindi ? 'JPG या PNG, कम से कम 200x200 px अनुशंसित' : 'JPG or PNG, square aspect ratio recommended'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => avatarInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#14161a] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-[#065fd4] dark:text-blue-400 cursor-pointer transition-colors"
                    >
                      {isHindi ? 'फ़ोटो बदलें' : 'Change photo'}
                    </button>
                    {photoURL && (
                      <button
                        type="button"
                        onClick={async () => {
                          setPhotoURL('');
                          if (currentUser) {
                            updateUserProfileState({ photoURL: '' });
                            updateUserAvatarCache(currentUser.uid, '', displayName || username);
                            await userService.updateProfile(currentUser.uid, { photoURL: '' });
                            videoService.syncCreatorProfileToVideos(currentUser.uid, { photoURL: '' }).catch(console.warn);
                            await refreshProfile();
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-rose-300 dark:hover:border-rose-800 text-xs font-medium text-slate-600 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 cursor-pointer transition-colors"
                      >
                        {isHindi ? 'हटाएं' : 'Remove'}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Stacked Fields */}
              <div className="space-y-4 max-w-2xl">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="edit-profile-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {isHindi ? 'चैनल का नाम' : 'Display name'}
                    </label>
                    <input
                      id="edit-profile-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder={isHindi ? 'आपका नाम' : 'Your name'}
                      className="w-full h-10 px-3 bg-white dark:bg-[#0f1115] border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#065fd4] transition-colors"
                    />
                  </div>

                  <div>
                    <label htmlFor="edit-profile-username" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {isHindi ? 'हैंडल (Username)' : 'Handle'}
                    </label>
                    <div className="relative flex items-center">
                      <span className="absolute left-3 text-sm font-medium text-slate-400 select-none">@</span>
                      <input
                        id="edit-profile-username"
                        type="text"
                        value={username}
                        maxLength={20}
                        onChange={(e) => setUsername(e.target.value.replace(/^@+/, '').toLowerCase())}
                        placeholder="username"
                        className={`w-full h-10 pl-7 pr-9 bg-white dark:bg-[#0f1115] border rounded-lg text-sm text-slate-900 dark:text-white focus:outline-none transition-colors ${
                          handleStatus === 'taken' || handleStatus === 'invalid'
                            ? 'border-rose-500 focus:border-rose-500'
                            : handleStatus === 'available'
                            ? 'border-emerald-500 focus:border-emerald-500'
                            : 'border-slate-200 dark:border-slate-700 focus:border-[#065fd4]'
                        }`}
                      />
                      <div className="absolute right-3 flex items-center pointer-events-none">
                        {handleStatus === 'checking' && <Loader2 className="w-4 h-4 text-slate-400 animate-spin" />}
                        {handleStatus === 'available' && <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
                        {(handleStatus === 'taken' || handleStatus === 'invalid') && (
                          <AlertCircle className="w-4 h-4 text-rose-500" />
                        )}
                      </div>
                    </div>
                    {(handleStatus === 'checking' || handleStatus === 'available' || handleStatus === 'taken' || handleStatus === 'invalid') && (
                      <p
                        className={`mt-1 text-xs font-medium ${
                          handleStatus === 'available'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : handleStatus === 'checking'
                            ? 'text-slate-500 dark:text-slate-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {handleStatus === 'checking'
                          ? (isHindi ? 'जांचा जा रहा है...' : 'Checking availability...')
                          : handleStatus === 'available'
                          ? (isHindi ? `@${username.replace(/^@+/, '').trim().toLowerCase()} उपलब्ध है` : `@${username.replace(/^@+/, '').trim().toLowerCase()} is available`)
                          : handleStatus === 'taken'
                          ? (isHindi ? 'यह यूज़रनेम पहले से उपयोग में है।' : 'This handle is already taken.')
                          : (isHindi ? 'केवल 3–20 छोटे अक्षर (a-z), नंबर या _ उपयोग करें।' : 'Use 3–20 lowercase letters, numbers, or underscores.')}
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="edit-profile-bio" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {isHindi ? 'बायो (Bio)' : 'Bio'}
                    </label>
                    <span className={`text-[11px] font-medium tabular-nums ${bio.length > 150 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400'}`}>
                      {bio.length} / 150
                    </span>
                  </div>
                  <textarea
                    id="edit-profile-bio"
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder={isHindi ? 'अपने बारे में कुछ लिखें...' : 'Tell viewers about your channel...'}
                    className="w-full px-3 py-2.5 bg-white dark:bg-[#0f1115] border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#065fd4] transition-colors resize-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="edit-profile-link" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {isHindi ? 'वेबसाइट / लिंक' : 'Website or link'}
                    </label>
                    <div className="relative flex items-center">
                      <Globe className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
                      <input
                        id="edit-profile-link"
                        type="text"
                        value={website}
                        onChange={(e) => setWebsite(e.target.value)}
                        placeholder={isHindi ? 'https://yourwebsite.com' : 'https://yourwebsite.com'}
                        className="w-full h-10 pl-9 pr-3 bg-white dark:bg-[#0f1115] border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#065fd4] transition-colors"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="edit-profile-gender" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {isHindi ? 'लिंग (Gender)' : 'Gender'}
                    </label>
                    <div className="relative flex items-center">
                      <select
                        id="edit-profile-gender"
                        value={gender}
                        onChange={(e) => setGender(e.target.value)}
                        className="w-full h-10 px-3 pr-9 bg-white dark:bg-[#0f1115] border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#065fd4] transition-colors appearance-none cursor-pointer"
                      >
                        <option value="Male">{isHindi ? 'पुरुष (Male)' : 'Male'}</option>
                        <option value="Female">{isHindi ? 'महिला (Female)' : 'Female'}</option>
                        <option value="Custom">{isHindi ? 'अन्य (Custom)' : 'Custom'}</option>
                        <option value="Prefer not to say">{isHindi ? 'नहीं बताना चाहते' : 'Prefer not to say'}</option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 pointer-events-none" />
                    </div>
                  </div>
                </div>
              </div>

              {/* Mobile Primary Save Button */}
              <div className="sm:hidden pt-2">
                <button
                  type="submit"
                  disabled={savingStatus === 'saving' || handleStatus === 'taken' || handleStatus === 'invalid' || handleStatus === 'checking'}
                  className="w-full min-h-[44px] px-4 bg-[#065fd4] hover:bg-[#0552b5] disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-2"
                >
                  {savingStatus === 'saving' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{isHindi ? 'सहेजा जा रहा है...' : 'Saving...'}</span>
                    </>
                  ) : (
                    <span>{isHindi ? 'बदलाव सहेजें' : 'Save changes'}</span>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* ====================================================== */}
          {/* TAB: PRIVACY                                           */}
          {/* ====================================================== */}
          {activeTab === 'privacy' && (
            <div className="space-y-6">
              <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                  {isHindi ? 'गोपनीयता सेटिंग्स' : 'Privacy'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isHindi ? 'नियंत्रित करें कि आपकी गतिविधि और वीडियो पर दर्शक कैसे जुड़ सकते हैं।' : 'Control how viewers interact with your uploads and activity.'}
                </p>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl px-4">
                <label className="flex items-center justify-between gap-4 py-4 cursor-pointer">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {isHindi ? 'वीडियो पर कमेंट की अनुमति दें' : 'Allow comments on videos'}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                      {isHindi
                        ? 'दर्शक आपके अपलोड पर कमेंट कर सकते हैं (बंद करने पर आपके नए अपलोड का कमेंट सेक्शन बंद रहेगा)'
                        : 'Allow viewers to comment on your uploads by default. Turning this off disables comments on future uploads.'}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={allowComments}
                    onChange={(e) => void handleToggleAllowComments(e.target.checked)}
                    className="w-4 h-4 accent-[#065fd4] shrink-0 cursor-pointer rounded"
                  />
                </label>
              </div>
            </div>
          )}

          {/* ====================================================== */}
          {/* TAB: PASSWORD                                          */}
          {/* ====================================================== */}
          {activeTab === 'password' && (
            <div className="space-y-6">
              <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                  {isHindi ? 'पासवर्ड बदलें' : 'Password'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isHindi ? 'मज़बूत पासवर्ड के साथ अपने खाते को सुरक्षित रखें।' : 'Keep your account secure with a strong password of at least 8 characters.'}
                </p>
              </div>

              {passwordStatusMsg && (
                <div className="px-3.5 py-2.5 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-[#065fd4] dark:text-blue-300 text-xs font-medium rounded-lg">
                  {passwordStatusMsg}
                </div>
              )}

              <form onSubmit={handlePasswordUpdate} className="space-y-4 max-w-md">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {isHindi ? 'वर्तमान पासवर्ड' : 'Current password'}
                  </label>
                  <input
                    type="password"
                    value={currentPass}
                    onChange={(e) => setCurrentPass(e.target.value)}
                    placeholder="••••••••"
                    className="w-full h-10 px-3 bg-white dark:bg-[#0f1115] border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#065fd4]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {isHindi ? 'नया पासवर्ड' : 'New password'}
                  </label>
                  <input
                    type="password"
                    value={newPass}
                    onChange={(e) => setNewPass(e.target.value)}
                    placeholder="••••••••"
                    className="w-full h-10 px-3 bg-white dark:bg-[#0f1115] border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#065fd4]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {isHindi ? 'पासवर्ड की पुष्टि करें' : 'Confirm new password'}
                  </label>
                  <input
                    type="password"
                    value={confirmPass}
                    onChange={(e) => setConfirmPass(e.target.value)}
                    placeholder="••••••••"
                    className="w-full h-10 px-3 bg-white dark:bg-[#0f1115] border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#065fd4]"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#065fd4] hover:bg-[#0552b5] text-white text-xs font-semibold rounded-lg cursor-pointer transition-colors"
                >
                  {isHindi ? 'पासवर्ड अपडेट करें' : 'Update password'}
                </button>
              </form>
            </div>
          )}

          {/* ====================================================== */}
          {/* TAB: WALLET & PAYOUTS                                  */}
          {/* ====================================================== */}
          {(activeTab === 'wallet' || activeTab === 'balance') && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800 gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                    {isHindi ? 'वॉलेट और भुगतान' : 'Wallet & payouts'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isHindi 
                      ? 'अपने वॉलेट बैलेंस का प्रबंधन करें, पॉइंट्स कन्वर्ट करें व UPI विथड्रॉल करें।' 
                      : 'Manage your balance, convert reward points, and request UPI withdrawals.'}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      {isHindi ? 'उपलब्ध बैलेंस' : 'Available balance'}
                    </span>
                    <span className="text-base font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      ₹{displayWallet.toFixed(2)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setWithdrawAmount(Math.max(500, displayWallet));
                      setWithdrawModalOpen(true);
                    }}
                    className="px-3.5 py-2 bg-[#065fd4] hover:bg-[#0552b5] text-white text-xs font-semibold rounded-lg cursor-pointer transition-colors flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'पैसे निकालें' : 'Withdraw'}</span>
                  </button>
                </div>
              </div>

              {/* Convert Points to Wallet */}
              <div className="p-5 bg-slate-50/70 dark:bg-[#0f1115] border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
                <div className="flex items-center justify-between gap-4 flex-wrap">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-900/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                      <Award className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {isHindi ? 'पॉइंट्स को वॉलेट बैलेंस में बदलें' : 'Convert points to wallet balance'}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {isHindi 
                          ? `आपके पास वर्तमान में ${points} रिवॉर्ड पॉइंट्स हैं।` 
                          : `You currently have ${points} reward points ready to convert.`}
                      </p>
                    </div>
                  </div>

                  <span className="text-xs font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                    {points} {isHindi ? 'पॉइंट्स' : 'pts'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2 flex items-center gap-2">
                    <div className="relative flex-1">
                      <input
                        type="number"
                        min="10"
                        step="10"
                        max={points}
                        value={convertPointsInput}
                        onChange={(e) => setConvertPointsInput(Math.max(0, Number(e.target.value)))}
                        placeholder="100"
                        className="w-full h-10 pl-3 pr-10 bg-white dark:bg-[#14161a] border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-medium text-slate-900 dark:text-white tabular-nums focus:outline-none focus:border-[#065fd4]"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                        pts
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={handleConvertPoints}
                      disabled={isConverting || points < 10 || convertPointsInput <= 0}
                      className="h-10 px-4 bg-[#065fd4] hover:bg-[#0552b5] disabled:opacity-50 text-white font-semibold text-xs rounded-lg cursor-pointer transition-colors shrink-0 whitespace-nowrap"
                    >
                      {isConverting ? <Loader2 className="w-4 h-4 animate-spin" /> : (isHindi ? 'वॉलेट में जोड़ें' : 'Convert')}
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    {[100, 250, 500].map(amt => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setConvertPointsInput(amt)}
                        disabled={points < amt}
                        className="px-2.5 py-1.5 bg-white dark:bg-[#14161a] border border-slate-200 dark:border-slate-700 disabled:opacity-40 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-[#065fd4] cursor-pointer tabular-nums"
                      >
                        {amt}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setConvertPointsInput(points)}
                      disabled={points <= 0}
                      className="px-2.5 py-1.5 bg-white dark:bg-[#14161a] border border-slate-200 dark:border-slate-700 text-[#065fd4] dark:text-blue-400 disabled:opacity-40 rounded-lg text-xs font-medium hover:border-[#065fd4] cursor-pointer"
                    >
                      {isHindi ? 'सभी' : 'Max'}
                    </button>
                  </div>
                </div>

                {pointsConvertMsg && (
                  <p className="text-xs font-medium text-[#065fd4] dark:text-blue-400">
                    {pointsConvertMsg}
                  </p>
                )}
              </div>

              {/* Where You Can Use Your Wallet Balance */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {isHindi ? 'वॉलेट बैलेंस का उपयोग' : 'Ways to use your wallet'}
                </h3>
                
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('home')}
                    className="p-4 text-left bg-white dark:bg-[#0f1115] border border-slate-200 dark:border-slate-800 hover:border-emerald-500 rounded-xl space-y-2 cursor-pointer transition-colors group"
                  >
                    <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                      <Film className="w-4 h-4" />
                    </div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                      {isHindi ? 'पेड वीडियो खरीदें' : 'Unlock paid videos'}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {isHindi ? 'प्रीमियम कोर्स और स्पेशल वीडियो सीधे वॉलेट से अनलॉक करें।' : 'Unlock creator masterclasses and exclusive videos.'}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setWithdrawAmount(Math.max(500, displayWallet));
                      setWithdrawModalOpen(true);
                    }}
                    className="p-4 text-left bg-white dark:bg-[#0f1115] border border-slate-200 dark:border-slate-800 hover:border-[#065fd4] rounded-xl space-y-2 cursor-pointer transition-colors group"
                  >
                    <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center">
                      <CreditCard className="w-4 h-4" />
                    </div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white group-hover:text-[#065fd4] dark:group-hover:text-blue-400 transition-colors">
                      {isHindi ? 'UPI बैंक विथड्रॉल' : 'UPI withdrawal'}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {isHindi ? 'PhonePe, GPay, Paytm आदि में सीधे पैसे ट्रांसफर करें।' : 'Withdraw funds directly to your verified UPI ID.'}
                    </p>
                  </button>
                </div>
              </div>

              {/* Recent Withdrawal Requests */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="px-4 py-3 bg-slate-50/70 dark:bg-[#0f1115] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {isHindi ? 'हालिया विथड्रॉल अनुरोध' : 'Recent withdrawal requests'}
                  </h4>
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {myWithdrawals.length} {isHindi ? 'अनुरोध' : 'total'}
                  </span>
                </div>

                {myWithdrawals.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    {isHindi ? 'कोई पुराना विथड्रॉल अनुरोध नहीं मिला।' : 'No withdrawal requests submitted yet.'}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {myWithdrawals.slice(0, 5).map((w) => (
                      <div key={w.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                            ₹{w.amount.toFixed(2)}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400 font-mono truncate">
                            {w.upiId}
                          </span>
                        </div>
                        <span className={`text-xs font-medium capitalize shrink-0 ${
                          w.status === 'completed' 
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : w.status === 'rejected'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}>
                          {w.status === 'completed' ? (isHindi ? 'सफल' : 'Completed') : w.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ====================================================== */}
          {/* TAB: POINTS                                            */}
          {/* ====================================================== */}
          {activeTab === 'points' && (
            <div className="space-y-6">
              <div className="pb-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 flex-wrap">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                    {isHindi ? 'रिवॉर्ड पॉइंट्स' : 'Reward points'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isHindi ? 'वीडियो देखने और अपलोड करने पर पॉइंट्स कमाएं और उन्हें वॉलेट में बदलें।' : 'Earn points from activity and convert them into wallet balance.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleSelectTab('wallet')}
                  className="px-3.5 py-2 bg-[#065fd4] hover:bg-[#0552b5] text-white font-semibold text-xs rounded-lg cursor-pointer transition-colors whitespace-nowrap"
                >
                  {isHindi ? 'वॉलेट देखें' : 'Open wallet'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-5 bg-slate-50/70 dark:bg-[#0f1115] border border-slate-200 dark:border-slate-800 rounded-xl space-y-1.5">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {isHindi ? 'वर्तमान पॉइंट्स बैलेंस' : 'Current points balance'}
                  </span>
                  <div className="text-3xl font-bold text-slate-900 dark:text-white tabular-nums tracking-tight">
                    {points} <span className="text-sm font-medium text-slate-400">pts</span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isHindi ? 'पॉइंट्स को वॉलेट बैलेंस में आसानी से बदलें' : 'Redeemable directly to your wallet'}
                  </p>
                </div>

                <div className="p-5 bg-slate-50/70 dark:bg-[#0f1115] border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">
                    {isHindi ? 'वॉलेट में बदलें' : 'Convert points to wallet'}
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="10"
                      step="10"
                      max={points}
                      value={convertPointsInput}
                      onChange={(e) => setConvertPointsInput(Math.max(0, Number(e.target.value)))}
                      className="w-full h-10 px-3 bg-white dark:bg-[#14161a] border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-medium text-slate-900 dark:text-white tabular-nums focus:outline-none focus:border-[#065fd4]"
                      placeholder="100"
                    />
                    <button
                      type="button"
                      onClick={handleConvertPoints}
                      disabled={isConverting || points < 10 || convertPointsInput <= 0}
                      className="h-10 px-4 bg-[#065fd4] hover:bg-[#0552b5] disabled:opacity-50 text-white text-xs font-semibold rounded-lg cursor-pointer shrink-0 transition-colors"
                    >
                      {isConverting ? <Loader2 className="w-4 h-4 animate-spin" /> : (isHindi ? 'कन्वर्ट करें' : 'Convert')}
                    </button>
                  </div>
                  {pointsConvertMsg && (
                    <p className="text-xs font-medium text-[#065fd4] dark:text-blue-400">
                      {pointsConvertMsg}
                    </p>
                  )}
                </div>
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="px-4 py-3 bg-slate-50/70 dark:bg-[#0f1115] border-b border-slate-200 dark:border-slate-800">
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {isHindi ? 'पॉइंट्स कैसे कमाएं' : 'How to earn points'}
                  </h4>
                </div>
                <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  <div className="px-4 py-3 flex items-center justify-between">
                    <span className="font-medium text-slate-700 dark:text-slate-300">{isHindi ? 'नया वीडियो प्रकाशित करें' : 'Publish a new video'}</span>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">+20 pts</span>
                  </div>
                  <div className="px-4 py-3 flex items-center justify-between">
                    <span className="font-medium text-slate-700 dark:text-slate-300">{isHindi ? 'वीडियो देखें' : 'Watch videos'}</span>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">+2 pts</span>
                  </div>
                  <div className="px-4 py-3 flex items-center justify-between">
                    <span className="font-medium text-slate-700 dark:text-slate-300">{isHindi ? 'वीडियो लाइक करें' : 'Like a video'}</span>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">+1 pt</span>
                  </div>
                  <div className="px-4 py-3 flex items-center justify-between">
                    <span className="font-medium text-slate-700 dark:text-slate-300">{isHindi ? 'टिप्पणी लिखें' : 'Write a comment'}</span>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">+1 pt</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ====================================================== */}
          {/* TAB: MONETIZATION                                      */}
          {/* ====================================================== */}
          {activeTab === 'monetization' && (
            <div className="space-y-8">
              {/* Clean Header */}
              <div className="pb-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                    {isHindi ? 'क्रिएटर मोनेटाइजेशन' : 'Creator Monetization'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isHindi
                      ? 'आवेदन के लिए 500 फ़ॉलोअर्स और 1 लक्ष्य पूरा करें।'
                      : 'Qualify with 500 followers and 1 content milestone.'}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {loadingMonetizationEval && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />
                  )}
                  {isChannelMonetized ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{isHindi ? 'सक्रिय पार्टनर' : 'Approved'}</span>
                    </span>
                  ) : isMonetizationUnderReview ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>{isHindi ? 'समीक्षाधीन' : 'Under review'}</span>
                    </span>
                  ) : canSubmitMonetizationRequest ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{isHindi ? 'आवेदन के लिए तैयार' : 'Ready to apply'}</span>
                    </span>
                  ) : isMonetizationRejected ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{isHindi ? 'अस्वीकृत' : 'Not approved'}</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>{isHindi ? 'प्रगति पर' : 'In progress'}</span>
                    </span>
                  )}
                </div>
              </div>

              {isChannelMonetized ? (
                /* MONETIZED ACTIVE STATE */
                <div className="space-y-6">
                  <div className="p-5 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        {isHindi ? 'पार्टनर प्रोग्राम सक्रिय है' : 'Partner Program active'}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                        {isHindi
                          ? 'पेड वीडियो, पेड क्लिप और UPI निकासी चालू हैं।'
                          : 'Paid Videos, Paid Clips, and UPI payouts are unlocked.'}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      <button
                        type="button"
                        onClick={() => navigate('studio')}
                        className="px-4 py-2 bg-[#065fd4] hover:bg-[#0552b5] text-white font-semibold text-xs rounded-lg cursor-pointer transition-colors flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <DollarSign className="w-3.5 h-3.5" />
                        <span>{isHindi ? 'क्रिएटर स्टूडियो' : 'Open Studio'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('upload')}
                        className="px-4 py-2 bg-white dark:bg-[#14161a] hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-xs rounded-lg cursor-pointer transition-colors flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{isHindi ? 'पेड वीडियो अपलोड' : 'Upload Paid'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1115]">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white">
                          {isHindi ? 'पेड वीडियो व क्लिप' : 'Paid Videos & Clips'}
                        </span>
                        <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          {isHindi ? 'सक्रिय' : 'On'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {isHindi ? 'कंटेंट पर कस्टम ₹ कीमत सेट करें।' : 'Set custom ₹ pricing on uploads.'}
                      </p>
                    </div>

                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1115]">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white">
                          {isHindi ? 'विज्ञापन कमाई' : 'Ad Revenue'}
                        </span>
                        <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          {isHindi ? 'सक्रिय' : 'On'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {isHindi ? 'योग्य वीडियो व्यूज से आय पाएं।' : 'Earn share from eligible views.'}
                      </p>
                    </div>

                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1115]">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white">
                          {isHindi ? 'UPI निकासी' : 'UPI Payouts'}
                        </span>
                        <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          {isHindi ? 'सक्रिय' : 'On'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {isHindi ? 'सत्यापित UPI पर सीधी निकासी।' : 'Direct payouts to verified UPI.'}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                /* UNMONETIZED CLEAN VIEW */
                <div className="space-y-7">
                  {isMonetizationRejected && (
                    <div className="p-4 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/70 flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 mt-0.5 shrink-0" />
                      <div className="text-xs space-y-0.5">
                        <p className="font-semibold text-rose-700 dark:text-rose-300">
                          {isHindi ? 'पिछला आवेदन अस्वीकृत हुआ' : 'Previous application not approved'}
                        </p>
                        {monetizationRejectionText && (
                          <p className="text-rose-700/90 dark:text-rose-200">{monetizationRejectionText}</p>
                        )}
                      </div>
                    </div>
                  )}

                  {isMonetizationUnderReview && (
                    <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800/70 flex items-center justify-between gap-4 flex-wrap">
                      <div className="flex items-start gap-2.5">
                        <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                        <div className="text-xs space-y-0.5">
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {isHindi ? 'आवेदन समीक्षा में है' : 'Application under review'}
                          </p>
                          <p className="text-slate-600 dark:text-slate-300">
                            {isHindi
                              ? 'स्वीकृति के बाद पेड वीडियो व क्लिप अपने आप अनलॉक हो जाएंगे।'
                              : 'Paid Video and Clip features unlock automatically upon approval.'}
                          </p>
                        </div>
                      </div>
                      {latestMonetizationReq?.submittedAt && (
                        <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                          {new Date(latestMonetizationReq.submittedAt).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  )}

                  {/* 1. Eligibility Progress (Shared Followers + OR Milestone) */}
                  <div className="space-y-4">
                    <div className="flex items-baseline justify-between gap-2 flex-wrap">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {isHindi ? 'पात्रता' : 'Eligibility'}
                      </h3>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {isHindi ? '500 फ़ॉलोअर्स + दोनों में से 1 लक्ष्य' : '500 followers + either milestone'}
                      </span>
                    </div>

                    {/* Shared Followers Bar */}
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1115] space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                          <span>{isHindi ? 'फ़ॉलोअर्स' : 'Followers'}</span>
                          {followersRequirementMet && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          )}
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                          {currentFollowers.toLocaleString()} / {MONETIZATION_THRESHOLDS.MIN_FOLLOWERS.toLocaleString()}
                        </span>
                      </div>
                      <progress
                        value={Math.min(MONETIZATION_THRESHOLDS.MIN_FOLLOWERS, currentFollowers)}
                        max={MONETIZATION_THRESHOLDS.MIN_FOLLOWERS}
                        aria-label="Followers progress"
                        className="w-full h-1.5 rounded-full overflow-hidden block [&::-webkit-progress-bar]:bg-slate-200 dark:[&::-webkit-progress-bar]:bg-slate-800 [&::-webkit-progress-value]:bg-[#065fd4] [&::-moz-progress-bar]:bg-[#065fd4]"
                      />
                    </div>

                    {/* Either Watch Hours OR Clips Views */}
                    <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 items-center">
                      <div
                        className={`p-4 rounded-xl border space-y-2 ${
                          watchHoursRequirementMet
                            ? 'bg-emerald-50/40 dark:bg-emerald-950/15 border-emerald-300 dark:border-emerald-800/70'
                            : 'bg-white dark:bg-[#0f1115] border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                            <span>{isHindi ? 'वॉच घंटे · 12 महीने' : 'Watch hours · 12 Months'}</span>
                            {watchHoursRequirementMet && (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            )}
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                            {validWatchHours12m.toLocaleString(undefined, { maximumFractionDigits: 1 })} / 1,000
                          </span>
                        </div>
                        <progress
                          value={Math.min(MONETIZATION_THRESHOLDS.MIN_WATCH_HOURS_12M, validWatchHours12m)}
                          max={MONETIZATION_THRESHOLDS.MIN_WATCH_HOURS_12M}
                          aria-label="Valid watch hours progress"
                          className="w-full h-1.5 rounded-full overflow-hidden block [&::-webkit-progress-bar]:bg-slate-200 dark:[&::-webkit-progress-bar]:bg-slate-800 [&::-webkit-progress-value]:bg-[#065fd4] [&::-moz-progress-bar]:bg-[#065fd4]"
                        />
                      </div>

                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 text-center px-1">
                        {isHindi ? 'या' : 'OR'}
                      </span>

                      <div
                        className={`p-4 rounded-xl border space-y-2 ${
                          clipsViewsRequirementMet
                            ? 'bg-emerald-50/40 dark:bg-emerald-950/15 border-emerald-300 dark:border-emerald-800/70'
                            : 'bg-white dark:bg-[#0f1115] border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                            <span>{isHindi ? 'क्लिप्स व्यूज · 90 दिन' : 'Clips views · 90 Days'}</span>
                            {clipsViewsRequirementMet && (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            )}
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                            {validClipsViews90d.toLocaleString()} / 1M
                          </span>
                        </div>
                        <progress
                          value={Math.min(MONETIZATION_THRESHOLDS.MIN_CLIPS_VIEWS_90D, validClipsViews90d)}
                          max={MONETIZATION_THRESHOLDS.MIN_CLIPS_VIEWS_90D}
                          aria-label="Valid Clips views progress"
                          className="w-full h-1.5 rounded-full overflow-hidden block [&::-webkit-progress-bar]:bg-slate-200 dark:[&::-webkit-progress-bar]:bg-slate-800 [&::-webkit-progress-value]:bg-[#065fd4] [&::-moz-progress-bar]:bg-[#065fd4]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* 2. Compact Checklist */}
                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {isHindi ? 'आवश्यक मानदंड' : 'Requirements'}
                    </h3>

                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1115] divide-y divide-slate-100 dark:divide-slate-800/80 px-4">
                      <div className="py-3 flex items-center justify-between gap-3 text-xs">
                        <span className="text-slate-700 dark:text-slate-200 font-medium">
                          {isHindi ? 'केवल मूल सामग्री (Original content)' : 'Original content only'}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 shrink-0">
                          {isHindi ? 'अनिवार्य' : 'Required'}
                        </span>
                      </div>

                      <div className="py-3 flex items-center justify-between gap-3 text-xs">
                        <span className="text-slate-700 dark:text-slate-200 font-medium">
                          {isHindi ? 'कोई नकली व्यूज या बॉट नहीं' : 'No fake views or bot manipulation'}
                        </span>
                        <span
                          className={`font-semibold shrink-0 ${
                            monetizationSummary?.hasSuspiciousManipulation
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {monetizationSummary?.hasSuspiciousManipulation
                            ? (isHindi ? 'अवरुद्ध' : 'Flagged')
                            : (isHindi ? 'सत्यापित' : 'Clean')}
                        </span>
                      </div>

                      <div className="py-3 flex items-center justify-between gap-3 text-xs">
                        <span className="text-slate-700 dark:text-slate-200 font-medium">
                          {isHindi ? 'कम्युनिटी दिशानिर्देश पालन' : 'Community Guidelines compliance'}
                        </span>
                        <span
                          className={`font-semibold shrink-0 ${
                            monetizationSummary?.hasSeriousViolations
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {monetizationSummary?.hasSeriousViolations
                            ? (isHindi ? 'उल्लंघन' : 'Restricted')
                            : (isHindi ? 'उत्तीर्ण' : 'Passed')}
                        </span>
                      </div>

                      <div className="py-3 flex items-center justify-between gap-3 text-xs">
                        <span className="text-slate-700 dark:text-slate-200 font-medium">
                          {isHindi ? 'खाता सत्यापन (Verification)' : 'Account verification'}
                        </span>
                        {isUserAlreadyVerified ? (
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                            {isHindi ? 'सत्यापित' : 'Verified'}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setActiveTab('verification')}
                            className="text-xs font-semibold text-[#065fd4] dark:text-blue-400 hover:underline cursor-pointer shrink-0"
                          >
                            {isHindi ? 'सत्यापित करें' : 'Verify now'}
                          </button>
                        )}
                      </div>

                      <div className="py-3 flex items-center justify-between gap-3 text-xs">
                        <span className="text-slate-700 dark:text-slate-200 font-medium">
                          {isHindi ? 'एडमिन समीक्षा के बाद स्वीकृति' : 'Approval after platform review'}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 shrink-0">
                          {isMonetizationUnderReview
                            ? (isHindi ? 'समीक्षाधीन' : 'In queue')
                            : (isHindi ? 'आवेदन पर' : 'On apply')}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* 3. Clean Apply Action */}
                  {!isMonetizationUnderReview && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-3">
                      {canSubmitMonetizationRequest ? (
                        <>
                          {path1Met && path2Met && (
                            <div className="flex items-center gap-2 flex-wrap">
                              <button
                                type="button"
                                onClick={() => setSelectedApplicationPath('watch_hours_12m')}
                                className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                                  selectedApplicationPath !== 'clips_views_90d'
                                    ? 'bg-[#065fd4] text-white border-[#065fd4]'
                                    : 'bg-white dark:bg-[#0f1115] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                1,000 Watch Hours (12 Months)
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedApplicationPath('clips_views_90d')}
                                className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                                  selectedApplicationPath === 'clips_views_90d'
                                    ? 'bg-[#065fd4] text-white border-[#065fd4]'
                                    : 'bg-white dark:bg-[#0f1115] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                1M Clips Views (90 Days)
                              </button>
                            </div>
                          )}

                          <input
                            type="text"
                            maxLength={400}
                            value={monetizationCreatorNotes}
                            onChange={(e) => setMonetizationCreatorNotes(e.target.value)}
                            placeholder={
                              isHindi
                                ? 'समीक्षा टीम के लिए संक्षिप्त नोट (वैकल्पिक)...'
                                : 'Optional note for reviewers...'
                            }
                            className="w-full px-3 py-2 bg-white dark:bg-[#0f1115] border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />

                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <label className="flex items-center gap-2 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={confirmedOriginalContent}
                                onChange={(e) => setConfirmedOriginalContent(e.target.checked)}
                                className="w-4 h-4 accent-[#065fd4] rounded cursor-pointer shrink-0"
                              />
                              <span className="text-xs text-slate-600 dark:text-slate-300">
                                {isHindi
                                  ? 'मैं पुष्टि करता हूँ कि मेरी सामग्री मूल है।'
                                  : 'I confirm my content is original and organic.'}
                              </span>
                            </label>

                            <button
                              type="button"
                              onClick={handleRequestMonetization}
                              disabled={isRequestingMonetization || !confirmedOriginalContent}
                              className="px-4 py-2 bg-[#065fd4] hover:bg-[#0552b5] disabled:opacity-50 text-white font-semibold text-xs rounded-lg cursor-pointer flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                            >
                              {isRequestingMonetization && (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              )}
                              <span>{isHindi ? 'आवेदन भेजें' : 'Apply for review'}</span>
                            </button>
                          </div>
                        </>
                      ) : (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {!isMetricPathMet
                              ? (isHindi
                                  ? 'आवेदन करने के लिए पात्रता लक्ष्य पूरा करें।'
                                  : 'Reach 500 followers and 1 milestone to apply.')
                              : !isUserAlreadyVerified
                                ? (isHindi
                                    ? 'आवेदन के लिए पहले खाता सत्यापित करें।'
                                    : 'Verify your account to apply.')
                                : (isHindi
                                    ? 'सभी मानदंड पूरे होने पर आवेदन खुलेगा।'
                                    : 'Resolve the flagged requirement above to apply.')}
                          </p>
                          <button
                            type="button"
                            disabled
                            className="px-4 py-2 bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-semibold text-xs rounded-lg cursor-not-allowed whitespace-nowrap shrink-0 self-start sm:self-auto"
                          >
                            {isHindi ? 'आवेदन भेजें' : 'Apply for review'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {monetizationMsg && (
                    <div className="p-3 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-[#065fd4] dark:text-blue-300 text-xs font-medium rounded-lg">
                      {monetizationMsg}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ====================================================== */}
          {/* TAB: VERIFICATION                                      */}
          {/* ====================================================== */}
          {activeTab === 'verification' && (
            <div className="space-y-6">
              {/* If user already has Blue Tick / is verified */}
              {isUserAlreadyVerified ? (
                <div className="bg-slate-50/70 dark:bg-[#0f1115] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 text-center space-y-4">
                  <div className="w-12 h-12 rounded-full bg-blue-50 dark:bg-blue-950/50 text-[#065fd4] dark:text-blue-400 mx-auto flex items-center justify-center">
                    <CheckCircle2 className="w-7 h-7 fill-[#065fd4] text-white" />
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      {isHindi ? 'खाता सत्यापित है' : 'Verified account'}
                    </p>
                    <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white flex items-center justify-center gap-1.5">
                      <span>{currentUserProfile?.displayName || currentUserProfile?.username}</span>
                      <CheckCircle2 className="w-4 h-4 fill-[#065fd4] text-white shrink-0" />
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                      {isHindi 
                        ? 'आपका खाता सोशलइण्डिया एडमिन द्वारा आधिकारिक रूप से सत्यापित है। आपके चैनल को आधिकारिक ब्लू टिक बैज प्राप्त हो चुका है।' 
                        : 'Your channel is verified by the SocialIndia team. The official badge is visible on your profile, videos, and comments.'}
                    </p>
                  </div>
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setActiveTab('general')}
                      className="px-4 py-2 bg-[#065fd4] hover:bg-[#0552b5] text-white text-xs font-semibold rounded-lg cursor-pointer transition-colors"
                    >
                      {isHindi ? 'सामान्य सेटिंग्स पर जाएं' : 'Back to General'}
                    </button>
                  </div>
                </div>
              ) : loadingVerification ? (
                /* Loading State */
                <div className="py-12 flex flex-col items-center justify-center space-y-2.5">
                  <Loader2 className="w-6 h-6 text-[#065fd4] animate-spin" />
                  <p className="text-xs text-slate-500 dark:text-slate-400">{isHindi ? 'सत्यापन स्थिति जांची जा रही है...' : 'Checking verification status...'}</p>
                </div>
              ) : userVerificationRequest?.status === 'pending' && !isEditingVerification ? (
                /* Status: Under Review */
                <div className="space-y-6">
                  <div className="pb-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                        {isHindi ? 'सत्यापन अनुरोध समीक्षाधीन है' : 'Verification under review'}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {isHindi 
                          ? 'आपका सत्यापन अनुरोध सोशलइण्डिया एडमिन टीम के पास समीक्षाधीन है।' 
                          : 'Your verification request has been submitted to the SocialIndia review team.'}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-amber-700 dark:text-amber-300 font-semibold text-xs self-start sm:self-auto shrink-0">
                      <Clock className="w-3.5 h-3.5" />
                      <span>{isHindi ? 'समीक्षाधीन' : 'In review'}</span>
                    </span>
                  </div>

                  {/* Informational alert banner */}
                  <div className="p-4 bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 rounded-xl flex items-start gap-3">
                    <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="text-xs text-amber-900 dark:text-amber-200 space-y-1">
                      <p className="font-semibold">
                        {isHindi ? 'अनुरोध सफलतापूर्वक जमा हो गया है' : 'Request submitted'}
                      </p>
                      <p className="text-amber-800/90 dark:text-amber-300/90 leading-relaxed">
                        {isHindi 
                          ? 'सोशलइण्डिया एडमिन टीम पहचान पत्रों व चैनल प्रामाणिकता की समीक्षा 24–48 घंटों में करती है। एडमिन द्वारा स्वीकृति मिलने पर ब्लू टिक बैज आपके चैनल पर स्वतः दिखने लगेगा।' 
                          : 'Reviews typically complete within 24 to 48 hours. Once approved, the verified badge will appear automatically on your profile.'}
                      </p>
                    </div>
                  </div>

                  {/* Submitted Application Snapshot */}
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <div className="px-4 py-3 bg-slate-50/70 dark:bg-[#0f1115] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {isHindi ? 'जमा किए गए आवेदन का विवरण' : 'Submitted application details'}
                      </h3>
                      <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {isHindi ? 'जमा तिथि:' : 'Submitted:'} {new Date(userVerificationRequest.submittedAt).toLocaleDateString()}
                      </span>
                    </div>

                    <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      <div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">{isHindi ? 'पूरा कानूनी नाम' : 'Full legal name'}</p>
                        <p className="font-semibold text-slate-900 dark:text-white mt-0.5 text-sm">{userVerificationRequest.fullName}</p>
                      </div>

                      <div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">{isHindi ? 'चैनल / सार्वजनिक नाम' : 'Channel / public name'}</p>
                        <p className="font-semibold text-slate-900 dark:text-white mt-0.5 text-sm">{userVerificationRequest.channelName}</p>
                      </div>

                      <div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">{isHindi ? 'श्रेणी' : 'Category'}</p>
                        <p className="font-medium text-[#065fd4] dark:text-blue-400 mt-0.5">{userVerificationRequest.category}</p>
                      </div>

                      <div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">{isHindi ? 'पहचान पत्र प्रमाण' : 'ID document proof'}</p>
                        <p className="font-medium text-slate-900 dark:text-white mt-0.5">
                          {userVerificationRequest.documentType} — <span className="font-mono text-slate-600 dark:text-slate-300">{userVerificationRequest.documentNumberOrLink}</span>
                        </p>
                      </div>

                      {userVerificationRequest.socialLinks && (
                        <div className="sm:col-span-2">
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">{isHindi ? 'सोशल / संदर्भ लिंक' : 'Reference links'}</p>
                          <p className="font-medium text-[#065fd4] dark:text-blue-400 mt-0.5 break-all">
                            {userVerificationRequest.socialLinks}
                          </p>
                        </div>
                      )}

                      {userVerificationRequest.contactPhone && (
                        <div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">{isHindi ? 'संपर्क फोन / व्हाट्सएप' : 'Contact phone'}</p>
                          <p className="font-medium text-slate-900 dark:text-white mt-0.5 tabular-nums">{userVerificationRequest.contactPhone}</p>
                        </div>
                      )}

                      <div className="sm:col-span-2">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">{isHindi ? 'सत्यापन का कारण' : 'Verification pitch'}</p>
                        <p className="mt-1 bg-slate-50 dark:bg-[#0f1115] p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 leading-relaxed">
                          {userVerificationRequest.reason}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                /* Verification Application Form */
                <div className="space-y-6">
                  <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                      {isHindi ? 'आधिकारिक चैनल सत्यापन हेतु आवेदन करें' : 'Channel verification'}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {isHindi 
                        ? 'अपनी पहचान व चैनल की प्रामाणिकता सिद्ध करने के लिए विवरण दर्ज करें। एडमिन समीक्षा के बाद ब्लू टिक प्रदान किया जाएगा।' 
                        : 'Submit your identity and channel details to apply for an official verified badge.'}
                    </p>
                  </div>

                  {/* If previous request was rejected */}
                  {userVerificationRequest?.status === 'rejected' && (
                    <div className="p-4 bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/50 rounded-xl flex items-start gap-3">
                      <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                      <div className="text-xs text-rose-900 dark:text-rose-200 space-y-1">
                        <p className="font-semibold">
                          {isHindi ? 'पिछला सत्यापन अनुरोध अस्वीकृत हुआ था' : 'Previous application was not approved'}
                        </p>
                        <p className="text-rose-800/90 dark:text-rose-300/90">
                          {isHindi ? 'कारण: ' : 'Reason: '}
                          <span className="font-medium">"{userVerificationRequest.rejectionReason || 'Details provided did not meet criteria.'}"</span>
                        </p>
                        <p className="text-[11px] text-rose-700/80 dark:text-rose-400/80">
                          {isHindi ? 'कृपया नीचे सही पहचान विवरण व दस्तावेज़ लिंक प्रदान कर पुनः आवेदन करें।' : 'Update your details below and re-submit for review.'}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Benefits Summary */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 bg-slate-50/70 dark:bg-[#0f1115] border border-slate-200 dark:border-slate-800 rounded-xl space-y-1">
                      <CheckCircle2 className="w-4 h-4 text-[#065fd4]" />
                      <h4 className="text-xs font-semibold text-slate-900 dark:text-white">{isHindi ? 'आधिकारिक ब्लू टिक' : 'Official badge'}</h4>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{isHindi ? 'आपके नाम के साथ सोशलइण्डिया पर आधिकारिक बैज।' : 'Verified checkmark on your channel and videos.'}</p>
                    </div>

                    <div className="p-3.5 bg-slate-50/70 dark:bg-[#0f1115] border border-slate-200 dark:border-slate-800 rounded-xl space-y-1">
                      <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <h4 className="text-xs font-semibold text-slate-900 dark:text-white">{isHindi ? 'नकली खातों से सुरक्षा' : 'Impersonation shield'}</h4>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{isHindi ? 'दर्शकों को असली और प्रामाणिक क्रिएटर की पहचान।' : 'Helps viewers confirm your authentic channel.'}</p>
                    </div>

                    <div className="p-3.5 bg-slate-50/70 dark:bg-[#0f1115] border border-slate-200 dark:border-slate-800 rounded-xl space-y-1">
                      <Award className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      <h4 className="text-xs font-semibold text-slate-900 dark:text-white">{isHindi ? 'सर्च प्राथमिकता' : 'Higher discoverability'}</h4>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{isHindi ? 'सर्च और कम्युनिटी में सत्यापित चैनलों को प्राथमिकता।' : 'Improved trust across search and community.'}</p>
                    </div>
                  </div>

                  {/* Application Form */}
                  <form onSubmit={handleVerificationSubmit} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          {isHindi ? 'पूरा कानूनी नाम (दस्तावेज़ के अनुसार) *' : 'Full legal name (as per Govt ID) *'}
                        </label>
                        <input
                          type="text"
                          required
                          value={vFullName}
                          onChange={(e) => setVFullName(e.target.value)}
                          placeholder={isHindi ? 'उदा. राजेश कुमार शर्मा' : 'e.g. Rajesh Kumar Sharma'}
                          className="w-full h-10 px-3 bg-white dark:bg-[#0f1115] border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#065fd4]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          {isHindi ? 'चैनल / सार्वजनिक नाम *' : 'Channel / public display name *'}
                        </label>
                        <input
                          type="text"
                          required
                          value={vChannelName}
                          onChange={(e) => setVChannelName(e.target.value)}
                          placeholder={isHindi ? 'उदा. भारत टेक या चैनल नाम' : 'e.g. Bharat Tech'}
                          className="w-full h-10 px-3 bg-white dark:bg-[#0f1115] border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#065fd4]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          {isHindi ? 'चैनल / खाता श्रेणी *' : 'Account category *'}
                        </label>
                        <div className="relative flex items-center">
                          <select
                            value={vCategory}
                            onChange={(e) => setVCategory(e.target.value)}
                            className="w-full h-10 px-3 pr-9 bg-white dark:bg-[#0f1115] border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#065fd4] appearance-none cursor-pointer"
                          >
                            <option value="Content Creator">Content Creator / Digital Influencer</option>
                            <option value="Public Figure / Artist">Public Figure / Celebrity / Artist</option>
                            <option value="Business / Brand">Business / Brand / Organization</option>
                            <option value="News, Media & Journalist">News, Media & Journalist</option>
                            <option value="Education / Non-Profit">Education / NGO / Non-Profit</option>
                            <option value="Government & Official">Government & Official Entity</option>
                            <option value="Other">Other</option>
                          </select>
                          <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 pointer-events-none" />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          {isHindi ? 'पहचान दस्तावेज़ प्रकार *' : 'Identity document type *'}
                        </label>
                        <div className="relative flex items-center">
                          <select
                            value={vDocumentType}
                            onChange={(e) => setVDocumentType(e.target.value)}
                            className="w-full h-10 px-3 pr-9 bg-white dark:bg-[#0f1115] border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#065fd4] appearance-none cursor-pointer"
                          >
                            <option value="Aadhaar Card (Govt of India)">Aadhaar Card (Govt of India)</option>
                            <option value="Passport">Passport</option>
                            <option value="Voter ID Card">Voter ID Card</option>
                            <option value="PAN Card">PAN Card</option>
                            <option value="Driving License">Driving License</option>
                            <option value="Business Registration / GST Certificate">Business Registration / GST Certificate</option>
                            <option value="Press ID / Press Card">Press ID / Press Card</option>
                            <option value="Other Official ID">Other Official ID</option>
                          </select>
                          <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 pointer-events-none" />
                        </div>
                      </div>

                      <div className="sm:col-span-2">
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                            {isHindi ? 'दस्तावेज़ संख्या अथवा दस्तावेज़ फोटो / गूगल ड्राइव लिंक *' : 'Document ID number or proof link *'}
                          </label>
                          <span className="text-[11px] text-slate-400">Confidential</span>
                        </div>
                        <input
                          type="text"
                          required
                          value={vDocumentNumberOrLink}
                          onChange={(e) => setVDocumentNumberOrLink(e.target.value)}
                          placeholder={isHindi ? 'उदा. XXXX-XXXX-1234 या गूगल ड्राइव / इमेज लिंक' : 'e.g. XXXX-XXXX-4567 or https://drive.google.com/file/...'}
                          className="w-full h-10 px-3 bg-white dark:bg-[#0f1115] border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#065fd4]"
                        />
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                          {isHindi ? 'दस्तावेज़ संख्या दर्ज करें या एडमिन समीक्षा के लिए इमेज/ड्राइव लिंक पेस्ट करें।' : 'Provide your document ID number or paste a link to a verification image/document.'}
                        </p>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          {isHindi ? 'वेबसाइट व संदर्भ लिंक' : 'Social media & reference links'}
                        </label>
                        <input
                          type="text"
                          value={vSocialLinks}
                          onChange={(e) => setVSocialLinks(e.target.value)}
                          placeholder={isHindi ? 'उदा. https://yourwebsite.com या पब्लिक प्रोफ़ाइल लिंक' : 'e.g. https://yourwebsite.com, public profile URL'}
                          className="w-full h-10 px-3 bg-white dark:bg-[#0f1115] border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#065fd4]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          {isHindi ? 'संपर्क फोन / व्हाट्सएप नंबर' : 'Contact phone / WhatsApp'}
                        </label>
                        <input
                          type="tel"
                          value={vContactPhone}
                          onChange={(e) => setVContactPhone(e.target.value)}
                          placeholder={isHindi ? 'उदा. +91 98765 43210' : 'e.g. +91 98765 43210 (optional)'}
                          className="w-full h-10 px-3 bg-white dark:bg-[#0f1115] border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#065fd4] tabular-nums"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          {isHindi ? 'पंजीकृत ईमेल' : 'Registered email'}
                        </label>
                        <input
                          type="text"
                          disabled
                          value={currentUser?.email || ''}
                          className="w-full h-10 px-3 bg-slate-50 dark:bg-[#0b0d10] border border-slate-200 dark:border-slate-700/80 rounded-lg text-sm text-slate-500 cursor-not-allowed"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          {isHindi ? 'सत्यापन का कारण व चैनल का विवरण *' : 'Reason for verification *'}
                        </label>
                        <textarea
                          rows={4}
                          required
                          value={vReason}
                          onChange={(e) => setVReason(e.target.value)}
                          placeholder={isHindi 
                            ? 'बताएं कि आपके चैनल को सोशलइण्डिया पर आधिकारिक सत्यापन बैज क्यों दिया जाना चाहिए...' 
                            : 'Explain why your channel or brand should be verified (audience, public standing, achievements)...'}
                          className="w-full px-3 py-2.5 bg-white dark:bg-[#0f1115] border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#065fd4] resize-y"
                        />
                      </div>
                    </div>

                    {vFormError && (
                      <div className="p-3 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-lg text-xs font-medium text-rose-700 dark:text-rose-300 flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{vFormError}</span>
                      </div>
                    )}

                    <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isHindi 
                          ? 'आवेदन जमा करने पर सोशलइण्डिया एडमिन पैनल में विवरण दिखाई देगा।' 
                          : 'Applications are reviewed directly by the SocialIndia team.'}
                      </p>

                      <div className="flex items-center gap-2.5 w-full sm:w-auto">
                        {userVerificationRequest?.status === 'rejected' && isEditingVerification && (
                          <button
                            type="button"
                            onClick={() => setIsEditingVerification(false)}
                            className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            {isHindi ? 'रद्द करें' : 'Cancel'}
                          </button>
                        )}

                        <button
                          type="submit"
                          disabled={submittingVerification}
                          className="w-full sm:w-auto px-5 py-2.5 bg-[#065fd4] hover:bg-[#0552b5] text-white font-semibold text-xs rounded-lg flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                        >
                          {submittingVerification ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>{isHindi ? 'जमा हो रहा है...' : 'Submitting...'}</span>
                            </>
                          ) : (
                            <>
                              <ShieldCheck className="w-4 h-4" />
                              <span>{isHindi ? 'सत्यापन अनुरोध भेजें' : 'Submit application'}</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </form>
                </div>
              )}
            </div>
          )}

          {/* ====================================================== */}
          {/* TAB: MY INFORMATION                                    */}
          {/* ====================================================== */}
          {activeTab === 'my_info' && (
            <div className="space-y-6">
              <div className="pb-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 flex-wrap">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                    {isHindi ? 'मेरी जानकारी' : 'My information'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isHindi ? 'अपने खाते के डेटा का सारांश देखें और बैकअप डाउनलोड करें।' : 'Review your stored account record and download a JSON export.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(currentUserProfile, null, 2));
                    const dl = document.createElement('a');
                    dl.setAttribute("href", dataStr);
                    dl.setAttribute("download", `account_backup.json`);
                    dl.click();
                  }}
                  className="px-4 py-2 bg-[#065fd4] hover:bg-[#0552b5] text-white text-xs font-semibold rounded-lg cursor-pointer transition-colors flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'डेटा डाउनलोड करें (.json)' : 'Export JSON'}</span>
                </button>
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                <div className="px-4 py-3 flex items-center justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">{isHindi ? 'नाम' : 'Display name'}</span>
                  <span className="font-medium text-slate-900 dark:text-white text-right">{displayName || '—'}</span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">{isHindi ? 'हैंडल' : 'Handle'}</span>
                  <span className="font-medium text-slate-900 dark:text-white text-right">@{username || '—'}</span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">{isHindi ? 'ई-मेल' : 'Email'}</span>
                  <span className="font-medium text-slate-900 dark:text-white text-right">{email || currentUser?.email || '—'}</span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">{isHindi ? 'देश' : 'Country'}</span>
                  <span className="font-medium text-slate-900 dark:text-white text-right">{country}</span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">{isHindi ? 'वॉलेट बैलेंस' : 'Wallet balance'}</span>
                  <span className="font-semibold text-slate-900 dark:text-white tabular-nums text-right">₹{displayWallet.toFixed(2)}</span>
                </div>
              </div>
            </div>
          )}

          {/* ====================================================== */}
          {/* TAB: DELETE ACCOUNT                                    */}
          {/* ====================================================== */}
          {activeTab === 'delete_account' && (
            <div className="space-y-6">
              <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-lg font-bold text-rose-600 dark:text-rose-400 tracking-tight">
                  {isHindi ? 'खाता हटाएं' : 'Delete account'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isHindi ? 'खाता स्थायी रूप से हटाने से पहले आवश्यक जानकारी पढ़ें।' : 'Important details before requesting permanent account removal.'}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/50 flex items-start gap-3">
                <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-2 text-xs text-rose-800 dark:text-rose-200 leading-relaxed">
                  <p className="font-semibold">
                    {isHindi
                      ? 'चेतावनी: अपना खाता हटाने से आपका सारा चैनल डेटा, वीडियो और पॉइंट्स स्थायी रूप से हट जाएंगे।'
                      : 'Warning: Deleting your account will permanently delete all your channel data, videos, and points.'}
                  </p>
                  <p className="text-rose-700/90 dark:text-rose-300/90">
                    {isHindi
                      ? 'खाता हटाने के अनुरोध या सहायता के लिए कृपया सपोर्ट या ग्रीवांस केंद्र से संपर्क करें।'
                      : 'To submit a verified account deletion request, please contact Support via Feedback or Help & FAQ.'}
                  </p>
                  <div className="pt-1 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => navigate('feedback')}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs cursor-pointer transition-colors"
                    >
                      {isHindi ? 'अनुरोध भेजें' : 'Contact support'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ====================================================== */}
          {/* TAB: APP DOWNLOAD (OFFICIAL ANDROID RELEASE APK ONLY)   */}
          {/* ====================================================== */}
          {activeTab === 'app_download' && (() => {
            const latestVersionName = releaseInfo?.latestVersionName || '2.0.0';
            const latestVersionCode = releaseInfo?.latestVersionCode || 10;
            const resolvedApkUrl =
              customApkUrl.trim() || releaseInfo?.apkUrl || DEFAULT_RELEASE_APK_URL;
            const hasUpdate =
              installedAppInfo.isAndroidApk &&
              isUpdateAvailable(installedAppInfo.versionCode, releaseInfo, true);

            return (
              <div className="space-y-6">
                <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                    {installedAppInfo.isAndroidApk
                      ? isHindi
                        ? 'SocialIndia ऐप अपडेट'
                        : 'App updates'
                      : isHindi
                        ? 'सोशलइंडिया ऐप डाउनलोड करें'
                        : 'Download Android app'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isHindi
                      ? 'Android के लिए आधिकारिक SocialIndia Release APK प्राप्त करें।'
                      : 'Get the official SocialIndia Android Release APK.'}
                  </p>
                </div>

                <div className="max-w-lg mx-auto py-4 sm:py-6 flex flex-col items-center text-center space-y-5">
                  <div className="relative">
                    <img
                      src="/icon-192.png"
                      alt="SocialIndia App"
                      className="w-20 h-20 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = '/apple-touch-icon.png';
                      }}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-center gap-2">
                      <h3 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                        SocialIndia for Android
                      </h3>
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold tabular-nums">
                        v{latestVersionName}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto leading-relaxed tabular-nums">
                      {installedAppInfo.isAndroidApk
                        ? isHindi
                          ? `आपका इंस्टॉल वर्शन: v${installedAppInfo.versionName} (Build ${installedAppInfo.versionCode}) • लेटेस्ट: v${latestVersionName} (Build ${latestVersionCode})`
                          : `Installed: v${installedAppInfo.versionName} (Build ${installedAppInfo.versionCode}) • Latest: v${latestVersionName} (Build ${latestVersionCode})`
                        : isHindi
                          ? 'यहाँ से आप सोशलइंडिया का आधिकारिक रिलीज़ एपीके (Release APK) डाउनलोड कर सकते हैं।'
                          : 'Download and install the official Android APK package directly on your device.'}
                    </p>
                  </div>

                  {releaseInfo?.releaseNotes && (
                    <div className="w-full rounded-xl bg-slate-50/70 dark:bg-[#0f1115] border border-slate-200 dark:border-slate-800 px-4 py-3 text-left text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      <p className="font-semibold text-slate-800 dark:text-slate-200 mb-1 tabular-nums">
                        {isHindi ? `नए फीचर्स (v${latestVersionName})` : `What's new in v${latestVersionName}`}
                      </p>
                      <p>{releaseInfo.releaseNotes}</p>
                    </div>
                  )}

                  <div className="w-full max-w-sm space-y-2.5">
                    {installedAppInfo.isAndroidApk ? (
                      <>
                        {hasUpdate ? (
                          <button
                            type="button"
                            onClick={() =>
                              window.dispatchEvent(new CustomEvent(OPEN_AND_START_APP_UPDATE_EVENT))
                            }
                            className="w-full py-3 px-5 bg-[#065fd4] hover:bg-[#0552b5] text-white font-semibold text-sm rounded-lg flex items-center justify-center gap-2 cursor-pointer transition-colors"
                          >
                            <Download className="w-4 h-4" />
                            <span>
                              {isHindi
                                ? `ऐप अपडेट करें (v${latestVersionName})`
                                : `Update to v${latestVersionName}`}
                            </span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => window.dispatchEvent(new CustomEvent(CHECK_APP_UPDATE_EVENT))}
                            className="w-full py-3 px-5 bg-[#065fd4] hover:bg-[#0552b5] text-white font-semibold text-sm rounded-lg flex items-center justify-center gap-2 cursor-pointer transition-colors"
                          >
                            <RefreshCw className="w-4 h-4" />
                            <span>{isHindi ? 'नया अपडेट चेक करें' : 'Check for updates'}</span>
                          </button>
                        )}

                        {installedAppInfo.hasNativeUpdater ? (
                          <button
                            type="button"
                            onClick={() => triggerApkInstall(resolvedApkUrl, latestVersionName)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#065fd4] dark:text-blue-400 hover:underline cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>
                              {isHindi ? 'ऐप में फिर से डाउनलोड करें' : 'Download APK inside app'}
                            </span>
                          </button>
                        ) : (
                          <a
                            href={resolvedApkUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#065fd4] dark:text-blue-400 hover:underline"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>
                              {isHindi
                                ? 'सीधा APK डाउनलोड लिंक खोलें'
                                : 'Download Release APK directly'}
                            </span>
                          </a>
                        )}
                      </>
                    ) : (
                      <a
                        href={resolvedApkUrl}
                        download={`SocialIndia-v${latestVersionName}.apk`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => {
                          if (currentUser?.uid) {
                            userService.recordApkDownload(currentUser.uid).catch(() => {});
                          }
                        }}
                        className="w-full py-3 px-5 bg-[#065fd4] hover:bg-[#0552b5] text-white font-semibold text-sm rounded-lg flex items-center justify-center gap-2 cursor-pointer transition-colors"
                      >
                        <Download className="w-4 h-4" />
                        <span>
                          {isHindi
                            ? `रिलीज़ एपीके डाउनलोड करें (v${latestVersionName})`
                            : `Download Release APK (v${latestVersionName})`}
                        </span>
                      </a>
                    )}

                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {isHindi
                        ? `आधिकारिक वर्शन v${latestVersionName} • Android 7.0+ के लिए`
                        : `Official Release v${latestVersionName} • Android 7.0+`}
                    </p>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* ====================================================== */}
          {/* TAB: LANGUAGE SELECTION                                */}
          {/* ====================================================== */}
          {activeTab === 'language' && (
            <div className="space-y-6">
              <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                  {isHindi ? 'भाषा चयन (Language)' : 'Language'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('lang_page_subtitle', 'Experience SocialIndia in your preferred native regional language.')}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(
                  [
                    {
                      code: 'hi' as LanguageCode,
                      nativeName: 'हिन्दी',
                      englishName: 'Hindi',
                      description: 'संपूर्ण वेबसाइट का मूल भारतीय हिन्दी संस्करण (मेनू, वीडियो प्लेयर, खोज, क्लिप्स और नेविगेशन)',
                      flag: '🇮🇳',
                    },
                    {
                      code: 'en' as LanguageCode,
                      nativeName: 'English',
                      englishName: 'English (US/UK/IN)',
                      description: 'Default international language for UI, navigation, player controls, and menus',
                      flag: '🌐',
                    },
                  ]
                ).map((lang) => {
                  const isSelected = language === lang.code;
                  return (
                    <button
                      type="button"
                      key={lang.code}
                      onClick={() => {
                        setLanguage(lang.code);
                        if (lang.code === 'hi') {
                          addToast('वेबसाइट की भाषा बदलकर हिन्दी कर दी गई!', 'success');
                        } else {
                          addToast('Language switched to English!', 'success');
                        }
                      }}
                      className={`text-left p-4 rounded-xl border transition-colors cursor-pointer select-none flex flex-col justify-between ${
                        isSelected
                          ? 'bg-blue-50/70 dark:bg-blue-950/30 border-[#065fd4]'
                          : 'bg-slate-50/60 dark:bg-[#0f1115] border-slate-200 dark:border-slate-800 hover:bg-slate-100/70 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-3 mb-2.5">
                          <div className="flex items-center gap-2.5">
                            <span className="text-2xl">{lang.flag}</span>
                            <div>
                              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                {lang.nativeName}
                              </h3>
                              <span className="text-xs text-slate-500 dark:text-slate-400">
                                {lang.englishName}
                              </span>
                            </div>
                          </div>

                          <div
                            className={`w-5 h-5 rounded-full flex items-center justify-center transition-colors shrink-0 ${
                              isSelected
                                ? 'bg-[#065fd4] text-white'
                                : 'border border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                          </div>
                        </div>

                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          {lang.description}
                        </p>
                      </div>

                      <div className="mt-4 pt-3 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between text-[11px]">
                        <span className="text-slate-500 dark:text-slate-400">
                          {isSelected ? (isHindi ? 'वर्तमान में सक्रिय' : 'Currently active') : (isHindi ? 'चुनने के लिए क्लिक करें' : 'Click to select')}
                        </span>
                        {isSelected && (
                          <span className="font-semibold text-[#065fd4] dark:text-blue-400">
                            {isHindi ? 'सक्रिय' : 'Active'}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="bg-slate-50/70 dark:bg-[#0f1115] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {isHindi ? 'इंटरफ़ेस पूर्वावलोकन (Preview)' : 'Interface preview'}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="p-3 bg-white dark:bg-[#14161a] border border-slate-200 dark:border-slate-800 rounded-lg">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block mb-0.5">{isHindi ? 'नेविगेशन' : 'Navigation'}</span>
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">{t('nav_home')} • {t('nav_shorts')}</span>
                  </div>
                  <div className="p-3 bg-white dark:bg-[#14161a] border border-slate-200 dark:border-slate-800 rounded-lg">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block mb-0.5">{isHindi ? 'वीडियो एक्शन' : 'Actions'}</span>
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">{t('action_subscribe')}</span>
                  </div>
                  <div className="p-3 bg-white dark:bg-[#14161a] border border-slate-200 dark:border-slate-800 rounded-lg">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block mb-0.5">{isHindi ? 'प्लेयर' : 'Player'}</span>
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">{t('player_quality')} • {t('player_speed')}</span>
                  </div>
                  <div className="p-3 bg-white dark:bg-[#14161a] border border-slate-200 dark:border-slate-800 rounded-lg">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block mb-0.5">{isHindi ? 'खोज' : 'Search'}</span>
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">{t('search_button')}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

        </main>
        )}

      </div>

      {/* Withdraw Modal */}
      {withdrawModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#14161a] border border-slate-200 dark:border-slate-800 rounded-xl p-5 max-w-sm w-full space-y-4 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-bold text-base text-slate-900 dark:text-white">{isHindi ? 'पैसे निकालें' : 'Withdraw funds'}</h3>
              <button
                type="button"
                onClick={() => setWithdrawModalOpen(false)}
                aria-label={isHindi ? 'बंद करें' : 'Close'}
                className="w-7 h-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleWithdrawSubmit} className="space-y-3.5">
              <div>
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block mb-1.5">{isHindi ? 'राशि (₹)' : 'Amount (₹)'}</label>
                <input
                  type="number"
                  min="500"
                  step="1"
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(Number(e.target.value))}
                  className="w-full h-10 px-3 bg-white dark:bg-[#0f1115] border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-medium text-slate-900 dark:text-white tabular-nums focus:outline-none focus:border-[#065fd4]"
                />
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {isHindi ? 'न्यूनतम निकासी: ₹500' : 'Minimum withdrawal: ₹500'}
                </p>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block mb-1.5">{isHindi ? 'UPI आईडी' : 'UPI ID'}</label>
                <input
                  type="text"
                  placeholder={isHindi ? 'उदा. user@paytm' : 'e.g. user@paytm'}
                  value={withdrawUpiId}
                  onChange={(e) => setWithdrawUpiId(e.target.value)}
                  className="w-full h-10 px-3 bg-white dark:bg-[#0f1115] border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#065fd4]"
                />
              </div>
              {withdrawMsg && (
                <p className="text-xs font-medium text-[#065fd4] dark:text-blue-400">{withdrawMsg}</p>
              )}
              <button
                type="submit"
                disabled={isSubmittingWithdraw}
                className="w-full py-2.5 bg-[#065fd4] hover:bg-[#0552b5] disabled:opacity-50 text-white text-xs font-semibold rounded-lg cursor-pointer transition-colors"
              >
                {isSubmittingWithdraw ? (isHindi ? 'प्रोसेस हो रहा है...' : 'Submitting...') : (isHindi ? 'भुगतान की पुष्टि करें' : 'Confirm payout')}
              </button>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
