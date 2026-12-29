import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  inMemoryPersistence,
  browserPopupRedirectResolver,
  Auth,
} from 'firebase/auth';
import { getFirestore, initializeFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../firebase-applet-config.json';

// Clean up any leftover Firestore multi-tab webstorage state keys that can hit localStorage quota
try {
  if (typeof window !== 'undefined' && window.localStorage) {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith('firestore_online_state_')) {
        localStorage.removeItem(k);
      }
    }
  }
} catch {}

const app = initializeApp(firebaseConfig);
const databaseId = (firebaseConfig as any).firestoreDatabaseId;

let firestoreInstance;
try {
  firestoreInstance = databaseId
    ? initializeFirestore(app, { ignoreUndefinedProperties: true }, databaseId)
    : initializeFirestore(app, { ignoreUndefinedProperties: true });
} catch {
  firestoreInstance = databaseId
    ? getFirestore(app, databaseId)
    : getFirestore(app);
}

export const db = firestoreInstance;

let primaryAuth: Auth;
try {
  primaryAuth = initializeAuth(app, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence, inMemoryPersistence],
    popupRedirectResolver: browserPopupRedirectResolver,
  });
} catch {
  primaryAuth = getAuth(app);
}
export const auth = primaryAuth;
export const storage = getStorage(app);

const vaultAuthCache = new Map<string, Auth>();

/**
 * Returns an isolated Firebase Auth instance scoped to a specific UID.
 * Each named app persists its own Firebase session (refresh + ID tokens)
 * in browser IndexedDB, enabling instant YouTube-style account switching
 * without re-entering passwords or storing credentials in localStorage.
 */
export function getVaultAuth(uid: string): Auth {
  const cached = vaultAuthCache.get(uid);
  if (cached) return cached;

  const appName = `si_vault_${uid}`;
  let vaultApp: FirebaseApp | undefined = getApps().find((a) => a.name === appName);
  if (!vaultApp) {
    vaultApp = initializeApp(firebaseConfig, appName);
  }

  let vaultAuth: Auth;
  try {
    vaultAuth = initializeAuth(vaultApp, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence, inMemoryPersistence],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    vaultAuth = getAuth(vaultApp);
  }

  vaultAuthCache.set(uid, vaultAuth);
  return vaultAuth;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, _path: string | null) {
  const message = error instanceof Error ? error.message : 'Request could not be completed.';
  if (import.meta.env.DEV) {
    console.warn(`Data operation (${operationType}) failed:`, message);
  }
  throw new Error('Request could not be completed. Please try again.');
}
