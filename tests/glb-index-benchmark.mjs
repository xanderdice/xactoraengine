// Internal diagnostic only; run with two extracted trusted engine roots, in either order.
import assert from 'node:assert/strict';import {pathToFileURL} from 'node:url';import {resolve} from 'node:path';
const roots=process.argv.slice(2).map(r=>resolve(r)),modules=await Promise.all(roots.map(r=>import(pathToFileURL(r+'/src/assets/glb.js'))));
for(const [n,count,Type,componentType] of [[60000,2400000,Uint16Array,5123],[530808,2400000,Uint32Array,5125]]){
 const floats=new Float32Array(n*8);for(let i=0;i<n;i++)floats.set([i%100,0,Math.floor(i/100),0,1,0,0,0],i*8);
 const ix=new Type(count);for(let i=0;i<count;i++)ix[i]=i%n;
 const bin=new Uint8Array(floats.byteLength+ix.byteLength);bin.set(new Uint8Array(floats.buffer));bin.set(new Uint8Array(ix.buffer),floats.byteLength);
 const json={buffers:[{byteLength:bin.length}],bufferViews:[{buffer:0,byteLength:floats.byteLength,byteStride:32},{buffer:0,byteOffset:floats.byteLength,byteLength:ix.byteLength}],accessors:[{bufferView:0,componentType:5126,type:'VEC3',count:n},{bufferView:0,byteOffset:12,componentType:5126,type:'VEC3',count:n},{bufferView:0,byteOffset:24,componentType:5126,type:'VEC2',count:n},{bufferView:1,componentType,type:'SCALAR',count}]};
 const p={attributes:{POSITION:0,NORMAL:1,TEXCOORD_0:2},indices:3};let a=[0,0];const expected=modules.map((m,i)=>m.primitiveGeometry({json,bin,work:{reserveDecoded(v){a[i]+=v;}}},p));assert.deepEqual(expected[0],expected[1]);
 const times=[[],[]];for(let i=0;i<20;i++)for(const j of [i%2,1-i%2]){const t=performance.now();const g=modules[j].primitiveGeometry({json,bin},p);if(i>=5)times[j].push(performance.now()-t);assert.equal(g.radius,expected[0].radius);}
 console.log(JSON.stringify({n,count,allocations:a,stats:times.map(v=>{v.sort((a,b)=>a-b);return {p50:v[7],p95:v[14],samples:v.length}})}));
}
