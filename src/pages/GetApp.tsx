import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  Clapperboard,
  Copy,
  Download,
  Globe,
  PlayCircle,
  RefreshCw,
  Share2,
  ShieldCheck,
  Smartphone,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useRouter } from '../hooks/useRouter';
import { useTranslation } from '../i18n';
import {
  AndroidAppUpdateConfig,
  CHECK_APP_UPDATE_EVENT,
  DEFAULT_RELEASE_APK_URL,
  NATIVE_MANIFEST_UPDATED_EVENT,
  OPEN_AND_START_APP_UPDATE_EVENT,
  fetchLatestApkReleaseInfo,
  getInstalledAndroidAppInfo,
  isUpdateAvailable,
  triggerApkInstall,
} from '../services/appUpdateService';
import { SITE_URL } from '../utils/seo';
import { userService } from '../services/userService';
import { isAndroidApkWebView } from '../utils/mediaDownloadShare';

const SHARE_APP_DOWNLOAD_URL = `${SITE_URL}/download-app`;

const BrandPlayMark: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    aria-hidden="true"
    className={`${className} shrink-0`}
  >
    <defs>
      <linearGradient id="siGetAppMarkGrad" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#1670f0" />
        <stop offset="100%" stopColor="#0847b2" />
      </linearGradient>
    </defs>
    <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#siGetAppMarkGrad)" />
    <path
      d="M25.5 21.2c0-1.65 1.8-2.67 3.22-1.82l16.95 10.14a2.12 2.12 0 0 1 0 3.64L28.72 43.3c-1.42.85-3.22-.17-3.22-1.82V21.2Z"
      fill="#ffffff"
    />
  </svg>
);

interface ReleaseHighlight {
  icon: React.ComponentType<{ className?: string }>;
  titleEn: string;
  titleHi: string;
  descEn: string;
  descHi: string;
}

const RELEASE_HIGHLIGHTS: ReleaseHighlight[] = [
  {
    icon: Award,
    titleEn: 'Daily Missions & Rewards',
    titleHi: 'डेली मिशन और रिवॉर्ड्स',
    descEn: 'Clean missions page to earn daily points by watching, liking, commenting, and uploading.',
    descHi: 'वीडियो देखने, लाइक, कमेंट और अपलोड पर रोज़ाना पॉइंट्स कमाने का नया क्लीन पेज।',
  },
  {
    icon: ShieldCheck,
    titleEn: 'Sign-in Security & Stability',
    titleHi: 'साइन-इन सुरक्षा और बग फ़िक्स',
    descEn: 'Stronger sign-in protection, fair-play checks, and reliability improvements.',
    descHi: 'बेहतर साइन-इन सुरक्षा, फेयर-प्ले जांच और परफ़ॉर्मेंस सुधार।',
  },
  {
    icon: Clapperboard,
    titleEn: 'Cleaner Creator Studio',
    titleHi: 'बेहतर क्रिएटर स्टूडियो',
    descEn: 'Streamlined layout and smoother mobile navigation for managing videos and Clips.',
    descHi: 'वीडियो और क्लिप्स मैनेज करने के लिए साफ़ इंटरफ़ेस और स्मूद नेविगेशन।',
  },
  {
    icon: TrendingUp,
    titleEn: 'Monetization Progress',
    titleHi: 'मोनेटाइज़ेशन प्रोग्रेस ट्रैकिंग',
    descEn: 'Track your live creator eligibility milestones directly from Studio.',
    descHi: 'स्टूडियो में अपनी मोनेटाइज़ेशन योग्यता की लाइव प्रगति देखें।',
  },
  {
    icon: PlayCircle,
    titleEn: 'Video, Clips & Scroll Fixes',
    titleHi: 'वीडियो, क्लिप्स और स्क्रॉल फ़िक्स',
    descEn: 'Smoother playback and resolved the mobile home-feed scroll lock issue.',
    descHi: 'तेज़ प्लेबैक और मोबाइल होम पेज स्क्रॉल फ़्रीज़ समस्या का समाधान।',
  },
];

function startSameTabApkDownload(apkUrl: string, versionName: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const resolved =
    apkUrl && /^https?:\/\//i.test(apkUrl.trim()) ? apkUrl.trim() : DEFAULT_RELEASE_APK_URL;
  try {
    const anchor = document.createElement('a');
    anchor.href = resolved;
    anchor.download = `SocialIndia-v${versionName || 'latest'}.apk`;
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } catch {
    window.location.assign(resolved);
  }
}

