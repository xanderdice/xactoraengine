import {expectedMorphRobot} from './morph-audit.js';
import {maxVertexError} from './animated-glb-audit.js';

export function createGLBCrowd(engine,source,count,clip=0,{fixedRate=true}={}){
 if(!source||!Number.isInteger(count)||count<1||count>100)throw Error('Seleccioná un GLB y entre 1 y 100 instancias');
 const instances=[],side=Math.ceil(Math.sqrt(count)),baseY=10000,spacing=2.5;let camera,dead=false;
 function destroy(){if(dead)return;dead=true;for(const m of instances)m.destroy();camera?.destroy();}
 try{for(let i=0;i<count;i++){const m=source.instantiate({name:`GLB crowd ${i}`,compact:true,castShadows:false});instances.push(m);m.root.transform.setPosition((i%side-(side-1)/2)*spacing,baseY,(Math.floor(i/side)-(side-1)/2)*spacing);if(fixedRate)for(const a of m.animators)a.updateComponent('animator',{updateHz:30});if(m.animations.length)m.playAnimation(clip,{seek:m.animations[clip].duration*(i%4)/4});}
  const r=engine.renderer;r.resize();const distance=side*spacing*2.2*Math.max(1,r.height/r.width);camera=engine.createActant('GLB crowd camera');camera.transform.setPosition(0,baseY+distance*.85,distance*.65);camera.addComponent('camera',{target:[0,baseY+1,0],near:.1,far:distance*3+10,fov:60});return {instances,camera,destroy};
 }catch(e){destroy();throw e;}
}

export async function auditGLBInstances(engine,camera){
 const r=engine.renderer,s=r.skinning,baselineAssets=s.assets.size,baselineMeshes=s.meshes.size,baselineMaterials=r.materials.size;let source,independent,children=[],result;
 const check=(v,msg)=>{if(!v)throw Error('GLB instances: '+msg);};
 try{
  source=await engine.loadGLB(new URL('./assets/morph-robot.glb',import.meta.url));source.root.transform.setPosition(0,10000,0);
  for(let i=0;i<12;i++)children.push(source.instantiate({name:'GLB audit '+i,compact:true,castShadows:false}));independent=source.instantiate({sharePose:false,compact:true,castShadows:false});
  const all=[source,...children,independent];for(const [i,m] of all.entries()){m.root.transform.setPosition(i,10000,0);m.playAnimation(1,{playing:false,seek:.25});for(const actor of m.animators)actor.updateComponent('animator',{updateHz:60});}
  const mesh=source.meshes[0],asset=mesh.skinAsset,node=source.morphs[0].node,others=children.map(m=>m.meshes[0]);check(all.every(m=>m.meshes[0].skinAsset===asset&&m.materials[0]===source.materials[0]),'asset reuse');
  engine.animation.update(0,camera);r.render(camera);check(others.every(m=>m.vertex===mesh.vertex),'shared vertex buffer');check(independent.meshes[0].vertex!==mesh.vertex,'independent buffer');let maxError=maxVertexError(await s.readMesh(mesh),expectedMorphRobot(.25,[.25,.75],true));maxError=Math.max(maxError,maxVertexError(await s.readMesh(independent.meshes[0]),await s.readMesh(mesh)));check(maxError<1e-5,'deformation error');
  children[0].setMorphWeights(node,[.9,.1]);r.render(camera);check(others[0].vertex!==mesh.vertex&&others[1].vertex===mesh.vertex,'morph isolation');maxError=Math.max(maxError,maxVertexError(await s.readMesh(others[0]),expectedMorphRobot(.25,[.9,.1],true)));check(maxError<1e-5,'manual morph precision');children[0].resetMorphWeights(node);r.render(camera);check(others[0].vertex===mesh.vertex,'morph merge');
  const output=mesh.vertex.size+mesh.palette.size+mesh.morphWeights.size,sourceBuffer=mesh.vertex;source.destroy();source=null;engine.animation.update(0,camera);r.render(camera);check(s.assets.has(asset)&&others.every(m=>m.vertex===sourceBuffer),'source release broke clones');
  const extra=children[0].instantiate({compact:true});children.push(extra);extra.root.transform.setPosition(15,10000,0);extra.playAnimation(1,{playing:false,seek:.25});for(const a of extra.animators)a.updateComponent('animator',{updateHz:60});engine.animation.update(0,camera);r.render(camera);check(extra.meshes[0].vertex===sourceBuffer,'clone of surviving instance');
  result={instances:13,uniqueSkinAssets:1,uniqueSharedOutputs:1,outputBytes:output,independentBytes:13*output,maxError,manualMorphIsolated:true,mergedOnReset:true,sourceReleasedBeforeClones:true,cloneOfClone:true};
 }finally{source?.destroy();independent?.destroy();for(const m of children)m.destroy();r.render(camera);}
 check(s.assets.size===baselineAssets&&s.meshes.size===baselineMeshes&&r.materials.size===baselineMaterials,'resource leak');return {...result,released:true};
}

