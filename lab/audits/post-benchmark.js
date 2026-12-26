// Controlled A/B test. Timestamp span includes GPU gaps, not browser display latency.
export function summarizeSamples(values){
 if(!values.length||values.some(v=>!Number.isFinite(v)||v<0))throw Error('Muestras de tiempo inválidas');
 const sorted=[...values].sort((a,b)=>a-b),n=sorted.length;
 return {samples:n,p50:n%2?sorted[n>>1]:(sorted[n/2-1]+sorted[n/2])/2,p95:sorted[Math.ceil(n*.95)-1],min:sorted[0],max:sorted[n-1]};
}
// Shared serialized audit-only wait; never called in the gameplay loop.
export async function waitForGPUProfile(r){
 const p=r.profiler;await r.device.queue.onSubmittedWorkDone();const start=performance.now();
 while(p.pending){if(performance.now()-start>5000)throw Error('Tiempo de espera de timestamp agotado');await new Promise(resolve=>setTimeout(resolve,1));}
}
const effects=['ao','bloom','streak','flare','vignette','autoExposure','grading','lut','aa','sharpen'];
export async function benchmarkPost(engine,camera,{samples=48,resume=()=>engine.startPreview()}={}){
 const r=engine.renderer,post=r.postprocessing,p=r.profiler;
 if(!p.supported)throw Error('La GPU no ofrece timestamp-query; FPS no sustituye tiempos GPU.');
 if(!post.available)throw Error(post.error||'Postprocessing no disponible');
 if(!Number.isInteger(samples)||samples<4||samples>60||samples%2)throw Error('Cantidad de muestras par entre 4 y 60');
 const saved={running:engine.running,interval:p.interval,metrics:r.geometryMetricsInterval,enabled:post.enabled,debug:post.debug,lodDebug:r.lod.debug,settings:effects.filter(k=>post[k]).map(k=>[k,Object.fromEntries(Object.keys(k==='lut'?{enabled:0,intensity:0,preset:0,resolution:0,look:0}:post[k]).map(prop=>[prop,post[k][prop]]))])};
 const restore=()=>{for(const [k,settings] of saved.settings)Object.assign(post[k],settings);};
 const wait=()=>waitForGPUProfile(r);
 const modes=['off','performance','current'],records=Object.fromEntries(modes.map(mode=>[mode,[]]));
 const configure=mode=>{restore();post.lastAdaptTime=null;post.enabled=mode!=='off';if(mode==='performance')post.preset('performance');};
 engine.stop();r.geometryMetricsInterval=0;post.debug='none';r.lod.debug=false;
 try{
  await wait();r.resize();const width=r.width,height=r.height,outputWidth=r.canvas.width,outputHeight=r.canvas.height;
  let sceneRevision=null,bakes=null;
  // Warm up after each switch. Reverse order on the second block to reduce order bias.
  for(const order of [modes,[...modes].reverse()])for(const mode of order){
   configure(mode);p.interval=0;
   for(let i=0;i<4;i++){r.render(camera);await wait();}
   if(sceneRevision===null){sceneRevision=r.world.revision;bakes=r.impostors.baked;}
   if(r.world.revision!==sceneRevision||r.impostors.baked!==bakes||r.impostors.pending.size)throw Error('La escena cambió o aún está generando impostores; repetí la auditoría con los assets listos.');
   p.interval=1;
   for(let i=0;i<samples/2;i++){
    p.last=-Infinity;r.render(camera);const frame=r.renderSerial;const cpu=r.stats.cpuSubmitMs,postBytes=r.stats.postBytes,flags=r.stats.postFlags,draws=r.stats.postDrawCalls,dispatches=r.stats.postDispatches;
    await wait();const s=p.sample;
    if(s?.frame!==frame||s.gpuMs==null||s.truncated)throw Error('Muestra GPU incompleta: '+(p.error??frame));
    if(r.world.revision!==sceneRevision||r.impostors.baked!==bakes)throw Error('La escena cambió durante la auditoría');
    if(r.width!==width||r.height!==height||r.canvas.width!==outputWidth||r.canvas.height!==outputHeight)throw Error('Resolución cambió durante auditoría');
    records[mode].push({gpu:s.gpuMs,cpu,postBytes,flags,draws,dispatches,aoMode:r.stats.aoMode,passes:s.passes});
   }
  }
  const result={render:[width,height],output:[outputWidth,outputHeight],resolutionScale:r.resolutionScale,mode:'paused, warmed, serialized GPU submissions',effects:Object.fromEntries(saved.settings.map(([k,v])=>[k,v.enabled])),profiles:{}};
  for(const mode of modes){const a=records[mode],keys=[...new Set(a.flatMap(v=>Object.keys(v.passes)))];result.profiles[mode]={gpuMs:summarizeSamples(a.map(v=>v.gpu)),cpuSubmitMs:summarizeSamples(a.map(v=>v.cpu)),postBytes:Math.max(...a.map(v=>v.postBytes)),flags:a.at(-1).flags,aoMode:a.at(-1).aoMode??null,draws:a.at(-1).draws,dispatches:a.at(-1).dispatches,passesP50:Object.fromEntries(keys.map(k=>[k,summarizeSamples(a.map(v=>v.passes[k]??0)).p50]))};}
  const baseline=result.profiles.off.gpuMs.p50;for(const mode of modes.slice(1)){const t=result.profiles[mode];t.deltaMs=t.gpuMs.p50-baseline;t.deltaPercent=baseline>0?100*t.deltaMs/baseline:null;t.budget60Percent=t.gpuMs.p95/16.6666667*100;t.budget30Percent=t.gpuMs.p95/33.3333333*100;t.budgetMetric='p95';t.budget60P50Percent=t.gpuMs.p50/16.6666667*100;t.budget30P50Percent=t.gpuMs.p50/33.3333333*100;}
  return result;
 }finally{restore();post.enabled=saved.enabled;post.debug=saved.debug;r.lod.debug=saved.lodDebug;r.geometryMetricsInterval=saved.metrics;p.interval=saved.interval;if(saved.running)resume();}
}
