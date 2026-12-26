function writeSignatureValue(next,previous,index,value){
 next[index]=value;
 return !previous||previous[index]!==value;
}
import {postCommon} from './postprocessing-shaders.js';
import {buf,makeGroup} from '../gpu/bindings.js';
import {frustumPlanes} from '../core/math.js';
import {fitsTrackedBudget} from '../gpu/resource-policy.js';

// Camera-only reprojection: moving/deforming/transparent content uses the
// existing spatial filter until a per-object velocity/reactive mask exists.
// Two output-size ping-pong textures store linear HDR and depth in alpha.
// Reduced raster resolution uses the same resolve pipeline as native TAA.
const UNIFORM_BYTES=144;
function radicalInverse(n,base){let result=0,f=1;while(n){f/=base;result+=(n%base)*f;n=Math.floor(n/base);}return result;}
export function temporalJitter(index,width,height){const n=index%8+1;return [(radicalInverse(n,2)-.5)*2/width,(radicalInverse(n,3)-.5)*2/height];}
export function jitterProjection(vp,x,y,out=vp){for(let c=0;c<16;c+=4){const w=vp[c+3];out[c]=vp[c]+x*w;out[c+1]=vp[c+1]+y*w;out[c+2]=vp[c+2];out[c+3]=w;}return out;}
export const temporalWGSL=postCommon+/* wgsl */`
struct Temporal { previousVP:mat4x4f, right:vec4f, up:vec4f, back:vec4f, eye:vec4f, projection:vec4f }
@group(0) @binding(0) var current:texture_2d<f32>;
@group(0) @binding(1) var history:texture_2d<f32>;
@group(0) @binding(2) var depth:texture_depth_2d;
@group(0) @binding(3) var smp:sampler;
@group(0) @binding(4) var<uniform> temporal:Temporal;
@fragment fn fs(v:Out)->@location(0) vec4f {
 let dims=textureDimensions(current);
 let historyDims=textureDimensions(history);
 let upscale=any(dims!=historyDims);
 // The raster sample moves by jitter in UV space. The history does not.
 let jitter=vec2f(temporal.right.w,temporal.up.w);
 let rasterUV=v.uv+select(vec2f(0),jitter,upscale);
 let p=pixel(rasterUV,dims);
 let hp=pixel(v.uv,historyDims);
 let nearest=textureLoad(current,p,0).rgb;
 var now=nearest;
 var confidence=1.0;
 let stationary=temporal.back.w>0.0;
 if(upscale){
  let offset=rasterUV*vec2f(dims)-(vec2f(p)+.5);
  if(stationary){
   // Accumulate actual raster samples within the output pixel footprint.
   // A narrow soft edge limits phase flicker without importing the wider
   // bilinear footprint into every stationary history update.
   let halfFootprint=.5*vec2f(dims)/vec2f(historyDims);
   let edge=abs(offset)-halfFootprint;
   confidence=max(.02,clamp((.1-max(edge.x,edge.y))/.2,0.0,1.0));
  }else{
   // Bootstrap and moving-camera frames retain the spatial reconstruction.
   confidence=exp(-4.0*dot(offset,offset));
   let filtered=textureSampleLevel(current,smp,rasterUV,0).rgb;
   now=mix(filtered,nearest,confidence);
  }
 }
 let d=textureLoad(depth,p,0);
 let z=viewZ(d,temporal.projection);
 let surface=d<1.0 && z<65000.0;
 let currentDepth=select(0.0,z,surface);
 if(temporal.eye.w<=0.0){return vec4f(now,currentDepth);}

 var previous:vec3f;
 if(stationary){
  previous=textureLoad(history,hp,0).rgb;
 }else{
  if(!surface){return vec4f(now,currentDepth);}
  // Depth belongs to the nearest raster sample. Use its unjittered ray
  // for reduced-resolution reprojection; native TAA keeps its stable ray.
  let rayUV=select(v.uv,(vec2f(p)+.5)/vec2f(dims)-jitter,upscale);
  let ndc=rayUV*vec2f(2,-2)+vec2f(-1,1);
  let viewPos=vec3f(ndc*z/temporal.projection.zw,-z);
  let world=temporal.eye.xyz+temporal.right.xyz*viewPos.x+temporal.up.xyz*viewPos.y+temporal.back.xyz*viewPos.z;
  let oldClip=temporal.previousVP*vec4f(world,1);
  if(oldClip.w<=0.0){return vec4f(now,currentDepth);}
  // Carry the subpixel offset between the output pixel and the depth ray.
  let uv=oldClip.xy/oldClip.w*vec2f(.5,-.5)+.5+(v.uv-rayUV);
  if(any(uv<vec2f(0))||any(uv>vec2f(1))){return vec4f(now,currentDepth);}
  let oldZ=textureLoad(history,pixel(uv,historyDims),0).a;
  if(oldZ<=0.0 || abs(oldZ-oldClip.w)>max(.01,oldClip.w*.01)){return vec4f(now,currentDepth);}
  previous=textureSampleLevel(history,smp,uv,0).rgb;
 }
 // Bound history to local radiance support. The same neighborhood is used
 // for native AA and reconstruction; no additional pass or reactive texture.
 var lo=nearest;
 var hi=nearest;
 for(var j=-1;j<=1;j++){
  for(var i=-1;i<=1;i++){
   if(i==0 && j==0){continue;}
   let q=clamp(p+vec2i(i,j),vec2i(0),vec2i(dims)-vec2i(1));
   let c=textureLoad(current,q,0).rgb;
   lo=min(lo,c);
   hi=max(hi,c);
  }
 }
 var weight=temporal.eye.w;
 if(upscale){
  // Favor precise current samples. During camera motion cap history to
  // reduce ghosting caused by the approximate depth ray at disocclusions.
  weight=select(min(weight,.6),1.0-(1.0-weight)*confidence,stationary);
 }
 return vec4f(mix(now,clamp(previous,lo,hi),weight),currentDepth);
}`;

