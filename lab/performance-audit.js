import {__xactoraModule} from '../build/xactora-engine.min.js';
const {openProjectGame}=__xactoraModule('src/assets/project-game.js');
import {proceduralSource} from './procedural-source.js';
const {newMaterialDocument}=__xactoraModule('src/assets/material-document.js');
import {summary,timestampSummary,timestampDelta,imageMAE} from './temporal-aa-audit.js';
const {aoWGSL}=__xactoraModule('src/renderer/postprocessing-shaders.js');
const {buf,makeGroup}=__xactoraModule('src/gpu/bindings.js');
const {diffuseSH,bakeCube}=__xactoraModule('src/renderer/environment.js');
const W=1280,H=720,WARMUP=8,SAMPLES=32;
export const soakDurations=Object.freeze({
 development:Object.freeze({shared1000:15000,physics1000:15000}),
 certification:Object.freeze({shared1000:300000,physics1000:60000})
});
const fixtures=Object.freeze([
 {name:'empty',boxes:0},
 {name:'shared1000',boxes:1000,cache:true,soak:true},
 {name:'shared5000',boxes:5000,cache:true},
 {name:'distinct256',boxes:256,materials:256,bundles:true},
 {name:'occluded1000',boxes:1000,occlusion:true},
 {name:'lights100',boxes:100,lights:100},
 {name:'lights500',boxes:100,lights:500},
 {name:'hybridLighting',boxes:80,materials:8,lights:8,hybrid:true},
 {name:'physics1000',boxes:1000,physics:true,soak:true}
].map(Object.freeze));
export const performanceFixtures=fixtures;
const idFor=i=>'asset-00000000-0000-4000-8000-'+i.toString(16).padStart(12,'0');

// A reproducible project recipe, not synthetic DOM rows or GPU doubles. This
// fixture is also the interchange reference for separately installed engines.
export async function performanceSource(spec){
 const source=proceduralSource(),doc=await source.readScene(),root=doc.entities[doc.root],template=doc.entities.cube;
 delete doc.entities.cube;root.children=root.children.filter(id=>id!=='cube');
 doc.entities.camera.position=[0,0,-4];doc.entities.camera.components.camera.far=100;
 const settings=doc.settings;settings.shadows.enabled=!!spec.hybrid;
 settings.environment.background.type=spec.hybrid?'procedural':'solid';
 settings.environment.background.color=[.07,.12,.2,1];
 const assets={},materials=new Map();
 for(let i=0;i<(spec.materials??0);i++){
  const id=idFor(i),path=`Benchmark-${i}.mat`,material=newMaterialDocument();
  material.baseColor=[.2+(i%5)*.15,.25+(i%3)*.2,.5,1];
  material.roughness=.25+(i%5)*.15;material.metallic=(i%3)*.3;
  assets[id]=path;materials.set(id,new TextEncoder().encode(JSON.stringify(material)));
 }
 const add=(id,position,scale,components)=>{
  doc.entities[id]={...structuredClone(template),resource_id:id,name:id,position,scale,components};
  root.children.push(id);
 };
 const mesh=(id,position,scale,material='matte',occluder=false,kind='box')=>add(id,position,scale,{render:{enabled:true,mesh:kind,material,castShadows:!!spec.hybrid,receiveShadows:!!spec.hybrid,lod:false,impostor:false,occluder,occlusionCull:true}});
 if(spec.physics){doc.entities.camera.position=[0,2,-4];mesh('physics-floor',[0,-.25,12],[24,.5,24]);doc.entities['physics-floor'].components.collider={enabled:true,type:'box',halfExtents:[.5,.5,.5]};}
 if(spec.occlusion)mesh('wall',[0,0,6],[24,18,1],'matte',true);
 for(let i=0;i<spec.boxes;i++){
  const x=(i%40-19.5)*.29,y=(Math.floor(i/40)%20-9.5)*.29,z=(spec.occlusion?20:12)+Math.floor(i/800)*1.1;
  const position=spec.physics?[(i%32-15.5)*.6,.8,3+Math.floor(i/32)*.6]:[x,y,z];
  mesh('object-'+i,position,[.22,.22,.22],spec.materials?idFor(i%spec.materials):'matte',false,spec.hybrid&&i%2?'sphere':'box');
  if(spec.physics)Object.assign(doc.entities['object-'+i].components,{collider:{enabled:true,type:'box',halfExtents:[.5,.5,.5]},rigidbody:{enabled:true,type:'dynamic',mass:1,allowSleep:false}});
 }
 for(let i=0;i<(spec.lights??0);i++)add('light-'+i,[(i%20-9.5)*.6,1+Math.floor(i/20)%4*.5,10+Math.floor(i/80)], [1,1,1],{light:{enabled:true,type:'point',range:4,intensity:2,color:[1,.8,.65],castShadows:false,volumetric:!!spec.hybrid}});
 if(spec.hybrid){
  mesh('floor',[0,-3,12],[14,.3,14],idFor(0));
  settings.environment.lighting.mode='ibl';settings.environment.lighting.source='procedural';
  // Fixed probe resolution permits identical authored local probes across profiles.
  Object.assign(settings.environment.lighting,{qualityPreset:'manual',cubeSize:32});
  Object.assign(settings.globalIllumination,{enabled:true,qualityPreset:'global'});
  Object.assign(settings.volumetricLighting,{enabled:true,qualityPreset:'global'});
  Object.assign(settings.rendering,{ambientOcclusion:true,bloom:true});
  Object.assign(doc.entities.sun.components.light,{castShadows:true,volumetric:true,volumetricIntensity:1});
 }
 source.manifest={...source.manifest,assets,settings:{quality:'balanced',fps:60,resolution:[W,H],adaptiveQuality:false}};
 source.readScene=async()=>structuredClone(doc);
 source.readAsset=async(id,maxBytes=Infinity,signal)=>{signal?.throwIfAborted();const bytes=materials.get(id);if(!bytes)throw Error('Missing benchmark asset '+id);if(bytes.byteLength>maxBytes)throw Error('Benchmark asset exceeds budget');return {path:assets[id],bytes};};
 return source;
}

