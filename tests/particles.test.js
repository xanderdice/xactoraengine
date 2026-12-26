import test from 'node:test';import assert from 'node:assert/strict';
import {World} from '../src/core/world.js';import {Resources} from '../src/gpu/resources.js';import {ResourcePolicy} from '../src/gpu/resource-policy.js';
import {ParticleSystem,particleSettings,particlePhase,PARTICLE_BYTES} from '../src/renderer/particles.js';
globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2,STORAGE:4};
function fixture(){const world=new World(),writes=[],draws=[],device={createBuffer:()=>({destroy(){this.destroyed=true;}}),createBindGroup:x=>x,queue:{writeBuffer(b,o,d){writes.push(d.slice());}}},resources=new Resources(device),r={world,device,resources,resourcePolicy:new ResourcePolicy(resources,4),cameraF:new Float32Array(72),proj:new Float32Array(16),cameraBuffer:{},culling:true};r.proj[0]=2;r.proj[5]=3;const p=new ParticleSystem(r);p.pipeline={getBindGroupLayout:()=>({})};return {r,p,writes,draws,actant:()=>world.createActant(),pass:{setPipeline(){},setBindGroup(){},draw(...x){draws.push(x);}}};}
test('Particle settings reject invalid values; clock phase retains precision',()=>{for(const o of [{count:-1},{lifetime:0},{size:Infinity},{seed:16777216},{spread:[1,-1,1]},{color:[0,1,NaN,1]}])assert.throws(()=>particleSettings(o));assert.equal(particlePhase(1e9+.25,2),.125);assert.equal(particlePhase(-.25,2),.875);});
test('Particle draw uses constant emitter memory and upload regardless of count',async()=>{const {p,r,actant,writes,draws,pass}=fixture(),e=actant(),c=await p.create(e,{count:100});p.prepare(.25);p.draw(pass);assert.equal(r.resources.bytes,PARTICLE_BYTES);assert.deepEqual(draws,[[6,100]]);assert.equal(writes[0][11],.125);c.count=10000;p.prepare(.25);p.draw(pass);assert.equal(r.resources.bytes,PARTICLE_BYTES);assert.deepEqual(draws[1],[6,10000]);assert.deepEqual(writes[0],writes[1]);assert.equal(p.stats.particleUploadBytes,PARTICLE_BYTES);e.destroy();p.prepare(0);assert.equal(r.resources.bytes,0);assert.equal(p.stats.particleDraws,0);});
test('Particle culling and global count cap protect budgets and component lifecycle',async()=>{const {p,r,actant}=fixture(),a=actant(),b=actant(),c=actant();await p.create(a,{count:100});await p.create(b,{count:100});await p.create(c,{count:100});c.transform.setPosition(-100,0,0);r.cameraF[20]=1;p.maxParticles=150;p.prepare(0);assert.equal(p.stats.particleInstances,150);assert.equal(p.stats.particleCulledEmitters,1);assert.equal(p.stats.particleBudgetClipped,50);assert.equal(p.stats.particleBytes,192);a.setEnabled(false);p.prepare(0);assert.equal(p.stats.particleInstances,100);b.removeComponent('particles');p.prepare(0);assert.equal(p.stats.particleInstances,0);assert.equal(r.resources.bytes,96);p.dispose();assert.equal(r.resources.bytes,0);});
test('Particle positions are emitter-local after rebase and failed memory admission allocates nothing',async()=>{const {p,r,actant,writes}=fixture();r.world.rebaseOrigin(1e9,-1e9);const e=actant();e.transform.setPosition(8,3,9);await p.create(e,{count:128});r.resourcePolicy.plan.trackedTarget=0;p.prepare(0);assert.equal(r.resources.bytes,0);assert.equal(p.stats.particleBudgetClipped,128);r.resourcePolicy.plan.trackedTarget=10000;p.prepare(0);assert.deepEqual(Array.from(writes.at(-1).slice(0,3)),[8,3,9]);r.world.rebaseOrigin(64,-64);p.prepare(0);assert.deepEqual(Array.from(writes.at(-1).slice(0,3)),[-56,3,73]);assert.equal(r.resources.bytes,96);});
test('Wind modifies existing acceleration uniform and conservative culling without new allocation',async()=>{const {WindField}=await import('../src/renderer/wind.js');const {r,p,actant,writes}=fixture(),wind=new WindField(r.world);r.environment={wind};const e=actant();e.transform.setPosition(-5,0,0);const c=await p.create(e,{count:100,lifetime:2,size:.05,velocity:[0,0,0],spread:[0,0,0],acceleration:[0,0,0],windResponse:1});r.cameraF[20]=1;wind.prepare(0);p.prepare(0);assert.equal(p.stats.particleCulledEmitters,1);wind.configure({enabled:true,velocity:[4,0,0]});wind.prepare(0);p.prepare(0);assert.equal(p.stats.particleInstances,100);assert.deepEqual(Array.from(writes.at(-1).slice(12,15)),[4,0,0]);assert.equal(r.resources.bytes,96);assert.equal(p.stats.particleUploadBytes,96);c.windResponse=0;p.prepare(0);assert.equal(p.stats.particleCulledEmitters,1);assert.throws(()=>particleSettings({windResponse:-1}));});

