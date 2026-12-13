import test from 'node:test';
import assert from 'node:assert/strict';
import {Renderer} from '../src/renderer/renderer.js';
import {Resources,releaseStaticMesh} from '../src/gpu/resources.js';
import {TextureManager} from '../src/gpu/textures.js';
import {staticLODBytes} from '../src/gpu/resource-policy.js';
import {pbrLayout} from '../src/renderer/material-policy.js';
import {pbrShader,renderWGSL} from '../src/renderer/shaders.js';
import {primitiveGeometry,loadGLB} from '../src/assets/glb.js';
import {boxGeometry,sphereGeometry} from '../src/renderer/geometry.js';
import {generateLODs} from '../src/assets/simplify.js';
import {partitionStaticGeometry} from '../src/streaming/static-partition.js';
import {LODManager} from '../src/renderer/lod.js';
import {ImpostorManager} from '../src/renderer/impostors.js';
import {World} from '../src/core/world.js';

function renderer(){
 globalThis.GPUBufferUsage={VERTEX:1,INDEX:2,COPY_DST:4,UNIFORM:8,STORAGE:16,INDIRECT:32,COPY_SRC:64};globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2,COPY_SRC:4};globalThis.GPUShaderStage={VERTEX:1,FRAGMENT:2};
 const uploads=[],descriptors=[],r=Object.create(Renderer.prototype);
 const device={pushErrorScope(){},popErrorScope:async()=>null,features:new Set(),limits:{maxTextureDimension2D:4096,maxStorageBufferBindingSize:1e7,maxBufferSize:1e7,minStorageBufferOffsetAlignment:256},queue:{writeBuffer(b,offset,data){assert.ok(offset+data.byteLength<=b.size);b.data=new Uint8Array(data.buffer??data,data.byteOffset??0,data.byteLength).slice();},writeTexture(t,data,layout,size){uploads.push({format:t.texture.format,data:data.slice(),layout,size});}},createBuffer:({size,label})=>({size,label,destroy(){this.destroyed=true;}}),createTexture:({size,format,usage})=>({width:size[0],height:size[1],format,usage,createView(){return {texture:this};},destroy(){this.destroyed=true;}}),createSampler:x=>x,createBindGroupLayout:x=>x,createPipelineLayout:x=>x,createBindGroup:x=>x,createShaderModule:({code})=>({code,getCompilationInfo:async()=>({messages:[]})}),createRenderPipelineAsync:async desc=>{descriptors.push(desc);return {getBindGroupLayout:i=>desc.layout.bindGroupLayouts[i]};}};
 Object.assign(r,{device,resources:new Resources(device),nextId:1,meshes:new Set(),materials:new Set(),world:new World(),batches:new Map(),instanceStride:112,casterRevision:0,occluderRevision:0,culling:true,sampler:{},height:480,proj:new Float32Array(16),shadows:{resetBatch(){},releaseBatch(){}},occlusion:{resetBatch(){}},skinning:{resolveMesh:m=>m},impostors:null});
 r.textureManager=new TextureManager(device,r.resources,h=>r.refreshTexture(h));const layout=pbrLayout(device);r.pipeline={getBindGroupLayout:i=>layout.bindGroupLayouts[i]};r.pbrDescriptor={layout,vertex:{module:{},entryPoint:'vs',buffers:[{arrayStride:32}]},fragment:{module:{},entryPoint:'fs',targets:[{format:'rgba16float'}]}};r.compute={getBindGroupLayout:()=>({})};r.lod=new LODManager(r);r.lod.renderGroup=()=>({});r.lod.enabled=false;
 r.white=r.createTexture(1,1,new Uint8Array([255,255,255,255]),{pinned:true});r.whiteLinear=r.createTexture(1,1,new Uint8Array([255,255,255,255]),{colorSpace:'linear',pinned:true});
 return {r,uploads,descriptors};
}
const uvGeometry=()=>{const g=boxGeometry();g.uv2=Float32Array.from({length:g.vertices.length/4},(_,i)=>g.vertices[Math.floor(i/2)*8+6+i%2]);return g;};
const fixture=()=>new Float32Array([4,1,.5,.25,8,2]);
function releaseMat(r,m){r.materials.delete(m);r.resources.release(m.buffer);}

test('UV2 optional storage: unchanged stride, correct accounting, rollback and release',async()=>{
 const {r}=renderer(),g=uvGeometry(),plain=boxGeometry(),baseline=r.resources.bytes;
 const m=r.createMesh(g,{autoLOD:true});assert.deepEqual(await m.lodReady,[]);assert.equal(m.vertex.size,g.vertices.byteLength);assert.equal(m.uv2.size,m.vertexCount*8);assert.equal(r.resources.bytes-baseline,staticLODBytes(g));
 const legacy=r.createMesh(plain);assert.equal(legacy.uv2,undefined);assert.equal(legacy.vertex.size,plain.vertices.byteLength);
 assert.throws(()=>r.createMesh({...g,uv2:new Float32Array(1)}),/UV2/);assert.throws(()=>r.createMesh({...g,uv2:g.uv2.map(()=>NaN)}),/UV2/);
 const create=r.device.createBuffer;r.device.createBuffer=desc=>{if(desc.label==='mesh UV2')throw Error('allocation failed');return create(desc);};const before=r.resources.bytes;assert.throws(()=>r.createMesh(g),/allocation failed/);assert.equal(r.resources.bytes,before);r.device.createBuffer=create;
 releaseStaticMesh(r,m);releaseStaticMesh(r,legacy);assert.equal(r.resources.bytes,baseline);
});

test('HDR lightmap shares normal texture manager, exact half bytes, lifetime and budget',()=>{
 const {r,uploads}=renderer(),baseline=r.resources.bytes,atlas=r.createLightmap(2,1,fixture());assert.equal(atlas.format,'rgba16float');assert.equal(atlas.bytes,16);assert.equal(atlas.source.levels.length,1);assert.equal(r.resources.bytes-baseline,16);
 assert.deepEqual([...new Uint16Array(uploads.at(-1).data.buffer)],[0x4400,0x3c00,0x3800,0x3c00,0x3400,0x4800,0x4000,0x3c00]);assert.equal(uploads.at(-1).layout.bytesPerRow,16);
 const previous=uploads.length;assert.equal(r.createLightmap(2,1,fixture()),atlas);assert.equal(uploads.length,previous);
 assert.throws(()=>r.createLightmap(2,1,new Float32Array([1])),/irradiance/);assert.throws(()=>r.createLightmap(2,1,fixture().map(()=>Infinity)),/irradiance/);assert.throws(()=>r.createLightmap(2,1,fixture().map(()=>-1)),/irradiance/);assert.throws(()=>r.createLightmap(4097,1,new Float32Array()),/irradiance/);
 r.textureManager.budgetBytes=8;assert.throws(()=>r.createLightmap(2,1,fixture()),/budget/);assert.ok(r.releaseTexture(atlas));assert.equal(r.resources.bytes,baseline);
});

test('lightmap pipeline is lazy, shared and preserves group layouts; no mandatory resource growth',async()=>{
 const {r,descriptors}=renderer(),ordinary=r.createMaterial(),atlas=r.createLightmap(2,1,fixture());assert.equal(ordinary.buffer.size,112);assert.equal(ordinary.group.entries.length,9);assert.equal(descriptors.length,0);
 const [a,b]=await Promise.all([r.createLightmappedMaterial({lightmap:{texture:atlas}}),r.createLightmappedMaterial({lightmap:{texture:atlas,rect:[.5,1,.5,0]}})]);
 assert.equal(descriptors.length,1);assert.equal(descriptors[0].vertex.buffers[0].arrayStride,32);assert.equal(descriptors[0].vertex.buffers[1].arrayStride,8);assert.equal(descriptors[0].vertex.buffers[1].attributes[0].shaderLocation,3);
 for(const i of [0,2,3])assert.equal(r.lightmapPipeline.getBindGroupLayout(i),r.pipeline.getBindGroupLayout(i));
 assert.equal(a.buffer.size,128);assert.equal(a.group.entries.length,9);assert.equal(a.lightmapGroup.entries.length,11);assert.deepEqual([...b.data.slice(28)],[.5,1,.5,0]);assert.equal(r.releaseTexture(atlas),false);
 const old=a.lightmapGroup,base=a.group;r.setMaterialTextures(a,{texture:r.whiteLinear});assert.notEqual(a.group,base);assert.notEqual(a.lightmapGroup,old);assert.equal(a.textures[3],atlas);assert.equal(a.lightmapGroup.entries[9].resource.texture,atlas.texture);assert.equal(a.lightmapGroup.entries[10].resource.maxAnisotropy,1);assert.equal(a.lightmapGroup.entries[10].resource.addressModeU,"clamp-to-edge");
 const newGroup=a.lightmapGroup;r.refreshTexture(r.whiteLinear);assert.notEqual(a.lightmapGroup,newGroup);
 const n=r.resources.bytes;for(const options of [{alphaMode:'blend'},{alphaMode:'mask'},{unlit:true},{lightmap:{texture:r.white}},{lightmap:{texture:atlas,rect:[.2,1,0,0]}},{lightmap:{texture:atlas,rect:[1,1,.5,0]}}])await assert.rejects(r.createLightmappedMaterial({lightmap:{texture:atlas},...options}),/Lightmap/);assert.equal(r.resources.bytes,n);
 releaseMat(r,a);assert.equal(r.releaseTexture(atlas),false);releaseMat(r,b);assert.equal(r.releaseTexture(atlas),true);
});

test('failed lazy compilation can retry and disposed renderer does not create a material',async()=>{
 const {r,descriptors}=renderer(),atlas=r.createLightmap(2,1,fixture()),create=r.device.createShaderModule;r.device.createShaderModule=()=>({getCompilationInfo:async()=>({messages:[{type:'error',lineNum:1,message:'test error'}]})});
 await assert.rejects(r.createLightmappedMaterial({lightmap:{texture:atlas}}),/test error/);assert.equal(r.lightmapPipelineTask,null);assert.equal(r.materials.size,0);r.device.createShaderModule=create;await r.createLightmappedMaterial({lightmap:{texture:atlas}});assert.equal(descriptors.length,1);r.disposed=true;await assert.rejects(r.createLightmappedMaterial({lightmap:{texture:atlas}}),/disposed/);
});

test('PBR lightmap is a specialization of shared direct, fog and alpha code, not an extra pass',()=>{
 const source=pbrShader(true);assert.equal(pbrShader(false),renderWGSL);assert.doesNotMatch(renderWGSL,/irradianceMap|lightmapRect|uv2/);assert.match(source,/@location\(3\) uv2:vec2f/);assert.match(source,/o\.uv2=v\.uv2/);assert.match(source,/textureSampleLevel\(irradianceMap,irradianceSampler,lmUV,0\.0\)/);assert.match(source,/base\*\(1\.0-metal\)\*irradiance\*\(ao\/PI\)/);assert.match(source,/var diffuse=vec3f\(0\.0\)/);assert.match(source,/diffuse=select\(incoming\*diffuseEnergy\*\(1\.0-metal\),incoming,matte\)\*diffuseWeight/);assert.match(source,/base\*camera\.ambient\.rgb.*\(1\.0-weight\)/);assert.match(source,/let spec=reflectionEnvironment/);
 assert.equal(source.slice(source.indexOf('if(camera.sun.w>0.0 && !bakedSun)')).replace('*staticVisibility',''),renderWGSL.slice(renderWGSL.indexOf('if(camera.sun.w>0.0 && !bakedSun)')));
});

test('actual batch classification and mixed draws bind UV2 only to the optional pipeline',async()=>{
 const {r}=renderer(),atlas=r.createLightmap(2,1,fixture()),mat=await r.createLightmappedMaterial({lightmap:{texture:atlas}}),normal=r.createMaterial(),g=uvGeometry(),mesh=r.createMesh(g),plain=r.createMesh(boxGeometry());
 const add=(m,t)=>{const e=r.world.createActant();e.addComponent('render',{mesh:m,material:t,lod:false});return e;};
 add(plain,normal);const target=add(mesh,mat);add(plain,mat);r.rebuild();assert.deepEqual(r.opaqueBatches.map(b=>b.lightmapped),[false,true,false]);
 // Mock explicit layout compatibility at draw time, including the return to baseline.
 const groups=new Map(),bound=new Map(),draws=[];let pipeline;const pass={setPipeline(v){pipeline=v;},setBindGroup(i,g){groups.set(i,g);},setVertexBuffer(i,b){bound.set(i,b);},setIndexBuffer(){},drawIndexedIndirect(){assert.equal(groups.get(1).layout,pipeline.getBindGroupLayout(1));if(pipeline===r.lightmapPipeline)assert.equal(bound.get(1),mesh.uv2);draws.push(pipeline);},end(){}};
 Object.assign(r,{hdrView:{},depthView:{},clearColor:[0,0,0,1],postprocessing:{depthNeeded:false},environment:{enabled:false},clusters:{renderGroup:{}},particles:{draw(){} }});
 r.opaque({beginRenderPass:()=>pass});assert.deepEqual(draws,[r.pipeline,r.lightmapPipeline,r.pipeline]);
 target.updateComponent('render',{material:normal});r.rebuild();assert.equal(r.opaqueBatches.filter(b=>b.lightmapped).length,0);target.updateComponent('render',{material:mat});r.rebuild();assert.equal(r.opaqueBatches.filter(b=>b.lightmapped).length,1);
 const im=new ImpostorManager(r);im.enabled=true;assert.equal(im.request(mesh,mat),false);
});

test('manual compatible UV2 LOD works, incompatible automatic simplification/partition is fail-safe',()=>{
 const {r}=renderer(),g=sphereGeometry();g.uv2=new Float32Array(g.vertices.length/4);assert.deepEqual(generateLODs(g),[]);assert.equal(partitionStaticGeometry(g,{minTriangles:1}),null);
 const lower=sphereGeometry(8,6),plain=r.createMesh(lower);lower.uv2=new Float32Array(lower.vertices.length/4);const m=r.createMesh(g),child=r.createMesh(lower);r.lod.set(m,[child],[50]);const calls=[];const batch={lightmapped:true,lod:{spec:m.lod,groups:[{},{}],args:{}}};const pass={setBindGroup(){},setVertexBuffer(i,b){if(i===1)calls.push(b);},setIndexBuffer(){},drawIndexedIndirect(){}};assert.equal(r.lod.draw(pass,batch),true);assert.deepEqual(calls,[m.uv2,child.uv2]);
 // Actual LOD.prepare early guard never issues allocations for incompatible levels.
 r.lod.enabled=true;r.lod.set(m,[plain],[50]);r.batches.set('x',{mesh:m,lightmapped:true,lodEligible:1});r.lod.prepare();assert.equal(r.batches.get('x').lod,undefined);
});

