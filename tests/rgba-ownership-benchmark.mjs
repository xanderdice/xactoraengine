import assert from 'node:assert/strict';import {join,resolve} from 'node:path';import {pathToFileURL} from 'node:url';
const roots=process.argv.slice(2).map(resolveRoot=>resolve(resolveRoot));
const modules=await Promise.all(roots.map(async root=>({...(await import(pathToFileURL(join(root,'src/gpu/textures.js')).href)),...(await import(pathToFileURL(join(root,'src/gpu/resources.js')).href))})));
globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2};
function manager({TextureManager,Resources}){const device={features:new Set(),limits:{maxTextureDimension2D:4096},createTexture(d){return {width:d.size[0],height:d.size[1],destroy(){}};},queue:{writeTexture(){}}};return new TextureManager(device,new Resources(device));}
const original=Uint8Array.prototype.slice;
for(const size of [128,512,1024]){
 const data=Uint8Array.from({length:size*size*4},(_,i)=>i%251),results=modules.map(()=>[]),sources=[];
 for(let i=0;i<24;i++)for(let j=0;j<modules.length;j++){
   const tm=manager(modules[j]);let copied=0;const create=tm._create;tm._create=function(...args){Uint8Array.prototype.slice=function(...sliceArgs){const result=original.apply(this,sliceArgs);copied+=result.byteLength;return result;};try{return create.apply(this,args);}finally{Uint8Array.prototype.slice=original;}};
   let h;const start=performance.now();try{h=tm.rgba(size,size,data);}finally{Uint8Array.prototype.slice=original;}
   const ms=performance.now()-start;const sourceBytes=tm.report().sourceBytes;
   if(i===0)sources[j]=h.source.levels.map(l=>l.data.slice());
   if(i>=4)results[j].push({ms,copied,sourceBytes});tm.dispose();assert.equal(tm.report().sourceBytes,0);
 }
 if(sources.length===2)assert.deepEqual(sources[0],sources[1]);
 console.log(JSON.stringify({size,results:results.map(r=>({p50:r.map(x=>x.ms).sort((a,b)=>a-b)[9],p95:r.map(x=>x.ms).sort((a,b)=>a-b)[18],commitCopyBytes:r[0].copied,sourceBytes:r[0].sourceBytes}))}));
}
