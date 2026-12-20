import test from 'node:test';
import assert from 'node:assert/strict';
import {TextureManager,rgbaMipChain} from '../src/gpu/textures.js';
import {Resources,openGPU} from '../src/gpu/resources.js';
import {ResourcePolicy} from '../src/gpu/resource-policy.js';
import {CooperativeWork} from '../src/core/cooperative-work.js';
import {rasterDimensions} from '../src/assets/glb.js';

// Test GPU command ownership/shape, not WGSL arithmetic or driver behavior.
function fixture(){
    globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2,COPY_SRC:4,RENDER_ATTACHMENT:8};
    const commands=[],uploads=[],pipelines=[],scopes=[];let failure=null;
    const device={features:new Set(),limits:{maxTextureDimension2D:8192},
        createTexture(d){return {...d,width:d.size[0],height:d.size[1],createView(o={}){return {texture:this,...o};},destroy(){this.destroyed=true;}};},
        createShaderModule(d){return d;},createRenderPipeline(d){pipelines.push(d);return {getBindGroupLayout(){return {};}};},createBindGroup(d){return d;},
        pushErrorScope(f){scopes.push(f);},async popErrorScope(){const f=scopes.pop();return f==='validation'?failure:null;},
        createCommandEncoder(){return {beginRenderPass(d){const target=d.colorAttachments[0].view;let source;return {setPipeline(){},setBindGroup(i,g){source=g.entries[0].resource;},draw(n){assert.equal(n,3);assert.equal(target.texture,source.texture);assert.equal(target.baseMipLevel,source.baseMipLevel+1);},end(){commands.push(['mip',target.baseMipLevel,target.texture.format]);}};},copyTextureToTexture(a,b,size){commands.push(['copy',a.mipLevel??0,b.mipLevel??0,size]);},finish(){return {};}};},
        queue:{writeTexture(target,data,layout,size){assert.equal(data.byteLength,size[0]*size[1]*4);uploads.push({width:size[0],height:size[1],format:target.texture.format});},submit(){},async onSubmittedWorkDone(){}}};
    const resources=new Resources(device),resourcePolicy=new ResourcePolicy(resources,4),tm=new TextureManager(device,resources),engine={renderer:{resources,resourcePolicy},clock:{fps:60}};
    tm.budgetBytes=resourcePolicy.plan.textureBudget;
    const work=()=>new CooperativeWork(engine),decode=async(bytes,mime,{work,maxBytes})=>{const n=bytes[0],width=n||4096,height=bytes[1]||4096,bytesNeeded=width*height*4;assert.ok(bytesNeeded<=maxBytes);work.reserveDecoded(bytesNeeded);return {width,height,data:new Uint8Array(bytesNeeded)};};
    return {tm,resources,resourcePolicy,work,decode,commands,uploads,pipelines,scopes,fail(error){failure=error;}};
}

test('native encoded import preserves dimensions by default and accepts explicit mip limits',async()=>{
    const {tm,resources,resourcePolicy,work,decode,commands,uploads}=fixture(),w=work(),owner={};w.reserveDecoded(43561656);const handles=[];
    for(const [i,options] of [{colorSpace:'srgb'},{colorSpace:'linear',normal:true},{colorSpace:'linear'}].entries()){
        const bytes=Uint8Array.of(0,0,i);if(i)await assert.rejects(tm.encodedAsync(4096,4096,bytes,'image/jpeg',decode,{...options,owner},w),/Presupuesto|budget/i);const h=await tm.encodedAsync(4096,4096,bytes,'image/jpeg',decode,{...options,owner,baseMip:[0,2,3][i]},w);handles.push(h);
        assert.equal(w.decodedReserved,43561656);assert.equal(h.originalWidth,4096);assert.equal(h.virtualHeight,4096);assert.ok(h.source.levels.every(l=>!l.data));assert.notEqual(h.source.encoded.bytes,bytes);assert.deepEqual(h.source.encoded.bytes,bytes);
    }
    assert.equal(w.peakDecodedReserved,43561656+67108864);assert.ok(tm.bytes<=96*1048576);assert.ok(resources.peak<=256*1048576);assert.equal(tm.report().encodedSourceBytes,9);assert.equal(uploads.length,3);assert.ok(commands.some(c=>c[0]==='copy'));assert.deepEqual(handles.map(h=>h.baseMip),[0,2,3]);
    const old=handles[0],owner2={},again=await tm.encodedAsync(4096,4096,Uint8Array.of(0,0,0),'image/jpeg',decode,{colorSpace:'srgb',owner:owner2},w);assert.equal(old,again);assert.equal(uploads.length,3);
    tm.releaseOwner(owner2);tm.releaseOwner(owner);w.releaseDecoded();assert.equal(resourcePolicy.pendingDecodedBytes,0);assert.equal(tm.report().sourceBytes,0);assert.equal(resources.bytes,0);
});

