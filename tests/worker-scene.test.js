import test from 'node:test';
import assert from 'node:assert/strict';
import {openTestWorker} from './fixtures/simulation-worker-node.js';
import {World} from '../src/core/world.js';
import {instantiateScene} from '../src/core/scene.js';
import {makeWorkerScene} from '../editor/audits/worker-scene-fixture.js';
import {auditWorkerScene} from '../editor/audits/worker-scene-audit.js';
const fixture=new URL('../editor/audits/worker-scene-fixture.js',import.meta.url).href;
const clientFor=()=>openTestWorker().client;
test('actual worker loads authored scene with GUIDs, script bindings, physics, nested transforms and camera; parity every step',async()=>{
    const client=clientFor(),scene=makeWorkerScene();
    try{
        const ready=await client.request('init',{scene,moduleURL:fixture,startPaused:true});Object.assign(client,{targets:ready.targets,fixedHz:ready.fixedHz});
        const result=await auditWorkerScene(client,scene);assert.equal(result.passed,true);assert.equal(result.maxError,0);assert.equal(result.comparedSnapshots,61);assert.ok(result.markerActivated&&result.markerDeactivated);console.log('Worker scene parity',JSON.stringify(result));
        await client.resume();await new Promise(r=>setTimeout(r,100));await client.pause();const a=await client.snapshot();await new Promise(r=>setTimeout(r,60));const b=await client.snapshot(a.buffer);assert.equal(b.timing.fixedFrame,a.timing.fixedFrame);assert.equal(a.buffer.byteLength,0);assert.ok(b.timing.fixedFrame>60);
        await client.close();assert.equal(client.closed,true);await assert.rejects(client.snapshot(),/closed/);
    }finally{client.dispose();}
});
test('headless codec refuses unsupported capabilities before changing World',()=>{
    const scene=makeWorkerScene(),world=new World(),engine={world,root:world.root};
    const cases=[
        [s=>s.version=1,/v2 identities/], [s=>s.assets=[{}],/resource manifest/],
        [s=>s.entities['worker-floor'].model={asset:'x'},/native models/],
        [s=>s.entities['worker-floor'].components.render={enabled:true,mesh:'box',material:'mat'},/unsupported headless component render/],
        [s=>s.entities['worker-floor'].components.audioSource={enabled:false},/unsupported headless component audioSource/],
        [s=>s.entities['worker-npc'].components.character.playerInput=true,/input not supported/],
        [s=>s.entities['worker-camera'].components.cameraController.mode='freeFly',/interactive camera/],
        [s=>s.entities['worker-camera'].components.cameraController.target='external',/outside scene/],
        [s=>s.origin=[1,0,0],/origin mismatch/],
    ];
    for(const [mutate,error] of cases){const invalid=structuredClone(scene);mutate(invalid);const revision=world.revision;assert.throws(()=>instantiateScene(engine,invalid),error);assert.equal(world.actants.size,1);assert.equal(world.revision,revision);}
});
test('actual worker rejects unregistered authored script without executing scene',async()=>{
    const client=clientFor();try{await assert.rejects(client.request('init',{scene:makeWorkerScene(),startPaused:true}),/Script no registrado/);}finally{client.dispose();}
});

