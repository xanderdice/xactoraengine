import {sceneSettings} from '../src/core/scene-settings.js';
import {sceneLimits} from '../src/core/scene.js';
import {compose,multiply} from '../src/core/math.js';

export const transformKeys=Object.freeze(['position','rotation','scale']);
export const viewportDefaults=Object.freeze({position:Object.freeze([4,3,-6]),rotation:Object.freeze([.25,-.45,0])});
export function nodeDocument(name,parent,components={},transform={},id=crypto.randomUUID()){
    return {resource_id:id,name,enabled:true,parent,children:[],position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],...transform,components};
}
export function insertNode(document,node){
    if(Object.keys(document.entities).length>=sceneLimits.maxActants)throw Error('Límite de Actantes');
    if(Object.hasOwn(document.entities,node.resource_id)||!document.entities[node.parent])throw Error('Identidad o padre inválido');
    document.entities[node.resource_id]=node;document.entities[node.parent].children.push(node.resource_id);return node.resource_id;
}
export function newDocument(name='Main'){
    const root=nodeDocument(name,null),document={version:2,coordinates:'LH-Y-up-Z-forward',origin:[0,0,0],root:root.resource_id,entities:{[root.resource_id]:root},settings:sceneSettings()};
    insertNode(document,nodeDocument('Floor',document.root,{render:{enabled:true,mesh:'box',material:'matte',color:[.35,.42,.5,1]},collider:{enabled:true,type:'box'}},{position:[0,-.5,3],scale:[8,1,8]}));
    insertNode(document,nodeDocument('Camera',document.root,{camera:{enabled:true,near:.1,far:1000,fov:60},cameraController:{enabled:true,mode:'wasdFly'}},{position:[0,1.7,-2]}));
    insertNode(document,nodeDocument('Sun',document.root,{light:{enabled:true,type:'directional',intensity:3,color:[1,.95,.85],castShadows:true}},{rotation:[1.1,-.75,0]}));
    return document;
}
// Authoring uses a detached scene recipe, never a second simulated World.
// The private viewport camera is an ordinary camera configured through the same API.
export function viewportDocument(document,view,id){
    const copy=structuredClone(document),root=copy.entities[copy.root];
    if(!root||Object.hasOwn(copy.entities,id))throw Error('Identidad de cámara de edición inválida');
    // The first enabled camera is selected by the shared scene loader. The
    // editor's camera has precedence, without modifying authored camera fields.
    const helper=nodeDocument('Viewport',copy.root,{camera:{enabled:true,near:.1,far:10000,fov:60},cameraController:{enabled:true,mode:'wasdFly',speed:6,sensitivity:.003,collision:false}}, {position:[...view.position],rotation:[...view.rotation]},id);
    const wrapper=nodeDocument('Viewport scene',null,{}, {},id+'-root');
    if(Object.hasOwn(copy.entities,wrapper.resource_id))throw Error('Identidad de escena de edición inválida');
    helper.parent=wrapper.resource_id;root.parent=wrapper.resource_id;
    wrapper.children=[id,copy.root];copy.root=wrapper.resource_id;
    copy.entities[id]=helper;copy.entities[wrapper.resource_id]=wrapper;return copy;
}
export function removeBranch(document,id){
    if(id===document.root||!document.entities[id])throw Error('No se puede eliminar la raíz');
    const node=document.entities[id];document.entities[node.parent].children=document.entities[node.parent].children.filter(key=>key!==id);
    const stack=[id];while(stack.length){const next=stack.pop();stack.push(...document.entities[next].children);delete document.entities[next];}
}
export function reparent(document,id,parent){
    if(id===document.root||!document.entities[id]||!document.entities[parent])throw Error('Jerarquía inválida');
    for(let p=parent;p!==null;p=document.entities[p].parent)if(p===id)throw Error('No se puede crear una jerarquía circular');
    const node=document.entities[id];if(node.parent===parent)return;
    document.entities[node.parent].children=document.entities[node.parent].children.filter(key=>key!==id);node.parent=parent;document.entities[parent].children.push(id);
}
export function duplicateBranch(document,id){
    if(id===document.root||!document.entities[id])throw Error('No se puede duplicar la raíz');
    const original=document.entities[id],ids=new Map(),queue=[id];for(const key of queue){ids.set(key,crypto.randomUUID());queue.push(...document.entities[key].children);}
    if(Object.keys(document.entities).length+queue.length>sceneLimits.maxActants)throw Error('Límite de Actantes');
    for(const key of queue){const next=structuredClone(document.entities[key]);next.resource_id=ids.get(key);next.parent=ids.get(next.parent)??next.parent;next.children=next.children.map(c=>ids.get(c));if(key===id)next.name+=' copy';const controller=next.components.cameraController;if(ids.has(controller?.target))controller.target=ids.get(controller.target);document.entities[next.resource_id]=next;}
    document.entities[original.parent].children.push(ids.get(id));return ids.get(id);
}

// A single detached TRS gesture, not a second World or a renderable Actant.
// The mirror supplies the parent matrix; the Worker owns committed values.
export function gestureTarget(node,mirror){
    if(!node||!mirror||node.matrix||node.model||!node.position||!node.rotation||!node.scale)return null;
    const local=new Float32Array(16),matrix=new Float32Array(16),t={};
    for(const key of transformKeys)t[key]=[...node[key]];
    t.update=()=>{compose(t.position,t.rotation,t.scale,local);return mirror.parent?multiply(mirror.parent.transform.update(),local,matrix):local;};
    for(const key of transformKeys)t['set'+key[0].toUpperCase()+key.slice(1)]=(...v)=>{t[key]=v;return t;};
    return {transform:t,get parent(){return mirror.parent;},get active(){return mirror.active;},get destroyed(){return mirror.destroyed;}};
}
