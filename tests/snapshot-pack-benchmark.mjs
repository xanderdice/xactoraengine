// Internal diagnostic only; run with two extracted trusted engine roots, in either order.
import {pathToFileURL} from 'node:url';import {resolve} from 'node:path';import assert from 'node:assert/strict';
const roots=process.argv.slice(2).map(r=>resolve(r));const load=(r,p)=>import(pathToFileURL(r+'/'+p));
const {makeWorkerScalabilityScene}=await load(roots[0],'editor/audits/worker-scene-fixture.js');
const {openTestWorker}=await load(roots[0],'tests/fixtures/simulation-worker-node.js');
const doc=makeWorkerScalabilityScene(5000,'physics').document;
for(const e of Object.values(doc.entities)){delete e.components.render;delete e.components.light;}
const runs=roots.map(r=>openTestWorker(pathToFileURL(r+'/src/core/simulation-worker-runtime.js').href));
try{
 for(const {client} of runs){const ready=await client.request('init',{scene:doc,startPaused:true,options:{interpolatePhysics:true}});Object.assign(client,ready);}
 const time=[[],[]],buffers=[null,null];for(let i=0;i<110;i++){
 const states=[];for(const j of [i%2,1-i%2]){const c=runs[j].client;await c.step();const s=await c.visualSnapshot(buffers[j]??undefined,.5);buffers[j]=s.buffer;states[j]=s;if(i>=50)time[j].push(s.packMs);}
 assert.deepEqual(new Uint32Array(states[0].buffer),new Uint32Array(states[1].buffer));
 }
 console.log(JSON.stringify(roots.map((root,i)=>{const a=time[i].sort((a,b)=>a-b);return {root,p50:a[Math.floor(a.length*.5)],p95:a[Math.floor(a.length*.95)],samples:a.length}})));
}finally{for(const {client,worker} of runs){await client.close();await worker.terminate();}}
