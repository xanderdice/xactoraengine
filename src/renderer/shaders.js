import {CELL_BITS,CELLS_PER_WORD,CELL_DEPTH,CELL_HIDDEN,BOUNDS_WORDS} from './visibility-metrics.js';
import { CAMERA_TYPE, fogWGSL } from './fog.js';
import { environmentLightingWGSL } from './environment.js';
import { clusterTypes, clusterFragment } from './clusters.js';
import { SHADOW_DATA_TYPE } from './shadows.js';
import {lodSelectionWGSL} from './lod-policy.js';
export const sceneWGSL = /* wgsl */ `
${CAMERA_TYPE}
struct Instance { model:mat4x4f, color:vec4f, bounds:vec4f, flags:vec4f }
@group(0) @binding(0) var<uniform> camera:Camera;
@group(0) @binding(1) var<storage,read> instances:array<Instance>;
`;
// Opt-in deterministic compaction: one workgroup owns a batch. Each lane
// traverses a contiguous range; disjoint prefix offsets preserve source order.
// Reuses existing visible/indirect buffers, no readback or extra dispatch.
export const orderedCompactionWGSL = /* wgsl */ `
var<workgroup> orderedCounts:array<array<u32,5>,64>;
var<workgroup> orderedTotal:array<u32,5>;
struct OrderedOffsets { before:array<u32,5>, total:array<u32,5> }
fn orderedRange(count:u32,lane:u32)->vec2u {
 let size=(count+63u)/64u;
 return vec2u(min(lane*size,count),min((lane+1u)*size,count));
}
fn orderedOffsets(lane:u32,counts:array<u32,5>,levels:u32)->OrderedOffsets {
 orderedCounts[lane]=counts;workgroupBarrier();
 if(lane==0u){
  var total:array<u32,5>;
  for(var j=0u;j<64u;j++){let n=orderedCounts[j];orderedCounts[j]=total;for(var k=0u;k<levels;k++){total[k]+=n[k];}}
  orderedTotal=total;
 }
 workgroupBarrier();return OrderedOffsets(orderedCounts[lane],orderedTotal);
}
`;
// Separate entry-point call graphs keep Hi-Z textures out of plain frustum bindings.
const orderedCull=(name,predicate,frustum=false)=>/* wgsl */ `
fn ${name}(lane:u32){
 let range=orderedRange(arrayLength(&instances),lane);var counts:array<u32,5>;
 // Cache up to 32 decisions per lane in a register. Larger ranges retain
 // the exact two-pass fallback; no scratch buffers or new dispatches.
 let cache=range.y-range.x<=32u;var mask=0u;
 for(var i=range.x;i<range.y;i++){let inst=instances[i];let inside=inFrustum(inst.bounds);${frustum?'if(inside){counts[1]+=1u;}':''}if(${predicate}){counts[0]+=1u;if(cache){mask|=1u<<(i-range.x);}}}
 let offsets=orderedOffsets(lane,counts,${frustum?'2u':'1u'});var at=offsets.before[0];
 if(cache){while(mask!=0u){let bit=firstTrailingBit(mask);visible[at]=range.x+bit;at+=1u;mask&=mask-1u;}}
 else{for(var i=range.x;i<range.y;i++){let inst=instances[i];let inside=inFrustum(inst.bounds);if(${predicate}){visible[at]=i;at+=1u;}}}
 if(lane==0u){atomicStore(&args.instanceCount,offsets.total[0]);${frustum?'if(camera.options.w!=0u){atomicStore(&args.frustumCount,offsets.total[1]);}':''}}
}
`;
export const cullingWGSL = sceneWGSL + /* wgsl */ `
struct DrawArgs { indexCount:u32, instanceCount:atomic<u32>, firstIndex:u32, baseVertex:i32, firstInstance:u32, frustumCount:atomic<u32> }
@group(0) @binding(2) var<storage,read_write> visible:array<u32>;
@group(0) @binding(3) var<storage,read_write> args:DrawArgs;
fn inFrustum(s:vec4f)->bool {
 if(camera.options.y!=0u){for(var j=0u;j<6u;j++){let p=camera.planes[j];if(dot(p.xyz,s.xyz)+p.w < -s.w){return false;}}}
 return true;
}
fn emitVisible(i:u32){let dst=atomicAdd(&args.instanceCount,1u);visible[dst]=i;}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;if(i>=arrayLength(&instances)){return;}
 // With culling disabled, preserve source order and avoid one atomic per instance.
 if(camera.options.y==0u){visible[i]=i;if(i==0u){atomicStore(&args.instanceCount,arrayLength(&instances));}return;}
 if(inFrustum(instances[i].bounds)){emitVisible(i);}
}
// The compacted prefix has N entries. The disjoint tail stores two
// bits per instance (selected depth source, proven hidden) for this cell.
fn cellFlags(i:u32)->u32 {
 let word=visible[arrayLength(&instances)+i/${CELLS_PER_WORD}u];
 let shift=(i%${CELLS_PER_WORD}u)*${CELL_BITS}u;
 return (word>>shift)&${CELL_DEPTH|CELL_HIDDEN}u;
}
fn writesOcclusionDepth(inst:Instance,i:u32)->bool {
 return inst.flags.y==1.0 || (inst.flags.y>1.0 && cellFlags(i)==${CELL_DEPTH}u);
}
@compute @workgroup_size(64) fn occluders(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;if(i>=arrayLength(&instances)){return;}
 if(writesOcclusionDepth(instances[i],i) && inFrustum(instances[i].bounds)){emitVisible(i);}
}
@group(0) @binding(4) var pyramid:texture_2d<f32>;
struct HiZParams { size:vec2u, levels:u32, bias:f32 }
@group(0) @binding(5) var<uniform> hiz:HiZParams;
fn hidden(inst:Instance)->bool {
 // Only the filter binding exposes the optional local bounds after the masks.
 let count=arrayLength(&instances);
 let offset=count+(count+${CELLS_PER_WORD-1}u)/${CELLS_PER_WORD}u;
 let rigid=arrayLength(&visible)==offset+${BOUNDS_WORDS}u;
 var localMin=vec3f(-0.5);var localMax=vec3f(0.5);
 if(rigid){
  localMin=bitcast<vec3f>(vec3u(visible[offset],visible[offset+1u],visible[offset+2u]));
  localMax=bitcast<vec3f>(vec3u(visible[offset+3u],visible[offset+4u],visible[offset+5u]));
 }
 let s=inst.bounds;
 // Near-plane intersections, invalid projections, and uncertain depth stay visible.
 var lo=vec2f(1e20);var hi=vec2f(-1e20);var nearest=1.0;
 for(var j=0u;j<8u;j++){
  let corner=vec3f(f32(j&1u),f32((j>>1u)&1u),f32((j>>2u)&1u))*2.0-1.0;
  var world=vec4f(s.xyz+corner*s.w,1.0);
  if(rigid || inst.flags.y==2.0){
   world=inst.model*vec4f(select(localMin,localMax,corner>vec3f(0.0)),1.0);
  }
  let clip=camera.vp*world;
  if(clip.w<=0.00001 || clip.z<=0.00001){return false;}
  let ndc=clip.xyz/clip.w;
  let uv=ndc.xy*vec2f(0.5,-0.5)+0.5;
  lo=min(lo,uv);hi=max(hi,uv);nearest=min(nearest,ndc.z);
 }
 if(any(hi<vec2f(0.0)) || any(lo>vec2f(1.0)) || nearest>=1.0){return false;}
 // Expand by one full-resolution pixel to keep rasterization/rounding conservative.
 let sz=vec2f(hiz.size);
 let a=max(floor(lo*sz)-1.0,vec2f(0.0));
 let b=min(ceil(hi*sz)+1.0,sz-1.0);
 if(any(a>b)){return false;}
 let extent=max(b.x-a.x+1.0,b.y-a.y+1.0);
 // Level zero covers 2x2 pixels. Use up to 3x3 cells to reduce leakage at wall edges.
 let baseShift=hiz.levels>>16u;
 let level=min((hiz.levels&65535u)-1u,u32(max(0.0,ceil(log2(max(1.0,extent)))-1.0-f32(baseShift))));
 let scale=f32(1u<<(baseShift+level));
 let firstCell=vec2i(floor(a/scale));let lastCell=vec2i(floor(b/scale));
 var farthest=0.0;
 for(var y=firstCell.y;y<=lastCell.y;y++){for(var x=firstCell.x;x<=lastCell.x;x++){
  farthest=max(farthest,textureLoad(pyramid,vec2i(x,y),i32(level)).r);
 }}
 return nearest>farthest+hiz.bias;
}
// A box cannot hide itself: its nearest bound is in front of its depth.
// Explicit occluders keep the original always-visible contract.
fn passesOcclusion(inst:Instance,i:u32)->bool {
 if(inst.flags.y==1.0 || inst.flags.z>=0.5){return true;}
 if(cellFlags(i)==${CELL_HIDDEN}u){return false;}
 return hiz.levels==0u || !hidden(inst);
}
@compute @workgroup_size(64) fn occlusion(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;if(i>=arrayLength(&instances)){return;}
 let inst=instances[i];if(!inFrustum(inst.bounds)){return;}
 if(camera.options.w!=0u){atomicAdd(&args.frustumCount,1u);}
 if(passesOcclusion(inst,i)){emitVisible(i);}
}`;
// Separate module/entry points: the default shader has no ordered scratch,
// barriers or mode checks. Compile these only on explicit opt-in.
export const orderedCullingWGSL=cullingWGSL+orderedCompactionWGSL+
 orderedCull("orderedFrustum","inside")+
 orderedCull("orderedOccluders","inside && writesOcclusionDepth(inst,i)")+
 orderedCull("orderedOcclusion","inside && passesOcclusion(inst,i)",true)+/* wgsl */ `
@compute @workgroup_size(64) fn orderedMain(@builtin(local_invocation_index) lane:u32){orderedFrustum(lane);}
@compute @workgroup_size(64) fn orderedSelect(@builtin(local_invocation_index) lane:u32){orderedOccluders(lane);}
@compute @workgroup_size(64) fn orderedFilter(@builtin(local_invocation_index) lane:u32){orderedOcclusion(lane);}
`;
export const windDeformationWGSL = /* wgsl */ `
fn windBend(inst:Instance,p:vec3f)->vec3f {
 let limit=-inst.flags.y;
 if(limit<=0.0 || camera.windOptions.y<0.5){return vec3f(0.0);}
 let pivot=inst.model[3].xyz;
 // Identical main-camera screen-size fade in color and every shadow view.
 let policy=abs(inst.flags.z);
 var fade=1.0;
 if(policy!=2.0){
  let distance=length(inst.bounds.xyz-camera.eye.xyz);
  if(policy<=1.0){let pixels=inst.bounds.w*camera.windOptions.z/max(distance-inst.bounds.w,0.01);fade=smoothstep(2.0,8.0,pixels);}
  else{let cutoff=policy-2.0;fade=1.0-smoothstep(0.75*cutoff,cutoff,distance);}
 }
 if(fade<=0.0){return vec3f(0.0);}
 var v=camera.windVelocity.xyz;
 let a=camera.windVelocity.w;
 if(a>0.0){let x=pivot.x*camera.windPhase.x+camera.windPhase.y;let z=pivot.z*camera.windPhase.x+camera.windPhase.z;let t=camera.windPhase.w;v+=a*vec3f(sin(z+t),sin(x-z+t),sin(x-t));}
 for(var i=0u;i<u32(camera.windOptions.x);i++){let q=camera.windZones[i];let d=length(pivot-q.centerRadius.xyz);if(d<q.centerRadius.w){let t=1.0-d/q.centerRadius.w;v+=q.velocity.xyz*(t*t*(3.0-2.0*t));}}
 // Horizontal shear with a fixed root, saturated at the declared displacement.
 let horizontal=vec3f(v.x,0.0,v.z);let direction=horizontal/max(10.0,length(horizontal));
 let h=clamp((p.y-pivot.y)/max(inst.bounds.w-limit,0.001),0.0,1.0);
 return direction*(limit*h*h*fade);
}
fn windNormal(inst:Instance,p:vec3f,n:vec3f,offset:vec3f)->vec3f {
 let y=p.y-inst.model[3].y;let height=max(inst.bounds.w+inst.flags.y,0.001);
 if(y<=0.0 || y>=height){return n;}
 return normalize(n-vec3f(0.0,2.0*dot(n,offset)/y,0.0));
}
`;
export const shadowWGSL = sceneWGSL + windDeformationWGSL + lodSelectionWGSL + /* wgsl */ `
@group(0) @binding(2) var<storage,read> visible:array<u32>;
@group(0) @binding(3) var<uniform> shadowLOD:Params;
// Rigid certified occluders do not reference shadowLOD or wind. Auto layout
// for this entry point contains exactly bindings 0, 1 and 2.
@vertex fn rigid(@location(0) p:vec3f,@builtin(instance_index) index:u32)->@builtin(position) vec4f {
 return camera.vp*instances[visible[index]].model*vec4f(p,1.0);
}
@vertex fn vs(@location(0) p:vec3f,@builtin(instance_index) index:u32)->@builtin(position) vec4f {
 let inst=instances[visible[index]];let world=inst.model*vec4f(p,1.0);
 // Shadow camera.sun carries the main camera clip.w row, not a light vector.
 var offset=vec3f(0.0);
 if(inst.flags.y<0.0){
  var useWind=true;
  if((shadowLOD.flags&1u)!=0u){
   let depth=dot(camera.sun,vec4f(inst.bounds.xyz,1.0));
   useWind=selectInstanceLOD(inst,depth,camera.eye.xyz,shadowLOD)!=shadowLOD.levels-1u;
  }
  if(useWind){offset=windBend(inst,world.xyz);}
 }
 return camera.vp*vec4f(world.xyz+offset,1.0);
}`;
export const shadowSampling = /* wgsl */ `
${SHADOW_DATA_TYPE}
@group(2) @binding(0) var<uniform> shadowData:ShadowData;
@group(2) @binding(1) var shadowMaps:texture_depth_2d_array;
@group(2) @binding(2) var shadowSampler:sampler_comparison;
fn pointFace(d:vec3f)->u32 {
 let a=abs(d); if(a.x>=a.y && a.x>=a.z){return select(1u,0u,d.x>=0.0);}
 if(a.y>=a.z){return select(3u,2u,d.y>=0.0);}return select(5u,4u,d.z>=0.0);
}
fn shadowFactor(slot:u32,p:vec3f,n:vec3f,l:vec3f)->f32 {
 if(slot==0u){return 1.0;}
 let idx=slot-1u;let sh=shadowData.views[idx];
 let clip=sh.vp*vec4f(p+n*sh.params.y*(1.0-clamp(dot(n,l),0.0,1.0)),1.0);
 if(clip.w<=0.0){return 1.0;}
 let ndc=clip.xyz/clip.w;let uv=ndc.xy*vec2f(0.5,-0.5)+vec2f(0.5);
 if(any(uv<vec2f(0.0)) || any(uv>vec2f(1.0)) || ndc.z<0.0 || ndc.z>1.0){return 1.0;}
 let z=ndc.z-sh.params.x;
 let soft=shadowData.soft[idx];
 var radius=sh.params.z;
 if(soft.x>0.0){
   // Bounded blocker search in the existing depth layer, no auxiliary texture.
   let dims=vec2i(textureDimensions(shadowMaps));
   let search=clamp(max(z,0.0)*soft.x,1.0,soft.y);
   var blockerDepth=0.0;var blockers=0.0;
   for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){
     let q=uv+vec2f(f32(x),f32(y))*search/vec2f(dims);
     let coord=clamp(vec2i(floor(q*vec2f(dims))),vec2i(0),dims-vec2i(1));
     let d=textureLoad(shadowMaps,coord,i32(idx),0);
     if(d<z){blockerDepth+=d;blockers+=1.0;}
   }}
   if(blockers>0.0){radius=clamp((z-blockerDepth/blockers)*soft.x,0.0,soft.y);}
 }
 if((radius<=0.5&&soft.x>0.0)||radius<=0.0){return mix(1.0,textureSampleCompareLevel(shadowMaps,shadowSampler,uv,i32(idx),z),sh.params.w);}
 let texel=vec2f(radius)/vec2f(textureDimensions(shadowMaps));
 var sum=0.0;
 for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){
   let q=clamp(uv+vec2f(f32(x),f32(y))*texel,vec2f(0.0),vec2f(1.0));
   sum+=textureSampleCompareLevel(shadowMaps,shadowSampler,q,i32(idx),z);
 }}
 return mix(1.0,sum/9.0,sh.params.w);
}
fn sunShadowFactor(slot:u32,p:vec3f,n:vec3f,l:vec3f)->f32 {
 let count=u32(shadowData.splits.w);
 if(slot==0u||count<2u){return shadowFactor(slot,p,n,l);}
 let depth=(camera.vp*vec4f(p,1.0)).w;
 let end=shadowData.splits[count-1u];
 if(depth>=end){return 1.0;}
 var i=0u;
 if(depth>shadowData.splits.x){i=1u;}
 if(count==3u&&depth>shadowData.splits.y){i=2u;}
 let split=shadowData.splits[i];
 let shade=shadowFactor(slot+i,p,n,l);
 let blend=smoothstep(split*0.9,split,depth);
 if(blend<=0.0){return shade;}
 if(i+1u<count){return mix(shade,shadowFactor(slot+i+1u,p,n,l),blend);}
 return mix(shade,1.0,blend);
}`;
const materialBindingsWGSL = (lightmapped=false) => /* wgsl */ `
struct Material { factor:vec4f, surface:vec4f, maps:vec4f, impostor:vec4f, emission:vec4f, specular:vec4f, specularParams:vec4f${lightmapped?", lightmapRect:vec4f":""} }
@group(1) @binding(0) var<uniform> material:Material;
@group(1) @binding(1) var baseTexture:texture_2d<f32>;
@group(1) @binding(2) var baseSampler:sampler;
@group(1) @binding(3) var normalTexture:texture_2d<f32>;
@group(1) @binding(4) var ormTexture:texture_2d<f32>;
@group(1) @binding(5) var aoTexture:texture_2d<f32>;
@group(1) @binding(6) var emissiveTexture:texture_2d<f32>;
@group(1) @binding(7) var specularTexture:texture_2d<f32>;
@group(1) @binding(8) var specularColorTexture:texture_2d<f32>;${lightmapped?"\n@group(1) @binding(9) var irradianceMap:texture_2d<f32>;\n@group(1) @binding(10) var irradianceSampler:sampler;":""}
`;
export const materialWGSL=materialBindingsWGSL();
// Masked shadow depth uses the same alpha factors and UVs as the main material.
export const maskedShadowWGSL=sceneWGSL+materialWGSL+windDeformationWGSL+/* wgsl */`
@group(0) @binding(2) var<storage,read> visible:array<u32>;
struct MaskOut { @builtin(position) clip:vec4f,@location(0) uv:vec2f,@location(1) alpha:f32 }
@vertex fn vs(@location(0) p:vec3f,@location(2) uv:vec2f,@builtin(instance_index) index:u32)->MaskOut{
 let inst=instances[visible[index]];let world=inst.model*vec4f(p,1.0);var o:MaskOut;o.clip=camera.vp*vec4f(world.xyz+windBend(inst,world.xyz),1.0);o.uv=uv;o.alpha=inst.color.a;return o;
}
@fragment fn fs(v:MaskOut){
 let alpha=textureSample(baseTexture,baseSampler,v.uv).a*material.factor.a*v.alpha;
 if(alpha < material.impostor.y){discard;}
}`;
// Packed ORM and independent AO share the same channels after sampling.
export const ormWGSL = /* wgsl */ `
fn surfaceORM(uv:vec2f)->vec3f{
 var orm=vec3f(1.0);let flags=material.maps.y;
 if(flags>0.5 && flags!=2.0){orm=textureSample(ormTexture,baseSampler,uv).rgb;}
 if(flags>1.5){orm.r=textureSample(aoTexture,baseSampler,uv).r;}
 return orm;
}
`;
export const normalWGSL = /* wgsl */ `
fn surfaceNormalUnit(inputNormal:vec3f,pos:vec3f,uv:vec2f)->vec3f{
 var n=inputNormal;
 if(material.maps.x>0.5){
   // Uniform material branch: derivatives precede per-fragment tests.
   let dx=dpdx(pos);let dy=dpdy(pos);let ux=dpdx(uv);let uy=dpdy(uv);
   var u=ux;var v=uy;var det=u.x*v.y-u.y*v.x;
   // Recover a well-conditioned basis even for very small UV derivatives.
   // Keep original gradients for sampling and the ordinary path unchanged.
   if(abs(det)<=1e-10){
     let scale=max(max(abs(u.x),abs(u.y)),max(abs(v.x),abs(v.y)));
     if(scale>1e-30){u/=scale;v/=scale;det=u.x*v.y-u.y*v.x;if(abs(det)<=1e-6){det=0.0;}}
   }
   if(abs(det)>1e-10){
     let signUV=select(-1.0,1.0,det>0.0);
     var rawT=(dx*v.y-dy*u.y)*signUV;
     var rawB=(dy*u.x-dx*v.x)*signUV;
     // Normalize tiny vectors before the squared-length guard, not their direction.
     if(dot(rawT,rawT)<=1e-12){rawT/=max(max(abs(rawT.x),max(abs(rawT.y),abs(rawT.z))),1e-30);}
     if(dot(rawB,rawB)<=1e-12){rawB/=max(max(abs(rawB.x),max(abs(rawB.y),abs(rawB.z))),1e-30);}
     let t=rawT-n*dot(n,rawT);
     if(dot(t,t)>1e-12 && dot(rawB,rawB)>1e-12){
       let tangent=normalize(t);let bitangent=cross(n,tangent)*select(-1.0,1.0,dot(cross(n,tangent),rawB)>=0.0);
       let sampled=textureSampleGrad(normalTexture,baseSampler,uv,ux,uy).xyz*2.0-1.0;
       let mapped=tangent*sampled.x*material.maps.z+bitangent*sampled.y*material.maps.z+n*sampled.z;
       if(dot(mapped,mapped)>1e-12){n=normalize(mapped);}
     }
   }
 }
 return n;
}
fn surfaceNormal(inputNormal:vec3f,pos:vec3f,uv:vec2f)->vec3f{return surfaceNormalUnit(normalize(inputNormal),pos,uv);}
`;
export const directBRDFWGSL = /* wgsl */ `
const PI:f32=3.14159265;
fn brdf(n:vec3f,v:vec3f,l:vec3f,base:vec3f,metal:f32,rough:f32,radiance:vec3f,reflectance:PBRReflectance)->vec3f{
 let nl=clamp(dot(n,l),0.0,1.0);if(nl<=0.0){return vec3f(0.0);}
 let nv=clamp(dot(n,v),0.001,1.0);let halfVector=v+l;let h=halfVector*inverseSqrt(max(dot(halfVector,halfVector),1e-12));
 let nh=clamp(dot(n,h),0.0,1.0);let vh=clamp(dot(v,h),0.0,1.0);
 let a=rough*rough;let a2=a*a;
 // Algebraically equivalent GGX denominator avoids cancellation for polished surfaces.
 let denom=(1.0-nh)*(1.0+nh)+a2*nh*nh;let d=a2/max(PI*denom*denom,1e-12);
 // Height-correlated Smith GGX visibility includes the 1/(4 NoL NoV) term.
 let gv=nl*sqrt(nv*nv*(1.0-a2)+a2);let gl=nv*sqrt(nl*nl*(1.0-a2)+a2);
 let visibility=0.5/max(gv+gl,1e-6);
 let w=pow(1.0-vh,5.0);let f=mix(reflectance.f0,vec3f(reflectance.f90),w);
 let diffuse=diffuseFresnel(reflectance,w,1.0);
 return (diffuse*(1.0-metal)*base/PI+d*visibility*f)*radiance*nl;
}
`;
export const pbrShader = (lightmapped=false,instanceAtlas=false) => sceneWGSL + windDeformationWGSL + shadowSampling + clusterTypes + clusterFragment + environmentLightingWGSL(!lightmapped) + /* wgsl */ `
@group(0) @binding(2) var<storage,read> visible:array<u32>;
@group(0) @binding(3) var<storage,read> lights:array<Light>;
@group(0) @binding(4) var<uniform> lodDebugColor:vec4f;
${materialBindingsWGSL(lightmapped)}${ormWGSL}${instanceAtlas?"\n@group(0) @binding(5) var<storage,read> atlasRects:array<vec4f>;":""}
override USE_WIND:bool=false;
struct Vertex { @location(0) p:vec3f,@location(1) n:vec3f,@location(2) uv:vec2f${lightmapped?",@location(3) uv2:vec2f":""} }
struct VOut { @builtin(position) clip:vec4f,@location(0) pos:vec3f,@location(1) normal:vec3f,@location(2) uv:vec2f,@location(3) color:vec4f,@location(4) @interpolate(flat) receive:f32,@location(5) @interpolate(flat) instanceId:u32${lightmapped?",@location(6) uv2:vec2f":""}${instanceAtlas?",@location(7) @interpolate(flat) atlasRect:vec4f":""} }
@vertex fn vs(v:Vertex,@builtin(instance_index) index:u32)->VOut {
  let instanceId=visible[index];let inst=instances[instanceId];let m=inst.model;
  var localPosition=v.p;var uv=v.uv;
  if(material.maps.x<0.0){
   let a=m[0].xyz;let b=m[1].xyz;let c=m[2].xyz;let det=dot(a,cross(b,c));
   let delta=camera.eye.xyz-m[3].xyz;
   let localEye=vec3f(dot(cross(b,c),delta),dot(cross(c,a),delta),dot(cross(a,b),delta))*select(-1.0,1.0,det>=0.0);
   let direction=normalize(localEye);let absDir=abs(direction);var face=0u;
   if(absDir.x>=absDir.y && absDir.x>=absDir.z){face=select(1u,0u,direction.x>=0.0);}else if(absDir.y>=absDir.z){face=select(3u,2u,direction.y>=0.0);}else{face=select(5u,4u,direction.z>=0.0);}
   let up=select(vec3f(0,1,0),vec3f(0,0,1),face==2u||face==3u);
   let right=normalize(cross(direction,up));let vertical=cross(right,direction);
   localPosition=(right*v.p.x+vertical*v.p.y)*material.impostor.x;
   let tile=material.impostor.w;let offset=material.impostor.yz+vec2f(f32(face%3u),f32(face/3u));
   uv=(offset*tile+vec2f(4.0)+vec2f(v.uv.x,1.0-v.uv.y)*(tile-8.0))/(vec2f(6.0,4.0)*tile);
  }
  var p=m*vec4f(localPosition,1.0);var n=worldNormal(m,v.n);
  if(USE_WIND && material.maps.x>=0.0){let offset=windBend(inst,p.xyz);if(any(offset!=vec3f(0.0))){n=windNormal(inst,p.xyz,n,offset);}p=vec4f(p.xyz+offset,1.0);}
  var o:VOut;o.clip=camera.vp*p;o.pos=p.xyz;o.normal=n;o.uv=uv;o.color=inst.color;o.receive=inst.flags.x;o.instanceId=instanceId;${lightmapped?"o.uv2=v.uv2;":""}${instanceAtlas?"o.atlasRect=atlasRects[instanceId];":""}return o;
}
${normalWGSL}
fn worldNormal(m:mat4x4f,n:vec3f)->vec3f {
 let a=m[0].xyz;let b=m[1].xyz;let c=m[2].xyz;let det=dot(a,cross(b,c));
 return normalize(mat3x3f(cross(b,c),cross(c,a),cross(a,b))*n*select(-1.0,1.0,det>=0.0));
}
${directBRDFWGSL}
fn directLighting(n:vec3f,v:vec3f,l:vec3f,base:vec3f,metal:f32,rough:f32,radiance:vec3f,matte:bool,reflectance:PBRReflectance)->vec3f{
 if(matte){return base*radiance*(clamp(dot(n,l),0.0,1.0)/PI);}
 return brdf(n,v,l,base,metal,rough,radiance,reflectance);
}
${fogWGSL}
fn applyFog(color:vec3f,p:vec3f)->vec3f{
 if(camera.fogParams.x==0.0){return color;}
 let ray=p-camera.eye.xyz;let distance=length(ray);
 let depth=-(clusters.view*vec4f(p,1.0)).z;
 let amount=fogAmount(distance,depth,camera.fog,camera.fogParams);
 var tint=camera.fog.rgb;
 if(camera.fogParams.x==2.0 && amount>0.0 && environment.params.z>0.5 && environment.params.w>0.5){tint=textureSampleLevel(environmentMap,environmentSampler,ray/max(distance,.0001),0,0.0).rgb*environment.params.x;}
 return mix(color,tint,amount);
}
// CUSTOM_SURFACE_HOOK
fn customSurface(base:vec3f,worldPosition:vec3f,uv:vec2f,normal:vec3f)->vec3f{return base;}
@fragment fn fs(v:VOut)->@location(0) vec4f{
 let baseSample=textureSample(baseTexture,baseSampler,v.uv);
 var base=baseSample.rgb*material.factor.rgb*v.color.rgb;
 var emission=material.emission.rgb;var orm=vec3f(1.0);
 var metal=0.0;var rough=1.0;
 var specular=material.specular;
 let specMode=material.specularParams.x;
 // Uniform material branch; unlit output uses none of these lighting maps.
 if(material.surface.w<=0.5){
   if(material.emission.w>0.5){emission*=textureSample(emissiveTexture,baseSampler,v.uv).rgb;}
   orm=surfaceORM(v.uv);
   metal=clamp(material.surface.x*orm.b,0.0,1.0);rough=clamp(material.surface.y*orm.g,0.045,1.0);
   if(material.specularParams.y>0.5){specular.w*=textureSample(specularTexture,baseSampler,v.uv).a;}
   if(material.specularParams.z>0.5){let specSample=textureSample(specularColorTexture,baseSampler,v.uv);specular=vec4f(specular.rgb*specSample.rgb,specular.w);if(specMode==2.0){rough=clamp(1.0-(1.0-material.surface.y)*specSample.a,0.045,1.0);}}
 }
 let meshNormal=normalize(v.normal);var n=meshNormal;
 if(material.maps.x<0.0){n=worldNormal(instances[v.instanceId].model,textureSample(normalTexture,baseSampler,v.uv).xyz*2.0-1.0);}else{n=surfaceNormalUnit(meshNormal,v.pos,v.uv);}
 // Opt-in opaque water: two periodic analytic normal waves; fade unresolved frequencies.
 if(material.surface.w==0.125||material.surface.w==0.375){
   let p=(v.pos.xz+vec2f(environment.sh[5].w,environment.sh[6].w))/16.0;
   let t=fract(camera.timing.x*0.125);
   let a=dot(p,vec2f(5.0,2.0))+t*3.0;let b=dot(p,vec2f(-2.0,7.0))-t*5.0;
   let w=vec2f(cos(6.2831853*fract(a)),cos(6.2831853*fract(b)))*(vec2f(1.0)-smoothstep(vec2f(0.2),vec2f(0.5),vec2f(fwidth(a),fwidth(b))));
   let slope=(w.x*vec2f(0.12,0.048)+w.y*vec2f(-0.028,0.098))*smoothstep(0.5,0.95,meshNormal.y);
   n=normalize(n+vec3f(slope.x,0.0,slope.y));metal=0.0;
 }
 // Exposure is stored in the fractional portion of emission.w; SH alpha carries weather wetness.
 var wetness=0.0;
 if(environment.sh[0].w>0.0&&material.surface.w>=0.0&&material.surface.w<0.5){wetness=environment.sh[0].w*fract(material.emission.w)*4.0;}
 if(wetness>0.0){
   rough=mix(rough,min(rough,0.08),wetness);
   // Standing water on exposed, upward-facing surfaces; skip impostor proxies.
   if(environment.sh[1].w>0.0&&material.maps.x>=0.0){
     let puddle=wetness*environment.sh[1].w*smoothstep(0.9,0.99,meshNormal.y);
     rough=mix(rough,min(rough,0.045),puddle);
     if(puddle>0.0&&material.maps.x>0.0){let coated=mix(n,meshNormal,puddle);n=meshNormal;if(dot(coated,coated)>1e-12){n=normalize(coated);}}
   }
 }
 var snowCover=0.0;
 if(environment.sh[2].w>0.0&&material.maps.x>=0.0&&material.surface.w>=0.0&&material.surface.w<0.5){
   snowCover=environment.sh[2].w*fract(material.emission.w)*4.0*smoothstep(0.5,0.95,meshNormal.y);
   rough=mix(rough,0.85,snowCover);metal=mix(metal,0.0,snowCover);
 }
 // Screen-space normal variance broadens GGX only on enabled PBR materials.
 // Uniform material branch, before alpha discard; no extra texture samples.
 if(material.surface.w==0.25||material.surface.w==0.375){
   let dx=dpdx(n);let dy=dpdy(n);
   let variance=min(0.25,0.5*(dot(dx,dx)+dot(dy,dy)));
   if(variance>0.0){let a=rough*rough;rough=sqrt(sqrt(min(1.0,a*a+variance)));}
 }
 let biasNormal=select(meshNormal,n,material.maps.x<0.0);
 let alpha=clamp(baseSample.a*material.factor.a*v.color.a,0.0,1.0);
 if(material.maps.x<0.0 && baseSample.a<0.5){discard;}
 let alphaMode=select(material.impostor.x,0.0,material.maps.x<0.0);
 if(alphaMode==1.0 && alpha < material.impostor.y){discard;}
 let outputAlpha=select(1.0,alpha,alphaMode==2.0);
 if(camera.eye.w>0.5){return lodDebugColor;}
 base=customSurface(base,v.pos,v.uv,n);
 if(material.surface.w>0.5){return vec4f(applyFog(base,v.pos),outputAlpha);}
 let eye=normalize(camera.eye.xyz-v.pos);
 let ao=mix(1.0,orm.r,clamp(material.maps.w,0.0,1.0));
 let matte=material.surface.w<0.0;
 var bakedSun=false;${lightmapped?"var staticVisibility=1.0;":""}
 var result=base*material.surface.z+emission;
 if(wetness>0.0){base*=mix(1.0,0.65,wetness);}
 if(snowCover>0.0){base=mix(base,vec3f(0.85,0.9,0.95),snowCover);}
 let dielectric=min(vec3f(1.0),specular.rgb*0.04)*specular.w;
 var reflectance=PBRReflectance(mix(dielectric,base,metal),mix(specular.w,1.0,metal),dielectric,specular.w,specMode);
 if(specMode==2.0){reflectance=PBRReflectance(specular.rgb,1.0,specular.rgb,1.0,specMode);base*=1.0-maxChannel(specular.rgb);}
 ${lightmapped?`// Atlas rect is scale.xy, offset.zw. Clamp to interior texel centers.
 let direct=material.impostor.w==-1.0;
 let mask=material.impostor.w==-2.0;
 bakedSun=direct&&camera.ambient.w==1.0${instanceAtlas?"&&v.atlasRect.x>0.0":""};
 let blend=select(select(material.impostor.w,1.0,mask),select(0.0,1.0,bakedSun),direct);
 let weight=${instanceAtlas?"select(0.0,blend,v.atlasRect.x>0.0)":"blend"};
 if(weight>0.0){
 let texel=0.5/vec2f(textureDimensions(irradianceMap,0));
 let rect=${instanceAtlas?"v.atlasRect":"material.lightmapRect"};
 let inset=min(texel,rect.xy*0.5);
 let lmUV=clamp(rect.zw+clamp(v.uv2,vec2f(0.0),vec2f(1.0))*rect.xy,rect.zw+inset,rect.zw+rect.xy-inset);
 let baked=textureSampleLevel(irradianceMap,irradianceSampler,lmUV,0.0);
 let irradiance=max(baked.rgb,vec3f(0.0));
 if(mask&&camera.ambient.w==2.0){staticVisibility=clamp(baked.a,0.0,1.0);}
 result+=base*(1.0-metal)*irradiance*(ao/PI)*material.impostor.z*weight;
 }
 // Crossfade two diffuse estimates, never add full global diffuse to full baked diffuse.
 if(environment.params.w>0.5){if(environment.params.x>0.0){result+=environmentLight(n,eye,base,metal,rough,ao,v.pos,material.surface.w<0.0,reflectance,1.0-weight);}}
 else if(weight<1.0){result+=base*camera.ambient.rgb*(1.0-metal*0.7)*ao*(1.0-weight);}`:`if(environment.params.w>0.5){if(environment.params.x>0.0){result+=environmentLight(n,eye,base,metal,rough,ao,v.pos,material.surface.w<0.0,reflectance);}}else{result+=base*camera.ambient.rgb*(1.0-metal*0.7)*ao;}`}
 if(camera.sun.w>0.0 && !bakedSun){let l=normalize(-camera.sun.xyz);var shade=1.0;if(v.receive>0.5 && dot(n,l)>0.0){shade=sunShadowFactor(camera.options.z,v.pos,biasNormal,l)${lightmapped?"*staticVisibility":""};}result+=directLighting(n,eye,l,base,metal,rough,camera.sunColor.rgb*camera.sun.w,matte,reflectance)*shade;}
 var lightCount=camera.options.x;var listOffset=0u;var useList=false;
 if(lightCount>0u && clusters.grid.w>0u){listOffset=clusterOffset(v.clip.xy,v.pos);let count=clusterLists[listOffset];if(count<=CLUSTER_CAPACITY){lightCount=count;useList=true;}}
 for(var i=0u;i<lightCount;i++){var lightIndex=i;if(useList){lightIndex=clusterLists[listOffset+1u+i];}let light=lights[lightIndex];let delta=light.position.xyz-v.pos;let d2=max(dot(delta,delta),0.01);let dist=sqrt(d2);
   if(light.position.w>0.0 && dist>=light.position.w){continue;}
   let l=delta/dist;if(!(dot(n,l)>0.0)){continue;}
   let attenuation=pow(max(1.0-pow(dist/light.position.w,4.0),0.0),2.0)/d2;
   var cone=1.0;if(light.params.x>0.5){cone=smoothstep(light.direction.w,light.params.y,dot(-l,light.direction.xyz));}
   if(attenuation*cone>0.0){var shade=1.0;var slot=u32(light.params.z);if(v.receive>0.5 && slot>0u){if(light.params.x<0.5){slot+=pointFace(-delta);}shade=shadowFactor(slot,v.pos,biasNormal,l);}result+=directLighting(n,eye,l,base,metal,rough,light.color.rgb*light.color.w*attenuation*cone,matte,reflectance)*shade;}
 }
 result=applyFog(result,v.pos);
 return vec4f(result,outputAlpha);
}`;

export const renderWGSL=pbrShader();
