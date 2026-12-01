import {PARTICLE_BYTES} from '../../src/renderer/particles.js';
import {summarizeSamples,waitForGPUProfile} from './post-benchmark.js';
// Actual HDR readback: deterministic phases, additive contribution and opaque depth.
export async function auditParticles(engine,returnCamera,box,material){
 const r=engine.renderer,p=r.particles,d=r.device,wind=engine.wind;
 const weather=engine.weather,savedWeather={...weather};
 const baselineBytes=(p.records.size-Number(p.records.has(p.rain))-Number(p.records.has(p.splash))-Number(p.records.has(p.snow)))*PARTICLE_BYTES;
 const saved={rainShelter:p.rainShelter,rainSplashes:p.rainSplashes,limit:p.maxParticles,coverage:p.maxScreenCoverage,screenSize:p.maxScreenSize,profileInterval:r.profiler.interval,sky:r.environment.background,fog:r.fog.enabled,shadows:r.shadows.enabled,occlusion:r.occlusion.enabled,metrics:r.geometryMetricsInterval,time:r.lastGameTime,unscaled:r.lastUnscaledTime,wind:wind.settings};
 const existingZones=[...(engine.world.components.get('windZone')??[])].map(c=>[c,c.enabled]);
 const entities=[],create=name=>{const e=engine.createActant(name);entities.push(e);return e;};
 const compare=(a,b)=>{if(a.length!==b.length)throw Error('Particle audit resolution changed');let different=0;for(let i=0;i<a.length;i++)if(a[i]!==b[i])different++;return different;};
 d.pushErrorScope('validation');let result;
 try{
  weather.transitionTo('clear',{duration:0,time:.2});p.rainShelter=true;p.rainSplashes=false;
  for(const [c] of existingZones)c.enabled=false;wind.configure({enabled:false});
  r.environment.background=false;r.fog.enabled=false;r.shadows.enabled=false;r.occlusion.enabled=false;r.geometryMetricsInterval=0;p.maxParticles=4096;p.maxScreenCoverage=Infinity;p.maxScreenSize=Infinity;
  const camera=create('Particle audit camera');camera.transform.setPosition(0,10000,0);camera.addComponent('camera',{target:[0,10000,-1],near:.1,far:50,fov:60});
  const e=create('Particle audit emitter');e.transform.setPosition(0,10000,-6);
  const c=await engine.createParticleEmitter(e,{count:256,lifetime:2,size:.065,velocity:[0,.5,0],spread:[1,1,0],acceleration:[0,0,0],color:[3,1,.2,.8],seed:12,windResponse:1,enabled:false});
  const sample=async(t)=>{r.render(camera,{...engine.time,time:t,deltaTime:0,unscaledDeltaTime:0});return r.readHDR();};
  const baseline=await sample(.2);c.enabled=true;
  const a=await sample(.2),small={...p.stats},b=await sample(.2),next=await sample(.7);
  const visibleChannels=compare(a,baseline),repeatDifferentChannels=compare(a,b),phaseDifferentChannels=compare(a,next);
  if(!visibleChannels||repeatDifferentChannels||!phaseDifferentChannels||small.particleDraws!==1||small.particleInstances!==256)throw Error('Particle HDR phase mismatch');
  c.count=4096;await sample(.2);const large={...p.stats};if(large.particleInstances!==4096||large.particleBytes!==small.particleBytes||large.particleUploadBytes!==small.particleUploadBytes)throw Error('Particle constant-storage mismatch');
  c.count=256;
  wind.configure({enabled:true,velocity:[2,0,0],gust:0,turbulence:0});const windy=await sample(.2),windStats={...p.stats};
  wind.configure({velocity:[0,0,0]});const zone=create('Particle wind audit zone');zone.transform.setPosition(0,10000,-6);const z=engine.createWindZone(zone,{velocity:[2,0,0],radius:10});
  const local=await sample(.2);z.enabled=false;const calm=await sample(.2);const windChangedChannels=compare(a,windy),localDifferentChannels=compare(windy,local),calmDifferentChannels=compare(a,calm);
  if(!windChangedChannels||localDifferentChannels||calmDifferentChannels||windStats.particleBytes!==small.particleBytes||windStats.particleUploadBytes!==small.particleUploadBytes)throw Error('Particle wind mismatch');
  zone.destroy();wind.configure({enabled:true,velocity:[2,0,0]});
  c.windLOD=3;const windLODOff=await sample(.2),lodOffStats={...p.stats};
  const lodOffDifferentChannels=compare(a,windLODOff);
  if(lodOffDifferentChannels||lodOffStats.particleWindSamples!==0||lodOffStats.particleWindLODSkipped!==1)throw Error('Particle wind LOD mismatch');
  c.windLOD=false;const windLODOn=await sample(.2),lodOnStats={...p.stats};
  const lodOnDifferentChannels=compare(windy,windLODOn);
  if(lodOnDifferentChannels||lodOnStats.particleWindSamples!==1)throw Error('Particle wind LOD reentry mismatch');
  c.particleLOD=3;const particleLODOff=await sample(.2),particleOffStats={...p.stats};
  const particleOffDifferentChannels=compare(baseline,particleLODOff);
  if(particleOffDifferentChannels||particleOffStats.particleDraws||particleOffStats.particleUploadBytes||particleOffStats.particleWindSamples||particleOffStats.particleLODClipped!==256)throw Error('Particle LOD did not skip emitter');
  c.particleLOD=false;const particleLODOn=await sample(.2);if(compare(windy,particleLODOn))throw Error('Particle LOD reentry mismatch');
  c.windLOD='auto';c.particleLOD='auto';wind.configure({enabled:false});
  const wall=create('Particle depth blocker');wall.transform.setPosition(0,10000,-3).setScale(12,12,1);wall.addComponent('render',{mesh:box,material,castShadow:false});
  c.enabled=false;const blockedBase=await sample(.2);c.enabled=true;const blocked=await sample(.2),blockedDifferentChannels=compare(blockedBase,blocked);
  if(blockedDifferentChannels)throw Error('Particles ignored opaque depth');
  // Separate close-camera stress: same scene, phase, count and size request.
  // Reference bypasses both screen limits; automatic variant protects the frame.
  wall.destroy();e.transform.setPosition(0,10000,-.5);
  Object.assign(c,{count:256,size:.12,velocity:[0,0,0],spread:[0,0,0],acceleration:[0,0,0],particleLOD:false,windResponse:0,color:[1,.5,.2,.05]});
  const profiler=r.profiler,records={unbounded:[],automatic:[]},stats={};
  await waitForGPUProfile(r);
  const renderStress=()=>r.render(camera,{...engine.time,time:.2,deltaTime:0,unscaledDeltaTime:0});
  for(const order of [['unbounded','automatic'],['automatic','unbounded']])for(const mode of order){
   p.maxScreenCoverage=p.maxScreenSize=mode==='unbounded'?Infinity:null;profiler.interval=0;
   renderStress();await waitForGPUProfile(r);stats[mode]={...p.stats};
   if(profiler.supported){profiler.interval=1;for(let i=0;i<4;i++){
    profiler.last=-Infinity;renderStress();const frame=r.renderSerial;const cpu=r.stats.cpuSubmitMs;await waitForGPUProfile(r);const s=profiler.sample;
    if(s?.frame!==frame||s.gpuMs==null||s.truncated)throw Error('Particle benchmark incomplete timestamp');
    records[mode].push({gpu:s.gpuMs,hdr:s.passes['HDR opaque']??0,cpu});
   }}
  }
  profiler.interval=0;
  // Verify the size clamp actually affects native HDR pixels, not only accounting.
  c.enabled=false;const stressBase=await sample(.2);c.enabled=true;
  p.maxScreenCoverage=p.maxScreenSize=Infinity;const stressRaw=await sample(.2);
  p.maxScreenCoverage=p.maxScreenSize=null;const stressAuto=await sample(.2);
  const rawChannels=compare(stressBase,stressRaw),autoChannels=compare(stressBase,stressAuto);
  if(!autoChannels||autoChannels>=rawChannels)throw Error('Particle near-screen size clamp not visible');
  c.count=4096;await sample(.2);const dense={...p.stats};
  if(dense.particleEstimatedPixels>dense.particleScreenBudgetPixels)throw Error('Particle dense screen budget exceeded');
  c.count=256;e.transform.setPosition(0,10000,-20);
  const farAuto=await sample(.2);p.maxScreenCoverage=p.maxScreenSize=Infinity;const farRaw=await sample(.2);
  const farDifferentChannels=compare(farAuto,farRaw);if(farDifferentChannels)throw Error('Particle screen clamp changed small distant quads');
  p.maxScreenCoverage=p.maxScreenSize=null;
  const capped=stats.automatic,raw=stats.unbounded;
  if(raw.particleInstances!==256||!capped.particleInstances||capped.particleEstimatedPixels>capped.particleScreenBudgetPixels||capped.particleEstimatedPixels>=raw.particleEstimatedPixels||raw.particleBytes!==capped.particleBytes)throw Error('Particle near-screen budget mismatch');
  const nearScreen={mode:'Frozen close-camera stress, square coverage estimate; paired warmed GPU timestamps when supported',resolution:[r.width,r.height],unbounded:raw,automatic:capped,dense,rawChannels,autoChannels,farDifferentChannels,estimatedCoverageReductionPercent:100*(1-capped.particleEstimatedPixels/raw.particleEstimatedPixels),timing:profiler.supported?Object.fromEntries(Object.entries(records).map(([key,a])=>[key,{gpuMs:summarizeSamples(a.map(v=>v.gpu)),hdrMs:summarizeSamples(a.map(v=>v.hdr)),cpuSubmitMs:summarizeSamples(a.map(v=>v.cpu))}])):null};
  e.destroy();await sample(.2);if(p.records.has(c)||p.stats.particleBytes!==baselineBytes)throw Error('Particle emitter leaked');
  // Rain reuses the same native pipeline and allocation path; no scene entities or particle buffers.
  weather.transitionTo('clear',{duration:0,time:.2});const rainBase=await sample(.2);
  p.maxParticles=4096;p.maxScreenCoverage=Infinity;p.maxScreenSize=Infinity;
  weather.transitionTo({rain:1},{duration:0,time:.2});const rainA=await sample(.2),rainFull={...p.stats},rainB=await sample(.2),rainNext=await sample(.7);
  weather.transitionTo({rain:.25},{duration:0,time:.2});await sample(.2);const rainQuarter={...p.stats};
  p.maxParticles=64;await sample(.2);const rainCapped={...p.stats};
  p.maxScreenCoverage=p.maxScreenSize=null;p.maxParticles=4096;await sample(.2);const rainAuto={...p.stats};
  weather.transitionTo({rain:0},{duration:0,time:.2});const rainOff=await sample(.2),rainReleased={...p.stats};
  const rain={changed:compare(rainBase,rainA),repeat:compare(rainA,rainB),phase:compare(rainA,rainNext),restore:compare(rainBase,rainOff),full:rainFull,quarter:rainQuarter,capped:rainCapped,automatic:rainAuto,released:rainReleased};
  if(!rain.changed||rain.repeat||!rain.phase||rain.restore||rainFull.rainError||rainFull.particleDraws!==1||rainFull.particleBytes!==baselineBytes+PARTICLE_BYTES||rainQuarter.rainInstances!==rainFull.rainInstances/4||rainCapped.rainInstances!==64||!rainAuto.rainInstances||rainAuto.particleEstimatedPixels>rainAuto.particleScreenBudgetPixels||rainReleased.particleDraws||rainReleased.particleUploadBytes||rainReleased.particleBytes!==baselineBytes)throw Error('Rain GPU mismatch '+JSON.stringify(rain));
  if(profiler.supported){
   const times={off:[],on:[]};
   for(const order of [['off','on'],['on','off']])for(const mode of order){
    weather.transitionTo({rain:Number(mode==='on')},{duration:0,time:.2});profiler.interval=0;renderStress();await waitForGPUProfile(r);profiler.interval=1;
    for(let i=0;i<6;i++){profiler.last=-Infinity;renderStress();const frame=r.renderSerial;await waitForGPUProfile(r);const s=profiler.sample;if(s?.frame!==frame||s.gpuMs==null||s.truncated)throw Error('Rain benchmark incomplete timestamp');times[mode].push(s.gpuMs);}
   }
   rain.timing=Object.fromEntries(Object.entries(times).map(([mode,a])=>[mode,summarizeSamples(a)]));profiler.interval=0;
   weather.transitionTo({rain:0},{duration:0,time:.2});await sample(.2);
  }
  // Physics-only roof keeps the visible scene identical; compare at frozen phase.
  p.maxParticles=4096;p.maxScreenCoverage=p.maxScreenSize=Infinity;
  weather.transitionTo({rain:1},{duration:0,time:.2});const outside=await sample(.2),outsideStats={...p.stats};
  const roof=create('Rain shelter collider');roof.transform.setPosition(0,10003,0);roof.addComponent('collider',{type:'box',halfExtents:[3,.1,3]});
  const sheltered=await sample(.5),shelteredStats={...p.stats};await sample(.51);const cached={...p.stats};
  roof.destroy();const exit=await sample(.8),exitStats={...p.stats};
  weather.transitionTo({rain:0},{duration:0,time:.8});await sample(.8);
  weather.transitionTo({rain:1},{duration:0,time:.8});const exitReference=await sample(.8);
  weather.transitionTo({rain:0},{duration:0,time:.8});const restored=await sample(.8);
  rain.shelter={outside:outsideStats,inside:shelteredStats,cachedChecks:cached.rainShelterChecks,exit:exitStats,visible:compare(rainBase,outside),insideDiff:compare(rainBase,sheltered),exitDiff:compare(exit,exitReference),restore:compare(rainBase,restored)};
  const shelter=rain.shelter;
  if(!shelter.visible||shelter.insideDiff||shelter.exitDiff||shelter.restore||!shelteredStats.rainSheltered||shelteredStats.rainShelterChecks!==1||cached.rainShelterChecks||shelteredStats.rainInstances||shelteredStats.particleDraws||shelteredStats.particleUploadBytes||shelteredStats.particleBytes!==baselineBytes||exitStats.rainSheltered||exitStats.rainInstances!==outsideStats.rainInstances)throw Error('Rain shelter mismatch '+JSON.stringify(shelter));
  // A collider-only horizontal floor isolates the native splash contribution.
  camera.getComponent('camera').target=[0,9999,-2];const splashBase=await sample(.2);
  const floor=create('Rain splash floor');floor.transform.setPosition(0,9998.9,0);floor.addComponent('collider',{type:'box',halfExtents:[5,.1,5]});
  weather.transitionTo({rain:1},{duration:0,time:.2});const rainOnly=await sample(.2),rainOnlyStats={...p.stats};
  p.rainSplashes=true;const splashed=await sample(.2),splashStats={...p.stats},splashRepeat=await sample(.2),cachedSplash={...p.stats};
  const splashNext=await sample(.31);p.rainSplashes=false;const splashRestore=await sample(.2),splashOffStats={...p.stats};
  let splashTiming=null;
  if(profiler.supported){
   const times={off:[],on:[]};
   for(const order of [['off','on'],['on','off']])for(const mode of order){
    p.rainSplashes=mode==='on';profiler.interval=0;renderStress();await waitForGPUProfile(r);profiler.interval=1;
    for(let i=0;i<6;i++){profiler.last=-Infinity;renderStress();const frame=r.renderSerial;await waitForGPUProfile(r);const s=profiler.sample;if(s?.frame!==frame||s.gpuMs==null||s.truncated)throw Error('Splash benchmark incomplete timestamp');times[mode].push(s.gpuMs);}
   }
   splashTiming=Object.fromEntries(Object.entries(times).map(([mode,a])=>[mode,summarizeSamples(a)]));profiler.interval=0;
  }
  p.rainSplashes=true;p.maxParticles=rainOnlyStats.rainInstances;await sample(.2);const splashCapped={...p.stats};
  p.maxParticles=4096;floor.destroy();await sample(.5);const splashMissing={...p.stats};
  weather.transitionTo({rain:0},{duration:0,time:.5});const splashDry=await sample(.5),splashReleased={...p.stats};
  rain.splashes={mode:'Local ground patch, same frozen rain and camera; phase includes rain motion',timing:splashTiming,changed:compare(rainOnly,splashed),repeat:compare(splashed,splashRepeat),phase:compare(splashed,splashNext),restore:compare(rainOnly,splashRestore),dry:compare(splashBase,splashDry),on:splashStats,off:splashOffStats,cachedChecks:cachedSplash.splashChecks,capped:splashCapped,missing:splashMissing,released:splashReleased};
  const sp=rain.splashes;
  if(!sp.changed||sp.repeat||!sp.phase||sp.restore||sp.dry||splashStats.splashInstances!==Math.floor(rainOnlyStats.rainInstances/20)||splashStats.splashChecks!==1||sp.cachedChecks||splashStats.particleDraws!==2||splashStats.particleBytes!==baselineBytes+2*PARTICLE_BYTES||splashOffStats.splashInstances||splashOffStats.particleBytes!==baselineBytes+PARTICLE_BYTES||splashCapped.splashInstances||splashMissing.splashInstances||splashMissing.particleBytes!==baselineBytes+PARTICLE_BYTES||splashReleased.particleBytes!==baselineBytes||splashReleased.splashChecks)throw Error('Rain splash mismatch '+JSON.stringify(sp));
  // Same pipeline, round slow snowflakes; use concise counters to keep the log readable.
  weather.transitionTo({snow:1},{duration:0,time:.5});const snowA=await sample(.5),snowStats={...p.stats},snowB=await sample(.5),snowNext=await sample(.8);
  p.maxParticles=64;await sample(.8);const snowCapped=p.stats.snowInstances;p.maxParticles=4096;
  const snowRoof=create('Snow shelter collider');snowRoof.transform.setPosition(0,10003,0);snowRoof.addComponent('collider',{type:'box',halfExtents:[2,.1,2]});const snowInside=await sample(1.1),inside={...p.stats};snowRoof.destroy();const snowExit=await sample(1.4),exitCount=p.stats.snowInstances;
  weather.transitionTo({snow:0},{duration:0,time:1.4});const snowOff=await sample(1.4);
  const snow={changed:compare(splashBase,snowA),repeat:compare(snowA,snowB),phase:compare(snowA,snowNext),insideDiff:compare(splashBase,snowInside),exitChanged:compare(splashBase,snowExit),restore:compare(splashBase,snowOff),instances:snowStats.snowInstances,draws:snowStats.particleDraws,bytes:snowStats.particleBytes-baselineBytes,capped:snowCapped,sheltered:inside.rainSheltered,insideBytes:inside.particleBytes-baselineBytes,exitCount,releasedBytes:p.stats.particleBytes-baselineBytes};
  if(!snow.changed||snow.repeat||!snow.phase||snow.insideDiff||!snow.exitChanged||snow.restore||!snow.sheltered||snow.insideBytes||snow.releasedBytes||snowStats.rainError||snow.draws!==1||snow.bytes!==PARTICLE_BYTES||snow.capped!==64||snow.exitCount!==snow.instances||snow.instances!==rainFull.rainInstances/2)throw Error('Snow particle GPU mismatch '+JSON.stringify(snow));
  if(profiler.supported){
   const times={off:[],on:[]};
   for(const order of [['off','on'],['on','off']])for(const mode of order){
    weather.transitionTo({snow:Number(mode==='on')},{duration:0,time:.2});profiler.interval=0;renderStress();await waitForGPUProfile(r);profiler.interval=1;
    for(let i=0;i<6;i++){profiler.last=-Infinity;renderStress();const frame=r.renderSerial;await waitForGPUProfile(r);const s=profiler.sample;if(s?.frame!==frame||s.gpuMs==null||s.truncated)throw Error('Snow benchmark incomplete timestamp');times[mode].push(s.gpuMs);}
   }
   snow.timing=Object.fromEntries(Object.entries(times).map(([mode,a])=>[mode,summarizeSamples(a)]));profiler.interval=0;weather.transitionTo({snow:0},{duration:0,time:.2});await sample(.2);
  }
  result={snow,rain,nearScreen,lod:{lodOffDifferentChannels,lodOnDifferentChannels,particleOffDifferentChannels,lodOffStats,lodOnStats,particleOffStats},mode:'Native HDR pixel readback, synthetic clock, no sustained timing benchmark',small,large,visibleChannels,repeatDifferentChannels,phaseDifferentChannels,blockedDifferentChannels,wind:{windChangedChannels,localDifferentChannels,calmDifferentChannels,particleBytes:windStats.particleBytes,particleUploadBytes:windStats.particleUploadBytes},afterReleaseBytes:p.stats.particleBytes-baselineBytes};
 }finally{
  Object.assign(weather,savedWeather);for(const e of entities)e.destroy();for(const [c,enabled] of existingZones)c.enabled=enabled;wind.configure(saved.wind);p.rainShelter=saved.rainShelter;p.rainSplashes=saved.rainSplashes;p.rainShelterTime=p.splashTime=null;p.maxParticles=saved.limit;p.maxScreenCoverage=saved.coverage;p.maxScreenSize=saved.screenSize;r.profiler.interval=saved.profileInterval;r.environment.background=saved.sky;r.fog.enabled=saved.fog;r.shadows.enabled=saved.shadows;r.occlusion.enabled=saved.occlusion;r.geometryMetricsInterval=saved.metrics;r.lastGameTime=saved.time;r.lastUnscaledTime=saved.unscaled;
  try{r.render(returnCamera);await d.queue.onSubmittedWorkDone();}finally{const error=await d.popErrorScope();if(error)throw Error(error.message);}
 }
 return result;
}
