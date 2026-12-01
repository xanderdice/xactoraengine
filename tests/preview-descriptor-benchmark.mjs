import fs from 'node:fs';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {syncBuiltinESMExports} from 'node:module';
import assert from 'node:assert/strict';
const [base,candidate]=process.argv.slice(2).map(x=>resolve(x));
const load=(root,path)=>import(pathToFileURL(join(root,path)).href);
const {EditorProjects}=await load(base,'tools/editor-projects.js');
const {World}=await load(base,'src/core/world.js');
const {serializeScene}=await load(base,'src/core/scene.js');
const root=await mkdtemp(join(tmpdir(),'xe-descriptor-'));
const original=fs.promises.readFile;
try{
 const service=new EditorProjects(root),world=new World(),actant=world.createActant('Main');
 const p=await service.run('create',{base:root,name:'Bench',document:{...serializeScene(actant,{format:'entities'}),assets:[]}});
 const run=(op,data)=>service.run(op,{project:p.path,...data});
 const glb=await readFile(join(base,'editor/audits/assets/animated-robot.glb'));
 for(let i=0;i<12;i++)await run('assetImport',{name:`Robot${i}.glb`,base64:glb.toString('base64')});
 const items=await Promise.all(Array.from({length:12},(_,i)=>run('assets',{folder:`Robot${i}`})));
 const meshes=items.flat().filter(x=>/\.mesh\.json$/i.test(x.id)).map(x=>x.assetId),clips=items.flat().filter(x=>/\.animation\.json$/i.test(x.id)).map(x=>x.assetId),material=items[0].find(x=>x.id.endsWith('.mat')).assetId;
 const services=[service];if(candidate){const {EditorProjects:Candidate}=await load(candidate,'tools/editor-projects.js');const s=new Candidate(root);await s.run('open',{path:p.path});services.push(s);}
 let reads=0;fs.promises.readFile=(file,...args)=>{if(/\.mesh\.json$/i.test(String(file)))reads++;return original(file,...args);};syncBuiltinESMExports();
 for(const [op,data] of [['previewRead',{id:meshes[0]}],['materialPreviewDependents',{id:material,candidates:[...meshes,...clips,material]}]]){
  const stats=services.map(()=>[]),results=[];for(let i=0;i<25;i++)for(const j of services.keys()){
    reads=0;const start=performance.now();const result=await services[j].run(op,{project:p.path,...data});const ms=performance.now()-start;if(i>=5)stats[j].push({ms,reads});if(i===0)results[j]=result;
  }
  if(services.length===2)assert.deepEqual(results[1],results[0]);
  const summarise=a=>({p50:a.map(x=>x.ms).sort((a,b)=>a-b)[9],p95:a.map(x=>x.ms).sort((a,b)=>a-b)[18],reads:[...new Set(a.map(x=>x.reads))]});
  console.log(JSON.stringify({op,meshes:meshes.length,clips:clips.length,stats:stats.map(summarise)}));
 }
}finally{fs.promises.readFile=original;syncBuiltinESMExports();await rm(root,{recursive:true,force:true});}
