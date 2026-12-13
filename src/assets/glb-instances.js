import {getGLBSourceIdentity} from './glb-identity.js';
import {releaseStaticMesh,materialUsesTexture} from '../gpu/resources.js';
import {retargetAnimationClip,retargetOptionsKey} from '../animation/retarget.js';
import {createGraphMotionController} from '../animation/graph-motion.js';
import {BlendTreeController} from '../animation/blend-tree.js';
import {AnimationController} from '../animation/state-machine.js';
import {createJointPlan,getAnimationRigDefinition} from '../animation/pose.js';
import {instantiateGLBNodes,applyGLBClip,registerGLBSimulationDefinition} from './glb-instance-nodes.js';
import {MorphState} from '../animation/morph.js';

export function releaseGLBResources(r, skinAssets, materials, staticMeshes, textureOwner, bakeOwner) {
    for (const a of skinAssets) r.skinning.releaseAsset(a);
    for (const m of materials) {
        r.impostors?.invalidate(m);
        r.materials?.delete(m);
        r.resources?.release(m.buffer);
    }
    for (const m of staticMeshes) {
        for (const level of m.lod?.meshes ?? [m]) releaseStaticMesh(r, level);
    }
    for (const owner of [textureOwner, bakeOwner]) {
        if (owner) r.textureManager?.releaseOwner(owner, h => materialUsesTexture(r.materials, h));
    }
}

