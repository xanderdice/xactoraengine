import {registerGLBSourceActant,validGLBSourceKey} from './glb-identity.js';
import {createAnimationRig} from '../animation/pose.js';
import {MorphState,createMorphTrack,morphWeights} from '../animation/morph.js';

// Resident graphical templates register their detached logical definition here.
// The headless codec can share the registry without importing GPU modules.
const simulationDefinitions=new WeakMap();
export function registerGLBSimulationDefinition(model,describe){simulationDefinitions.set(model,describe);}
export function getGLBSimulationDefinition(model,options){
    const describe=simulationDefinitions.get(model);
    if(!describe||model.root.destroyed)throw Error('Invalid GLB simulation model');
    return describe(options);
}

// The same node blueprint instantiates presentation and headless models.
// GPU resources are attached afterwards by the GPU-side importer only.
export function instantiateGLBNodes(engine,nodes,{name,identity=null,needed=null}={}){
    const entities=[];
    try{
        for(const [i,d] of nodes.entries()){
            if(needed&&!needed.has(i))continue;
            const e=!i&&identity?engine.world.createActant(name,true,identity):engine.createActant(i?d.name:name);
            entities[i]=e;
            if(i)entities[d.parent].addChild(e);else e.setEnabled(false);
            if(d.sourceKey)registerGLBSourceActant(entities[0],e,d.sourceKey);
            if(d.matrix)e.transform.setLocalMatrix(d.matrix);
            else e.transform.setPosition(...d.position).setRotation(...d.rotation).setScale(...d.scale);
            if(d.animator)e.addComponent('animator',d.animator);
        }
        return entities;
    }catch(error){for(const e of entities.reverse())e?.destroy();throw error;}
}
export function applyGLBClip(actor,clip,{loop=true,speed=1,playing=true,seek=0,fade=0}={}){
    actor.updateComponent('animator',{clip,loop,speed,playing,seek,fadeDuration:fade,playRevision:(actor.getComponent('animator').playRevision??0)+1});
}

