import {number,freezeSchema} from '../core/settings-schema.js';
import {DEFAULT_PRESENTATION_FPS} from '../core/clock.js';

// Optional feedback controller. No GPU readback beyond the existing asynchronous profiler.
// Levels are ceilings relative to the application's own settings, not device classifications.
const BASE_QUALITY_LEVEL=0;
const LIGHT_QUALITY_LEVEL=3;
const MIN_QUALITY_LEVEL=4;
const LIGHT_RESOLUTION_SCALE=.75;
const MIN_BEST_EFFORT_RESOLUTION_SCALE=.55;
const MIN_RESOLUTION_SCALE=.25;
// Authored defaults are distinct from the controller's inactive initial state.
export const adaptiveQualityFields=freezeSchema({
    resolutionScale:number(1,MIN_RESOLUTION_SCALE,1),
    minResolutionScale:number(MIN_BEST_EFFORT_RESOLUTION_SCALE,MIN_RESOLUTION_SCALE,1),
    adaptiveQuality:{value:true},
    adaptResolution:{value:true},
    adaptShadows:{value:true},
    adaptLOD:{value:true},
    adaptPost:{value:true}
});
const GPU_DOWNGRADE_RATIO=.85;
const WORKER_DOWNGRADE_RATIO=1;
const FRAME_DOWNGRADE_RATIO=1.25;
const UPGRADE_HEADROOM_RATIO=.62;
const GPU_DOWNGRADE_STREAK=3;
const CPU_DOWNGRADE_STREAK=4;
const UPGRADE_STREAK=8;
const UPGRADE_HEADROOM_FRAMES=180;
const SAMPLE_MAX_AGE_MS=2500;
const DOWNGRADE_COOLDOWN_MS=3000;
const UPGRADE_COOLDOWN_MS=8000;
const MIN_TARGET_FPS=15;
const MAX_TARGET_FPS=240;
// The feedback controller has its own supported target interval, independent of Clock.
export const adaptiveTargetFPS=fps=>Math.min(MAX_TARGET_FPS,Math.max(MIN_TARGET_FPS,fps||DEFAULT_PRESENTATION_FPS));
const FALLBACK_MAX_FRAME_MS=250;
const FALLBACK_CPU_HEADROOM_RATIO=.65;
const FALLBACK_MIN_SAMPLES=4;
const SAMPLE_INTERVAL_MS=600;
const MAX_RECORDED_TRANSITIONS=24;

export const QUALITY_LEVELS=Object.freeze([
 {scale:1,postLow:false,shadowCap:Infinity,lod:null},
 {scale:.90,postLow:true,shadowCap:Infinity,lod:null},
 {scale:.85,postLow:true,shadowCap:Infinity,lod:null},
 {scale:.70,postLow:true,shadowCap:512,lod:'performance'},
 {scale:.50,postLow:true,shadowCap:256,lod:'performance'}
].map(Object.freeze));
const POST_SIGNATURE_EFFECTS=['ao','bloom','streak','flare','vignette','autoExposure','grading','lut','aa','sharpen'];
const POST_SIGNATURE_FIELDS=['enabled','preset','quality','intensity','strength','resolution','radius','length','threshold','mode','look'];
const SIGNATURE_GROUPS=[['canvas',['clientWidth','clientHeight']],['shadows',['enabled','resolution','softness']],['lod',['mode','profile']],['postprocessing',['enabled']]];
const SIGNATURE_ROOT=['pixelRatio','resolutionScale','canvasResolution'];
const valid=v=>Number.isFinite(v)&&v>0;

function nextQualityLevel(level,direction,bestEffort){
 if(direction>0){
  if(bestEffort)return level<LIGHT_QUALITY_LEVEL?LIGHT_QUALITY_LEVEL:MIN_QUALITY_LEVEL;
  return Math.min(level+1,QUALITY_LEVELS.length-1);
 }
 if(direction<0){
  if(bestEffort)return level>LIGHT_QUALITY_LEVEL?LIGHT_QUALITY_LEVEL:BASE_QUALITY_LEVEL;
  return Math.max(BASE_QUALITY_LEVEL,level-1);
 }
 return level;
}

