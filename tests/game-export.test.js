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
test('standalone package loads and transitions 100 times, rejects invalid scene and disposes',async t=>{
    const {call,settings}=await fixture(t),result=await call('gameExport',settings);
    const original=globalThis.fetch;globalThis.fetch=async url=>{
        const path=new URL(url).pathname.split('/').filter(Boolean).map(decodeURIComponent);
        try{return new Response(await readFile(join(result.path,...path)));}catch{return new Response('',{status:404});}
    };t.after(()=>{globalThis.fetch=original;});
    const engine=fakeEngine(),game=await openProjectGame({},'https://test.invalid/game.json',{createEngine:async()=>engine});
    assert.deepEqual(engine.renderer.resolution,[360,640]);assert.equal(engine.input.touch,true);
    const initial=engine.world.actants.size;
    engine.start();
    for(let i=0;i<100;i++){
        const before=engine.scenes.current,root=await game.load(i%2?'Main.json':'Second.json');
        assert.ok(before.destroyed);assert.equal(root.name,i%2?'Main':'Second');assert.equal(engine.world.actants.size,initial);assert.equal(engine.scenes.loaded.length,1);assert.ok(engine.running);
    }
    const before=engine.scenes.current;
    await assert.rejects(game.load('../Main.json'),/not included/);assert.equal(engine.scenes.current,before);
    const invalid=JSON.parse(await readFile(join(result.path,'scenes','Second.json')));delete invalid.entities[Object.keys(invalid.entities).find(id=>id!==invalid.root)].components.camera;
    await writeFile(join(result.path,'scenes','Second.json'),JSON.stringify(invalid));
    await assert.rejects(game.load('Second.json'),/active camera/);assert.equal(engine.scenes.current,before);assert.equal(engine.world.actants.size,initial);assert.equal(engine.world.guids.get(before.guid),before);assert.ok(engine.running);
    await game.dispose();await game.dispose();assert.equal(engine.world.actants.size,1);assert.equal(engine.renderer.meshes.size,0);assert.equal(engine.renderer.materials.size,0);assert.equal(engine.running,false);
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
    const {referenceScene,createReferenceGame}=await import('../tools/create-reference-game.js'),{installReferenceGame}=await import('../tools/reference-game.js');
    const base=await mkdtemp(join(tmpdir(),'xe-reference-'));t.after(()=>rm(base,{recursive:true,force:true}));const result=await createReferenceGame(base);
    assert.match(await readFile(join(result.path,'game.js'),'utf8'),/installReferenceGame/);
    const engine=fakeEngine();engine.fixedSystems=new Set();const assets=new Map([['box',engine.renderer.createMesh()],['sphere',engine.renderer.createMesh()],['matte',engine.renderer.createMaterial()]]);
    const doc=referenceScene(),root=engine.scenes.load(doc,{assets,validateGameplay:true,requireCamera:true});
    const player=[...root.children].find(e=>e.tags.has('player')),hud={setText(){},setProgress(id,v){this.value=v;}};
    const sample=installReferenceGame({engine},hud);engine.physics.setCharacterMove(player,0,1);
    for(let i=0;i<150;i++){for(const fn of engine.fixedSystems)fn();engine.physics.step(1/60);}
    assert.equal(sample.score,3);assert.equal(sample.won,true);assert.equal(hud.value,1);
    const next=engine.scenes.load(doc,{assets,validateGameplay:true,requireCamera:true});assert.ok(root.destroyed);for(const fn of engine.fixedSystems)fn();assert.equal(sample.score,0);assert.equal(sample.won,false);assert.equal(hud.value,0);assert.equal([...next.children].filter(e=>e.tags.has('crystal')).length,3);
    sample.dispose();assert.equal(engine.fixedSystems.size,0);engine.scenes.clear();assert.equal(engine.world.actants.size,1);
});

