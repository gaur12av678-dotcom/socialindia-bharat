import { adminConfigService } from './adminConfigService';

export const DEFAULT_RELEASE_APK_URL =
  'https://github.com/gaur12av678-dotcom/socialindia-bharat/releases/download/latest-apk/app-release.apk';
export const PLAY_STORE_URL =
  'https://play.google.com/store/apps/details?id=us.ci.socialindia';

export const NATIVE_MANIFEST_UPDATED_EVENT = 'socialindia:native-manifest-updated';
export const CHECK_APP_UPDATE_EVENT = 'socialindia:check-app-update';
export const OPEN_AND_START_APP_UPDATE_EVENT = 'socialindia:open-and-start-app-update';

export interface AndroidAppUpdateConfig {
  enabled?: boolean;
  latestVersionCode: number;
  latestVersionName: string;
  minSupportedVersionCode: number;
  forceUpdate: boolean;
  releaseNotes: string;
  apkUrl: string;
  updatedAt?: string;
}

export interface InstalledAndroidAppInfo {
  isAndroidApk: boolean;
  hasNativeUpdater: boolean;
  versionCode: number;
  versionName: string;
}

export interface NativeUpdateProgress {
  status: 'idle' | 'downloading' | 'permission_required' | 'installing' | 'error';
  progress: number;
  versionName?: string;
  error?: string;
}

interface AndroidAppBridge {
  isNativeAuthSupported?: () => boolean;
  getAppVersionCode?: () => number;
  getAppVersionName?: () => string;
  isAppUpdateSupported?: () => boolean;
  canRequestPackageInstalls?: () => boolean;
  openInstallPermissionSettings?: () => void;
  downloadAndInstallUpdate?: (apkUrl: string, versionName: string) => void;
  checkNativeReleaseManifest?: () => void;
}

const DISMISS_STORAGE_KEY = 'socialindia_apk_update_dismissed_v1';
const DISMISS_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 hours

let cachedNativeManifest: AndroidAppUpdateConfig | null = null;

function getAndroidBridge(): AndroidAppBridge | null {
  if (typeof window === 'undefined') return null;
  return (
    (window as unknown as { SocialIndiaAndroid?: AndroidAppBridge }).SocialIndiaAndroid || null
  );
}

function normalizeManifest(raw: unknown): AndroidAppUpdateConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const latestVersionCode = Number(obj.latestVersionCode);
  if (!Number.isFinite(latestVersionCode) || latestVersionCode < 1) return null;

  const latestVersionNameRaw =
    typeof obj.latestVersionName === 'string' ? obj.latestVersionName.trim() : '';
  const latestVersionName = latestVersionNameRaw || `1.${Math.round(latestVersionCode)}.0`;

  const minRaw = Number(obj.minSupportedVersionCode);
  const minSupportedVersionCode =
    Number.isFinite(minRaw) && minRaw >= 1 ? Math.round(minRaw) : 1;

  const apkUrlRaw = typeof obj.apkUrl === 'string' ? obj.apkUrl.trim() : '';
  const apkUrl =
    apkUrlRaw && /^https?:\/\//i.test(apkUrlRaw) ? apkUrlRaw : DEFAULT_RELEASE_APK_URL;

  const rawReleaseNotes =
    typeof obj.releaseNotes === 'string' ? obj.releaseNotes.trim() : '';
  const releaseNotes = sanitizeReleaseNotes(rawReleaseNotes);

  return {
    enabled: obj.enabled !== false,
    latestVersionCode: Math.round(latestVersionCode),
    latestVersionName,
    minSupportedVersionCode,
    forceUpdate: Boolean(obj.forceUpdate),
    releaseNotes,
    apkUrl,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
  };
}

