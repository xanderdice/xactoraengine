// Compare a naive full scene save of a changed viewport with the metadata-only
// path, using real World/codec, HTTP, service queue and atomic disk writes.
// This is not a cross-version benchmark: 0.9.77 had no viewport persistence.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { World } from '../src/core/world.js';
import { serializeScene } from '../src/core/scene.js';
import { ProjectSession } from '../editor/projects.js';
import { EditorProjects, editorRequest } from '../tools/editor-projects.js';
const base=await mkdtemp(join(tmpdir(),'xe-viewport-')),service=new EditorProjects(base),server=createServer((req,res)=>editorRequest(req,res,service));
server.listen(0,'127.0.0.1');await once(server,'listening');
const url=`http://127.0.0.1:${server.address().port}`,nativeFetch=globalThis.fetch;
let bytes=0;
globalThis.fetch=(path,options)=>{bytes=Buffer.byteLength(options.body);return nativeFetch(url+path,{...options,headers:{...options.headers,Origin:url}});};
const percentile=(a,q)=>[...a].sort((x,y)=>x-y)[Math.ceil(a.length*q)-1];
try{
    for(const count of [100,1000,5000,10000]){
        const world=new World(),root=world.createEntity('Main');
        for(let i=1;i<count;i++)root.addChild(world.createEntity('Actant '+i));
        const document=serializeScene(root,{format:'entities'}),project=await service.run('create',{base,name:'Scene '+count,document}),client=new ProjectSession();client.adopt(project);
        const results=[[],[]],payloads=[[],[]];
        for(let i=0;i<13;i++)for(const kind of i%2?[1,0]:[0,1]){
            const pose={position:[i,2,3],rotation:[.25,-1,0]},start=performance.now();
            if(kind===0)await client.save(JSON.stringify(serializeScene(root,{format:'entities'})),{serialized:true,editorViewport:pose});
            else await client.save(undefined,{editorViewport:pose});
            if(i>=3){results[kind].push(performance.now()-start);payloads[kind].push(bytes);}
            const actual=JSON.parse(await readFile(join(project.path,'scenes','Main.json'),'utf8'));
            assert.deepEqual(actual,{...document,assets:[],editorViewport:pose});
        }
        const summary=i=>({p50Ms:percentile(results[i],.5),p95Ms:percentile(results[i],.95),medianRequestBytes:percentile(payloads[i],.5)});
        console.log(JSON.stringify({count,samples:10,fullSave:summary(0),viewportOnly:summary(1)}));
    }
}finally{globalThis.fetch=nativeFetch;await new Promise(r=>server.close(r));await rm(base,{recursive:true,force:true});}
