import test from 'node:test';
import assert from 'node:assert/strict';
import {readTextureBytes,RGBA_BAND_BYTES,rgbaUploadBandBytes} from '../src/assets/texture-transfer.js';
import {TextureManager} from '../src/gpu/textures.js';
import {CooperativeWork} from '../src/core/cooperative-work.js';
import {VisualChunkJobs} from '../src/streaming/chunk-jobs.js';
import {BrowserWorkerAdapter} from './helpers/browser-worker.js';
import {loadRasterTexture} from '../src/assets/glb.js';
import {projectRequest} from '../editor/public/projects.js';

test('adaptive RGBA upload covers every row exactly, backs off after slow calls and bounds outstanding bytes',async()=>{
    const width=4096,height=81,row=width*4,data=Uint8Array.from({length:row*height},(_,i)=>Math.floor(i/row)%251);
    let now=0,calls=0,nextRow=11,pending=0,maxPending=0;const lengths=[];
    const device={pushErrorScope(){},async popErrorScope(){return null;},queue:{writeTexture(target,bytes,layout,size){
        assert.equal(target.origin[1],nextRow);assert.equal(layout.bytesPerRow,row);assert.equal(size[0],width);assert.equal(bytes.length,size[1]*row);assert.equal(bytes.buffer,data.buffer);
        for(let y=0;y<size[1];y++)assert.equal(bytes[y*row],(nextRow-11+y)%251);
        nextRow+=size[1];pending+=bytes.length;maxPending=Math.max(maxPending,pending);lengths.push(bytes.length);now+=calls++===0?12:.1;
    },async onSubmittedWorkDone(){pending=0;}}};
    const tm=new TextureManager(device,{}),work=new CooperativeWork({clock:{fps:60}},{now:()=>now,yieldTask:async()=>{}});
    await tm.uploadBC7Raster({},data,width,height,work,11);
    assert.equal(nextRow,11+height);assert.equal(lengths[0],131072);assert.equal(lengths[1],65536);assert.ok(maxPending<=RGBA_BAND_BYTES);
    assert.equal(work.report().stages.textureRGBAUpload.maxMs,12);assert.ok(work.maxSliceMs>=12&&work.maxSliceMs<32);assert.ok(work.yields>0);assert.equal(work.textureTransfers.rgbaReductions,1);assert.ok(work.textureTransfers.rgbaGrowths>0);assert.deepEqual(work.textureTransfers.slowestRGBAWrite,{ms:12,bytes:131072,rows:8,width:4096,y:11});
});

test('regional RGBA read overlaps prior GPU drain with the same scratch and pending byte cap',async()=>{
    // Deterministic queue model: writeTexture snapshots data, the GPU drains
    // independently, and decoding the next band takes six virtual ms.
    const width=4096,row=width*4,rows=RGBA_BAND_BYTES/row;
    async function run(deferFence){
        let now=0,ready=0,pending=0,maxPending=0,fences=0,overlaps=0;
        const scratch=new Uint8Array(RGBA_BAND_BYTES),output=new Uint8Array(scratch.length*8);
        const device={pushErrorScope(){},async popErrorScope(){return null;},queue:{writeTexture(target,data){
            assert.equal(data.buffer,scratch.buffer);
            output.set(data,target.origin[1]*row);
            pending+=data.length;maxPending=Math.max(maxPending,pending);
            ready=Math.max(now,ready)+1;
        },async onSubmittedWorkDone(){now=Math.max(now,ready);pending=0;fences++;}}};
        const tm=new TextureManager(device,{}),work=new CooperativeWork({clock:{fps:60}},{now:()=>now,yieldTask:async()=>{}});
        const band={bytes:RGBA_BAND_BYTES/2,fast:0};
        for(let i=0;i<8;i++){
            if(now<ready)overlaps++;
            now+=6;scratch.fill(i+1);
            await tm.uploadBC7Raster({},scratch,width,rows,work,i*rows,band,{deferFence});
        }
        await tm.flushBC7Raster(work,band);
        assert.equal(pending,0);assert.equal(band.pendingBytes,0);assert.ok(maxPending<=RGBA_BAND_BYTES);
        for(let i=0;i<8;i++)assert.ok(output.subarray(i*scratch.length,(i+1)*scratch.length).every(v=>v===i+1));
        return {now,fences,overlaps,maxPending,output};
    }
    const serial=await run(false),overlap=await run(true);
    assert.deepEqual(overlap.output,serial.output);
    assert.equal(serial.overlaps,0);assert.equal(overlap.overlaps,7);
    assert.equal(overlap.fences,serial.fences);assert.equal(overlap.maxPending,serial.maxPending);
    assert.ok(overlap.now<serial.now);
});

