import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  limit,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  MonetizationEligibilityPath,
  MonetizationEligibilitySummary,
  MonetizationRequest,
  User,
  Video,
  WatchTelemetryEntry,
} from '../types';
import { isUserVerified } from '../utils/userUtils';
import { parseDateMs } from '../utils/videoUtils';
import { notificationService } from './notificationService';
import { userService } from './userService';

export const MONETIZATION_THRESHOLDS = {
  MIN_FOLLOWERS: 500,
  MIN_WATCH_HOURS_12M: 1000,
  MIN_WATCH_SECONDS_12M: 1000 * 3600, // 3,600,000 seconds
  MIN_CLIPS_VIEWS_90D: 1_000_000,
  WATCH_WINDOW_DAYS: 365,
  CLIPS_WINDOW_DAYS: 90,
  // Anti-fraud caps so no single account or bot loop can inflate watch hours
  MAX_SECONDS_PER_VIEWER_VIDEO_PER_DAY: 7200, // 2 hours max per video per account per day
  MAX_SECONDS_PER_VIEWER_CHANNEL_PER_DAY: 14400, // 4 hours max across a channel per account per day
  MAX_SECONDS_PER_VIEWER_CHANNEL_12M: 72000, // 20 hours lifetime/12m cap per single account on one channel
  SINGLE_ACCOUNT_DOMINANCE_RATIO: 0.35, // >35% from 1 account when total >= 5h triggers inflation filter
  MIN_RAW_HOURS_FOR_DOMINANCE_CHECK: 5 * 3600,
} as const;

const VISITOR_STORAGE_KEY = 'si_watch_visitor_id_v1';

function getAnonVisitorId(): string {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'anon_session';
    let existing = window.localStorage.getItem(VISITOR_STORAGE_KEY);
    if (!existing || existing.length < 8) {
      existing =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
          : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      window.localStorage.setItem(VISITOR_STORAGE_KEY, existing);
    }
    return existing;
  } catch {
    return 'anon_session';
  }
}

function getDateKey(ms = Date.now()): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function getViewerIdentity(viewerUid?: string | null): {
  viewerKey: string;
  isAuthenticated: boolean;
  cleanUid?: string;
} {
  const clean = (viewerUid || '').trim();
  if (clean) {
    return {
      viewerKey: `uid_${clean}`,
      isAuthenticated: true,
      cleanUid: clean,
    };
  }
  return {
    viewerKey: `anon_${getAnonVisitorId()}`,
    isAuthenticated: false,
  };
}

function computeDailyVideoCapSeconds(videoDurationSeconds?: number): number {
  const dur = Number(videoDurationSeconds || 0);
  if (!Number.isFinite(dur) || dur <= 0) {
    return 1800; // 30 minutes default cap if duration unknown
  }
  // Allow up to 1.35x video length in a single day, minimum 300s, hard cap 7200s (2h)
  return Math.min(
    MONETIZATION_THRESHOLDS.MAX_SECONDS_PER_VIEWER_VIDEO_PER_DAY,
    Math.max(300, Math.round(dur * 1.35))
  );
}

export interface WatchHeartbeatInput {
  videoId: string;
  creatorId: string;
  viewerUid?: string | null;
  deltaSeconds: number;
  videoDuration?: number;
  isShort?: boolean;
  isLive?: boolean;
  playbackRate?: number;
  isAnomalySuspected?: boolean;
}

