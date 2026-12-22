// ============================================================
// TITANHOLD — decoupled simulation. Pure logic, no THREE.
// Maps, Titan forms/levels/abilities, meta bonuses, currencies.
// ============================================================
import { BAL } from './balance.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const approach = (v, t, d) => v < t ? Math.min(t, v + d) : Math.max(t, v - d);
function mulberry(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const faceYaw = (dx, dz) => Math.atan2(-dx, -dz);
function angDiff(a, b) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }

export const DEFAULT_META = { playerDmg:1, towerDmg:1, critMul:1, bossDmg:1, coreHp:0, regen:1, dashCd:1, towerHp:1, startCredits:0, bounty:1, shardGain:1, waveBonus:0 };
export function computeMeta(owned) {
  const b = { ...DEFAULT_META };
  for (const br of BAL.metaTree) for (const n of br.nodes) {
    if (!owned[n.id]) continue;
    for (const [k, v] of Object.entries(n.effect)) {
      if (k === 'coreHp' || k === 'startCredits' || k === 'waveBonus') b[k] += v;
      else b[k] *= v;
    }
  }
  return b;
}
export function titanStats(form, level) {
  let hp = form.coreHp, dmg = form.ability.dmg || 0, cd = form.ability.cd;
  for (let i = 0; i < level - 1 && i < BAL.titanUpgrades.length; i++) {
    const u = BAL.titanUpgrades[i]; hp *= u.hp; dmg *= u.dmg; cd *= u.cd;
  }
  return { maxHp: Math.round(hp), abilityDmg: dmg, abilityCd: cd, radius: form.ability.radius || 12 };
}

export function aimDir(p) { const cp = Math.cos(p.pitch); return { x: -Math.sin(p.yaw) * cp, y: Math.sin(p.pitch), z: -Math.cos(p.yaw) * cp }; }
function norm(v) { const l = Math.hypot(v.x, v.y, v.z) || 1; return { x: v.x / l, y: v.y / l, z: v.z / l }; }
function angleBetween(a, b) {
  const cx = a.y * b.z - a.z * b.y, cy = a.z * b.x - a.x * b.z, cz = a.x * b.y - a.y * b.x;
  return Math.atan2(Math.hypot(cx, cy, cz), a.x * b.x + a.y * b.y + a.z * b.z);
}
function raySphere(o, d, c, r) {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
  const b = ox * d.x + oy * d.y + oz * d.z, cc = ox * ox + oy * oy + oz * oz - r * r, h = b * b - cc;
  if (h < 0) return null;
  const t = -b - Math.sqrt(h); if (t > 0.01) return t;
  const t2 = -b + Math.sqrt(h); return t2 > 0.01 ? t2 : null;
}
function rayBox(o, d, mn, mx) {
  let tmin = 0.01, tmax = 1e9;
  const oa = [o.x, o.y, o.z], da = [d.x, d.y, d.z];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(da[i]) < 1e-8) { if (oa[i] < mn[i] || oa[i] > mx[i]) return null; continue; }
    let t1 = (mn[i] - oa[i]) / da[i], t2 = (mx[i] - oa[i]) / da[i];
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  return tmin;
}
function jitterDir(d, spread, rand) {
  if (spread <= 0) return d;
  let ux = 0, uy = 1, uz = 0;
  if (Math.abs(d.y) > 0.95) { ux = 1; uy = 0; }
  let rx = d.y * uz - d.z * uy, ry = d.z * ux - d.x * uz, rz = d.x * uy - d.y * ux;
  const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl;
  const vx = d.y * rz - d.z * ry, vy = d.z * rx - d.x * rz, vz = d.x * ry - d.y * rx;
  const a = rand() * TAU, r = spread * Math.sqrt(rand());
  return norm({ x: d.x + (rx * Math.cos(a) + vx * Math.sin(a)) * r, y: d.y + (ry * Math.cos(a) + vy * Math.sin(a)) * r, z: d.z + (rz * Math.cos(a) + vz * Math.sin(a)) * r });
}

function makePlayer() {
  const P = BAL.player, W = BAL.weapon;
  return { x: P.spawn.x, z: P.spawn.z, feet: 0, px: P.spawn.x, pz: P.spawn.z, pfeet: 0,
    vx: 0, vz: 0, vy: 0, yaw: 0, pitch: 0, hp: P.hp, maxHp: P.hp, grounded: true,
    ammo: W.mag, reloading: false, reloadT: 0, fireCd: 0, bloom: 0, ads: 0,
    dashT: 0, dashCd: 0, dashDx: 0, dashDz: -1, deadT: 0, lastHurt: -99, walkT: 0, moving: false, sprinting: false };
}
function buildStatics(arena) {
  const obstacles = [], grounds = [];
  for (const p of arena.platforms) { const o = { minX: p.x, maxX: p.x + p.w, minZ: p.z, maxZ: p.z + p.d, top: p.h }; obstacles.push(o); grounds.push({ type: 'box', ...o }); }
  for (const b of arena.blocks) { const o = { minX: b.x, maxX: b.x + b.w, minZ: b.z, maxZ: b.z + b.d, top: b.h }; obstacles.push(o); grounds.push({ type: 'box', ...o }); }
  for (const r of arena.ramps) {
    let minX, maxX, minZ, maxZ;
    if (r.dir === 'x+' || r.dir === 'x-') { minX = r.dir === 'x+' ? r.x : r.x - r.d; maxX = minX + r.d; minZ = r.z - r.w / 2; maxZ = r.z + r.w / 2; }
    else { minZ = r.dir === 'z+' ? r.z : r.z - r.d; maxZ = minZ + r.d; minX = r.x - r.w / 2; maxX = r.x + r.w / 2; }
    grounds.push({ type: 'ramp', minX, maxX, minZ, maxZ, h: r.h, dir: r.dir });
  }
  grounds.push({ type: 'circle', x: 0, z: 0, r: BAL.core.daisR, top: 0.18 });
  grounds.push({ type: 'circle', x: 0, z: 0, r: 4.4, top: 0.35 });
  return { obstacles, grounds };
}

