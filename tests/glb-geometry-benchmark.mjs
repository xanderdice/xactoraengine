// Compare the actual primitiveGeometry implementations, excluding GPU, LOD and file I/O.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const load=root=>import(pathToFileURL(resolve(root,'src/assets/glb.js')));
const [base,next]=await Promise.all([load(process.argv[2]??'.'),load(process.argv[3]??process.argv[2]??'.')]);
const fixture=base.parseGLB(readFileSync(new URL('../editor/audits/assets/lod-sample.glb',import.meta.url)));
function synthetic(count){
    const data=new Float32Array(count*8);
    for(let i=0;i<count;i++){
        data.set([Math.sin(i)*10,i%13,Math.cos(i)*5,0,1,0,(i%17)/17,(i%23)/23],i*8);
    }
    const bin=new Uint8Array(data.buffer),json={buffers:[{byteLength:bin.length}],bufferViews:[{buffer:0,byteLength:bin.length,byteStride:32}],accessors:[{bufferView:0,componentType:5126,type:'VEC3',count},{bufferView:0,byteOffset:12,componentType:5126,type:'VEC3',count},{bufferView:0,byteOffset:24,componentType:5126,type:'VEC2',count}]};
    return [{json,bin},{attributes:{POSITION:0,NORMAL:1,TEXCOORD_0:2}}];
}
// Dense attributes, unlike the interleaved fixture, can borrow their source.
function dense(count){
    const [asset,p]=synthetic(count),src=new Float32Array(asset.bin.buffer),data=new Float32Array(src.length);
    for(let i=0;i<count;i++){
        data.set(src.subarray(i*8,i*8+3),i*3);
        data.set(src.subarray(i*8+3,i*8+6),count*3+i*3);
        data.set(src.subarray(i*8+6,i*8+8),count*6+i*2);
    }
    asset.bin=new Uint8Array(data.buffer);
    asset.json.bufferViews=[{buffer:0,byteOffset:0,byteLength:count*12},{buffer:0,byteOffset:count*12,byteLength:count*12},{buffer:0,byteOffset:count*24,byteLength:count*8}];
    asset.json.accessors=asset.json.accessors.map((a,i)=>({...a,bufferView:i,byteOffset:0}));
    return [asset,p];
}
function summary(values){values.sort((a,b)=>a-b);return {p50:values[Math.floor(values.length*.5)],p95:values[Math.ceil(values.length*.95)-1]};}
for(const [name,[asset,p]] of [['lod-sample',[fixture,fixture.json.meshes[0].primitives[0]]],...([3000,60000,300000].map(n=>[`${n} vertices`,synthetic(n)])),['300000 vertices, dense Float32',dense(300000)],['300000 vertices, generated normals',(()=>{const [asset,p]=synthetic(300000);delete p.attributes.NORMAL;return [asset,p];})()]]){
    const functions=[base.primitiveGeometry,next.primitiveGeometry],expected=functions[0](asset,p),actual=functions[1](asset,p);assert.deepEqual(actual,expected);
    const allocations=functions.map(fn=>{let bytes=0;assert.deepEqual(fn({...asset,work:{reserveDecoded:n=>bytes+=n}},p),expected);return bytes;});
    const times=[[],[]];
    for(let i=0;i<24;i++)for(const j of [i%2,1-i%2]){const t=performance.now();const result=functions[j](asset,p);if(i>=4)times[j].push(performance.now()-t);assert.equal(result.radius,expected.radius);}
    console.log(JSON.stringify({name,vertices:expected.vertices.length/8,base:{...summary(times[0]),decodedAllocationBytes:allocations[0]},next:{...summary(times[1]),decodedAllocationBytes:allocations[1]}}));
}
