import test from 'node:test';
import assert from 'node:assert/strict';
import {compareGpuQueue} from '../editor/audits/frame-queue-audit.js';
function fixture(){
    const visibility=new EventTarget();visibility.hidden=false;
    const counters={limit:3,submitted:0,completed:0,skipped:0,cpuRecoverySkips:0,rafCallbacks:0,pacingSkips:0,fenceTotalMs:0};
    const profile={enabled:false,configure(value){this.enabled=value;},report(){return {metrics:{frameIntervalMs:{samples:120,p50:16.7,p95:17,p99:33,max:34}}};}};
    const engine={running:true,clock:{fps:60},renderer:{cpuProfiler:profile},framePipelineReport:()=>({...counters}),setFrameQueueLimit:n=>{counters.limit=n;}};
    const wait=async ms=>{if(ms===2000){counters.submitted+=120;counters.completed+=120;counters.rafCallbacks+=120;counters.fenceTotalMs+=480;}};
    return {engine,profile,visibility,wait};
}
test('GPU comparison reuses viewport and restores original limit and profiler',async()=>{
    const {engine,profile,visibility,wait}=fixture();
    const result=await compareGpuQueue(engine,{visibility,wait,captureIntervals:true});
    assert.equal(result.status,'completed');assert.deepEqual(result.results.map(r=>r.limit),[2,4,4,2]);
    assert.ok(result.results.every(r=>r.frames===120&&r.fenceMeanMs===4&&r.frameIntervalsMs.p99===33));
    assert.equal(engine.framePipelineReport().limit,3);assert.equal(profile.enabled,false);
});
test('GPU comparison cancels a transient hidden tab, even if visible again',async()=>{
    const {engine,profile,visibility,wait}=fixture();let calls=0;
    const result=await compareGpuQueue(engine,{visibility,captureIntervals:true,wait:async ms=>{await wait(ms);if(++calls===4){visibility.hidden=true;visibility.dispatchEvent(new Event('visibilitychange'));visibility.hidden=false;visibility.dispatchEvent(new Event('visibilitychange'));}}});
    assert.equal(result.status,'cancelled');assert.equal(result.reason,'Pestaña oculta');assert.equal(result.results.length,1);
    assert.equal(engine.framePipelineReport().limit,3);assert.equal(profile.enabled,false);
});
test('GPU comparison restores state after a thrown error and does not reset an existing capture',async()=>{
    const {engine,profile,visibility}=fixture();profile.enabled=true;
    await assert.rejects(compareGpuQueue(engine,{visibility,captureIntervals:true,wait:async()=>{throw Error('fixture error');}}),/fixture error/);
    assert.equal(profile.enabled,true);assert.equal(engine.framePipelineReport().limit,3);
});
