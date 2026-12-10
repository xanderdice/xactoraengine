import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { World } from '../src/core/world.js';
import { loadGLB, parseGLB } from '../src/assets/glb.js';
import { SceneSession } from '../editor/session.js';
import { ProjectResources, referencedAssets, encodeAsset, decodeAsset } from '../editor/project-resources.js';

function fixture(files){
    const world=new World(),renderer={meshes:new Set(),materials:new Set(),resources:{release(){}},createMaterial(options){const m={...options,buffer:{}};this.materials.add(m);return m;},createMesh(geometry){const m={indexCount:geometry.indices.length,vertexCount:geometry.vertices.length/8,vertex:{},index:{}};this.meshes.add(m);return m;}};
    const engine={world,root:world.root,renderer,createActant:name=>world.createActant(name),loadGLB(input,options){return loadGLB(this,input,options);}};
    const resources=new ProjectResources(engine,new Map(),async id=>{if(!files[id])throw Error('Unknown asset');return files[id];});
    return {engine,world,renderer,resources,session:new SceneSession(engine,resources.assets)};
}
const modelId='asset-model',materialId='asset-mat';
const file=(path,bytes)=>({path,base64:Buffer.from(bytes).toString('base64')});
test('static GLB uses actual importer, persistent subresource keys, scene roundtrip and release',async()=>{
    const glb=await readFile(new URL('../editor/audits/assets/lod-sample.glb',import.meta.url)),files={[modelId]:file('model.glb',glb)};
    const {resources,session,renderer,world}=fixture(files);const model=await resources.load(modelId),a=resources.place(model,session,[1,0,5]),b=resources.place(model,session,[2,0,5]);
    assert.equal(await resources.load(modelId),model);assert.equal(model.model.root.enabled,false);assert.equal(a.transform.position[0],1);assert.equal(b.transform.position[0],2);
    const document=JSON.parse(JSON.stringify(session.document()));assert.deepEqual([...referencedAssets(document)],[modelId]);const meshCount=renderer.meshes.size,matCount=renderer.materials.size;
    assert.ok(meshCount>0&&matCount>0);session.replace(document);assert.deepEqual(session.document(),document);assert.equal(renderer.meshes.size,meshCount);assert.equal(renderer.materials.size,matCount);
    session.root.destroy();resources.dispose();assert.equal(renderer.meshes.size,0);assert.equal(renderer.materials.size,0);assert.equal(world.actants.size,1);
    files[modelId].path='Models/renamed.glb';const other=fixture(files);await other.resources.prepare(document);other.session.replace(document);assert.deepEqual(other.session.document(),document);other.session.root.destroy();other.resources.dispose();
});
test('unsupported animated GLB is rejected before importing or creating GPU resources',async()=>{
    const bytes=await readFile(new URL('../editor/audits/assets/animated-robot.glb',import.meta.url)),{resources,renderer}=fixture({[modelId]:file('robot.glb',bytes)});
    await assert.rejects(resources.load(modelId),/Animated GLB/);assert.equal(renderer.meshes.size,0);assert.equal(resources.assets.size,0);
});
test('material update reuses persistent key, updates live instances and preserves old material on save failure',async()=>{
    const initial={version:1,baseColor:[1,1,1,1],roughness:.65,metallic:0},next={version:1,baseColor:[0,.5,1,1],roughness:.2,metallic:.8};
    const {resources,session,renderer}=fixture({[materialId]:file('m.material.json',JSON.stringify(initial))}),item=await resources.load(materialId),old=item.material;
    const mesh={};renderer.meshes.add(mesh);resources.assets.set('mesh',mesh);const a=session.add(session.root,'A',[{type:'render',data:{enabled:true,mesh:'mesh',material:materialId}}]),b=session.duplicate(a);
    await assert.rejects(resources.saveMaterial(materialId,next,async()=>{throw Error('disk failure');},session),/disk failure/);assert.equal(a.getComponent('render').material,old);assert.equal(renderer.materials.size,1);
    let saved;await resources.saveMaterial(materialId,next,async doc=>{saved=doc;},session);assert.deepEqual(saved,next);assert.notEqual(a.getComponent('render').material,old);assert.equal(a.getComponent('render').material,b.getComponent('render').material);assert.equal(renderer.materials.size,1);assert.deepEqual([...referencedAssets(session.document())],[materialId]);session.root.destroy();resources.dispose();assert.equal(renderer.materials.size,0);
});
test('binary encoding preserves bytes beyond the encoding chunk boundary',()=>{const bytes=Uint8Array.from({length:100000},(_,i)=>i%256);assert.deepEqual(decodeAsset(encodeAsset(bytes)),bytes);});

