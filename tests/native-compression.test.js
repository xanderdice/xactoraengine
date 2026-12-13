import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {deflateSync} from 'node:zlib';
import {writeBC7KTX2} from '../src/gpu/bc7.js';
import {parseKTX2,textureFormat,levelBytes,TextureManager} from '../src/gpu/textures.js';
import {texturePageLayout,texturePageRange} from '../src/assets/texture-pages.js';
import {preparePNGPages} from '../tools/texture-page-worker.js';
import {Resources} from '../src/gpu/resources.js';
import {CooperativeWork} from '../src/core/cooperative-work.js';
import {ResourcePolicy} from '../src/gpu/resource-policy.js';

function chain(width,height,srgb=false){const format=textureFormat(srgb?146:145),levels=[];for(;;){const data=new Uint8Array(levelBytes(format,width,height));for(let i=0;i<data.length;i+=16)data[i]=64;levels.push({width,height,data});if(width===1&&height===1)break;width=Math.max(1,width>>1);height=Math.max(1,height>>1);}return {format,levels};}
test('BC7 KTX2 roundtrip includes every native mip and aligned offsets',()=>{for(const srgb of [false,true]){const source=chain(16,8,srgb),bytes=writeBC7KTX2(source),p=parseKTX2(bytes),v=new DataView(bytes.buffer);assert.equal(p.width,16);assert.equal(p.height,8);assert.equal(p.vk,srgb?146:145);assert.equal(p.supercompression,0);assert.deepEqual(p.levels,source.levels);for(let i=0;i<p.levels.length;i++)assert.equal(v.getBigUint64(80+i*24,true)%16n,0n);}const f=textureFormat(145);let bytes=0;for(let w=4096;w>=1;w>>=1)bytes+=levelBytes(f,w,w);assert.equal(bytes*3,67108944);});
function pngChunk(type,body){const name=Buffer.from(type),head=Buffer.alloc(8),tail=Buffer.alloc(4);head.writeUInt32BE(body.length);name.copy(head,4);let crc=0xffffffff;for(const b of Buffer.concat([name,body])){crc^=b;for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}tail.writeUInt32BE((crc^0xffffffff)>>>0);return Buffer.concat([head,body,tail]);}
test('paged PNG preparation preserves all RGBA samples across tile boundaries and bounds memory',async t=>{const dir=await mkdtemp(join(tmpdir(),'xe-pages-'));t.after(()=>rm(dir,{recursive:true,force:true}));const w=9,h=7,ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(w);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=6;const rows=Buffer.alloc((w*4+1)*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let c=0;c<4;c++)rows[y*(w*4+1)+1+x*4+c]=(x*13+y*17+c*33)%256;const original=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),pngChunk('IHDR',ihdr),pngChunk('IDAT',deflateSync(rows)),pngChunk('IEND',Buffer.alloc(0))]),source=join(dir,'source.png'),target=join(dir,'pages.rgba');await writeFile(source,original);await assert.rejects(preparePNGPages({source,target,tileSize:4,maxDecodedBytes:1}),/budget/);const m=await preparePNGPages({source,target,tileSize:4,maxDecodedBytes:1048576});const layout=texturePageLayout(w,h,4),tiles=await readFile(target);assert.equal(tiles.length,layout.bytes);assert.equal(m.width,w);assert.equal(m.height,h);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const range=texturePageRange(layout,x>>2,y>>2),offset=range.offset+((y%4)*4+x%4)*4;assert.deepEqual(tiles.subarray(offset,offset+4),rows.subarray(y*(w*4+1)+1+x*4,y*(w*4+1)+5+x*4));}assert.deepEqual(await readFile(source),original);});

test('cached native BC7 admits three 4K maps at mip zero in 96 MiB, without decoding or encoding (GPU double)',async()=>{globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2,COPY_SRC:4,RENDER_ATTACHMENT:8};let uploads=0;const d={features:new Set(['texture-compression-bc']),limits:{maxTextureDimension2D:8192},createTexture(desc){return {...desc,width:desc.size[0],height:desc.size[1],destroy(){}};},pushErrorScope(){},async popErrorScope(){return null;},queue:{writeTexture(){uploads++;},async onSubmittedWorkDone(){}}};const r=new Resources(d),policy=new ResourcePolicy(r,4),tm=new TextureManager(d,r);tm.budgetBytes=policy.plan.textureBudget;const w=new CooperativeWork({renderer:{resourcePolicy:policy,resources:r},clock:{fps:60}}),owner={};for(let i=0;i<3;i++){const colorSpace=i?'linear':'srgb',data=writeBC7KTX2(chain(4096,4096,!i));const h=await tm.compressedRasterAsync(4096,4096,Uint8Array.of(i),'image/jpeg',()=>{throw Error('unexpected decode');},{owner,colorSpace,normal:i===1,cache:{read:async()=>data,...(i===2?{readRange:async()=>undefined}:{})}},w);assert.equal(h.baseMip,0);assert.equal(h.width,4096);assert.equal(h.height,4096);assert.equal(h.compressionCacheHit,true);assert.equal(w.decodedReserved,0);}assert.equal(tm.bytes,67108944);assert.ok(tm.bytes<96*1048576);assert.equal(uploads,39);tm.releaseOwner(owner);assert.equal(r.bytes,0);});

