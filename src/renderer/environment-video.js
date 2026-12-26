import {buf,makeGroup} from '../gpu/bindings.js';

// A native media element owns decoder buffers. No JS pixel arrays, persistent
// derived files, or extra full-resolution GPU texture. SDR sRGB -> linear.
export const videoRadianceWGSL=/* wgsl */`
@group(0) @binding(0) var video:texture_external;
@group(0) @binding(1) var videoSampler:sampler;
fn videoRadiance(d:vec3f)->vec3f {
 let uv=vec2f(atan2(d.z,d.x)/6.28318530718+0.5,acos(clamp(d.y,-1.0,1.0))/3.14159265359);
 let dim=vec2f(textureDimensions(video));
 let x=uv.x*dim.x-0.5;
 // External textures clamp, so explicitly blend across the panorama seam.
 let a=textureSampleBaseClampToEdge(video,videoSampler,vec2f(uv.x,uv.y)).rgb;
 var c=a;
 if(x<0.0||x>dim.x-1.0){
  let l=textureSampleBaseClampToEdge(video,videoSampler,vec2f((dim.x-0.5)/dim.x,uv.y)).rgb;
  let r=textureSampleBaseClampToEdge(video,videoSampler,vec2f(0.5/dim.x,uv.y)).rgb;
  c=mix(l,r,fract(x));
 }
 return select(pow((max(c,vec3f(0.0))+0.055)/1.055,vec3f(2.4)),c/12.92,c<=vec3f(0.04045));
}`;
const filterWGSL=videoRadianceWGSL+/* wgsl */`
@group(0) @binding(2) var output:texture_storage_2d_array<rgba16float,write>;
@group(0) @binding(3) var<uniform> roughness:vec4f;
@group(0) @binding(4) var<storage,read_write> sh:array<vec4f,9>;
fn direction(face:u32,p:vec2f)->vec3f {
 let u=p.x;let v=p.y;
 return normalize(array<vec3f,6>(vec3f(1,-v,-u),vec3f(-1,-v,u),vec3f(u,1,v),vec3f(u,-1,-v),vec3f(u,-v,1),vec3f(-u,-v,-1))[face]);
}
@compute @workgroup_size(8,8) fn ggx(@builtin(global_invocation_id) id:vec3u){
 let dim=textureDimensions(output);if(any(id.xy>=dim)||id.z>=6u){return;}
 let n=direction(id.z,2.0*(vec2f(id.xy)+0.5)/vec2f(dim)-1.0);
 var c=vec3f(0.0);var weight=0.0;
 if(roughness.x==0.0){c=videoRadiance(n);weight=1.0;}else{
  var t:vec3f;if(abs(n.y)>=0.99){t=normalize(vec3f(0,-n.z,n.y));}else{t=normalize(vec3f(n.z,0,-n.x));}
  let b=cross(n,t);let a=pow(roughness.x,4.0);
  for(var i=0u;i<64u;i++){
   let p=6.28318530718*(f32(i)+0.5)/64.0;let q=f32(reverseBits(i))*2.3283064365386963e-10;
   let z=sqrt((1.0-q)/(1.0+(a-1.0)*q));let r=sqrt(max(0.0,1.0-z*z));let w=2.0*z*z-1.0;
   if(w>0.0){c+=videoRadiance(normalize(n*w+t*(2.0*z*r*cos(p))+b*(2.0*z*r*sin(p))))*w;weight+=w;}
  }
 }
 textureStore(output,vec2i(id.xy),i32(id.z),vec4f(c/max(weight,0.00001),1.0));
}
var<workgroup> shScratch:array<vec3f,64>;
@compute @workgroup_size(64) fn diffuse(@builtin(workgroup_id) group:vec3u,@builtin(local_invocation_index) lane:u32){
 let j=group.x;var c=vec3f(0.0);
 for(var i=lane;i<2048u;i+=64u){
  let y=1.0-2.0*(f32(i)+0.5)/2048.0;let phi=f32(i)*2.399963229728653;let r=sqrt(max(0.0,1.0-y*y));let x=r*cos(phi);let z=r*sin(phi);
  let basis=array<f32,9>(0.2820947918,0.4886025119*y,0.4886025119*z,0.4886025119*x,1.092548431*x*y,1.092548431*y*z,0.3153915653*(3.0*z*z-1.0),1.092548431*x*z,0.5462742153*(x*x-y*y));
  c+=videoRadiance(vec3f(x,y,z))*basis[j];
 }
 shScratch[lane]=c;workgroupBarrier();
 for(var stride=32u;stride>0u;stride/=2u){if(lane<stride){shScratch[lane]+=shScratch[lane+stride];}workgroupBarrier();}
 if(lane==0u){let k=select(select(0.25,2.0/3.0,j<4u),1.0,j==0u);sh[j]=vec4f(shScratch[0]*(12.56637061436/2048.0)*k,0.0);}
}`;
export function videoOptions({size=32,updateHz=2,loop=true}={}){
 if(![32,64,128].includes(size)||!Number.isInteger(updateHz)||updateHz<1||updateHz>60||typeof loop!=='boolean')throw Error('Invalid video environment options');
 return {size,updateHz,loop};
}
export function videoCubeBytes(size){let bytes=0;for(let n=size;n;n>>=1)bytes+=n*n*6*8;return bytes;}
export async function openEnvironmentVideo(source,{signal,loop=true}={}){
 signal?.throwIfAborted();
 if(typeof document==='undefined'||typeof document.createElement!=='function')throw Error('Native video requires a browser');
 if(!(source instanceof Blob)&&!(source instanceof URL)&&typeof source!=='string')throw Error('Expected video URL or Blob');
 const video=document.createElement('video'),url=source instanceof Blob?URL.createObjectURL(source):String(source);
 let closed=false;
 const close=()=>{if(closed)return;closed=true;video.pause();video.removeAttribute('src');video.load();if(source instanceof Blob)URL.revokeObjectURL(url);};
 video.muted=true;video.defaultMuted=true;video.playsInline=true;video.loop=loop;video.preload='auto';video.crossOrigin='anonymous';
 try{
  await new Promise((resolve,reject)=>{
   const cleanup=()=>{clearTimeout(timer);video.removeEventListener('loadeddata',ready);video.removeEventListener('error',fail);signal?.removeEventListener('abort',abort);};
   const ready=()=>{cleanup();resolve();},fail=()=>{cleanup();reject(Error('Video decode failed: '+(video.error?.message??'unsupported media')));},abort=()=>{cleanup();reject(signal.reason??Error('Video cancelled'));};
   const timer=setTimeout(()=>{cleanup();reject(Error('Video first frame timeout'));},15000);
   video.addEventListener('loadeddata',ready,{once:true});video.addEventListener('error',fail,{once:true});signal?.addEventListener('abort',abort,{once:true});video.src=url;
  });
  signal?.throwIfAborted();if(!video.videoHeight||video.videoWidth!==2*video.videoHeight)throw Error('Video panorama must be 2:1');
  return {video,close};
 }catch(error){close();throw error;}
}

