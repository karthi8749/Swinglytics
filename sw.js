// Swinglytics Service Worker
const CACHE_NAME = 'swinglytics-v16';
const CDN_CACHE_NAME = 'swinglytics-cdn-v16';
const VALID_CACHES = new Set([CACHE_NAME, CDN_CACHE_NAME]);

const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './app.js',
  './manifest.json',
  './logo.svg',
  './app-icon-192.png',
  './app-icon-512.png'
];

// Live market data, Firebase RTDB, and CORS proxy hosts must never be cached or intercepted
const BYPASS_HOST_PATTERNS = [
  'firebaseio.com',
  'firebasedatabase.app',
  'query1.finance.yahoo.com',
  'query2.finance.yahoo.com',
  'finance.yahoo.com',
  'api.allorigins.win',
  'corsproxy.io',
  'cors-anywhere',
  'thingproxy.freeboard.io'
];

// Allowed CDN hosts cached best-effort for graceful offline degradation
const CDN_HOST_PATTERNS = [
  'cdn.tailwindcss.com',
  'cdn.jsdelivr.net',
  'www.gstatic.com',
  'unpkg.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com'
];

function shouldBypass(url) {
  return BYPASS_HOST_PATTERNS.some((pattern) => url.hostname.includes(pattern));
}

function isAllowedCdn(url) {
  return CDN_HOST_PATTERNS.some((pattern) => url.hostname.includes(pattern));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS_TO_CACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => !VALID_CACHES.has(key)).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') {
    return;
  }

  let url;
  try {
    url = new URL(event.request.url);
  } catch {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return;
  }

  if (shouldBypass(url)) {
    return;
  }

  // Navigation requests: network-first with strict offline fallback to ./index.html
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy)).catch(() => {});
          }
          return networkResponse;
        })
        .catch(() =>
          caches.match(event.request, { ignoreSearch: true }).then((cached) =>
            cached || caches.match('./index.html', { ignoreSearch: true })
          )
        )
    );
    return;
  }

  // Same-origin static assets: stale-while-revalidate (ignoreSearch for ?v=15 / ?pwa=v15)
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(event.request, { ignoreSearch: true }).then((cachedResponse) => {
        const networkPromise = fetch(event.request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
              const copy = networkResponse.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(() => {});
            }
            return networkResponse;
          })
          .catch(() => null);

        if (cachedResponse) {
          event.waitUntil(networkPromise);
          return cachedResponse;
        }

        return networkPromise.then((networkResponse) => networkResponse || Response.error());
      })
    );
    return;
  }

  // Best-effort stale-while-revalidate for CDN scripts, styles, and fonts
  if (isAllowedCdn(url)) {
    event.respondWith(
      caches.match(event.request).then((cachedResponse) => {
        const networkPromise = fetch(event.request)
          .then((networkResponse) => {
            if (networkResponse && (networkResponse.ok || networkResponse.type === 'opaque')) {
              const copy = networkResponse.clone();
              caches.open(CDN_CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(() => {});
            }
            return networkResponse;
          })
          .catch(() => null);

        if (cachedResponse) {
          event.waitUntil(networkPromise);
          return cachedResponse;
        }

        return networkPromise.then((networkResponse) => networkResponse || Response.error());
      })
    );
  }
});
