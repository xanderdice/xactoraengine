import test from 'node:test';
import assert from 'node:assert/strict';
import { PostProcessing, postDimensions, projectFlare } from '../src/renderer/postprocessing.js';
import { dominantHDRSource } from '../src/renderer/environment.js';
import { perspective } from '../src/core/math.js';
import { Resources } from '../src/gpu/resources.js';
import { aoWGSL, brightWGSL, blurWGSL, visibilityWGSL, composeWGSL } from '../src/renderer/postprocessing-shaders.js';
test('post sizes: quarter width AND height, odd sizes and min one pixel',()=>{
 assert.deepEqual(postDimensions(1920,1080,4),[480,270]);assert.deepEqual(postDimensions(1279,719,4),[320,180]);assert.deepEqual(postDimensions(1,1,4),[1,1]);
});
test('flare projection is perspective correct and rejects behind/offscreen sources',()=>{
 const vp=perspective(Math.PI/2,1,.1,100);const p=projectFlare(vp,[0,0,-5]);assert.equal(p[0],.5);assert.equal(p[1],.5);assert.ok(p[2]>.9&&p[2]<1);assert.deepEqual(projectFlare(vp,[0,0,-1],true),[.5,.5,1]);assert.equal(projectFlare(vp,[0,0,5]),null);assert.equal(projectFlare(vp,[20,0,-1]),null);assert.equal(projectFlare(vp,[0,0,-200]),null);
});
test('detect dominant bright HDR feature once, do not mark uniformly bright panoramas as solar discs',()=>{
 const p=new Float32Array(16*8*3).fill(.1);assert.equal(dominantHDRSource(16,8,p),null);p.set([100,80,50],(4*16+8)*3);const source=dominantHDRSource(16,8,p);assert.ok(source.direction[0]>.9);assert.ok(Math.abs(Math.hypot(...source.direction)-1)<1e-5);assert.deepEqual(source.color,[1,.8,.5]);assert.equal(dominantHDRSource(16,8,new Float32Array(p.length).fill(10)),null);
});
async function fixture(configureDevice=null,compile=async(code,label)=>({code,label})){
 globalThis.GPUTextureUsage={RENDER_ATTACHMENT:1,TEXTURE_BINDING:2,COPY_DST:4,COPY_SRC:8};globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2,STORAGE:4,COPY_SRC:8};
 const resource=()=>({destroy(){this.destroyed=true;},createView(){return {resource:this};}});let groups=0;const d={queue:{writeBuffer(){},writeTexture(){}},createBuffer:resource,createTexture:resource,createSampler(){return {};},createRenderPipelineAsync:async(desc)=>({desc,getBindGroupLayout(){return {};}}),createComputePipelineAsync:async(desc)=>({desc,getBindGroupLayout(){return {};}}),createBindGroup(desc){groups++;return desc;}};
 const r={device:d,resources:new Resources(d),format:'bgra8unorm',width:1920,height:1080,depthView:{},hdrView:{},proj:perspective(Math.PI/3,16/9,.1,100),vp:perspective(Math.PI/3,16/9,.1,100),exposure:1,tonemap:'neutral',lod:{debug:false},environment:{enabled:false},world:{query(){return [];}}};
 const camera={transform:{update:()=>new Float32Array(16)},getComponent:()=>({near:.1,far:100})};
 configureDevice?.(d);
 const post=new PostProcessing(r);await post.init(compile);return {r,post,camera,groups:()=>groups};
}
test('disabled effects use no render targets and do not store scene depth; low profiles allocate only requested targets',async()=>{
 const {r,post,camera,groups}=await fixture();post.prepare(camera);const base=r.resources.bytes,binds=groups();assert.equal(post.flags,0);assert.equal(post.stats().postBytes,0);assert.equal(post.depthNeeded,false);post.prepare(camera);assert.equal(groups(),binds);
 post.ao.enabled=true;post.bloom.enabled=true;post.prepare(camera);assert.equal(post.flags,3);assert.equal(post.depthNeeded,true);assert.equal(post.stats().postTargets,3);assert.equal(post.stats().postBytes,480*270*(4+8*2));
 post.prepare(camera);assert.equal(post.stats().postTargets,3);post.streak.enabled=true;post.prepare(camera);assert.equal(post.flags,7);assert.equal(post.stats().postTargets,4);
 post.enabled=false;post.prepare(camera);assert.equal(post.stats().postBytes,0);assert.equal(r.resources.bytes,base);assert.equal(post.depthNeeded,false);
});
test('post reuses bright target for final bloom, streak reads it before overwrite, no additional full-screen composition pass',async()=>{
 const {r,post,camera}=await fixture();post.bloom.enabled=true;post.streak.enabled=true;post.prepare(camera);let labels=[];const encoder={beginRenderPass(d){labels.push(d.label);return {setPipeline(){},setBindGroup(){},draw(){},end(){}};}};
 post.render(encoder);assert.deepEqual(labels,['Anamorphic dense seed','Anamorphic streak','HDR bloom extraction','Bloom horizontal','Bloom vertical']);assert.equal(post.stats().postTargets,3);assert.equal(post.drawCalls,5);assert.equal(post.groups.compose.entries[4].resource,post.targets.get('bright').view);assert.notEqual(post.groups.vertical.entries[0].resource,post.targets.get('bright').view);
 r.width=640;r.height=480;r.hdrView={};r.depthView={};post.prepare(camera);assert.equal(post.stats().postBytes,160*120*8*3);r.lod.debug=true;post.prepare(camera);assert.equal(post.flags,0);assert.equal(post.stats().postBytes,0);
});
test('flare depth sampling is only enabled for an on-screen candidate, not all lights',async()=>{
 const {r,post,camera}=await fixture();post.flare.enabled=true;post.prepare(camera);assert.equal(post.flags,0);assert.equal(post.depthNeeded,false);
 r.environment={enabled:true,background:true,get skyVisible(){return this.background&&this.enabled;},intensity:1,dominantSource:{direction:[0,0,-1],color:[1,.8,.5],strength:2}};post.prepare(camera);assert.equal(post.flags,8);assert.equal(post.depthNeeded,true);assert.equal(post.stats().postBytes,8);assert.deepEqual([...post.f.slice(16,19)],[.5,.5,1]);r.environment.background=false;post.prepare(camera);assert.equal(post.flags,0);assert.equal(post.stats().postBytes,0);
});
test('all post shaders share a single vertex and uniform contract, with explicit depth and no CPU visibility readback in normal rendering',()=>{
 for(const shader of [aoWGSL,brightWGSL,blurWGSL,visibilityWGSL,composeWGSL]){assert.equal((shader.match(/struct Post /g)||[]).length,1);assert.equal((shader.match(/@vertex fn vs/g)||[]).length,1);}
 assert.match(visibilityWGSL,/texture_depth_2d/);assert.match(visibilityWGSL,/textureLoad\(depth/);assert.match(composeWGSL,/if\(visibility>0\.0\)/);assert.match(aoWGSL,/viewZ\(/);
});
test('optional post shader failure retains a minimal tone mapping path',async()=>{
 globalThis.GPUTextureUsage={RENDER_ATTACHMENT:1,TEXTURE_BINDING:2,COPY_DST:4,COPY_SRC:8};globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2,STORAGE:4,COPY_SRC:8};
 const resource=()=>({destroy(){},createView(){return {};}});let scopes=0;
 const d={queue:{writeBuffer(){},writeTexture(){}},createBuffer:resource,createTexture:resource,createSampler(){return {};},createRenderPipelineAsync:async()=>({getBindGroupLayout(){return {};}}),createBindGroup(x){return x;},pushErrorScope(){scopes++;},async popErrorScope(){scopes--;return null;}};
 const r={device:d,resources:new Resources(d),format:'bgra8unorm',width:64,height:64,depthView:{},hdrView:{},proj:perspective(Math.PI/3,1,.1,100),exposure:1,tonemap:'neutral',lod:{debug:false}};
 const post=new PostProcessing(r),camera={getComponent:()=>({near:.1,far:100})};
 await post.init(async(code,label)=>{if(label==='SSAO')throw Error('simulated compilation failure');return {};});
 assert.equal(scopes,0);assert.equal(post.available,false);assert.match(post.error,/simulated/);post.ao.enabled=true;post.prepare(camera);assert.equal(post.flags,0);assert.equal(post.stats().postBytes,0);assert.equal(post.groups.base.entries.length,3);assert.equal(post.groups.compose,undefined);
});

test('presets are independent, preserve activation and allow a manual override without resetting values',async()=>{
 const {post}=await fixture();post.ao.enabled=true;post.preset('realistic','ao');assert.equal(post.ao.quality,'high');assert.equal(post.bloom.quality,'low');assert.equal(post.ao.enabled,true);
 post.preset('manual','ao');post.ao.radius=3;assert.equal(post.ao.preset,'manual');assert.equal(post.ao.radius,3);post.preset('balanced');assert.equal(post.ao.radius,1);assert.equal(post.ao.enabled,true);assert.equal(post.flare.enabled,false);assert.throws(()=>post.preset('unknown'));assert.throws(()=>post.preset('manual','unknown'));
});
test('streak convolution impulse has continuous, symmetric and non-increasing horizontal response for integer presets',async()=>{
 const {streakStride}=await import('../src/renderer/post-presets.js');
 assert.equal(streakStride(99),5);assert.equal(streakStride(-1),1);
 for(let step=1;step<=5;step++){
  const weight=x=>Math.max(0,5-Math.abs(x));const response=x=>Array.from({length:9},(_,i)=>weight(i-4)*Math.max(0,step-Math.abs(x-(i-4)*step))).reduce((a,b)=>a+b,0);
  for(let x=1;x<5*step;x++){assert.ok(response(x)>0);assert.equal(response(x),response(-x));assert.ok(response(x)<=response(x-1),`stride ${step}, x ${x}`);}
 }
});
test('independent streak quality reuses bloom scratch only when compatible',async()=>{
 const {post,camera}=await fixture();post.streak.enabled=true;post.prepare(camera);assert.equal(post.targets.size,2);assert.ok(post.targets.has('streakScratch'));assert.ok(!post.targets.has('bright'));
 post.bloom.enabled=true;post.prepare(camera);assert.equal(post.targets.size,3);assert.ok(!post.targets.has('streakScratch'));
 post.streak.quality='high';post.prepare(camera);assert.equal(post.targets.size,4);assert.equal(post.targets.get('streakScratch').w,960);assert.equal(post.targets.get('blur').w,480);
 post.streak.enabled=false;post.prepare(camera);assert.equal(post.targets.size,2);
});
test('auto exposure dispatches only when enabled and grading requires no extra pass or depth',async()=>{
 const {post,camera,r}=await fixture();post.autoExposure.enabled=true;post.grading.enabled=true;post.prepare(camera);assert.equal(post.flags,96);assert.equal(post.depthNeeded,false);assert.equal(post.postBytes,0);assert.equal(post.groups.adapt.entries.length,3);
 let calls=0;post.render({beginComputePass(){return {setPipeline(){},setBindGroup(){},dispatchWorkgroups(n){assert.equal(n,1);calls++;},end(){}};}});assert.equal(calls,1);assert.equal(post.stats().postDispatches,1);assert.equal(post.drawCalls,0);
 post.autoExposure.enabled=false;post.prepare(camera);assert.equal(post.flags,64);assert.equal(post.lastAdaptTime,null);assert.equal(post.groups.adapt,undefined);post.grading.enabled=false;r.tonemap='agx';post.prepare(camera);assert.equal(post.u[1],4);assert.equal(post.flags,0);
});

test('native LUT binds one 3D texture, intensity changes only the uniform, disable releases it',async()=>{
 const {post,camera,r,groups}=await fixture();post.prepare(camera);const base=r.resources.bytes;
 post.lut.enabled=true;post.prepare(camera);assert.equal(post.flags,128);assert.equal(post.depthNeeded,false);assert.equal(post.stats().postTargets,0);assert.equal(post.stats().lutBytes,17**3*8);assert.equal(post.stats().postBytes,17**3*8);
 const first=post.lut.active.texture,bound=groups();assert.equal(post.groups.compose.entries[9].resource,post.lut.active.view);
 post.lut.intensity=.25;post.prepare(camera);assert.equal(post.lut.active.texture,first);assert.equal(groups(),bound);assert.equal(post.f[43],.25);
 post.preset('realistic','lut');post.prepare(camera);assert.equal(post.lut.active.size,33);assert.ok(first.destroyed);assert.equal(post.stats().lutBytes,33**3*8);assert.equal(post.lut.intensity,.25);
 post.lut.intensity=0;post.prepare(camera);assert.equal(post.flags,0);assert.equal(post.stats().lutBytes,0);assert.equal(r.resources.bytes,base);
});
test('custom LUT replacement and preset changes preserve imported cube and use domain uniform',async()=>{
 const {post,camera}=await fixture();const cube='LUT_3D_SIZE 2\nDOMAIN_MIN -1 -2 -3\nDOMAIN_MAX 1 2 3\n'+Array.from({length:8},(_,i)=>`${i&1} ${(i>>1)&1} ${(i>>2)&1}`).join('\n');
 post.lut.loadCube(cube);post.lut.enabled=true;post.prepare(camera);const original=post.lut.active.texture;assert.equal(post.lut.active.size,2);assert.deepEqual([...post.f.slice(40,43)],[-1,-2,-3]);assert.ok(Math.abs(post.f[46]-1/6)<1e-6);
 post.preset('realistic');post.prepare(camera);assert.equal(post.lut.active.texture,original);assert.equal(post.lut.look,'custom');assert.throws(()=>post.lut.loadCube('invalid'));assert.equal(post.lut.look,'custom');post.lut.setLook('warm');post.prepare(camera);assert.ok(original.destroyed);post.lut.setLook('custom');post.prepare(camera);assert.equal(post.lut.active.size,2);
});

test('AA and sharpening share one 8-bit internal-resolution target and one extra pass',async()=>{
 const {post,r,camera}=await fixture();post.prepare(camera);const baseline=r.resources.bytes;const output={};r.context={getCurrentTexture:()=>({createView:()=>output})};
 const passes=[],encoder={beginRenderPass(desc){passes.push(desc);return {setPipeline(){},setBindGroup(){},draw(n){assert.equal(n,3);},end(){}};}};
 post.aa.enabled=true;post.prepare(camera);assert.equal(post.flags,256);assert.equal(post.depthNeeded,false);assert.equal(post.stats().screenBytes,1920*1080*4);assert.equal(post.stats().postTargets,1);assert.equal(post.groups.compose,undefined);
 const target=post.targets.get('screen');assert.equal(target.format,r.format);post.present(encoder);assert.deepEqual(passes.map(p=>p.label),['Tone mapping','Spatial AA + sharpening']);assert.equal(passes[0].colorAttachments[0].view,target.view);assert.equal(passes[1].colorAttachments[0].view,output);
 post.sharpen.enabled=true;post.prepare(camera);assert.equal(post.flags,768);assert.equal(post.targets.get('screen'),target);assert.equal(post.stats().postBytes,1920*1080*4);assert.equal(post.groups.screen.entries[0].resource,target.view);
 post.aa.enabled=false;post.prepare(camera);assert.equal(post.flags,512);assert.equal(post.targets.get('screen'),target);post.sharpen.intensity=0;post.prepare(camera);assert.equal(post.flags,0);assert.equal(post.stats().postBytes,0);assert.equal(r.resources.bytes,baseline);assert.ok(target.texture.destroyed);
});
test('screen filter resizes with internal resolution, keeps existing HDR composition, and bypasses diagnostics',async()=>{
 const {post,r,camera}=await fixture();post.aa.enabled=true;post.bloom.enabled=true;post.preset('realistic','aa');post.prepare(camera);assert.equal(post.flags,1282);assert.ok(post.groups.compose);assert.equal(post.f[27],1);
 const old=post.targets.get('screen');r.width=640;r.height=360;r.depthView={};r.hdrView={};post.prepare(camera);assert.equal(post.stats().screenBytes,640*360*4);assert.ok(old.texture.destroyed);
 post.debug='bloom';post.prepare(camera);assert.equal(post.flags,2);assert.equal(post.stats().screenBytes,0);post.debug='none';r.lod.debug=true;post.prepare(camera);assert.equal(post.flags,0);assert.equal(post.stats().postBytes,0);
});
test('optional spatial filter failure does not disable existing post effects',async()=>{
 const {post,camera}=await fixture();post.screenSupported=false;post.screenError='validation error';post.aa.enabled=true;post.sharpen.enabled=true;post.bloom.enabled=true;post.prepare(camera);assert.equal(post.flags,2);assert.equal(post.stats().screenBytes,0);assert.equal(post.stats().screenError,'validation error');assert.ok(post.groups.compose);
});
test('screen presets retain enable flags, expose intensity, and select high-quality AA only when active',async()=>{
 const {post,camera}=await fixture();post.aa.enabled=true;post.preset('realistic');assert.equal(post.aa.enabled,true);assert.equal(post.sharpen.enabled,false);post.prepare(camera);assert.equal(post.flags,1280);post.aa.intensity=0;post.prepare(camera);assert.equal(post.flags,0);post.preset('manual','sharpen');post.sharpen.intensity=.7;assert.equal(post.sharpen.preset,'manual');assert.equal(post.sharpen.intensity,.7);
});

 test('horizon AO switches in the same uniform, pipeline and texture, restores legacy and preserves quality',async()=>{
 const {r,post,camera,groups}=await fixture();post.ao.enabled=true;post.prepare(camera);const base=r.resources.bytes,texture=post.targets.get('ao').texture,binds=groups(),group=post.groups.ao;
 assert.equal(post.f[24],4);assert.equal(post.stats().aoMode,'ssao');post.ao.mode='horizon';post.prepare(camera);assert.equal(post.f[24],-4);assert.equal(post.stats().aoMode,'horizon');assert.equal(post.targets.get('ao').texture,texture);assert.equal(r.resources.bytes,base);assert.equal(groups(),binds);assert.equal(post.groups.ao,group);
 const labels=[];post.render({beginRenderPass(d){labels.push(d.label);return {setPipeline(){},setBindGroup(){},draw(){},end(){}};}});assert.deepEqual(labels,['Horizon AO reduced resolution']);
 post.ao.quality='high';post.prepare(camera);assert.equal(post.f[24],-8);assert.equal(post.targets.get('ao').w,960);post.ao.mode='ssao';post.prepare(camera);assert.equal(post.f[24],8);post.ao.enabled=false;post.prepare(camera);assert.equal(post.stats().aoMode,null);assert.equal(post.stats().postBytes,0);
 assert.match(aoWGSL,/horizon=max\(horizon,/);assert.match(composeWGSL,/abs\(post.options.x\) < 6.0/);
});

test('screen-space GI quality, single reduced target, budget denial and release',async()=>{
 const {r,post,camera}=await fixture();const {ResourcePolicy}=await import('../src/gpu/resource-policy.js');const {GI_FLAG}=await import('../src/renderer/postprocessing-shaders.js');
 r.resourcePolicy=new ResourcePolicy(r.resources,4);r.resourcePolicy.configure('performance');post.prepare(camera);const baseline=r.resources.bytes;
 post.configureGI({enabled:true,qualityPreset:'global',samples:8,resolutionDivisor:4,radius:2,intensity:.3});post.prepare(camera);
 assert.equal(post.flags,GI_FLAG);assert.equal(post.hasPasses,true);assert.equal(post.gi.samples,4);assert.equal(post.stats().giBytes,480*270*8);assert.equal(post.depthNeeded,true);assert.equal(post.stats().postTargets,1);
 const labels=[],encoder={beginRenderPass(d){labels.push(d.label);return {setPipeline(){},setBindGroup(){},draw(){},end(){}};}};
 post.render(encoder);assert.deepEqual(labels,['Screen-space diffuse GI']);assert.equal(post.groups.compose.entries[10].resource,post.targets.get('gi').view);
 r.resourcePolicy.configure('realistic');post.refreshPresets();post.prepare(camera);assert.equal(post.gi.samples,16);assert.equal(post.stats().giBytes,960*540*8);
 post.configureGI({...post.gi,qualityPreset:'manual',samples:7,resolutionDivisor:4});post.prepare(camera);assert.equal(post.gi.samples,7);
 r.resourcePolicy.plan.trackedTarget=baseline;post.prepare(camera);assert.equal(post.stats().giBudgetDenied,true);assert.equal(post.stats().giActive,false);assert.equal(post.stats().giBytes,0);assert.equal(r.resources.bytes,baseline);
 post.gi.enabled=false;post.prepare(camera);assert.equal(post.hasPasses,false);assert.equal(post.depthNeeded,false);assert.equal(post.flags,0);
});

test('GI isolated diagnostic uses the same target and suppresses spatial filtering only while active',async()=>{
 const {post,camera,r}=await fixture();post.aa.enabled=true;post.configureGI({enabled:true,qualityPreset:'manual',samples:8,resolutionDivisor:4,radius:2,intensity:3,debug:false});post.prepare(camera);const gi=post.targets.get('gi');assert.ok(gi);assert.equal(post.f[49],3);assert.equal(post.f[51],0);assert.ok(post.stats().aaActive);
 post.gi.debug=true;post.prepare(camera);assert.equal(post.f[51],1);assert.equal(post.targets.get('gi'),gi);assert.equal(post.stats().aaActive,false);
 post.gi.enabled=false;post.prepare(camera);assert.equal(post.f[51],0);assert.equal(post.stats().aaActive,true);assert.ok(!post.targets.has('gi'));
});

test('volumetric profiles bound integration and release resources when inactive',async()=>{
 const {r,post,camera}=await fixture();const {VOLUME_FLAG}=await import('../src/renderer/postprocessing-shaders.js');const {volumeDefaults,VOLUME_BYTES}=await import('../src/renderer/volumetric.js');
 r.view=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);r.volumetricSun=1;r.lightUploadedCount=3;r.lightData=new Float32Array(48);r.lightData[15]=1;r.lightData[31]=1;r.lightData[47]=1;
 r.cameraBuffer={};r.lightBuffer={};r.shadows={uniform:{},arrayView:{},sampler:{}};r.resourcePolicy={plan:{animationPreset:'performance',trackedTarget:64*1048576}};
 post.prepare(camera);const base=r.resources.bytes;
 post.configureVolume({...volumeDefaults,enabled:true});post.prepare(camera);
 assert.equal(post.flags,VOLUME_FLAG);assert.equal(post.hasPasses,true);assert.equal(post.depthNeeded,true);assert.equal(post.volume.steps,8);assert.equal(new Uint32Array(post.volumeData)[20],1);assert.equal(post.stats().volumeBytes,480*270*8+VOLUME_BYTES);
 let passes=[];post.render({beginRenderPass(d){passes.push(d.label);return {setPipeline(){},setBindGroup(){},draw(){},end(){}};}});assert.deepEqual(passes,['Volumetric lighting']);
 r.resourcePolicy.plan.animationPreset='realistic';post.refreshPresets();post.prepare(camera);assert.equal(post.volume.steps,32);assert.equal(new Uint32Array(post.volumeData)[20],3);assert.equal(post.targets.get('volume').w,960);
 post.configureVolume({...volumeDefaults,enabled:false});post.prepare(camera);assert.equal(post.flags,0);assert.equal(post.stats().volumeBytes,0);assert.equal(r.resources.bytes,base);
 r.resourcePolicy.plan.trackedTarget=base;post.configureVolume({...volumeDefaults,enabled:true});post.prepare(camera);assert.equal(post.stats().volumeBudgetDenied,true);assert.equal(post.stats().volumeBytes,0);
});

// The existing full HDR readback also supports bounded diagnostic regions.
test('HDR readback region keeps the same output contract and only copies the requested pixels',async()=>{
 const {Renderer}=await import('../src/renderer/renderer.js');
 globalThis.GPUBufferUsage={MAP_READ:1,COPY_DST:2};globalThis.GPUMapMode={READ:1};
 let copied,released=0;const data=new Uint16Array(128);data.set([1,2,3,4]);
 const staging={async mapAsync(){},getMappedRange(){return data.buffer;},unmap(){}};
 const r={width:8,height:6,hdr:{},resources:{buffer(label,size){assert.equal(size,256);return staging;},release(b){assert.equal(b,staging);released++;}},device:{queue:{submit(){}},createCommandEncoder(){return {copyTextureToBuffer(src,dst,size){copied={src,dst,size};},finish(){return {};}};}}};
 assert.deepEqual([...await Renderer.prototype.readHDR.call(r,{x:5,y:3,width:1,height:1})],[1,2,3,4]);
 assert.deepEqual(copied.src.origin,[5,3,0]);assert.deepEqual(copied.size,[1,1]);assert.equal(copied.dst.bytesPerRow,256);assert.equal(released,1);
 await assert.rejects(Renderer.prototype.readHDR.call(r,{x:8,y:0,width:1,height:1}),/Invalid HDR readback region/);assert.equal(released,1);
});

test('auto exposure rejects missing or invalid presentation delta before uploading NaN',async()=>{
 const {post,camera}=await fixture();post.autoExposure.enabled=true;
 for(const deltaTime of [undefined,NaN,Infinity,-1])assert.throws(()=>post.prepare(camera,{deltaTime}),/Invalid auto-exposure presentation delta/);
 for(const deltaTime of [0,1/60,.2]){post.prepare(camera,{deltaTime});assert.equal(post.f[39],Math.fround(deltaTime));}
 post.prepare(camera);assert.ok(Number.isFinite(post.f[39]));
});

test('temporal HDR is resolved before tone mapping, caches both ping-pong bindings, and releases on sustained spatial fallback',async()=>{
 const {r,post,camera,groups}=await fixture();Object.assign(r,{cameraF:new Float32Array(84),cameraBuffer:{},view:new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]),clearColor:[0,0,0,1],renderSerial:0,stats:{instances:1},context:{getCurrentTexture:()=>({createView:()=>({})})}});
 const original=r.vp.slice(),frame=()=>{r.renderSerial++;r.vp.set(original);post.prepareTemporal(camera);post.prepare(camera);};
 post.aa.enabled=true;post.aa.mode='temporal';const baseline=r.resources.bytes;frame();assert.ok(post.hasPasses);assert.ok(post.depthNeeded);assert.ok(post.stats().aaActive);assert.equal(post.flags,0);assert.equal(post.groups.base.entries[0].resource,post.temporal.outputView);assert.equal(post.stats().temporalBytes,1920*1080*16+144);
 const passes=[],encoder={beginRenderPass(desc){passes.push(desc.label);return {setPipeline(){},setBindGroup(){},draw(){},end(){}};}};
 post.render(encoder);post.present(encoder);assert.deepEqual(passes,['Temporal HDR resolve','Tone mapping']);post.temporal.submitted();frame();post.temporal.submitted();const binds=groups();frame();assert.equal(groups(),binds);post.temporal.submitted();
 r.stats.instanceUpdates=1;frame();assert.equal(post.stats().temporalFallback,'moving-instances');assert.equal(post.flags,256);assert.equal(post.stats().temporalBytes,1920*1080*16+144);assert.equal(post.stats().temporalHistoryUsed,false);assert.equal(post.stats().screenBytes,1920*1080*4);frame();assert.equal(post.stats().temporalBytes,0);post.aa.enabled=false;frame();assert.equal(r.resources.bytes,baseline);
});


