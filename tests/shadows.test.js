import test from 'node:test';
import assert from 'node:assert/strict';
import { orthographic, frustumPlanes, sphereVisible, lookAt, perspective } from '../src/core/math.js';
import { shadowViews, pointFace, ShadowManager, directionalCascades, directionalSoftShadow, shadowBatchBounds, shadowBatchOutside, shadowBatchRelation } from '../src/renderer/shadows.js';
import { Resources } from '../src/gpu/resources.js';
import { Renderer } from '../src/renderer/renderer.js';
import { World } from '../src/core/world.js';
const clip=(m,p)=>[0,1,2,3].map(i=>m[i]*p[0]+m[i+4]*p[1]+m[i+8]*p[2]+m[i+12]);
const approx=(a,b,e=1e-5)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);
test('orthographic shadow projection maps near and far to WebGPU depth',()=>{
    const m=orthographic(-2,2,-3,3,.1,10); approx(clip(m,[0,0,-.1])[2],0);approx(clip(m,[0,0,-10])[2],1);approx(clip(m,[2,3,-1])[0],1);
});
test('directional shadows cover target and cull in light space',()=>{
    const light={type:'directional',shadowDistance:12}; const dir=[0,-1,0];
    const [m]=shadowViews(light,[0,0,0],dir,[3,0,5],1024,100);
    const p=frustumPlanes(m);assert.ok(sphereVisible(p,[3,0,5],.1));assert.ok(!sphereVisible(p,[100,0,100],.1));
    const [m2]=shadowViews(light,[0,0,0],dir,[3.001,0,5.001],1024,100);assert.deepEqual(m,m2);
});
test('spot shadow projection respects angle, distance and direction',()=>{
    const [m]=shadowViews({type:'spot',range:20,outerAngle:30},[0,0,0],[0,0,-1],[0,0,0],512,100);
    const p=frustumPlanes(m);assert.ok(sphereVisible(p,[0,0,-5],.1));assert.ok(!sphereVisible(p,[10,0,-5],.1));assert.ok(!sphereVisible(p,[0,0,5],.1));assert.ok(!sphereVisible(p,[0,0,-25],.1));
});
test('point shadow face selection agrees with six projection matrices',()=>{
    const dirs=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
    const ms=shadowViews({type:'point',range:15},[0,0,0],[0,0,0],[0,0,0],512,100);
    assert.equal(ms.length,6);
    for(let i=0;i<6;i++){assert.equal(pointFace(dirs[i]),i);const c=clip(ms[i],dirs[i].map(v=>v*3));approx(c[0],0);approx(c[1],0);assert.ok(c[2]/c[3]>0&&c[2]/c[3]<1);assert.ok(!sphereVisible(frustumPlanes(ms[i]),dirs[i].map(v=>-3*v),.1));}
});
test('identical transform setters do not invalidate cached shadow geometry',()=>{
    const e=new World().createActant('caster');e.transform.setPosition(.3,.5,.7).update();const v=e.transform.version;e.transform.setPosition(.3,.5,.7).setRotation(0,0,0).setScale(1).update();assert.equal(e.transform.version,v);e.transform.setPosition(1,2,3).update();assert.equal(e.transform.version,v+1);
});
test('shadow manager allocates on demand, caches, invalidates and releases maps; obeys view budget',()=>{
    globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2,STORAGE:4,INDIRECT:8};globalThis.GPUTextureUsage={RENDER_ATTACHMENT:1,TEXTURE_BINDING:2};
    const resource=()=>({destroy(){this.dead=true;},createView(){return {};}});
    const device={limits:{maxTextureDimension2D:4096,maxTextureArrayLayers:256},createBuffer:resource,createTexture:resource,createSampler:()=>({}),createBindGroup:()=>({}),queue:{writeBuffer(){}}};
    const pipeline={getBindGroupLayout:()=>({})};const r={device,resources:new Resources(device),batches:new Map(),pipeline,shadowPipeline:pipeline,compute:pipeline};const sh=new ShadowManager(r);sh.resolution=512;
    const sun={actant:{id:1},type:'directional',castShadows:true};const point={actant:{id:2},type:'point',range:8,castShadows:true};const spot={actant:{id:3},type:'spot',range:10,castShadows:true};
    function plan(rev){sh.begin([0,0,0],100);assert.equal(sh.register(sun,[0,0,0],[0,-1,0]),1);assert.equal(sh.register(point,[0,2,0],[0,-1,0]),2);assert.equal(sh.register(spot,[0,5,0],[0,-1,0]),8);assert.equal(sh.register(spot,[0,5,0],[0,-1,0]),0);sh.prepare(rev);}
    plan(1);assert.equal(sh.views.length,8);assert.equal(sh.stats().shadowMapBytes,8*512*512*4);assert.equal(sh.dropped,1);assert.equal(sh.cached,0);
    const enc={beginRenderPass:()=>({setPipeline(){},end(){}})};
    // A completed command buffer can be discarded before queue.submit.
    sh.render(enc);assert.ok(sh.views.every(v=>!v.valid));plan(1);assert.equal(sh.cached,0);
    sh.render(enc);sh.submitted();plan(1);assert.equal(sh.cached,8);plan(2);assert.equal(sh.cached,0);
    // The same failure after a previously valid frame must invalidate the new revision.
    sh.render(enc);plan(2);assert.equal(sh.cached,0);sh.render(enc);sh.submitted();plan(2);assert.equal(sh.cached,8);
    const old=sh.texture;sh.enabled=false;sh.begin([0,0,0],100);assert.equal(sh.register(sun,[0,0,0],[0,-1,0]),0);sh.prepare(2);assert.equal(sh.views.length,0);assert.equal(sh.stats().shadowMapBytes,4);assert.ok(old.dead);r.resources.dispose();assert.equal(r.resources.bytes,0);
});

