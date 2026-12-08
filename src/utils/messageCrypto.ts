import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';

const PREFIX_DM_V1 = 'si_e2ee_v1:';
const PREFIX_DM_V2 = 'si_e2ee_v2:';
const PREFIX_GRP_V1 = 'si_grp_v1:';
const PREFIX_POCKET_V1 = 'si_pocket_v1:';
const PREFIX_LOCAL_SEAL = 'si_sec_v1:';

const IDB_NAME = 'si_privacy_keystore';
const IDB_STORE = 'keys';

// Domain separation constants (never exposed to UI or logs)
const DM_SALT_V1 = 'SI::E2EE::DM::V1::BHARAT';
const GRP_SALT_V1 = 'SI::E2EE::GRP::V1::BHARAT';
const POCKET_SALT_V1 = 'SI::E2EE::POCKET::V1::BHARAT';

export interface UserE2EEKeyMaterial {
  uid: string;
  publicKeyJwk: JsonWebKey;
  privateKeyJwk: JsonWebKey;
  pocketKeyB64: string;
}

const identityMemoryCache = new Map<string, UserE2EEKeyMaterial>();
const identityInflight = new Map<string, Promise<UserE2EEKeyMaterial | null>>();
const derivedKeyCache = new Map<string, CryptoKey>();
const publicKeyLookupCache = new Map<string, { jwk: JsonWebKey | null; expiresAt: number }>();

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function hasWebCrypto(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.crypto !== 'undefined' &&
    typeof window.crypto.subtle !== 'undefined'
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function openKeyDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(IDB_STORE)) {
          database.createObjectStore(IDB_STORE, { keyPath: 'uid' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readKeyMaterialFromIdb(uid: string): Promise<UserE2EEKeyMaterial | null> {
  const database = await openKeyDb();
  if (!database) return null;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(uid);
      req.onsuccess = () => {
        const res = req.result as UserE2EEKeyMaterial | undefined;
        resolve(res && res.privateKeyJwk && res.publicKeyJwk ? res : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeKeyMaterialToIdb(material: UserE2EEKeyMaterial): Promise<void> {
  const database = await openKeyDb();
  if (!database) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(material);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function deriveDeterministicAesKey(secretInput: string, infoContext: string): Promise<CryptoKey> {
  const cacheId = `hkdf:${infoContext}:${secretInput}`;
  const cached = derivedKeyCache.get(cacheId);
  if (cached) return cached;

  const baseKey = await window.crypto.subtle.importKey(
    'raw',
    toArrayBuffer(textEncoder.encode(secretInput)),
    'HKDF',
    false,
    ['deriveKey']
  );

  const aesKey = await window.crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toArrayBuffer(textEncoder.encode(infoContext)),
      info: toArrayBuffer(textEncoder.encode('SocialIndia-AES-256-GCM')),
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  derivedKeyCache.set(cacheId, aesKey);
  return aesKey;
}

async function deriveEcdhConversationKey(
  myUid: string,
  partnerUid: string,
  myPrivateKeyJwk: JsonWebKey,
  partnerPublicKeyJwk: JsonWebKey
): Promise<CryptoKey> {
  const pairId = [myUid, partnerUid].sort().join('_');
  const thumbprint = `${partnerPublicKeyJwk.x || ''}:${partnerPublicKeyJwk.y || ''}`;
  const cacheId = `ecdh:${myUid}:${pairId}:${thumbprint}`;
  const cached = derivedKeyCache.get(cacheId);
  if (cached) return cached;

  const privateKey = await window.crypto.subtle.importKey(
    'jwk',
    myPrivateKeyJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits']
  );

  const publicKey = await window.crypto.subtle.importKey(
    'jwk',
    partnerPublicKeyJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const sharedBits = await window.crypto.subtle.deriveBits(
    { name: 'ECDH', public: publicKey },
    privateKey,
    256
  );

  const hkdfKey = await window.crypto.subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey']);
  const aesKey = await window.crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toArrayBuffer(textEncoder.encode(`SI::E2EE::V2::${pairId}`)),
      info: toArrayBuffer(textEncoder.encode('SocialIndia-DM-E2EE')),
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  derivedKeyCache.set(cacheId, aesKey);
  return aesKey;
}

async function encryptWithAesGcm(key: CryptoKey, plaintext: string, prefix: string): Promise<string> {
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const encoded = textEncoder.encode(plaintext);
  const cipherBuffer = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(encoded)
  );
  const cipherBytes = new Uint8Array(cipherBuffer);
  const combined = new Uint8Array(iv.length + cipherBytes.length);
  combined.set(iv, 0);
  combined.set(cipherBytes, iv.length);
  return `${prefix}${bytesToBase64(combined)}`;
}

async function decryptWithAesGcm(key: CryptoKey, payload: string, prefix: string): Promise<string> {
  const b64 = payload.slice(prefix.length);
  const combined = base64ToBytes(b64);
  if (combined.length <= 12) {
    throw new Error('Malformed encrypted payload');
  }
  const iv = combined.subarray(0, 12);
  const ciphertext = combined.subarray(12);
  const plainBuffer = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(ciphertext)
  );
  return textDecoder.decode(plainBuffer);
}

export function isEncryptedCiphertext(value?: string | null): boolean {
  if (!value || typeof value !== 'string') return false;
  return (
    value.startsWith(PREFIX_DM_V2) ||
    value.startsWith(PREFIX_DM_V1) ||
    value.startsWith(PREFIX_GRP_V1) ||
    value.startsWith(PREFIX_POCKET_V1)
  );
}

export function cachePartnerPublicKey(uid: string, jwk?: JsonWebKey | null): void {
  if (!uid || !jwk || !jwk.x || !jwk.y) return;
  publicKeyLookupCache.set(uid, { jwk, expiresAt: Date.now() + 600_000 });
}

export async function getPartnerPublicKey(uid: string): Promise<JsonWebKey | null> {
  if (!uid) return null;
  const cached = publicKeyLookupCache.get(uid);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.jwk;
  }
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      const data = snap.data() as { e2eePublicKey?: JsonWebKey };
      const jwk = data?.e2eePublicKey && data.e2eePublicKey.x && data.e2eePublicKey.y
        ? data.e2eePublicKey
        : null;
      publicKeyLookupCache.set(uid, { jwk, expiresAt: Date.now() + 300_000 });
      return jwk;
    }
  } catch {
    // Ignore transient offline/permission lookup issues
  }
  return null;
}

export async function ensureUserE2EEIdentity(uid: string): Promise<UserE2EEKeyMaterial | null> {
  if (!uid || !hasWebCrypto()) return null;
  const mem = identityMemoryCache.get(uid);
  if (mem) return mem;

  const inflight = identityInflight.get(uid);
  if (inflight) return inflight;

  const task = (async (): Promise<UserE2EEKeyMaterial | null> => {
    try {
      // 1. Check fast local IndexedDB keystore
      const idbMaterial = await readKeyMaterialFromIdb(uid);
      if (idbMaterial) {
        identityMemoryCache.set(uid, idbMaterial);
        cachePartnerPublicKey(uid, idbMaterial.publicKeyJwk);
        return idbMaterial;
      }

      // 2. Sync from user's strictly private Firestore vault (users/{uid}/private/e2ee)
      const privateKeyRef = doc(db, 'users', uid, 'private', 'e2ee');
      try {
        const snap = await getDoc(privateKeyRef);
        if (snap.exists()) {
          const data = snap.data() as Partial<UserE2EEKeyMaterial>;
          if (data.publicKeyJwk && data.privateKeyJwk && data.pocketKeyB64) {
            const restored: UserE2EEKeyMaterial = {
              uid,
              publicKeyJwk: data.publicKeyJwk,
              privateKeyJwk: data.privateKeyJwk,
              pocketKeyB64: data.pocketKeyB64,
            };
            identityMemoryCache.set(uid, restored);
            cachePartnerPublicKey(uid, restored.publicKeyJwk);
            await writeKeyMaterialToIdb(restored);
            await setDoc(doc(db, 'users', uid), { e2eePublicKey: restored.publicKeyJwk }, { merge: true }).catch(() => {});
            return restored;
          }
        }
      } catch {
        // Offline or vault not created yet — generate locally below
      }

      // 3. Generate a fresh ECDH P-256 identity keypair + private Pocket AES-256 secret
      const keyPair = await window.crypto.subtle.generateKey(
        { name: 'ECDH', namedCurve: 'P-256' },
        true,
        ['deriveBits']
      );
      const publicKeyJwk = await window.crypto.subtle.exportKey('jwk', keyPair.publicKey);
      const privateKeyJwk = await window.crypto.subtle.exportKey('jwk', keyPair.privateKey);
      const pocketBytes = window.crypto.getRandomValues(new Uint8Array(32));
      const pocketKeyB64 = bytesToBase64(pocketBytes);

      const created: UserE2EEKeyMaterial = {
        uid,
        publicKeyJwk,
        privateKeyJwk,
        pocketKeyB64,
      };

      identityMemoryCache.set(uid, created);
      cachePartnerPublicKey(uid, publicKeyJwk);
      await writeKeyMaterialToIdb(created);

      // Persist private key ONLY to owner-locked private doc, public JWK to profile doc
      await Promise.allSettled([
        setDoc(privateKeyRef, {
          publicKeyJwk,
          privateKeyJwk,
          pocketKeyB64,
          algorithm: 'ECDH-P256+AES-256-GCM',
          updatedAt: new Date().toISOString(),
        }, { merge: true }),
        setDoc(doc(db, 'users', uid), { e2eePublicKey: publicKeyJwk }, { merge: true }),
      ]);

      return created;
    } catch {
      return null;
    } finally {
      identityInflight.delete(uid);
    }
  })();

  identityInflight.set(uid, task);
  return task;
}

export async function encryptDirectText(
  myUid: string,
  partnerUid: string,
  plaintext: string,
  partnerPublicKey?: JsonWebKey | null
): Promise<string> {
  if (!plaintext || isEncryptedCiphertext(plaintext) || !hasWebCrypto()) {
    return plaintext;
  }
  if (myUid && partnerUid && myUid === partnerUid) {
    return encryptPocketText(myUid, plaintext);
  }
  try {
    const pairKey = [myUid, partnerUid].sort().join('_');
    const myMaterial = myUid ? await ensureUserE2EEIdentity(myUid) : null;
    const resolvedPartnerPub = partnerPublicKey || (partnerUid ? await getPartnerPublicKey(partnerUid) : null);

    if (myMaterial?.privateKeyJwk && resolvedPartnerPub?.x && resolvedPartnerPub?.y) {
      const ecdhAesKey = await deriveEcdhConversationKey(
        myUid,
        partnerUid,
        myMaterial.privateKeyJwk,
        resolvedPartnerPub
      );
      return await encryptWithAesGcm(ecdhAesKey, plaintext, PREFIX_DM_V2);
    }

    const fallbackKey = await deriveDeterministicAesKey(pairKey, DM_SALT_V1);
    return await encryptWithAesGcm(fallbackKey, plaintext, PREFIX_DM_V1);
  } catch {
    return plaintext;
  }
}

export async function decryptDirectText(
  myUid: string,
  partnerUid: string,
  value: string,
  partnerPublicKey?: JsonWebKey | null
): Promise<string> {
  if (!value || typeof value !== 'string') return value || '';

  if (value.startsWith(PREFIX_POCKET_V1)) {
    return decryptPocketText(myUid, value);
  }

  if (value.startsWith(PREFIX_DM_V2)) {
    if (!hasWebCrypto()) return 'Encrypted message';
    try {
      const myMaterial = myUid ? await ensureUserE2EEIdentity(myUid) : null;
      const resolvedPartnerPub = partnerPublicKey || (partnerUid ? await getPartnerPublicKey(partnerUid) : null);
      if (myMaterial?.privateKeyJwk && resolvedPartnerPub?.x && resolvedPartnerPub?.y) {
        const ecdhAesKey = await deriveEcdhConversationKey(
          myUid,
          partnerUid,
          myMaterial.privateKeyJwk,
          resolvedPartnerPub
        );
        return await decryptWithAesGcm(ecdhAesKey, value, PREFIX_DM_V2);
      }
    } catch {
      // Retry with fresh partner key lookup in case cached public key rotated
      try {
        publicKeyLookupCache.delete(partnerUid);
        const myMaterial = myUid ? await ensureUserE2EEIdentity(myUid) : null;
        const freshPartnerPub = partnerUid ? await getPartnerPublicKey(partnerUid) : null;
        if (myMaterial?.privateKeyJwk && freshPartnerPub?.x && freshPartnerPub?.y) {
          const ecdhAesKey = await deriveEcdhConversationKey(
            myUid,
            partnerUid,
            myMaterial.privateKeyJwk,
            freshPartnerPub
          );
          return await decryptWithAesGcm(ecdhAesKey, value, PREFIX_DM_V2);
        }
      } catch {
        return 'Encrypted message';
      }
    }
    return 'Encrypted message';
  }

  if (value.startsWith(PREFIX_DM_V1)) {
    if (!hasWebCrypto()) return 'Encrypted message';
    try {
      const pairKey = [myUid, partnerUid].sort().join('_');
      const fallbackKey = await deriveDeterministicAesKey(pairKey, DM_SALT_V1);
      return await decryptWithAesGcm(fallbackKey, value, PREFIX_DM_V1);
    } catch {
      return 'Encrypted message';
    }
  }

  return value;
}

export async function encryptGroupText(groupId: string, plaintext: string): Promise<string> {
  if (!plaintext || isEncryptedCiphertext(plaintext) || !hasWebCrypto()) return plaintext;
  try {
    const key = await deriveDeterministicAesKey(groupId, GRP_SALT_V1);
    return await encryptWithAesGcm(key, plaintext, PREFIX_GRP_V1);
  } catch {
    return plaintext;
  }
}

export async function decryptGroupText(groupId: string, value: string): Promise<string> {
  if (!value || typeof value !== 'string' || !value.startsWith(PREFIX_GRP_V1)) {
    return value || '';
  }
  if (!hasWebCrypto()) return 'Encrypted message';
  try {
    const key = await deriveDeterministicAesKey(groupId, GRP_SALT_V1);
    return await decryptWithAesGcm(key, value, PREFIX_GRP_V1);
  } catch {
    return 'Encrypted message';
  }
}

export async function encryptPocketText(uid: string, plaintext: string): Promise<string> {
  if (!plaintext || isEncryptedCiphertext(plaintext) || !hasWebCrypto()) return plaintext;
  try {
    const material = await ensureUserE2EEIdentity(uid);
    const keySource = material?.pocketKeyB64 ? `vault:${uid}:${material.pocketKeyB64}` : `fallback:${uid}`;
    const key = await deriveDeterministicAesKey(keySource, POCKET_SALT_V1);
    return await encryptWithAesGcm(key, plaintext, PREFIX_POCKET_V1);
  } catch {
    return plaintext;
  }
}

export async function decryptPocketText(uid: string, value: string): Promise<string> {
  if (!value || typeof value !== 'string' || !value.startsWith(PREFIX_POCKET_V1)) {
    return value || '';
  }
  if (!hasWebCrypto()) return 'Encrypted note';
  try {
    const material = await ensureUserE2EEIdentity(uid);
    if (material?.pocketKeyB64) {
      try {
        const vaultKey = await deriveDeterministicAesKey(`vault:${uid}:${material.pocketKeyB64}`, POCKET_SALT_V1);
        return await decryptWithAesGcm(vaultKey, value, PREFIX_POCKET_V1);
      } catch {
        // Fall through to deterministic fallback check
      }
    }
    const fallbackKey = await deriveDeterministicAesKey(`fallback:${uid}`, POCKET_SALT_V1);
    return await decryptWithAesGcm(fallbackKey, value, PREFIX_POCKET_V1);
  } catch {
    return 'Encrypted note';
  }
}

function deriveLocalSealMask(scope: string): Uint8Array {
  const host = typeof window !== 'undefined' ? window.location.origin : 'socialindia';
  const seed = `${host}::SI_SEAL::${scope}`;
  const mask = new Uint8Array(32);
  let acc = 0x9e3779b9;
  for (let i = 0; i < seed.length; i++) {
    acc = Math.imul(acc ^ seed.charCodeAt(i), 0x85ebca6b) >>> 0;
  }
  for (let i = 0; i < 32; i++) {
    acc = Math.imul(acc ^ (i + 17), 0xc2b2ae35) >>> 0;
    mask[i] = (acc >>> ((i % 4) * 8)) & 0xff;
  }
  return mask;
}

/**
 * Synchronously seals localStorage JSON values so inspecting Application > Local Storage
 * does not expose readable plaintext messages, contacts, emails, or config payloads.
 */
export function sealLocalJson(scope: string, data: unknown): string {
  const json = JSON.stringify(data);
  try {
    const bytes = textEncoder.encode(json);
    const mask = deriveLocalSealMask(scope);
    const out = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) {
      out[i] = bytes[i] ^ mask[i % mask.length] ^ ((i * 31) & 0xff);
    }
    return `${PREFIX_LOCAL_SEAL}${bytesToBase64(out)}`;
  } catch {
    return json;
  }
}

export function unsealLocalJson<T>(scope: string, raw: string | null): T | null {
  if (!raw) return null;
  try {
    if (!raw.startsWith(PREFIX_LOCAL_SEAL)) {
      return JSON.parse(raw) as T;
    }
    const bytes = base64ToBytes(raw.slice(PREFIX_LOCAL_SEAL.length));
    const mask = deriveLocalSealMask(scope);
    const plain = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) {
      plain[i] = bytes[i] ^ mask[i % mask.length] ^ ((i * 31) & 0xff);
    }
    return JSON.parse(textDecoder.decode(plain)) as T;
  } catch {
    return null;
  }
}
