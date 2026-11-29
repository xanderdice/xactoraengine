// Isolated residency bookkeeping A/B: real ProjectResources, synthetic registry.
// No GLB decoding, GPU, HTTP, disk or total editor timing is measured.
// XE_BASELINE_ROOT=/path/to/0.9.76 node tests/editor-residency-benchmark.js
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { ProjectResources } from '../editor/project-resources.js';
const baseline=process.env.XE_BASELINE_ROOT;
if(!baseline)throw Error('Set XE_BASELINE_ROOT to the unmodified 0.9.76 root');
const {ProjectResources:Baseline}=await import(pathToFileURL(resolve(baseline,'editor/project-resources.js')));
const percentile=(a,q)=>[...a].sort((a,b)=>a-b)[Math.ceil(a.length*q)-1];
const engine={renderer:{materials:new Set(),resources:{release(){}}}};
for(const count of [100,1000,5000,10000]){
    const ids=Array.from({length:count},(_,i)=>'asset-'+i);
    const keep=new Set(ids);
    // Built-in render components and audio metadata require no imported GPU residency.
    const document={version:2,entities:Object.fromEntries(ids.map((id,i)=>['node-'+i,{components:{render:{mesh:'box',material:'matte'},audioSource:{clip:id}}}]))};
    for(const scenario of ['allRetained','noResidents']){
        const clients=[Baseline,ProjectResources].map(C=>new C(engine,new Map(),()=>{throw Error('Unexpected read');}));
        if(scenario==='allRetained')for(const client of clients)for(const [i,id] of ids.entries())client.loaded.set(id,{kind:i%2?'model':'material'});
        const samples=[[],[]];
        for(let i=0;i<120;i++)for(const j of i%2?[1,0]:[0,1]){
            const client=clients[j],start=performance.now();
            const result=scenario==='allRetained'?client.releaseExcept(keep):client.releaseUnused(document);
            const elapsed=performance.now()-start;
            if(scenario==='noResidents')assert.deepEqual(result,{before:0,after:0,released:0});
            assert.equal(client.loaded.size,scenario==='allRetained'?count:0);
            if(i>=20)samples[j].push(elapsed);
        }
        console.log(JSON.stringify({count,scenario,samples:100,baseline:{p50:percentile(samples[0],.5),p95:percentile(samples[0],.95)},candidate:{p50:percentile(samples[1],.5),p95:percentile(samples[1],.95)}}));
    }
}