export function createSim(diffKey = 'veteran', mapKey = 'crucible', titanKey = 'ember', meta = DEFAULT_META) {
  const diff = BAL.diff[diffKey] || BAL.diff.veteran;
  const map = BAL.maps.find(m => m.key === mapKey) || BAL.maps[0];
  const form = BAL.titans.find(t => t.key === titanKey) || BAL.titans[0];
  const st = buildStatics(map.arena);
  const ts = titanStats(form, 1);
  const coreMax = ts.maxHp + meta.coreHp;
  return {
    diffKey, diff, map, form, mb: meta, state: 'title', time: 0, wave: 0, totalWaves: BAL.waves.length, endless: false,
    prepLeft: 0, waveTime: 0, waveLabel: '', waveTotal: 0, spawnQueue: [], gatesActive: map.arena.gates.map(() => false),
    credits: diff.start + meta.startCredits, score: 0, core: { hp: coreMax, max: coreMax },
    titan: { form, level: 1, abilityCd: 0, shield: 0, stats: ts },
    pads: map.arena.pads.map((p, i) => ({ i, x: p.x, z: p.z, y: p.y || 0, tower: null })),
    towers: [], enemies: [], projectiles: [], _pending: [], nextId: 1,
    bpIndex: 0, buildMode: false, ghost: { pad: -1, valid: false, reason: '', quick: false, kind: 'pulse' },
    focusId: -1, focusCore: false, aimOnTarget: false, salvageHold: 0, salvageTarget: -1, lastDevice: 'kb',
    player: makePlayer(),
    stats: { kills: 0, shots: 0, hits: 0, built: 0, earned: 0, spent: 0, coreHits: 0, towersLost: 0, abilities: 0 },
    events: [], rand: mulberry((Math.random() * 1e9) | 0),
    obstacles: st.obstacles, grounds: st.grounds, shardAward: 0,
  };
}
export function begin(s, diffKey, mapKey, titanKey, meta) {
  Object.assign(s, createSim(diffKey, mapKey, titanKey, meta));
  s.state = 'prep'; s.prepLeft = BAL.prep.first;
  ev(s, { type: 'prepStart', first: true });
}
export function continueEndless(s) { s.endless = true; s.state = 'prep'; s.prepLeft = BAL.prep.between; ev(s, { type: 'prepStart' }); }
function ev(s, e) { s.events.push(e); }

function groundAt(s, x, z, feet, tol) {
  let g = 0;
  for (const r of s.grounds) {
    let top = 0;
    if (r.type === 'box') { if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue; top = r.top; }
    else if (r.type === 'circle') { const dx = x - r.x, dz = z - r.z; if (dx * dx + dz * dz > r.r * r.r) continue; top = r.top; }
    else {
      if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue;
      const t = r.dir === 'x+' ? (x - r.minX) / (r.maxX - r.minX) : r.dir === 'x-' ? (r.maxX - x) / (r.maxX - r.minX)
        : r.dir === 'z+' ? (z - r.minZ) / (r.maxZ - r.minZ) : (r.maxZ - z) / (r.maxZ - r.minZ);
      top = r.h * clamp(t, 0, 1);
    }
    if (top <= feet + tol && top > g) g = top;
  }
  return g;
}
function collidePlayer(s, p) {
  const P = BAL.player, r = P.radius, maxR = s.map.arena.radius - 1.5;
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    const rr = Math.hypot(p.x, p.z);
    if (rr > maxR) { p.x *= maxR / rr; p.z *= maxR / rr; moved = true; }
    for (const o of s.obstacles) {
      if (p.feet >= o.top - P.step) continue;
      const cx = clamp(p.x, o.minX, o.maxX), cz = clamp(p.z, o.minZ, o.maxZ);
      const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 > 1e-9) { const d = Math.sqrt(d2), k = (r - d) / d; p.x += dx * k; p.z += dz * k; }
        else {
          const l = p.x - o.minX, ri = o.maxX - p.x, t = p.z - o.minZ, b = o.maxZ - p.z, m = Math.min(l, ri, t, b);
          if (m === l) p.x = o.minX - r; else if (m === ri) p.x = o.maxX + r; else if (m === t) p.z = o.minZ - r; else p.z = o.maxZ + r;
        }
        moved = true;
      }
    }
    const cyls = [{ x: 0, z: 0, r: BAL.core.radius + 0.35, y0: 0, y1: 3.4 }];
    for (const t of s.towers) cyls.push({ x: t.x, z: t.z, r: 1.05, y0: t.padY, y1: t.padY + 2.7 });
    for (const c of cyls) {
      if (p.feet > c.y1 || p.feet + P.height < c.y0) continue;
      const dx = p.x - c.x, dz = p.z - c.z, rr2 = c.r + r, d2 = dx * dx + dz * dz;
      if (d2 < rr2 * rr2 && d2 > 1e-9) { const d = Math.sqrt(d2), k = (rr2 - d) / d; p.x += dx * k; p.z += dz * k; moved = true; }
    }
    if (!moved) break;
  }
}
function rayWorld(s, o, d, range) {
  let t = range;
  if (d.y < -1e-4) { const tg = -o.y / d.y; if (tg > 0 && tg < t) t = tg; }
  for (const b of s.obstacles) { const tb = rayBox(o, d, [b.minX, 0, b.minZ], [b.maxX, b.top, b.maxZ]); if (tb !== null && tb < t) t = tb; }
  const cr = BAL.core.radius + 0.2;
  const tc = rayBox(o, d, [-cr, 0, -cr], [cr, 3.2, cr]);
  if (tc !== null && tc < t) t = tc;
  return t;
}
const chest = e => ({ x: e.x, y: e.y + e.def.height * 0.52, z: e.z });
const headP = e => ({ x: e.x, y: e.y + e.def.height * 0.86, z: e.z });

