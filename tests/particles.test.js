import test from 'node:test';import assert from 'node:assert/strict';
import {World} from '../src/core/world.js';import {Resources} from '../src/gpu/resources.js';import {ResourcePolicy} from '../src/gpu/resource-policy.js';
import {ParticleSystem,particleSettings,particlePhase,PARTICLE_BYTES} from '../src/renderer/particles.js';
globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2};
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