// Snapshot counts for the imported crowd only (not the original model or other scenery).
export function glbCrowdReport(engine,crowd){
 const renders=new Set(),meshes=new Set();function visit(e){const c=e.getComponent('render');if(c?.enabled&&e.active){renders.add(c);if(c.mesh.skinAsset)meshes.add(c.mesh);}for(const child of e.children)visit(child);}for(const m of crowd.instances)visit(m.root);
 const slots=new Set([...meshes].map(m=>engine.renderer.skinning.resolveMesh(m)).filter(Boolean)),assets=new Set([...meshes].map(m=>m.skinAsset));const outputBytes=m=>m&&!m.culled?(m.vertex?.size??0)+(m.palette?.size??0)+(m.morphWeights?.size??0):0;const sharedBytes=[...slots].reduce((n,m)=>n+outputBytes(m),0),independentBytes=[...meshes].reduce((n,m)=>n+outputBytes(m),0);
 const r=engine.renderer,batches=[...r.batches.values()].filter(b=>b.items.some(c=>renders.has(c))),blendBatches=batches.filter(b=>b.material.alphaMode==='blend'),blendSet=new Set(blendBatches),blendDraws=r.orderedTransparency?r.transparentOrder.runs.filter(run=>blendSet.has(run.batch)).length:blendBatches.length,lodLevels=[0,0,0,0];let baseTriangles=0,selectedTriangles=0,lodAssetBytes=0;for(const c of renders){const m=c.mesh;lodLevels[m.skinLODLevel??0]++;baseTriangles+=m.indexCount/3;selectedTriangles+=(engine.renderer.skinning.resolveMesh(m)?.indexCount??0)/3;}for(const a of assets)for(const l of a.levels??[])for(const b of [l.vertex,l.index,l.influence,l.morphBuffer])lodAssetBytes+=b?.size??0;return {lodLevels,baseTriangles,selectedTriangles,lodAssetBytes,morphLODSuppressedMeshes:[...meshes].filter(m=>m.morphLODOff&&!m.culled&&m.slot).length,morphLODSlots:[...slots].filter(m=>m.morphLODOff).length,uniqueOutputVertices:[...slots].reduce((n,m)=>n+m.vertexCount,0),characters:crowd.instances.length,renderComponents:renders.size,mainBatches:batches.length,transparentBatches:blendBatches.length,transparentDraws:blendDraws,transparentBatchBytes:blendBatches.reduce((n,b)=>n+b.instances.size+b.visible.size+b.args.size,0),transparentVisibilityDispatches:r.orderedTransparency?0:blendBatches.length,skinAssets:assets.size,skinLogicalMeshes:meshes.size,skinOutputSlots:slots.size,paletteBytes:[...slots].reduce((n,m)=>n+m.palette.size,0),fullPaletteEquivalentBytes:[...slots].reduce((n,m)=>n+m.skinAsset.skeleton.jointCount*64,0),sharedBytes,independentBytes,outputBytesSavedPercent:independentBytes?100*(1-sharedBytes/independentBytes):0,uniqueMorphAssetBytes:[...assets].reduce((n,a)=>n+(a.morphBuffer?.size??0),0)};
}