test('Particle wind LOD skips zone sampling and keeps calm trajectory, independent emitter LOD skips draws and uploads',async()=>{
 const {WindField}=await import('../src/renderer/wind.js');const {p,r,actant,writes}=fixture(),wind=new WindField(r.world);r.environment={wind};r.height=900;const e=actant();e.transform.setPosition(0,0,-100);const c=await p.create(e,{count:100,windResponse:1,windLOD:50,particleLOD:false});wind.configure({enabled:true,velocity:[4,0,0]});wind.prepare(0);
 p.prepare(0);assert.equal(p.stats.particleWindSamples,0);assert.equal(p.stats.particleWindLODSkipped,1);assert.equal(writes.at(-1)[12],0);assert.equal(p.stats.particleInstances,100);
 c.windLOD=false;p.prepare(0);assert.equal(p.stats.particleWindSamples,1);assert.equal(writes.at(-1)[12],4);
 c.particleLOD=80;p.prepare(0);assert.equal(p.stats.particleWindSamples,0);assert.equal(p.stats.particleDraws,0);assert.equal(p.stats.particleLODClipped,100);assert.equal(p.stats.particleUploadBytes,0);
 c.particleLOD=100;e.transform.setPosition(0,0,-87.5);p.prepare(0);assert.equal(p.stats.particleInstances,50);assert.equal(p.stats.particleLODClipped,50);
 e.transform.setPosition(0,0,-50);p.prepare(0);assert.equal(p.stats.particleInstances,100);assert.equal(r.resources.bytes,96);
});
test('Particle conservative wind prefilter and exhausted budget skip environmental samples',async()=>{
 const {WindField}=await import('../src/renderer/wind.js');const {r,p,actant}=fixture(),wind=new WindField(r.world);r.environment={wind};wind.configure({enabled:true,velocity:[1,0,0]});wind.prepare(0);const a=actant(),b=actant();b.transform.setPosition(-100,0,0);await p.create(a,{count:100,windResponse:1});await p.create(b,{count:100,windResponse:1});r.cameraF[20]=1;p.maxParticles=0;p.prepare(0);assert.equal(p.stats.particleWindSamples,0);assert.equal(p.stats.particleCulledEmitters,1);p.maxParticles=100;p.prepare(0);assert.equal(p.stats.particleWindSamples,1);
});

