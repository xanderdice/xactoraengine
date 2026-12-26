import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, symlink, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { EditorProjects, editorRequest } from '../editor/editor-projects.js';
import { ASSET_LIMIT, LEGACY_ASSET_LIMIT, PREVIEW_SIZE, JSON_LIMIT, ProjectSession, absoluteProjectInput, projectRequest, readProject, writeProject, clearProject } from '../editor/public/projects.js';
import { t, setLanguage } from '../editor/public/i18n.js';
import { World } from '../src/core/world.js';
import { serializeScene } from '../src/core/scene.js';
async function fixture(t){const dir=await mkdtemp(join(tmpdir(),'webgpu-project-'));t.after(()=>rm(dir,{recursive:true,force:true}));const base=join(dir,'projects webgpu'),service=new EditorProjects(base),world=new World(),root=world.createActant('Main'),document={...serializeScene(root,{format:'entities'}),assets:[]};return {dir,base,service,document};}
test('creates persistent project and initial scene without global configuration, never replaces existing project',async t=>{
    const {service,base,document}=await fixture(t);const initial=await service.run('defaultBase');assert.deepEqual(initial,{base});
    const p=await service.run('create',{base,name:'Proyecto uno',document});assert.equal(p.scene,'Main.json');assert.deepEqual(p.document,document);
    assert.equal(JSON.parse(await readFile(join(p.path,p.info.file))).name,'Proyecto uno');assert.deepEqual(JSON.parse(await readFile(join(p.path,'scenes','Main.json'))),document);
    await assert.rejects(service.run('create',{base,name:'Proyecto uno',document}),{code:'PROJECT_EXISTS',projectPath:p.path});await assert.rejects(service.run('create',{base,name:'../escape',document}),/Invalid/);
    assert.deepEqual(await (await import('node:fs/promises')).readdir(join(base,'..')),['projects webgpu']);
    const reopened=await new EditorProjects(base).run('open',{path:p.path});assert.deepEqual(reopened.document,document);
});
test('project path form validates native absolute paths and collision is recoverable without overwriting',async t=>{
    const win='C:\\Users\\Admin\\Documents\\projects webgpu';
    for(const path of ['C:\\Users\\Admin\\Project','D:/Projects/Example','\\\\server\\share\\Project'])assert.ok(absoluteProjectInput(path,win),path);
    for(const path of ['','Project','C:Project','\\Project','/Project'])assert.equal(absoluteProjectInput(path,win),false,path);
    assert.ok(absoluteProjectInput('/home/user/project','/home/user'));assert.equal(absoluteProjectInput('C:/Project','/home/user'),false);
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'Existing',document});
    const file=join(p.path,'scenes','Main.json'),before=await readFile(file);
    const server=createServer((req,res)=>editorRequest(req,res,service));server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(r=>server.close(r)));
    const url=`http://127.0.0.1:${server.address().port}`,headers={'Content-Type':'application/json','X-WebGPU-Editor':'1',Connection:'close'};
    const send=(op,data)=>fetch(url,{method:'POST',headers,body:JSON.stringify({op,data})});
    const changed=structuredClone(document);changed.entities[changed.root].name='Do not overwrite';
    const conflict=await send('create',{base,name:'Existing',document:changed});assert.equal(conflict.status,409);assert.deepEqual(await conflict.json(),{error:'Project folder already exists',code:'PROJECT_EXISTS',projectPath:p.path});
    assert.deepEqual(await readFile(file),before);
    const relative=await send('open',{path:'Existing'});assert.equal(relative.status,400);assert.match((await relative.json()).error,/absolute/);
    const opened=await send('open',{path:p.path});assert.equal(opened.status,200);assert.deepEqual((await opened.json()).document,document);
    const other=join(base,'NotProject');await mkdir(other);await writeFile(join(other,'keep.txt'),'keep');
    await assert.rejects(service.run('create',{base,name:'NotProject',document}),{code:'PROJECT_EXISTS',projectPath:other});await assert.rejects(service.run('open',{path:other}),/manifest/);assert.equal(await readFile(join(other,'keep.txt'),'utf8'),'keep');
});
test('each request shares one validated asset registry and revalidates external manifest changes',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'Registry',document});
    const request=(op,data={})=>service.run(op,{project:p.path,...data});
    const a=await request('assetCreate',{kind:'text',name:'A'}),b=await request('assetCreate',{kind:'text',name:'B'});
    const original=service.sceneDocument,seen=[];
    service.sceneDocument=async function(project,registry,...args){
        assert.equal(registry,project.registry);assert.equal(project.paths.get('A.txt'),a.id);assert.equal(registry.get(b.id),'B.txt');seen.push(registry);
        return original.call(this,project,registry,...args);
    };
    await request('sceneSave',{name:'Main.json',document,summaryOnly:true});
    await request('sceneCreate',{name:'Other.json',document});
    await request('sceneOpen',{name:'Main.json'});
    assert.equal(seen.length,4);assert.equal(seen[1],seen[2]);assert.notEqual(seen[0],seen[1]);assert.notEqual(seen[2],seen[3]);
    assert.equal((await request('projectInfo')).assetCount,2);
    const manifest=join(p.path,p.info.file),before=await readFile(manifest),parsed=JSON.parse(before);
    const scene=join(p.path,'scenes','Main.json'),sceneBefore=await readFile(scene);
    for(const assets of [null,[],{...parsed.assets,[b.id]:'A.txt'},{...parsed.assets,[b.id]:'../B.txt'},{...parsed.assets,invalid:'C.txt'}]){
        await writeFile(manifest,JSON.stringify({...parsed,assets}));
        await assert.rejects(request('projectInfo'),/Invalid asset registry/);
        await assert.rejects(request('sceneSave',{name:'Main.json',document}),/Invalid asset registry/);
        assert.deepEqual(await readFile(scene),sceneBefore);
    }
    await writeFile(manifest,before);service.sceneDocument=original;
    await request('assetMove',{id:b.id,name:'Renamed.txt'});
    assert.equal((await request('assetRead',{id:b.id})).path,'Renamed.txt');
    assert.equal((await request('projectInfo')).assetCount,2);
});
test('asset path lookup uses registered identity, rejects invalid IDs and tracks renames',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'Paths',document});
    const request=(op,data={})=>service.run(op,{project:p.path,...data}),a=await request('assetCreate',{kind:'material',name:'Copper'});
    assert.deepEqual(await request('assetPaths',{ids:[a.id,a.id]}),[{id:a.id,path:'Copper.mat'}]);
    await assert.rejects(request('assetPaths',{ids:['../secret']}),/Invalid/);
    await assert.rejects(request('assetPaths',{ids:Array(65).fill(a.id)}),/Invalid/);
    await request('assetMove',{id:a.id,name:'Blue.mat'});
    assert.deepEqual(await request('assetPaths',{ids:[a.id]}),[{id:a.id,path:'Blue.mat'}]);
});
test('scene files survive restart, explicit save and exclusive creation',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'A',document}),client=new ProjectSession((op,data)=>service.run(op,data));client.adopt(p);
    const next=structuredClone(document);next.entities[next.root].name='Changed';await client.save(next);
    const s=await client.createScene('Second.json',document);client.adopt(s);assert.equal(client.current.scenes.length,2);
    const reopened=await new EditorProjects(base).run('open',{path:p.path,scene:'Second.json'});assert.equal(reopened.scene,'Second.json');assert.deepEqual((await client.openScene('Main.json')).document,next);
    await assert.rejects(client.createScene('Main.json',document),/EEXIST/);await assert.rejects(client.openScene('../project.json'),/Invalid/);
});
test('scene open compares only derived assets, preserves authored data and avoids redundant rewrites',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'Derived',document});
    const request=(op,data={})=>service.run(op,{project:p.path,...data}),file=join(p.path,'scenes','Main.json');
    const world=new World(),legacy=serializeScene(world.createActant('Legacy'));
    const {id}=await request('assetCreate',{kind:'material',name:'Shared'});
    for(const authored of [document,legacy]){
        if(authored.version===2)authored.entities[authored.root].components.render={mesh:'box',material:id};
        else authored.nodes[0].components.push({type:'render',data:{mesh:'box',material:id}});
        authored.editorViewport={position:[2,3,4],rotation:[.1,.2,.3]};
        const project=await service.project(p.path),canonical=await service.sceneDocument(project,project.registry,authored);
        // Custom formatting is intentionally different from the atomic writer.
        const compact=JSON.stringify(canonical)+'  \n';await writeFile(file,compact);
        const opened=await request('sceneOpen',{name:'Main.json'});assert.deepEqual(opened.document,canonical);assert.equal(await readFile(file,'utf8'),compact);
        for(const recipe of [undefined,null,[],[{id,path:'stale.mat'}]]){
            const stale={...canonical,assets:recipe};await writeFile(file,JSON.stringify(stale));
            const repaired=await request('sceneOpen',{name:'Main.json'});
            assert.deepEqual(repaired.document,canonical);assert.deepEqual(JSON.parse(await readFile(file)),canonical);
        }
    }
});
test('asset directories and creation confined to project; reject traversal, symlinks and collisions',async t=>{
    const {service,base,dir,document}=await fixture(t),p=await service.run('create',{base,name:'A',document}),request=(op,data)=>service.run(op,{project:p.path,...data});
    await request('assetCreate',{kind:'folder',name:'Models'});await request('assetCreate',{folder:'Models',kind:'material',name:'Blue'});await request('assetCreate',{folder:'Models',kind:'script',name:'Movement'});
    assert.deepEqual((await request('assets',{folder:'Models'})).map(x=>x.id),['Blue.mat','Movement.js']);assert.equal((await request('assets',{}))[0].folder,true);
    await assert.rejects(request('assetCreate',{folder:'Models',kind:'material',name:'Blue'}),/EEXIST/);await assert.rejects(request('assetCreate',{kind:'script',name:''}),/Invalid/);await assert.rejects(request('assets',{folder:'..'}),/Invalid/);await assert.rejects(request('assets',{folder:'Models/../..'}),/Invalid/);await assert.rejects(request('assets',{folder:dir}),/Invalid/);
    const outside=join(dir,'outside');await mkdir(outside);await writeFile(join(outside,'secret.txt'),'secret');await symlink(outside,join(p.path,'assets','link'),process.platform==='win32'?'junction':'dir');await assert.rejects(request('assets',{folder:'link'}),/Links/);assert.ok(!(await request('assets',{})).some(e=>e.id==='link'));
    await assert.rejects(service.run('assets',{project:outside}),/not open/);
});
test('local project HTTP endpoint requires POST, same origin and custom header',async t=>{
    const {service}=await fixture(t),server=createServer((req,res)=>editorRequest(req,res,service));server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(r=>server.close(r)));const url=`http://127.0.0.1:${server.address().port}`,headers={'Content-Type':'application/json','X-WebGPU-Editor':'1'};const body=JSON.stringify({op:'defaultBase'});
    assert.equal((await fetch(url)).status,403);assert.equal((await fetch(url,{method:'POST',body,headers:{'Content-Type':'application/json'}})).status,403);assert.equal((await fetch(url,{method:'POST',body,headers:{...headers,Origin:'https://example.com'}})).status,403);
    const response=await fetch(url,{method:'POST',body,headers});assert.equal(response.status,200);assert.equal(typeof (await response.json()).base,'string');
});
test('language catalogs switch without translating unknown authored strings',()=>{setLanguage('en',null);assert.equal(t('Archivo'),'File');assert.equal(t('My custom actant'),'My custom actant');setLanguage('es',null);assert.equal(t('Archivo'),'Archivo');setLanguage('unsupported',null);assert.equal(t('Archivo'),'Archivo');});

