// Actual fixed-step solver: disjoint overlapping primitive pairs, reset outside timing.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const roots=process.argv.slice(2);assert.equal(roots.length,2);
const modules=await Promise.all(roots.map(async root=>({...(await import(pathToFileURL(resolve(root,'src/core/world.js')))),...(await import(pathToFileURL(resolve(root,'src/physics/physics.js'))))})));
function fixture({World,Physics},n){const w=new World(),p=new Physics(w),entities=[];for(let i=0;i<n;i++){const e=w.createEntity('body'+i,true,{guid:'body'+i});e.addComponent('collider',{type:i%4<2?'box':'sphere'});const rb=e.addComponent('rigidbody',{type:'dynamic',gravityScale:0,mass:1+i%3,friction:.6,restitution:.4});entities.push({e,rb,pos:[Math.floor(i/2)*4+(i%2)*.85,2,0]});}return {p,entities};}
function reset({entities}){for(const [i,{e,rb,pos}] of entities.entries()){e.transform.setPosition(...pos);rb.velocity=[i%2?-1:1,0,i%2?.4:-.4];}}
function snapshot({p,entities}){const {stepMs,...stats}=p.stats;return {stats,states:entities.map(({e,rb})=>[...e.transform.position,...rb.velocity])};}
function stats(a){a.sort((a,b)=>a-b);return {p50:a[Math.floor(a.length*.5)],p95:a[Math.ceil(a.length*.95)-1]};}
for(const n of [50,200,1000]){const fixtures=modules.map(m=>fixture(m,n)),times=[[],[]];for(let i=0;i<45;i++){for(const j of [i%2,1-i%2]){const f=fixtures[j];reset(f);const start=performance.now();f.p.step(1/60);if(i>=15)times[j].push(performance.now()-start);}assert.deepEqual(snapshot(fixtures[0]),snapshot(fixtures[1]));}console.log(JSON.stringify({n,contacts:fixtures[0].p.stats.dynamicContacts,base:stats(times[0]),candidate:stats(times[1])}));}
// Bounded ray: all dynamic boxes are outside its bounds. Shape creation is real.
for(const n of [100,1000,5000]){const fixtures=modules.map(({World,Physics})=>{const w=new World(),p=new Physics(w);for(let i=0;i<n;i++){const e=w.createEntity('box'+i,true,{guid:'box'+i});e.transform.setPosition(100+i*4,2,10);e.addComponent('collider',{type:'box'});e.addComponent('rigidbody',{type:'dynamic'});}return p;}),times=[[],[]];for(let i=0;i<65;i++)for(const j of [i%2,1-i%2]){const p=fixtures[j],start=performance.now();const hit=p.raycast([0,2,0],[1,0,0],{maxDistance:5});if(i>=15)times[j].push(performance.now()-start);assert.equal(hit,null);assert.equal(p.queryStats.dynamicCandidates,0);}console.log(JSON.stringify({n,scenario:'bounded-ray',base:stats(times[0]),candidate:stats(times[1])}));}
