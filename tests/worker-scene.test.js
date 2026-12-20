import test from 'node:test';
import assert from 'node:assert/strict';
import {openTestWorker} from './fixtures/simulation-worker-node.js';
import {World} from '../src/core/world.js';
import {instantiateScene} from '../src/core/scene.js';
import {makeWorkerScene} from '../editor/public/audits/worker-scene-fixture.js';
import {auditWorkerScene} from '../editor/public/audits/worker-scene-audit.js';
const fixture=new URL('../editor/public/audits/worker-scene-fixture.js',import.meta.url).href;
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
    for(const change of ['create','reparent','component','origin']){
        const client=clientFor(),scene=makeWorkerScene();scene.entities['worker-npc'].components.script.bindings[0].attributes.change=change;
        try{
            await client.request('init',{scene,moduleURL:lifecycle,startPaused:true});await assert.rejects(client.step(),/not supported|must belong to managed scene/);
            await assert.rejects(client.snapshot(),/not supported|must belong to managed scene/);await assert.rejects(client.resume(),/not supported|must belong to managed scene/);await client.close();assert.equal(client.closed,true);
        }finally{client.dispose();}
    }
});
test('authored Worker uses the sole revisioned layout without opt-in and retires actors on polls',async()=>{
    const client=clientFor(),scene=makeWorkerScene();scene.entities['worker-npc'].components.script.bindings[0].attributes.change='destroy';
    try{
        const ready=await client.request('init',{scene,moduleURL:lifecycle,startPaused:true});
        assert.equal(ready.topologyRevision,0);assert.equal(ready.targets.length,8);
        const before=await client.snapshot();assert.equal(before.topologyRevision,0);assert.equal(before.targets,undefined);
        await client.step();const poll=await client.exchange(undefined,{capture:false});
        assert.equal(poll.topologyRevision,1);assert.equal(poll.targets.length,7);assert.ok(!poll.targets.some(t=>t.guid==='worker-marker'));assert.equal(poll.buffer,undefined);
        assert.equal((await client.inspectActant('worker-marker')).actant,null);
        const after=await client.snapshot(before.buffer);assert.equal(before.buffer.byteLength,0);assert.equal(after.buffer.byteLength,7*68);assert.equal(after.topologyRevision,1);assert.equal(after.targets,undefined);
    }finally{await client.close();}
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
    const {makeWorkerVisualScene}=await import('../editor/public/audits/worker-scene-fixture.js');
    const scene=makeWorkerVisualScene(),original=JSON.stringify(scene),world=new World(),mesh={},material={},assets=new Map([['box',mesh],['mat',material]]),renderer={world,meshes:new Set([mesh]),materials:new Set([material])};
    const presentation=createWorkerScenePresentation(renderer,scene,{assets}),client=clientFor();
    try{
        assert.equal(presentation.mirrorCount,6);assert.equal(world.actants.size,7);assert.equal([...world.query('render')].length,0);
        assert.deepEqual(presentation.simulationDocument.entities,scene.entities);
        assert.deepEqual(presentation.simulationOptions.renderAssets,[['box','mesh'],['mat','material']]);
        const ready=await client.request('init',{scene:presentation.simulationDocument,moduleURL:fixture,startPaused:true,options:presentation.simulationOptions});Object.assign(client,{targets:ready.targets,fixedHz:ready.fixedHz});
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
    const {makeWorkerVisualScene}=await import('../editor/public/audits/worker-scene-fixture.js');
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
    const {makeWorkerVisualScene}=await import('../editor/public/audits/worker-scene-fixture.js');
    const world=new World(),mesh={},material={},assets=new Map([['box',mesh],['mat',material]]),renderer={world,meshes:new Set([mesh]),materials:new Set([material])};
    const register=world.register.bind(world);world.register=(type,c)=>{register(type,c);if(type==='render')throw Error('injected visual commit failure');};
    assert.throws(()=>createWorkerScenePresentation(renderer,makeWorkerVisualScene(),{assets}),/injected visual commit failure/);
    assert.equal(world.actants.size,1);assert.equal(world.root.children.size,0);assert.equal(world.components.get('render').size,0);assert.equal(world.components.get('light').size,0);assert.equal(renderer.meshes.size,1);assert.equal(renderer.materials.size,1);
});

test('real worker accepts ordered processed input and samples existing rigid interpolation without changing authoritative state',async()=>{
    const {makeWorkerInputScene}=await import('../editor/public/audits/worker-scene-fixture.js');
    const {auditWorkerInput}=await import('../editor/public/audits/worker-scene-audit.js');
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
        const {makeWorkerInputScene}=await import('../editor/public/audits/worker-scene-fixture.js');
        const ready=await client.request('init',{scene:makeWorkerInputScene(),moduleURL:fixture,startPaused:true,options:{remoteInput:true}});Object.assign(client,ready);
        await client.sendInput(sample);await client.pause();const before=await client.snapshot();await client.step();const after=await client.snapshot();
        const o=client.targets.findIndex(t=>t.guid==='worker-npc')*17+1;assert.equal(new Float32Array(before.buffer)[o+12],new Float32Array(after.buffer)[o+12]);assert.equal(new Float32Array(before.buffer)[o+14],new Float32Array(after.buffer)[o+14]);
        await assert.rejects(client.visualSnapshot(),/not enabled/);await client.close();
    }finally{client.dispose();}
});