test('persistent asset IDs survive rename, move and restart without overwriting',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'A',document}),request=(op,data)=>service.run(op,{project:p.path,...data});
    const data=Buffer.from([0,1,2,255]),item=await request('assetImport',{name:'model.png',base64:data.toString('base64')});
    assert.match(item.id,/^asset-/);assert.equal((await request('assets',{}))[0].assetId,item.id);
    await request('assetCreate',{kind:'folder',name:'Models'});await request('assetMove',{id:item.id,folder:'Models',name:'Renamed.png'});
    const newService=new EditorProjects(base);await newService.run('open',{path:p.path});
    const got=await newService.run('assetRead',{project:p.path,id:item.id});assert.equal(got.path,'Models/Renamed.png');assert.deepEqual(Buffer.from(got.base64,'base64'),data);
    await assert.rejects(request('assetImport',{name:'bad.exe',base64:'AA=='}),/extension/);await assert.rejects(request('assetImport',{name:'bad.glb',base64:'invalid'}),/Invalid/);
    await assert.rejects(request('assetMove',{id:item.id,folder:'..',name:'outside.png'}),/Invalid/);
    await request('assetImport',{folder:'Models',name:'Other.png',base64:'AA=='});
    await assert.rejects(request('assetMove',{id:item.id,folder:'Models',name:'Other.png'}),/conflicts/);
    await assert.rejects(request('assetRead',{id:'asset-unknown'}),/Unknown/);assert.equal((await request('assetRead',{id:item.id})).path,'Models/Renamed.png');
});
test('batch asset moves preserve GUIDs and bytes, reject invalid selections and clean up staged links',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'Batch',document}),request=(op,data)=>service.run(op,{project:p.path,...data});
    const a=await request('assetImport',{name:'A.txt',base64:'YQ=='}),b=await request('assetImport',{name:'B.txt',base64:'Yg=='}),ids=[a.id,b.id];
    await request('assetCreate',{kind:'folder',name:'Dest'});
    const manifest=join(p.path,p.info.file),original=await readFile(manifest),scene=await readFile(join(p.path,'scenes','Main.json')),dest=join(p.path,'assets','Dest');
    for(const invalid of [{ids:[],folder:'Dest'},{ids:[a.id,a.id],folder:'Dest'},{ids,folder:'..'},{ids:[a.id,'unknown'],folder:'Dest'},{ids,folder:'Dest',name:'Changed.txt'}])await assert.rejects(request('assetMove',invalid));
    // External unregistered collision occurs after the first link is staged.
    await writeFile(join(dest,'B.txt'),'external');await assert.rejects(request('assetMove',{ids,folder:'Dest'}),/EEXIST/);
    assert.deepEqual(await readFile(manifest),original);await assert.rejects(readFile(join(dest,'A.txt')),/ENOENT/);assert.equal(await readFile(join(dest,'B.txt'),'utf8'),'external');assert.equal(await readFile(join(p.path,'assets','A.txt'),'utf8'),'a');
    await rm(join(dest,'B.txt'));
    // A registry publication failure must leave both original files in place.
    const save=service.saveRegistry;service.saveRegistry=async()=>{throw Error('Injected registry failure');};
    try{await assert.rejects(request('assetMove',{ids,folder:'Dest'}),/Injected registry failure/);}finally{service.saveRegistry=save;}
    assert.deepEqual(await readFile(manifest),original);for(const name of ['A.txt','B.txt'])await assert.rejects(readFile(join(dest,name)),/ENOENT/);
    const result=await request('assetMove',{ids,folder:'Dest'});assert.deepEqual(result,[{id:a.id,path:'Dest/A.txt'},{id:b.id,path:'Dest/B.txt'}]);
    for(const [id,name,value] of [[a.id,'A.txt','a'],[b.id,'B.txt','b']]){assert.equal(await readFile(join(dest,name),'utf8'),value);await assert.rejects(readFile(join(p.path,'assets',name)),/ENOENT/);assert.equal((await request('assetRead',{id})).path,'Dest/'+name);}
    assert.deepEqual(await readFile(join(p.path,'scenes','Main.json')),scene);
    const moved=await readFile(manifest);assert.deepEqual(await request('assetMove',{ids,folder:'Dest'}),result);assert.deepEqual(await readFile(manifest),moved);
    await request('assetMove',{ids,folder:''});assert.deepEqual(await readFile(manifest),original);
});
test('material writes validate before replacing the original descriptor',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'A',document}),request=(op,data)=>service.run(op,{project:p.path,...data});
    const {id}=await request('assetCreate',{kind:'material',name:'Blue'}),old=await request('assetRead',{id});
    await assert.rejects(request('materialSave',{id,document:{version:1,baseColor:[1,0,0,1],roughness:2,metallic:0}}),/Invalid/);
    assert.deepEqual(await request('assetRead',{id}),old);
    const next={version:1,baseColor:[0,0,1,1],roughness:.25,metallic:.9};await request('materialSave',{id,document:next});
    assert.deepEqual(JSON.parse(Buffer.from((await request('assetRead',{id})).base64,'base64').toString()),next);
});
test('upload uses explicit same-origin header, accepts binary bytes and rejects wrong op',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'A',document}),server=createServer((req,res)=>editorRequest(req,res,service));server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(r=>server.close(r)));const url=`http://127.0.0.1:${server.address().port}`,headers={'Content-Type':'application/json','X-WebGPU-Editor':'1'};
    const payload={op:'assetImport',data:{project:p.path,name:'x.png',base64:'AAEC/w=='}};
    assert.equal((await fetch(url,{method:'POST',headers,body:JSON.stringify(payload)})).status,400);
    const response=await fetch(url,{method:'POST',headers:{...headers,'X-WebGPU-Asset':'1'},body:JSON.stringify(payload)});assert.equal(response.status,200);assert.deepEqual(await readFile(join(p.path,'assets','x.png')),Buffer.from([0,1,2,255]));
    assert.equal((await fetch(url,{method:'POST',headers:{...headers,'X-WebGPU-Asset':'1'},body:JSON.stringify({op:'defaultBase'})})).status,400);
});

test('material texture IDs are confined to registered project image files and survive moves',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'A',document}),request=(op,data)=>service.run(op,{project:p.path,...data});
    const {id}=await request('assetCreate',{kind:'material',name:'Blue'}),image=await request('assetImport',{name:'image.png',base64:'AA=='}),old=await request('assetRead',{id});
    const next={version:1,baseColor:[1,1,1,1],roughness:.5,metallic:0,maps:{texture:image.id}};
    await assert.rejects(request('materialSave',{id,document:{...next,maps:{texture:id}}}),/supported texture/);assert.deepEqual(await request('assetRead',{id}),old);
    await request('materialSave',{id,document:next});await request('assetMove',{id:image.id,name:'renamed.png'});assert.deepEqual(await request('textureAssets',{}),[{id:image.id,path:'renamed.png'}]);
    assert.deepEqual(await request('textureAssets',{ids:[image.id,id,image.id]}),[{id:image.id,path:'renamed.png'}]);assert.deepEqual(await request('textureAssets',{ids:[]}),[]);await assert.rejects(request('textureAssets',{ids:['../bad']}),/Invalid texture ID selection/);
    assert.deepEqual(JSON.parse(Buffer.from((await request('assetRead',{id})).base64,'base64').toString()),next);
});

test('material catalogue discovers nested descriptors without decoding or following links',async t=>{
    const {service,base,dir,document}=await fixture(t),p=await service.run('create',{base,name:'A',document}),request=(op,data={})=>service.run(op,{project:p.path,...data});
    const folder=join(p.path,'assets','nested');await mkdir(folder);await writeFile(join(folder,'a.mat'),'not decoded');await writeFile(join(folder,'b.material.json'),'not decoded');await writeFile(join(folder,'c.png'),'not decoded');await symlink(dir,join(folder,'outside'),process.platform==='win32'?'junction':'dir');
    const catalog=await request('materialAssets');assert.deepEqual(catalog.map(a=>a.path),['nested/a.mat','nested/b.material.json']);assert.deepEqual(await request('materialAssets'),catalog);assert.equal((await request('assetRead',{id:catalog[0].id})).path,'nested/a.mat');
    await request('assetMove',{id:catalog[0].id,folder:'',name:'renamed.mat'});assert.equal((await request('materialAssets')).find(a=>a.id===catalog[0].id).path,'renamed.mat');
});

test('model catalogue discovers nested GLBs without loading contents or following links; scene listing counts saved actants',async t=>{
    const {service,base,dir,document}=await fixture(t),p=await service.run('create',{base,name:'A',document}),request=(op,data={})=>service.run(op,{project:p.path,...data});
    const folder=join(p.path,'assets','nested');await mkdir(folder);await writeFile(join(folder,'a.glb'),'not decoded');await writeFile(join(folder,'b.png'),'not decoded');await symlink(dir,join(folder,'outside'),process.platform==='win32'?'junction':'dir');
    const models=await request('modelAssets');assert.equal(models.length,1);assert.equal(models[0].path,'nested/a.glb');assert.deepEqual(await request('modelAssets'),models);assert.equal((await request('assetRead',{id:models[0].id})).path,models[0].path);
    assert.equal((await request('scenes'))[0].count,1);const changed=structuredClone(document);changed.editorCursor=[4,5,6];await request('sceneSave',{name:'Main.json',document:changed});assert.equal((await request('scenes'))[0].count,1);
    await writeFile(join(p.path,'scenes','Broken.json'),'broken');assert.equal((await request('scenes')).find(e=>e.name==='Broken.json').count,null);
});


test('asset HTTP upload accepts the exact byte limit and rejects one byte over without writing',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'A',document});
    const server=createServer((req,res)=>editorRequest(req,res,service));server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(r=>server.close(r)));
    const url=`http://127.0.0.1:${server.address().port}`,headers={'Content-Type':'application/json','X-WebGPU-Editor':'1','X-WebGPU-Asset':'1',Origin:url};
    const upload=(name,bytes)=>fetch(url,{method:'POST',headers,body:JSON.stringify({op:'assetImport',data:{project:p.path,name,base64:bytes.toString('base64')}})});
    const bytes=Buffer.alloc(LEGACY_ASSET_LIMIT+1,0xab),valid=bytes.subarray(0,LEGACY_ASSET_LIMIT),start=performance.now();
    const accepted=await upload('boundary.png',valid);assert.equal(accepted.status,200);const item=await accepted.json();assert.match(item.id,/^asset-/);
    assert.ok((await readFile(join(p.path,'assets','boundary.png'))).equals(valid));
    t.diagnostic(`16 MiB HTTP + disk roundtrip: ${(performance.now()-start).toFixed(2)} ms`);
    const rejected=await upload('oversized.png',bytes);assert.equal(rejected.status,400);assert.match((await rejected.json()).error,/16 MiB/);
    await assert.rejects(readFile(join(p.path,'assets','oversized.png')),{code:'ENOENT'});assert.deepEqual((await service.run('assets',{project:p.path})).map(x=>x.id),['boundary.png']);
});

// GLB imports are packages now; raw-file tests above still verify exact binary bytes.
test('GLB package writes original, embedded images, PBR and indexed subassets under selected folder',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'A',document}),request=(op,data={})=>service.run(op,{project:p.path,...data});
    await request('assetCreate',{kind:'folder',name:'Characters'});
    const {parseGLB,viewBytes}=await import('../src/assets/glb.js');
    for(const name of ['animated-robot.glb','morph-robot.glb','material-ao.glb','material-emissive.glb']){
        const bytes=await readFile(new URL('../editor/public/audits/assets/'+name,import.meta.url)),parsed=parseGLB(bytes),j=parsed.json,folder='Characters/'+name.slice(0,-4);
        const result=await request('assetImport',{folder:'Characters',name,base64:bytes.toString('base64')});assert.equal(result.folder,folder);assert.equal(result.path,folder+'/'+name);
        assert.deepEqual(Buffer.from((await request('assetRead',{id:result.id})).base64,'base64'),bytes);
        const entries=await request('assets',{folder});assert.equal(entries.length,Object.values(result.counts).reduce((a,b)=>a+b,0));assert.equal(result.counts.animations,j.animations?.length??0);assert.equal(result.counts.skeletons,j.skins?.length??0);assert.equal(result.counts.meshes,j.meshes?.length??0);assert.equal(result.counts.textures,j.images?.length??0);assert.equal(result.counts.materials,(j.materials?.length??0)+Number(j.meshes?.some(m=>m.primitives.some(p=>p.material===undefined))??false));
        for(const [index,image] of (j.images??[]).entries()){
            const entry=entries.find(e=>new RegExp('^texture_'+index+'(?:_|\\.)').test(e.id));assert.ok(entry);assert.deepEqual(Buffer.from((await request('assetRead',{id:entry.assetId})).base64,'base64'),Buffer.from(viewBytes(parsed,image.bufferView)));
        }
        for(const entry of entries.filter(e=>/\.(mesh|animation|skeleton|morph)\.json$/.test(e.id))){const data=JSON.parse(Buffer.from((await request('assetRead',{id:entry.assetId})).base64,'base64'));assert.equal(data.source,result.id);assert.ok(Number.isInteger(data.index));for(const primitive of data.primitives??[])if(primitive.material)assert.ok(entries.some(e=>e.assetId===primitive.material&&e.id.endsWith('.mat')));}
        for(const entry of entries.filter(e=>e.id.endsWith('.mesh.json'))){const descriptor=JSON.parse(Buffer.from((await request('assetRead',{id:entry.assetId})).base64,'base64')),mesh=j.meshes[descriptor.index],info=await request('meshInfo',{id:entry.assetId});assert.equal(info['Modelo fuente'],result.path);assert.equal(info['Índice'],descriptor.index);assert.equal(info['Primitivas'],mesh.primitives.length);assert.equal(info['Vértices'],mesh.primitives.reduce((n,p)=>n+j.accessors[p.attributes.POSITION].count,0));assert.ok(info['Atributos'].includes('POSITION'));}
        for(const entry of entries.filter(e=>e.id.endsWith('.mat'))){const material=JSON.parse(Buffer.from((await request('assetRead',{id:entry.assetId})).base64,'base64'));for(const id of Object.values(material.maps))assert.ok(entries.some(e=>e.assetId===id&&e.icon==='image'));await request('materialSave',{id:entry.assetId,document:material});}
        await assert.rejects(request('assetImport',{folder:'Characters',name,base64:bytes.toString('base64')}),/EEXIST/);
    }
    assert.equal((await request('modelAssets')).length,4);assert.equal((await request('assets',{folder:'Characters'})).length,4);
    await assert.rejects(request('assetImport',{folder:'Characters',name:'broken.glb',base64:'AA=='}),/GLB/);assert.equal((await request('assets',{folder:'Characters'})).length,4);
    const old=await request('modelAssets');const model=old[0];await request('assetMove',{id:model.id,name:'renamed.glb'});const entries=await request('assets',{folder:model.path.split('/').slice(0,-1).join('/')});const mesh=entries.find(e=>e.id.endsWith('.mesh.json'));assert.equal(JSON.parse(Buffer.from((await request('assetRead',{id:mesh.assetId})).base64,'base64')).source,model.id);
});

test('GLB package failure leaves no partial folder or registry entries; existing destination is never overwritten',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'A',document}),request=(op,data={})=>service.run(op,{project:p.path,...data});
    const bytes=await readFile(new URL('../editor/public/audits/assets/material-emissive.glb',import.meta.url)),data={name:'Model.glb',base64:bytes.toString('base64')};
    const before=await readFile(join(p.path,p.info.file));
    const save=service.saveRegistry;service.saveRegistry=async()=>{throw Error('Injected manifest failure');};
    await assert.rejects(request('assetImport',data),/Injected manifest failure/);assert.deepEqual(await request('assets'),[]);assert.deepEqual(await readFile(join(p.path,p.info.file)),before);
    service.saveRegistry=save;await request('assetCreate',{kind:'folder',name:'Model'});await writeFile(join(p.path,'assets','Model','keep.txt'),'keep');
    await assert.rejects(request('assetImport',data),/EEXIST/);assert.equal(await readFile(join(p.path,'assets','Model','keep.txt'),'utf8'),'keep');assert.deepEqual(await readFile(join(p.path,p.info.file)),before);
    await assert.rejects(request('assetImport',{...data,folder:'../escape'}),/Invalid/);
});

