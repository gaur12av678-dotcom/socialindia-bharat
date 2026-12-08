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

// Register offline Service Worker and check for live updates immediately
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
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
}

createRoot(document.getElementById('root')!).render(<App />);