export {getGLBSimulationDefinition} from './glb-instance-nodes.js';
// One immutable import blueprint, per-instance scene graph and animation state.
// GPU assets/materials outlive any one instance, including the original.
export function createGLBInstances(engine, source, shared){
 const r=engine.renderer,{rigs,animations,morphNodes,compatibility,warnings,materials,ownedMaterials,meshCache,skinAssets,sharePose,textureOwner,bakeOwner}=shared;
 const nodes=[],ids=new Map(),morphIds=new Map([...source.morphStates].map(([id,s])=>[s,id]));
 function describe(e,parent=-1){const i=nodes.length;ids.set(e,i);const t=e.transform, a=e.getComponent('animator'), c=e.getComponent('render');const data={name:e.name,parent,sourceKey:getGLBSourceIdentity(e)?.key,matrix:t.matrixOverride?.slice(),position:t.position.slice(),rotation:t.rotation.slice(),scale:t.scale.slice()};
  if(e._streamAsset)data.stream=e._streamAsset;
  if(a){const {actant,...config}=a;data.animator=config;}
  if(c){const {actant,mesh,...config}=c;data.render={config,mesh:mesh.skinAsset?null:mesh,asset:mesh.skinAsset,actor:mesh.skinActor,morph:morphIds.get(mesh.morphState)};}
  nodes.push(data);for(const child of e.children)describe(child,i);
 }
 describe(source.root);for(const d of nodes)if(d.render?.asset){d.render.actor=ids.get(d.render.actor);if(d.render.actor===undefined)throw Error('GLB clone actor missing');}
 const needed=new Set([0]);for(const [i,d] of nodes.entries())if(d.render||d.animator||d.stream)for(let p=i;p>=0&&!needed.has(p);p=nodes[p].parent)needed.add(p);
 const dependencies=new Map();for(const d of nodes)if(d.render?.asset){const {actor,asset}=d.render;let used=dependencies.get(actor);if(!used)dependencies.set(actor,used=new Set());for(const level of [asset,...(asset.levels??[])])for(const j of level.usedJoints??Array.from({length:nodes[actor].animator.skeleton.jointCount},(_,i)=>i))used.add(j);}
 const jointPlans=new Map([...dependencies].map(([actor,used])=>[actor,createJointPlan(nodes[actor].animator.skeleton,used)]));
 const actorIds=new Map([...source.actors].map(([key,e])=>[key,ids.get(e)]));
 const morphInfo=new Map([...source.morphStates].map(([node,state])=>[node,{defaults:state.defaults,names:state.names,tracks:state.tracks,name:morphNodes.get(node).name}]));
 function simulationDefinition({morph=false}={}){
  if(morphInfo.size&&!morph||nodes.some(d=>d.stream?.config.lightmap)||animations.some(a=>!Number.isInteger(a.sourceIndex)))throw Error('GLB simulation does not support morph, regional baked streaming or retargeted clips');
  const definitions=[],rigByNode=new Map();
  for(const [key,i] of actorIds){const rig=rigs.get(key);rigByNode.set(i,definitions.length);definitions.push(getAnimationRigDefinition(rig.skeleton,rig.clips));}
  const morphs=[...morphInfo].map(([node,m])=>{
   const key=morphNodes.get(node).key,rig=rigs.get(key),actor=actorIds.get(key);
   return {key:`node:${node}`,actor,defaults:m.defaults.slice(),names:[...m.names],tracks:[...m.tracks].map(([clip,t])=>[rig.clips.indexOf(clip),{width:t.width,interpolation:t.interpolation,times:t.times.slice(),values:t.values.slice()}])};
  });
  return {nodes:nodes.map(({name,parent,sourceKey,matrix,position,rotation,scale},i)=>({name,parent,sourceKey,matrix:matrix?.slice(),position:position.slice(),rotation:rotation.slice(),scale:scale.slice(),...(rigByNode.has(i)?{rig:rigByNode.get(i)}:{})})),rigs:definitions,animations:metadata.map(a=>({...a})),...(morphs.length?{morphs}:{})};
 }
 let metadata=Object.freeze(animations.map(a=>Object.freeze({name:a.name,duration:a.duration,sourceIndex:a.sourceIndex})));
 const resolve=clip=>{const index=typeof clip==='string'?animations.findIndex(a=>a.name===clip):clip;if(!Number.isInteger(index)||!animations[index]||typeof clip==='string'&&animations.filter(a=>a.name===clip).length!==1)throw Error('Unknown or ambiguous GLB clip: '+clip);return index;};
 let retargetCache=new WeakMap();
 const morphMetadata=Object.freeze([...morphInfo].map(([node,m])=>Object.freeze({node,name:m.name,targets:m.names})));
 let materialList=Object.freeze([...materials.values()]);const warningList=Object.freeze([...new Set(warnings)]),compat=Object.freeze({...compatibility});
 const staticMeshes=[...meshCache.values()];const roots=new Set();let disposed=false;
 function dispose(){
  if(disposed)return;disposed=true;
  try{releaseGLBResources(r,skinAssets.values(),ownedMaterials??materialList,staticMeshes,textureOwner,bakeOwner);}
  finally{
   // No live instance can use the import blueprint now. Public metadata and
   // mesh/material lists keep their existing post-destroy contract.
   nodes.length=0;needed.clear();jointPlans.clear();actorIds.clear();morphInfo.clear();
   rigs.clear();morphNodes.clear();meshCache.clear();skinAssets.clear();materials.clear();retargetCache=null;
  }
 }
 function instance(root,actors,morphStates,skinMeshes){const streams=[];try{const visit=e=>{if(e._streamAsset){const {asset,config}=e._streamAsset;streams.push(engine.staticStreaming.register(e,asset,config));}for(const c of e.children)visit(c);};visit(root);}catch(error){for(const s of streams)engine.staticStreaming.unregister(s);throw error;}roots.add(root);let controller=null;const meshes=[...staticMeshes,...skinMeshes];
  function alive(){if(root.destroyed)throw Error('GLB instance destroyed');}
  function stateFor(node){alive();const state=morphStates.get(node);if(!state)throw Error('GLB morph node inválido');return state;}
  function clearController(){if(controller){r.animation?.removeController(root,controller);controller=null;}for(const actor of actors.values()){const c=actor.getComponent('animator');if(c?._blendTree||c?._graphMotion){c._blendTree=null;c._graphMotion=null;c.playRevision=(c.playRevision??0)+1;}}}
  function play(index,{loop=true,speed=1,playing=true,seek=0,fade=0}={}){alive();if(!Number.isFinite(fade)||fade<0)throw Error('GLB fade inválido');if(!Number.isInteger(index)||!animations[index])throw Error('GLB animation index inválido');for(const [i,actor] of actors)applyGLBClip(actor,rigs.get(i).clips[index],{loop,speed,playing,seek,fade});}
  // A parent/scene destroy must release exactly the same ownership as model.destroy().
  root.onDestroy(()=>{clearController();for(const s of streams)engine.staticStreaming.unregister(s);for(const m of skinMeshes)r.skinning.releaseMesh(m);roots.delete(root);if(!roots.size)dispose();});
  const model={root,get meshes(){return streams.length?[...meshes,...engine.staticStreaming.meshesFor(streams)]:meshes;},get streaming(){return {primitives:streams.length,pages:streams.reduce((n,s)=>n+s.asset.pages.length,0),residentMeshes:streams.length?engine.staticStreaming.meshesFor(streams).length:0};},getStaticMesh(index,primitive){alive();return meshCache.get(`${index}:${primitive}`);},get materials(){return materialList;},warnings:warningList,compatibility:compat,animators:[...actors.values()],get animations(){return metadata;},morphs:morphMetadata,
   getAnimationClip(index,animatorIndex=0){alive();const key=[...actors.keys()][animatorIndex],clip=rigs.get(key)?.clips[index];if(!Number.isInteger(index)||!Number.isInteger(animatorIndex)||!clip)throw Error('GLB animation/animator index inválido');return clip;},
   addRetargetedAnimation(sourceClip,options={}){alive();if(rigs.size!==1||typeof [...rigs.keys()][0]!=='number')throw Error('Retargeting requires one skeletal GLB rig');const rig=rigs.values().next().value,key=retargetOptionsKey(options);let cached=retargetCache.get(sourceClip);if(cached?.has(key))return cached.get(key);const {clip,report}=retargetAnimationClip(sourceClip,rig.skeleton,options);if(animations.some(a=>a.name===clip.name))throw Error('Retarget clip name already exists: '+clip.name);const index=animations.length;animations.push({name:clip.name,duration:clip.duration});rig.clips.push(clip);metadata=Object.freeze([...metadata,Object.freeze({name:clip.name,duration:clip.duration})]);if(!cached)retargetCache.set(sourceClip,cached=new Map());const result=Object.freeze({index,clip,report});cached.set(key,result);return result;},
   getMorphWeights(node){const state=stateFor(node),actor=actors.get(morphNodes.get(node).key),c=actor.getComponent('animator');return state.sample(c?.enabled?c.clip:null,r.animation?.getSampleTime(actor)??0,r.animation?.getBlendSample?.(actor)).slice();},
   setMorphWeights(node,weights){stateFor(node).setWeights(weights);},resetMorphWeights(node){stateFor(node).reset();},
   playAnimation(index,options={}){alive();play(index,options);clearController();},
   createAnimationController(graph){alive();if(!r.animation?.addController)throw Error('Animation system unavailable');if(graph.states?.some(s=>s.tree)){let ready=false;const apply=(current,previous,weight,duration)=>{if(!ready)return;for(const [i,actor] of actors){const c=actor.getComponent('animator'),clips=rigs.get(i).clips;const map=m=>m?{...m,clip:clips[m.index],fromClip:m.source==null?null:clips[m.source],samples:m.samples?.map(q=>({clip:clips[q.index],weight:q.weight}))}:null;c.clip=clips[current.index];c._graphMotion={current:map(current),previous:map(previous),weight,duration};c.loop=current.loop;}};const next=createGraphMotionController(graph,{resolve,duration:i=>animations[i].duration,apply});clearController();ready=true;next.applyCurrent();controller=next;r.animation.addController(root,controller);return controller;}const indices=new Map();for(const state of graph.states??[]){const index=resolve(state.clip);indices.set(state.name,index);}const next=new AnimationController(graph,{duration:s=>animations[indices.get(s.name)].duration,play:(s,fade)=>play(indices.get(s.name),{loop:s.loop,speed:s.speed,seek:s.seek,fade})});clearController();controller=next;r.animation.addController(root,controller);return controller;},
   createBlendTreeController(tree,options={}){alive();if(!r.animation?.addController)throw Error('Animation system unavailable');const indices=new Map();for(const point of tree.points??[]){const index=resolve(point.clip);indices.set(point,index);}const next=new BlendTreeController(tree,{...options,duration:p=>animations[indices.get(p)].duration,apply:sample=>{for(const [i,actor] of actors){const c=actor.getComponent('animator'),clips=rigs.get(i).clips;if(sample.samples){const samples=sample.samples.map(q=>({clip:clips[indices.get(q.point)],weight:q.weight})),clip=samples.at(-1).clip;c.clip=clip;c.loop=true;c._graphMotion={current:{clip,samples,phase:sample.phase,duration:sample.duration,loop:true},previous:null,weight:1,duration:0};continue;}const lower=clips[indices.get(sample.lower)],upper=clips[indices.get(sample.upper)];c.clip=upper;const mix=c._blendTree??(c._blendTree={});mix.fromClip=lower===upper?null:lower;mix.phase=sample.phase;mix.duration=sample.duration;mix.weight=lower===upper?1:sample.weight;}}});clearController();controller=next;next.update(0);r.animation.addController(root,controller);return controller;},
   clearAnimationController(){clearController();},
   instantiate(options={}){alive();return instantiate(options);},
   replaceBorrowedMaterial(previous,next){
    alive();if(!materialList.includes(previous))return false;
    if(!ownedMaterials||ownedMaterials.includes(previous)||ownedMaterials.includes(next)||!r.materials.has(next))throw Error('Invalid borrowed GLB material replacement');
    if(previous===next)return true;
    if(nodes.some(d=>d.stream?.config.material===previous)&&next.alphaMode!=='opaque')throw Error('Streamed GLB requires opaque material');
    // Update both the immutable import recipe's material references and live renders.
    for(const d of nodes){if(d.render?.config.material===previous)d.render.config.material=next;if(d.stream?.config.material===previous)d.stream.config.material=next;}
    const rootIds=new Set([...roots].map(root=>root.guid));
    for(const source of engine.staticStreaming?.sources??[])if(source.config.material===previous&&rootIds.has(getGLBSourceIdentity(source.actant)?.rootGuid))source.config.material=next;
    materialList=Object.freeze(materialList.map(m=>m===previous?next:m));
    for(const modelRoot of roots){const queue=[modelRoot];for(let i=0;i<queue.length;i++){const e=queue[i];if(e.getComponent('render')?.material===previous)e.updateComponent('render',{material:next});for(const child of e.children)queue.push(child);}}
    return true;
   },
   destroy(){root.destroy();},
   lodReady:Promise.all(meshes.map(m=>m.lodReady??[]))};
  registerGLBSimulationDefinition(model,simulationDefinition);return model;
 }
 function instantiate({name=nodes[0].name+' instance',sharePose:share=sharePose,compact=false,castShadows,identity=null,enabled=true}={}){if(disposed)throw Error('GLB assets released');let entities=[];const actors=new Map(),morphStates=new Map(),skinMeshes=new Set();let model;
  try{
   entities=instantiateGLBNodes(engine,nodes,{name,identity,needed:compact?needed:null});
   for(const [i,d] of nodes.entries())if(entities[i]&&d.stream)entities[i]._streamAsset={asset:d.stream.asset,config:{...d.stream.config,...(castShadows===undefined?{}:{castShadows:!!castShadows})}};
   for(const [key,i] of actorIds)actors.set(key,entities[i]);for(const [node,m] of morphInfo)morphStates.set(node,new MorphState(m.defaults,m.names,m.tracks));
   for(const [i,d] of nodes.entries()){if(!d.render)continue;const v=d.render;let mesh=v.mesh;if(v.asset){mesh=r.skinning.createMesh(v.asset,entities[v.actor],morphStates.get(v.morph)??null,{sharePose:share});skinMeshes.add(mesh);}entities[i].addComponent('render',{...v.config,mesh,...(castShadows===undefined?{}:{castShadows:!!castShadows})});}
   if(compact)for(const [id,plan] of jointPlans){const a=entities[id].getComponent('animator');a._renderOnly=true;if(plan)a._skinJointPlan=plan;}
   model=instance(entities[0],actors,morphStates,skinMeshes);entities[0].setEnabled(enabled);return model;
  }catch(error){if(model)model.destroy();else{for(const e of entities.reverse())e?.destroy();for(const m of skinMeshes)r.skinning.releaseMesh(m);}throw error;}
 }
 return instance(source.root,source.actors,source.morphStates,source.skinMeshes);
}