test('Opaque shadow groups reuse live impostor policy and rebind to rigid fallback after removal',()=>{
 globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2,STORAGE:4,INDIRECT:8};globalThis.GPUTextureUsage={RENDER_ATTACHMENT:1,TEXTURE_BINDING:2};
 const resource=()=>({destroy(){this.dead=true;},createView(){return {};}}),pipeline={getBindGroupLayout(){return {}}};
 const device={limits:{maxTextureDimension2D:4096,maxTextureArrayLayers:256},createBuffer:resource,createTexture:resource,createSampler:()=>({}),createBindGroup:g=>g,queue:{writeBuffer(){}}};
 const params=resource(),b={wind:true,castShadows:true,material:{alphaMode:'opaque'},capacity:1,items:[{}],instances:{},mesh:{indexCount:12,vertex:{},index:{},indexFormat:'uint16'},lod:{spec:{impostor:true},params}};
 const cameraF=new Float32Array(596);cameraF[3]=.2;cameraF[11]=-1;cameraF[15]=7;
 const r={device,resources:new Resources(device),batches:new Map([[1,b]]),pipeline,shadowPipeline:pipeline,compute:pipeline,instanceStride:112,cameraF,environment:{wind:{gpuLength:12}}};
 const sh=new ShadowManager(r),light={actant:{id:1},type:'directional',castShadows:true};
 const pass={setPipeline(){},setBindGroup(){},setVertexBuffer(){},setIndexBuffer(){},drawIndexedIndirect(){},dispatchWorkgroups(){},end(){}};
 const encoder={clearBuffer(){},beginComputePass:()=>pass,beginRenderPass:()=>pass};
 const frame=rev=>{sh.begin([0,0,0],100);sh.register(light,[0,0,0],[0,-1,0]);sh.prepare(rev);sh.render(encoder);sh.submitted();};
 frame(1);const v=sh.views[0],first=b.shadow.groups.get(v);assert.equal(first.depth.entries[3].resource.buffer,params);assert.deepEqual(Array.from(new Float32Array(v.data).slice(44,48)),[cameraF[3],0,-1,7]);
 delete b.lod;frame(2);const second=b.shadow.groups.get(v);assert.notEqual(second,first);assert.equal(second.depth.entries[3].resource.buffer,sh.noLOD);r.resources.dispose();assert.equal(r.resources.bytes,0);
});