test('compact texture memory report matches detailed ledger and skips unrelated diagnostics',async()=>{
    const {tm,resources,work,decode}=fixture(),w=work(),owner={};
    const h=await tm.encodedAsync(7,5,Uint8Array.of(7,5),'image/png',decode,{owner},w);
    // Shared source is counted once, resident handles independently.
    const alias={...h,source:h.source,baseMip:1,bytes:16};tm.handles.add(alias);
    const full=tm.report(),compact=tm.report(false);
    assert.equal(full.uniqueSources,1);assert.equal(compact.sourceBytes,2);
    assert.equal(compact.residentBytes,h.bytes+alias.bytes);
    for(const key of Object.keys(compact))assert.equal(compact[key],full[key],key);
    const original=tm.sizeAt;tm.sizeAt=()=>{throw Error('Detailed mip computation is unnecessary');};
    assert.deepEqual(tm.report(false),compact);
    tm.sizeAt=original;tm.handles.delete(alias);tm.releaseOwner(owner);
    const empty=tm.report(false);assert.equal(empty.sourceBytes,0);assert.equal(empty.residentBytes,0);assert.equal(resources.bytes,0);
});

test('odd-size native pipeline uses correct levels, normal variant, GPU downgrade and async restoration',async()=>{
    const {tm,resources,work,decode,commands,uploads,pipelines}=fixture(),w=work(),owner={};
    const h=await tm.encodedAsync(7,5,Uint8Array.of(7,5),'image/png',decode,{colorSpace:'linear',normal:true,owner},w);
    assert.deepEqual(h.source.levels.map(l=>[l.width,l.height]),[[7,5],[3,2],[1,1]]);assert.equal(h.baseMip,0);assert.equal(w.decodedReserved,0);assert.equal(pipelines.length,1);assert.equal(pipelines[0].fragment.constants.normalMap,1);
    const old=h.texture;tm.setMip(h,1);await resources.waitForRetirements();assert.equal(old.destroyed,true);assert.equal(h.width,3);assert.ok(commands.some(c=>c[0]==='copy'));
    assert.throws(()=>tm.setMip(h,0),/setMipAsync/);assert.equal(await tm.setMipAsync(h,0),0);await resources.waitForRetirements();assert.equal(h.width,7);assert.equal(uploads.length,2);assert.equal(tm.report().encodedRestores,1);assert.equal(h.requestedMip,0);tm.releaseOwner(owner);assert.equal(resources.bytes,0);
});

test('encoded preflight rejects oversized source before decode and validation/cancellation roll back',async()=>{
    const {tm,resources,resourcePolicy,work,decode,fail,scopes}=fixture();let calls=0;const tracked=async(...args)=>{calls++;return decode(...args);};
    const w=work();await assert.rejects(tm.encodedAsync(16384,16384,Uint8Array.of(1),'image/jpeg',tracked,{},w),/paged source/);await assert.rejects(tm.encodedAsync(8192,8192,Uint8Array.of(1),'image/jpeg',tracked,{},w),/paged source/);assert.equal(calls,0);
    fail({message:'test error'});await assert.rejects(tm.encodedAsync(7,5,Uint8Array.of(7,5),'image/png',tracked,{},w),/test error/);assert.equal(scopes.length,0);assert.equal(resources.bytes,0);assert.equal(resourcePolicy.pendingDecodedBytes,0);assert.equal(tm.handles.size,0);
    fail(null);const cancel=work();await assert.rejects(tm.encodedAsync(7,5,Uint8Array.of(7,5),'image/png',async(...args)=>{const data=await tracked(...args);cancel.abort(Error('cancelled'));return data;},{},cancel),/cancelled/);assert.equal(resources.bytes,0);assert.equal(resourcePolicy.pendingDecodedBytes,0);assert.equal(tm.handles.size,0);
});