function freshGpuSample(sample,minFrame,now){
 return sample&&sample.frame>=minFrame&&now-sample.timestamp>=0
  &&now-sample.timestamp<=SAMPLE_MAX_AGE_MS&&!sample.truncated&&valid(sample.gpuMs);
}
export class QualityPolicy {
 constructor(){this.level=BASE_QUALITY_LEVEL;this.lastChange=-Infinity;this.reset();}
 reset(){this.over=0;this.under=0;this.lastSample=null;}
 observe({ms,budget,now,source='gpu',bestEffort=false,allowRecovery=true}){
  if(!valid(ms)||!valid(budget)||!Number.isFinite(now))return null;
  // Reserve headroom for browser composition and non-GPU work. Frame fallback is one-way.
  const over=ms>budget*(source==='gpu'?GPU_DOWNGRADE_RATIO:source==='worker'?WORKER_DOWNGRADE_RATIO:FRAME_DOWNGRADE_RATIO),under=source==='gpu'&&ms<budget*UPGRADE_HEADROOM_RATIO;
  if(this.lastSample!==null&&(now<=this.lastSample||now-this.lastSample>SAMPLE_MAX_AGE_MS))this.reset();
  this.lastSample=now;this.over=over?this.over+1:0;this.under=under?this.under+1:0;
  const down=this.over>=(source==='gpu'?GPU_DOWNGRADE_STREAK:CPU_DOWNGRADE_STREAK)&&now-this.lastChange>=DOWNGRADE_COOLDOWN_MS;
  const up=allowRecovery&&this.under>=UPGRADE_STREAK&&now-this.lastChange>=UPGRADE_COOLDOWN_MS;
  const next=nextQualityLevel(this.level,down?1:up?-1:0,bestEffort);
  if(next===this.level)return null;
  const old=this.level;this.level=next;this.lastChange=now;this.reset();return {from:old,to:next,source,ms,budget,now};
 }
}
export function qualityPlan(renderer,level,{adaptPost=true,adaptShadows=true,adaptLOD=true,adaptResolution=true,minResolutionScale=MIN_RESOLUTION_SCALE,bestEffort=false}={}){
 const tier=QUALITY_LEVELS[level];if(!tier)throw Error('Nivel de calidad inválido');
 const post=renderer.postprocessing,changes=[];
 if(adaptPost&&tier.postLow&&post?.enabled!==false)for(const name of ['ao','bloom','streak','aa']){
  const effect=post?.[name];if(effect?.enabled&&effect.preset!=='manual'&&effect.quality==='high')changes.push(name);
 }
 const scale=bestEffort&&level>=LIGHT_QUALITY_LEVEL?(level===LIGHT_QUALITY_LEVEL?LIGHT_RESOLUTION_SCALE:MIN_BEST_EFFORT_RESOLUTION_SCALE):tier.scale;
 return {scale:adaptResolution?Math.min(renderer.resolutionScale,Math.max(minResolutionScale,renderer.resolutionScale*scale)):renderer.resolutionScale,...(bestEffort?{shadowDistanceScale:adaptShadows?scale:1}:{}),shadowResolution:adaptShadows&&renderer.shadows?.enabled?Math.min(renderer.shadows.resolution,tier.shadowCap):renderer.shadows?.resolution,lodProfile:adaptLOD&&renderer.lod?.enabled&&renderer.lod.mode==='auto'?tier.lod:null,postLow:changes};
}
export class AdaptiveQuality {
 constructor(renderer){this.r=renderer;this.policy=new QualityPolicy();this.enabled=false;this.targetFPS=DEFAULT_PRESENTATION_FPS;this.adaptPost=true;this.adaptShadows=true;this.adaptLOD=true;this.adaptResolution=true;this.minResolutionScale=MIN_RESOLUTION_SCALE;this.bestEffort=false;this.suspended=0;this.transitions=[];this.signature=[];this.resetSampling();}
 configure({enabled=this.enabled,targetFPS=this.targetFPS,adaptPost=this.adaptPost,adaptShadows=this.adaptShadows,adaptLOD=this.adaptLOD,adaptResolution=this.adaptResolution,minResolutionScale=this.minResolutionScale,bestEffort=this.bestEffort,lightStart=false}={}){
  if(!valid(targetFPS)||targetFPS>MAX_TARGET_FPS||targetFPS<MIN_TARGET_FPS)throw Error('Objetivo de FPS: 15–240');
  if(!Number.isFinite(minResolutionScale)||minResolutionScale<MIN_RESOLUTION_SCALE||minResolutionScale>1)throw Error('Invalid minimum resolution scale');
  this.enabled=!!enabled;this.targetFPS=targetFPS;this.adaptPost=!!adaptPost;this.adaptShadows=!!adaptShadows;this.adaptLOD=!!adaptLOD;this.adaptResolution=!!adaptResolution;this.minResolutionScale=minResolutionScale;
  this.bestEffort=!!bestEffort;this.policy.level=this.enabled&&this.bestEffort&&lightStart?LIGHT_QUALITY_LEVEL:BASE_QUALITY_LEVEL;this.effectiveTargetFPS=this.targetFPS;this.policy.lastChange=-Infinity;this.transitions=[];this.resetSampling();return this;
 }
 resetSampling(){this.policy.reset();this.headroomFrames=0;this.minFrame=this.r.renderSerial+1;this.lastFrame=-1;this.nextFallback=0;this.fallback=[];this.signatureValid=false;this.lastSource=null;this.lastMs=null;}
 suspend(){this.suspended++;this.resetSampling();let released=false;return ()=>{if(!released){released=true;this.suspended--;this.resetSampling();}};}
 report(){const active=this.enabled&&!this.suspended;const p=qualityPlan(this.r,active?this.policy.level:BASE_QUALITY_LEVEL,this);return {enabled:this.enabled,active,level:this.policy.level,targetFPS:this.targetFPS,effectiveTargetFPS:this.effectiveTargetFPS??this.targetFPS,source:active?(this.lastSource??'waiting'):'off',lastMs:this.lastMs,effectiveScale:p.scale,...(this.bestEffort?{shadowDistanceScale:p.shadowDistanceScale,headroomFrames:this.headroomFrames}:{}),shadowResolution:p.shadowResolution,lodProfile:p.lodProfile??this.r.lod?.profile,postLow:p.postLow,transitions:this.transitions.slice()};}
 // Compare authored values in reusable storage; no transient arrays or joined string per frame.
 settingsChanged(target){
  const r=this.r,a=this.signature;let i=0,changed=!this.signatureValid;
  if(!Object.is(a[i],target))changed=true;a[i++]=target;
  for(const key of SIGNATURE_ROOT){const v=r[key];if(!Object.is(a[i],v))changed=true;a[i++]=v;}
  for(const [group,keys] of SIGNATURE_GROUPS){const obj=r[group];for(const key of keys){const v=obj?.[key];if(!Object.is(a[i],v))changed=true;a[i++]=v;}}
  for(const effect of POST_SIGNATURE_EFFECTS){const obj=r.postprocessing?.[effect];for(const key of POST_SIGNATURE_FIELDS){const v=obj?.[key];if(!Object.is(a[i],v))changed=true;a[i++]=v;}}
  return changed;
 }
 render(camera,{now=performance.now(),frameTimeMs=null,cpuGameMs=null,fps=0,hidden=false,timing=null}={}){
  const r=this.r,p=r.profiler;
  if(!this.enabled||this.suspended||hidden){if(hidden)this.resetSampling();return r.render(camera,timing);}
  const target=fps>0?Math.min(fps,this.targetFPS):this.targetFPS,budget=1000/target;this.effectiveTargetFPS=target;
  // Settings or viewport edits invalidate old timings. The controller only sees gameplay frames.
  if(this.settingsChanged(target)){this.resetSampling();this.signatureValid=true;}
  let observation=p.supported?this.gpuObservation(budget,now):this.fallbackObservation(frameTimeMs,cpuGameMs,budget,now);
  if(this.bestEffort)observation=this.workerObservation(timing,budget,now)??observation;
  if(observation)this.acceptObservation(observation);
  return this.renderWithPlan(camera,timing);
 }
 gpuObservation(budget,now){
  const p=this.r.profiler,s=p.sample;
  if(!s||!(s.frame>=this.minFrame)||s.frame===this.lastFrame||!freshGpuSample(s,this.minFrame,now))return null;
  this.lastFrame=s.frame;
  return {ms:s.gpuMs,budget,now,source:'gpu'};
 }
 fallbackObservation(frameTimeMs,cpuGameMs,budget,now){
  // Without timestamps, react only when measured CPU work is below budget.
  if(valid(frameTimeMs)&&frameTimeMs<=FALLBACK_MAX_FRAME_MS&&Number.isFinite(cpuGameMs)
    &&Number.isFinite(this.r.stats.cpuSubmitMs)&&cpuGameMs+this.r.stats.cpuSubmitMs<budget*FALLBACK_CPU_HEADROOM_RATIO){
   this.fallback.push(frameTimeMs);
  }else this.fallback.length=0;
  if(!(now>=this.nextFallback))return null;
  this.nextFallback=now+SAMPLE_INTERVAL_MS;
  let observation=null;
  if(this.fallback.length>=FALLBACK_MIN_SAMPLES){
   const sorted=this.fallback.sort((a,b)=>a-b);
   observation={ms:sorted[Math.floor(sorted.length/2)],budget,now,source:'frame-fallback'};
  }
  this.fallback=[];
  return observation;
 }
 workerObservation(timing,budget,now){
  const worker=timing?.workerStepP95Ms,p=this.r.profiler,s=p.sample;
  // Never promote from CPU telemetry alone, or from old GPU samples.
  const gpuFresh=p.supported&&freshGpuSample(s,this.minFrame,now);
  const under=gpuFresh&&s.gpuMs<budget*UPGRADE_HEADROOM_RATIO&&valid(worker)&&worker<budget*UPGRADE_HEADROOM_RATIO;
  this.headroomFrames=under?this.headroomFrames+1:0;
  return valid(worker)&&worker>budget?{ms:worker,budget,now,source:'worker'}:null;
 }
 acceptObservation(observation){
  this.lastSource=observation.source;
  this.lastMs=observation.ms;
  const event=this.policy.observe({...observation,bestEffort:this.bestEffort,allowRecovery:!this.bestEffort||this.headroomFrames>=UPGRADE_HEADROOM_FRAMES});
  if(!event)return;
  this.transitions.push(event);
  if(this.transitions.length>MAX_RECORDED_TRANSITIONS)this.transitions.shift();
  this.minFrame=this.r.renderSerial+1;
  this.fallback=[];
  this.headroomFrames=0;
 }
 renderWithPlan(camera,timing){
  const r=this.r,p=r.profiler;
  const plan=qualityPlan(r,this.policy.level,this),shadows=r.shadows,lod=r.lod,saved={scale:r.resolutionScale,shadow:shadows?.resolution,shadowDistanceScale:shadows?.distanceScale,lod:lod?.adaptiveProfile,interval:p.interval};
  // Apply only during regular rendering. Direct render() calls/audits see authored settings.
  // No authored intensity, preset, enabled state, or manual thresholds are modified.
  r.resolutionScale=plan.scale;if(shadows){shadows.resolution=plan.shadowResolution;if(this.bestEffort)shadows.distanceScale=plan.shadowDistanceScale;}if(lod)lod.adaptiveProfile=plan.lodProfile;
  for(const name of plan.postLow)r.postprocessing[name].quality='low';
  if(p.supported)p.interval=p.interval>0?Math.min(p.interval,SAMPLE_INTERVAL_MS):SAMPLE_INTERVAL_MS;
  try{return r.render(camera,timing);}
  finally{r.resolutionScale=saved.scale;if(shadows){shadows.resolution=saved.shadow;if(this.bestEffort)shadows.distanceScale=saved.shadowDistanceScale;}if(lod)lod.adaptiveProfile=saved.lod;p.interval=saved.interval;for(const name of plan.postLow)r.postprocessing[name].quality='high';}
 }
}
