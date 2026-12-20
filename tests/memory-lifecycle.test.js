import test from 'node:test';
import assert from 'node:assert/strict';
import {readAssetBytes} from '../src/assets/asset-input.js';
import {CooperativeWork} from '../src/core/cooperative-work.js';
import {observeMemoryRelease} from '../editor/public/memory-trace.js';
import {xactoraengine} from '../src/engine.js';

test('known HTTP length assembles once; mismatched and encoded lengths preserve bytes',async()=>{
 const original=globalThis.fetch;
 try{
  for(const [headers,peak,copied] of [[{'content-length':'8'},10,8],[{},16,8],[{'content-length':'8','content-encoding':'gzip'},16,8],[{'content-length':'6'},16,14],[{'content-length':'10'},18,16]]){
   const work=new CooperativeWork({renderer:{}});
   globalThis.fetch=async()=>new Response(new ReadableStream({start(c){for(let i=0;i<8;i+=2)c.enqueue(Uint8Array.of(i,i+1));c.close();}}),{headers});
   assert.deepEqual(await readAssetBytes('fixture',{maxBytes:16,label:'fixture',work}),Uint8Array.from({length:8},(_,i)=>i));
   assert.equal(work.assetInput.assemblyPeakBytes,peak);assert.equal(work.assetInput.assemblyCopiedBytes,copied);assert.equal(work.inputReserved,8);work.releaseInput();assert.equal(work.inputReserved,0);
  }
 }finally{globalThis.fetch=original;}
});

test('idle observation uses absolute offsets and preserves unavailable heap without forcing GC',async()=>{
 let clock=0,reads=0;const delays=[];
 const engine={memoryReport(){reads++;return {heap:null,gpuTrackedBytes:12,importSourcePendingBytes:0};}};
 const report=await observeMemoryRelease(engine,{offsetsMs:[0,1000,5000],now:()=>clock,wait:async ms=>{delays.push(ms);clock+=ms+5;}});
 assert.deepEqual(delays,[1000,3995]);assert.equal(reads,3);assert.deepEqual(report.samples.map(s=>s.elapsedMs),[0,1005,5005]);assert.ok(report.samples.every(s=>s.heap===null&&s.gpuTrackedBytes===12));
 await assert.rejects(observeMemoryRelease(engine,{check:()=>{throw Error('interrupted');}}),/interrupted/);
});

test('memory inventory counts shared snapshot buffer once and distinguishes native logical fields',()=>{
 const buffer=new ArrayBuffer(32),engine={renderer:{textureManager:{report:()=>({})},resourcePolicy:{},resources:{},environment:{iblCPUBytes:4,hdrSourceCPUBytes:8},skinning:{paletteScratch:new Float32Array(16)}},staticStreaming:{},visualStreaming:{},audio:{},_workerScene:{buffer,client:{deltaBuffer:buffer},deltaWorkerBytes:96},presentationPhysics:{grid:{orderedRanges:new Float64Array(7)},solver:{grid:{orderedRanges:new Float64Array(14)}}}};
 const report=()=>xactoraengine.prototype.memoryReport.call(engine);
 assert.equal(report().workerSnapshotMainBytes,32);assert.equal(report().workerDeltaLastReportedBytes,96);assert.equal(report().physicsGridRangeBytes,168);assert.equal(report().skinPaletteScratchBytes,64);assert.equal(report().environmentHDRSourceCPUBytes,8);assert.equal(report().animationFrameAssetBytes,0);assert.equal(report().animationFramePoseBytes,0);
 engine._workerScene.client.deltaBuffer=new ArrayBuffer(16);assert.equal(report().workerSnapshotMainBytes,48);
 assert.equal(report().workerTimingBufferBytes,null);engine._workerScene.timing={workerTimingBufferBytes:1920,workerSnapshotRetainedBytes:96,workerAnimationFrameAssetBytes:128,workerAnimationFramePoseBytes:64};assert.equal(report().workerAnimationFrameAssetBytes,128);assert.equal(report().workerAnimationFramePoseBytes,64);assert.equal(report().workerTimingBufferBytes,1920);assert.equal(report().workerSnapshotRetainedBytes,96);engine._workerScene=null;assert.equal(report().workerTimingBufferBytes,null);
});