function glbFixture(){
 const pos=new Float32Array([0,0,0,1,0,0,0,1,0]),uv=new Uint16Array([0,65535,65535,0,32768,16384]);const bin=new Uint8Array(pos.byteLength+uv.byteLength);bin.set(new Uint8Array(pos.buffer));bin.set(new Uint8Array(uv.buffer),pos.byteLength);
 const json={asset:{version:'2.0'},buffers:[{byteLength:bin.length}],bufferViews:[{buffer:0,byteLength:pos.byteLength},{buffer:0,byteOffset:pos.byteLength,byteLength:uv.byteLength}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'},{bufferView:1,componentType:5123,normalized:true,count:3,type:'VEC2'}],meshes:[{primitives:[{attributes:{POSITION:0,TEXCOORD_1:1}}]}],nodes:[{mesh:0}],scenes:[{nodes:[0]}]};
 const raw=new TextEncoder().encode(JSON.stringify(json)),n=Math.ceil(raw.length/4)*4,bytes=new Uint8Array(28+n+bin.length),d=new DataView(bytes.buffer);[0x46546c67,2,bytes.length,n,0x4e4f534a].forEach((x,i)=>d.setUint32(i*4,x,true));bytes.fill(32,20,20+n);bytes.set(raw,20);d.setUint32(20+n,bin.length,true);d.setUint32(24+n,0x004e4942,true);bytes.set(bin,28+n);return {json,bin,bytes};
}
test('GLB TEXCOORD_1 opt-in validates normalized accessors and preserves data across clones and last-owner release',async()=>{
 const {json,bin,bytes}=glbFixture(),p=json.meshes[0].primitives[0],a={json,bin};const legacy=primitiveGeometry(a,p),g=primitiveGeometry(a,p,{lightmapUV2:true});assert.equal(legacy.uv2,undefined);assert.deepEqual(g.vertices,legacy.vertices);assert.deepEqual([...g.uv2],[0,1,1,0,Math.fround(32768/65535),Math.fround(16384/65535)]);json.accessors[1].normalized=false;assert.throws(()=>primitiveGeometry(a,p,{lightmapUV2:true}),/TEXCOORD_1/);
 const {r}=renderer(),baseline=r.resources.bytes,engine={renderer:r,world:r.world,createActant:n=>r.world.createActant(n),staticStreaming:{prepare(){throw Error('UV2 must not be partitioned');}}};r.impostors=null;
 const model=await loadGLB(engine,bytes,{lightmapUV2:true,autoLOD:true,autoImpostor:false});const mesh=model.meshes[0];assert.equal(mesh.uv2.size,24);const clone=model.instantiate();assert.equal(clone.meshes[0],mesh);model.destroy();assert.ok(r.resources.live.has(mesh.uv2));clone.destroy();assert.equal(r.resources.bytes,baseline);
});

test('lightmap intensity uses an existing slot, validates ownership, writes only one float and rolls back',async()=>{
 const {r}=renderer(),atlas=r.createLightmap(2,1,fixture()),ordinary=r.createMaterial(),m=await r.createLightmappedMaterial({lightmap:{texture:atlas,intensity:.3}});assert.equal(m.data[14],Math.fround(.3));assert.equal(ordinary.data[14],0);assert.equal(m.buffer.size,128);const bytes=r.resources.bytes,group=m.lightmapGroup,writes=[];r.device.queue.writeBuffer=(b,o,d)=>writes.push([b,o,[...d]]);
 assert.equal(r.setLightmapIntensity(m,.3),false);assert.equal(r.setLightmapIntensity(m,.5),true);assert.deepEqual(writes,[[m.buffer,56,[.5]]]);assert.equal(m.lightmapGroup,group);assert.equal(r.resources.bytes,bytes);
 for(const value of [-1,Infinity,17,NaN])assert.throws(()=>r.setLightmapIntensity(m,value),/intensity/);assert.throws(()=>r.setLightmapIntensity(ordinary,1),/material/);await assert.rejects(r.createLightmappedMaterial({lightmap:{texture:atlas,intensity:-1}}),/intensity/);
 r.device.queue.writeBuffer=()=>{throw Error('write failed');};assert.throws(()=>r.setLightmapIntensity(m,1),/write failed/);assert.equal(m.data[14],.5);
 assert.match(pbrShader(true),/irradiance\*\(ao\/PI\)\*material\.impostor\.z/);assert.doesNotMatch(renderWGSL,/irradiance/);
});


test('lightmap blend uses last reserved float, preserves API default and validates changes',async()=>{
 const {r}=renderer(),atlas=r.createLightmap(2,1,fixture()),legacy=r.createMaterial(),full=await r.createLightmappedMaterial({lightmap:{texture:atlas}}),mixed=await r.createLightmappedMaterial({lightmap:{texture:atlas,blend:.8,intensity:1}});
 assert.equal(legacy.data[15],0);assert.equal(full.data[15],1);assert.equal(mixed.data[15],Math.fround(.8));assert.equal(mixed.buffer.size,128);const bytes=r.resources.bytes,group=mixed.lightmapGroup,writes=[];r.device.queue.writeBuffer=(b,o,d)=>writes.push([b,o,[...d]]);
 assert.equal(r.setLightmapBlend(mixed,.8),false);assert.equal(r.setLightmapBlend(mixed,0),true);assert.deepEqual(writes,[[mixed.buffer,60,[0]]]);assert.equal(mixed.data[14],1);assert.equal(mixed.lightmapGroup,group);assert.equal(r.resources.bytes,bytes);
 for(const v of [-1,1.1,NaN,Infinity]){assert.throws(()=>r.setLightmapBlend(mixed,v),/blend/);await assert.rejects(r.createLightmappedMaterial({lightmap:{texture:atlas,blend:v}}),/blend/);}
 assert.throws(()=>r.setLightmapBlend(legacy,1),/material/);r.device.queue.writeBuffer=()=>{throw Error('write failed');};assert.throws(()=>r.setLightmapBlend(mixed,1),/write failed/);assert.equal(mixed.data[15],0);
 assert.match(pbrShader(true),/if\(weight>0\.0\)/);assert.match(pbrShader(true),/ao,v\.pos,material\.surface\.w<0\.0,reflectance,1\.0-weight/);assert.doesNotMatch(renderWGSL,/diffuseWeight/);
});

test('AutoBake instanced atlas: same material and mesh, independent charts, movement fallback, no idle uploads, off releases',async()=>{
 const {r,descriptors}=renderer(),atlas=r.createLightmap(2,1,fixture()),mesh=r.createMesh(uvGeometry()),mat=await r.createLightmappedMaterial({lightmap:{texture:atlas,instanced:true}});
 assert.equal(r.bakingLights,'autobake');assert.equal(descriptors.length,2);for(const i of [1,2,3])assert.equal(r.atlasPipeline.getBindGroupLayout(i),r.lightmapPipeline.getBindGroupLayout(i));
 const add=(x,mobility)=>{const e=r.world.createActant();e.transform.setPosition(x,0,0);e.addComponent('render',{mesh,material:mat,mobility,lod:false});return e;};
 const a=add(0,'static'),b=add(3,'static'),c=add(6,'dynamic');r.setLightmapChart(a,[.5,1,0,0]);r.setLightmapChart(b,[.5,1,.5,0]);assert.throws(()=>r.setLightmapChart(c,[.5,1,0,0]),/static/);assert.throws(()=>r.setLightmapChart(a,[.2,1,0,0]),/texels/);
 r.stats={};const writes=[];r.device.queue.writeBuffer=(buffer,offset,data,start=0,count)=>{const unit=data.BYTES_PER_ELEMENT??1,n=count??(data.byteLength/unit-start);assert.ok(offset+n*unit<=buffer.size);writes.push([buffer,offset,n*unit]);};
 r.rebuild();r.updateInstances();const batch=[...r.batches.values()].find(b=>b.atlasBuffer),legacy=[...r.batches.values()].find(b=>!b.lightmapped);assert.equal(batch.items.length,2);assert.equal(legacy.items.length,1);assert.deepEqual([...batch.atlasData],[.5,1,0,0,.5,1,.5,0]);assert.equal(r.stats.lightmapInstanceBytes,32);assert.equal(r.stats.lightmapInstanceUploadBytes,32);
 r.cameraBuffer={};r.lightBuffer={};r.lod.debugBuffers=[{}];const atlasGroup=LODManager.prototype.renderGroup.call(r.lod,batch),normalGroup=LODManager.prototype.renderGroup.call(r.lod,legacy);assert.equal(atlasGroup.layout,r.atlasPipeline.getBindGroupLayout(0));assert.equal(atlasGroup.entries[5].resource.buffer,batch.atlasBuffer);assert.equal(atlasGroup.entries[5].resource.size,32);assert.equal(normalGroup.layout,r.pipeline.getBindGroupLayout(0));assert.equal(normalGroup.entries.length,5);
 writes.length=0;r.updateInstances();assert.equal(r.stats.lightmapInstanceUploadBytes,0);assert.equal(writes.length,0);
 b.transform.setPosition(4,0,0);r.updateInstances();assert.deepEqual([...batch.atlasData],[.5,1,0,0,0,0,0,0]);assert.equal(r.stats.lightmapInstanceUploadBytes,16);assert.deepEqual(writes.filter(x=>x[0]===batch.atlasBuffer).map(x=>x.slice(1)),[[16,16]]);
 b.transform.setPosition(3,0,0);r.updateInstances();assert.deepEqual([...batch.atlasData],[.5,1,0,0,.5,1,.5,0]);
 const oldBuffer=batch.atlasBuffer;r.bakingLights='off';r.rebuild();r.updateInstances();assert.ok(!r.resources.live.has(oldBuffer));assert.equal(r.batches.size,1);assert.equal(r.stats.lightmapInstanceBytes,0);assert.throws(()=>{r.bakingLights='typo';},/bakingLights/);
 r.bakingLights='autobake';r.rebuild();r.updateInstances();assert.equal(r.stats.lightmapInstanceBytes,32);r.setLightmapChart(a,null);r.rebuild();r.updateInstances();assert.deepEqual([...r.batches.values()].find(b=>b.atlasBuffer).atlasData.slice(0,4),new Float32Array(4));
 assert.match(pbrShader(true,true),/atlasRects\[instanceId\]/);assert.match(pbrShader(true,true),/v\.atlasRect\.x>0\.0/);assert.doesNotMatch(pbrShader(true),/atlasRects/);assert.doesNotMatch(renderWGSL,/atlasRects/);
});


test('packed RGB9E5 halves atlas memory, preserves representable HDR and rejects unsafe precision',async()=>{
 const {r,uploads}=renderer(),baseline=r.resources.bytes,rgb=fixture(),packed=r.createLightmap(2,1,rgb,{format:'auto'});
 assert.equal(packed.format,'rgb9e5ufloat');assert.equal(packed.bytes,8);assert.equal(uploads.at(-1).layout.bytesPerRow,8);
 const raw=new DataView(uploads.at(-1).data.buffer);for(let i=0;i<2;i++){const word=raw.getUint32(i*4,true),step=2**((word>>>27)-24);assert.deepEqual([word&511,(word>>>9)&511,(word>>>18)&511].map(v=>v*step),[...rgb.slice(i*3,i*3+3)]);}
 const m=await r.createLightmappedMaterial({lightmap:{texture:packed}});assert.equal(m.lightmap,packed);releaseMat(r,m);
 assert.equal(r.createLightmap(2,1,rgb,{format:'rgb9e5ufloat'}),packed);
 const dark=new Float32Array([1000,.01,.1]);const full=r.createLightmap(1,1,dark,{format:'auto'});assert.equal(full.format,'rgba16float');assert.throws(()=>r.createLightmap(1,1,dark,{format:'rgb9e5ufloat'}),/precision/);
 assert.throws(()=>r.createLightmap(2,1,rgb,{format:'bad'}),/format/);
 r.releaseTexture(full);r.releaseTexture(packed);assert.equal(r.resources.bytes,baseline);
});
test('BC6H native compressed texture can be bound as single-level lightmap, only with feature',async()=>{
 const {r,uploads}=renderer();const {textureFormat}=await import('../src/gpu/textures.js');
 const source={format:textureFormat(143),levels:[{width:8,height:8,data:new Uint8Array(64)}]};
 assert.throws(()=>r.textureManager.create(source),/no soporta/);r.device.features.add('texture-compression-bc');
 const h=r.textureManager.create(source);assert.equal(h.format,'bc6h-rgb-ufloat');assert.equal(h.bytes,64);assert.equal(uploads.at(-1).layout.bytesPerRow,32);
 const m=await r.createLightmappedMaterial({lightmap:{texture:h}});assert.equal(m.lightmap,h);releaseMat(r,m);assert.ok(r.releaseTexture(h));
});

import {bc6hLightmapFixture} from '../editor/audits/lightmap-audit.js';
test('HDR atlas variant selects native BC6H, lazy RGB fallback, rejects invalid assets and preserves ownership',async()=>{
 const {r,uploads}=renderer(),{width,height,ktx2,rgb}=bc6hLightmapFixture(),baseline=r.resources.bytes;let calls=0;
 const source={width,height,ktx2,rgb:()=>{calls++;return rgb;}};
 const fallback=await r.loadLightmap(source);assert.equal(calls,1);assert.equal(fallback.bytes,256);assert.equal(fallback.format,'rgb9e5ufloat');
 r.device.features.add('texture-compression-bc');const compressed=await r.loadLightmap(source);assert.equal(calls,1);assert.equal(compressed.bytes,64);assert.equal(compressed.format,'bc6h-rgb-ufloat');assert.equal(uploads.at(-1).layout.bytesPerRow,32);
 const n=uploads.length;assert.equal(await r.loadLightmap(source),compressed);assert.equal(uploads.length,n);
 await assert.rejects(r.loadLightmap({...source,width:4}),/KTX2/);await assert.rejects(r.loadLightmap({...source,ktx2:ktx2.slice(0,-1)}),/truncado/);assert.equal(calls,1);
 r.device.features.clear();await assert.rejects(r.loadLightmap({...source,rgb:null}),/fallback/);
 const full=await r.loadLightmap({...source,format:'rgba16float'});assert.equal(full.bytes,512);assert.equal(calls,2);
 for(const t of [fallback,compressed,full])assert.ok(r.releaseTexture(t));assert.equal(r.resources.bytes,baseline);
});

test('structural streaming retains unchanged rigid batches, uploads only new pages and refreshes edited instances',()=>{
 const {r}=renderer(),mesh=r.createMesh(boxGeometry()),material=r.createMaterial();r.stats={};const writes=[];
 r.device.queue.writeBuffer=(buffer,offset,data,start=0,count)=>{const unit=data.BYTES_PER_ELEMENT??1,n=count??(data.byteLength/unit-start);assert.ok(offset+n*unit<=buffer.size);writes.push([buffer,offset,n*unit]);};
 const add=(m=mesh)=>{const e=r.world.createActant();e.addComponent('render',{mesh:m,material,lod:false});return e;};
 const items=Array.from({length:2000},()=>add());r.rebuild();r.updateInstances();assert.equal(r.stats.instanceUploadBytes,224000);
 const b=[...r.batches.values()][0],group=b.computeGroup,renderGroup=b.renderGroup,buffer=b.instances;
 const page=r.createMesh(boxGeometry());const other=add(page);writes.length=0;r.rebuild();r.updateInstances();
 assert.equal(r.stats.rebuildRetainedInstances,2000);assert.equal(r.stats.rebuildRetainedBatches,1);assert.equal(r.stats.instanceUploadBytes,112);assert.equal(b.computeGroup,group);assert.equal(b.renderGroup,renderGroup);assert.equal(b.instances,buffer);assert.ok(!writes.some(x=>x[0]===buffer));
 r.world.touch();r.rebuild();r.updateInstances();assert.equal(r.stats.instanceUploadBytes,224112);assert.equal(r.stats.rebuildRetainedInstances,0);
 items[1].transform.setPosition(5,0,0);other.destroy();r.rebuild();r.updateInstances();assert.equal(r.stats.rebuildRetainedInstances,2000);assert.equal(r.stats.instanceUploadBytes,112);assert.equal(b.data[28+12],5);
 items[0].updateComponent('render',{color:[.2,.3,.4,1],receiveShadows:false,occluder:true,lod:true});r.rebuild();r.updateInstances();assert.equal(r.stats.rebuildRetainedInstances,0);assert.equal(b.data[16],Math.fround(.2));assert.equal(b.data[24],0);assert.equal(b.data[25],1);
 items[0].getComponent('render').color[0]=.9;r.world.touch();r.rebuild();r.updateInstances();assert.equal(r.stats.rebuildRetainedInstances,0);assert.equal(b.data[16],Math.fround(.9));
 const next=add(page);r.rebuild();r.updateInstances();assert.equal(r.stats.rebuildRetainedInstances,2000);next.destroy();r.rebuild();r.updateInstances();assert.equal(r.stats.instanceUploadBytes,0);
});


test('structural streaming retains lightmapped batches and chart data; chart edits and mobility fallback stay correct',async()=>{
 const {r}=renderer(),atlas=r.createLightmap(2,1,fixture()),mesh=r.createMesh(uvGeometry()),page=r.createMesh(boxGeometry()),legacy=r.createMaterial(),mat=await r.createLightmappedMaterial({lightmap:{texture:atlas,instanced:true}}),single=await r.createLightmappedMaterial({lightmap:{texture:atlas}});
 r.stats={};r.device.queue.writeBuffer=(b,o,data,start=0,count)=>{const unit=data.BYTES_PER_ELEMENT??1,n=count??(data.byteLength/unit-start);assert.ok(o+n*unit<=b.size);};
 const add=(m=mat,g=mesh)=>{const e=r.world.createActant();e.addComponent('render',{mesh:g,material:m,lod:false,mobility:'static'});return e;};
 const items=Array.from({length:100},(_,i)=>{const e=add();e.transform.setPosition(i,0,0);r.setLightmapChart(e,[.5,1,i%2*.5,0]);return e;});
 const simple=add(single);r.rebuild();r.updateInstances();assert.equal(r.stats.instanceUploadBytes,101*112);assert.equal(r.stats.lightmapInstanceUploadBytes,1600);
 const b=[...r.batches.values()].find(b=>b.atlasBuffer),binding=b.renderGroup,buffer=b.atlasBuffer,rects=b.atlasData.slice();
 const extra=add(legacy,page);r.rebuild();r.updateInstances();assert.equal(r.stats.rebuildRetainedInstances,101);assert.equal(r.stats.instanceUploadBytes,112);assert.equal(r.stats.lightmapInstanceUploadBytes,0);assert.equal(b.renderGroup,binding);assert.equal(b.atlasBuffer,buffer);assert.deepEqual(b.atlasData,rects);
 // Even with a structural revision, transform updates invalidate only the moved chart.
 items[1].transform.setPosition(10,0,0);extra.destroy();r.rebuild();r.updateInstances();assert.equal(r.stats.rebuildRetainedInstances,101);assert.equal(r.stats.instanceUploadBytes,112);assert.equal(r.stats.lightmapInstanceUploadBytes,16);assert.deepEqual([...b.atlasData.slice(4,8)],[0,0,0,0]);
 items[1].transform.setPosition(1,0,0);r.updateInstances();assert.deepEqual(b.atlasData,rects);
 r.setLightmapChart(items[0],[.5,1,.5,0]);r.rebuild();r.updateInstances();assert.deepEqual([...b.atlasData.slice(0,4)],[.5,1,.5,0]);assert.equal(r.stats.lightmapInstanceUploadBytes,1600);
 r.setLightmapChart(items[0],null);r.rebuild();r.updateInstances();assert.deepEqual([...b.atlasData.slice(0,4)],[0,0,0,0]);
 items[1].updateComponent('render',{mobility:'dynamic'});r.setLightmapChart(items[1],null);r.rebuild();r.updateInstances();assert.equal(items[1].getComponent('render').lightmapChart,null);assert.equal(b.items.length,99);assert.equal(r.stats.rebuildRetainedInstances,1);
 r.world.touch();r.rebuild();r.updateInstances();assert.equal(r.stats.rebuildRetainedInstances,0);assert.equal(r.stats.lightmapInstanceUploadBytes,99*16);
 r.bakingLights='off';r.rebuild();r.updateInstances();assert.equal(r.stats.lightmapInstanceBytes,0);assert.ok(!r.resources.live.has(buffer));
});

import {VisualStreaming} from '../src/streaming/visual.js';
import {ResourcePolicy} from '../src/gpu/resource-policy.js';
import {writeLightmapChart} from '../src/renderer/material-policy.js';
test('regional lightmaps share texture ownership, preserve chart on rebase and release on teleport',async()=>{
 const {r}=renderer();r.resourcePolicy=new ResourcePolicy(r.resources,4);r.width=640;await r.prepareLightmapPipeline(true);
 const base=r.createMaterial({color:[.2,.3,.4,1],metallic:.25,roughness:.8,emissive:.1}),mesh=r.createMesh(uvGeometry()),baseline=r.resources.bytes;
 const atlas={width:2,height:1,rgb:fixture()},camera=r.world.createActant();camera.addComponent('camera',{far:30,fov:60});
 const stream=new VisualStreaming(r,r.world),source=(x,z)=>[{mesh,material:base,position:[x*64+1,0,z*64+1],lightmap:{atlas,rect:[.5,1,x===0?0:.5,0]}}];
 const settle=()=>{for(let i=0;i<20;i++){stream.update(camera);if(stream.settled)return stream.report();}throw Error('not settled');};
 stream.configure({source,contains:(x,z)=>z===0&&(x===0||x===1)});
 let report=settle();assert.equal(report.failedChunks,0);assert.equal(report.residentChunks,2);assert.deepEqual(report.lightmaps,{residentAtlases:1,residentBytes:8,fallbackReceivers:0});
 const first=stream.tiles.get('0,0'),second=stream.tiles.get('1,0'),e=first.entities[0],c=e.getComponent('render'),tex=c.material.lightmap;
 assert.equal(tex,second.entities[0].getComponent('render').material.lightmap);assert.equal(tex.owners.size,2);assert.deepEqual(c.material.data.slice(0,14),base.data.slice(0,14));assert.equal(r.releaseTexture(tex),false);
 const out=new Float32Array(4);assert.ok(writeLightmapChart(c,e.transform.update(),out,0));r.world.rebaseOrigin(64,0);assert.ok(writeLightmapChart(c,e.transform.update(),out,0));assert.deepEqual([...out],[.5,1,0,0]);e.transform.setPosition(-62,0,1);assert.equal(writeLightmapChart(c,e.transform.update(),out,0),false);e.transform.setPosition(-63,0,1);assert.ok(writeLightmapChart(c,e.transform.update(),out,0));
 stream.release('0,0');assert.equal(tex.owners.size,1);assert.ok(r.textureManager.handles.has(tex));camera.transform.setPosition(10000,0,10000);report=settle();assert.equal(report.residentChunks,0);assert.equal(report.lightmaps.residentBytes,0);assert.equal(r.resources.bytes,baseline);assert.ok(!r.textureManager.handles.has(tex));
 camera.transform.setPosition(-64,0,0);report=settle();assert.equal(report.lightmaps.residentBytes,8);stream.disable();assert.equal(r.resources.bytes,baseline);
 // Texture budget exhaustion must preserve geometry with the original material.
 r.textureManager.budgetBytes=r.textureManager.bytes;stream.configure({source,contains:(x,z)=>x===0&&z===0});report=settle();assert.equal(report.failedChunks,0);assert.deepEqual(report.lightmaps,{residentAtlases:0,residentBytes:0,fallbackReceivers:1});assert.equal(stream.tiles.get('0,0').entities[0].getComponent('render').material,base);stream.disable();assert.equal(r.resources.bytes,baseline);
 // Invalid second page rolls back allocations from the first item in the same commit.
 r.textureManager.budgetBytes=1e6;stream.configure({contains:(x,z)=>x===0&&z===0,source:()=>[...source(0,0),{...source(0,0)[0],lightmap:{atlas:{...atlas,rgb:fixture().map(()=>NaN)}}}]});report=settle();assert.equal(report.failedChunks,1);assert.equal(r.resources.bytes,baseline);assert.equal(r.textureManager.handles.size,2);stream.disable();
});

test('regional native HDR KTX2 uses compressed payload budget and existing ownership, with RGB or normal fallback',async()=>{
 const {r,uploads}=renderer();r.resourcePolicy=new ResourcePolicy(r.resources,4);r.width=640;await r.prepareLightmapPipeline(true);
 const base=r.createMaterial({}),mesh=r.createMesh(uvGeometry()),baseline=r.resources.bytes;
 const camera=r.world.createActant();camera.addComponent('camera',{far:30,fov:60});
 const fixture=bc6hLightmapFixture(500,512),{width,height,ktx2,rgb}=fixture,compressedBytes=width*height;
 const stream=new VisualStreaming(r,r.world),settle=()=>{for(let i=0;i<20;i++){stream.update(camera);if(stream.settled)return stream.report();}throw Error('not settled');};
 const run=(atlas)=>{stream.configure({contains:(x,z)=>z===0&&(x===0||x===1),source:(x)=>[{mesh,material:base,position:[x*64,0,0],lightmap:{atlas,rect:[1,1,0,0]}}]});return settle();};
 r.device.features.add('texture-compression-bc');
 r.textureManager.budgetBytes=r.textureManager.bytes+compressedBytes;
 // Reserve far less than the expanded texture while allowing the compressed source.
 const previousTarget=r.resourcePolicy.plan.trackedTarget;r.resourcePolicy.plan.trackedTarget=32*1048576;r.resourcePolicy.pendingLODBytes=r.resourcePolicy.plan.trackedTarget-baseline-2*compressedBytes-1024;
 const before=uploads.length;let report=run({width,height,ktx2});
 assert.equal(report.failedChunks,0);assert.deepEqual(report.lightmaps,{residentAtlases:1,residentBytes:compressedBytes,fallbackReceivers:0});assert.equal(uploads.length,before+1);
 const h=stream.tiles.get('0,0').entities[0].getComponent('render').material.lightmap;
 assert.equal(h.format,'bc6h-rgb-ufloat');assert.equal(h.owners.size,2);assert.equal(uploads.at(-1).data.byteLength,compressedBytes);
 stream.release('0,0');assert.equal(h.owners.size,1);assert.ok(r.textureManager.handles.has(h));stream.disable();assert.equal(r.resources.bytes,baseline);
 r.resourcePolicy.pendingLODBytes=0;r.resourcePolicy.plan.trackedTarget=previousTarget;r.textureManager.budgetBytes=16*1048576;
 r.device.features.delete('texture-compression-bc');report=run({width,height,ktx2,rgb,format:'rgba16float'});assert.equal(report.failedChunks,0);assert.equal(report.lightmaps.residentBytes,compressedBytes*8);assert.equal(report.lightmaps.fallbackReceivers,0);stream.disable();assert.equal(r.resources.bytes,baseline);
 report=run({width,height,ktx2});assert.equal(report.failedChunks,0);assert.equal(report.lightmaps.fallbackReceivers,2);assert.equal(report.lightmaps.residentBytes,0);stream.disable();
 r.device.features.add('texture-compression-bc');r.textureManager.budgetBytes=r.textureManager.bytes;report=run({width,height,ktx2});assert.equal(report.failedChunks,0);assert.equal(report.lightmaps.fallbackReceivers,2);stream.disable();
 r.textureManager.budgetBytes=16*1048576;report=run({width,height,ktx2:ktx2.slice(0,128)});assert.equal(report.failedChunks,2);assert.equal(r.resources.bytes,baseline);stream.disable();
 // Oversized source must not reach the GPU commit, even when its header is valid.
 r.resourcePolicy.plan.trackedTarget=8*1048576;report=run({width,height,ktx2});assert.equal(report.failedChunks,0);assert.equal(report.lightmaps.fallbackReceivers,2);assert.equal(report.lightmaps.residentBytes,0);stream.disable();assert.equal(r.resources.bytes,baseline);
});


test('structural streaming retains opaque wind batches and invalidates edited bend, LOD and bounds',()=>{
 const {r}=renderer(),mesh=r.createMesh(boxGeometry()),page=r.createMesh(boxGeometry()),material=r.createMaterial();r.stats={};
 r.device.queue.writeBuffer=(b,o,data,start=0,count)=>{const unit=data.BYTES_PER_ELEMENT??1,n=count??(data.byteLength/unit-start);assert.ok(o+n*unit<=b.size);};
 const items=Array.from({length:2000},()=>{const e=r.world.createActant();e.addComponent('render',{mesh,material,lod:false});e.addComponent('wind',{maxDisplacement:.3,windLOD:25.1});return e;});
 r.rebuild();r.updateInstances();const b=[...r.batches.values()][0],binding=b.computeGroup,bounds=b.windBounds;assert.equal(r.stats.windInstanceUploadBytes,224000);
 const e=r.world.createActant();e.addComponent('render',{mesh:page,material,lod:false});r.rebuild();r.updateInstances();assert.equal(r.stats.rebuildRetainedInstances,2000);assert.equal(r.stats.instanceUploadBytes,112);assert.equal(r.stats.windInstanceUploadBytes,0);assert.equal(b.computeGroup,binding);assert.equal(b.windBounds,bounds);
 items[0].transform.setPosition(10,0,0);e.destroy();r.rebuild();r.updateInstances();assert.equal(r.stats.rebuildRetainedInstances,2000);assert.equal(r.stats.windInstanceUploadBytes,112);assert.notEqual(b.windBounds,bounds);assert.equal(b.data[20],10);
 items[0].updateComponent('wind',{maxDisplacement:.75,windLOD:false});r.rebuild();r.updateInstances();assert.equal(r.stats.rebuildRetainedInstances,0);assert.equal(r.stats.windInstanceUploadBytes,224000);assert.equal(b.data[25],-.75);assert.equal(b.data[26],-2);
 items[0].updateComponent('wind',{enabled:false});r.rebuild();r.updateInstances();assert.equal(b.items.length,1999);assert.equal([...r.batches.values()].find(q=>!q.wind).items.length,1);
 r.world.touch();r.rebuild();r.updateInstances();assert.equal(r.stats.rebuildRetainedInstances,0);assert.equal(r.stats.instanceUploadBytes,224000);
});


test('structural changes to noncasters preserve caster revision; caster edits and forced refresh invalidate',()=>{
 const {r}=renderer(),mesh=r.createMesh(boxGeometry()),material=r.createMaterial();r.stats={};
 const add=(castShadows)=>{const e=r.world.createActant();e.addComponent('render',{mesh,material,castShadows,lod:false});return e;};
 const frame=()=>{r.rebuild();r.updateInstances();return r.casterRevision;};
 const caster=add(true),initial=frame(),receiver=add(false);assert.equal(frame(),initial);
 receiver.updateComponent('render',{color:[.5,1,1,1]});assert.equal(frame(),initial);
 receiver.destroy();assert.equal(frame(),initial);
 const page=add(false);caster.transform.setPosition(4,0,0);const moved=frame();assert.ok(moved>initial);
 page.updateComponent('render',{castShadows:true});const added=frame();assert.ok(added>moved);
 page.updateComponent('render',{castShadows:false});const removed=frame();assert.ok(removed>added);
 r.world.touch();const forced=frame();assert.ok(forced>removed);
 caster.destroy();const last=frame();assert.ok(last>forced);page.destroy();assert.equal(frame(),last);
});

import {directBakeState} from '../src/renderer/material-policy.js';
import {captureBakeDependencies} from '../src/renderer/mobility.js';
test('direct bake is explicit Lambert-only and suppresses only the covered sun, restores on moving caster or stale state',async()=>{
 const {r}=renderer();r.environment={enabled:false,intensity:1};r.shadows.enabled=true;
 const mesh=r.createMesh(uvGeometry()),tex=r.createLightmap(2,1,fixture()),base=r.createMaterial({lightingModel:'lambert'}),mat=await r.createLightmappedMaterial({lightingModel:'lambert',lightmap:{texture:tex,instanced:true,direct:true}});
 assert.equal(base.data[7],-1);assert.equal(mat.data[15],-1);assert.throws(()=>r.setLightmapBlend(mat,.5));assert.throws(()=>r.setLightmapIntensity(mat,2));assert.equal(r.setLightmapBlend(mat,1),false);
 await assert.rejects(r.createLightmappedMaterial({lightmap:{texture:tex,instanced:true,direct:true}}),/Lambert/);
 const e=r.world.createActant(),receiver=e.addComponent('render',{mesh,material:mat,castShadows:false,lod:false});r.setLightmapChart(e,[1,1,0,0]);
 const light=r.world.createActant().addComponent('light',{type:'directional',direction:[0,-1,0],intensity:2,castShadows:true,bakeMode:'mixed'});
 const snapshot=captureBakeDependencies(r),receivers=[{receiver,atlas:tex,rect:[1,1,0,0]}];r.setDirectBake({snapshot,light,receivers});
 const state=()=>directBakeState(r,r.directBake);assert.deepEqual(state(),{active:true,reason:null,covered:1,omitSun:true,omitShadow:true});
 const actor=r.world.createActant();actor.addComponent('render',{mesh,material:base,mobility:'dynamic',castShadows:false,receiveShadows:false});assert.equal(state().omitSun,false);assert.equal(state().omitShadow,true);
 actor.updateComponent('render',{receiveShadows:true});assert.equal(state().omitShadow,false);actor.updateComponent('render',{castShadows:true});assert.equal(state().reason,'moving caster');actor.destroy();assert.equal(state().active,true);
 e.transform.setPosition(1,0,0);assert.equal(state().active,false);e.transform.setPosition(0,0,0);assert.equal(state().active,true);
 light.intensity=3;assert.equal(state().active,false);light.intensity=2;assert.equal(state().active,true);
 r.bakingLights='off';assert.equal(state().active,false);r.bakingLights='autobake';r.shadows.enabled=false;assert.equal(state().active,false);r.shadows.enabled=true;
 // Direct component edits must invalidate even without a world revision.
 receiver.lightmapChart=null;assert.equal(state().active,false);r.setLightmapChart(e,[1,1,0,0]);assert.equal(state().active,true);
 const config=r.directBake,claim=config.receivers[0];
 claim.rect[0]=.5;assert.equal(state().active,false);claim.rect[0]=1;assert.equal(state().active,true);
 const originalAtlas=claim.atlas;claim.atlas={};assert.equal(state().active,false);claim.atlas=originalAtlas;
 config.receivers.push(claim);assert.equal(state().active,false);config.receivers.pop();assert.equal(state().active,true);
 mat.data[15]=-.5;assert.equal(state().active,false);mat.data[15]=-1;assert.equal(state().active,true);
 receiver.lod=true;assert.equal(state().active,false);receiver.lod=false;assert.equal(state().active,true);
 light.bakeMode='dynamic';assert.equal(state().active,false);light.bakeMode='mixed';assert.equal(state().active,true);
 const stableRevision=r.world.revision;light.color=[.5,1,1];assert.equal(state().active,false);delete light.color;assert.equal(state().active,true);assert.equal(r.world.revision,stableRevision);
 e.setEnabled(false);assert.equal(state().active,false);e.setEnabled(true);assert.equal(state().active,true);
 r.setDirectBake(null);assert.equal(state().active,false);
});


test('opaque custom surface casters retain buffers and shadow revision during unrelated streaming',async()=>{
 const {r}=renderer();r.customPipelines=new Map();const mesh=r.createMesh(boxGeometry()),page=r.createMesh(boxGeometry()),material=await r.createCustomMaterial('fn customSurface(base:vec3f,worldPosition:vec3f,uv:vec2f,normal:vec3f)->vec3f{return base*0.5;}'),plain=r.createMaterial();r.stats={};
 const caster=r.world.createActant();caster.addComponent('render',{mesh,material,castShadows:true,lod:false});
 r.rebuild();r.updateInstances();const b=[...r.batches.values()][0],revision=r.casterRevision,binding=b.computeGroup;
 const receiver=r.world.createActant();receiver.addComponent('render',{mesh:page,material:plain,castShadows:false,lod:false});
 r.rebuild();r.updateInstances();assert.equal(r.casterRevision,revision);assert.equal(r.stats.instanceUploadBytes,112);assert.equal(b.computeGroup,binding);
 receiver.destroy();r.rebuild();r.updateInstances();assert.equal(r.casterRevision,revision);assert.equal(r.stats.instanceUploadBytes,0);
 caster.transform.setPosition(3,0,0);r.updateInstances();assert.ok(r.casterRevision>revision);assert.equal(r.stats.instanceUploadBytes,112);
 const moved=r.casterRevision;r.world.touch();r.rebuild();r.updateInstances();assert.ok(r.casterRevision>moved);
});

function rectangularUV2Grid(n=16){
 const vertices=[],uv2=[],indices=[];
 for(let y=0;y<=n;y++)for(let x=0;x<=n;x++){vertices.push(4*x/n-2,4*y/n-2,0,0,0,1,x/n,y/n);uv2.push(x/n,y/n);}
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){const a=y*(n+1)+x,b=a+n+1;indices.push(a,a+1,b+1,a,b+1,b);}
 return {vertices:Float32Array.from(vertices),uv2:Float32Array.from(uv2),indices:Uint16Array.from(indices),radius:Math.sqrt(8)};
}
test('verified affine UV2 rectangle reduces to two triangles preserving positions and chart corners',()=>{
 const g=rectangularUV2Grid(),[l]=generateLODs(g);assert.equal(l.indices.length,6);assert.equal(l.vertices.length,32);assert.deepEqual([...l.uv2],[0,0,1,0,0,1,1,1]);assert.deepEqual([...l.indices],[0,1,3,0,3,2]);assert.equal(l.radius,g.radius);assert.equal(l.lodErrorRatio,0);
 for(let i=0;i<g.indices.length;i+=3){const t=g.indices[i+1];g.indices[i+1]=g.indices[i+2];g.indices[i+2]=t;}
 assert.deepEqual([...generateLODs(g)[0].indices],[0,3,1,0,2,3]);assert.deepEqual(generateLODs(g,{ratios:[]}),[]);
});
test('UV2 reduction rejects holes, overlapping triangles, nonlinear attributes, seams and degenerate geometry',()=>{
 for(const alter of [g=>g.indices=g.indices.slice(3),g=>g.indices.set(g.indices.subarray(0,3),3),g=>g.vertices[8+2]=.1,g=>g.vertices[8+3]=.1,g=>g.vertices[8+6]=.1,g=>g.uv2[2]=.1,g=>g.indices[0]=65535,g=>{for(let i=0;i<g.vertices.length;i+=8)g.vertices[i+1]=0;},g=>{const a=g.indices[0];g.indices[0]=g.indices[1];g.indices[1]=a;}]){
  const g=rectangularUV2Grid();alter(g);assert.deepEqual(generateLODs(g),[]);
 }
});
test('UV2 auto LOD participates in existing resource budget and releases all optional bytes',async()=>{
 const {r}=renderer();r.resourcePolicy=new ResourcePolicy(r.resources,4);r.lodJobs={generate:async(g,o)=>generateLODs(g,o)};const baseline=r.resources.bytes,g=rectangularUV2Grid();
 const safe=r.createMesh(g,{autoLOD:true});assert.deepEqual(await safe.lodReady,[]);releaseStaticMesh(r,safe);
 const base=r.createMesh(g,{autoLOD:true,lodOptions:{allowUV2:true}}),[lower]=await base.lodReady;assert.equal(lower.indexCount,6);assert.equal(lower.uv2.size,32);assert.equal(r.resources.optionalLODBytes,172);assert.equal(r.resourcePolicy.pendingLODBytes,0);assert.equal(base.lod.meshes[1],lower);
 for(const m of base.lod.meshes)releaseStaticMesh(r,m);assert.equal(r.resources.bytes,baseline);assert.equal(r.resources.optionalLODBytes,0);
 r.resourcePolicy.plan.lodBudget=171;const limited=r.createMesh(g,{autoLOD:true,lodOptions:{allowUV2:true}});assert.deepEqual(await limited.lodReady,[]);assert.equal(r.resourcePolicy.pendingLODBytes,0);assert.equal(r.resources.optionalLODBytes,0);releaseStaticMesh(r,limited);assert.equal(r.resources.bytes,baseline);
});

test('UV2 LOD worker transfers input and output chart arrays without dropping them',async()=>{
 const {LODJobs}=await import('../src/assets/lod-jobs.js');const jobs=new LODJobs(),g=rectangularUV2Grid();let message,transfer;
 jobs.submit=(m,t)=>{message=m;transfer=t;return Promise.resolve([]);};await jobs.generate(g);assert.notEqual(message.geometry.uv2.buffer,g.uv2.buffer);assert.deepEqual(message.geometry.uv2,g.uv2);assert.ok(transfer.includes(message.geometry.uv2.buffer));
 const prior=globalThis.self;try{let response,buffers;globalThis.self={postMessage:(m,t)=>{response=m;buffers=t;}};await import('../src/assets/lod-worker.js');globalThis.self.onmessage({data:{id:7,...message}});assert.equal(response.id,7);assert.equal(response.levels[0].indices.length,6);assert.ok(buffers.includes(response.levels[0].uv2.buffer));}finally{if(prior===undefined)delete globalThis.self;else globalThis.self=prior;}
});

test('optional static visibility uses the existing RGBA16F alpha without increasing bytes',()=>{
 const {r,uploads}=renderer(),base=r.resources.bytes,mask=new Uint8Array([0,1]);
 const atlas=r.createLightmap(2,1,fixture(),{shadowMask:mask});
 assert.equal(atlas.format,'rgba16float');assert.equal(atlas.bytes,16);assert.equal(r.resources.bytes-base,16);
 assert.deepEqual([...new Uint16Array(uploads.at(-1).data.buffer)],[0x4400,0x3c00,0x3800,0,0x3400,0x4800,0x4000,0x3c00]);
 assert.equal(r.createLightmap(2,1,fixture(),{shadowMask:mask}),atlas);
 for(const bad of [new Uint8Array([1]),new Uint8Array([0,2]),new Float32Array([0,1])])assert.throws(()=>r.createLightmap(2,1,fixture(),{shadowMask:bad}),/shadow mask/);
 for(const format of ['rgb9e5ufloat','auto'])assert.throws(()=>r.createLightmap(2,1,fixture(),{shadowMask:mask,format}),/RGBA16F/);
 assert.ok(r.releaseTexture(atlas));assert.equal(r.resources.bytes,base);
 r.textureManager.budgetBytes=8;assert.throws(()=>r.createLightmap(2,1,fixture(),{shadowMask:mask}),/budget/);
});


test('explicit static mask coverage permits moving casters, rejects uncovered receivers and stale geometry',async()=>{
 const {r}=renderer();r.environment={enabled:false,intensity:1};r.shadows.enabled=true;r.shadows.strength=1;
 const mesh=r.createMesh(uvGeometry()),tex=r.createLightmap(2,1,fixture(),{shadowMask:new Uint8Array([0,1])}),mat=await r.createLightmappedMaterial({lightmap:{texture:tex,instanced:true,shadowMask:true}}),plain=r.createMaterial({unlit:true}),movingMat=r.createMaterial({unlit:true}),lit=r.createMaterial();
 assert.equal(mat.data[15],-2);assert.equal(mat.buffer.size,128);assert.equal(r.setLightmapBlend(mat,1),false);assert.throws(()=>r.setLightmapIntensity(mat,.5));
 const e=r.world.createActant(),receiver=e.addComponent('render',{mesh,material:mat,castShadows:false,lod:false});r.setLightmapChart(e,[1,1,0,0]);
 const wall=r.world.createActant(),caster=wall.addComponent('render',{mesh,material:plain});
 const light=r.world.createActant().addComponent('light',{type:'directional',direction:[0,-1,0],intensity:2,castShadows:true,bakeMode:'mixed'});
 const config={mode:'shadowMask',snapshot:captureBakeDependencies(r),light,receivers:[{receiver,atlas:tex,rect:[1,1,0,0]}]};r.setDirectBake(config);const state=()=>directBakeState(r,r.directBake);
 assert.equal(state().omitShadow,true);assert.equal(state().omitSun,false);assert.ok(state().staticCasters.has(caster));
 const actor=r.world.createActant();actor.addComponent('render',{mesh,material:movingMat,mobility:'dynamic',receiveShadows:false});assert.equal(state().active,true);assert.equal(state().omitShadow,false);assert.equal(state().movingCasters,1);
 actor.transform.setPosition(2,1,0);assert.equal(state().active,true);
 actor.updateComponent('render',{material:plain});assert.equal(state().reason,'mixed caster batch');
 actor.updateComponent('render',{material:lit,receiveShadows:true});assert.equal(state().reason,'uncovered shadow receiver');
 actor.destroy();assert.equal(state().active,true);wall.transform.setPosition(1,0,0);assert.equal(state().active,false);wall.transform.setPosition(0,0,0);assert.equal(state().active,true);
 light.shadowStrength=.5;assert.equal(state().active,false);delete light.shadowStrength;assert.equal(state().active,true);
 r.setDirectBake(null);assert.equal(state().active,false);
 assert.match(pbrShader(true,true),/staticVisibility=clamp\(baked.a/);assert.match(pbrShader(true,true),/sunShadowFactor\([^;]+\)\*staticVisibility/);assert.doesNotMatch(renderWGSL,/staticVisibility/);
});

const importedBakeFixture=async()=>{
 const {readFile}=await import('node:fs/promises'),{bakeStaticGLBLightmaps}=await import('../tools/lightmap-baker.js');
 const bytes=await readFile(new URL('../editor/audits/assets/bake-transport.glb',import.meta.url));
 const settings={selectReceiver:s=>s.material===0,tileWidth:8,padding:2,samples:16,sun:{direction:[0,-1,0],color:[1,1,1],intensity:0},sky:()=>[1,1,1]};
 const baked=await bakeStaticGLBLightmaps(bytes,settings);assert.equal(baked.admitted,true);assert.equal(baked.receivers,2);assert.equal(baked.totalAtlasBytes,1024);
 return {bytes,bakedLightmaps:baked.package,settings,bakeStaticGLBLightmaps};
};
test('offline GLB page imports authored UV2 automatically, shares one atlas and releases on last clone; moved chart falls back',async()=>{
 const {bytes,bakedLightmaps}=await importedBakeFixture(),{r}=renderer(),base=r.resources.bytes,engine={world:r.world,renderer:r,createActant:n=>r.world.createActant(n)};
 const {writeLightmapChart}=await import('../src/renderer/material-policy.js');
 const model=await loadGLB(engine,bytes,{bakedLightmaps,autoLOD:false,autoImpostor:false});assert.deepEqual(model.warnings,[]);
 const components=[...r.world.query('render')],receivers=components.filter(c=>c.lightmapChart);assert.equal(components.length,3);assert.equal(receivers.length,2);assert.equal(receivers[0].mesh,receivers[1].mesh);assert.equal(receivers[0].material,receivers[1].material);assert.equal(receivers[0].material.directBake,false);assert.equal(receivers[0].material.lightmap.owners.size,1);assert.equal(r.textureManager.handles.size,3);
 const clone=model.instantiate(),chart=new Float32Array(4);const c=receivers[0];assert.ok(writeLightmapChart(c,c.actant.transform.update(),chart,0));model.root.transform.setPosition(1,0,0);assert.equal(writeLightmapChart(c,c.actant.transform.update(),chart,0),false);assert.deepEqual([...chart],[0,0,0,0]);model.root.transform.setPosition(0,0,0);assert.ok(writeLightmapChart(c,c.actant.transform.update(),chart,0));
 model.destroy();assert.equal(r.textureManager.handles.size,3);assert.equal([...r.world.query('render')].filter(c=>c.lightmapChart).length,2);clone.destroy();assert.equal(r.textureManager.handles.size,2);assert.equal(r.materials.size,0);assert.equal(r.meshes.size,0);assert.equal(r.resources.bytes,base);
});
test('GLB page rejects stale identity, invalid receiver and direct package; failures keep realtime and release allocations',async()=>{
 const {bytes,bakedLightmaps,settings,bakeStaticGLBLightmaps}=await importedBakeFixture();await assert.rejects(bakeStaticGLBLightmaps(bytes,{...settings,includeDirect:true}),/indirect-only/);
 for(const mutate of [p=>p.sourceHash='0'.repeat(64),p=>p.pages[0].receivers[1].node=p.pages[0].receivers[0].node,p=>p.pages[0].receivers[0].matrix[12]+=1,p=>p.pages[0].rgb[0]=NaN]){
  const plan=structuredClone(bakedLightmaps);mutate(plan);const {r}=renderer(),base=r.resources.bytes,engine={world:r.world,renderer:r,createActant:n=>r.world.createActant(n)};
  const model=await loadGLB(engine,bytes,{bakedLightmaps:plan,autoLOD:false,autoImpostor:false});assert.match(model.warnings[0],/GLB lightmap fallback/);assert.ok([...r.world.query('render')].every(c=>!c.material.lightmap&&!c.lightmapChart));assert.equal(r.textureManager.handles.size,2);model.destroy();assert.equal(r.resources.bytes,base);
 }
 {const {r}=renderer(),base=r.resources.bytes,engine={world:r.world,renderer:r,createActant:n=>r.world.createActant(n)};r.textureManager.budgetBytes=r.textureManager.bytes+512;const model=await loadGLB(engine,bytes,{bakedLightmaps,autoLOD:false,autoImpostor:false});assert.match(model.warnings[0],/budget exceeded/);assert.ok([...r.world.query('render')].every(c=>!c.material.lightmap&&!c.mesh.uv2));model.destroy();assert.equal(r.resources.bytes,base);}
 const {r}=renderer(),base=r.resources.bytes,engine={world:r.world,renderer:r,createActant:n=>r.world.createActant(n)};const setChart=r.setLightmapChart.bind(r);let chartCalls=0;r.setLightmapChart=(...args)=>{if(++chartCalls===2)throw Error('simulated chart failure');return setChart(...args);};const model=await loadGLB(engine,bytes,{bakedLightmaps,autoLOD:false,autoImpostor:false});assert.match(model.warnings[0],/simulated chart failure/);assert.equal(r.textureManager.handles.size,2);assert.equal(r.materials.size,2);assert.ok([...r.world.query('render')].every(c=>!c.material.lightmap&&!c.lightmapChart));model.destroy();assert.equal(r.resources.bytes,base);
});


test('generated GLB UV2 layout is shared across receivers, imports exact corners and releases after the last clone',async()=>{
 const {readFile}=await import('node:fs/promises'),{bakeStaticGLBLightmaps,prepareStaticGLBTransport}=await import('../tools/lightmap-baker.js');
 const bytes=await readFile(new URL('../editor/audits/assets/bake-transport-generated.glb',import.meta.url)),settings={selectReceiver:s=>s.material===0,tileWidth:8,padding:2,texelsPerUnit:1,samples:16,sun:{direction:[0,-1,0],color:[1,1,1],intensity:0},sky:()=>[1,1,1]};
 const source=prepareStaticGLBTransport(bytes).surfaces[0].mesh;assert.equal(source.uv2,undefined);
 const baked=await bakeStaticGLBLightmaps(bytes,settings),plan=baked.package;assert.equal(baked.admitted,true);assert.equal(plan.layouts.length,1);assert.equal(baked.totalAtlasBytes,1024);
 const layout=plan.layouts[0];assert.equal(layout.uv2.byteLength+layout.indices.byteLength,44);
 const {r}=renderer(),base=r.resources.bytes,engine={world:r.world,renderer:r,createActant:n=>r.world.createActant(n)};
 const model=await loadGLB(engine,bytes,{bakedLightmaps:plan,autoImpostor:false});assert.deepEqual(model.warnings,[]);
 const cs=[...r.world.query('render')].filter(c=>c.lightmapChart);assert.equal(cs.length,2);assert.equal(cs[0].mesh,cs[1].mesh);assert.equal(cs[0].material,cs[1].material);assert.deepEqual(await cs[0].mesh.lodReady,[]);
 const m=cs[0].mesh,v=new Float32Array(m.vertex.data.buffer),i=new Uint16Array(m.index.data.buffer,0,m.indexCount),uv=new Float32Array(m.uv2.data.buffer);assert.deepEqual(uv,layout.uv2);assert.deepEqual(i,layout.indices);
 for(let k=0;k<i.length;k++)assert.deepEqual(v.slice(i[k]*8,i[k]*8+8),source.vertices.slice(source.indices[k]*8,source.indices[k]*8+8));
 const clone=model.instantiate();model.destroy();assert.equal(r.textureManager.handles.size,3);clone.destroy();assert.equal(r.resources.bytes,base);
 for(const mutate of [p=>delete p.layouts,p=>p.layouts[0].indices[1]=0,p=>p.layouts[0].uv2[0]=NaN,p=>p.layouts.push(p.layouts[0]),p=>p.layouts[0].indices=new Uint16Array([0,1,2])]){
  const bad=structuredClone(plan);mutate(bad);const fallback=await loadGLB(engine,bytes,{bakedLightmaps:bad,autoLOD:false,autoImpostor:false});assert.match(fallback.warnings[0],/GLB lightmap fallback/);assert.ok([...r.world.query('render')].every(c=>!c.mesh.uv2&&!c.material.lightmap&&!c.lightmapChart));fallback.destroy();assert.equal(r.resources.bytes,base);
 }
});
test('generated chart seams duplicate only source vertices and preserve triangle corners',async()=>{
 const {generateLightmapUV2}=await import('../tools/lightmap-baker.js'),{installGLBLightmapLayouts}=await import('../src/assets/glb-lightmaps.js');
 const source={vertices:new Float32Array([0,0,0,0,1,0,0,0, 1,0,0,0,1,0,1,0, 0,0,1,0,1,0,0,1, 0,1,0,0,0,1,1,1]),indices:new Uint16Array([0,2,1,0,1,3]),radius:1};
 const {geometry:g,charts}=generateLightmapUV2(source,{width:32,padding:2,texelsPerUnit:4});assert.equal(charts,2);assert.equal(g.vertices.length/8,6);
 const map=new Map([['0:0',source]]),prepared={layouts:new Map([['0:0',{indices:g.indices,uv2:g.uv2}]])};installGLBLightmapLayouts(prepared,map,{});assert.deepEqual(map.get('0:0'),g);assert.equal(source.uv2,undefined);
});

test('WGLM disk sidecar round trips exact HDR and generated UV2 and imports without a bake',async()=>{
 const {readFile,writeFile,mkdtemp,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path');
 const {encodeGLBLightmapPackage,decodeGLBLightmapPackage}=await import('../src/assets/glb-lightmap-package.js');
 const {settings,bakeStaticGLBLightmaps}=await importedBakeFixture(),folder=await mkdtemp(join(tmpdir(),'wglm-'));
 try{for(const name of ['bake-transport','bake-transport-generated']){
  const bytes=await readFile(new URL(`../editor/audits/assets/${name}.glb`,import.meta.url)),{package:plan}=await bakeStaticGLBLightmaps(bytes,{...settings,texelsPerUnit:1});
  const encoded=await encodeGLBLightmapPackage(plan),path=join(folder,name+'.wglm');await writeFile(path,new Uint8Array(encoded));const disk=await readFile(path);
  assert.deepEqual(await decodeGLBLightmapPackage(disk),plan);assert.deepEqual(await encodeGLBLightmapPackage(await decodeGLBLightmapPackage(disk)),encoded);
  const {r}=renderer(),base=r.resources.bytes,engine={world:r.world,renderer:r,createActant:n=>r.world.createActant(n)};
  const model=await loadGLB(engine,bytes,{bakedLightmaps:new Blob([disk]),autoLOD:false,autoImpostor:false});assert.deepEqual(model.warnings,[]);assert.equal([...r.world.query('render')].filter(c=>c.lightmapChart).length,2);model.destroy();assert.equal(r.resources.bytes,base);
  if(name.endsWith('generated')){const persisted=await readFile(new URL('../editor/audits/assets/bake-transport-generated.wglm',import.meta.url));assert.deepEqual(persisted,disk);}
 }}finally{await rm(folder,{recursive:true,force:true});}
});
test('WGLM rejects checksum, truncation, invalid manifest, excessive payload and stale GLB with realtime fallback',async()=>{
 const {bytes,bakedLightmaps}=await importedBakeFixture(),{encodeGLBLightmapPackage,decodeGLBLightmapPackage,readGLBLightmapPackage}=await import('../src/assets/glb-lightmap-package.js');
 const encoded=await encodeGLBLightmapPackage(bakedLightmaps),corrupt=encoded.slice(0);new Uint8Array(corrupt)[corrupt.byteLength-33]^=1;
 await assert.rejects(decodeGLBLightmapPackage(corrupt),/checksum/);await assert.rejects(decodeGLBLightmapPackage(encoded.slice(0,-1)));await assert.rejects(decodeGLBLightmapPackage(new ArrayBuffer(48*1024*1024+1)),/Invalid WGLM/);
 const malformed=encoded.slice(0),v=new DataView(malformed),n=v.getUint32(4,true),a=new Uint8Array(malformed),j=new TextDecoder().decode(a.subarray(8,8+n)).replace('"width":8','"width":0');assert.equal(j.length,n);a.set(new TextEncoder().encode(j),8);a.set(new Uint8Array(await crypto.subtle.digest('SHA-256',a.subarray(0,-32))),a.length-32);await assert.rejects(decodeGLBLightmapPackage(malformed),/Invalid WGLM/);
 const stale=await encodeGLBLightmapPackage({...bakedLightmaps,sourceHash:'0'.repeat(64)}),{r}=renderer(),base=r.resources.bytes,engine={world:r.world,renderer:r,createActant:n=>r.world.createActant(n)};
 for(const source of [corrupt,stale,malformed]){const model=await loadGLB(engine,bytes,{bakedLightmaps:source,autoLOD:false,autoImpostor:false});assert.match(model.warnings[0],/GLB lightmap fallback/);assert.ok([...r.world.query('render')].every(c=>!c.material.lightmap&&!c.lightmapChart));model.destroy();assert.equal(r.resources.bytes,base);}
 const old=globalThis.fetch;try{globalThis.fetch=async()=>new Response(encoded);assert.deepEqual(await readGLBLightmapPackage('fixture.wglm'),bakedLightmaps);globalThis.fetch=async()=>new Response(null,{status:404});await assert.rejects(readGLBLightmapPackage('missing.wglm'),/HTTP 404/);
 globalThis.fetch=async()=>new Response(new ReadableStream({start(c){const chunk=new Uint8Array(1024*1024);for(let i=0;i<49;i++)c.enqueue(chunk);c.close();}}));await assert.rejects(readGLBLightmapPackage('oversize.wglm'),/Invalid WGLM/);
 }finally{globalThis.fetch=old;}
});

test('persisted GLB lightmap streams whole UV2 mesh and atlas, clones share residency and return preserves authored placement',async()=>{
 const {readFile}=await import('node:fs/promises'),{StaticAssetStreaming}=await import('../src/streaming/static-assets.js');
 const {r}=renderer();r.resourcePolicy=new ResourcePolicy(r.resources,4);r.width=640;
 const baseline=r.resources.bytes,proc=new VisualStreaming(r,r.world),manager=new StaticAssetStreaming(r,r.world,proc),engine={world:r.world,renderer:r,staticStreaming:manager,createActant:n=>r.world.createActant(n)};proc.staticAssets=manager;
 const camera=r.world.createActant();camera.addComponent('camera',{far:30,fov:60});
 const bytes=await readFile(new URL('../editor/audits/assets/bake-transport-generated.glb',import.meta.url)),pkg=await readFile(new URL('../editor/audits/assets/bake-transport-generated.wglm',import.meta.url));
 const model=await loadGLB(engine,bytes,{bakedLightmaps:pkg,streamingOptions:{lightmaps:true},autoLOD:false,autoImpostor:false});
 const settle=()=>{for(let i=0;i<10;i++)manager.update(camera);return manager.report();};
 const receivers=()=>[...r.world.query('render')].filter(c=>c.lightmapChart),out=new Float32Array(4);
 assert.deepEqual(model.warnings,[]);assert.equal(model.streaming.primitives,2);assert.equal(manager.report().lightmaps.residentBytes,0);assert.equal(manager.assets.size,1);
 const near=settle();assert.deepEqual(near.lightmaps,{residentAtlases:1,residentBytes:512,fallbackReceivers:0});assert.equal(near.residentPages,1);assert.equal(near.sourceBytes,near.detailSourceBytes+1536);assert.equal(receivers().length,2);assert.ok(receivers().every(c=>writeLightmapChart(c,c.actant.transform.update(),out,0)));assert.equal(receivers()[0].mesh,receivers()[1].mesh);assert.equal(receivers()[0].material,receivers()[1].material);
 const atlasSource=[...manager.sources][0].config.lightmap.atlas,clone=model.instantiate();settle();assert.equal(receivers().length,4);assert.equal(manager.report().lightmaps.residentBytes,512);model.destroy();settle();assert.equal(receivers().length,2);assert.ok(atlasSource.rgb instanceof Float32Array);
 const atlas=receivers()[0].material.lightmap;camera.transform.setPosition(10000,0,10000);assert.equal(settle().lightmaps.residentBytes,0);assert.equal(manager.resident.size,0);assert.ok(!r.textureManager.handles.has(atlas));
 clone.root.transform.setPosition(1,0,0);camera.transform.setPosition(0,0,0);assert.equal(settle().lightmaps.residentBytes,512);assert.ok(receivers().every(c=>!writeLightmapChart(c,c.actant.transform.update(),out,0)));clone.root.transform.setPosition(0,0,0);settle();assert.ok(receivers().every(c=>writeLightmapChart(c,c.actant.transform.update(),out,0)));
 r.world.rebaseOrigin(64,0);settle();assert.ok(receivers().every(c=>writeLightmapChart(c,c.actant.transform.update(),out,0)));
 camera.transform.setPosition(10000,0,10000);settle();r.textureManager.budgetBytes=r.textureManager.bytes;camera.transform.setPosition(-64,0,0);const limited=settle();assert.deepEqual(limited.lightmaps,{residentAtlases:0,residentBytes:0,fallbackReceivers:2});assert.equal(limited.residentPages,1);assert.equal(limited.failures,0);assert.equal(receivers().length,0);
 clone.destroy();manager.close();assert.equal(manager.sourceBytes,0);assert.equal(atlasSource.rgb,null);assert.equal(r.resources.bytes,baseline);assert.equal(r.materials.size,0);
});

test('regional atlas ownership follows each receiver group even when geometry remains resident; invalid placement stays realtime',async()=>{
 const {bytes,bakedLightmaps}=await importedBakeFixture(),{StaticAssetStreaming}=await import('../src/streaming/static-assets.js');
 const {r}=renderer();r.resourcePolicy=new ResourcePolicy(r.resources,4);r.width=640;const baseline=r.resources.bytes;
 const proc=new VisualStreaming(r,r.world),manager=new StaticAssetStreaming(r,r.world,proc),engine={world:r.world,renderer:r,staticStreaming:manager,createActant:n=>r.world.createActant(n)};proc.staticAssets=manager;
 const camera=r.world.createActant();camera.addComponent('camera',{far:30,fov:60});const settle=()=>{for(let i=0;i<10;i++)manager.update(camera);return manager.report();};
 const plan=structuredClone(bakedLightmaps),page=plan.pages[0];plan.pages=page.receivers.map((item,i)=>({...page,rgb:page.rgb.map(v=>v+i),receivers:[item]}));
 const model=await loadGLB(engine,bytes,{bakedLightmaps:plan,streamingOptions:{lightmaps:true},autoLOD:false,autoImpostor:false});assert.equal(settle().lightmaps.residentBytes,1024);assert.equal(manager.resident.size,1);
 const [first,second]=manager.sources;const atlas=[...first.activePages][0].users.get(first).getComponent('render').material.lightmap;first.actant.transform.setPosition(10000,0,10000);assert.equal(settle().lightmaps.residentBytes,512);assert.equal(manager.resident.size,1);assert.ok(!r.textureManager.handles.has(atlas));assert.equal(second.activePages.size,1);
 model.destroy();assert.equal(r.resources.bytes,baseline);
 plan.pages[0].receivers[0].matrix[12]+=1;const invalid=await loadGLB(engine,bytes,{bakedLightmaps:plan,streamingOptions:{lightmaps:true},autoLOD:false,autoImpostor:false});assert.match(invalid.warnings[0],/placement mismatch/);assert.equal(settle().lightmaps.residentBytes,0);assert.equal(manager.resident.size,1);invalid.destroy();manager.close();assert.equal(r.resources.bytes,baseline);
});

 test('regional GLB keeps realtime geometry on atlas allocation failure and reports it',async()=>{
 const {bytes,bakedLightmaps}=await importedBakeFixture(),{StaticAssetStreaming}=await import('../src/streaming/static-assets.js');
 const {r}=renderer();r.resourcePolicy=new ResourcePolicy(r.resources,4);r.width=640;const baseline=r.resources.bytes;
 const proc=new VisualStreaming(r,r.world),manager=new StaticAssetStreaming(r,r.world,proc),engine={world:r.world,renderer:r,staticStreaming:manager,createActant:n=>r.world.createActant(n)};proc.staticAssets=manager;
 const camera=r.world.createActant();camera.addComponent('camera',{far:30,fov:60});const model=await loadGLB(engine,bytes,{bakedLightmaps,streamingOptions:{lightmaps:true},autoLOD:false,autoImpostor:false});
 r.createLightmapVariant=()=>{throw Error('injected variant error');};for(let i=0;i<10;i++)manager.update(camera);const report=manager.report();assert.equal(report.residentPages,1);assert.equal(report.lightmaps.fallbackReceivers,2);assert.equal(report.lightmaps.residentBytes,0);assert.equal(report.failures,2);assert.match(report.lastError,/injected variant error/);assert.equal([...r.world.query('render')].length,3);model.destroy();manager.close();assert.equal(r.resources.bytes,baseline);
 });

test('imported bake lighting guard updates only atlas rows, restores exact charts and ignores dynamic local lights',async()=>{
 const {bytes,bakedLightmaps}=await importedBakeFixture(),{r}=renderer(),engine={world:r.world,renderer:r,createActant:n=>r.world.createActant(n)};
 r.stats={};r.environment={enabled:true,source:()=>[1,1,1],probes:[],intensity:1};
 const sun=r.world.createActant().addComponent('light',{type:'directional',direction:[0,-1,0],intensity:1,bakeMode:'dynamic'});
 const point=r.world.createActant().addComponent('light',{type:'point',intensity:1,bakeMode:'dynamic'});
 const model=await loadGLB(engine,bytes,{bakedLightmaps,streaming:false,autoLOD:false,autoImpostor:false});
 r.rebuild();r.updateInstances();const batch=[...r.batches.values()].find(b=>b.atlasBuffer),rects=batch.atlasData.slice(),caster=r.casterRevision,mesh=batch.mesh;
 const update=(valid,uploads)=>{r.updateInstances();assert.equal(batch.material.bakeLightingValid,valid);assert.deepEqual(batch.atlasData,valid?rects:new Float32Array(rects.length));assert.equal(r.stats.instanceUploadBytes,0);assert.equal(r.stats.lightmapInstanceUploadBytes,uploads);assert.equal(r.casterRevision,caster);assert.equal(batch.mesh,mesh);};
 update(true,0);point.intensity=3;update(true,0);sun.intensity=.5;update(false,32);sun.intensity=.25;update(false,0);sun.intensity=1;update(true,32);
 r.environment.intensity=.5;update(false,32);r.environment.intensity=1;update(true,32);
 r.environment.weather={enabled:true,current:{sunScale:.5}};update(false,32);r.environment.weather.enabled=false;update(true,32);
 sun.direction[0]=.5;update(false,32);sun.direction[0]=0;update(true,32);
 const added=r.world.createActant().addComponent('light',{type:'spot',intensity:1});r.rebuild();r.updateInstances();assert.equal(batch.material.bakeLightingValid,false);assert.ok(batch.atlasData.every(v=>v===0));added.actant.destroy();r.rebuild();r.updateInstances();assert.equal(batch.material.bakeLightingValid,true);assert.deepEqual(batch.atlasData,rects);
 model.destroy();r.rebuild();r.updateInstances();assert.equal(r.stats.lightmapInstanceBytes,0);assert.equal(r.materials.size,0);
});

test('regional imported lighting context survives eviction and clone; changing lighting while absent does not reauthor bake',async()=>{
 const {bytes,bakedLightmaps}=await importedBakeFixture(),{StaticAssetStreaming}=await import('../src/streaming/static-assets.js'),{r}=renderer();r.resourcePolicy=new ResourcePolicy(r.resources,4);r.width=640;r.stats={};
 const proc=new VisualStreaming(r,r.world),manager=new StaticAssetStreaming(r,r.world,proc),engine={world:r.world,renderer:r,staticStreaming:manager,createActant:n=>r.world.createActant(n)};proc.staticAssets=manager;
 r.environment={enabled:false,intensity:1,ambient:{color:[1,1,1],intensity:1}};const light=r.environment.ambient,cam=r.world.createActant();cam.addComponent('camera',{far:30,fov:60});
 const model=await loadGLB(engine,bytes,{bakedLightmaps,streamingOptions:{lightmaps:true},autoLOD:false,autoImpostor:false}),clone=model.instantiate();model.destroy();
 const settle=()=>{for(let i=0;i<10;i++)manager.update(cam);r.rebuild();r.updateInstances();return [...r.batches.values()].find(b=>b.atlasBuffer);};
 let b=settle();const original=b.atlasData.slice();assert.equal(b.material.bakeLightingValid,true);cam.transform.setPosition(10000,0,10000);assert.equal(settle(),undefined);light.intensity=.5;cam.transform.setPosition(0,0,0);b=settle();assert.equal(b.material.bakeLightingValid,false);assert.ok(b.atlasData.every(v=>v===0));light.intensity=1;r.updateInstances();assert.deepEqual(b.atlasData,original);assert.equal(r.stats.instanceUploadBytes,0);assert.equal(r.stats.lightmapInstanceUploadBytes,32);
 r.world.rebaseOrigin(64,0);b=settle();assert.equal(b.material.bakeLightingValid,true);assert.deepEqual(b.atlasData,original);
 clone.destroy();manager.close();r.rebuild();r.updateInstances();assert.equal(r.stats.lightmapInstanceBytes,0);assert.equal(manager.sourceBytes,0);
});

test('imported constant atlas admits affine LOD once; nonuniform batch shares base mesh without LOD or impostor',async()=>{
 const {readFile}=await import('node:fs/promises'),{decodeGLBLightmapPackage}=await import('../src/assets/glb-lightmap-package.js'),{lodFlags}=await import('../src/renderer/mobility.js');
 const bytes=await readFile(new URL('../editor/audits/assets/bake-lod-affine.glb',import.meta.url)),{r}=renderer(),engine={world:r.world,renderer:r,createActant:n=>r.world.createActant(n)},baseline=r.resources.bytes;
 r.resourcePolicy=new ResourcePolicy(r.resources,4);let jobs=0;r.lodJobs={generate:async(g,o)=>{jobs++;return generateLODs(g,o);}};r.impostors=new ImpostorManager(r);
 const plan=await decodeGLBLightmapPackage(await readFile(new URL('../editor/audits/assets/bake-lod-affine.wglm',import.meta.url)));
 const model=await loadGLB(engine,bytes,{bakedLightmaps:plan,streaming:false,lodOptions:{thresholds:[10000]}}),[base]=model.meshes,[lower]=await base.lodReady;
 assert.deepEqual(model.warnings,[]);assert.equal(jobs,1);assert.equal(base.indexCount,6144);assert.equal(lower.indexCount,6);assert.equal(r.resources.optionalLODBytes,172);assert.equal(r.resourcePolicy.pendingLODBytes,0);assert.equal(r.impostors.pending.size,0);
 const cs=[...r.world.query('render')];assert.equal(cs.length,2);assert.ok(cs.every(c=>c.mesh===base&&lodFlags(c)===2));assert.ok(base.lod.constantLightmaps.has(cs[0].material));assert.ok(!base.lod.constantLightmaps.has(cs[1].material));
 r.stats={};r.lod.enabled=true;r.lod.pipeline={getBindGroupLayout:()=>({})};r.rebuild();r.lod.prepare();const batches=[...r.batches.values()];assert.equal(batches.length,2);assert.ok(batches.find(b=>b.material===cs[0].material).lod);assert.equal(batches.find(b=>b.material===cs[1].material).lod,undefined);assert.ok(batches.every(b=>b.impostorEligible===0));r.impostors.discover();assert.equal(r.impostors.pending.size,0);
 // The approved identity does not authorize a later change to the base textures.
 const color=r.createTexture(1,1,new Uint8Array([255,0,0,255]));r.setMaterialTextures(cs[0].material,{texture:color});r.lod.prepare();assert.ok(batches.every(b=>!b.lod));r.setMaterialTextures(cs[0].material,{texture:r.white});r.lod.prepare();assert.ok(batches.find(b=>b.material===cs[0].material).lod);assert.ok(r.releaseTexture(color));
 const clone=model.instantiate();model.destroy();assert.ok(r.meshes.has(lower));clone.destroy();r.rebuild();assert.equal(r.resources.bytes,baseline);assert.equal(r.resources.optionalLODBytes,0);assert.equal(r.meshes.size,0);assert.equal(r.materials.size,0);
 for(const [mode,mutate] of [[false,()=>{}],[undefined,p=>p.pages[0].rgb=p.pages[1].rgb.slice()],[undefined,p=>p.pages[0].receivers[0].matrix[12]+=1]]){
  const p=structuredClone(plan);mutate(p);const m=await loadGLB(engine,bytes,{bakedLightmaps:p,streaming:false,autoImpostor:false,lodOptions:{allowUV2:mode}});assert.deepEqual(await m.meshes[0].lodReady,[]);m.destroy();assert.equal(r.resources.bytes,baseline);
 }
 assert.equal(jobs,1);
});

test('specular AA uses existing PBR material word and preserves regional variants',async()=>{
 const {r}=renderer(),baseline=r.resources.bytes;
 const normal=r.createTexture(1,1,new Uint8Array([128,128,255,255]),{colorSpace:'linear'});
 const ordinary=r.createMaterial(),mapped=r.createMaterial({normalMap:normal}),disabled=r.createMaterial({normalMap:normal,specularAA:false}),smooth=r.createMaterial({specularAA:true}),unlit=r.createMaterial({unlit:true,specularAA:true}),matte=r.createMaterial({lightingModel:'lambert',specularAA:true});
 assert.deepEqual([ordinary,mapped,disabled,smooth,unlit,matte].map(m=>m.data[7]),[0,.25,0,.25,1,-1]);
 for(const m of [ordinary,mapped,disabled,smooth,unlit,matte])assert.equal(m.buffer.size,112);
 await r.prepareLightmapPipeline(true);const atlas=r.createLightmap(2,1,fixture()),variant=r.createLightmapVariant(mapped,atlas);
 assert.equal(variant.data[7],.25);assert.equal(variant.buffer.size,128);assert.throws(()=>r.createLightmapVariant(unlit,atlas));
 for(const m of [ordinary,mapped,disabled,smooth,unlit,matte,variant])releaseMat(r,m);
 r.releaseTexture(atlas);r.releaseTexture(normal);assert.equal(r.resources.bytes,baseline);
 const {readFile}=await import('node:fs/promises'),input=await readFile(new URL('../editor/audits/assets/bake-transport.glb',import.meta.url)),engine={world:r.world,renderer:r,createActant:n=>r.world.createActant(n)};
 for(const specularAA of [true,false,undefined]){const model=await loadGLB(engine,input,{specularAA,autoLOD:false,autoImpostor:false,streaming:false});assert.ok([...r.world.query('render')].every(c=>c.material.data[7]===(specularAA ? .25 : 0)));model.destroy();assert.equal(r.resources.bytes,baseline);}
});

test('independent AO shares material ABI, survives variants and texture replacement, and releases ownership',async()=>{
 const {r}=renderer(),baseline=r.resources.bytes;
 const orm=r.createTexture(1,1,new Uint8Array([255,128,0,255]),{colorSpace:'linear'}),ao=r.createTexture(1,1,new Uint8Array([64,255,255,255]),{colorSpace:'linear'});
 const m=r.createMaterial({ormMap:orm,aoMap:ao,aoStrength:.5}),only=r.createMaterial({aoMap:ao});
 assert.equal(m.data[9],3);assert.equal(only.data[9],2);assert.equal(m.buffer.size,112);assert.equal(m.group.entries[5].resource.texture,ao.texture);assert.equal(r.releaseTexture(ao),false);
 await r.prepareLightmapPipeline(true);const atlas=r.createLightmap(2,1,fixture()),v=r.createLightmapVariant(m,atlas);assert.equal(v.data[9],3);assert.equal(v.aoMap,ao);assert.equal(v.buffer.size,128);assert.equal(v.lightmapGroup.entries[5].resource.texture,ao.texture);assert.equal(v.lightmapGroup.entries[9].resource.texture,atlas.texture);
 const old=v.lightmapGroup;r.refreshTexture(ao);assert.notEqual(v.lightmapGroup,old);r.setMaterialTextures(v,{aoMap:null});assert.equal(v.data[9],1);assert.ok(!v.textures.includes(ao));assert.equal(v.textures[3],atlas);r.setMaterialTextures(v,{aoMap:ao,ormMap:null});assert.equal(v.data[9],2);
 assert.throws(()=>r.createMaterial({lightingModel:'lambert',aoMap:ao,lightmap:{texture:atlas,instanced:true,direct:true}}),/Direct lightmap/);
 for(const a of [m,only,v])releaseMat(r,a);for(const t of [orm,ao,atlas])assert.ok(r.releaseTexture(t));assert.equal(r.resources.bytes,baseline);
});

test('GLB imports separate AO, shared ORM/AO and AO-only as linear textures without leaking',async()=>{
 const {r}=renderer(),baseline=r.resources.bytes,engine={world:r.world,renderer:r,createActant:n=>r.world.createActant(n)};
 const {readFile}=await import('node:fs/promises'),input=await readFile(new URL('../editor/audits/assets/material-ao.glb',import.meta.url));
 const bitmap=globalThis.createImageBitmap,canvas=globalThis.OffscreenCanvas;let decodes=0,pixel;
 const pixels=[[255,128,0,255],[64,255,255,255],[64,128,0,255]];
 globalThis.createImageBitmap=async()=>{pixel=pixels[decodes++];return {width:1,height:1,close(){}};};
 globalThis.OffscreenCanvas=class{getContext(){return {drawImage(){},getImageData(){return {data:Uint8ClampedArray.from(pixel)};}};}};
 try{const model=await loadGLB(engine,input,{autoLOD:false,autoImpostor:false,streaming:false});assert.deepEqual(model.warnings,[]);const [separate,packed,only]=model.materials;
 assert.deepEqual([separate,packed,only].map(m=>m.data[9]),[3,1,2]);assert.deepEqual([separate,packed,only].map(m=>m.data[11]),[.5,.5,.5]);assert.equal(decodes,3);assert.equal(separate.aoMap,only.aoMap);assert.equal(separate.aoMap.format,'rgba8unorm');assert.equal(packed.aoMap,undefined);assert.equal(packed.textures[2].format,'rgba8unorm');const clone=model.instantiate();model.destroy();assert.ok(r.textureManager.handles.has(separate.aoMap));clone.destroy();assert.equal(r.resources.bytes,baseline);assert.equal(r.textureManager.handles.size,2);
 }finally{globalThis.createImageBitmap=bitmap;globalThis.OffscreenCanvas=canvas;}
});


test('GLB linear PNG maps use shared direct decoder and retain exact data channels before GPU upload',async()=>{
 const {r,uploads}=renderer(),baseline=r.resources.bytes,engine={world:r.world,renderer:r,createActant:n=>r.world.createActant(n)};
 const {readFile}=await import('node:fs/promises'),input=await readFile(new URL('../editor/audits/assets/material-ao.glb',import.meta.url));
 const oldDecoder=globalThis.ImageDecoder,oldBitmap=globalThis.createImageBitmap;
 const pixels=[[255,128,0,255],[64,255,255,255],[64,128,0,255]];let decoded=0,closed=0,frames=0;
 globalThis.ImageDecoder=class{static async isTypeSupported(type){assert.equal(type,'image/png');return true;}constructor(o){assert.equal(o.colorSpaceConversion,'none');assert.ok(o.data.length);}async decode(){const pixel=pixels[decoded++];return {image:{visibleRect:{width:1,height:1},format:'RGBA',async copyTo(dst){dst.set(pixel);},close(){frames++;}}};}close(){closed++;}};
 globalThis.createImageBitmap=async()=>{throw Error('Linear PNG must not roundtrip through Canvas when direct decoding is supported');};
 try{const model=await loadGLB(engine,input,{autoLOD:false,autoImpostor:false,streaming:false});const [separate,packed,only]=model.materials;
 assert.deepEqual([separate.textures[2],separate.aoMap,packed.textures[2]].map(t=>Array.from(t.source.levels[0].data)),pixels);assert.equal(separate.aoMap,only.aoMap);assert.deepEqual(uploads.slice(-3).map(u=>Array.from(u.data)),pixels);assert.equal(decoded,3);assert.equal(closed,3);assert.equal(frames,3);
 model.destroy();assert.equal(r.resources.bytes,baseline);
 }finally{globalThis.ImageDecoder=oldDecoder;globalThis.createImageBitmap=oldBitmap;}
});

test('HDR RGB emission uses shared material layout, survives lightmaps and texture edits, and excludes mapped impostors',async()=>{
 const {r}=renderer(),baseline=r.resources.bytes;
 const tex=r.createTexture(1,1,new Uint8Array([255,0,255,255]));
 const plain=r.createMaterial({emissive:2}),m=r.createMaterial({emissiveColor:[2,1,.5],emissiveMap:tex});
 assert.deepEqual([...plain.data.slice(16,20)],[0,0,0,0]);assert.equal(plain.data[6],2);
 assert.deepEqual([...m.data.slice(16,20)],[2,1,.5,1]);assert.equal(m.buffer.size,112);assert.equal(m.group.entries[6].resource.texture,tex.texture);assert.equal(r.releaseTexture(tex),false);
 for(const bad of [[NaN,0,0],[-1,0,0],[65505,0,0],[1,2]])assert.throws(()=>r.createMaterial({emissiveColor:bad}),/emissive/);
 await r.prepareLightmapPipeline(true);const atlas=r.createLightmap(2,1,fixture()),v=r.createLightmapVariant(m,atlas);assert.equal(v.buffer.size,128);assert.deepEqual([...v.data.slice(16,20),...v.data.slice(28)],[2,1,.5,1,1,1,0,0]);assert.equal(v.lightmapGroup.entries[9].resource.texture,atlas.texture);
 const old=v.lightmapGroup;r.refreshTexture(tex);assert.notEqual(v.lightmapGroup,old);r.setMaterialTextures(v,{emissiveMap:null});assert.equal(v.data[19],0);assert.ok(!v.textures.includes(tex));r.setMaterialTextures(v,{emissiveMap:tex});assert.equal(v.data[19],1);
 const mesh=r.createMesh(boxGeometry()),im=new ImpostorManager(r);assert.equal(im.request(mesh,m),false);assert.equal(im.request(mesh,plain),true);assert.match(renderWGSL,/var result=base\*material.surface.z\+emission/);
 releaseStaticMesh(r,mesh);for(const a of [plain,m,v])releaseMat(r,a);for(const t of [tex,atlas])assert.ok(r.releaseTexture(t));assert.equal(r.resources.bytes,baseline);
});

test('GLB emissive strength, sRGB texture and shared clone ownership',async()=>{
 const {r}=renderer(),baseline=r.resources.bytes,engine={world:r.world,renderer:r,createActant:n=>r.world.createActant(n)};
 const {readFile}=await import('node:fs/promises'),input=await readFile(new URL('../editor/audits/assets/material-emissive.glb',import.meta.url));
 const bitmap=globalThis.createImageBitmap,canvas=globalThis.OffscreenCanvas;let decodes=0;
 globalThis.createImageBitmap=async()=>{decodes++;return {width:1,height:1,close(){}};};globalThis.OffscreenCanvas=class{getContext(){return {drawImage(){},getImageData(){return {data:Uint8ClampedArray.from([255,0,255,255])};}};}};
 try{const model=await loadGLB(engine,input,{autoLOD:false,autoImpostor:false,streaming:false});assert.deepEqual(model.warnings,[]);const [mapped,constant,off]=model.materials;
 assert.deepEqual([mapped,constant,off].map(m=>[...m.data.slice(16,20)]),[[2,1,.5,1],[2,0,.5,0],[0,0,0,0]]);assert.equal(decodes,1);assert.equal(mapped.emissiveMap.format,'rgba8unorm-srgb');const clone=model.instantiate();model.destroy();assert.ok(r.textureManager.handles.has(mapped.emissiveMap));clone.destroy();assert.equal(r.resources.bytes,baseline);assert.equal(r.textureManager.handles.size,2);
 }finally{globalThis.createImageBitmap=bitmap;globalThis.OffscreenCanvas=canvas;}
});

test('GLB sRGB PNG maps preserve original encoded RGB through shared direct decoder',async()=>{
 const {r,uploads}=renderer(),baseline=r.resources.bytes,engine={world:r.world,renderer:r,createActant:n=>r.world.createActant(n)};
 const {readFile}=await import('node:fs/promises'),input=await readFile(new URL('../editor/audits/assets/material-emissive.glb',import.meta.url));
 const oldDecoder=globalThis.ImageDecoder,oldBitmap=globalThis.createImageBitmap;let decodes=0,closed=0,frames=0;
 globalThis.ImageDecoder=class{static async isTypeSupported(type){assert.equal(type,'image/png');return true;}constructor(o){assert.equal(o.colorSpaceConversion,'none');assert.ok(o.data.length);}async decode(){decodes++;return {image:{visibleRect:{width:1,height:1},format:'RGBA',async copyTo(dst){dst.set([255,0,255,255]);},close(){frames++;}}};}close(){closed++;}};
 globalThis.createImageBitmap=async()=>{throw Error('sRGB PNG must not roundtrip through Canvas when RGB decoding is available');};
 try{const model=await loadGLB(engine,input,{autoLOD:false,autoImpostor:false,streaming:false});const [mapped]=model.materials;
 assert.equal(mapped.emissiveMap.format,'rgba8unorm-srgb');assert.deepEqual(Array.from(mapped.emissiveMap.source.levels[0].data),[255,0,255,255]);assert.deepEqual(Array.from(uploads.at(-1).data),[255,0,255,255]);assert.equal(decodes,1);assert.equal(closed,1);assert.equal(frames,1);
 model.destroy();assert.equal(r.resources.bytes,baseline);
 }finally{globalThis.ImageDecoder=oldDecoder;globalThis.createImageBitmap=oldBitmap;}
});

test('Weather exposure shares material ABI and survives atlas and emission texture edits',async()=>{
 const {r}=renderer(),baseline=r.resources.bytes;
 const tex=r.createTexture(1,1,new Uint8Array([255,0,255,255])),m=r.createMaterial({weatherExposure:1,emissiveMap:tex}),s=r.createMaterial();
 assert.equal(m.data[19],1.25);assert.equal(s.data[19],0);assert.equal(m.buffer.size,s.buffer.size);
 for(const weatherExposure of [-1,2,NaN])assert.throws(()=>r.createMaterial({weatherExposure}),/weather exposure/);
 await r.prepareLightmapPipeline(true);const atlas=r.createLightmap(2,1,fixture()),v=r.createLightmapVariant(m,atlas);assert.equal(v.data[19],1.25);assert.equal(v.weatherExposure,1);
 r.setMaterialTextures(v,{emissiveMap:null});assert.equal(v.data[19],.25);r.setMaterialTextures(v,{emissiveMap:tex});assert.equal(v.data[19],1.25);
 for(const a of [m,s,v])releaseMat(r,a);for(const t of [tex,atlas])assert.ok(r.releaseTexture(t));assert.equal(r.resources.bytes,baseline);
});

test('GLB weather exposure is opt-in and shared by instances',async()=>{
 const {r}=renderer(),baseline=r.resources.bytes,engine={world:r.world,renderer:r,createActant:n=>r.world.createActant(n)};
 const {readFile}=await import('node:fs/promises'),input=await readFile(new URL('../editor/audits/assets/bake-lod-affine.glb',import.meta.url));
 for(const weatherExposure of [undefined,.5,1]){
  const model=await loadGLB(engine,input,{weatherExposure,autoLOD:false,autoImpostor:false,streaming:false});
  assert.ok(model.materials.length);assert.ok(model.materials.every(m=>m.weatherExposure===(weatherExposure??0)&&m.data[19]===(weatherExposure??0)*.25));
  const clone=model.instantiate();model.destroy();assert.ok(model.materials.every(m=>r.materials.has(m)));clone.destroy();assert.equal(r.resources.bytes,baseline);
 }
});

test('Open water uses existing PBR material ABI and mesh LOD, not baked or impostor materials',async()=>{
 const {r}=renderer(),baseline=r.resources.bytes,ordinary=r.createMaterial(),water=r.createMaterial({water:true}),noAA=r.createMaterial({water:true,specularAA:false});
 assert.equal(ordinary.data[7],0);assert.equal(water.data[7],.375);assert.equal(noAA.data[7],.125);assert.equal(water.data[5],Math.fround(.12));assert.equal(water.buffer.size,ordinary.buffer.size);assert.equal(water.textures[0],r.white);
 const before=r.resources.bytes;for(const options of [{water:1},{water:true,unlit:true},{water:true,lightingModel:'lambert'},{water:true,metallic:1},{water:true,weatherExposure:1},{water:true,alphaMode:'blend'},{water:true,lightmap:{}}])assert.throws(()=>r.createMaterial(options),/Water requires/);assert.equal(r.resources.bytes,before);
 await r.prepareLightmapPipeline(true);const atlas=r.createLightmap(2,1,fixture());assert.throws(()=>r.createLightmapVariant(water,atlas),/Regional lightmap/);
 const mesh=r.createMesh(boxGeometry()),impostors=new ImpostorManager(r),{lodFlags}=await import('../src/renderer/mobility.js');assert.equal(impostors.request(mesh,water),false);assert.equal(impostors.pending.size,0);
 const e=r.world.createActant('water');e.addComponent('render',{mesh,material:water});assert.equal(lodFlags(e.getComponent('render')),2);e.destroy();releaseStaticMesh(r,mesh);
 for(const mat of [ordinary,water,noAA])releaseMat(r,mat);r.releaseTexture(atlas);assert.equal(r.resources.bytes,baseline);
});

test('material edits preserve authored map flags and shared texture ordering',async()=>{
 const {r}=renderer(),atlas=r.createLightmap(2,1,fixture());
 const m=await r.createLightmappedMaterial({normalMap:r.whiteLinear,ormMap:r.whiteLinear,aoMap:r.whiteLinear,emissiveMap:r.white,weatherExposure:.5,lightmap:{texture:atlas}});
 const flags=[m.data[8],m.data[9],m.data[19]],textures=m.textures.slice();
 r.setMaterialTextures(m,{texture:r.white});
 assert.deepEqual([m.data[8],m.data[9],m.data[19]],flags);
 assert.deepEqual(m.textures,textures);
 r.setMaterialTextures(m,{normalMap:null,ormMap:null});
 assert.deepEqual([...m.data.slice(8,10)],[0,2]);
 assert.equal(m.textures[3],atlas);
 r.setMaterialTextures(m,{normalMap:r.whiteLinear,ormMap:r.whiteLinear});
 assert.deepEqual([m.data[8],m.data[9],m.data[19]],flags);
 const plain=r.createMaterial();r.setMaterialTextures(plain,{texture:r.whiteLinear});
 assert.deepEqual([...plain.data.slice(8,10)],[0,0]);
});

test('failed dependent mask group staging leaves all material views intact',()=>{
 const {r}=renderer();r.maskedShadowPipeline={getBindGroupLayout:()=>({mask:true})};
 const a=r.createMaterial(),b=r.createMaterial({alphaMode:'mask'}),old=[a.group,b.group,b.shadowGroup],revision=r.casterRevision;
 const create=r.device.createBindGroup;r.device.createBindGroup=desc=>{if(desc.layout.mask)throw Error('mask group failure');return create(desc);};
 assert.throws(()=>r.refreshTexture(r.white),/mask group failure/);
 assert.deepEqual([a.group,b.group,b.shadowGroup],old);assert.equal(r.casterRevision,revision);
 const textures=b.textures,flags=b.data.slice();
 assert.throws(()=>r.setMaterialTextures(b,{texture:r.whiteLinear}),/mask group failure/);
 assert.equal(b.textures,textures);assert.deepEqual(b.data,flags);assert.equal(b.group,old[1]);assert.equal(b.shadowGroup,old[2]);
 r.device.createBindGroup=create;r.refreshTexture(r.white);
 assert.notEqual(a.group,old[0]);assert.notEqual(b.group,old[1]);assert.notEqual(b.shadowGroup,old[2]);assert.equal(r.casterRevision,revision+1);
});

test('texture residency failure rolls back texture and all dependent material groups',()=>{
 const {r}=renderer();r.maskedShadowPipeline={getBindGroupLayout:()=>({mask:true})};
 const tex=r.createTexture(4,4,new Uint8Array(64).fill(128)),a=r.createMaterial({texture:tex}),b=r.createMaterial({texture:tex,alphaMode:'mask'});
 const oldTexture=tex.texture,bytes=r.resources.bytes,old=[a.group,b.group,b.shadowGroup],oldRequested=tex.requestedMip;
 const create=r.device.createBindGroup;r.device.createBindGroup=d=>{if(d.layout.mask)throw Error('mask group failure');return create(d);};
 assert.throws(()=>r.textureManager.setMip(tex,1),/mask group failure/);
 assert.equal(tex.texture,oldTexture);assert.equal(tex.baseMip,0);assert.equal(tex.requestedMip,oldRequested);assert.equal(r.resources.bytes,bytes);assert.ok(!oldTexture.destroyed);
 assert.equal(a.group,old[0]);assert.equal(b.group,old[1]);assert.equal(b.shadowGroup,old[2]);
 r.device.createBindGroup=create;assert.equal(r.textureManager.setMip(tex,1),1);
 assert.ok(oldTexture.destroyed);assert.notEqual(a.group,old[0]);assert.notEqual(b.shadowGroup,old[2]);assert.equal(a.group.entries[1].resource.texture,tex.texture);
});

test('legacy RH GLB lightmaps are rejected with realtime fallback after axis migration',async()=>{
 const {bytes,bakedLightmaps}=await importedBakeFixture(),{encodeGLBLightmapPackage}=await import('../src/assets/glb-lightmap-package.js');const legacy={...bakedLightmaps,version:1};await assert.rejects(encodeGLBLightmapPackage(legacy),/Invalid WGLM/);
 const {r}=renderer(),base=r.resources.bytes,engine={world:r.world,renderer:r,createActant:n=>r.world.createActant(n)};const model=await loadGLB(engine,bytes,{bakedLightmaps:legacy,autoLOD:false,autoImpostor:false});assert.match(model.warnings[0],/GLB lightmap fallback/);assert.ok([...r.world.query('render')].every(c=>!c.lightmapChart));model.destroy();assert.equal(r.resources.bytes,base);
});

test('authored GLB shares one batch and LOD chain across 100 copies; shadow cache skips unchanged draws',async()=>{
 const {readFile}=await import('node:fs/promises'),{ProjectResources}=await import('../editor/project-resources.js'),{SceneSession}=await import('../editor/session.js'),{ShadowManager}=await import('../src/renderer/shadows.js'),{summarizeGeometry}=await import('../src/renderer/visibility-metrics.js');
 const {r}=renderer(),engine={world:r.world,root:r.world.root,renderer:r,createActant:n=>r.world.createActant(n),loadGLB(input,options){return loadGLB(this,input,options);}};
 r.stats={};r.resourcePolicy=new ResourcePolicy(r.resources,4);let jobs=0;r.lodJobs={generate:async(g,o)=>{jobs++;return generateLODs(g,o);}};
 r.device.limits.maxTextureArrayLayers=256;GPUTextureUsage.RENDER_ATTACHMENT=8;r.shadowPipeline=r.pipeline;r.shadows=new ShadowManager(r);r.shadows.resolution=128;
 const bytes=await readFile(new URL('../editor/audits/assets/lod-sample.glb',import.meta.url)),id='asset-00000000-0000-4000-8000-000000000011',materialId='asset-00000000-0000-4000-8000-000000000012';
 const resources=new ProjectResources(engine,new Map(),async key=>key===id?{path:'sample.glb',bytes}:{path:'sample.mat',bytes:new TextEncoder().encode(JSON.stringify({version:1,baseColor:[1,1,1,1],roughness:.65,metallic:0}))},async()=>[{index:0,primitives:[{material:materialId}]}]);
 const session=new SceneSession(engine,resources.assets),baseline=r.resources.bytes;
 const item=await resources.load(id),[levels]=await item.model.lodReady;assert.equal(jobs,1);assert.ok(levels.length>0);
 const mesh=item.model.meshes[0],material=resources.loaded.get(materialId).material;assert.equal(r.materials.size,1);assert.equal(r.meshes.size,1+levels.length);
 const light={actant:{id:999},type:'directional',castShadows:true,shadowDistance:100},pass={setPipeline(){},setBindGroup(){},setVertexBuffer(){},setIndexBuffer(){},drawIndexedIndirect(){},dispatchWorkgroups(){},end(){}};
 const encoder={clearBuffer(){},beginComputePass:()=>pass,beginRenderPass:()=>pass};
 const frame=()=>{if(r.revision!==r.world.revision)r.rebuild();r.updateInstances();r.shadows.begin([0,0,0],100);r.shadows.register(light,[0,0,0],[0,-1,0]);r.shadows.prepare(r.casterRevision);r.shadows.render(encoder);r.shadows.submitted();return {instances:r.stats.instances,batches:r.batches.size,shadowDraws:r.shadows.drawCalls,cached:r.shadows.cached,uploads:r.stats.instanceUploadBytes};};
 resources.place(item,session,[0,0,0]);const one=frame();assert.equal(one.batches,1);assert.equal(one.shadowDraws,1);assert.equal(frame().shadowDraws,0);
 for(let i=1;i<100;i++)resources.place(item,session,[i%10,0,Math.floor(i/10)]);
 const many=frame(),steady=frame();assert.equal(many.instances,one.instances*100);assert.equal(many.batches,1);assert.equal(many.shadowDraws,1);assert.equal(steady.shadowDraws,0);assert.equal(steady.cached,1);assert.equal(steady.uploads,0);assert.equal(jobs,1);
 const batch=[...r.batches.values()][0];assert.ok(batch.items.every(c=>c.mesh===mesh&&c.material===material));
 const lodCounts=Array(levels.length+1).fill(0);lodCounts[lodCounts.length-1]=many.instances;
 const triangles=summarizeGeometry([{count:many.instances,indexCount:mesh.indexCount,vertexCount:mesh.vertexCount,levels:[mesh,...levels]}],[many.instances,many.instances],true,[lodCounts]);
 assert.equal(triangles.submittedTriangles,many.instances*levels.at(-1).indexCount/3);assert.ok(triangles.submittedTriangles<triangles.registeredTriangles);
 console.log('Authored GLB batching JSON '+JSON.stringify({one,many,steady,baseTriangles:mesh.indexCount/3,lodTriangles:levels.map(m=>m.indexCount/3),optionalLODBytes:r.resources.optionalLODBytes,geometry:triangles}));
 const doc=session.document();session.replace(doc);assert.deepEqual(session.document(),doc);assert.equal(frame().batches,1);assert.equal(r.meshes.size,1+levels.length);
 session.root.destroy();resources.dispose();r.rebuild();assert.equal(r.resources.optionalLODBytes,0);assert.equal(r.meshes.size,0);assert.equal(r.materials.size,0);r.resources.dispose();assert.equal(r.resources.bytes,0);
});


test('render-only filtering rebuilds batches and shadow revision without mutating World',()=>{
 const {r}=renderer(),mesh=r.createMesh(boxGeometry()),material=r.createMaterial();
 const a=r.world.createActant('Visible'),b=r.world.createActant('Hidden');for(const e of [a,b])e.addComponent('render',{mesh,material});
 r.rebuild();const revision=r.world.revision,casters=r.casterRevision;assert.equal([...r.batches.values()][0].items.length,2);
 assert.throws(()=>r.setRenderFilter(true),/Invalid render filter/);r.setRenderFilter(e=>e!==b);assert.equal(r.revision,-1);r.rebuild();
 assert.deepEqual([...r.batches.values()][0].items.map(c=>c.actant),[a]);assert.ok(r.casterRevision>casters);assert.equal(r.world.revision,revision);assert.equal(b.active,true);
 r.setRenderFilter(null);r.rebuild();assert.equal([...r.batches.values()][0].items.length,2);assert.equal(r.world.revision,revision);
});

test('renderer retires a removed instance batch after queue completion without releasing shared assets',async()=>{
 const {r}=renderer(),mesh=r.createMesh(boxGeometry()),material=r.createMaterial();r.stats={};
 const add=castShadows=>{const a=r.world.createActant();a.addComponent('render',{mesh,material,castShadows,lod:false});return a;};
 const survivor=add(true),removed=add(false);r.rebuild();r.updateInstances();
 const batchFor=a=>[...r.batches.values()].find(b=>b.items.some(c=>c.actant===a)),old=batchFor(removed),keep=batchFor(survivor),buffers=[old.instances,old.visible,old.args],shared=[mesh.vertex,mesh.index,material.buffer,keep.instances];
 let finish;const errors=[];r.device.queue.onSubmittedWorkDone=()=>new Promise(resolve=>finish=resolve);
 const baseline=r.resources.bytes;removed.destroy();r.resources.deferReleases(()=>r.rebuild(),e=>errors.push(e));
 assert.equal(batchFor(removed),undefined);assert.equal(batchFor(survivor),keep);assert.ok(buffers.every(b=>r.resources.live.get(b)?.retiring&&!b.destroyed));assert.ok(shared.every(b=>r.resources.live.has(b)&&!b.destroyed));
 assert.equal(r.resources.bytes,baseline);const retired=r.resources.retiringBytes;assert.ok(retired>0);
 finish();await r.resources.waitForRetirements();assert.ok(buffers.every(b=>b.destroyed&&!r.resources.live.has(b)));assert.equal(r.resources.bytes,baseline-retired);assert.equal(r.resources.retiringBytes,0);assert.ok(shared.every(b=>r.resources.live.has(b)&&!b.destroyed));assert.deepEqual(errors,[]);
});

test('actual Worker and renderer grow and retire resident rigid batches with the same authored script as main',async()=>{
 const {BrowserWorkerAdapter}=await import('./helpers/browser-worker.js');
 const {openTestWorker}=await import('./fixtures/simulation-worker-node.js');
 const {WorkerSceneSession}=await import('../src/core/worker-scene-session.js');
 const {Clock}=await import('../src/core/clock.js');
 const {AudioSystem}=await import('../src/audio/audio.js');
 const {auditWorkerVisualTopology,auditWorkerPrefabTopology,auditWorkerNativeRetirement,auditWorkerNativeSpawn}=await import('../editor/audits/worker-scene-audit.js');
 const {makeWorkerVisualTopologyScene,makeWorkerPrefabScene}=await import('../editor/audits/worker-scene-fixture.js');
 const {r}=renderer(),mesh=r.createMesh(boxGeometry()),material=r.createMaterial(),assets=new Map([['box',mesh],['mat',material]]);
 r.stats={};r.renderSerial=0;
 r.device.queue.writeBuffer=(b,o,data,start=0,count)=>{const unit=data.BYTES_PER_ELEMENT??1,n=count??(data.byteLength/unit-start);assert.ok(!b.destroyed&&o+n*unit<=b.size);};
 const oldWorker=globalThis.Worker,oldLocation=Object.getOwnPropertyDescriptor(globalThis,'location'),threads=[],errors=[];
 Object.defineProperty(globalThis,'location',{configurable:true,value:new URL('https://lab.invalid/')});
 globalThis.Worker=class{constructor(url){if(url.pathname.endsWith('/chunk-worker.js'))return new BrowserWorkerAdapter(url);const bridge=openTestWorker();threads.push(bridge.worker);const proxy=bridge.client.worker,post=proxy.postMessage;proxy.postMessage=(message,transfer)=>{if(message.moduleURL){assert.equal(message.moduleURL,'https://lab.invalid/worker-scene-fixture.js');message={...message,moduleURL:new URL('../editor/audits/worker-scene-fixture.js',import.meta.url).href};}post(message,transfer);};return proxy;}};
 let heldBuffers=0;
 r.device.queue.onSubmittedWorkDone=()=>{
  const pending=[...r.resources.live].filter(([,info])=>info.retiring).map(([resource])=>resource);
  // Each fence sees resources still alive, even after the caller's work returns.
  return new Promise(resolve=>setTimeout(resolve,5)).then(()=>{for(const b of pending)if(r.resources.live.has(b)){assert.ok(!b.destroyed);heldBuffers++;}});
 };
 const engine={renderer:r,world:r.world,device:r.device,clock:new Clock(),audio:new AudioSystem(r.world),quality:{report:()=>({active:false,effectiveScale:1}),render(){if(r.revision!==r.world.revision)r.rebuild();r.updateInstances();r.renderSerial++;}},frameCount:0,canSubmitFrame:()=>true,trackFrameSubmission(){},onError:e=>errors.push(e)};
 engine.openWorkerScene=(document,options)=>WorkerSceneSession.open(engine,document,options);
 try{
  const result=await auditWorkerVisualTopology(engine,makeWorkerVisualTopologyScene(),assets,new URL('https://lab.invalid/worker-scene-fixture.js'));
  assert.equal(result.passed,true);assert.equal(result.baseCapacity,4);assert.equal(result.grownCapacity,8);assert.equal(result.retainedUntilFence,true);assert.equal(result.maxError,0);assert.ok(heldBuffers>=3);assert.equal(r.batches.size,0);assert.deepEqual(errors,[]);
  console.log('Worker visual topology (actual renderer, simulated GPU)',JSON.stringify({...result,heldBuffers}));
  const prefab=await auditWorkerPrefabTopology(engine,makeWorkerPrefabScene(),assets,new URL('https://lab.invalid/worker-scene-fixture.js'));
  assert.equal(prefab.passed,true);assert.equal(prefab.issuedGuids,6);assert.equal(prefab.retiredMirrors,6);assert.equal(prefab.maxError,0);assert.equal(prefab.retainedUntilFence,true);assert.equal(r.batches.size,0);assert.deepEqual(errors,[]);
  console.log('Worker prefab topology (actual renderer, simulated GPU)',JSON.stringify(prefab));
  const catalog=await auditWorkerPrefabTopology(engine,makeWorkerPrefabScene(true),assets,new URL('https://lab.invalid/worker-scene-fixture.js'),{catalog:true});
  assert.equal(catalog.passed,true);assert.equal(catalog.catalogPrefabs,2);assert.equal(catalog.issuedGuids,6);assert.equal(catalog.retiredMirrors,6);assert.equal(catalog.maxError,0);assert.equal(catalog.retainedUntilFence,true);assert.equal(r.batches.size,0);assert.equal(r.materials.size,1);assert.deepEqual(errors,[]);
  console.log('Worker prefab catalog (actual renderer, simulated GPU)',JSON.stringify(catalog));
  // Same production renderer, now with three resident native instances in
  // addition to the catalog workload. The reference uses the native codec.
  const {readFile}=await import('node:fs/promises'),{SkinningManager}=await import('../src/renderer/skinning.js'),{AnimationSystem}=await import('../src/animation/animator.js');
  const {getGLBSimulationDefinition}=await import('../src/assets/glb-instances.js'),{auditWorkerAuthoredGLB}=await import('../editor/audits/worker-scene-audit.js');
  const {makeWorkerMorphScene,makeWorkerMixedPrefabScene,makeWorkerNativeRetirementScene,makeWorkerNativeSpawnScene,makeWorkerNativePrefabCatalog}=await import('../editor/audits/worker-scene-fixture.js');
  r.device.createComputePipelineAsync=async()=>({getBindGroupLayout:()=>({})});
  r.animation=new AnimationSystem(r.world);r.skinning=new SkinningManager(r);await r.skinning.init(async()=>({}));
  engine.createActant=name=>r.world.createActant(name);
  const model=await loadGLB(engine,await readFile(new URL('../editor/audits/assets/morph-robot.glb',import.meta.url)),{autoLOD:false,autoImpostor:false,streaming:false});
  model.root.setEnabled(false);
  const nativeFrames=[],bridge=openTestWorker();threads.push(bridge.worker);
  try{
   const doc=makeWorkerMorphScene(),ready=await bridge.client.request('init',{scene:doc,startPaused:true,options:{models:[['robot',getGLBSimulationDefinition(model,{morph:true})]]}});
   bridge.client.fixedHz=ready.fixedHz;
   await auditWorkerAuthoredGLB(bridge.client,r,model,doc,nativeFrames);await bridge.client.close();
   engine.quality.render=()=>{const regroup=r.skinning.resolveShared();if(regroup||r.revision!==r.world.revision)r.rebuild();r.skinning.prepare();r.updateInstances();r.renderSerial++;};
   const mixed=await auditWorkerPrefabTopology(engine,makeWorkerMixedPrefabScene(),new Map([...assets,['robot',model]]),new URL('https://lab.invalid/worker-scene-fixture.js'),{catalog:true,nativeFrames});
   assert.equal(mixed.passed,true);assert.equal(mixed.nativeCompared,12);assert.equal(mixed.maxNativeMatrixError,0);assert.equal(mixed.maxNativePoseError,0);assert.equal(mixed.maxNativeMorphError,0);assert.ok(mixed.cutSnaps>=3);assert.equal(mixed.rejectedNativeLayouts,3);assert.equal(mixed.issuedGuids,6);assert.equal(mixed.retainedUntilFence,true);assert.equal(r.batches.size,0);assert.deepEqual(errors,[]);
   console.log('Worker mixed topology (actual renderer, simulated GPU)',JSON.stringify(mixed));
   const retirement=await auditWorkerNativeRetirement(engine,makeWorkerNativeRetirementScene(),new Map([...assets,['robot',model]]),new URL('https://lab.invalid/worker-scene-fixture.js'),nativeFrames);
   assert.equal(retirement.passed,true);assert.equal(retirement.retiredRoots,3);assert.deepEqual(retirement.roster,[2,2,1,1,0,0]);assert.equal(retirement.maxError,0);assert.ok(retirement.retiredBuffers>0);assert.deepEqual(errors,[]);
   console.log('Worker native retirement (actual renderer, simulated GPU)',JSON.stringify(retirement));
   const spawned=await auditWorkerNativeSpawn(engine,makeWorkerNativeSpawnScene(),new Map([...assets,['robot',model]]),new URL('https://lab.invalid/worker-scene-fixture.js'),makeWorkerNativePrefabCatalog());
   assert.equal(spawned.passed,true);assert.equal(spawned.issuedGuids,36);assert.equal(spawned.maxError,0);assert.deepEqual(errors,[]);
   console.log('Worker native spawn (actual renderer, simulated GPU)',JSON.stringify(spawned));
   const deferred=await auditWorkerNativeSpawn(engine,makeWorkerNativeSpawnScene(),new Map([...assets,['robot',model]]),new URL('https://lab.invalid/worker-scene-fixture.js'),makeWorkerNativePrefabCatalog(),{deferred:true});
   assert.equal(deferred.passed,true);assert.equal(deferred.waitingSteps,3);assert.equal(deferred.requests,2);assert.equal(deferred.cancellations,1);assert.equal(deferred.maxError,0);assert.deepEqual(errors,[]);
   console.log('Worker deferred native spawn',JSON.stringify(deferred));
   // Exercise the exact browser comparison document in both production codecs
   // and the production renderer, with GPU calls simulated by this fixture.
   const {makeWorkerComparisonScene,registerSimulationScripts}=await import('../editor/audits/worker-scene-fixture.js');
   const {SceneManager}=await import('../src/core/scene-manager.js'),{Physics}=await import('../src/physics/physics.js'),{ScriptSystem}=await import('../src/core/scripts.js'),{stepSimulation}=await import('../src/core/simulation-step.js');
   const comparisonDoc=makeWorkerComparisonScene(),comparisonAssets=new Map([...assets,['robot',model]]),clock=new Clock(),ref={world:r.world,root:r.world.root,renderer:r,clock,physics:new Physics(r.world),animation:r.animation,camera:null,fixedSystems:new Set(),get time(){return clock.current;}};
   ref.scripts=new ScriptSystem(ref);ref.scenes=new SceneManager(ref);registerSimulationScripts(ref.scripts);
   const baselineOwners=r.world.actants.size;
   try{
    ref.scenes.load(comparisonDoc,{assets:comparisonAssets,prepareScripts:true,validateGameplay:true,requireCamera:true});
    clock.tick(performance.now(),(dt,t)=>stepSimulation(ref,dt,t),()=>{},{manualFrame:true});engine.quality.render(ref.camera);await r.device.queue.onSubmittedWorkDone();
    assert.ok(r.batches.size>0);assert.ok(r.world.guids.has('comparison-box-127'));
   }finally{ref.scenes.dispose();ref.scripts.dispose();r.rebuild();}
   assert.equal(r.world.actants.size,baselineOwners);
   const comparison=await engine.openWorkerScene(comparisonDoc,{assets:comparisonAssets,moduleURL:new URL('https://lab.invalid/worker-scene-fixture.js'),interpolatePhysics:true,morph:true,interpolatePoses:true,remoteAudio:true});
   try{
    await comparison.step();assert.equal(comparison.client.poses.length,3);assert.ok(comparison.client.targets.length>128);
    const inspected=await comparison.inspectActant('comparison-box-127');assert.equal(inspected.actant.components.find(c=>c.type==='render').data.mesh,'box');
   }finally{await comparison.close();}
   assert.equal(r.world.actants.size,baselineOwners);assert.deepEqual(errors,[]);
   // Exercise large authored scenes through the production projection, not only
   // the headless Worker. GPU buffers/submissions in this fixture are simulated.
   const {makeWorkerScalabilityScene}=await import('../editor/audits/worker-scene-fixture.js');
   const definition=getGLBSimulationDefinition(model,{morph:true});
   const layout={modelNodes:definition.nodes.length,joints:model.animators.reduce((n,a)=>n+a.getComponent('animator').skeleton.jointCount,0),morphWeights:definition.morphs.reduce((n,m)=>n+m.defaults.length,0),clips:definition.animations.length};
   for(const variant of ['static','physics','animated']){
    const workload=makeWorkerScalabilityScene(5000,variant,layout);
    const session=await engine.openWorkerScene(workload.document,{assets:comparisonAssets,moduleURL:new URL('https://lab.invalid/worker-scene-fixture.js'),interpolatePhysics:true,morph:true,interpolatePoses:variant==='animated',remoteAudio:true});
    try{await session.step();assert.equal(session.client.targets.length,5000);assert.ok(session.submitted>0);assert.ok(session.snapshotBytes>0);}
    finally{await session.close();}
    assert.equal(r.world.actants.size,baselineOwners);assert.deepEqual(errors,[]);
   }
   const bad=openTestWorker();threads.push(bad.worker);
   try{
    const invalid=makeWorkerNativeRetirementScene(true);delete invalid.entities[invalid.root].components.light;
    await bad.client.request('init',{scene:invalid,moduleURL:new URL('../editor/audits/worker-scene-fixture.js',import.meta.url).href,startPaused:true,options:{models:[['robot',getGLBSimulationDefinition(model,{morph:true})]],renderAssets:[['box','mesh'],['mat','material']]}});
    await assert.rejects(bad.client.step(),/partial native model removed|native models/);
   }finally{bad.client.dispose();}

  }finally{bridge.client.dispose();model.destroy();assert.equal(r.skinning.meshes.size,0);assert.equal(r.skinning.assets.size,0);}

 }finally{await engine.audio.dispose();r.resources.dispose();await Promise.all(threads.map(worker=>worker.terminate()));globalThis.Worker=oldWorker;if(oldLocation)Object.defineProperty(globalThis,'location',oldLocation);else delete globalThis.location;}
});

test('simulation Worker streams actual HTTP GLB and procedural cells with shared GPU retirement',async()=>{
 const {openTestWorker}=await import('./fixtures/simulation-worker-node.js'),{BrowserWorkerAdapter}=await import('./helpers/browser-worker.js');
 const {WorkerSceneSession}=await import('../src/core/worker-scene-session.js'),{Clock}=await import('../src/core/clock.js'),{AudioSystem}=await import('../src/audio/audio.js');
 const {xactoraengine}=await import('../src/engine.js'),{StaticAssetStreaming}=await import('../src/streaming/static-assets.js'),{VisualStreaming}=await import('../src/streaming/visual.js');
 const {auditWorkerStreaming}=await import('../editor/audits/worker-scene-audit.js'),{makeWorkerStreamingScene}=await import('../editor/audits/worker-scene-fixture.js');
 const {readFile}=await import('node:fs/promises'),{createServer}=await import('node:http');
 const bytes=await readFile(new URL('../editor/audits/assets/static-world.glb',import.meta.url));let cancelled=0,completed=0,detached=0;
 const server=createServer((req,res)=>{res.writeHead(200,{'Content-Type':'model/gltf-binary','Content-Length':bytes.length,'Cache-Control':'no-store'});if(req.url.includes('auditSlow=1')){res.write(bytes.subarray(0,4096));const timer=setTimeout(()=>res.end(bytes.subarray(4096)),1500);res.once('close',()=>{clearTimeout(timer);if(!res.writableFinished)cancelled++;});}else{res.end(bytes);completed++;}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const oldWorker=globalThis.Worker,oldLocation=Object.getOwnPropertyDescriptor(globalThis,'location'),threads=[],errors=[];
 Object.defineProperty(globalThis,'location',{configurable:true,value:new URL('https://lab.invalid/')});
 globalThis.Worker=class{constructor(url){if(url.pathname.endsWith('/chunk-worker.js')){const worker=new BrowserWorkerAdapter(url),post=worker.postMessage.bind(worker);worker.postMessage=(message,transfer=[])=>{post(message,transfer);for(const b of transfer){assert.equal(b.byteLength,0);detached++;}};return worker;}const bridge=openTestWorker();threads.push(bridge.worker);const proxy=bridge.client.worker,post=proxy.postMessage;proxy.postMessage=(message,transfer)=>{if(message.moduleURL)message={...message,moduleURL:new URL('../editor/audits/worker-scene-fixture.js',import.meta.url).href};post(message,transfer);};return proxy;}};
 const {r}=renderer();r.stats={};r.width=640;r.renderSerial=0;r.canvas={clientWidth:640,clientHeight:480,width:640,height:480};r.pixelRatio=1;r.resolutionScale=1;r.resourcePolicy=new ResourcePolicy(r.resources,4);
 r.device.queue.writeBuffer=(b,o,data,start=0,count)=>{const unit=data.BYTES_PER_ELEMENT??1,n=count??(data.byteLength/unit-start);assert.ok(!b.destroyed&&o+n*unit<=b.size);};
 let heldBuffers=0;r.device.queue.onSubmittedWorkDone=()=>{const pending=[...r.resources.live].filter(([,info])=>info.retiring).map(([b])=>b);return new Promise(resolve=>setTimeout(resolve,3)).then(()=>{for(const b of pending)if(r.resources.live.has(b)){assert.ok(!b.destroyed);heldBuffers++;}});};
 const engine={renderer:r,world:r.world,device:r.device,clock:new Clock(),audio:new AudioSystem(r.world),quality:{report:()=>({active:false,effectiveScale:1}),render(){if(r.revision!==r.world.revision)r.rebuild();r.updateInstances();r.renderSerial++;}},frameCount:0,canSubmitFrame:()=>true,trackFrameSubmission(){},onError:e=>errors.push(e),createActant:name=>r.world.createActant(name),loadGLB(input,options){return loadGLB(this,input,options);},updateStreaming:xactoraengine.prototype.updateStreaming};
 engine.visualStreaming=new VisualStreaming(r,r.world);engine.staticStreaming=new StaticAssetStreaming(r,r.world,engine.visualStreaming);engine.visualStreaming.staticAssets=engine.staticStreaming;
 engine.openWorkerScene=(doc,o)=>WorkerSceneSession.open(engine,doc,o);
 const url=new URL(`http://127.0.0.1:${server.address().port}/static-world.glb`),baseline=r.resources.bytes;
 try{
  const result=await auditWorkerStreaming(engine,makeWorkerStreamingScene(),new URL('https://lab.invalid/worker-scene-fixture.js'),url);
  assert.equal(result.passed,true);assert.equal(result.fileBytes,bytes.length);assert.equal(cancelled,1);assert.equal(completed,1);assert.ok(detached>=2);assert.ok(heldBuffers>=2);assert.equal(result.far.cellGPUBytes,0);for(const sample of [result.near,result.far,result.returned]){assert.equal(sample.gpuMemory.trackedBytes,sample.trackedGPUBytes);assert.equal(sample.gpuMemory.byResource.reduce((n,g)=>n+g.bytes,0),sample.trackedGPUBytes);assert.equal(sample.gpuMemory.retiringBytes,0);}assert.equal(result.memoryAfter.trackedBytes,baseline);assert.equal(r.batches.size,0);assert.equal(r.resources.bytes,baseline);assert.deepEqual(errors,[]);
  console.log('Worker HTTP GLB streaming (actual workers, simulated GPU)',JSON.stringify({...result,cancelledHTTP:cancelled,completedHTTP:completed,detachedInputs:detached,heldBuffers}));
  // The same real file also goes through the immutable package resource codec,
  // including a linked authored material (no flattened mesh alias is allocated).
  const {ProjectResources}=await import('../src/assets/project-resources.js'),{readAssetBytes}=await import('../src/assets/asset-input.js');
  const fixture=makeWorkerStreamingScene(),id='asset-00000000-0000-0000-0000-000000000118',mat='asset-00000000-0000-0000-0000-000000000119';fixture.document.nodes[0].model.asset=id;
  const materialBytes=new TextEncoder().encode(JSON.stringify({version:1,baseColor:[.7,.7,.7,1],roughness:.65,metallic:0}));
  const project=new ProjectResources(engine,new Map(),async key=>key===id?{path:'static-world.glb',bytes:await readAssetBytes(url,{maxBytes:1048576,label:'fixture GLB'})}:{path:'linked.mat',bytes:materialBytes},async()=>[{index:0,primitives:[{material:mat}]}],{streamNativeModels:true});
  let packagedSession;
  try{
   await project.prepare(fixture.document);const template=project.assets.get(id);assert.equal(template.streaming.primitives,1);assert.equal(template.materials[0],project.assets.get(mat));assert.equal(r.meshes.size,0);assert.equal(project.assets.has(id+':mesh:0'),false);
   packagedSession=await engine.openWorkerScene(fixture.scene,{assets:project.assets,moduleURL:new URL('https://lab.invalid/worker-scene-fixture.js'),prefabs:[[fixture.id,fixture.document]]});
   for(let i=0;i<4;i++)await packagedSession.step();assert.ok(engine.staticStreaming.resident.size>0);assert.ok([...engine.staticStreaming.resident.keys()].every(p=>[...p.users.keys()].every(owner=>owner.config.material===project.assets.get(mat))));
   await packagedSession.close();packagedSession=null;
   assert.equal(engine.staticStreaming.bytes,0);assert.equal(engine.staticStreaming.sources.size,1);
   const flat={version:1,nodes:[{components:[{type:'render',data:{mesh:id+':mesh:0',material:mat}}]}]};
   await assert.rejects(project.prepare(flat),/Streamed GLB cannot also resolve flattened/);assert.equal(project.assets.get(id),template);
  }finally{await packagedSession?.close();project.dispose();}
  assert.equal(completed,2);assert.equal(engine.staticStreaming.sourceBytes,0);assert.equal(r.resources.bytes,baseline);assert.deepEqual(errors,[]);

 }finally{engine.visualStreaming.disable();engine.staticStreaming.close();await Promise.all(threads.map(w=>w.terminate()));server.closeAllConnections();await new Promise(resolve=>server.close(resolve));if(oldWorker===undefined)delete globalThis.Worker;else globalThis.Worker=oldWorker;if(oldLocation)Object.defineProperty(globalThis,'location',oldLocation);else delete globalThis.location;}
});

test('instance dirty tracking skips static rows and coalesces only adjacent modified rows',()=>{
    const {r}=renderer(),mesh=r.createMesh(boxGeometry()),material=r.createMaterial(),other=r.createMaterial(),items=[];
    const parent=r.world.createActant();r.stats={};
    for(let i=0;i<1000;i++){const e=r.world.createActant();e.transform.setPosition(i,0,0);e.addComponent('render',{mesh,material});items.push(e);}
    parent.addChild(items[0]);parent.addChild(items[1]);
    const writes=[];r.device.queue.writeBuffer=(b,offset,data,start=0,count)=>writes.push({b,offset,bytes:(count??data.length-start)*(data.BYTES_PER_ELEMENT??1)});
    r.rebuild();r.updateInstances();assert.equal(r.stats.instanceChecks,1000);assert.equal(r.stats.instanceUploadBytes,112000);
    const batch=[...r.batches.values()][0];writes.length=0;r.updateInstances();assert.equal(r.stats.instanceChecks,0);assert.equal(writes.length,0);
    parent.transform.setPosition(4,0,0);items[8].transform.setPosition(88,0,0);items[8].transform.setPosition(89,0,0);
    r.updateInstances();assert.equal(r.stats.instanceChecks,3);assert.equal(r.stats.instanceUpdates,3);assert.equal(r.stats.instanceUploadBytes,336);
    assert.deepEqual(writes.filter(w=>w.b===batch.instances).map(w=>[w.offset,w.bytes]),[[0,224],[896,112]]);
    assert.equal(batch.data[12],4);assert.equal(batch.data[28+12],5);assert.equal(batch.data[8*28+12],89);
    items[8].setEnabled(false);r.rebuild();r.updateInstances();assert.equal(r.instanceSlots.has(items[8].transform),false);
    items[8].transform.setPosition(99,0,0);items[8].setEnabled(true);items[8].updateComponent('render',{material:other});r.rebuild();r.updateInstances();
    const slot=r.instanceSlots.get(items[8].transform);assert.equal(slot.b.material,other);assert.equal(slot.b.data[slot.i*28+12],99);
    items[8].transform.setPosition(100,0,0);r.updateInstances();assert.equal(r.stats.instanceChecks,1);assert.equal(slot.b.data[slot.i*28+12],100);
    items[8].destroy();r.rebuild();r.updateInstances();assert.equal(r.instanceSlots.has(items[8].transform),false);
    r.updateInstances();assert.equal(r.stats.instanceChecks,0);
});

test('dirty instances follow interpolated descendants and restore authoritative matrix after presentation',async()=>{
    const {Physics}=await import('../src/physics/physics.js'),{PhysicsPresentation}=await import('../src/core/physics-presentation.js');
    const {r}=renderer(),mesh=r.createMesh(boxGeometry()),material=r.createMaterial(),parent=r.world.createActant(),child=r.world.createActant();
    parent.addComponent('rigidbody',{type:'dynamic'});parent.addChild(child);child.addComponent('render',{mesh,material});r.stats={};
    r.device.queue.writeBuffer=()=>{};r.rebuild();r.updateInstances();
    const p=new Physics(r.world),presentation=new PhysicsPresentation(r.world),b=[...r.batches.values()][0];
    presentation.capture(p,1);parent.transform.setPosition(4,0,0);presentation.complete();r.updateInstances();assert.equal(b.data[12],4);
    presentation.begin(.25,1);r.updateInstances();assert.equal(b.data[12],1);assert.equal(r.stats.instanceChecks,1);presentation.end();
    r.updateInstances();assert.equal(b.data[12],4);assert.equal(r.stats.instanceChecks,1);
    r.updateInstances();assert.equal(r.stats.instanceChecks,0);
    presentation.begin(.75,1);r.updateInstances();assert.equal(b.data[12],3);presentation.end();r.updateInstances();assert.equal(b.data[12],4);
});

for(const originalPath of [null,...(process.env.XACTORA_KRAMPUS_GLB?[process.env.XACTORA_KRAMPUS_GLB]:[])])test(`project GLB disk BC7 cycle (${originalPath?'Krampus original':'fixture'}): first encode, fresh owner/cache read, explicit reimport, exact cleanup (GPU double)`,async t=>{
 const {mkdtemp,readFile,readdir,rm,open,stat}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path'),{EditorProjects}=await import('../tools/editor-projects.js'),{ProjectResources}=await import('../src/assets/project-resources.js'),{serializeScene}=await import('../src/core/scene.js'),{parseGLB,rasterDimensions}=await import('../src/assets/glb.js');
 const {readTextureBytes}=await import('../src/assets/texture-transfer.js'),{openKTXWriter}=await import('../editor/projects.js'),{createReadStream}=await import('node:fs'),{BC7_BAND_BYTES}=await import('../src/gpu/bc7.js');
 const dir=await mkdtemp(join(tmpdir(),'xe-bc7-cycle-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 // Same actual GLB fixture, replace its tiny embedded image with an aligned PNG.
 let glb;if(originalPath)glb=await readFile(originalPath);else{
 const fixture=parseGLB(await readFile(new URL('../editor/audits/assets/material-emissive.glb',import.meta.url)));
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAFUlEQVR4nGNsaGj4z4AHMOGTHD4KAJViAo+06wciAAAAAElFTkSuQmCC','base64');
 const view=fixture.json.bufferViews[fixture.json.images[0].bufferView],raw=Buffer.concat([Buffer.from(fixture.bin),png,Buffer.alloc((4-png.length%4)%4)]);view.byteOffset=fixture.bin.length;view.byteLength=png.length;fixture.json.buffers[0].byteLength=raw.length;
 const j=Buffer.from(JSON.stringify(fixture.json)),json=Buffer.concat([j,Buffer.alloc((4-j.length%4)%4,32)]),glbSize=28+json.length+raw.length;glb=Buffer.alloc(glbSize);glb.writeUInt32LE(0x46546c67,0);glb.writeUInt32LE(2,4);glb.writeUInt32LE(glb.length,8);glb.writeUInt32LE(json.length,12);glb.writeUInt32LE(0x4e4f534a,16);json.copy(glb,20);glb.writeUInt32LE(raw.length,20+json.length);glb.writeUInt32LE(0x004e4942,24+json.length);raw.copy(glb,28+json.length);}
 const n=originalPath?3:1,dimension=originalPath?4096:8,mips=originalPath?13:4;
 let service=new EditorProjects(dir),world=new World(),root=world.createActant('Main'),project=await service.run('create',{base:dir,name:'BC7Cycle',document:{...serializeScene(root,{format:'entities'}),assets:[]}});
 const request=(op,data={},upload)=>service.run(op,{project:project.path,...data},upload),binary=bytes=>({headers:{'content-length':String(bytes.length)},complete:true,async *[Symbol.asyncIterator](){yield Buffer.from(bytes);}});
 const imported=await request('assetImport',{name:'Model.glb'},binary(glb)),items=await request('assets',{folder:imported.folder}),textures=items.filter(i=>i.icon==='image'),mat=items.find(i=>i.id.endsWith('.mat')),manifest=await readFile(join(project.path,project.info.file));assert.equal(textures.length,n);assert.ok(mat);
 assert.equal((await request('assetImportTarget',{name:'Model.glb'})).id,imported.id);assert.equal((await request('assetImportTarget',{folder:'Model',name:'Model.glb'})).id,imported.id);
 let decodes=0,dispatches=0,writes=0,hits=0,rangeCalls=0,rangeMax=0,uploadedRangeBytes=0,writeMax=0,writeCalls=0,payloadReads=0;
 const expectedDispatches=Array.from({length:mips},(_,i)=>Math.max(1,dimension>>i)).reduce((n,w)=>n+Math.ceil(Math.ceil(w/4)/Math.max(1,Math.floor(BC7_BAND_BYTES/(Math.ceil(w/4)*16)))),0);
 const prevBitmap=globalThis.createImageBitmap,prevCanvas=globalThis.OffscreenCanvas,prevMap=globalThis.GPUMapMode;
 globalThis.createImageBitmap=async blob=>{decodes++;return {...rasterDimensions(new Uint8Array(await blob.arrayBuffer()),blob.type),close(){}};};globalThis.OffscreenCanvas=class{constructor(width,height){this.width=width;this.height=height;}getContext(){return {drawImage(){},getImageData:()=>({data:new Uint8ClampedArray(this.width*this.height*4)})};}};globalThis.GPUMapMode={READ:1};
 t.after(()=>{globalThis.createImageBitmap=prevBitmap;globalThis.OffscreenCanvas=prevCanvas;globalThis.GPUMapMode=prevMap;});
 const openResources=(force=false)=>{
  const uploads=new Map();
  const {r}=renderer();r.vertexVariants=new Map();r.stats={};r.resourcePolicy=new ResourcePolicy(r.resources,4);r.textureManager.budgetBytes=r.resourcePolicy.plan.textureBudget;GPUTextureUsage.RENDER_ATTACHMENT=8;GPUBufferUsage.MAP_READ=128;const d=r.device;d.features.add('texture-compression-bc');d.limits.maxComputeWorkgroupsPerDimension=65535;d.limits.maxStorageBufferBindingSize=134217728;d.limits.maxBufferSize=268435456;d.queue.writeTexture=(target,bytes,layout,size)=>{if(target.texture.format.startsWith('bc7-')){assert.ok(bytes.byteLength<=1048576);assert.equal(bytes.byteLength,layout.bytesPerRow*size[1]/4);assert.equal((target.origin?.[1]??0)%4,0);uploadedRangeBytes+=bytes.byteLength;const key=target.texture,mip=target.mipLevel??0,row=layout.bytesPerRow,offset=(target.origin?.[1]??0)/4*row;
   if(!uploads.has(key))uploads.set(key,new Map());const levels=uploads.get(key),data=levels.get(mip)??new Uint8Array(row*Math.ceil(Math.max(1,key.height>>mip)/4));assert.ok(offset+bytes.byteLength<=data.length);data.set(bytes,offset);levels.set(mip,data);}};d.queue.writeBuffer=(b,offset,data,start=0,length)=>{const bytes=length===undefined?data.byteLength:(data.BYTES_PER_ELEMENT??1)*length;assert.ok(offset+bytes<=b.size);};d.queue.onSubmittedWorkDone=async()=>{};d.queue.submit=()=>{};const buffer=d.createBuffer;d.createBuffer=desc=>{const b=buffer(desc);b.mapAsync=async()=>{};b.getMappedRange=()=>{const data=new Uint8Array(b.size);for(let i=0;i<data.length;i+=16)data[i]=64;return data.buffer;};b.unmap=()=>{};return b;};
  const pipeline={getBindGroupLayout:()=>({})};d.createRenderPipeline=()=>pipeline;d.createComputePipelineAsync=async()=>pipeline;d.createCommandEncoder=()=>{const pass={setPipeline(){},setBindGroup(){},draw(){},dispatchWorkgroups(){dispatches++;},end(){}};return {beginRenderPass:()=>pass,beginComputePass:()=>pass,copyBufferToBuffer(){},copyTextureToTexture(src,dst,size){assert.equal(size[0],src.texture.width);assert.ok(size[1]<=src.texture.height);assert.ok((dst.origin?.[1]??0)+size[1]<=dst.texture.height);},copyBufferToTexture(src,dst,size){const row=size[0]/4*16,rows=size[1]/4;assert.equal(src.bytesPerRow,rows===1?undefined:row);assert.ok(rows===1||row%256===0);const data=new Uint8Array(src.buffer.getMappedRange()).subarray(0,row*rows);d.queue.writeTexture(dst,data,{bytesPerRow:row},size);},finish:()=>({})};};r.lodJobs={generate:async()=>[]};
  const engine={world:r.world,root:r.world.root,renderer:r,clock:{fps:60},createActant:n=>r.world.createActant(n),loadGLB(input,options){return loadGLB(this,input,options);}};
  const make=(force=false)=>new ProjectResources(engine,new Map(),async(id,maxBytes)=>{const f=await request('assetRead',{id,binary:true,maxBytes:Number.isFinite(maxBytes)?maxBytes:undefined});return {...f,reimport:force};},id=>request('modelLinks',{id}),{textureCache:(id,slot)=>({positionalWrites:true,readRange:async(key,signal,{maxBytes,verification,scratch,...range})=>{const f=await request('textureCacheRead',{id,slot,key,maxBytes,range,binary:true});if(range.offset===0&&!range.version&&!verification&&f.bytes)hits++;if(f.bytes){if(range.version)payloadReads++;rangeCalls++;rangeMax=Math.max(rangeMax,f.bytes.byteLength);assert.ok(f.bytes.byteLength<=1048576);if(scratch){f.bytes=await readTextureBytes(new Blob([f.bytes]).stream(),scratch,range.length);f.scratchReused=true;}}return f.bytes?f:null;},openWriter:async(key,signal,size)=>{
    const staging=await mkdtemp(join(dir,'writer-')),path=join(staging,'data.ktx2'),file=await open(path,'wx');
    return openKTXWriter({createWritable:async()=>({async write(value){const bytes=value.data??value;writeCalls++;writeMax=Math.max(writeMax,bytes.byteLength);assert.ok(bytes.byteLength<=BC7_BAND_BYTES);if(value.type==='write'){for(let n=0;n<bytes.byteLength;){const {bytesWritten}=await file.write(bytes,n,bytes.byteLength-n,value.position+n);assert.ok(bytesWritten>0);n+=bytesWritten;}}else await file.writeFile(bytes);},close:()=>file.close(),abort:()=>file.close()}),getFile:async()=>({size:(await stat(path)).size})},signal,size,async result=>{
        writes++;const upload=createReadStream(path,{highWaterMark:65536});upload.headers={'content-length':String(result.size)};upload.complete=true;return request('textureCacheWrite',{id,slot,key},upload);
    },()=>rm(staging,{recursive:true,force:true}));
  }})});
  return {r,baseline:r.resources.bytes,resources:make(force),make,uploads};
 };
 const handles=resources=>[...new Set(Object.values(resources.loaded.get(mat.assetId).textures))];
 const first=openResources(),loaded=await first.resources.load(imported.id,{forScene:true}),initialHandles=handles(first.resources);assert.ok(loaded.model.meshes.length);if(originalPath){const m=loaded.model.meshes[0];assert.equal(m.vertexCount,530808);assert.equal(m.vertexStride,24);assert.equal(m.vertex.size,12739392);assert.equal(m.index.size,9600000);}assert.equal(initialHandles.length,n);assert.ok(initialHandles.every(h=>h.width===dimension&&h.height===dimension&&h.baseMip===0&&h.compressionCacheHit===false));assert.equal(decodes,n);assert.equal(dispatches,n*expectedDispatches);assert.equal(writes,n);assert.equal(first.r.textureManager.report().sourceBytes,8);assert.equal(first.r.textureManager.report().diskSources,n);assert.ok(writeMax<=131072);assert.ok(writeCalls>=n*(expectedDispatches+1));assert.equal(payloadReads,0);assert.equal(first.r.textureManager.report().diskSourceBytes,n*(originalPath?22370096:336));assert.ok(initialHandles.every(h=>h.source.disk&&h.source.levels.every(l=>!l.data)));
 const files=await Promise.all(textures.map(async tex=>{const dir=join(project.path,'assets','.xactora-textures',tex.assetId),entries=await readdir(dir);assert.equal(entries.length,1);const file=join(dir,entries[0]),bytes=await readFile(file);assert.ok(bytes.length>100);return {dir,entries,file,bytes};}));
 const {parseKTX2}=await import('../src/gpu/textures.js');
 for(const h of initialHandles){const expected=parseKTX2(files.find(f=>f.file.endsWith(h.compressionRecipe+'.ktx2'))?.bytes??files[0].bytes);for(let i=0;i<expected.levels.length;i++)assert.deepEqual(first.uploads.get(h.texture).get(i),new Uint8Array(expected.levels[i].data));}
 const firstInventory=first.r.resources.inventory();assert.equal(firstInventory.categories.compressionTemporary,0);assert.equal(firstInventory.categories.compressedTextures,originalPath?67108944:112);first.resources.dispose();assert.equal(first.r.resources.bytes,first.baseline);
 service=new EditorProjects(dir);project=await service.run('open',{path:project.path});const fresh=openResources();await fresh.resources.load(imported.id,{forScene:true});const cached=handles(fresh.resources);assert.ok(cached.every(h=>h.compressionCacheHit));assert.equal(decodes,n);assert.equal(dispatches,n*expectedDispatches);assert.equal(writes,n);assert.equal(hits,n);assert.ok(payloadReads>0);assert.equal(fresh.r.textureManager.report().sourceBytes,8);assert.equal(fresh.r.textureManager.report().diskSources,n);assert.ok(cached.every(h=>h.source.levels.every(l=>!l.data)));assert.equal(fresh.r.textureManager.report().diskPendingBytes,0);
 const replacement=fresh.make(true);await replacement.load(imported.id,{forScene:true});const newHandles=handles(replacement);assert.deepEqual(newHandles,cached);assert.equal(decodes,2*n);assert.equal(dispatches,2*n*expectedDispatches);assert.equal(writes,2*n);assert.ok(newHandles.every(h=>h.compressionCacheHit===false));assert.equal(fresh.r.textureManager.report().sourceBytes,8);assert.equal(fresh.r.textureManager.report().diskPendingBytes,0);
 const replaced=await request('assetImport',{name:'Model.glb',replace:true},binary(glb));assert.equal(replaced.id,imported.id);assert.equal(replaced.reimported,true);assert.equal((await request('assets',{folder:'Model'})).length,items.length);assert.deepEqual(await readFile(join(project.path,project.info.file)),manifest);assert.deepEqual(await readFile(join(project.path,'assets',imported.path)),glb);for(const f of files){assert.deepEqual(await readdir(f.dir),f.entries);assert.deepEqual(await readFile(f.file),f.bytes);}
 fresh.resources.dispose();assert.ok(newHandles.every(h=>fresh.r.textureManager.handles.has(h)));replacement.dispose();const inventory=fresh.r.resources.inventory();assert.equal(inventory.trackedBytes,fresh.baseline);assert.equal(inventory.categories.compressionTemporary,0);assert.equal(inventory.categories.compressedTextures,0);assert.equal(fresh.r.resourcePolicy.pendingDecodedBytes,0);assert.equal(fresh.r.resourcePolicy.pendingImportBytes,0);
 console.log('Disk BC7 cycle JSON '+JSON.stringify({original:!!originalPath,decodes,dispatches,writes,hits,rangeCalls,rangeMax,payloadReads,uploadedRangeBytes,writeMax,writeCalls,firstInventory,finalInventory:inventory}));
});

test('packed instance uploads invalidate only the affected LOD result',()=>{
 const {r}=renderer(),mesh=r.createMesh(sphereGeometry()),material=r.createMaterial(),otherMaterial=r.createMaterial();r.stats={};
 const a=r.world.createActant(),b=r.world.createActant();a.addComponent('render',{mesh,material});b.addComponent('render',{mesh,material:otherMaterial});r.rebuild();r.updateInstances();
 const x=[...r.batches.values()].find(batch=>batch.material===material),y=[...r.batches.values()].find(batch=>batch.material===otherMaterial);x.lod={cacheFrame:12};y.lod={cacheFrame:12};
 r.updateInstances();assert.equal(x.lod.cacheFrame,12);assert.equal(y.lod.cacheFrame,12);
 a.transform.setPosition(1,0,0);r.updateInstances();assert.equal(r.stats.instanceUploadBytes,112);assert.equal(x.lod.cacheFrame,-1);assert.equal(y.lod.cacheFrame,12);
 delete x.lod;delete y.lod;
});

test('project WGLM persists native source GUIDs, reloads charts, exports exact sidecar and rejects stale source',async t=>{
 const {bytes,bakedLightmaps}=await importedBakeFixture(),{encodeGLBLightmapPackage}=await import('../src/assets/glb-lightmap-package.js');
 const {mkdtemp,readFile,writeFile,rm}=await import('node:fs/promises'),{join}=await import('node:path'),{tmpdir}=await import('node:os');
 const {EditorProjects}=await import('../tools/editor-projects.js'),{ProjectResources}=await import('../editor/project-resources.js'),{SceneSession}=await import('../editor/session.js');
 const {referencedAssets}=await import('../src/core/scene-references.js'),{validateWorkerGameScene}=await import('../src/core/scene.js');
 const {writeLightmapChart}=await import('../src/renderer/material-policy.js');
 const folder=await mkdtemp(join(tmpdir(),'xe-project-bake-'));t.after(()=>rm(folder,{recursive:true,force:true}));
 const make=()=>{const {r}=renderer();r.resourcePolicy=new ResourcePolicy(r.resources,4);const engine={world:r.world,root:r.world.root,renderer:r,createActant:n=>r.world.createActant(n),loadGLB(input,options){return loadGLB(this,input,options);}};return {r,engine,base:r.resources.bytes};};
 const first=make(),draft=new SceneSession(first.engine,new Map());draft.add(draft.root,'Camera',[{type:'camera',data:{enabled:true}}]);
 const service=new EditorProjects(folder),p=await service.run('create',{base:folder,name:'Baked',document:draft.document()}),call=(op,data={})=>service.run(op,{project:p.path,...data});
 const glb=await call('assetImport',{name:'Transport.glb',base64:Buffer.from(bytes).toString('base64')}),encoded=Buffer.from(await encodeGLBLightmapPackage(bakedLightmaps));
 await assert.rejects(call('assetImport',{name:'Bad.wglm',base64:'AA=='}),/WGLM/);
 const wglm=await call('assetImport',{name:'Transport.wglm',base64:encoded.toString('base64')});
 const resources=new ProjectResources(first.engine,new Map(),id=>call('assetRead',{id}));draft.assets=resources.assets;
 const item=await resources.load(wglm.id,{forScene:true,bakeSource:glb.id});const actor=resources.place(item,draft,[8,0,0]);
 assert.deepEqual(Array.from(actor.transform.position),[0,0,0]);
 const doc=draft.document();assert.deepEqual(doc.entities[actor.guid].model,{asset:wglm.id,bakeSource:glb.id});assert.deepEqual([...referencedAssets(doc)],[wglm.id,glb.id]);
 await call('sceneSave',{name:p.scene,document:doc});const saved=JSON.parse(await readFile(join(p.path,'scenes',p.scene),'utf8'));
 assert.ok(saved.assets.some(x=>x.id===wglm.id)&&saved.assets.some(x=>x.id===glb.id));
 const second=make(),reloaded=new ProjectResources(second.engine,new Map(),id=>call('assetRead',{id})),session=new SceneSession(second.engine,reloaded.assets);
 await reloaded.prepare(saved);session.replace(saved);assert.deepEqual(session.document().entities[actor.guid].model,doc.entities[actor.guid].model);
 const receivers=[...second.r.world.query('render')].filter(c=>c.lightmapChart);assert.equal(receivers.length,2);
 assert.ok(receivers.every(c=>writeLightmapChart(c,c.actant.transform.update(),new Float32Array(4),0)));
 const logical=structuredClone(saved);delete logical.assets;assert.doesNotThrow(()=>validateWorkerGameScene(second.engine,logical,reloaded.assets));
 const exported=await call('gameExport',{name:'Build',startScene:p.scene,scenes:[p.scene]});
 const manifest=JSON.parse(await readFile(join(exported.path,'game.json'),'utf8'));
 assert.deepEqual(await readFile(join(exported.path,'assets',manifest.assets[wglm.id])),encoded);
 assert.deepEqual(await readFile(join(exported.path,'assets',manifest.assets[glb.id])),Buffer.from(bytes));
 const third=make(),packaged=new ProjectResources(third.engine,new Map(),async id=>({path:manifest.assets[id],bytes:await readFile(join(exported.path,'assets',manifest.assets[id]))})),packagedSession=new SceneSession(third.engine,packaged.assets);
 const shipped=JSON.parse(await readFile(join(exported.path,'scenes',p.scene),'utf8'));await packaged.prepare(shipped);packagedSession.replace(shipped);assert.equal([...third.r.world.query('render')].filter(c=>c.lightmapChart).length,2);
 // Execute the shipped Worker and the real Main projection, not a parallel scene codec.
 packagedSession.root.destroy();delete shipped.assets;
 const {createWorkerScenePresentation}=await import('../src/core/scene.js'),{openTestWorker}=await import('./fixtures/simulation-worker-node.js'),{pathToFileURL}=await import('node:url');
 const projection=createWorkerScenePresentation(third.r,shipped,{assets:packaged.assets}),{client,worker}=openTestWorker(pathToFileURL(join(exported.path,'src/core/simulation-worker-runtime.js')).href);
 try{
  const ready=await client.request('init',{scene:projection.simulationDocument,startPaused:true,options:projection.simulationOptions});projection.bindTargets(ready.targets,ready.poses,ready.morphs);
  await client.step();projection.apply(await client.snapshot());const charts=[...third.r.world.query('render')].filter(c=>c.lightmapChart);
  assert.equal(charts.length,2);assert.ok(charts.every(c=>writeLightmapChart(c,c.actant.transform.update(),new Float32Array(4),0)));
 }finally{await client.close();await worker.terminate();projection.dispose({gpuIdle:true});}

 await writeFile(join(p.path,'assets',glb.path),Buffer.concat([Buffer.from(bytes),Buffer.from([0])]));
 await assert.rejects(call('gameExport',{name:'Stale',startScene:p.scene,scenes:[p.scene]}),/stale GLB lightmap/);
 for(const [f,s,res] of [[first,draft,resources],[second,session,reloaded],[third,packagedSession,packaged]]){s.root.destroy();res.dispose();assert.equal(f.r.resources.bytes,f.base);}
});

test('async mesh publication rolls back all buffers when GPU validation rejects the index upload',async()=>{
 const {CooperativeWork}=await import('../src/core/cooperative-work.js'),{r}=renderer(),baseline=r.resources.bytes,stack=[];
 const original=r.device.queue.writeBuffer;let rejected=0,fences=0;
 r.device.pushErrorScope=kind=>stack.push({kind,error:null});r.device.popErrorScope=()=>Promise.resolve(stack.pop().error);
 r.device.queue.writeBuffer=(b,...args)=>{original(b,...args);if(b.label==='mesh indices'){stack.at(-1).error={message:'index upload rejected'};rejected++;}};
 r.device.queue.onSubmittedWorkDone=async()=>{assert.equal(stack.length,0);fences++;};
 await assert.rejects(r.createMeshAsync(uvGeometry(),{},new CooperativeWork({renderer:r})),/index upload rejected/);
 assert.equal(rejected,1);assert.ok(fences>=1);assert.equal(r.meshes.size,0);assert.equal(r.resources.bytes,baseline);assert.equal(stack.length,0);
});