test('raster headers preserve PNG/JPEG/WebP dimensions without decoding; partial release is exact',()=>{
    const png=new Uint8Array(24),p=new DataView(png.buffer);p.setUint32(0,0x89504e47);p.setUint32(4,0x0d0a1a0a);p.setUint32(12,0x49484452);p.setUint32(16,32768);p.setUint32(20,16384);assert.deepEqual(rasterDimensions(png,'image/png'),{width:32768,height:16384});
    const jpg=Uint8Array.of(255,216,255,192,0,8,8,16,0,16,0,1);assert.deepEqual(rasterDimensions(jpg,'image/jpeg'),{width:4096,height:4096});
    const webp=new Uint8Array(30),v=new DataView(webp.buffer);v.setUint32(0,0x52494646);v.setUint32(8,0x57454250);v.setUint32(12,0x56503858);v.setUint32(16,10,true);webp[24]=255;webp[25]=31;webp[27]=255;webp[28]=63;assert.deepEqual(rasterDimensions(webp,'image/webp'),{width:8192,height:16384});assert.throws(()=>rasterDimensions(new Uint8Array(2),'image/jpeg'),/dimensions/);
    const {work,resourcePolicy}=fixture(),w=work();w.reserveDecoded(100);w.reserveDecoded(200);w.releaseDecoded(200);assert.equal(w.decodedReserved,100);assert.equal(w.peakDecodedReserved,300);assert.throws(()=>w.releaseDecoded(101),/Invalid/);w.releaseDecoded();assert.equal(resourcePolicy.pendingDecodedBytes,0);
});

test('openGPU requests adapter-exposed texture dimensions and returns effective device',async()=>{
    const previous=Object.getOwnPropertyDescriptor(globalThis,'navigator');let requested;const device={limits:{maxTextureDimension2D:16384}},adapter={limits:{maxTextureDimension2D:16384},features:new Set(['texture-compression-bc']),async requestDevice(options){requested=options;return device;}};
    Object.defineProperty(globalThis,'navigator',{configurable:true,value:{gpu:{requestAdapter:async()=>adapter}}});try{assert.deepEqual(await openGPU(),{adapter,device});assert.equal(requested.requiredLimits.maxTextureDimension2D,16384);assert.deepEqual(requested.requiredFeatures,['texture-compression-bc']);}finally{if(previous)Object.defineProperty(globalThis,'navigator',previous);else delete globalThis.navigator;}
});

test('independent PNG mip fixtures contain the exact RGBA oracle without Canvas or color profile chunks',async()=>{
 const {nativeMipFixture}=await import('../editor/public/audits/native-mip-fixture.js'),{inflateSync}=await import('node:zlib');
 for(const normal of [false,true]){
  const {width,height,pixels,bytes}=nativeMipFixture(normal),v=new DataView(bytes.buffer),chunks=[],types=[];
  assert.deepEqual(rasterDimensions(bytes,'image/png'),{width,height});
  for(let i=8;i<bytes.length;){const n=v.getUint32(i),type=String.fromCharCode(...bytes.subarray(i+4,i+8));types.push(type);if(type==='IDAT')chunks.push(bytes.subarray(i+8,i+8+n));i+=n+12;}
  assert.deepEqual(types,['IHDR','IDAT','IEND']);const raw=inflateSync(Buffer.concat(chunks));assert.equal(raw.length,(width*4+1)*height);
  for(let y=0;y<height;y++){const i=y*(width*4+1);assert.equal(raw[i],0);assert.deepEqual(new Uint8Array(raw.subarray(i+1,i+1+width*4)),pixels.subarray(y*width*4,(y+1)*width*4));}
 }
});

