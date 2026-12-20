import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EditorProjects } from '../tools/editor-projects.js';
import { World } from '../src/core/world.js';
import { serializeScene } from '../src/core/scene.js';
import { SceneManager } from '../src/core/scene-manager.js';
import { ScriptSystem } from '../src/core/scripts.js';
import { Physics } from '../src/physics/physics.js';
import { openProjectGame } from '../src/assets/project-game.js';

function scene(name){const world=new World(),root=world.createActant(name),cam=world.createActant('Camera');root.addChild(cam);cam.addComponent('camera');return serializeScene(root,{format:'entities'});}
async function fixture(t){
    const base=await mkdtemp(join(tmpdir(),'xe-export-'));t.after(()=>rm(base,{recursive:true,force:true}));
    const service=new EditorProjects(base),p=await service.run('create',{base,name:'Game',document:scene('Main')});
    const call=(op,data={})=>service.run(op,{project:p.path,...data});
    await call('sceneCreate',{name:'Second.json',document:scene('Second')});
    return {p,call,settings:{name:'Build',startScene:'Main.json',scenes:['Main.json','Second.json'],settings:{quality:'performance',fps:30,resolution:[360,640],touch:true}}};
}
test('exports exact declared scenes and dependencies, never overwrites, leaves source intact and rolls back failures',async t=>{
    const {p,call,settings}=await fixture(t);
    const used=await call('assetCreate',{name:'Used',kind:'material'}),unused=await call('assetCreate',{name:'Unused',kind:'material'});
    const doc=scene('Main');doc.entities[doc.root].components.render={mesh:'box',material:used.id};doc.editorViewport={position:[1,2,3],rotation:[0,0,0]};
    await call('sceneSave',{name:'Main.json',document:doc});
    const source=join(p.path,'scenes','Main.json'),before=await readFile(source);
    const result=await call('gameExport',settings),manifest=JSON.parse(await readFile(join(result.path,'game.json')));
    assert.deepEqual(manifest.settings,settings.settings);assert.deepEqual(manifest.scenes,settings.scenes);
    assert.deepEqual(manifest.assets,{[used.id]:'Used.mat'});assert.equal(result.assets,1);
    assert.deepEqual(await readFile(join(result.path,'assets','Used.mat')),await readFile(join(p.path,'assets','Used.mat')));
    assert.deepEqual(await readFile(source),before);assert.equal(Object.hasOwn(JSON.parse(await readFile(join(result.path,'scenes','Main.json'))),'editorViewport'),false);
    for(const path of ['editor','tests','assets/Unused.mat','AGENTS.md'])await assert.rejects(stat(join(result.path,path)),{code:'ENOENT'});
    await assert.rejects(call('gameExport',settings),{code:'EEXIST'});await assert.rejects(call('gameExport',{...settings,name:'../bad'}),/Invalid/);
    await assert.rejects(call('gameExport',{...settings,name:'Missing',scenes:['Main.json','missing.json']}));
    assert.deepEqual(await readdir(join(p.path,'exports')),['Build']);
    const script=await call('assetCreate',{kind:'script',name:'Untrusted'});doc.entities[doc.root].components.script={asset:script.id};await call('sceneSave',{name:'Main.json',document:doc});
    await assert.rejects(call('gameExport',{...settings,name:'Untrusted'}),/trusted registration/);assert.deepEqual(await readdir(join(p.path,'exports')),['Build']);
    assert.ok(unused.id);
});

// Real world, physics, codec and SceneManager; only allocations, fetch and browser input simulated.
function fakeEngine(){
    const world=new World(),renderer={meshes:new Set(),materials:new Set(),resourcePolicy:{streamingSourceBudget:()=>32*1024*1024},createMesh(){const mesh={};this.meshes.add(mesh);return mesh;},createMaterial(){const material={};this.materials.add(material);return material;},setCanvasResolution(w,h){this.resolution=[w,h];}};
    const engine={world,root:world.root,renderer,physics:new Physics(world),camera:null,running:false,input:{setTouchControls(v){this.touch=v;}},stop(){this.running=false;},start(){this.running=true;},async dispose(){this.disposed=true;renderer.meshes.clear();renderer.materials.clear();}};
    engine.scripts=new ScriptSystem(engine);engine.scenes=new SceneManager(engine);return engine;
}
// Package URL adapter and real simulation thread; no local gameplay fallback.
async function packageHarness(t,packagePath){
    const {openTestWorker}=await import('./fixtures/simulation-worker-node.js'),{WorkerSceneSession}=await import('../src/core/worker-scene-session.js'),{Clock}=await import('../src/core/clock.js'),{AudioSystem}=await import('../src/audio/audio.js'),{pathToFileURL}=await import('node:url');
    const previousWorker=globalThis.Worker,previousLocation=Object.getOwnPropertyDescriptor(globalThis,'location'),previousFetch=globalThis.fetch,threads=[];
    Object.defineProperty(globalThis,'location',{configurable:true,value:new URL('https://package.invalid/')});
    globalThis.Worker=class{constructor(){const bridge=openTestWorker();threads.push(bridge.worker);const proxy=bridge.client.worker,post=proxy.postMessage;proxy.postMessage=(message,transfer)=>{if(message.moduleURL)message={...message,moduleURL:pathToFileURL(join(packagePath,'game-scripts.js')).href};post(message,transfer);};return proxy;}};
    globalThis.fetch=async url=>{try{return new Response(await readFile(join(packagePath,...new URL(url).pathname.split('/').filter(Boolean).map(decodeURIComponent))));}catch{return new Response('',{status:404});}};
    t.after(async()=>{globalThis.fetch=previousFetch;globalThis.Worker=previousWorker;if(previousLocation)Object.defineProperty(globalThis,'location',previousLocation);else delete globalThis.location;await Promise.all(threads.map(thread=>thread.terminate()));});
    const engine=fakeEngine();engine.renderer.world=engine.world;engine.simulationConfig={fixedHz:60,maxSteps:5,maxDebt:1,timeScale:1,runtimePolicy:"best-effort"};engine.audio=new AudioSystem(engine.world);engine.canSubmitFrame=()=>false;
    let session;engine.openScene=async(doc,options)=>(session=await WorkerSceneSession.open(engine,doc,options));
    const open=allowProjectScripts=>openProjectGame({},'https://package.invalid/game.json',{createEngine:async(_canvas,options)=>{engine.simulationConfig.runtimePolicy=options.runtimePolicy;return engine;},allowProjectScripts});
    return {engine,open,get session(){return session;}};
}
test('native packaged-runtime fixture is admitted by the actual runtime and moves its script actor',async t=>{
    const {fileURLToPath}=await import('node:url');
    const h=await packageHarness(t,fileURLToPath(new URL('../lab/runtime-package/',import.meta.url)));
    // GPU allocations are simulated; scene validation and simulation use the real runtime.
    const game=await h.open(true);
    assert.equal(h.engine.simulationConfig.runtimePolicy,'continuity');
    try{
        const actor=game.inspectorTargets.find(a=>a.name==='Script actor');assert.ok(actor);
        assert.ok(game.inspectorTargets.some(a=>a.name==='Green cube'));
        assert.equal(h.session.camera.name,'Game camera');
        const report=game.presentation();assert.equal(report.camera,h.session.camera.guid);assert.deepEqual(report.cameraView.eye,[0,0,-4]);assert.ok(report.cameraView.target[2]>-4);assert.equal(report.renderState.actants,h.engine.world.actants.size);
        const before=(await game.inspectActant(actor.guid)).actant.transform.position[0];
        await game.step();
        const after=(await game.inspectActant(actor.guid)).actant.transform.position[0];
        assert.ok(after>before,`${before} -> ${after}`);
    }finally{await game.dispose();await h.engine.audio.dispose();}
    assert.equal(h.engine.world.actants.size,1);
});

