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
