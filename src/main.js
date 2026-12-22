// TITANHOLD — bootstrap. Menu paints immediately; caverns shape in idle time.
import { BAL } from './balance.js';
import { createSim, begin, update, computeMeta } from './sim.js';
import { Input } from './input.js';
import { createAudio } from './audio.js';
import { createUI } from './ui.js';
import { initPWA } from './pwa.js';
const DEFAULTS = { sensX: 1, sensY: .85, deadzone: .12, curve: 'dynamic', invertY: false, assist: .65, vibration: true, fov: 78, quality: 'high', minimap: true, showFps: false, master: .8, sfx: .9, music: .55 };
const SPEEDS = [1, 1.5, 2], FDT = 1 / 60;
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const loadSettings = () => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('titanhold.settings.v1') || '{}') }; } catch (_) { return { ...DEFAULTS }; } };
const saveSettings = s => { try { localStorage.setItem('titanhold.settings.v1', JSON.stringify(s)); } catch (_) { } };
const loadProgress = () => { try { return { shards: 0, nodes: {}, unlocked: 1, stars: {}, ...JSON.parse(localStorage.getItem('titanhold.dungeon.v1') || '{}') }; } catch (_) { return { shards: 0, nodes: {}, unlocked: 1, stars: {} }; } };
const saveProgress = p => { try { localStorage.setItem('titanhold.dungeon.v1', JSON.stringify(p)); } catch (_) { } };
const idle = (fn, timeout = 400) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout }) : setTimeout(fn, 16));

function drawSigil(g, S, pad) {
  const u = S / 512;
  g.save();
  g.fillStyle = '#1a1320'; g.fillRect(0, 0, S, S);
  const inset = S * pad; g.translate(inset, inset); g.scale((S - inset * 2) / S, (S - inset * 2) / S);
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
  g.restore();
}

