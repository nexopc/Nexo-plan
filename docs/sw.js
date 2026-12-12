/* NEXO PLAN — service worker: guarda la app para que abra sin internet y se actualice sola */
const CACHE = 'nexoplan-2.0-a';
const FILES = [
  './css/app.css',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './index.html',
  './js/agenda.js',
  './js/ahora.js',
  './js/app.js',
  './js/asistente.js',
  './js/atras.js',
  './js/avisos.js',
  './js/boot.js',
  './js/contadores.js',
  './js/desktop.js',
  './js/ejercicio.js',
  './js/firebase-config.js',
  './js/horario.js',
  './js/ia.js',
  './js/mapa.js',
  './js/metas-agencia.js',
  './js/metas-app.js',
  './js/metas-creador.js',
  './js/metas-habitos.js',
  './js/metas-nexo.js',
  './js/metas-video.js',
  './js/nexo-bridge.js',
  './js/proyectos.js',
  './js/nube.js',
  './js/organizador.js',
  './js/sesiones.js',
  './js/sync.js',
  './js/voces.js',
  './manifest.webmanifest',
  './vendor/anthropic/anthropic.js',
  './vendor/leaflet/LICENSE',
  './vendor/leaflet/leaflet.css',
  './vendor/leaflet/leaflet.js',
  './vendor/supabase/supabase.js'
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return; // mapas y plan.json van por internet
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
});

// ---------- Avisos con la app cerrada (Web Push) ----------
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (err) { d = { title: 'NEXO PLAN', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'NEXO PLAN', {
    body: d.body || '', tag: d.tag || 'nexo', renotify: !!d.renotify, icon: './icons/icon-192.png', badge: './icons/icon-192.png',
    data: { id: d.id || '', url: d.url || './' }, vibrate: [120, 60, 120]
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const id = (e.notification.data && e.notification.data.id) || '';
  const url = new URL('./' + (id ? '?aviso=' + encodeURIComponent(id) : ''), self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const c = cs.find((x) => x.url.startsWith(self.registration.scope));
    if (c) { c.postMessage({ aviso: id }); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
