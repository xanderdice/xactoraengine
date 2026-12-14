import test from 'node:test';
import assert from 'node:assert/strict';
import {WorkerSceneSession} from '../src/core/worker-scene-session.js';

// Exercise the production session with deterministic rAF, transport and GPU
// admission. These are virtual milliseconds, not a hardware benchmark.
async function run({refresh=60,fps=60,latencies=[0],seconds=2,deny=()=>false,skip=()=>false,timing=()=>({}),runtimePolicy='continuity'}={}){
    const keys=['performance','requestAnimationFrame','cancelAnimationFrame'];
    const saved=keys.map(k=>Object.getOwnPropertyDescriptor(globalThis,k));
    let now=0,serial=0,pending=null,exchanges=0,polls=0,peak=0,toolTicks=0,toolElapsed=0;
    const callbacks=new Map(),submissions=[],presentationTimes=[],frameUpdates=[],importDeltas=[];
    Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>now,timeOrigin:0}});
    globalThis.requestAnimationFrame=fn=>{callbacks.set(++serial,fn);return serial;};
    globalThis.cancelAnimationFrame=id=>callbacks.delete(id);
    const engine={frameSystems:new Set([(dt,alpha,real,timing)=>frameUpdates.push({dt,alpha,real,timing})]),unscaledSystems:new Set([dt=>{toolTicks++;toolElapsed+=dt;}]),_activeGLBImports:new Set([{observeFrame(dt){importDeltas.push(dt);}}]),presentationFPS:fps,simulationConfig:{runtimePolicy},renderer:{renderSerial:0},canSubmitFrame:()=>!deny(now),quality:{render(camera,{timing}){engine.renderer.renderSerial++;submissions.push(now);presentationTimes.push(timing);}},trackFrameSubmission(){},frameCount:0,onError:error=>{throw error;}};
    const client={fixedHz:60,exchange(buffer,{capture}){
        assert.equal(pending,null,'overlapping exchange');
        const delay=latencies[exchanges++%latencies.length];if(!capture)polls++;
        return new Promise(resolve=>{pending={at:now+delay,resolve,capture,buffer};peak=Math.max(peak,1);});
    }};
    const projection={reconcileTopology:()=>0,apply:()=>({})};
    const session=new WorkerSceneSession(engine,client,projection);
    async function finishThrough(end){
        if(pending&&pending.at<=end){
            const p=pending;pending=null;now=p.at;
            p.resolve({timing:{fixedTime:now/1000,unscaledTime:now/1000,...timing(now)},topologyRevision:0,...(p.capture?{buffer:p.buffer??new ArrayBuffer(64),capturedAt:now,packMs:0}: {})});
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
        return {...session.report(),exchanges,polls,peak,submissions,presentationTimes,frameUpdates,importDeltas,toolTicks,toolElapsed,cpuRecoverySkips:engine._cpuRecoverySkips??0};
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


test('CPU recovery prioritizes the authoritative debt without skipping input/timing polls',async()=>{
    const r=await run({seconds:4,timing:now=>({fixedHz:60,budgetLimitedTicks:Math.floor(now/16),physicsDebt:now<1000?0:now<2000?3/60:now<3000?10/60:0})});
    const count=(a,b)=>r.submissions.filter(t=>t>=a&&t<b).length;
    assert.equal(count(0,1000),60);
    assert.ok(count(1000,2000)>=30&&count(1000,2000)<=31);
    assert.ok(count(2000,3000)>=15&&count(2000,3000)<=16);
    assert.ok(count(3000,4000)>=59);
    assert.equal(r.exchanges,240);assert.equal(r.peak,1);
    assert.equal(r.cpuRecoverySkips,r.polls);assert.equal(r.recoveryLevel,0);
    console.log('Virtual CPU recovery',JSON.stringify({submitted:r.submitted,polls:r.polls,skips:r.cpuRecoverySkips,windows:[count(0,1000),count(1000,2000),count(2000,3000),count(3000,4000)]}));
    const slow=await run({fps:10,timing:()=>({fixedHz:60,budgetLimitedTicks:1,physicsDebt:.5})});
    assert.equal(slow.submitted,20);assert.equal(slow.cpuRecoverySkips,0);
});

test('Worker catch-up yields a single task and cancels it across pause/resume',async()=>{
    const {createSimulationEndpoint}=await import('../src/core/simulation-worker-runtime.js');
    const keys=['performance','setTimeout','clearTimeout','MessageChannel','__xe212Step'];
    const saved=keys.map(k=>Object.getOwnPropertyDescriptor(globalThis,k));
    let now=0,sequence=0,channels=0,closed=0,result;
    const timers=new Map(),tasks=[];
    Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>now,timeOrigin:0}});
    globalThis.setTimeout=fn=>{timers.set(++sequence,fn);return sequence;};
    globalThis.clearTimeout=id=>timers.delete(id);
    globalThis.__xe212Step=()=>{now+=20;};
    globalThis.MessageChannel=class {
        constructor(){channels++;this.port1={onmessage:null,close(){closed++;}};this.port2={postMessage:()=>tasks.push(this.port1.onmessage),close(){closed++;}};}
    };
    const endpoint=createSimulationEndpoint(message=>{result=message;});
    const send=async(type,options={})=>{await endpoint.receive({id:++sequence,type,...options});assert.equal(result.ok,true,result.error);return result;};
    const runTimer=()=>{const [id,fn]=timers.entries().next().value;timers.delete(id);fn();};
    try{
        const moduleURL='data:text/javascript,'+encodeURIComponent('export function configureSimulation(engine){engine.fixedSystems.add(()=>globalThis.__xe212Step());return {actants:[]};}');
        await send('init',{moduleURL,startPaused:true});await send('resume');assert.equal(timers.size,1);
        now=100;runTimer();assert.equal(timers.size,0);assert.equal(tasks.length,1);assert.equal(channels,1);
        let r=await send('poll');assert.equal(r.timing.fixedFrame,1);assert.equal(r.timing.droppedSimulationTime,0);
        tasks.shift()();assert.equal(tasks.length,1);r=await send('poll');assert.equal(r.timing.fixedFrame,2);assert.equal(r.timing.droppedSimulationTime,0);
        const stale=tasks.shift();await send('pause');assert.equal(closed,2);await send('resume');stale();assert.equal(timers.size,1);assert.equal(tasks.length,0);
        r=await send('poll');assert.equal(r.timing.fixedFrame,2);await send('close');assert.equal(timers.size,0);
    }finally{endpoint.dispose();for(const [i,k] of keys.entries())if(saved[i])Object.defineProperty(globalThis,k,saved[i]);else delete globalThis[k];}
});