// Timestamp samples are explicitly matched to submitted frames. This is a
// diagnostic only; never wait for GPU completion in the gameplay loop.
async function waitCrowdProfile(p){const deadline=performance.now()+2000;while(p.pending&&performance.now()<deadline)await new Promise(resolve=>setTimeout(resolve,4));return !p.pending;}
async function gpuCrowdTiming(r,camera){const p=r.profiler;if(!p?.supported)return {gpuTimingSupported:false,gpuP50Ms:null,gpuSamples:0};const interval=p.interval,last=p.last,values=[];const wait=()=>waitCrowdProfile(p);try{if(!await wait())return {gpuTimingSupported:true,gpuP50Ms:null,gpuSamples:0};p.interval=1;for(let i=0;i<8;i++){p.last=-Infinity;r.render(camera);const frame=r.renderSerial;if(!await wait())break;const sample=p.sample;if(sample?.frame===frame&&Number.isFinite(sample.gpuMs)&&!sample.truncated)values.push(sample.gpuMs);}values.sort((a,b)=>a-b);return {gpuTimingSupported:true,gpuP50Ms:values.length?values[Math.floor(values.length/2)]:null,gpuSamples:values.length};}finally{p.interval=interval;p.last=last;}}

// A/B with identical camera and frozen animation. Compare submitted geometry,
// not theoretical registered polygon counts. Extra asset memory is reported too.
export async function auditGLBCrowdLOD(engine,source,count,clip,returnCamera){
 const r=engine.renderer,s=r.skinning,saved={enabled:s.lodEnabled,morphLOD:s.morphLODEnabled,lod:r.lod.enabled,culling:r.culling,occlusion:r.occlusion.enabled,shadows:r.shadows.enabled,metrics:r.geometryMetricsInterval};let crowd;
 try{s.morphLODEnabled=false;crowd=createGLBCrowd(engine,source,count,clip);for(const m of crowd.instances)for(const a of m.animators)a.getComponent('animator').playing=false;r.lod.enabled=true;r.culling=true;r.occlusion.enabled=false;r.shadows.enabled=false;r.geometryMetricsInterval=0;engine.animation.update(0,crowd.camera);
 const samples=[];const position=crowd.camera.transform.position.slice(),target=crowd.camera.getComponent('camera').target;for(const factor of [1,4]){crowd.camera.transform.setPosition(...position.map((v,i)=>target[i]+(v-target[i])*factor));crowd.camera.getComponent('camera').far=Math.hypot(...position.map((v,i)=>v-target[i]))*factor*3+10;for(const enabled of [false,true]){s.lodEnabled=enabled;const geometry=await r.captureGeometryNow(crowd.camera),report=glbCrowdReport(engine,crowd);const times=[];for(let i=0;i<24;i++){r.render(crowd.camera);if(i>=4)times.push(r.stats.cpuSubmitMs);}await r.device.queue.onSubmittedWorkDone();times.sort((a,b)=>a-b);samples.push({distanceFactor:factor,enabled,...report,submittedTriangles:geometry.submittedTriangles,visibleInstances:geometry.visibleInstances,cpuSubmitP50Ms:times[Math.floor(times.length*.5)],cpuSubmitP95Ms:times[Math.min(times.length-1,Math.ceil(times.length*.95)-1)],...await gpuCrowdTiming(r,crowd.camera)});}}
 const reduction=(a,b)=>a.submittedTriangles?100*(1-b.submittedTriangles/a.submittedTriangles):0;return {samples,triangleReductionPercent:reduction(samples[0],samples[1]),farTriangleReductionPercent:reduction(samples[2],samples[3])};
 }finally{crowd?.destroy();s.lodEnabled=saved.enabled;s.morphLODEnabled=saved.morphLOD;r.lod.enabled=saved.lod;r.culling=saved.culling;r.occlusion.enabled=saved.occlusion;r.shadows.enabled=saved.shadows;r.geometryMetricsInterval=saved.metrics;r.render(returnCamera);}
}

