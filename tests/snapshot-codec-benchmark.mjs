// Developer-only A/B of actual lossless codec; no change to the operator lab.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const roots=process.argv.slice(2);if(roots.length!==2)throw Error('Two engine roots required');
const modules=await Promise.all(roots.map(root=>import(pathToFileURL(resolve(root,'src/core/snapshot-delta.js')))));
const summary=xs=>{xs.sort((a,b)=>a-b);return {p50:xs[Math.floor(xs.length/2)],p95:xs[Math.ceil(xs.length*.95)-1]};};
for(const fraction of [.01,.25,.75]){
    const base=new Uint32Array(85000),current=base.slice();
    for(let i=0;i<base.length;i++)base[i]=current[i]=i*1234567;
    for(let i=0;i<Math.floor(base.length/32*fraction);i++)current[32*i]^=0x80000000;
    const payload=modules[0].encodeSnapshotDelta(base.buffer,current.buffer),next=modules[1].encodeSnapshotDelta(base.buffer,current.buffer);
    assert.deepEqual(next,payload);assert.ok(payload);
    const rows=modules.map(()=>({encode:[],apply:[]}));
    for(let i=0;i<70;i++)for(const j of [i%2,1-i%2]){
        const m=modules[j],scratch=base.slice().buffer;let start=performance.now();
        const encoded=m.encodeSnapshotDelta(base.buffer,current.buffer);const encode=performance.now()-start;
        start=performance.now();m.applySnapshotDelta(scratch,encoded);const apply=performance.now()-start;
        assert.deepEqual(scratch,current.buffer);
        if(i>=20){rows[j].encode.push(encode);rows[j].apply.push(apply);}
    }
    console.log(JSON.stringify({fraction,bytes:payload.byteLength,results:rows.map(r=>({encode:summary(r.encode),apply:summary(r.apply)}))}));
}