function dealDamage(s, e, dmg, opt = {}) {
  if (e.dead) return 0;
  if (e.def.boss) dmg *= s.mb.bossDmg;
  const armor = (!opt.pierce && e.def.armor) ? e.def.armor : 0;
  const actual = Math.max(1, dmg - armor);
  e.hp -= actual; e.flash = 0.12;
  if (e.hp <= 0) killEnemy(s, e);
  return actual;
}
function killEnemy(s, e) {
  if (e.dead) return;
  e.dead = true;
  const bounty = Math.round(e.def.bounty * s.diff.bounty * s.mb.bounty);
  s.credits += bounty; s.stats.earned += bounty; s.stats.kills++; s.score += bounty * 10;
  ev(s, { type: 'enemyDeath', pos: { x: e.x, y: e.y, z: e.z }, kind: e.type, bounty, boss: !!e.def.boss });
  if (e.def.split) for (let i = 0; i < e.def.split.n; i++)
    s._pending.push({ type: e.def.split.type, gate: e.gate, hpMul: e.def.split.hpMul, at: { x: e.x + (s.rand() - 0.5) * 1.2, z: e.z + (s.rand() - 0.5) * 1.2 }, wp: e.wp, baseMul: e.baseMul });
}
function damagePlayer(s, dmg) {
  const p = s.player;
  p.hp -= dmg; p.lastHurt = s.time;
  ev(s, { type: 'playerHit', dmg });
  if (p.hp <= 0) { p.hp = 0; p.deadT = BAL.player.respawn; ev(s, { type: 'playerDown' }); }
}
function applySlow(e, mul, dur) { e.slowMul = Math.min(e.slowMul === 1 ? mul : e.slowMul, mul); e.slowT = Math.max(e.slowT, dur); }
function applyBurn(e, dps, dur) { e.burn = { dps: Math.max(e.burn ? e.burn.dps : 0, dps), t: Math.max(e.burn ? e.burn.t : 0, dur) }; }
function applyVenom(e, dps, dur, max) { const st = e.venom ? e.venom.stacks : 0; e.venom = { dps: Math.max(e.venom ? e.venom.dps : 0, dps), stacks: Math.min(max, st + 1), t: dur }; }
function startReload(s) {
  const p = s.player, W = BAL.weapon;
  if (p.reloading || p.ammo >= W.mag || p.deadT > 0) return;
  p.reloading = true; p.reloadT = 0; ev(s, { type: 'reload' });
}
function fire(s, cmd) {
  const W = BAL.weapon, P = BAL.player, p = s.player;
  p.fireCd = 1 / W.rps; p.ammo--; s.stats.shots++;
  const eye = { x: p.x, y: p.feet + P.eye, z: p.z };
  let d = aimDir(p);
  const spread = (W.spread + p.bloom) * (1 - (1 - W.adsSpreadMul) * p.ads) * (p.moving && p.grounded ? 1.3 : 1);
  d = jitterDir(d, spread, s.rand);
  const cone = (cmd.device === 'pad' ? W.assistConePad : W.assistConeKb) * (cmd.assist || 0);
  if (cone > 0) {
    let best = null, ba = cone;
    for (const e of s.enemies) { if (e.dead) continue; const c = chest(e), v = norm({ x: c.x - eye.x, y: c.y - eye.y, z: c.z - eye.z }); const a = angleBetween(d, v); if (a < ba) { ba = a; best = v; } }
    if (best) d = best;
  }
  let bt = rayWorld(s, eye, d, W.range), be = null, bhead = false;
  for (const e of s.enemies) {
    if (e.dead) continue;
    const th = raySphere(eye, d, headP(e), e.def.radius * 0.5);
    if (th !== null && th < bt) { bt = th; be = e; bhead = true; }
    const tb = raySphere(eye, d, chest(e), e.def.radius);
    if (tb !== null && tb < bt) { bt = tb; be = e; bhead = false; }
  }
  const hp = { x: eye.x + d.x * bt, y: eye.y + d.y * bt, z: eye.z + d.z * bt };
  ev(s, { type: 'shot', to: hp, world: !be });
  if (be) {
    s.stats.hits++;
    const crit = bhead ? W.critMul * s.mb.critMul : 1;
    const actual = dealDamage(s, be, W.dmg * s.mb.playerDmg * crit, { crit: bhead });
    ev(s, { type: 'enemyHit', pos: hp, dmg: Math.round(actual), crit: bhead, kill: be.dead });
  }
  p.bloom = Math.min(W.bloomMax, p.bloom + W.bloomPerShot);
}

