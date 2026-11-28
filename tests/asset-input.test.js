import test from 'node:test';
import assert from 'node:assert/strict';
import {readAssetBytes} from '../src/assets/asset-input.js';
import {loadGLB,loadGLBAnimationClips} from '../src/assets/glb.js';
import {ResourcePolicy} from '../src/gpu/resource-policy.js';

const read=(input,maxBytes=4,signal)=>readAssetBytes(input,{maxBytes,label:'GLB',signal});
test('bounded asset input preserves byte views and rejects oversized memory and blobs before reading',async()=>{
 const bytes=Uint8Array.of(9,1,2,3,4,9),view=bytes.subarray(1,5);const result=await read(view);assert.deepEqual(result,view);assert.equal(result.buffer,bytes.buffer);
 assert.deepEqual(new Uint8Array(await read(new Blob([view]))),view);
 const blob=new Blob([bytes]);blob.arrayBuffer=()=>{throw Error('must not read');};await assert.rejects(read(blob),/byte limit/);await assert.rejects(read(bytes.buffer),/byte limit/);await assert.rejects(read(view,0),/invalid input limit/);
});
test('network cap checks declared and actual bytes, cancels body, and ignores encoded length',async()=>{
 const old=fetch;let cancelled=0,pulls=0;const stream=()=>new ReadableStream({pull(c){pulls++;c.enqueue(Uint8Array.of(1,2,3));},cancel(){cancelled++;}},{highWaterMark:0});
 try{
  globalThis.fetch=async()=>new Response(stream(),{headers:{'content-length':'6'}});await assert.rejects(read('test'),/byte limit/);assert.equal(pulls,0);assert.equal(cancelled,1);
  globalThis.fetch=async()=>new Response(stream());await assert.rejects(read('test'),/byte limit/);assert.equal(pulls,2);assert.equal(cancelled,2);
  globalThis.fetch=async()=>new Response(new ReadableStream({start(c){c.enqueue(Uint8Array.of(1,2));c.enqueue(Uint8Array.of(3,4));c.close();}}),{headers:{'content-length':'99','content-encoding':'gzip'}});assert.deepEqual(await read('test'),Uint8Array.of(1,2,3,4));
  globalThis.fetch=async()=>new Response(null,{status:404});await assert.rejects(read('test'),/HTTP 404/);
 }finally{globalThis.fetch=old;}
});
test('GLB source admission happens before parsing and external abort stops pending network read',async()=>{
 const engine={renderer:{resourcePolicy:new ResourcePolicy({bytes:0,optionalLODBytes:0},2)},_activeGLBImports:new Set()};const old=fetch;let fetchSignal;
 try{
  const cap=engine.renderer.resourcePolicy.streamingSourceBudget();assert.equal(cap,24*1048576);
  globalThis.fetch=async()=>new Response(Uint8Array.of(1),{headers:{'content-length':String(cap+1)}});
  await assert.rejects(loadGLB(engine,'big.glb'),/byte limit/);assert.equal(engine.lastGLBImport.success,false);assert.equal(engine.lastGLBImport.stages.parseGLB,undefined);assert.equal(engine._activeGLBImports.size,0);
  await assert.rejects(loadGLBAnimationClips(new Blob([Uint8Array.of(1,2)]),{maxInputBytes:1}),/byte limit/);
  globalThis.fetch=(_,options)=>{fetchSignal=options.signal;return new Promise((resolve,reject)=>fetchSignal.addEventListener('abort',()=>reject(fetchSignal.reason),{once:true}));};
  const controller=new AbortController(),pending=loadGLB(engine,'slow.glb',{signal:controller.signal});assert.equal(engine._activeGLBImports.size,1);controller.abort(Error('cancel test'));await assert.rejects(pending,/cancel test/);assert.equal(fetchSignal.aborted,true);assert.equal(engine._activeGLBImports.size,0);
  const before=new AbortController();before.abort(Error('preaborted'));await assert.rejects(loadGLB(engine,'slow.glb',{signal:before.signal}),/preaborted/);assert.equal(engine._activeGLBImports.size,0);
 }finally{globalThis.fetch=old;}
});

