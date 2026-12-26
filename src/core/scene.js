import {impliesMotion} from '../renderer/mobility.js';
import {sceneSettings} from './scene-settings.js';
import {headlessGLBExtent,getGLBSimulationDefinition} from '../assets/glb-instance-nodes.js';
import {getGLBSourceIdentity} from '../assets/glb-identity.js';
import {scriptBindings,validateScriptBindings} from './scripts.js';
import { assetIdValid } from '../assets/asset-input.js';
import { validGuid, validateTags, workerIdentityLimit, lightTypes } from './world.js';
import { SimulationInput } from './input.js';
import { validFollowOffset, cameraModes, cameraControllerDefaults, defaultFollowOffset } from './camera.js';
import { physicsComponentError } from '../physics/physics.js';
import { characterConfig } from '../physics/character.js';
import { audioBuses } from '../audio/audio.js';
import {gaussianSplatSettings,gaussianSplatPresets,splatSourceAxes,defaultSplatAxes} from '../renderer/gaussian-splat-settings.js';
import {volumeEffectSettings,volumePresetNames,volumeQualityPresets,volumeDefaultPreset} from '../renderer/volume-settings.js';
import {vfxSettings,vfxPresetNames,vfxDefaultPreset} from '../renderer/particle-settings.js';
import {validLocalPose,interpolatePosePalette} from '../animation/pose.js';
// Authored subtree interchange, not a snapshot of live systems or GPU resources.
const VERSION = 1;
const COORDINATES = 'LH-Y-up-Z-forward';
export const sceneLimits = Object.freeze({maxDepth:64,maxActants:10000});
const {maxDepth:MAX_DEPTH,maxActants:MAX_ACTANTS}=sceneLimits;
const schemas = {
    npc: {},
    camera: { followPlayer: 'boolean', followOffset: 3, target: 3, near: 'number', far: 'number', fov: 'number' },
    cameraController: { mode:'string',target:'actant',speed:'number',sensitivity:'number',distance:'number',height:'number',lookHeight:'number',collision:'boolean',collisionRadius:'number' },
    light: { type: 'string', color: 3, direction: 3, intensity: 'number', range: 'number',
        innerAngle: 'number', outerAngle: 'number', bakeMode: 'string', castShadows: 'boolean',
        shadowCascades: 'number', shadowDistance: 'number', shadowCasterDistance: 'number',
        shadowSplitLambda: 'number', shadowBias: 'number', shadowNormalBias: 'number',
        shadowSoftness: 'number', shadowStrength: 'number', shadowNear: 'number',
        volumetric:'boolean', volumetricIntensity:'number', shadowFilter: 'string', shadowAngularRadius: 'number', shadowMaxPenumbra: 'number' },
    render: { mesh: 'asset', material: 'asset', color: 4, castShadows: 'boolean',
        receiveShadows: 'boolean', lod: 'boolean', impostor: 'boolean', occluder: 'boolean', occlusionCull: 'boolean', mobility: 'string' },
    gaussianSplat: {asset:'string',sourceAxes:'string',qualityPreset:'string',lod:'boolean',relighting:'boolean',castShadows:'boolean',receiveShadows:'boolean',windResponse:'number'},
    volumeEffect: {preset:'string',size:3,color:4,density:'number',speed:'number',seed:'number',qualityPreset:'string'},
    particleSystem: {preset:'string',count:'number',lifetime:'number',size:'number',seed:'number',velocity:3,spread:3,acceleration:3,windResponse:'number',color:4},
    collider: { type: 'string', radius: 'number', halfExtents: 3, trigger: 'boolean', layer: 'number', mask: 'number' },
    rigidbody: { type: 'string', mass: 'number', gravityScale: 'number', restitution: 'number', friction: 'number', allowSleep: 'boolean', angular: 'boolean', angularDamping: 'number' },
    character: {
        playerInput: 'boolean',
        cameraRelative: 'boolean',
        radius: 'number',
        height: 'number',
        skin: 'number',
        stepHeight: 'number',
        slopeLimit: 'number',
        groundSnap: 'number',
        gravityScale: 'number',
        speed: 'number',
        jumpSpeed: 'number',
        layer: 'number',
        mask: 'number'
    },
    script: { asset: 'string', bindings: 'scriptBindings' },
    audioListener: { target: 3 },
    audioSource: { clip: 'string', bus: 'string', volume: 'number', loop: 'boolean', spatial: 'boolean', refDistance: 'number', maxDistance: 'number', rolloff: 'number' }
};
for(const schema of Object.values(schemas))Object.freeze(schema);
export const sceneComponentSchemas=Object.freeze(schemas);
const enums={
    cameraController:{mode:cameraModes},
    light:{type:lightTypes,bakeMode:['auto','static','mixed','dynamic'],shadowFilter:['pcf','pcss']},
    particleSystem:{preset:vfxPresetNames},
    gaussianSplat:{sourceAxes:splatSourceAxes,qualityPreset:gaussianSplatPresets},
    volumeEffect:{preset:volumePresetNames,qualityPreset:volumeQualityPresets},
    render:{mobility:['static','dynamic']},
    collider:{type:['box','sphere','obb']},
    rigidbody:{type:['static','dynamic']},
    audioSource:{bus:audioBuses}
};
for(const values of Object.values(enums)){for(const list of Object.values(values))Object.freeze(list);Object.freeze(values);}
export const sceneComponentOptions=Object.freeze(enums);
// Values written when a component is created. Omit overrides whose absence
// lets the pose, shadow settings or an effect preset decide.
const componentDefaults = {
    npc: {},
    camera: {followPlayer:false, followOffset:defaultFollowOffset, near:.1, far:1000, fov:60},
    cameraController: cameraControllerDefaults,
    light: {
        type:'point', color:[1,1,1], intensity:1, range:10, innerAngle:20, outerAngle:35,
        bakeMode:'auto', castShadows:false, shadowCascades:1, shadowSplitLambda:.75,
        volumetric:false, volumetricIntensity:1, shadowAngularRadius:.27, shadowMaxPenumbra:12
    },
    render: {
        mesh:'box', material:'matte', color:[1,1,1,1], castShadows:true, receiveShadows:true,
        lod:true, impostor:true, occlusionCull:true, mobility:'static'
    },
    gaussianSplat: gaussianSplatSettings({sourceAxes:defaultSplatAxes}),
    volumeEffect: {preset:volumeDefaultPreset},
    particleSystem: {preset:vfxDefaultPreset},
    collider: {type:'box', radius:.5, halfExtents:[.5,.5,.5], trigger:false, layer:1, mask:0xffffffff},
    rigidbody: {type:'dynamic', mass:1, gravityScale:1, restitution:0, friction:.5, allowSleep:false, angular:false, angularDamping:.05},
    character: {
        playerInput:false, cameraRelative:false, radius:.35, height:1.8, skin:.02, stepHeight:.28,
        slopeLimit:45, groundSnap:.12, gravityScale:1, speed:4, jumpSpeed:5, layer:1, mask:0xffffffff
    },
    script: {bindings:[]},
    audioListener: {},
    audioSource: {clip:'', bus:'master', volume:1, loop:false, spatial:true, refDistance:1, maxDistance:100, rolloff:1}
};

// A suggestion must not pin a preset override or change the basis of a legacy splat.
export function sceneComponentDefaultValue(type, key, component = {}) {
    if (!Object.hasOwn(schemas, type)) throw Error('Unknown scene component');
    if (key === 'enabled') return true;
    if (!Object.hasOwn(schemas[type], key)) return undefined;
    if (type === 'particleSystem') return vfxSettings({preset:component.preset})[key];
    if (type === 'volumeEffect') return volumeEffectSettings({preset:component.preset})[key];
    if (type === 'gaussianSplat' && key === 'sourceAxes') return gaussianSplatSettings().sourceAxes;
    if (type === 'script' && key === 'asset') return '';
    const value = componentDefaults[type][key];
    return Array.isArray(value) ? value.slice() : value;
}

export function createSceneComponent(type) {
    if (!Object.hasOwn(schemas, type)) throw Error('Unknown scene component');
    return {enabled:true, ...structuredClone(componentDefaults[type])};
}

function inheritsMotion(node, entities) {
    for (let depth = 0; node; depth++) {
        if (depth >= MAX_DEPTH) fail('hierarchy limit');
        if (!plain(node.components)) fail('invalid components');
        const {rigidbody, script, character, render} = node.components;
        if (impliesMotion(rigidbody, script, character, render)) return true;
        if (!node.parent || !Object.hasOwn(entities, node.parent)) break;
        node = entities[node.parent];
    }
    return false;
}

