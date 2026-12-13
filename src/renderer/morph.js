// Vertex-major CSR: one offset per vertex, seven u32 words per nonzero target contribution.
// Zero deltas are removed exactly, not thresholded. No fixed limit on active weights.
// Shared generator: synchronous callers drain it, imports checkpoint between bounded blocks.
export function packMorph(vertexCount,targets,options){const it=packMorphSteps(vertexCount,targets,options);for(;;){const next=it.next();if(next.done)return next.value;}}
export function* packMorphSteps(vertexCount,targets,{maxBytes=134217728,reserve}={}){
 if(!Number.isInteger(vertexCount)||vertexCount<1||!Array.isArray(targets)||!targets.length||targets.length>1024)throw Error('Invalid morph geometry');
 reserve?.((vertexCount+1+targets.length)*4);
 const counts=new Uint32Array(vertexCount+1),radii=new Float32Array(targets.length),block=4096;let entries=0;
 const nonzero=(p,n,i)=>!!(p?.[i]||p?.[i+1]||p?.[i+2]||n?.[i]||n?.[i+1]||n?.[i+2]);
 for(let t=0;t<targets.length;t++){
  const {position:p,normal:n}=targets[t];for(const a of [p,n])if(a&&(!(a instanceof Float32Array)||a.length!==vertexCount*3))throw Error('Invalid morph deltas');let max=0;
  for(let base=0;base<vertexCount;base+=block){for(let v=base;v<Math.min(vertexCount,base+block);v++){
   const i=v*3;for(let j=0;j<3;j++)if((p&&!Number.isFinite(p[i+j]))||(n&&!Number.isFinite(n[i+j])))throw Error('Invalid morph deltas');
   if(nonzero(p,n,i)){counts[v+1]++;entries++;}if(p)max=Math.max(max,Math.hypot(p[i],p[i+1],p[i+2]));
  }yield;}
  radii[t]=max;
 }
 if(entries>0x1fffffff||vertexCount+1+entries*7>0x3fffffff||(vertexCount+1+entries*7)*4>maxBytes)throw Error('Morph buffer too large');
 for(let base=1;base<counts.length;base+=block){for(let i=base;i<Math.min(counts.length,base+block);i++)counts[i]+=counts[i-1];yield;}
 reserve?.((vertexCount+1+entries*7+vertexCount)*4);
 const data=new Uint32Array(vertexCount+1+entries*7),floats=new Float32Array(data.buffer),cursor=counts.slice(0,-1);data.set(counts);yield;
 for(let t=0;t<targets.length;t++){
  const {position:p,normal:n}=targets[t];for(let base=0;base<vertexCount;base+=block){for(let v=base;v<Math.min(vertexCount,base+block);v++){
   const i=v*3;if(!nonzero(p,n,i))continue;const k=vertexCount+1+7*cursor[v]++;data[k]=t;for(let j=0;j<3;j++){floats[k+1+j]=p?.[i+j]??0;floats[k+4+j]=n?.[i+j]??0;}
  }yield;}
 }
 return {data,radii,vertexCount,targetCount:targets.length,entries,denseBytes:vertexCount*targets.length*24};
}
export function morphRadius(packed,weights){let r=0;for(let i=0;i<weights.length;i++)r+=Math.abs(weights[i])*packed.radii[i];return r*(1+1e-6);}
export function referenceMorph(vertices,packed,weights){const out=vertices.slice(),d=packed.data,f=new Float32Array(d.buffer,d.byteOffset,d.length);for(let v=0;v<packed.vertexCount;v++){for(let e=d[v];e<d[v+1];e++){const k=packed.vertexCount+1+7*e,w=weights[d[k]];for(let j=0;j<6;j++)out[v*8+j]+=f[k+1+j]*w;}}return out;}
