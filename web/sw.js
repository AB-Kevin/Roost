// Always uses the newest version when online, and the last saved copy when not.
const CACHE = 'roost';
const FILES = ['./', 'index.html', 'engine.js', 'coach.js', 'server.js', 'version.js', 'online.js', 'manifest.webmanifest', 'fonts/fonts.css',
  'fonts/zilla-slab-latin-600-normal.woff2', 'fonts/zilla-slab-latin-700-normal.woff2',
  'fonts/karla-latin-400-normal.woff2', 'fonts/karla-latin-600-normal.woff2', 'fonts/karla-latin-700-normal.woff2',
  'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const fresh = await fetch(e.request, { cache: 'no-cache' });
      if (fresh.ok) cache.put(e.request, fresh.clone());
      return fresh;
    } catch {
      return (await cache.match(e.request, { ignoreSearch: true })) || Response.error();
    }
  })());
});
