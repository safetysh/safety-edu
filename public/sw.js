/* Offline-first Service Worker for safetysh/safety-edu (Zero-External-API Static PWA) */
const RAW_CACHE_VERSION = '__SAFETY_EDU_CACHE_VERSION__';
const CACHE_NAME =
  RAW_CACHE_VERSION.startsWith('__') ? 'safety-edu-pwa-dev' : RAW_CACHE_VERSION;

const CORE_PRECACHE_PATHS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './pwa-icon.svg',
  './pwa-192.png',
  './pwa-512.png',
  './data/meta_summary.json',
  './data/taxonomy_index.json',
  './data/refs_legal.json',
  './data/refs_media_i18n.json',
  './data/db_con.json',
];

const BUILD_PRECACHE_ASSETS = /*__BUILD_ASSETS__*/[];

function offlineFallbackResponse() {
  return new Response('', {
    status: 503,
    statusText: 'Offline - resource unavailable',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

self.addEventListener('install', (event) => {
  const precacheList = [...new Set([...CORE_PRECACHE_PATHS, ...BUILD_PRECACHE_ASSETS])];
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          precacheList.map((rel) =>
            cache.add(new Request(rel, { cache: 'reload' })).catch(() => undefined)
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((oldKey) => caches.delete(oldKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Strictly cache same-origin static assets & public/data JSON only (never intercept external portals)
  if (url.origin !== self.location.origin) return;

  // Navigation requests: network-first with cached app shell fallback
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put('./index.html', copy)).catch(() => {});
          }
          return res;
        })
        .catch(() =>
          caches
            .match('./index.html')
            .then((cached) => cached || caches.match('./') || offlineFallbackResponse())
        )
    );
    return;
  }

  // Static JSON DB (/data/): Network-First so weekly DB updates appear immediately when online,
  // falling back cleanly to cache (or 503 Response, never undefined) when offline.
  if (url.pathname.includes('/data/')) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        fetch(req)
          .then((res) => {
            if (res && res.status === 200) {
              cache.put(req, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => cache.match(req).then((cached) => cached || offlineFallbackResponse()))
      )
    );
    return;
  }

  // Hashed Vite assets & static icons: Cache-First with safe 503 fallback on offline miss
  const isCacheableStatic =
    url.pathname.includes('/assets/') ||
    /\.(?:js|css|json|svg|png|woff2|webmanifest)$/i.test(url.pathname);

  if (!isCacheableStatic) return;

  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req)
          .then((res) => {
            if (res && res.status === 200) {
              cache.put(req, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => offlineFallbackResponse());
      })
    )
  );
});
