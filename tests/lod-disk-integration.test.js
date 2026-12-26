import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,readdir,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {EditorProjects} from '../editor/editor-projects.js';
import {World} from '../src/core/world.js';
import {serializeScene} from '../src/core/scene.js';
import {lodArtifactIdentity,serializeLODArtifact,deserializeLODArtifact} from '../src/assets/lod-artifact.js';
import {generateLODs} from '../src/assets/simplify.js';
import {validateGameManifest} from '../src/assets/project-game.js';

async function setup(t){
    const base=await mkdtemp(join(tmpdir(),'xactora-lod-disk-'));
    t.after(()=>rm(base,{recursive:true,force:true}));
    const world=new World(),root=world.createActant('Main'),camera=world.createActant('Camera');
    root.addChild(camera);camera.addComponent('camera');
    const document=serializeScene(root,{format:'entities'}),service=new EditorProjects(base);
    const p=await service.run('create',{base,name:'LODGame',document});
    const call=(op,data={},upload=null)=>service.run(op,{project:p.path,...data},upload);
    const glb=await readFile(new URL('../editor/public/audits/assets/material-emissive.glb',import.meta.url));
    const model=await call('assetImport',{name:'Model.glb',base64:glb.toString('base64')});
    const hash=createHash('sha256').update(glb).digest('hex');
    const identity=lodArtifactIdentity(hash,'balanced');
    const vertices=new Float32Array(16*16*8),indices=[];
    for(let y=0;y<16;y++)for(let x=0;x<16;x++)vertices.set([x,y,0,0,0,1,x/15,y/15],(y*16+x)*8);
    for(let y=0;y<15;y++)for(let x=0;x<15;x++){
        const a=y*16+x,b=a+1,c=a+16,d=c+1;
        indices.push(a,b,c,b,d,c);
    }
    const levels=generateLODs({vertices,indices:new Uint16Array(indices),radius:12},identity.parameters);
    const bytes=new Uint8Array(serializeLODArtifact(levels,identity));
    const upload=()=>({headers:{'content-length':String(bytes.length)},complete:true,async *[Symbol.asyncIterator](){yield Buffer.from(bytes);}});
    return {base,p,call,document,model,identity,bytes,upload,glb};
}

test('LOD disk cache writes atomically, reuses bytes, invalidates by source and manual recook',async t=>{
    const {p,call,model,identity,bytes,upload}=await setup(t);
    const key={id:model.id,meshIndex:0,profile:'balanced'};
    assert.equal((await call('lodCacheRead',key)).bytes,null);
    assert.equal((await call('lodCacheStatus',key)).status,'Not baked');
    assert.equal((await call('lodCacheWrite',key,upload())).stored,true);
    const directory=join(p.path,'assets','.xactora-lod',model.id);
    const recipes=await readdir(directory);
    assert.equal(recipes.length,1,'one recipe directory');
    const files=await readdir(join(directory,recipes[0]));
    assert.deepEqual(files.sort(),['Model-lod1.xlod','Model-lod2.xlod','Model-lod3.xlod']);
    const sizes=await Promise.all(files.map(name=>stat(join(directory,recipes[0],name)).then(info=>info.size)));
    assert.ok(sizes[0]>sizes[1]&&sizes[1]>sizes[2],'individual LOD artifacts shrink progressively');
    const second=await call('lodCacheRead',key);
    assert.deepEqual(new Uint8Array(second.bytes),new Uint8Array(bytes));
    assert.equal((await call('lodCacheStatus',key)).status,'Cached');
    assert.ok(deserializeLODArtifact(second.bytes,identity).length);
    await call('lodCacheWrite',{...key,meshIndex:1},upload());
    assert.equal((await call('lodCacheInvalidate',{id:model.id,profile:'balanced'})).invalidated,2);
    assert.equal((await call('lodCacheRead',key)).bytes,null);
    await call('lodCacheWrite',key,upload());
    const source=join(p.path,'assets',model.path);
    await writeFile(source,Buffer.concat([await readFile(source),Buffer.from('changed')]));
    assert.equal((await call('lodCacheStatus',key)).status,'Not baked');
    await assert.rejects(call('lodCacheWrite',key,upload()),/identity mismatch/);
});

