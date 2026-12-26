import {engineAPI} from './engine-api.js';
const {scriptBindings,createSceneComponent}=engineAPI;
import {t} from './i18n.js';
import {nodeDocument,insertNode,cursorSpawnPosition} from './authoring.js';
import {componentSection,labelControl,selectControl} from './fields.js';
// Detached authoring documents only; no simulation state or render work here.
export function hierarchyMatches(node,query,fields,scriptNames=new Map(),smart=true){
    const normalize=smart?s=>String(s).toLowerCase().normalize('NFD').replace(/\p{M}/gu,''):s=>String(s).toLowerCase();
    const filter=normalize(query.trim()),words=smart?filter.split(/\s+/):[filter],values=[];
    if(fields.includes('name'))values.push(node.name);
    if(fields.includes('guid'))values.push(node.resource_id);
    if(fields.includes('tags'))values.push(...(node.tags??[]));
    if(fields.includes('component'))values.push(...Object.keys(node.components));
    if(fields.includes('script')&&node.components.script)for(const b of scriptBindings(node.components.script))values.push(scriptNames.get(b.asset)??b.asset);
    return words.every(word=>values.some(v=>normalize(v).includes(word)));
}
export function hierarchyItems(doc,query,fields,collapsed,scriptNames,smart=true){
    const visible=new Set(),items=[];
    if(query)for(const id in doc.entities)if(Object.hasOwn(doc.entities,id)&&hierarchyMatches(doc.entities[id],query,fields,scriptNames,smart))for(let p=id;p!==null&&!visible.has(p);p=doc.entities[p].parent)visible.add(p);
    const stack=[{children:[doc.root],index:0}];
    while(stack.length){const level=stack.at(-1);if(level.index===level.children.length){stack.pop();continue;}const id=level.children[level.index++];if(query&&!visible.has(id))continue;
        items.push({id,depth:stack.length-1});if(!query&&collapsed.has(id))continue;
        const children=doc.entities[id].children;if(children.length)stack.push({children,index:0});
    }
    return items;
}
// The existing primary icon identifies authored effects, even when disabled.
export function setHierarchyLabel(button,node){
    const c=node.components,fx=Object.hasOwn(c,'particleSystem')||Object.hasOwn(c,'volumeEffect');
    button.dataset.icon=fx?'fx':node.model?'mesh':c.camera?'camera':c.light?'light':c.render?'box':'group';
    button.textContent=node.name;
    button.title=fx?(Object.hasOwn(c,'particleSystem')?(Object.hasOwn(c,'volumeEffect')?'particleSystem / volumeEffect':'particleSystem'):'volumeEffect'):'';
}
export const formatBytes=n=>Number.isFinite(n)?`${n.toLocaleString()} B (${(n/1048576).toFixed(2)} MiB)`:'—';
export function properties(host,title,values){
    const body=componentSection(host,title,true),dl=host.ownerDocument.createElement('dl');dl.className='asset-properties';
    for(const [key,value] of Object.entries(values)){const dt=host.ownerDocument.createElement('dt'),dd=host.ownerDocument.createElement('dd');dt.textContent=key;dd.textContent=value??'—';dl.append(dt,dd);}body.append(dl);return body;
}
export function actionButton(host,label,action){const b=host.ownerDocument.createElement('button');b.type='button';b.textContent=t(label);b.onclick=action;host.append(b);return b;}
export function projectFields(host,info,scenes,change){
    properties(host,'Proyecto',{Nombre:info.name,Archivo:info.file,...(info.path?{Carpeta:info.path}:{}),Versión:info.version,Coordenadas:info.coordinates,Assets:info.assetCount,Escenas:scenes.length});
    const body=componentSection(host,'Configuración general'),desc=host.ownerDocument.createElement('textarea');desc.maxLength=4096;desc.value=info.description;labelControl(body,'Descripción',desc);desc.onchange=()=>change({description:desc.value});
    const start=selectControl(host.ownerDocument,scenes.map(s=>[s.name,s.name]),info.startScene);labelControl(body,'Escena inicial',start);start.onchange=()=>change({startScene:start.value});
}

// Ordered range selection follows the current filtered hierarchy, not the document map.
export function rangeSelection(ids,anchor,id){const a=ids.indexOf(anchor),b=ids.indexOf(id);return a<0||b<0?[id]:ids.slice(Math.min(a,b),Math.max(a,b)+1);}
export function primitiveRecipe(type){
    if(type==='empty')return {name:'Group',components:{}};
    if (type === 'box' || type === 'sphere') {
        const color = type === 'box' ? [.85,.38,.16,1] : [.2,.55,.9,1];
        const render = {...createSceneComponent('render'), mesh:type, color};
        return {name:type === 'box' ? 'Cube' : 'Sphere', components:{render}};
    }
    if (['directional','point','spot'].includes(type)) {
        const directional = type === 'directional';
        const light = {...createSceneComponent('light'), type, intensity:directional ? 3 : 12, castShadows:directional};
        return {name:type + ' light', components:{light}};
    }
    if (['camera','audioSource','audioListener'].includes(type)) {
        return {name:type === 'camera' ? 'Camera' : type, components:{[type]:createSceneComponent(type)}};
    }
    throw Error('Tipo de actante desconocido');
}
export function insertPrimitive(document,type,parent){
    const {name,components}=primitiveRecipe(type);
    return insertNode(document,nodeDocument(name,parent,components,{position:cursorSpawnPosition(document,parent)}));
}
export function subassetProperties(data){
    if(!data||data.version!==1||typeof data.source!=='string'||!Number.isInteger(data.index)||data.index<0)throw Error('Subasset GLB inválido');
    const values={'Modelo fuente':data.source,'Índice':data.index,'Nombre original':data.name??'—'};
    for(const [key,title] of Object.entries({primitives:'Primitivas',channels:'Canales',samplers:'Samplers',joints:'Huesos',targets:'Morph targets'}))if(data[key]!==undefined)values[title]=Array.isArray(data[key])?data[key].length:data[key];return values;
}
