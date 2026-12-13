import test from 'node:test';
import assert from 'node:assert/strict';
import {World} from '../src/core/world.js';
import {Physics} from '../src/physics/physics.js';
import {ParallelContacts,partitionContacts,contactLaneStatus} from '../src/physics/parallel-contacts.js';
import {BrowserWorkerAdapter} from './helpers/browser-worker.js';
import {ResourcePolicy} from '../src/gpu/resource-policy.js';
const budget=4*1048576;
const admission=()=>new Int32Array(new SharedArrayBuffer(4));
const createWorker=()=>new BrowserWorkerAdapter(new URL('../src/physics/contact-worker.js',import.meta.url));
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
// The real helper publishes readiness through its shared control. A fixed
// sleep followed by synchronous steps can exhaust the calibration window
// before the helper has completed initialization or its warmup dispatch.
async function settleLane(lane){
    if(!lane.control)return;
    const {READY,DONE,FAILED}=contactLaneStatus,deadline=lane.startedAt+2000;
    let status=Atomics.load(lane.control,0);
    while(status!==READY&&status!==DONE&&status!==FAILED&&performance.now()<deadline){await delay(5);status=Atomics.load(lane.control,0);}
    assert.ok(status===READY||status===DONE,JSON.stringify({status,report:lane.report()}));
}
function fixture(count,floor){
    const world=new World(),physics=new Physics(world),actors=[];
    if(floor){const a=world.createActant('floor');a.transform.setPosition(0,-.25,0).setScale(150,.5,150);a.addComponent('collider',{type:'box'});}
    const side=Math.ceil(Math.sqrt(count));
    for(let i=0;i<count;i++){
        const a=world.createActant('body',true,{guid:'body-'+i});
        const p=floor?[(i%side-side/2)*1.2,.225,(Math.floor(i/side)-side/2)*1.2]:[Math.floor(i/4)*12+[0,.85,2.4,3.25][i%4],2,0];
        a.transform.setPosition(...p);if(floor)a.transform.setScale(.45,.45,.45);
        a.addComponent('collider',{type:i%4===3?'sphere':'box'});
        const rb=a.addComponent('rigidbody',{type:'dynamic',allowSleep:false,gravityScale:floor?1:0,velocity:[floor?.05:i%2?-.4:.4,0,.05],friction:.5});actors.push({a,rb,p});
    }
    if(!floor)for(let i=0;i+3<count;i+=4)actors[i+1].a.addComponent('joint',{type:'rope',connected:actors[i+2].a,length:1.4});
    return {world,physics,actors};
}
function reset(f,step,floor){
    if(floor)return;
    for(let i=0;i<f.actors.length;i++){
        const {a,rb,p}=f.actors[i];a.transform.setPosition(p[0]+(i%4>=2&&step%3===1?-1.1:0),p[1],p[2]);
        rb.velocity[0]=i%2?-.4:.4;rb.velocity[1]=0;rb.velocity[2]=.05;
        if(i%4===1)a.setComponentEnabled('joint',step%3!==2);
    }
}
function exact(a,b){
    assert.equal(a.physics.stats.dynamicContacts,b.physics.stats.dynamicContacts);assert.equal(a.physics.stats.joints,b.physics.stats.joints);assert.equal(a.physics.stats.narrowTests,b.physics.stats.narrowTests);
    for(let i=0;i<a.actors.length;i++){
        const x=a.actors[i],y=b.actors[i];assert.deepEqual(x.a.transform.position,y.a.transform.position);assert.deepEqual(x.rb.velocity,y.rb.velocity);
        assert.deepEqual(x.a.transform.updateSimulation(),y.a.transform.updateSimulation());assert.equal(x.a.transform.simulationVersion,y.a.transform.simulationVersion);
    }
}
test('islands merge and split with changing contacts and joint edges',()=>{
    const actors=Array.from({length:4},()=>({})),entries=actors.map(actant=>({c:{actant}})),p=(aIndex,bIndex)=>({aIndex,bIndex});
    const parent=new Int32Array(4),counts=new Int32Array(4),lane=new Int32Array(4),partition=(pairs,joints=[])=>partitionContacts(entries,pairs,joints,parent,counts,lane);
    assert.deepEqual(partition([p(0,1),p(2,3)]),{localPairs:1,remotePairs:1,islands:2});
    assert.deepEqual(partition([p(0,1),p(2,3)],[{actant:actors[1],connected:actors[2]}]),{localPairs:2,remotePairs:0,islands:1});
    assert.deepEqual(partition([p(0,1),p(1,2),p(2,3)]),{localPairs:3,remotePairs:0,islands:1});
    assert.deepEqual(partition([p(0,1),p(2,3)]),{localPairs:1,remotePairs:1,islands:2});
});
test('partition cache keys exact ordered contact and joint edges, never previous Actant references',()=>{
    const actors=Array.from({length:5},()=>({})),entries=actors.map(actant=>({c:{actant}})),pair=(aIndex,bIndex)=>({aIndex,bIndex});
    const lane=new ParallelContacts(admission(),()=>{throw Error('no Worker needed');});
    const pairs=[pair(0,1),pair(2,3)],get=(p=pairs,j=[])=>lane.contactPartition(entries,p,j,budget);
    const first=get();assert.equal(first.islands,2);assert.equal(first.bodies,2);assert.equal(get(),first);
    assert.equal(lane.report().partitionHits,1);assert.equal(lane.report().partitionBuilds,1);
    const bridge={actant:actors[1],connected:actors[2]};
    assert.equal(get(pairs,[bridge]).islands,1);assert.equal(get(pairs,[bridge]).islands,1);
    bridge.connected=actors[4];assert.equal(get(pairs,[bridge]).islands,2);
    assert.equal(get().islands,2);assert.equal(get([pairs[1],pairs[0]]).islands,2);
    assert.equal(lane.report().partitionBuilds,5);assert.equal(lane.report().partitionHits,2);assert.equal(lane.report().jointMappingHits,1);
    assert.equal(lane.actorIndices.size,0);assert.equal(lane.velocities.size,0);
    const old=lane.partition;assert.equal(lane.contactPartition(entries,pairs,[],1),null);assert.equal(lane.partition,old);
    lane.close();assert.equal(lane.partition,null);assert.equal(lane.scratchBytes(),0);
});
test('actual compute lane preserves floor motion, contacts, joints and transform revisions',async()=>{
    for(const floor of [true,false]){
        const serial=fixture(1000,floor),candidate=fixture(1000,floor),control=admission();Atomics.store(control,0,budget);
        const lane=candidate.physics.parallelContacts=new ParallelContacts(control,createWorker);
        try{
            for(let i=0;i<40;i++){
                reset(serial,i,floor);reset(candidate,i,floor);
                if(floor&&i===20)for(const f of [serial,candidate]){const a=[...f.world.query('collider')].find(c=>c.actant.name==='floor').actant;a.transform.setPosition(0,-.26,0);a.getComponent('collider').mask=0xffffffff;}
                serial.physics.step(1/60);candidate.physics.step(1/60);exact(serial,candidate);
                if(i===0||lane.warm)await settleLane(lane);
            }
            const r=lane.report();assert.ok(r.motionAttempts>0||r.attempts>0,JSON.stringify(r));
            assert.ok(r.packedComparedBytes>0&&r.packedWrittenBytes<r.packedComparedBytes,JSON.stringify(r));
            assert.ok(Object.values(r.phaseMs).every(n=>Number.isFinite(n)&&n>=0));
            assert.equal(lane.actorIndices.size,0);assert.equal(lane.velocities.size,0);
            assert.ok(r.sharedBytes+r.coordinatorScratchBytes<=budget);
            assert.ok(r.motionSteps+r.parallelSteps+r.motionFallbacks+r.fallbacks>0,JSON.stringify(r));
            Atomics.store(control,0,0);serial.physics.step(1/60);candidate.physics.step(1/60);exact(serial,candidate);assert.equal(lane.report().sharedBytes,0);
        }finally{lane.close();}
    }
});
test('stable contact roster reuses shared fields and partition while mutable coefficients stay authoritative',async()=>{
    const serial=fixture(1000,false),candidate=fixture(1000,false),control=admission();Atomics.store(control,0,budget);
    const lane=candidate.physics.parallelContacts=new ParallelContacts(control,createWorker);
    try{
        for(let i=0;i<32;i++){
            // Keep the ordered graph stable, but change directly writable data
            // without any world revision notification.
            for(const f of [serial,candidate]){
                reset(f,0,false);const {a,rb}=f.actors[3];rb.mass=i%2?2:3;rb.friction=i%2?.2:.7;rb.velocity[1]=i%2?-0:0;
                a.getComponent('collider').radius=i%2?.49:.5;
            }
            serial.physics.step(1/60);candidate.physics.step(1/60);exact(serial,candidate);
            if(i===0||lane.warm)await settleLane(lane);
        }
        const r=lane.report();assert.ok(r.partitionHits>0,r.reason);assert.ok(r.packedComparedBytes>r.packedWrittenBytes);assert.ok(r.sharedBytes+r.coordinatorScratchBytes<=budget);
        if(r.parallelSteps)assert.ok(r.helperEndpointReuses>0);
        Atomics.store(control,0,0);lane.maintain();assert.equal(lane.scratchBytes(),0);assert.equal(lane.report().sharedBytes,0);
    }finally{lane.close();}
});
test('bounded barrier failure completes the untouched suffix without duplicated work',()=>{
    const serial=fixture(1000,true),candidate=fixture(1000,true),control=admission();Atomics.store(control,0,budget);
    let warm=0,flag;
    const lane=candidate.physics.parallelContacts=new ParallelContacts(control,()=>({postMessage(message){if(message.kind==='init'){flag=message.control;Atomics.store(flag,0,1);}else if(warm++<2)Atomics.store(flag,0,3);},terminate(){}}));
    try{
        for(let i=0;i<20;i++){serial.physics.step(1/60);candidate.physics.step(1/60);exact(serial,candidate);}
        assert.equal(lane.report().motionFallbacks,1);assert.equal(lane.report().sharedBytes,0);assert.equal(lane.disabled,true);
    }finally{lane.close();}
});
test('resource policy revokes admission immediately for import reservations and restores it on release',()=>{
    const old=globalThis.crossOriginIsolated;Object.defineProperty(globalThis,'crossOriginIsolated',{value:true,configurable:true});
    try{
        const policy=new ResourcePolicy({bytes:0,optionalLODBytes:0},4),control=policy.openPhysicsAdmission(6);
        assert.ok(control);assert.equal(Atomics.load(control,0),budget);policy.adjustImportBytes(1);assert.equal(Atomics.load(control,0),0);policy.adjustImportBytes(-1);assert.equal(Atomics.load(control,0),budget);
        policy.refreshPhysicsAdmission(1);assert.equal(Atomics.load(control,0),0);policy.closePhysicsAdmission(control);assert.equal(policy.physicsControl,null);
        assert.equal(policy.openPhysicsAdmission(2),null);assert.equal(policy.openPhysicsAdmission(4),null);assert.equal(policy.openPhysicsAdmission(5),null);
    }finally{if(old===undefined)delete globalThis.crossOriginIsolated;else Object.defineProperty(globalThis,'crossOriginIsolated',{value:old,configurable:true});}
});

