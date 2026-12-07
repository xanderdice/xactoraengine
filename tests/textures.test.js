import test from 'node:test';import assert from 'node:assert/strict';
import {textureFormat,levelBytes,rgbaMipChain,parseKTX2,basisTarget,transcodeBasis,TextureManager} from '../src/gpu/textures.js';
import {Resources} from '../src/gpu/resources.js';
function fixture(vk=134,w=8,h=8){const f=textureFormat(vk),n=levelBytes(f,w,h),b=new Uint8Array(128+n);b.set([0xab,0x4b,0x54,0x58,0x20,0x32,0x30,0xbb,0x0d,0x0a,0x1a,0x0a]);const v=new DataView(b.buffer);for(const [o,x] of [[12,vk],[16,1],[20,w],[24,h],[36,1],[40,1]])v.setUint32(o,x,true);for(const [o,x] of [[80,128],[88,n],[96,n]])v.setBigUint64(o,BigInt(x),true);return b;}
function mock(features=[]){globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2};const writes=[],descriptors=[],changes=[];const device={features:new Set(features),limits:{maxTextureDimension2D:4096},createTexture(d){descriptors.push(d);return {width:d.size[0],height:d.size[1],createView(){return this;},destroy(){this.destroyed=true;}};},queue:{writeTexture(...a){writes.push(a);}}};const resources=new Resources(device);return {tm:new TextureManager(device,resources,h=>changes.push(h)),resources,writes,descriptors,changes};}
test('mips use linear light for sRGB, retain alpha and include odd edges',()=>{const a=rgbaMipChain(3,1,Uint8Array.from([0,0,0,255,255,255,255,255,255,255,255,255]));assert.equal(a.levels.length,2);assert.equal(a.levels[1].data[0],213);assert.equal(a.levels[1].data[3],255);});
test('normal map mips are renormalized',()=>{const a=rgbaMipChain(2,1,Uint8Array.from([255,128,128,255,128,255,128,255]),{normal:true,colorSpace:'linear'});assert.ok(Math.abs(a.levels[1].data[0]-218)<=1);assert.ok(Math.abs(a.levels[1].data[1]-218)<=1);});
test('KTX2 native block index is parsed and malformed sizes rejected',()=>{const b=fixture();const p=parseKTX2(b);assert.equal(p.format.name,'bc1-rgba-unorm-srgb');assert.equal(p.levels[0].data.length,32);assert.throws(()=>parseKTX2(b.slice(0,-1)),/truncado/);new DataView(b.buffer).setBigUint64(96,1n,true);assert.throws(()=>parseKTX2(b),/incorrecto/);});
test('format math rounds compressed small mips to full blocks',()=>{assert.equal(levelBytes(textureFormat(146),1,1),16);assert.equal(levelBytes(textureFormat(166),7,7),64);assert.equal(levelBytes(textureFormat(134),8,8),32);});
test('native KTX2 blocks upload without expansion and unsupported GPU fails explicitly',async()=>{const {tm,writes}=mock(['texture-compression-bc']);const h=await tm.ktx2(fixture());assert.equal(h.bytes,32);assert.equal(writes[0][2].bytesPerRow,16);await assert.rejects(()=>mock().tm.ktx2(fixture()),/no soporta/);});
test('content deduplication and physical residency replace texture, rebind and release old memory',()=>{const {tm,resources,changes}=mock();const p=new Uint8Array(64*64*4);const h=tm.rgba(64,64,p),d=tm.rgba(64,64,p);assert.equal(h,d);const full=h.bytes,old=h.texture;tm.setMip(h,2);assert.equal(h.texture.width,16);assert.ok(h.bytes<full/15);assert.equal(old.destroyed,true);assert.equal(resources.bytes,h.bytes);assert.equal(changes.length,1);tm.setMip(h,0);assert.equal(h.bytes,full);tm.release(h);assert.equal(resources.bytes,0);});
test('budget degrades resident textures and never evicts pinned defaults',()=>{const {tm}=mock();const pinned=tm.rgba(1,1,new Uint8Array(4),{pinned:true});const a=tm.rgba(64,64,new Uint8Array(64*64*4));assert.throws(()=>tm.setBudget(400));tm.setBudget(400,{allowDownscale:true});assert.ok(tm.bytes<=400);assert.equal(pinned.baseMip,0);assert.ok(a.baseMip>0);assert.throws(()=>tm.setBudget(3,{allowDownscale:true}),/mínimo/);assert.equal(tm.budgetBytes,400);});
test('Basis target chooses supported hardware format and RGBA fallback',()=>{assert.equal(basisTarget(new Set(['texture-compression-bc'])).format,'bc7-rgba-unorm-srgb');assert.equal(basisTarget(new Set(['texture-compression-etc2']),{alpha:false}).format,'etc2-rgb8unorm-srgb');assert.equal(basisTarget(new Set()).format,'rgba8unorm-srgb');});
test('Basis adapter uses per-mip data and closes decoder (mock only)',async()=>{let closed=false,deleted=false;class File{isValid(){return true;}isETC1S(){return true;}startTranscoding(){return true;}isSRGB(){return true;}getHasAlpha(){return false;}getImageTranscodedSizeInBytes(){return 32;}transcodeImage(data,i,l,f,code){assert.equal(code,0);data.fill(7);return true;}close(){closed=true;}delete(){deleted=true;}}const p={source:new Uint8Array(1),levels:[{width:8,height:8}]};const s=await transcodeBasis(p,{initializeBasis(){},KTX2File:File},new Set(['texture-compression-etc2']));assert.equal(s.levels[0].data[0],7);assert.ok(closed&&deleted);});
test('compressed mip uploads use full physical blocks down to 1x1',()=>{const {tm,writes}=mock(['texture-compression-bc']);const f=textureFormat(134);const levels=[8,4,2,1].map(n=>({width:n,height:n,data:new Uint8Array(levelBytes(f,n,n))}));const h=tm.create({format:f,levels});assert.equal(h.bytes,56);assert.deepEqual(writes.map(x=>x[3]),[[8,8],[4,4],[4,4],[4,4]]);assert.throws(()=>tm.setMip(h,2),/alineación/);});