test('regional upload defers fences across small bands and drains before return',async()=>{
    const width=4096,row=width*4,rows=4,buffer=new Uint8Array(row*rows);
    let pending=0,fences=0,nextRow=0;
    const tm=new TextureManager({pushErrorScope(){},async popErrorScope(){return null;},queue:{writeTexture(target,data){assert.equal(target.origin[1],nextRow);nextRow+=rows;pending+=data.length;assert.ok(pending<=RGBA_BAND_BYTES);},async onSubmittedWorkDone(){pending=0;fences++;}}},{});
    const work=new CooperativeWork({clock:{fps:60}},{now:()=>0,yieldTask:async()=>{}}),band={bytes:RGBA_BAND_BYTES/2,fast:0};
    for(let i=0;i<5;i++)await tm.uploadBC7Raster({},buffer,width,rows,work,i*rows,band,{deferFence:true});
    assert.equal(fences,1);assert.equal(pending,buffer.length);
    await tm.flushBC7Raster(work,band);
    assert.equal(fences,2);assert.equal(pending,0);assert.equal(nextRow,rows*5);
});

test('BC7 regional pipeline fences before mips and retires staging after cancellation',async()=>{
    const {Resources}=await import('../src/gpu/resources.js');
    const {ResourcePolicy}=await import('../src/gpu/resource-policy.js');
    const previous=globalThis.GPUTextureUsage;
    globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2,COPY_SRC:4,RENDER_ATTACHMENT:8};
    try{
        for(const cancel of [false,true]){
            let pending=0,fences=0,reads=0,destroyed=0,mips=0;
            const width=4096,height=20,row=width*4,scratch=new Uint8Array(RGBA_BAND_BYTES),output=new Uint8Array(row*height);
            const device={limits:{maxTextureDimension2D:8192},pushErrorScope(){},async popErrorScope(){return null;},createTexture(desc){return {...desc,destroy(){assert.equal(pending,0);destroyed++;}};},queue:{writeTexture(target,data){output.set(data,target.origin[1]*row);pending+=data.length;assert.ok(pending<=RGBA_BAND_BYTES);},async onSubmittedWorkDone(){pending=0;fences++;}}};
            const resources=new Resources(device),resourcePolicy=new ResourcePolicy(resources,4),tm=new TextureManager(device,resources);
            const work=new CooperativeWork({renderer:{resourcePolicy,resources},clock:{fps:60}},{now:()=>0,yieldTask:async()=>{}});
            const decode=()=>{throw Error('unexpected full decode');};
            decode.regions=async(_bytes,_mime,_settings,consume)=>{
                reads++;scratch.fill(13);await consume(scratch,0,16);
                assert.equal(pending,RGBA_BAND_BYTES);assert.equal(fences,0);
                reads++;scratch.fill(29);
                if(cancel){work.abort(Error('cancel next band'));work.check();}
                await consume(scratch.subarray(0,row*4),16,4);
            };
            tm.generateBC7Mips=async()=>{
                mips++;assert.equal(pending,0);assert.equal(fences,2);
                assert.ok(output.subarray(0,RGBA_BAND_BYTES).every(v=>v===13));
                assert.ok(output.subarray(RGBA_BAND_BYTES).every(v=>v===29));
                throw Error('stop after verified mip boundary');
            };
            await assert.rejects(tm.compressedRasterAsync(width,height,Uint8Array.of(1),'image/jpeg',decode,{cache:{write:async()=>assert.fail('unexpected write')}},work),cancel?/cancel next band/:/stop after verified mip boundary/);
            assert.equal(reads,2);assert.equal(mips,cancel?0:1);assert.equal(destroyed,1);assert.equal(pending,0);assert.equal(resources.bytes,0);assert.equal(work.decodedReserved,0);assert.equal(resourcePolicy.pendingDecodedBytes,0);assert.equal(tm.encodedJob,null);
        }
    }finally{globalThis.GPUTextureUsage=previous;}
});

test('adaptive upload reports an indivisible driver stall honestly and aborts before another write',async()=>{
    let now=0,calls=0;const work=new CooperativeWork({clock:{fps:60}},{now:()=>now,yieldTask:async()=>{work.abort(Error('cancelled'));}});
    const tm=new TextureManager({pushErrorScope(){},async popErrorScope(){return null;},queue:{writeTexture(){calls++;now+=37;},async onSubmittedWorkDone(){}}},{});
    await assert.rejects(tm.uploadBC7Raster({},new Uint8Array(4096*16*4),4096,16,work),/cancelled/);
    assert.equal(calls,1);assert.equal(work.maxSliceMs,37);assert.equal(work.report().stages.textureRGBAUpload.maxMs,37);
});

