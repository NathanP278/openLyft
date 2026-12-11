// openLift Vanilla PWA Service Worker (Zero-dependency, Next.js 16 Turbopack compatible)
const CACHE_NAME = 'openlift-v1';

const PRECACHE_ASSETS = [
  '/',
  '/routines',
  '/workout',
  '/stats',
  '/exercises',
  '/settings',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/data/catalog-manifest.json',
];

// Install: precache core shell routes and manifest, then immediately activate
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_ASSETS.map((url) => cache.add(url).catch(() => undefined))
        )
      )
      .then(() => self.skipWaiting())
  );
});

// Activate: remove obsolete caches and claim active clients
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Fetch: same-origin GET strategy routing
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') {
    return;
  }

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  // 1. /api/*, Next.js App Router RSC payloads, and compressed .json.gz archives: Network-only
  //    (IndexedDB persists unpacked catalog & art pack; never duplicate .json.gz or poison RSC in Cache Storage)
  const isRscRequest =
    (event.request.headers && event.request.headers.get('RSC') === '1') ||
    url.searchParams.has('_rsc');
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.endsWith('.json.gz') ||
    isRscRequest
  ) {
    event.respondWith(fetch(event.request));
    return;
  }

  // 2. HTML navigations: Network-first with offline cache fallback (falling back to '/')
  if (event.request.mode === 'navigate') {
    let cacheWrite = Promise.resolve();
    const responsePromise = caches.open(CACHE_NAME).then((cache) =>
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const cloned = networkResponse.clone();
            cacheWrite = cache.put(event.request, cloned).catch(() => undefined);
          }
          return networkResponse;
        })
        .catch(() =>
          cache
            .match(event.request)
            .then((cached) => cached || cache.match('/'))
            .then((fallback) => fallback || Response.error())
        )
    );
    event.respondWith(responsePromise);
    event.waitUntil(responsePromise.then(() => cacheWrite, () => undefined));
    return;
  }

  // 3. Lazy individual exercise art (/art/*.json): Cache-first
  if (url.pathname.startsWith('/art/') && url.pathname.endsWith('.json')) {
    let cacheWrite = Promise.resolve();
    const responsePromise = caches.open(CACHE_NAME).then((cache) =>
      cache.match(event.request).then((cachedResponse) => {
        if (cachedResponse) {
          return cachedResponse;
        }
        return fetch(event.request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              const cloned = networkResponse.clone();
              cacheWrite = cache.put(event.request, cloned).catch(() => undefined);
            }
            return networkResponse;
          })
          .catch(() => Response.error());
      })
    );
    event.respondWith(responsePromise);
    event.waitUntil(responsePromise.then(() => cacheWrite, () => undefined));
    return;
  }

  // 4. All other static assets: Stale-While-Revalidate
  let bgWork = Promise.resolve();
  const responsePromise = caches.open(CACHE_NAME).then((cache) =>
    cache.match(event.request).then((cachedResponse) => {
      let cachePut = Promise.resolve();
      const networkUpdate = fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const cloned = networkResponse.clone();
            cachePut = cache.put(event.request, cloned).catch(() => undefined);
          }
          return networkResponse;
        })
        .catch(() => cachedResponse || Response.error());

      bgWork = networkUpdate.then(() => cachePut, () => undefined);
      return cachedResponse || networkUpdate;
    })
  );
  event.respondWith(responsePromise);
  event.waitUntil(responsePromise.then(() => bgWork, () => undefined));
});
