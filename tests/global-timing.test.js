import test from 'node:test';import assert from 'node:assert/strict';
import {Clock} from '../src/core/clock.js';import {World} from '../src/core/world.js';import {Physics} from '../src/physics/physics.js';
import {packMorph,packMorphSteps} from '../src/renderer/morph.js';import {CooperativeWork} from '../src/core/cooperative-work.js';
import {CAMERA_BYTES,CAMERA_TYPE} from '../src/renderer/fog.js';import {renderWGSL} from '../src/renderer/shaders.js';
const close=(a,b,eps=1e-8)=>assert.ok(Math.abs(a-b)<eps,`${a} != ${b}`);
test('fixed debt is recovered after transient stall using actual collision solver, without giant steps',()=>{
 const w=new World(),p=new Physics(w),body=w.createEntity();body.transform.setPosition(0,2,0);body.addComponent('collider',{type:'box'});body.addComponent('rigidbody',{type:'dynamic',gravityScale:0,velocity:[2,0,0]});
 const c=new Clock({fps:60});let visual=0;
 const tick=t=>c.tick(t,(dt,ctx)=>{close(dt,1/60);assert.equal(ctx.isFixed,true);p.step(dt);},(dt,alpha,legacy,ctx)=>{visual+=2*dt;assert.ok(alpha>=0&&alpha<=1);close(ctx.time,visual/2);});
 tick(0);tick(500);assert.equal(c.lastSteps,5);assert.ok(c.acc>.4);close(visual,1);assert.ok(body.transform.position[0]<1);
 for(let i=31;i<=60;i++)tick(i*1000/60);
 close(c.fixedTime,1);close(c.acc,0);close(c.droppedTime,0);close(body.transform.position[0],2,1e-4);close(visual,2);
});
test('CPU catch-up gate leaves bounded debt, reports overflow and never changes fixed delta',()=>{
 const c=new Clock({maxSteps:5,maxDebt:.5});let n=0;const fixed=dt=>{close(dt,1/60);n++;};c.tick(0,fixed,()=>{});c.tick(2000,fixed,()=>{},{canStep:()=>false});assert.equal(n,1);assert.equal(c.budgetLimitedTicks,1);close(c.droppedTime,1.5);close(c.time,c.fixedTime+c.acc+c.droppedTime);assert.ok(c.acc<=.5);
});
test('time scale and rebase preserve the game clock across pause and background',()=>{
 const c=new Clock({fps:0});const f=()=>{};let d;const tick=t=>c.tick(t,f,(dt,a,l,ctx)=>{d={...ctx};});tick(0);tick(100);c.setTimeScale(.5);tick(200);close(d.time,.15);close(d.unscaledTime,.2);close(d.deltaTime,.05);c.setTimeScale(0);const steps=c.fixedFrame;tick(300);close(d.time,.15);assert.equal(c.fixedFrame,steps);c.rebase();tick(9000);close(d.time,.15);close(d.deltaTime,0);c.setTimeScale(1);tick(9100);close(d.time,.25);close(d.unscaledTime,.4);});
test('custom materials share camera time uniform without extra binding',()=>{assert.equal(CAMERA_BYTES,2384);assert.match(CAMERA_TYPE,/timing:vec4f/);assert.match(renderWGSL,/timing:vec4f/);});
test('cooperative morph packing matches original CSR ordering and validates malformed data',async()=>{
 const n=8193,targets=Array.from({length:3},(_,t)=>({position:Float32Array.from({length:n*3},(_,i)=>i%17===t?.25:0),normal:Float32Array.from({length:n*3},(_,i)=>i%31===t?.1:0)}));
 let now=0;const work=new CooperativeWork({running:true,clock:{fps:60}},{now:()=>now+=.5,yieldTask:async()=>{}});const result=await work.iterate('morphPack',packMorphSteps(n,targets));assert.deepEqual(result,packMorph(n,targets));assert.ok(work.yields>0);assert.ok(result.entries>0);targets[0].position[1]=NaN;assert.throws(()=>packMorph(n,targets),/Invalid morph/);
});
