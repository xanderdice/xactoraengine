// Developer-only CPU projection A/B. A real authored Worker supplies the
// roster and base snapshot; deterministic matrix changes exercise the actual
// consumer and Transform updates without WebGPU or changed certification gates.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openTestWorker} from './fixtures/simulation-worker-node.js';
import {makeWorkerScalabilityScene} from '../editor/audits/worker-scene-fixture.js';
const roots=process.argv.slice(2);if(roots.length!==2)throw Error('Two engine roots required');
const load=(root,path)=>import(pathToFileURL(resolve(root,path)));
const stats=xs=>{const a=xs.slice().sort((x,y)=>x-y);return {p50:a[Math.floor(a.length*.5)],p95:a[Math.ceil(a.length*.95)-1],samples:xs};};
for(const count of [1000,2500,5000]){
    const scene=makeWorkerScalabilityScene(count,'physics').document,fixtures=[];
    const {client,worker}=openTestWorker();
    try{
        for(const root of roots){
            const {World}=await load(root,'src/core/world.js'),{createWorkerScenePresentation}=await load(root,'src/core/scene.js');
            const world=new World(),mesh={},material={},assets=new Map([['box',mesh],['mat',material]]);
            const projection=createWorkerScenePresentation({world,meshes:new Set([mesh]),materials:new Set([material])},scene,{assets,interpolatePhysics:true});
            fixtures.push({world,projection});
        }
        const p=fixtures[0].projection,ready=await client.request('init',{scene:p.simulationDocument,options:p.simulationOptions,startPaused:true});
        for(const f of fixtures)f.projection.bindTargets(ready.targets,ready.poses,ready.morphs);
        const state=await client.snapshot(),values=new Float32Array(state.buffer),initial=values.slice();
        const pairs=[...fixtures[0].world.guids].filter(([,a])=>a!==fixtures[0].world.root).map(([guid,a])=>[a.transform,fixtures[1].world.guids.get(guid).transform]);
        for(const scenario of ['translation','mixed']){
            const samples=fixtures.map(()=>[]);
            for(let frame=0;frame<80;frame++){
                const frameID=scenario==='translation'?frame:80+frame;
                for(let i=3;i<count;i++){
                    const o=i*17;values[o+13]=initial[o+13]+frameID*.03125;
                    values[o+14]=initial[o+14]+frameID*.0078125;
                    values[o+1]=scenario==='mixed'&&i%3===0?initial[o+1]+(frame%7)*.015625:initial[o+1];
                }
                state.timing.fixedFrame=frameID;
                for(const j of [frame%2,1-frame%2]){
                    const {world,projection}=fixtures[j],start=performance.now();
                    projection.apply(state);
                    for(const a of world.actants.values())a.transform.updateSimulation();
                    if(frame>=30)samples[j].push(performance.now()-start);
                }
                for(const [a,b] of pairs){for(let k=0;k<16;k++)if(!Object.is(a.world[k],b.world[k]))throw Error('Matrix parity');assert.equal(a.simulationVersion,b.simulationVersion);}
            }
            console.log(JSON.stringify({count,scenario,exact:true,results:samples.map(stats)}));
        }
    }finally{for(const f of fixtures)f.projection.dispose();await client.close();await worker.terminate();}
}
