import {openProjectGame} from '../src/assets/project-game.js';
import {proceduralSource} from './procedural-source.js';

const summary=values=>{const a=values.filter(Number.isFinite).sort((x,y)=>x-y);return {samples:a.length,p50:a.length?a[Math.ceil(a.length*.5)-1]:null,p95:a.length?a[Math.ceil(a.length*.95)-1]:null};};
const difference=(a,b)=>{let error=0;for(let i=0;i<a.length;i++)if(i%4!==3)error+=Math.abs(a[i]-b[i]);return error/(a.length*.75);};
const ratio=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&a>0?(b/a-1)*100:null;
// Same paused authoritative scene and renderer; no screenshot readback in
// timed samples. Fence wall time includes driver/queue overhead, not just GPU.
export async function auditTemporalAA(){
 const canvas=document.createElement('canvas');canvas.style.cssText='width:640px;height:360px;display:block';document.body.append(canvas);
 const image=document.createElement('canvas');image.width=640;image.height=360;const ctx=image.getContext('2d',{willReadFrequently:true});ctx.globalCompositeOperation='copy';
 const row={scope:'Native WebGPU on one paused procedural scene, direct rendering at fixed settings. Camera-only temporal AA, spatial upscale at reduced internal resolution; not a third-party comparison, per-object motion or temporal super-resolution.',cases:[]};let game;
 try{
  const source=proceduralSource(),read=source.readScene;source.readScene=async(...args)=>{const doc=await read(...args);doc.entities.cube.rotation=[.14,.27,.31];doc.settings.environment.background.type='solid';doc.settings.environment.background.color=[.07,.12,.2,1];doc.settings.shadows.enabled=false;return doc;};
  game=await openProjectGame(canvas,null,{source,systems:{scripts:false,physics:false,animation:false,audio:false}});
  const engine=game.engine,r=engine.renderer,post=r.postprocessing,camera=engine.camera;engine.quality.configure({enabled:false});r.setCanvasResolution(640,360);r.profiler.interval=1;
  if(!post.temporal.supported)throw Error(post.temporal.error||'Temporal pipeline not available');
  const draw=async(capture=false)=>{const start=performance.now();r.render(camera);if(capture)ctx.drawImage(canvas,0,0,640,360);await engine.device.queue.onSubmittedWorkDone();const wall=performance.now()-start;await r.profiler.completion;const s=r.profiler.sample;return {cpu:r.stats.cpuSubmitMs,gpu:s?.frame===r.renderSerial?s.gpuMs:null,wall,temporal:r.stats.temporalActive,history:r.stats.temporalHistoryUsed};};
  const capture=async()=>{await draw(true);return ctx.getImageData(0,0,640,360).data;};
  post.aa.enabled=false;r.setCanvasResolution(1280,720);await draw();const reference=await capture();r.setCanvasResolution(640,360);
  for(const [name,mode,scale] of [['spatialNative','spatial',1],['temporalNative','temporal',1],['temporalReduced','temporal',2/3],['spatialRepeat','spatial',1],['temporalHalfPixels','temporal',Math.SQRT1_2],['temporalHalfDimensions','temporal',.5]]){
   post.aa.enabled=true;post.aa.mode=mode;r.setResolutionScale(scale);
   for(let i=0;i<8;i++)await draw();
   const samples=[];for(let i=0;i<16;i++)samples.push(await draw());
   const a=await capture(),b=await capture();const stats=r.stats;
   row.cases.push({name,mode,scale,internal:[r.width,r.height],output:[canvas.width,canvas.height],cpuSubmitMs:summary(samples.map(x=>x.cpu)),gpuTimestampMs:summary(samples.map(x=>x.gpu)),queueFenceWallMs:summary(samples.map(x=>x.wall)),drawCalls:stats.drawCalls,gpuTrackedBytes:r.resources.bytes,temporalBytes:stats.temporalBytes,activeSamples:samples.filter(x=>x.temporal).length,historySamples:samples.filter(x=>x.history).length,spatialReferenceMAE:difference(b,reference),successiveImageMAE:difference(a,b),fallback:stats.temporalFallback});
  }
  const [spatial,temporal,reduced,repeat,halfPixels,halfDimensions]=row.cases;
  row.delta={nativeCPUPercent:ratio(spatial.cpuSubmitMs.p50,temporal.cpuSubmitMs.p50),nativeGPUPercent:ratio(spatial.gpuTimestampMs.p50,temporal.gpuTimestampMs.p50),reducedGPUPercent:ratio(spatial.gpuTimestampMs.p50,reduced.gpuTimestampMs.p50),baselineDriftGPUPercent:ratio(spatial.gpuTimestampMs.p50,repeat.gpuTimestampMs.p50)};
  // Move geometry via the Worker API: history is never trusted across an
  // untracked object transform. Moving the camera does not change geometry.
  post.aa.mode='temporal';r.setResolutionScale(1);for(let i=0;i<4;i++)await draw();
  row.beforeMove=r.stats.temporalHistoryUsed;await game.editActant('cube',{position:[.3,0,3]});row.moveFallback=r.stats.temporalFallback;await draw();row.afterMoveHistory=r.stats.temporalHistoryUsed;
  await draw();row.recovered=r.stats.temporalHistoryUsed;await game.editActant('camera',{position:[.1,0,-3]});row.cameraReprojected=r.stats.temporalActive;
  post.aa.mode='spatial';await draw();row.releasedHistory=r.stats.temporalBytes===0&&!r.stats.temporalActive;
  row.passed=temporal.activeSamples===16&&temporal.historySamples>0&&reduced.activeSamples===16&&reduced.historySamples>0&&halfPixels.activeSamples===16&&halfDimensions.activeSamples===16&&row.cases.every(x=>x.internal[0]===Math.round(640*x.scale)&&x.internal[1]===Math.round(360*x.scale)&&x.output[0]===640&&x.output[1]===360)&&spatial.activeSamples===0&&row.beforeMove&&row.moveFallback==='moving-instances'&&!row.afterMoveHistory&&row.recovered&&row.cameraReprojected&&row.releasedHistory&&row.cases.every(x=>x.cpuSubmitMs.samples===16&&Number.isFinite(x.spatialReferenceMAE));
 }catch(error){row.passed=false;row.error=String(error.message??error);}
 finally{try{await game?.dispose();row.released=!!game&&game.engine.renderer.resources.bytes===0;}catch(error){row.released=false;row.cleanup=String(error.message??error);}canvas.remove();image.width=image.height=1;}
 row.passed=!!(row.passed&&row.released);return row;
}
