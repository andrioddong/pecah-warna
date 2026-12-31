const CACHE_PREFIX = 'pecah-warna-';
const APP_CACHE_NAME = `${CACHE_PREFIX}app-v10`;
// Bump this only when CDN package versions or this cache policy changes.
const CDN_CACHE_NAME = `${CACHE_PREFIX}cdn-v1`;
const CDN_ORIGIN = 'https://esm.sh';
const APP_ROOT = new URL('./', self.location).href;
const ACTIVE_CACHE_NAMES = new Set([APP_CACHE_NAME, CDN_CACHE_NAME]);
const PRECACHE_URLS = [
  APP_ROOT,
  new URL('manifest.webmanifest', self.location).href,
  new URL('icons/icon-192-v2.png', self.location).href,
  new URL('icons/icon-512-v2.png', self.location).href,
  new URL('icons/icon-512-maskable-v2.png', self.location).href,
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && !ACTIVE_CACHE_NAMES.has(key))
          .map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin === CDN_ORIGIN && request.destination === 'script') {
    // CDN imports are version-pinned in index.html, so cache-first avoids repeat
    // network round trips and safely keeps the same module bytes for that URL.
    event.respondWith(
      caches.open(CDN_CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;

        const response = await fetch(request);
        if (response.ok && response.type !== 'opaque') {
          event.waitUntil(cache.put(request, response.clone()));
        }
        return response;
      }),
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then(async (response) => {
          if (response.ok) {
            const cacheWrite = caches.open(APP_CACHE_NAME)
              .then((cache) => cache.put(request, response.clone()));
            event.waitUntil(cacheWrite);
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(APP_CACHE_NAME);
          return (await cache.match(request)) ?? (await cache.match(APP_ROOT));
        }),
    );
    return;
  }

  if (url.pathname.includes('/assets/')) {
    event.respondWith(
      caches.open(APP_CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;

        const response = await fetch(request);
        if (response.ok) event.waitUntil(cache.put(request, response.clone()));
        return response;
      }),
    );
    return;
  }

  event.respondWith(
    fetch(request, { cache: 'no-cache' })
      .then(async (response) => {
        if (response.ok) {
          const cacheWrite = caches.open(APP_CACHE_NAME)
            .then((cache) => cache.put(request, response.clone()));
          event.waitUntil(cacheWrite);
        }
        return response;
      })
      .catch(async (error) => {
        const cache = await caches.open(APP_CACHE_NAME);
        const cached = await cache.match(request);
        if (cached) return cached;
        throw error;
      }),
  );
});
