// Service Worker de GUIGGOL (B-13) : rend l'appli installable et ouvre l'interface sans réseau.
// Ne met JAMAIS en cache l'API (/api) ni aucune donnée personnelle : seulement les fichiers de l'interface.
const CACHE = 'guiggol-web-v1';
const SHELL = ['/', '/langue', '/inscription', '/connexion', '/accueil', '/profil', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  const isAsset = u.pathname.startsWith('/_next/static/') || u.pathname.startsWith('/icons/');
  if (isAsset) { // fichiers versionnés : le cache d'abord
    e.respondWith(caches.match(e.request).then(m => m || fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; })));
    return;
  }
  if (e.request.mode === 'navigate') { // pages : le réseau d'abord, la copie locale si pas de réseau
    e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(u.pathname, c)); } return r; })
      .catch(() => caches.match(u.pathname).then(m => m || caches.match('/'))));
  }
});