// Matched moving animation, fresh instances per arm, same phases and camera.
// GPU readbacks happen only in this diagnostic; not in the gameplay loop.
export async function auditGLBCrowdMorphLOD(engine,source,count,clip,returnCamera,kind='morph'){
 const r=engine.renderer,s=r.skinning,p=r.profiler,saved={transparency:r.transparentBatchingEnabled,enabled:s.morphLODEnabled,skeletal:engine.animation.skeletalLODEnabled,cpu:engine.animation.cpuCullingEnabled,culling:s.cullingEnabled,frustum:r.culling,occlusion:r.occlusion.enabled,shadows:r.shadows.enabled,metrics:r.geometryMetricsInterval,mode:r.lod.mode,interval:p.interval,last:p.last};let crowd;
 const median=v=>v.length?v.sort((a,b)=>a-b)[Math.floor(v.length/2)]:null;
 const wait=()=>waitCrowdProfile(p);
 try{s.cullingEnabled=true;r.culling=true;r.occlusion.enabled=false;r.shadows.enabled=false;r.geometryMetricsInterval=0;r.lod.configure({mode:'auto'});const samples=[];let referenceHDR=null,pixelComparison=null;
  for(const enabled of [false,true]){s.morphLODEnabled=kind==='morph'?enabled:saved.enabled;engine.animation.skeletalLODEnabled=kind==='skeletal'?enabled:saved.skeletal;engine.animation.cpuCullingEnabled=kind==='cpu'?enabled:saved.cpu;crowd=createGLBCrowd(engine,source,count,clip);if(kind==='cpu')for(const [i,m] of crowd.instances.entries())if(i%4!==0){const t=m.root.transform.position;m.root.transform.setPosition(t[0]+100000,t[1],t[2]);}const c=crowd.camera.getComponent('camera'),t=c.target,pos=crowd.camera.transform.position.slice(),factor=kind==='transparent'?1:8;crowd.camera.transform.setPosition(...pos.map((v,i)=>t[i]+(v-t[i])*factor));c.far=Math.hypot(...pos.map((v,i)=>v-t[i]))*factor*3+10;
   r.transparentBatchingEnabled=kind==='transparent'?enabled:saved.transparency;const defer=kind==='cpu';engine.animation.update(0,crowd.camera,{deferRenderPoses:defer});for(let i=0;i<4;i++){engine.animation.update(1/30,crowd.camera,{deferRenderPoses:defer});r.render(crowd.camera);}await r.device.queue.onSubmittedWorkDone();await wait();
   const cpu=[],gpu=[],skin=[],slots=[],suppressed=[],entries=[],animationCPU=[],bones=[],tracks=[],lodActors=[],deferredActors=[],early=[],totalCPU=[],paletteUploads=[],fullPaletteUploads=[];if(p.supported)p.interval=1;
   for(let i=0;i<16;i++){const a=engine.animation.update(1/30,crowd.camera,{deferRenderPoses:defer});if(p.supported)p.last=-Infinity;r.render(crowd.camera);animationCPU.push(a.stepMs+a.deferredMs);bones.push(a.bonesEvaluated);tracks.push(a.tracksEvaluated);lodActors.push(a.skeletalLODActors);deferredActors.push(crowd.instances.reduce((n,m)=>n+m.animators.filter(e=>engine.animation.isDeferred(e)).length,0));early.push(s.stats.skinCPUEarlyRejected??0);totalCPU.push(a.stepMs+r.stats.cpuSubmitMs);const frame=r.renderSerial;cpu.push(r.stats.cpuSubmitMs);const report=glbCrowdReport(engine,crowd);slots.push(report.skinOutputSlots);suppressed.push(report.morphLODSuppressedMeshes);entries.push(s.stats.skinMorphLODSkippedEntries??0);paletteUploads.push(s.stats.skinPaletteUploadBytes??0);fullPaletteUploads.push(s.stats.skinFullPaletteUploadEquivalentBytes??0);await r.device.queue.onSubmittedWorkDone();if(p.supported&&await wait()){const v=p.sample;if(v?.frame===frame&&!v.truncated&&Number.isFinite(v.gpuMs)){gpu.push(v.gpuMs);skin.push(v.passes?.['GPU Skinning']??0);}}}
   const geometry=await r.captureGeometryNow(crowd.camera);const paletteReport=glbCrowdReport(engine,crowd),report=kind==='transparent'?paletteReport:null;
   if(report){const pixels=await r.readHDR();if(!enabled)referenceHDR=pixels;else{if(pixels.length!==referenceHDR.length)throw Error('Transparency audit dimensions changed');let different=0,maxCodeDelta=0;for(let i=0;i<pixels.length;i++){const delta=Math.abs(pixels[i]-referenceHDR[i]);if(delta)different++;maxCodeDelta=Math.max(maxCodeDelta,delta);}pixelComparison={comparedChannels:pixels.length,differentChannels:different,maxCodeDelta};}}
   samples.push({enabled,distanceFactor:factor,characters:count,frames:16,submittedTriangles:geometry.submittedTriangles,visibleInstances:geometry.visibleInstances,slotsP50:median(slots),suppressedMeshesP50:median(suppressed),skippedEntriesP50:median(entries),cpuSubmitP50Ms:median(cpu),gpuP50Ms:median(gpu),gpuSkinningP50Ms:median(skin),gpuSamples:gpu.length,animationCpuP50Ms:median(animationCPU),bonesP50:median(bones),tracksP50:median(tracks),skeletalLODActorsP50:median(lodActors),paletteBytes:paletteReport.paletteBytes,fullPaletteEquivalentBytes:paletteReport.fullPaletteEquivalentBytes,paletteUploadP50Bytes:median(paletteUploads),fullPaletteUploadEquivalentP50Bytes:median(fullPaletteUploads),...(report?{mainBatches:report.mainBatches,transparentBatches:report.transparentBatches,transparentDraws:report.transparentDraws,transparentBatchBytes:report.transparentBatchBytes,transparentVisibilityDispatches:report.transparentVisibilityDispatches,updatePlusSubmitP50Ms:median(totalCPU)}:{}),...(kind==='cpu'?{deferredActorsP50:median(deferredActors),earlyRejectedMeshesP50:median(early),updatePlusSubmitP50Ms:median(totalCPU)}:{})});crowd.destroy();crowd=null;
  }if((kind==='cpu'||kind==='transparent')&&(samples[0].visibleInstances!==samples[1].visibleInstances||samples[0].submittedTriangles!==samples[1].submittedTriangles))throw Error('Optimization changed visible geometry');return {samples,animationStepSeconds:1/30,...(pixelComparison?{pixelComparison}:{})};
 }finally{crowd?.destroy();r.transparentBatchingEnabled=saved.transparency;engine.animation.skeletalLODEnabled=saved.skeletal;engine.animation.cpuCullingEnabled=saved.cpu;s.morphLODEnabled=saved.enabled;s.cullingEnabled=saved.culling;r.culling=saved.frustum;r.occlusion.enabled=saved.occlusion;r.shadows.enabled=saved.shadows;r.geometryMetricsInterval=saved.metrics;r.lod.configure({mode:saved.mode});p.interval=saved.interval;p.last=saved.last;r.render(returnCamera);}
}

