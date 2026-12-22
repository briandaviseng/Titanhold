/* TITANHOLD service worker — keeps the lair opening offline.
   Bump VERSION whenever you ship a new index.html or icon set; older
   "titanhold-*" caches are removed on activate. */
const VERSION = 'v25';
const CACHE = 'titanhold-' + VERSION;
const SHELL = [
  './', './index.html', './manifest.json', './icons.html',
  './icon-192.png', './icon-512.png', './icon-maskable-1024.png', './apple-touch-icon.png',
  './icons/icon.svg',
  './src/main.js', './src/balance.js', './src/sim.js', './src/input.js',
  './src/gfx.js', './src/ui.js', './src/audio.js', './src/pwa.js',
];
// The 3D engine and fonts are cross-origin; cached separately so the lair still opens offline.
const RUNTIME = 'titanhold-runtime-' + VERSION;
const RUNTIME_HOSTS = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];
const NAV_TIMEOUT = 4000;
const PAGE = new URL('./index.html', self.registration.scope).href;
const ICONS = [
  ['icon-192.png', 192, 0], ['icon-512.png', 512, 0],
  ['icon-maskable-1024.png', 1024, .1], ['apple-touch-icon.png', 180, 0],
];
const sleep = ms => new Promise(r => setTimeout(r, ms, null));
const fresh = r => r && r.ok && r.type === 'basic' && !r.redirected;

/* Fallback only: if the committed PNGs are not on the server yet, draw the
   sigil with plain canvas paths so the manifest still resolves real images. */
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
async function ensureIcons(cache) {
  if (typeof OffscreenCanvas === 'undefined') return;
  for (const [name, size, pad] of ICONS) {
    try {
      if (await cache.match('./' + name)) continue;
      const c = new OffscreenCanvas(size, size), g = c.getContext('2d');
      g.fillStyle = '#1a1320'; g.fillRect(0, 0, size, size);
      g.save();
      const inset = size * pad;
      g.translate(inset, inset); g.scale((size - inset * 2) / size, (size - inset * 2) / size);
      drawSigil(g, size);
      g.restore();
      const blob = await c.convertToBlob({ type: 'image/png' });
      await cache.put('./' + name, new Response(blob, { headers: { 'Content-Type': 'image/png', 'X-Titanhold-Icon': 'generated' } }));
    } catch (_) { /* the committed file will answer instead */ }
  }
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await Promise.allSettled(SHELL.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => null)));
    await ensureIcons(c);
    self.skipWaiting();
  })());
});
self.addEventListener('activate', e => e.waitUntil(
  caches.keys()
    .then(ks => Promise.all(ks.filter(k => (k.startsWith('titanhold-') && k !== CACHE && k !== RUNTIME)).map(k => caches.delete(k))))
    .then(() => self.clients.claim())
));
self.addEventListener('message', e => {
  const d = e.data;
  if (!d || d.type !== 'titanhold:icons') return;
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    for (const [name, dataUrl] of Object.entries(d.icons || {})) {
      try { const blob = await (await fetch(dataUrl)).blob(); await c.put('./' + name, new Response(blob, { headers: { 'Content-Type': 'image/png', 'X-Titanhold-Icon': 'generated' } })); } catch (_) { }
    }
  })());
});
self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET' || req.headers.has('range')) return;
  if (u.origin !== location.origin) {
    if (RUNTIME_HOSTS.includes(u.hostname)) e.respondWith(engine(req));
    return;
  }
  e.respondWith(req.mode === 'navigate' ? page(e) : asset(e));
});

async function page(e) {
  const net = fetch(e.request).then(async r => {
    if (fresh(r)) await (await caches.open(CACHE)).put(PAGE, r.clone());
    return r;
  });
  e.waitUntil(net.catch(() => { }));
  const quick = await Promise.race([net.catch(() => null), sleep(NAV_TIMEOUT)]);
  if (quick) return quick;
  return (await caches.match(PAGE)) || net;
}
async function asset(e) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(e.request);
  const net = fetch(e.request).then(async r => {
    if (fresh(r)) await cache.put(e.request, r.clone());
    return r;
  }).catch(() => null);
  if (hit) { e.waitUntil(net); return hit; }
  const r = await net;
  return r || Response.error();
}
async function engine(req) {
  const cache = await caches.open(RUNTIME);
  const hit = await cache.match(req);
  if (hit) return hit;
  try { const r = await fetch(req); if (r && (r.ok || r.type === 'opaque')) cache.put(req, r.clone()); return r; }
  catch (_) { return Response.error(); }
}
