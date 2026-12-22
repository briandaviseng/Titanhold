// TITANHOLD — Three.js dungeon renderer.
// Defenders are organic creatures (serpent hydra, ice colossus, true wyvern).
// Rooms are bounded halls; single-entrance depths end in a sanctum.
// Lighting is restrained: fewer torches, no god rays, softer bloom/emissives.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { BAL } from './balance.js';
import { tierOf } from './sim.js';
const TAU=Math.PI*2;
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const lerp=(a,b,t)=>a+(b-a)*t;
function angLerp(a,b,t){let d=(b-a)%TAU;if(d>Math.PI)d-=TAU;if(d<-Math.PI)d+=TAU;return a+d*t;}
function canvasTex(size,draw,repeat){const c=document.createElement('canvas');c.width=c.height=size;draw(c.getContext('2d'),size);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;if(repeat){t.wrapS=t.wrapT=THREE.RepeatWrapping;}return t;}
const V3=(x,y,z)=>new THREE.Vector3(x,y,z);
export function createGfx(canvas,settings){
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;
  const scene=new THREE.Scene();scene.fog=new THREE.FogExp2(0x171219,.02);
  const camera=new THREE.PerspectiveCamera(settings.fov,1,.08,400);camera.rotation.order='YXZ';scene.add(camera);
  let baseFov=settings.fov,quality=settings.quality,useBloom=quality!=='low',composer=null;
  let clock=0,trauma=0,camY=BAL.player.eye,landDip=0,recoil=0,vmSwayX=0,vmSwayY=0;
  const tmpV=new THREE.Vector3(),tmpV2=new THREE.Vector3();
  const std=(color,rough=.9,metal=.05,emissive=0x000000,ei=1,flat=true)=>new THREE.MeshStandardMaterial({color,roughness:rough,metalness:metal,emissive,emissiveIntensity:ei,flatShading:flat});
  const flesh=(color,emissive,ei=.4)=>new THREE.MeshStandardMaterial({color,roughness:.62,metalness:.06,emissive,emissiveIntensity:ei,flatShading:false});
  const glowTex=canvasTex(128,(g,s)=>{const gr=g.createRadialGradient(s/2,s/2,0,s/2,s/2,s/2);gr.addColorStop(0,'rgba(255,255,255,1)');gr.addColorStop(.35,'rgba(255,255,255,.4)');gr.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gr;g.fillRect(0,0,s,s);});
  const blobTex=canvasTex(128,(g,s)=>{const gr=g.createRadialGradient(s/2,s/2,0,s/2,s/2,s/2);gr.addColorStop(0,'rgba(0,0,0,.7)');gr.addColorStop(.7,'rgba(0,0,0,.3)');gr.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=gr;g.fillRect(0,0,s,s);});
  const sprite=(color,scale,opacity=1)=>{const m=new THREE.SpriteMaterial({map:glowTex,color,transparent:true,opacity,blending:THREE.AdditiveBlending,depthWrite:false});const sp=new THREE.Sprite(m);sp.scale.setScalar(scale);return sp;};
  function stoneTex(base,mortar,moss){return canvasTex(512,(g,s)=>{
    g.fillStyle=base;g.fillRect(0,0,s,s);const rows=8,cols=4;
    for(let r=0;r<rows;r++){const off=(r%2)*.5;
      for(let c=-1;c<cols;c++){const x=(c+off)*(s/cols),y=r*(s/rows),w=s/cols,h=s/rows;const v=(Math.random()-.5)*16;
        g.fillStyle=`rgba(${v>0?255:0},${v>0?255:0},${v>0?255:0},${Math.abs(v)/255})`;g.fillRect(x+2,y+2,w-4,h-4);
        g.strokeStyle=mortar;g.lineWidth=4;g.strokeRect(x+1,y+1,w-2,h-2);
        if(Math.random()<.3){g.strokeStyle='rgba(0,0,0,.3)';g.lineWidth=1.5;g.beginPath();g.moveTo(x+w*.3,y+h*.2);g.lineTo(x+w*.5,y+h*.55);g.lineTo(x+w*.42,y+h*.85);g.stroke();}}}
    for(let i=0;i<380;i++){g.fillStyle=`rgba(0,0,0,${Math.random()*.2})`;g.fillRect(Math.random()*s,Math.random()*s,2,2);}
    if(moss)for(let i=0;i<50;i++){g.fillStyle=`rgba(120,170,80,${.05+Math.random()*.1})`;g.beginPath();g.arc(Math.random()*s,Math.random()*s,4+Math.random()*9,0,TAU);g.fill();}},true);}
  // shared organic geometry
  const SPH=new THREE.SphereGeometry(1,14,12);
  const CONE=new THREE.ConeGeometry(1,1,8);
  const OCTA=new THREE.OctahedronGeometry(1,0);
  const BOX=new THREE.BoxGeometry(1,1,1);
  function tube(pts,r,mat,tub=18,rad=7){const c=new THREE.CatmullRomCurve3(pts.map(p=>V3(...p)));return new THREE.Mesh(new THREE.TubeGeometry(c,tub,r,rad,false),mat);}
  function lathe(profile,mat,seg=14){return new THREE.Mesh(new THREE.LatheGeometry(profile.map(p=>new THREE.Vector2(p[0],p[1])),seg),mat);}
  function wingMembrane(mat,span){const sh=new THREE.Shape();
    sh.moveTo(0,0);sh.quadraticCurveTo(span*.4,span*.32,span,span*.18);
    sh.quadraticCurveTo(span*.72,-span*.06,span*.62,-span*.3);
    sh.quadraticCurveTo(span*.4,-span*.16,span*.3,-span*.4);
    sh.quadraticCurveTo(span*.16,-span*.2,0,-span*.12);sh.lineTo(0,0);
    const m=new THREE.Mesh(new THREE.ShapeGeometry(sh,8),mat);m.material.side=THREE.DoubleSide;return m;}
  // restrained lighting
  const hemi=new THREE.HemisphereLight(0x6a5a70,0x2a1a14,.42);scene.add(hemi);
  const key=new THREE.DirectionalLight(0xffb37a,1.25);key.position.set(26,40,-20);key.castShadow=true;
  key.shadow.mapSize.set(2048,2048);key.shadow.camera.left=-46;key.shadow.camera.right=46;key.shadow.camera.top=46;key.shadow.camera.bottom=-46;
  key.shadow.camera.near=5;key.shadow.camera.far=130;key.shadow.bias=-.0006;scene.add(key);scene.add(key.target);
  const rim=new THREE.DirectionalLight(0x7fd4ff,.28);rim.position.set(-24,18,30);scene.add(rim);
  const skyU={uTop:{value:new THREE.Color(.03,.02,.04)},uHor:{value:new THREE.Color(.1,.06,.045)}};
  const dome=new THREE.Mesh(new THREE.SphereGeometry(280,24,16),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,uniforms:skyU,
    vertexShader:'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec3 vP;uniform vec3 uTop,uHor;void main(){float h=normalize(vP).y;vec3 c=mix(uHor,uTop,smoothstep(-.1,.5,h));gl_FragColor=vec4(c,1.);}'}));
  scene.add(dome);
  const torchLights=[];for(let i=0;i<2;i++){const l=new THREE.PointLight(0xff9a3a,0,16,2);scene.add(l);torchLights.push(l);}
  const dustN=200;const dustGeo=new THREE.BufferGeometry();const dustPos=new Float32Array(dustN*3),dustBase=[];
  for(let i=0;i<dustN;i++){const a=Math.random()*TAU,r=Math.sqrt(Math.random())*26;const x=Math.sin(a)*r,y=Math.random()*7+.3,z=Math.cos(a)*r;dustPos[i*3]=x;dustPos[i*3+1]=y;dustPos[i*3+2]=z;dustBase.push({x,y,z,ph:Math.random()*TAU});}
  dustGeo.setAttribute('position',new THREE.BufferAttribute(dustPos,3));
  const dust=new THREE.Points(dustGeo,new THREE.PointsMaterial({color:0xd9a05a,size:.05,transparent:true,opacity:.28,blending:THREE.AdditiveBlending,depthWrite:false}));
  scene.add(dust);
  function bake(){renderer.shadowMap.needsUpdate=true;}
  // particles
  const PMAX=1200;const pGeo=new THREE.BufferGeometry();
  const pPos=new Float32Array(PMAX*3),pCol=new Float32Array(PMAX*3),pSize=new Float32Array(PMAX),pLife=new Float32Array(PMAX);
  const pVel=new Float32Array(PMAX*3),pMax=new Float32Array(PMAX),pGrav=new Float32Array(PMAX);
  pGeo.setAttribute('position',new THREE.BufferAttribute(pPos,3));pGeo.setAttribute('aColor',new THREE.BufferAttribute(pCol,3));
  pGeo.setAttribute('aSize',new THREE.BufferAttribute(pSize,1));pGeo.setAttribute('aLife',new THREE.BufferAttribute(pLife,1));
  const pMat=new THREE.ShaderMaterial({transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,uniforms:{uPR:{value:1}},
    vertexShader:'attribute float aSize;attribute float aLife;attribute vec3 aColor;varying float vL;varying vec3 vC;uniform float uPR;void main(){vL=aLife;vC=aColor;vec4 mv=modelViewMatrix*vec4(position,1.);float s=aSize*uPR*(260./max(1.,-mv.z))*smoothstep(0.,.12,aLife);gl_PointSize=min(s,90.*uPR);gl_Position=projectionMatrix*mv;}',
    fragmentShader:'varying float vL;varying vec3 vC;void main(){vec2 p=gl_PointCoord*2.-1.;float d=dot(p,p);if(d>1.)discard;float a=(1.-d)*(1.-d)*vL;gl_FragColor=vec4(vC*(1.+vL*1.2),a);}'});
  const points=new THREE.Points(pGeo,pMat);points.frustumCulled=false;scene.add(points);
  let pCursor=0;const tmpC=new THREE.Color();
  function spawnP(x,y,z,vx,vy,vz,color,size,life,grav=0){const i=pCursor;pCursor=(pCursor+1)%PMAX;
    pPos[i*3]=x;pPos[i*3+1]=y;pPos[i*3+2]=z;pVel[i*3]=vx;pVel[i*3+1]=vy;pVel[i*3+2]=vz;
    tmpC.set(color);pCol[i*3]=tmpC.r;pCol[i*3+1]=tmpC.g;pCol[i*3+2]=tmpC.b;pSize[i]=size;pLife[i]=1;pMax[i]=life;pGrav[i]=grav;}
  function burst(pos,color,n,speed,size,life,grav=4,up=.5){n=quality==='low'?Math.ceil(n/2):n;
    for(let i=0;i<n;i++){const a=Math.random()*TAU,e=(Math.random()-.5)*Math.PI;const sp=speed*(.4+Math.random()*.6);
      spawnP(pos.x,pos.y,pos.z,Math.cos(a)*Math.cos(e)*sp,Math.abs(Math.sin(e))*sp*up+speed*.25,Math.sin(a)*Math.cos(e)*sp,color,size*(.6+Math.random()*.8),life*(.6+Math.random()*.7),grav);}}
  function updateParticles(dt){for(let i=0;i<PMAX;i++){if(pLife[i]<=0)continue;pLife[i]-=dt/pMax[i];
    if(pLife[i]<=0){pLife[i]=0;continue;}pVel[i*3+1]-=pGrav[i]*dt;
    pPos[i*3]+=pVel[i*3]*dt;pPos[i*3+1]+=pVel[i*3+1]*dt;pPos[i*3+2]+=pVel[i*3+2]*dt;
    if(pPos[i*3+1]<.03&&pGrav[i]>0){pPos[i*3+1]=.03;pVel[i*3+1]*=-.35;}}
    pGeo.attributes.position.needsUpdate=true;pGeo.attributes.aLife.needsUpdate=true;pGeo.attributes.aColor.needsUpdate=true;pGeo.attributes.aSize.needsUpdate=true;}
  const rings=[];const ringGeo=new THREE.RingGeometry(.88,1,48);
  for(let i=0;i<16;i++){const m=new THREE.Mesh(ringGeo,new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));m.rotation.x=-Math.PI/2;m.visible=false;scene.add(m);rings.push({m,t:0,dur:0,r:1});}
  function spawnRing(pos,r,color,dur=.5,y=.06){const fx=rings.find(f=>!f.m.visible)||rings[0];fx.m.visible=true;fx.t=0;fx.dur=dur;fx.r=r;fx.m.position.set(pos.x,(pos.y||0)+y,pos.z);fx.m.material.color.set(color);}
  const flashes=[];const flashGeo=new THREE.BoxGeometry(1,1,1);
  for(let i=0;i<8;i++){const m=new THREE.Mesh(flashGeo,new THREE.MeshBasicMaterial({color:0xd8d8e2,transparent:true,opacity:0,depthWrite:false}));m.visible=false;scene.add(m);flashes.push({m,t:0,dur:.45});}
  function spawnFlash(pos,sx,sy,sz,color,dur=.45){const fx=flashes.find(f=>!f.m.visible)||flashes[0];fx.m.visible=true;fx.t=0;fx.dur=dur;fx.m.position.set(pos.x,pos.y+sy*.5,pos.z);fx.m.scale.set(sx,sy,sz);fx.m.material.color.set(color);fx.m.material.opacity=.45;}
  const tracers=[];const tracerGeo=new THREE.BoxGeometry(1,1,1);
  for(let i=0;i<24;i++){const m=new THREE.Mesh(tracerGeo,new THREE.MeshBasicMaterial({color:0xffc23d,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false}));m.visible=false;scene.add(m);tracers.push({m,t:0});}
  function spawnTracer(a,b,color){const fx=tracers.find(f=>!f.m.visible)||tracers[0];const len=a.distanceTo(b);if(len<.1)return;fx.m.visible=true;fx.t=.07;fx.m.position.copy(a).add(b).multiplyScalar(.5);fx.m.scale.set(.025,.025,len);fx.m.lookAt(b);fx.m.material.color.set(color);fx.m.material.opacity=.8;}
  const beams=[];
  for(let i=0;i<12;i++){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(60*3),3));
    const m=new THREE.Line(g,new THREE.LineBasicMaterial({color:0xfff0b0,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false}));m.visible=false;m.frustumCulled=false;scene.add(m);beams.push({m,t:0});}
  function spawnBeam(pts,color){const fx=beams.find(f=>!f.m.visible)||beams[0];const arr=fx.m.geometry.attributes.position.array;let n=0;
    for(let i=0;i<pts.length-1&&n<58;i++){const a=pts[i],b=pts[i+1];
      for(let k=0;k<4&&n<59;k++){const t=k/4;const j=k===0?0:.4;arr[n*3]=lerp(a.x,b.x,t)+(Math.random()-.5)*j;arr[n*3+1]=lerp(a.y,b.y,t)+(Math.random()-.5)*j;arr[n*3+2]=lerp(a.z,b.z,t)+(Math.random()-.5)*j;n++;}}
    const lp=pts[pts.length-1];arr[n*3]=lp.x;arr[n*3+1]=lp.y;arr[n*3+2]=lp.z;n++;
    fx.m.geometry.setDrawRange(0,n);fx.m.geometry.attributes.position.needsUpdate=true;fx.m.material.color.set(color);fx.m.material.opacity=.9;fx.m.visible=true;fx.t=.13;}
  const nums=[];
  for(let i=0;i<24;i++){const c=document.createElement('canvas');c.width=128;c.height=64;const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
    const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,opacity:0,depthWrite:false,depthTest:false}));sp.scale.set(1.15,.575,1);sp.visible=false;sp.renderOrder=30;scene.add(sp);nums.push({sp,c,tex,t:0,vy:0});}
  function spawnNum(pos,text,color,big){const fx=nums.find(f=>!f.sp.visible)||nums[0];const g=fx.c.getContext('2d');g.clearRect(0,0,128,64);
    g.font=`800 ${big?46:38}px "Alegreya Sans",sans-serif`;g.textAlign='center';g.textBaseline='middle';g.lineWidth=7;g.strokeStyle='rgba(10,6,12,.9)';
    g.strokeText(text,64,32);g.fillStyle=color;g.fillText(text,64,32);fx.tex.needsUpdate=true;
    fx.sp.position.set(pos.x+(Math.random()-.5)*.5,pos.y+.4,pos.z+(Math.random()-.5)*.5);fx.sp.visible=true;fx.t=.75;fx.vy=1.4;fx.sp.material.opacity=1;fx.sp.scale.set(big?1.5:1.1,big?.75:.55,1);}
  const debris=[];const debGeo=new THREE.BoxGeometry(.15,.15,.15);
  for(let i=0;i<22;i++){const m=new THREE.Mesh(debGeo,new THREE.MeshStandardMaterial({color:0xffffff,roughness:.8,flatShading:true}));m.visible=false;scene.add(m);debris.push({m,t:0,vx:0,vy:0,vz:0,rx:0,rz:0});}
  function spawnDebris(pos,color,n){for(let i=0;i<n;i++){const fx=debris.find(f=>!f.m.visible)||debris[0];fx.m.visible=true;fx.t=.9;
    fx.m.position.set(pos.x,pos.y+.4,pos.z);fx.m.material.color.set(color);fx.m.scale.setScalar(.7+Math.random()*1.1);
    const a=Math.random()*TAU,sp=2+Math.random()*3.5;fx.vx=Math.cos(a)*sp;fx.vz=Math.sin(a)*sp;fx.vy=3+Math.random()*3;fx.rx=(Math.random()-.5)*12;fx.rz=(Math.random()-.5)*12;}}
  const muzzleLight=new THREE.PointLight(0xffc23d,0,9,2);scene.add(muzzleLight);
  let coreFlashT=0;const fireworks=[];
  // ---- rebuildable hall ----
  const world=new THREE.Group();scene.add(world);
  let worldDisposables=[],padRims=[],laneTexes=[],gateUniforms=[],gatePulse=[],torchSprites=[],torchPos=[],waterMesh=null,coreRefs={},currentLevel=BAL.levels[0];
  function track(...o){worldDisposables.push(...o);return o[0];}
  function makeRampGeo(){const w=1,d=1,h=1;const A=[0,0,-w/2],B=[0,0,w/2],C=[d,0,w/2],D=[d,0,-w/2],E=[d,h,-w/2],F=[d,h,w/2];
    const tris=[A,B,F,A,F,E,D,E,F,D,F,C,A,E,D,B,C,F,A,D,C,A,C,B];const pos=new Float32Array(tris.length*3);
    tris.forEach((v,i)=>{pos[i*3]=v[0];pos[i*3+1]=v[1];pos[i*3+2]=v[2];});
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.computeVertexNormals();return g;}
  const rampGeoBase=makeRampGeo();
  function clearWorld(){for(const d of worldDisposables)if(d&&d.dispose)d.dispose();worldDisposables=[];world.clear();
    padRims=[];laneTexes=[];gateUniforms=[];gatePulse=[];torchSprites=[];torchPos=[];waterMesh=null;coreRefs={};}
  function dottedRing(radius,color,count,y){const grp=new THREE.Group();
    const mat=new THREE.MeshStandardMaterial({color:0x141018,roughness:.4,emissive:color,emissiveIntensity:.9,flatShading:true});
    const geo=new THREE.BoxGeometry(.09,.05,.09);
    for(let i=0;i<count;i++){const a=(i/count)*TAU;const m=new THREE.Mesh(geo,mat);m.position.set(Math.sin(a)*radius,y,Math.cos(a)*radius);m.rotation.y=a;grp.add(m);}
    grp.userData.mat=mat;return grp;}
  function buildWorld(level){clearWorld();currentLevel=level;const A=level.arena,P=level.palette,env=level.env;const C=A.core;
    scene.fog.color.set(P.fog);scene.fog.density=env.void?.026:.019;
    skyU.uTop.value.setRGB(P.sky[0]*.4,P.sky[1]*.4,P.sky[2]*.4);skyU.uHor.value.setRGB(P.sky[0]*1.6,P.sky[1]*1.6,P.sky[2]*1.6);
    rim.color.set(P.accent);
    const floorTex=track(stoneTex('#'+P.floor.toString(16).padStart(6,'0'),'rgba(0,0,0,.5)',!!env.mushrooms));floorTex.repeat.set(6,6);
    const wallTex=track(stoneTex('#'+new THREE.Color(P.floor).multiplyScalar(.8).getHexString(),'rgba(0,0,0,.55)',false));wallTex.repeat.set(3,1);
    const rock=track(new THREE.MeshStandardMaterial({map:floorTex,bumpMap:floorTex,bumpScale:.03,roughness:.95,metalness:.05}));
    const rockDark=track(new THREE.MeshStandardMaterial({map:wallTex,bumpMap:wallTex,bumpScale:.04,color:new THREE.Color(P.floor).multiplyScalar(.6),roughness:.95}));
    const rockLight=track(new THREE.MeshStandardMaterial({map:wallTex,bumpMap:wallTex,bumpScale:.03,color:new THREE.Color(P.floor).multiplyScalar(1.5),roughness:.9}));
    const trim=track(std(0x1a1210,.7,.1,P.accent,.8));
    const add=m=>{world.add(m);return m;};
    const W=A.w,D=A.d;
    if(!env.void){
      const floor=add(new THREE.Mesh(track(new THREE.BoxGeometry(W*2,1.2,D*2)),rock));floor.position.y=-.6;floor.receiveShadow=true;
      // perimeter walls with gate gaps
      const wallH=3.4,th=1;
      const edges=[{axis:'x',fix:-W,from:-D,to:D},{axis:'x',fix:W,from:-D,to:D},{axis:'z',fix:-D,from:-W,to:W},{axis:'z',fix:D,from:-W,to:W}];
      for(const e of edges){const len=e.to-e.from;const segs=Math.max(4,Math.round(len/4));
        for(let i=0;i<segs;i++){const t0=e.from+len*i/segs,t1=e.from+len*(i+1)/segs;const mid=(t0+t1)/2;
          const gx=e.axis==='x'?e.fix:mid,gz=e.axis==='x'?mid:e.fix;
          let nearGate=false;for(const g of A.gates)if(Math.hypot(gx-g.x,gz-g.z)<4.5)nearGate=true;
          if(nearGate)continue;
          const sl=t1-t0;const m=add(new THREE.Mesh(track(new THREE.BoxGeometry(e.axis==='x'?th:sl,wallH,e.axis==='x'?sl:th)),rockDark));
          m.position.set(e.axis==='x'?e.fix:mid,wallH/2,e.axis==='x'?mid:e.fix);m.castShadow=true;m.receiveShadow=true;}}
      // corner stalagmites
      for(const[cx,cz]of[[-W+2,-D+2],[W-2,-D+2],[-W+2,D-2],[W-2,D-2]]){const h=2+Math.random()*2;
        const m=add(new THREE.Mesh(track(new THREE.ConeGeometry(1.2,h,7)),rock));m.position.set(cx,h/2,cz);m.castShadow=true;}
    }else{
      for(const lane of A.lanes)for(let i=0;i<lane.length-1;i++){const a=lane[i],b=lane[i+1];
        const w=Math.abs(b.x-a.x)+4,d=Math.abs(b.z-a.z)+4;
        const m=add(new THREE.Mesh(track(new THREE.BoxGeometry(w,1.2,d)),rockLight));m.position.set((a.x+b.x)/2,-.6,(a.z+b.z)/2);m.receiveShadow=true;m.castShadow=true;
        const rail=add(new THREE.Mesh(track(new THREE.BoxGeometry(w+.2,.12,d+.2)),trim));rail.position.set((a.x+b.x)/2,.02,(a.z+b.z)/2);}
      const hub=add(new THREE.Mesh(track(new THREE.CylinderGeometry(8,9,1.4,24)),rockLight));hub.position.set(C.x,-.7,C.z);hub.receiveShadow=true;
      for(const p of A.pads){const m=add(new THREE.Mesh(track(new THREE.CylinderGeometry(2.1,2.4,1.4,10)),rockLight));m.position.set(p.x,-.7,p.z);m.receiveShadow=true;}
    }
    for(const p of A.platforms){const m=add(new THREE.Mesh(track(new THREE.BoxGeometry(p.w,p.h,p.d)),rockLight));m.position.set(p.x+p.w/2,p.h/2,p.z+p.d/2);m.castShadow=true;m.receiveShadow=true;
      const t=add(new THREE.Mesh(track(new THREE.BoxGeometry(p.w+.06,.06,p.d+.06)),trim));t.position.set(p.x+p.w/2,p.h+.01,p.z+p.d/2);}
    for(const r of A.ramps){const g=track(rampGeoBase.clone());g.scale(r.d,r.h,r.w);const m=add(new THREE.Mesh(g,rockLight));
      m.position.set(r.x,0,r.z);m.rotation.y=r.dir==='x+'?0:r.dir==='x-'?Math.PI:r.dir==='z+'?-Math.PI/2:Math.PI/2;m.castShadow=true;m.receiveShadow=true;}
    for(const b of A.blocks){const m=add(new THREE.Mesh(track(new THREE.BoxGeometry(b.w,b.h,b.d)),rock));m.position.set(b.x+b.w/2,b.h/2,b.z+b.d/2);m.castShadow=true;m.receiveShadow=true;}
    const padGeo=track(new THREE.CylinderGeometry(1.7,1.9,.14,10));const rimGeo=track(new THREE.RingGeometry(1.4,1.66,10));
    for(const p of A.pads){const y=p.y||0;const m=add(new THREE.Mesh(padGeo,rockLight));m.position.set(p.x,y+.07,p.z);m.receiveShadow=true;
      const rim=add(new THREE.Mesh(rimGeo,track(new THREE.MeshBasicMaterial({color:P.accent,transparent:true,opacity:.32,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}))));
      rim.rotation.x=-Math.PI/2;rim.position.set(p.x,y+.15,p.z);padRims.push(rim);}
    const laneUnit=track(new THREE.PlaneGeometry(1,1));laneUnit.rotateX(-Math.PI/2);
    const laneCol='#'+P.lane.toString(16).padStart(6,'0');
    for(const lane of A.lanes)for(let i=0;i<lane.length-1;i++){const a=lane[i],b=lane[i+1],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
      const base=add(new THREE.Mesh(laneUnit,track(new THREE.MeshBasicMaterial({color:0x000000,transparent:true,opacity:.24,depthWrite:false}))));
      base.scale.set(len,1,2.6);base.position.set((a.x+b.x)/2,.015,(a.z+b.z)/2);base.rotation.y=Math.atan2(-dz,dx);
      const tex=track(canvasTex(128,(g,s)=>{g.clearRect(0,0,s,s);g.strokeStyle=laneCol+'b0';g.lineWidth=12;g.lineCap='round';g.lineJoin='round';
        for(const off of[0,-44]){g.beginPath();g.moveTo(38+off,26);g.lineTo(80+off,64);g.lineTo(38+off,102);g.stroke();}},true));
      tex.repeat.set(len/2.4,1);laneTexes.push(tex);
      const m=add(new THREE.Mesh(laneUnit,track(new THREE.MeshBasicMaterial({map:tex,transparent:true,opacity:.3,blending:THREE.AdditiveBlending,depthWrite:false}))));
      m.scale.set(len,1,2.1);m.position.set((a.x+b.x)/2,.03,(a.z+b.z)/2);m.rotation.y=Math.atan2(-dz,dx);}
    // torches: 4 braziers, small flames, 2 lights
    torchPos=[{x:-W+2,z:-D+2},{x:W-2,z:-D+2},{x:-W+2,z:D-2},{x:W-2,z:D-2}];
    torchPos.forEach((tp,i)=>{const post=add(new THREE.Mesh(track(new THREE.CylinderGeometry(.1,.14,1.8,6)),rockDark));post.position.set(tp.x,.9,tp.z);post.castShadow=true;
      const bowl=add(new THREE.Mesh(track(new THREE.CylinderGeometry(.26,.15,.26,6)),rockDark));bowl.position.set(tp.x,1.9,tp.z);
      const fl=sprite(0xff9a3a,.7,.55);fl.position.set(tp.x,2.15,tp.z);world.add(fl);torchSprites.push(fl);
      if(i<2){torchLights[i].position.set(tp.x,2.2,tp.z);torchLights[i].intensity=20;}});
    if(env.mushrooms)for(let i=0;i<12;i++){const x=(Math.random()*2-1)*(W-3),z=(Math.random()*2-1)*(D-3);
      const stem=add(new THREE.Mesh(track(new THREE.CylinderGeometry(.07,.1,.4,6)),rockLight));stem.position.set(x,.2,z);
      const cap=add(new THREE.Mesh(track(new THREE.SphereGeometry(.26,8,6)),track(std(0x1a2a12,.6,.1,0x9ccb5a,.9))));cap.scale.y=.6;cap.position.set(x,.45,z);}
    if(env.roots)for(let i=0;i<10;i++){const x=(Math.random()*2-1)*(W-4),z=(Math.random()*2-1)*(D-4);
      const root=add(new THREE.Mesh(track(new THREE.CylinderGeometry(.08,.16,4+Math.random()*3,5)),track(std(0x3a2a1a))));
      root.position.set(x,11,z);root.rotation.z=(Math.random()-.5)*.6;root.rotation.x=(Math.random()-.5)*.6;}
    if(env.crystals)for(let i=0;i<12;i++){const x=(Math.random()*2-1)*(W-3),z=(Math.random()*2-1)*(D-3);const h=1+Math.random()*2;
      const c=add(new THREE.Mesh(track(new THREE.OctahedronGeometry(.5,0)),track(std(0x1a1026,.3,.1,P.accent,1.0))));
      c.scale.set(.6,h,.6);c.position.set(x,h*.5,z);c.rotation.y=Math.random()*TAU;c.castShadow=true;}
    if(env.pillars)for(let i=0;i<6;i++){const x=(i%2?1:-1)*(W-5),z=-D+4+Math.floor(i/2)*(D-4);
      const p=add(new THREE.Mesh(track(new THREE.CylinderGeometry(.7,.9,6,8)),rockLight));p.position.set(x,3,z);p.castShadow=true;
      const cap=add(new THREE.Mesh(track(new THREE.BoxGeometry(2,.4,2)),rock));cap.position.set(x,6.2,z);}
    if(env.lava)for(let i=0;i<8;i++){const x=(Math.random()*2-1)*(W-4),z=(Math.random()*2-1)*(D-4);
      const m=add(new THREE.Mesh(track(new THREE.PlaneGeometry(2+Math.random()*2,.5+Math.random()*.6)),track(new THREE.MeshBasicMaterial({color:0xff5a26,transparent:true,opacity:.5,blending:THREE.AdditiveBlending,depthWrite:false}))));
      m.rotation.x=-Math.PI/2;m.rotation.z=Math.random()*TAU;m.position.set(x,.02,z);}
    if(env.water){waterMesh=add(new THREE.Mesh(track(new THREE.PlaneGeometry(W*2-2,D*2-2)),track(new THREE.MeshStandardMaterial({color:0x1a3a4a,transparent:true,opacity:.45,roughness:.15,metalness:.6}))));
      waterMesh.rotation.x=-Math.PI/2;waterMesh.position.y=.06;}
    // heartstone at C
    const core=new THREE.Group();core.position.set(C.x,0,C.z);world.add(core);
    const s1=new THREE.Mesh(track(new THREE.CylinderGeometry(5.4,5.7,.18,24)),rock);s1.position.y=.09;s1.receiveShadow=true;core.add(s1);
    const s2=new THREE.Mesh(track(new THREE.CylinderGeometry(4.4,4.7,.17,24)),rockLight);s2.position.y=.265;s2.receiveShadow=true;core.add(s2);
    const ped=new THREE.Mesh(track(new THREE.CylinderGeometry(2.3,2.6,1.2,8)),rock);ped.position.y=.95;ped.castShadow=true;core.add(ped);
    const heartMat=track(std(0x2a1005,.3,.1,P.accent,1.8));
    const crystal=new THREE.Mesh(track(new THREE.OctahedronGeometry(1.2,0)),heartMat);crystal.position.y=3.3;core.add(crystal);
    const c2=new THREE.Mesh(track(new THREE.OctahedronGeometry(.6,0)),heartMat);c2.position.set(.9,2.6,.3);c2.rotation.z=.5;core.add(c2);
    const c3=new THREE.Mesh(track(new THREE.OctahedronGeometry(.5,0)),heartMat);c3.position.set(-.8,2.5,-.4);c3.rotation.z=-.4;core.add(c3);
    const ring=new THREE.Mesh(track(new THREE.TorusGeometry(1.9,.05,8,48)),trim);ring.position.y=3.3;core.add(ring);
    const dots=dottedRing(5.9,P.accent,24,.05);core.add(dots);
    const beam=new THREE.Mesh(track(new THREE.CylinderGeometry(.4,.8,22,16,1,true)),track(new THREE.MeshBasicMaterial({color:P.accent,transparent:true,opacity:.05,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide})));
    beam.position.y=12;core.add(beam);
    const glow=sprite(P.accent,4,.32);glow.position.y=3.3;core.add(glow);
    const light=new THREE.PointLight(P.accent,90,30,2);light.position.y=4;core.add(light);
    coreRefs={core,crystal,c2,c3,ring,dots,beam,glow,light,hpMesh:null,hpLast:-1,mat:heartMat,color:P.accent};
    A.gates.forEach(g=>{const grp=new THREE.Group();grp.position.set(g.x,0,g.z);grp.rotation.y=Math.atan2(C.x-g.x,C.z-g.z);
      const pil=track(new THREE.BoxGeometry(1.2,5,1.2));
      const p1=new THREE.Mesh(pil,rock);p1.position.set(-2.5,2.5,0);p1.castShadow=true;grp.add(p1);
      const p2=p1.clone();p2.position.x=2.5;grp.add(p2);
      const lin=new THREE.Mesh(track(new THREE.BoxGeometry(6.2,1,1.2)),rock);lin.position.y=5.2;lin.castShadow=true;grp.add(lin);
      const u={uTime:{value:0},uColor:{value:new THREE.Color(P.lane)},uActive:{value:0}};
      const portal=new THREE.Mesh(track(new THREE.PlaneGeometry(4.6,4.6)),track(new THREE.ShaderMaterial({transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,uniforms:u,
        vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:'uniform float uTime;uniform vec3 uColor;uniform float uActive;varying vec2 vUv;void main(){vec2 p=vUv*2.-1.;float r=length(p);float a=atan(p.y,p.x);float sw=sin(a*3.+uTime*1.6-r*6.)*.5+.5;float ring=smoothstep(1.,.5,r);float cc=smoothstep(.5,0.,r);vec3 col=uColor*(.2+.5*sw)*ring+uColor*cc*1.1;gl_FragColor=vec4(col*(.5+.6*uActive),ring*(.2+.35*sw)*(.45+.5*uActive));}'})));
      portal.position.y=2.5;grp.add(portal);gateUniforms.push(u);gatePulse.push(0);
      const ring2=new THREE.Mesh(track(new THREE.RingGeometry(2.1,2.5,32)),track(new THREE.MeshBasicMaterial({color:P.lane,transparent:true,opacity:.28,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide})));
      ring2.rotation.x=-Math.PI/2;ring2.position.y=.03;grp.add(ring2);world.add(grp);});
    bake();}
  function updateCoreRing(frac){const c=coreRefs;if(c.hpMesh){c.hpMesh.geometry.dispose();c.core.remove(c.hpMesh);}
    const col=frac>.5?0xffb347:frac>.25?0xffc23d:0xff4444;
    c.hpMesh=new THREE.Mesh(new THREE.RingGeometry(6.2,6.5,64,1,Math.PI/2,Math.max(.02,frac)*TAU),
      new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:.8,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
    c.hpMesh.rotation.x=-Math.PI/2;c.hpMesh.position.y=.04;c.core.add(c.hpMesh);}
  function barSprite(){const c=document.createElement('canvas');c.width=64;c.height=10;const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
    const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false}));sp.scale.set(1.2,.19,1);
    const draw=f=>{const g=c.getContext('2d');g.clearRect(0,0,64,10);g.fillStyle='rgba(10,6,12,.85)';g.fillRect(0,0,64,10);g.fillStyle=f>.5?'#8fe08a':f>.25?'#ffc23d':'#ff4444';g.fillRect(2,2,60*clamp(f,0,1),6);tex.needsUpdate=true;};
    draw(1);return{sp,draw};}
  // ---- creature defenders ----
  function buildDefender(kind,level){const d=BAL.defenders[kind],tier=tierOf(level),lv=((level-1)%3)+1;
    const grp=new THREE.Group();
    const stone=std(0x3a3242,.85,.1);
    const elem=flesh(0x141018,d.color,.5+lv*.12);
    const gem=new THREE.MeshStandardMaterial({color:0x0d0a12,roughness:.2,metalness:.3,emissive:d.color,emissiveIntensity:1.3,flatShading:true});
    const base=new THREE.Mesh(new THREE.CylinderGeometry(1.05,1.3,.4,10),stone);base.position.y=.2;base.castShadow=true;grp.add(base);
    const dots=dottedRing(1.95,d.color,18,.14);grp.add(dots);
    const body=new THREE.Group();body.position.y=.4;grp.add(body);
    const anim={necks:[],wings:[],tails:[],arms:[],jaws:[],breathe:null};
    const sc=1+(tier-1)*.16+(lv-1)*.03;grp.scale.setScalar(sc);
    let height=2.2;
    if(kind==='hydra'){
      const hide=flesh(0x2a2416,d.color,.35);
      const coilPts=[];for(let i=0;i<=14;i++){const a=i/14*TAU*1.4;const r=.62-(i/14)*.3;coilPts.push([Math.sin(a)*r,.15+(i/14)*.5,Math.cos(a)*r]);}
      const coil=tube(coilPts,.26,hide,26,8);coil.castShadow=true;body.add(coil);
      const heads=tier+1;height=1.6+tier*.35;
      for(let i=0;i<heads;i++){const a=(i/heads)*TAU+(i*.7);const hx=Math.sin(a)*.5,hz=Math.cos(a)*.5;
        const neck=tube([[0,.5,0],[hx*.5,.9,hz*.5],[hx,1.3,hz],[hx*1.2,height,hz*1.2-.2]],.11,elem,16,7);neck.castShadow=true;body.add(neck);
        const head=new THREE.Group();head.position.set(hx*1.2,height,hz*1.2-.2);
        const skull=new THREE.Mesh(SPH,elem);skull.scale.set(.16,.14,.24);head.add(skull);
        const snout=new THREE.Mesh(CONE,elem);snout.scale.set(.1,.22,.1);snout.rotation.x=-Math.PI/2;snout.position.set(0,-.02,-.24);head.add(snout);
        const jaw=new THREE.Mesh(CONE,elem);jaw.scale.set(.08,.16,.08);jaw.rotation.x=-Math.PI/2;jaw.position.set(0,-.09,-.2);head.add(jaw);anim.jaws.push(jaw);
        for(const s of[-1,1]){const eye=new THREE.Mesh(SPH,gem);eye.scale.setScalar(.035);eye.position.set(s*.08,.05,-.14);head.add(eye);
          const horn=new THREE.Mesh(CONE,elem);horn.scale.set(.03,.16,.03);horn.position.set(s*.08,.14,.02);horn.rotation.z=s*-.4;head.add(horn);}
        body.add(head);anim.necks.push({neck,head,base:a});}
      for(let i=0;i<4;i++){const fin=new THREE.Mesh(CONE,elem);fin.scale.set(.06,.2,.02);fin.position.set(Math.sin(i)*.5,.6+i*.1,Math.cos(i)*.5);body.add(fin);}
    }else if(kind==='golem'){
      const ice=flesh(0x2a3a4a,d.color,.4);const rockM=std(0x3a4a5a,.7,.1);
      const torso=new THREE.Mesh(SPH,ice);torso.scale.set(.8,.9,.6);torso.position.y=1.1;torso.castShadow=true;body.add(torso);anim.breathe=torso;
      const pelvis=new THREE.Mesh(SPH,rockM);pelvis.scale.set(.55,.4,.45);pelvis.position.y=.5;body.add(pelvis);
      const head=new THREE.Mesh(SPH,ice);head.scale.set(.3,.28,.3);head.position.y=1.95;head.castShadow=true;body.add(head);
      for(const s of[-1,1]){const eye=new THREE.Mesh(SPH,gem);eye.scale.setScalar(.05);eye.position.set(s*.12,1.98,-.24);body.add(eye);
        const sh=new THREE.Mesh(SPH,rockM);sh.scale.set(.4,.35,.4);sh.position.set(s*.85,1.5,0);sh.castShadow=true;body.add(sh);
        const arm=tube([[s*.85,1.4,0],[s*1,1,0],[s*.95,.5,-.1]],.16,ice,12,7);arm.castShadow=true;body.add(arm);anim.arms.push(arm);
        for(let c=0;c<3;c++){const claw=new THREE.Mesh(CONE,ice);claw.scale.set(.05,.2,.05);claw.position.set(s*.95+(c-1)*.08,.35,-.15);claw.rotation.x=Math.PI;body.add(claw);}
        const leg=tube([[s*.35,.5,0],[s*.4,.2,0],[s*.42,0,-.05]],.18,rockM,10,7);body.add(leg);
        const shard=new THREE.Mesh(OCTA,gem);shard.scale.set(.14,.34,.14);shard.position.set(s*.6,1.75,.1);shard.rotation.z=s*.3;body.add(shard);}
      for(let i=0;i<tier+1;i++){const sp=new THREE.Mesh(OCTA,gem);sp.scale.set(.1,.3,.1);sp.position.set(0,1.3+i*.25,.4);body.add(sp);}
      height=2.3;
      const mist=sprite(d.color,1.8,.16);mist.position.y=1;body.add(mist);
    }else{
      const hide=flesh(0x241016,d.color,.4);const memb=new THREE.MeshStandardMaterial({color:0x3a1410,roughness:.6,metalness:.05,emissive:d.color,emissiveIntensity:.5,side:THREE.DoubleSide,flatShading:false});
      const torso=lathe([[0,0],[.4,.1],[.5,.5],[.42,.9],[.25,1.1],[0,1.15]],hide,14);torso.castShadow=true;body.add(torso);
      const neck=tube([[0,1,0],[0,1.4,-.3],[0,1.7,-.6]],.13,hide,12,7);neck.castShadow=true;body.add(neck);
      const head=new THREE.Group();head.position.set(0,1.75,-.65);
      const skull=new THREE.Mesh(SPH,hide);skull.scale.set(.18,.16,.26);head.add(skull);
      const snout=new THREE.Mesh(CONE,hide);snout.scale.set(.12,.26,.12);snout.rotation.x=-Math.PI/2;snout.position.set(0,-.02,-.28);head.add(snout);
      const jaw=new THREE.Mesh(CONE,hide);jaw.scale.set(.1,.2,.1);jaw.rotation.x=-Math.PI/2;jaw.position.set(0,-.1,-.24);head.add(jaw);anim.jaws.push(jaw);
      for(const s of[-1,1]){const eye=new THREE.Mesh(SPH,gem);eye.scale.setScalar(.04);eye.position.set(s*.09,.06,-.16);head.add(eye);
        const horn=new THREE.Mesh(CONE,hide);horn.scale.set(.04,.24,.04);horn.position.set(s*.1,.16,.05);horn.rotation.z=s*-.5;head.add(horn);}
      body.add(head);anim.necks.push({neck,head,base:0});
      const span=.9+tier*.4;height=2.2;
      for(const s of[-1,1]){const wing=wingMembrane(memb,span);wing.position.set(s*.35,1.1,.1);wing.rotation.y=s>0?0:Math.PI;wing.rotation.z=s*.25;wing.castShadow=true;body.add(wing);anim.wings.push(wing);
        for(let b=0;b<3;b++){const bone=tube([[s*.35,1.1,.1],[s*(.35+span*.4*(b+1)/3),1.1+span*.2*(b+1)/3,.1],[s*(.35+span*(b+1)/3),1.1+span*.15*(b+1)/3,.1]],.03,hide,8,5);body.add(bone);}
        const leg=tube([[s*.3,.4,0],[s*.35,.15,-.1],[s*.35,0,-.2]],.12,hide,8,6);body.add(leg);
        for(let c=0;c<3;c++){const claw=new THREE.Mesh(CONE,hide);claw.scale.set(.04,.16,.04);claw.position.set(s*.35+(c-1)*.07,.05,-.28);claw.rotation.x=Math.PI;body.add(claw);}}
      const tail=tube([[0,.5,.3],[0,.4,.8],[.1,.3,1.3],[0,.35,1.7]],.1,hide,14,7);body.add(tail);anim.tails.push(tail);
      const spade=new THREE.Mesh(CONE,hide);spade.scale.set(.14,.3,.05);spade.position.set(0,.35,1.85);spade.rotation.x=Math.PI/2;body.add(spade);
      for(let i=0;i<3;i++){const vein=new THREE.Mesh(BOX,elem);vein.scale.set(.44,.04,.44);vein.position.y=.3+i*.3;body.add(vein);}
    }
    let crown=null;
    if(tier>=2){crown=new THREE.Group();const n=tier>=3?5:3;
      for(let i=0;i<n;i++){const x=(i-(n-1)/2)*.28;const g=new THREE.Mesh(OCTA,gem);g.scale.setScalar(i===((n-1)/2)?.14:.1);g.position.set(x,0,0);crown.add(g);}
      const bar=new THREE.Mesh(BOX,elem);bar.scale.set(n*.28,.025,.025);crown.add(bar);
      crown.position.y=height+.7;body.add(crown);}
    for(let i=0;i<lv-1;i++){const r=new THREE.Mesh(new THREE.TorusGeometry(1-.06*i,.03,6,24),elem);r.rotation.x=Math.PI/2;r.position.y=.46+i*.13;grp.add(r);}
    const flash=sprite(d.color,.8,0);flash.position.set(0,1.6,-.7);grp.add(flash);
    const bar=barSprite();bar.sp.position.y=height+1.2;bar.sp.visible=false;grp.add(bar.sp);
    return{grp,body,flash,bar,anim,crown,dots,lastHp:-1,level,kind,recoil:0,tier,height};}
  // ---- organic enemies ----
  function buildEnemy(type){const def=BAL.enemies[type];const root=new THREE.Group();const body=new THREE.Group();root.add(body);
    const mat=flesh(new THREE.Color(def.color).multiplyScalar(.6),def.color,.22);
    const acc=new THREE.MeshStandardMaterial({color:0x0a0810,roughness:.5,emissive:0xffe0a0,emissiveIntensity:1.2,flatShading:true});
    const legs=[],arms=[],wings=[],tails=[];
    const mesh=(geo,m,sx,sy,sz,x,y,z)=>{const me=new THREE.Mesh(geo,m);me.scale.set(sx,sy,sz);me.position.set(x,y,z);body.add(me);return me;};
    if(type==='rat'){
      const b=lathe([[0,0],[.3,.05],[.36,.25],[.3,.45],[.15,.55],[0,.6]],mat,12);b.rotation.x=Math.PI/2;b.position.set(0,.35,.1);body.add(b);
      mesh(SPH,mat,.2,.18,.22,0,.4,-.35);
      for(const s of[-1,1]){mesh(CONE,mat,.08,.16,.08,s*.12,.55,-.3);mesh(SPH,acc,.04,.04,.04,s*.09,.44,-.5);}
      const tail=tube([[0,.3,.4],[.1,.25,.7],[0,.2,1]],.04,mat,10,5);body.add(tail);tails.push(tail);
      for(const[lx,lz]of[[-.22,-.2],[.22,-.2],[-.22,.2],[.22,.2]])legs.push(mesh(BOX,mat,.06,.28,.06,lx,.14,lz));}
    else if(type==='ghoul'){
      const t=lathe([[0,0],[.3,.1],[.34,.6],[.28,1],[.15,1.2],[0,1.25]],mat,12);t.position.y=.5;t.rotation.x=.16;body.add(t);
      mesh(SPH,mat,.24,.24,.24,0,1.6,-.06);mesh(BOX,acc,.2,.05,.05,0,1.62,-.26);
      for(const s of[-1,1]){const a=tube([[s*.3,1.3,0],[s*.4,1,-.1],[s*.38,.7,-.2]],.08,mat,8,6);body.add(a);arms.push(a);
        const l=tube([[s*.15,.5,0],[s*.16,.25,0],[s*.16,0,-.05]],.09,mat,8,6);body.add(l);legs.push(l);}}
    else if(type==='bat'){
      mesh(SPH,mat,.2,.18,.24,0,0,0);mesh(SPH,acc,.04,.04,.04,-.07,.05,-.2);mesh(SPH,acc,.04,.04,.04,.07,.05,-.2);
      for(const s of[-1,1]){mesh(CONE,mat,.05,.12,.05,s*.1,.18,0);
        const w=wingMembrane(new THREE.MeshStandardMaterial({color:new THREE.Color(def.color).multiplyScalar(.5),roughness:.6,side:THREE.DoubleSide,emissive:def.color,emissiveIntensity:.2}),.6);
        w.position.set(s*.15,0,0);w.rotation.y=s>0?0:Math.PI;body.add(w);wings.push(w);}}
    else if(type==='slime'||type==='slimelet'){const k=type==='slime'?1:.6;
      const b=mesh(SPH,mat,.5*k,.4*k,.5*k,0,.4*k,0);mat.transparent=true;mat.opacity=.85;
      mesh(SPH,acc,.14*k,.14*k,.14*k,0,.5*k,0);
      for(const s of[-1,1])legs.push(mesh(BOX,mat,.1*k,.2*k,.1*k,s*.2*k,.1*k,0));}
    else if(type==='imp'){
      const t=lathe([[0,0],[.24,.05],[.28,.5],[.2,.8],[.12,.95],[0,1]],mat,12);t.position.y=.4;t.rotation.x=.2;body.add(t);
      mesh(SPH,mat,.16,.16,.16,0,1.3,-.08);
      for(const s of[-1,1]){mesh(CONE,mat,.05,.2,.05,s*.12,1.45,0).rotation.z=s*-.4;
        const a=tube([[s*.25,1,0],[s*.32,.8,-.2],[s*.3,.6,-.3]],.06,mat,8,6);body.add(a);arms.push(a);
        const l=tube([[s*.13,.4,0],[s*.14,.2,0],[s*.14,0,-.05]],.07,mat,8,6);body.add(l);legs.push(l);}
      mesh(BOX,acc,.16,.04,.04,0,1.28,-.22);
      const tail=tube([[0,.4,.2],[0,.3,.5],[.05,.25,.7]],.03,mat,8,5);body.add(tail);tails.push(tail);}
    else if(type==='granite'){
      const rockM=std(def.color,.85,.05,0x000000,1,false);
      mesh(SPH,rockM,.95,1.2,.65,0,1.1,0);mesh(SPH,rockM,.4,.35,.4,0,1.95,0);
      mesh(BOX,acc,.26,.06,.06,0,1.97,-.35);
      const moss=std(0x4a6a32,.9,0);mesh(SPH,moss,.4,.15,.25,-.3,1.6,.2);mesh(SPH,moss,.25,.12,.25,.35,.9,.25);
      for(const s of[-1,1]){const a=tube([[s*.7,1.4,0],[s*.85,1,0],[s*.8,.5,-.1]],.16,rockM,8,7);body.add(a);arms.push(a);
        const l=tube([[s*.3,.5,0],[s*.32,.25,0],[s*.32,0,-.05]],.16,rockM,8,7);body.add(l);legs.push(l);}}
    else{
      const abd=lathe([[0,0],[.9,.2],[1.2,.8],[1,1.4],[.5,1.7],[0,1.8]],mat,14);abd.position.y=.8;body.add(abd);
      mesh(SPH,mat,.6,.5,.6,0,2.2,-.9);
      for(const s of[-1,1])for(let e=0;e<2;e++)mesh(SPH,acc,.1,.1,.1,s*.25,2.3+e*.15,-1.35);
      for(let i=0;i<8;i++){const a=(i/8)*TAU;const l=tube([[Math.sin(a)*.8,1,Math.cos(a)*.8],[Math.sin(a)*1.4,.6,Math.cos(a)*1.4],[Math.sin(a)*1.6,0,Math.cos(a)*1.6]],.1,mat,8,6);body.add(l);legs.push(l);}
      for(let i=0;i<4;i++){const h=mesh(CONE,mat,.12,.6,.12,Math.sin(i/4*TAU)*.4,2.8,Math.cos(i/4*TAU)*.3);h.rotation.z=Math.sin(i/4*TAU)*.3;}
      const gl=sprite(def.color,3.5,.22);gl.position.y=1.8;body.add(gl);}
    const blob=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:blobTex,transparent:true,opacity:def.fly?.25:.45,depthWrite:false}));
    blob.rotation.x=-Math.PI/2;blob.position.y=.02;blob.scale.setScalar(def.radius*3);root.add(blob);
    const bar=barSprite();bar.sp.position.y=def.height+.55;bar.sp.visible=false;root.add(bar.sp);
    return{root,body,mat,legs,arms,wings,tails,bar,blob,lastHp:-1,type};}
  const ghosts={};let ghostKind=null;
  function getGhost(kind){if(ghosts[kind])return ghosts[kind];const t=buildDefender(kind,1);const mats=[];
    t.grp.traverse(o=>{if(o.isMesh){o.material=o.material.clone();o.material.transparent=true;o.material.opacity=.4;o.material.depthWrite=false;o.castShadow=false;mats.push({m:o.material,c:o.material.color.clone(),e:o.material.emissive?o.material.emissive.clone():null});}if(o.isSprite)o.visible=false;});
    t.grp.visible=false;scene.add(t.grp);ghosts[kind]={...t,mats};return ghosts[kind];}
  const rangeRing=new THREE.Mesh(new THREE.RingGeometry(.965,1,64),new THREE.MeshBasicMaterial({color:0xffb347,transparent:true,opacity:.6,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
  rangeRing.rotation.x=-Math.PI/2;rangeRing.visible=false;scene.add(rangeRing);
  const rangeFill=new THREE.Mesh(new THREE.CircleGeometry(1,48),new THREE.MeshBasicMaterial({color:0xffb347,transparent:true,opacity:.06,blending:THREE.AdditiveBlending,depthWrite:false}));
  rangeFill.rotation.x=-Math.PI/2;rangeFill.visible=false;scene.add(rangeFill);
  const red=new THREE.Color(0xff4444);
  // weapon viewmodels
  const vm=new THREE.Group();camera.add(vm);const guns=[];
  {const wood=std(0x4a3220,.7,.1),iron=std(0x3a3a44,.4,.6);
    const g0=new THREE.Group();
    const stock=new THREE.Mesh(BOX,wood);stock.scale.set(.07,.1,.5);g0.add(stock);
    const limb=new THREE.Mesh(BOX,iron);limb.scale.set(.5,.03,.06);limb.position.set(0,.03,-.28);g0.add(limb);
    const bolt=new THREE.Mesh(new THREE.CylinderGeometry(.012,.012,.4,6),std(0x2a2018,.5,.2,0xffc23d,1.2));bolt.rotation.x=Math.PI/2;bolt.position.set(0,.05,-.2);g0.add(bolt);
    const rune=new THREE.Mesh(BOX,std(0x1a1210,.4,.2,0xffc23d,1.4));rune.scale.set(.03,.03,.14);rune.position.set(0,.06,.05);g0.add(rune);
    const grip=new THREE.Mesh(BOX,wood);grip.scale.set(.06,.16,.08);grip.position.set(0,-.12,.14);grip.rotation.x=.3;g0.add(grip);
    guns.push(g0);
    const g1=new THREE.Group();
    const barrel=new THREE.Mesh(new THREE.CylinderGeometry(.045,.055,.42,8),iron);barrel.rotation.x=Math.PI/2;barrel.position.set(0,.03,-.25);g1.add(barrel);
    const stock1=new THREE.Mesh(BOX,wood);stock1.scale.set(.08,.12,.3);stock1.position.set(0,-.02,.1);g1.add(stock1);
    const cell=new THREE.Mesh(SPH,std(0x2a1005,.4,.1,0xff5a26,1.6));cell.scale.setScalar(.05);cell.position.set(0,.03,-.05);g1.add(cell);
    const grip1=new THREE.Mesh(BOX,wood);grip1.scale.set(.06,.16,.08);grip1.position.set(0,-.13,.16);grip1.rotation.x=.3;g1.add(grip1);
    guns.push(g1);
    const g2=new THREE.Group();
    const rod=new THREE.Mesh(new THREE.CylinderGeometry(.02,.03,.5,6),wood);rod.rotation.x=Math.PI/2;rod.position.set(0,0,-.15);g2.add(rod);
    const orb=new THREE.Mesh(SPH,std(0x101426,.3,.1,0xffd23d,1.6));orb.scale.setScalar(.07);orb.position.set(0,.02,-.42);g2.add(orb);
    for(const s of[-1,1]){const pr=new THREE.Mesh(BOX,iron);pr.scale.set(.015,.1,.015);pr.position.set(s*.06,.06,-.4);pr.rotation.z=s*-.4;g2.add(pr);}
    const grip2=new THREE.Mesh(BOX,wood);grip2.scale.set(.05,.15,.07);grip2.position.set(0,-.12,.1);grip2.rotation.x=.3;g2.add(grip2);
    guns.push(g2);
    guns.forEach(g=>{g.visible=false;vm.add(g);});}
  const muzzleFlash=sprite(0xffe0a0,.3,0);muzzleFlash.position.set(0,.03,-.6);vm.add(muzzleFlash);
  const barrelTip=new THREE.Object3D();barrelTip.position.set(0,.03,-.58);vm.add(barrelTip);
  let muzzleT=0;const vmSwayTarget={x:0,y:0};
  const enemyFx=new Map(),towerFx=new Map(),projFx=new Map();
  const shellGeo=new THREE.SphereGeometry(.16,10,8);
  function syncEntities(sim,alpha,dt){const t=sim.time;
    const seen=new Set();
    for(const e of sim.enemies){seen.add(e.id);let fx=enemyFx.get(e.id);
      if(!fx){fx=buildEnemy(e.type);scene.add(fx.root);enemyFx.set(e.id,fx);}
      const x=lerp(e.px,e.x,alpha),z=lerp(e.pz,e.z,alpha);let y=lerp(e.py,e.y,alpha);
      if(e.def.fly)y+=Math.sin(t*3+e.phase)*.18;
      fx.root.position.set(x,y,z);
      fx.body.rotation.y=angLerp(fx.body.rotation.y,e.facing,Math.min(1,dt*10));
      const ph=t*(e.def.speed*2.6)+e.phase;
      fx.body.position.y=e.def.fly?0:Math.abs(Math.sin(ph))*.05;
      fx.legs.forEach((l,i)=>{l.rotation.x=Math.sin(ph+i*Math.PI)*.5;});
      fx.arms.forEach((a,i)=>{a.rotation.x=Math.sin(ph+i*Math.PI)*.35-(e.type==='imp'?.6:0);});
      fx.wings.forEach((w,i)=>{w.rotation.z=Math.sin(t*14+e.phase)*(i?.5:-.5);});
      fx.tails.forEach((tl,i)=>{tl.rotation.y=Math.sin(t*3+e.phase)*.2;});
      if(e.type==='slime'||e.type==='slimelet')fx.body.scale.setScalar(1+Math.sin(t*4+e.phase)*.07);
      const m=fx.mat;
      if(e.flash>0){m.emissive.setHex(0xffffff);m.emissiveIntensity=.3+e.flash*8;}
      else if(e.burn&&e.burn.t>0){m.emissive.setHex(0xff5a26);m.emissiveIntensity=.7+Math.sin(t*14)*.25;}
      else if(e.slowT>0){m.emissive.setHex(0x7fd4ff);m.emissiveIntensity=.6;}
      else if(e.stunT>0){m.emissive.setHex(0xffffff);m.emissiveIntensity=.9;}
      else{m.emissive.setHex(e.def.color);m.emissiveIntensity=e.def.boss?.5:.22;}
      if(e.hp!==fx.lastHp){fx.lastHp=e.hp;fx.bar.draw(e.hp/e.maxHp);}
      fx.bar.sp.visible=!e.def.boss&&e.hp<e.maxHp;
      fx.blob.position.y=-y+.02;
      if(e.burn&&e.burn.t>0&&Math.random()<.2)spawnP(x,y+e.def.height*.6,z,(Math.random()-.5),1.6,(Math.random()-.5),0xff5a26,.4,.4,-1);}
    for(const[id,fx]of enemyFx)if(!seen.has(id)){scene.remove(fx.root);fx.mat.dispose();enemyFx.delete(id);}
    const seenT=new Set();
    for(const tw of sim.towers){seenT.add(tw.id);let fx=towerFx.get(tw.id);
      if(fx&&fx.level!==tw.level){scene.remove(fx.grp);towerFx.delete(tw.id);fx=null;}
      if(!fx){fx=buildDefender(tw.kind,tw.level);fx.grp.position.set(tw.x,tw.padY,tw.z);scene.add(fx.grp);towerFx.set(tw.id,fx);}
      fx.body.rotation.y=angLerp(fx.body.rotation.y,tw.yaw,Math.min(1,dt*8));
      fx.recoil=Math.max(0,fx.recoil-dt*6);
      fx.dots.rotation.y+=dt*.4;fx.dots.userData.mat.emissiveIntensity=.8+Math.sin(t*3+tw.id)*.3;
      if(fx.crown){fx.crown.position.y=fx.height+.7+Math.sin(t*1.6+tw.id)*.08;fx.crown.rotation.y=Math.sin(t*.7+tw.id)*.25;}
      fx.anim.necks.forEach((n,i)=>{n.head.rotation.x=Math.sin(t*2+i*2)*.1;n.head.rotation.y=Math.sin(t*1.4+i)*.15;});
      fx.anim.wings.forEach((w,i)=>{const s=i%2?1:-1;w.rotation.z=s*(.25+Math.sin(t*3+i)*.12);});
      fx.anim.tails.forEach((tl,i)=>{tl.rotation.y=Math.sin(t*2+tw.id)*.15;});
      fx.anim.arms.forEach((a,i)=>{a.rotation.x=Math.sin(t*1.5+i)*.08;});
      fx.anim.jaws.forEach((j,i)=>{j.rotation.x=-Math.PI/2+fx.recoil*.4;});
      if(fx.anim.breathe)fx.anim.breathe.scale.y=.9+Math.sin(t*1.2+tw.id)*.04;
      if(tw.kind==='hydra'&&Math.random()<dt*.8){const n=fx.anim.necks[0];if(n){const pa=new THREE.Vector3(),pb=new THREE.Vector3();
        n.head.getWorldPosition(pa);const n2=fx.anim.necks[fx.anim.necks.length-1];n2.head.getWorldPosition(pb);spawnBeam([pa,pb],0xfff0b0);}}
      if(tw.kind==='wyvern'&&Math.random()<dt*1.5)spawnP(tw.x,tw.padY+1.2,tw.z,(Math.random()-.5),1.2,(Math.random()-.5),0xff5a26,.35,.5,-1);
      if(tw.kind==='golem'&&Math.random()<dt*1.2)spawnP(tw.x+(Math.random()-.5),tw.padY+.6,tw.z+(Math.random()-.5),(Math.random()-.5)*.4,.3,(Math.random()-.5)*.4,0x7fd4ff,.4,.8,0);
      fx.flash.material.opacity=Math.max(0,fx.flash.material.opacity-dt*12);
      if(tw.hp!==fx.lastHp){fx.lastHp=tw.hp;fx.bar.draw(tw.hp/tw.maxHp);}
      fx.bar.sp.visible=tw.hp<tw.maxHp;}
    for(const[id,fx]of towerFx)if(!seenT.has(id)){scene.remove(fx.grp);towerFx.delete(id);}
    const seenP=new Set();
    for(const pr of sim.projectiles){seenP.add(pr.id);let fx=projFx.get(pr.id);
      if(!fx){const m=new THREE.Mesh(shellGeo,new THREE.MeshStandardMaterial({color:0x1a0d05,emissive:pr.color,emissiveIntensity:2,flatShading:true}));m.add(sprite(pr.color,.7,.6));scene.add(m);fx={m};projFx.set(pr.id,fx);}
      fx.m.position.set(lerp(pr.px,pr.x,alpha),lerp(pr.py,pr.y,alpha),lerp(pr.pz,pr.z,alpha));
      fx.m.rotation.x+=dt*9;if(Math.random()<.4)spawnP(fx.m.position.x,fx.m.position.y,fx.m.position.z,0,.3,0,0xff5a26,.35,.3,0);}
    for(const[id,fx]of projFx)if(!seenP.has(id)){scene.remove(fx.m);fx.m.material.dispose();projFx.delete(id);}
    for(let i=0;i<padRims.length;i++){const pad=sim.pads[i];if(!pad)continue;const targeted=sim.ghost.pad===i;const rim=padRims[i];
      rim.material.opacity=pad.tower?.1:targeted?.65+Math.sin(clock*8)*.15:.3+Math.sin(clock*2+i)*.06;
      rim.material.color.set(pad.tower?BAL.defenders[pad.tower.kind].color:targeted?(sim.ghost.valid?BAL.defenders[sim.ghost.kind].color:0xff4444):currentLevel.palette.accent);}
    const g=sim.ghost;const showGhost=g.pad>=0&&!sim.pads[g.pad].tower&&(sim.buildMode||g.quick);
    if(ghostKind&&ghosts[ghostKind])ghosts[ghostKind].grp.visible=false;
    if(showGhost){const gh=getGhost(g.kind);ghostKind=g.kind;const pad=sim.pads[g.pad];
      gh.grp.visible=true;gh.grp.position.set(pad.x,pad.y+.14,pad.z);gh.grp.rotation.y=clock*.5;
      for(const rec of gh.mats){rec.m.color.copy(rec.c);if(rec.e)rec.m.emissive.copy(rec.e);if(!g.valid){rec.m.color.lerp(red,.6);if(rec.e)rec.m.emissive.lerp(red,.7);}}
      const range=BAL.defenders[g.kind].range;
      rangeRing.visible=rangeFill.visible=true;rangeRing.position.set(pad.x,pad.y+.17,pad.z);rangeFill.position.set(pad.x,pad.y+.16,pad.z);
      rangeRing.scale.setScalar(range);rangeFill.scale.setScalar(range);
      const col=g.valid?BAL.defenders[g.kind].color:0xff4444;rangeRing.material.color.set(col);rangeFill.material.color.set(col);
      rangeRing.material.opacity=.5+Math.sin(clock*6)*.15;}
    else{const focus=sim.towers.find(tt=>tt.id===sim.focusId);
      if(focus){rangeRing.visible=rangeFill.visible=true;rangeRing.position.set(focus.x,focus.padY+.17,focus.z);rangeFill.position.set(focus.x,focus.padY+.16,focus.z);
        rangeRing.scale.setScalar(focus.stats.range);rangeFill.scale.setScalar(focus.stats.range);
        rangeRing.material.color.set(focus.def.color);rangeFill.material.color.set(focus.def.color);rangeRing.material.opacity=.45;}
      else{rangeRing.visible=rangeFill.visible=false;}}}
  function event(e){switch(e.type){
    case 'shot':{barrelTip.getWorldPosition(tmpV);spawnTracer(tmpV,tmpV2.set(e.to.x,e.to.y,e.to.z),e.color);muzzleT=.05;recoil=Math.min(1,recoil+.6);
      muzzleLight.color.set(e.color);muzzleLight.position.copy(tmpV);muzzleLight.intensity=20;
      burst(e.to,e.world?0xd9a05a:0xffd9a0,e.world?4:6,2.2,.3,.25,5);trauma=Math.min(1,trauma+.04);break;}
    case 'enemyHit':spawnNum(e.pos,String(e.dmg),e.crit?'#ffc23d':'#f0e6d2',e.crit);burst(e.pos,0xd98a6a,5,2.5,.35,.3,4);break;
    case 'enemyDeath':{const def=BAL.enemies[e.kind];burst(e.pos,def.color,e.boss?60:16,e.boss?7:4,.5,.6,5);spawnDebris(e.pos,def.color,e.boss?10:4);
      spawnRing({x:e.pos.x,y:0,z:e.pos.z},e.boss?6:1.6,def.color,.45);if(e.boss)trauma=Math.min(1,trauma+.5);break;}
    case 'towerShot':{const fx=[...towerFx.values()].find(f=>Math.hypot(f.grp.position.x-e.pos.x,f.grp.position.z-e.pos.z)<1.5);
      if(fx){fx.flash.material.opacity=.8;fx.flash.scale.setScalar(.6+Math.random()*.4);fx.recoil=1;}burst(e.pos,0xff5a26,6,1.5,.4,.35,1);break;}
    case 'splash':burst(e.pos,0xff5a26,e.small?12:26,e.small?3.5:5.5,.6,.55,6);burst(e.pos,0xffc23d,e.small?5:10,3,.4,.4,3);spawnRing(e.pos,e.r,0xff5a26,.5);trauma=Math.min(1,trauma+(e.small?.08:.14));break;
    case 'cryo':spawnRing(e.pos,e.r,0x7fd4ff,.6);burst(e.pos,0x7fd4ff,10,2.5,.4,.5,.5);break;
    case 'chain':spawnBeam(e.pts,0xfff0b0);e.pts.slice(1).forEach(p=>burst(p,0xffd23d,5,2.5,.35,.3,3));break;
    case 'place':spawnRing(e.pos,2.4,BAL.defenders[e.kind].color,.55);burst(e.pos,0xd9a05a,14,3,.4,.5,3);spawnFlash(e.pos,2.4,3,2.4,0xd8d8e2,.4);bake();break;
    case 'upgrade':spawnFlash(e.pos,2.5,3.2,2.5,0xd8d8e2,.45);burst(e.pos,0xffffff,18,3,.4,.6,-1);spawnRing(e.pos,2.6,BAL.defenders[e.kind].color,.5);bake();break;
    case 'tierUp':spawnFlash(e.pos,3,4,3,0xe8e8f2,.6);burst(e.pos,0xffffff,30,4.5,.45,.8,-1);burst(e.pos,BAL.defenders[e.kind].color,26,5,.5,.8,-1);
      spawnRing(e.pos,3.6,BAL.defenders[e.kind].color,.8);trauma=Math.min(1,trauma+.15);bake();break;
    case 'repair':spawnRing(e.pos,2.2,0x8fe08a,.5);burst(e.pos,0x8fe08a,10,2,.4,.6,-1);break;
    case 'salvage':spawnRing(e.pos,2.2,0xffc23d,.4);burst(e.pos,0xffc23d,12,2.5,.4,.5,2);bake();break;
    case 'towerDown':burst(e.pos,0xd9a05a,24,5,.5,.6,6);spawnDebris(e.pos,BAL.defenders[e.kind].color,6);spawnRing(e.pos,3,0xff4444,.5);trauma=Math.min(1,trauma+.22);bake();break;
    case 'towerHit':burst({x:e.pos.x,y:(e.pos.y||0)+1.2,z:e.pos.z},0xffc23d,4,2,.3,.3,4);break;
    case 'stomp':spawnRing(e.pos,e.r,0xb03aff,.5);trauma=Math.min(1,trauma+.08);break;
    case 'coreHit':coreFlashT=.5;trauma=Math.min(1,trauma+.55);spawnRing({x:coreRefs.core.position.x,y:.3,z:coreRefs.core.position.z},6.5,0xff4444,.6);burst({x:coreRefs.core.position.x,y:3.3,z:coreRefs.core.position.z},0xff4444,20,4,.5,.5,3);break;
    case 'playerDown':trauma=Math.min(1,trauma+.6);break;
    case 'respawn':spawnRing({x:sim_spawn_x(),y:0,z:sim_spawn_z()},2.5,0xffb347,.6);break;
    case 'fell':trauma=Math.min(1,trauma+.4);break;
    case 'dash':trauma=Math.min(1,trauma+.06);break;
    case 'land':burst(e.pos,0x8a7a66,8,1.8,.35,.35,2);landDip=.12;break;
    case 'jump':burst({x:camera.position.x,y:camera.position.y-1.5,z:camera.position.z},0x8a7a66,4,1.2,.3,.3,2);break;
    case 'spawn':gatePulse[e.gate]=1;spawnRing(e.pos,2.2,currentLevel.palette.lane,.5);if(e.boss)trauma=Math.min(1,trauma+.3);break;
    case 'brood':burst(e.pos,0xb03aff,8,2.5,.35,.4,3);break;
    case 'victory':for(let i=0;i<8;i++)fireworks.push({t:i*.3,pos:{x:(Math.random()-.5)*20,y:6+Math.random()*8,z:(Math.random()-.5)*20},color:[0xffc23d,0xffb347,0x9ccb5a,0x7fd4ff][i%4]});break;
    case 'defeat':burst({x:coreRefs.core.position.x,y:3.3,z:coreRefs.core.position.z},0xff4444,70,8,.7,1,4);spawnRing({x:coreRefs.core.position.x,y:.3,z:coreRefs.core.position.z},12,0xff4444,1);trauma=1;break;}}
  let _spawn={x:0,z:11.5};
  function sim_spawn_x(){return _spawn.x;}function sim_spawn_z(){return _spawn.z;}
  function updateCamera(sim,alpha,dt,mode){const p=sim.player,P=BAL.player;_spawn=sim.spawn;
    const C=sim.corePos;
    if(mode==='title'){const R=Math.max(sim.bounds.w,sim.bounds.d)*.85;const a=clock*.07;
      camera.position.set(C.x+Math.sin(a)*R,9+Math.sin(clock*.2)*1.5,C.z+Math.cos(a)*R);
      camera.lookAt(C.x,3,C.z);vm.visible=false;if(Math.abs(camera.fov-62)>.05){camera.fov=62;camera.updateProjectionMatrix();}return;}
    vm.visible=true;
    const x=lerp(p.px,p.x,alpha),z=lerp(p.pz,p.z,alpha),feet=lerp(p.pfeet,p.feet,alpha);
    const targetY=feet+(p.deadT>0?.5:P.eye);camY+=(targetY-camY)*Math.min(1,dt*14);
    landDip=Math.max(0,landDip-dt*.6);trauma=Math.max(0,trauma-dt*1.7);const sh=trauma*trauma;
    const bobY=p.grounded&&p.moving&&p.deadT<=0?Math.sin(p.walkT*17)*.028*(1-p.ads*.7):0;
    camera.position.set(x+(Math.random()-.5)*sh*.3,camY+bobY-landDip+(Math.random()-.5)*sh*.3,z+(Math.random()-.5)*sh*.3);
    camera.rotation.y=p.yaw+(Math.random()-.5)*sh*.05;
    camera.rotation.x=p.pitch+(Math.random()-.5)*sh*.05+recoil*.012;
    const strafe=(p.vx*Math.cos(p.yaw)-p.vz*Math.sin(p.yaw))/P.walk;
    camera.rotation.z=-strafe*.018+(p.dashT>0?.05:0)+(p.deadT>0?.35:0)+(Math.random()-.5)*sh*.04;
    const WS=BAL.weaponShared,dashKick=p.dashT>0?6:0;
    const targetFov=baseFov*(1-(1-WS.adsZoom)*p.ads)+dashKick;
    if(Math.abs(camera.fov-targetFov)>.02){camera.fov+=(targetFov-camera.fov)*Math.min(1,dt*12);camera.updateProjectionMatrix();}
    recoil=Math.max(0,recoil-dt*9);
    guns.forEach((g,i)=>{g.visible=i===p.wIdx;});
    const gun=guns[p.wIdx];const adsT=p.ads;
    const hip={x:.3,y:-.27,z:-.52},ads={x:0,y:-.16,z:-.36};const build=sim.buildMode?1:0;
    vmSwayX+=((-vmSwayTarget.x)-vmSwayX)*Math.min(1,dt*8);vmSwayY+=((-vmSwayTarget.y)-vmSwayY)*Math.min(1,dt*8);
    vmSwayTarget.x*=Math.max(0,1-dt*10);vmSwayTarget.y*=Math.max(0,1-dt*10);
    const bobX=p.grounded&&p.moving?Math.sin(p.walkT*8.5)*.011*(1-adsT*.85):0;
    const ws=sim.player.weapons[p.wIdx],W=BAL.weapons[p.wIdx];
    gun.position.set(lerp(hip.x,ads.x,adsT)+bobX+vmSwayX*.02,lerp(hip.y,ads.y,adsT)+Math.abs(Math.sin(p.walkT*17))*.008*(1-adsT)-build*.14+vmSwayY*.02,lerp(hip.z,ads.z,adsT)+recoil*.07);
    gun.rotation.x=recoil*.09-build*.4+(ws.reloading?-Math.sin(Math.min(1,ws.reloadT/W.reload)*Math.PI)*.55:0);
    gun.rotation.y=(1-adsT)*.04+vmSwayX*.03;gun.rotation.z=p.dashT>0?.1:0;
    muzzleT=Math.max(0,muzzleT-dt);muzzleFlash.material.opacity=muzzleT>0?.8:0;muzzleFlash.scale.setScalar(.22+Math.random()*.18);muzzleFlash.material.rotation=Math.random()*TAU;
    muzzleLight.intensity=Math.max(0,muzzleLight.intensity-dt*240);
    if(p.deadT>0)vm.visible=false;}
  let emberT=0;
  function render(sim,alpha,dt,mode){clock+=dt;const c=coreRefs;
    if(c.crystal){c.crystal.rotation.y=clock*.5;c.crystal.position.y=3.3+Math.sin(clock*1.1)*.12;
      c.c2.rotation.y=-clock*.4;c.c3.rotation.y=clock*.35;
      c.ring.rotation.z=clock*.5;c.ring.rotation.x=Math.sin(clock*.3)*.5;
      c.dots.rotation.y-=dt*.25;c.dots.userData.mat.emissiveIntensity=.9+Math.sin(clock*2.2)*.3;
      coreFlashT=Math.max(0,coreFlashT-dt);
      const coreFrac=sim.core.hp/sim.core.max;
      c.mat.emissiveIntensity=1.6+Math.sin(clock*2.2)*.4+coreFlashT*4;
      c.mat.emissive.set(coreFlashT>0?0xff2e2e:c.color);
      c.light.intensity=80+Math.sin(clock*2.2)*20+coreFlashT*200;
      c.glow.material.opacity=.28+Math.sin(clock*2.2)*.08+coreFlashT*.4;
      c.beam.material.opacity=.04+Math.sin(clock*1.4)*.015;
      const hpB=Math.round(coreFrac*40);if(hpB!==c.hpLast){c.hpLast=hpB;updateCoreRing(coreFrac);}}
    torchSprites.forEach((fl,i)=>{const f=.5+Math.sin(clock*9+i*2.1)*.12+Math.sin(clock*23+i)*.08;fl.material.opacity=f;fl.scale.setScalar(.7+Math.sin(clock*11+i)*.1);});
    torchLights.forEach((l,i)=>{l.intensity=18+Math.sin(clock*9+i*2.1)*5+Math.sin(clock*23+i)*3;});
    emberT-=dt;if(emberT<=0&&quality!=='low'){emberT=.2;const tp=torchPos[(Math.random()*torchPos.length)|0];
      if(tp)spawnP(tp.x+(Math.random()-.5)*.2,2.1,tp.z+(Math.random()-.5)*.2,(Math.random()-.5)*.3,1+Math.random(),(Math.random()-.5)*.3,0xff9a3a,.25,.8,-.4);}
    for(let i=0;i<gateUniforms.length;i++){gateUniforms[i].uTime.value=clock;gatePulse[i]=Math.max(0,gatePulse[i]-dt*1.5);
      const target=(sim.gatesActive[i]&&sim.state==='combat'?.6:.1)+gatePulse[i];
      gateUniforms[i].uActive.value+=(target-gateUniforms[i].uActive.value)*Math.min(1,dt*5);}
    for(const tex of laneTexes)tex.offset.x-=dt*.5;
    if(waterMesh)waterMesh.material.opacity=.4+Math.sin(clock*.8)*.06;
    if(quality!=='low'){for(let i=0;i<dustN;i++){const b=dustBase[i];dustPos[i*3]=b.x+Math.sin(clock*.16+b.ph)*1.2;dustPos[i*3+1]=b.y+Math.sin(clock*.3+b.ph*2)*.7;dustPos[i*3+2]=b.z+Math.cos(clock*.13+b.ph)*1.2;}dustGeo.attributes.position.needsUpdate=true;}
    for(let i=fireworks.length-1;i>=0;i--){fireworks[i].t-=dt;if(fireworks[i].t<=0){burst(fireworks[i].pos,fireworks[i].color,34,6,.5,.9,3);fireworks.splice(i,1);}}
    syncEntities(sim,alpha,dt);updateParticles(dt);
    for(const fx of flashes)if(fx.m.visible){fx.t+=dt;const k=fx.t/fx.dur;if(k>=1){fx.m.visible=false;continue;}fx.m.material.opacity=.45*(1-k);fx.m.scale.multiplyScalar(1+dt*.6);}
    for(const fx of rings)if(fx.m.visible){fx.t+=dt;const k=fx.t/fx.dur;if(k>=1){fx.m.visible=false;continue;}fx.m.scale.setScalar(.3+fx.r*k);fx.m.material.opacity=.8*(1-k);}
    for(const fx of tracers)if(fx.m.visible){fx.t-=dt;fx.m.material.opacity=Math.max(0,fx.t/.07)*.8;if(fx.t<=0)fx.m.visible=false;}
    for(const fx of beams)if(fx.m.visible){fx.t-=dt;fx.m.material.opacity=Math.max(0,fx.t/.13);if(fx.t<=0)fx.m.visible=false;}
    for(const fx of nums)if(fx.sp.visible){fx.t-=dt;if(fx.t<=0){fx.sp.visible=false;continue;}fx.sp.position.y+=fx.vy*dt;fx.vy*=1-dt*2;fx.sp.material.opacity=Math.min(1,fx.t/.3);}
    for(const fx of debris)if(fx.m.visible){fx.t-=dt;if(fx.t<=0){fx.m.visible=false;continue;}fx.vy-=12*dt;
      fx.m.position.x+=fx.vx*dt;fx.m.position.y+=fx.vy*dt;fx.m.position.z+=fx.vz*dt;
      if(fx.m.position.y<.08){fx.m.position.y=.08;fx.vy*=-.4;fx.vx*=.7;fx.vz*=.7;}
      fx.m.rotation.x+=fx.rx*dt;fx.m.rotation.z+=fx.rz*dt;fx.m.scale.setScalar(Math.min(1,fx.t/.3));}
    updateCamera(sim,alpha,dt,mode);
    if(useBloom&&composer)composer.render();else renderer.render(scene,camera);}
  function resize(){const w=window.innerWidth,h=window.innerHeight;
    const pr=quality==='low'?1:quality==='medium'?Math.min(devicePixelRatio||1,1.5):Math.min(devicePixelRatio||1,2);
    renderer.setPixelRatio(pr);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();pMat.uniforms.uPR.value=pr;
    if(composer){composer.setPixelRatio(pr);composer.setSize(w,h);}}
  function setupComposer(){if(composer){composer.dispose?.();composer=null;}
    if(useBloom){composer=new EffectComposer(renderer);composer.addPass(new RenderPass(scene,camera));
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(window.innerWidth,window.innerHeight),.3,.4,.9));composer.addPass(new OutputPass());}}
  function setQuality(q){quality=q;useBloom=q!=='low';renderer.shadowMap.enabled=q!=='low';
    scene.traverse(o=>{if(o.material)o.material.needsUpdate=true;});dust.visible=q!=='low';setupComposer();resize();bake();}
  function reset(){for(const[,fx]of enemyFx){scene.remove(fx.root);fx.mat.dispose();}enemyFx.clear();
    for(const[,fx]of towerFx)scene.remove(fx.grp);towerFx.clear();
    for(const[,fx]of projFx){scene.remove(fx.m);fx.m.material.dispose();}projFx.clear();
    for(let i=0;i<PMAX;i++)pLife[i]=0;
    for(const fx of rings)fx.m.visible=false;for(const fx of tracers)fx.m.visible=false;for(const fx of beams)fx.m.visible=false;
    for(const fx of nums)fx.sp.visible=false;for(const fx of debris)fx.m.visible=false;for(const fx of flashes)fx.m.visible=false;
    fireworks.length=0;trauma=0;coreFlashT=0;camY=BAL.player.eye;recoil=0;if(coreRefs.core)coreRefs.hpLast=-1;bake();}
  buildWorld(currentLevel);setupComposer();resize();bake();
  return{render,event,reset,resize,setQuality,setLevel:buildWorld,setFov(f){baseFov=f;},
    addSway(x,y){vmSwayTarget.x=clamp(vmSwayTarget.x+x*2.4,-1,1);vmSwayTarget.y=clamp(vmSwayTarget.y+y*2.4,-1,1);},
    shake(v){trauma=Math.min(1,trauma+v);},renderer};}
