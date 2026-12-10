// Real Worker, authored scalability scene, fixed steps and transferred snapshots.
// CPU only; no changes to the lab fixtures, Clock or acceptance gates.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openTestWorker} from './fixtures/simulation-worker-node.js';
import {makeWorkerScalabilityScene} from '../editor/audits/worker-scene-fixture.js';
const roots=process.argv.slice(2);if(roots.length!==2)throw Error('Two engine roots required');
const stats=s=>{const a=s.slice().sort((x,y)=>x-y);return {p50:a[Math.floor(a.length*.5)],p95:a[Math.ceil(a.length*.95)-1],samples:s};};
for(const count of [1000,2500,5000]){
    const doc=makeWorkerScalabilityScene(count,'physics').document;
    // Headless runtime omits render assets, not bodies or physical support.
    for(const e of Object.values(doc.entities)){delete e.components.render;delete e.components.light;}
    const runs=roots.map(root=>openTestWorker(pathToFileURL(resolve(root,'src/core/simulation-worker-runtime.js')).href));
    const buffers=[null,null],samples=runs.map(()=>({step:[],pack:[],total:[]}));
    try{
        for(const {client} of runs){const ready=await client.request('init',{scene:doc,startPaused:true,options:{interpolatePhysics:true}});Object.assign(client,ready);}
        for(let frame=0;frame<90;frame++){
            const states=[];
            for(const j of [frame%2,1-frame%2]){
                const c=runs[j].client,start=performance.now();await c.step();const stepped=performance.now();
                const s=await c.visualSnapshot(buffers[j]??undefined,.5),end=performance.now();buffers[j]=s.buffer;states[j]=s;
                if(frame>=40){samples[j].step.push(stepped-start);samples[j].pack.push(s.packMs);samples[j].total.push(end-start);}
            }
            assert.equal(states[0].timing.fixedFrame,frame+1);assert.equal(states[1].timing.fixedFrame,frame+1);
            assert.deepEqual(new Uint32Array(states[0].buffer),new Uint32Array(states[1].buffer));
        }
        console.log(JSON.stringify({count,exact:true,steps:90,results:samples.map(x=>Object.fromEntries(Object.entries(x).map(([k,s])=>[k,stats(s)])))}));
    }finally{for(const {client,worker} of runs){await client.close();await worker.terminate();}}
}
