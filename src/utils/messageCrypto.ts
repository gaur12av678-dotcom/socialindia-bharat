import { deleteField, doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';

const PREFIX_DM_V1 = 'si_e2ee_v1:';
const PREFIX_DM_V2 = 'si_e2ee_v2:';
const PREFIX_GRP_V1 = 'si_grp_v1:';
const PREFIX_GRP_V2 = 'si_grp_v2:';
const PREFIX_POCKET_V1 = 'si_pocket_v1:';
const PREFIX_SELF_WRAP = 'si_self_wrap_v1:';
const PREFIX_LOCAL_SEAL = 'si_sec_v1:';

const IDB_NAME = 'si_privacy_keystore';
const IDB_STORE = 'keys';

const PBKDF2_ITERATIONS = 250_000;
export const E2EE_VAULT_LOCKED_EVENT = 'si-e2ee-vault-locked';

// Legacy domain separation constants (read-only compatibility for historical messages)
const DM_SALT_V1 = 'SI::E2EE::DM::V1::BHARAT';
const GRP_SALT_V1 = 'SI::E2EE::GRP::V1::BHARAT';
const POCKET_SALT_V1 = 'SI::E2EE::POCKET::V1::BHARAT';

export interface UserE2EEKeyMaterial {
  uid: string;
  publicKeyJwk: JsonWebKey;
  privateKeyJwk: JsonWebKey;
  pocketKeyB64: string;
}

export interface WrappedGroupKeyEntry {
  senderUid: string;
  wrappedKey: string;
  updatedAt?: string;
}

export type WrappedGroupKeyMap = Record<string, WrappedGroupKeyEntry>;
export type E2EEBackupStatus = 'missing' | 'unprotected' | 'locked' | 'protected';

const identityMemoryCache = new Map<string, UserE2EEKeyMaterial>();
const identityInflight = new Map<string, Promise<UserE2EEKeyMaterial | null>>();
const derivedKeyCache = new Map<string, CryptoKey>();
const groupSecretMemoryCache = new Map<string, string>();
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
        resolve(res && res.privateKeyJwk && res.publicKeyJwk && res.pocketKeyB64 ? res : null);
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

async function derivePassphraseAesKey(
  passphrase: string,
  saltBytes: Uint8Array,
  iterations = PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  const baseKey = await window.crypto.subtle.importKey(
    'raw',
    toArrayBuffer(textEncoder.encode(passphrase)),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: toArrayBuffer(saltBytes),
      iterations,
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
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

async function importGroupAesKey(groupKeyB64: string): Promise<CryptoKey> {
  const cacheId = `grp_raw:${groupKeyB64}`;
  const cached = derivedKeyCache.get(cacheId);
  if (cached) return cached;

  const rawBytes = base64ToBytes(groupKeyB64);
  if (rawBytes.length !== 32) {
    throw new Error('Invalid group encryption key length');
  }
  const key = await window.crypto.subtle.importKey(
    'raw',
    toArrayBuffer(rawBytes),
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  derivedKeyCache.set(cacheId, key);
  return key;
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
    value.startsWith(PREFIX_GRP_V2) ||
    value.startsWith(PREFIX_GRP_V1) ||
    value.startsWith(PREFIX_POCKET_V1)
  );
}

export function cachePartnerPublicKey(uid: string, jwk?: JsonWebKey | null): void {
  if (!uid || !jwk || !jwk.x || !jwk.y) return;
  publicKeyLookupCache.set(uid, { jwk, expiresAt: Date.now() + 600_000 });
}

export async function getPartnerPublicKey(uid: string, forceRefresh = false): Promise<JsonWebKey | null> {
  if (!uid) return null;
  if (!forceRefresh) {
    const cached = publicKeyLookupCache.get(uid);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.jwk;
    }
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

export function notifyVaultLocked(uid: string): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(E2EE_VAULT_LOCKED_EVENT, { detail: { uid } }));
  }
}

export async function getE2EEBackupStatus(uid: string): Promise<E2EEBackupStatus> {
  if (!uid || !hasWebCrypto()) return 'missing';
  const localMaterial = identityMemoryCache.get(uid) || (await readKeyMaterialFromIdb(uid));
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'e2ee'));
    if (snap.exists()) {
      const data = snap.data() as { isPassphraseProtected?: boolean; encryptedVault?: string };
      if (data.isPassphraseProtected && data.encryptedVault) {
        return localMaterial ? 'protected' : 'locked';
      }
      return localMaterial ? 'unprotected' : 'unprotected';
    }
  } catch {
    // Fallback to local state if offline
  }
  return localMaterial ? 'unprotected' : 'missing';
}

