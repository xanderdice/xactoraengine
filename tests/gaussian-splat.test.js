import test from 'node:test';
import assert from 'node:assert/strict';
import {gaussianFixture} from '../lab/gaussian-fixture.js';
import {decodeGaussianPLY,encodeGaussianStream,openGaussianStream,SPLAT_BYTES,SPLAT_ANTIALIAS_FLAG,gaussianPLYHeader,openGaussianPLY} from '../src/assets/gaussian-splat.js';
import {selectSplatPages,planSplatPages,splatAssetBounds,splatFramingBounds,splatBudget,splatWorkingBytes,GaussianSplatRenderer,gaussianProjectWGSL} from '../src/renderer/gaussian-splat.js';
import {splatRadixStages,SPLAT_RADIX_GROUP,SPLAT_RADIX_BINS} from '../src/renderer/gaussian-radix.js';
import {gaussianSplatSettings} from '../src/renderer/gaussian-splat-settings.js';
const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
test('Gaussian PLY quantization, spatial pages, bounded decode and LOD',async()=>{
 const bytes=gaussianFixture(2048),a=await decodeGaussianPLY(bytes);assert.equal(a.count,2048);assert.equal(a.pages.length,2);assert.deepEqual(a.pages[0].levels.map(x=>x.byteLength/SPLAT_BYTES),[1024,512,256,128,64,32,16,8,4,2,1]);
 const near=selectSplatPages(a.pages,identity,[0,0,-2],null,480,'performance',true),far=selectSplatPages(a.pages,identity,[0,0,-1000],null,480,'performance',true);assert.ok(near.every(x=>x.level===0));assert.ok(far.every(x=>x.level===3));
 await assert.rejects(decodeGaussianPLY(bytes,{maxBytes:1024}),/budget/);await assert.rejects(decodeGaussianPLY(bytes.subarray(0,-1)),/length/);
});
test('XGS reads index and selected LOD ranges, rejects malformed records',async()=>{
 const a=await decodeGaussianPLY(gaussianFixture(2048)),bytes=new Uint8Array(await encodeGaussianStream(a).arrayBuffer()),ranges=[];
 const b=await openGaussianStream({size:bytes.length,read:async(s,e)=>{ranges.push([s,e]);return bytes.slice(s,e);}});assert.equal(b.count,a.count);assert.equal(ranges.length,2);assert.equal(b.bytes,76);assert.equal(b.version,2);assert.equal(b.pages[0].levels.length,11);assert.equal(bytes.length,76+2048*SPLAT_BYTES);
 const p=b.pages[1],l=p.levels[3];assert.deepEqual(await b.readPage(p,l),a.pages[1].levels[3]);assert.equal(ranges.length,3);assert.ok(ranges.reduce((sum,[s,e])=>sum+e-s,0)<bytes.length/4);new DataView(bytes.buffer).setFloat32(l.offset,NaN,true);await assert.rejects(b.readPage(p,l),/record/);
});
test('GPU radix histogram, section scan and bit-mask scatter match global stable depth ordering',()=>{
 // CPU oracle follows the actual workgroup/digit layout. Equal keys must leave
 // order untouched, including culled sentinels at the end of the indirect draw.
 for(const n of [256,768,2048,16384,65792]){
  let a=Array.from({length:n},(_,i)=>({depth:i%13===0?0xffffffff:(Math.imul(i,2654435761)>>>0)%100000,index:i}));
  const expected=[...a].sort((x,y)=>x.depth-y.depth||x.index-y.index),groups=n/SPLAT_RADIX_GROUP;
  for(const shift of splatRadixStages){
   const hist=new Uint32Array(groups*SPLAT_RADIX_BINS),dst=new Array(n),digit=k=>(k.depth>>>shift)&15;
   for(let i=0;i<n;i++)hist[digit(a[i])*groups+(i>>>8)]++;
   const partial=new Uint32Array(256),span=Math.ceil(groups/16);
   for(let lane=0;lane<256;lane++){const d=lane>>>4,start=Math.min((lane%16)*span,groups),end=Math.min(start+span,groups);let sum=0;for(let b=start;b<end;b++){const i=d*groups+b,c=hist[i];hist[i]=sum;sum+=c;}partial[lane]=sum;}
   let base=0;for(let lane=0;lane<256;lane++){const d=lane>>>4,start=Math.min((lane%16)*span,groups),end=Math.min(start+span,groups);for(let b=start;b<end;b++)hist[d*groups+b]+=base;base+=partial[lane];}
   const pop=v=>{v>>>=0;let n=0;while(v){v=(v&(v-1))>>>0;n++;}return n;};
   for(let g=0;g<groups;g++){const masks=new Uint32Array(128);
    for(let l=0;l<256;l++)masks[digit(a[g*256+l])*8+(l>>>5)]|=1<<(l&31);
    for(let l=0;l<256;l++){const key=a[g*256+l],d=digit(key),word=l>>>5;let rank=pop(masks[d*8+word]&((1<<(l&31))-1));for(let w=0;w<word;w++)rank+=pop(masks[d*8+w]);const at=hist[d*groups+g]+rank;assert.equal(dst[at],undefined);dst[at]=key;}
   }
   a=dst;
  }
  assert.deepEqual(a,expected);
 }
});
test('Adaptive splat admission honors hardware bounds, live allocation and pending retirements',()=>{
 const limits={maxStorageBufferBindingSize:128*1048576,maxBufferSize:256*1048576,maxComputeWorkgroupsPerDimension:65535,minUniformBufferOffsetAlignment:256};
 const budget=(tier,profile,freeBytes=512*1048576,extra={})=>splatBudget({tier,profile,freeBytes,limits,actors:2,...extra});
 assert.ok(budget('medium','performance')<budget('large','balanced'));assert.ok(budget('large','balanced')>=997391);
 for(const available of [0,1024,5*1048576,128*1048576]){
  const n=budget('large','realistic',available);assert.equal(n%256,0);if(n)assert.ok(splatWorkingBytes(n,2,256)<=available);
 }
 assert.equal(budget('medium','performance',0,{currentCapacity:65536,actorCapacity:2}),65536);
 assert.equal(budget('medium','performance',0,{currentCapacity:65536,actorCapacity:1}),0);
 assert.ok(budget('large','realistic',512*1048576,{limits:{...limits,maxStorageBufferBindingSize:1048576}})*48<=1048576);
});
test('LOD is a nested prefix of untouched original anisotropic records, with no duplicate payload',async()=>{
 const bytes=gaussianFixture(1973),h=gaussianPLYHeader(bytes),view=new DataView(bytes.buffer);
 // Varied alpha, colour, scales and positions; original records are unique.
 for(let i=0;i<h.count;i++){const at=key=>h.end+i*h.stride+h.properties.get(key).offset;view.setFloat32(at('x'),i*.001,true);view.setFloat32(at('opacity'),(i%17-8)*.5,true);view.setFloat32(at('scale_0'),-3+i%5*.15,true);}
 const a=await decodeGaussianPLY(bytes),again=await decodeGaussianPLY(bytes);
 assert.equal(a.bytes,h.count*SPLAT_BYTES);assert.deepEqual(a.pages,again.pages);
 const seen=new Set();for(const p of a.pages){const d=p.levels[0];for(let k=0;k<d.length;k+=8){seen.add(d[k]);assert.notEqual(d[k+3]&65535,d[k+3]>>>16);}
  for(const level of p.levels){assert.equal(level.buffer,d.buffer);assert.equal(level.byteOffset,d.byteOffset);assert.deepEqual(level,d.subarray(0,level.length));}
 }assert.equal(seen.size,h.count);
});
test('Legacy XGS1 reconstructs LOD from detail rather than unsafe merged payload',async()=>{
 const a=await decodeGaussianPLY(gaussianFixture(64)),p=a.pages[0],detail=p.levels[0];
 const header=new Uint8Array(44),d=new DataView(header.buffer);
 d.setUint32(0,0x31534758,true);d.setUint32(4,32,true);d.setUint32(8,64,true);p.center.forEach((v,k)=>d.setFloat32(12+k*4,v,true));d.setFloat32(24,p.radius+.001,true);d.setFloat32(28,p.extent,true);d.setUint32(32,64,true);d.setUint32(36,4,true);
 const bytes=new Uint8Array(header.length+(64+32+16+8)*32);bytes.set(header);bytes.set(new Uint8Array(detail.buffer,detail.byteOffset,detail.byteLength),44);
 const ranges=[],x=await openGaussianStream({size:bytes.length,read:async(s,e)=>{ranges.push([s,e]);return bytes.slice(s,e);}});
 assert.equal(x.version,1);const page=x.pages[0],coarse=await x.readPage(page,page.levels[3]);assert.equal(coarse.length,8*8);assert.equal(ranges.at(-1)[1],44+64*32);
 const set=new Set(Array.from({length:64},(_,i)=>[...detail.subarray(i*8,(i+1)*8)].join(',')));for(let i=0;i<coarse.length;i+=8)assert.ok(set.has([...coarse.subarray(i,i+8)].join(',')));
});
test('Framing excludes isolated capture outliers but visibility bounds still contain them',()=>{
 const pages=Array.from({length:100},(_,i)=>({center:[i/100,0,0],radius:.05,count:100,levels:[{length:800}]}));pages.push({center:[1000,1000,1000],radius:10,count:100,levels:[{length:800}]});
 const full=splatAssetBounds(pages),frame=splatFramingBounds(pages);assert.ok(full.high[0]>=1010);assert.ok(frame.high[0]<2);assert.ok(frame.high[2]<2);
});
test('Gaussian settings reject unbounded wind and invalid asset identities',()=>{assert.equal(gaussianSplatSettings().lod,true);assert.throws(()=>gaussianSplatSettings({windResponse:5}));assert.throws(()=>gaussianSplatSettings({asset:'foo.ply'}));});
test('streamed Gaussian page cache is demand driven and bounded per request',async()=>{
 const a=await decodeGaussianPLY(gaussianFixture(64)),bytes=new Uint8Array(await encodeGaussianStream(a).arrayBuffer());const b=await openGaussianStream({size:bytes.length,read:async(s,e)=>bytes.slice(s,e)});const r=new GaussianSplatRenderer({});r.assets.set('asset',b);const p=b.pages[0];assert.equal(r.pageData(b,p,3),null);assert.equal(r.pending.size,1);await new Promise(resolve=>setImmediate(resolve));assert.equal(r.pending.size,0);assert.deepEqual(r.pageData(b,p,3),a.pages[0].levels[3]);assert.deepEqual(r.pageData(b,p,2),a.pages[0].levels[3]);await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(r.pageData(b,p,2),a.pages[0].levels[2]);r.unregister('asset');assert.equal(r.sourceBytes,0);
});

