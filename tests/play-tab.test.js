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
    assert.match(await module.text(),/registerSimulationScripts/);
    const scriptResponse=await fetch(prefix+'/assets/'+manifest.assets[script.id]);
    assert.equal(scriptResponse.status,200);assert.match(scriptResponse.headers.get('content-type'),/javascript/);
    assert.match(await scriptResponse.text(),/\/src\/engine\.js/);
    assert.doesNotMatch(await (await readFile(join(project.path,'assets',manifest.assets[script.id]),'utf8')),/\/src\/engine\.js/);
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
