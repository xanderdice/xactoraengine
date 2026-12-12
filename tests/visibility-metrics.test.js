import { TextureManager } from '../src/gpu/textures.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { INDIRECT_BYTES, INDIRECT_FRUSTUM_OFFSET, indirectData, summarizeGeometry } from '../src/renderer/visibility-metrics.js';
import { Renderer } from '../src/renderer/renderer.js';
import { World } from '../src/core/world.js';
import { perspective, frustumPlanes, sphereVisible } from '../src/core/math.js';
test('indirect draw layout preserves first five WebGPU fields',()=>{
    assert.equal(indirectData(36).byteLength, INDIRECT_BYTES);assert.equal(INDIRECT_FRUSTUM_OFFSET,20);assert.deepEqual([...indirectData(36)],[36,0,0,0,0,0]);
});
test('geometry uses per-batch GPU counts, not registered instance count or draw calls',()=>{
    const g=summarizeGeometry([{count:100,indexCount:36,vertexCount:24},{count:10,indexCount:300,vertexCount:70}],new Uint32Array([20,40,3,7]),true);
    assert.equal(g.registeredInstances,110);assert.equal(g.visibleInstances,23);assert.equal(g.frustumRejected,63);assert.equal(g.occlusionRejected,24);
    assert.equal(g.registeredTriangles,2200);assert.equal(g.submittedTriangles,540);assert.equal(g.submittedVertices,690);assert.equal(g.submittedIndices,1620);
});
test('geometry distinguishes unavailable frustum split from zero rejected',()=>{
    const g=summarizeGeometry([{count:26,indexCount:36,vertexCount:24}],new Uint32Array([1,0]),false);
    assert.equal(g.frustumRejected,null);assert.equal(g.occlusionRejected,null);assert.equal(g.culledInstances,25);assert.equal(g.submittedTriangles,12);
});
test('light influence intersects camera even when origin is outside',()=>{
    const planes=frustumPlanes(perspective(Math.PI/3,1,.1,100));
    assert.equal(sphereVisible(planes,[8,0,-5],1),false);
    assert.equal(sphereVisible(planes,[8,0,-5],7),true);
});
test('renderer excludes out-of-frustum and inactive lights before shadow registration',()=>{
    const world=new World(),camera=world.createActant('cam');camera.addComponent('camera',{target:[0,0,-1],far:100});
    for(const [x,range,intensity] of [[8,1,1],[8,7,1],[0,10,0]]){const e=world.createActant();e.transform.setPosition(x,0,-5);e.addComponent('light',{type:'point',range,intensity,castShadows:true});}
    const data=new ArrayBuffer(288),registered=[];
    const r={clearColor:[0,0,0,1],environment:{enabled:false,background:false,ambient:{color:[.12,.14,.19],intensity:1},prepare(){}},fog:{enabled:false,color:[.42,.48,.54],density:.006},world,width:100,height:100,view:new Float32Array(16),proj:new Float32Array(16),vp:new Float32Array(16),cameraData:data,cameraF:new Float32Array(data),cameraU:new Uint32Array(data),lightData:new Float32Array(32*16),shadows:{begin(){},register(l){registered.push(l);return 1;},prepare(){}},stats:{},lightCulling:true,culling:true,device:{queue:{writeBuffer(){}}},postF:new Float32Array(4),postU:new Uint32Array(4),format:'bgra8unorm'};
    Renderer.prototype.updateCamera.call(r,camera,{time:2,deltaTime:.5,unscaledTime:3,unscaledDeltaTime:.75});
    assert.deepEqual([...r.cameraF.subarray(68,72)],[2,.5,3,.75]);
    assert.equal(r.stats.localLightsRegistered,3);assert.equal(r.stats.localLights,1);assert.equal(r.stats.localLightsCulled,2);assert.equal(registered.length,1);assert.equal(registered[0].range,7);assert.equal(r.cameraF[64],0);assert.equal(r.cameraF[63],0);r.fog.enabled=true;Renderer.prototype.updateCamera.call(r,camera);assert.ok(Math.abs(r.cameraF[63]-.006)<1e-7);
    r.lightCulling=false;registered.length=0;Renderer.prototype.updateCamera.call(r,camera);assert.equal(r.stats.localLights,2);assert.equal(registered.length,2);
    const reads=new Map(),track=l=>{const direction=l.direction;reads.set(l,0);Object.defineProperty(l,'direction',{get(){reads.set(l,reads.get(l)+1);return direction;}});return l;};
    const locals=[...world.query('light')].map(track);
    const add=(type,direction)=>{const e=world.createActant();e.addComponent('light',{type,direction,color:[.25,.5,.75],intensity:2});return track(e.getComponent('light'));};
    r.environment.ambient={color:[.25,.5,.75],intensity:2};const sun=add('directional',[3,0,4]),extra=add('directional',[0,1,0]);
    r.lightCulling=true;r.maxLocalLights=0;registered.length=0;Renderer.prototype.updateCamera.call(r,camera);
    assert.equal(r.stats.localLights,0);assert.equal(r.stats.localLightsOverflow,1);assert.equal(r.stats.localLightsCulled,2);
    assert.deepEqual([...r.cameraF.subarray(44,48)],[Math.fround(.6),0,Math.fround(.8),2]);assert.deepEqual([...r.cameraF.subarray(52,55)],[.5,1,1.5]);
    assert.deepEqual(registered,[sun]);assert.equal(reads.get(sun),1);for(const l of [...locals,extra])assert.equal(reads.get(l),0);
    r.maxLocalLights=1;registered.length=0;Renderer.prototype.updateCamera.call(r,camera);
    assert.equal(r.stats.localLights,1);assert.equal(reads.get(locals[1]),1);assert.equal(reads.get(locals[0]),0);assert.equal(reads.get(locals[2]),0);
    assert.deepEqual([...r.lightData.subarray(0,4)],[8,0,-5,7]);assert.deepEqual([...r.lightData.subarray(8,11)],[0,0,1]);
});
test('texture color space and material bindings keep data maps linear and optional',()=>{
    globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2};globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2};
    const descriptors=[],buffers=[],groups=[];
    const r={device:{queue:{writeTexture(){}},createBindGroup(o){groups.push(o);return o;}},resources:{texture(l,d){descriptors.push(d);return {createView(){return d.format;}};},buffer(l,n,u,data){buffers.push({n,data});return {}; }},textures:new Set(),materials:new Set(),pipeline:{getBindGroupLayout(){return {}; }},nextId:1};
    r.device.features=new Set();r.device.limits={maxTextureDimension2D:4096};r.textureManager=new TextureManager(r.device,r.resources);r.bindMaterial=Renderer.prototype.bindMaterial;r.buildMaterialGroups=Renderer.prototype.buildMaterialGroups;
    const tex=Renderer.prototype.createTexture.bind(r);r.white=tex(1,1,new Uint8Array(4));r.whiteLinear=tex(1,1,new Uint8Array(4),{colorSpace:'linear'});
    assert.equal(descriptors[0].format,'rgba8unorm-srgb');assert.equal(descriptors[1].format,'rgba8unorm');
    Renderer.prototype.createMaterial.call(r,{normalMap:r.whiteLinear,ormMap:r.whiteLinear,normalScale:.5});
    assert.equal(buffers[0].n,112);assert.deepEqual([...buffers[0].data.slice(8,12)],[1,1,.5,1]);assert.equal(groups[0].entries.length,9);
    Renderer.prototype.createMaterial.call(r);assert.deepEqual([...buffers[1].data.slice(8,12)],[0,0,1,1]);
});