test('bounded KTX range reader reuses storage through native Blob BYOB and default chunk streams',async()=>{
    const expected=Uint8Array.from({length:8193},(_,i)=>i%251);let scratch=new Uint8Array(16384);
    for(const length of [8193,4096,17,8193]){
        const bytes=await readTextureBytes(new Blob([expected.subarray(0,length)]).stream(),scratch,length);
        assert.deepEqual(bytes,expected.subarray(0,length));assert.equal(bytes.buffer.byteLength,16384);scratch=new Uint8Array(bytes.buffer);
    }
    const before=scratch.buffer,stream=new ReadableStream({start(c){c.enqueue(expected.slice(0,300));c.enqueue(expected.slice(300));c.close();}});
    const bytes=await readTextureBytes(stream,scratch,expected.length);assert.equal(bytes.buffer,before);assert.deepEqual(bytes,expected);
    await assert.rejects(readTextureBytes(new ReadableStream({start(c){c.enqueue(Uint8Array.of(1));c.close();}}),scratch,2),/length/);
    await assert.rejects(readTextureBytes(new ReadableStream({start(c){c.enqueue(Uint8Array.of(1,2,3));c.close();}}),scratch,2),/length/);
    await assert.rejects(readTextureBytes(new Blob([Uint8Array.of(1,2,3)]).stream(),new Uint8Array(8),2),/length/);
});

test('editor range transport never serializes scratch and validates response length',async()=>{
    const original=globalThis.fetch,expected=Uint8Array.of(1,2,3,4);let bad=false;
    globalThis.fetch=async(_,options)=>{const data=JSON.parse(options.body).data;assert.equal(data.scratch,undefined);assert.equal(data.range.length,4);
        return new Response(expected,{headers:{'content-type':'application/octet-stream','content-length':bad?'5':'4','x-webgpu-texture-version':'v','x-webgpu-texture-bytes':'4'}});};
    try{const data={range:{offset:0,length:4},scratch:new Uint8Array(8)};const result=await projectRequest('textureCacheRead',data);assert.deepEqual(result.bytes,expected);assert.equal(result.scratchReused,true);assert.equal(result.bytes.buffer.byteLength,8);bad=true;await assert.rejects(projectRequest('textureCacheRead',{...data,scratch:new Uint8Array(8)}),/Invalid texture cache range/);}finally{globalThis.fetch=original;}
});

test('actual resource Worker returns ownership of the same bounded raster backing across bands',async()=>{
    const jobs=new VisualChunkJobs({module:new URL('./helpers/raster-band-fixture.js',import.meta.url),exportName:'prepareAssetTask',resolve:()=>null,workers:1,maxBytes:RGBA_BAND_BYTES,workerFactory:()=>new BrowserWorkerAdapter(new URL('../src/streaming/chunk-worker.js',import.meta.url))});
    const submit=(input,transfer=[],maxBytes=RGBA_BAND_BYTES)=>jobs.submit(0,0,{chunkSize:1,input,transfer,maxBytes,traceTiming:input.kind==='rasterRead'});
    try{const bytes=Uint8Array.of(1);await submit({kind:'rasterOpen',bytes,mime:'image/jpeg',maxBytes:4096*19*4},[bytes.buffer]);let scratch=new Uint8Array(RGBA_BAND_BYTES);
        for(const [y,rows] of [[0,16],[16,3]]){const prior=scratch.buffer,pending=submit({kind:'rasterRead',y,rows,scratch},[prior]);assert.equal(prior.byteLength,0);const result=await pending;assert.equal(result.bytes,RGBA_BAND_BYTES);assert.ok(Object.values(result.transportTiming).every(Number.isFinite));assert.ok(result.transportTiming.workerHandlerMs>=result.workerMs-.01);assert.equal(result.payload.byteLength,rows*4096*4);for(let r=0;r<rows;r++)assert.equal(result.payload[r*4096*4],y+r);scratch=new Uint8Array(result.payload.buffer);}
        await submit({kind:'rasterClose'},[],1);assert.equal(jobs.report().created,1);assert.equal(jobs.active,0);
    }finally{jobs.close();}
});

test('small BC7 mip levels share a bounded command encoder without skipping or reordering levels',async()=>{
 const submissions=[],ranges=[];let fences=0,now=0;const device={pushErrorScope(){},async popErrorScope(){return null;},createCommandEncoder(){return {finish(){return {};}};},queue:{submit(){submissions.push(1);},async onSubmittedWorkDone(){fences++;}}};
 const tm=new TextureManager(device,{});tm.generateMips=(encoder,staging,end,format,normal,first)=>{ranges.push([first,end]);now+=1;};
 const work=new CooperativeWork({clock:{fps:60}},{now:()=>now,yieldTask:async()=>{}}),levels=Array.from({length:13},(_,i)=>({width:4096>>i,height:4096>>i}));
 await tm.generateBC7Mips({},levels,{name:'rgba8unorm',bw:1,bh:1,bytes:4},false,work);
 assert.deepEqual(ranges.flatMap(([first,end])=>Array.from({length:end-first},(_,i)=>first+i)),Array.from({length:12},(_,i)=>i+1));
 assert.ok(submissions.length<12);assert.equal(fences,submissions.length);
 for(const [first,end] of ranges)if(end-first>1)assert.ok(levels.slice(first,end).reduce((n,l)=>n+l.width*l.height*4,0)<=RGBA_BAND_BYTES);
});

