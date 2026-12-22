// TITANHOLD — decoupled simulation. Pure logic, no THREE.
// Ground structures authored in BAL.levels[].props are solid: the player and
// every hitscan collide with boulders, stalagmites, crystals, pillars, braziers
// and gate jambs exactly where they are drawn.
import { BAL } from './balance.js';
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const approach = (v, t, d) => v < t ? Math.min(t, v + d) : Math.max(t, v - d);
function mulberry(s) { let a = s >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const faceYaw = (dx, dz) => Math.atan2(-dx, -dz);
function angDiff(a, b) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
export const DEFAULT_META = { playerDmg: 1, towerDmg: 1, critMul: 1, bossDmg: 1, coreHp: 0, regen: 1, dashCd: 1, towerHp: 1, startGold: 0, bounty: 1, shardGain: 1, waveBonus: 0 };
export function computeMeta(owned) { const b = { ...DEFAULT_META }; for (const br of BAL.metaTree) for (const n of br.nodes) { if (!owned[n.id]) continue; for (const [k, v] of Object.entries(n.effect)) { if (k === 'coreHp' || k === 'startGold' || k === 'waveBonus') b[k] += v; else b[k] *= v; } } return b; }
export function defenderStats(kind, level) {
  const d = BAL.defenders[kind];
  const st = { dmg: d.dmg, range: d.range, rate: d.rate, splash: d.splash || 0, chain: d.chain || 0, slowMul: d.slow ? d.slow.mul : 1 };
  for (let i = 0; i < level - 1 && i < d.levels.length; i++) { const u = d.levels[i]; st.dmg *= 1.28; st.range *= 1.05; st.rate *= 1.08; st.splash *= u.splash || 1; st.chain += u.chain || 0; st.slowMul *= u.slowMul || 1; }
  return st;
}
export const tierOf = l => Math.min(3, Math.ceil(l / 3));
export const lvInTier = l => ((l - 1) % 3) + 1;
export function aimDir(p) { const cp = Math.cos(p.pitch); return { x: -Math.sin(p.yaw) * cp, y: Math.sin(p.pitch), z: -Math.cos(p.yaw) * cp }; }
function norm(v) { const l = Math.hypot(v.x, v.y, v.z) || 1; return { x: v.x / l, y: v.y / l, z: v.z / l }; }
function angleBetween(a, b) { const cx = a.y * b.z - a.z * b.y, cy = a.z * b.x - a.x * b.z, cz = a.x * b.y - a.y * b.x; return Math.atan2(Math.hypot(cx, cy, cz), a.x * b.x + a.y * b.y + a.z * b.z); }
function raySphere(o, d, c, r) { const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z; const b = ox * d.x + oy * d.y + oz * d.z, cc = ox * ox + oy * oy + oz * oz - r * r, h = b * b - cc; if (h < 0) return null; const t = -b - Math.sqrt(h); if (t > .01) return t; const t2 = -b + Math.sqrt(h); return t2 > .01 ? t2 : null; }
function rayBox(o, d, mn, mx) { let tmin = .01, tmax = 1e9; const oa = [o.x, o.y, o.z], da = [d.x, d.y, d.z]; for (let i = 0; i < 3; i++) { if (Math.abs(da[i]) < 1e-8) { if (oa[i] < mn[i] || oa[i] > mx[i]) return null; continue; } let t1 = (mn[i] - oa[i]) / da[i], t2 = (mx[i] - oa[i]) / da[i]; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; } tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); if (tmin > tmax) return null; } return tmin; }
function rayCyl(o, d, c) {
  const ox = o.x - c.x, oz = o.z - c.z, a = d.x * d.x + d.z * d.z;
  if (a < 1e-9) return null;
  const b = 2 * (ox * d.x + oz * d.z), cc = ox * ox + oz * oz - c.r * c.r, h = b * b - 4 * a * cc;
  if (h < 0) return null;
  const s = Math.sqrt(h); let t = (-b - s) / (2 * a);
  if (t < .01) t = (-b + s) / (2 * a);
  if (t < .01) return null;
  const y = o.y + d.y * t;
  return (y >= c.y0 && y <= c.y1) ? t : null;
}
function jitterDir(d, sp, rand) { if (sp <= 0) return d; let ux = 0, uy = 1, uz = 0; if (Math.abs(d.y) > .95) { ux = 1; uy = 0; } let rx = d.y * uz - d.z * uy, ry = d.z * ux - d.x * uz, rz = d.x * uy - d.y * ux; const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl; const vx = d.y * rz - d.z * ry, vy = d.z * rx - d.x * rz, vz = d.x * ry - d.y * rx; const a = rand() * TAU, r = sp * Math.sqrt(rand()); return norm({ x: d.x + (rx * Math.cos(a) + vx * Math.sin(a)) * r, y: d.y + (ry * Math.cos(a) + vy * Math.sin(a)) * r, z: d.z + (rz * Math.cos(a) + vz * Math.sin(a)) * r }); }
function makePlayer(sp) { const P = BAL.player, s = sp || P.spawn; return { x: s.x, z: s.z, feet: 0, px: s.x, pz: s.z, pfeet: 0, vx: 0, vz: 0, vy: 0, yaw: s.yaw || 0, pitch: 0, hp: P.hp, maxHp: P.hp, grounded: true, wIdx: 0, weapons: BAL.weapons.map(ww => ({ ammo: ww.mag, reloading: false, reloadT: 0 })), fireCd: 0, bloom: 0, ads: 0, dashT: 0, dashCd: 0, dashDx: 0, dashDz: -1, deadT: 0, lastHurt: -99, walkT: 0, moving: false, sprinting: false }; }

