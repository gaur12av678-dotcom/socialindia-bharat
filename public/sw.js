// SocialIndia Real Offline Service Worker
const VERSION = '1.2.2';
const CACHE_NAME = `socialindia-shell-v${VERSION}`;

// Populated automatically during Vite production build with all /assets/*.js & /assets/*.css chunks
const BUILD_ASSETS = [];

const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/downloads',
  '/logo.svg',
  '/socialindia-logo.png',
  '/socialindia-icon.png',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
  '/favicon.ico',
  '/favicon-32x32.png',
  '/favicon-48x48.png',
  '/manifest.json',
  ...BUILD_ASSETS
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      const uniqueAssets = Array.from(new Set(STATIC_ASSETS));
      await Promise.allSettled(
        uniqueAssets.map(async (assetUrl) => {
          try {
            const response = await fetch(assetUrl, {
              cache: 'default',
              credentials: 'same-origin'
            });
            if (response && response.ok) {
              await cache.put(assetUrl, response.clone());
              if (assetUrl === '/index.html') {
                await cache.put('/', response.clone());
              }
            }
          } catch (err) {
            console.warn('Precache skipped for:', assetUrl, err);
          }
        })
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = (event.notification.data && event.notification.data.url) || '/notifications';
  let targetUrl;
  try {
    targetUrl = new URL(rawUrl, self.location.origin).href;
  } catch {
    targetUrl = new URL('/notifications', self.location.origin).href;
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          if ('navigate' in client && client.url !== targetUrl) {
            return client.navigate(targetUrl).then((navigatedClient) => (navigatedClient || client).focus());
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'CACHE_URLS' || !Array.isArray(data.urls)) return;

  const uniqueSameOriginUrls = Array.from(
    new Set(
      data.urls
        .filter((raw) => typeof raw === 'string' && raw.length > 0)
        .map((raw) => {
          try {
            const parsed = new URL(raw, self.location.origin);
            return parsed.origin === self.location.origin ? parsed.href : null;
          } catch {
            return null;
          }
        })
        .filter(Boolean)
    )
  );

  if (uniqueSameOriginUrls.length === 0) return;

  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        uniqueSameOriginUrls.map(async (href) => {
          try {
            const existing = await cache.match(href);
            if (!existing) {
              const res = await fetch(href, { credentials: 'same-origin' });
              if (res && res.ok) {
                await cache.put(href, res);
              }
            }
          } catch {
            // Ignore transient warmup failures
          }
        })
      )
    )
  );
});

self.addEventListener('fetch', (event) => {
  // Only handle GET requests
  if (event.request.method !== 'GET') return;

  let url;
  try {
    url = new URL(event.request.url);
  } catch {
    return;
  }

  // CRITICAL: Cache only same-origin static assets
  const isSameOrigin = url.origin === self.location.origin;

  // Never intercept sitemaps, robots.txt, version manifest, or search verification files
  const isCrawlerOrVerificationFile =
    url.pathname.endsWith('.xml') ||
    url.pathname === '/robots.txt' ||
    url.pathname === '/ads.txt' ||
    url.pathname === '/app-version.json' ||
    /^\/google[a-z0-9]+\.html$/i.test(url.pathname);

  // Never intercept Vite dev/preview paths, source modules, or AI Studio iframe scripts
  const isDevOrFrameworkInternal =
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname.startsWith('/_aistudio') ||
    /\.(ts|tsx|jsx)$/i.test(url.pathname);

  // CRITICAL: Never cache requests whose URL contains '/users/' responses, firebase auth, or auth state
  const isProtectedPath =
    url.pathname.includes('/users/') ||
    url.origin.includes('firestore.googleapis.com') ||
    url.origin.includes('identitytoolkit.googleapis.com') ||
    url.origin.includes('firebaseio.com') ||
    url.pathname.includes('/api/auth');

  if (!isSameOrigin || isCrawlerOrVerificationFile || isDevOrFrameworkInternal || isProtectedPath) {
    return;
  }

  const isHtmlNavigation =
    event.request.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname.endsWith('.html');

  const isScriptOrStyle =
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.mjs') ||
    url.pathname.endsWith('.css') ||
    url.pathname.startsWith('/assets/');

  // Cache-first for hashed immutable build assets (/assets/*) so offline boot & chunk navigation are instant
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(event.request).then((cachedResponse) => {
        if (cachedResponse) {
          return cachedResponse;
        }
        return fetch(event.request)
          .then((networkResponse) => {
            const contentType = networkResponse.headers.get('content-type') || '';
            if (
              networkResponse &&
              networkResponse.status === 200 &&
              networkResponse.type === 'basic' &&
              !contentType.includes('text/html')
            ) {
              const responseToCache = networkResponse.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, responseToCache));
            }
            return networkResponse;
          })
          .catch(() => new Response('', { status: 504, statusText: 'Offline Asset Unavailable' }));
      })
    );
    return;
  }

  // Network First, Fallback to Cache for same-origin app shell & SPA navigations.
  // NOTE: Never pass RequestInit to `new Request(event.request, init)` when `mode === 'navigate'`,
  // because Chromium/WebView throws TypeError synchronously. Fetch `url.href` safely inside respondWith.
  event.respondWith(
    (async () => {
      try {
        const networkResponse = isHtmlNavigation
          ? await fetch(url.href, { cache: 'no-cache', credentials: 'same-origin' })
          : await fetch(event.request);

        const contentType = networkResponse.headers.get('content-type') || '';
        const isSpaHtmlFallbackForAsset = isScriptOrStyle && contentType.includes('text/html');

        if (
          networkResponse &&
          networkResponse.status === 200 &&
          networkResponse.type === 'basic' &&
          !isSpaHtmlFallbackForAsset
        ) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(url.href, networkResponse.clone());
          if (isHtmlNavigation && contentType.includes('text/html')) {
            await cache.put('/index.html', networkResponse.clone());
            await cache.put('/', networkResponse.clone());
          }
        }
        return networkResponse;
      } catch {
        const cachedResponse =
          (await caches.match(url.href, { ignoreSearch: isHtmlNavigation })) ||
          (await caches.match(event.request, { ignoreSearch: isHtmlNavigation }));
        if (cachedResponse) {
          return cachedResponse;
        }

        if (isHtmlNavigation) {
          const fallback =
            (await caches.match('/index.html', { ignoreSearch: true })) ||
            (await caches.match('/', { ignoreSearch: true })) ||
            (await caches.match('/downloads', { ignoreSearch: true }));
          if (fallback) {
            return fallback;
          }
        }

        return new Response('Offline: SocialIndia is running offline. Open Downloads to watch your saved videos.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain' }
        });
      }
    })()
  );
});