test('new .mat is JSON, legacy material extension works, model badges follow actual references and texture replacement keeps ID',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'A',document}),request=(op,data)=>service.run(op,{project:p.path,...data});
    const glb=await readFile(new URL('../editor/public/audits/assets/material-emissive.glb',import.meta.url)),model=await request('assetImport',{name:'Model.glb',base64:glb.toString('base64')});
    const items=await request('assets',{folder:'Model'}),linkedMat=items.find(x=>x.icon==='material'&&x.linked),linkedTex=items.find(x=>x.icon==='image'&&x.linked);
    assert.ok(linkedMat&&linkedTex);assert.ok(linkedMat.id.endsWith('.mat'));assert.ok((await request('modelLinks',{id:model.id})).length);
    const {id}=await request('assetCreate',{kind:'material',name:'Unlinked'});assert.equal((await request('assets')).find(x=>x.assetId===id).linked,undefined);
    const plain={version:1,baseColor:[1,1,1,1],roughness:1,metallic:0};const legacy=await request('assetImport',{name:'Legacy.material.json',base64:Buffer.from(JSON.stringify(plain)).toString('base64')});await request('materialSave',{id:legacy.id,document:plain});await request('assetMove',{id:legacy.id,name:'Legacy.mat'});assert.equal((await request('assetRead',{id:legacy.id})).path,'Legacy.mat');
    const other=await request('assetImport',{name:'Other.png',base64:'AA=='});for(const mat of items.filter(x=>x.icon==='material'))await request('materialSave',{id:mat.assetId,document:{...plain,maps:{texture:other.id}}});
    assert.equal((await request('assets',{folder:'Model'})).find(x=>x.assetId===linkedTex.assetId).linked,undefined);assert.equal((await request('assets')).find(x=>x.assetId===other.id).linked,true);
    const before=await request('assetRead',{id:other.id});await assert.rejects(request('textureReplace',{id:other.id,name:'other.jpg',base64:'AQI='}),/same texture format/);assert.deepEqual(await request('assetRead',{id:other.id}),before);
    await request('textureReplace',{id:other.id,name:'other.png',base64:'AQI='});const after=await request('assetRead',{id:other.id});assert.equal(after.path,before.path);assert.equal(after.base64,'AQI=');
});

test('browser project keys require both values; scene and project persistence and clearing are isolated',()=>{
    const map=new Map([['other','keep']]),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
    assert.equal(readProject(storage),null);map.set('xeProjectName','A');assert.equal(readProject(storage),null);
    assert.equal(writeProject(storage,{name:'A',path:'/projects/A',scene:'Second.json'}),true);assert.deepEqual(readProject(storage),{name:'A',path:'/projects/A',scene:'Second.json'});
    assert.deepEqual([...map.keys()].filter(k=>k!=='other').sort(),['xeProjectName','xeProjectPath','xeProjectScene']);assert.equal(clearProject(storage),true);assert.equal(readProject(storage),null);assert.equal(map.get('other'),'keep');
    assert.equal(readProject(null),null);assert.equal(writeProject(null,{}),false);assert.equal(clearProject(null),false);
});
test('independent opened projects do not overwrite each other or grant access after server restart',async t=>{
    const {service,base,document}=await fixture(t);const a=await service.run('create',{base,name:'A',document}),b=await service.run('create',{base,name:'B',document});
    await service.run('assetCreate',{project:a.path,kind:'text',name:'A'});await service.run('assetCreate',{project:b.path,kind:'text',name:'B'});
    assert.deepEqual((await service.run('assets',{project:a.path})).map(a=>a.id),['A.txt']);assert.deepEqual((await service.run('assets',{project:b.path})).map(a=>a.id),['B.txt']);
    const fresh=new EditorProjects(base);await assert.rejects(fresh.run('assets',{project:a.path}),/not open/);await fresh.run('open',{path:a.path});assert.equal((await fresh.run('assets',{project:a.path})).length,1);
    await assert.rejects(fresh.run('assets',{project:b.path}),/not open/);
});

test('binary project transport imports and reads a GLB with an embedded image larger than 16 MiB',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'A',document});
    const {parseGLB,viewBytes}=await import('../src/assets/glb.js'),{deflateSync}=await import('node:zlib');
    // Valid PNG with an intentionally uncompressed IDAT; exercise extraction without recoding.
    const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);return n;});
    const chunk=(type,data)=>{const out=Buffer.alloc(data.length+12);out.writeUInt32BE(data.length);out.write(type,4);data.copy(out,8);let crc=0xffffffff;for(const b of out.subarray(4,-4))crc=(crc>>>8)^crcTable[(crc^b)&255];out.writeUInt32BE((crc^0xffffffff)>>>0,out.length-4);return out;};
    const w=2304,h=2048,ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(w);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=6;
    const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(Buffer.alloc((w*4+1)*h),{level:0})),chunk('IEND',Buffer.alloc(0))]);
    assert.ok(png.length>LEGACY_ASSET_LIMIT);
    const {json,bin}=parseGLB(await readFile(new URL('../editor/public/audits/assets/material-ao.glb',import.meta.url)));
    assert.ok(json.images.length);const index=json.images[0].bufferView;json.images[0].mimeType='image/png';
    json.bufferViews[index]={buffer:0,byteOffset:bin.length,byteLength:png.length};
    const rawLength=bin.length+png.length,binLength=(rawLength+3)&~3;json.buffers[0].byteLength=rawLength;
    const text=Buffer.from(JSON.stringify(json)),jsonLength=(text.length+3)&~3;
    const glb=Buffer.alloc(28+jsonLength+binLength);glb.writeUInt32LE(0x46546c67);glb.writeUInt32LE(2,4);glb.writeUInt32LE(glb.length,8);glb.writeUInt32LE(jsonLength,12);glb.writeUInt32LE(0x4e4f534a,16);glb.fill(32,20,20+jsonLength);text.copy(glb,20);glb.writeUInt32LE(binLength,20+jsonLength);glb.writeUInt32LE(0x004e4942,24+jsonLength);Buffer.from(bin).copy(glb,28+jsonLength);png.copy(glb,28+jsonLength+bin.length);
    assert.ok(Buffer.from(viewBytes(parseGLB(glb),index)).equals(png));
    const server=createServer((req,res)=>editorRequest(req,res,service));server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(r=>server.close(r)));
    const url=`http://127.0.0.1:${server.address().port}`,baseHeaders={'X-WebGPU-Editor':'1',Origin:url};
    const upload=(op,data,body,extra={})=>fetch(url,{method:'POST',headers:{...baseHeaders,'Content-Type':'application/octet-stream','X-WebGPU-Asset':'1','X-WebGPU-Asset-Meta':encodeURIComponent(JSON.stringify({op,data:{project:p.path,...data}})),...extra},body});
    const read=(id,maxBytes=ASSET_LIMIT)=>fetch(url,{method:'POST',headers:{...baseHeaders,'Content-Type':'application/json',Accept:'application/octet-stream'},body:JSON.stringify({op:'assetRead',data:{project:p.path,id,maxBytes}})});
    await service.run('assetCreate',{project:p.path,kind:'folder',name:'Models'});
    const start=performance.now(),response=await upload('assetImport',{folder:'Models',name:'Large.glb'},new Blob([glb]));assert.equal(response.status,200,await response.clone().text());const result=await response.json(),uploadMs=performance.now()-start;
    assert.equal(result.folder,'Models/Large');assert.ok(result.extractedBytes>LEGACY_ASSET_LIMIT);assert.ok((await readFile(join(p.path,'assets',result.path))).equals(glb));
    const entries=await service.run('assets',{project:p.path,folder:result.folder}),texture=entries.find(e=>e.id.startsWith('texture_0'));
    assert.ok(texture);assert.ok((await readFile(join(p.path,'assets',result.folder,texture.id))).equals(png));
    const readStart=performance.now(),download=await read(result.id);assert.equal(download.status,200);assert.equal(decodeURIComponent(download.headers.get('x-webgpu-asset-path')),result.path);assert.equal(Number(download.headers.get('content-length')),glb.length);assert.ok(Buffer.from(await download.arrayBuffer()).equals(glb));const downloadMs=performance.now()-readStart;
    const image=await read(texture.assetId);assert.equal(image.status,200);assert.ok(Buffer.from(await image.arrayBuffer()).equals(png));
    const denied=await read(result.id,LEGACY_ASSET_LIMIT);assert.equal(denied.status,400);assert.match((await denied.json()).error,/read budget/);
    const duplicate=await upload('assetImport',{folder:'Models',name:'Large.glb'},new Blob([glb.subarray(0,32)]));assert.equal(duplicate.status,400);assert.ok((await readFile(join(p.path,'assets',result.path))).equals(glb));
    const invalid=await upload('assetImport',{folder:'../escape',name:'escape.txt'},new Blob(['bad']));assert.equal(invalid.status,400);
    const blocked=await upload('assetImport',{folder:'Models',name:'blocked.txt'},new Blob(['bad']),{Origin:'https://example.com'});assert.equal(blocked.status,403);
    const replacement=await upload('textureReplace',{id:texture.assetId,name:'new.png'},new Blob([png]));assert.equal(replacement.status,200);assert.equal((await replacement.json()).id,texture.assetId);
    const {request}=await import('node:http');
    // Reject a declared oversized request before allocating or receiving its payload.
    const oversized=await new Promise((resolve,reject)=>{const req=request(url,{method:'POST',headers:{...baseHeaders,'Content-Type':'application/octet-stream','X-WebGPU-Asset':'1','X-WebGPU-Asset-Meta':encodeURIComponent(JSON.stringify({op:'assetImport',data:{project:p.path,name:'oversized.txt'}})),'Content-Length':ASSET_LIMIT+1}},res=>{let body='';res.on('data',c=>body+=c);res.on('end',()=>{resolve({status:res.statusCode,body});req.destroy();});});req.on('error',reject);req.flushHeaders();});
    assert.equal(oversized.status,400);assert.match(oversized.body,/256 MiB/);await assert.rejects(readFile(join(p.path,'assets','oversized.txt')),{code:'ENOENT'});
    t.diagnostic(`Large GLB ${glb.length} B, PNG ${png.length} B, binary upload + package ${uploadMs.toFixed(2)} ms, binary read ${downloadMs.toFixed(2)} ms`);
});

test('preview cache stores exact pixels in OS temp, invalidates linked texture edits and rejects stale writes',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'Preview',document}),request=(op,data)=>service.run(op,{project:p.path,...data});
    const {id}=await request('assetCreate',{kind:'material',name:'Stone'}),image=await request('assetImport',{name:'stone.png',base64:'AA=='});
    await request('materialSave',{id,document:{version:1,baseColor:[1,1,1,1],roughness:.5,metallic:0,maps:{texture:image.id}}});
    const first=await request('previewRead',{id});assert.equal(first.base64,null);const pixels=Buffer.alloc(256*256*4,77),base64=pixels.toString('base64');
    await assert.rejects(request('previewWrite',{id,key:first.key,base64:'AA=='}),/Invalid preview size/);
    assert.deepEqual(await request('previewWrite',{id,key:first.key,base64}),{stored:true});assert.ok(service.previewDir.startsWith(join(tmpdir(),'xactora-preview-')));assert.deepEqual(await readFile(join(service.previewDir,first.key)),pixels);
    assert.deepEqual(await request('previewRead',{id}),{key:first.key,base64});
    await request('textureReplace',{id:image.id,name:'stone.png',base64:'AQI='});const second=await request('previewRead',{id});assert.notEqual(second.key,first.key);assert.equal(second.base64,null);assert.deepEqual(await request('previewWrite',{id,key:first.key,base64}),{stored:false});
    await assert.rejects(request('previewRead',{id:image.id}),/Expected 3D/);await assert.rejects(request('previewRead',{id:'../secret'}),/Unknown asset/);
});