function buildStatics(level) {
  const A = level.arena, P = level.props || {}, obstacles = [], grounds = [], solids = [];
  const voidLv = !!level.env.void, C = A.core;
  for (const p of A.platforms) { const o = { minX: p.x, maxX: p.x + p.w, minZ: p.z, maxZ: p.z + p.d, top: p.h }; obstacles.push(o); grounds.push({ type: 'box', ...o }); }
  for (const b of A.blocks) { const o = { minX: b.x, maxX: b.x + b.w, minZ: b.z, maxZ: b.z + b.d, top: b.h }; obstacles.push(o); grounds.push({ type: 'box', ...o }); }
  for (const r of A.ramps) { let minX, maxX, minZ, maxZ; if (r.dir === 'x+' || r.dir === 'x-') { minX = r.dir === 'x+' ? r.x : r.x - r.d; maxX = minX + r.d; minZ = r.z - r.w / 2; maxZ = r.z + r.w / 2; } else { minZ = r.dir === 'z+' ? r.z : r.z - r.d; maxZ = minZ + r.d; minX = r.x - r.w / 2; maxX = r.x + r.w / 2; } grounds.push({ type: 'ramp', minX, maxX, minZ, maxZ, h: r.h, dir: r.dir }); }
  if (voidLv) {
    for (const lane of A.lanes) for (let i = 0; i < lane.length - 1; i++) { const a = lane[i], b = lane[i + 1]; grounds.push({ type: 'box', minX: Math.min(a.x, b.x) - 2.2, maxX: Math.max(a.x, b.x) + 2.2, minZ: Math.min(a.z, b.z) - 2.2, maxZ: Math.max(a.z, b.z) + 2.2, top: 0 }); }
    grounds.push({ type: 'circle', x: C.x, z: C.z, r: 8, top: 0 });
    for (const p of A.pads) grounds.push({ type: 'circle', x: p.x, z: p.z, r: 2.3, top: 0 });
  }
  grounds.push({ type: 'circle', x: C.x, z: C.z, r: BAL.core.daisR, top: .18 });
  grounds.push({ type: 'circle', x: C.x, z: C.z, r: 4.4, top: .35 });
  // authored scenery becomes solid
  for (const b of (P.boulders || [])) solids.push({ x: b.x, z: b.z, r: b.r * .94, y0: 0, y1: b.r * 1.5, kind: 'rock' });
  for (const s of (P.stalagmites || [])) solids.push({ x: s.x, z: s.z, r: s.r * .88, y0: 0, y1: s.h, kind: 'rock' });
  for (const c of (P.crystals || [])) solids.push({ x: c.x, z: c.z, r: .62, y0: 0, y1: c.h * .9, kind: 'crystal' });
  for (const p of (P.pillars || [])) solids.push({ x: p.x, z: p.z, r: p.r * 1.08, y0: 0, y1: p.h, kind: 'pillar' });
  for (const t of (P.torches || [])) solids.push({ x: t.x, z: t.z, r: .28, y0: 0, y1: 2.3, kind: 'brazier' });
  for (const g of A.gates) {
    const yaw = Math.atan2(C.x - g.x, C.z - g.z), cx = Math.cos(yaw), sz = Math.sin(yaw);
    for (const s of [-1, 1]) solids.push({ x: g.x + cx * 2.6 * s, z: g.z - sz * 2.6 * s, r: .92, y0: 0, y1: 5.2, kind: 'jamb' });
  }
  return { obstacles, grounds, solids, voidLv };
}

