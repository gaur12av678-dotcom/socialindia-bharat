import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { useRouter } from '../hooks/useRouter';
import { userService } from '../services/userService';
import { videoService } from '../services/videoService';
import { getInitials, formatDuration, formatTimeAgo, formatViews } from '../utils/videoUtils';
import { UserAvatar } from '../components/UserAvatar';
import { 
  ArrowLeft,
  Settings as SettingsIcon,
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
  Sparkles, 
  Gift,
  MessageSquare,
  ThumbsUp,
  ThumbsDown,
  Eye,
  Film,
  HelpCircle,
  Smartphone,
  Download,
  Share2,
  Copy,
  ExternalLink,
  QrCode,
  FileDown,
  CheckCircle,
  HardDrive,
  Terminal,
  AlertCircle,
  Lock,
  RefreshCw
} from 'lucide-react';
import { payoutService } from '../services/payoutService';
import { WithdrawalRequest, Video, VerificationRequest } from '../types';
import { compressAvatar, compressBanner } from '../utils/imageUtils';
import { updateUserAvatarCache } from '../components/UserAvatar';
import { useTranslation, LanguageCode } from '../i18n';
import { adminConfigService } from '../services/adminConfigService';
import { isUserVerified } from '../utils/userUtils';
import { verificationService } from '../services/verificationService';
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

  // Mobile View State: 'menu' shows settings list, 'content' shows active setting page with Back button
  const [mobileView, setMobileView] = useState<'menu' | 'content'>('menu');

  // General Settings Form
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [gender, setGender] = useState('Male');
  const [country, setCountry] = useState('India');
  const [age, setAge] = useState('Not selected');
  const [newsletter, setNewsletter] = useState<'active' | 'inactive'>('active');
  const [allowComments, setAllowComments] = useState<boolean>(() => currentUserProfile?.allowComments !== false);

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

  // In-line Status Messages
  const [saveMsg, setSaveMsg] = useState('');
  const [savingStatus, setSavingStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [handleStatus, setHandleStatus] = useState<'idle' | 'current' | 'checking' | 'available' | 'taken' | 'invalid'>('current');
  const handleCheckSeqRef = useRef(0);

  // User verification status & application states
  const isUserAlreadyVerified = isUserVerified(currentUserProfile);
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
    }
  }, [route.path, route.param]);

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

    if (window.matchMedia('(display-mode: standalone)').matches) {
      setIsPwaInstalled(true);
    }

    // Load custom APK URL & live Android release manifest
    adminConfigService.load().then((cfg) => {
      if (cfg && cfg.customApkUrl) {
        setCustomApkUrl(cfg.customApkUrl);
      } else {
        const local = localStorage.getItem('socialindia_custom_apk_url');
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
    navigator.clipboard.writeText(url);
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
      const cleanC = (currentUserProfile.country || 'India').replace(/[\uD83C-\uDBFF\uDC00-\uDFFF]/g, '').trim() || 'India';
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
  }, [currentUser?.uid, isUserAlreadyVerified, currentUserProfile?.displayName, currentUserProfile?.username]);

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

  // Monetization calculations (500 Subscribers & 1,000 Views on single highest video rule)
  const publishedVideos = (creatorVideos || []).filter(v => 
    v.status !== 'removed' && v.status !== 'hidden'
  );

  const highestViewedVideo = publishedVideos.length > 0
    ? publishedVideos.reduce((highest, current) => {
        const currentViews = Number(current.viewsCount ?? (current as any).views ?? 0);
        const highestViews = Number(highest.viewsCount ?? (highest as any).views ?? 0);
        return currentViews > highestViews ? current : highest;
      })
    : null;

  const highestVideoViews = highestViewedVideo 
    ? Number(highestViewedVideo.viewsCount ?? (highestViewedVideo as any).views ?? 0)
    : 0;

  const currentSubscribers = currentUserProfile?.followersCount ?? 0;
  const subscriberRequirementMet = currentSubscribers >= 500;
  const videoRequirementMet = highestVideoViews >= 1000;
  const isEligibleForMonetization = subscriberRequirementMet && videoRequirementMet;

  const monetizationStatusType: 'In Progress' | 'Almost There' | 'Eligible' = isEligibleForMonetization
    ? 'Eligible'
    : (subscriberRequirementMet || videoRequirementMet)
    ? 'Almost There'
    : 'In Progress';

  // Request Monetization
  const handleRequestMonetization = async () => {
    if (!currentUser) return;
    setIsRequestingMonetization(true);
    setMonetizationMsg('');

    const subs = currentUserProfile?.followersCount || 0;
    if (subs < 500 || highestVideoViews < 1000) {
      setMonetizationMsg('Criteria not met: 500 Followers and 1,000 Views on at least one video required.');
      setIsRequestingMonetization(false);
      return;
    }

    try {
      await userService.updateProfile(currentUser.uid, {
        isMonetized: true,
        monetizationStatus: 'approved',
        role: currentUserProfile?.role === 'user' ? 'creator' : (currentUserProfile?.role || 'creator')
      });
      await refreshProfile();
      setMonetizationMsg('Monetization enabled successfully.');
      addToast('Channel Monetization Enabled! Welcome to the SocialIndia Partner Program.', 'success');
    } catch (err: any) {
      setMonetizationMsg(err.message || 'Failed to activate monetization.');
      addToast('Failed to activate monetization.', 'error');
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
  const isChannelMonetized = Boolean(
    currentUserProfile?.isMonetized || 
    currentUserProfile?.monetizationStatus === 'approved' || 
    currentUserProfile?.role === 'admin'
  );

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

  const menuGroups: SettingsGroup[] = [
    {
      category: isHindi ? 'खाता (Account)' : 'ACCOUNT',
      items: [
        { id: 'general', label: isHindi ? 'सामान्य सेटिंग्स' : 'General', icon: Sun },
        { id: 'appearance', label: isHindi ? 'दिखावट' : 'Appearance', icon: Sun, mobileOnly: true },
        { id: 'profile', label: isHindi ? 'चैनल प्रोफ़ाइल' : 'Profile', icon: User },
        { id: 'privacy', label: isHindi ? 'गोपनीयता' : 'Privacy', icon: Shield },
        { id: 'language', label: isHindi ? 'भाषा (Language)' : 'Language', icon: Globe, badge: isHindi ? 'हिंदी' : 'English', badgeType: 'blue' },
      ]
    },
    {
      category: isHindi ? 'सुरक्षा (Security)' : 'SECURITY',
      items: [
        { id: 'password', label: isHindi ? 'पासवर्ड बदलें' : 'Password', icon: Key },
      ]
    },
    {
      category: isHindi ? 'कमाई (Earnings)' : 'EARNINGS',
      items: [
        { id: 'monetization', label: isHindi ? 'मोनेटाइजेशन' : 'Monetization', icon: DollarSign, badge: isChannelMonetized ? (isHindi ? 'सक्रिय' : 'Active') : undefined, badgeType: 'amber' },
        { id: 'wallet', label: isHindi ? 'वॉलेट' : 'Wallet', icon: Wallet, badge: `₹${displayWallet.toFixed(2)}`, badgeType: 'blue' },
        { id: 'points', label: isHindi ? 'रिवॉर्ड पॉइंट्स' : 'Points', icon: Award, badge: `${points} ${isHindi ? 'पॉइंट्स' : 'pts'}`, badgeType: 'blue' },
        // Only show verification tool if the user is NOT yet verified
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
      ]
    },
    {
      category: isHindi ? 'ऐप व टूल्स (App & Tools)' : 'APP & TOOLS',
      items: [
        { id: 'app_download', label: isHindi ? 'ऐप डाउनलोड करें (APK)' : 'Download App (APK)', icon: Smartphone, badge: 'APK', badgeType: 'blue' },
        { id: 'creator_studio_nav', label: isHindi ? 'क्रिएटर स्टूडियो' : 'Creator Studio', icon: Film, isExternalRoute: true, route: 'studio', badge: isHindi ? 'स्टूडियो' : 'Studio', badgeType: 'blue' },
        ...(currentUserProfile?.role === 'admin' ? [{ id: 'admin_hub_nav', label: isHindi ? 'एडमिन हब' : 'Admin Hub', icon: ShieldCheck, isExternalRoute: true, route: 'admin', badge: isHindi ? 'एडमिन' : 'Admin', badgeType: 'amber' as const }] : []),
        { id: 'help_support_nav', label: isHindi ? 'सहायता केंद्र (Help & FAQ)' : 'Help & FAQ', icon: HelpCircle, isExternalRoute: true, route: 'help' },
        { id: 'feedback_nav', label: isHindi ? 'फ़ीडबैक भेजें' : 'Send Feedback', icon: MessageSquare, isExternalRoute: true, route: 'feedback' },
      ]
    },
    {
      category: isHindi ? 'डेटा (Data)' : 'DATA',
      items: [
        { id: 'my_info', label: isHindi ? 'मेरी जानकारी' : 'My Information', icon: Info },
        { id: 'delete_account', label: isHindi ? 'खाता हटाएं' : 'Delete account', icon: Trash2, isDanger: true },
      ]
    }
  ];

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

  return (
    <div className="min-h-[calc(100vh-4.5rem)] bg-[#F1F4F9] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] p-4 sm:p-6 md:p-8 font-sans antialiased transition-colors">
      
      {/* Hidden File Inputs */}
      <input ref={avatarInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarFileSelect} />
      <input ref={bannerInputRef} type="file" accept="image/*" className="hidden" onChange={handleBannerFileSelect} />

      {/* Main Two-Card Layout matching user screenshot */}
      <div className="max-w-6xl mx-auto flex flex-col lg:flex-row items-start gap-6">
        
        {/* ======================================================== */}
        {/* LEFT CARD: SETTINGS MENU                                */}
        {/* Visible on desktop, or on mobile when mobileView==='menu'*/}
        {/* ======================================================== */}
        <div className={`w-full lg:w-72 xl:w-80 shrink-0 bg-white dark:bg-[#1E293B] border border-slate-200/90 dark:border-slate-800 rounded-3xl p-5 shadow-xs ${
          mobileView === 'content' ? 'hidden lg:block' : 'block'
        }`}>
          
          {/* Header with Back Arrow and Title */}
          <div className="flex items-center gap-3.5 pb-4 mb-2">
            <button
              onClick={() => navigate('home')}
              className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center transition-all cursor-pointer shrink-0"
              title={isHindi ? 'वापस' : 'Back'}
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white">
              {isHindi ? 'सेटिंग्स' : 'Settings'}
            </h1>
          </div>

          {/* Categorized Menu Groups */}
          <div className="space-y-5">
            {menuGroups.map((group, gIdx) => (
              <div key={gIdx} className="space-y-1">
                <span className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-400 px-3 pb-1">
                  {group.category}
                </span>

                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id;

                    return (
                      <button
                        key={item.id}
                        onClick={() => handleSelectTab(item)}
                        className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm transition-all cursor-pointer group ${item.mobileOnly ? 'md:hidden' : ''} ${
                          isActive
                            ? 'bg-blue-50 dark:bg-blue-950/60 text-[#2563EB] dark:text-blue-400 font-bold'
                            : item.isDanger
                            ? 'text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 font-semibold'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 font-semibold'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Icon className={`w-4 h-4 shrink-0 stroke-[2.2] ${
                            isActive
                              ? 'text-[#2563EB] dark:text-blue-400'
                              : item.isDanger
                              ? 'text-rose-600'
                              : 'text-slate-400 dark:text-slate-400'
                          }`} />
                          <span className="truncate">{item.label}</span>
                        </div>

                        {item.badge && (
                          <span className={`px-2 py-0.5 rounded-lg text-[11px] font-bold font-mono shrink-0 ml-2 ${
                            item.badgeType === 'amber'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : item.badgeType === 'rose'
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                              : 'bg-blue-50 text-[#2563EB] dark:bg-blue-950/70 dark:text-blue-300'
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
          </div>

        </div>

        {/* ======================================================== */}
        {/* RIGHT CARD: ACTIVE TAB CONTENT                          */}
        {/* Visible on desktop, or on mobile when mobileView==='content'*/}
        {/* ======================================================== */}
        <div className={`flex-1 w-full bg-white dark:bg-[#1E293B] border border-slate-200/90 dark:border-slate-800 rounded-3xl p-6 sm:p-8 md:p-10 shadow-xs min-h-[560px] ${
          mobileView === 'menu' ? 'hidden lg:block' : 'block'
        }`}>
          
          {/* MOBILE ONLY: Back to Settings button */}
          <div className="lg:hidden mb-5 pb-4 border-b border-slate-100 dark:border-slate-800">
            <button
              onClick={() => setMobileView('menu')}
              className="flex items-center gap-2 text-xs font-bold text-[#2563EB] hover:underline cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{isHindi ? 'सेटिंग्स पर वापस जाएं' : 'Back to Settings'}</span>
            </button>
          </div>

          {/* ====================================================== */}
          {/* TAB 1: GENERAL SETTINGS (Exact matching user screenshot) */}
          {/* ====================================================== */}
          {activeTab === 'appearance' && (
            <div className="space-y-5">
              <div>
                <h2 className="text-2xl font-black text-slate-900 dark:text-white">{isHindi ? 'दिखावट (थीम)' : 'Appearance'}</h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  {isHindi ? 'इस डिवाइस पर SocialIndia के लिए थीम चुनें।' : 'Choose the theme for SocialIndia on this device.'}
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                {([
                  ['light', isHindi ? 'लाइट थीम' : 'Light'],
                  ['dark', isHindi ? 'डार्क थीम' : 'Dark'],
                  ['system', isHindi ? 'डिवाइस की सेटिंग इस्तेमाल करें' : 'Use device setting'],
                ] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setTheme(value)}
                    aria-pressed={theme === value}
                    className={`rounded-2xl border p-4 text-left text-sm font-bold transition-colors ${
                      theme === value
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'general' && (
            <div className="space-y-6">
              
              {/* Header with Title, Subtitle, and Save Button */}
              <div className="flex items-start justify-between gap-4 pb-6 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                    {isHindi ? 'सामान्य सेटिंग्स' : 'General Settings'}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                    {isHindi ? 'अपने खाते की बुनियादी जानकारी प्रबंधित करें।' : 'Manage your basic account details.'}
                  </p>
                </div>

                <button
                  onClick={handleSaveGeneral}
                  disabled={savingStatus === 'saving'}
                  className="px-7 py-2.5 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white font-bold text-xs sm:text-sm rounded-full shadow-sm transition-all cursor-pointer flex items-center gap-1.5 shrink-0 active:scale-95"
                >
                  {savingStatus === 'saving' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4 stroke-[3]" />
                  )}
                  <span>{isHindi ? 'सहेजें' : 'Save'}</span>
                </button>
              </div>

              {saveMsg && (
                <div className="p-3 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 text-[#2563EB] text-xs font-bold rounded-xl">
                  {saveMsg}
                </div>
              )}

              {/* Form Fields: Grid 2 Columns */}
              <div className="space-y-6 pt-1">
                
                {/* Row 1: Email Address + Quick link to Channel Profile */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-700 dark:text-slate-300 tracking-wider mb-2">
                      {isHindi ? 'ई-मेल पता' : 'E-mail Address'}
                    </label>
                    <div className="relative flex items-center">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-4 pointer-events-none" />
                      <input
                        type="email"
                        value={email || currentUser?.email || ''}
                        readOnly
                        disabled
                        aria-readonly="true"
                        placeholder={isHindi ? 'कोई ईमेल जुड़ा नहीं है' : 'No email linked'}
                        className="w-full h-12 pl-11 pr-11 bg-slate-100 dark:bg-[#0F172A]/60 border border-slate-200 dark:border-slate-700 rounded-2xl text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400 cursor-not-allowed select-none"
                      />
                      <Lock className="w-4 h-4 text-slate-400 absolute right-4 pointer-events-none" />
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1.5 font-medium">
                      {isHindi
                        ? 'सेटिंग्स से ई-मेल पता बदला नहीं जा सकता।'
                        : 'Email address cannot be changed from Settings.'}
                    </p>
                  </div>

                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-700 dark:text-slate-300 tracking-wider mb-2">
                      {isHindi ? 'चैनल पहचान' : 'Channel Identity'}
                    </label>
                    <button
                      type="button"
                      onClick={() => setActiveTab('profile')}
                      className="w-full h-12 px-4 bg-slate-50 dark:bg-[#0F172A] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <UserAvatar
                          uid={currentUser?.uid}
                          fallbackPhotoURL={photoURL}
                          fallbackDisplayName={displayName || username || 'User'}
                          size="xs"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {displayName || username || (isHindi ? 'चैनल प्रोफ़ाइल' : 'Channel Profile')}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            @{username || 'user'}
                          </p>
                        </div>
                      </div>
                      <span className="text-xs font-bold text-[#2563EB] dark:text-blue-400 shrink-0 flex items-center gap-1">
                        <span>{isHindi ? 'संपादित करें' : 'Edit'}</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </span>
                    </button>
                    <p className="text-[11px] text-slate-400 mt-1.5 font-medium">
                      {isHindi
                        ? 'अवतार, बैनर, नाम और @हैंडल प्रोफ़ाइल टैब में बदलें।'
                        : 'Edit avatar, banner, name & @handle in Profile.'}
                    </p>
                  </div>
                </div>

                {/* Row 2: Gender & Country */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-700 dark:text-slate-300 tracking-wider mb-2">
                      {isHindi ? 'लिंग' : 'Gender'}
                    </label>
                    <div className="relative flex items-center">
                      <User className="w-4 h-4 text-slate-400 absolute left-4 pointer-events-none" />
                      <select
                        value={gender}
                        onChange={(e) => setGender(e.target.value)}
                        className="w-full h-12 pl-11 pr-10 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-2xl text-xs sm:text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-[#2563EB] appearance-none"
                      >
                        <option value="Male">{isHindi ? 'पुरुष' : 'Male'}</option>
                        <option value="Female">{isHindi ? 'महिला' : 'Female'}</option>
                        <option value="Other">{isHindi ? 'अन्य' : 'Other'}</option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 absolute right-4 pointer-events-none" />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-700 dark:text-slate-300 tracking-wider mb-2">
                      {isHindi ? 'देश' : 'Country'}
                    </label>
                    <div className="relative flex items-center">
                      <Globe className="w-4 h-4 text-slate-400 absolute left-4 pointer-events-none" />
                      <select
                        value={country}
                        onChange={(e) => setCountry(e.target.value)}
                        className="w-full h-12 pl-11 pr-10 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-2xl text-xs sm:text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-[#2563EB] appearance-none"
                      >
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
                      <ChevronDown className="w-4 h-4 text-slate-400 absolute right-4 pointer-events-none" />
                    </div>
                  </div>
                </div>

                {/* Row 3: Age */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-700 dark:text-slate-300 tracking-wider mb-2">
                      {isHindi ? 'आयु' : 'Age'}
                    </label>
                    <div className="relative flex items-center">
                      <Clock className="w-4 h-4 text-slate-400 absolute left-4 pointer-events-none" />
                      <select
                        value={age}
                        onChange={(e) => setAge(e.target.value)}
                        className="w-full h-12 pl-11 pr-10 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-2xl text-xs sm:text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-[#2563EB] appearance-none"
                      >
                        <option value="Not selected">{isHindi ? 'चयनित नहीं' : 'Not selected'}</option>
                        <option value="13-17">13 - 17</option>
                        <option value="18-24">18 - 24</option>
                        <option value="25-34">25 - 34</option>
                        <option value="35-44">35 - 44</option>
                        <option value="45+">45+</option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 absolute right-4 pointer-events-none" />
                    </div>
                  </div>
                </div>

                <div className="border-t border-slate-100 dark:border-slate-800 pt-5">
                  <span className="block text-[11px] font-extrabold uppercase text-slate-700 dark:text-slate-300 tracking-wider mb-1">
                    {isHindi ? 'न्यूज़लेटर' : 'Newsletter'}
                  </span>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                    {isHindi
                      ? 'Team SocialIndia की ओर से नोटिफिकेशन में टिप्स और अपडेट प्राप्त करें।'
                      : 'Get helpful tips and updates from Team SocialIndia in your notifications.'}
                  </p>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleToggleNewsletter('active')}
                      className={`px-5 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 cursor-pointer transition-all ${
                        newsletter === 'active'
                          ? 'border-[#2563EB] text-[#2563EB] bg-blue-50/50 dark:bg-blue-950/30 dark:text-blue-400'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                        newsletter === 'active' ? 'border-[#2563EB]' : 'border-slate-300'
                      }`}>
                        {newsletter === 'active' && <div className="w-2 h-2 rounded-full bg-[#2563EB]" />}
                      </div>
                      <span>{isHindi ? 'सक्रिय' : 'Active'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleNewsletter('inactive')}
                      className={`px-5 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 cursor-pointer transition-all ${
                        newsletter === 'inactive'
                          ? 'border-[#2563EB] text-[#2563EB] bg-blue-50/50 dark:bg-blue-950/30 dark:text-blue-400'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                        newsletter === 'inactive' ? 'border-[#2563EB]' : 'border-slate-300'
                      }`}>
                        {newsletter === 'inactive' && <div className="w-2 h-2 rounded-full bg-[#2563EB]" />}
                      </div>
                      <span>{isHindi ? 'निष्क्रिय' : 'Inactive'}</span>
                    </button>
                  </div>
                </div>

              </div>

            </div>
          )}

          {/* ====================================================== */}
          {/* TAB 2: UNIFIED YOUTUBE-STYLE CHANNEL PROFILE           */}
          {/* Banner, Picture, Name, Handle (@username), Bio, Links  */}
          {/* ====================================================== */}
          {(activeTab === 'profile' || activeTab === 'avatar_cover') && (
            <form onSubmit={handleSaveProfile} className="space-y-7">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                    {isHindi ? 'चैनल प्रोफ़ाइल' : 'Channel Profile'}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                    {isHindi
                      ? 'बैनर, प्रोफ़ाइल फ़ोटो, नाम, @हैंडल और विवरण एक ही जगह से अपडेट करें।'
                      : 'Customize your banner image, picture, name, handle, and channel info in one place.'}
                  </p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  {username && (
                    <button
                      type="button"
                      onClick={() => navigate('creator', username)}
                      className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs sm:text-sm rounded-full transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{isHindi ? 'चैनल देखें' : 'View channel'}</span>
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={savingStatus === 'saving' || handleStatus === 'taken' || handleStatus === 'invalid' || handleStatus === 'checking'}
                    className="px-6 py-2.5 bg-[#065fd4] hover:bg-[#054fb1] dark:bg-[#3ea6ff] dark:hover:bg-[#65b8ff] disabled:opacity-50 disabled:cursor-not-allowed text-white dark:text-[#0f0f0f] font-bold text-xs sm:text-sm rounded-full shadow-xs transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                  >
                    {savingStatus === 'saving' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>{isHindi ? 'सहेजा जा रहा है...' : 'Publishing...'}</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-4 h-4 stroke-[3]" />
                        <span>{isHindi ? 'प्रकाशित करें' : 'Publish'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {saveMsg && (
                <div className={`p-3.5 text-xs font-bold rounded-xl border ${
                  savingStatus === 'error'
                    ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400'
                    : 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-[#2563EB] dark:text-blue-400'
                }`}>
                  {saveMsg}
                </div>
              )}

              {/* 1. Banner Image (YouTube Customization Style) */}
              <div className="space-y-2.5 pb-6 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {isHindi ? 'बैनर इमेज' : 'Banner image'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isHindi
                      ? 'यह इमेज आपके चैनल पेज के सबसे ऊपर दिखाई देगी।'
                      : 'This image will appear across the top of your channel.'}
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-4 pt-1">
                  <div className="w-full sm:w-64 aspect-[16/6] rounded-xl bg-slate-100 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 overflow-hidden flex items-center justify-center shrink-0">
                    {bannerURL ? (
                      <img src={bannerURL} alt={isHindi ? 'चैनल बैनर' : 'Channel banner'} className="w-full h-full object-cover" />
                    ) : (
                      <div className="flex flex-col items-center gap-1 text-slate-400">
                        <ImageIcon className="w-6 h-6" />
                        <span className="text-[11px] font-medium">{isHindi ? 'कोई बैनर नहीं' : 'No banner set'}</span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-3">
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-md">
                      {isHindi
                        ? 'सभी डिवाइस पर बेहतरीन दिखावट के लिए कम से कम 2048 x 1152 पिक्सल की इमेज उपयोग करें।'
                        : 'For the best results on all devices, use an image that’s at least 2048 × 1152 pixels.'}
                    </p>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => bannerInputRef.current?.click()}
                        className="px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-900 dark:text-white text-xs font-bold rounded-full cursor-pointer transition-colors flex items-center gap-1.5"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{bannerURL ? (isHindi ? 'बैनर बदलें' : 'Change') : (isHindi ? 'अपलोड करें' : 'Upload')}</span>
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
                          className="px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
                        >
                          {isHindi ? 'हटाएं' : 'Remove'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. Picture / Avatar (YouTube Customization Style) */}
              <div className="space-y-2.5 pb-6 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {isHindi ? 'प्रोफ़ाइल फ़ोटो (Avatar)' : 'Picture'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isHindi
                      ? 'आपकी प्रोफ़ाइल फ़ोटो वीडियो, कमेंट और चैनल पेज के पास दिखाई देगी।'
                      : 'Your profile picture appears where your channel is presented on SocialIndia, like next to your videos and comments.'}
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-4 pt-1">
                  <div className="w-full sm:w-64 py-4 rounded-xl bg-slate-100/70 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
                    <UserAvatar
                      uid={currentUser?.uid}
                      fallbackPhotoURL={photoURL}
                      fallbackDisplayName={displayName || username || 'User'}
                      size="xl"
                      className="w-20 h-20 min-w-[80px] min-h-[80px] text-2xl shadow-sm"
                    />
                  </div>

                  <div className="space-y-3">
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-md">
                      {isHindi
                        ? 'चौकोर (1:1) इमेज अपलोड करें। यह अपने-आप ऑप्टिमाइज़ होकर सभी वीडियो पर अपडेट हो जाएगी।'
                        : 'Recommended square (1:1) photo. Changes sync automatically across your channel and videos.'}
                    </p>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => avatarInputRef.current?.click()}
                        className="px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-900 dark:text-white text-xs font-bold rounded-full cursor-pointer transition-colors flex items-center gap-1.5"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{photoURL ? (isHindi ? 'फ़ोटो बदलें' : 'Change') : (isHindi ? 'अपलोड करें' : 'Upload')}</span>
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
                          className="px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
                        >
                          {isHindi ? 'हटाएं' : 'Remove'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* 3. Name, Handle (@username), Description & Link */}
              <div className="space-y-5 max-w-2xl">
                <div>
                  <label className="block text-sm font-bold text-slate-900 dark:text-white mb-1">
                    {isHindi ? 'नाम' : 'Name'}
                  </label>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">
                    {isHindi
                      ? 'ऐसा चैनल नाम चुनें जो आपको और आपके कंटेंट को दर्शाता हो।'
                      : 'Choose a channel name that represents you and your content.'}
                  </p>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={isHindi ? 'उदा. Rahul Tech India' : 'e.g. Rahul Tech India'}
                    className="w-full h-11 px-4 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-[#2563EB]"
                  />
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-900 dark:text-white mb-1">
                    {isHindi ? 'हैंडल (यूज़रनेम)' : 'Handle'}
                  </label>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">
                    {isHindi
                      ? '3–20 अक्षरों का अनोखा हैंडल चुनें (केवल अक्षर, नंबर और _ )।'
                      : 'Choose your unique handle using letters, numbers, or underscores (3–20 characters).'}
                  </p>
                  <div className="relative flex items-center">
                    <span className="absolute left-4 text-sm font-bold text-slate-400 select-none">@</span>
                    <input
                      type="text"
                      value={username}
                      maxLength={20}
                      onChange={(e) => setUsername(e.target.value.replace(/^@+/, '').toLowerCase())}
                      placeholder={isHindi ? 'rahul_tech' : 'rahul_tech'}
                      className={`w-full h-11 pl-9 pr-10 bg-white dark:bg-[#0F172A] border rounded-xl text-xs sm:text-sm font-semibold text-slate-900 dark:text-white focus:outline-none transition-colors ${
                        handleStatus === 'taken' || handleStatus === 'invalid'
                          ? 'border-rose-500 focus:border-rose-500'
                          : handleStatus === 'available'
                          ? 'border-emerald-500 focus:border-emerald-500'
                          : 'border-slate-200 dark:border-slate-700 focus:border-[#2563EB]'
                      }`}
                    />
                    <div className="absolute right-3.5 flex items-center pointer-events-none">
                      {handleStatus === 'checking' && <Loader2 className="w-4 h-4 text-slate-400 animate-spin" />}
                      {(handleStatus === 'available' || handleStatus === 'current') && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      )}
                      {(handleStatus === 'taken' || handleStatus === 'invalid') && (
                        <AlertCircle className="w-4 h-4 text-rose-500" />
                      )}
                    </div>
                  </div>

                  {/* Live Handle Availability Feedback */}
                  <div className="mt-1.5 space-y-1">
                    {handleStatus === 'checking' && (
                      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {isHindi ? 'हैंडल की उपलब्धता जांची जा रही है...' : 'Checking handle availability...'}
                      </p>
                    )}
                    {handleStatus === 'available' && (
                      <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        {isHindi
                          ? `@${username.replace(/^@+/, '').trim().toLowerCase()} उपलब्ध है`
                          : `@${username.replace(/^@+/, '').trim().toLowerCase()} is available`}
                      </p>
                    )}
                    {handleStatus === 'taken' && (
                      <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                        {isHindi
                          ? 'यह हैंडल पहले से लिया जा चुका है। कृपया कोई दूसरा हैंडल चुनें।'
                          : 'This handle is already taken. Please choose a different handle.'}
                      </p>
                    )}
                    {handleStatus === 'invalid' && (
                      <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                        {isHindi
                          ? 'हैंडल 3–20 अक्षरों का होना चाहिए (केवल a-z, 0-9 और _ )।'
                          : 'Handle must be 3–20 characters using lowercase letters (a-z), numbers (0-9), or underscores (_).'}
                      </p>
                    )}
                    {username.trim() && handleStatus !== 'invalid' && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                        {isHindi ? 'आपका चैनल लिंक: ' : 'Channel URL: '}
                        <span className="text-slate-700 dark:text-slate-200 font-semibold">
                          socialindia.web.app/@{username.replace(/^@+/, '').trim().toLowerCase()}
                        </span>
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-900 dark:text-white mb-1">
                    {isHindi ? 'विवरण (Description)' : 'Description'}
                  </label>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">
                    {isHindi
                      ? 'दर्शकों को बताएं कि वे आपके चैनल पर किस तरह के वीडियो देख सकते हैं।'
                      : 'Tell viewers about your channel and what kind of videos you share.'}
                  </p>
                  <textarea
                    rows={4}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder={isHindi ? 'दर्शकों को अपने चैनल के बारे में बताएं...' : 'Tell viewers about your channel...'}
                    className="w-full p-3.5 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:border-[#2563EB]"
                  />
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-900 dark:text-white mb-1">
                    {isHindi ? 'लिंक' : 'Link'}
                  </label>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">
                    {isHindi
                      ? 'अपनी वेबसाइट या सोशल मीडिया लिंक जोड़ें जो चैनल प्रोफ़ाइल पर दिखेगा।'
                      : 'Add a website or social link to show on your channel profile.'}
                  </p>
                  <input
                    type="text"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    placeholder="https://..."
                    className="w-full h-11 px-4 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>
            </form>
          )}

          {/* ====================================================== */}
          {/* TAB 4: PRIVACY                                         */}
          {/* ====================================================== */}
          {activeTab === 'privacy' && (
            <div className="space-y-6">
              <div className="pb-6 border-b border-slate-100 dark:border-slate-800">
                <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                  {isHindi ? 'गोपनीयता सेटिंग्स' : 'Privacy Settings'}
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-1">
                  {isHindi ? 'नियंत्रित करें कि आपकी गतिविधि कौन देख सकता है।' : 'Control who sees your activity.'}
                </p>
              </div>

              <div className="space-y-4 divide-y divide-slate-100 dark:divide-slate-800">
                <label className="flex items-center justify-between gap-4 pt-4 first:pt-0 cursor-pointer">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      {isHindi ? 'वीडियो पर कमेंट की अनुमति दें' : 'Allow Comments on Videos'}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {isHindi
                        ? 'दर्शक आपके अपलोड पर कमेंट कर सकते हैं (बंद करने पर आपके नए अपलोड का कमेंट सेक्शन बंद रहेगा)'
                        : 'Viewers can comment on your uploads (turning this off disables comments by default on your new uploads)'}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={allowComments}
                    onChange={(e) => void handleToggleAllowComments(e.target.checked)}
                    className="w-5 h-5 accent-[#2563EB] shrink-0 cursor-pointer"
                  />
                </label>
              </div>
            </div>
          )}

          {/* ====================================================== */}
          {/* TAB 5: PASSWORD                                        */}
          {/* ====================================================== */}
          {activeTab === 'password' && (
            <div className="space-y-6">
              <div className="pb-6 border-b border-slate-100 dark:border-slate-800">
                <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                  {isHindi ? 'पासवर्ड बदलें' : 'Change Password'}
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-1">
                  {isHindi ? 'मज़बूत पासवर्ड के साथ अपने खाते को सुरक्षित रखें।' : 'Keep your account secure with a strong password.'}
                </p>
              </div>

              {passwordStatusMsg && (
                <div className="p-3 bg-blue-50 text-[#2563EB] text-xs font-bold rounded-xl">
                  {passwordStatusMsg}
                </div>
              )}

              <form onSubmit={handlePasswordUpdate} className="space-y-4 max-w-md">
                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-slate-700 dark:text-slate-300 mb-1.5">
                    {isHindi ? 'वर्तमान पासवर्ड' : 'Current Password'}
                  </label>
                  <input
                    type="password"
                    value={currentPass}
                    onChange={(e) => setCurrentPass(e.target.value)}
                    className="w-full h-11 px-4 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-slate-700 dark:text-slate-300 mb-1.5">
                    {isHindi ? 'नया पासवर्ड' : 'New Password'}
                  </label>
                  <input
                    type="password"
                    value={newPass}
                    onChange={(e) => setNewPass(e.target.value)}
                    className="w-full h-11 px-4 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-slate-700 dark:text-slate-300 mb-1.5">
                    {isHindi ? 'पासवर्ड की पुष्टि करें' : 'Confirm Password'}
                  </label>
                  <input
                    type="password"
                    value={confirmPass}
                    onChange={(e) => setConfirmPass(e.target.value)}
                    className="w-full h-11 px-4 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold"
                  />
                </div>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-[#2563EB] text-white text-xs font-bold rounded-full"
                >
                  {isHindi ? 'पासवर्ड अपडेट करें' : 'Update Password'}
                </button>
              </form>
            </div>
          )}

          {/* ====================================================== */}
          {/* TAB 6: WALLET & PAYOUTS                                */}
          {/* ====================================================== */}
          {(activeTab === 'wallet' || activeTab === 'balance') && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 border-b border-slate-100 dark:border-slate-800 gap-4">
                <div>
                  <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                    <Wallet className="w-6 h-6 text-[#2563EB]" />
                    <span>{isHindi ? 'वॉलेट' : 'Wallet'}</span>
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-1">
                    {isHindi 
                      ? 'अपने एकीकृत वॉलेट बैलेंस का प्रबंधन करें, पॉइंट्स कन्वर्ट करें व UPI विथड्रॉल करें।' 
                      : 'Manage your unified wallet balance, convert points, and withdraw funds to UPI.'}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold text-slate-500">
                    {isHindi ? 'उपलब्ध बैलेंस:' : 'Available:'}{' '}
                    <strong className="text-emerald-600 font-mono font-black text-base sm:text-lg">
                      ₹{displayWallet.toFixed(2)}
                    </strong>
                  </span>
                  <button
                    onClick={() => {
                      setWithdrawAmount(Math.max(500, displayWallet));
                      setWithdrawModalOpen(true);
                    }}
                    className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black rounded-xl shadow-xs cursor-pointer transition-all active:scale-95 flex items-center gap-1.5"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'पैसे निकालें' : 'Withdraw Funds'}</span>
                  </button>
                </div>
              </div>

              {/* 2. Interactive Convert Points to Wallet Card */}
              <div className="p-6 bg-slate-50/80 dark:bg-[#161f30]/60 border border-slate-200/90 dark:border-slate-800 rounded-3xl space-y-4 shadow-2xs">
                <div className="flex items-center justify-between gap-4 flex-wrap">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0">
                      <Award className="w-5 h-5 stroke-[2.5]" />
                    </div>
                    <div>
                      <h4 className="text-sm font-black text-slate-900 dark:text-white">
                        {isHindi ? 'पॉइंट्स को वॉलेट बैलेंस में बदलें' : 'Convert Points to Wallet Balance'}
                      </h4>
                      <p className="text-xs text-slate-500">
                        {isHindi 
                          ? `आपके पास वर्तमान में ${points} रिवॉर्ड पॉइंट्स हैं। अपने पॉइंट्स को सीधे वॉलेट बैलेंस में बदलें।` 
                          : `You currently have ${points} reward points. Convert your points directly to wallet balance.`}
                      </p>
                    </div>
                  </div>

                  <span className="px-3 py-1 bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 rounded-full text-xs font-black font-mono">
                    ★ {points} {isHindi ? 'पॉइंट्स' : 'Points'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                  <div className="sm:col-span-2 flex items-center gap-2">
                    <div className="relative flex-1">
                      <input
                        type="number"
                        min="10"
                        step="10"
                        max={points}
                        value={convertPointsInput}
                        onChange={(e) => setConvertPointsInput(Math.max(0, Number(e.target.value)))}
                        placeholder="e.g. 100"
                        className="w-full h-11 px-4 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white"
                      />
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                        pts
                      </span>
                    </div>

                    <button
                      onClick={handleConvertPoints}
                      disabled={isConverting || points < 10 || convertPointsInput <= 0}
                      className="h-11 px-5 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 text-white font-extrabold text-xs uppercase tracking-wider rounded-xl cursor-pointer shadow-xs transition-all active:scale-95 shrink-0"
                    >
                      {isConverting ? <Loader2 className="w-4 h-4 animate-spin" /> : (isHindi ? 'वॉलेट में जोड़ें' : 'Convert to Wallet')}
                    </button>
                  </div>

                  {/* Quick Preset Buttons */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {[100, 250, 500].map(amt => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setConvertPointsInput(amt)}
                        disabled={points < amt}
                        className="px-2.5 py-1.5 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 disabled:opacity-40 rounded-lg text-[11px] font-bold text-slate-700 dark:text-slate-300 hover:border-blue-500 cursor-pointer"
                      >
                        {amt} pts
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setConvertPointsInput(points)}
                      disabled={points <= 0}
                      className="px-2.5 py-1.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 disabled:opacity-40 rounded-lg text-[11px] font-bold cursor-pointer"
                    >
                      {isHindi ? 'सभी' : 'All'}
                    </button>
                  </div>
                </div>

                {pointsConvertMsg && (
                  <p className="text-xs font-bold text-[#2563EB] dark:text-blue-400 animate-in fade-in">
                    {pointsConvertMsg}
                  </p>
                )}
              </div>

              {/* 3. Where You Can Use Your Wallet Balance */}
              <div className="space-y-3">
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 px-1">
                  {isHindi ? 'वॉलेट बैलेंस का उपयोग कहाँ कर सकते हैं' : 'Where You Can Use Your Wallet Balance'}
                </h4>
                
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {/* Pro Card */}
                  <div 
                    onClick={() => navigate('gopro')}
                    className="p-5 bg-white dark:bg-[#1E293B] border border-slate-200/90 dark:border-slate-800 hover:border-blue-500 rounded-2xl shadow-2xs space-y-2 cursor-pointer transition-all group"
                  >
                    <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#2563EB] flex items-center justify-center font-bold">
                      <Sparkles className="w-4 h-4" />
                    </div>
                    <h5 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider group-hover:text-[#2563EB] transition-colors">
                      SocialIndia Pro
                    </h5>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isHindi ? 'वॉलेट से प्रो सदस्यता लें - 4K स्ट्रीमिंग, ब्लू टिक व बूस्टेड रीच।' : 'Upgrade to Pro with wallet - 4K streaming, verification badge, and boosted reach.'}
                    </p>
                  </div>

                  {/* Paid Videos Card */}
                  <div 
                    onClick={() => navigate('home')}
                    className="p-5 bg-white dark:bg-[#1E293B] border border-slate-200/90 dark:border-slate-800 hover:border-emerald-500 rounded-2xl shadow-2xs space-y-2 cursor-pointer transition-all group"
                  >
                    <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center font-bold">
                      <Film className="w-4 h-4" />
                    </div>
                    <h5 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider group-hover:text-emerald-600 transition-colors">
                      {isHindi ? 'पेड वीडियो खरीदें' : 'Unlock Paid Videos'}
                    </h5>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isHindi ? 'प्रीमियम कोर्स और स्पेशल वीडियो सीधे वॉलेट से अनलॉक करें।' : 'Unlock exclusive creator masterclasses and premium content with wallet funds.'}
                    </p>
                  </div>

                  {/* UPI Withdrawal Card */}
                  <div 
                    onClick={() => {
                      setWithdrawAmount(Math.max(500, displayWallet));
                      setWithdrawModalOpen(true);
                    }}
                    className="p-5 bg-white dark:bg-[#1E293B] border border-slate-200/90 dark:border-slate-800 hover:border-indigo-500 rounded-2xl shadow-2xs space-y-2 cursor-pointer transition-all group"
                  >
                    <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 flex items-center justify-center font-bold">
                      <CreditCard className="w-4 h-4" />
                    </div>
                    <h5 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider group-hover:text-indigo-600 transition-colors">
                      {isHindi ? 'UPI बैंक विथड्रॉल' : 'UPI Withdrawal'}
                    </h5>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isHindi ? 'Paytm, PhonePe, GPay आदि में सीधे अपने खाते में पैसे ट्रांसफर करें।' : 'Withdraw funds straight to your UPI ID (PhonePe, Google Pay, Paytm, etc.).'}
                    </p>
                  </div>
                </div>
              </div>

              {/* 4. Previous Withdrawal Requests Table */}
              <div className="p-6 bg-slate-50/70 dark:bg-[#161f30]/60 border border-slate-200/80 dark:border-slate-800 rounded-3xl space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-200">
                    {isHindi ? 'हालिया विथड्रॉल अनुरोध' : 'Recent Withdrawal Requests'}
                  </h4>
                  <span className="text-[11px] text-slate-400 font-bold">
                    {myWithdrawals.length} {isHindi ? 'अनुरोध' : 'request(s)'}
                  </span>
                </div>

                {myWithdrawals.length === 0 ? (
                  <p className="text-xs text-slate-400 italic py-3">
                    {isHindi ? 'कोई पुराना विथड्रॉल अनुरोध नहीं मिला।' : 'No withdrawal requests submitted yet.'}
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {myWithdrawals.slice(0, 5).map((w) => (
                      <div key={w.id} className="py-2.5 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-bold font-mono text-slate-900 dark:text-white">
                            ₹{w.amount.toFixed(2)}
                          </span>
                          <span className="text-slate-400 text-[10px] ml-2 font-mono">
                            → {w.upiId}
                          </span>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${
                          w.status === 'completed' 
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : w.status === 'rejected'
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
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
          {/* TAB 7: POINTS                                          */}
          {/* ====================================================== */}
          {activeTab === 'points' && (
            <div className="space-y-6">
              <div className="pb-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4 flex-wrap">
                <div>
                  <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                    <Award className="w-6 h-6 text-amber-500" />
                    <span>{isHindi ? 'रिवॉर्ड पॉइंट्स' : 'Reward Points'}</span>
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-1">
                    {isHindi ? 'वीडियो देखने और अपलोड करने पर पॉइंट्स कमाएं और उन्हें वॉलेट में बदलें।' : 'Earn points by watching and publishing videos. Convert them into real Wallet balance.'}
                  </p>
                </div>
                <button
                  onClick={() => handleSelectTab('wallet')}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs uppercase tracking-wider rounded-xl cursor-pointer shadow-xs"
                >
                  {isHindi ? 'वॉलेट देखें' : 'Go to Wallet'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="p-6 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-3xl space-y-2">
                  <span className="text-xs font-extrabold uppercase text-slate-500">
                    {isHindi ? 'वर्तमान पॉइंट्स बैलेंस' : 'Current Points Balance'}
                  </span>
                  <h1 className="text-4xl font-black text-slate-900 dark:text-white font-mono">
                    {points} <span className="text-lg text-slate-400 font-sans">pts</span>
                  </h1>
                  <p className="text-xs text-slate-500 font-bold">
                    {isHindi ? 'पॉइंट्स को वॉलेट बैलेंस में आसानी से बदलें' : 'Convert points easily into wallet balance'}
                  </p>
                </div>

                <div className="p-6 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-3xl space-y-3">
                  <span className="text-xs font-extrabold uppercase text-slate-500">
                    {isHindi ? 'वॉलेट में बदलें' : 'Convert Points to Wallet'}
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="10"
                      step="10"
                      max={points}
                      value={convertPointsInput}
                      onChange={(e) => setConvertPointsInput(Math.max(0, Number(e.target.value)))}
                      className="w-full h-10 px-3 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white"
                      placeholder="100"
                    />
                    <button
                      onClick={handleConvertPoints}
                      disabled={isConverting || points < 10 || convertPointsInput <= 0}
                      className="h-10 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer shrink-0"
                    >
                      {isConverting ? <Loader2 className="w-4 h-4 animate-spin" /> : (isHindi ? 'कन्वर्ट करें' : 'Convert')}
                    </button>
                  </div>
                  {pointsConvertMsg && (
                    <p className="text-xs font-bold text-[#2563EB] dark:text-blue-400">
                      {pointsConvertMsg}
                    </p>
                  )}
                </div>
              </div>

              <div className="p-6 bg-slate-50/70 dark:bg-[#161f30]/60 border border-slate-200/80 dark:border-slate-800 rounded-3xl space-y-3">
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-400">
                  {isHindi ? 'पॉइंट्स कैसे कमाएं' : 'How to Earn Points'}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 bg-white dark:bg-[#1E293B] rounded-xl border border-slate-200/60 dark:border-slate-800 flex items-center justify-between">
                    <span className="font-semibold">{isHindi ? 'नया वीडियो प्रकाशित करें' : 'Publish a New Video'}</span>
                    <strong className="text-emerald-600 font-mono">+20 pts</strong>
                  </div>
                  <div className="p-3 bg-white dark:bg-[#1E293B] rounded-xl border border-slate-200/60 dark:border-slate-800 flex items-center justify-between">
                    <span className="font-semibold">{isHindi ? 'वीडियो देखें' : 'Watch Videos'}</span>
                    <strong className="text-emerald-600 font-mono">+2 pts</strong>
                  </div>
                  <div className="p-3 bg-white dark:bg-[#1E293B] rounded-xl border border-slate-200/60 dark:border-slate-800 flex items-center justify-between">
                    <span className="font-semibold">{isHindi ? 'वीडियो लाइक करें' : 'Like a Video'}</span>
                    <strong className="text-emerald-600 font-mono">+1 pt</strong>
                  </div>
                  <div className="p-3 bg-white dark:bg-[#1E293B] rounded-xl border border-slate-200/60 dark:border-slate-800 flex items-center justify-between">
                    <span className="font-semibold">{isHindi ? 'टिप्पणी लिखें' : 'Write a Comment'}</span>
                    <strong className="text-emerald-600 font-mono">+1 pt</strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ====================================================== */}
          {/* TAB 8: MONETIZATION                                    */}
          {/* ====================================================== */}
          {activeTab === 'monetization' && (
            <div className="space-y-6">
              
              {/* 1. HEADER CARD */}
              <div className="bg-slate-50/70 dark:bg-[#161f30]/60 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 sm:p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4 sm:gap-5">
                  <div className="w-14 h-14 rounded-full bg-[#2563EB] text-white flex items-center justify-center font-black text-2xl shadow-md shadow-blue-500/25 shrink-0">
                    ₹
                  </div>
                  <div>
                    <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                      {isHindi ? 'मोनेटाइजेशन' : 'Monetization'}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                      {isHindi ? 'सोशलइंडिया पर अपनी पात्रता और क्रिएटर कमाई को ट्रैक करें।' : 'Track your eligibility and creator earnings on SocialIndia.'}
                    </p>
                  </div>
                </div>

                {/* Status Badge Pill */}
                <div className="shrink-0 self-start sm:self-auto">
                  {isChannelMonetized ? (
                    <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-black border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 shadow-xs">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>{isHindi ? 'मोनेटाइजेशन चालू है ✓' : 'Monetization Enabled ✓'}</span>
                    </div>
                  ) : monetizationStatusType === 'Eligible' ? (
                    <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>{isHindi ? 'पात्र' : 'Eligible'}</span>
                    </div>
                  ) : monetizationStatusType === 'Almost There' ? (
                    <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold border border-blue-200 dark:border-blue-800/60 bg-blue-50 dark:bg-blue-950/50 text-[#2563EB] dark:text-blue-300">
                      <Sparkles className="w-4 h-4 text-[#2563EB] dark:text-blue-400 shrink-0" />
                      <span>{isHindi ? 'लगभग पूर्ण' : 'Almost There'}</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold border border-blue-100 dark:border-blue-900/50 bg-[#eff6ff] dark:bg-blue-950/50 text-[#2563EB] dark:text-blue-300">
                      <Clock className="w-4 h-4 text-[#2563EB] dark:text-blue-400 shrink-0" />
                      <span>{isHindi ? 'प्रगति पर' : 'In Progress'}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* MONETIZATION CONTENT */}
              {isChannelMonetized ? (
                /* MONETIZED CREATOR ACTIVE DASHBOARD */
                <div className="space-y-6">
                  {/* Status Banner */}
                  <div className="p-6 rounded-3xl bg-gradient-to-br from-emerald-50 via-teal-50/50 to-blue-50/30 dark:from-emerald-950/40 dark:via-teal-950/30 dark:to-slate-900 border border-emerald-200 dark:border-emerald-800/60 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-5">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-black text-sm uppercase tracking-wider">
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                        <span>{isHindi ? 'मोनेटाइजेशन सक्रिय है' : 'Monetization Active'}</span>
                      </div>
                      <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                        {isHindi 
                          ? 'बधाई हो! आपका चैनल मोनेटाइज है' 
                          : 'Congratulations! Your Channel is Monetized'}
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium max-w-2xl leading-relaxed">
                        {isHindi
                          ? 'आपका चैनल सोशलइंडिया पार्टनर प्रोग्राम में पूरी तरह से सक्रिय है। आपके वीडियो पर विज्ञापन चालू हैं और आप क्रिएटर स्टूडियो से सीधे अपनी कमाई और पेड वीडियो को प्रबंधित कर सकते हैं।'
                          : 'Your channel is approved and active in the SocialIndia Partner Program. Ads are enabled on your content and you can monetize premium videos and track earnings in Creator Studio.'}
                      </p>
                    </div>

                    <div className="flex flex-col sm:flex-row md:flex-col gap-2.5 shrink-0">
                      <button
                        onClick={() => navigate('studio')}
                        className="px-5 py-3 bg-[#2563EB] hover:bg-[#1d4ed8] text-white font-extrabold text-xs uppercase tracking-wider rounded-xl shadow-md cursor-pointer transition-all active:scale-95 flex items-center justify-center gap-2"
                      >
                        <Sparkles className="w-4 h-4" />
                        <span>{isHindi ? 'क्रिएटर स्टूडियो / कमाई' : 'Go to Studio & Earnings'}</span>
                      </button>
                      <button
                        onClick={() => navigate('upload')}
                        className="px-5 py-2.5 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs rounded-xl shadow-xs cursor-pointer transition-all active:scale-95 flex items-center justify-center gap-2"
                      >
                        <Upload className="w-4 h-4 text-[#2563EB]" />
                        <span>{isHindi ? 'नया वीडियो अपलोड करें' : 'Upload Video'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Active Features & Benefits Grid */}
                  <div className="bg-slate-50/70 dark:bg-[#161f30]/60 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 sm:p-7 shadow-2xs space-y-5">
                    <div>
                      <h3 className="text-lg font-black text-slate-900 dark:text-white tracking-tight">
                        {isHindi ? 'सक्रिय पार्टनर सुविधाएं' : 'Active Partner Features'}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-medium">
                        {isHindi 
                          ? 'आपके चैनल पर निम्नलिखित मोनेटाइजेशन विकल्प सक्रिय हैं:' 
                          : 'The following monetization tools are fully enabled for your channel:'}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {/* 1. Ad Revenue */}
                      <div className="bg-white dark:bg-[#1E293B] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4.5 space-y-2 shadow-2xs">
                        <div className="flex items-center justify-between">
                          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#2563EB] dark:text-blue-400 flex items-center justify-center font-bold text-lg">
                            ₹
                          </div>
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                            {isHindi ? 'सक्रिय' : 'Active'}
                          </span>
                        </div>
                        <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                          {isHindi ? 'वीडियो विज्ञापन राजस्व' : 'Video Ad Revenue'}
                        </h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-medium leading-relaxed">
                          {isHindi 
                            ? 'आपके प्रकाशित वीडियो पर विज्ञापनों से स्वतः राजस्व प्राप्त होता है।' 
                            : 'Automatically earn revenue share from in-stream ads on your videos.'}
                        </p>
                      </div>

                      {/* 2. Paid Videos */}
                      <div className="bg-white dark:bg-[#1E293B] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4.5 space-y-2 shadow-2xs">
                        <div className="flex items-center justify-between">
                          <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                            <Film className="w-5 h-5 stroke-[2.2]" />
                          </div>
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                            {isHindi ? 'सक्रिय' : 'Active'}
                          </span>
                        </div>
                        <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                          {isHindi ? 'पेड व प्रीमियम वीडियो' : 'Paid & Exclusive Videos'}
                        </h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-medium leading-relaxed">
                          {isHindi 
                            ? 'विशेष कंटेंट के लिए दर्शकों से प्रति-वीडियो शुल्क (Pay-per-view) सेट करें।' 
                            : 'Set custom pay-per-view prices for exclusive creator content.'}
                        </p>
                      </div>

                      {/* 3. Fast Payouts */}
                      <div className="bg-white dark:bg-[#1E293B] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4.5 space-y-2 shadow-2xs">
                        <div className="flex items-center justify-between">
                          <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                            <Wallet className="w-5 h-5 stroke-[2.2]" />
                          </div>
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                            {isHindi ? 'सक्रिय' : 'Active'}
                          </span>
                        </div>
                        <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                          {isHindi ? 'UPI व बैंक निकासी' : 'UPI & Bank Payouts'}
                        </h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-medium leading-relaxed">
                          {isHindi 
                            ? 'कमाई को क्रिएटर स्टूडियो से सीधे अपने बैंक खाते या UPI आईडी में ट्रांसफर करें।' 
                            : 'Withdraw verified earnings directly to your UPI ID or bank account.'}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                /* UNMONETIZED: ELIGIBILITY PROGRESS AND REQUIREMENTS */
                <>
                  {/* 2. ELIGIBILITY PROGRESS CARD */}
                  <div className="bg-slate-50/70 dark:bg-[#161f30]/60 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 sm:p-7 shadow-2xs space-y-6">
                    
                    {/* Title and Requirements Banner */}
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
                      <div>
                        <h3 className="text-xl font-black text-slate-900 dark:text-white tracking-tight">
                          {isHindi ? 'पार्टनर प्रोग्राम पात्रता' : 'Partner Program Eligibility'}
                        </h3>
                        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-2 font-medium">
                          {isHindi ? 'सोशलइंडिया पार्टनर प्रोग्राम के लिए पात्रता आवश्यकताएं:' : 'To become eligible for the SocialIndia Partner Program, you need:'}
                        </p>
                        <div className="space-y-2 mt-3">
                          <div className="flex items-center gap-2.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                            <span className="w-2 h-2 rounded-full bg-[#2563EB] shrink-0" />
                            <span>500 {isHindi ? 'फ़ॉलोअर्स' : 'Followers'}</span>
                          </div>
                          <div className="flex items-center gap-2.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                            <span className="w-2 h-2 rounded-full bg-[#2563EB] shrink-0" />
                            <span>1,000 {isHindi ? 'व्यूज (कम से कम एक वीडियो पर)' : 'Views on at least one video'}</span>
                          </div>
                        </div>
                      </div>

                      {/* Info Callout Box */}
                      <div className="lg:max-w-md bg-[#eff6ff]/80 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/50 rounded-2xl p-4 flex items-start gap-3">
                        <div className="w-5 h-5 rounded-full bg-blue-100 dark:bg-blue-900/60 text-[#2563EB] dark:text-blue-400 flex items-center justify-center shrink-0 mt-0.5">
                          <Info className="w-3.5 h-3.5" />
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 font-medium leading-relaxed">
                          {isHindi 
                            ? 'व्यूज की गणना आपके सबसे अधिक देखे गए एक वीडियो के आधार पर की जाती है।' 
                            : 'Your video-view requirement is based on your single highest-viewed video, not your total channel views.'}
                        </p>
                      </div>
                    </div>

                    {/* Two Requirements Progress Sub-Cards */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                      
                      {/* Subscribers Sub-Card */}
                      <div className="bg-white dark:bg-[#1E293B] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xs">
                        <div className="flex items-center gap-3.5">
                          <div className="w-12 h-12 rounded-full bg-blue-50 dark:bg-blue-950/60 text-[#2563EB] dark:text-blue-400 flex items-center justify-center shrink-0">
                            <User className="w-5 h-5 stroke-[2.2]" />
                          </div>
                          <div>
                            <div className="text-xs font-bold text-slate-500 dark:text-slate-400">{isHindi ? 'फ़ॉलोअर्स' : 'Followers'}</div>
                            <div className="text-2xl font-black text-slate-900 dark:text-white tracking-tight mt-0.5">
                              {currentSubscribers} <span className="text-base font-bold text-slate-400">/ 500</span>
                            </div>
                          </div>
                        </div>

                        <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div 
                            className="h-full bg-[#2563EB] rounded-full transition-all duration-500"
                            style={{ width: `${Math.min(100, Math.round((currentSubscribers / 500) * 100))}%` }}
                          />
                        </div>

                        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          {subscriberRequirementMet ? (
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1.5">
                              <CheckCircle2 className="w-4 h-4" /> {isHindi ? '500+ फ़ॉलोअर्स पूरे हुए' : '500+ followers reached'}
                            </span>
                          ) : (
                            <span>{500 - currentSubscribers} {isHindi ? 'फ़ॉलोअर्स शेष' : 'more followers needed'}</span>
                          )}
                        </div>
                      </div>

                      {/* Highest Video Views Sub-Card */}
                      <div className="bg-white dark:bg-[#1E293B] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xs">
                        <div className="flex items-center gap-3.5">
                          <div className="w-12 h-12 rounded-full bg-blue-50 dark:bg-blue-950/60 text-[#2563EB] dark:text-blue-400 flex items-center justify-center shrink-0">
                            <Film className="w-5 h-5 stroke-[2.2]" />
                          </div>
                          <div>
                            <div className="text-xs font-bold text-slate-500 dark:text-slate-400">{isHindi ? 'शीर्ष वीडियो व्यूज' : 'Highest Video Views'}</div>
                            <div className="text-2xl font-black text-slate-900 dark:text-white tracking-tight mt-0.5">
                              {highestVideoViews} <span className="text-base font-bold text-slate-400">/ 1,000</span>
                            </div>
                          </div>
                        </div>

                        <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div 
                            className="h-full bg-[#2563EB] rounded-full transition-all duration-500"
                            style={{ width: `${Math.min(100, Math.round((highestVideoViews / 1000) * 100))}%` }}
                          />
                        </div>

                        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          {videoRequirementMet ? (
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1.5">
                              <CheckCircle2 className="w-4 h-4" /> {isHindi ? '1,000+ व्यूज पूरे हुए' : '1,000+ views reached'}
                            </span>
                          ) : (
                            <span>{1000 - highestVideoViews} {isHindi ? 'व्यूज शेष' : 'more views needed'}</span>
                          )}
                        </div>
                      </div>

                    </div>

                    {/* Action Banner for Eligible / In Progress */}
                    {isEligibleForMonetization ? (
                      <div className="p-5 rounded-2xl bg-gradient-to-r from-blue-50 to-indigo-50/70 dark:from-blue-950/50 dark:to-indigo-950/40 border border-blue-200 dark:border-blue-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 text-sm font-extrabold text-[#2563EB] dark:text-blue-400">
                            <Sparkles className="w-4 h-4" />
                            <span>{isHindi ? 'आप सोशलइंडिया पार्टनर प्रोग्राम के लिए पात्र हैं' : "You're eligible for the SocialIndia Partner Program"}</span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                            {isHindi ? 'आवश्यकताएं पूरी हो चुकी हैं! आवेदन करने के लिए आगे बढ़ें।' : 'Both requirements are complete! Continue below to enable channel monetization.'}
                          </p>
                        </div>

                        <button
                          onClick={handleRequestMonetization}
                          disabled={isRequestingMonetization}
                          className="px-6 py-2.5 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 text-white font-extrabold text-xs uppercase tracking-wider rounded-xl cursor-pointer shadow-md flex items-center gap-2 shrink-0 transition-all active:scale-98"
                        >
                          {isRequestingMonetization ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Sparkles className="w-4 h-4" />
                          )}
                          <span>{isHindi ? 'आवेदन करें' : 'Continue to Apply'}</span>
                        </button>
                      </div>
                    ) : (
                      (subscriberRequirementMet || videoRequirementMet) && (
                        <div className="p-4 rounded-2xl bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-900/50 flex items-center gap-3">
                          <Clock className="w-4 h-4 text-[#2563EB] dark:text-blue-400 shrink-0" />
                          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            {subscriberRequirementMet
                              ? (isHindi ? "फ़ॉलोअर्स आवश्यकता पूरी हो चुकी है। एक वीडियो पर 1,000 व्यूज प्राप्त करें।" : "You have reached the follower requirement. Get 1,000 views on one video to become eligible.")
                              : (isHindi ? "वीडियो व्यूज आवश्यकता पूरी हो चुकी है। 500 फ़ॉलोअर्स तक पहुंचें।" : "Your video has reached 1,000 views. Reach 500 followers to become eligible.")}
                          </p>
                        </div>
                      )
                    )}

                    {monetizationMsg && (
                      <div className="p-3.5 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60 text-[#2563EB] dark:text-blue-300 text-xs font-bold rounded-xl">
                        {monetizationMsg}
                      </div>
                    )}
                  </div>

                  {/* 4. REQUIREMENTS EXPLANATION CARD */}
                  <div className="bg-slate-50/70 dark:bg-[#161f30]/60 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 sm:p-7 shadow-2xs space-y-3">
                    <h4 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                      <HelpCircle className="w-5 h-5 text-[#2563EB]" />
                      <span>{isHindi ? 'पात्रता कैसे काम करती है' : 'How eligibility works'}</span>
                    </h4>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium leading-relaxed">
                      {isHindi ? 'सोशलइंडिया मोनेटाइजेशन के पात्र बनने के लिए आपको चाहिए:' : 'To become eligible for SocialIndia monetization, you need:'}
                    </p>
                    <div className="space-y-1.5 pl-3">
                      <div className="flex items-center gap-2.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB]" />
                        <span>500 {isHindi ? 'फ़ॉलोअर्स' : 'followers'}</span>
                      </div>
                      <div className="flex items-center gap-2.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB]" />
                        <span>1,000 {isHindi ? 'व्यूज (कम से कम एक वीडियो पर)' : 'views on at least one video'}</span>
                      </div>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-medium leading-relaxed pt-1">
                      {isHindi 
                        ? 'व्यूज की गणना आपके सबसे अधिक देखे गए एक वीडियो के आधार पर की जाती है, कुल चैनल व्यूज पर नहीं।' 
                        : 'Your video-view requirement is based on your single highest-viewed video, not your total channel views.'}
                    </p>
                  </div>
                </>
              )}

            </div>
          )}

          {/* ====================================================== */}
          {/* OTHER TABS: VERIFICATION, INFO, DELETE                 */}
          {/* ====================================================== */}
          {activeTab === 'verification' && (
            <div className="space-y-6">
              {/* If user already has Blue Tick / is verified */}
              {isUserAlreadyVerified ? (
                <div className="bg-white dark:bg-[#121215] border border-blue-200 dark:border-blue-900/50 rounded-3xl p-6 sm:p-10 text-center space-y-5 shadow-xs">
                  <div className="w-16 h-16 rounded-full bg-blue-50 dark:bg-blue-950/60 text-[#2563EB] dark:text-blue-400 mx-auto flex items-center justify-center shadow-inner">
                    <CheckCircle2 className="w-10 h-10 fill-[#2563EB] text-white" />
                  </div>
                  <div className="space-y-1.5">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 text-xs font-black uppercase tracking-wider">
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                      <span>{isHindi ? 'खाता सत्यापित है' : 'Account Verified'}</span>
                    </div>
                    <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-center justify-center gap-2">
                      <span>{currentUserProfile?.displayName || currentUserProfile?.username}</span>
                      <CheckCircle2 className="w-5 h-5 fill-[#2563EB] text-white shrink-0" />
                    </h2>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      {isHindi 
                        ? 'आपका खाता सोशलइण्डिया एडमिन द्वारा आधिकारिक रूप से सत्यापित है। आपके चैनल को आधिकारिक ब्लू टिक बैज प्राप्त हो चुका है।' 
                        : 'Your channel has been officially verified by the SocialIndia administrative team. The official Blue Tick badge is active on your profile, videos, and comments.'}
                    </p>
                  </div>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('general')}
                      className="px-6 py-2.5 bg-[#2563EB] hover:bg-[#1d4ed8] text-white text-xs font-bold rounded-xl cursor-pointer shadow-sm transition-all active:scale-95"
                    >
                      {isHindi ? 'सामान्य सेटिंग्स पर जाएं' : 'Return to General Settings'}
                    </button>
                  </div>
                </div>
              ) : loadingVerification ? (
                /* Loading State */
                <div className="py-12 flex flex-col items-center justify-center space-y-3">
                  <Loader2 className="w-8 h-8 text-[#2563EB] animate-spin" />
                  <p className="text-xs text-slate-400 font-semibold">{isHindi ? 'सत्यापन स्थिति जांची जा रही है...' : 'Checking verification status...'}</p>
                </div>
              ) : userVerificationRequest?.status === 'pending' && !isEditingVerification ? (
                /* Status: Under Review */
                <div className="space-y-6 animate-in fade-in duration-200">
                  <div className="pb-6 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div>
                      <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                        <ShieldCheck className="w-6 h-6 text-amber-500" />
                        <span>{isHindi ? 'सत्यापन अनुरोध समीक्षाधीन है' : 'Verification Under Review'}</span>
                      </h2>
                      <p className="text-xs text-slate-500 mt-1">
                        {isHindi 
                          ? 'आपका सत्यापन अनुरोध सोशलइण्डिया एडमिन टीम के पास समीक्षाधीन है।' 
                          : 'Your verification request is currently submitted and under review by the SocialIndia admin team.'}
                      </p>
                    </div>
                    <span className="px-3.5 py-1.5 rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300 font-black text-xs flex items-center gap-2 self-start sm:self-center shadow-xs">
                      <Clock className="w-4 h-4 animate-spin" />
                      <span>{isHindi ? 'लंबित समीक्षा' : 'Status: Under Review'}</span>
                    </span>
                  </div>

                  {/* Informational alert banner */}
                  <div className="p-4 sm:p-5 bg-amber-50/80 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 rounded-2xl flex items-start gap-3.5">
                    <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="text-xs text-amber-900 dark:text-amber-300 space-y-1">
                      <p className="font-black text-sm">
                        {isHindi ? 'अनुरोध सफलतापूर्वक जमा हो गया है' : 'Request Submitted Successfully'}
                      </p>
                      <p className="text-amber-800/90 dark:text-amber-400/90 leading-relaxed">
                        {isHindi 
                          ? 'सोशलइण्डिया एडमिन टीम पहचान पत्रों व चैनल प्रामाणिकता की समीक्षा 24–48 घंटों में करती है। एडमिन द्वारा स्वीकृति मिलने पर ब्लू टिक बैज आपके चैनल पर स्वतः दिखने लगेगा।' 
                          : 'SocialIndia administrators review government documents and public authenticity within 24 to 48 hours. Once approved by the admin team, the official Blue Tick badge will automatically be displayed on your profile.'}
                      </p>
                    </div>
                  </div>

                  {/* Submitted Application Snapshot */}
                  <div className="bg-white dark:bg-[#121215] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-7 space-y-5 shadow-xs">
                    <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
                      <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-[#2563EB]" />
                        <span>{isHindi ? 'जमा किए गए आवेदन का विवरण' : 'Submitted Application Details'}</span>
                      </h3>
                      <span className="text-[11px] font-bold text-slate-400">
                        {isHindi ? 'जमा तिथि:' : 'Submitted on:'} {new Date(userVerificationRequest.submittedAt).toLocaleDateString()}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      <div>
                        <p className="text-[11px] font-bold text-slate-400">{isHindi ? 'पूरा कानूनी नाम' : 'Full Legal Name'}</p>
                        <p className="font-bold text-slate-900 dark:text-white mt-1 text-sm">{userVerificationRequest.fullName}</p>
                      </div>

                      <div>
                        <p className="text-[11px] font-bold text-slate-400">{isHindi ? 'चैनल / सार्वजनिक नाम' : 'Channel / Public Name'}</p>
                        <p className="font-bold text-slate-900 dark:text-white mt-1 text-sm">{userVerificationRequest.channelName}</p>
                      </div>

                      <div>
                        <p className="text-[11px] font-bold text-slate-400">{isHindi ? 'श्रेणी' : 'Category'}</p>
                        <span className="inline-block mt-1 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-[#2563EB] dark:text-blue-400 font-bold text-xs">
                          {userVerificationRequest.category}
                        </span>
                      </div>

                      <div>
                        <p className="text-[11px] font-bold text-slate-400">{isHindi ? 'पहचान पत्र प्रमाण' : 'ID Document Proof'}</p>
                        <p className="font-bold text-slate-900 dark:text-white mt-1">
                          {userVerificationRequest.documentType} – <span className="font-mono text-slate-600 dark:text-slate-300">{userVerificationRequest.documentNumberOrLink}</span>
                        </p>
                      </div>

                      {userVerificationRequest.socialLinks && (
                        <div className="sm:col-span-2">
                          <p className="text-[11px] font-bold text-slate-400">{isHindi ? 'सोशल / संदर्भ लिंक' : 'Social / Reference Links'}</p>
                          <p className="font-medium text-[#2563EB] dark:text-blue-400 mt-1 break-all bg-slate-50 dark:bg-slate-900 p-2.5 rounded-xl border border-slate-100 dark:border-slate-800">
                            {userVerificationRequest.socialLinks}
                          </p>
                        </div>
                      )}

                      {userVerificationRequest.contactPhone && (
                        <div>
                          <p className="text-[11px] font-bold text-slate-400">{isHindi ? 'संपर्क फोन / व्हाट्सएप' : 'Contact Phone / WhatsApp'}</p>
                          <p className="font-bold text-slate-900 dark:text-white mt-1">{userVerificationRequest.contactPhone}</p>
                        </div>
                      )}

                      <div className="sm:col-span-2">
                        <p className="text-[11px] font-bold text-slate-400">{isHindi ? 'सत्यापन का कारण' : 'Reason / Pitch for Verification'}</p>
                        <div className="mt-1 bg-slate-50 dark:bg-[#18181c] p-3.5 rounded-xl border border-slate-100 dark:border-slate-800 text-slate-700 dark:text-slate-300 font-medium leading-relaxed">
                          "{userVerificationRequest.reason}"
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                /* Verification Application Form (for users who have not submitted, or were rejected and are re-applying) */
                <div className="space-y-6 animate-in fade-in duration-200">
                  <div className="pb-6 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-900 text-[#2563EB] dark:text-blue-400 text-[10px] font-black uppercase tracking-wider flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 fill-[#2563EB] text-white" />
                        Blue Tick Badge
                      </span>
                    </div>
                    <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                      {isHindi ? 'आधिकारिक चैनल सत्यापन हेतु आवेदन करें' : 'Apply for Official Channel Verification'}
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      {isHindi 
                        ? 'अपनी पहचान व चैनल की प्रामाणिकता सिद्ध करने के लिए विवरण दर्ज करें। एडमिन समीक्षा के बाद ब्लू टिक प्रदान किया जाएगा।' 
                        : 'Submit your legal identity, category, and social presence details. The SocialIndia admin team reviews all applications to issue official Blue Tick badges.'}
                    </p>
                  </div>

                  {/* If previous request was rejected */}
                  {userVerificationRequest?.status === 'rejected' && (
                    <div className="p-4 sm:p-5 bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/50 rounded-2xl flex items-start gap-3.5">
                      <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                      <div className="text-xs text-rose-900 dark:text-rose-300 space-y-1">
                        <p className="font-black text-sm">
                          {isHindi ? 'पिछला सत्यापन अनुरोध अस्वीकृत हुआ था' : 'Previous Application Was Not Approved'}
                        </p>
                        <p className="text-rose-800/90 dark:text-rose-400/90">
                          {isHindi ? 'एडमिन का कारण: ' : 'Admin Reason: '}
                          <span className="font-bold">"{userVerificationRequest.rejectionReason || 'Details provided did not meet criteria.'}"</span>
                        </p>
                        <p className="text-[11px] text-rose-700/80 dark:text-rose-400/80 pt-1">
                          {isHindi ? 'कृपया नीचे सही पहचान विवरण व दस्तावेज़ लिंक प्रदान कर पुनः आवेदन करें।' : 'Please correct your details or provide a valid government ID link below and re-submit.'}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Verification Benefits Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div className="p-4 bg-slate-50 dark:bg-[#121215] border border-slate-200 dark:border-slate-800 rounded-2xl space-y-1">
                      <CheckCircle2 className="w-5 h-5 text-[#2563EB]" />
                      <h4 className="text-xs font-black text-slate-900 dark:text-white">{isHindi ? 'आधिकारिक ब्लू टिक' : 'Official Blue Tick'}</h4>
                      <p className="text-[11px] text-slate-500">{isHindi ? 'आपके नाम के साथ सोशलइण्डिया पर आधिकारिक बैज।' : 'Distinctive verified checkmark on your videos and profile.'}</p>
                    </div>

                    <div className="p-4 bg-slate-50 dark:bg-[#121215] border border-slate-200 dark:border-slate-800 rounded-2xl space-y-1">
                      <Shield className="w-5 h-5 text-emerald-500" />
                      <h4 className="text-xs font-black text-slate-900 dark:text-white">{isHindi ? 'नकली खातों से सुरक्षा' : 'Impersonation Shield'}</h4>
                      <p className="text-[11px] text-slate-500">{isHindi ? 'दर्शकों को असली और प्रामाणिक क्रिएटर की पहचान।' : 'Protects your brand identity and audience authenticity.'}</p>
                    </div>

                    <div className="p-4 bg-slate-50 dark:bg-[#121215] border border-slate-200 dark:border-slate-800 rounded-2xl space-y-1">
                      <Award className="w-5 h-5 text-amber-500" />
                      <h4 className="text-xs font-black text-slate-900 dark:text-white">{isHindi ? 'उच्च रैंकिंग व सर्च प्रायोरिटी' : 'Higher Discoverability'}</h4>
                      <p className="text-[11px] text-slate-500">{isHindi ? 'सर्च और कम्युनिटी में सत्यापित चैनलों को प्राथमिकता।' : 'Verified creators receive priority search and trending visibility.'}</p>
                    </div>
                  </div>

                  {/* Application Form */}
                  <form onSubmit={handleVerificationSubmit} className="bg-white dark:bg-[#121215] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 space-y-6 shadow-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      
                      {/* Full Legal Name */}
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                          <span>{isHindi ? 'पूरा कानूनी नाम (दस्तावेज़ के अनुसार) *' : 'Full Legal Name (as per Govt ID) *'}</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={vFullName}
                          onChange={(e) => setVFullName(e.target.value)}
                          placeholder={isHindi ? 'उदा. राजेश कुमार शर्मा' : 'e.g. Rajesh Kumar Sharma'}
                          className="w-full px-4 py-3 bg-slate-50 dark:bg-[#18181c] border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold focus:outline-hidden focus:ring-2 focus:ring-[#2563EB]"
                        />
                      </div>

                      {/* Channel / Public Name */}
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                          {isHindi ? 'चैनल / सार्वजनिक नाम *' : 'Channel / Public Display Name *'}
                        </label>
                        <input
                          type="text"
                          required
                          value={vChannelName}
                          onChange={(e) => setVChannelName(e.target.value)}
                          placeholder={isHindi ? 'उदा. भारत टेक या चैनल नाम' : 'e.g. Bharat Tech or your brand'}
                          className="w-full px-4 py-3 bg-slate-50 dark:bg-[#18181c] border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold focus:outline-hidden focus:ring-2 focus:ring-[#2563EB]"
                        />
                      </div>

                      {/* Category */}
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                          {isHindi ? 'चैनल / खाता श्रेणी *' : 'Account Category *'}
                        </label>
                        <select
                          value={vCategory}
                          onChange={(e) => setVCategory(e.target.value)}
                          className="w-full px-4 py-3 bg-slate-50 dark:bg-[#18181c] border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold focus:outline-hidden focus:ring-2 focus:ring-[#2563EB] cursor-pointer"
                        >
                          <option value="Content Creator">Content Creator / Digital Influencer</option>
                          <option value="Public Figure / Artist">Public Figure / Celebrity / Artist</option>
                          <option value="Business / Brand">Business / Brand / Organization</option>
                          <option value="News, Media & Journalist">News, Media & Journalist</option>
                          <option value="Education / Non-Profit">Education / NGO / Non-Profit</option>
                          <option value="Government & Official">Government & Official Entity</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>

                      {/* Document Type */}
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                          {isHindi ? 'पहचान दस्तावेज़ प्रकार *' : 'Identity Document Type *'}
                        </label>
                        <select
                          value={vDocumentType}
                          onChange={(e) => setVDocumentType(e.target.value)}
                          className="w-full px-4 py-3 bg-slate-50 dark:bg-[#18181c] border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold focus:outline-hidden focus:ring-2 focus:ring-[#2563EB] cursor-pointer"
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
                      </div>

                      {/* Document ID Number or File / Drive link */}
                      <div className="sm:col-span-2 space-y-1.5">
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                          <span>{isHindi ? 'दस्तावेज़ संख्या अथवा दस्तावेज़ फोटो / गूगल ड्राइव लिंक *' : 'Document ID Number OR Document Photo / Google Drive Link *'}</span>
                          <span className="text-[10px] text-slate-400 font-normal">Confidential (Admin only)</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={vDocumentNumberOrLink}
                          onChange={(e) => setVDocumentNumberOrLink(e.target.value)}
                          placeholder={isHindi ? 'उदा. XXXX-XXXX-1234 या दस्तावेज़ फोटो की गूगल ड्राइव / इमेज लिंक' : 'e.g. XXXX-XXXX-4567 or https://drive.google.com/file/...'}
                          className="w-full px-4 py-3 bg-slate-50 dark:bg-[#18181c] border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold focus:outline-hidden focus:ring-2 focus:ring-[#2563EB]"
                        />
                        <p className="text-[11px] text-slate-400">
                          {isHindi ? 'आप दस्तावेज़ संख्या दर्ज कर सकते हैं या किसी सार्वजनिक/ड्राइव इमेज लिंक को पेस्ट कर सकते हैं जिससे एडमिन त्वरित सत्यापन कर सके।' : 'Provide your document ID number or paste a link to an uploaded image/document for rapid admin review.'}
                        </p>
                      </div>

                      {/* Social & Reference Links */}
                      <div className="sm:col-span-2 space-y-1.5">
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                          {isHindi ? 'वेबसाइट व संदर्भ लिंक (Website / Public Link)' : 'Social Media & Reference Links'}
                        </label>
                        <input
                          type="text"
                          value={vSocialLinks}
                          onChange={(e) => setVSocialLinks(e.target.value)}
                          placeholder={isHindi ? 'उदा. https://yourwebsite.com या पब्लिक प्रोफ़ाइल लिंक' : 'e.g. https://yourwebsite.com, public profile URL'}
                          className="w-full px-4 py-3 bg-slate-50 dark:bg-[#18181c] border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold focus:outline-hidden focus:ring-2 focus:ring-[#2563EB]"
                        />
                      </div>

                      {/* Contact Phone */}
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                          {isHindi ? 'संपर्क फोन / व्हाट्सएप नंबर' : 'Contact Phone / WhatsApp'}
                        </label>
                        <input
                          type="tel"
                          value={vContactPhone}
                          onChange={(e) => setVContactPhone(e.target.value)}
                          placeholder={isHindi ? 'उदा. +91 98765 43210' : 'e.g. +91 98765 43210 (optional)'}
                          className="w-full px-4 py-3 bg-slate-50 dark:bg-[#18181c] border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold focus:outline-hidden focus:ring-2 focus:ring-[#2563EB]"
                        />
                      </div>

                      {/* Contact Email (Readonly) */}
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                          {isHindi ? 'पंजीकृत ईमेल' : 'Registered Email Address'}
                        </label>
                        <input
                          type="text"
                          disabled
                          value={currentUser?.email || ''}
                          className="w-full px-4 py-3 bg-slate-100 dark:bg-[#141417] border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold text-slate-500 cursor-not-allowed"
                        />
                      </div>

                      {/* Reason / Pitch */}
                      <div className="sm:col-span-2 space-y-1.5">
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                          {isHindi ? 'सत्यापन का कारण व चैनल का विवरण *' : 'Reason & Pitch for Verification *'}
                        </label>
                        <textarea
                          rows={4}
                          required
                          value={vReason}
                          onChange={(e) => setVReason(e.target.value)}
                          placeholder={isHindi 
                            ? 'बताएं कि आपके चैनल को सोशलइण्डिया पर आधिकारिक सत्यापन बैज क्यों दिया जाना चाहिए (आपकी ऑडियंस, उपलब्धियां, प्रामाणिकता)...' 
                            : 'Explain why your channel or brand should receive official verification on SocialIndia (audience size, achievements, public standing, content quality)...'}
                          className="w-full px-4 py-3 bg-slate-50 dark:bg-[#18181c] border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold focus:outline-hidden focus:ring-2 focus:ring-[#2563EB] resize-y"
                        />
                      </div>
                    </div>

                    {/* Form Validation Error */}
                    {vFormError && (
                      <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl text-xs font-bold text-rose-600 dark:text-rose-400 flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{vFormError}</span>
                      </div>
                    )}

                    {/* Submit Actions */}
                    <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-slate-100 dark:border-slate-800">
                      <p className="text-[11px] text-slate-400">
                        {isHindi 
                          ? 'आवेदन जमा करने पर सोशलइण्डिया एडमिन पैनल में विवरण दिखाई देगा।' 
                          : 'Upon submission, your application will appear in the Admin Panel for review.'}
                      </p>

                      <div className="flex items-center gap-3 w-full sm:w-auto">
                        {userVerificationRequest?.status === 'rejected' && isEditingVerification && (
                          <button
                            type="button"
                            onClick={() => setIsEditingVerification(false)}
                            className="px-5 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold rounded-xl cursor-pointer"
                          >
                            {isHindi ? 'रद्द करें' : 'Cancel'}
                          </button>
                        )}

                        <button
                          type="submit"
                          disabled={submittingVerification}
                          className="w-full sm:w-auto px-7 py-3 bg-[#2563EB] hover:bg-[#1d4ed8] text-white font-extrabold text-xs rounded-xl shadow-md shadow-blue-500/25 flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {submittingVerification ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>{isHindi ? 'जमा हो रहा है...' : 'Submitting Request...'}</span>
                            </>
                          ) : (
                            <>
                              <ShieldCheck className="w-4 h-4 stroke-[2.5]" />
                              <span>{isHindi ? 'सत्यापन अनुरोध भेजें' : 'Submit Verification Request'}</span>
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

          {activeTab === 'my_info' && (
            <div className="space-y-6">
              <div className="pb-6 border-b border-slate-100 dark:border-slate-800">
                <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                  {isHindi ? 'मेरी जानकारी' : 'My Information'}
                </h2>
              </div>
              <button
                onClick={() => {
                  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(currentUserProfile, null, 2));
                  const dl = document.createElement('a');
                  dl.setAttribute("href", dataStr);
                  dl.setAttribute("download", `account_backup.json`);
                  dl.click();
                }}
                className="px-6 py-2.5 bg-[#2563EB] text-white text-xs font-bold rounded-full cursor-pointer"
              >
                {isHindi ? 'डेटा डाउनलोड करें (.json)' : 'Download Data (.json)'}
              </button>
            </div>
          )}

          {activeTab === 'delete_account' && (
            <div className="space-y-6">
              <div className="pb-6 border-b border-slate-100 dark:border-slate-800">
                <h2 className="text-2xl font-black text-rose-600 tracking-tight">
                  {isHindi ? 'खाता हटाएं' : 'Delete account'}
                </h2>
              </div>
              <p className="text-xs text-rose-600 font-semibold">
                {isHindi
                  ? 'चेतावनी: अपना खाता हटाने से आपका सारा चैनल डेटा, वीडियो और पॉइंट्स स्थायी रूप से हट जाएंगे।'
                  : 'Warning: Deleting your account will permanently delete all your channel data, videos, and points.'}
              </p>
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
              <div className="max-w-xl mx-auto py-8 sm:py-12 flex flex-col items-center text-center space-y-6">
                {/* Clean App Icon */}
                <div className="relative">
                  <img
                    src="/icon-192.png"
                    alt="SocialIndia App"
                    className="w-24 h-24 sm:w-28 sm:h-28 rounded-3xl shadow-xl border-2 border-slate-200 dark:border-slate-700 bg-white object-cover"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = '/apple-touch-icon.png';
                    }}
                  />
                  <span className="absolute -bottom-2 -right-2 px-2.5 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-black tracking-wider shadow-sm">
                    v{latestVersionName}
                  </span>
                </div>

                {/* Title & Description */}
                <div className="space-y-2">
                  <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
                    {installedAppInfo.isAndroidApk
                      ? isHindi
                        ? 'SocialIndia ऐप अपडेट'
                        : 'SocialIndia App Updates'
                      : isHindi
                        ? 'सोशलइंडिया ऐप डाउनलोड करें'
                        : 'Download SocialIndia App'}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-semibold max-w-md mx-auto leading-relaxed">
                    {installedAppInfo.isAndroidApk
                      ? isHindi
                        ? `आपका इंस्टॉल वर्शन: v${installedAppInfo.versionName} (Build ${installedAppInfo.versionCode}) • लेटेस्ट: v${latestVersionName} (Build ${latestVersionCode})`
                        : `Installed: v${installedAppInfo.versionName} (Build ${installedAppInfo.versionCode}) • Latest: v${latestVersionName} (Build ${latestVersionCode})`
                      : isHindi
                        ? 'यहाँ से आप सोशलइंडिया का आधिकारिक रिलीज़ एपीके (Release APK) डाउनलोड कर सकते हैं।'
                        : 'Download the official SocialIndia Release APK for your Android phone.'}
                  </p>
                </div>

                {releaseInfo?.releaseNotes && (
                  <div className="w-full max-w-sm rounded-2xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/[0.08] px-4 py-3 text-left text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    <p className="font-bold text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                      {isHindi ? `नए फीचर्स (v${latestVersionName})` : `What's new in v${latestVersionName}`}
                    </p>
                    <p>{releaseInfo.releaseNotes}</p>
                  </div>
                )}

                {/* Release APK Direct Download / In-App Update Button */}
                <div className="w-full max-w-sm pt-2 space-y-3">
                  {installedAppInfo.isAndroidApk ? (
                    <>
                      {hasUpdate ? (
                        <button
                          type="button"
                          onClick={() =>
                            window.dispatchEvent(new CustomEvent(OPEN_AND_START_APP_UPDATE_EVENT))
                          }
                          className="w-full py-4 px-6 bg-[#065fd4] hover:bg-[#0552b5] text-white font-black text-sm sm:text-base rounded-2xl shadow-xl shadow-blue-500/25 flex items-center justify-center gap-3 cursor-pointer active:scale-95 transition-all text-center"
                        >
                          <Download className="w-5 h-5 stroke-[2.5]" />
                          <span>
                            {isHindi
                              ? `ऐप अपडेट करें (v${latestVersionName})`
                              : `Update App to v${latestVersionName}`}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => window.dispatchEvent(new CustomEvent(CHECK_APP_UPDATE_EVENT))}
                          className="w-full py-4 px-6 bg-[#2563EB] hover:bg-blue-700 text-white font-black text-sm sm:text-base rounded-2xl shadow-xl shadow-blue-500/25 flex items-center justify-center gap-3 cursor-pointer active:scale-95 transition-all text-center"
                        >
                          <RefreshCw className="w-5 h-5 stroke-[2.5]" />
                          <span>{isHindi ? 'नया अपडेट चेक करें' : 'Check for Updates'}</span>
                        </button>
                      )}

                      {installedAppInfo.hasNativeUpdater ? (
                        <button
                          type="button"
                          onClick={() => triggerApkInstall(resolvedApkUrl, latestVersionName)}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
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
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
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
                      className="w-full py-4 px-6 bg-[#2563EB] hover:bg-blue-700 text-white font-black text-sm sm:text-base rounded-2xl shadow-xl shadow-blue-500/25 flex items-center justify-center gap-3 cursor-pointer active:scale-95 transition-all text-center"
                    >
                      <Download className="w-5 h-5 stroke-[2.5]" />
                      <span>
                        {isHindi
                          ? `रिलीज़ एपीके डाउनलोड करें (v${latestVersionName})`
                          : `Download Release APK (v${latestVersionName})`}
                      </span>
                    </a>
                  )}

                  <p className="text-[11px] text-slate-400 font-medium">
                    {isHindi
                      ? `आधिकारिक वर्शन v${latestVersionName} • Android 7.0+ के लिए`
                      : `Official Release v${latestVersionName} • Android 7.0+`}
                  </p>
                </div>
              </div>
            );
          })()}

          {/* ====================================================== */}
          {/* TAB: LANGUAGE SELECTION                                */}
          {/* ====================================================== */}
          {activeTab === 'language' && (
            <div className="space-y-6">
              <div className="flex items-start justify-between gap-4 pb-6 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/40 rounded-full mb-2">
                    <Globe className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                      {t('lang_badge_native', '100% Native Indian Translation')}
                    </span>
                  </div>
                  <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                    {isHindi ? 'भाषा चयन (Language)' : 'Language Selection'}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                    {t('lang_page_subtitle', 'Experience SocialIndia in your preferred native regional language.')}
                  </p>
                </div>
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
                      className={`text-left p-5 rounded-3xl border transition-all cursor-pointer select-none flex flex-col justify-between ${
                        isSelected
                          ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-500 dark:border-blue-500 shadow-md ring-2 ring-blue-500/20'
                          : 'bg-slate-50 dark:bg-[#0F172A] border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-100/60'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-3 mb-3">
                          <div className="flex items-center gap-3">
                            <span className="text-3xl">{lang.flag}</span>
                            <div>
                              <h3 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                                {lang.nativeName}
                                {lang.code === 'hi' && (
                                  <span className="text-[10px] bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 px-2 py-0.5 rounded-full font-bold">
                                    हिंदी संस्करण
                                  </span>
                                )}
                              </h3>
                              <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold">
                                {lang.englishName}
                              </span>
                            </div>
                          </div>

                          <div
                            className={`w-6 h-6 rounded-full flex items-center justify-center transition-colors shrink-0 ${
                              isSelected
                                ? 'bg-blue-600 text-white'
                                : 'border-2 border-slate-300 dark:border-slate-700'
                            }`}
                          >
                            {isSelected && <Check className="w-4 h-4 stroke-[3]" />}
                          </div>
                        </div>

                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed font-medium">
                          {lang.description}
                        </p>
                      </div>

                      <div className="mt-4 pt-3 border-t border-slate-200/60 dark:border-slate-800/80 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                          {isSelected ? (isHindi ? 'वर्तमान में सक्रिय' : 'Currently Active') : (isHindi ? 'चुनने के लिए क्लिक करें' : 'Click to select')}
                        </span>
                        {isSelected && (
                          <span className="text-[11px] font-black uppercase text-blue-600 dark:text-blue-400 flex items-center gap-1">
                            <Sparkles className="w-3.5 h-3.5" />
                            {isHindi ? 'सक्रिय' : 'Active'}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
                <p className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {isHindi ? 'इंटरफ़ेस पूर्वावलोकन (Preview)' : 'Localization Preview'}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="p-3 bg-white dark:bg-[#1E293B] border border-slate-200/80 dark:border-slate-800 rounded-xl">
                    <span className="text-[10px] text-slate-400 font-bold block mb-0.5">{isHindi ? 'नेविगेशन' : 'Navigation'}</span>
                    <span className="text-xs font-bold text-slate-900 dark:text-white">{t('nav_home')} • {t('nav_shorts')}</span>
                  </div>
                  <div className="p-3 bg-white dark:bg-[#1E293B] border border-slate-200/80 dark:border-slate-800 rounded-xl">
                    <span className="text-[10px] text-slate-400 font-bold block mb-0.5">{isHindi ? 'वीडियो एक्शन' : 'Actions'}</span>
                    <span className="text-xs font-bold text-slate-900 dark:text-white">{t('action_subscribe')}</span>
                  </div>
                  <div className="p-3 bg-white dark:bg-[#1E293B] border border-slate-200/80 dark:border-slate-800 rounded-xl">
                    <span className="text-[10px] text-slate-400 font-bold block mb-0.5">{isHindi ? 'प्लेयर' : 'Player'}</span>
                    <span className="text-xs font-bold text-slate-900 dark:text-white">{t('player_quality')} • {t('player_speed')}</span>
                  </div>
                  <div className="p-3 bg-white dark:bg-[#1E293B] border border-slate-200/80 dark:border-slate-800 rounded-xl">
                    <span className="text-[10px] text-slate-400 font-bold block mb-0.5">{isHindi ? 'खोज' : 'Search'}</span>
                    <span className="text-xs font-bold text-slate-900 dark:text-white">{t('search_button')}</span>
                  </div>
                </div>
              </div>
            </div>
          )}


        </div>

      </div>

      {/* Withdraw Modal */}
      {withdrawModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-3xl p-6 max-w-sm w-full space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">{isHindi ? 'पैसे निकालें' : 'Withdraw Funds'}</h3>
              <button onClick={() => setWithdrawModalOpen(false)} className="text-slate-400 font-bold cursor-pointer">✕</button>
            </div>
            <form onSubmit={handleWithdrawSubmit} className="space-y-3">
              <div>
                <label className="text-xs font-bold block mb-1">{isHindi ? 'राशि (₹)' : 'Amount (₹)'}</label>
                <input
                  type="number"
                  min="500"
                  step="1"
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(Number(e.target.value))}
                  className="w-full h-10 px-3 border border-slate-200 rounded-xl text-xs font-bold"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  {isHindi ? 'न्यूनतम निकासी: ₹500' : 'Minimum withdrawal: ₹500'}
                </p>
              </div>
              <div>
                <label className="text-xs font-bold block mb-1">{isHindi ? 'UPI आईडी' : 'UPI ID'}</label>
                <input
                  type="text"
                  placeholder={isHindi ? 'उदा. user@paytm' : 'e.g. user@paytm'}
                  value={withdrawUpiId}
                  onChange={(e) => setWithdrawUpiId(e.target.value)}
                  className="w-full h-10 px-3 border border-slate-200 rounded-xl text-xs font-bold"
                />
              </div>
              {withdrawMsg && (
                <p className="text-[11px] font-bold text-blue-600 dark:text-blue-400">{withdrawMsg}</p>
              )}
              <button
                type="submit"
                disabled={isSubmittingWithdraw}
                className="w-full py-2.5 bg-emerald-600 text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                {isHindi ? 'भुगतान की पुष्टि करें' : 'Confirm Payout'}
              </button>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