test('chunked buffer upload has bounded writes, task yields, padded tail and cancellation cleanup',async()=>{
 let now=0,yields=0,fences=0;const writes=[];const d={pushErrorScope(){},async popErrorScope(){return null;},createBuffer:({size,label})=>({size,label,data:new Uint8Array(size),destroy(){this.destroyed=true;}}),queue:{writeBuffer(b,offset,data,start=0,size=data.length-start){assert.ok(size<=256*1024);b.data.set(data.subarray(start,start+size),offset);writes.push(size);now+=2;},async onSubmittedWorkDone(){fences++;}}};
 const r=new Resources(d),engine={renderer:{resources:r},clock:{fps:60}},work=new CooperativeWork(engine,{now:()=>now,yieldTask:async()=>{yields++;}}),data=Uint8Array.from({length:800002},(_,i)=>i%251);
 const b=await r.bufferAsync('mesh indices',data,1,work,'meshUpload');assert.deepEqual(b.data.subarray(0,data.length),data);assert.deepEqual([...b.data.subarray(data.length)],[0,0]);assert.equal(writes.length,4);assert.equal(yields,2);assert.equal(work.report().stages.meshUpload.maxMs,2);assert.equal(r.inventory().categories.geometry,b.size);r.release(b);assert.equal(r.bytes,0);
 const abort=new CooperativeWork(engine,{now:()=>now,yieldTask:async()=>abort.abort(Error('cancel upload'))});await assert.rejects(r.bufferAsync('mesh vertices',data,1,abort),/cancel upload/);assert.equal(r.bytes,0);assert.equal(fences,1);
});

test('persistent BC7 range upload preserves exact bytes, bounded reservations, explicit mip restore and rollback',async t=>{
 const {readTextureRange}=await import('../tools/texture-cache-range.js');
 const dir=await mkdtemp(join(tmpdir(),'xe-bc7-ranges-'));t.after(()=>rm(dir,{recursive:true,force:true}));const path=join(dir,'source.ktx2'),source=chain(2048,1024);
 for(const [i,l] of source.levels.entries())for(let j=0;j<l.data.length;j++)l.data[j]=(i*19+j*31+(j>>>16))%251;
 const original=writeBC7KTX2(source);await writeFile(path,original);
 globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2,COPY_SRC:4,RENDER_ATTACHMENT:8};let copies=0,uploadBytes=0,failed=false,aborted=false,decodeCalls=0;
 const d={features:new Set(['texture-compression-bc']),limits:{maxTextureDimension2D:8192},createTexture(desc){return {...desc,width:desc.size[0],height:desc.size[1],destroy(){this.destroyed=true;}};},pushErrorScope(){},async popErrorScope(){return null;},createCommandEncoder(){return {copyTextureToTexture(a,b,size){assert.equal(a.mipLevel,b.mipLevel+1);assert.equal(size[0]%4,0);assert.equal(size[1]%4,0);copies++;},finish(){return {};}};},queue:{submit(){},writeTexture(target,data,layout,size){const base=Math.log2(2048/target.texture.width),l=source.levels[base+target.mipLevel],offset=target.origin[1]/4*layout.bytesPerRow;assert.ok(data.byteLength<=1048576);assert.equal(size[1]%4,0);assert.deepEqual(new Uint8Array(data),l.data.subarray(offset,offset+data.byteLength));uploadBytes+=data.byteLength;},async onSubmittedWorkDone(){}}};
 const r=new Resources(d),policy=new ResourcePolicy(r,4),tm=new TextureManager(d,r),engine={renderer:{resourcePolicy:policy,resources:r},clock:{fps:60}};tm.budgetBytes=policy.plan.textureBudget;
 const cache={readRange:async(key,signal,range)=>{signal.throwIfAborted();if(range.version&&failed)throw Error('range changed');const result=await readTextureRange(path,range);if(range.version&&aborted){aborted=false;active.abort(Error('cancel range'));}return result;}};
 let active=new CooperativeWork(engine);const owner={},decode=()=>{decodeCalls++;throw Error('unexpected decode');},load=()=>tm.compressedRasterAsync(2048,1024,Uint8Array.of(1),'image/jpeg',decode,{owner,colorSpace:'linear',cache},active);
 const h=await load(),resident=h.bytes;assert.equal(uploadBytes,resident);assert.equal(tm.report().sourceBytes,0);assert.equal(tm.report().diskSourceBytes,original.length);assert.equal(tm.report().diskPeakPendingBytes,1048576);assert.ok(h.source.levels.every(l=>!l.data));assert.equal(h.baseMip,0);assert.equal(decodeCalls,0);assert.equal(policy.pendingDecodedBytes,0);
 const old=h.texture;tm.setMip(h,1);await r.waitForRetirements();assert.ok(old.destroyed);assert.equal(copies,source.levels.length-1);assert.equal(h.width,1024);const low=h.texture,lowBytes=r.bytes;
 failed=true;await assert.rejects(tm.setMipAsync(h,0),/range changed/);assert.equal(h.texture,low);assert.equal(r.bytes,lowBytes);assert.equal(policy.pendingDecodedBytes,0);assert.equal(tm.report().diskPendingBytes,0);
 failed=false;assert.equal(await tm.setMipAsync(h,0),0);await r.waitForRetirements();assert.equal(r.bytes,resident);assert.equal(tm.report().sourceBytes,0);assert.ok(low.destroyed);
 tm.releaseOwner(owner);assert.equal(r.bytes,0);active=new CooperativeWork(engine);aborted=true;await assert.rejects(load(),/cancel range/);assert.equal(r.bytes,0);assert.equal(tm.handles.size,0);assert.equal(policy.pendingDecodedBytes,0);assert.equal(tm.report().diskPendingBytes,0);
 // Invalid range and stale generation are rejected by the actual disk reader.
 const header=await readTextureRange(path,{offset:0,length:80,maxBytes:original.length});await assert.rejects(readTextureRange(path,{offset:0,length:1048577,maxBytes:original.length}),/range/);await assert.rejects(readTextureRange(path,{offset:original.length,length:1,maxBytes:original.length}),/range/);await assert.rejects(readTextureRange(path,{offset:0,length:80,maxBytes:original.length,version:'stale'}),/changed/);
 const bad=original.slice();new DataView(bad.buffer).setBigUint64(80,80n,true);await writeFile(path,bad);active=new CooperativeWork(engine);await assert.rejects(load(),/KTX2|BC7/);assert.equal(r.bytes,0);assert.equal(policy.pendingDecodedBytes,0);assert.equal(decodeCalls,0);assert.equal(header.bytes.length,80);
});

