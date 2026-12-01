import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {EditorProjects} from '../tools/editor-projects.js';
import {World} from '../src/core/world.js';
import {serializeScene} from '../src/core/scene.js';
const dir=await mkdtemp(join(tmpdir(),'xe99-report-'));
try{
 const service=new EditorProjects(dir),world=new World(),document=serializeScene(world.createActant('Main'),{format:'entities'});
 for(const count of [100,1000,10000]){
  const project=await service.run('create',{base:dir,name:`P${count}`,document}),assets={};
  for(let i=0;i<count;i++){const id='asset-'+randomUUID(),name=`${i}.txt`;assets[id]=name;await writeFile(join(project.path,'assets',name),'test');}
  const manifestPath=join(project.path,project.info.file),manifest={version:1,name:`P${count}`,coordinates:'LH-Y-up-Z-forward',startScene:'Main.json',assets};await writeFile(manifestPath,JSON.stringify(manifest));
  const ids=[Object.keys(assets)[0]];
  const sample=async()=>{const t=performance.now(),result=await service.run('assetReferences',{project:project.path,ids}),ms=performance.now()-t;assert.equal(result.registered,count);assert.equal(result.unreferencedCount,count);assert.equal(result.unreferenced.length,Math.min(100,count));assert.equal(result.referenceCount,0);return ms;};
  for(let i=0;i<3;i++)await sample();const results=[];for(let i=0;i<12;i++)results.push(await sample());results.sort((a,b)=>a-b);const percentile=q=>results[Math.ceil(results.length*q)-1];console.log(JSON.stringify({count,samples:results.length,p50:percentile(.5),p95:percentile(.95),p99:percentile(.99)}));
 }
}finally{await rm(dir,{recursive:true,force:true});}
