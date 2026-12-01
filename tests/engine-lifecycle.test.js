import test from 'node:test';
import assert from 'node:assert/strict';
import {xactoraengine} from '../src/engine.js';
import {CooperativeWork} from '../src/core/cooperative-work.js';

function fakeDevice(){
 let lose;const lost=new Promise(resolve=>{lose=resolve;});
 const device=new EventTarget();Object.assign(device,{lost,features:new Set(),destroyCount:0,destroy(){this.destroyCount++;lose({reason:'destroyed',message:'mock loss'});},lose});return device;
}
function construct(device=fakeDevice(),options={}){
 const old=Object.getOwnPropertyDescriptor(globalThis,'navigator'),ratio=Object.getOwnPropertyDescriptor(globalThis,'devicePixelRatio');
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{gpu:{getPreferredCanvasFormat:()=> 'rgba8unorm'}}});
 Object.defineProperty(globalThis,'devicePixelRatio',{configurable:true,value:1});
 let unconfigured=0;const canvas={getContext:()=>({configure(){},unconfigure(){unconfigured++;}})};
 try{return {e:new xactoraengine(canvas,{device,adapter:{}},options),device,unconfigured:()=>unconfigured};}
 finally{if(old)Object.defineProperty(globalThis,'navigator',old);else delete globalThis.navigator;if(ratio)Object.defineProperty(globalThis,'devicePixelRatio',ratio);else delete globalThis.devicePixelRatio;}
}
test('device loss stops engine, blocks restart and cooperative import, and disposes once',async()=>{
 const {e,device,unconfigured}=construct(),errors=[];e.onError=error=>errors.push(error);e.running=true;
 device.lose({reason:'unknown',message:'mock lost'});await device.lost;
 assert.equal(e.running,false);assert.equal(errors.length,1);assert.equal(e.deviceLoss,errors[0]);assert.throws(()=>e.start(),/mock lost/);assert.throws(()=>new CooperativeWork(e).check(),/mock lost/);
 const a=e.dispose(),b=e.dispose();assert.equal(a,b);await a;assert.equal(device.destroyCount,1);assert.equal(unconfigured(),1);assert.equal(e.renderer.resources.bytes,0);
 const event=new Event('uncapturederror');event.error=Error('late error');device.dispatchEvent(event);assert.equal(errors.length,1);
});
test('intentional dispose suppresses loss notification; all cleanup attempts run even after failure',async()=>{
 const {e,device,unconfigured}=construct(),errors=[],failure=Error('streaming failure');e.onError=error=>errors.push(error);
 e.physics.streaming.disable=()=>{throw failure;};let finish; e.audio.dispose=()=>new Promise(resolve=>{finish=resolve;});
 const a=e.dispose();assert.equal(e.disposed,true);await Promise.resolve();assert.equal(typeof finish,'function');assert.equal(e.dispose(),a);assert.equal(device.destroyCount,0);finish();
 await assert.rejects(a,err=>err instanceof AggregateError&&err.errors.includes(failure));await device.lost;assert.equal(unconfigured(),1);assert.equal(device.destroyCount,1);assert.equal(errors.length,0);
});
test('xactoraengine.create destroys newly acquired device if constructor rejects invalid options',async()=>{
 const device=fakeDevice(),old=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{gpu:{requestAdapter:async()=>({features:new Set(),requestDevice:async()=>device})}}});
 try{await assert.rejects(xactoraengine.create(null,{originThreshold:1}),/Invalid origin threshold/);assert.equal(device.destroyCount,1);}
 finally{if(old)Object.defineProperty(globalThis,'navigator',old);else delete globalThis.navigator;}
});
test('a callback from a stopped loop cannot revive it or compete with a new start',async()=>{
 const {e}=construct(),oldRAF=globalThis.requestAnimationFrame,oldCancel=globalThis.cancelAnimationFrame,callbacks=[];
 globalThis.requestAnimationFrame=fn=>{callbacks.push(fn);return callbacks.length;};globalThis.cancelAnimationFrame=()=>{};
 try{e.start();const stale=callbacks[0];e.stop();e.start();assert.equal(callbacks.length,2);stale(0);assert.equal(callbacks.length,2);await e.dispose();assert.equal(e.running,false);callbacks[1](16);assert.equal(callbacks.length,2);}
 finally{globalThis.requestAnimationFrame=oldRAF;globalThis.cancelAnimationFrame=oldCancel;await e.dispose();}
});

