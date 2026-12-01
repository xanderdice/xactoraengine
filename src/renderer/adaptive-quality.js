// Optional feedback controller. No GPU readback beyond the existing asynchronous profiler.
// Levels are ceilings relative to the application's own settings, not device classifications.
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
export class QualityPolicy {
 constructor(){this.level=0;this.lastChange=-Infinity;this.reset();}
 reset(){this.over=0;this.under=0;this.lastSample=null;}
 observe({ms,budget,now,source='gpu'}){
  if(!valid(ms)||!valid(budget)||!Number.isFinite(now))return null;
  // Reserve headroom for browser composition and non-GPU work. Frame fallback is one-way.
  const over=ms>budget*(source==='gpu'?.85:1.25),under=source==='gpu'&&ms<budget*.62;
  if(this.lastSample!==null&&(now<=this.lastSample||now-this.lastSample>2500))this.reset();
  this.lastSample=now;this.over=over?this.over+1:0;this.under=under?this.under+1:0;
  const down=this.over>=(source==='gpu'?3:4)&&now-this.lastChange>=3000;
  const up=this.under>=8&&now-this.lastChange>=8000;
  const next=down?Math.min(this.level+1,QUALITY_LEVELS.length-1):up?Math.max(0,this.level-1):this.level;
  if(next===this.level)return null;
  const old=this.level;this.level=next;this.lastChange=now;this.reset();return {from:old,to:next,source,ms,budget,now};
 }
}
export function qualityPlan(renderer,level,{adaptPost=true,adaptShadows=true,adaptLOD=true}={}){
 const tier=QUALITY_LEVELS[level];if(!tier)throw Error('Nivel de calidad inválido');
 const post=renderer.postprocessing,changes=[];
 if(adaptPost&&tier.postLow&&post?.enabled!==false)for(const name of ['ao','bloom','streak','aa']){
  const effect=post?.[name];if(effect?.enabled&&effect.preset!=='manual'&&effect.quality==='high')changes.push(name);
 }
 return {scale:Math.min(renderer.resolutionScale,Math.max(.25,renderer.resolutionScale*tier.scale)),shadowResolution:adaptShadows&&renderer.shadows?.enabled?Math.min(renderer.shadows.resolution,tier.shadowCap):renderer.shadows?.resolution,lodProfile:adaptLOD&&renderer.lod?.enabled&&renderer.lod.mode==='auto'?tier.lod:null,postLow:changes};
}
export class AdaptiveQuality {
 constructor(renderer){this.r=renderer;this.policy=new QualityPolicy();this.enabled=false;this.targetFPS=60;this.adaptPost=true;this.adaptShadows=true;this.adaptLOD=true;this.suspended=0;this.transitions=[];this.signature=[];this.resetSampling();}
 configure({enabled=this.enabled,targetFPS=this.targetFPS,adaptPost=this.adaptPost,adaptShadows=this.adaptShadows,adaptLOD=this.adaptLOD}={}){
  if(!valid(targetFPS)||targetFPS>240||targetFPS<15)throw Error('Objetivo de FPS: 15–240');
  this.enabled=!!enabled;this.targetFPS=targetFPS;this.adaptPost=!!adaptPost;this.adaptShadows=!!adaptShadows;this.adaptLOD=!!adaptLOD;
  this.policy.level=0;this.effectiveTargetFPS=this.targetFPS;this.policy.lastChange=-Infinity;this.transitions=[];this.resetSampling();return this;
 }
 resetSampling(){this.policy.reset();this.minFrame=this.r.renderSerial+1;this.lastFrame=-1;this.nextFallback=0;this.fallback=[];this.signatureValid=false;this.lastSource=null;this.lastMs=null;}
 suspend(){this.suspended++;this.resetSampling();let released=false;return ()=>{if(!released){released=true;this.suspended--;this.resetSampling();}};}
 report(){const active=this.enabled&&!this.suspended;const p=qualityPlan(this.r,active?this.policy.level:0,this);return {enabled:this.enabled,active,level:this.policy.level,targetFPS:this.targetFPS,effectiveTargetFPS:this.effectiveTargetFPS??this.targetFPS,source:active?(this.lastSource??'waiting'):'off',lastMs:this.lastMs,effectiveScale:p.scale,shadowResolution:p.shadowResolution,lodProfile:p.lodProfile??this.r.lod?.profile,postLow:p.postLow,transitions:this.transitions.slice()};}
 // Compare authored values in reusable storage; no transient arrays or joined string per frame.
 settingsChanged(target){
  const r=this.r,a=this.signature;let i=0,changed=!this.signatureValid;
  if(!Object.is(a[i],target))changed=true;a[i++]=target;
  for(const key of SIGNATURE_ROOT){const v=r[key];if(!Object.is(a[i],v))changed=true;a[i++]=v;}
  for(const [group,keys] of SIGNATURE_GROUPS){const obj=r[group];for(const key of keys){const v=obj?.[key];if(!Object.is(a[i],v))changed=true;a[i++]=v;}}
  for(const effect of POST_SIGNATURE_EFFECTS){const obj=r.postprocessing[effect];for(const key of POST_SIGNATURE_FIELDS){const v=obj?.[key];if(!Object.is(a[i],v))changed=true;a[i++]=v;}}
  return changed;
 }
 render(camera,{now=performance.now(),frameTimeMs=null,cpuGameMs=null,fps=0,hidden=false,timing=null}={}){
  const r=this.r,p=r.profiler;
  if(!this.enabled||this.suspended||hidden){if(hidden)this.resetSampling();return r.render(camera,timing);}
  const target=fps>0?Math.min(fps,this.targetFPS):this.targetFPS,budget=1000/target;this.effectiveTargetFPS=target;
  // Settings or viewport edits invalidate old timings. The controller only sees gameplay frames.
  if(this.settingsChanged(target)){this.resetSampling();this.signatureValid=true;}
  let observation=null;
  if(p.supported){
   const s=p.sample;
   if(s&&s.frame>=this.minFrame&&s.frame!==this.lastFrame&&now-s.timestamp>=0&&now-s.timestamp<=2500&&!s.truncated&&valid(s.gpuMs)){
    this.lastFrame=s.frame;observation={ms:s.gpuMs,budget,now,source:'gpu'};
   }
  }else{
   // Without timestamps, only react to repeated missed frame deadlines when measured CPU
   // work is below budget. This is a heuristic, never presented as GPU timing.
   if(valid(frameTimeMs)&&frameTimeMs<=250&&Number.isFinite(cpuGameMs)&&Number.isFinite(r.stats.cpuSubmitMs)&&cpuGameMs+r.stats.cpuSubmitMs<budget*.65)this.fallback.push(frameTimeMs);
   else this.fallback.length=0;
   if(now>=this.nextFallback){this.nextFallback=now+600;if(this.fallback.length>=4){const sorted=this.fallback.sort((a,b)=>a-b);observation={ms:sorted[Math.floor(sorted.length/2)],budget,now,source:'frame-fallback'};}this.fallback=[];}
  }
  if(observation){this.lastSource=observation.source;this.lastMs=observation.ms;const event=this.policy.observe(observation);if(event){this.transitions.push(event);if(this.transitions.length>24)this.transitions.shift();this.minFrame=r.renderSerial+1;this.fallback=[];}}
  const plan=qualityPlan(r,this.policy.level,this),saved={scale:r.resolutionScale,shadow:r.shadows.resolution,lod:r.lod.adaptiveProfile,interval:p.interval};
  // Apply only during regular rendering. Direct render() calls/audits see authored settings.
  // No authored intensity, preset, enabled state, or manual thresholds are modified.
  r.resolutionScale=plan.scale;r.shadows.resolution=plan.shadowResolution;r.lod.adaptiveProfile=plan.lodProfile;
  for(const name of plan.postLow)r.postprocessing[name].quality='low';
  if(p.supported)p.interval=p.interval>0?Math.min(p.interval,600):600;
  try{return r.render(camera,timing);}
  finally{r.resolutionScale=saved.scale;r.shadows.resolution=saved.shadow;r.lod.adaptiveProfile=saved.lod;p.interval=saved.interval;for(const name of plan.postLow)r.postprocessing[name].quality='high';}
 }
}
