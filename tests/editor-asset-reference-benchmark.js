// A/B of the exact 0.9.73 discovery algorithm vs the current implementation.
// Scene serialization, HTTP, GPU and disk excluded. Run with Node >=20.
import { referencedAssets, renderDocuments, audioDocuments, scriptDocuments } from '../editor/scenes.js';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
function baseline(document,{includeAudio=true,includeScripts=true}={}){
    const ids=new Set();for(const node of document.version===2?Object.values(document.entities??{}):document.nodes??[])if(typeof node.model?.asset==='string')ids.add(node.model.asset);for(const render of renderDocuments(document))for(const key of [render?.mesh,render?.material])if(typeof key==='string'&&key.startsWith('asset-'))ids.add(key.split(':')[0]);
    if(includeAudio)for(const audio of audioDocuments(document))if(audio?.clip)ids.add(audio.clip);
    if(includeScripts)for(const script of scriptDocuments(document))if(script?.asset)ids.add(script.asset);
    return ids;
}
function document(n){return {version:2,entities:Object.fromEntries(Array.from({length:n},(_,i)=>[String(i),{
    ...(i%19===0?{model:{asset:'asset-model-'+i%13}}:{}),components:{
        render:{mesh:'asset-model-'+i%13+':mesh:0',material:'asset-mat-'+i%20},
        ...(i%9===0?{audioSource:{clip:'asset-audio-'+i%5}}:{}),...(i%11===0?{script:{asset:'asset-script-'+i%3}}:{})}
}]))};}
function stats(times){times.sort((a,b)=>a-b);return {p50:times[Math.ceil(times.length*.5)-1],p95:times[Math.ceil(times.length*.95)-1]};}
for(const n of [100,1000,5000,10000]){
    const doc=document(n),times=[[],[]],fns=[baseline,referencedAssets];
    assert.deepEqual([...baseline(doc)],[...referencedAssets(doc)]);
    for(let i=0;i<100;i++)for(const j of (i%2?[1,0]:[0,1])){
        const t=performance.now();fns[j](doc);if(i>=20)times[j].push(performance.now()-t);
    }
    const before=stats(times[0]),after=stats(times[1]);
    console.log(JSON.stringify({actants:n,samples:80,baseline:before,current:after,reductionP50:100*(1-after.p50/before.p50)}));
}
