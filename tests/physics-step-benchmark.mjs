// Actual fixed-step solver: disjoint overlapping primitive pairs, reset outside timing.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const roots=process.argv.slice(2);assert.equal(roots.length,2);
const modules=await Promise.all(roots.map(async root=>({...(await import(pathToFileURL(resolve(root,'src/core/world.js')))),...(await import(pathToFileURL(resolve(root,'src/physics/physics.js')))),...(await import(pathToFileURL(resolve(root,'src/physics/compound.js'))))})));
function fixture({World,Physics},n){const w=new World(),p=new Physics(w),entities=[];for(let i=0;i<n;i++){const e=w.createActant('body'+i,true,{guid:'body'+i});e.addComponent('collider',{type:i%4<2?'box':'sphere'});const rb=e.addComponent('rigidbody',{type:'dynamic',gravityScale:0,mass:1+i%3,friction:.6,restitution:.4});entities.push({e,rb,pos:[Math.floor(i/2)*4+(i%2)*.85,2,0]});}return {p,entities};}
function reset({entities}){for(const [i,{e,rb,pos}] of entities.entries()){e.transform.setPosition(...pos);rb.velocity=[i%2?-1:1,0,i%2?.4:-.4];}}
function snapshot({p,entities}){const {stepMs,...stats}=p.stats;return {stats,states:entities.map(({e,rb})=>[...e.transform.position,...rb.velocity])};}
function stats(a){a.sort((a,b)=>a-b);return {p50:a[Math.floor(a.length*.5)],p95:a[Math.ceil(a.length*.95)-1]};}
for(const n of [50,200,1000]){const fixtures=modules.map(m=>fixture(m,n)),times=[[],[]];for(let i=0;i<45;i++){for(const j of [i%2,1-i%2]){const f=fixtures[j];reset(f);const start=performance.now();f.p.step(1/60);if(i>=15)times[j].push(performance.now()-start);}assert.deepEqual(snapshot(fixtures[0]),snapshot(fixtures[1]));}console.log(JSON.stringify({n,contacts:fixtures[0].p.stats.dynamicContacts,base:stats(times[0]),candidate:stats(times[1])}));}
// Bounded ray: all dynamic boxes are outside its bounds. Shape creation is real.
for(const n of [100,1000,5000]){const fixtures=modules.map(({World,Physics})=>{const w=new World(),p=new Physics(w);for(let i=0;i<n;i++){const e=w.createActant('box'+i,true,{guid:'box'+i});e.transform.setPosition(100+i*4,2,10);e.addComponent('collider',{type:'box'});e.addComponent('rigidbody',{type:'dynamic'});}return p;}),times=[[],[]];for(let i=0;i<65;i++)for(const j of [i%2,1-i%2]){const p=fixtures[j],start=performance.now();const hit=p.raycast([0,2,0],[1,0,0],{maxDistance:5});if(i>=15)times[j].push(performance.now()-start);assert.equal(hit,null);assert.equal(p.queryStats.dynamicCandidates,0);}console.log(JSON.stringify({n,scenario:'bounded-ray',base:stats(times[0]),candidate:stats(times[1])}));}

// Continuous trace, not just the isolated/reset contact benchmark. Includes typed velocity,
// compound children, static support, sleeping, triggers and a joint. Compare exact states.
const sustained=modules.map(({World,Physics,cookCompound})=>{
 const w=new World(),p=new Physics(w),entities=[];
 const box=(name,pos,collider,rb)=>{const e=w.createActant(name,true,{guid:name});e.transform.setPosition(...pos);e.addComponent('collider',collider);if(rb){const body=e.addComponent('rigidbody',{type:'dynamic',...rb});entities.push({e,rb:body});}return e;};
 box('floor',[0,-.5,0],{halfExtents:[40,.5,40]});box('trigger',[0,1,0],{trigger:true,halfExtents:[1,1,1]});
 const a=box('sphere',[-.45,1.2,0],{type:'sphere'},{velocity:new Float32Array([2,0,.1]),mass:2,friction:.6,restitution:.2,allowSleep:true});
 const b=box('cube',[.45,1.2,0],{type:'box'},{velocity:[-1,0,-.2],friction:.7,allowSleep:true});
 box('compound',[3,2,0],{type:'compound',asset:cookCompound([{type:'sphere',offset:[-.2,0,0],radius:.4},{type:'box',offset:[.3,0,0],halfExtents:[.3,.4,.3]}])},{velocity:[-1,0,0],allowSleep:true});
 b.addComponent('joint',{type:'rope',connected:a,length:2});
 return {w,p,entities};
});
for(let step=0;step<180;step++){
 for(const f of sustained){if(step===80)f.entities[0].rb.velocity[0]=1.25;f.p.step(1/60);}
 const trace=f=>({...snapshot(f),sleep:f.entities.map(({rb})=>[rb.sleeping,rb.sleepTime,rb.sleepPosition]),events:f.p.triggerEvents.map(({actant,trigger,type})=>[actant.name,trigger.name,type])});
 assert.deepEqual(trace(sustained[0]),trace(sustained[1]),'continuous fixed step '+step);
}
console.log(JSON.stringify({scenario:'continuous mixed parity',steps:180,exact:true}));