test('automatic residency keeps source bytes, respects manual mip and restores detail one texture at a time',()=>{
 const {tm,resources}=mock();const a=tm.rgba(512,512,new Uint8Array(512*512*4)),b=tm.rgba(256,256,new Uint8Array(256*256*4).fill(13)),fixed=tm.rgba(256,256,new Uint8Array(256*256*4),{pinned:true});
 const initial=tm.bytes,source=tm.report().sourceBytes;
 assert.equal(tm.updateStreaming(new Map([[a,20],[b,20],[fixed,0]])),true);assert.equal(a.baseMip,2);assert.equal(b.baseMip,0);
 assert.equal(tm.updateStreaming(new Map([[a,20],[b,20],[fixed,0]])),true);assert.equal(b.baseMip,1);assert.equal(fixed.baseMip,0);assert.equal(a.requestedMip,0);
 assert.equal(tm.report().sourceBytes,source);assert.equal(resources.bytes,tm.bytes);assert.ok(tm.bytes<initial);
 assert.equal(tm.updateStreaming(new Map([[a,Infinity],[b,0]])),true);assert.equal(a.baseMip,0);assert.equal(b.baseMip,1);
 tm.setMip(a,1);tm.updateStreaming(new Map([[a,Infinity],[b,Infinity]]));assert.equal(a.baseMip,1);assert.equal(b.baseMip,0);
 tm.dispose();assert.equal(resources.bytes,0);
});
test('streaming hysteresis avoids toggling and upgrades cannot exceed residency budget',()=>{
 const {tm}=mock(),a=tm.rgba(256,256,new Uint8Array(256*256*4));const full=a.bytes;
 assert.equal(tm.updateStreaming(new Map([[a,50]])),true);assert.equal(a.baseMip,1);
 assert.equal(tm.updateStreaming(new Map([[a,70]])),false);assert.equal(a.baseMip,1);
 tm.setBudget(a.bytes);assert.equal(tm.updateStreaming(new Map([[a,Infinity]])),false);
 tm.setBudget(full);assert.equal(tm.updateStreaming(new Map([[a,Infinity]])),true);assert.equal(a.baseMip,0);
});

import {Renderer} from '../src/renderer/renderer.js';
test('renderer aggregates closest shared consumer, protects masked and impostor materials and bounds sampling',()=>{
 const {tm}=mock();const a=tm.rgba(256,256,new Uint8Array(256*256*4));const m={textureStreaming:true,alphaMode:'opaque',textures:[a]};
 function batch(z,material=m){const data=new Float32Array(28);data[22]=z;data[23]=1;return {mesh:{},items:[{}],data,material,impostorEligible:0};}
 const near=batch(-2),far=batch(-100),r={textureStreamingEnabled:true,textureStreamingTime:-Infinity,textureManager:tm,materials:new Set([m]),batches:new Map([[1,near],[2,far]]),cameraF:new Float32Array(44),view:new Float32Array(16),proj:new Float32Array(16),height:600,impostors:{enabled:true}};r.view[10]=1;r.proj[5]=1;
 const update=now=>Renderer.prototype.updateTextureStreaming.call(r,now);
 assert.equal(update(0),false);assert.equal(a.baseMip,0);r.batches.delete(1);assert.equal(update(50),false);assert.equal(update(100),true);assert.equal(a.baseMip,1);
 const mask={textureStreaming:true,alphaMode:'mask',textures:[a]};r.materials.add(mask);assert.equal(update(200),true);assert.equal(a.baseMip,0);assert.equal(r.textureStreamingScan.fullDemandHandles,1);assert.equal(r.textureStreamingScan.protectedHandles,1);r.materials.delete(mask);
 far.impostorEligible=1;assert.equal(update(300),false);far.impostorEligible=0;
 far.items=Array(4097).fill({});far.data=new Float32Array(4097*28);for(let i=0;i<4097;i++){far.data[i*28+22]=-100;far.data[i*28+23]=1;}
 assert.equal(update(400),false);assert.equal(a.baseMip,0);assert.equal(r.textureStreamingScan.aborted,true);assert.equal(r.textureStreamingScan.checkedInstances,4097);
});

