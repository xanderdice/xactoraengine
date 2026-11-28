import test from 'node:test';import assert from 'node:assert/strict';
import {Clock} from '../src/core/clock.js';import {xactoraengine} from '../src/engine.js';
import {World} from '../src/core/world.js';import {AnimationSystem} from '../src/animation/animator.js';
import {createSkeleton,createAnimationClip} from '../src/animation/pose.js';import {auditFrameTiming} from '../editor/audits/frame-timing-audit.js';
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
test('dropped 500ms frames advance directly to the expected skeletal pose at both 60 and 15 FPS',()=>{const a=auditFrameTiming();assert.equal(a.stall.presentations,3);assert.equal(a.stall.samples[1].time,.5);close(a.stall.samples[1].hand[1],1);assert.equal(a.stall.maxSteps,5);assert.equal(a.skippedFrames,58);});
test('irregular cadence does not double count scheduling remainder or lose time on FPS change',()=>{const c=new Clock({fps:30});let sum=0,last=0;for(const t of [0,17,38,59,87,101,126,148,171,189,222,251,300,400,1000]){if(t===101)c.setFPS(60);c.tick(t,()=>{},dt=>{sum+=dt;close(sum,(t-last+last)/1000);last=t;});}close(sum,1);});
test('pause/reset discards background elapsed and bounds variable gameplay delta',()=>{const c=new Clock({fps:0,maxSteps:3});let steps=0;const d=[];const tick=t=>c.tick(t,()=>steps++,(...a)=>d.push(a));tick(0);tick(1000);assert.equal(steps,3);assert.equal(d[1][0],1);assert.equal(d[1][2],.25);c.reset();tick(20000);assert.equal(d[2][0],0);tick(20016);close(d[3][0],.016);});
test('engine render loop routes real delta to animation and gameplay, with bounded fixed steps',()=>{const saved={raf:globalThis.requestAnimationFrame,caf:globalThis.cancelAnimationFrame};let next;globalThis.requestAnimationFrame=f=>{next=f;return 1;};globalThis.cancelAnimationFrame=()=>{};try{const e=Object.create(xactoraengine.prototype),w=new World(),anim=new AnimationSystem(w),actor=w.createEntity(),sk=createSkeleton([{}]),clip=createAnimationClip(sk,{duration:2,tracks:[{joint:0,path:'translation',times:[0,2],values:[0,0,0,2,0,0]}]});actor.addComponent('animator',{skeleton:sk,clip,updateHz:60});let fixed=0,game,real;Object.assign(e,{clock:new Clock(),animation:anim,quality:{enabled:false,resetSampling(){}},scripts:{run(){}},fixedSystems:new Set(),frameSystems:new Set([(dt,a,elapsed)=>{game=dt;real=elapsed;}]),physics:{step(){fixed++;}},visualStreaming:{uploadBytes:0,update(){}},staticStreaming:{update(){}},renderer:{culling:false},audio:{update(){}},camera:null,onError:e=>{throw e;}});e.start();next(0);next(1000);assert.equal(fixed,5);assert.equal(game,1);assert.equal(real,1);assert.equal(anim.getSampleTime(actor),1);close(anim.getPose(actor).model[12],1);e.stop();e.start();next(50000);assert.equal(anim.getSampleTime(actor),1);e.stop();}finally{globalThis.requestAnimationFrame=saved.raf;globalThis.cancelAnimationFrame=saved.caf;}});

test('60 Hz jitter does not skip refreshes or alter game time; 120 Hz still respects 30/60 caps',()=>{
 const c=new Clock({fps:60});let n=0,t=0,sum=0;const render=dt=>{n++;sum+=dt;};c.tick(0,()=>{},render);
 for(let i=0;i<600;i++){t+=(1000/60)+(i%2===0?-.9:.9);c.tick(t,()=>{},render);}
 assert.equal(n,601);assert.equal(c.pacingSkips,0);close(sum,10);assert.equal(c.fixedFrame,600);
 for(const fps of [30,60]){const high=new Clock({fps});for(let i=0;i<=120;i++)high.tick(i*1000/120,()=>{},()=>{});assert.equal(high.frame,fps+1);assert.equal(high.pacingSkips,120-fps);}
});
test('pacing retains early phase credit, does not catch up renders after stall, and distinguishes rAF gaps from cap skips',()=>{
 const c=new Clock({fps:60});const samples=[];const tick=t=>c.tick(t,()=>{},(dt,a,legacy,ctx)=>samples.push({...ctx}));
 tick(0);tick(15.8);tick(33.333333333);tick(40);tick(50);tick(100);
 assert.equal(samples.length,5);assert.equal(samples[3].rafCallbacks,2);assert.ok(samples[3].rafMaxGapMs<11);assert.equal(samples[4].rafCallbacks,1);close(samples[4].rafMaxGapMs,50);assert.equal(c.pacingSkips,1);
 c.rebase();tick(5000);assert.equal(samples.at(-1).rafCallbacks,1);assert.equal(samples.at(-1).rafMaxGapMs,0);
});

test('real engine loop suppresses authored physics and scripts in editing, enables both in Play',async()=>{
    const {Physics}=await import('../src/physics/physics.js');const w=new World(),scene=w.createEntity('Scene'),body=w.createEntity('Body');scene.addChild(body);body.transform.setPosition(0,3,0);body.addComponent('rigidbody',{type:'dynamic'});
    const raf=globalThis.requestAnimationFrame,caf=globalThis.cancelAnimationFrame;let next;globalThis.requestAnimationFrame=f=>{next=f;return 1;};globalThis.cancelAnimationFrame=()=>{};
    const engine=Object.create(xactoraengine.prototype);let scripts=0,fixed=0,frames=0;
    Object.assign(engine,{clock:new Clock(),animation:new AnimationSystem(w),quality:{enabled:false,resetSampling(){}},scripts:{run(){scripts++;}},fixedSystems:new Set([()=>fixed++]),frameSystems:new Set([()=>frames++]),physics:new Physics(w),visualStreaming:{uploadBytes:0,update(){}},staticStreaming:{update(){}},renderer:{culling:false},audio:{update(){}},camera:null,onError:e=>{throw e;},simulationEnabled:false});
    try{engine.start();next(0);next(100);assert.equal(body.transform.position[1],3);assert.equal(body.getComponent('rigidbody').velocity,undefined);assert.equal(scripts,0);assert.equal(fixed,0);assert.ok(frames>0);
        engine.simulationEnabled=true;next(200);assert.ok(body.transform.position[1]<3);assert.ok(scripts>0&&fixed>0);engine.stop();
    }finally{engine.stop();globalThis.requestAnimationFrame=raf;globalThis.cancelAnimationFrame=caf;}
});