test('read-only game preview serves bounded versioned BC7 ranges over actual HTTP',async t=>{
 const {mkdir}=await import('node:fs/promises'),{serveGamePreview}=await import('../tools/game-preview.js');
 const dir=await mkdtemp(join(tmpdir(),'xe-preview-ranges-')),root=join(dir,'package'),asset='assets/.xactora-textures/asset-test/image.ktx2';t.after(()=>rm(dir,{recursive:true,force:true}));await mkdir(join(root,'assets','.xactora-textures','asset-test'),{recursive:true});const data=writeBC7KTX2(chain(8,8));await writeFile(join(root,asset),data);
 const preview=await serveGamePreview(dir,root,[]);t.after(()=>preview.close());const url=new URL(asset,preview.url);
 const first=await fetch(url,{headers:{Range:'bytes=0-79'}});assert.equal(first.status,206);assert.equal(first.headers.get('content-range'),`bytes 0-79/${data.length}`);const tag=first.headers.get('etag');assert.ok(tag);assert.deepEqual(new Uint8Array(await first.arrayBuffer()),data.subarray(0,80));
 const rest=await fetch(url,{headers:{Range:`bytes=80-${data.length-1}`,'If-Range':tag}});assert.equal(rest.status,206);assert.deepEqual(new Uint8Array(await rest.arrayBuffer()),data.subarray(80));
 assert.equal((await fetch(url,{headers:{Range:'bytes=0-79','If-Range':'"stale"'}})).status,404);assert.equal((await fetch(url,{headers:{Range:'bytes=0-1048576'}})).status,404);assert.deepEqual(new Uint8Array(await (await fetch(url)).arrayBuffer()),data);await preview.close();
});

