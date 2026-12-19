import {number,integer,choice,manual,freezeSchema} from '../core/settings-schema.js';
import {resolveQualityPreset,subsystemQualityField} from '../gpu/resource-policy.js';
import {LIGHT_TYPE} from './clusters.js';
import {CAMERA_TYPE} from './fog.js';
import {SHADOW_DATA_TYPE} from './shadows.js';
import {postCommon} from './postprocessing-shaders.js';

export const VOLUME_BYTES=96;
export const VOLUME_PROFILES=Object.freeze({performance:Object.freeze({steps:8,resolutionDivisor:4,maxLocalLights:1}),balanced:Object.freeze({steps:16,resolutionDivisor:4,maxLocalLights:2}),realistic:Object.freeze({steps:32,resolutionDivisor:2,maxLocalLights:4})});
export const volumeDefaults=Object.freeze({enabled:false,qualityPreset:'global',...VOLUME_PROFILES.balanced,density:.02,intensity:1,anisotropy:.6,maxDistance:100});
export function volumeQuality(settings,policy){const profile=resolveQualityPreset(settings.qualityPreset,policy);return {...settings,...(profile==='manual'?{}:VOLUME_PROFILES[profile])};}
// Fixed-size uniform, borrowing the active camera and the existing local-light
// and shadow buffers. Local-light selection is bounded, with no extra geometry.
export function packVolume(data,renderer,settings){
 const f=new Float32Array(data),u=new Uint32Array(data),v=renderer.view,medium=renderer.atmosphereMedium;
 f.set([v[0],v[4],v[8],medium?.density??settings.density,v[1],v[5],v[9],settings.intensity,v[2],v[6],v[10],medium?.anisotropy??settings.anisotropy,settings.maxDistance,settings.steps,renderer.volumetricSun??0,Number(!!(medium&&renderer.environment?.skyVisible&&!renderer.environment.skyPrepared))]);
 let count=0;for(let i=0;i<(renderer.lightUploadedCount??0)&&count<settings.maxLocalLights;i++)if(renderer.lightData[i*16+15]>0)u[16+count++]=i;
 u[20]=count;return count>0||f[14]>0;
}
export const volumeWGSL=postCommon+CAMERA_TYPE+SHADOW_DATA_TYPE+LIGHT_TYPE+/* wgsl */`
struct Volume { right:vec4f, up:vec4f, back:vec4f, config:vec4f, indices:vec4u, counts:vec4u }
@group(0) @binding(0) var depth:texture_depth_2d;
@group(0) @binding(1) var<uniform> post:Post;
@group(0) @binding(2) var<uniform> volume:Volume;
@group(0) @binding(3) var<uniform> camera:Camera;
@group(0) @binding(4) var<storage,read> lights:array<Light>;
@group(0) @binding(5) var<uniform> shadowData:ShadowData;
@group(0) @binding(6) var shadowMaps:texture_depth_2d_array;
@group(0) @binding(7) var shadowSampler:sampler_comparison;
fn face(d:vec3f)->u32 {let a=abs(d);if(a.x>=a.y&&a.x>=a.z){return select(1u,0u,d.x>=0.0);}if(a.y>=a.z){return select(3u,2u,d.y>=0.0);}return select(5u,4u,d.z>=0.0);}
fn visibility(slot:u32,p:vec3f)->f32 {
 if(slot==0u){return 1.0;}let index=slot-1u;let sh=shadowData.views[index];let clip=sh.vp*vec4f(p,1);
 if(clip.w<=0.0){return 1.0;}let ndc=clip.xyz/clip.w;let uv=ndc.xy*vec2f(.5,-.5)+vec2f(.5);
 if(any(uv<vec2f(0))||any(uv>vec2f(1))||ndc.z<0.0||ndc.z>1.0){return 1.0;}
 return mix(1.0,textureSampleCompareLevel(shadowMaps,shadowSampler,uv,i32(index),ndc.z-sh.params.x),sh.params.w);
}
fn sunVisibility(p:vec3f)->f32 {
 let slot=camera.options.z;let count=u32(shadowData.splits.w);if(slot==0u){return 1.0;}if(count<2u){return visibility(slot,p);}
 let z=(camera.vp*vec4f(p,1)).w;if(z>=shadowData.splits[count-1u]){return 1.0;}var i=0u;if(z>shadowData.splits.x){i=1u;}if(count==3u&&z>shadowData.splits.y){i=2u;}
 let a=visibility(slot+i,p);let split=shadowData.splits[i];let blend=smoothstep(split*.9,split,z);if(blend<=0.0){return a;}if(i+1u<count){return mix(a,visibility(slot+i+1u,p),blend);}return mix(a,1.0,blend);
}
fn phase(c:f32,g:f32)->f32 {return (1.0-g*g)/(12.5663706*pow(max(1.0+g*g-2.0*g*c,.001),1.5));}
@fragment fn fs(v:Out)->@location(0) vec4f {
 let rawDepth=textureLoad(depth,pixel(v.uv,textureDimensions(depth)),0);
 let z=viewZ(rawDepth,post.projection);
 let ndc=v.uv*vec2f(2,-2)+vec2f(-1,1);let ray=normalize(volume.right.xyz*ndc.x/post.projection.z+volume.up.xyz*ndc.y/post.projection.w-volume.back.xyz);
 let end=min(volume.config.x,z/max(dot(ray,-volume.back.xyz),.001));let count=u32(volume.config.y);let ds=end/f32(count);
 let transmit=exp(-volume.right.w*ds);var t=1.0;var sum=vec3f(0);let sunPhase=phase(dot(ray,-camera.sun.xyz),volume.back.w);
 for(var i=0u;i<count;i++){
  let p=camera.eye.xyz+ray*((f32(i)+.5)*ds);var light=vec3f(0);
  if(volume.config.z>0.0&&camera.sun.w>0.0&&!(volume.config.w>0.0&&rawDepth>=1.0)){light+=camera.sunColor.rgb*camera.sun.w*volume.config.z*sunPhase*sunVisibility(p);}
  for(var j=0u;j<volume.counts.x;j++){
   let l=lights[volume.indices[j]];let delta=l.position.xyz-p;let d=length(delta);if(d>=l.position.w||d<.001){continue;}let toLight=delta/d;
   let falloff=max(1.0-d*d/(l.position.w*l.position.w),0.0);var cone=1.0;if(l.params.x>.5){cone=smoothstep(l.direction.w,l.params.y,dot(-toLight,l.direction.xyz));}
   if(cone<=0.0){continue;}var slot=u32(l.params.z);if(slot>0u&&l.params.x<.5){slot+=face(-delta);}
   light+=l.color.rgb*l.color.w*l.params.w*falloff*falloff/max(d*d,.25)*cone*phase(dot(ray,toLight),volume.back.w)*visibility(slot,p);
  }
  sum+=light*t*(1.0-transmit);t*=transmit;if(t<.005){break;}
 }
 // Additive direct in-scattering. Geometry fog owns extinction and ambient tint.
 return vec4f(min(sum*volume.up.w,vec3f(65504.0)),min(z,65504.0));
}`;

export const volumeFields=freezeSchema({
    enabled:{value:false},
    qualityPreset:subsystemQualityField,
    steps:manual(integer(volumeDefaults.steps,4,32),'qualityPreset'),
    resolutionDivisor:manual(choice(volumeDefaults.resolutionDivisor,[2,4]),'qualityPreset'),
    maxLocalLights:manual(integer(volumeDefaults.maxLocalLights,0,4),'qualityPreset'),
    density:number(volumeDefaults.density,0,2),
    intensity:number(volumeDefaults.intensity,0,16),
    anisotropy:number(volumeDefaults.anisotropy,-.9,.9),
    maxDistance:number(volumeDefaults.maxDistance,.1,1000)
});