export const monetizationService = {
  /**
   * Records genuine watch-time telemetry for standard videos (non-Shorts, non-Live).
   * Rejects creator self-views, negative/huge scrub jumps, and caps single-account daily accumulation.
   */
  async recordWatchHeartbeat(input: WatchHeartbeatInput): Promise<void> {
    const {
      videoId,
      creatorId,
      viewerUid,
      deltaSeconds,
      videoDuration,
      isShort,
      isLive,
      playbackRate = 1,
      isAnomalySuspected = false,
    } = input;

    if (!videoId || !creatorId) return;
    // Path 1 Watch Hours applies only to standard long-form videos (not Shorts/Clips or active Live)
    if (isShort || isLive) return;

    const cleanUid = (viewerUid || '').trim();
    // Strictly ignore creator watching their own video
    if (cleanUid && cleanUid === creatorId) return;

    const safeDelta = Number(deltaSeconds);
    if (!Number.isFinite(safeDelta) || safeDelta < 2 || safeDelta > 90) return;

    // Normalize playback rate sanity check (ignore >2x speed spoofing)
    if (!Number.isFinite(playbackRate) || playbackRate <= 0 || playbackRate > 2.05) return;

    const nowMs = Date.now();
    const dateKey = getDateKey(nowMs);
    const { viewerKey, isAuthenticated } = getViewerIdentity(cleanUid);
    const safeDocKey = `${dateKey}_${viewerKey}_${videoId}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 140);
    const docRef = doc(db, 'watch_telemetry', safeDocKey);
    const perVideoCap = computeDailyVideoCapSeconds(videoDuration);

    try {
      const snap = await getDoc(docRef);
      const prev = snap.exists() ? (snap.data() as Partial<WatchTelemetryEntry>) : null;
      const prevRaw = Number(prev?.rawSeconds || 0);
      const prevValid = Number(prev?.validSeconds || 0);
      const prevSuspicious = Number(prev?.suspiciousSeconds || 0);
      const prevHeartbeats = Number(prev?.heartbeatCount || 0);

      // Rate guard: prevent rapid repeated script bursts within < 3 seconds
      if (prev?.updatedAtMs && nowMs - Number(prev.updatedAtMs) < 3000) {
        return;
      }

      const roundedDelta = Math.round(safeDelta);
      const nextRaw = Math.min(86400, prevRaw + roundedDelta);

      let addedValid = 0;
      let addedSuspicious = 0;
      const reasons = new Set<string>(Array.isArray(prev?.suspicionReasons) ? prev!.suspicionReasons : []);

      if (isAnomalySuspected) {
        addedSuspicious = roundedDelta;
        reasons.add('playback_clock_mismatch');
      } else if (prevValid >= perVideoCap) {
        addedSuspicious = roundedDelta;
        reasons.add('exceeded_daily_video_watch_cap');
      } else {
        const remainingRoom = Math.max(0, perVideoCap - prevValid);
        addedValid = Math.min(roundedDelta, remainingRoom);
        addedSuspicious = Math.max(0, roundedDelta - addedValid);
        if (addedSuspicious > 0) {
          reasons.add('exceeded_daily_video_watch_cap');
        }
      }

      const nextValid = Math.min(perVideoCap, prevValid + addedValid);
      const nextSuspicious = Math.min(86400, prevSuspicious + addedSuspicious);
      const isSuspicious = nextSuspicious > 120 || reasons.size > 0;

      const payload: WatchTelemetryEntry = {
        entryId: safeDocKey,
        dateKey,
        creatorId,
        videoId,
        viewerKey,
        ...(cleanUid ? { viewerUid: cleanUid } : {}),
        isAuthenticated,
        videoDuration: Math.max(0, Math.round(Number(videoDuration || 0))),
        rawSeconds: nextRaw,
        validSeconds: nextValid,
        suspiciousSeconds: nextSuspicious,
        heartbeatCount: prevHeartbeats + 1,
        isSuspicious,
        suspicionReasons: Array.from(reasons),
        recordedAtMs: prev?.recordedAtMs ? Number(prev.recordedAtMs) : nowMs,
        updatedAtMs: nowMs,
      };

      await setDoc(docRef, payload, { merge: true });
    } catch {
      // Telemetry failures must never disrupt video playback
    }
  },

  /**
   * Fetches raw telemetry entries for a creator within the last 12 months.
   */
  async getCreatorWatchTelemetry12m(creatorId: string): Promise<WatchTelemetryEntry[]> {
    if (!creatorId) return [];
    const cutoffMs = Date.now() - MONETIZATION_THRESHOLDS.WATCH_WINDOW_DAYS * 24 * 60 * 60 * 1000;
    try {
      const q = query(
        collection(db, 'watch_telemetry'),
        where('creatorId', '==', creatorId),
        limit(2500)
      );
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => d.data() as WatchTelemetryEntry)
        .filter((entry) => Number(entry.updatedAtMs || entry.recordedAtMs || 0) >= cutoffMs);
    } catch {
      return [];
    }
  },

  /**
   * Evaluates creator eligibility strictly under SocialIndia Creator Monetization Program rules:
   * - Path 1: 500+ Followers AND 1,000+ Valid Watch Hours in last 12 months
   * - OR Path 2: 500+ Followers AND 1,000,000+ Valid Clips Views in last 90 days
   * - Common Criteria: Original content, no fake views/bots/manipulation, no serious violations, Account Verified, Platform Review
   * Suspicious or single-account inflated watch time is strictly EXCLUDED from validWatchHours12m.
   */
  async evaluateCreatorEligibility(
    user: User,
    creatorVideos: Video[]
  ): Promise<MonetizationEligibilitySummary> {
    const nowMs = Date.now();
    const clipsCutoffMs = nowMs - MONETIZATION_THRESHOLDS.CLIPS_WINDOW_DAYS * 24 * 60 * 60 * 1000;
    const watchCutoffMs = nowMs - MONETIZATION_THRESHOLDS.WATCH_WINDOW_DAYS * 24 * 60 * 60 * 1000;

    // 1. Followers check (use latest count on user profile)
    const followersCount = Math.max(0, Number(user.followersCount || 0));
    const followersMet = followersCount >= MONETIZATION_THRESHOLDS.MIN_FOLLOWERS;

    // 2. Watch Hours (Last 12 Months) with Single-Account & Bot Inflation Filtering
    const telemetryEntries = await this.getCreatorWatchTelemetry12m(user.uid);
    const activeVideoIds = new Set(
      (creatorVideos || [])
        .filter((v) => !v.isShort && v.status !== 'removed' && v.status !== 'hidden')
        .map((v) => v.videoId)
    );

    const perViewerDayTotals = new Map<string, number>();
    const perViewer12mTotals = new Map<string, number>();
    const perViewerAuthMap = new Map<string, boolean>();
    let totalRawSeconds = 0;
    let totalSuspiciousSeconds = 0;
    let validSecondsAfterDailyCap = 0;
    const flaggedViewerKeys = new Set<string>();
    const anomalyFlags = new Set<string>();

    for (const entry of telemetryEntries) {
      const ts = Number(entry.updatedAtMs || entry.recordedAtMs || 0);
      if (ts < watchCutoffMs) continue;
      // Ignore creator's own watch entries if any bypassed client guard
      if (entry.viewerUid && entry.viewerUid === user.uid) continue;
      // Only count videos that are still active/non-removed if video list was passed
      if (activeVideoIds.size > 0 && !activeVideoIds.has(entry.videoId)) continue;

      const raw = Math.max(0, Number(entry.rawSeconds || 0));
      const baseValid = Math.max(0, Number(entry.validSeconds || 0));
      const baseSuspicious = Math.max(0, Number(entry.suspiciousSeconds || 0));
      totalRawSeconds += raw;
      totalSuspiciousSeconds += baseSuspicious;

      if (entry.isSuspicious || baseSuspicious > baseValid) {
        flaggedViewerKeys.add(entry.viewerKey);
        if (entry.suspicionReasons?.length) {
          entry.suspicionReasons.forEach((r) => anomalyFlags.add(r));
        }
      }

      // Enforce channel-level daily cap per single account/device
      const dayViewerKey = `${entry.dateKey}_${entry.viewerKey}`;
      const usedToday = perViewerDayTotals.get(dayViewerKey) || 0;
      const dailyRoom = Math.max(0, MONETIZATION_THRESHOLDS.MAX_SECONDS_PER_VIEWER_CHANNEL_PER_DAY - usedToday);
      const allowedToday = Math.min(baseValid, dailyRoom);
      const dailyExcess = Math.max(0, baseValid - allowedToday);

      if (dailyExcess > 0) {
        totalSuspiciousSeconds += dailyExcess;
        flaggedViewerKeys.add(entry.viewerKey);
        anomalyFlags.add('single_account_daily_channel_cap_exceeded');
      }

      perViewerDayTotals.set(dayViewerKey, usedToday + allowedToday);
      perViewer12mTotals.set(entry.viewerKey, (perViewer12mTotals.get(entry.viewerKey) || 0) + allowedToday);
      if (entry.isAuthenticated) {
        perViewerAuthMap.set(entry.viewerKey, true);
      }
      validSecondsAfterDailyCap += allowedToday;
    }

    // Apply 12-month single-account cap + single-account dominance filter
    let finalValidWatchSeconds = 0;
    let anonValidSeconds = 0;

    for (const [viewerKey, viewerTotal] of perViewer12mTotals.entries()) {
      let credibleForViewer = Math.min(viewerTotal, MONETIZATION_THRESHOLDS.MAX_SECONDS_PER_VIEWER_CHANNEL_12M);
      if (viewerTotal > credibleForViewer) {
        totalSuspiciousSeconds += viewerTotal - credibleForViewer;
        flaggedViewerKeys.add(viewerKey);
        anomalyFlags.add('single_account_12m_cap_exceeded');
      }

      // If total channel watch time >= 5 hours and one single viewer contributes > 35% of it,
      // treat that account's abnormal share as artificial inflation and exclude the inflated excess.
      if (
        validSecondsAfterDailyCap >= MONETIZATION_THRESHOLDS.MIN_RAW_HOURS_FOR_DOMINANCE_CHECK &&
        credibleForViewer / validSecondsAfterDailyCap > MONETIZATION_THRESHOLDS.SINGLE_ACCOUNT_DOMINANCE_RATIO
      ) {
        const cappedShare = Math.round(validSecondsAfterDailyCap * 0.15);
        totalSuspiciousSeconds += Math.max(0, credibleForViewer - cappedShare);
        credibleForViewer = Math.min(credibleForViewer, cappedShare);
        flaggedViewerKeys.add(viewerKey);
        anomalyFlags.add('single_account_watch_dominance_detected');
      }

      if (!perViewerAuthMap.get(viewerKey)) {
        anonValidSeconds += credibleForViewer;
      }
      finalValidWatchSeconds += credibleForViewer;
    }

    // Cap unauthenticated/guest-loop watch share at 45% when watch volume is significant (>= 10h)
    if (finalValidWatchSeconds >= 10 * 3600 && anonValidSeconds > finalValidWatchSeconds * 0.45) {
      const allowedAnon = Math.round(finalValidWatchSeconds * 0.45);
      const excessAnon = anonValidSeconds - allowedAnon;
      finalValidWatchSeconds = Math.max(0, finalValidWatchSeconds - excessAnon);
      totalSuspiciousSeconds += excessAnon;
      anomalyFlags.add('unauthenticated_loop_inflation_filtered');
    }

    const validWatchHours12m = Number((finalValidWatchSeconds / 3600).toFixed(2));
    const watchHoursMet = finalValidWatchSeconds >= MONETIZATION_THRESHOLDS.MIN_WATCH_SECONDS_12M;

    // 3. Clips Views (Last 90 Days) — published, non-hidden/non-removed Shorts created in last 90 days
    const publishedShorts90d = (creatorVideos || []).filter((v) => {
      if (!v.isShort) return false;
      if (v.status === 'removed' || v.status === 'hidden') return false;
      const createdMs = parseDateMs(v.createdAt);
      // Include if within last 90 days (if createdAt missing/invalid, do not silently inflate)
      return createdMs > 0 && createdMs >= clipsCutoffMs;
    });

    let validClipsViews90d = 0;
    let clipManipulationSuspected = false;
    for (const clip of publishedShorts90d) {
      const views = Math.max(0, Number(clip.viewsCount || (clip as any).views || 0));
      const likes = Math.max(0, Number(clip.likesCount || 0));
      const comments = Math.max(0, Number(clip.commentsCount || 0));
      // Extreme view spike with zero engagement (>50k views & 0 likes & 0 comments) is flagged
      if (views >= 50000 && likes === 0 && comments === 0) {
        clipManipulationSuspected = true;
        anomalyFlags.add('abnormal_clip_view_engagement_ratio');
        continue; // Exclude clearly anomalous clip from valid progress
      }
      validClipsViews90d += views;
    }
    const clipsViewsMet = validClipsViews90d >= MONETIZATION_THRESHOLDS.MIN_CLIPS_VIEWS_90D;

    // 4. Path 1 OR Path 2
    const path1Met = followersMet && watchHoursMet;
    const path2Met = followersMet && clipsViewsMet;
    const anyEligibilityPathMet = path1Met || path2Met;
    const qualifiedPath: MonetizationEligibilityPath | undefined = path1Met
      ? 'watch_hours_12m'
      : path2Met
        ? 'clips_views_90d'
        : undefined;

    // 5. Common Criteria
    const isAccountVerified = isUserVerified(user);
    const removedVideosCount = (creatorVideos || []).filter((v) => v.status === 'removed').length;
    const isSuspended = user.status === 'suspended';
    const hasSeriousViolations = isSuspended || removedVideosCount > 0;
    const hasSuspiciousManipulation =
      clipManipulationSuspected ||
      (totalSuspiciousSeconds >= 1800 && totalRawSeconds > 0 && totalSuspiciousSeconds / totalRawSeconds >= 0.35);

    const commonCriteriaMet = isAccountVerified && !hasSeriousViolations && !hasSuspiciousManipulation;
    const canApply = anyEligibilityPathMet && commonCriteriaMet;

    return {
      followersCount,
      followersMet,
      validWatchSeconds12m: finalValidWatchSeconds,
      validWatchHours12m,
      watchHoursMet,
      validClipsViews90d,
      clipsViewsMet,
      path1Met,
      path2Met,
      anyEligibilityPathMet,
      qualifiedPath,
      isAccountVerified,
      hasSeriousViolations,
      removedVideosCount,
      hasSuspiciousManipulation,
      commonCriteriaMet,
      canApply,
      adminAudit: {
        rawWatchSeconds12m: totalRawSeconds,
        suspiciousWatchSeconds12m: totalSuspiciousSeconds,
        flaggedAccountsCount: flaggedViewerKeys.size,
        anomalyFlags: Array.from(anomalyFlags),
        uniqueWatchersCount: perViewer12mTotals.size,
        clips90dCount: publishedShorts90d.length,
      },
    };
  },

  /**
   * Submits a monetization application into the Admin Platform Review queue.
   * Never grants isMonetized or 'approved' directly on the client.
   */
  async submitMonetizationRequest(params: {
    user: User;
    creatorVideos: Video[];
    selectedPath?: MonetizationEligibilityPath;
    confirmedOriginalContent: boolean;
    creatorNotes?: string;
  }): Promise<MonetizationRequest> {
    const { user, creatorVideos, confirmedOriginalContent, creatorNotes } = params;

    if (!confirmedOriginalContent) {
      throw new Error('You must confirm that your channel publishes original content only.');
    }

    // Fetch fresh user profile to verify authoritative counters & verification status
    const freshUser = (await userService.getUserProfile(user.uid, true)) || user;
    const evaluation = await this.evaluateCreatorEligibility(freshUser, creatorVideos);

    if (!evaluation.isAccountVerified) {
      throw new Error('Account verification (Blue Tick) is required before applying for monetization.');
    }
    if (evaluation.hasSeriousViolations) {
      throw new Error('Channels with active suspensions or serious Community Guidelines violations are not eligible.');
    }
    if (evaluation.hasSuspiciousManipulation) {
      throw new Error('Suspicious watch-time or view manipulation was detected. Only organic activity qualifies.');
    }
    if (!evaluation.anyEligibilityPathMet || !evaluation.qualifiedPath) {
      throw new Error(
        'Eligibility requirements not met yet. Reach 500 followers plus either 1,000 valid watch hours (12 months) or 1,000,000 valid Clips views (90 days).'
      );
    }

    // Prevent duplicate pending requests
    const existing = await this.getUserLatestMonetizationRequest(freshUser.uid);
    if (existing && existing.status === 'pending') {
      throw new Error('Your monetization application is already under platform review.');
    }

    const chosenPath =
      params.selectedPath === 'watch_hours_12m' && evaluation.path1Met
        ? 'watch_hours_12m'
        : params.selectedPath === 'clips_views_90d' && evaluation.path2Met
          ? 'clips_views_90d'
          : evaluation.qualifiedPath;

    const nowIso = new Date().toISOString();
    const requestId = `mon_${freshUser.uid}_${Date.now()}`;

    const requestPayload: MonetizationRequest = {
      id: requestId,
      userId: freshUser.uid,
      username: freshUser.username,
      displayName: freshUser.displayName,
      userPhotoURL: freshUser.photoURL || '',
      userEmail: freshUser.email || '',
      selectedPath: chosenPath,
      followersSnapshot: evaluation.followersCount,
      validWatchHoursSnapshot: evaluation.validWatchHours12m,
      validClipsViewsSnapshot: evaluation.validClipsViews90d,
      isAccountVerifiedSnapshot: evaluation.isAccountVerified,
      removedVideosSnapshot: evaluation.removedVideosCount,
      confirmedOriginalContent: true,
      creatorNotes: (creatorNotes || '').trim().slice(0, 1000),
      auditSummary: {
        rawWatchSeconds12m: evaluation.adminAudit.rawWatchSeconds12m,
        suspiciousWatchSeconds12m: evaluation.adminAudit.suspiciousWatchSeconds12m,
        flaggedAccountsCount: evaluation.adminAudit.flaggedAccountsCount,
        anomalyFlags: evaluation.adminAudit.anomalyFlags,
        uniqueWatchersCount: evaluation.adminAudit.uniqueWatchersCount,
        clips90dCount: evaluation.adminAudit.clips90dCount,
      },
      status: 'pending',
      submittedAt: nowIso,
      updatedAt: nowIso,
    };

    await setDoc(doc(db, 'monetization_requests', requestId), requestPayload);

    // Update user doc ONLY to 'requested' (never 'approved' or isMonetized: true)
    await updateDoc(doc(db, 'users', freshUser.uid), {
      monetizationStatus: 'requested',
      monetizationRequestedAt: nowIso,
      monetizationRequestId: requestId,
      updatedAt: nowIso,
    });

    return requestPayload;
  },

  async getUserLatestMonetizationRequest(userId: string): Promise<MonetizationRequest | null> {
    if (!userId) return null;
    try {
      const q = query(
        collection(db, 'monetization_requests'),
        where('userId', '==', userId)
      );
      const snap = await getDocs(q);
      if (snap.empty) return null;
      const items = snap.docs
        .map((d) => ({ ...d.data(), id: d.id } as MonetizationRequest))
        .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
      return items[0] || null;
    } catch {
      return null;
    }
  },

  async getAllMonetizationRequests(): Promise<MonetizationRequest[]> {
    try {
      const q = query(
        collection(db, 'monetization_requests'),
        orderBy('submittedAt', 'desc')
      );
      const snap = await getDocs(q);
      return snap.docs.map((d) => ({ ...d.data(), id: d.id } as MonetizationRequest));
    } catch {
      const snap = await getDocs(collection(db, 'monetization_requests'));
      return snap.docs
        .map((d) => ({ ...d.data(), id: d.id } as MonetizationRequest))
        .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
    }
  },

  async approveMonetizationRequest(
    req: MonetizationRequest,
    adminUid?: string
  ): Promise<void> {
    const nowIso = new Date().toISOString();
    await updateDoc(doc(db, 'monetization_requests', req.id), {
      status: 'approved',
      reviewedBy: adminUid || 'admin',
      reviewedAt: nowIso,
      updatedAt: nowIso,
    });

    // Check current user role so admin doesn't accidentally downgrade another admin
    const userSnap = await getDoc(doc(db, 'users', req.userId));
    const currentRole = userSnap.exists() ? (userSnap.data() as User).role : 'user';
    const nextRole = currentRole === 'user' ? 'creator' : currentRole;

    await updateDoc(doc(db, 'users', req.userId), {
      isMonetized: true,
      monetizationStatus: 'approved',
      monetizationRejectionReason: '',
      role: nextRole,
      updatedAt: nowIso,
    });

    await notificationService
      .createNotification(
        req.userId,
        {
          uid: adminUid || 'socialindia_official',
          username: 'SocialIndia',
          displayName: 'SocialIndia Partner Team',
          followersCount: 0,
          followingCount: 0,
          videosCount: 0,
          role: 'admin',
          status: 'active',
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        'comment',
        {
          message:
            'Congratulations! Your channel has been approved for the SocialIndia Creator Monetization Program. You can now enable Paid Videos & Paid Clips in Studio.',
        }
      )
      .catch(() => {});
  },

  async rejectMonetizationRequest(
    req: MonetizationRequest,
    reason: string,
    adminUid?: string
  ): Promise<void> {
    const nowIso = new Date().toISOString();
    const cleanReason = reason.trim() || 'Application does not meet current monetization guidelines.';

    await updateDoc(doc(db, 'monetization_requests', req.id), {
      status: 'rejected',
      rejectionReason: cleanReason,
      reviewedBy: adminUid || 'admin',
      reviewedAt: nowIso,
      updatedAt: nowIso,
    });

    await updateDoc(doc(db, 'users', req.userId), {
      isMonetized: false,
      monetizationStatus: 'rejected',
      monetizationRejectionReason: cleanReason,
      updatedAt: nowIso,
    });

    await notificationService
      .createNotification(
        req.userId,
        {
          uid: adminUid || 'socialindia_official',
          username: 'SocialIndia',
          displayName: 'SocialIndia Partner Team',
          followersCount: 0,
          followingCount: 0,
          videosCount: 0,
          role: 'admin',
          status: 'active',
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        'comment',
        {
          message: `Your SocialIndia Creator Monetization application was not approved: "${cleanReason}"`,
        }
      )
      .catch(() => {});
  },

  async revokeMonetization(
    userId: string,
    reason: string,
    requestId?: string,
    adminUid?: string
  ): Promise<void> {
    const nowIso = new Date().toISOString();
    const cleanReason = reason.trim() || 'Monetization paused due to policy review.';

    if (requestId) {
      await updateDoc(doc(db, 'monetization_requests', requestId), {
        status: 'rejected',
        rejectionReason: cleanReason,
        reviewedBy: adminUid || 'admin',
        reviewedAt: nowIso,
        updatedAt: nowIso,
      }).catch(() => {});
    }

    await updateDoc(doc(db, 'users', userId), {
      isMonetized: false,
      monetizationStatus: 'rejected',
      monetizationRejectionReason: cleanReason,
      updatedAt: nowIso,
    });

    await notificationService
      .createNotification(
        userId,
        {
          uid: adminUid || 'socialindia_official',
          username: 'SocialIndia',
          displayName: 'SocialIndia Partner Team',
          followersCount: 0,
          followingCount: 0,
          videosCount: 0,
          role: 'admin',
          status: 'active',
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        'comment',
        {
          message: `Your channel monetization access was paused: "${cleanReason}"`,
        }
      )
      .catch(() => {});
  },
};
