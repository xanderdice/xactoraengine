import {robotSkinGeometry,robotSkeleton,robotWalk} from './animation-rig.js';
import {packSkin,referenceSkin} from '../../src/renderer/skinning.js';
import {MorphState} from '../../src/animation/morph.js';
import {packMorph,referenceMorph} from '../../src/renderer/morph.js';
import {skinFixture} from './skinning-audit.js';
import {maxVertexError} from './animated-glb-audit.js';

// Self-contained synthetic crowd, no colliders or duplicated source geometry.
export function createCrowd(engine,material,count,{baseY=10000,playing=true}={}){
 if(![100,500,1000].includes(count))throw Error('Crowd: expected 100, 500 or 1000 actors');
 const r=engine.renderer,s=r.skinning,f=robotSkinGeometry(),asset=s.createAsset(f.geometry,f.joints,f.weights,robotSkeleton),actors=[],meshes=[],side=Math.ceil(Math.sqrt(count)),spacing=1.6;
 let camera,dead=false;
 function destroy(){if(dead)return;dead=true;for(const actor of actors)actor.destroy();for(const mesh of meshes)s.releaseMesh(mesh);s.releaseAsset(asset);camera?.destroy();}
 try{
  for(let i=0;i<count;i++){const actor=engine.createActant('Crowd actor '+i);actors.push(actor);actor.transform.setPosition((i%side-(side-1)/2)*spacing,baseY,(Math.floor(i/side)-(side-1)/2)*spacing);actor.addComponent('animator',{skeleton:robotSkeleton,clip:robotWalk,seek:(i%4)/4,updateHz:30,playing});const mesh=s.createMesh(asset,actor,null,{sharePose:true});meshes.push(mesh);actor.addComponent('render',{mesh,material,color:[[.25,.65,.9,1],[.8,.45,.2,1],[.4,.8,.4,1],[.7,.4,.85,1]][i%4],castShadows:false});}
  r.resize();const distance=side*spacing*2.2*Math.max(1,r.height/r.width);camera=engine.createActant('Crowd camera');camera.transform.setPosition(0,baseY+distance*.9,distance*.55);camera.addComponent('camera',{target:[0,baseY+.8,0],near:.1,far:distance*3+10,fov:60});
  return {actors,meshes,asset,camera,destroy,f};
 }catch(e){destroy();throw e;}
}

export async function auditCrowd(engine,returnCamera,material){
 const r=engine.renderer,s=r.skinning,baselineAssets=s.assets.size,baselineMeshes=s.meshes.size,saved={culling:r.culling,occlusion:r.occlusion.enabled,shadows:r.shadows.enabled,metrics:r.geometryMetricsInterval};
 const samples=[];let crowd,morphAsset,morphActors=[],morphMeshes=[],morphResult;
 const check=(v,msg)=>{if(!v)throw Error('Animated instancing: '+msg);};
 try{
  r.culling=true;r.occlusion.enabled=false;r.shadows.enabled=false;r.geometryMetricsInterval=0;
  for(const count of [100,500,1000]){
   crowd=createCrowd(engine,material,count,{playing:false});const {actors,meshes,asset,camera,f}=crowd;engine.animation.update(0,camera);const geometry=await r.captureGeometryNow(camera),stats=s.stats,batches=[...r.batches.values()].filter(b=>b.mesh.skinAsset===asset);check(batches.length===4&&batches.reduce((n,b)=>n+b.items.length,0)===count,'batch count');check(geometry.visibleInstances===count,'GPU visibility: '+geometry.visibleInstances+' / '+count);check(new Set(meshes.map(m=>m.vertex)).size===4,'output sharing');const packed=packSkin(f.geometry,f.joints,f.weights,robotSkeleton);let maxError=0;for(let i=0;i<4;i++){const actual=await s.readMesh(meshes[i]),expected=referenceSkin(f.geometry.vertices,packed.data,engine.animation.getPose(actors[i]).palette);maxError=Math.max(maxError,maxVertexError(actual,expected));}check(maxError<1e-5,'GPU output precision');const outputBytes=[...new Set(meshes.map(m=>m.slot))].reduce((n,m)=>n+m.vertex.size+m.palette.size,0),independentBytes=count*(meshes[0].vertex.size+meshes[0].palette.size);r.render(camera);check(s.stats.skinDispatches===0,'unchanged pose dispatched');const unchangedDispatches=s.stats.skinDispatches;const initialSlots=meshes.map(m=>m.slot);
   // Advance all phases simultaneously: keep existing allocations and draw groups.
   for(const a of actors)a.getComponent('animator').playing=true;engine.animation.update(1/30,camera);r.render(camera);check(meshes.every((m,i)=>m.slot===initialSlots[i]),'stable phase groups changed buffers');check([...r.batches.values()].filter(b=>b.mesh.skinAsset===asset).length===4,'advancing groups');
   samples.push({actors:count,poseGroups:4,mainBatches:batches.length,visibleInstances:geometry.visibleInstances,submittedTriangles:geometry.submittedTriangles,outputBytes,independentBytes,outputBytesSavedPercent:100*(1-outputBytes/independentBytes),batchReductionPercent:100*(1-batches.length/count),unchangedDispatches,maxError,firstFrameSharedSlots:stats.skinSharedSlots});
   crowd.destroy();crowd=null;r.render(returnCamera);
  }
  const f=skinFixture(),packed=packSkin(f.geometry,f.joints,f.weights,f.skeleton),morph=packMorph(3,[{position:new Float32Array([.25,0,0,0,0,0,0,0,0])}]);morphAsset=s.createAsset(f.geometry,f.joints,f.weights,f.skeleton,morph);
  for(let i=0;i<2;i++){const a=engine.createActant('Morph sharing audit');morphActors.push(a);a.transform.setPosition(i,10000,0);a.addComponent('animator',{skeleton:f.skeleton,clip:f.clip,playing:false,seek:.5,updateHz:60});const m=s.createMesh(morphAsset,a,new MorphState([0],['test']),{sharePose:true});morphMeshes.push(m);a.addComponent('render',{mesh:m,material,castShadows:false});}
  engine.animation.update(0,returnCamera);r.render(returnCamera);const [a,b]=morphMeshes;check(a.vertex===b.vertex,'equal morphs not shared');b.morphState.setWeights([.75]);r.render(returnCamera);check(a.vertex!==b.vertex,'different morphs share incorrectly');let maxError=0;for(const [i,m] of morphMeshes.entries()){const expected=referenceSkin(referenceMorph(f.geometry.vertices,morph,[i*.75]),packed.data,engine.animation.getPose(morphActors[i]).palette);maxError=Math.max(maxError,maxVertexError(await s.readMesh(m),expected));}check(maxError<1e-5,'morph output precision');b.morphState.reset();r.render(returnCamera);check(a.vertex===b.vertex,'reset morph not merged');morphResult={sharedInitially:true,splitDifferentWeights:true,mergedOnReset:true,maxError};
 }finally{crowd?.destroy();for(const a of morphActors)a.destroy();for(const m of morphMeshes)s.releaseMesh(m);if(morphAsset)s.releaseAsset(morphAsset);r.culling=saved.culling;r.occlusion.enabled=saved.occlusion;r.shadows.enabled=saved.shadows;r.geometryMetricsInterval=saved.metrics;r.render(returnCamera);}
 check(s.assets.size===baselineAssets&&s.meshes.size===baselineMeshes,'asset or mesh leak');return {samples,morph:morphResult,released:true};
}
