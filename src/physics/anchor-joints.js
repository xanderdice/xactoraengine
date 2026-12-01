// Point constraints with sphere angular DOFs. Reuse the same collision-safe translation path.
import {cross3,dot,finite3 as validVector} from '../core/math.js';
import {rotateOffset} from './angular.js';
const ZERO=[0,0,0],AXES=[[1,0,0],[0,1,0],[0,0,1]],EPS=1e-8;
const nonzero=v=>Math.hypot(...v)>EPS;
const supports=e=>e?.rb.angular===true&&e.c.type==='sphere'&&Number.isFinite(e.s.radius)&&e.s.radius>0;
export function anchorConstraint(physics,c){
    const {j,a,b}=c,la=j.anchor??ZERO,lb=j.connectedAnchor??ZERO;
    if(a.c.actant.transform.matrixOverride||c.other.transform.matrixOverride||!validVector(la)||!validVector(lb)||nonzero(la)&&!supports(a)||b&&nonzero(lb)&&!supports(b))return null;
    if(j.type==='spring'&&(!Number.isFinite(j.length)||j.length<0||!Number.isFinite(j.stiffness??30)||(j.stiffness??30)<0||!Number.isFinite(j.damping??5)||(j.damping??5)<0))return null;
    return {...c,la:Array.from(la),lb:Array.from(lb),aa:supports(a)?physics.angular.state(a.rb,a.s.radius).invI:0,ab:supports(b)?physics.angular.state(b.rb,b.s.radius).invI:0};
}
function sample(c){const ra=rotateOffset(c.a.c.actant.transform.rotation,c.la),rb=rotateOffset(c.other.transform.rotation,c.lb),q=c.b?.s.center??c.other.transform.position,p=c.a.s.center;return {ra,rb,d:p.map((x,i)=>x+ra[i]-q[i]-rb[i])};}
function axisMass(c,s,n){const ja=cross3(s.ra,n),jb=cross3(s.rb,n);return {ja,jb,k:c.ia+c.ib+c.aa*dot(ja,ja)+c.ab*dot(jb,jb)};}
function relativeSpeed(c,s,n){const va=c.a.rb.velocity,vb=c.b?.rb.velocity??ZERO,wa=c.aa?cross3(c.a.rb.angularVelocity,s.ra):ZERO,wb=c.ab?cross3(c.b.rb.angularVelocity,s.rb):ZERO;return dot(va.map((x,i)=>x+wa[i]-vb[i]-wb[i]),n);}
function impulse(physics,c,n,m,value){if(Math.abs(value)<EPS)return;for(const [e,inv,ii,j,sign] of [[c.a,c.ia,c.aa,m.ja,1],[c.b,c.ib,c.ab,m.jb,-1]]){if(!e)continue;for(let i=0;i<3;i++){e.rb.velocity[i]+=n[i]*value*inv*sign;if(ii)e.rb.angularVelocity[i]+=j[i]*value*ii*sign;}if(e.rb.sleeping&&Math.abs(value)*Math.max(inv,ii*Math.hypot(...j))>.001)physics.wake(e.c.actant);}}
export function projectBall(physics,c){for(let i=0;i<3;i++){const s=sample(c),n=AXES[i],error=s.d[i];if(Math.abs(error)<.0001)continue;const m=axisMass(c,s,n),value=-Math.max(-.15,Math.min(.15,error*.85))/m.k;
    for(const [e,inv,ii,j,sign] of [[c.a,c.ia,c.aa,m.ja,1],[c.b,c.ib,c.ab,m.jb,-1]]){if(!e)continue;physics.correctDynamic(e,n.map(x=>x*value*inv*sign));if(ii){const d=j.map(x=>x*value*ii*sign);physics.angular.rotate(e.rb,e.s.radius,d);if(e.rb.sleeping&&Math.hypot(...d)>.001)physics.wake(e.c.actant);}}
}}
export function solveBallVelocity(physics,c){const s=sample(c);for(const n of AXES){const m=axisMass(c,s,n);impulse(physics,c,n,m,-relativeSpeed(c,s,n)/m.k);}}
// Backward-Euler spring impulse, bounded by effective mass and damping; evaluated once/tick.
export function solveSpring(physics,c,dt){const s=sample(c),l=Math.hypot(...s.d),n=l>EPS?s.d.map(x=>x/l):AXES[0],m=axisMass(c,s,n),v=relativeSpeed(c,s,n),k=c.j.stiffness??30,b=c.j.damping??5;
    const factor=b+k*dt,lambda=-dt*(k*(l-c.j.length)+factor*v)/(1+dt*m.k*factor);if(Number.isFinite(lambda))impulse(physics,c,n,m,lambda);
}
export function anchorError(c){const l=Math.hypot(...sample(c).d);return c.j.type==='spring'?Math.abs(l-c.j.length):l;}
