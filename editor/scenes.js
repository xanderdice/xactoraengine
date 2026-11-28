import { sceneLimits } from '../src/core/scene.js';
export const isPrefabAsset=name=>/\.prefab\.json$/i.test(name);
export function prefabDocument(document){
    if(!document||document.version!==1||document.coordinates!=='LH-Y-up-Z-forward'||!Array.isArray(document.nodes)||!document.nodes.length||document.nodes.length>sceneLimits.maxEntities||Object.keys(document).some(key=>!['version','coordinates','origin','nodes'].includes(key)))throw Error('Invalid prefab document');
    return document;
}
export function sceneCount(doc){return doc.version===2?Object.keys(doc.entities).length:doc.nodes.length;}
function componentDocuments(document,type){
    return document.version===2?Object.values(document.entities??{}).map(e=>e.components?.[type]):document.nodes?.map(e=>e.components?.find(c=>c.type===type)?.data)??[];
}
export const renderDocuments=document=>componentDocuments(document,'render');
export const audioDocuments=document=>componentDocuments(document,'audioSource');
export const scriptDocuments=document=>componentDocuments(document,'script');
export function referencedAssets(document,{includeAudio=true,includeScripts=true}={}){
    const ids=new Set();for(const node of document.version===2?Object.values(document.entities??{}):document.nodes??[])if(typeof node.model?.asset==='string')ids.add(node.model.asset);for(const render of renderDocuments(document))for(const key of [render?.mesh,render?.material])if(typeof key==='string'&&key.startsWith('asset-'))ids.add(key.split(':')[0]);
    if(includeAudio)for(const audio of audioDocuments(document))if(audio?.clip)ids.add(audio.clip);
    if(includeScripts)for(const script of scriptDocuments(document))if(script?.asset)ids.add(script.asset);
    return ids;
}
