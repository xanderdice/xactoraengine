import {BrowserWorkerAdapter} from './helpers/browser-worker.js';
import test from 'node:test';import assert from 'node:assert/strict';
import {CooperativeWork,yieldToTask} from '../src/core/cooperative-work.js';import {TextureManager,rgbaMipChain} from '../src/gpu/textures.js';import {Resources} from '../src/gpu/resources.js';
test('work yields actual scheduler task only with an active engine, records phase and aborts after disposal',async()=>{let now=0,tasks=0;const engine={running:true,clock:{fps:60}},w=new CooperativeWork(engine,{now:()=>now,yieldTask:async()=>{tasks++;}});w.run('geometry',()=>now+=2);assert.equal(w.checkpoint(),null);w.run('geometry',()=>now+=2);await w.checkpoint();assert.equal(tasks,1);assert.equal(w.report().stages.geometry.totalMs,4);w.observeFrame(.1);assert.equal(w.report().framesOverBudget,1);engine.running=false;w.run('geometry',()=>now+=10);assert.equal(w.checkpoint(),null);engine.disposed=true;assert.throws(()=>w.checkpoint(),/disposed/);});
test('cooperative RGBA mips match synchronous bytes and deduplication, including odd edges and normals',async()=>{globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2};const device={features:new Set(),limits:{maxTextureDimension2D:4096},createTexture(d){return {width:d.size[0],height:d.size[1],destroy(){}};},queue:{writeTexture(){}}},tm=new TextureManager(device,new Resources(device));let now=0;const work=new CooperativeWork({running:true,clock:{fps:60}},{now:()=>now+=.5,yieldTask:async()=>{}});const data=Uint8Array.from({length:31*17*4},(_,i)=>(i*37)%256);for(const options of [{colorSpace:'srgb'},{colorSpace:'linear',normal:true}]){const expected=rgbaMipChain(31,17,data,options),h=await tm.rgbaAsync(31,17,data,options,work);assert.deepEqual(h.source.levels,expected.levels);assert.equal(h,tm.rgba(31,17,data,options));}assert.ok(work.yields>0);assert.ok(work.report().stages.textureHash.calls>0);tm.dispose();});

function textureFixture(){globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2};const device={features:new Set(),limits:{maxTextureDimension2D:4096},createTexture(d){return {width:d.size[0],height:d.size[1],destroy(){}};},queue:{writeTexture(){}}};return new TextureManager(device,new Resources(device));}
test('persistent texture worker preserves mip bytes, caller ownership and deduplication',async()=>{
 const old=globalThis.Worker;globalThis.Worker=BrowserWorkerAdapter;const tm=textureFixture(),work=new CooperativeWork({running:false});
 const w=257,h=259,data=Uint8Array.from({length:w*h*4},(_,i)=>(i*37+Math.floor(i/19))%256),original=data.slice();
 try{for(const options of [{colorSpace:'srgb'},{colorSpace:'linear',normal:true},{colorSpace:'linear',mipmaps:false}]){
  const actual=await tm.rgbaAsync(w,h,data,options,work);assert.deepEqual(actual.source,rgbaMipChain(w,h,data,options));assert.equal(actual,tm.rgba(w,h,data,options));assert.deepEqual(data,original);
 }assert.equal(work.texturePreparation.workerJobs,3);assert.equal(work.texturePreparation.cooperativeJobs,0);assert.equal(tm.jobs.report().created,1);assert.equal(tm.jobs.report().active,0);assert.equal(work.report().stages.textureMipmaps,undefined);
 }finally{tm.dispose();globalThis.Worker=old;}assert.equal(tm.resources.bytes,0);assert.equal(tm.jobs.slots.size,0);
});
test('worker failure and small memory budgets fall back without detaching the texture',async()=>{
 const old=globalThis.Worker;globalThis.Worker=class{postMessage(){queueMicrotask(()=>this.onerror?.({message:'fixture crash'}));}terminate(){}};
 const tm=textureFixture(),work=new CooperativeWork({running:false}),data=new Uint8Array(256*256*4).fill(127);
 try{const h=await tm.rgbaAsync(256,256,data,{},work);assert.equal(h,tm.rgba(256,256,data));assert.equal(work.texturePreparation.workerFailures,1);assert.equal(work.texturePreparation.cooperativeJobs,1);tm.release(h);tm.setBudget(400000);await tm.rgbaAsync(256,256,data,{},work);assert.equal(tm.jobs.report().submitted,1);assert.equal(work.texturePreparation.cooperativeJobs,2);assert.equal(data.byteLength,262144);
 }finally{tm.dispose();globalThis.Worker=old;}assert.equal(tm.resources.bytes,0);
});
test('disposing with a texture job in flight cancels without allocating a GPU texture',async()=>{
 const old=globalThis.Worker;globalThis.Worker=class{postMessage(){}terminate(){}};const tm=textureFixture(),work=new CooperativeWork({running:false});
 try{const pending=tm.rgbaAsync(256,256,new Uint8Array(262144),{},work);tm.dispose();await assert.rejects(pending,/aborted|disposed/i);assert.equal(tm.resources.bytes,0);assert.equal(tm.jobs.slots.size,0);}finally{tm.dispose();globalThis.Worker=old;}
});

