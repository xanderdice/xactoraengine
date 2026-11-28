// Centre and local-anchor constraints. Position corrections use the existing static/streaming sweeps.
import {dot} from '../core/math.js';
import {anchorConstraint,projectBall,solveBallVelocity,solveSpring,anchorError} from './anchor-joints.js';
import {hingeConstraint,projectHinge,solveHingeVelocity,hingeError} from './hinge.js';
const EPS=1e-7;
export class JointSolver {
    constructor(){this.iterations=6;}
    solve(physics,entries,joints,dt){
        const stats=physics.stats;stats.joints=0;stats.jointIterations=0;stats.jointMaxError=0;stats.jointsSkipped=0;stats.ballJoints=0;stats.springJoints=0;stats.springMaxDeviation=0;stats.hingeJoints=0;stats.hingeAxisError=0;stats.hingeLimitError=0;
        if(!joints.length)return;
        const byEntity=new Map(entries.map(e=>[e.c.entity,e])),constraints=[],balls=[],springs=[],hinges=[];
        for(const j of joints){
            const a=byEntity.get(j.entity),other=j.connected,b=byEntity.get(other);
            const otherBody=other?.getComponent?.('rigidbody');
            if(!a||!other?.active||other.world!==physics.world||other===j.entity||other.parent!==physics.world.root||other.getComponent('character')?.enabled||(!b&&otherBody?.enabled&&otherBody.type!=='static')||!['distance','rope','ball','spring','hinge'].includes(j.type??'distance')||(!['ball','spring','hinge'].includes(j.type)&&(!Number.isFinite(j.length)||j.length<=0))){stats.jointsSkipped++;continue;}
            if(a.blocked||b?.blocked){stats.jointsSkipped++;continue;}
            const inv=e=>e?1/Math.max(.0001,Number.isFinite(e.rb.mass)?e.rb.mass:1):0;
            const c={j,a,b,other,ia:inv(a),ib:inv(b)};
            if(j.type==='hinge'){const h=hingeConstraint(physics,c);if(!h){stats.jointsSkipped++;continue;}hinges.push(h);balls.push(h);}else if(j.type==='ball'||j.type==='spring'){const advanced=anchorConstraint(physics,c);if(!advanced){stats.jointsSkipped++;continue;}(j.type==='ball'?balls:springs).push(advanced);}else constraints.push(c);
        }
        stats.hingeJoints=hinges.length;stats.ballJoints=balls.length-hinges.length;stats.springJoints=springs.length;stats.joints=constraints.length+balls.length+springs.length;if(!stats.joints)return;
        const sample=c=>{const p=c.a.s.center,q=c.b?c.b.s.center:c.other.transform.position,d=p.map((v,i)=>v-q[i]),l=Math.hypot(...d);return {l,n:l>EPS?d.map(x=>x/l):[1,0,0],error:l-c.j.length};};
        const count=Math.max(1,Math.min(12,Math.floor(this.iterations)||6));
        for(const c of springs)solveSpring(physics,c,dt);
        for(let k=0;k<count&&(constraints.length||balls.length);k++){
            stats.jointIterations++;
            for(const c of hinges)projectHinge(physics,c);
            for(const c of balls)projectBall(physics,c);
            for(const c of constraints){const {a,b,ia,ib,j}=c,{n,error}=sample(c);if(j.type==='rope'&&error<=0)continue;
                const amount=Math.max(-.25,Math.min(.25,error*.85))/(ia+ib);
                if(Math.abs(error)>.0002){physics.correctDynamic(a,n.map(x=>-x*amount*ia));if(b)physics.correctDynamic(b,n.map(x=>x*amount*ib));}
            }
        }
        // Remove radial relative velocity; retain tangential velocity for pendulums.
        // A rope never pushes when slack or when the bodies approach one another.
        for(let k=0;k<count&&(constraints.length||balls.length);k++){
        for(const c of balls)solveBallVelocity(physics,c);
        for(const c of hinges)solveHingeVelocity(physics,c);
        for(const c of constraints){const {a,b,ia,ib,j}=c,{n,error}=sample(c);
            if(j.type==='rope'&&error<-.0002)continue;
            const av=a.rb.velocity,bv=b?.rb.velocity??[0,0,0],speed=dot(av.map((x,i)=>x-bv[i]),n);
            if(j.type==='rope'&&speed<=0)continue;
            const impulse=speed/(ia+ib);if(Math.abs(impulse)<EPS)continue;
            for(let i=0;i<3;i++){av[i]-=n[i]*impulse*ia;if(b)bv[i]+=n[i]*impulse*ib;}
            if(Math.abs(impulse)*ia>.001&&a.rb.sleeping)physics.wake(a.c.entity);
            if(b&&Math.abs(impulse)*ib>.001&&b.rb.sleeping)physics.wake(b.c.entity);
        }
        }
        for(const c of balls)stats.jointMaxError=Math.max(stats.jointMaxError,anchorError(c));
        for(const c of hinges){const e=hingeError(c);stats.hingeAxisError=Math.max(stats.hingeAxisError,e.alignment);stats.hingeLimitError=Math.max(stats.hingeLimitError,e.limit);}
        for(const c of springs)stats.springMaxDeviation=Math.max(stats.springMaxDeviation,anchorError(c));
        for(const c of constraints){const {error}=sample(c);stats.jointMaxError=Math.max(stats.jointMaxError,c.j.type==='rope'?Math.max(0,error):Math.abs(error));}
    }
}