test('subthreshold and disabled auxiliary skip motion preflight, atomic admission and allocations',()=>{
    const f=fixture(997,true),control=admission();Atomics.store(control,0,budget);
    const lane=f.physics.parallelContacts=new ParallelContacts(control,()=>{throw Error('unexpected Worker');});
    lane.beginMotion=()=>{throw Error('unexpected motion validation');};
    f.physics.step(1/60);assert.equal(lane.stats.motionReason,'admission-or-workload');assert.equal(lane.report().phaseMs.motionValidate,0);assert.equal(lane.worker,null);
    const b=fixture(1000,true);b.physics.parallelContacts=lane;lane.motionDisabled=true;b.physics.step(1/60);assert.equal(lane.report().packedBytes,0);assert.equal(lane.worker,null);
    const actors=Array.from({length:4},()=>({})),entries=actors.map(actant=>({c:{actant}})),pair=(aIndex,bIndex)=>({aIndex,bIndex});
    lane.contactPartition(entries,[pair(0,1),pair(2,3)],[],budget);lane.contactPartition(entries,[pair(0,1),pair(2,3)],[],budget);lane.contactPartition(entries,[pair(2,3),pair(0,1)],[],budget);
    const stats=lane.report();assert.equal(stats.partitionHits,1);assert.equal(stats.partitionMisses.capacity,1);assert.equal(stats.partitionMisses.contactEdges,1);assert.equal(Object.values(stats.partitionMisses).reduce((a,b)=>a+b,0),stats.partitionBuilds);
    lane.close();
});