test('scene can load without any module when it contains no authored scripts',async()=>{
    const client=clientFor(),scene=makeWorkerScene();
    for(const e of Object.values(scene.entities))delete e.components.script;
    try{const ready=await client.request('init',{scene,startPaused:true});assert.equal(ready.targets.length,8);const state=await client.snapshot();assert.equal(state.camera.guid,'worker-camera');await client.close();}finally{client.dispose();}
});
const lifecycle=new URL('./fixtures/worker-scene-lifecycle.js',import.meta.url).href;
test('step with pre-pause debt advances only one step at unit scale',async()=>{
    const client=clientFor();try{
        await client.request('init',{moduleURL:lifecycle,startPaused:true});const before=await client.snapshot(),after=await client.step();
        assert.equal(after.timing.fixedFrame,1);assert.ok(Math.abs(after.timing.physicsDebt-before.timing.physicsDebt)<1e-9);assert.equal(after.timing.droppedSimulationTime,0);
    }finally{await client.close();}
});
test('unsupported runtime structural changes fail without publishing a partial snapshot',async()=>{
    for(const change of ['create','reparent','destroy','component','origin']){
        const client=clientFor(),scene=makeWorkerScene();scene.entities['worker-npc'].components.script.bindings[0].attributes.change=change;
        try{
            await client.request('init',{scene,moduleURL:lifecycle,startPaused:true});await assert.rejects(client.step(),/not supported/);
            await assert.rejects(client.snapshot(),/not supported/);await assert.rejects(client.resume(),/not supported/);await client.close();assert.equal(client.closed,true);
        }finally{client.dispose();}
    }
});
test('graceful endpoint close invokes trusted lifecycle exactly once',async()=>{
    const {createSimulationEndpoint}=await import('../src/core/simulation-worker-runtime.js');const {events}=await import(lifecycle);events.length=0;
    let result;const endpoint=createSimulationEndpoint(message=>{result=message;});
    try{
        await endpoint.receive({id:1,type:'init',scene:makeWorkerScene(),moduleURL:lifecycle,startPaused:true});assert.equal(result.ok,true);
        await endpoint.receive({id:2,type:'step'});assert.equal(result.ok,true);assert.deepEqual(events,['initialize','enable']);
        await endpoint.receive({id:3,type:'close'});assert.equal(result.ok,true);assert.deepEqual(events,['initialize','enable','disable','destroy']);
        endpoint.dispose();assert.deepEqual(events,['initialize','enable','disable','destroy']);
    }finally{endpoint.dispose();}
});

test('actual Worker projects only visual mirrors, with renderer-owned resource references and exact nested matrices',async()=>{
    const {createWorkerScenePresentation}=await import('../src/core/scene.js');
    const {makeWorkerVisualScene}=await import('../editor/audits/worker-scene-fixture.js');
    const scene=makeWorkerVisualScene(),original=JSON.stringify(scene),world=new World(),mesh={},material={},assets=new Map([['box',mesh],['mat',material]]),renderer={world,meshes:new Set([mesh]),materials:new Set([material])};
    const presentation=createWorkerScenePresentation(renderer,scene,{assets}),client=clientFor();
    try{
        assert.equal(presentation.mirrorCount,6);assert.equal(world.actants.size,7);assert.equal([...world.query('render')].length,0);
        assert.ok(Object.values(presentation.simulationDocument.entities).every(e=>!e.components.render&&!e.components.light));
        const ready=await client.request('init',{scene:presentation.simulationDocument,moduleURL:fixture,startPaused:true});Object.assign(client,{targets:ready.targets,fixedHz:ready.fixedHz});
        const result=await auditWorkerScene(client,presentation.simulationDocument,{presentation,renderer,assets});
        assert.equal(result.maxError,0);assert.equal(result.presentation.maxError,0);assert.equal(result.presentation.sharedAssets,true);assert.equal(JSON.stringify(scene),original);
        assert.equal([...world.query('render')].length,3);assert.equal([...world.query('light')].length,1);assert.equal(renderer.meshes.size,1);assert.equal(renderer.materials.size,1);
        console.log('Worker scene visual parity',JSON.stringify(result));
        const state=await client.snapshot(),before=world.guids.get('worker-tip').transform.updateSimulation().slice();
        const invalid=structuredClone(state),values=new Float32Array(invalid.buffer);values[client.targets.findIndex(t=>t.guid==='worker-tip')*17+13]+=1;values[client.targets.findIndex(t=>t.guid==='worker-marker')*17]=2;
        assert.throws(()=>presentation.apply(invalid),/invalid presentation matrix/);assert.deepEqual(world.guids.get('worker-tip').transform.updateSimulation(),before);
        assert.throws(()=>presentation.apply({...state,timing:{fixedFrame:59}}),/stale/);
        assert.throws(()=>presentation.apply({...state,camera:{...state.camera,projection:{near:5,far:1,fov:60}}}),/camera projection/);
        renderer.meshes.delete(mesh);assert.throws(()=>presentation.apply(state),/resource released/);renderer.meshes.add(mesh);
        assert.equal(presentation.apply(state).guid,'worker-camera');
        await client.close();
    }finally{client.dispose();presentation.dispose();}
    assert.equal(world.actants.size,1);assert.equal(renderer.meshes.size,1);assert.equal(renderer.materials.size,1);presentation.dispose();assert.throws(()=>presentation.apply({}),/unavailable/);
});
test('visual projection validates ownership and unsupported capabilities before touching World',async()=>{
    const {createWorkerScenePresentation}=await import('../src/core/scene.js');
    const {makeWorkerVisualScene}=await import('../editor/audits/worker-scene-fixture.js');
    const world=new World(),mesh={},material={},assets=new Map([['box',mesh],['mat',material]]),renderer={world,meshes:new Set([mesh]),materials:new Set([material])};
    const cases=[
        [s=>s.entities['worker-tip'].components.render.mesh='absent',/missing render asset/],
        [s=>s.entities['worker-tip'].components.render.mesh='mat',/wrong kind/],
        [s=>s.entities['worker-floor'].model={asset:'box'},/native models/],
        [s=>s.entities['worker-tip'].components.audioSource={enabled:false},/unsupported headless component/],
        [s=>s.entities['worker-npc'].components.character.playerInput=true,/input not supported/],
        [s=>s.assets=[{}],/resource manifest/],
    ];
    for(const [mutate,error] of cases){const scene=makeWorkerVisualScene();mutate(scene);const revision=world.revision;assert.throws(()=>createWorkerScenePresentation(renderer,scene,{assets}),error);assert.equal(world.actants.size,1);assert.equal(world.revision,revision);}
    const scene=makeWorkerVisualScene(),p=createWorkerScenePresentation(renderer,scene,{assets});
    try{assert.throws(()=>createWorkerScenePresentation(renderer,scene,{assets}),/GUID already in use/);assert.throws(()=>p.bindTargets([]),/identities mismatch/);assert.throws(()=>p.apply({}),/unavailable/);}finally{p.dispose();}
});

