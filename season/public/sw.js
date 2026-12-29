const CACHE_NAME = 'tsp-shell-v1';
const DATA_CACHE = 'tsp-data-v1';
const MAX_DATA_ENTRIES = 120;
const LATEST_RE = /(?:^|\/data)\/(?:longrange\/[a-z0-9-]+\/latest\.json|signals\/[^/]+\.json)$/;
const IMMUTABLE_DATA_RE = /(?:^|\/data)\/longrange\/[a-z0-9-]+\/[^/]+\/(?:manifest\.json|points\/\d+_\d+\.i16\.gz)$/;
const PRECACHE_URLS = [
  '/',
  '/manifest.json',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch(() => {})
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_NAME && k !== DATA_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function trimDataCache() {
  try {
    const cache = await caches.open(DATA_CACHE);
    const keys = await cache.keys();
    if (keys.length <= MAX_DATA_ENTRIES) return;
    await Promise.all(keys.slice(0, keys.length - MAX_DATA_ENTRIES).map((k) => cache.delete(k)));
  } catch {
    // ignore quota errors
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (LATEST_RE.test(url.pathname)) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(DATA_CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.open(DATA_CACHE).then((c) => c.match(req)).then((hit) => hit || Response.error())),
    );
    return;
  }

  if (IMMUTABLE_DATA_RE.test(url.pathname)) {
    event.respondWith(
      caches.open(DATA_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req).then((res) => {
            const isHtml = (res.headers.get('Content-Type') || '').includes('text/html');
            if (res.ok && !isHtml) {
              const copy = res.clone();
              cache.put(req, copy).then(trimDataCache).catch(() => {});
            }
            return res;
          });
        }),
      ),
    );
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/data/')) return;

  if (req.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('.html')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match('/'))),
    );
    return;
  }

  if (
    url.pathname.startsWith('/assets/') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.svg') ||
    url.pathname === '/manifest.json'
  ) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          const isHtml = (res.headers.get('Content-Type') || '').includes('text/html');
          if (res.ok && !isHtml) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        });
      }),
    );
  }
});