test('texture demand uses live skin radius even when packed transform version is unchanged',()=>{
 const {tm}=mock(),a=tm.rgba(256,256,new Uint8Array(256*256*4));const m={textureStreaming:true,alphaMode:'opaque',textures:[a]},data=new Float32Array(28);data[22]=-100;data[23]=1;
 const matrix=Float32Array.from([1,0,0,0,0,1,0,0,0,0,1,0,0,0,-100,1]);
 const mesh={skinAsset:{},radius:50},b={material:m,data,mesh,items:[{actant:{transform:{update:()=>matrix}}}]};
 const r={textureStreamingEnabled:true,textureStreamingTime:-Infinity,textureManager:tm,materials:new Set([m]),batches:new Map([[0,b]]),cameraF:new Float32Array(44),view:new Float32Array(16),proj:new Float32Array(16),height:600};r.view[10]=1;r.proj[5]=1;
 const update=now=>Renderer.prototype.updateTextureStreaming.call(r,now);
 assert.equal(update(0),false);mesh.radius=1;assert.equal(update(100),true);assert.equal(a.baseMip,1);mesh.radius=50;assert.equal(update(200),true);assert.equal(a.baseMip,0);
});
test('failed automatic upload retains old texture and accounting',()=>{
 const {tm,resources}=mock(),a=tm.rgba(256,256,new Uint8Array(256*256*4));const before=a.texture,bytes=a.bytes,write=tm.device.queue.writeTexture;tm.device.queue.writeTexture=()=>{throw Error('upload failed');};
 assert.equal(tm.updateStreaming(new Map([[a,0]])),false);assert.equal(a.texture,before);assert.equal(a.baseMip,0);assert.equal(resources.bytes,bytes);assert.equal(tm.report().streamingError,'upload failed');tm.device.queue.writeTexture=write;
 assert.equal(tm.updateStreaming(new Map([[a,0]])),true);assert.equal(tm.report().streamingError,null);assert.equal(resources.bytes,a.bytes);
});

test('import texture ownership shares handles across owners and drops CPU/GPU arrays after final release',()=>{
 const {tm,resources}=mock(),a={},b={},pixels=new Uint8Array(256*256*4).fill(37);
 const h=tm.rgba(256,256,pixels,{owner:a}),second=tm.rgba(256,256,pixels,{owner:b});assert.equal(h,second);assert.equal(tm.report().sourceBytes,349524);
 tm.releaseOwner(a);assert.equal(h.owners.size,1);assert.equal(resources.bytes,349524);assert.equal(tm.release(h),false);
 tm.releaseOwner(b);assert.equal(tm.report().sourceBytes,0);assert.equal(resources.bytes,0);assert.equal(h.source.levels.length,0);assert.equal(h.texture,null);assert.equal(tm.release(h),false);
});
test('manual textures and material consumers survive final GLB owner release',()=>{
 const {tm}=mock(),a={},pixels=new Uint8Array(16*16*4).fill(17),manual=tm.rgba(16,16,pixels),h=tm.rgba(16,16,pixels,{owner:a});assert.equal(h,manual);tm.releaseOwner(a);assert.ok(tm.handles.has(h));assert.equal(tm.release(h),true);
 const used=tm.rgba(16,16,pixels,{owner:a});tm.releaseOwner(a,x=>x===used);assert.ok(tm.handles.has(used));assert.equal(tm.release(used),true);
});
test('residency report distinguishes full source from physically resident mips',()=>{
 const {tm}=mock(),h=tm.rgba(256,256,new Uint8Array(256*256*4));tm.setMip(h,1);const r=tm.report();assert.equal(r.fullBytes,349524);assert.equal(r.residentBytes,87380);assert.deepEqual(r.residentMips,{1:1});tm.dispose();assert.equal(tm.report().sourceBytes,0);
});

