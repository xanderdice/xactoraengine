import {dot,sub3 as sub,cross3 as cross} from '../core/math.js';
// Opt-in static OBB. AABB is retained only for broadphase. World axes are orthonormal.
const EPS=1e-8;
const basis=[[1,0,0],[0,1,0],[0,0,1]];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const toLocal=(v,s)=>s.axes.map(a=>dot(v,a));
const toWorld=(v,s)=>basis.map((_,i)=>s.axes.reduce((n,a,j)=>n+a[i]*v[j],0));
export function orientedBoxShape(m,h=[.5,.5,.5]){
    const columns=[0,4,8].map(i=>[m[i],m[i+1],m[i+2]]),scale=columns.map(a=>Math.hypot(...a));
    if(h.length!==3||!Array.from(h).every(v=>Number.isFinite(v)&&v>0)||scale.some(v=>!Number.isFinite(v)||v<EPS))throw Error('Invalid OBB dimensions');
    const axes=columns.map((a,i)=>a.map(v=>v/scale[i]));
    if(Math.abs(dot(axes[0],axes[1]))>1e-5||Math.abs(dot(axes[0],axes[2]))>1e-5||Math.abs(dot(axes[1],axes[2]))>1e-5)throw Error('OBB does not support sheared transforms');
    const localHalf=Array.from(h,(v,i)=>v*scale[i]),half=basis.map((_,i)=>axes.reduce((n,a,j)=>n+Math.abs(a[i])*localHalf[j],0));
    return {obb:true,axes,localHalf,center:[m[12],m[13],m[14]],half};
}
export function rayOBB(origin,dir,s,max){
    const p=toLocal(sub(origin,s.center),s),d=toLocal(dir,s);let near=0,far=max,n=[0,0,0];
    for(let i=0;i<3;i++){const h=s.localHalf[i];if(Math.abs(d[i])<EPS){if(Math.abs(p[i])>h)return null;continue;}let a=(-h-p[i])/d[i],b=(h-p[i])/d[i],sign=-1;if(a>b){[a,b]=[b,a];sign=1;}if(a>near){near=a;n=[0,0,0];n[i]=sign;}far=Math.min(far,b);if(near>far)return null;}
    return {distance:near,normal:toWorld(n,s)};
}
// Exact segment-to-box exterior distance: squared distance is piecewise quadratic.
// Inside, use the minimum separating projection of the segment-expanded box.
export function obbCapsuleDistance(p,r,segment,s){
    const q=toLocal(sub(p,s.center),s),v=toLocal([0,1,0],s),h=s.localHalf;
    const cuts=[-segment,segment];for(let i=0;i<3;i++)if(Math.abs(v[i])>EPS)for(const side of [-1,1]){const t=(side*h[i]-q[i])/v[i];if(t> -segment&&t<segment)cuts.push(t);}
    cuts.sort((a,b)=>a-b);let best=Infinity,normal=null;
    const check=t=>{const d=q.map((a,i)=>{const x=a+v[i]*t;return x-clamp(x,-h[i],h[i]);}),l=dot(d,d);if(l<best){best=l;normal=d;}};
    for(let j=0;j<cuts.length;j++){check(cuts[j]);if(j===0)continue;const a=cuts[j-1],b=cuts[j],mid=(a+b)/2;let aa=0,ab=0;
        for(let i=0;i<3;i++){const x=q[i]+mid*v[i];if(Math.abs(x)<=h[i])continue;aa+=v[i]*v[i];ab+=v[i]*(q[i]-Math.sign(x)*h[i]);}if(aa>EPS)check(clamp(-ab/aa,a,b));}
    if(best>EPS*EPS){const l=Math.sqrt(best);return {distance:l-r,normal:toWorld(normal.map(x=>x/l),s)};}
    let depth=Infinity,axis=[0,1,0];for(const raw of [...basis,...basis.map(a=>cross(a,v))]){const len=Math.hypot(...raw);if(len<EPS)continue;const a=raw.map(x=>x/len),projection=dot(q,a),overlap=dot(h,a.map(Math.abs))+segment*Math.abs(dot(v,a))-Math.abs(projection);if(overlap<depth){depth=overlap;axis=a.map(x=>x*(projection<0?-1:1));}}
    return {distance:-Math.max(0,depth)-r,normal:toWorld(axis,s)};
}
// Swept SAT: AABB moving against static OBB, 15 separating axes.
function* axesFor(s){yield* basis;yield* s.axes;for(const a of basis)for(const b of s.axes){const c=cross(a,b),len=Math.hypot(...c);if(len>EPS)yield c.map(x=>x/len);}}
function radius(h,a,s){return dot(h,a.map(Math.abs))+s.axes.reduce((n,b,i)=>n+s.localHalf[i]*Math.abs(dot(a,b)),0);}
export function overlapBoxOBB(p,h,s){const q=sub(p,s.center);for(const a of axesFor(s))if(Math.abs(dot(q,a))>radius(h,a,s)+EPS)return false;return true;}
export function sweepBoxOBB(p,h,d,s){
    const q=sub(p,s.center);let enter=-Infinity,exit=Infinity,normal=null;
    for(const a of axesFor(s)){const R=radius(h,a,s),x=dot(q,a),v=dot(d,a);if(Math.abs(v)<EPS){if(Math.abs(x)>=R-EPS)return null;continue;}
        let t=(-R-x)/v,u=(R-x)/v,n=a.map(x=>-x);if(t>u){[t,u]=[u,t];n=a;}if(t>enter){enter=t;normal=n;}exit=Math.min(exit,u);if(enter>exit+EPS)return null;}
    return normal&&enter>=-EPS&&enter<=1&&exit>=0?{fraction:Math.max(0,enter),normal}:null;
}