test('ordered visibility pipelines are lazy, shared, retryable and dispatch a single workgroup',async()=>{
 const {cullingWGSL,orderedCullingWGSL}=await import('../src/renderer/shaders.js');
 assert.doesNotMatch(cullingWGSL,/orderedCounts|workgroupBarrier/);assert.match(orderedCullingWGSL,/array<array<u32,5>,64>/);assert.match(orderedCullingWGSL,/orderedMain/);assert.match(orderedCullingWGSL,/orderedFilter/);assert.match(orderedCullingWGSL,/orderedSelect/);
 const layout={},filterLayout={},lodPipeline={},compiled=[],calls=[];
 const r=Object.create(Renderer.prototype);Object.assign(r,{visibilityLayout:layout,occlusion:{filterLayout},lod:{prepareOrdered:async()=>lodPipeline},compileModule:async(source,label)=>{compiled.push(label);return source;},device:{async createComputePipelineAsync(d){calls.push(d);return d;}}});
 assert.equal(r.orderedCompute,undefined);await Promise.all([r.prepareOrderedVisibility(),r.prepareOrderedVisibility()]);assert.equal(compiled.length,1);assert.equal(calls.length,3);assert.equal(r.orderedCompute.layout,layout);assert.equal(r.occlusion.orderedFilter.layout,filterLayout);assert.equal(r.occlusion.orderedSelect.layout,layout);assert.equal(r.lod.orderedPipeline,lodPipeline);await r.prepareOrderedVisibility();assert.equal(calls.length,3);
 const workgroups=[],pipelines=[],b={items:Array(129).fill({}),args:{}};r.batches=new Map([[0,b]]);const encoder={clearBuffer(){},beginComputePass:()=>({setPipeline(p){pipelines.push(p);},setBindGroup(){},dispatchWorkgroups(n){workgroups.push(n);},end(){}})};
 const fast={},single={items:[{}],args:{}};r.batches.set(1,single);r.stableVisibility=false;r.dispatchVisibility(encoder,fast,()=>({}),undefined,undefined,r.orderedCompute);r.stableVisibility=true;r.dispatchVisibility(encoder,fast,()=>({}),undefined,undefined,r.orderedCompute);assert.deepEqual(workgroups,[3,1,1,1]);assert.deepEqual(pipelines,[fast,r.orderedCompute,fast]);
 const bad=Object.create(Renderer.prototype);Object.assign(bad,{compileModule:async()=>{throw Error('shader test');}});await assert.rejects(bad.prepareOrderedVisibility(),/shader test/);assert.equal(bad.orderedVisibilityTask,null);assert.equal(bad.orderedCompute,undefined);
});

