/* Service worker for the Skull King PWA.
 *
 * This is a dedicated site, so the worker owns its whole scope.
 *
 * Strategy: NETWORK-FIRST for everything same-origin, with the cache as the
 * offline fallback.
 *
 * It used to be stale-while-revalidate for everything but navigations, and that
 * was a bug rather than a tuning choice. The pages and the modules are one
 * program: a navigation fetched fresh HTML from the network while every
 * `import` was answered instantly from the old cache, so the first load after
 * any deploy ran NEW markup against OLD code. That shipped a simulator whose
 * setup offered a "Sea creatures" checkbox to a cached `buildDeck()` that took
 * no arguments and ignored it -- the option looked like it worked and the cards
 * were never dealt.
 *
 * Bumping CACHE does not save that first load: the new worker only activates
 * after the page has already imported the old modules. Serving app code
 * network-first is what actually prevents a mixed-version load.
 *
 * The cost is a network round trip per file when online. These files are small
 * and same-origin, and the offline story is unchanged: a failed fetch falls
 * straight back to the cache.
 */
const CACHE = 'skull-king-v13';
const ASSETS = [
  './',
  './index.html',
  './play.html',
  './skull_king.webmanifest',
  './skull_king-icon.svg',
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
  './js/view/motion.js',
  './js/cues.js',
  './js/history.js',
  './js/view/history-bar.js',
  './js/sync.js',
  './js/config.js',
  './stats.html',
  './js/stats.js',
  './js/view/stats-view.js'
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

  event.respondWith(networkFirst(req));
});

async function networkFirst(req) {
  try {
    const fresh = await fetch(req);
    /* Keep the cache current, so the offline copy is the last thing that worked. */
    if (fresh && fresh.status === 200 && fresh.type === 'basic') {
      const copy = fresh.clone();
      caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
    }
    return fresh;
  } catch (e) {
    const cached = await caches.match(req, { ignoreSearch: true });
    if (cached) return cached;
    /* An uncached page request offline still gets the app shell. */
    if (req.mode === 'navigate') {
      const shell = await caches.match('./index.html', { ignoreSearch: true });
      if (shell) return shell;
    }
    throw e;
  }
}
