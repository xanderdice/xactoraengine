// Immutable triangulated 2D blend space. Complete rectangular grids or a
// five-point cardinal cross; fixed topology and convex boundary, no extrapolation.
const spaces=new WeakMap();
export function createBlendTree2D({parameters=['moveX','moveY'],points}={}){
 if(!Array.isArray(parameters)||parameters.length!==2||new Set(parameters).size!==2||parameters.some(p=>typeof p!=='string'||!p)||!Array.isArray(points)||points.length<4||points.length>64)throw Error('Invalid 2D blend tree');
 const p=points.map(q=>{if(!Number.isFinite(q?.x)||!Number.isFinite(q?.y)||!(typeof q.clip==='string'&&q.clip||Number.isInteger(q.clip)&&q.clip>=0))throw Error('Invalid 2D blend point');return Object.freeze({x:q.x,y:q.y,clip:q.clip});}).sort((a,b)=>a.y-b.y||a.x-b.x);
 const xs=[...new Set(p.map(q=>q.x))],ys=[...new Set(p.map(q=>q.y))].sort((a,b)=>a-b);xs.sort((a,b)=>a-b);
 const dx=xs.at(-1)-xs[0],dy=ys.at(-1)-ys[0];if(!Number.isFinite(dx)||!Number.isFinite(dy)||dx<=0||dy<=0)throw Error('Invalid 2D bounds');
 const map=new Map(p.map((q,i)=>[`${q.x}:${q.y}`,i]));if(map.size!==p.length)throw Error('Duplicate 2D point');
 const at=(x,y)=>map.get(`${xs[x]}:${ys[y]}`),tri=[];
 if(xs.length*ys.length===p.length){for(let y=0;y<ys.length-1;y++)for(let x=0;x<xs.length-1;x++){const a=at(x,y),b=at(x+1,y),c=at(x,y+1),d=at(x+1,y+1);tri.push([a,b,d],[a,d,c]);}}
 else if(p.length===5&&xs.length===3&&ys.length===3&&[[1,1],[0,1],[1,0],[2,1],[1,2]].every(([x,y])=>at(x,y)!==undefined)){const c=at(1,1),ring=[at(0,1),at(1,0),at(2,1),at(1,2)];for(let i=0;i<4;i++)tri.push([c,ring[i],ring[(i+1)%4]]);}
 else throw Error('2D blend tree requires a complete grid or cardinal cross');
 // Normalize using one common scale so outside projection preserves axis units.
 const scale=Math.max(dx,dy),coords=p.map(q=>[(q.x-xs[0])/scale,(q.y-ys[0])/scale]);
 const triangles=tri.map(ids=>{const [a,b,c]=ids.map(i=>coords[i]),u=[b[0]-a[0],b[1]-a[1]],v=[c[0]-a[0],c[1]-a[1]],det=u[0]*v[1]-u[1]*v[0];if(Math.abs(det)<1e-12)throw Error('Degenerate 2D triangle');return {ids,a,u,v,det};});
 const edges=new Map();for(const ids of tri)for(let i=0;i<3;i++){const a=ids[i],b=ids[(i+1)%3],key=a<b?`${a}:${b}`:`${b}:${a}`;if(edges.has(key))edges.delete(key);else edges.set(key,[a,b]);}
 const space=Object.freeze({parameters:Object.freeze([...parameters]),points:Object.freeze(p),dimension:2});spaces.set(space,{triangles,edges:[...edges.values()],coords,x:xs[0],y:ys[0],scale});return space;
}
export const isBlendTree2D=tree=>spaces.has(tree);
export function blendSpaceWeights(tree,x,y){const s=spaces.get(tree);if(!s||!Number.isFinite(x)||!Number.isFinite(y))throw Error('Invalid 2D blend sample');x=(x-s.x)/s.scale;y=(y-s.y)/s.scale;if(!Number.isFinite(x)||!Number.isFinite(y)||Math.max(Math.abs(x),Math.abs(y))>1e12)throw Error('Invalid normalized blend sample');
 const result=(ids,w)=>{const pairs=ids.map((id,i)=>({id,weight:Math.max(0,w[i])})).filter(q=>q.weight>1e-12).sort((a,b)=>a.id-b.id),sum=pairs.reduce((n,q)=>n+q.weight,0);return pairs.map(q=>({point:tree.points[q.id],weight:q.weight/sum}));};
 for(const {ids,a,u,v,det} of s.triangles){const px=x-a[0],py=y-a[1],b=(px*v[1]-py*v[0])/det,c=(u[0]*py-u[1]*px)/det,aWeight=1-b-c;if(aWeight>=-1e-12&&b>=-1e-12&&c>=-1e-12)return result(ids,[aWeight,b,c]);}
 let best=null,dist=Infinity;for(const ids of s.edges){const [a,b]=ids.map(i=>s.coords[i]),dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy))),d=Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy);if(!best||d<dist){dist=d;best={ids,t};}}
 return result(best.ids,[1-best.t,best.t]);
}