import {auditGLBCrowdTextures} from '../editor/audits/glb-crowd.js';
test('imported crowd residency audit runs with streaming disabled and restores original mip requests and state',async()=>{
 const {tm}=mock(),h=tm.rgba(512,512,new Uint8Array(512*512*4)),material={textureStreaming:true,alphaMode:'opaque',textures:[h]},original=h.bytes;
 const root=()=>({enabled:true,setEnabled(v){this.enabled=v;},transform:{position:new Float32Array(3),setPosition(...v){this.position.set(v);}}});
 let clones=0,scopes=0;
 const source={root:root(),materials:[material],animations:[],instantiate(){clones++;return {root:root(),animations:[],animators:[],destroy(){clones--;}};}};
 tm.device.pushErrorScope=()=>scopes++;tm.device.popErrorScope=async()=>{scopes--;return null;};tm.device.queue.onSubmittedWorkDone=async()=>{};
 const r={textureManager:tm,device:tm.device,width:800,height:600,textureStreamingEnabled:false,textureStreamingTime:42,textureStreamingScan:null,geometryMetricsInterval:600,materials:new Set([material]),batches:new Map(),cameraF:new Float32Array(44),view:new Float32Array(16),proj:new Float32Array(16),resize(){},render(cam){const d=new Float32Array(28);d[22]=-Math.hypot(cam.transform.position[0],cam.transform.position[1]-10000,cam.transform.position[2]);d[23]=1;this.batches=new Map([[0,{mesh:{},items:[{}],data:d,material}]]);},updateTextureStreaming:Renderer.prototype.updateTextureStreaming};r.view[10]=1;r.proj[5]=1;
 const engine={renderer:r,animation:{update(){}},createActant(){const e=root();return Object.assign(e,{addComponent(k,v){this.camera=v;},getComponent(){return this.camera;},destroy(){}});}};
 const camera=engine.createActant();camera.transform.setPosition(0,10000,10);
 const result=await auditGLBCrowdTextures(engine,source,1,0,camera);
 assert.equal(result.near.residentBytes,original);assert.ok(result.far.residentBytes<original);assert.equal(result.returned.residentBytes,original);assert.equal(result.restoredOriginal,true);
 assert.equal(h.baseMip,0);assert.equal(h.requestedMip,0);assert.equal(tm.bytes,original);assert.equal(tm.streamingChanges,0);assert.equal(r.textureStreamingTime,42);assert.equal(r.textureStreamingEnabled,false);assert.equal(source.root.enabled,true);assert.equal(clones,0);assert.equal(scopes,0);
 // Inject a failed upload after entering the far stage. Original state must survive.
 const write=tm.device.queue.writeTexture;tm.device.queue.writeTexture=()=>{throw Error('test upload failure');};
 await assert.rejects(()=>auditGLBCrowdTextures(engine,source,1,0,camera),/test upload failure/);tm.device.queue.writeTexture=write;
 assert.equal(tm.bytes,original);assert.equal(h.baseMip,0);assert.equal(r.textureStreamingEnabled,false);assert.equal(source.root.enabled,true);assert.equal(clones,0);assert.equal(scopes,0);
});

import {CooperativeWork} from '../src/core/cooperative-work.js';
test('exact texture cache rejects collisions, compares aligned and unaligned bytes and skips GPU writes on hits',()=>{
 const {tm,writes}=mock(),format=textureFormat(37),key='forced collision',owner={};
 const make=(offset,last=9)=>{const data=new Uint8Array(new ArrayBuffer(16+offset),offset,16);data.fill(7);data[15]=last;return {format,levels:[{width:2,height:2,data}]};};
 const work=new CooperativeWork({running:false}),a=tm._create(make(0),{owner},key,true,work);
 const b=tm._create(make(1),{owner},key,true,work);assert.equal(a,b);assert.equal(writes.length,1);
 const c=tm._create(make(0,8),{owner},key,true,work);assert.notEqual(c,a);assert.equal(writes.length,2);
 assert.equal(tm._create(make(0),{owner},key,true,work),a);
 const stages=work.report().stages;assert.equal(stages.textureCacheLookup.calls,4);assert.equal(stages.textureUpload.calls,2);
 tm.releaseOwner(owner);assert.equal(tm.bytes,0);
});
test('compact cache equality checks trailing bytes and matches canonical RGBA across representations',()=>{
 const {tm,writes}=mock(),format=textureFormat(37),key='same candidate',owner={};
 const packed=(b)=>({format,levels:[{width:1,height:1,data:new Uint8Array([11,22,b]),mask:7,constants:new Uint8Array([11,22,33,255])}]});
 const a=tm._create(packed(33),{owner},key,true);
 assert.equal(tm._create(packed(33),{owner},key,true),a);
 assert.equal(tm._create({format,levels:[{width:1,height:1,data:new Uint8Array([11,22,33,255])}]},{owner},key,true),a);
 assert.notEqual(tm._create(packed(34),{owner},key,true),a);assert.equal(writes.length,2);
 tm.releaseOwner(owner);assert.equal(tm.bytes,0);
});