test('banded BC7 output is ordered by global mip/block coordinates and scratch is released on cancellation',async()=>{
 const {compressBC7,bc7KTX2Header,BC7_BAND_BYTES}=await import('../src/gpu/bc7.js');
 const levels=chain(512,516).levels.map(({width,height})=>({width,height})),format=textureFormat(145),{header,size,offsets}=bc7KTX2Header({format,levels});
 const block=(i,x,y)=>((i*23+x*17+y*31)%251),expected={format,levels:levels.map((l,i)=>{const cols=Math.ceil(l.width/4),rows=Math.ceil(l.height/4),data=new Uint8Array(cols*rows*16);for(let y=0;y<rows;y++)for(let x=0;x<cols;x++)data.fill(block(i,x,y),(y*cols+x)*16,(y*cols+x+1)*16);return {...l,data};})};
 globalThis.GPUBufferUsage={STORAGE:1,COPY_SRC:2,COPY_DST:4,MAP_READ:8,UNIFORM:16};globalThis.GPUMapMode={READ:1};let maxAllocation=0,maps=0,unmaps=0;
 const pipeline={getBindGroupLayout:()=>({})};
 const d={pushErrorScope(){},async popErrorScope(){return null;},limits:{maxBufferSize:1<<28,maxStorageBufferBindingSize:1<<27,maxComputeWorkgroupsPerDimension:65535},createBuffer({size}){maxAllocation=Math.max(maxAllocation,size);return {size,data:new Uint8Array(size),async mapAsync(){maps++;},getMappedRange(_o,n){return this.data.buffer.slice(0,n);},unmap(){unmaps++;},destroy(){}};},createBindGroup(desc){return desc.entries;},createCommandEncoder(){let group;return {beginComputePass(){return {setPipeline(){},setBindGroup(_,g){group=g;},dispatchWorkgroups(){const i=group[0].resource.logicalMip??group[0].resource.baseMipLevel,output=group[1].resource.buffer.data,params=new Uint32Array(group[2].resource.buffer.data.buffer),cols=Math.ceil(levels[i].width/4);for(let y=0;y<params[1];y++)for(let x=0;x<cols;x++)output.fill(block(i,x,y+params[0]+(group[0].resource.texture?.regionStart??0)/4),(y*cols+x)*16,(y*cols+x+1)*16);},end(){}};},copyBufferToBuffer(a,_x,b,_y,n){b.data.set(a.data.subarray(0,n));},copyBufferToTexture(src,dst,dimensions){const l=expected.levels[dst.mipLevel],row=Math.ceil(l.width/4)*16;assert.equal(dimensions[0],row/16*4);assert.equal(src.bytesPerRow,dimensions[1]===4?undefined:row);if(dimensions[1]>4)assert.equal(row%256,0);const offset=dst.origin[1]/4*row,n=dimensions[1]/4*row;assert.deepEqual(src.buffer.data.subarray(0,n),l.data.subarray(offset,offset+n));gpuBytes+=n;},finish(){return {};}};},queue:{writeBuffer(b,offset,data){b.data.set(new Uint8Array(data.buffer,data.byteOffset,data.byteLength),offset);},submit(){},async onSubmittedWorkDone(){}}};
 const r=new Resources(d),policy=new ResourcePolicy(r,4),engine={renderer:{resourcePolicy:policy,resources:r},clock:{fps:60}},manager={device:d,resources:r,bc7Pipeline:async()=>pipeline},texture={format:'rgba8unorm',createView:o=>o};
 const work=new CooperativeWork(engine,{yieldTask:async()=>{}}),out=new Uint8Array(size);out.set(header);let offset=header.length,calls=0;
 const result=await compressBC7(manager,texture,levels,work,async(i,local,data)=>{assert.equal(offset,offsets[i]+local);assert.ok(data.byteLength<=BC7_BAND_BYTES);out.set(data,offset);offset+=data.byteLength;calls++;});
 assert.equal(result,null);assert.equal(offset,size);assert.deepEqual(out,writeBC7KTX2(expected));const bc7=work.report().textureTransfers.bc7;assert.equal(bc7.bands,calls);assert.equal(bc7.bytes,size-header.length);assert.equal(bc7.maxBandBytes,BC7_BAND_BYTES-BC7_BAND_BYTES%(Math.ceil(levels[0].width/4)*16));assert.equal(bc7.worstMap.bytes,bc7.worstMap.blockRows*Math.ceil(bc7.worstMap.width/4)*16);assert.equal(bc7.mapWaitMs,work.waits.textureBC7MapWait.totalMs);assert.ok(calls>levels.length);assert.equal(maxAllocation,BC7_BAND_BYTES);assert.equal(work.peakDecodedReserved,BC7_BAND_BYTES);assert.equal(r.bytes,0);assert.equal(policy.pendingDecodedBytes,0);assert.equal(maps,unmaps);
 const cancelled=new CooperativeWork(engine,{yieldTask:async()=>{}});await assert.rejects(compressBC7(manager,texture,levels,cancelled,async()=>{cancelled.abort(Error('cancel compressed band'));cancelled.check();}),/cancel compressed band/);assert.equal(r.bytes,0);assert.equal(policy.pendingDecodedBytes,0);assert.equal(maps,unmaps);
 // Exercise the real cold importer with the same non-uniform block oracle.
 globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2,COPY_SRC:4,RENDER_ATTACHMENT:8};
 const scopes=[];let gpuFailure=null;
 Object.assign(d,{features:new Set(['texture-compression-bc']),pushErrorScope(kind){scopes.push({kind,error:null});},async popErrorScope(){const scope=scopes.pop();assert.ok(scope);return scope.error;},createTexture(desc){if(gpuFailure==='resident'&&desc.label.startsWith('material texture '))scopes.find(s=>s.kind==='out-of-memory').error={message:'injected GPU resident allocation'};const t={...desc,width:desc.size[0],height:desc.size[1],destroy(){this.destroyed=true;}};
    t.createView=(o={})=>({...o,...(desc.mipLevelCount===1&&!desc.format.startsWith('bc7-')?{logicalMip:t.width===512?0:levels.findIndex(l=>l.width===t.width&&l.height===t.height)}:{}),texture:t});return t;}});d.limits.maxTextureDimension2D=4096;
 const makeEncoder=d.createCommandEncoder;let mipPasses=0,regionalRows=0;
 d.createCommandEncoder=()=>({...makeEncoder(),copyTextureToTexture(src,dst,extent){assert.equal(dst.origin[1],regionalRows);assert.equal(src.texture.sourceStart,regionalRows*2);assert.equal(extent[0],256);assert.equal(extent[1],Math.min(src.texture.height,258-regionalRows));regionalRows+=extent[1];},beginRenderPass(desc){const dst=desc.colorAttachments[0].view.texture;return {setPipeline(){},setBindGroup(_,g){const src=g[0].resource.texture;assert.ok(!src.destroyed);assert.equal(dst.width,Math.max(1,Math.floor(src.width/2)));assert.equal(dst.height,Math.max(1,Math.floor(src.height/2)));assert.equal(src.mipLevelCount,1);assert.equal(dst.mipLevelCount,1);dst.sourceStart=src.regionStart??0;mipPasses++;if(gpuFailure==='mip')scopes.at(-1).error={message:'injected GPU rolling mip'};},draw(){},end(){}};}});
 d.queue.onSubmittedWorkDone=async()=>assert.equal(scopes.length,0);
 d.queue.submit=()=>{if(gpuFailure==='submit')scopes.at(-1).error={message:'injected GPU submission'};};
 let gpuBytes=0;d.queue.writeTexture=(target,data,layout,dimensions)=>{if(!target.texture.format.startsWith('bc7-')){if(gpuFailure==='raster')scopes.at(-1).error={message:'injected GPU raster write'};if(target.texture.width===512&&target.texture.height<516){const start=data[0]+data[1]*256;if(target.origin[1]===0)target.texture.regionStart=start;assert.equal(start,target.texture.regionStart+target.origin[1]);}return;}
    const base=levels.findIndex(l=>l.width===target.texture.width&&l.height===target.texture.height),l=expected.levels[base+target.mipLevel],offset=(target.origin?.[1]??0)/4*layout.bytesPerRow;
    assert.equal(dimensions[0],Math.ceil(l.width/4)*4);assert.equal(dimensions[1]/4*layout.bytesPerRow,data.length);
    assert.deepEqual(data,l.data.subarray(offset,offset+data.length));gpuBytes+=data.length;
 };
 const tm=new TextureManager(d,r);tm.bc7Pipeline=async()=>pipeline;tm.generateBC7Mips=async()=>{};tm.mipPipeline=()=>pipeline;
 const canonical=writeBC7KTX2(expected),raw=levels.reduce((n,l)=>n+l.width*l.height*4,0),results=[];
 for(const mode of ['direct','budget-fallback','write-failure','cancel','commit-failure','gpu-raster','gpu-resident','gpu-submit','rolling','rolling-budget-fallback','rolling-gpu-mip','rolling-cancel','regional','regional-budget-fallback','regional-gpu-mip','regional-cancel','regional-truncated']){
    const regional=mode.startsWith('regional'),rolling=regional||mode.startsWith('rolling'),fallback=mode.endsWith('budget-fallback'),direct=!fallback;
    gpuFailure=mode.includes('gpu-')?mode.split('gpu-')[1]:null;mipPasses=0;regionalRows=0;
    const rollingRaw=(levels[0].width*levels[0].height+levels[1].width*levels[1].height)*4;
    const regionalRaw=512*256*4+256*128*4+256*258*4;
    const pressure=fallback?r.track({destroy(){}},policy.plan.trackedTarget-(regional?regionalRaw:rolling?rollingRaw:raw)-2*BC7_BAND_BYTES-16,'test pressure'):null,baseline=r.bytes;
    const w=new CooperativeWork(engine,{yieldTask:async()=>{},normalYieldTask:async()=>{}});let file=null,offset=0,reads=0,aborts=0,commits=0,maxWrite=0;gpuBytes=0;r.peak=r.bytes;
    const cache={positionalWrites:rolling,async readRange(key,signal,range){assert.equal(scopes.length,0);signal.throwIfAborted();if(!file)return null;if(range.version)reads++;return {bytes:file.subarray(range.offset,range.offset+range.length),totalBytes:file.length,version:'v1'};},
       async openWriter(key,signal,size){assert.equal(scopes.length,0);const pending=new Uint8Array(size);let written=0;
       const write=(bytes,position)=>{assert.equal(scopes.length,0);signal.throwIfAborted();maxWrite=Math.max(maxWrite,bytes.length);assert.ok(bytes.length<=131072);assert.equal(tm.handles.size,0);if(written&&mode==='write-failure')throw Error('disk write failure');pending.set(bytes,position);written+=bytes.length;if(gpuBytes&&mode.endsWith('cancel'))w.abort(Error('cancel cold band'));};
       return {async write(bytes){write(bytes,offset);offset+=bytes.length;},async writeAt(position,bytes){assert.equal(rolling,true);write(bytes,position);},async commit(){assert.equal(scopes.length,0);assert.equal(written,size);if(mode==='commit-failure')throw Error('disk commit failure');file=pending;commits++;return {stored:true,bytes:size};},async abort(){assert.equal(scopes.length,0);aborts++;}};}};
    const decode=async()=>{assert.equal(scopes.length,0);w.reserveDecoded(512*516*4);return {width:512,height:516,data:new Uint8Array(512*516*4)};};
    if(regional)decode.regions=async(_bytes,_mime,_settings,consume)=>{
        const charge=512*516*4+2*256*1024;w.reserveDecoded(charge);
        try{for(let y=0;y<(mode==='regional-truncated'?512:516);){const rows=Math.min(73,(mode==='regional-truncated'?512:516)-y),data=new Uint8Array(rows*512*4);for(let j=0;j<rows;j++){data[j*512*4]=(y+j)&255;data[j*512*4+1]=(y+j)>>8;}await consume(data,y,rows);y+=rows;}}finally{w.releaseDecoded(charge);}
    };
    const load=()=>tm.compressedRasterAsync(512,516,Uint8Array.of(1),'image/png',decode,{colorSpace:'linear',cache},w);
    if(['direct','budget-fallback','rolling','rolling-budget-fallback','regional','regional-budget-fallback'].includes(mode)){
        const h=await load();assert.deepEqual(file,canonical);assert.equal(gpuBytes,h.bytes);assert.equal(commits,1);assert.equal(aborts,0);assert.equal(!!h.source.disk,true);assert.ok(h.source.levels.every(l=>!l.data));assert.equal(h.compressionCacheHit,false);
        assert.equal(reads===0,direct);assert.equal(w.waits.textureDiskFence?.calls??0,reads);assert.equal(w.textureTransfers.bc7ResidentBytes??0,direct?h.bytes:0);assert.equal((w.textureTransfers.bc7GPUCopyBytes??0)+(w.textureTransfers.bc7CPUUploadBytes??0),direct?h.bytes:0);if(direct){assert.ok(w.textureTransfers.bc7GPUCopyBytes>0);assert.ok(w.textureTransfers.bc7CPUUploadBytes>0);}assert.equal(r.bytes,baseline+h.bytes);assert.ok(r.peak<=policy.plan.trackedTarget);assert.equal(tm.release(h),true);
        assert.equal(w.textureTransfers.bc7RawStagingPeakBytes,regional?regionalRaw:rolling?rollingRaw:raw);assert.equal(mipPasses,regional?levels.length-2+3:rolling?levels.length-1:0);if(regional){assert.equal(regionalRows,258);assert.equal(w.textureTransfers.bc7RasterStripes,3);}
        results.push({mode,rawStagingBytes:w.textureTransfers.bc7RawStagingPeakBytes,payloadBytes:gpuBytes,reads,rangeFences:w.waits.textureDiskFence?.calls??0,maxWrite,peakGPUBytes:r.peak-baseline,ktxWrites:w.textureTransfers.ktxWrites,gpuCopyBytes:w.textureTransfers.bc7GPUCopyBytes??0,cpuUploadBytes:w.textureTransfers.bc7CPUUploadBytes??0});
    }else{await assert.rejects(load(),/disk write failure|cancel cold band|disk commit failure|injected GPU|Incomplete BC7 regional raster/);if(!mode.includes('gpu-'))assert.ok(gpuBytes>0);assert.equal(commits,0);assert.equal(aborts,mode==='gpu-raster'?0:1);assert.equal(file,null);}
    assert.equal(scopes.length,0);assert.equal(r.bytes,baseline);assert.equal(tm.handles.size,0);assert.equal(w.decodedReserved,0);assert.equal(policy.pendingDecodedBytes,0);assert.equal(maps,unmaps);if(pressure)r.release(pressure);
 }
 // No writable store: retain exactly the compressed payload needed by
 // the existing synchronous explicit mip restoration contract.
 gpuFailure=null;const memoryWork=new CooperativeWork(engine,{yieldTask:async()=>{}}),owner={};
 const memoryHandle=await tm.compressedRasterAsync(512,516,Uint8Array.of(1),'image/png',async()=>{memoryWork.reserveDecoded(512*516*4);return {width:512,height:516,data:new Uint8Array(512*516*4)};},{owner,colorSpace:'linear'},memoryWork);
 assert.deepEqual(writeBC7KTX2(memoryHandle.source),canonical);assert.equal(tm.report().sourceBytes,memoryHandle.bytes);assert.equal(tm.report().diskSources,0);
 assert.equal(memoryWork.decodedReserved,0);assert.equal(memoryWork.textureTransfers.bc7RollingJobs,1);assert.equal(tm.setMip(memoryHandle,3),3);assert.equal(tm.setMip(memoryHandle,0),0);assert.deepEqual(writeBC7KTX2(memoryHandle.source),canonical);
 tm.releaseOwner(owner);assert.equal(r.bytes,0);assert.equal(tm.report().sourceBytes,0);assert.equal(policy.pendingDecodedBytes,0);
 gpuFailure='submit';const failedResult=new CooperativeWork(engine,{yieldTask:async()=>{}});
 await assert.rejects(compressBC7(manager,texture,levels,failedResult),/injected GPU submission/);
 assert.equal(failedResult.decodedReserved,0);assert.equal(policy.pendingDecodedBytes,0);assert.equal(r.bytes,0);
 assert.ok(results.find(x=>x.mode==='rolling').peakGPUBytes<results.find(x=>x.mode==='direct').peakGPUBytes);assert.ok(results.find(x=>x.mode==='regional').peakGPUBytes<results.find(x=>x.mode==='rolling').peakGPUBytes);
 console.log('Cold BC7 direct path JSON '+JSON.stringify(results));
});

