'use strict';

/* Fluentify service worker.
   Caches the app shell and static assets so a second open starts locally.
   API calls, /admin and the health checks always go to the network. */

const VERSION = '__APP_VERSION__';
const CACHE = 'fluentify-shell-' + VERSION;
const CORE = [
  './',
  'app/page-head.css',
  'app/home.css',
  'app/boot.css',
  'app/page-body.css',
  'app/premium.css',
  'app/main-core.js',
  'app/cloud.js',
  'app/main-mid.js',
  'app/adults.js',
  'app/boot.js',
  'app/main-late.js',
  'app/premium.js',
  'fonts/inter-latin.woff2',
  'fonts/vazirmatn.woff2',
  'brand/fox-face.png',
  'brand/fox-mark.png',
  'brand/kids-fox.webp',
  'brand/kids-fox-face.webp',
  'brand/kids-fox-bg.webp',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.all(CORE.map((url) =>
        cache.add(new Request(url, { cache: 'reload' })).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith('fluentify-shell-') && key !== CACHE)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/admin'
      || url.pathname.startsWith('/health/') || url.pathname === '/sw.js') return;

  /* Page opens: try the network, fall back to the cached shell offline. */
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put('./', copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match('./')))
    );
    return;
  }

  /* Static files: cache first, then the network; store new files for later. */
  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});
