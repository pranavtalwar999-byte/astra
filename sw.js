/* Astra service worker — keeps every game file on the player's device after the first visit.
   Bump VERSION on every build so players get the new files (old caches are deleted). */
const VERSION = 'astra-b36b';
const CORE = ['./', 'index.html', 'camera.js', 'lib/three/three.module.min.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'reload' })))).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;          // fonts etc. use the browser's own cache
  if (req.headers.has('range')) return;                 // audio seeking: let the network answer

  // The page itself: always try the network first so a new build shows up straight away.
  if (req.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('/index.html') || url.pathname.endsWith('/sw.js')) {
    e.respondWith(fetch(req).then(r => {
      if (r.ok) { const cp = r.clone(); caches.open(VERSION).then(c => c.put(req, cp)); }
      return r;
    }).catch(() => caches.match(req).then(r => r || caches.match('index.html'))));
    return;
  }

  // Game assets: from the device if we have them, otherwise download once (checked fresh) and keep.
  e.respondWith(caches.open(VERSION).then(async c => {
    const hit = await c.match(req);
    if (hit) return hit;
    const r = await fetch(req, { cache: 'no-cache' });
    if (r.ok && r.status === 200) c.put(req, r.clone()).catch(() => {});
    return r;
  }));
});
