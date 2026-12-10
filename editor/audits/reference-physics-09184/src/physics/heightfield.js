import {convexInteriorCapsule} from './convex.js';
// World-space tiled heightfield: one float per sample, implicit triangles, no per-face objects retained.
import {add3 as add,dot,sub3 as sub,cross3 as cross} from '../core/math.js';
import {bounds} from './spatial.js';
import {meshTriangles} from './triangle-mesh.js';
const EPS=1e-8;
const unit=a=>{const n=Math.hypot(...a);return n>EPS?a.map(v=>v/n):[0,1,0];};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function makeHeightfield(x,z,size,data,maxSamples=66049){
    const {width,depth,heights}=data;
    if(!Number.isInteger(width)||!Number.isInteger(depth)||width<2||depth<2||width*depth>maxSamples||!(heights instanceof Float32Array)||heights.length!==width*depth)throw Error('Invalid heightfield payload');
    let min=Infinity,max=-Infinity;for(const v of heights){if(!Number.isFinite(v))throw Error('Invalid height sample');min=Math.min(min,v);max=Math.max(max,v);}
    // Own exactly one compact array; callers may reuse their input buffer.
    return {heightfield:true,width,depth,heights:heights.slice(),x:x*size,z:z*size,dx:size/(width-1),dz:size/(depth-1),center:[(x+.5)*size,(min+max)/2,(z+.5)*size],half:[size/2,(max-min)/2,size/2]};
}
function* triangles(s,b,o=null,d=null,max=Infinity){
    if(s.trimesh){yield* meshTriangles(s,b,o,d,max);return;}
    if(b.max[0]<s.x||b.min[0]>s.x+s.dx*(s.width-1)||b.max[2]<s.z||b.min[2]>s.z+s.dz*(s.depth-1))return;
    // Include adjacent cells at exact grid boundaries.
    const x0=clamp(Math.floor((b.min[0]-s.x)/s.dx-EPS),0,s.width-2),x1=clamp(Math.floor((b.max[0]-s.x)/s.dx+EPS),0,s.width-2);
    const z0=clamp(Math.floor((b.min[2]-s.z)/s.dz-EPS),0,s.depth-2),z1=clamp(Math.floor((b.max[2]-s.z)/s.dz+EPS),0,s.depth-2);
    const v=(x,z)=>[s.x+x*s.dx,s.heights[z*s.width+x],s.z+z*s.dz];
    for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
        const a=v(x,z),b0=v(x+1,z),c=v(x,z+1),d=v(x+1,z+1);
        for(const t of [[a,c,b0],[b0,c,d]])if(Math.min(...t.map(v=>v[1]))<=b.max[1]+EPS&&Math.max(...t.map(v=>v[1]))>=b.min[1]-EPS)yield t;
    }
}
export function rayTriangle(o,d,t,max){const [a,b,c]=t,e=sub(b,a),f=sub(c,a),p=cross(d,f),det=dot(e,p);if(Math.abs(det)<EPS)return null;const q=sub(o,a),u=dot(q,p)/det;if(u< -EPS||u>1+EPS)return null;const r=cross(q,e),v=dot(d,r)/det;if(v< -EPS||u+v>1+EPS)return null;const distance=dot(f,r)/det;if(distance< -EPS||distance>max)return null;return {distance:Math.max(0,distance),normal:unit(cross(e,f))};}
export function rayHeightfield(o,d,s,max){const end=Number.isFinite(max)?max:Infinity;const b=Number.isFinite(end)?bounds(Array.from(o),[0,0,0],Array.from(d,v=>v*end)):bounds(s.center,s.half);let best=null;for(const t of triangles(s,b,Array.from(o),d,end)){const h=rayTriangle(o,d,t,end);if(h&&(!best||h.distance<best.distance)){if(s.trimesh&&dot(h.normal,d)>0)h.normal=h.normal.map(v=>-v);best=h;}}return best;}
// Closest point on a triangle, including edge and vertex Voronoi regions.
function closestTriangle(p,[a,b,c]){const ab=sub(b,a),ac=sub(c,a),ap=sub(p,a),d1=dot(ab,ap),d2=dot(ac,ap);if(d1<=0&&d2<=0)return a;const bp=sub(p,b),d3=dot(ab,bp),d4=dot(ac,bp);if(d3>=0&&d4<=d3)return b;const vc=d1*d4-d3*d2;if(vc<=0&&d1>=0&&d3<=0)return add(a,ab,d1/(d1-d3));const cp=sub(p,c),d5=dot(ab,cp),d6=dot(ac,cp);if(d6>=0&&d5<=d6)return c;const vb=d5*d2-d1*d6;if(vb<=0&&d2>=0&&d6<=0)return add(a,ac,d2/(d2-d6));const va=d3*d6-d5*d4;if(va<=0&&d4-d3>=0&&d5-d6>=0)return add(b,sub(c,b),(d4-d3)/(d4-d3+d5-d6));const inv=1/(va+vb+vc);return add(add(a,ab,vb*inv),ac,vc*inv);}
function closestSegments(p,q,a,b){const d=sub(q,p),e=sub(b,a),r=sub(p,a),aa=dot(d,d),ee=dot(e,e),f=dot(e,r);let s=0,t=0;if(aa<=EPS&&ee<=EPS)return [p,a];if(aa<=EPS)t=clamp(f/ee,0,1);else{const c=dot(d,r);if(ee<=EPS)s=clamp(-c/aa,0,1);else{const g=dot(d,e),den=aa*ee-g*g;if(Math.abs(den)>EPS)s=clamp((g*f-c*ee)/den,0,1);t=(g*s+f)/ee;if(t<0){t=0;s=clamp(-c/aa,0,1);}else if(t>1){t=1;s=clamp((g-c)/aa,0,1);}}}return [add(p,d,s),add(a,e,t)];}
function triangleCapsule(p,r,segment,t,twoSided=false){const a=add(p,[0,1,0],-segment),b=add(p,[0,1,0],segment),n=unit(cross(sub(t[1],t[0]),sub(t[2],t[0])));if(segment>0&&rayTriangle(a,[0,1,0],t,2*segment))return {distance:-r,normal:twoSided&&dot(sub(p,t[0]),n)<0?n.map(v=>-v):n};let best=Infinity,normal=n;const check=(u,v)=>{const d=sub(u,v),len=Math.hypot(...d);if(len<best){best=len;normal=len>EPS?d.map(x=>x/len):n;}};check(a,closestTriangle(a,t));if(segment>0){check(b,closestTriangle(b,t));for(let i=0;i<3;i++)check(...closestSegments(a,b,t[i],t[(i+1)%3]));}return {distance:best-r,normal};}
export function heightfieldDistance(p,r,segment,s,skin=0){if(s.convex){const interior=convexInteriorCapsule(p,r,segment,s);if(interior)return interior;}let best={distance:Infinity,normal:[0,1,0]};for(const t of triangles(s,bounds(p,[r+skin,r+segment+skin,r+skin]))){const h=triangleCapsule(p,r,segment,t,s.trimesh);if(h.distance<best.distance)best=h;}return best;}
export function sweepHeightfieldCapsule(p,r,segment,d,s,skin=0){let best=null;const h=[r+skin,r+segment+skin,r+skin];for(const t of triangles(s,bounds(p,h,d))){let f=0;for(let i=0;i<32;i++){const hit=triangleCapsule(add(p,d,f),r,segment,t,s.trimesh),approach=-dot(d,hit.normal);if(approach<=EPS)break;if(hit.distance<=skin+1e-6||i===31){if(!best||f<best.fraction)best={fraction:f,normal:hit.normal};break;}f+=(hit.distance-skin)/approach;if(f>1||best&&f>=best.fraction)break;}}return best;}
// Continuous separating-axis test: moving AABB versus a static triangle.
function sweepTriangleBox(p,h,d,t){const e=[sub(t[1],t[0]),sub(t[2],t[1]),sub(t[0],t[2])],basis=[[1,0,0],[0,1,0],[0,0,1]],axes=[...basis,cross(e[0],e[1]),...e.flatMap(v=>basis.map(w=>cross(v,w)))];let enter=-Infinity,exit=Infinity,normal=null;for(const raw of axes){if(Math.hypot(...raw)<EPS)continue;const a=unit(raw),r=dot(h,a.map(Math.abs)),v=dot(d,a),q=dot(p,a),projections=t.map(x=>dot(x,a)),lo=Math.min(...projections)-r,hi=Math.max(...projections)+r;if(Math.abs(v)<EPS){if(q<lo-EPS||q>hi+EPS)return null;continue;}let f=(lo-q)/v,g=(hi-q)/v,n=a.map(x=>-x);if(f>g){[f,g]=[g,f];n=a;}if(f>enter){enter=f;normal=n;}exit=Math.min(exit,g);if(enter>exit+EPS)return null;}if(!normal||enter< -EPS||enter>1||exit<0)return null;return {fraction:Math.max(0,enter),normal};}
export function sweepHeightfieldBox(p,h,d,s){let best=null;for(const t of triangles(s,bounds(p,h,d))){const hit=sweepTriangleBox(p,h,d,t);if(hit&&(!best||hit.fraction<best.fraction))best=hit;}return best;}