import {particleQuadPixels,particleScreenLimits} from '../src/renderer/particles.js';
function viewport(r,w=854,h=480){r.width=w;r.height=h;r.proj[0]=1.732*h/w;r.proj[5]=1.732;r.cameraF[11]=-1;}
test('Particle screen footprint is limited even inside the cloud or at the near plane, and far quads keep their size',()=>{
 const proj=new Float32Array(16);proj[0]=1.732*480/854;proj[5]=1.732;
 const near=particleQuadPixels(854,480,proj,-1,.12,.04),raw=particleQuadPixels(854,480,proj,-1,.12,Infinity),far=particleQuadPixels(854,480,proj,100,.12,.04);
 assert.equal(raw.pixels,854*480);assert.ok(near.pixels<=22**2);assert.ok(far.pixels<near.pixels);assert.equal(far.pixels,particleQuadPixels(854,480,proj,100,.12,Infinity).pixels);
 assert.deepEqual(particleScreenLimits({tier:'small'}),[.5,.04]);assert.deepEqual(particleScreenLimits({tier:'large'},'performance'),[.5,.04]);
});
test('Particle screen budget is shared by emitters, limits crossing trajectories, skips wind after zero budget, and restores far counts',async()=>{
 const {p,r,actant,writes}=fixture();viewport(r);const a=actant(),b=actant();a.transform.setPosition(0,0,-.5);b.transform.setPosition(0,0,-.5);
 const settings={count:4096,size:.12,velocity:[0,0,0],spread:[0,0,1],acceleration:[0,0,0],particleLOD:false};await p.create(a,settings);await p.create(b,settings);
 p.prepare(.2);const near={...p.stats};assert.ok(near.particleScreenClipped>0);assert.ok(near.particleEstimatedPixels<=854*480);assert.ok(writes[0][22]>0);assert.equal(near.particleBytes,96);
 a.transform.setPosition(0,0,-100);b.transform.setPosition(0,0,-100);p.prepare(.2);assert.equal(p.stats.particleInstances,8192);assert.equal(p.stats.particleScreenClipped,0);assert.equal(p.stats.particleBytes,192);
 p.maxScreenCoverage=0;p.prepare(.2);assert.equal(p.stats.particleDraws,0);assert.equal(p.stats.particleUploadBytes,0);assert.equal(p.stats.particleWindSamples,0);
 p.maxScreenCoverage=Infinity;p.maxScreenSize=Infinity;p.prepare(.2);assert.equal(p.stats.particleInstances,8192);assert.equal(writes.at(-1)[22],0);assert.throws(()=>{p.maxScreenSize=NaN;p.prepare(0)});
});

test('Rain shares the particle pipeline and screen budget, follows the eye, releases on disable',()=>{
 const {r,p,writes,draws,pass}=fixture();viewport(r);r.environment={weather:{frame:{rain:1}}};r.cameraF.set([3,4,5],16);p.maxParticles=100;p.prepare(0);p.draw(pass);
 assert.equal(p.stats.rainInstances,100);assert.equal(p.stats.particleBytes,96);assert.deepEqual(draws,[[6,100]]);assert.deepEqual(Array.from(writes.at(-1).slice(0,3)),[3,4,5]);assert.equal(writes.at(-1)[23],1);assert.ok(p.stats.particleEstimatedPixels<=p.stats.particleScreenBudgetPixels);
 r.world.rebaseOrigin(24,-24);r.cameraF.set([-21,4,29],16);p.prepare(0);assert.deepEqual(Array.from(writes.at(-1).slice(12,15)),[3,4,5]);
 r.environment.weather.frame=null;p.prepare(0);assert.equal(p.stats.particleDraws,0);assert.equal(p.stats.particleUploadBytes,0);assert.equal(p.stats.rainInstances,0);assert.equal(r.resources.bytes,0);
});
test('Rain is admitted after existing emitters and respects zero memory or screen budget',async()=>{
 const {r,p,actant}=fixture();viewport(r);r.environment={weather:{frame:{rain:1}}};await p.create(actant(),{count:20});p.maxParticles=20;p.prepare(0);assert.equal(p.stats.rainInstances,0);assert.equal(p.stats.particleInstances,20);p.maxParticles=100;r.resourcePolicy.plan.trackedTarget=r.resources.bytes;p.prepare(0);assert.equal(p.stats.rainInstances,0);assert.equal(p.stats.particleBytes,96);p.maxScreenCoverage=0;p.prepare(0);assert.equal(p.stats.particleDraws,0);
});


