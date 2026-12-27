'use strict';

/* Fluentify service worker.
   Caches the app shell, the kids bank, both game banks, every kid word image
   and the recorded word audio so a second open starts locally and offline.
   Other API calls, /admin and the health checks always go to the network. */

const VERSION = '__APP_VERSION__';
/* The page registers this worker with ?band=kids only for a child account.
   Each band keeps its own cache and its own list of core files, so a child
   never downloads the adult bundle and an adult never downloads the kids
   styles, tools, games, pictures or audio. */
const BAND = (() => {
  try { return new URL(self.location.href).searchParams.get('band') === 'kids' ? 'kids' : 'adult'; }
  catch (e) { return 'adult'; }
})();
const CACHE = 'fluentify-shell-' + BAND + '-' + VERSION;
/* The web app lives at /app while the APK shell lives at /; the page passes
   its base so the offline fallback is its own route, never the website root. */
const APP_BASE = (() => {
  try { return new URL(self.location.href).searchParams.get('base') || ''; }
  catch (e) { return ''; }
})();
const SHELL = APP_BASE || './';
/* Public GET content the worker may keep for offline use. Gated responses
   (grammar, vocabulary, bbc, daily, listen_map) are never cached here. */
const CACHE_API = new Set(['/api/kids', '/api/wordquest', '/api/heroquest', '/api/journeys',
  '/api/path', '/api/reading', '/api/reading_loop', '/api/stories', '/api/books',
  '/api/phrases', '/api/listening', '/api/travel', '/api/level_test', '/api/foxes']);
