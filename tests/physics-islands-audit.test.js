import test from 'node:test';
import assert from 'node:assert/strict';
import {BrowserWorkerAdapter} from './helpers/browser-worker.js';
import {physicsWorkerPlan} from '../src/gpu/resource-policy.js';
import {auditPhysicsIslands} from '../editor/public/audits/physics-islands-audit.js';
const plan={cores:6,memoryHint:4,availableBytes:1048576,requiredBytes:32768};
test('physics lane admission reserves Main/browser capacity and fails closed under pressure',()=>{
    assert.equal(physicsWorkerPlan(plan).lanes,2);
    for(const change of [{cores:2},{cores:4},{cores:5},{cores:undefined},{memoryHint:2},{memoryHint:undefined},{resourceWorkers:1},{availableBytes:32767}])assert.equal(physicsWorkerPlan({...plan,...change}).lanes,1);
    assert.throws(()=>physicsWorkerPlan({...plan,requiredBytes:0}),/budget/);
});
test('actual Workers preserve exact contacts and rope across nominal partition in both orders',async()=>{
    const previous=globalThis.Worker;globalThis.Worker=BrowserWorkerAdapter;
    try{
        const result=await auditPhysicsIslands({...plan,bodyCount:12,steps:12});
        assert.equal(result.passed,true,result.error);assert.equal(result.runs.length,2);
        for(const run of result.runs){assert.equal(run.exact,true);assert.deepEqual(run.results.find(x=>x.lanes===2).ranges,[[0,8],[8,12]]);assert.ok(run.results.every(x=>x.contacts>0&&x.joints>0));}
        const skipped=await auditPhysicsIslands({...plan,cores:2,bodyCount:12,steps:12});assert.equal(skipped.status,'not-admitted');
    }finally{globalThis.Worker=previous;}
});

test('adaptive audit retains step-only timing and reports the same snapshot exchange without extra steps',async()=>{
    const {auditAdaptivePhysics}=await import('../editor/public/audits/physics-islands-audit.js');
    const {openTestWorker}=await import('./fixtures/simulation-worker-node.js');
    const descriptor=Object.getOwnPropertyDescriptor(globalThis,'crossOriginIsolated');
    Object.defineProperty(globalThis,'crossOriginIsolated',{value:true,configurable:true});
    try{
        const result=await auditAdaptivePhysics({cores:6,memoryHint:4,availableBytes:4*1048576,counts:[1000],steps:20,open:async(url,options)=>{
            const {client}=openTestWorker(undefined,{parallel:true});
            try{await client.request('init',{moduleURL:url,clock:options.clock,options:options.simulation,startPaused:true});return client;}
            catch(error){client.dispose();throw error;}
        }});
        assert.equal(result.passed,true,result.error);assert.equal(result.runs.length,2);
        for(const run of result.runs){assert.equal(run.exact,true);for(const lane of [run.serial,run.adaptive]){
            for(const key of ['physics','wall','pack','snapshotRoundTrip','stepAndSnapshot']){assert.equal(lane[key].samples,8);assert.ok(Number.isFinite(lane[key].p95)&&lane[key].p95>=0);}
            assert.ok(lane.stepAndSnapshot.p95>=lane.wall.p95);assert.ok(lane.stepAndSnapshot.p95>=lane.snapshotRoundTrip.p95);
        }}
    }finally{if(descriptor)Object.defineProperty(globalThis,'crossOriginIsolated',descriptor);else delete globalThis.crossOriginIsolated;}
});
