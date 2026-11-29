import { sceneLimits } from '../src/core/scene.js';
import { SCENE_LIMIT } from './projects.js';
export function snapshotJSON(document){
    const json=JSON.stringify(document);
    // UTF-8 uses at most three bytes per UTF-16 code unit, including surrogates.
    // Only ambiguous sizes require allocating a Blob to measure exact bytes.
    if(json.length>SCENE_LIMIT||(json.length>Math.floor(SCENE_LIMIT/3)&&new Blob([json]).size>SCENE_LIMIT))throw Error('Escena supera 8 MiB');
    return json;
}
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
    // Preserve discovery order (models, renders, audio, scripts) without allocating
    // a full component array per kind during each history capture.
    const ids=new Set(),renderIds=new Set(),audioIds=new Set(),scriptIds=new Set();
    const flat=document.version===2;
    for(const node of flat?Object.values(document.entities??{}):document.nodes??[]){
        if(typeof node.model?.asset==='string')ids.add(node.model.asset);
        const components=node.components;
        const render=flat?components?.render:components?.find(c=>c.type==='render')?.data;
        for(const key of [render?.mesh,render?.material])if(typeof key==='string'&&key.startsWith('asset-'))renderIds.add(key.split(':')[0]);
        if(includeAudio){const audio=flat?components?.audioSource:components?.find(c=>c.type==='audioSource')?.data;if(audio?.clip)audioIds.add(audio.clip);}
        if(includeScripts){const script=flat?components?.script:components?.find(c=>c.type==='script')?.data;if(script?.asset)scriptIds.add(script.asset);}
    }
    for(const group of [renderIds,audioIds,scriptIds])for(const id of group)ids.add(id);
    return ids;
}