test('standalone package loads and transitions 100 times, rejects invalid scene and disposes',async t=>{
    const {call,settings}=await fixture(t),result=await call('gameExport',settings);
    const h=await packageHarness(t,result.path),{engine}=h,game=await h.open(false);
    assert.deepEqual(engine.renderer.resolution,[360,640]);assert.equal(engine.input.touch,true);
    assert.equal(game.manifest.version,2);assert.equal(Object.hasOwn(game.manifest.settings,'execution'),false);
    const initial=engine.world.actants.size;
    for(let i=0;i<100;i++){
        const before=h.session,next=await game.load(i%2?'Main.json':'Second.json');
        assert.ok(before.closed);assert.ok(next.client.targets.some(a=>a.name===(i%2?'Main':'Second')));assert.equal(engine.world.actants.size,initial);assert.equal(engine.scenes.loaded.length,0);await game.step();
    }
    const before=h.session;
    await assert.rejects(game.load('../Main.json'),/not included/);assert.equal(h.session,before);
    const invalid=JSON.parse(await readFile(join(result.path,'scenes','Second.json')));delete invalid.entities[Object.keys(invalid.entities).find(id=>id!==invalid.root)].components.camera;
    await writeFile(join(result.path,'scenes','Second.json'),JSON.stringify(invalid));
    await assert.rejects(game.load('Second.json'),/active camera/);assert.equal(h.session,before);assert.equal(before.closed,false);assert.equal(engine.world.actants.size,initial);await game.step();
    await game.dispose();await game.dispose();await engine.audio.dispose();assert.equal(engine.world.actants.size,1);assert.equal(engine.renderer.meshes.size,0);assert.equal(engine.renderer.materials.size,0);assert.equal(engine.running,false);
});
test('explicit backup survives edits and recovery never overwrites original scene',async t=>{
    const {p,call}=await fixture(t),source=join(p.path,'scenes','Main.json'),before=await readFile(source);
    assert.deepEqual(await call('sceneBackups'),[]);
    const backup=await call('sceneBackup',{name:'Main.json'});
    assert.deepEqual(await readFile(join(p.path,'backups',backup.name)),before);
    assert.equal((await call('sceneBackups')).length,1);
    await call('sceneSave',{name:'Main.json',document:scene('Modified')});const after=await readFile(source);
    await call('sceneRecover',{backup:backup.name,name:'Recovered.json'});
    assert.equal(JSON.parse(await readFile(join(p.path,'scenes','Recovered.json'))).entities[JSON.parse(before).root].name,'Main');
    await assert.rejects(call('sceneRecover',{backup:backup.name,name:'Main.json'}),{code:'EEXIST'});
    assert.deepEqual(await readFile(source),after);
    await assert.rejects(call('sceneRecover',{backup:'../outside.json',name:'Bad.json'}),/Invalid/);
});

test('HUD and touch settings survive export; validation rejects invalid edits',async t=>{
    const {call,settings}=await fixture(t),hud=[{id:'score',type:'text',text:'Score',anchor:'top-left',x:.05,y:.05,width:.4},{id:'button',type:'button',text:'Pause',anchor:'bottom-right',x:.95,y:.95,width:.2,action:'pause'}],touchLayout={moveEnd:.4,jumpStart:.8,jumpTop:.6,radius:48};
    const info=await call('projectSettings',{settings:{hud,touchLayout}});assert.deepEqual(info.hud,hud);assert.deepEqual(info.touchLayout,touchLayout);
    await assert.rejects(call('projectSettings',{settings:{hud:[...hud,hud[0]]}}),/Invalid HUD/);
    await assert.rejects(call('projectSettings',{settings:{touchLayout:{moveEnd:.9}}}),/Invalid touch/);
    const result=await call('gameExport',settings),manifest=JSON.parse(await readFile(join(result.path,'game.json')));assert.deepEqual(manifest.hud,hud);assert.deepEqual(manifest.touchLayout,touchLayout);
});