// Controlled native-allocation audit. No persistent user setting or mip request changes.
export async function auditGLBCrowdTextures(engine,source,count,clip,returnCamera){
 const r=engine.renderer,tm=r.textureManager,device=r.device;
 const handles=new Set(source.materials.flatMap(m=>m.textures).filter(h=>tm.handles.has(h)&&!h.pinned));
 const original=new Map([...tm.handles].map(h=>[h,h.baseMip]));
 const saved={auto:tm.autoBackingEnabled,enabled:r.textureStreamingEnabled,materialStreaming:r.materialStreamingEnabled,idle:r.textureIdleSince,time:r.textureStreamingTime,scan:r.textureStreamingScan,root:source.root.enabled,changes:tm.streamingChanges,error:tm.streamingError,metrics:r.geometryMetricsInterval};
 const snapshot=()=>({textures:handles.size,residentBytes:[...handles].reduce((n,h)=>n+h.bytes,0),fullBytes:[...handles].reduce((n,h)=>n+tm.sizeAt(h,0),0),residentMips:Object.fromEntries([...new Set([...handles].map(h=>h.baseMip))].sort((a,b)=>a-b).map(m=>[m,[...handles].filter(h=>h.baseMip===m).length])),globalResidentBytes:tm.bytes,globalFullBytes:[...tm.handles].reduce((n,h)=>n+tm.sizeAt(h,0),0),sourceBytes:tm.report().sourceBytes});
 const before=snapshot();let crowd,result,validation;
 device.pushErrorScope('validation');
 try{
  tm.autoBackingEnabled=false;source.root.setEnabled(false);crowd=createGLBCrowd(engine,source,count,clip);r.textureStreamingEnabled=true;r.materialStreamingEnabled=false;r.textureIdleSince=null;r.geometryMetricsInterval=0;tm.streamingError=null;
  for(const m of crowd.instances)for(const a of m.animators)a.getComponent('animator').playing=false;
  const cam=crowd.camera,c=cam.getComponent('camera'),position=cam.transform.position.slice(),target=c.target,vector=position.map((v,i)=>v-target[i]);
  let now=0;r.textureStreamingTime=-Infinity;
  async function sample(factor){
   cam.transform.setPosition(...vector.map((v,i)=>target[i]+v*factor));c.far=Math.hypot(...vector)*factor*3+10;engine.animation.update(0,cam);
   let changes=0,settled=false,maxUpdateMs=0,restoreWaitMs=0;const uploaded=tm.uploadedBytes,copied=tm.copiedBytes,submissions=tm.copySubmissions;
   for(let i=0;i<=original.size*3;i++){
    r.render(cam);await device.queue.onSubmittedWorkDone();
    const start=performance.now(),changed=r.updateTextureStreaming(now+=100);maxUpdateMs=Math.max(maxUpdateMs,performance.now()-start);
    if(tm.streamingError)throw Error(tm.streamingError);
    if(!changed){if(tm.backingJob||tm.encodedJob){const start=performance.now();await (tm.backingJob??tm.encodedJob);restoreWaitMs+=performance.now()-start;continue;}settled=!r.textureStreamingScan?.aborted;break;}changes++;
   }
   r.render(cam);await device.queue.onSubmittedWorkDone();
   return {distanceFactor:factor,...snapshot(),changes,settled,maxUpdateMs,restoreWaitMs,uploadedBytes:tm.uploadedBytes-uploaded,copiedBytes:tm.copiedBytes-copied,copySubmissions:tm.copySubmissions-submissions,scan:r.textureStreamingScan};
  }
  const near=await sample(.15),far=await sample(8);
  // Exercise the same automatic policy used by live streaming. Synthetic ticks
  // model stable demand, not elapsed gameplay; await each bounded codec job.
  let cpuBacking={supported:typeof CompressionStream==='function'&&typeof DecompressionStream==='function'};
  if(cpuBacking.supported){
   const sourceBefore=tm.report().sourceBytes,jobsBefore=tm.autoBackingJobs,archivedBefore=tm.archivedBytes;
   let archiveMs=0,maxArchiveMs=0;tm.autoBackingEnabled=true;tm.backingStableSince=null;tm.backingLastTick=null;
   for(let i=0;i<21+tm.handles.size*16;i++){
    const start=performance.now();r.updateTextureStreaming(now+=100);
    if(tm.backingError)throw Error(tm.backingError);
    if(tm.backingJob){await tm.backingJob;const ms=performance.now()-start;archiveMs+=ms;maxArchiveMs=Math.max(maxArchiveMs,ms);}
    else if(i>=20)break;
   }
   const report=tm.report(),sourceArchived=report.sourceBytes,archivedLevels=report.archivedLevels,savedBytes=tm.archivedBytes-archivedBefore;
   tm.autoBackingEnabled=false;
   if(sourceBefore-sourceArchived!==savedBytes)throw Error('GLB CPU backing accounting mismatch');
   cpuBacking={supported:true,autoJobs:tm.autoBackingJobs-jobsBefore,sourceBefore,sourceArchived,savedBytes,archivedLevels,archiveMs,maxArchiveMs,farCombinedBytes:sourceArchived+far.globalResidentBytes};
  }
  const returned=await sample(.15);
  if(cpuBacking.supported){
   const start=performance.now();for(const h of tm.handles)if(h.source.levels.some(l=>l.archived))await tm.restoreSource(h);
   cpuBacking.cleanupRestoreMs=performance.now()-start;cpuBacking.sourceRestored=tm.report().sourceBytes;
   if(cpuBacking.sourceRestored!==cpuBacking.sourceBefore)throw Error('GLB CPU backing restore mismatch');
  }
  result={mode:'Frozen crowd, renderer demand, native GPU allocations; synthetic streaming ticks, no pixel or sustained timing benchmark',characters:count,before,near,far,returned,cpuBacking,farReductionPercent:near.residentBytes?100*(1-far.residentBytes/near.residentBytes):0,farReductionFromFullPercent:before.fullBytes?100*(1-far.residentBytes/before.fullBytes):0,farGlobalReductionPercent:before.globalResidentBytes?100*(1-far.globalResidentBytes/before.globalResidentBytes):0,farGlobalReductionFromFullPercent:before.globalFullBytes?100*(1-far.globalResidentBytes/before.globalFullBytes):0};
 }finally{
  try{tm.autoBackingEnabled=false;tm.backingDemand=null;if(tm.backingJob)await tm.backingJob;if(tm.encodedJob)await tm.encodedJob;for(const h of tm.handles)if(h.source.levels.some(l=>l.archived))await tm.restoreSource(h);crowd?.destroy();source.root.setEnabled(saved.root);r.textureStreamingEnabled=false;
   // Free excess residency before restoring finer mips; preserve requestedMip.
   for(const [h,m] of original)if(h.baseMip<m)tm.replace(h,m);
   for(const [h,m] of original)if(h.baseMip>m){if(h.source.encoded){const request=h.requestedMip;try{await tm.setMipAsync(h,m);}finally{h.requestedMip=request;}}else tm.replace(h,m);}
   r.render(returnCamera);await device.queue.onSubmittedWorkDone();
  }finally{tm.autoBackingEnabled=saved.auto;tm.backingDemand=null;tm.backingLastTick=null;r.textureStreamingEnabled=saved.enabled;r.materialStreamingEnabled=saved.materialStreaming;r.textureIdleSince=saved.idle;r.textureStreamingTime=saved.time;r.textureStreamingScan=saved.scan;r.geometryMetricsInterval=saved.metrics;tm.streamingChanges=saved.changes;tm.streamingError=saved.error;validation=await device.popErrorScope();}
 }
 if(validation)throw Error(validation.message);
 if(tm.handles.size!==original.size||[...original].some(([h,m])=>!tm.handles.has(h)||h.baseMip!==m)||tm.bytes!==before.globalResidentBytes||tm.report().sourceBytes!==before.sourceBytes)throw Error('GLB texture audit did not restore original residency');
 return {...result,restoredOriginal:true};
}
