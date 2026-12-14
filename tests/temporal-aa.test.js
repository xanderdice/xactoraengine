import test from 'node:test';
import assert from 'node:assert/strict';
import {TemporalAA,temporalJitter,jitterProjection,temporalWGSL} from '../src/renderer/temporal-aa.js';
import {perspective,identity,lookAt,multiply} from '../src/core/math.js';
import {sceneSettings} from '../src/core/scene-settings.js';
import {Resources} from '../src/gpu/resources.js';

function fixture(){
 globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2};globalThis.GPUTextureUsage={RENDER_ATTACHMENT:1,TEXTURE_BINDING:2};
 const writes=[],texture=()=>({createView(){return {texture:this};},destroy(){this.destroyed=true;}});
 const device={queue:{writeBuffer(...args){writes.push(args);}},createTexture:texture,createBuffer:texture,createSampler(){return {};},createRenderPipelineAsync:async()=>({getBindGroupLayout(){return {};}}),createBindGroup(x){return x;}};
 const r={device,resources:new Resources(device),width:320,height:180,depthView:{},hdrView:{},cameraBuffer:{},proj:perspective(Math.PI/3,16/9,.1,100),view:identity(),vp:new Float32Array(16),cameraF:new Float32Array(84),clearColor:[0,0,0,1],stats:{instances:1},world:{revision:0},renderSerial:0,resourcePolicy:{plan:{trackedTarget:Infinity}}};
 const camera={getComponent(){return {near:.1,far:100,fov:60};}},aa={enabled:true,mode:'temporal',intensity:1};
 const t=new TemporalAA(r);const frame=(target=null)=>{r.renderSerial++;multiply(r.proj,r.view,r.vp);r.cameraF.set(r.vp);t.prepare(camera,aa,true,target);};
 return {r,t,frame,aa,camera,writes};
}
test('scene setting is opt-in and retains compatibility with old spatial AA',()=>{assert.equal(sceneSettings().rendering.aa.mode,'spatial');assert.equal(sceneSettings({rendering:{aa:{enabled:true,mode:'temporal'}}}).rendering.aa.mode,'temporal');assert.throws(()=>sceneSettings({rendering:{aa:{mode:'invented'}}}),/Invalid scene setting/);});
test('eight bounded Halton samples, jitter preserves clip z and w and translates NDC',()=>{
 const offsets=Array.from({length:8},(_,i)=>temporalJitter(i,1920,1080));assert.equal(new Set(offsets.map(JSON.stringify)).size,8);assert.deepEqual(temporalJitter(8,1920,1080),offsets[0]);
 for(const [x,y] of offsets){assert.ok(Math.abs(x)<=1/1920&&Math.abs(y)<=1/1080);const vp=perspective(Math.PI/3,16/9,.1,100),out=jitterProjection(vp,x,y,new Float32Array(16));for(let i=0;i<16;i+=4){assert.equal(out[i+2],vp[i+2]);assert.equal(out[i+3],vp[i+3]);assert.ok(Math.abs(out[i]-vp[i]-x*vp[i+3])<1e-7);assert.ok(Math.abs(out[i+1]-vp[i+1]-y*vp[i+3])<1e-7);}}
});
test('camera reprojection uses previous rendered jittered VP and never blends uninitialized history',async()=>{
 const {r,t,frame}=fixture();await t.init(async()=>({}));frame();assert.equal(t.active,true);assert.equal(t.usedHistory,false);assert.equal(t.bytes,320*180*16+144);assert.equal(t.data[31],0);
 const output=t.outputView,prev=r.vp.slice();let passes=0;t.render({},(_,label,pipeline,group,view)=>{passes++;assert.equal(label,'Temporal HDR resolve');assert.equal(view,output);assert.notEqual(group.entries[1].resource,output);});assert.equal(passes,1);t.submitted();
 lookAt([.1,0,0],[.1,0,-1],[0,1,0],r.view);r.cameraF[16]=.1;frame();assert.equal(t.usedHistory,true);assert.notEqual(t.outputView,output);assert.deepEqual(t.data.slice(0,16),prev);assert.ok(t.data[31]>0);assert.match(temporalWGSL,/oldZ-oldClip\.w/);assert.match(temporalWGSL,/clamp\(textureSampleLevel\(history/);
 t.submitted();r.cameraF[16]=20;frame();assert.equal(t.usedHistory,false);t.submitted();r.world.revision++;frame();assert.equal(t.usedHistory,false);t.submitted();
});
test('moving geometry, budget, video, editor overlays and offscreen output explicitly fall back and release history',async()=>{
 const {r,t,frame,aa}=fixture();await t.init(async()=>({}));frame();t.submitted();const first=t.history[0].texture;r.stats.instanceUpdates=1;frame();assert.equal(t.reason,'moving-instances');assert.equal(t.active,false);assert.equal(t.bytes,320*180*16+144);assert.equal(t.valid,false);assert.equal(first.destroyed,undefined);frame();assert.equal(t.bytes,0);assert.equal(r.resources.bytes,0);assert.ok(first.destroyed);
 r.stats.instanceUpdates=0;frame();assert.equal(t.usedHistory,false);t.submitted();r.resourcePolicy.plan.trackedTarget=1;frame();assert.equal(t.reason,'budget');assert.equal(r.resources.bytes,0);
 r.resourcePolicy.plan.trackedTarget=Infinity;r.environment={preparedHDR:{videoSource:'video'}};frame();assert.equal(t.reason,'video');r.environment=null;r.gizmos={enabled:true};frame();assert.equal(t.reason,'editor-overlays');r.gizmos.enabled=false;frame({view:{}});assert.equal(t.reason,'offscreen');frame();assert.ok(t.active);t.submitted();aa.mode='spatial';frame();assert.equal(r.resources.bytes,0);assert.equal(t.reason,'disabled');
});
test('resolution change rebuilds both HDR histories, resets accumulation and does not retain old allocations',async()=>{const {r,t,frame}=fixture();await t.init(async()=>({}));frame();t.submitted();const old=t.history.map(x=>x.texture);r.width=160;r.height=90;r.hdrView={};r.depthView={};frame();assert.equal(t.usedHistory,false);assert.ok(old.every(x=>x.destroyed));assert.equal(r.resources.bytes,160*90*16+144);t.release();assert.equal(r.resources.bytes,0);});

test('one moving frame invalidates history and reuses textures after motion stops',async()=>{
 const {r,t,frame}=fixture();await t.init(async()=>({}));frame();t.submitted();const history=t.history;
 r.stats.instanceUpdates=1;frame();assert.equal(t.active,false);assert.equal(t.valid,false);assert.equal(t.history,history);
 r.stats.instanceUpdates=0;frame();assert.equal(t.history,history);assert.equal(t.usedHistory,false);t.submitted();
 frame();assert.equal(t.usedHistory,true);t.release();assert.equal(r.resources.bytes,0);
});