export function computeStats(kind, level) {
  const d = BAL.towers[kind];
  const st = { dmg: d.dmg, range: d.range, rate: d.rate, splash: d.splash || 0, chain: d.chain || 0, slowMul: d.slow ? d.slow.mul : 1, venomDps: d.venom ? d.venom.dps : 0 };
  for (let i = 0; i < level - 1 && i < d.upg.length; i++) {
    const u = d.upg[i];
    st.dmg *= u.dmg || 1; st.range *= u.range || 1; st.rate *= u.rate || 1;
    st.splash *= u.splash || 1; st.chain += u.chain || 0; st.slowMul *= u.slowMul || 1; st.venomDps *= u.venomDps || 1;
  }
  return st;
}
function towerMaxHp(s, def, level) { return Math.round(def.hp * s.mb.towerHp * (1 + 0.35 * (level - 1))); }
function placeTower(s, padI, kind) {
  const pad = s.pads[padI], d = BAL.towers[kind];
  const stats = computeStats(kind, 1); stats.dmg *= s.mb.towerDmg;
  const maxHp = towerMaxHp(s, d, 1);
  const t = { id: s.nextId++, kind, def: d, x: pad.x, z: pad.z, padY: pad.y, pad: padI, level: 1, hp: maxHp, maxHp, cd: 0.25, yaw: faceYaw(-pad.x, -pad.z), invested: d.cost, stats };
  pad.tower = t; s.towers.push(t);
  s.credits -= d.cost; s.stats.spent += d.cost; s.stats.built++;
  ev(s, { type: 'place', pos: { x: t.x, y: t.padY, z: t.z }, kind, cost: d.cost });
}
function removeTower(s, t) { s.pads[t.pad].tower = null; const i = s.towers.indexOf(t); if (i >= 0) s.towers.splice(i, 1); if (s.focusId === t.id) s.focusId = -1; }
function destroyTower(s, t) { ev(s, { type: 'towerDown', pos: { x: t.x, y: t.padY, z: t.z }, kind: t.kind }); s.stats.towersLost++; removeTower(s, t); }
function tryUpgrade(s, t) {
  if (t.level >= 3) return ev(s, { type: 'error', msg: 'MAX LEVEL REACHED' });
  const cost = t.def.upg[t.level - 1].cost;
  if (s.credits < cost) return ev(s, { type: 'error', msg: `UPGRADE NEEDS ${cost}c` });
  s.credits -= cost; s.stats.spent += cost; t.invested += cost; t.level++;
  t.stats = computeStats(t.kind, t.level); t.stats.dmg *= s.mb.towerDmg;
  t.maxHp = towerMaxHp(s, t.def, t.level); t.hp = t.maxHp;
  ev(s, { type: 'upgrade', pos: { x: t.x, y: t.padY, z: t.z }, kind: t.kind, level: t.level });
}
function tryRepair(s, t) {
  const missing = t.maxHp - t.hp;
  if (missing < 1) return ev(s, { type: 'error', msg: 'INTEGRITY FULL' });
  const cost = Math.ceil(missing * BAL.economy.repairPerHp);
  if (s.credits < cost) return ev(s, { type: 'error', msg: `REPAIR NEEDS ${cost}c` });
  s.credits -= cost; s.stats.spent += cost; t.hp = t.maxHp;
  ev(s, { type: 'repair', pos: { x: t.x, y: t.padY, z: t.z }, cost });
}
function salvage(s, t) {
  const refund = Math.floor(t.invested * BAL.economy.salvage);
  s.credits += refund; s.stats.earned += refund;
  ev(s, { type: 'salvage', pos: { x: t.x, y: t.padY, z: t.z }, refund, kind: t.kind });
  removeTower(s, t);
}
function upgradeTitan(s) {
  const t = s.titan;
  if (t.level >= 5) return ev(s, { type: 'error', msg: 'TITAN MAX LEVEL' });
  const cost = BAL.titanUpgrades[t.level - 1].cost;
  if (s.credits < cost) return ev(s, { type: 'error', msg: `TITAN NEEDS ${cost}c` });
  const oldMax = t.stats.maxHp;
  s.credits -= cost; s.stats.spent += cost; t.level++;
  t.stats = titanStats(t.form, t.level);
  const newMax = t.stats.maxHp + s.mb.coreHp;
  s.core.hp += newMax - (oldMax + s.mb.coreHp); s.core.max = newMax;
  ev(s, { type: 'titanUpgrade', level: t.level, form: t.form.key });
}
function triggerTitan(s) {
  const t = s.titan, f = t.form, st = t.stats;
  if (t.abilityCd > 0) return;
  t.abilityCd = st.abilityCd; s.stats.abilities++;
  if (f.key === 'ember') {
    for (const e of s.enemies) { if (e.dead) continue; if (Math.hypot(e.x, e.z) > st.radius + e.def.radius) continue; dealDamage(s, e, st.abilityDmg, { pierce: true }); applyBurn(e, f.ability.burn.dps, f.ability.burn.dur); }
    ev(s, { type: 'titanAbility', form: 'ember', radius: st.radius, color: f.color });
  } else if (f.key === 'aegis') {
    t.shield = f.ability.shield + t.level * 8;
    for (const e of s.enemies) { if (e.dead) continue; if (Math.hypot(e.x, e.z) > st.radius) continue; applySlow(e, f.ability.slow.mul, f.ability.slow.dur); }
    ev(s, { type: 'titanAbility', form: 'aegis', radius: st.radius, shield: t.shield, color: f.color });
  } else {
    const alive = s.enemies.filter(e => !e.dead).sort((a, b) => b.hp - a.hp).slice(0, f.ability.chains);
    const pts = [{ x: 0, y: 3.3, z: 0 }];
    alive.forEach((e, i) => { dealDamage(s, e, st.abilityDmg * Math.pow(f.ability.falloff, i), { pierce: true }); e.stunT = Math.max(e.stunT, 0.4); pts.push(chest(e)); });
    ev(s, { type: 'titanAbility', form: 'storm', pts, color: f.color });
  }
}
function acquire(s, t) {
  let best = null, bd = 1e9;
  const R = t.stats.range, minR = t.def.minRange || 0;
  for (const e of s.enemies) {
    if (e.dead || (!t.def.air && e.def.fly)) continue;
    const dx = e.x - t.x, dz = e.z - t.z, d2 = dx * dx + dz * dz, rr = R + e.def.radius;
    if (d2 > rr * rr || d2 < minR * minR) continue;
    const cd = e.x * e.x + e.z * e.z;
    if (cd < bd) { bd = cd; best = e; }
  }
  return best;
}
const muzzleOf = (t, h) => ({ x: t.x - Math.sin(t.yaw) * 0.7, y: t.padY + h, z: t.z - Math.cos(t.yaw) * 0.7 });
function stepTowers(s, dt) {
  for (const t of s.towers) {
    t.cd -= dt;
    const target = acquire(s, t);
    if (target) { const want = faceYaw(target.x - t.x, target.z - t.z); t.yaw += angDiff(t.yaw, want) * Math.min(1, dt * 9); }
    if (t.cd > 0 || !target) continue;
    const st = t.stats, d = t.def;
    t.cd = 1 / st.rate;
    if (t.kind === 'pulse') {
      const m = muzzleOf(t, 1.5), c = chest(target);
      const dist = Math.hypot(c.x - m.x, c.y - m.y, c.z - m.z), tt = dist / d.projSpeed;
      const aim = norm({ x: c.x + target.vx * tt - m.x, y: c.y - m.y, z: c.z + target.vz * tt - m.z });
      s.projectiles.push({ id: s.nextId++, kind: 'bolt', x: m.x, y: m.y, z: m.z, px: m.x, py: m.y, pz: m.z, vx: aim.x * d.projSpeed, vy: aim.y * d.projSpeed, vz: aim.z * d.projSpeed, dmg: st.dmg, life: (st.range + 4) / d.projSpeed, color: d.color });
      ev(s, { type: 'towerShot', kind: 'pulse', pos: m });
    } else if (t.kind === 'mortar') {
      const m = muzzleOf(t, 1.2), dist = Math.hypot(target.x - t.x, target.z - t.z), dur = clamp(dist / d.shellSpeed, 0.55, 1.6);
      const p1 = { x: target.x + target.vx * dur, z: target.z + target.vz * dur };
      s.projectiles.push({ id: s.nextId++, kind: 'shell', x: m.x, y: m.y, z: m.z, px: m.x, py: m.y, pz: m.z, x0: m.x, y0: m.y, z0: m.z, x1: p1.x, z1: p1.z, t: 0, dur, apex: Math.max(2.5, dist * 0.3), dmg: st.dmg, splash: st.splash, burn: d.burn, color: d.color });
      ev(s, { type: 'towerShot', kind: 'mortar', pos: m });
    } else if (t.kind === 'cryo') {
      for (const e of s.enemies) { if (e.dead) continue; const dx = e.x - t.x, dz = e.z - t.z; if (dx * dx + dz * dz > (st.range + e.def.radius) ** 2) continue; dealDamage(s, e, st.dmg, { pierce: true }); applySlow(e, st.slowMul, d.slow.dur); }
      ev(s, { type: 'cryo', pos: { x: t.x, y: t.padY, z: t.z }, r: st.range });
    } else if (t.kind === 'arc') {
      const pts = [muzzleOf(t, 2.3)], hit = [target];
      let cur = target;
      for (let i = 1; i < st.chain; i++) {
        let nx = null, nd = d.chainRange;
        for (const e of s.enemies) { if (e.dead || hit.includes(e)) continue; const dd = Math.hypot(e.x - cur.x, e.z - cur.z); if (dd < nd) { nd = dd; nx = e; } }
        if (!nx) break; hit.push(nx); cur = nx;
      }
      hit.forEach((e, i) => { dealDamage(s, e, st.dmg * Math.pow(d.falloff, i), { pierce: true }); e.stunT = Math.max(e.stunT, d.stun); pts.push(chest(e)); });
      ev(s, { type: 'chain', pts, color: d.color });
    } else if (t.kind === 'venom') {
      let any = false;
      for (const e of s.enemies) {
        if (e.dead) continue;
        const dx = e.x - t.x, dz = e.z - t.z, dd = Math.hypot(dx, dz);
        if (dd > st.range + e.def.radius || Math.abs(angDiff(t.yaw, faceYaw(dx, dz))) > d.cone) continue;
        applyVenom(e, st.venomDps, d.venom.dur, d.venom.max); dealDamage(s, e, st.dmg, { pierce: true }); any = true;
      }
      if (any) ev(s, { type: 'venom', pos: muzzleOf(t, 1.2), yaw: t.yaw, range: st.range, color: d.color });
    }
  }
}
function stepProjectiles(s, dt) {
  for (const pr of s.projectiles) {
    if (pr.kind === 'bolt') {
      pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.z += pr.vz * dt; pr.life -= dt;
      for (const e of s.enemies) {
        if (e.dead) continue;
        const c = chest(e), rr = e.def.radius + 0.22;
        if ((pr.x - c.x) ** 2 + (pr.y - c.y) ** 2 + (pr.z - c.z) ** 2 < rr * rr) { dealDamage(s, e, pr.dmg, {}); ev(s, { type: 'boltHit', pos: { x: pr.x, y: pr.y, z: pr.z }, color: pr.color }); pr.life = -1; break; }
      }
      if (pr.y < 0.02) pr.life = -1;
    } else {
      pr.t += dt;
      const k = Math.min(1, pr.t / pr.dur);
      pr.x = pr.x0 + (pr.x1 - pr.x0) * k; pr.z = pr.z0 + (pr.z1 - pr.z0) * k;
      pr.y = pr.y0 + (0.15 - pr.y0) * k + pr.apex * 4 * k * (1 - k);
      if (k >= 1) {
        for (const e of s.enemies) { if (e.dead || e.def.fly) continue; const dd = Math.hypot(e.x - pr.x, e.z - pr.z); if (dd > pr.splash + e.def.radius) continue; dealDamage(s, e, pr.dmg * (1 - 0.55 * clamp(dd / pr.splash, 0, 1)), {}); applyBurn(e, pr.burn.dps, pr.burn.dur); }
        ev(s, { type: 'splash', pos: { x: pr.x, y: 0.1, z: pr.z }, r: pr.splash });
        pr.life = -1;
      }
    }
  }
  s.projectiles = s.projectiles.filter(p => p.life === undefined || p.life > 0);
}

