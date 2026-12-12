import {CAMERA_TYPE,fogWGSL} from './fog.js';
import {buf,makeGroup} from '../gpu/bindings.js';
import {sphereVisible} from '../core/math.js';
import {effectLOD,effectLODFade} from './wind.js';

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
@group(0) @binding(1) var<uniform> emitter:Emitter;
fn random(x:u32)->f32 {
 var h=x; h=(h^(h>>16u))*0x7feb352du; h=(h^(h>>15u))*0x846ca68bu; h=h^(h>>16u);
 return f32(h>>8u)*(1.0/16777216.0);
}
struct Out { @builtin(position) position:vec4f, @location(0) uv:vec2f, @location(1) color:vec4f }
@vertex fn vs(@builtin(vertex_index) vertex:u32,@builtin(instance_index) index:u32)->Out {
 let corners=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(-1,1),vec2f(-1,1),vec2f(1,-1),vec2f(1,1));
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
 if(emitter.projection.z>0.0){size=min(size,max(0.0,clip.w)*emitter.projection.z);}
 var corner=uv;
 if(rain){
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
 var out:Out;out.position=clip;out.uv=uv;out.color=vec4f(emitter.color.rgb,emitter.color.a*fade*fog*edgeFade);return out;
}
@fragment fn fs(i:Out)->@location(0) vec4f {
 let mask=max(0.0,1.0-dot(i.uv,i.uv));
 return vec4f(i.color.rgb*i.color.a*mask*mask,0.0);
}`;
const vector=(v,n,min=-1e4,max=1e4)=>{
 if(!v||v.length!==n||!Array.from(v).every(x=>Number.isFinite(x)&&x>=min&&x<=max))throw Error('Invalid particle vector');return Array.from(v);
};
export function particleSettings(o={}){
 const {count=1024,lifetime=2,size=.05,seed=1,velocity=[0,1,0],spread=[1,1,1],acceleration=[0,-1,0],windResponse=0,windLOD='auto',particleLOD='auto',color=[1,.6,.2,.7]}=o;
 if(!Number.isSafeInteger(count)||count<0||count>1000000||!Number.isFinite(lifetime)||lifetime<.001||lifetime>3600||!Number.isFinite(size)||size<=0||size>1000||!Number.isSafeInteger(seed)||seed<0||seed>16777215||!Number.isFinite(windResponse)||windResponse<0||windResponse>10)throw Error('Invalid particle settings');
 const rgba=vector(color,4,0,64);if(rgba[3]>1)throw Error('Invalid particle alpha');
 return {count,lifetime,size,seed,windResponse,windLOD:effectLOD(windLOD),particleLOD:effectLOD(particleLOD),velocity:vector(velocity,3),spread:vector(spread,3,0),acceleration:vector(acceleration,3),color:rgba};
}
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
   const p=await d.createRenderPipelineAsync({label:'Additive particles',layout:'auto',vertex:{module:m,entryPoint:'vs'},fragment:{module:m,entryPoint:'fs',targets:[{format:'rgba16float',blend:{color:{srcFactor:'one',dstFactor:'one',operation:'add'},alpha:{srcFactor:'zero',dstFactor:'one',operation:'add'}}}]},primitive:{topology:'triangle-list',cullMode:'none'},depthStencil:{format:'depth32float',depthWriteEnabled:false,depthCompare:'less'}});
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
  for(const c of this.r.world.query('particles'))if(!this.r.renderFilter||this.r.renderFilter(c.actant))yield c;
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
  const r=this.r,s=this.stats,components=r.world.components.get('particles');this.active.length=0;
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
  for(const [c,rec] of this.records)if(c===this.rain?!rainCount:c===this.snow?!snowCount:c===this.splash?!splashCount:!components?.has(c)){r.resources.release(rec.buffer);this.records.delete(c);}
  Object.assign(s,{particleEmitters:0,particleInstances:0,particleDraws:0,particleCulledEmitters:0,particleBudgetClipped:0,particleUploadBytes:0,particleLODClipped:0,particleWindSamples:0,particleWindLODSkipped:0,particleScreenClipped:0,particleEstimatedPixels:0,particleScreenBudgetPixels:0,particleScreenSizeFraction:0});
  s.rainInstances=0;s.snowInstances=0;s.rainError=this.rainError??null;
  if(!this.pipeline||(!components?.size&&!rainCount&&!snowCount)){s.particleBytes=this.records.size*PARTICLE_BYTES;return;}
  const tier=r.resourcePolicy.plan.tier,limit=this.maxParticles??(tier==='small'?8192:tier==='large'?65536:32768);
  if(!Number.isSafeInteger(limit)||limit<0||limit>1000000)throw Error('Invalid particle budget');
  const [defaultCoverage,defaultSize]=particleScreenLimits(r.resourcePolicy.plan,r.lod?.adaptiveProfile??r.lod?.profile);
  const coverage=this.maxScreenCoverage??defaultCoverage,screenSize=this.maxScreenSize??defaultSize;
  if(!(coverage===Infinity||Number.isFinite(coverage)&&coverage>=0&&coverage<=100)||!(screenSize===Infinity||Number.isFinite(screenSize)&&screenSize>0&&screenSize<=1))throw Error('Invalid particle screen budget');
  const screen=Number.isFinite(r.width)&&r.width>0&&Number.isFinite(r.height)&&r.height>0;
  const pixelBudget=screen?Math.floor(r.width*r.height*coverage):Infinity;
  s.particleScreenBudgetPixels=Number.isFinite(pixelBudget)?pixelBudget:null;s.particleScreenSizeFraction=Number.isFinite(screenSize)?screenSize:null;
  for(const c of this.emitters(rainCount,splashCount,snowCount)){
   const rain=c===this.rain,snow=c===this.snow,precip=rain||snow,splash=c===this.splash,p=precip||splash?c:particleSettings(c);if(!p.count)continue;s.particleEmitters++;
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
    const buffer=r.resources.buffer('particle emitter',PARTICLE_BYTES,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);
    try{rec={buffer,group:makeGroup(r.device,this.pipeline,0,[buf(r.cameraBuffer),buf(buffer)]),data:new Float32Array(PARTICLE_BYTES/4)};this.records.set(c,rec);}catch(e){r.resources.release(buffer);throw e;}
   }
   // Wrapped absolute-eye offset keeps the volume stationary under camera movement and rebases.
   if(precip)acceleration=origin.map((v,i)=>{const period=2*p.spread[i];return ((v%period+(r.world.origin?.[i]??0)%period)%period+period)%period;});
   const d=rec.data;d.set([...origin,p.size,...velocity,p.lifetime,...p.spread,particlePhase(time,p.lifetime),...acceleration,p.seed,...p.color,r.proj[0],r.proj[5],screenFactor,splash?2:snow?3:Number(rain)]);
   r.device.queue.writeBuffer(rec.buffer,0,d);s.particleUploadBytes+=PARTICLE_BYTES;
   this.active.push({rec,count});s.particleInstances+=count;s.particleEstimatedPixels+=count*quadPixels;if(rain)s.rainInstances=count;if(snow)s.snowInstances=count;if(splash)s.splashInstances=count;
  }
  s.particleDraws=this.active.length;s.particleBytes=this.records.size*PARTICLE_BYTES;
 }
 draw(pass){if(!this.active.length)return;pass.setPipeline(this.pipeline);for(const {rec,count} of this.active){pass.setBindGroup(0,rec.group);pass.draw(6,count);}}
 dispose(){for(const rec of this.records.values())this.r.resources.release(rec.buffer);this.records.clear();this.active.length=0;this.pipeline=null;}
}