// Exercise the actual native texture manager and renderer material ABI; only the
// device allocation/upload calls are simulated. No browser decoder needed for KTX2.
import { TextureManager, textureFormat, levelBytes } from '../src/gpu/textures.js';
import { Resources } from '../src/gpu/resources.js';
import { ResourcePolicy } from '../src/gpu/resource-policy.js';
import { Renderer } from '../src/renderer/renderer.js';
import { newMaterialDocument, materialDocument, materialSnapshot, mergeMaterialDocument, textureMime, materialFieldSchema, materialTextureSlots } from '../editor/material.js';
const imageId='asset-00000000-0000-4000-8000-000000000001',linearId='asset-00000000-0000-4000-8000-000000000002';
const basic={version:1,baseColor:[1,1,1,1],roughness:.65,metallic:0};
function ktx(vk){
    const n=levelBytes(textureFormat(vk),8,8),bytes=new Uint8Array(128+n),v=new DataView(bytes.buffer);
    bytes.set([0xab,0x4b,0x54,0x58,0x20,0x32,0x30,0xbb,0x0d,0x0a,0x1a,0x0a]);
    for(const [offset,value] of [[12,vk],[16,1],[20,8],[24,8],[36,1],[40,1]])v.setUint32(offset,value,true);
    for(const [offset,value] of [[80,128],[88,n],[96,n]])v.setBigUint64(offset,BigInt(value),true);
    return bytes;
}
function texturedFixture(files){
    const f=fixture(files),r=f.renderer;
    globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2};globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2};
    r.device={features:new Set(),limits:{maxTextureDimension2D:4096},createTexture(d){return {width:d.size[0],height:d.size[1],createView(){return this;},destroy(){}};},createBuffer(d){return {size:d.size,destroy(){}};},queue:{writeTexture(){},writeBuffer(){}}};
    r.resources=new Resources(r.device);r.resourcePolicy=new ResourcePolicy(r.resources);r.textureManager=new TextureManager(r.device,r.resources);r.loadKTX2=Renderer.prototype.loadKTX2;r.createMaterial=Renderer.prototype.createMaterial;r.buildMaterialGroups=()=>({});r.nextId=1;r.white=r.whiteLinear={};
    return f;
}
test('new material recipe is valid and independent',()=>{
    const a=newMaterialDocument(),b=newMaterialDocument();assert.deepEqual(a,{version:1,baseColor:[1,1,1,1],roughness:.65,metallic:0});assert.deepEqual(materialDocument(a),a);a.baseColor[0]=0;assert.equal(b.baseColor[0],1);
});
test('material authoring schema is the validation and persistence contract',()=>{
    const fields=Object.fromEntries(Object.entries(materialFieldSchema).map(([key,field])=>[key,structuredClone(field.default)]));
    const maps=Object.fromEntries(Object.keys(materialTextureSlots).map(key=>[key,imageId]));
    const document={version:1,...fields,maps};
    assert.deepEqual(materialDocument(document),document);
    assert.deepEqual(materialSnapshot(document),document);
    assert.deepEqual(newMaterialDocument(),{version:1,...Object.fromEntries(Object.entries(fields).filter(([key])=>materialFieldSchema[key].required))});
    assert.throws(()=>materialDocument({...document,notAuthored:true}),/Unsupported material document/);
    for(const [key,field] of Object.entries(materialFieldSchema)){
        const missing={...document};delete missing[key];
        if(field.required)assert.throws(()=>materialDocument(missing),/Invalid/);
        else assert.equal(Object.hasOwn(materialDocument(missing),key),false);
    }
});
test('PBR extension validates optional values and rejects unknown slots, IDs and extensions',()=>{
    assert.deepEqual(materialDocument(basic),basic);
    const next={...basic,maps:{texture:imageId},emissiveColor:[2,0,4],alphaMode:'mask',alphaCutoff:.4,normalScale:2,aoStrength:.5};assert.deepEqual(materialDocument(next),next);
    for(const invalid of [{maps:{unknown:imageId}},{maps:{texture:'../file.png'}},{maps:null},{emissiveColor:[1,Infinity,0]},{alphaMode:'invalid'},{normalScale:-1},{aoStrength:2}])assert.throws(()=>materialDocument({...basic,...invalid}),/Invalid/);
    assert.equal(textureMime('textures/A.PNG'),'image/png');assert.equal(textureMime('a.constructor'),undefined);assert.equal(textureMime('png'),undefined);
});
test('textured materials share actual TextureManager handles, separate color spaces, roundtrip and release',async()=>{
    const document={...basic,maps:{texture:imageId,emissiveMap:imageId,ormMap:linearId},emissiveColor:[2,0,1],alphaMode:'mask'};
    const other='asset-second',files={[materialId]:file('a.material.json',JSON.stringify(document)),[other]:file('b.material.json',JSON.stringify(document)),[imageId]:file('base.ktx2',ktx(43)),[linearId]:file('orm.ktx2',ktx(37))};
    const {resources,renderer:r,session}=texturedFixture(files),a=await resources.load(materialId),b=await resources.load(other);
    assert.equal(a.material.textures[0],b.material.textures[0]);assert.equal(a.material.textures[0],a.material.emissiveMap);assert.equal(a.material.textures[0].format,'rgba8unorm-srgb');assert.equal(a.material.textures[2].format,'rgba8unorm');
    assert.equal(a.material.alphaMode,'mask');assert.equal(a.material.data[16],2);assert.equal(r.textureManager.handles.size,2);assert.equal(r.textureManager.bytes,512);
    const mesh={};r.meshes.add(mesh);resources.assets.set('mesh',mesh);session.add(session.root,'A',[{type:'render',data:{enabled:true,mesh:'mesh',material:materialId}}]);
    const before=session.document();session.replace(before);assert.deepEqual(session.document(),before);
    let reads=0;const read=resources.read;resources.read=async id=>{reads++;return read(id);};const originalOwner=a.owner,originalHandle=a.material.textures[0];
    await resources.saveMaterial(materialId,{...document,roughness:.3},async()=>{},session);assert.equal(reads,0);assert.equal(a.owner,originalOwner);assert.equal(a.material.textures[0],originalHandle);
    await assert.rejects(resources.saveMaterial(materialId,document,async()=>{throw Error('same maps disk failure');},session),/same maps disk failure/);assert.equal(originalHandle.owners.size,2);
    const old=a.material;await assert.rejects(resources.saveMaterial(materialId,basic,async()=>{throw Error('disk failure');},session),/disk failure/);assert.equal(a.material,old);assert.equal(r.textureManager.handles.size,2);
    await resources.saveMaterial(materialId,basic,async()=>{},session);assert.equal(r.textureManager.handles.size,2);assert.equal(b.material.textures[0].owners.size,1);
    await resources.saveMaterial(other,basic,async()=>{},session);assert.equal(r.textureManager.handles.size,0);assert.equal(r.textureManager.report().sourceBytes,0);
    session.root.destroy();resources.dispose();assert.equal(r.resources.bytes,0);assert.equal(r.resourcePolicy.pendingImportBytes,0);assert.equal(r.resourcePolicy.pendingDecodedBytes,0);
    files[imageId].path='renamed.ktx2';const reopened=texturedFixture(files);await reopened.resources.load(materialId);assert.equal(reopened.renderer.textureManager.handles.size,2);reopened.session.root.destroy();reopened.resources.dispose();assert.equal(reopened.renderer.resources.bytes,0);
});
test('partial texture import and incompatible color space roll back all allocations',async()=>{
    const files={[materialId]:file('a.material.json',JSON.stringify({...basic,maps:{texture:imageId,normalMap:imageId}})),[imageId]:file('base.ktx2',ktx(43))};
    const {resources,renderer:r}=texturedFixture(files);await assert.rejects(resources.load(materialId),/color/);assert.equal(r.textureManager.handles.size,0);assert.equal(r.resources.bytes,0);assert.equal(r.resourcePolicy.pendingImportBytes,0);assert.equal(resources.loaded.size,0);
    files[materialId]=file('a.material.json',JSON.stringify({...basic,maps:{texture:imageId,ormMap:linearId}}));await assert.rejects(resources.load(materialId),/Unknown asset/);assert.equal(r.textureManager.handles.size,0);assert.equal(r.resources.bytes,0);
});