test('concurrent imports use one texture worker without adding an unbounded queue',async()=>{
 const old=globalThis.Worker;globalThis.Worker=BrowserWorkerAdapter;const tm=textureFixture(),a=new CooperativeWork({running:false}),b=new CooperativeWork({running:false}),pixels=new Uint8Array(262144).fill(23);
 try{const [first,second]=await Promise.all([tm.rgbaAsync(256,256,pixels,{},a),tm.rgbaAsync(256,256,pixels,{},b)]);assert.equal(first,second);assert.equal(a.texturePreparation.workerJobs,1);assert.equal(b.texturePreparation.cooperativeJobs,1);assert.equal(tm.jobs.report().created,1);assert.equal(tm.jobs.report().submitted,1);}
 finally{tm.dispose();globalThis.Worker=old;}assert.equal(tm.resources.bytes,0);
});

test('lossless CPU mip compaction transfers fewer bytes and restores exact RGBA uploads',async()=>{
 const old=globalThis.Worker;globalThis.Worker=BrowserWorkerAdapter;const tm=textureFixture();tm.compactSources=true;const writes=[];tm.device.queue.writeTexture=(_target,data)=>writes.push(data.slice());
 const n=256,data=new Uint8Array(n*n*4);for(let i=0;i<data.length;i+=4){data[i]=(i>>>2)%251;data[i+1]=(i>>>4)%253;data[i+2]=(i>>>6)%255;data[i+3]=255;}
 const expected=rgbaMipChain(n,n,data),work=new CooperativeWork({running:false});
 try{const h=await tm.rgbaAsync(n,n,data,{},work);assert.equal(work.texturePreparation.workerJobs,1);assert.deepEqual(writes,expected.levels.map(l=>l.data));assert.equal(tm.report().sourceBytes,267612);assert.equal(tm.report().compactLevels,2);assert.equal(h.bytes,349524);assert.equal(tm.rgba(n,n,data),h);assert.equal(work.texturePreparation.transferredBytes,267612);
 writes.length=0;tm.setMip(h,1);assert.deepEqual(writes,expected.levels.slice(1).map(l=>l.data));writes.length=0;tm.setMip(h,0);assert.deepEqual(writes,expected.levels.map(l=>l.data));tm.release(h);assert.equal(tm.report().sourceBytes,0);assert.equal(tm.resources.bytes,0);
 }finally{tm.dispose();globalThis.Worker=old;}
});
test('cooperative lossless source packing handles constant maps, normals, odd dimensions and fully varying data',async()=>{
 const old=globalThis.Worker;globalThis.Worker=undefined;const tm=textureFixture();tm.compactSources=true;const writes=[];tm.device.queue.writeTexture=(_target,data)=>writes.push(data.slice());
 try{for(const [n,m,pixel,options] of [[257,259,i=>[128,128,255,255],{colorSpace:'linear',normal:true}],[257,259,i=>[i%251,33,i%239,i%253],{colorSpace:'linear'}],[257,259,i=>[i%251,i%253,i%239,i%247],{mipmaps:false}]]){
  const data=new Uint8Array(n*m*4);for(let i=0;i<n*m;i++)data.set(pixel(i),i*4);const ref=rgbaMipChain(n,m,data,options);writes.length=0;const work=new CooperativeWork({running:false}),h=await tm.rgbaAsync(n,m,data,options,work);assert.deepEqual(writes,ref.levels.map(l=>l.data));assert.equal(tm.rgba(n,m,data,options),h);if(options.mipmaps===false)assert.equal(tm.report().compactLevels,0);else assert.ok(tm.report().compactLevels>0);tm.release(h);
 }assert.equal(tm.report().sourceBytes,0);assert.equal(tm.resources.bytes,0);}finally{tm.dispose();globalThis.Worker=old;}
});

