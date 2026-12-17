import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { hardenRuntimePrivacy } from './utils/privacyGuard';

hardenRuntimePrivacy();

// Recover automatically if a new deployment invalidated a preloaded JS chunk
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    try {
      const guardKey = 'socialindia_chunk_reload_at';
      const lastReload = Number(sessionStorage.getItem(guardKey) || '0');
      const now = Date.now();
      if (navigator.onLine && (!lastReload || now - lastReload > 15000)) {
        event.preventDefault();
        sessionStorage.setItem(guardKey, String(now));
        window.location.reload();
      }
    } catch {
      // Ignore storage errors
    }
  });
}

function cacheRuntimeShellUrls(registration: ServiceWorkerRegistration) {
  try {
    const worker = registration.active || registration.waiting || registration.installing;
    if (!worker) return;
    const entries = performance
      .getEntriesByType('resource')
      .map((entry) => entry.name)
      .filter((name) => name.startsWith(window.location.origin) && /\.(js|mjs|css|svg|png|json)(\?|$)/i.test(name));
    const urls = ['/', '/index.html', '/downloads', ...entries];
    worker.postMessage({ type: 'CACHE_URLS', urls });
  } catch {
    // Ignore cache warmup failures
  }
}

// Register offline Service Worker in production only; in dev/preview, clear stale SWs so Vite modules load cleanly
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then((registration) => {
        registration.update().catch(() => {});
        cacheRuntimeShellUrls(registration);
        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'activated') {
              cacheRuntimeShellUrls(registration);
            }
          });
        });
        navigator.serviceWorker.ready.then((readyReg) => {
          cacheRuntimeShellUrls(readyReg);
        }).catch(() => {});
      }).catch(() => {
        // Ignore service worker registration errors
      });
    });
  } else {
    void (async () => {
      try {
        const hadController = Boolean(navigator.serviceWorker.controller);
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((reg) => reg.unregister().catch(() => false)));
        if ('caches' in window) {
          const keys = await caches.keys().catch(() => [] as string[]);
          await Promise.all(
            keys
              .filter((k) => k.startsWith('socialindia-shell-'))
              .map((k) => caches.delete(k).catch(() => false))
          );
        }
        if (hadController && !sessionStorage.getItem('socialindia_dev_sw_cleared')) {
          sessionStorage.setItem('socialindia_dev_sw_cleared', '1');
          window.location.reload();
        }
      } catch {
        // Ignore cleanup errors
      }
    })();
  }
}

createRoot(document.getElementById('root')!).render(<App />);