test('temporal reconstruction presents output-size HDR without a second upscaling pass; sharpening stays at output size',async()=>{
 const {r,post,camera}=await fixture();Object.assign(r,{canvas:{width:1920,height:1080},width:960,height:540,cameraF:new Float32Array(84),cameraBuffer:{},view:new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]),clearColor:[0,0,0,1],renderSerial:0,stats:{instances:1},context:{getCurrentTexture:()=>({createView:()=>({})})}});
 const vp=r.vp.slice(),frame=()=>{r.renderSerial++;r.vp.set(vp);post.prepareTemporal(camera);post.prepare(camera);};
 post.aa.enabled=true;post.aa.mode='temporal';frame();assert.equal(post.stats().temporalUpscaling,true);assert.equal(post.stats().postExactTexel,true);assert.equal(post.stats().screenBytes,0);
 const passes=[],encoder={beginRenderPass(desc){passes.push(desc.label);return {setPipeline(){},setBindGroup(){},draw(){},end(){}};}};
 post.render(encoder);post.present(encoder);assert.deepEqual(passes,['Temporal HDR resolve','Tone mapping']);post.temporal.submitted();
 post.sharpen.enabled=true;frame();assert.equal(post.targets.get('screen').w,1920);assert.equal(post.targets.get('screen').h,1080);assert.equal(post.stats().postExactTexel,true);post.temporal.submitted();
 post.aa.mode='spatial';frame();assert.equal(post.targets.get('screen').w,960);assert.equal(post.stats().temporalBytes,0);assert.equal(post.stats().temporalUpscaling,false);
});