test('repeat RGBA preparation bypasses Worker, compares exact unsampled pixels and respects mip recipe',async()=>{
 const old=globalThis.Worker;globalThis.Worker=BrowserWorkerAdapter;const tm=textureFixture(),a={},b={},n=256,data=new Uint8Array(n*n*4).fill(37);let writes=0;tm.device.queue.writeTexture=()=>writes++;
 const work=()=>new CooperativeWork({running:false});
 try{const first=work(),h=await tm.rgbaAsync(n,n,data,{owner:a},first);const originalWrites=writes,repeat=work();assert.equal(await tm.rgbaAsync(n,n,data.slice(),{owner:b},repeat),h);assert.equal(repeat.texturePreparation.reusedSources,1);assert.equal(repeat.texturePreparation.workerJobs,0);assert.equal(repeat.texturePreparation.transferredBytes,0);assert.equal(writes,originalWrites);assert.equal(tm.jobs.report().submitted,1);
 const changed=data.slice();changed[17]=38;const miss=work(),other=await tm.rgbaAsync(n,n,changed,{owner:b},miss);assert.notEqual(other,h);assert.equal(miss.texturePreparation.workerJobs,1);assert.deepEqual(other.source,rgbaMipChain(n,n,changed));
 for(const options of [{colorSpace:'linear'},{mipmaps:false}]){const w=work(),different=await tm.rgbaAsync(n,n,data,{...options,owner:b},w);assert.notEqual(different,h);assert.equal(w.texturePreparation.reusedSources,0);assert.deepEqual(different.source,rgbaMipChain(n,n,data,options));}
 await assert.rejects(tm.rgbaAsync(n,n,data,{normal:true,owner:b},work()),/Expected RGBA8/);
 tm.releaseOwner(a);assert.ok(tm.handles.has(h));tm.releaseOwner(b);assert.equal(tm.rgbaCache.size,0);assert.equal(tm.report().sourceBytes,0);assert.equal(tm.resources.bytes,0);
 }finally{tm.dispose();globalThis.Worker=old;}
});
test('different residency policies share immutable CPU mip backing without sharing GPU handle',async()=>{
 const tm=textureFixture(),a={},b={},n=256,data=new Uint8Array(n*n*4).fill(12),first=new CooperativeWork({running:false}),second=new CooperativeWork({running:false});
 try{const full=await tm.rgbaAsync(n,n,data,{owner:a},first),coarse=await tm.rgbaAsync(n,n,data,{owner:b,baseMip:1},second);assert.notEqual(full,coarse);assert.equal(full.source,coarse.source);assert.equal(second.texturePreparation.reusedSources,1);assert.equal(tm.report().uniqueSources,1);assert.equal(tm.report().sourceBytes,349524);assert.equal(tm.bytes,349524+87380);tm.releaseOwner(a);assert.equal(tm.report().sourceBytes,349524);tm.setMip(coarse,0);assert.equal(coarse.bytes,349524);tm.releaseOwner(b);assert.equal(tm.rgbaCache.size,0);assert.equal(tm.report().sourceBytes,0);assert.equal(tm.resources.bytes,0);}
 finally{tm.dispose();}
});


