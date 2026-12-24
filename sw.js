// Appli « Prospection » : la carte se charge toujours en direct (réseau d'abord) ;
// la dernière version reste en réserve pour s'ouvrir même sans réseau.
const CACHE = 'prospection-v10';
const BASE = ['./', './manifest.webmanifest', './icones/icone-192.png', './icones/logo-blanc.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  // Leaflet (version figée sur le CDN) : la copie en réserve suffit
  if (u.hostname === 'cdnjs.cloudflare.com') {
    e.respondWith(caches.match(r).then(x => x || fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then(k => k.put(r, c)); } return res; })));
    return;
  }
  // Sheets, tuiles, géocodage, GPS : toujours en direct, sans passer par ici
  if (u.origin !== location.origin) return;
  // « no-cache » : on redemande toujours au serveur s'il y a du neuf (sinon le navigateur garde l'ancienne page 10 minutes)
  e.respondWith(fetch(r, { cache: 'no-cache' }).then(res => {
    if (res.ok) { const c = res.clone(); caches.open(CACHE).then(k => k.put(r.mode === 'navigate' ? './' : r, c)); }
    return res;
  }).catch(() => caches.match(r.mode === 'navigate' ? './' : r, { ignoreSearch: true })));
});
