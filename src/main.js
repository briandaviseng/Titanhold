// ============================================================
// TITANHOLD — bootstrap & fixed-step loop. Maps, Titans, meta.
// ============================================================
import { BAL } from './balance.js';
import { createSim, begin, update, continueEndless, computeMeta } from './sim.js';
import { Input } from './input.js';
import { createAudio } from './audio.js';
import { createUI } from './ui.js';

const DEFAULTS = { sensX: 1, sensY: 0.85, deadzone: 0.12, curve: 'dynamic', invertY: false, assist: 0.65, vibration: true, fov: 78, quality: 'high', showFps: false, master: 0.8, sfx: 0.9, music: 0.55 };
const SPEEDS = [1, 1.5, 2];
const FDT = 1 / 60;
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

function loadSettings() { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('titanhold.settings.v1') || '{}') }; } catch (_) { return { ...DEFAULTS }; } }
function saveSettings(s) { try { localStorage.setItem('titanhold.settings.v1', JSON.stringify(s)); } catch (_) { /* noop */ } }
function loadMeta() { try { return { shards: 0, nodes: {}, ...JSON.parse(localStorage.getItem('titanhold.meta.v1') || '{}') }; } catch (_) { return { shards: 0, nodes: {} }; } }
function saveMeta(m) { try { localStorage.setItem('titanhold.meta.v1', JSON.stringify(m)); } catch (_) { /* noop */ } }