test('periodic memory trace uses ledger totals without reading texture descriptors or grouping',async()=>{
 const {memoryTrace}=await import('../editor/memory-trace.js');
 let reads=0,finishFence;const r=new Resources({queue:{onSubmittedWorkDone:()=>new Promise(resolve=>{finishFence=resolve;})}});
 const texture={format:'bc7-rgba-unorm',get width(){reads++;return 16;},height:16,depthOrArrayLayers:1,mipLevelCount:1,sampleCount:1,destroy(){}};
 const staging={destroy(){}};r.track(texture,256,'material texture bc7-rgba-unorm');r.track(staging,64,'BC7 band');
 r.deferReleases(()=>r.release(staging),error=>{throw error;});
 const full=r.inventory(),{byResource,...summary}=full;assert.equal(reads,1);assert.deepEqual(r.inventory(false),summary);assert.equal(reads,1);assert.equal(summary.retiringBytes,64);assert.equal(summary.categories.compressionTemporary,64);
 const trace=memoryTrace({renderer:{resources:r},memoryReport(){return {gpuTrackedBytes:r.bytes,gpuTrackedRetiringBytes:r.retiringBytes};}},'before');
 finishFence();await r.waitForRetirements();trace.mark('released');const report=trace.finish();
 assert.equal(reads,1);assert.equal(report.peaks.compressionTemporaryBytes,64);assert.equal(report.phaseStarts.released.compressionTemporaryBytes,0);assert.equal(report.samplingCost.count,3);assert.equal(trace.latest.gpuTrackedBytes,256);assert.ok(report.samplingCost.maxMs>=0);r.dispose();assert.equal(r.bytes,0);
});