test('Rain shelter reuses real physics queries, caches by game time and frees the emitter',async()=>{
 const {Physics}=await import('../src/physics/physics.js');
 const {r,p,actant}=fixture();viewport(r);r.environment={weather:{frame:{rain:1}}};p.physics=new Physics(r.world);
 const roof=actant();roof.transform.setPosition(0,3,0);roof.addComponent('collider',{type:'box',halfExtents:[2,.1,2]});
 p.prepare(0);assert.equal(p.stats.rainSheltered,true);assert.equal(p.stats.rainShelterChecks,1);assert.equal(r.resources.bytes,0);
 p.prepare(.1);assert.equal(p.stats.rainShelterChecks,0);assert.equal(p.stats.particleDraws,0);
 roof.transform.setPosition(10,3,0);p.prepare(.25);assert.equal(p.stats.rainSheltered,false);assert.ok(p.stats.rainInstances>0);assert.equal(r.resources.bytes,96);
 roof.transform.setPosition(0,3,0);p.prepare(.5);assert.equal(p.stats.rainSheltered,true);assert.equal(r.resources.bytes,0);assert.equal(p.stats.particleUploadBytes,0);
 p.rainShelter=false;p.prepare(.5);assert.equal(p.stats.rainShelterChecks,0);assert.ok(p.stats.rainInstances>0);
 p.rainShelter=true;p.prepare(.5);assert.equal(p.stats.rainShelterChecks,1);assert.equal(r.resources.bytes,0);
 r.environment.weather.frame.rain=0;p.prepare(.75);assert.equal(p.stats.rainShelterChecks,0);assert.equal(p.stats.rainSheltered,false);
});
test('Rain shelter ignores triggers, dynamic bodies, camera-containing shapes and distant roofs',async()=>{
 const {Physics}=await import('../src/physics/physics.js');
 const {r,p,actant}=fixture();viewport(r);r.environment={weather:{frame:{rain:1}}};p.physics=new Physics(r.world);
 for(const [y,extra,dynamic] of [[2,{trigger:true},false],[4,{},true],[0,{},false],[30,{},false]]){
  const e=actant();e.transform.setPosition(0,y,0);e.addComponent('collider',{type:'box',halfExtents:[1,.2,1],...extra});if(dynamic)e.addComponent('rigidbody',{type:'dynamic'});
 }
 p.prepare(0);assert.equal(p.stats.rainSheltered,false);assert.ok(p.stats.rainInstances>0);
 r.world.rebaseOrigin(64,-64);r.cameraF.set([-64,0,64],16);
 const roof=actant();roof.transform.setPosition(-64,3,64);roof.addComponent('collider',{type:'box'});
 p.prepare(.25);assert.equal(p.stats.rainSheltered,true);assert.equal(r.resources.bytes,0);
 p.prepare(0);assert.equal(p.stats.rainShelterChecks,1);assert.equal(p.stats.rainSheltered,true);
});

test('Rain splashes sample static ground, reuse particle budget, and survive origin rebase',async()=>{
 const {Physics}=await import('../src/physics/physics.js');const {r,p,actant,writes,draws,pass}=fixture();viewport(r);r.environment={weather:{frame:{rain:1}}};p.physics=new Physics(r.world);p.maxScreenCoverage=Infinity;p.maxScreenSize=Infinity;p.maxParticles=4096;r.cameraF.set([0,2,0],16);
 const floor=actant();floor.transform.setPosition(0,-.1,0);floor.addComponent('collider',{type:'box',halfExtents:[5,.1,5]});
 p.prepare(0);p.draw(pass);assert.equal(p.stats.splashChecks,1);assert.equal(p.stats.splashInstances,p.stats.rainInstances/20);assert.equal(p.stats.particleBytes,192);assert.equal(writes.at(-1)[23],2);assert.ok(Math.abs(writes.at(-1)[1]-.03)<1e-6);assert.equal(draws.length,2);
 p.prepare(.1);assert.equal(p.stats.splashChecks,0);r.world.rebaseOrigin(64,-64);r.cameraF.set([-64,2,64],16);p.prepare(.1);assert.equal(writes.at(-1)[0],-64);assert.equal(writes.at(-1)[2],64);
 p.maxParticles=p.stats.rainInstances;p.prepare(.1);assert.equal(p.stats.splashInstances,0);assert.equal(p.stats.particleDraws,1);
 p.maxParticles=4096;p.rainSplashes=false;p.prepare(.1);assert.equal(p.stats.splashChecks,0);assert.equal(p.stats.particleBytes,96);
 p.rainSplashes=true;p.prepare(.1);assert.ok(p.stats.splashInstances>0);floor.destroy();p.prepare(.4);assert.equal(p.stats.splashInstances,0);assert.equal(p.stats.particleBytes,96);
 r.environment.weather.frame.rain=0;p.prepare(.5);assert.equal(p.stats.splashChecks,0);assert.equal(r.resources.bytes,0);
});
test('Rain splash patch is suppressed under roof or without nearby static ground',async()=>{
 const {Physics}=await import('../src/physics/physics.js');const {r,p,actant}=fixture();viewport(r);r.environment={weather:{frame:{rain:1}}};p.physics=new Physics(r.world);r.cameraF.set([0,2,0],16);p.maxScreenCoverage=Infinity;p.maxScreenSize=Infinity;
 const floor=actant();floor.transform.setPosition(0,-.1,0);floor.addComponent('collider',{type:'box',halfExtents:[5,.1,5]});const roof=actant();roof.transform.setPosition(0,3,0);roof.addComponent('collider',{type:'box'});
 p.prepare(0);assert.equal(p.stats.splashChecks,0);assert.equal(p.stats.splashInstances,0);assert.equal(r.resources.bytes,0);
 roof.destroy();p.prepare(.25);assert.ok(p.stats.splashInstances>0);r.cameraF.set([10,2,0],16);p.prepare(.3);assert.equal(p.stats.splashChecks,0);assert.equal(p.stats.splashInstances,0);assert.equal(r.resources.bytes,96);p.prepare(.5);assert.equal(p.stats.splashChecks,1);assert.equal(p.stats.splashInstances,0);
});

