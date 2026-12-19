import { 
  collection, 
  addDoc, 
  query, 
  where, 
  orderBy, 
  limit,
  documentId,
  onSnapshot, 
  getDocs, 
  deleteDoc,
  doc,
  getDoc,
  updateDoc,
  setDoc,
  writeBatch,
  Timestamp 
} from 'firebase/firestore';
import { db, auth } from '../firebase';
import { ChatMessage, ChatSession, User } from '../types';
import { userService } from './userService';
import {
  autoSaveIncomingChatImages,
  AutoSaveChatMessageCandidate,
} from '../utils/mediaDownloadShare';
import {
  OFFICIAL_SOCIALINDIA_UID,
  OFFICIAL_CREATOR_COMMUNITY_ID,
  OFFICIAL_CREATOR_COMMUNITY_NAME,
  OFFICIAL_CREATOR_COMMUNITY_DESCRIPTION,
  isOfficialSocialIndiaAccount,
  isOfficialCreatorCommunity,
  isUserVerified,
} from '../utils/userUtils';
import { getCloudinaryConfigAsync, videoService } from './videoService';
import {
  ensureUserE2EEIdentity,
  cachePartnerPublicKey,
  getPartnerPublicKey,
  encryptDirectText,
  decryptDirectText,
  encryptGroupText,
  decryptGroupText,
  generateRandomGroupKeyB64,
  cacheGroupSecretKey,
  getCachedGroupSecretKey,
  wrapGroupKeyForMembers,
  unwrapGroupKeyForMember,
  WrappedGroupKeyMap,
  encryptPocketText,
  decryptPocketText,
  isEncryptedCiphertext,
  sealLocalJson,
  unsealLocalJson,
} from '../utils/messageCrypto';

const decryptedTextMemo = new Map<string, string>();
const MAX_DECRYPT_MEMO = 2000;

async function cachedDecryptDirect(
  myUid: string,
  partnerUid: string,
  raw: string,
  partnerPub?: JsonWebKey | null
): Promise<string> {
  if (!raw || !isEncryptedCiphertext(raw)) return raw || '';
  const memoKey = `dm:${myUid}:${partnerUid}:${raw}`;
  const hit = decryptedTextMemo.get(memoKey);
  if (hit !== undefined) return hit;
  const plain = await decryptDirectText(myUid, partnerUid, raw, partnerPub);
  if (plain !== 'Encrypted message' && plain !== 'Encrypted note') {
    if (decryptedTextMemo.size >= MAX_DECRYPT_MEMO) decryptedTextMemo.clear();
    decryptedTextMemo.set(memoKey, plain);
  }
  return plain;
}

async function cachedDecryptGroup(
  groupId: string,
  raw: string,
  groupKeyB64?: string | null
): Promise<string> {
  if (!raw || !isEncryptedCiphertext(raw)) return raw || '';
  const memoKey = `grp:${groupId}:${groupKeyB64 ? 'v2' : 'auto'}:${raw}`;
  const hit = decryptedTextMemo.get(memoKey);
  if (hit !== undefined) return hit;
  const plain = await decryptGroupText(groupId, raw, groupKeyB64);
  if (plain !== 'Encrypted message') {
    if (decryptedTextMemo.size >= MAX_DECRYPT_MEMO) decryptedTextMemo.clear();
    decryptedTextMemo.set(memoKey, plain);
  }
  return plain;
}

async function cachedDecryptPocket(uid: string, raw: string): Promise<string> {
  if (!raw || !isEncryptedCiphertext(raw)) return raw || '';
  const memoKey = `pocket:${uid}:${raw}`;
  const hit = decryptedTextMemo.get(memoKey);
  if (hit !== undefined) return hit;
  const plain = await decryptPocketText(uid, raw);
  if (plain !== 'Encrypted note' && plain !== 'Encrypted message') {
    if (decryptedTextMemo.size >= MAX_DECRYPT_MEMO) decryptedTextMemo.clear();
    decryptedTextMemo.set(memoKey, plain);
  }
  return plain;
}

const getChatCacheKey = (userA: string, userB: string) => {
  const sorted = [userA, userB].sort().join('_');
  return `socialindia_chat_msgs_${sorted}`;
};

const getConversationId = (userA: string, userB: string) =>
  [userA, userB].sort().join('_');

const isPermissionDeniedError = (err: unknown): boolean => {
  const code = (err as any)?.code;
  const msg = String((err as any)?.message || '').toLowerCase();
  return code === 'permission-denied' || msg.includes('missing or insufficient permissions');
};

const partnerProfileCache = new Map<string, { profile: User | null; expiresAt: number }>();
const partnerProfileRequests = new Map<string, Promise<User | null>>();
const partnerFreshRefreshAt = new Map<string, number>();
const PARTNER_CACHE_TTL_MS = 300_000; // 5 minutes

const memorySessionsCache = new Map<string, ChatSession[]>();
const memoryMessagesCache = new Map<string, ChatMessage[]>();
const warmedChatUids = new Set<string>();
const warmedChatPromises = new Map<string, Promise<void>>();
const legacyDiscoveryCompletedUids = new Set<string>();

export interface OfflineQueuedMessage {
  clientTempId: string;
  userId: string;
  targetId: string;
  chatKind: 'direct' | 'group' | 'pocket';
  senderDisplayName: string;
  text: string;
  mediaUrl?: string;
  mediaType?: 'image' | 'video' | 'sticker' | 'gif' | 'audio';
  mediaDuration?: number;
  waveform?: number[];
  replyTo?: ChatMessage['replyTo'];
  createdAt: string;
}

const outboxMemoryCache = new Map<string, OfflineQueuedMessage[]>();
const flushingOutboxPromises = new Map<string, Promise<void>>();

const getOutboxStorageKey = (userId: string) => `socialindia_chat_outbox_${userId}`;

const getOfflineMediaPreviewLabel = (mediaType?: ChatMessage['mediaType']): string => {
  switch (mediaType) {
    case 'image': return '📷 Photo';
    case 'video': return '🎥 Video';
    case 'audio': return '🎤 Voice message';
    case 'sticker': return '🌟 Sticker';
    case 'gif': return '🎞️ GIF';
    default: return 'Attachment';
  }
};

export const normalizeMessageReactions = (raw: unknown): Record<string, string[]> | undefined => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const result: Record<string, string[]> = {};
  for (const [emoji, uids] of Object.entries(raw as Record<string, unknown>)) {
    const cleanEmoji = emoji.trim();
    if (!cleanEmoji || !Array.isArray(uids)) continue;
    const uniqueUids = Array.from(new Set(uids.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)));
    if (uniqueUids.length > 0) {
      result[cleanEmoji] = uniqueUids;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
};

export const computeNextMessageReactions = (
  currentReactions: Record<string, string[]> | undefined,
  userId: string,
  emoji: string
): Record<string, string[]> => {
  const cleanEmoji = emoji.trim();
  const next: Record<string, string[]> = {};
  let hadSameReaction = false;

  if (currentReactions && typeof currentReactions === 'object') {
    for (const [key, list] of Object.entries(currentReactions)) {
      if (!Array.isArray(list)) continue;
      if (key === cleanEmoji && list.includes(userId)) {
        hadSameReaction = true;
      }
      const filtered = list.filter(id => id !== userId);
      if (filtered.length > 0) {
        next[key] = filtered;
      }
    }
  }

  if (!hadSameReaction && cleanEmoji) {
    next[cleanEmoji] = [...(next[cleanEmoji] || []), userId];
  }

  return next;
};

const toPendingChatMessage = (item: OfflineQueuedMessage): ChatMessage => ({
  id: item.clientTempId,
  clientTempId: item.clientTempId,
  senderId: item.userId,
  receiverId: item.chatKind === 'pocket' ? item.userId : item.targetId,
  ...(item.chatKind === 'group' ? { groupId: item.targetId } : {}),
  senderDisplayName: item.senderDisplayName,
  text: item.text,
  ...(item.mediaUrl ? { mediaUrl: item.mediaUrl } : {}),
  ...(item.mediaType ? { mediaType: item.mediaType } : {}),
  ...(typeof item.mediaDuration === 'number' ? { mediaDuration: item.mediaDuration } : {}),
  ...(Array.isArray(item.waveform) ? { waveform: item.waveform } : {}),
  ...(item.replyTo ? { replyTo: item.replyTo } : {}),
  deliveryStatus: 'pending',
  createdAt: item.createdAt,
  read: false,
});

const unreadCacheByUser = new Map<string, { bySender: Record<string, number>; total: number }>();
const sharedUnreadSubscriptions = new Map<
  string,
  {
    listeners: Set<(countsBySender: Record<string, number>, totalUnread: number) => void>;
    unsubscribeFirestore: () => void;
  }
>();

const getCachedChatPartnerProfile = (uid: string): User | null => {
  const cached = partnerProfileCache.get(uid);
  if (cached && cached.profile) return cached.profile;
  const localProfile = userService.getCachedUserProfile(uid);
  if (localProfile) {
    partnerProfileCache.set(uid, { profile: localProfile, expiresAt: Date.now() + PARTNER_CACHE_TTL_MS });
    return localProfile;
  }
  return null;
};

const getChatPartnerProfile = (uid: string): Promise<User | null> => {
  const cached = partnerProfileCache.get(uid);
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.profile);

  const localProfile = userService.getCachedUserProfile(uid);
  if (localProfile) {
    partnerProfileCache.set(uid, { profile: localProfile, expiresAt: Date.now() + PARTNER_CACHE_TTL_MS });
    return Promise.resolve(localProfile);
  }

  const pending = partnerProfileRequests.get(uid);
  if (pending) return pending;

  const request = userService.getUserProfile(uid, false).then(profile => {
    partnerProfileCache.set(uid, { profile, expiresAt: Date.now() + PARTNER_CACHE_TTL_MS });
    return profile;
  }).finally(() => {
    partnerProfileRequests.delete(uid);
  });
  partnerProfileRequests.set(uid, request);
  return request;
};

const batchFetchChatPartnerProfiles = async (
  uids: string[],
  forceRefresh = false
): Promise<Map<string, User>> => {
  const uniqueUids = [...new Set(uids.filter((id): id is string => Boolean(id && id.trim())))];
  const result = new Map<string, User>();
  const toFetch: string[] = [];

  for (const uid of uniqueUids) {
    if (!forceRefresh) {
      const mem = partnerProfileCache.get(uid);
      if (mem && mem.profile && mem.expiresAt > Date.now()) {
        result.set(uid, mem.profile);
        continue;
      }
      const local = userService.getCachedUserProfile(uid);
      if (local) {
        partnerProfileCache.set(uid, { profile: local, expiresAt: Date.now() + PARTNER_CACHE_TTL_MS });
        result.set(uid, local);
        continue;
      }
    }
    toFetch.push(uid);
  }

  if (toFetch.length === 0) return result;

  const chunks: string[][] = [];
  for (let i = 0; i < toFetch.length; i += 30) {
    chunks.push(toFetch.slice(i, i + 30));
  }

  await Promise.all(
    chunks.map(async (chunk) => {
      try {
        const snap = await getDocs(
          query(collection(db, 'users'), where(documentId(), 'in', chunk))
        );
        const foundIds = new Set<string>();
        snap.docs.forEach((docSnap) => {
          const raw = docSnap.data() as User & { e2eePublicKey?: JsonWebKey };
          const profile: User = { ...raw, uid: raw.uid || docSnap.id };
          if (raw.e2eePublicKey) {
            cachePartnerPublicKey(profile.uid, raw.e2eePublicKey);
          }
          foundIds.add(profile.uid);
          partnerProfileCache.set(profile.uid, {
            profile,
            expiresAt: Date.now() + PARTNER_CACHE_TTL_MS,
          });
          userService.cacheUserProfile(profile);
          result.set(profile.uid, profile);
        });
        for (const id of chunk) {
          if (!foundIds.has(id)) {
            partnerProfileCache.set(id, {
              profile: null,
              expiresAt: Date.now() + 60_000,
            });
          }
        }
      } catch {
        const fallback = await Promise.all(
          chunk.map(uid => userService.getUserProfile(uid, forceRefresh).catch(() => null))
        );
        fallback.forEach((profile) => {
          if (profile) {
            partnerProfileCache.set(profile.uid, {
              profile,
              expiresAt: Date.now() + PARTNER_CACHE_TTL_MS,
            });
            result.set(profile.uid, profile);
          }
        });
      }
    })
  );

  return result;
};

interface OfficialCommunityMeta {
  uid: string;
  photoURL: string;
  displayName: string;
  account: User | null;
}

const OFFICIAL_META_STORAGE_KEY = 'si_official_socialindia_meta';

