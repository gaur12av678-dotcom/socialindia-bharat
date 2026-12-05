// SocialIndia Real Offline Service Worker
const VERSION = '1.1.0';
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
  '/manifest.json',
  ...BUILD_ASSETS
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(
        STATIC_ASSETS.map((assetUrl) =>
          cache.add(new Request(assetUrl, { cache: 'reload' })).catch((err) => {
            console.warn('Precache skipped for:', assetUrl, err);
          })
        )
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
          const existing = await cache.match(href);
          if (!existing) {
            await cache.add(href);
          }
        })
      )
    )
  );
});

self.addEventListener('fetch', (event) => {
  // Only handle GET requests
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  // CRITICAL: Cache only same-origin static assets
  const isSameOrigin = url.origin === self.location.origin;

  // Never intercept sitemaps, robots.txt, or search verification files
  const isCrawlerOrVerificationFile =
    url.pathname.endsWith('.xml') ||
    url.pathname === '/robots.txt' ||
    /^\/google[a-z0-9]+\.html$/i.test(url.pathname);

  // CRITICAL: Never cache requests whose URL contains '/users/' responses, firebase auth, or auth state
  const isProtectedPath =
    url.pathname.includes('/users/') ||
    url.origin.includes('firestore.googleapis.com') ||
    url.origin.includes('identitytoolkit.googleapis.com') ||
    url.origin.includes('firebaseio.com') ||
    url.pathname.includes('/api/auth');

  if (!isSameOrigin || isCrawlerOrVerificationFile || isProtectedPath) {
    return;
  }

  // Always bypass HTTP cache for HTML/navigation so updates deploy immediately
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

  const fetchRequest = isHtmlNavigation
    ? new Request(event.request, { cache: 'no-cache' })
    : event.request;

  // Network First, Fallback to Cache for same-origin app shell & navigation
  event.respondWith(
    fetch(fetchRequest)
      .then((networkResponse) => {
        const contentType = networkResponse.headers.get('content-type') || '';
        const isSpaHtmlFallbackForAsset = isScriptOrStyle && contentType.includes('text/html');

        if (
          networkResponse &&
          networkResponse.status === 200 &&
          networkResponse.type === 'basic' &&
          !isSpaHtmlFallbackForAsset
        ) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
        }
        return networkResponse;
      })
      .catch(async () => {
        // When completely offline, serve from cache
        const cachedResponse = await caches.match(event.request, { ignoreSearch: isHtmlNavigation });
        if (cachedResponse) {
          return cachedResponse;
        }

        // SPA fallback for navigations when offline
        if (event.request.mode === 'navigate') {
          const fallback =
            (await caches.match('/index.html', { ignoreSearch: true })) ||
            (await caches.match('/', { ignoreSearch: true }));
          if (fallback) return fallback;
        }

        return new Response('Offline: SocialIndia is running offline. Open Downloads to watch your saved videos.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain' }
        });
      })
  );
});