test('temporal AA suppresses only the spatial AA flags, preserving independent sharpening',async()=>{
 const {screenFlags,SCREEN_AA,SCREEN_HIGH,SCREEN_SHARP}=await import('../src/renderer/screen-filter.js');
 const aa={enabled:true,intensity:1,quality:'high'},sharpen={enabled:true,intensity:1};
 assert.equal(screenFlags(aa,sharpen),SCREEN_AA|SCREEN_HIGH|SCREEN_SHARP);
 assert.equal(screenFlags(null,sharpen),SCREEN_SHARP);
 assert.equal(screenFlags(null,sharpen,false),0);
 assert.equal(screenFlags(null,{enabled:false}),0);
});


test('AO stores the same binary16 occlusion and depth in a two-channel target',async()=>{
 const {r,post,camera}=await fixture();post.ao.enabled=true;post.prepare(camera);
 const target=post.targets.get('ao');assert.equal(target.format,'rg16float');assert.equal(target.bytes,480*270*4);
 assert.equal(post.aoPipeline.desc.fragment.targets[0].format,target.format);
 post.ao.quality='high';post.prepare(camera);assert.equal(post.targets.get('ao').bytes,960*540*4);assert.ok(target.texture.destroyed);
 const previous=post.targets.get('ao'),create=r.device.createTexture;post.ao.quality='low';
 r.device.createTexture=()=>({destroy(){this.destroyed=true;},createView(){throw Error('view creation failed');}});
 const before=r.resources.bytes;assert.throws(()=>post.prepare(camera),/view creation failed/);assert.equal(r.resources.bytes,before-previous.bytes);assert.ok(!post.targets.has('ao'));
 r.device.createTexture=create;post.ao.quality='high';post.prepare(camera);assert.equal(post.targets.get('ao').bytes,960*540*4);
 post.ao.quality='low';post.prepare(camera);assert.equal(post.targets.get('ao').bytes,480*270*4);
});

