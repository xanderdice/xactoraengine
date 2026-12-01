// Isolated CPU/HTTP body preparation benchmark; no disk, network or GPU timing.
// Run: XE_BASELINE_ROOT=/path/to/0.9.70 node tests/editor-history-benchmark.js
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { World } from '../src/core/world.js';
import { serializeScene } from '../src/core/scene.js';
import { ProjectSession } from '../editor/projects.js';
const baseline=process.env.XE_BASELINE_ROOT;
if(!baseline)throw Error('Set XE_BASELINE_ROOT to the unmodified 0.9.70 source root');
const {ProjectSession:BaselineSession}=await import(pathToFileURL(resolve(baseline,'editor/projects.js')));
const nativeFetch=globalThis.fetch;
const percentile=(values,p)=>[...values].sort((a,b)=>a-b)[Math.ceil(values.length*p)-1];
let body,bytes;
globalThis.fetch=async(path,options)=>{
    body=options.body;
    // Force UTF-8 request body construction, without actually sending it.
    const request=new Request('http://127.0.0.1'+path,options);
    bytes=(await request.arrayBuffer()).byteLength;
    return {ok:true,headers:new Headers({'content-type':'application/json'}),json:async()=>({name:'Main.json'})};
};
try{
    for(const count of [100,1000,5000,10000]){
        const world=new World(),root=world.createActant('Escena');
        for(let i=1;i<count;i++)root.addChild(world.createActant('Áctante '+i));
        const document=serializeScene(root,{format:'entities'}),json=JSON.stringify(document);
        const clients=[new BaselineSession(),new ProjectSession()];
        for(const client of clients)client.adopt({path:'C:\\Projects\\Test',scene:'Main.json',scenes:[]});
        const runs=[[],[]];let expected,bodyBytes;
        for(let i=0;i<24;i++){
            for(const which of i%2?[1,0]:[0,1]){
                const start=performance.now();
                await (which===0?clients[0].save(document,{takeOwnership:true}):clients[1].save(json,{serialized:true}));
                const elapsed=performance.now()-start;
                if(i>=4)runs[which].push(elapsed);
                if(expected===undefined){expected=JSON.parse(body);bodyBytes=bytes;}
                else{assert.deepEqual(JSON.parse(body),expected);assert.equal(bytes,bodyBytes);}
            }
        }
        console.log(JSON.stringify({count,sceneBytes:Buffer.byteLength(json),bodyBytes,samples:20,baseline:{p50:percentile(runs[0],.5),p95:percentile(runs[0],.95)},candidate:{p50:percentile(runs[1],.5),p95:percentile(runs[1],.95)},sceneStringifyPerSave:[1,0]}));
    }
}finally{globalThis.fetch=nativeFetch;}