test('BC7 mip generation backs off grouping on slow fences',async()=>{
 let now=0;const ranges=[],device={pushErrorScope(){},async popErrorScope(){return null;},createCommandEncoder(){return {finish(){return {};}};},queue:{submit(){},async onSubmittedWorkDone(){now+=40;}}};
 const tm=new TextureManager(device,{});tm.generateMips=(encoder,staging,end,format,normal,first)=>ranges.push([first,end]);
 const work=new CooperativeWork({clock:{fps:60}},{now:()=>now,yieldTask:async()=>{}}),levels=Array.from({length:13},(_,i)=>({width:4096>>i,height:4096>>i}));
 await tm.generateBC7Mips({},levels,{name:'rgba8unorm',bw:1,bh:1,bytes:4},false,work);
 assert.equal(ranges.length,12);assert.ok(ranges.every(([a,b])=>b===a+1));
});

test('KTX writes adapt to a slow native start without copies, gaps or reordering',async()=>{
    const data=Uint8Array.from({length:262144},(_,i)=>i%251),band={bytes:262144,fast:0};
    let now=0,calls=0,offset=0,yields=0;const lengths=[];
    const work=new CooperativeWork({clock:{fps:60}},{now:()=>now,yieldTask:async()=>{},normalYieldTask:async()=>{yields++;}}),tm=new TextureManager({},{});
    const writer={async write(bytes){assert.equal(bytes.buffer,data.buffer);assert.equal(bytes.byteOffset,offset%data.length);assert.deepEqual(bytes,data.subarray(bytes.byteOffset,bytes.byteOffset+bytes.length));offset+=bytes.length;lengths.push(bytes.length);now+=calls++===0?12:.1;}};
    await tm.writeBC7Band(writer,data,work,band);await tm.writeBC7Band(writer,data,work,band);
    assert.deepEqual(lengths,[131072,65536,65536,65536,65536,65536,65536]);assert.equal(offset,data.length*2);assert.equal(yields,5);
    assert.equal(work.textureTransfers.ktxReductions,1);assert.equal(work.textureTransfers.ktxWrites,7);assert.equal(work.report().maxOperation.ms,12);
});

// A native Worker message is already a task boundary. Keep the forced yield
// for direct reads; preserve the same bands, cancellation and CPU budget.
test('regional Worker avoids extra fast-band task yields and preserves bounded ownership',async()=>{
    const original=globalThis.Worker;
    globalThis.Worker=BrowserWorkerAdapter;
    const renderer={};
    renderer.assetJobs=new VisualChunkJobs({module:new URL('./helpers/raster-band-fixture.js',import.meta.url),exportName:'prepareAssetTask',resolve:()=>null,workers:1,maxBytes:RGBA_BAND_BYTES,workerFactory:()=>new BrowserWorkerAdapter(new URL('../src/streaming/chunk-worker.js',import.meta.url))});
    const bytes=Uint8Array.of(255,216,255,192,0,8,8,0,19,16,0,1);
    let bands=0,yields=0;
    const work=new CooperativeWork({renderer,running:true,clock:{fps:60}},{now:()=>0,yieldTask:async()=>{yields++;}});
    renderer.textureManager={supportsNativeMips:()=>true,supportsBC7:()=>true,async compressedRasterAsync(w,h,data,mime,decode,options,work){
        await decode.regions(data,mime,{work,maxBytes:w*h*4},async(p,y,rows)=>{bands++;assert.equal(p.length,w*rows*4);for(let r=0;r<rows;r++)assert.equal(p[r*w*4],y+r);});return true;
    }};
    try{assert.equal(await loadRasterTexture(renderer,bytes,'image/jpeg',{},work),true);assert.equal(bands,2);assert.equal(yields,0);assert.equal(work.decodedReserved,0);assert.equal(work.inputReserved,0);assert.equal(renderer.assetJobs,null);assert.ok(work.texturePreparation.slowestRasterRead.transportTiming);}
    finally{renderer.assetJobs?.close();globalThis.Worker=original;}
});