export function createSim(levelIdx = 0, diffKey = 'veteran', meta = DEFAULT_META, unlocked = 1) {
  const level = BAL.levels[clamp(levelIdx, 0, BAL.levels.length - 1)];
  const diff = BAL.diff[diffKey] || BAL.diff.veteran;
  const st = buildStatics(level), coreMax = 100 + meta.coreHp;
  const avail = BAL.weapons.map((ww, i) => ww.unlock < unlocked ? i : -1).filter(i => i >= 0);
  return {
    levelIdx, level, diffKey, diff, mb: meta, state: 'title', time: 0, wave: 0, totalWaves: level.waves.length,
    corePos: level.arena.core, spawn: level.arena.spawn, bounds: { w: level.arena.w, d: level.arena.d },
    prepLeft: 0, waveTime: 0, waveLabel: '', waveTotal: 0, spawnQueue: [], gatesActive: level.arena.gates.map(() => false),
    gold: diff.start + meta.startGold, core: { hp: coreMax, max: coreMax },
    pads: level.arena.pads.map((p, i) => ({ i, x: p.x, z: p.z, y: p.y || 0, tower: null })),
    towers: [], enemies: [], projectiles: [], _pending: [], nextId: 1,
    defIndex: 0, buildMode: false, ghost: { pad: -1, valid: false, reason: '', quick: false, kind: 'hydra' },
    focusId: -1, focusHold: 0, focusNear: false, aimOnTarget: false, salvageHold: 0, salvageTarget: -1, lastDevice: 'kb',
    availWeapons: avail, player: makePlayer(level.arena.spawn),
    stats: { kills: 0, shots: 0, hits: 0, built: 0, earned: 0, spent: 0, coreHits: 0, towersLost: 0 },
    events: [], rand: mulberry((Math.random() * 1e9) | 0),
    obstacles: st.obstacles, grounds: st.grounds, solids: st.solids, voidLv: st.voidLv, shardAward: 0, stars: 0,
  };
}
export function begin(s, levelIdx, diffKey, meta, unlocked) { Object.assign(s, createSim(levelIdx, diffKey, meta, unlocked)); s.state = 'prep'; s.prepLeft = BAL.prep.first; ev(s, { type: 'prepStart', first: true }); }
function ev(s, e) { s.events.push(e); }
function groundAt(s, x, z, feet, tol) {
  let g = s.voidLv ? -30 : 0;
  for (const r of s.grounds) {
    let top = 0;
    if (r.type === 'box') { if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue; top = r.top; }
    else if (r.type === 'circle') { const dx = x - r.x, dz = z - r.z; if (dx * dx + dz * dz > r.r * r.r) continue; top = r.top; }
    else { if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue; const t = r.dir === 'x+' ? (x - r.minX) / (r.maxX - r.minX) : r.dir === 'x-' ? (r.maxX - x) / (r.maxX - r.minX) : r.dir === 'z+' ? (z - r.minZ) / (r.maxZ - r.minZ) : (r.maxZ - z) / (r.maxZ - r.minZ); top = r.h * clamp(t, 0, 1); }
    if (top <= feet + tol && top > g) g = top;
  }
  return g;
}
function collidePlayer(s, p) {
  const P = BAL.player, r = P.radius, W = s.bounds.w - 1.1, D = s.bounds.d - 1.1, C = s.corePos;
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    if (p.x > W) { p.x = W; moved = true; } if (p.x < -W) { p.x = -W; moved = true; }
    if (p.z > D) { p.z = D; moved = true; } if (p.z < -D) { p.z = -D; moved = true; }
    for (const o of s.obstacles) {
      if (p.feet >= o.top - P.step) continue;
      const cx = clamp(p.x, o.minX, o.maxX), cz = clamp(p.z, o.minZ, o.maxZ), dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 > 1e-9) { const d = Math.sqrt(d2), k = (r - d) / d; p.x += dx * k; p.z += dz * k; }
        else { const l = p.x - o.minX, ri = o.maxX - p.x, t = p.z - o.minZ, b = o.maxZ - p.z, m = Math.min(l, ri, t, b); if (m === l) p.x = o.minX - r; else if (m === ri) p.x = o.maxX + r; else if (m === t) p.z = o.minZ - r; else p.z = o.maxZ + r; }
        moved = true;
      }
    }
    // authored scenery + core + defenders, all vertical cylinders
    const push = c => {
      if (p.feet >= c.y1 - .06 || p.feet + P.height <= c.y0) return;
      const dx = p.x - c.x, dz = p.z - c.z, rr = c.r + r, d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr) return;
      if (d2 > 1e-9) { const d = Math.sqrt(d2), k = (rr - d) / d; p.x += dx * k; p.z += dz * k; }
      else { p.x = c.x + rr; }
      moved = true;
    };
    push({ x: C.x, z: C.z, r: BAL.core.radius + .4, y0: 0, y1: 3.2 });
    for (const c of s.solids) push(c);
    for (const t of s.towers) push({ x: t.x, z: t.z, r: 1, y0: t.padY, y1: t.padY + 2.4 });
    if (!moved) break;
  }
}
function rayWorld(s, o, d, range) {
  let t = range;
  if (d.y < -1e-4 && !s.voidLv) { const tg = -o.y / d.y; if (tg > 0 && tg < t) t = tg; }
  for (const b of s.obstacles) { const tb = rayBox(o, d, [b.minX, 0, b.minZ], [b.maxX, b.top, b.maxZ]); if (tb !== null && tb < t) t = tb; }
  const C = s.corePos, cr = BAL.core.radius + .2, tc = rayBox(o, d, [C.x - cr, 0, C.z - cr], [C.x + cr, 3, C.z + cr]);
  if (tc !== null && tc < t) t = tc;
  for (const c of s.solids) { const th = rayCyl(o, d, c); if (th !== null && th < t) t = th; }
  return t;
}
const chest = e => ({ x: e.x, y: e.y + e.def.height * .52, z: e.z });
const headP = e => ({ x: e.x, y: e.y + e.def.height * .86, z: e.z });
function dealDamage(s, e, dmg, opt = {}) { if (e.dead) return 0; if (e.def.boss) dmg *= s.mb.bossDmg; const armor = (!opt.pierce && e.def.armor) ? e.def.armor : 0; const a = Math.max(1, dmg - armor); e.hp -= a; e.flash = .12; if (e.hp <= 0) killEnemy(s, e); return a; }
function killEnemy(s, e) {
  if (e.dead) return; e.dead = true;
  const bounty = Math.round(e.def.bounty * s.diff.bounty * s.mb.bounty);
  s.gold += bounty; s.stats.earned += bounty; s.stats.kills++;
  ev(s, { type: 'enemyDeath', pos: { x: e.x, y: e.y, z: e.z }, kind: e.type, bounty, boss: !!e.def.boss });
  if (e.def.split) for (let i = 0; i < e.def.split.n; i++) s._pending.push({ type: e.def.split.type, gate: e.gate, hpMul: e.def.split.hpMul, at: { x: e.x + (s.rand() - .5) * 1.5, z: e.z + (s.rand() - .5) * 1.5 }, wp: e.wp, baseMul: e.baseMul, progress: e.progress });
}
function damagePlayer(s, dmg) { const p = s.player; p.hp -= dmg; p.lastHurt = s.time; ev(s, { type: 'playerHit', dmg }); if (p.hp <= 0) { p.hp = 0; p.deadT = BAL.player.respawn; ev(s, { type: 'playerDown' }); } }
function applySlow(e, mul, dur) { e.slowMul = Math.min(e.slowMul === 1 ? mul : e.slowMul, mul); e.slowT = Math.max(e.slowT, dur); }
function applyBurn(e, dps, dur) { e.burn = { dps: Math.max(e.burn ? e.burn.dps : 0, dps), t: Math.max(e.burn ? e.burn.t : 0, dur) }; }
const curWeapon = s => BAL.weapons[s.player.wIdx];
const curWState = s => s.player.weapons[s.player.wIdx];
function startReload(s) { const p = s.player, ww = curWeapon(s), ws = curWState(s); if (ws.reloading || ws.ammo >= ww.mag || p.deadT > 0) return; ws.reloading = true; ws.reloadT = 0; ev(s, { type: 'reload' }); }
function switchWeapon(s, idx) { const p = s.player; if (idx == null || idx === p.wIdx || !s.availWeapons.includes(idx)) return; curWState(s).reloading = false; p.wIdx = idx; p.fireCd = Math.max(p.fireCd, .18); p.bloom = 0; ev(s, { type: 'weaponSwitch', idx }); }
function fire(s, cmd) {
  const W = curWeapon(s), WS = BAL.weaponShared, P = BAL.player, p = s.player, ws = curWState(s);
  p.fireCd = 1 / W.rps; ws.ammo--; s.stats.shots++;
  const eye = { x: p.x, y: p.feet + P.eye, z: p.z }; let d = aimDir(p);
  const spread = (W.spread + p.bloom) * (1 - (1 - WS.adsSpreadMul) * p.ads) * (p.moving && p.grounded ? 1.3 : 1);
  d = jitterDir(d, spread, s.rand);
  const cone = (cmd.device === 'pad' ? WS.assistConePad : WS.assistConeKb) * (cmd.assist || 0);
  if (cone > 0) { let best = null, ba = cone; for (const e of s.enemies) { if (e.dead) continue; const c = chest(e), v = norm({ x: c.x - eye.x, y: c.y - eye.y, z: c.z - eye.z }), a = angleBetween(d, v); if (a < ba) { ba = a; best = v; } } if (best) d = best; }
  let bt = rayWorld(s, eye, d, W.range), be = null, bhead = false;
  for (const e of s.enemies) { if (e.dead) continue; const th = raySphere(eye, d, headP(e), e.def.radius * .5); if (th !== null && th < bt) { bt = th; be = e; bhead = true; } const tb = raySphere(eye, d, chest(e), e.def.radius); if (tb !== null && tb < bt) { bt = tb; be = e; bhead = false; } }
  const hp = { x: eye.x + d.x * bt, y: eye.y + d.y * bt, z: eye.z + d.z * bt };
  ev(s, { type: 'shot', to: hp, world: !be, kind: W.kind, color: W.color });
  if (be) {
    s.stats.hits++;
    const crit = bhead ? W.crit * s.mb.critMul : 1;
    const a = dealDamage(s, be, W.dmg * s.mb.playerDmg * crit, { pierce: !!W.pierce, crit: bhead });
    ev(s, { type: 'enemyHit', pos: hp, dmg: Math.round(a), crit: bhead, kill: be.dead });
    if (W.kind === 'ember') { for (const e of s.enemies) { if (e.dead || e === be) continue; const dd = Math.hypot(e.x - hp.x, e.z - hp.z); if (dd > W.splash + e.def.radius) continue; dealDamage(s, e, W.dmg * .5 * s.mb.playerDmg, {}); applyBurn(e, W.burn.dps, W.burn.dur); } applyBurn(be, W.burn.dps, W.burn.dur); ev(s, { type: 'splash', pos: hp, r: W.splash, small: true }); }
    if (W.kind === 'storm') { let cur = be; const hit = [be], pts = [chest(be)]; for (let i = 0; i < W.chain; i++) { let nx = null, nd = W.chainRange; for (const e of s.enemies) { if (e.dead || hit.includes(e)) continue; const dd = Math.hypot(e.x - cur.x, e.z - cur.z); if (dd < nd) { nd = dd; nx = e; } } if (!nx) break; hit.push(nx); dealDamage(s, nx, W.dmg * Math.pow(W.falloff, i + 1) * s.mb.playerDmg, { pierce: true }); pts.push(chest(nx)); cur = nx; } if (pts.length > 1) ev(s, { type: 'chain', pts, color: W.color }); }
  } else if (W.kind === 'ember') ev(s, { type: 'splash', pos: hp, r: W.splash * .7, small: true });
  p.bloom = Math.min(W.bloomMax, p.bloom + W.bloom);
}
function placeTower(s, padI, kind) {
  const pad = s.pads[padI], d = BAL.defenders[kind], stats = defenderStats(kind, 1);
  stats.dmg *= s.mb.towerDmg;
  const maxHp = Math.round(d.hp * s.mb.towerHp);
  const t = { id: s.nextId++, kind, def: d, x: pad.x, z: pad.z, padY: pad.y, pad: padI, level: 1, hp: maxHp, maxHp, cd: .3, yaw: faceYaw(s.corePos.x - pad.x, s.corePos.z - pad.z), invested: d.cost, stats };
  pad.tower = t; s.towers.push(t); s.gold -= d.cost; s.stats.spent += d.cost; s.stats.built++;
  ev(s, { type: 'place', pos: { x: t.x, y: t.padY, z: t.z }, kind, cost: d.cost });
}
function removeTower(s, t) { s.pads[t.pad].tower = null; const i = s.towers.indexOf(t); if (i >= 0) s.towers.splice(i, 1); if (s.focusId === t.id) { s.focusId = -1; s.focusHold = 0; } }
function destroyTower(s, t) { ev(s, { type: 'towerDown', pos: { x: t.x, y: t.padY, z: t.z }, kind: t.kind }); s.stats.towersLost++; removeTower(s, t); }
function tryUpgrade(s, t) {
  if (t.level >= 9) return ev(s, { type: 'error', msg: 'MAX TIER REACHED' });
  const cost = t.def.levels[t.level - 1].cost;
  if (s.gold < cost) return ev(s, { type: 'error', msg: `UPGRADE NEEDS ${cost}g` });
  const oldTier = tierOf(t.level);
  s.gold -= cost; s.stats.spent += cost; t.invested += cost; t.level++;
  t.stats = defenderStats(t.kind, t.level); t.stats.dmg *= s.mb.towerDmg;
  t.maxHp = Math.round(t.def.hp * s.mb.towerHp * (1 + .3 * (t.level - 1))); t.hp = t.maxHp;
  const nt = tierOf(t.level);
  ev(s, { type: nt > oldTier ? 'tierUp' : 'upgrade', pos: { x: t.x, y: t.padY, z: t.z }, kind: t.kind, level: t.level, tier: nt });
}
function quickUpgrade(s) {
  let t = s.towers.find(x => x.id === s.focusId);
  if (!t) {
    const p = s.player; let best = null, bd = 8.5;
    for (const tw of s.towers) { const dist = Math.hypot(tw.x - p.x, tw.z - p.z); if (dist < bd) { bd = dist; best = tw; } }
    if (!best) {
      const d = aimDir(p); let ba = .8;
      for (const tw of s.towers) { const dist = Math.hypot(tw.x - p.x, tw.z - p.z); if (dist > 18) continue; const v = norm({ x: tw.x - p.x, y: tw.padY + 1.2 - (p.feet + BAL.player.eye), z: tw.z - p.z }), a = angleBetween(d, v); if (a < ba) { ba = a; best = tw; } }
    }
    t = best;
  }
  if (!t) return ev(s, { type: 'error', msg: 'NO DEFENDER NEARBY' });
  s.focusId = t.id; s.focusHold = 1.6; s.focusNear = true;
  tryUpgrade(s, t);
}
function salvage(s, t) { const r = Math.floor(t.invested * BAL.economy.salvage); s.gold += r; s.stats.earned += r; ev(s, { type: 'salvage', pos: { x: t.x, y: t.padY, z: t.z }, refund: r, kind: t.kind }); removeTower(s, t); }
function acquire(s, t) { let best = null, bp = -1; const R = t.stats.range, minR = t.def.minRange || 0; for (const e of s.enemies) { if (e.dead || (!t.def.air && e.def.fly)) continue; const dx = e.x - t.x, dz = e.z - t.z, d2 = dx * dx + dz * dz, rr = R + e.def.radius; if (d2 > rr * rr || d2 < minR * minR) continue; if (e.progress > bp) { bp = e.progress; best = e; } } return best; }
const muzzleOf = (t, h) => ({ x: t.x - Math.sin(t.yaw) * .7, y: t.padY + h, z: t.z - Math.cos(t.yaw) * .7 });
function stepTowers(s, dt) {
  for (const t of s.towers) {
    t.cd -= dt;
    const target = acquire(s, t);
    if (target) { const want = faceYaw(target.x - t.x, target.z - t.z); t.yaw += angDiff(t.yaw, want) * Math.min(1, dt * 9); }
    if (t.cd > 0 || !target) continue;
    const st = t.stats, d = t.def; t.cd = 1 / st.rate;
    if (t.kind === 'hydra') {
      const pts = [muzzleOf(t, 1.4 + tierOf(t.level) * .28)], hit = [target]; let cur = target;
      for (let i = 1; i < st.chain; i++) { let nx = null, nd = d.chainRange; for (const e of s.enemies) { if (e.dead || hit.includes(e)) continue; const dd = Math.hypot(e.x - cur.x, e.z - cur.z); if (dd < nd) { nd = dd; nx = e; } } if (!nx) break; hit.push(nx); cur = nx; }
      hit.forEach((e, i) => { dealDamage(s, e, st.dmg * Math.pow(d.falloff, i), { pierce: true }); e.stunT = Math.max(e.stunT, d.stun); pts.push(chest(e)); });
      ev(s, { type: 'chain', pts, color: d.color });
    } else if (t.kind === 'golem') {
      for (const e of s.enemies) { if (e.dead) continue; const dx = e.x - t.x, dz = e.z - t.z; if (dx * dx + dz * dz > (st.range + e.def.radius) ** 2) continue; dealDamage(s, e, st.dmg, { pierce: true }); applySlow(e, st.slowMul, d.slow.dur); }
      ev(s, { type: 'cryo', pos: { x: t.x, y: t.padY, z: t.z }, r: st.range });
    } else {
      const m = muzzleOf(t, 1.3), dist = Math.hypot(target.x - t.x, target.z - t.z), dur = clamp(dist / d.shellSpeed, .55, 1.7);
      const p1 = { x: target.x + target.vx * dur, z: target.z + target.vz * dur };
      s.projectiles.push({ id: s.nextId++, kind: 'shell', x: m.x, y: m.y, z: m.z, px: m.x, py: m.y, pz: m.z, x0: m.x, y0: m.y, z0: m.z, x1: p1.x, z1: p1.z, t: 0, dur, apex: Math.max(2.4, dist * .3), dmg: st.dmg, splash: st.splash, burn: d.burn, color: d.color });
      ev(s, { type: 'towerShot', kind: 'wyvern', pos: m });
    }
  }
}
function stepProjectiles(s, dt) {
  for (const pr of s.projectiles) {
    pr.t += dt; const k = Math.min(1, pr.t / pr.dur);
    pr.x = pr.x0 + (pr.x1 - pr.x0) * k; pr.z = pr.z0 + (pr.z1 - pr.z0) * k; pr.y = pr.y0 + (.15 - pr.y0) * k + pr.apex * 4 * k * (1 - k);
    if (k >= 1) { for (const e of s.enemies) { if (e.dead || e.def.fly) continue; const dd = Math.hypot(e.x - pr.x, e.z - pr.z); if (dd > pr.splash + e.def.radius) continue; dealDamage(s, e, pr.dmg * (1 - .55 * clamp(dd / pr.splash, 0, 1)), {}); applyBurn(e, pr.burn.dps, pr.burn.dur); } ev(s, { type: 'splash', pos: { x: pr.x, y: .1, z: pr.z }, r: pr.splash }); pr.life = -1; }
  }
  s.projectiles = s.projectiles.filter(p => p.life === undefined || p.life > 0);
}
function spawnEnemy(s, type, gate, baseMul, opt = {}) {
  const def = BAL.enemies[type], lane = s.level.arena.lanes[gate], at = opt.at || lane[0];
  const hp = Math.max(4, Math.round(def.hp * baseMul * (opt.hpMul || 1)));
  const e = { id: s.nextId++, type, def, gate, baseMul, wp: opt.wp ?? 1, progress: opt.progress || 0,
    x: at.x + (s.rand() - .5) * 1.6, z: at.z + (s.rand() - .5) * 1.6, px: at.x, pz: at.z, py: def.fly ? def.hover : 0, y: def.fly ? def.hover : 0,
    hp, maxHp: hp, slowMul: 1, slowT: 0, stunT: 0, burn: null, dotAcc: 0, flash: 0, contactCd: .7, attackCd: 0,
    stompCd: def.stomp ? def.stomp.cd * .6 : 0, broodCd: def.brood ? def.brood.cd : 0, phase: s.rand() * TAU, facing: 0, vx: 0, vz: 0, dead: false };
  e.px = e.x; e.pz = e.z; s.enemies.push(e);
  ev(s, { type: 'spawn', pos: { x: e.x, y: 0, z: e.z }, gate, boss: !!def.boss });
  return e;
}
function coreReach(s, e) { e.dead = true; s.core.hp -= e.def.coreDmg; s.stats.coreHits++; ev(s, { type: 'coreHit', dmg: e.def.coreDmg, kind: e.type }); }
function stepEnemies(s, dt) {
  const P = BAL.player, p = s.player;
  for (const e of s.enemies) {
    if (e.dead) continue;
    e.flash = Math.max(0, e.flash - dt); e.contactCd -= dt; e.dotAcc += dt;
    if (e.dotAcc >= .5) { let dd = 0; if (e.burn && e.burn.t > 0) dd += e.burn.dps; if (dd > 0) dealDamage(s, e, dd * e.dotAcc, { pierce: true }); e.dotAcc = 0; }
    if (e.burn) e.burn.t -= dt;
    if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) e.slowMul = 1; }
    if (e.stunT > 0) e.stunT -= dt;
    if (e.dead) continue;
    if (e.def.brood) { e.broodCd -= dt; if (e.broodCd <= 0) { e.broodCd = e.def.brood.cd; for (let i = 0; i < e.def.brood.n; i++) s._pending.push({ type: e.def.brood.type, gate: e.gate, at: { x: e.x, z: e.z }, wp: e.wp, baseMul: e.baseMul, progress: e.progress }); ev(s, { type: 'brood', pos: { x: e.x, y: e.y, z: e.z } }); } }
    if (e.def.stomp && s.state === 'combat') {
      e.stompCd -= dt;
      if (e.stompCd <= 0) { e.stompCd = e.def.stomp.cd; let any = false; for (const t of [...s.towers]) { if (Math.hypot(t.x - e.x, t.z - e.z) < e.def.stomp.r + 1) { t.hp -= e.def.stomp.dmg; any = true; ev(s, { type: 'towerHit', pos: { x: t.x, y: t.padY, z: t.z } }); if (t.hp <= 0) destroyTower(s, t); } } if (any) ev(s, { type: 'stomp', pos: { x: e.x, y: 0, z: e.z }, r: e.def.stomp.r }); }
    }
    let engaged = null;
    if (e.def.siege) { let bd = e.def.siege.r; for (const t of s.towers) { const dd = Math.hypot(t.x - e.x, t.z - e.z); if (dd < bd) { bd = dd; engaged = t; } } }
    if (engaged) {
      e.vx = e.vz = 0; e.facing = faceYaw(engaged.x - e.x, engaged.z - e.z); e.attackCd -= dt;
      if (e.attackCd <= 0 && e.stunT <= 0) { e.attackCd = e.def.siege.cd; engaged.hp -= e.def.siege.dmg; ev(s, { type: 'towerHit', pos: { x: engaged.x, y: engaged.padY, z: engaged.z } }); if (engaged.hp <= 0) destroyTower(s, engaged); }
    } else if (e.stunT > 0) { e.vx = e.vz = 0; }
    else {
      const lane = s.level.arena.lanes[e.gate]; let wp = lane[e.wp];
      if (!wp) { coreReach(s, e); continue; }
      let dx = wp.x - e.x, dz = wp.z - e.z, d = Math.hypot(dx, dz);
      if (d < 1.05) { e.wp++; if (e.wp >= lane.length) { coreReach(s, e); continue; } wp = lane[e.wp]; dx = wp.x - e.x; dz = wp.z - e.z; d = Math.hypot(dx, dz); }
      const spd = e.def.speed * e.slowMul, inv = 1 / Math.max(.001, d);
      e.vx = dx * inv * spd; e.vz = dz * inv * spd; e.x += e.vx * dt; e.z += e.vz * dt; e.progress += spd * dt; e.facing = faceYaw(e.vx, e.vz);
    }
    if (p.deadT <= 0 && e.contactCd <= 0 && p.dashT <= 0) { const dx = p.x - e.x, dz = p.z - e.z, rr = e.def.radius + P.radius + .14; if (dx * dx + dz * dz < rr * rr && Math.abs(e.y - p.feet) < 2.1) { e.contactCd = 1; damagePlayer(s, e.def.contact); } }
  }
  const es = s.enemies;
  for (let i = 0; i < es.length; i++) { const a = es[i]; if (a.dead) continue;
    for (let j = i + 1; j < es.length; j++) { const b = es[j]; if (b.dead || (!!a.def.fly !== !!b.def.fly)) continue;
      const dx = b.x - a.x, dz = b.z - a.z, minD = (a.def.radius + b.def.radius) * .95, d2 = dx * dx + dz * dz;
      if (d2 < minD * minD && d2 > 1e-6) { const d = Math.sqrt(d2), k = (minD - d) / d * .5; a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k; } } }
  if (s._pending.length) { for (const pd of s._pending) spawnEnemy(s, pd.type, pd.gate, pd.baseMul || 1, pd); s._pending.length = 0; }
  s.enemies = s.enemies.filter(e => !e.dead);
}
function startWave(s) {
  s.wave++; const def = s.level.waves[s.wave - 1];
  s.waveLabel = def.label; s.state = 'combat'; s.waveTime = 0; s.spawnQueue = [];
  s.gatesActive = s.level.arena.gates.map(() => false);
  const baseMul = (1 + .13 * (s.wave - 1) + s.levelIdx * .1) * s.diff.hp; let boss = false;
  for (const en of def.e) { s.gatesActive[en.g] = true; if (en.t === 'tyrant') boss = true; for (let i = 0; i < en.n; i++) s.spawnQueue.push({ t: en.d + i * en.gap, type: en.t, gate: en.g, baseMul }); }
  s.spawnQueue.sort((a, b) => a.t - b.t); s.waveTotal = s.spawnQueue.length;
  ev(s, { type: 'waveStart', wave: s.wave, label: def.label, total: s.waveTotal, boss });
}
function awardShards(s) { const sh = BAL.shards; return Math.max(1, Math.round((s.stats.kills * sh.perKill + s.wave * sh.perWave + (s.state === 'victory' ? s.level.shards + s.stars * sh.starBonus : 2)) * s.mb.shardGain)); }
function waveCleared(s) {
  const bonus = BAL.economy.waveBonus(s.wave) + s.mb.waveBonus;
  s.gold += bonus; s.stats.earned += bonus;
  ev(s, { type: 'waveClear', wave: s.wave, bonus });
  if (s.wave >= s.totalWaves) { const f = s.core.hp / s.core.max; s.stars = f >= .9 ? 3 : f >= .5 ? 2 : 1; s.state = 'victory'; s.shardAward = awardShards(s); ev(s, { type: 'victory', shards: s.shardAward, stars: s.stars }); }
  else { s.state = 'prep'; s.prepLeft = BAL.prep.between; ev(s, { type: 'prepStart' }); }
}
function stepPlayer(s, cmd, dt) {
  const P = BAL.player, p = s.player;
  if (p.deadT > 0) {
    p.deadT -= dt; p.vx = p.vz = 0;
    if (p.deadT <= 0) { const pen = Math.floor(s.gold * P.deathPenalty); s.gold -= pen; p.x = s.spawn.x; p.z = s.spawn.z; p.feet = 0; p.px = p.x; p.pz = p.z; p.pfeet = 0; p.vx = p.vz = p.vy = 0; p.hp = p.maxHp; p.weapons.forEach((ww, i) => { ww.ammo = BAL.weapons[i].mag; ww.reloading = false; }); p.grounded = true; ev(s, { type: 'respawn', penalty: pen }); }
    return;
  }
  p.fireCd -= dt; p.dashCd -= dt;
  p.ads += ((cmd.ads ? 1 : 0) - p.ads) * Math.min(1, dt * 10);
  let ix = cmd.mx || 0, iy = cmd.my || 0; const il = Math.hypot(ix, iy); if (il > 1) { ix /= il; iy /= il; }
  const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
  const wx = -sy * iy + cy * ix, wz = -cy * iy - sy * ix;
  p.moving = il > .05; p.sprinting = !!cmd.sprint && iy > .3 && p.moving && p.ads < .5;
  const spd = (p.sprinting ? P.sprint : P.walk) * (1 - .32 * p.ads);
  if (cmd.dash && p.dashCd <= 0) { const dl = Math.hypot(wx, wz); p.dashDx = dl > .01 ? wx / dl : -sy; p.dashDz = dl > .01 ? wz / dl : -cy; p.dashT = P.dashTime; p.dashCd = P.dashCd * s.mb.dashCd; ev(s, { type: 'dash' }); }
  if (p.dashT > 0) { p.dashT -= dt; p.vx = p.dashDx * P.dashSpeed; p.vz = p.dashDz * P.dashSpeed; }
  else { const acc = (p.grounded ? P.accel : P.airAccel) * dt; p.vx = approach(p.vx, wx * spd, acc); p.vz = approach(p.vz, wz * spd, acc); }
  if (cmd.jump && p.grounded) { p.vy = P.jump; p.grounded = false; ev(s, { type: 'jump' }); }
  p.vy -= P.gravity * dt; p.x += p.vx * dt; p.z += p.vz * dt; collidePlayer(s, p);
  const g = groundAt(s, p.x, p.z, p.feet, p.grounded ? P.step : .06);
  p.feet += p.vy * dt;
  if (p.feet <= g) { if (!p.grounded && p.vy < -8) ev(s, { type: 'land', pos: { x: p.x, y: g, z: p.z } }); p.feet = g; p.vy = 0; p.grounded = true; }
  else if (p.feet > g + .03) p.grounded = false;
  if (s.voidLv && p.feet < -9) { damagePlayer(s, 25); p.x = s.spawn.x; p.z = s.spawn.z; p.feet = 0; p.px = p.x; p.pz = p.z; p.vy = 0; p.vx = p.vz = 0; ev(s, { type: 'fell' }); }
  if (p.grounded && p.moving) p.walkT += dt * (p.sprinting ? 1.5 : 1);
  if (s.time - p.lastHurt > P.regenDelay && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + P.regenRate * s.mb.regen * dt);
  const ws = curWState(s), W = curWeapon(s);
  if (ws.reloading) { ws.reloadT += dt; if (ws.reloadT >= W.reload) { ws.reloading = false; ws.ammo = W.mag; ev(s, { type: 'reloadDone' }); } }
  p.bloom = Math.max(0, p.bloom - W.decay * dt);
  if (cmd.fire && !s.buildMode) { if (ws.reloading) { /* wait */ } else if (ws.ammo <= 0) startReload(s); else if (p.fireCd <= 0) fire(s, cmd); }
}
function stepAim(s, cmd, dt) {
  const P = BAL.player, p = s.player, eye = { x: p.x, y: p.feet + P.eye, z: p.z }, d = aimDir(p);
  const nearMode = !s.buildMode;
  const cone = nearMode ? .36 : .13, reach = nearMode ? 6.8 : 32, release = nearMode ? 9 : 36;
  let fid = -1, fa = cone;
  for (const t of s.towers) {
    const c = { x: t.x - eye.x, y: t.padY + 1.2 - eye.y, z: t.z - eye.z };
    if (Math.hypot(c.x, c.y, c.z) > reach) continue;
    const a = angleBetween(d, norm(c));
    if (a < fa) { fa = a; fid = t.id; }
  }
  if (fid >= 0) { s.focusId = fid; s.focusHold = 1.6; s.focusNear = nearMode; }
  else if (s.focusId >= 0) {
    const t = s.towers.find(x => x.id === s.focusId);
    if (!t) { s.focusId = -1; s.focusHold = 0; }
    else { const flat = Math.hypot(t.x - p.x, t.z - p.z); if (flat > release || s.focusHold <= 0) { s.focusId = -1; s.focusHold = 0; } else s.focusHold -= dt; }
  }
  if (s.focusId < 0) { s.focusHold = 0; s.focusNear = false; }
  let pi = -1, pa = .12;
  if (s.buildMode) {
    for (const pad of s.pads) {
      const c = { x: pad.x - eye.x, y: pad.y + .35 - eye.y, z: pad.z - eye.z };
      if (Math.hypot(c.x, c.y, c.z) > 30) continue;
      const a = angleBetween(d, norm(c)); if (a < pa) { pa = a; pi = pad.i; }
    }
  }
  const kind = BAL.defenderOrder[s.defIndex], def = BAL.defenders[kind];
  let valid = false, reason = '';
  if (pi >= 0) {
    const pad = s.pads[pi];
    if (pad.tower) reason = 'PAD OCCUPIED';
    else if (s.gold < def.cost) reason = `NEED ${def.cost}g`;
    else if (Math.hypot(p.x - pad.x, p.z - pad.z) < 1.5 && Math.abs(p.feet - pad.y) < 2) reason = 'STEP OFF THE PAD';
    else valid = true;
  }
  s.ghost = { pad: pi, valid, reason, quick: false, kind };
  s.aimOnTarget = false;
  const WS = BAL.weaponShared, ac = (cmd.device === 'pad' ? WS.assistConePad : WS.assistConeKb) * (cmd.assist || 0) * 1.5;
  if (ac > 0) for (const e of s.enemies) { if (e.dead) continue; const c = chest(e), v = norm({ x: c.x - eye.x, y: c.y - eye.y, z: c.z - eye.z }); if (angleBetween(d, v) < ac) { s.aimOnTarget = true; break; } }
}
function handleActions(s, cmd, dt) {
  const N = BAL.defenderOrder.length;
  if (cmd.cycle) { s.defIndex = (s.defIndex + cmd.cycle + N) % N; ev(s, { type: 'defCycle' }); }
  if (cmd.defSelect != null && cmd.defSelect >= 0 && cmd.defSelect < N) { s.defIndex = cmd.defSelect; ev(s, { type: 'defCycle' }); }
  if (cmd.buildToggle) { s.buildMode = !s.buildMode; s.focusId = -1; s.focusHold = 0; s.ghost.pad = -1; ev(s, { type: 'buildMode', on: s.buildMode }); }
  if (cmd.weaponSwitch != null) switchWeapon(s, cmd.weaponSwitch);
  if (cmd.weaponCycle) { const av = s.availWeapons, i = av.indexOf(s.player.wIdx); switchWeapon(s, av[(i + 1) % av.length]); }
  const p = s.player; if (p.deadT > 0) { s.salvageHold = 0; return; }
  if (cmd.launch && s.state === 'prep') { const bonus = Math.ceil(s.prepLeft * BAL.economy.earlyPerSec); s.gold += bonus; s.stats.earned += bonus; ev(s, { type: 'earlyBonus', bonus }); startWave(s); }
  if (s.buildMode) {
    if (cmd.place || cmd.firePressed) {
      if (s.ghost.pad < 0) ev(s, { type: 'error', msg: 'AIM AT A STONE PAD' });
      else if (!s.ghost.valid) ev(s, { type: 'error', msg: s.ghost.reason });
      else placeTower(s, s.ghost.pad, s.ghost.kind);
    }
  } else if (cmd.place) ev(s, { type: 'hint', msg: 'BUILD MODE OFF — D-UP / B TO BUILD' });
  const focus = s.towers.find(t => t.id === s.focusId);
  if (cmd.upgradeAll) quickUpgrade(s);
  else if (cmd.upgrade && focus) tryUpgrade(s, focus);
  else if (cmd.reload && !focus) startReload(s);
  else if (cmd.upgrade && !focus && !cmd.reload) ev(s, { type: 'hint', msg: 'STAND CLOSE TO A DEFENDER TO UPGRADE' });
  if (cmd.salvageHeld && focus) {
    if (s.salvageTarget !== focus.id) { s.salvageTarget = focus.id; s.salvageHold = 0; }
    s.salvageHold += dt;
    if (s.salvageHold >= .6) { salvage(s, focus); s.salvageHold = 0; s.salvageTarget = -1; }
  } else { s.salvageHold = 0; s.salvageTarget = -1; }
}
export function update(s, cmd, dt) {
  if (s.state !== 'prep' && s.state !== 'combat') return;
  const p = s.player; p.px = p.x; p.pz = p.z; p.pfeet = p.feet;
  for (const e of s.enemies) { e.px = e.x; e.py = e.y; e.pz = e.z; }
  for (const pr of s.projectiles) { pr.px = pr.x; pr.py = pr.y; pr.pz = pr.z; }
  s.time += dt; s.lastDevice = cmd.device || 'kb';
  if (s.state === 'prep') { s.prepLeft -= dt; if (s.prepLeft <= 0) startWave(s); }
  else { s.waveTime += dt; while (s.spawnQueue.length && s.spawnQueue[0].t <= s.waveTime) { const q = s.spawnQueue.shift(); spawnEnemy(s, q.type, q.gate, q.baseMul); } }
  stepPlayer(s, cmd, dt); stepAim(s, cmd, dt); handleActions(s, cmd, dt); stepTowers(s, dt); stepProjectiles(s, dt); stepEnemies(s, dt);
  if (s.core.hp <= 0 && s.state === 'combat') { s.core.hp = 0; s.state = 'defeat'; s.shardAward = awardShards(s); ev(s, { type: 'defeat', shards: s.shardAward }); return; }
  if (s.state === 'combat' && s.spawnQueue.length === 0 && s.enemies.length === 0) waveCleared(s);
}