function metrics(r){const s=r.stats;return {drawCalls:s.drawCalls,dispatches:s.dispatches,visibilityDispatches:s.visibilityDispatches,visibilityCachedBatches:s.visibilityCachedBatches,
 instanceUploadBytes:s.instanceUploadBytes,localLightUploadBytes:s.localLightUploadBytes,localLightsRegistered:s.localLightsRegistered,localLights:s.localLights,
 shadowCachedViews:s.shadowCachedViews,shadowDrawCalls:s.shadowDrawCalls,giSamples:s.giSamples,volumeSteps:s.volumeSteps,temporalBytes:s.temporalBytes,
 opaqueBundleUsed:s.opaqueBundleUsed,opaqueBundleRebuilt:s.opaqueBundleRebuilt,trackedBytes:r.resources.bytes};}

async function timedCase(game,canvas,name,configure){
 const {engine}=game,r=engine.renderer,camera=engine.camera,queue=engine.device.queue;
 configure?.(r);r.profiler.interval=1;
 const draw=async()=>{const start=performance.now();r.render(camera);await queue.onSubmittedWorkDone();const wall=performance.now()-start;await r.profiler.completion;const sample=r.profiler.sample;return {cpu:r.stats.cpuSubmitMs,gpu:sample?.frame===r.renderSerial?sample.gpuMs:null,wall,...metrics(r)};};
 let firstWarmup;for(let i=0;i<WARMUP;i++){const sample=await draw();if(i===0)firstWarmup=sample;}
 const samples=[];for(let i=0;i<SAMPLES;i++)samples.push(await draw());
 // Capture in the submitting task, never inside the timed interval.
 const image=document.createElement('canvas');image.width=canvas.width;image.height=canvas.height;
 const ctx=image.getContext('2d',{willReadFrequently:true});r.render(camera);ctx.drawImage(canvas,0,0);await queue.onSubmittedWorkDone();await r.profiler.completion;
 const pixels=ctx.getImageData(0,0,image.width,image.height).data;image.width=image.height=1;
 const geometry=await r.captureGeometryNow(camera);await queue.onSubmittedWorkDone();await r.profiler.completion;
 const report={name,internal:[r.width,r.height],output:[canvas.width,canvas.height],cpuSubmitMs:summary(samples.map(x=>x.cpu)),gpuTimestampMs:timestampSummary(samples.map(x=>x.gpu)),queueFenceWallMs:summary(samples.map(x=>x.wall)),
  warmupFrames:WARMUP,firstWarmupCpuMs:firstWarmup.cpu,firstWarmupQueueWallMs:firstWarmup.wall,timedFrames:SAMPLES,geometry,steady:metrics(r),bundleFrames:samples.filter(x=>x.opaqueBundleUsed).length,bundleRebuilds:samples.filter(x=>x.opaqueBundleRebuilt).length,
  visibilityDispatches:summary(samples.map(x=>x.visibilityDispatches)),visibilityCachedBatches:summary(samples.map(x=>x.visibilityCachedBatches)),instanceUploadBytes:summary(samples.map(x=>x.instanceUploadBytes)),
  memory:engine.memoryReport(),probeReport:engine.inspectEnvironmentProbes(),quality:engine.quality.report()};
 return {report,pixels};
}