test('regional upload reuses the real Worker transfer before the previous GPU fence',async()=>{
    const original=globalThis.Worker;globalThis.Worker=BrowserWorkerAdapter;
    const renderer={},jobs=renderer.assetJobs=new VisualChunkJobs({module:new URL('./helpers/raster-band-fixture.js',import.meta.url),exportName:'prepareAssetTask',resolve:()=>null,workers:1,maxBytes:RGBA_BAND_BYTES,workerFactory:()=>new BrowserWorkerAdapter(new URL('../src/streaming/chunk-worker.js',import.meta.url))});
    const bytes=Uint8Array.of(255,216,255,192,0,8,8,0,19,16,0,1),width=4096,row=width*4,output=new Uint8Array(row*19);
    let pending=0,fences=0,bands=0;
    const tm=new TextureManager({pushErrorScope(){},async popErrorScope(){return null;},queue:{writeTexture(target,data){output.set(data,target.origin[1]*row);pending+=data.length;assert.ok(pending<=RGBA_BAND_BYTES);},async onSubmittedWorkDone(){pending=0;fences++;}}},{});
    const work=new CooperativeWork({renderer,running:true,clock:{fps:60}},{now:()=>0,yieldTask:async()=>{}});
    renderer.textureManager={supportsNativeMips:()=>true,supportsBC7:()=>true,async compressedRasterAsync(w,h,data,mime,decode,options,work){
        const band={bytes:RGBA_BAND_BYTES/2,fast:0};let previous;
        await decode.regions(data,mime,{work,maxBytes:w*h*4},async(p,y,rows)=>{
            if(bands++){assert.equal(previous.byteLength,0);assert.equal(pending,RGBA_BAND_BYTES);assert.equal(fences,0);}
            previous=p.buffer;
            await tm.uploadBC7Raster({},p,w,rows,work,y,band,{deferFence:true});
        });
        await tm.flushBC7Raster(work,band);return true;
    }};
    try{
        assert.equal(await loadRasterTexture(renderer,bytes,'image/jpeg',{},work),true);
        assert.equal(bands,2);assert.equal(fences,2);assert.equal(pending,0);assert.equal(jobs.report().created,1);
        for(let r=0;r<19;r++)assert.ok(output.subarray(r*row,(r+1)*row).every(v=>v===r));
        assert.equal(work.peakDecodedReserved,output.length+2*RGBA_BAND_BYTES);assert.equal(work.decodedReserved,0);assert.equal(work.inputReserved,0);assert.equal(renderer.assetJobs,null);
    }finally{jobs.close();globalThis.Worker=original;}
});

// Real SHA-256 in the existing asset worker, not a mock digest. The view
// has unrelated bytes on both sides and must never detach its GLB backing.
test('BC7 digest worker preserves cache identity, cooperative copy and input ownership',async()=>{
    const {ResourcePolicy}=await import('../src/gpu/resource-policy.js');
    const original=globalThis.Worker;let transfers=0,created=0;
    globalThis.Worker=class extends BrowserWorkerAdapter{
        constructor(url){super(url);created++;}
        postMessage(message,transfer){assert.equal(message.input.kind,'sha256');assert.equal(transfer.length,1);assert.equal(transfer[0].byteLength,message.input.bytes.byteLength);super.postMessage(message,transfer);assert.equal(transfer[0].byteLength,0);transfers++;}
    };
    const renderer={resourcePolicy:new ResourcePolicy({bytes:0},4)},engine={renderer,running:true,clock:{fps:60}};
    const backing=new Uint8Array(2*RGBA_BAND_BYTES+49).fill(171),bytes=backing.subarray(17,backing.length-11);
    bytes.set([255,216,255,192,0,8,8,0,4,0,4,1]);
    const expected=await crypto.subtle.digest('SHA-256',bytes),before=backing.slice();
    let now=0,yields=0;
    const work=new CooperativeWork(engine,{now:()=>now+=2,yieldTask:async()=>{yields++;}});
    work.adjustInputBytes(backing.byteLength);
    renderer.textureManager={supportsNativeMips:()=>true,supportsBC7:()=>true,async compressedRasterAsync(w,h,data,mime,decode,options,work){
        assert.equal(w,4);assert.equal(h,4);return decode.digest(data,work);
    }};
    try{
        assert.deepEqual(await loadRasterTexture(renderer,bytes,'image/jpeg',{},work),expected);
        assert.deepEqual(backing,before);assert.equal(created,1);assert.equal(transfers,1);
        assert.equal(work.texturePreparation.hashWorkerJobs,1);assert.equal(work.texturePreparation.hashCopyBytes,bytes.byteLength);
        assert.equal(work.texturePreparation.hashDirectJobs,0);assert.equal(work.texturePreparation.transferredBytes,32);
        assert.equal(work.report().stages.textureSourceCopy.calls,3);assert.equal(work.report().stages.textureHashDispatch.calls,1);assert.ok(yields>0);
        assert.equal(work.peakInputReserved,backing.byteLength+bytes.byteLength);assert.equal(work.inputReserved,backing.byteLength);
        assert.equal(renderer.assetJobs,null);assert.equal(renderer.assetTask,null);
    }finally{work.releaseInput();renderer.assetJobs?.close();globalThis.Worker=original;}
    assert.equal(renderer.resourcePolicy.pendingImportBytes,0);
});

test('BC7 digest preserves direct cache lookup if temporary input copy cannot fit',async()=>{
    const {ResourcePolicy}=await import('../src/gpu/resource-policy.js');
    const original=globalThis.Worker;globalThis.Worker=class{constructor(){throw Error('unexpected worker');}};
    const renderer={resourcePolicy:new ResourcePolicy({bytes:0},4)},work=new CooperativeWork({renderer,clock:{fps:60}});
    const bytes=Uint8Array.of(255,216,255,192,0,8,8,0,4,0,4,1),expected=await crypto.subtle.digest('SHA-256',bytes);
    renderer.textureManager={supportsNativeMips:()=>true,supportsBC7:()=>true,async compressedRasterAsync(w,h,data,mime,decode,options,work){return decode.digest(data,work);}};
    work.adjustInputBytes(renderer.resourcePolicy.streamingSourceBudget());
    try{
        assert.deepEqual(await loadRasterTexture(renderer,bytes,'image/jpeg',{},work),expected);
        assert.equal(work.texturePreparation.hashDirectJobs,1);assert.equal(work.texturePreparation.hashBudgetFallbacks,1);
        assert.equal(work.peakInputReserved,renderer.resourcePolicy.streamingSourceBudget());assert.equal(renderer.assetJobs,undefined);
    }finally{work.releaseInput();globalThis.Worker=original;}
    assert.equal(renderer.resourcePolicy.pendingImportBytes,0);
});

