// TITANHOLD — Gamepad API + KB/mouse + touch. Deadzones, curves, edges, rumble.
export class Input {
  constructor(settings) {
    this.cfg = settings; this.device = 'kb'; this.pad = null; this.padName = ''; this.padConnected = false;
    this.prevB = []; this.curB = []; this.axes = [0, 0, 0, 0]; this.keys = new Set(); this.keyEdge = new Set();
    this.mouse = { l: false, r: false, dx: 0, dy: 0 }; this.mEdge = { l: false, r: false }; this.wheel = 0;
    this.touch = { mx: 0, my: 0, fire: false, ads: false, active: false }; this.touchLook = { dx: 0, dy: 0 }; this.touchEdge = new Set();
    this.onDevice = null; this.onPad = null; this.onGesture = null; this._bind();
  }
  _bind() {
    const gameKeys = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyR', 'KeyF', 'KeyB', 'KeyN', 'KeyG', 'KeyV', 'KeyC', 'KeyX', 'KeyH', 'KeyP', 'KeyM', 'KeyU', 'Digit1', 'Digit2', 'Digit3']);
    window.addEventListener('keydown', e => {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') { if (e.code === 'Escape') this.keyEdge.add('Escape'); return; }
      if (this.onGesture) this.onGesture();
      if (!e.repeat) this.keyEdge.add(e.code);
      this.keys.add(e.code); this.setDevice('kb');
      if (gameKeys.has(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.mouse.l = this.mouse.r = false; });
    window.addEventListener('mousemove', e => { if (document.pointerLockElement) { this.mouse.dx += e.movementX; this.mouse.dy += e.movementY; this.setDevice('kb'); } });
    window.addEventListener('mousedown', e => {
      if (this.onGesture) this.onGesture();
      const onUI = e.target.closest && e.target.closest('button,input,select,a,.panel-lg,.diff-card,.def-card,.level-card,.meta-node');
      if (onUI) return;
      if (document.pointerLockElement || e.target.id === 'gl') { if (e.button === 0) { this.mouse.l = true; this.mEdge.l = true; } if (e.button === 2) this.mouse.r = true; this.setDevice('kb'); }
    });
    window.addEventListener('mouseup', e => { if (e.button === 0) this.mouse.l = false; if (e.button === 2) this.mouse.r = false; });
    window.addEventListener('contextmenu', e => { if (e.target.id === 'gl' || document.pointerLockElement) e.preventDefault(); });
    window.addEventListener('wheel', e => { if (document.pointerLockElement || e.target.id === 'gl') { this.wheel += Math.sign(e.deltaY); e.preventDefault(); } }, { passive: false });
    window.addEventListener('gamepadconnected', e => { this.padName = (e.gamepad.id || 'GAMEPAD').replace(/\(.*?\)/g, '').trim().slice(0, 28); this.padConnected = true; if (this.onPad) this.onPad(true, this.padName); });
    window.addEventListener('gamepaddisconnected', () => { this.padConnected = false; if (this.onPad) this.onPad(false, ''); });
    window.addEventListener('touchstart', () => { if (this.onGesture) this.onGesture(); }, { passive: true });
  }
  setDevice(d) { if (this.device !== d) { this.device = d; if (this.onDevice) this.onDevice(d); } }
  poll() {
    let pads = []; try { pads = navigator.getGamepads ? navigator.getGamepads() : []; } catch (_) { }
    let p = null; for (const gp of pads) if (gp && gp.connected) { p = gp; break; }
    const was = this.padConnected; this.padConnected = !!p;
    if (was !== this.padConnected && this.onPad) this.onPad(this.padConnected, this.padName);
    this.pad = p;
    if (!p) { this.prevB = this.curB; this.curB = []; this.axes = [0, 0, 0, 0]; return; }
    this.prevB = this.curB; this.curB = p.buttons.map(b => b.pressed || b.value > .5);
    const [lx, ly] = this.shape(p.axes[0] || 0, p.axes[1] || 0), [rx, ry] = this.shape(p.axes[2] || 0, p.axes[3] || 0);
    this.axes = [lx, ly, rx, ry];
    let active = Math.hypot(lx, ly) > .2 || Math.hypot(rx, ry) > .2;
    if (!active) for (let i = 0; i < this.curB.length; i++) if (this.curB[i] && !this.prevB[i]) { active = true; break; }
    if (active) this.setDevice('pad');
  }
  shape(x, y) { const dz = this.cfg.deadzone, m = Math.hypot(x, y); if (m < dz || m < 1e-4) return [0, 0]; let t = Math.min(1, (m - dz) / (1 - dz)); if (this.cfg.curve === 'expo') t = Math.pow(t, 2.6); else if (this.cfg.curve === 'dynamic') t = Math.pow(t, 1.7); const k = t / m; return [x * k, y * k]; }
  btn(i) { return !!this.curB[i]; }
  edge(i) { return !!(this.curB[i] && !this.prevB[i]); }
  trig(i) { return this.pad && this.pad.buttons[i] ? this.pad.buttons[i].value : 0; }
  edges() {
    const K = this.keyEdge, has = k => K.has(k), T = this.touchEdge;
    const comboNow = this.curB[4] && this.curB[5], comboPrev = this.prevB[4] && this.prevB[5];
    const e = {
      confirm: this.edge(0) || has('Space') || has('Enter') || T.has('jump'),
      cancel: this.edge(1) || has('Backspace'),
      escape: has('Escape'),
      jump: this.edge(0) || has('Space') || T.has('jump'),
      dash: this.edge(1) || has('KeyC') || T.has('dash'),
      // X reloads when nothing is targeted; R always reloads.
      reload: this.edge(2) || has('KeyR') || T.has('reload'),
      // X / G / D-LEFT / touch UP all upgrade the targeted defender.
      upgrade: this.edge(2) || has('KeyX') || has('KeyG') || this.edge(14) || T.has('upgrade'),
      place: this.edge(3) || has('KeyF') || T.has('place'),
      cycleL: this.edge(4) || has('KeyQ') || this.wheel < 0,
      cycleR: this.edge(5) || has('KeyE') || this.wheel > 0,
      firePressed: (this.curB[7] && !this.prevB[7]) || this.mEdge.l || T.has('fire'),
      buildToggle: this.edge(12) || has('KeyB') || T.has('build'),
      launch: this.edge(13) || has('KeyN') || T.has('wave'),
      weaponCycle: this.edge(11) || T.has('weapon'),
      upgradeCombo: (comboNow && !comboPrev) || has('KeyU'),
      weaponSelect: has('Digit1') ? 0 : has('Digit2') ? 1 : has('Digit3') ? 2 : null,
      start: this.edge(9), select: this.edge(8) || has('KeyP'), help: has('Tab') || has('KeyH'), mute: has('KeyM'),
      up: this.edge(12), down: this.edge(13), left: this.edge(14), right: this.edge(15),
    };
    K.clear(); this.mEdge.l = this.mEdge.r = false; this.wheel = 0; T.clear();
    return e;
  }
  held() {
    const k = c => this.keys.has(c);
    return {
      fire: this.trig(7) > .3 || this.mouse.l || this.touch.fire,
      ads: this.trig(6) > .3 || this.mouse.r || this.touch.ads,
      sprint: this.btn(10) || k('ShiftLeft') || k('ShiftRight'),
      salvage: this.btn(15) || k('KeyV'),
      up: this.btn(12) || k('ArrowUp') || k('KeyW') || this.axes[1] < -.55,
      down: this.btn(13) || k('ArrowDown') || k('KeyS') || this.axes[1] > .55,
      left: this.btn(14) || k('ArrowLeft') || k('KeyA') || this.axes[0] < -.55,
      right: this.btn(15) || k('ArrowRight') || k('KeyD') || this.axes[0] > .55,
    };
  }
  move() { let x = this.axes[0], y = -this.axes[1]; if (this.keys.has('KeyW')) y += 1; if (this.keys.has('KeyS')) y -= 1; if (this.keys.has('KeyD')) x += 1; if (this.keys.has('KeyA')) x -= 1; if (this.touch.active) { x += this.touch.mx; y += -this.touch.my; } const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; } return { x, y }; }
  look(dt) {
    const c = this.cfg; let x = 0, y = 0;
    if (this.pad) { const rx = this.axes[2], ry = this.axes[3], boost = Math.hypot(rx, ry) > .9 ? 1.55 : 1; x += rx * 3.1 * c.sensX * boost * dt; y += ry * 3.1 * c.sensY * boost * dt; }
    x += this.mouse.dx * .0021 * c.sensX; y += this.mouse.dy * .0021 * c.sensY;
    x += this.touchLook.dx * .0042 * c.sensX; y += this.touchLook.dy * .0042 * c.sensY;
    this.mouse.dx = this.mouse.dy = 0; this.touchLook.dx = this.touchLook.dy = 0;
    if (c.invertY) y = -y;
    return { x, y };
  }
  rumble(str, dur) { if (!this.cfg.vibration || !this.pad) return; const a = this.pad.vibrationActuator; if (a && a.playEffect) { try { a.playEffect('dual-rumble', { duration: dur, strongMagnitude: Math.min(1, str), weakMagnitude: Math.min(1, str * .6) }).catch(() => { }); } catch (_) { } } }
  attachTouch(dom) {
    const stick = dom.stick, nub = dom.nub, look = dom.look;
    let sid = null, lid = null, ox = 0, oy = 0, lx = 0, ly = 0;
    stick.addEventListener('pointerdown', e => { sid = e.pointerId; stick.setPointerCapture(sid); const r = stick.getBoundingClientRect(); ox = r.left + r.width / 2; oy = r.top + r.height / 2; this.touch.active = true; this.setDevice('kb'); e.preventDefault(); });
    stick.addEventListener('pointermove', e => { if (e.pointerId !== sid) return; let dx = e.clientX - ox, dy = e.clientY - oy; const m = Math.hypot(dx, dy), max = 46; if (m > max) { dx *= max / m; dy *= max / m; } nub.style.transform = `translate(${dx}px,${dy}px)`; this.touch.mx = dx / max; this.touch.my = dy / max; });
    const stickEnd = e => { if (e.pointerId !== sid) return; sid = null; this.touch.mx = this.touch.my = 0; this.touch.active = false; nub.style.transform = 'translate(0,0)'; };
    stick.addEventListener('pointerup', stickEnd); stick.addEventListener('pointercancel', stickEnd);
    look.addEventListener('pointerdown', e => { lid = e.pointerId; lx = e.clientX; ly = e.clientY; look.setPointerCapture(lid); e.preventDefault(); });
    look.addEventListener('pointermove', e => { if (e.pointerId !== lid) return; this.touchLook.dx += e.clientX - lx; this.touchLook.dy += e.clientY - ly; lx = e.clientX; ly = e.clientY; });
    const lookEnd = e => { if (e.pointerId === lid) lid = null; };
    look.addEventListener('pointerup', lookEnd); look.addEventListener('pointercancel', lookEnd);
    const bindBtn = (el, key, toggle) => {
      if (!el) return;
      el.addEventListener('pointerdown', e => { e.preventDefault(); if (toggle) this.touch[key] = !this.touch[key]; else { this.touch[key] = true; this.touchEdge.add(key); } if (key === 'ads') el.style.background = this.touch.ads ? 'rgba(255,179,71,.4)' : ''; });
      const up = () => { if (!toggle) this.touch[key] = false; };
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', up);
    };
    bindBtn(dom.fire, 'fire'); bindBtn(dom.jump, 'jump'); bindBtn(dom.dash, 'dash'); bindBtn(dom.reload, 'reload');
    bindBtn(dom.place, 'place'); bindBtn(dom.build, 'build'); bindBtn(dom.wave, 'wave'); bindBtn(dom.ads, 'ads', true);
    bindBtn(dom.weapon, 'weapon'); bindBtn(dom.upgrade, 'upgrade');
  }
}