const readStoredOfficialMeta = (): OfficialCommunityMeta | null => {
  try {
    const raw = localStorage.getItem(OFFICIAL_META_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OfficialCommunityMeta;
    if (parsed && parsed.uid) return parsed;
  } catch {}
  return null;
};

let cachedOfficialCommunityMeta: { value: OfficialCommunityMeta; expiresAt: number } | null = (() => {
  const stored = typeof window !== 'undefined' ? readStoredOfficialMeta() : null;
  return stored ? { value: stored, expiresAt: Date.now() + 300_000 } : null;
})();
let pendingOfficialCommunityMeta: Promise<OfficialCommunityMeta> | null = null;

async function resolveOfficialSocialIndiaMeta(): Promise<OfficialCommunityMeta> {
  if (cachedOfficialCommunityMeta && cachedOfficialCommunityMeta.expiresAt > Date.now()) {
    return cachedOfficialCommunityMeta.value;
  }
  if (pendingOfficialCommunityMeta) return pendingOfficialCommunityMeta;

  pendingOfficialCommunityMeta = userService
    .getOfficialSocialIndiaAccount()
    .then((account) => {
      const meta: OfficialCommunityMeta = {
        uid: account?.uid || OFFICIAL_SOCIALINDIA_UID,
        photoURL: account?.photoURL || '',
        displayName: account?.displayName || 'SocialIndia',
        account,
      };
      cachedOfficialCommunityMeta = {
        value: meta,
        expiresAt: Date.now() + 600_000,
      };
      try {
        localStorage.setItem(OFFICIAL_META_STORAGE_KEY, JSON.stringify(meta));
      } catch {}
      return meta;
    })
    .catch(() => ({
      uid: OFFICIAL_SOCIALINDIA_UID,
      photoURL: '',
      displayName: 'SocialIndia',
      account: null,
    }))
    .finally(() => {
      pendingOfficialCommunityMeta = null;
    });

  return pendingOfficialCommunityMeta;
}

function buildOfficialCommunitySession(
  meta: OfficialCommunityMeta,
  data?: Record<string, any>
): ChatSession {
  const createdBy = (typeof data?.createdBy === 'string' && data.createdBy.trim())
    ? data.createdBy.trim()
    : meta.uid;
  const adminIds = Array.isArray(data?.adminIds) && data.adminIds.length > 0
    ? [...new Set([...data.adminIds, meta.uid, OFFICIAL_SOCIALINDIA_UID])]
    : [...new Set([meta.uid, OFFICIAL_SOCIALINDIA_UID])];
  const lastMessageTime = data?.lastMessageAt?.toDate
    ? data.lastMessageAt.toDate().toISOString()
    : undefined;
  const participants = Array.isArray(data?.participants) && data.participants.length > 0
    ? data.participants
    : [meta.uid];
  const resolvedPhoto =
    (typeof data?.photoURL === 'string' && data.photoURL.trim()) ||
    meta.photoURL ||
    undefined;

  return {
    userId: OFFICIAL_CREATOR_COMMUNITY_ID,
    displayName:
      (typeof data?.name === 'string' && data.name.trim()) ||
      OFFICIAL_CREATOR_COMMUNITY_NAME,
    username: 'community',
    photoURL: resolvedPhoto,
    description:
      (typeof data?.description === 'string' && data.description.trim()) ||
      OFFICIAL_CREATOR_COMMUNITY_DESCRIPTION,
    createdBy,
    adminIds,
    isGroup: true,
    isOfficialCommunity: true,
    adminOnlyMessaging: true,
    isVerified: true,
    participantIds: participants,
    lastMessage: data?.lastMessage || undefined,
    lastMessageTime,
    unreadCount: 0,
  };
}

let officialCommunityEnsurePromise: Promise<void> | null = null;

async function ensureOfficialCreatorCommunityDoc(): Promise<void> {
  if (officialCommunityEnsurePromise) return officialCommunityEnsurePromise;
  officialCommunityEnsurePromise = (async () => {
    try {
      const ref = doc(db, 'conversations', OFFICIAL_CREATOR_COMMUNITY_ID);
      const snap = await getDoc(ref);
      if (snap.exists()) return;
      const meta = await resolveOfficialSocialIndiaMeta();
      await setDoc(
        ref,
        {
          isGroup: true,
          isOfficialCommunity: true,
          adminOnlyMessaging: true,
          name: OFFICIAL_CREATOR_COMMUNITY_NAME,
          description: OFFICIAL_CREATOR_COMMUNITY_DESCRIPTION,
          photoURL: meta.photoURL || '',
          createdBy: meta.uid,
          adminIds: [...new Set([meta.uid, OFFICIAL_SOCIALINDIA_UID])],
          participants: [meta.uid],
          lastMessage: '',
          lastMessageAt: null,
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now(),
        },
        { merge: true }
      );
    } catch (err) {
      console.warn('Official Creator Community bootstrap notice:', err);
    } finally {
      officialCommunityEnsurePromise = null;
    }
  })();
  return officialCommunityEnsurePromise;
}

async function isActorOfficialCommunityAdmin(
  actorUid: string,
  groupData?: Record<string, any> | null
): Promise<boolean> {
  if (!actorUid) return false;
  if (actorUid === OFFICIAL_SOCIALINDIA_UID) return true;
  if (groupData?.createdBy === actorUid) return true;
  if (Array.isArray(groupData?.adminIds) && groupData.adminIds.includes(actorUid)) {
    return true;
  }
  const meta = await resolveOfficialSocialIndiaMeta();
  if (meta.uid === actorUid) return true;
  const profile = await getChatPartnerProfile(actorUid).catch(() => null);
  return isOfficialSocialIndiaAccount(profile);
}

function isLegacyCreatorClubTitle(name?: unknown): boolean {
  if (typeof name !== 'string') return false;
  return name.trim().toLowerCase().startsWith('socialindia creator club');
}

let cachedLegacyCreatorClubDoc: { id: string; data: Record<string, any> } | null | undefined = undefined;
let legacyCreatorClubMigrationDone = false;

async function findLegacyCreatorClubDoc(): Promise<{ id: string; data: Record<string, any> } | null> {
  if (cachedLegacyCreatorClubDoc !== undefined) return cachedLegacyCreatorClubDoc;
  try {
    for (const candidateName of [OFFICIAL_CREATOR_COMMUNITY_NAME, 'SocialIndia Creator Club']) {
      const snap = await getDocs(
        query(collection(db, 'conversations'), where('name', '==', candidateName), limit(5))
      );
      const match = snap.docs.find((d) => {
        const data = d.data() || {};
        return d.id !== OFFICIAL_CREATOR_COMMUNITY_ID && (data.isGroup === true || d.id.startsWith('grp_'));
      });
      if (match) {
        cachedLegacyCreatorClubDoc = { id: match.id, data: match.data() || {} };
        return cachedLegacyCreatorClubDoc;
      }
    }
  } catch (err) {
    console.warn('Legacy creator club lookup notice:', err);
  }
  cachedLegacyCreatorClubDoc = null;
  return null;
}

async function migrateLegacyCreatorClubMessagesIfAdmin(
  actorUid: string,
  legacyIdHint?: string
): Promise<void> {
  if (legacyCreatorClubMigrationDone || !actorUid) return;
  try {
    const isAdmin = await isActorOfficialCommunityAdmin(actorUid);
    if (!isAdmin) return;
    legacyCreatorClubMigrationDone = true;

    await ensureOfficialCreatorCommunityDoc();
    const canonicalRef = doc(db, 'conversations', OFFICIAL_CREATOR_COMMUNITY_ID);
    const existingMsgs = await getDocs(
      query(collection(db, 'conversations', OFFICIAL_CREATOR_COMMUNITY_ID, 'messages'), limit(1))
    );
    if (!existingMsgs.empty) return;

    const legacy = legacyIdHint
      ? { id: legacyIdHint, data: (await getDoc(doc(db, 'conversations', legacyIdHint))).data() || {} }
      : await findLegacyCreatorClubDoc();
    if (!legacy || legacy.id === OFFICIAL_CREATOR_COMMUNITY_ID) return;

    const legacyMsgsSnap = await getDocs(
      query(
        collection(db, 'conversations', legacy.id, 'messages'),
        orderBy('createdAt', 'asc'),
        limit(150)
      )
    );
    if (legacyMsgsSnap.empty) return;

    for (const msgDoc of legacyMsgsSnap.docs) {
      const msgData = msgDoc.data();
      await setDoc(
        doc(db, 'conversations', OFFICIAL_CREATOR_COMMUNITY_ID, 'messages', msgDoc.id),
        msgData
      );
    }

    const patch: Record<string, unknown> = { updatedAt: Timestamp.now() };
    if (typeof legacy.data?.photoURL === 'string' && legacy.data.photoURL.trim()) {
      patch.photoURL = legacy.data.photoURL.trim();
    }
    if (typeof legacy.data?.lastMessage === 'string' && legacy.data.lastMessage.trim()) {
      patch.lastMessage = legacy.data.lastMessage.trim();
    }
    if (legacy.data?.lastMessageAt) {
      patch.lastMessageAt = legacy.data.lastMessageAt;
    }
    await updateDoc(canonicalRef, patch).catch(() => {});
  } catch (err) {
    legacyCreatorClubMigrationDone = false;
    console.warn('Legacy creator club migration notice:', err);
  }
}

export const chatService = {
  // In-memory + sealed localStorage cache helpers for instant zero-latency WhatsApp-style loading
  getCachedSessions(currentUserId: string): ChatSession[] {
    if (!currentUserId) return [];
    const mem = memorySessionsCache.get(currentUserId);
    if (mem) return mem;
    try {
      const saved = localStorage.getItem(`socialindia_chat_sessions_${currentUserId}`);
      const parsed = unsealLocalJson<ChatSession[]>(`sessions:${currentUserId}`, saved) || [];
      memorySessionsCache.set(currentUserId, parsed);
      return parsed;
    } catch {
      return [];
    }
  },

  setCachedSessions(currentUserId: string, sessions: ChatSession[]): void {
    if (!currentUserId) return;
    memorySessionsCache.set(currentUserId, sessions);
    const compactForStorage = sessions.map((s) =>
      s.photoURL && s.photoURL.startsWith('data:') && s.photoURL.length > 2048
        ? { ...s, photoURL: undefined }
        : s
    );
    const storageKey = `socialindia_chat_sessions_${currentUserId}`;
    const sealed = sealLocalJson(`sessions:${currentUserId}`, compactForStorage);
    try {
      localStorage.setItem(storageKey, sealed);
    } catch {
      try {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const k = localStorage.key(i);
          if (k && k.startsWith('socialindia_chat_msgs_')) {
            localStorage.removeItem(k);
          }
        }
        localStorage.setItem(storageKey, sealed);
      } catch {
        // Ignore storage quota limits
      }
    }
  },

  getCachedMessages(userA: string, userB: string): ChatMessage[] {
    if (!userA || !userB) return [];
    const key = getChatCacheKey(userA, userB);
    const mem = memoryMessagesCache.get(key);
    if (mem) return mem;
    try {
      const saved = localStorage.getItem(key);
      const parsed = unsealLocalJson<ChatMessage[]>(key, saved) || [];
      memoryMessagesCache.set(key, parsed);
      return parsed;
    } catch {
      return [];
    }
  },

  setCachedMessages(userA: string, userB: string, messages: ChatMessage[]): void {
    if (!userA || !userB) return;
    const key = getChatCacheKey(userA, userB);
    // Keep up to 200 most recent messages in fast RAM cache and up to 80 in sealed localStorage
    const trimmedMemory = messages.slice(-200);
    memoryMessagesCache.set(key, trimmedMemory);
    const trimmedStorage = trimmedMemory.slice(-80);
    try {
      localStorage.setItem(key, sealLocalJson(key, trimmedStorage));
    } catch {
      try {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const k = localStorage.key(i);
          if (k && k !== key && k.startsWith('socialindia_chat_msgs_')) {
            localStorage.removeItem(k);
          }
        }
        localStorage.setItem(key, sealLocalJson(key, trimmedStorage.slice(-30)));
      } catch {
        // Ignore storage quota limits; memory cache still serves instant navigation
      }
    }
  },

  isNetworkOrOfflineError(err: unknown): boolean {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
    const code = String((err as any)?.code || '').toLowerCase();
    const msg = String((err as any)?.message || '').toLowerCase();
    return (
      code === 'unavailable' ||
      code === 'deadline-exceeded' ||
      code === 'network-request-failed' ||
      code === 'aborted' ||
      msg.includes('offline') ||
      msg.includes('network') ||
      msg.includes('failed to fetch') ||
      msg.includes('client is offline') ||
      msg.includes('unavailable')
    );
  },

  getOutboxMessages(userId: string, targetId?: string): OfflineQueuedMessage[] {
    if (!userId) return [];
    let list = outboxMemoryCache.get(userId);
    if (!list) {
      try {
        const raw = localStorage.getItem(getOutboxStorageKey(userId));
        list = unsealLocalJson<OfflineQueuedMessage[]>(`outbox:${userId}`, raw) || [];
      } catch {
        list = [];
      }
      outboxMemoryCache.set(userId, list);
    }
    return targetId ? list.filter(item => item.targetId === targetId) : list;
  },

  saveOutboxMessages(userId: string, items: OfflineQueuedMessage[]): void {
    if (!userId) return;
    outboxMemoryCache.set(userId, items);
    try {
      localStorage.setItem(
        getOutboxStorageKey(userId),
        sealLocalJson(`outbox:${userId}`, items)
      );
    } catch {
      // Ignore storage quota errors; memory cache retains queued items for current session
    }
  },

  mergeMessagesWithOutbox(userId: string, targetId: string, messages: ChatMessage[]): ChatMessage[] {
    const outbox = this.getOutboxMessages(userId, targetId);
    if (outbox.length === 0) return messages;

    const confirmedTempIds = new Set<string>();
    const confirmedIds = new Set<string>();
    for (const m of messages) {
      if (m.deliveryStatus !== 'pending') {
        if (m.id) confirmedIds.add(m.id);
        if (m.clientTempId) confirmedTempIds.add(m.clientTempId);
      }
    }

    const combined: ChatMessage[] = messages.filter(m => {
      if (m.deliveryStatus !== 'pending') return true;
      return !confirmedIds.has(m.id) && !(m.clientTempId && confirmedTempIds.has(m.clientTempId));
    });

    for (const item of outbox) {
      if (confirmedTempIds.has(item.clientTempId) || confirmedIds.has(item.clientTempId)) continue;
      if (!combined.some(m => m.id === item.clientTempId || m.clientTempId === item.clientTempId)) {
        combined.push(toPendingChatMessage(item));
      }
    }

    return combined.sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
  },

  applyOutboxToSessions(userId: string, sessions: ChatSession[]): ChatSession[] {
    const outbox = this.getOutboxMessages(userId);
    if (outbox.length === 0) {
      return sessions.map(s => (s.lastMessagePending ? { ...s, lastMessagePending: false } : s));
    }

    const latestByTarget = new Map<string, OfflineQueuedMessage>();
    for (const item of outbox) {
      const prev = latestByTarget.get(item.targetId);
      if (!prev || new Date(item.createdAt).getTime() >= new Date(prev.createdAt).getTime()) {
        latestByTarget.set(item.targetId, item);
      }
    }

    const updated = sessions.map(s => {
      const pendingItem = latestByTarget.get(s.userId);
      if (!pendingItem) {
        return s.lastMessagePending ? { ...s, lastMessagePending: false } : s;
      }
      const pendingTime = new Date(pendingItem.createdAt).getTime();
      const existingTime = s.lastMessageTime ? new Date(s.lastMessageTime).getTime() : 0;
      if (pendingTime >= existingTime) {
        return {
          ...s,
          lastMessage: pendingItem.text || getOfflineMediaPreviewLabel(pendingItem.mediaType),
          lastMessageTime: pendingItem.createdAt,
          lastMessagePending: true,
        };
      }
      return { ...s, lastMessagePending: true };
    });

    return updated.sort((a, b) => {
      if (a.lastMessageTime && b.lastMessageTime) {
        return new Date(b.lastMessageTime).getTime() - new Date(a.lastMessageTime).getTime();
      }
      if (a.lastMessageTime) return -1;
      if (b.lastMessageTime) return 1;
      return a.displayName.localeCompare(b.displayName);
    });
  },

  enqueueOfflineMessage(userId: string, item: OfflineQueuedMessage): ChatMessage {
    const existingOutbox = this.getOutboxMessages(userId);
    const nextOutbox = existingOutbox.some(q => q.clientTempId === item.clientTempId)
      ? existingOutbox
      : [...existingOutbox, item];
    this.saveOutboxMessages(userId, nextOutbox);

    const pendingMsg = toPendingChatMessage(item);
    const cachedMsgs = this.getCachedMessages(userId, item.targetId);
    const nextMsgs = this.mergeMessagesWithOutbox(userId, item.targetId, [
      ...cachedMsgs.filter(m => m.id !== item.clientTempId && m.clientTempId !== item.clientTempId),
      pendingMsg,
    ]);
    this.setCachedMessages(userId, item.targetId, nextMsgs);

    const cachedSessions = this.getCachedSessions(userId);
    if (cachedSessions.length > 0) {
      const nextSessions = this.applyOutboxToSessions(userId, cachedSessions);
      this.setCachedSessions(userId, nextSessions);
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('socialindia:chat-outbox-updated', {
          detail: { userId, targetId: item.targetId, clientTempId: item.clientTempId },
        })
      );
    }

    return pendingMsg;
  },

  removeOutboxMessage(userId: string, clientTempId: string): void {
    if (!userId || !clientTempId) return;
    const existingOutbox = this.getOutboxMessages(userId);
    const removedItem = existingOutbox.find(q => q.clientTempId === clientTempId);
    const nextOutbox = existingOutbox.filter(q => q.clientTempId !== clientTempId);
    this.saveOutboxMessages(userId, nextOutbox);

    if (removedItem) {
      const cachedMsgs = this.getCachedMessages(userId, removedItem.targetId).filter(
        m => m.id !== clientTempId && m.clientTempId !== clientTempId
      );
      this.setCachedMessages(userId, removedItem.targetId, cachedMsgs);
      const cachedSessions = this.getCachedSessions(userId);
      if (cachedSessions.length > 0) {
        this.setCachedSessions(userId, this.applyOutboxToSessions(userId, cachedSessions));
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('socialindia:chat-outbox-updated', {
            detail: { userId, targetId: removedItem.targetId, clientTempId },
          })
        );
      }
    }
  },

  async flushOutbox(userId: string): Promise<void> {
    if (!userId) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const inflight = flushingOutboxPromises.get(userId);
    if (inflight) return inflight;

    const runner = (async () => {
      while (true) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) break;
        const queue = this.getOutboxMessages(userId);
        if (queue.length === 0) break;

        const item = queue[0];
        try {
          let outboundMediaUrl = item.mediaUrl;
          if (outboundMediaUrl && outboundMediaUrl.startsWith('data:')) {
            if (item.mediaType === 'audio') {
              const blob = await fetch(outboundMediaUrl).then(r => r.blob());
              outboundMediaUrl = await this.uploadChatAudio(blob);
            } else if (
              item.mediaType === 'image' ||
              item.mediaType === 'video' ||
              (outboundMediaUrl.length > 650_000 && (item.mediaType === 'gif' || item.mediaType === 'sticker'))
            ) {
              const blob = await fetch(outboundMediaUrl).then(r => r.blob());
              const ext =
                blob.type === 'image/gif' ? 'gif'
                : blob.type === 'image/webp' ? 'webp'
                : blob.type.startsWith('video/') ? 'mp4'
                : 'jpg';
              const uploadFile = new File([blob], `offline_${item.mediaType || 'media'}_${Date.now()}.${ext}`, {
                type: blob.type || (item.mediaType === 'video' ? 'video/mp4' : 'image/jpeg'),
              });
              const uploaded = await this.uploadChatMedia(uploadFile);
              outboundMediaUrl = uploaded.url;
            }
          }

          const audioMeta =
            item.mediaType === 'audio' && typeof item.mediaDuration === 'number'
              ? { duration: item.mediaDuration, waveform: item.waveform || [] }
              : undefined;

          const sentId =
            item.chatKind === 'pocket'
              ? await this.sendPocketMessage(
                  item.userId,
                  item.text,
                  outboundMediaUrl,
                  item.mediaType,
                  item.replyTo,
                  item.clientTempId,
                  audioMeta
                )
              : item.chatKind === 'group'
                ? await this.sendGroupMessage(
                    item.targetId,
                    item.userId,
                    item.senderDisplayName,
                    item.text,
                    outboundMediaUrl,
                    item.mediaType,
                    item.replyTo,
                    item.clientTempId,
                    audioMeta
                  )
                : await this.sendMessage(
                    item.userId,
                    item.targetId,
                    item.text,
                    outboundMediaUrl,
                    item.mediaType,
                    item.replyTo,
                    item.clientTempId,
                    audioMeta
                  );

          const remaining = this.getOutboxMessages(userId).filter(
            q => q.clientTempId !== item.clientTempId
          );
          this.saveOutboxMessages(userId, remaining);

          const cachedMsgs = this.getCachedMessages(userId, item.targetId);
          const alreadyHasReal = Boolean(
            sentId &&
            cachedMsgs.some(
              m => m.id === sentId || (m.id !== item.clientTempId && m.clientTempId === item.clientTempId && m.deliveryStatus !== 'pending')
            )
          );
          const nextMsgs = alreadyHasReal
            ? cachedMsgs.filter(m => m.id !== item.clientTempId)
            : cachedMsgs.map(m =>
                m.id === item.clientTempId || m.clientTempId === item.clientTempId
                  ? {
                      ...m,
                      id: sentId || m.id,
                      ...(outboundMediaUrl ? { mediaUrl: outboundMediaUrl } : {}),
                      deliveryStatus: undefined,
                      uploadProgress: undefined,
                    }
                  : m
              );
          this.setCachedMessages(userId, item.targetId, nextMsgs);

          const cachedSessions = this.getCachedSessions(userId);
          if (cachedSessions.length > 0) {
            this.setCachedSessions(userId, this.applyOutboxToSessions(userId, cachedSessions));
          }

          if (typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent('socialindia:chat-outbox-synced', {
                detail: {
                  userId,
                  targetId: item.targetId,
                  clientTempId: item.clientTempId,
                  sentId: sentId || item.clientTempId,
                  mediaUrl: outboundMediaUrl,
                },
              })
            );
          }
        } catch (err) {
          if (this.isNetworkOrOfflineError(err) || (typeof navigator !== 'undefined' && !navigator.onLine)) {
            break;
          }
          // Permanent failure (e.g. restricted permissions): drop from queue so other messages can send
          this.removeOutboxMessage(userId, item.clientTempId);
        }
      }
    })().finally(() => {
      flushingOutboxPromises.delete(userId);
    });

    flushingOutboxPromises.set(userId, runner);
    return runner;
  },

  getCachedUnreadBySender(currentUserId: string): { bySender: Record<string, number>; total: number } {
    if (!currentUserId) return { bySender: {}, total: 0 };
    const mem = unreadCacheByUser.get(currentUserId);
    if (mem) return mem;
    try {
      const raw = localStorage.getItem(`socialindia_unread_map_${currentUserId}`);
      if (raw) {
        const parsed = unsealLocalJson<{ bySender?: Record<string, number>; total?: number }>(
          `unread:${currentUserId}`,
          raw
        );
        if (parsed) {
          const value = {
            bySender: parsed?.bySender || {},
            total: Number(parsed?.total || 0),
          };
          unreadCacheByUser.set(currentUserId, value);
          return value;
        }
      }
    } catch {}
    return { bySender: {}, total: 0 };
  },

  async warmUserChats(currentUserId: string): Promise<void> {
    if (!currentUserId) return;
    const inflight = warmedChatPromises.get(currentUserId);
    if (inflight) return inflight;
    if (warmedChatUids.has(currentUserId)) return;
    warmedChatUids.add(currentUserId);

    // Pre-hydrate localStorage caches into memory immediately
    const cachedSessions = this.getCachedSessions(currentUserId);
    for (const s of cachedSessions.slice(0, 6)) {
      this.getCachedMessages(currentUserId, s.userId);
    }

    const sessionSyncKey = `si_legacy_chat_sync_${currentUserId}`;
    const needLegacyWarm = !legacyDiscoveryCompletedUids.has(currentUserId) && (() => {
      try {
        return sessionStorage.getItem(sessionSyncKey) !== '1';
      } catch {
        return true;
      }
    })();

    const runWarm = async () => {
      try {
        const [convSnap, groupSnap, officialMeta, legacySessions] = await Promise.all([
          getDocs(
            query(
              collection(db, 'conversations'),
              where('participants', 'array-contains', currentUserId)
            )
          ),
          getDocs(
            query(
              collection(db, 'groupChats'),
              where('participants', 'array-contains', currentUserId)
            )
          ).catch(() => null),
          resolveOfficialSocialIndiaMeta(),
          needLegacyWarm
            ? this.getChatSessions(currentUserId, false)
                .then((res) => {
                  legacyDiscoveryCompletedUids.add(currentUserId);
                  try {
                    sessionStorage.setItem(sessionSyncKey, '1');
                  } catch {}
                  return res;
                })
                .catch(() => [] as ChatSession[])
            : Promise.resolve([] as ChatSession[]),
        ]);

        const directSessions: ChatSession[] = [];
        const groupSessions: ChatSession[] = [];
        const missingPartnerItems: Array<{
          partnerId: string;
          lastMessage?: string;
          lastMessageTime?: string;
        }> = [];

        for (const docSnap of convSnap.docs) {
          const data = docSnap.data();
          const lastMessageTime = data.lastMessageAt?.toDate
            ? data.lastMessageAt.toDate().toISOString()
            : undefined;

          if (data.isGroup === true || docSnap.id.startsWith('grp_')) {
            if (isOfficialCreatorCommunity(docSnap.id) || isLegacyCreatorClubTitle(data.name)) {
              continue;
            }
            const participants = Array.isArray(data.participants) ? data.participants : [];
            const createdBy = typeof data.createdBy === 'string' ? data.createdBy : '';
            const adminIds = Array.isArray(data.adminIds) && data.adminIds.length > 0
              ? data.adminIds
              : (createdBy ? [createdBy] : (participants[0] ? [participants[0]] : []));
            groupSessions.push({
              userId: docSnap.id,
              displayName: data.name || 'Group',
              username: 'group',
              photoURL: data.photoURL || undefined,
              description: data.description || '',
              createdBy,
              adminIds,
              isGroup: true,
              participantIds: participants,
              lastMessage: data.lastMessage || undefined,
              lastMessageTime,
              unreadCount: 0,
            });
            continue;
          }

          const partnerId = (data.participants || []).find((uid: string) => uid !== currentUserId);
          if (!partnerId) continue;

          const cachedProfile = getCachedChatPartnerProfile(partnerId);
          if (cachedProfile) {
            directSessions.push({
              userId: partnerId,
              displayName: cachedProfile.displayName || cachedProfile.username || 'User',
              username: cachedProfile.username || 'user',
              photoURL: cachedProfile.photoURL,
              isVerified: isUserVerified(cachedProfile),
              isOnline: cachedProfile.isOnline,
              lastSeen: cachedProfile.lastSeen,
              lastMessage: data.lastMessage || undefined,
              lastMessageTime,
              unreadCount: 0,
            });
          } else {
            missingPartnerItems.push({
              partnerId,
              lastMessage: data.lastMessage || undefined,
              lastMessageTime,
            });
          }
        }

        if (groupSnap) {
          for (const groupDoc of groupSnap.docs) {
            const data = groupDoc.data();
            const lastMessageTime = data.lastMessageAt?.toDate
              ? data.lastMessageAt.toDate().toISOString()
              : undefined;
            const participants = Array.isArray(data.participants) ? data.participants : [];
            const createdBy = typeof data.createdBy === 'string' ? data.createdBy : '';
            const adminIds = Array.isArray(data.adminIds) && data.adminIds.length > 0
              ? data.adminIds
              : (createdBy ? [createdBy] : (participants[0] ? [participants[0]] : []));
            groupSessions.push({
              userId: groupDoc.id,
              displayName: data.name || 'Group',
              username: 'group',
              photoURL: data.photoURL || undefined,
              description: data.description || '',
              createdBy,
              adminIds,
              isGroup: true,
              participantIds: participants,
              lastMessage: data.lastMessage || undefined,
              lastMessageTime,
              unreadCount: 0,
            });
          }
        }

        if (missingPartnerItems.length > 0) {
          const fetchedMap = await batchFetchChatPartnerProfiles(
            missingPartnerItems.map(item => item.partnerId)
          );
          missingPartnerItems.forEach((item) => {
            const profile = fetchedMap.get(item.partnerId);
            if (!profile) return;
            directSessions.push({
              userId: item.partnerId,
              displayName: profile.displayName || profile.username || 'User',
              username: profile.username || 'user',
              photoURL: profile.photoURL,
              isVerified: isUserVerified(profile),
              isOnline: profile.isOnline,
              lastSeen: profile.lastSeen,
              lastMessage: item.lastMessage,
              lastMessageTime: item.lastMessageTime,
              unreadCount: 0,
            });
          });
        }

        if (directSessions.length > 0 || legacySessions.length > 0 || groupSessions.length > 0) {
          const existingCached = this.getCachedSessions(currentUserId) as ChatSession[];
          const prevMap = new Map<string, ChatSession>(
            existingCached.map((s): [string, ChatSession] => [s.userId, s])
          );
          legacySessions.forEach((s) => prevMap.set(s.userId, s));
          await Promise.all(
            directSessions.map(async (s) => {
              const prev = prevMap.get(s.userId);
              const rawPreview = s.lastMessage || '';
              const decryptedPreview = rawPreview && isEncryptedCiphertext(rawPreview)
                ? await cachedDecryptDirect(currentUserId, s.userId, rawPreview)
                : rawPreview;
              prevMap.set(s.userId, {
                ...prev,
                ...s,
                lastMessage: decryptedPreview || prev?.lastMessage,
                lastMessageTime: s.lastMessageTime || prev?.lastMessageTime,
              });
            })
          );
          await Promise.all(
            groupSessions.map(async (s) => {
              const rawPreview = s.lastMessage || '';
              const decryptedPreview = rawPreview && isEncryptedCiphertext(rawPreview) && !isOfficialCreatorCommunity(s.userId)
                ? await cachedDecryptGroup(s.userId, rawPreview)
                : rawPreview;
              prevMap.set(s.userId, {
                ...s,
                lastMessage: decryptedPreview || undefined,
              });
            })
          );
          if (!prevMap.has(OFFICIAL_CREATOR_COMMUNITY_ID)) {
            prevMap.set(OFFICIAL_CREATOR_COMMUNITY_ID, buildOfficialCommunitySession(officialMeta));
          }
          const merged = [...prevMap.values()].sort((a, b) => {
            if (a.lastMessageTime && b.lastMessageTime) {
              return new Date(b.lastMessageTime).getTime() - new Date(a.lastMessageTime).getTime();
            }
            if (a.lastMessageTime) return -1;
            if (b.lastMessageTime) return 1;
            return a.displayName.localeCompare(b.displayName);
          });
          this.setCachedSessions(currentUserId, merged);
        }
      } catch {
        // Background warm-up never surfaces errors
      } finally {
        warmedChatPromises.delete(currentUserId);
      }
    };

    const promise = runWarm();
    warmedChatPromises.set(currentUserId, promise);
    return promise;
  },

  // Upload chat media (image or video) with Cloudinary and resilient client-side fallback
  async uploadChatMedia(
    file: File, 
    onProgress?: (percent: number) => void
  ): Promise<{ url: string; type: 'image' | 'video' }> {
    const isVideo = file.type.startsWith('video/');
    const type: 'image' | 'video' = isVideo ? 'video' : 'image';

    if (isVideo) {
      const res = await videoService.uploadVideo(
        file,
        (pct) => onProgress?.(pct),
        { folder: 'socialindia_chats', firebasePath: 'videos', allowMultiPart: false }
      );
      return { url: res.videoUrl, type: 'video' };
    }

    // 1. Try primary media CDN if configured
    try {
      const { cloudName, preset } = await getCloudinaryConfigAsync();
      if (cloudName && preset) {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('upload_preset', preset);
        formData.append('folder', 'socialindia_chats');

        const uploadUrl = `https://api.cloudinary.com/v1_1/${cloudName}/${isVideo ? 'video' : 'image'}/upload`;

        const res = await new Promise<{ secure_url: string }>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.upload.addEventListener('progress', (e) => {
            if (e.lengthComputable && onProgress) {
              onProgress(Math.round((e.loaded / e.total) * 100));
            }
          });
          xhr.addEventListener('load', () => {
            if (xhr.status >= 200 && xhr.status < 300) {
              try {
                resolve(JSON.parse(xhr.responseText));
              } catch (e) {
                reject(e);
              }
            } else {
              reject(new Error(`Upload failed with status ${xhr.status}`));
            }
          });
          xhr.addEventListener('error', () => reject(new Error('Network error during media upload')));
          xhr.open('POST', uploadUrl);
          xhr.send(formData);
        });

        if (res.secure_url) {
          return { url: res.secure_url, type };
        }
      }
    } catch {
      // Primary media upload failed
    }

    throw new Error(
      'Media upload failed. Please try again.'
    );
  },

  async uploadChatAudio(blob: Blob): Promise<string> {
    const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm';
    const file = new File([blob], `voice_${Date.now()}.${ext}`, {
      type: blob.type || 'audio/webm',
    });

    try {
      const { cloudName, preset } = await getCloudinaryConfigAsync();
      if (cloudName && preset) {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('upload_preset', preset);
        formData.append('folder', 'socialindia_chats');

        const uploadUrl = `https://api.cloudinary.com/v1_1/${cloudName}/video/upload`;
        const res = await fetch(uploadUrl, { method: 'POST', body: formData });
        if (res.ok) {
          const json = await res.json();
          if (json?.secure_url) return json.secure_url as string;
        }
      }
    } catch {
      // Fall back to compact Base64 Data URI
    }

    if (blob.size <= 750 * 1024) {
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') resolve(reader.result);
          else reject(new Error('Could not encode audio'));
        };
        reader.onerror = () => reject(new Error('Could not read audio blob'));
        reader.readAsDataURL(blob);
      });
    }

    throw new Error('Voice note too long without media CDN.');
  },

  // Create an empty conversation when a user opens a chat.
  async ensureConversation(userA: string, userB: string): Promise<void> {
    if (!userA || !userB || userA === userB) return;

    const participants = [userA, userB].sort();
    const conversationRef = doc(
      db,
      'conversations',
      getConversationId(userA, userB)
    );

    const existing = await getDoc(conversationRef);

    if (!existing.exists()) {
      await setDoc(conversationRef, {
        participants,
        lastMessage: '',
        lastMessageAt: null,
        updatedAt: Timestamp.now()
      });
    }
  },

  // Listen to conversations involving the signed-in user.
  listenToConversations(
    currentUserId: string,
    callback: (sessions: ChatSession[]) => void
  ) {
    let unsubscribed = false;
    const cachedDirect = this.getCachedSessions(currentUserId).filter(s => !s.isGroup && !s.isPocket);
    const cachedByUid = new Map<string, ChatSession>(cachedDirect.map(s => [s.userId, s]));
    let directSessions: ChatSession[] = cachedDirect;
    // Seed legacyDirectSessions from cachedDirect so cached/legacy chats never vanish
    // while conversations snapshot, batched partner fetches, or legacy discovery resolve.
    let legacyDirectSessions: ChatSession[] = cachedDirect;
    const seenConvPartnerIds = new Set<string>();
    const defaultMeta: OfficialCommunityMeta = cachedOfficialCommunityMeta?.value || {
      uid: OFFICIAL_SOCIALINDIA_UID,
      photoURL: '',
      displayName: 'SocialIndia',
      account: null,
    };
    let officialMeta: OfficialCommunityMeta = defaultMeta;
    let officialCommunitySession: ChatSession = buildOfficialCommunitySession(defaultMeta);
    let convGroupSessions: ChatSession[] = this.getCachedSessions(currentUserId).filter(
      s => s.isGroup && !isOfficialCreatorCommunity(s)
    );
    let dedicatedGroupSessions: ChatSession[] = [];
    let legacyDiscoveryStarted = false;

    const toChatSessionFromProfile = (
      partnerId: string,
      profile: User | ChatSession,
      lastMessage?: string,
      lastMessageTime?: string
    ): ChatSession => ({
      userId: partnerId,
      displayName: profile.displayName || profile.username || 'User',
      username: profile.username || 'user',
      photoURL: profile.photoURL,
      isVerified: isUserVerified(profile),
      isOnline: profile.isOnline,
      lastSeen: profile.lastSeen,
      lastMessage: lastMessage || undefined,
      lastMessageTime,
      unreadCount: 0
    });

    const publishSessions = () => {
      if (unsubscribed) return;
      const directMap = new Map<string, ChatSession>();
      legacyDirectSessions.forEach(s => {
        if (s?.userId) directMap.set(s.userId, s);
      });
      directSessions.forEach(s => {
        if (s?.userId) {
          const prev = directMap.get(s.userId);
          directMap.set(s.userId, {
            ...prev,
            ...s,
            lastMessage: s.lastMessage || prev?.lastMessage,
            lastMessageTime: s.lastMessageTime || prev?.lastMessageTime,
            unreadCount: prev?.unreadCount || 0
          });
        }
      });

      const groupMap = new Map<string, ChatSession>();
      let legacyCreatorClubMatch: ChatSession | null = null;
      [...dedicatedGroupSessions, ...convGroupSessions].forEach(g => {
        if (!g?.userId || isOfficialCreatorCommunity(g)) return;
        if (isLegacyCreatorClubTitle(g.displayName)) {
          if (!legacyCreatorClubMatch) legacyCreatorClubMatch = g;
          return;
        }
        groupMap.set(g.userId, g);
      });
      // Always include the Official Creator Community for every existing & new user on the platform
      const mergedOfficialCommunity: ChatSession = legacyCreatorClubMatch
        ? {
            ...officialCommunitySession,
            photoURL: officialCommunitySession.photoURL || legacyCreatorClubMatch.photoURL,
            lastMessage: officialCommunitySession.lastMessage || legacyCreatorClubMatch.lastMessage,
            lastMessageTime: officialCommunitySession.lastMessageTime || legacyCreatorClubMatch.lastMessageTime,
          }
        : officialCommunitySession;
      groupMap.set(OFFICIAL_CREATOR_COMMUNITY_ID, mergedOfficialCommunity);

      if (legacyCreatorClubMatch) {
        void migrateLegacyCreatorClubMessagesIfAdmin(currentUserId, legacyCreatorClubMatch.userId);
      }

      const sortedBase = [...directMap.values(), ...groupMap.values()].sort((a, b) => {
        if (a.lastMessageTime && b.lastMessageTime) {
          return new Date(b.lastMessageTime).getTime() -
            new Date(a.lastMessageTime).getTime();
        }
        if (a.lastMessageTime) return -1;
        if (b.lastMessageTime) return 1;
        return a.displayName.localeCompare(b.displayName);
      });
      const merged = this.applyOutboxToSessions(currentUserId, sortedBase);
      this.setCachedSessions(currentUserId, merged);
      callback(merged);
    };

    // Publish immediately so every existing & new user sees cached chats + Official Creator Community without delay
    Promise.resolve().then(() => {
      publishSessions();
    });

    const runLegacyDiscoveryOnce = () => {
      if (legacyDiscoveryStarted || unsubscribed) return;
      legacyDiscoveryStarted = true;

      const inflightWarm = warmedChatPromises.get(currentUserId);
      if (inflightWarm) {
        inflightWarm.then(() => {
          if (unsubscribed) return;
          const warmedDirect = this.getCachedSessions(currentUserId).filter(s => !s.isGroup && !s.isPocket);
          if (warmedDirect.length > 0) {
            legacyDirectSessions = warmedDirect;
            publishSessions();
          }
        }).catch(() => {});
        return;
      }

      const sessionSyncKey = `si_legacy_chat_sync_${currentUserId}`;
      const alreadySyncedSession =
        legacyDiscoveryCompletedUids.has(currentUserId) ||
        (() => {
          try {
            return sessionStorage.getItem(sessionSyncKey) === '1';
          } catch {
            return false;
          }
        })();
      if (alreadySyncedSession && directSessions.length > 0) return;

      // Run legacy discovery in background without blocking or wiping cached chats
      window.setTimeout(() => {
        if (unsubscribed) return;
        this.getChatSessions(currentUserId, false)
          .then(legacy => {
            legacyDiscoveryCompletedUids.add(currentUserId);
            try {
              sessionStorage.setItem(sessionSyncKey, '1');
            } catch {}
            if (unsubscribed) return;
            legacyDirectSessions = legacy;
            publishSessions();

            // Quietly backfill missing conversations summary docs so future opens are 100% instant
            const missingConvs = legacy
              .filter(item => item.userId && !seenConvPartnerIds.has(item.userId))
              .slice(0, 15);
            missingConvs.forEach(item => {
              seenConvPartnerIds.add(item.userId);
              const participants = [currentUserId, item.userId].sort();
              const convRef = doc(db, 'conversations', getConversationId(currentUserId, item.userId));
              void setDoc(
                convRef,
                {
                  participants,
                  lastMessage: item.lastMessage || '',
                  lastMessageAt: item.lastMessageTime
                    ? Timestamp.fromDate(new Date(item.lastMessageTime))
                    : Timestamp.now(),
                  updatedAt: Timestamp.now(),
                },
                { merge: true }
              ).catch(() => {});
            });
          })
          .catch(() => {});
      }, 20);
    };

    const conversationsQuery = query(
      collection(db, 'conversations'),
      where('participants', 'array-contains', currentUserId)
    );

    void ensureUserE2EEIdentity(currentUserId);

    const unsubscribeConversations = onSnapshot(
      conversationsQuery,
      snapshot => {
        void (async () => {
          try {
            const nextConvGroups: ChatSession[] = [];
            const nextDirectSessions: ChatSession[] = [];
            const missingPartners: Array<{
              partnerId: string;
              lastMessage?: string;
              lastMessageTime?: string;
            }> = [];
            const refreshPartners: Array<{
              partnerId: string;
              lastMessage?: string;
              lastMessageTime?: string;
            }> = [];

            for (const conversationDoc of snapshot.docs) {
              const data = conversationDoc.data();
              const lastMessageTime = data.lastMessageAt?.toDate
                ? data.lastMessageAt.toDate().toISOString()
                : undefined;

              if (data.isGroup === true || conversationDoc.id.startsWith('grp_')) {
                const participants = Array.isArray(data.participants) ? data.participants : [];
                const createdBy = typeof data.createdBy === 'string' ? data.createdBy : '';
                const adminIds = Array.isArray(data.adminIds) && data.adminIds.length > 0
                  ? data.adminIds
                  : (createdBy ? [createdBy] : (participants[0] ? [participants[0]] : []));
                const rawPreview = data.lastMessage || '';
                const grpSecret = !isOfficialCreatorCommunity(conversationDoc.id) && data.e2eeGroupKeys
                  ? await unwrapGroupKeyForMember(conversationDoc.id, currentUserId, data.e2eeGroupKeys as WrappedGroupKeyMap)
                  : null;
                const decryptedPreview = rawPreview && isEncryptedCiphertext(rawPreview) && !isOfficialCreatorCommunity(conversationDoc.id)
                  ? await cachedDecryptGroup(conversationDoc.id, rawPreview, grpSecret)
                  : rawPreview;
                nextConvGroups.push({
                  userId: conversationDoc.id,
                  displayName: data.name || 'Group',
                  username: 'group',
                  photoURL: data.photoURL || undefined,
                  description: data.description || '',
                  createdBy,
                  adminIds,
                  isGroup: true,
                  participantIds: participants,
                  lastMessage: decryptedPreview || undefined,
                  lastMessageTime,
                  unreadCount: 0
                });
                continue;
              }

              const partnerId = (data.participants || []).find(
                (uid: string) => uid !== currentUserId
              );
              if (!partnerId) continue;
              seenConvPartnerIds.add(partnerId);

              const rawPreview = data.lastMessage || '';
              const decryptedPreview = rawPreview && isEncryptedCiphertext(rawPreview)
                ? await cachedDecryptDirect(currentUserId, partnerId, rawPreview)
                : rawPreview;

              const cachedUser = getCachedChatPartnerProfile(partnerId);
              const cachedProfile = cachedUser || cachedByUid.get(partnerId);
              if (cachedProfile) {
                const session = toChatSessionFromProfile(
                  partnerId,
                  cachedProfile,
                  decryptedPreview || undefined,
                  lastMessageTime
                );
                cachedByUid.set(partnerId, session);
                nextDirectSessions.push(session);

                const lastFreshAt = partnerFreshRefreshAt.get(partnerId) || 0;
                const isStale = Date.now() - lastFreshAt > PARTNER_CACHE_TTL_MS;
                if (isStale && (!cachedUser || !session.isVerified)) {
                  partnerFreshRefreshAt.set(partnerId, Date.now());
                  refreshPartners.push({
                    partnerId,
                    lastMessage: decryptedPreview || undefined,
                    lastMessageTime
                  });
                }
              } else {
                missingPartners.push({
                  partnerId,
                  lastMessage: decryptedPreview || undefined,
                  lastMessageTime
                });
              }
            }

            if (unsubscribed) return;
            if (
              snapshot.metadata.fromCache &&
              nextDirectSessions.length === 0 &&
              nextConvGroups.length === 0 &&
              (directSessions.length > 0 || convGroupSessions.length > 0 || legacyDirectSessions.length > 0)
            ) {
              publishSessions();
              return;
            }
            convGroupSessions = nextConvGroups;
            directSessions = nextDirectSessions;
            publishSessions();

            if (missingPartners.length > 0) {
              batchFetchChatPartnerProfiles(
                missingPartners.map(item => item.partnerId),
                false
              ).then(fetchedMap => {
                if (unsubscribed) return;
                const resolved: ChatSession[] = [];
                missingPartners.forEach(item => {
                  const profile = fetchedMap.get(item.partnerId);
                  if (!profile) return;
                  const session = toChatSessionFromProfile(
                    item.partnerId,
                    profile,
                    item.lastMessage,
                    item.lastMessageTime
                  );
                  cachedByUid.set(item.partnerId, session);
                  resolved.push(session);
                });
                if (resolved.length > 0) {
                  const map = new Map(directSessions.map(s => [s.userId, s]));
                  resolved.forEach(s => map.set(s.userId, s));
                  directSessions = [...map.values()];
                  publishSessions();
                }
              }).catch(() => {});
            }

            if (refreshPartners.length > 0) {
              batchFetchChatPartnerProfiles(
                refreshPartners.map(item => item.partnerId),
                true
              ).then(fetchedMap => {
                if (unsubscribed) return;
                const resolved: ChatSession[] = [];
                refreshPartners.forEach(item => {
                  const profile = fetchedMap.get(item.partnerId);
                  if (!profile) return;
                  const session = toChatSessionFromProfile(
                    item.partnerId,
                    profile,
                    item.lastMessage,
                    item.lastMessageTime
                  );
                  cachedByUid.set(item.partnerId, session);
                  resolved.push(session);
                });
                if (resolved.length > 0) {
                  const map = new Map(directSessions.map(s => [s.userId, s]));
                  resolved.forEach(s => map.set(s.userId, s));
                  directSessions = [...map.values()];
                  publishSessions();
                }
              }).catch(() => {});
            }

            runLegacyDiscoveryOnce();
          } catch {
            directSessions = this.getCachedSessions(currentUserId).filter(session => !session.isGroup && !session.isPocket);
            publishSessions();
          }
        })();
      },
      () => {
        directSessions = this.getCachedSessions(currentUserId).filter(session => !session.isGroup && !session.isPocket);
        publishSessions();
      }
    );

    const groupsQuery = query(
      collection(db, 'groupChats'),
      where('participants', 'array-contains', currentUserId)
    );
    const unsubscribeGroups = onSnapshot(
      groupsQuery,
      snapshot => {
        void (async () => {
          try {
            const nextGroups = await Promise.all(
              snapshot.docs.map(async groupDoc => {
                const data = groupDoc.data();
                const lastMessageTime = data.lastMessageAt?.toDate
                  ? data.lastMessageAt.toDate().toISOString()
                  : undefined;
                const participants = Array.isArray(data.participants) ? data.participants : [];
                const createdBy = typeof data.createdBy === 'string' ? data.createdBy : '';
                const adminIds = Array.isArray(data.adminIds) && data.adminIds.length > 0
                  ? data.adminIds
                  : (createdBy ? [createdBy] : (participants[0] ? [participants[0]] : []));
                const rawPreview = data.lastMessage || '';
                const grpSecret = data.e2eeGroupKeys
                  ? await unwrapGroupKeyForMember(groupDoc.id, currentUserId, data.e2eeGroupKeys as WrappedGroupKeyMap)
                  : null;
                const decryptedPreview = rawPreview && isEncryptedCiphertext(rawPreview)
                  ? await cachedDecryptGroup(groupDoc.id, rawPreview, grpSecret)
                  : rawPreview;
                return {
                  userId: groupDoc.id,
                  displayName: data.name || 'Group',
                  username: 'group',
                  photoURL: data.photoURL || undefined,
                  description: data.description || '',
                  createdBy,
                  adminIds,
                  isGroup: true,
                  participantIds: participants,
                  lastMessage: decryptedPreview || undefined,
                  lastMessageTime,
                  unreadCount: 0
                };
              })
            );
            if (unsubscribed) return;
            if (snapshot.metadata.fromCache && nextGroups.length === 0 && dedicatedGroupSessions.length > 0) {
              return;
            }
            dedicatedGroupSessions = nextGroups;
            publishSessions();
          } catch {}
        })();
      },
      () => {
        publishSessions();
      }
    );

    // Resolve SocialIndia main account metadata & subscribe directly to Official Creator Community doc
    void resolveOfficialSocialIndiaMeta().then((meta) => {
      if (unsubscribed) return;
      officialMeta = meta;
      officialCommunitySession = buildOfficialCommunitySession(meta, {
        name: officialCommunitySession.displayName,
        description: officialCommunitySession.description,
        photoURL: officialCommunitySession.photoURL || meta.photoURL,
        lastMessage: officialCommunitySession.lastMessage,
      });
      publishSessions();
    });

    let lastCommunityData: Record<string, any> | undefined;
    const officialCommunityRef = doc(db, 'conversations', OFFICIAL_CREATOR_COMMUNITY_ID);
    const unsubscribeOfficialCommunity = onSnapshot(
      officialCommunityRef,
      snapshot => {
        if (unsubscribed) return;
        if (!snapshot.exists()) {
          void ensureOfficialCreatorCommunityDoc();
          officialCommunitySession = buildOfficialCommunitySession(officialMeta);
          publishSessions();
          return;
        }
        lastCommunityData = snapshot.data() || {};
        officialCommunitySession = buildOfficialCommunitySession(officialMeta, lastCommunityData);
        publishSessions();
      },
      err => {
        console.warn('Official Creator Community listener notice:', err);
        publishSessions();
      }
    );

    return () => {
      unsubscribed = true;
      unsubscribeConversations();
      unsubscribeGroups();
      unsubscribeOfficialCommunity();
    };
  },

  async createGroup(
    currentUserId: string,
    name: string,
    memberIds: string[],
    description: string = '',
    photoURL: string = ''
  ): Promise<ChatSession> {
    const cleanName = name.trim().slice(0, 80);
    const cleanDesc = description.trim().slice(0, 300);
    const cleanPhoto = photoURL.trim();
    const activeUid = auth.currentUser?.uid || currentUserId;
    const validMemberIds = memberIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0);
    const participants = [...new Set([activeUid, ...validMemberIds])];
    if (!activeUid) throw new Error('Please sign in to create a group.');
    if (!cleanName) throw new Error('Group name cannot be empty.');
    if (participants.length < 2) throw new Error('Choose at least one other member.');

    const payload = {
      isGroup: true,
      name: cleanName,
      description: cleanDesc,
      photoURL: cleanPhoto,
      createdBy: activeUid,
      adminIds: [activeUid],
      participants,
      lastMessage: '',
      lastMessageAt: null,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now()
    };

    const groupId = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const groupKeyB64 = generateRandomGroupKeyB64();
    const wrappedKeys = await wrapGroupKeyForMembers(activeUid, groupKeyB64, participants);
    cacheGroupSecretKey(groupId, groupKeyB64);

    await setDoc(doc(db, 'conversations', groupId), {
      ...payload,
      e2eeGroupKeys: wrappedKeys,
    });
    return {
      userId: groupId,
      displayName: cleanName,
      username: 'group',
      photoURL: cleanPhoto || undefined,
      description: cleanDesc,
      createdBy: activeUid,
      adminIds: [activeUid],
      isGroup: true,
      participantIds: participants,
      lastMessageTime: new Date().toISOString(),
      unreadCount: 0
    };
  },

  async ensureGroupSecretKey(groupId: string, actorUid: string): Promise<string | null> {
    if (isOfficialCreatorCommunity(groupId)) return null;
    const cached = getCachedGroupSecretKey(groupId);
    try {
      const { ref, data } = await this.resolveGroupDoc(groupId);
      const existingWrapped = (data.e2eeGroupKeys || {}) as WrappedGroupKeyMap;
      const participants: string[] = Array.isArray(data.participants) ? data.participants : [];

      let secretB64 = cached || await unwrapGroupKeyForMember(groupId, actorUid, existingWrapped);

      if (!secretB64) {
        if (Object.keys(existingWrapped).length > 0) {
          // Group already has a canonical key; another member will wrap it for this user shortly
          return null;
        }
        // Generate a fresh random 256-bit group key when upgrading legacy groups
        secretB64 = generateRandomGroupKeyB64();
      }

      cacheGroupSecretKey(groupId, secretB64);

      const missingMember = participants.some((uid) => uid && !existingWrapped[uid]?.wrappedKey);
      if (missingMember || Object.keys(existingWrapped).length === 0) {
        const updatedWrapped = await wrapGroupKeyForMembers(
          actorUid,
          secretB64,
          participants,
          existingWrapped
        );
        if (Object.keys(updatedWrapped).length > Object.keys(existingWrapped).length) {
          await updateDoc(ref, {
            e2eeGroupKeys: updatedWrapped,
            updatedAt: Timestamp.now()
          }).catch(() => {});
        }
      }

      return secretB64;
    } catch {
      return cached;
    }
  },

  async resolveGroupDoc(groupId: string): Promise<{ colName: 'conversations' | 'groupChats'; ref: any; data: Record<string, any> }> {
    const primaryCol: 'conversations' | 'groupChats' = groupId.startsWith('grp_') ? 'conversations' : 'groupChats';
    const secondaryCol: 'conversations' | 'groupChats' = primaryCol === 'conversations' ? 'groupChats' : 'conversations';

    try {
      const primaryRef = doc(db, primaryCol, groupId);
      const snap = await getDoc(primaryRef);
      if (snap.exists()) {
        return { colName: primaryCol, ref: primaryRef, data: snap.data() || {} };
      }
    } catch (err) {
      if (!isPermissionDeniedError(err)) throw err;
    }

    const fallbackRef = doc(db, secondaryCol, groupId);
    const fallbackSnap = await getDoc(fallbackRef);
    if (fallbackSnap.exists()) {
      return { colName: secondaryCol, ref: fallbackRef, data: fallbackSnap.data() || {} };
    }
    throw new Error('Group not found.');
  },

  async uploadGroupAvatar(file: File): Promise<string> {
    try {
      const result = await this.uploadChatMedia(file);
      if (result?.url) return result.url;
    } catch (err) {
      console.warn('Cloudinary group avatar upload fallback to local compressed image:', err);
    }

    // Compressed square avatar fallback so group avatar works even if Cloudinary is unavailable
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const src = typeof reader.result === 'string' ? reader.result : '';
        if (!src) {
          reject(new Error('Could not read image file.'));
          return;
        }
        const img = new Image();
        img.onload = () => {
          const size = 256;
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(src);
            return;
          }
          const minDim = Math.min(img.width, img.height);
          const sx = (img.width - minDim) / 2;
          const sy = (img.height - minDim) / 2;
          ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
          resolve(canvas.toDataURL('image/jpeg', 0.8));
        };
        img.onerror = () => reject(new Error('Invalid image file.'));
        img.src = src;
      };
      reader.onerror = () => reject(new Error('Could not read image file.'));
      reader.readAsDataURL(file);
    });
  },

  async getGroupDetails(groupId: string, actorUid?: string): Promise<{
    group: ChatSession;
    members: User[];
  }> {
    if (isOfficialCreatorCommunity(groupId)) {
      const meta = await resolveOfficialSocialIndiaMeta();
      await ensureOfficialCreatorCommunityDoc();
      let docData: Record<string, any> = {};
      try {
        const snap = await getDoc(doc(db, 'conversations', OFFICIAL_CREATOR_COMMUNITY_ID));
        if (snap.exists()) docData = snap.data() || {};
      } catch {}

      const viewerUid = actorUid || auth.currentUser?.uid || '';
      const viewerIsAdmin = viewerUid
        ? await isActorOfficialCommunityAdmin(viewerUid, docData)
        : false;

      const memberMap = new Map<string, User>();

      const officialProfile: User = meta.account || {
        uid: meta.uid,
        username: 'socialindia',
        displayName: meta.displayName || 'SocialIndia',
        photoURL: meta.photoURL || '',
        followersCount: 0,
        followingCount: 0,
        videosCount: 0,
        role: 'admin',
        status: 'active',
        createdAt: '',
        updatedAt: '',
      };
      memberMap.set(officialProfile.uid, officialProfile);

      if (viewerIsAdmin) {
        const allUsers = await userService.getAllUsers().catch(() => [] as User[]);
        for (const u of allUsers) {
          if (u?.uid && !memberMap.has(u.uid)) {
            memberMap.set(u.uid, u);
          }
        }

        if (viewerUid && !memberMap.has(viewerUid)) {
          const selfProfile = await getChatPartnerProfile(viewerUid).catch(() => null);
          if (selfProfile) {
            memberMap.set(selfProfile.uid, selfProfile);
          }
        }
      }

      const members = viewerIsAdmin ? [...memberMap.values()] : [];
      const session = buildOfficialCommunitySession(meta, {
        ...docData,
        participants: viewerIsAdmin ? members.map((m) => m.uid) : [officialProfile.uid],
      });

      return {
        group: session,
        members,
      };
    }

    const { data } = await this.resolveGroupDoc(groupId);
    const participantIds: string[] = Array.isArray(data.participants) ? data.participants : [];
    const createdBy = typeof data.createdBy === 'string' ? data.createdBy : '';
    const adminIds: string[] = Array.isArray(data.adminIds) && data.adminIds.length > 0
      ? data.adminIds
      : (createdBy ? [createdBy] : (participantIds[0] ? [participantIds[0]] : []));

    const profiles = await Promise.all(
      participantIds.map(async (uid) => {
        const profile = await getChatPartnerProfile(uid).catch(() => null);
        if (profile) return profile;
        return {
          uid,
          username: 'user',
          displayName: 'Member',
          followersCount: 0,
          followingCount: 0,
          videosCount: 0,
          role: 'user',
          status: 'active',
          createdAt: '',
          updatedAt: ''
        } as User;
      })
    );

    const lastMessageTime = data.lastMessageAt?.toDate
      ? data.lastMessageAt.toDate().toISOString()
      : undefined;

    const decryptedLastMessage = typeof data.lastMessage === 'string' && data.lastMessage
      ? await cachedDecryptGroup(groupId, data.lastMessage)
      : undefined;

    return {
      group: {
        userId: groupId,
        displayName: data.name || 'Group',
        username: 'group',
        photoURL: data.photoURL || undefined,
        description: data.description || '',
        createdBy,
        adminIds,
        isGroup: true,
        participantIds,
        lastMessage: decryptedLastMessage,
        lastMessageTime,
        unreadCount: 0
      },
      members: profiles
    };
  },

  async updateGroupInfo(
    groupId: string,
    actorUid: string,
    updates: { name?: string; description?: string; photoURL?: string }
  ): Promise<Partial<ChatSession>> {
    if (isOfficialCreatorCommunity(groupId)) {
      await ensureOfficialCreatorCommunityDoc();
    }
    const { ref, data } = await this.resolveGroupDoc(groupId);
    const participants: string[] = Array.isArray(data.participants) ? data.participants : [];
    const createdBy = typeof data.createdBy === 'string' ? data.createdBy : '';
    const adminIds: string[] = Array.isArray(data.adminIds) && data.adminIds.length > 0
      ? data.adminIds
      : (createdBy ? [createdBy] : (participants[0] ? [participants[0]] : []));

    if (isOfficialCreatorCommunity(groupId)) {
      const allowed = await isActorOfficialCommunityAdmin(actorUid, data);
      if (!allowed) {
        throw new Error('Only SocialIndia admin can edit this community.');
      }
    } else if (!adminIds.includes(actorUid) && createdBy !== actorUid) {
      throw new Error('Only group admins can edit group details.');
    }

    const patch: Record<string, unknown> = { updatedAt: Timestamp.now() };
    const sessionPatch: Partial<ChatSession> = {};
    if (typeof updates.name === 'string') {
      const cleanName = updates.name.trim().slice(0, 80);
      if (!cleanName) throw new Error('Group name cannot be empty.');
      patch.name = cleanName;
      sessionPatch.displayName = cleanName;
    }
    if (typeof updates.description === 'string') {
      const maxDescLen = isOfficialCreatorCommunity(groupId) ? 600 : 300;
      const cleanDesc = updates.description.trim().slice(0, maxDescLen);
      patch.description = cleanDesc;
      sessionPatch.description = cleanDesc;
    }
    if (typeof updates.photoURL === 'string') {
      const cleanPhoto = updates.photoURL.trim();
      patch.photoURL = cleanPhoto;
      sessionPatch.photoURL = cleanPhoto || undefined;
    }
    if (!Array.isArray(data.adminIds) || data.adminIds.length === 0) {
      patch.adminIds = adminIds;
      sessionPatch.adminIds = adminIds;
    }

    await updateDoc(ref, patch);
    return sessionPatch;
  },

  async addGroupMembers(groupId: string, actorUid: string, newMemberIds: string[]): Promise<string[]> {
    if (isOfficialCreatorCommunity(groupId)) {
      throw new Error('All SocialIndia users are automatically included in this community.');
    }
    const { ref, data } = await this.resolveGroupDoc(groupId);
    const participants: string[] = Array.isArray(data.participants) ? data.participants : [];
    const createdBy = typeof data.createdBy === 'string' ? data.createdBy : '';
    const adminIds: string[] = Array.isArray(data.adminIds) && data.adminIds.length > 0
      ? data.adminIds
      : (createdBy ? [createdBy] : (participants[0] ? [participants[0]] : []));

    if (!adminIds.includes(actorUid) && createdBy !== actorUid) {
      throw new Error('Only group admins can add members.');
    }

    const nextParticipants = [
      ...new Set([
        ...participants,
        ...newMemberIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      ])
    ];

    const existingWrapped = (data.e2eeGroupKeys || {}) as WrappedGroupKeyMap;
    let nextWrapped = existingWrapped;
    try {
      const secretB64 =
        getCachedGroupSecretKey(groupId) ||
        (await unwrapGroupKeyForMember(groupId, actorUid, existingWrapped)) ||
        generateRandomGroupKeyB64();
      cacheGroupSecretKey(groupId, secretB64);
      nextWrapped = await wrapGroupKeyForMembers(actorUid, secretB64, nextParticipants, existingWrapped);
    } catch {
      // Keep existing wrapped keys; will retry lazily on next send
    }

    await updateDoc(ref, {
      participants: nextParticipants,
      e2eeGroupKeys: nextWrapped,
      updatedAt: Timestamp.now()
    });
    return nextParticipants;
  },

  async removeGroupMember(
    groupId: string,
    actorUid: string,
    targetUid: string
  ): Promise<{ participantIds: string[]; adminIds: string[] }> {
    if (isOfficialCreatorCommunity(groupId)) {
      throw new Error('Members cannot be manually removed from the Official Creator Community.');
    }
    const { ref, data } = await this.resolveGroupDoc(groupId);
    const participants: string[] = Array.isArray(data.participants) ? data.participants : [];
    const createdBy = typeof data.createdBy === 'string' ? data.createdBy : '';
    const adminIds: string[] = Array.isArray(data.adminIds) && data.adminIds.length > 0
      ? data.adminIds
      : (createdBy ? [createdBy] : (participants[0] ? [participants[0]] : []));

    if (!adminIds.includes(actorUid) && createdBy !== actorUid) {
      throw new Error('Only group admins can remove members.');
    }

    const nextParticipants = participants.filter(id => id !== targetUid);
    let nextAdmins = adminIds.filter(id => id !== targetUid);
    if (nextAdmins.length === 0 && nextParticipants.length > 0) {
      nextAdmins = [nextParticipants[0]];
    }

    await updateDoc(ref, {
      participants: nextParticipants,
      adminIds: nextAdmins,
      updatedAt: Timestamp.now()
    });
    return { participantIds: nextParticipants, adminIds: nextAdmins };
  },

  async setGroupMemberAdmin(
    groupId: string,
    actorUid: string,
    targetUid: string,
    makeAdmin: boolean
  ): Promise<string[]> {
    if (isOfficialCreatorCommunity(groupId)) {
      throw new Error('Official Creator Community admin is fixed to @socialindia.');
    }
    const { ref, data } = await this.resolveGroupDoc(groupId);
    const participants: string[] = Array.isArray(data.participants) ? data.participants : [];
    const createdBy = typeof data.createdBy === 'string' ? data.createdBy : '';
    const adminIds: string[] = Array.isArray(data.adminIds) && data.adminIds.length > 0
      ? data.adminIds
      : (createdBy ? [createdBy] : (participants[0] ? [participants[0]] : []));

    if (!adminIds.includes(actorUid) && createdBy !== actorUid) {
      throw new Error('Only group admins can change admin roles.');
    }
    if (!participants.includes(targetUid)) {
      throw new Error('User is not a member of this group.');
    }

    let nextAdmins = makeAdmin
      ? [...new Set([...adminIds, targetUid])]
      : adminIds.filter(id => id !== targetUid);

    if (nextAdmins.length === 0) {
      throw new Error('Group must have at least one admin.');
    }

    await updateDoc(ref, {
      adminIds: nextAdmins,
      updatedAt: Timestamp.now()
    });
    return nextAdmins;
  },

  async transferGroupAdmin(
    groupId: string,
    actorUid: string,
    targetUid: string
  ): Promise<string[]> {
    if (isOfficialCreatorCommunity(groupId)) {
      throw new Error('Official Creator Community admin cannot be transferred.');
    }
    const { ref, data } = await this.resolveGroupDoc(groupId);
    const participants: string[] = Array.isArray(data.participants) ? data.participants : [];
    const createdBy = typeof data.createdBy === 'string' ? data.createdBy : '';
    const adminIds: string[] = Array.isArray(data.adminIds) && data.adminIds.length > 0
      ? data.adminIds
      : (createdBy ? [createdBy] : (participants[0] ? [participants[0]] : []));

    if (!adminIds.includes(actorUid) && createdBy !== actorUid) {
      throw new Error('Only group admins can transfer admin rights.');
    }
    if (!participants.includes(targetUid)) {
      throw new Error('Selected user is not a member of this group.');
    }
    if (targetUid === actorUid) {
      return adminIds;
    }

    // Give admin to targetUid and step down actorUid so target becomes admin
    const nextAdmins = [...new Set([...adminIds.filter(id => id !== actorUid), targetUid])];
    await updateDoc(ref, {
      adminIds: nextAdmins,
      updatedAt: Timestamp.now()
    });
    return nextAdmins;
  },

  async leaveGroup(groupId: string, actorUid: string): Promise<void> {
    if (isOfficialCreatorCommunity(groupId)) {
      throw new Error('Official Creator Community includes all platform users.');
    }
    const { ref, data } = await this.resolveGroupDoc(groupId);
    const participants: string[] = Array.isArray(data.participants) ? data.participants : [];
    const createdBy = typeof data.createdBy === 'string' ? data.createdBy : '';
    const adminIds: string[] = Array.isArray(data.adminIds) && data.adminIds.length > 0
      ? data.adminIds
      : (createdBy ? [createdBy] : (participants[0] ? [participants[0]] : []));

    const nextParticipants = participants.filter(id => id !== actorUid);
    let nextAdmins = adminIds.filter(id => id !== actorUid);
    if (nextAdmins.length === 0 && nextParticipants.length > 0) {
      nextAdmins = [nextParticipants[0]];
    }

    await updateDoc(ref, {
      participants: nextParticipants,
      adminIds: nextAdmins,
      updatedAt: Timestamp.now()
    });
  },

  listenToGroupMessages(groupId: string, callback: (messages: ChatMessage[]) => void, cacheOwnerId: string) {
    let unsubscribed = false;
    let activeUnsubscribe: (() => void) | null = null;
    const isPublicOfficial = isOfficialCreatorCommunity(groupId);

    const mapAndDecryptSnapshot = async (snapshot: any): Promise<ChatMessage[]> => {
      const groupSecret = isPublicOfficial ? null : await this.ensureGroupSecretKey(groupId, cacheOwnerId);
      return Promise.all(
        snapshot.docs.map(async (messageDoc: any) => {
          const data = messageDoc.data();
          const rawText = data.text || '';
          const decryptedText = isPublicOfficial
            ? rawText
            : await cachedDecryptGroup(groupId, rawText, groupSecret);
          let decryptedReply = data.replyTo || undefined;
          if (decryptedReply && decryptedReply.text && !isPublicOfficial && isEncryptedCiphertext(decryptedReply.text)) {
            decryptedReply = {
              ...decryptedReply,
              text: await cachedDecryptGroup(groupId, decryptedReply.text, groupSecret),
            };
          }
          return {
            id: messageDoc.id,
            senderId: data.senderId,
            senderDisplayName: data.senderDisplayName || '',
            receiverId: groupId,
            groupId,
            text: decryptedText,
            mediaUrl: data.mediaUrl || undefined,
            mediaType: data.mediaType || undefined,
            ...(typeof data.mediaDuration === 'number' ? { mediaDuration: data.mediaDuration } : {}),
            ...(Array.isArray(data.waveform) ? { waveform: data.waveform } : {}),
            replyTo: decryptedReply,
            ...(data.clientTempId ? { clientTempId: String(data.clientTempId) } : {}),
            createdAt: data.createdAt?.toDate
              ? data.createdAt.toDate().toISOString()
              : data.createdAt || new Date().toISOString(),
            editedAt: data.editedAt?.toDate
              ? data.editedAt.toDate().toISOString()
              : data.editedAt || undefined,
            read: false,
            ...(normalizeMessageReactions(data.reactions) ? { reactions: normalizeMessageReactions(data.reactions) } : {})
          } as ChatMessage;
        })
      );
    };

    let checkedLegacyFallback = false;

    const attachCollectionListener = (colName: 'conversations' | 'groupChats') => {
      if (unsubscribed) return;
      const messagesQuery = query(
        collection(db, colName, groupId, 'messages'),
        orderBy('createdAt', 'desc'),
        limit(150)
      );
      activeUnsubscribe = onSnapshot(
        messagesQuery,
        snapshot => {
          void (async () => {
            const mapped = (await mapAndDecryptSnapshot(snapshot)).reverse();
            if (unsubscribed) return;
            if (mapped.length === 0 && isPublicOfficial && !checkedLegacyFallback) {
              checkedLegacyFallback = true;
              void findLegacyCreatorClubDoc().then(async (legacy) => {
                if (unsubscribed || !legacy) return;
                void migrateLegacyCreatorClubMessagesIfAdmin(cacheOwnerId, legacy.id);
                try {
                  const legacySnap = await getDocs(
                    query(
                      collection(db, 'conversations', legacy.id, 'messages'),
                      orderBy('createdAt', 'desc'),
                      limit(150)
                    )
                  );
                  if (unsubscribed || legacySnap.empty) return;
                  const legacyMsgs = (await mapAndDecryptSnapshot(legacySnap)).reverse();
                  if (unsubscribed) return;
                  const mergedLegacy = this.mergeMessagesWithOutbox(cacheOwnerId, groupId, legacyMsgs);
                  this.setCachedMessages(cacheOwnerId, groupId, mergedLegacy);
                  callback(mergedLegacy);
                } catch {}
              });
            }
            const existingCached = this.getCachedMessages(cacheOwnerId, groupId);
            if (snapshot.metadata.fromCache && mapped.length === 0 && existingCached.length > 0) {
              callback(this.mergeMessagesWithOutbox(cacheOwnerId, groupId, existingCached));
              return;
            }
            const merged = this.mergeMessagesWithOutbox(cacheOwnerId, groupId, mapped);
            this.setCachedMessages(cacheOwnerId, groupId, merged);
            callback(merged);
          })();
        },
        error => {
          if (colName === 'groupChats' && isPermissionDeniedError(error)) {
            if (activeUnsubscribe) activeUnsubscribe();
            attachCollectionListener('conversations');
            return;
          }
          callback(this.mergeMessagesWithOutbox(cacheOwnerId, groupId, this.getCachedMessages(cacheOwnerId, groupId)));
        }
      );
    };

    attachCollectionListener(groupId.startsWith('grp_') ? 'conversations' : 'groupChats');

    return () => {
      unsubscribed = true;
      if (activeUnsubscribe) activeUnsubscribe();
    };
  },

  async sendGroupMessage(
    groupId: string,
    senderId: string,
    senderDisplayName: string,
    text: string,
    mediaUrl?: string,
    mediaType?: 'image' | 'video' | 'sticker' | 'gif' | 'audio',
    replyTo?: ChatMessage['replyTo'],
    clientTempId?: string,
    audioMeta?: { duration: number; waveform: number[] }
  ): Promise<string> {
    const trimmedText = text.trim();
    if (!trimmedText && !mediaUrl) return '';

    const isPublicOfficial = isOfficialCreatorCommunity(groupId);
    if (isPublicOfficial) {
      await ensureOfficialCreatorCommunityDoc();
      const allowed = await isActorOfficialCommunityAdmin(senderId);
      if (!allowed) {
        throw new Error('Only SocialIndia admin can send messages in this community.');
      }
    }

    const groupSecret = isPublicOfficial ? null : await this.ensureGroupSecretKey(groupId, senderId);
    const storedText = (!isPublicOfficial && trimmedText)
      ? await encryptGroupText(groupId, trimmedText, groupSecret)
      : trimmedText;

    let storedReplyTo = replyTo;
    if (replyTo && !isPublicOfficial && replyTo.text) {
      storedReplyTo = {
        ...replyTo,
        text: await encryptGroupText(groupId, replyTo.text, groupSecret),
      };
    }

    const payload: Record<string, unknown> = {
      senderId,
      senderDisplayName,
      text: storedText,
      createdAt: Timestamp.now()
    };
    if (mediaUrl) payload.mediaUrl = mediaUrl;
    if (mediaType) payload.mediaType = mediaType;
    if (audioMeta) {
      payload.mediaDuration = audioMeta.duration;
      payload.waveform = audioMeta.waveform;
    }
    if (storedReplyTo) payload.replyTo = storedReplyTo;
    if (clientTempId) payload.clientTempId = clientTempId;

    const sendToCollection = async (colName: 'conversations' | 'groupChats'): Promise<string> => {
      const messagesRef = collection(db, colName, groupId, 'messages');
      const messageRef = await addDoc(messagesRef, payload);
      try {
        const mediaLabel =
          mediaType === 'image' ? '📷 Photo'
          : mediaType === 'video' ? '🎥 Video'
          : mediaType === 'audio' ? '🎤 Voice message'
          : mediaType === 'sticker' ? '🌟 Sticker'
          : mediaType === 'gif' ? '🎞️ GIF'
          : 'Attachment';
        const plainPreview = trimmedText || mediaLabel;
        const storedPreview = isPublicOfficial ? plainPreview : await encryptGroupText(groupId, plainPreview, groupSecret);
        await updateDoc(doc(db, colName, groupId), {
          lastMessage: storedPreview,
          lastMessageAt: Timestamp.now(),
          updatedAt: Timestamp.now()
        });
      } catch {}
      return messageRef.id;
    };

    const primaryCol = groupId.startsWith('grp_') ? 'conversations' : 'groupChats';
    try {
      return await sendToCollection(primaryCol);
    } catch (err) {
      if (primaryCol === 'groupChats' && isPermissionDeniedError(err)) {
        return await sendToCollection('conversations');
      }
      throw err;
    }
  },

  listenToPocketMessages(userId: string, callback: (messages: ChatMessage[]) => void) {
    const pocketKey = `pocket_${userId}`;
    const privatePocketRef = doc(db, 'users', userId, 'private', 'pocket');
    let unsubscribed = false;
    let activeUnsubscribe: (() => void) | null = null;
    let fallbackMessages: ChatMessage[] = [];
    let subcollectionMessages: ChatMessage[] = [];

    const normalizeStoredPocketMsg = async (raw: any): Promise<ChatMessage> => {
      const rawText = raw?.text || '';
      const decryptedText = isEncryptedCiphertext(rawText)
        ? await cachedDecryptPocket(userId, rawText)
        : rawText;
      let decryptedReply = raw?.replyTo || undefined;
      if (decryptedReply && decryptedReply.text && isEncryptedCiphertext(decryptedReply.text)) {
        decryptedReply = {
          ...decryptedReply,
          text: await cachedDecryptPocket(userId, decryptedReply.text),
        };
      }
      return {
        id: String(raw?.id || `pocket_${Date.now()}`),
        senderId: userId,
        receiverId: userId,
        text: decryptedText,
        mediaUrl: raw?.mediaUrl || undefined,
        mediaType: raw?.mediaType || undefined,
        ...(typeof raw?.mediaDuration === 'number' ? { mediaDuration: raw.mediaDuration } : {}),
        ...(Array.isArray(raw?.waveform) ? { waveform: raw.waveform } : {}),
        replyTo: decryptedReply,
        createdAt: raw?.createdAt?.toDate
          ? raw.createdAt.toDate().toISOString()
          : raw?.createdAt || new Date().toISOString(),
        editedAt: raw?.editedAt?.toDate
          ? raw.editedAt.toDate().toISOString()
          : raw?.editedAt || undefined,
        ...(raw?.clientTempId ? { clientTempId: String(raw.clientTempId) } : {}),
        read: true,
        ...(normalizeMessageReactions(raw?.reactions) ? { reactions: normalizeMessageReactions(raw?.reactions) } : {})
      };
    };

    const publishMerged = (fromSubcollection: boolean) => {
      if (unsubscribed) return;
      const mergedMap = new Map<string, ChatMessage>();
      for (const msg of fallbackMessages) mergedMap.set(msg.id, msg);
      if (fromSubcollection) {
        for (const msg of subcollectionMessages) mergedMap.set(msg.id, msg);
      }
      const sorted = [...mergedMap.values()].sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      );
      const merged = this.mergeMessagesWithOutbox(userId, pocketKey, sorted);
      this.setCachedMessages(userId, pocketKey, merged);
      callback(merged);
    };

    const startPrivateDocListener = () => {
      if (unsubscribed) return;
      activeUnsubscribe = onSnapshot(
        privatePocketRef,
        snapshot => {
          void (async () => {
            const rawList = snapshot.exists() && Array.isArray(snapshot.data()?.messages)
              ? snapshot.data().messages
              : [];
            fallbackMessages = await Promise.all(rawList.map(normalizeStoredPocketMsg));
            const existingCached = this.getCachedMessages(userId, pocketKey);
            if (snapshot.metadata.fromCache && fallbackMessages.length === 0 && existingCached.length > 0) {
              callback(this.mergeMessagesWithOutbox(userId, pocketKey, existingCached));
              return;
            }
            publishMerged(false);
          })();
        },
        () => {
          if (!unsubscribed) {
            callback(this.mergeMessagesWithOutbox(userId, pocketKey, this.getCachedMessages(userId, pocketKey)));
          }
        }
      );
    };

    // Preload any messages stored in the private pocket doc so they stay visible across rule states
    getDoc(privatePocketRef)
      .then(async snap => {
        if (unsubscribed) return;
        if (snap.exists() && Array.isArray(snap.data()?.messages)) {
          fallbackMessages = await Promise.all(snap.data().messages.map(normalizeStoredPocketMsg));
          if (fallbackMessages.length > 0 && subcollectionMessages.length === 0) {
            publishMerged(false);
          }
        }
      })
      .catch(() => {});

    const messagesQuery = query(
      collection(db, 'users', userId, 'pocketMessages'),
      orderBy('createdAt', 'desc'),
      limit(150)
    );
    const subUnsub = onSnapshot(
      messagesQuery,
      snapshot => {
        void (async () => {
          const decoded = await Promise.all(
            snapshot.docs.map(messageDoc => {
              const data = messageDoc.data();
              return normalizeStoredPocketMsg({ id: messageDoc.id, ...data });
            })
          );
          if (unsubscribed) return;
          subcollectionMessages = decoded.reverse();
          const existingCached = this.getCachedMessages(userId, pocketKey);
          if (
            snapshot.metadata.fromCache &&
            subcollectionMessages.length === 0 &&
            fallbackMessages.length === 0 &&
            existingCached.length > 0
          ) {
            callback(this.mergeMessagesWithOutbox(userId, pocketKey, existingCached));
            return;
          }
          publishMerged(true);
        })();
      },
      () => {
        subUnsub();
        startPrivateDocListener();
      }
    );
    activeUnsubscribe = subUnsub;

    return () => {
      unsubscribed = true;
      if (activeUnsubscribe) activeUnsubscribe();
    };
  },

  async sendPocketMessage(
    userId: string,
    text: string,
    mediaUrl?: string,
    mediaType?: 'image' | 'video' | 'sticker' | 'gif' | 'audio',
    replyTo?: ChatMessage['replyTo'],
    clientTempId?: string,
    audioMeta?: { duration: number; waveform: number[] }
  ): Promise<string> {
    const trimmedText = text.trim();
    if (!trimmedText && !mediaUrl) return '';
    if (auth.currentUser && auth.currentUser.uid !== userId) {
      throw new Error('Authenticated user mismatch for My Pocket.');
    }

    const pocketKey = `pocket_${userId}`;
    const cleanReplyTo: ChatMessage['replyTo'] | undefined = replyTo
      ? {
          messageId: replyTo.messageId,
          senderId: replyTo.senderId,
          text: replyTo.text ?? '',
          ...(replyTo.mediaType !== undefined ? { mediaType: replyTo.mediaType } : {})
        }
      : undefined;

    const storedText = trimmedText ? await encryptPocketText(userId, trimmedText) : '';
    const storedReplyTo: ChatMessage['replyTo'] | undefined = replyTo
      ? {
          messageId: replyTo.messageId,
          senderId: replyTo.senderId,
          text: replyTo.text ? await encryptPocketText(userId, replyTo.text) : '',
          ...(replyTo.mediaType !== undefined ? { mediaType: replyTo.mediaType } : {})
        }
      : undefined;

    const payload: Record<string, unknown> = {
      text: storedText,
      createdAt: Timestamp.now()
    };
    if (mediaUrl) payload.mediaUrl = mediaUrl;
    if (mediaType) payload.mediaType = mediaType;
    if (audioMeta) {
      payload.mediaDuration = audioMeta.duration;
      payload.waveform = audioMeta.waveform;
    }
    if (storedReplyTo) payload.replyTo = storedReplyTo;
    if (clientTempId) payload.clientTempId = clientTempId;

    const nowIso = new Date().toISOString();
    const buildPocketMsg = (id: string): ChatMessage => ({
      id,
      senderId: userId,
      receiverId: userId,
      text: trimmedText,
      ...(mediaUrl ? { mediaUrl } : {}),
      ...(mediaType ? { mediaType } : {}),
      ...(audioMeta ? { mediaDuration: audioMeta.duration, waveform: audioMeta.waveform } : {}),
      ...(cleanReplyTo ? { replyTo: cleanReplyTo } : {}),
      ...(clientTempId ? { clientTempId } : {}),
      createdAt: nowIso,
      read: true
    });

    try {
      const messageRef = await addDoc(collection(db, 'users', userId, 'pocketMessages'), payload);
      const existing = this.getCachedMessages(userId, pocketKey).filter(m => !m.id.startsWith('temp_'));
      if (!existing.some(m => m.id === messageRef.id)) {
        this.setCachedMessages(userId, pocketKey, [...existing, buildPocketMsg(messageRef.id)]);
      }
      return messageRef.id;
    } catch {
      const privatePocketRef = doc(db, 'users', userId, 'private', 'pocket');
      let existingMessages: ChatMessage[] = [];
      try {
        const snap = await getDoc(privatePocketRef);
        if (snap.exists() && Array.isArray(snap.data()?.messages)) {
          existingMessages = snap.data().messages;
        } else {
          existingMessages = this.getCachedMessages(userId, pocketKey).filter(m => !m.id.startsWith('temp_'));
        }
      } catch {
        existingMessages = this.getCachedMessages(userId, pocketKey).filter(m => !m.id.startsWith('temp_'));
      }

      const newId = `pocket_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const encryptedStorageMsg: ChatMessage = {
        ...buildPocketMsg(newId),
        text: storedText,
        ...(storedReplyTo ? { replyTo: storedReplyTo } : {}),
      };
      const nextRemoteMessages = [...existingMessages, encryptedStorageMsg].slice(-500);

      await setDoc(
        privatePocketRef,
        {
          messages: nextRemoteMessages,
          updatedAt: Timestamp.now()
        },
        { merge: true }
      );
      const decryptedLocal = [...this.getCachedMessages(userId, pocketKey).filter(m => !m.id.startsWith('temp_')), buildPocketMsg(newId)].slice(-500);
      this.setCachedMessages(userId, pocketKey, decryptedLocal);
      return newId;
    }
  },

  async editGroupMessage(groupId: string, messageId: string, senderId: string, text: string): Promise<string> {
    const trimmedText = text.trim();
    if (!trimmedText) throw new Error('Message text cannot be empty.');
    const isPublicOfficial = isOfficialCreatorCommunity(groupId);
    if (isPublicOfficial) {
      const allowed = await isActorOfficialCommunityAdmin(senderId);
      if (!allowed) throw new Error('Only SocialIndia admin can edit messages in this community.');
    }
    const groupSecret = isPublicOfficial ? null : await this.ensureGroupSecretKey(groupId, senderId);
    const storedText = isPublicOfficial ? trimmedText : await encryptGroupText(groupId, trimmedText, groupSecret);
    const colName = groupId.startsWith('grp_') ? 'conversations' : 'groupChats';
    const tryEdit = async (targetCol: 'conversations' | 'groupChats') => {
      const messageRef = doc(db, targetCol, groupId, 'messages', messageId);
      const snapshot = await getDoc(messageRef);
      if (!snapshot.exists() || snapshot.data().senderId !== senderId) {
        throw new Error('You can only edit your own messages.');
      }
      const editedAt = Timestamp.now();
      await updateDoc(messageRef, { text: storedText, editedAt });
      return editedAt.toDate().toISOString();
    };
    try {
      return await tryEdit(colName);
    } catch (err) {
      if (colName === 'groupChats' && isPermissionDeniedError(err)) {
        return await tryEdit('conversations');
      }
      throw err;
    }
  },

  async deleteGroupMessage(groupId: string, messageId: string, senderId: string): Promise<void> {
    if (isOfficialCreatorCommunity(groupId)) {
      const allowed = await isActorOfficialCommunityAdmin(senderId);
      if (!allowed) throw new Error('Only SocialIndia admin can delete messages in this community.');
    }
    const colName = groupId.startsWith('grp_') ? 'conversations' : 'groupChats';
    const tryDelete = async (targetCol: 'conversations' | 'groupChats') => {
      const messageRef = doc(db, targetCol, groupId, 'messages', messageId);
      const snapshot = await getDoc(messageRef);
      if (!snapshot.exists() || snapshot.data().senderId !== senderId) {
        throw new Error('You can only delete your own messages.');
      }
      await deleteDoc(messageRef);
    };
    try {
      await tryDelete(colName);
    } catch (err) {
      if (colName === 'groupChats' && isPermissionDeniedError(err)) {
        await tryDelete('conversations');
        return;
      }
      throw err;
    }
  },

  async editPocketMessage(userId: string, messageId: string, text: string): Promise<string> {
    const trimmedText = text.trim();
    if (!trimmedText) throw new Error('Message text cannot be empty.');
    const editedAt = Timestamp.now();
    const editedAtIso = editedAt.toDate().toISOString();
    const pocketKey = `pocket_${userId}`;
    const storedText = await encryptPocketText(userId, trimmedText);

    if (!messageId.startsWith('pocket_')) {
      try {
        await updateDoc(doc(db, 'users', userId, 'pocketMessages', messageId), {
          text: storedText,
          editedAt
        });
        const cached = this.getCachedMessages(userId, pocketKey).map(m =>
          m.id === messageId ? { ...m, text: trimmedText, editedAt: editedAtIso } : m
        );
        this.setCachedMessages(userId, pocketKey, cached);
        return editedAtIso;
      } catch {}
    }

    const privatePocketRef = doc(db, 'users', userId, 'private', 'pocket');
    const snap = await getDoc(privatePocketRef);
    const currentList: ChatMessage[] = snap.exists() && Array.isArray(snap.data()?.messages)
      ? snap.data().messages
      : this.getCachedMessages(userId, pocketKey);
    const nextRemoteList = currentList.map(m =>
      m.id === messageId ? { ...m, text: storedText, editedAt: editedAtIso } : m
    );
    await setDoc(privatePocketRef, { messages: nextRemoteList, updatedAt: editedAt }, { merge: true });
    const nextLocalList = this.getCachedMessages(userId, pocketKey).map(m =>
      m.id === messageId ? { ...m, text: trimmedText, editedAt: editedAtIso } : m
    );
    this.setCachedMessages(userId, pocketKey, nextLocalList);
    return editedAtIso;
  },

  async deletePocketMessage(userId: string, messageId: string): Promise<void> {
    const pocketKey = `pocket_${userId}`;
    if (!messageId.startsWith('pocket_')) {
      try {
        await deleteDoc(doc(db, 'users', userId, 'pocketMessages', messageId));
        const cached = this.getCachedMessages(userId, pocketKey).filter(m => m.id !== messageId);
        this.setCachedMessages(userId, pocketKey, cached);
        return;
      } catch (err) {
        console.warn('Pocket subcollection delete failed, trying private pocket doc:', err);
      }
    }

    const privatePocketRef = doc(db, 'users', userId, 'private', 'pocket');
    const snap = await getDoc(privatePocketRef);
    const currentList: ChatMessage[] = snap.exists() && Array.isArray(snap.data()?.messages)
      ? snap.data().messages
      : this.getCachedMessages(userId, pocketKey);
    const nextList = currentList.filter(m => m.id !== messageId);
    await setDoc(privatePocketRef, { messages: nextList, updatedAt: Timestamp.now() }, { merge: true });
    this.setCachedMessages(userId, pocketKey, nextList);
  },

  async clearPocket(userId: string): Promise<void> {
    try {
      const snapshot = await getDocs(collection(db, 'users', userId, 'pocketMessages'));
      for (let i = 0; i < snapshot.docs.length; i += 450) {
        const batch = writeBatch(db);
        snapshot.docs.slice(i, i + 450).forEach(messageDoc => batch.delete(messageDoc.ref));
        await batch.commit();
      }
    } catch (err) {
      console.warn('Pocket subcollection clear skipped:', err);
    }
    try {
      const privatePocketRef = doc(db, 'users', userId, 'private', 'pocket');
      await setDoc(privatePocketRef, { messages: [], updatedAt: Timestamp.now() }, { merge: true });
    } catch (err) {
      console.warn('Private pocket doc clear skipped:', err);
    }
    this.setCachedMessages(userId, `pocket_${userId}`, []);
  },

  // Send a direct chat message (with optional media attachment)
  async sendMessage(
    senderId: string, 
    receiverId: string, 
    text: string,
    mediaUrl?: string,
    mediaType?: 'image' | 'video' | 'sticker' | 'gif' | 'audio',
    replyTo?: ChatMessage['replyTo'],
    clientTempId?: string,
    audioMeta?: { duration: number; waveform: number[] }
  ): Promise<string> {
    const trimmedText = text.trim();
    if (!trimmedText && !mediaUrl) return '';

    const newMsg: ChatMessage = {
      id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      senderId,
      receiverId,
      text: trimmedText,
      mediaUrl: mediaUrl || undefined,
      mediaType: mediaType || undefined,
      ...(audioMeta ? { mediaDuration: audioMeta.duration, waveform: audioMeta.waveform } : {}),
      replyTo: replyTo || undefined,
      ...(clientTempId ? { clientTempId } : {}),
      createdAt: new Date().toISOString(),
      read: false
    };

    const partnerPub = await getPartnerPublicKey(receiverId).catch(() => null);
    const encryptedText = trimmedText
      ? await encryptDirectText(senderId, receiverId, trimmedText, partnerPub)
      : '';
    let storedReplyTo = replyTo;
    if (replyTo && replyTo.text) {
      storedReplyTo = {
        ...replyTo,
        text: await encryptDirectText(senderId, receiverId, replyTo.text, partnerPub),
      };
    }

    const messagesCol = collection(db, 'chats');
    const docPayload: any = {
      senderId,
      receiverId,
      text: encryptedText,
      createdAt: Timestamp.now(),
      read: false
    };

    if (mediaUrl) docPayload.mediaUrl = mediaUrl;
    if (mediaType) docPayload.mediaType = mediaType;
    if (audioMeta) {
      docPayload.mediaDuration = audioMeta.duration;
      docPayload.waveform = audioMeta.waveform;
    }
    if (storedReplyTo) docPayload.replyTo = storedReplyTo;
    if (clientTempId) docPayload.clientTempId = clientTempId;

    try {
      const docRef = await addDoc(messagesCol, docPayload);

      // Update the inbox preview with end-to-end encrypted preview
      try {
        const participants = [senderId, receiverId].sort();
        const plainPreview = trimmedText || (
          mediaType === 'image' ? '📷 Photo' :
          mediaType === 'video' ? '🎥 Video' :
          mediaType === 'audio' ? '🎤 Voice message' :
          mediaType === 'sticker' ? '🌟 Sticker' :
          mediaType === 'gif' ? '🎞️ GIF' : 'Attachment'
        );
        const encryptedPreview = await encryptDirectText(senderId, receiverId, plainPreview, partnerPub);
        await setDoc(
          doc(db, 'conversations', getConversationId(senderId, receiverId)),
          {
            participants,
            lastMessage: encryptedPreview,
            lastMessageAt: Timestamp.now(),
            updatedAt: Timestamp.now()
          },
          { merge: true }
        );
      } catch {}

      const savedMessage: ChatMessage = {
        ...newMsg,
        id: docRef.id
      };

      const existing = this.getCachedMessages(senderId, receiverId);
      const withoutDuplicate = existing.filter(
        message =>
          !message.id.startsWith('temp_') &&
          message.id !== docRef.id &&
          (!clientTempId || message.clientTempId !== clientTempId)
      );
      this.setCachedMessages(senderId, receiverId, [...withoutDuplicate, savedMessage]);

      return docRef.id;
    } catch (err) {
      throw err;
    }
  },

  // Listen only to messages exchanged between the selected two users (decrypted via E2EE).
  listenToMessages(userA: string, userB: string, callback: (messages: ChatMessage[]) => void) {
    const messagesCol = collection(db, 'chats');
    const cachedMsgs = this.getCachedMessages(userA, userB).filter(
      m => !m.id.startsWith('temp_') && m.deliveryStatus !== 'pending'
    );
    const messagesByPair = new Map<string, ChatMessage[]>([
      [`${userA}_${userB}`, cachedMsgs.filter(m => m.senderId === userA && m.receiverId === userB)],
      [`${userB}_${userA}`, cachedMsgs.filter(m => m.senderId === userB && m.receiverId === userA)],
    ]);
    const syncedPairs = new Set<string>();
    let disposed = false;
    let lastPublishedSig = cachedMsgs.length > 0
      ? cachedMsgs.map(m => `${m.id}:${m.read ? 1 : 0}:${m.editedAt || ''}:${m.text.length}:${Object.keys(m.reactions || {}).length}`).join('|')
      : '';

    void ensureUserE2EEIdentity(userA);
    const partnerPubPromise = getPartnerPublicKey(userB);

    const publishMessages = (persistCache: boolean) => {
      if (disposed) return;
      const merged = [...messagesByPair.values()]
        .flat()
        .sort((a, b) => {
          const timeA = new Date(a.createdAt).getTime();
          const timeB = new Date(b.createdAt).getTime();
          return timeA - timeB;
        });

      const unique = Array.from(
        new Map(merged.map(message => [message.id, message])).values()
      );
      const withOutbox = this.mergeMessagesWithOutbox(userA, userB, unique);
      const nextSig = withOutbox
        .map(m => `${m.id}:${m.read ? 1 : 0}:${m.editedAt || ''}:${m.text.length}:${Object.keys(m.reactions || {}).length}`)
        .join('|');

      if (persistCache) {
        this.setCachedMessages(userA, userB, withOutbox);
      }
      if (nextSig === lastPublishedSig && !persistCache) {
        return;
      }
      if (nextSig !== lastPublishedSig) {
        lastPublishedSig = nextSig;
        callback(withOutbox);
      } else if (persistCache && cachedMsgs.length === 0) {
        callback(withOutbox);
      }
    };

    const createListener = (senderId: string, receiverId: string) => {
      const pairKey = `${senderId}_${receiverId}`;
      const q = query(
        messagesCol,
        where('senderId', '==', senderId),
        where('receiverId', '==', receiverId)
      );

      return onSnapshot(
        q,
        snapshot => {
          void (async () => {
            const partnerPub = await partnerPubPromise.catch(() => null);
            const mapped = await Promise.all(
              snapshot.docs.map(async d => {
                const data = d.data();
                const createdAt = data.createdAt?.toDate
                  ? data.createdAt.toDate().toISOString()
                  : data.createdAt || new Date().toISOString();

                const rawText = data.text || '';
                const decryptedText = isEncryptedCiphertext(rawText)
                  ? await cachedDecryptDirect(userA, userB, rawText, partnerPub)
                  : rawText;

                let decryptedReply = data.replyTo || undefined;
                if (decryptedReply && decryptedReply.text && isEncryptedCiphertext(decryptedReply.text)) {
                  decryptedReply = {
                    ...decryptedReply,
                    text: await cachedDecryptDirect(userA, userB, decryptedReply.text, partnerPub),
                  };
                }

                return {
                  id: d.id,
                  senderId: data.senderId,
                  receiverId: data.receiverId,
                  text: decryptedText,
                  mediaUrl: data.mediaUrl || undefined,
                  mediaType: data.mediaType || undefined,
                  ...(typeof data.mediaDuration === 'number' ? { mediaDuration: data.mediaDuration } : {}),
                  ...(Array.isArray(data.waveform) ? { waveform: data.waveform } : {}),
                  replyTo: decryptedReply,
                  ...(data.clientTempId ? { clientTempId: String(data.clientTempId) } : {}),
                  createdAt,
                  editedAt: data.editedAt?.toDate
                    ? data.editedAt.toDate().toISOString()
                    : data.editedAt || undefined,
                  read: Boolean(data.read),
                  ...(normalizeMessageReactions(data.reactions) ? { reactions: normalizeMessageReactions(data.reactions) } : {})
                } as ChatMessage;
              })
            );

            if (disposed) return;

            if (snapshot.metadata.fromCache && mapped.length === 0 && (messagesByPair.get(pairKey)?.length || 0) > 0) {
              return;
            }

            messagesByPair.set(pairKey, mapped);
            if (!snapshot.metadata.fromCache) {
              syncedPairs.add(pairKey);
            }

            // WhatsApp-style atomic update: when cached messages are already displayed,
            // wait until both directional listeners finish syncing from server so the
            // conversation never flashes half-loaded or jumps abruptly.
            if (cachedMsgs.length > 0 && syncedPairs.size < 2 && snapshot.metadata.fromCache) {
              return;
            }

            if (mapped.length > 0 || syncedPairs.size === 2 || (!snapshot.metadata.fromCache && cachedMsgs.length === 0)) {
              publishMessages(syncedPairs.size === 2);
            }
          })();
        },
        () => {
          publishMessages(false);
        }
      );
    };

    const unsubscribeOutgoing = createListener(userA, userB);
    const unsubscribeIncoming = createListener(userB, userA);

    return () => {
      disposed = true;
      unsubscribeOutgoing();
      unsubscribeIncoming();
    };
  },

  // Retrieve list of chat sessions (users whom the current user has chatted with, or can chat with)
  async getChatSessions(currentUserId: string, persistCache = true): Promise<ChatSession[]> {
    let allMsgs: any[] = [];
    try {
      const messagesCol = collection(db, 'chats');

      const [sentSnapshot, receivedSnapshot] = await Promise.all([
        getDocs(query(messagesCol, where('senderId', '==', currentUserId))),
        getDocs(query(messagesCol, where('receiverId', '==', currentUserId)))
      ]);

      const messageMap = new Map<string, any>();

      [...sentSnapshot.docs, ...receivedSnapshot.docs].forEach(d => {
        const data = d.data();
        messageMap.set(d.id, {
          id: d.id,
          senderId: data.senderId,
          receiverId: data.receiverId,
          text: data.text || '',
          mediaType: data.mediaType || undefined,
          createdAt: data.createdAt?.toDate
            ? data.createdAt.toDate().toISOString()
            : data.createdAt || new Date().toISOString(),
          read: Boolean(data.read)
        });
      });

      allMsgs = [...messageMap.values()].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    } catch {
      const cached = this.getCachedSessions(currentUserId);
      if (cached.length > 0) return cached;
    }

    const partnerSummary = new Map<string, { lastMsg: any; unread: number }>();
    for (const m of allMsgs) {
      const partnerId = m.senderId === currentUserId ? m.receiverId : m.senderId;
      if (!partnerId || partnerId === currentUserId) continue;
      let entry = partnerSummary.get(partnerId);
      if (!entry) {
        entry = { lastMsg: m, unread: 0 };
        partnerSummary.set(partnerId, entry);
      }
      if (m.senderId === partnerId && !m.read) {
        entry.unread += 1;
      }
    }

    const partnerIds = [...partnerSummary.keys()];
    const profileMap = await batchFetchChatPartnerProfiles(partnerIds);
    const otherUsers: User[] = partnerIds
      .map(uid => profileMap.get(uid))
      .filter((user): user is User => Boolean(user));

    const cachedSessions = this.getCachedSessions(currentUserId);
    const cachedByUid = new Map<string, ChatSession>(
      cachedSessions.map(cs => [cs.userId, cs])
    );

    const sessions: ChatSession[] = await Promise.all(
      otherUsers.map(async (user) => {
        const summary = partnerSummary.get(user.uid);
        const lastMsg = summary?.lastMsg;
        const unread = summary?.unread || 0;

        let lastPreview: string | undefined;
        if (lastMsg) {
          const rawText = lastMsg.text || '';
          const decryptedText = isEncryptedCiphertext(rawText)
            ? await cachedDecryptDirect(currentUserId, user.uid, rawText)
            : rawText;
          lastPreview =
            decryptedText ||
            (lastMsg.mediaType === 'image' ? '📷 Photo' :
            lastMsg.mediaType === 'video' ? '🎥 Video' :
            lastMsg.mediaType === 'audio' ? '🎤 Voice message' :
            lastMsg.mediaType === 'sticker' ? '🌟 Sticker' :
            lastMsg.mediaType === 'gif' ? '🎞️ GIF' : 'Attachment');
        }

        const cachedMatch = cachedByUid.get(user.uid);
        return {
          userId: user.uid,
          displayName: user.displayName,
          username: user.username,
          photoURL: user.photoURL,
          isVerified: isUserVerified(user),
          isOnline: user.isOnline,
          lastSeen: user.lastSeen,
          lastMessage: lastPreview || cachedMatch?.lastMessage,
          lastMessageTime: lastMsg ? lastMsg.createdAt : cachedMatch?.lastMessageTime,
          unreadCount: unread
        };
      })
    );

    // If Firestore message list was empty, preserve cached direct sessions
    if (sessions.length === 0 && cachedSessions.length > 0) {
      return cachedSessions;
    }

    // Sort active conversations to the top
    const sorted = sessions.sort((a, b) => {
      if (a.lastMessageTime && b.lastMessageTime) {
        return new Date(b.lastMessageTime).getTime() - new Date(a.lastMessageTime).getTime();
      }
      if (a.lastMessageTime) return -1;
      if (b.lastMessageTime) return 1;
      return a.displayName.localeCompare(b.displayName);
    });

    if (persistCache) {
      const mergedMap = new Map<string, ChatSession>(
        cachedSessions.filter(s => s.isGroup || s.isPocket).map(s => [s.userId, s])
      );
      sorted.forEach(s => mergedMap.set(s.userId, s));
      this.setCachedSessions(currentUserId, [...mergedMap.values()].sort((a, b) => {
        if (a.lastMessageTime && b.lastMessageTime) {
          return new Date(b.lastMessageTime).getTime() - new Date(a.lastMessageTime).getTime();
        }
        if (a.lastMessageTime) return -1;
        if (b.lastMessageTime) return 1;
        return a.displayName.localeCompare(b.displayName);
      }));
    }
    return sorted;
  },

  async editMessage(messageId: string, senderId: string, text: string): Promise<string> {
    const trimmedText = text.trim();
    if (!trimmedText) throw new Error('Message text cannot be empty.');

    const messageRef = doc(db, 'chats', messageId);
    const messageSnapshot = await getDoc(messageRef);
    if (!messageSnapshot.exists() || messageSnapshot.data().senderId !== senderId) {
      throw new Error('You can only edit your own messages.');
    }

    const receiverId = String(messageSnapshot.data().receiverId || '');
    const storedText = receiverId
      ? await encryptDirectText(senderId, receiverId, trimmedText)
      : trimmedText;

    const editedAt = Timestamp.now();
    await updateDoc(messageRef, { text: storedText, editedAt });
    return editedAt.toDate().toISOString();
  },

  async deleteMessage(messageId: string, senderId: string): Promise<void> {
    const messageRef = doc(db, 'chats', messageId);
    const messageSnapshot = await getDoc(messageRef);
    if (!messageSnapshot.exists() || messageSnapshot.data().senderId !== senderId) {
      throw new Error('You can only delete your own messages.');
    }
    await deleteDoc(messageRef);
  },

  // Delete only messages exchanged between the selected two users.
  async deleteChatHistory(userA: string, userB: string): Promise<void> {
    const messagesCol = collection(db, 'chats');

    const [sentSnapshot, receivedSnapshot] = await Promise.all([
      getDocs(query(
        messagesCol,
        where('senderId', '==', userA),
        where('receiverId', '==', userB)
      )),
      getDocs(query(
        messagesCol,
        where('senderId', '==', userB),
        where('receiverId', '==', userA)
      ))
    ]);

    const docs = [...sentSnapshot.docs, ...receivedSnapshot.docs];

    // Firestore batches support at most 500 writes.
    for (let i = 0; i < docs.length; i += 450) {
      const batch = writeBatch(db);
      docs.slice(i, i + 450).forEach(docSnap => batch.delete(docSnap.ref));
      await batch.commit();
    }

    this.setCachedMessages(userA, userB, []);
  },

  // Listen to unread incoming direct message counts grouped by senderId and total (multiplexed per user)
  listenToUnreadBySender(
    currentUserId: string,
    callback: (countsBySender: Record<string, number>, totalUnread: number) => void
  ): () => void {
    if (!currentUserId) {
      callback({}, 0);
      return () => {};
    }

    // Immediately emit cached counts synchronously for 0ms UI badges
    const cached = this.getCachedUnreadBySender(currentUserId);
    callback(cached.bySender, cached.total);

    let entry = sharedUnreadSubscriptions.get(currentUserId);
    if (!entry) {
      const listeners = new Set<(countsBySender: Record<string, number>, totalUnread: number) => void>();
      let unsubscribed = false;
      let activeUnsub: (() => void) | null = null;

      const handleSnapshot = (snapshot: any) => {
        const countsBySender: Record<string, number> = {};
        let totalUnread = 0;
        const incomingImageCandidates: AutoSaveChatMessageCandidate[] = [];

        for (const docSnap of snapshot.docs) {
          const data = docSnap.data();
          const senderId = typeof data.senderId === 'string' ? data.senderId : '';
          if (data.read !== true && senderId && senderId !== currentUserId) {
            countsBySender[senderId] = (countsBySender[senderId] || 0) + 1;
            totalUnread += 1;
            if (typeof data.mediaUrl === 'string' && data.mediaUrl) {
              const createdAtIso = data.createdAt?.toDate
                ? data.createdAt.toDate().toISOString()
                : typeof data.createdAt === 'string'
                  ? data.createdAt
                  : new Date().toISOString();
              incomingImageCandidates.push({
                id: docSnap.id,
                senderId,
                mediaUrl: data.mediaUrl,
                mediaType: data.mediaType || undefined,
                createdAt: createdAtIso,
                read: false,
              });
            }
          }
        }

        if (incomingImageCandidates.length > 0 && !snapshot.metadata?.fromCache) {
          autoSaveIncomingChatImages(incomingImageCandidates, currentUserId);
        }

        const nextCache = { bySender: countsBySender, total: totalUnread };
        unreadCacheByUser.set(currentUserId, nextCache);
        try {
          localStorage.setItem(
            `socialindia_unread_map_${currentUserId}`,
            sealLocalJson(`unread:${currentUserId}`, nextCache)
          );
        } catch {}

        listeners.forEach(fn => fn(countsBySender, totalUnread));
      };

      const attachFallbackListener = () => {
        if (unsubscribed) return;
        const fallbackQ = query(
          collection(db, 'chats'),
          where('receiverId', '==', currentUserId)
        );
        activeUnsub = onSnapshot(
          fallbackQ,
          handleSnapshot,
          err => {
            console.warn('Unread chat count listener failed:', err);
          }
        );
      };

      const unreadOnlyQ = query(
        collection(db, 'chats'),
        where('receiverId', '==', currentUserId),
        where('read', '==', false)
      );

      activeUnsub = onSnapshot(
        unreadOnlyQ,
        handleSnapshot,
        err => {
          if ((err as any)?.code === 'failed-precondition') {
            if (activeUnsub) activeUnsub();
            attachFallbackListener();
            return;
          }
          console.warn('Unread chat count listener failed:', err);
        }
      );

      entry = {
        listeners,
        unsubscribeFirestore: () => {
          unsubscribed = true;
          if (activeUnsub) activeUnsub();
        },
      };
      sharedUnreadSubscriptions.set(currentUserId, entry);
    }

    entry.listeners.add(callback);

    return () => {
      const current = sharedUnreadSubscriptions.get(currentUserId);
      if (!current) return;
      current.listeners.delete(callback);
      if (current.listeners.size === 0) {
        current.unsubscribeFirestore();
        sharedUnreadSubscriptions.delete(currentUserId);
      }
    };
  },

  // Listen to total unread incoming direct messages for the current user
  listenToUnreadCount(currentUserId: string, callback: (count: number) => void): () => void {
    return this.listenToUnreadBySender(currentUserId, (_bySender, totalUnread) => {
      callback(totalUnread);
    });
  },

  // Mark all messages from a partner user as read
  async markAsRead(receiverId: string, senderId: string): Promise<void> {
    if (!receiverId || !senderId || receiverId === senderId) return;

    // Immediately clear cached unread badge for this partner
    const cachedSessions = this.getCachedSessions(receiverId);
    if (cachedSessions.some(s => s.userId === senderId && (s.unreadCount || 0) > 0)) {
      this.setCachedSessions(
        receiverId,
        cachedSessions.map(s => (s.userId === senderId ? { ...s, unreadCount: 0 } : s))
      );
    }

    try {
      const messagesCol = collection(db, 'chats');
      const q = query(
        messagesCol,
        where('senderId', '==', senderId),
        where('receiverId', '==', receiverId)
      );
      const snapshot = await getDocs(q);

      const unreadDocs = snapshot.docs.filter(docSnap => docSnap.data().read !== true);

      if (unreadDocs.length === 0) return;

      for (let i = 0; i < unreadDocs.length; i += 450) {
        const chunk = unreadDocs.slice(i, i + 450);
        const batch = writeBatch(db);
        chunk.forEach(docSnap => {
          batch.update(docSnap.ref, { read: true });
        });
        try {
          await batch.commit();
        } catch {
          await Promise.allSettled(
            chunk.map(docSnap => updateDoc(docSnap.ref, { read: true }))
          );
        }
      }
    } catch (err) {
      console.warn('Firestore markAsRead failed:', err);
    }
  },

  async toggleMessageReaction(options: {
    messageId: string;
    userId: string;
    emoji: string;
    isPocket?: boolean;
    isGroup?: boolean;
    groupId?: string;
    partnerId?: string;
    currentReactions?: Record<string, string[]>;
  }): Promise<Record<string, string[]>> {
    const {
      messageId,
      userId,
      emoji,
      isPocket = false,
      isGroup = false,
      groupId,
      partnerId,
      currentReactions,
    } = options;

    if (!messageId || !userId || !emoji.trim()) {
      return currentReactions || {};
    }

    const nextReactions = computeNextMessageReactions(currentReactions, userId, emoji);
    const cacheTargetId = isPocket ? `pocket_${userId}` : isGroup ? groupId : partnerId;

    if (cacheTargetId) {
      const cached = this.getCachedMessages(userId, cacheTargetId).map(m =>
        m.id === messageId
          ? { ...m, reactions: Object.keys(nextReactions).length > 0 ? nextReactions : undefined }
          : m
      );
      this.setCachedMessages(userId, cacheTargetId, cached);
    }

    if (messageId.startsWith('temp_')) {
      return nextReactions;
    }

    if (isPocket) {
      if (!messageId.startsWith('pocket_')) {
        try {
          await updateDoc(doc(db, 'users', userId, 'pocketMessages', messageId), {
            reactions: nextReactions,
          });
          return nextReactions;
        } catch {
          // Fall through to private pocket doc fallback
        }
      }
      const privatePocketRef = doc(db, 'users', userId, 'private', 'pocket');
      const snap = await getDoc(privatePocketRef);
      const currentList: ChatMessage[] =
        snap.exists() && Array.isArray(snap.data()?.messages) ? snap.data().messages : [];
      if (currentList.length > 0) {
        const nextList = currentList.map(m =>
          m.id === messageId ? { ...m, reactions: nextReactions } : m
        );
        await setDoc(privatePocketRef, { messages: nextList, updatedAt: Timestamp.now() }, { merge: true });
      }
      return nextReactions;
    }

    if (isGroup && groupId) {
      const colName = groupId.startsWith('grp_') ? 'conversations' : 'groupChats';
      const tryReact = async (targetCol: 'conversations' | 'groupChats') => {
        const messageRef = doc(db, targetCol, groupId, 'messages', messageId);
        await updateDoc(messageRef, { reactions: nextReactions });
      };
      try {
        await tryReact(colName);
      } catch (err) {
        if (colName === 'groupChats' && isPermissionDeniedError(err)) {
          await tryReact('conversations');
        } else {
          throw err;
        }
      }
      return nextReactions;
    }

    await updateDoc(doc(db, 'chats', messageId), {
      reactions: nextReactions,
    });
    return nextReactions;
  }
};
