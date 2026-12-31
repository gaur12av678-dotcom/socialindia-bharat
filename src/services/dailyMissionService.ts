import { arrayUnion, doc, getDoc, increment, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { User } from '../types';
import { safeLocalGet, safeLocalSet } from '../utils/safeStorage';

export type DailyMissionId =
  | 'check_in'
  | 'watch_videos'
  | 'like_videos'
  | 'watch_clips'
  | 'comment_videos'
  | 'publish_video';

export interface DailyMissionDefinition {
  id: DailyMissionId;
  target: number;
  reward: number;
  titleEn: string;
  titleHi: string;
  descriptionEn: string;
  descriptionHi: string;
  actionLabelEn: string;
  actionLabelHi: string;
  actionRoute?: 'home' | 'clips' | 'upload';
}

export interface DailyMissionStatus extends DailyMissionDefinition {
  progress: number;
  completed: boolean;
  claimed: boolean;
  claimable: boolean;
}

export interface DailyMissionSnapshot {
  dateKey: string;
  missions: DailyMissionStatus[];
  completedCount: number;
  claimedCount: number;
  totalMissions: number;
  totalPoolPoints: number;
  claimedPointsToday: number;
  claimablePointsToday: number;
  dailyPointsEarnedTotal: number;
}

export const POINTS_DAILY_CAP = 250;
export const POINTS_MIN_CONVERSION = 100;
export const DAILY_MISSIONS_UPDATED_EVENT = 'socialindia:missions-updated';

// Total daily mission pool: 5 + 20 + 15 + 15 + 15 + 30 = 100 pts/day
// At ₹0.08–₹0.10 per 100 pts, max cost per active user is ₹0.10/day.
export const DAILY_MISSION_DEFINITIONS: DailyMissionDefinition[] = [
  {
    id: 'check_in',
    target: 1,
    reward: 5,
    titleEn: 'Daily check-in',
    titleHi: 'डेली चेक-इन',
    descriptionEn: 'Open SocialIndia rewards once today to claim your daily starter bonus.',
    descriptionHi: 'आज का स्टार्टर बोनस पाने के लिए एक बार रिवॉर्ड्स खोलें।',
    actionLabelEn: 'Claim bonus',
    actionLabelHi: 'क्लेम करें',
  },
  {
    id: 'watch_videos',
    target: 5,
    reward: 20,
    titleEn: 'Watch 5 videos',
    titleHi: '5 वीडियो देखें',
    descriptionEn: 'Watch 5 different videos today. Rewatching the same video does not count.',
    descriptionHi: 'आज 5 अलग-अलग वीडियो देखें। एक ही वीडियो दोबारा गिनती में नहीं आएगा।',
    actionLabelEn: 'Watch videos',
    actionLabelHi: 'वीडियो देखें',
    actionRoute: 'home',
  },
  {
    id: 'like_videos',
    target: 10,
    reward: 15,
    titleEn: 'Like 10 videos or clips',
    titleHi: '10 वीडियो या क्लिप लाइक करें',
    descriptionEn: 'Like 10 unique videos or clips. Repeated like/unlike toggles are ignored.',
    descriptionHi: '10 अलग-अलग वीडियो या क्लिप लाइक करें। बार-बार अनलाइक करने पर नहीं जुड़ेगा।',
    actionLabelEn: 'Browse feed',
    actionLabelHi: 'फ़ीड देखें',
    actionRoute: 'home',
  },
  {
    id: 'watch_clips',
    target: 5,
    reward: 15,
    titleEn: 'Watch 5 Clips',
    titleHi: '5 क्लिप्स देखें',
    descriptionEn: 'Explore and pause on 5 unique short Clips today.',
    descriptionHi: 'आज 5 अलग-अलग शॉर्ट क्लिप्स देखें।',
    actionLabelEn: 'Open Clips',
    actionLabelHi: 'क्लिप्स खोलें',
    actionRoute: 'clips',
  },
  {
    id: 'comment_videos',
    target: 3,
    reward: 15,
    titleEn: 'Post 3 comments',
    titleHi: '3 टिप्पणियां लिखें',
    descriptionEn: 'Leave a thoughtful comment on 3 different videos or clips today.',
    descriptionHi: 'आज 3 अलग-अलग वीडियो या क्लिप पर कमेंट करें।',
    actionLabelEn: 'Find videos',
    actionLabelHi: 'वीडियो खोजें',
    actionRoute: 'home',
  },
  {
    id: 'publish_video',
    target: 1,
    reward: 30,
    titleEn: 'Publish 1 video or clip',
    titleHi: '1 वीडियो या क्लिप अपलोड करें',
    descriptionEn: 'Upload a new original video or clip today to earn the creator mission bonus.',
    descriptionHi: 'आज एक नया वीडियो या क्लिप अपलोड करके क्रिएटर बोनस पाएं।',
    actionLabelEn: 'Upload now',
    actionLabelHi: 'अपलोड करें',
    actionRoute: 'upload',
  },
];

export const TOTAL_DAILY_MISSION_POOL = DAILY_MISSION_DEFINITIONS.reduce(
  (sum, m) => sum + m.reward,
  0
);

interface LocalMissionState {
  dateKey: string;
  targets: Partial<Record<DailyMissionId, string[]>>;
  claimedIds: DailyMissionId[];
  dailyPointsEarned: number;
}

export function getTodayUtcKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getHoursUntilDailyReset(): { hours: number; minutes: number } {
  const now = new Date();
  const nextUtcMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0
  );
  const diffMs = Math.max(0, nextUtcMidnight - now.getTime());
  const totalMinutes = Math.floor(diffMs / 60000);
  return {
    hours: Math.floor(totalMinutes / 60),
    minutes: totalMinutes % 60,
  };
}