test('raster preview rejects non-image assets without allocating resources',async()=>{
    const bytes=await readFile(new URL('../editor/audits/assets/animated-robot.glb',import.meta.url));
    const {resources,renderer:r}=texturedFixture({[modelId]:file('robot.glb',bytes)});
    await assert.rejects(resources.previewTexture(modelId),/raster image/);assert.equal(r.resourcePolicy.pendingImportBytes,0);
});

// A package's extracted material is the only GPU material for the original model.
test('package model borrows one canonical material, updates every instance, migrates legacy scene keys and releases only its own resources',async()=>{
    const glb=await readFile(new URL('../editor/audits/assets/lod-sample.glb',import.meta.url));
    const files={[modelId]:file('model.glb',glb),[materialId]:file('surface.mat',JSON.stringify(basic))};
    const {resources,renderer,session}=fixture(files);resources.modelLinks=async()=>[{index:0,primitives:[{material:materialId}]}];
    const model=await resources.load(modelId),material=await resources.load(materialId),a=resources.place(model,session,[0,0,0]),b=resources.place(model,session,[1,0,0]);
    const renderOf=root=>{const q=[root];for(const e of q){if(e.getComponent('render'))return e.getComponent('render');q.push(...e.children);}throw Error('No render');};
    assert.equal(renderer.materials.size,1);assert.equal(renderOf(a).material,material.material);assert.equal(renderOf(b).material,material.material);
    const old=material.material;await resources.saveMaterial(materialId,{...basic,metallic:.8},async()=>{},session);
    assert.equal(renderer.materials.size,1);assert.equal(renderer.materials.has(old),false);assert.equal(renderOf(a).material,material.material);assert.equal(renderOf(b).material,material.material);assert.equal(renderOf(model.model.root).material,material.material);
    const c=resources.place(model,session,[2,0,0]);assert.equal(renderOf(c).material,material.material);
    const native=model.model.instantiate();assert.equal(renderOf(native.root).material,material.material);assert.equal(native.materials[0],material.material);
    await resources.saveMaterial(materialId,{...basic,roughness:.2},async()=>{},session);
    assert.equal(renderOf(native.root).material,material.material);assert.equal(native.materials[0],material.material);assert.equal(renderer.materials.size,1);
    native.destroy();
    const doc=session.document(),legacy=structuredClone(doc);for(const e of Object.values(legacy.entities))if(e.components.render)e.components.render.material=modelId+':material:0';
    await resources.prepare(legacy);assert.deepEqual(legacy,doc);session.replace(legacy);assert.deepEqual(session.document(),doc);
    session.root.destroy();resources.dispose();assert.equal(renderer.materials.size,0);assert.equal(renderer.meshes.size,0);
});