async function boot() {
  const settings = loadSettings(), progress = loadProgress();
  const canvas = $('gl'), input = new Input(settings), audio = createAudio(settings);
  let gfx = null, sim = createSim(0, 'veteran', computeMeta(progress.nodes), progress.unlocked);
  let speedIdx = 0, acc = 0, last = performance.now(), pwa = null, pendingPreview = null, warming = false;
  const coarse = matchMedia('(pointer:coarse)').matches;
  const portraitMQ = matchMedia('(orientation: portrait)'); let portrait = portraitMQ.matches;

  const ui = createUI(settings, {
    onLaunch: () => startRun(), onResume: () => resume(), onRestart: () => startRun(), onQuit: () => quitToTitle(),
    onNext: () => { ui.selectedLevel = Math.min(BAL.levels.length - 1, ui.selectedLevel + 1); startRun(); },
    onSpeed: () => cycleSpeed(),
    onMenu: () => { if (ui.overlay === 'pause') resume(); else if (!ui.overlay && playing()) openPause(); },
    onMute: () => ui.setMuted(audio.toggleMute()),
    onSetting: (key, val) => { settings[key] = val; saveSettings(settings); applySettings(key); },
    onResetSettings: () => { Object.assign(settings, DEFAULTS); saveSettings(settings); applySettings(); ui.toast('SETTINGS RESET', 'info'); },
    onDefSelect: i => { if (playing() && !ui.overlay) sim.defIndex = i; },
    onUiSound: t => audio.event({ type: t }),
    onPreview: i => { pendingPreview = i; },
    onInstall: async () => {
      if (!pwa) return;
      const r = await pwa.promptInstall();
      ui.toast(r === 'accepted' ? 'INSTALLING TITANHOLD' : r === 'unavailable' ? 'USE CHROME MENU → INSTALL APP' : 'INSTALL DISMISSED', r === 'accepted' ? 'success' : 'warn');
    },
    onSeedIcons: async () => {
      if (!pwa) return;
      try { await pwa.seedWorkerIcons(drawSigil); ui.toast('ICONS SEEDED — COMMIT THE FILES FOR EVERY DEVICE', 'success'); }
      catch (_) { ui.toast('ICON SEED FAILED', 'error'); }
    },
    onReaudit: async () => { if (pwa) { await pwa.audit(); ui.toast('INSTALL CHECK REFRESHED', 'info'); } },
    onMetaBuy: id => {
      let node = null; for (const br of BAL.metaTree) for (const n of br.nodes) if (n.id === id) node = n;
      if (!node || progress.nodes[id]) return;
      if (node.req && !progress.nodes[node.req]) return;
      if (progress.shards < node.cost) { audio.event({ type: 'error' }); return; }
      progress.shards -= node.cost; progress.nodes[id] = true; saveProgress(progress);
      audio.event({ type: 'metaBuy' }); ui.event({ type: 'metaBuy' }); ui.setProgress(progress);
    },
  });
  ui.setProgress(progress);
  input.attachTouch({ stick: $('t-stick'), nub: $('t-nub'), look: $('t-look'), fire: $('t-fire'), jump: $('t-jump'), dash: $('t-dash'), reload: $('t-reload'), place: $('t-place'), build: $('t-build'), wave: $('t-wave'), ads: $('t-ads'), weapon: $('t-weapon'), upgrade: $('t-upgrade') });
  input.onDevice = d => ui.setDevice(d);
  input.onPad = (on, name) => { ui.setPadConnected(on); ui.toast(on ? `GAMEPAD BOUND · ${name || 'CONTROLLER'} — BUTTONS HIDDEN` : 'GAMEPAD LEFT — BUTTONS RESTORED', on ? 'success' : 'warn'); };
  input.onGesture = () => audio.unlock();
  ui.setDevice('kb'); ui.setSpeedLabel(1); ui.setPadConnected(false);

  const playing = () => sim.state === 'prep' || sim.state === 'combat';
  function applySettings(key) { if (!key || key === 'quality') gfx?.setQuality(settings.quality); if (!key || key === 'fov') gfx?.setFov(settings.fov); audio.setVolumes(); }
  function tryLock() { if (input.device === 'kb' && !coarse && !document.pointerLockElement) { try { const p = canvas.requestPointerLock(); if (p?.catch) p.catch(() => { }); } catch (_) { } } }
  function tryOrientationLock() { try { if (document.fullscreenElement && screen.orientation?.lock) screen.orientation.lock('landscape').catch(() => { }); } catch (_) { } }
  function syncOrientation() { portrait = portraitMQ.matches; $('rotate').hidden = !portrait; document.body.classList.toggle('portrait', portrait); if (portrait) { acc = 0; if (document.pointerLockElement) document.exitPointerLock(); if (playing() && !ui.overlay) openPause(); } }
  function startRun() {
    audio.unlock(); tryOrientationLock();
    const lvl = ui.selectedLevel;
    if (gfx && !gfx.hasLevel(BAL.levels[lvl])) gfx.setLevel(BAL.levels[lvl]);
    sim = createSim(lvl, ui.diff, computeMeta(progress.nodes), progress.unlocked);
    begin(sim, lvl, ui.diff, computeMeta(progress.nodes), progress.unlocked);
    gfx.setLevel(BAL.levels[lvl]); gfx.reset(); ui.reset(); ui.closeOverlay(); ui.showHud();
    speedIdx = 0; ui.setSpeedLabel(1); acc = 0; audio.duck(false); tryLock(); syncOrientation();
    ui.toast(`${BAL.levels[lvl].name} — GUARD THE HEARTSTONE`, 'info');
  }
  function openPause() { if (!playing()) return; ui.openPause(); $('pause-stats').textContent = `${sim.level.name} · WAVE ${sim.wave} · ${sim.stats.kills} KILLS · HEART ${Math.ceil(sim.core.hp)}%`; if (document.pointerLockElement) document.exitPointerLock(); audio.duck(true); }
  function resume() { if (portrait) { openPause(); return; } ui.closeOverlay(); audio.duck(false); tryLock(); }
  function quitToTitle() { sim = createSim(ui.selectedLevel, ui.diff, computeMeta(progress.nodes), progress.unlocked); gfx.reset(); ui.reset(); speedIdx = 0; ui.setSpeedLabel(1); acc = 0; if (document.pointerLockElement) document.exitPointerLock(); audio.duck(false); ui.openTitle(); syncOrientation(); }
  function cycleSpeed() { speedIdx = (speedIdx + 1) % SPEEDS.length; ui.setSpeedLabel(SPEEDS[speedIdx]); audio.event({ type: 'uiOk' }); ui.toast('SPEED ×' + SPEEDS[speedIdx], 'info'); }

  try { const { createGfx } = await import('./gfx.js'); gfx = createGfx(canvas, settings); }
  catch (err) { ui.fatal('The 3D engine could not start (' + (err?.message || 'WebGL unavailable') + '). TITANHOLD needs one online launch to cache assets, and a WebGL2-capable browser.'); window.__titanBooted = true; return; }

  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); ui.fatal('Graphics context lost. Relight the torches.'); });
  window.addEventListener('resize', () => { gfx.resize(); syncOrientation(); });
  window.addEventListener('orientationchange', syncOrientation);
  document.addEventListener('fullscreenchange', () => { syncOrientation(); tryOrientationLock(); });
  if (portraitMQ.addEventListener) portraitMQ.addEventListener('change', syncOrientation); else portraitMQ.addListener?.(syncOrientation);
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && playing() && !ui.overlay && input.device === 'kb' && !coarse && !portrait) openPause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing() && !ui.overlay) openPause(); });
  canvas.addEventListener('click', () => { audio.unlock(); if (playing() && !ui.overlay && !portrait) tryLock(); });

  const RUMBLES = { shot: [.12, 40], enemyHit: [.18, 50], playerHit: [.6, 180], coreHit: [.9, 300], dash: [.25, 80], place: [.3, 120], waveStart: [.4, 250], victory: [.6, 500], defeat: [1, 600], upgrade: [.25, 100], tierUp: [.5, 250], towerDown: [.5, 200] };
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.1, (now - last) / 1000); last = now;
    if (pendingPreview != null && gfx) { const i = pendingPreview; pendingPreview = null; gfx.setLevel(BAL.levels[i]); ui.setPreviewState('DEPTH SHAPED'); }
    input.poll(); const ed = input.edges(), held = input.held();
    if (portrait) acc = 0;
    else {
      if (ed.mute) ui.setMuted(audio.toggleMute());
      if (ed.help && ui.overlay !== 'fatal' && ui.overlay !== 'title') ui.toggleHelp();
      if (ed.select && !ui.overlay && playing()) cycleSpeed();
      if (ed.start) { if (ui.overlay === 'pause') resume(); else if (ui.overlay === 'title') ui.open('descent'); else if (!ui.overlay && playing()) openPause(); }
      if (ui.overlay) { if (ui.overlay === 'title' && ed.escape) { } else if (ed.escape && ui.overlay === 'pause') resume(); else if (ed.escape) ui.back(); else ui.nav(ed, held, dt); }
      else if (playing()) {
        if (ed.escape) openPause();
        else {
          const look = input.look(dt), friction = sim.aimOnTarget ? 1 - .45 * settings.assist * (input.device === 'pad' ? 1 : .4) : 1;
          sim.player.yaw -= look.x * friction; sim.player.pitch = clamp(sim.player.pitch - look.y * friction, -1.45, 1.45);
          gfx.addSway(look.x, look.y);
          const mv = input.move();
          const cmd = { mx: mv.x, my: mv.y, fire: held.fire, firePressed: ed.firePressed, ads: held.ads, sprint: held.sprint, jump: ed.jump, dash: ed.dash, reload: ed.reload, upgrade: ed.upgrade, upgradeAll: ed.upgradeCombo, place: ed.place, cycle: (ed.cycleR ? 1 : 0) - (ed.cycleL ? 1 : 0), defSelect: null, buildToggle: ed.buildToggle, launch: ed.launch, salvageHeld: held.salvage, weaponSwitch: ed.weaponSelect, weaponCycle: ed.weaponCycle, assist: settings.assist, device: input.device };
          acc += dt * SPEEDS[speedIdx]; let steps = 0;
          while (acc >= FDT && steps < 5) {
            update(sim, cmd, FDT);
            cmd.jump = cmd.dash = cmd.reload = cmd.upgrade = cmd.upgradeAll = cmd.place = cmd.firePressed = false;
            cmd.buildToggle = cmd.launch = cmd.weaponCycle = false; cmd.cycle = 0; cmd.weaponSwitch = null;
            acc -= FDT; steps++;
            if (sim.state === 'victory' || sim.state === 'defeat') { acc = 0; break; }
          }
          if (steps === 5) acc = 0;
        }
      }
    }
    if (sim.events.length) {
      for (const e of sim.events) {
        gfx.event(e); audio.event(e); ui.event(e);
        const r = RUMBLES[e.type]; if (r) input.rumble(r[0], r[1]);
        if (e.type === 'victory' || e.type === 'defeat') {
          progress.shards += e.shards;
          if (e.type === 'victory') { const key = sim.level.key; progress.stars[key] = Math.max(progress.stars[key] || 0, e.stars); progress.unlocked = Math.max(progress.unlocked, Math.min(BAL.levels.length, sim.levelIdx + 2)); }
          saveProgress(progress); ui.setProgress(progress); ui.result(e.type, sim, e.shards, e.stars || 0);
          if (document.pointerLockElement) document.exitPointerLock();
        }
      }
      sim.events.length = 0;
    }
    const mode = ui.overlay === 'title' || ui.overlay === 'descent' || ui.overlay === 'meta' || ui.overlay === 'install' ? 'title' : (sim.state === 'victory' || sim.state === 'defeat') ? 'over' : 'play';
    if (!portrait) gfx.render(sim, ui.overlay ? 1 : acc / FDT, dt, mode);
    ui.update(sim, input, dt, mode); audio.update(sim, dt);
  }
  syncOrientation(); requestAnimationFrame(frame); window.__titanBooted = true;

  initPWA({ onState: st => ui.setInstallState(st), onAudit: a => ui.setInstallAudit(a) })
    .then(async p => {
      pwa = p;
      const a = await p.audit();
      if (!a.i192.ok || !a.i512.ok) { try { await p.seedWorkerIcons(drawSigil); } catch (_) { } }
    }).catch(() => { });

  idle(() => {
    gfx.setLevel(BAL.levels[ui.selectedLevel]);
    document.body.classList.add('world-ready');
    ui.setBootDone();
    const queue = BAL.levels.filter(l => !gfx.hasLevel(l));
    const step = () => {
      if (warming) return; warming = true;
      const next = queue.shift();
      if (next) { gfx.setLevel(next); gfx.setLevel(BAL.levels[ui.selectedLevel]); }
      warming = false;
      if (queue.length) idle(step, 900); else ui.setPreviewState('ALL DEPTHS SHAPED');
    };
    if (queue.length) idle(step, 900); else ui.setPreviewState('ALL DEPTHS SHAPED');
  }, 120);
}
boot().catch(err => { const f = $('fatal'); $('fatal-msg').textContent = 'Boot failure: ' + (err?.message || String(err)); f.hidden = false; window.__titanBooted = true; });
