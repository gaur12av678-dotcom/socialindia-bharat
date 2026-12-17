import { VideoAdsConfig } from '../types';
import { PUBLIC_ADS_DISABLED } from '../config/adsConfig';

export const NATIVE_PLAYER_AD_FREQUENCY = 3;
export const AD_CONSENT_STORAGE_KEY = 'si_ad_consent';
const FREQ_STORAGE_PREFIX = 'si_native_player_ad_freq_';
const SESSION_SEEN_PREFIX = 'si_native_player_ad_seen_';
const SAME_VIDEO_COOLDOWN_MS = 10 * 60 * 1000;

export interface NativeAdFrequencyState {
  eligibleViews: number;
  lastShownVideoId: string | null;
  lastShownAt: number;
}

export interface NativeAdEligibilityInput {
  videoId: string;
  isLive?: boolean;
  viewerUid?: string | null;
  isPro?: boolean;
  videoAdsConfig?: VideoAdsConfig | null;
}

export interface NativeAdEligibilityResult {
  shouldShowAd: boolean;
  eligibleViews: number;
  reason:
    | 'frequency_matched'
    | 'frequency_wait'
    | 'already_evaluated_in_session'
    | 'recent_ad_cooldown'
    | 'consent_or_privacy_blocked'
    | 'offline'
    | 'pro_ad_free'
    | 'live_stream'
    | 'ads_disabled'
    | 'invalid_video';
}

