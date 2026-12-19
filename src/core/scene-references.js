import {scriptBindings} from './scripts.js';
export function sceneCount(doc){return doc.version===2?Object.keys(doc.entities).length:doc.nodes.length;}
function componentDocuments(document,type){
    return document.version===2?Object.values(document.entities??{}).map(e=>e.components?.[type]):document.nodes?.map(e=>e.components?.find(c=>c.type===type)?.data)??[];
}
export const splatDocuments=document=>componentDocuments(document,'gaussianSplat');
export const renderDocuments=document=>componentDocuments(document,'render');
export const audioDocuments=document=>componentDocuments(document,'audioSource');
export const scriptDocuments=document=>componentDocuments(document,'script');
export function referencedAssets(document,{includeAudio=true,includeScripts=true,includeBakeSources=true}={}){
    // Preserve discovery order (models, renders, audio, scripts) without allocating
    // a full component array per kind during each history capture.
    const ids=new Set(),renderIds=new Set(),audioIds=new Set(),scriptIds=new Set();
    const flat=document.version===2;
    for(const node of flat?Object.values(document.entities??{}):document.nodes??[]){
        if(typeof node.model?.asset==='string')ids.add(node.model.asset);
        if(includeBakeSources&&typeof node.model?.bakeSource==='string')ids.add(node.model.bakeSource);
        const components=node.components;
        const splat=flat?components?.gaussianSplat:components?.find(c=>c.type==='gaussianSplat')?.data;if(splat?.asset)renderIds.add(splat.asset);
        const render=flat?components?.render:components?.find(c=>c.type==='render')?.data;
        for(const key of [render?.mesh,render?.material])if(typeof key==='string'&&key.startsWith('asset-'))renderIds.add(key.split(':')[0]);
        if(includeAudio){const audio=flat?components?.audioSource:components?.find(c=>c.type==='audioSource')?.data;if(audio?.clip)audioIds.add(audio.clip);}
        if(includeScripts){const script=flat?components?.script:components?.find(c=>c.type==='script')?.data;for(const binding of scriptBindings(script))scriptIds.add(binding.asset);}
    }
    for(const consumer of [document.settings?.environment?.background,document.settings?.environment?.lighting])if(consumer?.asset)ids.add(consumer.asset);
    for(const group of [renderIds,audioIds,scriptIds])for(const id of group)ids.add(id);
    return ids;
}