// Older v2 renders omitted their static defaults. Never turn an inferred
// dynamic render into an explicit LOD/impostor opt-in during a save.
const renderDefaults = ['color', 'castShadows', 'receiveShadows', 'occlusionCull'];
const staticRenderDefaults = [...renderDefaults, 'lod', 'impostor'];
export function normalizeSceneComponentDefaults(document) {
    if (document?.version !== 2 || !document.entities) return document;
    let entities;
    for (const id in document.entities) {
        if (!Object.hasOwn(document.entities, id)) continue;
        const node = document.entities[id];
        const render = node?.components?.render;
        if (!render) continue;
        const missingLOD = render.lod === undefined || render.impostor === undefined;
        const useStaticDefaults = missingLOD && (render.mobility === 'static' || !inheritsMotion(node, document.entities));
        let updated;
        for (const key of useStaticDefaults ? staticRenderDefaults : renderDefaults) {
            if (render[key] !== undefined) continue;
            updated ??= {...render};
            updated[key] = sceneComponentDefaultValue('render', key);
        }
        if (!updated) continue;
        entities ??= {...document.entities};
        entities[id] = {...node, components:{...node.components, render:updated}};
    }
    return entities ? {...document, entities} : document;
}
// Only known solver-written state may be omitted when capturing a live component.
// Documents remain strict: runtime fields in input are rejected.
const transient={
    cameraController:new Set(['viewDelta','controlState']),
    rigidbody:new Set(['velocity','angularVelocity','sleeping','sleepTime','sleepPosition']),
    character:new Set(['moveInput','jumpRequested','verticalVelocity','grounded','groundNormal','collisionFlags','velocity'])
};
const modelInstances=new WeakMap();
// Imported descendants belong to the native blueprint, not the authored document.
export function sceneModelAsset(actant){return modelInstances.get(actant)?.reference.asset;}
export function sceneModelRoot(actant){for(let e=actant;e;e=e.parent)if(modelInstances.has(e))return e;return null;}
function resolveModelClip(model,sourceIndex){
    if(!Number.isInteger(sourceIndex)||sourceIndex<0)fail('invalid model clip');
    const index=model.animations.findIndex(a=>a.sourceIndex===sourceIndex);
    if(index<0)fail('missing model clip');
    return index;
}
// Authoring selects the original GLB clip; transport controls are transient.
function nativeModel(actant){
    const native=modelInstances.get(actant);
    if(!native||actant.destroyed)fail('requires a live native model root');
    return native;
}
export function sceneModelAnimation(actant,animation=null){
    const native=modelInstances.get(actant);
    if(!native||actant.destroyed)return null;
    const clips=native.model.animations.filter(a=>Number.isInteger(a.sourceIndex)&&a.sourceIndex>=0);
    const clip=native.reference.clip??clips[0]?.sourceIndex,actor=native.model.animators[0];
    return {clips,clip,playing:clips.length>0&&native.model.animators.some(a=>a.getComponent('animator').playing!==false),
        duration:clips.find(c=>c.sourceIndex===clip)?.duration??0,time:animation?.getPlaybackTime(actor)};
}
export function setSceneModelClip(actant,sourceIndex){
    const native=nativeModel(actant),index=resolveModelClip(native.model,sourceIndex);
    const playing=sceneModelAnimation(actant).playing;
    native.model.playAnimation(index,{playing});
    native.reference.clip=sourceIndex;
}
export function controlSceneModelAnimation(actant,command){
    const native=nativeModel(actant),state=sceneModelAnimation(actant);
    const index=resolveModelClip(native.model,state.clip);
    if(command==='restart'||command==='stop')native.model.playAnimation(index,{playing:command==='restart'});
    else if(command==='play'||command==='pause'){
        const first=native.model.animators[0]?.getComponent('animator');
        // Manual seeking is non-looping so the final key can be inspected. Resume the native loop from that position.
        if(command==='play'&&first?.loop===false)native.model.playAnimation(index,{seek:first.seek});
        else for(const actor of native.model.animators)actor.updateComponent('animator',{playing:command==='play'});
    }else fail('invalid animation command');
}
export function seekSceneModelAnimation(actant,time){
    const native=nativeModel(actant),index=resolveModelClip(native.model,sceneModelAnimation(actant).clip);
    if(!Number.isFinite(time)||time<0||time>native.model.animations[index].duration)fail('invalid animation time');
    native.model.playAnimation(index,{playing:false,loop:false,seek:time});
}
function modelExtent(root,exclude=null){
    const queue=[[root,0]];let depth=0;
    for(let i=0;i<queue.length;i++){
        const [e,d]=queue[i];depth=Math.max(depth,d);
        if(i>=MAX_ACTANTS||d>=MAX_DEPTH)fail('model hierarchy limit');
        for(const c of e.children)if(c!==exclude)queue.push([c,d+1]);
    }
    return {count:queue.length,depth};
}
export function sceneActantCount(root,exclude=null){return modelExtent(root,exclude).count;}
function resolveModel(data,assets,world,headless=false){
    fields(data,['asset','clip','bakeSource']);
    if(Object.hasOwn(data,'bakeSource')&&(!assetIdValid(data.asset)||!assetIdValid(data.bakeSource)||data.asset===data.bakeSource||Object.hasOwn(data,'clip')))fail('invalid baked model reference');
    if(typeof data.asset!=='string'||!data.asset)fail('invalid model asset');
    const template=assets.get(data.asset);
    const extent=headless?headlessGLBExtent(template,world):null;
    if(headless?!extent:(!template?.root||template.root.destroyed||template.root.world!==world||typeof template.instantiate!=='function'||!Array.isArray(template.animations)))fail('missing or invalid native model '+data.asset);
    if(!headless&&template.bakeSource!==data.bakeSource)fail('baked model source mismatch');
    const index=Object.hasOwn(data,'clip')?resolveModelClip(template,data.clip):undefined;
    return {template,index,reference:{...data},...(extent??modelExtent(template.root))};
}
const idValid=validGuid;
const fail = message => { throw Error('Scene: ' + message); };
const plain = v => v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;
function fields(value, allowed) {
    if (!plain(value) || Object.keys(value).some(k => !allowed.includes(k))) fail('invalid or unsupported fields');
}
function vector(value, length) {
    if (!(Array.isArray(value) || ArrayBuffer.isView(value)) || value.length !== length) fail('invalid vector');
    const out = Array.from(value);
    if (!out.every(v => typeof v === 'number' && Number.isFinite(Math.fround(v)))) fail('invalid vector values');
    return out;
}
// Opaque application metadata is never interpreted by the runtime.
function validateDocumentMetadata(scene) {
    if (scene.metadata !== undefined && !plain(scene.metadata)) fail('invalid scene metadata');
    if (Object.hasOwn(scene, 'settings')) sceneSettings(scene.settings);
}
function componentData(type, data, resolveAsset, capture) {
    if (!Object.hasOwn(schemas, type) || !plain(data)) fail('unsupported component ' + type);
    const schema = schemas[type], out = {};
    if (type === 'script' && !Object.hasOwn(data,'asset') && !Object.hasOwn(data,'bindings')) fail('unsupported component script without authored asset');
    if (typeof data.enabled !== 'boolean') fail('invalid component enabled');
    out.enabled = data.enabled;
    for (const [key, value] of Object.entries(data)) {
        if (key === 'enabled' || capture && (key === 'actant' || transient[type]?.has(key) || type === 'script' && key === 'scripts')) continue;
        if (!Object.hasOwn(schema, key)) fail('unsupported ' + type + '.' + key);
        const kind = schema[key];
        if(kind==='scriptBindings')out[key]=validateScriptBindings(value);
        else if (kind === 'asset') out[key] = resolveAsset(value);
        else if(kind==='actant'){if(value!==''&&!validGuid(value)&&!(!capture&&Number.isInteger(value)&&value>=0))fail('invalid actant reference');out[key]=value;}
        else if (typeof kind === 'number') out[key] = vector(value, kind);
        else {
            if (typeof value !== kind || kind === 'number' && !Number.isFinite(Math.fround(value))) fail('invalid ' + type + '.' + key);
            out[key] = value;
        }
    }
    if (type === 'rigidbody') {
        if (!enums.rigidbody.type.includes(out.type) || (out.mass ?? 1) < .0001 || (out.restitution ?? 0) < 0 || (out.restitution ?? 0) > 1 || (out.friction ?? .5) < 0 || (out.friction ?? .5) > 1 || (out.angularDamping ?? .05) < 0) fail('invalid rigidbody configuration');
    }
    if (type === 'character') {
        try { characterConfig(out); } catch (error) { fail(error.message); }
        if ((out.speed ?? 4) < 0 || (out.jumpSpeed ?? 5) < 0) fail('invalid character speed');
        for (const key of ['layer','mask']) if (out[key] !== undefined && (!Number.isInteger(out[key]) || out[key] < 0 || out[key] > 0xffffffff)) fail('invalid character collision filter');
    }
    if(type==='script'&&out.bindings!==undefined){if(out.asset)fail('script bindings cannot coexist with legacy asset');delete out.asset;}
    if (type === 'script' && out.asset !== undefined && out.asset !== '' && !assetIdValid(out.asset)) fail('invalid script asset reference');
    if (type === 'audioSource') {
        if (out.clip && (!out.clip.startsWith('asset-') || !validGuid(out.clip))) fail('invalid audio clip reference');
        if (!audioBuses.includes(out.bus ?? 'master') || (out.volume ?? 1) < 0 || (out.volume ?? 1) > 1) fail('invalid audio bus or volume');
        if ((out.refDistance ?? 1) <= 0 || (out.maxDistance ?? 100) < (out.refDistance ?? 1) || (out.rolloff ?? 1) < 0) fail('invalid audio spatial distances');
    }
    if(type==='gaussianSplat'){try{gaussianSplatSettings(out);}catch(error){fail(error.message);}}
    if(type==='volumeEffect'){try{volumeEffectSettings(out);}catch(error){fail(error.message);}}
    if(type==='particleSystem'){try{vfxSettings(out);}catch(error){fail(error.message);}}
    if (type === 'render' && (!out.mesh || !out.material)) fail('render requires mesh and material');
    if (type === 'light' && !enums.light.type.includes(out.type)) fail('unsupported light type');
    if (type === 'collider') {
        if (!enums.collider.type.includes(out.type ?? 'box')) fail('unsupported collider type');
        if ((out.radius ?? .5) <= 0 || out.halfExtents?.some(v => v <= 0)) fail('invalid collider dimensions');
    }
    if (type === 'light' && out.bakeMode !== undefined && !enums.light.bakeMode.includes(out.bakeMode)) fail('invalid bake mode');
    if (type === 'render' && out.mobility !== undefined && !enums.render.mobility.includes(out.mobility)) fail('invalid render mobility');
    if(type==='cameraController'){
        const {mode,speed,sensitivity,distance,collisionRadius}={...cameraControllerDefaults,...out};
        if(!cameraModes.includes(mode)||speed<0||sensitivity<0||distance<=0||collisionRadius<=0)fail('invalid camera controller configuration');
    }
    if (type === 'camera' && out.followOffset!==undefined && !validFollowOffset(out.followOffset)) fail('invalid camera follow offset');
    if (type === 'camera' && !((out.near ?? .1) > 0 && (out.far ?? 1000) > (out.near ?? .1) && (out.fov ?? 60) > 0 && (out.fov ?? 60) < 180)) fail('invalid camera projection');
    return out;
}
function assetRegistry(assets) {
    if (!(assets instanceof Map)) fail('assets must be a Map');
    const reverse = new Map();
    for (const [key, asset] of assets) {
        if (typeof key !== 'string' || !key || !asset || typeof asset !== 'object' || reverse.has(asset)) fail('invalid or ambiguous asset registry');
        reverse.set(asset, key);
    }
    return reverse;
}
function checkRender(data) {
    if (data.mesh?.skinAsset || data.material?.lightmap) fail('skinned or baked render requires its original import pipeline');
}
function captureComponent(type,data,reverse){
    if(type==='render')checkRender(data);
    return componentData(type,data,value=>{
        if(!reverse.has(value))fail('unregistered render asset');
        return reverse.get(value);
    },true);
}
// Capture only authored values and persistent IDs, never live resource owners.
export function captureSceneComponent(type,data,assets){
    return captureComponent(type,data,assetRegistry(assets));
}
function transformData(t) {
    if (t.matrixOverride) return { matrix: vector(t.matrixOverride,16) };
    return { position: vector(t.position,3), rotation: vector(t.rotation,3), scale: vector(t.scale,3) };
}
// Build an authored node document without walking an unrelated scene.
export function sceneNodeDocument(world,nodes){
    return {version:VERSION,coordinates:COORDINATES,origin:vector(world.origin,3),nodes};
}
export function serializeScene(root, { assets = new Map(), format = 'nodes', exclude = null } = {}) {
    if(!['nodes','entities'].includes(format))fail('unknown scene format');
    if (!root || root.destroyed || root === root.world.root || root.world.actants.get(root.id) !== root) fail('requires a live non-World root');
    const owner=sceneModelRoot(root);if(owner&&owner!==root)fail('cannot serialize generated model descendant');
    const flat=format==='entities';
    const reverse=assetRegistry(assets),nodes=flat?null:[],entities=flat?{}:null,queue=[[root,-1,0]],cameraReferences=[];
    let expanded=0;
    for (let i = 0; i < queue.length; i++) {
        const [actant,parent,depth] = queue[i];
        if (++expanded > MAX_ACTANTS || depth >= MAX_DEPTH) fail('hierarchy limit');
        if(typeof actant.name!=='string'||typeof actant.enabled!=='boolean')fail('invalid actant');
        const native=modelInstances.get(actant),components=flat?{}:[];
        if(native){
            if(reverse.get(native.template)!==native.reference.asset||!native.template.root||native.template.root.destroyed)fail('unregistered native model');
            if(actant.components.size||actant.children.size!==native.children.length||native.children.some(c=>c.parent!==actant))fail('native model root accepts only authored transform and name');
            const extent=modelExtent(actant);expanded+=extent.count-1;
            if(expanded>MAX_ACTANTS||depth+extent.depth>=MAX_DEPTH)fail('hierarchy limit');
        }else{
            if(actant.components.has('rigidbody')||actant.components.has('character')){
                const error=physicsComponentError(actant.getComponent('rigidbody'),actant.getComponent('character'),actant.getComponent('collider'));if(error)fail(error);
            }
            for (const [type,c] of actant.components) {
                const data=captureComponent(type,c,reverse);
                if(flat)components[type]=data;
                else{
                    components.push({type,data});
                    if(type==='cameraController'&&data.target)cameraReferences.push(data);
                }
            }
            for (const child of actant.children) if(child!==exclude)queue.push([child,i,depth+1]);
        }
        const transform=transformData(actant.transform),model=native?{model:{...native.reference}}:null,tags=actant._tags?.size?{tags:actant.tags.list()}:null;
        if(flat){
            // Parents precede children in the same breadth-first traversal. Emit
            // the final document directly, without retaining a second node graph.
            const id=actant.guid,parentId=parent<0?null:queue[parent][0].guid;
            if(Object.hasOwn(entities,id))fail('duplicate actant GUID');
            entities[id]={resource_id:id,name:actant.name,enabled:actant.enabled,parent:parentId,children:[],...transform,components,...model,...tags};
            if(parentId!==null)entities[parentId].children.push(id);
        }else nodes.push({parent,name:actant.name,enabled:actant.enabled,transform,components,...model,...tags});
    }
    if(format==='nodes'){
        // V1 is a portable subtree: internal references use node indexes, external
        // references retain their GUID. V2 stores GUIDs exclusively.
        if(cameraReferences.length){
            const indices=new Map(queue.map(([actant],i)=>[actant.guid,i]));
            for(const c of cameraReferences)if(indices.has(c.target))c.target=indices.get(c.target);
        }
        return sceneNodeDocument(root.world,nodes);
    }
    return {version:2,coordinates:COORDINATES,origin:vector(root.world.origin,3),root:root.guid,entities};
}
// The 0.10.38/39 authored vfx name meant particles. Migrate only that name,
// preserving every override; never silently merge two competing components.
export function migrateEffectComponents(document){
    if(document?.version===2&&plain(document.entities)){
        let entities;
        for(const [id,node] of Object.entries(document.entities))if(plain(node?.components)&&Object.hasOwn(node.components,'vfx')){
            if(Object.hasOwn(node.components,'particleSystem'))fail('conflicting legacy vfx and particleSystem');
            const {vfx,...components}=node.components;components.particleSystem=vfx;
            entities??={...document.entities};entities[id]={...node,components};
        }
        return entities?{...document,entities}:document;
    }
    if(document?.version===1&&Array.isArray(document.nodes)){
        let nodes;
        for(const [i,node] of document.nodes.entries())if(Array.isArray(node?.components)&&node.components.some(c=>c?.type==='vfx')){
            if(node.components.some(c=>c?.type==='particleSystem'))fail('conflicting legacy vfx and particleSystem');
            nodes??=document.nodes.slice();nodes[i]={...node,components:node.components.map(c=>c?.type==='vfx'?{...c,type:'particleSystem'}:c)};
        }
        return nodes?{...document,nodes}:document;
    }
    return document;
}
// Map-style document -> the same validated node plan; never create a second ECS.
function readActantMap(scene){
    fields(scene,['version','coordinates','origin','root','entities','metadata','assets','settings']);
    validateDocumentMetadata(scene);
    if(scene.coordinates!==COORDINATES||!plain(scene.entities)||!idValid(scene.root))fail('invalid actant map');
    const keys=Object.keys(scene.entities);if(!keys.length||keys.length>MAX_ACTANTS||!keys.every(idValid)||!Object.hasOwn(scene.entities,scene.root))fail('invalid actant IDs');
    const nodes=[],ids=[],seen=new Set([scene.root]),queue=[[scene.root,-1,0]];
    for(let i=0;i<queue.length;i++){
        const [id,parent,depth]=queue[i],e=scene.entities[id];
        if(depth>=MAX_DEPTH)fail('hierarchy limit');
        fields(e,['resource_id','name','enabled','parent','children','position','rotation','scale','matrix','components','model','tags']);
        if(e.resource_id!==id||e.parent!==(parent<0?null:ids[parent])||!Array.isArray(e.children)||!plain(e.components))fail('invalid actant links');
        const transform=Object.hasOwn(e,'matrix')?{matrix:e.matrix}:{position:e.position,rotation:e.rotation,scale:e.scale};
        if(Object.hasOwn(e,'matrix')&&['position','rotation','scale'].some(k=>Object.hasOwn(e,k)))fail('mixed matrix and TRS');
        const components=Object.entries(e.components).map(([type,data])=>({type,data}));
        nodes.push({parent,name:e.name,enabled:e.enabled,transform,components,...(Object.hasOwn(e,'model')?{model:e.model}:{}),...(Object.hasOwn(e,'tags')?{tags:e.tags}:{})});
        ids.push(id);
        for(const child of e.children){
            if(!idValid(child)||!Object.hasOwn(scene.entities,child)||seen.has(child))fail('invalid child link');
            seen.add(child);
            queue.push([child,i,depth+1]);
        }
    }
    if(seen.size!==keys.length)fail('unreachable entities');
    return {ids,scene:{version:VERSION,coordinates:scene.coordinates,origin:scene.origin,nodes,...(scene.settings?{settings:scene.settings}:{})}};
}
// Inspector validates authored patches using the same component codec used for save/load.
export function validateSceneComponent(type,data,context){
    return validateSceneComponents(type,[data],context)[0];
}
// A synchronous authoring batch validates the asset registry once, not per target.
export function validateSceneComponents(type,documents,{assets=new Map(),renderer}={}){
    if(!Array.isArray(documents)||documents.length>MAX_ACTANTS)fail('invalid component batch');
    const reverse=assetRegistry(assets);
    const resolve=value=>{if(!reverse.has(value))fail('unregistered render asset');return value;};
    return documents.map(data=>{
        const result=componentData(type,data,resolve,true);
        if(type==='render'){
            checkRender(result);
            if(renderer&&(!renderer.meshes.has(result.mesh)||!renderer.materials.has(result.material)))fail('render asset not owned by this renderer or wrong kind');
        }
        return result;
    });
}
// Only registered immutable logical handles cross into a dynamic Worker.
// The authored render schema remains the source of truth in both contexts.
function sameWorkerComponent(data,previous,assets){
    // The previous descriptor was fully validated. Reuse it on unrelated
    // World revisions rather than allocate and serialize all render metadata.
    if(previous&&plain(data)&&Object.hasOwn(data,'actant')&&Object.keys(data).length===Object.keys(previous).length+1){
        let same=true;
        for(const key in previous){
            const value=data[key],before=previous[key];
            if(!Object.hasOwn(data,key)){same=false;break;}
            if(assets&&(key==='mesh'||key==='material')){if(value!==assets.get(before)){same=false;break;}}
            else if(Array.isArray(before)){
                if(!(Array.isArray(value)||ArrayBuffer.isView(value))||value.length!==before.length){same=false;break;}
                for(let i=0;i<before.length;i++)if(value[i]!==before[i]){same=false;break;}
                if(!same)break;
            }else if(value!==before){same=false;break;}
        }
        if(same)return true;
    }
    return false;
}
export function captureWorkerRender(data,assets,previous){
    if(sameWorkerComponent(data,previous,assets))return previous;
    if(data.mesh?.kind!=='mesh'||data.material?.kind!=='material')fail('invalid worker render asset kind');
    return componentData('render',data,value=>{
        if(assets.get(value?.id)!==value)fail('unregistered worker render asset');
        return value.id;
    },true);
}
export const workerEffectTypes=Object.freeze(['particleSystem','volumeEffect','gaussianSplat']);
export function captureWorkerEffect(type,data,previous){
    return sameWorkerComponent(data,previous)?previous:componentData(type,data,()=>fail('unexpected effect asset'),true);
}
export function captureWorkerLight(data,previous){
    return sameWorkerComponent(data,previous)?previous:componentData('light',data,()=>fail('unexpected worker light asset'),true);
}
// Shared input constraints for scene codecs and programmatic Worker components.
export function validateWorkerControlComponent(type,data,inputSupported,validTarget){
    if(!inputSupported&&(type==='character'&&data.playerInput===true||type==='camera'&&data.followPlayer===true))fail('headless input not supported');
    if(type==='cameraController'){
        if(!inputSupported&&!['fixed','lookAt','topDown'].includes(data.mode??'fixed'))fail('headless interactive camera not supported');
        if(data.target!==undefined&&data.target!==''&&!validTarget(data.target))fail('headless camera target outside scene');
    }
}
// Common subset of components supported by dynamic rigid Worker topology.
export const workerDynamicComponentTypes=Object.freeze(['npc','collider','rigidbody','character','script','render','light',...workerEffectTypes,'camera','cameraController','audioSource','audioListener']);
export const isPrefabAsset=name=>typeof name==='string'&&/\.prefab\.json$/i.test(name);
export const runtimePrefabBudget=8*1024*1024;
export function runtimePrefabSelection(ids=[]){
    if(!Array.isArray(ids)||ids.length>1000||new Set(ids).size!==ids.length||!ids.every(assetIdValid))fail('invalid runtime prefab selection');
    return ids;
}
export function prefabDocument(document){
    document=migrateEffectComponents(document);
    if(!document||document.version!==VERSION||document.coordinates!==COORDINATES||!Array.isArray(document.nodes)||!document.nodes.length||document.nodes.length>MAX_ACTANTS||Object.keys(document).some(key=>!['version','coordinates','origin','nodes'].includes(key)))throw Error('Invalid prefab document');
    return document;
}
export function runtimePrefabDocument(document){
    document=prefabDocument(document);
    for(const node of document.nodes){
        if(!node||!Array.isArray(node.components)||node.components.some(c=>!c||!workerDynamicComponentTypes.includes(c.type)))fail('runtime prefab requires supported components');
        if(Object.hasOwn(node,'model')){
            fields(node.model,['asset','clip']);
            if(typeof node.model.asset!=='string'||!node.model.asset||node.components.length||Object.hasOwn(node.model,'clip')&&(!Number.isInteger(node.model.clip)||node.model.clip<0))fail('invalid runtime prefab model');
        }
    }
    return document;
}
export function runtimePrefabEntries(entries){
    if(!Array.isArray(entries)||entries.length>1000||entries.some(entry=>!Array.isArray(entry)||entry.length!==2))fail('invalid runtime prefab catalog');
    runtimePrefabSelection(entries.map(([id])=>id));
    let nodes=0;
    for(const [,document] of entries){
        runtimePrefabDocument(document);
        nodes+=document.nodes.length;
        if(nodes>MAX_ACTANTS)fail('runtime prefab catalog node budget exceeded');
    }
    return entries;
}
const workerVisualTypes=new Set(['render','light',...workerEffectTypes,'camera']);
export const workerAudioTypes=Object.freeze(['audioSource','audioListener']);
export function captureWorkerAudioComponents(a){
    return Object.fromEntries(workerAudioTypes.filter(type=>a.getComponent(type)).map(type=>[type,componentData(type,a.getComponent(type),()=>fail('unexpected worker audio asset'),true)]));
}
function scenePlan(engine, scene, {assets,parent,maxActants,workerPresentation=false,remoteInput=false,remoteAudio=false,runtimePrefab=false}) {
    scene=migrateEffectComponents(scene);
    if (engine.disposed || engine.deviceLoss || engine.renderer?.disposed) fail('engine unavailable');
    const { world, renderer } = engine;
    // A headless scene admits only explicitly prepared logical model definitions.
    // Never substitute fake resources or silently omit an unsupported component.
    const headless=!renderer,worker=headless||workerPresentation;
    const inputSupported=workerPresentation?remoteInput===true:headless&&engine.input instanceof SimulationInput;
    assetRegistry(assets);
    if(runtimePrefab)prefabDocument(scene);
    if(worker&&((scene?.version!==2&&!(runtimePrefab&&headless&&engine.workerRenderAssets))||headless&&[...assets].some(([id,a])=>engine.workerRenderAssets?.get(id)!==a&&!headlessGLBExtent(a,world))||scene?.assets?.length))fail('headless scene requires v2 identities and no resource manifest');
    if (!parent || parent.world !== world || parent.destroyed || world.actants.get(parent.id) !== parent) fail('invalid parent');
    if(sceneModelRoot(parent))fail('native model cannot have authored children');
    if(!Number.isInteger(maxActants)||maxActants<1||maxActants>MAX_ACTANTS)fail('invalid actant budget');
    let documentOrder;
    if(scene?.assets!==undefined&&!Array.isArray(scene.assets))fail('invalid scene assets');
    if(scene?.version===2){
        const mapped=readActantMap(scene);
        scene=mapped.scene;
        documentOrder=mapped.ids;
    }else{
        // V2 already validates metadata and its normalized node document.
        fields(scene,['version','coordinates','origin','nodes','metadata','assets','settings']);
        validateDocumentMetadata(scene);
    }
    if (scene.version !== VERSION || scene.coordinates !== COORDINATES) fail('incompatible version or coordinates');
    // A replacement game is validated before the previous session closes.
    // Worker prefabs are authored at zero and instantiate in parent-local space.
    const authoredOrigin=workerPresentation||runtimePrefab&&engine.workerRenderAssets;
    if (!vector(scene.origin,3).every((v,i) => v === (authoredOrigin?0:world.origin[i]))) fail('origin mismatch');
    if (!Array.isArray(scene.nodes) || !scene.nodes.length || scene.nodes.length > maxActants) fail('invalid node count');
    // Validate and resolve the whole descriptor before touching the World.
    const depths = [], plan = [], cameraReferences=[];let expanded=0;
    const headlessIds=worker?new Set(documentOrder):null;
    let parentDepth = 0;
    for (let p = parent; p.parent; p = p.parent) parentDepth++;
    for (let i = 0; i < scene.nodes.length; i++) {
        const n = scene.nodes[i];
        fields(n,['parent','name','enabled','transform','components','model','tags']);
        if (!Number.isInteger(n.parent) || (i === 0 ? n.parent !== -1 : n.parent < 0 || n.parent >= i) || typeof n.name !== 'string' || typeof n.enabled !== 'boolean') fail('invalid node');
        const depth = i === 0 ? 0 : depths[n.parent]+1;
        if (depth+parentDepth+1 > MAX_DEPTH) fail('hierarchy limit');
        depths.push(depth);
        if(n.parent>=0&&plan[n.parent].native)fail('native model cannot have authored children');
        if(worker&&Object.hasOwn(n,'model')&&(!assets.has(n.model?.asset)||workerPresentation&&typeof assets.get(n.model?.asset)?.instantiate!=='function'))fail('headless scene does not support native models without a logical definition');
        const native=Object.hasOwn(n,'model')?resolveModel(n.model,assets,world,headless):null;
        expanded+=native?.count??1;
        if(expanded>maxActants||depth+parentDepth+1+(native?.depth??0)>MAX_DEPTH)fail('hierarchy limit');
        const t = n.transform;
        fields(t,['matrix','position','rotation','scale']);
        let transform;
        if (Object.hasOwn(t,'matrix')) {
            fields(t,['matrix']); transform = { matrix: vector(t.matrix,16) };
        } else transform = { position: vector(t.position,3), rotation: vector(t.rotation,3), scale: vector(t.scale,3) };
        if (!Array.isArray(n.components) || n.components.length > Object.keys(schemas).length) fail('invalid components');
        if(native&&n.components.length)fail('native model cannot have authored components');
        const seen = new Set(), components = [];
        for (const c of n.components) {
            fields(c,['type','data']);
            if (seen.has(c.type)) fail('duplicate component');
            if(runtimePrefab&&!workerDynamicComponentTypes.includes(c.type))fail('unsupported runtime prefab component '+c.type);
            if(worker&&!['npc','camera','cameraController','collider','rigidbody','character','script'].includes(c.type)&&!(workerPresentation&&workerVisualTypes.has(c.type))&&!(headless&&engine.workerRenderAssets&&['render','light',...workerEffectTypes].includes(c.type))&&!((workerPresentation?remoteAudio:engine.remoteAudio===true)&&workerAudioTypes.includes(c.type)))fail('unsupported headless component '+c.type);
            seen.add(c.type);
            const data = componentData(c.type,c.data,key => {
                if (typeof key !== 'string' || !assets.has(key)) fail('missing render asset ' + key);
                return assets.get(key);
            },false);
            if(runtimePrefab&&c.type==='script'&&!scriptBindings(data).length)fail('runtime prefab requires authored script bindings');
            if(runtimePrefab&&c.type==='cameraController'&&data.target!==undefined&&data.target!==''&&typeof data.target!=='number')fail('runtime prefab camera target must be local');
            if(worker&&['character','camera','cameraController'].includes(c.type))validateWorkerControlComponent(c.type,data,inputSupported,target=>headlessIds.has(target)||runtimePrefab&&Number.isInteger(target)&&target>=0&&target<scene.nodes.length);
            if(c.type==='gaussianSplat'&&data.asset&&assets.get(data.asset)?.kind!=='gaussianSplat')fail('missing or invalid Gaussian asset '+data.asset);
            if (c.type === 'render') {
                checkRender(data);
                if(headless)captureWorkerRender(data,engine.workerRenderAssets);
                else if (!renderer.meshes.has(data.mesh) || !renderer.materials.has(data.material)) fail('render asset not owned by this renderer or wrong kind');
            }
            if(c.type==='cameraController'&&data.target!==undefined&&data.target!==''){
                if(typeof data.target==='number'&&(documentOrder||data.target>=scene.nodes.length))fail('invalid camera target node');
                cameraReferences.push(i);
            }
            components.push([c.type,data]);
        }
        if(seen.has('rigidbody')||seen.has('character')){
            const get=type=>components.find(c=>c[0]===type)?.[1];
            const error=physicsComponentError(get('rigidbody'),get('character'),get('collider'));if(error)fail(error);
        }
        let tags;try{tags=n.tags===undefined?undefined:validateTags(n.tags);}catch(error){fail(error.message);}
        plan.push({ parent:n.parent, name:n.name, enabled:n.enabled, transform, components, native,tags });
    }
    return {plan,documentOrder,cameraReferences};
}
// Validate before closing the previous session, without acquiring mirror identities.
export function validateWorkerGameScene(engine,document,assets){
    const {plan}=scenePlan(engine,document,{assets,parent:engine.root,maxActants:MAX_ACTANTS,workerPresentation:true,remoteInput:true,remoteAudio:true});
    const active=[];let camera=false;
    for(const node of plan){
        const enabled=node.enabled&&(node.parent<0||active[node.parent]);
        active.push(enabled);
        if(enabled&&node.components.some(([type,data])=>type==='camera'&&data.enabled!==false))camera=true;
    }
    if(!camera)fail('scene requires an active camera');
}
export function validateRuntimePrefab(engine,document,assets){
    const {plan}=scenePlan(engine,document,{assets,parent:engine.root??engine.world.root,maxActants:MAX_ACTANTS,runtimePrefab:true});
    if(!engine.scripts||engine.systems?.scripts===false)return;
    for(const node of plan){
        for(const [type,data] of node.components){
            if(type!=='script')continue;
            for(const binding of scriptBindings(data)){
                if(!engine.scripts.types.has(binding.asset))fail('Script no registrado: '+binding.asset);
            }
        }
    }
}
export function instantiateScene(engine, scene, { assets = new Map(), parent = engine.root, maxActants=MAX_ACTANTS, replaceRoot=null, runtimePrefab=false } = {}) {
    const {world}=engine,{plan,documentOrder,cameraReferences}=scenePlan(engine,scene,{assets,parent,maxActants,runtimePrefab});
    // Restore identities only for this scene replacement. A second instance of a
    // document in the same World receives fresh GUIDs for any conflicting IDs.
    if(replaceRoot&&(replaceRoot.world!==world||replaceRoot.destroyed||replaceRoot===world.root))fail('invalid replacement root');
    const identities=plan.map((_,i)=>{
        const guid=documentOrder?.[i];if(!guid)return null;
        const existing=world.guids.get(guid);if(!existing)return {guid};
        for(let e=existing;e;e=e.parent)if(e===replaceRoot)return {guid,replace:existing};
        return null;
    });
    const entities = [];
    try {
        for (const [i,n] of plan.entries()) {
            const identity=identities[i];
            const model=n.native?.template.instantiate({name:n.name,identity});
            const e=model?.root??world.createActant(n.name,false,identity);entities.push(e);
            if(model){
                e.setEnabled(false);
                modelInstances.set(e,{model,template:n.native.template,reference:n.native.reference,children:[...e.children]});
                if(n.native.index!==undefined)model.playAnimation(n.native.index);
            }
            e.setEnabled(n.enabled);
            if(n.tags)e.tags.set(n.tags);
            const t = n.transform;
            if (t.matrix) e.transform.setLocalMatrix(t.matrix);
            else e.transform.setPosition(...t.position).setRotation(...t.rotation).setScale(...t.scale);
            if (n.parent !== -1) entities[n.parent].addChild(e);
            for (const [type,data] of n.components) e.addComponent(type,data);
        }
        if(cameraReferences.length){
            const remapped=documentOrder&&new Map(documentOrder.map((id,i)=>[id,entities[i].guid]));
            for(const i of cameraReferences){const c=entities[i].getComponent('cameraController');
                if(typeof c.target==='number')c.target=entities[c.target].guid;
                else if(remapped?.has(c.target))c.target=remapped.get(c.target);
            }
        }
        parent.addChild(entities[0]);
        return entities[0];
    } catch (error) {
        for (let i = entities.length-1; i >= 0; i--) entities[i].destroy();
        throw error;
    }
}

