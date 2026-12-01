// node tests/editor-scene-open-benchmark.mjs /path/to/extracted/0.9.105
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {EditorProjects} from '../tools/editor-projects.js';
import {World} from '../src/core/world.js';
import {serializeScene} from '../src/core/scene.js';
if(!process.argv[2])throw Error('Pass the extracted baseline repository path');
const {EditorProjects:Baseline}=await import(pathToFileURL(resolve(process.argv[2],'tools/editor-projects.js')).href);
const base=await mkdtemp(join(tmpdir(),'xe-scene-open-'));
try{
    const services=[new Baseline(base),new EditorProjects(base)];
    for(const count of [100,1000,10000]){
        const world=new World(),root=world.createActant('Main');
        for(let i=1;i<count;i++)root.addChild(world.createActant(`Actant ${i}`));
        const document=serializeScene(root,{format:'entities'}),p=await services[0].run('create',{base,name:`P${count}`,document});
        const material=await services[0].run('assetCreate',{project:p.path,kind:'material',name:'Shared'});
        for(const actant of Object.values(document.entities))actant.components.render={mesh:'box',material:material.id};
        await services[0].run('sceneSave',{project:p.path,name:'Main.json',document,summaryOnly:true});
        const scene=join(p.path,'scenes','Main.json'),bytes=await readFile(scene),expected=JSON.parse(bytes),samples=[[],[]];
        await services[1].run('open',{path:p.path});
        for(let i=0;i<28;i++)for(const version of i%2?[1,0]:[0,1]){
            const start=performance.now(),result=await services[version].run('sceneOpen',{project:p.path,name:'Main.json'}),ms=performance.now()-start;
            assert.deepEqual(result.document,expected);assert.equal(result.scenes[0].count,count);assert.deepEqual(await readFile(scene),bytes);
            if(i>=8)samples[version].push(ms);
        }
        const report=values=>{values.sort((a,b)=>a-b);const at=q=>values[Math.ceil(values.length*q)-1];return {p50:at(.5),p95:at(.95),p99:at(.99)};};
        console.log(JSON.stringify({count,sceneBytes:bytes.length,samples:20,before:report(samples[0]),after:report(samples[1])}));
    }
}finally{await rm(base,{recursive:true,force:true});}
