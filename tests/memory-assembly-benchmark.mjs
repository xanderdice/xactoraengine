// Internal controlled HTTP-stream assembly A/B; no physical heap inference or GC intervention.
import {pathToFileURL} from 'node:url';
import {resolve,sep} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const roots=process.argv.slice(2);if(roots.length!==2)throw Error('Two engine roots required');
const mods=await Promise.all(roots.map(async root=>{const base=pathToFileURL(resolve(root)+sep);return {...await import(new URL('src/assets/asset-input.js',base)),...await import(new URL('src/core/cooperative-work.js',base))};}));
const size=32*1048576,chunkSize=65536,results=[[],[]],original=globalThis.fetch;
try{
 for(let i=0;i<3;i++)for(const index of [i%2,1-i%2]){
  globalThis.fetch=async()=>{let offset=0;return new Response(new ReadableStream({pull(c){if(offset===size){c.close();return;}const data=new Uint8Array(chunkSize);data.fill(offset/chunkSize%251);offset+=chunkSize;c.enqueue(data);}}, {highWaterMark:0}),{headers:{'content-length':String(size)}});};
  const {readAssetBytes,CooperativeWork}=mods[index],work=new CooperativeWork({renderer:{}}),start=performance.now();
  const bytes=await readAssetBytes('fixture',{maxBytes:size,label:'fixture',work}),elapsedMs=performance.now()-start;
  const sha=createHash('sha256').update(bytes).digest('hex');assert.equal(bytes.byteLength,size);assert.equal(work.inputReserved,size);work.releaseInput();assert.equal(work.inputReserved,0);
  results[index].push({elapsedMs,sha,assembly:work.assetInput??null});
 }
}finally{globalThis.fetch=original;}
assert.equal(new Set(results.flat().map(r=>r.sha)).size,1);
console.log(JSON.stringify({scope:'synthetic stream with known unencoded length; JS logical assembly buffers, baseline algorithmic peak, not physical memory',size,chunkSize,baselineAssemblyPeakBytes:2*size,results},null,2));
