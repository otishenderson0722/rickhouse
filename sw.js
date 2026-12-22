// Lets the app open with no signal. Uses the newest files when online, the saved copy when not.
const CACHE = 'rickhouse-v2';
// The label reader (ocr/) is large, so it is saved the first time it is used.
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'lib.js', 'db.js', 'label.js', 'scan.js', 'manifest.webmanifest',
  'data/releases.json', 'data/top.json', 'data/catalog.json', 'icons/icon-180.png', 'icons/icon-192.png',
  'fonts/barlow-400.woff2', 'fonts/barlow-600.woff2', 'fonts/barlow-condensed-700.woff2'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('rickhouse-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.href.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(e.request, { ignoreSearch: true });
    // The reader never changes, so a saved copy is used as is.
    if (saved && url.pathname.includes('/ocr/')) return saved;
    const fresh = fetch(e.request, { cache: 'no-cache' }).then(async r => {
      if (r.ok) await cache.put(e.request, r.clone());
      return r.ok || !saved ? r : saved;
    });
    if (!saved) return fresh;
    fresh.catch(() => {});
    const slow = new Promise(ok => setTimeout(() => ok(saved), 4000));
    return Promise.race([fresh.catch(() => saved), slow]);
  })());
});
