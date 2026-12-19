import test from 'node:test';
import assert from 'node:assert/strict';
import {openTestWorker} from './fixtures/simulation-worker-node.js';
import {World} from '../src/core/world.js';
import {createWorkerScenePresentation,validateWorkerGameScene} from '../src/core/scene.js';
import {proceduralSource} from '../lab/procedural-source.js';

async function runScene(options,check,configure){
    const scene=await proceduralSource().readScene();
    Object.assign(scene.settings.world,{floatingOrigin:true,originThreshold:64,worldChunkSize:32});
    scene.entities.camera.position=[130,2,-70];
    scene.entities.cube.position=[130,2,-66];
    scene.entities.cube.components.collider={enabled:true,type:'sphere',radius:.5};
    scene.entities.cube.components.rigidbody={enabled:true,type:'dynamic'};
    configure?.(scene);
    const world=new World(),mesh={},material={},assets=new Map([['box',mesh],['matte',material]]);
    const renderer={world,meshes:new Set([mesh]),materials:new Set([material]),postprocessing:{temporal:{valid:true}}};
    const p=createWorkerScenePresentation(renderer,scene,{assets,interpolatePhysics:true});
    const {client}=openTestWorker();
    try{
        const ready=await client.request('init',{scene:p.simulationDocument,startPaused:true,options:{...p.simulationOptions,systems:{scripts:false,physics:true,audio:false},...options}});
        Object.assign(client,{targets:ready.targets,fixedHz:ready.fixedHz,interpolatePhysics:true});
        p.bindTargets(ready.targets,ready.poses,ready.morphs);
        const read=async()=>{
            const s=await client.snapshot();
            p.reconcileTopology(s);
            p.apply(s);
            return s;
        };
        await check({p,client,world,renderer,read});
        validateWorkerGameScene({world,root:world.root,renderer},scene,assets);
    }finally{client.dispose();p.dispose({gpuIdle:true});}
    assert.deepEqual(world.origin,[0,0,0]);
    createWorkerScenePresentation(renderer,scene,{assets}).dispose({gpuIdle:true});
}
const position=a=>Array.from(a.transform.updateSimulation().slice(12,15));
test('Worker origin keeps global positions and identity physics parents across edits',()=>runScene({},async({p,world,client,renderer,read})=>{
    const first=await read();
    assert.deepEqual(world.origin,[128,0,-64]);
    assert.equal(renderer.postprocessing.temporal.valid,false);
    const camera=world.guids.get('camera'),cube=world.guids.get('cube');
    assert.deepEqual(position(camera),[2,2,-6]);
    assert.deepEqual(world.toGlobal(position(cube)),[130,2,-66]);
    await client.step();
    await read();
    assert.ok(position(cube)[1]<2);
    await client.editActant('camera',{position:[-130,2,70]});
    await read();
    assert.equal(p.originRevision,2);
    assert.deepEqual(world.origin,[0,0,0]);
    assert.deepEqual(position(camera),[-2,2,6]);
    assert.equal(position(cube)[0],130);
    assert.throws(()=>p.apply(first),/stale/);
}));
test('Skipped shifts reset history even when the offset returns to its original value',()=>runScene({},async({p,world,client,renderer,read})=>{
    const first=await read();
    const broken=structuredClone(first);
    broken.origin=[256,0,0];broken.originRevision=2;
    new Float32Array(broken.buffer)[client.targets.findIndex(t=>t.guid==='camera')*17+1]=NaN;
    assert.throws(()=>p.apply(broken),/matrix/);
    assert.deepEqual(world.origin,first.origin);
    renderer.postprocessing.temporal.valid=true;
    await client.editActant('camera',{position:[128,0,0]});
    await client.editActant('camera',{position:[-128,0,0]});
    const s=await read();
    assert.equal(p.originRevision,3);
    assert.deepEqual(s.origin,first.origin);
    assert.equal(renderer.postprocessing.temporal.valid,false);
    assert.throws(()=>p.syncOrigin({...s,origin:[32,0,0]}),/origin/);
    assert.deepEqual(world.origin,first.origin);
}));
test('Explicit authoring override keeps original coordinates',()=>runScene({floatingOrigin:false},async({world,read})=>{
    await read();
    assert.deepEqual(position(world.guids.get('camera')),[130,2,-70]);
    assert.equal(world.originShifts,0);
}));
test('Physics crossing between frames uses the project grid and publishes the offset on poll',()=>runScene({projectChunkSize:20},async({p,client,world,read})=>{
    await read();
    assert.equal(p.originRevision,0);
    await client.step();
    const poll=await client.request('poll');
    p.reconcileTopology(poll);
    p.syncOrigin(poll);
    assert.deepEqual(world.origin,[60,0,0]);
    await read();
    const global=world.toGlobal(position(world.guids.get('camera')));
    assert.ok(global[0]>64&&global[0]<65);
    assert.equal(world.originShifts,1);
},scene=>{
    scene.settings.world.worldChunkSize=0;
    scene.settings.physics.gravity=[10,0,0];
    const camera=scene.entities.camera;
    camera.position=[63.999,0,0];
    camera.components.collider={enabled:true,type:'sphere',radius:.5};
    camera.components.rigidbody={enabled:true,type:'dynamic'};
}));
