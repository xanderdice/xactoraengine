import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world.js';
import { Physics } from '../src/physics/physics.js';
import { primitiveContact } from '../src/physics/dynamic-solver.js';
import { vectorLength } from '../src/core/math.js';
const near=(a,b,e=.02)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);
function setup(){const w=new World(),p=new Physics(w);function body(pos,opts={},collider={}){const e=w.createActant();e.transform.setPosition(...pos);e.addComponent('collider',{type:'box',...collider});const rb=e.addComponent('rigidbody',{type:'dynamic',gravityScale:0,...opts});return {e,rb};}return {w,p,body};}
test('equal masses exchange velocities with elastic contact',()=>{const {p,body}=setup(),a=body([-.55,0,0],{velocity:[3,0,0],restitution:1}),b=body([.55,0,0],{velocity:[-3,0,0],restitution:1});for(let i=0;i<3;i++)p.step(1/60);near(a.rb.velocity[0],-3);near(b.rb.velocity[0],3);});
test('unequal masses preserve linear momentum and inelastic contact shares velocity',()=>{const {p,body}=setup(),a=body([-.51,0,0],{velocity:[3,0,0],mass:2}),b=body([.51,0,0],{velocity:[0,0,0],mass:1});p.step(1/60);near(a.rb.velocity[0],2);near(b.rb.velocity[0],2);near(a.rb.velocity[0]*2+b.rb.velocity[0],6);});
test('sphere contacts do not use bounding-box corners',()=>{const a={center:[1.4,1.4,0],half:[.5,.5,.5],radius:.5},b={center:[0,0,0],half:[1,1,1]};assert.equal(primitiveContact(a,b),null);a.center=[1.2,1.2,0];assert.ok(primitiveContact(a,b).depth>0);});
test('dynamic masks and triggers exclude solid impulses',()=>{const {p,body}=setup(),a=body([-.51,0,0],{velocity:[3,0,0]},{mask:2}),b=body([.51,0,0],{velocity:[0,0,0]},{layer:1});p.step(1/60);near(a.rb.velocity[0],3);assert.equal(p.stats.dynamicPairs,0);b.e.updateComponent('collider',{layer:2,trigger:true});p.step(1/60);near(a.rb.velocity[0],3);assert.equal(p.stats.dynamicPairs,0);});
test('solver stacks boxes above static floor without sinking through it',()=>{const {w,p,body}=setup();const floor=w.createActant();floor.transform.setPosition(0,-.5,0);floor.addComponent('collider',{halfExtents:[10,.5,10]});const a=body([0,.5,0],{gravityScale:1}),b=body([0,2,0],{gravityScale:1});for(let i=0;i<240;i++)p.step(1/60);near(a.e.transform.position[1],.5);near(b.e.transform.position[1],1.5);});
test('sparse dynamic broadphase avoids all-pairs tests',()=>{const {p,body}=setup();for(let i=0;i<100;i++)body([i*8,0,0]);p.step(1/60);assert.equal(p.stats.dynamicCandidateTests,0);assert.equal(p.stats.dynamicIterations,0);});
test('friction reduces tangential relative velocity',()=>{const {p,body}=setup(),a=body([-.51,0,0],{velocity:[3,1,0],friction:1}),b=body([.51,0,0],{velocity:[0,0,0],friction:1});p.step(1/60);near(a.rb.velocity[1],b.rb.velocity[1]);});
test('sleeping body is woken by dynamic collision',()=>{const {p,body}=setup(),a=body([-.51,0,0],{velocity:[3,0,0]}),b=body([.51,0,0],{velocity:[0,0,0],allowSleep:true});b.rb.sleeping=true;b.rb.sleepPosition=[...b.e.transform.position];p.refreshIndex();p.lastStepIndexGeneration=p.indexGeneration;p.step(1/60);assert.equal(b.rb.sleeping,false);assert.ok(b.rb.velocity[0]>0);});
import {auditDynamics} from '../editor/public/audits/dynamic-audit.js';
test('dynamic audit exercises isolated stacks and sparse broadphase',()=>{const a=auditDynamics();assert.equal(a.stackBodies,24);assert.ok(a.maxHeightError<.08);assert.ok(a.maxCandidates<a.allPossiblePairs);assert.deepEqual(a.elastic,[-3,3]);});