test('reference game wins through real physics triggers and resets on reload',async t=>{
    const {createReferenceGame}=await import('../tools/create-reference-game.js');
    const base=await mkdtemp(join(tmpdir(),'xe-reference-'));t.after(()=>rm(base,{recursive:true,force:true}));const result=await createReferenceGame(base);
    assert.match(await readFile(join(result.path,'game-scripts.js'),'utf8'),/registerSimulationScripts/);
    const h=await packageHarness(t,result.path),game=await h.open(true);
    const sample={focused:true,character:{x:0,z:1,jump:false},camera:{x:0,y:0,z:0,dx:0,dy:0,wheel:0,buttons:0,locked:false,fast:false}};
    for(let i=0;i<150;i++){await h.session.client.sendInput(sample);await game.step();}
    assert.equal(game.inspectorTargets.filter(a=>/^Crystal [123]$/.test(a.name)).length,0);assert.ok(game.inspectorTargets.some(a=>a.name==='Victory'));
    const old=h.session;await game.load('Main.json');assert.ok(old.closed);assert.equal(game.inspectorTargets.filter(a=>/^Crystal [123]$/.test(a.name)).length,3);assert.equal(game.inspectorTargets.some(a=>a.name==='Victory'),false);
    await game.dispose();await h.engine.audio.dispose();assert.equal(h.engine.world.actants.size,1);
});

test('trusted export packages script entries and relative JS dependencies only after explicit consent',async t=>{
    const {p,call,settings}=await fixture(t),entry=await call('assetCreate',{kind:'script',name:'Logic'}),helper=await call('assetCreate',{kind:'script',name:'Helper'});
    await writeFile(join(p.path,'assets','Logic.js'),'import { value } from "./Helper.js"; import { Script } from "../src/engine.js"; export default class Logic extends Script { static updateHz=5; onUpdate(){this.actant.name=value;this.actant.transform.moveAt(2,0,0).rotateAt(0,1,0).scaleAt(0,.5,0);} }');
    await writeFile(join(p.path,'assets','Helper.js'),'export const value="Loaded script";');
    const doc=scene('Main');doc.entities[doc.root].components.script={enabled:true,bindings:[{asset:entry.id,enabled:true,attributes:{speed:2}}]};await call('sceneSave',{name:'Main.json',document:doc});
    await assert.rejects(call('gameExport',settings),/trusted registration/);
    const result=await call('gameExport',{...settings,trustedScripts:true}),manifest=JSON.parse(await readFile(join(result.path,'game.json')));
    assert.deepEqual(manifest.scripts,[entry.id]);assert.equal(manifest.assets[helper.id],'Helper.js');
    const h=await packageHarness(t,result.path);await assert.rejects(h.open(false),/explicit trust/);
    const game=await h.open(true);for(let i=0;i<60;i++)await game.step();
    const {actant}=await game.inspectActant(doc.root);assert.equal(actant.name,'Loaded script');const tr=actant.transform;assert.ok(Math.abs(tr.position[0]-2)<1e-6);assert.ok(Math.abs(tr.rotation[1]-1)<1e-6);assert.ok(Math.abs(tr.scale[1]-1.5)<1e-6);await game.dispose();await h.engine.audio.dispose();
});

test('preview uses the export package on a separate read-only origin; stop removes it without modifying authored files',async t=>{
    const {p,call,settings}=await fixture(t);
    // The test calls the same project service as the real HTTP editor.
    const service=new EditorProjects();await service.run('open',{path:p.path});
    service.previewOrigins=['http://127.0.0.1:8918'];
    t.after(()=>service.preview?.close());
    const previewCall=(op,data)=>service.run(op,{project:p.path,...data});
    const script=await call('assetCreate',{kind:'script',name:'PreviewLogic'});
    await writeFile(join(p.path,'assets','PreviewLogic.js'),'export default class PreviewLogic {onUpdate(){}}');
    const doc=scene('Main');doc.entities[doc.root].components.script={asset:script.id};await call('sceneSave',{name:'Main.json',document:doc});
    const before=await readFile(join(p.path,'scenes','Main.json'));
    await assert.rejects(previewCall('gamePreview',settings),/trusted registration/);
    const preview=await previewCall('gamePreview',{...settings,trustedScripts:true,settings:{...settings.settings}});
    await assert.rejects(previewCall('gamePreview',{...settings,trustedScripts:true}),/vista previa anterior/);
    assert.notEqual(new URL(preview.url).origin,service.previewOrigins[0]);
    const home=await fetch(preview.url);assert.equal(home.status,200);assert.match(home.headers.get('content-security-policy'),/connect-src 'self'/);assert.match(home.headers.get('content-security-policy'),/frame-ancestors 'none'/);assert.equal(home.headers.get('cross-origin-resource-policy'),'same-origin');assert.match(await home.text(),/game\.js/);
    const manifest=await (await fetch(new URL('game.json',preview.url))).json();assert.deepEqual(manifest.scripts,[script.id]);assert.equal(Object.hasOwn(manifest.settings,'execution'),false);assert.match(await (await fetch(new URL('game-scripts.js',preview.url))).text(),/registerSimulationScripts/);
    const module=await fetch(new URL('src/engine.js',preview.url));assert.equal(module.status,200);assert.equal(module.headers.get('cross-origin-resource-policy'),'same-origin');assert.deepEqual(Buffer.from(await module.arrayBuffer()),await readFile(new URL('../src/engine.js',import.meta.url)));
    for(const path of ['__editor/project','AGENTS.md','../README.md','assets/%2e%2e%2f%2e%2e%2fREADME.md'])assert.equal((await fetch(new URL(path,preview.url))).status,404);
    const denied=await fetch(new URL('__editor/project',preview.url),{method:'POST',headers:{'X-WebGPU-Editor':'1','Content-Type':'application/json'},body:'{}'});assert.equal(denied.status,404);
    const crossClose=await fetch(new URL('__preview/close',preview.url),{method:'POST',headers:{Origin:service.previewOrigins[0]}});assert.equal(crossClose.status,404);
    await previewCall('gamePreviewClose',{id:'wrong'});assert.equal((await fetch(preview.url)).status,200);
    await previewCall('gamePreviewClose',{id:preview.id});await assert.rejects(fetch(preview.url));
    assert.deepEqual(await readFile(join(p.path,'scenes','Main.json')),before);await assert.rejects(stat(join(p.path,'exports')),{code:'ENOENT'});
});