test('texture refresh replaces all loaded dependents transactionally, keeps unchanged resource on failure and releases previous residency',async()=>{
    const doc={...basic,maps:{texture:imageId}},other='asset-other',files={[materialId]:file('a.mat',JSON.stringify(doc)),[other]:file('b.mat',JSON.stringify(doc)),[imageId]:file('old.ktx2',ktx(43))};
    const {resources,renderer:r,session}=texturedFixture(files),a=await resources.load(materialId),b=await resources.load(other),mesh={};r.meshes.add(mesh);resources.assets.set('mesh',mesh);
    const e=session.add(session.root,'A',[{type:'render',data:{enabled:true,mesh:'mesh',material:materialId}}]);
    const old=a.material.textures[0],newBytes=ktx(43);newBytes[128]=123;const replacement=file('new.ktx2',newBytes);let writes=0;
    await assert.rejects(resources.refreshTexture(imageId,session,{file:replacement,save:async()=>{throw Error('disk failed');}}),/disk failed/);assert.equal(a.material.textures[0],old);assert.equal(b.material.textures[0],old);assert.equal(r.textureManager.handles.size,1);
    await assert.rejects(resources.refreshTexture(imageId,session,{file:file('bad.ktx2',new Uint8Array(10)),save:async()=>{writes++;}}));assert.equal(writes,0);assert.equal(r.textureManager.handles.size,1);
    assert.equal(await resources.refreshTexture(imageId,session,{file:replacement,save:async()=>{writes++;files[imageId]=replacement;}}),2);assert.equal(writes,1);assert.equal(a.material.textures[0],b.material.textures[0]);assert.notEqual(a.material.textures[0],old);assert.equal(e.getComponent('render').material,a.material);assert.equal(r.textureManager.handles.size,1);assert.equal(r.textureManager.handles.has(old),false);
    session.root.destroy();resources.dispose();assert.equal(r.resources.bytes,0);assert.equal(r.resourcePolicy.pendingImportBytes,0);assert.equal(r.resourcePolicy.pendingDecodedBytes,0);
});

test('preview-only model and material imports are released without evicting existing scene assets',async()=>{
    const glb=await readFile(new URL('../editor/audits/assets/lod-sample.glb',import.meta.url)),files={[modelId]:file('model.glb',glb),[materialId]:file('m.mat',JSON.stringify(basic))};
    const {resources,renderer,session,world}=fixture(files),material=await resources.load(materialId),retained=new Set(resources.loaded.keys()),before=world.actants.size;
    const model=await resources.load(modelId);assert.ok(model.keys.length>0);resources.releaseExcept(retained);
    assert.equal(resources.loaded.size,1);assert.equal(resources.loaded.get(materialId),material);assert.equal(renderer.meshes.size,0);assert.equal(renderer.materials.size,1);assert.equal(world.actants.size,before);assert.ok(model.keys.every(k=>!resources.assets.has(k)));
    session.root.destroy();resources.dispose();assert.equal(renderer.materials.size,0);
});

// Exercise the real audit control flow, resource ownership and material updates.
// Decoder and HDR samples are deliberately synthetic; this is not a GPU visual test.
import { auditTextureVisual } from '../editor/audit.js';
test('texture visual audit completes independently of character fixtures and restores resources',async()=>{
    const {engine,renderer:r,session}=texturedFixture({});
    const original=r.createMaterial({}),actant=engine.createActant('Audit target');
    session.root.addChild(actant);actant.addComponent('render',{material:original,mesh:{}});
    engine.device=r.device;r.device.queue.onSubmittedWorkDone=async()=>{};r.render=()=>{};
    r.readHDR=async()=>{
        const texture=actant.getComponent('render').material.textures[0];
        return Uint16Array.of(texture?.source?.levels[0].data[0]??0,0,0,1);
    };
    const oldDecoder=globalThis.ImageDecoder;
    let decodes=0;
    globalThis.ImageDecoder=class{
        static async isTypeSupported(){return true;}
        async decode(){const color=++decodes;return {image:{visibleRect:{width:2,height:2},format:'RGBA',async copyTo(out){out.fill(color);},close(){}}};}
        close(){}
    };
    const bytes=r.resources.bytes,assets=session.assets.size;
    try{
        const result=await auditTextureVisual(engine,session,actant,null);
        assert.equal(result.passed,true);assert.equal(result.restoredChangedChannels,0);
        assert.equal(result.replacementChangedPixels,1);assert.equal(result.residentAfter,result.residentBefore);
        assert.equal(decodes,2);assert.equal(actant.getComponent('render').material,original);
        assert.equal(session.assets.size,assets);assert.equal(r.resources.bytes,bytes);
        assert.equal(r.materials.size,1);assert.equal(r.textureManager.handles.size,0);
    }finally{
        if(oldDecoder===undefined)delete globalThis.ImageDecoder;else globalThis.ImageDecoder=oldDecoder;
        session.root.destroy();r.resources.dispose();
    }
});

