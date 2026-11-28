import {releaseStaticMesh} from '../../src/gpu/resources.js';
import {CAMERA_BASE_BYTES,CAMERA_BYTES} from '../../src/renderer/fog.js';
// Real HDR, conservative Hi-Z and shadow cache checks. Isolated above the scene.
export async function auditWind(engine,returnCamera,box,wallMaterial){
 const r=engine.renderer,w=engine.wind,d=r.device,entities=[];
 const saved={wind:w.settings,sky:r.environment.background,fog:r.fog.enabled,shadows:r.shadows.enabled,cache:r.shadows.cache,occlusion:r.occlusion.enabled,occlusionCache:r.occlusion.cache,culling:r.culling,metrics:r.geometryMetricsInterval,lod:r.lod.enabled,impostors:r.impostors.enabled,threshold:r.impostors.threshold,time:r.lastGameTime,unscaled:r.lastUnscaledTime};
 const zones=[...(engine.world.components.get('windZone')??[])].map(c=>[c,c.enabled]);
 const lights=[...(engine.world.components.get('light')??[])].map(c=>[c,c.enabled]);
 const create=name=>{const e=engine.createEntity(name);entities.push(e);return e;};
 const compare=(a,b)=>{if(a.length!==b.length)throw Error('Wind audit resolution changed');let count=0;for(let i=0;i<a.length;i++)if(a[i]!==b[i])count++;return count;};
 let mesh,mat,opaque,result;
 d.pushErrorScope('validation');
 try{
  for(const [c] of zones)c.enabled=false;
  for(const [c] of lights)c.entity.setComponentEnabled('light',false);
  r.environment.background=false;r.fog.enabled=false;r.shadows.enabled=false;r.shadows.cache=true;r.occlusion.enabled=false;r.occlusion.cache=true;r.culling=true;r.geometryMetricsInterval=0;
  const cam=create('Wind audit camera');cam.transform.setPosition(0,10000,0);cam.addComponent('camera',{target:[0,10000,-1],near:.1,far:35,fov:60});
  const sx=Math.min(1,Math.max(.01,r.width/r.height));
  // Upright plane with root at Y=0; 3 rows allow a non-rigid bend.
  mesh=r.createMesh({vertices:new Float32Array([-.3,0,0,0,0,1,0,0,.3,0,0,0,0,1,1,0,-.3,1,0,0,0,1,0,.5,.3,1,0,0,0,1,1,.5,-.3,2,0,0,0,1,0,1,.3,2,0,0,0,1,1,1]),indices:new Uint16Array([0,1,2,2,1,3,2,3,4,4,3,5]),radius:Math.hypot(.3,2)});
  mat=r.createMaterial({color:[.3,.8,.12,1],unlit:true,alphaMode:'mask'});
  const plant=create('Wind audit receiver');plant.transform.setPosition(0,9999,-10).setScale(sx,1,1);plant.addComponent('render',{mesh,material:mat,occluder:true,castShadows:true,lod:false});engine.createWind(plant,{maxDisplacement:sx});
  const sample=async(t=0)=>{r.captureGeometry=true;r.render(cam,{...engine.time,time:t,deltaTime:0,unscaledDeltaTime:0});const geometry=await r.measureGeometry(),pixels=await r.readHDR();return {geometry,pixels,stats:{...r.stats}};};
  w.configure({enabled:false,velocity:[0,0,0],gust:0,turbulence:0});const calm=await sample();
  w.configure({enabled:true,velocity:[10,0,0],gust:0,turbulence:0});const windy=await sample(),repeat=await sample();
  const changedChannels=compare(calm.pixels,windy.pixels),repeatDifferentChannels=compare(windy.pixels,repeat.pixels);
  if(!changedChannels||repeatDifferentChannels||windy.stats.windInstanceUploadBytes!==0)throw Error('Wind HDR or instance upload mismatch');
  plant.updateComponent('wind',{windLOD:5});const lodOff=await sample();const lodOffDifferentChannels=compare(calm.pixels,lodOff.pixels);
  const lodBatch=[...r.batches.values()].find(b=>b.items.some(c=>c.entity===plant));
  if(lodOffDifferentChannels||lodBatch.windActive)throw Error('Wind LOD did not bypass vertex variant');
  plant.updateComponent('wind',{windLOD:false});const lodRestored=await sample();const lodRestoreDifferentChannels=compare(windy.pixels,lodRestored.pixels);
  if(lodRestoreDifferentChannels)throw Error('Wind LOD reentry mismatch');
  plant.updateComponent('wind',{windLOD:'auto'});
  w.configure({velocity:[0,0,0]});const zone=create('Wind audit local zone');zone.transform.setPosition(0,9999,-10);const z=engine.createWindZone(zone,{radius:5,velocity:[10,0,0]});const local=await sample();const localDifferentChannels=compare(windy.pixels,local.pixels);if(localDifferentChannels)throw Error('Local wind HDR mismatch');z.enabled=false;
  w.configure({velocity:[10,0,0]});const wall=create('Wind audit occluder');wall.transform.setPosition(0,10000,-5).setScale(16,16,1);wall.addComponent('render',{mesh:box,material:wallMaterial,occluder:true,castShadows:false,lod:false,impostor:false});
  const frustum=await sample();r.occlusion.enabled=true;const hiz=await sample(),cached=await sample();
  const occlusionDifferentChannels=compare(frustum.pixels,hiz.pixels);
  const detail=(a,b,c)=>JSON.stringify({frustum:a.geometry.visibleInstances,hiz:b.geometry.visibleInstances,cached:c.stats.occlusionCached,occluders:b.stats.occluders,rejected:b.geometry.occlusionRejected,width:r.width,height:r.height});
  // The expanded original sphere can touch padded far-depth cells; retaining it is legal.
  if(occlusionDifferentChannels||frustum.geometry.visibleInstances!==2||![1,2].includes(hiz.geometry.visibleInstances)||cached.geometry.visibleInstances!==hiz.geometry.visibleInstances||!cached.stats.occlusionCached)throw Error('Wind conservative Hi-Z mismatch: '+detail(frustum,hiz,cached)+' pixelDelta='+occlusionDifferentChannels);
  // A compact receiver strictly inside covered cells must actually be rejected.
  plant.transform.setPosition(0,9999.75,-10).setScale(sx*.25,.25,.25);plant.updateComponent('wind',{maxDisplacement:sx*.25});
  r.occlusion.enabled=false;const compactFrustum=await sample();r.occlusion.enabled=true;const compactHiZ=await sample(),compactCached=await sample();
  const compactDifferentChannels=compare(compactFrustum.pixels,compactHiZ.pixels);
  if(compactDifferentChannels||compactFrustum.geometry.visibleInstances!==2||compactHiZ.geometry.visibleInstances!==1||!compactCached.stats.occlusionCached||compactCached.geometry.visibleInstances!==1)throw Error('Wind compact Hi-Z mismatch: '+detail(compactFrustum,compactHiZ,compactCached)+' pixelDelta='+compactDifferentChannels);
  plant.transform.setPosition(0,9999,-10).setScale(sx,1,1);plant.updateComponent('wind',{maxDisplacement:sx});
  wall.setEnabled(false);const revealed=await sample();if(revealed.geometry.visibleInstances!==1||compare(windy.pixels,revealed.pixels))throw Error('Wind reveal mismatch');r.occlusion.enabled=false;
  // A constant field can reuse the shadow cache. Changing only the wind must invalidate it.
  const light=create('Wind audit sun');light.addComponent('light',{type:'directional',direction:[-.3,-1,-.4],color:[1,1,1],intensity:1,castShadows:true,shadowDistance:20});r.shadows.enabled=true;
  await sample();const shadowCached=await sample();w.configure({velocity:[-10,0,0]});const shadowMoved=await sample();
  if(shadowCached.stats.shadowViews!==1||shadowCached.stats.shadowCachedViews!==1||shadowMoved.stats.shadowCachedViews!==0||!shadowMoved.stats.shadowDrawCalls)throw Error('Wind shadow cache mismatch');
  plant.updateComponent('wind',{windLOD:5});await sample();const distantCached=await sample();w.configure({velocity:[10,0,0]});const distantMoved=await sample();
  if(distantCached.stats.shadowCachedViews!==1||distantMoved.stats.shadowCachedViews!==1||distantMoved.stats.shadowDrawCalls!==0)throw Error('Wind LOD shadow cache mismatch');
  // Opaque receiver: explicitly force windLOD:false, so only the actual
  // impostor decision can turn it off. Reuse the calm baked mesh and atlas.
  opaque=r.createMaterial({color:[.3,.8,.12,1],unlit:true});
  plant.updateComponent('render',{material:opaque,occluder:false,lod:true,impostor:true});plant.updateComponent('wind',{windLOD:false});
  r.lod.enabled=true;r.impostors.enabled=true;r.impostors.threshold=r.height*Math.abs(r.proj[5])*mesh.radius/40;
  cam.getComponent('camera').far=200;light.updateComponent('light',{shadowDistance:160});
  if(!r.impostors.request(mesh,opaque))throw Error('Wind impostor request rejected');
  const key=r.impostors.key(mesh,opaque);for(let i=0;i<100&&!r.impostors.records.has(key);i++)r.impostors.tick();
  if(!r.impostors.records.has(key))throw Error('Wind impostor bake: '+r.impostors.error);
  w.configure({velocity:[10,0,0]});const meshNear=await sample();w.configure({velocity:[-10,0,0]});const meshNearOther=await sample();
  const nearChanged=compare(meshNear.pixels,meshNearOther.pixels);
  if(meshNear.geometry.impostorInstances!==0||meshNear.geometry.visibleInstances!==1||!nearChanged)throw Error('Wind near mesh not animated');
  // Structural churn unrelated to the wind receiver must keep its instance
  // binding and bent HDR pixels. Full refresh remains the reference.
  const windBatch=[...r.batches.values()].find(b=>b.items.some(c=>c.entity===plant)),windBinding=windBatch.computeGroup;
  const page=create('Independent wind audit page');page.transform.setPosition(1000,10000,-10);page.addComponent('render',{mesh:box,material:wallMaterial,castShadows:false,lod:false,impostor:false});
  const incremental=await sample(),retainedBinding=windBatch.computeGroup===windBinding;
  engine.world.touch();const forced=await sample();page.destroy();const restored=await sample();
  const batchReuse={retainedBinding,incrementalWindBytes:incremental.stats.windInstanceUploadBytes,forcedWindBytes:forced.stats.windInstanceUploadBytes,differentChannels:compare(incremental.pixels,forced.pixels),restoreChannels:compare(meshNearOther.pixels,restored.pixels)};
  if(!retainedBinding||batchReuse.incrementalWindBytes>=batchReuse.forcedWindBytes||batchReuse.differentChannels||batchReuse.restoreChannels)throw Error('Wind structural reuse mismatch '+JSON.stringify(batchReuse));

  plant.transform.setPosition(0,9999,-100);const proxy=await sample();w.configure({velocity:[10,0,0]});const proxyOther=await sample();
  const proxyDifferent=compare(proxy.pixels,proxyOther.pixels);
  if(proxy.geometry.impostorInstances!==1||proxy.geometry.submittedTriangles!==2||proxyDifferent||proxy.stats.windImpostorOnlyBatches<1||proxyOther.stats.shadowCachedViews!==1||proxyOther.stats.shadowDrawCalls!==0)throw Error('Wind impostor bypass: '+JSON.stringify({geometry:proxy.geometry,pixelDelta:proxyDifferent,batches:proxy.stats.windImpostorOnlyBatches,cached:proxyOther.stats.shadowCachedViews,draws:proxyOther.stats.shadowDrawCalls}));
  // Near member behind camera shares the batch; the far proxy must still be rigid.
  const mixed=create('Wind impostor mixed receiver');mixed.transform.setPosition(0,9999,10);mixed.addComponent('render',{mesh,material:opaque,castShadows:true,lod:true,impostor:true});engine.createWind(mixed,{maxDisplacement:sx,windLOD:false});
  const mixedA=await sample();w.configure({velocity:[-10,0,0]});const mixedB=await sample();const mixedDifferent=compare(mixedA.pixels,mixedB.pixels);
  if(mixedA.geometry.impostorInstances!==1||mixedDifferent||![...r.batches.values()].some(b=>b.items.some(c=>c.entity===mixed)&&b.windActive&&b.items.length===2))throw Error('Wind mixed impostor mismatch');
  mixed.destroy();plant.transform.setPosition(0,9999,-10);w.configure({velocity:[10,0,0]});const meshReturn=await sample();const returnDifferent=compare(meshNear.pixels,meshReturn.pixels);
  if(meshReturn.geometry.impostorInstances!==0||returnDifferent)throw Error('Wind impostor return mismatch');
  const impostorLOD={nearChanged,proxyDifferent,mixedDifferent,returnDifferent,impostorTriangles:proxy.geometry.submittedTriangles,impostorOnlyBatches:proxy.stats.windImpostorOnlyBatches,cachedViews:proxyOther.stats.shadowCachedViews,shadowDraws:proxyOther.stats.shadowDrawCalls};
  result={batchReuse,impostorLOD,lodOffDifferentChannels,lodRestoreDifferentChannels,compactDifferentChannels,compactFrustumVisible:compactFrustum.geometry.visibleInstances,compactHiZVisible:compactHiZ.geometry.visibleInstances,distantShadowCachedViews:distantMoved.stats.shadowCachedViews,distantShadowDraws:distantMoved.stats.shadowDrawCalls,mode:'Native HDR pixel equality, geometry counts and shadow cache; not a sustained GPU timing benchmark',changedChannels,repeatDifferentChannels,localDifferentChannels,occlusionDifferentChannels,frustumVisible:frustum.geometry.visibleInstances,hizVisible:hiz.geometry.visibleInstances,revealedVisible:revealed.geometry.visibleInstances,windInstanceUploadBytes:windy.stats.windInstanceUploadBytes,shadowCachedViews:shadowCached.stats.shadowCachedViews,shadowMovedCachedViews:shadowMoved.stats.shadowCachedViews,shadowMovedDraws:shadowMoved.stats.shadowDrawCalls,cameraExtraBytes:CAMERA_BYTES-CAMERA_BASE_BYTES};
 }finally{
  for(const e of entities.reverse())if(!e.destroyed)e.destroy();if(opaque){r.impostors.invalidate(opaque);r.materials.delete(opaque);r.resources.release(opaque.buffer);}r.lod.enabled=saved.lod;r.impostors.threshold=saved.threshold;r.impostors.enabled=saved.impostors;if(mesh)releaseStaticMesh(r,mesh);if(mat){r.materials.delete(mat);r.resources.release(mat.buffer);}
  for(const [c,enabled] of zones)c.enabled=enabled;for(const [c,enabled] of lights)c.entity.setComponentEnabled('light',enabled);
  w.configure(saved.wind);r.environment.background=saved.sky;r.fog.enabled=saved.fog;r.shadows.enabled=saved.shadows;r.shadows.cache=saved.cache;r.occlusion.enabled=saved.occlusion;r.occlusion.cache=saved.occlusionCache;r.culling=saved.culling;r.geometryMetricsInterval=saved.metrics;r.lastGameTime=saved.time;r.lastUnscaledTime=saved.unscaled;
  try{r.render(returnCamera);await d.queue.onSubmittedWorkDone();}finally{const error=await d.popErrorScope();if(error)throw Error(error.message);}
 }
 return result;
}
