// TITANHOLD — install identity, modelled on the Aegis setup that installs cleanly:
// a root manifest.json, four real PNG files, and a worker that owns the scope.
const FILES = ['icon-192.png', 'icon-512.png', 'icon-maskable-1024.png', 'apple-touch-icon.png'];
const SIZES = [
  { name: 'icon-192.png', size: 192, pad: 0 },
  { name: 'icon-512.png', size: 512, pad: 0 },
  { name: 'icon-maskable-1024.png', size: 1024, pad: .1 },
  { name: 'apple-touch-icon.png', size: 180, pad: 0 },
];
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

async function probe(url) {
  try {
    const r = await fetch(url, { cache: 'no-store' });
    if (!r.ok) return { ok: false, why: 'HTTP ' + r.status };
    const generated = r.headers.get('X-Titanhold-Icon') === 'generated';
    const b = await r.blob();
    if (b.size < 200) return { ok: false, why: 'EMPTY' };
    return { ok: !generated, why: generated ? 'WORKER FALLBACK' : (b.size / 1024).toFixed(0) + ' kB ON SERVER', generated };
  } catch (_) { return { ok: false, why: 'UNREACHABLE' }; }
}
function paintIcons(map) {
  const set = (rel, href, extra) => {
    let l = document.querySelector(`link[rel="${rel}"]`);
    if (!l) { l = document.createElement('link'); l.rel = rel; document.head.appendChild(l); }
    l.href = href; if (extra) Object.assign(l, extra);
  };
  if (map['apple-touch-icon.png']) set('apple-touch-icon', map['apple-touch-icon.png']);
}

export async function initPWA({ onState, onAudit }) {
  let deferred = null, worker = null;
  const standalone = matchMedia('(display-mode: standalone)').matches ||
    matchMedia('(display-mode: minimal-ui)').matches || navigator.standalone === true;

  const emit = audit => onState?.({ standalone, canInstall: !!deferred, ios: isIOS, secured: !!worker });
  const runAudit = async () => {
    const a = {
      manifest: await probe('./manifest.json'),
      i192: await probe('./icon-192.png'),
      i512: await probe('./icon-512.png'),
      mask: await probe('./icon-maskable-1024.png'),
      apple: await probe('./apple-touch-icon.png'),
      worker: !!navigator.serviceWorker?.controller,
      secure: isSecureContext,
      display: standalone ? 'standalone' : 'browser tab',
      prompt: !!deferred, ios: isIOS,
    };
    a.ready = a.manifest.ok && a.i192.ok && a.i512.ok;
    onAudit?.(a); emit(a);
    return a;
  };

  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; runAudit(); });
  window.addEventListener('appinstalled', () => { deferred = null; runAudit(); });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      await navigator.serviceWorker.ready;
      worker = reg.active || navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener('controllerchange', () => { worker = navigator.serviceWorker.controller; runAudit(); });
    } catch (_) { /* offline caching unavailable */ }
  }
  await runAudit();

  return {
    audit: runAudit,
    get canInstall() { return !!deferred; },
    async promptInstall() {
      if (!deferred) { await runAudit(); return 'unavailable'; }
      deferred.prompt();
      const c = await deferred.userChoice.catch(() => ({ outcome: 'dismissed' }));
      deferred = null; await runAudit();
      return c.outcome;
    },
    // Last-resort: hand the worker freshly rasterised icons so this browser can
    // still install before the PNGs are committed to the repo.
    async seedWorkerIcons(draw) {
      const map = {};
      for (const s of SIZES) {
        const c = document.createElement('canvas'); c.width = c.height = s.size;
        draw(c.getContext('2d'), s.size, s.pad);
        map[s.name] = c.toDataURL('image/png');
      }
      paintIcons(map);
      const t = worker || navigator.serviceWorker?.controller;
      if (t) t.postMessage({ type: 'titanhold:icons', icons: map });
      await new Promise(r => setTimeout(r, 160));
      return runAudit();
    },
    files: FILES,
  };
}
