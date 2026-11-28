// Bounded, deterministic endpoint collapses for upward/downward heightfield-like
// patches. Keep every topological boundary vertex (including split UV seams),
// reject non-manifold links and projected triangle flips. General geometry stays
// on the exact HLOD path. All surviving vertex attributes are copied unchanged.
import {staticLODBytes,alignedBytes} from '../gpu/resource-policy.js';
const key=(a,b)=>a<b?a*65536+b:b*65536+a;
const area=(v,a,b,c)=>{a*=8;b*=8;c*=8;return (v[b+2]-v[a+2])*(v[c]-v[a])-(v[b]-v[a])*(v[c+2]-v[a+2]);};
export function simplifyHeightPatch(g,{ratio=.2,maxPasses=8}={}){
 const v=g.vertices,n=v.length/8,original=g.indices;
 if(n>65535||original.length<96||!Number.isInteger(n))return null;
 let indices=Array.from(original),sign=0;const error=new Float64Array(n),normalError=new Float64Array(n),locked=new Uint8Array(n);
 // Only consistently oriented, non-steep XZ surfaces. No walls, caves or
 // arbitrary closed meshes. Reject near-degenerate input instead of guessing.
 for(let i=0;i<indices.length;i+=3){const a=indices[i],b=indices[i+1],c=indices[i+2],A=area(v,a,b,c),p=a*8,q=b*8,r=c*8,ux=v[q]-v[p],uy=v[q+1]-v[p+1],uz=v[q+2]-v[p+2],wx=v[r]-v[p],wy=v[r+1]-v[p+1],wz=v[r+2]-v[p+2],length=Math.hypot(uy*wz-uz*wy,A,ux*wy-uy*wx);if(!Number.isFinite(length)||!(length>0)||Math.abs(A)<length*.7||sign&&Math.sign(A)!==sign)return null;sign=Math.sign(A);}
 // A planar affine UV field is invariant under XZ retriangulation. Reject
 // arbitrary texture parameterizations instead of introducing texture warps.
 const a0=indices[0]*8,b0=indices[1]*8,c0=indices[2]*8,dx=v[b0]-v[a0],dz=v[b0+2]-v[a0+2],ex=v[c0]-v[a0],ez=v[c0+2]-v[a0+2],det=dx*ez-dz*ex;
 for(let k=6;k<8;k++){const u=v[b0+k]-v[a0+k],w=v[c0+k]-v[a0+k],gx=(u*ez-w*dz)/det,gz=(dx*w-ex*u)/det;for(let i=0;i<v.length;i+=8){const predicted=v[a0+k]+gx*(v[i]-v[a0])+gz*(v[i+2]-v[a0+2]);if(!Number.isFinite(predicted)||Math.abs(predicted-v[i+k])>1e-5*Math.max(1,Math.abs(predicted),Math.abs(v[i+k])))return null;}}
 // Freeze duplicated positions, including discontinuities in normals/UV.
 const positions=new Map();for(let i=0;i<n;i++){const k=`${v[i*8]},${v[i*8+1]},${v[i*8+2]}`,old=positions.get(k);if(old!==undefined){locked[old]=locked[i]=1;}else positions.set(k,i);}
 const target=Math.max(12,Math.ceil(original.length/3*ratio));
 for(let pass=0;pass<maxPasses&&indices.length/3>target;pass++){
  const edges=new Map(),adj=Array.from({length:n},()=>new Set()),incident=Array.from({length:n},()=>[]);
  for(let i=0;i<indices.length;i+=3){const tri=indices.slice(i,i+3);for(let j=0;j<3;j++){const a=tri[j],b=tri[(j+1)%3],c=tri[(j+2)%3];incident[a].push(i);adj[a].add(b);adj[b].add(a);const k=key(a,b);let e=edges.get(k);if(!e)edges.set(k,e={a:Math.min(a,b),b:Math.max(a,b),opp:[]});e.opp.push(c);}}
  for(const e of edges.values()){if(e.opp.length>2)return null;if(e.opp.length===1)locked[e.a]=locked[e.b]=1;}
  const candidates=[];for(const e of edges.values()){const {a,b,opp}=e;if(locked[a]||locked[b]||opp.length!==2)continue;const p=a*8,q=b*8,d=Math.hypot(v[p]-v[q],v[p+1]-v[q+1],v[p+2]-v[q+2]);if(!Number.isFinite(d)||d<=0)continue;const na=Math.hypot(v[p+3],v[p+4],v[p+5]),nb=Math.hypot(v[q+3],v[q+4],v[q+5]);if(!(na>0&&nb>0))continue;const angle=Math.acos(Math.max(-1,Math.min(1,(v[p+3]*v[q+3]+v[p+4]*v[q+4]+v[p+5]*v[q+5])/(na*nb))));if(angle>Math.acos(.98))continue;
   const common=[...adj[a]].filter(x=>adj[b].has(x));if(common.length!==2||!opp.every(x=>common.includes(x)))continue;
   const ab=Math.max(error[a],error[b]+d),ba=Math.max(error[b],error[a]+d);const normalAB=Math.max(normalError[a],normalError[b]+angle),normalBA=Math.max(normalError[b],normalError[a]+angle),limit=Math.PI/12;if(normalAB>limit&&normalBA>limit)continue;const keepA=normalAB<=limit&&(normalBA>limit||ab<=ba);candidates.push({...e,keep:keepA?a:b,remove:keepA?b:a,cost:keepA?ab:ba,normalCost:keepA?normalAB:normalBA});
  }
  candidates.sort((a,b)=>a.cost-b.cost||a.a-b.a||a.b-b.b);const touched=new Uint8Array(n),remap=new Int32Array(n).fill(-1);let count=0;
  for(const e of candidates){if(indices.length/3-count*2<=target)break;const {keep:k,remove:r,cost}=e;if(touched[k]||touched[r]||[...adj[k],...adj[r]].some(i=>touched[i]))continue;
   let ok=true;for(const i of incident[r]){const tri=indices.slice(i,i+3);if(tri.includes(k))continue;const a=area(v,...tri),b=area(v,...tri.map(x=>x===r?k:x));if(Math.sign(b)!==sign||Math.abs(b)<Math.abs(a)*.05){ok=false;break;}}
   if(!ok)continue;remap[r]=k;error[k]=cost;normalError[k]=e.normalCost;count++;touched[k]=touched[r]=1;for(const i of adj[k])touched[i]=1;for(const i of adj[r])touched[i]=1;
  }
  if(!count)break;const next=[];for(let i=0;i<indices.length;i+=3){const a=remap[indices[i]]<0?indices[i]:remap[indices[i]],b=remap[indices[i+1]]<0?indices[i+1]:remap[indices[i+1]],c=remap[indices[i+2]]<0?indices[i+2]:remap[indices[i+2]];if(a!==b&&b!==c&&a!==c)next.push(a,b,c);}indices=next;
 }
 if(indices.length>original.length*.75||!indices.length)return null;
 const map=new Map(),verts=[],ix=new Uint16Array(indices.length);let maxError=0;
 for(let i=0;i<indices.length;i++){const id=indices[i];if(!map.has(id)){map.set(id,map.size);verts.push(...v.subarray(id*8,id*8+8));maxError=Math.max(maxError,error[id]);}ix[i]=map.get(id);}
 for(const e of error)maxError=Math.max(maxError,e);
 const geometry={vertices:new Float32Array(verts),indices:ix,radius:g.radius};if(staticLODBytes(geometry)>=staticLODBytes(g)*.75||!(maxError>0))return null;
 return {geometry,error:maxError};
}
// Upper bound on linear transform amplification using induced matrix norms.
export function transformErrorScale(m){let one=0,inf=0;for(let i=0;i<3;i++){let row=0,col=0;for(let j=0;j<3;j++){row+=Math.abs(m[j*4+i]);col+=Math.abs(m[i*4+j]);}one=Math.max(one,col);inf=Math.max(inf,row);}return Math.sqrt(one*inf);}
// Conservative perspective displacement estimate for the corresponding
// geometry points, including off-axis projection and nearest view depth.
export function projectedErrorPixels(error,transform,bounds,snapshot,verticalOnly=false){
 if(!(error>0)||!(snapshot?.pixelScale>0)||!snapshot.forward||!snapshot.eye)return Infinity;
 const e=error*transformErrorScale(transform),half=bounds.high.map((x,i)=>(x-bounds.low[i])*.5),center=bounds.low.map((x,i)=>x+half[i]-snapshot.eye[i]),f=snapshot.forward;
 const depth=center.reduce((n,x,i)=>n+x*f[i],0),near=depth-half.reduce((n,x,i)=>n+x*Math.abs(f[i]),0);
 if(!Number.isFinite(e)||!Number.isFinite(near)||near<=0)return Infinity;
 const lateral=Math.hypot(...center.map((x,i)=>x-depth*f[i]))+Math.hypot(...half);
 // Regular grids have a vertical displacement only. Project that vector
 // directly rather than treating it as an arbitrary three-dimensional error.
 let depthError=e,perpendicularError=e;if(verticalOnly){const axis=[transform[4],transform[5],transform[6]],along=axis.reduce((n,x,i)=>n+x*f[i],0);depthError=Math.abs(along)*error;perpendicularError=Math.hypot(...axis.map((x,i)=>x-along*f[i]))*error;}
 return near>depthError?snapshot.pixelScale*(perpendicularError+lateral*depthError/near)/(near-depthError):Infinity;
}
export function useSimplifiedProxy(error,transform,bounds,snapshot,profile,wasProxy,verticalOnly=false){
 const threshold=profile==='performance'?3:profile==='quality'?1:2;
 return projectedErrorPixels(error,transform,bounds,snapshot,verticalOnly)<=threshold*(wasProxy?1.25:1);
}

