import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world.js';
import { Physics,CollisionFlags } from '../src/physics/physics.js';
import { SpatialGrid,bounds } from '../src/physics/spatial.js';
import { sweepCapsule } from '../src/physics/casts.js';
import { renderMobility,lodFlags } from '../src/renderer/mobility.js';
const near=(a,b,eps=.003)=>assert.ok(Math.abs(a-b)<eps,`${a} != ${b}`);
function setup(){const w=new World(),p=new Physics(w);const box=(pos,half,extra={})=>{const e=w.createActant();e.transform.setPosition(...pos);e.addComponent('collider',{type:'box',halfExtents:half,...extra});return e;};box([0,-.5,0],[100,.5,100]);return {w,p,box};}
function player(w,pos=[0,0,0],opts={}){const e=w.createActant();e.transform.setPosition(...pos);const c=e.addComponent('character',opts);return {e,c};}
function run(p,n=60){for(let i=0;i<n;i++)p.step(1/60);}
test('spatial grid deduplicates and keeps huge colliders in fallback',()=>{const g=new SpatialGrid(4,16),a={bounds:bounds([0,0,0],[2,2,2])},b={bounds:bounds([0,0,0],[100,100,100])};g.insert(a);g.insert(b);assert.equal(g.large.length,1);assert.equal([...g.query(bounds([0,0,0],[3,3,3]))].length,2);assert.equal([...g.query(bounds([90,0,0],[1,1,1]))].length,1);});
test('character grounds, moves and jumps at fixed timestep',()=>{const {w,p}=setup(),{e,c}=player(w);run(p,10);assert.ok(c.grounded);near(e.transform.position[1],.02);p.setCharacterMove(e,1,0);run(p,60);near(e.transform.position[0],4);p.jump(e);run(p,10);assert.ok(!c.grounded&&e.transform.position[1]>.5);run(p,90);assert.ok(c.grounded);});
test('character continuous wall collision and diagonal slide',()=>{const {w,p,box}=setup(),{e,c}=player(w,[0,0,0],{speed:100});box([2,2,0],[.05,2,100]);run(p,5);p.setCharacterMove(e,1,1);run(p,5);assert.ok(e.transform.position[0]<1.59);assert.ok(e.transform.position[2]>3);assert.ok(c.collisionFlags&CollisionFlags.SIDES);});
test('character climbs low step, but not tall wall',()=>{const {w,p,box}=setup(),{e,c}=player(w);box([2,.1,0],[.6,.1,3]);box([4,1,0],[.2,1,3]);run(p,4);p.setCharacterMove(e,1,0);run(p,30);assert.ok(e.transform.position[0]>1.5);near(e.transform.position[1],.22,.03);run(p,60);assert.ok(e.transform.position[0]<3.46);assert.ok(c.grounded);});
test('ceiling cancels upward movement',()=>{const {w,p,box}=setup(),{e,c}=player(w);box([0,2.3,0],[2,.1,2]);run(p,4);p.jump(e);run(p,6);assert.ok(e.transform.position[1]<.41);assert.ok(c.verticalVelocity<=0);});
test('swept rigid body cannot cross a thin static wall',()=>{const {w,p,box}=setup(),e=w.createActant();e.transform.setPosition(0,2,0);e.addComponent('collider',{type:'box'});e.addComponent('rigidbody',{type:'dynamic',gravityScale:0,velocity:[1000,0,0]});box([2,2,0],[.05,2,3]);p.step(1/60);near(e.transform.position[0],1.45);});
test('opt-in sleeping and wake on moving support',()=>{const {w,p}=setup(),e=w.createActant();e.transform.setPosition(0,.5,0);e.addComponent('collider',{type:'box'});const b=e.addComponent('rigidbody',{type:'dynamic',allowSleep:true});run(p,60);assert.ok(b.sleeping);w.query('collider').next().value.actant.transform.setPosition(0,-2,0);p.step(1/60);assert.ok(!b.sleeping&&e.transform.position[1]<.5);});
test('static trigger enter, stay and exit; does not obstruct',()=>{const {w,p,box}=setup(),{e}=player(w);const tr=box([1,1,0],[.2,1,1],{trigger:true});run(p,3);p.setCharacterMove(e,1,0);const types=new Set();for(let i=0;i<40;i++){p.step(1/60);for(const ev of p.triggerEvents)if(ev.trigger===tr)types.add(ev.type);}assert.deepEqual([...types],['enter','stay','exit']);assert.ok(e.transform.position[0]>2);});
test('sphere cast against box, excludes layer and supports initial overlap',()=>{const {p,box}=setup();const e=box([3,3,0],[.5,.5,.5],{layer:2});const hit=p.sphereCast([0,3,0],.25,[1,0,0],{maxDistance:5,layerMask:2});assert.equal(hit.actant,e);near(hit.distance,2.25);near(hit.point[0],2.5);assert.equal(p.sphereCast([0,3,0],.25,[1,0,0],{maxDistance:5,layerMask:1}),null);assert.equal(p.sphereCast([3,3,0],.25,[1,0,0],{maxDistance:5,layerMask:2}).distance,0);});
test('sphere sweep rounded corner does not treat bounding box as solid',()=>{const h=sweepCapsule([-2,1.4,1.4],.5,0,[4,0,0],{center:[0,0,0],half:[1,1,1]});assert.equal(h,null);});
test('index reuses unchanged static shapes and reacts to transform and disable',()=>{const {w,p,box}=setup();player(w);const e=box([3,2,0],[1,1,1]);p.step(1/60);assert.equal(p.stats.indexRebuilt,true);p.step(1/60);assert.equal(p.stats.indexRebuilt,false);e.transform.setPosition(5,2,0);p.step(1/60);assert.equal(p.stats.indexRebuilt,true);e.setEnabled(false);p.step(1/60);assert.equal(p.stats.staticColliders,1);});
test('character render is dynamic and retains LOD0 by default',()=>{const {w}=setup(),{e}=player(w),child=w.createActant();e.addChild(child);const r=child.addComponent('render');assert.equal(renderMobility(r),'dynamic');assert.equal(lodFlags(r),1);});
import { capsuleGeometry } from '../src/renderer/geometry.js';
import { auditPhysics } from '../editor/audits/physics-audit.js';
test('capsule mesh matches physical dimensions',()=>{const g=capsuleGeometry(.35,1.8);let lo=Infinity,hi=-Infinity;for(let i=0;i<g.vertices.length;i+=8){lo=Math.min(lo,g.vertices[i+1]);hi=Math.max(hi,g.vertices[i+1]);}near(lo,-.9);near(hi,.9);assert.ok(g.indices.every(i=>i<g.vertices.length/8));});
test('isolated CPU audit rejects remote colliders in narrow phase',()=>{const a=auditPhysics();assert.equal(a.staticColliders,1028);assert.ok(a.maxNarrowTestsPerTick<16);});
test('bounded queries use static spatial candidates and observe moved and dynamic colliders',()=>{const {w,p,box}=setup();for(let i=0;i<500;i++)box([100+i*4,3,100],[.5,.5,.5]);const e=box([3,3,0],[.5,.5,.5]);assert.equal(p.raycast([0,3,0],[1,0,0],{maxDistance:5}).actant,e);assert.equal(p.queryStats.staticCandidates,1);e.transform.setPosition(20,3,0);assert.equal(p.raycast([0,3,0],[1,0,0],{maxDistance:5}),null);const d=box([2,3,0],[.5,.5,.5]);d.addComponent('rigidbody',{type:'dynamic'});assert.equal(p.sphereCast([0,3,0],.25,[1,0,0],{maxDistance:5}).actant,d);assert.equal(p.queryStats.dynamicCandidates,1);});
test('public query does not consume sleeping body support invalidation',()=>{const {w,p}=setup(),e=w.createActant();e.transform.setPosition(0,.5,0);e.addComponent('collider',{type:'box'});const b=e.addComponent('rigidbody',{type:'dynamic',allowSleep:true});run(p,60);assert.ok(b.sleeping);w.query('collider').next().value.actant.transform.setPosition(0,-2,0);p.raycast([0,5,0],[0,-1,0],{maxDistance:10});p.step(1/60);assert.ok(!b.sleeping);});