test('range PLY preserves globally partitioned records and can stream when compact import exceeds budget',async()=>{
 const {openGaussianPLY}=await import('../src/assets/gaussian-splat.js'),bytes=gaussianFixture(4096),expected=await decodeGaussianPLY(bytes),reads=[];
 const source={size:bytes.length,read:async(s,e)=>{reads.push(e-s);return bytes.slice(s,e);}};
 const a=await openGaussianPLY(source);assert.deepEqual(a.pages,expected.pages);assert.ok(Math.max(...reads)<=1048576);
 const b=await openGaussianPLY(source,{maxBytes:400000});assert.ok(b.readPage);assert.equal(b.count,4096);assert.ok(b.bytes<expected.bytes);assert.equal(b.pages.length,4);
 const p=b.pages[0],l=p.levels[2],before=reads.length;const data=await b.readPage(p,l);assert.equal(data.length,l.length);assert.equal(reads.length,before+1);assert.ok(reads.at(-1)<1048576);
});
test('PLY larger than 128 MiB is decoded by ranges without a full source allocation',async()=>{
 const {openGaussianPLY,gaussianPLYHeader}=await import('../src/assets/gaussian-splat.js'),base=gaussianFixture(1),h=gaussianPLYHeader(base),count=20000,extra=1750,stride=h.stride+extra*4;
 const header=new TextEncoder().encode(new TextDecoder().decode(base.subarray(0,h.end)).replace('vertex 1','vertex '+count).replace('end_header',Array.from({length:extra},(_,i)=>'property float f_rest_'+i).join('\n')+'\nend_header'));
 const size=header.length+count*stride;assert.ok(size>128*1048576);const row=base.subarray(h.end),reads=[];
 const source={size,read:async(s,e)=>{const out=new Uint8Array(e-s);reads.push(e-s);if(s===0){out.set(header);return out;}assert.equal((s-header.length)%stride,0);for(let i=0;i<out.length;i+=stride)out.set(row,i);return out;}};
 const a=await openGaussianPLY(source,{maxBytes:8*1048576});assert.equal(a.count,count);assert.equal(a.sourceBytes,size);assert.ok(a.bytes<2*1048576);assert.ok(Math.max(...reads)<=1048576);assert.ok(reads.length>100);
});
test('SOG v2/v3 ZIP and lossless planes decode to compact base Gaussian records',async()=>{
 const {sogFixture}=await import('../lab/sog-fixture.js'),{openSOGArchive,decodeGaussianSOG,sogWebPSize}=await import('../src/assets/gaussian-sog.js');
 for(const version of [2,3]){const bytes=sogFixture(version),source={size:bytes.length,read:async(s,e)=>bytes.slice(s,e)},archive=await openSOGArchive(source);assert.equal(archive.meta.version,version);assert.deepEqual(sogWebPSize(await archive.read('quats.webp',4096)),[8,8]);
  let plane=0;const a=await decodeGaussianSOG(source,{decodeRGBA:async()=>{const p=new Uint8Array(256),value=[[0,0,0,255],[0,0,0,255],[0,1,2,255],[128,128,128,version===2?252:255],[0,1,1,version===2?243:199]][plane++];for(let i=0;i<p.length;i+=4)p.set(value,i);return p;}});
  assert.equal(plane,5);assert.equal(a.count,64);assert.equal(a.pages[0].levels[0].length,64*8);const d=a.pages[0].levels[0];assert.equal(d[6]&255,243);assert.ok(d[6]>>>24>230);assert.ok(d[5]>>>24>=126);assert.deepEqual(a.warnings,[]);
  const damaged=bytes.slice();damaged[0]=0;await assert.rejects(openSOGArchive({size:damaged.length,read:async(s,e)=>damaged.slice(s,e)}),/ZIP/);
 }
});

