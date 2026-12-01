// Compare N single moves in the actual previous service with one current batch.
// XE_BASELINE_ROOT=<extracted 0.9.97> node tests/editor-asset-move-benchmark.mjs
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { EditorProjects } from '../tools/editor-projects.js';
import { World } from '../src/core/world.js';
import { serializeScene } from '../src/core/scene.js';
const baseline=process.env.XE_BASELINE_ROOT;
if(!baseline)throw Error('Set XE_BASELINE_ROOT to the extracted baseline');
const {EditorProjects:Baseline}=await import(pathToFileURL(resolve(baseline,'tools/editor-projects.js')));
const tmp=await mkdtemp(join(tmpdir(),'xe-asset-moves-'));
const percentile=(times,p)=>[...times].sort((a,b)=>a-b)[Math.ceil(times.length*p)-1];
try{
    for(const count of [10,100]){
        const names=Array.from({length:count},(_,i)=>`Asset-${i}.txt`),ids=names.map(()=>`asset-${randomUUID()}`);
        const fixtures=[];
        for(const [i,Service] of [Baseline,EditorProjects].entries()){
            const base=join(tmp,`${count}-${i}`),service=new Service(base),world=new World();
            const project=await service.run('create',{base,name:'Benchmark',document:{...serializeScene(world.createActant('Main'),{format:'entities'}),assets:[]}});
            const assets=join(project.path,'assets'),manifest=join(project.path,project.info.file);
            await mkdir(join(assets,'A'));await mkdir(join(assets,'B'));
            for(const name of names)await writeFile(join(assets,'A',name),name);
            const document=JSON.parse(await readFile(manifest,'utf8'));document.assets=Object.fromEntries(ids.map((id,k)=>[id,`A/${names[k]}`]));await writeFile(manifest,JSON.stringify(document));
            const save=service.saveRegistry.bind(service),f={service,project:project.path,manifest,assets,writes:0,times:[]};
            service.saveRegistry=(...args)=>{f.writes++;return save(...args);};fixtures.push(f);
        }
        for(let sample=0;sample<15;sample++)for(const i of sample%2?[1,0]:[0,1]){
            const f=fixtures[i],folder=sample%2?'A':'B',source=sample%2?'B':'A',before=f.writes,start=performance.now();
            if(i===0){for(let k=0;k<count;k++)await f.service.run('assetMove',{project:f.project,id:ids[k],folder,name:names[k]});}
            else await f.service.run('assetMove',{project:f.project,ids,folder});
            const elapsed=performance.now()-start;
            assert.equal(f.writes-before,i===0?count:1);assert.equal((await readdir(join(f.assets,source))).length,0);
            assert.deepEqual(JSON.parse(await readFile(f.manifest,'utf8')).assets,Object.fromEntries(ids.map((id,k)=>[id,`${folder}/${names[k]}`])));
            for(const name of names)assert.equal(await readFile(join(f.assets,folder,name),'utf8'),name);
            if(sample>=3)f.times.push(elapsed);
        }
        const stats=f=>({p50:percentile(f.times,.5),p95:percentile(f.times,.95),writes:f.writes/15});
        console.log(JSON.stringify({count,samples:12,baseline:stats(fixtures[0]),batch:stats(fixtures[1])}));
    }
}finally{await rm(tmp,{recursive:true,force:true});}
