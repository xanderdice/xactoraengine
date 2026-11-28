// Opt-in angular motion for spheres only: rotation cannot change their collision shape.
// World-space torque, solid sphere I=2/5*m*r². No contact-derived angular impulses yet.
import {cross3,finite3 as validVector,multiplyQuat as mul} from '../core/math.js';
export {cross3,finite3 as validVector} from '../core/math.js';
export function fromEuler(r){const [x,y,z]=Array.from(r,v=>v*.5),cx=Math.cos(x),sx=Math.sin(x),cy=Math.cos(y),sy=Math.sin(y),cz=Math.cos(z),sz=Math.sin(z);return [sx*cy*cz-cx*sy*sz,cx*sy*cz+sx*cy*sz,cx*cy*sz-sx*sy*cz,cx*cy*cz+sx*sy*sz];}
function euler(q){const [x,y,z,w]=q,s=2*(w*y-z*x);if(Math.abs(s)>=1-1e-10)return [0,Math.sign(s)*Math.PI/2,Math.atan2(2*(w*z-x*y),1-2*(x*x+z*z))];return [Math.atan2(2*(w*x+y*z),1-2*(x*x+y*y)),Math.asin(Math.max(-1,Math.min(1,s))),Math.atan2(2*(w*z+x*y),1-2*(y*y+z*z))];}
// Local anchors are metre offsets, not mesh-space coordinates; ignore visual scale.
export function rotateOffset(rotation,offset){const q=fromEuler(rotation),u=q.slice(0,3),t=cross3(u,offset).map(x=>2*x),v=cross3(u,t);return offset.map((x,i)=>x+q[3]*t[i]+v[i]);}
export class SphereAngular {
    constructor(){this.states=new WeakMap();}
    state(rb,radius){let s=this.states.get(rb);if(!s){s={q:fromEuler(rb.entity.transform.rotation),last:Array.from(rb.entity.transform.rotation),torque:[0,0,0]};this.states.set(rb,s);}const mass=Number.isFinite(rb.mass)?Math.max(.0001,rb.mass):1;s.invI=1/(.4*mass*radius*radius);if(!validVector(rb.angularVelocity))rb.angularVelocity=[0,0,0];return s;}
    apply(rb,radius,value,impulse){if(!validVector(value))throw Error('Invalid torque or angular impulse');const s=this.state(rb,radius);for(let i=0;i<3;i++)if(impulse)rb.angularVelocity[i]+=value[i]*s.invI;else s.torque[i]+=value[i];}
    advance(rb,s,delta,maxAngle=Infinity){const t=rb.entity.transform;if(!s.last.every((x,i)=>x===t.rotation[i]))s.q=fromEuler(t.rotation);
        const speed=Math.hypot(...delta);if(speed>1e-9){const a=Math.min(speed,maxAngle)*.5,k=Math.sin(a)/speed,q=mul([delta[0]*k,delta[1]*k,delta[2]*k,Math.cos(a)],s.q),norm=Math.hypot(...q);s.q=q.map(x=>x/norm);t.setRotation(...euler(s.q));}s.last=Array.from(t.rotation);
    }
    rotate(rb,radius,delta){this.advance(rb,this.state(rb,radius),delta,.25);}
    step(rb,radius,dt){const s=this.state(rb,radius),v=rb.angularVelocity;
        const damping=Number.isFinite(rb.angularDamping)?Math.max(0,rb.angularDamping):.05,f=Math.exp(-damping*dt);
        for(let i=0;i<3;i++){v[i]=(v[i]+s.torque[i]*s.invI*dt)*f;s.torque[i]=0;}
        this.advance(rb,s,v.map(x=>x*dt));
    }
}