// Compare the compact AO target against the original four-channel format
// with identical depth, uniforms and shader. Readbacks are outside timing.
async function auditAOFormat(r){
 const post=r.postprocessing,target=post.targets.get('ao'),d=r.device;
 if(!target||target.format!=='rg16float')throw Error('Compact AO target unavailable');
 const actual=await post.readTextureTarget(target),{w,h}=target;
 const texture=r.resources.texture('AO reference audit',{size:[w,h],format:'rgba16float',usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC},w*h*8);
 try{
  const module=await post.compileModule(aoWGSL,'AO reference audit');
  const pipeline=await d.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'vs'},fragment:{module,entryPoint:'fs',targets:[{format:'rgba16float'}]},primitive:{topology:'triangle-list'}});
  const group=makeGroup(d,pipeline,0,[r.depthView,buf(post.buffer)]),encoder=d.createCommandEncoder(),previous=post.drawCalls;
  post.pass(encoder,'AO reference audit',pipeline,group,texture.createView());post.drawCalls=previous;
  d.queue.submit([encoder.finish()]);
  const reference=await post.readTextureTarget({texture,w,h,format:'rgba16float'});
  let different=0;for(let i=0;i<actual.data.length;i++)if(actual.data[i]!==reference.data[i])different++;
  return {size:[w,h],compactBytes:target.bytes,referenceBytes:w*h*8,differentHalfCodes:different,passed:different===0};
 }finally{await d.queue.onSubmittedWorkDone();r.resources.release(texture);}
}

const pct=(a,b)=>Number.isFinite(a)&&a>0&&Number.isFinite(b)?(b/a-1)*100:null;
function compare(a,b){return {from:a.report.name,to:b.report.name,pixelMAE:imageMAE(a.pixels,b.pixels),cpuMeanPercent:pct(a.report.cpuSubmitMs.mean,b.report.cpuSubmitMs.mean),gpuMeanPercent:timestampDelta(a.report.gpuTimestampMs,b.report.gpuTimestampMs),wallMeanPercent:pct(a.report.queueFenceWallMs.mean,b.report.queueFenceWallMs.mean),trackedPercent:pct(a.report.memory.gpuTrackedBytes,b.report.memory.gpuTrackedBytes)};}

// A functional run is necessary but not sufficient: continuity and tracked
// budget must also hold. FPS remains a separate device-dependent target.
export function assessSoak({submitted,elapsed,durationMs,deviceLoss,initial,pipeline,rows}){
 const functionalPassed=submitted>0&&elapsed>=durationMs&&!deviceLoss&&rows.length>0;
 const continuityMet=pipeline.droppedSimulationTime===initial.droppedSimulationTime&&rows.every(x=>x.droppedSimulationTime===initial.droppedSimulationTime);
 const budgetMet=rows.length>0&&rows.every(x=>x.gpuTrackedBytes<=x.trackedTarget);
 return {functionalPassed,continuityMet,budgetMet,passed:functionalPassed&&continuityMet&&budgetMet};
}

