/* Service worker: aplikasi tetap bisa dibuka tanpa sinyal */
const CACHE = 'tumbuh-kembang-v1';
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'growth.js', 'data-who.js', 'data-cdc.js',
  'vendor/chart.umd.js', 'vendor/hammer.min.js', 'vendor/chartjs-plugin-zoom.min.js',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;                       // panggilan API (POST) langsung ke jaringan
  const sameOrigin = url.origin === location.origin;
  const font = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!sameOrigin && !font) return;
  // stale-while-revalidate: tampil instan dari cache, diperbarui diam-diam
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(req, { ignoreSearch: sameOrigin });
    const net = fetch(req).then(r => { if (r && (r.ok || r.type === 'opaque')) c.put(req, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