// Explicit split: visual resources stay with their renderer.
// Native GLB visual clones use the original blueprint, no live Animator.
function finiteRange(values,start,end){for(let i=start;i<end;i++)if(!Number.isFinite(values[i]))return false;return true;}
function equalRange(a,start,b,other,count){for(let i=0;i<count;i++)if(a[start+i]!==b[other+i])return false;return true;}
function validateMatrixPayload(values,matrixFloats,includeInactive,message){
    for(let o=0;o<matrixFloats;o+=17)if((values[o]!==0&&values[o]!==1)||(includeInactive||values[o]===1)&&!finiteRange(values,o+1,o+17))fail(message);
}
function validateLocalInterpolation(values,skeleton,o,local,flag,previous=null){
    const active=values[o]===1;
    // The retained exact sample already passed quaternion validation. Topology
    // preflight cannot reuse it, because offsets and ownership may have changed.
    const same=active&&previous&&previous[o]===1&&equalRange(values,local,previous,local,flag-local);
    if(values[flag]!==0&&values[flag]!==1||active&&!same&&!validLocalPose(skeleton,values,local,flag))fail('invalid interpolation pose');
    if(!active)for(let i=local;i<=flag;i++)if(values[i]!==0)fail('invalid interpolation pose');
}
function validateCombinedPayload(snapshot,values,matrixFloats,visualOffset,combined){
    if(snapshot.visualCamera===undefined){
        if(combined)for(let i=visualOffset;i<values.length;i++)if(values[i]!==0)fail('unexpected combined interpolation matrices');
        return null;
    }
    if(!combined||!snapshot.visual||!Number.isFinite(snapshot.alpha)||snapshot.alpha<0||snapshot.alpha>1)fail('invalid combined interpolation sample');
    const sampled=values.subarray(visualOffset);
    for(let o=0;o<matrixFloats;o+=17)if(sampled[o]!==values[o]||!finiteRange(sampled,o+1,o+17))fail('invalid combined interpolation matrix');
    if(snapshot.visualCamera?.guid!==snapshot.camera?.guid||snapshot.visualCamera&&['near','far','fov'].some(k=>snapshot.visualCamera.projection?.[k]!==snapshot.camera?.projection?.[k]))fail('invalid combined interpolation camera');
    return sampled;
}

