import test from 'node:test';
import assert from 'node:assert/strict';
import {readTextureBytes,RGBA_BAND_BYTES} from '../src/assets/texture-transfer.js';
import {TextureManager} from '../src/gpu/textures.js';
import {CooperativeWork} from '../src/core/cooperative-work.js';
import {VisualChunkJobs} from '../src/streaming/chunk-jobs.js';
import {BrowserWorkerAdapter} from './helpers/browser-worker.js';
import {projectRequest} from '../editor/projects.js';

test('adaptive RGBA upload covers every row exactly, backs off after slow calls and bounds outstanding bytes',async()=>{
    const width=4096,height=81,row=width*4,data=Uint8Array.from({length:row*height},(_,i)=>Math.floor(i/row)%251);
    let now=0,calls=0,nextRow=11,pending=0,maxPending=0;const lengths=[];
    const device={queue:{writeTexture(target,bytes,layout,size){
        assert.equal(target.origin[1],nextRow);assert.equal(layout.bytesPerRow,row);assert.equal(size[0],width);assert.equal(bytes.length,size[1]*row);assert.equal(bytes.buffer,data.buffer);
        for(let y=0;y<size[1];y++)assert.equal(bytes[y*row],(nextRow-11+y)%251);
        nextRow+=size[1];pending+=bytes.length;maxPending=Math.max(maxPending,pending);lengths.push(bytes.length);now+=calls++===0?12:.1;
    },async onSubmittedWorkDone(){pending=0;}}};
    const tm=new TextureManager(device,{}),work=new CooperativeWork({clock:{fps:60}},{now:()=>now,yieldTask:async()=>{}});
    await tm.uploadBC7Raster({},data,width,height,work,11);
    assert.equal(nextRow,11+height);assert.equal(lengths[0],131072);assert.equal(lengths[1],65536);assert.ok(maxPending<=RGBA_BAND_BYTES);
    assert.equal(work.report().stages.textureRGBAUpload.maxMs,12);assert.ok(work.maxSliceMs>=12&&work.maxSliceMs<32);assert.ok(work.yields>0);assert.equal(work.textureTransfers.rgbaReductions,1);assert.ok(work.textureTransfers.rgbaGrowths>0);
});

test('adaptive upload reports an indivisible driver stall honestly and aborts before another write',async()=>{
    let now=0,calls=0;const work=new CooperativeWork({clock:{fps:60}},{now:()=>now,yieldTask:async()=>{work.abort(Error('cancelled'));}});
    const tm=new TextureManager({queue:{writeTexture(){calls++;now+=37;},async onSubmittedWorkDone(){}}},{});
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
    const submit=(input,transfer=[],maxBytes=RGBA_BAND_BYTES)=>jobs.submit(0,0,{chunkSize:1,input,transfer,maxBytes});
    try{const bytes=Uint8Array.of(1);await submit({kind:'rasterOpen',bytes,mime:'image/jpeg',maxBytes:4096*19*4},[bytes.buffer]);let scratch=new Uint8Array(RGBA_BAND_BYTES);
        for(const [y,rows] of [[0,16],[16,3]]){const prior=scratch.buffer,pending=submit({kind:'rasterRead',y,rows,scratch},[prior]);assert.equal(prior.byteLength,0);const result=await pending;assert.equal(result.bytes,RGBA_BAND_BYTES);assert.equal(result.payload.byteLength,rows*4096*4);for(let r=0;r<rows;r++)assert.equal(result.payload[r*4096*4],y+r);scratch=new Uint8Array(result.payload.buffer);}
        await submit({kind:'rasterClose'},[],1);assert.equal(jobs.report().created,1);assert.equal(jobs.active,0);
    }finally{jobs.close();}
});