function spawnEnemy(s, type, gate, baseMul, opt = {}) {
  const def = BAL.enemies[type], lane = s.map.arena.lanes[gate];
  const at = opt.at || lane[0];
  const hp = Math.max(4, Math.round(def.hp * baseMul * (opt.hpMul || 1)));
  const e = { id: s.nextId++, type, def, gate, baseMul, wp: opt.wp ?? 1,
    x: at.x + (s.rand() - 0.5) * 1.4, z: at.z + (s.rand() - 0.5) * 1.4, px: at.x, pz: at.z, py: def.fly ? def.hover : 0,
    y: def.fly ? def.hover : 0, hp, maxHp: hp, slowMul: 1, slowT: 0, stunT: 0, burn: null, venom: null, dotAcc: 0,
    flash: 0, contactCd: 0.6, attackCd: 0, stompCd: def.stomp ? def.stomp.cd * 0.6 : 0, broodCd: def.brood ? def.brood.cd : 0,
    phase: s.rand() * TAU, facing: 0, vx: 0, vz: 0, dead: false };
  e.px = e.x; e.pz = e.z;
  s.enemies.push(e);
  ev(s, { type: 'spawn', pos: { x: e.x, y: 0, z: e.z }, gate, boss: !!def.boss });
  return e;
}
function coreReach(s, e) {
  e.dead = true;
  let dmg = e.def.coreDmg;
  if (s.titan.shield > 0) { const absorbed = Math.min(s.titan.shield, dmg); s.titan.shield -= absorbed; dmg -= absorbed; ev(s, { type: 'shieldHit', absorbed }); }
  if (dmg > 0) { s.core.hp -= dmg; s.stats.coreHits++; ev(s, { type: 'coreHit', dmg, kind: e.type }); }
}
function stepEnemies(s, dt) {
  const P = BAL.player, p = s.player;
  for (const e of s.enemies) {
    if (e.dead) continue;
    e.flash = Math.max(0, e.flash - dt); e.contactCd -= dt;
    e.dotAcc += dt;
    if (e.dotAcc >= 0.5) {
      let dd = 0;
      if (e.burn && e.burn.t > 0) dd += e.burn.dps;
      if (e.venom && e.venom.t > 0) dd += e.venom.dps * e.venom.stacks;
      if (dd > 0) dealDamage(s, e, dd * e.dotAcc, { pierce: true });
      e.dotAcc = 0;
    }
    if (e.burn) e.burn.t -= dt;
    if (e.venom) e.venom.t -= dt;
    if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) e.slowMul = 1; }
    if (e.stunT > 0) e.stunT -= dt;
    if (e.dead) continue;
    if (e.def.brood) { e.broodCd -= dt; if (e.broodCd <= 0) { e.broodCd = e.def.brood.cd; for (let i = 0; i < e.def.brood.n; i++) s._pending.push({ type: e.def.brood.type, gate: e.gate, at: { x: e.x, z: e.z }, wp: e.wp, baseMul: e.baseMul }); ev(s, { type: 'brood', pos: { x: e.x, y: e.y, z: e.z } }); } }
    if (e.def.stomp && s.state === 'combat') {
      e.stompCd -= dt;
      if (e.stompCd <= 0) {
        e.stompCd = e.def.stomp.cd; let any = false;
        for (const t of [...s.towers]) { if (Math.hypot(t.x - e.x, t.z - e.z) < e.def.stomp.r + 1) { t.hp -= e.def.stomp.dmg; any = true; ev(s, { type: 'towerHit', pos: { x: t.x, y: t.padY, z: t.z } }); if (t.hp <= 0) destroyTower(s, t); } }
        if (any) ev(s, { type: 'stomp', pos: { x: e.x, y: 0, z: e.z }, r: e.def.stomp.r });
      }
    }
    let engaged = null;
    if (e.def.siege) { let bd = e.def.siege.r; for (const t of s.towers) { const dd = Math.hypot(t.x - e.x, t.z - e.z); if (dd < bd) { bd = dd; engaged = t; } } }
    if (engaged) {
      e.vx = e.vz = 0; e.facing = faceYaw(engaged.x - e.x, engaged.z - e.z);
      e.attackCd -= dt;
      if (e.attackCd <= 0 && e.stunT <= 0) { e.attackCd = e.def.siege.cd; engaged.hp -= e.def.siege.dmg; ev(s, { type: 'towerHit', pos: { x: engaged.x, y: engaged.padY, z: engaged.z } }); if (engaged.hp <= 0) destroyTower(s, engaged); }
    } else if (e.stunT > 0) { e.vx = e.vz = 0; }
    else {
      const lane = s.map.arena.lanes[e.gate];
      let wp = lane[e.wp];
      if (!wp) { coreReach(s, e); continue; }
      let dx = wp.x - e.x, dz = wp.z - e.z, d = Math.hypot(dx, dz);
      if (d < 1.0) { e.wp++; if (e.wp >= lane.length) { coreReach(s, e); continue; } wp = lane[e.wp]; dx = wp.x - e.x; dz = wp.z - e.z; d = Math.hypot(dx, dz); }
      const spd = e.def.speed * e.slowMul, inv = 1 / Math.max(0.001, d);
      e.vx = dx * inv * spd; e.vz = dz * inv * spd;
      e.x += e.vx * dt; e.z += e.vz * dt; e.facing = faceYaw(e.vx, e.vz);
    }
    if (p.deadT <= 0 && e.contactCd <= 0 && p.dashT <= 0) {
      const dx = p.x - e.x, dz = p.z - e.z, rr = e.def.radius + P.radius + 0.12;
      if (dx * dx + dz * dz < rr * rr && Math.abs(e.y - p.feet) < 2.1) { e.contactCd = 0.9; damagePlayer(s, e.def.contact); }
    }
  }
  const es = s.enemies;
  for (let i = 0; i < es.length; i++) { const a = es[i]; if (a.dead) continue;
    for (let j = i + 1; j < es.length; j++) { const b = es[j]; if (b.dead || (!!a.def.fly !== !!b.def.fly)) continue;
      const dx = b.x - a.x, dz = b.z - a.z, minD = (a.def.radius + b.def.radius) * 0.85, d2 = dx * dx + dz * dz;
      if (d2 < minD * minD && d2 > 1e-6) { const d = Math.sqrt(d2), k = (minD - d) / d * 0.5; a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k; } } }
  if (s._pending.length) { for (const pd of s._pending) spawnEnemy(s, pd.type, pd.gate, pd.baseMul || 1, pd); s._pending.length = 0; }
  s.enemies = s.enemies.filter(e => !e.dead);
}

