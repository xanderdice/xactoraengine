// Actual repository GLB fixtures, logical reservations, real Node worker, GPU double.
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {BrowserWorkerAdapter} from './helpers/browser-worker.js';
const root=resolve(process.argv[2]??fileURLToPath(new URL('..',import.meta.url)));
const load=name=>import(pathToFileURL(resolve(root,name)));
const {loadGLB}=await load('src/assets/glb.js'),{getGLBSimulationDefinition}=await load('src/assets/glb-instance-nodes.js');
const {World}=await load('src/core/world.js'),{ResourcePolicy}=await load('src/gpu/resource-policy.js');
const typed=(_,v)=>ArrayBuffer.isView(v)?Array.from(v):v;
globalThis.Worker=BrowserWorkerAdapter;
for(const name of ['animated-robot','morph-robot']){
 const bytes=await readFile(resolve(root,`editor/audits/assets/${name}.glb`));
 const world=new World(),policy=new ResourcePolicy({bytes:0,optionalLODBytes:0},4),hash=createHash('sha256');
 const renderer={resourcePolicy:policy,createMaterial:o=>o,skinning:{createAsset(g,j,w,s,m){hash.update(JSON.stringify({g,j,w,m},typed));return {s};},createMesh:(a,actor,state)=>({skinAsset:a,skinActor:actor,morphState:state}),releaseMesh(){},releaseAsset(){}}};
 const model=await loadGLB({world,renderer,createActant:n=>world.createActant(n)},new Blob([bytes]),{autoLOD:false,strict:true});
 hash.update(JSON.stringify(getGLBSimulationDefinition(model,{morph:true}),typed));
 const report=model.importPerformance;model.destroy();
 console.log(JSON.stringify({name,fileBytes:bytes.byteLength,inputPeak:report.input.peakInputReserved,decodedPeak:report.input.peakDecodedReserved,geometryCopiedBytes:report.geometryPreparation.copiedBytes,geometryRangeReadBytes:report.geometryPreparation.rangeReadBytes??0,mode:report.input.mode??'full',sourcePending:policy.pendingImportBytes,decodedPending:policy.pendingDecodedBytes,elapsedMs:report.elapsedMs,sha256:hash.digest('hex')}));
}
