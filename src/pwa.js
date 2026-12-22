// TITANHOLD — install identity. Raster icons are produced on the main thread
// (guaranteed decodable) and handed to the worker before Chrome audits the
// manifest, so the launch card is Titanhold rather than a Chrome shortcut.
const SIZES = [
  { size: 192, name: 'icon-192.png', pad: 0 },
  { size: 512, name: 'icon-512.png', pad: 0 },
  { size: 512, name: 'icon-maskable-512.png', pad: .1 },
  { size: 180, name: 'apple-touch-icon.png', pad: 0 },
  { size: 32, name: 'favicon-32.png', pad: 0 },
];
async function loadSigil() {
  const res = await fetch('./icons/icon.svg', { cache: 'force-cache' });
  let svg = await res.text();
  if (!/width=/.test(svg.slice(0, 240))) svg = svg.replace('<svg ', '<svg width="512" height="512" ');
  return svg;
}
function rasterise(svg, size, pad) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    const im = new Image();
    im.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = size;
      const g = c.getContext('2d');
      g.fillStyle = '#1a1320'; g.fillRect(0, 0, size, size);
      const inset = size * pad;
      g.drawImage(im, inset, inset, size - inset * 2, size - inset * 2);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/png'));
    };
    im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('sigil raster failed')); };
    im.src = url;
  });
}
function paintDocumentIcons(icons) {
  const set = (rel, href, extra) => {
    let l = document.querySelector(`link[rel="${rel}"]`);
    if (!l) { l = document.createElement('link'); l.rel = rel; document.head.appendChild(l); }
    l.href = href; if (extra) Object.assign(l, extra);
  };
  set('apple-touch-icon', icons['apple-touch-icon.png']);
  set('icon', icons['favicon-32.png'], { type: 'image/png' });
  let ms = document.querySelector('meta[name="msapplication-TileImage"]');
  if (!ms) { ms = document.createElement('meta'); ms.name = 'msapplication-TileImage'; document.head.appendChild(ms); }
  ms.content = icons['icon-192.png'];
}
async function probe(url) {
  try { const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) return { ok: false, why: 'HTTP ' + r.status }; const b = await r.blob(); return { ok: b.size > 200, why: b.size > 200 ? b.size + ' B' : 'empty', type: b.type }; }
  catch (e) { return { ok: false, why: 'unreachable' }; }
}

export async function initPWA({ onState, onIcons, onAudit }) {
  let deferred = null, icons = null, worker = null, reg = null;
  const standalone = matchMedia('(display-mode: standalone)').matches ||
    matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
  let audit = { manifest: null, i192: null, i512: null, mask: null, worker: false, secure: isSecureContext, display: standalone ? 'standalone' : 'browser tab', prompt: false };

  const emit = () => { onState?.({ standalone, canInstall: !!deferred, iconsReady: !!icons, secured: !!worker }); onAudit?.({ ...audit, prompt: !!deferred }); };
  const runAudit = async () => {
    const m = await probe('./manifest.webmanifest');
    audit.manifest = m;
    audit.i192 = await probe('./icons/icon-192.png');
    audit.i512 = await probe('./icons/icon-512.png');
    audit.mask = await probe('./icons/icon-maskable-512.png');
    audit.worker = !!navigator.serviceWorker?.controller;
    emit();
  };

  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; emit(); });
  window.addEventListener('appinstalled', () => { deferred = null; emit(); });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    try {
      reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      await navigator.serviceWorker.ready;
      worker = reg.active || navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        worker = navigator.serviceWorker.controller;
        if (icons && worker) worker.postMessage({ type: 'titanhold:icons', icons });
        emit();
      });
    } catch (_) { /* offline caching unavailable */ }
  }
  const regenerate = async () => {
    const svg = await loadSigil();
    const out = {};
    for (const s of SIZES) out[s.name] = await rasterise(svg, s.size, s.pad);
    icons = out;
    paintDocumentIcons(icons);
    onIcons?.(icons);
    const target = worker || navigator.serviceWorker?.controller;
    if (target) target.postMessage({ type: 'titanhold:icons', icons });
    await new Promise(r => setTimeout(r, 120));
    await runAudit();
    return icons;
  };
  try { await regenerate(); } catch (_) { await runAudit(); }

  return {
    regenerate,
    audit: runAudit,
    get icons() { return icons; },
    async promptInstall() {
      if (!deferred) { await runAudit(); return 'unavailable'; }
      deferred.prompt();
      const choice = await deferred.userChoice.catch(() => ({ outcome: 'dismissed' }));
      deferred = null; emit();
      return choice.outcome;
    },
  };
}
