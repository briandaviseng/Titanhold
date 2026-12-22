// TITANHOLD — writes the four real PNG files the manifest points at.
// Zero dependencies: a small PNG encoder plus a signed-distance rasteriser.
// Run `node tools/icons.mjs`, then commit the four files at the repo root.
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const CRCT = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = CRCT[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function encodePNG(S, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(S, 0); ihdr.writeUInt32BE(S, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const stride = S * 4 + 1;
  const raw = Buffer.alloc(stride * S);
  for (let y = 0; y < S; y++) { raw[y * stride] = 0; rgba.copy(raw, y * stride + 1, y * S * 4, (y + 1) * S * 4); }
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const hex = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const smooth = (d, w) => clamp01(0.5 - d / w);

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}
function polyDist(px, py, pts) {
  let inside = false, min = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) inside = !inside;
    min = Math.min(min, segDist(px, py, xi, yi, xj, yj));
  }
  return inside ? -min : min;
}
function pathDist(px, py, pts) {
  let m = Infinity;
  for (let i = 0; i < pts.length - 1; i++) m = Math.min(m, segDist(px, py, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]));
  return m;
}
function quad(p0, p1, p2, n = 22) {
  const out = [];
  for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; out.push([u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]); }
  return out;
}
const ARCH = [[140, 410], [140, 232], ...quad([140, 232], [140, 118], [256, 118]).slice(1), ...quad([256, 118], [372, 118], [372, 232]).slice(1), [372, 410]];
const RIM = [[153, 408], [153, 236], ...quad([153, 236], [153, 131], [256, 131]).slice(1), ...quad([256, 131], [359, 131], [359, 236]).slice(1), [359, 408]];
const FACES = [
  { pts: [[256, 168], [180, 282], [256, 282]], a: '#ffeec4', b: '#ffb347' },
  { pts: [[256, 168], [332, 282], [256, 282]], a: '#ffab4a', b: '#ff5a26' },
  { pts: [[180, 282], [256, 408], [256, 282]], a: '#e8542c', b: '#9c2a62' },
  { pts: [[332, 282], [256, 408], [256, 282]], a: '#bc3654', b: '#74248c' },
];
const GEM = [[256, 168], [332, 282], [256, 408], [180, 282]];
const CROWN = [
  { pts: [[208, 149], [219, 160], [208, 171], [197, 160]], c: '#8fe0ff' },
  { pts: [[256, 135], [271, 150], [256, 165], [241, 150]], c: '#ffd23d' },
  { pts: [[304, 149], [315, 160], [304, 171], [293, 160]], c: '#ff6a30' },
];
const DOTS = [[356, 414, 5], [349, 422, 3.5], [331, 428, 5], [306, 432, 3.5], [256, 434, 5], [206, 432, 3.5], [181, 428, 5], [163, 422, 3.5], [156, 414, 5]];
const BRICK_H = [96, 176, 336, 416];
const BRICK_V = [[64, 96, 176], [160, 176, 336], [448, 96, 176], [352, 176, 336], [96, 336, 416], [416, 336, 416]];

const BG0 = hex('#4a3550'), BG1 = hex('#241a2c'), BG2 = hex('#0f0b13');
const ST0 = hex('#6a5a62'), ST1 = hex('#3a2c40');
const TORCH = hex('#ffd08a'), RIMC = hex('#ffb347'), HALO = hex('#ff6a30');
const CORE0 = hex('#fff8e8'), CORE1 = hex('#ffc25a');
const DOTC = hex('#ffb347'), VIG = hex('#000000'), PADBG = hex('#1a1320');