test('ordered visibility packed decisions preserve source order and all five bins across cache boundaries',async()=>{
 const {orderedCullingWGSL,orderedCompactionWGSL}=await import('../src/renderer/shaders.js');
 assert.match(orderedCullingWGSL,/range\.y-range\.x<=32u/);assert.match(orderedCullingWGSL,/firstTrailingBit\(mask\)/);assert.match(orderedCullingWGSL,/orderedOffsets\(lane,counts,2u\)/);assert.match(orderedCompactionWGSL,/k<levels/);
 // CPU reference of the WGSL packing contract, not native shader execution.
 for(const count of [0,1,63,64,65,129,2047,2048,2049,4097]){
  const values=Array.from({length:count},(_,i)=>(i*7+Math.floor(i/11))%7-2),size=Math.ceil(count/64),bins=Array.from({length:5},()=>[]),visible=[];
  for(let lane=0;lane<64;lane++){
   const start=Math.min(lane*size,count),end=Math.min((lane+1)*size,count),cache=end-start<=32,packed=new Uint32Array(4);let mask=0;
   for(let i=start;i<end;i++){const level=values[i],slot=i-start;if(level<0)continue;if(cache){mask=(mask|(1<<slot))>>>0;packed[slot>>>3]|=level<<((slot&7)*4);}}
   if(cache){while(mask){const bit=31-Math.clz32(mask&-mask),level=(packed[bit>>>3]>>>((bit&7)*4))&15;visible.push(start+bit);bins[level].push(start+bit);mask=(mask&(mask-1))>>>0;}}
   else for(let i=start;i<end;i++)if(values[i]>=0){visible.push(i);bins[values[i]].push(i);}
  }
  assert.deepEqual(visible,values.flatMap((v,i)=>v>=0?[i]:[]));for(let level=0;level<5;level++)assert.deepEqual(bins[level],values.flatMap((v,i)=>v===level?[i]:[]));
 }
});