test('selected runtime prefabs package dependencies and register GUIDs once across main scene transitions',async t=>{
    const {p,call,settings}=await fixture(t);
    const material=await call('assetCreate',{kind:'material',name:'SpawnMaterial'});
    const script=await call('assetCreate',{kind:'script',name:'SpawnLogic'});
    await writeFile(join(p.path,'assets','SpawnLogic.js'),'import { Script } from "../src/core/scripts.js"; export default class SpawnLogic extends Script { onUpdate(){this.actant.transform.moveAt(3,0,0);} }');
    const node={parent:-1,name:'Spawned',enabled:true,transform:{position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]},components:[{type:'render',data:{enabled:true,mesh:'box',material:material.id}},{type:'script',data:{enabled:true,asset:script.id}}]};
    const document={version:1,coordinates:'LH-Y-up-Z-forward',origin:[0,0,0],nodes:[node]},source=Buffer.from(JSON.stringify(document));
    const prefab=await call('assetImport',{name:'Spawn.prefab.json',base64:source.toString('base64')});
    const unused=await call('assetImport',{name:'Unused.prefab.json',base64:Buffer.from(JSON.stringify({...document,nodes:[{...node,components:[]}]})).toString('base64')});
    const info=await call('projectSettings',{settings:{runtimePrefabs:[prefab.id]}});assert.deepEqual(info.runtimePrefabs,[prefab.id]);
    await assert.rejects(call('projectSettings',{settings:{runtimePrefabs:[prefab.id,prefab.id]}}),/invalid runtime prefab selection/i);
    await assert.rejects(call('projectSettings',{settings:{runtimePrefabs:[material.id]}}),/Expected runtime prefab/);
    assert.deepEqual((await call('projectInfo')).runtimePrefabs,[prefab.id]);
    await assert.rejects(call('gameExport',settings),/trusted registration/);
    const result=await call('gameExport',{...settings,trustedScripts:true}),manifest=JSON.parse(await readFile(join(result.path,'game.json')));
    assert.deepEqual(manifest.prefabs,[prefab.id]);assert.deepEqual(manifest.scripts,[script.id]);assert.equal(manifest.assets[material.id],'SpawnMaterial.mat');
    assert.equal(manifest.assets[unused.id],undefined);assert.deepEqual(await readFile(join(result.path,'assets','Spawn.prefab.json')),source);
    assert.deepEqual(await readFile(join(p.path,'assets','Spawn.prefab.json')),source);
    const without=await call('gameExport',{...settings,name:'Without',prefabs:[]});
    assert.equal(JSON.parse(await readFile(join(without.path,'game.json'))).prefabs,undefined);
    assert.equal(without.assets,0);
    const spawn=await call('assetCreate',{kind:'script',name:'Spawner'});
    await writeFile(join(p.path,'assets','Spawner.js'),'import { Script } from "xactora"; export default class Spawner extends Script { onUpdate(){if(!this.instance)this.instance=this.engine.scenes.instantiatePrefab('+JSON.stringify(prefab.id)+');} }');
    const workerDoc=scene('Main');workerDoc.entities[workerDoc.root].components.script={enabled:true,asset:spawn.id};await call('sceneSave',{name:'Main.json',document:workerDoc});
    const worker=await call('gameExport',{...settings,name:'Worker',trustedScripts:true,settings:{...settings.settings}});
    const wm=JSON.parse(await readFile(join(worker.path,'game.json')));assert.deepEqual(wm.prefabs,[prefab.id]);assert.deepEqual(wm.scripts,[script.id,spawn.id]);
    assert.match(await readFile(join(worker.path,'game-scripts.js'),'utf8'),/registerSimulationScripts/);
    const {pathToFileURL}=await import('node:url');
    const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
    // Use the packaged registration module and production session in a real
    // Node thread. Only browser URL transport and renderer allocations are mocked.
    const {openTestWorker}=await import('./fixtures/simulation-worker-node.js'),{WorkerSceneSession}=await import('../src/core/worker-scene-session.js'),{Clock}=await import('../src/core/clock.js'),{AudioSystem}=await import('../src/audio/audio.js');
    const previousWorker=globalThis.Worker,previousLocation=Object.getOwnPropertyDescriptor(globalThis,'location'),threads=[];let packagePath=worker.path;
    Object.defineProperty(globalThis,'location',{configurable:true,value:new URL('https://package.invalid/')});
    globalThis.Worker=class{constructor(){const bridge=openTestWorker();threads.push(bridge.worker);const proxy=bridge.client.worker,post=proxy.postMessage;proxy.postMessage=(message,transfer)=>{if(message.moduleURL){assert.equal(message.moduleURL,'https://package.invalid/game-scripts.js');message={...message,moduleURL:pathToFileURL(join(packagePath,'game-scripts.js')).href};}post(message,transfer);};return proxy;}};
    t.after(async()=>{globalThis.Worker=previousWorker;if(previousLocation)Object.defineProperty(globalThis,'location',previousLocation);else delete globalThis.location;await Promise.all(threads.map(thread=>thread.terminate()));});
    globalThis.fetch=async url=>{try{return new Response(await readFile(join(packagePath,...new URL(url).pathname.split('/').filter(Boolean).map(decodeURIComponent))));}catch{return new Response('',{status:404});}};
    const remote=fakeEngine();remote.renderer.world=remote.world;remote.simulationConfig={fixedHz:60,maxSteps:5,maxDebt:1,timeScale:1,runtimePolicy:"best-effort"};remote.audio=new AudioSystem(remote.world);remote.canSubmitFrame=()=>false;
    remote.openScene=(document,options)=>WorkerSceneSession.open(remote,document,options);
    const remoteGame=await openProjectGame({},'https://package.invalid/game.json',{createEngine:async()=>remote,allowProjectScripts:true});
    await remoteGame.step();await remoteGame.step();
    const spawned=[...remote.world.actants.values()].find(actor=>actor.name==='Spawned');assert.ok(spawned);assert.equal(spawned.getComponent('render').material!==undefined,true);assert.ok(spawned.transform.updateSimulation()[12]>0);
    await remoteGame.load('Second.json');assert.ok(spawned.destroyed);assert.equal([...remote.world.actants.values()].some(actor=>actor.name==='Spawned'),false);
    await remoteGame.load('Main.json');await remoteGame.step();const replacement=[...remote.world.actants.values()].find(actor=>actor.name==='Spawned');assert.ok(replacement&&replacement.guid!==spawned.guid);
    await remoteGame.dispose();await remote.audio.dispose();assert.equal(remote.world.actants.size,1);assert.equal(remote.renderer.materials.size,0);
    // Deferred package: the real worker keeps stepping while the asset owner is blocked.
    await writeFile(join(p.path,'assets','Spawner.js'),'import { Script } from "xactora"; export default class Spawner extends Script { onUpdate(){if(!this.instance&&this.engine.scenes.requestPrefab('+JSON.stringify(prefab.id)+'))this.instance=this.engine.scenes.instantiatePrefab('+JSON.stringify(prefab.id)+');} }');
    const lazy=await call('gameExport',{...settings,name:'Deferred',trustedScripts:true,settings:{...settings.settings,deferPrefabs:true}});
    packagePath=lazy.path;let materialReads=0,releaseRead;const gate=new Promise(resolve=>releaseRead=resolve);
    globalThis.fetch=async (url,options)=>{const path=new URL(url).pathname.split('/').filter(Boolean).map(decodeURIComponent);if(path.at(-1)==='SpawnMaterial.mat'){materialReads++;await gate;options?.signal?.throwIfAborted();}try{return new Response(await readFile(join(packagePath,...path)));}catch{return new Response('',{status:404});}};
    const lazyEngine=fakeEngine();lazyEngine.renderer.world=lazyEngine.world;lazyEngine.simulationConfig={fixedHz:60,maxSteps:5,maxDebt:1,timeScale:1,runtimePolicy:"best-effort"};lazyEngine.audio=new AudioSystem(lazyEngine.world);lazyEngine.canSubmitFrame=()=>false;
    let session;lazyEngine.openScene=async(doc,options)=>(session=await WorkerSceneSession.open(lazyEngine,doc,options));
    const lazyGame=await openProjectGame({},'https://package.invalid/game.json',{createEngine:async()=>lazyEngine,allowProjectScripts:true});
    assert.equal(lazyGame.manifest.settings.deferPrefabs,true);assert.equal(materialReads,0);
    await lazyGame.step();await lazyGame.step();await lazyGame.step();
    assert.equal(session.timing.fixedFrame,3);assert.equal(materialReads,1);assert.equal(session.submitted,0);assert.equal([...lazyEngine.world.actants.values()].some(a=>a.name==='Spawned'),false);
    releaseRead();await session.finishPrefabLoad();await lazyGame.step();
    const deferredActor=[...lazyEngine.world.actants.values()].find(a=>a.name==='Spawned');assert.ok(deferredActor);assert.equal(materialReads,1);
    await lazyGame.load('Second.json');assert.ok(deferredActor.destroyed);await lazyGame.load('Main.json');assert.equal(materialReads,1);await lazyGame.step();await session.finishPrefabLoad();await lazyGame.step();
    const deferredReplacement=[...lazyEngine.world.actants.values()].find(a=>a.name==='Spawned');assert.ok(deferredReplacement&&deferredReplacement.guid!==deferredActor.guid);assert.equal(materialReads,2);
    // Repeated scene transitions exercise actual thread lifecycle and ensure
    // deferred resources return to the same baseline instead of accumulating.
    const lazyIssued=new Set([deferredActor.guid,deferredReplacement.guid]),mainOwners=lazyEngine.world.actants.size,mainMaterials=lazyEngine.renderer.materials.size;
    let secondOwners;
    for(let i=0;i<20;i++){
        const old=session;
        await lazyGame.load('Second.json');assert.equal(old.closed,true);assert.equal(lazyEngine.renderer.materials.size,1);
        secondOwners??=lazyEngine.world.actants.size;assert.equal(lazyEngine.world.actants.size,secondOwners);
        await lazyGame.load('Main.json');await lazyGame.step();await session.finishPrefabLoad();await lazyGame.step();
        const next=[...lazyEngine.world.actants.values()].find(a=>a.name==='Spawned');assert.ok(next&&!lazyIssued.has(next.guid));lazyIssued.add(next.guid);
        assert.equal(lazyEngine.world.actants.size,mainOwners);assert.equal(lazyEngine.renderer.materials.size,mainMaterials);
    }
    assert.equal(lazyIssued.size,22);assert.equal(materialReads,22);
    await lazyGame.dispose();await lazyEngine.audio.dispose();assert.equal(lazyEngine.world.actants.size,1);assert.equal(lazyEngine.renderer.materials.size,0);
    // Owner errors are reported explicitly by the same synchronous request API.
    globalThis.fetch=async url=>{const path=new URL(url).pathname.split('/').filter(Boolean).map(decodeURIComponent);if(path.at(-1)==='SpawnMaterial.mat')return new Response('',{status:404});try{return new Response(await readFile(join(packagePath,...path)));}catch{return new Response('',{status:404});}};
    const failedEngine=fakeEngine();failedEngine.renderer.world=failedEngine.world;failedEngine.simulationConfig={fixedHz:60,maxSteps:5,maxDebt:1,timeScale:1,runtimePolicy:"best-effort"};failedEngine.audio=new AudioSystem(failedEngine.world);failedEngine.canSubmitFrame=()=>false;
    failedEngine.openScene=async(doc,options)=>(session=await WorkerSceneSession.open(failedEngine,doc,options));
    const failedGame=await openProjectGame({},'https://package.invalid/game.json',{createEngine:async()=>failedEngine,allowProjectScripts:true});
    await failedGame.step();await session.finishPrefabLoad();await assert.rejects(failedGame.step(),/Runtime prefab preparation failed/);
    await failedGame.dispose();await failedEngine.audio.dispose();assert.equal(failedEngine.world.actants.size,1);
    let cancelled=false;
    globalThis.fetch=async (url,options)=>{const path=new URL(url).pathname.split('/').filter(Boolean).map(decodeURIComponent);if(path.at(-1)==='SpawnMaterial.mat')await new Promise((resolve,reject)=>{const signal=options.signal;const abort=()=>{cancelled=true;reject(signal.reason);};if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});});try{return new Response(await readFile(join(packagePath,...path)));}catch{return new Response('',{status:404});}};
    const cancelEngine=fakeEngine();cancelEngine.renderer.world=cancelEngine.world;cancelEngine.simulationConfig={fixedHz:60,maxSteps:5,maxDebt:1,timeScale:1,runtimePolicy:"best-effort"};cancelEngine.audio=new AudioSystem(cancelEngine.world);cancelEngine.canSubmitFrame=()=>false;
    cancelEngine.openScene=async(doc,options)=>(session=await WorkerSceneSession.open(cancelEngine,doc,options));
    const cancelGame=await openProjectGame({},'https://package.invalid/game.json',{createEngine:async()=>cancelEngine,allowProjectScripts:true});
    await cancelGame.step();session.abort();await cancelGame.dispose();await cancelEngine.audio.dispose();assert.equal(cancelled,true);assert.equal(cancelEngine.world.actants.size,1);assert.equal(cancelEngine.renderer.materials.size,0);
    // Graceful close must interrupt a concurrent drain of an unfinished read.
    // The fetch never completes normally, so waiting for busy before aborting
    // would deadlock. Keep the immediate-abort case above independently covered.
    cancelled=false;
    const drainGame=await openProjectGame({},'https://package.invalid/game.json',{createEngine:async()=>{
        const engine=fakeEngine();engine.renderer.world=engine.world;engine.simulationConfig={fixedHz:60,maxSteps:5,maxDebt:1,timeScale:1,runtimePolicy:"best-effort"};engine.audio=new AudioSystem(engine.world);engine.canSubmitFrame=()=>false;
        engine.openScene=async(doc,options)=>(session=await WorkerSceneSession.open(engine,doc,options));return engine;
    },allowProjectScripts:true});
    let deadline;
    try{
        await drainGame.step();const drain=session.finishPrefabLoad();await Promise.resolve();
        const close=session.close();
        await Promise.race([Promise.all([drain,close]),new Promise((_,reject)=>{deadline=setTimeout(()=>reject(Error('Graceful close waited for blocked prefab I/O')),2000);})]);
        assert.equal(cancelled,true);assert.equal(session.closed,true);assert.equal(session.prefabLoad,null);
    }finally{clearTimeout(deadline);session.abort();await drainGame.dispose();await drainGame.engine.audio.dispose();}
    assert.equal(drainGame.engine.world.actants.size,1);assert.equal(drainGame.engine.renderer.materials.size,0);
    // A scene change cancels an unfinished load. If the next document fails,
    // the previous paused scene must be able to request the same prefab again.
    let blockMaterial=true,missingSecond=true,transitionReads=0,transitionCancels=0;
    globalThis.fetch=async (url,options)=>{
        const path=new URL(url).pathname.split('/').filter(Boolean).map(decodeURIComponent);
        if(path.at(-1)==='Second.json'&&missingSecond)return new Response('',{status:404});
        if(path.at(-1)==='SpawnMaterial.mat'){
            transitionReads++;
            if(blockMaterial)await new Promise((_,reject)=>{const signal=options.signal;const abort=()=>{transitionCancels++;reject(signal.reason);};if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});});
        }
        try{return new Response(await readFile(join(packagePath,...path)));}catch{return new Response('',{status:404});}
    };
    const transitionEngine=fakeEngine();transitionEngine.renderer.world=transitionEngine.world;transitionEngine.simulationConfig={fixedHz:60,maxSteps:5,maxDebt:1,timeScale:1,runtimePolicy:"best-effort"};transitionEngine.audio=new AudioSystem(transitionEngine.world);transitionEngine.canSubmitFrame=()=>false;
    transitionEngine.openScene=async(doc,options)=>(session=await WorkerSceneSession.open(transitionEngine,doc,options));
    const transitionGame=await openProjectGame({},'https://package.invalid/game.json',{createEngine:async()=>transitionEngine,allowProjectScripts:true});
    try{
        await transitionGame.step();const previous=session;
        const failed=assert.rejects(transitionGame.load('Second.json'),/HTTP 404/);
        await Promise.race([failed,new Promise((_,reject)=>{deadline=setTimeout(()=>reject(Error('Scene transition waited for blocked prefab I/O')),2000);})]);clearTimeout(deadline);
        assert.equal(session,previous);assert.equal(previous.closed,false);assert.equal(previous.prefabLoad,null);assert.equal(transitionCancels,1);
        await assert.rejects(previous.client.request('cancelPrefab',{prefab:prefab.id}),/Unexpected runtime prefab cancellation/);
        await assert.rejects(previous.client.request('cancelPrefab',{prefab:null}),/Unexpected runtime prefab cancellation/);
        await transitionGame.step();assert.equal(transitionReads,2);
        missingSecond=false;
        await transitionGame.load('Second.json');assert.equal(previous.closed,true);assert.equal(transitionCancels,2);
        blockMaterial=false;await transitionGame.load('Main.json');await transitionGame.step();await session.finishPrefabLoad();await transitionGame.step();
        assert.equal(transitionReads,3);assert.ok([...transitionEngine.world.actants.values()].some(a=>a.name==='Spawned'));
    }finally{clearTimeout(deadline);session.abort();await transitionGame.dispose();await transitionEngine.audio.dispose();}
    assert.equal(transitionEngine.world.actants.size,1);assert.equal(transitionEngine.renderer.materials.size,0);
    // Mixed scenes may package a fixed native character alongside a rigid catalog.
    const robot=await call('assetImport',{name:'Robot.glb',base64:(await readFile(new URL('../editor/audits/assets/morph-robot.glb',import.meta.url))).toString('base64')});
    const nativeWorld=new World(),native=nativeWorld.createActant('Robot');
    const nativeDoc=serializeScene(native,{format:'entities'}),nativeNode=nativeDoc.entities[nativeDoc.root];
    nativeNode.parent=workerDoc.root;nativeNode.model={asset:robot.id,clip:0};workerDoc.entities[nativeDoc.root]=nativeNode;
    await call('sceneSave',{name:'Main.json',document:workerDoc});
    const mixed=await call('gameExport',{...settings,name:'Mixed',trustedScripts:true,settings:{...settings.settings}});
    const mixedManifest=JSON.parse(await readFile(join(mixed.path,'game.json')));
    assert.deepEqual(mixedManifest.prefabs,[prefab.id]);assert.ok(mixedManifest.assets[robot.id]);
    assert.deepEqual(mixedManifest.scripts,[script.id,spawn.id]);
    assert.deepEqual(JSON.parse(await readFile(join(mixed.path,'scenes','Main.json'))).entities[nativeDoc.root].model,nativeNode.model);
    // A model referenced solely by a catalog prefab must also be packaged.
    const nativePrefab={...document,nodes:[{...node,components:[],model:{asset:robot.id,clip:1}}]};
    const nativeSource=Buffer.from(JSON.stringify(nativePrefab));
    const nativeAsset=await call('assetImport',{name:'Native.prefab.json',base64:nativeSource.toString('base64')});
    delete workerDoc.entities[nativeDoc.root];
    await call('sceneSave',{name:'Main.json',document:workerDoc});
    const nativePackage=await call('gameExport',{...settings,name:'NativeCatalog',prefabs:[nativeAsset.id,prefab.id],trustedScripts:true,settings:{...settings.settings}});
    const nativeManifest=JSON.parse(await readFile(join(nativePackage.path,'game.json')));
    assert.deepEqual(nativeManifest.prefabs,[nativeAsset.id,prefab.id]);assert.ok(nativeManifest.assets[robot.id]);
    assert.deepEqual(await readFile(join(nativePackage.path,'assets','Native.prefab.json')),nativeSource);

});