test('synchronous content-identical textures with distinct pinning share only the CPU backing',()=>{
 const {tm,resources}=mock(),p=new Uint8Array(64*64*4).fill(71);const a=tm.rgba(64,64,p),b=tm.rgba(64,64,p,{pinned:true});assert.notEqual(a,b);assert.equal(a.source,b.source);assert.equal(tm.report().uniqueSources,1);assert.equal(tm.report().sourceBytes,a.bytes);assert.equal(resources.bytes,a.bytes+b.bytes);tm.release(a);assert.equal(tm.report().sourceBytes,b.bytes);tm.release(b);assert.equal(tm.report().sourceBytes,0);assert.equal(resources.bytes,0);
});

// Simulated command queue checks mip indices, dimensions, byte preservation and rollback.
function copyMock(features=[]){
 const m=mock(features),{tm,writes}=m,d=tm.device;globalThis.GPUTextureUsage.COPY_SRC=4;const create=d.createTexture,write=d.queue.writeTexture,submissions=[];
 d.createTexture=desc=>Object.assign(create(desc),{usage:desc.usage,mips:new Map(),format:desc.format});
 d.queue.writeTexture=(dest,data,...args)=>{write(dest,data,...args);dest.texture.mips.set(dest.mipLevel,data.slice());};
 d.createCommandEncoder=()=>{const commands=[];return {copyTextureToTexture(a,b,size){assert.ok(a.texture.usage&4);assert.ok(b.texture.usage&2);assert.equal(a.texture.format,b.texture.format);assert.equal(size[0],Math.max(1,Math.floor(a.texture.width/2**a.mipLevel)));assert.equal(size[1],Math.max(1,Math.floor(a.texture.height/2**a.mipLevel)));assert.equal(size[0],Math.max(1,Math.floor(b.texture.width/2**b.mipLevel)));assert.equal(size[1],Math.max(1,Math.floor(b.texture.height/2**b.mipLevel)));commands.push([a,b]);},finish(){return commands;}};};
 d.queue.submit=commands=>{for(const cmd of commands)for(const [a,b] of cmd){assert.ok(!a.texture.destroyed);b.texture.mips.set(b.mipLevel,a.texture.mips.get(a.mipLevel).slice());}submissions.push(commands);};
 return {...m,submissions};
}
test('RGBA mip transitions copy the shared GPU tail and upload only missing detail, including odd dimensions',()=>{
 const {tm,writes,resources,submissions}=copyMock();const w=259,h=257,p=Uint8Array.from({length:w*h*4},(_,i)=>(i*11+(i>>>7))%251),a=tm.rgba(w,h,p),full=a.bytes,levels=a.source.levels;
 const count=writes.length;tm.setMip(a,2);const low=a.bytes;assert.equal(writes.length,count);assert.equal(tm.report().copiedBytes,low);assert.equal(tm.report().uploadedBytes,full);assert.equal(submissions.length,1);for(let i=2;i<levels.length;i++)assert.deepEqual(a.texture.mips.get(i-2),levels[i].data);
 tm.setMip(a,0);assert.equal(writes.length,count+2);assert.equal(tm.report().copiedBytes,2*low);assert.equal(tm.report().uploadedBytes,2*full-low);assert.equal(tm.report().copySubmissions,2);for(let i=0;i<levels.length;i++)assert.deepEqual(a.texture.mips.get(i),levels[i].data);assert.equal(resources.bytes,full);tm.dispose();assert.equal(resources.bytes,0);
});
test('GPU copy submission failure rolls back residency and successful-transfer accounting',()=>{
 const {tm,resources}=copyMock(),a=tm.rgba(256,256,new Uint8Array(256*256*4)),old=a.texture,before=tm.report(),submit=tm.device.queue.submit;
 tm.device.queue.submit=()=>{throw Error('copy failure');};assert.equal(tm.updateStreaming(new Map([[a,0]])),false);assert.equal(a.texture,old);assert.equal(old.destroyed,undefined);assert.equal(resources.bytes,before.residentBytes);assert.equal(tm.report().copiedBytes,before.copiedBytes);assert.equal(tm.report().uploadedBytes,before.uploadedBytes);assert.equal(tm.report().copySubmissions,0);tm.device.queue.submit=submit;assert.equal(tm.updateStreaming(new Map([[a,0]])),true);tm.dispose();assert.equal(resources.bytes,0);
});
test('native compressed mip replacement retains block uploads with GPU copy capability',()=>{
 const {tm,writes,submissions}=copyMock(['texture-compression-bc']),f=textureFormat(134),levels=[16,8,4,2,1].map(n=>({width:n,height:n,data:new Uint8Array(levelBytes(f,n,n))})),a=tm.create({format:f,levels});const before=writes.length;tm.setMip(a,1);assert.equal(writes.length,before+4);assert.equal(submissions.length,0);assert.equal(tm.report().copiedBytes,0);assert.deepEqual(writes.slice(before).map(x=>x[3]),[[8,8],[4,4],[4,4],[4,4]]);tm.dispose();
});

