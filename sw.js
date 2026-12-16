// После правок в файлах увеличь номер версии, иначе телефон покажет старую копию
const PREFIX = 'stack-gym-', CACHE = PREFIX + '11';
const FILES = ['./', './index.html', './style.css', './app.js', './logic.js', './program.js', './media.js', './photos/bench.jpg', './photos/incline.jpg', './photos/pulldown.jpg', './photos/pushdown.jpg', './photos/pecdeck.jpg', './photos/press.jpg', './photos/shoulder.jpg', './manifest.webmanifest', './icons/180.png', './icons/192.png', './icons/512.png'];
self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