test('detailed geometry audit ranks actual GPU indirect counts without changing aggregate totals',async()=>{
 globalThis.GPUBufferUsage={MAP_READ:1,COPY_DST:2};globalThis.GPUMapMode={READ:1};
 const make=(id,count,indexCount,visible,levels=[])=>{const mesh={id,indexCount,vertexCount:indexCount/3};const b={mesh,items:Array(count).fill({actant:{name:`Mesh ${id}`,parent:{name:'Model'}}}),args:Uint32Array.of(indexCount,visible),lodEligible:count};if(levels.length){mesh.lod={meshes:[mesh,...levels.map(n=>({indexCount:n,vertexCount:n/3}))]};b.lod={spec:mesh.lod,args:new Uint32Array(mesh.lod.meshes.length*6)};b.lod.args[1]=1;b.lod.args[7]=visible-1;}return b;};
 const batches=[make(1,3,300,3,[30]),make(2,2,900,2),make(3,4,6000,0)];let released=0;
 const r={batches:new Map(batches.map(b=>[b.mesh.id,b])),occlusion:{active:false},culling:true,renderSerial:42,lod:{effectiveThresholds:()=>[20]},resources:{buffer(_l,n){const data=new Uint32Array(n/4);return {data,async mapAsync(){},getMappedRange:()=>data.buffer,unmap(){}};},release(){released++;}},device:{createCommandEncoder(){return {copyBufferToBuffer(src,off,dst,out){dst.data[out/4]=src[off/4];},finish(){}};},queue:{submit(){}}}};
 const aggregate=await Renderer.prototype.measureGeometry.call(r),detailed=await Renderer.prototype.measureGeometry.call(r,{details:true});assert.equal(released,2);assert.equal(aggregate.heaviestBatches,undefined);assert.equal(detailed.submittedTriangles,aggregate.submittedTriangles);assert.equal(detailed.submittedTriangles,720);assert.deepEqual(detailed.heaviestBatches.map(b=>b.meshId),[2,1,3]);assert.deepEqual(detailed.heaviestBatches[1].lodInstances,[1,2,0,0]);assert.deepEqual(detailed.heaviestBatches[1].levelTriangles,[100,10]);assert.equal(detailed.heaviestBatches[1].submittedTriangles,120);
});

test('scene diagnostic waits for exact timestamp, preserves settings and distinguishes unsupported and stale data',async()=>{
 const {captureScenePerformance}=await import('../editor/audit.js');
 for(const mode of ['measured','unsupported','error','truncated','invalid','unavailable','throw']){
  let popped=0,repeats=0;const p={supported:mode!=='unsupported',interval:600,last:20,sample:{frame:6,gpuMs:100},completion:Promise.resolve()};
  const r={profiler:p,device:{pushErrorScope(){},async popErrorScope(){popped++;return null;}},batches:new Map(),stats:{shadowDrawCalls:0,shadowCachedViews:1},width:800,height:600,lod:{mode:'auto',profile:'balanced'},async captureGeometryNow(_c,options){assert.equal(options.details,true);if(p.supported){assert.equal(p.interval,1);assert.equal(p.last,-Infinity);}if(mode==='throw')throw Error('capture failed');p.completion=Promise.resolve().then(()=>{if(mode==='error')p.error='map failed';else if(['measured','truncated','invalid'].includes(mode))p.sample={frame:7,gpuMs:mode==='measured'?3:null,truncated:mode==='truncated'};});return {frame:7};},render(){repeats++;}};
  if(mode==='throw')await assert.rejects(captureScenePerformance(r,{},16),/capture failed/);else{const result=await captureScenePerformance(r,{},16);assert.equal(result.gpuTimingStatus,mode);assert.equal(result.gpuTiming?.frame??null,['measured','truncated','invalid'].includes(mode)?7:null);assert.equal(result.gpuTimingError,mode==='error'?'map failed':null);assert.equal(repeats,1);}
  assert.equal(p.interval,600);assert.equal(p.last,20);assert.equal(popped,1);
 }
});

