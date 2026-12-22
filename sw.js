/* TITANHOLD service worker.
   Icons are drawn with OffscreenCanvas paths — no SVG decoding in a worker —
   so valid 192/512 PNGs exist before Chrome audits installability. */
const VERSION = 'titanhold-v7.0.0';
const SHELL = ['./', './index.html', './icon.html', './manifest.webmanifest', './icons/icon.svg',
  './src/main.js', './src/pwa.js', './src/balance.js', './src/sim.js', './src/input.js', './src/gfx.js', './src/ui.js', './src/audio.js'];
const ICONS = [['icon-192.png', 192, 0], ['icon-512.png', 512, 0], ['icon-maskable-512.png', 512, .1], ['apple-touch-icon.png', 180, 0], ['favicon-32.png', 32, 0]];
const RUNTIME_HOSTS = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

function drawSigil(g, S) {
  const u = S / 512;
  const bg = g.createRadialGradient(256 * u, 214 * u, 0, 256 * u, 214 * u, 400 * u);
  bg.addColorStop(0, '#4a3550'); bg.addColorStop(.52, '#241a2c'); bg.addColorStop(1, '#0f0b13');
  g.fillStyle = bg; g.fillRect(0, 0, S, S);
  g.strokeStyle = 'rgba(240,230,210,.07)'; g.lineWidth = 2 * u;
  for (const y of [96, 176, 336, 416]) { g.beginPath(); g.moveTo(0, y * u); g.lineTo(S, y * u); g.stroke(); }
  for (const [x, y0, y1] of [[64, 96, 176], [160, 176, 336], [448, 96, 176], [352, 176, 336], [96, 336, 416], [416, 336, 416]]) { g.beginPath(); g.moveTo(x * u, y0 * u); g.lineTo(x * u, y1 * u); g.stroke(); }
  for (const cx of [140, 372]) { const t = g.createRadialGradient(cx * u, 216 * u, 0, cx * u, 216 * u, 34 * u); t.addColorStop(0, 'rgba(255,208,138,.95)'); t.addColorStop(.45, 'rgba(255,154,58,.45)'); t.addColorStop(1, 'rgba(255,90,38,0)'); g.fillStyle = t; g.beginPath(); g.arc(cx * u, 216 * u, 34 * u, 0, 6.2832); g.fill(); }
  const stone = g.createLinearGradient(0, 118 * u, 0, 410 * u); stone.addColorStop(0, '#6a5a62'); stone.addColorStop(1, '#3a2c40');
  g.strokeStyle = stone; g.lineWidth = 26 * u; g.lineCap = 'round';
  g.beginPath(); g.moveTo(140 * u, 410 * u); g.lineTo(140 * u, 232 * u); g.quadraticCurveTo(140 * u, 118 * u, 256 * u, 118 * u); g.quadraticCurveTo(372 * u, 118 * u, 372 * u, 232 * u); g.lineTo(372 * u, 410 * u); g.stroke();
  g.strokeStyle = 'rgba(255,179,71,.35)'; g.lineWidth = 3 * u;
  g.beginPath(); g.moveTo(153 * u, 408 * u); g.lineTo(153 * u, 236 * u); g.quadraticCurveTo(153 * u, 131 * u, 256 * u, 131 * u); g.quadraticCurveTo(359 * u, 131 * u, 359 * u, 236 * u); g.lineTo(359 * u, 408 * u); g.stroke();
  const halo = g.createRadialGradient(256 * u, 292 * u, 0, 256 * u, 292 * u, 122 * u);
  halo.addColorStop(0, 'rgba(255,106,48,.6)'); halo.addColorStop(1, 'rgba(255,106,48,0)');
  g.fillStyle = halo; g.beginPath(); g.ellipse(256 * u, 292 * u, 112 * u, 122 * u, 0, 0, 6.2832); g.fill();
  const face = (pts, c0, c1) => { const gr = g.createLinearGradient(pts[0][0] * u, pts[0][1] * u, pts[2][0] * u, pts[2][1] * u); gr.addColorStop(0, c0); gr.addColorStop(1, c1); g.fillStyle = gr; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0] * u, p[1] * u) : g.moveTo(p[0] * u, p[1] * u)); g.closePath(); g.fill(); g.strokeStyle = 'rgba(42,16,32,.35)'; g.lineWidth = 2 * u; g.stroke(); };
  face([[256, 168], [180, 282], [256, 282]], '#ffeec4', '#ffb347');
  face([[256, 168], [332, 282], [256, 282]], '#ffab4a', '#ff5a26');
  face([[180, 282], [256, 408], [256, 282]], '#e8542c', '#9c2a62');
  face([[332, 282], [256, 408], [256, 282]], '#bc3654', '#74248c');
  g.strokeStyle = 'rgba(255,228,176,.9)'; g.lineWidth = 3 * u; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(256 * u, 168 * u); g.lineTo(332 * u, 282 * u); g.lineTo(256 * u, 408 * u); g.lineTo(180 * u, 282 * u); g.closePath(); g.stroke();
  const core = g.createRadialGradient(256 * u, 282 * u, 0, 256 * u, 282 * u, 34 * u);
  core.addColorStop(0, '#fff8e8'); core.addColorStop(.55, 'rgba(255,194,90,.85)'); core.addColorStop(1, 'rgba(255,179,71,0)');
  g.fillStyle = core; g.beginPath(); g.arc(256 * u, 282 * u, 34 * u, 0, 6.2832); g.fill();
  const dia = (cx, cy, r, fill) => { g.fillStyle = fill; g.beginPath(); g.moveTo(cx * u, (cy - r) * u); g.lineTo((cx + r) * u, cy * u); g.lineTo(cx * u, (cy + r) * u); g.lineTo((cx - r) * u, cy * u); g.closePath(); g.fill(); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.5 * u; g.stroke(); };
  g.strokeStyle = 'rgba(255,210,61,.5)'; g.lineWidth = 3 * u; g.beginPath(); g.moveTo(208 * u, 160 * u); g.lineTo(304 * u, 160 * u); g.stroke();
  dia(208, 160, 11, '#8fe0ff'); dia(256, 150, 15, '#ffd23d'); dia(304, 160, 11, '#ff6a30');
  g.fillStyle = '#ffb347';
  for (const [cx, cy, r] of [[356, 414, 5], [349, 422, 3.5], [331, 428, 5], [306, 432, 3.5], [256, 434, 5], [206, 432, 3.5], [181, 428, 5], [163, 422, 3.5], [156, 414, 5]]) { g.beginPath(); g.arc(cx * u, cy * u, r * u, 0, 6.2832); g.fill(); }
  const vig = g.createRadialGradient(256 * u, 256 * u, 180 * u, 256 * u, 256 * u, 370 * u);
  vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,.5)');
  g.fillStyle = vig; g.fillRect(0, 0, S, S);
}
async function materialiseIcons(cache) {
  if (typeof OffscreenCanvas === 'undefined') return;
  for (const [name, size, pad] of ICONS) {
    try {
      if (await cache.match('./icons/' + name)) continue;
      const c = new OffscreenCanvas(size, size), g = c.getContext('2d');
      g.fillStyle = '#1a1320'; g.fillRect(0, 0, size, size);
      g.save();
      const inset = size * pad;
      g.translate(inset, inset); g.scale((size - inset * 2) / size, (size - inset * 2) / size);
      drawSigil(g, size);
      g.restore();
      const blob = await c.convertToBlob({ type: 'image/png' });
      await cache.put('./icons/' + name, new Response(blob, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=31536000' } }));
    } catch (_) { /* page-side rasterisation fills any gap */ }
  }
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
    const fresh = await caches.open(VERSION);
    for (const k of keys.filter(k => k !== VERSION)) {
      const prev = await caches.open(k);
      for (const [name] of ICONS) {
        const hit = await prev.match('./icons/' + name);
        if (hit && !(await fresh.match('./icons/' + name))) await fresh.put('./icons/' + name, hit.clone());
      }
      await caches.delete(k);
    }
    await materialiseIcons(fresh);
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
    if (hit && url.pathname.includes('/icons/')) return hit;
    const net = fetch(req).then(res => { if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()); return res; }).catch(() => null);
    if (hit) { e.waitUntil?.(net); return hit; }
    const res = await net; return res || Response.error();
  })());
});
