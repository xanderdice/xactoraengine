import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {EditorProjects} from '../editor/editor-projects.js';
import {World} from '../src/core/world.js';
import {serializeScene} from '../src/core/scene.js';

async function fixture(t){
    const base=await mkdtemp(join(tmpdir(),'xactora-play-'));
    t.after(()=>rm(base,{recursive:true,force:true}));
    const world=new World(),root=world.createActant('Game'),camera=world.createActant('Camera');
    root.addChild(camera);camera.addComponent('camera');
    const document=serializeScene(root,{format:'entities'});
    const projects=new EditorProjects(base),project=await projects.run('create',{base,name:'Preview',document});
    const call=(op,data={})=>projects.run(op,{project:project.path,...data});
    const server=createServer((req,res)=>{
        projects.servePlay(req,res,new URL(req.url,'http://localhost')).catch(()=>{if(!res.headersSent)res.writeHead(404);res.end();});
    });
    server.listen(0,'127.0.0.1');await once(server,'listening');
    t.after(()=>new Promise(resolve=>server.close(resolve)));
    return {call,project,document,base:`http://127.0.0.1:${server.address().port}`};
}
test('Play reads saved scene and assets without exporting or modifying source',async t=>{
    const {call,project,document,base}=await fixture(t);
    const script=await call('assetCreate',{kind:'script',name:'Actor'});
    document.entities[document.root].components.script={asset:script.id};
    await call('sceneSave',{name:'Main.json',document});
    const original=await readFile(join(project.path,'scenes','Main.json'));
    const {id,scene}=await call('playSession',{scene:'Main.json'});
    const prefix=`${base}/__play/${id}`;
    const manifest=await (await fetch(prefix+'/game.json')).json();
    assert.equal(manifest.version,2);assert.equal(manifest.startScene,scene);
    assert.ok(manifest.scripts.includes(script.id));
    const loaded=await (await fetch(prefix+'/scenes/Main.json')).json();
    assert.equal(loaded.entities[loaded.root].components.script.asset,script.id);
    assert.equal(loaded.editorViewport,undefined);
    const module=await fetch(prefix+'/game-scripts.js');
    assert.equal(module.status,200);assert.match(module.headers.get('content-type'),/javascript/);
    const registrationSource=await module.text();
    assert.match(registrationSource,/registerSimulationScripts/);
    assert.match(registrationSource,/from '\/build\/xactora-engine\.min\.js'/);
    assert.doesNotMatch(registrationSource,/['"]\/src\//);
    const scriptResponse=await fetch(prefix+'/assets/'+manifest.assets[script.id]);
    assert.equal(scriptResponse.status,200);assert.match(scriptResponse.headers.get('content-type'),/javascript/);
    assert.match(await scriptResponse.text(),/\/build\/xactora-engine\.min\.js/);
    assert.doesNotMatch(await (await readFile(join(project.path,'assets',manifest.assets[script.id]),'utf8')),/\/build\/xactora-engine\.min\.js/);
    assert.equal((await fetch(prefix+'/assets/secret.js')).status,404);
    assert.deepEqual(await readFile(join(project.path,'scenes','Main.json')),original);
    await assert.rejects(readFile(join(project.path,'exports','Preview','game.json')));
});
test('Play rejects unregistered scenes and unauthorized asset paths',async t=>{
    const {call,base}=await fixture(t);
    await assert.rejects(call('playSession',{scene:'Missing.json'}));
    const {id}=await call('playSession',{scene:'Main.json'});
    assert.equal((await fetch(`${base}/__play/${id}/assets/private.js`)).status,404);
    assert.equal((await fetch(`${base}/__play/${id}/scenes/Other.json`)).status,404);
    assert.equal((await fetch(`${base}/__play/invalid/game.json`)).status,404);
});

test('Play script registration uses the shared compiled runtime and executes authored code in a Worker',async t=>{
    const {call,project,document,base}=await fixture(t);
    const script=await call('assetCreate',{kind:'script',name:'WorkerLogic'});
    const original='import { Script } from "xactora"; export default class WorkerLogic extends Script { onInitialize(){ this.actant.name="Worker executed"; } }';
    await (await import('node:fs/promises')).writeFile(join(project.path,'assets','WorkerLogic.js'),original);
    document.entities[document.root].components.script={asset:script.id};
    await call('sceneSave',{name:'Main.json',document});
    const {id}=await call('playSession',{scene:'Main.json'});
    const prefix=`${base}/__play/${id}`;
    const registration=await (await fetch(prefix+'/game-scripts.js')).text();
    const authored=await (await fetch(prefix+'/assets/WorkerLogic.js')).text();
    assert.match(registration,/from '\/build\/xactora-engine\.min\.js'/);
    assert.match(authored,/from '\/build\/xactora-engine\.min\.js'/);
    assert.doesNotMatch(registration+authored,/['"]\/src\//);
    assert.equal((await fetch(`${base}/src/engine.js`)).status,404);
    const {Worker}=await import('node:worker_threads');
    const {pathToFileURL}=await import('node:url');
    const {writeFile,mkdtemp:temp,rm:remove}=await import('node:fs/promises');
    const folder=await temp(join(tmpdir(),'xactora-play-worker-'));
    t.after(()=>remove(folder,{recursive:true,force:true}));
    const bundle=pathToFileURL(join(process.cwd(),'build','xactora-engine.min.js')).href;
    const moduleFile=join(folder,'WorkerLogic.mjs');
    await writeFile(moduleFile,authored.replaceAll('/build/xactora-engine.min.js',bundle));
    const workerCode=`import {parentPort} from 'node:worker_threads';
        import {registerModuleScripts,Script} from ${JSON.stringify(bundle)};
        const registry={register(id,Type){const actant={name:'Before'};const instance=new Type({actant,engine:{},attributes:{}});instance.onInitialize();parentPort.postMessage({id,name:actant.name,extendsScript:instance instanceof Script});}};
        await registerModuleScripts(registry,[[${JSON.stringify(script.id)},new URL(${JSON.stringify(pathToFileURL(moduleFile).href)})]]);`;
    const worker=new Worker(new URL('data:text/javascript,'+encodeURIComponent(workerCode)),{type:'module'});
    t.after(()=>worker.terminate());
    const message=await Promise.race([
        once(worker,'message').then(([value])=>value),
        once(worker,'error').then(([error])=>{throw error;}),
        new Promise((_,reject)=>setTimeout(()=>reject(Error('Worker script timeout')),5000))
    ]);
    assert.deepEqual(message,{id:script.id,name:'Worker executed',extendsScript:true});
});

test('Play disposes listeners, Worker-owned game and canvas on startup failure and tab close',async()=>{
    const {runInNewContext}=await import('node:vm');
    const source=(await readFile(new URL('../editor/public/play.js',import.meta.url),'utf8'))
        .replace(/^import \{openProjectGame\} from .*;\s*/m,'');
    async function scenario(failAt,closeEarly=false){
        const windowListeners=new Map(),canvasListeners=new Map();
        const window={innerWidth:640,innerHeight:360,addEventListener(name,fn){windowListeners.set(name,fn);},removeEventListener(name,fn){if(windowListeners.get(name)===fn)windowListeners.delete(name);}};
        let removed=0,disposed=0,opened;
        const canvas={addEventListener(name,fn){canvasListeners.set(name,fn);},removeEventListener(name,fn){if(canvasListeners.get(name)===fn)canvasListeners.delete(name);},remove(){removed++;},focus(){},requestPointerLock(){return Promise.resolve();}};
        const overlay={hidden:true,textContent:''};
        const game={engine:{renderer:{resize(){}}},async play(){if(failAt==='play')throw Error('play failed');},async waitForPresentation(){if(failAt==='presentation')throw Error('presentation failed');},async dispose(){disposed++;}};
        const document={pointerLockElement:null,getElementById(id){return id==='game'?canvas:overlay;}};
        const context={window,document,navigator:{gpu:true},location:{search:'?project=12345678-1234-1234-1234-123456789abc&scene=Main.json'},URLSearchParams,console:{error(){}},openProjectGame:async()=>{opened=true;return game;}};
        runInNewContext(source,context);
        for(let i=0;i<12;i++)await new Promise(resolve=>setImmediate(resolve));
        assert.ok(opened);
        if(closeEarly)windowListeners.get('pagehide')();
        for(let i=0;i<12;i++)await new Promise(resolve=>setImmediate(resolve));
        assert.equal(disposed,1);
        assert.equal(removed,1);
        assert.equal(windowListeners.size,0);
        assert.equal(canvasListeners.size,0);
        if(!closeEarly)assert.match(overlay.textContent,/failed/);
    }
    await scenario('play');
    await scenario('presentation');
    await scenario(null,true);
});