test('scene switch evicts unused packages, keeps borrowed material and reloads old scene by ID',async()=>{
    const glb=await readFile(new URL('../editor/audits/assets/lod-sample.glb',import.meta.url));
    const other='asset-other',unused='asset-unused',files={[modelId]:file('a.glb',glb),[other]:file('b.glb',glb),[materialId]:file('shared.mat',JSON.stringify(basic)),[unused]:file('unused.mat',JSON.stringify(basic))};
    const {resources,session,renderer}=fixture(files);
    resources.modelLinks=async()=>[{index:0,primitives:[{material:materialId}]}];
    const a=await resources.load(modelId),b=await resources.load(other),shared=await resources.load(materialId);
    await resources.load(unused);resources.place(a,session,[0,0,0]);const first=session.document();
    session.remove([...session.root.children][0]);resources.place(b,session,[1,0,0]);const second=session.document();
    session.replace(second);
    const before=renderer.meshes.size;assert.equal(resources.loaded.size,4);
    assert.deepEqual(resources.releaseUnused(second),{before:4,after:2,released:2});
    assert.equal(resources.loaded.get(materialId),shared);assert.equal(renderer.materials.has(shared.material),true);
    assert.ok(renderer.meshes.size<before);assert.equal(renderer.meshes.has(b.model.meshes[0]),true);
    assert.equal(a.model.root.destroyed,true);assert.deepEqual(session.document(),second);
    await resources.prepare(first);session.replace(first);resources.releaseUnused(first);
    assert.equal(resources.loaded.has(other),false);assert.equal(resources.loaded.get(materialId),shared);assert.deepEqual(session.document(),first);
    session.root.destroy();resources.dispose();assert.equal(renderer.meshes.size,0);assert.equal(renderer.materials.size,0);
});

test('history keeps both undo and redo GLB references and borrowed material until last snapshot expires',async()=>{
    const glb=await readFile(new URL('../editor/audits/assets/lod-sample.glb',import.meta.url));
    const other='asset-other',files={[modelId]:file('a.glb',glb),[other]:file('b.glb',glb),[materialId]:file('shared.mat',JSON.stringify(basic))};
    const {resources,session,renderer}=fixture(files);
    resources.modelLinks=async()=>[{index:0,primitives:[{material:materialId}]}];
    const a=await resources.load(modelId),b=await resources.load(other),shared=resources.loaded.get(materialId);
    const empty=session.document(),first=resources.place(a,session,[0,0,0]),undo=session.document();
    session.remove(first);resources.place(b,session,[1,0,0]);const redo=session.document();
    session.replace(empty);
    const undoIds=referencedAssets(undo),redoIds=referencedAssets(redo);
    assert.deepEqual(resources.releaseUnused(empty,[undoIds,redoIds]),{before:3,after:3,released:0});
    session.replace(undo);assert.deepEqual(session.document(),undo);
    session.replace(redo);assert.deepEqual(session.document(),redo);
    session.replace(empty);
    assert.deepEqual(resources.releaseUnused(empty,[undoIds]),{before:3,after:2,released:1});
    assert.equal(b.model.root.destroyed,true);assert.equal(a.model.root.destroyed,false);assert.equal(renderer.materials.has(shared.material),true);
    session.replace(undo);assert.deepEqual(session.document(),undo);
    session.replace(empty);
    assert.deepEqual(resources.releaseUnused(empty),{before:2,after:0,released:2});
    assert.equal(renderer.meshes.size,0);assert.equal(renderer.materials.size,0);
    session.root.destroy();resources.dispose();
});

test('external audio is metadata until explicit playback, then reads once and guards stale targets',async()=>{
    const id='asset-00000000-0000-4000-8000-000000000001', {engine,resources,session}=fixture({});let reads=0,plays=0;
    resources.read=async(key,max)=>{assert.equal(key,id);assert.equal(max,16*1024*1024);reads++;return {path:'sound.wav',bytes:new Uint8Array(44)};};
    engine.renderer.resourcePolicy=new ResourcePolicy({bytes:0,optionalLODBytes:0},2);
    engine.audio={unlock:async()=>{},decode:async bytes=>{assert.equal(bytes.byteLength,44);return {length:100,numberOfChannels:2};},play:(e,b)=>{plays++;return b;}};
    const e=session.add(session.root,'Speaker',[{type:'audioSource',data:{enabled:true,clip:id}}]);const doc=session.document();assert.deepEqual([...referencedAssets(doc)],[id]);
    await resources.prepare(doc);assert.equal(reads,0);assert.equal(resources.loaded.size,0);await resources.playAudio(e);assert.equal(reads,1);assert.equal(plays,1);
    engine.audio.decode=async()=>{e.updateComponent('audioSource',{clip:''});return {length:100,numberOfChannels:1};};await assert.rejects(resources.playAudio(e),/target changed/);assert.equal(plays,1);
});