test('combined input and snapshot request preserves the authoritative step and does not consume edges when busy',async()=>{
    const {makeWorkerInputScene}=await import('../editor/public/audits/worker-scene-fixture.js');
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

test('Worker audio opt-in carries exact state on polls, validates atomically and coalesces voice invalidation across missed images',async()=>{
    const {createWorkerScenePresentation}=await import('../src/core/scene.js');
    const {makeWorkerVisualScene}=await import('../editor/public/audits/worker-scene-fixture.js');
    const scene=makeWorkerVisualScene(),world=new World(),mesh={},material={},assets=new Map([['box',mesh],['mat',material]]),renderer={world,meshes:new Set([mesh]),materials:new Set([material])};
    scene.entities['worker-tip'].components.audioSource={enabled:true,clip:'asset-audio',loop:true,volume:.5};
    scene.entities['worker-marker'].components.audioSource={enabled:true,clip:'asset-audio',loop:true};
    scene.entities['worker-camera'].components.audioListener={enabled:true,target:[1,2,3]};
    const p=createWorkerScenePresentation(renderer,scene,{assets,remoteAudio:true,interpolatePhysics:true}),client=clientFor();
    try{
        const ready=await client.request('init',{scene:p.simulationDocument,moduleURL:fixture,startPaused:true,options:p.simulationOptions});Object.assign(client,ready);p.bindTargets(ready.targets,ready.poses,ready.morphs);
        const initial=await client.snapshot();assert.deepEqual(p.applyAudio(initial.audio),[]);p.apply(initial);
        const tip=world.guids.get('worker-tip'),marker=world.guids.get('worker-marker'),before=tip.transform.updateSimulation().slice();
        assert.equal(marker.active,false);assert.equal(p.audioMatrices.size,3);
        for(let i=0;i<46;i++)await client.step();
        const poll=await client.exchange(undefined,{capture:false});assert.equal(poll.buffer,undefined);assert.equal(poll.timing.fixedFrame,46);
        const invalid=structuredClone(poll.audio);invalid[0].matrix[12]+=5;invalid.at(-1).components.audioSource={enabled:true,volume:2};
        const first=world.guids.get(poll.audio[0].guid),old=p.audioMatrices.get(first).slice();
        assert.throws(()=>p.applyAudio(invalid),/audio/);assert.deepEqual(p.audioMatrices.get(first),old);
        assert.deepEqual(p.applyAudio(poll.audio),[marker]);assert.deepEqual(p.applyAudio(poll.audio),[]);
        assert.throws(()=>p.applyAudio(initial.audio),/audio identity/);assert.equal(marker.active,false);
        assert.deepEqual(tip.transform.updateSimulation(),before);assert.notDeepEqual(p.audioMatrices.get(tip),Array.from(before));
        const exact=await client.snapshot(initial.buffer),values=new Float32Array(exact.buffer);
        for(const entry of exact.audio){const index=ready.targets.findIndex(t=>t.guid===entry.guid);if(entry.active)assert.deepEqual(entry.matrix,Array.from(values.subarray(index*17+1,index*17+17)));}
        const visual=await client.visualSnapshot(exact.buffer,.3);assert.deepEqual(visual.audio,exact.audio);
        await client.close();
    }finally{client.dispose();p.dispose();}
    assert.equal(world.actants.size,1);assert.equal(p.audioMatrices.size,0);
});

// Same fixed layout; rigid hierarchy changes neither create nor replace GPU assets.
test('actual Worker supports rigid reparenting within one managed scene, including disabled parents and camera/collider targets',async()=>{
    const {makeWorkerReparentScene}=await import('../editor/public/audits/worker-scene-fixture.js');
    const {createWorkerScenePresentation}=await import('../src/core/scene.js');
    const world=new World(),mesh={},material={},assets=new Map([['box',mesh],['mat',material]]),renderer={world,meshes:new Set([mesh]),materials:new Set([material])};
    const projection=createWorkerScenePresentation(renderer,makeWorkerReparentScene(),{assets,interpolatePhysics:true,remoteAudio:true}),client=clientFor();
    try{
        const ready=await client.request('init',{scene:projection.simulationDocument,moduleURL:fixture,startPaused:true,options:projection.simulationOptions});Object.assign(client,ready);
        const result=await auditWorkerScene(client,projection.simulationDocument,{presentation:projection,renderer,assets,reparent:true});
        assert.equal(result.reparentCuts,6);assert.equal(result.rejectedPolls,6);assert.equal(result.cutError,0);assert.equal(result.audioError,0);assert.equal(result.audioInvalidations,1);assert.equal(result.maxError,0);assert.equal(result.presentation.maxError,0);assert.equal(result.snapshotBytes,612);assert.equal(renderer.meshes.size,1);assert.equal(renderer.materials.size,1);
        console.log('Worker reparent parity',JSON.stringify(result));
    }finally{try{await client.close();}finally{projection.dispose();}}
    assert.equal(world.actants.size,1);
});

test('Worker World never reassigns issued GUIDs, including transient actors',()=>{
    const world=new World({retireGuids:true});
    const a=world.createActant('retire',true,{guid:'retired-guid'});a.destroy();
    assert.equal(world.guids.has('retired-guid'),false);
    assert.throws(()=>world.createActant('replacement',true,{guid:'retired-guid'}),/already issued/);
    const b=world.createActant('live',true,{guid:'live-guid'});
    assert.throws(()=>world.createActant('replacement',true,{guid:b.guid,replace:b}),/already issued/);
    assert.equal(world.guids.get(b.guid),b);
});

test('actual Worker reconciles rigid creation, destruction, component lifecycle and GPU retirement on polls',async()=>{
    const {createWorkerScenePresentation}=await import('../src/core/scene.js');
    const {makeWorkerTopologyScene}=await import('../editor/public/audits/worker-scene-fixture.js');
    const {Resources}=await import('../src/gpu/resources.js');
    const world=new World(),mesh={},material={},assets=new Map([['box',mesh],['mat',material]]);
    let resolveFence,destructions=0,fences=0,rebuilds=0;
    const device={queue:{onSubmittedWorkDone(){fences++;return new Promise(r=>resolveFence=r);}}},resources=new Resources(device);
    const buffer=resources.track({destroy(){destructions++;}},256,'instance batch');
    const renderer={world,device,resources,meshes:new Set([mesh]),materials:new Set([material]),batches:new Map(),rebuild(){
        rebuilds++;assert.equal(world.guids.has('worker-retired-probe'),false);resources.release(buffer);this.batches.clear();
    }};
    const projection=createWorkerScenePresentation(renderer,makeWorkerTopologyScene(),{assets,remoteAudio:true,interpolatePhysics:true});
    const client=clientFor(),errors=[],removed=[];
    const options={onError:e=>errors.push(e),onRemove:a=>removed.push(a.guid)};
    try{
        const ready=await client.request('init',{scene:projection.simulationDocument,moduleURL:fixture,startPaused:true,options:projection.simulationOptions});
        assert.equal(ready.topologyRevision,0);assert.equal(ready.targets.length,9);projection.bindTargets(ready.targets);
        const initial=await client.snapshot();projection.reconcileTopology(initial,options);projection.applyAudio(initial.audio);projection.apply(initial);
        renderer.batches.set('old',{instances:buffer,items:[world.guids.get('worker-retired-probe').getComponent('render')]});
        await client.step();const first=await client.exchange(undefined,{capture:false});assert.equal(first.topologyRevision,1);assert.equal(first.targets.length,10);assert.equal(first.buffer,undefined);assert.equal(first.audioCommands.commands[0].type,'play');
        projection.reconcileTopology(first,options);projection.applyAudio(first.audio);assert.equal(world.guids.has('worker-dynamic-first'),false);
        await client.step();const second=await client.exchange(undefined,{capture:false});assert.equal(second.topologyRevision,2);assert.equal(second.targets.length,9);assert.equal(second.buffer,undefined);assert.deepEqual(second.audio,[]);assert.equal(projection.reconcileTopology(second,options),1);projection.applyAudio(second.audio);
        assert.deepEqual(removed,['worker-retired-probe']);assert.equal(fences,1);assert.equal(rebuilds,1);assert.equal(resources.bytes,256);assert.equal(resources.retiringBytes,256);assert.equal(destructions,0);assert.equal(projection.audioMatrices.size,0);
        // Simulation and further polls do not await GPU completion.
        await client.step();const third=await client.exchange(undefined,{capture:false});assert.equal(third.topologyRevision,3);assert.equal(third.targets.length,9);assert.ok(third.targets.some(t=>t.guid==='worker-dynamic-second'));assert.ok(!third.targets.some(t=>t.guid==='worker-dynamic-first'));projection.reconcileTopology(third,options);assert.equal(destructions,0);
        const repeated=await client.exchange(undefined,{capture:false});assert.equal(repeated.targets,undefined);assert.equal(projection.reconcileTopology(repeated,options),0);
        assert.throws(()=>projection.reconcileTopology({...third,topologyRevision:4,targets:[...third.targets,{guid:'worker-retired-probe',name:'reuse'}]},options),/retired worker GUID reused/);
        assert.throws(()=>projection.reconcileTopology({...third,topologyRevision:4,targets:[...third.targets,third.targets[0]]},options),/invalid worker topology layout/);
        resolveFence();await resources.waitForRetirements();assert.equal(destructions,1);assert.equal(resources.bytes,0);assert.equal(resources.retiringBytes,0);assert.deepEqual(errors,[]);
        await client.step();const snapshot=await client.snapshot(initial.buffer);assert.equal(snapshot.topologyRevision,3);assert.equal(snapshot.buffer.byteLength,9*68);assert.equal(snapshot.targets,undefined);assert.equal(projection.reconcileTopology(snapshot,options),0);projection.applyAudio(snapshot.audio);projection.apply(snapshot);assert.ok(world.guids.get('worker-marker').active,'script destruction lifecycle');assert.equal(renderer.meshes.size,1);assert.equal(renderer.materials.size,1);
        await client.close();
    }finally{client.dispose();projection.dispose();resources.dispose();}
    assert.equal(world.actants.size,1);assert.equal(destructions,1);
});

test('actual Worker rejects reuse of a retired runtime GUID without publishing a new layout',async()=>{
    const {createWorkerScenePresentation}=await import('../src/core/scene.js'),{makeWorkerTopologyScene}=await import('../editor/public/audits/worker-scene-fixture.js');
    const world=new World(),mesh={},material={},assets=new Map([['box',mesh],['mat',material]]),renderer={world,meshes:new Set([mesh]),materials:new Set([material])};
    const projection=createWorkerScenePresentation(renderer,makeWorkerTopologyScene(true),{assets,remoteAudio:true}),client=clientFor();
    try{
        await client.request('init',{scene:projection.simulationDocument,moduleURL:fixture,startPaused:true,options:projection.simulationOptions});
        await client.step();await client.step();await assert.rejects(client.step(),/GUID already issued/);await assert.rejects(client.snapshot(),/GUID already issued/);await assert.rejects(client.exchange(undefined,{capture:false}),/GUID already issued/);
        await client.close();
    }finally{client.dispose();projection.dispose();}
});

test('dynamic render layout validates every asset and identity before creating mirrors',async()=>{
 const {createWorkerScenePresentation}=await import('../src/core/scene.js'),{makeWorkerVisualTopologyScene}=await import('../editor/public/audits/worker-scene-fixture.js');
 const world=new World(),mesh={},material={},assets=new Map([['box',mesh],['mat',material]]),renderer={world,meshes:new Set([mesh]),materials:new Set([material])};
 const projection=createWorkerScenePresentation(renderer,makeWorkerVisualTopologyScene(),{assets}),client=clientFor();
 try{
  const ready=await client.request('init',{scene:projection.simulationDocument,moduleURL:fixture,startPaused:true,options:projection.simulationOptions});projection.bindTargets(ready.targets);
  const initial=await client.snapshot();projection.reconcileTopology(initial);projection.apply(initial);
  const owners=world.actants.size,revision=world.revision;
  await client.step();const state=await client.exchange(undefined,{capture:false});assert.equal(state.topologyRevision,1);assert.equal(state.buffer,undefined);
  for(const bad of ['unregistered','mat']){
   const targets=structuredClone(state.targets);targets.find(t=>t.guid==='worker-visual-3').render.mesh=bad;
   assert.throws(()=>projection.reconcileTopology({...state,targets}),/worker render asset kind/);
   assert.equal(world.actants.size,owners);assert.equal(world.revision,revision);
  }
  const captured=await client.snapshot();
  for(const offset of [0,1]){
   const buffer=captured.buffer.slice(0),values=new Float32Array(buffer);values[0]=1;values[offset]=NaN;
   assert.throws(()=>projection.reconcileTopology({...state,...captured,targets:state.targets,buffer}),/invalid worker topology matrix/);
   assert.equal(world.actants.size,owners);assert.equal(world.revision,revision);
  }
  projection.reconcileTopology(state);assert.equal(world.actants.size,owners+3);
  const first=world.guids.get('worker-visual-1');assert.equal(first.active,false);assert.equal(first.getComponent('render').mesh,mesh);
  const repeated=await client.exchange(undefined,{capture:false});assert.equal(repeated.targets,undefined);assert.equal(projection.reconcileTopology(repeated),0);
  const snapshot=await client.snapshot(initial.buffer);projection.reconcileTopology(snapshot);projection.apply(snapshot);assert.equal(first.active,true);
  await client.step();projection.reconcileTopology(await client.exchange(undefined,{capture:false}));assert.equal(first.getComponent('render'),undefined);assert.equal(first.destroyed,false);
  await client.step();projection.reconcileTopology(await client.exchange(undefined,{capture:false}));assert.equal(world.guids.get(first.guid),first);assert.equal(first.getComponent('render').material,material);
  await client.step();projection.reconcileTopology(await client.exchange(undefined,{capture:false}));assert.equal(first.destroyed,true);assert.ok(!world.guids.has(first.guid));
  await client.close();
 }finally{client.dispose();projection.dispose();}
 assert.equal(world.actants.size,1);
});

test('dynamic Worker rejects forged logical render handles without publishing a partial layout',async()=>{
 const {createWorkerScenePresentation}=await import('../src/core/scene.js'),{makeWorkerVisualTopologyScene}=await import('../editor/public/audits/worker-scene-fixture.js');
 const world=new World(),mesh={},material={},assets=new Map([['box',mesh],['mat',material]]),renderer={world,meshes:new Set([mesh]),materials:new Set([material])};
 const projection=createWorkerScenePresentation(renderer,makeWorkerVisualTopologyScene(true),{assets}),client=clientFor();
 try{
  const ready=await client.request('init',{scene:projection.simulationDocument,moduleURL:fixture,startPaused:true,options:projection.simulationOptions});projection.bindTargets(ready.targets);
  await assert.rejects(client.step(),/unregistered worker render asset/);await assert.rejects(client.snapshot(),/unregistered worker render asset/);await assert.rejects(client.exchange(undefined,{capture:false}),/unregistered worker render asset/);
  await client.close();
 }finally{client.dispose();projection.dispose();}
 assert.equal(world.actants.size,1);
});

test('shared render resource validation is reused within publication but never across snapshots',async()=>{
    const {createWorkerScenePresentation}=await import('../src/core/scene.js');
    const {makeWorkerVisualScene}=await import('../editor/public/audits/worker-scene-fixture.js');
    const scene=makeWorkerVisualScene(),world=new World(),mesh={},material={},assets=new Map([['box',mesh],['mat',material]]);
    let checks=0;class CountedSet extends Set{has(value){checks++;return super.has(value);}}
    const renderer={world,meshes:new CountedSet([mesh]),materials:new CountedSet([material])};
    const projection=createWorkerScenePresentation(renderer,scene,{assets}),client=clientFor();
    try{
        const ready=await client.request('init',{scene:projection.simulationDocument,moduleURL:fixture,startPaused:true,options:projection.simulationOptions});Object.assign(client,ready);
        projection.bindTargets(ready.targets);const snapshot=await client.snapshot();checks=0;projection.apply(snapshot);
        assert.equal(checks,2);renderer.meshes.delete(mesh);
        assert.throws(()=>projection.apply(snapshot),/resource released/);renderer.meshes.add(mesh);checks=0;projection.apply(snapshot);assert.equal(checks,2);
    }finally{client.dispose();projection.dispose();}
});

test('soak retains all three 100 second windows and exact failure reason even after physics continuity failure',async()=>{
    const {auditWorkerSoak}=await import('../editor/public/audits/worker-scene-audit.js');
    const {assessCheckpoint}=await import('../editor/public/audits/unified-update-audit.js');
    let width=752,height=336;
    const inventory=()=>({trackedBytes:width*height*12,retiringBytes:0,resources:1,categories:{renderTargets:width*height*12},byResource:[{label:'HDR/depth fixture',kind:'texture',category:'renderTargets',width,height,count:1,bytes:width*height*12}]}),memoryReport=()=>({importSourcePendingBytes:0,importDecodedPendingBytes:0});
    let resized=0;const engine={renderer:{resize(){resized++;width=1368;height=610;},resources:{inventory,waitForRetirements:async()=>{}}},memoryReport};
    let calls=0;
    const report=await auditWorkerSoak(engine,new Map(),undefined,{modelNodes:2,joints:1,morphWeights:0,clips:2},{compare:async(e,doc,a,m,o)=>{
        assert.equal(o.windowMs,100000);assert.equal(o.warmupMs,1000);calls++;width=1368;height=610;
        for(const ms of [0,100000])o.onWindowSample(ms,{report:()=>({deltaWorkerBytes:0,snapshotBytes:0,wireSnapshotBytes:0})});
        return {status:'measured',seconds:100,droppedSimulationTime:calls===2?1.423:0,budget:{withinBudget:true},fixedSteps:calls===2?5914:6000,frames:3000};
    }});
    assert.equal(calls,3);assert.equal(resized,3);assert.equal(report.results[0].before.byResource[0].width,1368);assert.equal(report.results[0].released,true);assert.equal(report.seconds,300);assert.equal(report.passed,false);assert.deepEqual(report.results.map(x=>[x.variant,x.passed]),[['static',true],['physics',false],['animated',true]]);assert.equal(report.results[1].checks.continuity,false);assert.equal(report.results[1].checks.release,true);assert.match(report.error,/physics: continuity/);
    assert.equal(assessCheckpoint({workerScene:{soak:{...report,validationError:null}}}).checks.sustainedStability,'fail');
});
