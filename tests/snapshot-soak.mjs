// Wall-time test for the actual Worker and transport; separate from npm test so
// routine regression runs do not require minutes. Browser/GPU soak is in Lab.
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {openTestWorker} from './fixtures/simulation-worker-node.js';
import {makeWorkerScalabilityScene} from '../editor/audits/worker-scene-fixture.js';
const duration=Number(process.argv[2]??60);
if(!Number.isFinite(duration)||duration<3||duration>3600)throw Error('Expected soak seconds (3–3600)');
const results=[],started=performance.now();
for(const variant of ['static','physics','static']){
    const {document}=makeWorkerScalabilityScene(1000,variant),{client,worker}=openTestWorker();
    let state,wireBytes=0,logicalBytes=0,snapshots=0,deltaSnapshots=0,peakWorkerBytes=0,lastFrame=-1;
    const memory=[];
    const sample=()=>{const m=process.memoryUsage();memory.push({ms:performance.now()-start,heapMainBytes:m.heapUsed,rssProcessBytes:m.rss,arrayBuffersMainBytes:m.arrayBuffers,deltaWorkerBytes:state?.deltaWorkerBytes??0});};
    let start;
    try{
        await client.request('init',{scene:document,startPaused:true,options:{renderAssets:[['box','mesh'],['mat','material']]}});
        state=await client.exchange(undefined,{delta:true});await client.resume();start=performance.now();let next=start,nextMemory=start;const initialFrame=state.timing.fixedFrame;
        while(performance.now()-start<duration*1000/3){
            if(performance.now()<next)await delay(Math.max(0,next-performance.now()));
            state=await client.exchange(state.buffer,{delta:true});snapshots++;wireBytes+=state.wireBytes;logicalBytes+=state.buffer.byteLength;
            deltaSnapshots+=Number(state.snapshotEncoding==='delta');peakWorkerBytes=Math.max(peakWorkerBytes,state.deltaWorkerBytes);
            assert.ok(state.timing.fixedFrame>=lastFrame);lastFrame=state.timing.fixedFrame;assert.equal(state.timing.droppedSimulationTime,0);assert.ok(peakWorkerBytes<=4*1024*1024);
            if(performance.now()>=nextMemory){sample();nextMemory=performance.now()+5000;}
            next+=1000/60;if(next<performance.now())next=performance.now();
        }
        await client.pause();sample();const seconds=(performance.now()-start)/1000;
        assert.ok(lastFrame>initialFrame&&snapshots>0);results.push({variant,seconds,snapshots,deltaSnapshots,wireBytes,logicalBytes,peakWorkerBytes,fixedSteps:lastFrame-initialFrame,dropped:state.timing.droppedSimulationTime,memory});
    }finally{await client.close();await worker.terminate();assert.equal(client.deltaBuffer,null);}
}
console.log(JSON.stringify({passed:true,scope:'real Node Worker, wall-time snapshots and physics; no GPU, main heap and process RSS sampled separately; no forced GC',seconds:(performance.now()-started)/1000,results}));