test('authored script references are retained in the manifest without reading or executing JS',async()=>{
    const {resources,session}=fixture({}),id='asset-00000000-0000-4000-8000-000000000004';
    const actor=session.add(session.root,'Actor',[{type:'script',data:{enabled:true,asset:id}}]),copy=session.duplicate(actor);
    assert.notEqual(copy.guid,actor.guid);assert.equal(copy.getComponent('script').asset,id);session.remove(actor);const doc=session.document();
    assert.deepEqual([...referencedAssets(doc)],[id]);await resources.prepare(doc);assert.equal(resources.loaded.size,0);
    session.replace(doc);assert.deepEqual(session.document(),doc);
});


test('implicit GLB material uses its persistent extracted material, not a second renderer material',async()=>{
    const a=parseGLB(await readFile(new URL('../editor/audits/assets/lod-sample.glb',import.meta.url)));
    delete a.json.meshes[0].primitives[0].material;
    const raw=Buffer.from(JSON.stringify(a.json)),n=(raw.length+3)&~3,b=(a.bin.length+3)&~3,bytes=Buffer.alloc(28+n+b);
    [0x46546c67,2,bytes.length,n,0x4e4f534a].forEach((v,i)=>bytes.writeUInt32LE(v,i*4));bytes.fill(32,20,20+n);raw.copy(bytes,20);bytes.writeUInt32LE(b,20+n);bytes.writeUInt32LE(0x004e4942,24+n);bytes.set(a.bin,28+n);
    const guid='asset-00000000-0000-4000-8000-000000000003';
    const {resources,renderer,session}=fixture({[modelId]:file('model.glb',bytes),[materialId]:file('material_default.mat',JSON.stringify({...basic,guid}))});
    resources.modelLinks=async()=>[{index:0,primitives:[{material:materialId}]}];
    const model=await resources.load(modelId),mat=await resources.load(materialId);assert.equal(model.model.materials[0],mat.material);assert.equal(renderer.materials.size,1);
    await resources.saveMaterial(materialId,{...basic,roughness:.2},async doc=>assert.equal(doc.guid,guid),session);
    assert.equal(mat.document.guid,guid);assert.equal(renderer.materials.size,1);assert.equal(model.model.materials[0],mat.material);
    session.root.destroy();resources.dispose();assert.equal(renderer.materials.size,0);
});


test('opening a scene refreshes stale resident material using the derived snapshot, with shared identity',async()=>{
    const first={...basic,roughness:.2},next={...basic,roughness:.9};
    const files={[materialId]:file('m.mat',JSON.stringify(first))},{resources,session,renderer}=fixture(files);
    const item=await resources.load(materialId),old=item.material;const mesh={};renderer.meshes.add(mesh);resources.assets.set('mesh',mesh);
    const a=session.add(session.root,'A',[{type:'render',data:{enabled:true,mesh:'mesh',material:materialId}}]);const b=session.duplicate(a),document=session.document();
    files[materialId]=file('m.mat',JSON.stringify(next));document.assets=[{id:materialId,path:'m.mat',document:next}];
    await resources.prepare(document,session);assert.notEqual(item.material,old);assert.equal(item.material.roughness,.9);assert.equal(a.getComponent('render').material,item.material);assert.equal(b.getComponent('render').material,item.material);assert.equal(renderer.materials.size,1);
    const same=item.material;await resources.prepare(document,session);assert.equal(item.material,same);
    files[materialId]=file('m.mat','invalid');document.assets[0].document={...next,roughness:.1};await assert.rejects(resources.prepare(document,session));assert.equal(item.material,same);assert.equal(renderer.materials.size,1);
    session.root.destroy();resources.dispose();
});

test('Specular and Specular Glossiness use shared material ABI and texture color spaces',async()=>{
    const {glbMaterialRecipe}=await import('../src/assets/glb.js');
    const sg={extensions:{KHR_materials_pbrSpecularGlossiness:{diffuseFactor:[.3,.4,.5,1],glossinessFactor:.75,specularFactor:[.2,.3,.4],specularGlossinessTexture:{index:1}}}};
    const mr={extensions:{KHR_materials_specular:{specularFactor:.2,specularColorFactor:[2,1,.5],specularTexture:{index:0},specularColorTexture:{index:1}}}};
    const asset={json:{materials:[sg,mr]}};const a=glbMaterialRecipe(asset,0),b=glbMaterialRecipe(asset,1);
    assert.equal(a.properties.workflow,'specularGlossiness');assert.equal(a.properties.roughness,.25);assert.equal(a.properties.metallic,0);assert.deepEqual(a.properties.specularColor,[.2,.3,.4]);assert.equal(a.maps.specularColorMap.index,1);assert.equal(b.properties.specularFactor,.2);assert.equal(b.maps.specularMap.index,0);
    const doc={...basic,workflow:'specularGlossiness',roughness:.25,specularColor:[.2,.3,.4],maps:{specularColorMap:imageId}};
    const other='asset-other',files={[materialId]:file('sg.mat',JSON.stringify(doc)),[other]:file('mr.mat',JSON.stringify({...basic,specularFactor:.2,specularColor:[2,1,.5],maps:{specularMap:linearId,specularColorMap:imageId}})),[imageId]:file('color.ktx2',ktx(43)),[linearId]:file('factor.ktx2',ktx(37))};
    const {resources,renderer:r,session}=texturedFixture(files),x=await resources.load(materialId),y=await resources.load(other);
    assert.deepEqual([...x.material.data.slice(24,27)],[2,0,1]);assert.deepEqual([...y.material.data.slice(24,27)],[1,1,1]);assert.equal(y.material.data[23],Math.fround(.2));assert.equal(x.material.specularColorMap,y.material.specularColorMap);assert.equal(y.material.specularMap.format,'rgba8unorm');assert.equal(x.material.specularColorMap.format,'rgba8unorm-srgb');assert.equal(r.textureManager.handles.size,2);
    assert.throws(()=>materialDocument({...doc,metallic:.5}),/workflow/);assert.throws(()=>materialDocument({...doc,specularColor:[2,1,1]}),/specular/);
    session.root.destroy();resources.dispose();assert.equal(r.resources.bytes,0);
});


