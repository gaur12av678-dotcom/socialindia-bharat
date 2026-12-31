import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, getDocs, limit, startAfter, increment, onSnapshot, QueryDocumentSnapshot, DocumentData } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { User, PrivateUserInfo, Subscription } from '../types';
import { compressAvatar, compressBanner } from '../utils/imageUtils';
import { parseDateMs } from '../utils/videoUtils';
import { isOfficialSocialIndiaAccount, isUserVerified } from '../utils/userUtils';
import { sealLocalJson, unsealLocalJson } from '../utils/messageCrypto';
import { detectClientPlatform } from '../utils/clientPlatform';
import { detectClientLocation } from '../utils/clientLocation';
import {
  safeLocalGet,
  safeLocalSet,
  safeLocalRemove,
  safeSessionGet,
  safeSessionSet,
  safeSessionRemove,
} from '../utils/safeStorage';

// Ultra-fast in-memory and session caches for YouTube-like instant profile & subscriber rendering
const userProfileMemoryCache = new Map<string, { data: User; timestamp: number; isFull: boolean }>();
const usernameToUidMap = new Map<string, string>();
const USER_CACHE_TTL_MS = 60000; // 60 seconds TTL with stale-while-revalidate
let usersDirectoryMemoryCache: Record<string, any> | null = null;
let allUsersSearchPoolCache: { data: User[]; timestamp: number } | null = null;
let inFlightAllUsersSearchPromise: Promise<User[]> | null = null;
const usersSearchPool = new Map<string, User>();
let usersSearchCursor: QueryDocumentSnapshot<DocumentData> | null = null;
let usersSearchHasMore = true;
let usersSearchBatchInFlight: Promise<{ added: User[]; hasMore: boolean }> | null = null;
let suggestedPoolCache: { data: User[]; timestamp: number } | null = null;
let inFlightSuggestedPoolPromise: Promise<User[]> | null = null;
const SUGGESTED_POOL_TTL_MS = 5 * 60 * 1000;

function rankMatchingUsers(users: User[], cleanTerm: string): User[] {
  const matches = users.filter((u) => {
    const uName = (u.username || '').toLowerCase();
    const dName = (u.displayName || '').toLowerCase();
    const bio = (u.bio || '').toLowerCase();
    return uName.includes(cleanTerm) || dName.includes(cleanTerm) || bio.includes(cleanTerm);
  });
  matches.sort((a, b) => {
    const aU = (a.username || '').toLowerCase();
    const bU = (b.username || '').toLowerCase();
    const aD = (a.displayName || '').toLowerCase();
    const bD = (b.displayName || '').toLowerCase();
    const aExact = aU === cleanTerm || aD === cleanTerm;
    const bExact = bU === cleanTerm || bD === cleanTerm;
    if (aExact && !bExact) return -1;
    if (!aExact && bExact) return 1;
    const aPrefix = aU.startsWith(cleanTerm) || aD.startsWith(cleanTerm);
    const bPrefix = bU.startsWith(cleanTerm) || bD.startsWith(cleanTerm);
    if (aPrefix && !bPrefix) return -1;
    if (!aPrefix && bPrefix) return 1;
    return (b.followersCount || 0) - (a.followersCount || 0);
  });
  return matches;
}

function collectCachedUserPool(): Map<string, User> {
  const pool = new Map<string, User>();
  if (allUsersSearchPoolCache) {
    allUsersSearchPoolCache.data.forEach((u) => {
      if (u?.uid) pool.set(u.uid, u);
    });
  }
  usersSearchPool.forEach((u) => {
    if (u?.uid && !pool.has(u.uid)) pool.set(u.uid, u);
  });
  if (suggestedPoolCache) {
    suggestedPoolCache.data.forEach((u) => {
      if (u?.uid && !pool.has(u.uid)) pool.set(u.uid, u);
    });
  }
  userProfileMemoryCache.forEach((entry) => {
    if (entry?.data?.uid && !pool.has(entry.data.uid)) {
      pool.set(entry.data.uid, entry.data);
    }
  });
  const dir = readUsersDirectory();
  if (dir) {
    Object.entries<any>(dir).forEach(([uid, entry]) => {
      if (!uid || pool.has(uid) || !entry) return;
      if (!entry.username && !entry.displayName) return;
      pool.set(uid, {
        uid,
        displayName: entry.displayName || entry.username || 'Creator',
        username: entry.username || '',
        photoURL: entry.photoURL || '',
        followersCount: entry.followersCount || 0,
        email: '',
        followingCount: 0,
        videosCount: entry.videosCount || 0,
        role: 'user',
        status: 'active',
        country: entry.country || 'Not selected',
        isVerified: Boolean(entry.isVerified),
        createdAt: '',
        updatedAt: '',
      });
    });
  }
  return pool;
}

function shuffleUsers<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function sanitizeProfileForStorage(profile: User): User {
  const activeUid = auth.currentUser?.uid;
  if (activeUid && activeUid === profile.uid) {
    return profile;
  }
  const {
    email: _email,
    walletBalance: _wallet,
    mainBalance: _main,
    bonusBalance: _bonus,
    upiId: _upi,
    ...publicSafe
  } = profile as User & Record<string, unknown>;
  return {
    ...(publicSafe as User),
    email: '',
    walletBalance: 0,
    role: profile.role === 'admin' ? 'user' : profile.role,
  };
}

function readUsersDirectory(): Record<string, any> | null {
  if (usersDirectoryMemoryCache) return usersDirectoryMemoryCache;
  try {
    const dirRaw = safeLocalGet('si_users_directory');
    if (dirRaw) {
      const parsed = unsealLocalJson<Record<string, any>>('users_directory', dirRaw);
      if (parsed && typeof parsed === 'object') {
        usersDirectoryMemoryCache = parsed;
        return usersDirectoryMemoryCache;
      }
    }
  } catch (_) {}
  return null;
}

let directoryFlushTimer: ReturnType<typeof setTimeout> | null = null;
let pendingDirectoryDirty = false;

function scheduleDirectoryFlush() {
  pendingDirectoryDirty = true;
  if (directoryFlushTimer || typeof window === 'undefined') return;
  directoryFlushTimer = setTimeout(() => {
    directoryFlushTimer = null;
    if (!pendingDirectoryDirty || !usersDirectoryMemoryCache) return;
    pendingDirectoryDirty = false;
    try {
      safeLocalSet('si_users_directory', sealLocalJson('users_directory', usersDirectoryMemoryCache));
    } catch (_) {}
  }, 400);
}

