import { historyService } from './historyService';

export interface VideoPlaybackProgress {
  videoId: string;
  progressSeconds: number;
  duration: number;
  updatedAt: number;
}

const STORAGE_KEY = 'socialindia_playback_progress';
const MAX_RESUMABLE_VIDEOS = 1;
const progressCache = new Map<string, VideoPlaybackProgress>();

function pruneToRecentLimit(limit: number = MAX_RESUMABLE_VIDEOS): boolean {
  if (progressCache.size <= limit) return false;
  const sorted = Array.from(progressCache.values()).sort(
    (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
  );
  const keepIds = new Set(sorted.slice(0, limit).map(item => item.videoId));
  let removed = false;
  for (const key of Array.from(progressCache.keys())) {
    if (!keepIds.has(key)) {
      progressCache.delete(key);
      removed = true;
    }
  }
  return removed;
}

// Initialize in-memory cache synchronously from localStorage for instant 0ms access (capped at 1 latest watched video)
try {
  if (typeof window !== 'undefined') {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: Record<string, VideoPlaybackProgress> = JSON.parse(raw);
      Object.entries(parsed).forEach(([id, item]) => {
        if (id && item && typeof item.progressSeconds === 'number') {
          progressCache.set(id, item);
        }
      });
      if (pruneToRecentLimit(MAX_RESUMABLE_VIDEOS)) {
        const obj: Record<string, VideoPlaybackProgress> = {};
        progressCache.forEach((val, key) => {
          obj[key] = val;
        });
        localStorage.setItem(STORAGE_KEY, JSON.stringify(obj));
      }
    }
  }
} catch (e) {
  console.warn('Failed to parse playback progress from storage', e);
}

function persistToStorage() {
  try {
    if (typeof window === 'undefined') return;
    pruneToRecentLimit(MAX_RESUMABLE_VIDEOS);
    const obj: Record<string, VideoPlaybackProgress> = {};
    progressCache.forEach((val, key) => {
      obj[key] = val;
    });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(obj));
  } catch (e) {
    console.warn('Failed to persist playback progress to storage', e);
  }
}

let lastFirestoreSyncTime = 0;
let lastFirestoreSyncVideoId = '';
let lastLocalPersistTime = 0;
let lastLocalPersistVideoId = '';