// Regular heightfield LOD. The provider declares its sample lattice, not a
// distance policy. All levels retain the entire outer edge (positions, normals,
// UVs and edge segments), so adjacent regions may use independent levels.
// A regular-grid recipe retains only the first-level cell mask, counts and
// error. All levels share the original vertices; no cached variant meshes.
function gentleCell(x,z,n,emit){const a=z*n+x,b=a+n,c=b+n,d=c+1,e=d+1,f=b+2,h=a+2,i=a+1;emit(a,b,i);emit(b,c,d);emit(d,e,f);emit(f,h,i);emit(b,d,i);emit(d,f,i);}
function terrainTriangles(n,l,emit){const s=n-1;
 if(l.mask){let k=0;for(let z=0;z<s;z+=2)for(let x=0;x<s;x+=2){if(l.mask[k++])gentleCell(x,z,n,emit);else for(let j=z;j<z+2;j++)for(let i=x;i<x+2;i++){const a=j*n+i;emit(a,a+n,a+1);emit(a+1,a+n,a+n+1);}}return;}
 const stride=l.stride;for(let z=0;z<s;z+=stride)for(let x=0;x<s;x+=stride){const e=x+stride,f=z+stride,m=(z+stride/2)*n+x+stride/2,ring=[];
  for(let j=z;j<f;j+=x===0?1:stride)ring.push(j*n+x);
  for(let i=x;i<e;i+=f===s?1:stride)ring.push(f*n+i);
  for(let j=f;j>z;j-=e===s?1:stride)ring.push(j*n+e);
  for(let i=e;i>x;i-=z===0?1:stride)ring.push(z*n+i);
  for(let i=0;i<ring.length;i++)emit(m,ring[i],ring[(i+1)%ring.length]);
 }
}
export const terrainLevelBytes=l=>l.geometry?staticLODBytes(l.geometry):l.vertexCount*32+alignedBytes(l.indexCount*2);
export function materializeHeightfieldLOD(g,l){
 if(l.geometry)return l.geometry;
 const n=g.gridSize,vertices=new Float32Array(l.vertexCount*8),indices=new Uint16Array(l.indexCount),map=new Uint32Array(n*n);let count=0,k=0;
 const add=id=>{if(!map[id]){if(count>=l.vertexCount)throw Error('Terrain recipe vertex count mismatch');for(let j=0;j<8;j++)vertices[count*8+j]=g.vertices[id*8+j];map[id]=++count;}return map[id]-1;};
 terrainTriangles(n,l,(a,b,c)=>{if(k+3>indices.length)throw Error('Terrain recipe index count mismatch');indices[k++]=add(a);indices[k++]=add(b);indices[k++]=add(c);});
 if(count!==l.vertexCount||k!==indices.length)throw Error('Terrain recipe size mismatch');return {vertices,indices,radius:g.radius};
}
export function heightfieldLODs(g){
 if(!g)return g;const n=g.gridSize,v=g.vertices,ix=g.indices,s=n-1;
 if(!Number.isInteger(n)||n<5||n>129||s%4||!(v instanceof Float32Array)||v.length!==n*n*8||!(ix instanceof Uint16Array||ix instanceof Uint32Array)||ix.length!==s*s*6||!v.every(Number.isFinite))return g;
 const dx=v[8]-v[0],dz=v[n*8+2]-v[2];if(!(dx>0&&dz>0))return g;
 const low=[v[0],Infinity,v[2]],high=[v[s*8],-Infinity,v[s*n*8+2]];
 // Require an exact regular XZ lattice, affine UVs and the documented
 // diagonal convention. Unsupported layouts keep the original geometry.
 let k=0;for(let z=0;z<n;z++)for(let x=0;x<n;x++){
  const id=z*n+x,p=id*8;if(v[p]!==v[0]+x*dx||v[p+2]!==v[2]+z*dz)return g;
  for(let u=6;u<8;u++){const e=v[u]+x*(v[8+u]-v[u])+z*(v[n*8+u]-v[u]);if(Math.abs(e-v[p+u])>1e-5*Math.max(1,Math.abs(e)))return g;}
  low[1]=Math.min(low[1],v[p+1]);high[1]=Math.max(high[1],v[p+1]);
  if(x<s&&z<s){const a=id,b=a+1,c=a+n,d=c+1;if(ix[k++]!==a||ix[k++]!==c||ix[k++]!==b||ix[k++]!==b||ix[k++]!==c||ix[k++]!==d)return g;}
 }
 const lods=[];let previous=ix.length;
 const y=(x,z)=>v[(z*n+x)*8+1];
 const fineHeight=(x,z)=>{const i=Math.max(0,Math.min(s-1,Math.floor(x))),j=Math.max(0,Math.min(s-1,Math.floor(z))),u=x-i,w=z-j,a=y(i,j),b=y(i+1,j),c=y(i,j+1),d=y(i+1,j+1);return u+w<=1?a+(b-a)*u+(c-a)*w:d+(c-d)*(1-u)+(b-d)*(1-w);};
 const triangleError=(ai,bi,ci)=>{const a=[ai%n,Math.floor(ai/n)],b=[bi%n,Math.floor(bi/n)],c=[ci%n,Math.floor(ci/n)],[ax,az]=a,[bx,bz]=b,[cx,cz]=c,ay=y(ax,az),by=y(bx,bz)-ay,cy=y(cx,cz)-ay,ux=bx-ax,uz=bz-az,wx=cx-ax,wz=cz-az,det=ux*wz-uz*wx;let error=0;
  // The height difference is affine on each intersection of a coarse and
  // fine triangle. Its extrema occur at fine vertices inside the coarse
  // triangle or at crossings of coarse edges with x/z/x+z grid lines.
  const gx=(by*wz-cy*uz)/det,gz=(ux*cy-wx*by)/det;
  for(let z=Math.min(az,bz,cz);z<=Math.max(az,bz,cz);z++)for(let x=Math.min(ax,bx,cx);x<=Math.max(ax,bx,cx);x++){const px=x-ax,pz=z-az,u=(px*wz-pz*wx)/det,w=(ux*pz-uz*px)/det;if(u>=-1e-10&&w>=-1e-10&&u+w<=1+1e-10)error=Math.max(error,Math.abs(y(x,z)-(ay+gx*px+gz*pz)));}
  for(const [p,q] of [[a,b],[b,c],[c,a]]){const ex=q[0]-p[0],ez=q[1]-p[1],h=y(p[0],p[1]),dh=y(q[0],q[1])-h;for(const [start,delta] of [[p[0],ex],[p[1],ez],[p[0]+p[1],ex+ez]]){for(let k=Math.min(start,start+delta)+1;k<Math.max(start,start+delta);k++){const t=(k-start)/delta;error=Math.max(error,Math.abs(fineHeight(p[0]+ex*t,p[1]+ez*t)-(h+dh*t)));}}}return error;
 };
 // Count vertices without duplicating their attributes or retaining indices.
 // For the gentle level the error is already known from the selected cells.
 const build=(recipe,knownError)=>{const seen=new Uint8Array(n*n);let vertexCount=0,indexCount=0,error=knownError??0;const mark=id=>{if(!seen[id]){seen[id]=1;vertexCount++;}};
  terrainTriangles(n,recipe,(a,b,c)=>{if(knownError===undefined)error=Math.max(error,triangleError(a,b,c));mark(a);mark(b);mark(c);indexCount+=3;});
  const l={...recipe,vertexCount,indexCount,error:Math.max(error+1e-7,lods.at(-1)?.error??0)};
  if(indexCount>=previous||terrainLevelBytes(l)>=staticLODBytes(g))return;previous=indexCount;lods.push(l);
 };
 // Gentle first level: remove centers from the lowest-error 3/4 of the
 // 2x2 blocks, preserving every block edge.
 const cells=[];for(let z=0;z<s;z+=2)for(let x=0;x<s;x+=2){let error=0;gentleCell(x,z,n,(a,b,c)=>{error=Math.max(error,triangleError(a,b,c));});cells.push({id:cells.length,error});}
 cells.sort((a,b)=>a.error-b.error);const count=Math.floor(cells.length*.75),mask=new Uint8Array(cells.length);for(let k=0;k<count;k++)mask[cells[k].id]=1;
 build({mask},count?cells[count-1].error:0);
 for(const stride of [2,4])build({stride});
 return lods.length?{...g,heightfieldLOD:{low,high,lods}}:g;
}