test('resident materials discard GLB provenance; edit and repeated unload preserve disk metadata and identity',async()=>{
    const guid='material-original',gltf={model:imageId,index:0,material:{extras:{large:Array.from({length:4096},(_,i)=>({key:i,value:'original '+i}))}},presentExtensions:[],textures:{}};
    const original={...basic,guid,gltf},files={[materialId]:file('m.mat',JSON.stringify(original))};
    const {resources,renderer,session}=fixture(files);
    for(let i=0;i<12;i++){
        const item=await resources.load(materialId);assert.deepEqual(item.document,materialSnapshot(original));assert.equal(item.document.gltf,undefined);
        await resources.saveMaterial(materialId,{...basic,roughness:.25},async recipe=>{assert.equal(recipe.guid,guid);assert.equal(recipe.gltf,undefined);const doc=mergeMaterialDocument(JSON.parse(new TextDecoder().decode(decodeAsset(files[materialId].base64))),recipe);assert.deepEqual(doc.gltf,gltf);files[materialId]=file('m.mat',JSON.stringify(doc));},session);
        assert.equal(item.document.gltf,undefined);assert.equal(item.document.roughness,.25);
        resources.dispose();assert.equal(resources.loaded.size,0);assert.equal(renderer.materials.size,0);
        files[materialId]=file('m.mat',JSON.stringify(original));
    }
    // No cloning of metadata just to derive a render recipe.
    assert.deepEqual(materialSnapshot(original),{...basic,guid});
    assert.throws(()=>materialSnapshot({...original,gltf:{...gltf,index:-1}}),/provenance/);
    session.root.destroy();
});

test('material authoring rejects the same incompatible specular modes as renderer',()=>{
    const {renderer:r}=texturedFixture({});
    for(const properties of [{unlit:true,workflow:'specularGlossiness'},{unlit:true,specularFactor:.3},{unlit:true,specularColor:[1,.5,1]},{unlit:true,maps:{specularMap:imageId}}]){
        assert.throws(()=>materialDocument({...basic,...properties}),/lit PBR/);
        const {maps,...pbr}=properties;assert.throws(()=>r.createMaterial({...pbr,...(maps?{specularMap:{}}:{})}),/lit PBR/);
    }
    const unlit=r.createMaterial({unlit:true});assert.throws(()=>Renderer.prototype.setMaterialTextures.call(r,unlit,{specularMap:{}}),/lit PBR/);assert.equal(unlit.specularMap,undefined);assert.equal(r.materials.size,1);
    assert.doesNotThrow(()=>materialDocument({...basic,unlit:true,specularColor:[1,1,1],specularFactor:1}));
    r.resources.dispose();
});

test('release skips an empty registry and preserves model-first eviction order without touching retained entries',()=>{
    const {resources,renderer}=fixture({}),events=[];
    const document={get version(){throw Error('Empty registry must not traverse scene');}};
    assert.deepEqual(resources.releaseUnused(document),{before:0,after:0,released:0});
    const register=(id,kind)=>{
        const item=kind==='model'?{kind,keys:[id,id+':mesh:0'],model:{destroy(){events.push(id);}}}:{kind,material:{buffer:id}};
        resources.loaded.set(id,item);resources.assets.set(id,item);
        if(kind==='model')resources.assets.set(id+':mesh:0',{});
        return item;
    };
    renderer.resources.release=id=>events.push(id);
    register('asset-mat1','material');register('asset-model1','model');
    const kept=register('asset-keep','material');register('asset-mat2','material');register('asset-model2','model');
    resources.releaseExcept(new Set(['asset-keep']));
    assert.deepEqual(events,['asset-model1','asset-model2','asset-mat1','asset-mat2']);
    assert.deepEqual([...resources.loaded],[['asset-keep',kept]]);
    assert.deepEqual([...resources.assets],[['asset-keep',kept]]);
    resources.releaseExcept(new Set(['asset-keep']));assert.equal(events.length,4);
    resources.dispose();assert.deepEqual(events,['asset-model1','asset-model2','asset-mat1','asset-mat2','asset-keep']);
    assert.equal(resources.assets.size,0);assert.equal(resources.loaded.size,0);
});

