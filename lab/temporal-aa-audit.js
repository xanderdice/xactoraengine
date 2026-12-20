import {__xactoraModule} from '../build/xactora-engine.min.js';
const {openProjectGame}=__xactoraModule('src/assets/project-game.js');
import {proceduralSource} from './procedural-source.js';

const PHASES=8,WARMUP=32,SAMPLES=64;
export function summary(values){
 const a=values.filter(Number.isFinite).sort((x,y)=>x-y);
 const mean=a.length?a.reduce((sum,v)=>sum+v,0)/a.length:null;
 const variance=a.length>1?a.reduce((sum,v)=>sum+(v-mean)**2,0)/(a.length-1):null;
 return {samples:a.length,p50:a.length?a[Math.ceil(a.length*.5)-1]:null,
  p95:a.length?a[Math.ceil(a.length*.95)-1]:null,mean,standardError:variance===null?null:Math.sqrt(variance/a.length)};
}
export function timestampSummary(values){
 const s=summary(values),positive=values.filter(v=>Number.isFinite(v)&&v>0);
 const zeroSamples=values.filter(v=>v===0).length,minPositive=positive.length?Math.min(...positive):null;
 // Zero durations are censored by the timer, not zero GPU work. A single
 // occupied positive bin is also insufficient to resolve a speed difference.
 const distinctPositive=new Set(positive).size;
 // GCD of observed integer nanosecond durations is a grid diagnostic,
 // not a claim about the hardware timestamp period.
 const gcd=(a,b)=>{while(b){[a,b]=[b,a%b];}return a;};
 const grid=positive.reduce((n,v)=>gcd(n,Math.round(v*1e6)),0);
 const observedGridMs=grid>0?grid/1e6:null;
 const resolved=s.samples===values.length&&zeroSamples===0&&distinctPositive>1&&
  observedGridMs!==null&&s.mean>=4*observedGridMs;
 return {...s,zeroSamples,minPositive,distinctPositive,observedGridMs,resolved,reason:resolved?null:'missing-or-coarsely-quantized'};
}
const ratio=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&a>0?(b/a-1)*100:null;
export function timestampDelta(a,b){
 if(!a.resolved||!b.resolved)return null;
 // Do not infer small speed changes from quantization or sample variation.
 const uncertainty=Math.max(a.observedGridMs,b.observedGridMs,2*Math.hypot(a.standardError,b.standardError));
 return Math.abs(b.mean-a.mean)>uncertainty?ratio(a.mean,b.mean):null;
}
export function boxReference(source,width,height){
 const out=new Float32Array(width*height*4),stride=width*2*4;
 if(source.length!==out.length*4)throw Error('Expected exact 2x reference dimensions');
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const p=y*2*stride+x*8,q=(y*width+x)*4;
  for(let c=0;c<4;c++)out[q+c]=(source[p+c]+source[p+c+4]+source[p+c+stride]+source[p+c+stride+4])*.25;
 }
 return out;
}
export function imageMAE(a,b){
 if(a.length!==b.length||!a.length||a.length%4)throw Error('Image size mismatch');
 let error=0;for(let i=0;i<a.length;i++)if(i%4!==3)error+=Math.abs(a[i]-b[i]);
 return error/(a.length*.75);
}
// Same paused authoritative scene. Capture on the submitting task; no
// screenshots in timed frames. Wall time includes driver/queue overhead.
async function auditTemporalScene(dense=false){
 const WIDTH=dense?1280:640,HEIGHT=dense?720:360;
 const canvas=document.createElement('canvas');canvas.style.cssText=`width:${WIDTH}px;height:${HEIGHT}px;display:block`;document.body.append(canvas);
 const image=document.createElement('canvas');const ctx=image.getContext('2d',{willReadFrequently:true});
 const row={scope:'Native WebGPU, paused procedural scene; camera-only TAA with output-grid reconstruction. No per-object motion or competitor claim.',
  measurementVersion:3,fixture:dense?'fine geometry + depth layers':'rotated cube',reference:'2x output, AA off, explicit 2x2 area average in display code values; not ground truth path tracing',
  warmupFrames:WARMUP,timedFrames:SAMPLES,imagePhases:PHASES,cases:[]};let game;
 try{
  const source=proceduralSource(),read=source.readScene;
  source.readScene=async(...args)=>{
   const doc=await read(...args),cube=doc.entities.cube;
   cube.rotation=[.14,.27,.31];doc.settings.environment.background.type='solid';doc.settings.environment.background.color=[.07,.12,.2,1];doc.settings.shadows.enabled=false;
   if(dense){
    // Thin silhouettes at several depths exercise subpixel detail and
    // disocclusion while remaining within the normal project schema.
    for(let i=0;i<160;i++){
     const id='detail-'+i,node=structuredClone(cube),layer=Math.floor(i/40),x=(i%40-19.5)*.095;
     Object.assign(node,{resource_id:id,name:id,position:[x,layer*.55-.8,3+layer*.7],scale:[.008+layer*.004,.48,.045],rotation:[0,0,.13*(layer%2?1:-1)]});
     node.components.render.color=layer%2?[.9,.18,.06,1]:[.08,.75,.9,1];
     doc.entities[id]=node;doc.entities[doc.root].children.push(id);
    }
   }
   return doc;
  };
  game=await openProjectGame(canvas,null,{source,systems:{scripts:false,physics:false,animation:false,audio:false}});
  const engine=game.engine,r=engine.renderer,post=r.postprocessing,camera=engine.camera;
  engine.quality.configure({enabled:false});r.setCanvasResolution(WIDTH,HEIGHT);r.profiler.interval=1;
  if(!post.temporal.supported)throw Error(post.temporal.error||'Temporal pipeline not available');
  const copyCanvas=()=>{
   if(image.width!==canvas.width||image.height!==canvas.height){image.width=canvas.width;image.height=canvas.height;}
   ctx.globalCompositeOperation='copy';ctx.drawImage(canvas,0,0);
  };
  const draw=async(capture=false)=>{
   const start=performance.now();r.render(camera);
   if(capture)copyCanvas();
   await engine.device.queue.onSubmittedWorkDone();const wall=performance.now()-start;
   await r.profiler.completion;const s=r.profiler.sample;
   return {cpu:r.stats.cpuSubmitMs,gpu:s?.frame===r.renderSerial?s.gpuMs:null,wall,temporal:r.stats.temporalActive,upscaling:r.stats.temporalUpscaling,history:r.stats.temporalHistoryUsed};
  };
  const pixels=()=>ctx.getImageData(0,0,image.width,image.height).data;
  const capture=async()=>{await draw(true);return pixels();};
  // Capture the authoritative edit's submitting task, not a stationary frame.
  const captureCameraEdit=async(position)=>{
   const render=r.render,own=Object.hasOwn(r,'render');let count=0;
   r.render=function(camera,timing,target){const result=render.call(this,camera,timing,target);if(!target){copyCanvas();count++;}return result;};
   try{await game.editActant('camera',{position});if(count!==1)throw Error('Expected one camera edit presentation');return pixels();}
   finally{if(own)r.render=render;else delete r.render;}
  };
  post.aa.enabled=false;r.setResolutionScale(1);r.setCanvasResolution(WIDTH*2,HEIGHT*2);await draw();
  const reference=boxReference(await capture(),WIDTH,HEIGHT);r.setCanvasResolution(WIDTH,HEIGHT);
  const cases=[['spatialNative','spatial',1],['temporalNative','temporal',1],['temporalReduced','temporal',2/3],['spatialRepeat','spatial',1],['temporalHalfPixels','temporal',Math.SQRT1_2],['temporalHalfDimensions','temporal',.5],['spatialHalfPixels','spatial',Math.SQRT1_2],['spatialHalfDimensions','spatial',.5]];
  for(const [name,mode,scale] of cases){
   post.aa.enabled=true;post.aa.mode=mode;r.setResolutionScale(scale);
   for(let i=0;i<WARMUP;i++)await draw();
   const samples=[];for(let i=0;i<SAMPLES;i++)samples.push(await draw());
   const errors=[],changes=[];let previous=null,first=null;
   for(let i=0;i<PHASES;i++){
    const pixels=await capture();errors.push(imageMAE(pixels,reference));
    if(previous)changes.push(imageMAE(previous,pixels));else first=pixels;
    previous=pixels;
   }
   changes.push(imageMAE(previous,first));
   const stats=r.stats;
   row.cases.push({name,mode,scale,internal:[r.width,r.height],output:[canvas.width,canvas.height],
    cpuSubmitMs:summary(samples.map(x=>x.cpu)),gpuTimestampMs:timestampSummary(samples.map(x=>x.gpu)),
    queueFenceWallMs:summary(samples.map(x=>x.wall)),drawCalls:stats.drawCalls,gpuTrackedBytes:r.resources.bytes,
    temporalBytes:stats.temporalBytes,historySize:[stats.temporalWidth,stats.temporalHeight],upscaleSamples:samples.filter(x=>x.upscaling).length,activeSamples:samples.filter(x=>x.temporal).length,historySamples:samples.filter(x=>x.history).length,
    spatialReferenceMAE:summary(errors).mean,referenceMAEPhases:summary(errors),successiveImageMAE:summary(changes).mean,
    successiveMAEPhases:summary(changes),fallback:stats.temporalFallback});
  }
  const [spatial,temporal,reduced,repeat,halfPixels,halfDimensions]=row.cases;
  row.delta={nativeCPUPercent:ratio(spatial.cpuSubmitMs.mean,temporal.cpuSubmitMs.mean),
   nativeGPUPercent:timestampDelta(spatial.gpuTimestampMs,temporal.gpuTimestampMs),
   reducedGPUPercent:timestampDelta(spatial.gpuTimestampMs,reduced.gpuTimestampMs),
   baselineDriftGPUPercent:timestampDelta(spatial.gpuTimestampMs,repeat.gpuTimestampMs)};
  // Functional gate remains separate from quality: no unsupported speed or
  // visual superiority claim. Report the matched comparisons explicitly.
  row.visualComparison={native:ratio(spatial.spatialReferenceMAE,temporal.spatialReferenceMAE),
   halfPixels:ratio(row.cases[6].spatialReferenceMAE,halfPixels.spatialReferenceMAE),
   halfDimensions:ratio(row.cases[7].spatialReferenceMAE,halfDimensions.spatialReferenceMAE),
   halfPixelsVsNativeSpatial:ratio(spatial.spatialReferenceMAE,halfPixels.spatialReferenceMAE)};
  row.visualTargets={nativeImproves:temporal.spatialReferenceMAE<spatial.spatialReferenceMAE,
   halfPixelsImproves:halfPixels.spatialReferenceMAE<row.cases[6].spatialReferenceMAE,
   halfPixelsMatchesNative:halfPixels.spatialReferenceMAE<=spatial.spatialReferenceMAE,
   halfDimensionsImproves:halfDimensions.spatialReferenceMAE<row.cases[7].spatialReferenceMAE};
  // A quality target can fail while functional correctness passes. Never
  // conflate an image MAE target on one fixture with universal equivalence.
  if(dense){
   const motionWidth=640,motionHeight=360;
   const poses=Array.from({length:8},(_,i)=>[i*.025,0,-3]),references=[];
   post.aa.enabled=false;r.setResolutionScale(1);r.setCanvasResolution(motionWidth*2,motionHeight*2);
   for(const pose of poses){await game.editActant('camera',{position:pose});references.push(boxReference(await capture(),motionWidth,motionHeight));}
   r.setCanvasResolution(motionWidth,motionHeight);r.setResolutionScale(Math.SQRT1_2);
   row.cameraMotion=[];
   for(const mode of ['spatial','temporal']){
    post.aa.enabled=false;await game.editActant('camera',{position:poses[0]});await draw();
    post.aa.enabled=true;post.aa.mode=mode;for(let i=0;i<WARMUP;i++)await draw();
    const errors=[];let historyFrames=0,activeFrames=0;
    for(let i=0;i<poses.length;i++){
     const captured=await captureCameraEdit(poses[i]);errors.push(imageMAE(captured,references[i]));
     historyFrames+=Number(r.stats.temporalHistoryUsed);activeFrames+=Number(r.stats.temporalActive);
    }
    row.cameraMotion.push({mode,scale:Math.SQRT1_2,output:[motionWidth,motionHeight],poses:poses.length,referenceMAE:summary(errors),historyFrames,activeFrames});
   }
   await game.editActant('camera',{position:[0,0,-3]});
   r.setCanvasResolution(WIDTH,HEIGHT);
  }
  post.aa.mode='temporal';r.setResolutionScale(1);for(let i=0;i<4;i++)await draw();
  // Sampling geometry is observational: it must not invalidate a stationary history.
  r.captureGeometry=true;await draw();
  row.geometrySamplingHistory=r.sampleThisFrame&&r.stats.temporalHistoryUsed;
  await draw();row.geometrySamplingRestored=!r.sampleThisFrame&&r.stats.temporalHistoryUsed;
  row.beforeMove=r.stats.temporalHistoryUsed;await game.editActant('cube',{position:[.3,0,3]});row.moveFallback=r.stats.temporalFallback;
  await draw();row.afterMoveHistory=r.stats.temporalHistoryUsed;
  await draw();row.recovered=r.stats.temporalHistoryUsed;await game.editActant('camera',{position:[.1,0,-3]});row.cameraReprojected=r.stats.temporalActive;
  post.aa.mode='spatial';await draw();row.releasedHistory=r.stats.temporalBytes===0&&!r.stats.temporalActive;
  // Exercise both admission tiers without changing the production budget policy.
  r.setResolutionScale(.5);await draw();
  const plan=r.resourcePolicy.plan,budget=plan.trackedTarget,internalCost=r.width*r.height*16+144;
  try{
   plan.trackedTarget=r.resources.bytes+r.resourcePolicy.pendingLODBytes+internalCost;
   post.aa.mode='temporal';await draw();
   const first={limited:r.stats.temporalResolutionLimited,active:r.stats.temporalActive,upscaling:r.stats.temporalUpscaling,bytes:r.stats.temporalBytes,size:[r.stats.temporalWidth,r.stats.temporalHeight]};
   await draw();const reused=r.stats.temporalHistoryUsed;
   plan.trackedTarget=budget;await draw();
   const restored=r.stats.temporalActive&&!r.stats.temporalResolutionLimited&&r.stats.temporalWidth===WIDTH&&r.stats.temporalHeight===HEIGHT&&!r.stats.temporalHistoryUsed;
   row.budgetHistory={...first,reused,restored,passed:first.active&&first.limited&&!first.upscaling&&first.bytes===internalCost&&reused&&restored};
  }finally{plan.trackedTarget=budget;post.aa.mode='spatial';await draw();}
  row.passed=row.cases.every(x=>x.activeSamples===(x.mode==='temporal'?SAMPLES:0)&&
   (x.mode!=='temporal'||x.historySamples>0&&x.historySize[0]===WIDTH&&x.historySize[1]===HEIGHT&&x.temporalBytes===WIDTH*HEIGHT*16+144)&&
   x.upscaleSamples===(x.mode==='temporal'&&x.scale<1?SAMPLES:0)&&x.internal[0]===Math.round(WIDTH*x.scale)&&x.internal[1]===Math.round(HEIGHT*x.scale)&&
   x.output[0]===WIDTH&&x.output[1]===HEIGHT&&x.cpuSubmitMs.samples===SAMPLES&&Number.isFinite(x.spatialReferenceMAE))&&
   (!dense||row.cameraMotion.length===2&&row.cameraMotion.every(x=>x.referenceMAE.samples===8&&Number.isFinite(x.referenceMAE.mean))&&row.cameraMotion[1].activeFrames===8)&&
   row.geometrySamplingHistory&&row.geometrySamplingRestored&&row.beforeMove&&row.moveFallback==='moving-instances'&&!row.afterMoveHistory&&row.recovered&&row.cameraReprojected&&row.releasedHistory&&row.budgetHistory.passed;
 }catch(error){row.passed=false;row.error=String(error.message??error);}
 finally{try{await game?.dispose();row.released=!!game&&game.engine.renderer.resources.bytes===0;}catch(error){row.released=false;row.cleanup=String(error.message??error);}canvas.remove();image.width=image.height=1;}
 row.passed=!!(row.passed&&row.released);return row;
}


export async function auditTemporalAA(){
 const baseline=await auditTemporalScene();
 const dense=await auditTemporalScene(true);
 return {...baseline,dense,passed:baseline.passed&&dense.passed,
  qualityTargetsMet:!!(baseline.visualTargets&&dense.visualTargets&&
   Object.values(baseline.visualTargets).every(Boolean)&&Object.values(dense.visualTargets).every(Boolean))};
}
