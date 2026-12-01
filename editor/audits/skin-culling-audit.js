import {skinFixture} from './skinning-audit.js';
import {packSkin,referenceSkin} from '../../src/renderer/skinning.js';
import {maxVertexError} from './animated-glb-audit.js';
// Isolated, fixed camera, four phase groups. All but one group are far outside
// its frustum. Compare actual indirect visibility, then reveal a changed pose.
export async function auditSkinCulling(engine,returnCamera,material){
 const r=engine.renderer,s=r.skinning,f=skinFixture(),packed=packSkin(f.geometry,f.joints,f.weights,f.skeleton),baseline=s.assets.size,meshBaseline=s.meshes.size;
 const saved={culling:s.cullingEnabled,frustum:r.culling,occlusion:r.occlusion.enabled,shadows:r.shadows.enabled,metrics:r.geometryMetricsInterval};
 const actors=[],meshes=[];let asset,camera,result;
 const check=(v,msg)=>{if(!v)throw Error('Animation culling: '+msg);};
 try{
  r.culling=true;r.occlusion.enabled=false;r.shadows.enabled=false;r.geometryMetricsInterval=0;
  asset=s.createAsset(f.geometry,f.joints,f.weights,f.skeleton);
  for(let i=0;i<100;i++){const a=engine.createActant('Skin visibility audit');actors.push(a);a.transform.setPosition(i%4===0?0:1000,10000,0);a.addComponent('animator',{skeleton:f.skeleton,clip:f.clip,seek:(i%4)*.2,playing:false,updateHz:60});const m=s.createMesh(asset,a,null,{sharePose:true});meshes.push(m);a.addComponent('render',{mesh:m,material,castShadows:false});}
  camera=engine.createActant('Skin visibility camera');camera.transform.setPosition(0,10000,20);camera.addComponent('camera',{target:[0,10001,0],fov:60,near:.1,far:100});engine.animation.update(0,camera);
  const snapshot=async enabled=>{s.cullingEnabled=enabled;const geometry=await r.captureGeometryNow(camera),slots=new Set(meshes.map(m=>m.slot).filter(Boolean));return {enabled,visibleInstances:geometry.visibleInstances,submittedTriangles:geometry.submittedTriangles,slots:slots.size,outputBytes:[...slots].reduce((n,m)=>n+m.vertex.size+m.palette.size,0),activeMeshes:meshes.filter(m=>!!s.resolveMesh(m)).length};};
  const off=await snapshot(false),on=await snapshot(true);check(off.visibleInstances===25&&on.visibleInstances===25&&off.submittedTriangles===on.submittedTriangles,'visibility changed');check(off.slots===4&&on.slots===1&&on.activeMeshes===25,'hidden slots not released');
  for(const a of actors)a.getComponent('animator').playing=true;engine.animation.update(.1,camera);r.render(camera);check(meshes[1].slot===null,'hidden mesh still allocated');
  actors[1].transform.setPosition(0,10000,0);const geometry=await r.captureGeometryNow(camera);check(geometry.visibleInstances===26&&!!meshes[1].slot,'reentry lost');const actual=await s.readMesh(meshes[1]),expected=referenceSkin(f.geometry.vertices,packed.data,engine.animation.getPose(actors[1]).palette),error=maxVertexError(actual,expected);check(error<1e-5,'stale pose on reentry');
  result={off,on,culledMeshes:100-on.activeMeshes,slotReductionPercent:100*(1-on.slots/off.slots),outputReductionPercent:100*(1-on.outputBytes/off.outputBytes),reentryVisible:geometry.visibleInstances,reentryError:error};
 }finally{for(const a of actors)a.destroy();for(const m of meshes)s.releaseMesh(m);if(asset)s.releaseAsset(asset);camera?.destroy();s.cullingEnabled=saved.culling;r.culling=saved.frustum;r.occlusion.enabled=saved.occlusion;r.shadows.enabled=saved.shadows;r.geometryMetricsInterval=saved.metrics;r.render(returnCamera);}
 check(s.assets.size===baseline&&s.meshes.size===meshBaseline,'resource leak');return {...result,released:true};
}