test('fixed-step scratch reuses body and contact records without retaining destroyed actants or mutating published results',()=>{
    const {w,p,body}=setup(),a=body([0,0,0],{velocity:[1,0,.3]},{type:'sphere'}),b=body([.85,0,0],{velocity:[-1,0,-.3]});
    const trigger=w.createActant();trigger.addComponent('collider',{trigger:true,halfExtents:[3,3,3]});
    p.step(1/60);assert.equal(p.stats.dynamicPairs,1);
    const entry=p.entryPool[0],pair=p.solver.pairs[0],oldEvents=p.triggerEvents,oldEvent=oldEvents[0],oldStats=p.stats;
    assert.ok(oldEvent);a.e.transform.setPosition(0,0,0);b.e.transform.setPosition(.85,0,0);a.rb.velocity=[1,0,.3];b.rb.velocity=[-1,0,-.3];p.step(1/60);
    assert.equal(p.entryPool[0],entry);assert.equal(p.solver.pairs[0],pair);assert.notEqual(p.stats,oldStats);assert.notEqual(p.triggerEvents,oldEvents);assert.equal(oldEvent.type,'enter');
    assert.ok(p.entryPool.every(e=>e.c===null&&e.rb===null&&e.s===null));assert.ok(p.solver.pairs.every(e=>e.a===null&&e.b===null));
    assert.equal(p.candidateScratch.size,0);assert.equal(p.solver.candidates.size,0);assert.ok(p.solver.grid.freeCells.every(c=>c.length===0));
    a.e.destroy();b.e.destroy();trigger.destroy();p.releaseDestroyed();p.step(1/60);assert.equal(p.entryPool.length,0);assert.equal(p.solver.pairs.length,0);assert.equal(p.solver.grid.freeCells.length,0);
});

test('incremental broadphase reuses complete ordered contacts but rechecks filters and moved bounds',()=>{
 const {p,body}=setup(),a=body([.5,0,0]),b=body([1.5,0,0]);p.profileSteps=true;
 p.step(1/60);assert.equal(p.stats.dynamicContacts,1);const storage=p.solver.grid.orderedRanges;
 p.step(1/60);assert.equal(p.stats.phases.reusedBroadPhase,1);assert.equal(p.stats.phases.reusedPairs,1);assert.equal(p.solver.grid.orderedRanges,storage);
 b.e.getComponent('collider').mask=0;p.step(1/60);assert.equal(p.stats.dynamicContacts,0);assert.equal(p.stats.phases.reusedBroadPhase,1);
 b.e.getComponent('collider').mask=0xffffffff;p.step(1/60);assert.equal(p.stats.dynamicContacts,1);assert.equal(p.stats.phases.reusedBroadPhase,0);
 b.e.transform.setPosition(2.5,0,0);p.step(1/60);assert.equal(p.stats.dynamicContacts,0);p.step(1/60);assert.equal(p.stats.phases.reusedBroadPhase,1);
 b.e.transform.setPosition(1.25,0,0);p.step(1/60);assert.equal(p.stats.dynamicContacts,1);assert.equal(p.stats.phases.reusedBroadPhase,0);
 assert.ok(p.solver.grid.entries.every(e=>e.c===null&&e.rb===null&&e.s===null));
 a.e.destroy();b.e.destroy();p.releaseDestroyed();p.step(1/60);assert.equal(p.solver.grid.entries.length,0);assert.equal(p.solver.grid.orderedRanges,null);
});

test('coarse profile preserves solver counters and omits per-body timestamps',()=>{
    const {p,body}=setup();body([0,0,0]);body([1,0,0]);
    p.profileSteps='coarse';p.step(1/60);
    assert.equal(p.stats.dynamicContacts,1);
    assert.ok(Number.isFinite(p.stats.phases.integrateMs));
    assert.equal(Object.hasOwn(p.stats.phases,'integrateSetupMs'),false);
    p.profileSteps=true;p.step(1/60);
    assert.ok(Number.isFinite(p.stats.phases.integrateSetupMs));
    assert.equal(p.stats.phases.reusedBroadPhase,1);
    p.profileSteps=false;p.step(1/60);assert.equal(p.stats.phases,undefined);
});


test('shared norm preserves native hypot for zero, axis-aligned and arbitrary vectors',()=>{
    for(const v of [[0,0,0],[-0,0,-0],[0,-.125,0],[1e-300,0,0],[0,0,1e300],[3,4,5],[NaN,0,0],[NaN,Infinity,0],[1,2,3,4],new Float32Array([0,-2,0])])assert.equal(vectorLength(v),Math.hypot(...v));
});
