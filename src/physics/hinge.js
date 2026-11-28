// One rotational DOF, for the sphere angular backend. Local axes and zero-angle
// reference vectors are expressed in the unscaled local frame of each body.
import {rotateOffset} from './angular.js';
import {cross3,dot,finite3 as validVector} from '../core/math.js';
import {anchorConstraint} from './anchor-joints.js';
const EPS=1e-8, SLOP=1e-4;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const unit=v=>validVector(v)&&Math.hypot(...v)>EPS?Array.from(v,x=>x/Math.hypot(...v)):null;
const perpendicular=n=>unit(cross3(n,Math.abs(n[0])<.8?[1,0,0]:[0,1,0]));
const tangent=(v,n)=>unit(Array.from(v,(x,i)=>x-dot(v,n)*n[i]));
export function hingeConstraint(physics,c){
    const h=anchorConstraint(physics,c);if(!h||!h.aa||h.b)return null; // First implementation: fixed support only.
    const axis=unit(c.j.axis??[0,0,1]),otherAxis=unit(c.j.connectedAxis??c.j.axis??[0,0,1]);if(!axis||!otherAxis)return null;
    const ref=c.j.referenceAxis===undefined?perpendicular(axis):validVector(c.j.referenceAxis)&&tangent(c.j.referenceAxis,axis);
    const otherRef=c.j.connectedReferenceAxis===undefined?perpendicular(otherAxis):validVector(c.j.connectedReferenceAxis)&&tangent(c.j.connectedReferenceAxis,otherAxis);
    const lo=c.j.minAngle??-Math.PI,hi=c.j.maxAngle??Math.PI;
    if(!ref||!otherRef||!Number.isFinite(lo)||!Number.isFinite(hi)||lo>hi||lo< -Math.PI||hi>Math.PI)return null;
    return {...h,axis,otherAxis,ref,otherRef,lo,hi,limited:lo> -Math.PI||hi<Math.PI};
}
function sample(h){
    const a=h.a.c.entity.transform.rotation,b=h.other.transform.rotation;
    const na=rotateOffset(a,h.axis),nb=rotateOffset(b,h.otherAxis),ra=rotateOffset(a,h.ref),rb=rotateOffset(b,h.otherRef);
    const cr=cross3(na,nb),s=Math.hypot(...cr),d=clamp(dot(na,nb),-1,1),alignment=Math.atan2(s,d);
    const axis=s>EPS?cr.map(x=>x/s):ra;
    const pa=tangent(ra,nb);const angle=pa?Math.atan2(dot(nb,cross3(rb,pa)),clamp(dot(rb,pa),-1,1)):0;
    return {axis,alignment,n:nb,angle};
}
function change(physics,h,n,value,position){
    if(Math.abs(value)<EPS)return;
    const e=h.a,rotation=e.c.entity.transform.rotation,r=rotateOffset(rotation,h.la),d=n.map(x=>x*value);
    // Keep the point anchor stationary when correcting angular DOFs. The same
    // swept translation path prevents a positional correction through scenery.
    if(position){physics.angular.rotate(e.rb,e.s.radius,d);const next=rotateOffset(rotation,h.la);physics.correctDynamic(e,r.map((x,i)=>x-next[i]));}
    else{const linear=cross3(d,r);for(let i=0;i<3;i++){e.rb.angularVelocity[i]+=d[i];e.rb.velocity[i]-=linear[i];}}
    if(e.rb.sleeping&&Math.hypot(...d)>.001)physics.wake(e.c.entity);
}
export function projectHinge(physics,h){
    let s=sample(h);if(s.alignment>SLOP)change(physics,h,s.axis,Math.min(.25,s.alignment*.85),true);
    if(!h.limited)return;
    s=sample(h);const error=s.angle-clamp(s.angle,h.lo,h.hi);
    if(Math.abs(error)>SLOP)change(physics,h,s.n,-clamp(error*.85,-.25,.25),true);
}
export function solveHingeVelocity(physics,h){
    const s=sample(h),v=h.a.rb.angularVelocity.map((x,i)=>x-(h.b?.rb.angularVelocity[i]??0)),spin=dot(v,s.n);
    const lateral=v.map((x,i)=>x-spin*s.n[i]),speed=Math.hypot(...lateral);
    if(speed>EPS)change(physics,h,lateral.map(x=>x/speed),-speed,false);
    if(h.limited&&(h.lo===h.hi||s.angle>=h.hi-SLOP&&spin>0||s.angle<=h.lo+SLOP&&spin<0))change(physics,h,s.n,-spin,false);
}
export function hingeError(h){const s=sample(h);return {alignment:s.alignment,angle:s.angle,limit:h.limited?Math.max(0,h.lo-s.angle,s.angle-h.hi):0};}