// Exercise the existing local-GLB audit orchestration with isolated OPFS and
// importer doubles. Native GLB/BC7 arithmetic remains the physical lab's job.
async function withReloadFixture(run,{leakAt=0,onLoad=null,rangeCopyBytes=0}={}){
    const {auditNativeTextureGLB}=await import('../editor/public/audits/texture-audit.js');
    const descriptor=Object.getOwnPropertyDescriptor(globalThis,'navigator'),files=new Map();let cleaned=false,loads=0,destroys=0,active=false,reads=0,readBytes=0,changedLedger=false;
    const group={label:'base',kind:'buffer',category:'other',retiring:false,count:1,bytes:4};
    const textureGroup={label:'material texture bc7-rgba-unorm',kind:'texture',category:'compressedTextures',retiring:false,count:1,bytes:16};
    const dir={async getFileHandle(name,{create=false}={}){if(!files.has(name)){if(!create)throw Object.assign(Error('missing'),{name:'NotFoundError'});files.set(name,new Uint8Array());}return {async getFile(){return new File([files.get(name)],name);},async createWritable(){return {async write(bytes){files.set(name,bytes.slice());},async close(){},async abort(){}};}};}};
    Object.defineProperty(globalThis,'navigator',{configurable:true,value:{storage:{async getDirectory(){return {async getDirectoryHandle(){return dir;},async removeEntry(){cleaned=true;files.clear();}};}}}});
    const resources={get bytes(){return 4+(active?16:0);},async waitForRetirements(){},inventory(){return {trackedBytes:this.bytes,retiringBytes:0,resources:active?2:1,categories:{compressedTextures:active?16:0,otherMaterialTextures:0,geometry:0,renderTargets:0,compressionTemporary:0,other:4},byResource:[{...group,label:changedLedger?'different':group.label},...(active?[textureGroup]:[])]};}};
    const policy=new ResourcePolicy(resources,4);resources.optionalLODBytes=0;
    const tm={handles:new Set(),budgetBytes:policy.plan.textureBudget,get bytes(){return active?16:0;},setBudget(n){this.budgetBytes=n;},report(){return {sourceBytes:0,residentBytes:this.bytes,encodedSourceBytes:0,diskSourceBytes:this.bytes,diskPendingBytes:0,diskReadCalls:reads,diskReadBytes:readBytes,diskPeakPendingBytes:16};}};
    const engine={renderer:{resources,resourcePolicy:policy,textureManager:tm,device:{limits:{maxTextureDimension2D:8192},queue:{async onSubmittedWorkDone(){}}}},memoryReport(){return {gpuTrackedBytes:resources.bytes,textureGPUBytes:tm.bytes,importSourcePendingBytes:0,importDecodedPendingBytes:0};},async loadGLB(file,options){
        loads++;const slowOperations=onLoad?.(engine)??[];assert.equal(active,false);const cache=options.textureCache(0),signal=new AbortController().signal,hit=await cache.readRange('test',signal,{offset:0,length:16,maxBytes:16,scratch:new Uint8Array(16)});
        if(hit){reads++;readBytes+=16;assert.deepEqual(hit.bytes,new Uint8Array(16).fill(23));}else{const writer=await cache.openWriter('test',signal,16);await writer.write(new Uint8Array(16).fill(23));await writer.commit();}
        active=true;const h={originalWidth:4,originalHeight:4,virtualWidth:4,virtualHeight:4,width:4,height:4,baseMip:0,format:'bc7-rgba-unorm',bytes:16,compressionCacheHit:!!hit,source:{disk:{totalBytes:16},levels:[{}]}};tm.handles.add(h);
        return {materials:[{textures:[h]}],meshes:[{vertexCount:3,vertexStride:32,vertex:{size:96},index:{size:12},indexCount:3}],importPerformance:{input:{mode:'blob-ranges',sourceReleasedBytes:0},geometryPreparation:{sourceBytes:36,rangeReadBytes:36,copiedBytes:rangeCopyBytes},maxSliceMs:1,slowOperations,textureTransfers:{rgbaMaxWriteBytes:16,rasterScratchBytes:16,diskScratchReads:hit?1:0,diskScratchBytes:hit?16:0},stages:{textureRGBAUpload:{maxMs:1}}},destroy(){assert.equal(active,true);active=false;tm.handles.delete(h);destroys++;if(destroys===leakAt)changedLedger=true;}};
    }};
    try{await run(()=>auditNativeTextureGLB(engine,new File([new Uint8Array(16)],'fixture.glb')));assert.equal(active,false);assert.equal(cleaned,true);assert.equal(files.size,0);assert.equal(loads,destroys);return {loads,destroys};}
    finally{if(descriptor)Object.defineProperty(globalThis,'navigator',descriptor);else delete globalThis.navigator;}
}
test('local GLB audit: cold and three warm cycles release exact inventory and reuse cache',async()=>{
    const counts=await withReloadFixture(async audit=>{const r=await audit();assert.equal(r.passed,true);assert.equal(r.released,true);assert.equal(r.persistentReload.cacheHits,1);assert.equal(r.reloadCycles.results.length,3);assert.ok(r.reloadCycles.results.every(x=>x.released&&x.cacheHits===1&&x.rangeBytes===16&&x.trackedBytes===4));assert.deepEqual(r.inventoryAfter,r.inventoryBefore);});
    assert.deepEqual(counts,{loads:4,destroys:4});
});
test('local GLB audit rejects redundant range geometry copy and rolls back',async()=>{
    const counts=await withReloadFixture(async audit=>{await assert.rejects(audit(),/GLB local range ownership mismatch/);},{rangeCopyBytes:36});assert.deepEqual(counts,{loads:1,destroys:1});
});
test('local GLB audit rejects same-byte inventory drift and still removes its cache',async()=>{
    const counts=await withReloadFixture(async audit=>{await assert.rejects(audit(),/ledger differs after cold-released/);},{leakAt:1});assert.deepEqual(counts,{loads:1,destroys:1});
});