test('binary preview writes preserve pixels, enforce preview budget and reject stale keys',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'BinaryPreview',document});
    const run=(op,data)=>service.run(op,{project:p.path,...data});
    const {id}=await run('assetCreate',{kind:'material',name:'Stone'}),first=await run('previewRead',{id});
    const server=createServer((req,res)=>editorRequest(req,res,service));server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(r=>server.close(r)));
    const url=`http://127.0.0.1:${server.address().port}`,pixels=Buffer.alloc(PREVIEW_SIZE**2*4);for(let i=0;i<pixels.length;i++)pixels[i]=i%251;
    const send=(key,bytes)=>fetch(url,{method:'POST',headers:{'Content-Type':'application/octet-stream','X-WebGPU-Editor':'1','X-WebGPU-Asset':'1','X-WebGPU-Asset-Meta':encodeURIComponent(JSON.stringify({op:'previewWrite',data:{project:p.path,id,key}}))},body:bytes});
    for(const size of [0,pixels.length-1,pixels.length+1])assert.equal((await send(first.key,Buffer.alloc(size))).status,400);
    assert.equal((await run('previewRead',{id})).base64,null);
    const stored=await send(first.key,pixels);assert.equal(stored.status,200);assert.deepEqual(await stored.json(),{stored:true});
    assert.deepEqual(await readFile(join(service.previewDir,first.key)),pixels);
    assert.equal((await run('previewRead',{id})).base64,pixels.toString('base64'));
    await run('materialSave',{id,document:{version:1,baseColor:[1,1,1,1],roughness:.25,metallic:0}});
    const stale=await send(first.key,pixels);assert.equal(stale.status,200);assert.deepEqual(await stale.json(),{stored:false});
    const second=await run('previewRead',{id});assert.notEqual(second.key,first.key);assert.equal(second.base64,null);
    // Exercise the actual browser transport contract with a Blob; legacy JSON stays accepted.
    const original=globalThis.fetch;globalThis.fetch=(path,options)=>original(new URL(path,url),options);
    try{
        assert.deepEqual(await projectRequest('previewRead',{project:p.path,id}),{key:second.key,base64:null});
        assert.deepEqual(await projectRequest('previewWrite',{project:p.path,id,key:second.key,file:new Blob([pixels])}),{stored:true});
        const hit=await projectRequest('previewRead',{project:p.path,id});assert.equal(hit.key,second.key);assert.deepEqual(Buffer.from(hit.bytes),pixels);assert.equal(hit.base64,undefined);
        const read=accept=>original(url,{method:'POST',headers:{'Content-Type':'application/json','X-WebGPU-Editor':'1','Accept':accept},body:JSON.stringify({op:'previewRead',data:{project:p.path,id}})});
        const binaryHit=await read('application/octet-stream');assert.equal(binaryHit.headers.get('x-webgpu-preview-key'),second.key);assert.equal(binaryHit.headers.get('cache-control'),'no-store');assert.deepEqual(Buffer.from(await binaryHit.arrayBuffer()),pixels);
        const legacyHit=await read('application/json');assert.deepEqual(await legacyHit.json(),{key:second.key,base64:pixels.toString('base64')});
        const invalid=await projectRequest('previewRead',{project:p.path,id:'../secret'}).catch(e=>e);assert.match(invalid.message,/Unknown asset/);
    }finally{globalThis.fetch=original;}
    assert.deepEqual(await readFile(join(service.previewDir,second.key)),pixels);
});

test('model and mesh preview keys follow linked material and texture changes',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'Preview',document}),request=(op,data)=>service.run(op,{project:p.path,...data});
    const glb=await readFile(new URL('../editor/public/audits/assets/material-emissive.glb',import.meta.url)),model=await request('assetImport',{name:'Model.glb',base64:glb.toString('base64')}),items=await request('assets',{folder:'Model'});
    const mesh=items.find(x=>x.icon==='mesh'&&x.id.endsWith('.mesh.json')),mat=items.find(x=>x.icon==='material'&&x.linked),tex=items.find(x=>x.icon==='image'&&x.linked);
    const keys=async()=>Promise.all([model.id,mesh.assetId,mat.assetId].map(async id=>(await request('previewRead',{id})).key));
    const before=await keys();assert.equal(new Set(before).size,3);
    const old=JSON.parse(Buffer.from((await request('assetRead',{id:mat.assetId})).base64,'base64'));await request('materialSave',{id:mat.assetId,document:{...old,roughness:old.roughness===.123?.321:.123}});
    const changed=await keys();for(let i=0;i<3;i++)assert.notEqual(changed[i],before[i]);
    await request('textureReplace',{id:tex.assetId,name:tex.id,base64:'AAEC'});const replaced=await keys();for(let i=0;i<3;i++)assert.notEqual(replaced[i],changed[i]);
});

test('clip preview cache is distinct per original animation and follows source changes',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'Animation',document}),request=(op,data)=>service.run(op,{project:p.path,...data});
    const glb=await readFile(new URL('../editor/public/audits/assets/animated-robot.glb',import.meta.url)),model=await request('assetImport',{name:'Robot.glb',base64:glb.toString('base64')}),items=await request('assets',{folder:'Robot'}),clips=items.filter(x=>x.id.endsWith('.animation.json'));
    assert.equal(clips.length,2);const keys=async()=>Promise.all([model.id,...clips.map(x=>x.assetId)].map(async id=>(await request('previewRead',{id})).key));const before=await keys();assert.equal(new Set(before).size,3);
    const material=items.find(x=>x.id.endsWith('.mat'));const old=JSON.parse(Buffer.from((await request('assetRead',{id:material.assetId})).base64,'base64'));await request('materialSave',{id:material.assetId,document:{...old,roughness:old.roughness===.123?.321:.123}});const after=await keys();for(let i=0;i<3;i++)assert.notEqual(after[i],before[i]);
});

test('selective preview dependencies match disk cache keys across independent and linked assets',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'Selective',document}),request=(op,data)=>service.run(op,{project:p.path,...data});
    const glb=await readFile(new URL('../editor/public/audits/assets/animated-robot.glb',import.meta.url));
    const model=await request('assetImport',{name:'Robot.glb',base64:glb.toString('base64')}),other=await request('assetImport',{name:'Other.glb',base64:glb.toString('base64')});
    const items=await request('assets',{folder:'Robot'}),otherItems=await request('assets',{folder:'Other'});
    const mat=items.find(x=>x.id.endsWith('.mat')),views=entries=>entries.filter(x=>/\.(mesh|animation)\.json$/i.test(x.id)).map(x=>x.assetId);
    const standalone=[];for(let i=0;i<32;i++)standalone.push((await request('assetCreate',{kind:'material',name:'Independent '+i})).id);
    const candidates=[mat.assetId,model.id,...views(items),other.id,...views(otherItems),...standalone];
    const keys=()=>Promise.all(candidates.map(async id=>(await request('previewRead',{id})).key));
    const before=await keys(),old=JSON.parse(Buffer.from((await request('assetRead',{id:mat.assetId})).base64,'base64'));
    await request('materialSave',{id:mat.assetId,document:{...old,roughness:old.roughness===.123?.321:.123}});
    const start=performance.now(),affected=await request('materialPreviewDependents',{id:mat.assetId,candidates}),elapsed=performance.now()-start,after=await keys();
    assert.deepEqual(new Set(affected),new Set(candidates.filter((id,i)=>before[i]!==after[i])));
    assert.ok(affected.includes(mat.assetId)&&affected.includes(model.id)&&views(items).every(id=>affected.includes(id)));
    assert.ok(!affected.includes(other.id)&&standalone.every(id=>!affected.includes(id)));
    assert.deepEqual(await request('materialPreviewDependents',{id:standalone[0],candidates:standalone}),[standalone[0]]);
    await assert.rejects(request('materialPreviewDependents',{id:mat.assetId,candidates:['../secret']}),/Invalid preview/);
    await assert.rejects(request('materialPreviewDependents',{id:mat.assetId,candidates:[model.id,'asset-00000000-0000-0000-0000-000000000000']}),/Unknown asset/);
    console.info('Selective preview dependency JSON '+JSON.stringify({candidates:candidates.length,global:candidates.length,selective:affected.length,retained:candidates.length-affected.length,totalMs:elapsed}));
});

test('compatible binary GLB reimport preserves IDs, resets authored materials, leaves closed scenes and invalidates previews',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'Reimport',document}),request=(op,data)=>service.run(op,{project:p.path,...data});
    const {parseGLB,viewBytes}=await import('../src/assets/glb.js');
    const original=await readFile(new URL('../editor/public/audits/assets/material-emissive.glb',import.meta.url));
    const model=await request('assetImport',{name:'Model.glb',base64:original.toString('base64')}),items=await request('assets',{folder:'Model'}),mesh=items.find(x=>x.id.endsWith('.mesh.json')),mat=items.find(x=>x.id.endsWith('.mat')),tex=items.find(x=>x.icon==='image');
    const authored=JSON.parse(Buffer.from((await request('assetRead',{id:mat.assetId})).base64,'base64'));await request('materialSave',{id:mat.assetId,document:{...authored,roughness:.123}});
    const manifest=await readFile(join(p.path,p.info.file)),scene=await readFile(join(p.path,'scenes','Main.json')),material=await request('assetRead',{id:mat.assetId}),texture=await request('assetRead',{id:tex.assetId});
    const ids=[model.id,mesh.assetId,mat.assetId],keys=async()=>Promise.all(ids.map(async id=>(await request('previewRead',{id})).key)),before=await keys();
    const reimport=bytes=>request('modelReimport',{id:model.id,name:'Edited.glb',base64:bytes.toString('base64')});
    assert.equal((await reimport(original)).changed,true);const reset=await request('assetRead',{id:mat.assetId});assert.deepEqual(JSON.parse(Buffer.from(reset.base64,'base64')),authored);assert.notDeepEqual(reset,material);assert.equal((await reimport(original)).changed,false);const resetKeys=await keys();assert.notEqual(resetKeys[2],before[2]);
    const edited=Buffer.from(original),parsed=parseGLB(edited),a=parsed.json.accessors[parsed.json.meshes[0].primitives[0].attributes.POSITION],v=viewBytes(parsed,a.bufferView),d=new DataView(v.buffer,v.byteOffset,v.byteLength),offset=a.byteOffset??0;d.setFloat32(offset,d.getFloat32(offset,true)+.125,true);
    const server=createServer((req,res)=>editorRequest(req,res,service));server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(r=>server.close(r)));
    const url=`http://127.0.0.1:${server.address().port}`,meta={op:'modelReimport',data:{project:p.path,id:model.id,name:'Edited.glb'}};
    const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/octet-stream','X-WebGPU-Editor':'1','X-WebGPU-Asset':'1','X-WebGPU-Asset-Meta':encodeURIComponent(JSON.stringify(meta))},body:edited});assert.equal(response.status,200);assert.equal((await response.json()).changed,true);
    assert.deepEqual(await readFile(join(p.path,'assets',model.path)),edited);assert.deepEqual(await readFile(join(p.path,p.info.file)),manifest);assert.deepEqual(await readFile(join(p.path,'scenes','Main.json')),scene);assert.deepEqual(await request('assetRead',{id:mat.assetId}),reset);assert.deepEqual(await request('assetRead',{id:tex.assetId}),texture);
    const after=await keys();assert.notEqual(after[0],before[0]);assert.notEqual(after[1],before[1]);assert.equal(after[2],resetKeys[2]);
    const imageChanged=Buffer.from(edited),image=parseGLB(imageChanged);viewBytes(image,image.json.images[0].bufferView)[0]^=1;
    await assert.rejects(reimport(imageChanged),/embedded images/);
    const incompatible=await readFile(new URL('../editor/public/audits/assets/animated-robot.glb',import.meta.url));await assert.rejects(reimport(incompatible),/unchanged indexed layout/);await assert.rejects(reimport(Buffer.from('bad')),/GLB/);
    await assert.rejects(request('modelReimport',{id:mat.assetId,name:'Edited.glb',base64:edited.toString('base64')}),/Expected GLB/);
    assert.deepEqual(await readFile(join(p.path,'assets',model.path)),edited);assert.deepEqual(await readFile(join(p.path,p.info.file)),manifest);assert.deepEqual(await keys(),after);
});

test('scene assets are derived from actual references, with material values and texture dependencies; legacy files migrate',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'Assets',document}),request=(op,data={})=>service.run(op,{project:p.path,...data});
    const {id}=await request('assetCreate',{kind:'material',name:'Used'}),unused=await request('assetCreate',{kind:'material',name:'Unused'});
    const a=await request('assetImport',{name:'a.png',base64:'AA=='}),b=await request('assetImport',{name:'b.png',base64:'AQ=='});
    const mat={version:1,baseColor:[1,0,0,1],roughness:.2,metallic:.5,maps:{texture:a.id}};
    await request('materialSave',{id,document:mat});
    const doc=structuredClone(document);doc.entities[doc.root].components.render={mesh:'box',material:id};doc.assets=[{id:unused.id,path:'fake'}];
    const file=join(p.path,'scenes','Main.json'),read=async()=>JSON.parse(await readFile(file));
    await request('sceneSave',{name:'Main.json',document:doc});let saved=await read();assert.deepEqual(new Set(saved.assets.map(a=>a.id)),new Set([id,a.id]));assert.deepEqual(saved.assets.find(a=>a.id===id).document,mat);
    const changed={...mat,roughness:.9,maps:{texture:b.id}};
    await request('materialSave',{id,scene:'Main.json',document:changed});saved=await read();assert.deepEqual(new Set(saved.assets.map(a=>a.id)),new Set([id,b.id]));assert.deepEqual(saved.assets.find(a=>a.id===id).document,changed);assert.deepEqual(saved.entities,doc.entities);
    const before=await readFile(file);await request('materialSave',{id:unused.id,scene:'Main.json',document:mat});assert.deepEqual(await readFile(file),before);
    const invalid={...changed,maps:{texture:unused.id}};await assert.rejects(request('materialSave',{id,scene:'Main.json',document:invalid}),/supported texture/);assert.deepEqual(await readFile(file),before);
    delete saved.assets;await writeFile(file,JSON.stringify(saved));await request('sceneOpen',{name:'Main.json'});assert.deepEqual((await read()).assets.find(a=>a.id===id).document,changed);
    await request('sceneSave',{name:'Main.json',document});assert.deepEqual((await read()).assets,[]);
    assert.ok(await request('assetRead',{id}));
});

test('native model dependencies appear in scene assets and unused model packages do not',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'Models',document}),request=(op,data={})=>service.run(op,{project:p.path,...data});
    const importModel=async name=>request('assetImport',{name,base64:(await readFile(new URL('../editor/public/audits/assets/'+name,import.meta.url))).toString('base64')});
    const model=await importModel('animated-robot.glb'),unused=await importModel('material-emissive.glb');
    const doc=structuredClone(document);doc.entities[doc.root].model={asset:model.id,clip:0};
    await request('sceneSave',{name:'Main.json',document:doc});
    const assets=(await request('sceneOpen',{name:'Main.json'})).document.assets;
    const linked=new Set((await request('modelLinks',{id:model.id})).flatMap(m=>m.primitives.map(p=>p.material)).filter(Boolean));
    assert.ok(assets.some(a=>a.id===model.id));assert.ok(!assets.some(a=>a.id===unused.id));for(const id of linked)assert.ok(assets.some(a=>a.id===id&&a.document));
    assert.equal(new Set(assets.map(a=>a.id)).size,assets.length);
});