test('Snow uses the existing wrapped particle emitter, shared limits and rebase offset',()=>{
 const {r,p,writes,draws,pass}=fixture();viewport(r);r.environment={weather:{frame:{snow:1}}};p.maxParticles=4096;p.maxScreenCoverage=p.maxScreenSize=Infinity;r.cameraF.set([3,4,5],16);
 p.prepare(0);p.draw(pass);assert.equal(p.stats.snowInstances,1200);assert.equal(p.stats.rainInstances,0);assert.equal(p.stats.particleBytes,96);assert.deepEqual(draws,[[6,1200]]);assert.equal(writes.at(-1)[23],3);assert.equal(writes.at(-1)[5],-2);
 r.world.rebaseOrigin(24,-24);r.cameraF.set([-21,4,29],16);p.prepare(0);assert.deepEqual(Array.from(writes.at(-1).slice(12,15)),[3,4,5]);
 r.lod={profile:'performance'};p.prepare(0);assert.equal(p.stats.snowInstances,400);r.lod.profile='balanced';r.environment.weather.frame.rain=1;p.maxParticles=2500;p.prepare(0);assert.equal(p.stats.rainInstances,2400);assert.equal(p.stats.snowInstances,100);assert.equal(p.stats.particleBytes,192);
 r.environment.weather.frame.rain=0;p.maxScreenCoverage=0;p.prepare(0);assert.equal(p.stats.snowInstances,0);assert.equal(p.stats.particleDraws,0);assert.equal(p.stats.particleBytes,96);r.environment.weather.frame.snow=0;p.prepare(0);assert.equal(r.resources.bytes,0);
});
test('Snow and rain share one shelter query and release both emitters under roof',async()=>{
 const {Physics}=await import('../src/physics/physics.js');const {r,p,actant}=fixture();viewport(r);r.environment={weather:{frame:{rain:1,snow:1}}};p.physics=new Physics(r.world);p.maxScreenCoverage=p.maxScreenSize=Infinity;
 p.prepare(0);assert.equal(p.stats.rainShelterChecks,1);assert.equal(r.resources.bytes,192);const roof=actant();roof.transform.setPosition(0,3,0);roof.addComponent('collider',{type:'box',halfExtents:[2,.1,2]});p.prepare(.25);assert.equal(p.stats.rainShelterChecks,1);assert.equal(p.stats.snowInstances,0);assert.equal(p.stats.rainInstances,0);assert.equal(r.resources.bytes,0);p.prepare(.3);assert.equal(p.stats.rainShelterChecks,0);roof.destroy();p.prepare(.5);assert.ok(p.stats.snowInstances>0);assert.ok(p.stats.rainInstances>0);assert.equal(r.resources.bytes,192);
});


test('render-only filter excludes local particle emitters without changing activation',async()=>{const {r,p,actant}=fixture(),a=actant(),b=actant();await p.create(a,{count:100});await p.create(b,{count:200});p.prepare(0);assert.equal(p.stats.particleInstances,300);r.renderFilter=e=>e!==b;p.prepare(0);assert.equal(p.stats.particleInstances,100);assert.equal(b.active,true);r.renderFilter=null;p.prepare(0);assert.equal(p.stats.particleInstances,300);p.dispose();assert.equal(r.resources.bytes,0);});

test('weather processing presets change admitted precipitation independently of the weather state',async()=>{
 const {WeatherController}=await import('../src/renderer/environment.js');const {r,p}=fixture();viewport(r);p.maxScreenCoverage=p.maxScreenSize=Infinity;
 const weather=new WeatherController();r.environment={weather};weather.transitionTo('rain',{duration:0});r.resourcePolicy.configure('performance');weather.configureQuality('global',r.resourcePolicy);p.prepare(0);assert.equal(p.stats.rainInstances,800);
 r.resourcePolicy.configure('realistic');weather.refreshQuality(r.resourcePolicy);p.prepare(0);assert.equal(p.stats.rainInstances,3600);assert.equal(p.stats.particleBytes,PARTICLE_BYTES);
 weather.configureQuality('manual',r.resourcePolicy,{rainCount:42,snowCount:20,cloudOctaves:1});p.prepare(0);assert.equal(p.stats.rainInstances,42);assert.equal(weather.frame.rain,1);
 weather.disable();p.prepare(0);assert.equal(r.resources.bytes,0);
});

