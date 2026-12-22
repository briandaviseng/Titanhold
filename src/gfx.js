// TITANHOLD — cavern renderer. Procedural rock/scale/ice/hide textures,
// craggy displaced walls + ceiling, warm torch pools, multi-material creatures.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { BAL } from './balance.js';
import { tierOf } from './sim.js';
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
function angLerp(a, b, t) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return a + d * t; }
function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf); return hash(xi, yi) * (1 - u) * (1 - v) + hash(xi + 1, yi) * u * (1 - v) + hash(xi, yi + 1) * (1 - u) * v + hash(xi + 1, yi + 1) * u * v; }
function fbm(x, y) { return vnoise(x, y) * .55 + vnoise(x * 2.1, y * 2.1) * .28 + vnoise(x * 4.3, y * 4.3) * .17; }
function cv(size, draw, rep) { const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; } return t; }
function cvData(size, draw, rep) { const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size); const t = new THREE.CanvasTexture(c); t.anisotropy = 4; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; } return t; }

export function createGfx(canvas, settings) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.3;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x3c3038, .0125);
  const camera = new THREE.PerspectiveCamera(settings.fov, 1, .08, 420);
  camera.rotation.order = 'YXZ'; scene.add(camera);
  let baseFov = settings.fov, quality = settings.quality, useBloom = quality !== 'low', composer = null;
  let clock = 0, trauma = 0, camY = BAL.player.eye, landDip = 0, recoil = 0, vmSwayX = 0, vmSwayY = 0;
  const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();

  const glowTex = cv(128, (g, s) => { const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.35, 'rgba(255,255,255,.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s); });
  const blobTex = cv(128, (g, s) => { const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); gr.addColorStop(0, 'rgba(0,0,0,.65)'); gr.addColorStop(.7, 'rgba(0,0,0,.26)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s); });
  const chevTex = cv(64, (g, s) => { g.clearRect(0, 0, s, s); g.strokeStyle = '#ffe0a0'; g.lineWidth = 7; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(14, 40); g.lineTo(32, 20); g.lineTo(50, 40); g.stroke(); g.globalAlpha = .5; g.beginPath(); g.moveTo(14, 52); g.lineTo(32, 32); g.lineTo(50, 52); g.stroke(); });
  const sprite = (color, scale, op = 1) => { const m = new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false }); const sp = new THREE.Sprite(m); sp.scale.setScalar(scale); return sp; };

  function rockTextures(baseHex, mossy) {
    const base = '#' + baseHex.toString(16).padStart(6, '0');
    const map = cv(512, (g, s) => {
      g.fillStyle = base; g.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 4) for (let x = 0; x < s; x += 4) { const n = fbm(x / 46, y / 46), v = (n - .5) * 74; g.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 246 : 0},${v > 0 ? 232 : 0},${Math.abs(v) / 255})`; g.fillRect(x, y, 4, 4); }
      const rows = 7, cols = 5;
      for (let r = 0; r < rows; r++) { const off = (r % 2) * .5;
        for (let c = -1; c < cols; c++) { const x = (c + off) * (s / cols), y = r * (s / rows), w = s / cols, h = s / rows;
          g.strokeStyle = 'rgba(24,18,22,.55)'; g.lineWidth = 5; g.strokeRect(x + 2, y + 2, w - 4, h - 4);
          g.strokeStyle = 'rgba(255,238,214,.13)'; g.lineWidth = 2; g.strokeRect(x + 5, y + 5, w - 10, h - 10);
          if (hash(c, r) < .35) { g.strokeStyle = 'rgba(20,14,18,.45)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + w * .28, y + h * .18); g.lineTo(x + w * .52, y + h * .56); g.lineTo(x + w * .4, y + h * .9); g.stroke(); } } }
      for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,240,220'},${Math.random() * .16})`; g.fillRect(Math.random() * s, Math.random() * s, 2, 2); }
      if (mossy) for (let i = 0; i < 90; i++) { const x = Math.random() * s, y = Math.random() * s, r = 6 + Math.random() * 22; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(126,168,84,.34)'); gr.addColorStop(1, 'rgba(126,168,84,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
    }, true);
    const bump = cvData(512, (g, s) => {
      g.fillStyle = '#808080'; g.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 3) for (let x = 0; x < s; x += 3) { const n = fbm(x / 34, y / 34), v = Math.floor(90 + n * 130); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 3, 3); }
      const rows = 7, cols = 5; g.strokeStyle = '#2a2a2a'; g.lineWidth = 6;
      for (let r = 0; r < rows; r++) { const off = (r % 2) * .5; for (let c = -1; c < cols; c++) g.strokeRect((c + off) * (s / cols) + 2, r * (s / rows) + 2, s / cols - 4, s / rows - 4); }
    }, true);
    return { map, bump };
  }
  const scaleTex = (() => {
    const map = cv(512, (g, s) => {
      g.fillStyle = '#6d6338'; g.fillRect(0, 0, s, s);
      const rows = 16, cols = 12, w = s / cols, h = s / rows;
      for (let r = 0; r < rows; r++) for (let c = -1; c < cols + 1; c++) {
        const x = (c + (r % 2) * .5) * w, y = r * h, tone = 60 + hash(c, r) * 46;
        g.fillStyle = `rgb(${tone + 52},${tone + 44},${tone * .55 + 20})`;
        g.beginPath(); g.ellipse(x + w / 2, y + h * .9, w * .52, h * .82, 0, Math.PI, 0); g.fill();
        g.strokeStyle = 'rgba(28,24,12,.6)'; g.lineWidth = 2; g.stroke();
        g.strokeStyle = 'rgba(255,226,150,.22)'; g.lineWidth = 1.4;
        g.beginPath(); g.ellipse(x + w / 2, y + h * .78, w * .34, h * .5, 0, Math.PI, 0); g.stroke();
      }
      for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * .16})`; g.fillRect(Math.random() * s, Math.random() * s, 2, 2); }
    }, true);
    const emis = cvData(512, (g, s) => { g.fillStyle = '#000'; g.fillRect(0, 0, s, s); g.strokeStyle = '#ffd23d'; g.lineWidth = 2.2; g.globalAlpha = .5; for (let i = 0; i < 22; i++) { let x = Math.random() * s, y = Math.random() * s; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (Math.random() - .5) * 60; y += 22 + Math.random() * 26; g.lineTo(x, y); } g.stroke(); } }, true);
    const bump = cvData(512, (g, s) => { g.fillStyle = '#707070'; g.fillRect(0, 0, s, s); const rows = 16, cols = 12, w = s / cols, h = s / rows; for (let r = 0; r < rows; r++) for (let c = -1; c < cols + 1; c++) { const x = (c + (r % 2) * .5) * w, y = r * h; const gr = g.createRadialGradient(x + w / 2, y + h * .7, 1, x + w / 2, y + h * .7, w * .6); gr.addColorStop(0, '#e8e8e8'); gr.addColorStop(1, '#4a4a4a'); g.fillStyle = gr; g.beginPath(); g.ellipse(x + w / 2, y + h * .9, w * .52, h * .82, 0, Math.PI, 0); g.fill(); } }, true);
    return { map, emis, bump };
  })();
  const bellyTex = cv(256, (g, s) => { g.fillStyle = '#c2a862'; g.fillRect(0, 0, s, s); for (let i = 0; i < 14; i++) { const y = i * (s / 14); g.fillStyle = i % 2 ? '#d4bb78' : '#b09653'; g.fillRect(0, y + 2, s, s / 14 - 4); g.strokeStyle = 'rgba(60,46,20,.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, y); g.lineTo(s, y); g.stroke(); } }, true);
  const iceTex = (() => {
    const map = cv(512, (g, s) => {
      g.fillStyle = '#93aebd'; g.fillRect(0, 0, s, s);
      for (let i = 0; i < 46; i++) { const x = Math.random() * s, y = Math.random() * s, r = 26 + Math.random() * 70; g.beginPath(); const n = 5 + ((Math.random() * 3) | 0); for (let k = 0; k < n; k++) { const a = k / n * TAU, rr = r * (.6 + Math.random() * .5), px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr; k ? g.lineTo(px, py) : g.moveTo(px, py); } g.closePath(); const t = 130 + Math.random() * 70; g.fillStyle = `rgba(${t},${t + 22},${t + 36},.5)`; g.fill(); g.strokeStyle = 'rgba(226,246,255,.5)'; g.lineWidth = 2; g.stroke(); }
      g.strokeStyle = 'rgba(40,66,84,.5)'; g.lineWidth = 3;
      for (let i = 0; i < 30; i++) { let x = Math.random() * s, y = Math.random() * s; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (Math.random() - .5) * 90; y += (Math.random() - .5) * 90; g.lineTo(x, y); } g.stroke(); }
    }, true);
    const emis = cvData(512, (g, s) => { g.fillStyle = '#000'; g.fillRect(0, 0, s, s); g.strokeStyle = '#7fd4ff'; g.lineWidth = 3; g.globalAlpha = .75; for (let i = 0; i < 26; i++) { let x = Math.random() * s, y = Math.random() * s; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (Math.random() - .5) * 100; y += (Math.random() - .5) * 100; g.lineTo(x, y); } g.stroke(); } }, true);
    const bump = cvData(512, (g, s) => { g.fillStyle = '#8a8a8a'; g.fillRect(0, 0, s, s); for (let i = 0; i < 200; i++) { const x = Math.random() * s, y = Math.random() * s, r = 8 + Math.random() * 30; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, '#dedede'); gr.addColorStop(1, 'rgba(90,90,90,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); } }, true);
    return { map, emis, bump };
  })();
  const hideTex = (() => {
    const map = cv(512, (g, s) => {
      g.fillStyle = '#4e2c26'; g.fillRect(0, 0, s, s);
      for (let i = 0; i < 1400; i++) { const x = Math.random() * s, y = Math.random() * s, r = 3 + Math.random() * 7, t = 40 + Math.random() * 60; g.fillStyle = `rgba(${t + 40},${t * .6 + 18},${t * .5 + 12},.5)`; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.strokeStyle = 'rgba(20,10,8,.35)'; g.lineWidth = 1; g.stroke(); }
      g.strokeStyle = 'rgba(24,12,10,.55)'; g.lineWidth = 4;
      for (let i = 0; i < 18; i++) { let x = Math.random() * s, y = Math.random() * s; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (Math.random() - .5) * 80; y += (Math.random() - .5) * 80; g.lineTo(x, y); } g.stroke(); }
    }, true);
    const emis = cvData(512, (g, s) => { g.fillStyle = '#000'; g.fillRect(0, 0, s, s); for (let i = 0; i < 20; i++) { let x = Math.random() * s, y = Math.random() * s; g.strokeStyle = '#ff6a26'; g.lineWidth = 5; g.globalAlpha = .95; g.beginPath(); g.moveTo(x, y); const pts = [[x, y]]; for (let k = 0; k < 5; k++) { x += (Math.random() - .5) * 90; y += (Math.random() - .5) * 90; g.lineTo(x, y); pts.push([x, y]); } g.stroke(); g.strokeStyle = '#ffd08a'; g.lineWidth = 2; g.beginPath(); pts.forEach((p, k) => k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); } }, true);
    const bump = cvData(512, (g, s) => { g.fillStyle = '#7a7a7a'; g.fillRect(0, 0, s, s); for (let i = 0; i < 1400; i++) { const x = Math.random() * s, y = Math.random() * s, r = 3 + Math.random() * 7; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, '#d8d8d8'); gr.addColorStop(1, 'rgba(70,70,70,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); } }, true);
    return { map, emis, bump };
  })();
  const membraneTex = cv(256, (g, s) => { g.fillStyle = '#7a3a2c'; g.fillRect(0, 0, s, s); for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(${100 + Math.random() * 60},${40 + Math.random() * 30},${30 + Math.random() * 20},.4)`; g.fillRect(Math.random() * s, Math.random() * s, 3, 3); } g.strokeStyle = 'rgba(40,16,12,.7)'; g.lineWidth = 3; for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(0, s * .5); g.quadraticCurveTo(s * .5, s * (i / 7), s, s * (i / 7)); g.stroke(); } }, true);
  const keratinTex = cv(128, (g, s) => { g.fillStyle = '#2e2622'; g.fillRect(0, 0, s, s); for (let i = 0; i < 24; i++) { g.strokeStyle = `rgba(${120 + Math.random() * 60},${100 + Math.random() * 50},${80 + Math.random() * 40},.3)`; g.lineWidth = 2; g.beginPath(); g.moveTo(0, i * (s / 24)); g.lineTo(s, i * (s / 24) + 4); g.stroke(); } }, true);

  const M = {
    scale: new THREE.MeshStandardMaterial({ map: scaleTex.map, bumpMap: scaleTex.bump, bumpScale: .05, emissive: 0xffd23d, emissiveMap: scaleTex.emis, emissiveIntensity: .85, roughness: .58, metalness: .22 }),
    belly: new THREE.MeshStandardMaterial({ map: bellyTex, roughness: .55, metalness: .1 }),
    ice: new THREE.MeshStandardMaterial({ map: iceTex.map, bumpMap: iceTex.bump, bumpScale: .06, emissive: 0x7fd4ff, emissiveMap: iceTex.emis, emissiveIntensity: .8, roughness: .32, metalness: .12 }),
    hide: new THREE.MeshStandardMaterial({ map: hideTex.map, bumpMap: hideTex.bump, bumpScale: .05, emissive: 0xff5a26, emissiveMap: hideTex.emis, emissiveIntensity: 1.15, roughness: .62, metalness: .08 }),
    membrane: new THREE.MeshStandardMaterial({ map: membraneTex, roughness: .7, metalness: .04, side: THREE.DoubleSide, emissive: 0xff3a10, emissiveIntensity: .22 }),
    keratin: new THREE.MeshStandardMaterial({ map: keratinTex, roughness: .45, metalness: .18 }),
    stone: new THREE.MeshStandardMaterial({ color: 0x6a5c62, roughness: .88, metalness: .06 }),
  };
  const gemMat = c => new THREE.MeshStandardMaterial({ color: 0x1a1420, roughness: .16, metalness: .35, emissive: c, emissiveIntensity: 1.5, flatShading: true });
  const fleshMat = (c, e) => new THREE.MeshStandardMaterial({ color: c, roughness: .68, metalness: .05, emissive: e, emissiveIntensity: .16 });

  const SPH = new THREE.SphereGeometry(1, 16, 12);
  const CONE = new THREE.ConeGeometry(1, 1, 9);
  const OCTA = new THREE.OctahedronGeometry(1, 0);
  const BOX = new THREE.BoxGeometry(1, 1, 1);
  function tube(pts, r, mat, tub = 18, rad = 8) { const c = new THREE.CatmullRomCurve3(pts.map(p => V3(...p))); const m = new THREE.Mesh(new THREE.TubeGeometry(c, tub, r, rad, false), mat); m.castShadow = true; return m; }
  function lathe(profile, mat, seg = 16) { const m = new THREE.Mesh(new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(p[0], p[1])), seg), mat); m.castShadow = true; return m; }
  function membrane(mat, span) { const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.quadraticCurveTo(span * .4, span * .34, span, span * .2); sh.quadraticCurveTo(span * .74, -span * .05, span * .64, -span * .32); sh.quadraticCurveTo(span * .42, -span * .16, span * .3, -span * .42); sh.quadraticCurveTo(span * .16, -span * .2, 0, -span * .12); sh.lineTo(0, 0); return new THREE.Mesh(new THREE.ShapeGeometry(sh, 10), mat); }
  function craggy(w, h, d, amp, seg = 6) { const g = new THREE.BoxGeometry(w, h, d, seg, Math.max(2, Math.round(seg * h / w)), 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = fbm(x * .55 + 11, y * .55 + z * .4 + 7) - .5; p.setX(i, x + n * amp); p.setY(i, y + n * amp * .5); p.setZ(i, z + n * amp); } g.computeVertexNormals(); return g; }
  function boulder(r, seed) { const g = new THREE.SphereGeometry(r, 12, 9), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = fbm(x * 1.6 + seed, z * 1.6 + y + seed) - .5, k = 1 + n * .45; p.setX(i, x * k); p.setY(i, y * k * .8); p.setZ(i, z * k); } g.computeVertexNormals(); return g; }

  scene.add(new THREE.AmbientLight(0x5a4c58, .55));
  const hemi = new THREE.HemisphereLight(0x9c8aa4, 0x6a5040, 1.0); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffd6a8, 2.0); key.position.set(24, 42, -18); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.camera.left = -50; key.shadow.camera.right = 50; key.shadow.camera.top = 50; key.shadow.camera.bottom = -50;
  key.shadow.camera.near = 5; key.shadow.camera.far = 140; key.shadow.bias = -.0007; scene.add(key); scene.add(key.target);
  const fill = new THREE.DirectionalLight(0x9fc4e8, .62); fill.position.set(-26, 20, 26); scene.add(fill);
  const rim = new THREE.DirectionalLight(0xff9a5a, .5); rim.position.set(0, 12, -34); scene.add(rim);
  const torchLights = []; for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffa855, 0, 30, 2); scene.add(l); torchLights.push(l); }
  const skyU = { uTop: { value: new THREE.Color(.09, .07, .1) }, uHor: { value: new THREE.Color(.3, .21, .17) } };
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(280, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec3 vP;uniform vec3 uTop,uHor;void main(){float h=normalize(vP).y;vec3 c=mix(uHor,uTop,smoothstep(-.15,.55,h));gl_FragColor=vec4(c,1.);}' })));
  const dustN = 240, dustGeo = new THREE.BufferGeometry(), dustPos = new Float32Array(dustN * 3), dustBase = [];
  for (let i = 0; i < dustN; i++) { const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * 28, x = Math.sin(a) * r, y = Math.random() * 8 + .4, z = Math.cos(a) * r; dustPos[i * 3] = x; dustPos[i * 3 + 1] = y; dustPos[i * 3 + 2] = z; dustBase.push({ x, y, z, ph: Math.random() * TAU }); }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xffcf9a, size: .055, transparent: true, opacity: .3, blending: THREE.AdditiveBlending, depthWrite: false }));
  scene.add(dust);
  const bake = () => { renderer.shadowMap.needsUpdate = true; };

  const PMAX = 1200, pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(PMAX * 3), pCol = new Float32Array(PMAX * 3), pSize = new Float32Array(PMAX), pLife = new Float32Array(PMAX);
  const pVel = new Float32Array(PMAX * 3), pMax = new Float32Array(PMAX), pGrav = new Float32Array(PMAX);
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3)); pGeo.setAttribute('aColor', new THREE.BufferAttribute(pCol, 3));
  pGeo.setAttribute('aSize', new THREE.BufferAttribute(pSize, 1)); pGeo.setAttribute('aLife', new THREE.BufferAttribute(pLife, 1));
  const pMat = new THREE.ShaderMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, uniforms: { uPR: { value: 1 } },
    vertexShader: 'attribute float aSize;attribute float aLife;attribute vec3 aColor;varying float vL;varying vec3 vC;uniform float uPR;void main(){vL=aLife;vC=aColor;vec4 mv=modelViewMatrix*vec4(position,1.);float s=aSize*uPR*(260./max(1.,-mv.z))*smoothstep(0.,.12,aLife);gl_PointSize=min(s,90.*uPR);gl_Position=projectionMatrix*mv;}',
    fragmentShader: 'varying float vL;varying vec3 vC;void main(){vec2 p=gl_PointCoord*2.-1.;float d=dot(p,p);if(d>1.)discard;float a=(1.-d)*(1.-d)*vL;gl_FragColor=vec4(vC*(1.+vL*1.1),a);}' });
  const points = new THREE.Points(pGeo, pMat); points.frustumCulled = false; scene.add(points);
  let pCursor = 0; const tmpC = new THREE.Color();
  function spawnP(x, y, z, vx, vy, vz, color, size, life, grav = 0) { const i = pCursor; pCursor = (pCursor + 1) % PMAX; pPos[i * 3] = x; pPos[i * 3 + 1] = y; pPos[i * 3 + 2] = z; pVel[i * 3] = vx; pVel[i * 3 + 1] = vy; pVel[i * 3 + 2] = vz; tmpC.set(color); pCol[i * 3] = tmpC.r; pCol[i * 3 + 1] = tmpC.g; pCol[i * 3 + 2] = tmpC.b; pSize[i] = size; pLife[i] = 1; pMax[i] = life; pGrav[i] = grav; }
  function burst(pos, color, n, speed, size, life, grav = 4, up = .5) { n = quality === 'low' ? Math.ceil(n / 2) : n; for (let i = 0; i < n; i++) { const a = Math.random() * TAU, e = (Math.random() - .5) * Math.PI, sp = speed * (.4 + Math.random() * .6); spawnP(pos.x, pos.y, pos.z, Math.cos(a) * Math.cos(e) * sp, Math.abs(Math.sin(e)) * sp * up + speed * .25, Math.sin(a) * Math.cos(e) * sp, color, size * (.6 + Math.random() * .8), life * (.6 + Math.random() * .7), grav); } }
  function updateParticles(dt) { for (let i = 0; i < PMAX; i++) { if (pLife[i] <= 0) continue; pLife[i] -= dt / pMax[i]; if (pLife[i] <= 0) { pLife[i] = 0; continue; } pVel[i * 3 + 1] -= pGrav[i] * dt; pPos[i * 3] += pVel[i * 3] * dt; pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt; pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt; if (pPos[i * 3 + 1] < .03 && pGrav[i] > 0) { pPos[i * 3 + 1] = .03; pVel[i * 3 + 1] *= -.35; } } pGeo.attributes.position.needsUpdate = true; pGeo.attributes.aLife.needsUpdate = true; pGeo.attributes.aColor.needsUpdate = true; pGeo.attributes.aSize.needsUpdate = true; }
  const rings = [], ringGeo = new THREE.RingGeometry(.88, 1, 48);
  for (let i = 0; i < 16; i++) { const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); rings.push({ m, t: 0, dur: 0, r: 1 }); }
  function spawnRing(pos, r, color, dur = .5, y = .06) { const fx = rings.find(f => !f.m.visible) || rings[0]; fx.m.visible = true; fx.t = 0; fx.dur = dur; fx.r = r; fx.m.position.set(pos.x, (pos.y || 0) + y, pos.z); fx.m.material.color.set(color); }
  const flashes = [], flashGeo = new THREE.BoxGeometry(1, 1, 1);
  for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(flashGeo, new THREE.MeshBasicMaterial({ color: 0xe6e2ea, transparent: true, opacity: 0, depthWrite: false })); m.visible = false; scene.add(m); flashes.push({ m, t: 0, dur: .45 }); }
  function spawnFlash(pos, sx, sy, sz, color, dur = .45) { const fx = flashes.find(f => !f.m.visible) || flashes[0]; fx.m.visible = true; fx.t = 0; fx.dur = dur; fx.m.position.set(pos.x, pos.y + sy * .5, pos.z); fx.m.scale.set(sx, sy, sz); fx.m.material.color.set(color); fx.m.material.opacity = .42; }
  const tracers = [], tracerGeo = new THREE.BoxGeometry(1, 1, 1);
  for (let i = 0; i < 24; i++) { const m = new THREE.Mesh(tracerGeo, new THREE.MeshBasicMaterial({ color: 0xffc23d, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); m.visible = false; scene.add(m); tracers.push({ m, t: 0 }); }
  function spawnTracer(a, b, color) { const fx = tracers.find(f => !f.m.visible) || tracers[0]; const len = a.distanceTo(b); if (len < .1) return; fx.m.visible = true; fx.t = .07; fx.m.position.copy(a).add(b).multiplyScalar(.5); fx.m.scale.set(.025, .025, len); fx.m.lookAt(b); fx.m.material.color.set(color); fx.m.material.opacity = .8; }
  const beams = [];
  for (let i = 0; i < 12; i++) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(60 * 3), 3)); const m = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); m.visible = false; m.frustumCulled = false; scene.add(m); beams.push({ m, t: 0 }); }
  function spawnBeam(pts, color) { const fx = beams.find(f => !f.m.visible) || beams[0]; const arr = fx.m.geometry.attributes.position.array; let n = 0; for (let i = 0; i < pts.length - 1 && n < 58; i++) { const a = pts[i], b = pts[i + 1]; for (let k = 0; k < 4 && n < 59; k++) { const t = k / 4, j = k === 0 ? 0 : .4; arr[n * 3] = lerp(a.x, b.x, t) + (Math.random() - .5) * j; arr[n * 3 + 1] = lerp(a.y, b.y, t) + (Math.random() - .5) * j; arr[n * 3 + 2] = lerp(a.z, b.z, t) + (Math.random() - .5) * j; n++; } } const lp = pts[pts.length - 1]; arr[n * 3] = lp.x; arr[n * 3 + 1] = lp.y; arr[n * 3 + 2] = lp.z; n++; fx.m.geometry.setDrawRange(0, n); fx.m.geometry.attributes.position.needsUpdate = true; fx.m.material.color.set(color); fx.m.material.opacity = .9; fx.m.visible = true; fx.t = .13; }
  const nums = [];
  for (let i = 0; i < 24; i++) { const c = document.createElement('canvas'); c.width = 128; c.height = 64; const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, depthTest: false })); sp.scale.set(1.15, .575, 1); sp.visible = false; sp.renderOrder = 30; scene.add(sp); nums.push({ sp, c, tex, t: 0, vy: 0 }); }
  function spawnNum(pos, text, color, big) { const fx = nums.find(f => !f.sp.visible) || nums[0]; const g = fx.c.getContext('2d'); g.clearRect(0, 0, 128, 64); g.font = `800 ${big ? 46 : 38}px "Alegreya Sans",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 7; g.strokeStyle = 'rgba(14,9,14,.9)'; g.strokeText(text, 64, 32); g.fillStyle = color; g.fillText(text, 64, 32); fx.tex.needsUpdate = true; fx.sp.position.set(pos.x + (Math.random() - .5) * .5, pos.y + .4, pos.z + (Math.random() - .5) * .5); fx.sp.visible = true; fx.t = .75; fx.vy = 1.4; fx.sp.material.opacity = 1; fx.sp.scale.set(big ? 1.5 : 1.1, big ? .75 : .55, 1); }
  const debris = [], debGeo = new THREE.BoxGeometry(.15, .15, .15);
  for (let i = 0; i < 22; i++) { const m = new THREE.Mesh(debGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .85 })); m.visible = false; scene.add(m); debris.push({ m, t: 0, vx: 0, vy: 0, vz: 0, rx: 0, rz: 0 }); }
  function spawnDebris(pos, color, n) { for (let i = 0; i < n; i++) { const fx = debris.find(f => !f.m.visible) || debris[0]; fx.m.visible = true; fx.t = .9; fx.m.position.set(pos.x, pos.y + .4, pos.z); fx.m.material.color.set(color); fx.m.scale.setScalar(.7 + Math.random() * 1.1); const a = Math.random() * TAU, sp = 2 + Math.random() * 3.5; fx.vx = Math.cos(a) * sp; fx.vz = Math.sin(a) * sp; fx.vy = 3 + Math.random() * 3; fx.rx = (Math.random() - .5) * 12; fx.rz = (Math.random() - .5) * 12; } }
  const muzzleLight = new THREE.PointLight(0xffc23d, 0, 10, 2); scene.add(muzzleLight);
  let coreFlashT = 0; const fireworks = [];

  const world = new THREE.Group(); scene.add(world);
  let disp = [], padRims = [], laneTexes = [], gateU = [], gatePulse = [], torchSprites = [], torchPos = [], waterMesh = null, coreRefs = {}, currentLevel = BAL.levels[0];
  const track = (...o) => { disp.push(...o); return o[0]; };
  function rampGeo() { const A = [0, 0, -.5], B = [0, 0, .5], C = [1, 0, .5], D = [1, 0, -.5], E = [1, 1, -.5], F = [1, 1, .5]; const tris = [A, B, F, A, F, E, D, E, F, D, F, C, A, E, D, B, C, F, A, D, C, A, C, B]; const pos = new Float32Array(tris.length * 3); tris.forEach((v, i) => { pos[i * 3] = v[0]; pos[i * 3 + 1] = v[1]; pos[i * 3 + 2] = v[2]; }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.computeVertexNormals(); return g; }
  const RAMP = rampGeo();
  function clearWorld() { for (const d of disp) d?.dispose?.(); disp = []; world.clear(); padRims = []; laneTexes = []; gateU = []; gatePulse = []; torchSprites = []; torchPos = []; waterMesh = null; coreRefs = {}; }
  function dottedRing(radius, color, count, y) { const grp = new THREE.Group(); const mat = new THREE.MeshStandardMaterial({ color: 0x241c28, roughness: .4, emissive: color, emissiveIntensity: .9 }); const geo = new THREE.BoxGeometry(.1, .06, .1); for (let i = 0; i < count; i++) { const a = i / count * TAU; const m = new THREE.Mesh(geo, mat); m.position.set(Math.sin(a) * radius, y, Math.cos(a) * radius); m.rotation.y = a; grp.add(m); } grp.userData.mat = mat; return grp; }

  function buildWorld(level) {
    clearWorld(); currentLevel = level;
    const A = level.arena, P = level.palette, env = level.env, C = A.core, W = A.w, D = A.d;
    scene.fog.color.set(P.fog); scene.fog.density = env.void ? .016 : .0125;
    skyU.uTop.value.setRGB(P.sky[0] * .55, P.sky[1] * .55, P.sky[2] * .55);
    skyU.uHor.value.setRGB(P.sky[0] * 1.9, P.sky[1] * 1.9, P.sky[2] * 1.9);
    hemi.color.setRGB(.62, .55, .66); hemi.groundColor.set(P.floor);
    fill.color.set(P.accent); rim.color.set(P.lane);
    const rt = rockTextures(P.floor, !!env.mushrooms); track(rt.map, rt.bump);
    rt.map.repeat.set(W / 3.2, D / 3.2); rt.bump.repeat.copy(rt.map.repeat);
    const wt = rockTextures(P.wall, false); track(wt.map, wt.bump);
    wt.map.repeat.set(3, 1.2); wt.bump.repeat.copy(wt.map.repeat);
    const floorMat = track(new THREE.MeshStandardMaterial({ map: rt.map, bumpMap: rt.bump, bumpScale: .07, roughness: .93, metalness: .05 }));
    const wallMat = track(new THREE.MeshStandardMaterial({ map: wt.map, bumpMap: wt.bump, bumpScale: .09, roughness: .95, metalness: .04 }));
    const lightMat = track(new THREE.MeshStandardMaterial({ map: wt.map, bumpMap: wt.bump, bumpScale: .06, color: 0xbfb2ae, roughness: .88 }));
    const trim = track(new THREE.MeshStandardMaterial({ color: 0x2a2028, roughness: .6, metalness: .2, emissive: P.accent, emissiveIntensity: .7 }));
    const add = m => { world.add(m); return m; };
    if (!env.void) {
      const fg = track(new THREE.PlaneGeometry(W * 2, D * 2, 30, 40)), fp = fg.attributes.position;
      for (let i = 0; i < fp.count; i++) fp.setZ(i, (fbm(fp.getX(i) * .22 + 5, fp.getY(i) * .22 + 9) - .5) * .22);
      fg.computeVertexNormals();
      const floor = add(new THREE.Mesh(fg, floorMat)); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
      const ceilG = track(new THREE.PlaneGeometry(W * 2.1, D * 2.1, 22, 28)), cp = ceilG.attributes.position;
      for (let i = 0; i < cp.count; i++) cp.setZ(i, (fbm(cp.getX(i) * .18 + 3, cp.getY(i) * .18 + 2) - .5) * 2.4);
      ceilG.computeVertexNormals();
      const ceil = add(new THREE.Mesh(ceilG, wallMat)); ceil.rotation.x = Math.PI / 2; ceil.position.y = 13.5;
      const wallH = 8;
      const edges = [{ ax: 'x', fix: -W, from: -D, to: D }, { ax: 'x', fix: W, from: -D, to: D }, { ax: 'z', fix: -D, from: -W, to: W }, { ax: 'z', fix: D, from: -W, to: W }];
      for (const e of edges) {
        const len = e.to - e.from, segs = Math.max(4, Math.round(len / 5));
        for (let i = 0; i < segs; i++) {
          const t0 = e.from + len * i / segs, t1 = e.from + len * (i + 1) / segs, mid = (t0 + t1) / 2, sl = t1 - t0;
          const gx = e.ax === 'x' ? e.fix : mid, gz = e.ax === 'x' ? mid : e.fix;
          if (A.gates.some(g => Math.hypot(gx - g.x, gz - g.z) < 5)) continue;
          const g = track(craggy(e.ax === 'x' ? 2.2 : sl + .4, wallH, e.ax === 'x' ? sl + .4 : 2.2, .7, 5));
          const m = add(new THREE.Mesh(g, wallMat)); m.position.set(e.ax === 'x' ? e.fix + (e.fix < 0 ? -.6 : .6) : mid, wallH / 2 - .5, e.ax === 'x' ? mid : e.fix + (e.fix < 0 ? -.6 : .6));
          m.castShadow = true; m.receiveShadow = true;
        }
      }
      for (let i = 0; i < 16; i++) { const x = (Math.random() * 2 - 1) * (W - 1.5), z = (Math.random() * 2 - 1) * (D - 1.5), h = 2.4 + Math.random() * 4; const st = add(new THREE.Mesh(track(new THREE.ConeGeometry(.45 + Math.random() * .7, h, 7)), wallMat)); st.position.set(x, 13.2 - h / 2, z); st.rotation.x = Math.PI; st.rotation.y = Math.random() * TAU; }
      for (let i = 0; i < 7; i++) { const x = (Math.random() * 2 - 1) * (W - 3), z = (Math.random() * 2 - 1) * (D - 3); if (Math.hypot(x - C.x, z - C.z) < 8) continue; const h = 1.4 + Math.random() * 2.6; const st = add(new THREE.Mesh(track(new THREE.ConeGeometry(.6 + Math.random() * .6, h, 8)), wallMat)); st.position.set(x, h / 2, z); st.castShadow = true; st.receiveShadow = true; }
    } else {
      for (const lane of A.lanes) for (let i = 0; i < lane.length - 1; i++) { const a = lane[i], b = lane[i + 1], w = Math.abs(b.x - a.x) + 4.8, d = Math.abs(b.z - a.z) + 4.8; const m = add(new THREE.Mesh(track(craggy(w, 1.6, d, .35, 5)), lightMat)); m.position.set((a.x + b.x) / 2, -.8, (a.z + b.z) / 2); m.receiveShadow = true; m.castShadow = true; const rail = add(new THREE.Mesh(track(new THREE.BoxGeometry(w + .2, .12, d + .2)), trim)); rail.position.set((a.x + b.x) / 2, .02, (a.z + b.z) / 2); }
      const hub = add(new THREE.Mesh(track(new THREE.CylinderGeometry(9, 10.4, 1.8, 26)), lightMat)); hub.position.set(C.x, -.9, C.z); hub.receiveShadow = true;
      for (const p of A.pads) { const m = add(new THREE.Mesh(track(new THREE.CylinderGeometry(2.5, 2.9, 1.8, 12)), lightMat)); m.position.set(p.x, -.9, p.z); m.receiveShadow = true; }
    }
    if (env.boulders) for (let i = 0; i < 14; i++) { const x = (Math.random() * 2 - 1) * (W - 2.5), z = (Math.random() * 2 - 1) * (D - 2.5); if (Math.hypot(x - C.x, z - C.z) < 7.5) continue; if (A.pads.some(p => Math.hypot(p.x - x, p.z - z) < 3.2)) continue; const m = add(new THREE.Mesh(track(boulder(.5 + Math.random() * .9, i * 3.7)), wallMat)); m.position.set(x, .2 + Math.random() * .2, z); m.rotation.y = Math.random() * TAU; m.castShadow = true; m.receiveShadow = true; }
    for (const p of A.platforms) { const m = add(new THREE.Mesh(track(craggy(p.w, p.h, p.d, .22, 4)), lightMat)); m.position.set(p.x + p.w / 2, p.h / 2, p.z + p.d / 2); m.castShadow = true; m.receiveShadow = true; const t = add(new THREE.Mesh(track(new THREE.BoxGeometry(p.w + .06, .06, p.d + .06)), trim)); t.position.set(p.x + p.w / 2, p.h + .01, p.z + p.d / 2); }
    for (const r of A.ramps) { const g = track(RAMP.clone()); g.scale(r.d, r.h, r.w); const m = add(new THREE.Mesh(g, lightMat)); m.position.set(r.x, 0, r.z); m.rotation.y = r.dir === 'x+' ? 0 : r.dir === 'x-' ? Math.PI : r.dir === 'z+' ? -Math.PI / 2 : Math.PI / 2; m.castShadow = true; m.receiveShadow = true; }
    for (const b of A.blocks) { const m = add(new THREE.Mesh(track(craggy(b.w, b.h, b.d, .18, 3)), wallMat)); m.position.set(b.x + b.w / 2, b.h / 2, b.z + b.d / 2); m.castShadow = true; m.receiveShadow = true; }
    const padGeo = track(new THREE.CylinderGeometry(1.9, 2.15, .16, 12)), rimGeo = track(new THREE.RingGeometry(1.55, 1.84, 12));
    for (const p of A.pads) { const y = p.y || 0; const m = add(new THREE.Mesh(padGeo, lightMat)); m.position.set(p.x, y + .08, p.z); m.receiveShadow = true; const rim = add(new THREE.Mesh(rimGeo, track(new THREE.MeshBasicMaterial({ color: P.accent, transparent: true, opacity: .3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })))); rim.rotation.x = -Math.PI / 2; rim.position.set(p.x, y + .17, p.z); padRims.push(rim); }
    const laneUnit = track(new THREE.PlaneGeometry(1, 1)); laneUnit.rotateX(-Math.PI / 2);
    const laneCol = '#' + P.lane.toString(16).padStart(6, '0');
    for (const lane of A.lanes) for (let i = 0; i < lane.length - 1; i++) {
      const a = lane[i], b = lane[i + 1], dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
      const base = add(new THREE.Mesh(laneUnit, track(new THREE.MeshBasicMaterial({ color: 0x1a1218, transparent: true, opacity: .2, depthWrite: false }))));
      base.scale.set(len, 1, 2.9); base.position.set((a.x + b.x) / 2, .02, (a.z + b.z) / 2); base.rotation.y = Math.atan2(-dz, dx);
      const tex = track(cv(128, (g, s) => { g.clearRect(0, 0, s, s); g.strokeStyle = laneCol + '90'; g.lineWidth = 9; g.lineCap = 'round'; g.lineJoin = 'round'; for (const off of [0, -46]) { g.beginPath(); g.moveTo(40 + off, 32); g.lineTo(76 + off, 64); g.lineTo(40 + off, 96); g.stroke(); } }, true));
      tex.repeat.set(len / 3, 1); laneTexes.push(tex);
      const m = add(new THREE.Mesh(laneUnit, track(new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: .24, blending: THREE.AdditiveBlending, depthWrite: false }))));
      m.scale.set(len, 1, 1.7); m.position.set((a.x + b.x) / 2, .035, (a.z + b.z) / 2); m.rotation.y = Math.atan2(-dz, dx);
    }
    torchPos = [{ x: -W + 3, z: -D * .5 }, { x: W - 3, z: -D * .5 }, { x: -W + 3, z: D * .5 }, { x: W - 3, z: D * .5 }, { x: 0, z: -D + 3 }, { x: 0, z: D - 3 }];
    torchPos.forEach((tp, i) => { const post = add(new THREE.Mesh(track(new THREE.CylinderGeometry(.11, .17, 2.1, 7)), M.keratin)); post.position.set(tp.x, 1.05, tp.z); post.castShadow = true; const bowl = add(new THREE.Mesh(track(new THREE.CylinderGeometry(.32, .18, .3, 8)), wallMat)); bowl.position.set(tp.x, 2.2, tp.z); const fl = sprite(0xffb060, .85, .6); fl.position.set(tp.x, 2.5, tp.z); world.add(fl); torchSprites.push(fl); if (i < 4) { torchLights[i].position.set(tp.x, 2.6, tp.z); torchLights[i].intensity = 42; } });
    if (env.mushrooms) for (let i = 0; i < 22; i++) { const x = (Math.random() * 2 - 1) * (W - 3), z = (Math.random() * 2 - 1) * (D - 3), k = .6 + Math.random() * .8; const stem = add(new THREE.Mesh(track(new THREE.CylinderGeometry(.07 * k, .11 * k, .45 * k, 7)), lightMat)); stem.position.set(x, .22 * k, z); const cap = add(new THREE.Mesh(track(new THREE.SphereGeometry(.28 * k, 10, 7)), track(new THREE.MeshStandardMaterial({ color: 0x3d5a2a, roughness: .6, emissive: 0x9ccb5a, emissiveIntensity: .55 })))); cap.scale.y = .58; cap.position.set(x, .48 * k, z); }
    if (env.roots) for (let i = 0; i < 16; i++) { const x = (Math.random() * 2 - 1) * (W - 4), z = (Math.random() * 2 - 1) * (D - 4), len = 3 + Math.random() * 5; const root = tube([[x, 13, z], [x + (Math.random() - .5), 13 - len * .5, z + (Math.random() - .5)], [x + (Math.random() - .5) * 1.6, 13 - len, z + (Math.random() - .5) * 1.6]], .09 + Math.random() * .06, M.keratin, 10, 6); world.add(root); }
    if (env.crystals) for (let i = 0; i < 20; i++) { const x = (Math.random() * 2 - 1) * (W - 3), z = (Math.random() * 2 - 1) * (D - 3); if (Math.hypot(x - C.x, z - C.z) < 7) continue; const h = .8 + Math.random() * 2.2, cm = track(new THREE.MeshStandardMaterial({ color: 0x2a1f3a, roughness: .18, metalness: .25, emissive: P.accent, emissiveIntensity: .75, flatShading: true })); for (let k = 0; k < 3; k++) { const c = add(new THREE.Mesh(track(new THREE.OctahedronGeometry(.32, 0)), cm)); c.scale.set(.6, h * (.6 + k * .2), .6); c.position.set(x + (k - 1) * .35, h * .35, z + (Math.random() - .5) * .4); c.rotation.set((Math.random() - .5) * .4, Math.random() * TAU, (Math.random() - .5) * .4); c.castShadow = true; } }
    if (env.pillars) for (let i = 0; i < 8; i++) { const x = (i % 2 ? 1 : -1) * (W - 6), z = -D + 5 + Math.floor(i / 2) * ((D * 2 - 10) / 3); const p = add(new THREE.Mesh(track(new THREE.CylinderGeometry(.75, .95, 8, 10)), lightMat)); p.position.set(x, 4, z); p.castShadow = true; const cap = add(new THREE.Mesh(track(new THREE.BoxGeometry(2.2, .5, 2.2)), wallMat)); cap.position.set(x, 8.2, z); const band = add(new THREE.Mesh(track(new THREE.TorusGeometry(.95, .07, 8, 18)), trim)); band.rotation.x = Math.PI / 2; band.position.set(x, 5, z); }
    if (env.lava) for (let i = 0; i < 14; i++) { const x = (Math.random() * 2 - 1) * (W - 4), z = (Math.random() * 2 - 1) * (D - 4); const m = add(new THREE.Mesh(track(new THREE.PlaneGeometry(1.6 + Math.random() * 2.6, .35 + Math.random() * .5)), track(new THREE.MeshBasicMaterial({ color: 0xff6a2a, transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false })))); m.rotation.x = -Math.PI / 2; m.rotation.z = Math.random() * TAU; m.position.set(x, .03, z); }
    if (env.water) { waterMesh = add(new THREE.Mesh(track(new THREE.PlaneGeometry(W * 2 - 2, D * 2 - 2, 12, 12)), track(new THREE.MeshStandardMaterial({ color: 0x2e5a6a, transparent: true, opacity: .42, roughness: .1, metalness: .75 })))); waterMesh.rotation.x = -Math.PI / 2; waterMesh.position.y = .07; }
    const core = new THREE.Group(); core.position.set(C.x, 0, C.z); world.add(core);
    const s1 = new THREE.Mesh(track(new THREE.CylinderGeometry(6, 6.4, .2, 28)), lightMat); s1.position.y = .1; s1.receiveShadow = true; core.add(s1);
    const s2 = new THREE.Mesh(track(new THREE.CylinderGeometry(4.9, 5.3, .18, 28)), wallMat); s2.position.y = .28; s2.receiveShadow = true; core.add(s2);
    const ped = new THREE.Mesh(track(craggy(4.2, 1.3, 4.2, .18, 4)), wallMat); ped.position.y = 1; ped.castShadow = true; core.add(ped);
    const heartMat = track(new THREE.MeshStandardMaterial({ color: 0x3a2010, roughness: .2, metalness: .2, emissive: P.accent, emissiveIntensity: 1.7, flatShading: true }));
    const crystal = new THREE.Mesh(track(new THREE.OctahedronGeometry(1.25, 0)), heartMat); crystal.position.y = 3.4; core.add(crystal);
    const c2 = new THREE.Mesh(track(new THREE.OctahedronGeometry(.62, 0)), heartMat); c2.position.set(1, 2.7, .35); c2.rotation.z = .5; core.add(c2);
    const c3 = new THREE.Mesh(track(new THREE.OctahedronGeometry(.52, 0)), heartMat); c3.position.set(-.9, 2.6, -.45); c3.rotation.z = -.4; core.add(c3);
    const ring = new THREE.Mesh(track(new THREE.TorusGeometry(2, .055, 8, 48)), trim); ring.position.y = 3.4; core.add(ring);
    const dots = dottedRing(6.5, P.accent, 28, .06); core.add(dots);
    const glow = sprite(P.accent, 4.4, .3); glow.position.y = 3.4; core.add(glow);
    const light = new THREE.PointLight(P.accent, 110, 34, 2); light.position.y = 4; core.add(light);
    coreRefs = { core, crystal, c2, c3, ring, dots, glow, light, hpMesh: null, hpLast: -1, mat: heartMat, color: P.accent };
    A.gates.forEach(g => {
      const grp = new THREE.Group(); grp.position.set(g.x, 0, g.z); grp.rotation.y = Math.atan2(C.x - g.x, C.z - g.z);
      const pil = track(craggy(1.5, 5.4, 1.5, .2, 3));
      const p1 = new THREE.Mesh(pil, wallMat); p1.position.set(-2.7, 2.7, 0); p1.castShadow = true; grp.add(p1);
      const p2 = new THREE.Mesh(pil, wallMat); p2.position.set(2.7, 2.7, 0); p2.castShadow = true; grp.add(p2);
      const lin = new THREE.Mesh(track(craggy(6.8, 1.2, 1.5, .2, 4)), wallMat); lin.position.y = 5.6; lin.castShadow = true; grp.add(lin);
      const u = { uTime: { value: 0 }, uColor: { value: new THREE.Color(P.lane) }, uActive: { value: 0 } };
      const portal = new THREE.Mesh(track(new THREE.PlaneGeometry(5, 5)), track(new THREE.ShaderMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, uniforms: u,
        vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: 'uniform float uTime;uniform vec3 uColor;uniform float uActive;varying vec2 vUv;void main(){vec2 p=vUv*2.-1.;float r=length(p);float a=atan(p.y,p.x);float sw=sin(a*3.+uTime*1.5-r*6.)*.5+.5;float ring=smoothstep(1.,.45,r);float cc=smoothstep(.5,0.,r);vec3 col=uColor*(.22+.5*sw)*ring+uColor*cc*1.1;gl_FragColor=vec4(col*(.55+.6*uActive),ring*(.22+.35*sw)*(.45+.5*uActive));}' })));
      portal.position.y = 2.7; grp.add(portal); gateU.push(u); gatePulse.push(0);
      world.add(grp);
    });
    bake();
  }
  function updateCoreRing(frac) { const c = coreRefs; if (c.hpMesh) { c.hpMesh.geometry.dispose(); c.core.remove(c.hpMesh); } const col = frac > .5 ? 0xffb347 : frac > .25 ? 0xffc23d : 0xff4444; c.hpMesh = new THREE.Mesh(new THREE.RingGeometry(6.8, 7.1, 64, 1, Math.PI / 2, Math.max(.02, frac) * TAU), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); c.hpMesh.rotation.x = -Math.PI / 2; c.hpMesh.position.y = .05; c.core.add(c.hpMesh); }
  function barSprite() { const c = document.createElement('canvas'); c.width = 64; c.height = 10; const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })); sp.scale.set(1.25, .2, 1); const draw = f => { const g = c.getContext('2d'); g.clearRect(0, 0, 64, 10); g.fillStyle = 'rgba(14,9,14,.85)'; g.fillRect(0, 0, 64, 10); g.fillStyle = f > .5 ? '#8fe08a' : f > .25 ? '#ffc23d' : '#ff4444'; g.fillRect(2, 2, 60 * clamp(f, 0, 1), 6); tex.needsUpdate = true; }; draw(1); return { sp, draw }; }

  function buildDefender(kind, level) {
    const d = BAL.defenders[kind], tier = tierOf(level), lv = ((level - 1) % 3) + 1;
    const grp = new THREE.Group(), gem = gemMat(d.color);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.45, .45, 12), M.stone); base.position.y = .22; base.castShadow = true; base.receiveShadow = true; grp.add(base);
    const dots = dottedRing(2.15, d.color, 20, .16); grp.add(dots);
    const body = new THREE.Group(); body.position.y = .42; grp.add(body);
    const anim = { necks: [], wings: [], tails: [], arms: [], jaws: [], breathe: null };
    grp.scale.setScalar(1 + (tier - 1) * .17 + (lv - 1) * .035);
    let height = 2.2;
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x120c10, emissive: d.color, emissiveIntensity: 2.4, roughness: .2 });
    if (kind === 'hydra') {
      const coil = []; for (let i = 0; i <= 16; i++) { const a = i / 16 * TAU * 1.45, r = .74 - i / 16 * .34; coil.push([Math.sin(a) * r, .16 + i / 16 * .55, Math.cos(a) * r]); }
      body.add(tube(coil, .3, M.scale, 30, 9));
      body.add(tube(coil.map(p => [p[0] * .82, p[1] - .12, p[2] * .82]), .18, M.belly, 26, 7));
      const heads = tier + 1; height = 1.7 + tier * .38;
      for (let i = 0; i < heads; i++) {
        const a = i / heads * TAU + .5, hx = Math.sin(a) * .58, hz = Math.cos(a) * .58;
        const neck = tube([[0, .55, 0], [hx * .5, 1, hz * .5], [hx, 1.4, hz], [hx * 1.25, height, hz * 1.25 - .22]], .135, M.scale, 18, 8);
        body.add(neck);
        const head = new THREE.Group(); head.position.set(hx * 1.25, height, hz * 1.25 - .22);
        const skull = new THREE.Mesh(SPH, M.scale); skull.scale.set(.19, .16, .28); skull.castShadow = true; head.add(skull);
        const brow = new THREE.Mesh(BOX, M.keratin); brow.scale.set(.24, .05, .12); brow.position.set(0, .1, -.06); head.add(brow);
        const snout = new THREE.Mesh(CONE, M.scale); snout.scale.set(.12, .26, .12); snout.rotation.x = -Math.PI / 2; snout.position.set(0, -.02, -.28); head.add(snout);
        const jaw = new THREE.Mesh(CONE, M.belly); jaw.scale.set(.1, .2, .1); jaw.rotation.x = -Math.PI / 2; jaw.position.set(0, -.1, -.24); head.add(jaw); anim.jaws.push(jaw);
        for (let t = 0; t < 4; t++) { const tooth = new THREE.Mesh(CONE, M.keratin); tooth.scale.set(.018, .06, .018); tooth.position.set((t < 2 ? -1 : 1) * .05, -.06, -.2 - (t % 2) * .08); tooth.rotation.x = Math.PI; head.add(tooth); }
        for (const s of [-1, 1]) { const eye = new THREE.Mesh(SPH, eyeMat); eye.scale.setScalar(.04); eye.position.set(s * .1, .05, -.16); head.add(eye); const horn = new THREE.Mesh(CONE, M.keratin); horn.scale.set(.035, .2, .035); horn.position.set(s * .09, .16, .04); horn.rotation.z = s * -.45; head.add(horn); }
        body.add(head); anim.necks.push({ neck, head });
      }
      for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; const fin = new THREE.Mesh(CONE, gem); fin.scale.set(.05, .22, .02); fin.position.set(Math.sin(a) * .6, .7 + (i % 3) * .12, Math.cos(a) * .6); fin.rotation.z = Math.sin(a) * .3; body.add(fin); }
    } else if (kind === 'golem') {
      const torso = new THREE.Mesh(SPH, M.ice); torso.scale.set(.88, 1, .66); torso.position.y = 1.15; torso.castShadow = true; body.add(torso); anim.breathe = torso;
      const chest = new THREE.Mesh(BOX, M.stone); chest.scale.set(.6, .5, .1); chest.position.set(0, 1.2, -.5); body.add(chest);
      const pelvis = new THREE.Mesh(SPH, M.stone); pelvis.scale.set(.6, .42, .5); pelvis.position.y = .52; body.add(pelvis);
      const head = new THREE.Mesh(SPH, M.ice); head.scale.set(.33, .3, .32); head.position.y = 2.05; head.castShadow = true; body.add(head);
      const jaw = new THREE.Mesh(BOX, M.stone); jaw.scale.set(.34, .12, .26); jaw.position.set(0, 1.9, -.14); body.add(jaw); anim.jaws.push(jaw);
      for (const s of [-1, 1]) {
        const eye = new THREE.Mesh(SPH, eyeMat); eye.scale.setScalar(.055); eye.position.set(s * .13, 2.08, -.26); body.add(eye);
        const sh = new THREE.Mesh(boulder(.42, s * 5), M.stone); sh.position.set(s * .92, 1.58, 0); sh.castShadow = true; body.add(sh);
        const arm = tube([[s * .92, 1.5, 0], [s * 1.08, 1.05, .04], [s * 1, .55, -.12]], .19, M.ice, 14, 8); body.add(arm); anim.arms.push(arm);
        const fist = new THREE.Mesh(boulder(.26, s * 9), M.stone); fist.position.set(s * 1, .42, -.14); body.add(fist);
        for (let c = 0; c < 3; c++) { const claw = new THREE.Mesh(CONE, M.keratin); claw.scale.set(.05, .2, .05); claw.position.set(s * 1 + (c - 1) * .1, .28, -.2); claw.rotation.x = Math.PI; body.add(claw); }
        const leg = tube([[s * .38, .52, 0], [s * .42, .26, .02], [s * .44, .04, -.06]], .21, M.stone, 10, 8); body.add(leg);
        const shard = new THREE.Mesh(OCTA, gem); shard.scale.set(.17, .42, .17); shard.position.set(s * .66, 1.86, .12); shard.rotation.z = s * .32; body.add(shard);
      }
      for (let i = 0; i < tier + 2; i++) { const sp = new THREE.Mesh(OCTA, gem); sp.scale.set(.11, .3 + i * .04, .11); sp.position.set((i % 2 ? .16 : -.16), 1.25 + i * .26, .46); sp.rotation.x = -.25; body.add(sp); }
      height = 2.45;
      const mist = sprite(d.color, 2.1, .14); mist.position.y = 1.1; body.add(mist);
    } else {
      const torso = lathe([[0, 0], [.44, .12], [.55, .55], [.46, .95], [.28, 1.15], [0, 1.2]], M.hide, 18); body.add(torso);
      const chest = lathe([[0, 0], [.3, .1], [.36, .5], [.3, .9], [0, 1]], M.belly, 14); chest.scale.set(.8, .9, .5); chest.position.set(0, .1, -.24); body.add(chest);
      const neck = tube([[0, 1.02, -.05], [0, 1.45, -.34], [0, 1.78, -.66]], .155, M.hide, 14, 8); body.add(neck);
      const head = new THREE.Group(); head.position.set(0, 1.82, -.72);
      const skull = new THREE.Mesh(SPH, M.hide); skull.scale.set(.2, .18, .3); skull.castShadow = true; head.add(skull);
      const brow = new THREE.Mesh(BOX, M.keratin); brow.scale.set(.26, .05, .14); brow.position.set(0, .11, -.06); head.add(brow);
      const snout = new THREE.Mesh(CONE, M.hide); snout.scale.set(.14, .3, .14); snout.rotation.x = -Math.PI / 2; snout.position.set(0, -.02, -.32); head.add(snout);
      const jaw = new THREE.Mesh(CONE, M.belly); jaw.scale.set(.12, .24, .12); jaw.rotation.x = -Math.PI / 2; jaw.position.set(0, -.11, -.28); head.add(jaw); anim.jaws.push(jaw);
      for (let t = 0; t < 6; t++) { const tooth = new THREE.Mesh(CONE, M.keratin); tooth.scale.set(.02, .07, .02); tooth.position.set((t < 3 ? -1 : 1) * .06, -.06, -.22 - (t % 3) * .07); tooth.rotation.x = Math.PI; head.add(tooth); }
      for (const s of [-1, 1]) { const eye = new THREE.Mesh(SPH, eyeMat); eye.scale.setScalar(.045); eye.position.set(s * .11, .06, -.18); head.add(eye); const horn = new THREE.Mesh(CONE, M.keratin); horn.scale.set(.045, .3, .045); horn.position.set(s * .12, .18, .06); horn.rotation.set(-.3, 0, s * -.55); head.add(horn); }
      body.add(head); anim.necks.push({ neck, head });
      const span = 1 + tier * .45; height = 2.3;
      for (const s of [-1, 1]) {
        const wing = membrane(M.membrane, span); wing.position.set(s * .38, 1.2, .12); wing.rotation.y = s > 0 ? 0 : Math.PI; wing.rotation.z = s * .28; wing.castShadow = true; body.add(wing); anim.wings.push(wing);
        for (let b = 0; b < 3; b++) { const f = (b + 1) / 3; body.add(tube([[s * .38, 1.2, .12], [s * (.38 + span * .45 * f), 1.2 + span * .22 * f, .12], [s * (.38 + span * f), 1.2 + span * .16 * f, .12]], .035, M.keratin, 8, 5)); }
        const leg = tube([[s * .32, .45, .04], [s * .38, .2, -.08], [s * .38, .04, -.22]], .13, M.hide, 10, 7); body.add(leg);
        for (let c = 0; c < 3; c++) { const claw = new THREE.Mesh(CONE, M.keratin); claw.scale.set(.04, .17, .04); claw.position.set(s * .38 + (c - 1) * .08, .06, -.3); claw.rotation.x = Math.PI * .9; body.add(claw); }
      }
      const tail = tube([[0, .55, .34], [.06, .45, .85], [-.06, .36, 1.35], [0, .4, 1.8]], .11, M.hide, 18, 7); body.add(tail); anim.tails.push(tail);
      const spade = new THREE.Mesh(CONE, M.keratin); spade.scale.set(.16, .34, .05); spade.position.set(0, .4, 1.98); spade.rotation.x = Math.PI / 2; body.add(spade);
      for (let i = 0; i < 5; i++) { const sp = new THREE.Mesh(CONE, gem); sp.scale.set(.05, .18, .03); sp.position.set(0, 1.1 - i * .16, .2 + i * .3); sp.rotation.x = .4; body.add(sp); }
    }
    let crown = null;
    if (tier >= 2) { crown = new THREE.Group(); const n = tier >= 3 ? 5 : 3; for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * .3; const g = new THREE.Mesh(OCTA, gem); g.scale.setScalar(i === ((n - 1) / 2) ? .15 : .11); g.position.set(x, 0, 0); crown.add(g); } const bar = new THREE.Mesh(BOX, gem); bar.scale.set(n * .3, .025, .025); crown.add(bar); crown.position.y = height + .75; body.add(crown); }
    for (let i = 0; i < lv - 1; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(1.1 - .06 * i, .032, 6, 26), gem); r.rotation.x = Math.PI / 2; r.position.y = .5 + i * .14; grp.add(r); }
    const flash = sprite(d.color, .9, 0); flash.position.set(0, 1.7, -.8); grp.add(flash);
    const bar = barSprite(); bar.sp.position.y = height + 1.3; bar.sp.visible = false; grp.add(bar.sp);
    return { grp, body, flash, bar, anim, crown, dots, lastHp: -1, level, kind, recoil: 0, tier, height };
  }

  function buildEnemy(type) {
    const def = BAL.enemies[type], root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const mat = fleshMat(new THREE.Color(def.color).multiplyScalar(.72), def.color);
    const dark = new THREE.MeshStandardMaterial({ color: new THREE.Color(def.color).multiplyScalar(.34), roughness: .8 });
    const acc = new THREE.MeshStandardMaterial({ color: 0x120c10, emissive: 0xffe0a0, emissiveIntensity: 1.5, roughness: .3 });
    const legs = [], arms = [], wings = [], tails = [];
    const mesh = (geo, m, sx, sy, sz, x, y, z) => { const me = new THREE.Mesh(geo, m); me.scale.set(sx, sy, sz); me.position.set(x, y, z); me.castShadow = true; body.add(me); return me; };
    if (type === 'rat') {
      const b = lathe([[0, 0], [.3, .06], [.36, .26], [.3, .46], [.15, .56], [0, .6]], mat, 14); b.rotation.x = Math.PI / 2; b.position.set(0, .36, .12); body.add(b);
      mesh(SPH, mat, .2, .18, .24, 0, .4, -.36); mesh(CONE, mat, .09, .16, .06, 0, .36, -.52).rotation.x = -Math.PI / 2;
      for (const s of [-1, 1]) { mesh(CONE, dark, .09, .18, .04, s * .13, .56, -.3); mesh(SPH, acc, .04, .04, .04, s * .1, .44, -.5); }
      const tail = tube([[0, .3, .42], [.12, .26, .72], [0, .2, 1.02]], .04, dark, 12, 5); body.add(tail); tails.push(tail);
      for (const [lx, lz] of [[-.22, -.2], [.22, -.2], [-.22, .22], [.22, .22]]) legs.push(mesh(BOX, dark, .06, .28, .06, lx, .14, lz));
    } else if (type === 'ghoul') {
      const t = lathe([[0, 0], [.3, .1], [.35, .6], [.29, 1], [.16, 1.2], [0, 1.25]], mat, 14); t.position.y = .5; t.rotation.x = .18; body.add(t);
      mesh(SPH, mat, .25, .26, .25, 0, 1.62, -.08); mesh(BOX, dark, .22, .1, .16, 0, 1.52, -.2);
      mesh(BOX, acc, .2, .05, .05, 0, 1.66, -.28);
      for (const s of [-1, 1]) { const a = tube([[s * .3, 1.32, 0], [s * .42, 1, -.12], [s * .4, .68, -.24]], .085, mat, 10, 6); body.add(a); arms.push(a); const l = tube([[s * .16, .5, 0], [s * .17, .26, .02], [s * .17, .02, -.06]], .095, dark, 10, 6); body.add(l); legs.push(l); }
    } else if (type === 'bat') {
      mesh(SPH, mat, .21, .19, .25, 0, 0, 0); mesh(SPH, acc, .04, .04, .04, -.08, .05, -.21); mesh(SPH, acc, .04, .04, .04, .08, .05, -.21);
      const wm = new THREE.MeshStandardMaterial({ color: new THREE.Color(def.color).multiplyScalar(.5), roughness: .7, side: THREE.DoubleSide, emissive: def.color, emissiveIntensity: .16 });
      for (const s of [-1, 1]) { mesh(CONE, dark, .05, .13, .04, s * .1, .19, 0); const w = membrane(wm, .66); w.position.set(s * .16, 0, 0); w.rotation.y = s > 0 ? 0 : Math.PI; body.add(w); wings.push(w); }
    } else if (type === 'slime' || type === 'slimelet') {
      const k = type === 'slime' ? 1 : .62; mat.transparent = true; mat.opacity = .82; mat.roughness = .18; mat.metalness = .1;
      mesh(SPH, mat, .52 * k, .42 * k, .52 * k, 0, .42 * k, 0); mesh(SPH, acc, .14 * k, .14 * k, .14 * k, 0, .52 * k, 0);
      for (const s of [-1, 1]) legs.push(mesh(SPH, mat, .12 * k, .1 * k, .12 * k, s * .26 * k, .08 * k, .1 * k));
    } else if (type === 'imp') {
      const t = lathe([[0, 0], [.25, .06], [.29, .5], [.21, .82], [.13, .96], [0, 1]], mat, 14); t.position.y = .4; t.rotation.x = .22; body.add(t);
      mesh(SPH, mat, .17, .17, .17, 0, 1.32, -.1); mesh(CONE, mat, .08, .14, .08, 0, 1.28, -.24).rotation.x = -Math.PI / 2;
      for (const s of [-1, 1]) { mesh(CONE, M.keratin, .05, .22, .05, s * .12, 1.48, .02).rotation.z = s * -.42; const a = tube([[s * .26, 1.02, 0], [s * .34, .82, -.2], [s * .32, .62, -.32]], .062, mat, 10, 6); body.add(a); arms.push(a); const l = tube([[s * .14, .4, 0], [s * .15, .2, .02], [s * .15, .02, -.06]], .072, dark, 10, 6); body.add(l); legs.push(l); }
      mesh(BOX, acc, .17, .04, .04, 0, 1.3, -.24);
      const tail = tube([[0, .42, .22], [.06, .32, .52], [.12, .26, .76]], .032, dark, 10, 5); body.add(tail); tails.push(tail);
    } else if (type === 'granite') {
      const rockM = new THREE.MeshStandardMaterial({ color: def.color, roughness: .92, metalness: .04 });
      mesh(boulder(.92, 3), rockM, 1, 1.25, .72, 0, 1.15, 0); mesh(boulder(.4, 8), rockM, 1, .9, 1, 0, 2, 0);
      mesh(BOX, acc, .28, .06, .06, 0, 2.02, -.36);
      const moss = new THREE.MeshStandardMaterial({ color: 0x5c7a3e, roughness: .95 });
      mesh(SPH, moss, .42, .16, .28, -.32, 1.66, .22); mesh(SPH, moss, .28, .13, .26, .38, .95, .28);
      for (const s of [-1, 1]) { const a = tube([[s * .78, 1.5, 0], [s * .95, 1.05, .04], [s * .9, .52, -.1]], .19, rockM, 10, 7); body.add(a); arms.push(a); const l = tube([[s * .32, .52, 0], [s * .34, .26, .02], [s * .34, .02, -.06]], .19, rockM, 10, 7); body.add(l); legs.push(l); }
    } else {
      const abd = lathe([[0, 0], [.95, .22], [1.25, .85], [1.05, 1.45], [.52, 1.75], [0, 1.85]], mat, 18); abd.position.y = .8; body.add(abd);
      mesh(SPH, mat, .62, .52, .62, 0, 2.25, -.92);
      for (const s of [-1, 1]) for (let e = 0; e < 2; e++) mesh(SPH, acc, .11, .11, .11, s * .26, 2.36 + e * .16, -1.38);
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; const l = tube([[Math.sin(a) * .85, 1.05, Math.cos(a) * .85], [Math.sin(a) * 1.5, .62, Math.cos(a) * 1.5], [Math.sin(a) * 1.75, .02, Math.cos(a) * 1.75]], .11, dark, 10, 6); body.add(l); legs.push(l); }
      for (let i = 0; i < 5; i++) { const h = mesh(CONE, M.keratin, .13, .62, .13, Math.sin(i / 5 * TAU) * .42, 2.9, Math.cos(i / 5 * TAU) * .32); h.rotation.z = Math.sin(i / 5 * TAU) * .3; }
      const gl = sprite(def.color, 3.6, .2); gl.position.y = 1.9; body.add(gl);
    }
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity: def.fly ? .22 : .42, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2; blob.position.y = .02; blob.scale.setScalar(def.radius * 3.2); root.add(blob);
    const bar = barSprite(); bar.sp.position.y = def.height + .6; bar.sp.visible = false; root.add(bar.sp);
    return { root, body, mat, legs, arms, wings, tails, bar, blob, lastHp: -1, type };
  }

  const ghosts = {}; let ghostKind = null;
  function getGhost(kind) { if (ghosts[kind]) return ghosts[kind]; const t = buildDefender(kind, 1); const mats = []; t.grp.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = .4; o.material.depthWrite = false; o.castShadow = false; mats.push({ m: o.material, c: o.material.color.clone(), e: o.material.emissive ? o.material.emissive.clone() : null }); } if (o.isSprite) o.visible = false; }); t.grp.visible = false; scene.add(t.grp); ghosts[kind] = { ...t, mats }; return ghosts[kind]; }
  const rangeRing = new THREE.Mesh(new THREE.RingGeometry(.965, 1, 64), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  rangeRing.rotation.x = -Math.PI / 2; rangeRing.visible = false; scene.add(rangeRing);
  const rangeFill = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: .055, blending: THREE.AdditiveBlending, depthWrite: false }));
  rangeFill.rotation.x = -Math.PI / 2; rangeFill.visible = false; scene.add(rangeFill);
  const focusMark = new THREE.Sprite(new THREE.SpriteMaterial({ map: chevTex, color: 0xffc23d, transparent: true, opacity: 0, depthWrite: false, depthTest: false }));
  focusMark.scale.set(.7, .7, 1); focusMark.visible = false; focusMark.renderOrder = 28; scene.add(focusMark);
  const red = new THREE.Color(0xff4444);

  const vm = new THREE.Group(); camera.add(vm); const guns = [];
  { const wood = new THREE.MeshStandardMaterial({ map: keratinTex, color: 0x8a6a44, roughness: .7 }), iron = new THREE.MeshStandardMaterial({ color: 0x6a6a76, roughness: .38, metalness: .7 });
    const g0 = new THREE.Group();
    const stock = new THREE.Mesh(BOX, wood); stock.scale.set(.07, .1, .5); g0.add(stock);
    const limb = new THREE.Mesh(BOX, iron); limb.scale.set(.5, .03, .06); limb.position.set(0, .03, -.28); g0.add(limb);
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .4, 6), new THREE.MeshStandardMaterial({ color: 0x3a2c1c, emissive: 0xffc23d, emissiveIntensity: 1.1 })); bolt.rotation.x = Math.PI / 2; bolt.position.set(0, .05, -.2); g0.add(bolt);
    const rune = new THREE.Mesh(BOX, new THREE.MeshStandardMaterial({ color: 0x2a2018, emissive: 0xffc23d, emissiveIntensity: 1.4 })); rune.scale.set(.03, .03, .14); rune.position.set(0, .06, .05); g0.add(rune);
    const grip = new THREE.Mesh(BOX, wood); grip.scale.set(.06, .16, .08); grip.position.set(0, -.12, .14); grip.rotation.x = .3; g0.add(grip); guns.push(g0);
    const g1 = new THREE.Group();
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(.045, .055, .42, 10), iron); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, .03, -.25); g1.add(barrel);
    const st1 = new THREE.Mesh(BOX, wood); st1.scale.set(.08, .12, .3); st1.position.set(0, -.02, .1); g1.add(st1);
    const cell = new THREE.Mesh(SPH, new THREE.MeshStandardMaterial({ color: 0x2a1005, emissive: 0xff5a26, emissiveIntensity: 1.6 })); cell.scale.setScalar(.05); cell.position.set(0, .03, -.05); g1.add(cell);
    const gr1 = new THREE.Mesh(BOX, wood); gr1.scale.set(.06, .16, .08); gr1.position.set(0, -.13, .16); gr1.rotation.x = .3; g1.add(gr1); guns.push(g1);
    const g2 = new THREE.Group();
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(.02, .03, .5, 8), wood); rod.rotation.x = Math.PI / 2; rod.position.set(0, 0, -.15); g2.add(rod);
    const orb = new THREE.Mesh(SPH, new THREE.MeshStandardMaterial({ color: 0x1a1a26, emissive: 0xffd23d, emissiveIntensity: 1.7 })); orb.scale.setScalar(.07); orb.position.set(0, .02, -.42); g2.add(orb);
    for (const s of [-1, 1]) { const pr = new THREE.Mesh(BOX, iron); pr.scale.set(.015, .1, .015); pr.position.set(s * .06, .06, -.4); pr.rotation.z = s * -.4; g2.add(pr); }
    const gr2 = new THREE.Mesh(BOX, wood); gr2.scale.set(.05, .15, .07); gr2.position.set(0, -.12, .1); gr2.rotation.x = .3; g2.add(gr2); guns.push(g2);
    guns.forEach(g => { g.visible = false; vm.add(g); }); }
  const muzzleFlash = sprite(0xffe0a0, .3, 0); muzzleFlash.position.set(0, .03, -.6); vm.add(muzzleFlash);
  const barrelTip = new THREE.Object3D(); barrelTip.position.set(0, .03, -.58); vm.add(barrelTip);
  let muzzleT = 0; const vmSwayTarget = { x: 0, y: 0 };
  const enemyFx = new Map(), towerFx = new Map(), projFx = new Map();
  const shellGeo = new THREE.SphereGeometry(.17, 12, 9);

  function syncEntities(sim, alpha, dt) {
    const t = sim.time, seen = new Set();
    for (const e of sim.enemies) {
      seen.add(e.id); let fx = enemyFx.get(e.id);
      if (!fx) { fx = buildEnemy(e.type); scene.add(fx.root); enemyFx.set(e.id, fx); }
      const x = lerp(e.px, e.x, alpha), z = lerp(e.pz, e.z, alpha); let y = lerp(e.py, e.y, alpha);
      if (e.def.fly) y += Math.sin(t * 3 + e.phase) * .18;
      fx.root.position.set(x, y, z);
      fx.body.rotation.y = angLerp(fx.body.rotation.y, e.facing, Math.min(1, dt * 10));
      const ph = t * (e.def.speed * 2.6) + e.phase;
      fx.body.position.y = e.def.fly ? 0 : Math.abs(Math.sin(ph)) * .05;
      fx.legs.forEach((l, i) => { l.rotation.x = Math.sin(ph + i * Math.PI) * .5; });
      fx.arms.forEach((a, i) => { a.rotation.x = Math.sin(ph + i * Math.PI) * .35 - (e.type === 'imp' ? .5 : 0); });
      fx.wings.forEach((w, i) => { w.rotation.z = Math.sin(t * 14 + e.phase) * (i ? .5 : -.5); });
      fx.tails.forEach(tl => { tl.rotation.y = Math.sin(t * 3 + e.phase) * .22; });
      if (e.type === 'slime' || e.type === 'slimelet') fx.body.scale.setScalar(1 + Math.sin(t * 4 + e.phase) * .07);
      const m = fx.mat;
      if (e.flash > 0) { m.emissive.setHex(0xffffff); m.emissiveIntensity = .3 + e.flash * 7; }
      else if (e.burn && e.burn.t > 0) { m.emissive.setHex(0xff5a26); m.emissiveIntensity = .6 + Math.sin(t * 14) * .2; }
      else if (e.slowT > 0) { m.emissive.setHex(0x7fd4ff); m.emissiveIntensity = .5; }
      else if (e.stunT > 0) { m.emissive.setHex(0xffffff); m.emissiveIntensity = .7; }
      else { m.emissive.setHex(e.def.color); m.emissiveIntensity = e.def.boss ? .34 : .16; }
      if (e.hp !== fx.lastHp) { fx.lastHp = e.hp; fx.bar.draw(e.hp / e.maxHp); }
      fx.bar.sp.visible = !e.def.boss && e.hp < e.maxHp;
      fx.blob.position.y = -y + .02;
      if (e.burn && e.burn.t > 0 && Math.random() < .2) spawnP(x, y + e.def.height * .6, z, (Math.random() - .5), 1.6, (Math.random() - .5), 0xff5a26, .4, .4, -1);
    }
    for (const [id, fx] of enemyFx) if (!seen.has(id)) { scene.remove(fx.root); fx.mat.dispose(); enemyFx.delete(id); }
    const seenT = new Set();
    for (const tw of sim.towers) {
      seenT.add(tw.id); let fx = towerFx.get(tw.id);
      if (fx && fx.level !== tw.level) { scene.remove(fx.grp); towerFx.delete(tw.id); fx = null; }
      if (!fx) { fx = buildDefender(tw.kind, tw.level); fx.grp.position.set(tw.x, tw.padY, tw.z); scene.add(fx.grp); towerFx.set(tw.id, fx); }
      fx.body.rotation.y = angLerp(fx.body.rotation.y, tw.yaw, Math.min(1, dt * 8));
      fx.recoil = Math.max(0, fx.recoil - dt * 6);
      fx.dots.rotation.y += dt * .4; fx.dots.userData.mat.emissiveIntensity = .8 + Math.sin(t * 3 + tw.id) * .3;
      if (fx.crown) { fx.crown.position.y = fx.height + .75 + Math.sin(t * 1.6 + tw.id) * .08; fx.crown.rotation.y = Math.sin(t * .7 + tw.id) * .25; }
      fx.anim.necks.forEach((n, i) => { n.head.rotation.x = Math.sin(t * 2 + i * 2) * .1; n.head.rotation.y = Math.sin(t * 1.4 + i) * .16; });
      fx.anim.wings.forEach((w, i) => { const s = i % 2 ? 1 : -1; w.rotation.z = s * (.28 + Math.sin(t * 2.6 + i) * .14); });
      fx.anim.tails.forEach(tl => { tl.rotation.y = Math.sin(t * 2 + tw.id) * .16; });
      fx.anim.arms.forEach((a, i) => { a.rotation.x = Math.sin(t * 1.5 + i) * .08; });
      fx.anim.jaws.forEach(j => { j.rotation.x = -Math.PI / 2 + fx.recoil * .45; });
      if (fx.anim.breathe) fx.anim.breathe.scale.y = 1 + Math.sin(t * 1.2 + tw.id) * .035;
      if (tw.kind === 'hydra' && fx.anim.necks.length > 1 && Math.random() < dt * .7) { const pa = new THREE.Vector3(), pb = new THREE.Vector3(); fx.anim.necks[0].head.getWorldPosition(pa); fx.anim.necks[fx.anim.necks.length - 1].head.getWorldPosition(pb); spawnBeam([pa, pb], 0xfff0b0); }
      if (tw.kind === 'wyvern' && Math.random() < dt * 1.4) spawnP(tw.x, tw.padY + 1.3, tw.z, (Math.random() - .5), 1.2, (Math.random() - .5), 0xff5a26, .32, .5, -1);
      if (tw.kind === 'golem' && Math.random() < dt * 1.1) spawnP(tw.x + (Math.random() - .5), tw.padY + .7, tw.z + (Math.random() - .5), (Math.random() - .5) * .4, .3, (Math.random() - .5) * .4, 0x7fd4ff, .4, .8, 0);
      fx.flash.material.opacity = Math.max(0, fx.flash.material.opacity - dt * 12);
      if (tw.hp !== fx.lastHp) { fx.lastHp = tw.hp; fx.bar.draw(tw.hp / tw.maxHp); }
      fx.bar.sp.visible = tw.hp < tw.maxHp;
    }
    for (const [id, fx] of towerFx) if (!seenT.has(id)) { scene.remove(fx.grp); towerFx.delete(id); }
    const seenP = new Set();
    for (const pr of sim.projectiles) {
      seenP.add(pr.id); let fx = projFx.get(pr.id);
      if (!fx) { const m = new THREE.Mesh(shellGeo, new THREE.MeshStandardMaterial({ color: 0x2a1005, emissive: pr.color, emissiveIntensity: 1.9 })); m.add(sprite(pr.color, .7, .55)); scene.add(m); fx = { m }; projFx.set(pr.id, fx); }
      fx.m.position.set(lerp(pr.px, pr.x, alpha), lerp(pr.py, pr.y, alpha), lerp(pr.pz, pr.z, alpha));
      fx.m.rotation.x += dt * 9;
      if (Math.random() < .4) spawnP(fx.m.position.x, fx.m.position.y, fx.m.position.z, 0, .3, 0, 0xff5a26, .32, .3, 0);
    }
    for (const [id, fx] of projFx) if (!seenP.has(id)) { scene.remove(fx.m); fx.m.material.dispose(); projFx.delete(id); }
    // Pad highlighting and the placement ghost exist only in build mode.
    for (let i = 0; i < padRims.length; i++) {
      const pad = sim.pads[i]; if (!pad) continue;
      const tgt = sim.buildMode && sim.ghost.pad === i, rim = padRims[i];
      rim.material.opacity = pad.tower ? .1 : tgt ? .62 + Math.sin(clock * 8) * .15 : sim.buildMode ? .3 + Math.sin(clock * 2 + i) * .07 : .14;
      rim.material.color.set(pad.tower ? BAL.defenders[pad.tower.kind].color : tgt ? (sim.ghost.valid ? BAL.defenders[sim.ghost.kind].color : 0xff4444) : currentLevel.palette.accent);
    }
    const g = sim.ghost, showGhost = sim.buildMode && g.pad >= 0 && !sim.pads[g.pad].tower;
    if (ghostKind && ghosts[ghostKind]) ghosts[ghostKind].grp.visible = false;
    if (showGhost) {
      const gh = getGhost(g.kind); ghostKind = g.kind; const pad = sim.pads[g.pad];
      gh.grp.visible = true; gh.grp.position.set(pad.x, pad.y + .16, pad.z); gh.grp.rotation.y = clock * .5;
      for (const rec of gh.mats) { rec.m.color.copy(rec.c); if (rec.e) rec.m.emissive.copy(rec.e); if (!g.valid) { rec.m.color.lerp(red, .6); if (rec.e) rec.m.emissive.lerp(red, .7); } }
      const range = BAL.defenders[g.kind].range;
      rangeRing.visible = rangeFill.visible = true; rangeRing.position.set(pad.x, pad.y + .19, pad.z); rangeFill.position.set(pad.x, pad.y + .18, pad.z);
      rangeRing.scale.setScalar(range); rangeFill.scale.setScalar(range);
      const col = g.valid ? BAL.defenders[g.kind].color : 0xff4444; rangeRing.material.color.set(col); rangeFill.material.color.set(col);
      rangeRing.material.opacity = .48 + Math.sin(clock * 6) * .14;
    } else {
      const f = sim.towers.find(tt => tt.id === sim.focusId);
      if (f) {
        const hold = clamp(sim.focusHold / 1.6, 0, 1);
        rangeRing.visible = rangeFill.visible = true;
        rangeRing.position.set(f.x, f.padY + .19, f.z); rangeFill.position.set(f.x, f.padY + .18, f.z);
        rangeRing.scale.setScalar(f.stats.range); rangeFill.scale.setScalar(f.stats.range);
        rangeRing.material.color.set(f.def.color); rangeFill.material.color.set(f.def.color);
        rangeRing.material.opacity = .3 + hold * .3 + Math.sin(clock * 5) * .08;
        focusMark.visible = true;
        focusMark.position.set(f.x, f.padY + 3.9 + Math.sin(clock * 2.6) * .12, f.z);
        focusMark.material.opacity = .35 + hold * .55;
        focusMark.material.color.set(f.def.color);
      } else { rangeRing.visible = rangeFill.visible = false; focusMark.visible = false; }
    }
    if (!showGhost && sim.focusId < 0) focusMark.visible = false;
  }

  let _spawn = { x: 0, z: 14 };
  function event(e) {
    const CP = coreRefs.core ? coreRefs.core.position : { x: 0, y: 0, z: 0 };
    switch (e.type) {
      case 'shot': { barrelTip.getWorldPosition(tmpV); spawnTracer(tmpV, tmpV2.set(e.to.x, e.to.y, e.to.z), e.color); muzzleT = .05; recoil = Math.min(1, recoil + .6); muzzleLight.color.set(e.color); muzzleLight.position.copy(tmpV); muzzleLight.intensity = 22; burst(e.to, e.world ? 0xd9b088 : 0xffd9a0, e.world ? 4 : 6, 2.2, .3, .25, 5); trauma = Math.min(1, trauma + .04); break; }
      case 'enemyHit': spawnNum(e.pos, String(e.dmg), e.crit ? '#ffc23d' : '#f6ecd8', e.crit); burst(e.pos, 0xd98a6a, 5, 2.5, .35, .3, 4); break;
      case 'enemyDeath': { const def = BAL.enemies[e.kind]; burst(e.pos, def.color, e.boss ? 60 : 16, e.boss ? 7 : 4, .5, .6, 5); spawnDebris(e.pos, def.color, e.boss ? 10 : 4); spawnRing({ x: e.pos.x, y: 0, z: e.pos.z }, e.boss ? 6 : 1.6, def.color, .45); if (e.boss) trauma = Math.min(1, trauma + .5); break; }
      case 'towerShot': { const fx = [...towerFx.values()].find(f => Math.hypot(f.grp.position.x - e.pos.x, f.grp.position.z - e.pos.z) < 1.6); if (fx) { fx.flash.material.opacity = .8; fx.flash.scale.setScalar(.6 + Math.random() * .4); fx.recoil = 1; } burst(e.pos, 0xff5a26, 6, 1.5, .4, .35, 1); break; }
      case 'splash': burst(e.pos, 0xff5a26, e.small ? 12 : 26, e.small ? 3.5 : 5.5, .6, .55, 6); burst(e.pos, 0xffc23d, e.small ? 5 : 10, 3, .4, .4, 3); spawnRing(e.pos, e.r, 0xff5a26, .5); trauma = Math.min(1, trauma + (e.small ? .08 : .14)); break;
      case 'cryo': spawnRing(e.pos, e.r, 0x7fd4ff, .6); burst(e.pos, 0x7fd4ff, 10, 2.5, .4, .5, .5); break;
      case 'chain': spawnBeam(e.pts, 0xfff0b0); e.pts.slice(1).forEach(p => burst(p, 0xffd23d, 5, 2.5, .35, .3, 3)); break;
      case 'place': spawnRing(e.pos, 2.6, BAL.defenders[e.kind].color, .55); burst(e.pos, 0xd9b088, 14, 3, .4, .5, 3); spawnFlash(e.pos, 2.6, 3.2, 2.6, 0xe6e2ea, .4); bake(); break;
      case 'upgrade': spawnFlash(e.pos, 2.7, 3.4, 2.7, 0xe6e2ea, .45); burst(e.pos, 0xffffff, 18, 3, .4, .6, -1); spawnRing(e.pos, 2.8, BAL.defenders[e.kind].color, .5); burst(e.pos, 0x8fe08a, 10, 2, .4, .6, -1); bake(); break;
      case 'tierUp': spawnFlash(e.pos, 3.2, 4.2, 3.2, 0xf0ecf4, .6); burst(e.pos, 0xffffff, 30, 4.5, .45, .8, -1); burst(e.pos, BAL.defenders[e.kind].color, 26, 5, .5, .8, -1); spawnRing(e.pos, 3.8, BAL.defenders[e.kind].color, .8); trauma = Math.min(1, trauma + .15); bake(); break;
      case 'salvage': spawnRing(e.pos, 2.4, 0xffc23d, .4); burst(e.pos, 0xffc23d, 12, 2.5, .4, .5, 2); bake(); break;
      case 'towerDown': burst(e.pos, 0xd9b088, 24, 5, .5, .6, 6); spawnDebris(e.pos, BAL.defenders[e.kind].color, 6); spawnRing(e.pos, 3, 0xff4444, .5); trauma = Math.min(1, trauma + .22); bake(); break;
      case 'towerHit': burst({ x: e.pos.x, y: (e.pos.y || 0) + 1.3, z: e.pos.z }, 0xffc23d, 4, 2, .3, .3, 4); break;
      case 'stomp': spawnRing(e.pos, e.r, 0xc050ff, .5); trauma = Math.min(1, trauma + .08); break;
      case 'coreHit': coreFlashT = .5; trauma = Math.min(1, trauma + .55); spawnRing({ x: CP.x, y: .3, z: CP.z }, 7, 0xff4444, .6); burst({ x: CP.x, y: 3.4, z: CP.z }, 0xff4444, 20, 4, .5, .5, 3); break;
      case 'playerDown': trauma = Math.min(1, trauma + .6); break;
      case 'respawn': spawnRing({ x: _spawn.x, y: 0, z: _spawn.z }, 2.6, 0xffb347, .6); break;
      case 'fell': trauma = Math.min(1, trauma + .4); break;
      case 'dash': trauma = Math.min(1, trauma + .06); break;
      case 'land': burst(e.pos, 0xa89880, 8, 1.8, .35, .35, 2); landDip = .12; break;
      case 'jump': burst({ x: camera.position.x, y: camera.position.y - 1.5, z: camera.position.z }, 0xa89880, 4, 1.2, .3, .3, 2); break;
      case 'spawn': gatePulse[e.gate] = 1; spawnRing(e.pos, 2.4, currentLevel.palette.lane, .5); if (e.boss) trauma = Math.min(1, trauma + .3); break;
      case 'brood': burst(e.pos, 0xc050ff, 8, 2.5, .35, .4, 3); break;
      case 'victory': for (let i = 0; i < 8; i++) fireworks.push({ t: i * .3, pos: { x: CP.x + (Math.random() - .5) * 20, y: 6 + Math.random() * 6, z: CP.z + (Math.random() - .5) * 20 }, color: [0xffc23d, 0xffb347, 0x9ccb5a, 0x7fd4ff][i % 4] }); break;
      case 'defeat': burst({ x: CP.x, y: 3.4, z: CP.z }, 0xff4444, 70, 8, .7, 1, 4); spawnRing({ x: CP.x, y: .3, z: CP.z }, 12, 0xff4444, 1); trauma = 1; break;
    }
  }
  function updateCamera(sim, alpha, dt, mode) {
    const p = sim.player, P = BAL.player; _spawn = sim.spawn; const C = sim.corePos;
    if (mode === 'title') { const R = Math.max(sim.bounds.w, sim.bounds.d) * .82, a = clock * .07; camera.position.set(C.x + Math.sin(a) * R, 8.5 + Math.sin(clock * .2) * 1.4, C.z + Math.cos(a) * R); camera.lookAt(C.x, 3, C.z); vm.visible = false; if (Math.abs(camera.fov - 62) > .05) { camera.fov = 62; camera.updateProjectionMatrix(); } return; }
    vm.visible = true;
    const x = lerp(p.px, p.x, alpha), z = lerp(p.pz, p.z, alpha), feet = lerp(p.pfeet, p.feet, alpha);
    camY += ((feet + (p.deadT > 0 ? .5 : P.eye)) - camY) * Math.min(1, dt * 14);
    landDip = Math.max(0, landDip - dt * .6); trauma = Math.max(0, trauma - dt * 1.7);
    const sh = trauma * trauma, bobY = p.grounded && p.moving && p.deadT <= 0 ? Math.sin(p.walkT * 17) * .028 * (1 - p.ads * .7) : 0;
    camera.position.set(x + (Math.random() - .5) * sh * .3, camY + bobY - landDip + (Math.random() - .5) * sh * .3, z + (Math.random() - .5) * sh * .3);
    camera.rotation.y = p.yaw + (Math.random() - .5) * sh * .05;
    camera.rotation.x = p.pitch + (Math.random() - .5) * sh * .05 + recoil * .012;
    const strafe = (p.vx * Math.cos(p.yaw) - p.vz * Math.sin(p.yaw)) / P.walk;
    camera.rotation.z = -strafe * .018 + (p.dashT > 0 ? .05 : 0) + (p.deadT > 0 ? .35 : 0) + (Math.random() - .5) * sh * .04;
    const WS = BAL.weaponShared, tf = baseFov * (1 - (1 - WS.adsZoom) * p.ads) + (p.dashT > 0 ? 6 : 0);
    if (Math.abs(camera.fov - tf) > .02) { camera.fov += (tf - camera.fov) * Math.min(1, dt * 12); camera.updateProjectionMatrix(); }
    recoil = Math.max(0, recoil - dt * 9);
    guns.forEach((g, i) => { g.visible = i === p.wIdx; });
    const gun = guns[p.wIdx], adsT = p.ads, hip = { x: .3, y: -.27, z: -.52 }, ads = { x: 0, y: -.16, z: -.36 }, build = sim.buildMode ? 1 : 0;
    vmSwayX += ((-vmSwayTarget.x) - vmSwayX) * Math.min(1, dt * 8); vmSwayY += ((-vmSwayTarget.y) - vmSwayY) * Math.min(1, dt * 8);
    vmSwayTarget.x *= Math.max(0, 1 - dt * 10); vmSwayTarget.y *= Math.max(0, 1 - dt * 10);
    const bobX = p.grounded && p.moving ? Math.sin(p.walkT * 8.5) * .011 * (1 - adsT * .85) : 0;
    const ws = p.weapons[p.wIdx], W = BAL.weapons[p.wIdx];
    gun.position.set(lerp(hip.x, ads.x, adsT) + bobX + vmSwayX * .02, lerp(hip.y, ads.y, adsT) + Math.abs(Math.sin(p.walkT * 17)) * .008 * (1 - adsT) - build * .14 + vmSwayY * .02, lerp(hip.z, ads.z, adsT) + recoil * .07);
    gun.rotation.x = recoil * .09 - build * .4 + (ws.reloading ? -Math.sin(Math.min(1, ws.reloadT / W.reload) * Math.PI) * .55 : 0);
    gun.rotation.y = (1 - adsT) * .04 + vmSwayX * .03; gun.rotation.z = p.dashT > 0 ? .1 : 0;
    muzzleT = Math.max(0, muzzleT - dt); muzzleFlash.material.opacity = muzzleT > 0 ? .8 : 0; muzzleFlash.scale.setScalar(.22 + Math.random() * .18); muzzleFlash.material.rotation = Math.random() * TAU;
    muzzleLight.intensity = Math.max(0, muzzleLight.intensity - dt * 240);
    if (p.deadT > 0) vm.visible = false;
  }
  let emberT = 0;
  function render(sim, alpha, dt, mode) {
    clock += dt; const c = coreRefs;
    if (c.crystal) {
      c.crystal.rotation.y = clock * .5; c.crystal.position.y = 3.4 + Math.sin(clock * 1.1) * .12;
      c.c2.rotation.y = -clock * .4; c.c3.rotation.y = clock * .35;
      c.ring.rotation.z = clock * .5; c.ring.rotation.x = Math.sin(clock * .3) * .5;
      c.dots.rotation.y -= dt * .25; c.dots.userData.mat.emissiveIntensity = .9 + Math.sin(clock * 2.2) * .3;
      coreFlashT = Math.max(0, coreFlashT - dt);
      const f = sim.core.hp / sim.core.max;
      c.mat.emissiveIntensity = 1.6 + Math.sin(clock * 2.2) * .35 + coreFlashT * 4;
      c.mat.emissive.set(coreFlashT > 0 ? 0xff2e2e : c.color);
      c.light.intensity = 100 + Math.sin(clock * 2.2) * 22 + coreFlashT * 200;
      c.glow.material.opacity = .26 + Math.sin(clock * 2.2) * .07 + coreFlashT * .4;
      const hb = Math.round(f * 40); if (hb !== c.hpLast) { c.hpLast = hb; updateCoreRing(f); }
    }
    torchSprites.forEach((fl, i) => { const f = .55 + Math.sin(clock * 9 + i * 2.1) * .12 + Math.sin(clock * 23 + i) * .08; fl.material.opacity = f; fl.scale.setScalar(.85 + Math.sin(clock * 11 + i) * .12); });
    torchLights.forEach((l, i) => { l.intensity = 40 + Math.sin(clock * 9 + i * 2.1) * 7 + Math.sin(clock * 23 + i) * 4; });
    emberT -= dt; if (emberT <= 0 && quality !== 'low') { emberT = .16; const tp = torchPos[(Math.random() * torchPos.length) | 0]; if (tp) spawnP(tp.x + (Math.random() - .5) * .25, 2.5, tp.z + (Math.random() - .5) * .25, (Math.random() - .5) * .3, 1 + Math.random(), (Math.random() - .5) * .3, 0xffa855, .26, .9, -.4); }
    for (let i = 0; i < gateU.length; i++) { gateU[i].uTime.value = clock; gatePulse[i] = Math.max(0, gatePulse[i] - dt * 1.5); const tgt = (sim.gatesActive[i] && sim.state === 'combat' ? .6 : .1) + gatePulse[i]; gateU[i].uActive.value += (tgt - gateU[i].uActive.value) * Math.min(1, dt * 5); }
    for (const tex of laneTexes) tex.offset.x -= dt * .45;
    if (waterMesh) waterMesh.material.opacity = .38 + Math.sin(clock * .8) * .06;
    if (quality !== 'low') { for (let i = 0; i < dustN; i++) { const b = dustBase[i]; dustPos[i * 3] = b.x + Math.sin(clock * .16 + b.ph) * 1.2; dustPos[i * 3 + 1] = b.y + Math.sin(clock * .3 + b.ph * 2) * .7; dustPos[i * 3 + 2] = b.z + Math.cos(clock * .13 + b.ph) * 1.2; } dustGeo.attributes.position.needsUpdate = true; }
    for (let i = fireworks.length - 1; i >= 0; i--) { fireworks[i].t -= dt; if (fireworks[i].t <= 0) { burst(fireworks[i].pos, fireworks[i].color, 34, 6, .5, .9, 3); fireworks.splice(i, 1); } }
    syncEntities(sim, alpha, dt); updateParticles(dt);
    for (const fx of flashes) if (fx.m.visible) { fx.t += dt; const k = fx.t / fx.dur; if (k >= 1) { fx.m.visible = false; continue; } fx.m.material.opacity = .42 * (1 - k); fx.m.scale.multiplyScalar(1 + dt * .6); }
    for (const fx of rings) if (fx.m.visible) { fx.t += dt; const k = fx.t / fx.dur; if (k >= 1) { fx.m.visible = false; continue; } fx.m.scale.setScalar(.3 + fx.r * k); fx.m.material.opacity = .8 * (1 - k); }
    for (const fx of tracers) if (fx.m.visible) { fx.t -= dt; fx.m.material.opacity = Math.max(0, fx.t / .07) * .8; if (fx.t <= 0) fx.m.visible = false; }
    for (const fx of beams) if (fx.m.visible) { fx.t -= dt; fx.m.material.opacity = Math.max(0, fx.t / .13); if (fx.t <= 0) fx.m.visible = false; }
    for (const fx of nums) if (fx.sp.visible) { fx.t -= dt; if (fx.t <= 0) { fx.sp.visible = false; continue; } fx.sp.position.y += fx.vy * dt; fx.vy *= 1 - dt * 2; fx.sp.material.opacity = Math.min(1, fx.t / .3); }
    for (const fx of debris) if (fx.m.visible) { fx.t -= dt; if (fx.t <= 0) { fx.m.visible = false; continue; } fx.vy -= 12 * dt; fx.m.position.x += fx.vx * dt; fx.m.position.y += fx.vy * dt; fx.m.position.z += fx.vz * dt; if (fx.m.position.y < .08) { fx.m.position.y = .08; fx.vy *= -.4; fx.vx *= .7; fx.vz *= .7; } fx.m.rotation.x += fx.rx * dt; fx.m.rotation.z += fx.rz * dt; fx.m.scale.setScalar(Math.min(1, fx.t / .3)); }
    updateCamera(sim, alpha, dt, mode);
    if (useBloom && composer) composer.render(); else renderer.render(scene, camera);
  }
  function resize() { const w = innerWidth, h = innerHeight, pr = quality === 'low' ? 1 : quality === 'medium' ? Math.min(devicePixelRatio || 1, 1.5) : Math.min(devicePixelRatio || 1, 2); renderer.setPixelRatio(pr); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); pMat.uniforms.uPR.value = pr; if (composer) { composer.setPixelRatio(pr); composer.setSize(w, h); } }
  function setupComposer() { if (composer) { composer.dispose?.(); composer = null; } if (useBloom) { composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, camera)); composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), .32, .45, .86)); composer.addPass(new OutputPass()); } }
  function setQuality(q) { quality = q; useBloom = q !== 'low'; renderer.shadowMap.enabled = q !== 'low'; scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); dust.visible = q !== 'low'; setupComposer(); resize(); bake(); }
  function reset() {
    for (const [, fx] of enemyFx) { scene.remove(fx.root); fx.mat.dispose(); } enemyFx.clear();
    for (const [, fx] of towerFx) scene.remove(fx.grp); towerFx.clear();
    for (const [, fx] of projFx) { scene.remove(fx.m); fx.m.material.dispose(); } projFx.clear();
    for (let i = 0; i < PMAX; i++) pLife[i] = 0;
    for (const fx of rings) fx.m.visible = false; for (const fx of tracers) fx.m.visible = false; for (const fx of beams) fx.m.visible = false;
    for (const fx of nums) fx.sp.visible = false; for (const fx of debris) fx.m.visible = false; for (const fx of flashes) fx.m.visible = false;
    focusMark.visible = false; rangeRing.visible = rangeFill.visible = false;
    fireworks.length = 0; trauma = 0; coreFlashT = 0; camY = BAL.player.eye; recoil = 0; if (coreRefs.core) coreRefs.hpLast = -1; bake();
  }
  buildWorld(currentLevel); setupComposer(); resize(); bake();
  return { render, event, reset, resize, setQuality, setLevel: buildWorld, setFov(f) { baseFov = f; }, addSway(x, y) { vmSwayTarget.x = clamp(vmSwayTarget.x + x * 2.4, -1, 1); vmSwayTarget.y = clamp(vmSwayTarget.y + y * 2.4, -1, 1); }, shake(v) { trauma = Math.min(1, trauma + v); }, renderer };
}