test('real Fetch stream admits a bounded source and rejects an undersized cap',async()=>{
 const url=new URL('data:application/octet-stream;base64,AQIDBA==');assert.deepEqual(await read(url),Uint8Array.of(1,2,3,4));await assert.rejects(read(url,3),/byte limit/);
});

test('aggregate encoded-source budget admits concurrent imports by actual bytes and releases on all exits',async()=>{
 const policy=new ResourcePolicy({bytes:0,optionalLODBytes:0},2);
 policy.plan={...policy.plan,trackedTarget:16}; // 4-byte source budget for fixture
 const engine={renderer:{resourcePolicy:policy},_activeGLBImports:new Set()};
 let finish;
 const blob=new Blob([Uint8Array.of(1,2,3)]);
 blob.arrayBuffer=()=>new Promise(resolve=>{finish=resolve;});
 const pending=loadGLB(engine,blob,{maxInputBytes:10});
 assert.equal(policy.pendingImportBytes,3);
 await assert.rejects(loadGLB(engine,Uint8Array.of(1,2),{maxInputBytes:10}),/aggregate input budget/);
 assert.equal(policy.pendingImportBytes,3);assert.equal(engine.lastGLBImport.stages.parseGLB,undefined);
 finish(Uint8Array.of(1,2,3).buffer);
 await assert.rejects(pending); // malformed GLB after admission
 assert.equal(policy.pendingImportBytes,0);assert.equal(engine._activeGLBImports.size,0);
 const controller=new AbortController();const aborted=loadGLB(engine,blob,{signal:controller.signal});
 assert.equal(policy.pendingImportBytes,3);controller.abort(Error('cancel while reading'));
 finish(Uint8Array.of(1,2,3).buffer);await assert.rejects(aborted,/cancel while reading/);
 assert.equal(policy.pendingImportBytes,0);assert.equal(engine._activeGLBImports.size,0);
});

test('shared reader reserves actual network bytes, declared length, and rolls back only failed source',async()=>{
 const policy=new ResourcePolicy({bytes:0,optionalLODBytes:0},2);policy.plan={...policy.plan,trackedTarget:20};
 const {CooperativeWork}=await import('../src/core/cooperative-work.js');
 const work=new CooperativeWork({renderer:{resourcePolicy:policy}}),other=new CooperativeWork({renderer:{resourcePolicy:policy}}),old=fetch;
 const options={label:'GLB',maxBytes:10,work};
 try{
  await readAssetBytes(Uint8Array.of(1,2),options);assert.equal(policy.pendingImportBytes,2);
  let cancels=0,pulls=0;
  globalThis.fetch=async()=>new Response(new ReadableStream({pull(c){pulls++;c.enqueue(Uint8Array.of(3,4));},cancel(){cancels++;}},{highWaterMark:0}));
  await assert.rejects(readAssetBytes('unknown',options),/aggregate input budget/);
  assert.equal(pulls,2);assert.equal(cancels,1);assert.equal(policy.pendingImportBytes,2);
  globalThis.fetch=async()=>new Response(Uint8Array.of(3),{headers:{'content-length':'4'}});
  await assert.rejects(readAssetBytes('declared',options),/aggregate input budget/);assert.equal(policy.pendingImportBytes,2);
  globalThis.fetch=async()=>new Response(Uint8Array.of(3),{headers:{'content-length':'3'}});
  await readAssetBytes('shorter',options);assert.equal(policy.pendingImportBytes,3);
  await readAssetBytes(Uint8Array.of(4,5),{...options,work:other});assert.equal(policy.pendingImportBytes,5);
  work.releaseInput();work.releaseInput();assert.equal(policy.pendingImportBytes,2);other.releaseInput();assert.equal(policy.pendingImportBytes,0);
 }finally{globalThis.fetch=old;work.releaseInput();other.releaseInput();}
});