function getStorageKey(uid: string): string {
  return `si_daily_missions_v1_${uid}`;
}

function createEmptyState(dateKey: string): LocalMissionState {
  return {
    dateKey,
    targets: {
      check_in: ['daily-open'],
    },
    claimedIds: [],
    dailyPointsEarned: 0,
  };
}

const memoryMissionStateByUid = new Map<string, LocalMissionState>();

function readLocalState(uid: string): LocalMissionState {
  const today = getTodayUtcKey();
  if (!uid) return createEmptyState(today);
  const mem = memoryMissionStateByUid.get(uid);
  try {
    const raw = safeLocalGet(getStorageKey(uid));
    if (!raw) {
      if (mem && mem.dateKey === today) return { ...mem, targets: { ...mem.targets }, claimedIds: [...mem.claimedIds] };
      return createEmptyState(today);
    }
    const parsed = JSON.parse(raw) as Partial<LocalMissionState>;
    if (parsed.dateKey !== today) {
      const fresh = createEmptyState(today);
      memoryMissionStateByUid.set(uid, fresh);
      return fresh;
    }
    const targets: Partial<Record<DailyMissionId, string[]>> = {
      ...(parsed.targets || {}),
    };
    if (mem && mem.dateKey === today) {
      for (const [k, list] of Object.entries(mem.targets)) {
        const key = k as DailyMissionId;
        if (Array.isArray(list) && list.length > 0) {
          const existing = Array.isArray(targets[key]) ? targets[key]! : [];
          targets[key] = Array.from(new Set([...existing, ...list]));
        }
      }
    }
    if (!Array.isArray(targets.check_in) || targets.check_in.length === 0) {
      targets.check_in = ['daily-open'];
    }
    const mergedClaimed = Array.from(
      new Set<DailyMissionId>([
        ...(Array.isArray(parsed.claimedIds) ? parsed.claimedIds : []),
        ...(mem && mem.dateKey === today ? mem.claimedIds : []),
      ])
    );
    const result: LocalMissionState = {
      dateKey: today,
      targets,
      claimedIds: mergedClaimed,
      dailyPointsEarned: Math.max(
        Number(parsed.dailyPointsEarned || 0),
        mem && mem.dateKey === today ? Number(mem.dailyPointsEarned || 0) : 0
      ),
    };
    memoryMissionStateByUid.set(uid, result);
    return result;
  } catch {
    if (mem && mem.dateKey === today) return { ...mem, targets: { ...mem.targets }, claimedIds: [...mem.claimedIds] };
    return createEmptyState(today);
  }
}

