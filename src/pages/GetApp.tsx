import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileDown,
  Globe,
  RefreshCw,
  Share2,
  ShieldCheck,
  Smartphone,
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

const BrandPlayMark: React.FC<{ className?: string }> = ({ className = 'w-9 h-9' }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    aria-hidden="true"
    className={`${className} shrink-0 drop-shadow-[0_6px_14px_rgba(11,87,208,0.28)]`}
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
            : '2.0.0';
        return { url, version };
      }
    } catch {
      // Fall back immediately to default release APK URL
    }
    return { url: DEFAULT_RELEASE_APK_URL, version: '2.0.0' };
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

  const latestVersionName = releaseInfo?.latestVersionName || '2.0.0';
  const latestVersionCode = releaseInfo?.latestVersionCode || 10;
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
          ? 'SocialIndia Android ऐप डाउनलोड करें और वीडियो, क्लिप्स व क्रिएटर्स से जुड़ें।'
          : 'Get the official SocialIndia Android app — Get Out. Get Social.',
        url: SHARE_APP_DOWNLOAD_URL,
      });
    } catch {
      // User dismissed native share sheet
    }
  };

  return (
    <div className="relative min-h-[100dvh] w-full overflow-x-hidden bg-gradient-to-b from-[#eff5fd] via-[#f7faff] to-[#ebf2ff] dark:from-[#090d16] dark:via-[#0d1424] dark:to-[#080c14] text-[#0f172a] dark:text-slate-100 font-['Plus_Jakarta_Sans',sans-serif] flex flex-col">
      {/* Ambient Wash */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-[520px] h-[340px] rounded-full bg-blue-400/12 dark:bg-blue-500/10 blur-3xl" />
        <div className="absolute bottom-0 right-0 w-[380px] h-[280px] rounded-full bg-sky-300/15 dark:bg-indigo-600/10 blur-3xl" />
      </div>

      {/* Top Bar */}
      <header className="relative z-20 w-full max-w-5xl mx-auto px-4 sm:px-8 pt-4 sm:pt-6 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(currentUser?.uid || !isAndroidApkWebView() ? 'home' : 'welcome')}
          className="inline-flex items-center gap-2.5 cursor-pointer select-none"
        >
          <BrandPlayMark className="w-9 h-9" />
          <span className="text-[22px] font-extrabold tracking-tight leading-none flex items-center">
            <span className="text-[#0f172a] dark:text-white">Social</span>
            <span className="text-[#2563eb] dark:text-[#3b82f6]">India</span>
          </span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLanguage(language === 'hi' ? 'en' : 'hi')}
            aria-label={isHindi ? 'Switch language to English' : 'भाषा हिन्दी में बदलें'}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 rounded-full text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-[#0b57d0] dark:text-[#60a5fa]" />
            <span>{isHindi ? 'English' : 'हिन्दी'}</span>
          </button>

          <button
            type="button"
            onClick={() => navigate(currentUser?.uid ? 'home' : 'signin')}
            className="min-h-[36px] px-4 rounded-full bg-white/90 dark:bg-slate-800/90 hover:bg-white dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-xs font-bold text-[#0f172a] dark:text-white transition-colors cursor-pointer"
          >
            {currentUser?.uid
              ? isHindi
                ? 'होम पर जाएं'
                : 'Open App'
              : isHindi
                ? 'साइन इन'
                : 'Sign In'}
          </button>
        </div>
      </header>

      {/* Main Install Screen */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-7 sm:py-10">
        <div className="w-full max-w-[460px] rounded-3xl bg-white/95 dark:bg-[#111827]/95 border border-slate-200/80 dark:border-slate-800 shadow-[0_24px_60px_-18px_rgba(15,23,42,0.14)] dark:shadow-[0_24px_60px_-18px_rgba(0,0,0,0.6)] p-6 sm:p-8 flex flex-col items-center text-center">
          <img
            src="/icon-192.png"
            alt="SocialIndia Android App"
            className="w-20 h-20 rounded-[22px] border border-slate-200 dark:border-slate-700 bg-white object-cover shadow-md"
            onError={(e) => {
              (e.target as HTMLImageElement).src = '/apple-touch-icon.png';
            }}
          />

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <h1 className="text-2xl sm:text-[26px] font-extrabold tracking-tight text-[#0f172a] dark:text-white">
              SocialIndia for Android
            </h1>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-bold tabular-nums">
              v{latestVersionName}
            </span>
          </div>

          {!installedAppInfo.isAndroidApk ? (
            <div className="mt-4 w-full rounded-2xl bg-blue-50/90 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-800/70 px-4 py-3.5 text-left flex items-start gap-3">
              {downloadPhase === 'starting' ? (
                <Download className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5 animate-bounce" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <p className="text-xs sm:text-[13px] font-bold text-slate-900 dark:text-white">
                  {downloadPhase === 'starting'
                    ? isHindi
                      ? 'ऐप डाउनलोड शुरू हो रहा है...'
                      : 'Starting app download...'
                    : isHindi
                      ? 'SocialIndia APK डाउनलोड शुरू हो गया है!'
                      : 'Download started — check your Downloads!'}
                </p>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {isHindi
                    ? 'डाउनलोड पूरा होते ही फाइल पर टैप करें — Android इंस्टॉल स्क्रीन अपने आप खुल जाएगी।'
                    : 'When the download finishes, tap Open on the APK notification to launch the Android Install screen.'}
                </p>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-sm tabular-nums">
              {isHindi
                ? `इंस्टॉल वर्शन: v${installedAppInfo.versionName} (Build ${installedAppInfo.versionCode}) • लेटेस्ट: v${latestVersionName} (Build ${latestVersionCode})`
                : `Installed: v${installedAppInfo.versionName} (Build ${installedAppInfo.versionCode}) • Latest: v${latestVersionName} (Build ${latestVersionCode})`}
            </p>
          )}

          {/* 3-Step Install Guide (visible for browser downloads) */}
          {!installedAppInfo.isAndroidApk && (
            <ol className="mt-4 w-full rounded-2xl bg-slate-50 dark:bg-[#0b101b] border border-slate-200/80 dark:border-slate-800 p-4 space-y-3 text-left">
              <li className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200">
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <div>
                  <span className="font-bold">
                    {isHindi ? 'डाउनलोड की पुष्टि करें' : 'Confirm download if asked'}
                  </span>
                  <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                    {isHindi
                      ? 'यदि ब्राउज़र पूछे तो "Download anyway" पर टैप करें।'
                      : 'If Chrome asks for confirmation, tap "Download anyway".'}
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200">
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <div>
                  <span className="font-bold flex items-center gap-1.5">
                    <FileDown className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{isHindi ? 'APK फाइल खोलें' : 'Tap Open on app-release.apk'}</span>
                  </span>
                  <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                    {isHindi
                      ? 'नोटिफिकेशन या Chrome Downloads से फाइल खोलकर इंस्टॉल पर टैप करें।'
                      : 'Open the file from your notification bar or browser Downloads.'}
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200">
                <span className="w-5 h-5 rounded-full bg-emerald-600 text-white font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                  3
                </span>
                <div>
                  <span className="font-bold flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>{isHindi ? 'Install दबाएं और Sign In करें' : 'Tap Install & Sign In'}</span>
                  </span>
                  <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                    {isHindi
                      ? 'मांगने पर "Allow from this source" ऑन करें, फिर Install दबाएं।'
                      : 'Allow "Install unknown apps" for your browser if prompted, then tap Install.'}
                  </p>
                </div>
              </li>
            </ol>
          )}

          {releaseInfo?.releaseNotes && (
            <div className="mt-4 w-full rounded-2xl bg-slate-50 dark:bg-[#0b101b] border border-slate-200/80 dark:border-slate-800 px-4 py-3 text-left text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <p className="font-bold text-slate-800 dark:text-slate-100 mb-1 tabular-nums">
                {isHindi ? `नए अपडेट (v${latestVersionName})` : `What's new in v${latestVersionName}`}
              </p>
              <p>{releaseInfo.releaseNotes}</p>
            </div>
          )}

          {/* Primary Download / Retry CTA */}
          <div className="mt-5 w-full space-y-3">
            {installedAppInfo.isAndroidApk ? (
              hasUpdate ? (
                <button
                  type="button"
                  onClick={() =>
                    window.dispatchEvent(new CustomEvent(OPEN_AND_START_APP_UPDATE_EVENT))
                  }
                  className="si-welcome-cta-btn w-full h-13 rounded-full bg-blue-600 hover:bg-blue-700 text-white font-bold text-[15px] shadow-[0_12px_26px_-6px_rgba(11,87,208,0.45)] flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-[0.985]"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {isHindi ? `ऐप अपडेट करें (v${latestVersionName})` : `Update to v${latestVersionName}`}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent(CHECK_APP_UPDATE_EVENT))}
                  className="si-welcome-cta-btn w-full h-13 rounded-full bg-blue-600 hover:bg-blue-700 text-white font-bold text-[15px] shadow-[0_12px_26px_-6px_rgba(11,87,208,0.45)] flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-[0.985]"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>{isHindi ? 'नया अपडेट चेक करें' : 'Check for updates'}</span>
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={handleManualDownload}
                className="si-welcome-cta-btn w-full h-13 rounded-full bg-blue-600 hover:bg-blue-700 text-white font-bold text-[15px] shadow-[0_12px_26px_-6px_rgba(11,87,208,0.45)] flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-[0.985]"
              >
                <Download className="w-4 h-4" />
                <span>
                  {downloadPhase === 'started'
                    ? isHindi
                      ? `डाउनलोड शुरू नहीं हुआ? फिर से डाउनलोड करें (v${latestVersionName})`
                      : `Download Again (APK v${latestVersionName})`
                    : isHindi
                      ? `Android ऐप डाउनलोड करें (v${latestVersionName})`
                      : `Download Android App (v${latestVersionName})`}
                </span>
              </button>
            )}

            {installedAppInfo.isAndroidApk && installedAppInfo.hasNativeUpdater && (
              <button
                type="button"
                onClick={() => triggerApkInstall(resolvedApkUrl, latestVersionName)}
                className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[#0b57d0] dark:text-blue-400 hover:underline cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isHindi ? 'APK फिर से डाउनलोड करें' : 'Download APK again'}</span>
              </button>
            )}

            {/* Shareable Link Copy / Native Share */}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="flex-1 h-11 px-4 rounded-xl bg-slate-100 dark:bg-slate-800/90 hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>{isHindi ? 'लिंक कॉपी हो गया!' : 'Download Link Copied!'}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>{isHindi ? 'शेयर लिंक कॉपी करें' : 'Copy Share Link'}</span>
                  </>
                )}
              </button>

              {canNativeShare && (
                <button
                  type="button"
                  onClick={handleNativeShare}
                  aria-label={isHindi ? 'ऐप लिंक शेयर करें' : 'Share app download link'}
                  className="h-11 px-4 rounded-xl bg-slate-100 dark:bg-slate-800/90 hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                  <span>{isHindi ? 'शेयर' : 'Share'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="mt-5 flex items-center justify-center gap-1.5 text-[11.5px] text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              {isHindi
                ? 'आधिकारिक SocialIndia Android 7.0+ Release APK'
                : 'Official SocialIndia Android 7.0+ Release APK'}
            </span>
          </div>

          {/* Legal Links */}
          <p className="mt-3 text-[11.5px] text-slate-500 dark:text-slate-400">
            <button
              type="button"
              onClick={() => navigate('privacy')}
              className="font-semibold text-[#0b57d0] dark:text-[#60a5fa] hover:underline cursor-pointer"
            >
              {isHindi ? 'गोपनीयता नीति' : 'Privacy Policy'}
            </button>
            <span className="mx-2" aria-hidden="true">•</span>
            <button
              type="button"
              onClick={() => navigate('terms')}
              className="font-semibold text-[#0b57d0] dark:text-[#60a5fa] hover:underline cursor-pointer"
            >
              {isHindi ? 'सेवा की शर्तें' : 'Terms of Service'}
            </button>
          </p>
        </div>
      </main>
    </div>
  );
};