test('CPU backing archives only nonresident shared prefixes and restores exact GPU mips asynchronously',async()=>{
 const {tm,resources}=copyMock(),w=512,p=Uint8Array.from({length:w*w*4},(_,i)=>(i*13+(i>>>8)*7)%251),a=tm.rgba(w,w,p),expected=a.source.levels.map(l=>l.data.slice()),full=a.bytes;
 const b=tm.rgba(w,w,p,{baseMip:1});assert.equal(a.source,b.source);tm.setMip(a,2);
 const before=tm.report().sourceBytes,start=performance.now(),saving=await tm.archiveSource(a);assert.ok(saving>0);assert.equal(tm.report().sourceBytes,before-saving);assert.equal(tm.report().archivedLevels,1);assert.equal(a.source.levels[1].archived,undefined);assert.equal(tm.report().backingPending,false);
 assert.throws(()=>tm.setMip(a,0),/setMipAsync/);assert.equal(a.baseMip,2);await tm.setMipAsync(a,0);assert.equal(tm.report().sourceBytes,before);assert.equal(tm.report().archivedLevels,0);assert.equal(a.bytes,full);for(let i=0;i<expected.length;i++)assert.deepEqual(a.texture.mips.get(i),expected[i]);assert.equal(a.source,b.source);tm.dispose();assert.equal(tm.report().sourceBytes,0);assert.equal(resources.bytes,0);
});
test('adaptive upgrade waits for asynchronous exact backing restoration without changing resident handle',async()=>{
 const {tm}=copyMock(),a=tm.rgba(512,512,new Uint8Array(512*512*4).fill(91));const full=a.bytes;tm.updateStreaming(new Map([[a,0]]));assert.equal(a.baseMip,2);assert.ok(await tm.archiveSource(a)>0);const old=a.texture;
 assert.equal(tm.updateStreaming(new Map([[a,Infinity]])),false);assert.equal(a.texture,old);assert.ok(tm.report().backingPending);await tm.backingJob;assert.equal(tm.report().archivedLevels,0);assert.equal(tm.updateStreaming(new Map([[a,Infinity]])),true);assert.equal(a.bytes,full);tm.dispose();
});
test('CPU backing protects pinned and resident shared levels, avoids uncertain equality, and survives disposal mid-job',async()=>{
 const {tm}=copyMock(),p=new Uint8Array(512*512*4).fill(42),a=tm.rgba(512,512,p,{baseMip:2}),b=tm.rgba(512,512,p,{pinned:true});assert.equal(await tm.archiveSource(a),0);tm.release(b);assert.ok(await tm.archiveSource(a)>0);
 const c=tm.rgba(512,512,p,{baseMip:2});assert.notEqual(c,a);assert.notEqual(c.source,a.source);const job=tm.restoreSource(a);tm.dispose();await job;assert.equal(tm.report().sourceBytes,0);assert.equal(tm.report().backingPending,false);
 const fallback=mock().tm,h=fallback.rgba(512,512,p,{baseMip:2});assert.equal(await fallback.archiveSource(h),0);fallback.dispose();
});

