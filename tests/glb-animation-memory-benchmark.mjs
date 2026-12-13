// Explicit decoded reservations, not JS heap or physical memory. Synthetic
// long clips reuse a real robot's rig and valid channel layout.
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=pathToFileURL(resolve(process.argv[2])+sep);
const {parseGLB,prepareGLBSkinsAsync}=await import(new URL('src/assets/glb-data.js',root));
const {CooperativeWork}=await import(new URL('src/core/cooperative-work.js',root));
const {getAnimationRigDefinition}=await import(new URL('src/animation/pose.js',root));
const asset=parseGLB(await readFile(new URL('editor/audits/assets/animated-robot.glb',root))),{json}=asset;
const keys=2048,clipCount=64,channels=json.animations[1].channels,parts=[asset.bin];let offset=asset.bin.byteLength;
function add(data,type,count){
    const view=json.bufferViews.length,index=json.accessors.length;
    json.bufferViews.push({buffer:0,byteOffset:offset,byteLength:data.byteLength});
    json.accessors.push({bufferView:view,componentType:5126,count,type});
    parts.push(new Uint8Array(data.buffer,data.byteOffset,data.byteLength));offset+=data.byteLength;return index;
}
const times=add(Float32Array.from({length:keys},(_,i)=>i/(keys-1)),'SCALAR',keys);
const samplers=channels.map(({target:{path}})=>{
    const width=path==='rotation'?4:3,values=new Float32Array(keys*width);
    for(let i=0;i<keys;i++){
        const t=i/(keys-1),at=i*width;
        if(path==='rotation'){values[at+1]=Math.sin(t*.25);values[at+3]=Math.cos(t*.25);}
        else for(let k=0;k<3;k++)values[at+k]=path==='scale'?1+t*.1:t*.1*(k+1);
    }
    return {input:times,output:add(values,'VEC'+width,keys),interpolation:'LINEAR'};
});
asset.bin=new Uint8Array(offset);let at=0;for(const part of parts){asset.bin.set(part,at);at+=part.byteLength;}
json.buffers[0].byteLength=offset;
json.animations=Array.from({length:clipCount},(_,i)=>({name:'Long clip '+i,samplers,channels:channels.map(({target},sampler)=>({sampler,target}))}));
const work=new CooperativeWork({});asset.work=work;
try{
    const start=performance.now(),prepared=await prepareGLBSkinsAsync(asset,json.scenes[0],{strict:true,releaseRawTracks:true},work),elapsedMs=performance.now()-start;
    const rig=prepared.rigs.get(0),definition=getAnimationRigDefinition(rig.skeleton,rig.clips),hash=createHash('sha256');
    hash.update(JSON.stringify(definition.joints));hash.update(new Uint8Array(definition.inverseBindMatrices.buffer));
    for(const clip of definition.clips){hash.update(JSON.stringify([clip.name,clip.duration]));for(const track of clip.tracks){hash.update(JSON.stringify([track.joint,track.path,track.interpolation]));hash.update(new Uint8Array(track.times.buffer));hash.update(new Uint8Array(track.values.buffer));}}
    console.log(JSON.stringify({keys,clipCount,tracksPerClip:channels.length,elapsedMs,peakDecodedReserved:work.peakDecodedReserved,decodedReserved:work.decodedReserved,rawTrackBytes:prepared.animations.reduce((n,a)=>n+a.tracks.reduce((m,t)=>m+t.times.byteLength+t.values.byteLength,0),0),rawTrackBytesReleased:prepared.rawTrackBytesReleased??0,compiledBytes:rig.clips.reduce((n,c)=>n+c.byteLength,0),skeletonBytes:rig.skeleton.byteLength,sha256:hash.digest('hex')}));
}finally{work.releaseDecoded();if(work.decodedReserved)throw Error('Decoded reservation leak');}