test('parallel calibration stops at an irrecoverable tail regression without relaxing the original bound',()=>{
    const lane=new ParallelContacts(admission(),()=>{throw Error('unexpected Worker');});
    const serial=[1,1,1,1,1,1,1,2],samples=[];
    assert.equal(lane.rejectSample(serial,samples,2.1),false);
    assert.equal(lane.rejectSample(serial,samples,2.10001),true);
    assert.equal(samples.length,2);
    const fast=[];for(let i=0;i<8;i++)assert.equal(lane.rejectSample(serial,fast,.5),false);
    assert.equal(lane.worthwhile(serial,fast),true);
    const equal=[];for(let i=0;i<7;i++)assert.equal(lane.rejectSample(serial,equal,1),false);
    assert.equal(lane.rejectSample(serial,equal,1),true);
});

test('serial baseline skips per-body validation but dispatch revalidates live dependencies',()=>{
    const f=fixture(1000,true),control=admission();Atomics.store(control,0,budget);
    let dispatched=0;const lane=f.physics.parallelContacts=new ParallelContacts(control,()=>({postMessage(m){if(m.kind==='init')Atomics.store(m.control,0,1);else dispatched++;},terminate(){}}));
    try{
        f.physics.step(1/60);assert.ok(lane.worker);
        const validation=lane.report().phaseMs.motionValidate;
        for(let i=0;i<11;i++)f.physics.step(1/60);
        assert.equal(lane.motionSerial.length,8);assert.equal(lane.report().phaseMs.motionValidate,validation);assert.equal(dispatched,0);
        f.actors[0].rb.allowSleep=true;
        f.physics.step(1/60);assert.equal(dispatched,0);assert.equal(lane.report().motionReason,'body-dependency');
    }finally{lane.close();}
});


