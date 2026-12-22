// ============================================================
// TITANHOLD — HUD, loadout, meta tree, screens, radar, nav.
// ============================================================
import { BAL } from './balance.js';

const $ = id => document.getElementById(id);
const T = (el, v) => { if (el && el.__v !== v) { el.__v = v; el.textContent = v; } };
const W = (el, v) => { if (!el) return; const s = `${(v * 100).toFixed(1)}%`; if (el.__w !== s) { el.__w = s; el.style.transform = `scaleX(${v})`; } };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const pad2 = n => String(n).padStart(2, '0');
const fmtTime = t => `${Math.floor(t / 60)}:${pad2(Math.floor(t % 60))}`;
const TAU2 = Math.PI * 2;

const TOWER_ICONS = {
  pulse: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="5"/><path d="M12 8V3M8 4l4 4 4-4M5 20h14"/></svg>',
  mortar: '<svg viewBox="0 0 24 24"><path d="M4 20h16M7 20l3-9M17 20l-3-9"/><path d="M6 8Q12 1 18 8" stroke-dasharray="2 2"/><circle cx="12" cy="12" r="2.4"/></svg>',
  cryo: '<svg viewBox="0 0 24 24"><path d="M12 2v20M4 6l16 12M4 18L20 6M12 6l-3-2m3 2l3-2M12 18l-3 2m3-2l3 2"/></svg>',
  arc: '<svg viewBox="0 0 24 24"><path d="M13 2L6 13h5l-2 9 8-12h-5z"/></svg>',
  venom: '<svg viewBox="0 0 24 24"><path d="M12 3c4 5 6 8 6 11a6 6 0 01-12 0c0-3 2-6 6-11z"/><path d="M9 14a3 3 0 003 3"/></svg>',
};
const TITAN_ICONS = {
  ember: '<svg viewBox="0 0 24 24"><path d="M12 2c3 4 5 6 5 9a5 5 0 01-10 0c0-3 2-5 5-9z"/><path d="M12 12c1.5 2 2.5 3 2.5 4.5a2.5 2.5 0 01-5 0C9.5 15 10.5 14 12 12z"/></svg>',
  aegis: '<svg viewBox="0 0 24 24"><path d="M12 2l8 3v6c0 5-3.5 8.5-8 11-4.5-2.5-8-6-8-11V5z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg>',
  storm: '<svg viewBox="0 0 24 24"><path d="M13 2L5 13h5l-2 9 9-13h-5z"/><path d="M3 6h3M18 18h3"/></svg>',
};
const CONTROLS = [
  ['Move', 'LS', 'WASD'], ['Look / Aim', 'RS', 'MOUSE'], ['Fire', 'RT', 'LMB'], ['Aim down sights', 'LT', 'RMB'],
  ['Reload · Upgrade', 'X', 'R / X'], ['Jump', 'A', 'SPACE'], ['Sprint (hold)', 'L3', 'SHIFT'], ['Dash (i-frames)', 'B', 'C'],
  ['Titan Ability', 'LB+RB', 'T'], ['Build mode', 'D-UP', 'B'], ['Cycle blueprint', 'LB / RB', 'Q / E / WHEEL'], ['Place tower', 'Y · RT in build', 'F'],
  ['Select blueprint', '—', '1–5'], ['Repair tower', 'D-LEFT', 'G'], ['Salvage (hold)', 'D-RIGHT', 'V hold'],
  ['Launch wave early', 'D-DOWN', 'N'], ['Game speed', 'SELECT', 'P'], ['Controls overlay', 'R3', 'TAB / H'],
  ['Pause / Menu', 'START', 'ESC'], ['Mute audio', '—', 'M'],
];
const SETTINGS_SCHEMA = [
  { g: 'CONTROLLER' },
  { key: 'sensX', label: 'Look sensitivity · H', type: 'range', min: 0.2, max: 2.5, step: 0.05, fmt: v => v.toFixed(2) },
  { key: 'sensY', label: 'Look sensitivity · V', type: 'range', min: 0.2, max: 2.5, step: 0.05, fmt: v => v.toFixed(2) },
  { key: 'deadzone', label: 'Stick deadzone', type: 'range', min: 0.05, max: 0.35, step: 0.01, fmt: v => v.toFixed(2) },
  { key: 'curve', label: 'Response curve', type: 'select', options: [['linear', 'LINEAR'], ['dynamic', 'DYNAMIC'], ['expo', 'EXPO']] },
  { key: 'invertY', label: 'Invert Y axis', type: 'toggle' },
  { key: 'assist', label: 'Aim assist / magnetism', type: 'range', min: 0, max: 1, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
  { key: 'vibration', label: 'Vibration', type: 'toggle' },
  { g: 'VIDEO' },
  { key: 'fov', label: 'Field of view', type: 'range', min: 65, max: 100, step: 1, fmt: v => v + '°' },
  { key: 'quality', label: 'Quality', type: 'select', options: [['low', 'LOW · NO BLOOM'], ['medium', 'MEDIUM'], ['high', 'HIGH']] },
  { key: 'showFps', label: 'Show FPS', type: 'toggle' },
  { g: 'AUDIO' },
  { key: 'master', label: 'Master volume', type: 'range', min: 0, max: 1, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
  { key: 'sfx', label: 'Effects volume', type: 'range', min: 0, max: 1, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
  { key: 'music', label: 'Music volume', type: 'range', min: 0, max: 1, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
];

export function createUI(settings, cb) {
  const ui = {
    overlay: 'title', prevOverlay: null, loadout: { map: 'crucible', titan: 'ember', diff: 'veteran' },
    meta: { shards: 0, nodes: {} }, focusables: [], focusIdx: 0, navRepeat: 0,
    creditsShown: 0, lastPromptSig: '', hmT: 0, fpsN: 0, fpsT: 0, fpsV: 0,
  };
  const hud = $('hud'), prompt = $('prompt'), ch = $('crosshair'), hm = $('hitmarker');
  const screens = { title: $('screen-title'), loadout: $('screen-loadout'), meta: $('screen-meta'), pause: $('screen-pause'), settings: $('screen-settings'), controls: $('screen-controls'), victory: $('screen-victory'), defeat: $('screen-defeat') };
  const radar = $('radar').getContext('2d');
  const coarse = matchMedia('(pointer:coarse)').matches;

  // difficulty cards (loadout)
  const diffRow = $('diff-row');
  for (const [key, d] of Object.entries(BAL.diff)) {
    const b = document.createElement('button');
    b.className = 'diff-card' + (key === ui.loadout.diff ? ' sel' : '');
    b.dataset.diff = key;
    b.innerHTML = `<div class="dn">${d.label}</div><div class="dd">${d.desc}</div><div class="ds">HP ×${d.hp} · BOUNTY ×${d.bounty} · START ${d.start}c</div>`;
    b.addEventListener('click', () => { ui.loadout.diff = key; diffRow.querySelectorAll('.diff-card').forEach(c => c.classList.toggle('sel', c.dataset.diff === key)); cb.onUiSound('uiOk'); });
    diffRow.appendChild(b);
  }
  // map cards
  const mapRow = $('map-row');
  for (const m of BAL.maps) {
    const b = document.createElement('button');
    b.className = 'map-card' + (m.key === ui.loadout.map ? ' sel' : '');
    b.dataset.map = m.key; b.style.setProperty('--mc', m.css);
    b.innerHTML = `<div class="mc-top"><span class="mc-name">${m.name}</span><span class="mc-gates">${m.gatesN} GATES</span></div><div class="mc-desc">${m.desc}</div><div class="mc-swatch"><i style="background:${m.css}"></i><i style="background:#${m.palette.lane.toString(16).padStart(6, '0')}"></i><i style="background:#${m.palette.floor.toString(16).padStart(6, '0')}"></i></div>`;
    b.addEventListener('click', () => { ui.loadout.map = m.key; mapRow.querySelectorAll('.map-card').forEach(c => c.classList.toggle('sel', c.dataset.map === m.key)); cb.onPreview(ui.loadout.map, ui.loadout.titan); cb.onUiSound('uiOk'); });
    mapRow.appendChild(b);
  }
  // titan cards
  const titanRow = $('titan-row');
  for (const t of BAL.titans) {
    const b = document.createElement('button');
    b.className = 'titan-card' + (t.key === ui.loadout.titan ? ' sel' : '');
    b.dataset.titan = t.key; b.style.setProperty('--tc', t.css);
    b.innerHTML = `<div class="tc-icon">${TITAN_ICONS[t.key]}</div><div class="tc-name">${t.name}</div><div class="tc-desc">${t.desc}</div><div class="tc-stats"><span>CORE ${t.coreHp}</span><span class="tc-ab">${t.ability.name}</span></div>`;
    b.addEventListener('click', () => { ui.loadout.titan = t.key; titanRow.querySelectorAll('.titan-card').forEach(c => c.classList.toggle('sel', c.dataset.titan === t.key)); cb.onPreview(ui.loadout.map, ui.loadout.titan); cb.onUiSound('uiOk'); });
    titanRow.appendChild(b);
  }
  // blueprint strip
  const strip = $('bp-strip');
  const bpCards = BAL.towerOrder.map((kind, i) => {
    const d = BAL.towers[kind];
    const c = document.createElement('div');
    c.className = 'bp-card'; c.style.setProperty('--bc', d.css);
    c.title = `${d.name} — ${d.desc}`;
    c.innerHTML = `${TOWER_ICONS[kind]}<div class="nm">${d.short}</div><div class="cs">${d.cost}c</div>`;
    c.addEventListener('click', () => cb.onBpSelect(i));
    strip.appendChild(c);
    return c;
  });
  $('controls-body').innerHTML =
    '<div class="h">GAMEPAD · STANDARD</div><div class="h">KEYBOARD & MOUSE</div>' +
    CONTROLS.map(([label, g, k]) =>
      `<div class="ctl-row"><span>${label}</span><span class="keys"><span class="g">${g}</span></span></div>` +
      `<div class="ctl-row"><span>${label}</span><span class="keys"><span class="g">${k}</span></span></div>`).join('');
  // settings
  const setBody = $('settings-body');
  const setControls = {};
  for (const row of SETTINGS_SCHEMA) {
    if (row.g) { const h = document.createElement('div'); h.className = 'set-group'; h.textContent = row.g; setBody.appendChild(h); continue; }
    const r = document.createElement('div'); r.className = 'set-row';
    const lab = document.createElement('span'); lab.textContent = row.label; r.appendChild(lab);
    let input, val;
    if (row.type === 'range') {
      input = document.createElement('input'); input.type = 'range';
      input.min = row.min; input.max = row.max; input.step = row.step; input.value = settings[row.key];
      val = document.createElement('span'); val.className = 'sv';
      const upd = () => { const v = parseFloat(input.value); val.textContent = row.fmt(v); input.style.setProperty('--val', ((v - row.min) / (row.max - row.min) * 100) + '%'); };
      input.addEventListener('input', () => { upd(); cb.onSetting(row.key, parseFloat(input.value)); });
      upd();
    } else if (row.type === 'select') {
      input = document.createElement('select');
      for (const [v, l] of row.options) { const o = document.createElement('option'); o.value = v; o.textContent = l; input.appendChild(o); }
      input.value = settings[row.key];
      val = document.createElement('span'); val.className = 'sv'; val.textContent = '';
      input.addEventListener('change', () => cb.onSetting(row.key, input.value));
    } else {
      input = document.createElement('button'); input.className = 'toggle';
      const upd = () => { input.classList.toggle('on', !!settings[row.key]); input.textContent = settings[row.key] ? 'ON' : 'OFF'; };
      input.addEventListener('click', () => { cb.onSetting(row.key, !settings[row.key]); upd(); });
      upd();
      val = document.createElement('span'); val.className = 'sv';
      input.__refresh = upd;
    }
    setControls[row.key] = { input, row };
    r.appendChild(input); r.appendChild(val); setBody.appendChild(r);
  }
  ui.refreshSettings = () => { for (const { input, row } of Object.values(setControls)) { if (row.type === 'range') { input.value = settings[row.key]; input.dispatchEvent(new Event('input')); } else if (row.type === 'select') input.value = settings[row.key]; else input.__refresh?.(); } };

  const bind = (id, fn) => $(id).addEventListener('click', fn);
  bind('deploy-btn', () => ui.open('loadout'));
  bind('title-meta', () => ui.open('meta'));
  bind('title-controls', () => ui.open('controls'));
  bind('title-settings', () => ui.open('settings'));
  bind('loadout-back', () => ui.open('title'));
  bind('launch-btn', () => cb.onLaunch());
  bind('meta-back', () => ui.open('title'));
  bind('resume-btn', () => cb.onResume());
  bind('pause-settings', () => ui.open('settings'));
  bind('pause-controls', () => ui.open('controls'));
  bind('pause-restart', () => cb.onRestart());
  bind('pause-quit', () => cb.onQuit());
  bind('settings-back', () => ui.back());
  bind('settings-reset', () => { cb.onResetSettings(); ui.refreshSettings(); });
  bind('controls-back', () => ui.back());
  bind('v-endless', () => cb.onEndless());
  bind('v-restart', () => cb.onRestart());
  bind('v-quit', () => cb.onQuit());
  bind('d-retry', () => cb.onRestart());
  bind('d-quit', () => cb.onQuit());
  bind('speed-btn', () => cb.onSpeed());
  bind('menu-btn', () => cb.onMenu());
  bind('mute-btn', () => cb.onMute());

  ui.setMeta = meta => { ui.meta = meta; ui.renderMeta(); T($('shard-title'), meta.shards); T($('shard-loadout'), meta.shards); };
  ui.renderMeta = () => {
    T($('shard-meta'), ui.meta.shards);
    const body = $('meta-body');
    body.innerHTML = '';
    for (const br of BAL.metaTree) {
      const col = document.createElement('div'); col.className = 'meta-branch'; col.style.setProperty('--mbc', br.css);
      const head = document.createElement('div'); head.className = 'meta-head'; head.textContent = br.name; col.appendChild(head);
      br.nodes.forEach((n, i) => {
        const owned = !!ui.meta.nodes[n.id];
        const reqOk = !n.req || ui.meta.nodes[n.req];
        const afford = ui.meta.shards >= n.cost;
        const state = owned ? 'owned' : reqOk ? (afford ? 'avail' : 'poor') : 'locked';
        const node = document.createElement('button');
        node.className = 'meta-node ' + state;
        node.innerHTML = `<div class="mn-name">${n.name}</div><div class="mn-desc">${n.desc}</div><div class="mn-cost">${owned ? 'OWNED' : n.cost + ' ◆'}</div>`;
        if (i > 0) { const link = document.createElement('div'); link.className = 'meta-link' + (reqOk ? ' on' : ''); col.appendChild(link); }
        if (state === 'avail') node.addEventListener('click', () => cb.onMetaBuy(n.id));
        else node.addEventListener('click', () => cb.onUiSound('error'));
        col.appendChild(node);
      });
      body.appendChild(col);
    }
    ui._collectFocus();
  };
  ui.open = name => {
    if ((ui.overlay === 'pause' || ui.overlay === 'title') && (name === 'settings' || name === 'controls')) ui.prevOverlay = ui.overlay;
    for (const [k, el] of Object.entries(screens)) el.hidden = k !== name;
    ui.overlay = name;
    if (name === 'meta') ui.renderMeta();
    if (name === 'loadout') cb.onPreview(ui.loadout.map, ui.loadout.titan);
    ui._collectFocus();
    cb.onUiSound('uiOk');
  };
  ui._collectFocus = () => {
    const scr = screens[ui.overlay];
    ui.focusables = scr ? [...scr.querySelectorAll('button:not([hidden]),input,select,.diff-card,.map-card,.titan-card,.meta-node')].filter(el => !el.hidden && el.offsetParent !== null) : [];
    ui.focusIdx = 0; ui._focus();
  };
  ui.closeOverlay = () => { for (const el of Object.values(screens)) el.hidden = true; ui.overlay = null; ui.prevOverlay = null; document.querySelectorAll('.focus').forEach(el => el.classList.remove('focus')); };
  ui.back = () => {
    if (ui.overlay === 'settings' || ui.overlay === 'controls') ui.open(ui.prevOverlay || 'title');
    else if (ui.overlay === 'pause') cb.onResume();
    else if (ui.overlay === 'loadout' || ui.overlay === 'meta') ui.open('title');
  };
  ui.openTitle = () => { ui.prevOverlay = null; ui.open('title'); hud.hidden = true; $('touch').classList.remove('on'); };
  ui.openPause = () => { ui.open('pause'); };
  ui.toggleHelp = () => { if (ui.overlay === 'controls') ui.back(); else if (!ui.overlay || ui.overlay === 'pause') ui.open('controls'); };
  ui._focus = () => {
    document.querySelectorAll('.focus').forEach(el => el.classList.remove('focus'));
    const el = ui.focusables[ui.focusIdx];
    if (el) { el.classList.add('focus'); el.scrollIntoView({ block: 'nearest' }); if (el.tagName === 'INPUT' || el.tagName === 'SELECT') el.focus({ preventScroll: true }); }
  };
  ui.nav = (ed, held, dt) => {
    if (!ui.focusables.length) return;
    ui.navRepeat -= dt;
    let dir = 0, horiz = 0;
    if (ed.up) dir = -1; else if (ed.down) dir = 1;
    else if (held.up && ui.navRepeat <= 0) dir = -1; else if (held.down && ui.navRepeat <= 0) dir = 1;
    if (ed.left) horiz = -1; else if (ed.right) horiz = 1;
    else if (held.left && ui.navRepeat <= 0) horiz = -1; else if (held.right && ui.navRepeat <= 0) horiz = 1;
    const active = ui.focusables[ui.focusIdx];
    const isField = active && (active.tagName === 'INPUT' || active.tagName === 'SELECT');
    if (horiz && isField) {
      if (active.tagName === 'INPUT') { const step = parseFloat(active.step) || 1; active.value = clamp(parseFloat(active.value) + horiz * step * 2, parseFloat(active.min), parseFloat(active.max)); active.dispatchEvent(new Event('input')); }
      else { active.selectedIndex = clamp(active.selectedIndex + horiz, 0, active.options.length - 1); active.dispatchEvent(new Event('change')); }
      ui.navRepeat = ui.navRepeat <= -0.2 ? 0.26 : 0.09; cb.onUiSound('uiMove'); return;
    }
    const move = dir || horiz;
    if (move) { ui.focusIdx = (ui.focusIdx + move + ui.focusables.length) % ui.focusables.length; ui.navRepeat = ui.navRepeat <= -0.2 ? 0.3 : 0.13; ui._focus(); cb.onUiSound('uiMove'); }
    if (ed.confirm && active) active.click();
    else if (ed.cancel || ed.escape) ui.back();
  };
  ui.setDevice = d => {
    document.body.classList.toggle('dev-pad', d === 'pad');
    document.body.classList.toggle('dev-kb', d !== 'pad');
    const chip = $('pad-chip'); chip.classList.toggle('on', d === 'pad');
    T(chip, d === 'pad' ? 'GAMEPAD' : 'KEYBOARD');
  };
  ui.setPadStatus = (connected, name) => {
    T($('pad-status-title'), connected ? `GAMEPAD READY · ${name}` : 'GAMEPAD: NOT CONNECTED — PRESS ANY BUTTON');
    $('pad-status-title').style.color = connected ? 'var(--ok)' : '';
    ui.toast(connected ? `GAMEPAD CONNECTED · ${name}` : 'GAMEPAD DISCONNECTED — KEYBOARD FALLBACK ACTIVE', connected ? 'success' : 'warn');
  };
  ui.offlineReady = () => { $('offline-badge').hidden = false; };
  ui.setInstall = fn => { const b = $('install-btn'); b.hidden = false; b.onclick = fn; };
  ui.hideInstall = () => { $('install-btn').hidden = true; };
  ui.setSpeedLabel = s => T($('speed-btn'), '×' + s);
  ui.setMuted = m => { $('mute-on').style.display = m ? 'none' : ''; $('mute-off').style.display = m ? '' : 'none'; $('mute-btn').style.color = m ? 'var(--red)' : ''; };
  ui.fatal = msg => { for (const el of Object.values(screens)) el.hidden = true; hud.hidden = true; $('fatal').hidden = false; T($('fatal-msg'), msg); ui.overlay = 'fatal'; };
  ui.toast = (msg, kind = 'info') => {
    const box = $('toasts');
    while (box.children.length >= 5) box.firstChild.remove();
    const t = document.createElement('div'); t.className = 'toast ' + kind; t.textContent = msg;
    box.appendChild(t); setTimeout(() => t.remove(), 3700);
  };
  ui.killfeed = (text, boss) => {
    const box = $('killfeed');
    while (box.children.length >= 6) box.firstChild.remove();
    const t = document.createElement('div'); t.className = 'kf' + (boss ? ' boss' : ''); t.innerHTML = text;
    box.appendChild(t); setTimeout(() => t.remove(), 3100);
  };
  ui.banner = (kicker, title, sub) => {
    const b = $('banner');
    T($('banner-kicker'), kicker); T($('banner-title'), title); T($('banner-sub'), sub);
    b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
  };
  ui.showHud = () => { hud.hidden = false; ui.creditsShown = 0; ui.lastPromptSig = ''; };
  ui.reset = () => { $('killfeed').innerHTML = ''; $('toasts').innerHTML = ''; $('boss-bar').classList.remove('on'); document.body.classList.remove('hp-low', 'core-low'); };
  ui.result = (kind, sim, shards) => {
    const acc = sim.stats.shots ? Math.round(sim.stats.hits / sim.stats.shots * 100) : 0;
    const rows = [
      [sim.wave, 'WAVES'], [sim.stats.kills, 'KILLS'], [acc + '%', 'ACCURACY'],
      [sim.stats.built, 'TOWERS BUILT'], [sim.stats.earned + 'c', 'EARNED'], [fmtTime(sim.time), 'TIME'],
    ];
    const html = rows.map(([v, k]) => `<div class="stat"><div class="v">${v}</div><div class="k">${k}</div></div>`).join('') +
      `<div class="stat shard-stat"><div class="v">+${shards} ◆</div><div class="k">AETHER SHARDS</div></div>` +
      `<div class="stat" style="grid-column:1/-1"><div class="v" style="color:var(--gold)">${sim.score.toLocaleString()}</div><div class="k">FINAL SCORE</div></div>`;
    $(kind === 'victory' ? 'v-stats' : 'd-stats').innerHTML = html;
    ui.open(kind);
  };
  ui.event = e => {
    switch (e.type) {
      case 'error': ui.toast(e.msg, 'error'); break;
      case 'earlyBonus': ui.toast(`EARLY LAUNCH BONUS +${e.bonus}c`, 'gold'); break;
      case 'waveStart': ui.banner(`WAVE ${pad2(e.wave)}${e.boss ? ' · BOSS' : ''}`, e.label, `${e.total} HOSTILES INBOUND`); break;
      case 'waveClear': ui.banner('WAVE CLEARED', `+${e.bonus}c SALVAGE BONUS`, 'REBUILD · UPGRADE · BREATHE'); ui.toast(`WAVE ${e.wave} CLEARED · +${e.bonus}c`, 'success'); break;
      case 'enemyDeath': ui.killfeed(`<b>+${e.bounty}c</b> ⬡ ${BAL.enemies[e.kind].name}`, e.boss); break;
      case 'enemyHit': hm.classList.remove('on', 'kill'); void hm.offsetWidth; hm.classList.add('on'); if (e.kill) hm.classList.add('kill'); ui.hmT = 0.16; break;
      case 'place': ui.toast(`${BAL.towers[e.kind].name} ONLINE · −${e.cost}c`, 'info'); break;
      case 'upgrade': ui.toast(`TOWER UPGRADED → LV${e.level}`, 'success'); break;
      case 'titanUpgrade': ui.toast(`TITAN EMPOWERED → LV${e.level}`, 'gold'); break;
      case 'titanAbility': ui.toast(`${BAL.titans.find(t => t.key === e.form).ability.name} UNLEASHED`, 'gold'); break;
      case 'repair': ui.toast(`TOWER REPAIRED · −${e.cost}c`, 'success'); break;
      case 'salvage': ui.toast(`SALVAGED · +${e.refund}c`, 'gold'); break;
      case 'towerDown': ui.toast('TOWER DESTROYED', 'error'); break;
      case 'coreHit': { const f = $('core-flash'); f.classList.add('on'); setTimeout(() => f.classList.remove('on'), 120); ui.toast(`CORE HIT · −${e.dmg}`, 'error'); break; }
      case 'shieldHit': ui.toast(`SHIELD ABSORBED ${e.absorbed}`, 'info'); break;
      case 'playerHit': { const f = $('dmg-flash'); f.classList.add('on'); setTimeout(() => f.classList.remove('on'), 90); break; }
      case 'respawn': ui.toast(`REDEPLOYED · SIGNAL TAX −${e.penalty}c`, 'warn'); break;
      case 'prepStart': if (e.first) ui.banner('PREP PHASE', 'FORTIFY THE BASTION', 'BUILD ON HEX PADS · EMPOWER YOUR TITAN AT THE CORE'); break;
      case 'buildMode': ui.toast(e.on ? 'BUILD MODE — RT PLACES, AIM TO SNAP' : 'COMBAT MODE', 'info'); break;
      case 'metaBuy': ui.toast('UPGRADE UNLOCKED', 'success'); break;
    }
  };
  ui.update = (sim, input, dt, mode) => {
    ui.hmT -= dt; if (ui.hmT <= 0) hm.classList.remove('on', 'kill');
    ui.fpsN++; ui.fpsT += dt;
    if (ui.fpsT >= 0.5) { ui.fpsV = Math.round(ui.fpsN / ui.fpsT); ui.fpsN = 0; ui.fpsT = 0; }
    T($('fps'), settings.showFps ? ui.fpsV + ' FPS' : '');
    if (hud.hidden) return;
    const p = sim.player, W2 = BAL.weapon;
    const cf = sim.core.hp / sim.core.max;
    W($('core-fill'), cf); $('core-fill').classList.toggle('low', cf < 0.3);
    T($('core-num'), Math.ceil(sim.core.hp));
    T($('wave-num'), sim.wave); T($('wave-total'), sim.endless ? '∞' : sim.totalWaves);
    T($('enemies-left'), sim.enemies.length + sim.spawnQueue.length);
    document.body.classList.toggle('core-low', cf < 0.3 && sim.state === 'combat');
    document.body.classList.toggle('hp-low', p.hp < 35 && p.deadT <= 0);
    // titan chip
    const tt = sim.titan;
    T($('titan-name'), tt.form.name); T($('titan-lv'), 'LV ' + tt.level);
    const abFrac = tt.stats.abilityCd > 0 ? 1 - clamp(tt.abilityCd / tt.stats.abilityCd, 0, 1) : 1;
    W($('titan-ab-fill'), abFrac);
    $('titan-chip').classList.toggle('ready', tt.abilityCd <= 0);
    T($('titan-ab-state'), tt.abilityCd <= 0 ? 'READY' : Math.ceil(tt.abilityCd) + 's');
    $('titan-shield').style.display = tt.shield > 0 ? '' : 'none';
    if (tt.shield > 0) T($('titan-shield'), 'SHIELD ' + Math.ceil(tt.shield));
    const prep = sim.state === 'prep';
    $('prep-pill').style.display = prep ? '' : 'none';
    $('combat-pill').hidden = prep;
    if (prep) {
      const total = sim.wave === 0 ? BAL.prep.first : BAL.prep.between;
      const frac = clamp(sim.prepLeft / total, 0, 1);
      $('prep-ring-fg').style.strokeDashoffset = String(113 * (1 - frac));
      T($('prep-time'), Math.ceil(sim.prepLeft));
      T($('prep-bonus'), Math.ceil(sim.prepLeft * BAL.economy.earlyPerSec));
      const nw = sim.wave + 1;
      const label = nw <= BAL.waves.length ? BAL.waves[nw - 1].label : 'ENDLESS ' + (nw - 12);
      T($('next-wave'), `W${nw} ${label}`);
    } else { T($('combat-wave'), 'WAVE ' + sim.wave); T($('combat-label'), sim.waveLabel); }
    $('t-wave').classList.toggle('on', prep && coarse);
    const boss = sim.enemies.find(e => e.def.boss);
    $('boss-bar').classList.toggle('on', !!boss);
    if (boss) { W($('boss-fill'), boss.hp / boss.maxHp); T($('boss-name'), boss.def.name); }
    ui.creditsShown += (sim.credits - ui.creditsShown) * Math.min(1, dt * 12);
    if (Math.abs(sim.credits - ui.creditsShown) < 1) ui.creditsShown = sim.credits;
    const cv = $('credits-val'), shown = Math.round(ui.creditsShown);
    if (cv.__v !== shown) { cv.__v = shown; cv.textContent = shown; cv.classList.remove('pop'); void cv.offsetWidth; cv.classList.add('pop'); }
    T($('score-val'), sim.score.toLocaleString());
    W($('hp-fill'), p.hp / p.maxHp); $('hp-fill').classList.toggle('low', p.hp < 35);
    T($('hp-num'), Math.ceil(p.hp));
    W($('dash-fill'), 1 - clamp(p.dashCd / (BAL.player.dashCd * sim.mb.dashCd), 0, 1));
    $('sprint-ind').classList.toggle('on', p.sprinting);
    $('downed').hidden = p.deadT <= 0;
    if (p.deadT > 0) T($('downed-count'), Math.ceil(p.deadT));
    const mag = $('ammo-mag');
    const magTxt = String(p.ammo);
    if (mag.__v !== magTxt) { mag.__v = magTxt; mag.innerHTML = `${magTxt} <small>/ ∞</small>`; }
    mag.classList.toggle('low', p.ammo <= 6 && !p.reloading);
    $('reload-bar').classList.toggle('on', p.reloading);
    if (p.reloading) W($('reload-fill'), clamp(p.reloadT / W2.reload, 0, 1));
    bpCards.forEach((c, i) => { c.classList.toggle('sel', i === sim.bpIndex); c.classList.toggle('poor', sim.credits < BAL.towers[BAL.towerOrder[i]].cost); });
    $('build-banner').classList.toggle('on', sim.buildMode);
    const spread = (W2.spread + p.bloom) * (1 - (1 - W2.adsSpreadMul) * p.ads);
    ch.style.setProperty('--gap', (5 + spread * 620) + 'px');
    ch.classList.toggle('build', sim.buildMode);
    ch.classList.toggle('ads', p.ads > 0.6);
    ch.style.opacity = p.deadT > 0 || (sim.buildMode && sim.ghost.pad < 0) ? 0.35 : 1;
    ui.updatePrompt(sim);
    ui.drawRadar(sim);
    $('touch').classList.toggle('on', coarse && mode === 'play' && !ui.overlay && p.deadT <= 0);
  };
  ui.updatePrompt = sim => {
    const focus = sim.towers.find(t => t.id === sim.focusId);
    const g = sim.ghost;
    let sig = '', html = '';
    if (focus) {
      const upCost = focus.level < 3 ? focus.def.upg[focus.level - 1].cost : 0;
      const missing = focus.maxHp - focus.hp;
      const repCost = Math.ceil(missing * BAL.economy.repairPerHp);
      const refund = Math.floor(focus.invested * BAL.economy.salvage);
      sig = `t${focus.id}|${focus.level}|${Math.round(focus.hp)}|${sim.credits >= upCost}|${sim.credits >= repCost}|${Math.round(sim.salvageHold * 10)}`;
      if (sig !== ui.lastPromptSig) {
        const hpFrac = focus.hp / focus.maxHp;
        html = `<div class="p-title"><span style="color:${focus.def.css}">${focus.def.name}</span><span class="lv">LV ${focus.level}</span></div>
        <div class="bar"><i style="transform:scaleX(${hpFrac})"></i></div>
        <div class="p-row ${focus.level >= 3 ? 'dis' : sim.credits < upCost ? 'err' : ''}"><span class="g gp g-x">X</span><span class="g kb">X</span><b>UPGRADE</b><span class="cost">${focus.level >= 3 ? 'MAX' : upCost + 'c'}</span></div>
        <div class="p-row ${missing < 1 ? 'dis' : sim.credits < repCost ? 'err' : ''}"><span class="g gp">◀</span><span class="g kb">G</span><b>REPAIR</b><span class="cost">${missing < 1 ? 'FULL' : repCost + 'c'}</span></div>
        <div class="p-row"><span class="salv-rad" style="--p:${Math.round(sim.salvageHold / 0.6 * 100)}%"></span><span class="g gp">▶ hold</span><span class="g kb">V hold</span><b>SALVAGE</b><span class="cost">+${refund}c</span></div>`;
      }
    } else if (sim.focusCore) {
      const tt = sim.titan;
      const cost = tt.level < 5 ? BAL.titanUpgrades[tt.level - 1].cost : 0;
      sig = `core|${tt.level}|${Math.round(sim.core.hp)}|${sim.credits >= cost}|${tt.abilityCd <= 0}`;
      if (sig !== ui.lastPromptSig) {
        html = `<div class="p-title"><span style="color:${tt.form.css}">${tt.form.name}</span><span class="lv">TITAN LV ${tt.level}</span></div>
        <div class="bar"><i style="transform:scaleX(${sim.core.hp / sim.core.max});background:linear-gradient(90deg,${tt.form.css},#fff)"></i></div>
        <div class="p-row ${tt.level >= 5 ? 'dis' : sim.credits < cost ? 'err' : ''}"><span class="g gp g-x">X</span><span class="g kb">X</span><b>EMPOWER</b><span class="cost">${tt.level >= 5 ? 'MAX' : cost + 'c'}</span></div>
        <div class="p-row ${tt.abilityCd <= 0 ? '' : 'dis'}"><span class="g gp">LB+RB</span><span class="g kb">T</span><b>${tt.form.ability.name}</b><span class="cost">${tt.abilityCd <= 0 ? 'READY' : Math.ceil(tt.abilityCd) + 's'}</span></div>`;
      }
    } else if (g.pad >= 0 && g.quick) {
      const d = BAL.towers[g.kind];
      sig = `g${g.pad}|${g.kind}|${g.valid}|${g.reason}|${sim.buildMode}`;
      if (sig !== ui.lastPromptSig) {
        if (g.valid) html = `<div class="p-row"><span class="g gp">${sim.buildMode ? 'RT' : 'Y'}</span><span class="g kb">F</span><b>${sim.buildMode ? 'PLACE' : 'QUICK BUILD'} — <span style="color:${d.css}">${d.name}</span></b><span class="cost">−${d.cost}c</span></div>`;
        else if (sim.buildMode) html = `<div class="p-row err"><span class="g gp">RT</span><span class="g kb">F</span><b>${g.reason}</b><span class="cost">${d.short}</span></div>`;
      }
    }
    if (sig !== ui.lastPromptSig) { ui.lastPromptSig = sig; prompt.innerHTML = html; }
    prompt.classList.toggle('on', !!html);
  };
  ui.drawRadar = sim => {
    const g = radar, S = 160, c = S / 2, k = 74 / sim.map.arena.radius;
    g.clearRect(0, 0, S, S);
    g.strokeStyle = 'rgba(58,231,255,.25)'; g.lineWidth = 1;
    g.beginPath(); g.arc(c, c, 74, 0, TAU2); g.stroke();
    g.strokeStyle = 'rgba(58,231,255,.1)';
    g.beginPath(); g.arc(c, c, 40, 0, TAU2); g.stroke();
    g.strokeStyle = 'rgba(255,61,142,.18)'; g.lineWidth = 3;
    for (const lane of sim.map.arena.lanes) { g.beginPath(); lane.forEach((p, i) => { const x = c + p.x * k, y = c + p.z * k; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); }
    for (const pad of sim.pads) {
      g.fillStyle = pad.tower ? BAL.towers[pad.tower.kind].css : 'rgba(58,231,255,.3)';
      const x = c + pad.x * k, y = c + pad.z * k;
      if (pad.tower) g.fillRect(x - 2.5, y - 2.5, 5, 5);
      else { g.beginPath(); g.arc(x, y, 1.6, 0, TAU2); g.fill(); }
    }
    sim.map.arena.gates.forEach((gt, i) => {
      const x = c + gt.x * k, y = c + gt.z * k;
      g.fillStyle = sim.gatesActive[i] && sim.state === 'combat' ? '#ff3d8e' : 'rgba(255,61,142,.4)';
      g.beginPath(); g.moveTo(x, y - 4); g.lineTo(x + 4, y + 3); g.lineTo(x - 4, y + 3); g.closePath(); g.fill();
    });
    g.fillStyle = sim.form.css;
    g.beginPath(); g.arc(c, c, 4, 0, TAU2); g.fill();
    g.strokeStyle = sim.form.css; g.lineWidth = 2;
    g.beginPath(); g.arc(c, c, 7, -Math.PI / 2, -Math.PI / 2 + TAU2 * (sim.core.hp / sim.core.max)); g.stroke();
    for (const e of sim.enemies) { const x = c + e.x * k, y = c + e.z * k; g.fillStyle = e.def.boss ? '#ff2e5f' : '#ff3d8e'; g.beginPath(); g.arc(x, y, e.def.boss ? 4 : 2, 0, TAU2); g.fill(); }
    const p = sim.player, px = c + p.x * k, py = c + p.z * k;
    g.save(); g.translate(px, py); g.rotate(-p.yaw);
    g.fillStyle = 'rgba(238,242,255,.15)';
    g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 16, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5); g.closePath(); g.fill();
    g.fillStyle = '#eef2ff';
    g.beginPath(); g.moveTo(0, -5); g.lineTo(3.5, 4); g.lineTo(-3.5, 4); g.closePath(); g.fill();
    g.restore();
  };
  ui.open('title');
  hud.hidden = true;
  return ui;
}
