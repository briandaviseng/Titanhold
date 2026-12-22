// TITANHOLD — install identity. Rasterises the sigil into real PNG icons and
// hands them to the service worker so Chrome builds a proper WebAPK (own
// splash + own task icon) instead of falling back to a Chrome shortcut.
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
  if (!/width=/.test(svg.slice(0, 200))) svg = svg.replace('<svg ', '<svg width="512" height="512" ');
  return svg;
}
function rasterise(svg, size, pad) {
  return new Promise((resolve, reject) => {
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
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
async function buildIcons() {
  const svg = await loadSigil();
  const out = {};
  for (const s of SIZES) out[s.name] = await rasterise(svg, s.size, s.pad);
  return out;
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

export async function initPWA({ onState, onIcons }) {
  let deferred = null, icons = null, worker = null;
  const standalone = matchMedia('(display-mode: standalone)').matches ||
    matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;

  const emit = () => onState?.({
    standalone,
    canInstall: !!deferred,
    iconsReady: !!icons,
    secured: !!worker,
  });

  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; emit(); });
  window.addEventListener('appinstalled', () => { deferred = null; emit(); });

  const regenerate = async () => {
    icons = await buildIcons();
    paintDocumentIcons(icons);
    onIcons?.(icons);
    const target = worker || navigator.serviceWorker?.controller;
    if (target) target.postMessage({ type: 'titanhold:icons', icons });
    emit();
    return icons;
  };

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      await navigator.serviceWorker.ready;
      worker = reg.active || navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        worker = navigator.serviceWorker.controller;
        if (icons && worker) worker.postMessage({ type: 'titanhold:icons', icons });
        emit();
      });
    } catch (_) { /* offline caching unavailable */ }
  }
  try { await regenerate(); } catch (_) { /* sigil not reachable yet */ }
  emit();

  return {
    regenerate,
    get icons() { return icons; },
    async promptInstall() {
      if (!deferred) return 'unavailable';
      deferred.prompt();
      const choice = await deferred.userChoice.catch(() => ({ outcome: 'dismissed' }));
      deferred = null; emit();
      return choice.outcome;
    },
  };
}
