import test from 'node:test';
import assert from 'node:assert/strict';
import {WorkerSceneSession} from '../src/core/worker-scene-session.js';

// Exercise the production session with deterministic rAF, transport and GPU
// admission. These are virtual milliseconds, not a hardware benchmark.
async function run({refresh=60,fps=60,latencies=[0],seconds=2,deny=()=>false,skip=()=>false}={}){
    const keys=['performance','requestAnimationFrame','cancelAnimationFrame'];
    const saved=keys.map(k=>Object.getOwnPropertyDescriptor(globalThis,k));
    let now=0,serial=0,pending=null,exchanges=0,polls=0,peak=0;
    const callbacks=new Map(),submissions=[];
    Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>now,timeOrigin:0}});
    globalThis.requestAnimationFrame=fn=>{callbacks.set(++serial,fn);return serial;};
    globalThis.cancelAnimationFrame=id=>callbacks.delete(id);
    const engine={clock:{fps},renderer:{renderSerial:0},canSubmitFrame:()=>!deny(now),quality:{render(){engine.renderer.renderSerial++;submissions.push(now);}},trackFrameSubmission(){},frameCount:0,onError:error=>{throw error;}};
    const client={exchange(buffer,{capture}){
        assert.equal(pending,null,'overlapping exchange');
        const delay=latencies[exchanges++%latencies.length];if(!capture)polls++;
        return new Promise(resolve=>{pending={at:now+delay,resolve,capture,buffer};peak=Math.max(peak,1);});
    }};
    const projection={reconcileTopology:()=>0,apply:()=>({})};
    const session=new WorkerSceneSession(engine,client,projection);
    async function finishThrough(end){
        if(pending&&pending.at<=end){
            const p=pending;pending=null;now=p.at;
            p.resolve({timing:{fixedTime:now/1000},topologyRevision:0,...(p.capture?{buffer:p.buffer??new ArrayBuffer(64),capturedAt:now,packMs:0}: {})});
            await session.inFlight;
        }
        now=end;
    }
    try{
        session.running=true;session.schedule();
        for(let i=0;i<refresh*seconds;i++){
            const at=i*1000/refresh;
            await finishThrough(at);
            if(!skip(i)){
                const batch=[...callbacks.values()];callbacks.clear();assert.ok(batch.length<=1,'duplicate rAF');
                for(const fn of batch)fn(at);
            }
            await finishThrough(at);
        }
        await finishThrough(seconds*1000+Math.max(...latencies));
        session.cancelFrame();assert.equal(callbacks.size,0);
        return {...session.report(),exchanges,polls,peak,submissions};
    }finally{for(const [i,k] of keys.entries())if(saved[i])Object.defineProperty(globalThis,k,saved[i]);else delete globalThis[k];}
}

test('Worker pacing follows rAF phase rather than completion latency',async()=>{
    const results=[];
    for(const delay of [0,1,3,5,10,20]){
        const r=await run({latencies:[delay]});results.push({delay,submitted:r.submitted,pacingSkips:r.pacingSkips,rafCallbacks:r.rafCallbacks,busyCallbacks:r.busyCallbacks??null});
    }
    const jitter=await run({latencies:[0,1,3,5,10]});
    console.log('Virtual rAF latency sweep',JSON.stringify({results,jitter:{submitted:jitter.submitted,pacingSkips:jitter.pacingSkips,rafCallbacks:jitter.rafCallbacks}}));
    assert.deepEqual(results.map(r=>r.submitted),[120,120,120,120,120,60]);
    assert.equal(results[5].busyCallbacks,60);assert.equal(results[5].rafCallbacks,120);
    assert.equal(jitter.submitted,120);assert.equal(jitter.peak,1);
});

test('Worker phase caps 30/60/120 Hz, including non-divisor display rates',async()=>{
    for(const [refresh,fps] of [[60,30],[120,30],[120,60],[120,120],[144,60],[60,0]]){
        const r=await run({refresh,fps,latencies:[3]});
        assert.equal(r.submitted,2*(fps||refresh),`${refresh} display / ${fps} target`);
        assert.equal(r.exchanges,2*refresh);assert.equal(r.peak,1);
    }
});

test('Worker drops missed opportunities without catch-up and polls under GPU rejection',async()=>{
    const r=await run({latencies:[3],deny:now=>now<500,skip:i=>i>=60&&i<90});
    assert.equal(r.submitted,60);assert.equal(r.presentationSkips,30);assert.equal(r.polls,30);
    assert.equal(r.exchanges,90);assert.equal(r.peak,1);
    assert.ok(r.submissions.every((at,i,a)=>i===0||at-a[i-1]>16));
});