function genEndless(n) {
  const k = n - 12, g = n % 3;
  const entries = [
    { delay: 0, type: 'scuttler', gate: g, count: 8 + k * 2, gap: 0.7 },
    { delay: 4, type: 'husk', gate: (g + 1) % 3, count: 3 + k, gap: 1.6 },
    { delay: 8, type: 'wisp', gate: (g + 2) % 3, count: 4 + k, gap: 1.1 },
    { delay: 12, type: 'splitter', gate: g, count: 2 + Math.floor(k / 2), gap: 2.4 },
    { delay: 16, type: 'ravager', gate: (g + 1) % 3, count: 2 + Math.floor(k / 2), gap: 2.6 },
  ];
  if (k % 3 === 0) entries.push({ delay: 20, type: 'herald', gate: g, count: 1 + Math.floor(k / 9), gap: 14 });
  else entries.push({ delay: 18, type: 'bulwark', gate: (g + 2) % 3, count: 1 + Math.floor(k / 3), gap: 6 });
  return { label: 'ENDLESS ' + k, entries };
}
function startWave(s) {
  s.wave++;
  const def = s.wave <= BAL.waves.length ? BAL.waves[s.wave - 1] : genEndless(s.wave);
  s.waveLabel = def.label; s.state = 'combat'; s.waveTime = 0; s.spawnQueue = [];
  s.gatesActive = s.map.arena.gates.map(() => false);
  const G = s.map.arena.gates.length;
  const baseMul = (1 + 0.13 * (s.wave - 1)) * s.diff.hp * (s.wave > 12 ? Math.pow(1.13, s.wave - 12) : 1);
  let boss = false;
  for (const en of def.entries) {
    const g = en.gate % G;
    s.gatesActive[g] = true;
    if (en.type === 'herald') boss = true;
    for (let i = 0; i < en.count; i++) s.spawnQueue.push({ t: en.delay + i * en.gap, type: en.type, gate: g, baseMul });
    if (G > 3 && en.gate === 0) { s.gatesActive[3] = true; for (let i = 0; i < en.count; i++) s.spawnQueue.push({ t: en.delay + 1.5 + i * en.gap, type: en.type, gate: 3, baseMul }); }
  }
  s.spawnQueue.sort((a, b) => a.t - b.t);
  s.waveTotal = s.spawnQueue.length;
  ev(s, { type: 'waveStart', wave: s.wave, label: def.label, total: s.waveTotal, boss });
}
function awardShards(s) {
  const sh = BAL.shards;
  return Math.max(1, Math.round((s.stats.kills * sh.perKill + s.wave * sh.perWave + (s.state === 'victory' ? sh.victory : sh.defeat)) * s.mb.shardGain));
}
function waveCleared(s) {
  const bonus = BAL.economy.waveBonus(s.wave) + s.mb.waveBonus;
  s.credits += bonus; s.stats.earned += bonus; s.score += bonus * 5;
  ev(s, { type: 'waveClear', wave: s.wave, bonus });
  if (s.wave >= s.totalWaves && !s.endless) { s.state = 'victory'; s.score += s.core.hp * 20; s.shardAward = awardShards(s); ev(s, { type: 'victory', shards: s.shardAward }); }
  else { s.state = 'prep'; s.prepLeft = BAL.prep.between; ev(s, { type: 'prepStart' }); }
}

