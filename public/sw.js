// PRO MATKA Service Worker — Handles PWA Installability, Static Shell Caching, Web Push & Deep-Link Tap Routing
const SHELL_CACHE = 'pro-matka-shell-v2';
const PRECACHE_ASSETS = [
  '/manifest.json',
  '/assets/aistudio/Gemini_Generated_Image_7ti1rt7ti1rt7ti1_3275778d.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE_ASSETS).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== SHELL_CACHE).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

// Lightweight network-first fetch handler for same-origin static assets (never intercepts /api or streams)
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  if (
    url.pathname.startsWith('/assets/') ||
    url.pathname === '/manifest.json' ||
    url.pathname === '/manifest.webmanifest'
  ) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(req, clone)).catch(() => undefined);
          }
          return res;
        })
        .catch(() => caches.match(req))
    );
  }
});

self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { title: 'PRO MATKA', body: event.data.text() };
  }

  const title = payload.title || 'PRO MATKA';
  const options = {
    body: payload.body || '',
    icon: payload.icon || '/assets/aistudio/Gemini_Generated_Image_7ti1rt7ti1rt7ti1_3275778d.png',
    badge: payload.badge || payload.icon || '/assets/aistudio/Gemini_Generated_Image_7ti1rt7ti1rt7ti1_3275778d.png',
    tag: payload.tag || 'pro-matka-update',
    renotify: false,
    data: {
      url: payload.url || '/',
      title,
      body: payload.body || '',
      eventType: payload.eventType || null,
      marketId: payload.marketId || null,
      resultDisplay: payload.resultDisplay || null,
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetUrl = data.url || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          client.postMessage({
            type: 'PRO_MATKA_NOTIFICATION_NAVIGATE',
            url: targetUrl,
            title: data.title || undefined,
            body: data.body || undefined,
            eventType: data.eventType || undefined,
            marketId: data.marketId || undefined,
            resultDisplay: data.resultDisplay || undefined,
          });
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