const EVERY = [
  SHELL,
  "app/page-head.css",
  "app/home.css",
  "app/boot.css",
  "app/page-body.css",
  "app/kids.css",
  "app/premium.css",
  "app/main-core.js",
  "app/cloud.js",
  "app/howler.min.js",
  "app/main-mid.js",
  "app/kids-tools.js",
  "app/crossword.js",
  "app/wordquest.js",
  "app/heroquest.js",
  "app/adults.js",
  "app/kids-account.js",
  "app/boot.js",
  "app/main-late.js",
  "app/premium.js",
  "fonts/inter-latin.woff2",
  "fonts/vazirmatn.woff2",
  "brand/fox-face.png",
  "brand/fox-mark.png",
  "brand/kids-fox.webp",
  "brand/kids-fox-face.webp",
  "brand/kids-fox-bg.webp",
  "api/kids",
  "api/wordquest",
  "api/heroquest",
  "kids/words/apple.webp",
  "kids/words/astronaut.webp",
  "kids/words/bag.webp",
  "kids/words/ball.webp",
  "kids/words/bed.webp",
  "kids/words/big.webp",
  "kids/words/bird.webp",
  "kids/words/book.webp",
  "kids/words/bread.webp",
  "kids/words/brother.webp",
  "kids/words/bus.webp",
  "kids/words/button.webp",
  "kids/words/cake.webp",
  "kids/words/calm.webp",
  "kids/words/cat.webp",
  "kids/words/chair.webp",
  "kids/words/class.webp",
  "kids/words/cloud.webp",
  "kids/words/coat.webp",
  "kids/words/cold.webp",
  "kids/words/computer.webp",
  "kids/words/cousin.webp",
  "kids/words/desk.webp",
  "kids/words/dog.webp",
  "kids/words/door.webp",
  "kids/words/dress.webp",
  "kids/words/ear.webp",
  "kids/words/egg.webp",
  "kids/words/excited.webp",
  "kids/words/eye.webp",
  "kids/words/father.webp",
  "kids/words/fish.webp",
  "kids/words/flower.webp",
  "kids/words/game.webp",
  "kids/words/grandmother.webp",
  "kids/words/grass.webp",
  "kids/words/hand.webp",
  "kids/words/happy.webp",
  "kids/words/hat.webp",
  "kids/words/head.webp",
  "kids/words/horse.webp",
  "kids/words/hospital.webp",
  "kids/words/hot.webp",
  "kids/words/jump.webp",
  "kids/words/kitchen.webp",
  "kids/words/leaf.webp",
  "kids/words/library.webp",
  "kids/words/lonely.webp",
  "kids/words/milk.webp",
  "kids/words/moon.webp",
  "kids/words/mother.webp",
  "kids/words/mountain.webp",
  "kids/words/mouth.webp",
  "kids/words/park.webp",
  "kids/words/pencil.webp",
  "kids/words/phone.webp",
  "kids/words/planet.webp",
  "kids/words/proud.webp",
  "kids/words/rabbit.webp",
  "kids/words/rain.webp",
  "kids/words/rice.webp",
  "kids/words/ride.webp",
  "kids/words/river.webp",
  "kids/words/robot.webp",
  "kids/words/rocket.webp",
  "kids/words/room.webp",
  "kids/words/run.webp",
  "kids/words/sad.webp",
  "kids/words/scared.webp",
  "kids/words/screen.webp",
  "kids/words/shirt.webp",
  "kids/words/shoes.webp",
  "kids/words/shop.webp",
  "kids/words/sister.webp",
  "kids/words/small.webp",
  "kids/words/snow.webp",
  "kids/words/socks.webp",
  "kids/words/spaceship.webp",
  "kids/words/star.webp",
  "kids/words/street.webp",
  "kids/words/sun.webp",
  "kids/words/swim.webp",
  "kids/words/tablet.webp",
  "kids/words/teacher.webp",
  "kids/words/telescope.webp",
  "kids/words/tired.webp",
  "kids/words/tooth.webp",
  "kids/words/tree.webp",
  "kids/words/wind.webp",
  "kids/words/window.webp",
  "kids/audio/apple.mp3",
  "kids/audio/astronaut.mp3",
  "kids/audio/bag.mp3",
  "kids/audio/ball.mp3",
  "kids/audio/bed.mp3",
  "kids/audio/big.mp3",
  "kids/audio/bird.mp3",
  "kids/audio/book.mp3",
  "kids/audio/bread.mp3",
  "kids/audio/brother.mp3",
  "kids/audio/bus.mp3",
  "kids/audio/button.mp3",
  "kids/audio/cake.mp3",
  "kids/audio/calm.mp3",
  "kids/audio/cat.mp3",
  "kids/audio/chair.mp3",
  "kids/audio/class.mp3",
  "kids/audio/cloud.mp3",
  "kids/audio/coat.mp3",
  "kids/audio/cold.mp3",
  "kids/audio/computer.mp3",
  "kids/audio/cousin.mp3",
  "kids/audio/desk.mp3",
  "kids/audio/dog.mp3",
  "kids/audio/door.mp3",
  "kids/audio/dress.mp3",
  "kids/audio/ear.mp3",
  "kids/audio/egg.mp3",
  "kids/audio/excited.mp3",
  "kids/audio/eye.mp3",
  "kids/audio/father.mp3",
  "kids/audio/fish.mp3",
  "kids/audio/flower.mp3",
  "kids/audio/game.mp3",
  "kids/audio/grandmother.mp3",
  "kids/audio/grass.mp3",
  "kids/audio/hand.mp3",
  "kids/audio/happy.mp3",
  "kids/audio/hat.mp3",
  "kids/audio/head.mp3",
  "kids/audio/horse.mp3",
  "kids/audio/hospital.mp3",
  "kids/audio/hot.mp3",
  "kids/audio/jump.mp3",
  "kids/audio/kitchen.mp3",
  "kids/audio/leaf.mp3",
  "kids/audio/library.mp3",
  "kids/audio/lonely.mp3",
  "kids/audio/milk.mp3",
  "kids/audio/moon.mp3",
  "kids/audio/mother.mp3",
  "kids/audio/mountain.mp3",
  "kids/audio/mouth.mp3",
  "kids/audio/park.mp3",
  "kids/audio/pencil.mp3",
  "kids/audio/phone.mp3",
  "kids/audio/planet.mp3",
  "kids/audio/proud.mp3",
  "kids/audio/rabbit.mp3",
  "kids/audio/rain.mp3",
  "kids/audio/rice.mp3",
  "kids/audio/ride.mp3",
  "kids/audio/river.mp3",
  "kids/audio/robot.mp3",
  "kids/audio/rocket.mp3",
  "kids/audio/room.mp3",
  "kids/audio/run.mp3",
  "kids/audio/sad.mp3",
  "kids/audio/scared.mp3",
  "kids/audio/screen.mp3",
  "kids/audio/shirt.mp3",
  "kids/audio/shoes.mp3",
  "kids/audio/shop.mp3",
  "kids/audio/sister.mp3",
  "kids/audio/small.mp3",
  "kids/audio/snow.mp3",
  "kids/audio/socks.mp3",
  "kids/audio/spaceship.mp3",
  "kids/audio/star.mp3",
  "kids/audio/street.mp3",
  "kids/audio/sun.mp3",
  "kids/audio/swim.mp3",
  "kids/audio/tablet.mp3",
  "kids/audio/teacher.mp3",
  "kids/audio/telescope.mp3",
  "kids/audio/tired.mp3",
  "kids/audio/tooth.mp3",
  "kids/audio/tree.mp3",
  "kids/audio/wind.mp3",
  "kids/audio/window.mp3",
  "kids/reading/library-card-1.webp",
  "kids/reading/library-card-2.webp",
  "kids/reading/library-card-3.webp",
  "kids/reading/library-card-4.webp",
  "kids/reading/library-card-5.webp",
  "kids/reading/park-1.webp",
  "kids/reading/park-2.webp",
  "kids/reading/park-3.webp",
  "kids/reading/park-4.webp",
  "kids/reading/rainy-day-1.webp",
  "kids/reading/rainy-day-2.webp",
  "kids/reading/rainy-day-3.webp",
  "kids/reading/rainy-day-4.webp",
  "kids/reading/school-bag-1.webp",
  "kids/reading/school-bag-2.webp",
  "kids/reading/school-bag-3.webp",
  "kids/reading/school-bag-4.webp",
];

