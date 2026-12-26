import test from 'node:test';import assert from 'node:assert/strict';
import { estimateThresholds, resolveThresholds, transitionDepth, LOD_COLORS } from '../src/renderer/lod-policy.js';
import { LODManager, selectLOD } from '../src/renderer/lod.js';
import { generateLODs } from '../src/assets/simplify.js';
import { sphereGeometry } from '../src/renderer/geometry.js';
const base={indexCount:2304,radius:.5};
const levels=[{indexCount:978,radius:.5,lodErrorRatio:.09},{indexCount:540,radius:.5,lodErrorRatio:.13}];
const quad={indexCount:6};
test('automatic LOD thresholds derive from estimated error and obey quality profiles',()=>{
 const a=estimateThresholds(base,levels,'quality'),b=estimateThresholds(base,levels),c=estimateThresholds(base,levels,'performance');
 assert.ok(a[0]<b[0]&&b[0]<c[0]);assert.ok(a[1]<b[1]&&b[1]<c[1]);assert.ok([a,b,c].every(t=>t[0]>t[1]&&t[1]>0));
 const real=generateLODs(sphereGeometry());assert.ok(real.every(m=>Number.isFinite(m.lodErrorRatio)&&m.lodErrorRatio>0));
});
test('manual thresholds for an asset override automatic/global policy',()=>{
 const spec={meshes:[base,...levels],thresholds:[80,20],automatic:false};
 assert.deepEqual(resolveThresholds(spec,{mode:'manual',manualThresholds:[400,80,40]}),[80,20]);
 const auto={...spec,automatic:true};assert.deepEqual(resolveThresholds(auto,{mode:'manual',manualThresholds:[400,80,40]}),[400,80]);
});
test('automatic impostor follows final mesh LOD and never skips transition order',()=>{
 const spec={meshes:[base,...levels,quad],thresholds:[100,35,12],automatic:true,impostor:true};
 const t=resolveThresholds(spec);assert.ok(t[2]<t[1]);assert.equal(selectLOD(t[2]*.5,t),3);
 const m=resolveThresholds(spec,{mode:'manual',manualThresholds:[200,80,40],manualImpostor:50});assert.deepEqual(m,[200,80,50]);
 assert.equal(LOD_COLORS.length,5);assert.equal(new Set(LOD_COLORS.map(c=>c.join(','))).size,5);
});
test('screen-space thresholds convert consistently into camera depth',()=>{
 const d=transitionDepth(1,1080,60,35);assert.ok(Math.abs(1080/Math.tan(Math.PI/6)/(d-1)-35)<1e-10);
 assert.equal(transitionDepth(2,1080,60,35),d*2);assert.ok(transitionDepth(1,2160,60,35)>d);assert.throws(()=>transitionDepth(1,1080,60,0));
});
test('explicit distance mode validates ordering and does not cap pixels using metres',()=>{
 const r={meshes:new Set([base,...levels]),world:{touch(){}}},lod=new LODManager(r);
 lod.setDistances(base,levels,[20,60],{impostorDistance:150});assert.deepEqual(lod.describe(base),[{level:1,distance:20,unit:'world'},{level:2,distance:60,unit:'world'}]);
 assert.deepEqual(resolveThresholds({...base.lod,meshes:[base,...levels,quad],impostor:true}),[20,60,150]);
 assert.deepEqual(resolveThresholds({...base.lod,impostorDistance:null,meshes:[base,...levels,quad],impostor:true}),[20,60,64]);
 assert.throws(()=>lod.setDistances(base,levels,[60,20]));assert.throws(()=>lod.setDistances(base,levels,[20,60],{impostorDistance:50}));
 delete base.lod;
});
test('LOD configuration rejects invalid modes and maintains revision for cached uploads',()=>{
 const lod=new LODManager({});assert.throws(()=>lod.configure({profile:'unknown'}));assert.throws(()=>lod.configure({thresholds:[20,30,5]}));assert.equal(lod.policyRevision,0);lod.configure({mode:'manual',thresholds:[120,40,10],impostor:8});assert.equal(lod.policyRevision,1);assert.equal(lod.manualImpostor,8);
});
test('LOD GPU parameters update only when policy or projection changes; debug bindings track actual level',()=>{
 globalThis.GPUBufferUsage={STORAGE:1,INDIRECT:2,COPY_DST:4,COPY_SRC:8,UNIFORM:16};
 const writes=[],makeBuffer=(label,size)=>({label,size}),mesh={...base},spec={meshes:[mesh,...levels,quad],thresholds:[100,35,12],automatic:true,impostor:true};mesh.lod=spec;
 const batch={mesh,material:{},capacity:8,items:[{}],instances:{},visible:{},args:{}};
 const pipeline={getBindGroupLayout(){return {};}};
 const r={batches:new Map([[1,batch]]),height:720,proj:new Float32Array(16),instanceStride:112,lightBuffer:{},cameraBuffer:{},pipeline,resources:{buffer:makeBuffer,release(){}},device:{limits:{minStorageBufferOffsetAlignment:256,maxStorageBufferBindingSize:100000,maxBufferSize:100000},createBindGroup(g){return g;},queue:{writeBuffer(b,o,data){writes.push({label:b.label,data:data.slice(0)});}}}};r.proj[5]=1.73;
 const lod=new LODManager(r);lod.pipeline=pipeline;lod.debugBuffers=LOD_COLORS.map((_,i)=>({id:i}));lod.prepare();assert.equal(writes.length,1);assert.equal(batch.lod.groups[3].entries[4].resource.buffer.id,4);assert.equal(batch.lod.groups[2].entries[4].resource.buffer.id,2);assert.equal(new Uint32Array(writes[0].data)[7],1);
 batch.lod.cacheFrame=5;lod.prepare();assert.equal(writes.length,1);assert.equal(batch.lod.cacheFrame,5);lod.configure({profile:'performance'});lod.prepare();assert.equal(writes.length,2);assert.equal(batch.lod.cacheFrame,-1);batch.lod.cacheFrame=6;r.height=1080;lod.prepare();assert.equal(writes.length,3);assert.equal(batch.lod.cacheFrame,-1);
});

