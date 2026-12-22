// ============================================================
// TITANHOLD — Three.js renderer. Rebuildable per-map worlds,
// Titan form visuals, pooled FX, baked shadows, bloom pipeline.
// ============================================================
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { BAL } from './balance.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
function angLerp(a, b, t) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return a + d * t; }
function canvasTex(size, draw, repeat) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}

export function createGfx(canvas, settings) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0a0d1f, 0.0135);
  const camera = new THREE.PerspectiveCamera(settings.fov, 1, 0.08, 420);
  camera.rotation.order = 'YXZ';
  scene.add(camera);
  let baseFov = settings.fov, quality = settings.quality, useBloom = quality !== 'low';
  let composer = null, bloomPass = null;
  let clock = 0, trauma = 0, camY = BAL.player.eye, landDip = 0, recoil = 0, vmSwayX = 0, vmSwayY = 0;
  const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();
  const std = (color, rough = 0.85, metal = 0.15, emissive = 0x000000, ei = 1) =>
    new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive, emissiveIntensity: ei, flatShading: true });
  const glowTex = canvasTex(128, (g, s) => { const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s); });
  const blobTex = canvasTex(128, (g, s) => { const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); gr.addColorStop(0, 'rgba(0,0,0,.7)'); gr.addColorStop(0.7, 'rgba(0,0,0,.3)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s); });
  const sprite = (color, scale, opacity = 1) => { const m = new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }); const sp = new THREE.Sprite(m); sp.scale.setScalar(scale); return sp; };

  // ---- global lights / sky / stars / dust ----
  const hemi = new THREE.HemisphereLight(0x3a4a8a, 0x2a1430, 0.55); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffb37a, 1.7);
  key.position.set(30, 44, -22); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -46; key.shadow.camera.right = 46; key.shadow.camera.top = 46; key.shadow.camera.bottom = -46;
  key.shadow.camera.near = 5; key.shadow.camera.far = 140; key.shadow.bias = -0.0006;
  scene.add(key); scene.add(key.target);
  const rim = new THREE.DirectionalLight(0x3ae7ff, 0.65); rim.position.set(-26, 20, 32); scene.add(rim);
  const rim2 = new THREE.DirectionalLight(0xff3d8e, 0.4); rim2.position.set(0, 14, -40); scene.add(rim2);
  const skyU = { uTop: { value: new THREE.Color(0.016, 0.022, 0.055) }, uMid: { value: new THREE.Color(0.06, 0.07, 0.16) }, uHor: { value: new THREE.Color(0.14, 0.05, 0.13) }, uEmber: { value: new THREE.Color(1, 0.32, 0.1) } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 vP; uniform vec3 uTop,uMid,uHor,uEmber;
      void main(){ float h=normalize(vP).y; vec3 c=mix(uHor,uMid,smoothstep(-.05,.25,h)); c=mix(c,uTop,smoothstep(.25,.8,h));
        c+=uEmber*pow(max(0.,1.-abs(h+.02)*5.5),3.)*.22; gl_FragColor=vec4(c,1.); }`,
  }));
  scene.add(sky);
  {
    const starGeo = new THREE.BufferGeometry();
    const sp = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i++) { const a = Math.random() * TAU, e = Math.random() * Math.PI * 0.48 + 0.04, r = 270; sp[i * 3] = Math.cos(a) * Math.cos(e) * r; sp[i * 3 + 1] = Math.sin(e) * r; sp[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r; }
    starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0x9fb4ff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.75, fog: false, blending: THREE.AdditiveBlending, depthWrite: false })));
    const mono = std(0x0d1226, 0.95, 0);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU + 0.3, r = 100 + Math.random() * 60, h = 18 + Math.random() * 46;
      const m = new THREE.Mesh(new THREE.BoxGeometry(6 + Math.random() * 8, h, 6), mono);
      m.position.set(Math.sin(a) * r, h / 2 - 2, Math.cos(a) * r); m.rotation.y = Math.random() * TAU; scene.add(m);
    }
    const halo = new THREE.Mesh(new THREE.TorusGeometry(52, 1.6, 8, 64), std(0x131a36, 0.9, 0.1, 0xff6a2b, 0.25));
    halo.position.set(10, 26, -150); halo.rotation.x = 1.25; halo.rotation.z = 0.4; scene.add(halo);
  }
  const dustN = 320;
  const dustGeo = new THREE.BufferGeometry();
  const dustPos = new Float32Array(dustN * 3), dustBase = [];
  for (let i = 0; i < dustN; i++) { const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * 34; const x = Math.sin(a) * r, y = Math.random() * 9 + 0.3, z = Math.cos(a) * r; dustPos[i * 3] = x; dustPos[i * 3 + 1] = y; dustPos[i * 3 + 2] = z; dustBase.push({ x, y, z, ph: Math.random() * TAU }); }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0x6f86e8, size: 0.06, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
  scene.add(dust);
  function bake() { renderer.shadowMap.needsUpdate = true; }

  // ---- particles ----
  const PMAX = 1400;
  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(PMAX * 3), pCol = new Float32Array(PMAX * 3), pSize = new Float32Array(PMAX), pLife = new Float32Array(PMAX);
  const pVel = new Float32Array(PMAX * 3), pMax = new Float32Array(PMAX), pGrav = new Float32Array(PMAX);
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('aColor', new THREE.BufferAttribute(pCol, 3));
  pGeo.setAttribute('aSize', new THREE.BufferAttribute(pSize, 1));
  pGeo.setAttribute('aLife', new THREE.BufferAttribute(pLife, 1));
  const pMat = new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, uniforms: { uPR: { value: 1 } },
    vertexShader: `attribute float aSize; attribute float aLife; attribute vec3 aColor; varying float vL; varying vec3 vC; uniform float uPR;
      void main(){ vL=aLife; vC=aColor; vec4 mv=modelViewMatrix*vec4(position,1.); float s=aSize*uPR*(260./max(1.,-mv.z))*smoothstep(0.,.12,aLife); gl_PointSize=min(s,90.*uPR); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying float vL; varying vec3 vC; void main(){ vec2 p=gl_PointCoord*2.-1.; float d=dot(p,p); if(d>1.) discard; float a=(1.-d)*(1.-d)*vL; gl_FragColor=vec4(vC*(1.+vL*1.4),a); }`,
  });
  const points = new THREE.Points(pGeo, pMat); points.frustumCulled = false; scene.add(points);
  let pCursor = 0;
  const tmpC = new THREE.Color();
  function spawnP(x, y, z, vx, vy, vz, color, size, life, grav = 0) {
    const i = pCursor; pCursor = (pCursor + 1) % PMAX;
    pPos[i * 3] = x; pPos[i * 3 + 1] = y; pPos[i * 3 + 2] = z;
    pVel[i * 3] = vx; pVel[i * 3 + 1] = vy; pVel[i * 3 + 2] = vz;
    tmpC.set(color); pCol[i * 3] = tmpC.r; pCol[i * 3 + 1] = tmpC.g; pCol[i * 3 + 2] = tmpC.b;
    pSize[i] = size; pLife[i] = 1; pMax[i] = life; pGrav[i] = grav;
  }
  function burst(pos, color, n, speed, size, life, grav = 4, up = 0.5) {
    n = quality === 'low' ? Math.ceil(n / 2) : n;
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU, e = (Math.random() - 0.5) * Math.PI; const sp = speed * (0.4 + Math.random() * 0.6); spawnP(pos.x, pos.y, pos.z, Math.cos(a) * Math.cos(e) * sp, Math.abs(Math.sin(e)) * sp * up + speed * 0.25, Math.sin(a) * Math.cos(e) * sp, color, size * (0.6 + Math.random() * 0.8), life * (0.6 + Math.random() * 0.7), grav); }
  }
  function updateParticles(dt) {
    for (let i = 0; i < PMAX; i++) {
      if (pLife[i] <= 0) continue;
      pLife[i] -= dt / pMax[i];
      if (pLife[i] <= 0) { pLife[i] = 0; continue; }
      pVel[i * 3 + 1] -= pGrav[i] * dt;
      pPos[i * 3] += pVel[i * 3] * dt; pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt; pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
      if (pPos[i * 3 + 1] < 0.03 && pGrav[i] > 0) { pPos[i * 3 + 1] = 0.03; pVel[i * 3 + 1] *= -0.35; }
    }
    pGeo.attributes.position.needsUpdate = true; pGeo.attributes.aLife.needsUpdate = true;
    pGeo.attributes.aColor.needsUpdate = true; pGeo.attributes.aSize.needsUpdate = true;
  }
  const rings = [];
  const ringGeo = new THREE.RingGeometry(0.88, 1, 48);
  for (let i = 0; i < 16; i++) { const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); rings.push({ m, t: 0, dur: 0, r: 1 }); }
  function spawnRing(pos, r, color, dur = 0.5, y = 0.06) { const fx = rings.find(f => !f.m.visible) || rings[0]; fx.m.visible = true; fx.t = 0; fx.dur = dur; fx.r = r; fx.m.position.set(pos.x, (pos.y || 0) + y, pos.z); fx.m.material.color.set(color); }
  const tracers = [];
  const tracerGeo = new THREE.BoxGeometry(1, 1, 1);
  for (let i = 0; i < 24; i++) { const m = new THREE.Mesh(tracerGeo, new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); m.visible = false; scene.add(m); tracers.push({ m, t: 0 }); }
  function spawnTracer(a, b, color = 0x9fe8ff) { const fx = tracers.find(f => !f.m.visible) || tracers[0]; const len = a.distanceTo(b); if (len < 0.1) return; fx.m.visible = true; fx.t = 0.07; fx.m.position.copy(a).add(b).multiplyScalar(0.5); fx.m.scale.set(0.03, 0.03, len); fx.m.lookAt(b); fx.m.material.color.set(color); fx.m.material.opacity = 0.9; }
  const beams = [];
  for (let i = 0; i < 12; i++) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(60 * 3), 3)); const m = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xc9b0ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); m.visible = false; m.frustumCulled = false; scene.add(m); beams.push({ m, t: 0 }); }
  function spawnBeam(pts, color) {
    const fx = beams.find(f => !f.m.visible) || beams[0];
    const arr = fx.m.geometry.attributes.position.array;
    let n = 0;
    for (let i = 0; i < pts.length - 1 && n < 58; i++) { const a = pts[i], b = pts[i + 1];
      for (let k = 0; k < 4 && n < 59; k++) { const t = k / 4; const jx = k === 0 ? 0 : (Math.random() - 0.5) * 0.5, jy = k === 0 ? 0 : (Math.random() - 0.5) * 0.5, jz = k === 0 ? 0 : (Math.random() - 0.5) * 0.5; arr[n * 3] = lerp(a.x, b.x, t) + jx; arr[n * 3 + 1] = lerp(a.y, b.y, t) + jy; arr[n * 3 + 2] = lerp(a.z, b.z, t) + jz; n++; } }
    const lp = pts[pts.length - 1]; arr[n * 3] = lp.x; arr[n * 3 + 1] = lp.y; arr[n * 3 + 2] = lp.z; n++;
    fx.m.geometry.setDrawRange(0, n); fx.m.geometry.attributes.position.needsUpdate = true;
    fx.m.material.color.set(color); fx.m.material.opacity = 1; fx.m.visible = true; fx.t = 0.13;
  }
  const nums = [];
  for (let i = 0; i < 24; i++) { const c = document.createElement('canvas'); c.width = 128; c.height = 64; const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, depthTest: false })); sp.scale.set(1.15, 0.575, 1); sp.visible = false; sp.renderOrder = 30; scene.add(sp); nums.push({ sp, c, tex, t: 0, vy: 0 }); }
  function spawnNum(pos, text, color, big) {
    const fx = nums.find(f => !f.sp.visible) || nums[0];
    const g = fx.c.getContext('2d'); g.clearRect(0, 0, 128, 64);
    g.font = `700 ${big ? 46 : 38}px "Chakra Petch", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 7; g.strokeStyle = 'rgba(5,8,18,.9)'; g.strokeText(text, 64, 32); g.fillStyle = color; g.fillText(text, 64, 32);
    fx.tex.needsUpdate = true;
    fx.sp.position.set(pos.x + (Math.random() - 0.5) * 0.5, pos.y + 0.4, pos.z + (Math.random() - 0.5) * 0.5);
    fx.sp.visible = true; fx.t = 0.75; fx.vy = 1.4; fx.sp.material.opacity = 1;
    fx.sp.scale.set(big ? 1.5 : 1.1, big ? 0.75 : 0.55, 1);
  }
  const debris = [];
  const debGeo = new THREE.BoxGeometry(0.15, 0.15, 0.15);
  for (let i = 0; i < 22; i++) { const m = new THREE.Mesh(debGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, flatShading: true })); m.visible = false; scene.add(m); debris.push({ m, t: 0, vx: 0, vy: 0, vz: 0, rx: 0, rz: 0 }); }
  function spawnDebris(pos, color, n) { for (let i = 0; i < n; i++) { const fx = debris.find(f => !f.m.visible) || debris[0]; fx.m.visible = true; fx.t = 0.9; fx.m.position.set(pos.x, pos.y + 0.4, pos.z); fx.m.material.color.set(color); fx.m.scale.setScalar(0.7 + Math.random() * 1.1); const a = Math.random() * TAU, sp = 2 + Math.random() * 3.5; fx.vx = Math.cos(a) * sp; fx.vz = Math.sin(a) * sp; fx.vy = 3 + Math.random() * 3; fx.rx = (Math.random() - 0.5) * 12; fx.rz = (Math.random() - 0.5) * 12; } }
  const muzzleLight = new THREE.PointLight(0x9fe8ff, 0, 10, 2); scene.add(muzzleLight);
  let coreFlashT = 0, shieldT = 0;
  const fireworks = [];

  // ---- rebuildable world ----
  const world = new THREE.Group(); scene.add(world);
  let worldDisposables = [];
  let padRims = [], laneTexes = [], gateUniforms = [], gatePulse = [];
  let coreRefs = {};
  let currentMap = BAL.maps[0], currentTitan = BAL.titans[0];
  const EG = { sphere: new THREE.SphereGeometry(1, 10, 8), box: new THREE.BoxGeometry(1, 1, 1), tetra: new THREE.TetrahedronGeometry(1, 0), cone: new THREE.ConeGeometry(1, 1, 6), torus: new THREE.TorusGeometry(1, 0.06, 6, 24) };
  function track(...objs) { worldDisposables.push(...objs); return objs[0]; }
  function makeRampGeo() {
    const w = 1, d = 1, h = 1;
    const Av = [0, 0, -w / 2], Bv = [0, 0, w / 2], Cv = [d, 0, w / 2], Dv = [d, 0, -w / 2], Ev = [d, h, -w / 2], Fv = [d, h, w / 2];
    const tris = [Av, Bv, Fv, Av, Fv, Ev, Dv, Ev, Fv, Dv, Fv, Cv, Av, Ev, Dv, Bv, Cv, Fv, Av, Dv, Cv, Av, Cv, Bv];
    const pos = new Float32Array(tris.length * 3);
    tris.forEach((v, i) => { pos[i * 3] = v[0]; pos[i * 3 + 1] = v[1]; pos[i * 3 + 2] = v[2]; });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.computeVertexNormals();
    return g;
  }
  const rampGeoBase = makeRampGeo();
  function clearWorld() {
    for (const d of worldDisposables) { if (d && d.dispose) d.dispose(); }
    worldDisposables = [];
    world.clear();
    padRims = []; laneTexes = []; gateUniforms = []; gatePulse = []; coreRefs = {};
  }
  function buildWorld(map, titan) {
    clearWorld();
    currentMap = map; currentTitan = titan;
    const A = map.arena, P = map.palette;
    scene.fog.color.set(P.fog);
    skyU.uTop.value.setRGB(...P.skyTop); skyU.uMid.value.setRGB(...P.skyMid); skyU.uHor.value.setRGB(...P.skyHor); skyU.uEmber.value.setRGB(...P.ember);
    rim.color.set(P.accent); rim2.color.set(P.lane);
    const M = {
      base: track(std(0x1b2342)), dark: track(std(0x11172e)), plat: track(std(0x202a52)), block: track(std(0x232c55, 0.8, 0.25)),
      pad: track(std(0x1a2244, 0.7, 0.3)),
      trimCyan: track(std(0x0e1730, 0.6, 0.2, P.accent, 1.4)), trimEmber: track(std(0x201009, 0.6, 0.2, titan.color, 1.6)), trimMag: track(std(0x1c0a16, 0.6, 0.2, P.lane, 1.3)),
      coreCrystal: track(std(0x2a1005, 0.3, 0.1, titan.color, 2.4)),
    };
    const add = m => { world.add(m); return m; };
    const side = add(new THREE.Mesh(track(new THREE.CylinderGeometry(A.radius, A.radius + 2.5, 2.4, 64)), M.dark)); side.position.y = -1.2; side.receiveShadow = true;
    const gridTex = track(canvasTex(512, (g, s) => {
      g.fillStyle = '#' + P.floor.toString(16).padStart(6, '0'); g.fillRect(0, 0, s, s);
      const cell = s / 8; g.strokeStyle = 'rgba(90,120,220,0.20)'; g.lineWidth = 1.5;
      for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * cell, 0); g.lineTo(i * cell, s); g.stroke(); g.beginPath(); g.moveTo(0, i * cell); g.lineTo(s, i * cell); g.stroke(); }
      g.strokeStyle = 'rgba(58,231,255,0.14)'; g.lineWidth = 3; g.strokeRect(0, 0, s, s);
    }, true));
    gridTex.repeat.set(9, 9);
    const top = add(new THREE.Mesh(track(new THREE.CircleGeometry(A.radius, 64)), track(new THREE.MeshStandardMaterial({ map: gridTex, roughness: 0.9, metalness: 0.1 }))));
    top.rotation.x = -Math.PI / 2; top.position.y = 0.001; top.receiveShadow = true;
    const segGeo = track(new THREE.BoxGeometry(8.6, 1.1, 0.6));
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * TAU, gx = Math.sin(a) * (A.radius - 0.6), gz = Math.cos(a) * (A.radius - 0.6);
      let nearGate = false; for (const g of A.gates) if (Math.hypot(gx - g.x, gz - g.z) < 5.5) nearGate = true;
      if (nearGate) continue;
      const m = add(new THREE.Mesh(segGeo, M.base)); m.position.set(gx, 0.55, gz); m.rotation.y = a; m.castShadow = true; m.receiveShadow = true;
      const trim = add(new THREE.Mesh(track(new THREE.BoxGeometry(8.6, 0.07, 0.64)), M.trimCyan)); trim.position.set(gx, 1.13, gz); trim.rotation.y = a;
    }
    for (const p of A.platforms) {
      const m = add(new THREE.Mesh(track(new THREE.BoxGeometry(p.w, p.h, p.d)), M.plat)); m.position.set(p.x + p.w / 2, p.h / 2, p.z + p.d / 2); m.castShadow = true; m.receiveShadow = true;
      const trim = add(new THREE.Mesh(track(new THREE.BoxGeometry(p.w + 0.06, 0.06, p.d + 0.06)), M.trimCyan)); trim.position.set(p.x + p.w / 2, p.h + 0.01, p.z + p.d / 2);
    }
    for (const r of A.ramps) {
      const g = track(rampGeoBase.clone()); g.scale(r.d, r.h, r.w);
      const m = add(new THREE.Mesh(g, M.plat)); m.position.set(r.x, 0, r.z);
      m.rotation.y = r.dir === 'x+' ? 0 : r.dir === 'x-' ? Math.PI : r.dir === 'z+' ? -Math.PI / 2 : Math.PI / 2;
      m.castShadow = true; m.receiveShadow = true;
    }
    for (const b of A.blocks) {
      const m = add(new THREE.Mesh(track(new THREE.BoxGeometry(b.w, b.h, b.d)), M.block)); m.position.set(b.x + b.w / 2, b.h / 2, b.z + b.d / 2); m.castShadow = true; m.receiveShadow = true;
      const trim = add(new THREE.Mesh(track(new THREE.BoxGeometry(b.w + 0.04, 0.05, b.d + 0.04)), M.trimEmber)); trim.position.set(b.x + b.w / 2, b.h + 0.01, b.z + b.d / 2);
    }
    const padGeo = track(new THREE.CylinderGeometry(1.7, 1.85, 0.12, 6));
    const rimGeo = track(new THREE.RingGeometry(1.42, 1.66, 6));
    for (const p of A.pads) {
      const y = p.y || 0;
      const m = add(new THREE.Mesh(padGeo, M.pad)); m.position.set(p.x, y + 0.06, p.z); m.receiveShadow = true;
      const rim = add(new THREE.Mesh(rimGeo, track(new THREE.MeshBasicMaterial({ color: P.accent, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }))));
      rim.rotation.x = -Math.PI / 2; rim.rotation.z = Math.PI / 6; rim.position.set(p.x, y + 0.135, p.z);
      padRims.push(rim);
    }
    const laneUnit = track(new THREE.PlaneGeometry(1, 1)); laneUnit.rotateX(-Math.PI / 2);
    const laneCol = '#' + P.lane.toString(16).padStart(6, '0');
    for (const lane of A.lanes) {
      for (let i = 0; i < lane.length - 1; i++) {
        const a = lane[i], b = lane[i + 1], dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
        const tex = track(canvasTex(128, (g, s) => {
          g.clearRect(0, 0, s, s);
          const gr = g.createLinearGradient(0, 0, s, 0); gr.addColorStop(0, laneCol + 'e6'); gr.addColorStop(1, '#' + titan.color.toString(16).padStart(6, '0') + 'e6');
          g.strokeStyle = gr; g.lineWidth = 15; g.lineCap = 'round'; g.lineJoin = 'round';
          for (const off of [0, -44]) { g.beginPath(); g.moveTo(38 + off, 26); g.lineTo(80 + off, 64); g.lineTo(38 + off, 102); g.stroke(); }
        }, true));
        tex.repeat.set(len / 2.4, 1); laneTexes.push(tex);
        const mat = track(new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
        const m = add(new THREE.Mesh(laneUnit, mat)); m.scale.set(len, 1, 2.1); m.position.set((a.x + b.x) / 2, 0.025, (a.z + b.z) / 2); m.rotation.y = Math.atan2(-dz, dx);
      }
    }
    // core / titan
    const core = new THREE.Group(); world.add(core);
    const s1 = add(new THREE.Mesh(track(new THREE.CylinderGeometry(5.4, 5.7, 0.18, 32)), M.base)); s1.position.y = 0.09; s1.receiveShadow = true; core.add(s1); world.remove(s1); core.add(s1);
    const s2 = new THREE.Mesh(track(new THREE.CylinderGeometry(4.4, 4.7, 0.17, 32)), M.plat); s2.position.y = 0.265; s2.receiveShadow = true; core.add(s2);
    const ped = new THREE.Mesh(track(new THREE.CylinderGeometry(2.3, 2.6, 1.2, 8)), M.base); ped.position.y = 0.95; ped.castShadow = true; core.add(ped);
    const pedTrim = new THREE.Mesh(track(new THREE.TorusGeometry(2.32, 0.06, 8, 32)), M.trimEmber); pedTrim.rotation.x = Math.PI / 2; pedTrim.position.y = 1.56; core.add(pedTrim);
    const crysGeo = titan.crystal === 'octa' ? track(new THREE.OctahedronGeometry(1.2, 0)) : titan.crystal === 'tetra' ? track(new THREE.TetrahedronGeometry(1.35, 0)) : track(new THREE.IcosahedronGeometry(1.15, 0));
    const crystal = new THREE.Mesh(crysGeo, M.coreCrystal); crystal.position.y = 3.3; core.add(crystal);
    const ring1 = new THREE.Mesh(track(new THREE.TorusGeometry(1.9, 0.055, 8, 48)), M.trimEmber); ring1.position.y = 3.3; core.add(ring1);
    const ring2 = ring1.clone(); ring2.rotation.x = Math.PI / 3; core.add(ring2);
    const ring3 = titan.rings >= 3 ? new THREE.Mesh(track(new THREE.TorusGeometry(2.3, 0.04, 8, 48)), M.trimCyan) : null;
    if (ring3) { ring3.position.y = 3.3; ring3.rotation.y = Math.PI / 2; core.add(ring3); }
    const beam = new THREE.Mesh(track(new THREE.CylinderGeometry(0.5, 1.0, 30, 16, 1, true)), track(new THREE.MeshBasicMaterial({ color: titan.color, transparent: true, opacity: 0.10, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
    beam.position.y = 16; core.add(beam);
    const coreGlow = sprite(titan.color, 7, 0.55); coreGlow.position.y = 3.3; core.add(coreGlow);
    const coreLight = new THREE.PointLight(titan.color, 160, 45, 2); coreLight.position.y = 4; core.add(coreLight);
    const shield = new THREE.Mesh(track(new THREE.SphereGeometry(6.4, 24, 16)), track(new THREE.MeshBasicMaterial({ color: titan.color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
    shield.position.y = 2; core.add(shield);
    coreRefs = { core, crystal, ring1, ring2, ring3, beam, glow: coreGlow, light: coreLight, shield, hpMesh: null, hpLast: -1, mat: M.coreCrystal, color: titan.color };
    // gates
    A.gates.forEach(g => {
      const grp = new THREE.Group(); grp.position.set(g.x, 0, g.z); grp.rotation.y = Math.atan2(-g.x, -g.z);
      const pil = track(new THREE.BoxGeometry(1, 4.6, 1));
      const p1 = new THREE.Mesh(pil, M.base); p1.position.set(-2.4, 2.3, 0); p1.castShadow = true; grp.add(p1);
      const p2 = p1.clone(); p2.position.x = 2.4; grp.add(p2);
      const lintel = new THREE.Mesh(track(new THREE.BoxGeometry(5.8, 0.8, 1)), M.base); lintel.position.y = 4.9; lintel.castShadow = true; grp.add(lintel);
      const trim = new THREE.Mesh(track(new THREE.BoxGeometry(5.8, 0.1, 1.04)), M.trimMag); trim.position.y = 5.32; grp.add(trim);
      const u = { uTime: { value: 0 }, uColor: { value: new THREE.Color(P.lane) }, uActive: { value: 0 } };
      const portal = new THREE.Mesh(track(new THREE.PlaneGeometry(4.4, 4.4)), track(new THREE.ShaderMaterial({
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, uniforms: u,
        vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `uniform float uTime; uniform vec3 uColor; uniform float uActive; varying vec2 vUv;
          void main(){ vec2 p=vUv*2.-1.; float r=length(p); float a=atan(p.y,p.x); float sw=sin(a*3.+uTime*2.2-r*7.)*.5+.5; float ring=smoothstep(1.,.5,r); float cc=smoothstep(.5,0.,r);
            vec3 col=uColor*(.35+.9*sw)*ring+uColor*cc*1.7; gl_FragColor=vec4(col*(.8+.9*uActive), ring*(.3+.5*sw)*(.55+.45*uActive)); }`,
      })));
      portal.position.y = 2.4; grp.add(portal); gateUniforms.push(u); gatePulse.push(0);
      const ring = new THREE.Mesh(track(new THREE.RingGeometry(2.1, 2.5, 32)), track(new THREE.MeshBasicMaterial({ color: P.lane, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; grp.add(ring);
      world.add(grp);
    });
    bake();
  }
  function updateCoreRing(frac) {
    const c = coreRefs;
    if (c.hpMesh) { c.hpMesh.geometry.dispose(); c.core.remove(c.hpMesh); }
    const col = frac > 0.5 ? 0xff8a3d : frac > 0.25 ? 0xffc23d : 0xff4444;
    c.hpMesh = new THREE.Mesh(new THREE.RingGeometry(5.85, 6.15, 64, 1, Math.PI / 2, Math.max(0.02, frac) * TAU),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    c.hpMesh.rotation.x = -Math.PI / 2; c.hpMesh.position.y = 0.04; c.core.add(c.hpMesh);
  }

  // ---- entity factories ----
  function barSprite() {
    const c = document.createElement('canvas'); c.width = 64; c.height = 10;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    sp.scale.set(1.2, 0.19, 1);
    const draw = frac => { const g = c.getContext('2d'); g.clearRect(0, 0, 64, 10); g.fillStyle = 'rgba(6,9,20,.85)'; g.fillRect(0, 0, 64, 10); g.fillStyle = frac > 0.5 ? '#5dff9d' : frac > 0.25 ? '#ffc23d' : '#ff4444'; g.fillRect(2, 2, 60 * clamp(frac, 0, 1), 6); tex.needsUpdate = true; };
    draw(1); return { sp, draw };
  }
  function buildEnemy(type) {
    const def = BAL.enemies[type];
    const root = new THREE.Group(); const body = new THREE.Group(); root.add(body);
    const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(def.color).multiplyScalar(0.55), roughness: 0.6, metalness: 0.2, emissive: def.color, emissiveIntensity: 0.4, flatShading: true });
    const acc = new THREE.MeshStandardMaterial({ color: 0x0a0d1c, roughness: 0.5, emissive: 0xffffff, emissiveIntensity: 1.6, flatShading: true });
    const legs = [], arms = [];
    const mesh = (geo, m, sx, sy, sz, x, y, z) => { const me = new THREE.Mesh(geo, m); me.scale.set(sx, sy, sz); me.position.set(x, y, z); body.add(me); return me; };
    if (type === 'scuttler') {
      mesh(EG.sphere, mat, 0.36, 0.26, 0.42, 0, 0.42, 0); mesh(EG.sphere, acc, 0.08, 0.08, 0.08, 0, 0.5, -0.34);
      for (const [lx, lz] of [[-0.3, -0.2], [0.3, -0.2], [-0.3, 0.2], [0.3, 0.2]]) { const l = mesh(EG.box, mat, 0.07, 0.4, 0.07, lx, 0.2, lz); l.rotation.z = lx > 0 ? -0.5 : 0.5; legs.push(l); }
    } else if (type === 'husk') {
      mesh(EG.box, mat, 0.5, 0.75, 0.32, 0, 1.05, 0).rotation.x = 0.14; mesh(EG.box, mat, 0.27, 0.27, 0.27, 0, 1.6, -0.06); mesh(EG.box, acc, 0.2, 0.05, 0.05, 0, 1.62, -0.21);
      for (const s of [-1, 1]) { arms.push(mesh(EG.box, mat, 0.13, 0.62, 0.13, s * 0.34, 1.1, -0.05)); legs.push(mesh(EG.box, mat, 0.15, 0.6, 0.15, s * 0.14, 0.32, 0)); }
    } else if (type === 'wisp') {
      mesh(EG.tetra, mat, 0.32, 0.32, 0.32, 0, 0, 0); const ring = mesh(EG.torus, acc, 0.45, 0.45, 0.45, 0, 0, 0); ring.rotation.x = Math.PI / 2; body.add(sprite(def.color, 1.4, 0.5));
    } else if (type === 'splitter') {
      mesh(EG.sphere, mat, 0.38, 0.36, 0.38, -0.17, 0.55, 0); mesh(EG.sphere, mat, 0.3, 0.3, 0.3, 0.2, 0.72, 0.05); mesh(EG.sphere, acc, 0.07, 0.07, 0.07, -0.17, 0.62, -0.32);
      for (const s of [-1, 1]) legs.push(mesh(EG.box, mat, 0.09, 0.35, 0.09, s * 0.18, 0.18, 0));
    } else if (type === 'bulwark') {
      mesh(EG.box, mat, 0.9, 1.25, 0.6, 0, 1.05, 0.1); mesh(EG.box, mat, 1.3, 1.5, 0.14, 0, 1.1, -0.5); mesh(EG.box, acc, 1.32, 0.08, 0.15, 0, 1.82, -0.5);
      mesh(EG.box, mat, 0.34, 0.3, 0.3, 0, 1.95, 0.1); mesh(EG.box, acc, 0.24, 0.05, 0.05, 0, 1.97, -0.08);
      for (const s of [-1, 1]) legs.push(mesh(EG.box, mat, 0.24, 0.55, 0.24, s * 0.28, 0.28, 0.1));
    } else if (type === 'ravager') {
      mesh(EG.box, mat, 0.44, 0.6, 0.3, 0, 0.95, 0).rotation.x = 0.25; const h = mesh(EG.cone, mat, 0.2, 0.36, 0.2, 0, 1.4, -0.12); h.rotation.x = -Math.PI / 2.4; mesh(EG.box, acc, 0.16, 0.04, 0.04, 0, 1.36, -0.26);
      for (const s of [-1, 1]) { const a = mesh(EG.box, mat, 0.1, 0.55, 0.1, s * 0.32, 1.05, -0.28); a.rotation.x = -0.9; arms.push(a); legs.push(mesh(EG.box, mat, 0.13, 0.55, 0.13, s * 0.14, 0.3, 0)); }
    } else {
      mesh(EG.box, mat, 1.6, 2.1, 1.0, 0, 1.75, 0); mesh(EG.sphere, acc, 0.34, 0.34, 0.34, 0, 1.9, -0.52); mesh(EG.box, mat, 0.6, 0.5, 0.55, 0, 3.05, -0.05); mesh(EG.box, acc, 0.44, 0.07, 0.06, 0, 3.08, -0.34);
      for (let i = 0; i < 4; i++) { const sp = mesh(EG.cone, mat, 0.12, 0.6, 0.12, Math.sin(i / 4 * TAU) * 0.42, 3.5, Math.cos(i / 4 * TAU) * 0.3); sp.rotation.z = Math.sin(i / 4 * TAU) * 0.3; }
      for (const s of [-1, 1]) { mesh(EG.box, mat, 0.55, 0.5, 0.8, s * 1.05, 2.5, 0); legs.push(mesh(EG.box, mat, 0.4, 0.8, 0.45, s * 0.5, 0.4, 0)); arms.push(mesh(EG.box, mat, 0.34, 1.3, 0.34, s * 1.1, 1.6, -0.1)); }
      const ring = mesh(EG.torus, acc, 1.9, 1.9, 1.9, 0, 2.7, 0); ring.rotation.x = Math.PI / 2; root.userData.ring = ring;
      const gl = sprite(def.color, 4.5, 0.35); gl.position.y = 2; body.add(gl);
    }
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity: def.fly ? 0.25 : 0.45, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.02; blob.scale.setScalar(def.radius * 3); root.add(blob);
    const bar = barSprite(); bar.sp.position.y = def.height + 0.55; bar.sp.visible = false; root.add(bar.sp);
    return { root, body, mat, legs, arms, bar, blob, lastHp: -1, type };
  }
  function buildTower(kind, level) {
    const def = BAL.towers[kind];
    const grp = new THREE.Group();
    const trim = new THREE.MeshStandardMaterial({ color: 0x0e1428, roughness: 0.5, metalness: 0.3, emissive: def.color, emissiveIntensity: 1.5, flatShading: true });
    const bodyM = std(0x242e58, 0.6, 0.35);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.25, 0.5, 6), bodyM); base.position.y = 0.25; base.castShadow = true; grp.add(base);
    const head = new THREE.Group(); head.position.y = 0.5; grp.add(head);
    if (kind === 'pulse') {
      const h = new THREE.Mesh(EG.box, bodyM); h.scale.set(0.55, 0.42, 0.72); h.position.y = 0.65; h.castShadow = true; head.add(h);
      for (const s of [-1, 1]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.8, 6), trim); b.rotation.x = Math.PI / 2; b.position.set(s * 0.13, 0.68, -0.55); head.add(b); }
      const cb = new THREE.Mesh(EG.sphere, trim); cb.scale.setScalar(0.15); cb.position.set(0, 0.92, 0); head.add(cb);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.5, 6), bodyM); stem.position.y = 0.25; head.add(stem);
    } else if (kind === 'mortar') {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 0.95, 8), bodyM); tube.rotation.x = -0.85; tube.position.set(0, 0.75, -0.12); tube.castShadow = true; head.add(tube);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.05, 6, 16), trim); rim.position.set(0, 1.08, -0.44); rim.rotation.x = -0.85 + Math.PI / 2; head.add(rim);
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.55, 0.35, 8), bodyM); drum.position.y = 0.2; head.add(drum);
    } else if (kind === 'cryo') {
      const cr = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.7, 4), new THREE.MeshStandardMaterial({ color: 0x1a2a4a, roughness: 0.2, metalness: 0.1, emissive: def.color, emissiveIntensity: 1.3, flatShading: true }));
      cr.position.y = 1.1; cr.castShadow = true; head.add(cr);
      head.userData.shards = [];
      for (let i = 0; i < 3; i++) { const sh = new THREE.Mesh(EG.tetra, trim); sh.scale.setScalar(0.13); head.add(sh); head.userData.shards.push(sh); }
    } else if (kind === 'arc') {
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.22, 1.8, 6), bodyM); sp.position.y = 0.9; sp.castShadow = true; head.add(sp);
      const orb = new THREE.Mesh(EG.sphere, new THREE.MeshStandardMaterial({ color: 0x140a2a, roughness: 0.3, emissive: def.color, emissiveIntensity: 2.2, flatShading: true })); orb.scale.setScalar(0.3); orb.position.y = 1.95; head.add(orb);
      for (const s of [-1, 1]) { const pr = new THREE.Mesh(EG.box, trim); pr.scale.set(0.05, 0.5, 0.05); pr.position.set(s * 0.24, 1.85, 0); pr.rotation.z = s * -0.35; head.add(pr); }
      head.userData.orb = orb;
    } else {
      const tank = new THREE.Mesh(EG.sphere, new THREE.MeshStandardMaterial({ color: 0x14260c, roughness: 0.4, emissive: def.color, emissiveIntensity: 0.9, flatShading: true })); tank.scale.set(0.48, 0.44, 0.48); tank.position.y = 0.75; tank.castShadow = true; head.add(tank);
      const noz = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.55, 6), trim); noz.rotation.x = -Math.PI / 2; noz.position.set(0, 0.75, -0.6); head.add(noz);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.4, 6), bodyM); stem.position.y = 0.2; head.add(stem);
    }
    for (let i = 0; i < level - 1; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(1.0 - i * 0.12, 0.045, 6, 24), trim); r.rotation.x = Math.PI / 2; r.position.y = 0.56 + i * 0.16; grp.add(r); }
    if (level >= 3) { const crown = new THREE.Mesh(EG.tetra, trim); crown.scale.setScalar(0.16); crown.position.y = kind === 'arc' ? 2.5 : 1.75; grp.add(crown); grp.scale.setScalar(1.06); }
    const flash = sprite(def.color, 0.9, 0); flash.position.set(0, kind === 'arc' ? 2.4 : 1.4, -0.7); grp.add(flash);
    const bar = barSprite(); bar.sp.position.y = 2.6; bar.sp.visible = false; grp.add(bar.sp);
    return { grp, head, flash, bar, lastHp: -1, level, kind, recoil: 0 };
  }
  const ghosts = {};
  let ghostKind = null;
  function getGhost(kind) {
    if (ghosts[kind]) return ghosts[kind];
    const t = buildTower(kind, 1);
    const mats = [];
    t.grp.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.42; o.material.depthWrite = false; o.castShadow = false; mats.push({ m: o.material, c: o.material.color.clone(), e: o.material.emissive ? o.material.emissive.clone() : null }); } if (o.isSprite) o.visible = false; });
    t.grp.visible = false; scene.add(t.grp);
    ghosts[kind] = { ...t, mats };
    return ghosts[kind];
  }
  const rangeRing = new THREE.Mesh(new THREE.RingGeometry(0.965, 1, 64), new THREE.MeshBasicMaterial({ color: 0x3ae7ff, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  rangeRing.rotation.x = -Math.PI / 2; rangeRing.visible = false; scene.add(rangeRing);
  const rangeFill = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ color: 0x3ae7ff, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false }));
  rangeFill.rotation.x = -Math.PI / 2; rangeFill.visible = false; scene.add(rangeFill);
  const red = new THREE.Color(0xff4444);

  // ---- viewmodel ----
  const vm = new THREE.Group(); camera.add(vm);
  const gun = new THREE.Group(); vm.add(gun);
  {
    const gm = std(0x1c2440, 0.5, 0.5), gt = std(0x0e1428, 0.4, 0.3, 0x3ae7ff, 1.6);
    const recv = new THREE.Mesh(EG.box, gm); recv.scale.set(0.09, 0.14, 0.44); gun.add(recv);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.36, 8), gm); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.02, -0.38); gun.add(barrel);
    const shroud = new THREE.Mesh(EG.box, gm); shroud.scale.set(0.075, 0.075, 0.22); shroud.position.set(0, 0.02, -0.3); gun.add(shroud);
    const cell = new THREE.Mesh(EG.box, gt); cell.scale.set(0.05, 0.06, 0.12); cell.position.set(0, -0.02, 0.06); gun.add(cell); gun.userData.cell = cell;
    const grip = new THREE.Mesh(EG.box, gm); grip.scale.set(0.06, 0.16, 0.08); grip.position.set(0, -0.13, 0.12); grip.rotation.x = 0.3; gun.add(grip);
    const sight = new THREE.Mesh(EG.box, gt); sight.scale.set(0.014, 0.05, 0.014); sight.position.set(0, 0.115, -0.1); gun.add(sight);
    const sightDot = sprite(0x3ae7ff, 0.05, 0.9); sightDot.position.set(0, 0.145, -0.1); gun.add(sightDot);
    const fin = new THREE.Mesh(EG.box, gt); fin.scale.set(0.012, 0.03, 0.16); fin.position.set(0, 0.09, 0.1); gun.add(fin);
  }
  const muzzleFlash = sprite(0xbfefff, 0.35, 0); muzzleFlash.position.set(0, 0.02, -0.6); gun.add(muzzleFlash);
  const barrelTip = new THREE.Object3D(); barrelTip.position.set(0, 0.02, -0.58); gun.add(barrelTip);
  let muzzleT = 0;
  const vmSwayTarget = { x: 0, y: 0 };

  const enemyFx = new Map(), towerFx = new Map(), projFx = new Map();
  const boltGeo = new THREE.SphereGeometry(0.09, 8, 6);
  const shellGeo = new THREE.SphereGeometry(0.16, 8, 6);
  function syncEntities(sim, alpha, dt) {
    const t = sim.time;
    const seen = new Set();
    for (const e of sim.enemies) {
      seen.add(e.id);
      let fx = enemyFx.get(e.id);
      if (!fx) { fx = buildEnemy(e.type); scene.add(fx.root); enemyFx.set(e.id, fx); }
      const x = lerp(e.px, e.x, alpha), z = lerp(e.pz, e.z, alpha);
      let y = lerp(e.py, e.y, alpha);
      if (e.def.fly) y += Math.sin(t * 2.2 + e.phase) * 0.16;
      fx.root.position.set(x, y, z);
      fx.body.rotation.y = angLerp(fx.body.rotation.y, e.facing, Math.min(1, dt * 10));
      const ph = t * (e.def.speed * 2.6) + e.phase;
      fx.body.position.y = e.def.fly ? 0 : Math.abs(Math.sin(ph)) * 0.05;
      fx.legs.forEach((l, i) => { l.rotation.x = Math.sin(ph + i * Math.PI) * 0.55; });
      fx.arms.forEach((a, i) => { a.rotation.x = Math.sin(ph + i * Math.PI) * 0.4 - (e.type === 'ravager' ? 0.9 : 0); });
      if (e.type === 'wisp') fx.body.rotation.y = t * 2.5 + e.phase;
      if (e.type === 'splitter') fx.body.scale.setScalar(1 + Math.sin(t * 4 + e.phase) * 0.06);
      if (fx.root.userData.ring) fx.root.userData.ring.rotation.z = t * 0.8;
      const m = fx.mat;
      if (e.flash > 0) { m.emissive.setHex(0xffffff); m.emissiveIntensity = 0.4 + e.flash * 9; }
      else if (e.burn && e.burn.t > 0) { m.emissive.setHex(0xff6a2b); m.emissiveIntensity = 0.9 + Math.sin(t * 14) * 0.3; }
      else if (e.venom && e.venom.t > 0) { m.emissive.setHex(0xa4ff3d); m.emissiveIntensity = 0.7; }
      else if (e.slowT > 0) { m.emissive.setHex(0x9fd8ff); m.emissiveIntensity = 0.8; }
      else if (e.stunT > 0) { m.emissive.setHex(0xffffff); m.emissiveIntensity = 1.2; }
      else { m.emissive.setHex(e.def.color); m.emissiveIntensity = e.def.boss ? 0.7 : 0.4; }
      if (e.hp !== fx.lastHp) { fx.lastHp = e.hp; fx.bar.draw(e.hp / e.maxHp); }
      fx.bar.sp.visible = !e.def.boss && e.hp < e.maxHp;
      fx.blob.position.y = -y + 0.02;
      if (e.burn && e.burn.t > 0 && Math.random() < 0.25) spawnP(x, y + e.def.height * 0.6, z, (Math.random() - 0.5), 1.6, (Math.random() - 0.5), 0xff6a2b, 0.5, 0.4, -1);
      if (e.venom && e.venom.t > 0 && Math.random() < 0.15) spawnP(x, y + e.def.height * 0.5, z, (Math.random() - 0.5) * 0.5, -0.5, (Math.random() - 0.5) * 0.5, 0xa4ff3d, 0.35, 0.5, 3);
    }
    for (const [id, fx] of enemyFx) if (!seen.has(id)) { scene.remove(fx.root); fx.mat.dispose(); enemyFx.delete(id); }
    const seenT = new Set();
    for (const tw of sim.towers) {
      seenT.add(tw.id);
      let fx = towerFx.get(tw.id);
      if (fx && fx.level !== tw.level) { scene.remove(fx.grp); towerFx.delete(tw.id); fx = null; }
      if (!fx) { fx = buildTower(tw.kind, tw.level); fx.grp.position.set(tw.x, tw.padY, tw.z); scene.add(fx.grp); towerFx.set(tw.id, fx); }
      fx.head.rotation.y = angLerp(fx.head.rotation.y, tw.yaw, Math.min(1, dt * 10));
      fx.recoil = Math.max(0, fx.recoil - dt * 6);
      fx.head.position.z = fx.recoil * 0.12;
      if (fx.head.userData.shards) fx.head.userData.shards.forEach((sh, i) => { const a = t * 1.4 + i / 3 * TAU; sh.position.set(Math.sin(a) * 0.8, 1.3 + Math.sin(t * 2 + i) * 0.12, Math.cos(a) * 0.8); sh.rotation.y = a; });
      if (fx.head.userData.orb) fx.head.userData.orb.scale.setScalar(0.3 + Math.sin(t * 6) * 0.03);
      fx.flash.material.opacity = Math.max(0, fx.flash.material.opacity - dt * 12);
      if (tw.hp !== fx.lastHp) { fx.lastHp = tw.hp; fx.bar.draw(tw.hp / tw.maxHp); }
      fx.bar.sp.visible = tw.hp < tw.maxHp;
    }
    for (const [id, fx] of towerFx) if (!seenT.has(id)) { scene.remove(fx.grp); towerFx.delete(id); }
    const seenP = new Set();
    for (const pr of sim.projectiles) {
      seenP.add(pr.id);
      let fx = projFx.get(pr.id);
      if (!fx) { const m = new THREE.Mesh(pr.kind === 'bolt' ? boltGeo : shellGeo, new THREE.MeshStandardMaterial({ color: 0x0a0d1c, emissive: pr.color, emissiveIntensity: 2.6, flatShading: true })); m.add(sprite(pr.color, pr.kind === 'bolt' ? 0.55 : 0.8, 0.7)); scene.add(m); fx = { m }; projFx.set(pr.id, fx); }
      fx.m.position.set(lerp(pr.px, pr.x, alpha), lerp(pr.py, pr.y, alpha), lerp(pr.pz, pr.z, alpha));
      if (pr.kind === 'shell') { fx.m.rotation.x += dt * 9; if (Math.random() < 0.5) spawnP(fx.m.position.x, fx.m.position.y, fx.m.position.z, 0, 0.3, 0, 0xff6a2b, 0.4, 0.3, 0); }
    }
    for (const [id, fx] of projFx) if (!seenP.has(id)) { scene.remove(fx.m); fx.m.material.dispose(); projFx.delete(id); }
    for (let i = 0; i < padRims.length; i++) {
      const pad = sim.pads[i]; if (!pad) continue;
      const targeted = sim.ghost.pad === i;
      const rim = padRims[i];
      rim.material.opacity = pad.tower ? 0.12 : targeted ? 0.75 + Math.sin(clock * 8) * 0.2 : 0.35 + Math.sin(clock * 2 + i) * 0.08;
      rim.material.color.set(pad.tower ? BAL.towers[pad.tower.kind].color : targeted ? (sim.ghost.valid ? BAL.towers[sim.ghost.kind].color : 0xff4444) : currentMap.palette.accent);
    }
    const g = sim.ghost;
    const showGhost = g.pad >= 0 && !sim.pads[g.pad].tower && (sim.buildMode || g.quick);
    if (ghostKind && ghosts[ghostKind]) ghosts[ghostKind].grp.visible = false;
    if (showGhost) {
      const gh = getGhost(g.kind); ghostKind = g.kind;
      const pad = sim.pads[g.pad];
      gh.grp.visible = true; gh.grp.position.set(pad.x, pad.y + 0.12, pad.z); gh.grp.rotation.y = clock * 0.5;
      for (const rec of gh.mats) { rec.m.color.copy(rec.c); if (rec.e) rec.m.emissive.copy(rec.e); if (!g.valid) { rec.m.color.lerp(red, 0.6); if (rec.e) rec.m.emissive.lerp(red, 0.7); } }
      const range = BAL.towers[g.kind].range;
      rangeRing.visible = rangeFill.visible = true;
      rangeRing.position.set(pad.x, pad.y + 0.16, pad.z); rangeFill.position.set(pad.x, pad.y + 0.15, pad.z);
      rangeRing.scale.setScalar(range); rangeFill.scale.setScalar(range);
      const col = g.valid ? BAL.towers[g.kind].color : 0xff4444;
      rangeRing.material.color.set(col); rangeFill.material.color.set(col);
      rangeRing.material.opacity = 0.6 + Math.sin(clock * 6) * 0.2;
    } else {
      const focus = sim.towers.find(tt => tt.id === sim.focusId);
      if (focus) {
        rangeRing.visible = rangeFill.visible = true;
        rangeRing.position.set(focus.x, focus.padY + 0.16, focus.z); rangeFill.position.set(focus.x, focus.padY + 0.15, focus.z);
        rangeRing.scale.setScalar(focus.stats.range); rangeFill.scale.setScalar(focus.stats.range);
        rangeRing.material.color.set(focus.def.color); rangeFill.material.color.set(focus.def.color);
        rangeRing.material.opacity = 0.55;
      } else { rangeRing.visible = rangeFill.visible = false; }
    }
  }

  function event(e) {
    switch (e.type) {
      case 'shot': { barrelTip.getWorldPosition(tmpV); spawnTracer(tmpV, tmpV2.set(e.to.x, e.to.y, e.to.z)); muzzleT = 0.05; recoil = Math.min(1, recoil + 0.55); muzzleLight.position.copy(tmpV); muzzleLight.intensity = 26; burst(e.to, e.world ? 0x9fe8ff : 0xffd9a0, e.world ? 4 : 6, 2.2, 0.35, 0.25, 5); trauma = Math.min(1, trauma + 0.035); break; }
      case 'enemyHit': spawnNum(e.pos, String(e.dmg), e.crit ? '#ffc23d' : '#eef2ff', e.crit); burst(e.pos, 0xff7ad9, 5, 2.5, 0.4, 0.3, 4); break;
      case 'enemyDeath': { const def = BAL.enemies[e.kind]; burst(e.pos, def.color, e.boss ? 60 : 16, e.boss ? 7 : 4, 0.6, 0.6, 5); spawnDebris(e.pos, def.color, e.boss ? 10 : 4); spawnRing({ x: e.pos.x, y: 0, z: e.pos.z }, e.boss ? 6 : 1.6, def.color, 0.45); if (e.boss) trauma = Math.min(1, trauma + 0.5); break; }
      case 'towerShot': { const fx = [...towerFx.values()].find(f => Math.hypot(f.grp.position.x - e.pos.x, f.grp.position.z - e.pos.z) < 1.5); if (fx) { fx.flash.material.opacity = 0.9; fx.flash.scale.setScalar(0.7 + Math.random() * 0.5); fx.recoil = 1; } if (e.kind === 'mortar') burst(e.pos, 0xff6a2b, 6, 1.5, 0.5, 0.35, 1); break; }
      case 'boltHit': burst(e.pos, e.color, 4, 2, 0.35, 0.25, 4); break;
      case 'splash': burst(e.pos, 0xff6a2b, 26, 5.5, 0.7, 0.55, 6); burst(e.pos, 0xffc23d, 10, 3, 0.5, 0.4, 3); spawnRing(e.pos, e.r, 0xff6a2b, 0.5); trauma = Math.min(1, trauma + 0.14); break;
      case 'cryo': spawnRing(e.pos, e.r, 0x9fd8ff, 0.6); burst(e.pos, 0x9fd8ff, 10, 2.5, 0.45, 0.5, 0.5); break;
      case 'chain': spawnBeam(e.pts, 0xc9b0ff); e.pts.slice(1).forEach(p => burst(p, 0x8b5cff, 5, 2.5, 0.4, 0.3, 3)); break;
      case 'venom': { const dx = -Math.sin(e.yaw), dz = -Math.cos(e.yaw); for (let i = 0; i < (quality === 'low' ? 6 : 12); i++) { const sp = 4 + Math.random() * 4, spread = 0.5; spawnP(e.pos.x, e.pos.y, e.pos.z, dx * sp + (Math.random() - 0.5) * spread * sp, 0.6 + Math.random(), dz * sp + (Math.random() - 0.5) * spread * sp, 0xa4ff3d, 0.45, 0.4, 3); } break; }
      case 'place': spawnRing(e.pos, 2.4, BAL.towers[e.kind].color, 0.55); burst(e.pos, 0x3ae7ff, 14, 3, 0.5, 0.5, 3); bake(); break;
      case 'upgrade': spawnRing(e.pos, 2.8, 0xffc23d, 0.6); burst(e.pos, 0xffc23d, 16, 3, 0.5, 0.7, -1); bake(); break;
      case 'repair': spawnRing(e.pos, 2.2, 0x5dff9d, 0.5); burst(e.pos, 0x5dff9d, 10, 2, 0.45, 0.6, -1); break;
      case 'salvage': spawnRing(e.pos, 2.2, 0xffc23d, 0.4); burst(e.pos, 0xffc23d, 12, 2.5, 0.45, 0.5, 2); bake(); break;
      case 'towerDown': burst(e.pos, 0xff6a2b, 24, 5, 0.6, 0.6, 6); spawnDebris(e.pos, BAL.towers[e.kind].color, 6); spawnRing(e.pos, 3, 0xff4444, 0.5); trauma = Math.min(1, trauma + 0.22); bake(); break;
      case 'towerHit': burst({ x: e.pos.x, y: (e.pos.y || 0) + 1.2, z: e.pos.z }, 0xffc23d, 4, 2, 0.35, 0.3, 4); break;
      case 'stomp': spawnRing(e.pos, e.r, 0xff3d8e, 0.5); trauma = Math.min(1, trauma + 0.08); break;
      case 'coreHit': coreFlashT = 0.5; trauma = Math.min(1, trauma + 0.55); spawnRing({ x: 0, y: 0.3, z: 0 }, 6.5, 0xff4444, 0.6); burst({ x: 0, y: 3.3, z: 0 }, 0xff4444, 20, 4, 0.6, 0.5, 3); break;
      case 'shieldHit': shieldT = 0.4; spawnRing({ x: 0, y: 0.3, z: 0 }, 6.6, coreRefs.color || 0x3ae7ff, 0.4); break;
      case 'playerDown': trauma = Math.min(1, trauma + 0.6); break;
      case 'respawn': spawnRing({ x: BAL.player.spawn.x, y: 0, z: BAL.player.spawn.z }, 2.5, 0x3ae7ff, 0.6); break;
      case 'dash': trauma = Math.min(1, trauma + 0.06); break;
      case 'land': burst(e.pos, 0x6f86e8, 8, 1.8, 0.4, 0.35, 2); landDip = 0.12; break;
      case 'jump': burst({ x: camera.position.x, y: camera.position.y - 1.5, z: camera.position.z }, 0x6f86e8, 4, 1.2, 0.3, 0.3, 2); break;
      case 'spawn': gatePulse[e.gate] = 1; spawnRing(e.pos, 2.2, currentMap.palette.lane, 0.5); if (e.boss) trauma = Math.min(1, trauma + 0.3); break;
      case 'brood': burst(e.pos, 0xff3d8e, 8, 2.5, 0.4, 0.4, 3); break;
      case 'titanUpgrade': spawnRing({ x: 0, y: 0.3, z: 0 }, 7, coreRefs.color || 0xffc23d, 0.8); burst({ x: 0, y: 3.3, z: 0 }, coreRefs.color || 0xffc23d, 30, 5, 0.6, 0.8, -1); trauma = Math.min(1, trauma + 0.2); break;
      case 'titanAbility':
        if (e.form === 'ember') { spawnRing({ x: 0, y: 0.2, z: 0 }, e.radius, 0xff6a2b, 0.7); burst({ x: 0, y: 1, z: 0 }, 0xff6a2b, 50, 8, 0.7, 0.7, 2); trauma = Math.min(1, trauma + 0.3); }
        else if (e.form === 'aegis') { shieldT = 1.2; spawnRing({ x: 0, y: 0.2, z: 0 }, e.radius, 0x3ae7ff, 0.8); burst({ x: 0, y: 2, z: 0 }, 0x9fd8ff, 30, 5, 0.6, 0.7, 0.5); }
        else { spawnBeam(e.pts, 0xc9b0ff); e.pts.slice(1).forEach(p => burst(p, 0x8b5cff, 12, 4, 0.6, 0.5, 3)); trauma = Math.min(1, trauma + 0.35); }
        break;
      case 'victory': for (let i = 0; i < 8; i++) fireworks.push({ t: i * 0.3, pos: { x: (Math.random() - 0.5) * 20, y: 6 + Math.random() * 8, z: (Math.random() - 0.5) * 20 }, color: [0xffc23d, 0x3ae7ff, 0xff6a2b, 0x5dff9d][i % 4] }); break;
      case 'defeat': burst({ x: 0, y: 3.3, z: 0 }, 0xff4444, 70, 8, 0.8, 1, 4); spawnRing({ x: 0, y: 0.3, z: 0 }, 12, 0xff4444, 1); trauma = 1; break;
    }
  }

  function updateCamera(sim, alpha, dt, mode) {
    const p = sim.player, P = BAL.player;
    if (mode === 'title') {
      const a = clock * 0.07;
      camera.position.set(Math.sin(a) * (currentMap.arena.radius * 0.72), 10 + Math.sin(clock * 0.2) * 1.5, Math.cos(a) * (currentMap.arena.radius * 0.72));
      camera.lookAt(0, 3, 0);
      vm.visible = false;
      if (Math.abs(camera.fov - 62) > 0.05) { camera.fov = 62; camera.updateProjectionMatrix(); }
      return;
    }
    vm.visible = true;
    const x = lerp(p.px, p.x, alpha), z = lerp(p.pz, p.z, alpha), feet = lerp(p.pfeet, p.feet, alpha);
    const targetY = feet + (p.deadT > 0 ? 0.5 : P.eye);
    camY += (targetY - camY) * Math.min(1, dt * 14);
    landDip = Math.max(0, landDip - dt * 0.6);
    trauma = Math.max(0, trauma - dt * 1.7);
    const sh = trauma * trauma;
    const bobY = p.grounded && p.moving && p.deadT <= 0 ? Math.sin(p.walkT * 17) * 0.028 * (1 - p.ads * 0.7) : 0;
    camera.position.set(x + (Math.random() - 0.5) * sh * 0.3, camY + bobY - landDip + (Math.random() - 0.5) * sh * 0.3, z + (Math.random() - 0.5) * sh * 0.3);
    camera.rotation.y = p.yaw + (Math.random() - 0.5) * sh * 0.05;
    camera.rotation.x = p.pitch + (Math.random() - 0.5) * sh * 0.05 + recoil * 0.012;
    const strafe = (p.vx * Math.cos(p.yaw) - p.vz * Math.sin(p.yaw)) / P.walk;
    camera.rotation.z = -strafe * 0.018 + (p.dashT > 0 ? 0.05 : 0) + (p.deadT > 0 ? 0.35 : 0) + (Math.random() - 0.5) * sh * 0.04;
    const dashKick = p.dashT > 0 ? 6 : 0;
    const targetFov = baseFov * (1 - (1 - BAL.weapon.adsZoom) * p.ads) + dashKick;
    if (Math.abs(camera.fov - targetFov) > 0.02) { camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 12); camera.updateProjectionMatrix(); }
    recoil = Math.max(0, recoil - dt * 9);
    const adsT = p.ads;
    const hip = { x: 0.3, y: -0.27, z: -0.52 }, ads = { x: 0, y: -0.148, z: -0.36 };
    const build = sim.buildMode ? 1 : 0;
    vmSwayX += ((-vmSwayTarget.x) - vmSwayX) * Math.min(1, dt * 8);
    vmSwayY += ((-vmSwayTarget.y) - vmSwayY) * Math.min(1, dt * 8);
    vmSwayTarget.x *= Math.max(0, 1 - dt * 10); vmSwayTarget.y *= Math.max(0, 1 - dt * 10);
    const bobX = p.grounded && p.moving ? Math.sin(p.walkT * 8.5) * 0.011 * (1 - adsT * 0.85) : 0;
    gun.position.set(lerp(hip.x, ads.x, adsT) + bobX + vmSwayX * 0.02, lerp(hip.y, ads.y, adsT) + Math.abs(Math.sin(p.walkT * 17)) * 0.008 * (1 - adsT) - build * 0.14 + vmSwayY * 0.02, lerp(hip.z, ads.z, adsT) + recoil * 0.07);
    gun.rotation.x = recoil * 0.09 - build * 0.4 + (p.reloading ? -Math.sin(Math.min(1, p.reloadT / BAL.weapon.reload) * Math.PI) * 0.55 : 0);
    gun.rotation.y = (1 - adsT) * 0.04 + vmSwayX * 0.03;
    gun.rotation.z = p.dashT > 0 ? 0.1 : 0;
    const cell = gun.userData.cell;
    const ammoFrac = p.ammo / BAL.weapon.mag;
    cell.material.emissive.set(ammoFrac > 0.25 ? 0x3ae7ff : 0xff4444);
    cell.material.emissiveIntensity = 1.2 + Math.sin(clock * 5) * 0.3;
    muzzleT = Math.max(0, muzzleT - dt);
    muzzleFlash.material.opacity = muzzleT > 0 ? 0.9 : 0;
    muzzleFlash.scale.setScalar(0.25 + Math.random() * 0.2);
    muzzleFlash.material.rotation = Math.random() * TAU;
    muzzleLight.intensity = Math.max(0, muzzleLight.intensity - dt * 260);
    if (p.deadT > 0) vm.visible = false;
  }
  function render(sim, alpha, dt, mode) {
    clock += dt;
    const c = coreRefs;
    if (c.crystal) {
      c.crystal.rotation.y = clock * 0.5; c.crystal.rotation.x = Math.sin(clock * 0.4) * 0.2;
      c.crystal.position.y = 3.3 + Math.sin(clock * 1.1) * 0.12;
      c.ring1.rotation.z = clock * 0.6; c.ring1.rotation.x = Math.sin(clock * 0.3) * 0.5;
      c.ring2.rotation.y = -clock * 0.45;
      if (c.ring3) c.ring3.rotation.z = clock * 0.3;
      coreFlashT = Math.max(0, coreFlashT - dt);
      shieldT = Math.max(0, shieldT - dt);
      const coreFrac = sim.core.hp / sim.core.max;
      const pulse = 2.0 + Math.sin(clock * 2.2) * 0.5 + coreFlashT * 5;
      c.mat.emissiveIntensity = pulse;
      c.mat.emissive.set(coreFlashT > 0 ? 0xff2e2e : c.color);
      c.light.intensity = 130 + Math.sin(clock * 2.2) * 35 + coreFlashT * 260;
      c.glow.material.opacity = 0.4 + Math.sin(clock * 2.2) * 0.1 + coreFlashT * 0.5;
      c.beam.material.opacity = 0.08 + Math.sin(clock * 1.4) * 0.03;
      const shieldOn = sim.titan && sim.titan.shield > 0;
      c.shield.material.opacity = (shieldOn ? 0.12 + Math.sin(clock * 3) * 0.04 : 0) + shieldT * 0.25;
      const hpBucket = Math.round(coreFrac * 40);
      if (hpBucket !== c.hpLast) { c.hpLast = hpBucket; updateCoreRing(coreFrac); }
    }
    for (let i = 0; i < gateUniforms.length; i++) {
      gateUniforms[i].uTime.value = clock;
      gatePulse[i] = Math.max(0, gatePulse[i] - dt * 1.5);
      const target = (sim.gatesActive[i] && sim.state === 'combat' ? 0.7 : 0.12) + gatePulse[i];
      gateUniforms[i].uActive.value += (target - gateUniforms[i].uActive.value) * Math.min(1, dt * 5);
    }
    for (const tex of laneTexes) tex.offset.x -= dt * 0.55;
    if (quality !== 'low') {
      for (let i = 0; i < dustN; i++) { const b = dustBase[i]; dustPos[i * 3] = b.x + Math.sin(clock * 0.16 + b.ph) * 1.2; dustPos[i * 3 + 1] = b.y + Math.sin(clock * 0.3 + b.ph * 2) * 0.7; dustPos[i * 3 + 2] = b.z + Math.cos(clock * 0.13 + b.ph) * 1.2; }
      dustGeo.attributes.position.needsUpdate = true;
    }
    for (let i = fireworks.length - 1; i >= 0; i--) { fireworks[i].t -= dt; if (fireworks[i].t <= 0) { burst(fireworks[i].pos, fireworks[i].color, 34, 6, 0.6, 0.9, 3); fireworks.splice(i, 1); } }
    syncEntities(sim, alpha, dt);
    updateParticles(dt);
    for (const fx of rings) if (fx.m.visible) { fx.t += dt; const k = fx.t / fx.dur; if (k >= 1) { fx.m.visible = false; continue; } fx.m.scale.setScalar(0.3 + fx.r * k); fx.m.material.opacity = 0.85 * (1 - k); }
    for (const fx of tracers) if (fx.m.visible) { fx.t -= dt; fx.m.material.opacity = Math.max(0, fx.t / 0.07) * 0.9; if (fx.t <= 0) fx.m.visible = false; }
    for (const fx of beams) if (fx.m.visible) { fx.t -= dt; fx.m.material.opacity = Math.max(0, fx.t / 0.13); if (fx.t <= 0) fx.m.visible = false; }
    for (const fx of nums) if (fx.sp.visible) { fx.t -= dt; if (fx.t <= 0) { fx.sp.visible = false; continue; } fx.sp.position.y += fx.vy * dt; fx.vy *= 1 - dt * 2; fx.sp.material.opacity = Math.min(1, fx.t / 0.3); }
    for (const fx of debris) if (fx.m.visible) {
      fx.t -= dt; if (fx.t <= 0) { fx.m.visible = false; continue; }
      fx.vy -= 12 * dt; fx.m.position.x += fx.vx * dt; fx.m.position.y += fx.vy * dt; fx.m.position.z += fx.vz * dt;
      if (fx.m.position.y < 0.08) { fx.m.position.y = 0.08; fx.vy *= -0.4; fx.vx *= 0.7; fx.vz *= 0.7; }
      fx.m.rotation.x += fx.rx * dt; fx.m.rotation.z += fx.rz * dt; fx.m.scale.setScalar(Math.min(1, fx.t / 0.3));
    }
    updateCamera(sim, alpha, dt, mode);
    if (useBloom && composer) composer.render(); else renderer.render(scene, camera);
  }
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const pr = quality === 'low' ? 1 : quality === 'medium' ? Math.min(devicePixelRatio || 1, 1.5) : Math.min(devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    pMat.uniforms.uPR.value = pr;
    if (composer) { composer.setPixelRatio(pr); composer.setSize(w, h); }
  }
  function setupComposer() {
    if (composer) { composer.dispose?.(); composer = null; }
    if (useBloom) { composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, camera)); bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.55, 0.45, 0.82); composer.addPass(bloomPass); composer.addPass(new OutputPass()); }
  }
  function setQuality(q) { quality = q; useBloom = q !== 'low'; renderer.shadowMap.enabled = q !== 'low'; scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); dust.visible = q !== 'low'; setupComposer(); resize(); bake(); }
  function reset() {
    for (const [, fx] of enemyFx) { scene.remove(fx.root); fx.mat.dispose(); } enemyFx.clear();
    for (const [, fx] of towerFx) scene.remove(fx.grp); towerFx.clear();
    for (const [, fx] of projFx) { scene.remove(fx.m); fx.m.material.dispose(); } projFx.clear();
    for (let i = 0; i < PMAX; i++) pLife[i] = 0;
    for (const fx of rings) fx.m.visible = false;
    for (const fx of tracers) fx.m.visible = false;
    for (const fx of beams) fx.m.visible = false;
    for (const fx of nums) fx.sp.visible = false;
    for (const fx of debris) fx.m.visible = false;
    fireworks.length = 0; trauma = 0; coreFlashT = 0; shieldT = 0; camY = BAL.player.eye; recoil = 0;
    if (coreRefs.core) coreRefs.hpLast = -1;
    bake();
  }
  function setMap(map, titan) { buildWorld(map, titan); }
  buildWorld(currentMap, currentTitan);
  setupComposer(); resize(); bake();
  return { render, event, reset, resize, setQuality, setMap, setFov(f) { baseFov = f; }, addSway(x, y) { vmSwayTarget.x = clamp(vmSwayTarget.x + x * 2.4, -1, 1); vmSwayTarget.y = clamp(vmSwayTarget.y + y * 2.4, -1, 1); }, shake(v) { trauma = Math.min(1, trauma + v); }, renderer };
}