async function soak(game,onProgress,durationMs){
 const e=game.engine,r=e.renderer; e.setQuality('auto');e.setFPS(30);e.quality.configure({enabled:true,targetFPS:30,lightStart:e.quality.policy.level>=3});
 r.profiler.interval=600;r.cpuProfiler.configure(true);
 await game.play();
 const rows=[],start=performance.now(),initial=e.framePipelineReport();
 try{
  let previous=initial.submitted;
  while(performance.now()-start<durationMs){
   await new Promise(resolve=>setTimeout(resolve,1000));
   if(document.hidden||!game.running||e.deviceLoss)throw Error('Soak interrupted (visibility, stop or device loss)');
   const now=performance.now(),p=e.framePipelineReport();
   if(p.submitted===previous&&rows.length&&rows.at(-1).submitted===previous&&rows.at(-1).noProgress)throw Error('No presentation progress during soak');
   rows.push({elapsedMs:now-start,submitted:p.submitted,noProgress:p.submitted===previous,gpuTrackedBytes:r.resources.bytes,heapUsedBytes:performance.memory?.usedJSHeapSize??null,qualityLevel:e.quality.policy.level,trackedTarget:r.resourcePolicy.plan.trackedTarget,droppedSimulationTime:p.droppedSimulationTime});
   previous=p.submitted;onProgress?.(`Soak: ${Math.floor((now-start)/1000)} / ${durationMs/1000} s`);
  }
 }finally{await game.pause();}
 const elapsed=performance.now()-start,pipeline=e.framePipelineReport(),submitted=pipeline.submitted-initial.submitted;
 const fps=submitted/(elapsed/1000),cpu=r.cpuProfiler.report();r.cpuProfiler.configure(false);
 return {requestedDurationMs:durationMs,durationMs:elapsed,submitted,presentationFPS:fps,goalFPS:30,goalMet:fps>=28.5,fixedSteps:pipeline.fixedSteps-initial.fixedSteps,first:rows[0],last:rows.at(-1),samples:rows,peakTrackedBytes:Math.max(...rows.map(x=>x.gpuTrackedBytes)),pipeline,cpu,
  ...assessSoak({submitted,elapsed,durationMs,deviceLoss:e.deviceLoss,initial,pipeline,rows})};
}