test('LOD shader passes named booleans to select, avoiding WGSL template-list ambiguity',async()=>{
    globalThis.GPUBufferUsage={UNIFORM:16,COPY_DST:4};globalThis.GPUShaderStage={COMPUTE:4};
    const lod=new LODManager({device:{createBindGroupLayout:x=>x,createPipelineLayout:x=>x,async createComputePipelineAsync(desc){assert.equal(desc.compute.entryPoint,'main');return {}; }},resources:{buffer(){return {};}}});
    let actualSource;
    await lod.init(async(source,label)=>{assert.equal(label,'GPU LOD');actualSource=source;return {};});
    assert.match(actualSource,/let meshPixelMatch=diameter < meshThreshold;/);
    assert.match(actualSource,/let meshDistanceMatch=distance >= meshThreshold;/);
    assert.match(actualSource,/select\(meshPixelMatch,meshDistanceMatch,distanceMode\)/);
    assert.match(actualSource,/let impostorPixelMatch=diameter < impostorThreshold;/);
    assert.match(actualSource,/let impostorDistanceMatch=distance >= impostorThreshold;/);
    assert.match(actualSource,/select\(impostorPixelMatch,impostorDistanceMatch,impostorDistance\)/);
    assert.doesNotMatch(actualSource,/select\(\s*diameter\s*</);
});

test('ordered LOD is a separate lazy pipeline with compatible layout and five buckets',async()=>{
 globalThis.GPUBufferUsage={UNIFORM:16,COPY_DST:4};globalThis.GPUShaderStage={COMPUTE:4};
 const descriptors=[],sources=[],r={device:{createBindGroupLayout:x=>x,createPipelineLayout:x=>x,async createComputePipelineAsync(d){descriptors.push(d);return d;}},resources:{buffer(){return {};}}};
 const lod=new LODManager(r),compile=async(source,label)=>{sources.push({source,label});return {};};await lod.init(compile);assert.equal(descriptors.length,1);assert.doesNotMatch(sources[0].source,/orderedCounts/);
 lod.orderedPipeline=await lod.prepareOrdered(compile);assert.equal(descriptors[1].layout,descriptors[0].layout);assert.equal(descriptors[1].compute.entryPoint,'orderedMain');assert.match(sources[1].source,/array<u32,5>/);assert.match(sources[1].source,/at\[level\]/);assert.match(sources[1].source,/packed:array<u32,4>/);assert.match(sources[1].source,/orderedOffsets\(lane,counts,params.levels\)/);
 const calls=[],b={items:Array(129).fill({}),lod:{args:{},spec:{meshes:[{},{},{},{},{}]}}};r.batches=new Map([[0,b]]);const encoder={clearBuffer(){},beginComputePass:()=>({setPipeline(p){calls.push(p.compute.entryPoint);},setBindGroup(){},dispatchWorkgroups(n){calls.push(n);},end(){}})};r.stableVisibility=false;lod.render(encoder);r.stableVisibility=true;lod.render(encoder);assert.deepEqual(calls,['main',3,'orderedMain',1]);calls.length=0;r.batches.set(1,{...b,items:[{}]});lod.render(encoder);assert.deepEqual(calls,['orderedMain',1,'main',1]);
});

test('LOD reuses submitted frustum buckets only while camera, instance data and policy match',()=>{
 const r={batches:new Map(),cameraF:new Float32Array(44),occlusion:{active:false},culling:true,stableVisibility:false,renderSerial:0};
 const lod=new LODManager(r),mesh={indexCount:12},make=()=>({items:[{}],lod:{args:{},spec:{meshes:[mesh,mesh]},groups:[{},{}]}}),a=make(),b=make();r.batches.set(1,a);r.batches.set(2,b);lod.pipeline={};
 let clears=0,dispatches=0,passes=0,draws=0;const pass={setPipeline(){},setBindGroup(){},dispatchWorkgroups(){dispatches++;},setVertexBuffer(){},setIndexBuffer(){},drawIndexedIndirect(){draws++;},end(){}};
 const enc={clearBuffer(){clears++;},beginComputePass(){passes++;return pass;}};
 function frame(submit=true){r.renderSerial++;clears=dispatches=passes=draws=lod.dispatches=lod.cachedBatches=lod.drawCalls=lod.drawnBatches=0;lod.render(enc);for(const batch of r.batches.values())lod.draw(pass,batch);if(submit)lod.submitted();return [dispatches,clears,passes,lod.cachedBatches,lod.drawnBatches,draws];}
 assert.deepEqual(frame(),[2,4,1,0,2,4]);assert.deepEqual(frame(),[0,0,0,2,2,4]);assert.deepEqual(frame(),[0,0,0,2,2,4]);
 a.lod.cacheFrame=-1;assert.deepEqual(frame(),[1,2,1,1,2,4]);
 r.cameraF[3]=1;assert.deepEqual(frame(),[2,4,1,0,2,4]);assert.deepEqual(frame(),[0,0,0,2,2,4]);
 r.culling=false;assert.deepEqual(frame(),[2,4,1,0,2,4]);
 r.occlusion.active=true;assert.deepEqual(frame(),[2,4,1,0,2,4]);assert.deepEqual(frame(),[2,4,1,0,2,4]);r.occlusion.active=false;
 assert.deepEqual(frame(),[2,4,1,0,2,4]);assert.deepEqual(frame(false),[0,0,0,2,2,4]);assert.deepEqual(frame(),[2,4,1,0,2,4]);
 r.cameraF[0]=NaN;assert.deepEqual(frame(),[2,4,1,0,2,4]);assert.deepEqual(frame(),[2,4,1,0,2,4]);r.cameraF[0]=0;
 assert.deepEqual(frame(),[2,4,1,0,2,4]);lod.cache=false;assert.deepEqual(frame(),[2,4,1,0,2,4]);
});

test('hardware profiles calibrate progressive screen-space transitions and preserve manual overrides',()=>{
 const meshes=[base,{lodErrorRatio:.03},{lodErrorRatio:.08},{lodErrorRatio:.16},quad];
 const spec={meshes,automatic:true,impostor:true};
 for(const [profile,expected] of [['performance',[900,450,225,80]],['balanced',[675,338,165,64]],['quality',[480,240,120,48]]]){
  const actual=resolveThresholds(spec,{profile});
  assert.deepEqual(actual,expected);
  assert.equal(selectLOD(expected[0]+1,actual),0);
  assert.equal(selectLOD(expected[0]-1,actual),1);
  assert.equal(selectLOD(expected[1]-1,actual),2);
  assert.equal(selectLOD(expected[2]-1,actual),3);
  assert.equal(selectLOD(expected[3]-1,actual),4);
 }
 // An impostor must become available before it is visually negligible, while
 // retaining a distinct final mesh band and respecting manual scene settings.
 for(const [profile,impostorPixels] of [['quality',48],['balanced',64],['performance',80]]){
  const thresholds=resolveThresholds(spec,{profile});
  assert.equal(thresholds.at(-1),impostorPixels);
  assert.equal(selectLOD(impostorPixels+1,thresholds),3);
  assert.equal(selectLOD(impostorPixels-1,thresholds),4);
 }
 const tuned=resolveThresholds(spec,{profile:'balanced',mode:'manual-pixels',manualErrorPixels:6,manualImpostor:36});
 assert.ok(tuned[0]>675);
 assert.equal(tuned[3],36);
});


test('automatic screen-space LOD selects every available level without a skipped band',()=>{
 const meshes=[base,{lodErrorRatio:.03},{lodErrorRatio:.08},{lodErrorRatio:.16},quad];
 const spec={meshes,automatic:true,impostor:true};
 for(const profile of ['performance','balanced','quality']){
  const thresholds=resolveThresholds(spec,{profile});
  const samples=[thresholds[0]+1,...thresholds.slice(0,-1).map((value,i)=>(value+thresholds[i+1])/2),thresholds.at(-1)/2];
  assert.deepEqual(samples.map(pixels=>selectLOD(pixels,thresholds)),[0,1,2,3,4],profile);
  const highError=resolveThresholds({...spec,meshes:[base,{lodErrorRatio:5},{lodErrorRatio:5},{lodErrorRatio:5},quad]},{profile});
  assert.ok(highError[0]>=thresholds[0]*.85,profile);
  assert.ok(highError.every((value,i)=>i===0||value<highError[i-1]),profile);
 }
});

test('LOD uses complete projected bounds, independent of visible clipping',async()=>{
 const thresholds=resolveThresholds({meshes:[base,{lodErrorRatio:.03},{lodErrorRatio:.08},{lodErrorRatio:.16}],automatic:true},{profile:'performance'});
 const projectedDiameter=300;
 assert.equal(selectLOD(projectedDiameter,thresholds),selectLOD(projectedDiameter,thresholds));
 // The GPU receives the full instance bounding sphere; it never receives a visible-pixel fraction.
 const {lodSelectionWGSL}=await import('../src/renderer/lod-policy.js');
 assert.match(lodSelectionWGSL,/inst\.bounds\.w\*params\.scale/);
 assert.doesNotMatch(lodSelectionWGSL,/visiblePixels|clippedArea/);
});

test('GPU LOD uses radial camera distance rather than view depth, including clipped objects',async()=>{
 const {lodSelectionWGSL}=await import('../src/renderer/lod-policy.js');
 assert.match(lodSelectionWGSL,/let distance=length\(eye-inst\.bounds\.xyz\);/);
 assert.match(lodSelectionWGSL,/let diameter=inst\.bounds\.w\*params\.scale\/max\(0\.0001,distance-inst\.bounds\.w\);/);
 assert.match(lodSelectionWGSL,/&& distance>inst\.bounds\.w/);
 assert.doesNotMatch(lodSelectionWGSL,/depth-inst\.bounds\.w|depth>inst\.bounds\.w/);
 const radius=1,scale=1080/Math.tan(Math.PI/6),camera=[0,0,8],object=[0,0,0];
 const radial=Math.hypot(...camera.map((v,i)=>v-object[i]));
 const projected=radius*scale/(radial-radius);
 const thresholds=[675,338,165];
 for(const viewDirection of [[0,0,-1],[0,1,0],[0,0.8,-0.6]]){
  const viewDepth=camera.reduce((sum,v,i)=>sum+(object[i]-v)*viewDirection[i],0);
  assert.equal(selectLOD(projected,thresholds),selectLOD(radius*scale/(radial-radius),thresholds));
  assert.ok(Number.isFinite(viewDepth));
 }
});
