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
import { auditPhysics } from '../editor/public/audits/physics-audit.js';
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

test('empty and large-only grid queries preserve scratch, fallback and refill semantics',()=>{
    const grid=new SpatialGrid(4,16),scratch=new Set(['stale']);
    const local={bounds:bounds([0,0,0],[1,1,1])},large={bounds:bounds([0,0,0],[100,100,100])};
    assert.equal(grid.query(local.bounds,scratch),scratch);assert.equal(scratch.size,0);
    assert.ok(grid.query(local.bounds) instanceof Set);assert.deepEqual(grid.query(large.bounds),[]);
    grid.insert(large);assert.equal(grid.cells.size,0);
    assert.deepEqual([...grid.query(local.bounds,scratch)],[large]);
    assert.deepEqual([...grid.query(bounds([200,0,0],[1,1,1]),scratch)],[]);
    grid.insert(local);assert.deepEqual([...grid.query(local.bounds,scratch)],[large,local]);
    assert.deepEqual([...grid.query(large.bounds,scratch)],[large,local]);
    grid.clear(true);assert.equal(grid.query(local.bounds,scratch),scratch);assert.equal(scratch.size,0);
    grid.insert(local);assert.deepEqual([...grid.query(local.bounds,scratch)],[local]);
});

test('packed grid keys do not alias at either boundary, and preserve query order',()=>{
    const grid=new SpatialGrid(1,16),positions=[[-65536,65535,-65536],[65535,-65536,65535],[65536,-65536,65535],[-65537,65535,-65536],[0,0,0],[131072,0,0]];
    const entries=positions.map(p=>({bounds:bounds(p,[0,0,0])}));for(const e of entries)grid.insert(e);
    for(const e of entries)assert.deepEqual([...grid.query(e.bounds)],[e]);
    assert.deepEqual([...grid.query(bounds([0,0,0],[200000,200000,200000]))],entries);
    grid.clear(true);for(const e of entries.slice().reverse())grid.insert(e);assert.deepEqual([...grid.query(bounds([0,0,0],[200000,200000,200000]))],entries.slice().reverse());
});
test('nearest ray matches ordered hit ties and dynamic query records survive nested refresh',()=>{
    const {w,p}=setup();const a=w.createActant(),b=w.createActant();for(const e of [a,b]){e.transform.setPosition(2,2,0);e.addComponent('collider',{type:'box'});e.addComponent('rigidbody',{type:'dynamic'});}
    const opts={maxDistance:5},ray=()=>p.raycast([0,2,0],[1,0,0],opts);assert.equal(ray().actant,a);assert.equal(p.raycastAll([0,2,0],[1,0,0],opts)[1].actant,b);
    const it=p.queryShapes(bounds([2,2,0],[1,1,1]));const first=it.next().value;assert.equal(first.c.actant,a);b.transform.setPosition(4,2,0);assert.equal(ray().actant,a);assert.deepEqual(first.s.center,[2,2,0]);it.return();
    a.setEnabled(false);assert.equal(ray().actant,b);b.setEnabled(false);assert.equal(ray(),null);
});

test('bounded dynamic ray index observes motion, edits, ties and destruction',()=>{
 const {w,p,box}=setup(),parent=w.createActant();const a=box([2,3,0],[.5,.5,.5]),b=box([2,3,0],[.5,.5,.5]);
 for(const e of [a,b])e.addComponent('rigidbody',{type:'dynamic'});parent.addChild(a);
 const ray=()=>p.raycast([0,3,0],[1,0,0],{maxDistance:5});
 assert.equal(ray().actant,a);assert.equal(ray().actant,a);
 parent.transform.setPosition(20,0,0);assert.equal(ray().actant,b);
 b.getComponent('collider').halfExtents[0]=1;near(ray().distance,1);
 b.destroy();assert.equal(ray(),null);parent.transform.setPosition(0,0,0);assert.equal(ray().actant,a);
 a.destroy();assert.equal(ray(),null);assert.equal(p.rayRoster.length,0);
});