test('authored VFX presets reuse bounded emitter buffers, screen admission and render filter',async()=>{
 const {vfxPresetNames,vfxSettings,vfxStyles}=await import('../src/renderer/particle-settings.js');
 const {r,p,actant,writes,draws,pass}=fixture();viewport(r);p.maxScreenCoverage=Infinity;p.maxScreenSize=Infinity;
 const actors=vfxPresetNames.map((preset,i)=>{const a=actant();a.transform.setPosition(i*.1,0,3);a.addComponent('particleSystem',{preset,count:3});return a;});
 p.prepare(.25);p.draw(pass);assert.equal(p.stats.particleEmitters,actors.length);assert.equal(p.stats.particleInstances,actors.length*3);assert.equal(r.resources.bytes,actors.length*PARTICLE_BYTES);assert.equal(draws.length,actors.length);
 assert.deepEqual(writes.map(x=>x[23]),vfxPresetNames.map(x=>vfxStyles[vfxSettings({preset:x}).style]));
 assert.ok(p.active.slice(0,5).every(x=>x.smoke));
 p.maxParticles=2;p.prepare(.3);assert.equal(p.stats.particleInstances,2);
 r.renderFilter=()=>false;p.prepare(.4);assert.equal(p.stats.particleInstances,0);
 for(const a of actors)a.destroy();p.prepare(.5);assert.equal(r.resources.bytes,0);
});

test('AVI project performance quality stays independent of scene geometry LOD profile',()=>{
 const {r,p,actant}=fixture();viewport(r,480,270);
 r.lod={profile:'balanced'};r.volumeQualityProfile='performance';
 const a=actant();a.transform.setPosition(0,0,-6);
 a.addComponent('volumeEffect',{preset:'fireball',size:[.4,.4,.4]});
 p.prepare(0);
 assert.equal(p.stats.volumeInstances,1);
 assert.equal(p.stats.volumeSamples,2);
 assert.equal(p.stats.volumeBudgetPixels,2*480*270);
 p.dispose();
});

test('AVI uses one instanced quad and a packed record, independent of particle count',()=>{
 const {r,p,actant,writes,draws,pass}=fixture();viewport(r);r.lod={profile:'performance'};
 const actor=actant();actor.transform.setPosition(0,0,-6);actor.addComponent('volumeEffect',{preset:'fireball',size:[.4,.4,.4]});
 p.prepare(.25);p.draw(pass);
 assert.deepEqual(draws,[[6,1,0,0]]);assert.equal(p.stats.particleInstances,0);assert.equal(p.stats.volumeDraws,1);assert.equal(p.stats.volumeEffectBytes,PARTICLE_BYTES);assert.equal(p.stats.volumeSamples,2);assert.equal(p.stats.particleBytes,0);assert.ok(p.stats.volumeEstimatedPixels<=p.stats.volumeBudgetPixels);
 const uniform=writes.at(-1);assert.equal(uniform[23],10);assert.ok(Math.abs(uniform[4]-2.5)<1e-6);actor.transform.setRotation(0,Math.PI/2,0);p.prepare(.5);assert.notEqual(writes.at(-1)[4],uniform[4]);assert.equal(r.resources.bytes,PARTICLE_BYTES);
 actor.setEnabled(false);p.prepare(.6);assert.equal(p.stats.volumeDraws,0);actor.destroy();p.prepare(.7);assert.equal(r.resources.bytes,0);
});