test('cascades contain all slice corners including the blend overlap and upstream casters',()=>{
 for(const aspect of [.55,1,2.14,4])for(const direction of [[0,-1,0],[-.4,-1,-.3],[0,0,-1]]){
  const eye=[3,7,12],view=lookAt(eye,[3,7,0]),proj=perspective(Math.PI/3,aspect,.1,200),camera={eye,view,proj,near:.1,far:200};
  const light={shadowDistance:100,shadowCasterDistance:60};const cascades=directionalCascades(light,direction,camera,1024,3);
  assert.equal(cascades.length,3);assert.equal(cascades[2].split,100);assert.ok(cascades[0].texel<cascades[1].texel&&cascades[1].texel<cascades[2].texel);
  let start=.1;const l=Math.hypot(...direction);
  for(const c of cascades){for(const z of [start,c.split])for(const sx of [-1,1])for(const sy of [-1,1]){
   const p=[eye[0]+sx*z/proj[0],eye[1]+sy*z/proj[5],eye[2]-z];for(const shift of [0,60]){const q=p.map((x,i)=>x-direction[i]/l*shift),v=clip(c.vp,q);assert.ok(Math.abs(v[0])<=1&&Math.abs(v[1])<=1&&v[2]>=0&&v[2]<=1,JSON.stringify({aspect,direction,z,shift,v}));}
  }start=c.split*.9;}
 }
});
test('stable cascade projections preserve subtexel translation and clamp to camera far',()=>{
 const make=(x)=>({eye:[x,0,0],view:lookAt([x,0,0],[x,0,-1]),proj:perspective(Math.PI/3,1,.1,50),near:.1,far:50});
 const l={shadowDistance:100},a=directionalCascades(l,[0,-1,0],make(0),1024,2),b=directionalCascades(l,[0,-1,0],make(.00001),1024,2);
 assert.equal(a[1].split,50);assert.deepEqual(a.map(v=>v.vp),b.map(v=>v.vp));
});
test('cascade manager respects layer budget and packs split metadata; single-map fallback clears it',()=>{
 globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2,STORAGE:4,INDIRECT:8};globalThis.GPUTextureUsage={RENDER_ATTACHMENT:1,TEXTURE_BINDING:2};
 const resource=()=>({destroy(){},createView(){return {};}}),pipeline={getBindGroupLayout(){return {}}};
 const device={limits:{maxTextureDimension2D:4096,maxTextureArrayLayers:256},createBuffer:resource,createTexture:resource,createSampler:()=>({}),createBindGroup:g=>g,queue:{writeBuffer(){}}};
 const r={device,resources:new Resources(device),batches:new Map(),pipeline},sh=new ShadowManager(r),light={actant:{id:1},type:'directional',castShadows:true,shadowCascades:3,shadowDistance:60};
 const camera={eye:[0,0,0],view:lookAt([0,0,0],[0,0,-1]),proj:perspective(Math.PI/3,1,.1,100),near:.1,far:100};
 sh.maxViews=2;sh.begin([0,0,-10],100,camera);assert.equal(sh.register(light,[0,0,0],[0,-1,0]),1);sh.prepare(1);assert.equal(sh.views.length,2);assert.equal(sh.data[163],2);assert.equal(sh.data[161],60);
 sh.maxViews=1;sh.begin([0,0,-10],100,camera);sh.register(light,[0,0,0],[0,-1,0]);sh.prepare(1);assert.equal(sh.views.length,1);assert.equal(sh.data[163],0);assert.equal(sh.stats().shadowCascades,1);r.resources.dispose();assert.equal(r.resources.bytes,0);
});