function sanitizeReleaseNotes(notes: string): string {
  if (!notes) return '';
  return notes
    .replace(/youtube[\s-]*style/gi, 'smooth')
    .replace(/like\s+youtube/gi, 'smoothly')
    .replace(/youtube\s*jaisa/gi, 'behtar')
    .replace(/youtube/gi, 'SocialIndia')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// Register global receiver for native MainActivity.java GitHub release checks
if (typeof window !== 'undefined') {
  const win = window as unknown as {
    __onNativeAppUpdateManifest?: (manifest: unknown) => void;
  };
  win.__onNativeAppUpdateManifest = (manifest: unknown) => {
    const normalized = normalizeManifest(manifest);
    if (normalized) {
      cachedNativeManifest = normalized;
      window.dispatchEvent(new CustomEvent(NATIVE_MANIFEST_UPDATED_EVENT, { detail: normalized }));
    }
  };
}

export function getInstalledAndroidAppInfo(): InstalledAndroidAppInfo {
  if (typeof window === 'undefined') {
    return {
      isAndroidApk: false,
      hasNativeUpdater: false,
      versionCode: 0,
      versionName: '',
    };
  }

  const bridge = getAndroidBridge();
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const uaMatch = ua.match(/SocialIndiaApp\/([0-9]+(?:\.[0-9]+)*)(?:\s+Build\/(\d+))?/i);
  const hasNativeUpdater = Boolean(
    bridge?.isAppUpdateSupported?.() && typeof bridge?.downloadAndInstallUpdate === 'function'
  );
  const isAndroidApk = Boolean(hasNativeUpdater || bridge?.isNativeAuthSupported?.() || uaMatch);

  if (!isAndroidApk) {
    return {
      isAndroidApk: false,
      hasNativeUpdater: false,
      versionCode: 0,
      versionName: '',
    };
  }

  if (typeof bridge?.getAppVersionCode === 'function') {
    const code = Number(bridge.getAppVersionCode());
    const name =
      typeof bridge.getAppVersionName === 'function'
        ? String(bridge.getAppVersionName() || '').trim()
        : '';
    if (Number.isFinite(code) && code >= 1) {
      return {
        isAndroidApk: true,
        hasNativeUpdater,
        versionCode: Math.round(code),
        versionName: name || (uaMatch?.[1] ?? '2.0.0'),
      };
    }
  }

  // Fallback for legacy SocialIndia Android APKs (User-Agent: SocialIndiaApp/1.0)
  const rawName = uaMatch?.[1] || '1.0.0';
  const normalizedName = /^\d+\.\d+$/.test(rawName) ? `${rawName}.0` : rawName;
  const parsedBuild = uaMatch?.[2] ? Number(uaMatch[2]) : NaN;
  const versionCode =
    Number.isFinite(parsedBuild) && parsedBuild >= 1
      ? Math.round(parsedBuild)
      : normalizedName.startsWith('1.')
        ? 1
        : 10;

  return {
    isAndroidApk: true,
    hasNativeUpdater,
    versionCode,
    versionName: normalizedName,
  };
}

export function requestNativeManifestRefresh(): void {
  const bridge = getAndroidBridge();
  try {
    bridge?.checkNativeReleaseManifest?.();
  } catch {
    // Ignore native bridge error
  }
}

export async function fetchLatestApkReleaseInfo(): Promise<AndroidAppUpdateConfig> {
  requestNativeManifestRefresh();

  const [siteCfgResult, staticResResult] = await Promise.allSettled([
    adminConfigService.load(),
    typeof window !== 'undefined' && navigator.onLine
      ? fetch(`/app-version.json?t=${Date.now()}`, { cache: 'no-store' }).then((res) =>
          res.ok ? res.json() : null
        )
      : Promise.resolve(null),
  ]);

  const siteCfg = siteCfgResult.status === 'fulfilled' ? siteCfgResult.value : {};
  const adminUpdate = normalizeManifest(siteCfg?.androidAppUpdate);
  const customApkUrl =
    typeof siteCfg?.customApkUrl === 'string' && /^https?:\/\//i.test(siteCfg.customApkUrl.trim())
      ? siteCfg.customApkUrl.trim()
      : '';

  const staticManifest =
    staticResResult.status === 'fulfilled' ? normalizeManifest(staticResResult.value) : null;

  const candidates = [staticManifest, cachedNativeManifest, adminUpdate].filter(
    (item): item is AndroidAppUpdateConfig => item !== null
  );

  let best: AndroidAppUpdateConfig = {
    enabled: true,
    latestVersionCode: 11,
    latestVersionName: '2.1.0',
    minSupportedVersionCode: 1,
    forceUpdate: false,
    releaseNotes:
      '31 Dec 2026 New Year Update (v2.1.0): New Daily Missions & Rewards page (red theme, fair-play protection & mobile menu shortcut), improved sign-in security & bug fixes, cleaner Creator Studio & smoother navigation, Creator Monetization eligibility progress tracking, improved Video & Clips playback, mobile scroll fix, and the 2-day New Year 2027 Doodle logo.',
    apkUrl: customApkUrl || DEFAULT_RELEASE_APK_URL,
  };

  for (const item of candidates) {
    if (
      item.latestVersionCode > best.latestVersionCode ||
      (item.latestVersionCode === best.latestVersionCode && item === adminUpdate)
    ) {
      best = { ...item };
    }
  }

  // Admin configuration takes authority over enforcement flags & custom URL
  if (adminUpdate) {
    best.enabled = adminUpdate.enabled !== false;
    best.forceUpdate = adminUpdate.forceUpdate;
    best.minSupportedVersionCode = Math.max(
      best.minSupportedVersionCode,
      adminUpdate.minSupportedVersionCode
    );
    if (adminUpdate.latestVersionCode >= best.latestVersionCode) {
      if (adminUpdate.releaseNotes) best.releaseNotes = sanitizeReleaseNotes(adminUpdate.releaseNotes);
      if (adminUpdate.apkUrl) best.apkUrl = adminUpdate.apkUrl;
    }
  }
  best.releaseNotes = sanitizeReleaseNotes(best.releaseNotes);

  if (customApkUrl && (!adminUpdate || !adminUpdate.apkUrl)) {
    best.apkUrl = customApkUrl;
  }

  return best;
}

export function isUpdateAvailable(
  installedVersionCode: number,
  release: AndroidAppUpdateConfig | null,
  ignoreEnabledFlag = false
): boolean {
  if (!release) return false;
  if (!ignoreEnabledFlag && release.enabled === false) return false;
  return release.latestVersionCode > installedVersionCode;
}

export function isUpdateMandatory(
  installedVersionCode: number,
  release: AndroidAppUpdateConfig | null
): boolean {
  if (!release || release.enabled === false) return false;
  if (release.latestVersionCode <= installedVersionCode) return false;
  return (
    Boolean(release.forceUpdate) ||
    installedVersionCode < (release.minSupportedVersionCode || 1)
  );
}

export function isUpdateDismissed(versionCode: number): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = localStorage.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { versionCode?: number; dismissedAt?: number };
    if (parsed.versionCode !== versionCode) return false;
    const age = Date.now() - (parsed.dismissedAt || 0);
    return age >= 0 && age < DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

export function dismissUpdatePrompt(versionCode: number): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      DISMISS_STORAGE_KEY,
      JSON.stringify({ versionCode, dismissedAt: Date.now() })
    );
  } catch {
    // Ignore storage error
  }
}

