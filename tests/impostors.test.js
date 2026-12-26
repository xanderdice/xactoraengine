import test from 'node:test';
import assert from 'node:assert/strict';
import { atlasSlot, atlasBytes, captureMatrix, appendImpostor, ImpostorManager } from '../src/renderer/impostors.js';
import { summarizeGeometry } from '../src/renderer/visibility-metrics.js';
import { selectLOD } from '../src/renderer/lod.js';

test('six-view atlas slots are non-overlapping and mip-aligned',()=>{
 const occupied=new Set();for(let i=0;i<4;i++){const [x,y]=atlasSlot(i);for(let j=0;j<6;j++){const k=`${x+j%3}:${y+Math.floor(j/3)}`;assert.ok(!occupied.has(k));occupied.add(k);}}
 assert.equal(occupied.size,24);assert.throws(()=>atlasSlot(4));assert.equal(atlasBytes(),1548288);
});
test('orthographic capture encloses sphere in all six views',()=>{
 for(let face=0;face<6;face++){const m=captureMatrix(2,face);assert.ok(m.every(Number.isFinite));for(const p of [[2,0,0],[-2,0,0],[0,2,0],[0,-2,0],[0,0,2],[0,0,-2]]){const q=[0,1,2].map(i=>m[i]*p[0]+m[4+i]*p[1]+m[8+i]*p[2]+m[12+i]);assert.ok(Math.abs(q[0])<=1.000001&&Math.abs(q[1])<=1.000001&&q[2]>=0&&q[2]<=1);}}
});
test('impostor extends manual LOD without mutating it and has 2 triangles',()=>{
 const base={indexCount:300},low={indexCount:30},quad={indexCount:6};base.lod={meshes:[base,low],thresholds:[20]};const spec=appendImpostor(base,quad,12);assert.deepEqual(spec.thresholds,[20,10]);assert.equal(spec.meshes.at(-1),quad);assert.equal(selectLOD(5,spec.thresholds),2);assert.equal(selectLOD(15,spec.thresholds),1);assert.equal(base.lod.meshes.length,2);assert.equal(appendImpostor({indexCount:6},quad),null);
});
test('impostor metrics account for geometry and preserve traditional LOD counters',()=>{
 const g=summarizeGeometry([{count:5,indexCount:300,vertexCount:100,impostor:true,levels:[{indexCount:300,vertexCount:100},{indexCount:30,vertexCount:10},{indexCount:6,vertexCount:4}]}],[5,5],true,[[1,2,2]]);assert.equal(g.visibleInstances,5);assert.deepEqual(g.lodInstances,[1,2,0,0]);assert.equal(g.impostorInstances,2);assert.equal(g.impostorTrianglesSaved,196);assert.equal(g.submittedTriangles,124);assert.equal(g.submittedVertices,128);
});
test('auto discovery deduplicates mesh/material and honors opt out and budget',()=>{
 const mesh={id:1,indexCount:300,radius:1},material={id:2};const r={meshes:new Set([mesh]),materials:new Set([material]),world:{revision:1},batches:new Map([[1,{mesh,material,items:[{}, {impostor:false},{occluder:true}]}],[2,{mesh,material,items:[{}]}]]),lod:{enabled:true},device:{limits:{maxTextureDimension2D:4096}},resources:{}};const im=new ImpostorManager(r);im.discover();assert.equal(im.pending.size,1);im.request(mesh,material);assert.equal(im.pending.size,1);im.budgetBytes=0;im.tick();assert.equal(im.pending.size,0);assert.equal(im.records.size,0);assert.equal(im.failed.size,1);assert.match(im.error,/Presupuesto/);im.enabled=false;assert.equal(im.failed.size,0);
});
test('cold material impostor baking defers until required texture detail is resident without starving other jobs',()=>{
 const mesh={id:1,indexCount:300,radius:1},h={baseMip:2,requestedMip:0},a={id:2,textureStreaming:true,textures:[h]},b={id:3,textureStreaming:true,textures:[{baseMip:0,requestedMip:0}]};
 const r={textureStreamingEnabled:true,materialStreamingEnabled:true,meshes:new Set([mesh]),materials:new Set([a,b]),lod:{enabled:true},world:{revision:0},batches:new Map()};const im=new ImpostorManager(r);im.auto=false;im.getSlot=()=>({});const baked=[];im.bake=job=>baked.push(job.material);im.request(mesh,a);im.request(mesh,b);im.tick();assert.deepEqual(baked,[]);assert.equal(im.pending.size,2);im.tick();assert.deepEqual(baked,[b]);h.baseMip=0;im.tick();assert.deepEqual(baked,[b,a]);assert.equal(im.pending.size,0);
});

test('single complex mesh automatically queues an atlas, while small singles remain unbaked',()=>{
 const material={id:2},mesh={id:1,indexCount:768,radius:1};
 const r={meshes:new Set([mesh]),materials:new Set([material]),world:{revision:1},
  batches:new Map([[1,{mesh,material,impostorEligible:1}]]),lod:{enabled:true}};
 const manager=new ImpostorManager(r);
 manager.discover();
 assert.equal(manager.pending.size,1);
 manager.pending.clear();
 mesh.indexCount=192;r.world.revision++;
 manager.discover();
 assert.equal(manager.pending.size,0);
 mesh.indexCount=768;r.world.revision++;
 r.batches.get(1).impostorEligible=0;
 manager.discover();
 assert.equal(manager.pending.size,0);
});