test('ordered visibility is the core default and fast visibility requires explicit opt-out',async()=>{
 for(const [options,expected] of [[{},true],[{stableVisibility:true},true],[{stableVisibility:false},false]]){
  const {e}=construct(fakeDevice(),options);try{assert.equal(e.renderer.stableVisibility,expected);}finally{await e.dispose();}
 }
});

import {auditRuntimeSmoke} from '../editor/audits/frame-timing-audit.js';
test('integrated game fixture runs actual engine, scripts, character, hierarchy and pause/resume',async()=>{
 const {e}=construct(),oldRAF=globalThis.requestAnimationFrame,oldCancel=globalThis.cancelAnimationFrame;
 let now=0;globalThis.requestAnimationFrame=fn=>setImmediate(()=>fn(now+=1000/60));globalThis.cancelAnimationFrame=clearImmediate;
 e.renderer.createMesh=()=>({});e.renderer.createMaterial=()=>({});e.renderer.culling=false;e.renderer.render=()=>{};e.quality.enabled=false;
 try{const result=await auditRuntimeSmoke(e);assert.ok(result.frames>=60);assert.ok(result.fixedSteps>=69);assert.equal(result.calls.destroy,1);assert.equal(result.childDestroyed,true);console.log('RUNTIME_SMOKE_NODE',JSON.stringify(result));}
 finally{globalThis.requestAnimationFrame=oldRAF;globalThis.cancelAnimationFrame=oldCancel;await e.dispose();}
});

test('runtime smoke rejects hidden tab and cleans up an interrupted live phase',async()=>{
 const {e}=construct(),old=Object.getOwnPropertyDescriptor(globalThis,'document'),oldRAF=globalThis.requestAnimationFrame,oldCancel=globalThis.cancelAnimationFrame;
 const doc=new EventTarget();doc.hidden=true;Object.defineProperty(globalThis,'document',{configurable:true,value:doc});
 let now=0;globalThis.requestAnimationFrame=fn=>setImmediate(()=>fn(now+=1000/60));globalThis.cancelAnimationFrame=clearImmediate;
 const originalError=e.onError;
 e.renderer.createMesh=()=>({});e.renderer.createMaterial=()=>({});e.renderer.culling=false;e.renderer.render=()=>{};e.quality.enabled=false;
 try{
  await assert.rejects(auditRuntimeSmoke(e),/tab hidden before start/);
  doc.hidden=false;
  const promise=auditRuntimeSmoke(e);doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));
  await assert.rejects(promise,/interrupted: tab hidden; fixed=0\/30, frames=0/);
  assert.equal(e.running,false);assert.equal(e.frameSystems.size,0);assert.equal(e.onError,originalError);
 }finally{if(old)Object.defineProperty(globalThis,'document',old);else delete globalThis.document;globalThis.requestAnimationFrame=oldRAF;globalThis.cancelAnimationFrame=oldCancel;await e.dispose();}
});

test('runtime smoke surfaces engine errors immediately and restores handler',async()=>{
 const {e}=construct(),oldRAF=globalThis.requestAnimationFrame,oldCancel=globalThis.cancelAnimationFrame,errors=[];
 let now=0;globalThis.requestAnimationFrame=fn=>setImmediate(()=>fn(now+=1000/60));globalThis.cancelAnimationFrame=clearImmediate;
 const handler=error=>errors.push(error);e.onError=handler;
 e.renderer.createMesh=()=>({});e.renderer.createMaterial=()=>({});e.renderer.culling=false;e.renderer.render=()=>{throw Error('fixture render failure');};e.quality.enabled=false;
 try{await assert.rejects(auditRuntimeSmoke(e),/fixture render failure/);assert.equal(e.running,false);assert.equal(e.frameSystems.size,0);assert.equal(e.onError,handler);assert.equal(errors.length,1);}
 finally{globalThis.requestAnimationFrame=oldRAF;globalThis.cancelAnimationFrame=oldCancel;await e.dispose();}
});

test('engine disposal and device loss abort active GLB network requests',async()=>{
 const old=fetch;try{for(const loss of [false,true]){
  const {e,device}=construct();e.onError=()=>{};let signal;
  globalThis.fetch=(_,options)=>{signal=options.signal;return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));};
  const pending=e.loadGLB('slow.glb');assert.equal(e._activeGLBImports.size,1);
  const rejected=assert.rejects(pending,loss?/mock lost/:/disposed/);
  if(loss){device.lose({reason:'unknown',message:'mock lost'});await device.lost;}else await e.dispose();
  await rejected;assert.equal(signal.aborted,true);assert.equal(e._activeGLBImports.size,0);assert.equal(e.lastGLBImport.success,false);await e.dispose();
 }}finally{globalThis.fetch=old;}
});

