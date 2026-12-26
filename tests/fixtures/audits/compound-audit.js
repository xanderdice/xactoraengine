import {World} from '../../../src/core/world.js';
import {Physics} from '../../../src/physics/physics.js';
import {cookCompound} from '../../../src/physics/compound.js';
export function auditCompound(){
    const w=new World(),p=new Physics(w),check=(v,msg)=>{if(!v)throw Error('Compound audit: '+msg);};
    const arch=cookCompound([{type:'box',offset:[-2,1.5,0],halfExtents:[.5,1.5,.5]},{type:'box',offset:[2,1.5,0],halfExtents:[.5,1.5,.5]},{type:'box',offset:[0,3.25,0],halfExtents:[2.5,.25,.5]}]);
    const floor=w.createActant();floor.transform.setPosition(0,-.5,0);floor.addComponent('collider',{halfExtents:[100,.5,100]});
    const instances=[];for(let i=0;i<64;i++){const e=w.createActant();e.transform.setPosition(i*8,0,0);e.addComponent('collider',{type:'compound',asset:arch});instances.push(e);}
    const gap=p.raycast([0,1,-4],[0,0,1],{maxDistance:8}),pillar=p.raycast([2,1,-4],[0,0,1],{maxDistance:8}),cast=p.sphereCast([2,1,-4],.25,[0,0,1],{maxDistance:8});
    check(!gap&&pillar?.partIndex===1&&Math.abs(pillar.distance-3.5)<1e-6&&Math.abs(cast.distance-3.25)<1e-5,'queries');
    const player=w.createActant();player.transform.setPosition(0,.02,-4);const c=player.addComponent('character');p.setCharacterMove(player,0,1);const times=[];for(let i=0;i<150;i++){p.step(1/60);if(i>=30)times.push(p.stats.stepMs);}
    check(c.grounded&&player.transform.position[2]>5,'character passage');
    const body=w.createActant();body.transform.setPosition(0,8,20);const asset=cookCompound([{type:'sphere',offset:[-1,0,0],radius:.5},{type:'sphere',offset:[1,0,0],radius:.5}]);body.addComponent('collider',{type:'compound',asset});body.addComponent('rigidbody',{type:'dynamic'});for(let i=0;i<180;i++)p.step(1/60);check(Math.abs(body.transform.position[1]-.5)<.005,'dynamic landing');
    times.sort((a,b)=>a-b);return {simulation:true,sharedInstances:instances.length,uniqueArchAssets:new Set(instances.map(e=>e.getComponent('collider').asset)).size,archParts:arch.partCount,staticPrimitiveProxies:p.grid.entries.length,gapClear:!gap,pillarDistance:pillar.distance,sphereCastDistance:cast.distance,characterPosition:Array.from(player.transform.position),grounded:c.grounded,dynamicHeight:body.transform.position[1],cpuStepP50Ms:times[Math.floor(times.length*.5)],cpuStepP95Ms:times[Math.ceil(times.length*.95)-1],samples:times.length};
}