test('AVI batches 10000 visible logical effects in one draw and one upload with bounded shared storage',()=>{
 const {r,p,actant,writes,draws,pass}=fixture();viewport(r,480,270);r.lod={profile:'performance'};
 const actors=[];for(let i=0;i<10000;i++){const a=actant();a.transform.setPosition((i%100-50)*.2,(Math.floor(i/100)-50)*.2,-100);a.addComponent('volumeEffect',{preset:i%2?'smoke':'fireball',size:[.01,.01,.01],seed:i});actors.push(a);}
 p.prepare(.25);p.draw(pass);
 assert.equal(p.stats.volumeInstances,10000);assert.equal(p.stats.volumeDraws,1);assert.deepEqual(draws,[[6,10000,0,0]]);assert.equal(writes.length,1);assert.equal(writes[0].length,10000*24);assert.equal(r.resources.live.size,1);assert.equal(p.stats.volumeEffectUploadBytes,10000*PARTICLE_BYTES);assert.equal(p.stats.volumeEffectBytes,10000*PARTICLE_BYTES);assert.ok(p.stats.volumeEstimatedPixels<=p.stats.volumeBudgetPixels);
 assert.equal(writes[0][7],0);assert.equal(writes[0].at(-17),9999);
 for(const a of actors)a.destroy();p.prepare(.5);assert.equal(p.stats.volumeInstances,0);assert.equal(r.resources.bytes,0);assert.equal(p.volumeScratch,null);assert.equal(p.volumeOrder,null);assert.equal(p.volumeSwap,null);
});

test('AVI batches preserve depth order across intervening alpha emitters and respect storage limits',()=>{
 const {r,p,actant,writes,draws,pass}=fixture();viewport(r,480,270);r.lod={profile:'performance'};
 const volume=(z,seed)=>{const a=actant();a.transform.setPosition(0,0,z);a.addComponent('volumeEffect',{preset:'fireball',size:[.1,.1,.1],seed});return a;};
 volume(-5,1);volume(-10,2);volume(-12,3);const smoke=actant();smoke.transform.setPosition(0,0,-8);smoke.addComponent('particleSystem',{preset:'smoke',count:3});
 p.prepare(0);p.draw(pass);assert.deepEqual(draws,[[6,2,0,0],[6,3],[6,1,0,2]]);assert.equal(p.stats.volumeDraws,2);assert.equal(p.stats.particleDraws,1);const data=writes.at(-1);assert.deepEqual([data[7],data[31],data[55]],[3,2,1]);
 p.dispose();r.device.limits={maxStorageBufferBindingSize:2*PARTICLE_BYTES,maxBufferSize:2*PARTICLE_BYTES};p.pipeline={getBindGroupLayout:()=>({})};smoke.destroy();p.prepare(0);assert.equal(p.stats.volumeInstances,2);assert.equal(p.stats.volumeClipped,1);assert.equal(p.stats.volumeEffectBytes,2*PARTICLE_BYTES);p.dispose();assert.equal(r.resources.bytes,0);
});

test('AVI growth and removal retire shared storage only after the submitted queue completes',async()=>{
 const {r,p,actant}=fixture();viewport(r,480,270);r.lod={profile:'performance'};
 const fences=[];r.device.queue.onSubmittedWorkDone=()=>new Promise(resolve=>fences.push(resolve));
 const add=()=>{const a=actant();a.transform.setPosition(0,0,-10);a.addComponent('volumeEffect',{size:[.1,.1,.1]});return a;};
 const a=add();p.prepare(0);const old=p.volumeBatch.buffer;const b=add();p.prepare(.1);assert.notEqual(p.volumeBatch.buffer,old);assert.equal(old.destroyed,undefined);assert.equal(r.resources.retiringBytes,PARTICLE_BYTES);fences.shift()();await r.resources.waitForRetirements();assert.equal(old.destroyed,true);
 a.destroy();b.destroy();const current=p.volumeBatch.buffer;p.prepare(.2);assert.equal(p.stats.volumeEffectBytes,0);assert.equal(current.destroyed,undefined);fences.shift()();await r.resources.waitForRetirements();assert.equal(current.destroyed,true);assert.equal(r.resources.bytes,0);
});

test('AVI retains near, intersecting and interior views without extra draws or memory',()=>{
 const {r,p,actant,writes,draws,pass}=fixture();viewport(r,480,270);r.lod={profile:'performance'};
 // Actual near distance is .1; use a tall ellipsoid whose bound exceeds its depth radius.
 r.proj[10]=-100/99.9;r.proj[14]=-.1*100/99.9;
 const a=actant();a.addComponent('volumeEffect',{preset:'fire',size:[.4,1,.4]});
 for(const [depth,close] of [[3,false],[1.2,false],[1.05,true],[.7,true],[.2,true],[0,true],[-.1,true],[3,false]]){
  a.transform.setPosition(0,0,-depth);draws.length=0;p.prepare(.25);p.draw(pass);
  assert.equal(p.stats.volumeInstances,1,`depth ${depth}`);assert.deepEqual(draws,[[6,1,0,0]]);
  assert.equal(p.stats.volumeEffectBytes,PARTICLE_BYTES);assert.equal(p.stats.volumeEffectUploadBytes,PARTICLE_BYTES);
  assert.equal(writes.at(-1)[3]<0,close);assert.ok(p.stats.volumeEstimatedPixels<=p.stats.volumeBudgetPixels);
  if(close)assert.equal(p.stats.volumeEstimatedPixels,480*270*2);
 }
 a.transform.setPosition(0,0,2);p.prepare(.25);assert.equal(p.stats.volumeInstances,0);assert.equal(r.resources.bytes,0);
});