test('export preflight and shipped worker run without editor, source tree or network dependencies',async t=>{
    const {call,settings}=await fixture(t),{path}=await call('gameExport',settings);
    const {pathToFileURL}=await import('node:url'),{openTestWorker}=await import('./fixtures/simulation-worker-node.js');
    const manifest=JSON.parse(await readFile(join(path,'game.json'))),{validateGameManifest}=await import(pathToFileURL(join(path,'src/assets/project-game.js')).href);
    assert.deepEqual(validateGameManifest(manifest).settings,settings.settings);
    for(const mutate of [m=>m.scenes.push(m.startScene),m=>m.scenes.push('../bad.json'),m=>m.assets.bad='../bad.js',m=>m.modelLinks.bad=['absent'],m=>m.textureDerivatives=['assets/../bad.ktx2'],m=>m.scripts=['absent']]){
        const bad=structuredClone(manifest);mutate(bad);assert.throws(()=>validateGameManifest(bad),/Invalid/);
    }
    const doc=JSON.parse(await readFile(join(path,'scenes',manifest.startScene)));delete doc.assets;
    // Populate a sparse authored roster in the test, without altering package files.
    for(let i=0;i<100;i++){const id='package-delta-'+i;doc.entities[id]={resource_id:id,name:id,parent:doc.root,children:[],enabled:true,position:[i,0,0],rotation:[0,0,0],scale:[1,1,1],components:{}};doc.entities[doc.root].children.push(id);}
    const {client,worker}=openTestWorker(pathToFileURL(join(path,'src/core/simulation-worker-runtime.js')).href);
    try{
        await client.request('init',{scene:doc,startPaused:true});const full=await client.exchange(undefined,{delta:true}),exact=full.buffer.slice();
        const delta=await client.exchange(full.buffer,{delta:true});assert.equal(delta.snapshotEncoding,'delta');assert.deepEqual(delta.buffer,exact);assert.ok(delta.wireBytes<delta.buffer.byteLength/100);await client.step();
    }finally{await client.close();await worker.terminate();}
    // Every declared package file resolves; the previous build remains untouched.
    for(const file of [...manifest.scenes.map(n=>'scenes/'+n),...Object.values(manifest.assets).map(n=>'assets/'+n),...(manifest.textureDerivatives??[])])assert.ok((await stat(join(path,file))).isFile());
});