test('pure frustum cache reuses submitted ordered output and invalidates camera, instance, sampling and queue gaps',()=>{
 const batch={items:[{},{}],args:{},material:{alphaMode:'opaque'},visibilityFrame:-1},r=Object.create(Renderer.prototype),calls=[];
 Object.assign(r,{batches:new Map([[1,batch]]),opaqueBatches:[batch],cameraF:new Float32Array(44),occlusion:{active:false},culling:true,orderedTransparency:false,stableVisibility:true,orderedCompute:{},compute:{},renderSerial:1,dispatchVisibility(_e,_p,_g,include){const n=[...this.batches.values()].filter(include).length;calls.push(n);return n;}});
 const frame=()=>{r.cull({});r.visibilitySubmittedFrame=r.renderSerial++;};
 frame();frame();assert.deepEqual(calls,[1,0]);assert.equal(r.visibilityCachedBatches,1);batch.visibilityFrame=-1;frame();r.cameraF[20]=1;frame();r.sampleThisFrame=true;frame();r.sampleThisFrame=false;frame();r.renderSerial++;frame();assert.deepEqual(calls,[1,0,1,1,1,0,1]);
});


test('local light uploads reuse only an exact successfully uploaded prefix and retry on invalidation',()=>{
    globalThis.GPUBufferUsage={STORAGE:1,COPY_DST:2};
    const world=new World(),camera=world.createActant('cam');camera.addComponent('camera',{target:[0,0,1],far:100});
    const add=()=>{const e=world.createActant('light');e.transform.setPosition(0,0,4);e.addComponent('light',{type:'point',color:[.25,.5,.75],intensity:2,range:4});return e;};
    const first=add(),second=add(),data=new ArrayBuffer(288),writes=[];let fail=false,slot=1;
    const r=Object.assign(Object.create(Renderer.prototype),{clearColor:[0,0,0,1],environment:{enabled:false,background:false,ambient:{color:[.12,.14,.19],intensity:1},prepare(){}},fog:{enabled:false},world,width:100,height:100,view:new Float32Array(16),proj:new Float32Array(16),vp:new Float32Array(16),cameraData:data,cameraF:new Float32Array(data),cameraU:new Uint32Array(data),lightData:new Float32Array(32),cameraBuffer:{},lightBuffer:{},shadows:{begin(){},register(){return slot;}},stats:{},lightCulling:false,culling:true,batches:new Map(),resources:{buffer(){return {};},release(){}},device:{queue:{writeBuffer(buffer,_offset,payload,start,length){if(buffer!==r.lightBuffer)return;if(fail)throw Error('upload failed');writes.push(new Uint32Array(payload.buffer,payload.byteOffset+start*4,length).slice());}}}});
    const frame=()=>{r.updateCamera(camera);return r.localLightUploadBytes;};
    assert.equal(frame(),128);assert.equal(frame(),0);assert.equal(writes.length,1);
    camera.transform.setPosition(1,0,0);assert.equal(frame(),0);
    const light=first.getComponent('light');light.color[0]=-.0;assert.equal(frame(),128);light.color[0]=0;assert.equal(frame(),128);assert.equal(frame(),0);
    slot=2;assert.equal(frame(),128);assert.equal(writes.at(-1)[14],0x40000000);assert.equal(frame(),0);
    second.setComponentEnabled('light',false);assert.equal(frame(),0);second.setComponentEnabled('light',true);assert.equal(frame(),128);
    add();assert.equal(frame(),192);assert.equal(frame(),0);assert.equal(r.lightData.length,64);
    light.intensity=3;fail=true;assert.throws(frame,/upload failed/);fail=false;assert.equal(frame(),192);assert.equal(frame(),0);
    assert.deepEqual(writes.at(-1),new Uint32Array(r.lightData.buffer,0,48));
    first.setComponentEnabled('light',false);assert.equal(frame(),128);assert.equal(frame(),0);
});
