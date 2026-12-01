// Compare two actual EditorProjects implementations on identical project files.
// node tests/editor-registry-benchmark.mjs /path/to/extracted/0.9.104
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {EditorProjects} from '../tools/editor-projects.js';
import {World} from '../src/core/world.js';
import {serializeScene} from '../src/core/scene.js';
if(!process.argv[2])throw Error('Pass the extracted 0.9.104 repository path');
const {EditorProjects:Baseline}=await import(pathToFileURL(resolve(process.argv[2],'tools/editor-projects.js')).href);
const base=await mkdtemp(join(tmpdir(),'xe-registry-'));
try{
    const services=[new Baseline(base),new EditorProjects(base)],world=new World(),document=serializeScene(world.createActant('Main'),{format:'entities'});
    for(const count of [100,1000,10000]){
        const p=await services[0].run('create',{base,name:`P${count}`,document}),assets={};
        for(let i=0;i<count;i++){
            const id=`asset-00000000-0000-4000-8000-${i.toString(16).padStart(12,'0')}`,name=`${i}.txt`;
            assets[id]=name;await writeFile(join(p.path,'assets',name),'asset');
        }
        const manifest=join(p.path,p.info.file),scene=join(p.path,'scenes','Main.json');
        await writeFile(manifest,JSON.stringify({...JSON.parse(await readFile(manifest)),assets}));
        const manifestBytes=await readFile(manifest),sceneBytes=await readFile(scene),id=Object.keys(assets)[0];
        await services[1].run('open',{path:p.path});
        for(const op of ['assetRead','sceneSave']){
            const data=op==='assetRead'?{project:p.path,id,binary:true}:{project:p.path,name:'Main.json',document,summaryOnly:true},samples=[[],[]];
            for(let i=0;i<28;i++)for(const version of i%2?[1,0]:[0,1]){
                const start=performance.now(),result=await services[version].run(op,data),ms=performance.now()-start;
                if(op==='assetRead'){assert.equal(result.path,'0.txt');assert.equal(result.bytes.toString(),'asset');}
                else{assert.equal(result.count,1);assert.deepEqual(await readFile(scene),sceneBytes);}
                assert.deepEqual(await readFile(manifest),manifestBytes);
                if(i>=8)samples[version].push(ms);
            }
            const report=values=>{values.sort((a,b)=>a-b);const at=q=>values[Math.ceil(values.length*q)-1];return {p50:at(.5),p95:at(.95),p99:at(.99)};};
            console.log(JSON.stringify({count,op,samples:20,before:report(samples[0]),after:report(samples[1])}));
        }
    }
}finally{await rm(base,{recursive:true,force:true});}