test('ordered grid updates and large fallback match fresh insertion order',()=>{
 const grid=new SpatialGrid(4,16),entries=[0,1,2,3].map((index)=>({index,bounds:bounds([index*2,1,0],[.5,.5,.5])}));
 const compare=()=>{const fresh=new SpatialGrid(4,16);for(const e of entries)fresh.insert(e);for(const q of [bounds([0,0,0],[20,20,20]),bounds([4,1,0],[4,2,2]),bounds([2,1,0],[1,1,1])])assert.deepEqual([...grid.query(q)].map(e=>e.index),[...fresh.query(q)].map(e=>e.index));};
 assert.equal(grid.syncOrdered(entries),4);compare();assert.equal(grid.syncOrdered(entries),0);
 entries[1].bounds=bounds([6,1,0],[.5,.5,.5]);assert.equal(grid.syncOrdered(entries),1);compare();
 entries[2]={index:2,bounds:bounds([0,0,0],[100,100,100])};assert.equal(grid.syncOrdered(entries),1);compare();
 entries[2].bounds=bounds([3,1,0],[.5,.5,.5]);assert.equal(grid.syncOrdered(entries),1);compare();
 entries.reverse().forEach((e,i)=>e.index=i);grid.syncOrdered(entries);compare();assert.equal(grid.orderedRanges.byteLength,4*7*8);
});
test('bounded ray index replaces only edited records across simulation steps',()=>{
 const {w,p,box}=setup(),a=box([2,3,0],[.5,.5,.5]),b=box([8,3,0],[.5,.5,.5]);for(const e of [a,b])e.addComponent('rigidbody',{type:'dynamic',gravityScale:0});
 const ray=()=>p.raycast([0,3,0],[1,0,0],{maxDistance:20});assert.equal(ray().actant,a);
 const first=p.rayRoster[0].parts[0],second=p.rayRoster[1].parts[0],storage=p.rayGrid.orderedRanges;
 a.transform.setPosition(12,3,0);p.step(1/60);assert.equal(ray().actant,b);assert.equal(p.rayRoster[1].parts[0],second);assert.equal(p.rayGrid.orderedRanges,storage);assert.deepEqual(first.s.center,[2,3,0]);
 a.destroy();b.destroy();p.releaseDestroyed();assert.equal(p.rayGrid.entries.length,0);assert.equal(p.rayGrid.orderedRanges,null);
});

test('single primitive static sweep matches multi-candidate path and respects masks, triggers and typed velocity',()=>{
    const fixture=extra=>{
        const {w,p,box}=setup(),floor=w.query('collider').next().value;
        if(extra)box([1000,1000,1000],[1,1,1]);
        const a=w.createActant();a.transform.setPosition(0,2,0);a.addComponent('collider',{type:'box',layer:2});
        const rb=a.addComponent('rigidbody',{type:'dynamic',velocity:new Float32Array([.7,-2,.3]),restitution:.2,allowSleep:false});
        return {p,a,rb,floor};
    };
    const a=fixture(false),b=fixture(true);
    for(let i=0;i<180;i++){
        for(const f of [a,b]){
            if(i===60)f.floor.trigger=true;if(i===70)f.floor.trigger=false;
            if(i===90)f.floor.mask=1;if(i===100)f.floor.mask=0xffffffff;
            if(i===120)f.a.transform.setPosition(0,2,0);
            f.p.step(1/60);
        }
        assert.deepEqual(a.a.transform.position,b.a.transform.position);
        assert.deepEqual(a.rb.velocity,b.rb.velocity);
        assert.equal(a.p.stats.narrowTests,b.p.stats.narrowTests);
        assert.deepEqual(a.p.triggerEvents.map(e=>e.type),b.p.triggerEvents.map(e=>e.type));
    }
});

// A nearer later candidate must replace the scratch hit, while a subsequent
// farther or equal-distance hit must not overwrite it.
test('unified static sweep retains the closest scratch hit and original tie order',()=>{
 const {w,p,box}=setup();box([5,3,0],[.5,1,1]);box([2,3,0],[.5,1,1]);box([7,3,0],[.5,1,1]);box([2,3,0],[.5,1,1]);
 const e=w.createActant();e.transform.setPosition(0,3,0);e.addComponent('collider',{type:'box'});e.addComponent('rigidbody',{type:'dynamic',gravityScale:0,velocity:[600,0,0]});
 p.step(1/60);near(e.transform.position[0],1);
});

