// Isolated snapshot serialization: compare 0.9.72's exact implementation
// against the current UTF-8 bound. No GPU, disk, network or scene traversal.
import assert from 'node:assert/strict';
import { World } from '../src/core/world.js';
import { serializeScene } from '../src/core/scene.js';
import { SCENE_LIMIT } from '../editor/projects.js';
import { snapshotJSON } from '../editor/scenes.js';
function baseline(document){
    const json=JSON.stringify(document);if(new Blob([json]).size>SCENE_LIMIT)throw Error('Escena supera 8 MiB');return json;
}
const percentile=(values,p)=>values.sort((a,b)=>a-b)[Math.ceil(values.length*p)-1];
for(const count of [100,1000,5000,10000]){
    const world=new World(),root=world.createEntity('Escena');
    for(let i=1;i<count;i++)root.addChild(world.createEntity('Áctante '+i));
    const doc=serializeScene(root,{format:'entities'}),expected=baseline(doc),samples=[[],[]];
    for(let i=0;i<35;i++)for(const j of i%2?[1,0]:[0,1]){
        const start=performance.now(),json=(j?snapshotJSON:baseline)(doc),elapsed=performance.now()-start;
        assert.equal(json,expected);if(i>=5)samples[j].push(elapsed);
    }
    console.log(JSON.stringify({count,bytes:Buffer.byteLength(expected),chars:expected.length,blobAllocations:[1,Number(expected.length>Math.floor(SCENE_LIMIT/3))],samples:30,baseline:{p50:percentile(samples[0],.5),p95:percentile(samples[0],.95)},candidate:{p50:percentile(samples[1],.5),p95:percentile(samples[1],.95)}}));
}