test('trusted export packages script entries and relative JS dependencies only after explicit consent',async t=>{
    const {p,call,settings}=await fixture(t),entry=await call('assetCreate',{kind:'script',name:'Logic'}),helper=await call('assetCreate',{kind:'script',name:'Helper'});
    await writeFile(join(p.path,'assets','Logic.js'),'import { value } from "./Helper.js"; import { Script } from "../src/engine.js"; export default class Logic extends Script { static updateHz=5; onUpdate(){this.actant.name=value;this.actant.transform.moveAt(2,0,0).rotateAt(0,1,0).scaleAt(0,.5,0);} }');
    await writeFile(join(p.path,'assets','Helper.js'),'export const value="Loaded script";');
    const doc=scene('Main');doc.entities[doc.root].components.script={enabled:true,bindings:[{asset:entry.id,enabled:true,attributes:{speed:2}}]};await call('sceneSave',{name:'Main.json',document:doc});
    await assert.rejects(call('gameExport',settings),/trusted registration/);
    const result=await call('gameExport',{...settings,trustedScripts:true}),manifest=JSON.parse(await readFile(join(result.path,'game.json')));
    assert.deepEqual(manifest.scripts,[entry.id]);assert.equal(manifest.assets[helper.id],'Helper.js');
    const {pathToFileURL}=await import('node:url'),url=pathToFileURL(join(result.path,'game.json'));
    const original=globalThis.fetch;globalThis.fetch=async url=>{try{return new Response(await readFile(new URL(url)));}catch{return new Response('',{status:404});}};t.after(()=>{globalThis.fetch=original;});
    const engine=fakeEngine();await assert.rejects(openProjectGame({},url,{createEngine:async()=>engine}),/explicit trust/);
    engine.clock={step:1/60};const game=await openProjectGame({},url,{createEngine:async()=>engine,allowProjectScripts:true});
    for(let i=0;i<60;i++)engine.scripts.step(1/60);assert.equal(engine.scenes.current.name,'Loaded script');const tr=engine.scenes.current.transform;assert.ok(Math.abs(tr.position[0]-2)<1e-6);assert.ok(Math.abs(tr.rotation[1]-1)<1e-6);assert.ok(Math.abs(tr.scale[1]-1.5)<1e-6);await game.dispose();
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
    const preview=await previewCall('gamePreview',{...settings,trustedScripts:true,settings:{...settings.settings,execution:'worker'}});
    await assert.rejects(previewCall('gamePreview',{...settings,trustedScripts:true}),/vista previa anterior/);
    assert.notEqual(new URL(preview.url).origin,service.previewOrigins[0]);
    const home=await fetch(preview.url);assert.equal(home.status,200);assert.match(home.headers.get('content-security-policy'),/connect-src 'self'/);assert.match(home.headers.get('content-security-policy'),/frame-ancestors http:\/\/127\.0\.0\.1:8918/);assert.equal(home.headers.get('cross-origin-resource-policy'),'cross-origin');assert.match(await home.text(),/game\.js/);
    const manifest=await (await fetch(new URL('game.json',preview.url))).json();assert.deepEqual(manifest.scripts,[script.id]);assert.equal(manifest.settings.execution,'worker');assert.match(await (await fetch(new URL('game-scripts.js',preview.url))).text(),/registerSimulationScripts/);
    const module=await fetch(new URL('src/engine.js',preview.url));assert.equal(module.status,200);assert.equal(module.headers.get('cross-origin-resource-policy'),'same-origin');assert.deepEqual(Buffer.from(await module.arrayBuffer()),await readFile(new URL('../src/engine.js',import.meta.url)));
    for(const path of ['__editor/project','AGENTS.md','../README.md','assets/%2e%2e%2f%2e%2e%2fREADME.md'])assert.equal((await fetch(new URL(path,preview.url))).status,404);
    const denied=await fetch(new URL('__editor/project',preview.url),{method:'POST',headers:{'X-WebGPU-Editor':'1','Content-Type':'application/json'},body:'{}'});assert.equal(denied.status,404);
    const crossClose=await fetch(new URL('__preview/close',preview.url),{method:'POST',headers:{Origin:service.previewOrigins[0]}});assert.equal(crossClose.status,404);
    await previewCall('gamePreviewClose',{id:'wrong'});assert.equal((await fetch(preview.url)).status,200);
    await previewCall('gamePreviewClose',{id:preview.id});await assert.rejects(fetch(preview.url));
    assert.deepEqual(await readFile(join(p.path,'scenes','Main.json')),before);await assert.rejects(stat(join(p.path,'exports')),{code:'ENOENT'});
});
