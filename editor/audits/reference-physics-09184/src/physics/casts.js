import {obbCapsuleDistance,sweepBoxOBB} from './oriented-box.js';
const EPS=1e-7;
import {dot,add3 as add} from '../core/math.js';
export {dot,add3 as add} from '../core/math.js';
// Sweep an axis-aligned box against another. Contacts that are tangent or separating do not block.
export function sweepBox(p,half,delta,s,out=null){
    if(s.obb)return sweepBoxOBB(p,half,delta,s);
    let enter=-Infinity,exit=Infinity,axis=-1,sign=0;
    const center=s.center,targetHalf=s.half;
    for(let i=0;i<3;i++){
        const lo=center[i]-targetHalf[i]-half[i],hi=center[i]+targetHalf[i]+half[i],v=delta[i];
        if(Math.abs(v)<EPS){if(p[i]<=lo+EPS||p[i]>=hi-EPS)return null;continue;}
        let a=(lo-p[i])/v,b=(hi-p[i])/v,n=-1;if(a>b){const swap=a;a=b;b=swap;n=1;}
        if(a>enter){enter=a;axis=i;sign=n;}exit=Math.min(exit,b);if(enter>exit)return null;
    }
    // Contact tolerance is a distance in metres, not a fraction of this tick's
    // travel. Otherwise slow gravity steps can miss a float32-rounded contact.
    if(axis<0||enter>1||exit<0||enter<0&&-enter*Math.abs(delta[axis])>EPS)return null;
    const normal=out?out.normal:[0,0,0];normal[0]=axis===0?sign:0;normal[1]=axis===1?sign:0;normal[2]=axis===2?sign:0;
    const fraction=Math.max(0,enter);if(out){out.fraction=fraction;return out;}return {fraction,normal};
}
// Signed distance from an upright capsule to an AABB or sphere. The capsule's
// vertical segment expands the target along Y; rounded corners retain their normals.
export function capsuleDistance(p,r,segment,s,scratch=null){
    if(s.obb)return obbCapsuleDistance(p,r,segment,s);
    // Character dispatch also passes a skin argument to both distance functions.
    if(!scratch?.h)scratch=null;
    const h=scratch?scratch.h:[0,0,0];
    h[0]=s.radius!=null?0:s.half[0];h[1]=s.radius!=null?segment:s.half[1]+segment;h[2]=s.radius!=null?0:s.half[2];
    const q=scratch?scratch.q:p.map((v,i)=>v-s.center[i]);
    const d=scratch?scratch.d:q.map((v,i)=>v-Math.max(-h[i],Math.min(h[i],v)));
    if(scratch)for(let i=0;i<3;i++){q[i]=p[i]-s.center[i];d[i]=q[i]-Math.max(-h[i],Math.min(h[i],q[i]));}
    const len=Math.hypot(...d),radius=r+(s.radius??0);
    if(len>EPS){
        const normal=scratch?scratch.normal:d.map(v=>v/len);
        if(scratch){for(let i=0;i<3;i++)normal[i]=d[i]/len;scratch.distance=len-radius;return scratch;}
        return {distance:len-radius,normal};
    }
    let axis=0;for(let i=1;i<3;i++)if(h[i]-Math.abs(q[i])<h[axis]-Math.abs(q[axis]))axis=i;
    const normal=scratch?scratch.normal:[0,0,0];normal.fill(0);normal[axis]=q[axis]<0?-1:1;
    const distance=-(h[axis]-Math.abs(q[axis]))-radius;if(scratch){scratch.distance=distance;return scratch;}return {distance,normal};
}
// Conservative advancement using supporting planes of a convex rounded box.
export function sweepCapsule(p,r,segment,delta,s,skin=0){
    let t=0;
    for(let i=0;i<32;i++){
        const h=capsuleDistance(add(p,delta,t),r,segment,s),approach=-dot(delta,h.normal);
        if(approach<=EPS)return null;
        if(h.distance<=skin+1e-6)return {fraction:t,normal:h.normal};
        t+=(h.distance-skin)/approach;if(t>1)return null;
    }
    // Conservative fallback: do not advance beyond the last certified free position.
    const h=capsuleDistance(add(p,delta,t),r,segment,s);return {fraction:Math.min(t,1),normal:h.normal};
}
