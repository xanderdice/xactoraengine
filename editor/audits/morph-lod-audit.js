import {skinFixture} from './skinning-audit.js';
import {packSkin,referenceSkin,skinRadius} from '../../src/renderer/skinning.js';
import {packMorph,referenceMorph,morphRadius} from '../../src/renderer/morph.js';
import {MorphState,createMorphTrack} from '../../src/animation/morph.js';
import {transitionDepth} from '../../src/renderer/lod-policy.js';
import {maxVertexError} from './animated-glb-audit.js';

export async function auditMorphLOD(engine,returnCamera,material){
 const r=engine.renderer,s=r.skinning,f=skinFixture(),packed=packSkin(f.geometry,f.joints,f.weights,f.skeleton),morph=packMorph(3,[{position:new Float32Array([.02,0,0,0,0,0,0,0,0])}]);
 const saved={enabled:s.morphLODEnabled,culling:s.cullingEnabled,frustum:r.culling,occlusion:r.occlusion.enabled,shadows:r.shadows.enabled,metrics:r.geometryMetricsInterval,mode:r.lod.mode,profile:r.lod.profile};
 const baseline=s.assets.size,meshBaseline=s.meshes.size,actors=[],meshes=[];let asset,camera,result;
 const check=(v,msg)=>{if(!v)throw Error('Morph LOD: '+msg);};
 try{
  s.morphLODEnabled=true;s.cullingEnabled=true;r.culling=true;r.occlusion.enabled=false;r.shadows.enabled=false;r.geometryMetricsInterval=0;r.lod.configure({mode:'auto',profile:'balanced'});r.resize();
  asset=s.createAsset(f.geometry,f.joints,f.weights,f.skeleton,morph);
  for(const w of [1,-1]){const a=engine.createEntity('Morph LOD audit');actors.push(a);a.transform.setPosition(0,10000,0);a.addComponent('animator',{skeleton:f.skeleton,clip:f.clip,seek:.5,playing:false,updateHz:60});const track=createMorphTrack(new Float32Array([0,1]),new Float32Array([w,2*w]),1),state=new MorphState([w],['test'],new Map([[f.clip,track]])),m=s.createMesh(asset,a,state,{sharePose:true});meshes.push(m);a.addComponent('render',{mesh:m,material,castShadows:false});}
  camera=engine.createEntity('Morph LOD camera');camera.addComponent('camera',{target:[0,10000,0],fov:60,near:.1,far:10000});engine.animation.update(0,camera);
  const radius=skinRadius(asset.radius+morphRadius(morph,[2]),engine.animation.getPose(actors[0]).palette);
  const setPixels=p=>camera.transform.setPosition(0,10000,transitionDepth(radius,r.height,60,p));
  const snapshot=async()=>{const geometry=await r.captureGeometryNow(camera),slots=new Set(meshes.map(m=>m.slot));check(geometry.visibleInstances===2,'visibility changed');return {visibleInstances:geometry.visibleInstances,slots:slots.size,suppressed:meshes.filter(m=>m.morphLODOff).length,outputBytes:[...slots].reduce((n,m)=>n+m.vertex.size+m.palette.size+m.morphWeights.size,0),dispatches:s.stats.skinDispatches,skippedEntries:s.stats.skinMorphLODSkippedEntries};};
  const error=async suppressed=>{let e=0;for(const [i,m] of meshes.entries()){const pose=engine.animation.getPose(actors[i]),w=m.morphState.sample(f.clip,engine.animation.getSampleTime(actors[i])),expected=referenceSkin(suppressed?f.geometry.vertices:referenceMorph(f.geometry.vertices,morph,w),packed.data,pose.palette);e=Math.max(e,maxVertexError(await s.readMesh(m),expected));}check(e<1e-5,'GPU deformation mismatch');return e;};
  setPixels(120);const near=await snapshot(),nearError=await error(false);check(near.slots===2&&near.suppressed===0,'near expressions lost');
  setPixels(8);s.morphLODEnabled=false;const farOff=await snapshot();check(farOff.slots===2,'baseline expressions lost');s.morphLODEnabled=true;const farOn=await snapshot(),farError=await error(true);check(farOn.slots===1&&farOn.suppressed===2&&farOn.skippedEntries===1,'far slots or kernel incorrect');r.render(camera);check(s.stats.skinDispatches===0,'unchanged dispatch');
  for(const a of actors)a.getComponent('animator').seek=.75;engine.animation.update(0,camera);await snapshot();const advancedError=await error(true);
  setPixels(120);const restored=await snapshot(),restoredError=await error(false);check(restored.slots===2&&restored.suppressed===0,'latest expression not restored');
  result={near,farOff,farOn,restored,nearError,farError,advancedError,restoredError,slotReductionPercent:100*(1-farOn.slots/farOff.slots)};
 }finally{for(const a of actors)a.destroy();for(const m of meshes)s.releaseMesh(m);if(asset)s.releaseAsset(asset);camera?.destroy();s.morphLODEnabled=saved.enabled;s.cullingEnabled=saved.culling;r.culling=saved.frustum;r.occlusion.enabled=saved.occlusion;r.shadows.enabled=saved.shadows;r.geometryMetricsInterval=saved.metrics;r.lod.configure({mode:saved.mode,profile:saved.profile});r.render(returnCamera);}
 check(s.assets.size===baseline&&s.meshes.size===meshBaseline,'resource leak');return {...result,released:true};
}