export async function enableE2EEBackupPassphrase(uid: string, passphrase: string): Promise<void> {
  if (!uid || !hasWebCrypto()) {
    throw new Error('Secure encryption is not available on this device.');
  }
  const cleanPassphrase = passphrase.trim();
  if (cleanPassphrase.length < 6) {
    throw new Error('Use at least 6 characters for your encryption passphrase.');
  }

  const material = await ensureUserE2EEIdentity(uid);
  if (!material) {
    throw new Error('Your chat encryption key is locked. Unlock it first.');
  }

  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const wrappingKey = await derivePassphraseAesKey(cleanPassphrase, salt, PBKDF2_ITERATIONS);
  const plaintext = JSON.stringify({
    publicKeyJwk: material.publicKeyJwk,
    privateKeyJwk: material.privateKeyJwk,
    pocketKeyB64: material.pocketKeyB64,
  });

  const encryptedBuf = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    wrappingKey,
    toArrayBuffer(textEncoder.encode(plaintext))
  );

  // Store ONLY the encrypted vault blob in Firestore and delete plaintext private keys
  await setDoc(
    doc(db, 'users', uid, 'private', 'e2ee'),
    {
      encryptedVault: bytesToBase64(new Uint8Array(encryptedBuf)),
      vaultSalt: bytesToBase64(salt),
      vaultIv: bytesToBase64(iv),
      kdf: 'PBKDF2-SHA256',
      iterations: PBKDF2_ITERATIONS,
      isPassphraseProtected: true,
      publicKeyJwk: material.publicKeyJwk,
      privateKeyJwk: deleteField(),
      pocketKeyB64: deleteField(),
      algorithm: 'ECDH-P256+AES-256-GCM+PBKDF2-VAULT',
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );

  await setDoc(doc(db, 'users', uid), { e2eePublicKey: material.publicKeyJwk }, { merge: true }).catch(() => {});
}

export async function unlockE2EEWithPassphrase(uid: string, passphrase: string): Promise<UserE2EEKeyMaterial> {
  if (!uid || !hasWebCrypto()) {
    throw new Error('Secure encryption is not available on this device.');
  }
  const cleanPassphrase = passphrase.trim();
  if (!cleanPassphrase) {
    throw new Error('Enter your encryption passphrase.');
  }

  const snap = await getDoc(doc(db, 'users', uid, 'private', 'e2ee'));
  if (!snap.exists()) {
    throw new Error('No encrypted backup found for this account.');
  }
  const data = snap.data() as {
    encryptedVault?: string;
    vaultSalt?: string;
    vaultIv?: string;
    iterations?: number;
  };
  if (!data.encryptedVault || !data.vaultSalt || !data.vaultIv) {
    throw new Error('Encrypted backup is incomplete.');
  }

  try {
    const salt = base64ToBytes(data.vaultSalt);
    const iv = base64ToBytes(data.vaultIv);
    const cipherBytes = base64ToBytes(data.encryptedVault);
    const iterations = typeof data.iterations === 'number' && data.iterations >= 100_000
      ? data.iterations
      : PBKDF2_ITERATIONS;
    const wrappingKey = await derivePassphraseAesKey(cleanPassphrase, salt, iterations);

    const plainBuf = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      wrappingKey,
      toArrayBuffer(cipherBytes)
    );
    const parsed = JSON.parse(textDecoder.decode(plainBuf)) as Partial<UserE2EEKeyMaterial>;
    if (!parsed.publicKeyJwk || !parsed.privateKeyJwk || !parsed.pocketKeyB64) {
      throw new Error('Malformed vault payload');
    }

    const restored: UserE2EEKeyMaterial = {
      uid,
      publicKeyJwk: parsed.publicKeyJwk,
      privateKeyJwk: parsed.privateKeyJwk,
      pocketKeyB64: parsed.pocketKeyB64,
    };

    identityMemoryCache.set(uid, restored);
    cachePartnerPublicKey(uid, restored.publicKeyJwk);
    await writeKeyMaterialToIdb(restored);
    await setDoc(doc(db, 'users', uid), { e2eePublicKey: restored.publicKeyJwk }, { merge: true }).catch(() => {});
    return restored;
  } catch {
    throw new Error('Incorrect passphrase. Please try again.');
  }
}

