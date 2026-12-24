const CACHE_PREFIX = 'pecah-warna-';
const CACHE_NAME = `${CACHE_PREFIX}v4`;
const APP_ROOT = new URL('./', self.location).href;
const BUILD_ASSET_MANIFEST_URL = new URL('pwa-assets.json', self.location).href;
const CORE_URLS = [
  APP_ROOT,
  new URL('manifest.webmanifest', self.location).href,
  new URL('icons/icon-192-v2.png', self.location).href,
  new URL('icons/icon-512-v2.png', self.location).href,
  new URL('icons/icon-512-maskable-v2.png', self.location).href,
];

async function getBuildAssetUrls() {
  const response = await fetch(BUILD_ASSET_MANIFEST_URL, { cache: 'no-store' });
  if (!response.ok) throw new Error(`Gagal membaca aset PWA: ${response.status}`);

  const buildManifest = await response.json();
  const paths = new Set();
  for (const entry of Object.values(buildManifest)) {
    if (entry.file) paths.add(entry.file);
    for (const path of [...(entry.css ?? []), ...(entry.assets ?? [])]) paths.add(path);
  }

  return [...paths].map((path) => new URL(path, APP_ROOT).href);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const assetUrls = await getBuildAssetUrls();
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll([...CORE_URLS, ...assetUrls]);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (response.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(request, response.clone());
          }
          return response;
        } catch {
          return (await caches.match(request)) ?? (await caches.match(APP_ROOT));
        }
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cached = await caches.match(request);
      if (cached) return cached;

      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    })(),
  );
});