test('queued writes preserve order and captured scene, keep indicator visible, and recover after errors',async()=>{
    const events=[],calls=[];let release;
    const gate=new Promise(r=>release=r),client=new ProjectSession(async(op,data)=>{calls.push([op,data]);if(calls.length===1)await gate;if(data.document?.fail)throw Error('write failed');return [];},saving=>events.push(saving));
    client.adopt({path:'/project',scene:'A.json',scenes:[]});
    const doc={value:1},first=client.save(doc);doc.value=2;const second=client.save(doc),material=client.saveMaterial('mat',{value:3});
    await Promise.resolve();assert.equal(calls.length,1);assert.deepEqual(events,[true,true,true]);assert.equal(calls[0][1].document.value,1);assert.equal(client.pendingWrites,3);
    release();await Promise.all([first,second,material]);assert.deepEqual(calls.map(([op,data])=>[op,data.document.value]),[['sceneSave',1],['sceneSave',2],['materialSave',3]]);assert.deepEqual(events,[true,true,true,false]);assert.equal(client.pendingWrites,0);
    await assert.rejects(client.save({fail:true}),/write failed/);assert.equal(client.unsaved,true);await client.save({value:4});assert.equal(client.unsaved,false);assert.equal(events.at(-1),false);
});

test('file lock retries only transient errors, with a finite timeout',async()=>{
    const {retryBusy}=await import('../editor/editor-projects.js');let attempts=0;
    assert.equal(await retryBusy(()=>{if(++attempts<3)throw Object.assign(Error('locked'),{code:'EBUSY'});return 'saved';},{timeout:1000,interval:1}),'saved');assert.equal(attempts,3);
    attempts=0;await assert.rejects(retryBusy(()=>{attempts++;throw Object.assign(Error('missing'),{code:'ENOENT'});},{interval:1}),/missing/);assert.equal(attempts,1);
    await assert.rejects(retryBusy(()=>{throw Object.assign(Error('locked'),{code:'EPERM'});},{timeout:0,interval:1}),/locked/);
});

test('10000 actants persist over HTTP, retain GUIDs and material sync under a separate bounded scene budget',async t=>{
    const {service,base}=await fixture(t),{SCENE_LIMIT,JSON_LIMIT}=await import('../editor/public/projects.js');
    const {instantiateScene,sceneLimits}=await import('../src/core/scene.js');
    const world=new World(),root=world.createActant('Large scene');
    for(let i=1;i<sceneLimits.maxActants;i++)root.addChild(world.createActant('Actant '+i));
    const document=serializeScene(root,{format:'entities'}),pretty=Buffer.byteLength(JSON.stringify(document,null,2)+'\n');
    assert.ok(Buffer.byteLength(JSON.stringify(document))>JSON_LIMIT);
    const server=createServer((req,res)=>editorRequest(req,res,service));server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(r=>server.close(r)));
    const url=`http://127.0.0.1:${server.address().port}`,headers={'Content-Type':'application/json','X-WebGPU-Editor':'1',Origin:url,Connection:'close'};
    const http=(op,data,scene=false)=>fetch(url,{method:'POST',headers:{...headers,...(scene?{'X-WebGPU-Scene':'1'}:{})},body:JSON.stringify({op,data})});
    const request=async(op,data,scene=false)=>{const r=await http(op,data,scene),result=await r.json();assert.equal(r.status,200,result.error);return result;};
    const legacy=await http('create',{base,name:'TooLargeLegacy',document});assert.equal(legacy.status,413);await legacy.text();
    const begin=performance.now(),p=await request('create',{base,name:'Large',document},true);
    const file=join(p.path,'scenes','Main.json'),stored=await readFile(file);assert.ok(stored.length<pretty);assert.equal(p.scenes[0].count,sceneLimits.maxActants);
    const id=Object.keys(document.entities).at(-1),mat=await request('assetCreate',{project:p.path,kind:'material',name:'Shared'});
    const before=structuredClone(document);document.entities[id].name='Último actante';document.entities[id].components.render={enabled:true,mesh:'box',material:mat.id};
    const client=new ProjectSession((op,data)=>request(op,data,['create','sceneCreate','sceneSave'].includes(op)));client.adopt(p);
    const startSave=performance.now();await client.save(document);const saveMs=performance.now()-startSave;
    await client.saveMaterial(mat.id,{version:1,baseColor:[1,1,1,1],roughness:.35,metallic:0});
    const loaded=await request('sceneOpen',{project:p.path,name:'Main.json'});assert.equal(loaded.document.entities[id].name,'Último actante');assert.equal(loaded.document.assets[0].document.roughness,.35);
    const restoredWorld=new World(),mesh={},material={},engine={world:restoredWorld,root:restoredWorld.root,renderer:{meshes:new Set([mesh]),materials:new Set([material])}};
    const restored=instantiateScene(engine,loaded.document,{assets:new Map([['box',mesh],[mat.id,material]])});assert.equal(restored.guid,root.guid);assert.equal(restoredWorld.guids.get(id).name,'Último actante');assert.equal(restored.children.size,9999);restored.destroy();assert.equal(restoredWorld.guids.size,1);
    await request('sceneCreate',{project:p.path,name:'Second.json',document:before},true);
    const oversize={...document,extra:'x'.repeat(SCENE_LIMIT)};const rejected=await http('sceneSave',{project:p.path,name:'Main.json',document:oversize},true);assert.equal(rejected.status,413);await rejected.text();
    const forged=await http('materialSave',{project:p.path,id:mat.id,document:{}},true);assert.equal(forged.status,400);assert.match((await forged.json()).error,/Invalid scene write request/);
    const excessive=structuredClone(document);excessive.entities.extra={};await assert.rejects(service.run('sceneSave',{project:p.path,name:'Main.json',document:excessive}),/Scene node limit/);
    assert.equal(JSON.parse(await readFile(file)).entities[id].name,'Último actante');
    t.diagnostic(JSON.stringify({count:sceneLimits.maxActants,prettyBytes:pretty,storedBytes:stored.length,saveMs,totalMs:performance.now()-begin}));
});

test('oversized chunked JSON is discarded without invoking project operations',async t=>{
    const {JSON_LIMIT}=await import('../editor/public/projects.js');
    const {request}=await import('node:http');let calls=0;
    const server=createServer((req,res)=>editorRequest(req,res,{run(){calls++;throw Error('Unexpected project operation');}}));
    server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(r=>server.close(r)));
    const url=`http://127.0.0.1:${server.address().port}`;
    const reply=await new Promise((resolve,reject)=>{
        const req=request(url,{method:'POST',headers:{'Content-Type':'application/json','X-WebGPU-Editor':'1',Origin:url,Connection:'close'}},res=>{
            let body='';res.setEncoding('utf8');res.on('data',chunk=>body+=chunk);res.on('error',reject);res.on('end',()=>resolve({status:res.statusCode,body}));
        });
        req.on('error',reject);req.write(Buffer.alloc(JSON_LIMIT,120));req.end(Buffer.alloc(128*1024,120));
    });
    assert.equal(reply.status,413);assert.equal(JSON.parse(reply.body).error,'Request too large');assert.equal(calls,0);
});

test('detached authored documents transfer to FIFO save without cloning live ECS state',async()=>{
    const world=new World(),root=world.createActant('Before');
    const docs=[];let release;
    const gate=new Promise(r=>release=r);
    const client=new ProjectSession(async(op,data)=>{if(op==='sceneSave'){docs.push(data.document);if(docs.length===1)await gate;}return {name:'A.json'};});
    client.adopt({path:'/project',scene:'A.json',scenes:[]});
    const first=serializeScene(root,{format:'entities'});
    const p1=client.save(first,{takeOwnership:true});
    root.name='After';const second=serializeScene(root,{format:'entities'});
    const p2=client.save(second,{takeOwnership:true});
    root.name='Uncommitted';await Promise.resolve();
    assert.equal(docs.length,1);assert.equal(docs[0],first);assert.equal(docs[0].entities[root.guid].name,'Before');
    release();await Promise.all([p1,p2]);
    assert.equal(docs[1],second);assert.equal(docs[1].entities[root.guid].name,'After');assert.equal(client.pendingWrites,0);
});

test('audio catalogue and scene manifest use registered audio IDs only, reject non-audio and preserve rename',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'Audio',document}),request=(op,data)=>service.run(op,{project:p.path,...data});
    await request('assetCreate',{kind:'folder',name:'Sounds'});
    const clip=await request('assetImport',{folder:'Sounds',name:'clip.wav',base64:'AA=='}),unused=await request('assetImport',{folder:'Sounds',name:'unused.ogg',base64:'AA=='}),text=await request('assetImport',{name:'file.txt',base64:'AA=='});
    assert.deepEqual((await request('audioAssets',{})).map(a=>a.id),[clip.id,unused.id]);
    document.entities[document.root].components.audioSource={enabled:true,clip:clip.id};await request('sceneSave',{name:'Main.json',document});
    const disk=()=>readFile(join(p.path,'scenes','Main.json'),'utf8').then(JSON.parse);
    assert.deepEqual((await disk()).assets,[{id:clip.id,path:'Sounds/clip.wav'}]);
    const invalid=structuredClone(document);invalid.entities[document.root].components.audioSource.clip=text.id;await assert.rejects(request('sceneSave',{name:'Main.json',document:invalid}),/audio asset/);assert.deepEqual((await disk()).assets,[{id:clip.id,path:'Sounds/clip.wav'}]);
    await request('assetMove',{id:clip.id,name:'renamed.wav',folder:'Sounds'});
    const opened=await service.run('open',{path:p.path});assert.deepEqual(opened.document.assets,[{id:clip.id,path:'Sounds/renamed.wav'}]);
    document.entities[document.root].components.audioSource.clip='';await request('sceneSave',{name:'Main.json',document});assert.deepEqual((await disk()).assets,[]);
});

test('script catalogue and manifest are metadata only, reject wrong asset type, preserve rename',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'Scripts',document}),request=(op,data)=>service.run(op,{project:p.path,...data});
    const script=await request('assetImport',{name:'Move.js',base64:Buffer.from('throw Error("must not execute")').toString('base64')}),text=await request('assetImport',{name:'file.txt',base64:'AA=='});
    assert.deepEqual(await request('scriptAssets',{}),[{id:script.id,path:'Move.js'}]);
    document.entities[document.root].components.script={enabled:true,asset:script.id};await request('sceneSave',{name:'Main.json',document});
    const disk=()=>readFile(join(p.path,'scenes','Main.json'),'utf8').then(JSON.parse);
    assert.deepEqual((await disk()).assets,[{id:script.id,path:'Move.js'}]);
    const invalid=structuredClone(document);invalid.entities[document.root].components.script.asset=text.id;await assert.rejects(request('sceneSave',{name:'Main.json',document:invalid}),/script asset/);
    assert.deepEqual((await disk()).assets,[{id:script.id,path:'Move.js'}]);await request('assetMove',{id:script.id,name:'Renamed.js',folder:''});
    const opened=await service.run('open',{path:p.path});assert.deepEqual(opened.document.assets,[{id:script.id,path:'Renamed.js'}]);
});


test('prefab import registers a bounded reusable node document without overwriting files',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'Prefab project',document});
    const request=(op,data={})=>service.run(op,{project:p.path,...data});
    const world=new World(),root=world.createActant('Template'),prefab=serializeScene(root),base64=Buffer.from(JSON.stringify(prefab)).toString('base64');
    const result=await request('assetImport',{name:'Template.prefab.json',base64});
    assert.equal((await request('assets'))[0].kind,'Prefab');assert.equal((await request('assetRead',{id:result.id})).base64,base64);
    await assert.rejects(request('assetImport',{name:'Template.prefab.json',base64}),/EEXIST/);
    await assert.rejects(request('assetImport',{name:'Bad.prefab.json',base64:Buffer.from(JSON.stringify(document)).toString('base64')}),/Invalid prefab/);
    const missing=structuredClone(prefab);missing.nodes[0].components.push({type:'script',data:{enabled:true,asset:'asset-00000000-0000-4000-8000-000000000001'}});
    await assert.rejects(request('assetImport',{name:'Missing.prefab.json',base64:Buffer.from(JSON.stringify(missing)).toString('base64')}),/Unknown asset ID/);
    await assert.rejects(request('assetCreate',{kind:'json',name:'Invalid.prefab'}),/Save as prefab/);
    await assert.rejects(request('assetMove',{id:result.id,name:'Template.json'}),/file type/);
    await request('assetMove',{id:result.id,name:'Renamed.prefab.json'});assert.equal((await request('assetRead',{id:result.id})).base64,base64);
    assert.equal((await request('assets')).length,1);assert.deepEqual(JSON.parse(await readFile(join(p.path,'scenes','Main.json'))),document);
});

