const memoryLocalFallback = new Map<string, string>();
const memorySessionFallback = new Map<string, string>();

function getNativeStorage(kind: 'local' | 'session'): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return kind === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

export function safeLocalGet(key: string): string | null {
  try {
    const storage = getNativeStorage('local');
    if (storage) {
      const val = storage.getItem(key);
      if (val !== null) return val;
    }
  } catch {
    // Fallback to in-memory store when Web Storage is restricted
  }
  return memoryLocalFallback.get(key) ?? null;
}

export function safeLocalSet(key: string, value: string): void {
  memoryLocalFallback.set(key, value);
  try {
    const storage = getNativeStorage('local');
    storage?.setItem(key, value);
  } catch {
    // Ignore SecurityError / QuotaExceededError in restricted iframes
  }
}

export function safeLocalRemove(key: string): void {
  memoryLocalFallback.delete(key);
  try {
    const storage = getNativeStorage('local');
    storage?.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

export function safeLocalKeys(): string[] {
  const keys = new Set<string>(memoryLocalFallback.keys());
  try {
    const storage = getNativeStorage('local');
    if (storage) {
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k) keys.add(k);
      }
    }
  } catch {
    // Ignore storage errors
  }
  return Array.from(keys);
}

export function safeSessionGet(key: string): string | null {
  try {
    const storage = getNativeStorage('session');
    if (storage) {
      const val = storage.getItem(key);
      if (val !== null) return val;
    }
  } catch {
    // Fallback to in-memory store when sessionStorage is restricted
  }
  return memorySessionFallback.get(key) ?? null;
}

export function safeSessionSet(key: string, value: string): void {
  memorySessionFallback.set(key, value);
  try {
    const storage = getNativeStorage('session');
    storage?.setItem(key, value);
  } catch {
    // Ignore SecurityError / QuotaExceededError
  }
}

export function safeSessionRemove(key: string): void {
  memorySessionFallback.delete(key);
  try {
    const storage = getNativeStorage('session');
    storage?.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

export function safeSessionClear(): void {
  memorySessionFallback.clear();
  try {
    const storage = getNativeStorage('session');
    storage?.clear();
  } catch {
    // Ignore storage errors
  }
}

export function safeMatchMedia(query: string): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return null;
  }
  try {
    return window.matchMedia(query) || null;
  } catch {
    return null;
  }
}

export function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export async function safeCopyToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback to execCommand below
    }
  }
  if (typeof document === 'undefined' || !document.body) return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
