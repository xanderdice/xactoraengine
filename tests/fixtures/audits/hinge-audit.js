import {World} from '../../../src/core/world.js';
import {Physics} from '../../../src/physics/physics.js';
import {rotateOffset} from '../../../src/physics/angular.js';
export function auditHinge(){
    const w=new World(),p=new Physics(w);p.gravity=[0,0,0];
    const anchor=w.createActant(),bob=w.createActant();bob.transform.setPosition(1,0,0);
    bob.addComponent('collider',{type:'sphere',radius:.3});bob.addComponent('rigidbody',{type:'dynamic',mass:1,angular:true,angularDamping:0});
    bob.addComponent('joint',{type:'hinge',connected:anchor,anchor:[-1,0,0],axis:[0,0,1],minAngle:-.6,maxAngle:.6});
    let maxAxisError=0,maxLimitError=0,maxAnchorError=0,minAngle=Infinity,maxAngle=-Infinity;const times=[];
    for(let i=0;i<240;i++){
        if(i===0||i===100){const q=bob.transform.position,sign=i===0?1:-1;p.applyImpulseAtPoint(bob,[-q[1]*sign,q[0]*sign,0],q);p.applyAngularImpulse(bob,[.005,.005,.036*sign]);}
        p.step(1/60);times.push(p.stats.stepMs);
        maxAxisError=Math.max(maxAxisError,p.stats.hingeAxisError);maxLimitError=Math.max(maxLimitError,p.stats.hingeLimitError);maxAnchorError=Math.max(maxAnchorError,p.stats.jointMaxError);
        const v=rotateOffset(bob.transform.rotation,[1,0,0]),angle=Math.atan2(v[1],v[0]);minAngle=Math.min(minAngle,angle);maxAngle=Math.max(maxAngle,angle);
    }
    if(!(p.stats.hingeJoints===1&&maxAxisError<.01&&maxLimitError<.01&&maxAnchorError<.01&&minAngle<-.58&&maxAngle>.58))throw Error('Hinge audit failed: '+JSON.stringify({maxAxisError,maxLimitError,maxAnchorError,minAngle,maxAngle}));
    times.sort((a,b)=>a-b);return {simulation:true,ticks:times.length,hingeJoints:p.stats.hingeJoints,maxAxisError,maxLimitError,maxAnchorError,minAngle,maxAngle,cpuStepP50Ms:times[120],cpuStepP95Ms:times[227]};
}