test('explicit prefab replacement keeps registry and scenes byte-identical, validates references and skips identical writes',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'Prefab update',document});
    const request=(op,data={})=>service.run(op,{project:p.path,...data});
    const world=new World(),root=world.createActant('Original'),before=serializeScene(root);
    const {id}=await request('assetImport',{name:'Template.prefab.json',base64:Buffer.from(JSON.stringify(before)).toString('base64')});
    await request('assetMove',{id,name:'Moved.prefab.json'});
    const scenePath=join(p.path,'scenes','Main.json'),registryPath=join(p.path,p.info.file),assetPath=join(p.path,'assets','Moved.prefab.json');
    const sceneBytes=await readFile(scenePath),registryBytes=await readFile(registryPath),oldBytes=await readFile(assetPath);
    assert.deepEqual(await request('prefabAssets'),[{id,path:'Moved.prefab.json'}]);
    const client=new ProjectSession((op,data)=>service.run(op,data));client.adopt(p);
    root.name='Updated';const next=serializeScene(root);
    const missing=structuredClone(next);missing.nodes[0].components.push({type:'script',data:{enabled:true,asset:'asset-00000000-0000-4000-8000-000000000001'}});
    await assert.rejects(client.savePrefab(id,missing),/Unknown asset ID/);
    await assert.rejects(client.savePrefab(id,{...next,version:2}),/Invalid prefab/);
    await assert.rejects(client.savePrefab(id,{...next,nodes:[{...next.nodes[0],name:'a'.repeat(2*1024*1024)}]}),/exceeds 2 MiB/);
    assert.deepEqual(await readFile(assetPath),oldBytes);
    const pending=client.savePrefab(id,next);next.nodes[0].name='Mutated after enqueue';
    assert.equal((await pending).changed,true);
    const saved=JSON.parse(await readFile(assetPath));assert.equal(saved.nodes[0].name,'Updated');
    assert.equal((await client.savePrefab(id,saved)).changed,false);
    assert.deepEqual(await readFile(scenePath),sceneBytes);assert.deepEqual(await readFile(registryPath),registryBytes);
    const script=await request('assetCreate',{kind:'script',name:'Code'});
    await assert.rejects(client.savePrefab(script.id,saved),/Expected prefab asset/);
    const reopened=new EditorProjects(base);await reopened.run('open',{path:p.path});
    assert.deepEqual(await reopened.run('prefabAssets',{project:p.path}),[{id,path:'Moved.prefab.json'}]);
});

test('named .xac project manifest, file open, settings and legacy conversion preserve the asset registry',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'Named project',document});
    assert.equal(p.info.file,'Named project.xac');assert.equal(p.info.legacy,false);assert.equal(p.info.startScene,'Main.json');
    const manifest=join(p.path,p.info.file);await assert.rejects(readFile(join(p.path,'project.json')),{code:'ENOENT'});
    const request=(op,data={})=>service.run(op,{project:p.path,...data});
    await request('assetCreate',{kind:'text',name:'Test'});await request('sceneCreate',{name:'Second.json',document});
    const before=JSON.parse(await readFile(manifest));const info=await request('projectSettings',{settings:{startScene:'Second.json',description:'Description'}});
    assert.equal(info.startScene,'Second.json');assert.equal(info.description,'Description');assert.deepEqual(JSON.parse(await readFile(manifest)).assets,before.assets);
    const snapshot=await readFile(manifest);await assert.rejects(request('projectSettings',{settings:{startScene:'../outside.json'}}),/Invalid/);await assert.rejects(request('projectSettings',{settings:{assets:{}}}),/Invalid/);assert.deepEqual(await readFile(manifest),snapshot);
    const opened=await new EditorProjects(base).run('open',{path:manifest});assert.equal(opened.scene,'Second.json');assert.equal(opened.info.description,'Description');
    const {rename}=await import('node:fs/promises');await rename(manifest,join(p.path,'project.json'));const legacy=await service.run('open',{path:p.path});assert.equal(legacy.info.legacy,true);
    const converted=await request('projectConvert');assert.equal(converted.file,'Named project.xac');assert.deepEqual(await readFile(manifest),snapshot);await assert.rejects(readFile(join(p.path,'project.json')),{code:'ENOENT'});
    await writeFile(join(p.path,'Another.xac'),snapshot);await assert.rejects(service.run('open',{path:p.path}),/exactly one/);
});

test('project settings use FIFO patches, snapshot input and keep saving visible until all writes settle',async()=>{
    let release;const gate=new Promise(r=>release=r),calls=[],events=[];const info={description:'old',startScene:'Main.json'};
    const client=new ProjectSession(async(op,data)=>{calls.push([op,data]);if(calls.length===1)await gate;if(data.settings?.description==='fail')throw Error('disk failure');Object.assign(info,data.settings);return {...info};},saving=>events.push(saving));
    const current={path:'/project',info:{...info}};client.adopt(current);
    const settings={description:'new'},first=client.saveSettings(settings);settings.description='mutated';const second=client.saveSettings({startScene:'City.json'});
    await Promise.resolve();assert.equal(calls.length,1);assert.deepEqual(events,[true,true]);release();await Promise.all([first,second]);
    assert.deepEqual(current.info,{description:'new',startScene:'City.json'});assert.deepEqual(events,[true,true,false]);
    await assert.rejects(client.saveSettings({description:'fail'}),/disk failure/);assert.equal(current.info.description,'new');await client.saveSettings({description:'retry'});assert.equal(current.info.description,'retry');assert.equal(events.at(-1),false);
});


test('GLB materials retain source GUID, defaults, optional extensions, textures and provenance across saves and restart',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'Materials',document}),request=(op,data={})=>service.run(op,{project:p.path,...data});
    const {parseGLB}=await import('../src/assets/glb.js');
    const a=parseGLB(await readFile(new URL('../editor/public/audits/assets/material-emissive.glb',import.meta.url))),j=a.json;
    const guid='6be1eafa-7c7d-4f95-9d49-d78e851c32f7';
    j.materials[0].extras={GUID:guid,nested:{arbitrary:[1,'x',null]}};
    j.materials[0].doubleSided=true;
    const texture=j.materials[0].emissiveTexture.index;
    j.materials[0].extensions={...j.materials[0].extensions,KHR_materials_clearcoat:{clearcoatFactor:.7,clearcoatNormalTexture:{index:texture,texCoord:1,extensions:{KHR_texture_transform:{offset:[.2,.3]}}}},VENDOR_material:{data:{preserve:true}}};
    j.textures[texture].sampler=0;j.samplers=[{wrapS:33071,magFilter:9728}];
    const absentIndex=j.materials.push({name:'No GUID'})-1;
    const primitive=j.meshes[0].primitives[0];j.meshes[0].primitives.push({...primitive,material:absentIndex});const implicit={...primitive};delete implicit.material;j.meshes[0].primitives.push(implicit);
    const raw=Buffer.from(JSON.stringify(j)),n=(raw.length+3)&~3,b=(a.bin.length+3)&~3,bytes=Buffer.alloc(28+n+b);
    [0x46546c67,2,bytes.length,n,0x4e4f534a].forEach((v,i)=>bytes.writeUInt32LE(v,i*4));bytes.fill(32,20,20+n);raw.copy(bytes,20);bytes.writeUInt32LE(b,20+n);bytes.writeUInt32LE(0x004e4942,24+n);bytes.set(a.bin,28+n);
    const result=await request('assetImport',{name:'Full.glb',base64:bytes.toString('base64')}),items=await request('assets',{folder:'Full'});
    const entry=items.find(x=>x.id.startsWith('material_0')),fallback=items.find(x=>x.id.startsWith('material_'+absentIndex+'_')),defaultEntry=items.find(x=>x.id.startsWith('material_default'));
    const readMat=async id=>JSON.parse(Buffer.from((await request('assetRead',{id})).base64,'base64'));
    const mat=await readMat(entry.assetId),source=mat.gltf,original=source.material;
    assert.equal(entry.assetId,'asset-'+guid);assert.equal(mat.guid,guid);assert.equal(source.model,result.id);assert.equal(source.index,0);
    assert.deepEqual(original.extras,j.materials[0].extras);assert.equal(original.doubleSided,true);
    assert.equal(original.extensions.KHR_materials_clearcoat.clearcoatFactor,.7);assert.equal(original.extensions.KHR_materials_clearcoat.clearcoatRoughnessFactor,0);
    assert.equal(original.extensions.KHR_materials_volume.attenuationDistance,null);assert.equal(original.extensions.KHR_materials_ior.ior,1.5);
    assert.deepEqual(original.extensions.VENDOR_material,j.materials[0].extensions.VENDOR_material);assert.ok(!source.presentExtensions.includes('KHR_materials_ior'));
    const normal=original.extensions.KHR_materials_clearcoat.clearcoatNormalTexture;assert.equal(normal.scale,1);assert.equal(normal.texCoord,1);assert.deepEqual(normal.extensions.KHR_texture_transform,{offset:[.2,.3],scale:[1,1],rotation:0,texCoord:1});
    const binding=source.textures[texture];assert.equal(binding.asset,mat.maps.emissiveMap);assert.equal(binding.sampler.wrapS,33071);assert.equal(binding.sampler.wrapT,10497);assert.equal(binding.sampler.minFilter,null);assert.equal(binding.uses.emissiveTexture.colorSpace,'srgb');assert.equal(binding.uses['extensions.KHR_materials_clearcoat.clearcoatNormalTexture'].colorSpace,'linear');
    const absent=await readMat(fallback.assetId),defaultMat=await readMat(defaultEntry.assetId);assert.equal(absent.guid,fallback.assetId);assert.equal(defaultMat.guid,defaultEntry.assetId);assert.equal(defaultMat.gltf.index,null);assert.equal(absent.gltf.material.normalTexture,null);assert.equal(absent.gltf.material.pbrMetallicRoughness.baseColorTexture,null);assert.equal(absent.gltf.material.metallicFactor,undefined);assert.equal(absent.metallic,1);
    const links=await request('modelLinks',{id:result.id});assert.deepEqual(links[0].primitives.slice(-2).map(x=>x.material),[fallback.assetId,defaultEntry.assetId]);
    await assert.rejects(request('materialSave',{id:entry.assetId,document:{...mat,guid:'different'}}),/immutable/);
    const {guid:ignored,gltf:provenance,...pbr}=mat;await request('materialSave',{id:entry.assetId,document:{...pbr,roughness:.123}});
    const saved=await readMat(entry.assetId);assert.equal(saved.guid,guid);assert.deepEqual(saved.gltf,source);assert.equal(saved.roughness,.123);
    const other=await request('assetImport',{name:'Copy.glb',base64:bytes.toString('base64')}),copy=(await request('assets',{folder:'Copy'})).find(x=>x.id.startsWith('material_0'));
    assert.notEqual(copy.assetId,entry.assetId);assert.equal((await readMat(copy.assetId)).guid,guid);assert.notEqual(other.id,result.id);
    const reopened=new EditorProjects(base);await reopened.run('open',{path:p.path});const again=await reopened.run('assetRead',{project:p.path,id:entry.assetId});assert.deepEqual(JSON.parse(Buffer.from(again.base64,'base64')),saved);
});


test('shared material is authoritative across three scenes; closed scenes update only on open',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'Shared',document}),request=(op,data={})=>service.run(op,{project:p.path,...data});
    const {id}=await request('assetCreate',{kind:'material',name:'Shared'}),tex=await request('assetImport',{name:'Base.png',base64:'AA=='});
    const mat={version:1,baseColor:[.1,.2,.3,1],roughness:.2,metallic:.5,maps:{texture:tex.id},workflow:'metallicRoughness',specularFactor:.4,specularColor:[1,2,3]};
    await request('materialSave',{id,document:mat});document.entities[document.root].components.render={mesh:'box',material:id};
    await request('sceneSave',{name:'Main.json',document});for(const name of ['Second.json','Third.json'])await request('sceneCreate',{name,document});
    const scene=name=>join(p.path,'scenes',name),old=await readFile(scene('Third.json'));
    const edited={...mat,roughness:.7};await request('materialSave',{id,scene:'Main.json',document:edited});
    assert.deepEqual(await readFile(scene('Third.json')),old);
    const open=async name=>(await request('sceneOpen',{name})).document.assets;
    assert.deepEqual((await open('Second.json')).find(x=>x.id===id).document,edited);
    assert.deepEqual(await readFile(scene('Third.json')),old);
    await writeFile(join(p.path,'assets','Shared.mat'),JSON.stringify({...edited,roughness:.91}));
    const assets=await open('Third.json');assert.equal(assets.find(x=>x.id===id).document.roughness,.91);assert.deepEqual(assets.find(x=>x.id===tex.id),{id:tex.id,path:'Base.png',guid:tex.id,name:'Base.png'});
    const unchanged=await readFile(scene('Third.json'));await open('Third.json');assert.deepEqual(await readFile(scene('Third.json')),unchanged);
    assert.equal((await open('Main.json')).find(x=>x.id===id).document.roughness,.91);
});

test('serialized history snapshots preserve the FIFO document contract and HTTP envelope',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'A',document});
    const server=createServer((req,res)=>editorRequest(req,res,service));server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(r=>server.close(r)));
    const url=`http://127.0.0.1:${server.address().port}`,nativeFetch=globalThis.fetch,calls=[];
    globalThis.fetch=(path,options)=>{calls.push(JSON.parse(options.body));return nativeFetch(url+path,{...options,headers:{...options.headers,Origin:url,Connection:'close'}});};
    t.after(()=>{globalThis.fetch=nativeFetch;});
    const client=new ProjectSession();client.adopt(p);
    const first=structuredClone(document);first.entities[first.root].name='Áctante "東京" \\ 🚀';
    const second=structuredClone(first);(second.metadata??={}).editorCursor=[1,2,3];
    const a=client.save(JSON.stringify(first),{serialized:true}),b=client.save(JSON.stringify(second),{serialized:true});
    await Promise.all([a,b]);
    assert.deepEqual(calls.map(c=>c.data.document),[first,second]);
    assert.ok(calls.every(c=>c.op==='sceneSave'&&c.data.project===p.path&&c.data.name==='Main.json'&&c.data.summaryOnly===true));
    const saved=JSON.parse(await readFile(join(p.path,'scenes','Main.json'),'utf8'));assert.deepEqual(saved,second);
    assert.equal(client.pendingWrites,0);assert.equal(client.unsaved,false);
    const injected=[];const other=new ProjectSession(async(op,data)=>{injected.push(data.document);return {name:'Main.json'};});other.adopt(p);
    await other.save(JSON.stringify(first),{serialized:true});assert.deepEqual(injected,[first]);
    assert.throws(()=>client.save(first,{serialized:true}),/Expected serialized scene snapshot/);
    await assert.rejects(projectRequest('assetRead',{},undefined,'{}'),/Invalid serialized scene request/);
});

