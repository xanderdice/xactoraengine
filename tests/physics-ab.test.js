import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Worker} from 'node:worker_threads';
import {assertExact,orientPhysicsRows} from '../editor/audits/physics-comparison.js';
const root=new URL('../',import.meta.url),audit=new URL('editor/audits/',root);
const sha=b=>createHash('sha256').update(b).digest('hex');
test('historical A/B reference and candidate module inventory are exact, isolated from production source',async()=>{
    const m=JSON.parse(await readFile(new URL('physics-ab-manifest.json',audit),'utf8'));
    const expected=JSON.parse(await readFile(new URL('package.json',root),'utf8')).version;
    assert.equal(m.reference.version,'0.9.184');assert.equal(m.candidate.version,expected);
    for(const [key,identity] of Object.entries(m)){
        const base=key==='reference'?new URL('reference-physics-09184/',audit):root;
        const rows=[];for(const [name,hash] of Object.entries(identity.files)){assert.ok(name.startsWith('src/'));assert.equal(sha(await readFile(new URL(name,base))),hash,name);rows.push(name+'\0'+hash+'\n');}
        assert.equal(sha(rows.join('')),identity.treeSHA256);assert.equal(identity.agentsSHA256,key==='reference'?'3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e':sha(await readFile(new URL('AGENTS.md',root))));
    }
    const core=[];
    async function inventory(dir){
        for(const entry of await readdir(new URL(dir,root),{withFileTypes:true})){
            const name=dir+entry.name;
            if(entry.isDirectory())await inventory(name+'/');
            else if(entry.isFile())core.push([name,sha(await readFile(new URL(name,root)))]);
        }
    }
    await inventory('src/');core.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
    assert.equal(sha(core.map(([name,hash])=>name+'\0'+hash+'\n').join('')),m.candidate.coreTreeSHA256,'Stale candidate core inventory');
    assert.doesNotThrow(()=>assertExact({a:[1,-0]},{a:[1,-0]}));assert.throws(()=>assertExact([-0],[0]));assert.throws(()=>assertExact([NaN],[NaN]));
});
test('A/B worker rejects a tampered reference before measuring',async()=>{
    const w=new Worker(new URL('./physics-ab-worker-probe.mjs',import.meta.url),{workerData:{corrupt:true}});
    try{const result=await new Promise((resolve,reject)=>{w.once('error',reject);w.once('message',resolve);w.postMessage(['reference','candidate']);});assert.equal(result.passed,false);assert.match(result.error,/module differs/);}finally{await w.terminate();}
});

test('A/B report names the historical reference consistently in reversed execution order',()=>{
    const base={p50:28.825,p95:38.08},candidate={p50:32.625,p95:52.095};
    const parity={scenario:'continuous mixed parity',steps:180,exact:true};
    const forward=[{n:5000,base,candidate,exact:true},parity];
    const reverse=[{n:5000,base:candidate,candidate:base,exact:true},parity];
    assert.deepEqual(orientPhysicsRows(forward,true),orientPhysicsRows(reverse,false));
    assert.equal(forward[0].base,base);assert.equal(reverse[0].candidate,candidate);
    assert.deepEqual(reverse[1],parity);
});
