/* Service worker for the Skull King scorer PWA.
 *
 * This is a dedicated single-page site, so the worker owns its whole scope.
 * Strategy:
 *   - navigations  -> network-first, fall back to the cached page when offline
 *   - other GETs   -> stale-while-revalidate (instant from cache, refreshed online)
 * Bump CACHE to force installed clients to refresh after a deploy.
 */
const CACHE = 'skull-king-v4';
const ASSETS = [
  './',
  './index.html',
  './skull_king.webmanifest',
  './skull_king-icon.svg',
  './play.html',
  './styles/theme.css',
  './styles/play.css',
  './js/scoring.js',
  './js/scoreboard.js',
  './js/rng.js',
  './js/deck.js',
  './js/trick.js',
  './js/engine.js',
  './js/bots.js',
  './js/search.js',
  './js/search-client.js',
  './js/bot-worker.js',
  './js/runner.js',
  './js/layout.js',
  './js/view/card-view.js',
  './js/view/table-view.js',
  './js/view/motion.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== self.location.origin) return;

  // Page navigations: try the network, fall back to the cached app shell offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() => caches.match('./index.html', { ignoreSearch: true }))
    );
    return;
  }

  // Everything else: serve from cache immediately, revalidate in the background.
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      const network = fetch(req).then((resp) => {
        if (resp && resp.status === 200 && resp.type === 'basic') {
          const copy = resp.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return resp;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