export const GetAppPage: React.FC = () => {
  const { currentUser } = useApp();
  const { navigate } = useRouter();
  const { isHindi, language, setLanguage } = useTranslation();

  const [releaseInfo, setReleaseInfo] = useState<AndroidAppUpdateConfig | null>(null);
  const [downloadPhase, setDownloadPhase] = useState<'starting' | 'started'>('starting');
  const [copied, setCopied] = useState(false);

  const hasAutoStartedRef = useRef(false);
  const installedAppInfo = getInstalledAndroidAppInfo();
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const resolveFastApkTarget = useCallback(async (): Promise<{ url: string; version: string }> => {
    try {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timeoutId = window.setTimeout(() => controller?.abort(), 700);
      const res = await fetch(`/app-version.json?t=${Date.now()}`, {
        cache: 'no-store',
        signal: controller?.signal,
      }).finally(() => window.clearTimeout(timeoutId));
      if (res.ok) {
        const data = (await res.json()) as { apkUrl?: string; latestVersionName?: string };
        const url =
          typeof data?.apkUrl === 'string' && /^https?:\/\//i.test(data.apkUrl.trim())
            ? data.apkUrl.trim()
            : DEFAULT_RELEASE_APK_URL;
        const version =
          typeof data?.latestVersionName === 'string' && data.latestVersionName.trim()
            ? data.latestVersionName.trim()
            : '2.1.0';
        return { url, version };
      }
    } catch {
      // Fall back immediately to default release APK URL
    }
    return { url: DEFAULT_RELEASE_APK_URL, version: '2.1.0' };
  }, []);

  useEffect(() => {
    let active = true;

    fetchLatestApkReleaseInfo()
      .then((info) => {
        if (active) setReleaseInfo(info);
      })
      .catch(() => {});

    // Automatically start APK download as soon as a browser visitor opens this link
    if (!installedAppInfo.isAndroidApk && !hasAutoStartedRef.current) {
      hasAutoStartedRef.current = true;
      resolveFastApkTarget().then(({ url, version }) => {
        if (!active) return;
        startSameTabApkDownload(url, version);
        setDownloadPhase('started');
        if (currentUser?.uid) {
          userService.recordApkDownload(currentUser.uid).catch(() => {});
        }
      });
    }

    const onNativeManifest = (evt: Event) => {
      const detail = (evt as CustomEvent<AndroidAppUpdateConfig>).detail;
      if (detail && active) setReleaseInfo(detail);
    };

    window.addEventListener(NATIVE_MANIFEST_UPDATED_EVENT, onNativeManifest);
    return () => {
      active = false;
      window.removeEventListener(NATIVE_MANIFEST_UPDATED_EVENT, onNativeManifest);
    };
  }, [installedAppInfo.isAndroidApk, resolveFastApkTarget, currentUser?.uid]);

  const latestVersionName = releaseInfo?.latestVersionName || '2.1.0';
  const latestVersionCode = releaseInfo?.latestVersionCode || 11;
  const resolvedApkUrl = releaseInfo?.apkUrl || DEFAULT_RELEASE_APK_URL;
  const hasUpdate =
    installedAppInfo.isAndroidApk &&
    isUpdateAvailable(installedAppInfo.versionCode, releaseInfo, true);

  const handleManualDownload = () => {
    if (currentUser?.uid) {
      userService.recordApkDownload(currentUser.uid).catch(() => {});
    }
    if (installedAppInfo.isAndroidApk) {
      triggerApkInstall(resolvedApkUrl, latestVersionName);
      return;
    }
    startSameTabApkDownload(resolvedApkUrl, latestVersionName);
    setDownloadPhase('started');
  };

  const handleCopyShareLink = async () => {
    let success = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(SHARE_APP_DOWNLOAD_URL);
        success = true;
      }
    } catch {
      success = false;
    }

    if (!success && typeof document !== 'undefined') {
      try {
        const input = document.createElement('textarea');
        input.value = SHARE_APP_DOWNLOAD_URL;
        input.setAttribute('readonly', 'true');
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        success = document.execCommand('copy');
        input.remove();
      } catch {
        success = false;
      }
    }

    if (success) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    }
  };

  const handleNativeShare = async () => {
    try {
      await navigator.share({
        title: isHindi ? 'SocialIndia Android ऐप डाउनलोड करें' : 'Download SocialIndia for Android',
        text: isHindi
          ? `SocialIndia v${latestVersionName} डाउनलोड करें — नए डेली मिशन और परफ़ॉर्मेंस अपडेट्स के साथ।`
          : `Download SocialIndia v${latestVersionName} for Android — with Daily Missions & New Year updates.`,
        url: SHARE_APP_DOWNLOAD_URL,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  return (
    <div className="min-h-[100dvh] w-full overflow-x-hidden bg-white dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 font-['Plus_Jakarta_Sans',sans-serif] flex flex-col">
      {/* Clean Minimal Top Bar */}
      <header className="w-full border-b border-slate-200 dark:border-slate-800/80 bg-white/95 dark:bg-[#0b0e14]/95">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate(currentUser?.uid || !isAndroidApkWebView() ? 'home' : 'welcome')}
            className="inline-flex items-center gap-2.5 cursor-pointer select-none"
          >
            <BrandPlayMark className="w-8 h-8" />
            <span className="text-[20px] font-extrabold tracking-tight leading-none">
              <span className="text-slate-900 dark:text-white">Social</span>
              <span className="text-[#2563eb] dark:text-[#3b82f6]">India</span>
            </span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLanguage(language === 'hi' ? 'en' : 'hi')}
              aria-label={isHindi ? 'Switch language to English' : 'भाषा हिन्दी में बदलें'}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span>{isHindi ? 'English' : 'हिन्दी'}</span>
            </button>

            <button
              type="button"
              onClick={() => navigate(currentUser?.uid ? 'home' : 'signin')}
              className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-white/[0.06] text-xs font-semibold text-slate-900 dark:text-white transition-colors cursor-pointer"
            >
              {currentUser?.uid
                ? isHindi
                  ? 'होम खोलें'
                  : 'Open app'
                : isHindi
                  ? 'साइन इन'
                  : 'Sign in'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-12">
        {/* Two-column Hero + Release Notes */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          {/* Left: Primary Download Section */}
          <section className="lg:col-span-6 space-y-6">
            <div className="flex items-center gap-4">
              <img
                src="/icon-192.png"
                alt="SocialIndia Android App"
                className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white object-cover shrink-0"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = '/apple-touch-icon.png';
                }}
              />
              <div className="min-w-0">
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
                  SocialIndia for Android
                </h1>
                <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                  v{latestVersionName} · Build {latestVersionCode} · Android 7.0+
                </p>
              </div>
            </div>

            <p className="text-sm sm:text-[15px] text-slate-600 dark:text-slate-300 leading-relaxed max-w-lg">
              {isHindi
                ? 'वीडियो और क्लिप्स देखें, रोज़ाना के मिशन पूरे करें और अपने क्रिएटर चैनल को आसानी से मैनेज करें — सीधे आधिकारिक Android ऐप पर।'
                : 'Watch videos and Clips, complete daily missions, and manage your creator channel smoothly in the official SocialIndia Android app.'}
            </p>

            {/* Primary Action */}
            <div className="space-y-3 max-w-md">
              {installedAppInfo.isAndroidApk ? (
                hasUpdate ? (
                  <button
                    type="button"
                    onClick={() =>
                      window.dispatchEvent(new CustomEvent(OPEN_AND_START_APP_UPDATE_EVENT))
                    }
                    className="w-full h-12 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors active:scale-[0.99]"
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
                    className="w-full h-12 px-5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-200 text-white dark:text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors active:scale-[0.99]"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>{isHindi ? 'अपडेट चेक करें' : 'Check for updates'}</span>
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={handleManualDownload}
                  className="w-full h-12 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors active:scale-[0.99]"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {downloadPhase === 'started'
                      ? isHindi
                        ? `फिर से डाउनलोड करें (v${latestVersionName})`
                        : `Download APK again (v${latestVersionName})`
                      : isHindi
                        ? `Android ऐप डाउनलोड करें (v${latestVersionName})`
                        : `Download APK (v${latestVersionName})`}
                  </span>
                </button>
              )}

              {/* Status line */}
              {!installedAppInfo.isAndroidApk ? (
                <div className="flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      downloadPhase === 'started'
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-slate-400'
                    }`}
                  />
                  <span>
                    {downloadPhase === 'starting'
                      ? isHindi
                        ? 'डाउनलोड शुरू हो रहा है...'
                        : 'Starting download automatically...'
                      : isHindi
                        ? 'डाउनलोड शुरू हो गया है। पूरा होने पर नोटिफिकेशन से APK खोलें।'
                        : 'Download started. Open the APK from your notification bar once finished.'}
                  </span>
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {isHindi
                    ? `इंस्टॉल वर्शन: v${installedAppInfo.versionName} (Build ${installedAppInfo.versionCode})`
                    : `Installed version: v${installedAppInfo.versionName} (Build ${installedAppInfo.versionCode})`}
                </p>
              )}

              {/* Secondary Copy / Share Actions */}
              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="flex-1 h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-white/[0.05] text-slate-800 dark:text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>{isHindi ? 'लिंक कॉपी हो गया' : 'Link copied'}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                      <span>{isHindi ? 'लिंक कॉपी करें' : 'Copy link'}</span>
                    </>
                  )}
                </button>

                {canNativeShare && (
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-white/[0.05] text-slate-800 dark:text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                    <span>{isHindi ? 'शेयर' : 'Share'}</span>
                  </button>
                )}

                {installedAppInfo.isAndroidApk && installedAppInfo.hasNativeUpdater && (
                  <button
                    type="button"
                    onClick={() => triggerApkInstall(resolvedApkUrl, latestVersionName)}
                    className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-white/[0.05] text-slate-800 dark:text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'APK' : 'APK'}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="pt-2 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Smartphone className="w-4 h-4 text-slate-400 shrink-0" />
              <span>
                {isHindi
                  ? 'आधिकारिक SocialIndia Release APK · सीधे सुरक्षित डाउनलोड'
                  : 'Official SocialIndia Release APK · Direct verified download'}
              </span>
            </div>
          </section>

          {/* Right: What's New Card */}
          <section className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#11151d] overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                  {isHindi ? `नए अपडेट · v${latestVersionName}` : `What's new · v${latestVersionName}`}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isHindi ? '31 दिसंबर 2026 · न्यू ईयर अपडेट' : '31 Dec 2026 · New Year Update'}
                </p>
              </div>
              <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 shrink-0">
                {isHindi ? 'लेटेस्ट' : 'Latest'}
              </span>
            </div>

            <ul className="divide-y divide-slate-200/80 dark:divide-slate-800">
              {RELEASE_HIGHLIGHTS.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.titleEn} className="px-5 py-3.5 flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-white dark:bg-[#171c26] border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-center shrink-0 mt-0.5">
                      <Icon className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-slate-900 dark:text-white">
                        {isHindi ? item.titleHi : item.titleEn}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                        {isHindi ? item.descHi : item.descEn}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>

        {/* Clean 3-Step Install Strip (browser visitors only) */}
        {!installedAppInfo.isAndroidApk && (
          <section className="pt-8 border-t border-slate-200 dark:border-slate-800 space-y-5">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {isHindi ? 'इंस्टॉल कैसे करें' : 'How to install'}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl bg-white dark:bg-[#11151d]">
              <div className="p-5 space-y-1.5">
                <span className="text-xs font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                  01
                </span>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {isHindi ? 'डाउनलोड की पुष्टि करें' : 'Confirm download'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {isHindi
                    ? 'अगर ब्राउज़र पूछे तो "Download anyway" पर टैप करें।'
                    : 'If your browser prompts you, tap "Download anyway".'}
                </p>
              </div>
              <div className="p-5 space-y-1.5">
                <span className="text-xs font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                  02
                </span>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {isHindi ? 'APK फ़ाइल खोलें' : 'Open the APK file'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {isHindi
                    ? 'नोटिफिकेशन या Downloads से app-release.apk पर टैप करें।'
                    : 'Tap app-release.apk from notifications or Downloads.'}
                </p>
              </div>
              <div className="p-5 space-y-1.5">
                <span className="text-xs font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                  03
                </span>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {isHindi ? 'इंस्टॉल करें और साइन इन करें' : 'Install & sign in'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {isHindi
                    ? 'मांगने पर "Allow from this source" ऑन करें और Install दबाएं।'
                    : 'Allow "Install unknown apps" if asked, then tap Install.'}
                </p>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Clean Minimal Footer */}
      <footer className="w-full border-t border-slate-200 dark:border-slate-800/80 py-6">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span>© 2026 SocialIndia</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigate('privacy')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              {isHindi ? 'गोपनीयता नीति' : 'Privacy'}
            </button>
            <button
              type="button"
              onClick={() => navigate('terms')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              {isHindi ? 'शर्तें' : 'Terms'}
            </button>
            <button
              type="button"
              onClick={() => navigate('help')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              {isHindi ? 'सहायता' : 'Help'}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
