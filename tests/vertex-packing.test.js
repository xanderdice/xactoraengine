import test from 'node:test';
import assert from 'node:assert/strict';
import {vertexStride,packVertices,vertexLayouts,createVertexVariants,meshPipeline} from '../src/gpu/vertex-layout.js';
import {prepareAssetTask} from '../src/assets/glb.js';
import {bc7KTX2Parts,writeBC7KTX2} from '../src/gpu/bc7.js';
test('compact vertex ABI preserves float32 positions and UVs, quantizes only normals',()=>{
 const v=new Float32Array([123.456,-42.321,0.001,.2,-.4,.8,.12345,3.14159,2,3,4,-1,0,1,-.334,1.00001]);
 assert.equal(vertexStride(v),24);const packed=packVertices(v,24,new Uint8Array(48)),d=new DataView(packed.buffer);
 for(let i=0;i<2;i++){for(let j=0;j<3;j++){assert.equal(d.getFloat32(i*24+j*4,true),v[i*8+j]);assert.ok(Math.abs(d.getInt8(i*24+12+j)/127-v[i*8+3+j])<=.5/127+1e-7);}for(let j=0;j<2;j++)assert.equal(d.getFloat32(i*24+16+j*4,true),v[i*8+6+j]);}
 v[3]=1.001;assert.equal(vertexStride(v),32);
});
test('half UV only if exactly representable; worker scratch transfers ownership and packs in place',async()=>{
 const v=new Float32Array([1,2,3,0,1,0,-.5,2**-24,4,5,6,1,0,0,65504,-0]);assert.equal(vertexStride(v),20);
 const expected=packVertices(v,20,new Uint8Array(40));const d=new DataView(expected.buffer);assert.equal(d.getUint16(16,true),0xb800);assert.equal(d.getUint16(18,true),1);assert.equal(d.getUint16(36,true),0x7bff);assert.equal(d.getUint16(38,true),0x8000);
 const scratch=new Uint8Array(v.buffer.slice(0)),owned=structuredClone(scratch,{transfer:[scratch.buffer]});assert.equal(scratch.byteLength,0);
 const actual=await prepareAssetTask(0,0,{input:{kind:'packVertices',scratch:owned,stride:20,count:2}});assert.equal(actual,owned);assert.deepEqual(actual.subarray(0,40),expected);
 v[6]=2**-25;assert.equal(vertexStride(v),24);v[6]=65536;assert.equal(vertexStride(v),24);
});
test('compact pipeline variants retain shared layouts and select by mesh ABI',async()=>{
 const seen=[],r={vertexVariants:new Map(),device:{async createRenderPipelineAsync(d){seen.push(d);return d;}}},layout={},desc={layout,vertex:{buffers:[{arrayStride:32,attributes:vertexLayouts[32].attributes.filter(a=>a.shaderLocation!==1)}]}};
 const base=await createVertexVariants(r,desc);assert.equal(seen.length,3);for(const stride of [20,24]){const p=meshPipeline(r,base,{vertexStride:stride});assert.equal(p.layout,layout);assert.equal(p.vertex.buffers[0].arrayStride,stride);assert.deepEqual(p.vertex.buffers[0].attributes,vertexLayouts[stride].attributes.filter(a=>a.shaderLocation!==1));}assert.equal(meshPipeline(r,base,{vertexStride:32}),base);
});
test('KTX2 multipart blob serialization is byte-identical and ordered by mip',async()=>{
 const source={format:{name:'bc7-rgba-unorm-srgb'},levels:[{width:8,height:8,data:new Uint8Array(64).fill(42)},{width:4,height:4,data:new Uint8Array(16).fill(7)}]};const parts=bc7KTX2Parts(source);assert.equal(parts[1],source.levels[1].data);assert.equal(parts[2],source.levels[0].data);assert.deepEqual(new Uint8Array(await new Blob(parts).arrayBuffer()),writeBC7KTX2(source));
});

test('resource worker returns the same bounded backing size through real transferable transport',async()=>{
 const {BrowserWorkerAdapter}=await import('./helpers/browser-worker.js'),{VisualChunkJobs}=await import('../src/streaming/chunk-jobs.js');
 const jobs=new VisualChunkJobs({module:new URL('../src/assets/glb.js',import.meta.url),exportName:'prepareAssetTask',resolve:()=>null,workers:1,maxBytes:262144,workerFactory:()=>new BrowserWorkerAdapter(new URL('../src/streaming/chunk-worker.js',import.meta.url))});
 try{let scratch=new Uint8Array(262144);for(let i=0;i<3;i++){const v=new Float32Array(scratch.buffer);v.set([i+1,2,3,0,1,0,.5,-.5]);const pending=jobs.submit(0,0,{chunkSize:1,input:{kind:'packVertices',scratch,stride:20,count:1},transfer:[scratch.buffer],maxBytes:262144});assert.equal(scratch.byteLength,0);const result=await pending;scratch=result.payload;assert.equal(scratch.byteLength,262144);assert.equal(new DataView(scratch.buffer).getFloat32(0,true),i+1);assert.equal(scratch[13],127);}assert.equal(jobs.report().created,1);}finally{jobs.close();}
});