test('City initial shadow fixture uses one spot plus selected 1/2/3 solar cascades',()=>{
 globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2,STORAGE:4,INDIRECT:8};globalThis.GPUTextureUsage={RENDER_ATTACHMENT:1,TEXTURE_BINDING:2};
 const resource=()=>({destroy(){},createView(){return {};}}),pipeline={getBindGroupLayout(){return {}}};
 const device={limits:{maxTextureDimension2D:4096,maxTextureArrayLayers:256},createBuffer:resource,createTexture:resource,createSampler:()=>({}),createBindGroup:g=>g,queue:{writeBuffer(){}}};
 const r={device,resources:new Resources(device),batches:new Map(),pipeline},sh=new ShadowManager(r);
 const eye=[12,11,15],target=[0,1,0],camera={eye,view:lookAt(eye,target),proj:perspective(Math.PI/3,1920/899,.1,180),near:.1,far:180};
 const sun={actant:{id:1},type:'directional',castShadows:true,intensity:4,shadowDistance:48},spot={actant:{id:2},type:'spot',castShadows:true,intensity:150,range:18,outerAngle:38},point={actant:{id:3},type:'point',castShadows:false,intensity:75,range:12};
 for(const n of [1,2,3,2,1]){
  sun.shadowCascades=n;sh.begin(target,180,camera);
  assert.equal(sh.register(sun,[0,0,0],[-.4,-.9,-.2]),1);
  assert.equal(sh.register(point,[0,3,0],[0,-1,0]),0);
  assert.equal(sh.register(spot,[5,7,3],[-.55,-1,-.3]),n+1);
  sh.prepare(1);const stats=sh.stats();assert.equal(stats.shadowCascades,n);assert.equal(stats.shadowViews,n+1);assert.equal(stats.shadowMapBytes,(n+1)*1024*1024*4);
 }
 r.resources.dispose();assert.equal(r.resources.bytes,0);
});

test('Directional PCSS penumbra scales with angular radius, blocker separation and texel density',()=>{
 const light={type:'directional',shadowDistance:12,shadowFilter:'pcss',shadowAngularRadius:3,shadowMaxPenumbra:12};
 const [vp]=shadowViews(light,[0,0,0],[0,-1,0],[0,0,0],1024,100);
 const [scale,max]=directionalSoftShadow(light,vp,1024);
 assert.equal(max,12);const distance=2;
 const z0=clip(vp,[0,0,0])[2],z1=clip(vp,[0,-distance,0])[2];
 approx((z1-z0)*scale,Math.tan(3*Math.PI/180)*distance*1024/24,1e-4);
 approx(directionalSoftShadow(light,vp,512)[0],scale*.5);
 assert.ok(directionalSoftShadow({...light,shadowAngularRadius:6},vp,1024)[0]>scale);
 for(const overrides of [{type:'point'},{type:'spot'},{shadowFilter:'pcf'},{shadowAngularRadius:0}])assert.deepEqual(directionalSoftShadow({...light,...overrides},vp,1024),[0,0]);
});

test('PCSS parameter changes preserve cached depth maps and existing split offsets',()=>{
 globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2,STORAGE:4,INDIRECT:8};globalThis.GPUTextureUsage={RENDER_ATTACHMENT:1,TEXTURE_BINDING:2};
 const resource=()=>({destroy(){this.dead=true;},createView(){return {};}}),pipeline={getBindGroupLayout(){return {}}};
 const device={limits:{maxTextureDimension2D:4096,maxTextureArrayLayers:256},createBuffer:resource,createTexture:resource,createSampler:()=>({}),createBindGroup:g=>g,queue:{writeBuffer(){}}};
 const r={device,resources:new Resources(device),batches:new Map(),pipeline},sh=new ShadowManager(r);
 const light={actant:{id:1},type:'directional',castShadows:true,shadowCascades:2,shadowDistance:60,shadowFilter:'pcf'},spot={actant:{id:2},type:'spot',castShadows:true,range:8,shadowFilter:'pcss'};
 const camera={eye:[0,0,0],view:lookAt([0,0,0],[0,0,-1]),proj:perspective(Math.PI/3,1,.1,100),near:.1,far:100};
 const enc={beginRenderPass:()=>({setPipeline(){},end(){}})};
 function frame(){sh.begin([0,0,-10],100,camera);sh.register(light,[0,0,0],[0,-1,0]);sh.register(spot,[0,3,0],[0,-1,0]);sh.prepare(1);sh.render(enc);sh.submitted();}
 frame();assert.equal(sh.data.byteLength,784);assert.equal(sh.stats().shadowPCSSViews,0);const tex=sh.texture,bytes=r.resources.bytes,split=Array.from(sh.data.slice(160,164));
 light.shadowFilter='pcss';light.shadowAngularRadius=3;frame();assert.equal(sh.texture,tex);assert.equal(r.resources.bytes,bytes);assert.equal(sh.cached,3);assert.equal(sh.stats().shadowPCSSViews,2);assert.deepEqual(Array.from(sh.data.slice(160,164)),split);assert.ok(sh.data[164]>sh.data[168]);assert.equal(sh.data[165],12);assert.equal(sh.data[172],0);
 light.shadowAngularRadius=6;const oldScale=sh.data[164];frame();assert.equal(sh.cached,3);assert.ok(sh.data[164]>oldScale);
 light.shadowFilter='pcf';frame();assert.equal(sh.cached,3);assert.equal(sh.stats().shadowPCSSViews,0);assert.ok(sh.data.slice(164).every(v=>v===0));r.resources.dispose();assert.equal(r.resources.bytes,0);
});