test('PLY logit infinities are exact opacity endpoints, NaN and invalid geometry still fail with row',async()=>{
 const {openGaussianPLY,gaussianPLYHeader}=await import('../src/assets/gaussian-splat.js'),bytes=gaussianFixture(4096),h=gaussianPLYHeader(bytes),d=new DataView(bytes.buffer),at=(i,key)=>h.end+i*h.stride+h.properties.get(key).offset;
 d.setFloat32(at(0,'opacity'),Infinity,true);d.setFloat32(at(1024,'opacity'),-Infinity,true);
 const source={size:bytes.length,read:async(s,e)=>bytes.slice(s,e)};
 for(const a of [await decodeGaussianPLY(bytes),await openGaussianPLY(source),await openGaussianPLY(source,{maxBytes:400000})]){
  const alpha=[];for(const p of a.pages){const l=p.levels[0],records=a.readPage?await a.readPage(p,l):l;for(let j=6;j<records.length;j+=8)alpha.push(records[j]>>>24);}assert.equal(alpha.filter(v=>v===255).length,1);assert.equal(alpha.filter(v=>v===0).length,1);
 }
 d.setFloat32(at(1024,'opacity'),NaN,true);await assert.rejects(openGaussianPLY(source,{maxBytes:400000}),/opacity at vertex 1024/);await assert.rejects(decodeGaussianPLY(bytes),/opacity at vertex 1024/);
 d.setFloat32(at(1024,'opacity'),0,true);d.setFloat32(at(1024,'x'),Infinity,true);await assert.rejects(openGaussianPLY(source),/x at vertex 1024/);
});
test('legacy SOG metadata, compact codebooks and field-specific validation',async()=>{
 const {sogFixture}=await import('../lab/sog-fixture.js'),{openSOGArchive,decodeGaussianSOG}=await import('../src/assets/gaussian-sog.js');
 const source=key=>{const bytes=sogFixture(key);return {size:bytes.length,read:async(s,e)=>bytes.slice(s,e)};};
 const decode=async(key,scale=2)=>{let plane=0;return decodeGaussianSOG(source(key),{decodeRGBA:async()=>{const p=new Uint8Array(256),v=[[0,0,0,255],[0,0,0,255],[0,1,scale,255],[128,128,128,252],[0,1,1,243]][plane++];for(let i=0;i<p.length;i+=4)p.set(v,i);return p;}});};
 const legacy=await openSOGArchive(source(1));assert.equal(legacy.meta.version,1);assert.equal(legacy.meta.count,64);const a=await decode(1),b=await decode('short');assert.equal(a.pages[0].levels[0][6],b.pages[0].levels[0][6]);assert.equal(a.pages[0].levels[0][6]>>>24,243);
 const small=await decode('short',3);assert.equal(small.pages[0].levels[0][4]&65535,49152);assert.ok(small.warnings.some(w=>w.includes('below -16')));
 await assert.rejects(decode('badIndex'),/scales codebook index/);await assert.rejects(openSOGArchive(source('badVersion')),/version: 99/);
});