test('visual projection rolls back a failed commit without releasing caller resources',async()=>{
    const {createWorkerScenePresentation}=await import('../src/core/scene.js');
    const {makeWorkerVisualScene}=await import('../editor/audits/worker-scene-fixture.js');
    const world=new World(),mesh={},material={},assets=new Map([['box',mesh],['mat',material]]),renderer={world,meshes:new Set([mesh]),materials:new Set([material])};
    const register=world.register.bind(world);world.register=(type,c)=>{register(type,c);if(type==='render')throw Error('injected visual commit failure');};
    assert.throws(()=>createWorkerScenePresentation(renderer,makeWorkerVisualScene(),{assets}),/injected visual commit failure/);
    assert.equal(world.actants.size,1);assert.equal(world.root.children.size,0);assert.equal(world.components.get('render').size,0);assert.equal(world.components.get('light').size,0);assert.equal(renderer.meshes.size,1);assert.equal(renderer.materials.size,1);
});

test('real worker accepts ordered processed input and samples existing rigid interpolation without changing authoritative state',async()=>{
    const {makeWorkerInputScene}=await import('../editor/audits/worker-scene-fixture.js');
    const {auditWorkerInput}=await import('../editor/audits/worker-scene-audit.js');
    const client=clientFor(),scene=makeWorkerInputScene();
    try{
        const ready=await client.request('init',{scene,moduleURL:fixture,startPaused:true,options:{remoteInput:true,interpolatePhysics:true}});Object.assign(client,ready);
        assert.equal(ready.remoteInput,true);assert.equal(ready.interpolatePhysics,true);
        const result=await auditWorkerInput(client,scene);assert.equal(result.passed,true);assert.equal(result.maxError,0);assert.equal(result.maxVisualError,0);console.log('Worker input and rigid interpolation',JSON.stringify(result));
        await assert.rejects(client.visualSnapshot(undefined,1.5),/fraction/);
        await assert.rejects(client.sendInput({}),/Invalid remote input/);
        const pending=client.snapshot();let consumed=false;
        await assert.rejects(client.sendInput({captureSimulationControls(){consumed=true;}}),/unavailable/);assert.equal(consumed,false);await pending;
        await client.close();
    }finally{client.dispose();}
});

