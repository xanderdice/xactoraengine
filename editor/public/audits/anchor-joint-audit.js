import {World} from '../../../src/core/world.js';
import {Physics} from '../../../src/physics/physics.js';
import {rotateOffset} from '../../../src/physics/angular.js';
export function auditAnchorJoints(){
    const w=new World(),p=new Physics(w),check=(v,m)=>{if(!v)throw Error('Anchor joint audit: '+m);};
    const anchor=w.createActant('Ball anchor');anchor.transform.setPosition(0,4,0);
    const sphere=(name,pos,opts={})=>{const e=w.createActant(name);e.transform.setPosition(...pos);e.addComponent('collider',{type:'sphere',radius:.5});e.addComponent('rigidbody',{type:'dynamic',mass:2,angular:true,angularDamping:.1,...opts});return e;};
    const ball=sphere('Ball',[1,4,0]);ball.addComponent('joint',{type:'ball',connected:anchor,anchor:[-1,0,0]});p.applyImpulseAtPoint(ball,[0,0,1],[1.5,4,0]);
    const springAnchor=w.createActant('Spring anchor');springAnchor.transform.setPosition(8,4,0);
    const spring=sphere('Spring',[8,1,0],{gravityScale:0});spring.addComponent('joint',{type:'spring',connected:springAnchor,length:1.5,stiffness:50,damping:12});
    let maxError=0,peakSpringDeviation=0,maxSpin=0,minBallY=Infinity;const times=[];
    for(let i=0;i<360;i++){p.step(1/60);times.push(p.stats.stepMs);const r=rotateOffset(ball.transform.rotation,[-1,0,0]),q=ball.transform.position;maxError=Math.max(maxError,Math.hypot(q[0]+r[0],q[1]+r[1]-4,q[2]+r[2]));maxSpin=Math.max(maxSpin,Math.hypot(...ball.getComponent('rigidbody').angularVelocity));minBallY=Math.min(minBallY,q[1]);peakSpringDeviation=Math.max(peakSpringDeviation,p.stats.springMaxDeviation);}
    const finalSpringError=p.stats.springMaxDeviation;check(maxError<.008&&minBallY<3.2&&maxSpin>.5,'ball joint');check(finalSpringError<.003,'damped spring');check(p.stats.ballJoints===1&&p.stats.springJoints===1,'counts');
    times.sort((a,b)=>a-b);return {simulation:true,ticks:times.length,maxAnchorError:maxError,peakSpringDeviation,finalSpringError,maxAngularSpeed:maxSpin,minBallY,ballJoints:p.stats.ballJoints,springJoints:p.stats.springJoints,cpuStepP50Ms:times[Math.floor(times.length*.5)],cpuStepP95Ms:times[Math.ceil(times.length*.95)-1]};
}