test('automatic CPU backing waits for stable demand, archives one mip per tick and restores only needed levels',async()=>{
 const {tm,resources}=copyMock(),a=tm.rgba(1024,1024,new Uint8Array(1024*1024*4).fill(42)),expected=a.source.levels.map(l=>l.data.slice()),full=a.bytes;
 tm.autoBackingEnabled=true;const far=new Map([[a,0]]);assert.equal(tm.updateStreaming(far,0),true);assert.equal(a.baseMip,3);
 for(let now=100;now<2000;now+=100){assert.equal(tm.updateStreaming(far,now),false);assert.equal(tm.backingJob,null);}
 tm.updateStreaming(far,2000);assert.ok(tm.backingJob);await tm.backingJob;assert.equal(tm.report().archivedLevels,1);
 for(let now=2100;now<=2200;now+=100){tm.updateStreaming(far,now);await tm.backingJob;}
 assert.equal(tm.report().archivedLevels,3);assert.equal(tm.autoBackingJobs,3);
 // A partial upgrade only needs mip 2. Mips 0 and 1 remain archived.
 const demand=new Map([[a,100]]);assert.equal(tm.updateStreaming(demand,2300),false);assert.ok(tm.backingJob);await tm.backingJob;
 assert.equal(tm.report().archivedLevels,2);assert.equal(tm.updateStreaming(demand,2400),true);assert.equal(a.baseMip,2);
 for(let i=2;i<expected.length;i++)assert.deepEqual(a.texture.mips.get(i-2),expected[i]);
 await tm.setMipAsync(a,0);assert.equal(a.bytes,full);assert.equal(tm.report().archivedLevels,0);for(let i=0;i<expected.length;i++)assert.deepEqual(a.texture.mips.get(i),expected[i]);tm.dispose();assert.equal(resources.bytes,0);
});
test('automatic backing cancels stale archive result, protects shared and unknown demand, and skips incompressible retries',async()=>{
 const {tm}=copyMock(),p=new Uint8Array(256*256*4).fill(27),a=tm.rgba(256,256,p),b=tm.rgba(256,256,p,{baseMip:1});tm.autoBackingEnabled=true;const far=new Map([[a,0]]);
 tm.updateStreaming(far,0);for(let now=100;now<=2200;now+=100)tm.updateStreaming(far,now);assert.equal(tm.autoBackingJobs,0); // b has no demand
 const both=new Map([[a,0],[b,0]]);tm.updateStreaming(both,2300);assert.ok(tm.backingJob);tm.updateStreaming(new Map([[a,Infinity],[b,0]]),2400);await tm.backingJob;assert.equal(tm.report().archivedLevels,0);assert.equal(a.baseMip,0);
 tm.release(a);tm.release(b);
 const pixels=new Uint8Array(256*256*4);let x=123456789;for(let i=0;i<pixels.length;i++){x^=x<<13;x^=x>>>17;x^=x<<5;pixels[i]=x;}
 const c=tm.rgba(256,256,pixels),demand=new Map([[c,0]]);tm.updateStreaming(demand,2500);for(let now=2600;now<=4500;now+=100)tm.updateStreaming(demand,now);await tm.backingJob;assert.equal(tm.report().archivedLevels,0);const jobs=tm.autoBackingJobs;
 for(let now=4600;now<=5500;now+=100)tm.updateStreaming(demand,now);assert.equal(tm.autoBackingJobs,jobs);assert.equal(tm.backingJob,null);tm.dispose();
});
test('renderer restores a formerly streamed texture that is now used only by a protected material',()=>{
 const {tm}=mock(),a=tm.rgba(256,256,new Uint8Array(256*256*4));tm.updateStreaming(new Map([[a,0]]));assert.equal(a.baseMip,1);
 const r={textureStreamingEnabled:true,textureStreamingTime:-Infinity,textureManager:tm,materials:new Set([{textureStreaming:false,alphaMode:'blend',textures:[a]}]),batches:new Map(),cameraF:new Float32Array(44),view:new Float32Array(16),proj:new Float32Array(16),height:600};
 assert.equal(Renderer.prototype.updateTextureStreaming.call(r,0),true);assert.equal(a.baseMip,0);assert.equal(r.textureStreamingScan.fullDemandHandles,1);tm.dispose();
});

