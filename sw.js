// Service Worker minimal du prototype : rend GUIGGOL installable et ouvre l'interface hors ligne.
// Ne met en cache que les fichiers de l'appli (jamais de données personnelles).
const CACHE = 'guiggol-shell-v1';
const SHELL = ['./', './index.html', './manifest.webmanifest', './assets/brand/guiggol-icon-192.png', './assets/brand/guiggol-icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.includes('/assets/music/')) return; // la musique n'est pas mise en cache
  e.respondWith(fetch(e.request).then(r => { if (r.ok && SHELL.some(p => u.pathname.endsWith(p.replace('./', '/')) || u.pathname === '/')) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; }).catch(() => caches.match(e.request).then(m => m || caches.match('./index.html'))));
});
