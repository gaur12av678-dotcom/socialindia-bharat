export interface BlockedUserEntry {
  uid: string;
  displayName?: string;
  username?: string;
  photoURL?: string;
  blockedAt: string;
}

export const BLOCKED_USERS_UPDATED_EVENT = 'socialindia:blocked-users-updated';

const storageKey = (currentUid?: string | null) =>
  `socialindia_blocked_users_${currentUid && currentUid.trim() ? currentUid.trim() : 'guest'}`;

function readEntries(currentUid?: string | null): BlockedUserEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(storageKey(currentUid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is BlockedUserEntry =>
        Boolean(item) && typeof item === 'object' && typeof item.uid === 'string' && item.uid.trim().length > 0
    );
  } catch {
    return [];
  }
}

function writeEntries(currentUid: string | null | undefined, entries: BlockedUserEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey(currentUid), JSON.stringify(entries));
    window.dispatchEvent(
      new CustomEvent(BLOCKED_USERS_UPDATED_EVENT, {
        detail: { uid: currentUid || 'guest', count: entries.length },
      })
    );
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

export const blockService = {
  getBlockedUsers(currentUid?: string | null): BlockedUserEntry[] {
    return readEntries(currentUid);
  },

  getBlockedIds(currentUid?: string | null): Set<string> {
    return new Set(readEntries(currentUid).map((e) => e.uid));
  },

  isBlocked(currentUid: string | null | undefined, targetUid: string | null | undefined): boolean {
    if (!targetUid || !targetUid.trim()) return false;
    return readEntries(currentUid).some((entry) => entry.uid === targetUid.trim());
  },

  blockUser(
    currentUid: string | null | undefined,
    target: { uid: string; displayName?: string; username?: string; photoURL?: string }
  ): BlockedUserEntry[] {
    const targetUid = target.uid?.trim();
    if (!targetUid || (currentUid && targetUid === currentUid.trim())) {
      return readEntries(currentUid);
    }
    const existing = readEntries(currentUid).filter((entry) => entry.uid !== targetUid);
    const next: BlockedUserEntry[] = [
      {
        uid: targetUid,
        displayName: target.displayName?.trim() || undefined,
        username: target.username?.trim() || undefined,
        photoURL: target.photoURL?.trim() || undefined,
        blockedAt: new Date().toISOString(),
      },
      ...existing,
    ];
    writeEntries(currentUid, next);
    return next;
  },

  unblockUser(currentUid: string | null | undefined, targetUid: string | null | undefined): BlockedUserEntry[] {
    if (!targetUid || !targetUid.trim()) return readEntries(currentUid);
    const cleanTarget = targetUid.trim();
    const next = readEntries(currentUid).filter((entry) => entry.uid !== cleanTarget);
    writeEntries(currentUid, next);
    return next;
  },

  subscribeBlockedUsers(callback: () => void): () => void {
    if (typeof window === 'undefined') return () => {};
    const onCustom = () => callback();
    const onStorage = (evt: StorageEvent) => {
      if (!evt.key || evt.key.startsWith('socialindia_blocked_users_')) {
        callback();
      }
    };
    window.addEventListener(BLOCKED_USERS_UPDATED_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(BLOCKED_USERS_UPDATED_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  },
};
