/* TITANHOLD service worker — precache shell, runtime-cache engine & fonts. */
const VERSION = 'titanhold-v2.0.1';
const SHELL = [
  './', './index.html', './manifest.webmanifest',
  './icon-192.png', './icon-512.png', './icons/icon.svg',
  './src/main.js', './src/balance.js', './src/sim.js', './src/input.js',
  './src/gfx.js', './src/ui.js', './src/audio.js',
];
const RUNTIME_HOSTS = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await Promise.allSettled(SHELL.map(u => cache.add(u)));
    self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  const runtime = RUNTIME_HOSTS.includes(url.hostname);
  if (!sameOrigin && !runtime) return;
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(VERSION);
      try { const fresh = await fetch(req); cache.put('./index.html', fresh.clone()); return fresh; }
      catch (_) { return (await cache.match('./index.html')) || (await cache.match('./')) || Response.error(); }
    })());
    return;
  }
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(req);
    const net = fetch(req).then(res => { if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()); return res; }).catch(() => null);
    if (hit) { e.waitUntil?.(net); return hit; }
    const res = await net;
    return res || Response.error();
  })());
});