async function boot() {
  const settings = loadSettings();
  const meta = loadMeta();
  const canvas = $('gl');
  const input = new Input(settings);
  const audio = createAudio(settings);
  let gfx = null, sim = createSim('veteran', 'crucible', 'ember', computeMeta(meta.nodes));
  let speedIdx = 0, acc = 0, last = performance.now(), deferredInstall = null;
  const coarse = matchMedia('(pointer:coarse)').matches;
  const smallScreen = Math.min(screen.width || 9999, screen.height || 9999) < 900;
  const portraitMQ = matchMedia('(orientation: portrait)');
  let portrait = portraitMQ.matches;

  const ui = createUI(settings, {
    onLaunch: () => startRun(),
    onResume: () => resume(),
    onRestart: () => startRun(),
    onQuit: () => quitToTitle(),
    onEndless: () => { continueEndless(sim); ui.closeOverlay(); ui.showHud(); tryLock(); },
    onSpeed: () => cycleSpeed(),
    onMenu: () => { if (ui.overlay === 'pause') resume(); else if (!ui.overlay && playing()) openPause(); },
    onMute: () => ui.setMuted(audio.toggleMute()),
    onSetting: (key, val) => { settings[key] = val; saveSettings(settings); applySettings(key); },
    onResetSettings: () => { Object.assign(settings, DEFAULTS); saveSettings(settings); applySettings(); ui.toast('SETTINGS RESET', 'info'); },
    onBpSelect: i => { if (playing() && !ui.overlay) sim.bpIndex = i; },
    onUiSound: t => audio.event({ type: t }),
    onPreview: (mapKey, titanKey) => { const m = BAL.maps.find(x => x.key === mapKey), t = BAL.titans.find(x => x.key === titanKey); if (gfx && m && t) gfx.setMap(m, t); },
    onMetaBuy: id => {
      let node = null;
      for (const br of BAL.metaTree) for (const n of br.nodes) if (n.id === id) node = n;
      if (!node || meta.nodes[id]) return;
      if (node.req && !meta.nodes[node.req]) return;
      if (meta.shards < node.cost) { audio.event({ type: 'error' }); return; }
      meta.shards -= node.cost; meta.nodes[id] = true; saveMeta(meta);
      audio.event({ type: 'metaBuy' }); ui.event({ type: 'metaBuy' });
      ui.setMeta(meta);
    },
  });
  ui.setMeta(meta);
  input.attachTouch({
    stick: $('t-stick'), nub: $('t-nub'), look: $('t-look'), fire: $('t-fire'), jump: $('t-jump'), dash: $('t-dash'),
    reload: $('t-reload'), place: $('t-place'), build: $('t-build'), wave: $('t-wave'), ads: $('t-ads'), titan: $('t-titan'),
  });
  input.onDevice = d => ui.setDevice(d);
  input.onPad = (connected, name) => ui.setPadStatus(connected, name);
  input.onGesture = () => audio.unlock();
  ui.setDevice('kb');
  ui.setSpeedLabel(1);

  const playing = () => sim.state === 'prep' || sim.state === 'combat';
  function applySettings(key) {
    if (!key || key === 'quality') gfx?.setQuality(settings.quality);
    if (!key || key === 'fov') gfx?.setFov(settings.fov);
    audio.setVolumes();
  }
  function tryLock() {
    if (input.device === 'kb' && !coarse && !document.pointerLockElement) {
      try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (_) { /* noop */ }
    }
  }
  async function tryLandscapeLock() {
    if (!coarse || !smallScreen) return;
    try { if (!document.fullscreenElement && document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen(); } catch (_) { /* noop */ }
    try { if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape'); } catch (_) { /* noop */ }
  }
  function syncOrientation() {
    portrait = portraitMQ.matches;
    $('rotate').hidden = !portrait;
    document.body.classList.toggle('portrait', portrait);
    if (portrait) { acc = 0; if (document.pointerLockElement) document.exitPointerLock(); if (playing() && !ui.overlay) openPause(); }
  }
  function startRun() {
    audio.unlock(); tryLandscapeLock();
    const { map, titan, diff } = ui.loadout;
    sim = createSim(diff, map, titan, computeMeta(meta.nodes));
    begin(sim, diff, map, titan, computeMeta(meta.nodes));
    const m = BAL.maps.find(x => x.key === map), t = BAL.titans.find(x => x.key === titan);
    gfx.setMap(m, t);
    gfx.reset(); ui.reset();
    ui.closeOverlay(); ui.showHud();
    speedIdx = 0; ui.setSpeedLabel(1); acc = 0;
    audio.duck(false);
    tryLock(); syncOrientation();
    ui.toast(`${t.name} ONLINE — DEFEND THE CORE`, 'info');
  }
  function openPause() {
    if (!playing()) return;
    ui.openPause();
    $('pause-stats').textContent = `WAVE ${sim.wave} · ${sim.stats.kills} KILLS · CORE ${Math.ceil(sim.core.hp)}% · ${sim.credits}c`;
    if (document.pointerLockElement) document.exitPointerLock();
    audio.duck(true);
  }
  function resume() { if (portrait) { openPause(); return; } ui.closeOverlay(); audio.duck(false); tryLock(); }
  function quitToTitle() {
    sim = createSim(ui.loadout.diff, ui.loadout.map, ui.loadout.titan, computeMeta(meta.nodes));
    gfx.reset(); ui.reset();
    speedIdx = 0; ui.setSpeedLabel(1); acc = 0;
    if (document.pointerLockElement) document.exitPointerLock();
    audio.duck(false);
    ui.openTitle(); syncOrientation();
  }
  function cycleSpeed() { speedIdx = (speedIdx + 1) % SPEEDS.length; ui.setSpeedLabel(SPEEDS[speedIdx]); audio.event({ type: 'uiOk' }); ui.toast('GAME SPEED ×' + SPEEDS[speedIdx], 'info'); }

  try {
    const { createGfx } = await import('./gfx.js');
    gfx = createGfx(canvas, settings);
    gfx.setMap(BAL.maps[0], BAL.titans[0]);
  } catch (err) {
    ui.fatal('The 3D engine could not start (' + (err && err.message ? err.message : 'WebGL unavailable') + '). TITANHOLD needs one online launch to cache assets, and a WebGL2-capable browser.');
    window.__titanBooted = true;
    return;
  }
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); ui.fatal('Graphics context lost. Reload to redeploy.'); });
  window.addEventListener('resize', () => { gfx.resize(); syncOrientation(); });
  window.addEventListener('orientationchange', syncOrientation);
  document.addEventListener('fullscreenchange', syncOrientation);
  if (portraitMQ.addEventListener) portraitMQ.addEventListener('change', syncOrientation);
  else if (portraitMQ.addListener) portraitMQ.addListener(syncOrientation);
  if (coarse && document.fullscreenEnabled) { $('rotate-fs').hidden = false; $('rotate-fs').addEventListener('click', () => { audio.unlock(); tryLandscapeLock(); }); }
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && playing() && !ui.overlay && input.device === 'kb' && !coarse && !portrait) openPause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing() && !ui.overlay) openPause(); });
  canvas.addEventListener('click', () => { audio.unlock(); if (playing() && !ui.overlay && !portrait) tryLock(); });
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); deferredInstall = e;
    ui.setInstall(async () => { if (!deferredInstall) return; deferredInstall.prompt(); await deferredInstall.userChoice.catch(() => {}); deferredInstall = null; ui.hideInstall(); });
  });
  window.addEventListener('appinstalled', () => ui.hideInstall());
  if (matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches) ui.hideInstall();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).then(() => navigator.serviceWorker.ready).then(() => ui.offlineReady()).catch(() => {});
  }

  const RUMBLES = { shot: [0.1, 35], enemyHit: [0.18, 50], playerHit: [0.6, 180], coreHit: [0.9, 300], dash: [0.25, 80], place: [0.3, 120], waveStart: [0.4, 250], victory: [0.6, 500], defeat: [1, 600], upgrade: [0.25, 100], towerDown: [0.5, 200], titanAbility: [0.8, 350], titanUpgrade: [0.4, 200] };

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    input.poll();
    const ed = input.edges();
    const held = input.held();

    if (portrait) { acc = 0; }
    else {
      if (ed.mute) ui.setMuted(audio.toggleMute());
      if (ed.help && ui.overlay !== 'fatal' && ui.overlay !== 'title') ui.toggleHelp();
      if (ed.select && !ui.overlay && playing()) cycleSpeed();
      if (ed.start) {
        if (ui.overlay === 'pause') resume();
        else if (ui.overlay === 'title') ui.open('loadout');
        else if (!ui.overlay && playing()) openPause();
      }
      if (ui.overlay) {
        if (ui.overlay === 'title' && ed.escape) { /* stay */ }
        else if (ed.escape && ui.overlay === 'pause') resume();
        else if (ed.escape) ui.back();
        else ui.nav(ed, held, dt);
      } else if (playing()) {
        if (ed.escape) openPause();
        else {
          const look = input.look(dt);
          const friction = sim.aimOnTarget ? 1 - 0.45 * settings.assist * (input.device === 'pad' ? 1 : 0.4) : 1;
          sim.player.yaw -= look.x * friction;
          sim.player.pitch = clamp(sim.player.pitch - look.y * friction, -1.45, 1.45);
          gfx.addSway(look.x, look.y);
          const mv = input.move();
          const cmd = {
            mx: mv.x, my: mv.y,
            fire: held.fire, firePressed: ed.firePressed, ads: held.ads, sprint: held.sprint,
            jump: ed.jump, dash: ed.dash, reload: ed.reload, upgrade: ed.reload, place: ed.place,
            cycle: (ed.cycleR ? 1 : 0) - (ed.cycleL ? 1 : 0), bpSelect: ed.bp,
            buildToggle: ed.buildToggle, launch: ed.launch, repair: ed.repair, salvageHeld: held.salvage,
            titanAbility: ed.titanAbility, assist: settings.assist, device: input.device,
          };
          acc += dt * SPEEDS[speedIdx];
          let steps = 0;
          while (acc >= FDT && steps < 5) {
            update(sim, cmd, FDT);
            cmd.jump = cmd.dash = cmd.reload = cmd.upgrade = cmd.place = cmd.firePressed = false;
            cmd.buildToggle = cmd.launch = cmd.repair = cmd.titanAbility = false; cmd.cycle = 0; cmd.bpSelect = null;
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
          meta.shards += e.shards; saveMeta(meta); ui.setMeta(meta);
          ui.result(e.type, sim, e.shards);
          if (document.pointerLockElement) document.exitPointerLock();
        }
      }
      sim.events.length = 0;
    }
    const mode = ui.overlay === 'title' || ui.overlay === 'loadout' || ui.overlay === 'meta' ? 'title' : (sim.state === 'victory' || sim.state === 'defeat') ? 'over' : 'play';
    if (!portrait) gfx.render(sim, ui.overlay ? 1 : acc / FDT, dt, mode);
    ui.update(sim, input, dt, mode);
    audio.update(sim, dt);
  }
  syncOrientation();
  requestAnimationFrame(frame);
  window.__titanBooted = true;
}
boot().catch(err => {
  const f = $('fatal');
  $('fatal-msg').textContent = 'Boot failure: ' + (err && err.message ? err.message : String(err));
  f.hidden = false;
  window.__titanBooted = true;
});