test('decoded accessor admission is shared, cumulative and released after an actual GLB rejection',async()=>{
 const {readFile}=await import('node:fs/promises');
 const bytes=await readFile(new URL('../editor/audits/assets/animated-robot.glb',import.meta.url));
 const policy=new ResourcePolicy({bytes:0,optionalLODBytes:0},2);
 const engine={renderer:{resourcePolicy:policy},_activeGLBImports:new Set()};
 const held=policy.decodedImportBudget()-1;
 policy.adjustImportBytes(held,true);
 try{
  await assert.rejects(loadGLB(engine,bytes),/aggregate decoded budget/);
  assert.equal(policy.pendingDecodedBytes,held);assert.equal(policy.pendingImportBytes,0);
  assert.equal(engine._activeGLBImports.size,0);assert.equal(engine.lastGLBImport.success,false);
  assert.ok(engine.lastGLBImport.stages.parseGLB);assert.equal(engine.lastGLBImport.stages.meshUpload,undefined);
 }finally{policy.adjustImportBytes(-held,true);}
 assert.equal(policy.pendingDecodedBytes,0);
});

test('decoded admission charges arrays and retains other owners on release',async()=>{
 const {CooperativeWork}=await import('../src/core/cooperative-work.js');
 const {accessor,primitiveGeometry}=await import('../src/assets/glb.js');
 const policy=new ResourcePolicy({bytes:0,optionalLODBytes:0},2);policy.plan.trackedTarget=400;
 const engine={renderer:{resourcePolicy:policy}},a=new CooperativeWork(engine),b=new CooperativeWork(engine);
 const asset={work:a,json:{accessors:[{count:3,type:'VEC3',componentType:5126}]}};
 const g=primitiveGeometry(asset,{attributes:{POSITION:0}});assert.equal(g.vertices.length,24);
 assert.equal(a.decodedBytes,36+12+96+6);assert.equal(policy.pendingDecodedBytes,150);
 b.reserveDecoded(40);assert.throws(()=>accessor(asset,0),/aggregate decoded budget/);
 a.releaseDecoded();a.releaseDecoded();assert.equal(policy.pendingDecodedBytes,40);
 assert.equal(a.decodedBytes,150);b.releaseDecoded();assert.equal(policy.pendingDecodedBytes,0);
});

test('RGBA readback reserves decoded bytes before the canvas allocation and closes bitmap on denial',async()=>{
 const {CooperativeWork}=await import('../src/core/cooperative-work.js');
 const {decodeGLBImage}=await import('../src/assets/glb.js');
 const policy=new ResourcePolicy({bytes:0,optionalLODBytes:0},2);policy.plan.trackedTarget=16;
 const work=new CooperativeWork({renderer:{resourcePolicy:policy}});
 const oldBitmap=globalThis.createImageBitmap,oldCanvas=globalThis.OffscreenCanvas;
 let closed=0,canvases=0;
 globalThis.createImageBitmap=async()=>({width:2,height:2,close(){closed++;}});
 globalThis.OffscreenCanvas=class{constructor(){canvases++;}getContext(){return {drawImage(){},getImageData(){return {data:new Uint8ClampedArray(16)};}};}};
 try{
  await assert.rejects(decodeGLBImage(Uint8Array.of(1),'image/jpeg',{work}),/aggregate decoded budget/);
  assert.equal(canvases,0);assert.equal(closed,1);assert.equal(policy.pendingDecodedBytes,0);
  policy.plan.trackedTarget=32;
  const decoded=await decodeGLBImage(Uint8Array.of(1),'image/jpeg',{work});assert.equal(decoded.data.byteLength,16);
  assert.equal(canvases,1);assert.equal(closed,2);assert.equal(policy.pendingDecodedBytes,16);
 }finally{globalThis.createImageBitmap=oldBitmap;globalThis.OffscreenCanvas=oldCanvas;work.releaseDecoded();}
 assert.equal(policy.pendingDecodedBytes,0);
});