test('resident singleton borrowing preserves query result contract and scratch ownership',()=>{
    const grid=new SpatialGrid(),scratch=new Set(),entry={index:0,bounds:bounds([0,0,0],[1,1,1])};
    grid.insert(entry);
    assert.equal(grid.query(entry.bounds,scratch,-1,true),grid.entries);
    assert.equal(scratch.size,0);
    assert.equal(grid.query(entry.bounds,scratch),scratch);
    assert.deepEqual([...scratch],[entry]);
    assert.equal(grid.query(entry.bounds,scratch,0,true),scratch);
    assert.equal(scratch.size,0);
    assert.equal(grid.query(bounds([4,4,4],[.5,.5,.5]),scratch,-1,true),scratch);
    assert.equal(grid.entries.length,1);
});

test('refresh preserves the unchanged dynamic roster and replaces it for mutable membership edits',()=>{
    const {p,box}=setup(),actors=[1,2,3,4].map(x=>box([x,3,0],[.25,.25,.25]));
    const rbs=actors.map(a=>a.addComponent('rigidbody',{type:'dynamic',gravityScale:0}));
    const colliders=actors.map(a=>a.getComponent('collider'));
    p.refreshIndex();const roster=p.dynamicQueryColliders;assert.deepEqual(roster,colliders);
    p.refreshIndex();assert.equal(p.dynamicQueryColliders,roster);
    rbs[2].type='static';p.refreshIndex();assert.deepEqual(p.dynamicQueryColliders,[colliders[0],colliders[1],colliders[3]]);assert.deepEqual(roster,colliders);
    rbs[2].type='dynamic';p.refreshIndex();assert.deepEqual(p.dynamicQueryColliders,colliders);
    colliders[3].enabled=false;p.refreshIndex();assert.deepEqual(p.dynamicQueryColliders,colliders.slice(0,3));
    colliders[3].enabled=true;p.refreshIndex();assert.deepEqual(p.dynamicQueryColliders,colliders);
});


test('synchronized broad phase reuses ordered ranges without changing candidate order',()=>{
    const grid=new SpatialGrid(4,16),scratch=new Set();
    const entries=[0,1,2,3].map(index=>({index,bounds:bounds([index,0,0],[.75,.75,.75])}));
    for(let step=0;step<5;step++){
        entries[1].bounds=bounds([step*3,0,0],[.75,.75,.75]);
        entries[2].bounds=bounds([0,0,0],[step===2?100:.75,.75,.75]);
        grid.syncOrdered(entries);
        for(const a of entries){
            const expected=[...grid.query(a.bounds,scratch,a.index)];
            assert.deepEqual([...grid.query(a.bounds,scratch,a.index,false,true)],expected);
        }
    }
    assert.throws(()=>grid.query(bounds([0,0,0],[1,1,1]),scratch,0,false,true),/synchronized/);
});

test('best-effort implicit sleeping respects opt-out and wakes when support or body geometry changes',()=>{
 const {w}=setup(),p=new Physics(w,{autoSleep:true});
 const make=(x,allowSleep)=>{const e=w.createActant();e.transform.setPosition(x,.5,0);e.addComponent('collider',{type:'box'});const rb=e.addComponent('rigidbody',{type:'dynamic',...(allowSleep===undefined?{}:{allowSleep})});return {e,rb};};
 const a=make(-2),b=make(2,false);run(p,90);assert.equal(a.rb.sleeping,true);assert.notEqual(b.rb.sleeping,true);assert.equal(p.stats.sleepingBodies,1);
 a.e.transform.setScale(1.1,1,1);p.step(1/60);assert.equal(a.rb.sleeping,false);run(p,90);assert.equal(a.rb.sleeping,true);
 const floor=w.query('collider').next().value.actant;floor.transform.setPosition(0,-2,0);p.step(1/60);assert.equal(a.rb.sleeping,false);assert.ok(a.e.transform.position[1]<.5);
});