export class TemporalAA {
 constructor(renderer){
  this.r=renderer;
  this.active=false;
  this.valid=false;
  this.index=0;
  this.sequence=0;
  this.bytes=0;
  this.data=new Float32Array(UNIFORM_BYTES/4);
  this.previousVP=new Float32Array(16);
  this.currentVP=new Float32Array(16);
  this.supported=false;
  this.reason='disabled';
 }
 async init(module){
  const d=this.r.device;
  let error=null;
  d.pushErrorScope?.('validation');
  try{
   const m=await module(temporalWGSL,'Temporal AA camera reprojection');
   this.pipeline=await d.createRenderPipelineAsync({
    layout:'auto',vertex:{module:m,entryPoint:'vs'},
    fragment:{module:m,entryPoint:'fs',targets:[{format:'rgba16float'}]},
    primitive:{topology:'triangle-list'}
   });
  }catch(e){error=e;}
  finally{
   const validation=await d.popErrorScope?.();
   if(validation&&!error)error=validation;
  }
  this.supported=!error;
  this.error=error?String(error.message??error):null;
  if(error)console.warn('Temporal AA unavailable:',this.error);
 }
 release(){
  const {resources}=this.r;
  if(this.history){
   for(const t of this.history)resources.release(t.texture);
   resources.release(this.buffer);
  }
  this.history=null;
  this.groups=null;
  this.buffer=null;
  this.outputView=null;
  this.bytes=0;
  this.valid=false;
  this.sequence=0;
  this.index=0;
  this.signature=null;
  this.nextSignature=null;
  this.active=false;
  this.usedHistory=false;
  this.skippedMotion=false;
  this.hdrView=null;
  this.depthView=null;
 }
 eligibility(aa,enabled,target){const r=this.r;
  if(!enabled||!aa.enabled||aa.mode!=='temporal'||!(aa.intensity>0))return 'disabled';
  if(!this.supported)return 'unsupported';
  if(target)return 'offscreen';
  if(r.gizmos?.enabled)return 'editor-overlays';
  if(r.environment?.preparedHDR?.videoSource!==undefined||r.environment?.skyPrepared?.videoSource!==undefined)return 'video';
  if(r.environment?.weather?.enabled)return 'weather';
  if(r.transparentBatches?.length||r.particles?.active?.length||r.splats?.count||r.skinning?.meshes?.size||r.stats?.windActiveBatches)return 'dynamic-content';
  if(r.stats?.instanceUpdates||r.stats?.instanceUploadBytes)return 'moving-instances';
  if(r.batches)for(const b of r.batches.values())if(b.wind||b.mesh?.skinAsset||b.material?.water||b.material?.customPipeline||b.lod?.spec?.impostor)return 'dynamic-content';
  return null;
 }
 // Resource ownership stays here; no allocation in the compatible steady state.
 ensureHistory(){
  const r=this.r,d=r.device,outputWidth=r.canvas?.width??r.width,outputHeight=r.canvas?.height??r.height;
  const cost=(w,h)=>w*h*16+UNIFORM_BYTES;
  const fits=bytes=>fitsTrackedBudget(r.resources,r.resourcePolicy,bytes);
  const same=(w,h)=>this.history&&this.width===w&&this.height===h;
  let w=outputWidth,h=outputHeight;
  // Retain a compatible internal history under pressure. Only upgrade when
  // both allocations could fit; a deferred retirement must never exceed budget.
  if(!same(w,h)&&!fits(cost(w,h))&&same(r.width,r.height)&&fits(0)){
   w=r.width;h=r.height;
  }
  if(same(w,h)&&fits(0)){
   if(this.hdrView!==r.hdrView||this.depthView!==r.depthView){
    this.valid=false;
    this.sequence=0;
    try{this.bindInputs();}catch(error){this.release();throw error;}
   }
   return true;
  }
  this.release();
  // The very same resolve shader works at raster size. This is temporal AA
  // followed by spatial upscale, not temporal super-resolution.
  if(!fits(cost(w,h))){w=r.width;h=r.height;}
  const bytes=cost(w,h);
  if(!fits(bytes))return false;
  this.width=w;
  this.height=h;
  this.history=[];
  try{
   this.buffer=r.resources.buffer('temporal uniforms',UNIFORM_BYTES,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);
   for(let i=0;i<2;i++){
    const texture=r.resources.texture('temporal HDR history '+i,{size:[w,h],format:'rgba16float',usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING},w*h*8);
    const entry={texture};
    this.history.push(entry);
    entry.view=texture.createView();
   }
   this.sampler??=d.createSampler({magFilter:'linear',minFilter:'linear'});
   this.bindInputs();
   this.bytes=bytes;
   return true;
  }catch(error){this.release();throw error;}
 }
 bindInputs(){
  const r=this.r;
  this.hdrView=r.hdrView;
  this.depthView=r.depthView;
  this.groups=this.history.map((_,i)=>makeGroup(r.device,this.pipeline,0,[this.hdrView,this.history[1-i].view,this.depthView,this.sampler,buf(this.buffer)]));
 }
 updateHistoryValidity(camera,c,now){
  const r=this.r,eye=r.cameraF;
  // Keep a reusable signature buffer; avoid a fresh array on each frame.
  const next=this.nextSignature??(this.nextSignature=[]);
  const previous=this.signature;
  let index=0,changed=!previous;
  // Stable helper avoids allocating a closure in the render loop.
  changed=writeSignatureValue(next,previous,index++,camera)||changed;
  changed=writeSignatureValue(next,previous,index++,r.world?.revision)||changed;
  changed=writeSignatureValue(next,previous,index++,r.temporalMaterialRevision)||changed;
  changed=writeSignatureValue(next,previous,index++,r.environment?.revision)||changed;
  changed=writeSignatureValue(next,previous,index++,r.environment?.skyPrepared)||changed;
  changed=writeSignatureValue(next,previous,index++,r.environment?.preparedHDR)||changed;
  changed=writeSignatureValue(next,previous,index++,r.environment?.intensity)||changed;
  changed=writeSignatureValue(next,previous,index++,r.environment?.backgroundIntensity)||changed;
  changed=writeSignatureValue(next,previous,index++,r.environment?.skyVisible)||changed;
  changed=writeSignatureValue(next,previous,index++,r.stats?.instances)||changed;
  changed=writeSignatureValue(next,previous,index++,c.near)||changed;
  changed=writeSignatureValue(next,previous,index++,c.far)||changed;
  changed=writeSignatureValue(next,previous,index++,c.fov)||changed;
  for(const value of r.clearColor)changed=writeSignatureValue(next,previous,index++,value)||changed;
  // Slot 59 requests geometry diagnostics only; sampling must not reset HDR history.
  for(let i=44;i<68;i++)if(i!==59)changed=writeSignatureValue(next,previous,index++,eye[i])||changed;
  next.length=index;
  if(changed||r.localLightUploadBytes||
   now-this.lastTime>250||r.renderSerial!==this.lastSerial+1||
   Math.hypot(eye[16]-this.data[28],eye[17]-this.data[29],eye[18]-this.data[30])>5)this.valid=false;
  this.nextSignature=this.signature??[];
  this.signature=next;
  this.lastTime=now;
  this.lastSerial=r.renderSerial;
 }
 prepare(camera,aa,enabled,target){
  const r=this.r,d=r.device;
  this.active=false;
  this.usedHistory=false;
  this.outputView=null;
  this.reason=this.eligibility(aa,enabled,target);
  if(this.reason){
   // Retain allocation for a single transient transform edit, never its pixels.
   if(this.reason==='moving-instances'&&this.history&&!this.skippedMotion&&fitsTrackedBudget(r.resources,r.resourcePolicy)){
    this.valid=false;
    this.skippedMotion=true;
   }else if(this.history)this.release();
   return;
  }
  this.skippedMotion=false;
  if(!this.ensureHistory()){this.reason='budget';return;}
  const v=r.view,c=camera.getComponent('camera');
  this.updateHistoryValidity(camera,c,performance.now());
  this.currentVP.set(r.vp);
  const stationary=this.valid&&this.currentVP.every((value,i)=>value===this.previousVP[i]);
  const [jx,jy]=temporalJitter(this.sequence,r.width,r.height);
  this.data.set(this.previousVP);
  // WGSL layout: previousVP, camera basis, eye/weight, near/far/projection.
  // right/up.w store raster jitter in UV units; back.w selects stationary accumulation.
  this.data.set([v[0],v[4],v[8],jx*.5,v[1],v[5],v[9],-jy*.5,v[2],v[6],v[10],Number(stationary),
   r.cameraF[16],r.cameraF[17],r.cameraF[18],this.valid?Math.min(.9,aa.intensity*.9):0,
   c.near??.1,c.far??1000,r.proj[0],r.proj[5]],16);
  d.queue.writeBuffer(this.buffer,0,this.data);
  // Geometry, culling, LOD and Hi-Z share the raster projection.
  jitterProjection(r.vp,jx,jy);
  r.cameraF.set(r.vp,0);
  frustumPlanes(r.vp,r.cameraF.subarray(20,44));
  this.active=true;
  this.usedHistory=this.valid;
  this.outputView=this.history[this.index].view;
 }
 render(encoder,pass){if(this.active)pass(encoder,'Temporal HDR resolve',this.pipeline,this.groups[this.index],this.outputView);}
 submitted(){
  if(!this.active)return;
  // Commit the stable projection only after the frame is submitted.
  this.previousVP.set(this.currentVP);
  this.valid=true;
  this.index=1-this.index;
  this.sequence++;
 }
 stats(){return {temporalActive:this.active,temporalSupported:this.supported,temporalHistoryUsed:this.usedHistory??false,temporalSamples:this.active?this.sequence:0,temporalUpscaling:this.active&&(this.width!==this.r.width||this.height!==this.r.height),temporalResolutionLimited:this.active&&(this.width!==(this.r.canvas?.width??this.r.width)||this.height!==(this.r.canvas?.height??this.r.height)),temporalWidth:this.active?this.width:0,temporalHeight:this.active?this.height:0,temporalBytes:this.bytes,temporalFallback:this.reason,temporalError:this.error??null};}
}