function saveToLocalUserCache(
  user: Partial<User> & { uid: string },
  memoryOnly: boolean = false,
  explicitIsFull?: boolean,
  preserveExistingIdentity: boolean = false
) {
  if (!user || !user.uid) return;
  const existingMemEntry = userProfileMemoryCache.get(user.uid);
  const existingMem = existingMemEntry?.data;
  const existing = existingMem || getFromLocalUserCache(user.uid, true);
  const incomingIsFull = explicitIsFull !== undefined
    ? explicitIsFull
    : typeof user.followersCount === 'number';
  const existingIsFull = Boolean(existingMemEntry?.isFull);
  const nextIsFull = existingIsFull || incomingIsFull;
  const lockIdentity = preserveExistingIdentity && existingIsFull && !incomingIsFull;

  const nextFollowers = typeof user.followersCount === 'number'
    ? user.followersCount
    : (existing?.followersCount ?? 0);
  const nextFollowing = typeof user.followingCount === 'number'
    ? user.followingCount
    : (existing?.followingCount ?? 0);
  const nextVideos = typeof user.videosCount === 'number'
    ? user.videosCount
    : (existing?.videosCount ?? 0);

  if (
    existingMem &&
    existingIsFull === nextIsFull &&
    (user.displayName === undefined || lockIdentity || user.displayName === existingMem.displayName) &&
    (user.username === undefined || lockIdentity || user.username === existingMem.username) &&
    (user.photoURL === undefined || lockIdentity || user.photoURL === existingMem.photoURL) &&
    (user.isVerified === undefined || (!incomingIsFull && existingIsFull) || user.isVerified === existingMem.isVerified) &&
    nextFollowers === (existingMem.followersCount ?? 0) &&
    nextFollowing === (existingMem.followingCount ?? 0) &&
    nextVideos === (existingMem.videosCount ?? 0) &&
    (user.role === undefined || (!incomingIsFull && existingIsFull) || user.role === existingMem.role) &&
    (user.onboardingCompleted === undefined || user.onboardingCompleted === existingMem.onboardingCompleted) &&
    (user.lastClientPlatform === undefined || user.lastClientPlatform === existingMem.lastClientPlatform) &&
    (user.hasInstalledApp === undefined || user.hasInstalledApp === existingMem.hasInstalledApp) &&
    (user.apkDownloadedAt === undefined || user.apkDownloadedAt === existingMem.apkDownloadedAt)
  ) {
    userProfileMemoryCache.set(user.uid, { data: existingMem, timestamp: Date.now(), isFull: nextIsFull });
    return;
  }

  // Never let a partial stub overwrite real profile fields (photoURL, displayName, username, followersCount, isVerified, role, etc.)
  const merged: User = existing
    ? incomingIsFull
      ? {
          ...existing,
          ...user,
          followersCount: nextFollowers,
          followingCount: nextFollowing,
          videosCount: nextVideos,
        }
      : preserveExistingIdentity
        ? {
            ...user,
            ...existing,
            displayName: (existingIsFull && existing.displayName) ? existing.displayName : (user.displayName || existing.displayName),
            username: (existingIsFull && existing.username) ? existing.username : (user.username || existing.username),
            photoURL: (existingIsFull && typeof existing.photoURL === 'string') ? existing.photoURL : (user.photoURL || existing.photoURL),
            followersCount: existing.followersCount ?? nextFollowers,
            followingCount: existing.followingCount ?? nextFollowing,
            videosCount: existing.videosCount ?? nextVideos,
            isVerified: existing.isVerified ?? user.isVerified ?? false,
            role: existing.role || user.role || 'user',
            isPro: existing.isPro ?? user.isPro ?? false,
            status: existing.status || user.status || 'active',
          }
        : {
            ...existing,
            ...user,
            displayName: user.displayName !== undefined ? user.displayName : existing.displayName,
            username: user.username !== undefined ? user.username : existing.username,
            photoURL: user.photoURL !== undefined ? user.photoURL : existing.photoURL,
            followersCount: existing.followersCount ?? nextFollowers,
            followingCount: existing.followingCount ?? nextFollowing,
            videosCount: existing.videosCount ?? nextVideos,
          }
    : (user as User);

  if (existing?.username && existing.username.trim().toLowerCase() !== merged.username?.trim().toLowerCase()) {
    const oldUsername = existing.username.trim().toLowerCase();
    usernameToUidMap.delete(oldUsername);
    safeLocalRemove(`si_un_${oldUsername}`);
    safeSessionRemove(`si_un_${oldUsername}`);
  }

  userProfileMemoryCache.set(user.uid, { data: merged, timestamp: Date.now(), isFull: nextIsFull });
  if (merged.username) {
    usernameToUidMap.set(merged.username.trim().toLowerCase(), user.uid);
  }

  // Never persist partial stubs (missing real followersCount) to disk storage or users directory
  if (memoryOnly || !nextIsFull || typeof window === 'undefined') return;

  try {
    const safeForStorage = sanitizeProfileForStorage(merged);
    const serialized = sealLocalJson(`user_profile_${user.uid}`, { ...safeForStorage, _siFull: true });
    safeLocalSet(`si_u_${user.uid}`, serialized);
    safeSessionSet(`si_u_${user.uid}`, serialized);
    if (merged.username) {
      const lowerUser = merged.username.trim().toLowerCase();
      safeLocalSet(`si_un_${lowerUser}`, user.uid);
      safeSessionSet(`si_un_${lowerUser}`, user.uid);
    }
    const dir = usersDirectoryMemoryCache || { ...(readUsersDirectory() || {}) };
    dir[user.uid] = {
      displayName: merged.displayName || merged.username || 'User',
      username: merged.username || '',
      photoURL: merged.photoURL || '',
      followersCount: merged.followersCount || 0,
      country: merged.country || 'Not selected',
      isVerified: isUserVerified(merged),
      _siFull: true
    };
    const keys = Object.keys(dir);
    if (keys.length > 250) {
      delete dir[keys[0]];
    }
    usersDirectoryMemoryCache = dir;
    scheduleDirectoryFlush();
  } catch (_) {}
}

