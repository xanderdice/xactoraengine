// Real World and instance packing; GPU queue records ranges, no GPU execution.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const modules=await Promise.all(process.argv.slice(2).map(async root=>{
    const load=path=>import(pathToFileURL(resolve(root,path)));
    return {Renderer:(await load('src/renderer/renderer.js')).Renderer,World:(await load('src/core/world.js')).World};
}));
assert.equal(modules.length,2,'Pass baseline and candidate roots');
function fixture({Renderer,World},n,step){
    const world=new World(),batches=new Map(),entities=[],writes=[];
    const r={batches,device:{queue:{writeBuffer(buffer,offset,data,start,count){writes.push([buffer,offset,start,count]);}}},stats:{},casterRevision:0,occluderRevision:0,shadows:{cache:true,coarseCulling:true}};
    for(let group=0;group<4;group++){
        const wind=group===1,mesh={radius:1,boundsCenter:[.1,.2,.3]},material={alphaMode:group===2?'mask':'opaque'},items=[];
        for(let i=group;i<n;i+=4){
            const e=world.createEntity();e.transform.setPosition(i%100,i%7,i%13).setScale(1,2,3);entities.push(e);
            items.push(e.addComponent('render',{mesh,material,occluder:i%5===0,color:i%3===0?[.2,.4,.6,1]:undefined}));
            if(wind)e.addComponent('wind',{maxDisplacement:.4,windLOD:80});
        }
        batches.set(group,{items,mesh,material,wind,castShadows:group!==3,capacity:items.length,versions:new Float64Array(items.length).fill(-1),data:new Float32Array(items.length*28),instances:group});
    }
    const update=()=>Renderer.prototype.updateInstances.call(r);
    update();writes.length=0;
    return {r,writes,prepare(frame){writes.length=0;if(step)for(let i=0;i<entities.length;i+=step)entities[i].transform.setPosition(i%100,frame+1,i%13);},update};
}
function stats(a){a.sort((x,y)=>x-y);return {p50:a[Math.floor(a.length/2)],p95:a[Math.ceil(a.length*.95)-1]};}
for(const n of [100,1000,10000])for(const step of [0,10,1]){
    const f=modules.map(m=>fixture(m,n,step)),times=[[],[]];
    for(let i=0;i<100;i++){
        for(const j of [i%2,1-i%2]){f[j].prepare(i);const t=performance.now();f[j].update();if(i>=20)times[j].push(performance.now()-t);}
        assert.deepEqual(f[0].writes,f[1].writes);assert.deepEqual(f[0].r.stats,f[1].r.stats);
        assert.equal(f[0].r.casterRevision,f[1].r.casterRevision);assert.equal(f[0].r.occluderRevision,f[1].r.occluderRevision);
        assert.equal(f[0].r.shadowTransformRevision,f[1].r.shadowTransformRevision);assert.deepEqual(f[0].r.shadowTransformBounds,f[1].r.shadowTransformBounds);
        for(const [key,b] of f[0].r.batches){const other=f[1].r.batches.get(key);assert.deepEqual(b.data,other.data);assert.deepEqual(b.versions,other.versions);assert.deepEqual(b.windBounds,other.windBounds);}
    }
    console.log(JSON.stringify({n,step,bytes:f[0].r.stats.instanceUploadBytes,writes:f[0].writes.length,base:stats(times[0]),candidate:stats(times[1])}));
}