test('viewport-only and full scene saves share FIFO, preserve authored data and isolate scenes',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'View',document});
    const path=p.path,file=join(path,'scenes','Main.json'),server=createServer((req,res)=>editorRequest(req,res,service));
    server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(r=>server.close(r)));
    const url=`http://127.0.0.1:${server.address().port}`,nativeFetch=globalThis.fetch,calls=[];
    globalThis.fetch=(path,options)=>{calls.push(JSON.parse(options.body));return nativeFetch(url+path,{...options,headers:{...options.headers,Origin:url,Connection:'close'}});};
    t.after(()=>{globalThis.fetch=nativeFetch;});
    const client=new ProjectSession();client.adopt(p);
    const first={position:[1,2,3],rotation:[.25,-1,0]},second={position:[4,5,6],rotation:[-.5,2,0]};
    const renamed=structuredClone(document);renamed.entities[renamed.root].name='Authored';
    await Promise.all([client.save(JSON.stringify(renamed),{serialized:true,editorViewport:first}),client.save(undefined,{editorViewport:second})]);
    const disk=async()=>JSON.parse(await readFile(file,'utf8'));
    assert.deepEqual(await disk(),{...renamed,metadata:{...renamed.metadata,editorViewport:second}});
    assert.equal(Object.hasOwn(calls[1].data,'document'),false);assert.deepEqual(calls[1].data.editorViewport,second);
    const old=await readFile(file);await assert.rejects(client.save(undefined,{editorViewport:{position:[0,0,0],rotation:[0,1e100,0]}}),/vector/);assert.deepEqual(await readFile(file),old);
    client.unsaved=true;await client.save(undefined,{editorViewport:first});assert.equal(client.unsaved,true);
    const next=await client.createScene('Other.json',document);client.adopt(next);await client.save(undefined,{editorViewport:second});
    assert.deepEqual((await client.openScene('Main.json')).document.metadata.editorViewport,first);
    assert.deepEqual((await client.openScene('Other.json')).document.metadata.editorViewport,second);
    assert.equal(client.pendingWrites,0);
});

test('preview dependency operations read each mesh descriptor once and revalidate on the next operation',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'DescriptorReads',document}),request=(op,data)=>service.run(op,{project:p.path,...data});
    const glb=await readFile(new URL('../editor/public/audits/assets/animated-robot.glb',import.meta.url));
    const model=await request('assetImport',{name:'Robot.glb',base64:glb.toString('base64')}),items=await request('assets',{folder:'Robot'});
    const meshes=items.filter(x=>/\.mesh\.json$/i.test(x.id)),mat=items.find(x=>x.id.endsWith('.mat'));
    const fs=(await import('node:fs')).default,{syncBuiltinESMExports}=await import('node:module'),original=fs.promises.readFile,reads=new Map();
    fs.promises.readFile=(file,...args)=>{if(/\.mesh\.json$/i.test(String(file)))reads.set(file,(reads.get(file)??0)+1);return original(file,...args);};syncBuiltinESMExports();
    try{
        const before=await request('previewRead',{id:meshes[0].assetId});assert.equal(reads.size,meshes.length);assert.ok([...reads.values()].every(n=>n===1));reads.clear();
        const affected=await request('materialPreviewDependents',{id:mat.assetId,candidates:[mat.assetId,model.id,...meshes.map(m=>m.assetId)]});assert.ok(affected.includes(model.id));assert.equal(reads.size,meshes.length);assert.ok([...reads.values()].every(n=>n===1));
        const file=join(p.path,'assets','Robot',meshes[0].id),bytes=await original(file),descriptor=JSON.parse(bytes);
        await writeFile(file,JSON.stringify({...descriptor,version:999}));await assert.rejects(request('previewRead',{id:meshes[0].assetId}),/Invalid mesh descriptor/);
        await writeFile(file,JSON.stringify({...descriptor,label:'Changed descriptor'}));const after=await request('previewRead',{id:meshes[0].assetId});assert.notEqual(after.key,before.key);
    }finally{fs.promises.readFile=original;syncBuiltinESMExports();}
});


test('reference report scans saved scenes, authoritative materials, prefabs and model links without writes',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'References',document}),request=(op,data={})=>service.run(op,{project:p.path,...data});
    const {id:mat}=await request('assetCreate',{kind:'material',name:'Paint'}),{id:old}=await request('assetImport',{name:'Old.png',base64:'AA=='}),{id:tex}=await request('assetImport',{name:'New.png',base64:'AA=='}),{id:script}=await request('assetCreate',{kind:'script',name:'Move'});
    const material={version:1,baseColor:[1,1,1,1],roughness:.5,metallic:0,maps:{texture:old}};
    await request('materialSave',{id:mat,document:material});
    document.entities[document.root].components.render={mesh:'box',material:mat};
    await request('sceneCreate',{name:'Closed.json',document});
    await request('materialSave',{id:mat,document:{...material,maps:{texture:tex}}});
    const world=new World(),root=world.createActant('Template'),prefab=serializeScene(root);
    prefab.nodes[0].components.push({type:'script',data:{enabled:true,asset:script}});
    await request('assetImport',{name:'Template.prefab.json',base64:Buffer.from(JSON.stringify(prefab)).toString('base64')});
    const model=await request('assetImport',{name:'Model.glb',base64:(await readFile(new URL('../editor/public/audits/assets/material-emissive.glb',import.meta.url))).toString('base64')});
    const files=await request('assets',{folder:'Model'}),mesh=files.find(f=>/\.mesh\.json$/.test(f.id)),linked=files.find(f=>/\.mat$/.test(f.id));
    const paths=['References.xac','scenes/Main.json','scenes/Closed.json','assets/Paint.mat','assets/Template.prefab.json'];
    const snapshot=()=>Promise.all(paths.map(path=>readFile(join(p.path,path))));const before=await snapshot();
    const report=await request('assetReferences',{ids:[mat,tex,script,model.id,mesh.assetId,linked.assetId]});
    assert.equal(report.scenes,2);assert.ok(report.registered>=9);
    const edge=(from,to)=>assert.ok(report.references.some(r=>r.from===from&&r.to===to),`${from} -> ${to}`);
    edge('scenes/Closed.json','assets/Paint.mat');edge('assets/Paint.mat','assets/New.png');edge('assets/Template.prefab.json','assets/Move.js');
    edge('assets/Model/Model.glb','assets/Model/'+mesh.id);edge('assets/Model/'+mesh.id,'assets/Model/'+linked.id);
    assert.deepEqual(new Set(report.unreferenced),new Set(['assets/Old.png','assets/Template.prefab.json']));
    assert.equal(report.unreferencedCount,2);assert.equal(report.referenceCount,report.references.length);assert.deepEqual(await snapshot(),before);
    await assert.rejects(request('assetReferences',{ids:[]}),/Invalid reference/);
    await assert.rejects(request('assetReferences',{ids:['asset-00000000-0000-4000-8000-000000000001']}),/Unknown asset ID/);
    const saved=JSON.parse(await readFile(join(p.path,'scenes/Closed.json')));
    for(let i=0;i<101;i++)await writeFile(join(p.path,'scenes',`Extra${i}.json`),JSON.stringify(saved));
    const bounded=await request('assetReferences',{ids:[mat]});assert.equal(bounded.scenes,103);assert.equal(bounded.referenceCount,103);assert.equal(bounded.references.length,100);
    await writeFile(join(p.path,'scenes','Broken.json'),'invalid');await assert.rejects(request('assetReferences',{ids:[mat]}),SyntaxError);
    await rm(join(p.path,'scenes','Broken.json'));await rm(join(p.path,'assets','New.png'));await assert.rejects(request('assetReferences',{ids:[mat]}),/ENOENT/);
});

test('script save is atomic, GUID-scoped and refuses stale external changes',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'Scripts',document}),call=(op,data)=>service.run(op,{project:p.path,...data});
    const script=await call('assetCreate',{kind:'script',name:'Logic'}),file=join(p.path,'assets','Logic.js');
    const {createHash}=await import('node:crypto'),hash=bytes=>createHash('sha256').update(bytes).digest('hex'),before=await readFile(file),expectedHash=hash(before);
    const source='export default class Logic { onUpdate() {} }\n';const saved=await call('scriptSave',{id:script.id,expectedHash,source});
    assert.equal(saved.hash,hash(source));assert.equal(await readFile(file,'utf8'),source);assert.equal(saved.id,script.id);
    await assert.rejects(call('scriptSave',{id:script.id,expectedHash,source:'stale'}),/changed on disk/);assert.equal(await readFile(file,'utf8'),source);
    await writeFile(file,'// external edit');await assert.rejects(call('scriptSave',{id:script.id,expectedHash:saved.hash,source}),/changed on disk/);
    const text=await call('assetCreate',{kind:'text',name:'Notes'});assert.equal((await call('scriptSave',{id:text.id,expectedHash:hash(''),source})).hash,hash(source));assert.equal(await readFile(join(p.path,'assets/Notes.txt'),'utf8'),source);
});

test('script explorer lists project folders lazily and checks module syntax without executing code',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'Workbench',document}),call=(op,data={})=>service.run(op,{project:p.path,...data});
    await mkdir(join(p.path,'assets','nested'));
    await writeFile(join(p.path,'assets','nested','Logic.js'),'throw new Error("never executed"); export default class Logic {}');
    await writeFile(join(p.path,'assets','Notes.txt'),'hello');await writeFile(join(p.path,'Outside.js'),'export default 1');
    await mkdir(join(p.path,'.private'));await writeFile(join(p.path,'.private','hidden.js'),'secret');
    const root=await call('projectFiles');assert.ok(root.some(x=>x.path==='assets'&&x.folder));assert.ok(root.some(x=>x.name==='Workbench.xac'&&x.id===null));assert.ok(root.some(x=>x.path==='Outside.js'&&x.id===null));assert.ok(!root.some(x=>x.name==='.private'));
    const assets=await call('projectFiles',{folder:'assets'});assert.ok(assets.some(x=>x.path==='assets/nested'&&x.folder));assert.ok(assets.some(x=>x.name==='Notes.txt'&&x.id===null));assert.ok(!assets.some(x=>x.name==='Logic.js'));
    const [script]=await call('projectFiles',{folder:'assets/nested'});assert.ok(script.id);assert.equal((await call('scriptAssets')).find(x=>x.path==='nested/Logic.js').id,script.id);
    assert.equal((await call('assetRead',{id:script.id,binary:true,maxBytes:1024})).path,'nested/Logic.js');
    await assert.rejects(call('projectFiles',{folder:'../'}));await assert.rejects(call('projectFiles',{folder:'.private'}));
    if(process.platform!=='win32'){await symlink(base,join(p.path,'assets','outside'));assert.ok(!(await call('projectFiles',{folder:'assets'})).some(x=>x.name==='outside'));await assert.rejects(call('projectFiles',{folder:'assets/outside'}));}
    assert.deepEqual(await call('scriptCheck',{source:'throw new Error("never executed"); export default class Logic {}'}),{ok:true});
    const bad=await call('scriptCheck',{source:'export default class Logic {\n    onUpdate() { const = 1; }\n}'});assert.equal(bad.ok,false);assert.equal(bad.line,2);assert.match(bad.message,/Unexpected/);
    await assert.rejects(call('scriptCheck',{source:'x'.repeat(2*1024*1024+1)}),/exceeds/);
});


test('text workspace edits JS/JSON/HTML/CSS with bounded binary reads, protected project data and optimistic saves',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'TextWorkspace',document}),call=(op,data={})=>service.run(op,{project:p.path,...data});
    const {createHash}=await import('node:crypto'),hash=bytes=>createHash('sha256').update(bytes).digest('hex');
    for(const path of ['assets/config.json','index.html','assets/style.css','Outside.js','README.md','assets/Notes.txt']){
        const file=join(p.path,path);await writeFile(file,'before');
        const result=await call('scriptRead',{path,binary:true});assert.equal(result.path,path);assert.equal(result.bytes.toString(),'before');
        const saved=await call('scriptSave',{path,expectedHash:hash(result.bytes),source:'after'});assert.equal(saved.hash,hash('after'));assert.equal(await readFile(file,'utf8'),'after');
        await assert.rejects(call('scriptSave',{path,expectedHash:hash('before'),source:'stale'}),/changed on disk/);
        assert.equal(await readFile(file,'utf8'),'after');
    }
    assert.ok((await call('projectFiles')).some(x=>x.path==='index.html'&&x.editable));
    assert.ok((await call('projectFiles',{folder:'assets'})).some(x=>x.path==='assets/config.json'&&x.editable));
    for(const path of ['TextWorkspace.xac','../outside.json','.private/secret.json','assets/image.png']){
        await assert.rejects(call('scriptRead',{path,binary:true}),/protected|unsupported/);
        await assert.rejects(call('scriptSave',{path,expectedHash:hash(''),source:'overwrite'}),/protected|unsupported/);
    }
    for(const path of ['assets/model.mesh.json','backups/scene.json']){
        await mkdir(join(p.path,path.split('/')[0]),{recursive:true});await writeFile(join(p.path,path),'{}');
        assert.equal((await call('scriptRead',{path,binary:true})).bytes.toString(),'{}');
        await assert.rejects(call('scriptSave',{path,expectedHash:hash('{}'),source:'overwrite'}),/protected|unsupported/);
        assert.ok((await call('projectFiles',{folder:path.split('/')[0]})).some(x=>x.path===path&&x.editable&&x.copyOnly));
    }
    assert.ok((await call('projectFiles',{folder:'scenes'}))[0].editable);
    const path='scenes/Main.json',original=await call('scriptRead',{path,binary:true}),next=JSON.parse(original.bytes);
    next.entities[next.root].name='Edited scene';delete next.assets;
    const saved=await call('scriptSave',{path,expectedHash:hash(original.bytes),source:JSON.stringify(next)});
    assert.equal(saved.hash,hash(saved.source));assert.equal((await call('sceneOpen',{name:'Main.json'})).document.entities[next.root].name,'Edited scene');
    await assert.rejects(call('scriptSave',{path,expectedHash:saved.hash,source:'{'}),SyntaxError);
    await assert.rejects(call('scriptSave',{path,expectedHash:saved.hash,source:'{}'}),/Invalid scene/);
    const prefab=serializeScene(new World().createActant('Template')),imported=await call('assetImport',{name:'Template.prefab.json',base64:Buffer.from(JSON.stringify(prefab)).toString('base64')});
    const pref=await call('scriptRead',{id:imported.id,binary:true});assert.equal(pref.path,'assets/Template.prefab.json');prefab.nodes[0].name='Edited template';
    await call('scriptSave',{path:pref.path,expectedHash:hash(pref.bytes),source:JSON.stringify(prefab)});assert.deepEqual(JSON.parse(await readFile(join(p.path,pref.path))),prefab);
    assert.ok((await call('projectFiles',{folder:'assets'})).some(x=>x.path===pref.path&&x.editable&&!x.copyOnly));
    if(process.platform!=='win32'){
        await symlink(join(p.path,'scenes/Main.json'),join(p.path,'alias.json'));
        await assert.rejects(call('scriptRead',{path:'alias.json',binary:true}),/Links/);
        await assert.rejects(call('scriptSave',{path:'alias.json',expectedHash:hash(''),source:'overwrite'}),/Links/);
    }
    await writeFile(join(p.path,'assets','large.json'),'x'.repeat(2*1024*1024+1));await assert.rejects(call('scriptRead',{path:'assets/large.json',binary:true}),/read budget/);
});


