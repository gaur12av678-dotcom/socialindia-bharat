import { User } from '../types';
import { getInstalledAndroidAppInfo } from '../services/appUpdateService';

export type ClientPlatformType = 'android_apk' | 'pwa' | 'web';
export type ClientDeviceType = 'android' | 'ios' | 'desktop';

export interface ClientPlatformSnapshot {
  platform: ClientPlatformType;
  deviceType: ClientDeviceType;
  isApp: boolean;
  isAndroidApk: boolean;
  isPwa: boolean;
  appVersionName?: string;
  appVersionCode?: number;
}

export function detectDeviceType(): ClientDeviceType {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios';
  // iPadOS 13+ desktop mode detection
  if (/macintosh/i.test(ua) && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1) {
    return 'ios';
  }
  return 'desktop';
}

export function isRunningInInstalledPwa(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.matchMedia?.('(display-mode: fullscreen)').matches ||
      window.matchMedia?.('(display-mode: minimal-ui)').matches
    ) {
      return true;
    }
    if ((window.navigator as { standalone?: boolean }).standalone === true) {
      return true;
    }
    if (typeof document !== 'undefined' && document.referrer.startsWith('android-app://')) {
      return true;
    }
  } catch {
    // Ignore media query / referrer access issues
  }
  return false;
}

export function detectClientPlatform(): ClientPlatformSnapshot {
  const deviceType = detectDeviceType();
  const androidInfo = getInstalledAndroidAppInfo();

  if (androidInfo.isAndroidApk) {
    return {
      platform: 'android_apk',
      deviceType: 'android',
      isApp: true,
      isAndroidApk: true,
      isPwa: false,
      appVersionName: androidInfo.versionName || '2.0.0',
      appVersionCode: androidInfo.versionCode || 10,
    };
  }

  if (isRunningInInstalledPwa()) {
    return {
      platform: 'pwa',
      deviceType,
      isApp: true,
      isAndroidApk: false,
      isPwa: true,
    };
  }

  return {
    platform: 'web',
    deviceType,
    isApp: false,
    isAndroidApk: false,
    isPwa: false,
  };
}

export interface UserAppStatus {
  hasAndroidApk: boolean;
  hasPwa: boolean;
  hasInstalledApp: boolean;
  hasApkDownloadClick: boolean;
  currentPlatform: ClientPlatformType | undefined;
  deviceType: ClientDeviceType | undefined;
  appVersionName: string;
  appVersionCode: number;
}

export function getUserAppStatus(user: Partial<User> | null | undefined): UserAppStatus {
  if (!user) {
    return {
      hasAndroidApk: false,
      hasPwa: false,
      hasInstalledApp: false,
      hasApkDownloadClick: false,
      currentPlatform: undefined,
      deviceType: undefined,
      appVersionName: '',
      appVersionCode: 0,
    };
  }

  const currentPlatform = user.lastClientPlatform;
  const hasAndroidApk = Boolean(user.hasAndroidApk || currentPlatform === 'android_apk');
  const hasPwa = Boolean(user.hasPwaInstalled || currentPlatform === 'pwa');
  const hasInstalledApp = Boolean(user.hasInstalledApp || hasAndroidApk || hasPwa);
  const hasApkDownloadClick = Boolean(user.apkDownloadedAt);

  return {
    hasAndroidApk,
    hasPwa,
    hasInstalledApp,
    hasApkDownloadClick,
    currentPlatform,
    deviceType: user.lastDeviceType,
    appVersionName: user.appVersionName || '',
    appVersionCode: Number(user.appVersionCode || 0),
  };
}