export const playbackProgressService = {
  MAX_RESUMABLE_VIDEOS,

  /**
   * Save playback progress for any video (only the single most recent watched video is retained for quick resume,
   * while Firestore watch history preserves per-video timestamps independently).
   */
  saveProgress(videoId: string, seconds: number, duration: number, userUid?: string): void {
    if (!videoId) return;

    const roundedSeconds = Math.max(0, Math.floor(seconds));
    const roundedDuration = Math.max(0, Math.floor(duration));

    const isFinished = (roundedDuration > 10 && roundedSeconds >= roundedDuration - 5) ||
                       (roundedDuration > 10 && roundedSeconds / roundedDuration >= 0.95);
    const isBarelyStarted = roundedSeconds < 5;

    if (isFinished || isBarelyStarted) {
      if (progressCache.has(videoId)) {
        this.clearProgress(videoId, userUid);
      }
      return;
    }

    const existing = progressCache.get(videoId);
    if (existing && existing.progressSeconds === roundedSeconds) {
      return;
    }

    const now = Date.now();
    const item: VideoPlaybackProgress = {
      videoId,
      progressSeconds: roundedSeconds,
      duration: roundedDuration,
      updatedAt: now
    };

    progressCache.set(videoId, item);
    pruneToRecentLimit(MAX_RESUMABLE_VIDEOS);

    // Throttle synchronous localStorage JSON writes & CustomEvent broadcasts to >=3s
    if (lastLocalPersistVideoId !== videoId || now - lastLocalPersistTime >= 3000) {
      lastLocalPersistTime = now;
      lastLocalPersistVideoId = videoId;
      persistToStorage();

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('socialindia:playback-progress-updated', {
          detail: { videoId, progressSeconds: roundedSeconds, duration: roundedDuration }
        }));
      }
    }

    // Sync to Firestore watch history for logged-in users (throttled to at most once every 6s or video switch)
    if (userUid) {
      if (lastFirestoreSyncVideoId !== videoId || (now - lastFirestoreSyncTime > 6000)) {
        lastFirestoreSyncTime = now;
        lastFirestoreSyncVideoId = videoId;
        historyService.updatePlaybackProgress(userUid, videoId, roundedSeconds).catch(console.warn);
      }
    }
  },

  /**
   * Returns the single latest resumable video entry (or null if none qualifies).
   */
  getLatestProgress(): VideoPlaybackProgress | null {
    const sorted = Array.from(progressCache.values()).sort(
      (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
    );
    const latest = sorted[0];
    if (!latest) return null;

    const dur = latest.duration || 0;
    const sec = latest.progressSeconds;
    if (sec < 5) return null;
    if (dur > 10 && (sec >= dur - 5 || sec / dur >= 0.95)) return null;

    return latest;
  },

  /**
   * Returns the resume playback position in seconds (only for the 1 most recently watched video).
   */
  getProgress(videoId: string, expectedDuration?: number): number {
    if (!videoId) return 0;
    const latest = this.getLatestProgress();
    if (!latest || latest.videoId !== videoId) return 0;

    const dur = expectedDuration || latest.duration || 0;
    const sec = latest.progressSeconds;

    if (sec < 5) return 0;
    if (dur > 10 && (sec >= dur - 5 || sec / dur >= 0.95)) {
      return 0;
    }

    return sec;
  },

  /**
   * Returns the percentage (0 to 100) for the 1 most recently watched video only.
   */
  getProgressPercent(videoId: string, videoDuration?: number): number {
    if (!videoId) return 0;
    const latest = this.getLatestProgress();
    if (!latest || latest.videoId !== videoId) return 0;

    const effectiveDur = videoDuration || latest.duration || 0;
    if (effectiveDur <= 0) return 0;

    const percent = Math.min(100, Math.max(0, (latest.progressSeconds / effectiveDur) * 100));
    if (percent >= 95) return 0;

    return percent;
  },

  /**
   * Clear progress (e.g. When user selects "Start over", dismisses resume card, or video finishes)
   */
  clearProgress(videoId: string, userUid?: string): void {
    if (!videoId) return;
    progressCache.delete(videoId);
    persistToStorage();

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('socialindia:playback-progress-updated', {
        detail: { videoId, progressSeconds: 0, duration: 0 }
      }));
    }

    if (userUid) {
      historyService.updatePlaybackProgress(userUid, videoId, 0).catch(console.warn);
    }
  },

  /**
   * Sync from Firestore watch history when loaded (strictly keeps only the single latest watched video for quick resume)
   */
  syncFromHistoryItems(items: Array<{ videoId: string; progressSeconds?: number; duration?: number; watchedAt?: string }>): void {
    if (!items || items.length === 0) return;
    let modified = false;

    const recentValid = [...items]
      .filter(it => {
        if (!it.videoId) return false;
        const sec = it.progressSeconds || 0;
        const dur = it.duration || 0;
        return sec >= 5 && (!dur || sec < dur * 0.95);
      })
      .sort((a, b) => {
        const ta = a.watchedAt ? new Date(a.watchedAt).getTime() || 0 : 0;
        const tb = b.watchedAt ? new Date(b.watchedAt).getTime() || 0 : 0;
        return tb - ta;
      })
      .slice(0, MAX_RESUMABLE_VIDEOS);

    for (const it of recentValid) {
      const sec = it.progressSeconds || 0;
      const dur = it.duration || 0;
      const ts = it.watchedAt ? new Date(it.watchedAt).getTime() || Date.now() : Date.now();
      const existing = progressCache.get(it.videoId);
      if (!existing || ts > (existing.updatedAt || 0)) {
        progressCache.set(it.videoId, {
          videoId: it.videoId,
          progressSeconds: sec,
          duration: dur,
          updatedAt: ts
        });
        modified = true;
      }
    }

    if (pruneToRecentLimit(MAX_RESUMABLE_VIDEOS)) {
      modified = true;
    }

    if (modified) {
      persistToStorage();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('socialindia:playback-progress-updated', { detail: {} }));
      }
    }
  }
};
