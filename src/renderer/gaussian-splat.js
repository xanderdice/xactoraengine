import {CAMERA_TYPE,fogWGSL} from './fog.js';
import {shadowSampling} from './shaders.js';
import {buf,makeGroup} from '../gpu/bindings.js';
import {sphereVisible,frustumPlanes,matrixScaleBound} from '../core/math.js';
import {resolveQualityPreset} from '../gpu/resource-policy.js';
import {SPLAT_WORDS,SPLAT_DISTANCE_LEVELS,SPLAT_ANTIALIAS_FLAG} from '../assets/gaussian-splat.js';
import {gaussianSplatSettings,splatModelMatrix} from './gaussian-splat-settings.js';
import {gaussianSortWGSL,splatRadixStages,encodeSplatRadix,SPLAT_RADIX_GROUP,SPLAT_RADIX_BINS} from './gaussian-radix.js';
// Native compact input, GPU covariance projection, exact global depth-key sort
// and indirect draw. All active assets share one transparent splat batch.
const RECORD_WORDS=SPLAT_WORDS+1,PROJECTED_BYTES=48,ACTOR_WORDS=24;
// Profile ceilings, not guarantees. Native buffer/device/scene budgets further
// constrain them. Large captures can retain the full source on capable GPUs.
export const SPLAT_LIMITS=Object.freeze({
 small:Object.freeze({performance:65536,balanced:131072,realistic:262144}),
 medium:Object.freeze({performance:131072,balanced:262144,realistic:524288}),
 large:Object.freeze({performance:262144,balanced:1048576,realistic:2097152})
});
const KEY_BYTES=8,HISTOGRAM_BYTES=SPLAT_RADIX_BINS*4;
const FRAME_SLOT_BYTES=RECORD_WORDS*4+PROJECTED_BYTES+2*KEY_BYTES+HISTOGRAM_BYTES/SPLAT_RADIX_GROUP;
const roundSlots=n=>Math.ceil(n/SPLAT_RADIX_GROUP)*SPLAT_RADIX_GROUP;
const floorSlots=n=>Math.max(0,Math.floor(n/SPLAT_RADIX_GROUP)*SPLAT_RADIX_GROUP);
export function splatWorkingBytes(capacity,actors,alignment){return capacity*FRAME_SLOT_BYTES+actors*ACTOR_WORDS*4+splatRadixStages.length*alignment+32;}
export function splatBudget({profile,tier,freeBytes,limits,actors=1,currentCapacity=0,actorCapacity=0}){
 const alignment=limits.minUniformBufferOffsetAlignment??256,ceiling=(SPLAT_LIMITS[tier]??SPLAT_LIMITS.medium)[profile]??SPLAT_LIMITS.medium.balanced;
 const binding=Math.min(limits.maxStorageBufferBindingSize??134217728,limits.maxBufferSize??268435456);
 if(actors*ACTOR_WORDS*4>binding)return 0;
 const deviceCap=floorSlots(Math.min(binding/PROJECTED_BYTES,binding/(RECORD_WORDS*4),(limits.maxComputeWorkgroupsPerDimension??65535)*128));
 const possible=floorSlots((freeBytes-splatWorkingBytes(0,actors,alignment))/FRAME_SLOT_BYTES);
 return Math.max(0,Math.min(ceiling,deviceCap,Math.max(possible,actorCapacity>=actors?currentCapacity:0)));
}

