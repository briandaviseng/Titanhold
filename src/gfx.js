// TITANHOLD — Three.js dungeon renderer.
// Defenders rebuilt from the original pixel towers: three spires, floating gem
// crown, dotted rune ring, tier flash-box on upgrade; richer stone, torches, rays.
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
export function createGfx(canvas,settings){
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;
  const scene=new THREE.Scene();scene.fog=new THREE.FogExp2(0x171219,.02);
  const camera=new THREE.PerspectiveCamera(settings.fov,1,.08,400);camera.rotation.order='YXZ';scene.add(camera);
  let baseFov=settings.fov,quality=settings.quality,useBloom=quality!=='low',composer=null;
  let clock=0,trauma=0,camY=BAL.player.eye,landDip=0,recoil=0,vmSwayX=0,vmSwayY=0;
  const tmpV=new THREE.Vector3(),tmpV2=new THREE.Vector3();
  const std=(color,rough=.9,metal=.05,emissive=0x000000,ei=1)=>new THREE.MeshStandardMaterial({color,roughness:rough,metalness:metal,emissive,emissiveIntensity:ei,flatShading:true});
  const glowTex=canvasTex(128,(g,s)=>{const gr=g.createRadialGradient(s/2,s/2,0,s/2,s/2,s/2);gr.addColorStop(0,'rgba(255,255,255,1)');gr.addColorStop(.35,'rgba(255,255,255,.45)');gr.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gr;g.fillRect(0,0,s,s);});
  const blobTex=canvasTex(128,(g,s)=>{const gr=g.createRadialGradient(s/2,s/2,0,s/2,s/2,s/2);gr.addColorStop(0,'rgba(0,0,0,.7)');gr.addColorStop(.7,'rgba(0,0,0,.3)');gr.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=gr;g.fillRect(0,0,s,s);});
  const sprite=(color,scale,opacity=1)=>{const m=new THREE.SpriteMaterial({map:glowTex,color,transparent:true,opacity,blending:THREE.AdditiveBlending,depthWrite:false});const sp=new THREE.Sprite(m);sp.scale.setScalar(scale);return sp;};
  // stone texture with mortar, cracks, speckle — used as map + bump
  function stoneTex(base,mortar,moss){return canvasTex(512,(g,s)=>{
    g.fillStyle=base;g.fillRect(0,0,s,s);
    const rows=8,cols=4;
    for(let r=0;r<rows;r++){const off=(r%2)*.5;
      for(let c=-1;c<cols;c++){const x=(c+off)*(s/cols),y=r*(s/rows),w=s/cols,h=s/rows;
        const v=(Math.random()-.5)*18;
        g.fillStyle=`rgba(${v>0?255:0},${v>0?255:0},${v>0?255:0},${Math.abs(v)/255})`;
        g.fillRect(x+2,y+2,w-4,h-4);
        g.strokeStyle=mortar;g.lineWidth=4;g.strokeRect(x+1,y+1,w-2,h-2);
        if(Math.random()<.3){g.strokeStyle='rgba(0,0,0,.35)';g.lineWidth=1.5;g.beginPath();
          g.moveTo(x+w*.3,y+h*.2);g.lineTo(x+w*.5,y+h*.55);g.lineTo(x+w*.42,y+h*.85);g.stroke();}}}
    for(let i=0;i<420;i++){g.fillStyle=`rgba(0,0,0,${Math.random()*.22})`;g.fillRect(Math.random()*s,Math.random()*s,2,2);}
    if(moss)for(let i=0;i<60;i++){g.fillStyle=`rgba(120,170,80,${.05+Math.random()*.12})`;
      g.beginPath();g.arc(Math.random()*s,Math.random()*s,4+Math.random()*10,0,TAU);g.fill();}
  },true);}
  // lights / cave dome / motes / god rays
  const hemi=new THREE.HemisphereLight(0x6a5a70,0x2a1a14,.5);scene.add(hemi);
  const key=new THREE.DirectionalLight(0xffb37a,1.5);key.position.set(26,40,-20);key.castShadow=true;
  key.shadow.mapSize.set(2048,2048);key.shadow.camera.left=-44;key.shadow.camera.right=44;key.shadow.camera.top=44;key.shadow.camera.bottom=-44;
  key.shadow.camera.near=5;key.shadow.camera.far=130;key.shadow.bias=-.0006;scene.add(key);scene.add(key.target);
  const rim=new THREE.DirectionalLight(0x7fd4ff,.4);rim.position.set(-24,18,30);scene.add(rim);
  const skyU={uTop:{value:new THREE.Color(.03,.02,.04)},uHor:{value:new THREE.Color(.12,.07,.05)}};
  const dome=new THREE.Mesh(new THREE.SphereGeometry(280,24,16),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,uniforms:skyU,
    vertexShader:'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec3 vP;uniform vec3 uTop,uHor;void main(){float h=normalize(vP).y;vec3 c=mix(uHor,uTop,smoothstep(-.1,.5,h));gl_FragColor=vec4(c,1.);}'}));
  scene.add(dome);
  const torchLights=[];for(let i=0;i<3;i++){const l=new THREE.PointLight(0xff9a3a,0,22,2);scene.add(l);torchLights.push(l);}
  const rays=[];
  for(let i=0;i<3;i++){const m=new THREE.Mesh(new THREE.ConeGeometry(3.2,16,12,1,true),
    new THREE.MeshBasicMaterial({color:0xffd9a0,transparent:true,opacity:.045,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
    m.position.set(0,10,0);m.visible=false;scene.add(m);rays.push(m);}
  const dustN=280;const dustGeo=new THREE.BufferGeometry();const dustPos=new Float32Array(dustN*3),dustBase=[];
  for(let i=0;i<dustN;i++){const a=Math.random()*TAU,r=Math.sqrt(Math.random())*30;const x=Math.sin(a)*r,y=Math.random()*8+.3,z=Math.cos(a)*r;dustPos[i*3]=x;dustPos[i*3+1]=y;dustPos[i*3+2]=z;dustBase.push({x,y,z,ph:Math.random()*TAU});}
  dustGeo.setAttribute('position',new THREE.BufferAttribute(dustPos,3));
  const dust=new THREE.Points(dustGeo,new THREE.PointsMaterial({color:0xd9a05a,size:.06,transparent:true,opacity:.45,blending:THREE.AdditiveBlending,depthWrite:false}));
  scene.add(dust);
  function bake(){renderer.shadowMap.needsUpdate=true;}
  // particles
  const PMAX=1300;const pGeo=new THREE.BufferGeometry();
  const pPos=new Float32Array(PMAX*3),pCol=new Float32Array(PMAX*3),pSize=new Float32Array(PMAX),pLife=new Float32Array(PMAX);
  const pVel=new Float32Array(PMAX*3),pMax=new Float32Array(PMAX),pGrav=new Float32Array(PMAX);
  pGeo.setAttribute('position',new THREE.BufferAttribute(pPos,3));pGeo.setAttribute('aColor',new THREE.BufferAttribute(pCol,3));
  pGeo.setAttribute('aSize',new THREE.BufferAttribute(pSize,1));pGeo.setAttribute('aLife',new THREE.BufferAttribute(pLife,1));
  const pMat=new THREE.ShaderMaterial({transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,uniforms:{uPR:{value:1}},
    vertexShader:'attribute float aSize;attribute float aLife;attribute vec3 aColor;varying float vL;varying vec3 vC;uniform float uPR;void main(){vL=aLife;vC=aColor;vec4 mv=modelViewMatrix*vec4(position,1.);float s=aSize*uPR*(260./max(1.,-mv.z))*smoothstep(0.,.12,aLife);gl_PointSize=min(s,90.*uPR);gl_Position=projectionMatrix*mv;}',
    fragmentShader:'varying float vL;varying vec3 vC;void main(){vec2 p=gl_PointCoord*2.-1.;float d=dot(p,p);if(d>1.)discard;float a=(1.-d)*(1.-d)*vL;gl_FragColor=vec4(vC*(1.+vL*1.4),a);}'});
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
  // upgrade flash boxes (the gray flash envelope from the original towers)
  const flashes=[];const flashGeo=new THREE.BoxGeometry(1,1,1);
  for(let i=0;i<8;i++){const m=new THREE.Mesh(flashGeo,new THREE.MeshBasicMaterial({color:0xd8d8e2,transparent:true,opacity:0,depthWrite:false}));m.visible=false;scene.add(m);flashes.push({m,t:0,dur:.45});}
  function spawnFlash(pos,sx,sy,sz,color,dur=.45){const fx=flashes.find(f=>!f.m.visible)||flashes[0];
    fx.m.visible=true;fx.t=0;fx.dur=dur;fx.m.position.set(pos.x,pos.y+sy*.5,pos.z);fx.m.scale.set(sx,sy,sz);fx.m.material.color.set(color);fx.m.material.opacity=.5;}
  const tracers=[];const tracerGeo=new THREE.BoxGeometry(1,1,1);
  for(let i=0;i<24;i++){const m=new THREE.Mesh(tracerGeo,new THREE.MeshBasicMaterial({color:0xffc23d,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false}));m.visible=false;scene.add(m);tracers.push({m,t:0});}
  function spawnTracer(a,b,color){const fx=tracers.find(f=>!f.m.visible)||tracers[0];const len=a.distanceTo(b);if(len<.1)return;
    fx.m.visible=true;fx.t=.07;fx.m.position.copy(a).add(b).multiplyScalar(.5);fx.m.scale.set(.03,.03,len);fx.m.lookAt(b);fx.m.material.color.set(color);fx.m.material.opacity=.9;}
  const beams=[];
  for(let i=0;i<12;i++){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(60*3),3));
    const m=new THREE.Line(g,new THREE.LineBasicMaterial({color:0xfff0b0,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false}));m.visible=false;m.frustumCulled=false;scene.add(m);beams.push({m,t:0});}
  function spawnBeam(pts,color){const fx=beams.find(f=>!f.m.visible)||beams[0];const arr=fx.m.geometry.attributes.position.array;let n=0;
    for(let i=0;i<pts.length-1&&n<58;i++){const a=pts[i],b=pts[i+1];
      for(let k=0;k<4&&n<59;k++){const t=k/4;const j=k===0?0:.5;arr[n*3]=lerp(a.x,b.x,t)+(Math.random()-.5)*j;arr[n*3+1]=lerp(a.y,b.y,t)+(Math.random()-.5)*j;arr[n*3+2]=lerp(a.z,b.z,t)+(Math.random()-.5)*j;n++;}}
    const lp=pts[pts.length-1];arr[n*3]=lp.x;arr[n*3+1]=lp.y;arr[n*3+2]=lp.z;n++;
    fx.m.geometry.setDrawRange(0,n);fx.m.geometry.attributes.position.needsUpdate=true;fx.m.material.color.set(color);fx.m.material.opacity=1;fx.m.visible=true;fx.t=.13;}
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
  const muzzleLight=new THREE.PointLight(0xffc23d,0,10,2);scene.add(muzzleLight);
  let coreFlashT=0;const fireworks=[];
  // ---- rebuildable cavern ----
  const world=new THREE.Group();scene.add(world);
  let worldDisposables=[],padRims=[],laneTexes=[],gateUniforms=[],gatePulse=[],torchSprites=[],torchPos=[],waterMesh=null,coreRefs={},currentLevel=BAL.levels[0];
  const EG={sphere:new THREE.SphereGeometry(1,10,8),box:new THREE.BoxGeometry(1,1,1),tetra:new THREE.TetrahedronGeometry(1,0),cone:new THREE.ConeGeometry(1,1,6),octa:new THREE.OctahedronGeometry(1,0),torus:new THREE.TorusGeometry(1,.06,6,24)};
  function track(...o){worldDisposables.push(...o);return o[0];}
  function makeRampGeo(){const w=1,d=1,h=1;const A=[0,0,-w/2],B=[0,0,w/2],C=[d,0,w/2],D=[d,0,-w/2],E=[d,h,-w/2],F=[d,h,w/2];
    const tris=[A,B,F,A,F,E,D,E,F,D,F,C,A,E,D,B,C,F,A,D,C,A,C,B];const pos=new Float32Array(tris.length*3);
    tris.forEach((v,i)=>{pos[i*3]=v[0];pos[i*3+1]=v[1];pos[i*3+2]=v[2];});
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.computeVertexNormals();return g;}
  const rampGeoBase=makeRampGeo();
  function clearWorld(){for(const d of worldDisposables)if(d&&d.dispose)d.dispose();worldDisposables=[];world.clear();
    padRims=[];laneTexes=[];gateUniforms=[];gatePulse=[];torchSprites=[];torchPos=[];waterMesh=null;coreRefs={};}
  function dottedRing(radius,color,count,y){const grp=new THREE.Group();
    const mat=new THREE.MeshStandardMaterial({color:0x141018,roughness:.4,emissive:color,emissiveIntensity:1.6,flatShading:true});
    const geo=new THREE.BoxGeometry(.1,.06,.1);
    for(let i=0;i<count;i++){const a=(i/count)*TAU;const m=new THREE.Mesh(geo,mat);
      m.position.set(Math.sin(a)*radius,y,Math.cos(a)*radius);m.rotation.y=a;grp.add(m);}
    for(let i=0;i<4;i++){const a=(i/4)*TAU;const m=new THREE.Mesh(new THREE.OctahedronGeometry(.12,0),mat);
      m.position.set(Math.sin(a)*radius,y+.06,Math.cos(a)*radius);grp.add(m);}
    grp.userData.mat=mat;return grp;}
  function buildWorld(level){clearWorld();currentLevel=level;const A=level.arena,P=level.palette,env=level.env;
    scene.fog.color.set(P.fog);scene.fog.density=env.void?.028:.02;
    skyU.uTop.value.setRGB(P.sky[0]*.4,P.sky[1]*.4,P.sky[2]*.4);skyU.uHor.value.setRGB(P.sky[0]*2,P.sky[1]*2,P.sky[2]*2);
    rim.color.set(P.accent);
    const floorTex=track(stoneTex('#'+P.floor.toString(16).padStart(6,'0'),'rgba(0,0,0,.5)',!!env.mushrooms));
    floorTex.repeat.set(7,7);
    const wallTex=track(stoneTex('#'+new THREE.Color(P.floor).multiplyScalar(.8).getHexString(),'rgba(0,0,0,.55)',false));
    wallTex.repeat.set(2,1);
    const rock=track(new THREE.MeshStandardMaterial({map:floorTex,bumpMap:floorTex,bumpScale:.03,roughness:.95,metalness:.05}));
    const rockDark=track(new THREE.MeshStandardMaterial({map:wallTex,bumpMap:wallTex,bumpScale:.04,color:new THREE.Color(P.floor).multiplyScalar(.6),roughness:.95}));
    const rockLight=track(new THREE.MeshStandardMaterial({map:wallTex,bumpMap:wallTex,bumpScale:.03,color:new THREE.Color(P.floor).multiplyScalar(1.5),roughness:.9}));
    const trim=track(std(0x1a1210,.7,.1,P.accent,1.2));
    const add=m=>{world.add(m);return m;};
    if(!env.void){
      const side=add(new THREE.Mesh(track(new THREE.CylinderGeometry(A.radius,A.radius+3,3,48)),rockDark));side.position.y=-1.5;side.receiveShadow=true;
      const top=add(new THREE.Mesh(track(new THREE.CircleGeometry(A.radius,48)),rock));
      top.rotation.x=-Math.PI/2;top.position.y=.001;top.receiveShadow=true;
    }else{
      for(const lane of A.lanes)for(let i=0;i<lane.length-1;i++){const a=lane[i],b=lane[i+1];
        const w=Math.abs(b.x-a.x)+4,d=Math.abs(b.z-a.z)+4;
        const m=add(new THREE.Mesh(track(new THREE.BoxGeometry(w,1.2,d)),rockLight));m.position.set((a.x+b.x)/2,-.6,(a.z+b.z)/2);m.receiveShadow=true;m.castShadow=true;
        const rail=add(new THREE.Mesh(track(new THREE.BoxGeometry(w+.2,.12,d+.2)),trim));rail.position.set((a.x+b.x)/2,.02,(a.z+b.z)/2);}
      const hub=add(new THREE.Mesh(track(new THREE.CylinderGeometry(8,9,1.4,24)),rockLight));hub.position.y=-.7;hub.receiveShadow=true;
      for(const p of A.pads){const m=add(new THREE.Mesh(track(new THREE.CylinderGeometry(2.1,2.4,1.4,10)),rockLight));m.position.set(p.x,-.7,p.z);m.receiveShadow=true;}
    }
    for(let i=0;i<26;i++){const a=(i/26)*TAU,gx=Math.sin(a)*(A.radius-.4),gz=Math.cos(a)*(A.radius-.4);
      let nearGate=false;for(const g of A.gates)if(Math.hypot(gx-g.x,gz-g.z)<5.5)nearGate=true;
      if(nearGate)continue;
      const h=2+Math.random()*3;const m=add(new THREE.Mesh(track(new THREE.ConeGeometry(1.4+Math.random(),h,6)),rock));
      m.position.set(gx,h/2,gz);m.rotation.y=Math.random()*TAU;m.castShadow=true;m.receiveShadow=true;
      const st=add(new THREE.Mesh(track(new THREE.ConeGeometry(.8+Math.random()*.8,3+Math.random()*4,6)),rockDark));
      st.position.set(gx*.9,14+Math.random()*6,gz*.9);st.rotation.x=Math.PI;st.rotation.y=Math.random()*TAU;}
    for(let i=0;i<10;i++){const a=Math.random()*TAU,r=8+Math.random()*(A.radius-12);
      const st=add(new THREE.Mesh(track(new THREE.ConeGeometry(.6+Math.random()*.7,3+Math.random()*5,6)),rockDark));
      st.position.set(Math.sin(a)*r,15+Math.random()*6,Math.cos(a)*r);st.rotation.x=Math.PI;}
    for(const p of A.platforms){const m=add(new THREE.Mesh(track(new THREE.BoxGeometry(p.w,p.h,p.d)),rockLight));m.position.set(p.x+p.w/2,p.h/2,p.z+p.d/2);m.castShadow=true;m.receiveShadow=true;
      const t=add(new THREE.Mesh(track(new THREE.BoxGeometry(p.w+.06,.06,p.d+.06)),trim));t.position.set(p.x+p.w/2,p.h+.01,p.z+p.d/2);}
    for(const r of A.ramps){const g=track(rampGeoBase.clone());g.scale(r.d,r.h,r.w);const m=add(new THREE.Mesh(g,rockLight));
      m.position.set(r.x,0,r.z);m.rotation.y=r.dir==='x+'?0:r.dir==='x-'?Math.PI:r.dir==='z+'?-Math.PI/2:Math.PI/2;m.castShadow=true;m.receiveShadow=true;}
    for(const b of A.blocks){const m=add(new THREE.Mesh(track(new THREE.BoxGeometry(b.w,b.h,b.d)),rock));m.position.set(b.x+b.w/2,b.h/2,b.z+b.d/2);m.castShadow=true;m.receiveShadow=true;}
    const padGeo=track(new THREE.CylinderGeometry(1.7,1.9,.14,10));const rimGeo=track(new THREE.RingGeometry(1.4,1.66,10));
    for(const p of A.pads){const y=p.y||0;const m=add(new THREE.Mesh(padGeo,rockLight));m.position.set(p.x,y+.07,p.z);m.receiveShadow=true;
      const rim=add(new THREE.Mesh(rimGeo,track(new THREE.MeshBasicMaterial({color:P.accent,transparent:true,opacity:.4,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}))));
      rim.rotation.x=-Math.PI/2;rim.position.set(p.x,y+.15,p.z);padRims.push(rim);}
    const laneUnit=track(new THREE.PlaneGeometry(1,1));laneUnit.rotateX(-Math.PI/2);
    const laneCol='#'+P.lane.toString(16).padStart(6,'0');
    for(const lane of A.lanes)for(let i=0;i<lane.length-1;i++){const a=lane[i],b=lane[i+1],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
      const base=add(new THREE.Mesh(laneUnit,track(new THREE.MeshBasicMaterial({color:0x000000,transparent:true,opacity:.28,depthWrite:false}))));
      base.scale.set(len,1,2.6);base.position.set((a.x+b.x)/2,.015,(a.z+b.z)/2);base.rotation.y=Math.atan2(-dz,dx);
      const tex=track(canvasTex(128,(g,s)=>{g.clearRect(0,0,s,s);g.strokeStyle=laneCol+'cc';g.lineWidth=13;g.lineCap='round';g.lineJoin='round';
        for(const off of[0,-44]){g.beginPath();g.moveTo(38+off,26);g.lineTo(80+off,64);g.lineTo(38+off,102);g.stroke();}},true));
      tex.repeat.set(len/2.4,1);laneTexes.push(tex);
      const m=add(new THREE.Mesh(laneUnit,track(new THREE.MeshBasicMaterial({map:tex,transparent:true,opacity:.4,blending:THREE.AdditiveBlending,depthWrite:false}))));
      m.scale.set(len,1,2.1);m.position.set((a.x+b.x)/2,.03,(a.z+b.z)/2);m.rotation.y=Math.atan2(-dz,dx);}
    torchPos=[];
    for(let i=0;i<6;i++){const a=(i/6)*TAU+.4;torchPos.push({x:Math.sin(a)*(A.radius-4),z:Math.cos(a)*(A.radius-4)});}
    torchPos.forEach((tp,i)=>{const post=add(new THREE.Mesh(track(new THREE.CylinderGeometry(.12,.16,2.2,6)),rockDark));post.position.set(tp.x,1.1,tp.z);post.castShadow=true;
      const bracket=add(new THREE.Mesh(track(new THREE.TorusGeometry(.2,.04,6,10)),rockDark));bracket.rotation.x=Math.PI/2;bracket.position.set(tp.x,2.15,tp.z);
      const bowl=add(new THREE.Mesh(track(new THREE.CylinderGeometry(.3,.18,.3,6)),rockDark));bowl.position.set(tp.x,2.3,tp.z);
      const fl=sprite(0xff9a3a,1.1,.8);fl.position.set(tp.x,2.6,tp.z);world.add(fl);torchSprites.push(fl);
      if(i<3){torchLights[i].position.set(tp.x,2.7,tp.z);torchLights[i].intensity=40;}});
    rays.forEach((r,i)=>{const a=(i/3)*TAU+.7;r.visible=quality!=='low';r.position.set(Math.sin(a)*(A.radius*.5),9,Math.cos(a)*(A.radius*.5));r.material.color.set(P.accent);});
    if(env.mushrooms)for(let i=0;i<16;i++){const a=Math.random()*TAU,r=6+Math.random()*(A.radius-10);const x=Math.sin(a)*r,z=Math.cos(a)*r;
      const stem=add(new THREE.Mesh(track(new THREE.CylinderGeometry(.08,.12,.5,6)),rockLight));stem.position.set(x,.25,z);
      const cap=add(new THREE.Mesh(track(new THREE.SphereGeometry(.3,8,6)),track(std(0x1a2a12,.6,.1,0x9ccb5a,1.4))));cap.scale.y=.6;cap.position.set(x,.55,z);
      const gl=sprite(0x9ccb5a,.9,.3);gl.position.set(x,.7,z);world.add(gl);}
    if(env.roots)for(let i=0;i<12;i++){const a=Math.random()*TAU,r=8+Math.random()*(A.radius-12);
      const root=add(new THREE.Mesh(track(new THREE.CylinderGeometry(.1,.2,5+Math.random()*4,5)),track(std(0x3a2a1a))));
      root.position.set(Math.sin(a)*r,12,Math.cos(a)*r);root.rotation.z=(Math.random()-.5)*.6;root.rotation.x=(Math.random()-.5)*.6;}
    if(env.crystals)for(let i=0;i<14;i++){const a=Math.random()*TAU,r=7+Math.random()*(A.radius-11);const x=Math.sin(a)*r,z=Math.cos(a)*r;
      const h=1+Math.random()*2.4;const c=add(new THREE.Mesh(track(new THREE.OctahedronGeometry(.5,0)),track(std(0x1a1026,.3,.1,P.accent,1.6))));
      c.scale.set(.6,h,.6);c.position.set(x,h*.5,z);c.rotation.y=Math.random()*TAU;c.castShadow=true;
      const gl=sprite(P.accent,1.4,.3);gl.position.set(x,h*.7,z);world.add(gl);}
    if(env.pillars)for(let i=0;i<8;i++){const a=(i/8)*TAU+.35,r=A.radius-8;const x=Math.sin(a)*r,z=Math.cos(a)*r;
      const p=add(new THREE.Mesh(track(new THREE.CylinderGeometry(.8,1,7,8)),rockLight));p.position.set(x,3.5,z);p.castShadow=true;
      const cap=add(new THREE.Mesh(track(new THREE.BoxGeometry(2.2,.5,2.2)),rock));cap.position.set(x,7.2,z);
      const band=add(new THREE.Mesh(track(new THREE.TorusGeometry(.9,.06,6,16)),trim));band.rotation.x=Math.PI/2;band.position.set(x,4.5,z);}
    if(env.lava)for(let i=0;i<10;i++){const a=Math.random()*TAU,r=6+Math.random()*(A.radius-10);
      const m=add(new THREE.Mesh(track(new THREE.PlaneGeometry(2+Math.random()*3,.6+Math.random()*.8)),track(new THREE.MeshBasicMaterial({color:0xff5a26,transparent:true,opacity:.7,blending:THREE.AdditiveBlending,depthWrite:false}))));
      m.rotation.x=-Math.PI/2;m.rotation.z=Math.random()*TAU;m.position.set(Math.sin(a)*r,.02,Math.cos(a)*r);
      const gl=sprite(0xff5a26,2,.25);gl.position.set(Math.sin(a)*r,.4,Math.cos(a)*r);world.add(gl);}
    if(env.water){waterMesh=add(new THREE.Mesh(track(new THREE.CircleGeometry(A.radius-1,48)),track(new THREE.MeshStandardMaterial({color:0x1a3a4a,transparent:true,opacity:.5,roughness:.12,metalness:.7}))));
      waterMesh.rotation.x=-Math.PI/2;waterMesh.position.y=.06;}
    // heartstone cluster + dotted rune ring
    const core=new THREE.Group();world.add(core);
    const s1=new THREE.Mesh(track(new THREE.CylinderGeometry(5.4,5.7,.18,24)),rock);s1.position.y=.09;s1.receiveShadow=true;core.add(s1);
    const s2=new THREE.Mesh(track(new THREE.CylinderGeometry(4.4,4.7,.17,24)),rockLight);s2.position.y=.265;s2.receiveShadow=true;core.add(s2);
    const ped=new THREE.Mesh(track(new THREE.CylinderGeometry(2.3,2.6,1.2,8)),rock);ped.position.y=.95;ped.castShadow=true;core.add(ped);
    const heartMat=track(std(0x2a1005,.3,.1,P.accent,2.4));
    const crystal=new THREE.Mesh(track(new THREE.OctahedronGeometry(1.2,0)),heartMat);crystal.position.y=3.3;core.add(crystal);
    const c2=new THREE.Mesh(track(new THREE.OctahedronGeometry(.6,0)),heartMat);c2.position.set(.9,2.6,.3);c2.rotation.z=.5;core.add(c2);
    const c3=new THREE.Mesh(track(new THREE.OctahedronGeometry(.5,0)),heartMat);c3.position.set(-.8,2.5,-.4);c3.rotation.z=-.4;core.add(c3);
    const c4=new THREE.Mesh(track(new THREE.OctahedronGeometry(.4,0)),heartMat);c4.position.set(.2,2.4,-.9);c4.rotation.x=.4;core.add(c4);
    const ring=new THREE.Mesh(track(new THREE.TorusGeometry(1.9,.055,8,48)),trim);ring.position.y=3.3;core.add(ring);
    const dots=dottedRing(5.9,P.accent,28,.05);core.add(dots);
    const beam=new THREE.Mesh(track(new THREE.CylinderGeometry(.5,1,26,16,1,true)),track(new THREE.MeshBasicMaterial({color:P.accent,transparent:true,opacity:.08,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide})));
    beam.position.y=14;core.add(beam);
    const glow=sprite(P.accent,7,.5);glow.position.y=3.3;core.add(glow);
    const light=new THREE.PointLight(P.accent,150,42,2);light.position.y=4;core.add(light);
    coreRefs={core,crystal,c2,c3,c4,ring,dots,beam,glow,light,hpMesh:null,hpLast:-1,mat:heartMat,color:P.accent};
    A.gates.forEach(g=>{const grp=new THREE.Group();grp.position.set(g.x,0,g.z);grp.rotation.y=Math.atan2(-g.x,-g.z);
      const pil=track(new THREE.BoxGeometry(1.2,5,1.2));
      const p1=new THREE.Mesh(pil,rock);p1.position.set(-2.5,2.5,0);p1.castShadow=true;grp.add(p1);
      const p2=p1.clone();p2.position.x=2.5;grp.add(p2);
      const lin=new THREE.Mesh(track(new THREE.BoxGeometry(6.2,1,1.2)),rock);lin.position.y=5.2;lin.castShadow=true;grp.add(lin);
      const u={uTime:{value:0},uColor:{value:new THREE.Color(P.lane)},uActive:{value:0}};
      const portal=new THREE.Mesh(track(new THREE.PlaneGeometry(4.6,4.6)),track(new THREE.ShaderMaterial({transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,uniforms:u,
        vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:'uniform float uTime;uniform vec3 uColor;uniform float uActive;varying vec2 vUv;void main(){vec2 p=vUv*2.-1.;float r=length(p);float a=atan(p.y,p.x);float sw=sin(a*3.+uTime*1.6-r*6.)*.5+.5;float ring=smoothstep(1.,.5,r);float cc=smoothstep(.5,0.,r);vec3 col=uColor*(.25+.7*sw)*ring+uColor*cc*1.4;gl_FragColor=vec4(col*(.7+.8*uActive),ring*(.25+.45*sw)*(.5+.5*uActive));}'})));
      portal.position.y=2.5;grp.add(portal);gateUniforms.push(u);gatePulse.push(0);
      const ring2=new THREE.Mesh(track(new THREE.RingGeometry(2.1,2.5,32)),track(new THREE.MeshBasicMaterial({color:P.lane,transparent:true,opacity:.35,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide})));
      ring2.rotation.x=-Math.PI/2;ring2.position.y=.03;grp.add(ring2);world.add(grp);});
    bake();}
  function updateCoreRing(frac){const c=coreRefs;if(c.hpMesh){c.hpMesh.geometry.dispose();c.core.remove(c.hpMesh);}
    const col=frac>.5?0xffb347:frac>.25?0xffc23d:0xff4444;
    c.hpMesh=new THREE.Mesh(new THREE.RingGeometry(6.2,6.5,64,1,Math.PI/2,Math.max(.02,frac)*TAU),
      new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:.85,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
    c.hpMesh.rotation.x=-Math.PI/2;c.hpMesh.position.y=.04;c.core.add(c.hpMesh);}
  function barSprite(){const c=document.createElement('canvas');c.width=64;c.height=10;const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
    const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false}));sp.scale.set(1.2,.19,1);
    const draw=f=>{const g=c.getContext('2d');g.clearRect(0,0,64,10);g.fillStyle='rgba(10,6,12,.85)';g.fillRect(0,0,64,10);g.fillStyle=f>.5?'#8fe08a':f>.25?'#ffc23d':'#ff4444';g.fillRect(2,2,60*clamp(f,0,1),6);tex.needsUpdate=true;};
    draw(1);return{sp,draw};}
  // ---- defenders: three spires + gem crown + dotted rune ring ----
  function buildDefender(kind,level){const d=BAL.defenders[kind],tier=tierOf(level),lv=((level-1)%3)+1;
    const grp=new THREE.Group();
    const stone=std(0x3a3242,.85,.1);
    const elem=new THREE.MeshStandardMaterial({color:0x141018,roughness:.35,metalness:.2,emissive:d.color,emissiveIntensity:1.5+lv*.3,flatShading:true});
    const gem=new THREE.MeshStandardMaterial({color:0x0d0a12,roughness:.2,metalness:.3,emissive:d.color,emissiveIntensity:2.4,flatShading:true});
    const base=new THREE.Mesh(new THREE.CylinderGeometry(1.05,1.3,.5,8),stone);base.position.y=.25;base.castShadow=true;grp.add(base);
    const rim=new THREE.Mesh(new THREE.TorusGeometry(1.12,.05,6,8),elem);rim.rotation.x=Math.PI/2;rim.position.y=.5;grp.add(rim);
    const dots=dottedRing(1.95,d.color,20,.16);grp.add(dots);
    const head=new THREE.Group();head.position.y=.5;grp.add(head);
    const anim={heads:[],wings:[],shards:[],rods:[]};
    const sc=1+(tier-1)*.14+(lv-1)*.03;grp.scale.setScalar(sc);
    const spireH=[1.5,1.9,2.3][tier-1];
    const spireX=[-.36,0,.36];
    function spire(x,h,r,mat){const m=new THREE.Mesh(new THREE.CylinderGeometry(r*.6,r,h,6),mat);m.position.set(x,h/2+.4,0);m.castShadow=true;head.add(m);
      const tip=new THREE.Mesh(EG.octa,gem);tip.scale.setScalar(r*2.2);tip.position.set(x,h+.45,0);head.add(tip);return{m,tip};}
    if(kind==='wyvern'){
      const body=new THREE.Mesh(EG.box,std(0x241016,.7,.15));body.scale.set(.7,.8,.55);body.position.y=.85;body.castShadow=true;head.add(body);
      for(let i=0;i<3;i++){const vein=new THREE.Mesh(EG.box,elem);vein.scale.set(.72,.05,.56);vein.position.y=.6+i*.25;head.add(vein);}
      spireX.forEach((x,i)=>{const s=spire(x,spireH*(i===1?1.15:1),.09,elem);anim.rods.push(s);});
      const span=.6+tier*.3;
      for(const s of[-1,1])for(let w=0;w<tier;w++){const wing=new THREE.Mesh(EG.box,elem);
        wing.scale.set(span,.05,.3-w*.06);wing.position.set(s*(span/2+.35),1+w*.32,.05);wing.rotation.z=s*(.35-w*.1);head.add(wing);anim.wings.push(wing);}
      const hd=new THREE.Mesh(EG.cone,elem);hd.scale.set(.18,.36,.18);hd.position.set(0,1.35,-.5);hd.rotation.x=-Math.PI/2.2;head.add(hd);
      const eye=new THREE.Mesh(EG.sphere,gem);eye.scale.setScalar(.05);eye.position.set(0,1.42,-.62);head.add(eye);
      const tail=new THREE.Mesh(new THREE.CylinderGeometry(.05,.12,.7,6),stone);tail.position.set(0,.8,.55);tail.rotation.x=1.2;head.add(tail);
    }else if(kind==='golem'){
      const body=new THREE.Mesh(EG.box,std(0x2a3a4a,.6,.15));body.scale.set(.95,1,.7);body.position.y=.95;body.castShadow=true;head.add(body);
      for(let i=0;i<4;i++){const cren=new THREE.Mesh(EG.box,std(0x3a4a5a,.6,.15));cren.scale.set(.18,.22,.18);
        cren.position.set(-.36+i*.24,1.55,-.36);head.add(cren);
        const cren2=cren.clone();cren2.position.z=.36;head.add(cren2);}
      const gate=new THREE.Mesh(EG.box,std(0x0d1420,.5,.1));gate.scale.set(.3,.45,.06);gate.position.set(0,.7,-.36);head.add(gate);
      const gateTrim=new THREE.Mesh(EG.box,elem);gateTrim.scale.set(.34,.05,.07);gateTrim.position.set(0,.95,-.36);head.add(gateTrim);
      spireX.forEach((x,i)=>{const s=spire(x,spireH*(i===1?1.2:1),.08,elem);anim.rods.push(s);});
      for(const s of[-1,1]){const sh=new THREE.Mesh(EG.octa,gem);sh.scale.set(.2,.4,.2);sh.position.set(s*.62,1.3,0);sh.rotation.z=s*.3;head.add(sh);anim.shards.push(sh);}
      const mist=sprite(d.color,2.2,.22);mist.position.y=1;head.add(mist);
    }else{
      const coil=new THREE.Mesh(new THREE.CylinderGeometry(.5,.72,.7,8),stone);coil.position.y=.4;coil.castShadow=true;head.add(coil);
      const coil2=new THREE.Mesh(new THREE.TorusGeometry(.55,.08,6,12),stone);coil2.rotation.x=Math.PI/2;coil2.position.y=.75;head.add(coil2);
      spireX.forEach((x,i)=>{const s=spire(x,spireH*(i===1?1.2:1),.055,elem);anim.rods.push(s);
        if(i!==1&&tier>=2){const hd=new THREE.Mesh(EG.cone,elem);hd.scale.set(.12,.26,.12);hd.position.set(x,spireH*.75+.4,-.14);hd.rotation.x=-Math.PI/2.4;head.add(hd);anim.heads.push(hd);}});
      const orb=new THREE.Mesh(EG.sphere,gem);orb.scale.setScalar(.16);orb.position.y=spireH+.8;head.add(orb);anim.orb=orb;
    }
    // floating gem crown (tier 2+), 3 gems -> 5 gems at tier 3
    let crown=null;
    if(tier>=2){crown=new THREE.Group();const n=tier>=3?5:3;
      for(let i=0;i<n;i++){const x=(i-(n-1)/2)*.3;const g=new THREE.Mesh(EG.octa,gem);
        g.scale.setScalar(i===((n-1)/2)?.16:.11);g.position.set(x,0,0);crown.add(g);}
      const bar=new THREE.Mesh(EG.box,elem);bar.scale.set(n*.3,.03,.03);crown.add(bar);
      crown.position.y=spireH+1.25;head.add(crown);}
    if(tier>=3)for(const s of[-1,1]){const but=new THREE.Mesh(EG.box,stone);but.scale.set(.16,1.4,.16);but.position.set(s*.85,.7,0);but.castShadow=true;head.add(but);
      const cap=new THREE.Mesh(EG.octa,gem);cap.scale.setScalar(.1);cap.position.set(s*.85,1.5,0);head.add(cap);}
    for(let i=0;i<lv-1;i++){const r=new THREE.Mesh(new THREE.TorusGeometry(1-.06*i,.035,6,24),elem);r.rotation.x=Math.PI/2;r.position.y=.56+i*.14;grp.add(r);}
    const flash=sprite(d.color,.9,0);flash.position.set(0,1.6,-.7);grp.add(flash);
    const bar=barSprite();bar.sp.position.y=spireH+1.9;bar.sp.visible=false;grp.add(bar.sp);
    return{grp,head,flash,bar,anim,crown,dots,lastHp:-1,level,kind,recoil:0,tier,spireH};}
  function buildEnemy(type){const def=BAL.enemies[type];const root=new THREE.Group();const body=new THREE.Group();root.add(body);
    const mat=new THREE.MeshStandardMaterial({color:new THREE.Color(def.color).multiplyScalar(.6),roughness:.75,metalness:.05,emissive:def.color,emissiveIntensity:.25,flatShading:true});
    const acc=new THREE.MeshStandardMaterial({color:0x0a0810,roughness:.5,emissive:0xffe0a0,emissiveIntensity:1.6,flatShading:true});
    const legs=[],arms=[],wings=[];
    const mesh=(geo,m,sx,sy,sz,x,y,z)=>{const me=new THREE.Mesh(geo,m);me.scale.set(sx,sy,sz);me.position.set(x,y,z);body.add(me);return me;};
    if(type==='rat'){mesh(EG.sphere,mat,.34,.24,.44,0,.34,0);mesh(EG.cone,mat,.1,.2,.1,-.12,.5,-.3);mesh(EG.cone,mat,.1,.2,.1,.12,.5,-.3);
      mesh(EG.sphere,acc,.05,.05,.05,-.1,.4,-.4);mesh(EG.sphere,acc,.05,.05,.05,.1,.4,-.4);
      const tail=mesh(EG.box,mat,.04,.04,.5,0,.3,.5);tail.rotation.x=.3;
      for(const[lx,lz]of[[-.24,-.2],[.24,-.2],[-.24,.2],[.24,.2]])legs.push(mesh(EG.box,mat,.06,.3,.06,lx,.15,lz));}
    else if(type==='ghoul'){mesh(EG.box,mat,.5,.75,.32,0,1.05,0).rotation.x=.16;mesh(EG.box,mat,.27,.27,.27,0,1.6,-.06);
      mesh(EG.box,acc,.2,.05,.05,0,1.62,-.21);
      for(const s of[-1,1]){arms.push(mesh(EG.box,mat,.13,.62,.13,s*.34,1.1,-.05));legs.push(mesh(EG.box,mat,.15,.6,.15,s*.14,.32,0));}}
    else if(type==='bat'){mesh(EG.sphere,mat,.2,.18,.24,0,0,0);mesh(EG.sphere,acc,.04,.04,.04,-.07,.05,-.2);mesh(EG.sphere,acc,.04,.04,.04,.07,.05,-.2);
      for(const s of[-1,1]){const w=mesh(EG.box,mat,.5,.03,.3,s*.4,0,0);wings.push(w);}}
    else if(type==='slime'||type==='slimelet'){const k=type==='slime'?1:.6;
      mesh(EG.sphere,mat,.5*k,.4*k,.5*k,0,.4*k,0);mat.transparent=true;mat.opacity=.85;
      mesh(EG.sphere,acc,.14*k,.14*k,.14*k,0,.5*k,0);
      for(const s of[-1,1])legs.push(mesh(EG.box,mat,.1*k,.2*k,.1*k,s*.2*k,.1*k,0));}
    else if(type==='imp'){mesh(EG.box,mat,.4,.55,.28,0,.9,0).rotation.x=.2;mesh(EG.cone,mat,.14,.25,.14,0,1.3,-.08);
      mesh(EG.cone,mat,.05,.2,.05,-.12,1.4,0).rotation.z=.4;mesh(EG.cone,mat,.05,.2,.05,.12,1.4,0).rotation.z=-.4;
      mesh(EG.box,acc,.16,.04,.04,0,1.28,-.2);
      for(const s of[-1,1]){const a=mesh(EG.box,mat,.09,.5,.09,s*.3,.95,-.25);a.rotation.x=-.9;arms.push(a);legs.push(mesh(EG.box,mat,.12,.5,.12,s*.13,.28,0));}}
    else if(type==='granite'){mesh(EG.box,mat,.95,1.3,.65,0,1.1,0);mesh(EG.box,mat,.4,.35,.4,0,1.95,0);
      mesh(EG.box,acc,.26,.06,.06,0,1.97,-.21);
      const moss=std(0x4a6a32,.9,0);mesh(EG.box,moss,.5,.2,.3,-.3,1.6,.2);mesh(EG.box,moss,.3,.15,.3,.35,.9,.25);
      for(const s of[-1,1]){arms.push(mesh(EG.box,mat,.3,.9,.3,s*.65,1,0));legs.push(mesh(EG.box,mat,.28,.55,.28,s*.3,.28,0));}}
    else{mesh(EG.sphere,mat,1.2,.9,1.4,0,1.5,0);mesh(EG.sphere,mat,.6,.5,.6,0,2.2,-.9);
      mesh(EG.sphere,acc,.12,.12,.12,-.25,2.3,-1.35);mesh(EG.sphere,acc,.12,.12,.12,.25,2.3,-1.35);
      mesh(EG.sphere,acc,.09,.09,.09,0,2.5,-1.3);
      for(let i=0;i<6;i++){const a=(i/6)*TAU;const l=mesh(EG.box,mat,.16,1.4,.16,Math.sin(a)*1.1,.7,Math.cos(a)*1.1);l.rotation.z=Math.sin(a)*.5;l.rotation.x=Math.cos(a)*.5;legs.push(l);}
      for(let i=0;i<4;i++){const h=mesh(EG.cone,mat,.12,.6,.12,Math.sin(i/4*TAU)*.4,2.8,Math.cos(i/4*TAU)*.3);h.rotation.z=Math.sin(i/4*TAU)*.3;}
      const gl=sprite(def.color,4.5,.3);gl.position.y=1.8;body.add(gl);}
    const blob=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:blobTex,transparent:true,opacity:def.fly?.25:.45,depthWrite:false}));
    blob.rotation.x=-Math.PI/2;blob.position.y=.02;blob.scale.setScalar(def.radius*3);root.add(blob);
    const bar=barSprite();bar.sp.position.y=def.height+.55;bar.sp.visible=false;root.add(bar.sp);
    return{root,body,mat,legs,arms,wings,bar,blob,lastHp:-1,type};}
  const ghosts={};let ghostKind=null;
  function getGhost(kind){if(ghosts[kind])return ghosts[kind];const t=buildDefender(kind,1);const mats=[];
    t.grp.traverse(o=>{if(o.isMesh){o.material=o.material.clone();o.material.transparent=true;o.material.opacity=.42;o.material.depthWrite=false;o.castShadow=false;mats.push({m:o.material,c:o.material.color.clone(),e:o.material.emissive?o.material.emissive.clone():null});}if(o.isSprite)o.visible=false;});
    t.grp.visible=false;scene.add(t.grp);ghosts[kind]={...t,mats};return ghosts[kind];}
  const rangeRing=new THREE.Mesh(new THREE.RingGeometry(.965,1,64),new THREE.MeshBasicMaterial({color:0xffb347,transparent:true,opacity:.75,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
  rangeRing.rotation.x=-Math.PI/2;rangeRing.visible=false;scene.add(rangeRing);
  const rangeFill=new THREE.Mesh(new THREE.CircleGeometry(1,48),new THREE.MeshBasicMaterial({color:0xffb347,transparent:true,opacity:.07,blending:THREE.AdditiveBlending,depthWrite:false}));
  rangeFill.rotation.x=-Math.PI/2;rangeFill.visible=false;scene.add(rangeFill);
  const red=new THREE.Color(0xff4444);
  // weapon viewmodels
  const vm=new THREE.Group();camera.add(vm);const guns=[];
  {const wood=std(0x4a3220,.7,.1),iron=std(0x3a3a44,.4,.6);
    const g0=new THREE.Group();
    const stock=new THREE.Mesh(EG.box,wood);stock.scale.set(.07,.1,.5);g0.add(stock);
    const limb=new THREE.Mesh(EG.box,iron);limb.scale.set(.5,.03,.06);limb.position.set(0,.03,-.28);g0.add(limb);
    const bolt=new THREE.Mesh(new THREE.CylinderGeometry(.012,.012,.4,6),std(0x2a2018,.5,.2,0xffc23d,1.4));bolt.rotation.x=Math.PI/2;bolt.position.set(0,.05,-.2);g0.add(bolt);
    const rune=new THREE.Mesh(EG.box,std(0x1a1210,.4,.2,0xffc23d,1.8));rune.scale.set(.03,.03,.14);rune.position.set(0,.06,.05);g0.add(rune);
    const grip=new THREE.Mesh(EG.box,wood);grip.scale.set(.06,.16,.08);grip.position.set(0,-.12,.14);grip.rotation.x=.3;g0.add(grip);
    guns.push(g0);
    const g1=new THREE.Group();
    const barrel=new THREE.Mesh(new THREE.CylinderGeometry(.045,.055,.42,8),iron);barrel.rotation.x=Math.PI/2;barrel.position.set(0,.03,-.25);g1.add(barrel);
    const stock1=new THREE.Mesh(EG.box,wood);stock1.scale.set(.08,.12,.3);stock1.position.set(0,-.02,.1);g1.add(stock1);
    const cell=new THREE.Mesh(EG.sphere,std(0x2a1005,.4,.1,0xff5a26,2));cell.scale.setScalar(.05);cell.position.set(0,.03,-.05);g1.add(cell);
    const grip1=new THREE.Mesh(EG.box,wood);grip1.scale.set(.06,.16,.08);grip1.position.set(0,-.13,.16);grip1.rotation.x=.3;g1.add(grip1);
    guns.push(g1);
    const g2=new THREE.Group();
    const rod=new THREE.Mesh(new THREE.CylinderGeometry(.02,.03,.5,6),wood);rod.rotation.x=Math.PI/2;rod.position.set(0,0,-.15);g2.add(rod);
    const orb=new THREE.Mesh(EG.sphere,std(0x101426,.3,.1,0xffd23d,2.2));orb.scale.setScalar(.07);orb.position.set(0,.02,-.42);g2.add(orb);
    for(const s of[-1,1]){const pr=new THREE.Mesh(EG.box,iron);pr.scale.set(.015,.1,.015);pr.position.set(s*.06,.06,-.4);pr.rotation.z=s*-.4;g2.add(pr);}
    const grip2=new THREE.Mesh(EG.box,wood);grip2.scale.set(.05,.15,.07);grip2.position.set(0,-.12,.1);grip2.rotation.x=.3;g2.add(grip2);
    guns.push(g2);
    guns.forEach(g=>{g.visible=false;vm.add(g);});}
  const muzzleFlash=sprite(0xffe0a0,.35,0);muzzleFlash.position.set(0,.03,-.6);vm.add(muzzleFlash);
  const barrelTip=new THREE.Object3D();barrelTip.position.set(0,.03,-.58);vm.add(barrelTip);
  let muzzleT=0;const vmSwayTarget={x:0,y:0};
  const enemyFx=new Map(),towerFx=new Map(),projFx=new Map();
  const shellGeo=new THREE.SphereGeometry(.16,8,6);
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
      fx.legs.forEach((l,i)=>{l.rotation.x=Math.sin(ph+i*Math.PI)*.55;});
      fx.arms.forEach((a,i)=>{a.rotation.x=Math.sin(ph+i*Math.PI)*.4-(e.type==='imp'?.9:0);});
      fx.wings.forEach((w,i)=>{w.rotation.z=Math.sin(t*14+e.phase)*(i?.6:-.6);});
      if(e.type==='slime'||e.type==='slimelet')fx.body.scale.setScalar(1+Math.sin(t*4+e.phase)*.07);
      const m=fx.mat;
      if(e.flash>0){m.emissive.setHex(0xffffff);m.emissiveIntensity=.3+e.flash*9;}
      else if(e.burn&&e.burn.t>0){m.emissive.setHex(0xff5a26);m.emissiveIntensity=.8+Math.sin(t*14)*.3;}
      else if(e.slowT>0){m.emissive.setHex(0x7fd4ff);m.emissiveIntensity=.7;}
      else if(e.stunT>0){m.emissive.setHex(0xffffff);m.emissiveIntensity=1;}
      else{m.emissive.setHex(e.def.color);m.emissiveIntensity=e.def.boss?.6:.25;}
      if(e.hp!==fx.lastHp){fx.lastHp=e.hp;fx.bar.draw(e.hp/e.maxHp);}
      fx.bar.sp.visible=!e.def.boss&&e.hp<e.maxHp;
      fx.blob.position.y=-y+.02;
      if(e.burn&&e.burn.t>0&&Math.random()<.25)spawnP(x,y+e.def.height*.6,z,(Math.random()-.5),1.6,(Math.random()-.5),0xff5a26,.5,.4,-1);}
    for(const[id,fx]of enemyFx)if(!seen.has(id)){scene.remove(fx.root);fx.mat.dispose();enemyFx.delete(id);}
    const seenT=new Set();
    for(const tw of sim.towers){seenT.add(tw.id);let fx=towerFx.get(tw.id);
      if(fx&&fx.level!==tw.level){scene.remove(fx.grp);towerFx.delete(tw.id);fx=null;}
      if(!fx){fx=buildDefender(tw.kind,tw.level);fx.grp.position.set(tw.x,tw.padY,tw.z);scene.add(fx.grp);towerFx.set(tw.id,fx);}
      fx.head.rotation.y=angLerp(fx.head.rotation.y,tw.yaw,Math.min(1,dt*10));
      fx.recoil=Math.max(0,fx.recoil-dt*6);fx.head.position.z=fx.recoil*.12;
      fx.dots.rotation.y+=dt*.5;
      fx.dots.userData.mat.emissiveIntensity=1.4+Math.sin(t*3+tw.id)*.5;
      if(fx.crown){fx.crown.position.y=fx.spireH+1.25+Math.sin(t*1.6+tw.id)*.1;fx.crown.rotation.y=Math.sin(t*.7+tw.id)*.3;}
      fx.anim.rods.forEach((r,i)=>{r.tip.scale.setScalar(.14+Math.sin(t*5+i*2)*.03);});
      fx.anim.heads.forEach((h,i)=>{h.rotation.x=-Math.PI/2.4+Math.sin(t*2+i*2)*.12;});
      fx.anim.wings.forEach((w,i)=>{const s=i%2?1:-1;w.rotation.z=s*(.35+Math.sin(t*3+i)*.12);});
      fx.anim.shards.forEach((sh,i)=>{sh.rotation.y=t*.8+i;});
      if(fx.anim.orb)fx.anim.orb.scale.setScalar(.16+Math.sin(t*6)*.03);
      if(tw.kind==='hydra'&&Math.random()<dt*1.2){const a=fx.anim.rods[0].tip,b=fx.anim.rods[2].tip;
        const pa=new THREE.Vector3(),pb=new THREE.Vector3();a.getWorldPosition(pa);b.getWorldPosition(pb);
        spawnBeam([pa,pb],0xfff0b0);}
      if(tw.kind==='wyvern'&&Math.random()<dt*2)spawnP(tw.x,tw.padY+1.2,tw.z,(Math.random()-.5),1.4,(Math.random()-.5),0xff5a26,.4,.5,-1);
      if(tw.kind==='golem'&&Math.random()<dt*1.5)spawnP(tw.x+(Math.random()-.5),tw.padY+.6,tw.z+(Math.random()-.5),(Math.random()-.5)*.4,.3,(Math.random()-.5)*.4,0x7fd4ff,.5,.8,0);
      fx.flash.material.opacity=Math.max(0,fx.flash.material.opacity-dt*12);
      if(tw.hp!==fx.lastHp){fx.lastHp=tw.hp;fx.bar.draw(tw.hp/tw.maxHp);}
      fx.bar.sp.visible=tw.hp<tw.maxHp;}
    for(const[id,fx]of towerFx)if(!seenT.has(id)){scene.remove(fx.grp);towerFx.delete(id);}
    const seenP=new Set();
    for(const pr of sim.projectiles){seenP.add(pr.id);let fx=projFx.get(pr.id);
      if(!fx){const m=new THREE.Mesh(shellGeo,new THREE.MeshStandardMaterial({color:0x1a0d05,emissive:pr.color,emissiveIntensity:2.6,flatShading:true}));m.add(sprite(pr.color,.8,.7));scene.add(m);fx={m};projFx.set(pr.id,fx);}
      fx.m.position.set(lerp(pr.px,pr.x,alpha),lerp(pr.py,pr.y,alpha),lerp(pr.pz,pr.z,alpha));
      fx.m.rotation.x+=dt*9;if(Math.random()<.5)spawnP(fx.m.position.x,fx.m.position.y,fx.m.position.z,0,.3,0,0xff5a26,.4,.3,0);}
    for(const[id,fx]of projFx)if(!seenP.has(id)){scene.remove(fx.m);fx.m.material.dispose();projFx.delete(id);}
    for(let i=0;i<padRims.length;i++){const pad=sim.pads[i];if(!pad)continue;const targeted=sim.ghost.pad===i;const rim=padRims[i];
      rim.material.opacity=pad.tower?.12:targeted?.75+Math.sin(clock*8)*.2:.35+Math.sin(clock*2+i)*.08;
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
      rangeRing.material.opacity=.6+Math.sin(clock*6)*.2;}
    else{const focus=sim.towers.find(tt=>tt.id===sim.focusId);
      if(focus){rangeRing.visible=rangeFill.visible=true;rangeRing.position.set(focus.x,focus.padY+.17,focus.z);rangeFill.position.set(focus.x,focus.padY+.16,focus.z);
        rangeRing.scale.setScalar(focus.stats.range);rangeFill.scale.setScalar(focus.stats.range);
        rangeRing.material.color.set(focus.def.color);rangeFill.material.color.set(focus.def.color);rangeRing.material.opacity=.55;}
      else{rangeRing.visible=rangeFill.visible=false;}}}
  function event(e){switch(e.type){
    case 'shot':{barrelTip.getWorldPosition(tmpV);spawnTracer(tmpV,tmpV2.set(e.to.x,e.to.y,e.to.z),e.color);muzzleT=.05;recoil=Math.min(1,recoil+.6);
      muzzleLight.color.set(e.color);muzzleLight.position.copy(tmpV);muzzleLight.intensity=26;
      burst(e.to,e.world?0xd9a05a:0xffd9a0,e.world?4:6,2.2,.35,.25,5);trauma=Math.min(1,trauma+.04);break;}
    case 'enemyHit':spawnNum(e.pos,String(e.dmg),e.crit?'#ffc23d':'#f0e6d2',e.crit);burst(e.pos,0xd98a6a,5,2.5,.4,.3,4);break;
    case 'enemyDeath':{const def=BAL.enemies[e.kind];burst(e.pos,def.color,e.boss?60:16,e.boss?7:4,.6,.6,5);spawnDebris(e.pos,def.color,e.boss?10:4);
      spawnRing({x:e.pos.x,y:0,z:e.pos.z},e.boss?6:1.6,def.color,.45);if(e.boss)trauma=Math.min(1,trauma+.5);break;}
    case 'towerShot':{const fx=[...towerFx.values()].find(f=>Math.hypot(f.grp.position.x-e.pos.x,f.grp.position.z-e.pos.z)<1.5);
      if(fx){fx.flash.material.opacity=.9;fx.flash.scale.setScalar(.7+Math.random()*.5);fx.recoil=1;}burst(e.pos,0xff5a26,6,1.5,.5,.35,1);break;}
    case 'splash':burst(e.pos,0xff5a26,e.small?12:26,e.small?3.5:5.5,.7,.55,6);burst(e.pos,0xffc23d,e.small?5:10,3,.5,.4,3);spawnRing(e.pos,e.r,0xff5a26,.5);trauma=Math.min(1,trauma+(e.small?.08:.14));break;
    case 'cryo':spawnRing(e.pos,e.r,0x7fd4ff,.6);burst(e.pos,0x7fd4ff,10,2.5,.45,.5,.5);break;
    case 'chain':spawnBeam(e.pts,0xfff0b0);e.pts.slice(1).forEach(p=>burst(p,0xffd23d,5,2.5,.4,.3,3));break;
    case 'place':spawnRing(e.pos,2.4,BAL.defenders[e.kind].color,.55);burst(e.pos,0xd9a05a,14,3,.5,.5,3);spawnFlash(e.pos,2.4,3,2.4,0xd8d8e2,.4);bake();break;
    case 'upgrade':spawnFlash(e.pos,2.5,3.2,2.5,0xd8d8e2,.45);burst(e.pos,0xffffff,18,3,.45,.6,-1);spawnRing(e.pos,2.6,BAL.defenders[e.kind].color,.5);bake();break;
    case 'tierUp':spawnFlash(e.pos,3,4,3,0xe8e8f2,.6);burst(e.pos,0xffffff,30,4.5,.5,.8,-1);burst(e.pos,BAL.defenders[e.kind].color,26,5,.6,.8,-1);
      spawnRing(e.pos,3.6,BAL.defenders[e.kind].color,.8);trauma=Math.min(1,trauma+.15);bake();break;
    case 'repair':spawnRing(e.pos,2.2,0x8fe08a,.5);burst(e.pos,0x8fe08a,10,2,.45,.6,-1);break;
    case 'salvage':spawnRing(e.pos,2.2,0xffc23d,.4);burst(e.pos,0xffc23d,12,2.5,.45,.5,2);bake();break;
    case 'towerDown':burst(e.pos,0xd9a05a,24,5,.6,.6,6);spawnDebris(e.pos,BAL.defenders[e.kind].color,6);spawnRing(e.pos,3,0xff4444,.5);trauma=Math.min(1,trauma+.22);bake();break;
    case 'towerHit':burst({x:e.pos.x,y:(e.pos.y||0)+1.2,z:e.pos.z},0xffc23d,4,2,.35,.3,4);break;
    case 'stomp':spawnRing(e.pos,e.r,0xb03aff,.5);trauma=Math.min(1,trauma+.08);break;
    case 'coreHit':coreFlashT=.5;trauma=Math.min(1,trauma+.55);spawnRing({x:0,y:.3,z:0},6.5,0xff4444,.6);burst({x:0,y:3.3,z:0},0xff4444,20,4,.6,.5,3);break;
    case 'playerDown':trauma=Math.min(1,trauma+.6);break;
    case 'respawn':spawnRing({x:BAL.player.spawn.x,y:0,z:BAL.player.spawn.z},2.5,0xffb347,.6);break;
    case 'fell':trauma=Math.min(1,trauma+.4);break;
    case 'dash':trauma=Math.min(1,trauma+.06);break;
    case 'land':burst(e.pos,0x8a7a66,8,1.8,.4,.35,2);landDip=.12;break;
    case 'jump':burst({x:camera.position.x,y:camera.position.y-1.5,z:camera.position.z},0x8a7a66,4,1.2,.3,.3,2);break;
    case 'spawn':gatePulse[e.gate]=1;spawnRing(e.pos,2.2,currentLevel.palette.lane,.5);if(e.boss)trauma=Math.min(1,trauma+.3);break;
    case 'brood':burst(e.pos,0xb03aff,8,2.5,.4,.4,3);break;
    case 'victory':for(let i=0;i<8;i++)fireworks.push({t:i*.3,pos:{x:(Math.random()-.5)*20,y:6+Math.random()*8,z:(Math.random()-.5)*20},color:[0xffc23d,0xffb347,0x9ccb5a,0x7fd4ff][i%4]});break;
    case 'defeat':burst({x:0,y:3.3,z:0},0xff4444,70,8,.8,1,4);spawnRing({x:0,y:.3,z:0},12,0xff4444,1);trauma=1;break;}}
  function updateCamera(sim,alpha,dt,mode){const p=sim.player,P=BAL.player;
    if(mode==='title'){const a=clock*.07;camera.position.set(Math.sin(a)*(currentLevel.arena.radius*.7),9+Math.sin(clock*.2)*1.5,Math.cos(a)*(currentLevel.arena.radius*.7));
      camera.lookAt(0,3,0);vm.visible=false;if(Math.abs(camera.fov-62)>.05){camera.fov=62;camera.updateProjectionMatrix();}return;}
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
    muzzleT=Math.max(0,muzzleT-dt);muzzleFlash.material.opacity=muzzleT>0?.9:0;muzzleFlash.scale.setScalar(.25+Math.random()*.2);muzzleFlash.material.rotation=Math.random()*TAU;
    muzzleLight.intensity=Math.max(0,muzzleLight.intensity-dt*260);
    if(p.deadT>0)vm.visible=false;}
  let emberT=0;
  function render(sim,alpha,dt,mode){clock+=dt;const c=coreRefs;
    if(c.crystal){c.crystal.rotation.y=clock*.5;c.crystal.position.y=3.3+Math.sin(clock*1.1)*.12;
      c.c2.rotation.y=-clock*.4;c.c3.rotation.y=clock*.35;c.c4.rotation.x=clock*.3;
      c.ring.rotation.z=clock*.5;c.ring.rotation.x=Math.sin(clock*.3)*.5;
      c.dots.rotation.y-=dt*.3;c.dots.userData.mat.emissiveIntensity=1.5+Math.sin(clock*2.2)*.5;
      coreFlashT=Math.max(0,coreFlashT-dt);
      const coreFrac=sim.core.hp/sim.core.max;
      c.mat.emissiveIntensity=2+Math.sin(clock*2.2)*.5+coreFlashT*5;
      c.mat.emissive.set(coreFlashT>0?0xff2e2e:c.color);
      c.light.intensity=120+Math.sin(clock*2.2)*30+coreFlashT*260;
      c.glow.material.opacity=.4+Math.sin(clock*2.2)*.1+coreFlashT*.5;
      c.beam.material.opacity=.06+Math.sin(clock*1.4)*.02;
      const hpB=Math.round(coreFrac*40);if(hpB!==c.hpLast){c.hpLast=hpB;updateCoreRing(coreFrac);}}
    torchSprites.forEach((fl,i)=>{const f=.7+Math.sin(clock*9+i*2.1)*.15+Math.sin(clock*23+i)*.1;fl.material.opacity=f;fl.scale.setScalar(1+Math.sin(clock*11+i)*.15);});
    torchLights.forEach((l,i)=>{l.intensity=34+Math.sin(clock*9+i*2.1)*8+Math.sin(clock*23+i)*5;});
    emberT-=dt;if(emberT<=0&&quality!=='low'){emberT=.14;const tp=torchPos[(Math.random()*torchPos.length)|0];
      if(tp)spawnP(tp.x+(Math.random()-.5)*.3,2.6,tp.z+(Math.random()-.5)*.3,(Math.random()-.5)*.4,1.2+Math.random(),(Math.random()-.5)*.4,0xff9a3a,.3,.9,-.4);}
    rays.forEach((r,i)=>{r.rotation.y=clock*.05+i;r.material.opacity=.035+Math.sin(clock*.4+i)*.015;});
    for(let i=0;i<gateUniforms.length;i++){gateUniforms[i].uTime.value=clock;gatePulse[i]=Math.max(0,gatePulse[i]-dt*1.5);
      const target=(sim.gatesActive[i]&&sim.state==='combat'?.7:.12)+gatePulse[i];
      gateUniforms[i].uActive.value+=(target-gateUniforms[i].uActive.value)*Math.min(1,dt*5);}
    for(const tex of laneTexes)tex.offset.x-=dt*.5;
    if(waterMesh)waterMesh.material.opacity=.45+Math.sin(clock*.8)*.08;
    if(quality!=='low'){for(let i=0;i<dustN;i++){const b=dustBase[i];dustPos[i*3]=b.x+Math.sin(clock*.16+b.ph)*1.2;dustPos[i*3+1]=b.y+Math.sin(clock*.3+b.ph*2)*.7;dustPos[i*3+2]=b.z+Math.cos(clock*.13+b.ph)*1.2;}dustGeo.attributes.position.needsUpdate=true;}
    for(let i=fireworks.length-1;i>=0;i--){fireworks[i].t-=dt;if(fireworks[i].t<=0){burst(fireworks[i].pos,fireworks[i].color,34,6,.6,.9,3);fireworks.splice(i,1);}}
    syncEntities(sim,alpha,dt);updateParticles(dt);
    for(const fx of flashes)if(fx.m.visible){fx.t+=dt;const k=fx.t/fx.dur;if(k>=1){fx.m.visible=false;continue;}
      fx.m.material.opacity=.5*(1-k);fx.m.scale.multiplyScalar(1+dt*.6);}
    for(const fx of rings)if(fx.m.visible){fx.t+=dt;const k=fx.t/fx.dur;if(k>=1){fx.m.visible=false;continue;}fx.m.scale.setScalar(.3+fx.r*k);fx.m.material.opacity=.85*(1-k);}
    for(const fx of tracers)if(fx.m.visible){fx.t-=dt;fx.m.material.opacity=Math.max(0,fx.t/.07)*.9;if(fx.t<=0)fx.m.visible=false;}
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
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(window.innerWidth,window.innerHeight),.5,.45,.8));composer.addPass(new OutputPass());}}
  function setQuality(q){quality=q;useBloom=q!=='low';renderer.shadowMap.enabled=q!=='low';
    scene.traverse(o=>{if(o.material)o.material.needsUpdate=true;});dust.visible=q!=='low';
    rays.forEach(r=>{r.visible=q!=='low';});setupComposer();resize();bake();}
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
