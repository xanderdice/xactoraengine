import test from 'node:test';
import assert from 'node:assert/strict';
import {TransparentOrder,useOrderedTransparency} from '../src/renderer/transparent-order.js';
import {Renderer} from '../src/renderer/renderer.js';
import {materialBatch} from '../src/renderer/material-policy.js';
const view=new Float32Array(16);view[10]=1;
function batch(name,depths,ids=depths.map((_,i)=>i)){
 const data=new Float32Array(depths.length*28);
 depths.forEach((depth,i)=>{data[i*28+22]=-depth;data[i*28+23]=.1;});
 return {name,data,items:ids.map(id=>({actant:{id}})),visible:{name:name+' indices'},args:{name:name+' args'},mesh:{indexCount:6,vertex:1,index:2,indexFormat:'uint16'},material:{alphaMode:'blend',group:3},renderGroup:4};
}
function prepare(batches){const order=new TransparentOrder(),writes=[];order.reset(batches);const queue={writeBuffer(buffer,offset,arr,start=0,count=arr.length){writes.push([buffer.name,offset,[...arr.slice(start,start+count)]]);}};return {order,writes,queue,frame(planes=null,v=view){return order.prepare(batches,v,planes,queue);}};}
function flat(runs){return runs.flatMap(r=>Array.from(r.batch.order.slice(r.start,r.start+r.count),i=>r.batch.items[i].actant.id));}
test('compatible adjacent sorted instances merge, incompatible interleaving stays separate',()=>{
 const a=batch('a',[9,8,2],[1,2,5]),b=batch('b',[6,4],[3,4]),t=prepare([a,b]);
 const runs=t.frame();assert.deepEqual(runs.map(r=>[r.batch.name,r.start,r.count]),[['a',0,2],['b',0,2],['a',2,1]]);assert.deepEqual(flat(runs),[1,2,3,4,5]);assert.equal(t.order.draws,3);assert.equal(a.orderDraws,2);assert.equal(b.orderDraws,1);assert.equal(t.order.uploadedBytes,28);
 t.writes.length=0;t.frame();assert.equal(t.writes.length,0);assert.equal(t.order.uploadedBytes,0);
 const reversed=view.slice();reversed[10]=-1;assert.deepEqual(flat(t.frame(null,reversed)),[5,4,3,2,1]);assert.ok(t.writes.length>0);
});
test('ties retain original actant-ID order across batches and CPU frustum skips only outside bounds',()=>{
 const a=batch('a',[5,5,5],[4,1,3]),b=batch('b',[5],[2]),t=prepare([a,b]);assert.deepEqual(flat(t.frame()),[1,2,3,4]);
 a.data[20]=100;const planes=new Float32Array(24);planes[0]=-1;planes[3]=1;
 assert.deepEqual(flat(t.frame(planes)),[1,2,3]);assert.equal(a.orderCount,2);assert.equal(b.orderCount,1);
 a.data[48]=100;a.data[76]=100;b.data[20]=100;assert.deepEqual(flat(t.frame(planes)),[]);assert.equal(a.orderCount,0);assert.equal(b.orderCount,0);
 assert.deepEqual(flat(t.frame()),[1,2,3,4]);
});
test('100 compatible blend instances require one ordered draw and no visibility dispatch',()=>{
 const a=batch('a',Array.from({length:100},(_,i)=>i+1)),t=prepare([a]);t.frame();assert.equal(t.order.draws,1);assert.equal(t.order.runs[0].count,100);
 const r={orderedTransparency:true,opaqueBatches:[],occlusion:{active:false},dispatchVisibility(){throw Error('unnecessary GPU culling');}};Renderer.prototype.cull.call(r,{});
});
test('drawIndexed uses ordered firstInstance offsets, preserving global blend order',()=>{
 const a=batch('a',[9,2],[1,3]),b=batch('b',[5],[2]),t=prepare([a,b]);t.frame();const draws=[];
 const pass={setPipeline(){},setBindGroup(){},setVertexBuffer(){},setIndexBuffer(){},drawIndexed(...args){draws.push(args);},end(){}};
 const r={hdrView:1,depthView:2,postprocessing:{depthNeeded:false},shadows:{group:1},clusters:{renderGroup:1},opaqueBatches:[],transparentBatches:[a,b],orderedTransparency:true,transparentOrder:t.order,particles:{draw(){}},environment:{enabled:false}};
 r.stats={};r.drawOpaque=Renderer.prototype.drawOpaque;r.encodeOpaque=Renderer.prototype.encodeOpaque;r.drawSky=Renderer.prototype.drawSky;Renderer.prototype.opaque.call(r,{beginRenderPass:()=>pass});assert.deepEqual(draws,[[6,1,0,0,0],[6,1,0,0,0],[6,1,0,0,1]]);
});
test('Hi-Z remains on old route; only identical mesh/material can share blend buffers',()=>{
 const r={culling:true,occlusion:{enabled:true}};assert.equal(useOrderedTransparency(r,true),false);assert.equal(useOrderedTransparency(r,false),true);r.culling=false;assert.equal(useOrderedTransparency(r,true),true);r.transparentBatchingEnabled=false;assert.equal(useOrderedTransparency(r,false),false);
 const c={mesh:{id:1},material:{id:2,alphaMode:'blend'},actant:{id:3}},d={...c,actant:{id:4}};assert.equal(materialBatch(c,c.mesh,true).key,materialBatch(d,d.mesh,true).key);assert.notEqual(materialBatch(c,c.mesh,true).key,materialBatch(d,{id:9},true).key);assert.notEqual(materialBatch(c).key,materialBatch(d).key);
});