test('optional GI respects pending LOD reservations instead of stealing their GPU budget',async()=>{
 const {r,post,camera}=await fixture();const {ResourcePolicy}=await import('../src/gpu/resource-policy.js');
 r.resourcePolicy=new ResourcePolicy(r.resources,4);post.prepare(camera);
 const needed=480*270*8;r.resourcePolicy.plan.trackedTarget=r.resources.bytes+needed;r.resourcePolicy.pendingLODBytes=1;
 post.configureGI({enabled:true,qualityPreset:'manual',samples:4,resolutionDivisor:4,radius:1,intensity:1});post.prepare(camera);
 assert.equal(post.stats().giBudgetDenied,true);assert.equal(post.stats().giBytes,0);
 r.resourcePolicy.pendingLODBytes=0;post.prepare(camera);assert.equal(post.stats().giBytes,needed);
});

test('post readback retains RGBA half-code contract for compact AO and display targets',async()=>{
 globalThis.GPUBufferUsage={MAP_READ:1,COPY_DST:2};globalThis.GPUMapMode={READ:1};
 const {half}=await import('../src/renderer/environment.js');
 const bytes=new ArrayBuffer(512),words=new Uint16Array(bytes),octets=new Uint8Array(bytes);
 let copies=0,releases=0;
 const staging={async mapAsync(){},getMappedRange(){return bytes;},unmap(){}};
 const post={resources:{buffer(label,size){assert.equal(size,512);return staging;},release(b){assert.equal(b,staging);releases++;}},device:{queue:{submit(){}},createCommandEncoder(){return {copyTextureToBuffer(src,dst,size){assert.equal(dst.bytesPerRow,256);assert.deepEqual(size,[1,2]);copies++;},finish(){return {};}};}}};
 const read=format=>PostProcessing.prototype.readTextureTarget.call(post,{texture:{},w:1,h:2,format});
 words.set([half(.5),half(4)]);words.set([half(.25),half(2)],128);
 assert.deepEqual([...(await read('rg16float')).data],[half(.5),half(4),0,half(1),half(.25),half(2),0,half(1)]);
 octets.set([255,0,128,255]);octets.set([0,255,0,128],256);
 assert.deepEqual([...(await read('bgra8unorm')).data],[half(128/255),0,half(1),half(1),0,half(1),0,half(128/255)]);
 assert.equal(copies,2);assert.equal(releases,2);
});