test('native export preflight adapts authored imports, verifies static dependencies and produces identical builds',async t=>{
    const {p,call,settings}=await fixture(t),entry=await call('assetCreate',{kind:'script',name:'Logic'}),helper=await call('assetCreate',{kind:'script',name:'Helper'});
    const path=join(p.path,'assets','Logic.js');
    const valid='// retained header\nimport { Script as Base } from "xactora";\nimport { value } from "./Helper.js";\nconst literal = /from "xactora"/;\nif (value) /from "xactora"/.test(value);\nexport default class Logic extends Base { onUpdate(){this.actant.name=value;} }\n';
    await writeFile(path,valid);await writeFile(join(p.path,'assets','Helper.js'),'export const value="Ready";');
    const doc=scene('Main');doc.entities[doc.root].components.script={asset:entry.id};await call('sceneSave',{name:'Main.json',document:doc});
    const build=await call('gameExport',{...settings,trustedScripts:true}),second=await call('gameExport',{...settings,name:'Repeat',trustedScripts:true});
    async function contents(root,dir=''){
        const files=new Map();for(const e of await readdir(join(root,dir),{withFileTypes:true})){
            const name=dir?dir+'/'+e.name:e.name;
            if(e.isDirectory())for(const [key,value] of await contents(root,name))files.set(key,value);
            else files.set(name,await readFile(join(root,name)));
        }return files;
    }
    assert.deepEqual(await contents(build.path),await contents(second.path));assert.equal(await readFile(path,'utf8'),valid);
    const shipped=await readFile(join(build.path,'assets','Logic.js'),'utf8');
    assert.match(shipped,/from "\.\.\/src\/engine\.js"/);
    assert.ok(shipped.includes('if (value) /from "xactora"/.test(value);'));
    assert.ok(shipped.includes('const literal = /from "xactora"/;'));
    for(const [name,source] of [['Missing','import "./Missing.js"; export default class Logic {}'],['NoDefault','export class Logic {}'],['WrongExport','import { missing } from "./Helper.js"; export default class Logic {}'],['Syntax','export default class {']]){
        await writeFile(path,source);await assert.rejects(call('gameExport',{...settings,name,trustedScripts:true}),/Script export preflight/);await assert.rejects(stat(join(p.path,'exports',name)),{code:'ENOENT'});
    }
});