test('a calibrated helper still rejects late tail and sustained median regressions',()=>{
    const lane=new ParallelContacts(admission(),()=>{throw Error('unexpected Worker');});
    const serial=[1,1,1,1,1,1,1,2],fast=[];
    for(let i=0;i<8;i++)assert.equal(lane.rejectSample(serial,fast,.5),false);
    for(let i=0;i<40;i++)assert.equal(lane.rejectSample(serial,fast,.6),false);
    assert.equal(fast.length,8);
    assert.equal(lane.rejectSample(serial,fast,2.10001),true);
    assert.equal(fast.length,8);
    const median=Array(8).fill(.5);
    for(let i=0;i<3;i++)assert.equal(lane.rejectSample(serial,median,1),false);
    assert.equal(lane.rejectSample(serial,median,1),true);
    assert.equal(median.length,8);
});


test('rejected motion-only helper releases shared buffers at the next authoritative step',()=>{
    const control=admission();Atomics.store(control,0,budget);
    let terminated=0;const lane=new ParallelContacts(control,()=>({postMessage(){},terminate(){terminated++;}}));
    lane.start();lane.data=new Float64Array(new SharedArrayBuffer(299888));lane.stats.sharedBytes=lane.data.byteLength+4;
    lane.motionDisabled=true;lane.stats.motionReason='latency-regression';
    lane.maintain(0);assert.equal(terminated,1);assert.equal(lane.worker,null);assert.equal(lane.report().sharedBytes,0);assert.equal(lane.motionDisabled,true);
    // A lane with a contact consumer must retain its ordinary lifecycle.
    lane.start();lane.stats.contactWarmups=1;lane.maintain(0);assert.ok(lane.worker);assert.equal(terminated,1);lane.close();assert.equal(terminated,2);
});