const KIDS_ONLY = /^(app\/(kids\.css|kids-tools\.js|kids-account\.js|crossword\.js|wordquest\.js|heroquest\.js)|kids\/|brand\/kids-fox|api\/(kids|wordquest|heroquest)$)/;
const COMMON = EVERY.filter((url) => !KIDS_ONLY.test(url) && url !== 'app/adults.js' && url !== 'app/kids-account.js');
const KIDS = EVERY.filter((url) => KIDS_ONLY.test(url));
const CORE = COMMON.concat(BAND === 'kids' ? KIDS : ['app/adults.js']);

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type !== 'prefetch' || !Array.isArray(data.urls)) return;
  const urls = data.urls.map(String).filter((url) =>
    url.charAt(0) === '/' || url.indexOf('app/') === 0 || url.indexOf('kids/') === 0 ||
    url.indexOf('brand/') === 0 || url.indexOf('fonts/') === 0);
  if (!urls.length) return;
  event.waitUntil(caches.open(CACHE).then((cache) => Promise.all(urls.map((url) =>
    cache.match(url).then((hit) => hit || cache.add(new Request(url, { cache: 'reload' })).catch(() => {}))))));
});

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
  const cacheableApi = CACHE_API.has(url.pathname);
  if ((url.pathname.startsWith('/api/') && !cacheableApi) || url.pathname === '/admin'
      || url.pathname.startsWith('/health/') || url.pathname === '/sw.js') return;

  /* Page opens: try the network, fall back to the cached shell offline. */
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(SHELL, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match(SHELL)))
    );
    return;
  }

  /* Hashed app files (?v=build) never change, so they are always served from
     the cache first. Other static files and public content chunks use cache
     first with a network fallback, and a new response is stored for later. */
  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const cacheable = cacheableApi || !url.pathname.startsWith('/api/');
          if (cacheable) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
          }
        }
        return res;
      });
    })
  );
});