function stepPlayer(s, cmd, dt) {
  const P = BAL.player, W = BAL.weapon, p = s.player;
  if (p.deadT > 0) {
    p.deadT -= dt; p.vx = p.vz = 0;
    if (p.deadT <= 0) {
      const pen = Math.floor(s.credits * P.deathPenalty);
      s.credits -= pen;
      p.x = P.spawn.x; p.z = P.spawn.z; p.feet = 0; p.px = p.x; p.pz = p.z; p.pfeet = 0;
      p.vx = p.vz = p.vy = 0; p.hp = p.maxHp; p.ammo = W.mag; p.reloading = false; p.grounded = true;
      ev(s, { type: 'respawn', penalty: pen });
    }
    return;
  }
  p.fireCd -= dt; p.dashCd -= dt;
  p.ads += ((cmd.ads ? 1 : 0) - p.ads) * Math.min(1, dt * 10);
  let ix = cmd.mx || 0, iy = cmd.my || 0;
  const il = Math.hypot(ix, iy); if (il > 1) { ix /= il; iy /= il; }
  const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
  const wx = -sy * iy + cy * ix, wz = -cy * iy - sy * ix;
  p.moving = il > 0.05;
  p.sprinting = !!cmd.sprint && iy > 0.3 && p.moving && p.ads < 0.5;
  const spd = (p.sprinting ? P.sprint : P.walk) * (1 - 0.32 * p.ads);
  if (cmd.dash && p.dashCd <= 0) {
    const dl = Math.hypot(wx, wz);
    p.dashDx = dl > 0.01 ? wx / dl : -sy; p.dashDz = dl > 0.01 ? wz / dl : -cy;
    p.dashT = P.dashTime; p.dashCd = P.dashCd * s.mb.dashCd;
    ev(s, { type: 'dash' });
  }
  if (p.dashT > 0) { p.dashT -= dt; p.vx = p.dashDx * P.dashSpeed; p.vz = p.dashDz * P.dashSpeed; }
  else { const acc = (p.grounded ? P.accel : P.airAccel) * dt; p.vx = approach(p.vx, wx * spd, acc); p.vz = approach(p.vz, wz * spd, acc); }
  if (cmd.jump && p.grounded) { p.vy = P.jump; p.grounded = false; ev(s, { type: 'jump' }); }
  p.vy -= P.gravity * dt;
  p.x += p.vx * dt; p.z += p.vz * dt;
  collidePlayer(s, p);
  const g = groundAt(s, p.x, p.z, p.feet, p.grounded ? P.step : 0.06);
  p.feet += p.vy * dt;
  if (p.feet <= g) { if (!p.grounded && p.vy < -8) ev(s, { type: 'land', pos: { x: p.x, y: g, z: p.z } }); p.feet = g; p.vy = 0; p.grounded = true; }
  else if (p.feet > g + 0.03) p.grounded = false;
  if (p.grounded && p.moving) p.walkT += dt * (p.sprinting ? 1.5 : 1);
  if (s.time - p.lastHurt > P.regenDelay && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + P.regenRate * s.mb.regen * dt);
  if (p.reloading) { p.reloadT += dt; if (p.reloadT >= W.reload) { p.reloading = false; p.ammo = W.mag; ev(s, { type: 'reloadDone' }); } }
  p.bloom = Math.max(0, p.bloom - W.bloomDecay * dt);
  if (cmd.fire && !s.buildMode) { if (p.reloading) { /* wait */ } else if (p.ammo <= 0) startReload(s); else if (p.fireCd <= 0) fire(s, cmd); }
}

