// ============================================================
// TITANHOLD — WebAudio synth: SFX + generative score + ambience.
// ============================================================
export function createAudio(settings) {
  let ctx = null, master, sfxG, musG, ambG, comp, delay, delayFb;
  let muted = false, ducked = false;
  const last = {};
  const A = {
    muted: false,
    unlock() {
      if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
      try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) { return; }
      comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 6;
      master = ctx.createGain(); master.connect(comp); comp.connect(ctx.destination);
      sfxG = ctx.createGain(); sfxG.connect(master);
      musG = ctx.createGain(); musG.connect(master);
      ambG = ctx.createGain(); ambG.connect(master);
      delay = ctx.createDelay(1); delay.delayTime.value = 0.29;
      delayFb = ctx.createGain(); delayFb.gain.value = 0.32;
      delay.connect(delayFb); delayFb.connect(delay); delay.connect(musG);
      A.setVolumes();
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260; lp.Q.value = 1.2;
      const dg = ctx.createGain(); dg.gain.value = 0.05;
      for (const f of [55, 55.7, 110.4]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(lp); o.start(); }
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
      const lfoG = ctx.createGain(); lfoG.gain.value = 90;
      lfo.connect(lfoG); lfoG.connect(lp.frequency); lfo.start();
      lp.connect(dg); dg.connect(ambG);
      nextNote = ctx.currentTime + 0.1;
    },
    setVolumes() {
      if (!ctx) return;
      master.gain.setTargetAtTime(muted ? 0 : settings.master, ctx.currentTime, 0.03);
      sfxG.gain.setTargetAtTime(settings.sfx, ctx.currentTime, 0.03);
      musG.gain.setTargetAtTime(settings.music * (ducked ? 0.35 : 1), ctx.currentTime, 0.1);
      ambG.gain.setTargetAtTime(settings.music * 0.8, ctx.currentTime, 0.1);
    },
    toggleMute() { muted = !muted; A.muted = muted; A.setVolumes(); return muted; },
    duck(on) { ducked = on; A.setVolumes(); },
  };
  function tone(o) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + (o.at || 0);
    const osc = ctx.createOscillator(); osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f0, t);
    if (o.f1) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t + o.dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.vol || 0.2, t + (o.attack || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    osc.connect(g); g.connect(o.dest || sfxG);
    osc.start(t); osc.stop(t + o.dur + 0.05);
  }
  function noise(o) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + (o.at || 0);
    const len = Math.max(1, Math.floor(ctx.sampleRate * o.dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = o.ft || 'lowpass';
    f.frequency.setValueAtTime(o.f0 || 1200, t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(Math.max(30, o.f1), t + o.dur);
    f.Q.value = o.q || 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(o.vol || 0.25, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    src.connect(f); f.connect(g); g.connect(o.dest || sfxG);
    src.start(t);
  }
  function throttle(key, ms) { const n = performance.now(); if (last[key] && n - last[key] < ms) return false; last[key] = n; return true; }
  const S = {
    shot() { if (!throttle('shot', 40)) return; tone({ type: 'square', f0: 880, f1: 240, dur: 0.07, vol: 0.10 }); noise({ ft: 'highpass', f0: 2400, dur: 0.05, vol: 0.07 }); },
    hit() { if (!throttle('hit', 35)) return; tone({ type: 'triangle', f0: 1500, f1: 900, dur: 0.045, vol: 0.09 }); },
    kill() { if (!throttle('kill', 60)) return; tone({ type: 'triangle', f0: 620, f1: 930, dur: 0.09, vol: 0.13 }); tone({ type: 'square', f0: 1240, f1: 1860, dur: 0.07, vol: 0.05, at: 0.05 }); },
    bossKill() { tone({ type: 'sawtooth', f0: 200, f1: 60, dur: 0.7, vol: 0.3 }); noise({ f0: 2400, f1: 120, dur: 0.8, vol: 0.35 }); },
    explode() { if (!throttle('explode', 90)) return; noise({ f0: 1600, f1: 90, dur: 0.45, vol: 0.3 }); tone({ type: 'sine', f0: 130, f1: 40, dur: 0.4, vol: 0.3 }); },
    zap() { if (!throttle('zap', 70)) return; tone({ type: 'sawtooth', f0: 1500, f1: 180, dur: 0.09, vol: 0.11 }); noise({ ft: 'bandpass', f0: 3000, dur: 0.06, vol: 0.08, q: 3 }); },
    cryo() { if (!throttle('cryo', 120)) return; tone({ type: 'sine', f0: 900, f1: 1500, dur: 0.22, vol: 0.07 }); tone({ type: 'sine', f0: 1350, f1: 2100, dur: 0.2, vol: 0.04, at: 0.03 }); },
    venom() { if (!throttle('venom', 140)) return; noise({ ft: 'bandpass', f0: 480, f1: 260, dur: 0.14, vol: 0.08, q: 2 }); },
    thump() { if (!throttle('thump', 100)) return; tone({ type: 'sine', f0: 180, f1: 60, dur: 0.16, vol: 0.16 }); },
    place() { tone({ type: 'sine', f0: 160, f1: 70, dur: 0.16, vol: 0.22 }); tone({ type: 'triangle', f0: 780, f1: 1170, dur: 0.14, vol: 0.1, at: 0.07 }); },
    upgrade() { [523, 659, 784].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.12, vol: 0.11, at: i * 0.07 })); },
    repair() { tone({ type: 'triangle', f0: 660, f1: 990, dur: 0.16, vol: 0.1 }); },
    salvage() { tone({ type: 'square', f0: 900, f1: 450, dur: 0.14, vol: 0.08 }); tone({ type: 'square', f0: 1200, f1: 1800, dur: 0.08, vol: 0.05, at: 0.1 }); },
    error() { if (!throttle('error', 150)) return; tone({ type: 'square', f0: 140, dur: 0.09, vol: 0.12 }); tone({ type: 'square', f0: 110, dur: 0.11, vol: 0.12, at: 0.11 }); },
    reload() { tone({ type: 'square', f0: 500, dur: 0.03, vol: 0.08 }); tone({ type: 'square', f0: 700, dur: 0.03, vol: 0.08, at: 0.5 }); tone({ type: 'square', f0: 950, f1: 1200, dur: 0.06, vol: 0.1, at: 1.15 }); },
    reloadDone() { tone({ type: 'square', f0: 1100, f1: 1500, dur: 0.05, vol: 0.07 }); },
    dash() { noise({ ft: 'bandpass', f0: 500, f1: 2600, dur: 0.18, vol: 0.14, q: 1.4 }); },
    jump() { noise({ ft: 'bandpass', f0: 700, f1: 1400, dur: 0.1, vol: 0.06 }); },
    land() { tone({ type: 'sine', f0: 140, f1: 55, dur: 0.12, vol: 0.14 }); },
    hurt() { if (!throttle('hurt', 200)) return; tone({ type: 'sawtooth', f0: 220, f1: 80, dur: 0.2, vol: 0.2 }); noise({ f0: 800, f1: 150, dur: 0.2, vol: 0.15 }); },
    down() { tone({ type: 'sawtooth', f0: 300, f1: 50, dur: 0.8, vol: 0.28 }); },
    respawn() { [440, 554, 659, 880].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.1, vol: 0.09, at: i * 0.06 })); },
    coreAlarm() { if (!throttle('alarm', 500)) return; tone({ type: 'square', f0: 620, f1: 900, dur: 0.28, vol: 0.12 }); tone({ type: 'square', f0: 900, f1: 620, dur: 0.28, vol: 0.12, at: 0.3 }); noise({ f0: 900, f1: 100, dur: 0.5, vol: 0.2 }); },
    horn() { tone({ type: 'sawtooth', f0: 110, dur: 0.7, vol: 0.18, attack: 0.06 }); tone({ type: 'sawtooth', f0: 165, dur: 0.7, vol: 0.14, attack: 0.06 }); noise({ ft: 'bandpass', f0: 300, dur: 0.5, vol: 0.08, q: 2 }); },
    clear() { [523, 659, 784, 1047].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.16, vol: 0.11, at: i * 0.09 })); },
    coin() { if (!throttle('coin', 100)) return; tone({ type: 'square', f0: 1320, f1: 1980, dur: 0.07, vol: 0.06 }); },
    uiMove() { if (!throttle('ui', 40)) return; tone({ type: 'triangle', f0: 700, dur: 0.04, vol: 0.06 }); },
    uiOk() { tone({ type: 'triangle', f0: 900, f1: 1350, dur: 0.08, vol: 0.08 }); },
    spawn() { if (!throttle('spawn', 150)) return; tone({ type: 'sawtooth', f0: 90, f1: 180, dur: 0.2, vol: 0.05 }); },
    victory() { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.3, vol: 0.12, at: i * 0.13 })); },
    defeat() { [392, 330, 262, 196].forEach((f, i) => tone({ type: 'sawtooth', f0: f, dur: 0.45, vol: 0.12, at: i * 0.22 })); },
    heartbeat() { tone({ type: 'sine', f0: 70, f1: 45, dur: 0.14, vol: 0.22 }); tone({ type: 'sine', f0: 65, f1: 42, dur: 0.12, vol: 0.16, at: 0.22 }); },
    titanEmber() { tone({ type: 'sawtooth', f0: 90, f1: 240, dur: 0.6, vol: 0.3, attack: 0.02 }); noise({ f0: 1800, f1: 300, dur: 0.7, vol: 0.3 }); },
    titanAegis() { tone({ type: 'sine', f0: 300, f1: 900, dur: 0.5, vol: 0.2 }); tone({ type: 'triangle', f0: 600, f1: 1200, dur: 0.5, vol: 0.12, at: 0.05 }); },
    titanStorm() { tone({ type: 'sawtooth', f0: 1800, f1: 120, dur: 0.4, vol: 0.25 }); noise({ ft: 'bandpass', f0: 4000, dur: 0.3, vol: 0.2, q: 2 }); },
    titanUpgrade() { [392, 523, 659, 784, 1047].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.16, vol: 0.12, at: i * 0.08 })); },
    metaBuy() { [659, 880, 1175].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.14, vol: 0.12, at: i * 0.07 })); tone({ type: 'square', f0: 1568, f1: 2093, dur: 0.1, vol: 0.06, at: 0.2 }); },
    shards() { [880, 1175, 1568].forEach((f, i) => tone({ type: 'square', f0: f, f1: f * 1.5, dur: 0.1, vol: 0.07, at: i * 0.09 })); },
  };
  A.event = e => {
    if (!ctx) return;
    switch (e.type) {
      case 'shot': S.shot(); break;
      case 'enemyHit': S.hit(); if (e.kill) S.kill(); break;
      case 'enemyDeath': if (e.boss) S.bossKill(); else if (throttle('deathS', 70)) noise({ f0: 900, f1: 180, dur: 0.18, vol: 0.1 }); S.coin(); break;
      case 'splash': S.explode(); break;
      case 'towerDown': S.explode(); break;
      case 'chain': S.zap(); break;
      case 'cryo': S.cryo(); break;
      case 'venom': S.venom(); break;
      case 'towerShot': if (e.kind === 'mortar') S.thump(); break;
      case 'stomp': S.thump(); break;
      case 'towerHit': if (throttle('tHit', 150)) tone({ type: 'square', f0: 240, f1: 120, dur: 0.07, vol: 0.08 }); break;
      case 'place': S.place(); break;
      case 'upgrade': S.upgrade(); break;
      case 'repair': S.repair(); break;
      case 'salvage': S.salvage(); break;
      case 'error': S.error(); break;
      case 'reload': S.reload(); break;
      case 'reloadDone': S.reloadDone(); break;
      case 'dash': S.dash(); break;
      case 'jump': S.jump(); break;
      case 'land': S.land(); break;
      case 'playerHit': S.hurt(); break;
      case 'playerDown': S.down(); break;
      case 'respawn': S.respawn(); break;
      case 'coreHit': S.coreAlarm(); break;
      case 'shieldHit': S.cryo(); break;
      case 'waveStart': S.horn(); break;
      case 'waveClear': S.clear(); break;
      case 'earlyBonus': S.coin(); break;
      case 'bpCycle': S.uiMove(); break;
      case 'buildMode': S.uiOk(); break;
      case 'spawn': S.spawn(); break;
      case 'victory': S.victory(); S.shards(); break;
      case 'defeat': S.defeat(); S.shards(); break;
      case 'titanAbility': if (e.form === 'ember') S.titanEmber(); else if (e.form === 'aegis') S.titanAegis(); else S.titanStorm(); break;
      case 'titanUpgrade': S.titanUpgrade(); break;
      case 'metaBuy': S.metaBuy(); break;
      case 'uiMove': S.uiMove(); break;
      case 'uiOk': S.uiOk(); break;
    }
  };
  let nextNote = 0, step = 0, combat = false, heartT = 0;
  const bass = [55, 55, 65.4, 49];
  const arp = [220, 261.6, 329.6, 392, 246.9, 293.7, 440, 329.6];
  A.update = (sim, dt) => {
    if (!ctx || ctx.state !== 'running') return;
    combat = sim && sim.state === 'combat';
    const coreLow = sim && sim.core.hp / sim.core.max < 0.3 && combat;
    if (coreLow) { heartT -= dt; if (heartT <= 0) { heartT = 1.25; S.heartbeat(); } }
    const stepDur = combat ? 0.21 : 0.32;
    while (nextNote < ctx.currentTime + 0.14) {
      const t = Math.max(nextNote, ctx.currentTime);
      const at = t - ctx.currentTime;
      if (step % 4 === 0) tone({ type: 'sawtooth', f0: bass[(step >> 2) % 4], dur: stepDur * 3.4, vol: combat ? 0.11 : 0.07, attack: 0.02, at, dest: musG });
      if (combat || step % 2 === 0) {
        const n = arp[(step * 3 + ((step / 8) | 0)) % arp.length];
        const o = { type: 'triangle', f0: n * (combat ? 2 : 1), dur: 0.16, vol: combat ? 0.055 : 0.035, at, dest: musG };
        tone(o); tone({ ...o, dest: delay, vol: o.vol * 0.8 });
      }
      if (combat && step % 2 === 1) noise({ ft: 'highpass', f0: 6000, dur: 0.03, vol: 0.03, at, dest: musG });
      nextNote += stepDur; step++;
    }
  };
  return A;
}