test('BC7 digest cancellation releases input copy before dispatch and during worker job',async()=>{
    const {ResourcePolicy}=await import('../src/gpu/resource-policy.js');
    const original=globalThis.Worker;
    try{
        for(const duringWorker of [false,true]){
            const renderer={resourcePolicy:new ResourcePolicy({bytes:0},4)},engine={renderer,running:true,clock:{fps:60}};
            let now=0,created=0,terminated=0,work;
            globalThis.Worker=class extends BrowserWorkerAdapter{
                constructor(url){super(url);created++;}
                postMessage(message,transfer){super.postMessage(message,transfer);work.abort(Error('cancel digest'));}
                terminate(){terminated++;super.terminate();}
            };
            work=new CooperativeWork(engine,{now:()=>duringWorker?0:now+=4,yieldTask:async()=>{if(!duringWorker)work.abort(Error('cancel copy'));}});
            const bytes=new Uint8Array(RGBA_BAND_BYTES+1);bytes.set([255,216,255,192,0,8,8,0,4,0,4,1]);
            renderer.textureManager={supportsNativeMips:()=>true,supportsBC7:()=>true,async compressedRasterAsync(w,h,data,mime,decode,options,work){return decode.digest(data,work);}};
            await assert.rejects(loadRasterTexture(renderer,bytes,'image/jpeg',{},work),/cancel|abort/i);
            assert.equal(work.inputReserved,0);assert.equal(renderer.resourcePolicy.pendingImportBytes,0);assert.equal(bytes.byteLength,RGBA_BAND_BYTES+1);
            assert.equal(created,duringWorker?1:0);assert.equal(terminated,created);assert.ok(!renderer.assetTask);assert.ok(!renderer.assetJobs);
        }
    }finally{globalThis.Worker=original;}
});

test('GLB scoped digest reuses the serialized resource worker for regional decode',async()=>{
    const original=globalThis.Worker;globalThis.Worker=BrowserWorkerAdapter;
    const renderer={},engine={renderer,running:true,clock:{fps:60},_activeGLBImports:new Set()};
    const work=new CooperativeWork(engine,{now:()=>0,yieldTask:async()=>{}});engine._activeGLBImports.add(work);
    const jobs=renderer.assetJobs=new VisualChunkJobs({module:new URL('./helpers/raster-band-fixture.js',import.meta.url),exportName:'prepareAssetTask',resolve:()=>null,workers:1,maxBytes:RGBA_BAND_BYTES,workerFactory:()=>new BrowserWorkerAdapter(new URL('../src/streaming/chunk-worker.js',import.meta.url))});
    const bytes=Uint8Array.of(255,216,255,192,0,8,8,0,19,16,0,1);let bands=0;
    renderer.textureManager={supportsNativeMips:()=>true,supportsBC7:()=>true,async compressedRasterAsync(w,h,data,mime,decode,options,work){
        const expected=await crypto.subtle.digest('SHA-256',data);
        assert.deepEqual(await decode.digest(data,work),expected);assert.equal(renderer.assetJobs,jobs);assert.equal(jobs.report().created,1);
        await decode.regions(data,mime,{work,maxBytes:w*h*4},async()=>{bands++;});return true;
    }};
    try{assert.equal(await loadRasterTexture(renderer,bytes,'image/jpeg',{},work),true);assert.equal(bands,2);assert.equal(jobs.report().created,1);assert.equal(renderer.assetJobs,null);assert.equal(work.inputReserved,0);assert.equal(work.decodedReserved,0);}
    finally{jobs.close();globalThis.Worker=original;}
});

test('full default-stream read returns the existing scratch view without allocating another view',async()=>{
    const scratch=new Uint8Array(4),stream=new ReadableStream({start(c){c.enqueue(Uint8Array.of(1,2));c.enqueue(Uint8Array.of(3,4));c.close();}});
    const bytes=await readTextureBytes(stream,scratch,4);assert.equal(bytes,scratch);assert.deepEqual([...bytes],[1,2,3,4]);
});

