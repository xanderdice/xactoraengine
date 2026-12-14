import {postCommon} from './postprocessing-shaders.js';
import {buf,makeGroup} from '../gpu/bindings.js';
import {frustumPlanes} from '../core/math.js';

// Camera-only reprojection: moving/deforming/transparent content uses the
// existing spatial filter until a per-object velocity/reactive mask exists.
// History alpha stores linear depth; all color channels remain linear HDR.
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
 let dims=textureDimensions(current);let p=pixel(v.uv,dims);
 let now=textureLoad(current,p,0).rgb;let d=textureLoad(depth,p,0);
 let z=viewZ(d,temporal.projection);
 // Sky/background has no finite surface to reproject.
 if(d>=1.0 || z>=65000.0){return vec4f(now,0.0);}
 if(temporal.eye.w<=0.0){return vec4f(now,z);}
 let ndc=v.uv*vec2f(2,-2)+vec2f(-1,1)-vec2f(temporal.right.w,temporal.up.w);
 let viewPos=vec3f(ndc*vec2f(z)/temporal.projection.zw,-z);
 let world=temporal.eye.xyz+temporal.right.xyz*viewPos.x+temporal.up.xyz*viewPos.y+temporal.back.xyz*viewPos.z;
 let oldClip=temporal.previousVP*vec4f(world,1);
 if(oldClip.w<=0.0){return vec4f(now,z);}
 let uv=oldClip.xy/oldClip.w*vec2f(.5,-.5)+.5;
 if(any(uv<vec2f(0))||any(uv>vec2f(1))){return vec4f(now,z);}
 let oldZ=textureLoad(history,pixel(uv,dims),0).a;
 if(oldZ<=0.0 || abs(oldZ-oldClip.w)>max(.01,oldClip.w*.01)){return vec4f(now,z);}
 // Clamp accumulated radiance to current local support, avoiding bright
 // trails at disocclusions and lighting changes. No history readback.
 var lo=now;var hi=now;
 for(var j=-1;j<=1;j++){for(var i=-1;i<=1;i++){
  let q=clamp(p+vec2i(i,j),vec2i(0),vec2i(dims)-vec2i(1));
  let c=textureLoad(current,q,0).rgb;lo=min(lo,c);hi=max(hi,c);
 }}
 let previous=clamp(textureSampleLevel(history,smp,uv,0).rgb,lo,hi);
 return vec4f(mix(now,previous,temporal.eye.w),z);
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
  if(r.transparentBatches?.length||r.particles?.active?.length||r.skinning?.meshes?.size||r.stats?.windActiveBatches)return 'dynamic-content';
  if(r.stats?.instanceUpdates||r.stats?.instanceUploadBytes)return 'moving-instances';
  if(r.batches)for(const b of r.batches.values())if(b.wind||b.mesh?.skinAsset||b.material?.water||b.material?.customPipeline||b.lod?.spec?.impostor)return 'dynamic-content';
  return null;
 }
 prepare(camera,aa,enabled,target){const r=this.r,d=r.device;this.active=false;this.usedHistory=false;this.outputView=null;
  this.reason=this.eligibility(aa,enabled,target);
  if(this.reason){
   // One transient transform edit may reuse the allocation, never its pixels.
   // Continuous motion, disabled AA and incompatible content release it.
   if(this.reason==='moving-instances'&&this.history&&!this.skippedMotion&&r.resources.bytes<=(r.resourcePolicy?.plan?.trackedTarget??Infinity)){
    this.valid=false;this.skippedMotion=true;
   }else if(this.history)this.release();
   return;
  }
  this.skippedMotion=false;
  const w=r.width,h=r.height,bytes=w*h*16+UNIFORM_BYTES;
  if(!this.history||this.width!==w||this.height!==h||this.hdrView!==r.hdrView||this.depthView!==r.depthView){
   this.release();if(r.resources.bytes+bytes>(r.resourcePolicy?.plan?.trackedTarget??Infinity)){this.reason='budget';return;}
   this.width=w;this.height=h;this.hdrView=r.hdrView;this.depthView=r.depthView;
   this.history=[];try{this.buffer=r.resources.buffer('temporal uniforms',UNIFORM_BYTES,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);for(let i=0;i<2;i++){const texture=r.resources.texture('temporal HDR history '+i,{size:[w,h],format:'rgba16float',usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING},w*h*8);this.history.push({texture,view:texture.createView()});}
   this.sampler??=d.createSampler({magFilter:'linear',minFilter:'linear'});this.groups=this.history.map((_,i)=>makeGroup(d,this.pipeline,0,[r.hdrView,this.history[1-i].view,r.depthView,this.sampler,buf(this.buffer)]));this.bytes=bytes;}catch(error){this.release();throw error;}
  }else if(r.resources.bytes>(r.resourcePolicy?.plan?.trackedTarget??Infinity)){this.reason='budget';this.release();return;}
  const now=performance.now(),v=r.view,eye=r.cameraF.subarray(16,19),c=camera.getComponent('camera');
  const signature=[camera,r.world?.revision,r.temporalMaterialRevision,r.environment?.revision,r.environment?.skyPrepared,r.environment?.preparedHDR,r.environment?.intensity,r.environment?.backgroundIntensity,r.environment?.skyVisible,r.stats?.instances,c.near,c.far,c.fov,...r.clearColor,...r.cameraF.subarray(44,68)];
  if(!this.signature||signature.some((x,i)=>x!==this.signature[i])||r.localLightUploadBytes||now-this.lastTime>250||r.renderSerial!==this.lastSerial+1||Math.hypot(eye[0]-this.data[28],eye[1]-this.data[29],eye[2]-this.data[30])>5)this.valid=false;
  this.signature=signature;this.lastTime=now;this.lastSerial=r.renderSerial;
  const [jx,jy]=temporalJitter(this.sequence,w,h);
  this.data.set(this.previousVP);this.data.set([v[0],v[4],v[8],jx,v[1],v[5],v[9],jy,v[2],v[6],v[10],0,...eye,this.valid?Math.min(.9,aa.intensity*.9):0,c.near??.1,c.far??1000,r.proj[0],r.proj[5]],16);
  d.queue.writeBuffer(this.buffer,0,this.data);
  // Keep the same projection for geometry, culling, LOD and Hi-Z. The Hi-Z
  // cache must see the jitter; otherwise cached depth can hide valid pixels.
  jitterProjection(r.vp,jx,jy);r.cameraF.set(r.vp,0);frustumPlanes(r.vp,r.cameraF.subarray(20,44));d.queue.writeBuffer(r.cameraBuffer,0,r.cameraF,0,44);
  this.active=true;this.usedHistory=this.valid;this.outputView=this.history[this.index].view;
 }
 render(encoder,pass){if(this.active)pass(encoder,'Temporal HDR resolve',this.pipeline,this.groups[this.index],this.outputView);}
 submitted(){
  if(!this.active)return;
  // The history image lives on the jittered grid of the submitted frame.
  this.previousVP.set(this.r.vp);
  this.valid=true;
  this.index=1-this.index;
  this.sequence++;
 }
 stats(){return {temporalActive:this.active,temporalSupported:this.supported,temporalHistoryUsed:this.usedHistory??false,temporalSamples:this.active?this.sequence:0,temporalBytes:this.bytes,temporalFallback:this.reason,temporalError:this.error??null};}
}
