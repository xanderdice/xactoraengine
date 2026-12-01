import test from 'node:test';import assert from 'node:assert/strict';
import { sphereGeometry,boxGeometry } from '../src/renderer/geometry.js';
import { generateLODs } from '../src/assets/simplify.js';
import { validateLOD, selectLOD, lodLayout } from '../src/renderer/lod.js';
import { summarizeGeometry } from '../src/renderer/visibility-metrics.js';
import { parseGLB,primitiveGeometry,nodeMatrix,loadGLB } from '../src/assets/glb.js';
import { World } from '../src/core/world.js';
test('automatic LOD levels decrease triangles with valid indices and unchanged enclosing bound',()=>{const g=sphereGeometry(),ls=generateLODs(g);assert.equal(ls.length,2);let prev=g.indices.length;for(const l of ls){assert.ok(l.indices.length<prev);assert.ok(l.indices.every(i=>i<l.vertices.length/8));assert.equal(l.radius,g.radius);prev=l.indices.length;}assert.deepEqual(generateLODs(boxGeometry()),[]);});
test('manual LOD validation and conservative selection',()=>{const a={indexCount:300,radius:1},b={indexCount:150,radius:1},c={indexCount:30,radius:1};validateLOD(a,[b,c],[100,20]);assert.throws(()=>validateLOD(a,[c,b],[100,20]));assert.throws(()=>validateLOD(a,[b,c],[20,100]));assert.equal(selectLOD(100,[100,20]),0);assert.equal(selectLOD(99,[100,20]),1);assert.equal(selectLOD(19,[100,20]),2);assert.equal(selectLOD(1,[100,20],true),0);assert.deepEqual(lodLayout(129,3,256),{stride:768,words:192,bytes:2304});});
test('LOD counts change submitted geometry, not visibility',()=>{const g=summarizeGeometry([{count:10,indexCount:300,vertexCount:100,levels:[{indexCount:300,vertexCount:100},{indexCount:30,vertexCount:10}]}],[5,7],true,[[2,3]]);assert.equal(g.visibleInstances,5);assert.equal(g.frustumRejected,3);assert.equal(g.occlusionRejected,2);assert.equal(g.submittedTriangles,230);assert.equal(g.lodTrianglesSaved,270);assert.equal(g.submittedVertices,230);assert.deepEqual(g.lodInstances,[2,3,0,0]);});
function fixture(alphaMode){const pos=new Float32Array([0,0,0,1,0,0,0,1,0]),j={asset:{version:'2.0'},buffers:[{byteLength:pos.byteLength}],bufferViews:[{buffer:0,byteLength:pos.byteLength}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'}],meshes:[{primitives:[{attributes:{POSITION:0}}]}],nodes:[{mesh:0,translation:[1,2,3]},{mesh:0}],scenes:[{nodes:[0,1]}],scene:0};if(alphaMode){j.materials=[{alphaMode,alphaCutoff:.25}];j.meshes[0].primitives[0].material=0;}const raw=new TextEncoder().encode(JSON.stringify(j)),n=Math.ceil(raw.length/4)*4,bytes=new Uint8Array(12+8+n+8+pos.byteLength),d=new DataView(bytes.buffer);[0x46546c67,2,bytes.length,n,0x4e4f534a].forEach((x,i)=>d.setUint32(i*4,x,true));bytes.fill(32,20,20+n);bytes.set(raw,20);d.setUint32(20+n,pos.byteLength,true);d.setUint32(24+n,0x004e4942,true);bytes.set(new Uint8Array(pos.buffer),28+n);return bytes;}
test('GLB parses native container, generates missing normals, rejects broken lengths',()=>{const bytes=fixture(),a=parseGLB(bytes),g=primitiveGeometry(a,a.json.meshes[0].primitives[0]);assert.deepEqual([...g.indices],[0,2,1]);assert.deepEqual([...g.vertices.slice(3,6)],[0,0,1]);assert.throws(()=>parseGLB(bytes.slice(0,-1)));a.json.accessors[0].count=300;assert.throws(()=>primitiveGeometry(a,a.json.meshes[0].primitives[0]));});
test('GLB instantiates shared mesh once and preserves node transforms',async()=>{const world=new World();let meshes=0,materials=0;const e={world,createActant:n=>world.createActant(n),renderer:{createMesh(g,o){assert.ok(o.autoLOD);meshes++;return g;},createMaterial(){materials++;return {};}}};const model=await loadGLB(e,fixture());assert.equal(meshes,1);assert.equal(materials,1);const items=[...world.query('render')];assert.equal(items.length,2);assert.equal(items[0].mesh,items[1].mesh);assert.deepEqual([...items[0].actant.transform.update().slice(12,15)],[-1,2,3]);model.root.transform.setPosition(2,0,0);assert.deepEqual([...items[0].actant.transform.update().slice(12,15)],[1,2,3]);});
test('GLB quaternion and matrix transforms',()=>{const m=nodeMatrix({rotation:[0,0,Math.SQRT1_2,Math.SQRT1_2],scale:[2,1,1]});assert.ok(Math.abs(m[0])<1e-6);assert.ok(Math.abs(m[1]+2)<1e-6);});
test('included GLB sample interleaved accessors and indices',async()=>{const {readFile}=await import('node:fs/promises');const a=parseGLB(await readFile(new URL('../editor/audits/assets/lod-sample.glb',import.meta.url)));const g=primitiveGeometry(a,a.json.meshes[0].primitives[0]);assert.equal(g.indices.length/3,1536);assert.equal(g.vertices.length/8,825);assert.equal(a.json.nodes.length,2);assert.equal(a.json.nodes[0].mesh,a.json.nodes[1].mesh);});

test('GLB forwards MASK and BLEND alpha mode and cutoff to native material',async()=>{for(const mode of ['MASK','BLEND']){const world=new World();const r={createMesh:g=>g,createMaterial:o=>o};const model=await loadGLB({world,createActant:n=>world.createActant(n),renderer:r},fixture(mode));assert.equal(model.materials[0].alphaMode,mode);assert.equal(model.materials[0].alphaCutoff,.25);}});

test('Unity axes: GLB reflection occurs once; raw source and matrix input remain unchanged',()=>{
 const a=parseGLB(fixture()),g=primitiveGeometry(a,a.json.meshes[0].primitives[0]),again=primitiveGeometry(a,a.json.meshes[0].primitives[0]);assert.deepEqual(g,again);assert.equal(g.vertices[8],-1);assert.deepEqual([...g.indices],[0,2,1]);assert.equal(g.vertices[5],1);
 const raw=[0,0,-1,0,0,1,0,0,1,0,0,0,2,3,4,1],m=nodeMatrix({matrix:raw}),trs=nodeMatrix({translation:[2,3,4],rotation:[0,Math.SQRT1_2,0,Math.SQRT1_2]});assert.equal(raw[12],2);assert.equal(m[12],-2);for(let i=0;i<16;i++)assert.ok(Math.abs(m[i]-trs[i])<1e-6);
});

test('GLB cubic translations and rotations use the same reflection as rest pose',async()=>{
 const {prepareGLBSkins}=await import('../src/assets/glb.js'),{samplePose}=await import('../src/animation/pose.js');const arrays=[[0,1],[0,0,0,1,2,3,2,0,0,0,0,0,3,2,3,0,0,0],[0,0,0,1,0,Math.SQRT1_2,0,Math.SQRT1_2]],bin=new Uint8Array(new Float32Array(arrays.flat()).buffer),views=[];let offset=0;for(const a of arrays){views.push({buffer:0,byteOffset:offset,byteLength:a.length*4});offset+=a.length*4;}
 const scene={nodes:[0,1]},json={buffers:[{byteLength:bin.length}],bufferViews:views,accessors:[{bufferView:0,componentType:5126,count:2,type:'SCALAR'},{bufferView:1,componentType:5126,count:6,type:'VEC3'},{bufferView:2,componentType:5126,count:2,type:'VEC4'}],nodes:[{translation:[1,2,3]},{mesh:0,skin:0}],meshes:[{primitives:[]}],skins:[{joints:[0]}],animations:[{samplers:[{input:0,output:1,interpolation:'CUBICSPLINE'},{input:0,output:2}],channels:[{sampler:0,target:{node:0,path:'translation'}},{sampler:1,target:{node:0,path:'rotation'}}]}]};
 const rig=prepareGLBSkins({json,bin},scene).rigs.get(0),rest=samplePose(rig.skeleton).model,mid=samplePose(rig.skeleton,rig.clips[0],.5,{loop:false}).model,end=samplePose(rig.skeleton,rig.clips[0],1,{loop:false}).model;
 assert.equal(rest[12],-1);assert.equal(mid[12],-2.25);assert.equal(end[12],-3);assert.ok(Math.abs(end[8]+1)<1e-6);assert.deepEqual(json.nodes[0].translation,[1,2,3]);
});
test('GLB packs interleaved authored attributes without changing handedness, indices or source',()=>{
    const data=new Float32Array([0,0,0,.5,.25,.75,.125,.25,1,0,0,-.5,.25,.75,.5,.75,0,1,0,0,0,1,1,0]);
    const bin=new Uint8Array(data.buffer),json={buffers:[{byteLength:bin.length}],bufferViews:[{buffer:0,byteLength:bin.length,byteStride:32}],accessors:[{bufferView:0,componentType:5126,type:'VEC3',count:3},{bufferView:0,byteOffset:12,componentType:5126,type:'VEC3',count:3},{bufferView:0,byteOffset:24,componentType:5126,type:'VEC2',count:3}]};
    const asset={json,bin},p={attributes:{POSITION:0,NORMAL:1,TEXCOORD_0:2}},source=bin.slice(),g=primitiveGeometry(asset,p);
    assert.deepEqual(g.vertices,new Float32Array([-0,0,0,-.5,.25,.75,.125,.25,-1,0,0,.5,.25,.75,.5,.75,-0,1,0,-0,0,1,1,0]));
    assert.deepEqual([...g.indices],[0,2,1]);assert.equal(g.radius,1);assert.deepEqual(bin,source);
    data[0]=NaN;assert.throws(()=>primitiveGeometry(asset,p),/posición inválida/);
});
test('GLB accumulates generated normals in winding order including shared and degenerate triangles',()=>{
    const positions=new Float32Array([0,0,0,1,0,0,0,1,0,0,0,1,2,2,2]);
    const indices=new Uint16Array([0,1,2,0,2,3,4,4,4]);
    const bin=new Uint8Array(positions.byteLength+indices.byteLength);bin.set(new Uint8Array(positions.buffer));bin.set(new Uint8Array(indices.buffer),positions.byteLength);
    const json={buffers:[{byteLength:bin.length}],bufferViews:[{buffer:0,byteLength:positions.byteLength},{buffer:0,byteOffset:positions.byteLength,byteLength:indices.byteLength}],accessors:[{bufferView:0,componentType:5126,type:'VEC3',count:5},{bufferView:1,componentType:5123,type:'SCALAR',count:9}]};
    const g=primitiveGeometry({json,bin},{attributes:{POSITION:0},indices:1});
    assert.deepEqual([...g.indices],[0,2,1,0,3,2,4,4,4]);
    const normals=Array.from({length:5},(_,i)=>Array.from(g.vertices.slice(i*8+3,i*8+6))),d=Math.fround(Math.SQRT1_2);
    assert.deepEqual(normals,[[-d,0,d],[0,0,1],[-d,0,d],[-1,0,0],[0,1,0]]);
});