// Only definitions detached from a trusted, resident import blueprint are
// accepted. No geometry, material, GPU objects or runtime Animator state.
const templates=new WeakMap(),headlessMorphs=new WeakMap();
export function getHeadlessGLBMorphs(root){return headlessMorphs.get(root)??null;}
export function headlessGLBExtent(template,world){
    const info=templates.get(template);
    return info?.world===world?info.extent:null;
}
// Validate new model members against the registered immutable recipe; the
// generated hierarchy is indivisible even before its first publication.
export function headlessGLBMembers(template,world){
    const info=templates.get(template);
    return info?.world===world?info.members:null;
}
export function createHeadlessGLBTemplate(engine,definition){
    const {nodes,rigs,animations,morphs=[]}=definition??{};
    if(!Array.isArray(nodes)||!nodes.length||nodes.length>10000||!Array.isArray(rigs)||rigs.length>nodes.length||!Array.isArray(animations)||!Array.isArray(morphs)||morphs.length>nodes.length)throw Error('Invalid GLB simulation definition');
    const indices=new Set(),keys=new Set(),depths=[];
    let depth=0;
    for(const a of animations){
        if(typeof a?.name!=='string'||!Number.isFinite(a.duration)||a.duration<0||!Number.isInteger(a.sourceIndex)||a.sourceIndex<0||indices.has(a.sourceIndex))throw Error('Invalid GLB simulation clips');
        indices.add(a.sourceIndex);
    }
    const prepared=rigs.map(createAnimationRig),used=new Set(),actorNodes=[];
    if(prepared.some(r=>r.clips.length!==animations.length))throw Error('Invalid GLB simulation clip layout');
    const finite=(v,n)=>(Array.isArray(v)||ArrayBuffer.isView(v))&&v.length===n&&Array.from(v).every(x=>typeof x==='number'&&Number.isFinite(Math.fround(x)));
    const blueprint=nodes.map((d,i)=>{
        if(!d||typeof d.name!=='string'||!Number.isInteger(d.parent)||(i===0?d.parent!==-1:d.parent<0||d.parent>=i)||!validGLBSourceKey(d.sourceKey)||(d.sourceKey==='root')!==(i===0)||keys.has(d.sourceKey))throw Error('Invalid GLB simulation node');
        keys.add(d.sourceKey);const level=i?depths[d.parent]+1:0;depths.push(level);depth=Math.max(depth,level);
        if(depth>=64||!(d.matrix!==undefined?finite(d.matrix,16):finite(d.position,3)&&finite(d.rotation,3)&&finite(d.scale,3)))throw Error('Invalid GLB simulation transform');
        const node={name:d.name,parent:d.parent,sourceKey:d.sourceKey,matrix:d.matrix,position:d.position,rotation:d.rotation,scale:d.scale};
        if(d.rig!==undefined){
            if(!Number.isInteger(d.rig)||!prepared[d.rig]||used.has(d.rig)||!['skin:','morph:'].some(prefix=>d.sourceKey.startsWith(prefix)))throw Error('Invalid GLB simulation rig');
            used.add(d.rig);actorNodes.push([i,d.rig]);const r=prepared[d.rig];node.animator={skeleton:r.skeleton,clip:r.clips[0]??null,loop:true,_renderOnly:true};
        }else if(d.sourceKey.startsWith('skin:')||d.sourceKey.startsWith('morph:'))throw Error('Missing GLB simulation rig');
        return node;
    });
    if(used.size!==prepared.length)throw Error('Unused GLB simulation rig');
    const morphKeys=new Set(),morphActors=new Set();let totalWeights=0;
    const morphBlueprint=morphs.map(m=>{
        const actor=nodes[m?.actor],rig=prepared[actor?.rig],count=m?.defaults?.length;
        if(!Number.isInteger(m?.actor)||!rig||typeof m.key!=='string'||!m.key.startsWith('node:')||!keys.has(m.key)||morphKeys.has(m.key)||
            !Number.isInteger(count)||count<1||count>1024||(totalWeights+=count)>10000||!Array.isArray(m.names)||m.names.length!==count||m.names.some(n=>typeof n!=='string')||!Array.isArray(m.tracks)||m.tracks.length>rig.clips.length)throw Error('Invalid GLB simulation morph definition');
        morphKeys.add(m.key);morphActors.add(m.actor);
        if(actor.sourceKey.startsWith('morph:')&&actor.sourceKey.slice(6)!==m.key.slice(5))throw Error('Invalid GLB simulation morph owner');
        const tracks=new Map();
        for(const [index,t] of m.tracks){
            const clip=rig.clips[index];
            if(!Number.isInteger(index)||!clip||tracks.has(clip)||!t||t.width!==count||!finite(t.times,t.times?.length)||!finite(t.values,t.values?.length))throw Error('Invalid GLB simulation morph track');
            const times=new Float32Array(t.times),values=new Float32Array(t.values);
            if(times.some(x=>x>Math.fround(clip.duration)))throw Error('Invalid GLB simulation morph time');
            tracks.set(clip,createMorphTrack(times,values,count,t.interpolation));
        }
        return {key:m.key,actor:m.actor,defaults:morphWeights(m.defaults,count),names:m.names.slice(),tracks};
    });
    if(actorNodes.some(([i])=>nodes[i].sourceKey.startsWith('morph:')&&!morphActors.has(i)))throw Error('Missing GLB simulation morph state');
    const template={animations,instantiate({name,identity}={}){
        const entities=instantiateGLBNodes(engine,blueprint,{name,identity}),root=entities[0];
        const actors=actorNodes.map(([i])=>entities[i]);
        try{
            if(morphBlueprint.length)headlessMorphs.set(root,morphBlueprint.map(m=>({key:m.key,actor:entities[m.actor],state:new MorphState(m.defaults,m.names,m.tracks)})));
            root.setEnabled(true);
            return {root,animators:actors,animations,playAnimation(index){
                if(root.destroyed||!Number.isInteger(index)||!animations[index])throw Error('Invalid GLB simulation clip');
                for(const [i,rig] of actorNodes)applyGLBClip(entities[i],prepared[rig].clips[index]);
            }};
        }catch(error){root.destroy();throw error;}
    }};
    templates.set(template,{world:engine.world,extent:{count:nodes.length,depth},members:new Map(blueprint.map(d=>[d.sourceKey,Object.freeze({parent:d.parent===-1?null:blueprint[d.parent].sourceKey,skeleton:d.animator?.skeleton})]))});
    return template;
}