test('delayed raster message yields at normal priority before consuming and cancels without retained buffers',async()=>{
    const previous=globalThis.Worker;globalThis.Worker=BrowserWorkerAdapter;
    const renderer={},bytes=Uint8Array.of(255,216,255,192,0,8,8,0,19,16,0,1);
    class DelayedWorker extends BrowserWorkerAdapter{
        postMessage(message,transfer){
            if(message.input?.kind==='rasterRead'){
                const receive=this.onmessage;this.onmessage=event=>{this.onmessage=receive;setTimeout(()=>this.onmessage?.(event),25);};
            }
            super.postMessage(message,transfer);
        }
    }
    try{
        for(const cancel of [false,true]){
            let yields=0,bands=0,work;
            renderer.assetJobs=new VisualChunkJobs({module:new URL('./helpers/raster-band-fixture.js',import.meta.url),exportName:'prepareAssetTask',resolve:()=>null,workers:1,maxBytes:RGBA_BAND_BYTES,workerFactory:()=>new DelayedWorker(new URL('../src/streaming/chunk-worker.js',import.meta.url))});
            work=new CooperativeWork({renderer,running:cancel,clock:{fps:60}},{now:()=>0,yieldTask:async()=>{},normalYieldTask:async()=>{yields++;if(cancel)work.abort(Error('cancel handoff'));}});
            renderer.textureManager={supportsNativeMips:()=>true,supportsBC7:()=>true,async compressedRasterAsync(w,h,data,mime,decode,options,work){
                await decode.regions(data,mime,{work,maxBytes:w*h*4},async(p,y,rows)=>{bands++;assert.equal(p.length,w*rows*4);assert.ok(yields>=bands);});return true;
            }};
            const pending=loadRasterTexture(renderer,bytes,'image/jpeg',{},work);
            if(cancel){await assert.rejects(pending,/cancel handoff/);assert.equal(bands,0);assert.equal(yields,1);}
            else{assert.equal(await pending,true);assert.equal(bands,2);assert.equal(yields,2);}
            assert.equal(work.texturePreparation.rasterSlowHandoffs,yields);assert.equal(work.decodedReserved,0);assert.equal(work.inputReserved,0);assert.equal(renderer.assetJobs,null);
        }
    }finally{renderer.assetJobs?.close();globalThis.Worker=previous;}
});

test('BC7 band timing and mapped range lifetime survive slow maps and sink errors',async()=>{
    const {compressBC7}=await import('../src/gpu/bc7.js');
    const oldUsage=globalThis.GPUBufferUsage,oldMode=globalThis.GPUMapMode;
    globalThis.GPUBufferUsage={STORAGE:1,COPY_SRC:2,COPY_DST:4,MAP_READ:8,UNIFORM:16};globalThis.GPUMapMode={READ:1};
    try{for(const fail of [false,true]){
        let now=0,mapped=false,maps=0,unmaps=0;const live=new Set(),bands=[];let params;
        const resources={buffer(label,size){const b={label,size,async mapAsync(mode,offset,bytes){assert.equal(mapped,false);assert.ok(bytes<=size);mapped=true;now+=++maps===1?105:5;},getMappedRange(offset,bytes){assert.equal(mapped,true);now+=.5;return new Uint8Array(bytes).fill(maps).buffer;},unmap(){assert.equal(mapped,true);mapped=false;unmaps++;now+=.25;}};live.add(b);return b;},release(b){assert.equal(mapped,false);assert.ok(live.delete(b));}};
        const device={pushErrorScope(){},async popErrorScope(){return null;},limits:{maxBufferSize:262144,maxStorageBufferBindingSize:262144,maxComputeWorkgroupsPerDimension:65535},queue:{writeBuffer(b,o,p){params=[...p];},submit(){now+=1;},async onSubmittedWorkDone(){assert.equal(mapped,false);}},createBindGroup(){return {};},createCommandEncoder(){return {beginComputePass(){return {setPipeline(){},setBindGroup(){},dispatchWorkgroups(){},end(){}};},copyBufferToBuffer(){},finish(){return {};}};}};
        const work=new CooperativeWork({clock:{fps:60}},{now:()=>now,yieldTask:async()=>{}}),manager={device,resources,async bc7Pipeline(){return {getBindGroupLayout(){return {};}};}};
        const run=()=>compressBC7(manager,{format:'rgba8unorm',createView(){return {};}},[{width:1024,height:1024},{width:4,height:4}],work,async(i,o,data)=>{assert.ok(mapped);bands.push([i,o,data.length,params[0],params[1],data[0]]);now+=2;if(fail)throw Error('sink failure');});
        if(fail)await assert.rejects(run(),/sink failure/);else await run();
        const s=work.report().textureTransfers.bc7;
        assert.equal(s.bands,fail?1:5);assert.equal(s.mapOver100Ms,1);assert.equal(s.worstMap.mip,1);assert.equal(s.worstMap.waitMs,105);assert.equal(s.rangeMs,maps*.5);assert.equal(s.sinkMs,maps*2);assert.equal(s.unmapMs,maps*.25);assert.equal(unmaps,maps);assert.equal(live.size,0);assert.equal(work.decodedReserved,0);
        if(!fail)assert.deepEqual(bands.map(x=>x.slice(0,3)),[[1,0,16],[0,0,262144],[0,262144,262144],[0,524288,262144],[0,786432,262144]]);
    }}finally{if(oldUsage===undefined)delete globalThis.GPUBufferUsage;else globalThis.GPUBufferUsage=oldUsage;if(oldMode===undefined)delete globalThis.GPUMapMode;else globalThis.GPUMapMode=oldMode;}
});

