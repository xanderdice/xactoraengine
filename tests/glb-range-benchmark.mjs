// Logical source reservations and byte parity, not browser heap or native GPU.
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {BrowserWorkerAdapter} from './helpers/browser-worker.js';
const root=resolve(process.argv[2]??fileURLToPath(new URL('..',import.meta.url)));
const load=name=>import(pathToFileURL(resolve(root,name)));
const {loadGLB}=await load('src/assets/glb.js'),{World}=await load('src/core/world.js'),{ResourcePolicy}=await load('src/gpu/resource-policy.js');
const count=Math.floor(8*1048576/36)*3,positions=new Float32Array(count*3),imageBytes=8*1048576;
for(let i=0;i<count;i+=3){const n=i*3,x=(i%999)/999;positions.set([x,0,0,x+1,0,0,x,1,0],n);}
const images=Array.from({length:3},(_,k)=>Uint8Array.from({length:imageBytes},(_,i)=>(i+k)%251));
const binLength=positions.byteLength+imageBytes*3;
const json={asset:{version:'2.0'},buffers:[{byteLength:binLength}],bufferViews:[{buffer:0,byteLength:positions.byteLength},...images.map((a,i)=>({buffer:0,byteOffset:positions.byteLength+i*imageBytes,byteLength:a.length}))],accessors:[{bufferView:0,componentType:5126,count,type:'VEC3'}],images:images.map((_,i)=>({bufferView:i+1,mimeType:'image/ktx2'})),textures:images.map((_,i)=>({source:i})),materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0},metallicRoughnessTexture:{index:1}},emissiveTexture:{index:2}}],meshes:[{primitives:[{attributes:{POSITION:0},material:0}]}],nodes:[{mesh:0}],scenes:[{nodes:[0]}]};
const raw=new TextEncoder().encode(JSON.stringify(json)),n=Math.ceil(raw.length/4)*4,header=new Uint8Array(28+n),d=new DataView(header.buffer);
[0x46546c67,2,header.length+binLength,n,0x4e4f534a].forEach((v,i)=>d.setUint32(i*4,v,true));header.fill(32,20,20+n);header.set(raw,20);d.setUint32(20+n,binLength,true);d.setUint32(24+n,0x004e4942,true);
const file=new Blob([header,positions,...images]),hash=createHash('sha256'),world=new World(),policy=new ResourcePolicy({bytes:0,optionalLODBytes:0},4);
const renderer={resourcePolicy:policy,createMesh:g=>{hash.update(new Uint8Array(g.vertices.buffer,g.vertices.byteOffset,g.vertices.byteLength));hash.update(new Uint8Array(g.indices.buffer,g.indices.byteOffset,g.indices.byteLength));return g;},createMaterial:o=>o,loadKTX2:async bytes=>{hash.update(bytes);return {};}};
globalThis.Worker=BrowserWorkerAdapter;
const model=await loadGLB({world,renderer,createActant:n=>world.createActant(n)},file,{autoLOD:false});
const report=model.importPerformance;model.destroy();
console.log(JSON.stringify({fileBytes:file.size,vertices:count,elapsedMs:report.elapsedMs,inputPeak:report.input.peakInputReserved,decodedPeak:report.input.peakDecodedReserved,geometryCopiedBytes:report.geometryPreparation.copiedBytes,geometryRangeReadBytes:report.geometryPreparation.rangeReadBytes??0,mode:report.input.mode??'full',sourcePending:policy.pendingImportBytes,decodedPending:policy.pendingDecodedBytes,sha256:hash.digest('hex')}));