test('optional pipeline errors drain their own scopes without disabling other effects',async()=>{
 const stack=[];let scope=0;
 const {post,r,camera}=await fixture(d=>{
  d.pushErrorScope=()=>{stack.push(++scope);assert.equal(stack.length,1);};
  d.popErrorScope=async()=>stack.pop()===3?{message:'volume validation'}:null;
 },async(code,label)=>{
  if(label==='Screen-space diffuse GI')throw Error('GI compile');
  return {code,label};
 });
 assert.equal(stack.length,0);
 assert.equal(post.available,true);
 assert.equal(post.giSupported,false);
 assert.equal(post.giError,'GI compile');
 assert.equal(post.volumeSupported,false);
 assert.equal(post.volumeError,'volume validation');
 assert.equal(post.screenSupported,true);
 assert.equal(post.temporal.supported,true);
 post.bloom.enabled=true;post.prepare(camera);
 assert.ok(post.flags&2);
 r.resources.dispose();
});

test('atmospheric medium shares volume density and phase without mutating authored settings',async()=>{
 const {r,post,camera}=await fixture();const {volumeDefaults}=await import('../src/renderer/volumetric.js');
 r.view=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);r.volumetricSun=1;r.cameraBuffer={};r.lightBuffer={};r.shadows={uniform:{},arrayView:{},sampler:{}};
 r.atmosphereMedium={density:.006,anisotropy:.8};r.environment={skyVisible:true,skyPrepared:null};
 post.configureVolume({...volumeDefaults,enabled:true,density:0,anisotropy:.2});post.prepare(camera);
 const f=new Float32Array(post.volumeData);assert.equal(post.stats().volumeActive,true);assert.equal(f[3],Math.fround(.006));assert.equal(f[11],Math.fround(.8));assert.equal(f[15],1);assert.equal(post.volume.density,0);assert.equal(post.volume.anisotropy,.2);
 r.environment.skyPrepared={};post.prepare(camera);assert.equal(f[15],0);
 r.atmosphereMedium=null;post.prepare(camera);assert.equal(post.stats().volumeActive,false);assert.equal(post.stats().volumeBytes,0);
});
