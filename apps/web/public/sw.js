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

// Notifications (D-059) : affichées même appli fermée ; un toucher ouvre la bonne page.
self.addEventListener('push', e => {
  let p = { title: 'GUIGGOL', body: '', url: '/accueil', tag: 'guiggol' };
  try { p = { ...p, ...e.data.json() }; } catch { /* message vide : on garde le texte par défaut */ }
  if (typeof p.badge === 'number' && self.navigator && 'setAppBadge' in self.navigator) { if (p.badge > 0) self.navigator.setAppBadge(p.badge).catch(() => {}); else self.navigator.clearAppBadge().catch(() => {}); }
  e.waitUntil(self.registration.showNotification(p.title, { body: p.body, tag: p.tag, renotify: true, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', data: { url: p.url }, requireInteraction: !!p.sticky, vibrate: p.sticky ? [200, 100, 200] : undefined }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/accueil', location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if (c.url.startsWith(location.origin) && 'focus' in c) { c.navigate(url).catch(() => undefined); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