test('remote input state coalesces native-style impulses and clears focus/pause without replay',async()=>{
    const {SimulationInput}=await import('../src/core/input.js');const input=new SimulationInput();
    const sample={focused:true,character:{x:1,z:0,jump:true},camera:{x:1,y:0,z:0,dx:7,dy:-3,wheel:2,buttons:2,locked:false,fast:false}};
    input.accept(sample);input.accept({...sample,character:{x:0,z:1,jump:false}});
    assert.deepEqual(input.readCharacterControls(),{x:0,z:1,jump:true});assert.deepEqual(input.readCharacterControls(),{x:0,z:1,jump:false});
    const a=input.readCameraControls();assert.deepEqual([a.dx,a.dy,a.wheel],[14,-6,4]);assert.deepEqual([input.readCameraControls().dx,input.readCameraControls().dy],[0,0]);
    assert.throws(()=>input.accept({...sample,camera:{...sample.camera,dx:Infinity}}),/Invalid remote/);
    input.accept(sample);input.accept({...sample,focused:false});assert.equal(input.focused(),false);assert.deepEqual(input.readCharacterControls(),{x:0,z:0,jump:false});assert.equal(input.readCameraControls().dx,0);
    const client=clientFor();try{
        const {makeWorkerInputScene}=await import('../editor/audits/worker-scene-fixture.js');
        const ready=await client.request('init',{scene:makeWorkerInputScene(),moduleURL:fixture,startPaused:true,options:{remoteInput:true}});Object.assign(client,ready);
        await client.sendInput(sample);await client.pause();const before=await client.snapshot();await client.step();const after=await client.snapshot();
        const o=client.targets.findIndex(t=>t.guid==='worker-npc')*17+1;assert.equal(new Float32Array(before.buffer)[o+12],new Float32Array(after.buffer)[o+12]);assert.equal(new Float32Array(before.buffer)[o+14],new Float32Array(after.buffer)[o+14]);
        await assert.rejects(client.visualSnapshot(),/not enabled/);await client.close();
    }finally{client.dispose();}
});

test('combined input and snapshot request preserves the authoritative step and does not consume edges when busy',async()=>{
    const {makeWorkerInputScene}=await import('../editor/audits/worker-scene-fixture.js');
    const client=clientFor(),sample={focused:true,character:{x:0,z:1,jump:false},camera:{x:0,y:0,z:0,dx:0,dy:0,wheel:0,buttons:0,locked:false,fast:false}};
    try{
        const ready=await client.request('init',{scene:makeWorkerInputScene(),moduleURL:fixture,startPaused:true,options:{remoteInput:true,interpolatePhysics:true}});Object.assign(client,ready);
        const initial=await client.snapshot(),pending=client.exchange(initial.buffer,{input:sample});let consumed=0;
        await assert.rejects(client.exchange(undefined,{input:{captureSimulationControls(){consumed++;return sample;}}}),/unavailable/);assert.equal(consumed,0);
        const combined=await pending;assert.equal(combined.timing.fixedFrame,0);assert.equal(initial.buffer.byteLength,0);
        const retained=combined.buffer.byteLength,poll=await client.exchange(combined.buffer,{input:sample,capture:false});
        assert.equal(poll.timing.fixedFrame,0);assert.equal(poll.buffer,undefined);assert.equal(combined.buffer.byteLength,retained);
        await assert.rejects(client.exchange(combined.buffer,{visual:true,capture:false}),/requires a snapshot/);
        await client.step();const next=await client.exchange(combined.buffer,{visual:true});assert.equal(next.timing.fixedFrame,1);assert.equal(next.visual,true);
        const exact=await client.snapshot(next.buffer),offset=client.targets.findIndex(t=>t.guid==='worker-npc')*17;
        assert.ok(Math.hypot(new Float32Array(exact.buffer)[offset+13],new Float32Array(exact.buffer)[offset+15])>0);
        await assert.rejects(client.exchange(undefined,{input:{}}),/Invalid remote input/);
        assert.equal((await client.snapshot(exact.buffer)).timing.fixedFrame,1);
    }finally{await client.close();}
});