export function clearDismissedUpdatePrompt(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(DISMISS_STORAGE_KEY);
  } catch {
    // Ignore storage error
  }
}

export function openInstallSettingsIfNeeded(): boolean {
  const bridge = getAndroidBridge();
  if (bridge?.openInstallPermissionSettings) {
    bridge.openInstallPermissionSettings();
    return true;
  }
  return false;
}

export function triggerApkInstall(
  apkUrl: string,
  versionName: string
): 'native' | 'external' {
  const resolvedUrl =
    apkUrl && /^https?:\/\//i.test(apkUrl.trim())
      ? apkUrl.trim()
      : DEFAULT_RELEASE_APK_URL;
  const info = getInstalledAndroidAppInfo();
  const bridge = getAndroidBridge();

  if (info.hasNativeUpdater && bridge?.downloadAndInstallUpdate) {
    bridge.downloadAndInstallUpdate(resolvedUrl, versionName);
    return 'native';
  }

  if (typeof window !== 'undefined') {
    if (info.isAndroidApk) {
      // Play Store builds do not ship a native APK sideloader; send users to Google Play Store.
      window.open(PLAY_STORE_URL, '_blank', 'noopener,noreferrer');
    } else {
      const anchor = document.createElement('a');
      anchor.href = resolvedUrl;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.download = `SocialIndia-v${versionName || 'latest'}.apk`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    }
  }
  return 'external';
}