const shared=/* wgsl */`
${CAMERA_TYPE}
struct Actor { model:mat4x4f, wind:vec4f, options:vec4f }
struct Projected { clip:vec4f, axes:vec4f, color:vec4f }
struct Key { depth:u32, index:u32 }
struct DrawArgs { vertices:u32, instances:atomic<u32>, firstVertex:u32, firstInstance:u32 }
struct Params { count:u32, capacity:u32, width:f32, height:f32 }
@group(0) @binding(0) var<uniform> camera:Camera;
@group(0) @binding(1) var<storage,read> packed:array<u32>;
@group(0) @binding(2) var<storage,read> actors:array<Actor>;
fn signed16(x:u32)->f32{return f32(bitcast<i32>(x<<16u)>>16);}
fn rotate(q:vec4f,v:vec3f)->vec3f{return v+2.0*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
fn worldCenter(j:u32,a:Actor)->vec3f{
 let p=vec3f(bitcast<f32>(packed[j]),bitcast<f32>(packed[j+1u]),bitcast<f32>(packed[j+2u]));
 let weight=f32(packed[j+4u]>>16u)/65535.0;
 let pos=(a.model*vec4f(p,1.0)).xyz;
 return pos+a.wind.xyz*weight*(0.65+0.35*sin(dot(pos,vec3f(0.83,0.21,0.57))+a.wind.w));
}
fn axes(j:u32,a:Actor)->mat3x3f{
 let q=normalize(unpack4x8snorm(packed[j+5u]));
 let s=exp(vec3f(signed16(packed[j+3u]),signed16(packed[j+3u]>>16u),signed16(packed[j+4u]))/1024.0);
 return mat3x3f((a.model*vec4f(rotate(q,vec3f(s.x,0,0)),0)).xyz,(a.model*vec4f(rotate(q,vec3f(0,s.y,0)),0)).xyz,(a.model*vec4f(rotate(q,vec3f(0,0,s.z)),0)).xyz);
}
// Jacobian is evaluated only where the Gaussian's 3-sigma depth support
// stays in front of the eye. Perspective linearization is invalid otherwise.
struct Projection { covariance:vec3f, determinant:f32, valid:bool }
fn screenCovariance(vp:mat4x4f,clip:vec4f,basis:mat3x3f,pixelScale:vec2f)->Projection{
 let x=vp*vec4f(basis[0],0);let y=vp*vec4f(basis[1],0);let z=vp*vec4f(basis[2],0);
 let depthVariance=dot(vec3f(x.w,y.w,z.w),vec3f(x.w,y.w,z.w));
 if(clip.w<=0.00001||clip.w*clip.w<=9.0*depthVariance){return Projection(vec3f(0),0.0,false);}
 let inv=1.0/clip.w;let ndc=clip.xy*inv;
 let dx=vec3f(x.x-ndc.x*x.w,y.x-ndc.x*y.w,z.x-ndc.x*z.w)*(inv*pixelScale.x);
 let dy=vec3f(x.y-ndc.y*x.w,y.y-ndc.y*y.w,z.y-ndc.y*z.w)*(inv*pixelScale.y);
 // Reject non-finite/unrepresentably large derivatives before squaring.
 if(!(all(abs(dx)<vec3f(1e8))&&all(abs(dy)<vec3f(1e8)))){return Projection(vec3f(0),0.0,false);}
 let area=cross(dx,dy);
 return Projection(vec3f(dot(dx,dx),dot(dx,dy),dot(dy,dy)),dot(area,area),true);
}
// Stable minor eigenvalue from determinant, not the cancellation-prone
// subtraction of two almost equal eigenvalues for thin, rotated splats.
fn ellipse(c:vec3f,det:f32)->vec4f{
 let mid=(c.x+c.z)*0.5;let spread=length(vec2f((c.x-c.z)*0.5,c.y));
 let major=max(mid+spread,1e-16);let minor=max(det/major,1e-16);
 var direction=vec2f(1,0);if(abs(c.y)>1e-16){let v=select(vec2f(c.y,major-c.x),vec2f(major-c.z,c.y),c.x>=c.z);direction=normalize(v);}else if(c.z>c.x){direction=vec2f(0,1);}
 return vec4f(direction*sqrt(major)*3.0,vec2f(-direction.y,direction.x)*sqrt(minor)*3.0);
}
`;
export const gaussianProjectWGSL=shared+shadowSampling.replaceAll('@group(2)','@group(1)')+fogWGSL+/* wgsl */`
@group(0) @binding(3) var<storage,read_write> projected:array<Projected>;
@group(0) @binding(4) var<storage,read_write> keys:array<Key>;
@group(0) @binding(5) var<storage,read_write> args:DrawArgs;
@group(0) @binding(6) var<uniform> params:Params;
@compute @workgroup_size(128) fn project(@builtin(global_invocation_id) gid:vec3u){
 let i=gid.x;if(i>=params.capacity){return;}keys[i]=Key(0xffffffffu,i);if(i>=params.count){return;}
 let j=i*9u;let a=actors[packed[j+8u]];let color=unpack4x8unorm(packed[j+6u]);if(color.a<0.004){return;}
 let p=worldCenter(j,a);let clip=camera.vp*vec4f(p,1.0);if(clip.w<=0.00001||clip.z<0.0||clip.z>clip.w){return;}
 let basis=axes(j,a);let pixelScale=vec2f(params.width,params.height)*0.5;
 let projection=screenCovariance(camera.vp,clip,basis,pixelScale);if(!projection.valid){return;}
 var cov=projection.covariance;let det=projection.determinant;
 let antialiased=(packed[j+7u]&${SPLAT_ANTIALIAS_FLAG}u)!=0u;
 let dilation=select(0.3,0.1,antialiased);
 let filteredDet=det+dilation*(cov.x+cov.z)+dilation*dilation;
 cov.x+=dilation;cov.z+=dilation;
 var opacity=color.a;if(antialiased){opacity*=sqrt(det/max(filteredDet,1e-30));}if(opacity<0.004){return;}
 // Cull by integrated screen contribution only for lower presets.
 if(a.options.w>0.0&&opacity*sqrt(filteredDet)*6.2831853<a.options.w){return;}
 let pixelShape=ellipse(cov,filteredDet);let shape=pixelShape/vec4f(pixelScale,pixelScale);
 let extent=abs(shape.xy)+abs(shape.zw);
 if(any(abs(clip.xy/clip.w)-extent>vec2f(1.0))){return;}
 var rgb=pow(color.rgb,vec3f(2.2));
 if(a.options.x>0.5||a.options.y>0.5){
  let src=unpack4x8snorm(packed[j+7u]);var n:vec3f;
  if((packed[j+7u]&0x7f000000u)!=0u){let m=a.model;n=cross(m[1].xyz,m[2].xyz)*src.x+cross(m[2].xyz,m[0].xyz)*src.y+cross(m[0].xyz,m[1].xyz)*src.z;}else{
   let lens=vec3f(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
   n=cross(basis[1],basis[2]);if(lens.y<lens.x&&lens.y<=lens.z){n=cross(basis[2],basis[0]);}else if(lens.z<lens.x&&lens.z<lens.y){n=cross(basis[0],basis[1]);}
  }
  n=n*inverseSqrt(max(dot(n,n),1e-30));if(dot(n,camera.eye.xyz-p)<0.0){n=-n;}
  let l=-camera.sun.xyz;var shade=1.0;if(a.options.y>0.5){shade=sunShadowFactor(camera.options.z,p,n,l);}
  if(a.options.x>0.5){rgb*=camera.ambient.rgb+camera.sunColor.rgb*camera.sun.w*max(0.0,dot(n,l))*shade;}else{rgb*=shade;}
 }
 rgb=mix(rgb,camera.fog.rgb,fogAmount(distance(camera.eye.xyz,p),clip.w,camera.fog,camera.fogParams));
 projected[i]=Projected(clip,shape,vec4f(rgb,opacity));keys[i]=Key(~bitcast<u32>(clip.w),i);atomicAdd(&args.instances,1u);
}`;
export const gaussianDrawWGSL=/* wgsl */`
struct Projected { clip:vec4f, axes:vec4f, color:vec4f }
struct Key { depth:u32,index:u32 }
@group(0) @binding(0) var<storage,read> projected:array<Projected>;
@group(0) @binding(1) var<storage,read> keys:array<Key>;
struct Out { @builtin(position) clip:vec4f,@location(0) uv:vec2f,@location(1) color:vec4f }
@vertex fn vs(@builtin(vertex_index) v:u32,@builtin(instance_index) i:u32)->Out{
 let a=projected[keys[i].index];let corners=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(-1,1),vec2f(-1,1),vec2f(1,-1),vec2f(1,1));let uv=corners[v];
 let offset=a.axes.xy*uv.x+a.axes.zw*uv.y;return Out(a.clip+vec4f(offset*a.clip.w,0,0),uv,a.color);
}
@fragment fn fs(v:Out)->@location(0) vec4f{
 let r=dot(v.uv,v.uv);if(r>1.0){discard;}let alpha=min(0.995,v.color.a*exp(-4.5*r));if(alpha<0.004){discard;}return vec4f(v.color.rgb*alpha,alpha);
}`;
export const gaussianShadowWGSL=shared+/* wgsl */`
struct ShadowOut { @builtin(position) clip:vec4f,@location(0) uv:vec2f,@location(1) opacity:f32 }
@vertex fn vs(@builtin(vertex_index) v:u32,@builtin(instance_index) i:u32)->ShadowOut{
 let j=i*9u;let a=actors[packed[j+8u]];let alpha=unpack4x8unorm(packed[j+6u]).a;
 if(a.options.z<0.5||alpha<0.35){return ShadowOut(vec4f(2,2,2,1),vec2f(0),0.0);}
 let p=worldCenter(j,a);let clip=camera.vp*vec4f(p,1);if(clip.w<=0.00001){return ShadowOut(vec4f(2,2,2,1),vec2f(0),0.0);}
 let projection=screenCovariance(camera.vp,clip,axes(j,a),vec2f(1));if(!projection.valid){return ShadowOut(vec4f(2,2,2,1),vec2f(0),0.0);}let shape=ellipse(projection.covariance,projection.determinant);let corners=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(-1,1),vec2f(-1,1),vec2f(1,-1),vec2f(1,1));let uv=corners[v];
 return ShadowOut(clip+vec4f((shape.xy*uv.x+shape.zw*uv.y)*clip.w,0,0),uv,alpha);
}
@fragment fn fs(v:ShadowOut){if(v.opacity*exp(-4.5*dot(v.uv,v.uv))<0.35){discard;}}
`;
export function selectSplatPages(pages,m,eye,planes,pixelScale,profile,lod,windResponse=0){
 const scale=matrixScaleBound(m);const targetSpacing=profile==='performance'?1.1:profile==='realistic'?.45:.7,out=[];
 for(const page of pages){const [x,y,z]=page.center,center=[m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]],radius=page.radius*scale+windResponse;
  if(planes&&!sphereVisible(planes,center,radius+1e-4*(1+radius)))continue;
  const distance=Math.hypot(center[0]-eye[0],center[1]-eye[1],center[2]-eye[2]);const lodRadius=Math.max(page.extent*.5,1e-5)*scale+windResponse,pixels=lodRadius*pixelScale/Math.max(distance-lodRadius,.01);
  const n=page.count??page.levels[0].length/SPLAT_WORDS;
  const spacing=pixels/Math.sqrt(n);
  const level=lod?Math.min(SPLAT_DISTANCE_LEVELS-1,page.levels.length-1,Math.max(0,Math.floor(2*Math.log2(targetSpacing/Math.max(spacing,.001))))):0;
  out.push({page,level,distance,center,pixels});
 }return out;
}
// Preserve visible spatial coverage before refining nearby pages. Distance LOD
// is unchanged when affordable. Additional coarse levels are only used under
// count pressure. Off-camera shadow-only pages use the remaining budget.
export function planSplatPages(pages,limit){
 const selected=[];let count=0;
 const cost=(p,l)=>p.page.levels[l].length/SPLAT_WORDS;
 for(const shadowOnly of [false,true]){
  const group=pages.filter(p=>!!p.shadowOnly===shadowOnly);
  let desired=0;for(const p of group)desired+=cost(p,p.level);
  if(desired<=limit-count){for(const p of group)selected.push({...p,chosenLevel:p.level});count+=desired;continue;}
  const start=selected.length;
  for(const p of group){const level=p.lod===false?p.level:p.page.levels.length-1,n=cost(p,level);if(n>limit-count)continue;selected.push({...p,chosenLevel:level});count+=n;}
  // Refine one step per page in near-first order; each step is bounded and
  // can never evict a previously admitted region.
  let refined=true;while(refined&&count<limit){refined=false;for(let i=start;i<selected.length;i++){const p=selected[i],l=p.chosenLevel;if(l<=p.level)continue;const delta=cost(p,l-1)-cost(p,l);if(delta>limit-count)continue;p.chosenLevel--;count+=delta;refined=true;}}
 }
 return selected;
}
export function splatAssetBounds(pages){
 const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];
 for(const p of pages)for(let k=0;k<3;k++){low[k]=Math.min(low[k],p.center[k]-p.radius);high[k]=Math.max(high[k],p.center[k]+p.radius);}
 return {low,high};
}
// Framing is an editor convenience, not a visibility bound. Ignore isolated
// outlier pages when zooming to a large dense capture; never discard their data.
export function splatFramingBounds(pages){
 const bounds=splatAssetBounds(pages);if(pages.length<64)return bounds;
 const weight=p=>p.count??p.levels[0].length/SPLAT_WORDS,total=pages.reduce((n,p)=>n+weight(p),0),low=[],high=[];
 for(let k=0;k<3;k++){
  const ordered=[...pages].sort((a,b)=>a.center[k]-b.center[k]);let n=0;
  for(const p of ordered){n+=weight(p);if(n>=total*.02){low[k]=p.center[k];break;}}
  n=0;for(let i=ordered.length-1;i>=0;i--){const p=ordered[i];n+=weight(p);if(n>=total*.02){high[k]=p.center[k];break;}}
  const padding=Math.max(.05,(high[k]-low[k])*.1);low[k]-=padding;high[k]+=padding;
 }
 return {low,high};
}
export class GaussianSplatRenderer{
 constructor(r){this.r=r;this.imports=new Map();this.splatMatrices=new WeakMap();this.assets=new Map();this.stats={splatDraws:0,splatDispatches:0};this.count=0;this.selection=[];this.resident=new Map();this.pending=new Map();this.wanted=new Set();this.streamErrors=new Map();}
 get sourceBytes(){let n=0;for(const a of this.assets.values())n+=a.bytes;for(const x of this.resident.values())n+=x.data.byteLength;return n;}
 get cpuBytes(){return (this.actorData?.byteLength??0)+(this.inputData?.byteLength??0);}
 async init(){if(this.pipeline)return;if(this.initializing)return this.initializing;const r=this.r,d=r.device;
  this.initializing=(async()=>{const module=async(code,label)=>{const m=d.createShaderModule({code,label});const info=await m.getCompilationInfo();const errors=info.messages.filter(x=>x.type==='error');if(errors.length)throw Error(label+': '+errors.map(x=>x.message).join('; '));return m;};
   const [proj,sort,draw,shadow]=await Promise.all([module(gaussianProjectWGSL,'Gaussian projection'),module(gaussianSortWGSL,'Gaussian sort'),module(gaussianDrawWGSL,'Gaussian draw'),module(gaussianShadowWGSL,'Gaussian shadow')]);
   const sortLayout=d.createBindGroupLayout({entries:[
    {binding:0,visibility:GPUShaderStage.COMPUTE,buffer:{type:'read-only-storage'}},
    {binding:1,visibility:GPUShaderStage.COMPUTE,buffer:{type:'storage'}},
    {binding:2,visibility:GPUShaderStage.COMPUTE,buffer:{type:'storage'}},
    {binding:3,visibility:GPUShaderStage.COMPUTE,buffer:{type:'uniform',hasDynamicOffset:true,minBindingSize:16}}
   ]});const layout=d.createPipelineLayout({bindGroupLayouts:[sortLayout]});
   const compute=entryPoint=>d.createComputePipelineAsync({layout,compute:{module:sort,entryPoint}});
   const [project,countDigits,scanDigits,scatterDigits,pipeline,shadowPipeline]=await Promise.all([d.createComputePipelineAsync({layout:'auto',compute:{module:proj,entryPoint:'project'}}),compute('countDigits'),compute('scanDigits'),compute('scatterDigits'),d.createRenderPipelineAsync({layout:'auto',vertex:{module:draw,entryPoint:'vs'},fragment:{module:draw,entryPoint:'fs',targets:[{format:'rgba16float',blend:{color:{srcFactor:'one',dstFactor:'one-minus-src-alpha',operation:'add'},alpha:{srcFactor:'zero',dstFactor:'one',operation:'add'}}}]},primitive:{topology:'triangle-list',cullMode:'none'},depthStencil:{format:'depth32float',depthWriteEnabled:false,depthCompare:'less'}}),d.createRenderPipelineAsync({layout:'auto',vertex:{module:shadow,entryPoint:'vs'},fragment:{module:shadow,entryPoint:'fs',targets:[]},primitive:{topology:'triangle-list',cullMode:'none'},depthStencil:{format:'depth32float',depthWriteEnabled:true,depthCompare:'less'}})]);
   if(r.disposed)throw Error('Gaussian renderer disposed');Object.assign(this,{project,countDigits,scanDigits,scatterDigits,pipeline,shadowPipeline,sortLayout});
  })();try{await this.initializing;}finally{this.initializing=null;}
 }
 abortImports(reason){for(const work of this.imports.values())work.abort(reason);}
 async register(id,asset,signal){
  if(asset.kind!=='gaussianSplat')throw Error('Invalid Gaussian asset');
  await this.init();
  signal?.throwIfAborted();
  if(this.r.disposed)throw Error('Gaussian renderer disposed');
  if(this.assets.has(id))throw Error('Duplicate Gaussian asset');
  // Another import may have committed while this one was decoding.
  if(asset.bytes>this.r.resourcePolicy.streamingSourceBudget(this.sourceBytes))throw Error('Gaussian asset exceeds source budget');
  asset.bounds=splatAssetBounds(asset.pages);
  asset.framingBounds=splatFramingBounds(asset.pages);
  this.assets.set(id,asset);
  return asset;
 }
 unregister(id){
  const asset=this.assets.get(id);
  if(!asset)return;
  asset.close?.();
  this.assets.delete(id);
  this.streamErrors.delete(asset);
  for(const [level,owner] of this.pending)if(owner===asset){this.pending.delete(level);this.wanted.delete(level);}
  for(const [level,entry] of this.resident)if(entry.asset===asset)this.resident.delete(level);
  this.selection=[];
  if(!this.assets.size)this.release();
 }
 async requestPage(asset,page,descriptor){
  this.pending.set(descriptor,asset);
  try{
   const data=await asset.readPage(page,descriptor);
   if(!this.wanted.has(descriptor)||!this.pending.has(descriptor))return;
   const available=this.r.resourcePolicy?.streamingSourceBudget(this.sourceBytes)??Infinity;
   if(data.byteLength>available)throw Error('Gaussian page exceeds remaining source budget');
   this.resident.set(descriptor,{asset,data});
  }catch(error){
   if(this.pending.has(descriptor))this.streamErrors.set(asset,error);
  }finally{
   this.pending.delete(descriptor);
  }
 }
 pageData(asset,page,level){
  const descriptor=page.levels[level];
  if(!asset.readPage)return descriptor;
  this.wanted.add(descriptor);
  const current=this.resident.get(descriptor);
  if(current)return current.data;
  if(this.streamErrors.has(asset))throw this.streamErrors.get(asset);
  if(!this.pending.has(descriptor)&&this.pending.size<2)void this.requestPage(asset,page,descriptor);
  // Keep the last resident LOD while the requested page is loading.
  for(const alternative of page.levels){
   const old=this.resident.get(alternative);
   if(old){this.wanted.add(alternative);return old.data;}
  }
  return null;
 }
 retire(b){if(b)this.r.resources.releaseAfterQueue(b,console.error);}
 release(){for(const b of Object.values(this.buffers??{}))this.retire(b);this.buffers=null;this.actorData=null;this.inputData=null;this.capacity=0;this.actorCapacity=0;this.sortCount=0;this.selection=[];this.count=0;this.projectGroup=null;this.sortGroups=null;this.drawGroup=null;this.shadowGroup=null;this.shadowView=null;this.shadowGroups=new Map();}
 allocate(capacity,actors){const r=this.r,d=r.device,u=GPUBufferUsage;
  if(this.capacity>=capacity&&this.actorCapacity>=actors)return false;
  const alignment=d.limits.minUniformBufferOffsetAlignment??256,bytes=splatWorkingBytes(capacity,actors,alignment);
  // Old buffers still count until their GPU fence; admission includes them.
  if(r.resources.bytes+r.resourcePolicy.pendingLODBytes+bytes>r.resourcePolicy.plan.trackedTarget)throw Error('Gaussian GPU working set exceeds resource budget');
  this.release();const b={};
  try{const make=(name,size,usage,data)=>b[name]=r.resources.buffer('Gaussian '+name,size,usage,data);
   make('input',capacity*RECORD_WORDS*4,u.STORAGE|u.COPY_DST);make('actors',actors*ACTOR_WORDS*4,u.STORAGE|u.COPY_DST);make('projected',capacity*PROJECTED_BYTES,u.STORAGE);
   make('keys',capacity*KEY_BYTES,u.STORAGE|u.COPY_SRC);make('scratchKeys',capacity*KEY_BYTES,u.STORAGE);make('histogram',capacity/SPLAT_RADIX_GROUP*HISTOGRAM_BYTES,u.STORAGE);
   make('args',16,u.STORAGE|u.INDIRECT|u.COPY_DST|u.COPY_SRC,new Uint32Array([6,0,0,0]));make('params',16,u.UNIFORM|u.COPY_DST);make('sort',splatRadixStages.length*alignment,u.UNIFORM|u.COPY_DST);
   this.projectGroup=makeGroup(d,this.project,0,[buf(r.cameraBuffer),buf(b.input),buf(b.actors),buf(b.projected),buf(b.keys),buf(b.args),buf(b.params)]);
   const group=(src,dst)=>d.createBindGroup({layout:this.sortLayout,entries:[{binding:0,resource:buf(src)},{binding:1,resource:buf(dst)},{binding:2,resource:buf(b.histogram)},{binding:3,resource:{buffer:b.sort,size:16}}]});
   this.sortGroups=[group(b.keys,b.scratchKeys),group(b.scratchKeys,b.keys)];this.drawGroup=makeGroup(d,this.pipeline,0,[buf(b.projected),buf(b.keys)]);
  }catch(error){for(const x of Object.values(b))r.resources.release(x);throw error;}
  Object.assign(this,{buffers:b,capacity,actorCapacity:actors,alignment});this.actorData=new Float32Array(actors*ACTOR_WORDS);
  // writeBuffer copies synchronously; keep only bounded reusable staging.
  this.inputData=new Uint32Array(Math.min(capacity,16384)*RECORD_WORDS);return true;
 }
 uploadSelection(selected,count){
  const q=this.r.device.queue,input=this.inputData;let used=0,written=0;
  const flush=()=>{if(!used)return;q.writeBuffer(this.buffers.input,written*4,input,0,used);written+=used;used=0;};
  for(const {data,index} of selected)for(let j=0;j<data.length;j+=SPLAT_WORDS){
   for(let k=0;k<SPLAT_WORDS;k++)input[used+k]=data[j+k];input[used+SPLAT_WORDS]=index;used+=RECORD_WORDS;
   if(used===input.length)flush();
  }
  flush();if(written!==count*RECORD_WORDS)throw Error('Gaussian upload length mismatch');
 }
 prepare(time){const r=this.r,s=this.stats;Object.assign(s,{splatAssets:this.assets.size,splatRegistered:0,splatCandidates:0,splatAdmitted:0,splatPages:0,splatVisiblePages:0,splatPlannedPages:0,splatBudgetCoarsened:0,splatBudgetOmittedPages:0,splatDraws:0,splatShadowDraws:0,splatDispatches:0,splatUploadBytes:0,splatSourceBytes:this.sourceBytes,splatCPUBytes:0,splatStreamPending:0,splatStreamResidentPages:0,splatBudget:0,splatGPUCapacity:0,splatSortRecords:0});this.count=0;
  if(!this.pipeline||!this.assets.size){this.invalidateShadow(null);return;}this.wanted.clear();
  const profile=resolveQualityPreset('global',r.resourcePolicy),actors=[],pages=[],eye=r.cameraF.subarray(16,19),planes=r.culling?r.cameraF.subarray(20,44):null,pixelScale=r.height*Math.abs(r.proj[5]);
  for(const c of r.world.query('gaussianSplat')){const settings=gaussianSplatSettings(c);if(!settings.asset)continue;const asset=this.assets.get(settings.asset);if(!asset)throw Error('Unloaded Gaussian asset '+settings.asset);const world=c.actant.transform.update(),m=splatModelMatrix(world,settings.sourceAxes,this.splatMatrices.get(c));
   if(m!==world&&!this.splatMatrices.has(c))this.splatMatrices.set(c,m);
   const index=actors.length,quality=settings.qualityPreset==='global'?profile:settings.qualityPreset;
   actors.push({c,m,settings,quality});s.splatRegistered+=asset.count;
   const visible=selectSplatPages(asset.pages,m,eye,planes,pixelScale,quality,settings.lod,settings.windResponse);
   for(const item of visible)pages.push({...item,index,asset,lod:settings.lod});
   if(settings.castShadows&&r.shadows.pending.length){const included=new Set(visible.map(x=>x.page));for(const view of r.shadows.pending){for(const item of selectSplatPages(asset.pages,m,eye,frustumPlanes(view.vp),pixelScale,quality,true,settings.windResponse)){if(included.has(item.page))continue;included.add(item.page);pages.push({...item,index,asset,level:Math.min(SPLAT_DISTANCE_LEVELS-1,item.page.levels.length-1),lod:true,shadowOnly:true});}}}
  }
  // Near-first refinement. Canonical upload ordering
  // below is independent of camera motion and depth-sort order.
  pages.sort((a,b)=>Number(!!a.shadowOnly)-Number(!!b.shadowOnly)||a.distance-b.distance||a.index-b.index);
  for(const item of pages)s.splatCandidates+=item.page.levels[item.level].length/SPLAT_WORDS;
  const policy=r.resourcePolicy,limit=splatBudget({profile,tier:policy.plan.tier,freeBytes:policy.plan.trackedTarget-r.resources.bytes-policy.pendingLODBytes,limits:r.device.limits,actors:Math.max(1,actors.length),currentCapacity:this.capacity,actorCapacity:this.actorCapacity});
  s.splatBudget=limit;
  const planned=planSplatPages(pages,limit);s.splatVisiblePages=pages.filter(p=>!p.shadowOnly).length;s.splatPlannedPages=planned.filter(p=>!p.shadowOnly).length;s.splatBudgetOmittedPages=s.splatVisiblePages-s.splatPlannedPages;s.splatBudgetCoarsened=planned.filter(p=>!p.shadowOnly&&p.chosenLevel>p.level).length;
  let slack=limit-planned.reduce((n,item)=>n+item.page.levels[item.chosenLevel].length/SPLAT_WORDS,0);
  const selected=[];let count=0;for(const item of planned){const data=this.pageData(item.asset,item.page,item.chosenLevel),desired=item.page.levels[item.chosenLevel].length/SPLAT_WORDS;
   if(data&&data.length/SPLAT_WORDS<=desired+slack){selected.push({data,index:item.index,first:item.page.first??0});count+=data.length/SPLAT_WORDS;slack+=desired-data.length/SPLAT_WORDS;}
  }
  for(const level of this.resident.keys())if(!this.wanted.has(level))this.resident.delete(level);
  s.splatStreamPending=this.pending.size;s.splatStreamResidentPages=this.resident.size;s.splatSourceBytes=this.sourceBytes;
  if(!count){if(this.buffers)this.release();this.invalidateShadow(null);return;}
  selected.sort((a,b)=>a.index-b.index||a.first-b.first);
  const capacity=roundSlots(count),allocation=Math.min(limit,2**Math.ceil(Math.log2(capacity))),changed=this.allocate(this.capacity>=capacity&&this.actorCapacity>=actors.length?this.capacity:allocation,Math.max(1,actors.length));
  const selectionChanged=changed||selected.length!==this.selection.length||selected.some((p,i)=>p.data!==this.selection[i].data||p.index!==this.selection[i].index);
  const b=this.buffers,q=r.device.queue;
  if(selectionChanged){this.uploadSelection(selected,count);s.splatUploadBytes=count*RECORD_WORDS*4;this.selection=selected;}
  // Only an actor-sized upload each frame, not a CPU iteration over Gaussians.
  actors.forEach(({m,settings,quality},i)=>{const o=i*ACTOR_WORDS;this.actorData.set(m,o);const wind=r.environment.wind,v=settings.windResponse&&wind.frameSettings.enabled?wind.sample([m[12],m[13],m[14]]):[0,0,0],mag=Math.max(10,Math.hypot(...v));this.actorData.set([v[0]/mag*settings.windResponse,v[1]/mag*settings.windResponse,v[2]/mag*settings.windResponse,(settings.windResponse&&Math.hypot(...v)>0?time%4096:0),Number(settings.relighting),Number(settings.receiveShadows),Number(settings.castShadows),quality==='performance'?.25:quality==='balanced'?.05:0],o+16);});
  q.writeBuffer(b.actors,0,this.actorData,0,actors.length*ACTOR_WORDS);s.splatUploadBytes+=actors.length*ACTOR_WORDS*4;
  const params=new ArrayBuffer(16);new Uint32Array(params).set([count,capacity]);new Float32Array(params).set([r.width,r.height],2);q.writeBuffer(b.params,0,params);s.splatUploadBytes+=16;
  if(this.sortCount!==capacity){const stageBytes=new Uint32Array(splatRadixStages.length*this.alignment/4);splatRadixStages.forEach((shift,i)=>stageBytes.set([capacity/SPLAT_RADIX_GROUP,shift,0,0],i*this.alignment/4));q.writeBuffer(b.sort,0,stageBytes);s.splatUploadBytes+=stageBytes.byteLength;this.sortCount=capacity;}
  s.splatGPUCapacity=this.capacity;s.splatSortRecords=capacity;
  const cast=actors.some(a=>a.settings.castShadows);this.casts=cast;
  this.invalidateShadow(cast?Array.from(this.actorData.subarray(0,actors.length*ACTOR_WORDS)):null,selectionChanged);
  this.count=count;s.splatAdmitted=count;s.splatPages=selected.length;s.splatDraws=1;s.splatCPUBytes=this.cpuBytes;
 }
 invalidateShadow(key,selectionChanged=false){const before=this.shadowKey;if((before||key)&&(selectionChanged||!before||!key||before.length!==key.length||key.some((v,i)=>v!==before[i])))this.r.casterRevision++;this.shadowKey=key;this.casts=!!key;}
 drawShadow(pass,view){if(!this.count||!this.casts)return false;const b=this.buffers,r=this.r;this.shadowGroups??=new Map();for(const camera of this.shadowGroups.keys())if(!r.shadows.views.some(v=>v.camera===camera))this.shadowGroups.delete(camera);
  let group=this.shadowGroups.get(view.camera);if(!group){group=makeGroup(r.device,this.shadowPipeline,0,[buf(view.camera),buf(b.input),buf(b.actors)]);this.shadowGroups.set(view.camera,group);}pass.setPipeline(this.shadowPipeline);pass.setBindGroup(0,group);pass.draw(6,this.count);this.stats.splatShadowDraws++;return true;
 }
 encode(encoder){if(!this.count)return;const r=this.r,b=this.buffers,shadow=r.shadows;if(this.shadowView!==shadow.arrayView){this.shadowGroup=makeGroup(r.device,this.project,1,[buf(shadow.uniform),shadow.arrayView,shadow.sampler]);this.shadowView=shadow.arrayView;}
  encoder.clearBuffer(b.args,4,4);const pass=encoder.beginComputePass({label:'Gaussian projection and radix sorting'});pass.setPipeline(this.project);pass.setBindGroup(0,this.projectGroup);pass.setBindGroup(1,this.shadowGroup);pass.dispatchWorkgroups(this.sortCount/128);
  const groups=this.sortCount/SPLAT_RADIX_GROUP;
  encodeSplatRadix(pass,this,this.sortGroups,this.alignment,groups);
  pass.end();this.stats.splatDispatches=1+splatRadixStages.length*3;
 }
 draw(pass){if(!this.count)return;pass.setPipeline(this.pipeline);pass.setBindGroup(0,this.drawGroup);pass.drawIndirect(this.buffers.args,0);}
 dispose(){this.abortImports();for(const id of [...this.assets.keys()])this.unregister(id);this.release();this.resident.clear();this.wanted.clear();this.streamErrors.clear();}
}