export async function auditPerformance(onProgress,soakMode='development'){
 if(!Object.hasOwn(soakDurations,soakMode))throw Error('Unknown soak mode');
 const durations=soakDurations[soakMode],rows=[];
 for(const spec of fixtures){
  onProgress?.(`Performance: ${spec.name}`);
  const canvas=document.createElement('canvas');canvas.style.cssText=`display:block;width:${W}px;height:${H}px`;document.body.append(canvas);
  let game;const row={fixture:spec,cases:[],comparisons:[],errors:[]};
  try{
   const source=await performanceSource(spec),start=performance.now();
   game=await openProjectGame(canvas,null,{source,systems:{scripts:false,physics:!!spec.physics,animation:false,audio:false},onError:e=>row.errors.push(String(e.message??e))});
   row.coldOpenMs=performance.now()-start;
   const e=game.engine,r=e.renderer;r.occlusion.enabled=false;r.opaqueBundles=false;r.visibilityCache=true;
   row.adapter={features:[...e.device.features].sort(),limits:{maxTextureDimension2D:e.device.limits.maxTextureDimension2D,maxStorageBufferBindingSize:e.device.limits.maxStorageBufferBindingSize}};
   if(spec.hybrid){
    const sample=()=>[.22,.18,.14];
    e.setEnvironmentProbes([{center:[0,0,12],halfExtent:[8,5,8],blendDistance:2,sh:diffuseSH(sample),reflection:bakeCube(sample,32,8)}]);
   }
   const base=await timedCase(game,canvas,'baseline',r=>{r.visibilityCache=false;r.opaqueBundles=false;});row.cases.push(base.report);
   const expected=spec.boxes+Number(!!spec.occlusion)+Number(!!spec.hybrid)+Number(!!spec.physics);
   let correct=base.report.geometry.registeredInstances===expected&&base.report.cpuSubmitMs.samples===SAMPLES&&(!spec.lights||base.report.steady.localLightsRegistered===spec.lights);
   const ab=async(name,configure,{parity=false}={})=>{const result=await timedCase(game,canvas,name,configure);row.cases.push(result.report);const c=compare(base,result);row.comparisons.push(c);if(parity)correct&&=c.pixelMAE===0&&result.report.geometry.submittedTriangles===base.report.geometry.submittedTriangles;return result.report;};
   if(spec.cache){const result=await ab('frustumCache',r=>{r.visibilityCache=true;},{parity:true});correct&&=result.visibilityCachedBatches.mean>0;}
   if(spec.bundles){const result=await ab('nativeBundles',r=>{r.opaqueBundles=true;},{parity:true});correct&&=result.bundleFrames===SAMPLES&&result.bundleRebuilds===0;}
   if(spec.occlusion){const result=await ab('hiz',r=>{r.occlusion.enabled=true;});correct&&=result.geometry.occlusion&&result.geometry.submittedTriangles<base.report.geometry.submittedTriangles;}
   if(spec.hybrid){correct&&=base.report.probeReport.diffuse===1&&base.report.probeReport.reflections===1;
    row.aoFormat=await auditAOFormat(r);correct&&=row.aoFormat.passed;
    for(const profile of ['performance','realistic']){e.setQuality(profile);e.quality.configure({enabled:false});await ab(profile,r=>{r.setResolutionScale(1);});}
    e.setQuality('balanced');e.quality.configure({enabled:false});
    const gradient=await timedCase(game,canvas,'gradientRepeat');row.cases.push(gradient.report);
    const env=r.environment,oldSource=env.proceduralSource,oldRevision=env.revision,settings={enabled:true,sunElevation:12,sunAzimuth:35,turbidity:3,groundAlbedo:.2};
    env.configureAtmosphere(settings);const daylight=await timedCase(game,canvas,'daylight');row.cases.push(daylight.report);
    const c=compare(gradient,daylight);row.comparisons.push(c);const source=env.proceduralSource,revision=env.revision;
    env.configureAtmosphere(settings);r.render(e.camera);await e.device.queue.onSubmittedWorkDone();
    row.daylight={pixelMAE:c.pixelMAE,sourceChanged:source!==oldSource,rebaked:revision>oldRevision,sourceStable:source===env.proceduralSource,revisionStable:revision===env.revision};
    row.daylight.passed=row.daylight.pixelMAE>0&&row.daylight.sourceChanged&&row.daylight.rebaked&&row.daylight.sourceStable&&row.daylight.revisionStable;correct&&=row.daylight.passed;
    const linked={enabled:true,sunSource:'directional',visualPreset:'normal',qualityPreset:'performance',hazeEnabled:true};
    env.configureAtmosphere(linked);
    const normal=await timedCase(game,canvas,'atmosphereNormal');row.cases.push(normal.report);
    const solar=env.atmosphereSun,normalSource=env.source,normalRevision=env.revision,normalDensity=env.atmosphereMedium?.density;
    const volumeData=new Float32Array(r.postprocessing.volumeData);
    const sharedMedium=!!(r.stats.volumeActive&&r.stats.fogMode==='atmosphere'&&Math.abs(volumeData[3]-normalDensity)<1e-6&&Math.abs(volumeData[11]-env.atmosphereMedium?.anisotropy)<1e-6);
    const aligned=!!solar&&solar.direction.every((v,i)=>Math.abs(v-r.cameraF[44+i])<1e-6);
    r.render(e.camera);await e.device.queue.onSubmittedWorkDone();
    const stable=env.source===normalSource&&env.revision===normalRevision;
    env.configureAtmosphere({...linked,hazeEnabled:false});r.render(e.camera);await e.device.queue.onSubmittedWorkDone();
    const hazeOnlyStable=env.atmosphereMedium===null&&env.atmosphereSun===solar&&env.source===normalSource&&env.revision===normalRevision;
    env.configureAtmosphere(linked);r.render(e.camera);await e.device.queue.onSubmittedWorkDone();
    const hazeRestored=env.atmosphereMedium?.density===normalDensity&&env.source===normalSource&&env.revision===normalRevision;
    env.configureAtmosphere({...linked,visualPreset:'cinematic'});
    const cinematic=await timedCase(game,canvas,'atmosphereCinematic');row.cases.push(cinematic.report);
    const visual=compare(normal,cinematic);row.comparisons.push(visual);
    const cinematicDensity=env.atmosphereMedium?.density;
    const cinematicSource=env.source,skyBefore=cinematicSource([0,1,0]);
    env.configureAtmosphere({...linked,visualPreset:'cinematic',qualityPreset:'realistic'});
    r.render(e.camera);await e.device.queue.onSubmittedWorkDone();
    const processingIndependent=env.source===cinematicSource&&skyBefore.every((v,i)=>v===env.source([0,1,0])[i])&&env.atmosphereMedium?.density===cinematicDensity;
    await game.editActant('sun',{enabled:false});r.render(e.camera);await e.device.queue.onSubmittedWorkDone();
    const manualFallback=env.atmosphereSun===null;
    await game.editActant('sun',{enabled:true});r.render(e.camera);await e.device.queue.onSubmittedWorkDone();
    const restored=!!env.atmosphereSun&&env.atmosphereSun.direction.every((v,i)=>Math.abs(v-r.cameraF[44+i])<1e-6);
    row.atmosphere={aligned,stable,hazeOnlyStable,hazeRestored,sharedMedium,normalDensity,cinematicDensity,visualMAE:visual.pixelMAE,processingIndependent,manualFallback,restored};
    row.atmosphere.passed=aligned&&stable&&hazeOnlyStable&&hazeRestored&&sharedMedium&&cinematicDensity>normalDensity&&visual.pixelMAE>0&&processingIndependent&&manualFallback&&restored;
    correct&&=row.atmosphere.passed;

   }
   if(spec.soak){
    const position=async()=> (await game.inspectActant('object-0')).actant.transform.position;
    const before=spec.physics?await position():null;row.soak=await soak(game,onProgress,durations[spec.name]);correct&&=row.soak.passed;
    if(spec.physics){const after=await position();row.physics={before,after,moved:after.some((x,i)=>Math.abs(x-before[i])>.01)};correct&&=row.physics.moved&&row.soak.fixedSteps>0;}
   }
   row.passed=!!correct;
  }catch(error){row.error=String(error.message??error);row.stack=error.stack??null;row.passed=false;}
  finally{
   try{await game?.dispose();row.released=!!game&&game.engine.renderer.resources.bytes===0;}catch(error){row.errors.push(String(error.message??error));row.released=false;}
   canvas.remove();row.passed=!!(row.passed&&row.released&&!row.errors.length);rows.push(row);
  }
 }
 return {scope:'Native Xactora Worker/WebGPU, deterministic project recipes. No external engines or physical RAM/VRAM/energy measurements. Direct frame CPU, GPU timestamps if resolved and queue wall time are not FPS; soak measures capped presentations.',
  protocolVersion:3,soakMode,requestedSoakDurationsMs:durations,hardware:{logicalCores:navigator.hardwareConcurrency??null,deviceMemoryHint:navigator.deviceMemory??null,userAgent:navigator.userAgent},output:[W,H],rows,
  competitorComparison:{status:'not-measured',reason:'Independent Three.js and Babylon.js runners at matched quality are not bundled; no external dependencies authorized.'},passed:rows.every(x=>x.passed)};
}
