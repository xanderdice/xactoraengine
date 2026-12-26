import {World} from '../../../src/core/world.js';
import {Physics} from '../../../src/physics/physics.js';
export function auditJoints(){
    const w=new World(),p=new Physics(w),check=(v,m)=>{if(!v)throw Error('Joint audit: '+m);};
    const anchor=w.createActant('Anchor');anchor.transform.setPosition(0,4,0);
    const sphere=(name,pos,opts={})=>{const e=w.createActant(name);e.transform.setPosition(...pos);e.addComponent('collider',{type:'sphere',radius:.25});e.addComponent('rigidbody',{type:'dynamic',mass:2,...opts});return e;};
    const bob=sphere('Bob',[2,4,0]);bob.addComponent('joint',{type:'distance',connected:anchor,length:2});
    const ropeAnchor=w.createActant('Rope anchor');ropeAnchor.transform.setPosition(10,4,0);
    const rope=sphere('Rope bob',[10,3,0]);rope.addComponent('joint',{type:'rope',connected:ropeAnchor,length:2});
    const spin=sphere('Spin',[20,4,0],{gravityScale:0,angular:true,angularDamping:0});p.applyAngularImpulse(spin,[0,0,.05]);
    const times=[];let maxError=0,maxRopeExcess=0,minBobY=Infinity,ropeSlack=0;
    for(let i=0;i<240;i++){p.step(1/60);times.push(p.stats.stepMs);const q=bob.transform.position,l=Math.hypot(q[0],q[1]-4,q[2]);maxError=Math.max(maxError,Math.abs(l-2));minBobY=Math.min(minBobY,q[1]);const r=rope.transform.position,d=Math.hypot(r[0]-10,r[1]-4,r[2]);maxRopeExcess=Math.max(maxRopeExcess,d-2);if(d<1.99)ropeSlack++;}
    check(maxError<.002&&minBobY<2.15,'pendulum constraint');check(maxRopeExcess<.002&&ropeSlack>0,'rope slack and limit');check(Math.abs(spin.getComponent('rigidbody').angularVelocity[2]-1)<1e-6,'angular inertia');
    const active=p.stats.joints;anchor.destroy();p.step(1/60);check(p.stats.joints===active-1&&p.stats.jointsSkipped===1,'destroyed anchor');
    times.sort((a,b)=>a-b);return {simulation:true,ticks:times.length,maxDistanceError:maxError,maxRopeExcess,ropeSlackTicks:ropeSlack,minBobY,angularVelocity:Array.from(spin.getComponent('rigidbody').angularVelocity),activeJoints:active,afterAnchorDestroy:p.stats.joints,cpuStepP50Ms:times[Math.floor(times.length*.5)],cpuStepP95Ms:times[Math.ceil(times.length*.95)-1]};
}
