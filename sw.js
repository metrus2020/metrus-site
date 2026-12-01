// Metrus: praca bez sieci. Wersję podbija build (20261201123140).
const V = 'metrus-20261201123140';
const SHELL = ['/', '/index.html', '/wycena.js', '/favicon.svg', '/manifest.webmanifest', '/offline.html', '/icons/icon-192.png',
  '/data/meta.json', '/data/flats.json', 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js', 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => Promise.allSettled(SHELL.map(u => c.add(new Request(u, {cache: 'reload'}))))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('metrus-') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
const put = (req, res) => { if (res && (res.ok || res.type === 'opaque')) { const cp = res.clone(); caches.open(V).then(c => c.put(req, cp)); } return res; };
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET') return;
  // kafelki mapy: tylko sieć (za dużo, żeby trzymać)
  if (u.hostname.includes('openfreemap') || u.hostname.includes('google') || u.hostname.includes('geoportal')) return;
  // strony: najpierw sieć, bez sieci kopia albo strona offline
  if (r.mode === 'navigate') {
    e.respondWith(fetch(r).then(res => put(r, res)).catch(() => caches.match(r).then(m => m || caches.match('/offline.html'))));
    return;
  }
  // własne pliki i dane: najpierw sieć (zawsze świeże), bez sieci kopia
  if (u.origin === location.origin) {
    e.respondWith(fetch(r).then(res => put(r, res)).catch(() => caches.match(r, {ignoreSearch: true})));
    return;
  }
  // biblioteka mapy i czcionki (adresy z wersją): kopia, a gdy jej brak, sieć
  if (u.hostname === 'unpkg.com' || u.hostname.includes('fonts.')) {
    e.respondWith(caches.match(r).then(m => m || fetch(r).then(res => put(r, res))));
  }
});
