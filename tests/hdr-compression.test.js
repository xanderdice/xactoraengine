import test from 'node:test';
import assert from 'node:assert/strict';
import {bc6hBytes,createBC6HEncoder,supportsBC6H} from '../src/gpu/bc6h.js';
import {half,EnvironmentManager,prepareEnvironmentHDRStream,releaseEnvironmentSky,selectIBLCube,prepareEnvironmentHDR} from '../src/renderer/environment.js';
import {Resources} from '../src/gpu/resources.js';
import {ResourcePolicy} from '../src/gpu/resource-policy.js';
import {CooperativeWork} from '../src/core/cooperative-work.js';
import {World} from '../src/core/world.js';
import {ProjectResources} from '../src/assets/project-resources.js';
// Independent mode-11 reference, expressed using BigInt bit extraction and
// the normative endpoint reconstruction, not production encoder internals.
function decodeBlock(data){
    let bits=0n;for(let i=15;i>=0;i--)bits=(bits<<8n)|BigInt(data[i]);
    const get=n=>{const v=Number(bits&((1n<<BigInt(n))-1n));bits>>=BigInt(n);return v;};
    assert.equal(get(5),3);
    const endpoint=()=>Array.from({length:3},()=>{const q=get(10);return q===0?0:q===1023?65535:Math.floor((q*65536+32768)/1024);});
    const a=endpoint(),b=endpoint(),out=[];
    for(let i=0;i<16;i++){const index=get(i===0?3:4),w=Math.round(64*index/15);for(let c=0;c<3;c++){const h=Math.floor(Math.floor((a[c]*(64-w)+b[c]*w+32)/64)*31/64);const e=h>>10;out.push(e?2**(e-15)*(1+(h&1023)/1024):(h&1023)*2**-24);}}
    assert.equal(bits,0n);return out;
}
const near=(a,b,tolerance=.035)=>assert.ok(Math.abs(a-b)<=Math.max(.000001,Math.abs(b)*tolerance),`${a} != ${b}`);
test('native BC6H mode-11 blocks preserve black, constant HDR, RGB order and saturated FP16',()=>{
    const encoder=createBC6HEncoder(half),output=new Uint8Array(16),rgbe=new Uint8Array(64),source=new Uint16Array(64);
    for(const color of [[0,0,0],[4,2,1],[.125,1.5,16],[65504,65504,65504]]){
        for(let i=0;i<16;i++)source.set([...color.map(half),0x3c00],i*4);
        encoder.encode(source,4,4,output);const decoded=decodeBlock(output);
        for(let i=0;i<48;i++)near(decoded[i],color[i%3]);
    }
    for(let i=0;i<16;i++)rgbe.set([128,64,32,131],i*4);encoder.encode(rgbe,4,4,output,true);decodeBlock(output).forEach((v,i)=>near(v,[4,2,1][i%3]));
    // Anchor swap must preserve the texel ordering of a descending gradient.
    for(let i=0;i<16;i++)source.set([half(2**(3-i/4)),half(2**(2-i/4)),half(2**(1-i/4)),0x3c00],i*4);
    encoder.encode(source,4,4,output);const decoded=decodeBlock(output);assert.ok(decoded[0]>decoded[45]*10);
    for(let i=0;i<16;i++)for(let c=0;c<3;c++)near(decoded[i*3+c],2**(3-c-i/4),.10);
    assert.equal(bc6hBytes(8192,4096),32*1048576);assert.equal(bc6hBytes(1,1),16);assert.equal(bc6hBytes(2,2),16);
});
function hdr(width=8,height=8){const header=new TextEncoder().encode(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`),out=new Uint8Array(header.length+width*height*4);out.set(header);for(let i=header.length;i<out.length;i+=4)out.set([128,64,32,131],i);return out;}
const stream=bytes=>new ReadableStream({start(c){c.enqueue(bytes);c.close();}});
function fixture(bc=true){
    globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2};globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2};
    const writes=[],device={features:new Set(bc?['texture-compression-bc']:[]),limits:{maxTextureDimension2D:8192},pushErrorScope(){},async popErrorScope(){return null;},createTexture:d=>({d,createView:()=>({d}),destroy(){}}),createBuffer:({size})=>({size,destroy(){}}),createSampler:()=>({}),queue:{writeTexture(dst,data,layout,extent){writes.push({dst,data:new Uint8Array(data.buffer,data.byteOffset,data.byteLength).slice(),layout,extent});},writeBuffer(){},onSubmittedWorkDone:async()=>{}}};
    const resources=new Resources(device),resourcePolicy=new ResourcePolicy(resources,4),renderer={world:new World(),device,resources,resourcePolicy},work=new CooperativeWork({renderer});return {renderer,resources,work,writes,device,resourcePolicy};
}
test('streaming HDR compresses without a persistent store; cube profiles remain compressed in CPU and all mip extents are legal',async()=>{
    const {renderer,resources,work,writes,device}=fixture(),source=hdr();
    const result=await prepareEnvironmentHDRStream(stream(source),32,{maxSourceBytes:source.length,renderer,work});
    assert.equal(result.background.format,'bc6h-rgb-ufloat');assert.equal(result.background.bytes,64);assert.equal(resources.bytes,64);assert.equal(result.cube,undefined);assert.equal(result.compressedCubes[32].length,6);
    assert.equal(work.inputReserved,0);assert.equal(work.decodedReserved,0);
    for(const {data,layout,extent} of writes){assert.equal(data.length,32);assert.equal(layout.bytesPerRow,32);assert.deepEqual(extent,[8,4,1]);for(let p=0;p<data.length;p+=16)decodeBlock(data.subarray(p,p+16)).forEach((v,i)=>near(v,[4,2,1][i%3]));}
    const env=new EnvironmentManager(renderer);env.usePreparedHDR(result);env.enabled=true;env.prepare();assert.equal(env.cubeFormat,'bc6h-rgb-ufloat');assert.equal(env.bytes,8352);assert.equal(env.skyFloatView,result.skyView);assert.equal(env.skyView,env.skyFallback);
    const cubeWrites=writes.filter(w=>w.dst.texture===env.texture);assert.equal(cubeWrites.length,36);
    for(const {data,extent,layout,dst} of cubeWrites){const size=32>>dst.mipLevel,physical=Math.ceil(size/4)*4;assert.deepEqual(extent,[physical,physical,1]);assert.equal(layout.bytesPerRow,physical*4);assert.equal(data.length,bc6hBytes(size,size));decodeBlock(data.subarray(0,16)).forEach((v,i)=>near(v,[4,2,1][i%3]));}
    env.enabled=false;env.backgroundOnly=true;env.prepare();assert.equal(env.residentSize,1);assert.equal(env.bytes,48);assert.equal(env.skyFloatView,result.skyView);
    env.enabled=true;env.prepare();assert.equal(env.bytes,8352);
    env.useProcedural();releaseEnvironmentSky(renderer,result);await resources.waitForRetirements();assert.equal(result.skyView,null);assert.equal(env.skyFloatView,env.skyFloatFallback);resources.dispose();assert.equal(resources.bytes,0);
    assert.ok(supportsBC6H(device,8,8));assert.ok(!supportsBC6H(device,7,8));
});
test('unsupported BC or unaligned dimensions preserve full RGBE; compressed admission uses compressed bytes',async()=>{
    for(const [bc,width,height] of [[false,8,8],[true,7,8]]){const {renderer,resources}=fixture(bc),source=hdr(width,height);const result=await prepareEnvironmentHDRStream(stream(source),4,{maxSourceBytes:source.length,renderer});assert.equal(result.sky.d.format,'rgba8uint');assert.equal(result.background.bytes,width*height*4);releaseEnvironmentSky(renderer,result);await resources.waitForRetirements();assert.equal(resources.bytes,0);}
    const {renderer,resources,resourcePolicy}=fixture(),source=hdr();resourcePolicy.plan.trackedTarget=64;
    const result=await prepareEnvironmentHDRStream(stream(source),4,{maxSourceBytes:source.length,renderer});assert.equal(result.background.status,'native');assert.equal(result.background.bytes,64);releaseEnvironmentSky(renderer,result);await resources.waitForRetirements();resourcePolicy.plan.trackedTarget=63;
    const fallback=await prepareEnvironmentHDRStream(stream(source),4,{maxSourceBytes:source.length,renderer});assert.equal(fallback.background.status,'tracked-budget');assert.equal(fallback.sky,undefined);assert.equal(resources.bytes,0);
});
test('truncated compressed HDR retires partial GPU allocation and releases explicit reservations',async()=>{
    const {renderer,resources,work}=fixture(),source=hdr();await assert.rejects(prepareEnvironmentHDRStream(stream(source.subarray(0,-1)),4,{maxSourceBytes:source.length,renderer,work}),/Truncated HDR/);await resources.waitForRetirements();assert.equal(resources.bytes,0);assert.equal(work.inputReserved,0);assert.equal(work.decodedReserved,0);
});
test('direct loadHDR streams and owns only its current sky; replacement and reset retire it',async()=>{
    const {renderer,resources}=fixture(),env=new EnvironmentManager(renderer),source=hdr();
    const url='data:application/octet-stream;base64,'+Buffer.from(source).toString('base64');
    await env.loadHDR(url,{size:32});const old=env.preparedHDR.sky;assert.equal(env.preparedHDR.background.format,'bc6h-rgb-ufloat');assert.ok(resources.live.has(old));
    await env.loadHDR(url,{size:32});await resources.waitForRetirements();assert.ok(!resources.live.has(old));const next=env.preparedHDR.sky;
    env.useProcedural();await resources.waitForRetirements();assert.ok(!resources.live.has(next));assert.equal(env.preparedHDR,null);resources.dispose();assert.equal(resources.bytes,0);
});
test('reloadable panorama is evicted while IBL stays resident and read only on visibility transitions',async()=>{
    const {renderer,resources}=fixture(),source=hdr(),env=new EnvironmentManager(renderer);
    const read=options=>prepareEnvironmentHDRStream(stream(source),32,{maxSourceBytes:source.length,renderer,...options});
    const prepared=await read({includeSky:false});let reads=0;
    prepared.reopenSky=signal=>{reads++;return read({signal,includeIBL:false});};
    env.usePreparedHDR(prepared);env.enabled=true;env.background=false;env.prepare();
    const cube=env.texture,sh=prepared.sh,profiles=prepared.compressedCubes,baseline=resources.bytes;
    assert.equal(prepared.background.status,'not-required');assert.equal(prepared.background.bytes,0);assert.equal(prepared.sky,undefined);
    env.prepare();assert.equal(reads,0);
    env.background=true;env.prepare();const loading=prepared.skyTask;env.prepare();assert.equal(prepared.skyTask,loading);await loading;
    assert.equal(reads,1);assert.equal(resources.bytes,baseline+64);assert.equal(prepared.background.status,'native');assert.equal(env.texture,cube);assert.equal(prepared.sh,sh);assert.equal(prepared.compressedCubes,profiles);
    env.prepare();assert.equal(reads,1);const sky=prepared.sky;
    env.background=false;env.prepare();await resources.waitForRetirements();assert.equal(resources.bytes,baseline);assert.ok(!resources.live.has(sky));assert.equal(env.texture,cube);
    env.background=true;env.prepare();await prepared.skyTask;assert.equal(reads,2);assert.equal(resources.bytes,baseline+64);
    env.useProcedural();await resources.waitForRetirements();assert.equal(resources.bytes,baseline);resources.dispose();
});
test('aborted panorama reload cannot publish stale GPU resources or trigger repeated reads',async()=>{
    const {renderer,resources}=fixture(),source=hdr(),env=new EnvironmentManager(renderer);
    const read=options=>prepareEnvironmentHDRStream(stream(source),4,{maxSourceBytes:source.length,renderer,...options});
    const prepared=await read({includeSky:false});let reads=0,finish;
    prepared.reopenSky=async()=>{reads++;await new Promise(resolve=>{finish=resolve;});return read({includeIBL:false});};
    env.usePreparedHDR(prepared);env.enabled=true;env.prepare();const loading=prepared.skyTask;await new Promise(resolve=>setImmediate(resolve));
    env.background=false;env.prepare();env.background=true;env.prepare();assert.equal(prepared.skyTask,loading);assert.equal(reads,1);
    finish();await loading;await resources.waitForRetirements();assert.equal(prepared.skyView,undefined);assert.equal(prepared.background.status,'not-required');
    env.prepare();const next=prepared.skyTask;await new Promise(resolve=>setImmediate(resolve));assert.equal(reads,2);env.useProcedural();finish();await next;await resources.waitForRetirements();assert.ok(![...resources.live.values()].some(v=>v.label==='environment HDR background'));resources.dispose();
});
test('sky-only stream avoids rebuilding or retaining the IBL',async()=>{
    const {renderer,resources,work}=fixture(),source=hdr();
    const prepared=await prepareEnvironmentHDRStream(stream(source),128,{maxSourceBytes:source.length,renderer,work,includeIBL:false});
    assert.equal(prepared.background.bytes,64);assert.equal(prepared.sh,undefined);assert.equal(prepared.compressedCubes,undefined);assert.equal(prepared.cube,undefined);
    assert.equal(work.peakDecodedReserved,createBC6HEncoder(half).scratchBytes+bc6hBytes(8,4)+8*8*4+8*4);assert.equal(work.decodedReserved,0);releaseEnvironmentSky(renderer,prepared);await resources.waitForRetirements();assert.equal(resources.bytes,0);
});

test('project IBL-only scene starts without a native panorama and reloads through asset identity',async()=>{
    const {renderer,resources}=fixture(),source=hdr(),env=new EnvironmentManager(renderer);renderer.environment=env;
    const id='asset-00000000-0000-0000-0000-000000000001';let reads=0;
    const project=new ProjectResources({renderer},new Map(),async(key,limit,signal,options)=>{assert.equal(key,id);assert.equal(options.streamHDR,true);reads++;return {path:'environment.hdr',stream:stream(source)};});
    await project.prepare({version:1,nodes:[],settings:{environment:{background:{type:'solid',asset:id}}}});
    const prepared=project.assets.get(id);assert.equal(reads,1);assert.equal(prepared.background.bytes,0);assert.equal(prepared.sky,undefined);
    env.usePreparedHDR(prepared);env.enabled=true;env.background=false;env.prepare();await env.iblTask;const cube=env.texture;
    env.background=true;env.prepare();await prepared.skyTask;assert.equal(reads,2);assert.equal(prepared.background.bytes,64);assert.equal(env.texture,cube);
    env.useProcedural();project.dispose();await resources.waitForRetirements();assert.equal(project.assets.has(id),false);assert.ok(![...resources.live.values()].some(v=>v.label==='environment HDR background'));resources.dispose();
});


test('BC profile roughness-one tail shares storage without changing any encoded face or synchronous quality switch',async()=>{
    const {renderer,resources,writes}=fixture(),source=hdr(16,8),header=source.length-16*8*4;
    for(let i=0;i<128;i++)source.set([32+i%160,64+i%80,16+i%96,129+i%4],header+i*4);
    const prepared=await prepareEnvironmentHDRStream(stream(source),64,{maxSourceBytes:source.length,renderer,includeSky:false});
    const reference=prepareEnvironmentHDR(source,64),encoder=createBC6HEncoder(),buffers=new Set();
    for(const size of [1,2,4,8,16,32,64]){
        const expected=selectIBLCube(reference.cube,size),actual=prepared.compressedCubes[size];
        for(let mip=0;mip<actual.length;mip++)for(let face=0;face<6;face++){
            const data=actual[mip].faces[face];buffers.add(data.buffer);
            if(size<4)assert.deepEqual(data,expected[mip].faces[face]);
            else{const bytes=new Uint8Array(bc6hBytes(actual[mip].size,actual[mip].size));encoder.encode(expected[mip].faces[face],actual[mip].size,actual[mip].size,bytes);assert.deepEqual(data,bytes);}
        }
    }
    for(const size of [4,8,16,32])assert.equal(prepared.compressedCubes[size].at(-1),prepared.compressedCubes[64].at(-1));
    assert.equal(prepared.iblCPUBytes,[...buffers].reduce((n,b)=>n+b.byteLength,0));
    const env=new EnvironmentManager(renderer);env.usePreparedHDR(prepared);env.enabled=true;
    for(const size of [64,32,4,2,1,16,64]){env.size=size;env.prepare();assert.equal(env.residentSize,size);const uploads=writes.filter(w=>w.dst.texture===env.texture);assert.equal(uploads.length,6*(Math.log2(size)+1));}
    resources.dispose();
});

test('setHDR preserves synchronous deferred bake, borrowed pixels and common source replacement',async()=>{
    const {renderer,resources,writes}=fixture(),env=new EnvironmentManager(renderer),source=hdr(),url='data:application/octet-stream;base64,'+Buffer.from(source).toString('base64');
    await env.loadHDR(url,{size:4});const sky=env.preparedHDR.sky;
    const storage=new Float32Array(24),pixels=storage.subarray(3,15);pixels.fill(1);
    const before=writes.length;assert.equal(env.setHDR(2,2,pixels,{size:4}),undefined);assert.equal(writes.length,before);assert.equal(env.hdrSourceCPUBytes,storage.buffer.byteLength);
    pixels.fill(2);env.enabled=true;env.prepare();assert.equal(env.cubeFormat,'rgba16float');assert.deepEqual(env.source([1,0,0]),[2,2,2]);assert.equal(env.iblCPUBytes,0);
    await resources.waitForRetirements();assert.ok(!resources.live.has(sky));
    env.size=8;env.prepare();assert.equal(env.residentSize,8);env.useProcedural();assert.equal(env.hdrSourceCPUBytes,0);
    resources.dispose();
});

// Recoverable assets keep their source identity, not a second copy of GPU IBL.
// One-shot prepared cubes and borrowed setHDR pixels retain their old contract.
async function recoverableFixture(renderer,source,size=32,profileSize=size){
    const read=(profile,signal)=>prepareEnvironmentHDRStream(stream(source),size,{maxSourceBytes:source.length,renderer,signal,includeSky:false,profileSize:profile});
    const prepared=await read(profileSize);prepared.reopenIBL=read;return prepared;
}
test('recoverable IBL uploads only the requested profile, releases all CPU derivatives and preserves exact profile bytes',async()=>{
    for(const bc of [true,false]){
        const {renderer,resources,writes}=fixture(bc),source=hdr(16,8),header=source.length-16*8*4;
        for(let i=0;i<128;i++)source.set([32+i%160,64+i%80,16+i%96,129+i%4],header+i*4);
        const original=await prepareEnvironmentHDRStream(stream(source),32,{maxSourceBytes:source.length,renderer,includeSky:false});
        const prepared=await recoverableFixture(renderer,source,32,16),env=new EnvironmentManager(renderer);let reads=0;
        const reopen=prepared.reopenIBL;prepared.reopenIBL=(...args)=>{reads++;return reopen(...args);};
        const sh=prepared.sh;assert.equal(prepared.iblProfileSize,16);
        if(bc){assert.deepEqual(Object.keys(prepared.compressedCubes),['16']);assert.deepEqual(prepared.compressedCubes[16],original.compressedCubes[16]);}
        else assert.deepEqual(prepared.cube,selectIBLCube(original.cube,16));
        env.usePreparedHDR(prepared);env.enabled=true;env.background=false;env.prepare();await env.iblTask;assert.equal(env.residentSize,16);assert.equal(env.iblCPUBytes,0);assert.equal(env.iblResidency.status,'resident');
        assert.equal(prepared.compressedCubes,undefined);assert.equal(prepared.cube,undefined);assert.equal(prepared.sh,sh);
        for(const size of [32,8,2,1,16]){
            const old=env.texture;env.size=size;env.prepare();const pending=env.iblTask;assert.ok(pending);assert.equal(env.texture,old);assert.equal(env.iblResidency.status,'loading');env.prepare();assert.equal(env.iblTask,pending);await pending;
            assert.equal(env.texture,old);assert.equal(env.iblResidency.status,'ready');env.prepare();assert.equal(env.texture,old);assert.ok(resources.live.has(old));assert.equal(env.iblResidency.status,'uploading');await env.iblTask;assert.equal(env.residentSize,size);assert.equal(env.iblCPUBytes,0);assert.equal(env.iblResidency.status,'resident');
            const expected=bc?original.compressedCubes[size]:selectIBLCube(original.cube,size);
            const uploaded=writes.filter(w=>w.dst.texture===env.texture);assert.equal(uploaded.length,6*expected.length);
            for(let mip=0;mip<expected.length;mip++)for(let face=0;face<6;face++){const data=expected[mip].faces[face];assert.deepEqual(uploaded[mip*6+face].data,new Uint8Array(data.buffer,data.byteOffset,data.byteLength));}
            await resources.waitForRetirements();assert.ok(!resources.live.has(old));env.prepare();
        }
        assert.equal(reads,5);env.enabled=false;env.prepare();await resources.waitForRetirements();assert.equal(env.residentSize,1);assert.equal(env.iblCPUBytes,0);env.prepare();assert.equal(reads,5);
        env.enabled=true;env.prepare();await env.iblTask;env.prepare();await env.iblTask;assert.equal(reads,6);assert.equal(env.residentSize,16);assert.equal(env.iblCPUBytes,0);
        env.useProcedural();resources.dispose();assert.equal(resources.bytes,0);
    }
});
test('recoverable IBL cancels superseded work, rejects stale publication and does not retry failures per frame',async()=>{
    const {renderer,resources}=fixture(),source=hdr(),prepared=await recoverableFixture(renderer,source),env=new EnvironmentManager(renderer);let reads=0,finish,fail=false;
    const reopen=prepared.reopenIBL;prepared.reopenIBL=async(profile,signal)=>{reads++;await new Promise(resolve=>{finish=resolve;});if(fail)throw Error('source unavailable');return reopen(profile,signal);};
    env.usePreparedHDR(prepared);env.enabled=true;env.background=false;env.prepare();await env.iblTask;const old=env.texture;
    env.size=16;env.prepare();const pending=env.iblTask;await new Promise(resolve=>setImmediate(resolve));env.size=8;env.prepare();assert.equal(env.iblTask,pending);assert.equal(reads,1);finish();await pending;assert.equal(env.texture,old);assert.equal(env.iblCPUBytes,0);
    env.prepare();await new Promise(resolve=>setImmediate(resolve));const second=env.iblTask;fail=true;finish();await second;assert.equal(env.iblResidency.status,'reload-failed');assert.equal(env.texture,old);for(let i=0;i<10;i++)env.prepare();assert.equal(reads,2);
    fail=false;env.size=4;env.prepare();await new Promise(resolve=>setImmediate(resolve));const third=env.iblTask;env.useProcedural();finish();await third;assert.equal(prepared.cube,undefined);assert.equal(prepared.compressedCubes,undefined);assert.equal(env.iblTask,null);env.prepare();assert.notEqual(env.texture,old);resources.dispose();
});
test('recoverable IBL budget denial preserves the previous GPU cube and is observable without repeat reads',async()=>{
    const {renderer,resources,resourcePolicy}=fixture(),prepared=await recoverableFixture(renderer,hdr()),env=new EnvironmentManager(renderer);let reads=0;const reopen=prepared.reopenIBL;prepared.reopenIBL=(...args)=>{reads++;return reopen(...args);};
    env.usePreparedHDR(prepared);env.enabled=true;env.background=false;env.prepare();await env.iblTask;await resources.waitForRetirements();const old=env.texture;resourcePolicy.plan.trackedTarget=resources.bytes;
    env.size=16;env.prepare();await env.iblTask;env.prepare();await env.iblTask;assert.equal(env.iblResidency.status,'upload-failed');assert.equal(env.texture,old);assert.equal(env.iblCPUBytes,0);for(let i=0;i<10;i++)env.prepare();assert.equal(reads,1);
    resourcePolicy.plan.trackedTarget=Infinity;env.size=8;env.prepare();await env.iblTask;env.prepare();await env.iblTask;assert.equal(env.residentSize,8);assert.equal(reads,2);resources.dispose();
});
test('project history retains only reopenable HDR metadata and restores IBL by asset identity',async()=>{
    const {renderer,resources}=fixture(),source=hdr(),env=new EnvironmentManager(renderer);renderer.environment=env;
    const id='asset-00000000-0000-0000-0000-000000000001';let reads=0;
    const project=new ProjectResources({renderer},new Map(),async key=>{assert.equal(key,id);reads++;return {path:'sky.hdr',stream:stream(source)};});
    const scene={version:1,nodes:[],settings:{environment:{background:{type:'solid',asset:id},lighting:{mode:'ibl',qualityPreset:'performance'}}}};
    await project.prepare(scene);const prepared=project.assets.get(id);assert.equal(prepared.iblProfileSize,32);assert.equal(reads,1);
    // The asset may enter history before its first GPU upload.
    project.releaseUnused({version:1,nodes:[]},[[id]]);assert.equal(project.assets.get(id),prepared);assert.equal(prepared.compressedCubes,undefined);assert.equal(prepared.iblProfileSize,undefined);
    await project.prepare(scene);env.usePreparedHDR(prepared);env.configureLightingQuality('performance');env.enabled=true;env.background=false;env.prepare();await env.iblTask;env.prepare();await env.iblTask;assert.equal(env.residentSize,32);assert.equal(env.iblCPUBytes,0);assert.equal(reads,2);
    env.useProcedural();project.dispose();await resources.waitForRetirements();resources.dispose();
});

test('return to the active profile cancels the obsolete IBL request without rereading the resident cube',async()=>{
    const {renderer,resources}=fixture(),prepared=await recoverableFixture(renderer,hdr()),env=new EnvironmentManager(renderer);let reads=0,finish;
    const reopen=prepared.reopenIBL;prepared.reopenIBL=async(profile,signal)=>{reads++;await new Promise(resolve=>{finish=resolve;});return reopen(profile,signal);};
    env.usePreparedHDR(prepared);env.enabled=true;env.background=false;env.configureLightingQuality('performance');env.prepare();await env.iblTask;const old=env.texture;
    // Direct loadHDR permits smaller profiles; scene quality switches are 32/64/128.
    env.size=16;env.prepare();const pending=env.iblTask;await new Promise(resolve=>setImmediate(resolve));env.configureLightingQuality('performance');env.prepare();assert.equal(env.texture,old);
    finish();await pending;for(let i=0;i<10;i++)env.prepare();assert.equal(reads,1);assert.equal(env.texture,old);assert.equal(env.iblResidency.status,'resident');assert.equal(env.iblCPUBytes,0);resources.dispose();
});
test('loadHDR uses the single-profile path and restores another size from the URL without retaining IBL arrays',async()=>{
    const {renderer,resources}=fixture(),env=new EnvironmentManager(renderer),source=hdr(),url='data:application/octet-stream;base64,'+Buffer.from(source).toString('base64');
    env.enabled=true;env.background=false;await env.loadHDR(url,{size:32});const prepared=env.preparedHDR;assert.deepEqual(Object.keys(prepared.compressedCubes),['32']);env.prepare();await env.iblTask;assert.equal(env.iblCPUBytes,0);const old=env.texture;
    env.size=16;env.prepare();await env.iblTask;assert.equal(env.texture,old);env.prepare();assert.equal(env.texture,old);await env.iblTask;assert.equal(env.residentSize,16);assert.equal(env.iblCPUBytes,0);await resources.waitForRetirements();assert.ok(!resources.live.has(old));env.useProcedural();resources.dispose();
});

test('background-only restoration does not reread the IBL solely for a temporary panorama fallback',async()=>{
    const {renderer,resources}=fixture(),source=hdr(),prepared=await recoverableFixture(renderer,source),env=new EnvironmentManager(renderer);let skyReads=0,iblReads=0;
    const reopen=prepared.reopenIBL;prepared.reopenIBL=(...args)=>{iblReads++;return reopen(...args);};
    prepared.reopenSky=signal=>{skyReads++;return prepareEnvironmentHDRStream(stream(source),32,{maxSourceBytes:source.length,renderer,signal,includeIBL:false});};
    env.usePreparedHDR(prepared);env.enabled=false;env.backgroundOnly=true;env.prepare();const task=prepared.skyTask;assert.ok(task);assert.equal(env.iblTask,undefined);assert.equal(env.iblCPUBytes,0);await task;env.prepare();assert.equal(skyReads,1);assert.equal(iblReads,0);assert.equal(env.residentSize,1);assert.equal(env.iblCPUBytes,0);assert.ok(prepared.skyView);
    env.useProcedural();await resources.waitForRetirements();resources.dispose();
});

test('selective 128 IBL bake evaluates only requested rows with exact full-chain remap parity',async()=>{
    const source=hdr(32,16),header=source.length-32*16*4;
    for(let i=0;i<512;i++)source.set([17+i%223,51+i%190,9+i%127,120+i%20],header+i*4);
    for(const bc of [false,true]){
        const {renderer,resources}=fixture(bc);
        const read=async profileSize=>{const work=new CooperativeWork({renderer});const prepared=await prepareEnvironmentHDRStream(stream(source),128,{maxSourceBytes:source.length,renderer,work,includeSky:false,profileSize});return {prepared,work};};
        const full=await read(undefined);
        for(const size of [128,64,32,16,8,4,2,1]){
            const {prepared,work}=await read(size);
            assert.deepEqual(prepared.sh,full.prepared.sh);assert.deepEqual(prepared.dominant,full.prepared.dominant);
            if(bc)assert.deepEqual(prepared.compressedCubes[size],full.prepared.compressedCubes[size]);
            else assert.deepEqual(prepared.cube,selectIBLCube(full.prepared.cube,size));
            assert.equal(work.stages['HDR GGX prefilter row'].calls,6*(2*size-1)+1);
            assert.equal(work.decodedReserved,0);assert.equal(work.inputReserved,0);
            if(size<128)assert.ok(work.peakDecodedReserved<full.work.peakDecodedReserved);
        }
        resources.dispose();
    }
});

test('project HDR restores simultaneous panorama and IBL through one read, with exact uploads and no steady-state IO',async()=>{
    for(const bc of [true,false]){
        const {renderer,resources,writes}=fixture(bc),source=hdr(16,8),env=new EnvironmentManager(renderer);renderer.environment=env;
        const id='asset-00000000-0000-0000-0000-000000000001';let reads=0;
        const project=new ProjectResources({renderer},new Map(),async()=>{reads++;return {path:'environment.hdr',stream:stream(source)};});
        await project.prepare({version:1,nodes:[],settings:{environment:{background:{type:'solid',asset:id}}}});
        const prepared=project.assets.get(id);env.usePreparedHDR(prepared);env.enabled=true;env.background=false;env.prepare();await env.iblTask;const old=env.texture;
        env.size=16;env.background=true;env.prepare();const task=env.iblTask;assert.ok(task);assert.equal(prepared.skyTask,task);env.prepare();assert.equal(env.iblTask,task);assert.equal(env.texture,old);
        await task;assert.equal(reads,2);assert.equal(env.texture,old);assert.equal(prepared.background.status,'native');assert.ok(prepared.skyView);env.prepare();assert.equal(env.texture,old);await env.iblTask;assert.equal(env.residentSize,16);assert.equal(env.iblCPUBytes,0);
        const expected=await prepareEnvironmentHDRStream(stream(source),prepared.size,{maxSourceBytes:source.length,renderer,includeSky:false,profileSize:16});
        const levels=bc?expected.compressedCubes[16]:expected.cube,uploads=writes.filter(w=>w.dst.texture===env.texture);
        for(let mip=0;mip<levels.length;mip++)for(let face=0;face<6;face++){const data=levels[mip].faces[face];assert.deepEqual(uploads[mip*6+face].data,new Uint8Array(data.buffer,data.byteOffset,data.byteLength));}
        await resources.waitForRetirements();assert.ok(!resources.live.has(old));for(let i=0;i<10;i++)env.prepare();assert.equal(reads,2);
        env.useProcedural();project.dispose();await resources.waitForRetirements();resources.dispose();assert.equal(resources.bytes,0);
    }
});

test('combined HDR request retires stale panorama on cancellation and rebuilds only the remaining consumer',async()=>{
    const {renderer,resources}=fixture(),source=hdr(),env=new EnvironmentManager(renderer),prepared=await recoverableFixture(renderer,source);let combined=0,ibl=0,sky=0,finish;
    const read=(profile,signal,includeSky=true)=>prepareEnvironmentHDRStream(stream(source),32,{maxSourceBytes:source.length,renderer,signal,includeSky,profileSize:profile});
    const original=prepared.reopenIBL;prepared.reopenIBL=(...args)=>{ibl++;return original(...args);};
    prepared.reopenSky=signal=>{sky++;return prepareEnvironmentHDRStream(stream(source),32,{maxSourceBytes:source.length,renderer,signal,includeIBL:false});};
    // Deliberately ignore cancellation in this test double to exercise late result disposal.
    prepared.reopenCombined=async profile=>{combined++;const next=await read(profile);await new Promise(resolve=>{finish=resolve;});return next;};
    env.usePreparedHDR(prepared);env.enabled=true;env.background=false;env.prepare();await env.iblTask;const old=env.texture;env.size=16;env.background=true;env.prepare();const task=env.iblTask;
    while(!finish)await new Promise(resolve=>setImmediate(resolve));env.background=false;env.prepare();finish();await task;await resources.waitForRetirements();
    assert.equal(env.texture,old);assert.equal(prepared.background.status,'not-required');assert.equal(env.iblCPUBytes,0);assert.ok(![...resources.live.values()].some(v=>v.label==='environment HDR background'));
    env.prepare();await env.iblTask;env.prepare();await env.iblTask;assert.equal(env.residentSize,16);assert.equal(env.iblCPUBytes,0);assert.deepEqual([combined,ibl,sky],[1,1,0]);
    env.background=true;env.prepare();await prepared.skyTask;env.prepare();assert.deepEqual([combined,ibl,sky],[1,1,1]);env.useProcedural();await resources.waitForRetirements();resources.dispose();assert.equal(resources.bytes,0);
});

test('combined HDR source mismatch preserves old cube, retires candidate panorama and never retries on idle frames',async()=>{
    const {renderer,resources}=fixture(),source=hdr(),env=new EnvironmentManager(renderer),prepared=await recoverableFixture(renderer,source);let combined=0;
    prepared.reopenSky=()=>assert.fail('Unexpected separate sky read');
    prepared.reopenCombined=async profile=>{combined++;const next=await prepareEnvironmentHDRStream(stream(source),32,{maxSourceBytes:source.length,renderer,profileSize:profile});next.sh[0]+=1;return next;};
    env.usePreparedHDR(prepared);env.enabled=true;env.background=false;env.prepare();await env.iblTask;const old=env.texture;env.size=16;env.background=true;env.prepare();await env.iblTask;await resources.waitForRetirements();
    assert.equal(env.texture,old);assert.equal(env.iblResidency.status,'reload-failed');assert.equal(prepared.background.status,'reload-failed');assert.equal(env.iblCPUBytes,0);assert.ok(![...resources.live.values()].some(v=>v.label==='environment HDR background'));
    for(let i=0;i<10;i++)env.prepare();assert.equal(combined,1);resources.dispose();
});

test('recoverable IBL rejects scoped GPU errors and stale uploads without replacing the resident cube',async()=>{
    const {renderer,resources,device}=fixture(),prepared=await recoverableFixture(renderer,hdr(),8),env=new EnvironmentManager(renderer);
    env.usePreparedHDR(prepared);env.enabled=true;env.background=false;env.prepare();await env.iblTask;await resources.waitForRetirements();
    const old=env.texture,oldRevision=env.revision,baseline=resources.bytes,stack=[];let releaseValidation,entered,mode='validation';
    const originalWrite=device.queue.writeTexture;
    device.pushErrorScope=kind=>stack.push({kind,error:null});
    device.popErrorScope=()=>{const scope=stack.pop();assert.ok(scope);if(scope.kind==='validation')return new Promise(resolve=>{releaseValidation=()=>resolve(scope.error);entered();});return Promise.resolve(scope.error);};
    device.queue.writeTexture=(...args)=>{assert.equal(stack.length,2);if(mode==='validation')stack.at(-1).error={message:'invalid IBL upload'};if(mode==='oom')stack[0].error={message:'IBL allocation denied'};return originalWrite(...args);};
    let reads=0;const reopen=prepared.reopenIBL;prepared.reopenIBL=(...args)=>{reads++;assert.equal(stack.length,0);return reopen(...args);};
    for(const [size,failure] of [[4,'validation'],[2,'oom'],[1,'stale']]){
        mode=failure;env.size=size;env.prepare();await env.iblTask;assert.equal(env.iblResidency.status,'ready');
        const ready=new Promise(resolve=>entered=resolve);env.prepare();const upload=env.iblTask;await ready;
        assert.equal(stack.length,0);assert.equal(env.texture,old);assert.equal(env.revision,oldRevision);assert.ok(resources.bytes>baseline);assert.equal(env.iblCPUBytes,0);
        env.prepare();assert.equal(env.iblTask,upload);
        if(failure==='stale'){env.size=8;env.prepare();}
        releaseValidation();await upload;await resources.waitForRetirements();assert.equal(env.texture,old);assert.equal(env.revision,oldRevision);assert.equal(resources.bytes,baseline);
        if(failure!=='stale'){assert.equal(env.iblResidency.status,'upload-failed');assert.match(env.iblResidency.error,/invalid IBL upload|IBL allocation denied/);const n=reads;for(let i=0;i<5;i++)env.prepare();assert.equal(reads,n);}
        else assert.equal(env.iblResidency.status,'resident');
    }
    assert.equal(reads,3);env.useProcedural();resources.dispose();assert.equal(resources.bytes,0);
});

// Static environments share the old lighting oracle but have independent sky residency.
test('six named HDR faces preserve orientation, native sky layers and exact shared IBL bake',async()=>{
    const {prepareEnvironmentImages,cubeSampler,cubeDirection,bakeCube,diffuseSH}=await import('../src/renderer/environment.js');
    const {ENVIRONMENT_FACES}=await import('../src/assets/environment-document.js');
    const {renderer,resources,work,writes}=fixture(false),names=[],faces=[],sources={};
    for(let i=0;i<6;i++){
        const bytes=hdr(4,4),pixels=new Float32Array(4*4*3),start=bytes.length-4*4*4;
        for(let p=0;p<16;p++){const rgb=[16+i*16+p,32+p*2,48+i*8];bytes.set([...rgb,130],start+p*4);pixels.set(rgb.map(v=>v/64),p*3);}
        faces.push(pixels);sources[ENVIRONMENT_FACES[i]]=bytes;
    }
    const sample=cubeSampler(4,faces);
    for(let face=0;face<6;face++)for(const [x,y] of [[0,0],[1,2],[3,3]]){
        const dir=cubeDirection(face,2*(x+.5)/4-1,2*(y+.5)/4-1),expected=faces[face].subarray((y*4+x)*3,(y*4+x)*3+3);
        sample(dir).forEach((v,i)=>near(v,expected[i],1e-6));
    }
    // Independent directions check the +Z front and the up/down face orientation.
    assert.deepEqual(sample([1,-.25,-.25]),Array.from(faces[0].subarray(30,33)));
    assert.deepEqual(sample([-.25,1,.25]),Array.from(faces[2].subarray(27,30)));
    assert.deepEqual(sample([.25,-1,-.25]),Array.from(faces[3].subarray(30,33)));
    assert.deepEqual(sample([.25,-.25,1]),Array.from(faces[4].subarray(30,33)));
    assert.deepEqual(sample([-.25,-.25,-1]),Array.from(faces[5].subarray(30,33)));
    const prepared=await prepareEnvironmentImages(name=>{names.push(name);return sources[name];},4,{projection:'cube',renderer,work});
    assert.deepEqual(names,ENVIRONMENT_FACES);assert.deepEqual(prepared.cube,bakeCube(sample,4));assert.deepEqual(prepared.sh,diffuseSH(sample));
    assert.equal(prepared.background.projection,'cube');assert.equal(prepared.background.bytes,6*4*4*8);assert.deepEqual(prepared.sky.d.size,[4,4,6]);
    assert.deepEqual(writes.map(w=>w.dst.origin[2]),[0,1,2,3,4,5]);
    assert.equal(work.inputReserved,0);assert.equal(work.decodedReserved,0);assert.equal(work.peakInputReserved,Math.max(...Object.values(sources).map(b=>b.length)));
    const env=new EnvironmentManager(renderer);env.usePreparedHDR(prepared);env.enabled=true;env.prepare();assert.equal(env.skyCubeView,prepared.skyView);assert.equal(env.bindings(true)[1],prepared.skyView);assert.equal(env.bindings()[1],env.view);assert.notEqual(env.skyCubeView,env.view);
    env.enabled=false;env.backgroundOnly=true;env.prepare();assert.equal(env.residentSize,1);assert.equal(env.skyCubeView,prepared.skyView);
    env.useProcedural();releaseEnvironmentSky(renderer,prepared);await resources.waitForRetirements();assert.equal(env.skyCubeView,env.view);resources.dispose();assert.equal(resources.bytes,0);
});

test('direct cube sources are reopenable; invalid later faces and cancellation roll back the staged sky',async()=>{
    const {prepareEnvironmentImages}=await import('../src/renderer/environment.js');
    const {ENVIRONMENT_FACES}=await import('../src/assets/environment-document.js');
    const {renderer,resources,work}=fixture(true),source=hdr(4,4),faces=Object.fromEntries(ENVIRONMENT_FACES.map(name=>[name,new Blob([source])]));
    const env=new EnvironmentManager(renderer);env.enabled=true;await env.loadEnvironment(faces,{size:4});env.prepare();await env.iblTask;await resources.waitForRetirements();
    assert.equal(env.iblResidency.status,'resident');assert.equal(env.iblCPUBytes,0);assert.equal(env.preparedHDR.background.format,'bc6h-rgb-ufloat');assert.equal(env.preparedHDR.background.bytes,96);
    const old=env.preparedHDR,oldCube=env.texture;env.background=false;env.prepare();await resources.waitForRetirements();assert.equal(old.skyView,null);assert.equal(env.texture,oldCube);
    env.background=true;env.prepare();await old.skyTask;assert.ok(old.skyView);assert.equal(env.skyCubeView,old.skyView);assert.equal(env.texture,oldCube);
    const baseline=resources.bytes;
    await assert.rejects(env.loadEnvironment({...faces,back:new Blob([hdr(8,8)])},{size:4}),/equal square dimensions/);
    await resources.waitForRetirements();assert.equal(env.preparedHDR,old);assert.equal(env.texture,oldCube);assert.equal(resources.bytes,baseline);
    await assert.rejects(env.loadEnvironment({right:faces.right},{size:4}),/six environment faces/);
    const controller=new AbortController();await assert.rejects(prepareEnvironmentImages(name=>{if(name==='up')controller.abort();return source;},4,{projection:'cube',renderer,work,signal:controller.signal}),/abort/i);
    await resources.waitForRetirements();assert.equal(resources.bytes,baseline);assert.equal(work.inputReserved,0);assert.equal(work.decodedReserved,0);
    env.useProcedural();await resources.waitForRetirements();resources.dispose();assert.equal(resources.bytes,0);
});
