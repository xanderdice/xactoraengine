// Exact triangle partitioning: no simplification, clipping, welding or material changes.
// Retain all eight vertex attributes; each triangle belongs to exactly one page.
import {geometryBounds} from '../renderer/geometry.js';
import {staticLODBytes} from '../gpu/resource-policy.js';
import {prepareExactHLOD} from './hierarchical-pages.js';
export function partitionStaticGeometry(g,{minTriangles=8192,minExtent=0,pageTriangles=null,maxPages=512,maxBytes=32*1048576}={}){
 const {vertices:v,indices:ix}=g,n=ix.length/3;
 // Keep at least two spatial groups and reserve page slots for bucket rounding.
 // A page uses Uint16 indices even when none of its vertices are shared.
 pageTriangles??=Math.max(2048,Math.ceil(n/Math.max(1,Math.floor(maxPages/2))));
 if(g.uv2||!Number.isSafeInteger(minTriangles)||minTriangles<1||!Number.isFinite(minExtent)||minExtent<0||!Number.isSafeInteger(pageTriangles)||pageTriangles<1||pageTriangles>21845||!Number.isSafeInteger(maxPages)||maxPages<2||maxPages>512||!Number.isFinite(maxBytes)||maxBytes<=0||n<minTriangles||!Number.isInteger(n)||n>maxPages*pageTriangles||staticLODBytes(g)>maxBytes)return null;
 const {low:lo,high:hi}=geometryBounds(g);
 const extent=Math.max(...hi.map((x,a)=>x-lo[a]));if(!Number.isFinite(extent)||extent<=0||extent<minExtent)return null;
 // Grid resolution follows complexity, not a particular demo or world name.
 const cell=Math.max(minExtent/4,extent/Math.max(2,Math.ceil(Math.cbrt(n/pageTriangles))*2));
 const buckets=new Map();for(let i=0;i<ix.length;i+=3){const a=ix[i]*8,b=ix[i+1]*8,c=ix[i+2]*8;const k=[0,1,2].map(j=>Math.floor(((v[a+j]+v[b+j]+v[c+j])/3-lo[j])/cell)).join(',');let bucket=buckets.get(k);if(!bucket)buckets.set(k,bucket=[]);bucket.push(i);if(buckets.size>maxPages)return null;}
 if(buckets.size<2)return null;
 let bytes=0;const pages=[];
 for(const bucket of buckets.values())for(let start=0;start<bucket.length;start+=pageTriangles){
  const map=new Map(),indices=new Uint16Array(Math.min(pageTriangles,bucket.length-start)*3),old=[];let cursor=0;
  const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];
  for(let j=start;j<Math.min(start+pageTriangles,bucket.length);j++)for(let k=0;k<3;k++){const id=ix[bucket[j]+k];let index=map.get(id);if(index===undefined){index=old.length;old.push(id);map.set(id,index);for(let a=0;a<3;a++){low[a]=Math.min(low[a],v[id*8+a]);high[a]=Math.max(high[a],v[id*8+a]);}}indices[cursor++]=index;}
  // Keep original coordinates bit-for-bit. Bounds are independent of renderer's origin sphere.
  const vertices=new Float32Array(old.length*8);let radius=0;for(let i=0;i<old.length;i++){const offset=old[i]*8;vertices.set(v.subarray(offset,offset+8),i*8);radius=Math.max(radius,Math.hypot(v[offset],v[offset+1],v[offset+2]));}
  const geometry={vertices,indices,radius};bytes+=staticLODBytes(geometry);if(pages.length>=maxPages||bytes>maxBytes||bytes>staticLODBytes(g)*1.5)return null;pages.push({geometry,low,high});
 }
 return {pages,bytes,triangles:n};
}
export function prepareStaticPartition(_x,_z,{maxBytes,input}){const result=partitionStaticGeometry(input.geometry,{...input.options,maxBytes});return result?{partition:input.options?.hlod===false?result:prepareExactHLOD(result,maxBytes,{simplify:input.options?.simplifiedHLOD!==false})}:{geometry:input.geometry};}
