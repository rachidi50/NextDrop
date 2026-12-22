/* Keeps the app's own files on the phone and shows a clear page when there is no network.
   Data, payments and pages always come from the network, so nothing shown is ever out of date. */
const CACHE = 'nextdrop-v1', OFFLINE = '/offline.html', MAX = 160;

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll([OFFLINE, '/icon-192.png'])).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

async function asset(req) {
  const cache = await caches.open(CACHE), hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    await cache.put(req, res.clone());
    const old = (await cache.keys()).filter((r) => new URL(r.url).pathname.startsWith('/assets/'));
    await Promise.all(old.slice(0, Math.max(0, old.length - MAX)).map((r) => cache.delete(r)));
  }
  return res;
}
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match(OFFLINE)));
  else if (url.pathname.startsWith('/assets/')) e.respondWith(asset(e.request)); // file names change with their content
  else if (url.pathname === '/icon-192.png') e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
});
