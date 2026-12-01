import {headlessGLBExtent,getGLBSimulationDefinition} from '../assets/glb-instance-nodes.js';
import {getGLBSourceIdentity} from '../assets/glb-identity.js';
import {validateScriptBindings} from './scripts.js';
import { assetIdValid } from '../assets/asset-input.js';
import { validGuid, validateTags } from './world.js';
import { SimulationInput } from './input.js';
import { validFollowOffset, cameraModes, cameraControllerDefaults } from './camera.js';
import { physicsComponentError } from '../physics/physics.js';
import { characterConfig } from '../physics/character.js';
import { audioBuses } from '../audio/audio.js';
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
        shadowFilter: 'string', shadowAngularRadius: 'number', shadowMaxPenumbra: 'number' },
    render: { mesh: 'asset', material: 'asset', color: 4, castShadows: 'boolean',
        receiveShadows: 'boolean', lod: 'boolean', impostor: 'boolean', occluder: 'boolean', occlusionCull: 'boolean', mobility: 'string' },
    collider: { type: 'string', radius: 'number', halfExtents: 3, trigger: 'boolean', layer: 'number', mask: 'number' },
    rigidbody: { type: 'string', mass: 'number', gravityScale: 'number', restitution: 'number', friction: 'number', allowSleep: 'boolean', angular: 'boolean', angularDamping: 'number' },
    character: { playerInput: 'boolean', cameraRelative: 'boolean', radius: 'number', height: 'number', skin: 'number', stepHeight: 'number', slopeLimit: 'number', groundSnap: 'number', gravityScale: 'number', speed: 'number', jumpSpeed: 'number', layer: 'number', mask: 'number' },
    script: { asset: 'string', bindings: 'scriptBindings' },
    audioListener: { target: 3 },
    audioSource: { clip: 'string', bus: 'string', volume: 'number', loop: 'boolean', spatial: 'boolean', refDistance: 'number', maxDistance: 'number', rolloff: 'number' }
};
for(const schema of Object.values(schemas))Object.freeze(schema);
export const sceneComponentSchemas=Object.freeze(schemas);
const enums={cameraController:{mode:cameraModes},light:{type:['ambient','directional','point','spot'],bakeMode:['auto','static','mixed','dynamic'],shadowFilter:['pcf','pcss']},render:{mobility:['static','dynamic']},collider:{type:['box','sphere','obb']},rigidbody:{type:['static','dynamic']},audioSource:{bus:audioBuses}};
for(const values of Object.values(enums)){for(const list of Object.values(values))Object.freeze(list);Object.freeze(values);}
export const sceneComponentOptions=Object.freeze(enums);
// Only known solver-written state may be omitted when capturing a live component.
// Documents remain strict: runtime fields in input are rejected.
const transient={cameraController:new Set(['viewDelta','controlState']),rigidbody:new Set(['velocity','angularVelocity','sleeping','sleepTime','sleepPosition']),character:new Set(['moveInput','jumpRequested','verticalVelocity','grounded','groundNormal','collisionFlags','velocity'])};
const modelInstances=new WeakMap();
// Imported descendants belong to the native blueprint, not the authored document.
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
    fields(data,['asset','clip']);
    if(typeof data.asset!=='string'||!data.asset)fail('invalid model asset');
    const template=assets.get(data.asset);
    const extent=headless?headlessGLBExtent(template,world):null;
    if(headless?!extent:(!template?.root||template.root.destroyed||template.root.world!==world||typeof template.instantiate!=='function'||!Array.isArray(template.animations)))fail('missing or invalid native model '+data.asset);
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
export function validateEditorViewport(value) {
    fields(value,['position','rotation']);
    return {position:vector(value.position,3),rotation:vector(value.rotation,3)};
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
// Map-style document -> the same validated node plan; never create a second ECS.
function readActantMap(scene){
    fields(scene,['version','coordinates','origin','root','entities','editorCursor','editorViewport','assets']);
    if(Object.hasOwn(scene,'editorCursor'))vector(scene.editorCursor,3);
    if(Object.hasOwn(scene,'editorViewport'))validateEditorViewport(scene.editorViewport);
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
        nodes.push({parent,name:e.name,enabled:e.enabled,transform,components,...(Object.hasOwn(e,'model')?{model:e.model}:{}),...(Object.hasOwn(e,'tags')?{tags:e.tags}:{})});ids.push(id);
        for(const child of e.children){if(!idValid(child)||!Object.hasOwn(scene.entities,child)||seen.has(child))fail('invalid child link');seen.add(child);queue.push([child,i,depth+1]);}
    }
    if(seen.size!==keys.length)fail('unreachable entities');
    return {ids,scene:{version:VERSION,coordinates:scene.coordinates,origin:scene.origin,nodes}};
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
const workerVisualTypes=new Set(['render','light','camera']);
function scenePlan(engine, scene, {assets,parent,maxActants,workerPresentation=false,remoteInput=false}) {
    if (engine.disposed || engine.deviceLoss || engine.renderer?.disposed) fail('engine unavailable');
    const { world, renderer } = engine;
    // A headless scene admits only explicitly prepared logical model definitions.
    // Never substitute fake resources or silently omit an unsupported component.
    const headless=!renderer,worker=headless||workerPresentation;
    const inputSupported=workerPresentation?remoteInput===true:headless&&engine.input instanceof SimulationInput;
    assetRegistry(assets);
    if(worker&&(scene?.version!==2||headless&&[...assets.values()].some(a=>!headlessGLBExtent(a,world))||scene?.assets?.length))fail('headless scene requires v2 identities and no resource manifest');
    if (!parent || parent.world !== world || parent.destroyed || world.actants.get(parent.id) !== parent) fail('invalid parent');
    if(sceneModelRoot(parent))fail('native model cannot have authored children');
    if(!Number.isInteger(maxActants)||maxActants<1||maxActants>MAX_ACTANTS)fail('invalid actant budget');
    let documentOrder;
    if(scene?.assets!==undefined&&!Array.isArray(scene.assets))fail('invalid scene assets');
    if(scene?.version===2){const mapped=readActantMap(scene);scene=mapped.scene;documentOrder=mapped.ids;}
    fields(scene,['version','coordinates','origin','nodes','editorCursor','editorViewport','assets']);
    if(Object.hasOwn(scene,'editorCursor'))vector(scene.editorCursor,3);
    if(Object.hasOwn(scene,'editorViewport'))validateEditorViewport(scene.editorViewport);
    if (scene.version !== VERSION || scene.coordinates !== COORDINATES) fail('incompatible version or coordinates');
    if (!vector(scene.origin,3).every((v,i) => v === world.origin[i])) fail('origin mismatch');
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
            if(worker&&!['npc','camera','cameraController','collider','rigidbody','character','script'].includes(c.type)&&!(workerPresentation&&workerVisualTypes.has(c.type)))fail('unsupported headless component '+c.type);
            seen.add(c.type);
            const data = componentData(c.type,c.data,key => {
                if (typeof key !== 'string' || !assets.has(key)) fail('missing render asset ' + key);
                return assets.get(key);
            },false);
            if(worker){
                if(!inputSupported&&(c.type==='character'&&data.playerInput===true||c.type==='camera'&&data.followPlayer===true))fail('headless input not supported');
                if(c.type==='cameraController'){
                    if(!inputSupported&&!['fixed','lookAt','topDown'].includes(data.mode??'fixed'))fail('headless interactive camera not supported');
                    if(data.target&&!headlessIds.has(data.target))fail('headless camera target outside scene');
                }
            }
            if (c.type === 'render') {
                checkRender(data);
                if (!renderer.meshes.has(data.mesh) || !renderer.materials.has(data.material)) fail('render asset not owned by this renderer or wrong kind');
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
export function instantiateScene(engine, scene, { assets = new Map(), parent = engine.root, maxActants=MAX_ACTANTS, replaceRoot=null } = {}) {
    const {world}=engine,{plan,documentOrder,cameraReferences}=scenePlan(engine,scene,{assets,parent,maxActants});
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

// Experimental explicit split: visual resources stay with their renderer.
// Native GLB visual clones use the original blueprint, no live Animator.
// Fixed topology; the generated simulation options must accompany the document.
export function createWorkerScenePresentation(renderer,scene,{assets=new Map(),remoteInput=false,interpolatePhysics=false,morph=false,interpolatePoses=false}={}){
    if(!renderer?.world||renderer.disposed)fail('presentation renderer unavailable');
    const {world}=renderer,root=world.root;
    const validRoot=()=>!world.originShifts&&root.active&&root.transform.updateSimulation().every((v,i)=>v===(i%5===0?1:0));
    if(!validRoot())fail('presentation requires identity World root and zero origin');
    const {plan,documentOrder}=scenePlan({world,renderer},scene,{assets,parent:root,maxActants:MAX_ACTANTS,workerPresentation:true,remoteInput});
    if(documentOrder.some(guid=>world.guids.has(guid)))fail('presentation GUID already in use');
    const entities={},mirrors=new Map(),owners=[],expected=new Map(),definitions=new Map(),expectedMorphs=new Map(),morphStates=new Map();
    const sourceKey=(guid,key)=>guid+'/'+key;
    // Validate supported definitions before committing any visual clone.
    for(const [i,n] of plan.entries()){
        const guid=documentOrder[i];
        if(!n.native){expected.set(guid,{local:false});continue;}
        const {template,reference}=n.native;
        let definition=definitions.get(reference.asset);
        if(!definition){definition=getGLBSimulationDefinition(template,{morph});definitions.set(reference.asset,definition);}
        for(const m of definition.morphs??[])expectedMorphs.set(sourceKey(guid,m.key),{actor:sourceKey(guid,definition.nodes[m.actor].sourceKey),count:m.defaults.length});
        for(const d of definition.nodes){
            const key=sourceKey(guid,d.sourceKey);
            expected.set(key,{local:d.sourceKey!=='root',joints:d.rig===undefined?0:definition.rigs[d.rig].joints.length});
        }
    }
    if(expected.size>MAX_ACTANTS)fail('presentation hierarchy limit');
    if(interpolatePhysics&&!interpolatePoses&&[...expected.values()].some(d=>d.joints))fail('producer rigid interpolation of skinned scenes requires consumer poses');
    if(interpolatePoses&&![...expected.values()].some(d=>d.joints))fail('consumer pose interpolation requires rigs');
    const combinedInterpolation=interpolatePoses&&interpolatePhysics;
    let simulationOptions={models:[...definitions],modelLocalMatrices:true,...(remoteInput?{remoteInput:true}:{}),...(interpolatePhysics?{interpolatePhysics:true}:{}),...(interpolatePoses?{interpolatePoses:true}:{})};
    definitions.clear();
    const skeletons=interpolatePoses?new Map():null,blended=interpolatePoses?new Set():null;
    let simulationDocument,indices=null,poseIndices=null,morphIndices=null,snapshotFloats=0,matrixFloats=0,visualMatrixOffset=0,closed=false,lastFrame=-1;
    // Bounded consumer history, only for the opt-in protocol. Copies remain
    // valid when the caller returns its transfer buffer to the Worker.
    let previous=null,current=null,scratch=null,sampleSerial=0;
    function dispose(){if(closed)return;closed=true;for(const a of owners)a.destroy();owners.length=0;mirrors.clear();expected.clear();expectedMorphs.clear();morphStates.clear();simulationOptions=null;indices=poseIndices=morphIndices=null;skeletons?.clear();blended?.clear();previous=current=scratch=null;}
    try{
        for(let i=0;i<plan.length;i++){
            const guid=documentOrder[i],source=scene.entities[guid],n=plan[i],visual=n.components.filter(([type])=>workerVisualTypes.has(type));
            const components=Object.fromEntries(Object.entries(source.components).filter(([type])=>type!=='render'&&type!=='light'));
            entities[guid]={...source,components};
            if(n.native){
                const model=n.native.template.instantiate({name:n.name,identity:{guid},compact:true,enabled:false});
                owners.push(model.root);
                // The existing mesh factory binds compatible skeletons during
                // construction. Remove these disabled components before publication.
                for(const actor of model.animators){
                    if(!model.meshes.some(mesh=>mesh.skinActor===actor))fail('presentation rig has no visual skin consumer');
                    skeletons?.set(actor,actor.getComponent('animator').skeleton);
                    actor.removeComponent('animator');
                }
                const nodes=[model.root];
                for(let j=0;j<nodes.length;j++){
                    const a=nodes[j],identity=getGLBSourceIdentity(a),key=sourceKey(guid,identity?.key);
                    if(identity?.rootGuid!==guid||!expected.has(key)||mirrors.has(key))fail('invalid presentation model identity');
                    mirrors.set(key,a);nodes.push(...a.children);
                    const mesh=a.getComponent('render')?.mesh,state=mesh?.morphState;
                    if(state){
                        const node=identity.key.match(/^primitive:(\d+):\d+$/)?.[1],morphKey=sourceKey(guid,'node:'+node),description=expectedMorphs.get(morphKey),actor=getGLBSourceIdentity(mesh.skinActor);
                        if(!description||description.actor!==sourceKey(guid,actor?.key)||description.count!==state.defaults.length||morphStates.has(morphKey)&&morphStates.get(morphKey)!==state)fail('invalid presentation morph identity');
                        if(!morphStates.has(morphKey)){state.bindExternal();morphStates.set(morphKey,state);}
                    }
                }
                continue;
            }
            if(!visual.length)continue;
            const a=world.createActant(n.name,true,{guid});owners.push(a);mirrors.set(guid,a);a.setEnabled(false);
            for(const [type,data] of visual)a.addComponent(type,data);
        }
        simulationDocument=structuredClone({version:scene.version,coordinates:scene.coordinates,origin:scene.origin,root:scene.root,entities});
    }catch(error){dispose();throw error;}
    function bindTargets(targets,poses=[],morphs=[]){
        if(closed||indices)fail('presentation already bound or closed');
        if(!Array.isArray(targets)||targets.length!==expected.size||targets.some(t=>!validGuid(t?.guid))||new Set(targets.map(t=>t.guid)).size!==targets.length||!Array.isArray(poses)||!Array.isArray(morphs))fail('presentation target identities mismatch');
        const seen=new Set(),byGuid=new Map(),next=[];
        for(const [i,t] of targets.entries()){
            const key=t.source?sourceKey(t.source.rootGuid,t.source.key):t.guid,description=expected.get(key),a=mirrors.get(key);
            if(!description||seen.has(key)||!!t.localMatrix!==description.local||t.source?.key==='root'&&t.guid!==t.source.rootGuid)fail('presentation target identities mismatch');
            seen.add(key);byGuid.set(t.guid,{a,description,key,offset:i*17});
            if(a)next.push([a,i*17,a.parent]);
        }
        const boundPoses=[],poseGuids=new Set();let floats=targets.length*17;
        for(const p of poses){
            const target=byGuid.get(p?.guid);
            if(!target?.description.joints||target.description.joints!==p.joints||p.offset!==floats||poseGuids.has(p.guid))fail('presentation pose layout mismatch');
            poseGuids.add(p.guid);floats+=p.joints*16;
            if(interpolatePoses){
                const skeleton=skeletons.get(target.a);
                if(p.localOffset!==floats||!skeleton||skeleton.jointCount!==p.joints)fail('presentation local pose layout mismatch');
                boundPoses.push([target.a,target.offset,p.offset,p.joints*16,skeleton,floats,floats+p.joints*10,{}]);
                floats+=p.joints*10+1;
            }else{
                if(p.localOffset!==undefined)fail('unexpected presentation local pose layout');
                if(target.a)boundPoses.push([target.a,target.offset,p.offset,p.joints*16]);
            }
        }
        if(poses.length!==[...expected.values()].filter(d=>d.joints).length)fail('presentation pose layout mismatch');
        const boundMorphs=[],seenMorphs=new Set();
        for(const m of morphs){
            const key=sourceKey(m?.rootGuid,m?.key),description=expectedMorphs.get(key),actor=byGuid.get(m?.actorGuid),state=morphStates.get(key);
            if(!description||!state||actor?.key!==description.actor||m.count!==description.count||m.offset!==floats||seenMorphs.has(key))fail('presentation morph layout mismatch');
            seenMorphs.add(key);boundMorphs.push([state,actor.offset,m.offset,m.count]);floats+=m.count;
        }
        if(morphs.length!==expectedMorphs.size)fail('presentation morph layout mismatch');
        indices=next;poseIndices=boundPoses;morphIndices=boundMorphs;matrixFloats=targets.length*17;visualMatrixOffset=floats;snapshotFloats=floats+(combinedInterpolation?matrixFloats:0);skeletons?.clear();
        // Binding is single-use: release detached CPU clip definitions now that
        // the Worker owns its copies. Do not retain a second asset recipe.
        simulationOptions=null;expected.clear();expectedMorphs.clear();morphStates.clear();
    }
    function validateMatrices(snapshot,values){
        if(closed||!indices||renderer.disposed||!validRoot())fail('presentation unavailable');
        // Validate the complete relevant state before publishing any visual changes.
        for(const [a,o,parent] of indices){
            const active=values[o],render=a.getComponent('render');
            if(a.destroyed||a.parent!==parent||(active!==0&&active!==1)||active===1&&values.subarray(o+1,o+17).some(v=>!Number.isFinite(v)))fail('invalid presentation matrix or owner');
            if(render&&(!renderer.meshes.has(render.mesh)||!renderer.materials.has(render.material)))fail('presentation render resource released');
        }
        const view=snapshot.camera,camera=view===null?null:mirrors.get(view?.guid);
        if(view!==null&&(!camera?.getComponent('camera')||!Array.isArray(view.target)||view.target.length!==3||!view.target.every(Number.isFinite)||!indices.some(([a,o])=>a===camera&&values[o]===1)))fail('invalid presentation camera');
        if(view!==null)fields(view.projection,['near','far','fov']);
        const projection=view===null?null:componentData('camera',{enabled:true,...view.projection},()=>{},false);
        if(projection&&![projection.near,projection.far,projection.fov].every(Number.isFinite))fail('invalid presentation camera projection');
        return {camera,projection,view};
    }
    function publish(snapshot,values,sample=0){
        const {camera,projection,view}=validateMatrices(snapshot,values),frame=snapshot.timing.fixedFrame;
        for(const [a,o,offset,count] of poseIndices)if(values[o]===1)renderer.skinning.validateExternalPose(a,values.subarray(offset,offset+count),frame,sample);
        for(const [state,o,offset,count] of morphIndices)if(values[o]===1)state.validateExternalWeights(values.subarray(offset,offset+count),frame,sample);
        for(const [state,o,offset,count] of morphIndices)if(values[o]===1)state.publishExternalWeights(values.subarray(offset,offset+count),frame,sample);
        for(const [a,o,offset,count] of poseIndices)if(values[o]===1)renderer.skinning.publishExternalPose(a,values.subarray(offset,offset+count),frame,sample);
        for(const [a,o] of indices){
            const active=values[o]===1;
            if(a.enabled!==active)a.setEnabled(active);
            if(active){const m=values.subarray(o+1,o+17);if(!a.transform.matrixOverride||m.some((v,j)=>v!==a.transform.matrixOverride[j]))a.transform.setLocalMatrix(m);}
        }
        if(camera){const c=camera.getComponent('camera');Object.assign(c,projection,{target:view.target.slice()});}
        lastFrame=frame;return camera;
    }
    function sameView(a,b){
        if(!a||!b)return a===b;
        return a.guid===b.guid&&Array.isArray(a.target)&&a.target.length===3&&a.target.every((v,i)=>v===b.target[i])&&a.projection?.near===b.projection.near&&a.projection?.far===b.projection.far&&a.projection?.fov===b.projection.fov;
    }
    function apply(snapshot){
        if(closed||!indices||renderer.disposed)fail('presentation unavailable');
        const frame=snapshot?.timing?.fixedFrame,buffer=snapshot?.buffer;
        if(!Number.isSafeInteger(frame)||frame<0||frame<lastFrame||!(buffer instanceof ArrayBuffer)||buffer.byteLength!==snapshotFloats*4)fail('invalid or stale presentation snapshot');
        const values=new Float32Array(buffer);
        if(!interpolatePoses)return publish(snapshot,values);
        const epoch=snapshot.poseEpoch;
        if(snapshot.visual&&!combinedInterpolation||!Number.isSafeInteger(epoch)||epoch<0||current&&epoch<current.poseEpoch)fail('invalid or stale pose epoch');
        for(let o=0;o<matrixFloats;o+=17)if((values[o]!==0&&values[o]!==1)||!values.subarray(o+1,o+17).every(Number.isFinite))fail('invalid interpolation matrix');
        for(const [,o,,,skeleton,local,flag] of poseIndices){
            if(values[flag]!==0&&values[flag]!==1||values[o]===1&&!validLocalPose(skeleton,values.subarray(local,flag))||values[o]===0&&values.subarray(local,flag+1).some(v=>v!==0))fail('invalid interpolation pose');
        }
        const visual=snapshot.visualCamera!==undefined;
        if(visual){
            if(!combinedInterpolation||!snapshot.visual||!Number.isFinite(snapshot.alpha)||snapshot.alpha<0||snapshot.alpha>1)fail('invalid combined interpolation sample');
            const sampled=values.subarray(visualMatrixOffset);
            for(let o=0;o<matrixFloats;o+=17)if(sampled[o]!==values[o]||!sampled.subarray(o+1,o+17).every(Number.isFinite))fail('invalid combined interpolation matrix');
            if(snapshot.visualCamera?.guid!==snapshot.camera?.guid||snapshot.visualCamera&&['near','far','fov'].some(k=>snapshot.visualCamera.projection?.[k]!==snapshot.camera?.projection?.[k]))fail('invalid combined interpolation camera');
            validateMatrices({camera:snapshot.visualCamera},sampled);
        }else if(combinedInterpolation&&values.subarray(visualMatrixOffset).some(v=>v!==0))fail('unexpected combined interpolation matrices');
        const sameFrame=current&&frame===current.timing.fixedFrame,sameEpoch=sameFrame&&epoch===current.poseEpoch;
        if(sameFrame){
            // A pause/resume may change continuity flags without advancing the
            // authoritative state. A conflicting exact pose is never accepted.
            const ignored=sameEpoch?null:new Set(poseIndices.map(p=>p[6]));
            if(!sameView(snapshot.camera,current.camera)||values.subarray(0,visualMatrixOffset).some((v,i)=>v!==current.values[i]&&!ignored?.has(i)))fail('conflicting exact presentation snapshot');
        }
        const camera=publish(snapshot,values,sampleSerial+1);sampleSerial++;
        if(!sameEpoch){
            const next=previous??{values:new Float32Array(snapshotFloats)};
            next.values.set(values);next.timing={fixedFrame:frame};next.poseEpoch=epoch;
            next.camera=snapshot.camera===null?null:{guid:snapshot.camera.guid,target:snapshot.camera.target.slice(),projection:{...snapshot.camera.projection}};
            previous=current;current=next;
        }else if(combinedInterpolation)current.values.set(values.subarray(visualMatrixOffset),visualMatrixOffset);
        if(combinedInterpolation){current.visual=visual;current.alpha=snapshot.alpha;current.visualCamera=visual?structuredClone(snapshot.visualCamera):null;}
        return camera;
    }
    // Presentation-only sample. The caller supplies a fraction; no timer,
    // extrapolation, additional worker request or clip evaluation occurs here.
    function sample(alpha){
        if(!interpolatePoses||!current||closed)fail('consumer pose interpolation unavailable');
        if(!Number.isFinite(alpha)||alpha<0||alpha>1)fail('invalid interpolation fraction');
        // Combined mode must use the producer's fraction; its matrices were
        // sampled with the existing motion/teleport safeguards, not matrix lerp.
        const motion=combinedInterpolation&&current.visual&&alpha===current.alpha;
        const consecutive=alpha<1&&previous&&current.timing.fixedFrame===previous.timing.fixedFrame+1&&current.poseEpoch===previous.poseEpoch;
        let compatible=consecutive&&sameView(current.camera,previous.camera)&&current.values.subarray(0,matrixFloats).every((v,i)=>v===previous.values[i]);
        if(motion&&consecutive){
            compatible=true;
            for(let o=0;o<matrixFloats;o+=17){
                if(current.values[o]!==previous.values[o]){compatible=false;break;}
                const now=current.values.subarray(o+1,o+17),before=previous.values.subarray(o+1,o+17),sampled=current.values.subarray(visualMatrixOffset+o+1,visualMatrixOffset+o+17);
                // Changed exact matrix without a producer visual correction:
                // conservatively snap (absolute setters, cuts, unknown motion).
                if(now.some((v,i)=>v!==before[i])&&now.every((v,i)=>v===sampled[i])){compatible=false;break;}
            }
        }
        const pair=consecutive&&compatible&&(!combinedInterpolation||motion);

        let values=current.values,interpolatedRigs=0,view=current;
        if(pair){
            values=scratch??(scratch=new Float32Array(snapshotFloats));values.set(current.values);
            blended.clear();
            for(const [,o,offset,count,skeleton,local,flag,work] of poseIndices){
                if(values[o]!==1||values[flag]!==1)continue;
                const before=previous.values.subarray(local,flag),after=current.values.subarray(local,flag),palette=values.subarray(offset,offset+count);
                if(before.some((v,i)=>v!==after[i])&&!interpolatePosePalette(skeleton,before,after,alpha,palette,work))continue;
                if(alpha===0)palette.set(previous.values.subarray(offset,offset+count));
                blended.add(o);interpolatedRigs++;
            }
            for(const [,o,offset,count] of morphIndices)if(blended.has(o))for(let j=offset;j<offset+count;j++)values[j]=previous.values[j]*(1-alpha)+current.values[j]*alpha;
            if(motion&&interpolatedRigs){values.set(current.values.subarray(visualMatrixOffset),0);view={...current,camera:current.visualCamera};}
        }
        const camera=publish(view,values,sampleSerial+1);sampleSerial++;
        return {camera,interpolatedRigs};
    }
    return {simulationDocument,get simulationOptions(){return simulationOptions;},bindTargets,apply,...(interpolatePoses?{sample}:{}),dispose,get mirrorCount(){return mirrors.size;}};
}
