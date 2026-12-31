import React, { useState, useEffect } from 'react';
import { useRouter } from '../hooks/useRouter';
import { useApp } from '../context/AppContext';
import { authService } from '../services/authService';
import { accountService, SavedAccount } from '../services/accountService';
import { SocialIndiaLogo } from '../components/SocialIndiaLogo';
import { useTranslation, LanguageCode } from '../i18n';
import { needsUserOnboarding } from '../utils/creatorEncouragement';
import { isEmbeddedIframe, safeSessionGet, safeSessionRemove } from '../utils/safeStorage';
import { isAndroidApkWebView } from '../utils/mediaDownloadShare';
import {
  Loader2,
  CheckCircle2,
  User as UserIcon,
  Mail,
  Eye,
  EyeOff,
  AlertCircle,
  ArrowLeft,
  RotateCw,
  Trash2,
  ChevronRight,
  Globe,
} from 'lucide-react';

interface SignInPageProps {
  initialMode?: 'login' | 'register' | 'forgot-password';
}

const POST_LOGIN_ROUTE_KEY = 'socialindia_post_login_route';

const GoogleMark: React.FC = () => (
  <svg className="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.65v3.03h3.88c2.27-2.09 3.665-5.17 3.665-9.12z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.03c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.26v3.13C3.25 21.36 7.31 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.29c-.25-.72-.38-1.49-.38-2.29s.13-1.57.38-2.29V6.58H1.26C.46 8.18 0 9.99 0 12s.46 3.82 1.26 5.42l4.02-3.13z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.25 2.64 1.26 6.58l4.02 3.13c.95-2.83 3.6-4.96 6.72-4.96z"
    />
  </svg>
);

const inputClass = (hasError?: boolean) =>
  `w-full h-11 px-3.5 rounded-xl text-sm bg-white dark:bg-[#111215] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border transition-colors focus:outline-none focus:ring-2 ${
    hasError
      ? 'border-rose-500 dark:border-rose-500/80 focus:border-rose-500 focus:ring-rose-500/15'
      : 'border-slate-300 dark:border-white/[0.14] focus:border-[#0b57d0] dark:focus:border-blue-500 focus:ring-[#0b57d0]/15 dark:focus:ring-blue-500/20'
  }`;

const labelClass = 'block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1.5';

function getFriendlyAuthError(err: unknown, isHindi: boolean, fallback?: string): string {
  const defaultMsg =
    fallback ||
    (isHindi
      ? 'अभी अनुरोध पूरा नहीं हो सका। कृपया पुनः प्रयास करें।'
      : 'Unable to complete this request right now. Please try again.');

  const rawCode =
    typeof err === 'object' && err !== null && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code
      : '';
  const rawMessage =
    typeof err === 'string'
      ? err
      : typeof err === 'object' &&
          err !== null &&
          'message' in err &&
          typeof (err as { message?: unknown }).message === 'string'
        ? (err as { message: string }).message
        : '';

  const embeddedCodeMatch = rawMessage.match(/auth\/[a-z0-9-]+/i);
  const code = (rawCode || (embeddedCodeMatch ? embeddedCodeMatch[0] : '')).toLowerCase();

  switch (code) {
    case 'auth/too-many-requests':
      return isHindi
        ? 'कई गलत प्रयास किए गए हैं। आपकी सुरक्षा के लिए, कृपया कुछ मिनट बाद पुनः प्रयास करें या पासवर्ड रीसेट करें।'
        : 'Too many failed attempts. For your security, please wait a few minutes before trying again or reset your password.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return isHindi
        ? 'गलत ईमेल/यूज़रनेम या पासवर्ड। कृपया पुनः प्रयास करें।'
        : 'Incorrect email, username, or password.';
    case 'auth/user-disabled':
      return isHindi
        ? 'यह खाता अस्थायी रूप से बंद कर दिया गया है। सहायता के लिए संपर्क करें।'
        : 'This account has been disabled. Please contact support for help.';
    case 'auth/email-already-in-use':
      return isHindi
        ? 'इस ईमेल पते पर पहले से एक खाता मौजूद है। कृपया साइन इन करें।'
        : 'An account with this email already exists. Please sign in instead.';
    case 'auth/invalid-email':
      return isHindi ? 'कृपया एक मान्य ईमेल पता दर्ज करें।' : 'Please enter a valid email address.';
    case 'auth/weak-password':
      return isHindi
        ? 'पासवर्ड बहुत कमजोर है। कम से कम 8 अक्षर का उपयोग करें।'
        : 'Password is too weak. Use at least 8 characters.';
    case 'auth/network-request-failed':
      return isHindi
        ? 'इंटरनेट कनेक्शन की जांच करें और पुनः प्रयास करें।'
        : 'Network error. Please check your internet connection and try again.';
    case 'auth/unauthorized-domain':
      return isHindi
        ? 'इस डोमेन पर Google साइन-इन उपलब्ध नहीं है। ईमेल या यूज़रनेम से साइन इन करें।'
        : 'Google Sign-In is not available on this domain. Use email or username instead.';
    case 'auth/operation-not-allowed':
      return isHindi ? 'यह साइन-इन विकल्प अभी उपलब्ध नहीं है।' : 'This sign-in option is currently unavailable.';
    case 'auth/popup-blocked':
      return isEmbeddedIframe()
        ? isHindi
          ? 'प्रीव्यू फ़्रेम में पॉपअप ब्लॉक हो गया। नए टैब में खोलें या ईमेल से साइन इन करें।'
          : 'Popup was blocked in the embedded preview. Open in a new tab or sign in with email.'
        : isHindi
          ? 'ब्राउज़र ने पॉपअप ब्लॉक कर दिया। कृपया पॉपअप की अनुमति दें।'
          : 'Popup was blocked by your browser. Allow popups and try again.';
    case 'auth/requires-recent-login':
      return isHindi
        ? 'सुरक्षा कारणों से, कृपया दोबारा साइन इन करें।'
        : 'For your security, please sign in again to continue.';
    case 'auth/expired-action-code':
    case 'auth/invalid-action-code':
      return isHindi
        ? 'यह लिंक समाप्त हो चुका है या अमान्य है। कृपया नया लिंक मंगाएं।'
        : 'This link has expired or is invalid. Please request a new one.';
    case 'auth/missing-password':
      return isHindi ? 'कृपया अपना पासवर्ड दर्ज करें।' : 'Please enter your password.';
    case 'auth/email-not-verified':
      return isHindi
        ? 'आपका खाता अभी सत्यापित नहीं है। कृपया पहले ईमेल लिंक पर क्लिक करें।'
        : 'Your account is not verified yet. Check your inbox and verify before signing in.';
    default:
      break;
  }

  if (!rawMessage || /firebase|auth\/|identitytoolkit|googleapis/i.test(rawMessage)) {
    return defaultMsg;
  }
  return rawMessage;
}

