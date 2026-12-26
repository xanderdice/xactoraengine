import {CAMERA_TYPE,fogWGSL} from './fog.js';
import {buf,makeGroup} from '../gpu/bindings.js';
import {sphereVisible,dot,cross3} from '../core/math.js';
import {effectLODFade} from './wind.js';
import {volumeEffectSettings,volumeSampleCount} from './volume-settings.js';
import {particleSettings,vfxSettings,vfxStyles} from './particle-settings.js';
export {particleSettings} from './particle-settings.js';

// Closed-form, looping local emitters. No per-particle buffer or CPU simulation.
export const PARTICLE_BYTES=96;
const RAIN_SPREAD=[12,10,12],SPLASH_RADIUS=2;
const staticHit=hit=>{
 const rb=hit.actant.getComponent?.('rigidbody');
 return hit.distance>0&&(!rb?.enabled||rb.type==='static')&&!hit.actant.getComponent?.('character')?.enabled;
};
export const particleWGSL=/* wgsl */`
${CAMERA_TYPE}
${fogWGSL}
struct Emitter { originSize:vec4f, velocityLife:vec4f, spreadPhase:vec4f, accelerationSeed:vec4f, color:vec4f, projection:vec4f }
@group(0) @binding(0) var<uniform> camera:Camera;
@group(0) @binding(1) var<storage,read> emitters:array<Emitter>;
fn random(x:u32)->f32 {
 var h=x; h=(h^(h>>16u))*0x7feb352du; h=(h^(h>>15u))*0x846ca68bu; h=h^(h>>16u);
 return f32(h>>8u)*(1.0/16777216.0);
}
struct Out { @builtin(position) position:vec4f, @location(0) uv:vec2f, @location(1) color:vec4f, @location(2) detail:vec2f, @location(3) @interpolate(flat) emitterIndex:u32 }
@vertex fn vs(@builtin(vertex_index) vertex:u32,@builtin(instance_index) index:u32)->Out {
 // Particle groups bind exactly one record; volume batches bind the shared array.
 let emitterIndex=select(0u,index,arrayLength(&emitters)>1u);
 let emitter=emitters[emitterIndex];
 let corners=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(-1,1),vec2f(-1,1),vec2f(1,-1),vec2f(1,1));
 if(emitter.projection.w>=8.0){
  let center=emitter.originSize.xyz;
  var clip=camera.vp*vec4f(center,1.0);
  let uv=corners[vertex];
  if(emitter.originSize.w<0.0){
   // The near plane can cut the bounding sphere or even the center. Keep a
   // screen proxy and reconstruct rays in the fragment, not a clipped quad.
   clip=vec4f(uv,clamp(clip.z/max(clip.w,0.000001),0.0,1.0),1.0);
  }else{
   clip.x+=uv.x*emitter.originSize.w*emitter.projection.x;clip.y+=uv.y*emitter.originSize.w*emitter.projection.y;
  }
  var out:Out;out.position=clip;out.uv=uv;out.color=emitter.color;out.detail=vec2f(0.0);out.emitterIndex=emitterIndex;return out;
 }
 let seed=index*4u+u32(emitter.accelerationSeed.w)*747796405u;
 let phase=fract(emitter.spreadPhase.w+random(seed));
 let age=phase*emitter.velocityLife.w;
 let jitter=vec3f(random(seed+1u),random(seed+2u),random(seed+3u))*2.0-1.0;
 let velocity=emitter.velocityLife.xyz+jitter*emitter.spreadPhase.xyz;
 var center=emitter.originSize.xyz+velocity*age+0.5*emitter.accelerationSeed.xyz*age*age;
 var edgeFade=1.0;
 let rain=emitter.projection.w==1.0;
 let splash=emitter.projection.w==2.0;
 if(rain||emitter.projection.w==3.0){
  let extent=emitter.spreadPhase.xyz;
  let offset=fract((jitter*extent+emitter.velocityLife.xyz*age-emitter.accelerationSeed.xyz)/(2.0*extent)+0.5)*2.0-1.0;
  center=emitter.originSize.xyz+offset*extent;
  edgeFade=1.0-smoothstep(0.8,1.0,max(abs(offset.x),max(abs(offset.y),abs(offset.z))));
 }
 if(splash){
  center=emitter.originSize.xyz+vec3f(jitter.x*emitter.spreadPhase.x,emitter.velocityLife.y*age+0.5*emitter.accelerationSeed.y*age*age,jitter.z*emitter.spreadPhase.z);
  edgeFade=1.0-smoothstep(0.75,1.0,max(abs(jitter.x),abs(jitter.z)));
 }
 var clip=camera.vp*vec4f(center,1);
 let uv=corners[vertex];
 // Clamp near-camera quad size without moving its center or writing depth.
 var size=emitter.originSize.w;
 if(emitter.projection.w==5.0){size*=mix(0.3,1.0,phase);}
 if(emitter.projection.w==4.0){size*=mix(1.0,0.5,phase);}
 if(emitter.projection.z>0.0){size=min(size,max(0.0,clip.w)*emitter.projection.z);}
 var corner=uv;
 if(rain||emitter.projection.w==7.0){
  let motion=camera.vp*vec4f(emitter.velocityLife.xyz,0.0);
  let axis=(motion.xy*clip.w-clip.xy*motion.w)/emitter.projection.xy;
  var along=vec2f(0.0,1.0);
  if(dot(axis,axis)>1e-10){along=normalize(axis);}
  corner=0.99*(along*uv.y+vec2f(along.y,-along.x)*uv.x*0.075);
 }
 clip.x+=corner.x*size*emitter.projection.x;
 clip.y+=corner.y*size*emitter.projection.y;
 let fade=smoothstep(0.0,0.08,phase)*(1.0-smoothstep(0.65,1.0,phase));
 let fog=1.0-fogAmount(length(center-camera.eye.xyz),max(0.0,clip.w),camera.fog,camera.fogParams);
 var out:Out;out.position=clip;out.uv=uv;out.color=vec4f(emitter.color.rgb,emitter.color.a*fade*fog*edgeFade);out.detail=vec2f(phase,random(seed+5u));out.emitterIndex=emitterIndex;return out;
}
// Smooth deterministic value noise; only fire and smoke evaluate it.
fn hash2(p:vec2f)->f32 {let a=vec2u(vec2i(p));return random(a.x*1597334677u+a.y*3812015801u);}
fn noise2(p:vec2f)->f32 {
 let cell=floor(p);let f=fract(p);let u=f*f*(3.0-2.0*f);
 return mix(mix(hash2(cell),hash2(cell+vec2f(1,0)),u.x),mix(hash2(cell+vec2f(0,1)),hash2(cell+vec2f(1,1)),u.x),u.y);
}
// AVI: intersect an analytical ellipsoid in its own local coordinates.
// Bounded quadrature of an animated density field, no particle emission or 3D texture.
fn localVolume(v:vec3f,emitter:Emitter)->vec3f {return vec3f(dot(v,emitter.velocityLife.xyz),dot(v,emitter.spreadPhase.xyz),dot(v,emitter.accelerationSeed.xyz));}
fn hash3(p:vec3f)->f32 {let a=vec3u(vec3i(p));return random(a.x*1597334677u+a.y*3812015801u+a.z*2798796415u);}
fn noise3(p:vec3f)->f32 {
 let c=floor(p);let f=fract(p);let u=f*f*(3.0-2.0*f);
 let a=mix(mix(hash3(c),hash3(c+vec3f(1,0,0)),u.x),mix(hash3(c+vec3f(0,1,0)),hash3(c+vec3f(1,1,0)),u.x),u.y);
 let b=mix(mix(hash3(c+vec3f(0,0,1)),hash3(c+vec3f(1,0,1)),u.x),mix(hash3(c+vec3f(0,1,1)),hash3(c+vec3f(1,1,1)),u.x),u.y);
 return mix(a,b,u.z);
}
fn volume(i:Out,emitter:Emitter)->vec4f {
 let right=normalize(vec3f(camera.vp[0].x,camera.vp[1].x,camera.vp[2].x));
 let up=normalize(vec3f(camera.vp[0].y,camera.vp[1].y,camera.vp[2].y));
 let center=emitter.originSize.xyz;
 var ray:vec3f;
 var nearEntry=0.0;
 if(emitter.originSize.w<0.0){
  let forward=normalize(vec3f(camera.vp[0].w,camera.vp[1].w,camera.vp[2].w));
  ray=normalize(forward+right*i.uv.x/emitter.projection.x+up*i.uv.y/emitter.projection.y);
  let plane=camera.planes[4];
  nearEntry=max(0.0,-dot(plane,vec4f(camera.eye.xyz,1.0))/max(dot(plane.xyz,ray),0.000001));
 }else{ray=normalize(center-camera.eye.xyz+(right*i.uv.x+up*i.uv.y)*emitter.originSize.w);}
 let time=emitter.spreadPhase.w;let seed=emitter.velocityLife.w;let style=emitter.projection.w;
 let pulse=fract(time*0.7+0.15);
 // Intersect the expanding explosion itself, not a small density mask inside
 // the full ellipsoid: two midpoint samples otherwise miss its early core.
 let extent=select(1.0,mix(0.32,1.0,pulse),style==11.0);
 let ro=localVolume(camera.eye.xyz-center,emitter)/extent;
 let rd=localVolume(ray,emitter)/extent;
 let a=dot(rd,rd);let b=dot(ro,rd);let h=b*b-a*(dot(ro,ro)-1.0);
 if(h<=0.0||a<=0.0){return vec4f(0.0);}
 let entry=max(nearEntry,(-b-sqrt(h))/a);let endDepth=(-b+sqrt(h))/a;
 if(endDepth<=entry){return vec4f(0.0);}
 let n=u32(emitter.projection.z);let stride=(endDepth-entry)/f32(n);let segment=length(rd)*stride;
 var radiance=vec3f(0.0);var transmittance=1.0;
 if(style==14.0){
  let inner=b*b-a*(dot(ro,ro)-0.81);var shellLength=endDepth-entry;
  if(inner>0.0){shellLength-=max(0.0,min(endDepth,(-b+sqrt(inner))/a)-max(entry,(-b-sqrt(inner))/a));}
  let point=ro+rd*entry;let pattern=noise3(point*8.0+vec3f(seed*0.017,-time,0.0));
  let alpha=1.0-exp(-max(0.0,shellLength)*length(rd)*emitter.accelerationSeed.w*i.color.a);
  let fog=1.0-fogAmount(length(center-camera.eye.xyz),max(0.0,(camera.vp*vec4f(center,1.0)).w),camera.fog,camera.fogParams);
  return vec4f(i.color.rgb*(0.4+pattern)*alpha*fog,alpha*fog);
 }
 for(var j=0u;j<n;j++){
  let p=ro+rd*(entry+(f32(j)+0.5)*stride);let radius=length(p);
  let q=p*3.8+vec3f(seed*0.017,-time,seed*0.031);
  let noise=noise3(q);let detail=noise3(q*2.07+vec3f(7.0,11.0,3.0));
  let turbulence=0.72*noise+0.28*detail;
  var field=smoothstep(0.0,0.4,1.0-radius+(turbulence-0.58)*0.65);
  if(style==8.0){let taper=mix(0.82,0.16,smoothstep(-0.65,1.0,p.y));field*=1.0-smoothstep(taper*0.6,taper+0.2,length(p.xz+vec2f(noise-0.5,detail-0.5)*0.35));}
  if(style==11.0){field*=smoothstep(0.0,0.16,pulse)*(1.0-smoothstep(0.55,1.0,pulse));}
  if(style==12.0){field*=0.3+0.7*smoothstep(0.15,0.95,sin(turbulence*12.0+time+p.z*4.0)*0.5+0.5);}
  if(style==13.0){let swirl=sin(atan2(p.y,p.x)*4.0+length(p.xy)*14.0-time*2.0+p.z*4.0);field*=smoothstep(0.05,0.9,swirl)*smoothstep(0.12,0.55,length(p.xy));}
  if(style==15.0){field*=0.10+0.90*smoothstep(0.65,0.96,1.0-abs(sin(noise*12.0+time+p.y*3.0)));}
  let alpha=1.0-exp(-field*emitter.accelerationSeed.w*segment*i.color.a);
  var light=i.color.rgb*(0.35+1.2*turbulence);
  if(style==9.0){
   let normal=normalize(emitter.velocityLife.xyz*p.x+emitter.spreadPhase.xyz*p.y+emitter.accelerationSeed.xyz*p.z+vec3f(0.00001));
   let direct=max(0.0,dot(normal,-camera.sun.xyz))*camera.sun.w;
   light=i.color.rgb*(vec3f(0.13)+camera.ambient.xyz+camera.sunColor.xyz*direct*0.45)*(0.48+0.52*turbulence);
  }
  radiance+=transmittance*alpha*light;transmittance*=1.0-alpha;
 }
 let fog=1.0-fogAmount(length(center-camera.eye.xyz),max(0.0,(camera.vp*vec4f(center,1.0)).w),camera.fog,camera.fogParams);
 return vec4f(radiance*fog,(1.0-transmittance)*fog);
}
@fragment fn fs(i:Out)->@location(0) vec4f {
 let emitter=emitters[i.emitterIndex];
 let mask=max(0.0,1.0-dot(i.uv,i.uv));
 let style=emitter.projection.w;
 if(style>=8.0){return volume(i,emitter);}
 if(style==4.0||style==5.0){
  let uv=i.uv;let phase=i.detail.x;let seed=i.detail.y*23.0;
  let q=uv*3.0+vec2f(seed,-phase*3.0);
  let n=0.66*noise2(q)+0.34*noise2(q*2.03+vec2f(11.0,7.0));
  let shape=smoothstep(0.0,0.48,mask*(0.5+n)-0.12);
  if(style==4.0){
   let heat=clamp((mask+n-0.35)*(1.0-phase*0.55),0.0,1.0);
   let emission=mix(i.color.rgb*0.32,i.color.rgb*1.45+vec3f(0.5,0.24,0.06),heat);
   return vec4f(emission*i.color.a*shape,0.0);
  }
  // Camera-facing sphere normal approximates light response, not a real volume.
  let right=normalize(vec3f(camera.vp[0].x,camera.vp[1].x,camera.vp[2].x));
  let up=normalize(vec3f(camera.vp[0].y,camera.vp[1].y,camera.vp[2].y));
  let forward=normalize(vec3f(camera.vp[0].w,camera.vp[1].w,camera.vp[2].w));
  let normal=normalize(right*uv.x+up*uv.y-forward*sqrt(max(0.001,mask)));
  let direct=max(0.0,dot(normal,-camera.sun.xyz))*camera.sun.w;
  let light=vec3f(0.16)+camera.ambient.xyz+camera.sunColor.xyz*direct*0.45;
  let alpha=clamp(i.color.a*shape*(0.55+0.45*n),0.0,1.0);
  return vec4f(i.color.rgb*light*alpha,alpha);
 }
 // Alpha zero preserves the existing additive RGB composition, including weather.
 return vec4f(i.color.rgb*i.color.a*mask*mask,0.0);
}`;
export const particlePhase=(time,lifetime)=>((time%lifetime)+lifetime)%lifetime/lifetime;
// Square raster footprint upper estimate (before opaque depth, viewport clipping
// and alpha falloff). Use the nearest possible center depth over the lifetime,
// not the emitter origin alone: an emitter can straddle the camera.
export function particleQuadPixels(width,height,proj,nearestDepth,size,screenSize){
 const scaleX=width*Math.abs(proj[0]),scaleY=height*Math.abs(proj[5]);
 const maxPixels=height*screenSize;
 const factor=Number.isFinite(maxPixels)?maxPixels/Math.max(scaleX,scaleY):0;
 const angular=nearestDepth>0?size/nearestDepth:Infinity;
 const extent=factor>0?Math.min(angular,factor):angular;
 const x=Math.min(width,Math.ceil(extent*scaleX)+2),y=Math.min(height,Math.ceil(extent*scaleY)+2);
 return {pixels:x*y,factor};
}
export function particleScreenLimits(plan,profile){
 const low=profile==='performance'||plan.lodProfile==='performance';
 return low||plan.tier==='small'?[.5,.04]:plan.tier==='large'?[2,.08]:[1,.06];
}
export class ParticleSystem {
 constructor(renderer){this.r=renderer;this.records=new Map();this.active=[];this.maxParticles=null;this.maxScreenCoverage=null;this.maxScreenSize=null;this.stats={particleEmitters:0,particleInstances:0,particleDraws:0,particleCulledEmitters:0,particleBudgetClipped:0,particleBytes:0,particleUploadBytes:0,particleLODClipped:0,particleWindSamples:0,particleWindLODSkipped:0,particleScreenClipped:0,particleEstimatedPixels:0,particleScreenBudgetPixels:0,particleScreenSizeFraction:0};}
 async init(){
  if(this.pipeline)return;
  if(!this.initializing)this.initializing=(async()=>{
   const d=this.r.device,m=d.createShaderModule({label:'Procedural particles',code:particleWGSL});
   const info=await m.getCompilationInfo(),errors=info.messages.filter(x=>x.type==='error');if(errors.length)throw Error(errors.map(x=>x.message).join('\n'));
   const p=await d.createRenderPipelineAsync({label:'Particles',layout:'auto',vertex:{module:m,entryPoint:'vs'},fragment:{module:m,entryPoint:'fs',targets:[{format:'rgba16float',blend:{color:{srcFactor:'one',dstFactor:'one-minus-src-alpha',operation:'add'},alpha:{srcFactor:'zero',dstFactor:'one',operation:'add'}}}]},primitive:{topology:'triangle-list',cullMode:'none'},depthStencil:{format:'depth32float',depthWriteEnabled:false,depthCompare:'less'}});
   if(this.r.disposed)throw Error('Renderer disposed');this.pipeline=p;
  })().finally(()=>{this.initializing=null;});
  await this.initializing;
 }
 async create(actant,options={}){
  if(actant.world!==this.r.world||actant===this.r.world.root||actant.destroyed||actant.getComponent('particles'))throw Error('Invalid particle actant');
  const settings=particleSettings(options);await this.init();
  if(this.r.disposed||actant.destroyed)throw Error('Particle owner disposed');
  return actant.addComponent('particles',{...settings,enabled:options.enabled!==false});
 }
 *emitters(rainCount,splashCount,snowCount){
  for(const type of ['particles','particleSystem'])for(const c of this.r.world.query(type))if(!this.r.renderFilter||this.r.renderFilter(c.actant))yield c;
  if(rainCount){
   this.rain??=particleSettings({count:0,lifetime:2,size:.18,velocity:[0,-10,0],spread:RAIN_SPREAD,acceleration:[0,0,0],color:[.65,.75,.85,.36],seed:843,windResponse:.35,particleLOD:false,windLOD:false});
   this.rain.count=rainCount;yield this.rain;
  }
  if(snowCount){
   this.snow??=particleSettings({count:0,lifetime:10,size:.045,velocity:[0,-2,0],spread:RAIN_SPREAD,acceleration:[0,0,0],color:[.85,.9,1,.5],seed:845,windResponse:.65,particleLOD:false,windLOD:false});
   this.snow.count=snowCount;yield this.snow;
  }
  if(splashCount){
   this.splash??=particleSettings({count:0,lifetime:.2,size:.025,velocity:[0,1,0],spread:[SPLASH_RADIUS,0,SPLASH_RADIUS],acceleration:[0,-10,0],color:[.65,.75,.85,.45],seed:844,particleLOD:false});
   this.splash.count=splashCount;yield this.splash;
  }
 }
 prepare(time){
  const r=this.r,s=this.stats,components=r.world.components.get('particles'),particleSystem=r.world.components.get('particleSystem'),volumes=r.world.components.get('volumeEffect');this.active.length=0;
  const weather=r.environment?.weather?.frame,low=r.resourcePolicy.plan.tier==='small'||(r.lod?.adaptiveProfile??r.lod?.profile)==='performance';
  const processing=r.environment?.weather?.processing;
  let rainCount=Math.floor((weather?.rain??0)*(processing?.rainCount??(low?800:2400))),snowCount=Math.floor((weather?.snow??0)*(processing?.snowCount??(low?400:1200)));
  // Camera-local shelter, sampled at 4 Hz of game time; no per-drop casts.
  s.rainShelterChecks=0;
  if((rainCount||snowCount)&&this.physics&&this.rainShelter!==false){
   if(this.rainShelterTime==null||time<this.rainShelterTime||time-this.rainShelterTime>=.25){
    this.rainShelterTime=time;s.rainShelterChecks=1;
    this.rainSheltered=this.physics.raycastAll(r.cameraF.subarray(16,19),[0,1,0],{maxDistance:2*RAIN_SPREAD[1]}).some(staticHit);
   }
  }else{this.rainShelterTime=null;this.rainSheltered=false;}
  s.rainSheltered=!!this.rainSheltered;if(s.rainSheltered)rainCount=snowCount=0;
  // Small camera-local splash patch: sample a static, nearly horizontal floor at 4 Hz.
  // Keep the sample in absolute coordinates so origin shifts do not move the patch.
  const worldOrigin=r.world.origin,eye=r.cameraF.subarray(16,19);let splashCount=0;
  s.splashChecks=0;s.splashInstances=0;
  if(rainCount>=20&&this.physics&&this.rainSplashes!==false){
   if(this.splashTime==null||time<this.splashTime||time-this.splashTime>=.25){
    this.splashTime=time;s.splashChecks=1;
    const hit=this.physics.raycastAll(eye,[0,-1,0],{maxDistance:2*SPLASH_RADIUS}).find(staticHit);
    this.splashPoint=hit?.normal[1]>=.99?hit.point.map((v,i)=>v+worldOrigin[i]):null;
   }
   if(this.splashPoint&&Math.hypot(eye[0]+worldOrigin[0]-this.splashPoint[0],eye[2]+worldOrigin[2]-this.splashPoint[2])<=SPLASH_RADIUS&&Math.abs(eye[1]+worldOrigin[1]-this.splashPoint[1])<=2*SPLASH_RADIUS)splashCount=Math.floor(rainCount/20);
  }else{this.splashTime=null;this.splashPoint=null;}
  if(!rainCount&&!snowCount)this.rainError=null;
  else if(!this.pipeline&&!this.initializing&&!this.rainError)this.init().catch(error=>{this.rainError=String(error.message??error);});
  if(!particleSystem?.size&&!volumes?.size)this.effectError=null;
  else if(this.effectError)throw Error('VFX pipeline: '+this.effectError);
  else if(!this.pipeline&&!this.initializing)this.init().catch(error=>{this.effectError=String(error.message??error);});
  for(const [c,rec] of this.records)if(c===this.rain?!rainCount:c===this.snow?!snowCount:c===this.splash?!splashCount:!components?.has(c)&&!particleSystem?.has(c)){this.retireBuffer(rec.buffer);this.records.delete(c);}
  Object.assign(s,{particleEmitters:0,particleInstances:0,particleDraws:0,particleCulledEmitters:0,particleBudgetClipped:0,particleUploadBytes:0,particleLODClipped:0,particleWindSamples:0,particleWindLODSkipped:0,particleScreenClipped:0,particleEstimatedPixels:0,particleScreenBudgetPixels:0,particleScreenSizeFraction:0});
  s.rainInstances=0;s.snowInstances=0;s.rainError=this.rainError??null;
  Object.assign(s,{volumeEffects:0,volumeInstances:0,volumeDraws:0,volumeEffectBytes:0,volumeEffectCPUBytes:0,volumeEffectUploadBytes:0,volumeEstimatedPixels:0,volumeBudgetPixels:0,volumeTargetPixels:0,volumeCulled:0,volumeClipped:0,volumeSamples:0});
  if(!this.pipeline||(!components?.size&&!particleSystem?.size&&!volumes?.size&&!rainCount&&!snowCount)){s.particleBytes=this.records.size*PARTICLE_BYTES;this.releaseVolumeBatch();return;}
  const tier=r.resourcePolicy.plan.tier,limit=this.maxParticles??(tier==='small'?8192:tier==='large'?65536:32768);
  if(!Number.isSafeInteger(limit)||limit<0||limit>1000000)throw Error('Invalid particle budget');
  const [defaultCoverage,defaultSize]=particleScreenLimits(r.resourcePolicy.plan,r.lod?.adaptiveProfile??r.lod?.profile);
  const coverage=this.maxScreenCoverage??defaultCoverage,screenSize=this.maxScreenSize??defaultSize;
  if(!(coverage===Infinity||Number.isFinite(coverage)&&coverage>=0&&coverage<=100)||!(screenSize===Infinity||Number.isFinite(screenSize)&&screenSize>0&&screenSize<=1))throw Error('Invalid particle screen budget');
  const screen=Number.isFinite(r.width)&&r.width>0&&Number.isFinite(r.height)&&r.height>0;
  const pixelBudget=screen?Math.floor(r.width*r.height*coverage):Infinity;
  s.particleScreenBudgetPixels=Number.isFinite(pixelBudget)?pixelBudget:null;s.particleScreenSizeFraction=Number.isFinite(screenSize)?screenSize:null;
  for(const c of this.emitters(rainCount,splashCount,snowCount)){
   const rain=c===this.rain,snow=c===this.snow,precip=rain||snow,splash=c===this.splash,p=precip||splash?c:particleSystem?.has(c)?vfxSettings(c):particleSettings(c);if(!p.count)continue;s.particleEmitters++;
   const m=precip?r.cameraF:splash?null:c.actant.transform.update(),j=precip?16:12,origin=splash?this.splashPoint.map((v,i)=>v-worldOrigin[i]+(i===1?.03:0)):[m[j],m[j+1],m[j+2]];
   const wind=r.environment?.wind,windActive=p.windResponse>0&&wind?.frameSettings.enabled;
   const distance=Math.hypot(origin[0]-r.cameraF[16],origin[1]-r.cameraF[17],origin[2]-r.cameraF[18]),projectionScale=r.height*Math.abs(r.proj[5]);
   const ballistic=(precip||splash?Math.hypot(...p.spread)+(splash?Math.hypot(...p.velocity)*p.lifetime:0):(Math.hypot(...p.velocity)+Math.hypot(...p.spread))*p.lifetime)+Math.SQRT2*p.size,halfLife2=.5*p.lifetime**2;
   const baseRadius=ballistic+halfLife2*Math.hypot(...p.acceleration);
   const response=windActive?p.windResponse*effectLODFade(p.windLOD,distance,baseRadius,projectionScale):0;
   if(windActive&&!response)s.particleWindLODSkipped++;
   // Reject conservatively before sampling any local wind zones. Then tighten with the actual acceleration.
   const upper=baseRadius+(response?halfLife2*response*wind.maxSpeed:0);
   const visible=radius=>!r.culling||sphereVisible(r.cameraF.subarray(20,44),origin,radius+1e-4*(1+radius));
   if(!visible(upper)){s.particleCulledEmitters++;continue;}
   if(!Math.floor(p.count*effectLODFade(p.particleLOD,distance,upper,projectionScale))){s.particleLODClipped+=p.count;continue;}
   if(s.particleInstances>=limit){s.particleBudgetClipped+=p.count;continue;}
   if(s.particleEstimatedPixels>=pixelBudget){s.particleScreenClipped+=p.count;continue;}
   let acceleration=p.acceleration,velocity=p.velocity;
   if(response){const v=wind.sample(origin);s.particleWindSamples++;if(precip)velocity=[response*v[0],p.velocity[1],response*v[2]];else acceleration=p.acceleration.map((a,i)=>a+response*v[i]);}
   const radius=ballistic+halfLife2*Math.hypot(...acceleration);
   if(!visible(radius)){s.particleCulledEmitters++;continue;}
   const lodCount=Math.floor(p.count*effectLODFade(p.particleLOD,distance,radius,projectionScale));s.particleLODClipped+=p.count-lodCount;
   const admitted=Math.min(lodCount,limit-s.particleInstances);s.particleBudgetClipped+=lodCount-admitted;if(!admitted)continue;
   let quadPixels=0,screenFactor=0;
   if(screen){
    const f=r.cameraF,x=f[3],y=f[7],z=f[11];
    const centerDepth=x*origin[0]+y*origin[1]+z*origin[2]+f[15];
    const minVelocity=x*p.velocity[0]+y*p.velocity[1]+z*p.velocity[2]-Math.abs(x)*p.spread[0]-Math.abs(y)*p.spread[1]-Math.abs(z)*p.spread[2];
    const minAcceleration=x*acceleration[0]+y*acceleration[1]+z*acceleration[2];
    const nearest=centerDepth+Math.min(0,minVelocity*p.lifetime)+Math.min(0,minAcceleration*halfLife2);
    const q=particleQuadPixels(r.width,r.height,r.proj,precip||splash?0:nearest,p.size,precip||splash?Math.min(screenSize,.025):screenSize);quadPixels=q.pixels;screenFactor=q.factor;
   }
   const count=quadPixels>0?Math.min(admitted,Math.max(0,Math.floor((pixelBudget-s.particleEstimatedPixels)/quadPixels))):admitted;
   s.particleScreenClipped+=admitted-count;if(!count)continue;
   let rec=this.records.get(c);
   if(!rec){
    if(r.resources.bytes+r.resourcePolicy.pendingLODBytes+PARTICLE_BYTES>r.resourcePolicy.plan.trackedTarget){s.particleBudgetClipped+=count;continue;}
    const buffer=r.resources.buffer('particle emitter',PARTICLE_BYTES,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST);
    try{rec={buffer,group:makeGroup(r.device,this.pipeline,0,[buf(r.cameraBuffer),buf(buffer)]),data:new Float32Array(PARTICLE_BYTES/4)};this.records.set(c,rec);}catch(e){r.resources.release(buffer);throw e;}
   }
   // Wrapped absolute-eye offset keeps the volume stationary under camera movement and rebases.
   if(precip)acceleration=origin.map((v,i)=>{const period=2*p.spread[i];return ((v%period+(r.world.origin?.[i]??0)%period)%period+period)%period;});
   const d=rec.data;d.set([...origin,p.size,...velocity,p.lifetime,...p.spread,particlePhase(time,p.lifetime),...acceleration,p.seed,...p.color,r.proj[0],r.proj[5],screenFactor,splash?2:snow?3:rain?1:vfxStyles[p.style]??0]);
   r.device.queue.writeBuffer(rec.buffer,0,d);s.particleUploadBytes+=PARTICLE_BYTES;
   // Use the same view-depth key for every alpha-composited effect.
   const depth=r.cameraF[3]*origin[0]+r.cameraF[7]*origin[1]+r.cameraF[11]*origin[2]+r.cameraF[15];
   this.active.push({rec,count,smoke:p.style==='smoke',distance:depth});s.particleInstances+=count;s.particleEstimatedPixels+=count*quadPixels;if(rain)s.rainInstances=count;if(snow)s.snowInstances=count;if(splash)s.splashInstances=count;
  }
  s.particleDraws=this.active.length;
  s.particleBytes=this.records.size*PARTICLE_BYTES;
  if(volumes?.size)this.prepareVolumes(time);
  // Preserve alpha ordering across volumes AND smoke emitters. Only adjacent
  // volumes are coalesced, so a smoke emitter can split a volume batch.
  if(this.active.some(x=>x.smoke))this.active.sort((a,b)=>Number(b.smoke)-Number(a.smoke)||(a.smoke&&b.smoke?b.distance-a.distance:0));
  this.uploadVolumes();
 }
 retireBuffer(buffer){
  const r=this.r;
  // Real WebGPU queues always expose a fence. GPU doubles have no pending work.
  if(typeof r.device.queue.onSubmittedWorkDone==='function')r.resources.releaseAfterQueue(buffer,console.error);
  else r.resources.release(buffer);
 }
 releaseVolumeBatch(){
  if(this.volumeBatch)this.retireBuffer(this.volumeBatch.buffer);
  this.volumeBatch=null;this.volumeScratch=null;this.volumeOrder=null;this.volumeSwap=null;
 }
 get volumeCPUBytes(){return (this.volumeScratch?.byteLength??0)+(this.volumeOrder?.byteLength??0)+(this.volumeSwap?.byteLength??0);}
 volumeRecordLimit(budget){
  const r=this.r,limits=r.device.limits,existing=this.volumeBatch?.capacity??0;
  const available=Math.max(0,r.resourcePolicy.plan.trackedTarget-r.resources.bytes-r.resourcePolicy.pendingLODBytes);
  // Replacement must fit alongside the old buffer until its fence completes.
  const deviceLimit=Math.floor(Math.min(limits?.maxStorageBufferBindingSize??134217728,limits?.maxBufferSize??268435456)/PARTICLE_BYTES);
  return Math.min(deviceLimit,Math.floor(budget),Math.max(existing,Math.floor(available/PARTICLE_BYTES)));
 }
 volumeRecord(index,limit){
  const floats=PARTICLE_BYTES/4,capacity=(this.volumeScratch?.length??0)/floats;
  if(index>=capacity){
   const next=new Float32Array(Math.min(limit,Math.max(index+1,Math.ceil(capacity*1.25)))*floats);
   if(this.volumeScratch)next.set(this.volumeScratch);
   this.volumeScratch=next;
  }
  return index*floats;
 }
 uploadVolumes(){
  const r=this.r,s=this.stats,count=s.volumeInstances,floats=PARTICLE_BYTES/4;
  if(!count){this.releaseVolumeBatch();return;}
  let batch=this.volumeBatch;
  if(!batch||batch.capacity<count){
   const capacity=Math.min(this.volumeRecordLimit(s.volumeBudgetPixels),Math.max(count,Math.ceil((batch?.capacity??0)*1.25)));
   const buffer=r.resources.buffer('volume effect instances',capacity*PARTICLE_BYTES,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST);
   try{const group=makeGroup(r.device,this.pipeline,0,[buf(r.cameraBuffer),buf(buffer)]);this.volumeBatch={buffer,group,capacity};}
   catch(error){r.resources.release(buffer);throw error;}
   if(batch)this.retireBuffer(batch.buffer);
   batch=this.volumeBatch;
  }
  if(!this.volumeOrder||this.volumeOrder.length<count)this.volumeOrder=new Uint32Array(this.volumeScratch.length/floats);
  let index=0,previousVolume=false;
  for(const item of this.active){
   if(!item.volume){previousVolume=false;continue;}
   this.volumeOrder[item.offset/floats]=index;item.index=index++;
   if(!previousVolume)s.volumeDraws++;
   previousVolume=true;
  }
  // Apply the sorted permutation in place: no second full copy of the
  // instance payload and no copies at all when traversal is already ordered.
  const order=this.volumeOrder,data=this.volumeScratch;
  for(let i=0;i<count;i++)while(order[i]!==i){
   const j=order[i],a=i*floats,b=j*floats,swap=this.volumeSwap??=new Float32Array(floats);
   swap.set(data.subarray(a,a+floats));data.copyWithin(a,b,b+floats);data.set(swap,b);
   order[i]=order[j];order[j]=j;
  }
  r.device.queue.writeBuffer(batch.buffer,0,data.subarray(0,count*floats));
  s.volumeEffectBytes=batch.capacity*PARTICLE_BYTES;
  s.volumeEffectCPUBytes=this.volumeCPUBytes;
  s.volumeEffectUploadBytes=count*PARTICLE_BYTES;
 }
 prepareVolumes(time){
  const r=this.r,s=this.stats,profile=r.lod?.adaptiveProfile??r.volumeQualityProfile??r.lod?.profile??r.resourcePolicy.plan.lodProfile;
  const tier=r.resourcePolicy.plan.tier,quality=tier==='small'?'performance':profile==='quality'?'realistic':profile??'balanced';
  const screen=r.width*r.height;if(!(screen>0))return;
  const target=screen*(quality==='performance'?2:quality==='realistic'?8:4);
  const preferred=volumeSampleCount('performance'),ceiling=Math.max(target,screen*6);
  s.volumeTargetPixels=s.volumeBudgetPixels=target;
  const limit=this.volumeRecordLimit(ceiling),start=this.active.length,candidates=[];
  let totalPixels=0,largest=0;
  for(const c of r.world.query('volumeEffect')){
   if(r.renderFilter&&!r.renderFilter(c.actant))continue;
   s.volumeEffects++;const p=volumeEffectSettings(c);if(!p.density||!p.color[3])continue;
   const m=c.actant.transform.update(),origin=[m[12],m[13],m[14]];
   // For general parent transforms, use conservative radius and true inverse
   // of the three transformed half-extent columns (also supports shear).
   const x=[m[0]*p.size[0],m[1]*p.size[0],m[2]*p.size[0]],y=[m[4]*p.size[1],m[5]*p.size[1],m[6]*p.size[1]],z=[m[8]*p.size[2],m[9]*p.size[2],m[10]*p.size[2]];
   // Gershgorin bound of the Gram matrix: exact for orthogonal axes,
   // conservative for sheared parent transforms.
   const xy=Math.abs(dot(x,y)),xz=Math.abs(dot(x,z)),yz=Math.abs(dot(y,z));
   const xx=dot(x,x),yy=dot(y,y),zz=dot(z,z);if(Math.min(xx,yy,zz)<=1e-16)continue;
   const radius=Math.sqrt(Math.max(xx+xy+xz,yy+xy+yz,zz+xz+yz));
   if(r.culling&&!sphereVisible(r.cameraF.subarray(20,44),origin,radius)){s.volumeCulled++;continue;}
   const f=r.cameraF,depth=f[3]*origin[0]+f[7]*origin[1]+f[11]*origin[2]+f[15];
   const near=r.proj[10]?r.proj[14]/r.proj[10]:0;
   if(depth+radius<=near){s.volumeCulled++;continue;}
   // A sphere crossing the near plane cannot be bounded by its center-plane
   // quad. A negative size selects a viewport proxy, with the same record
   // and pipeline; budget its full coverage before admitting it.
   let size=-1,pixels=screen;
   if(depth>radius+near){
    const cx=f[0]*origin[0]+f[4]*origin[1]+f[8]*origin[2]+f[12],cy=f[1]*origin[0]+f[5]*origin[1]+f[9]*origin[2]+f[13];
    const offAxis=Math.max(Math.abs(cx/(depth*r.proj[0])),Math.abs(cy/(depth*r.proj[5])));
    size=radius*depth/(depth-radius)*(1+offAxis);pixels=particleQuadPixels(r.width,r.height,r.proj,depth,size,Infinity).pixels;
   }
   const requested=p.qualityPreset==='global'?quality:p.qualityPreset;
   const desired=volumeSampleCount(quality==='performance'?'performance':requested);
   const rows=[cross3(y,z),cross3(z,x),cross3(x,y)],det=dot(x,rows[0]);if(Math.abs(det)<1e-12)continue;
   candidates.push({origin,size,rows,det,p,depth,pixels,desired});totalPixels+=pixels;largest=Math.max(largest,pixels);
  }
  // Scale continuity headroom with the largest visible footprint, not the
  // creation order or a fixed number of effects. Never exceed the old ceiling.
  const budget=Math.max(target,Math.min(ceiling,totalPixels*preferred,target+Math.floor((ceiling-target)*largest/screen)));
  const base=totalPixels*preferred<=budget?preferred:1;
  // Only sort admission under pressure. Alpha composition is sorted separately.
  if(totalPixels*preferred>budget||candidates.length>limit)candidates.sort((a,b)=>a.depth-b.depth);
  for(const item of candidates){
   const {origin,size,rows,det,p,depth,pixels,desired}=item;
   if(s.volumeInstances>=limit||s.volumeEstimatedPixels+pixels*base>budget){s.volumeClipped++;continue;}
   const inverse=rows.map(row=>row.map(v=>v/det));
   const offset=this.volumeRecord(s.volumeInstances,limit);
   this.volumeScratch.set([...origin,size,...inverse[0],p.seed,...inverse[1],(time*p.speed)%4096,...inverse[2],p.density,...p.color,r.proj[0],r.proj[5],base,p.shape],offset);
   this.active.push({volume:true,offset,count:1,smoke:true,distance:depth,pixels,desired});s.volumeInstances++;s.volumeEstimatedPixels+=pixels*base;s.volumeSamples+=base;
  }
  // Recover the normal two-sample quality before any higher-profile upgrades.
  // The continuity allowance pays only for these minimum evaluations.
  if(base<preferred)for(let i=start;i<this.active.length;i++){
   const item=this.active[i];if(s.volumeEstimatedPixels+item.pixels>budget)continue;
   this.volumeScratch[item.offset+22]=preferred;s.volumeEstimatedPixels+=item.pixels;s.volumeSamples++;
  }
  s.volumeBudgetPixels=Math.max(target,s.volumeEstimatedPixels);
  for(let samples=preferred;samples<6&&s.volumeEstimatedPixels<target;samples+=2){
   for(let i=start;i<this.active.length;i++){
    const item=this.active[i];if(this.volumeScratch[item.offset+22]!==samples||samples>=item.desired||s.volumeEstimatedPixels+item.pixels*2>target)continue;
    this.volumeScratch[item.offset+22]=samples+2;s.volumeEstimatedPixels+=item.pixels*2;s.volumeSamples+=2;
   }
  }

 }
 draw(pass){
  if(!this.active.length)return;
  pass.setPipeline(this.pipeline);
  for(let i=0;i<this.active.length;){
   const item=this.active[i++];
   if(!item.volume){pass.setBindGroup(0,item.rec.group);pass.draw(6,item.count);continue;}
   let count=1;
   while(i<this.active.length&&this.active[i].volume){count++;i++;}
   pass.setBindGroup(0,this.volumeBatch.group);pass.draw(6,count,0,item.index);
  }
 }
 dispose(){for(const rec of this.records.values())this.r.resources.release(rec.buffer);if(this.volumeBatch)this.r.resources.release(this.volumeBatch.buffer);this.volumeBatch=null;this.volumeScratch=null;this.volumeOrder=null;this.volumeSwap=null;this.records.clear();this.active.length=0;this.pipeline=null;}
}