test('script dependency badges include inactive bindings, other scenes and prefabs and clear when references are removed',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'ScriptLinks',document}),call=(op,data={})=>service.run(op,{project:p.path,...data});
    const {id:a}=await call('assetCreate',{kind:'script',name:'A'}),{id:b}=await call('assetCreate',{kind:'script',name:'B'}),{id:c}=await call('assetCreate',{kind:'script',name:'C'}),{id:d}=await call('assetCreate',{kind:'script',name:'Unused'});
    const bind=(doc,id)=>{doc.entities[doc.root].components.script={enabled:false,bindings:[{asset:id,enabled:false,attributes:{}}]};};
    const main=structuredClone(document);bind(main,a);await call('sceneSave',{name:'Main.json',document:main});
    const other=structuredClone(document);bind(other,b);await call('sceneCreate',{name:'Second.json',document:other});
    const prefab=serializeScene(new World().createActant('Template'));prefab.nodes[0].components.push({type:'script',data:{asset:c}});
    const imported=await call('assetImport',{name:'Template.prefab.json',base64:Buffer.from(JSON.stringify(prefab)).toString('base64')});
    assert.deepEqual(new Set(await call('scriptLinks',{ids:[a,b,c,d]})),new Set([a,b,c]));
    assert.deepEqual(new Set((await call('assets')).filter(x=>x.linked).map(x=>x.assetId)),new Set([a,b,c]));
    await call('sceneSave',{name:'Main.json',document});await call('sceneSave',{name:'Second.json',document});
    prefab.nodes[0].components=[];await call('prefabSave',{id:imported.id,document:prefab});
    assert.deepEqual(await call('scriptLinks',{ids:[a,b,c,d]}),[]);assert.equal((await call('assets')).filter(x=>x.linked).length,0);
});


test('queued scene save cannot be redirected by later scene selection',async()=>{
    let release;const gate=new Promise(r=>release=r),calls=[];
    const client=new ProjectSession(async(op,data)=>{calls.push(data);return {name:data.name};});
    const project={path:'/project',scene:'A.json',scenes:[{name:'A.json'},{name:'B.json'}]};
    client.adopt(project);const wait=client.enqueueWrite(()=>gate);const pending=client.save({value:'A'});
    project.scene='B.json';release();await Promise.all([wait,pending]);
    assert.equal(calls[0].name,'A.json');assert.equal(calls[0].project,'/project');
    assert.equal(calls[0].document.value,'A');
});

test('product audit rejects caller supplied parameters',async t=>{
    const {service}=await fixture(t);
    await assert.rejects(service.run('productAudit',{command:'invalid'}),/Invalid product audit parameters/);
    await assert.rejects(service.run('auditHostMemory',{command:'invalid'}),/Invalid host memory audit parameters/);
    const sample=await service.run('auditHostMemory',{});assert.ok(Number.isSafeInteger(sample.totalBytes)&&sample.totalBytes>0&&sample.freeBytes>=0&&sample.freeBytes<=sample.totalBytes);assert.equal(sample.usedBytes,sample.totalBytes-sample.freeBytes);assert.ok(Number.isSafeInteger(sample.timestamp));
});

test('asset inspector reads GLB metadata without retaining BIN and preserves registered identity',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'Metadata',document}),request=(op,data={})=>service.run(op,{project:p.path,...data});
    const bytes=await readFile(new URL('../editor/public/audits/assets/animated-robot.glb',import.meta.url));
    const result=await request('assetImport',{folder:'',name:'Robot.glb',base64:bytes.toString('base64')});
    const info=await request('assetInfo',{id:result.id});assert.equal(info.bytes,bytes.length);assert.equal(info.path,result.path);assert.ok(info.model.vertices>0);assert.ok(info.model.triangles>0);assert.ok(info.model.animations.length>0);assert.ok(info.model.metadataBytes<bytes.length);assert.ok(info.model.metadataBytes<=JSON_LIMIT);
    await assert.rejects(request('assetInfo',{id:'asset-00000000-0000-4000-8000-000000000001'}),/Unknown asset/);
});
test('asset inspector exposes KTX2 header and signed audio preview, not binary payload',async t=>{
    const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'Media',document}),request=(op,data={})=>service.run(op,{project:p.path,...data});
    const {writeBC7KTX2}=await import('../src/gpu/bc7.js');
    const bytes=writeBC7KTX2({width:4,height:4,format:{name:'bc7-rgba-unorm'},levels:[{width:4,height:4,data:new Uint8Array(16)}]});
    const tex=await request('assetImport',{folder:'',name:'T.ktx2',base64:Buffer.from(bytes).toString('base64')});const info=await request('assetInfo',{id:tex.id});assert.deepEqual(info.texture,{width:4,height:4,levels:1,format:'bc7-rgba-unorm',supercompression:0});
    const audio=await request('assetImport',{folder:'',name:'sound.wav',base64:Buffer.from('WAVE').toString('base64')});const clip=await request('assetInfo',{id:audio.id});assert.ok(clip.mediaURL.startsWith('/__editor/media?key='));assert.equal(clip.bytes,4);assert.equal(clip.data,undefined);
    const server=createServer((req,res)=>service.serveAsset(req,res,new URL(req.url,'http://localhost')).catch(()=>{res.statusCode=400;res.end();}));server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(r=>server.close(r)));
    const url=`http://127.0.0.1:${server.address().port}${clip.mediaURL}`;const response=await fetch(url,{headers:{'sec-fetch-site':'same-origin',Range:'bytes=0-1'}});assert.equal(response.status,206);assert.equal(response.headers.get('content-type'),'audio/wav');assert.equal(await response.text(),'WA');assert.equal((await fetch(url)).status,400);
});

test('catalogue uses the Documents project folder and lists only valid direct projects without opening scenes',async t=>{
    const {dir,base,service}=await fixture(t);
    const {defaultProjectBase}=await import('../editor/editor-projects.js');
    assert.equal(await defaultProjectBase({documents:join(dir,'Documentos redirigidos')}),join(dir,'Documentos redirigidos','xactora proyects'));
    assert.deepEqual(await service.run('projectCatalogue'),{base,projects:[],unavailable:[]});
    const {newDocument}=await import('../editor/public/authoring.js');
    const first=await service.run('create',{base,name:'Juego uno',document:newDocument()});
    const second=await service.run('create',{base,name:'Juego dos',document:newDocument()});
    await service.run('projectSettings',{project:first.path,settings:{description:'Mi mundo'}});
    await mkdir(join(base,'Not project'));await writeFile(join(base,'Not project','keep.txt'),'keep');
    await mkdir(join(base,'Broken'));await writeFile(join(base,'Broken','Broken.xac'),'{}');
    const fresh=new EditorProjects(base),list=await fresh.run('projectCatalogue');
    assert.deepEqual(list.projects.map(x=>x.name).sort(),['Juego dos','Juego uno']);
    assert.equal(list.projects.find(x=>x.name==='Juego uno').description,'Mi mundo');
    assert.deepEqual(list.unavailable.map(x=>x.name),['Broken']);
    assert.equal(fresh.opened.size,0);await assert.rejects(fresh.run('assets',{project:first.path}),/not open/);
    const reopened=await fresh.run('open',{path:join(second.path,second.info.file)});
    assert.equal(reopened.document.version,2);assert.equal(reopened.scene,'Main.json');
    await assert.rejects(fresh.run('projectCatalogue',{path:dir}),/Invalid/);
    assert.equal(await readFile(join(base,'Not project','keep.txt'),'utf8'),'keep');
});

test('catalogue is read-only, skips links and protects engine directory',async t=>{
    const {dir,base,service,document}=await fixture(t),p=await service.run('create',{base,name:'Real',document});
    // Directory junctions also exercise the non-following Windows branch.
    await symlink(p.path,join(base,'Link'),process.platform==='win32'?'junction':'dir');
    const result=await service.run('projectCatalogue');assert.deepEqual(result.projects.map(x=>x.name),['Real']);
    const protectedService=new EditorProjects(base,dir);await assert.rejects(protectedService.run('projectCatalogue'),/outside/);
});

test('global assets search matches nested paths, keeps GUIDs distinct, excludes links and returns to local listing',async t=>{
 const {service,base,document,dir}=await fixture(t),p=await service.run('create',{base,name:'Global',document});
 const call=(op,data={})=>service.run(op,{project:p.path,...data});
 for(const name of ['One','Two']){await call('assetCreate',{kind:'folder',name});await call('assetCreate',{folder:name,kind:'text',name:'Same'});}
 const local=await call('assets',{folder:'One'}),global=await call('assets',{folder:'One',query:'SAME'});
 assert.deepEqual(global.map(x=>x.id),['One/Same.txt','Two/Same.txt']);assert.equal(global[0].assetId,local[0].assetId);assert.notEqual(global[0].assetId,global[1].assetId);
 assert.equal((await call('assets',{folder:'Two'}))[0].assetId,global[1].assetId);
 const outside=join(dir,'search-outside');await mkdir(outside);await writeFile(join(outside,'Same.txt'),'outside');await symlink(outside,join(p.path,'assets','link'),process.platform==='win32'?'junction':'dir');
 assert.equal((await call('assets',{query:'Same'})).length,2);await assert.rejects(call('assets',{query:123}),/Invalid asset search/);
});

test('Gaussian PLY and SOG use signed seekable assets, including a file above the full-read budget',async t=>{
 const {service,base,document}=await fixture(t),p=await service.run('create',{base,name:'Splats',document}),call=(op,data={})=>service.run(op,{project:p.path,...data});
 const {gaussianFixture}=await import('../lab/gaussian-fixture.js'),{sogFixture}=await import('../lab/sog-fixture.js'),{gaussianPLYHeader}=await import('../src/assets/gaussian-splat.js'),{truncate}=await import('node:fs/promises');
 const server=createServer((req,res)=>{if(req.url.startsWith('/__editor/media'))return service.serveAsset(req,res,new URL(req.url,'http://localhost')).catch(()=>{res.statusCode=400;res.end();});return editorRequest(req,res,service);});server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(r=>server.close(r)));
 const url=`http://127.0.0.1:${server.address().port}`,upload=(name,bytes)=>fetch(url,{method:'POST',headers:{'X-WebGPU-Editor':'1','Content-Type':'application/octet-stream','X-WebGPU-Asset':'1','X-WebGPU-Asset-Meta':encodeURIComponent(JSON.stringify({op:'assetImport',data:{project:p.path,name}}))},body:new Blob([bytes])});
 const ply=gaussianFixture(1),response=await upload('street.ply',ply);assert.equal(response.status,200,await response.clone().text());const a=await response.json();const s=await upload('street.sog',sogFixture(2));assert.equal(s.status,200,await s.clone().text());const b=await s.json();const legacy=await upload('legacy.sog',sogFixture(1));assert.equal(legacy.status,200,await legacy.clone().text());const c=await legacy.json();
 const h=gaussianPLYHeader(ply),count=2000000,header=Buffer.from(new TextDecoder().decode(ply.subarray(0,h.end)).replace('vertex 1','vertex '+count));const path=join(p.path,'assets','street.ply');await writeFile(path,header);await truncate(path,header.length+count*h.stride);assert.ok(header.length+count*h.stride>128*1048576);
 await assert.rejects(call('assetRead',{id:a.id,binary:true,maxBytes:128*1048576}),/read budget/);
 for(const [item,name] of [[a,'street.ply'],[b,'street.sog'],[c,'legacy.sog']]){const info=await call('assetRead',{id:item.id,binary:true,seekableSplat:true,maxBytes:128*1048576});assert.equal(info.path,name);assert.ok(info.assetURL);assert.equal(info.bytes,undefined);const r=await fetch(url+info.assetURL,{headers:{'sec-fetch-site':'same-origin',Range:'bytes=0-11'}});assert.equal(r.status,206);assert.equal((await r.arrayBuffer()).byteLength,12);assert.ok(r.headers.get('etag'));}
 assert.equal((await call('splatAssets')).length,3);const invalid=await upload('invalid.sog',new Uint8Array(64));assert.equal(invalid.status,400);assert.equal((await call('splatAssets')).length,3);
});