const getStorageSafe = (type: 'local' | 'session'): Storage | null => {
  if (typeof window === 'undefined') return null;
  try {
    return type === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
};

const getUserScopeKey = (viewerUid?: string | null): string => {
  const clean = (viewerUid || '').trim();
  return clean || 'guest';
};

export function hasAdConsent(): boolean {
  if (typeof navigator !== 'undefined') {
    if (!navigator.onLine) return false;
    const navAny = navigator as Navigator & { globalPrivacyControl?: boolean };
    if (navAny.globalPrivacyControl === true) {
      return false;
    }
  }

  const ls = getStorageSafe('local');
  if (ls) {
    try {
      const consent = (ls.getItem(AD_CONSENT_STORAGE_KEY) || '').trim().toLowerCase();
      if (consent === 'denied' || consent === 'false' || consent === 'opt_out') {
        return false;
      }
    } catch {
      // Ignore storage read error
    }
  }

  return true;
}

export function setAdConsentPreference(allowed: boolean): void {
  const ls = getStorageSafe('local');
  if (!ls) return;
  try {
    ls.setItem(AD_CONSENT_STORAGE_KEY, allowed ? 'granted' : 'denied');
  } catch {
    // Ignore storage write error
  }
}

export function readFrequencyState(viewerUid?: string | null): NativeAdFrequencyState {
  const ls = getStorageSafe('local');
  const key = `${FREQ_STORAGE_PREFIX}${getUserScopeKey(viewerUid)}`;
  if (!ls) {
    return { eligibleViews: 0, lastShownVideoId: null, lastShownAt: 0 };
  }
  try {
    const raw = ls.getItem(key);
    if (!raw) {
      return { eligibleViews: 0, lastShownVideoId: null, lastShownAt: 0 };
    }
    const parsed = JSON.parse(raw) as Partial<NativeAdFrequencyState>;
    return {
      eligibleViews:
        typeof parsed.eligibleViews === 'number' && Number.isFinite(parsed.eligibleViews) && parsed.eligibleViews >= 0
          ? Math.floor(parsed.eligibleViews)
          : 0,
      lastShownVideoId: typeof parsed.lastShownVideoId === 'string' ? parsed.lastShownVideoId : null,
      lastShownAt:
        typeof parsed.lastShownAt === 'number' && Number.isFinite(parsed.lastShownAt) ? parsed.lastShownAt : 0,
    };
  } catch {
    return { eligibleViews: 0, lastShownVideoId: null, lastShownAt: 0 };
  }
}

function writeFrequencyState(viewerUid: string | null | undefined, state: NativeAdFrequencyState): void {
  const ls = getStorageSafe('local');
  if (!ls) return;
  const key = `${FREQ_STORAGE_PREFIX}${getUserScopeKey(viewerUid)}`;
  try {
    ls.setItem(key, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function readSessionSeenMap(viewerUid?: string | null): Record<string, number> {
  const ss = getStorageSafe('session');
  if (!ss) return {};
  const key = `${SESSION_SEEN_PREFIX}${getUserScopeKey(viewerUid)}`;
  try {
    const raw = ss.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function markVideoEvaluatedInSession(viewerUid: string | null | undefined, videoId: string, now: number): void {
  const ss = getStorageSafe('session');
  if (!ss) return;
  const key = `${SESSION_SEEN_PREFIX}${getUserScopeKey(viewerUid)}`;
  try {
    const current = readSessionSeenMap(viewerUid);
    const entries = Object.entries(current)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 49);
    const next: Record<string, number> = Object.fromEntries(entries);
    next[videoId] = now;
    ss.setItem(key, JSON.stringify(next));
  } catch {
    // Ignore session storage errors
  }
}

export function evaluateNativePlayerAdEligibility(
  input: NativeAdEligibilityInput,
  now: number = Date.now()
): NativeAdEligibilityResult {
  const videoId = (input.videoId || '').trim();
  const state = readFrequencyState(input.viewerUid);

  if (PUBLIC_ADS_DISABLED) {
    return { shouldShowAd: false, eligibleViews: state.eligibleViews, reason: 'ads_disabled' };
  }
  if (!videoId) {
    return { shouldShowAd: false, eligibleViews: state.eligibleViews, reason: 'invalid_video' };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { shouldShowAd: false, eligibleViews: state.eligibleViews, reason: 'offline' };
  }
  if (input.videoAdsConfig && input.videoAdsConfig.enabled === false) {
    return { shouldShowAd: false, eligibleViews: state.eligibleViews, reason: 'ads_disabled' };
  }
  if (input.isLive) {
    return { shouldShowAd: false, eligibleViews: state.eligibleViews, reason: 'live_stream' };
  }
  if (input.isPro && (input.videoAdsConfig?.skipForGoPro ?? true)) {
    return { shouldShowAd: false, eligibleViews: state.eligibleViews, reason: 'pro_ad_free' };
  }
  if (!hasAdConsent()) {
    return { shouldShowAd: false, eligibleViews: state.eligibleViews, reason: 'consent_or_privacy_blocked' };
  }

  // Prevent counting or re-displaying on page refresh or player re-render
  const sessionSeen = readSessionSeenMap(input.viewerUid);
  if (typeof sessionSeen[videoId] === 'number') {
    return {
      shouldShowAd: false,
      eligibleViews: state.eligibleViews,
      reason: 'already_evaluated_in_session',
    };
  }

  // Cross-tab cooldown on same video if an ad was just shown for it
  if (
    state.lastShownVideoId === videoId &&
    state.lastShownAt > 0 &&
    now - state.lastShownAt < SAME_VIDEO_COOLDOWN_MS
  ) {
    markVideoEvaluatedInSession(input.viewerUid, videoId, now);
    return {
      shouldShowAd: false,
      eligibleViews: state.eligibleViews,
      reason: 'recent_ad_cooldown',
    };
  }

  const nextViews = state.eligibleViews + 1;
  const shouldShowAd = nextViews > 0 && nextViews % NATIVE_PLAYER_AD_FREQUENCY === 0;

  markVideoEvaluatedInSession(input.viewerUid, videoId, now);
  writeFrequencyState(input.viewerUid, {
    eligibleViews: nextViews,
    lastShownVideoId: state.lastShownVideoId,
    lastShownAt: state.lastShownAt,
  });

  return {
    shouldShowAd,
    eligibleViews: nextViews,
    reason: shouldShowAd ? 'frequency_matched' : 'frequency_wait',
  };
}

export function confirmNativePlayerAdRendered(
  input: Pick<NativeAdEligibilityInput, 'videoId' | 'viewerUid'>,
  now: number = Date.now()
): void {
  const videoId = (input.videoId || '').trim();
  if (!videoId) return;
  const state = readFrequencyState(input.viewerUid);
  writeFrequencyState(input.viewerUid, {
    eligibleViews: state.eligibleViews,
    lastShownVideoId: videoId,
    lastShownAt: now,
  });
}

export function releaseFailedNativePlayerAdAttempt(
  input: Pick<NativeAdEligibilityInput, 'videoId' | 'viewerUid'>
): void {
  const state = readFrequencyState(input.viewerUid);
  // Roll back the trigger view so the next eligible video retries instead of waiting 3 more views
  if (state.eligibleViews > 0 && state.eligibleViews % NATIVE_PLAYER_AD_FREQUENCY === 0) {
    writeFrequencyState(input.viewerUid, {
      eligibleViews: state.eligibleViews - 1,
      lastShownVideoId: state.lastShownVideoId,
      lastShownAt: state.lastShownAt,
    });
  }
}

export function resetNativeAdFrequencyState(viewerUid?: string | null): void {
  const scope = getUserScopeKey(viewerUid);
  const ls = getStorageSafe('local');
  const ss = getStorageSafe('session');
  try {
    ls?.removeItem(`${FREQ_STORAGE_PREFIX}${scope}`);
  } catch {}
  try {
    ss?.removeItem(`${SESSION_SEEN_PREFIX}${scope}`);
  } catch {}
}