test('packaged Worker reports script file, Actant GUID and failing callback',async t=>{
    const {p,call,settings}=await fixture(t),entry=await call('assetCreate',{kind:'script',name:'Faulty'});
    await writeFile(join(p.path,'assets','Faulty.js'),'import {Script} from "xactora"; export default class Faulty extends Script {onUpdate(){throw Error("runtime failure oracle");}}');
    const doc=scene('Fault Actor');doc.entities[doc.root].components.script={enabled:true,bindings:[{asset:entry.id,enabled:true,attributes:{}}]};
    await call('sceneSave',{name:'Main.json',document:doc});
    const result=await call('gameExport',{...settings,trustedScripts:true}),h=await packageHarness(t,result.path),game=await h.open(true);
    try{await assert.rejects(game.step(),error=>error.message.includes('Faulty.js')&&error.message.includes('Fault Actor')&&error.message.includes(doc.root)&&error.message.includes('onUpdate')&&error.message.includes('runtime failure oracle'));}
    finally{await game.dispose();await h.engine.audio.dispose();}
});

test('project runtime settings persist independently and are inherited by packaging',async t=>{
    const {p,call}=await fixture(t);
    const requested={quality:'realistic',fps:120,physicsHz:60,scriptHz:30,resolution:[640,360],adaptiveQuality:false,adaptResolution:false,resolutionScale:.8,minResolutionScale:.55};
    const info=await call('projectSettings',{settings:{gameSettings:requested}});
    assert.deepEqual(info.gameSettings,{...requested,touch:true});
    await assert.rejects(call('projectSettings',{settings:{gameSettings:{quality:'global'}}}),/Perfil/);
    await assert.rejects(call('projectSettings',{settings:{gameSettings:{scriptHz:120}}}),/timing/);
    await assert.rejects(call('projectSettings',{settings:{gameSettings:{minResolutionScale:.9}}}),/interval/);
    await call('projectSettings',{settings:{gameSettings:{fps:30}}});
    const saved=await call('projectInfo');assert.deepEqual(saved.gameSettings,{...requested,fps:30,touch:true});
    const result=await call('gameExport',{name:'ProjectDefaults',startScene:'Main.json',scenes:['Main.json']});
    assert.deepEqual(JSON.parse(await readFile(join(result.path,'game.json'))).settings,saved.gameSettings);
    assert.deepEqual(JSON.parse(await readFile(join(p.path,'Game.xac'))).gameSettings,saved.gameSettings);
});

