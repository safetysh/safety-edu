/* Offline-first Service Worker for safetysh/safety-edu (Zero-External-API Static PWA) */
const CACHE_NAME = 'safety-edu-pwa-v1';

const CORE_PRECACHE_PATHS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './pwa-icon.svg',
  './pwa-192.png',
  './data/meta_summary.json',
  './data/taxonomy_index.json',
  './data/refs_legal.json',
  './data/refs_media_i18n.json',
  './data/db_con.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          CORE_PRECACHE_PATHS.map((rel) =>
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

  // Navigation requests: network-first with cached app shell fallback for underground/tunnel offline use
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
        .catch(() => caches.match('./index.html').then((cached) => cached || caches.match('./')))
    );
    return;
  }

  // Static JSON shards & Vite hashed assets: Stale-While-Revalidate
  const isCacheableStatic =
    url.pathname.includes('/data/') ||
    url.pathname.includes('/assets/') ||
    /\.(?:js|css|json|svg|png|woff2|webmanifest)$/i.test(url.pathname);

  if (!isCacheableStatic) return;

  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(req).then((cached) => {
        const networkFetch = fetch(req)
          .then((res) => {
            if (res && res.status === 200) {
              cache.put(req, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);

        return cached || networkFetch;
      })
    )
  );
});
