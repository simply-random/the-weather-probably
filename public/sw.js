const CACHE_NAME = 'twp-shell-v1';
const DATA_CACHE = 'twp-places-v1';
const MAX_DATA_ENTRIES = 160;
const LATEST_RE = /(?:^|\/data)\/forecast\/[a-z0-9-]+\/latest\.json$/;
const IMMUTABLE_PLACE_RE = /(?:^|\/data)\/forecast\/[a-z0-9-]+\/[^/]+\/(?:manifest\.json|points\/\d+_\d+\.i16\.gz)$/;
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

  // Offline caching for place forecasts (latest.json, manifest.json, points/*.i16.gz) across data hosts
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

  if (IMMUTABLE_PLACE_RE.test(url.pathname)) {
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

  // Only cache same-origin app shell & static assets (never full-grid map tiles or external APIs)
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/data/')) return;

  // Network-first for HTML navigation so fresh deploys load immediately when online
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

  // Cache-first for hashed /assets/* bundles and static icons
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
          // A static host may answer a missing file with the HTML page and status 200; never cache that as an asset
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

// A notification from the server in notify/. Phones stop delivering to apps that receive one and show nothing.
self.addEventListener('push', (event) => {
  let message = {};
  try {
    message = event.data.json();
  } catch {
    // shown without details
  }
  event.waitUntil(
    self.registration.showNotification(message.title || 'The Weather, Probably', {
      body: message.body || '',
      tag: message.tag,
      icon: '/icon-192.png',
      data: { place: message.place },
    }),
  );
});

// Warm the offline cache for saved places when requested by the app
self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'CACHE_PLACES' || !Array.isArray(data.urls)) return;
  const urls = data.urls.filter((u) => typeof u === 'string').slice(0, 60);
  event.waitUntil(
    caches
      .open(DATA_CACHE)
      .then(async (cache) => {
        for (const raw of urls) {
          try {
            const u = new URL(raw, self.location.origin);
            const isLatest = LATEST_RE.test(u.pathname);
            if (!isLatest && !IMMUTABLE_PLACE_RE.test(u.pathname)) continue;
            if (!isLatest && (await cache.match(u.href))) continue;
            const res = await fetch(u.href);
            const isHtml = (res.headers.get('Content-Type') || '').includes('text/html');
            if (res.ok && !isHtml) await cache.put(u.href, res);
          } catch {
            // offline or transient failure: skip
          }
        }
        await trimDataCache();
      })
      .catch(() => {}),
  );
});

// Tapping it opens the app at its place
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const place = event.notification.data && event.notification.data.place;
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((windows) => {
      const open = windows.find((w) => new URL(w.url).pathname === '/');
      if (!open) return self.clients.openWindow(place ? `/#place=${encodeURIComponent(JSON.stringify(place))}` : '/');
      if (place) open.postMessage({ openPlace: place });
      return open.focus();
    }),
  );
});
