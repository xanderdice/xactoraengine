// Compare successful HTTP response payloads for standalone clip extraction.
// No transport overhead, timing or physical-memory claims.
import {createServer} from 'node:http';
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
 const bytes=Buffer.concat(parts),etag='"'+createHash('sha256').update(bytes).digest('hex')+'"';
 let reads=0,totalReadBytes=0,maxReadBytes=0;
 const server=createServer((req,res)=>{
  let start=0,end=bytes.length-1,status=200;
  const range=/^bytes=(\d+)-(\d+)$/.exec(req.headers.range??'');
  if(range&&(!req.headers['if-range']||req.headers['if-range']===etag)){start=Number(range[1]);end=Number(range[2]);status=206;}
  const body=bytes.subarray(start,end+1),headers={'content-length':body.length,etag,'accept-ranges':'bytes'};
  if(status===206)headers['content-range']=`bytes ${start}-${end}/${bytes.length}`;
  reads++;totalReadBytes+=body.length;maxReadBytes=Math.max(maxReadBytes,body.length);res.writeHead(status,headers);res.end(body);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  const rig=await loadGLBAnimationClips(`http://127.0.0.1:${server.address().port}/fixture.glb`,{strict:true});
  const definition=getAnimationRigDefinition(rig.skeleton,rig.clips),sha256=createHash('sha256').update(JSON.stringify({definition,compatibility:rig.compatibility,skinIndex:rig.skinIndex})).digest('hex');
  console.log(JSON.stringify({name,sourceBytes:bytes.length,reads,totalReadBytes,maxReadBytes,sha256}));
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
}
