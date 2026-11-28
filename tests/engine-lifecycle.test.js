import test from 'node:test';
import assert from 'node:assert/strict';
import {Engine} from '../src/engine.js';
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
 try{return {e:new Engine(canvas,{device,adapter:{}},options),device,unconfigured:()=>unconfigured};}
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
test('Engine.create destroys newly acquired device if constructor rejects invalid options',async()=>{
 const device=fakeDevice(),old=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{gpu:{requestAdapter:async()=>({features:new Set(),requestDevice:async()=>device})}}});
 try{await assert.rejects(Engine.create(null,{originThreshold:1}),/Invalid origin threshold/);assert.equal(device.destroyCount,1);}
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

import {auditRuntimeSmoke} from '../examples/frame-timing-audit.js';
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
 let physics=0,fixed=0,updates=0,frames=0;e.physics.step=()=>physics++;e.fixedSystems.add(()=>fixed++);e.frameSystems.add(()=>frames++);e.scripts.run=()=>updates++;e.updateStreaming=()=>{};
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
 const actor=e.createEntity('Player');actor.addComponent('character',{playerInput:true,gravityScale:0});
 try{e.start();callbacks.shift()(0);callbacks.shift()(20);assert.equal(e._input,undefined);assert.equal(actor.transform.position[2],0);
 e.simulationEnabled=true;callbacks.shift()(40);assert.ok(e._input);canvas.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyW'}));callbacks.shift()(60);assert.ok(actor.transform.position[2]>0);
 const camera=e.createEntity('Camera');camera.addComponent('camera',{target:[1,0,0]});e.camera=camera;e.quality.render=()=>{};
 actor.getComponent('character').cameraRelative=true;const x=actor.transform.position[0],previousZ=actor.transform.position[2];callbacks.shift()(80);assert.ok(actor.transform.position[0]>x);assert.equal(actor.transform.position[2],previousZ);
 e.stop();const z=actor.transform.position[2];e.start();callbacks.shift()(90); // stale callback ignored
 callbacks.shift()(100);callbacks.shift()(120);assert.equal(actor.transform.position[2],z);
 }finally{globalThis.requestAnimationFrame=oldRAF;globalThis.cancelAnimationFrame=oldCancel;await e.dispose();}
});

test('active gameplay camera follows after physics, never during edit or pause',async()=>{
 const {e}=construct(fakeDevice(),{simulationEnabled:false}),oldRAF=globalThis.requestAnimationFrame,oldCancel=globalThis.cancelAnimationFrame;
 const callbacks=[];globalThis.requestAnimationFrame=fn=>{callbacks.push(fn);return callbacks.length;};globalThis.cancelAnimationFrame=()=>{};
 e.renderer.canvas=new EventTarget();e.updateStreaming=()=>{};e.quality.render=()=>{};
 const player=e.createEntity('Player');player.addComponent('character',{playerInput:true,cameraRelative:true,gravityScale:0});
 const camera=e.createEntity('Follow');const c=camera.addComponent('camera',{followPlayer:true,followOffset:[-5,2,0]});e.camera=camera;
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
 const target=e.createEntity('AI target'),camera=e.createEntity('Camera');target.addComponent('character',{gravityScale:0});
 camera.addComponent('camera');camera.addComponent('cameraController',{mode:'thirdPerson',target:target.guid});e.camera=camera;
 try{e.start();callbacks.shift()(0);callbacks.shift()(20);assert.deepEqual(Array.from(camera.transform.position),[0,0,0]);
 e.stop();callbacks.length=0;e.simulationEnabled=true;e.start();assert.deepEqual(Array.from(camera.transform.position),[0,2,-5]);
 e.physics.setCharacterMove(target,1,0);callbacks.shift()(40);callbacks.shift()(60);assert.ok(target.transform.position[0]>0);assert.ok(Math.abs(camera.transform.position[0]-target.transform.position[0])<1e-6);
 e.stop();const before=Array.from(camera.transform.position);target.transform.setPosition(5,0,0);callbacks.shift()(80);assert.deepEqual(Array.from(camera.transform.position),before);
 }finally{globalThis.requestAnimationFrame=oldRAF;globalThis.cancelAnimationFrame=oldCancel;await e.dispose();}
});