test('PLY finite tiny scales use the existing compact minimum on all loading paths; oversized scales remain explicit errors',async()=>{
 const bytes=gaussianFixture(4096),h=gaussianPLYHeader(bytes),d=new DataView(bytes.buffer),at=(i,key)=>h.end+i*h.stride+h.properties.get(key).offset;
 d.setFloat32(at(1024,'scale_0'),-25,true);const source={size:bytes.length,read:async(s,e)=>bytes.slice(s,e)};
 for(const a of [await decodeGaussianPLY(bytes),await openGaussianPLY(source),await openGaussianPLY(source,{maxBytes:400000})]){
  assert.match(a.warnings[0],/1 vertices/);let clamped=0;for(const p of a.pages){const l=p.levels[0],data=a.readPage?await a.readPage(p,l):l;for(let j=3;j<data.length;j+=8)if((data[j]&65535)===49152)clamped++;}assert.equal(clamped,1);
 }
 d.setFloat32(at(1024,'scale_0'),17,true);await assert.rejects(openGaussianPLY(source,{maxBytes:400000}),/above 16 at vertex 1024/);
});
test('PLY training filter flag survives normal packing, coarse LOD and XGS round trip',async()=>{
 const input=gaussianFixture(64),h=gaussianPLYHeader(input),header=new TextEncoder().encode(new TextDecoder().decode(input.subarray(0,h.end)).replace('element vertex','comment SplatRenderMode: mip\nelement vertex')),bytes=new Uint8Array(header.length+input.length-h.end);bytes.set(header);bytes.set(input.subarray(h.end),header.length);
 const a=await decodeGaussianPLY(bytes),ordinary=await decodeGaussianPLY(input);assert.equal(gaussianPLYHeader(bytes).antiAlias,true);assert.equal(gaussianPLYHeader(input).antiAlias,false);
 for(const l of a.pages[0].levels)for(let j=7;j<l.length;j+=8){assert.ok(l[j]&SPLAT_ANTIALIAS_FLAG);assert.equal(l[j]&0x7f000000,0x7f000000);}
 assert.equal(ordinary.pages[0].levels[0][7]&SPLAT_ANTIALIAS_FLAG,0);
 const blob=new Uint8Array(await encodeGaussianStream(a).arrayBuffer()),x=await openGaussianStream({size:blob.length,read:async(s,e)=>blob.slice(s,e)});assert.equal((await x.readPage(x.pages[0],x.pages[0].levels[0]))[7],a.pages[0].levels[0][7]);
});
test('coverage-first admission keeps native pages represented under dense capture pressure',()=>{
 const page={levels:Array.from({length:11},(_,i)=>({length:8*2**(10-i)}))},limit=16384;
 const pages=Array.from({length:1024},(_,i)=>({page,level:0,distance:i,index:i<512?0:1,lod:true}));
 const plan=planSplatPages(pages,limit);assert.equal(plan.length,1024);assert.equal(plan.reduce((n,p)=>n+p.page.levels[p.chosenLevel].length/8,0),limit);assert.ok(plan.every(p=>p.chosenLevel===6));assert.ok(plan.some(p=>p.index===1));
 const small=planSplatPages(pages.slice(0,4),limit);assert.ok(small.every(p=>p.chosenLevel===0));
 const mixed=planSplatPages([{...pages[0],lod:false},...pages.slice(1,9),{...pages[0],shadowOnly:true}],1024);assert.equal(mixed.length,1);assert.equal(mixed[0].chosenLevel,0);
 const visible=planSplatPages([...pages.slice(0,4),{...pages[0],shadowOnly:true}],4);assert.equal(visible.length,4);assert.ok(visible.every(p=>!p.shadowOnly&&p.chosenLevel===10));
 const bounds=splatAssetBounds([{center:[10,20,30],radius:2},{center:[-5,4,0],radius:1}]);assert.deepEqual(bounds,{low:[-6,3,-1],high:[12,22,32]});
});


test('SOG model metadata preserves the antialias training flag, tiny scales still decode',async()=>{
 const {sogFixture}=await import('../lab/sog-fixture.js'),{decodeGaussianSOG}=await import('../src/assets/gaussian-sog.js');
 for(const key of ['tiny','mip']){const bytes=sogFixture(key);let plane=0;const a=await decodeGaussianSOG({size:bytes.length,read:async(s,e)=>bytes.slice(s,e)},{decodeRGBA:async()=>{const p=new Uint8Array(256),v=[[0,0,0,255],[0,0,0,255],[0,1,2,255],[128,128,128,252],[0,1,1,243]][plane++];for(let i=0;i<p.length;i+=4)p.set(v,i);return p;}});const records=a.pages[0].levels[0];assert.equal(!!(records[7]&SPLAT_ANTIALIAS_FLAG),key==='mip');if(key==='tiny'){assert.equal(records[3]&65535,49152);assert.ok(a.warnings.some(w=>w.includes('below -16')));}}
});

// Regression for native WGSL compilation failure when opening a project with splats.
test('Gaussian covariance dilation does not declare the reserved WGSL identifier filter',()=>{
 assert.doesNotMatch(gaussianProjectWGSL,/\b(?:let|var|const)\s+filter\b/);
});