test('published build includes only validated LODs and declares missing bakes',async t=>{
    const {p,call,document,model,bytes,upload}=await setup(t);
    document.entities[document.root].model={asset:model.id};
    await call('sceneSave',{name:'Main.json',document});
    const first=await call('projectBuild',{trustedScripts:true});
    assert.equal(first.lodCached,0);
    assert.ok(first.lodMissing.some(entry=>entry.asset===model.id));
    const key={id:model.id,meshIndex:0,profile:'balanced'};
    await call('lodCacheWrite',key,upload());
    const result=await call('projectBuild',{trustedScripts:true});
    assert.equal(result.lodCached,3);
    assert.equal(result.lodMissing.length,0);
    const derivatives=result.files.filter(file=>/-lod[123]\.xlod$/.test(file.path));
    assert.equal(derivatives.length,3);
    const html=await readFile(join(result.path,'index.html'),'utf8');
    const manifest=JSON.parse(html.match(/window\.__XACTORA_CONFIG__=(\{[^;]+\});/)[1]);
    assert.deepEqual(manifest.lodDerivatives,derivatives.map(file=>file.path).sort());
    assert.doesNotThrow(()=>validateGameManifest(manifest));
    for(const derivative of derivatives)await stat(join(result.path,derivative.path));
    assert.match(await readFile(join(result.path,'xactora-engine.min.js'),'utf8'),/baked-only/);
});

test('Play session reads and writes LOD cache only through scoped HTTP session',async t=>{
    const {p,call,document,model,bytes}=await setup(t);
    document.entities[document.root].model={asset:model.id};
    await call('sceneSave',{name:'Main.json',document});
    const {createServer}=await import('node:http');
    const {once}=await import('node:events');
    const service=new EditorProjects(p.path);
    await service.run('open',{path:p.path});
    // The session belongs to the same service that created it; make the
    // session in this service rather than copying a token across owners.
    const active=await service.run('playSession',{project:p.path,scene:'Main.json'});
    const server=createServer((req,res)=>service.servePlay(req,res,new URL(req.url,'http://localhost')).catch(error=>{
        if(!res.headersSent){res.writeHead(400);res.end(error.message);}
    }));
    server.listen(0,'127.0.0.1');await once(server,'listening');
    t.after(()=>new Promise(resolve=>server.close(resolve)));
    const origin=`http://localhost:${server.address().port}`;
    const path=`/__play/${active.id}/lod/`;
    const url=op=>origin+path+`${op}/${model.id}/0/balanced`;
    assert.equal((await fetch(url('read'))).status,404);
    const write=await fetch(url('write'),{method:'POST',headers:{Origin:origin,'Content-Type':'application/octet-stream'},body:bytes});
    assert.equal(write.status,200,await write.text());
    const response=await fetch(url('read'));
    assert.equal(response.status,200);
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()),bytes);
    const denied=await fetch(url('write'),{method:'POST',headers:{Origin:'http://other.invalid','Content-Type':'application/octet-stream'},body:bytes});
    assert.equal(denied.status,400);
});

test('second ProjectResources load installs disk artifact without a simplification job',async t=>{
    const {call,model,bytes,glb}=await setup(t);
    const key={id:model.id,meshIndex:0,profile:'balanced'};
    await call('lodCacheWrite',key,{
        headers:{'content-length':String(bytes.length)},complete:true,
        async *[Symbol.asyncIterator](){yield Buffer.from(bytes);}
    });
    const {ProjectResources}=await import('../src/assets/project-resources.js');
    let installs=0,simplifications=0;
    const engine={renderer:{resourcePolicy:{streamingSourceBudget:()=>Infinity}},
        loadGLB:async(input,options)=>{
            assert.equal((await options.prepareImport({meshes:[],animations:[],skins:[]})).autoLOD,true);
            const cache=options.lodCache;
            const cooked=await cache.read(0);
            assert.ok(cache.decode(cooked).length>0);
            installs++;
            return {streaming:{primitives:[{}]},root:{setEnabled(){}},meshes:[],materials:[],animations:[],morphs:[],destroy(){}};
        },
        generateLOD(){simplifications++;throw Error('Unexpected simplification');}
    };
    const provider={read:async({id,meshIndex,identity})=>(await call('lodCacheRead',{id,meshIndex,profile:identity.profile})).bytes};
    const resources=new ProjectResources(engine,new Map(),async()=>({path:model.path,bytes:glb}),async()=>[],
        {lodProvider:provider,lodMode:'baked-only',lodProfile:'balanced'});
    await resources.load(model.id,{forScene:true});
    assert.equal(installs,1);
    assert.equal(simplifications,0);
});
