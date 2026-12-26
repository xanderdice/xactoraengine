import { World } from '../../../src/core/world.js';
import { Physics } from '../../../src/physics/physics.js';
// Completely isolated CPU scene, no changes to the live GPU demo.
export function auditPhysics(){
    const world=new World(),p=new Physics(world),check=(ok,label)=>{if(!ok)throw Error(`Physics audit: ${label}`);};
    function box(pos,half,opts={}){const e=world.createActant();e.transform.setPosition(...pos);e.addComponent('collider',{type:'box',halfExtents:half,...opts});return e;}
    box([0,-.5,0],[50,.5,50]);box([2,.1,0],[.6,.1,3]);box([4,1,0],[.2,1,3]);const trigger=box([.65,1,0],[.1,1,1],{trigger:true});
    // Remote colliders should not enter the local narrow phase.
    for(let i=0;i<1024;i++)box([100+(i%32)*5,1,100+Math.floor(i/32)*5],[.5,.5,.5]);
    const player=world.createActant(),c=player.addComponent('character'),events=new Set(),samples=[];let maxNarrow=0;
    function tick(n){for(let i=0;i<n;i++){p.step(1/60);samples.push(p.stats.stepMs);maxNarrow=Math.max(maxNarrow,p.stats.narrowTests);for(const ev of p.triggerEvents)if(ev.trigger===trigger)events.add(ev.type);}}
    tick(5);check(c.grounded,'ground');p.setCharacterMove(player,1,0);tick(30);const step=[...player.transform.position];check(step[0]>1.5&&Math.abs(step[1]-.22)<.04,'step');tick(60);const wall=[...player.transform.position];check(wall[0]<3.46&&c.grounded,'wall');
    p.setCharacterMove(player,0,0);p.jump(player);tick(10);const jump=[...player.transform.position];check(!c.grounded&&jump[1]>.5,'jump');tick(90);check(c.grounded,'landing');check(['enter','stay','exit'].every(x=>events.has(x)),'trigger events');
    const hit=p.sphereCast([0,1,0],.2,[1,0,0],{maxDistance:10});check(hit&&Math.abs(hit.distance-3.6)<.01,'sphere cast');
    const fast=world.createActant();fast.transform.setPosition(0,1,2);fast.addComponent('collider',{type:'box',halfExtents:[.1,.1,.1]});fast.addComponent('rigidbody',{type:'dynamic',gravityScale:0,velocity:[1000,0,0]});tick(1);check(fast.transform.position[0]<3.71,'continuous wall');
    const sorted=samples.slice(5).sort((a,b)=>a-b);return {simulation:true,staticColliders:p.stats.staticColliders,gridCells:p.stats.gridCells,maxNarrowTestsPerTick:maxNarrow,step,wall,jump,triggerEvents:[...events],sphereCastDistance:hit.distance,fastBodyX:fast.transform.position[0],cpuStepP50Ms:sorted[Math.floor(sorted.length*.5)],cpuStepP95Ms:sorted[Math.ceil(sorted.length*.95)-1],samples:sorted.length};
}
