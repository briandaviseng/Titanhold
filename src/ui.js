// TITANHOLD — HUD, descent, rune tree, minimap, install identity, screens, nav.
import { BAL } from './balance.js';
import { tierOf, lvInTier } from './sim.js';
const $ = id => document.getElementById(id);
const T = (el, v) => { if (el && el.__v !== v) { el.__v = v; el.textContent = v; } };
const W = (el, v) => { if (!el) return; const s = (v * 100).toFixed(1) + '%'; if (el.__w !== s) { el.__w = s; el.style.transform = `scaleX(${v})`; } };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const pad2 = n => String(n).padStart(2, '0');
const fmtTime = t => `${Math.floor(t / 60)}:${pad2(Math.floor(t % 60))}`;
const TAU2 = Math.PI * 2;
const DEF_ICONS = {
  hydra: '<svg viewBox="0 0 24 24"><path d="M8 21c0-4-2-5-2-8 0-2 1-3 2-4M12 21c0-5 0-7 0-10M16 21c0-4 2-5 2-8 0-2-1-3-2-4"/><circle cx="8" cy="7" r="1.6"/><circle cx="12" cy="9" r="1.6"/><circle cx="16" cy="7" r="1.6"/><path d="M6 21h12"/></svg>',
  golem: '<svg viewBox="0 0 24 24"><path d="M8 21v-5H6v-5l2-2h8l2 2v5h-2v5"/><circle cx="12" cy="6" r="2.4"/><path d="M9 13h6M12 3v1M8 4l1 1M16 4l-1 1"/></svg>',
  wyvern: '<svg viewBox="0 0 24 24"><path d="M12 13c-2 0-3 1.5-3 3.5S10 21 12 21s3-2.5 3-4.5-1-3.5-3-3.5z"/><path d="M9 14L3 8l4 1 2-4 3 5 3-5 2 4 4-1-6 6"/><path d="M12 16v3"/></svg>',
};
const CONTROLS = [
  ['Move', 'LS', 'WASD'], ['Look / Aim', 'RS', 'MOUSE'], ['Fire', 'RT', 'LMB'], ['Aim down sights', 'LT', 'RMB'],
  ['Reload', 'X · no target', 'R'],
  ['Upgrade defender · stand close', 'X', 'X / G'],
  ['Upgrade defender · alternate', 'D-LEFT', 'G'],
  ['Upgrade nearest defender', 'LB+RB', 'U'],
  ['Salvage defender (hold)', 'D-RIGHT', 'V hold'],
  ['Jump', 'A', 'SPACE'], ['Sprint (hold)', 'L3', 'SHIFT'], ['Dash (i-frames)', 'B', 'C'],
  ['Swap weapon', 'R3', '1–3'],
  ['Build mode on / off', 'D-UP', 'B'],
  ['Cycle defender', 'LB / RB', 'Q / E / WHEEL'],
  ['Place defender · build mode only', 'Y · RT', 'F · LMB'],
  ['Send wave early', 'D-DOWN', 'N'],
  ['Game speed', 'SELECT', 'P'], ['Controls', '—', 'TAB / H'], ['Pause / Menu', 'START', 'ESC'], ['Mute', '—', 'M'],
];
const SETTINGS_SCHEMA = [
  { g: 'CONTROLLER' },
  { key: 'sensX', label: 'Look sensitivity · H', type: 'range', min: .2, max: 2.5, step: .05, fmt: v => v.toFixed(2) },
  { key: 'sensY', label: 'Look sensitivity · V', type: 'range', min: .2, max: 2.5, step: .05, fmt: v => v.toFixed(2) },
  { key: 'deadzone', label: 'Stick deadzone', type: 'range', min: .05, max: .35, step: .01, fmt: v => v.toFixed(2) },
  { key: 'curve', label: 'Response curve', type: 'select', options: [['linear', 'LINEAR'], ['dynamic', 'DYNAMIC'], ['expo', 'EXPO']] },
  { key: 'invertY', label: 'Invert Y axis', type: 'toggle' },
  { key: 'assist', label: 'Aim assist / magnetism', type: 'range', min: 0, max: 1, step: .05, fmt: v => Math.round(v * 100) + '%' },
  { key: 'vibration', label: 'Vibration', type: 'toggle' },
  { g: 'VIDEO' },
  { key: 'fov', label: 'Field of view', type: 'range', min: 65, max: 100, step: 1, fmt: v => v + '°' },
  { key: 'quality', label: 'Quality', type: 'select', options: [['low', 'LOW · NO BLOOM'], ['medium', 'MEDIUM'], ['high', 'HIGH']] },
  { key: 'minimap', label: 'Minimap', type: 'toggle' },
  { key: 'showFps', label: 'Show FPS', type: 'toggle' },
  { g: 'AUDIO' },
  { key: 'master', label: 'Master volume', type: 'range', min: 0, max: 1, step: .05, fmt: v => Math.round(v * 100) + '%' },
  { key: 'sfx', label: 'Effects volume', type: 'range', min: 0, max: 1, step: .05, fmt: v => Math.round(v * 100) + '%' },
  { key: 'music', label: 'Music volume', type: 'range', min: 0, max: 1, step: .05, fmt: v => Math.round(v * 100) + '%' },
];
export function createUI(settings, cb) {
  const ui = { overlay: 'title', prevOverlay: null, selectedLevel: 0, diff: 'veteran', progress: { shards: 0, nodes: {}, unlocked: 1, stars: {} },
    focusables: [], focusIdx: 0, navRepeat: 0, goldShown: 0, lastPromptSig: '', hmT: 0, fpsN: 0, fpsT: 0, fpsV: 0,
    install: { standalone: false, canInstall: false, ios: false, secured: false } };
  const hud = $('hud'), prompt = $('prompt'), ch = $('crosshair'), hm = $('hitmarker');
  const radar = $('radar').getContext('2d');
  const screens = { title: $('screen-title'), descent: $('screen-descent'), meta: $('screen-meta'), install: $('screen-install'), pause: $('screen-pause'), settings: $('screen-settings'), controls: $('screen-controls'), victory: $('screen-victory'), defeat: $('screen-defeat') };
  const coarse = matchMedia('(pointer:coarse)').matches;
  const diffRow = $('diff-row');
  for (const [key, d] of Object.entries(BAL.diff)) {
    const b = document.createElement('button'); b.className = 'diff-card' + (key === ui.diff ? ' sel' : ''); b.dataset.diff = key;
    b.innerHTML = `<span class="mark" aria-hidden="true"></span><div class="dn">${d.label}</div><div class="dd">${d.desc}</div><div class="ds">HP ×${d.hp} · GOLD ×${d.bounty} · START ${d.start}g</div>`;
    b.addEventListener('click', () => { ui.diff = key; diffRow.querySelectorAll('.diff-card').forEach(c => c.classList.toggle('sel', c.dataset.diff === key)); cb.onUiSound('uiOk'); });
    diffRow.appendChild(b);
  }
  const strip = $('def-strip');
  const defCards = BAL.defenderOrder.map((kind, i) => { const d = BAL.defenders[kind]; const c = document.createElement('div'); c.className = 'def-card'; c.style.setProperty('--dc', d.css); c.title = `${d.name} — ${d.desc}`; c.innerHTML = `${DEF_ICONS[kind]}<div class="nm">${d.name.split(' ')[1] || d.name}</div><div class="cs">${d.cost}g</div>`; c.addEventListener('click', () => cb.onDefSelect(i)); strip.appendChild(c); return c; });
  const pips = $('weapon-pips'), pipEls = BAL.weapons.map(() => { const i = document.createElement('i'); pips.appendChild(i); return i; });
  $('controls-body').innerHTML = '<div class="h">GAMEPAD · STANDARD</div><div class="h">KEYBOARD & MOUSE</div>' + CONTROLS.map(([l, g, k]) => `<div class="ctl-row"><span>${l}</span><span class="keys"><span class="g">${g}</span></span></div><div class="ctl-row"><span>${l}</span><span class="keys"><span class="g">${k}</span></span></div>`).join('');
  const setBody = $('settings-body'), setControls = {};
  for (const row of SETTINGS_SCHEMA) {
    if (row.g) { const h = document.createElement('div'); h.className = 'set-group'; h.textContent = row.g; setBody.appendChild(h); continue; }
    const r = document.createElement('div'); r.className = 'set-row'; const lab = document.createElement('span'); lab.textContent = row.label; r.appendChild(lab);
    let input, val;
    if (row.type === 'range') { input = document.createElement('input'); input.type = 'range'; input.min = row.min; input.max = row.max; input.step = row.step; input.value = settings[row.key]; val = document.createElement('span'); val.className = 'sv'; const upd = () => { const v = parseFloat(input.value); val.textContent = row.fmt(v); input.style.setProperty('--val', ((v - row.min) / (row.max - row.min) * 100) + '%'); }; input.addEventListener('input', () => { upd(); cb.onSetting(row.key, parseFloat(input.value)); }); upd(); }
    else if (row.type === 'select') { input = document.createElement('select'); for (const [v, l] of row.options) { const o = document.createElement('option'); o.value = v; o.textContent = l; input.appendChild(o); } input.value = settings[row.key]; val = document.createElement('span'); val.className = 'sv'; input.addEventListener('change', () => cb.onSetting(row.key, input.value)); }
    else { input = document.createElement('button'); input.className = 'toggle'; const upd = () => { input.classList.toggle('on', !!settings[row.key]); input.textContent = settings[row.key] ? 'ON' : 'OFF'; }; input.addEventListener('click', () => { cb.onSetting(row.key, !settings[row.key]); upd(); }); upd(); val = document.createElement('span'); val.className = 'sv'; input.__refresh = upd; }
    setControls[row.key] = { input, row }; r.appendChild(input); r.appendChild(val); setBody.appendChild(r);
  }
  ui.refreshSettings = () => { for (const { input, row } of Object.values(setControls)) { if (row.type === 'range') { input.value = settings[row.key]; input.dispatchEvent(new Event('input')); } else if (row.type === 'select') input.value = settings[row.key]; else input.__refresh?.(); } };
  const bind = (id, fn) => $(id).addEventListener('click', fn);
  bind('descend-btn', () => ui.open('descent')); bind('title-meta', () => ui.open('meta'));
  bind('title-controls', () => ui.open('controls')); bind('title-settings', () => ui.open('settings'));
  bind('install-btn', () => ui.open('install'));
  bind('descent-back', () => ui.open('title')); bind('launch-btn', () => cb.onLaunch());
  bind('meta-back', () => ui.open('title')); bind('install-back', () => ui.back());
  bind('install-now', () => cb.onInstall()); bind('install-seed', () => cb.onSeedIcons());
  bind('install-audit', () => cb.onReaudit());
  bind('resume-btn', () => cb.onResume()); bind('sound-btn', () => cb.onMute());
  bind('pause-settings', () => ui.open('settings')); bind('pause-controls', () => ui.open('controls'));
  bind('pause-restart', () => cb.onRestart()); bind('pause-quit', () => cb.onQuit());
  bind('settings-back', () => ui.back()); bind('settings-reset', () => { cb.onResetSettings(); ui.refreshSettings(); });
  bind('controls-back', () => ui.back()); bind('v-next', () => cb.onNext()); bind('v-replay', () => cb.onRestart()); bind('v-quit', () => cb.onQuit());
  bind('d-retry', () => cb.onRestart()); bind('d-quit', () => cb.onQuit());
  bind('speed-btn', () => cb.onSpeed()); bind('menu-btn', () => cb.onMenu()); bind('mute-btn', () => cb.onMute());
  ui.setBootDone = () => { const b = $('boot-status'); if (b) b.hidden = true; };
  ui.setPreviewState = txt => T($('preview-state'), txt);
  ui.setProgress = p => { ui.progress = p; T($('shard-title'), p.shards); T($('shard-descent'), p.shards); ui.renderLevels(); ui.renderMeta(); };
  ui.setInstallState = st => {
    ui.install = st;
    const b = $('install-btn');
    b.textContent = st.standalone ? 'INSTALLED' : st.canInstall ? 'INSTALL APP' : 'INSTALL';
    b.classList.toggle('ready', st.canInstall);
    $('install-now').hidden = !st.canInstall;
    $('install-ios').hidden = !st.ios;
    T($('install-state'), st.standalone ? 'RUNNING AS AN INSTALLED APP' : st.canInstall ? 'CHROME OFFERS INSTALL' : st.ios ? 'USE SHARE → ADD TO HOME SCREEN' : 'OPEN THE MENU AND CHOOSE INSTALL APP');
  };
  ui.setInstallAudit = a => {
    const row = (id, res) => {
      const el = $(id); if (!el) return;
      el.classList.toggle('ok', !!(res && res.ok)); el.classList.toggle('bad', !(res && res.ok));
      el.querySelector('span').textContent = res ? res.why : 'CHECKING…';
    };
    row('a-manifest', a.manifest); row('a-192', a.i192); row('a-512', a.i512);
    row('a-mask', a.mask); row('a-apple', a.apple);
    const flag = (id, ok, txt) => { const el = $(id); el.classList.toggle('ok', ok); el.classList.toggle('bad', !ok); el.querySelector('span').textContent = txt; };
    flag('a-worker', a.worker, a.worker ? 'CONTROLLING THIS PAGE' : 'RELOAD ONCE');
    flag('a-secure', a.secure, a.secure ? 'HTTPS / LOCALHOST' : 'INSECURE ORIGIN');
    flag('a-display', a.display === 'standalone', a.display.toUpperCase());
    T($('install-verdict'), a.ready
      ? (a.prompt ? 'EVERYTHING RESOLVES — INSTALL WITH THE BUTTON BELOW.' : 'FILES ARE ON THE SERVER. USE CHROME MENU → INSTALL APP.')
      : 'THE PNG FILES ARE NOT ON THE SERVER YET. DOWNLOAD THEM FROM THE ICON FORGE AND COMMIT THEM AT THE REPO ROOT.');
    $('install-forge').classList.toggle('primary', !a.ready);
  };
  ui.renderLevels = () => {
    const list = $('level-list'); list.innerHTML = '';
    BAL.levels.forEach((lv, i) => {
      const unlocked = i < ui.progress.unlocked, stars = ui.progress.stars[lv.key] || 0;
      const b = document.createElement('button'); b.className = 'level-card' + (i === ui.selectedLevel ? ' sel' : '') + (unlocked ? '' : ' locked'); b.style.setProperty('--lc', lv.css);
      b.innerHTML = `<span class="mark" aria-hidden="true"></span><div class="lc-depth">${pad2(i + 1)}</div><div class="lc-body"><div class="lc-name">${lv.name}</div><div class="lc-desc">${lv.desc}</div><div class="lc-meta"><span>${lv.sub}</span><span>${lv.waves.length} WAVES</span><span>${lv.arena.gates.length} GATE${lv.arena.gates.length > 1 ? 'S' : ''}</span><span>◆ ${lv.shards}+</span></div></div>` + (unlocked ? `<div class="lc-stars">${'★'.repeat(stars)}<span style="color:#4a3c46">${'★'.repeat(3 - stars)}</span></div>` : `<div class="lc-lock">SEALED</div>`);
      b.addEventListener('click', () => { if (!unlocked) { cb.onUiSound('error'); return; } ui.selectedLevel = i; list.querySelectorAll('.level-card').forEach((c, j) => c.classList.toggle('sel', j === i)); cb.onPreview(i); cb.onUiSound('uiOk'); });
      list.appendChild(b);
    });
    ui._collectFocus();
  };
  ui.renderMeta = () => {
    T($('shard-meta'), ui.progress.shards); const body = $('meta-body'); body.innerHTML = '';
    for (const br of BAL.metaTree) {
      const col = document.createElement('div'); col.className = 'meta-branch'; col.style.setProperty('--mbc', br.css);
      const head = document.createElement('div'); head.className = 'meta-head'; head.textContent = br.name; col.appendChild(head);
      br.nodes.forEach((n, i) => {
        const owned = !!ui.progress.nodes[n.id], reqOk = !n.req || ui.progress.nodes[n.req], afford = ui.progress.shards >= n.cost;
        const state = owned ? 'owned' : reqOk ? (afford ? 'avail' : 'poor') : 'locked';
        const node = document.createElement('button'); node.className = 'meta-node ' + state;
        node.innerHTML = `<span class="mark" aria-hidden="true"></span><div class="mn-name">${n.name}</div><div class="mn-desc">${n.desc}</div><div class="mn-cost">${owned ? 'OWNED' : n.cost + ' ◆'}</div>`;
        if (i > 0) { const link = document.createElement('div'); link.className = 'meta-link' + (reqOk ? ' on' : ''); col.appendChild(link); }
        node.addEventListener('click', () => { if (state === 'avail') cb.onMetaBuy(n.id); else cb.onUiSound('error'); });
        col.appendChild(node);
      });
      body.appendChild(col);
    }
    ui._collectFocus();
  };
  ui.open = name => {
    if ((ui.overlay === 'pause' || ui.overlay === 'title') && (name === 'settings' || name === 'controls' || name === 'install')) ui.prevOverlay = ui.overlay;
    for (const [k, el] of Object.entries(screens)) el.hidden = k !== name;
    ui.overlay = name;
    if (name === 'meta') ui.renderMeta();
    if (name === 'descent') { ui.renderLevels(); cb.onPreview(ui.selectedLevel); }
    if (name === 'install') { ui.setInstallState(ui.install); cb.onReaudit(); }
    ui._collectFocus(); cb.onUiSound('uiOk');
  };
  ui._collectFocus = () => { const scr = screens[ui.overlay]; ui.focusables = scr ? [...scr.querySelectorAll('button:not([hidden]),a.btn,input,select,.diff-card,.level-card,.meta-node')].filter(el => !el.hidden && el.offsetParent !== null) : []; ui.focusIdx = 0; ui._focus(); };
  ui.closeOverlay = () => { for (const el of Object.values(screens)) el.hidden = true; ui.overlay = null; ui.prevOverlay = null; document.querySelectorAll('.focus').forEach(el => el.classList.remove('focus')); };
  ui.back = () => { if (ui.overlay === 'settings' || ui.overlay === 'controls' || ui.overlay === 'install') ui.open(ui.prevOverlay || 'title'); else if (ui.overlay === 'pause') cb.onResume(); else if (ui.overlay === 'descent' || ui.overlay === 'meta') ui.open('title'); };
  ui.openTitle = () => { ui.prevOverlay = null; ui.open('title'); hud.hidden = true; $('touch').classList.remove('on'); };
  ui.openPause = () => ui.open('pause');
  ui.toggleHelp = () => { if (ui.overlay === 'controls') ui.back(); else if (!ui.overlay || ui.overlay === 'pause') ui.open('controls'); };
  ui._focus = () => { document.querySelectorAll('.focus').forEach(el => el.classList.remove('focus')); const el = ui.focusables[ui.focusIdx]; if (el) { el.classList.add('focus'); el.scrollIntoView({ block: 'nearest' }); if (el.tagName === 'INPUT' || el.tagName === 'SELECT') el.focus({ preventScroll: true }); } };
  ui.nav = (ed, held, dt) => {
    if (!ui.focusables.length) return; ui.navRepeat -= dt; let dir = 0, horiz = 0;
    if (ed.up) dir = -1; else if (ed.down) dir = 1; else if (held.up && ui.navRepeat <= 0) dir = -1; else if (held.down && ui.navRepeat <= 0) dir = 1;
    if (ed.left) horiz = -1; else if (ed.right) horiz = 1; else if (held.left && ui.navRepeat <= 0) horiz = -1; else if (held.right && ui.navRepeat <= 0) horiz = 1;
    const active = ui.focusables[ui.focusIdx], isField = active && (active.tagName === 'INPUT' || active.tagName === 'SELECT');
    if (horiz && isField) { if (active.tagName === 'INPUT') { const step = parseFloat(active.step) || 1; active.value = clamp(parseFloat(active.value) + horiz * step * 2, parseFloat(active.min), parseFloat(active.max)); active.dispatchEvent(new Event('input')); } else { active.selectedIndex = clamp(active.selectedIndex + horiz, 0, active.options.length - 1); active.dispatchEvent(new Event('change')); } ui.navRepeat = ui.navRepeat <= -.2 ? .26 : .09; cb.onUiSound('uiMove'); return; }
    const move = dir || horiz;
    if (move) { ui.focusIdx = (ui.focusIdx + move + ui.focusables.length) % ui.focusables.length; ui.navRepeat = ui.navRepeat <= -.2 ? .3 : .13; ui._focus(); cb.onUiSound('uiMove'); }
    if (ed.confirm && active) active.click(); else if (ed.cancel || ed.escape) ui.back();
  };
  ui.setDevice = d => { document.body.classList.toggle('dev-pad', d === 'pad'); document.body.classList.toggle('dev-kb', d !== 'pad'); };
  ui.setPadConnected = on => { document.body.classList.toggle('pad-on', on); T($('pad-status-title'), on ? 'GAMEPAD BOUND — ON-SCREEN BUTTONS HIDDEN' : 'GAMEPAD: PRESS ANY BUTTON TO BIND'); $('pad-status-title').style.color = on ? 'var(--ok)' : ''; };
  ui.setSpeedLabel = s => T($('speed-btn'), '×' + s);
  ui.setMuted = m => { $('mute-on').style.display = m ? 'none' : ''; $('mute-off').style.display = m ? '' : 'none'; $('mute-btn').style.color = m ? 'var(--red)' : ''; T($('sound-btn'), 'SOUND: ' + (m ? 'OFF' : 'ON')); };
  ui.fatal = msg => { for (const el of Object.values(screens)) el.hidden = true; hud.hidden = true; $('fatal').hidden = false; T($('fatal-msg'), msg); ui.overlay = 'fatal'; };
  ui.toast = (msg, kind = 'info') => { const box = $('toasts'); while (box.children.length >= 3) box.firstChild.remove(); const t = document.createElement('div'); t.className = 'toast ' + kind; t.textContent = msg; box.appendChild(t); setTimeout(() => t.remove(), 3500); };
  ui.killfeed = (text, boss) => { const box = $('killfeed'); while (box.children.length >= 2) box.firstChild.remove(); const t = document.createElement('div'); t.className = 'kf' + (boss ? ' boss' : ''); t.innerHTML = text; box.appendChild(t); setTimeout(() => t.remove(), 2700); };
  ui.banner = (k, t, s) => { const b = $('banner'); T($('banner-kicker'), k); T($('banner-title'), t); T($('banner-sub'), s); b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); };
  ui.showHud = () => { hud.hidden = false; ui.goldShown = 0; ui.lastPromptSig = ''; };
  ui.reset = () => { $('killfeed').innerHTML = ''; $('toasts').innerHTML = ''; $('boss-bar').classList.remove('on'); document.body.classList.remove('hp-low', 'core-low'); };
  ui.result = (kind, sim, shards, stars) => {
    const acc = sim.stats.shots ? Math.round(sim.stats.hits / sim.stats.shots * 100) : 0;
    const rows = [[sim.wave, 'WAVES'], [sim.stats.kills, 'KILLS'], [acc + '%', 'ACCURACY'], [sim.stats.built, 'DEFENDERS'], [sim.stats.earned + 'g', 'EARNED'], [fmtTime(sim.time), 'TIME']];
    const html = rows.map(([v, k]) => `<div class="stat"><div class="v">${v}</div><div class="k">${k}</div></div>`).join('') + `<div class="stat shard-stat" style="grid-column:1/-1"><div class="v">+${shards} ◆</div><div class="k">RUNESHARDS</div></div>`;
    if (kind === 'victory') { $('v-stats').innerHTML = html; $('v-stars').innerHTML = '★'.repeat(stars) + `<span class="off">${'★'.repeat(3 - stars)}</span>`; T($('v-sub'), sim.levelIdx + 1 < BAL.levels.length ? 'THE NEXT DEPTH OPENS' : 'THE ABYSS IS HELD — THE HEARTSTONE ENDURES'); $('v-next').hidden = sim.levelIdx + 1 >= BAL.levels.length; }
    else $('d-stats').innerHTML = html;
    ui.open(kind);
  };
  ui.event = e => {
    switch (e.type) {
      case 'error': ui.toast(e.msg, 'error'); break;
      case 'hint': ui.toast(e.msg, 'info'); break;
      case 'earlyBonus': ui.toast(`EARLY SEND +${e.bonus}g`, 'gold'); break;
      case 'waveStart': ui.banner(`WAVE ${pad2(e.wave)}${e.boss ? ' · BOSS' : ''}`, e.label, `${e.total} FOES INBOUND`); break;
      case 'waveClear': ui.toast(`WAVE ${e.wave} CLEARED · +${e.bonus}g`, 'success'); break;
      case 'enemyDeath': ui.killfeed(`<b>+${e.bounty}g</b> ${BAL.enemies[e.kind].name}`, e.boss); break;
      case 'enemyHit': hm.classList.remove('on', 'kill'); void hm.offsetWidth; hm.classList.add('on'); if (e.kill) hm.classList.add('kill'); ui.hmT = .16; break;
      case 'place': ui.toast(`${BAL.defenders[e.kind].name} RISES · −${e.cost}g`, 'info'); break;
      case 'upgrade': ui.toast(`${BAL.defenders[e.kind].name} → T${tierOf(e.level)} Lv${lvInTier(e.level)} · INTEGRITY RESTORED`, 'success'); break;
      case 'tierUp': ui.banner('TIER ASCENDED', BAL.defenders[e.kind].name, `TIER ${e.tier} FORM`); break;
      case 'salvage': ui.toast(`SALVAGED · +${e.refund}g`, 'gold'); break;
      case 'towerDown': ui.toast('DEFENDER DESTROYED', 'error'); break;
      case 'coreHit': { const f = $('core-flash'); f.classList.add('on'); setTimeout(() => f.classList.remove('on'), 120); ui.toast(`HEARTSTONE HIT · −${e.dmg}`, 'error'); break; }
      case 'playerHit': { const f = $('dmg-flash'); f.classList.add('on'); setTimeout(() => f.classList.remove('on'), 90); break; }
      case 'fell': ui.toast('THE VOID BITES · −25', 'error'); break;
      case 'respawn': ui.toast(`RISEN · PURSE TAX −${e.penalty}g`, 'warn'); break;
      case 'prepStart': if (e.first) ui.banner('PREPARE', 'FORTIFY THE DEPTH', 'BUILD MODE TO PLACE · STAND CLOSE TO UPGRADE'); break;
      case 'buildMode': ui.toast(e.on ? 'BUILD MODE — AIM AT A PAD TO PLACE' : 'WEAPON MODE — STAND CLOSE TO UPGRADE', 'info'); break;
      case 'weaponSwitch': ui.toast(BAL.weapons[e.idx].name + ' DRAWN', 'info'); break;
      case 'metaBuy': ui.toast('RUNE INSCRIBED', 'success'); break;
    }
  };
  ui.drawRadar = sim => {
    const g = radar, S = 124, c = S / 2, A = sim.level.arena, k = 54 / Math.max(A.w, A.d);
    g.clearRect(0, 0, S, S);
    g.strokeStyle = 'rgba(255,179,71,.32)'; g.lineWidth = 1; g.strokeRect(c - A.w * k, c - A.d * k, A.w * 2 * k, A.d * 2 * k);
    g.fillStyle = 'rgba(160,140,120,.34)';
    for (const s of (sim.solids || [])) { g.beginPath(); g.arc(c + s.x * k, c + s.z * k, Math.max(1.1, s.r * k), 0, TAU2); g.fill(); }
    g.strokeStyle = 'rgba(210,140,255,.3)'; g.lineWidth = 3;
    for (const lane of A.lanes) { g.beginPath(); lane.forEach((p, i) => { const x = c + p.x * k, y = c + p.z * k; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); }
    for (const pad of sim.pads) { const x = c + pad.x * k, y = c + pad.z * k; g.fillStyle = pad.tower ? BAL.defenders[pad.tower.kind].css : 'rgba(255,179,71,.34)'; if (pad.tower) g.fillRect(x - 2.5, y - 2.5, 5, 5); else { g.beginPath(); g.arc(x, y, 1.6, 0, TAU2); g.fill(); } }
    A.gates.forEach((gt, i) => { const x = c + gt.x * k, y = c + gt.z * k; g.fillStyle = sim.gatesActive[i] && sim.state === 'combat' ? '#d08aff' : 'rgba(210,140,255,.45)'; g.beginPath(); g.moveTo(x, y - 4); g.lineTo(x + 4, y + 3); g.lineTo(x - 4, y + 3); g.closePath(); g.fill(); });
    const C = sim.corePos, cx = c + C.x * k, cy = c + C.z * k;
    g.fillStyle = sim.level.css; g.beginPath(); g.arc(cx, cy, 4, 0, TAU2); g.fill();
    g.strokeStyle = sim.level.css; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, 7, -Math.PI / 2, -Math.PI / 2 + TAU2 * (sim.core.hp / sim.core.max)); g.stroke();
    for (const e of sim.enemies) { const x = c + e.x * k, y = c + e.z * k; g.fillStyle = e.def.boss ? '#ff5a4a' : '#d08aff'; g.beginPath(); g.arc(x, y, e.def.boss ? 4 : 2, 0, TAU2); g.fill(); }
    if (sim.focusId >= 0) { const t = sim.towers.find(x => x.id === sim.focusId); if (t) { const x = c + t.x * k, y = c + t.z * k; g.strokeStyle = '#8fe08a'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, 6, 0, TAU2); g.stroke(); } }
    const p = sim.player, px = c + p.x * k, py = c + p.z * k;
    g.save(); g.translate(px, py); g.rotate(-p.yaw);
    g.fillStyle = 'rgba(246,236,216,.16)'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 14, -Math.PI / 2 - .5, -Math.PI / 2 + .5); g.closePath(); g.fill();
    g.fillStyle = '#f6ecd8'; g.beginPath(); g.moveTo(0, -5); g.lineTo(3.5, 4); g.lineTo(-3.5, 4); g.closePath(); g.fill(); g.restore();
  };
  ui.update = (sim, input, dt, mode) => {
    ui.hmT -= dt; if (ui.hmT <= 0) hm.classList.remove('on', 'kill');
    ui.fpsN++; ui.fpsT += dt; if (ui.fpsT >= .5) { ui.fpsV = Math.round(ui.fpsN / ui.fpsT); ui.fpsN = 0; ui.fpsT = 0; }
    T($('fps'), settings.showFps ? ui.fpsV + ' FPS' : '');
    if (hud.hidden) return;
    const p = sim.player, cf = sim.core.hp / sim.core.max;
    W($('heart-fill'), cf); $('heart-fill').classList.toggle('low', cf < .3);
    T($('heart-num'), Math.ceil(sim.core.hp)); T($('wave-num'), sim.wave); T($('wave-total'), sim.totalWaves);
    T($('foes-left'), sim.enemies.length + sim.spawnQueue.length);
    document.body.classList.toggle('core-low', cf < .3 && sim.state === 'combat');
    document.body.classList.toggle('hp-low', p.hp < 35 && p.deadT <= 0);
    const prep = sim.state === 'prep'; $('prep-pill').style.display = prep ? '' : 'none'; $('combat-pill').hidden = prep;
    if (prep) { const total = sim.wave === 0 ? BAL.prep.first : BAL.prep.between, frac = clamp(sim.prepLeft / total, 0, 1); $('prep-ring-fg').style.strokeDashoffset = String(113 * (1 - frac)); T($('prep-time'), Math.ceil(sim.prepLeft)); T($('prep-bonus'), Math.ceil(sim.prepLeft * BAL.economy.earlyPerSec)); const nw = sim.wave + 1; T($('next-wave'), `W${nw} ${nw <= sim.level.waves.length ? sim.level.waves[nw - 1].label : ''}`); }
    else { T($('combat-wave'), 'WAVE ' + sim.wave); T($('combat-label'), sim.waveLabel); }
    $('t-wave').classList.toggle('on', prep && coarse);
    const boss = sim.enemies.find(e => e.def.boss); $('boss-bar').classList.toggle('on', !!boss);
    if (boss) { W($('boss-fill'), boss.hp / boss.maxHp); T($('boss-name'), boss.def.name); }
    ui.goldShown += (sim.gold - ui.goldShown) * Math.min(1, dt * 12); if (Math.abs(sim.gold - ui.goldShown) < 1) ui.goldShown = sim.gold;
    const gv = $('gold-val'), shown = Math.round(ui.goldShown);
    if (gv.__v !== shown) { gv.__v = shown; gv.textContent = shown; gv.classList.remove('pop'); void gv.offsetWidth; gv.classList.add('pop'); }
    W($('hp-fill'), p.hp / p.maxHp); $('hp-fill').classList.toggle('low', p.hp < 35); T($('hp-num'), Math.ceil(p.hp));
    W($('dash-fill'), 1 - clamp(p.dashCd / (BAL.player.dashCd * sim.mb.dashCd), 0, 1));
    $('downed').hidden = p.deadT <= 0; if (p.deadT > 0) T($('downed-count'), Math.ceil(p.deadT));
    const W2 = BAL.weapons[p.wIdx], ws = p.weapons[p.wIdx];
    T($('ammo-name'), W2.name);
    const mag = $('ammo-mag'), mt = String(ws.ammo);
    if (mag.__v !== mt) { mag.__v = mt; mag.innerHTML = `${mt} <small>/ ∞</small>`; }
    mag.classList.toggle('low', ws.ammo <= Math.ceil(W2.mag * .25) && !ws.reloading);
    pipEls.forEach((el, i) => { el.classList.toggle('on', i === p.wIdx); el.classList.toggle('lock', !sim.availWeapons.includes(i)); });
    $('reload-bar').classList.toggle('on', ws.reloading); if (ws.reloading) W($('reload-fill'), clamp(ws.reloadT / W2.reload, 0, 1));
    defCards.forEach((c, i) => { c.classList.toggle('sel', i === sim.defIndex); c.classList.toggle('poor', sim.gold < BAL.defenders[BAL.defenderOrder[i]].cost); c.classList.toggle('idle', !sim.buildMode); });
    $('build-banner').classList.toggle('on', sim.buildMode);
    const spread = (W2.spread + p.bloom) * (1 - (1 - BAL.weaponShared.adsSpreadMul) * p.ads);
    ch.style.setProperty('--gap', (5 + spread * 620) + 'px'); ch.classList.toggle('build', sim.buildMode); ch.classList.toggle('ads', p.ads > .6);
    ch.classList.toggle('locked-on', sim.focusId >= 0);
    ch.style.opacity = p.deadT > 0 || (sim.buildMode && sim.ghost.pad < 0) ? .35 : 1;
    ui.updatePrompt(sim);
    $('radar').hidden = !settings.minimap;
    if (settings.minimap) ui.drawRadar(sim);
    $('touch').classList.toggle('on', coarse && mode === 'play' && !ui.overlay && p.deadT <= 0 && !input.padConnected);
    $('t-place').classList.toggle('dim', !sim.buildMode);
    $('t-upgrade').classList.toggle('dim', sim.focusId < 0);
  };
  ui.updatePrompt = sim => {
    const focus = sim.towers.find(t => t.id === sim.focusId), g = sim.ghost;
    let sig = '', html = '';
    if (focus) {
      const upCost = focus.level < 9 ? focus.def.levels[focus.level - 1].cost : 0;
      const refund = Math.floor(focus.invested * BAL.economy.salvage);
      const maxed = focus.level >= 9, afford = sim.gold >= upCost;
      sig = `t${focus.id}|${focus.level}|${Math.round(focus.hp)}|${afford}|${Math.round(sim.salvageHold * 12)}|${sim.focusNear ? 1 : 0}`;
      if (sig !== ui.lastPromptSig) {
        const tier = tierOf(focus.level), lv = lvInTier(focus.level);
        const pips = Array.from({ length: 9 }, (_, i) => `<i class="${i < focus.level ? 'on' : ''}"></i>`).join('');
        const nextLabel = maxed ? 'FULLY ASCENDED' : focus.level % 3 === 0 ? 'ASCEND TO TIER ' + (tier + 1) : 'UPGRADE';
        html = `<div class="p-title"><span style="color:${focus.def.css}">${focus.def.name}</span><span class="lv">T${tier} · Lv${lv}</span></div>
        <div class="tier-pips" style="--pc:${focus.def.css}">${pips}</div>
        <div class="bar"><i style="transform:scaleX(${focus.hp / focus.maxHp})"></i></div>
        <div class="p-row primary ${maxed ? 'dis' : afford ? '' : 'err'}"><span class="g gp g-x">X</span><span class="g kb">X</span><b>${nextLabel}</b><span class="cost">${maxed ? 'MAX' : upCost + 'g'}</span></div>
        <div class="p-row"><span class="salv-rad" style="--p:${Math.round(sim.salvageHold / .6 * 100)}%"></span><span class="g gp">▶ hold</span><span class="g kb">V hold</span><b>SALVAGE</b><span class="cost">+${refund}g</span></div>
        <div class="p-note">UPGRADE RESTORES INTEGRITY · WORKS MID-WAVE<br><span class="g gp">LB+RB</span><span class="g kb">U</span> UPGRADE NEAREST · <span class="g gp">D-LEFT</span><span class="g kb">G</span> ALSO UPGRADES</div>`;
      }
    } else if (sim.buildMode && g.pad >= 0) {
      const d = BAL.defenders[g.kind];
      sig = `g${g.pad}|${g.kind}|${g.valid}|${g.reason}`;
      if (sig !== ui.lastPromptSig) {
        if (g.valid) html = `<div class="p-row primary"><span class="g gp">RT</span><span class="g kb">LMB</span><b>PLACE — <span style="color:${d.css}">${d.name}</span></b><span class="cost">−${d.cost}g</span></div><div class="p-note">BUILD MODE · <span class="g gp">D-UP</span><span class="g kb">B</span> TO RETURN TO WEAPON</div>`;
        else html = `<div class="p-row err"><span class="g gp">RT</span><span class="g kb">LMB</span><b>${g.reason}</b><span class="cost">${d.name.split(' ')[1]}</span></div>`;
      }
    }
    if (sig !== ui.lastPromptSig) { ui.lastPromptSig = sig; prompt.innerHTML = html; }
    prompt.classList.toggle('on', !!html);
    prompt.classList.toggle('near', !!focus && sim.focusNear);
    prompt.classList.toggle('build', !focus && sim.buildMode);
  };
  ui.open('title'); hud.hidden = true;
  return ui;
}
