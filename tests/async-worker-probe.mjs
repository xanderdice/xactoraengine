// Real thread and transfer protocol, independent of browser restrictions.
import assert from 'node:assert/strict';
import {openTestWorker} from './fixtures/simulation-worker-node.js';
const fixture=new URL('../editor/audits/async-simulation-fixture.js',import.meta.url).href;
const {client,worker}=openTestWorker(),unified=process.argv.includes('--unified'),duration=Number(process.argv[2]??10000);
try{
    const ready=await client.request('init',{moduleURL:fixture,startPaused:true});assert.equal(ready.targets.length,3);
    if(unified){
        client.fixedHz=ready.fixedHz;
        const {auditWorkerStress}=await import('../editor/audits/worker-stress-audit.js');
        const result=await auditWorkerStress(client);console.log(JSON.stringify(result));assert.equal(result.passed,true);
    }else{
    const first=client.snapshot();await assert.rejects(client.snapshot(),/already pending/);const before=await first;assert.equal(before.timing.fixedFrame,0);assert.equal(before.paused,true);await client.resume();
    const start=performance.now();Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,duration);const blockedMs=performance.now()-start;
    const after=await client.snapshot(before.buffer);assert.equal(before.buffer.byteLength,0);
    const progress=after.timing.fixedFrame-before.timing.fixedFrame;
    assert.ok(Math.abs(progress-duration/1000*60)<=3,`progress ${progress}`);
    assert.equal(after.metrics.rayMisses,0);assert.ok(after.metrics.maxPoseAge<1e-5);assert.equal(after.timing.droppedSimulationTime,0);
    await new Promise(r=>setTimeout(r,100));const completed=await client.snapshot(after.buffer);
    if(duration>=10000){assert.ok(Math.abs(completed.metrics.positionX-100)<.001);assert.ok(Math.abs(completed.metrics.arrivedAt-10)<1e-5);}
    await assert.rejects(client.step(),/Pause/);await client.pause();const paused=await client.snapshot(completed.buffer);await new Promise(r=>setTimeout(r,100));const still=await client.snapshot(paused.buffer);assert.equal(paused.timing.fixedFrame,still.timing.fixedFrame);assert.equal(still.buffer.byteLength,204);
    const single=await client.step();assert.equal(single.timing.fixedFrame,still.timing.fixedFrame+1);const stepped=await client.snapshot(still.buffer);assert.equal(stepped.paused,true);assert.equal(stepped.timing.fixedFrame,single.timing.fixedFrame);
    await client.resume();await new Promise(r=>setTimeout(r,100));const resumed=await client.snapshot(stepped.buffer);assert.ok(resumed.timing.fixedFrame>stepped.timing.fixedFrame);
    console.log(JSON.stringify({passed:true,scope:'Node worker_threads; production runtime/client; no browser or GPU',blockedMs,stepsDuringBlock:progress,workerTicks:after.timing.rafTicks,distanceAfterBlock:after.metrics.positionX,arrivedAt:completed.metrics.arrivedAt,finalDistance:completed.metrics.positionX,dropped:after.timing.droppedSimulationTime,rayMisses:after.metrics.rayMisses,maxPoseAge:after.metrics.maxPoseAge,bufferBytes:resumed.buffer.byteLength,paused:true,manualStep:true,resumed:true}));
    }
}finally{client.dispose();await worker.terminate();}