test('rotating dynamic sphere remains supported across float32-rounded floor contacts',()=>{
    const {w,p}=setup(),e=w.createActant();e.transform.setPosition(0,3,-4);e.addComponent('collider',{type:'sphere'});e.addComponent('rigidbody',{type:'dynamic',angular:true,mass:2});p.applyAngularImpulse(e,[0,1,0]);run(p,120);near(e.transform.position[1],.5,1e-5);assert.ok(Math.abs(e.transform.rotation[1])>.01);
});


test('player controls are opt-in, sampled once per fixed step and use existing solver',()=>{
    const {w,p}=setup(),a=player(w,[0,0,0],{playerInput:true}),b=player(w,[0,0,3],{playerInput:true}),npc=player(w,[0,0,6]);
    run(p,10);let reads=0;const sample=()=>{reads++;return {x:1,z:1,jump:false};};
    for(let i=0;i<60;i++)p.step(1/60,sample);
    assert.equal(reads,60);near(Math.hypot(a.e.transform.position[0],a.e.transform.position[2]),4);near(b.e.transform.position[0],a.e.transform.position[0]);near(npc.e.transform.position[0],0);
    p.step(1/60,()=>({x:0,z:0,jump:true}));assert.ok(!a.c.grounded&&a.c.verticalVelocity>0);assert.ok(!b.c.grounded);assert.ok(npc.c.grounded);
    a.e.setEnabled(false);b.e.setEnabled(false);p.setCharacterMove(npc.e,1,0);p.step(1/60,sample);assert.equal(reads,60);assert.ok(npc.e.transform.position[0]>0);
});