function getFromLocalUserCache(uid: string, allowPartial: boolean = true): User | null {
  if (!uid) return null;
  const mem = userProfileMemoryCache.get(uid);
  if (mem) {
    if (allowPartial || mem.isFull) return mem.data;
  }
  try {
    if (typeof window !== 'undefined') {
      const raw = safeLocalGet(`si_u_${uid}`) || safeSessionGet(`si_u_${uid}`);
      if (raw) {
        const parsed = unsealLocalJson<User & { _siFull?: boolean }>(`user_profile_${uid}`, raw);
        if (parsed && parsed.uid) {
          const isFullRecord = Boolean(parsed._siFull && typeof parsed.followersCount === 'number');
          if (!allowPartial && !isFullRecord) {
            return null;
          }
          userProfileMemoryCache.set(uid, { data: parsed, timestamp: Date.now(), isFull: isFullRecord });
          return parsed;
        }
      }
      if (!allowPartial) {
        return null;
      }
      // Check lightweight directory fallback (trust followersCount only when _siFull is true)
      const dir = readUsersDirectory();
      if (dir && dir[uid]) {
        const entry = dir[uid];
        const hasVerifiedFollowers = Boolean(entry._siFull && typeof entry.followersCount === 'number');
        const fallbackUser: User = {
          uid,
          displayName: entry.displayName || 'User',
          username: entry.username || '',
          photoURL: entry.photoURL || '',
          followersCount: hasVerifiedFollowers ? entry.followersCount : (undefined as unknown as number),
          email: '',
          followingCount: 0,
          videosCount: 0,
          role: 'user',
          status: 'active',
          points: 0,
          walletBalance: 0,
          country: entry.country || 'Not selected',
          isVerified: Boolean(entry.isVerified),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        userProfileMemoryCache.set(uid, { data: fallbackUser, timestamp: Date.now(), isFull: hasVerifiedFollowers });
        return fallbackUser;
      }
    }
  } catch (_) {}
  return null;
}

function getFromLocalUsernameCache(username: string, allowPartial: boolean = true): User | null {
  if (!username) return null;
  const clean = username.replace(/^@/, '').trim().toLowerCase();
  let uid = usernameToUidMap.get(clean);
  if (!uid && typeof window !== 'undefined') {
    uid = safeLocalGet(`si_un_${clean}`) || safeSessionGet(`si_un_${clean}`) || undefined;
  }
  if (uid) {
    return getFromLocalUserCache(uid, allowPartial);
  }
  if (!allowPartial) return null;
  // Search in lightweight directory
  try {
    const dir = readUsersDirectory();
    if (dir) {
      for (const [dirUid, entry] of Object.entries<any>(dir)) {
        if (entry.username && entry.username.trim().toLowerCase() === clean) {
          return getFromLocalUserCache(dirUid, allowPartial);
        }
      }
    }
  } catch (_) {}
  return null;
}

// In-flight request deduplication maps
const inFlightUserPromises = new Map<string, Promise<User | null>>();
const inFlightUsernamePromises = new Map<string, Promise<User | null>>();

export const userService = {
  // Expose cache manually for prefetching from video/comment payloads
  cacheUserProfile(user: Partial<User> & { uid: string }, options?: { partial?: boolean }) {
    const isPartial = Boolean(options?.partial);
    const explicitFull = isPartial ? false : typeof user.followersCount === 'number';
    saveToLocalUserCache(user, false, explicitFull, isPartial);
  },

  // Synchronous 0ms retrieval for instant initial state
  getCachedUserProfile(uid: string): User | null {
    return getFromLocalUserCache(uid, true);
  },

  hasFullUserProfile(uid: string): boolean {
    if (!uid) return false;
    const mem = userProfileMemoryCache.get(uid);
    if (mem?.isFull) return true;
    try {
      if (typeof window !== 'undefined') {
        const raw = safeLocalGet(`si_u_${uid}`) || safeSessionGet(`si_u_${uid}`);
        if (raw) {
          const parsed = unsealLocalJson<User & { _siFull?: boolean }>(`user_profile_${uid}`, raw);
          if (parsed && parsed._siFull && typeof parsed.followersCount === 'number') {
            return true;
          }
        }
        const dir = readUsersDirectory();
        if (dir && dir[uid] && dir[uid]._siFull && typeof dir[uid].followersCount === 'number') {
          return true;
        }
      }
    } catch (_) {}
    return false;
  },

  getCachedUserByUsername(username: string): User | null {
    return getFromLocalUsernameCache(username, true);
  },

  // Check if a username/handle is already taken
  async isUsernameTaken(username: string, exceptUid?: string): Promise<boolean> {
    const cleanUsername = username.replace(/^@+/, '').trim().toLowerCase();
    if (!cleanUsername) return false;
    const q = query(
      collection(db, 'users'),
      where('username', '==', cleanUsername),
      limit(5)
    );
    try {
      const snap = await getDocs(q);
      return snap.docs.some(userDoc => userDoc.id !== exceptUid);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, 'users');
      return true;
    }
  },

  // Get user profile by UID (Fast cache + real Firestore fetch + in-flight deduplication)
  async getUserProfile(uid: string, forceFresh: boolean = false): Promise<User | null> {
    if (!uid) return null;
    const cached = userProfileMemoryCache.get(uid);
    const now = Date.now();

    // Fast return if valid FULL profile in memory cache
    if (!forceFresh && cached && cached.isFull && now - cached.timestamp < USER_CACHE_TTL_MS) {
      return cached.data;
    }

    // Fast return from local disk cache ONLY if it is a verified full profile
    if (!forceFresh) {
      const local = getFromLocalUserCache(uid, false);
      if (local) {
        return local;
      }
    }

    // Reuse in-flight requests only for cache-friendly reads.
    // A forceFresh read must always reach Firestore instead of inheriting an
    // older request that may contain a stale subscriber count.
    if (!forceFresh && inFlightUserPromises.has(uid)) {
      return inFlightUserPromises.get(uid)!;
    }

    const fetchPromise = (async () => {
      try {
        const docRef = doc(db, 'users', uid);
        const snap = await getDoc(docRef);
        if (snap.exists()) {
          const raw = snap.data() as User;
          const freshData = { ...raw, uid: raw.uid || snap.id };
          saveToLocalUserCache(freshData, false, true);
          return freshData;
        }
        return getFromLocalUserCache(uid, true);
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `users/${uid}`);
        return getFromLocalUserCache(uid, true);
      } finally {
        inFlightUserPromises.delete(uid);
      }
    })();

    if (!forceFresh) {
      inFlightUserPromises.set(uid, fetchPromise);
    }
    return fetchPromise;
  },

  // Get user profile by username (Fast cache + real Firestore fetch + in-flight deduplication)
  async getUserByUsername(username: string, forceFresh: boolean = false): Promise<User | null> {
    if (!username) return null;
    const rawUsername = username.replace(/^@/, '').trim();
    const cleanUsername = rawUsername.toLowerCase();
    const cached = getFromLocalUsernameCache(cleanUsername, false);
    const now = Date.now();

    if (!forceFresh && cached) {
      const mem = userProfileMemoryCache.get(cached.uid);
      if (mem && mem.isFull && now - mem.timestamp < USER_CACHE_TTL_MS) {
        return cached;
      }
    }

    // A forced refresh must not reuse a possibly stale username lookup.
    if (!forceFresh && inFlightUsernamePromises.has(cleanUsername)) {
      return inFlightUsernamePromises.get(cleanUsername)!;
    }

    const fetchPromise = (async () => {
      try {
        let q = query(
          collection(db, 'users'),
          where('username', '==', cleanUsername),
          limit(1)
        );
        let snap = await getDocs(q);
        if (snap.empty && rawUsername !== cleanUsername) {
          q = query(
            collection(db, 'users'),
            where('username', '==', rawUsername),
            limit(1)
          );
          snap = await getDocs(q);
        }
        if (!snap.empty) {
          const freshData = snap.docs[0].data() as User;
          saveToLocalUserCache(freshData, false, true);
          return freshData;
        }
        return cached || getFromLocalUsernameCache(cleanUsername, true) || null;
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, 'users');
        return cached || getFromLocalUsernameCache(cleanUsername, true);
      } finally {
        inFlightUsernamePromises.delete(cleanUsername);
      }
    })();

    if (!forceFresh) {
      inFlightUsernamePromises.set(cleanUsername, fetchPromise);
    }
    return fetchPromise;
  },

  // Get user profile by email
  async getUserByEmail(email: string): Promise<User | null> {
    const cleanEmail = email.trim().toLowerCase();
    const q = query(
      collection(db, 'users'),
      where('email', '==', cleanEmail),
      limit(1)
    );
    try {
      const snap = await getDocs(q);
      if (!snap.empty) {
        return snap.docs[0].data() as User;
      }
      return null;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, 'users');
      return null;
    }
  },

  // Create user profile
  async createUserProfile(uid: string, profile: Partial<User>): Promise<void> {
    const docRef = doc(db, 'users', uid);
    const now = new Date().toISOString();
    
    const data: User = {
      uid,
      username: (profile.username || '').trim().toLowerCase(),
      email: profile.email || '',
      emailVerified: profile.emailVerified || false,
      displayName: profile.displayName || profile.username || 'User',
      bio: profile.bio || '',
      photoURL: profile.photoURL || '',
      followersCount: 0,
      followingCount: 0,
      videosCount: 0,
      points: 10, // Welcome points
      walletBalance: 0.00,
      gender: 'Male',
      country: profile.country || 'Not selected',
      age: '',
      paypalEmail: profile.email || '',
      // Admin assignment must be done manually in the Firebase console or Firestore editor for maximum security.
      role: profile.role || 'user',
      status: 'active',
      newsletter: profile.newsletter ?? true,
      ...(profile.onboardingCompleted !== undefined ? { onboardingCompleted: profile.onboardingCompleted } : {}),
      createdAt: now,
      updatedAt: now,
    };
    try {
      await setDoc(docRef, data);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
    }
  },

  // Update user profile details
  async updateProfile(uid: string, updates: Partial<User>): Promise<void> {
    const sanitizedUpdates = { ...updates };
    if (sanitizedUpdates.username !== undefined) {
      const username = sanitizedUpdates.username.trim().toLowerCase();
      if (!/^[a-z0-9_]{3,20}$/.test(username)) {
        throw new Error('Username must be 3–20 characters and contain only lowercase letters, numbers, and underscores.');
      }
      const currentProfile = await this.getUserProfile(uid, true);
      if (username !== currentProfile?.username?.trim().toLowerCase() &&
          await this.isUsernameTaken(username, uid)) {
        throw new Error('Username is already taken. Please choose another username.');
      }
      sanitizedUpdates.username = username;
    }

    const docRef = doc(db, 'users', uid);
    try {
      // Ensure avatar is compressed if raw base64 data URL
      if (sanitizedUpdates.photoURL && sanitizedUpdates.photoURL.startsWith('data:image')) {
        try {
          sanitizedUpdates.photoURL = await compressAvatar(sanitizedUpdates.photoURL);
        } catch (e) {
          console.warn('Avatar compression fallback:', e);
        }
      }

      // Ensure banner is compressed if raw base64 data URL
      if (sanitizedUpdates.bannerURL && sanitizedUpdates.bannerURL.startsWith('data:image')) {
        try {
          sanitizedUpdates.bannerURL = await compressBanner(sanitizedUpdates.bannerURL);
        } catch (e) {
          console.warn('Banner compression fallback:', e);
        }
      }

      await setDoc(docRef, {
        ...sanitizedUpdates,
        updatedAt: new Date().toISOString(),
      }, { merge: true });

      saveToLocalUserCache({ uid, ...sanitizedUpdates });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
    }
  },

  async updatePresence(uid: string, isOnline: boolean): Promise<void> {
    if (!uid) return;
    const cached = getFromLocalUserCache(uid);
    if (isOfficialSocialIndiaAccount({ uid, username: cached?.username })) {
      return;
    }
    const now = new Date().toISOString();
    const snap = detectClientPlatform();
    const platformUpdates: Partial<User> = {
      lastClientPlatform: snap.platform,
      lastDeviceType: snap.deviceType,
    };

    if (snap.isApp) {
      platformUpdates.hasInstalledApp = true;
      platformUpdates.lastAppSeenAt = now;
      if (!cached?.firstAppSeenAt) {
        platformUpdates.firstAppSeenAt = now;
      }
      if (snap.isAndroidApk) {
        platformUpdates.hasAndroidApk = true;
        if (snap.appVersionName) platformUpdates.appVersionName = snap.appVersionName;
        if (snap.appVersionCode) platformUpdates.appVersionCode = snap.appVersionCode;
      }
      if (snap.isPwa) {
        platformUpdates.hasPwaInstalled = true;
      }
    }

    try {
      await updateDoc(doc(db, 'users', uid), {
        isOnline,
        lastSeen: now,
        updatedAt: now,
        ...platformUpdates,
      });
      saveToLocalUserCache({ uid, isOnline, lastSeen: now, ...platformUpdates });
    } catch (err) {
      console.warn('Presence update skipped:', err);
    }
  },

  async syncClientPlatform(
    uid: string,
    existingProfile?: Partial<User> | null,
    overridePlatform?: 'android_apk' | 'pwa'
  ): Promise<void> {
    if (!uid) return;
    const snap = detectClientPlatform();
    const effectivePlatform = overridePlatform || snap.platform;
    const isApp = effectivePlatform === 'android_apk' || effectivePlatform === 'pwa';
    const isAndroidApk = effectivePlatform === 'android_apk';
    const isPwa = effectivePlatform === 'pwa';
    const now = new Date().toISOString();

    const updates: Partial<User> = {
      lastClientPlatform: effectivePlatform,
      lastDeviceType: snap.deviceType,
    };

    if (isApp) {
      updates.hasInstalledApp = true;
      updates.lastAppSeenAt = now;
      if (!existingProfile?.firstAppSeenAt) {
        updates.firstAppSeenAt = now;
      }
      if (isAndroidApk) {
        updates.hasAndroidApk = true;
        if (snap.appVersionName) updates.appVersionName = snap.appVersionName;
        if (snap.appVersionCode) updates.appVersionCode = snap.appVersionCode;
      }
      if (isPwa) {
        updates.hasPwaInstalled = true;
      }
    }

    const needsWrite =
      existingProfile?.lastClientPlatform !== updates.lastClientPlatform ||
      existingProfile?.lastDeviceType !== updates.lastDeviceType ||
      (isApp && (
        !existingProfile?.hasInstalledApp ||
        !existingProfile?.firstAppSeenAt ||
        (isAndroidApk && (!existingProfile?.hasAndroidApk || existingProfile?.appVersionCode !== updates.appVersionCode)) ||
        (isPwa && !existingProfile?.hasPwaInstalled)
      ));

    const needsLocationSync =
      !existingProfile?.detectedCountry ||
      !existingProfile?.locationUpdatedAt ||
      Date.now() - Date.parse(existingProfile.locationUpdatedAt) > 24 * 60 * 60 * 1000;

    if (needsWrite) {
      try {
        await setDoc(doc(db, 'users', uid), updates, { merge: true });
        saveToLocalUserCache({ uid, ...updates });
      } catch (err) {
        console.warn('Client platform sync skipped:', err);
      }
    }

    if (needsLocationSync) {
      detectClientLocation()
        .then(async (geo) => {
          if (!geo.country && !geo.timezone) return;
          const locUpdates: Partial<User> = {
            locationUpdatedAt: new Date().toISOString(),
          };
          if (geo.country) locUpdates.detectedCountry = geo.country;
          if (geo.countryCode) locUpdates.detectedCountryCode = geo.countryCode;
          if (geo.region) locUpdates.detectedRegion = geo.region;
          if (geo.city) locUpdates.detectedCity = geo.city;
          if (geo.timezone) locUpdates.detectedTimezone = geo.timezone;
          if (
            geo.country &&
            (!existingProfile?.country || existingProfile.country === 'Not selected')
          ) {
            locUpdates.country = geo.country;
          }
          await setDoc(doc(db, 'users', uid), locUpdates, { merge: true });
          saveToLocalUserCache({ uid, ...locUpdates });
        })
        .catch(() => {});
    }
  },

  async recordApkDownload(uid: string): Promise<void> {
    if (!uid) return;
    const now = new Date().toISOString();
    try {
      await setDoc(
        doc(db, 'users', uid),
        {
          apkDownloadedAt: now,
          lastDeviceType: detectClientPlatform().deviceType,
        },
        { merge: true }
      );
      saveToLocalUserCache({ uid, apkDownloadedAt: now });
    } catch (err) {
      console.warn('APK download record skipped:', err);
    }
  },

  subscribeToUserPresence(
    uid: string,
    callback: (presence: { isOnline?: boolean; lastSeen?: string; isVerified?: boolean }) => void
  ): () => void {
    if (!uid) return () => {};
    return onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as Partial<User>;
        const lastSeen = typeof (data.lastSeen as any)?.toDate === 'function'
          ? (data.lastSeen as any).toDate().toISOString()
          : (data.lastSeen || undefined);
        const isOnline = typeof data.isOnline === 'boolean' ? data.isOnline : undefined;
        const isVerified = isUserVerified({ uid, ...data });
        saveToLocalUserCache({ uid, ...data, isOnline, lastSeen, isVerified });
        callback({ isOnline, lastSeen, isVerified });
      },
      (err) => {
        console.warn(`Presence subscription error for ${uid}:`, err);
      }
    );
  },

  // Increment video count
  async incrementVideoCount(uid: string, amount: number = 1): Promise<void> {
    const docRef = doc(db, 'users', uid);
    try {
      await updateDoc(docRef, {
        videosCount: increment(amount),
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
    }
  },

  // Shared economy constants (100 pts ≈ ₹0.08 – ₹0.10)
  // Daily cap: 250 pts/day (max ₹0.25/day/user from all sources combined)
  getPointsInrEstimate(pts: number): { minInr: number; maxInr: number } {
    const safePts = Math.max(0, Math.floor(Number(pts) || 0));
    return {
      minInr: Number(((safePts / 100) * 0.08).toFixed(2)),
      maxInr: Number(((safePts / 100) * 0.10).toFixed(2)),
    };
  },

  // Award points to user with silent daily limit of 250 points
  async awardPoints(uid: string, amount: number): Promise<number> {
    if (!uid || amount <= 0) return 0;

    const DAILY_CAP = 250;
    // Daily key: YYYY-MM-DD (UTC)
    const today = new Date().toISOString().slice(0, 10);
    const localDailyKey = `si_daily_pts_${uid}_${today}`;

    // Fast local guard to prevent unnecessary network traffic if user hit daily cap today
    const cachedDaily = Number(safeLocalGet(localDailyKey) || 0);
    if (cachedDaily >= DAILY_CAP) {
      return 0;
    }

    const docRef = doc(db, 'users', uid);
    try {
      const snap = await getDoc(docRef);
      if (!snap.exists()) return 0;
      const data = snap.data() as User;

      const userDate = data.dailyPointsDate || '';
      const currentEarnedToday = userDate === today ? Number(data.dailyPointsEarned || 0) : 0;

      if (currentEarnedToday >= DAILY_CAP) {
        safeLocalSet(localDailyKey, String(DAILY_CAP));
        return 0;
      }

      const pointsToAward = Math.min(Math.floor(amount), DAILY_CAP - currentEarnedToday);
      if (pointsToAward <= 0) return 0;

      const newEarnedToday = currentEarnedToday + pointsToAward;

      await setDoc(docRef, {
        points: increment(pointsToAward),
        dailyPointsDate: today,
        dailyPointsEarned: newEarnedToday,
        updatedAt: new Date().toISOString(),
      }, { merge: true });

      // Update local storage tracking
      safeLocalSet(localDailyKey, String(newEarnedToday));

      // Update memory cache
      const cached = getFromLocalUserCache(uid);
      if (cached) {
        cached.points = (cached.points || 0) + pointsToAward;
        cached.dailyPointsDate = today;
        cached.dailyPointsEarned = newEarnedToday;
        saveToLocalUserCache(cached);
      }
      return pointsToAward;
    } catch (err) {
      console.warn('Award points failed:', err);
      return 0;
    }
  },

  // Convert points to wallet balance in Indian Rupees (₹)
  // Minimum 100 points per conversion closes the old 10-pt round-up loophole.
  // Conversion rate: ₹0.08 – ₹0.10 per 100 points (max ₹0.10 per 100 points).
  async convertPointsToWallet(uid: string, pointsToConvert: number): Promise<{ newPoints: number; newWalletBalance: number; addedAmount: number }> {
    if (!uid) throw new Error('User UID is missing');
    const user = await this.getUserProfile(uid);
    if (!user) throw new Error('User profile not found');

    const MIN_CONVERT = 100;
    const currentPoints = Number(user.points || 0);
    const requestedPoints = Math.floor(Number(pointsToConvert));

    if (!Number.isFinite(requestedPoints) || requestedPoints < MIN_CONVERT) {
      throw new Error(`Minimum ${MIN_CONVERT} points required per conversion.`);
    }
    if (currentPoints < requestedPoints) {
      throw new Error(`Insufficient points balance. You have ${currentPoints} points.`);
    }

    // Dynamic random reward strictly bounded within ₹0.08 – ₹0.10 per 100 points
    const randomRatePer100 = 0.08 + (Math.random() * 0.02);
    const calculatedAmount = Math.min(
      (requestedPoints / 100) * 0.10,
      (requestedPoints / 100) * randomRatePer100
    );
    const addedAmount = Number(calculatedAmount.toFixed(2));
    if (addedAmount <= 0) {
      throw new Error(`Minimum ${MIN_CONVERT} points required per conversion.`);
    }

    const newPoints = Math.max(0, currentPoints - requestedPoints);
    const newWalletBalance = Number(((Number(user.walletBalance) || 0) + addedAmount).toFixed(2));

    const userRef = doc(db, 'users', uid);
    try {
      await updateDoc(userRef, {
        points: newPoints,
        walletBalance: newWalletBalance,
        updatedAt: new Date().toISOString()
      });
    } catch (updateErr) {
      await setDoc(userRef, {
        points: newPoints,
        walletBalance: newWalletBalance,
        updatedAt: new Date().toISOString()
      }, { merge: true });
    }

    // Update local cache
    saveToLocalUserCache({
      uid,
      points: newPoints,
      walletBalance: newWalletBalance
    });

    // Record in wallet_transactions ledger
    try {
      const txRef = doc(collection(db, 'wallet_transactions'));
      await setDoc(txRef, {
        txId: txRef.id,
        userId: uid,
        username: user.username || 'user',
        amount: addedAmount,
        pointsConverted: requestedPoints,
        type: 'points_to_wallet',
        description: `Converted ${requestedPoints} Points to ₹${addedAmount.toFixed(2)} Wallet Balance`,
        createdAt: new Date().toISOString()
      });
    } catch (e) {
      console.warn('Could not record points conversion transaction:', e);
    }

    return { newPoints, newWalletBalance, addedAmount };
  },

  // Top up / replenish wallet balance
  async replenishWallet(uid: string, amount: number): Promise<number> {
    const user = await this.getUserProfile(uid);
    if (!user) throw new Error('User not found');
    const newBalance = Number(((user.walletBalance || 0) + amount).toFixed(2));
    await this.updateProfile(uid, { walletBalance: newBalance });
    return newBalance;
  },

  // Retrieve private user info
  async getPrivateInfo(uid: string): Promise<PrivateUserInfo | null> {
    const docRef = doc(db, 'users', uid, 'private', 'info');
    try {
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        return snap.data() as PrivateUserInfo;
      }
      return null;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${uid}/private/info`);
      return null;
    }
  },

  // Set or update private info
  async setPrivateInfo(uid: string, info: PrivateUserInfo): Promise<void> {
    const docRef = doc(db, 'users', uid, 'private', 'info');
    try {
      await setDoc(docRef, info);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/private/info`);
    }
  },

  // Synchronous 0ms channel search against all local/memory profile caches
  searchCachedUsers(term: string): User[] {
    const cleanTerm = term.trim().toLowerCase().replace(/^@/, '');
    if (!cleanTerm) return [];
    const pool = collectCachedUserPool();
    return rankMatchingUsers(Array.from(pool.values()), cleanTerm).slice(0, 20);
  },

  hasMoreUsersSearch(): boolean {
    return usersSearchHasMore;
  },

  // Fetch one bounded cursor batch of users for progressive channel search
  async _fetchNextUsersSearchBatch(pageSize = 35): Promise<{ added: User[]; hasMore: boolean }> {
    if (!usersSearchHasMore) return { added: [], hasMore: false };
    if (usersSearchBatchInFlight) return usersSearchBatchInFlight;

    const run = (async () => {
      try {
        let q = query(collection(db, 'users'));
        if (usersSearchCursor) {
          q = query(q, startAfter(usersSearchCursor));
        }
        q = query(q, limit(pageSize));
        const snap = await getDocs(q);
        const added: User[] = [];
        snap.docs.forEach((d) => {
          const raw = d.data() as User;
          const uid = raw.uid || d.id;
          if (!uid) return;
          const status = String(raw.status || '').toLowerCase();
          if (status === 'banned' || status === 'suspended' || status === 'deleted') return;
          const normalized: User = { ...raw, uid };
          if (!usersSearchPool.has(uid)) added.push(normalized);
          usersSearchPool.set(uid, normalized);
          saveToLocalUserCache(normalized, true);
        });
        if (snap.docs.length > 0) {
          usersSearchCursor = snap.docs[snap.docs.length - 1];
        }
        usersSearchHasMore = snap.docs.length >= pageSize;
        return { added, hasMore: usersSearchHasMore };
      } catch (err) {
        console.warn('Bounded user search batch failed:', err);
        return { added: [], hasMore: false };
      } finally {
        usersSearchBatchInFlight = null;
      }
    })();

    usersSearchBatchInFlight = run;
    return run;
  },

  // Fast progressive channel search: 0ms cache -> indexed prefix queries -> bounded fallback batch
  async searchUsersProgressive(
    term: string,
    onUpdate?: (users: User[], isFinal: boolean, hasMoreServer?: boolean) => void
  ): Promise<User[]> {
    const rawTrimmed = term.trim().replace(/^@/, '');
    const cleanTerm = rawTrimmed.toLowerCase();
    if (!cleanTerm) {
      onUpdate?.([], true, false);
      return [];
    }

    const pool = collectCachedUserPool();
    const initial = rankMatchingUsers(Array.from(pool.values()), cleanTerm).slice(0, 20);
    if (initial.length > 0) {
      onUpdate?.(initial, false, usersSearchHasMore);
    }

    const mergeAndEmit = (users: User[], isFinal: boolean) => {
      users.forEach((u) => {
        if (!u?.uid) return;
        const status = String(u.status || '').toLowerCase();
        if (status === 'banned' || status === 'suspended' || status === 'deleted') return;
        pool.set(u.uid, u);
        usersSearchPool.set(u.uid, u);
        saveToLocalUserCache(u, true);
      });
      const ranked = rankMatchingUsers(Array.from(pool.values()), cleanTerm).slice(0, 20);
      onUpdate?.(ranked, isFinal, usersSearchHasMore);
      return ranked;
    };

    try {
      // Fast parallel indexed single-field prefix queries (no full collection download!)
      const titleCaseTerm = rawTrimmed.charAt(0).toUpperCase() + rawTrimmed.slice(1);
      const prefixQueries = [
        getDocs(
          query(
            collection(db, 'users'),
            where('username', '>=', cleanTerm),
            where('username', '<=', `${cleanTerm}\uf8ff`),
            limit(10)
          )
        ),
        getDocs(
          query(
            collection(db, 'users'),
            where('displayName', '>=', rawTrimmed),
            where('displayName', '<=', `${rawTrimmed}\uf8ff`),
            limit(10)
          )
        ),
      ];
      if (titleCaseTerm !== rawTrimmed) {
        prefixQueries.push(
          getDocs(
            query(
              collection(db, 'users'),
              where('displayName', '>=', titleCaseTerm),
              where('displayName', '<=', `${titleCaseTerm}\uf8ff`),
              limit(10)
            )
          )
        );
      }

      const settled = await Promise.allSettled(prefixQueries);
      const prefixHits: User[] = [];
      settled.forEach((res) => {
        if (res.status !== 'fulfilled') return;
        res.value.docs.forEach((d) => {
          const data = d.data() as User;
          prefixHits.push({ ...data, uid: data.uid || d.id });
        });
      });

      const afterPrefix = mergeAndEmit(prefixHits, false);

      // Only scan a single bounded fallback batch if prefix queries found very few matches
      if (afterPrefix.length < 4 && usersSearchHasMore) {
        const batch = await this._fetchNextUsersSearchBatch(35);
        return mergeAndEmit(batch.added, true);
      }

      onUpdate?.(afterPrefix, true, usersSearchHasMore);
      return afterPrefix;
    } catch (err) {
      console.error('Progressive channel search error:', err);
      onUpdate?.(initial, true, usersSearchHasMore);
      return initial;
    }
  },

  async loadMoreUsersForSearch(term: string): Promise<{ users: User[]; hasMoreServer: boolean }> {
    const cleanTerm = term.trim().toLowerCase().replace(/^@/, '');
    if (!cleanTerm || !usersSearchHasMore) {
      return { users: this.searchCachedUsers(term), hasMoreServer: usersSearchHasMore };
    }
    await this._fetchNextUsersSearchBatch(35);
    const pool = collectCachedUserPool();
    return {
      users: rankMatchingUsers(Array.from(pool.values()), cleanTerm).slice(0, 30),
      hasMoreServer: usersSearchHasMore,
    };
  },

  // Search users / channels by username, display name, handle or bio
  async searchUsers(term: string): Promise<User[]> {
    if (!term.trim()) return [];
    const results = await this.searchUsersProgressive(term);
    return results.slice(0, 12);
  },

  // Get all registered users (sorted newest first)
  async getAllUsers(): Promise<User[]> {
    const q = query(collection(db, 'users'));
    try {
      const snap = await getDocs(q);
      const usersList = snap.docs.map(d => {
        const data = d.data() as User;
        return {
          ...data,
          uid: data.uid || d.id,
        };
      });
      return usersList.sort((a, b) => {
        const createdDiff = parseDateMs(b.createdAt) - parseDateMs(a.createdAt);
        if (createdDiff !== 0) return createdDiff;
        const updatedDiff = parseDateMs(b.updatedAt) - parseDateMs(a.updatedAt);
        if (updatedDiff !== 0) return updatedDiff;
        return (a.username || '').localeCompare(b.username || '');
      });
    } catch (err) {
      console.error('Failed to fetch all users:', err);
      return [];
    }
  },

  // Fetch lightweight pool of real users prioritizing verified/blue-tick accounts for Home suggestions
  async getSuggestedCreatorsPool(forceRefresh = false): Promise<User[]> {
    if (
      !forceRefresh &&
      suggestedPoolCache &&
      Date.now() - suggestedPoolCache.timestamp < SUGGESTED_POOL_TTL_MS
    ) {
      return suggestedPoolCache.data;
    }

    if (!forceRefresh && inFlightSuggestedPoolPromise) {
      return inFlightSuggestedPoolPromise;
    }

    const fetchPromise = (async () => {
      try {
        const [verifiedSnap, proSnap, generalSnap] = await Promise.allSettled([
          getDocs(query(collection(db, 'users'), where('isVerified', '==', true), limit(30))),
          getDocs(query(collection(db, 'users'), where('isPro', '==', true), limit(20))),
          getDocs(query(collection(db, 'users'), limit(40))),
        ]);

        const byUid = new Map<string, User>();
        const collectSnap = (result: PromiseSettledResult<any>) => {
          if (result.status !== 'fulfilled') return;
          result.value.docs.forEach((d: any) => {
            const raw = d.data() as User;
            const uid = raw.uid || d.id;
            if (!uid) return;
            const status = String(raw.status || '').toLowerCase();
            if (status === 'banned' || status === 'suspended' || status === 'deleted') return;
            if (!raw.username && !raw.displayName) return;
            const normalized: User = { ...raw, uid };
            byUid.set(uid, normalized);
            saveToLocalUserCache(normalized, true);
          });
        };

        collectSnap(verifiedSnap);
        collectSnap(proSnap);
        collectSnap(generalSnap);

        const list = [...byUid.values()];
        if (list.length > 0) {
          suggestedPoolCache = { data: list, timestamp: Date.now() };
          return list;
        }
      } catch (err) {
        console.warn('Suggested creators fetch error:', err);
      }

      if (allUsersSearchPoolCache?.data?.length) {
        return allUsersSearchPoolCache.data;
      }

      const dir = readUsersDirectory();
      if (dir) {
        return Object.entries<any>(dir)
          .map(([uid, entry]) => ({
            uid,
            displayName: entry.displayName || entry.username || 'Creator',
            username: entry.username || '',
            photoURL: entry.photoURL || '',
            followersCount: entry.followersCount || 0,
            email: '',
            followingCount: 0,
            videosCount: 0,
            role: 'user' as const,
            status: 'active' as const,
            points: 0,
            walletBalance: 0,
            country: entry.country || 'Not selected',
            isVerified: Boolean(entry.isVerified),
            createdAt: '',
            updatedAt: '',
          }))
          .filter((u) => Boolean(u.username || u.displayName));
      }

      return [];
    })().finally(() => {
      inFlightSuggestedPoolPromise = null;
    });

    inFlightSuggestedPoolPromise = fetchPromise;
    return fetchPromise;
  },

  // Pick 4-5 random creators from pool with strong Blue Tick majority
  pickRandomSuggestedCreators(
    pool: User[],
    options?: {
      currentUserUid?: string;
      excludeUids?: Set<string> | string[];
      count?: number;
    }
  ): User[] {
    const count = Math.max(1, options?.count ?? 5);
    const excludeSet = new Set<string>(
      Array.isArray(options?.excludeUids)
        ? options.excludeUids
        : options?.excludeUids
          ? Array.from(options.excludeUids)
          : []
    );
    if (options?.currentUserUid) {
      excludeSet.add(options.currentUserUid);
    }

    const eligible = pool.filter((u) => {
      if (!u?.uid || excludeSet.has(u.uid)) return false;
      const status = String(u.status || '').toLowerCase();
      if (status === 'banned' || status === 'suspended' || status === 'deleted') return false;
      return Boolean((u.displayName || u.username || '').trim());
    });

    if (eligible.length === 0) return [];

    const verifiedList = shuffleUsers(eligible.filter((u) => isUserVerified(u)));
    const regularList = shuffleUsers(eligible.filter((u) => !isUserVerified(u)));

    // Keep most accounts Blue Tick (e.g. 4 verified + 1 regular when both exist, or up to all 5 verified)
    let targetVerified = Math.min(verifiedList.length, count);
    if (regularList.length > 0 && count >= 4 && verifiedList.length >= count - 1) {
      targetVerified = count - 1; // 4 blue-tick + 1 regular out of 5 (80% verified)
    }

    const pickedVerified = verifiedList.slice(0, targetVerified);
    const remainingNeeded = Math.max(0, count - pickedVerified.length);
    const pickedRegular = regularList.slice(0, remainingNeeded);

    const combined = [...pickedVerified, ...pickedRegular];
    if (combined.length < count) {
      const used = new Set(combined.map((u) => u.uid));
      for (const extra of [...verifiedList, ...regularList]) {
        if (combined.length >= count) break;
        if (!used.has(extra.uid)) {
          used.add(extra.uid);
          combined.push(extra);
        }
      }
    }

    return shuffleUsers(combined).slice(0, count);
  },

  // Recover or create a profile for an authenticated Firebase user
  async recoverOrCreateProfile(fbUser: any): Promise<User> {
    const existing = await this.getUserProfile(fbUser.uid);
    if (existing) return existing;

    let baseUsername = (fbUser.email?.split('@')[0] || fbUser.displayName || 'user')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .slice(0, 15);
    if (baseUsername.length < 3) baseUsername = `user_${baseUsername}`;

    let finalUsername = baseUsername;
    let counter = 1;
    while (await this.isUsernameTaken(finalUsername)) {
      finalUsername = `${baseUsername.slice(0, 13)}_${counter}`;
      counter++;
    }

    const email = fbUser.email || `${finalUsername}@socialindia.com`;
    const displayName = fbUser.displayName || finalUsername;
    const photoURL = fbUser.photoURL || '';

    const newProfile: Partial<User> = {
      username: finalUsername,
      displayName,
      email,
      photoURL,
      emailVerified: fbUser.emailVerified || false,
      country: 'Not selected',
      role: 'user',
      newsletter: true,
    };

    await this.createUserProfile(fbUser.uid, newProfile);
    const created = await this.getUserProfile(fbUser.uid);
    if (created) {
      await this.ensureDefaultSubscription(created.uid);
    }
    return created || (newProfile as User);
  },

  // Find the official SocialIndia channel account
  async getOfficialSocialIndiaAccount(): Promise<User | null> {
    try {
      const q = query(
        collection(db, 'users'),
        where('username', '==', 'socialindia'),
        limit(1)
      );
      const snap = await getDocs(q);
      if (!snap.empty) {
        const u = snap.docs[0].data() as User;
        saveToLocalUserCache(u);
        return u;
      }
      const directDoc = await getDoc(doc(db, 'users', 'RTUVtjrw5sPWaiq10OIMiloF8HQ2'));
      if (directDoc.exists()) {
        const u = directDoc.data() as User;
        saveToLocalUserCache(u);
        return u;
      }
      return null;
    } catch (err) {
      console.warn('Error fetching official SocialIndia account:', err);
      return null;
    }
  },

  // Backward compatibility alias
  async ensureSocialIndiaAccount(): Promise<string> {
    const acc = await this.getOfficialSocialIndiaAccount();
    return acc?.uid || 'RTUVtjrw5sPWaiq10OIMiloF8HQ2';
  },

  // Ensure every user account has SocialIndia subscribed by default unless explicitly unsubscribed
  async ensureDefaultSubscription(userId: string): Promise<void> {
    if (!userId) return;
    try {
      const officialUser = await this.getOfficialSocialIndiaAccount();
      const officialUid = officialUser?.uid || 'RTUVtjrw5sPWaiq10OIMiloF8HQ2';

      if (userId === officialUid || userId === 'socialindia') return;

      const privateInfo = await this.getPrivateInfo(userId);
      if (privateInfo && privateInfo.socialIndiaDefaultSubbed) {
        // User has already had default subscription initialized.
        // If they chose to unsubscribe later, respect their decision!
        return;
      }

      // 1. Clean up any stale dummy subscription using 'socialindia' as doc ID
      try {
        const dummyRef = doc(db, 'users', userId, 'subscriptions', 'socialindia');
        const dummySnap = await getDoc(dummyRef);
        if (dummySnap.exists()) {
          await deleteDoc(dummyRef);
        }
      } catch (_) {}

      // 2. Ensure official subscription using the real account UID
      const subRef = doc(db, 'users', userId, 'subscriptions', officialUid);
      const subSnap = await getDoc(subRef);

      if (!subSnap.exists()) {
        const subData: Subscription = {
          subscriberId: userId,
          creatorId: officialUid,
          creatorUsername: officialUser?.username || 'socialindia',
          creatorDisplayName: officialUser?.displayName || 'SocialIndia',
          creatorPhotoURL: officialUser?.photoURL || '',
          createdAt: new Date().toISOString(),
        };
        await setDoc(subRef, subData);

        try {
          await updateDoc(doc(db, 'users', userId), {
            followingCount: increment(1)
          });
        } catch {}
        try {
          await updateDoc(doc(db, 'users', officialUid), {
            followersCount: increment(1)
          });
        } catch {}
      }

      const updatedPrivate = {
        ...(privateInfo || { email: '', theme: 'system' }),
        socialIndiaDefaultSubbed: true
      };
      await this.setPrivateInfo(userId, updatedPrivate);
    } catch (err) {
      console.warn('Ensure default subscription error:', err);
    }
  }
};
