import test from 'node:test';
import assert from 'node:assert/strict';
import {Renderer} from '../src/renderer/renderer.js';

function fixture(){
 const records=[],executed=[];let created=0;
 const commands=()=>{const calls=[];return {calls,...Object.fromEntries(['setPipeline','setBindGroup','setVertexBuffer','setIndexBuffer','drawIndexedIndirect'].map(name=>[name,(...args)=>calls.push([name,...args])]))};};
 const b={mesh:{vertex:{},index:{},indexFormat:'uint16',vertexStride:32},args:{},renderGroup:{},material:{group:{}}};
 const r={opaqueBundles:true,stats:{},opaqueBatches:[b],pipeline:{},shadows:{group:{}},clusters:{renderGroup:{}},lod:{draw:()=>false},device:{createRenderBundleEncoder(descriptor){created++;assert.deepEqual(descriptor.colorFormats,['rgba16float']);assert.equal(descriptor.depthStencilFormat,'depth32float');const e=commands();e.finish=()=>{records.push(e.calls);return e.calls;};return e;}},drawBatch:Renderer.prototype.drawBatch,encodeOpaque:Renderer.prototype.encodeOpaque,drawOpaque:Renderer.prototype.drawOpaque};
 const pass={...commands(),executeBundles(bundles){executed.push(...bundles);}};
 return {r,b,pass,records,executed,get created(){return created;}};
}
test('opaque bundle records the exact existing indirect commands, reuses and invalidates by resource identity',()=>{
 const f=fixture(),{r,b,pass,records,executed}=f;r.encodeOpaque(pass);const direct=pass.calls.slice();pass.calls.length=0;
 r.drawOpaque(pass);assert.deepEqual(records[0],direct);assert.equal(f.created,1);assert.equal(r.stats.opaqueBundleRebuilt,true);
 r.drawOpaque(pass);assert.equal(f.created,1);assert.equal(r.stats.opaqueBundleRebuilt,false);assert.equal(executed[0],executed[1]);
 b.material.group={};r.drawOpaque(pass);assert.equal(f.created,2);b.args={};r.drawOpaque(pass);assert.equal(f.created,3);
 r.shadows.group={};r.drawOpaque(pass);assert.equal(f.created,4);r.clusters.renderGroup={};r.drawOpaque(pass);assert.equal(f.created,5);
 b.lod={};r.drawOpaque(pass);assert.equal(r.opaqueBundle,null);assert.equal(r.stats.opaqueBundleUsed,false);
 delete b.lod;r.drawOpaque(pass);assert.equal(f.created,6);r.vertexVariants=new Map([[r.pipeline,{24:{}}]]);b.mesh.vertexStride=24;r.drawOpaque(pass);assert.equal(f.created,7);r.opaqueBundles=false;r.drawOpaque(pass);assert.equal(r.opaqueBundle,null);
});
