import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {Worker as NodeWorker} from 'node:worker_threads';
import {BrowserWorkerAdapter} from './helpers/browser-worker.js';
import {makeWorkerScene} from '../editor/public/audits/worker-scene-fixture.js';
import * as source from '../src/index.js';
import * as previousAPI from '../src/engine.js';

import {openProjectGame} from '../src/assets/project-game.js';
import {buildFingerprint} from '../tools/build-fingerprint.js';

const root=fileURLToPath(new URL('../',import.meta.url));
test('editor uses the compiled public namespace and no source imports',async()=>{
 const {engineAPI}=await import('../editor/public/engine-api.js');
 assert.equal(engineAPI.openProjectGame.name,openProjectGame.name);
 for(const name of Object.keys(previousAPI))assert.equal(typeof engineAPI[name],typeof previousAPI[name],name);
 const links=[];
 async function productionFiles(dir,prefix=''){
  const files=[];
  for(const entry of await readdir(dir,{withFileTypes:true})){
   if(entry.name==='audits'||entry.name==='play.js')continue;
   const name=prefix+entry.name;
   if(entry.isDirectory())files.push(...await productionFiles(join(dir,entry.name),name+'/'));
   else if(name.endsWith('.js'))files.push(name);
  }
  return files;
 }
 for(const file of await productionFiles(join(root,'editor','public'))){
  const code=await readFile(join(root,'editor','public',file),'utf8');
  assert.doesNotMatch(code,/\._workerScene\b/,file);
  for(const m of code.matchAll(/(?:from\s*|import\s*(?:\(\s*)?)["'](\.\.\/\.\.\/src\/[^"']+)["']/g))links.push([file,m[1]]);
 }
 assert.deepEqual(links,[]);
 assert.match(await readFile(join(root,'editor/public/engine-api.js'),'utf8'),/build\/xactora-engine\.min\.js/);
 const standalone=await readFile(join(root,'editor/public/play.js'),'utf8');
 assert.match(standalone,/import \{openProjectGame\} from '\.\.\/\.\.\/build\/xactora-engine\.min\.js'/);
 assert.doesNotMatch(standalone,/from ['"]\.\//);
});
const workerURL=(url,id)=>{const u=new URL(url);u.searchParams.set('xeModule',id);return u;};
test('native build: one engine, one HTML, original API and real thread transports', {timeout:60000}, async()=>{
 const dir=await mkdtemp(join(tmpdir(),'xactora-build-'));
 try{
  const result=spawnSync(process.execPath,['--experimental-vm-modules','tools/build.js',dir],{cwd:root,encoding:'utf8',timeout:20000});assert.equal(result.status,0,result.stderr);
  assert.deepEqual((await readdir(dir)).sort(),['editor.html','xactora-engine.min.js']);
  const html=await readFile(join(dir,'editor.html'),'utf8');assert.ok(html.includes("const __xeEngine=await import('./xactora-engine.min.js')"));assert.ok(!html.includes('__xeEngine('));assert.ok(!html.includes('__xeGet("src/'));assert.equal((html.match(/<script\b/g)??[]).length,1);assert.ok(!/<script[^>]+src=|<link[^>]+rel="stylesheet"/.test(html));assert.ok(html.includes('data:image/webp;base64,'));
  // A direct file:// open must show the instructions without importing anything.
  const script=html.match(/<script type="module">([\s\S]*?)<\/script>/)[1],elements=[];
  const document={createElement(tag){const element={tag,append(...children){this.children=children;},showModal(){this.open=true;},addEventListener(){}};elements.push(element);return element;},body:{append(){}}};
  const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
  await new AsyncFunction('location','document',script)({protocol:'file:'},document);
  assert.equal(elements[0].tag,'dialog');assert.equal(elements[0].open,true);assert.match(elements[2].textContent,/START\.bat/);
  const bundled=await readFile(join(dir,'xactora-engine.min.js'),'utf8');
  assert.ok(bundled.startsWith(`// Xactora Engine — generated; do not edit.\n// Xactora source SHA256: ${buildFingerprint(root)}\n`));
  for(const id of ['src/assets/gltf-material.js','src/assets/texture-pages.js'])assert.ok(!bundled.includes(JSON.stringify(id)+':()=>{'),id);
  await writeFile(join(dir,'package.json'),'{"type":"module"}');
  const url=pathToFileURL(join(dir,'xactora-engine.min.js')),api=await import(url.href);
  assert.deepEqual(Object.keys(api).filter(k=>k!=='__xactoraModule'),Object.keys(source));
  for(const k of Object.keys(source))assert.equal(typeof api[k],typeof source[k],k);
  assert.equal(api.Engine,api.xactoraengine);assert.equal(api.openProjectGame,api.__xactoraModule('src/assets/project-game.js').openProjectGame);assert.equal(api.__xactoraModule('src/core/world.js').Actant,api.Actant);
  const positions=new Float32Array([0,0,0,1,0,0,0,1,0]),indices=new Uint16Array([0,1,2]);
  const previous=globalThis.Worker;globalThis.Worker=BrowserWorkerAdapter;
  try{
   const cooked=await api.cookTriangleMeshAsync(positions,indices);assert.deepEqual(cooked.vertices,source.cookTriangleMesh(positions,indices).vertices);
   const {LODJobs}=api.__xactoraModule('src/assets/lod-jobs.js'),lod=new LODJobs();try{const levels=await lod.generate(api.sphereGeometry(32,24));assert.ok(levels.length>0);}finally{lod.close();}
   const {VisualChunkJobs}=api.__xactoraModule('src/streaming/chunk-jobs.js');
   for(const [id,exportName,input,verify] of [
    ['src/assets/glb.js','prepareAssetTask',()=>{const scratch=new Uint8Array(64);new Float32Array(scratch.buffer).set([1,2,3,0,1,0,.5,-.5]);return {kind:'packVertices',scratch,stride:20,count:1};},p=>assert.equal(new DataView(p.buffer).getFloat32(0,true),1)],
    ['src/streaming/static-partition.js','prepareStaticPartition',()=>({geometry:api.boxGeometry(),options:{}}),p=>assert.ok(p.geometry.indices.length)],
    ['src/gpu/textures.js','prepareTexture',()=>({width:2,height:2,data:new Uint8Array(16).fill(255),options:{},compact:false}),p=>assert.ok(p.source.levels.length)]]){
    const jobs=new VisualChunkJobs({module:workerURL(url,id),exportName,resolve:x=>x,workers:1,maxBytes:1048576});try{verify((await jobs.submit(0,0,{chunkSize:1,input:input()})).payload);}finally{jobs.close();}
   }
   // The real contact entry initializes its shared admission lane.
   const lane=new BrowserWorkerAdapter(workerURL(url,'src/physics/contact-worker.js')),control=new Int32Array(new SharedArrayBuffer(4));
   try{lane.postMessage({kind:'init',control});const end=Date.now()+3000;while(!Atomics.load(control,0)&&Date.now()<end)await new Promise(r=>setTimeout(r,10));assert.equal(Atomics.load(control,0),1);}finally{lane.terminate();}
  }finally{if(previous===undefined)delete globalThis.Worker;else globalThis.Worker=previous;}
  // Simulation entry uses addEventListener rather than onmessage. Bridge the
  // actual browser entry through Node's real Worker transport, not a mock endpoint.
  const bridge=`const {parentPort,workerData}=require('node:worker_threads');globalThis.self={postMessage:(m,t)=>parentPort.postMessage(m,t),addEventListener:(type,fn)=>parentPort.on(type,data=>fn({data}))};import(workerData).catch(e=>{throw e;});`;
  const thread=new NodeWorker(bridge,{eval:true,workerData:workerURL(url,'src/core/simulation-worker-entry.js').href});
  const client=new api.SimulationWorker({addEventListener(type,fn){thread.on(type,type==='message'?data=>fn({data}):fn);},postMessage:(m,t)=>thread.postMessage(m,t),terminate:()=>thread.terminate()});
  try{const scene=makeWorkerScene();const ready=await client.request('init',{scene,startPaused:true,options:{systems:{scripts:false,physics:true,audio:false}}});assert.ok(ready.targets.length>0);const snapshot=await client.snapshot();assert.ok(snapshot.buffer.byteLength>0);await client.close();}finally{client.dispose();await thread.terminate();}
 }finally{await rm(dir,{recursive:true,force:true});}
});
