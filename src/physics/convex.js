import {dot,sub3 as sub,cross3 as cross} from '../core/math.js';
// Authored convex solid (closed triangulation), prepared once. Not an automatic hull generator.
import {cookTriangleMesh,meshShape} from './triangle-mesh.js';
const assets=new WeakSet(),EPS=1e-7;
export function cookConvex(positions,indices){
    if(!(positions instanceof Float32Array)||positions.length<12||positions.length%3||positions.length>64*3||!(indices instanceof Uint16Array||indices instanceof Uint32Array)||indices.length<12||indices.length%3||indices.length>124*3)throw Error('Convex requires 4–64 vertices and 4–124 triangular faces');
    const mesh=cookTriangleMesh(positions,indices,{maxTriangles:124}),vertices=Array.from({length:positions.length/3},(_,i)=>Array.from(mesh.vertices.subarray(i*3,i*3+3))),centroid=[0,1,2].map(j=>vertices.reduce((sum,v)=>sum+v[j],0)/vertices.length),planes=[],edges=new Map(),used=new Set();
    const extent=Math.max(...vertices.map(v=>Math.hypot(...sub(v,centroid))));const tol=Math.max(1e-8,extent*1e-6);
    for(let i=0;i<mesh.indices.length;i+=3){const ids=Array.from(mesh.indices.subarray(i,i+3)),[a,b,c]=ids.map(k=>vertices[k]);const raw=cross(sub(b,a),sub(c,a)),len=Math.hypot(...raw);let n=raw.map(v=>v/len);if(dot(n,sub(centroid,a))>0)n=n.map(v=>-v);
        const d=dot(n,a);if(d-dot(n,centroid)<=tol||vertices.some(v=>dot(n,v)-d>tol))throw Error('Convex mesh is not a non-degenerate convex solid');
        if(!planes.some(p=>dot(p.n,n)>1-1e-9&&Math.abs(p.d-d)<=tol))planes.push(Object.freeze({n:Object.freeze(n),d}));
        for(let j=0;j<3;j++){const u=ids[j],v=ids[(j+1)%3],key=u<v?`${u}:${v}`:`${v}:${u}`;edges.set(key,(edges.get(key)??0)+1);used.add(u);}
    }
    if(used.size!==vertices.length||vertices.length-edges.size+mesh.triangleCount!==2||[...edges.values()].some(n=>n!==2))throw Error('Convex mesh must be a closed manifold using all vertices');
    const asset=Object.freeze({mesh,planes:Object.freeze(planes),triangleCount:mesh.triangleCount,planeCount:planes.length,bytes:mesh.bytes+planes.length*32});assets.add(asset);return asset;
}
export function convexShape(asset,offset){if(!assets.has(asset))throw Error('Convex collider requires a cooked asset');return {...meshShape(asset.mesh,offset),convex:asset};}
// Plane clipping, including a ray origin already inside the solid.
function clip(p,d,planes,lo,hi){let n=[0,0,0];for(const plane of planes){const v=dot(plane.n,d),gap=plane.d-dot(plane.n,p);if(Math.abs(v)<EPS){if(gap<0)return null;continue;}const t=gap/v;if(v<0){if(t>lo){lo=t;n=plane.n;}}else hi=Math.min(hi,t);if(lo>hi)return null;}return {distance:lo,normal:Array.from(n)};}
export function rayConvex(o,d,s,max){return clip(sub(o,s.offset),d,s.convex.planes,0,max);}
// If the vertical segment intersects the solid, use a separating face for recovery.
// Exterior rounded contacts continue to use exact triangle surface distances.
export function convexInteriorCapsule(p,r,segment,s){const q=sub(p,s.offset);if(!clip(q,[0,1,0],s.convex.planes,-segment,segment))return null;let depth=Infinity,n=null;for(const plane of s.convex.planes){const d=plane.d-dot(plane.n,q)+Math.abs(plane.n[1])*segment+r;if(d<depth){depth=d;n=plane.n;}}return {distance:-Math.max(0,depth),normal:Array.from(n)};}