export async function removeE2EEBackupPassphrase(uid: string, currentPassphrase: string): Promise<void> {
  const restored = await unlockE2EEWithPassphrase(uid, currentPassphrase);
  await setDoc(
    doc(db, 'users', uid, 'private', 'e2ee'),
    {
      publicKeyJwk: restored.publicKeyJwk,
      privateKeyJwk: restored.privateKeyJwk,
      pocketKeyB64: restored.pocketKeyB64,
      encryptedVault: deleteField(),
      vaultSalt: deleteField(),
      vaultIv: deleteField(),
      kdf: deleteField(),
      iterations: deleteField(),
      isPassphraseProtected: false,
      algorithm: 'ECDH-P256+AES-256-GCM',
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );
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

      // 2. Check user's strictly private Firestore vault (users/{uid}/private/e2ee)
      const privateKeyRef = doc(db, 'users', uid, 'private', 'e2ee');
      try {
        const snap = await getDoc(privateKeyRef);
        if (snap.exists()) {
          const data = snap.data() as Partial<UserE2EEKeyMaterial> & {
            isPassphraseProtected?: boolean;
            encryptedVault?: string;
          };

          // CRITICAL: If user protected their backup with a passphrase, NEVER overwrite it!
          if (data.isPassphraseProtected && data.encryptedVault) {
            if (data.publicKeyJwk) {
              cachePartnerPublicKey(uid, data.publicKeyJwk);
            }
            notifyVaultLocked(uid);
            return null;
          }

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
          isPassphraseProtected: false,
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

/**
 * Encrypts direct messages STRICTLY with ECDH P-256 + HKDF-SHA256 + AES-256-GCM (V2).
 * Never downgrades silently to predictable UID-based V1 or plaintext on send.
 */
export async function encryptDirectText(
  myUid: string,
  partnerUid: string,
  plaintext: string,
  partnerPublicKey?: JsonWebKey | null
): Promise<string> {
  if (!plaintext || isEncryptedCiphertext(plaintext)) {
    return plaintext;
  }
  if (!hasWebCrypto()) {
    throw new Error('Secure end-to-end encryption requires a modern browser.');
  }
  if (myUid && partnerUid && myUid === partnerUid) {
    return encryptPocketText(myUid, plaintext);
  }

  const myMaterial = myUid ? await ensureUserE2EEIdentity(myUid) : null;
  if (!myMaterial?.privateKeyJwk) {
    throw new Error('Your chat encryption key is locked. Please unlock your encrypted backup first.');
  }

  let resolvedPartnerPub = partnerPublicKey?.x && partnerPublicKey?.y
    ? partnerPublicKey
    : (partnerUid ? await getPartnerPublicKey(partnerUid) : null);

  if (!resolvedPartnerPub?.x || !resolvedPartnerPub?.y) {
    resolvedPartnerPub = partnerUid ? await getPartnerPublicKey(partnerUid, true) : null;
  }

  if (!resolvedPartnerPub?.x || !resolvedPartnerPub?.y) {
    throw new Error('Recipient has not initialized end-to-end encryption yet. Ask them to open Messages once.');
  }

  const ecdhAesKey = await deriveEcdhConversationKey(
    myUid,
    partnerUid,
    myMaterial.privateKeyJwk,
    resolvedPartnerPub
  );
  return encryptWithAesGcm(ecdhAesKey, plaintext, PREFIX_DM_V2);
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
        const freshPartnerPub = partnerUid ? await getPartnerPublicKey(partnerUid, true) : null;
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

  // Legacy V1 read-only compatibility so older messages stay readable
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

// ============================================================
// PER-GROUP RANDOM AES-256-GCM KEY MANAGEMENT (si_grp_v2:)
// ============================================================

export function generateRandomGroupKeyB64(): string {
  const bytes = window.crypto.getRandomValues(new Uint8Array(32));
  return bytesToBase64(bytes);
}

export function cacheGroupSecretKey(groupId: string, groupKeyB64?: string | null): void {
  if (!groupId || !groupKeyB64) return;
  groupSecretMemoryCache.set(groupId, groupKeyB64);
}

export function getCachedGroupSecretKey(groupId: string): string | null {
  return groupSecretMemoryCache.get(groupId) || null;
}

export async function wrapGroupKeyForMembers(
  senderUid: string,
  groupKeyB64: string,
  memberUids: string[],
  existingMap?: WrappedGroupKeyMap
): Promise<WrappedGroupKeyMap> {
  const out: WrappedGroupKeyMap = existingMap ? { ...existingMap } : {};
  if (!senderUid || !groupKeyB64 || !hasWebCrypto()) return out;

  const myMaterial = await ensureUserE2EEIdentity(senderUid);
  if (!myMaterial?.privateKeyJwk || !myMaterial?.pocketKeyB64) return out;

  const nowIso = new Date().toISOString();
  const uniqueMembers = [...new Set(memberUids.filter((id) => typeof id === 'string' && id.trim().length > 0))];

  for (const memberUid of uniqueMembers) {
    if (out[memberUid]?.wrappedKey) continue;
    try {
      if (memberUid === senderUid) {
        const selfKey = await deriveDeterministicAesKey(
          `vault:${senderUid}:${myMaterial.pocketKeyB64}`,
          POCKET_SALT_V1
        );
        const wrappedKey = await encryptWithAesGcm(selfKey, groupKeyB64, PREFIX_SELF_WRAP);
        out[memberUid] = { senderUid, wrappedKey, updatedAt: nowIso };
      } else {
        const memberPub = await getPartnerPublicKey(memberUid);
        if (memberPub?.x && memberPub?.y) {
          const ecdhKey = await deriveEcdhConversationKey(
            senderUid,
            memberUid,
            myMaterial.privateKeyJwk,
            memberPub
          );
          const wrappedKey = await encryptWithAesGcm(ecdhKey, groupKeyB64, PREFIX_DM_V2);
          out[memberUid] = { senderUid, wrappedKey, updatedAt: nowIso };
        }
      }
    } catch {
      // Skip member whose key isn't initialized yet; will wrap lazily once available
    }
  }

  return out;
}

export async function unwrapGroupKeyForMember(
  groupId: string,
  myUid: string,
  wrappedMap?: WrappedGroupKeyMap | null
): Promise<string | null> {
  const cached = groupSecretMemoryCache.get(groupId);
  if (cached) return cached;
  if (!myUid || !wrappedMap || !hasWebCrypto()) return null;

  const entry = wrappedMap[myUid];
  if (!entry?.wrappedKey) return null;

  try {
    let secretB64 = '';
    if (entry.wrappedKey.startsWith(PREFIX_SELF_WRAP)) {
      const myMaterial = await ensureUserE2EEIdentity(myUid);
      if (!myMaterial?.pocketKeyB64) return null;
      const selfKey = await deriveDeterministicAesKey(
        `vault:${myUid}:${myMaterial.pocketKeyB64}`,
        POCKET_SALT_V1
      );
      secretB64 = await decryptWithAesGcm(selfKey, entry.wrappedKey, PREFIX_SELF_WRAP);
    } else if (entry.wrappedKey.startsWith(PREFIX_DM_V2) && entry.senderUid) {
      const myMaterial = await ensureUserE2EEIdentity(myUid);
      if (!myMaterial?.privateKeyJwk) return null;
      const senderPub = await getPartnerPublicKey(entry.senderUid);
      if (!senderPub?.x || !senderPub?.y) return null;
      const ecdhKey = await deriveEcdhConversationKey(
        myUid,
        entry.senderUid,
        myMaterial.privateKeyJwk,
        senderPub
      );
      secretB64 = await decryptWithAesGcm(ecdhKey, entry.wrappedKey, PREFIX_DM_V2);
    }
    if (secretB64 && base64ToBytes(secretB64).length === 32) {
      groupSecretMemoryCache.set(groupId, secretB64);
      return secretB64;
    }
  } catch {
    return null;
  }
  return null;
}

export async function encryptGroupText(
  groupId: string,
  plaintext: string,
  groupKeyB64?: string | null
): Promise<string> {
  if (!plaintext || isEncryptedCiphertext(plaintext)) return plaintext;
  if (!hasWebCrypto()) {
    throw new Error('Secure end-to-end encryption requires a modern browser.');
  }
  const resolvedSecret = groupKeyB64 || groupSecretMemoryCache.get(groupId);
  if (!resolvedSecret) {
    throw new Error('Group encryption key is not ready yet. Please wait a moment and retry.');
  }
  const key = await importGroupAesKey(resolvedSecret);
  return encryptWithAesGcm(key, plaintext, PREFIX_GRP_V2);
}

export async function decryptGroupText(
  groupId: string,
  value: string,
  groupKeyB64?: string | null
): Promise<string> {
  if (!value || typeof value !== 'string') return '';

  if (value.startsWith(PREFIX_GRP_V2)) {
    if (!hasWebCrypto()) return 'Encrypted message';
    const resolvedSecret = groupKeyB64 || groupSecretMemoryCache.get(groupId);
    if (!resolvedSecret) return 'Encrypted message';
    try {
      const key = await importGroupAesKey(resolvedSecret);
      return await decryptWithAesGcm(key, value, PREFIX_GRP_V2);
    } catch {
      return 'Encrypted message';
    }
  }

  // Legacy V1 read-only compatibility so older group messages stay readable
  if (value.startsWith(PREFIX_GRP_V1)) {
    if (!hasWebCrypto()) return 'Encrypted message';
    try {
      const key = await deriveDeterministicAesKey(groupId, GRP_SALT_V1);
      return await decryptWithAesGcm(key, value, PREFIX_GRP_V1);
    } catch {
      return 'Encrypted message';
    }
  }

  return value;
}

export async function encryptPocketText(uid: string, plaintext: string): Promise<string> {
  if (!plaintext || isEncryptedCiphertext(plaintext)) return plaintext;
  if (!hasWebCrypto()) {
    throw new Error('Secure encryption requires a modern browser.');
  }
  const material = await ensureUserE2EEIdentity(uid);
  if (!material?.pocketKeyB64) {
    throw new Error('Your encrypted vault is locked. Please unlock it with your passphrase.');
  }
  const key = await deriveDeterministicAesKey(`vault:${uid}:${material.pocketKeyB64}`, POCKET_SALT_V1);
  return encryptWithAesGcm(key, plaintext, PREFIX_POCKET_V1);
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
        // Legacy fallback check strictly for older notes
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
