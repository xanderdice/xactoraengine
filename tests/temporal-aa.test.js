import test from 'node:test';
import assert from 'node:assert/strict';
import {TemporalAA,temporalJitter,jitterProjection,temporalWGSL} from '../src/renderer/temporal-aa.js';
import {perspective,identity,lookAt,multiply} from '../src/core/math.js';
import {sceneSettings} from '../src/core/scene-settings.js';
import {Resources} from '../src/gpu/resources.js';
import {Renderer} from '../src/renderer/renderer.js';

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
test('camera reprojection uses previous stable output VP and never blends uninitialized history',async()=>{
 const {r,t,frame}=fixture();await t.init(async()=>({}));frame();assert.equal(t.active,true);assert.equal(t.usedHistory,false);assert.equal(t.bytes,320*180*16+144);assert.equal(t.data[31],0);
 const output=t.outputView,prev=t.currentVP.slice();let passes=0;t.render({},(_,label,pipeline,group,view)=>{passes++;assert.equal(label,'Temporal HDR resolve');assert.equal(view,output);assert.notEqual(group.entries[1].resource,output);});assert.equal(passes,1);t.submitted();
 lookAt([.1,0,0],[.1,0,-1],[0,1,0],r.view);r.cameraF[16]=.1;frame();assert.equal(t.usedHistory,true);assert.notEqual(t.outputView,output);assert.deepEqual(t.data.slice(0,16),prev);assert.ok(t.data[31]>0);assert.match(temporalWGSL,/oldZ-oldClip\.w/);assert.match(temporalWGSL,/clamp\(previous,lo,hi\)/);assert.equal(t.data[27],0);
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

test('stationary accumulation uses the same output pixel across all raster jitter phases',async()=>{
 const {r,t,frame}=fixture();await t.init(async()=>({}));
 frame();const stable=t.currentVP.slice();assert.notDeepEqual(r.vp,stable);t.submitted();
 for(let i=0;i<8;i++){frame();assert.deepEqual(t.data.slice(0,16),stable);assert.equal(t.data[27],1);assert.ok(t.usedHistory);t.submitted();}
 assert.match(temporalWGSL,/previous=textureLoad\(history,hp,0\)/);
 t.release();assert.equal(t.active,false);assert.equal(t.usedHistory,false);assert.equal(r.resources.bytes,0);
});
test('allocation failure releases a texture even when createView fails',async()=>{
 const {r,t,frame}=fixture();await t.init(async()=>({}));
 const create=r.device.createTexture;r.device.createTexture=()=>{const tex=create();tex.createView=()=>{throw Error('view failure');};return tex;};
 assert.throws(frame,/view failure/);assert.equal(r.resources.bytes,0);assert.equal(t.active,false);
});


test('reduced raster resolves directly into output history and reuses allocations across scale changes',async()=>{
 const {r,t,frame}=fixture();r.canvas={width:640,height:360};await t.init(async()=>({}));
 frame();assert.equal(t.bytes,640*360*16+144);assert.equal(t.stats().temporalUpscaling,true);
 assert.deepEqual([t.stats().temporalWidth,t.stats().temporalHeight],[640,360]);
 assert.equal(t.data[19],Math.fround(temporalJitter(0,320,180)[0]*.5));
 assert.equal(t.data[23],Math.fround(-temporalJitter(0,320,180)[1]*.5));
 const history=t.history,groups=t.groups;t.submitted();frame();assert.equal(t.groups,groups);assert.ok(t.usedHistory);t.submitted();
 r.width=453;r.height=255;r.hdrView={};r.depthView={};frame();assert.equal(t.history,history);assert.notEqual(t.groups,groups);assert.equal(t.usedHistory,false);assert.equal(t.bytes,640*360*16+144);t.submitted();
 r.canvas.width=800;r.canvas.height=450;frame();assert.ok(history.every(x=>x.texture.destroyed));assert.equal(t.bytes,800*450*16+144);assert.equal(t.usedHistory,false);
 r.resourcePolicy.plan.trackedTarget=453*255*16+143;frame();assert.equal(t.reason,'budget');assert.equal(t.active,false);assert.equal(t.bytes,0);
});


test('temporal preparation updates CPU projection and renderer uploads the final camera buffer once',async()=>{
 const {r,t,frame,writes}=fixture();r.cameraData=r.cameraF.buffer;r.environment={};await t.init(async()=>({}));
 frame();assert.equal(writes.filter(x=>x[0]===r.cameraBuffer).length,0);
 Renderer.prototype.uploadCamera.call(r);const uploads=writes.filter(x=>x[0]===r.cameraBuffer);
 assert.equal(uploads.length,1);assert.equal(uploads[0][2],r.cameraData);assert.equal(uploads[0][4],r.cameraData.byteLength);
 assert.deepEqual(r.cameraF.slice(0,16),r.vp);assert.notDeepEqual(r.vp,t.currentVP);
});


test('geometry diagnostic sampling does not invalidate temporal history, but light changes do',async()=>{
 const {r,t,frame}=fixture();await t.init(async()=>({}));
 const u=new Uint32Array(r.cameraF.buffer);
 frame();t.submitted();
 u[59]=1;frame();assert.equal(t.usedHistory,true);t.submitted();
 u[59]=0;frame();assert.equal(t.usedHistory,true);t.submitted();
 r.cameraF[47]=2;frame();assert.equal(t.usedHistory,false);t.submitted();
 t.release();assert.equal(r.resources.bytes,0);
});


test('constrained temporal history uses raster size without claiming output reconstruction',async()=>{
 const {r,t,frame}=fixture();r.canvas={width:640,height:360};await t.init(async()=>({}));
 const rasterBytes=320*180*16+144;r.resourcePolicy.plan.trackedTarget=rasterBytes;frame();
 assert.ok(t.active);assert.equal(t.bytes,rasterBytes);assert.equal(t.stats().temporalUpscaling,false);assert.equal(t.stats().temporalResolutionLimited,true);t.submitted();
 const history=t.history;frame();assert.equal(t.history,history);assert.equal(t.usedHistory,true);t.submitted();
 r.resourcePolicy.plan.trackedTarget=Infinity;frame();assert.equal(t.stats().temporalUpscaling,true);assert.equal(t.stats().temporalResolutionLimited,false);assert.equal(t.usedHistory,false);assert.ok(history.every(h=>h.texture.destroyed));
 t.submitted();r.resourcePolicy.plan.trackedTarget=rasterBytes;frame();assert.ok(t.active);assert.equal(t.bytes,rasterBytes);assert.equal(t.usedHistory,false);
 r.resourcePolicy.pendingLODBytes=1;frame();assert.equal(t.reason,'budget');assert.equal(r.resources.bytes,0);
});

// CPU sampling model for a stationary binary edge. It does not execute WGSL
// or replace the native image oracle; it guards the footprint weighting idea.
test('stationary output footprint reduces interpolation error on synthetic edges',()=>{
 const size=96,raster=Math.round(size*Math.SQRT1_2),clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 const phases=Array.from({length:8},(_,i)=>{const [x,y]=temporalJitter(i,raster,raster);return [x*.5,-y*.5];});
 const patterns=[(x,y)=>Number(Math.abs((x-.5)*.94+(y-.5)*.342)<.27&&Math.abs((y-.5)*.94-(x-.5)*.342)<.23),
  (x,y)=>Number(((x+.15*y)*19)%1<.18&&y>.13&&y<.88)];
 assert.match(temporalWGSL,/halfFootprint=\.5\*vec2f\(dims\)\/vec2f\(historyDims\)/);
 for(const scene of patterns){
  let oldError=0,newError=0;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const u=(x+.5)/size,v=(y+.5)/size;
   let ref=0;for(const dx of [-.25,.25])for(const dy of [-.25,.25])ref+=scene(u+dx/size,v+dy/size)*.25;
   const samples=phases.map(([jx,jy])=>{
    const rx=(u+jx)*raster,ry=(v+jy)*raster,px=clamp(Math.floor(rx),0,raster-1),py=clamp(Math.floor(ry),0,raster-1);
    const sample=(a,b)=>scene((clamp(a,0,raster-1)+.5)/raster-jx,(clamp(b,0,raster-1)+.5)/raster-jy);
    const nearest=sample(px,py),ix=Math.floor(rx-.5),iy=Math.floor(ry-.5),fx=rx-.5-ix,fy=ry-.5-iy;
    const bil=(sample(ix,iy)*(1-fx)+sample(ix+1,iy)*fx)*(1-fy)+(sample(ix,iy+1)*(1-fx)+sample(ix+1,iy+1)*fx)*fy;
    let lo=nearest,hi=nearest;for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){const c=sample(px+i,py+j);lo=Math.min(lo,c);hi=Math.max(hi,c);}
    const ox=rx-px-.5,oy=ry-py-.5,oldConfidence=Math.exp(-4*(ox*ox+oy*oy));
    const confidence=Math.max(.02,clamp((.1-Math.max(Math.abs(ox),Math.abs(oy))+.5*raster/size)/.2,0,1));
    return {nearest,now:bil*(1-oldConfidence)+nearest*oldConfidence,lo,hi,oldWeight:.1*(.25+.75*oldConfidence),weight:.1*confidence};
   });
   let old=samples[0].now,next=old;
   for(let i=1;i<104;i++){
    const s=samples[i%8];old=clamp(old,s.lo,s.hi)*(1-s.oldWeight)+s.now*s.oldWeight;
    next=clamp(next,s.lo,s.hi)*(1-s.weight)+s.nearest*s.weight;
    if(i>=96){oldError+=Math.abs(old-ref);newError+=Math.abs(next-ref);}
   }
  }
  assert.ok(newError<oldError,`footprint error ${newError} vs ${oldError}`);
 }
});
