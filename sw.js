/* TITANHOLD service worker — precache shell, materialise app icons, cache engine. */
const VERSION = 'titanhold-v5.1.0';
const SHELL = ['./', './index.html', './icon.html', './manifest.webmanifest', './icons/icon.svg',
  './src/main.js', './src/pwa.js', './src/balance.js', './src/sim.js', './src/input.js', './src/gfx.js', './src/ui.js', './src/audio.js'];
const ICONS = ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'favicon-32.png'];
const RUNTIME_HOSTS = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

async function materialiseIcons(cache) {
  try {
    const res = await fetch('./icons/icon.svg');
    let svg = await res.text();
    if (!/width=/.test(svg.slice(0, 200))) svg = svg.replace('<svg ', '<svg width="512" height="512" ');
    const bmp = await createImageBitmap(new Blob([svg], { type: 'image/svg+xml' }));
    for (const [size, name, pad] of [[192, 'icon-192.png', 0], [512, 'icon-512.png', 0], [512, 'icon-maskable-512.png', .1], [180, 'apple-touch-icon.png', 0], [32, 'favicon-32.png', 0]]) {
      const c = new OffscreenCanvas(size, size), g = c.getContext('2d');
      g.fillStyle = '#1a1320'; g.fillRect(0, 0, size, size);
      const inset = size * pad;
      g.drawImage(bmp, inset, inset, size - inset * 2, size - inset * 2);
      const blob = await c.convertToBlob({ type: 'image/png' });
      await cache.put('./icons/' + name, new Response(blob, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=31536000' } }));
    }
    bmp.close?.();
  } catch (_) { /* page-side rasterisation will fill these in */ }
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await Promise.allSettled(SHELL.map(u => cache.add(u)));
    await materialiseIcons(cache);
    self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    const old = keys.filter(k => k !== VERSION);
    const fresh = await caches.open(VERSION);
    for (const k of old) {
      const prev = await caches.open(k);
      for (const name of ICONS) {
        const hit = await prev.match('./icons/' + name);
        if (hit && !(await fresh.match('./icons/' + name))) await fresh.put('./icons/' + name, hit.clone());
      }
      await caches.delete(k);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('message', e => {
  const d = e.data;
  if (!d || d.type !== 'titanhold:icons') return;
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    for (const [name, dataUrl] of Object.entries(d.icons || {})) {
      try { const blob = await (await fetch(dataUrl)).blob(); await cache.put('./icons/' + name, new Response(blob, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=31536000' } })); } catch (_) { }
    }
  })());
});
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const same = url.origin === self.location.origin, runtime = RUNTIME_HOSTS.includes(url.hostname);
  if (!same && !runtime) return;
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(VERSION);
      try { const fresh = await fetch(req); cache.put(req, fresh.clone()); return fresh; }
      catch (_) { return (await cache.match(req)) || (await cache.match('./index.html')) || (await cache.match('./')) || Response.error(); }
    })()); return;
  }
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(req);
    const net = fetch(req).then(res => { if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()); return res; }).catch(() => null);
    if (hit) { e.waitUntil?.(net); return hit; }
    const res = await net; return res || Response.error();
  })());
});