// Native source groups retain their internal layout; rigid authored mirrors use global matrices.
// Revisions may add or retire complete resident native groups as well as rigid targets. The generated
// simulation options must accompany the document.
export function createWorkerScenePresentation(renderer,scene,{assets=new Map(),remoteInput=false,interpolatePhysics=false,morph=false,interpolatePoses=false,remoteAudio=false,prefabs=[],deferredPrefabs=[]}={}){
    scene=migrateEffectComponents(scene);
    if(!renderer?.world||renderer.disposed)fail('presentation renderer unavailable');
    const {world}=renderer,root=world.root;
    let ownedShifts=world.originShifts,originRevision=0;
    const validRoot=()=>world.originShifts===ownedShifts&&root.active&&root.transform.updateSimulation().every((v,i)=>v===(i%5===0?1:0));
    if(!validRoot()||world.origin.some(Boolean))fail('presentation requires identity World root and zero origin');
    const {plan,documentOrder}=scenePlan({world,renderer},scene,{assets,parent:root,maxActants:MAX_ACTANTS,workerPresentation:true,remoteInput,remoteAudio});
    runtimePrefabEntries(prefabs);runtimePrefabSelection(deferredPrefabs);
    if(prefabs.length+deferredPrefabs.length>1000||prefabs.some(([id])=>deferredPrefabs.includes(id)))fail('invalid deferred prefab catalog');
    if(documentOrder.some(guid=>world.guids.has(guid)))fail('presentation GUID already in use');
    const rootGuid=scene.root,mirrors=new Map(),owners=[],expected=new Map(),definitions=new Map(),expectedMorphs=new Map(),morphStates=new Map();
    const sourceKey=(guid,key)=>guid+'/'+key;
    const audioActors=[],audioMatrices=new Map();
    const renderAssets=new Map(),renderStates=new Map(),lightStates=new Map(),effectStates=new Map(),cameraStates=new Set(),nativeTargets=new Map(),nativeTemplates=new Map(),nativeRootAssets=new Map();
    function readEffects(data){
        let effects;for(const type of workerEffectTypes)if(data[type]!==undefined){effects??={};effects[type]=componentData(type,data[type],()=>fail('unexpected effect asset'),false);if(type==='gaussianSplat'&&effects[type].asset&&assets.get(effects[type].asset)?.kind!=='gaussianSplat')fail('unregistered Gaussian asset');}
        return effects;
    }
    function resolveRender(data){
        if(renderAssets.get(data?.mesh)?.kind!=='mesh'||renderAssets.get(data?.material)?.kind!=='material')fail('invalid worker render asset kind');
        const result=componentData('render',data,id=>{
            const entry=renderAssets.get(id);if(!entry)fail('unregistered worker render asset');return entry.asset;
        },false);
        checkRender(result);
        if(!renderer.meshes.has(result.mesh)||!renderer.materials.has(result.material))fail('worker render resource released or wrong kind');
        return result;
    }
    function resolveLight(target){
        if(target.light===undefined){if(target.lightOrder!==undefined)fail('invalid worker light order');return null;}
        if(!Number.isInteger(target.lightOrder)||target.lightOrder<0||target.lightOrder>=MAX_ACTANTS)fail('invalid worker light order');
        return componentData('light',target.light,()=>fail('unexpected worker light asset'),false);
    }
    function lightSignature(target){return target.light===undefined?undefined:JSON.stringify([target.lightOrder,target.light]);}
    function addRenderAssets(render,staged=renderAssets){
        for(const kind of ['mesh','material']){
            const id=render[kind],asset=assets.get(id),entry=renderAssets.get(id)??staged.get(id);
            if(entry&&(entry.kind!==kind||entry.asset!==asset))fail('ambiguous worker render asset kind or identity');
            if(!entry)staged.set(id,{asset,kind});
        }
    }
    function addSplatAsset(data,staged=renderAssets){
        if(!data.asset)return;const asset=assets.get(data.asset),entry=renderAssets.get(data.asset)??staged.get(data.asset);
        if(asset?.destroy&&renderer.splats?.assets.get(data.asset)?.handle!==asset)fail('released or foreign Gaussian asset');
        if(asset?.kind!=='gaussianSplat'||entry&&(entry.kind!=='gaussianSplat'||entry.asset!==asset))fail('invalid Gaussian asset identity');
        if(!entry)staged.set(data.asset,{asset,kind:'gaussianSplat'});
    }
    function registerNativeTemplate(id,template,staged=nativeTemplates,logical=definitions){
        const existing=nativeTemplates.get(id)??staged.get(id);
        if(existing){if(existing.template!==template)fail('worker native template identity changed');return;}
        const definition=getGLBSimulationDefinition(template,{morph});logical.set(id,definition);
        // Keep only structural metadata after transferring the detached logical
        // definition. Geometry and clip data remain in their existing owner.
        staged.set(id,{
            template,
            nodes:new Map(definition.nodes.map(d=>[d.sourceKey,{local:d.sourceKey!=='root',joints:d.rig===undefined?0:definition.rigs[d.rig].joints.length}])),
            morphs:new Map((definition.morphs??[]).map(m=>[m.key,{actor:definition.nodes[m.actor].sourceKey,count:m.defaults.length}]))
        });
    }
    function expectNative(guid,asset,nodeMap,morphMap){
        const description=nativeTemplates.get(asset);
        if(!description)fail('unregistered worker native asset');
        for(const [key,d] of description.nodes)nodeMap.set(sourceKey(guid,key),d);
        for(const [key,d] of description.morphs)morphMap.set(sourceKey(guid,key),{actor:sourceKey(guid,d.actor),count:d.count});
    }
    // Validate catalog documents with the same codec before publishing mirrors.
    function prepareCatalogDocument(document,renders=renderAssets,templates=nativeTemplates,logical=definitions){
        validateRuntimePrefab({world,renderer},document,assets);
        for(const node of document.nodes){
            if(!remoteAudio&&node.components.some(c=>workerAudioTypes.includes(c.type)))fail('runtime prefab audio requires remote audio');
            if(node.model)registerNativeTemplate(node.model.asset,assets.get(node.model.asset),templates,logical);
            for(const component of node.components)if(component.type==='render')addRenderAssets(component.data,renders);else if(component.type==='gaussianSplat')addSplatAsset(component.data,renders);
        }
    }
    for(const [,document] of prefabs)prepareCatalogDocument(document);
    function stagePrefab(document){
        if(closed||!deferredPrefabs.length)fail('deferred prefab registration unavailable');
        const renders=new Map(),templates=new Map(),logical=new Map();
        prepareCatalogDocument(document,renders,templates,logical);
        if(interpolatePhysics&&!interpolatePoses&&[...templates.values()].some(d=>[...d.nodes.values()].some(n=>n.joints)))fail('deferred rig requires consumer pose interpolation');
        return {renderAssets:[...renders].map(([id,{kind}])=>[id,kind]),models:[...logical],commit(){
            for(const [id,entry] of renders)renderAssets.set(id,entry);
            for(const [id,entry] of templates)nativeTemplates.set(id,entry);
        }};
    }
    // Validate supported definitions before committing any visual clone.
    let initialLightOrder=0;
    for(const [i,n] of plan.entries()){
        const guid=documentOrder[i];
        if(!n.native){
            expected.set(guid,{local:false});
            const render=scene.entities[guid].components.render;
            if(render){
                addRenderAssets(render);
                renderStates.set(guid,JSON.stringify(componentData('render',render,id=>id,false)));
            }
            const light=scene.entities[guid].components.light;
            if(light)lightStates.set(guid,lightSignature({lightOrder:initialLightOrder++,light:componentData('light',light,()=>{},false)}));
            const effects=readEffects(scene.entities[guid].components);
            if(effects){if(effects.gaussianSplat)addSplatAsset(effects.gaussianSplat);effectStates.set(guid,JSON.stringify(effects));}
            if(scene.entities[guid].components.camera)cameraStates.add(guid);
            continue;
        }
        const {template,reference}=n.native;
        registerNativeTemplate(reference.asset,template);nativeRootAssets.set(guid,reference.asset);
        expectNative(guid,reference.asset,expected,expectedMorphs);
    }
    if(expected.size>MAX_ACTANTS)fail('presentation hierarchy limit');
    const hasRigs=[...nativeTemplates.values()].some(d=>[...d.nodes.values()].some(n=>n.joints));
    if(interpolatePhysics&&!interpolatePoses&&hasRigs)fail('producer rigid interpolation of skinned scenes requires consumer poses');
    if(interpolatePoses&&!hasRigs&&!deferredPrefabs.length)fail('consumer pose interpolation requires rigs');
    const combinedInterpolation=interpolatePoses&&interpolatePhysics;
    let simulationOptions={
        models:[...definitions],
        ...(prefabs.length?{prefabs}:{}),
        ...(deferredPrefabs.length?{deferredPrefabs}:{}),
        renderAssets:[...renderAssets].map(([id,{kind}])=>[id,kind]),
        ...(remoteInput?{remoteInput:true}:{}),
        ...(interpolatePhysics?{interpolatePhysics:true}:{}),
        ...(interpolatePoses?{interpolatePoses:true}:{})
    };
    definitions.clear();
    const skeletons=interpolatePoses?new Map():null,blended=interpolatePoses?new Set():null;
    let simulationDocument,indices=null,poseIndices=null,morphIndices=null,snapshotFloats=0,matrixFloats=0,visualMatrixOffset=0,closed=false,lastFrame=-1;
    // Bounded consumer history, for the interpolated projection. Copies remain
    // valid when the caller returns its transfer buffer to the Worker.
    let previous=null,current=null,scratch=null,sampleSerial=0,topologyRevision=0,liveGuids=null,issuedGuids=null;
    const publicationChanges=[];
    function originChanged(state){
        const {origin,originRevision:revision}=state;
        if(revision===undefined&&origin===undefined&&!originRevision)return false;
        if(!Number.isSafeInteger(revision)||revision<originRevision||
            !Array.isArray(origin)||origin.length!==3||origin[1]!==0||!origin.every(Number.isSafeInteger)||
            !Number.isSafeInteger(origin[0]-world.origin[0])||!Number.isSafeInteger(origin[2]-world.origin[2])||
            revision===originRevision&&origin.some((v,i)=>v!==world.origin[i]))
            fail('invalid or stale Worker origin');
        return revision!==originRevision;
    }
    function syncOrigin(state){
        if(closed||!validRoot())fail('presentation unavailable');
        if(!originChanged(state))return;
        const [x,,z]=state.origin;
        world.rebaseOrigin(x-world.origin[0],z-world.origin[2]);
        ownedShifts=world.originShifts;
        originRevision=state.originRevision;
        // An out-and-back trip can leave the same offset with a new epoch.
        previous=current=null;
        if(renderer.postprocessing?.temporal)renderer.postprocessing.temporal.valid=false;
        renderer.occlusion?.cells?.invalidate();
    }
    function hasRenderedOwners(actors){
        if(!actors.length||!renderer.batches?.size)return false;
        const removed=new Set(actors);
        for(const a of removed)for(const child of a.children)removed.add(child);
        for(const batch of renderer.batches.values())if(batch.items?.some(c=>removed.has(c.actant)))return true;
        return false;
    }
    function retireBatches(onError){renderer.resources.deferReleases(()=>renderer.rebuild(),onError);}
    function dispose({onError,gpuIdle=false,terminal=false}={}){
        if(closed)return;
        const rebuild=!terminal&&!renderer.disposed&&hasRenderedOwners(owners);
        const retire=!gpuIdle&&!terminal&&!renderer.disposed&&(rebuild||nativeTargets.size>0);
        if(retire&&(typeof onError!=='function'||typeof renderer.resources?.deferReleases!=='function'||typeof renderer.device?.queue?.onSubmittedWorkDone!=='function'))fail('worker GPU retirement unavailable');
        closed=true;const destroyOwners=()=>{for(const a of owners)a.destroy();if(rebuild)renderer.rebuild();};
        if(retire)renderer.resources.deferReleases(destroyOwners,onError);else destroyOwners();
        if(originRevision&&world.originShifts===ownedShifts){
            world.rebaseOrigin(-world.origin[0],-world.origin[2]);
            if(renderer.postprocessing?.temporal)renderer.postprocessing.temporal.valid=false;
        }
        owners.length=0;
        mirrors.clear();
        expected.clear();
        expectedMorphs.clear();
        morphStates.clear();
        audioActors.length=0;
        audioMatrices.clear();
        simulationOptions=null;
        indices=poseIndices=morphIndices=null;
        skeletons?.clear();
        blended?.clear();
        previous=current=scratch=null;
        liveGuids=issuedGuids=null;
        renderAssets.clear();
        renderStates.clear();
        lightStates.clear();
        effectStates.clear();
        cameraStates.clear();
        nativeTargets.clear();nativeTemplates.clear();nativeRootAssets.clear();publicationChanges.length=0;
    }
    function cloneNative(guid,asset,name,nodeMap,morphMap,output,rigs,weights,roots){
        const template=nativeTemplates.get(asset)?.template;
        if(!template||template.root.destroyed)fail('worker native template released');
        const model=template.instantiate({name,identity:{guid},compact:true,enabled:false});
        roots.push(model.root);
        // The mesh factory binds the compatible skeleton during construction.
        // Remove the disabled local animator before publishing the clone.
        for(const actor of model.animators){
            if(!model.meshes.some(mesh=>mesh.skinActor===actor))fail('presentation rig has no visual skin consumer');
            rigs?.set(actor,actor.getComponent('animator').skeleton);
            actor.removeComponent('animator');
        }
        const nodes=[model.root];
        for(let j=0;j<nodes.length;j++){
            const a=nodes[j],identity=getGLBSourceIdentity(a),key=sourceKey(guid,identity?.key);
            if(identity?.rootGuid!==guid||!nodeMap.has(key)||output.has(key))fail('invalid presentation model identity');
            output.set(key,a);nodes.push(...a.children);
            const mesh=a.getComponent('render')?.mesh,state=mesh?.morphState;
            if(state){
                const node=identity.key.match(/^primitive:(\d+):\d+$/)?.[1],morphKey=sourceKey(guid,'node:'+node),description=morphMap.get(morphKey),actor=getGLBSourceIdentity(mesh.skinActor);
                if(!description||description.actor!==sourceKey(guid,actor?.key)||description.count!==state.defaults.length||weights.has(morphKey)&&weights.get(morphKey)!==state)fail('invalid presentation morph identity');
                if(!weights.has(morphKey)){state.bindExternal();weights.set(morphKey,state);}
            }
        }
    }
    try{
        for(let i=0;i<plan.length;i++){
            const guid=documentOrder[i],n=plan[i],visual=n.components.filter(([type])=>workerVisualTypes.has(type)||remoteAudio&&workerAudioTypes.includes(type));
            if(n.native){
                cloneNative(guid,n.native.reference.asset,n.name,expected,expectedMorphs,mirrors,skeletons,morphStates,owners);
                continue;
            }
            if(!visual.length)continue;
            const a=world.createActant(n.name,true,{guid});owners.push(a);mirrors.set(guid,a);a.setEnabled(false);
            for(const [type,data] of visual)a.addComponent(type,data);
            const types=workerAudioTypes.filter(type=>a.getComponent(type));
            if(types.length)audioActors.push({a,types,stopRevision:0});
        }
        if(remoteAudio)simulationOptions.remoteAudio=true;
        // Visibility records belong to presentation. Never clone them into the simulation.
        const settings=scene.settings?.occlusion?.bake
            ?{...scene.settings,occlusion:{...scene.settings.occlusion,bake:''}}:scene.settings;
        simulationDocument=structuredClone({version:scene.version,coordinates:scene.coordinates,origin:scene.origin,root:scene.root,entities:scene.entities,...(settings?{settings}:{})});
    }catch(error){dispose();throw error;}
    function deformationLayout(targetCount,byGuid,poses,morphs,morphDescriptions){
        if(!Array.isArray(poses)||!Array.isArray(morphs))fail('invalid worker topology deformation layout');
        const posePlan=[],morphPlan=[],seen=new Set();let floats=targetCount*17,jointTotal=0,morphTotal=0;
        for(const p of poses){
            const target=byGuid.get(p?.guid);
            if(!target?.description.joints||target.description.joints!==p.joints||p.offset!==floats||seen.has(p.guid)||(jointTotal+=p.joints)>10000)fail('invalid worker topology pose layout');
            seen.add(p.guid);const local=floats+p.joints*16,flag=local+p.joints*10;
            if(p.localOffset!==(interpolatePoses?local:undefined))fail('invalid worker topology pose layout');
            posePlan.push({key:target.key,matrix:target.offset,offset:floats,joints:p.joints,local,flag});floats=interpolatePoses?flag+1:local;
        }
        if(seen.size!==[...byGuid.values()].filter(t=>t.description.joints).length)fail('invalid worker topology pose layout');
        seen.clear();
        for(const m of morphs){
            const key=sourceKey(m?.rootGuid,m?.key),description=morphDescriptions.get(key),actor=byGuid.get(m?.actorGuid);
            if(!description||actor?.key!==description.actor||m.count!==description.count||m.offset!==floats||seen.has(key)||(morphTotal+=m.count)>10000)fail('invalid worker topology morph layout');
            seen.add(key);morphPlan.push({key,matrix:actor.offset,offset:floats,count:m.count,rootGuid:m.rootGuid,source:m.key});floats+=m.count;
        }
        if(seen.size!==morphDescriptions.size)fail('invalid worker topology morph layout');
        return {posePlan,morphPlan,floats};
    }
    function bindDeformations(layout,lookup,rigs,weights,work=new Map()){
        const poses=layout.posePlan.map(p=>{
            const a=lookup(p.key);if(!a)fail('presentation pose owner missing');
            const result=[a,p.matrix,p.offset,p.joints*16];
            if(interpolatePoses){
                const skeleton=rigs.get(a);
                if(!skeleton||skeleton.jointCount!==p.joints)fail('presentation local pose layout mismatch');
                result.push(skeleton,p.local,p.flag,work.get(a)??{});
            }
            return result;
        });
        const morphs=layout.morphPlan.map(m=>{
            const state=weights.get(m.key);
            if(!state||state.defaults.length!==m.count)fail('presentation morph owner missing');
            return [state,m.matrix,m.offset,m.count,m.rootGuid,m.source];
        });
        return {poses,morphs};
    }
    function bindTargets(targets,poses=[],morphs=[]){
        if(closed||indices)fail('presentation already bound or closed');
        if(!Array.isArray(targets)||targets.length!==expected.size||targets.some(t=>!validGuid(t?.guid))||new Set(targets.map(t=>t.guid)).size!==targets.length||!Array.isArray(poses)||!Array.isArray(morphs))fail('presentation target identities mismatch');
        const seen=new Set(),byGuid=new Map(),next=[],initialNative=new Map();
        for(const [i,t] of targets.entries()){
            const key=t.source?sourceKey(t.source.rootGuid,t.source.key):t.guid,description=expected.get(key),a=mirrors.get(key);
            if(!description||seen.has(key)||!!t.localMatrix!==description.local||t.source?.key==='root'&&t.guid!==t.source.rootGuid)fail('presentation target identities mismatch');
            if(t.source){
                if(t.source.key==='root'&&t.modelAsset!==nativeRootAssets.get(t.guid)||t.source.key!=='root'&&t.modelAsset!==undefined)fail('invalid worker native asset identity');
                initialNative.set(t.guid,{key,rootGuid:t.source.rootGuid,local:!!t.localMatrix,offset:i*17});
            }else if(t.modelAsset!==undefined)fail('invalid worker native asset identity');
            if(t.render!==undefined)resolveRender(t.render);
            if((t.render===undefined?undefined:JSON.stringify(t.render))!==renderStates.get(t.guid))fail('initial worker render layout mismatch');
            resolveLight(t);
            const effects=readEffects(t);
            if((effects===undefined?undefined:JSON.stringify(effects))!==effectStates.get(t.guid))fail('initial worker effect layout mismatch');
            if(lightSignature(t)!==lightStates.get(t.guid)||t.camera!==undefined&&t.camera!==true||!!t.camera!==cameraStates.has(t.guid))fail('initial worker light or camera layout mismatch');
            seen.add(key);byGuid.set(t.guid,{a,description,key,offset:i*17});
            if(a)next.push([a,i*17,a.parent]);
        }
        const layout=deformationLayout(targets.length,byGuid,poses,morphs,expectedMorphs),bound=bindDeformations(layout,key=>mirrors.get(key),skeletons,morphStates);
        indices=next;
        poseIndices=bound.poses;
        morphIndices=bound.morphs;
        matrixFloats=targets.length*17;
        visualMatrixOffset=layout.floats;
        snapshotFloats=layout.floats+(combinedInterpolation?matrixFloats:0);
        skeletons?.clear();
        // Binding is single-use: release detached CPU clip definitions now that
        // the Worker owns its copies. Do not retain a second asset recipe.
        simulationOptions=null;expected.clear();expectedMorphs.clear();morphStates.clear();
        for(const [guid,native] of initialNative)nativeTargets.set(guid,native);
        liveGuids=new Set(targets.map(t=>t.guid));issuedGuids=new Set(liveGuids);
    }
    function preflightTopology(targets){
        if(!Array.isArray(targets)||!targets.length||targets.length>MAX_ACTANTS)fail('invalid worker topology layout');
        const byTarget=new Map();
        let identities=issuedGuids.size;
        for(const target of targets){
            const guid=target?.guid;
            if(!validGuid(guid)||typeof target.name!=='string'||byTarget.has(guid))fail('invalid worker topology layout');
            if(!issuedGuids.has(guid))identities++;
            else if(!liveGuids.has(guid))fail('retired worker GUID reused');
            byTarget.set(guid,target);
        }
        if(identities>workerIdentityLimit)fail('worker topology identity budget exceeded');
        const next=new Set(byTarget.keys());
        if(!next.has(rootGuid))fail('worker managed root removed');
        const nativeKeys=new Set(),nextNative=new Map(),nextRootAssets=new Map(),newRoots=new Map(),nodeMap=new Map(),morphMap=new Map(),byGuid=new Map();
        // Preflight the complete groups before allocating any visual clones.
        for(const t of targets)if(t.source){
            if(!validGuid(t.source.rootGuid)||typeof t.source.key!=='string')fail('invalid worker topology layout');
            const root=byTarget.get(t.source.rootGuid);
            if(!root||root.source?.rootGuid!==root.guid||root.source.key!=='root'||!nativeTemplates.has(root.modelAsset))fail('native worker topology removed or unregistered');
            if(t.source.key==='root'?t.guid!==root.guid:t.modelAsset!==undefined)fail('invalid worker native asset identity');
            const asset=root.modelAsset;
            if(!nextRootAssets.has(root.guid)){
                nextRootAssets.set(root.guid,asset);expectNative(root.guid,asset,nodeMap,morphMap);
                if(nativeRootAssets.has(root.guid)){if(nativeRootAssets.get(root.guid)!==asset)fail('native worker topology changed');}
                else{
                    if(liveGuids.has(root.guid)||world.guids.has(root.guid))fail('worker native GUID already in use');
                    newRoots.set(root.guid,root);
                }
            }
        }
        for(const [i,t] of targets.entries()){
            const old=nativeTargets.get(t.guid),key=t.source?sourceKey(t.source.rootGuid,t.source.key):t.guid,offset=i*17;
            if(t.source){
                const description=nodeMap.get(key);
                if(!description||nativeKeys.has(key)||!!t.localMatrix!==description.local||t.render!==undefined||t.light!==undefined||t.lightOrder!==undefined||workerEffectTypes.some(type=>t[type]!==undefined)||t.camera!==undefined||old&&(old.key!==key||old.local!==description.local)||!old&&(liveGuids.has(t.guid)||!newRoots.has(t.source.rootGuid)))fail('native worker topology changed');
                nativeKeys.add(key);nextNative.set(t.guid,{key,rootGuid:t.source.rootGuid,local:description.local,offset});byGuid.set(t.guid,{key,description,offset});
            }else{
                if(old||t.localMatrix||t.modelAsset!==undefined)fail('invalid worker topology layout');
                byGuid.set(t.guid,{key,description:{local:false},offset});
            }
        }
        if(nativeKeys.size!==nodeMap.size)fail('native worker topology removed');
        for(const [guid,native] of nativeTargets)if(!nextNative.has(guid)&&nextRootAssets.has(native.rootGuid))fail('native worker topology removed');
        return {next,nativeKeys,nextNative,nextRootAssets,newRoots,nodeMap,morphMap,byGuid};
    }

    function reconcileTopology(state,{onRemove,onError}={}){
        if(closed||!indices||!Number.isSafeInteger(state?.topologyRevision)||state.topologyRevision<topologyRevision)fail('invalid or stale worker topology revision');
        originChanged(state);
        if(state.topologyRevision===topologyRevision){if(state.targets!==undefined)fail('duplicate worker topology layout');return 0;}
        const targets=state.targets;
        const {next,nativeKeys,nextNative,nextRootAssets,newRoots,nodeMap,morphMap,byGuid}=preflightTopology(targets);
        const nativeRoots=[...nativeRootAssets.keys()].filter(guid=>!nextRootAssets.has(guid)).map(guid=>mirrors.get(sourceKey(guid,'root')));
        if(nativeRoots.some(a=>!a||a.destroyed))fail('invalid native retirement owner');
        const layout=deformationLayout(targets.length,byGuid,state.poses??[],state.morphs??[],morphMap),nextVisualOffset=layout.floats,nextFloats=layout.floats+(combinedInterpolation?targets.length*17:0);
        if(state.buffer!==undefined&&(!(state.buffer instanceof ArrayBuffer)||state.buffer.byteLength!==nextFloats*4))fail('invalid worker topology snapshot size');
        const removed=[...mirrors].filter(([guid])=>!next.has(guid)&&!nativeKeys.has(guid));
        const stagedMirrors=new Map(),stagedOwners=[],rigs=new Map(poseIndices.map(p=>[p[0],p[4]])),work=new Map(poseIndices.map(p=>[p[0],p[7]])),weights=new Map(morphIndices.map(m=>[sourceKey(m[4],m[5]),m[0]]));
        const lookup=key=>mirrors.get(key)??stagedMirrors.get(key),mirrorFor=t=>lookup(nextNative.get(t.guid)?.key??t.guid);
        const changes=[],nextRenderStates=new Map(),nextLightStates=new Map(),nextEffectStates=new Map(),nextCameraStates=new Set(),lightOrder=[],plannedCameras=new Map();
        for(const [i,t] of targets.entries()){
            if(nextNative.has(t.guid))continue;
            const a=mirrors.get(t.guid),description=t.render,render=description===undefined?null:resolveRender(description),signature=description===undefined?undefined:JSON.stringify(description);
            const light=resolveLight(t),lightKey=lightSignature(t),camera=t.camera===true;
            const effects=readEffects(t),effectKey=effects?JSON.stringify(effects):undefined;
            if(effects)nextEffectStates.set(t.guid,effectKey);
            if(t.camera!==undefined&&!camera)fail('invalid worker camera layout');
            if(signature!==undefined)nextRenderStates.set(t.guid,signature);
            if(light){
                if(lightOrder[t.lightOrder]!==undefined)fail('duplicate worker light order');
                lightOrder[t.lightOrder]=t.guid;nextLightStates.set(t.guid,lightKey);
            }
            if(camera){nextCameraStates.add(t.guid);plannedCameras.set(t.guid,i*17);}
            const renderChanged=signature!==renderStates.get(t.guid),lightChanged=lightKey!==lightStates.get(t.guid),effectsChanged=effectKey!==effectStates.get(t.guid),cameraChanged=camera!==cameraStates.has(t.guid);
            if(!renderChanged&&!lightChanged&&!effectsChanged&&!cameraChanged)continue;
            if(!a&&(render||light||effects||camera)&&world.guids.has(t.guid))fail('worker visual GUID already in use');
            changes.push({t,a,render,light,effects,camera,renderChanged,lightChanged,effectsChanged,cameraChanged});
        }
        if(lightOrder.length!==nextLightStates.size)fail('invalid worker light order');
        const rebuild=hasRenderedOwners([...removed.map(([,a])=>a),...changes.filter(c=>c.renderChanged).map(c=>c.a).filter(Boolean)]);
        if((rebuild||nativeRoots.length||newRoots.size)&&(typeof renderer.resources?.deferReleases!=='function'||typeof renderer.rebuild!=='function'||typeof onError!=='function'||typeof renderer.device?.queue?.onSubmittedWorkDone!=='function'))fail('worker GPU retirement unavailable');
        let boundPoses,boundMorphs;
        try{
            for(const [guid,t] of newRoots)cloneNative(guid,t.modelAsset,t.name,nodeMap,morphMap,stagedMirrors,rigs,weights,stagedOwners);
            const bound=bindDeformations(layout,lookup,rigs,weights,work);boundPoses=bound.poses;boundMorphs=bound.morphs;
            if(state.buffer!==undefined){
                const values=new Float32Array(state.buffer);
                validateMatrixPayload(values,targets.length*17,interpolatePoses,'invalid worker topology matrix');
                if(interpolatePoses&&(state.visual&&!combinedInterpolation||!Number.isSafeInteger(state.poseEpoch)||state.poseEpoch<0||current&&state.poseEpoch<current.poseEpoch))fail('invalid or stale pose epoch');
                const existingIndices=targets.flatMap((t,i)=>{const a=mirrorFor(t);return a?[[a,i*17,a.parent]]:[];});
                validateMatrices(state,values,existingIndices,plannedCameras,null,true);
                const frame=state.timing?.fixedFrame;
                if(!Number.isSafeInteger(frame)||frame<lastFrame||frame<0)fail('invalid or stale presentation snapshot');
                for(const [a,o,offset,count,skeleton,local,flag] of boundPoses){
                    const active=values[o]===1;
                    if(active)renderer.skinning.validateExternalPose(a,values.subarray(offset,offset+count),frame,interpolatePoses?sampleSerial+1:0);
                    if(interpolatePoses)validateLocalInterpolation(values,skeleton,o,local,flag);
                }
                for(const [m,o,offset,count] of boundMorphs)if(values[o]===1)m.validateExternalWeights(values.subarray(offset,offset+count),frame,interpolatePoses?sampleSerial+1:0);
                if(combinedInterpolation){
                    const sampled=validateCombinedPayload(state,values,targets.length*17,nextVisualOffset,true);
                    if(sampled)validateCameraData(state.visualCamera);
                }
            }
        }catch(error){
            if(stagedOwners.length)renderer.resources.deferReleases(()=>{for(const a of stagedOwners)a.destroy();},onError);
            throw error;
        }
        // All references, identities and matrices are checked before mutating owners.
        for(const guid of next)issuedGuids.add(guid);
        for(const [key,a] of stagedMirrors)mirrors.set(key,a);owners.push(...stagedOwners);
        if(nativeRoots.length)renderer.resources.deferReleases(()=>{for(const a of nativeRoots)a.destroy();},onError);
        for(const [guid,a] of removed){if(!a.destroyed){onRemove?.(a);audioMatrices.delete(a);a.destroy();}mirrors.delete(guid);}
        if(removed.length){
            for(let i=owners.length-1;i>=0;i--)if(owners[i].destroyed)owners.splice(i,1);
            for(let i=audioActors.length-1;i>=0;i--)if(audioActors[i].a.destroyed)audioActors.splice(i,1);
        }
        for(const {t,a:existing,render,light,effects,camera,renderChanged,lightChanged,effectsChanged,cameraChanged} of changes){
            const a=existing??world.createActant(t.name,true,{guid:t.guid});
            if(!existing){owners.push(a);mirrors.set(t.guid,a);a.setEnabled(false);}
            if(renderChanged){a.removeComponent('render');if(render)a.addComponent('render',render);}
            if(lightChanged){
                const c=a.getComponent('light');
                if(!light)a.removeComponent('light');
                else if(!c)a.addComponent('light',light);
                else if(JSON.stringify(componentData('light',c,()=>{},true))!==JSON.stringify(light)){
                    for(const key of Object.keys(schemas.light))if(!Object.hasOwn(light,key))delete c[key];
                    a.updateComponent('light',light);
                }
            }
            if(effectsChanged)for(const type of workerEffectTypes){
                const current=a.getComponent(type),next=effects?.[type];
                if(!next){if(current)a.removeComponent(type);continue;}
                if(!current){a.addComponent(type,next);continue;}
                if(JSON.stringify(componentData(type,current,()=>{},true))===JSON.stringify(next))continue;
                for(const key of Object.keys(schemas[type]))if(!Object.hasOwn(next,key))delete current[key];
                a.updateComponent(type,next);
            }
            if(cameraChanged){if(camera)a.addComponent('camera',{enabled:false});else a.removeComponent('camera');}
        }
        // Preserve the producer's light registration order (light priority is
        // observable when the renderer's light budget is saturated).
        if(lightOrder.length>1){
            const ordered=lightOrder.map(guid=>mirrors.get(guid).getComponent('light')),set=new Set(ordered);
            const actual=[...world.components.get('light')].filter(c=>set.has(c));
            if(actual.some((c,i)=>c!==ordered[i]))for(const c of ordered){world.unregister('light',c);world.register('light',c);}
        }
        renderStates.clear();for(const [guid,signature] of nextRenderStates)renderStates.set(guid,signature);
        lightStates.clear();for(const [guid,signature] of nextLightStates)lightStates.set(guid,signature);
        effectStates.clear();for(const [guid,signature] of nextEffectStates)effectStates.set(guid,signature);
        cameraStates.clear();for(const guid of nextCameraStates)cameraStates.add(guid);
        indices=targets.flatMap((t,i)=>{const a=mirrorFor(t);return a?[[a,i*17,a.parent]]:[];});
        poseIndices=boundPoses;morphIndices=boundMorphs;
        nativeTargets.clear();for(const [guid,native] of nextNative)nativeTargets.set(guid,native);
        nativeRootAssets.clear();for(const [guid,asset] of nextRootAssets)nativeRootAssets.set(guid,asset);
        matrixFloats=targets.length*17;snapshotFloats=nextFloats;visualMatrixOffset=nextVisualOffset;
        previous=current=scratch=null;
        liveGuids=next;topologyRevision=state.topologyRevision;
        // No image is needed to retire obsolete instance memberships. New owners
        // stay disabled until a matching snapshot publishes their matrices.
        if(rebuild)retireBatches(onError);
        return removed.length;
    }
    // Audio carries authoritative world matrices separately from interpolated graphics.
    // A poll without a presentation must not dirty the renderer's transforms.
    function applyAudio(state){
        if(closed||!indices||!remoteAudio||!Array.isArray(state)||state.length>MAX_ACTANTS)fail('invalid worker audio sample');
        if(!state.length&&!audioActors.length)return [];
        // Dynamic audio uses the existing exact audio sample as its roster.
        // Validate every identity and descriptor before touching any mirrors.
        const byGuid=new Map(audioActors.map(owner=>[owner.a.guid,owner])),seen=new Set();
        const next=state.map(entry=>{
            fields(entry,['guid','active','matrix','components','stopRevision']);
            const owner=byGuid.get(entry.guid),a=owner?.a??mirrors.get(entry.guid);
            if(!validGuid(entry.guid)||seen.has(entry.guid)||typeof entry.active!=='boolean'||!Number.isSafeInteger(entry.stopRevision)||entry.stopRevision<(owner?.stopRevision??0)||!plain(entry.components))fail('invalid worker audio identity');
            if(!liveGuids.has(entry.guid)||nativeTargets.has(entry.guid)||a?.destroyed||!a&&world.guids.has(entry.guid))fail('invalid worker audio identity');
            const types=Object.keys(entry.components);
            if(!types.length||types.some(type=>!workerAudioTypes.includes(type)))fail('invalid worker audio components');
            seen.add(entry.guid);
            const matrix=vector(entry.matrix,16),components=types.map(type=>[type,componentData(type,entry.components[type],()=>fail('unexpected worker audio asset'),false)]);
            return {owner,a,guid:entry.guid,types,active:entry.active,matrix,components,stopRevision:entry.stopRevision};
        });
        const stopped=[];
        // Keep audio-only mirrors until logical retirement, so a component can
        // be removed and added without reissuing the Actant identity.
        for(const owner of audioActors)if(!seen.has(owner.a.guid)){
            for(const type of owner.types)owner.a.removeComponent(type);
            audioMatrices.delete(owner.a);stopped.push(owner.a);
        }
        audioActors.length=0;audioMatrices.clear();
        for(const {owner, a:existing,guid,types,active,matrix,components,stopRevision} of next){
            const a=existing??world.createActant('Remote audio',true,{guid});
            if(!existing){owners.push(a);mirrors.set(guid,a);}
            if(owner){
                if(stopRevision!==owner.stopRevision||owner.types.includes('audioSource')&&!types.includes('audioSource'))stopped.push(a);
                for(const type of owner.types)if(!types.includes(type))a.removeComponent(type);
                owner.stopRevision=stopRevision;owner.types=types;
            }
            audioActors.push(owner??{a,types,stopRevision});
            if(a.enabled!==active)a.setEnabled(active);
            audioMatrices.set(a,matrix);
            for(const [type,data] of components){
                const c=a.getComponent(type);
                if(!c){a.addComponent(type,data);continue;}
                for(const key of Object.keys(schemas[type]))if(!Object.hasOwn(data,key))delete c[key];
                Object.assign(c,data);
            }
        }
        return stopped;
    }
    function validateMatrices(snapshot,values,matrixIndices=indices,plannedCameras=null,changes=null,finiteChecked=false){
        if(closed||!indices||renderer.disposed||!validRoot())fail('presentation unavailable');
        // Validate the complete relevant state before publishing any visual changes.
        if(changes)changes.length=0;
        const view=snapshot.camera,camera=view===null?null:mirrors.get(view?.guid);
        let activeCamera=plannedCameras?plannedCameras.has(view?.guid)&&values[plannedCameras.get(view.guid)]===1:false;
        let checkedRender=false,lastMesh,lastMaterial;
        for(let i=0;i<matrixIndices.length;i++){
            const entry=matrixIndices[i],a=entry[0],o=entry[1],parent=entry[2],active=values[o],render=a.getComponent('render');
            if(a.destroyed||a.parent!==parent||(active!==0&&active!==1))fail('invalid presentation matrix or owner');
            if(!plannedCameras&&a===camera&&active===1)activeCamera=true;
            let matrixChanged=false;
            if(active===1&&(!finiteChecked||changes)){
                const old=a.transform.matrixOverride;
                matrixChanged=!!changes&&!old;
                for(let k=0;k<16;k++){
                    const v=values[o+1+k];if(!finiteChecked&&!Number.isFinite(v))fail('invalid presentation matrix or owner');
                    if(changes&&!matrixChanged&&v!==old[k])matrixChanged=true;
                    if(finiteChecked&&matrixChanged)break;
                }
            }
            // Consecutive instances commonly share the same renderer resources.
            // Reuse validation only within this synchronous publication, never
            // across snapshots (a resource may be retired between them).
            if(render&&(!checkedRender||render.mesh!==lastMesh||render.material!==lastMaterial)){
                if(!renderer.meshes.has(render.mesh)||!renderer.materials.has(render.material))fail('presentation render resource released');
                lastMesh=render.mesh;lastMaterial=render.material;checkedRender=true;
            }
            if(changes&&(matrixChanged||a.enabled!==(active===1)))changes.push(matrixChanged?i+1:-(i+1));
        }
        if(view!==null&&(!activeCamera||!plannedCameras&&!camera?.getComponent('camera')))fail('invalid presentation camera');
        return {camera,projection:validateCameraData(view),view};
    }
    // A combined visual payload has the same owner, flags and projection as
    // the exact sample. Validate its separate target/data, not the owner roster twice.
    function validateCameraData(view){
        if(view===null)return null;
        if(!Array.isArray(view.target)||view.target.length!==3||!view.target.every(Number.isFinite))fail('invalid presentation camera');
        fields(view.projection,['near','far','fov']);
        const projection=componentData('camera',{enabled:true,...view.projection},()=>{},false);
        if(![projection.near,projection.far,projection.fov].every(Number.isFinite))fail('invalid presentation camera projection');
        return projection;
    }
    function validatePublication(snapshot,values,sample,finiteChecked=false){
        const view=validateMatrices(snapshot,values,indices,null,publicationChanges,finiteChecked),frame=snapshot.timing.fixedFrame;
        for(const [a,o,offset,count] of poseIndices)if(values[o]===1)renderer.skinning.validateExternalPose(a,values.subarray(offset,offset+count),frame,sample);
        for(const [state,o,offset,count] of morphIndices)if(values[o]===1)state.validateExternalWeights(values.subarray(offset,offset+count),frame,sample);
        return view;
    }
    function publish(snapshot,values,sample=0,validated=null){
        const {camera,projection,view}=validated??validatePublication(snapshot,values,sample),frame=snapshot.timing.fixedFrame;
        for(const [state,o,offset,count] of morphIndices)if(values[o]===1)state.publishExternalWeights(values.subarray(offset,offset+count),frame,sample);
        const poseGroups=poseIndices.length>1?new Map():null;
        for(const [a,o,offset,count] of poseIndices)if(values[o]===1)renderer.skinning.publishExternalPose(a,values.subarray(offset,offset+count),frame,sample,poseGroups);
        for(const change of publicationChanges){
            const [a,o]=indices[Math.abs(change)-1],active=values[o]===1;
            if(a.enabled!==active)a.setEnabled(active);
            if(active&&change>0)a.transform.setLocalMatrix(values,o+1);
        }
        publicationChanges.length=0;
        if(camera){const c=camera.getComponent('camera');Object.assign(c,projection,{target:view.target.slice()});}
        lastFrame=frame;return camera;
    }
    function sameView(a,b){
        if(!a||!b)return a===b;
        return a.guid===b.guid&&Array.isArray(a.target)&&a.target.length===3&&a.target.every((v,i)=>v===b.target[i])&&a.projection?.near===b.projection.near&&a.projection?.far===b.projection.far&&a.projection?.fov===b.projection.fov;
    }
    function accept(snapshot,alpha){
        if(closed||!indices||renderer.disposed)fail('presentation unavailable');
        if(snapshot?.topologyRevision!==topologyRevision)fail('worker topology must be reconciled before snapshot');
        const frame=snapshot?.timing?.fixedFrame,buffer=snapshot?.buffer;
        if(!Number.isSafeInteger(frame)||frame<0||frame<lastFrame||!(buffer instanceof ArrayBuffer)||buffer.byteLength!==snapshotFloats*4)fail('invalid or stale presentation snapshot');
        const values=new Float32Array(buffer);
        const changed=originChanged(snapshot);
        if(!interpolatePoses){
            if(changed){
                validatePublication(snapshot,values,0);
                syncOrigin(snapshot);
            }
            return publish(snapshot,values);
        }
        const epoch=snapshot.poseEpoch;
        if(snapshot.visual&&!combinedInterpolation||!Number.isSafeInteger(epoch)||epoch<0||current&&epoch<current.poseEpoch)fail('invalid or stale pose epoch');
        validateMatrixPayload(values,matrixFloats,true,'invalid interpolation matrix');
        for(const [,o,,,skeleton,local,flag] of poseIndices)validateLocalInterpolation(values,skeleton,o,local,flag,current?.values);
        const sampled=validateCombinedPayload(snapshot,values,matrixFloats,visualMatrixOffset,combinedInterpolation),visual=sampled!==null;
        if(visual)validateCameraData(snapshot.visualCamera);
        if(changed){
            validatePublication(snapshot,values,sampleSerial+1,true);
            syncOrigin(snapshot);
        }
        const sameFrame=current&&frame===current.timing.fixedFrame,sameEpoch=sameFrame&&epoch===current.poseEpoch;
        if(sameFrame){
            // A pause/resume may change continuity flags without advancing the
            // authoritative state. A conflicting exact pose is never accepted.
            const ignored=sameEpoch?null:new Set(poseIndices.map(p=>p[6]));
            if(!sameView(snapshot.camera,current.camera)||(sameEpoch?!equalRange(values,0,current.values,0,visualMatrixOffset):values.subarray(0,visualMatrixOffset).some((v,i)=>v!==current.values[i]&&!ignored.has(i))))fail('conflicting exact presentation snapshot');
        }
        // Validate the exact authoritative state, but do not publish an
        // intermediate pose that a live capture immediately overwrites.
        const checked=validatePublication(snapshot,values,sampleSerial+1,true);
        const exact=alpha===undefined?null:checked;
        const camera=exact?null:publish(snapshot,values,sampleSerial+1,checked);
        if(!exact)sampleSerial++;
        if(!sameEpoch){
            const next=previous??{values:new Float32Array(snapshotFloats)};
            next.values.set(values);next.timing={fixedFrame:frame};next.poseEpoch=epoch;
            next.camera=snapshot.camera===null?null:{guid:snapshot.camera.guid,target:snapshot.camera.target.slice(),projection:{...snapshot.camera.projection}};
            previous=current;current=next;
        }else if(combinedInterpolation)current.values.set(values.subarray(visualMatrixOffset),visualMatrixOffset);
        if(combinedInterpolation){current.visual=visual;current.alpha=snapshot.alpha;current.visualCamera=visual?structuredClone(snapshot.visualCamera):null;}
        return exact?sampleInternal(alpha,{snapshot,values,validated:exact}):camera;
    }
    function apply(snapshot){return accept(snapshot);}
    function applyAndSample(snapshot,alpha){
        if(!Number.isFinite(alpha)||alpha<0||alpha>1)fail('invalid interpolation fraction');
        return accept(snapshot,alpha);
    }
    // Presentation-only sample. The caller supplies a fraction; no timer,
    // extrapolation, additional worker request or clip evaluation occurs here.
    function sampleInternal(alpha,exact=null){
        if(!interpolatePoses||!current||closed)fail('consumer pose interpolation unavailable');
        if(!Number.isFinite(alpha)||alpha<0||alpha>1)fail('invalid interpolation fraction');
        // Combined mode must use the producer's fraction; its matrices were
        // sampled with the existing motion/teleport safeguards, not matrix lerp.
        const motion=combinedInterpolation&&current.visual&&alpha===current.alpha;
        const consecutive=alpha<1&&previous&&current.timing.fixedFrame===previous.timing.fixedFrame+1&&current.poseEpoch===previous.poseEpoch;
        let compatible=consecutive&&!motion&&sameView(current.camera,previous.camera)&&equalRange(current.values,0,previous.values,0,matrixFloats);
        if(motion&&consecutive){
            compatible=true;
            for(let o=0;o<matrixFloats;o+=17){
                if(current.values[o]!==previous.values[o]){compatible=false;break;}
                // Changed exact matrix without a producer visual correction:
                // conservatively snap (absolute setters, cuts, unknown motion).
                if(!equalRange(current.values,o+1,previous.values,o+1,16)&&equalRange(current.values,o+1,current.values,visualMatrixOffset+o+1,16)){compatible=false;break;}
            }
        }
        const pair=consecutive&&compatible&&(!combinedInterpolation||motion);

        let values=current.values,interpolatedRigs=0,view=current;
        if(pair){
            values=scratch??(scratch=new Float32Array(snapshotFloats));values.set(current.values);
            blended.clear();
            for(const [,o,offset,count,skeleton,local,flag,work] of poseIndices){
                if(values[o]!==1||values[flag]!==1)continue;
                if(!equalRange(previous.values,local,current.values,local,flag-local)&&!interpolatePosePalette(skeleton,previous.values.subarray(local,flag),current.values.subarray(local,flag),alpha,values.subarray(offset,offset+count),work))continue;
                if(alpha===0)values.set(previous.values.subarray(offset,offset+count),offset);
                blended.add(o);interpolatedRigs++;
            }
            for(const [,o,offset,count] of morphIndices)if(blended.has(o))for(let j=offset;j<offset+count;j++)values[j]=previous.values[j]*(1-alpha)+current.values[j]*alpha;
            if(motion&&(interpolatedRigs||!poseIndices.length)){values.set(current.values.subarray(visualMatrixOffset),0);view={...current,camera:current.visualCamera};}
        }
        const camera=exact&&!pair?publish(exact.snapshot,exact.values,sampleSerial+1,exact.validated):publish(view,values,sampleSerial+1);sampleSerial++;
        return {camera,interpolatedRigs};
    }
    function sample(alpha){return sampleInternal(alpha);}
    return {
        simulationDocument,
        usesRenderAsset:id=>renderAssets.has(id),
        get simulationOptions(){
            return simulationOptions;
        },
        bindTargets,
        syncOrigin,
        get originRevision(){return originRevision;},
        apply,
        reconcileTopology,
        ...(deferredPrefabs.length?{stagePrefab}:{}),
        ...(remoteAudio?{applyAudio,audioMatrices}:{}),
        ...(interpolatePoses?{sample,applyAndSample}:{}),
        dispose,
        get mirrorCount(){
            return mirrors.size;
        }
    };
}