test('coarse shadow rejection is conservative across sun, spot and point views',()=>{
 const views=[...shadowViews({type:'directional',shadowDistance:30},[0,0,0],[.3,-1,.1],[0,0,0],512,100),...shadowViews({type:'point',range:40},[1,2,3],[0,0,0],[0,0,0],512,100),...shadowViews({type:'spot',range:40},[0,0,0],[0,0,-1],[0,0,0],512,100)].map(v=>frustumPlanes(v));
 let seed=42,rejected=0;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
 for(let t=0;t<500;t++){
  const data=new Float32Array(28*8),center=Array.from({length:3},()=>rand()*200-100);
  for(let j=0;j<8;j++)data.set([...center.map(x=>x+(rand()-.5)*10),rand()*6],j*28+20);
  const b=shadowBatchBounds(data,8,28);
  for(const planes of views)if(shadowBatchOutside(b,planes)){
   rejected++;for(let j=0;j<8;j++)assert.equal(sphereVisible(planes,data.subarray(j*28+20,j*28+23),data[j*28+23]),false);
  }
 }
 assert.ok(rejected>100);const data=new Float32Array(28);data[20]=NaN;assert.equal(shadowBatchBounds(data,1,28),null);assert.equal(shadowBatchOutside(null,views[0]),false);
 const p=new Float32Array(24);p.set([1,0,0,0]);data.set([-2,0,0,2],20);assert.equal(shadowBatchOutside(shadowBatchBounds(data,1,28),p),false);
});
test('coarse shadow rejection skips allocations, compute and draw; moved caster reenters',()=>{
 globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2,STORAGE:4,INDIRECT:8};globalThis.GPUTextureUsage={RENDER_ATTACHMENT:1,TEXTURE_BINDING:2};
 const resource=()=>({destroy(){},createView(){return {};}}),pipeline={getBindGroupLayout(){return {}}};
 const device={limits:{maxTextureDimension2D:4096,maxTextureArrayLayers:256},createBuffer:resource,createTexture:resource,createSampler:()=>({}),createBindGroup:g=>g,queue:{writeBuffer(){}}};
 const world=new World(),mesh={radius:1,indexCount:12,vertex:{},index:{},indexFormat:'uint16'},material={alphaMode:'opaque'};
 const make=x=>{const e=world.createActant();e.transform.setPosition(x,0,0);const c=e.addComponent('render',{mesh,material});return {castShadows:true,mesh,material,items:[c],capacity:1,data:new Float32Array(28),versions:new Float64Array([-1]),instances:{}};};
 const a=make(0),b=make(100),r={device,resources:new Resources(device),batches:new Map([[1,a],[2,b]]),pipeline,shadowPipeline:pipeline,compute:pipeline,instanceStride:112,casterRevision:0,occluderRevision:0,stats:{}};
 const sh=new ShadowManager(r),light={actant:{id:1},type:'directional',castShadows:true,shadowDistance:10};r.shadows=sh;sh.directSingletons=false;
 const pass={setPipeline(){},setBindGroup(){},setVertexBuffer(){},setIndexBuffer(){},drawIndexedIndirect(){},dispatchWorkgroups(){},end(){}};
 const encoder={clearBuffer(){},beginComputePass:()=>pass,beginRenderPass:()=>pass};
 const frame=(local=false)=>{Renderer.prototype.updateInstances.call(r);sh.begin([0,0,0],100);sh.register(light,[0,0,0],[0,-1,0]);if(local)sh.register({actant:{id:2},type:'spot',range:20,castShadows:true},[100,5,0],[0,-1,0]);sh.prepare(r.casterRevision);sh.render(encoder);sh.submitted();};
 frame();assert.equal(sh.stats().shadowCoarseRejectedBatches,1);assert.equal(sh.drawCalls,1);assert.equal(sh.dispatches,1);assert.equal(b.shadow,undefined);const bounds=b.shadowBounds;frame();assert.equal(sh.cached,1);assert.equal(b.shadowBounds,bounds);
 b.items[0].actant.transform.setPosition(110,0,0);frame();assert.equal(sh.cached,1);assert.equal(sh.spatiallyCached,1);assert.equal(sh.drawCalls,0);assert.equal(sh.dispatches,0);
 // A non-transform revision alongside the movement must invalidate the view.
 b.items[0].actant.transform.setPosition(120,0,0);r.casterRevision++;frame();assert.equal(sh.cached,0);assert.equal(sh.spatiallyCached,0);assert.equal(sh.drawCalls,1);
 b.items[0].actant.transform.setPosition(0,0,0);frame();assert.equal(sh.cached,0);assert.equal(sh.drawCalls,2);assert.equal(sh.dispatches,2);assert.equal(sh.coarseRejected,0);assert.equal(b.shadowBounds,bounds);assert.equal(bounds[0],0);assert.ok(b.shadow);
 b.items[0].actant.transform.setPosition(100,0,0);frame();assert.equal(sh.cached,0);assert.equal(sh.drawCalls,1); // old position was inside
 b.items[0].actant.transform.setPosition(-100,0,0);frame();assert.equal(sh.cached,0); // union spans view: conservative fallback
 b.items[0].actant.transform.setPosition(-110,0,0);sh.coarseCulling=false;frame();assert.equal(sh.drawCalls,2);assert.equal(sh.coarseRejected,0);
 sh.coarseCulling=true;b.items[0].actant.transform.setPosition(100,0,0);frame(true);frame(true);assert.equal(sh.cached,2);
 b.items[0].actant.transform.setPosition(101,0,0);frame(true);assert.equal(sh.spatiallyCached,1);assert.equal(sh.views[0].dirty,false);assert.equal(sh.views[1].dirty,true);assert.equal(sh.drawCalls,1);
 r.resources.dispose();assert.equal(r.resources.bytes,0);
});


