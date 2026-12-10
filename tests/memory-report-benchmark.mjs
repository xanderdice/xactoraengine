// Internal CPU diagnostic, two extracted trusted roots; synthetic handle ledger, no GPU.
import {pathToFileURL} from 'node:url';
import {resolve,sep} from 'node:path';
import assert from 'node:assert/strict';
const roots=process.argv.slice(2);if(roots.length!==2)throw Error('Two engine roots required');
const modules=await Promise.all(roots.map(root=>import(new URL('src/gpu/textures.js',pathToFileURL(resolve(root)+sep)))));
for(const count of [3,256]){
    const fixtures=modules.map(({TextureManager,textureFormat})=>{
        const tm=new TextureManager({features:new Set(),limits:{maxTextureDimension2D:8192}},{});
        for(let i=0;i<count;i++){
            const levels=Array.from({length:13},(_,j)=>({width:4096>>j,height:4096>>j}));
            tm.handles.add({baseMip:i%3,bytes:1048576,source:{format:textureFormat(37),levels,encoded:{bytes:new Uint8Array(32)}}});
        }
        return tm;
    });
    const keys=Object.keys(fixtures[1].report(false)).filter(k=>Object.hasOwn(fixtures[0].report(false),k));
    // In older versions report(false) returns the full report; compare shared memory fields.
    const memoryKeys=['residentBytes','sourceBytes','encodedSourceBytes','diskSources','diskSourceBytes','diskReadBytes','diskReadCalls','diskPendingBytes','diskPeakPendingBytes','compactLevels'];
    assert.ok(memoryKeys.every(k=>keys.includes(k)));
    for(const k of memoryKeys)assert.equal(fixtures[0].report(false)[k],fixtures[1].report(false)[k],k);
    const samples=[[],[]];const repeats=count===3?1000:50;
    for(let i=0;i<100;i++)for(const j of [i%2,1-i%2]){
        const tm=fixtures[j],start=performance.now();
        for(let k=0;k<repeats;k++)tm.report(false);
        if(i>=30)samples[j].push((performance.now()-start)/repeats);
    }
    console.log(JSON.stringify({count,results:samples.map((a,i)=>{a.sort((x,y)=>x-y);return {root:roots[i],p50:a[35],p95:a[66],samples:a.length};})}));
}