test('best effort never skips capture to chase physical debt and retains the FPS ceiling',async()=>{
    const timing=()=>({fixedHz:60,physicsDebt:.5,budgetLimitedTicks:10});
    for(const [fps,latency,submitted] of [[60,0,120],[60,20,60],[30,0,60]]){
        const r=await run({runtimePolicy:'best-effort',fps,latencies:[latency],timing});
        assert.equal(r.submitted,submitted);assert.equal(r.cpuRecoverySkips,0);assert.equal(r.recoveryLevel,0);assert.equal(r.peak,1);assert.equal(r.observedDebtMax,.5);
    }
});

test('Worker presentation deltas accumulate only across submitted frames, not skipped polls',async()=>{
    const r=await run({seconds:2,fps:30,deny:now=>now<500,timing:now=>({fixedTime:Math.floor(now/1000*30)/60})});
    assert.ok(r.presentationTimes.length>0);
    let fixed=0,real=0;
    for(const t of r.presentationTimes){
        assert.equal(t.time,t.fixedTime);
        assert.equal(t.deltaTime,t.fixedTime-fixed);
        assert.equal(t.unscaledDeltaTime,t.unscaledTime-real);
        assert.ok(Number.isFinite(t.deltaTime)&&t.deltaTime>=0);
        fixed=t.fixedTime;real=t.unscaledTime;
    }
    assert.ok(r.presentationTimes[0].unscaledDeltaTime>=.5);
});

test('Worker and presentation hooks observe the same accepted frames; real-time tools run even when GPU denies frames',async()=>{
    const r=await run({refresh:120,fps:30,seconds:2,latencies:[3],deny:now=>now<500});
    assert.equal(r.toolTicks,239);assert.ok(Math.abs(r.toolElapsed-239/120)<1e-8);
    assert.equal(r.frameUpdates.length,r.submitted);assert.equal(r.importDeltas.length,r.submitted);
    for(let i=0;i<r.submitted;i++){
        assert.equal(r.frameUpdates[i].timing,r.presentationTimes[i]);
        assert.equal(r.frameUpdates[i].dt,r.presentationTimes[i].deltaTime);
        assert.equal(r.importDeltas[i],r.presentationTimes[i].unscaledDeltaTime);
        assert.ok(Number.isFinite(r.frameUpdates[i].alpha));
    }
});

