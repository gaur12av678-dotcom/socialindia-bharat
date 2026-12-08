const LEGACY_SENSITIVE_STORAGE_KEYS = [
  'CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_UPLOAD_PRESET',
  'si_media_endpoint_id',
  'si_media_profile_id',
];

let privacyHardened = false;

/**
 * Scrubs any legacy plaintext infrastructure or media endpoint keys from Web Storage.
 */
export function scrubSensitiveKeysFromStorage(): void {
  if (typeof window === 'undefined') return;
  for (const key of LEGACY_SENSITIVE_STORAGE_KEYS) {
    try {
      window.localStorage?.removeItem(key);
    } catch {}
    try {
      window.sessionStorage?.removeItem(key);
    } catch {}
  }
}

/**
 * Applies production runtime privacy hardening:
 * - Removes legacy plaintext media/config keys from localStorage/sessionStorage
 * - Suppresses console output in production so DevTools inspection cannot leak traces
 */
export function hardenRuntimePrivacy(): void {
  scrubSensitiveKeysFromStorage();
  if (privacyHardened) return;
  privacyHardened = true;

  if (typeof window === 'undefined') return;

  if (import.meta.env.PROD) {
    const noop = () => {};
    try {
      console.log = noop;
      console.info = noop;
      console.debug = noop;
      console.warn = noop;
      console.error = noop;
      console.table = noop;
      console.dir = noop;
    } catch {
      // Ignore read-only console properties on restricted WebViews
    }
  }
}
