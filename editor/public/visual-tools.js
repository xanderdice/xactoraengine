import {engineAPI} from './engine-api.js';
import {properties,formatBytes} from './panel-tools.js';
// Pan and zoom the already decoded raster. No further decoding or GPU work.
export function mountRasterPreview(host,canvas){
    const surface=host.ownerDocument.createElement('div');surface.className='preview-surface';surface.tabIndex=0;surface.setAttribute('aria-label','Previsualización: rueda zoom, arrastre desplaza, doble clic restablece');surface.append(canvas);host.append(surface);
    let zoom=1,x=0,y=0,drag=null;const apply=()=>{canvas.style.transform=`translate(${x}px,${y}px) scale(${zoom})`;};const reset=()=>{zoom=1;x=y=0;apply();};
    surface.addEventListener('wheel',e=>{e.preventDefault();zoom=Math.max(1,Math.min(8,zoom*Math.exp(-e.deltaY*.002)));if(zoom===1)x=y=0;apply();},{passive:false});
    surface.onpointerdown=e=>{if(e.button!==0||zoom===1)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY};surface.setPointerCapture(e.pointerId);};surface.onpointermove=e=>{if(drag?.id!==e.pointerId)return;x+=e.clientX-drag.x;y+=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;apply();};
    for(const name of ['pointerup','pointercancel','lostpointercapture'])surface.addEventListener(name,e=>{if(drag?.id===e.pointerId)drag=null;});surface.ondblclick=reset;surface.onkeydown=e=>{if(e.key==='Escape')reset();};return surface;
}
const ms=n=>Number.isFinite(n)?n.toFixed(3):'—';
// Match the game's fixed-resolution layout. The canvas box, not just its
// bitmap, is fitted so the existing input/gizmo coordinates stay aligned.
export function configureViewportLayout(canvas,resolution){
    const host=canvas.parentElement;
    if(resolution){host.dataset.aspect='';host.style.setProperty('--aspect',resolution[0]/resolution[1]);}
    else{delete host.dataset.aspect;host.style.removeProperty('--aspect');}
}
// Project presentation settings are shared with the packaged runtime. Only
// the canvas layout belongs to the editor.
export function applyViewportQuality(engine,canvas,settings){
    engineAPI.applyPresentationQuality(engine,settings);
    configureViewportLayout(canvas,settings.resolution??null);
}
// Only display the engine's completed indirect-count readback, never totals
// from the scene or an estimate from draw calls. A sample is not a GPU query
// for the currently displayed frame, nor a total count across all render passes.
export function geometryStatDisplay(renderer,now,minFrame=0,language='es'){
    const g=renderer.geometryMetrics,age=now-(g?.timestamp??-Infinity),en=language==='en';
    const unavailable=renderer.geometryMetricsError??(en?'No recent GPU geometry sample':'Sin muestra GPU reciente');
    if(renderer.geometryMetricsError||!g||!Number.isSafeInteger(g.frame)||g.frame<minFrame||!Number.isFinite(age)||age<0||age>2500||!Number.isSafeInteger(g.submittedTriangles)||g.submittedTriangles<0)return {triangles:'—',draws:'—',rejected:'—',lodInstances:'—',lodSaved:'—',impostors:'—',impostorSaved:'—',title:unavailable};
    const number=n=>n.toLocaleString(en?'en-US':'es-AR'),on=v=>v?(en?'on':'activo'):(en?'off':'inactivo');
    const title=en?`Scene mesh submission sample, frame ${g.frame}, ${Math.round(age)} ms ago. Frustum/culling: ${on(g.culling)}; Hi-Z: ${on(g.hiZ??g.occlusion)}. Occlusion rejected: ${g.occlusionRejected??'—'} instances. Excludes extra passes and helpers.`:`Muestra de geometría de escena, frame ${g.frame}, hace ${Math.round(age)} ms. Culling: ${on(g.culling)}; Hi-Z: ${on(g.hiZ??g.occlusion)}. Oclusión: ${g.occlusionRejected??'—'} instancias descartadas. No incluye pases adicionales ni ayudas.`;
    const count=n=>Number.isSafeInteger(n)&&n>=0?number(n):'—';
    const lod=en?'LOD instances':'Instancias LOD',saved=en?'LOD triangles saved':'Triángulos LOD ahorrados',impostors=en?'Impostor instances':'Instancias impostor',impostorSaved=en?'Impostor triangles saved':'Triángulos impostor ahorrados';
    return {triangles:number(g.submittedTriangles),draws:count(g.nonEmptyMeshDraws),rejected:count(g.occlusionRejected),lodInstances:count(Array.isArray(g.lodInstances)?g.lodInstances.reduce((a,b)=>a+b,0):g.lodInstances),lodSaved:count(g.lodTrianglesSaved),impostors:count(g.impostorInstances),impostorSaved:count(g.impostorTrianglesSaved),title:title+` ${lod}: ${count(Array.isArray(g.lodInstances)?g.lodInstances.reduce((a,b)=>a+b,0):g.lodInstances)}; ${saved}: ${count(g.lodTrianglesSaved)}; ${impostors}: ${count(g.impostorInstances)}; ${impostorSaved}: ${count(g.impostorTrianglesSaved)}; LOD0/1/2/3: ${(g.lodInstances??[]).join('/')}.`};
}
// Read the latest renderer counters; never enable an effect or allocate GPU work here.
export function graphicsDiagnostics(stats={},quality={}){
    const fields=['temporalSupported','temporalActive','temporalHistoryUsed','temporalUpscaling','temporalResolutionLimited','temporalBytes','temporalFallback','temporalError','opaqueBundleUsed','opaqueBundleRebuilt','visibilityDispatches','visibilityCachedBatches','aoMode','giActive','giSamples','giBudgetDenied','volumeActive','volumeSteps','volumeBudgetDenied'];
    const report=Object.fromEntries(fields.map(key=>[key,stats[key]??null]));
    report.temporalHistorySize=Number.isInteger(stats.temporalWidth)&&stats.temporalWidth>0&&Number.isInteger(stats.temporalHeight)&&stats.temporalHeight>0?[stats.temporalWidth,stats.temporalHeight]:null;
    report.adaptiveSource=quality.source??null;
    report.effectiveScale=quality.effectiveScale??null;
    report.postCaps=quality.postCaps??null;
    return report;
}
// Explicit profiler sample; the compact viewport uses the renderer's opt-in sampling.