test('relative and world players share one input and relative conversion per step',()=>{
    const {w,p}=setup(),a=player(w,[0,0,0],{playerInput:true,cameraRelative:true}),b=player(w,[0,0,3],{playerInput:true,cameraRelative:true}),manual=player(w,[0,0,6],{playerInput:true});
    run(p,10);let reads=0,maps=0;
    const sample=()=>{reads++;return {x:0,z:1,jump:false};},map=(x,z)=>{maps++;return {x:z,z:-x};};
    for(let i=0;i<30;i++)p.step(1/60,sample,map);
    assert.equal(reads,30);assert.equal(maps,30);near(a.e.transform.position[0],2);near(b.e.transform.position[0],2);near(manual.e.transform.position[2],8);
    a.e.setEnabled(false);b.e.setEnabled(false);p.step(1/60,sample,map);assert.equal(reads,31);assert.equal(maps,30);
});

test('bounded sphere casts reject distant dynamic shapes and filter before narrow phase',()=>{
 const {w,p,box}=setup();for(let i=0;i<500;i++)box([100+i*4,3,100],[.5,.5,.5]).addComponent('rigidbody',{type:'dynamic'});
 const excluded=box([1,3,0],[.2,.2,.2]),nearer=box([2,3,0],[.2,.2,.2]),farther=box([4,3,0],[.2,.2,.2]);nearer.addComponent('rigidbody',{type:'dynamic'});farther.addComponent('rigidbody',{type:'dynamic'});
 const options={maxDistance:5,filter:e=>e!==excluded};
 assert.equal(p.sphereCast([0,3,0],.2,[1,0,0],options).actant,nearer);assert.equal(p.queryStats.dynamicCandidates,2);
 assert.deepEqual(p.sphereCastAll([0,3,0],.2,[1,0,0],options).map(h=>h.actant),[nearer,farther]);
 nearer.transform.setPosition(100,3,0);assert.equal(p.sphereCast([0,3,0],.2,[1,0,0],options).actant,farther);assert.equal(p.queryStats.dynamicCandidates,1);
});

test('spatial grid uses bounded fallback for coordinates beyond safe cell indices',()=>{
    const grid=new SpatialGrid(4),far=2**56;
    const positive={bounds:bounds([far,0,0],[0,1,1])},negative={bounds:bounds([-far,0,0],[0,1,1])},local={bounds:bounds([0,0,0],[1,1,1])};
    grid.insert(positive);grid.insert(negative);grid.insert(local);
    assert.deepEqual(grid.large,[positive,negative]);
    assert.deepEqual([...grid.query(positive.bounds)],[positive]);
    assert.deepEqual([...grid.query(negative.bounds)],[negative]);
    assert.deepEqual([...grid.query(local.bounds)],[local]);
    grid.clear();assert.equal(grid.large.length,0);assert.equal(grid.entries.length,0);
});
test('scaled sphere and rotated box preserve public query dimensions',()=>{
    const {w,p}=setup();
    const sphere=w.createActant();sphere.transform.setPosition(4,3,0);sphere.transform.setScale(1,2,3);sphere.addComponent('collider',{type:'sphere',radius:.5});
    const box=w.createActant();box.transform.setPosition(10,3,0);box.transform.setScale(2,1,1);box.transform.setRotation(0,Math.PI/2,0);box.addComponent('collider',{type:'box',halfExtents:[1,.5,.5]});
    const hits=p.raycastAll([0,3,0],[1,0,0],{maxDistance:20});assert.deepEqual(hits.map(h=>h.actant),[sphere,box]);near(hits[0].distance,2.5);near(hits[1].distance,9.5);
});
