import React, { useState, useEffect, useCallback } from 'react';
import {
  Download,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  CheckCircle2,
  ExternalLink,
  Settings as SettingsIcon,
  FolderDown,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useRouter } from '../hooks/useRouter';
import {
  AndroidAppUpdateConfig,
  CHECK_APP_UPDATE_EVENT,
  NATIVE_MANIFEST_UPDATED_EVENT,
  OPEN_AND_START_APP_UPDATE_EVENT,
  PLAY_STORE_URL,
  NativeUpdateProgress,
  dismissUpdatePrompt,
  fetchLatestApkReleaseInfo,
  getInstalledAndroidAppInfo,
  isUpdateAvailable,
  isUpdateDismissed,
  isUpdateMandatory,
  openInstallSettingsIfNeeded,
  triggerApkInstall,
} from '../services/appUpdateService';

export const AppUpdateModal: React.FC = () => {
  const { language, addToast } = useApp();
  const { navigate } = useRouter();
  const isHindi = language === 'hi';

  const [installedInfo, setInstalledInfo] = useState(() => getInstalledAndroidAppInfo());
  const [releaseInfo, setReleaseInfo] = useState<AndroidAppUpdateConfig | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [forceCheckRequested, setForceCheckRequested] = useState(false);
  const [progressState, setProgressState] = useState<NativeUpdateProgress>({
    status: 'idle',
    progress: 0,
  });

  const checkUpdates = useCallback(
    async (manual = false) => {
      const currentInfo = getInstalledAndroidAppInfo();
      setInstalledInfo(currentInfo);

      if (!currentInfo.isAndroidApk || !currentInfo.hasNativeUpdater) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (manual) {
          addToast(
            isHindi ? 'इंटरनेट कनेक्शन नहीं है।' : 'You are offline. Connect to check for updates.',
            'info'
          );
        }
        return;
      }

      try {
        const latest = await fetchLatestApkReleaseInfo();
        setReleaseInfo(latest);

        const available = isUpdateAvailable(currentInfo.versionCode, latest, manual);
        const mandatory = isUpdateMandatory(currentInfo.versionCode, latest);

        if (manual) {
          if (available) {
            setForceCheckRequested(true);
            setIsOpen(true);
          } else {
            addToast(
              isHindi
                ? `आपका ऐप पहले से लेटेस्ट वर्शन (v${currentInfo.versionName}) पर है।`
                : `SocialIndia is already up to date (v${currentInfo.versionName}).`,
              'success'
            );
          }
          return;
        }

        if (!available) {
          setIsOpen(false);
          return;
        }

        if (mandatory || !isUpdateDismissed(latest.latestVersionCode)) {
          setIsOpen(true);
        }
      } catch {
        if (manual) {
          addToast(
            isHindi ? 'अपडेट चेक नहीं हो सका।' : 'Could not check for app updates right now.',
            'error'
          );
        }
      }
    },
    [addToast, isHindi]
  );

  // Check on startup inside Android APK & when reconnecting online
  useEffect(() => {
    const info = getInstalledAndroidAppInfo();
    setInstalledInfo(info);

    if (info.isAndroidApk) {
      const timer = window.setTimeout(() => {
        void checkUpdates(false);
      }, 1400);

      const handleOnline = () => {
        void checkUpdates(false);
      };
      const handleNativeManifest = () => {
        void checkUpdates(false);
      };

      window.addEventListener('online', handleOnline);
      window.addEventListener(NATIVE_MANIFEST_UPDATED_EVENT, handleNativeManifest);

      return () => {
        window.clearTimeout(timer);
        window.removeEventListener('online', handleOnline);
        window.removeEventListener(NATIVE_MANIFEST_UPDATED_EVENT, handleNativeManifest);
      };
    }
    return undefined;
  }, [checkUpdates]);

  // Listen for manual "Check for updates" and direct "Update Now" triggers from Settings
  useEffect(() => {
    const handleManualTrigger = () => {
      void checkUpdates(true);
    };
    const handleOpenAndStart = async () => {
      const currentInfo = getInstalledAndroidAppInfo();
      setInstalledInfo(currentInfo);
      if (!currentInfo.isAndroidApk) return;
      try {
        const latest = await fetchLatestApkReleaseInfo();
        setReleaseInfo(latest);
        if (isUpdateAvailable(currentInfo.versionCode, latest, true)) {
          setForceCheckRequested(true);
          setIsOpen(true);
          setProgressState({
            status: currentInfo.hasNativeUpdater ? 'downloading' : 'installing',
            progress: currentInfo.hasNativeUpdater ? 2 : 100,
            versionName: latest.latestVersionName,
          });
          triggerApkInstall(latest.apkUrl, latest.latestVersionName);
        } else {
          void checkUpdates(true);
        }
      } catch {
        void checkUpdates(true);
      }
    };

    window.addEventListener(CHECK_APP_UPDATE_EVENT, handleManualTrigger);
    window.addEventListener(OPEN_AND_START_APP_UPDATE_EVENT, handleOpenAndStart);
    return () => {
      window.removeEventListener(CHECK_APP_UPDATE_EVENT, handleManualTrigger);
      window.removeEventListener(OPEN_AND_START_APP_UPDATE_EVENT, handleOpenAndStart);
    };
  }, [checkUpdates]);

  // Listen for native APK download progress callbacks from MainActivity.java
  useEffect(() => {
    const win = window as unknown as {
      __onAndroidUpdateProgress?: (payload: NativeUpdateProgress) => void;
    };
    const prevHandler = win.__onAndroidUpdateProgress;
    win.__onAndroidUpdateProgress = (payload: NativeUpdateProgress) => {
      if (payload && typeof payload === 'object') {
        setProgressState({
          status: payload.status || 'idle',
          progress: typeof payload.progress === 'number' ? payload.progress : 0,
          versionName: payload.versionName,
          error: payload.error,
        });
      }
      if (prevHandler) prevHandler(payload);
    };
    return () => {
      win.__onAndroidUpdateProgress = prevHandler;
    };
  }, []);

  if (
    !isOpen ||
    !releaseInfo ||
    !installedInfo.isAndroidApk ||
    installedInfo.versionCode >= releaseInfo.latestVersionCode
  ) {
    return null;
  }

  const mandatory =
    !forceCheckRequested && isUpdateMandatory(installedInfo.versionCode, releaseInfo);
  const canDismiss = !mandatory && progressState.status !== 'downloading';

  const handleStartUpdate = () => {
    setProgressState({
      status: installedInfo.hasNativeUpdater ? 'downloading' : 'installing',
      progress: installedInfo.hasNativeUpdater ? 2 : 100,
      versionName: releaseInfo.latestVersionName,
    });
    const mode = triggerApkInstall(releaseInfo.apkUrl, releaseInfo.latestVersionName);
    if (mode === 'external') {
      addToast(
        isHindi
          ? 'नया SocialIndia APK डाउनलोड शुरू हो रहा है...'
          : 'Starting download of the latest SocialIndia APK...',
        'info'
      );
      if (!mandatory) {
        setTimeout(() => {
          setIsOpen(false);
          setProgressState({ status: 'idle', progress: 0 });
        }, 1200);
      }
    }
  };

  const handleDismiss = () => {
    if (!canDismiss) return;
    dismissUpdatePrompt(releaseInfo.latestVersionCode);
    setForceCheckRequested(false);
    setIsOpen(false);
  };

  const isDownloading = progressState.status === 'downloading';
  const isInstalling = progressState.status === 'installing';
  const needsPermission = progressState.status === 'permission_required';
  const hasError = progressState.status === 'error';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="socialindia-update-title"
      className={`fixed inset-0 z-[95] flex justify-center ${
        mandatory
          ? 'bg-white dark:bg-[#0f0f0f] items-center p-5'
          : 'bg-black/60 backdrop-blur-[2px] items-end sm:items-center p-0 sm:p-4'
      }`}
    >
      <div
        className={`w-full ${
          mandatory
            ? 'max-w-md bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-3xl shadow-2xl p-6 sm:p-7'
            : 'max-w-md bg-white dark:bg-[#1f1f1f] rounded-t-3xl sm:rounded-2xl shadow-2xl border-t sm:border border-slate-200 dark:border-white/10 p-6'
        } space-y-5 animate-in fade-in slide-in-from-bottom-4 duration-200`}
      >
        {/* Drag handle on mobile optional bottom sheet */}
        {!mandatory && (
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-white/20 mx-auto sm:hidden -mt-2" />
        )}

        {/* Header: App Icon + Title */}
        <div className="flex items-start gap-4">
          <div className="relative shrink-0">
            <img
              src="/icon-192.png"
              alt="SocialIndia"
              className="w-14 h-14 rounded-2xl object-cover border border-slate-200 dark:border-white/15 bg-white shadow-sm"
              onError={(e) => {
                (e.target as HTMLImageElement).src = '/apple-touch-icon.png';
              }}
            />
            <span className="absolute -bottom-1.5 -right-1.5 px-1.5 py-0.5 rounded-md bg-[#065fd4] dark:bg-[#3ea6ff] text-white dark:text-[#0f0f0f] text-[10px] font-bold tracking-tight shadow">
              v{releaseInfo.latestVersionName}
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#065fd4] dark:text-[#3ea6ff] mb-1">
              {mandatory ? (
                <>
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'जरूरी अपडेट' : 'Required Update'}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'नया वर्शन उपलब्ध' : 'New Version Ready'}</span>
                </>
              )}
            </div>
            <h2
              id="socialindia-update-title"
              className="text-lg sm:text-xl font-bold text-[#0f0f0f] dark:text-[#f1f1f1] leading-snug"
            >
              {mandatory
                ? isHindi
                  ? 'जारी रखने के लिए SocialIndia अपडेट करें'
                  : 'Update SocialIndia to continue'
                : isHindi
                  ? 'SocialIndia का नया अपडेट उपलब्ध है'
                  : 'Update available for SocialIndia'}
            </h2>
            <p className="text-xs text-[#606060] dark:text-[#aaaaaa] mt-1">
              {installedInfo.versionCode > 0
                ? isHindi
                  ? `इंस्टॉल वर्शन: v${installedInfo.versionName} (Build ${installedInfo.versionCode}) → नया: v${releaseInfo.latestVersionName}`
                  : `Installed: v${installedInfo.versionName} (Build ${installedInfo.versionCode}) → New: v${releaseInfo.latestVersionName}`
                : `Latest version: v${releaseInfo.latestVersionName}`}
            </p>
          </div>
        </div>

        {/* Release Notes */}
        {releaseInfo.releaseNotes && (
          <div className="rounded-xl bg-slate-50 dark:bg-white/[0.05] border border-slate-200/80 dark:border-white/[0.08] p-3.5 text-xs sm:text-[13px] text-slate-700 dark:text-slate-200 leading-relaxed">
            <p className="font-semibold text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
              {isHindi ? 'इस अपडेट में नया क्या है' : "What's new"}
            </p>
            <p className="whitespace-pre-line">{releaseInfo.releaseNotes}</p>
          </div>
        )}

        {/* Native Download Progress / Permission / Error States */}
        {isDownloading && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-[#0f0f0f] dark:text-white">
              <span>
                {isHindi
                  ? `अपडेट डाउनलोड हो रहा है...`
                  : `Downloading SocialIndia v${releaseInfo.latestVersionName}...`}
              </span>
              <span className="tabular-nums text-[#065fd4] dark:text-[#3ea6ff]">
                {progressState.progress}%
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#065fd4] dark:bg-[#3ea6ff] transition-all duration-200 rounded-full"
                style={{ width: `${Math.max(4, progressState.progress)}%` }}
              />
            </div>
          </div>
        )}

        {isInstalling && (
          <div className="flex items-center gap-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              {isHindi
                ? 'एंड्रॉयड इंस्टॉलर खुल रहा है — स्क्रीन पर Install पर टैप करें।'
                : 'Opening Android installer — tap Install to complete the update.'}
            </span>
          </div>
        )}

        {needsPermission && (
          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 p-3.5 space-y-2.5">
            <p className="text-xs font-medium text-amber-800 dark:text-amber-200 leading-relaxed">
              {isHindi
                ? 'अपडेट इंस्टॉल करने के लिए फोन की सेटिंग में "Allow from this source" चालू करें।'
                : 'Allow SocialIndia to install updates in Android Settings, then return to this screen.'}
            </p>
            <button
              type="button"
              onClick={() => openInstallSettingsIfNeeded()}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#065fd4] dark:text-[#3ea6ff] hover:underline cursor-pointer"
            >
              <SettingsIcon className="w-3.5 h-3.5" />
              <span>{isHindi ? 'इंस्टॉल परमिशन खोलें' : 'Open Install Permission Settings'}</span>
            </button>
          </div>
        )}

        {hasError && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 p-3.5 space-y-2 text-xs text-rose-700 dark:text-rose-300">
            <p className="font-medium">
              {progressState.error ||
                (isHindi
                  ? 'इन-ऐप अपडेट पूरा नहीं हो सका।'
                  : 'Could not open update right now.')}
            </p>
            <a
              href={installedInfo.isAndroidApk ? PLAY_STORE_URL : releaseInfo.apkUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-semibold text-[#065fd4] dark:text-[#3ea6ff] hover:underline"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>
                {installedInfo.isAndroidApk
                  ? isHindi
                    ? 'Google Play Store पर अपडेट करें'
                    : 'Update on Google Play Store'
                  : isHindi
                    ? 'ब्राउज़र से सीधा APK डाउनलोड करें'
                    : 'Download APK directly in browser'}
              </span>
            </a>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-1">
          {canDismiss && (
            <button
              type="button"
              onClick={handleDismiss}
              className="w-full sm:w-auto px-5 py-2.5 rounded-full text-sm font-semibold text-[#065fd4] dark:text-[#3ea6ff] hover:bg-blue-50 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              {isHindi ? 'अभी नहीं' : 'Not now'}
            </button>
          )}

          <button
            type="button"
            disabled={isDownloading}
            onClick={handleStartUpdate}
            className="w-full sm:w-auto px-6 py-2.5 rounded-full bg-[#065fd4] dark:bg-[#3ea6ff] hover:bg-[#0552b5] dark:hover:bg-[#65b8ff] text-white dark:text-[#0f0f0f] text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 shadow-sm"
          >
            {isDownloading ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            <span>
              {isDownloading
                ? isHindi
                  ? `डाउनलोड (${progressState.progress}%)`
                  : `Downloading (${progressState.progress}%)`
                : hasError
                  ? isHindi
                    ? 'फिर से कोशिश करें'
                    : 'Retry Update'
                  : isHindi
                    ? 'अपडेट करें'
                    : 'Update'}
            </span>
          </button>
        </div>

        {/* Offline saved videos access even when mandatory update blocks browsing */}
        {mandatory && (
          <div className="pt-2 border-t border-slate-100 dark:border-white/[0.08] flex items-center justify-center">
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                navigate('downloads');
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#606060] dark:text-[#aaaaaa] hover:text-[#0f0f0f] dark:hover:text-white cursor-pointer"
            >
              <FolderDown className="w-3.5 h-3.5" />
              <span>{isHindi ? 'डाउनलोड किए वीडियो देखें' : 'Go to Downloads'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
