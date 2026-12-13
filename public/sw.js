// openLyft Vanilla PWA Service Worker (Zero-dependency, Next.js 16 Turbopack compatible)
const CACHE_NAME = 'openlyft-v1';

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
  '/art/body/male-front.webp',
  '/art/body/male-back.webp',
  '/art/body/female-front.webp',
  '/art/body/female-back.webp',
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

  // 3. Lazy exercise art (/art/*.json) and anatomical body base art (/art/body/*.webp): Cache-first
  if (
    (url.pathname.startsWith('/art/') && url.pathname.endsWith('.json')) ||
    (url.pathname.startsWith('/art/body/') && url.pathname.endsWith('.webp'))
  ) {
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

// Self-hosted Web Push rest timer notification (supports empty wake-up & JSON payloads)
self.addEventListener('push', (event) => {
  let title = 'Rest Complete';
  let body = 'Time for your next set.';
  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed.title === 'string') title = parsed.title;
      if (parsed && typeof parsed.body === 'string') body = parsed.body;
    } catch {
      const text = event.data.text && event.data.text();
      if (text) body = text;
    }
  }
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: 'openlyft-rest-timer',
      renotify: true,
      data: { url: '/workout' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/workout';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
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