test('mixed mask shadow view excludes static-only batches and never reuses a depth view across mode changes',()=>{
 globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2,STORAGE:4,INDIRECT:8};globalThis.GPUTextureUsage={RENDER_ATTACHMENT:1,TEXTURE_BINDING:2};
 const resource=()=>({destroy(){},createView(){return {};}}),pipeline={getBindGroupLayout(){return {}}};
 const device={limits:{maxTextureDimension2D:4096,maxTextureArrayLayers:256},createBuffer:resource,createTexture:resource,createSampler:()=>({}),createBindGroup:g=>g,queue:{writeBuffer(){}}};
 const make=()=>({castShadows:true,mesh:{indexCount:12,vertex:{},index:{},indexFormat:'uint16'},material:{alphaMode:'opaque'},items:[{}],capacity:1,data:new Float32Array(28),instances:{}});
 const a=make(),b=make(),r={device,resources:new Resources(device),batches:new Map([[1,a],[2,b]]),pipeline,shadowPipeline:pipeline,compute:pipeline,instanceStride:112};
 const sh=new ShadowManager(r),light={actant:{id:1},type:'directional',castShadows:true,shadowDistance:10},mask={};sh.coarseCulling=false;
 const pass={setPipeline(){},setBindGroup(){},setVertexBuffer(){},setIndexBuffer(){},drawIndexedIndirect(){},dispatchWorkgroups(){},end(){}};
 const encoder={clearBuffer(){},beginComputePass:()=>pass,beginRenderPass:()=>pass};
 const frame=mode=>{sh.staticCasters=mode?new Set(a.items):null;sh.begin([0,0,0],100);sh.register(light,[0,0,0],[0,-1,0],mode);sh.prepare(1);sh.render(encoder);sh.submitted();};
 frame(mask);assert.equal(sh.drawCalls,1);assert.equal(sh.dispatches,1);assert.equal(a.shadow,undefined);const texture=sh.texture,bytes=sh.stats().shadowMapBytes;
 frame(mask);assert.equal(sh.cached,1);assert.equal(sh.drawCalls,0);
 frame(null);assert.equal(sh.cached,0);assert.equal(sh.drawCalls,2);assert.equal(sh.texture,texture);assert.equal(sh.stats().shadowMapBytes,bytes);
 frame(mask);assert.equal(sh.cached,0);assert.equal(sh.drawCalls,1);assert.equal(sh.texture,texture);
 r.resources.dispose();assert.equal(r.resources.bytes,0);
});