// Only the dynamic producer differs from the static CPU baker. The renderer
// consumes the same cube-array + SH uniform. Queue ordering permits in-place
// writes before rendering, without a second cube or per-frame fences.
export class VideoIBL {
 constructor(env,media,options){this.env=env;this.media=media;this.options=options;this.lastTime=-Infinity;this.lastFrame=null;this.updates=0;this.status='ready';this.sampler=env.device.createSampler({magFilter:'linear',minFilter:'linear'});this.playRequested=false;
  const v=media.video;this.frameRevision=0;this.onSeek=()=>{this.frameRevision++;};v.addEventListener('seeked',this.onSeek);
  if(typeof v.requestVideoFrameCallback==='function'){const onFrame=()=>{if(this.status==='closed')return;this.frameRevision++;this.frameCallback=v.requestVideoFrameCallback(onFrame);};this.frameCallback=v.requestVideoFrameCallback(onFrame);}
 }
 async init(){const r=this.env.r,d=this.env.device;
  r.videoFilterTask??=(async()=>{const module=await r.compileModule(filterWGSL,'Dynamic environment SH/GGX');const [ggx,diffuse]=await Promise.all([d.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'ggx'}}),d.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'diffuse'}})]);return {ggx,diffuse};})().catch(error=>{r.videoFilterTask=null;throw error;});
  Object.assign(this,await r.videoFilterTask);
 }
 ensureFilter(){
  if(this.ggx||this.filterPending||this.filterError||this.status==='closed')return;
  this.filterPending=this.init().catch(error=>{this.filterError=String(error.message??error);this.error=this.filterError;this.status='error';console.error('Video IBL pipeline failed',error);}).finally(()=>{this.filterPending=null;});
 }
 allocate(size){
  const e=this.env,r=e.resources,d=e.device,bytes=videoCubeBytes(size),levels=Math.log2(size)+1;
  if(r.bytes+bytes+144+levels*16+(e.r.resourcePolicy?.pendingLODBytes??0)>(e.r.resourcePolicy?.plan.trackedTarget??Infinity))throw Error('Video IBL exceeds tracked GPU budget');
  const next={};let sh;const params=[];
  try{
   next.texture=r.texture('environment video cube',{size:[size,size,6],format:'rgba16float',mipLevelCount:levels,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.STORAGE_BINDING},bytes);
   next.view=next.texture.createView({dimension:'cube-array'});
   sh=r.buffer('environment video SH',144,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC);
   for(let mip=0;mip<levels;mip++)params.push(r.buffer('environment video roughness',16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST,new Float32Array([mip/(levels-1),0,0,0])));
   const views=params.map((_,mip)=>next.texture.createView({dimension:'2d-array',baseMipLevel:mip,mipLevelCount:1}));
   this.releaseScratch();Object.assign(this,{sh,params,views,size,lastFrame:null,lastTime:-Infinity});
   e.publishCube({...next,bytes,cubeFormat:'rgba16float',levels,residentSize:size,residentReloadable:true,probeLayers:e.probes.map(()=>0)});
  }catch(error){for(const resource of [next.texture,sh,...params])if(resource)r.releaseAfterQueue(resource,console.error);throw error;}
 }
 releaseScratch(){const r=this.env.resources;for(const resource of [this.sh,...(this.params??[])])if(resource)r.releaseAfterQueue(resource,console.error);this.sh=null;this.params=null;this.views=null;this.size=0;this.diffuseGroup=null;this.diffuseLive=null;}
 pause(){this.media.video.pause();this.playRequested=false;}
 close(){if(this.status==='closed')return;this.status='closed';const v=this.media.video;if(this.frameCallback!==undefined)v.cancelVideoFrameCallback?.(this.frameCallback);v.removeEventListener('seeked',this.onSeek);this.releaseFrame();this.media.close();this.releaseScratch();this.external=null;this.diffuseGroup=null;this.diffuseLive=null;}
 copySH(encoder){if(this.sh&&this.lastFrame!==null)for(let j=0;j<9;j++)encoder.copyBufferToBuffer(this.sh,j*16,this.env.uniform,j*16,12);}
 releaseFrame(){this.heldFrame?.close();this.heldFrame=null;this.heldExternal=null;this.skyBindGroup=null;this.heldRevision=null;this.heldTime=-Infinity;}
 prepare(encoder,time,{lighting=this.env.enabled,sky=this.env.skyVisible,frameRate=0}={}){
  const e=this.env,v=this.media.video,d=e.device;this.external=null;
  if(this.status==='closed')return;
  if(v.error){this.status='error';this.error=v.error.message??'Video decode failed';if(lighting)this.copySH(encoder);return;}
  const hold=sky&&typeof VideoFrame!=='undefined';
  if(!hold)this.releaseFrame();
  if(!lighting&&!sky){this.pause();return;}
  if(!this.playRequested){this.playRequested=true;void v.play().catch(error=>{if(this.status!=='closed'&&this.playRequested){this.status='error';this.error=String(error.message??error);console.error('Environment video playback failed',error);}});}
  if(v.seeking||v.readyState<2){if(!this.error)this.status='buffering';if(sky&&this.heldFrame)this.external=this.heldExternal;if(lighting)this.copySH(encoder);return;}
  if(v.videoWidth!==2*v.videoHeight){this.status='error';this.error='Video dimensions changed';this.pause();if(lighting)this.copySH(encoder);return;}
  const frame=this.frameCallback===undefined?v.currentTime:this.frameRevision+(v.getVideoPlaybackQuality?.().totalVideoFrames??0);
  const due=lighting&&!!this.sh&&(this.lastFrame===null||frame!==this.lastFrame&&(time<this.lastTime||time-this.lastTime>=1/this.options.updateHz));
  // The held background frame never throttles the independent IBL clock.
  // Native playback may still decode all source frames.
  let live;
  if(due||sky&&!hold&&!frameRate)live=d.importExternalTexture({source:v,colorSpace:'srgb'});
  if(sky){
   if(!hold&&!frameRate){this.external=live;if(this.lastSkyRevision!==frame){this.skyUpdates=(this.skyUpdates??0)+1;this.lastSkyRevision=frame;}}
   else if(!hold){this.status='error';this.error='Capped video requires VideoFrame';}
   else{
    if(!this.heldFrame||frame!==this.heldRevision&&(time<this.heldTime||(!frameRate||time-this.heldTime>=1/frameRate))){
     let next;try{next=new VideoFrame(v);const external=d.importExternalTexture({source:next,colorSpace:'srgb'});this.releaseFrame();this.heldFrame=next;this.heldExternal=external;next=null;this.heldRevision=frame;this.heldTime=time;this.skyUpdates=(this.skyUpdates??0)+1;}catch(error){next?.close();this.status='error';this.error='Video frame capture failed: '+String(error.message??error);}
    }
    if(this.heldFrame)this.external=this.heldExternal;
   }
  }

  if(due){
   const pass=encoder.beginComputePass({label:'Dynamic environment SH/GGX'});
   pass.setPipeline(this.ggx);
   for(let mip=0;mip<this.params.length;mip++){
    const n=this.size>>mip;pass.setBindGroup(0,makeGroup(d,this.ggx,0,[live,this.sampler,this.views[mip],buf(this.params[mip])]));pass.dispatchWorkgroups(Math.ceil(n/8),Math.ceil(n/8),6);
   }
   if(this.diffuseLive!==live||!this.diffuseGroup){
    this.diffuseGroup=d.createBindGroup({layout:this.diffuse.getBindGroupLayout(0),entries:[{binding:0,resource:live},{binding:1,resource:this.sampler},{binding:4,resource:buf(this.sh)}]});
    this.diffuseLive=live;
   }
   pass.setPipeline(this.diffuse);pass.setBindGroup(0,this.diffuseGroup);pass.dispatchWorkgroups(9);pass.end();
   this.lastFrame=frame;this.lastTime=time;this.updates++;if(!this.error)this.status='resident';
  }
  if(!this.error&&!lighting)this.status='sky-only';
  // CPU uploads weather in the unused alpha components of SH. Preserve them.
  if(lighting)this.copySH(encoder);
 }
 report(){return {status:this.status,error:this.error,width:this.media.video.videoWidth,height:this.media.video.videoHeight,updateHz:this.options.updateHz,updates:this.updates,skyUpdates:this.skyUpdates??0,heldFrames:Number(!!this.heldFrame),bytes:this.size?videoCubeBytes(this.size)+144+16*(Math.log2(this.size)+1):0,decoderBytes:null};}
}