// Three independent source regions; the image consumer checks every byte, not
// only the length. The payload is synthetic, not a GPU-valid KTX2 fixture.
function rangedFixture(imageBytes=4*1048576){
 const position=new Float32Array([0,0,0,1,0,0,0,1,0]),image=new Uint8Array(imageBytes);for(let i=0;i<image.length;i++)image[i]=i%251;
 const bin=new Uint8Array(36+imageBytes*2);bin.set(new Uint8Array(position.buffer));bin.set(image,36);bin.set(image,36+imageBytes);
 const json={asset:{version:'2.0'},buffers:[{byteLength:bin.length}],bufferViews:[{buffer:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:imageBytes},{buffer:0,byteOffset:36+imageBytes,byteLength:imageBytes}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'}],images:[{bufferView:1,mimeType:'image/ktx2'},{bufferView:2,mimeType:'image/ktx2'}],textures:[{source:0},{source:1}],materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0},metallicRoughnessTexture:{index:1}},occlusionTexture:{index:1}}],meshes:[{primitives:[{attributes:{POSITION:0},material:0}]}],nodes:[{mesh:0}],scenes:[{nodes:[0]}]};
 const raw=new TextEncoder().encode(JSON.stringify(json)),n=Math.ceil(raw.length/4)*4,out=new Uint8Array(28+n+bin.length),d=new DataView(out.buffer);
 [0x46546c67,2,out.length,n,0x4e4f534a].forEach((x,i)=>d.setUint32(i*4,x,true));out.fill(32,20,20+n);out.set(raw,20);d.setUint32(20+n,bin.length,true);d.setUint32(24+n,0x004e4942,true);out.set(bin,28+n);return {out,image};
}
async function rangeEngine(image){
 const {World}=await import('../src/core/world.js'),{ResourcePolicy}=await import('../src/gpu/resource-policy.js');
 const world=new World(),policy=new ResourcePolicy({bytes:0,optionalLODBytes:0},4);let images=0;
 const renderer={resourcePolicy:policy,createMesh:g=>g,createMaterial:o=>o,loadKTX2:async bytes=>{assert.deepEqual(bytes,image);return {index:images++};}};
 return {engine:{world,renderer,createActant:n=>world.createActant(n),_activeGLBImports:new Set()},policy,images:()=>images};
}
test('rigid Blob GLB reads image ranges independently and transfers geometry without a second CPU copy',async()=>{
 const {loadGLB}=await import('../src/assets/glb.js'),{BrowserWorkerAdapter}=await import('./helpers/browser-worker.js');
 const {out,image}=rangedFixture(),old=globalThis.Worker;
 class NoWholeRead extends Blob{arrayBuffer(){throw Error('unexpected whole-file read');}}
 try{
  globalThis.Worker=BrowserWorkerAdapter;
  const a=await rangeEngine(image),b=await rangeEngine(image),baseline=await loadGLB(a.engine,out,{autoLOD:false}),candidate=await loadGLB(b.engine,new NoWholeRead([out]),{autoLOD:false});
  try{
   assert.deepEqual(candidate.meshes[0],baseline.meshes[0]);assert.deepEqual(candidate.materials,baseline.materials);assert.equal(b.images(),2);
   const previous=baseline.importPerformance,next=candidate.importPerformance;
   assert.equal(next.input.mode,'blob-ranges');assert.equal(next.geometryPreparation.rangeReadBytes,36);assert.equal(next.geometryPreparation.copiedBytes,0);assert.equal(previous.geometryPreparation.copiedBytes,36);assert.equal(next.input.peakInputReserved,image.byteLength);assert.ok(previous.input.peakInputReserved>2*image.byteLength);
   assert.equal(b.policy.pendingImportBytes,0);assert.equal(b.policy.pendingDecodedBytes,0);
  }finally{baseline.destroy();candidate.destroy();}
  delete globalThis.Worker;
  const c=await rangeEngine(image),model=await loadGLB(c.engine,new NoWholeRead([out]),{autoLOD:false});
  assert.equal(model.meshes[0].indices.length,3);assert.equal(c.images(),2);assert.equal(c.policy.pendingImportBytes,0);model.destroy();
 }finally{if(old===undefined)delete globalThis.Worker;else globalThis.Worker=old;}
});
test('range GLB cancels a pending read, rolls back reservations and rejects malformed header',async()=>{
 const {loadGLB}=await import('../src/assets/glb.js'),{out,image}=rangedFixture(1024),{engine,policy}=await rangeEngine(image),controller=new AbortController();
 let complete,started;const ready=new Promise(resolve=>started=resolve);
 class PausedBlob extends Blob{slice(...args){const b=super.slice(...args);b.arrayBuffer=()=>new Promise(resolve=>{complete=async()=>resolve(await Blob.prototype.arrayBuffer.call(b));started();});return b;}}
 const pending=loadGLB(engine,new PausedBlob([out]),{signal:controller.signal});await ready;assert.equal(policy.pendingImportBytes,12);const rejection=assert.rejects(pending,/cancel local range/);controller.abort(Error('cancel local range'));await complete();await rejection;assert.equal(policy.pendingImportBytes,0);assert.equal(policy.pendingDecodedBytes,0);assert.equal(engine._activeGLBImports.size,0);
 await assert.rejects(loadGLB(engine,new Blob([out.subarray(0,out.length-1)])),/GLB 2.0 inválido/);assert.equal(policy.pendingImportBytes,0);
 await assert.rejects(loadGLB(engine,new Blob([out]),{maxInputBytes:out.length-1}),/byte limit/);assert.equal(policy.pendingImportBytes,0);
});
test('runtime GLB drops redundant raw TRS tracks but preserves compiled clips and morph metadata',async()=>{
 const {readFile}=await import('node:fs/promises'),{parseGLB,prepareGLBSkins,loadGLB}=await import('../src/assets/glb.js'),{World}=await import('../src/core/world.js');
 const bytes=await readFile(new URL('../editor/public/audits/assets/animated-robot.glb',import.meta.url)),asset=parseGLB(bytes),prepared=prepareGLBSkins(asset,asset.json.scenes[0]),expected=prepared.animations.reduce((n,a)=>n+a.tracks.reduce((sum,t)=>sum+t.times.byteLength+t.values.byteLength,0),0);assert.ok(expected>0);
 const world=new World(),renderer={createMaterial:o=>o,skinning:{createAsset:(g,j,w,s)=>({g,j,w,s}),createMesh:(a,actor)=>({skinAsset:a,skinActor:actor}),releaseMesh(){},releaseAsset(){}}};
 const engine={world,renderer,createActant:n=>world.createActant(n)},model=await loadGLB(engine,new Blob([bytes]));
 assert.equal(model.importPerformance.input.mode,'blob-ranges');assert.equal(model.importPerformance.input.animationRawTrackBytesReleased,expected);assert.equal(model.importPerformance.input.animationCompiledClipBytes,prepared.rigs.get(0).clips.reduce((n,c)=>n+c.byteLength,0));assert.equal(model.getAnimationClip(1).trackCount,prepared.rigs.get(0).clips[1].trackCount);assert.deepEqual(model.animations.map(a=>a.name),prepared.animations.map(a=>a.name));model.destroy();
});

test('range GLB preserves interleaved indexed sample and overlapping view union in both consumers',async()=>{
 const {readFile}=await import('node:fs/promises'),{loadGLB}=await import('../src/assets/glb.js'),{parseGLBBlob,glbViewRanges,withGLBViews,viewBytes}=await import('../src/assets/glb-data.js'),{BrowserWorkerAdapter}=await import('./helpers/browser-worker.js');
 const bytes=await readFile(new URL('../editor/public/audits/assets/lod-sample.glb',import.meta.url)),old=globalThis.Worker;
 try{
  for(const worker of [undefined,BrowserWorkerAdapter]){
   globalThis.Worker=worker;
   const a=await rangeEngine(),b=await rangeEngine(),full=await loadGLB(a.engine,bytes,{autoLOD:false}),ranged=await loadGLB(b.engine,new Blob([bytes]),{autoLOD:false});
   try{assert.deepEqual(ranged.meshes,full.meshes);assert.equal(ranged.meshes[0].indices.length/3,1536);assert.equal(ranged.importPerformance.input.mode,'blob-ranges');assert.equal(b.policy.pendingImportBytes,0);assert.equal(b.policy.pendingDecodedBytes,0);}finally{full.destroy();ranged.destroy();}
  }
  const {out}=rangedFixture(1024),{engine,policy}=await rangeEngine(),work=new CooperativeWork(engine),asset=await parseGLBBlob(new Blob([out]),out.length,work);
  asset.json.bufferViews.push({buffer:0,byteOffset:1,byteLength:12},{buffer:0,byteOffset:8,byteLength:16});
  assert.equal(glbViewRanges(asset,[3,4]).bytes,23);
  await withGLBViews(asset,[3,4],work,()=>{assert.equal(work.inputReserved,24);assert.equal(viewBytes(asset,3).buffer,viewBytes(asset,4).buffer);assert.equal(viewBytes(asset,3).byteOffset,1);assert.equal(viewBytes(asset,4).byteOffset,8);});
  assert.equal(policy.pendingImportBytes,0);assert.equal(asset.viewData,null);
 }finally{if(old===undefined)delete globalThis.Worker;else globalThis.Worker=old;}
});

test('local animated and morph GLB ranges preserve simulation definitions, geometry and influences with or without Worker',async()=>{
 const {readFile}=await import('node:fs/promises'),{loadGLB}=await import('../src/assets/glb.js'),{getGLBSimulationDefinition}=await import('../src/assets/glb-instance-nodes.js'),{BrowserWorkerAdapter}=await import('./helpers/browser-worker.js');
 const old=globalThis.Worker;
 class NoWholeRead extends Blob{arrayBuffer(){throw Error('unexpected whole-file read');}}
 const setup=async input=>{
  const {engine,policy}=await rangeEngine();
  const assets=new Set(),meshes=new Set();
  engine.renderer.skinning={createAsset(g,j,w,s,m){const a={g,j,w,s,m};assets.add(a);return a;},createMesh(a,actor,state){const mesh={skinAsset:a,skinActor:actor,morphState:state};meshes.add(mesh);return mesh;},releaseMesh:m=>meshes.delete(m),releaseAsset:a=>assets.delete(a)};
  const model=await loadGLB(engine,input,{autoLOD:false,strict:true});
  return {model,engine,policy,assets,meshes};
 };
 try{
  for(const worker of [undefined,BrowserWorkerAdapter]){
   globalThis.Worker=worker;
   for(const name of ['animated-robot','morph-robot']){
    const bytes=await readFile(new URL(`../editor/public/audits/assets/${name}.glb`,import.meta.url));
    const full=await setup(bytes),ranged=await setup(new NoWholeRead([bytes]));
    try{
     const a=full.model,b=ranged.model;
     assert.deepEqual(getGLBSimulationDefinition(b,{morph:true}),getGLBSimulationDefinition(a,{morph:true}));
     assert.deepEqual(b.compatibility,a.compatibility);assert.deepEqual(b.animations,a.animations);
     for(let i=0;i<a.meshes.length;i++)for(const key of ['g','j','w','m'])assert.deepEqual(b.meshes[i].skinAsset[key],a.meshes[i].skinAsset[key]);
     const before=a.importPerformance,after=b.importPerformance;
     assert.equal(after.input.mode,'blob-ranges');assert.equal(after.input.sourceReleasedBytes,0);
     assert.ok(after.input.peakInputReserved<before.input.peakInputReserved);assert.ok(after.stages.rigAccessor.calls>0);
     assert.equal(after.input.animationCompiledClipBytes,before.input.animationCompiledClipBytes);
     assert.equal(after.input.animationRawTrackBytesReleased,before.input.animationRawTrackBytesReleased);
     if(worker){assert.equal(after.geometryPreparation.copiedBytes,0);assert.equal(after.geometryPreparation.rangeReadBytes,before.geometryPreparation.copiedBytes);}
    }finally{for(const x of [full,ranged]){x.model.destroy();assert.equal(x.assets.size,0);assert.equal(x.meshes.size,0);assert.equal(x.policy.pendingImportBytes,0);assert.equal(x.policy.pendingDecodedBytes,0);assert.equal(x.engine.world.actants.size,1);}}
   }
  }
 }finally{if(old===undefined)delete globalThis.Worker;else globalThis.Worker=old;}
});

test('static partition failure recovers local GLB geometry whether transfer detached it or not',async()=>{
 const {readFile}=await import('node:fs/promises'),{loadGLB}=await import('../src/assets/glb.js');
 const bytes=await readFile(new URL('../editor/public/audits/assets/lod-sample.glb',import.meta.url));
 const a=await rangeEngine(),baseline=await loadGLB(a.engine,bytes,{autoLOD:false});
 try{
  for(const detach of [false,true]){
   const b=await rangeEngine();let attempts=0;
   b.engine.staticStreaming={closed:false,async prepare(g){attempts++;if(detach)structuredClone(g,{transfer:[g.vertices.buffer,g.indices.buffer]});throw Error('partition failure');}};
   const model=await loadGLB(b.engine,new Blob([bytes]),{autoLOD:false});
   try{assert.equal(attempts,1);assert.deepEqual(model.meshes,baseline.meshes);assert.ok(model.warnings.some(w=>w.includes('partition failure')));assert.equal(model.importPerformance.stages.geometry.calls,detach?2:1);assert.equal(b.policy.pendingImportBytes,0);assert.equal(b.policy.pendingDecodedBytes,0);}
   finally{model.destroy();}
  }
 }finally{baseline.destroy();}
});

test('animated local range cancellation during inverse bind read leaves no published objects or reservations',async()=>{
 const {readFile}=await import('node:fs/promises'),{loadGLB,parseGLB}=await import('../src/assets/glb.js');
 const bytes=await readFile(new URL('../editor/public/audits/assets/animated-robot.glb',import.meta.url)),asset=parseGLB(bytes),{engine,policy}=await rangeEngine();
 const view=asset.json.bufferViews[asset.json.accessors[asset.json.skins[0].inverseBindMatrices].bufferView],offset=asset.bin.byteOffset-bytes.byteOffset+(view.byteOffset??0),controller=new AbortController();
 let complete,started;const ready=new Promise(resolve=>started=resolve);
 class PausedBlob extends Blob{
  slice(start,end){const b=super.slice(start,end);if(start===offset-(view.byteOffset??0)%4){b.arrayBuffer=()=>new Promise(resolve=>{complete=async()=>resolve(await Blob.prototype.arrayBuffer.call(b));started();});}return b;}
 }
 const pending=loadGLB(engine,new PausedBlob([bytes]),{signal:controller.signal});
 const rejection=assert.rejects(pending,/cancel inverse bind/);await ready;
 assert.ok(policy.pendingImportBytes>=view.byteLength);controller.abort(Error('cancel inverse bind'));await complete();await rejection;
 assert.equal(policy.pendingImportBytes,0);assert.equal(policy.pendingDecodedBytes,0);assert.equal(engine._activeGLBImports.size,0);assert.equal(engine.world.actants.size,1);
});

test('GLB final owner clears private blueprint registries even when destroyed handles remain reachable',async()=>{
 const {createGLBInstances,getGLBSimulationDefinition}=await import('../src/assets/glb-instances.js'),{World}=await import('../src/core/world.js');
 const {createSkeleton,createAnimationClip}=await import('../src/animation/pose.js');
 const world=new World(),root=world.createActant('source'),actor=world.createActant('actor');root.addChild(actor);
 const skeleton=createSkeleton([{}]),clip=createAnimationClip(skeleton,{name:'Idle',duration:1,tracks:[]});actor.addComponent('animator',{skeleton,clip});
 const engine={world,renderer:{materials:new Set()},createActant:name=>world.createActant(name)};
 const shared={rigs:new Map([[0,{skeleton,clips:[clip]}]]),animations:[{name:'Idle',duration:1,sourceIndex:0}],morphNodes:new Map(),compatibility:{},warnings:[],materials:new Map(),meshCache:new Map(),skinAssets:new Map(),sharePose:true};
 const model=createGLBInstances(engine,{root,actors:new Map([[0,actor]]),morphStates:new Map(),skinMeshes:new Set()},shared),clone=model.instantiate();
 const metadata=model.animations,meshes=model.meshes,materials=model.materials;
 model.destroy();assert.equal(shared.rigs.size,1);assert.equal(clone.getAnimationClip(0),clip);assert.equal(getGLBSimulationDefinition(clone).rigs.length,1);
 clone.destroy();assert.equal(shared.rigs.size,0);assert.equal(shared.morphNodes.size,0);assert.equal(shared.meshCache.size,0);assert.equal(shared.skinAssets.size,0);
 assert.equal(model.animations,metadata);assert.equal(model.meshes,meshes);assert.equal(model.materials,materials);assert.equal(model.animators[0],actor);
 assert.throws(()=>model.instantiate(),/destroyed/);assert.throws(()=>clone.getAnimationClip(0),/destroyed/);assert.throws(()=>getGLBSimulationDefinition(model),/Invalid GLB simulation model/);assert.equal(world.actants.size,1);
});


test('GLB compiles each clip before releasing its raw TRS arrays and accounts for live skeletons',async()=>{
 const {readFile}=await import('node:fs/promises'),{parseGLB,prepareGLBSkinsAsync}=await import('../src/assets/glb-data.js'),{getAnimationRigDefinition}=await import('../src/animation/pose.js');
 const bytes=await readFile(new URL('../editor/public/audits/assets/animated-robot.glb',import.meta.url));
 const run=async releaseRawTracks=>{
  const a=parseGLB(bytes);a.json.nodes.push({name:'Ignored rigid target'});a.json.scenes[0].nodes.push(a.json.nodes.length-1);
  const ignored=structuredClone(a.json.animations[0].channels[0]);ignored.target.node=a.json.nodes.length-1;
  a.json.animations=Array.from({length:32},(_,i)=>{const clip=structuredClone(a.json.animations[i%2]);clip.name='Clip '+i;clip.channels.push(ignored);return clip;});
  const work=new CooperativeWork({});a.work=work;
  try{
   const r=await prepareGLBSkinsAsync(a,a.json.scenes[0],{releaseRawTracks},work),rig=r.rigs.get(0);
   const raw=r.animations.reduce((n,x)=>n+x.tracks.reduce((sum,t)=>sum+t.times.byteLength+t.values.byteLength,0),0);
   const retained=rig.skeleton.byteLength+rig.clips.reduce((n,c)=>n+c.byteLength,0);
   assert.equal(work.decodedReserved,retained+raw);assert.equal(r.compatibility.ignoredNodeChannels,32);
   return {definition:getAnimationRigDefinition(rig.skeleton,rig.clips),raw,retained,released:r.rawTrackBytesReleased,peak:work.peakDecodedReserved};
  }finally{work.releaseDecoded();assert.equal(work.decodedReserved,0);}
 };
 const full=await run(false),incremental=await run(true);
 assert.deepEqual(incremental.definition,full.definition);assert.equal(incremental.raw,0);assert.equal(incremental.released,full.raw);assert.equal(incremental.retained,full.retained);assert.ok(incremental.peak<full.peak);
});

test('Worker reports real explicit snapshot retention and timing buffers without a new request type',async()=>{
 const {openTestWorker}=await import('./fixtures/simulation-worker-node.js'),{client}=openTestWorker();
 const moduleURL='data:text/javascript,'+encodeURIComponent(`export function configureSimulation(engine){return {actants:Array.from({length:100},()=>engine.createActant('Static'))};}`);
 try{
  await client.request('init',{moduleURL,startPaused:true});
  const a=await client.exchange(undefined,{delta:true});assert.equal(a.timing.workerTimingBufferBytes,1920);assert.equal(a.timing.workerSnapshotRetainedBytes,a.buffer.byteLength);
  const b=await client.exchange(undefined,{delta:true});assert.equal(b.snapshotEncoding,'delta');assert.equal(b.timing.workerSnapshotRetainedBytes,b.buffer.byteLength*2);
  const poll=await client.exchange(undefined,{capture:false});assert.equal(poll.timing.workerSnapshotRetainedBytes,b.timing.workerSnapshotRetainedBytes);assert.equal(poll.buffer,undefined);
  const full=await client.snapshot();assert.equal(full.timing.workerSnapshotRetainedBytes,0);
  for(const key of ['workerPhysicsGridRangeBytes','workerAnimationFrameAssetBytes','workerAnimationFramePoseBytes','workerPhysicsAuxSharedBytes','workerPhysicsAuxScratchBytes'])assert.ok(Number.isSafeInteger(full.timing[key])&&full.timing[key]>=0,key);
 }finally{await client.close();}
});

test('conditional HTTP GLB ranges preserve actual worker geometry and images; ordinary GET is reused when not admitted',async()=>{
 const {createServer}=await import('node:http'),{loadGLB}=await import('../src/assets/glb.js'),{BrowserWorkerAdapter}=await import('./helpers/browser-worker.js');
 const {out,image}=rangedFixture(1048576),tag='"fixture-v1"',calls=[];let mode='range';
 const server=createServer((req,res)=>{
  const range=req.headers.range;calls.push({range,validator:req.headers['if-range']});
  const headers={'content-length':out.length,'accept-ranges':'bytes',etag:mode==='weak'?'W/'+tag:tag};
  if(mode==='ordinary')delete headers['accept-ranges'];
  if(!range||mode==='ordinary'){res.writeHead(200,headers);res.end(out);return;}
  const [,a,b]=/^bytes=(\d+)-(\d+)$/.exec(range),start=Number(a),end=Number(b);
  res.writeHead(206,{...headers,'content-range':`bytes ${start}-${end}/${out.length}`,'content-length':end-start+1});res.end(out.subarray(start,end+1));
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const url=new URL(`http://127.0.0.1:${server.address().port}/fixture.glb`),old=globalThis.Worker;
 try{
  globalThis.Worker=BrowserWorkerAdapter;
  const base=await rangeEngine(image),baseline=await loadGLB(base.engine,out,{autoLOD:false});
  try{for(mode of ['range','weak','ordinary']){
   calls.length=0;const b=await rangeEngine(image),model=await loadGLB(b.engine,url,{autoLOD:false});
   try{
    assert.deepEqual(model.meshes,baseline.meshes);assert.deepEqual(model.materials,baseline.materials);assert.equal(b.images(),2);
    const perf=model.importPerformance;
    if(mode==='range'){
     assert.equal(perf.input.mode,'http-ranges');assert.equal(perf.input.peakInputReserved,image.length);assert.equal(perf.input.sourceReleasedBytes,0);assert.equal(perf.geometryPreparation.rangeReadBytes,36);assert.equal(perf.geometryPreparation.copiedBytes,0);
     assert.equal(perf.assetRangeInput.requests,calls.length);assert.equal(perf.assetRangeInput.bytes,out.length);assert.equal(perf.assetRangeInput.maxReadBytes,image.length);
     assert.equal(calls[0].range,'bytes=0-11');assert.equal(calls[0].validator,undefined);assert.ok(calls.slice(1).every(c=>c.range&&c.validator===tag));
    }else{assert.equal(perf.input.mode,undefined);assert.equal(calls.length,mode==='weak'?2:1);assert.ok(perf.input.peakInputReserved>=out.length);}
    assert.equal(b.policy.pendingImportBytes,0);assert.equal(b.policy.pendingDecodedBytes,0);
   }finally{model.destroy();}
  }}finally{baseline.destroy();}
 }finally{if(old===undefined)delete globalThis.Worker;else globalThis.Worker=old;server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});

test('HTTP range identity, length and cancellation failures reject the whole GLB without publishing or leaking reservations',async()=>{
 const {createServer}=await import('node:http'),{loadGLB}=await import('../src/assets/glb.js');
 const {out,image}=rangedFixture(1024),tag='"fixture-v1"';let mode='changed',requests=0,started;
 const server=createServer((req,res)=>{
  requests++;const headers={'content-length':out.length,'accept-ranges':'bytes',etag:tag};
  if(!req.headers.range){res.writeHead(200,headers);res.end(out);return;}
  const [,a,b]=/^bytes=(\d+)-(\d+)$/.exec(req.headers.range),start=Number(a),end=Number(b),length=end-start+1;
  if(mode==='ignored'&&requests>1){res.writeHead(200,headers);res.end(out);return;}
  const response={...headers,'content-range':`bytes ${start}-${end}/${out.length}`,'content-length':length};
  // Fail after the first successful read so that the import cannot switch to a new representation.
  if(requests>1&&mode==='changed'||mode==='late'&&start===out.length-image.length)response.etag='"fixture-v2"';
  if(requests>1&&mode==='range')response['content-range']=`bytes ${start}-${end}/${out.length+4}`;
  if(requests>1&&mode==='truncated')response['content-length']=length-1;
  if(requests>1&&mode==='overlong')response['content-length']=length+1;
  res.writeHead(206,response);
  if(mode==='cancel'&&requests>1){res.flushHeaders();started();return;}
  const bytes=out.subarray(start,end+1);
  res.end(requests>1&&mode==='truncated'?bytes.subarray(0,length-1):requests>1&&mode==='overlong'?Buffer.concat([bytes,Buffer.of(0)]):bytes);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const url=new URL(`http://127.0.0.1:${server.address().port}/fixture.glb`);
 try{
  for(mode of ['changed','range','truncated','overlong','ignored','limit','cancel','late']){
   requests=0;const b=await rangeEngine(image),controller=new AbortController(),ready=new Promise(resolve=>started=resolve);
   const owners=new Set(),renderer=b.engine.renderer,load=renderer.loadKTX2;renderer.loadKTX2=async(bytes,options)=>{const handle=await load(bytes,options);owners.add(options.owner);return handle;};renderer.textureManager={releaseOwner:owner=>owners.delete(owner)};
   const pending=loadGLB(b.engine,url,{autoLOD:false,signal:controller.signal,...(mode==='limit'?{maxInputBytes:out.length-1}:{})});
   const rejection=assert.rejects(pending,mode==='cancel'?/cancel HTTP range/:mode==='limit'?/byte limit/:/range identity|range truncated|range exceeds length/);
   if(mode==='cancel'){await ready;assert.ok(b.policy.pendingImportBytes>0);controller.abort(Error('cancel HTTP range'));}
   await rejection;assert.equal(b.policy.pendingImportBytes,0);assert.equal(b.policy.pendingDecodedBytes,0);assert.equal(b.engine._activeGLBImports.size,0);assert.equal(b.engine.world.actants.size,1);assert.equal(owners.size,0);assert.equal(b.images(),mode==='late'?1:0);if(mode==='late')assert.ok(requests>2);else assert.equal(requests,mode==='limit'?1:2);
  }
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});

test('LOD activity counts pending jobs on completion, failed transfer and close',async()=>{
    const {LODJobs}=await import('../src/assets/lod-jobs.js'),previous=globalThis.Worker;
    class WorkerDouble{postMessage(message){this.message=message;if(this.fail)throw Error('transfer failed');}terminate(){this.terminated=true;}}
    globalThis.Worker=WorkerDouble;
    const jobs=new LODJobs();
    try{
        const first=jobs.submit({},[]),second=jobs.submit({},[]);assert.equal(jobs.active,2);
        jobs.worker.onmessage({data:{id:1,levels:[1]}});assert.deepEqual(await first,[1]);assert.equal(jobs.active,1);
        jobs.worker.fail=true;await assert.rejects(jobs.submit({},[]),/transfer failed/);assert.equal(jobs.active,1);
        const worker=jobs.worker,rejection=assert.rejects(second,/LOD worker cerrado/);jobs.close();await rejection;assert.equal(jobs.active,0);assert.equal(worker.terminated,true);
    }finally{jobs.close();if(previous===undefined)delete globalThis.Worker;else globalThis.Worker=previous;}
});

test('production file streaming admits the same GLB importer without whole-source reservation',async t=>{
 const {createServer}=await import('node:http'),{mkdtemp,writeFile,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path'),{serveFile}=await import('../editor/media-stream.js'),{loadGLB}=await import('../src/assets/glb.js');
 const {out,image}=rangedFixture(1048576),dir=await mkdtemp(join(tmpdir(),'xe-file-range-')),file=join(dir,'fixture.glb');await writeFile(file,out);
 const server=createServer((req,res)=>serveFile(req,res,file,{'Content-Type':'model/gltf-binary'}).catch(error=>res.destroy(error)));
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const url=new URL(`http://127.0.0.1:${server.address().port}/fixture.glb`);
 t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await rm(dir,{recursive:true,force:true});});
 const a=await rangeEngine(image),b=await rangeEngine(image),baseline=await loadGLB(a.engine,out,{autoLOD:false}),candidate=await loadGLB(b.engine,url,{autoLOD:false});
 try{
  assert.deepEqual(candidate.meshes,baseline.meshes);assert.deepEqual(candidate.materials,baseline.materials);assert.equal(candidate.importPerformance.input.mode,'http-ranges');assert.equal(candidate.importPerformance.input.peakInputReserved,image.length);assert.ok(baseline.importPerformance.input.peakInputReserved>2*image.length);assert.equal(b.policy.pendingImportBytes,0);assert.equal(b.policy.pendingDecodedBytes,0);
  const head=await fetch(url,{method:'HEAD'});assert.equal(Number(head.headers.get('content-length')),out.length);const tag=head.headers.get('etag');
  const suffix=await fetch(url,{headers:{Range:'bytes=-16','If-Range':tag}});assert.equal(suffix.status,206);assert.deepEqual(new Uint8Array(await suffix.arrayBuffer()),out.slice(-16));
  const invalid=await fetch(url,{headers:{Range:'bytes=999999999-'}});assert.equal(invalid.status,416);
  const fallback=await fetch(url,{headers:{Range:'bytes=0-11','If-Range':'"stale"'}});assert.equal(fallback.status,200);assert.deepEqual(new Uint8Array(await fallback.arrayBuffer()),out);
 }finally{baseline.destroy();candidate.destroy();}
});