test('singleton shadow classification keeps uncertain planes on GPU and agrees with the packed-sphere oracle',()=>{
 const planes=frustumPlanes(orthographic(-10,10,-10,10,.1,100));
 const data=new Float32Array(28);let direct=0,rejected=0;
 for(let x=-15;x<=15;x+=.25){data.set([x,0,-5,1],20);const b=shadowBatchBounds(data,1,28),relation=shadowBatchRelation(b,planes,true),visible=sphereVisible(planes,data.subarray(20,23),data[23]);if(relation===1){direct++;assert.equal(visible,true);}if(relation===-1){rejected++;assert.equal(visible,false);}}
 assert.ok(direct>0&&rejected>0);
 const edge=new Float32Array(24);for(let i=0;i<24;i+=4)edge.set([1,0,0,0],i);
 data.set([-1,0,0,1],20);assert.equal(shadowBatchRelation(shadowBatchBounds(data,1,28),edge,true),0);
 data[20]=NaN;assert.equal(shadowBatchRelation(shadowBatchBounds(data,1,28),edge,true),0);
 data.set([0,0,0,1],20);edge[0]=NaN;assert.equal(shadowBatchRelation(shadowBatchBounds(data,1,28),edge,true),0);
});

test('direct singleton shadow draws reuse one zero index, preserve masks and fallback, and release on disable',()=>{
 globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2,STORAGE:4,INDIRECT:8};globalThis.GPUTextureUsage={RENDER_ATTACHMENT:1,TEXTURE_BINDING:2};
 const resource=()=>({destroy(){this.dead=true;},createView(){return {};}}),pipeline={getBindGroupLayout(){return {}}};
 const device={limits:{maxTextureDimension2D:4096,maxTextureArrayLayers:256},createBuffer:resource,createTexture:resource,createSampler:()=>({}),createBindGroup:g=>g,queue:{writeBuffer(b,o,data){if(data instanceof Uint32Array)b.initial=[...data];}}};
 const make=(x,count=1,masked=false)=>{const data=new Float32Array(28*count);for(let i=0;i<count;i++)data.set([x,0,-5,1],i*28+20);return {castShadows:true,mesh:{indexCount:12,vertex:{},index:{},indexFormat:'uint16'},material:{alphaMode:masked?'mask':'opaque',shadowGroup:{}},items:Array.from({length:count},()=>({})),capacity:count,data,instances:{}};};
 const a=make(0),b=make(1,1,true),multi=make(0,2),outside=make(100);
 const r={device,resources:new Resources(device),batches:new Map([[1,a],[2,b],[3,multi],[4,outside]]),pipeline,shadowPipeline:pipeline,maskedShadowPipeline:pipeline,compute:pipeline,instanceStride:112};
 const sh=new ShadowManager(r),light={actant:{id:1},type:'directional',castShadows:true,shadowDistance:10};
 let calls=[];const pass={setPipeline(){},setBindGroup(){},setVertexBuffer(){},setIndexBuffer(){},drawIndexed(n,k){calls.push(['direct',n,k]);},drawIndexedIndirect(){calls.push(['indirect']);},dispatchWorkgroups(){calls.push(['dispatch']);},end(){}};
 const encoder={clearBuffer(){calls.push(['clear']);},beginComputePass:()=>pass,beginRenderPass:()=>pass};
 const frame=(revision=1)=>{calls=[];sh.begin([0,0,-5],100);sh.register(light,[0,0,0],[0,-1,0]);sh.prepare(revision);sh.render(encoder);sh.submitted();return sh.stats();};
 const first=frame();assert.equal(first.shadowDirectDraws,2);assert.equal(first.shadowDispatches,1);assert.equal(first.shadowDrawCalls,3);assert.equal(first.shadowCoarseRejectedBatches,1);assert.deepEqual(sh.singletonIndex.initial,[0]);
 assert.equal(a.shadow.visible,undefined);assert.equal(b.shadow.args,undefined);assert.equal(a.shadow.groups.get(sh.views[0]).depth.entries[2].resource.buffer,sh.singletonIndex);assert.equal(b.shadow.groups.get(sh.views[0]).depth.entries[2].resource.buffer,sh.singletonIndex);
 assert.deepEqual(calls.filter(c=>c[0]==='direct'),[['direct',12,1],['direct',12,1]]);const optimizedBytes=r.resources.bytes;
 assert.equal(frame().shadowCachedViews,1);assert.equal(calls.length,0);
 sh.directSingletons=false;const baseline=frame(2);assert.equal(baseline.shadowDispatches,3);assert.equal(baseline.shadowDirectDraws,0);assert.equal(baseline.shadowDrawCalls,3);assert.equal(r.resources.bytes-optimizedBytes,56);
 // Existing batches can switch between direct/indirect, no stale visible binding.
 sh.directSingletons=true;assert.equal(frame(3).shadowDirectDraws,2);assert.equal(a.shadow.groups.get(sh.views[0]).depth.entries[2].resource.buffer,sh.singletonIndex);
 const index=sh.singletonIndex;sh.enabled=false;frame(4);assert.equal(sh.singletonIndex,null);assert.equal(index.dead,true);assert.equal(a.shadow,undefined);assert.equal(multi.shadow,undefined);
 r.resources.dispose();assert.equal(r.resources.bytes,0);
});