test('AVI preserves three close volumes and degrades larger groups before clipping',()=>{
 const {r,p,actant,writes,draws,pass}=fixture();viewport(r,480,270);r.lod={profile:'performance'};
 const screen=r.width*r.height;r.proj[10]=-100/99.9;r.proj[14]=-.1*100/99.9;
 const actors=[];
 for(let i=0;i<4;i++){
  const a=actant();a.transform.setPosition((i-1)*.15,0,-.8);a.addComponent('volumeEffect',{preset:i%2?'smoke':'fireball',size:[.6,1,.6],seed:i});actors.push(a);
  if(i<3){p.prepare(0);draws.length=0;p.draw(pass);assert.equal(p.stats.volumeInstances,i+1);assert.deepEqual(draws,[[6,i+1,0,0]]);assert.equal(p.stats.volumeSamples,2*(i+1));assert.equal(p.stats.volumeEstimatedPixels,2*screen*(i+1));assert.equal(p.stats.volumeBudgetPixels,2*screen*(i+1));assert.equal(p.stats.volumeTargetPixels,2*screen);assert.equal(writes.at(-1).length,24*(i+1));}
 }
 p.prepare(0);assert.equal(p.stats.volumeInstances,4);assert.equal(p.stats.volumeClipped,0);assert.equal(p.stats.volumeBudgetPixels,6*screen);assert.equal(p.stats.volumeSamples,6);assert.deepEqual([0,1,2,3].map(i=>writes.at(-1)[i*24+22]).sort(),[1,1,2,2]);draws.length=0;p.draw(pass);assert.deepEqual(draws,[[6,4,0,0]]);
 actors[3].destroy();r.lod.profile='quality';r.resourcePolicy.plan.tier='large';p.prepare(0);
 assert.equal(p.stats.volumeInstances,3);assert.equal(p.stats.volumeBudgetPixels,8*screen);assert.equal(p.stats.volumeSamples,8);assert.equal(p.stats.volumeClipped,0);
 for(const a of actors.slice(0,3))a.destroy();p.prepare(0);assert.equal(r.resources.bytes,0);
});

test('AVI overload preserves the nearest six full-screen effects, culls invisible candidates, and restores quality',()=>{
 const {r,p,actant,writes,draws,pass}=fixture();viewport(r,480,270);r.lod={profile:'performance'};
 r.proj[10]=-100/99.9;r.proj[14]=-.1*100/99.9;
 const actors=[];
 for(let i=0;i<8;i++){
  const a=actant();a.transform.setPosition(0,0,-1.05+i*.05);a.addComponent('volumeEffect',{preset:'fireball',size:[1.2,1.2,1.2],seed:i});actors.push(a);
 }
 const hidden=actant();hidden.transform.setPosition(0,0,5);hidden.addComponent('volumeEffect',{size:[.1,.1,.1]});
 p.prepare(0);p.draw(pass);assert.equal(p.stats.volumeInstances,6);assert.equal(p.stats.volumeClipped,2);assert.equal(p.stats.volumeCulled,1);assert.equal(p.stats.volumeSamples,6);assert.equal(p.stats.volumeEstimatedPixels,6*480*270);assert.deepEqual(draws,[[6,6,0,0]]);
 const data=writes.at(-1);assert.deepEqual(Array.from({length:6},(_,i)=>data[24*i+7]),[2,3,4,5,6,7]);
 for(const a of actors.slice(0,7))a.destroy();p.prepare(0);assert.equal(p.stats.volumeInstances,1);assert.equal(p.stats.volumeSamples,2);assert.equal(p.stats.volumeClipped,0);
 actors[7].destroy();hidden.destroy();p.prepare(0);assert.equal(r.resources.bytes,0);
});
