// 離線快取：先抓網路新版，沒網路時用快取
const C = 'tdk-1', F = ['./', 'index.html', 'style.css', 'three.min.js', 'raildata.js', 'lines.js', 'sim.js', 'world.js', 'audio.js', 'game.js', 'icon192.png', 'icon512.png', 'manifest.webmanifest'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(F)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('tdk-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => { if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return; e.respondWith(fetch(e.request).then(r => { if (r.ok) { const q = r.clone(); caches.open(C).then(c => c.put(e.request, q)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }))); });