export const SignInPage: React.FC<SignInPageProps> = ({ initialMode = 'login' }) => {
  const { navigate, route } = useRouter();
  const { addToast, refreshProfile, currentUser } = useApp();
  const { isHindi, language, setLanguage } = useTranslation();

  const navigateAfterAuth = (fallbackPath: 'home' | 'onboarding' = 'home') => {
    if (fallbackPath === 'onboarding') {
      try {
        sessionStorage.removeItem(POST_LOGIN_ROUTE_KEY);
      } catch {}
      navigate('onboarding');
      return;
    }
    try {
      const raw = sessionStorage.getItem(POST_LOGIN_ROUTE_KEY);
      if (raw) {
        sessionStorage.removeItem(POST_LOGIN_ROUTE_KEY);
        const saved = JSON.parse(raw) as { path?: string; param?: string; searchParams?: Record<string, string> };
        if (saved?.path) {
          navigate(saved.path, saved.param, saved.searchParams);
          return;
        }
      }
    } catch {}
    navigate('home');
  };

  const getInitialMode = (): 'login' | 'register' | 'forgot-password' => {
    if (route.path === 'signup' || route.path === 'register' || route.path === 'create-account') {
      return 'register';
    }
    if (route.path === 'forgot-password' || route.path === 'reset-password') {
      return 'forgot-password';
    }
    return initialMode;
  };

  const [mode, setMode] = useState<'login' | 'register' | 'verify-email' | 'forgot-password'>(getInitialMode);

  // Saved accounts state
  const [savedAccounts, setSavedAccounts] = useState<SavedAccount[]>([]);
  const [showAccountChooser, setShowAccountChooser] = useState(false);
  const [switchingAccountUid, setSwitchingAccountUid] = useState<string | null>(null);
  const skipChooserOnEntryRef = React.useRef<boolean>(false);
  if (!skipChooserOnEntryRef.current && safeSessionGet('si_skip_account_chooser') === '1') {
    skipChooserOnEntryRef.current = true;
    safeSessionRemove('si_skip_account_chooser');
  }

  useEffect(() => {
    if (mode === 'verify-email') return;
    if (route.path === 'signup' || route.path === 'register' || route.path === 'create-account') {
      setMode('register');
      setShowAccountChooser(false);
    } else if (route.path === 'forgot-password' || route.path === 'reset-password') {
      setMode('forgot-password');
      setShowAccountChooser(false);
    } else if (route.path === 'signin' || route.path === 'login') {
      setMode('login');
      if (skipChooserOnEntryRef.current) {
        setShowAccountChooser(false);
        return;
      }
      const accounts = accountService.getSavedAccounts();
      setSavedAccounts(accounts);
      if (accounts.length > 0 && !currentUser) {
        setShowAccountChooser(true);
      }
    }
  }, [route.path]);

  useEffect(() => {
    const sync = () => {
      const accounts = accountService.getSavedAccounts();
      setSavedAccounts(accounts);
      return accounts;
    };
    const accounts = sync();
    if (!skipChooserOnEntryRef.current && accounts.length > 0 && mode === 'login' && !currentUser) {
      setShowAccountChooser(true);
    }
    window.addEventListener('si_saved_accounts_changed', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('si_saved_accounts_changed', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  // Form fields
  const [identifier, setIdentifier] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [agreeTerms, setAgreeTerms] = useState(false);

  // UI state
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const googleAttemptRef = React.useRef(0);
  const googleFocusTimerRef = React.useRef<number | null>(null);
  const [serverError, setServerError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  // Email verification state
  const [verificationTargetEmail, setVerificationTargetEmail] = useState('');
  const [createdUsername, setCreatedUsername] = useState('');
  const [pendingVerifyPassword, setPendingVerifyPassword] = useState('');
  const [checkingVerification, setCheckingVerification] = useState(false);
  const [resendingEmail, setResendingEmail] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Password reset state
  const [forgotEmail, setForgotEmail] = useState('');
  const [sendingReset, setSendingReset] = useState(false);
  const [resetSentSuccess, setResetSentSuccess] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resolvedResetEmail, setResolvedResetEmail] = useState('');

  // Handle Google OAuth redirect return
  useEffect(() => {
    let active = true;
    authService
      .checkRedirectResult()
      .then(async (res) => {
        if (!active) return;
        if (!res?.userProfile) {
          const redirectErr = authService.getLastRedirectError();
          if (redirectErr) {
            setServerError(
              getFriendlyAuthError(
                redirectErr,
                isHindi,
                isHindi ? 'Google साइन-इन पूरा नहीं हो सका।' : 'Google sign-in could not be completed.'
              )
            );
          }
          return;
        }
        accountService.saveAccount(res.userProfile, undefined, 'google');
        await accountService.snapshotAuthSession();
        void refreshProfile();
        addToast(`Welcome to SocialIndia, ${res.userProfile.displayName || res.userProfile.username}!`, 'success');
        navigateAfterAuth(res.isNewUser || needsUserOnboarding(res.userProfile) ? 'onboarding' : 'home');
      })
      .catch((err) => {
        if (active) {
          setServerError(
            getFriendlyAuthError(
              err,
              isHindi,
              isHindi ? 'Google साइन-इन पूरा नहीं हो सका।' : 'Google sign-in could not be completed.'
            )
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (currentUser && !currentUser.emailVerified && mode !== 'verify-email') {
      if (currentUser.email && !currentUser.email.endsWith('@socialindia.com')) {
        setVerificationTargetEmail(currentUser.email);
        setMode('verify-email');
        setShowAccountChooser(false);
      }
    }
  }, [currentUser]);

  const handleSwitchMode = (newMode: 'login' | 'register' | 'forgot-password') => {
    setMode(newMode);
    setShowAccountChooser(false);
    setServerError('');
    setResetError('');
    setErrors({});
    setTouched({});
    if (newMode === 'login') {
      navigate('signin');
    } else if (newMode === 'register') {
      navigate('create-account');
    } else if (newMode === 'forgot-password') {
      setResetSentSuccess(false);
      if (identifier) setForgotEmail(identifier);
      navigate('forgot-password');
    }
  };

  const validateField = (name: string, value: string): string => {
    if (name === 'identifier' && mode === 'login') {
      if (!value.trim()) return isHindi ? 'ईमेल या यूज़रनेम दर्ज करें' : 'Enter an email or username';
    }
    if (name === 'username' && mode === 'register') {
      if (!value.trim()) return isHindi ? 'यूज़रनेम आवश्यक है' : 'Choose a username';
      if (!/^[a-z0-9_]{3,20}$/.test(value.trim().toLowerCase())) {
        return isHindi ? '3-20 अक्षर (छोटे अक्षर, अंक, _)' : 'Use 3–20 letters, numbers, or underscores';
      }
    }
    if (name === 'displayName' && mode === 'register') {
      if (!value.trim()) return isHindi ? 'नाम दर्ज करें' : 'Enter your name';
    }
    if (name === 'email' && mode === 'register') {
      if (!value.trim()) return isHindi ? 'ईमेल दर्ज करें' : 'Enter an email address';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
        return isHindi ? 'मान्य ईमेल पता दर्ज करें' : 'Enter a valid email address';
      }
    }
    if (name === 'password') {
      if (!value) return isHindi ? 'पासवर्ड दर्ज करें' : 'Enter a password';
      if (mode === 'register' && value.length < 8) {
        return isHindi ? 'कम से कम 8 अक्षर का पासवर्ड बनाएं' : 'Use at least 8 characters';
      }
    }
    if (name === 'confirmPassword' && mode === 'register') {
      if (!value) return isHindi ? 'पासवर्ड पुनः दर्ज करें' : 'Confirm your password';
      if (value !== password) {
        return isHindi ? 'पासवर्ड मेल नहीं खाते' : "Passwords don't match";
      }
    }
    return '';
  };

  const handleBlur = (fieldName: string) => {
    setTouched((prev) => ({ ...prev, [fieldName]: true }));
    const values: Record<string, string> = {
      identifier,
      username,
      displayName,
      email,
      password,
      confirmPassword,
    };
    setErrors((prev) => ({ ...prev, [fieldName]: validateField(fieldName, values[fieldName] || '') }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError('');
    const newErrors: Record<string, string> = {};

    if (mode === 'login') {
      const idErr = validateField('identifier', identifier);
      if (idErr) newErrors.identifier = idErr;
      const passErr = validateField('password', password);
      if (passErr) newErrors.password = passErr;

      setErrors(newErrors);
      setTouched({ identifier: true, password: true });
      if (Object.keys(newErrors).length > 0) return;

      setLoading(true);
      try {
        await accountService.preserveCurrentSession();
        const { userProfile } = await authService.login(identifier.trim().toLowerCase(), password);
        accountService.saveAccount(userProfile, undefined, 'password');
        await accountService.snapshotAuthSession();
        addToast(isHindi ? 'सोशलइंडिया में पुनः स्वागत है!' : 'Welcome back to SocialIndia!', 'success');
        navigateAfterAuth(needsUserOnboarding(userProfile) ? 'onboarding' : 'home');
        void refreshProfile();
      } catch (err: any) {
        if (err.code === 'auth/email-not-verified') {
          setVerificationTargetEmail(err.email || identifier.trim().toLowerCase());
          setPendingVerifyPassword(password);
          setMode('verify-email');
          setResendCooldown(30);
          setServerError(
            isHindi
              ? 'आपका खाता अभी सत्यापित नहीं है। कृपया पहले ईमेल लिंक पर क्लिक करें।'
              : 'Your account is not verified yet. Check your inbox and verify before signing in.'
          );
          return;
        }
        setServerError(
          getFriendlyAuthError(
            err,
            isHindi,
            isHindi ? 'साइन इन नहीं हो सका। कृपया पुनः प्रयास करें।' : 'Sign-in failed. Please try again.'
          )
        );
      } finally {
        setLoading(false);
      }
    } else if (mode === 'register') {
      const dErr = validateField('displayName', displayName);
      if (dErr) newErrors.displayName = dErr;
      const uErr = validateField('username', username);
      if (uErr) newErrors.username = uErr;
      const eErr = validateField('email', email);
      if (eErr) newErrors.email = eErr;
      const pErr = validateField('password', password);
      if (pErr) newErrors.password = pErr;
      const cpErr = validateField('confirmPassword', confirmPassword);
      if (cpErr) newErrors.confirmPassword = cpErr;
      if (!agreeTerms) {
        newErrors.agreeTerms = isHindi
          ? 'कृपया नियमों और गोपनीयता नीति से सहमत हों'
          : 'Please agree to the Terms and Privacy Policy';
      }

      setErrors(newErrors);
      setTouched({
        displayName: true,
        username: true,
        email: true,
        password: true,
        confirmPassword: true,
        agreeTerms: true,
      });
      if (Object.keys(newErrors).length > 0) return;

      setLoading(true);
      try {
        const cleanEmail = email.trim().toLowerCase();
        const cleanUsername = username.trim().toLowerCase();
        const cleanDisplayName = displayName.trim() || cleanUsername;

        await accountService.preserveCurrentSession();
        const { userProfile } = await authService.register(cleanEmail, cleanUsername, cleanDisplayName, password);
        setCreatedUsername(userProfile.username);
        setUsername(userProfile.username);
        setPendingVerifyPassword(password);
        setVerificationTargetEmail(cleanEmail);
        setMode('verify-email');
        setResendCooldown(60);
        addToast(
          isHindi ? `सत्यापन ईमेल ${cleanEmail} पर भेजा गया!` : `Verification email sent to ${cleanEmail}!`,
          'success'
        );
      } catch (err: any) {
        setServerError(
          getFriendlyAuthError(
            err,
            isHindi,
            isHindi ? 'खाता नहीं बन सका। कृपया पुनः प्रयास करें।' : 'Registration failed. Please try again.'
          )
        );
      } finally {
        setLoading(false);
      }
    }
  };

  // Reset "Connecting..." state if user closes the Google popup without signing in
  // or returns via browser Back button (bfcache) without completing redirect sign-in.
  useEffect(() => {
    if (!googleLoading) {
      if (googleFocusTimerRef.current !== null) {
        window.clearTimeout(googleFocusTimerRef.current);
        googleFocusTimerRef.current = null;
      }
      return;
    }

    const handlePageShow = () => {
      googleAttemptRef.current += 1;
      setGoogleLoading(false);
    };

    const handleWindowFocus = () => {
      if (googleFocusTimerRef.current !== null) {
        window.clearTimeout(googleFocusTimerRef.current);
      }
      googleFocusTimerRef.current = window.setTimeout(() => {
        googleAttemptRef.current += 1;
        setGoogleLoading(false);
        googleFocusTimerRef.current = null;
      }, 1200);
    };

    const handleWindowBlur = () => {
      if (googleFocusTimerRef.current !== null) {
        window.clearTimeout(googleFocusTimerRef.current);
        googleFocusTimerRef.current = null;
      }
    };

    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('focus', handleWindowFocus);
      window.removeEventListener('blur', handleWindowBlur);
      if (googleFocusTimerRef.current !== null) {
        window.clearTimeout(googleFocusTimerRef.current);
        googleFocusTimerRef.current = null;
      }
    };
  }, [googleLoading]);

  const handleGoogleAuth = async () => {
    const attemptId = ++googleAttemptRef.current;
    setServerError('');
    setGoogleLoading(true);
    try {
      // Preserve any existing session without awaiting before signInWithGoogle so browsers
      // keep the user click gesture active and do not block the Google sign-in window.
      if (currentUser) {
        void accountService.preserveCurrentSession();
      }
      const { userProfile, isNewUser } = await authService.signInWithGoogle();
      if (googleFocusTimerRef.current !== null) {
        window.clearTimeout(googleFocusTimerRef.current);
        googleFocusTimerRef.current = null;
      }
      accountService.saveAccount(userProfile, undefined, 'google');
      await accountService.snapshotAuthSession();
      addToast(`Welcome to SocialIndia, ${userProfile.displayName || userProfile.username}!`, 'success');
      navigateAfterAuth(isNewUser || needsUserOnboarding(userProfile) ? 'onboarding' : 'home');
      void refreshProfile();
    } catch (err: any) {
      if (attemptId !== googleAttemptRef.current) return;
      if (
        err?.code === 'auth/popup-closed-by-user' ||
        err?.code === 'auth/cancelled-popup-request'
      ) {
        return;
      }
      setServerError(
        getFriendlyAuthError(
          err,
          isHindi,
          isHindi ? 'Google साइन-इन पूरा नहीं हो सका।' : 'Google sign-in failed.'
        )
      );
    } finally {
      if (attemptId === googleAttemptRef.current) {
        setGoogleLoading(false);
      }
    }
  };

  const handleSelectSavedAccount = async (acc: SavedAccount) => {
    setSwitchingAccountUid(acc.uid);
    setServerError('');
    try {
      const res = await accountService.switchToAccount(acc);
      if (res.success) {
        addToast(isHindi ? `स्वागत है, ${acc.displayName}!` : `Welcome back, ${acc.displayName}!`, 'success');
        navigateAfterAuth('home');
        void refreshProfile();
      } else if (res.requiresPassword) {
        setShowAccountChooser(false);
        setIdentifier(acc.username || acc.email);
        setServerError(
          isHindi ? `कृपया @${acc.username} का पासवर्ड दर्ज करें।` : `Enter your password for @${acc.username}.`
        );
      } else if (res.error) {
        setServerError(
          getFriendlyAuthError(
            res.error,
            isHindi,
            isHindi ? 'खाता नहीं बदला जा सका।' : 'Could not switch account.'
          )
        );
      }
    } catch (e: any) {
      setServerError(
        getFriendlyAuthError(
          e,
          isHindi,
          isHindi ? 'खाता नहीं बदला जा सका।' : 'Could not switch account.'
        )
      );
    } finally {
      setSwitchingAccountUid(null);
    }
  };

  const handleRemoveSavedAccount = (e: React.MouseEvent, uid: string) => {
    e.stopPropagation();
    accountService.removeAccount(uid);
    const updated = accountService.getSavedAccounts();
    setSavedAccounts(updated);
    if (updated.length === 0) setShowAccountChooser(false);
  };

  const handleCheckEmailVerified = async () => {
    setCheckingVerification(true);
    setServerError('');
    try {
      if (pendingVerifyPassword && verificationTargetEmail) {
        await accountService.preserveCurrentSession();
        const { userProfile } = await authService.login(verificationTargetEmail, pendingVerifyPassword);
        accountService.saveAccount(userProfile, undefined, 'password');
        await accountService.snapshotAuthSession();
        addToast(
          isHindi ? 'ईमेल सत्यापित हुआ! सोशलइंडिया में स्वागत है।' : 'Email verified! Welcome to SocialIndia.',
          'success'
        );
        navigateAfterAuth(needsUserOnboarding(userProfile) ? 'onboarding' : 'home');
        void refreshProfile();
      } else {
        setIdentifier(verificationTargetEmail);
        setMode('login');
        setServerError(
          isHindi ? 'साइन इन पूरा करने के लिए पासवर्ड दर्ज करें।' : 'Enter your password to complete sign in.'
        );
      }
    } catch (err: any) {
      if (err.code === 'auth/email-not-verified') {
        setServerError(
          isHindi
            ? 'ईमेल अभी सत्यापित नहीं हुआ है। कृपया लिंक पर क्लिक करने के बाद दोबारा जांचें।'
            : 'Email not verified yet. Click the link in your inbox, then check again.'
        );
      } else {
        setServerError(
          getFriendlyAuthError(
            err,
            isHindi,
            isHindi ? 'सत्यापन स्थिति नहीं जांची जा सकी।' : 'Could not check verification status.'
          )
        );
      }
    } finally {
      setCheckingVerification(false);
    }
  };

  const handleResendEmail = async () => {
    if (resendCooldown > 0) return;
    setResendingEmail(true);
    setServerError('');
    try {
      await authService.resendVerificationEmail(verificationTargetEmail, pendingVerifyPassword);
      setResendCooldown(60);
      addToast(
        isHindi
          ? `सत्यापन ईमेल ${verificationTargetEmail} पर पुनः भेजा गया!`
          : `Verification email resent to ${verificationTargetEmail || 'your email'}.`,
        'success'
      );
    } catch (err: any) {
      setServerError(
        getFriendlyAuthError(
          err,
          isHindi,
          isHindi ? 'ईमेल भेजने में विफल।' : 'Failed to resend email.'
        )
      );
    } finally {
      setResendingEmail(false);
    }
  };

  const handleCancelVerification = async () => {
    await authService.logout().catch(() => {});
    setPendingVerifyPassword('');
    setVerificationTargetEmail('');
    handleSwitchMode('login');
  };

  const handleSendPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError('');
    const cleanInput = forgotEmail.trim();
    if (!cleanInput) {
      setResetError(isHindi ? 'अपना ईमेल या यूज़रनेम दर्ज करें।' : 'Enter your registered email or username.');
      return;
    }
    setSendingReset(true);
    try {
      const res = await authService.resetPassword(cleanInput);
      setResolvedResetEmail(res.emailSentTo);
      setResetSentSuccess(true);
      addToast(
        isHindi ? `रीसेट लिंक ${res.emailSentTo} पर भेजा गया!` : `Reset link sent to ${res.emailSentTo}.`,
        'success'
      );
    } catch (err: any) {
      setResetError(
        getFriendlyAuthError(
          err,
          isHindi,
          isHindi ? 'रीसेट लिंक नहीं भेजा जा सका।' : 'Could not send reset email.'
        )
      );
    } finally {
      setSendingReset(false);
    }
  };

  const backTarget = currentUser?.uid || !isAndroidApkWebView() ? 'home' : 'welcome';

  const heading = showAccountChooser
    ? isHindi
      ? 'खाता चुनें'
      : 'Choose an account'
    : mode === 'forgot-password'
      ? isHindi
        ? 'पासवर्ड रीसेट करें'
        : 'Reset password'
      : mode === 'verify-email'
        ? isHindi
          ? 'अपना ईमेल सत्यापित करें'
          : 'Check your inbox'
        : mode === 'register'
          ? isHindi
            ? 'खाता बनाएं'
            : 'Create your account'
          : isHindi
            ? 'वापसी पर स्वागत है'
            : 'Sign in to SocialIndia';

  const subtitle = showAccountChooser
    ? isHindi
      ? 'जारी रखने के लिए सहेजा गया खाता चुनें'
      : 'Select an account to continue'
    : mode === 'forgot-password'
      ? isHindi
        ? 'हम आपके ईमेल पर रीसेट लिंक भेजेंगे'
        : 'We’ll email you a link to reset your password'
      : mode === 'verify-email'
        ? isHindi
          ? 'जारी रखने के लिए अपने ईमेल में दिए गए लिंक पर क्लिक करें'
          : 'Verify your email address to activate your account'
        : mode === 'register'
          ? isHindi
            ? 'वीडियो देखने, साझा करने और जुड़ने के लिए जुड़ें'
            : 'Join India’s own social media and video platform'
          : isHindi
            ? 'जारी रखने के लिए अपनी जानकारी दर्ज करें'
            : 'Continue with your SocialIndia account';

  return (
    <div className="min-h-dvh w-full bg-white sm:bg-[#f6f8fb] dark:bg-[#0f1013] sm:dark:bg-[#0a0b0d] text-slate-900 dark:text-slate-100 font-['Plus_Jakarta_Sans',sans-serif] flex flex-col justify-between">
      {/* Minimal Top Bar */}
      <header className="w-full max-w-5xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between">
        <SocialIndiaLogo size="sm" onClick={() => navigate(backTarget)} />
        <button
          type="button"
          onClick={() => navigate(backTarget)}
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{backTarget === 'home' ? (isHindi ? 'होम' : 'Back to home') : isHindi ? 'वापस' : 'Back'}</span>
        </button>
      </header>

      {/* Main Centered Auth Card */}
      <main className="flex-1 flex items-center justify-center px-5 py-6 sm:py-10">
        <div className="w-full max-w-[420px] sm:bg-white sm:dark:bg-[#14161a] sm:border sm:border-slate-200/90 sm:dark:border-white/[0.08] sm:rounded-2xl sm:p-9 sm:shadow-[0_1px_2px_rgba(15,23,42,0.04),0_16px_40px_-16px_rgba(15,23,42,0.08)]">
          {/* Heading */}
          <div className="mb-7">
            <h1 className="text-[24px] font-semibold tracking-tight text-slate-900 dark:text-white leading-snug">
              {heading}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
              {subtitle}
            </p>
          </div>

          {/* Server / Auth Error */}
          {serverError && (
            <div
              role="alert"
              className="mb-5 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200/80 dark:border-rose-900/60 text-[13px] text-rose-700 dark:text-rose-300 flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" />
              <span className="leading-snug">{serverError}</span>
            </div>
          )}

          {/* SAVED ACCOUNT CHOOSER */}
          {showAccountChooser ? (
            <div className="space-y-5">
              <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border-y border-slate-100 dark:border-white/[0.06]">
                {savedAccounts.map((acc) => (
                  <div
                    key={acc.uid}
                    onClick={() => handleSelectSavedAccount(acc)}
                    className="py-3 px-1.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-white/[0.04] rounded-xl cursor-pointer transition-colors group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {acc.photoURL ? (
                        <img
                          src={acc.photoURL}
                          alt={acc.displayName}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-full object-cover shrink-0 border border-slate-200 dark:border-white/10"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-[#0b57d0] text-white flex items-center justify-center font-semibold text-sm shrink-0">
                          {(acc.displayName || acc.username || 'U').charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {acc.displayName || acc.username}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {acc.email || `@${acc.username}`}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {switchingAccountUid === acc.uid ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[#0b57d0] dark:text-blue-400" />
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => handleRemoveSavedAccount(e, acc.uid)}
                          title={isHindi ? 'खाता हटाएं' : 'Remove account'}
                          aria-label={isHindi ? 'खाता हटाएं' : 'Remove account'}
                          className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg transition-colors opacity-70 sm:opacity-0 sm:group-hover:opacity-100 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() => setShowAccountChooser(false)}
                  className="w-full py-3 px-1.5 flex items-center gap-3 hover:bg-slate-50 dark:hover:bg-white/[0.04] rounded-xl cursor-pointer transition-colors text-sm font-medium text-slate-800 dark:text-slate-200"
                >
                  <div className="w-10 h-10 rounded-full border border-dashed border-slate-300 dark:border-white/20 flex items-center justify-center text-slate-500 dark:text-slate-400 shrink-0">
                    <UserIcon className="w-4 h-4" />
                  </div>
                  <span>{isHindi ? 'अन्य खाते का उपयोग करें' : 'Use another account'}</span>
                </button>
              </div>

              <p className="text-center text-[13px] text-slate-500 dark:text-slate-400">
                {isHindi ? 'सोशलइंडिया पर नए हैं?' : 'New to SocialIndia?'}{' '}
                <button
                  type="button"
                  onClick={() => handleSwitchMode('register')}
                  className="font-semibold text-[#0b57d0] dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {isHindi ? 'खाता बनाएं' : 'Create an account'}
                </button>
              </p>
            </div>
          ) : mode === 'forgot-password' ? (
            /* PASSWORD RESET (Email link only — clean & working) */
            <div className="space-y-5">
              {resetError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200/80 dark:border-rose-900/60 text-[13px] text-rose-700 dark:text-rose-300 flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" />
                  <span className="leading-snug">{resetError}</span>
                </div>
              )}

              {resetSentSuccess ? (
                <div className="space-y-5">
                  <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50 flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div className="text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed">
                      <p>
                        {isHindi ? 'पासवर्ड रीसेट लिंक भेज दिया गया है:' : 'We sent a reset link to'}{' '}
                        <strong className="font-semibold text-slate-900 dark:text-white break-all">
                          {resolvedResetEmail || forgotEmail}
                        </strong>
                        .
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                        {isHindi
                          ? 'ईमेल न दिखे तो स्पैम या जंक फ़ोल्डर देखें।'
                          : "Didn't receive it? Check your spam or junk folder."}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleSwitchMode('login')}
                    className="w-full h-11 rounded-xl bg-[#0b57d0] hover:bg-[#0842a0] dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    {isHindi ? 'साइन इन पर वापस जाएं' : 'Back to sign in'}
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSendPasswordReset} className="space-y-4">
                  <div>
                    <label htmlFor="recovery-email" className={labelClass}>
                      {isHindi ? 'पंजीकृत ईमेल या यूज़रनेम' : 'Email or username'}
                    </label>
                    <input
                      id="recovery-email"
                      type="text"
                      required
                      autoComplete="username"
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      placeholder={isHindi ? 'you@example.com या username' : 'you@example.com or username'}
                      className={inputClass()}
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={sendingReset}
                    className="w-full h-11 rounded-xl bg-[#0b57d0] hover:bg-[#0842a0] dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                  >
                    {sendingReset && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>{isHindi ? 'रीसेट लिंक भेजें' : 'Send reset link'}</span>
                  </button>

                  <p className="text-center text-[13px] text-slate-500 dark:text-slate-400 pt-1">
                    <button
                      type="button"
                      onClick={() => handleSwitchMode('login')}
                      className="font-semibold text-[#0b57d0] dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      {isHindi ? 'साइन इन पर वापस जाएं' : 'Back to sign in'}
                    </button>
                  </p>
                </form>
              )}
            </div>
          ) : mode === 'verify-email' ? (
            /* EMAIL VERIFICATION */
            <div className="space-y-5">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/[0.08] flex items-start gap-3">
                <Mail className="w-5 h-5 text-[#0b57d0] dark:text-blue-400 shrink-0 mt-0.5" />
                <div className="text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed min-w-0">
                  <p>
                    {isHindi ? 'सत्यापन ईमेल भेजा गया है:' : 'We sent a verification link to'}{' '}
                    <strong className="font-semibold text-slate-900 dark:text-white break-all">
                      {verificationTargetEmail || 'your email'}
                    </strong>
                    .
                  </p>
                  {createdUsername && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {isHindi ? 'यूज़रनेम:' : 'Username:'} @{createdUsername}
                    </p>
                  )}
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                    {isHindi
                      ? 'यदि इनबॉक्स में न दिखे तो स्पैम / प्रमोशन्स फ़ोल्डर जांचें।'
                      : 'Check your spam or promotions folder if it does not arrive shortly.'}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={handleCheckEmailVerified}
                  disabled={checkingVerification}
                  className="w-full h-11 rounded-xl bg-[#0b57d0] hover:bg-[#0842a0] dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                >
                  {checkingVerification ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>{isHindi ? 'मैंने ईमेल सत्यापित कर लिया है' : "I've verified my email"}</span>
                </button>

                <button
                  type="button"
                  onClick={handleResendEmail}
                  disabled={resendCooldown > 0 || resendingEmail}
                  className="w-full h-10 rounded-xl border border-slate-300 dark:border-white/[0.14] hover:bg-slate-50 dark:hover:bg-white/[0.04] text-slate-800 dark:text-slate-200 text-[13px] font-medium transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  {resendingEmail ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RotateCw className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {resendCooldown > 0
                      ? `${isHindi ? 'पुनः भेजें' : 'Resend email'} (${resendCooldown}s)`
                      : isHindi
                        ? 'ईमेल पुनः भेजें'
                        : 'Resend email'}
                  </span>
                </button>
              </div>

              <p className="text-center text-[13px] text-slate-500 dark:text-slate-400">
                <button
                  type="button"
                  onClick={handleCancelVerification}
                  className="font-semibold text-[#0b57d0] dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {isHindi ? 'किसी अन्य खाते से साइन इन करें' : 'Use a different account'}
                </button>
              </p>
            </div>
          ) : (
            /* SIGN IN / CREATE ACCOUNT */
            <div className="space-y-5">
              {/* Primary OAuth Button */}
              <button
                type="button"
                onClick={handleGoogleAuth}
                disabled={loading || googleLoading}
                className="w-full h-11 rounded-xl bg-white dark:bg-[#1c1f24] hover:bg-slate-50 dark:hover:bg-[#23272e] border border-slate-300 dark:border-white/[0.14] text-slate-800 dark:text-slate-100 text-sm font-medium transition-colors flex items-center justify-center gap-2.5 disabled:opacity-60 cursor-pointer"
              >
                {googleLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#0b57d0] dark:text-blue-400" />
                ) : (
                  <GoogleMark />
                )}
                <span>
                  {googleLoading
                    ? isHindi
                      ? 'Google से जुड़ रहे हैं...'
                      : 'Connecting...'
                    : mode === 'login'
                      ? isHindi
                        ? 'Google के साथ जारी रखें'
                        : 'Continue with Google'
                      : isHindi
                        ? 'Google के साथ खाता बनाएं'
                        : 'Sign up with Google'}
                </span>
              </button>

              {/* Hairline Divider */}
              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200 dark:bg-white/[0.08]" />
                <span className="text-xs text-slate-400 dark:text-slate-500">
                  {isHindi ? 'या' : 'or'}
                </span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-white/[0.08]" />
              </div>

              {/* Email / Username Form */}
              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                {mode === 'register' ? (
                  <>
                    <div>
                      <label htmlFor="reg-displayname" className={labelClass}>
                        {isHindi ? 'पूरा नाम या चैनल नाम' : 'Full name'}
                      </label>
                      <input
                        id="reg-displayname"
                        type="text"
                        autoComplete="name"
                        value={displayName}
                        onChange={(e) => {
                          setDisplayName(e.target.value);
                          if (errors.displayName) setErrors((prev) => ({ ...prev, displayName: '' }));
                        }}
                        onBlur={() => handleBlur('displayName')}
                        placeholder={isHindi ? 'जैसे: आरव शर्मा' : 'Your name or channel name'}
                        className={inputClass(Boolean(errors.displayName && touched.displayName))}
                      />
                      {errors.displayName && touched.displayName && (
                        <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">{errors.displayName}</p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="reg-username" className={labelClass}>
                        {isHindi ? 'यूज़रनेम' : 'Username'}
                      </label>
                      <div className="relative">
                        <span
                          aria-hidden="true"
                          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400 dark:text-slate-500 pointer-events-none"
                        >
                          @
                        </span>
                        <input
                          id="reg-username"
                          type="text"
                          autoComplete="username"
                          value={username}
                          onChange={(e) => {
                            setUsername(e.target.value);
                            if (errors.username) setErrors((prev) => ({ ...prev, username: '' }));
                          }}
                          onBlur={() => handleBlur('username')}
                          placeholder="bharat_creator"
                          className={`${inputClass(Boolean(errors.username && touched.username))} pl-8`}
                        />
                      </div>
                      {errors.username && touched.username && (
                        <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">{errors.username}</p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="reg-email" className={labelClass}>
                        {isHindi ? 'ईमेल पता' : 'Email address'}
                      </label>
                      <input
                        id="reg-email"
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          if (errors.email) setErrors((prev) => ({ ...prev, email: '' }));
                        }}
                        onBlur={() => handleBlur('email')}
                        placeholder="you@example.com"
                        className={inputClass(Boolean(errors.email && touched.email))}
                      />
                      {errors.email && touched.email && (
                        <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">{errors.email}</p>
                      )}
                    </div>
                  </>
                ) : (
                  <div>
                    <label htmlFor="auth-identifier" className={labelClass}>
                      {isHindi ? 'ईमेल या यूज़रनेम' : 'Email or username'}
                    </label>
                    <input
                      id="auth-identifier"
                      type="text"
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => {
                        setIdentifier(e.target.value);
                        if (errors.identifier) setErrors((prev) => ({ ...prev, identifier: '' }));
                      }}
                      onBlur={() => handleBlur('identifier')}
                      placeholder={isHindi ? 'you@example.com या username' : 'you@example.com or username'}
                      className={inputClass(Boolean(errors.identifier && touched.identifier))}
                    />
                    {errors.identifier && touched.identifier && (
                      <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">{errors.identifier}</p>
                    )}
                  </div>
                )}

                {/* Password */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="auth-password" className="text-[13px] font-medium text-slate-700 dark:text-slate-300">
                      {isHindi ? 'पासवर्ड' : 'Password'}
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => handleSwitchMode('forgot-password')}
                        className="text-xs font-medium text-[#0b57d0] dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        {isHindi ? 'पासवर्ड भूल गए?' : 'Forgot password?'}
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (errors.password) setErrors((prev) => ({ ...prev, password: '' }));
                      }}
                      onBlur={() => handleBlur('password')}
                      placeholder={
                        mode === 'login'
                          ? isHindi
                            ? 'अपना पासवर्ड दर्ज करें'
                            : 'Enter your password'
                          : isHindi
                            ? 'कम से कम 8 अक्षर'
                            : 'At least 8 characters'
                      }
                      className={`${inputClass(Boolean(errors.password && touched.password))} pr-11`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {errors.password && touched.password && (
                    <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">{errors.password}</p>
                  )}
                </div>

                {/* Confirm Password (Register only) */}
                {mode === 'register' && (
                  <>
                    <div>
                      <label htmlFor="reg-confirm-password" className={labelClass}>
                        {isHindi ? 'पासवर्ड की पुष्टि करें' : 'Confirm password'}
                      </label>
                      <div className="relative">
                        <input
                          id="reg-confirm-password"
                          type={showConfirmPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={(e) => {
                            setConfirmPassword(e.target.value);
                            if (errors.confirmPassword) setErrors((prev) => ({ ...prev, confirmPassword: '' }));
                          }}
                          onBlur={() => handleBlur('confirmPassword')}
                          placeholder={isHindi ? 'पासवर्ड दोबारा दर्ज करें' : 'Re-enter your password'}
                          className={`${inputClass(Boolean(errors.confirmPassword && touched.confirmPassword))} pr-11`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                          aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
                        >
                          {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      {errors.confirmPassword && touched.confirmPassword && (
                        <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">{errors.confirmPassword}</p>
                      )}
                    </div>

                    <div>
                      <label className="flex items-start gap-2.5 cursor-pointer select-none pt-0.5">
                        <input
                          type="checkbox"
                          checked={agreeTerms}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setAgreeTerms(checked);
                            if (checked) {
                              setErrors((prev) => {
                                if (!prev.agreeTerms) return prev;
                                const next = { ...prev };
                                delete next.agreeTerms;
                                return next;
                              });
                            }
                          }}
                          className="mt-0.5 w-4 h-4 rounded accent-[#0b57d0]"
                        />
                        <span className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          {isHindi ? (
                            <>
                              मैं सोशलइंडिया के{' '}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigate('terms');
                                }}
                                className="text-[#0b57d0] dark:text-blue-400 font-medium hover:underline"
                              >
                                नियमों
                              </button>{' '}
                              और{' '}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigate('privacy');
                                }}
                                className="text-[#0b57d0] dark:text-blue-400 font-medium hover:underline"
                              >
                                गोपनीयता नीति
                              </button>{' '}
                              से सहमत हूँ।
                            </>
                          ) : (
                            <>
                              I agree to SocialIndia&apos;s{' '}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigate('terms');
                                }}
                                className="text-[#0b57d0] dark:text-blue-400 font-medium hover:underline"
                              >
                                Terms
                              </button>{' '}
                              and{' '}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigate('privacy');
                                }}
                                className="text-[#0b57d0] dark:text-blue-400 font-medium hover:underline"
                              >
                                Privacy Policy
                              </button>
                              .
                            </>
                          )}
                        </span>
                      </label>
                      {errors.agreeTerms && touched.agreeTerms && (
                        <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">{errors.agreeTerms}</p>
                      )}
                    </div>
                  </>
                )}

                {/* Primary Submit */}
                <button
                  type="submit"
                  disabled={loading || googleLoading}
                  className="w-full h-11 rounded-xl bg-[#0b57d0] hover:bg-[#0842a0] dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer mt-2"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {mode === 'login'
                      ? isHindi
                        ? 'साइन इन करें'
                        : 'Sign in'
                      : isHindi
                        ? 'खाता बनाएं'
                        : 'Create account'}
                  </span>
                </button>
              </form>

              {/* Mode Switch Footer */}
              <div className="pt-1 text-center text-[13px] text-slate-500 dark:text-slate-400 space-y-2">
                {mode === 'login' ? (
                  <>
                    <p>
                      {isHindi ? 'नया खाता चाहिए?' : "Don't have an account?"}{' '}
                      <button
                        type="button"
                        onClick={() => handleSwitchMode('register')}
                        className="font-semibold text-[#0b57d0] dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        {isHindi ? 'खाता बनाएं' : 'Create account'}
                      </button>
                    </p>
                    {savedAccounts.length > 0 && (
                      <p>
                        <button
                          type="button"
                          onClick={() => setShowAccountChooser(true)}
                          className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:underline cursor-pointer"
                        >
                          {isHindi ? 'सहेजे गए खाते देखें' : 'Choose a saved account'}
                        </button>
                      </p>
                    )}
                  </>
                ) : (
                  <p>
                    {isHindi ? 'पहले से खाता है?' : 'Already have an account?'}{' '}
                    <button
                      type="button"
                      onClick={() => handleSwitchMode('login')}
                      className="font-semibold text-[#0b57d0] dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      {isHindi ? 'साइन इन करें' : 'Sign in'}
                    </button>
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Quiet Minimal Footer */}
      <footer className="w-full max-w-5xl mx-auto px-5 sm:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-1.5">
          <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
          <select
            value={language === 'hi' ? 'hi' : 'en'}
            onChange={(e) => setLanguage(e.target.value as LanguageCode)}
            aria-label="Change language"
            className="bg-transparent text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white py-1 pr-2 rounded-md border-0 focus:outline-none focus:ring-1 focus:ring-slate-300 dark:focus:ring-slate-700 cursor-pointer"
          >
            <option value="en" className="dark:bg-[#14161a] text-slate-900 dark:text-white">English (India)</option>
            <option value="hi" className="dark:bg-[#14161a] text-slate-900 dark:text-white">हिन्दी (भारत)</option>
          </select>
        </div>

        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => navigate('help')}
            className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            {isHindi ? 'सहायता' : 'Help'}
          </button>
          <button
            type="button"
            onClick={() => navigate('privacy')}
            className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            {isHindi ? 'गोपनीयता' : 'Privacy'}
          </button>
          <button
            type="button"
            onClick={() => navigate('terms')}
            className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            {isHindi ? 'शर्तें' : 'Terms'}
          </button>
        </div>
      </footer>
    </div>
  );
};
