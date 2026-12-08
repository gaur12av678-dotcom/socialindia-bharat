import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { sealLocalJson, unsealLocalJson } from '../utils/messageCrypto';

const LS_KEY = 'socialindia_admin_settings_v1';

export const adminConfigService = {
  // Settings load karo — pehle Firestore, fail ho toh localStorage
  async load(): Promise<Record<string, any>> {
    let local: Record<string, any> = {};
    try {
      local = unsealLocalJson<Record<string, any>>('admin_settings', localStorage.getItem(LS_KEY)) || {};
    } catch { /* ignore */ }

    try {
      const snap = await getDoc(doc(db, 'adminSettings', 'site'));
      if (snap.exists()) {
        const remote = snap.data() as Record<string, any>;
        try { localStorage.setItem(LS_KEY, sealLocalJson('admin_settings', remote)); } catch { /* ignore */ }
        return remote;
      }
    } catch {
      // Use local copy silently
    }
    return local;
  },

  // Settings save karo — localStorage (turant) + Firestore (permanent merge)
  async save(settings: Record<string, any>): Promise<boolean> {
    const updatedAt = new Date().toISOString();
    let merged: Record<string, any> = { ...settings, updatedAt };
    try {
      const existing = unsealLocalJson<Record<string, any>>('admin_settings', localStorage.getItem(LS_KEY)) || {};
      merged = { ...existing, ...settings, updatedAt };
      localStorage.setItem(LS_KEY, sealLocalJson('admin_settings', merged));
    } catch { /* ignore */ }

    try {
      await setDoc(doc(db, 'adminSettings', 'site'), {
        ...settings,
        updatedAt
      }, { merge: true });
      return true;
    } catch {
      return false;
    }
  },
};
