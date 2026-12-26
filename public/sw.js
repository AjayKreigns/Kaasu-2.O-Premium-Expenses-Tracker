/* Kaasu service worker: lets the app open offline after the first visit.
   Install precaches the whole build (list in precache.json). Navigations go network-first so
   updates arrive; other same-origin files are stale-while-revalidate. Nothing here touches
   IndexedDB: your data never leaves the device. */
const BUILD = '__BUILD_ID__';
const CACHE = 'kaasu-' + BUILD;
const SHELL = ['./', './index.html', './manifest.webmanifest', './logo.png', './icon-192.png', './icon-512.png'];

self.addEventListener('install', event => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      let files = [];
      try {
        const res = await fetch('./precache.json', {cache: 'no-store'});
        files = (await res.json()).files || [];
      } catch (e) {
        /* dev server or offline install: fall back to runtime caching */
      }
      const urls = [...new Set([...SHELL, ...files.map(f => './' + f)])];
      // One failed file must not block the install
      await Promise.all(urls.map(u => cache.add(u).catch(() => undefined)));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(res => {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html', {ignoreVary: true}).then(r => r || caches.match('./', {ignoreVary: true}))),
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE).then(async cache => {
      const cached = await cache.match(req, {ignoreVary: true});
      const network = fetch(req)
        .then(res => {
          if (res.ok) cache.put(req, res.clone());
          return res;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