function idleMaterialFixture(tm,materials){
 const r={textureStreamingEnabled:true,materialStreamingEnabled:true,textureStreamingTime:-Infinity,textureManager:tm,materials:new Set(materials),batches:new Map(),cameraF:new Float32Array(44),view:new Float32Array(16),proj:new Float32Array(16),height:600};r.view[10]=1;r.proj[5]=1;
 const batch=material=>{const data=new Float32Array(28);data[22]=-2;data[23]=1;return {material,data,mesh:{},items:[{}]};};
 return {r,batch,update:now=>Renderer.prototype.updateTextureStreaming.call(r,now)};
}
test('idle material residency waits continuously, reduces only unused textures, and restores exact GPU data on activation',()=>{
 const {tm,resources}=copyMock(),h=tm.rgba(512,512,new Uint8Array(512*512*4).fill(41)),m={textureStreaming:true,alphaMode:'opaque',textures:[h]},full=h.bytes,expected=h.source.levels.map(l=>l.data.slice());
 const {r,batch,update}=idleMaterialFixture(tm,[m]);r.batches.set(1,batch(m));update(0);r.batches.clear();
 for(let now=100;now<=2000;now+=100){assert.equal(update(now),false);assert.equal(h.bytes,full);}
 assert.equal(update(2100),true);assert.equal(h.baseMip,2);assert.equal(r.textureStreamingScan.idleDemandHandles,1);assert.ok(h.bytes<full/15);
 r.batches.set(1,batch(m));assert.equal(update(2200),true);assert.equal(r.textureStreamingScan.idleDemandHandles,0);assert.equal(h.bytes,full);for(let i=0;i<expected.length;i++)assert.deepEqual(h.texture.mips.get(i),expected[i]);
 r.batches.clear();update(2300);update(5000);assert.equal(h.baseMip,0);assert.equal(r.textureStreamingScan.idleWaitingHandles,1);r.materialStreamingEnabled=false;update(5100);assert.equal(r.textureIdleSince,null);tm.dispose();assert.equal(resources.bytes,0);
});
test('idle material policy respects active shared, nonopted, pinned and pending impostor consumers',()=>{
 const {tm}=mock(),make=n=>tm.rgba(256,256,new Uint8Array(256*256*4).fill(n)),a=make(1),b=make(2),c=make(3),d=make(4),p=tm.rgba(256,256,new Uint8Array(256*256*4).fill(5),{pinned:true});
 const idle={textureStreaming:true,alphaMode:'opaque',textures:[a,b,c,d,p]},active={textureStreaming:true,alphaMode:'opaque',textures:[a]},protectedMaterial={textureStreaming:false,alphaMode:'blend',textures:[b]},bake={textureStreaming:true,alphaMode:'opaque',textures:[c]},atlas={textureStreaming:true,alphaMode:'opaque',textures:[d]};
 const {r,batch,update}=idleMaterialFixture(tm,[idle,active,protectedMaterial,bake,atlas]);r.batches.set(1,batch(active));r.impostors={enabled:true,pending:new Map([[1,{material:bake}]]),records:new Map([[1,{material:atlas}]])};
 for(let now=0;now<=2200;now+=100)assert.equal(update(now),false);for(const h of [a,b,c,d,p])assert.equal(h.baseMip,0);assert.equal(r.textureStreamingScan.idleDemandHandles,0);
 r.impostors.pending.clear();for(let now=2300;now<=4300;now+=100)update(now);assert.equal(c.baseMip,1);r.impostors.pending.set(1,{material:bake});assert.equal(update(4400),true);assert.equal(c.baseMip,0);assert.equal(r.textureStreamingScan.fullDemandHandles,1);tm.dispose();
});
test('idle materials enter the existing CPU backing policy and restore archived mips before GPU activation',async()=>{
 const {tm}=copyMock(),h=tm.rgba(256,256,new Uint8Array(256*256*4).fill(29)),m={textureStreaming:true,alphaMode:'opaque',textures:[h]},full=h.bytes;const {r,batch,update}=idleMaterialFixture(tm,[m]);tm.autoBackingEnabled=true;
 for(let now=0;now<=4100;now+=100){update(now);if(tm.backingJob)await tm.backingJob;}
 assert.equal(h.baseMip,1);assert.equal(tm.report().archivedLevels,1);assert.ok(tm.report().sourceBytes<full);r.batches.set(1,batch(m));assert.equal(update(4200),false);assert.ok(tm.backingJob);await tm.backingJob;assert.equal(update(4300),true);assert.equal(h.bytes,full);assert.equal(tm.report().sourceBytes,full);tm.dispose();
});


test('native HDR KTX2 formats preserve payload sizes and capability checks',async()=>{
 const {tm,writes}=mock(['texture-compression-bc']);
 for(const [vk,name,n] of [[123,'rgb9e5ufloat',256],[143,'bc6h-rgb-ufloat',64]]){
  const h=await tm.ktx2(fixture(vk),{colorSpace:'linear'});assert.equal(h.format,name);assert.equal(h.bytes,n);assert.equal(writes.at(-1)[1].length,n);
  await assert.rejects(()=>tm.ktx2(fixture(vk),{colorSpace:'srgb'}),/color/);
 }
 await assert.rejects(()=>mock().tm.ktx2(fixture(143),{colorSpace:'linear'}),/no soporta/);tm.dispose();
});

test('synchronous RGBA owns generated mips without aliasing caller data, including Buffer views',()=>{
 const {tm,resources,writes}=mock(),input=Buffer.from([1,2,3,255,5,6,7,255,9,10,11,255,13,14,15,255]);
 const expected=rgbaMipChain(2,2,new Uint8Array(input)),h=tm.rgba(2,2,input);
 assert.deepEqual(h.source,expected);assert.equal(writes.length,2);
 input.fill(0);assert.deepEqual(h.source,expected);
 tm.setMip(h,1);tm.setMip(h,0);assert.deepEqual(h.source,expected);
 assert.equal(tm.rgba(2,2,expected.levels[0].data),h);
 tm.dispose();assert.equal(resources.bytes,0);assert.equal(tm.report().sourceBytes,0);
});