test('signed editor and independent package expose the same GLB through conditional ranges',async t=>{
 const {createServer}=await import('node:http'),{loadGLBAnimationClips}=await import('../src/assets/glb-data.js');
 const base=await mkdtemp(join(tmpdir(),'xe-seekable-'));t.after(()=>rm(base,{recursive:true,force:true}));
 const service=new EditorProjects(base),doc=scene('Main'),p=await service.run('create',{base,name:'Seekable',document:doc});const call=(op,data={})=>service.run(op,{project:p.path,...data});
 const bytes=await readFile(new URL('../editor/audits/assets/animated-robot.glb',import.meta.url));const model=await call('assetImport',{name:'Robot.glb',base64:bytes.toString('base64')});
 const input=await call('assetRead',{id:model.id,maxBytes:bytes.length,seekableGLB:true});assert.equal(typeof input.assetURL,'string');assert.equal(input.bytes,undefined);assert.equal(input.base64,undefined);
 const server=createServer((req,res)=>service.serveAsset(req,res,new URL(req.url,'http://localhost')).catch(()=>{if(!res.headersSent)res.writeHead(404);res.end();}));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin=`http://127.0.0.1:${server.address().port}`;service.previewOrigins=[origin];t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
 const url=new URL(input.assetURL,origin);assert.equal((await fetch(url)).status,404);const response=await fetch(url,{headers:{'Sec-Fetch-Site':'same-origin',Range:'bytes=0-11'}});assert.equal(response.status,206);assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes.subarray(0,12));
 doc.entities[doc.root].model={asset:model.id};await call('sceneSave',{name:'Main.json',document:doc});const preview=await call('gamePreview',{startScene:'Main.json',scenes:['Main.json']});
 try{const manifest=await (await fetch(new URL('game.json',preview.url))).json(),path=manifest.assets[model.id];assert.ok(path);const actual=new URL('assets/'+path,preview.url);const probe=await fetch(actual,{headers:{Range:'bytes=0-11'}});assert.equal(probe.status,206);assert.deepEqual(Buffer.from(await probe.arrayBuffer()),bytes.subarray(0,12));assert.deepEqual(await loadGLBAnimationClips(actual),await loadGLBAnimationClips(bytes));}finally{await call('gamePreviewClose',{id:preview.id});}
});