export async function renderProfiler(host,engine,editor={}){
    const r=engine.renderer,geometry=await r.measureGeometry(),report={scope:'Engine-accounted resources and sampled GPU time; not physical VRAM or display FPS',memory:engine.memoryReport(),pipeline:engine.framePipelineReport(),geometry,quality:engine.quality.report(),gpuTiming:r.stats?.gpuTiming??null,inventory:r.resources.inventory(),cpu:r.cpuProfiler.report(),editor};
    report.graphics=graphicsDiagnostics(r.stats,report.quality);
    host.replaceChildren();properties(host,'Render',{Frame:ms(engine.frameTimeMs),'CPU envío ms':ms(r.stats?.cpuSubmitMs),'GPU muestra ms':ms(report.gpuTiming?.gpuMs),'Draw calls':r.stats?.drawCalls,'Draws de malla':geometry?.nonEmptyMeshDraws,'Instancias registradas':geometry?.registeredInstances,'Instancias visibles':geometry?.visibleInstances,'Triángulos enviados':geometry?.submittedTriangles,'Frustum':geometry?.frustumRejected,'Oclusión':geometry?.occlusionRejected,'LOD0 / LOD1 / LOD2 / LOD3 (GPU)':geometry?.lodInstances?.join(' / '),'Triángulos ahorrados LOD':geometry?.lodTrianglesSaved,'Impostores':geometry?.impostorInstances,'Triángulos ahorrados impostores':geometry?.impostorTrianglesSaved});
    if(report.gpuTiming?.passes)properties(host,'GPU · pases (ms)',Object.fromEntries(Object.entries(report.gpuTiming.passes).map(([k,v])=>[k,ms(v)])));
    properties(host,'Pipeline',report.pipeline);const {heap,...memory}=report.memory;properties(host,'Memoria contabilizada · no RAM/VRAM física',{'Heap JS':formatBytes(heap?.usedBytes),...Object.fromEntries(Object.entries(memory).map(([k,v])=>[k,/Bytes$/.test(k)?formatBytes(v):v]))});
    properties(host,'Inventario GPU',Object.fromEntries(Object.entries(report.inventory.categories).map(([k,v])=>[k,formatBytes(v)])));properties(host,'Editor',editor);properties(host,'Calidad',{Nivel:report.quality.level,Activa:report.quality.active});
    properties(host,'Funciones gráficas · última muestra',Object.fromEntries(Object.entries(report.graphics).map(([k,v])=>[k,k==='temporalBytes'?formatBytes(v):Array.isArray(v)?v.join(' × '):v!==null&&typeof v==='object'?JSON.stringify(v):v===null?'—':String(v)])));
    if(report.cpu.enabled)properties(host,'CPU P50 / P95 / P99 / máximo (ms)',Object.fromEntries(Object.entries(report.cpu.metrics).map(([k,v])=>[k,[v.p50,v.p95,v.p99,v.max].map(ms).join(' / ')])));
    return report;
}