// Native queue timing is simulated, never represented as hardware performance.
test('persistent BC7 native upload backs off in block rows while preserving range ownership and cancellation',async()=>{
    const source=chain(2048,1024),file=writeBC7KTX2(source),header=parseKTX2(file),size=file.byteLength;
    for(const [i,l] of header.levels.entries())for(let j=0;j<l.data.length;j++)l.data[j]=(i*19+j*31)%251;
    globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2,COPY_SRC:4};
    let now=0,writes=[],fences=0,queued=0,maxQueued=0,reads=0,cancel=false,work;
    const device={features:new Set(['texture-compression-bc']),limits:{maxTextureDimension2D:4096},createTexture(d){return {...d,width:d.size[0],height:d.size[1],destroy(){}};},pushErrorScope(){},async popErrorScope(){return null;},queue:{
        writeTexture(target,bytes,layout,dimensions){
            const l=header.levels[target.mipLevel],offset=target.origin[1]/4*layout.bytesPerRow;
            assert.equal(dimensions[1]/4*layout.bytesPerRow,bytes.byteLength);
            assert.deepEqual(bytes,l.data.subarray(offset,offset+bytes.byteLength));
            queued+=bytes.length;maxQueued=Math.max(maxQueued,queued);writes.push({size:bytes.length,buffer:bytes.buffer});now+=writes.length===1?12:.1;
        },async onSubmittedWorkDone(){queued=0;fences++;}
    }};
    const resources=new Resources(device),tm=new TextureManager(device,resources),owner={};
    const cache={readRange:async(_key,signal,range)=>{signal.throwIfAborted();if(range.version)reads++;return {bytes:file.subarray(range.offset,range.offset+range.length),totalBytes:size,version:'v1'};}};
    const load=()=>tm.compressedRasterAsync(2048,1024,Uint8Array.of(2),'image/jpeg',()=>{throw Error('unexpected decode');},{owner,colorSpace:'linear',cache},work);
    const makeWork=()=>new CooperativeWork({clock:{fps:60}},{now:()=>now,yieldTask:async()=>{if(cancel)work.abort(Error('cancel native band'));}});
    work=makeWork();const h=await load();assert.equal(writes[0].size,524288);assert.equal(writes[1].size,262144);assert.equal(writes[0].buffer,writes[1].buffer);
    assert.ok(maxQueued<=1048576);assert.equal(fences,reads);assert.equal(writes.reduce((n,w)=>n+w.size,0),h.bytes);assert.equal(work.textureTransfers.diskReductions,1);assert.equal(work.textureTransfers.diskWrites,writes.length);assert.equal(work.decodedReserved,0);
    tm.releaseOwner(owner);assert.equal(resources.bytes,0);
    writes=[];cancel=true;work=makeWork();await assert.rejects(load(),/cancel native band/);assert.equal(writes.length,1);assert.equal(resources.bytes,0);assert.equal(work.decodedReserved,0);assert.equal(tm.handles.size,0);assert.equal(queued,0);
});