test('shared presentation rejects incomplete timing before callbacks or import observation',async()=>{
    const {preparePresentation}=await import('../src/core/frame-presentation.js');
    let callbacks=0;const engine={frameSystems:new Set([()=>callbacks++]),_activeGLBImports:new Set([{observeFrame(){callbacks++;}}])};
    const timing={time:1,unscaledTime:1,deltaTime:1/60,unscaledDeltaTime:1/60,alpha:.5,isFixed:false};
    for(const patch of [{deltaTime:undefined},{deltaTime:NaN},{unscaledDeltaTime:-1},{time:Infinity},{alpha:NaN},{alpha:2},{isFixed:true}])assert.throws(()=>preparePresentation(engine,{...timing,...patch}),/Invalid presentation timing/);
    assert.equal(callbacks,0);preparePresentation(engine,timing);assert.equal(callbacks,2);
});

// Visibility can change while pause() drains the previous presentation.
test('automatic viewport resume waits for an unfinished pause and keeps one session',async()=>{
    const old=Object.getOwnPropertyDescriptor(globalThis,'document');
    const doc={hidden:true};Object.defineProperty(globalThis,'document',{configurable:true,value:doc});
    let release,pauses=0,resumes=0,schedules=0;
    const gate=new Promise(resolve=>{release=resolve;});
    const engine={simulationConfig:{},quality:{resetSampling(){}},onError(error){throw error;}};
    const client={async pause(){pauses++;await gate;},async resume(){resumes++;}};
    const session=new WorkerSceneSession(engine,client,{});engine._workerScene=session;
    session.capture=async()=>{};session.schedule=()=>{schedules++;};session.running=true;
    const game={engine,play:()=>session.resume()};
    try{
        session.visibility();await Promise.resolve();await Promise.resolve();
        assert.equal(session.running,false);assert.ok(session.busy);
        doc.hidden=false;
        const recovery=session.resume({when:()=>!doc.hidden});
        const repeated=session.resume({when:()=>!doc.hidden});
        assert.equal(resumes,0);release();await Promise.all([recovery,repeated]);
        assert.equal(pauses,1);assert.equal(resumes,1);assert.equal(schedules,1);assert.equal(session.running,true);assert.equal(session.busy,null);assert.equal(engine._workerScene,session);
    }finally{release();if(old)Object.defineProperty(globalThis,'document',old);else delete globalThis.document;}
});

test('repeated hidden notifications do not overlap automatic Worker pauses',async()=>{
    const old=Object.getOwnPropertyDescriptor(globalThis,'document');Object.defineProperty(globalThis,'document',{configurable:true,value:{hidden:true}});
    let release,pauses=0;const errors=[];
    const engine={simulationConfig:{},onError:e=>errors.push(e)};
    const session=new WorkerSceneSession(engine,{async pause(){pauses++;}},{});session.capture=async()=>{};session.running=true;session.fault=e=>errors.push(e);
    try{
        const work=session.exclusive(()=>new Promise(resolve=>{release=resolve;}));await Promise.resolve();
        session.visibility();session.visibility();release();await work;
        await new Promise(resolve=>setImmediate(resolve));
        assert.equal(pauses,1);assert.equal(session.running,false);assert.equal(session.busy,null);assert.deepEqual(errors,[]);
    }finally{if(old)Object.defineProperty(globalThis,'document',old);else delete globalThis.document;}
});

test('viewport recovery cancels on hidden workspace, scene replacement or device loss and propagates real failure',async()=>{
    for(const reason of ['hidden','replaced','device','closed','error']){
        let release,reject,visible=true,resumes=0;
        const engine={simulationConfig:{}};const session=new WorkerSceneSession(engine,{async resume(){resumes++;}},{});engine._workerScene=session;session.busy=new Promise((resolve,fail)=>{release=resolve;reject=fail;});
        const recovery=session.resume({when:()=>visible&&engine._workerScene===session});
        if(reason==='hidden')visible=false;
        if(reason==='replaced')engine._workerScene={};
        if(reason==='device')engine.deviceLoss=true;
        if(reason==='closed')session.closed=true;
        if(reason==='error'){reject(Error('actual Worker error'));await assert.rejects(recovery,/actual Worker error/);}
        else{session.busy=null;release();await recovery;}
        assert.equal(resumes,0,reason);
    }
});

test('public resume serializes with a concurrent pause without consulting editor internals',async()=>{
    const engine={simulationConfig:{},quality:{resetSampling(){}}};let release,entered,pauses=0,resumes=0;
    const gate=new Promise(resolve=>{release=resolve;}),started=new Promise(resolve=>{entered=resolve;});
    const session=new WorkerSceneSession(engine,{async pause(){pauses++;entered();await gate;},async resume(){resumes++;}},{});session.capture=async()=>{};session.schedule=()=>{};session.running=true;
    const stopping=session.pause(),starting=session.resume(),repeated=session.resume();
    await started;assert.equal(pauses,1);assert.equal(resumes,0);release();await Promise.all([stopping,starting,repeated]);assert.equal(pauses,1);assert.equal(resumes,1);assert.equal(session.running,true);
});