function render(S, pad) {
  const scale = (S * (1 - 2 * pad)) / 512, off = S * pad;
  const aa = 1 / scale;
  const buf = Buffer.alloc(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const sx = (x + 0.5 - off) / scale, sy = (y + 0.5 - off) / scale;
      let c;
      if (sx < -1 || sx > 513 || sy < -1 || sy > 513) c = PADBG;
      else {
        const rb = Math.hypot(sx - 256, sy - 214) / 400;
        c = rb < .52 ? mix(BG0, BG1, rb / .52) : mix(BG1, BG2, clamp01((rb - .52) / .48));
        const put = (col, a) => { if (a > 0) c = mix(c, col, clamp01(a)); };
        for (const ly of BRICK_H) put(hex('#f0e6d2'), smooth(Math.abs(sy - ly) - 1, aa) * .07);
        for (const [lx, y0, y1] of BRICK_V) if (sy > y0 && sy < y1) put(hex('#f0e6d2'), smooth(Math.abs(sx - lx) - 1, aa) * .07);
        for (const cx of [140, 372]) {
          const d = Math.hypot(sx - cx, sy - 216) / 34;
          if (d < 1) { const a = d < .45 ? (1 - d / .45) * .95 : (1 - (d - .45) / .55) * .45; put(TORCH, a * (1 - d * .3)); }
        }
        const ha = Math.hypot((sx - 256) / 112, (sy - 292) / 122);
        if (ha < 1) put(HALO, (1 - ha) * .6);
        const ad = pathDist(sx, sy, ARCH) - 13;
        put(mix(ST0, ST1, clamp01((sy - 118) / 292)), smooth(ad, aa));
        put(RIMC, smooth(pathDist(sx, sy, RIM) - 1.5, aa) * .35);
        for (const f of FACES) {
          const d = polyDist(sx, sy, f.pts);
          const a = smooth(d, aa);
          if (a > 0) {
            const t = clamp01(((sx - f.pts[0][0]) + (sy - f.pts[0][1])) / ((f.pts[2][0] - f.pts[0][0]) + (f.pts[2][1] - f.pts[0][1]) || 1));
            put(mix(hex(f.a), hex(f.b), t), a);
            put(hex('#2a1020'), smooth(Math.abs(d) - 1, aa) * .35 * a);
          }
        }
        put(hex('#ffe4b0'), smooth(Math.abs(polyDist(sx, sy, GEM)) - 1.5, aa) * .9);
        const cd = Math.hypot(sx - 256, sy - 282) / 34;
        if (cd < 1) put(cd < .55 ? mix(CORE0, CORE1, cd / .55) : CORE1, cd < .55 ? 1 : (1 - (cd - .55) / .45) * .85);
        if (sy > 158 && sy < 162 && sx > 208 && sx < 304) put(hex('#ffd23d'), .5);
        for (const cr of CROWN) {
          const d = polyDist(sx, sy, cr.pts);
          put(hex(cr.c), smooth(d, aa));
          put(hex('#ffffff'), smooth(Math.abs(d) - .75, aa) * .55);
        }
        for (const [dx, dy, r] of DOTS) put(DOTC, smooth(Math.hypot(sx - dx, sy - dy) - r, aa));
        const vd = Math.hypot(sx - 256, sy - 256);
        if (vd > 180) put(VIG, clamp01((vd - 180) / 190) * .5);
      }
      const i = (y * S + x) * 4;
      buf[i] = Math.round(clamp01(c[0]) * 255);
      buf[i + 1] = Math.round(clamp01(c[1]) * 255);
      buf[i + 2] = Math.round(clamp01(c[2]) * 255);
      buf[i + 3] = 255;
    }
  }
  return encodePNG(S, buf);
}

const OUT = [
  ['icon-192.png', 192, 0],
  ['icon-512.png', 512, 0],
  ['icon-maskable-1024.png', 1024, .1],
  ['apple-touch-icon.png', 180, 0],
];
for (const [name, size, pad] of OUT) {
  const bytes = render(size, pad);
  writeFileSync(join(ROOT, name), bytes);
  console.log(`wrote ${name}  ${size}×${size}  ${(bytes.length / 1024).toFixed(1)} kB`);
}
console.log('\nCommit these four files at the repo root. Chrome needs them as real files to build a Titanhold launch card.');