// The call ceiling is independent of the existing queue/scratch allowance.
test('RGBA upload hardware ceiling preserves bytes and bounded pending data at 4K',async()=>{
    assert.equal(rgbaUploadBandBytes(4,16),131072);assert.equal(rgbaUploadBandBytes(16,4),131072);
    assert.equal(rgbaUploadBandBytes(8,6),262144);assert.equal(rgbaUploadBandBytes(null,null),262144);
    const width=4096,height=65,row=width*4,data=new Uint8Array(row*height);
    for(let y=0;y<height;y++)data.fill(y,y*row,(y+1)*row);
    const descriptor=Object.getOwnPropertyDescriptor(globalThis,'navigator');
    Object.defineProperty(globalThis,'navigator',{configurable:true,value:{hardwareConcurrency:8}});
    try{for(const memoryHint of [4,16]){
        let pending=0,max=0,calls=0;const output=new Uint8Array(data.length);
        const tm=new TextureManager({pushErrorScope(){},async popErrorScope(){return null;},queue:{writeTexture(target,bytes){output.set(bytes,target.origin[1]*row);pending+=bytes.length;assert.ok(pending<=RGBA_BAND_BYTES);max=Math.max(max,bytes.length);calls++;},async onSubmittedWorkDone(){pending=0;}}},{});
        const work=new CooperativeWork({renderer:{resourcePolicy:{plan:{memoryHint}}},clock:{fps:60}},{now:()=>0,yieldTask:async()=>{}});
        await tm.uploadBC7Raster({},data,width,height,work,0,{bytes:RGBA_BAND_BYTES,fast:8});
        assert.deepEqual(output,data);assert.equal(pending,0);assert.equal(max,memoryHint===4?131072:262144);assert.equal(work.textureTransfers.rgbaMaxWriteBytes,max);assert.equal(calls,memoryHint===4?9:5);
    }}finally{if(descriptor)Object.defineProperty(globalThis,'navigator',descriptor);else delete globalThis.navigator;}
});

test('large constrained raster yields before open and first read on existing Worker and releases on abort',async()=>{
    const previous=globalThis.Worker,descriptor=Object.getOwnPropertyDescriptor(globalThis,'navigator');
    Object.defineProperty(globalThis,'navigator',{configurable:true,value:{deviceMemory:4,hardwareConcurrency:4}});
    globalThis.Worker=BrowserWorkerAdapter;
    try{for(const cancel of [false,true]){
        let yields=0,reads=0,opened=0,work;const renderer={};
        class ObservedWorker extends BrowserWorkerAdapter{postMessage(message,transfer){if(message.input?.kind==='rasterOpen'){assert.ok(yields>=1);opened++;}if(message.input?.kind==='rasterRead'&&!reads){assert.ok(yields>=2);}super.postMessage(message,transfer);}}
        renderer.assetJobs=new VisualChunkJobs({module:new URL('./helpers/raster-band-fixture.js',import.meta.url),exportName:'prepareAssetTask',resolve:()=>null,workers:1,maxBytes:RGBA_BAND_BYTES,workerFactory:()=>new ObservedWorker(new URL('../src/streaming/chunk-worker.js',import.meta.url))});
        work=new CooperativeWork({renderer,clock:{fps:60}},{now:()=>0,yieldTask:async()=>{},normalYieldTask:async()=>{if(++yields===2&&cancel)work.abort(Error('cancel before first band'));}});
        const bytes=Uint8Array.of(255,216,255,192,0,8,8,4,0,16,0,1);
        renderer.textureManager={supportsNativeMips:()=>true,supportsBC7:()=>true,async compressedRasterAsync(w,h,data,mime,decode,options,work){
            assert.equal(w,4096);assert.equal(h,1024);
            await decode.regions(data,mime,{work,maxBytes:w*h*4},async(p,y,rows)=>{reads++;assert.equal(p.length,w*rows*4);assert.equal(p[0],Math.min(y,255));});return true;
        }};
        try{const task=loadRasterTexture(renderer,bytes,'image/jpeg',{},work);if(cancel)await assert.rejects(task,/cancel before first band/);else assert.equal(await task,true);
            assert.equal(opened,1);assert.equal(reads,cancel?0:64);assert.ok(work.texturePreparation.slowestRasterOpen.transportTiming);assert.equal(work.inputReserved,0);assert.equal(work.decodedReserved,0);assert.equal(renderer.assetJobs,null);
        }finally{renderer.assetJobs?.close();}
    }}finally{globalThis.Worker=previous;if(descriptor)Object.defineProperty(globalThis,'navigator',descriptor);else delete globalThis.navigator;}
});