test('engine input is lazy, cleared on stop and detached on disposal', async()=>{
 const {e}=construct();assert.equal(e._input,undefined);
 const canvas=new EventTarget();e.renderer.canvas=canvas;
 const input=e.input;assert.equal(e.input,input);
 const press=()=>canvas.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyW'}));
 press();assert.equal(input.isDown('KeyW'),true);e.stop();assert.equal(input.isDown('KeyW'),false);
 await e.dispose();press();assert.equal(input.isDown('KeyW'),false);assert.throws(()=>e.input,/disposed/);
});

test('editor simulation gate skips fixed physics and scripts while retaining presentation callbacks',async()=>{
 const {e}=construct(fakeDevice(),{simulationEnabled:false}),oldRAF=globalThis.requestAnimationFrame,oldCancel=globalThis.cancelAnimationFrame;
 const callbacks=[];globalThis.requestAnimationFrame=fn=>{callbacks.push(fn);return callbacks.length;};globalThis.cancelAnimationFrame=()=>{};
 let physics=0,fixed=0,updates=0,frames=0;e.physics.step=()=>physics++;e.fixedSystems.add(()=>fixed++);e.frameSystems.add(()=>frames++);e.scripts.step=()=>updates++;e.updateStreaming=()=>{};
 try{e.start();callbacks.shift()(0);callbacks.shift()(20);assert.equal(physics,0);assert.equal(fixed,0);assert.equal(updates,0);assert.ok(frames>=2);
 e.simulationEnabled=true;callbacks.shift()(40);assert.ok(physics>0);assert.equal(fixed,physics);assert.ok(updates>0);
 e.stop();const count=physics;callbacks.shift()(500);assert.equal(physics,count);
 e.start();callbacks.shift()(1000);assert.equal(physics,count);callbacks.shift()(1020);assert.ok(physics>count);
 }finally{globalThis.requestAnimationFrame=oldRAF;globalThis.cancelAnimationFrame=oldCancel;await e.dispose();}
});


test('engine samples opted-in player controls only during fixed simulation',async()=>{
 const {e}=construct(fakeDevice(),{simulationEnabled:false}),oldRAF=globalThis.requestAnimationFrame,oldCancel=globalThis.cancelAnimationFrame;
 const callbacks=[];globalThis.requestAnimationFrame=fn=>{callbacks.push(fn);return callbacks.length;};globalThis.cancelAnimationFrame=()=>{};
 const canvas=new EventTarget();e.renderer.canvas=canvas;e.updateStreaming=()=>{};
 const actor=e.createActant('Player');actor.addComponent('character',{playerInput:true,gravityScale:0});
 try{e.start();callbacks.shift()(0);callbacks.shift()(20);assert.equal(e._input,undefined);assert.equal(actor.transform.position[2],0);
 e.simulationEnabled=true;callbacks.shift()(40);assert.ok(e._input);canvas.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyW'}));callbacks.shift()(60);assert.ok(actor.transform.position[2]>0);
 const camera=e.createActant('Camera');camera.addComponent('camera',{target:[1,0,0]});e.camera=camera;e.quality.render=()=>{};
 actor.getComponent('character').cameraRelative=true;const x=actor.transform.position[0],previousZ=actor.transform.position[2];callbacks.shift()(80);assert.ok(actor.transform.position[0]>x);assert.equal(actor.transform.position[2],previousZ);
 e.stop();const z=actor.transform.position[2];e.start();callbacks.shift()(90); // stale callback ignored
 callbacks.shift()(100);callbacks.shift()(120);assert.equal(actor.transform.position[2],z);
 }finally{globalThis.requestAnimationFrame=oldRAF;globalThis.cancelAnimationFrame=oldCancel;await e.dispose();}
});

