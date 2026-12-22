// TITANHOLD — WebAudio synth: dungeon SFX + dark generative score + cave ambience.
export function createAudio(settings){
  let ctx=null,master,sfxG,musG,ambG,comp,delay,delayFb,muted=false,ducked=false;const last={};
  const A={muted:false,
    unlock(){if(ctx){if(ctx.state==='suspended')ctx.resume().catch(()=>{});return;}
      try{ctx=new(window.AudioContext||window.webkitAudioContext)();}catch(_){return;}
      comp=ctx.createDynamicsCompressor();comp.threshold.value=-16;comp.ratio.value=6;
      master=ctx.createGain();master.connect(comp);comp.connect(ctx.destination);
      sfxG=ctx.createGain();sfxG.connect(master);musG=ctx.createGain();musG.connect(master);ambG=ctx.createGain();ambG.connect(master);
      delay=ctx.createDelay(1);delay.delayTime.value=.34;delayFb=ctx.createGain();delayFb.gain.value=.38;
      delay.connect(delayFb);delayFb.connect(delay);delay.connect(musG);
      A.setVolumes();
      const lp=ctx.createBiquadFilter();lp.type='lowpass';lp.frequency.value=180;lp.Q.value=1.1;
      const dg=ctx.createGain();dg.gain.value=.05;
      for(const f of[41.2,41.6,61.7]){const o=ctx.createOscillator();o.type='sawtooth';o.frequency.value=f;o.connect(lp);o.start();}
      const lfo=ctx.createOscillator();lfo.frequency.value=.06;const lfoG=ctx.createGain();lfoG.gain.value=60;
      lfo.connect(lfoG);lfoG.connect(lp.frequency);lfo.start();lp.connect(dg);dg.connect(ambG);
      nextNote=ctx.currentTime+.1;},
    setVolumes(){if(!ctx)return;master.gain.setTargetAtTime(muted?0:settings.master,ctx.currentTime,.03);
      sfxG.gain.setTargetAtTime(settings.sfx,ctx.currentTime,.03);
      musG.gain.setTargetAtTime(settings.music*(ducked?.35:1),ctx.currentTime,.1);
      ambG.gain.setTargetAtTime(settings.music*.8,ctx.currentTime,.1);},
    toggleMute(){muted=!muted;A.muted=muted;A.setVolumes();return muted;},
    duck(on){ducked=on;A.setVolumes();}};
  function tone(o){if(!ctx||muted)return;const t=ctx.currentTime+(o.at||0);
    const osc=ctx.createOscillator();osc.type=o.type||'sine';osc.frequency.setValueAtTime(o.f0,t);
    if(o.f1)osc.frequency.exponentialRampToValueAtTime(Math.max(20,o.f1),t+o.dur);
    const g=ctx.createGain();g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(o.vol||.2,t+(o.attack||.005));g.gain.exponentialRampToValueAtTime(.0001,t+o.dur);
    osc.connect(g);g.connect(o.dest||sfxG);osc.start(t);osc.stop(t+o.dur+.05);}
  function noise(o){if(!ctx||muted)return;const t=ctx.currentTime+(o.at||0);
    const len=Math.max(1,Math.floor(ctx.sampleRate*o.dur));const buf=ctx.createBuffer(1,len,ctx.sampleRate);const d=buf.getChannelData(0);
    for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*(1-i/len);
    const src=ctx.createBufferSource();src.buffer=buf;const f=ctx.createBiquadFilter();f.type=o.ft||'lowpass';
    f.frequency.setValueAtTime(o.f0||1200,t);if(o.f1)f.frequency.exponentialRampToValueAtTime(Math.max(30,o.f1),t+o.dur);f.Q.value=o.q||.8;
    const g=ctx.createGain();g.gain.setValueAtTime(o.vol||.25,t);g.gain.exponentialRampToValueAtTime(.0001,t+o.dur);
    src.connect(f);f.connect(g);g.connect(o.dest||sfxG);src.start(t);}
  function throttle(k,ms){const n=performance.now();if(last[k]&&n-last[k]<ms)return false;last[k]=n;return true;}
  const S={
    bolt(){if(!throttle('bolt',40))return;noise({ft:'highpass',f0:1800,dur:.05,vol:.09});tone({type:'triangle',f0:520,f1:180,dur:.09,vol:.12});},
    ember(){if(!throttle('ember',60))return;noise({f0:1400,f1:120,dur:.3,vol:.3});tone({type:'sine',f0:120,f1:45,dur:.28,vol:.28});},
    storm(){if(!throttle('storm',50))return;tone({type:'sawtooth',f0:1600,f1:220,dur:.08,vol:.1});noise({ft:'bandpass',f0:3200,dur:.06,vol:.08,q:3});},
    hit(){if(!throttle('hit',35))return;tone({type:'triangle',f0:1100,f1:700,dur:.045,vol:.09});},
    kill(){if(!throttle('kill',60))return;tone({type:'triangle',f0:440,f1:660,dur:.09,vol:.12});tone({type:'square',f0:880,f1:1320,dur:.07,vol:.05,at:.05});},
    bossKill(){tone({type:'sawtooth',f0:160,f1:50,dur:.7,vol:.3});noise({f0:2000,f1:100,dur:.8,vol:.35});},
    explode(){if(!throttle('explode',90))return;noise({f0:1200,f1:80,dur:.45,vol:.3});tone({type:'sine',f0:110,f1:38,dur:.4,vol:.3});},
    zap(){if(!throttle('zap',70))return;tone({type:'sawtooth',f0:1400,f1:160,dur:.09,vol:.11});noise({ft:'bandpass',f0:2600,dur:.06,vol:.08,q:3});},
    cryo(){if(!throttle('cryo',120))return;tone({type:'sine',f0:700,f1:1200,dur:.22,vol:.07});tone({type:'sine',f0:1050,f1:1700,dur:.2,vol:.04,at:.03});},
    thump(){if(!throttle('thump',100))return;tone({type:'sine',f0:150,f1:55,dur:.16,vol:.16});},
    place(){tone({type:'sine',f0:130,f1:60,dur:.18,vol:.24});tone({type:'triangle',f0:520,f1:780,dur:.14,vol:.1,at:.08});},
    upgrade(){[392,494,587].forEach((f,i)=>tone({type:'triangle',f0:f,dur:.12,vol:.11,at:i*.07}));},
    tierUp(){[392,494,587,784,988].forEach((f,i)=>tone({type:'triangle',f0:f,dur:.16,vol:.12,at:i*.08}));noise({ft:'bandpass',f0:900,dur:.4,vol:.08,q:2,at:.1});},
    repair(){tone({type:'triangle',f0:520,f1:780,dur:.16,vol:.1});},
    salvage(){tone({type:'square',f0:700,f1:350,dur:.14,vol:.08});tone({type:'square',f0:900,f1:1400,dur:.08,vol:.05,at:.1});},
    error(){if(!throttle('error',150))return;tone({type:'square',f0:120,dur:.09,vol:.12});tone({type:'square',f0:95,dur:.11,vol:.12,at:.11});},
    reload(){tone({type:'square',f0:400,dur:.03,vol:.08});tone({type:'square',f0:560,dur:.03,vol:.08,at:.45});tone({type:'square',f0:760,f1:960,dur:.06,vol:.1,at:1});},
    reloadDone(){tone({type:'square',f0:880,f1:1200,dur:.05,vol:.07});},
    weaponSwitch(){tone({type:'triangle',f0:600,f1:900,dur:.07,vol:.08});},
    dash(){noise({ft:'bandpass',f0:400,f1:2200,dur:.18,vol:.14,q:1.4});},
    jump(){noise({ft:'bandpass',f0:600,f1:1200,dur:.1,vol:.06});},
    land(){tone({type:'sine',f0:120,f1:50,dur:.12,vol:.14});},
    fell(){tone({type:'sawtooth',f0:400,f1:60,dur:.5,vol:.2});},
    hurt(){if(!throttle('hurt',200))return;tone({type:'sawtooth',f0:180,f1:70,dur:.2,vol:.2});noise({f0:700,f1:120,dur:.2,vol:.15});},
    down(){tone({type:'sawtooth',f0:240,f1:45,dur:.8,vol:.28});},
    respawn(){[330,415,494,659].forEach((f,i)=>tone({type:'triangle',f0:f,dur:.1,vol:.09,at:i*.06}));},
    coreAlarm(){if(!throttle('alarm',500))return;tone({type:'square',f0:480,f1:700,dur:.28,vol:.12});tone({type:'square',f0:700,f1:480,dur:.28,vol:.12,at:.3});noise({f0:800,f1:90,dur:.5,vol:.2});},
    horn(){tone({type:'sawtooth',f0:82,dur:.8,vol:.18,attack:.06});tone({type:'sawtooth',f0:123,dur:.8,vol:.14,attack:.06});noise({ft:'bandpass',f0:240,dur:.5,vol:.08,q:2});},
    clear(){[392,494,587,784].forEach((f,i)=>tone({type:'triangle',f0:f,dur:.16,vol:.11,at:i*.09}));},
    coin(){if(!throttle('coin',100))return;tone({type:'square',f0:1040,f1:1560,dur:.07,vol:.06});},
    uiMove(){if(!throttle('ui',40))return;tone({type:'triangle',f0:560,dur:.04,vol:.06});},
    uiOk(){tone({type:'triangle',f0:700,f1:1050,dur:.08,vol:.08});},
    spawn(){if(!throttle('spawn',150))return;tone({type:'sawtooth',f0:70,f1:140,dur:.2,vol:.05});},
    victory(){[392,494,587,784,988,1175].forEach((f,i)=>tone({type:'triangle',f0:f,dur:.3,vol:.12,at:i*.13}));},
    defeat(){[311,262,208,156].forEach((f,i)=>tone({type:'sawtooth',f0:f,dur:.45,vol:.12,at:i*.22}));},
    heartbeat(){tone({type:'sine',f0:60,f1:40,dur:.14,vol:.22});tone({type:'sine',f0:55,f1:38,dur:.12,vol:.16,at:.22});},
    shards(){[659,880,1175].forEach((f,i)=>tone({type:'square',f0:f,f1:f*1.5,dur:.1,vol:.07,at:i*.09}));},
    metaBuy(){[494,659,880].forEach((f,i)=>tone({type:'triangle',f0:f,dur:.14,vol:.12,at:i*.07}));tone({type:'square',f0:1175,f1:1568,dur:.1,vol:.06,at:.2});},
    drip(){if(!throttle('drip',2600))return;tone({type:'sine',f0:1200+Math.random()*800,f1:400,dur:.12,vol:.03,dest:delay});}};
  A.event=e=>{if(!ctx)return;switch(e.type){
    case 'shot':if(e.kind==='bolt')S.bolt();else if(e.kind==='ember')S.ember();else S.storm();break;
    case 'enemyHit':S.hit();if(e.kill)S.kill();break;
    case 'enemyDeath':if(e.boss)S.bossKill();else if(throttle('deathS',70))noise({f0:800,f1:150,dur:.18,vol:.1});S.coin();break;
    case 'splash':S.explode();break;case 'towerDown':S.explode();break;case 'chain':S.zap();break;
    case 'cryo':S.cryo();break;case 'towerShot':S.thump();break;case 'stomp':S.thump();break;
    case 'towerHit':if(throttle('tHit',150))tone({type:'square',f0:200,f1:100,dur:.07,vol:.08});break;
    case 'place':S.place();break;case 'upgrade':S.upgrade();break;case 'tierUp':S.tierUp();break;
    case 'repair':S.repair();break;case 'salvage':S.salvage();break;case 'error':S.error();break;
    case 'reload':S.reload();break;case 'reloadDone':S.reloadDone();break;case 'weaponSwitch':S.weaponSwitch();break;
    case 'dash':S.dash();break;case 'jump':S.jump();break;case 'land':S.land();break;case 'fell':S.fell();break;
    case 'playerHit':S.hurt();break;case 'playerDown':S.down();break;case 'respawn':S.respawn();break;
    case 'coreHit':S.coreAlarm();break;case 'waveStart':S.horn();break;case 'waveClear':S.clear();break;
    case 'earlyBonus':S.coin();break;case 'defCycle':S.uiMove();break;case 'buildMode':S.uiOk();break;
    case 'spawn':S.spawn();break;case 'victory':S.victory();S.shards();break;case 'defeat':S.defeat();S.shards();break;
    case 'metaBuy':S.metaBuy();break;case 'uiMove':S.uiMove();break;case 'uiOk':S.uiOk();break;}};
  let nextNote=0,step=0,combat=false,heartT=0,dripT=3;
  const bass=[41.2,41.2,49,36.7];const arp=[164.8,196,246.9,293.7,185,220,329.6,246.9];
  A.update=(sim,dt)=>{if(!ctx||ctx.state!=='running')return;
    combat=sim&&sim.state==='combat';
    const coreLow=sim&&sim.core.hp/sim.core.max<.3&&combat;
    if(coreLow){heartT-=dt;if(heartT<=0){heartT=1.25;S.heartbeat();}}
    dripT-=dt;if(dripT<=0){dripT=3+Math.random()*5;S.drip();}
    const stepDur=combat?.22:.34;
    while(nextNote<ctx.currentTime+.14){const t=Math.max(nextNote,ctx.currentTime);const at=t-ctx.currentTime;
      if(step%4===0)tone({type:'sawtooth',f0:bass[(step>>2)%4],dur:stepDur*3.4,vol:combat?.1:.06,attack:.02,at,dest:musG});
      if(combat||step%2===0){const n=arp[(step*3+((step/8)|0))%arp.length];
        const o={type:'triangle',f0:n*(combat?2:1),dur:.16,vol:combat?.05:.03,at,dest:musG};tone(o);tone({...o,dest:delay,vol:o.vol*.8});}
      if(combat&&step%2===1)noise({ft:'highpass',f0:5000,dur:.03,vol:.025,at,dest:musG});
      nextNote+=stepDur;step++;}};
  return A;}