test('BC7 cache lookup through resource worker uses the original SHA-256 recipe and no decoder',async()=>{
    const {loadRasterTexture}=await import('../src/assets/glb.js');
    const {BrowserWorkerAdapter}=await import('./helpers/browser-worker.js');
    const original=globalThis.Worker;globalThis.Worker=BrowserWorkerAdapter;
    globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2,COPY_SRC:4,RENDER_ATTACHMENT:8};
    const device={features:new Set(['texture-compression-bc']),limits:{maxTextureDimension2D:4096},createRenderPipeline(){},createShaderModule(){},createComputePipelineAsync(){throw Error('unexpected encoder');},createTexture(d){return {...d,width:d.size[0],height:d.size[1],destroy(){}};},pushErrorScope(){},async popErrorScope(){return null;},queue:{writeTexture(){},async onSubmittedWorkDone(){}}};
    const resources=new Resources(device),renderer={resourcePolicy:new ResourcePolicy(resources,4)},tm=renderer.textureManager=new TextureManager(device,resources),work=new CooperativeWork({renderer,clock:{fps:60}});
    const bytes=Uint8Array.of(255,216,255,192,0,8,8,0,4,0,4,1),digest=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
    const owner={},expected='bc7m6-v1-srgb-0-1-'+digest,data=writeBC7KTX2(chain(4,4,true));let reads=0;
    try{
        const h=await loadRasterTexture(renderer,bytes,'image/jpeg',{owner,cache:{read:async key=>{reads++;assert.equal(key,expected);return data;}}},work);
        assert.equal(h.compressionRecipe,expected);assert.equal(h.compressionCacheHit,true);assert.equal(h.width,4);assert.equal(h.height,4);assert.equal(reads,1);
        assert.equal(work.texturePreparation.hashWorkerJobs,1);assert.equal(work.inputReserved,0);assert.equal(work.decodedReserved,0);assert.equal(renderer.resourcePolicy.pendingImportBytes,0);assert.equal(renderer.assetJobs,null);
    }finally{tm.releaseOwner(owner);renderer.assetJobs?.close();globalThis.Worker=original;}
    assert.equal(resources.bytes,0);
});

test('geometry writes adapt to measured latency with exact bytes and aligned padded tail',async()=>{
    let now=0;const writes=[];const d={pushErrorScope(){},async popErrorScope(){return null;},createBuffer:({size,label})=>({size,label,data:new Uint8Array(size),destroy(){}}),queue:{writeBuffer(b,offset,data,start=0,size=data.length-start){assert.equal(offset%4,0);assert.equal(size%4,0);writes.push(size);b.data.set(data.subarray(start,start+size),offset);now+=size/32768;}}};
    const r=new Resources(d),w=new CooperativeWork({renderer:{resources:r},clock:{fps:60}},{now:()=>now,yieldTask:async()=>{}}),data=Uint8Array.from({length:800002},(_,i)=>i%251);
    const b=await r.bufferAsync('mesh vertices',data,1,w,'meshUpload');assert.deepEqual(writes.slice(0,3),[262144,131072,65536]);assert.deepEqual(b.data.subarray(0,data.length),data);assert.deepEqual([...b.data.subarray(data.length)],[0,0]);assert.equal(w.geometryPreparation.uploadReductions,2);assert.equal(w.geometryPreparation.uploadMaxWriteMs,8);assert.equal(w.geometryPreparation.uploadWrites,writes.length);r.release(b);assert.equal(r.bytes,0);
});

test('geometry write feedback survives buffer boundaries within one import',async()=>{
    let now=0;const writes=[];const d={pushErrorScope(){},async popErrorScope(){return null;},createBuffer:({size})=>({data:new Uint8Array(size),destroy(){}}),queue:{writeBuffer(b,offset,data,start=0,size=data.length-start){writes.push(size);b.data.set(data.subarray(start,start+size),offset);now+=size/32768;}}};
    const r=new Resources(d),w=new CooperativeWork({renderer:{resources:r},clock:{fps:60}},{now:()=>now,yieldTask:async()=>{}}),data=Uint8Array.from({length:262144},(_,i)=>i%251);
    const a=await r.bufferAsync('vertices',data,1,w),b=await r.bufferAsync('indices',data,1,w);
    assert.deepEqual(writes,[262144,131072,65536,65536]);assert.deepEqual(a.data,data);assert.deepEqual(b.data,data);r.release(a);r.release(b);assert.equal(r.bytes,0);
});

// Phase boundaries are still sampled, only the periodic cold timer changes.
test('memory trace uses 250 ms only during cold import and stops every timer',async()=>{
    const {memoryTrace}=await import('../editor/memory-trace.js');
    const oldSet=globalThis.setInterval,oldClear=globalThis.clearInterval,active=new Map(),delays=[];let id=0,reads=0;
    globalThis.setInterval=(fn,ms)=>{delays.push(ms);active.set(++id,fn);return id;};globalThis.clearInterval=key=>active.delete(key);
    try{
        const trace=memoryTrace({renderer:{resources:{}},memoryReport(){reads++;return {gpuTrackedBytes:reads};}},'prepare');
        trace.mark('cold-import');assert.equal(active.size,1);assert.deepEqual(delays,[100,250]);active.values().next().value();
        trace.mark('cold-resident');assert.equal(active.size,1);assert.deepEqual(delays,[100,250,100]);trace.mark('warm-reload');assert.equal(delays.length,3);
        const report=trace.finish();assert.equal(active.size,0);assert.equal(reads,6);assert.equal(report.peaks.gpuTrackedBytes,6);assert.equal(report.phasePeaks['cold-import'].gpuTrackedBytes,3);assert.deepEqual(report.samplingIntervalsMs,{'cold-import':250,other:100});assert.equal(trace.finish().samplingCost.count,6);
    }finally{globalThis.setInterval=oldSet;globalThis.clearInterval=oldClear;}
});

test('async geometry allocation and upload validate scoped GPU errors and release without publishing invalid buffers',async()=>{
 const {checkedGPU}=await import('../src/gpu/resources.js');
 let mode='allocation',now=0,fences=0,writes=0,destroyed=0;const stack=[];
 const device={pushErrorScope(kind){stack.push({kind,error:null});},popErrorScope(){const scope=stack.pop();assert.ok(scope);return Promise.resolve().then(()=>{assert.equal(stack.length,0);return scope.error;});},
  createBuffer({size,label}){if(mode==='allocation')stack.find(s=>s.kind==='out-of-memory').error={message:'GPU allocation denied'};return {size,label,destroy(){destroyed++;}};},
  queue:{writeBuffer(){writes++;now+=5;if(mode==='write')stack.at(-1).error={message:'GPU write invalid'};},async onSubmittedWorkDone(){assert.equal(stack.length,0);fences++;}}};
 const resources=new Resources(device),engine={renderer:{resources}},work=()=>new CooperativeWork(engine,{now:()=>now,yieldTask:async()=>assert.equal(stack.length,0)}),data=new Uint8Array(512*1024);
 await assert.rejects(resources.bufferAsync('mesh vertices',data,1,work()),/GPU allocation denied/);assert.equal(resources.bytes,0);assert.equal(writes,0);assert.equal(destroyed,1);assert.equal(fences,0);
 mode='write';await assert.rejects(resources.bufferAsync('mesh vertices',data,1,work()),/GPU write invalid/);assert.equal(resources.bytes,0);assert.equal(writes,1);assert.equal(destroyed,2);assert.equal(fences,1);
 mode='success';const buffer=await resources.bufferAsync('mesh vertices',data,1,work());assert.equal(resources.bytes,data.length);assert.equal(fences,1);resources.release(buffer);assert.equal(destroyed,3);assert.equal(stack.length,0);
 await assert.rejects(checkedGPU(device,'test',()=>{throw Error('sync failure');}),/sync failure/);assert.equal(stack.length,0);
});

