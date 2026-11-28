import {simplifyHeightPatch} from './simplified-pages.js';
import {staticLODBytes,alignedBytes} from '../gpu/resource-policy.js';
// Exact HLOD merge: a compact group becomes one draw-compatible mesh without
// changing positions, normals, UVs, winding, material or triangle multiplicity.
// Child vertex views share the parent's backing buffer; only parent indices add
// persistent CPU payload. Optional simplified variants are stored separately.
export function pageTree(pages,ids=pages.map((_,i)=>i)){
 const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];for(const id of ids)for(let a=0;a<3;a++){low[a]=Math.min(low[a],pages[id].low[a]);high[a]=Math.max(high[a],pages[id].high[a]);}
 if(ids.length===1)return {low,high,id:ids[0]};const span=high.map((x,a)=>x-low[a]),axis=span.indexOf(Math.max(...span));ids.sort((i,j)=>pages[i].low[axis]+pages[i].high[axis]-pages[j].low[axis]-pages[j].high[axis]||i-j);const mid=ids.length>>1;return {low,high,left:pageTree(pages,ids.slice(0,mid)),right:pageTree(pages,ids.slice(mid))};
}
function leafIds(node,out=[]){if(node.id!==undefined)out.push(node.id);else{leafIds(node.left,out);leafIds(node.right,out);}return out;}
export function prepareExactHLOD(partition,maxBytes,{simplify=false}={}){
 const {pages}=partition,groups=[];let extraBytes=0;
 // At most 25% additional source bytes, bounded proxy upload, groups of <=4.
 const available=Math.max(0,Math.min(maxBytes-partition.bytes,Math.floor(partition.bytes*.25)));
 function visit(node){if(node.id!==undefined)return;const ids=leafIds(node);if(ids.length>4){visit(node.left);visit(node.right);return;}
  const count=ids.reduce((n,i)=>n+pages[i].geometry.vertices.length,0),indicesCount=ids.reduce((n,i)=>n+pages[i].geometry.indices.length,0),extra=alignedBytes(indicesCount*2);
  if(count/8>65535||count*4+extra>256*1024||extraBytes+extra>available){visit(node.left);visit(node.right);return;}
  const vertices=new Float32Array(count),indices=new Uint16Array(indicesCount);let v=0,t=0,radius=0;for(const i of ids){const g=pages[i].geometry;vertices.set(g.vertices,v);for(let j=0;j<g.indices.length;j++)indices[t+j]=g.indices[j]+v/8;g.vertices=vertices.subarray(v,v+g.vertices.length);v+=g.vertices.length;t+=g.indices.length;radius=Math.max(radius,g.radius);}
  const geometry={vertices,indices,radius};
  groups.push({ids,low:node.low,high:node.high,geometry,bytes:staticLODBytes(geometry),geometricError:0,originalTriangles:indicesCount/3});extraBytes+=extra;
 }
 const tree=pageTree(pages);if(pages.length>1&&available)visit(tree);
 // Never displace the exact proxies. Additional simplified payload is capped
 // at another 25% of the detail bytes, within the global source limit.
 const simplifiedBudget=Math.max(0,Math.min(maxBytes-partition.bytes-extraBytes,Math.floor(partition.bytes*.25)));let simplifiedBytes=0,attemptedTriangles=0;
 if(simplify&&simplifiedBudget)for(const group of groups){if(attemptedTriangles+group.originalTriangles>65536)break;attemptedTriangles+=group.originalTriangles;const candidate=simplifyHeightPatch(group.geometry);if(!candidate)continue;const bytes=staticLODBytes(candidate.geometry);if(bytes>simplifiedBudget-simplifiedBytes)continue;group.simplified={geometry:candidate.geometry,bytes,geometricError:candidate.error,originalTriangles:group.originalTriangles,low:group.low,high:group.high};simplifiedBytes+=bytes;}
 extraBytes+=simplifiedBytes;return {...partition,tree,groups,simplifiedSourceBytes:simplifiedBytes,proxySourceBytes:extraBytes,sourceBytes:partition.bytes+extraBytes};
}
// Exact merge has zero geometric error. Select based on projected cluster size,
// keeping granular culling near the eye. Separate entry/exit thresholds.
export function useExactProxy(bounds,distanceSquared,pixelScale,profile,wasProxy){
 if(!(distanceSquared>0)||!(pixelScale>0))return false;const diameter=Math.hypot(...bounds.high.map((x,i)=>x-bounds.low[i]));if(!Number.isFinite(diameter)||diameter<=0)return false;
 const threshold=profile==='performance'?160:profile==='quality'?64:96;
 return diameter*pixelScale/Math.sqrt(distanceSquared)<=threshold*(wasProxy?1.25:1);
}