test('active gameplay camera follows after physics, never during edit or pause',async()=>{
 const {e}=construct(fakeDevice(),{simulationEnabled:false}),oldRAF=globalThis.requestAnimationFrame,oldCancel=globalThis.cancelAnimationFrame;
 const callbacks=[];globalThis.requestAnimationFrame=fn=>{callbacks.push(fn);return callbacks.length;};globalThis.cancelAnimationFrame=()=>{};
 e.renderer.canvas=new EventTarget();e.updateStreaming=()=>{};e.quality.render=()=>{};
 const player=e.createActant('Player');player.addComponent('character',{playerInput:true,cameraRelative:true,gravityScale:0});
 const camera=e.createActant('Follow');const c=camera.addComponent('camera',{followPlayer:true,followOffset:[-5,2,0]});e.camera=camera;
 const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`);
 try{e.start();callbacks.shift()(0);callbacks.shift()(20);assert.deepEqual(Array.from(camera.transform.position),[0,0,0]);assert.equal(c.target,undefined);
 e.stop();callbacks.length=0;e.simulationEnabled=true;e.start();close(camera.transform.position[0],-5);close(camera.transform.position[1],2.9);
 callbacks.shift()(40);e.input; e.renderer.canvas.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyW'}));callbacks.shift()(60);
 assert.ok(player.transform.position[0]>0);close(player.transform.position[2],0);close(camera.transform.position[0],player.transform.position[0]-5);close(c.target[0],player.transform.position[0]);
 e.stop();const p=Array.from(camera.transform.position);player.transform.setPosition(20,0,0);callbacks.shift()(80);assert.deepEqual(Array.from(camera.transform.position),p);
 }finally{globalThis.requestAnimationFrame=oldRAF;globalThis.cancelAnimationFrame=oldCancel;await e.dispose();}
});

test('independent camera controller runs after gameplay and pauses with engine, never drives AI target',async()=>{
 const {e}=construct(fakeDevice(),{simulationEnabled:false}),oldRAF=globalThis.requestAnimationFrame,oldCancel=globalThis.cancelAnimationFrame;
 const callbacks=[];globalThis.requestAnimationFrame=fn=>{callbacks.push(fn);return callbacks.length;};globalThis.cancelAnimationFrame=()=>{};
 e.renderer.canvas=new EventTarget();e.updateStreaming=()=>{};e.quality.render=()=>{};
 const target=e.createActant('AI target'),camera=e.createActant('Camera');target.addComponent('character',{gravityScale:0});
 camera.addComponent('camera');camera.addComponent('cameraController',{mode:'thirdPerson',target:target.guid});e.camera=camera;
 try{e.start();callbacks.shift()(0);callbacks.shift()(20);assert.deepEqual(Array.from(camera.transform.position),[0,0,0]);
 e.stop();callbacks.length=0;e.simulationEnabled=true;e.start();assert.deepEqual(Array.from(camera.transform.position),[0,2,-5]);
 e.physics.setCharacterMove(target,1,0);callbacks.shift()(40);callbacks.shift()(60);assert.ok(target.transform.position[0]>0);assert.ok(Math.abs(camera.transform.position[0]-target.transform.position[0])<1e-6);
 e.stop();const before=Array.from(camera.transform.position);target.transform.setPosition(5,0,0);callbacks.shift()(80);assert.deepEqual(Array.from(camera.transform.position),before);
 }finally{globalThis.requestAnimationFrame=oldRAF;globalThis.cancelAnimationFrame=oldCancel;await e.dispose();}
});

import {Engine as legacyEngine} from '../src/engine.js';
import {Renderer} from '../src/renderer/renderer.js';
test('canonical constructor, legacy alias and classic entry share one class',async()=>{
 assert.equal(xactoraengine.name,'xactoraengine');assert.equal(legacyEngine,xactoraengine);
 const previous=globalThis.xactoraengine,previousReady=globalThis.xactoraengineReady;
 try{
  assert.equal(globalThis.xactoraengine,previous);
  await import('../src/xactoraengine.global.js');const ready=globalThis.xactoraengineReady,api=await ready;
  assert.equal(api.xactoraengine,xactoraengine);assert.equal(globalThis.xactoraengine,xactoraengine);assert.equal(api.Engine,xactoraengine);
  await import('../src/xactoraengine.global.js?repeat');assert.equal(globalThis.xactoraengineReady,ready);
  const e=new globalThis.xactoraengine();assert.throws(()=>e.start(),/not initialized/);assert.throws(()=>e.input,/not initialized/);
  await e.dispose();await assert.rejects(e.init(null),/disposed/);
 }finally{if(previous===undefined)delete globalThis.xactoraengine;else globalThis.xactoraengine=previous;if(previousReady===undefined)delete globalThis.xactoraengineReady;else globalThis.xactoraengineReady=previousReady;}
});
test('new then init and static create use identical setup and dispose lifecycle',async()=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,'navigator'),ratio=Object.getOwnPropertyDescriptor(globalThis,'devicePixelRatio');
 const init=Renderer.prototype.init,quality=xactoraengine.prototype.setQuality;let devices=[],calls=[];
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{gpu:{getPreferredCanvasFormat:()=> 'rgba8unorm',requestAdapter:async()=>({features:new Set(),requestDevice:async()=>{const d=fakeDevice();devices.push(d);return d;}})}}});
 Object.defineProperty(globalThis,'devicePixelRatio',{configurable:true,value:1});
 Renderer.prototype.init=async function(){calls.push('renderer');};xactoraengine.prototype.setQuality=function(profile){calls.push(profile);};
 const canvas={getContext:()=>({configure(){},unconfigure(){}})};
 try{
  const e=new xactoraengine();const pending=e.init(canvas,{quality:'manual',simulationEnabled:false});
  assert.throws(()=>e.start(),/not initialized/);const duplicate=assert.rejects(e.init(canvas),/already initialized or initializing/);const earlyDispose=assert.rejects(e.dispose(),/Wait for engine initialization/);await Promise.all([duplicate,earlyDispose]);
  assert.equal(await pending,e);assert.equal(e.simulationEnabled,false);assert.equal(e.root,e.world.root);assert.equal(e.createActant('A').name,'A');await assert.rejects(e.init(canvas),/already initialized/);
  const other=await xactoraengine.create(canvas,{quality:'manual',simulationEnabled:false});assert.ok(other instanceof legacyEngine);assert.notEqual(other.world,e.world);assert.deepEqual(calls,['renderer','manual','renderer','manual']);
  await e.dispose();await other.dispose();assert.deepEqual(devices.map(d=>d.destroyCount),[1,1]);
  Renderer.prototype.init=async()=>{throw Error('injected init failure');};const failed=new xactoraengine();await assert.rejects(failed.init(canvas),/injected init failure/);assert.equal(failed.disposed,true);await failed.dispose();assert.equal(devices.at(-1).destroyCount,1);
 }finally{Renderer.prototype.init=init;xactoraengine.prototype.setQuality=quality;if(old)Object.defineProperty(globalThis,'navigator',old);else delete globalThis.navigator;if(ratio)Object.defineProperty(globalThis,'devicePixelRatio',ratio);else delete globalThis.devicePixelRatio;}
});

test('on-demand memory report separates CPU source and GPU logical counters',()=>{
 const engine={renderer:{textureManager:{report:()=>({sourceBytes:123,residentBytes:456,compactLevels:2})},resourcePolicy:{pendingImportBytes:7,pendingDecodedBytes:8},resources:{bytes:900,peak:1200}},staticStreaming:{sourceBytes:10},visualStreaming:{sourceBytes:11},audio:{activePCMBytes:12}};
 const report=xactoraengine.prototype.memoryReport.call(engine);assert.equal(report.heap,null);assert.equal(report.textureSourceBytes,123);assert.equal(report.textureGPUBytes,456);assert.equal(report.staticGeometrySourceBytes,10);assert.equal(report.terrainSourceBytes,11);assert.equal(report.audioPCMBytes,12);assert.equal(report.gpuTrackedBytes,900);assert.equal(report.gpuTrackedPeakBytes,1200);assert.equal(report.importSourcePendingBytes,7);assert.equal(report.importDecodedPendingBytes,8);
});

test('opt-in Engine worker scene automatically pumps controls, independent of GPU admission, and closes without a local Clock',async()=>{
 const {openTestWorker}=await import('./fixtures/simulation-worker-node.js');
 const {makeWorkerSessionScene}=await import('../editor/audits/worker-scene-fixture.js');
 const {auditWorkerSession}=await import('../editor/audits/worker-scene-audit.js');
 const {e}=construct(),oldRAF=globalThis.requestAnimationFrame,oldCancel=globalThis.cancelAnimationFrame,oldWorker=globalThis.Worker;
 globalThis.requestAnimationFrame=fn=>setTimeout(()=>fn(performance.now()),8);globalThis.cancelAnimationFrame=clearTimeout;
 const threads=[];
 globalThis.Worker=class{constructor(){const bridge=openTestWorker();threads.push(bridge.worker);return bridge.client.worker;}};
 const mesh={},material={},assets=new Map([['box',mesh],['mat',material]]);e.renderer.meshes.add(mesh);e.renderer.materials.add(material);
 e.renderer.render=()=>{e.renderer.renderSerial++;};e.quality.enabled=false;
 let pressed=false;const input={captureSimulationControls(){return {focused:true,character:{x:0,z:Number(pressed),jump:false},camera:{x:0,y:0,z:0,dx:0,dy:0,wheel:0,buttons:0,locked:false,fast:false}};},clear(){pressed=false;},dispose(){}};
 e._input=input;const errors=[];e.onError=error=>errors.push(error);
 try{
  const result=await auditWorkerSession(e,makeWorkerSessionScene(),assets,value=>{pressed=value;});
  assert.equal(result.passed,true);assert.equal(result.localClockUnchanged,true);assert.equal(result.graphicsSubmissionsDuringRejection,0);assert.ok(result.inputSamples>=3);assert.deepEqual(errors,[]);console.log('Engine worker runtime',JSON.stringify(result));
  const active=e.createActant('Local active');await assert.rejects(e.openWorkerScene(makeWorkerSessionScene(),{assets}),/no active local actants/);active.destroy();
  const unsupported=makeWorkerSessionScene();unsupported.entities['worker-npc'].components.audioSource={enabled:false};
  await assert.rejects(e.openWorkerScene(unsupported,{assets,remoteInput:true}),/unsupported headless component/);assert.equal(e.world.actants.size,1);assert.equal(e._workerSceneOpening,null);
 }finally{
  await e.dispose();await Promise.all(threads.map(worker=>worker.terminate()));globalThis.requestAnimationFrame=oldRAF;globalThis.cancelAnimationFrame=oldCancel;globalThis.Worker=oldWorker;
 }
});

test('worker scene initialization cancellation and engine disposal release projection and reject local restart until complete',async()=>{
 const {openTestWorker}=await import('./fixtures/simulation-worker-node.js');
 const {makeWorkerSessionScene}=await import('../editor/audits/worker-scene-fixture.js');
 const {e}=construct(),oldWorker=globalThis.Worker,threads=[];
 globalThis.Worker=class{constructor(){const bridge=openTestWorker();threads.push(bridge.worker);return bridge.client.worker;}};
 const mesh={},material={},assets=new Map([['box',mesh],['mat',material]]);e.renderer.meshes.add(mesh);e.renderer.materials.add(material);
 e.renderer.render=()=>{e.renderer.renderSerial++;};e.quality.enabled=false;
 try{
  const opening=e.openWorkerScene(makeWorkerSessionScene(),{assets,remoteInput:true});assert.throws(()=>e.start(),/Close worker scene/);e.stop();await assert.rejects(opening,/cancelled/);
  assert.equal(e.world.actants.size,1);assert.equal(e._workerSceneOpening,null);assert.equal(e.renderer.renderSerial,0);
  const second=e.openWorkerScene(makeWorkerSessionScene(),{assets,remoteInput:true});const disposing=e.dispose();await assert.rejects(second,/cancelled/);await disposing;
  assert.equal(e.world.actants.size,1);assert.equal(e._workerSceneOpening,null);assert.equal(e.renderer.renderSerial,0);
 }finally{await e.dispose();await Promise.all(threads.map(worker=>worker.terminate()));globalThis.Worker=oldWorker;}
});

// Use the real engine tick, admission and camera direction, not a simulated render loop.
import {flyDelta} from '../src/core/camera.js';
test('authoring camera CPU motion is independent of FPS, time scale and GPU admission',async()=>{
 const oldRAF=globalThis.requestAnimationFrame,oldCancel=globalThis.cancelAnimationFrame;
 try{
  for(const [fps,reject,scale] of [[60,false,1],[1,false,1],[.1,false,1],[60,true,1],[60,true,0]]){
   const {e}=construct(fakeDevice(),{simulationEnabled:false,fps,timeScale:scale});const callbacks=[];
   globalThis.requestAnimationFrame=fn=>{callbacks.push(fn);return callbacks.length;};globalThis.cancelAnimationFrame=()=>{};
   const camera=e.createActant('Editor view');camera.addComponent('camera');e.camera=camera;
   e.updateStreaming=()=>{};e.audio.update=()=>{};e.quality.render=()=>{};if(reject)e._gpuInFlight=e._gpuLimit;
   let ticks=0,frames=0,physics=0,scripts=0;
   e.unscaledSystems.add(real=>{ticks++;const d=flyDelta(0,0,{forward:1},6*Math.min(.05,real));camera.transform.setPosition(...Array.from(camera.transform.position,(v,i)=>v+d[i]));});
   e.frameSystems.add(()=>frames++);e.physics.step=()=>physics++;e.scripts.step=()=>scripts++;
   try{
    e.start();for(let i=0;i<=60;i++)callbacks.shift()(i*1000/60);
    assert.equal(ticks,60);assert.ok(Math.abs(camera.transform.position[2]-6)<1e-5);assert.equal(physics,0);assert.equal(scripts,0);
    if(reject)assert.equal(frames,0);else if(fps===.1)assert.equal(frames,1);else if(fps===1)assert.equal(frames,2);else assert.ok(frames>=60);
    e.stop();callbacks.shift()(10000);assert.equal(ticks,60);
    e.start();callbacks.shift()(20000);assert.equal(ticks,60);callbacks.shift()(20000+1000/60);assert.equal(ticks,61);
   }finally{await e.dispose();}
  }
 }finally{globalThis.requestAnimationFrame=oldRAF;globalThis.cancelAnimationFrame=oldCancel;}
});

test('packaged game with authored scripts and material manifest opens the real Worker session and uses the same lifecycle without advancing local Clock',async t=>{
 const {openTestWorker}=await import('./fixtures/simulation-worker-node.js');
 const {makeWorkerSessionScene}=await import('../editor/audits/worker-scene-fixture.js');
 const {openProjectGame}=await import('../src/assets/project-game.js');
 const {e}=construct(),oldWorker=globalThis.Worker,oldRAF=globalThis.requestAnimationFrame,oldCancel=globalThis.cancelAnimationFrame,oldFetch=globalThis.fetch,oldLocation=Object.getOwnPropertyDescriptor(globalThis,'location'),threads=[];
 Object.defineProperty(globalThis,'location',{configurable:true,value:new URL('https://game.invalid/')});
 const {pathToFileURL}=await import('node:url');
 globalThis.Worker=class{constructor(){const bridge=openTestWorker();threads.push(bridge.worker);const proxy=bridge.client.worker,post=proxy.postMessage;proxy.postMessage=(message,transfer)=>{if(message.moduleURL)message={...message,moduleURL:pathToFileURL(join(build.path,...new URL(message.moduleURL).pathname.split('/').filter(Boolean).map(decodeURIComponent))).href};post(message,transfer);};return proxy;}};
 globalThis.requestAnimationFrame=fn=>setTimeout(()=>fn(performance.now()),8);globalThis.cancelAnimationFrame=clearTimeout;
 const {EditorProjects}=await import('../tools/editor-projects.js'),{mkdtemp,readFile,writeFile,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path');
 const base=await mkdtemp(join(tmpdir(),'xe-worker-package-'));t.after(()=>rm(base,{recursive:true,force:true}));
 const service=new EditorProjects(base),scene=makeWorkerSessionScene();
 for(const node of Object.values(scene.entities))if(node.components.render)node.components.render.material='matte';
 const project=await service.run('create',{base,name:'Worker Game',document:scene}),call=(op,data)=>service.run(op,{project:project.path,...data});
 const material=await call('assetCreate',{kind:'material',name:'Shared'});
 const folder='Scripts #1';await call('assetCreate',{kind:'folder',name:folder});
 const logic=await call('assetCreate',{kind:'script',folder,name:'Motion'}),helper=await call('assetCreate',{kind:'script',folder,name:'Rates'});
 const authored='import { Script } from "xactora";\nimport { speed } from "./Rates.js";\nexport default class Motion extends Script {static updateHz=5;onUpdate(){this.actant.transform.moveAt(speed,0,0).rotateAt(0,1,0).scaleAt(0,.5,0);}}';
 const helperSource='// import { Script } from "xactora";\nexport const speed=2;';
 const scriptPath=join(project.path,'assets',folder,'Motion.js');await writeFile(scriptPath,authored);await writeFile(join(project.path,'assets',folder,'Rates.js'),helperSource);
 const probe='worker-script-probe';scene.entities[scene.root].children.push(probe);scene.entities[probe]={resource_id:probe,name:'Script probe',parent:scene.root,children:[],enabled:true,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],components:{render:{enabled:true,mesh:'box',material:material.id},script:{enabled:true,asset:logic.id}}};
 for(const node of Object.values(scene.entities))if(node.components.render)node.components.render.material=material.id;
 await call('sceneSave',{name:'Main.json',document:scene});
 for(const node of Object.values(scene.entities))if(node.components.render)node.components.render.material='matte';
 await call('sceneCreate',{name:'Second.json',document:scene});
 const source=join(project.path,'scenes','Main.json'),beforeBytes=await readFile(source);
 const build=await call('gameExport',{name:'Build',startScene:'Main.json',scenes:['Main.json','Second.json'],trustedScripts:true,settings:{execution:'worker',fps:60}});
 const packaged=join(build.path,'scenes','Main.json'),packagedBytes=await readFile(packaged);
 assert.ok(JSON.parse(packagedBytes).assets.some(a=>a.id===material.id));
 assert.equal(await readFile(scriptPath,'utf8'),authored);assert.match(await readFile(join(build.path,'assets',folder,'Motion.js'),'utf8'),/^import \{ Script \} from "\.\.\/\.\.\/src\/core\/scripts\.js";/);assert.equal(await readFile(join(build.path,'assets',folder,'Rates.js'),'utf8'),helperSource);
 globalThis.fetch=async url=>{try{return new Response(await readFile(join(build.path,...new URL(url).pathname.split('/').filter(Boolean).map(decodeURIComponent))));}catch{return new Response('',{status:404});}};
 e.renderer.createMesh=()=>{const mesh={};e.renderer.meshes.add(mesh);return mesh;};e.renderer.createMaterial=()=>{const material={};e.renderer.materials.add(material);return material;};e.renderer.render=()=>{e.renderer.renderSerial++;};e.quality.enabled=false;
 let pressed=false;e._input={setTouchControls(){},captureSimulationControls(){return {focused:true,character:{x:0,z:Number(pressed),jump:false},camera:{x:0,y:0,z:0,dx:0,dy:0,wheel:0,buttons:0,locked:false,fast:false}};},clear(){pressed=false;},dispose(){}};
 let game;
 try{
  await assert.rejects(openProjectGame({},'https://game.invalid/game.json',{createEngine:async()=>e}),/explicit trust/);
  game=await openProjectGame({},'https://game.invalid/game.json',{createEngine:async()=>e,allowProjectScripts:true});const first=e._workerScene,local=e.clock.fixedFrame;
  assert.ok(first);assert.equal(game.running,false);assert.equal(e.renderer.materials.size,2);assert.equal(Object.hasOwn(first.projection.simulationDocument,'assets'),false);
  const renders=[...e.world.actants.values()].map(a=>a.getComponent('render')).filter(Boolean);assert.equal(renders.length,4);assert.equal(new Set(renders.map(r=>r.material)).size,1);
  const before=first.timing.fixedFrame;
  for(let i=0;i<60;i++)await game.step();assert.equal(first.timing.fixedFrame,before+60);assert.equal(e.clock.fixedFrame,local);
  const matrix=e.world.guids.get(probe).transform.updateSimulation();
  assert.ok(Math.abs(matrix[12]-2)<1e-5,`script x ${matrix[12]}`);assert.ok(Math.abs(matrix[0]-Math.cos(1))<1e-5);assert.ok(Math.abs(matrix[5]-1.5)<1e-5);assert.equal(e.scripts.types.size,0);assert.equal(e.scripts.records.size,0);
  assert.equal(await readFile(scriptPath,'utf8'),authored);
  await game.play();assert.equal(game.running,true);pressed=true;await new Promise(r=>setTimeout(r,120));await game.pause();assert.equal(game.running,false);assert.ok(first.timing.fixedFrame>before+60);assert.equal(e.clock.fixedFrame,local);
  await game.load('Second.json');assert.ok(first.closed);assert.notEqual(e._workerScene,first);assert.equal(game.running,false);assert.equal(e.renderer.materials.size,1);
  await game.load('Main.json');assert.equal(e.renderer.materials.size,2);
  await game.dispose();assert.equal(e._workerScene,null);assert.equal(e.world.actants.size,1);assert.equal(e.disposed,true);assert.deepEqual(await readFile(source),beforeBytes);assert.deepEqual(await readFile(packaged),packagedBytes);
  // A missing bare specifier in a package must fail explicitly, not run a
  // second simulation or silently fall back to the main thread.
  await writeFile(join(build.path,'assets',folder,'Motion.js'),'import "missing-native-module";export default class Motion {}');
  const failed=construct().e;
  failed.renderer.createMesh=()=>{const mesh={};failed.renderer.meshes.add(mesh);return mesh;};failed.renderer.createMaterial=()=>{const material={};failed.renderer.materials.add(material);return material;};
  failed._input={setTouchControls(){},clear(){},dispose(){}};
  try{await assert.rejects(openProjectGame({},'https://game.invalid/game.json',{createEngine:async()=>failed,allowProjectScripts:true}),/missing-native-module/);assert.ok(!failed._workerScene);assert.equal(failed.world.actants.size,1);assert.equal(failed.disposed,true);assert.equal(await readFile(scriptPath,'utf8'),authored);}finally{await failed.dispose();}

 }finally{await game?.dispose().catch(()=>{});await e.dispose();await Promise.all(threads.map(w=>w.terminate()));globalThis.Worker=oldWorker;globalThis.requestAnimationFrame=oldRAF;globalThis.cancelAnimationFrame=oldCancel;globalThis.fetch=oldFetch;if(oldLocation)Object.defineProperty(globalThis,'location',oldLocation);else delete globalThis.location;}
});
