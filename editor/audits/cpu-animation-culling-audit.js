import {skeletalLODFixture} from './skeletal-lod-audit.js';
import {referenceSkin} from '../../src/renderer/skinning.js';
import {maxVertexError} from './animated-glb-audit.js';

// Same camera, animation clocks and GPU culling in both arms. Only deferred
// CPU evaluation changes. Other live animators remain in global CPU counters.
export async function auditCPUAnimationCulling(engine,returnCamera,material){
 const r=engine.renderer,s=r.skinning,anim=engine.animation,f=skeletalLODFixture(),baseline=s.assets.size,meshBaseline=s.meshes.size;
 const saved={cpu:anim.cpuCullingEnabled,cull:s.cullingEnabled,frustum:r.culling,shadows:r.shadows.enabled,occlusion:r.occlusion.enabled,metrics:r.geometryMetricsInterval};
 const actors=[],meshes=[];let asset,camera,result;
 const check=(v,msg)=>{if(!v)throw Error('CPU animation culling: '+msg);},median=v=>v.sort((a,b)=>a-b)[Math.floor(v.length/2)];
 try{
  s.cullingEnabled=true;r.culling=true;r.shadows.enabled=false;r.occlusion.enabled=false;r.geometryMetricsInterval=0;
  asset=s.createAsset(f.geometry,f.joints,f.weights,f.skeleton);
  for(let i=0;i<100;i++){const a=engine.createActant('CPU animation culling audit');actors.push(a);a.transform.setPosition(i%4===0?0:1000,10000,0);a.addComponent('animator',{skeleton:f.skeleton,clip:f.clip,seek:(i%4)*.25,playing:true,updateHz:30,_renderOnly:true});const m=s.createMesh(asset,a,null,{sharePose:true});meshes.push(m);a.addComponent('render',{mesh:m,material,castShadows:false});}
  camera=engine.createActant('CPU animation culling camera');camera.transform.setPosition(0,10000,20);camera.addComponent('camera',{target:[0,10000,0],fov:60,near:.1,far:100});
  const samples=[];
  for(const enabled of [false,true]){
   anim.cpuCullingEnabled=enabled;for(const [i,a] of actors.entries())a.updateComponent('animator',{seek:(i%4)*.25,playRevision:enabled?2:1});
   const cpu=[],submit=[],total=[],bones=[],evaluations=[],deferred=[],early=[];
   for(let i=0;i<20;i++){const a=anim.update(1/30,camera,{deferRenderPoses:true});r.render(camera);if(i>=4){cpu.push(a.stepMs+a.deferredMs);submit.push(r.stats.cpuSubmitMs);total.push(a.stepMs+r.stats.cpuSubmitMs);bones.push(a.bonesEvaluated);evaluations.push(a.poseEvaluations);deferred.push(actors.filter(e=>anim.isDeferred(e)).length);early.push(meshes.filter(m=>m.culled&&anim.isDeferred(m.skinActor)).length);}await r.device.queue.onSubmittedWorkDone();}
   const geometry=await r.captureGeometryNow(camera),slots=new Set(meshes.map(m=>m.slot).filter(Boolean));samples.push({enabled,visibleInstances:geometry.visibleInstances,submittedTriangles:geometry.submittedTriangles,slots:slots.size,deferredActorsP50:median(deferred),earlyRejectedMeshesP50:median(early),bonesP50:median(bones),poseEvaluationsP50:median(evaluations),animationCpuP50Ms:median(cpu),cpuSubmitP50Ms:median(submit),updatePlusSubmitP50Ms:median(total),frames:16});
  }
  check(samples.every(a=>a.visibleInstances===25&&a.submittedTriangles===25*f.geometry.indices.length/3&&a.slots===1),'render output changed');check(samples[0].deferredActorsP50===0&&samples[1].deferredActorsP50===75,'hidden actors evaluated');
  // Reenter without an extra animation update: render must resolve the most
  // recent deferred time, not the pose last seen on-screen.
  actors[1].transform.setPosition(0,10000,0);const geometry=await r.captureGeometryNow(camera),actual=await s.readMesh(meshes[1]),expected=referenceSkin(f.geometry.vertices,f.packed.data,anim.getPose(actors[1]).palette),error=maxVertexError(actual,expected);check(geometry.visibleInstances===26&&error<1e-5,'reentry pose mismatch');
  result={actors:100,samples,reentryVisible:geometry.visibleInstances,reentryError:error,animationStepSeconds:1/30};
 }finally{for(const a of actors)a.destroy();for(const m of meshes)s.releaseMesh(m);if(asset)s.releaseAsset(asset);camera?.destroy();anim.cpuCullingEnabled=saved.cpu;s.cullingEnabled=saved.cull;r.culling=saved.frustum;r.shadows.enabled=saved.shadows;r.occlusion.enabled=saved.occlusion;r.geometryMetricsInterval=saved.metrics;anim.update(0,returnCamera);r.render(returnCamera);}
 check(s.assets.size===baseline&&s.meshes.size===meshBaseline,'resource leak');return {...result,released:true};
}
