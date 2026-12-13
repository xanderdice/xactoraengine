// Compare the actual source reads for standalone clip extraction. No timing,
// heap or physical disk claims: Blob may be backed by native memory or disk.
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const root=pathToFileURL(resolve(process.argv[2]??'.')+'/');
const {parseGLB,loadGLBAnimationClips}=await import(new URL('src/assets/glb-data.js',root));
const {getAnimationRigDefinition}=await import(new URL('src/animation/pose.js',root));
const original=await readFile(new URL('editor/audits/assets/animated-robot.glb',root));
const {json,bin}=parseGLB(original),extra=8*1048576,binLength=bin.length+extra;
json.buffers[0].byteLength=binLength;
const raw=new TextEncoder().encode(JSON.stringify(json)),n=Math.ceil(raw.length/4)*4,header=new Uint8Array(28+n),d=new DataView(header.buffer);
[0x46546c67,2,header.length+binLength,n,0x4e4f534a].forEach((v,i)=>d.setUint32(i*4,v,true));
header.fill(32,20,20+n);header.set(raw,20);d.setUint32(20+n,binLength,true);d.setUint32(24+n,0x004e4942,true);
for(const [name,parts] of [['original',[original]],['unused-bin-tail',[header,bin,new Uint8Array(extra)]]]){
 let reads=0,totalReadBytes=0,maxReadBytes=0;
 const count=blob=>{reads++;totalReadBytes+=blob.size;maxReadBytes=Math.max(maxReadBytes,blob.size);};
 class CountedBlob extends Blob{
  arrayBuffer(){count(this);return super.arrayBuffer();}
  slice(...args){const part=super.slice(...args);part.arrayBuffer=()=>{count(part);return Blob.prototype.arrayBuffer.call(part);};return part;}
 }
 const source=new CountedBlob(parts),rig=await loadGLBAnimationClips(source,{strict:true});
 const definition=getAnimationRigDefinition(rig.skeleton,rig.clips),sha256=createHash('sha256').update(JSON.stringify({definition,compatibility:rig.compatibility,skinIndex:rig.skinIndex})).digest('hex');
 console.log(JSON.stringify({name,sourceBytes:source.size,reads,totalReadBytes,maxReadBytes,sha256}));
}