test('shadow sampling uploads are bit exact, skip unchanged frames and retry failed writes',()=>{
    globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2,STORAGE:4,INDIRECT:8};globalThis.GPUTextureUsage={RENDER_ATTACHMENT:1,TEXTURE_BINDING:2};
    const resource=()=>({destroy(){},createView(){return {};}}),writes=[];let fail=false,sh;
    const device={limits:{maxTextureDimension2D:4096,maxTextureArrayLayers:256},createBuffer:resource,createTexture:resource,createSampler:()=>({}),createBindGroup:()=>({}),queue:{writeBuffer(buffer,offset,data){if(buffer===sh?.uniform){if(fail)throw Error('write failed');writes.push(new Uint32Array(data.buffer,data.byteOffset,data.byteLength/4).slice());}}}};
    const r={device,resources:new Resources(device),batches:new Map(),pipeline:{getBindGroupLayout:()=>({})}};sh=new ShadowManager(r);
    const sun={actant:{id:1},type:'directional',castShadows:true},plan=()=>{sh.begin([0,0,0],100);sh.register(sun,[0,0,0],[0,-1,0]);sh.prepare(1);};
    plan();assert.equal(sh.uniformUploads,1);assert.deepEqual(writes[0],sh.dataWords);
    for(let i=1;i<120;i++){plan();assert.equal(sh.uniformUploads,0);}
    assert.equal(writes.length,1);assert.equal(sh.data.byteLength,784);
    sun.shadowStrength=.5;fail=true;assert.throws(plan,/write failed/);fail=false;plan();assert.equal(writes.length,2);assert.deepEqual(writes[1],sh.dataWords);
    sh.enabled=false;plan();assert.equal(sh.uniformUploads,0);sh.enabled=true;plan();assert.equal(sh.uniformUploads,0);assert.equal(writes.length,2);
    r.resources.dispose();assert.equal(r.resources.bytes,0);
});
