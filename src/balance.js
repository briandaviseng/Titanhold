// TITANHOLD — cavern-lair data. Pure balance, no rendering imports.
// Every ground structure is authored here once, so simulation colliders and
// rendered geometry describe exactly the same solid objects.
const w = (label, ...rows) => ({ label, e: rows.map(r => ({ t: r[0], n: r[1], gap: r[2], d: r[3] || 0, g: r[4] || 0 })) });
function seeded(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } let a = h >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function segDist(px, pz, a, b) { const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz; let t = l2 ? ((px - a.x) * dx + (pz - a.z) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; return Math.hypot(px - (a.x + dx * t), pz - (a.z + dz * t)); }

export const BAL = {
  version: '7.0.0',
  arenaScale: .88,
  defenderScale: .8,
  diff: {
    recruit: { label: 'RECRUIT', desc: 'Gentler swarms, richer gold.', hp: .8, bounty: 1.2, start: 240 },
    veteran: { label: 'VETERAN', desc: 'The intended delve.', hp: 1, bounty: 1, start: 200 },
    nightmare: { label: 'NIGHTMARE', desc: 'Relentless dark, lean purse.', hp: 1.35, bounty: .9, start: 170 },
  },
  prep: { first: 45, between: 28 },
  economy: { earlyPerSec: 2, salvage: .6, repairPerHp: .3, waveBonus: n => 34 + n * 8 },
  core: { radius: 2.2, daisR: 5.4 },
  player: { hp: 100, radius: .44, height: 1.75, eye: 1.62, walk: 5.4, sprint: 8.2, accel: 42, airAccel: 9, jump: 5.9, gravity: 15.5, step: .55, dashSpeed: 15.5, dashTime: .16, dashCd: 2.3, regenDelay: 4, regenRate: 15, respawn: 3, deathPenalty: .1, spawn: { x: 0, z: 12, yaw: 0 } },
  weaponShared: { adsZoom: .72, adsSpreadMul: .3, assistConePad: .06, assistConeKb: .022 },
  weapons: [
    { key: 'runecross', name: 'RUNECROSS', unlock: 0, kind: 'bolt', color: 0xffc23d, css: '#ffc23d', dmg: 26, crit: 2, rps: 3.4, mag: 8, reload: 1.15, range: 150, spread: .006, bloom: .006, bloomMax: .03, decay: .12, desc: 'Runed crossbow. Heavy bolts, true aim.' },
    { key: 'emberlock', name: 'EMBERLOCK', unlock: 2, kind: 'ember', color: 0xff5a26, css: '#ff5a26', dmg: 38, crit: 1.8, rps: 2.1, mag: 5, reload: 1.5, range: 120, spread: .012, bloom: .008, bloomMax: .035, decay: .12, splash: 1.8, burn: { dps: 5, dur: 2.5 }, desc: 'Flintlock hand-cannon. Splash embers and burn.' },
    { key: 'stormcaller', name: 'STORMCALLER', unlock: 4, kind: 'storm', color: 0xffd23d, css: '#ffd23d', dmg: 15, crit: 1.6, rps: 5.2, mag: 14, reload: 1.3, range: 130, spread: .008, bloom: .005, bloomMax: .03, decay: .12, chain: 2, chainRange: 6.5, falloff: .7, pierce: true, desc: 'Pronged arc wand. Lightning leaps, pierces armour.' },
  ],
  defenderOrder: ['hydra', 'golem', 'wyvern'],
  defenders: {
    hydra: { name: 'STORM HYDRA', element: 'Lightning', css: '#ffd23d', color: 0xffd23d, cost: 90, hp: 140, range: 11, rate: 1, dmg: 16, chain: 3, chainRange: 6.6, falloff: .75, stun: .15, air: true,
      desc: 'Bronze-scaled serpent. A new head grows each tier; lightning leaps from its jaws.',
      levels: [{ cost: 55 }, { cost: 75 }, { cost: 100 }, { cost: 140, chain: 1 }, { cost: 185 }, { cost: 240 }, { cost: 310, chain: 1 }, { cost: 400 }] },
    golem: { name: 'GLACIAL GOLEM', element: 'Ice', css: '#7fd4ff', color: 0x7fd4ff, cost: 80, hp: 180, range: 8, rate: .6, dmg: 6, slow: { mul: .55, dur: 2.6 }, air: true,
      desc: 'Riven glacier-stone colossus. Frost breath chills the hall; bulk deepens each tier.',
      levels: [{ cost: 50 }, { cost: 70 }, { cost: 95 }, { cost: 130, slowMul: .85 }, { cost: 175 }, { cost: 230 }, { cost: 300, slowMul: .85 }, { cost: 390 }] },
    wyvern: { name: 'MAGMA WYVERN', element: 'Fire', css: '#ff5a26', color: 0xff5a26, cost: 110, hp: 150, range: 15, minRange: 4, rate: .5, dmg: 30, splash: 3.3, burn: { dps: 6, dur: 3 }, air: false, shellSpeed: 14,
      desc: 'Obsidian-hide dragon with glowing fissures. Wings spread each tier. Ground only.',
      levels: [{ cost: 65 }, { cost: 90 }, { cost: 120 }, { cost: 160, splash: 1.15 }, { cost: 210 }, { cost: 270 }, { cost: 350, splash: 1.15 }, { cost: 450 }] },
  },
  enemies: {
    rat: { name: 'CAVE RAT', hp: 24, speed: 3.05, radius: .4, height: .6, coreDmg: 3, contact: 5, bounty: 5, color: 0xa89478, fly: false },
    ghoul: { name: 'GHOUL', hp: 78, speed: 1.9, radius: .52, height: 1.7, coreDmg: 8, contact: 10, bounty: 10, color: 0xa8c486, fly: false },
    bat: { name: 'CAVE BAT', hp: 34, speed: 3.4, radius: .42, height: .7, coreDmg: 5, contact: 7, bounty: 8, color: 0x9a7ad0, fly: true, hover: 2.5 },
    slime: { name: 'SLIME', hp: 70, speed: 1.95, radius: .58, height: .9, coreDmg: 8, contact: 8, bounty: 12, color: 0x9cee56, fly: false, split: { type: 'slimelet', n: 2, hpMul: .8 } },
    slimelet: { name: 'SLIMELET', hp: 20, speed: 2.8, radius: .32, height: .5, coreDmg: 2, contact: 4, bounty: 3, color: 0xb6f878, fly: false },
    imp: { name: 'IMP', hp: 95, speed: 2.4, radius: .47, height: 1.3, coreDmg: 9, contact: 11, bounty: 14, color: 0xe06a44, fly: false, siege: { dmg: 12, cd: 1.3, r: 3.4 } },
    granite: { name: 'GRANITE HULK', hp: 260, speed: 1.15, radius: .9, height: 2.1, armor: 5, coreDmg: 16, contact: 15, bounty: 20, color: 0xa8aeb6, fly: false, stomp: { dmg: 16, r: 3.2, cd: 2.8 } },
    tyrant: { name: 'BROOD TYRANT', hp: 1500, speed: .9, radius: 1.6, height: 3.2, armor: 6, coreDmg: 40, contact: 22, bounty: 120, color: 0xc050ff, fly: false, boss: true, stomp: { dmg: 24, r: 4.4, cd: 3.2 }, brood: { type: 'rat', n: 2, cd: 7 } },
  },
  shards: { perKill: .03, perWave: 1, clear: 6, starBonus: 2 },
  metaTree: [
    { key: 'offense', name: 'WRATH', css: '#ff5a26', nodes: [
      { id: 'o1', name: 'SHARPENED BOLTS', desc: '+12% weapon damage', cost: 3, req: null, effect: { playerDmg: 1.12 } },
      { id: 'o2', name: 'ELEMENTAL FURY', desc: '+15% defender damage', cost: 5, req: 'o1', effect: { towerDmg: 1.15 } },
      { id: 'o3', name: 'DEADEYE', desc: '+20% crit multiplier', cost: 8, req: 'o2', effect: { critMul: 1.2 } },
      { id: 'o4', name: 'TYRANT BANE', desc: '+25% damage to bosses', cost: 12, req: 'o3', effect: { bossDmg: 1.25 } }] },
    { key: 'warding', name: 'WARDING', css: '#7fd4ff', nodes: [
      { id: 'd1', name: 'HEART WARD', desc: '+20 Heartstone integrity', cost: 3, req: null, effect: { coreHp: 20 } },
      { id: 'd2', name: 'MOSS SALVE', desc: '+25% health regen', cost: 5, req: 'd1', effect: { regen: 1.25 } },
      { id: 'd3', name: 'SWIFT BOOTS', desc: '-20% dash cooldown', cost: 8, req: 'd2', effect: { dashCd: .8 } },
      { id: 'd4', name: 'STONE PLATING', desc: '+30% defender HP', cost: 12, req: 'd3', effect: { towerHp: 1.3 } }] },
    { key: 'greed', name: 'GREED', css: '#ffc23d', nodes: [
      { id: 'e1', name: 'BURIED PURSE', desc: '+40 starting gold', cost: 3, req: null, effect: { startGold: 40 } },
      { id: 'e2', name: 'SCAVENGER', desc: '+15% kill bounty', cost: 5, req: 'e1', effect: { bounty: 1.15 } },
      { id: 'e3', name: 'RUNE SIPHON', desc: '+25% runeshards', cost: 8, req: 'e2', effect: { shardGain: 1.25 } },
      { id: 'e4', name: 'DEEP VEIN', desc: '+20 gold per wave', cost: 12, req: 'e3', effect: { waveBonus: 20 } }] },
  ],
  levels: [
    { key: 'upper', name: 'UPPER CAVES', sub: 'Damp stone, torchlight', css: '#ffb347', shards: 6,
      desc: 'One mouth, one long hall. The Heartstone rests in a dead-end sanctum.',
      palette: { fog: 0x3c3038, floor: 0x6e5f58, wall: 0x5b4c50, accent: 0xffb347, lane: 0xe0a860, sky: [.17, .12, .13] },
      env: { torches: 1, boulders: 1, drip: 1 },
      arena: { shape: 'rect', w: 18, d: 26, core: { x: 0, z: 20 }, spawn: { x: 0, z: 14, yaw: 0 },
        gates: [{ x: 0, z: -24, name: 'MOUTH' }],
        lanes: [[{ x: 0, z: -24 }, { x: 9, z: -16 }, { x: -8, z: -8 }, { x: 8, z: 0 }, { x: -6, z: 9 }, { x: 0, z: 20 }]],
        pads: [{ x: 13, z: -19 }, { x: -12, z: -13 }, { x: 12, z: -4 }, { x: -11, z: 4 }, { x: 8, z: 13 }, { x: -8, z: 16 }, { x: 13, z: 6 }, { x: -14, z: -20 }],
        platforms: [{ x: 11, z: 14, w: 5, d: 5, h: 1.6 }], ramps: [{ x: 7.5, z: 16.5, w: 3, d: 3.5, h: 1.6, dir: 'x+' }],
        blocks: [{ x: -15, z: 8, w: 1.8, d: 1.8, h: 1.7 }, { x: 14, z: -11, w: 1.8, d: 1.8, h: 1.7 }] },
      waves: [
        w('THE STIRRING', ['rat', 5, 2.4]), w('SCURRYING', ['rat', 7, 1.9]),
        w('A PALE SHAPE', ['rat', 6, 1.8], ['ghoul', 1, 3, 7]),
        w('HUNGRY DEAD', ['rat', 8, 1.6], ['ghoul', 2, 4, 6]),
        w('THE LONG CRAWL', ['rat', 10, 1.5]),
        w('PALE PROCESSION', ['ghoul', 4, 3.2], ['rat', 6, 1.8, 5]),
        w('FIRST TIDE', ['rat', 12, 1.3], ['ghoul', 3, 3.5, 7])] },
    { key: 'moss', name: 'MOSSY TUNNELS', sub: 'Slick stone, hanging roots', css: '#9ccb5a', shards: 7,
      desc: 'Switchbacks under a root-choked ceiling. The sanctum lies far east.',
      palette: { fog: 0x33402f, floor: 0x5f6a4c, wall: 0x4e5a40, accent: 0x9ccb5a, lane: 0x9ecb62, sky: [.11, .16, .1] },
      env: { torches: 1, mushrooms: 1, roots: 1, boulders: 1 },
      arena: { shape: 'rect', w: 24, d: 16, core: { x: 19, z: 0 }, spawn: { x: 13, z: 0, yaw: Math.PI / 2 },
        gates: [{ x: -22, z: -8, name: 'ROOT MOUTH' }],
        lanes: [[{ x: -22, z: -8 }, { x: -12, z: -11 }, { x: -3, z: -4 }, { x: -14, z: 3 }, { x: -3, z: 9 }, { x: 8, z: 4 }, { x: 3, z: -6 }, { x: 14, z: -3 }, { x: 19, z: 0 }]],
        pads: [{ x: -17, z: -4 }, { x: -7, z: -8 }, { x: -8, z: 2 }, { x: -8, z: 11 }, { x: 3, z: 11 }, { x: 12, z: 9 }, { x: 9, z: -9 }, { x: 18, z: -8 }, { x: 18, z: 6 }, { x: -20, z: 6 }],
        platforms: [{ x: 15, z: 8, w: 5, d: 5, h: 1.6 }], ramps: [{ x: 11.5, z: 10.5, w: 3, d: 3.5, h: 1.6, dir: 'x+' }],
        blocks: [{ x: -20, z: -11, w: 1.8, d: 1.8, h: 1.7 }] },
      waves: [
        w('ROOT CRAWL', ['rat', 8, 1.8]), w('WINGED DARK', ['bat', 4, 2.4], ['rat', 5, 1.8, 5]),
        w('GHOUL TRAIN', ['ghoul', 4, 3]), w('SLICK SWARM', ['rat', 10, 1.3], ['bat', 4, 2.2, 6]),
        w('ROOT AND FANG', ['ghoul', 5, 2.6], ['bat', 5, 2, 5]),
        w('HANGING DARK', ['bat', 8, 1.8], ['rat', 8, 1.5, 6]),
        w('THE GREEN TIDE', ['rat', 12, 1.2], ['ghoul', 5, 2.6, 6], ['bat', 5, 2, 12])] },
    { key: 'flood', name: 'FLOODED PASSAGES', sub: 'Shallow water, wet rock', css: '#7fd4ff', shards: 8,
      desc: 'Two currents merge over drowned flagstones toward a corner sanctum.',
      palette: { fog: 0x2e3a44, floor: 0x5a6672, wall: 0x49555f, accent: 0x7fd4ff, lane: 0x74c4e4, sky: [.1, .14, .18] },
      env: { torches: 1, water: 1, boulders: 1, drip: 1 },
      arena: { shape: 'rect', w: 21, d: 21, core: { x: -14, z: 14 }, spawn: { x: -9, z: 9, yaw: 2.356 },
        gates: [{ x: 0, z: -19, name: 'NORTH SLUICE' }, { x: 19, z: -6, name: 'EAST SLUICE' }],
        lanes: [[{ x: 0, z: -19 }, { x: -11, z: -11 }, { x: -3, z: -3 }, { x: -11, z: 6 }, { x: -14, z: 14 }],
                [{ x: 19, z: -6 }, { x: 8, z: 3 }, { x: 0, z: 11 }, { x: -8, z: 11 }, { x: -14, z: 14 }]],
        pads: [{ x: -8, z: -14 }, { x: 5, z: -11 }, { x: -14, z: -5 }, { x: 3, z: 2 }, { x: -5, z: 2 }, { x: 11, z: 10 }, { x: 3, z: 15 }, { x: -16, z: 2 }, { x: 14, z: -13 }, { x: -3, z: 16 }, { x: 16, z: 5 }, { x: -16, z: -13 }],
        platforms: [{ x: 10, z: 13, w: 5, d: 5, h: 1.6 }], ramps: [{ x: 6.5, z: 15.5, w: 3, d: 3.5, h: 1.6, dir: 'x+' }],
        blocks: [{ x: 16, z: -16, w: 1.8, d: 1.8, h: 1.7 }] },
      waves: [
        w('DRIP AND CRAWL', ['rat', 7, 1.7], ['rat', 5, 1.9, 4, 1]), w('OOZE', ['slime', 4, 3.2]),
        w('TWO CURRENTS', ['ghoul', 4, 2.8], ['slime', 3, 3.2, 4, 1]),
        w('WET WINGS', ['bat', 6, 2, 0, 1], ['rat', 7, 1.6, 5]),
        w('SPLITTING TIDE', ['slime', 5, 2.8], ['ghoul', 4, 2.8, 6, 1]),
        w('DROWNED MARCH', ['ghoul', 6, 2.2], ['slime', 4, 3, 5, 1], ['bat', 4, 2.2, 10]),
        w('UNDERWATER CHOIR', ['bat', 8, 1.8], ['slime', 5, 2.6, 6, 1]),
        w('THE FLOOD', ['rat', 12, 1.2], ['rat', 9, 1.4, 3, 1], ['slime', 5, 2.6, 9], ['ghoul', 4, 2.8, 14, 1])] },
    { key: 'crystal', name: 'CRYSTAL CAVERNS', sub: 'Jagged mineral, bright veins', css: '#c86bff', shards: 9,
      desc: 'A long glittering loop ends at a mineral sanctum. Imps raid the line.',
      palette: { fog: 0x352a48, floor: 0x635878, wall: 0x514664, accent: 0xc86bff, lane: 0xb482e4, sky: [.15, .1, .21] },
      env: { torches: 1, crystals: 1, boulders: 1 },
      arena: { shape: 'rect', w: 24, d: 18, core: { x: 19, z: 11 }, spawn: { x: 13, z: 8, yaw: Math.PI / 2 },
        gates: [{ x: -22, z: -11, name: 'GEODE MOUTH' }],
        lanes: [[{ x: -22, z: -11 }, { x: -11, z: -13 }, { x: 0, z: -8 }, { x: -11, z: -2 }, { x: 0, z: 3 }, { x: 11, z: -3 }, { x: 16, z: 3 }, { x: 11, z: 8 }, { x: 19, z: 11 }]],
        pads: [{ x: -17, z: -7 }, { x: -6, z: -11 }, { x: -6, z: 1 }, { x: 5, z: -6 }, { x: 5, z: 6 }, { x: 16, z: -8 }, { x: 19, z: 0 }, { x: 0, z: 11 }, { x: -11, z: 8 }, { x: -19, z: 3 }, { x: 13, z: 14 }, { x: -17, z: -15 }],
        platforms: [{ x: -19, z: 10, w: 5, d: 5, h: 1.6 }], ramps: [{ x: -15.5, z: 12.5, w: 3, d: 3.5, h: 1.6, dir: 'x-' }],
        blocks: [{ x: 19, z: -13, w: 1.8, d: 1.8, h: 1.7 }] },
      waves: [
        w('GLITTER CRAWL', ['rat', 9, 1.5]), w('SHARD SLIMES', ['slime', 4, 3], ['bat', 4, 2.2, 5]),
        w('RAIDERS', ['imp', 3, 3.4], ['ghoul', 4, 2.6, 5]),
        w('PRISM SWARM', ['bat', 8, 1.7], ['rat', 8, 1.4, 6]),
        w('IMP WARREN', ['imp', 5, 2.8], ['slime', 4, 3, 6]),
        w('BRIGHT TIDE', ['ghoul', 6, 2.2], ['imp', 4, 2.8, 6], ['bat', 5, 2, 12]),
        w('GEODE BURST', ['slime', 6, 2.4], ['imp', 5, 2.6, 7], ['rat', 10, 1.3, 13]),
        w('CRYSTAL FALL', ['ghoul', 7, 2], ['imp', 5, 2.6, 5], ['bat', 7, 1.8, 11], ['slime', 4, 3, 17])] },
    { key: 'chasm', name: 'DEEP CHASMS', sub: 'Narrow bridges, long drops', css: '#9fb8ff', shards: 10,
      desc: 'Stone spans over the void lead to a far sanctum. Granite hulks first appear.',
      palette: { fog: 0x2b2b3a, floor: 0x585868, wall: 0x474756, accent: 0x9fb8ff, lane: 0x94ace4, sky: [.09, .09, .15] },
      env: { torches: 1, void: 1 },
      arena: { shape: 'rect', w: 18, d: 24, core: { x: 0, z: 19 }, spawn: { x: 0, z: 13, yaw: 0 },
        gates: [{ x: 0, z: -22, name: 'BRIDGE HEAD' }],
        lanes: [[{ x: 0, z: -22 }, { x: 0, z: -11 }, { x: 11, z: -11 }, { x: 11, z: 3 }, { x: 0, z: 3 }, { x: 0, z: 19 }]],
        pads: [{ x: 5, z: -16 }, { x: -5, z: -5 }, { x: 15, z: -5 }, { x: 5, z: 8 }, { x: -5, z: 8 }, { x: 15, z: 8 }, { x: -7, z: -16 }, { x: 7, z: 16 }, { x: -7, z: 16 }, { x: 0, z: -3 }],
        platforms: [], ramps: [], blocks: [] },
      waves: [
        w('BRIDGE CRAWL', ['rat', 9, 1.5]), w('HOLLOW WINGS', ['bat', 7, 1.9]),
        w('FIRST HULK', ['granite', 2, 8], ['rat', 7, 1.6, 5]),
        w('IMP BRIDGE', ['imp', 4, 2.8], ['ghoul', 4, 2.6, 6]),
        w('STONE TRAIN', ['granite', 3, 7], ['bat', 6, 1.9, 6]),
        w('VOID SLIMES', ['slime', 5, 2.6], ['imp', 4, 2.8, 7]),
        w('THE LONG DARK', ['ghoul', 7, 2], ['granite', 3, 7, 6], ['bat', 6, 1.9, 12]),
        w('HULK PROCESSION', ['granite', 4, 6.5], ['imp', 5, 2.6, 7]),
        w('ABYSSAL TIDE', ['rat', 13, 1.1], ['granite', 3, 6.5, 6], ['imp', 5, 2.4, 12], ['bat', 7, 1.7, 18])] },
    { key: 'scorch', name: 'SCORCHED GALLERIES', sub: 'Cracked rock, ash, warm glow', css: '#ff5a26', shards: 11,
      desc: 'Twin ash-choked halls converge on a southern sanctum.',
      palette: { fog: 0x412a1e, floor: 0x755040, wall: 0x5f4034, accent: 0xff5a26, lane: 0xe87a44, sky: [.22, .12, .07] },
      env: { torches: 1, lava: 1, boulders: 1 },
      arena: { shape: 'rect', w: 22, d: 18, core: { x: 0, z: 13 }, spawn: { x: 0, z: 8, yaw: 0 },
        gates: [{ x: -20, z: -11, name: 'WEST FORGE' }, { x: 20, z: -11, name: 'EAST FORGE' }],
        lanes: [[{ x: -20, z: -11 }, { x: -11, z: -5 }, { x: -14, z: 3 }, { x: -6, z: 8 }, { x: 0, z: 13 }],
                [{ x: 20, z: -11 }, { x: 11, z: -5 }, { x: 14, z: 3 }, { x: 6, z: 8 }, { x: 0, z: 13 }]],
        pads: [{ x: -16, z: -8 }, { x: -8, z: -3 }, { x: -11, z: 8 }, { x: -3, z: 3 }, { x: 16, z: -8 }, { x: 8, z: -3 }, { x: 11, z: 8 }, { x: 3, z: 3 }, { x: -8, z: 14 }, { x: 8, z: 14 }, { x: 0, z: -8 }, { x: -19, z: 3 }],
        platforms: [{ x: -19, z: 10, w: 5, d: 5, h: 1.6 }], ramps: [{ x: -15.5, z: 12.5, w: 3, d: 3.5, h: 1.6, dir: 'x-' }],
        blocks: [{ x: 19, z: 3, w: 1.8, d: 1.8, h: 1.7 }, { x: 0, z: -14, w: 1.8, d: 1.8, h: 1.7 }] },
      waves: [
        w('ASH CRAWL', ['rat', 7, 1.6], ['rat', 7, 1.6, 3, 1]),
        w('CINDER IMPS', ['imp', 4, 2.8], ['imp', 4, 2.8, 3, 1]),
        w('FORGE HULKS', ['granite', 2, 8], ['granite', 2, 8, 4, 1]),
        w('SLAG OOZE', ['slime', 4, 2.8], ['slime', 4, 2.8, 4, 1]),
        w('BURNING WINGS', ['bat', 6, 1.9], ['bat', 6, 1.9, 3, 1]),
        w('GHOUL FORGE', ['ghoul', 6, 2.2], ['ghoul', 6, 2.2, 4, 1]),
        w('MOLTEN MARCH', ['granite', 3, 7], ['imp', 5, 2.6, 6, 1]),
        w('TWIN TIDES', ['rat', 12, 1.2], ['rat', 12, 1.2, 2, 1], ['slime', 4, 2.8, 10]),
        w('ASHFALL', ['ghoul', 7, 2], ['imp', 6, 2.4, 4, 1], ['granite', 3, 7, 10], ['bat', 7, 1.8, 16, 1]),
        w('THE SCORCHING', ['granite', 3, 6.5], ['granite', 3, 6.5, 3, 1], ['imp', 6, 2.2, 9], ['slime', 6, 2.4, 14, 1], ['bat', 8, 1.6, 20])] },
    { key: 'ruins', name: 'ANCIENT RUINS', sub: 'Carved pillars, old stonework', css: '#ffc23d', shards: 12,
      desc: 'Crossed processional ways under carved pillars. Two naves, one heart.',
      palette: { fog: 0x3b342c, floor: 0x776a56, wall: 0x615647, accent: 0xffc23d, lane: 0xdcb464, sky: [.18, .15, .1] },
      env: { torches: 1, pillars: 1, boulders: 1 },
      arena: { shape: 'rect', w: 21, d: 24, core: { x: 0, z: 0 }, spawn: { x: 8, z: 8, yaw: -2.356 },
        gates: [{ x: 0, z: -22, name: 'NORTH NAVE' }, { x: 0, z: 22, name: 'SOUTH NAVE' }],
        lanes: [[{ x: 0, z: -22 }, { x: -11, z: -14 }, { x: -11, z: -5 }, { x: 0, z: 0 }],
                [{ x: 0, z: 22 }, { x: 11, z: 14 }, { x: 11, z: 5 }, { x: 0, z: 0 }]],
        pads: [{ x: -6, z: -17 }, { x: -16, z: -11 }, { x: -6, z: -6 }, { x: 6, z: -11 }, { x: 6, z: -3 }, { x: 6, z: 17 }, { x: 16, z: 11 }, { x: 6, z: 6 }, { x: -6, z: 11 }, { x: -6, z: 3 }, { x: -16, z: 6 }, { x: 16, z: -6 }, { x: -16, z: -2 }, { x: 16, z: 2 }],
        platforms: [{ x: -19, z: 14, w: 5, d: 5, h: 1.6 }, { x: 14, z: -19, w: 5, d: 5, h: 1.6 }],
        ramps: [{ x: -15.5, z: 16.5, w: 3, d: 3.5, h: 1.6, dir: 'x-' }, { x: 10.5, z: -16.5, w: 3, d: 3.5, h: 1.6, dir: 'x+' }],
        blocks: [{ x: -18, z: -8, w: 1.8, d: 1.8, h: 1.7 }, { x: 18, z: 8, w: 1.8, d: 1.8, h: 1.7 }] },
      waves: [
        w('OLD PROCESSION', ['ghoul', 6, 2.2], ['ghoul', 6, 2.2, 3, 1]),
        w('PILLAR RATS', ['rat', 10, 1.3], ['rat', 10, 1.3, 2, 1]),
        w('RUIN RAIDERS', ['imp', 4, 2.8], ['imp', 4, 2.8, 3, 1]),
        w('STONE CHOIR', ['granite', 3, 7], ['granite', 3, 7, 4, 1]),
        w('OOZE NAVE', ['slime', 5, 2.6], ['slime', 5, 2.6, 4, 1]),
        w('WINGED RELIQUARY', ['bat', 7, 1.8], ['bat', 7, 1.8, 3, 1]),
        w('CROSSED MARCH', ['ghoul', 7, 2], ['imp', 6, 2.4, 3, 1], ['granite', 3, 7, 10]),
        w('RELIC SWARM', ['rat', 13, 1.1], ['rat', 13, 1.1, 2, 1], ['slime', 5, 2.6, 10]),
        w('TYRANT HERALD', ['tyrant', 1, 1, 4], ['imp', 5, 2.6, 0, 1], ['ghoul', 6, 2.2, 10]),
        w('THE OLD DARK', ['granite', 3, 6.5], ['granite', 3, 6.5, 3, 1], ['imp', 6, 2.2, 9], ['bat', 8, 1.7, 14, 1]),
        w('RUIN FALL', ['ghoul', 8, 1.9], ['ghoul', 8, 1.9, 2, 1], ['slime', 6, 2.4, 8], ['granite', 3, 6.5, 13, 1], ['bat', 8, 1.6, 19])] },
    { key: 'abyss', name: 'THE ABYSSAL CORE', sub: 'Deepest dark, hardest waves', css: '#c86bff', shards: 16,
      desc: 'Three mouths feed the deepest chamber. The Brood Tyrant waits at its heart.',
      palette: { fog: 0x2e2440, floor: 0x584a6c, wall: 0x473c58, accent: 0xc86bff, lane: 0xa878e4, sky: [.12, .08, .19] },
      env: { torches: 1, crystals: 1, boulders: 1 },
      arena: { shape: 'rect', w: 24, d: 21, core: { x: 0, z: 0 }, spawn: { x: 0, z: 11, yaw: 0 },
        gates: [{ x: 0, z: -19, name: 'NORTH MAW' }, { x: 21, z: 11, name: 'EAST MAW' }, { x: -21, z: 11, name: 'WEST MAW' }],
        lanes: [[{ x: 0, z: -19 }, { x: 8, z: -11 }, { x: -5, z: -5 }, { x: 0, z: 0 }],
                [{ x: 21, z: 11 }, { x: 11, z: 11 }, { x: 5, z: 4 }, { x: 0, z: 0 }],
                [{ x: -21, z: 11 }, { x: -11, z: 11 }, { x: -5, z: 4 }, { x: 0, z: 0 }]],
        pads: [{ x: 6, z: -14 }, { x: -8, z: -11 }, { x: 6, z: -3 }, { x: -8, z: -3 }, { x: 16, z: 14 }, { x: 11, z: 6 }, { x: -16, z: 14 }, { x: -11, z: 6 }, { x: 11, z: -6 }, { x: -11, z: -6 }, { x: 7, z: 11 }, { x: -7, z: 11 }, { x: 17, z: 0 }, { x: -17, z: 0 }],
        platforms: [{ x: 16, z: -14, w: 5, d: 5, h: 1.6 }, { x: -21, z: -14, w: 5, d: 5, h: 1.6 }],
        ramps: [{ x: 12.5, z: -11.5, w: 3, d: 3.5, h: 1.6, dir: 'x+' }, { x: -12.5, z: -11.5, w: 3, d: 3.5, h: 1.6, dir: 'x-' }],
        blocks: [{ x: 14, z: 5, w: 1.8, d: 1.8, h: 1.7 }, { x: -15.8, z: 5, w: 1.8, d: 1.8, h: 1.7 }] },
      waves: [
        w('THREE MAWS', ['rat', 7, 1.5], ['rat', 7, 1.5, 2, 1], ['rat', 7, 1.5, 4, 2]),
        w('DARK WINGS', ['bat', 6, 1.9], ['bat', 6, 1.9, 3, 1], ['bat', 6, 1.9, 6, 2]),
        w('ABYSS OOZE', ['slime', 4, 2.8], ['slime', 4, 2.8, 3, 1], ['slime', 4, 2.8, 6, 2]),
        w('RAIDING DARK', ['imp', 4, 2.6], ['imp', 4, 2.6, 3, 1], ['imp', 4, 2.6, 6, 2]),
        w('HULK CHORUS', ['granite', 2, 7], ['granite', 2, 7, 3, 1], ['granite', 2, 7, 6, 2]),
        w('FIRST TYRANT', ['tyrant', 1, 1, 4], ['ghoul', 6, 2.2, 0, 1], ['ghoul', 6, 2.2, 4, 2]),
        w('BLACK TIDE', ['rat', 13, 1.1], ['rat', 13, 1.1, 2, 1], ['rat', 13, 1.1, 4, 2]),
        w('SIEGE OF DARK', ['imp', 6, 2.2], ['granite', 3, 6.5, 3, 1], ['slime', 6, 2.4, 8, 2]),
        w('WINGED ABYSS', ['bat', 8, 1.6], ['bat', 8, 1.6, 3, 1], ['bat', 8, 1.6, 6, 2]),
        w('PROCESSION END', ['ghoul', 8, 1.9], ['ghoul', 8, 1.9, 2, 1], ['ghoul', 8, 1.9, 4, 2], ['granite', 3, 6.5, 12]),
        w('THE DEEPEST DARK', ['granite', 3, 6.5], ['granite', 3, 6.5, 3, 1], ['granite', 3, 6.5, 6, 2], ['imp', 7, 2, 12], ['slime', 7, 2.2, 17, 1]),
        w('TWIN TYRANTS', ['tyrant', 1, 1, 4], ['tyrant', 1, 1, 26, 1], ['ghoul', 8, 2, 0, 2], ['bat', 9, 1.6, 12], ['imp', 6, 2.2, 20, 1])] },
  ],
};

// ---- pull halls halfway back toward the pre-expansion footprint ----
{
  const S = BAL.arenaScale, px = p => ({ ...p, x: p.x * S, z: p.z * S }), box = b => ({ ...b, x: b.x * S, z: b.z * S, w: b.w * S, d: b.d * S });
  for (const L of BAL.levels) {
    const A = L.arena;
    A.w *= S; A.d *= S; A.core = px(A.core); A.spawn = px(A.spawn);
    A.gates = A.gates.map(px); A.lanes = A.lanes.map(l => l.map(px)); A.pads = A.pads.map(px);
    A.platforms = A.platforms.map(box); A.ramps = A.ramps.map(box); A.blocks = A.blocks.map(box);
  }
}

// ---- author every ground structure once: render + collision share this ----
{
  for (const L of BAL.levels) {
    const A = L.arena, R = seeded(L.key), W = A.w, D = A.d, C = A.core, env = L.env;
    const bridges = [];
    if (env.void) for (const lane of A.lanes) for (let i = 0; i < lane.length - 1; i++) { const a = lane[i], b = lane[i + 1]; bridges.push({ minX: Math.min(a.x, b.x) - 2.2, maxX: Math.max(a.x, b.x) + 2.2, minZ: Math.min(a.z, b.z) - 2.2, maxZ: Math.max(a.z, b.z) + 2.2 }); }
    const onFloor = (x, z) => {
      if (!env.void) return true;
      if (Math.hypot(x - C.x, z - C.z) < 7.6) return true;
      if (A.pads.some(p => Math.hypot(x - p.x, z - p.z) < 2.1)) return true;
      return bridges.some(b => x > b.minX + .5 && x < b.maxX - .5 && z > b.minZ + .5 && z < b.maxZ - .5);
    };
    const blocked = (x, z, clear) => {
      if (!onFloor(x, z)) return true;
      if (Math.hypot(x - C.x, z - C.z) < 7.4) return true;
      if (Math.hypot(x - A.spawn.x, z - A.spawn.z) < 3.2) return true;
      for (const p of A.pads) if (Math.hypot(x - p.x, z - p.z) < clear + 1.9) return true;
      for (const g of A.gates) if (Math.hypot(x - g.x, z - g.z) < 5.2) return true;
      for (const lane of A.lanes) for (let i = 0; i < lane.length - 1; i++) if (segDist(x, z, lane[i], lane[i + 1]) < clear + 1.5) return true;
      for (const p of A.platforms) if (x > p.x - clear && x < p.x + p.w + clear && z > p.z - clear && z < p.z + p.d + clear) return true;
      for (const r of A.ramps) if (Math.hypot(x - r.x, z - r.z) < clear + 2.4) return true;
      for (const b of A.blocks) if (x > b.x - clear && x < b.x + b.w + clear && z > b.z - clear && z < b.z + b.d + clear) return true;
      return false;
    };
    const scatter = (n, clear, make) => {
      const out = []; let tries = 0;
      while (out.length < n && tries < n * 60) {
        tries++;
        const x = (R() * 2 - 1) * (W - 2), z = (R() * 2 - 1) * (D - 2);
        if (blocked(x, z, clear)) continue;
        if (out.some(o => Math.hypot(o.x - x, o.z - z) < clear * 2)) continue;
        out.push(make(x, z, out.length));
      }
      return out;
    };
    const props = { boulders: [], stalagmites: [], crystals: [], pillars: [], torches: [], rubble: [], mushrooms: [], roots: [], stalactites: [], lava: [] };
    if (env.boulders) props.boulders = scatter(env.void ? 4 : 9, 1.5, (x, z, i) => ({ x, z, r: .55 + R() * .55, rot: R() * 6.28, seed: i * 3.7 + 1, sat: 2 + ((R() * 2) | 0) }));
    props.stalagmites = scatter(env.void ? 2 : 5, 1.3, (x, z, i) => ({ x, z, r: .55 + R() * .45, h: 1.4 + R() * 2.2, rot: R() * 6.28, seed: i * 5.1 + 2 }));
    if (env.crystals) props.crystals = scatter(11, 1.2, (x, z, i) => ({ x, z, h: 1 + R() * 1.9, rot: R() * 6.28, seed: i * 2.3 + 3, shards: Array.from({ length: 3 + ((R() * 2) | 0) }, (_, k) => ({ dx: (R() - .5) * .8, dz: (R() - .5) * .8, s: .22 + R() * .16, h: .6 + R() * 1.5, tx: (R() - .5) * .5, tz: (R() - .5) * .5 })) }));
    if (env.pillars) {
      for (let i = 0; i < 6; i++) {
        const side = i % 2 ? 1 : -1, row = Math.floor(i / 2);
        const x = side * (W - 4.6), z = -D + 5.5 + row * ((D * 2 - 11) / 2);
        if (blocked(x, z, 1.4)) continue;
        props.pillars.push({ x, z, r: .78, h: 7.2, broken: R() < .34, rot: R() * 6.28 });
      }
    }
    const torchSpots = env.void
      ? [{ x: -3.2, z: -D + 4 }, { x: 3.2, z: -D + 4 }, { x: -3.2, z: D - 4 }, { x: 3.2, z: D - 4 }, { x: C.x - 6.4, z: C.z }, { x: C.x + 6.4, z: C.z }]
      : [{ x: -W + 2.4, z: -D * .52 }, { x: W - 2.4, z: -D * .52 }, { x: -W + 2.4, z: D * .52 }, { x: W - 2.4, z: D * .52 }, { x: 0, z: -D + 2.4 }, { x: 0, z: D - 2.4 }];
    props.torches = torchSpots.filter(t => onFloor(t.x, t.z) && !A.gates.some(g => Math.hypot(g.x - t.x, g.z - t.z) < 4.4));
    props.rubble = scatter(14, .7, (x, z, i) => ({ x, z, r: .16 + R() * .22, rot: R() * 6.28, seed: i * 7.3 + 5 }));
    if (env.mushrooms) props.mushrooms = scatter(16, .6, (x, z) => ({ x, z, k: .6 + R() * .8, rot: R() * 6.28 }));
    if (env.roots) for (let i = 0; i < 11; i++) props.roots.push({ x: (R() * 2 - 1) * (W - 3.5), z: (R() * 2 - 1) * (D - 3.5), len: 3 + R() * 4, ax: (R() - .5) * 1.6, az: (R() - .5) * 1.6, r: .08 + R() * .05 });
    for (let i = 0; i < 12; i++) props.stalactites.push({ x: (R() * 2 - 1) * (W - 1.4), z: (R() * 2 - 1) * (D - 1.4), r: .4 + R() * .6, h: 2.2 + R() * 3.4, rot: R() * 6.28 });
    if (env.lava) props.lava = scatter(10, .9, (x, z) => ({ x, z, w: 1.5 + R() * 2.2, d: .34 + R() * .45, rot: R() * 6.28 }));
    L.props = props;
  }
}
