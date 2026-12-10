import test from 'node:test';
import assert from 'node:assert/strict';
import { clusterGrid, CLUSTER_CAPACITY, CLUSTER_STRIDE, ClusterManager, clusterWGSL } from '../src/renderer/clusters.js';
import { renderWGSL } from '../src/renderer/shaders.js';
import { Renderer } from '../src/renderer/renderer.js';
import { LODManager } from '../src/renderer/lod.js';

test('cluster grid respects resolution, maximum buffer budget and dimensions',()=>{
    assert.deepEqual(clusterGrid(1920,1080,8*1024*1024),[20,12,16]);
    for(const size of [260,2048,100000,8*1024*1024]){const g=clusterGrid(7680,4320,size);assert.ok(g.every(x=>x>=1&&x<=32));assert.ok(g.reduce((a,b)=>a*b,1)*CLUSTER_STRIDE*4<=size);}
});
test('compute and fragment share identical light layout and overflow fallback',()=>{
    assert.ok(clusterWGSL.includes(`const CLUSTER_CAPACITY:u32=${CLUSTER_CAPACITY}u`));
    assert.ok(renderWGSL.includes(`const CLUSTER_STRIDE:u32=${CLUSTER_STRIDE}u`));
    assert.ok(clusterWGSL.includes('if(count>CLUSTER_CAPACITY){break;}'));
    assert.ok(renderWGSL.includes('if(count<=CLUSTER_CAPACITY){lightCount=count;useList=true;}'));
});
test('light storage grows geometrically while preserving all previous values and rebinding batches',()=>{
    globalThis.GPUBufferUsage={STORAGE:1,COPY_DST:2};
    const old={},removed=[],r={lightLimit:4096,lightData:new Float32Array(32*16),lightBuffer:old,batches:new Map([[1,{items:[{}],instances:{},visible:{}}]]),cameraBuffer:{},resources:{buffer(label,size){return {size};},release(v){removed.push(v);}},device:{createBindGroup(d){return d;}},pipeline:{getBindGroupLayout(){return {};}}};
    r.instanceStride=112;r.lod=new LODManager(r);r.lod.debugBuffers=[{}];r.lightData[0]=42;Renderer.prototype.ensureLightCapacity.call(r,33);
    assert.equal(r.lightData.length,64*16);assert.equal(r.lightData[0],42);assert.equal(r.lightBuffer.size,4096);assert.equal(removed[0],old);assert.equal(r.batches.get(1).renderGroup.entries[3].resource.buffer,r.lightBuffer);assert.equal(r.batches.get(1).renderGroup.entries[4].resource.buffer,r.lod.debugBuffers[0]);
});
test('cluster manager bypasses small scenes and releases lists when disabled',()=>{
    globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2,STORAGE:4,COPY_SRC:8};
    const destroyed=[],r={width:1920,height:1080,view:new Float32Array(16),proj:new Float32Array(16),lightBuffer:{},pipeline:{getBindGroupLayout(){return {}; }},resources:{buffer(label,size){return {size};},release(v){if(v)destroyed.push(v.size);}},device:{limits:{maxStorageBufferBindingSize:128*1024*1024,maxBufferSize:256*1024*1024},queue:{writeBuffer(){}},createBindGroup(d){return d;}}};
    const c=new ClusterManager(r);c.pipeline=r.pipeline;c.prepare(2,.1,100);assert.equal(c.active,false);assert.equal(c.listBytes,4);
    c.prepare(96,.1,100);assert.equal(c.active,true);assert.equal(c.count,3840);assert.equal(c.listBytes,998400);assert.equal(c.u[19],96);
    c.enabled=false;c.prepare(96,.1,100);assert.equal(c.listBytes,4);assert.ok(destroyed.includes(998400));assert.equal(c.u[19],0);
});
test('manual geometry capture forces a frame with both counters before readback',async()=>{
    const calls=[];const r={render(camera){assert.equal(this.captureGeometry,true);calls.push(camera);},measureGeometry(){calls.push('read');return {frustumRejected:10,occlusionRejected:20};}};
    assert.deepEqual(await Renderer.prototype.captureGeometryNow.call(r,'camera'),{frustumRejected:10,occlusionRejected:20});assert.deepEqual(calls,['camera','read']);
});
test('cluster cache reuses exact sphere assignment, invalidates on camera, order, range and reallocation',()=>{
    globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2,STORAGE:4,COPY_SRC:8};
    let dispatches=0,writes=0;const r={width:1920,height:1080,view:new Float32Array(16),proj:new Float32Array(16),lightBuffer:{},lightData:new Float32Array(16*16),pipeline:{getBindGroupLayout(){return {}; }},resources:{buffer(label,size){return {size};},release(){}},device:{limits:{maxStorageBufferBindingSize:128*1024*1024,maxBufferSize:256*1024*1024},queue:{writeBuffer(){writes++;}},createBindGroup(d){return d;}}};
    const c=new ClusterManager(r);c.pipeline=r.pipeline;const encoder={beginComputePass(){return {setPipeline(){},setBindGroup(){},dispatchWorkgroups(){dispatches++;},end(){}};}};
    const frame=()=>{c.prepare(8,.1,100);c.render(encoder);c.submitted();return c.dispatches;};
    assert.equal(frame(),1);assert.equal(frame(),0);assert.equal(writes,1);
    r.lightData[4]=2;assert.equal(frame(),0); // radiance does not affect sphere membership
    r.lightData[3]=20;assert.equal(frame(),1);assert.equal(frame(),0);
    r.view[12]=2;assert.equal(frame(),1);assert.equal(frame(),0);
    r.width=400;assert.equal(frame(),1);assert.equal(frame(),0);
    c.enabled=false;assert.equal(frame(),0);c.enabled=true;assert.equal(frame(),1);
    c.cache=false;assert.equal(frame(),1);assert.equal(frame(),1);c.cache=true;assert.equal(frame(),1);assert.equal(frame(),0);
    assert.equal(dispatches,8);
    // Encode changed sphere assignment but do not submit it. Identical retry
    // must rebuild, then subsequent successful frames may reuse it again.
    r.lightData[3]=21;c.prepare(8,.1,100);c.render(encoder);assert.equal(c.valid,false);
    assert.equal(frame(),1);assert.equal(frame(),0);
    assert.equal(dispatches,10);
});