test('compact source cache reuses exact pixels without expanding backing; misses still validate all pixels',async()=>{
 const tm=textureFixture(),n=256,data=new Uint8Array(n*n*4).fill(37),owner={};tm.compactSources=true;
 const work=()=>new CooperativeWork({running:false});
 try{
  const first=work(),h=await tm.rgbaAsync(n,n,data,{owner},first);assert.equal(tm.report().sourceBytes,21852);
  const repeat=work();assert.equal(await tm.rgbaAsync(n,n,data.slice(),{owner},repeat),h);assert.equal(repeat.texturePreparation.reusedSources,1);assert.equal(repeat.texturePreparation.cooperativeJobs,0);assert.equal(repeat.texturePreparation.workerJobs,0);
  const changed=data.slice();changed[17]=38;const miss=work(),other=await tm.rgbaAsync(n,n,changed,{owner},miss);assert.notEqual(other,h);assert.equal(miss.texturePreparation.reusedSources,0);
  tm.releaseOwner(owner);assert.equal(tm.rgbaCache.size,0);assert.equal(tm.report().sourceBytes,0);assert.equal(tm.resources.bytes,0);
 }finally{tm.dispose();}
});

test('wait start yields a real task before starting after budget, even in paused import; ownership is returned before further abort checks',async()=>{
    let now=0;const events=[],engine={running:false,clock:{fps:60}};
    const work=new CooperativeWork(engine,{now:()=>now,yieldTask:async()=>events.push('task')});
    work.run('prepare',()=>now+=5);
    const result=await work.wait('write',()=>{events.push('write');now+=9;return {owned:true};});
    assert.deepEqual(events,['task','write']);assert.deepEqual(result,{owned:true});
    assert.equal(work.report().maxSliceMs,9);assert.equal(work.report().slowOperations[0].stage,'writeStart');
    assert.equal(work.report().slowOperations[0].startedAt,5);
    work.abort();await assert.rejects(work.wait('next',()=>assert.fail('aborted operation ran')));
    assert.equal(await work.wait('cleanup',()=>42,false),42);
});


test('geometry normal-priority checkpoint uses a real task hook without changing budget or cancellation',async()=>{
    let now=0,normal=0,boosted=0;
    const w=new CooperativeWork({running:true,clock:{fps:60}},{now:()=>now,yieldTask:async()=>{boosted++;},normalYieldTask:async()=>{normal++;}});
    w.run('geometrySourceCopy',()=>now+=4);await w.checkpoint(true,true);assert.equal(normal,1);assert.equal(boosted,0);assert.equal(w.sliceMs,0);assert.equal(w.maxSliceMs,4);
    w.run('other',()=>now+=4);await w.checkpoint();assert.equal(boosted,1);assert.equal(w.yields,2);
    w.abort(Error('geometry cancelled'));assert.throws(()=>w.checkpoint(true,true),/geometry cancelled/);
});

test('paused visible editor yields normal-priority tasks at the existing import budget',async()=>{
    const previous=globalThis.document;globalThis.document={hidden:false};
    try{
        let now=0,normal=0,boosted=0;const work=new CooperativeWork({running:false,clock:{fps:60}},{now:()=>now,yieldTask:async()=>{boosted++;},normalYieldTask:async()=>{normal++;}});
        work.run('upload',()=>now+=4);await work.checkpoint();assert.equal(normal,1);assert.equal(boosted,0);assert.equal(work.maxSliceMs,4);
        globalThis.document.hidden=true;work.run('upload',()=>now+=4);assert.equal(work.checkpoint(),null);assert.equal(normal,1);
    }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});

test('startup yield schedules a task beyond the microtask checkpoint',async()=>{let done=false;const task=yieldToTask().then(()=>{done=true;});await Promise.resolve();assert.equal(done,false);await task;assert.equal(done,true);});