test('GLB timing audit retains original frame gap and callback context using periodic heap sample',async()=>{
 const oldRAF=globalThis.requestAnimationFrame,oldCancel=globalThis.cancelAnimationFrame;let callback=null;
 globalThis.requestAnimationFrame=fn=>{callback=fn;return 1;};globalThis.cancelAnimationFrame=()=>{callback=null;};
 try{
    await withReloadFixture(async audit=>{const r=await audit();assert.equal(r.passed,true);assert.equal(r.browserRaf.samples,1);assert.ok(r.browserRaf.maxGapMs>=120);assert.equal(r.performanceTargets.coldRafUnder100ms,false);assert.equal(r.browserRaf.contextCost.count,1);assert.ok(r.browserRaf.context.heapSampleMs>=0);assert.equal(r.browserRaf.context.heapBytes,null);assert.equal(r.browserRaf.context.previousCallbackObserved,false);assert.equal(r.browserRaf.context.previousCallbackDelayMs,null);assert.equal(r.browserRaf.context.frameTimestampIntervalMs,r.browserRaf.maxGapMs);assert.equal(r.browserRaf.context.callbackDelayChangeMs,null);assert.equal(r.browserRaf.context.slowOperations.length,1);assert.equal(r.browserRaf.context.slowOperations[0].stage,'fixture-operation');assert.equal(r.browserRaf.context.lastOperations[0].stage,'fixture-operation');assert.ok(r.memoryTimeline.samplingCost.count>0);assert.equal(r.reloadCycles.results.length,3);},{onLoad(engine){const fn=callback;assert.equal(typeof fn,'function');const at=performance.now(),op={stage:'fixture-operation',startedAt:at-1,endedAt:at,ms:1};engine._activeGLBImports=new Set([{lastOperation:op,activeWait:null,texturePreparation:{},get slowOperations(){throw Error('rAF must not scan operation history');}}]);try{fn(at+125);}finally{engine._activeGLBImports.clear();}return [op];}});
    assert.equal(callback,null);
 }finally{if(oldRAF===undefined)delete globalThis.requestAnimationFrame;else globalThis.requestAnimationFrame=oldRAF;if(oldCancel===undefined)delete globalThis.cancelAnimationFrame;else globalThis.cancelAnimationFrame=oldCancel;}
});
