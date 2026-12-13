import {t} from './i18n.js';
import {scriptBindings} from '../src/core/scripts.js';
import {componentSection,labelControl,selectControl} from './fields.js';
// Detached authoring documents only; no simulation state or render work here.
export function hierarchyMatches(node,query,fields,scriptNames=new Map()){
    const normalize=s=>String(s).toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
    const words=normalize(query.trim()).split(/\s+/),values=[];
    if(fields.includes('name'))values.push(node.name);
    if(fields.includes('guid'))values.push(node.resource_id);
    if(fields.includes('tags'))values.push(...(node.tags??[]));
    if(fields.includes('component'))values.push(...Object.keys(node.components));
    if(fields.includes('script')&&node.components.script)for(const b of scriptBindings(node.components.script))values.push(scriptNames.get(b.asset)??b.asset);
    return words.every(word=>values.some(v=>normalize(v).includes(word)));
}
export function hierarchyItems(doc,query,fields,collapsed,scriptNames){
    const visible=new Set(),items=[];
    if(query)for(const [id,node] of Object.entries(doc.entities))if(hierarchyMatches(node,query,fields,scriptNames))for(let p=id;p!==null&&!visible.has(p);p=doc.entities[p].parent)visible.add(p);
    const stack=[[doc.root,0]];while(stack.length){const [id,depth]=stack.pop();if(query&&!visible.has(id))continue;items.push({id,depth});if(!query&&collapsed.has(id))continue;const children=doc.entities[id].children;for(let i=children.length-1;i>=0;i--)stack.push([children[i],depth+1]);}return items;
}
export const formatBytes=n=>Number.isFinite(n)?`${n.toLocaleString()} B (${(n/1048576).toFixed(2)} MiB)`:'—';
export function properties(host,title,values){
    const body=componentSection(host,title,true),dl=host.ownerDocument.createElement('dl');dl.className='asset-properties';
    for(const [key,value] of Object.entries(values)){const dt=host.ownerDocument.createElement('dt'),dd=host.ownerDocument.createElement('dd');dt.textContent=key;dd.textContent=value??'—';dl.append(dt,dd);}body.append(dl);return body;
}
export function actionButton(host,label,action){const b=host.ownerDocument.createElement('button');b.type='button';b.textContent=t(label);b.onclick=action;host.append(b);return b;}
export function projectFields(host,info,scenes,change){
    properties(host,'Proyecto',{Nombre:info.name,Archivo:info.file,Versión:info.version,Coordenadas:info.coordinates,Assets:info.assetCount,Escenas:scenes.length});
    const body=componentSection(host,'Configuración general'),desc=host.ownerDocument.createElement('textarea');desc.maxLength=4096;desc.value=info.description;labelControl(body,'Descripción',desc);desc.onchange=()=>change({description:desc.value});
    const start=selectControl(host.ownerDocument,scenes.map(s=>[s.name,s.name]),info.startScene);labelControl(body,'Escena inicial',start);start.onchange=()=>change({startScene:start.value});
}