function stepAim(s, cmd) {
  const P = BAL.player, p = s.player;
  const eye = { x: p.x, y: p.feet + P.eye, z: p.z }, d = aimDir(p);
  let fid = -1, fa = 0.10;
  for (const t of s.towers) {
    const c = { x: t.x - eye.x, y: t.padY + 1.2 - eye.y, z: t.z - eye.z };
    const dist = Math.hypot(c.x, c.y, c.z); if (dist > 30) continue;
    const a = angleBetween(d, norm(c)); if (a < fa) { fa = a; fid = t.id; }
  }
  s.focusId = fid;
  const coreC = { x: -eye.x, y: 2.6 - eye.y, z: -eye.z };
  const coreDist = Math.hypot(coreC.x, coreC.y, coreC.z);
  s.focusCore = fid < 0 && coreDist < 30 && angleBetween(d, norm(coreC)) < 0.13;
  let pi = -1, pa = 0.115;
  for (const pad of s.pads) {
    const c = { x: pad.x - eye.x, y: pad.y + 0.35 - eye.y, z: pad.z - eye.z };
    const dist = Math.hypot(c.x, c.y, c.z); if (dist > 30) continue;
    const a = angleBetween(d, norm(c)); if (a < pa) { pa = a; pi = pad.i; }
  }
  const kind = BAL.towerOrder[s.bpIndex], def = BAL.towers[kind];
  let valid = false, reason = '';
  if (pi >= 0) {
    const pad = s.pads[pi];
    if (pad.tower) reason = 'PAD OCCUPIED';
    else if (s.credits < def.cost) reason = `NEED ${def.cost}c`;
    else if (Math.hypot(p.x - pad.x, p.z - pad.z) < 1.5 && Math.abs(p.feet - pad.y) < 2) reason = 'STEP OFF THE PAD';
    else valid = true;
  }
  s.ghost = { pad: pi, valid, reason, quick: pi >= 0 && !s.pads[pi].tower, kind };
  s.aimOnTarget = false;
  const cone = (cmd.device === 'pad' ? BAL.weapon.assistConePad : BAL.weapon.assistConeKb) * (cmd.assist || 0) * 1.5;
  if (cone > 0) for (const e of s.enemies) { if (e.dead) continue; const c = chest(e), v = norm({ x: c.x - eye.x, y: c.y - eye.y, z: c.z - eye.z }); if (angleBetween(d, v) < cone) { s.aimOnTarget = true; break; } }
}
function handleActions(s, cmd, dt) {
  const N = BAL.towerOrder.length;
  if (cmd.cycle) { s.bpIndex = (s.bpIndex + cmd.cycle + N) % N; ev(s, { type: 'bpCycle' }); }
  if (cmd.bpSelect != null && cmd.bpSelect >= 0 && cmd.bpSelect < N) { s.bpIndex = cmd.bpSelect; ev(s, { type: 'bpCycle' }); }
  if (cmd.buildToggle) { s.buildMode = !s.buildMode; ev(s, { type: 'buildMode', on: s.buildMode }); }
  if (cmd.titanAbility) triggerTitan(s);
  const p = s.player;
  if (p.deadT > 0) { s.salvageHold = 0; return; }
  if (cmd.launch && s.state === 'prep') { const bonus = Math.ceil(s.prepLeft * BAL.economy.earlyPerSec); s.credits += bonus; s.stats.earned += bonus; ev(s, { type: 'earlyBonus', bonus }); startWave(s); }
  const wantPlace = cmd.place || (cmd.firePressed && s.buildMode);
  if (wantPlace) {
    if (s.ghost.pad < 0) ev(s, { type: 'error', msg: 'AIM AT A BUILD PAD' });
    else if (!s.ghost.valid) ev(s, { type: 'error', msg: s.ghost.reason });
    else placeTower(s, s.ghost.pad, s.ghost.kind);
  }
  const focus = s.towers.find(t => t.id === s.focusId);
  if (cmd.upgrade && focus) tryUpgrade(s, focus);
  else if (cmd.upgrade && s.focusCore) upgradeTitan(s);
  if (cmd.reload && !focus && !s.focusCore) startReload(s);
  if (cmd.repair && focus) tryRepair(s, focus);
  if (cmd.salvageHeld && focus) {
    if (s.salvageTarget !== focus.id) { s.salvageTarget = focus.id; s.salvageHold = 0; }
    s.salvageHold += dt;
    if (s.salvageHold >= 0.6) { salvage(s, focus); s.salvageHold = 0; s.salvageTarget = -1; }
  } else { s.salvageHold = 0; s.salvageTarget = -1; }
}

export function update(s, cmd, dt) {
  if (s.state !== 'prep' && s.state !== 'combat') return;
  const p = s.player;
  p.px = p.x; p.pz = p.z; p.pfeet = p.feet;
  for (const e of s.enemies) { e.px = e.x; e.py = e.y; e.pz = e.z; }
  for (const pr of s.projectiles) { pr.px = pr.x; pr.py = pr.y; pr.pz = pr.z; }
  s.time += dt; s.lastDevice = cmd.device || 'kb';
  s.titan.abilityCd = Math.max(0, s.titan.abilityCd - dt);
  if (s.state === 'prep') { s.prepLeft -= dt; if (s.prepLeft <= 0) startWave(s); }
  else { s.waveTime += dt; while (s.spawnQueue.length && s.spawnQueue[0].t <= s.waveTime) { const q = s.spawnQueue.shift(); spawnEnemy(s, q.type, q.gate, q.baseMul); } }
  stepPlayer(s, cmd, dt);
  stepAim(s, cmd);
  handleActions(s, cmd, dt);
  stepTowers(s, dt);
  stepProjectiles(s, dt);
  stepEnemies(s, dt);
  if (s.core.hp <= 0 && s.state === 'combat') { s.core.hp = 0; s.state = 'defeat'; s.shardAward = awardShards(s); ev(s, { type: 'defeat', shards: s.shardAward }); return; }
  if (s.state === 'combat' && s.spawnQueue.length === 0 && s.enemies.length === 0) waveCleared(s);
}
