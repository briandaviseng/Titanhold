// TITANHOLD — cavern renderer. Ground structures are carved, layered stone
// built from the same authored layout the simulation collides against.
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
function cv(size, draw, rep) { const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
function cvData(size, draw, rep) { const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size); const t = new THREE.CanvasTexture(c); t.anisotropy = 4; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
const NOISE = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const d = g.createImageData(64, 64); for (let i = 0; i < 4096; i++) { const v = 90 + Math.random() * 165; d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v; d.data[i * 4 + 3] = 255; } g.putImageData(d, 0, 0); return c; })();
function mottle(g, s, alpha, op = 'overlay') { g.save(); g.globalAlpha = alpha; g.globalCompositeOperation = op; g.drawImage(NOISE, 0, 0, s, s); g.restore(); }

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

  const glowTex = cv(64, (g, s) => { const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.35, 'rgba(255,255,255,.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s); });
  const blobTex = cv(64, (g, s) => { const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); gr.addColorStop(0, 'rgba(0,0,0,.65)'); gr.addColorStop(.7, 'rgba(0,0,0,.26)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s); });
  const chevTex = cv(64, (g, s) => { g.clearRect(0, 0, s, s); g.strokeStyle = '#ffe0a0'; g.lineWidth = 7; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(14, 40); g.lineTo(32, 20); g.lineTo(50, 40); g.stroke(); g.globalAlpha = .5; g.beginPath(); g.moveTo(14, 52); g.lineTo(32, 32); g.lineTo(50, 52); g.stroke(); });
  const sprite = (color, scale, op = 1) => { const m = new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false }); const sp = new THREE.Sprite(m); sp.scale.setScalar(scale); return sp; };

  scene.add(new THREE.AmbientLight(0x5a4c58, .55));
  const hemi = new THREE.HemisphereLight(0x9c8aa4, 0x6a5040, 1.0); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffd6a8, 2.0); key.position.set(24, 42, -18); key.castShadow = true;
  key.shadow.mapSize.set(1536, 1536); key.shadow.camera.left = -44; key.shadow.camera.right = 44; key.shadow.camera.top = 44; key.shadow.camera.bottom = -44;
  key.shadow.camera.near = 5; key.shadow.camera.far = 130; key.shadow.bias = -.0007; scene.add(key); scene.add(key.target);
  const fill = new THREE.DirectionalLight(0x9fc4e8, .62); fill.position.set(-26, 20, 26); scene.add(fill);
  const rim = new THREE.DirectionalLight(0xff9a5a, .5); rim.position.set(0, 12, -34); scene.add(rim);
  const torchLights = []; for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffa855, 0, 28, 2); scene.add(l); torchLights.push(l); }
  const skyU = { uTop: { value: new THREE.Color(.09, .07, .1) }, uHor: { value: new THREE.Color(.3, .21, .17) } };
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(280, 20, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec3 vP;uniform vec3 uTop,uHor;void main(){float h=normalize(vP).y;vec3 c=mix(uHor,uTop,smoothstep(-.15,.55,h));gl_FragColor=vec4(c,1.);}' })));
  const dustN = 180, dustGeo = new THREE.BufferGeometry(), dustPos = new Float32Array(dustN * 3), dustBase = [];
  for (let i = 0; i < dustN; i++) { const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * 24, x = Math.sin(a) * r, y = Math.random() * 8 + .4, z = Math.cos(a) * r; dustPos[i * 3] = x; dustPos[i * 3 + 1] = y; dustPos[i * 3 + 2] = z; dustBase.push({ x, y, z, ph: Math.random() * TAU }); }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xffcf9a, size: .055, transparent: true, opacity: .3, blending: THREE.AdditiveBlending, depthWrite: false }));
  scene.add(dust);
  const bake = () => { renderer.shadowMap.needsUpdate = true; };

  const PMAX = 1000, pGeo = new THREE.BufferGeometry();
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
  const rings = [], ringGeo = new THREE.RingGeometry(.88, 1, 40);
  for (let i = 0; i < 14; i++) { const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); rings.push({ m, t: 0, dur: 0, r: 1 }); }
  function spawnRing(pos, r, color, dur = .5, y = .06) { const fx = rings.find(f => !f.m.visible) || rings[0]; fx.m.visible = true; fx.t = 0; fx.dur = dur; fx.r = r; fx.m.position.set(pos.x, (pos.y || 0) + y, pos.z); fx.m.material.color.set(color); }
  const flashes = [], flashGeo = new THREE.BoxGeometry(1, 1, 1);
  for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(flashGeo, new THREE.MeshBasicMaterial({ color: 0xe6e2ea, transparent: true, opacity: 0, depthWrite: false })); m.visible = false; scene.add(m); flashes.push({ m, t: 0, dur: .45 }); }
  function spawnFlash(pos, sx, sy, sz, color, dur = .45) { const fx = flashes.find(f => !f.m.visible) || flashes[0]; fx.m.visible = true; fx.t = 0; fx.dur = dur; fx.m.position.set(pos.x, pos.y + sy * .5, pos.z); fx.m.scale.set(sx, sy, sz); fx.m.material.color.set(color); fx.m.material.opacity = .42; }
  const tracers = [], tracerGeo = new THREE.BoxGeometry(1, 1, 1);
  for (let i = 0; i < 20; i++) { const m = new THREE.Mesh(tracerGeo, new THREE.MeshBasicMaterial({ color: 0xffc23d, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); m.visible = false; scene.add(m); tracers.push({ m, t: 0 }); }
  function spawnTracer(a, b, color) { const fx = tracers.find(f => !f.m.visible) || tracers[0]; const len = a.distanceTo(b); if (len < .1) return; fx.m.visible = true; fx.t = .07; fx.m.position.copy(a).add(b).multiplyScalar(.5); fx.m.scale.set(.025, .025, len); fx.m.lookAt(b); fx.m.material.color.set(color); fx.m.material.opacity = .8; }
  const beams = [];
  for (let i = 0; i < 10; i++) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(60 * 3), 3)); const m = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); m.visible = false; m.frustumCulled = false; scene.add(m); beams.push({ m, t: 0 }); }
  function spawnBeam(pts, color) { const fx = beams.find(f => !f.m.visible) || beams[0]; const arr = fx.m.geometry.attributes.position.array; let n = 0; for (let i = 0; i < pts.length - 1 && n < 58; i++) { const a = pts[i], b = pts[i + 1]; for (let k = 0; k < 4 && n < 59; k++) { const t = k / 4, j = k === 0 ? 0 : .4; arr[n * 3] = lerp(a.x, b.x, t) + (Math.random() - .5) * j; arr[n * 3 + 1] = lerp(a.y, b.y, t) + (Math.random() - .5) * j; arr[n * 3 + 2] = lerp(a.z, b.z, t) + (Math.random() - .5) * j; n++; } } const lp = pts[pts.length - 1]; arr[n * 3] = lp.x; arr[n * 3 + 1] = lp.y; arr[n * 3 + 2] = lp.z; n++; fx.m.geometry.setDrawRange(0, n); fx.m.geometry.attributes.position.needsUpdate = true; fx.m.material.color.set(color); fx.m.material.opacity = .9; fx.m.visible = true; fx.t = .13; }
  const nums = [];
  for (let i = 0; i < 20; i++) { const c = document.createElement('canvas'); c.width = 128; c.height = 64; const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, depthTest: false })); sp.scale.set(1.15, .575, 1); sp.visible = false; sp.renderOrder = 30; scene.add(sp); nums.push({ sp, c, tex, t: 0, vy: 0 }); }
  function spawnNum(pos, text, color, big) { const fx = nums.find(f => !f.sp.visible) || nums[0]; const g = fx.c.getContext('2d'); g.clearRect(0, 0, 128, 64); g.font = `800 ${big ? 46 : 38}px "Alegreya Sans",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 7; g.strokeStyle = 'rgba(14,9,14,.9)'; g.strokeText(text, 64, 32); g.fillStyle = color; g.fillText(text, 64, 32); fx.tex.needsUpdate = true; fx.sp.position.set(pos.x + (Math.random() - .5) * .5, pos.y + .4, pos.z + (Math.random() - .5) * .5); fx.sp.visible = true; fx.t = .75; fx.vy = 1.4; fx.sp.material.opacity = 1; fx.sp.scale.set(big ? 1.5 : 1.1, big ? .75 : .55, 1); }
  const debris = [], debGeo = new THREE.BoxGeometry(.15, .15, .15);
  for (let i = 0; i < 18; i++) { const m = new THREE.Mesh(debGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .85 })); m.visible = false; scene.add(m); debris.push({ m, t: 0, vx: 0, vy: 0, vz: 0, rx: 0, rz: 0 }); }
  function spawnDebris(pos, color, n) { for (let i = 0; i < n; i++) { const fx = debris.find(f => !f.m.visible) || debris[0]; fx.m.visible = true; fx.t = .9; fx.m.position.set(pos.x, pos.y + .4, pos.z); fx.m.material.color.set(color); fx.m.scale.setScalar(.7 + Math.random() * 1.1); const a = Math.random() * TAU, sp = 2 + Math.random() * 3.5; fx.vx = Math.cos(a) * sp; fx.vz = Math.sin(a) * sp; fx.vy = 3 + Math.random() * 3; fx.rx = (Math.random() - .5) * 12; fx.rz = (Math.random() - .5) * 12; } }
  const muzzleLight = new THREE.PointLight(0xffc23d, 0, 10, 2); scene.add(muzzleLight);
  let coreFlashT = 0; const fireworks = [];

  const SPH = new THREE.SphereGeometry(1, 14, 10);
  const SPH_LO = new THREE.SphereGeometry(1, 10, 7);
  const CONE = new THREE.ConeGeometry(1, 1, 8);
  const OCTA = new THREE.OctahedronGeometry(1, 0);
  const BOX = new THREE.BoxGeometry(1, 1, 1);
  const CYL = new THREE.CylinderGeometry(1, 1, 1, 10);
  const CYL12 = new THREE.CylinderGeometry(1, 1, 1, 12);
  function tube(pts, r, mat, tub = 14, rad = 7) { const c = new THREE.CatmullRomCurve3(pts.map(p => V3(...p))); const m = new THREE.Mesh(new THREE.TubeGeometry(c, tub, r, rad, false), mat); m.castShadow = true; return m; }
  function lathe(profile, mat, seg = 14) { const m = new THREE.Mesh(new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(p[0], p[1])), seg), mat); m.castShadow = true; return m; }
  function membrane(mat, span) { const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.quadraticCurveTo(span * .4, span * .34, span, span * .2); sh.quadraticCurveTo(span * .74, -span * .05, span * .64, -span * .32); sh.quadraticCurveTo(span * .42, -span * .16, span * .3, -span * .42); sh.quadraticCurveTo(span * .16, -span * .2, 0, -span * .12); sh.lineTo(0, 0); return new THREE.Mesh(new THREE.ShapeGeometry(sh, 8), mat); }
  function craggy(w, h, d, amp, seg = 4) { const g = new THREE.BoxGeometry(w, h, d, seg, Math.max(2, Math.round(seg * h / w)), 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = vnoise(x * .6 + 11, y * .6 + z * .5 + 7) - .5; p.setX(i, x + n * amp); p.setY(i, y + n * amp * .5); p.setZ(i, z + n * amp); } g.computeVertexNormals(); return g; }
  function boulder(r, seed) { const g = new THREE.SphereGeometry(r, 11, 8), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = vnoise(x * 1.7 + seed, z * 1.7 + y + seed) - .5, k = 1 + n * .48; p.setX(i, x * k); p.setY(i, y * k * .78); p.setZ(i, z * k); } g.computeVertexNormals(); return g; }
  function rampGeo() { const A = [0, 0, -.5], B = [0, 0, .5], C = [1, 0, .5], D = [1, 0, -.5], E = [1, 1, -.5], F = [1, 1, .5]; const tris = [A, B, F, A, F, E, D, E, F, D, F, C, A, E, D, B, C, F, A, D, C, A, C, B]; const pos = new Float32Array(tris.length * 3); tris.forEach((v, i) => { pos[i * 3] = v[0]; pos[i * 3 + 1] = v[1]; pos[i * 3 + 2] = v[2]; }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.computeVertexNormals(); return g; }
  const RAMP = rampGeo();

  let LIB = null;
  const rockCache = new Map();
  function rockTex(hex, mossy) {
    const key = hex + '|' + (mossy ? 1 : 0);
    if (rockCache.has(key)) return rockCache.get(key);
    const base = '#' + hex.toString(16).padStart(6, '0');
    const map = cv(256, (g, s) => {
      g.fillStyle = base; g.fillRect(0, 0, s, s); mottle(g, s, .3);
      const rows = 6, cols = 4;
      for (let r = 0; r < rows; r++) { const off = (r % 2) * .5;
        for (let c = -1; c < cols; c++) { const x = (c + off) * (s / cols), y = r * (s / rows), w = s / cols, h = s / rows;
          g.strokeStyle = 'rgba(24,18,22,.5)'; g.lineWidth = 4; g.strokeRect(x + 2, y + 2, w - 4, h - 4);
          g.strokeStyle = 'rgba(255,238,214,.12)'; g.lineWidth = 1.6; g.strokeRect(x + 5, y + 5, w - 10, h - 10);
          if (hash(c, r) < .34) { g.strokeStyle = 'rgba(20,14,18,.4)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x + w * .3, y + h * .2); g.lineTo(x + w * .52, y + h * .56); g.lineTo(x + w * .42, y + h * .88); g.stroke(); } } }
      for (let i = 0; i < 150; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,240,220'},${Math.random() * .16})`; g.fillRect(Math.random() * s, Math.random() * s, 2, 2); }
      if (mossy) for (let i = 0; i < 26; i++) { const x = Math.random() * s, y = Math.random() * s, r = 6 + Math.random() * 20; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(126,168,84,.34)'); gr.addColorStop(1, 'rgba(126,168,84,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
    }, true);
    const bump = cvData(256, (g, s) => { g.fillStyle = '#808080'; g.fillRect(0, 0, s, s); mottle(g, s, .55, 'source-over'); const rows = 6, cols = 4; g.strokeStyle = '#2c2c2c'; g.lineWidth = 5; for (let r = 0; r < rows; r++) { const off = (r % 2) * .5; for (let c = -1; c < cols; c++) g.strokeRect((c + off) * (s / cols) + 2, r * (s / rows) + 2, s / cols - 4, s / rows - 4); } }, true);
    const out = { map, bump }; rockCache.set(key, out); return out;
  }
  function ensureLib() {
    if (LIB) return LIB;
    const scaleMap = cv(256, (g, s) => { g.fillStyle = '#6d6338'; g.fillRect(0, 0, s, s); const rows = 12, cols = 9, w = s / cols, h = s / rows; for (let r = 0; r < rows; r++) for (let c = -1; c < cols + 1; c++) { const x = (c + (r % 2) * .5) * w, y = r * h, tone = 60 + hash(c, r) * 46; g.fillStyle = `rgb(${tone + 52},${tone + 44},${tone * .55 + 20})`; g.beginPath(); g.ellipse(x + w / 2, y + h * .9, w * .52, h * .82, 0, Math.PI, 0); g.fill(); g.strokeStyle = 'rgba(28,24,12,.55)'; g.lineWidth = 1.6; g.stroke(); g.strokeStyle = 'rgba(255,226,150,.2)'; g.lineWidth = 1.1; g.beginPath(); g.ellipse(x + w / 2, y + h * .78, w * .34, h * .5, 0, Math.PI, 0); g.stroke(); } mottle(g, s, .12); }, true);
    const scaleEmis = cvData(256, (g, s) => { g.fillStyle = '#000'; g.fillRect(0, 0, s, s); g.strokeStyle = '#ffd23d'; g.lineWidth = 2; g.globalAlpha = .5; for (let i = 0; i < 14; i++) { let x = Math.random() * s, y = Math.random() * s; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (Math.random() - .5) * 44; y += 16 + Math.random() * 20; g.lineTo(x, y); } g.stroke(); } }, true);
    const scaleBump = cvData(256, (g, s) => { g.fillStyle = '#707070'; g.fillRect(0, 0, s, s); const rows = 12, cols = 9, w = s / cols, h = s / rows; for (let r = 0; r < rows; r++) for (let c = -1; c < cols + 1; c++) { const x = (c + (r % 2) * .5) * w, y = r * h; const gr = g.createRadialGradient(x + w / 2, y + h * .7, 1, x + w / 2, y + h * .7, w * .6); gr.addColorStop(0, '#e8e8e8'); gr.addColorStop(1, '#4a4a4a'); g.fillStyle = gr; g.beginPath(); g.ellipse(x + w / 2, y + h * .9, w * .52, h * .82, 0, Math.PI, 0); g.fill(); } }, true);
    const iceMap = cv(256, (g, s) => { g.fillStyle = '#93aebd'; g.fillRect(0, 0, s, s); for (let i = 0; i < 26; i++) { const x = Math.random() * s, y = Math.random() * s, r = 16 + Math.random() * 40; g.beginPath(); const n = 5 + ((Math.random() * 3) | 0); for (let k = 0; k < n; k++) { const a = k / n * TAU, rr = r * (.6 + Math.random() * .5), px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr; k ? g.lineTo(px, py) : g.moveTo(px, py); } g.closePath(); const t = 130 + Math.random() * 70; g.fillStyle = `rgba(${t},${t + 22},${t + 36},.5)`; g.fill(); g.strokeStyle = 'rgba(226,246,255,.5)'; g.lineWidth = 1.6; g.stroke(); } g.strokeStyle = 'rgba(40,66,84,.45)'; g.lineWidth = 2.4; for (let i = 0; i < 16; i++) { let x = Math.random() * s, y = Math.random() * s; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 3; k++) { x += (Math.random() - .5) * 60; y += (Math.random() - .5) * 60; g.lineTo(x, y); } g.stroke(); } mottle(g, s, .14); }, true);
    const iceEmis = cvData(256, (g, s) => { g.fillStyle = '#000'; g.fillRect(0, 0, s, s); g.strokeStyle = '#7fd4ff'; g.lineWidth = 2.6; g.globalAlpha = .75; for (let i = 0; i < 16; i++) { let x = Math.random() * s, y = Math.random() * s; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 3; k++) { x += (Math.random() - .5) * 70; y += (Math.random() - .5) * 70; g.lineTo(x, y); } g.stroke(); } }, true);
    const hideMap = cv(256, (g, s) => { g.fillStyle = '#4e2c26'; g.fillRect(0, 0, s, s); for (let i = 0; i < 340; i++) { const x = Math.random() * s, y = Math.random() * s, r = 2 + Math.random() * 5, t = 40 + Math.random() * 60; g.fillStyle = `rgba(${t + 40},${t * .6 + 18},${t * .5 + 12},.5)`; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.strokeStyle = 'rgba(20,10,8,.3)'; g.lineWidth = .9; g.stroke(); } g.strokeStyle = 'rgba(24,12,10,.5)'; g.lineWidth = 3; for (let i = 0; i < 12; i++) { let x = Math.random() * s, y = Math.random() * s; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (Math.random() - .5) * 56; y += (Math.random() - .5) * 56; g.lineTo(x, y); } g.stroke(); } }, true);
    const hideEmis = cvData(256, (g, s) => { g.fillStyle = '#000'; g.fillRect(0, 0, s, s); for (let i = 0; i < 13; i++) { let x = Math.random() * s, y = Math.random() * s; g.strokeStyle = '#ff6a26'; g.lineWidth = 4; g.beginPath(); g.moveTo(x, y); const pts = [[x, y]]; for (let k = 0; k < 4; k++) { x += (Math.random() - .5) * 62; y += (Math.random() - .5) * 62; g.lineTo(x, y); pts.push([x, y]); } g.stroke(); g.strokeStyle = '#ffd08a'; g.lineWidth = 1.6; g.beginPath(); pts.forEach((p, k) => k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); } }, true);
    const hideBump = cvData(256, (g, s) => { g.fillStyle = '#7a7a7a'; g.fillRect(0, 0, s, s); for (let i = 0; i < 340; i++) { const x = Math.random() * s, y = Math.random() * s, r = 2 + Math.random() * 5; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, '#d8d8d8'); gr.addColorStop(1, 'rgba(70,70,70,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); } }, true);
    const furMap = cv(256, (g, s) => { g.fillStyle = '#6a5a48'; g.fillRect(0, 0, s, s); for (let i = 0; i < 900; i++) { const x = Math.random() * s, y = Math.random() * s, l = 4 + Math.random() * 9, a = -1.2 + Math.random() * .5; g.strokeStyle = `rgba(${120 + Math.random() * 90},${100 + Math.random() * 70},${74 + Math.random() * 50},.35)`; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); } mottle(g, s, .16); }, true);
    const chitinMap = cv(256, (g, s) => { g.fillStyle = '#3a2c40'; g.fillRect(0, 0, s, s); for (let r = 0; r < 8; r++) for (let c = 0; c < 6; c++) { const x = c * (s / 6), y = r * (s / 8), w = s / 6, h = s / 8; const gr = g.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, 'rgba(150,120,170,.35)'); gr.addColorStop(1, 'rgba(30,20,36,.5)'); g.fillStyle = gr; g.beginPath(); g.ellipse(x + w / 2, y + h / 2, w * .52, h * .48, 0, 0, TAU); g.fill(); g.strokeStyle = 'rgba(16,10,20,.6)'; g.lineWidth = 1.6; g.stroke(); } mottle(g, s, .12); }, true);
    const leatherMap = cv(128, (g, s) => { g.fillStyle = '#4a3628'; g.fillRect(0, 0, s, s); for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${70 + Math.random() * 60},${50 + Math.random() * 40},${34 + Math.random() * 26},.4)`; g.fillRect(Math.random() * s, Math.random() * s, 3, 2); } g.strokeStyle = 'rgba(24,16,10,.4)'; g.lineWidth = 1.4; for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(0, i * (s / 8)); g.lineTo(s, i * (s / 8) + 3); g.stroke(); } }, true);
    const woodMap = cv(128, (g, s) => { g.fillStyle = '#6b4a2c'; g.fillRect(0, 0, s, s); for (let i = 0; i < 26; i++) { g.strokeStyle = `rgba(${40 + Math.random() * 70},${26 + Math.random() * 44},${14 + Math.random() * 26},.5)`; g.lineWidth = 1 + Math.random() * 2.4; g.beginPath(); g.moveTo(0, i * (s / 26)); g.bezierCurveTo(s * .3, i * (s / 26) + 4, s * .6, i * (s / 26) - 4, s, i * (s / 26) + 2); g.stroke(); } }, true);
    const keratinMap = cv(96, (g, s) => { g.fillStyle = '#2e2622'; g.fillRect(0, 0, s, s); for (let i = 0; i < 18; i++) { g.strokeStyle = `rgba(${120 + Math.random() * 60},${100 + Math.random() * 50},${80 + Math.random() * 40},.3)`; g.lineWidth = 2; g.beginPath(); g.moveTo(0, i * (s / 18)); g.lineTo(s, i * (s / 18) + 3); g.stroke(); } }, true);
    const bellyMap = cv(128, (g, s) => { g.fillStyle = '#c2a862'; g.fillRect(0, 0, s, s); for (let i = 0; i < 12; i++) { const y = i * (s / 12); g.fillStyle = i % 2 ? '#d4bb78' : '#b09653'; g.fillRect(0, y + 2, s, s / 12 - 4); g.strokeStyle = 'rgba(60,46,20,.45)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(0, y); g.lineTo(s, y); g.stroke(); } }, true);
    const membMap = cv(128, (g, s) => { g.fillStyle = '#7a3a2c'; g.fillRect(0, 0, s, s); for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(${100 + Math.random() * 60},${40 + Math.random() * 30},${30 + Math.random() * 20},.4)`; g.fillRect(Math.random() * s, Math.random() * s, 3, 3); } g.strokeStyle = 'rgba(40,16,12,.65)'; g.lineWidth = 2.4; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(0, s * .5); g.quadraticCurveTo(s * .5, s * (i / 6), s, s * (i / 6)); g.stroke(); } }, true);
    const std = (color, rough = .9, metal = .05, emissive = 0, ei = 1) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive, emissiveIntensity: ei });
    LIB = {
      scale: new THREE.MeshStandardMaterial({ map: scaleMap, bumpMap: scaleBump, bumpScale: .04, emissive: 0xffd23d, emissiveMap: scaleEmis, emissiveIntensity: .8, roughness: .58, metalness: .22 }),
      belly: new THREE.MeshStandardMaterial({ map: bellyMap, roughness: .55, metalness: .1 }),
      ice: new THREE.MeshStandardMaterial({ map: iceMap, emissive: 0x7fd4ff, emissiveMap: iceEmis, emissiveIntensity: .75, roughness: .32, metalness: .12 }),
      hide: new THREE.MeshStandardMaterial({ map: hideMap, bumpMap: hideBump, bumpScale: .04, emissive: 0xff5a26, emissiveMap: hideEmis, emissiveIntensity: 1.1, roughness: .62, metalness: .08 }),
      membrane: new THREE.MeshStandardMaterial({ map: membMap, roughness: .7, side: THREE.DoubleSide, emissive: 0xff3a10, emissiveIntensity: .2 }),
      keratin: new THREE.MeshStandardMaterial({ map: keratinMap, roughness: .45, metalness: .18 }),
      stone: std(0x6a5c62, .88, .06),
      fur: new THREE.MeshStandardMaterial({ map: furMap, roughness: .88, metalness: .02 }),
      chitin: new THREE.MeshStandardMaterial({ map: chitinMap, roughness: .42, metalness: .22 }),
      leather: new THREE.MeshStandardMaterial({ map: leatherMap, roughness: .78, metalness: .06 }),
      wood: new THREE.MeshStandardMaterial({ map: woodMap, roughness: .62, metalness: .06 }),
      iron: std(0x70707e, .34, .82),
      brass: std(0xb98b3c, .32, .85),
      glove: std(0x53402f, .72, .08),
      cloth: std(0x4a4038, .92, .02),
      moss: std(0x5c7a3e, .95, .02),
      coal: std(0x2a1408, .8, .1, 0xff6a20, 1.4),
    };
    return LIB;
  }
  const gemMat = c => new THREE.MeshStandardMaterial({ color: 0x1a1420, roughness: .16, metalness: .35, emissive: c, emissiveIntensity: 1.5, flatShading: true });
  const fleshMat = (c, e) => new THREE.MeshStandardMaterial({ color: c, roughness: .7, metalness: .04, emissive: e, emissiveIntensity: .16 });

  const worldRoot = new THREE.Group(); scene.add(worldRoot);
  const worldCache = new Map();
  let cur = null, currentLevel = BAL.levels[0];
  let padRims = [], laneTexes = [], gateU = [], gatePulse = [], torchSprites = [], torchPos = [], waterMesh = null, coreRefs = {};
  function dottedRing(radius, color, count, y) { const grp = new THREE.Group(); const mat = new THREE.MeshStandardMaterial({ color: 0x241c28, roughness: .4, emissive: color, emissiveIntensity: .9 }); const geo = new THREE.BoxGeometry(.1, .06, .1); for (let i = 0; i < count; i++) { const a = i / count * TAU; const m = new THREE.Mesh(geo, mat); m.position.set(Math.sin(a) * radius, y, Math.cos(a) * radius); m.rotation.y = a; grp.add(m); } grp.userData.mat = mat; return grp; }

  function buildLevelWorld(level) {
    const L = ensureLib();
    const group = new THREE.Group(), disp = [];
    const track = (...o) => { disp.push(...o); return o[0]; };
    const A = level.arena, P = level.palette, env = level.env, PR = level.props, C = A.core, W = A.w, D = A.d;
    const rt = rockTex(P.floor, !!env.mushrooms), wt = rockTex(P.wall, false);
    const floorMap = track(rt.map.clone()), floorBump = track(rt.bump.clone());
    floorMap.needsUpdate = floorBump.needsUpdate = true;
    floorMap.repeat.set(W / 3.2, D / 3.2); floorBump.repeat.copy(floorMap.repeat);
    const wallMap = track(wt.map.clone()), wallBump = track(wt.bump.clone());
    wallMap.needsUpdate = wallBump.needsUpdate = true;
    wallMap.repeat.set(3, 1.2); wallBump.repeat.copy(wallMap.repeat);
    const carveMap = track(wt.map.clone()), carveBump = track(wt.bump.clone());
    carveMap.needsUpdate = carveBump.needsUpdate = true;
    carveMap.repeat.set(1.4, 1.4); carveBump.repeat.copy(carveMap.repeat);
    const floorMat = track(new THREE.MeshStandardMaterial({ map: floorMap, bumpMap: floorBump, bumpScale: .06, roughness: .93, metalness: .05 }));
    const wallMat = track(new THREE.MeshStandardMaterial({ map: wallMap, bumpMap: wallBump, bumpScale: .08, roughness: .95, metalness: .04 }));
    const rockMat = track(new THREE.MeshStandardMaterial({ map: carveMap, bumpMap: carveBump, bumpScale: .07, color: new THREE.Color(P.wall).multiplyScalar(1.15), roughness: .92, metalness: .04 }));
    const lightMat = track(new THREE.MeshStandardMaterial({ map: carveMap, bumpMap: carveBump, bumpScale: .05, color: 0xc3b6b0, roughness: .86 }));
    const darkMat = track(new THREE.MeshStandardMaterial({ map: carveMap, bumpMap: carveBump, bumpScale: .06, color: new THREE.Color(P.wall).multiplyScalar(.62), roughness: .95 }));
    const trim = track(new THREE.MeshStandardMaterial({ color: 0x2a2028, roughness: .6, metalness: .2, emissive: P.accent, emissiveIntensity: .7 }));
    const add = m => { group.add(m); return m; };
    const mesh = (geo, mat, x, y, z, cast = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; group.add(m); return m; };
    const refs = { padRims: [], laneTexes: [], gateU: [], gatePulse: [], torchSprites: [], torchPos: [], waterMesh: null, coreRefs: {} };

    // ---- floor + ceiling ----
    if (!env.void) {
      const fg = track(new THREE.PlaneGeometry(W * 2, D * 2, 22, 30)), fp = fg.attributes.position;
      for (let i = 0; i < fp.count; i++) fp.setZ(i, (vnoise(fp.getX(i) * .25 + 5, fp.getY(i) * .25 + 9) - .5) * .2);
      fg.computeVertexNormals();
      const floor = add(new THREE.Mesh(fg, floorMat)); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
      const cg = track(new THREE.PlaneGeometry(W * 2.1, D * 2.1, 16, 20)), cp = cg.attributes.position;
      for (let i = 0; i < cp.count; i++) cp.setZ(i, (vnoise(cp.getX(i) * .2 + 3, cp.getY(i) * .2 + 2) - .5) * 2.2);
      cg.computeVertexNormals();
      const ceil = add(new THREE.Mesh(cg, darkMat)); ceil.rotation.x = Math.PI / 2; ceil.position.y = 12.5;
      const wallH = 7.5;
      const edges = [{ ax: 'x', fix: -W, from: -D, to: D }, { ax: 'x', fix: W, from: -D, to: D }, { ax: 'z', fix: -D, from: -W, to: W }, { ax: 'z', fix: D, from: -W, to: W }];
      for (const e of edges) {
        const len = e.to - e.from, segs = Math.max(3, Math.round(len / 6));
        for (let i = 0; i < segs; i++) {
          const t0 = e.from + len * i / segs, t1 = e.from + len * (i + 1) / segs, mid = (t0 + t1) / 2, sl = t1 - t0;
          const gx = e.ax === 'x' ? e.fix : mid, gz = e.ax === 'x' ? mid : e.fix;
          if (A.gates.some(g => Math.hypot(gx - g.x, gz - g.z) < 4.6)) continue;
          const wx = e.ax === 'x' ? e.fix + (e.fix < 0 ? -.6 : .6) : mid, wz = e.ax === 'x' ? mid : e.fix + (e.fix < 0 ? -.6 : .6);
          mesh(track(craggy(e.ax === 'x' ? 2.2 : sl + .4, wallH, e.ax === 'x' ? sl + .4 : 2.2, .7, 4)), wallMat, wx, wallH / 2 - .5, wz);
          // buttress foot + coping stone give the wall real thickness
          mesh(track(craggy(e.ax === 'x' ? 3 : sl + .6, .8, e.ax === 'x' ? sl + .6 : 3, .3, 3)), darkMat, wx, .3, wz);
          mesh(track(new THREE.BoxGeometry(e.ax === 'x' ? 2.6 : sl + .5, .3, e.ax === 'x' ? sl + .5 : 2.6)), lightMat, wx, wallH - .6, wz);
        }
      }
      for (const s of PR.stalactites) { const st = mesh(track(new THREE.ConeGeometry(s.r, s.h, 7)), darkMat, s.x, 12.2 - s.h / 2, s.z, false); st.rotation.x = Math.PI; st.rotation.y = s.rot; }
    } else {
      for (const lane of A.lanes) for (let i = 0; i < lane.length - 1; i++) {
        const a = lane[i], b = lane[i + 1], w = Math.abs(b.x - a.x) + 4.4, d = Math.abs(b.z - a.z) + 4.4, mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
        mesh(track(craggy(w, 1.5, d, .3, 4)), lightMat, mx, -.75, mz);
        mesh(track(new THREE.BoxGeometry(w + .3, .16, d + .3)), trim, mx, .04, mz);
        // parapet kerbs + under-deck corbels
        const along = w > d;
        for (const s of [-1, 1]) {
          const kx = along ? mx : mx + s * (w / 2 - .18), kz = along ? mz + s * (d / 2 - .18) : mz;
          mesh(track(new THREE.BoxGeometry(along ? w : .34, .42, along ? .34 : d)), rockMat, kx, .2, kz);
          for (let k = -1; k <= 1; k++) mesh(track(new THREE.BoxGeometry(along ? .5 : 1.1, .9, along ? 1.1 : .5)), darkMat, along ? mx + k * w * .3 : kx, -1.3, along ? kz : mz + k * d * .3);
        }
      }
      const hub = mesh(track(new THREE.CylinderGeometry(8, 9.2, 1.8, 24)), lightMat, C.x, -.9, C.z);
      hub.receiveShadow = true;
      mesh(track(new THREE.TorusGeometry(8.1, .16, 8, 32)), trim, C.x, .05, C.z).rotation.x = Math.PI / 2;
      for (const p of A.pads) { mesh(track(new THREE.CylinderGeometry(2.3, 2.7, 1.8, 12)), lightMat, p.x, -.9, p.z); mesh(track(new THREE.CylinderGeometry(1.2, 1.6, 2.6, 8)), darkMat, p.x, -2.2, p.z); }
    }

    // ---- raised platforms: layered slab, kerb, corner stones, rubble skirt ----
    for (const p of A.platforms) {
      const cx = p.x + p.w / 2, cz = p.z + p.d / 2;
      mesh(track(craggy(p.w, p.h, p.d, .18, 3)), rockMat, cx, p.h / 2, cz);
      mesh(track(new THREE.BoxGeometry(p.w - .3, .18, p.d - .3)), lightMat, cx, p.h + .06, cz);
      mesh(track(new THREE.BoxGeometry(p.w + .12, .1, p.d + .12)), trim, cx, p.h - .12, cz);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) mesh(track(craggy(.6, p.h * .92, .6, .1, 2)), lightMat, cx + sx * (p.w / 2 - .28), p.h * .46, cz + sz * (p.d / 2 - .28));
      for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; mesh(track(boulder(.24 + (i % 3) * .07, i + p.x)), darkMat, cx + Math.sin(a) * (p.w / 2 + .3), .14, cz + Math.cos(a) * (p.d / 2 + .3)); }
    }
    // ---- ramps: wedge + side kerbs + tread grooves ----
    for (const r of A.ramps) {
      const g = track(RAMP.clone()); g.scale(r.d, r.h, r.w);
      const m = add(new THREE.Mesh(g, lightMat)); m.position.set(r.x, 0, r.z);
      m.rotation.y = r.dir === 'x+' ? 0 : r.dir === 'x-' ? Math.PI : r.dir === 'z+' ? -Math.PI / 2 : Math.PI / 2;
      m.castShadow = true; m.receiveShadow = true;
      const yaw = m.rotation.y, cx = Math.cos(yaw), sz = Math.sin(yaw);
      for (let i = 1; i <= 4; i++) {
        const t = i / 5, lx = r.d * t, ly = r.h * t;
        const wx = r.x + cx * lx, wz = r.z - sz * lx;
        const tread = mesh(track(new THREE.BoxGeometry(.1, .06, r.w * .94)), trim, wx, ly + .04, wz);
        tread.rotation.y = yaw;
      }
      for (const s of [-1, 1]) {
        const kerb = mesh(track(craggy(r.d, .34, .3, .06, 3)), rockMat, r.x + cx * r.d * .5 + sz * s * (r.w / 2), r.h * .5 + .12, r.z - sz * r.d * .5 + cx * s * (r.w / 2));
        kerb.rotation.y = yaw; kerb.rotation.z = Math.atan2(r.h, r.d) * (r.dir === 'x+' || r.dir === 'z+' ? 1 : -1);
      }
    }
    // ---- blocks: carved strongbox with iron corners ----
    for (const b of A.blocks) {
      const cx = b.x + b.w / 2, cz = b.z + b.d / 2;
      mesh(track(craggy(b.w, b.h, b.d, .14, 3)), rockMat, cx, b.h / 2, cz);
      mesh(track(new THREE.BoxGeometry(b.w + .14, .16, b.d + .14)), lightMat, cx, b.h + .04, cz);
      mesh(track(new THREE.BoxGeometry(b.w + .1, .09, b.d + .1)), trim, cx, b.h * .55, cz);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) mesh(track(new THREE.BoxGeometry(.16, b.h, .16)), L.iron, cx + sx * b.w / 2, b.h / 2, cz + sz * b.d / 2);
    }
    // ---- build pads: two-tier carved dais ----
    const padLow = track(new THREE.CylinderGeometry(1.95, 2.15, .12, 8));
    const padHigh = track(new THREE.CylinderGeometry(1.62, 1.8, .12, 8));
    const rimGeo = track(new THREE.RingGeometry(1.4, 1.66, 8));
    const notch = track(new THREE.BoxGeometry(.22, .2, .22));
    for (const p of A.pads) {
      const y = p.y || 0;
      mesh(padLow, rockMat, p.x, y + .06, p.z);
      mesh(padHigh, lightMat, p.x, y + .16, p.z);
      for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + Math.PI / 4; mesh(notch, darkMat, p.x + Math.sin(a) * 1.78, y + .16, p.z + Math.cos(a) * 1.78); }
      const rim = add(new THREE.Mesh(rimGeo, track(new THREE.MeshBasicMaterial({ color: P.accent, transparent: true, opacity: .3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }))));
      rim.rotation.x = -Math.PI / 2; rim.position.set(p.x, y + .23, p.z); refs.padRims.push(rim);
    }
    // ---- worn lane + rune chevrons ----
    const laneUnit = track(new THREE.PlaneGeometry(1, 1)); laneUnit.rotateX(-Math.PI / 2);
    const laneCol = '#' + P.lane.toString(16).padStart(6, '0');
    const chev = track(cv(128, (g, s) => { g.clearRect(0, 0, s, s); g.strokeStyle = laneCol + '90'; g.lineWidth = 9; g.lineCap = 'round'; g.lineJoin = 'round'; for (const off of [0, -46]) { g.beginPath(); g.moveTo(40 + off, 32); g.lineTo(76 + off, 64); g.lineTo(40 + off, 96); g.stroke(); } }, true));
    for (const lane of A.lanes) for (let i = 0; i < lane.length - 1; i++) {
      const a = lane[i], b = lane[i + 1], dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz), mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, yaw = Math.atan2(-dz, dx);
      const base = add(new THREE.Mesh(laneUnit, track(new THREE.MeshBasicMaterial({ color: 0x1a1218, transparent: true, opacity: .2, depthWrite: false }))));
      base.scale.set(len, 1, 2.7); base.position.set(mx, .02, mz); base.rotation.y = yaw;
      const tex = track(chev.clone()); tex.needsUpdate = true; tex.repeat.set(len / 3, 1); refs.laneTexes.push(tex);
      const m = add(new THREE.Mesh(laneUnit, track(new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: .24, blending: THREE.AdditiveBlending, depthWrite: false }))));
      m.scale.set(len, 1, 1.6); m.position.set(mx, .035, mz); m.rotation.y = yaw;
      // kerb stones along the worn path
      const nx = -dz / len, nz = dx / len;
      for (let k = 0; k < Math.max(2, Math.round(len / 2.4)); k++) {
        const t = (k + .5) / Math.max(2, Math.round(len / 2.4));
        for (const s of [-1, 1]) mesh(track(boulder(.17, k * 3 + s)), darkMat, a.x + dx * t + nx * s * 1.5, .09, a.z + dz * t + nz * s * 1.5);
      }
    }
    // ---- authored scenery (matches simulation colliders exactly) ----
    for (const b of PR.boulders) {
      const main = mesh(track(boulder(b.r, b.seed)), rockMat, b.x, b.r * .52, b.z); main.rotation.y = b.rot;
      for (let i = 0; i < b.sat; i++) { const a = b.rot + i / b.sat * TAU; mesh(track(boulder(b.r * .42, b.seed + i * 2)), darkMat, b.x + Math.sin(a) * b.r * .95, b.r * .22, b.z + Math.cos(a) * b.r * .95); }
      const cap = mesh(track(new THREE.SphereGeometry(b.r * .62, 9, 6)), L.moss, b.x, b.r * .92, b.z); cap.scale.y = .22;
    }
    for (const s of PR.stalagmites) {
      let y = 0, r = s.r;
      for (let i = 0; i < 3; i++) { const h = s.h * (i === 0 ? .5 : i === 1 ? .32 : .26); const seg = mesh(track(new THREE.ConeGeometry(r, h, 8)), i === 2 ? lightMat : rockMat, s.x, y + h / 2, s.z); seg.rotation.y = s.rot + i * .4; y += h * .78; r *= .66; }
      for (let i = 0; i < 4; i++) { const a = s.rot + i / 4 * TAU; mesh(track(boulder(.2, s.seed + i)), darkMat, s.x + Math.sin(a) * s.r * 1.1, .1, s.z + Math.cos(a) * s.r * 1.1); }
    }
    for (const c of PR.crystals) {
      mesh(track(boulder(.62, c.seed)), darkMat, c.x, .16, c.z);
      const cm = track(new THREE.MeshStandardMaterial({ color: 0x2a1f3a, roughness: .16, metalness: .28, emissive: P.accent, emissiveIntensity: .8, flatShading: true }));
      for (const sh of c.shards) { const m = mesh(track(new THREE.OctahedronGeometry(sh.s, 0)), cm, c.x + sh.dx, sh.h * .42, c.z + sh.dz); m.scale.set(.62, sh.h / sh.s * .5, .62); m.rotation.set(sh.tx, c.rot, sh.tz); }
      const gl = sprite(P.accent, 1.5, .16); gl.position.set(c.x, c.h * .5, c.z); group.add(gl);
    }
    for (const p of PR.pillars) {
      mesh(track(new THREE.CylinderGeometry(p.r * 1.35, p.r * 1.5, .4, 12)), lightMat, p.x, .2, p.z);
      mesh(track(new THREE.TorusGeometry(p.r * 1.2, .09, 8, 16)), rockMat, p.x, .44, p.z).rotation.x = Math.PI / 2;
      const shaftH = p.broken ? p.h * .55 : p.h;
      const shaft = mesh(track(new THREE.CylinderGeometry(p.r * .86, p.r, shaftH, 12)), rockMat, p.x, .5 + shaftH / 2, p.z); shaft.rotation.y = p.rot;
      for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + p.rot; mesh(track(new THREE.BoxGeometry(.09, shaftH * .92, .09)), darkMat, p.x + Math.sin(a) * p.r * .9, .5 + shaftH / 2, p.z + Math.cos(a) * p.r * .9); }
      mesh(track(new THREE.TorusGeometry(p.r * .95, .07, 8, 16)), trim, p.x, .5 + shaftH * .62, p.z).rotation.x = Math.PI / 2;
      if (p.broken) { mesh(track(craggy(p.r * 1.9, .5, p.r * 1.9, .22, 3)), lightMat, p.x, .5 + shaftH + .18, p.z); for (let i = 0; i < 3; i++) { const a = p.rot + i * 2.1; mesh(track(boulder(.3, i + p.x)), rockMat, p.x + Math.sin(a) * 1.5, .18, p.z + Math.cos(a) * 1.5); } }
      else { mesh(track(new THREE.BoxGeometry(p.r * 2.3, .34, p.r * 2.3)), lightMat, p.x, .5 + shaftH + .17, p.z); mesh(track(new THREE.BoxGeometry(p.r * 2.7, .26, p.r * 2.7)), rockMat, p.x, .5 + shaftH + .46, p.z); }
    }
    refs.torchPos = PR.torches.map(t => ({ x: t.x, z: t.z }));
    for (const t of PR.torches) {
      mesh(track(new THREE.CylinderGeometry(.34, .42, .22, 8)), darkMat, t.x, .11, t.z);
      mesh(track(new THREE.CylinderGeometry(.1, .14, 2, 8)), L.iron, t.x, 1.1, t.z);
      mesh(track(new THREE.TorusGeometry(.17, .035, 6, 12)), L.brass, t.x, 1.55, t.z).rotation.x = Math.PI / 2;
      const bowl = mesh(track(new THREE.CylinderGeometry(.34, .17, .34, 10)), L.iron, t.x, 2.24, t.z);
      bowl.receiveShadow = true;
      for (let i = 0; i < 4; i++) { const a = i / 4 * TAU; mesh(track(new THREE.SphereGeometry(.07, 7, 5)), L.coal, t.x + Math.sin(a) * .13, 2.4, t.z + Math.cos(a) * .13, false); }
      const fl = sprite(0xffb060, .9, .6); fl.position.set(t.x, 2.56, t.z); group.add(fl); refs.torchSprites.push(fl);
    }
    for (const r of PR.rubble) { const m = mesh(track(boulder(r.r, r.seed)), darkMat, r.x, r.r * .45, r.z); m.rotation.y = r.rot; }
    for (const m of PR.mushrooms) {
      mesh(track(new THREE.CylinderGeometry(.07 * m.k, .11 * m.k, .45 * m.k, 6)), lightMat, m.x, .22 * m.k, m.z);
      const cap = mesh(track(new THREE.SphereGeometry(.28 * m.k, 9, 6)), track(new THREE.MeshStandardMaterial({ color: 0x3d5a2a, roughness: .6, emissive: 0x9ccb5a, emissiveIntensity: .55 })), m.x, .48 * m.k, m.z);
      cap.scale.y = .58;
    }
    for (const r of PR.roots) group.add(tube([[r.x, 12.4, r.z], [r.x + r.ax * .5, 12.4 - r.len * .5, r.z + r.az * .5], [r.x + r.ax, 12.4 - r.len, r.z + r.az]], r.r, L.keratin, 8, 5));
    for (const l of PR.lava) { const m = add(new THREE.Mesh(track(new THREE.PlaneGeometry(l.w, l.d)), track(new THREE.MeshBasicMaterial({ color: 0xff6a2a, transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false })))); m.rotation.x = -Math.PI / 2; m.rotation.z = l.rot; m.position.set(l.x, .03, l.z); }
    if (env.water) { refs.waterMesh = add(new THREE.Mesh(track(new THREE.PlaneGeometry(W * 2 - 2, D * 2 - 2, 8, 8)), track(new THREE.MeshStandardMaterial({ color: 0x2e5a6a, transparent: true, opacity: .42, roughness: .1, metalness: .75 })))); refs.waterMesh.rotation.x = -Math.PI / 2; refs.waterMesh.position.y = .07; }

    // ---- Heartstone sanctum ----
    const core = new THREE.Group(); core.position.set(C.x, 0, C.z); group.add(core);
    const cadd = (geo, mat, y, cast = true) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = cast; m.receiveShadow = true; core.add(m); return m; };
    cadd(track(new THREE.CylinderGeometry(5.9, 6.3, .16, 28)), rockMat, .08, false);
    cadd(track(new THREE.CylinderGeometry(5.1, 5.5, .16, 28)), lightMat, .24, false);
    cadd(track(new THREE.CylinderGeometry(4.3, 4.7, .16, 28)), rockMat, .4, false);
    cadd(track(new THREE.TorusGeometry(5.5, .07, 8, 40)), trim, .34, false).rotation.x = Math.PI / 2;
    cadd(track(craggy(3.6, 1.1, 3.6, .14, 3)), rockMat, 1.02);
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; const fl = new THREE.Mesh(track(new THREE.BoxGeometry(.1, 1, .1)), darkMat); fl.position.set(Math.sin(a) * 1.78, 1.02, Math.cos(a) * 1.78); core.add(fl); }
    cadd(track(new THREE.CylinderGeometry(2.05, 2.25, .22, 12)), lightMat, 1.66);
    const heartMat = track(new THREE.MeshStandardMaterial({ color: 0x3a2010, roughness: .2, metalness: .2, emissive: P.accent, emissiveIntensity: 1.7, flatShading: true }));
    const crystal = cadd(track(new THREE.OctahedronGeometry(1.15, 0)), heartMat, 3.2, false);
    const c2 = cadd(track(new THREE.OctahedronGeometry(.58, 0)), heartMat, 2.55, false); c2.position.set(.92, 2.55, .32); c2.rotation.z = .5;
    const c3 = cadd(track(new THREE.OctahedronGeometry(.48, 0)), heartMat, 2.45, false); c3.position.set(-.84, 2.45, -.42); c3.rotation.z = -.4;
    const ring = cadd(track(new THREE.TorusGeometry(1.85, .05, 8, 40)), trim, 3.2, false);
    const dots = dottedRing(6.4, P.accent, 26, .07); core.add(dots);
    for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + Math.PI / 4, bx = Math.sin(a) * 4.6, bz = Math.cos(a) * 4.6;
      const post = new THREE.Mesh(track(new THREE.CylinderGeometry(.09, .13, 1.1, 7)), L.iron); post.position.set(bx, .8, bz); post.castShadow = true; core.add(post);
      const bowl = new THREE.Mesh(track(new THREE.CylinderGeometry(.24, .12, .24, 8)), L.iron); bowl.position.set(bx, 1.45, bz); core.add(bowl);
      const fl = sprite(0xffb060, .7, .5); fl.position.set(bx, 1.66, bz); core.add(fl); refs.torchSprites.push(fl); }
    const glow = sprite(P.accent, 4, .3); glow.position.y = 3.2; core.add(glow);
    const light = new THREE.PointLight(P.accent, 100, 30, 2); light.position.y = 3.8; core.add(light);
    refs.coreRefs = { core, crystal, c2, c3, ring, dots, glow, light, hpMesh: null, hpLast: -1, mat: heartMat, color: P.accent };

    // ---- gate arches ----
    A.gates.forEach(g => {
      const grp = new THREE.Group(); grp.position.set(g.x, 0, g.z); grp.rotation.y = Math.atan2(C.x - g.x, C.z - g.z);
      const gadd = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; grp.add(m); return m; };
      const jamb = track(craggy(1.5, 5.2, 1.5, .18, 3));
      const jambBase = track(new THREE.BoxGeometry(2, .34, 2));
      const jambCap = track(new THREE.BoxGeometry(1.9, .3, 1.9));
      for (const s of [-1, 1]) {
        gadd(jambBase, lightMat, s * 2.6, .17, 0);
        gadd(jamb, rockMat, s * 2.6, 2.6, 0);
        gadd(jambCap, lightMat, s * 2.6, 5.3, 0);
        for (let i = 0; i < 3; i++) gadd(track(new THREE.BoxGeometry(1.62, .1, 1.62)), darkMat, s * 2.6, 1.2 + i * 1.5, 0);
        const rune = new THREE.Mesh(track(new THREE.BoxGeometry(.16, 1.1, .06)), trim); rune.position.set(s * 2.6, 3.1, -.78); grp.add(rune);
      }
      gadd(track(craggy(6.8, 1.1, 1.6, .16, 3)), rockMat, 0, 5.9, 0);
      gadd(track(new THREE.BoxGeometry(7.2, .26, 1.9)), lightMat, 0, 6.55, 0);
      gadd(track(new THREE.OctahedronGeometry(.42, 0)), lightMat, 0, 6.95, 0);
      gadd(track(new THREE.BoxGeometry(5.4, .18, 2.2)), lightMat, 0, .09, 0);
      const u = { uTime: { value: 0 }, uColor: { value: new THREE.Color(P.lane) }, uActive: { value: 0 } };
      const portal = new THREE.Mesh(track(new THREE.PlaneGeometry(4.8, 4.8)), track(new THREE.ShaderMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, uniforms: u,
        vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: 'uniform float uTime;uniform vec3 uColor;uniform float uActive;varying vec2 vUv;void main(){vec2 p=vUv*2.-1.;float r=length(p);float a=atan(p.y,p.x);float sw=sin(a*3.+uTime*1.5-r*6.)*.5+.5;float ring=smoothstep(1.,.45,r);float cc=smoothstep(.5,0.,r);vec3 col=uColor*(.22+.5*sw)*ring+uColor*cc*1.1;gl_FragColor=vec4(col*(.55+.6*uActive),ring*(.22+.35*sw)*(.45+.5*uActive));}' })));
      portal.position.y = 2.7; grp.add(portal); refs.gateU.push(u); refs.gatePulse.push(0);
      for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(track(boulder(.24, i + g.x)), darkMat); m.position.set((i - 1.5) * 1.6, .12, 1.1); grp.add(m); }
      group.add(grp);
    });
    const entry = { group, disp, refs, level };
    worldCache.set(level.key, entry);
    bake();
    return entry;
  }
  function attachWorld(entry) {
    if (cur === entry) return;
    if (cur) worldRoot.remove(cur.group);
    cur = entry; currentLevel = entry.level;
    worldRoot.add(entry.group);
    const r = entry.refs;
    padRims = r.padRims; laneTexes = r.laneTexes; gateU = r.gateU; gatePulse = r.gatePulse;
    torchSprites = r.torchSprites; torchPos = r.torchPos; waterMesh = r.waterMesh; coreRefs = r.coreRefs;
    const P = entry.level.palette;
    scene.fog.color.set(P.fog); scene.fog.density = entry.level.env.void ? .016 : .0125;
    skyU.uTop.value.setRGB(P.sky[0] * .55, P.sky[1] * .55, P.sky[2] * .55);
    skyU.uHor.value.setRGB(P.sky[0] * 1.9, P.sky[1] * 1.9, P.sky[2] * 1.9);
    hemi.groundColor.set(P.floor); fill.color.set(P.accent); rim.color.set(P.lane);
    torchPos.forEach((tp, i) => { if (i < 4) { torchLights[i].position.set(tp.x, 2.6, tp.z); torchLights[i].intensity = 40; } });
    for (let i = Math.min(4, torchPos.length); i < 4; i++) torchLights[i].intensity = 0;
    coreRefs.hpLast = -1;
    bake();
  }
  function setLevel(level) { attachWorld(worldCache.get(level.key) || buildLevelWorld(level)); }
  function hasLevel(level) { return worldCache.has(level.key); }
  function updateCoreRing(frac) { const c = coreRefs; if (!c.core) return; if (c.hpMesh) { c.hpMesh.geometry.dispose(); c.core.remove(c.hpMesh); } const col = frac > .5 ? 0xffb347 : frac > .25 ? 0xffc23d : 0xff4444; c.hpMesh = new THREE.Mesh(new THREE.RingGeometry(6.7, 7, 56, 1, Math.PI / 2, Math.max(.02, frac) * TAU), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); c.hpMesh.rotation.x = -Math.PI / 2; c.hpMesh.position.y = .06; c.core.add(c.hpMesh); }
  function barSprite() { const c = document.createElement('canvas'); c.width = 64; c.height = 10; const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })); sp.scale.set(1.2, .19, 1); const draw = f => { const g = c.getContext('2d'); g.clearRect(0, 0, 64, 10); g.fillStyle = 'rgba(14,9,14,.85)'; g.fillRect(0, 0, 64, 10); g.fillStyle = f > .5 ? '#8fe08a' : f > .25 ? '#ffc23d' : '#ff4444'; g.fillRect(2, 2, 60 * clamp(f, 0, 1), 6); tex.needsUpdate = true; }; draw(1); return { sp, draw }; }

  function buildDefender(kind, level) {
    const L = ensureLib(), d = BAL.defenders[kind], tier = tierOf(level), lv = ((level - 1) % 3) + 1;
    const grp = new THREE.Group(), gem = gemMat(d.color);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(.98, 1.24, .4, 12), L.stone); base.position.y = .2; base.castShadow = true; base.receiveShadow = true; grp.add(base);
    const dots = dottedRing(1.85, d.color, 18, .15); grp.add(dots);
    const body = new THREE.Group(); body.position.y = .38; grp.add(body);
    const anim = { necks: [], wings: [], tails: [], arms: [], jaws: [], breathe: null };
    grp.scale.setScalar(BAL.defenderScale * (1 + (tier - 1) * .13 + (lv - 1) * .028));
    let height = 2;
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x120c10, emissive: d.color, emissiveIntensity: 2.4, roughness: .2 });
    if (kind === 'hydra') {
      const coil = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * TAU * 1.45, r = .7 - i / 14 * .32; coil.push([Math.sin(a) * r, .15 + i / 14 * .5, Math.cos(a) * r]); }
      body.add(tube(coil, .28, L.scale, 24, 8));
      body.add(tube(coil.map(p => [p[0] * .82, p[1] - .11, p[2] * .82]), .17, L.belly, 20, 6));
      const heads = tier + 1; height = 1.6 + tier * .34;
      for (let i = 0; i < heads; i++) {
        const a = i / heads * TAU + .5, hx = Math.sin(a) * .55, hz = Math.cos(a) * .55;
        body.add(tube([[0, .5, 0], [hx * .5, .95, hz * .5], [hx, 1.3, hz], [hx * 1.25, height, hz * 1.25 - .2]], .125, L.scale, 14, 7));
        const head = new THREE.Group(); head.position.set(hx * 1.25, height, hz * 1.25 - .2);
        const skull = new THREE.Mesh(SPH, L.scale); skull.scale.set(.18, .15, .26); skull.castShadow = true; head.add(skull);
        const brow = new THREE.Mesh(BOX, L.keratin); brow.scale.set(.23, .05, .11); brow.position.set(0, .09, -.05); head.add(brow);
        const snout = new THREE.Mesh(CONE, L.scale); snout.scale.set(.11, .24, .11); snout.rotation.x = -Math.PI / 2; snout.position.set(0, -.02, -.26); head.add(snout);
        const jaw = new THREE.Mesh(CONE, L.belly); jaw.scale.set(.09, .18, .09); jaw.rotation.x = -Math.PI / 2; jaw.position.set(0, -.09, -.22); head.add(jaw); anim.jaws.push(jaw);
        for (let t = 0; t < 4; t++) { const tooth = new THREE.Mesh(CONE, L.keratin); tooth.scale.set(.017, .055, .017); tooth.position.set((t < 2 ? -1 : 1) * .045, -.055, -.19 - (t % 2) * .07); tooth.rotation.x = Math.PI; head.add(tooth); }
        for (const s of [-1, 1]) { const eye = new THREE.Mesh(SPH_LO, eyeMat); eye.scale.setScalar(.038); eye.position.set(s * .095, .05, -.15); head.add(eye); const horn = new THREE.Mesh(CONE, L.keratin); horn.scale.set(.032, .18, .032); horn.position.set(s * .085, .15, .03); horn.rotation.z = s * -.45; head.add(horn); }
        body.add(head); anim.necks.push({ head });
      }
      for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; const fin = new THREE.Mesh(CONE, gem); fin.scale.set(.045, .2, .02); fin.position.set(Math.sin(a) * .56, .66 + (i % 3) * .11, Math.cos(a) * .56); fin.rotation.z = Math.sin(a) * .3; body.add(fin); }
    } else if (kind === 'golem') {
      const torso = new THREE.Mesh(SPH, L.ice); torso.scale.set(.84, .96, .62); torso.position.y = 1.1; torso.castShadow = true; body.add(torso); anim.breathe = torso;
      const chest = new THREE.Mesh(BOX, L.stone); chest.scale.set(.56, .46, .1); chest.position.set(0, 1.15, -.46); body.add(chest);
      const pelvis = new THREE.Mesh(SPH, L.stone); pelvis.scale.set(.56, .4, .46); pelvis.position.y = .5; body.add(pelvis);
      const head = new THREE.Mesh(SPH, L.ice); head.scale.set(.31, .28, .3); head.position.y = 1.95; head.castShadow = true; body.add(head);
      const jaw = new THREE.Mesh(BOX, L.stone); jaw.scale.set(.32, .11, .24); jaw.position.set(0, 1.82, -.13); body.add(jaw); anim.jaws.push(jaw);
      for (const s of [-1, 1]) {
        const eye = new THREE.Mesh(SPH_LO, eyeMat); eye.scale.setScalar(.05); eye.position.set(s * .12, 1.98, -.24); body.add(eye);
        const sh = new THREE.Mesh(boulder(.4, s * 5), L.stone); sh.position.set(s * .88, 1.5, 0); sh.castShadow = true; body.add(sh);
        const arm = tube([[s * .88, 1.44, 0], [s * 1.03, 1, .04], [s * .95, .52, -.11]], .18, L.ice, 10, 7); body.add(arm); anim.arms.push(arm);
        const fist = new THREE.Mesh(boulder(.24, s * 9), L.stone); fist.position.set(s * .95, .4, -.13); body.add(fist);
        for (let c = 0; c < 3; c++) { const claw = new THREE.Mesh(CONE, L.keratin); claw.scale.set(.045, .18, .045); claw.position.set(s * .95 + (c - 1) * .09, .26, -.18); claw.rotation.x = Math.PI; body.add(claw); }
        body.add(tube([[s * .36, .5, 0], [s * .4, .25, .02], [s * .42, .04, -.05]], .2, L.stone, 8, 7));
        const shard = new THREE.Mesh(OCTA, gem); shard.scale.set(.16, .4, .16); shard.position.set(s * .62, 1.78, .11); shard.rotation.z = s * .32; body.add(shard);
      }
      for (let i = 0; i < tier + 2; i++) { const sp = new THREE.Mesh(OCTA, gem); sp.scale.set(.1, .28 + i * .04, .1); sp.position.set((i % 2 ? .15 : -.15), 1.2 + i * .24, .44); sp.rotation.x = -.25; body.add(sp); }
      height = 2.3;
      const mist = sprite(d.color, 1.9, .14); mist.position.y = 1.05; body.add(mist);
    } else {
      const torso = lathe([[0, 0], [.42, .11], [.52, .52], [.44, .9], [.26, 1.1], [0, 1.15]], L.hide, 14); body.add(torso);
      const chest = lathe([[0, 0], [.28, .1], [.34, .48], [.28, .86], [0, .96]], L.belly, 12); chest.scale.set(.8, .9, .5); chest.position.set(0, .1, -.22); body.add(chest);
      body.add(tube([[0, .98, -.05], [0, 1.38, -.32], [0, 1.7, -.62]], .145, L.hide, 10, 7));
      const head = new THREE.Group(); head.position.set(0, 1.74, -.68);
      const skull = new THREE.Mesh(SPH, L.hide); skull.scale.set(.19, .17, .28); skull.castShadow = true; head.add(skull);
      const brow = new THREE.Mesh(BOX, L.keratin); brow.scale.set(.25, .05, .13); brow.position.set(0, .1, -.05); head.add(brow);
      const snout = new THREE.Mesh(CONE, L.hide); snout.scale.set(.13, .28, .13); snout.rotation.x = -Math.PI / 2; snout.position.set(0, -.02, -.3); head.add(snout);
      const jaw = new THREE.Mesh(CONE, L.belly); jaw.scale.set(.11, .22, .11); jaw.rotation.x = -Math.PI / 2; jaw.position.set(0, -.1, -.26); head.add(jaw); anim.jaws.push(jaw);
      for (let t = 0; t < 6; t++) { const tooth = new THREE.Mesh(CONE, L.keratin); tooth.scale.set(.018, .065, .018); tooth.position.set((t < 3 ? -1 : 1) * .055, -.055, -.2 - (t % 3) * .065); tooth.rotation.x = Math.PI; head.add(tooth); }
      for (const s of [-1, 1]) { const eye = new THREE.Mesh(SPH_LO, eyeMat); eye.scale.setScalar(.042); eye.position.set(s * .1, .055, -.17); head.add(eye); const horn = new THREE.Mesh(CONE, L.keratin); horn.scale.set(.042, .28, .042); horn.position.set(s * .11, .17, .05); horn.rotation.set(-.3, 0, s * -.55); head.add(horn); }
      body.add(head); anim.necks.push({ head });
      const span = .95 + tier * .4; height = 2.15;
      for (const s of [-1, 1]) {
        const wing = membrane(L.membrane, span); wing.position.set(s * .36, 1.14, .11); wing.rotation.y = s > 0 ? 0 : Math.PI; wing.rotation.z = s * .28; wing.castShadow = true; body.add(wing); anim.wings.push(wing);
        for (let b = 0; b < 3; b++) { const f = (b + 1) / 3; body.add(tube([[s * .36, 1.14, .11], [s * (.36 + span * .45 * f), 1.14 + span * .22 * f, .11], [s * (.36 + span * f), 1.14 + span * .16 * f, .11]], .032, L.keratin, 6, 5)); }
        body.add(tube([[s * .3, .42, .04], [s * .36, .19, -.08], [s * .36, .04, -.2]], .12, L.hide, 8, 6));
        for (let c = 0; c < 3; c++) { const claw = new THREE.Mesh(CONE, L.keratin); claw.scale.set(.038, .16, .038); claw.position.set(s * .36 + (c - 1) * .075, .055, -.28); claw.rotation.x = Math.PI * .9; body.add(claw); }
      }
      const tail = tube([[0, .52, .32], [.06, .42, .8], [-.06, .34, 1.26], [0, .38, 1.68]], .1, L.hide, 12, 6); body.add(tail); anim.tails.push(tail);
      const spade = new THREE.Mesh(CONE, L.keratin); spade.scale.set(.15, .32, .05); spade.position.set(0, .38, 1.86); spade.rotation.x = Math.PI / 2; body.add(spade);
      for (let i = 0; i < 5; i++) { const sp = new THREE.Mesh(CONE, gem); sp.scale.set(.045, .17, .03); sp.position.set(0, 1.05 - i * .15, .19 + i * .28); sp.rotation.x = .4; body.add(sp); }
    }
    let crown = null;
    if (tier >= 2) { crown = new THREE.Group(); const n = tier >= 3 ? 5 : 3; for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * .28; const g = new THREE.Mesh(OCTA, gem); g.scale.setScalar(i === ((n - 1) / 2) ? .14 : .1); g.position.set(x, 0, 0); crown.add(g); } const bar = new THREE.Mesh(BOX, gem); bar.scale.set(n * .28, .022, .022); crown.add(bar); crown.position.y = height + .7; body.add(crown); }
    for (let i = 0; i < lv - 1; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(1 - .06 * i, .03, 6, 22), gem); r.rotation.x = Math.PI / 2; r.position.y = .46 + i * .13; grp.add(r); }
    const flash = sprite(d.color, .85, 0); flash.position.set(0, 1.6, -.75); grp.add(flash);
    const bar = barSprite(); bar.sp.position.y = height + 1.2; bar.sp.visible = false; grp.add(bar.sp);
    return { grp, body, flash, bar, anim, crown, dots, lastHp: -1, level, kind, recoil: 0, tier, height };
  }

  function jointedLimb(mat, upLen, loLen, r, footMat) {
    const g = new THREE.Group();
    const up = new THREE.Mesh(CYL, mat); up.scale.set(r, upLen, r); up.position.y = -upLen / 2; up.castShadow = true; g.add(up);
    const knee = new THREE.Group(); knee.position.y = -upLen; g.add(knee);
    const lo = new THREE.Mesh(CYL, mat); lo.scale.set(r * .82, loLen, r * .82); lo.position.y = -loLen / 2; lo.castShadow = true; knee.add(lo);
    const foot = new THREE.Mesh(SPH_LO, footMat || mat); foot.scale.set(r * 1.5, r * .8, r * 2.1); foot.position.set(0, -loLen, -r * .7); knee.add(foot);
    return { g, knee };
  }
  function buildEnemy(type) {
    const L = ensureLib(), def = BAL.enemies[type];
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const skin = fleshMat(new THREE.Color(def.color).multiplyScalar(.78), def.color);
    const dark = new THREE.MeshStandardMaterial({ color: new THREE.Color(def.color).multiplyScalar(.32), roughness: .84 });
    const eye = new THREE.MeshStandardMaterial({ color: 0x100a10, emissive: 0xffd08a, emissiveIntensity: 1.7, roughness: .25 });
    const legs = [], arms = [], wings = [], tails = [], jaws = [];
    const put = (geo, m, sx, sy, sz, x, y, z) => { const me = new THREE.Mesh(geo, m); me.scale.set(sx, sy, sz); me.position.set(x, y, z); me.castShadow = true; body.add(me); return me; };
    if (type === 'rat') {
      const fur = L.fur.clone(); fur.color = new THREE.Color(def.color).multiplyScalar(.85);
      const torso = lathe([[0, 0], [.28, .06], [.34, .26], [.29, .46], [.15, .56], [0, .6]], fur, 12); torso.rotation.x = Math.PI / 2; torso.position.set(0, .34, .12); body.add(torso);
      put(SPH, fur, .19, .17, .23, 0, .38, -.34);
      put(CONE, fur, .08, .17, .07, 0, .34, -.5).rotation.x = -Math.PI / 2;
      put(SPH_LO, dark, .035, .035, .035, 0, .36, -.58);
      for (const s of [-1, 1]) { const ear = put(SPH_LO, dark, .085, .11, .03, s * .12, .53, -.3); ear.rotation.z = s * .3; put(SPH_LO, eye, .035, .035, .035, s * .09, .42, -.47); }
      for (let i = 0; i < 3; i++) for (const s of [-1, 1]) { const wh = put(BOX, dark, .12, .006, .006, s * .1, .34 - i * .02, -.52); wh.rotation.y = s * (.3 + i * .16); }
      const t1 = new THREE.Group(); t1.position.set(0, .3, .4); body.add(t1);
      const seg1 = new THREE.Mesh(CYL, dark); seg1.scale.set(.035, .3, .035); seg1.rotation.x = Math.PI / 2; seg1.position.z = .15; t1.add(seg1);
      const t2 = new THREE.Group(); t2.position.z = .3; t1.add(t2);
      const seg2 = new THREE.Mesh(CYL, dark); seg2.scale.set(.026, .3, .026); seg2.rotation.x = Math.PI / 2; seg2.position.z = .15; t2.add(seg2);
      tails.push(t1, t2);
      for (const [lx, lz] of [[-.2, -.18], [.2, -.18], [-.2, .2], [.2, .2]]) { const j = jointedLimb(dark, .14, .12, .035); j.g.position.set(lx, .26, lz); body.add(j.g); legs.push(j); }
    } else if (type === 'ghoul') {
      const hide = L.fur.clone(); hide.color = new THREE.Color(def.color).multiplyScalar(.72);
      const torso = lathe([[0, 0], [.3, .1], [.35, .58], [.28, .98], [.16, 1.18], [0, 1.22]], hide, 12); torso.position.y = .48; torso.rotation.x = .2; body.add(torso);
      for (let i = 0; i < 4; i++) { const rib = put(BOX, dark, .34 - i * .03, .035, .2, 0, 1.3 - i * .13, -.16); rib.rotation.x = .2; }
      put(SPH, hide, .24, .25, .24, 0, 1.6, -.1);
      const jaw = put(BOX, dark, .2, .09, .17, 0, 1.5, -.2); jaws.push(jaw);
      for (let i = 0; i < 4; i++) { const th = put(CONE, L.keratin, .018, .06, .018, -.07 + i * .045, 1.55, -.27); th.rotation.x = Math.PI; }
      for (const s of [-1, 1]) { put(SPH_LO, eye, .045, .035, .03, s * .1, 1.66, -.27); const br = put(BOX, dark, .1, .03, .06, s * .1, 1.72, -.24); br.rotation.z = s * .2; }
      for (const s of [-1, 1]) {
        const a = jointedLimb(hide, .34, .32, .075, dark); a.g.position.set(s * .32, 1.36, -.02); a.g.rotation.z = s * .16; body.add(a.g); arms.push(a);
        for (let c = 0; c < 3; c++) { const cl = new THREE.Mesh(CONE, L.keratin); cl.scale.set(.02, .1, .02); cl.position.set(s * .05 + (c - 1) * .04, -.66, -.06); cl.rotation.x = Math.PI; a.knee.add(cl); }
        const l = jointedLimb(dark, .3, .28, .085); l.g.position.set(s * .16, .52, 0); body.add(l.g); legs.push(l);
        const rag = put(BOX, L.cloth, .16, .3, .02, s * .22, .78, .12); rag.rotation.z = s * .12;
      }
    } else if (type === 'bat') {
      const fur = L.fur.clone(); fur.color = new THREE.Color(def.color).multiplyScalar(.7);
      put(SPH, fur, .2, .18, .24, 0, 0, 0);
      put(SPH_LO, fur, .13, .12, .13, 0, .04, -.2);
      for (const s of [-1, 1]) { const ear = put(CONE, fur, .06, .2, .03, s * .09, .2, -.16); ear.rotation.z = s * .22; put(SPH_LO, eye, .035, .035, .035, s * .06, .06, -.29); }
      const jaw = put(BOX, dark, .1, .04, .07, 0, -.03, -.28); jaws.push(jaw);
      for (const s of [-1, 1]) { const f = put(CONE, L.keratin, .014, .05, .014, s * .035, -.06, -.29); f.rotation.x = Math.PI; }
      const wm = new THREE.MeshStandardMaterial({ map: L.membrane.map, color: new THREE.Color(def.color).multiplyScalar(.6), roughness: .72, side: THREE.DoubleSide, emissive: def.color, emissiveIntensity: .14 });
      for (const s of [-1, 1]) {
        const shoulder = new THREE.Group(); shoulder.position.set(s * .15, .02, 0); body.add(shoulder);
        const w = membrane(wm, .62); w.rotation.y = s > 0 ? 0 : Math.PI; shoulder.add(w);
        for (let b = 0; b < 3; b++) { const f = (b + 1) / 3; shoulder.add(tube([[0, 0, 0], [s * .28 * f, .12 * f, 0], [s * .62 * f, .1 * f, 0]], .014, dark, 5, 4)); }
        wings.push(shoulder);
        const foot = put(CONE, dark, .02, .09, .02, s * .07, -.2, .04); foot.rotation.x = Math.PI;
      }
    } else if (type === 'slime' || type === 'slimelet') {
      const k = type === 'slime' ? 1 : .62;
      const gel = new THREE.MeshStandardMaterial({ color: def.color, roughness: .12, metalness: .05, transparent: true, opacity: .74, emissive: def.color, emissiveIntensity: .3 });
      put(SPH, gel, .52 * k, .42 * k, .52 * k, 0, .42 * k, 0);
      put(SPH_LO, new THREE.MeshStandardMaterial({ color: 0x1a2a10, emissive: 0xd8ff90, emissiveIntensity: 1.2, roughness: .3 }), .13 * k, .13 * k, .13 * k, 0, .5 * k, 0);
      for (let i = 0; i < 4; i++) { const a = i / 4 * TAU; put(SPH_LO, gel, .09 * k, .07 * k, .09 * k, Math.sin(a) * .3 * k, .18 * k, Math.cos(a) * .3 * k); }
      for (const s of [-1, 1]) { const p = put(SPH_LO, gel, .12 * k, .16 * k, .12 * k, s * .3 * k, .12 * k, -.16 * k); legs.push({ g: p, knee: new THREE.Group() }); }
    } else if (type === 'imp') {
      const hide = L.hide.clone(); hide.color = new THREE.Color(def.color).multiplyScalar(.6); hide.emissiveMap = null; hide.emissiveIntensity = .12;
      const torso = lathe([[0, 0], [.24, .06], [.28, .48], [.2, .8], [.12, .94], [0, .98]], hide, 12); torso.position.y = .4; torso.rotation.x = .22; body.add(torso);
      put(SPH, hide, .17, .16, .18, 0, 1.3, -.1);
      put(CONE, hide, .08, .16, .08, 0, 1.26, -.24).rotation.x = -Math.PI / 2;
      const jaw = put(BOX, dark, .12, .05, .1, 0, 1.22, -.22); jaws.push(jaw);
      for (const s of [-1, 1]) { const h = put(CONE, L.keratin, .05, .24, .05, s * .11, 1.46, .02); h.rotation.z = s * -.42; put(SPH_LO, eye, .038, .03, .03, s * .08, 1.34, -.22); const sp = put(CONE, L.keratin, .035, .14, .035, s * .24, 1.02, .04); sp.rotation.z = s * -.7; }
      for (const s of [-1, 1]) {
        const a = jointedLimb(hide, .26, .24, .055, dark); a.g.position.set(s * .25, 1, 0); a.g.rotation.z = s * .2; body.add(a.g); arms.push(a);
        for (let c = 0; c < 3; c++) { const cl = new THREE.Mesh(CONE, L.keratin); cl.scale.set(.016, .09, .016); cl.position.set((c - 1) * .035, -.5, -.05); cl.rotation.x = Math.PI; a.knee.add(cl); }
        const l = jointedLimb(dark, .22, .2, .062); l.g.position.set(s * .13, .42, 0); body.add(l.g); legs.push(l);
      }
      const t1 = new THREE.Group(); t1.position.set(0, .44, .2); body.add(t1);
      const s1 = new THREE.Mesh(CYL, dark); s1.scale.set(.026, .28, .026); s1.rotation.x = Math.PI / 2; s1.position.z = .14; t1.add(s1);
      const t2 = new THREE.Group(); t2.position.z = .28; t1.add(t2);
      const s2 = new THREE.Mesh(CYL, dark); s2.scale.set(.018, .24, .018); s2.rotation.x = Math.PI / 2; s2.position.z = .12; t2.add(s2);
      const barb = new THREE.Mesh(CONE, L.keratin); barb.scale.set(.05, .13, .02); barb.rotation.x = Math.PI / 2; barb.position.z = .26; t2.add(barb);
      tails.push(t1, t2);
    } else if (type === 'granite') {
      const rockM = new THREE.MeshStandardMaterial({ color: def.color, roughness: .93, metalness: .04 });
      put(boulder(.88, 3), rockM, 1, 1.22, .7, 0, 1.12, 0);
      put(boulder(.38, 8), rockM, 1, .9, 1, 0, 1.96, -.02);
      for (const s of [-1, 1]) put(BOX, eye, .1, .05, .05, s * .14, 1.99, -.34);
      const jaw = put(BOX, dark, .3, .1, .16, 0, 1.82, -.26); jaws.push(jaw);
      put(SPH_LO, L.moss, .4, .15, .26, -.3, 1.62, .2); put(SPH_LO, L.moss, .26, .12, .24, .36, .92, .26);
      for (let i = 0; i < 3; i++) { const sp = put(OCTA, new THREE.MeshStandardMaterial({ color: 0x2a2430, emissive: 0x9fb8ff, emissiveIntensity: .5, roughness: .3, flatShading: true }), .1, .26, .1, (i - 1) * .22, 1.72, .34); sp.rotation.x = -.3; }
      for (const s of [-1, 1]) {
        const a = jointedLimb(rockM, .44, .4, .17, rockM); a.g.position.set(s * .78, 1.46, 0); a.g.rotation.z = s * .12; body.add(a.g); arms.push(a);
        const fist = new THREE.Mesh(boulder(.24, s * 4), rockM); fist.position.y = -.82; a.knee.add(fist);
        const l = jointedLimb(rockM, .3, .26, .18); l.g.position.set(s * .32, .52, 0); body.add(l.g); legs.push(l);
      }
    } else {
      const chit = L.chitin.clone(); chit.color = new THREE.Color(def.color).multiplyScalar(.7); chit.emissive = new THREE.Color(def.color); chit.emissiveIntensity = .22;
      const abd = lathe([[0, 0], [.92, .22], [1.2, .82], [1, 1.4], [.5, 1.7], [0, 1.8]], chit, 14); abd.position.y = .78; body.add(abd);
      for (let i = 0; i < 4; i++) { const ridge = put(new THREE.TorusGeometry(.9 - i * .16, .06, 6, 16), dark, 1, 1, 1, 0, 1.1 + i * .3, .1); ridge.rotation.x = Math.PI / 2; }
      put(SPH, chit, .6, .5, .6, 0, 2.2, -.9);
      const jaw = put(BOX, dark, .34, .12, .2, 0, 2.02, -1.24); jaws.push(jaw);
      for (const s of [-1, 1]) { const f = put(CONE, L.keratin, .07, .38, .07, s * .18, 1.98, -1.34); f.rotation.x = Math.PI * .82; }
      for (const s of [-1, 1]) for (let e = 0; e < 3; e++) put(SPH_LO, eye, .085 - e * .015, .085 - e * .015, .085 - e * .015, s * (.16 + e * .13), 2.34 + (e % 2) * .12, -1.3 + e * .06);
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; const l = jointedLimb(chit, .62, .68, .1, dark); l.g.position.set(Math.sin(a) * .82, 1.05, Math.cos(a) * .82); l.g.rotation.z = Math.sin(a) * .55; l.g.rotation.x = -Math.cos(a) * .55; body.add(l.g); legs.push(l); }
      for (let i = 0; i < 5; i++) { const h = put(CONE, L.keratin, .12, .6, .12, Math.sin(i / 5 * TAU) * .4, 2.84, Math.cos(i / 5 * TAU) * .3); h.rotation.z = Math.sin(i / 5 * TAU) * .3; }
      const gl = sprite(def.color, 3.4, .2); gl.position.y = 1.85; body.add(gl);
    }
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity: def.fly ? .22 : .42, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2; blob.position.y = .02; blob.scale.setScalar(def.radius * 3.1); root.add(blob);
    const bar = barSprite(); bar.sp.position.y = def.height + .58; bar.sp.visible = false; root.add(bar.sp);
    return { root, body, mat: skin, legs, arms, wings, tails, jaws, bar, blob, lastHp: -1, type };
  }

  const ghosts = {}; let ghostKind = null;
  function getGhost(kind) { if (ghosts[kind]) return ghosts[kind]; const t = buildDefender(kind, 1); const mats = []; t.grp.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = .4; o.material.depthWrite = false; o.castShadow = false; mats.push({ m: o.material, c: o.material.color.clone(), e: o.material.emissive ? o.material.emissive.clone() : null }); } if (o.isSprite) o.visible = false; }); t.grp.visible = false; scene.add(t.grp); ghosts[kind] = { ...t, mats }; return ghosts[kind]; }
  const rangeRing = new THREE.Mesh(new THREE.RingGeometry(.965, 1, 56), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  rangeRing.rotation.x = -Math.PI / 2; rangeRing.visible = false; scene.add(rangeRing);
  const rangeFill = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: .055, blending: THREE.AdditiveBlending, depthWrite: false }));
  rangeFill.rotation.x = -Math.PI / 2; rangeFill.visible = false; scene.add(rangeFill);
  const focusMark = new THREE.Sprite(new THREE.SpriteMaterial({ map: chevTex, color: 0xffc23d, transparent: true, opacity: 0, depthWrite: false, depthTest: false }));
  focusMark.scale.set(.65, .65, 1); focusMark.visible = false; focusMark.renderOrder = 28; scene.add(focusMark);
  const red = new THREE.Color(0xff4444);

  const vm = new THREE.Group(); camera.add(vm);
  let guns = null;
  function makeHand(L, side) {
    const g = new THREE.Group();
    const palm = new THREE.Mesh(BOX, L.glove); palm.scale.set(.075, .055, .085); palm.castShadow = true; g.add(palm);
    const cuff = new THREE.Mesh(CYL, L.leather); cuff.scale.set(.062, .05, .062); cuff.position.set(0, -.01, .07); cuff.rotation.x = Math.PI / 2; g.add(cuff);
    const knuck = new THREE.Mesh(BOX, L.iron); knuck.scale.set(.07, .014, .03); knuck.position.set(0, .03, -.02); g.add(knuck);
    for (let i = 0; i < 4; i++) { const y = .022 - i * .017; g.add(tube([[side * .03, y, -.03], [side * .045, y - .012, -.055], [side * .012, y - .026, -.062], [-side * .018, y - .03, -.04]], .011, L.glove, 7, 5)); }
    g.add(tube([[side * .034, .026, .012], [side * .05, .012, -.014], [side * .03, -.004, -.036]], .013, L.glove, 6, 5));
    return g;
  }
  function makeArm(L, side) {
    const g = new THREE.Group();
    g.add(tube([[0, -.01, .06], [side * .03, -.09, .2], [side * .075, -.2, .36]], .052, L.leather, 10, 7));
    const bracer = new THREE.Mesh(CYL, L.iron); bracer.scale.set(.058, .1, .058); bracer.position.set(side * .022, -.07, .16); bracer.rotation.set(1, 0, side * .22); g.add(bracer);
    for (let i = 0; i < 2; i++) { const strap = new THREE.Mesh(new THREE.TorusGeometry(.056, .008, 5, 12), L.leather); strap.position.set(side * (.014 + i * .022), -.05 - i * .05, .13 + i * .08); strap.rotation.set(1, 0, side * .22); g.add(strap); }
    const elbow = new THREE.Mesh(SPH_LO, L.cloth); elbow.scale.setScalar(.062); elbow.position.set(side * .075, -.2, .36); g.add(elbow);
    g.add(tube([[side * .075, -.2, .36], [side * .11, -.3, .5], [side * .13, -.42, .62]], .062, L.cloth, 8, 6));
    g.add(makeHand(L, side));
    return g;
  }
  function buildWeapons() {
    const L = ensureLib(), out = [];
    const mk = (build, grip, fore, tipZ) => {
      const g = new THREE.Group();
      const anim = build(g, L);
      const right = makeArm(L, 1); right.position.copy(grip); right.rotation.set(.1, -.12, -.06); g.add(right);
      const left = makeArm(L, -1); left.position.copy(fore); left.rotation.set(.24, .3, .28); g.add(left);
      const flash = sprite(0xffe0a0, .3, 0); flash.position.set(0, .03, tipZ); g.add(flash);
      const tip = new THREE.Object3D(); tip.position.set(0, .03, tipZ); g.add(tip);
      g.visible = false; vm.add(g);
      return { group: g, anim, right, left, flash, tip, grip, fore };
    };
    out.push(mk((g, L) => {
      const a = {};
      const stock = lathe([[0, 0], [.045, .04], [.05, .2], [.042, .38], [.03, .46], [0, .5]], L.wood, 10); stock.rotation.x = Math.PI / 2; stock.position.set(0, -.02, .22); g.add(stock);
      const rail = new THREE.Mesh(BOX, L.wood); rail.scale.set(.05, .045, .52); rail.position.set(0, .025, -.14); g.add(rail);
      const groove = new THREE.Mesh(BOX, L.iron); groove.scale.set(.018, .012, .5); groove.position.set(0, .05, -.15); g.add(groove);
      const butt = new THREE.Mesh(BOX, L.brass); butt.scale.set(.06, .1, .03); butt.position.set(0, -.02, .46); g.add(butt);
      const prod = new THREE.Mesh(BOX, L.iron); prod.scale.set(.075, .05, .05); prod.position.set(0, .03, -.36); g.add(prod);
      for (const s of [-1, 1]) { g.add(tube([[s * .04, .03, -.36], [s * .17, .045, -.34], [s * .27, .06, -.28]], .017, L.iron, 8, 6)); const cap = new THREE.Mesh(SPH_LO, L.brass); cap.scale.setScalar(.022); cap.position.set(s * .27, .06, -.28); g.add(cap); }
      const string = new THREE.Mesh(CYL, L.cloth); string.scale.set(.005, .54, .005); string.rotation.z = Math.PI / 2; string.position.set(0, .06, -.28); g.add(string); a.string = string;
      const stirrup = new THREE.Mesh(new THREE.TorusGeometry(.045, .009, 6, 14), L.brass); stirrup.position.set(0, .02, -.44); g.add(stirrup);
      const bolt = new THREE.Group();
      const shaft = new THREE.Mesh(CYL, L.wood); shaft.scale.set(.008, .34, .008); shaft.rotation.x = Math.PI / 2; bolt.add(shaft);
      const head = new THREE.Mesh(CONE, L.iron); head.scale.set(.016, .06, .016); head.rotation.x = -Math.PI / 2; head.position.z = -.2; bolt.add(head);
      for (const s of [-1, 1]) { const fl = new THREE.Mesh(BOX, L.cloth); fl.scale.set(.022, .003, .06); fl.position.set(s * .014, 0, .14); fl.rotation.z = s * .3; bolt.add(fl); }
      bolt.position.set(0, .062, -.16); g.add(bolt); a.bolt = bolt;
      const guard = new THREE.Mesh(new THREE.TorusGeometry(.032, .006, 5, 12, Math.PI), L.brass); guard.rotation.set(Math.PI / 2, 0, Math.PI); guard.position.set(0, -.045, .06); g.add(guard);
      const trigger = new THREE.Mesh(BOX, L.iron); trigger.scale.set(.008, .035, .01); trigger.position.set(0, -.04, .06); g.add(trigger);
      const grip = new THREE.Mesh(BOX, L.leather); grip.scale.set(.05, .14, .07); grip.position.set(0, -.1, .13); grip.rotation.x = .28; g.add(grip);
      const fore = new THREE.Mesh(BOX, L.wood); fore.scale.set(.05, .05, .18); fore.position.set(0, -.03, -.24); g.add(fore);
      for (let i = 0; i < 3; i++) { const rune = new THREE.Mesh(BOX, new THREE.MeshStandardMaterial({ color: 0x2a2018, emissive: 0xffc23d, emissiveIntensity: 1.5 })); rune.scale.set(.014, .006, .03); rune.position.set(0, .052, .04 - i * .09); g.add(rune); }
      const sight = new THREE.Mesh(BOX, L.brass); sight.scale.set(.008, .035, .008); sight.position.set(0, .085, -.3); g.add(sight);
      const bead = sprite(0xffc23d, .035, .9); bead.position.set(0, .105, -.3); g.add(bead);
      return a;
    }, new THREE.Vector3(.012, -.1, .14), new THREE.Vector3(-.03, -.05, -.24), -.5));
    out.push(mk((g, L) => {
      const a = {};
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(.032, .042, .44, 12), L.iron); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, .035, -.24); g.add(barrel);
      const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(.048, .036, .05, 12), L.brass); muzzle.rotation.x = Math.PI / 2; muzzle.position.set(0, .035, -.46); g.add(muzzle);
      for (let i = 0; i < 2; i++) { const band = new THREE.Mesh(new THREE.TorusGeometry(.042, .008, 6, 14), L.brass); band.position.set(0, .035, -.12 - i * .2); g.add(band); }
      const breech = new THREE.Mesh(BOX, L.iron); breech.scale.set(.07, .07, .12); breech.position.set(0, .03, .02); g.add(breech);
      const cell = new THREE.Mesh(SPH_LO, new THREE.MeshStandardMaterial({ color: 0x2a1005, emissive: 0xff5a26, emissiveIntensity: 2 })); cell.scale.setScalar(.032); cell.position.set(0, .055, .02); g.add(cell); a.cell = cell;
      const stock = lathe([[0, 0], [.05, .05], [.055, .22], [.04, .36], [0, .4]], L.wood, 10); stock.rotation.x = Math.PI / 2; stock.position.set(0, -.02, .1); g.add(stock);
      const grip = new THREE.Mesh(BOX, L.wood); grip.scale.set(.055, .17, .08); grip.position.set(0, -.12, .16); grip.rotation.x = .34; g.add(grip);
      const pommel = new THREE.Mesh(SPH_LO, L.brass); pommel.scale.set(.04, .03, .04); pommel.position.set(0, -.2, .21); g.add(pommel);
      const plate = new THREE.Mesh(BOX, L.brass); plate.scale.set(.012, .05, .11); plate.position.set(.04, .03, 0); g.add(plate);
      const hammer = new THREE.Group(); hammer.position.set(.048, .06, .02);
      hammer.add(tube([[0, 0, 0], [.012, .05, -.01], [.004, .08, -.04]], .011, L.iron, 6, 5));
      const flint = new THREE.Mesh(BOX, L.stone); flint.scale.set(.02, .02, .016); flint.position.set(.004, .085, -.045); hammer.add(flint);
      g.add(hammer); a.hammer = hammer;
      const frizzen = new THREE.Mesh(BOX, L.iron); frizzen.scale.set(.01, .05, .03); frizzen.position.set(.048, .075, -.06); frizzen.rotation.x = -.3; g.add(frizzen);
      const pan = new THREE.Mesh(CYL, L.brass); pan.scale.set(.022, .014, .022); pan.position.set(.045, .05, -.05); g.add(pan);
      const guard = new THREE.Mesh(new THREE.TorusGeometry(.034, .006, 5, 12, Math.PI), L.brass); guard.rotation.set(Math.PI / 2, 0, Math.PI); guard.position.set(0, -.05, .07); g.add(guard);
      const trigger = new THREE.Mesh(BOX, L.iron); trigger.scale.set(.008, .035, .01); trigger.position.set(0, -.045, .07); g.add(trigger);
      const ramrod = new THREE.Mesh(CYL, L.wood); ramrod.scale.set(.008, .34, .008); ramrod.rotation.x = Math.PI / 2; ramrod.position.set(0, -.01, -.24); g.add(ramrod);
      const sight = new THREE.Mesh(BOX, L.brass); sight.scale.set(.008, .028, .008); sight.position.set(0, .075, -.42); g.add(sight);
      return a;
    }, new THREE.Vector3(.012, -.13, .17), new THREE.Vector3(-.04, -.05, -.2), -.52));
    out.push(mk((g, L) => {
      const a = {};
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.022, .03, .62, 10), L.wood); shaft.rotation.x = Math.PI / 2; shaft.position.set(0, 0, -.1); g.add(shaft);
      const grip = new THREE.Mesh(CYL, L.leather); grip.scale.set(.032, .18, .032); grip.rotation.x = Math.PI / 2; grip.position.set(0, 0, .12); g.add(grip);
      for (let i = 0; i < 5; i++) { const wrap = new THREE.Mesh(new THREE.TorusGeometry(.033, .005, 5, 12), L.keratin); wrap.position.set(0, 0, .05 + i * .035); g.add(wrap); }
      const collar = new THREE.Mesh(CYL, L.brass); collar.scale.set(.036, .05, .036); collar.rotation.x = Math.PI / 2; collar.position.set(0, 0, -.3); g.add(collar);
      const crystalMat = new THREE.MeshStandardMaterial({ color: 0x1a1a26, roughness: .14, metalness: .3, emissive: 0xffd23d, emissiveIntensity: 2, flatShading: true });
      const crystal = new THREE.Mesh(OCTA, crystalMat); crystal.scale.set(.05, .09, .05); crystal.position.set(0, .03, -.44); g.add(crystal); a.crystal = crystal;
      for (let i = 0; i < 2; i++) { const shard = new THREE.Mesh(OCTA, crystalMat); shard.scale.set(.022, .045, .022); shard.position.set((i ? .04 : -.04), .012, -.4); shard.rotation.z = i ? -.4 : .4; g.add(shard); }
      for (let i = 0; i < 3; i++) { const ang = i / 3 * TAU, px = Math.sin(ang) * .055, py = .03 + Math.cos(ang) * .05;
        g.add(tube([[px * .4, py * .4, -.32], [px, py, -.4], [px * .55, py * .55, -.5]], .009, L.iron, 7, 5));
        const tip = new THREE.Mesh(SPH_LO, crystalMat); tip.scale.setScalar(.014); tip.position.set(px * .55, py * .55, -.5); g.add(tip); }
      const pommel = new THREE.Mesh(SPH_LO, L.brass); pommel.scale.setScalar(.032); pommel.position.set(0, 0, .24); g.add(pommel);
      g.add(tube([[.03, -.02, .2], [.05, -.07, .21], [.035, -.11, .2]], .005, L.brass, 6, 4));
      const charm = new THREE.Mesh(OCTA, crystalMat); charm.scale.setScalar(.018); charm.position.set(.035, -.125, .2); g.add(charm); a.charm = charm;
      return a;
    }, new THREE.Vector3(.012, -.075, .13), new THREE.Vector3(-.045, -.055, -.16), -.52));
    return out;
  }
  let muzzleT = 0; const vmSwayTarget = { x: 0, y: 0 };
  const enemyFx = new Map(), towerFx = new Map(), projFx = new Map();
  const shellGeo = new THREE.SphereGeometry(.16, 10, 8);

  function syncEntities(sim, alpha, dt) {
    const t = sim.time, seen = new Set();
    for (const e of sim.enemies) {
      seen.add(e.id); let fx = enemyFx.get(e.id);
      if (!fx) { fx = buildEnemy(e.type); scene.add(fx.root); enemyFx.set(e.id, fx); }
      const x = lerp(e.px, e.x, alpha), z = lerp(e.pz, e.z, alpha); let y = lerp(e.py, e.y, alpha);
      if (e.def.fly) y += Math.sin(t * 3 + e.phase) * .17;
      fx.root.position.set(x, y, z);
      fx.body.rotation.y = angLerp(fx.body.rotation.y, e.facing, Math.min(1, dt * 10));
      const ph = t * (e.def.speed * 2.7) + e.phase;
      fx.body.position.y = e.def.fly ? 0 : Math.abs(Math.sin(ph)) * .045;
      fx.legs.forEach((l, i) => { const s = Math.sin(ph + i * Math.PI); l.g.rotation.x = s * .55; if (l.knee) l.knee.rotation.x = Math.max(0, -s) * .7; });
      fx.arms.forEach((a, i) => { const s = Math.sin(ph + i * Math.PI + 1); a.g.rotation.x = s * .4 - (e.type === 'imp' ? .5 : 0); if (a.knee) a.knee.rotation.x = -.35 - Math.abs(s) * .3; });
      fx.wings.forEach((w, i) => { w.rotation.z = Math.sin(t * 13 + e.phase) * (i ? .55 : -.55); w.rotation.y = Math.sin(t * 13 + e.phase) * .18; });
      fx.tails.forEach((tl, i) => { tl.rotation.y = Math.sin(t * 3.4 + e.phase + i * .8) * .28; tl.rotation.x = Math.sin(t * 2.2 + e.phase) * .1; });
      fx.jaws.forEach(j => { j.rotation.x = Math.abs(Math.sin(t * 2.4 + e.phase)) * .18; });
      if (e.type === 'slime' || e.type === 'slimelet') { const k = 1 + Math.sin(t * 4.2 + e.phase) * .08; fx.body.scale.set(1 / k, k, 1 / k); }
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
      if (fx.crown) { fx.crown.position.y = fx.height + .7 + Math.sin(t * 1.6 + tw.id) * .07; fx.crown.rotation.y = Math.sin(t * .7 + tw.id) * .25; }
      fx.anim.necks.forEach((n, i) => { n.head.rotation.x = Math.sin(t * 2 + i * 2) * .1; n.head.rotation.y = Math.sin(t * 1.4 + i) * .16; });
      fx.anim.wings.forEach((w, i) => { const s = i % 2 ? 1 : -1; w.rotation.z = s * (.28 + Math.sin(t * 2.6 + i) * .14); });
      fx.anim.tails.forEach(tl => { tl.rotation.y = Math.sin(t * 2 + tw.id) * .16; });
      fx.anim.arms.forEach((a, i) => { a.rotation.x = Math.sin(t * 1.5 + i) * .08; });
      fx.anim.jaws.forEach(j => { j.rotation.x = -Math.PI / 2 + fx.recoil * .45; });
      if (fx.anim.breathe) fx.anim.breathe.scale.y = .96 + Math.sin(t * 1.2 + tw.id) * .035;
      if (tw.kind === 'hydra' && fx.anim.necks.length > 1 && Math.random() < dt * .7) { const pa = new THREE.Vector3(), pb = new THREE.Vector3(); fx.anim.necks[0].head.getWorldPosition(pa); fx.anim.necks[fx.anim.necks.length - 1].head.getWorldPosition(pb); spawnBeam([pa, pb], 0xfff0b0); }
      if (tw.kind === 'wyvern' && Math.random() < dt * 1.3) spawnP(tw.x, tw.padY + 1.2, tw.z, (Math.random() - .5), 1.2, (Math.random() - .5), 0xff5a26, .3, .5, -1);
      if (tw.kind === 'golem' && Math.random() < dt * 1.1) spawnP(tw.x + (Math.random() - .5), tw.padY + .6, tw.z + (Math.random() - .5), (Math.random() - .5) * .4, .3, (Math.random() - .5) * .4, 0x7fd4ff, .38, .8, 0);
      fx.flash.material.opacity = Math.max(0, fx.flash.material.opacity - dt * 12);
      if (tw.hp !== fx.lastHp) { fx.lastHp = tw.hp; fx.bar.draw(tw.hp / tw.maxHp); }
      fx.bar.sp.visible = tw.hp < tw.maxHp;
    }
    for (const [id, fx] of towerFx) if (!seenT.has(id)) { scene.remove(fx.grp); towerFx.delete(id); }
    const seenP = new Set();
    for (const pr of sim.projectiles) {
      seenP.add(pr.id); let fx = projFx.get(pr.id);
      if (!fx) { const m = new THREE.Mesh(shellGeo, new THREE.MeshStandardMaterial({ color: 0x2a1005, emissive: pr.color, emissiveIntensity: 1.9 })); m.add(sprite(pr.color, .65, .55)); scene.add(m); fx = { m }; projFx.set(pr.id, fx); }
      fx.m.position.set(lerp(pr.px, pr.x, alpha), lerp(pr.py, pr.y, alpha), lerp(pr.pz, pr.z, alpha));
      fx.m.rotation.x += dt * 9;
      if (Math.random() < .4) spawnP(fx.m.position.x, fx.m.position.y, fx.m.position.z, 0, .3, 0, 0xff5a26, .3, .3, 0);
    }
    for (const [id, fx] of projFx) if (!seenP.has(id)) { scene.remove(fx.m); fx.m.material.dispose(); projFx.delete(id); }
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
      gh.grp.visible = true; gh.grp.position.set(pad.x, pad.y + .22, pad.z); gh.grp.rotation.y = clock * .5;
      for (const rec of gh.mats) { rec.m.color.copy(rec.c); if (rec.e) rec.m.emissive.copy(rec.e); if (!g.valid) { rec.m.color.lerp(red, .6); if (rec.e) rec.m.emissive.lerp(red, .7); } }
      const range = BAL.defenders[g.kind].range;
      rangeRing.visible = rangeFill.visible = true; rangeRing.position.set(pad.x, pad.y + .25, pad.z); rangeFill.position.set(pad.x, pad.y + .24, pad.z);
      rangeRing.scale.setScalar(range); rangeFill.scale.setScalar(range);
      const col = g.valid ? BAL.defenders[g.kind].color : 0xff4444; rangeRing.material.color.set(col); rangeFill.material.color.set(col);
      rangeRing.material.opacity = .48 + Math.sin(clock * 6) * .14;
      focusMark.visible = false;
    } else {
      const f = sim.towers.find(tt => tt.id === sim.focusId);
      if (f) {
        const hold = clamp(sim.focusHold / 1.6, 0, 1);
        rangeRing.visible = rangeFill.visible = true;
        rangeRing.position.set(f.x, f.padY + .25, f.z); rangeFill.position.set(f.x, f.padY + .24, f.z);
        rangeRing.scale.setScalar(f.stats.range); rangeFill.scale.setScalar(f.stats.range);
        rangeRing.material.color.set(f.def.color); rangeFill.material.color.set(f.def.color);
        rangeRing.material.opacity = .3 + hold * .3 + Math.sin(clock * 5) * .08;
        focusMark.visible = true;
        focusMark.position.set(f.x, f.padY + 3.2 + Math.sin(clock * 2.6) * .1, f.z);
        focusMark.material.opacity = .35 + hold * .55;
        focusMark.material.color.set(f.def.color);
      } else { rangeRing.visible = rangeFill.visible = false; focusMark.visible = false; }
    }
  }

  let _spawn = { x: 0, z: 12 }, _wIdx = 0;
  function event(e) {
    const CP = coreRefs.core ? coreRefs.core.position : { x: 0, y: 0, z: 0 };
    switch (e.type) {
      case 'shot': { if (guns) { const w = guns[_wIdx]; w.tip.getWorldPosition(tmpV); w.flash.material.opacity = .95; w.flash.material.rotation = Math.random() * TAU; if (w.anim.bolt) w.anim.bolt.visible = false; if (w.anim.hammer) w.anim.hammer.rotation.x = -.7; } else tmpV.copy(camera.position);
        spawnTracer(tmpV, tmpV2.set(e.to.x, e.to.y, e.to.z), e.color); muzzleT = .05; recoil = Math.min(1, recoil + .6); muzzleLight.color.set(e.color); muzzleLight.position.copy(tmpV); muzzleLight.intensity = 22; burst(e.to, e.world ? 0xd9b088 : 0xffd9a0, e.world ? 4 : 6, 2.2, .3, .25, 5); trauma = Math.min(1, trauma + .04); break; }
      case 'enemyHit': spawnNum(e.pos, String(e.dmg), e.crit ? '#ffc23d' : '#f6ecd8', e.crit); burst(e.pos, 0xd98a6a, 5, 2.5, .35, .3, 4); break;
      case 'enemyDeath': { const def = BAL.enemies[e.kind]; burst(e.pos, def.color, e.boss ? 54 : 15, e.boss ? 7 : 4, .5, .6, 5); spawnDebris(e.pos, def.color, e.boss ? 9 : 4); spawnRing({ x: e.pos.x, y: 0, z: e.pos.z }, e.boss ? 5.6 : 1.5, def.color, .45); if (e.boss) trauma = Math.min(1, trauma + .5); break; }
      case 'towerShot': { const fx = [...towerFx.values()].find(f => Math.hypot(f.grp.position.x - e.pos.x, f.grp.position.z - e.pos.z) < 1.6); if (fx) { fx.flash.material.opacity = .8; fx.flash.scale.setScalar(.55 + Math.random() * .35); fx.recoil = 1; } burst(e.pos, 0xff5a26, 6, 1.5, .4, .35, 1); break; }
      case 'splash': burst(e.pos, 0xff5a26, e.small ? 12 : 24, e.small ? 3.5 : 5.5, .6, .55, 6); burst(e.pos, 0xffc23d, e.small ? 5 : 9, 3, .4, .4, 3); spawnRing(e.pos, e.r, 0xff5a26, .5); trauma = Math.min(1, trauma + (e.small ? .08 : .14)); break;
      case 'cryo': spawnRing(e.pos, e.r, 0x7fd4ff, .6); burst(e.pos, 0x7fd4ff, 9, 2.5, .4, .5, .5); break;
      case 'chain': spawnBeam(e.pts, 0xfff0b0); e.pts.slice(1).forEach(p => burst(p, 0xffd23d, 5, 2.5, .35, .3, 3)); break;
      case 'place': spawnRing(e.pos, 2.4, BAL.defenders[e.kind].color, .55); burst(e.pos, 0xd9b088, 13, 3, .4, .5, 3); spawnFlash(e.pos, 2.4, 2.9, 2.4, 0xe6e2ea, .4); bake(); break;
      case 'upgrade': spawnFlash(e.pos, 2.5, 3, 2.5, 0xe6e2ea, .45); burst(e.pos, 0xffffff, 16, 3, .4, .6, -1); spawnRing(e.pos, 2.6, BAL.defenders[e.kind].color, .5); burst(e.pos, 0x8fe08a, 9, 2, .4, .6, -1); bake(); break;
      case 'tierUp': spawnFlash(e.pos, 3, 3.8, 3, 0xf0ecf4, .6); burst(e.pos, 0xffffff, 28, 4.5, .45, .8, -1); burst(e.pos, BAL.defenders[e.kind].color, 24, 5, .5, .8, -1); spawnRing(e.pos, 3.5, BAL.defenders[e.kind].color, .8); trauma = Math.min(1, trauma + .15); bake(); break;
      case 'salvage': spawnRing(e.pos, 2.2, 0xffc23d, .4); burst(e.pos, 0xffc23d, 11, 2.5, .4, .5, 2); bake(); break;
      case 'towerDown': burst(e.pos, 0xd9b088, 22, 5, .5, .6, 6); spawnDebris(e.pos, BAL.defenders[e.kind].color, 6); spawnRing(e.pos, 2.8, 0xff4444, .5); trauma = Math.min(1, trauma + .22); bake(); break;
      case 'towerHit': burst({ x: e.pos.x, y: (e.pos.y || 0) + 1.2, z: e.pos.z }, 0xffc23d, 4, 2, .3, .3, 4); break;
      case 'stomp': spawnRing(e.pos, e.r, 0xc050ff, .5); trauma = Math.min(1, trauma + .08); break;
      case 'coreHit': coreFlashT = .5; trauma = Math.min(1, trauma + .55); spawnRing({ x: CP.x, y: .3, z: CP.z }, 6.4, 0xff4444, .6); burst({ x: CP.x, y: 3.2, z: CP.z }, 0xff4444, 18, 4, .5, .5, 3); break;
      case 'playerDown': trauma = Math.min(1, trauma + .6); break;
      case 'respawn': spawnRing({ x: _spawn.x, y: 0, z: _spawn.z }, 2.4, 0xffb347, .6); break;
      case 'fell': trauma = Math.min(1, trauma + .4); break;
      case 'dash': trauma = Math.min(1, trauma + .06); break;
      case 'land': burst(e.pos, 0xa89880, 7, 1.8, .35, .35, 2); landDip = .12; break;
      case 'jump': burst({ x: camera.position.x, y: camera.position.y - 1.5, z: camera.position.z }, 0xa89880, 4, 1.2, .3, .3, 2); break;
      case 'spawn': gatePulse[e.gate] = 1; spawnRing(e.pos, 2.2, currentLevel.palette.lane, .5); if (e.boss) trauma = Math.min(1, trauma + .3); break;
      case 'brood': burst(e.pos, 0xc050ff, 7, 2.5, .35, .4, 3); break;
      case 'victory': for (let i = 0; i < 8; i++) fireworks.push({ t: i * .3, pos: { x: CP.x + (Math.random() - .5) * 18, y: 6 + Math.random() * 5, z: CP.z + (Math.random() - .5) * 18 }, color: [0xffc23d, 0xffb347, 0x9ccb5a, 0x7fd4ff][i % 4] }); break;
      case 'defeat': burst({ x: CP.x, y: 3.2, z: CP.z }, 0xff4444, 64, 8, .7, 1, 4); spawnRing({ x: CP.x, y: .3, z: CP.z }, 11, 0xff4444, 1); trauma = 1; break;
    }
  }
  function updateCamera(sim, alpha, dt, mode) {
    const p = sim.player, P = BAL.player; _spawn = sim.spawn; _wIdx = p.wIdx; const C = sim.corePos;
    if (mode === 'title') { const R = Math.max(sim.bounds.w, sim.bounds.d) * .82, a = clock * .07; camera.position.set(C.x + Math.sin(a) * R, 8 + Math.sin(clock * .2) * 1.3, C.z + Math.cos(a) * R); camera.lookAt(C.x, 2.8, C.z); vm.visible = false; if (Math.abs(camera.fov - 62) > .05) { camera.fov = 62; camera.updateProjectionMatrix(); } return; }
    vm.visible = true;
    if (!guns) guns = buildWeapons();
    const x = lerp(p.px, p.x, alpha), z = lerp(p.pz, p.z, alpha), feet = lerp(p.pfeet, p.feet, alpha);
    camY += ((feet + (p.deadT > 0 ? .5 : P.eye)) - camY) * Math.min(1, dt * 14);
    landDip = Math.max(0, landDip - dt * .6); trauma = Math.max(0, trauma - dt * 1.7);
    const sh = trauma * trauma, bobY = p.grounded && p.moving && p.deadT <= 0 ? Math.sin(p.walkT * 17) * .026 * (1 - p.ads * .7) : 0;
    camera.position.set(x + (Math.random() - .5) * sh * .3, camY + bobY - landDip + (Math.random() - .5) * sh * .3, z + (Math.random() - .5) * sh * .3);
    camera.rotation.y = p.yaw + (Math.random() - .5) * sh * .05;
    camera.rotation.x = p.pitch + (Math.random() - .5) * sh * .05 + recoil * .012;
    const strafe = (p.vx * Math.cos(p.yaw) - p.vz * Math.sin(p.yaw)) / P.walk;
    camera.rotation.z = -strafe * .018 + (p.dashT > 0 ? .05 : 0) + (p.deadT > 0 ? .35 : 0) + (Math.random() - .5) * sh * .04;
    const WS = BAL.weaponShared, tf = baseFov * (1 - (1 - WS.adsZoom) * p.ads) + (p.dashT > 0 ? 6 : 0);
    if (Math.abs(camera.fov - tf) > .02) { camera.fov += (tf - camera.fov) * Math.min(1, dt * 12); camera.updateProjectionMatrix(); }
    recoil = Math.max(0, recoil - dt * 9);
    const adsT = p.ads, build = sim.buildMode ? 1 : 0;
    vmSwayX += ((-vmSwayTarget.x) - vmSwayX) * Math.min(1, dt * 8); vmSwayY += ((-vmSwayTarget.y) - vmSwayY) * Math.min(1, dt * 8);
    vmSwayTarget.x *= Math.max(0, 1 - dt * 10); vmSwayTarget.y *= Math.max(0, 1 - dt * 10);
    const bobX = p.grounded && p.moving ? Math.sin(p.walkT * 8.5) * .011 * (1 - adsT * .85) : 0;
    const ws = p.weapons[p.wIdx], W = BAL.weapons[p.wIdx];
    const rl = ws.reloading ? Math.min(1, ws.reloadT / W.reload) : 0;
    const reloadDip = ws.reloading ? Math.sin(rl * Math.PI) : 0;
    guns.forEach((gun, i) => {
      const on = i === p.wIdx; gun.group.visible = on; if (!on) return;
      const hip = { x: .28, y: -.26, z: -.5 }, ads = { x: 0, y: -.15, z: -.34 };
      gun.group.position.set(lerp(hip.x, ads.x, adsT) + bobX + vmSwayX * .02,
        lerp(hip.y, ads.y, adsT) + Math.abs(Math.sin(p.walkT * 17)) * .008 * (1 - adsT) - build * .13 - reloadDip * .09 + vmSwayY * .02,
        lerp(hip.z, ads.z, adsT) + recoil * .07);
      gun.group.rotation.x = recoil * .1 - build * .38 - reloadDip * .5;
      gun.group.rotation.y = (1 - adsT) * .04 + vmSwayX * .03 + reloadDip * .22;
      gun.group.rotation.z = (p.dashT > 0 ? .1 : 0) + reloadDip * .16;
      gun.left.position.set(gun.fore.x - reloadDip * .07, gun.fore.y - reloadDip * .12, gun.fore.z + reloadDip * .16);
      gun.left.rotation.set(.24 + reloadDip * .7, .3 - reloadDip * .5, .28 + reloadDip * .4);
      gun.right.rotation.set(.1 - recoil * .12, -.12, -.06 - recoil * .05);
      const a = gun.anim;
      if (a.bolt) a.bolt.visible = ws.ammo > 0 && !ws.reloading;
      if (a.string) a.string.position.z = -.28 + (ws.ammo > 0 ? 0 : .07) + recoil * .05;
      if (a.hammer) a.hammer.rotation.x += (0 - a.hammer.rotation.x) * Math.min(1, dt * 7);
      if (a.cell) a.cell.material.emissiveIntensity = 1.2 + (ws.ammo / W.mag) * 1.4 + Math.sin(clock * 6) * .2;
      if (a.crystal) { a.crystal.rotation.y = clock * 1.4; a.crystal.material.emissiveIntensity = 1.5 + Math.sin(clock * 5) * .4 + recoil; }
      if (a.charm) a.charm.rotation.y = clock * 2;
      gun.flash.material.opacity = Math.max(0, gun.flash.material.opacity - dt * 16);
      gun.flash.scale.setScalar(.24 + Math.random() * .16);
    });
    guns[p.wIdx].tip.getWorldPosition(tmpV); muzzleLight.position.copy(tmpV);
    muzzleT = Math.max(0, muzzleT - dt);
    muzzleLight.intensity = Math.max(0, muzzleLight.intensity - dt * 240);
    if (p.deadT > 0) vm.visible = false;
  }
  let emberT = 0;
  function render(sim, alpha, dt, mode) {
    clock += dt; const c = coreRefs;
    if (c.crystal) {
      c.crystal.rotation.y = clock * .5; c.crystal.position.y = 3.2 + Math.sin(clock * 1.1) * .11;
      c.c2.rotation.y = -clock * .4; c.c3.rotation.y = clock * .35;
      c.ring.rotation.z = clock * .5; c.ring.rotation.x = Math.sin(clock * .3) * .5;
      c.dots.rotation.y -= dt * .25; c.dots.userData.mat.emissiveIntensity = .9 + Math.sin(clock * 2.2) * .3;
      coreFlashT = Math.max(0, coreFlashT - dt);
      const f = sim.core.hp / sim.core.max;
      c.mat.emissiveIntensity = 1.6 + Math.sin(clock * 2.2) * .35 + coreFlashT * 4;
      c.mat.emissive.set(coreFlashT > 0 ? 0xff2e2e : c.color);
      c.light.intensity = 95 + Math.sin(clock * 2.2) * 20 + coreFlashT * 190;
      c.glow.material.opacity = .26 + Math.sin(clock * 2.2) * .07 + coreFlashT * .4;
      const hb = Math.round(f * 40); if (hb !== c.hpLast) { c.hpLast = hb; updateCoreRing(f); }
    }
    torchSprites.forEach((fl, i) => { const f = .55 + Math.sin(clock * 9 + i * 2.1) * .12 + Math.sin(clock * 23 + i) * .08; fl.material.opacity = f; fl.scale.setScalar(.85 + Math.sin(clock * 11 + i) * .12); });
    torchLights.forEach((l, i) => { l.intensity = i < 4 && i < torchPos.length ? 38 + Math.sin(clock * 9 + i * 2.1) * 7 + Math.sin(clock * 23 + i) * 4 : 0; });
    emberT -= dt; if (emberT <= 0 && quality !== 'low' && torchPos.length) { emberT = .18; const tp = torchPos[(Math.random() * torchPos.length) | 0]; spawnP(tp.x + (Math.random() - .5) * .25, 2.5, tp.z + (Math.random() - .5) * .25, (Math.random() - .5) * .3, 1 + Math.random(), (Math.random() - .5) * .3, 0xffa855, .26, .9, -.4); }
    for (let i = 0; i < gateU.length; i++) { gateU[i].uTime.value = clock; gatePulse[i] = Math.max(0, gatePulse[i] - dt * 1.5); const tgt = (sim.gatesActive[i] && sim.state === 'combat' ? .6 : .1) + gatePulse[i]; gateU[i].uActive.value += (tgt - gateU[i].uActive.value) * Math.min(1, dt * 5); }
    for (const tex of laneTexes) tex.offset.x -= dt * .45;
    if (waterMesh) waterMesh.material.opacity = .38 + Math.sin(clock * .8) * .06;
    if (quality !== 'low') { for (let i = 0; i < dustN; i++) { const b = dustBase[i]; dustPos[i * 3] = b.x + Math.sin(clock * .16 + b.ph) * 1.1; dustPos[i * 3 + 1] = b.y + Math.sin(clock * .3 + b.ph * 2) * .7; dustPos[i * 3 + 2] = b.z + Math.cos(clock * .13 + b.ph) * 1.1; } dustGeo.attributes.position.needsUpdate = true; }
    for (let i = fireworks.length - 1; i >= 0; i--) { fireworks[i].t -= dt; if (fireworks[i].t <= 0) { burst(fireworks[i].pos, fireworks[i].color, 30, 6, .5, .9, 3); fireworks.splice(i, 1); } }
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
  setupComposer(); resize();
  return { render, event, reset, resize, setQuality, setLevel, hasLevel, setFov(f) { baseFov = f; }, addSway(x, y) { vmSwayTarget.x = clamp(vmSwayTarget.x + x * 2.4, -1, 1); vmSwayTarget.y = clamp(vmSwayTarget.y + y * 2.4, -1, 1); }, shake(v) { trauma = Math.min(1, trauma + v); }, renderer };
}