function writeLocalState(uid: string, state: LocalMissionState): void {
  if (!uid) return;
  const copy: LocalMissionState = {
    dateKey: state.dateKey,
    targets: Object.fromEntries(
      Object.entries(state.targets).map(([k, v]) => [k, Array.isArray(v) ? [...v] : []])
    ) as Partial<Record<DailyMissionId, string[]>>,
    claimedIds: [...state.claimedIds],
    dailyPointsEarned: state.dailyPointsEarned,
  };
  memoryMissionStateByUid.set(uid, copy);
  try {
    safeLocalSet(getStorageKey(uid), JSON.stringify(copy));
  } catch {
    // Ignore storage quota errors
  }
}

function emitMissionsUpdated(uid: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(DAILY_MISSIONS_UPDATED_EVENT, { detail: { uid } })
  );
}

function getMissionDefinition(missionId: DailyMissionId): DailyMissionDefinition {
  const def = DAILY_MISSION_DEFINITIONS.find((m) => m.id === missionId);
  if (!def) {
    throw new Error(`Unknown mission: ${missionId}`);
  }
  return def;
}

export const dailyMissionService = {
  getSnapshot(uid: string | null | undefined): DailyMissionSnapshot {
    const today = getTodayUtcKey();
    const state = uid ? readLocalState(uid) : createEmptyState(today);

    const missions: DailyMissionStatus[] = DAILY_MISSION_DEFINITIONS.map((def) => {
      const uniqueTargets = Array.isArray(state.targets[def.id])
        ? state.targets[def.id]!
        : [];
      const claimed = state.claimedIds.includes(def.id);
      const progress = claimed
        ? def.target
        : Math.min(def.target, uniqueTargets.length);
      const completed = claimed || progress >= def.target;
      const claimable = Boolean(uid) && completed && !claimed;

      return {
        ...def,
        progress,
        completed,
        claimed,
        claimable,
      };
    });

    return {
      dateKey: today,
      missions,
      completedCount: missions.filter((m) => m.completed).length,
      claimedCount: missions.filter((m) => m.claimed).length,
      totalMissions: missions.length,
      totalPoolPoints: TOTAL_DAILY_MISSION_POOL,
      claimedPointsToday: missions
        .filter((m) => m.claimed)
        .reduce((sum, m) => sum + m.reward, 0),
      claimablePointsToday: missions
        .filter((m) => m.claimable)
        .reduce((sum, m) => sum + m.reward, 0),
      dailyPointsEarnedTotal: state.dailyPointsEarned,
    };
  },

  /**
   * Record progress toward a daily mission using unique target IDs.
   * Prevents re-watching, like/unlike toggling, or duplicate comments on the same item from counting.
   */
  recordProgress(
    uid: string | null | undefined,
    missionId: DailyMissionId,
    targetId: string,
    options?: { isSelfContent?: boolean }
  ): boolean {
    if (!uid || !targetId) return false;
    if (options?.isSelfContent && missionId !== 'publish_video') return false;

    const cleanTargetId = targetId.trim();
    if (!cleanTargetId) return false;

    const def = getMissionDefinition(missionId);
    const state = readLocalState(uid);
    if (state.claimedIds.includes(missionId)) return false;

    const currentList = Array.isArray(state.targets[missionId])
      ? state.targets[missionId]!
      : [];
    if (currentList.includes(cleanTargetId)) return false;

    if (currentList.length >= def.target) return false;

    state.targets[missionId] = [...currentList, cleanTargetId].slice(0, def.target);
    writeLocalState(uid, state);
    emitMissionsUpdated(uid);
    return true;
  },

  /**
   * Sync server-side claimed mission IDs so clearing browser storage
   * or switching devices can NEVER let a user re-claim today's mission rewards.
   */
  async syncFromServer(uid: string | null | undefined): Promise<DailyMissionSnapshot> {
    const today = getTodayUtcKey();
    if (!uid) return this.getSnapshot(uid);

    try {
      const snap = await getDoc(doc(db, 'users', uid));
      if (snap.exists()) {
        const data = snap.data() as User;
        const serverMissionClaims =
          data.dailyMissionDate === today && Array.isArray(data.dailyMissionClaims)
            ? (data.dailyMissionClaims.filter((id): id is DailyMissionId =>
                DAILY_MISSION_DEFINITIONS.some((m) => m.id === id)
              ) as DailyMissionId[])
            : [];

        // IMPORTANT: Re-read latest local/memory state AFTER awaiting Firestore
        // so concurrent recordProgress calls (like/watch/comment) are never overwritten.
        const latestState = readLocalState(uid);
        latestState.claimedIds = Array.from(new Set<DailyMissionId>([...serverMissionClaims]));
        latestState.dailyPointsEarned =
          data.dailyPointsDate === today ? Number(data.dailyPointsEarned || 0) : 0;
        writeLocalState(uid, latestState);
        safeLocalSet(`si_daily_pts_${uid}_${today}`, String(latestState.dailyPointsEarned));
        emitMissionsUpdated(uid);
      }
    } catch (err) {
      console.warn('Could not sync daily missions from server:', err);
    }

    return this.getSnapshot(uid);
  },

  /**
   * Claim a completed daily mission reward with server-side duplicate-claim protection
   * and daily cap enforcement.
   */
  async claimMission(
    uid: string,
    missionId: DailyMissionId
  ): Promise<{ awarded: number; newPoints: number; alreadyClaimed?: boolean; capped?: boolean }> {
    if (!uid) {
      throw new Error('Please sign in to claim mission rewards.');
    }

    const today = getTodayUtcKey();
    const def = getMissionDefinition(missionId);
    const localState = readLocalState(uid);
    const localTargets = Array.isArray(localState.targets[missionId])
      ? localState.targets[missionId]!
      : [];

    if (localState.claimedIds.includes(missionId)) {
      return { awarded: 0, newPoints: 0, alreadyClaimed: true };
    }

    if (missionId !== 'check_in' && localTargets.length < def.target) {
      throw new Error(`Complete this mission (${localTargets.length}/${def.target}) before claiming.`);
    }

    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      throw new Error('User account not found.');
    }

    const data = snap.data() as User;
    const serverClaims: string[] =
      data.dailyMissionDate === today && Array.isArray(data.dailyMissionClaims)
        ? data.dailyMissionClaims
        : [];

    if (serverClaims.includes(missionId)) {
      localState.claimedIds = Array.from(
        new Set<DailyMissionId>([...localState.claimedIds, missionId])
      );
      writeLocalState(uid, localState);
      emitMissionsUpdated(uid);
      return {
        awarded: 0,
        newPoints: Number(data.points || 0),
        alreadyClaimed: true,
      };
    }

    const currentDailyEarned =
      data.dailyPointsDate === today ? Number(data.dailyPointsEarned || 0) : 0;
    const remainingCap = Math.max(0, POINTS_DAILY_CAP - currentDailyEarned);
    const awarded = Math.min(def.reward, remainingCap);
    const newDailyEarned = currentDailyEarned + awarded;
    const currentPoints = Number(data.points || 0);
    const newPoints = currentPoints + awarded;

    const payload: Record<string, unknown> = {
      dailyMissionDate: today,
      dailyMissionClaims:
        data.dailyMissionDate === today ? arrayUnion(missionId) : [missionId],
      dailyPointsDate: today,
      dailyPointsEarned: newDailyEarned,
      updatedAt: new Date().toISOString(),
    };
    if (awarded > 0) {
      payload.points = increment(awarded);
    }

    await setDoc(userRef, payload, { merge: true });

    localState.claimedIds = Array.from(
      new Set<DailyMissionId>([...localState.claimedIds, missionId])
    );
    localState.dailyPointsEarned = newDailyEarned;
    writeLocalState(uid, localState);
    safeLocalSet(`si_daily_pts_${uid}_${today}`, String(newDailyEarned));
    emitMissionsUpdated(uid);

    return {
      awarded,
      newPoints,
      capped: awarded === 0 && remainingCap === 0,
    };
  },
};