// The real GLB loader owns parsing and source admission, including material link resolution.
test('project GLB parses once under source admission and releases reservations on success, denial and cancellation',async()=>{
    const bytes=await readFile(new URL('../editor/audits/assets/lod-sample.glb',import.meta.url));
    const files={[modelId]:file('model.glb',bytes),[materialId]:file('surface.mat',JSON.stringify(basic))};
    const {resources,engine,renderer:r,world}=fixture(files),policy=r.resourcePolicy=new ResourcePolicy({bytes:0,optionalLODBytes:0});
    engine._activeGLBImports=new Set();
    let links=0,parses=0;
    resources.modelLinks=async()=>{links++;assert.equal(policy.pendingImportBytes,bytes.length);assert.equal(engine._activeGLBImports.size,1);return [{index:0,primitives:[{material:materialId}]}];};
    const parse=JSON.parse;JSON.parse=function(text,...args){const value=parse.call(this,text,...args);if(value?.asset?.version==='2.0')parses++;return value;};
    try{
        const model=await resources.load(modelId);assert.equal(parses,1);assert.equal(links,1);assert.equal(model.model.importPerformance.stages.parseGLB.calls,1);assert.equal(r.materials.size,1);
        assert.equal(policy.pendingImportBytes,0);assert.equal(policy.pendingDecodedBytes,0);assert.equal(engine._activeGLBImports.size,0);
        resources.dispose();assert.equal(world.actants.size,2); // world and empty authoring session
        policy.plan.trackedTarget=(bytes.length-1)*4;
        await assert.rejects(resources.load(modelId),/byte limit/);assert.equal(parses,1);assert.equal(links,1);assert.equal(policy.pendingImportBytes,0);
        policy.plan.trackedTarget=bytes.length*8;
        const controller=new AbortController();
        resources.modelLinks=async(id,signal)=>{links++;assert.equal(policy.pendingImportBytes,bytes.length);controller.abort(Error('cancel preparation'));assert.equal(signal.aborted,true);return [];};
        await assert.rejects(resources.load(modelId,{signal:controller.signal}),/cancel preparation/);
        assert.equal(parses,2);assert.equal(links,2);assert.equal(policy.pendingImportBytes,0);assert.equal(policy.pendingDecodedBytes,0);assert.equal(engine._activeGLBImports.size,0);assert.equal(r.meshes.size,0);assert.equal(r.materials.size,0);
    }finally{JSON.parse=parse;resources.dispose();}
});

test('GLB source and linked texture share aggregate input budget during preparation',async()=>{
    const bytes=await readFile(new URL('../editor/audits/assets/lod-sample.glb',import.meta.url));
    const {resources,renderer:r,engine}=texturedFixture({[modelId]:file('model.glb',bytes),[materialId]:file('surface.mat',JSON.stringify({...basic,maps:{texture:imageId}})),[imageId]:file('base.ktx2',ktx(43))});
    resources.modelLinks=async()=>[{index:0,primitives:[{material:materialId}]}];
    r.resourcePolicy.plan.trackedTarget=(bytes.length+1)*4;
    await assert.rejects(resources.load(modelId),/aggregate input budget/);
    assert.equal(r.resourcePolicy.pendingImportBytes,0);assert.equal(r.resourcePolicy.pendingDecodedBytes,0);assert.equal(resources.loaded.size,0);assert.equal(r.materials.size,0);assert.equal(r.textureManager.handles.size,0);assert.equal(engine.lastGLBImport.success,false);
});

test('100 repeated shared model and texture load/release cycles keep exact resource accounting',async()=>{
    const bytes=await readFile(new URL('../editor/audits/assets/lod-sample.glb',import.meta.url)),other='asset-other';
    const doc={...basic,maps:{texture:imageId}},files={[modelId]:file('model.glb',bytes),[materialId]:file('surface.mat',JSON.stringify(doc)),[other]:file('other.mat',JSON.stringify(doc)),[imageId]:file('base.ktx2',ktx(43))};
    const {resources,renderer:r,world,session}=texturedFixture(files);
    resources.modelLinks=async()=>[{index:0,primitives:[{material:materialId}]}];
    const retained=await resources.load(materialId),texture=retained.material.textures[0],keep=new Set(resources.loaded.keys());
    const baseline={entities:world.actants.size,guids:world.guids.size,bytes:r.resources.bytes,source:r.textureManager.report().sourceBytes};
    for(let i=0;i<100;i++){
        await resources.load(modelId,{forPreview:true});const second=await resources.load(other);
        assert.equal(second.material.textures[0],texture);assert.equal(texture.owners.size,2);
        resources.releaseExcept(keep);
        assert.equal(resources.loaded.size,1);assert.equal(resources.loaded.get(materialId),retained);
        assert.equal(r.meshes.size,0);assert.equal(r.materials.size,1);assert.equal(r.textureManager.handles.size,1);assert.equal(texture.owners.size,1);
        assert.deepEqual({entities:world.actants.size,guids:world.guids.size,bytes:r.resources.bytes,source:r.textureManager.report().sourceBytes},baseline);
        assert.equal(r.resourcePolicy.pendingImportBytes,0);assert.equal(r.resourcePolicy.pendingDecodedBytes,0);
    }
    session.root.destroy();resources.dispose();assert.equal(world.actants.size,1);assert.equal(r.resources.bytes,0);assert.equal(r.textureManager.report().sourceBytes,0);
});
