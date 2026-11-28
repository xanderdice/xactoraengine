import {readAssetBytes} from './asset-input.js';
// Versioned little-endian WGLM sidecar: JSON manifest, aligned typed payload,
// SHA-256 trailer. The importer still validates the GLB identity and semantics.
const MAGIC=0x314d4c57, MAX_BYTES=48*1024*1024, MAX_MANIFEST=16*1024*1024;
const align4=n=>Math.ceil(n/4)*4;
const fail=()=>{throw Error('Invalid WGLM lightmap package');};
const littleEndian=new Uint8Array(new Uint16Array([1]).buffer)[0]===1;
const digest=async bytes=>new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=65536;
function manifestValid(m){
 if(!littleEndian||m?.version!==2||m.kind!=='indirect'||typeof m.sourceHash!=='string'||!/^([0-9a-f]{64})$/.test(m.sourceHash)||!Array.isArray(m.pages)||!m.pages.length||!count(m.pages.length)||!Array.isArray(m.layouts)||!count(m.layouts.length))fail();
}
// No expansion of texels into JSON arrays; retain the exact float and index bits.
export async function encodeGLBLightmapPackage(plan){
 const arrays=[];let payload=0,receiverCount=0;
 const append=(a,Type)=>{if(!(a instanceof Type))fail();payload+=align4(a.byteLength);if(payload>MAX_BYTES)fail();arrays.push(a);};
 const m={version:plan.version,kind:plan.kind,sourceHash:plan.sourceHash,pages:[],layouts:[]};
 if(!Array.isArray(plan.pages)||!count(plan.pages.length)||!Array.isArray(plan.layouts??[])||!count((plan.layouts??[]).length))fail();
 for(const {width,height,rgb,receivers} of plan.pages){
  if(!Array.isArray(receivers)||!count(receiverCount+=receivers.length)||rgb?.length!==width*height*3||receivers.some(r=>r.matrix?.length!==16||r.rect?.length!==4))fail();
  append(rgb,Float32Array);m.pages.push({width,height,receivers:receivers.map(({node,primitive,matrix,rect})=>({node,primitive,matrix:Array.from(matrix),rect:Array.from(rect)}))});
 }
 for(const {node,primitive,indices,uv2} of plan.layouts??[]){
  const indexBytes=indices instanceof Uint16Array?2:4;append(indices,indexBytes===2?Uint16Array:Uint32Array);append(uv2,Float32Array);
  m.layouts.push({node,primitive,indexBytes,indexCount:indices.length,uvCount:uv2.length});
 }
 manifestValid(m);const json=new TextEncoder().encode(JSON.stringify(m)),start=align4(8+json.length),size=start+payload+32;
 if(json.length>MAX_MANIFEST||size>MAX_BYTES)fail();
 const bytes=new Uint8Array(size),view=new DataView(bytes.buffer);view.setUint32(0,MAGIC,true);view.setUint32(4,json.length,true);bytes.set(json,8);
 let offset=start;for(const a of arrays){bytes.set(new Uint8Array(a.buffer,a.byteOffset,a.byteLength),offset);offset+=align4(a.byteLength);}
 bytes.set(await digest(bytes.subarray(0,offset)),offset);return bytes.buffer;
}
export async function decodeGLBLightmapPackage(input){
 let bytes=input instanceof ArrayBuffer?new Uint8Array(input):ArrayBuffer.isView(input)?new Uint8Array(input.buffer,input.byteOffset,input.byteLength):null;
 if(!bytes||bytes.length<40||bytes.length>MAX_BYTES||!littleEndian)fail();
 // Snapshot before asynchronous hashing, preventing changes to caller-owned bytes.
 bytes=bytes.slice();const view=new DataView(bytes.buffer),length=view.getUint32(4,true),end=bytes.length-32;
 let offset=align4(8+length);if(view.getUint32(0,true)!==MAGIC||!length||length>MAX_MANIFEST||offset>end)fail();
 const hash=await digest(bytes.subarray(0,end));if(!hash.every((v,i)=>v===bytes[end+i]))throw Error('WGLM lightmap checksum mismatch');
 const m=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(8,8+length)));manifestValid(m);
 const take=(Type,n)=>{const size=n*Type.BYTES_PER_ELEMENT;if(!Number.isSafeInteger(size)||size<0||offset+align4(size)>end)fail();const a=new Type(bytes.buffer,offset,n);offset+=align4(size);return a;};
 let receiverCount=0,atlasBytes=0,geometryBytes=0;
 const pages=m.pages.map(({width,height,receivers})=>{
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width*height>262144||!Array.isArray(receivers)||!receivers.length)fail();
  receiverCount+=receivers.length;atlasBytes+=width*height*8;if(!count(receiverCount)||atlasBytes>32*1024*1024)fail();
  return {width,height,receivers,rgb:take(Float32Array,width*height*3)};
 });
 const layouts=m.layouts.map(({node,primitive,indexBytes,indexCount,uvCount})=>{
  if(![2,4].includes(indexBytes)||!Number.isSafeInteger(indexCount)||indexCount<3||indexCount>196608||indexCount%3||!Number.isSafeInteger(uvCount)||uvCount<6||uvCount%2||uvCount/2>indexCount)fail();
  geometryBytes+=uvCount/2*40+indexCount*indexBytes;if(geometryBytes>8*1024*1024)fail();
  return {node,primitive,indices:take(indexBytes===2?Uint16Array:Uint32Array,indexCount),uv2:take(Float32Array,uvCount)};
 });
 if(offset!==end)fail();return {version:m.version,kind:m.kind,sourceHash:m.sourceHash,pages,...(layouts.length?{layouts}:{})};
}
// Sidecars may be supplied as bytes, a local File/Blob, or a URL. Cap actual
// transferred bytes, including responses without Content-Length.
export async function readGLBLightmapPackage(input,work){
 if(typeof input==='string'||input instanceof URL||input instanceof Blob||input instanceof ArrayBuffer||ArrayBuffer.isView(input)){
  input=await readAssetBytes(input,{maxBytes:MAX_BYTES,label:'Invalid WGLM',signal:work?.signal,work});
  return decodeGLBLightmapPackage(input);
 }
 work?.check();return input;
}