// Native calls may report errors only after returning. A candidate must remain
// private through both validation and the existing completion fence.
test('BC7 cached resident publication is transactional across GPU validation, cancellation and synchronous upload failure',{timeout:10000},async()=>{
    globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2,COPY_SRC:4};
    const file=writeBC7KTX2(chain(8,8));
    for(const mode of ['success','validation','throw','cancel','dispose']){
        let validationReady,finishValidation,fenceReady,nextFenceReady,finishFence,destroyed=0,fences=0;
        const validated=new Promise(resolve=>validationReady=resolve),fenced=new Promise(resolve=>fenceReady=resolve),nextFenced=new Promise(resolve=>nextFenceReady=resolve),stack=[];
        const device={features:new Set(['texture-compression-bc']),limits:{maxTextureDimension2D:4096},
            pushErrorScope(kind){stack.push({kind,error:null});},popErrorScope(){const scope=stack.pop();assert.ok(scope);if(scope.kind==='validation')return new Promise(resolve=>{finishValidation=()=>resolve(scope.error);validationReady();});return Promise.resolve(scope.error);},
            createTexture(desc){return {...desc,width:desc.size[0],height:desc.size[1],destroy(){destroyed++;}};},
            queue:{writeTexture(){if(mode==='throw')throw Error('synchronous upload failed');if(mode==='validation')stack.at(-1).error={message:'invalid BC7 upload'};},onSubmittedWorkDone(){assert.equal(stack.length,0);return new Promise(resolve=>{finishFence=resolve;if(++fences===1)fenceReady();else nextFenceReady();});}}};
        const resources=new Resources(device),policy=new ResourcePolicy(resources,4),tm=new TextureManager(device,resources),work=new CooperativeWork({renderer:{resources,resourcePolicy:policy}});
        const owner={},pending=tm.compressedRasterAsync(8,8,Uint8Array.of(17),'image/png',()=>assert.fail('unexpected decode'),{owner,colorSpace:'linear',cache:{read:async()=>file}},work);
        const outcome=mode==='success'?pending:assert.rejects(pending,/invalid BC7 upload|synchronous upload failed|cancel staged upload|Texture manager disposed/);
        await validated;assert.equal(stack.length,0);assert.equal(tm.handles.size,0);assert.equal(tm.cache.size,0);assert.ok(resources.bytes>0);assert.equal(destroyed,0);
        if(mode==='cancel')work.abort(Error('cancel staged upload'));
        if(mode==='dispose')tm.dispose();
        finishValidation();await fenced;assert.equal(tm.handles.size,0);assert.equal(destroyed,0);finishFence();
        if(mode==='success'){const h=await outcome;assert.equal(tm.handles.size,1);assert.ok(h.owners.has(owner));tm.releaseOwner(owner);}
        else{
            // Success validation followed by cancellation/disposal drains the existing
            // upload fence and then the failure cleanup fence.
            if(mode==='cancel'||mode==='dispose'){await nextFenced;finishFence();}
            await outcome;
        }
        assert.equal(tm.handles.size,0);assert.equal(tm.cache.size,0);assert.equal(resources.bytes,0);assert.equal(destroyed,1);assert.equal(work.decodedReserved,0);assert.equal(policy.pendingDecodedBytes,0);
    }
});

// Real writer contract with reverse-order mip ranges; the fake writable keeps
// bytes only for the oracle, not as a production backing implementation.
test('KTX2 positional writer rejects gaps, overlaps and invalid bounds, and publishes exact file',async()=>{
 const {openKTXWriter}=await import('../editor/projects.js');
 for(const mode of ['success','gap','overlap','bounds','cancel']){
    const data=new Uint8Array(16),controller=new AbortController();let position=0,closed=0,aborted=0,published=0,cleaned=0;
    const writer=await openKTXWriter({createWritable:async()=>({async write(value){const bytes=value.data??value;if(value.type==='write')position=value.position;data.set(bytes,position);position+=bytes.length;},async close(){closed++;},async abort(){aborted++;}}),getFile:async()=>data},controller.signal,data.length,async file=>{published++;return file;},async()=>{cleaned++;});
    await writer.write(Uint8Array.of(0,1,2,3));await writer.writeAt(12,Uint8Array.of(12,13,14,15));
    if(mode==='gap')await assert.rejects(writer.commit(),/Incomplete/);
    if(mode==='overlap')await assert.rejects(writer.writeAt(11,Uint8Array.of(11,12)),/Overlapping/);
    if(mode==='bounds')await assert.rejects(writer.writeAt(15,Uint8Array.of(15,16)),/Invalid/);
    if(mode==='cancel'){controller.abort(Error('cancel positional'));await assert.rejects(writer.writeAt(4,Uint8Array.of(4)),/cancel positional/);}
    if(mode==='success'){await writer.writeAt(4,Uint8Array.of(4,5,6,7));await writer.writeAt(8,Uint8Array.of(8,9,10,11));assert.deepEqual(await writer.commit(),Uint8Array.from({length:16},(_,i)=>i));assert.equal(published,1);assert.equal(closed,1);}
    else{await writer.abort();assert.equal(aborted,1);assert.equal(published,0);assert.equal(closed,0);}
    assert.equal(cleaned,1);
 }
});
