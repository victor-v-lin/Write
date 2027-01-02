/* Write by vLin Labs. (c) 2026 vLin Labs. Raise this whenever a file in ASSETS changes.
   Other vLin Labs apps share this origin, so only caches named write-* are touched. */
const CACHE = 'write-v11';
const SDK_CACHE = 'write-sdk-10.12.2';
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/'; // Same version as in index.html.
const ASSETS = ['./', 'lock.js?v=3', 'privacy.html', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('write-') && k !== CACHE && k !== SDK_CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function cacheFirst(name, request) {
  const cache = await caches.open(name);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) await cache.put(request, res.clone()).catch(() => {});
  return res;
}

// The page comes from the network so updates show right away, but a slow connection never holds it up.
async function page(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match('./');
  const fresh = fetch(request).then(res => { if (res.ok) cache.put('./', res.clone()).catch(() => {}); return res; });
  if (!saved) return fresh;
  return Promise.race([fresh.catch(() => saved), new Promise(r => setTimeout(r, 2500, saved))]);
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  // Keeping the Firebase code lets a signed-in person open Write offline.
  if (e.request.url.startsWith(SDK)) { e.respondWith(cacheFirst(SDK_CACHE, e.request)); return; }
  if (!e.request.url.startsWith(registration.scope)) return;
  if (e.request.mode === 'navigate' && new URL(e.request.url).pathname.endsWith('/privacy.html')) e.respondWith(fetch(e.request).catch(() => caches.match('privacy.html')));
  else if (e.request.mode === 'navigate') e.respondWith(page(e.request));
  else e.respondWith(cacheFirst(CACHE, e.request));
});
