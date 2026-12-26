import {World} from '../../../src/core/world.js';
import {Physics} from '../../../src/physics/physics.js';
import {cookConvex} from '../../../src/physics/convex.js';
export function auditOriented(){
    const w=new World(),p=new Physics(w),check=(v,msg)=>{if(!v)throw Error('Oriented audit: '+msg);};
    const ramp=w.createActant('Ramp');ramp.transform.setRotation(0,0,Math.PI/12);ramp.addComponent('collider',{type:'obb',halfExtents:[5,.25,2]});
    const ray=p.raycast([0,5,0],[0,-1,0]),sphere=p.sphereCast([0,5,0],.3,[0,-1,0]);
    check(ray&&Math.abs(ray.point[1]-.25/Math.cos(Math.PI/12))<1e-5&&Math.abs(ray.normal[0]+Math.sin(Math.PI/12))<1e-5,'ramp ray');
    check(sphere&&Math.abs(sphere.distance-(5-.55/Math.cos(Math.PI/12)))<1e-5,'ramp sphere');
    const player=w.createActant();player.transform.setPosition(-2,1,0);const c=player.addComponent('character',{speed:1.5});const times=[];
    for(let i=0;i<90;i++)p.step(1/60);const start=Array.from(player.transform.position);p.setCharacterMove(player,1,0);let groundedTicks=0;
    for(let i=0;i<120;i++){p.step(1/60);times.push(p.stats.stepMs);if(c.grounded)groundedTicks++;}
    const end=Array.from(player.transform.position);check(c.grounded&&end[0]>start[0]+1.8&&end[1]>start[1]+.4,'ramp character');
    const solid=cookConvex(new Float32Array([0,0,0,2,0,0,0,2,0,0,0,2]),new Uint16Array([0,2,1,0,1,3,0,3,2,1,2,3]));
    const e=w.createActant();e.transform.setPosition(10,0,0);e.addComponent('collider',{type:'convex',asset:solid});const e2=w.createActant();e2.transform.setPosition(20,0,0);e2.addComponent('collider',{type:'convex',asset:solid});
    const inside=p.raycast([10.2,.2,.2],[1,0,0],{maxDistance:2}),miss=p.raycast([11.5,3,1.5],[0,-1,0],{maxDistance:4}),hit=p.raycast([10.2,3,.2],[0,-1,0],{maxDistance:4});
    check(inside?.distance===0&&!miss&&hit&&Math.abs(hit.point[1]-1.6)<1e-5,'convex volume');
    times.sort((a,b)=>a-b);return {simulation:true,rampDegrees:15,rayHeight:ray.point[1],rayNormal:ray.normal,sphereDistance:sphere.distance,characterStart:start,characterEnd:end,groundedTicks,convexPlanes:solid.planeCount,convexTriangles:solid.triangleCount,convexSharedInstances:2,convexInsideDistance:inside.distance,convexEmptyCorner:!miss,convexHitHeight:hit.point[1],cpuStepP50Ms:times[Math.floor(times.length*.5)],cpuStepP95Ms:times[Math.ceil(times.length*.95)-1],samples:times.length};
}
