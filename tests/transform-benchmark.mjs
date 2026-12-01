// Measures real Transform setters and world matrix updates, no rendering or physics.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const modules=await Promise.all(process.argv.slice(2).map(root=>import(pathToFileURL(resolve(root,'src/core/world.js')))));
function fixture(World,n){const world=new World(), transforms=[];for(let i=0;i<n;i++){const e=world.createActant('e'+i,true,{guid:'e'+i});if(i%4)transforms[i-i%4].actant.addChild(e);transforms.push(e.transform);}return transforms;}
function step(transforms,frame){for(let i=0;i<transforms.length;i++){const t=transforms[i];t.setPosition(i*.01+frame*.25,i%5,-i*.02);t.setRotation(frame*.007,i*.01,frame*.001);t.setScale(1+i%3*.1,1,1);t.update();}}
function stats(a){a.sort((a,b)=>a-b);return {p50:a[Math.floor(a.length*.5)],p95:a[Math.ceil(a.length*.95)-1],p99:a[Math.ceil(a.length*.99)-1]};}
for(const n of [100,1000,10000]){const fixtures=modules.map(m=>fixture(m.World,n)), times=[[],[]];for(let i=0;i<100;i++)for(const j of [i%2,1-i%2]){const t=performance.now();step(fixtures[j],i);if(i>=20)times[j].push(performance.now()-t);}for(let i=0;i<n;i++){assert.deepEqual(fixtures[0][i].world,fixtures[1][i].world);assert.equal(fixtures[0][i].version,fixtures[1][i].version);}console.log(JSON.stringify({n,base:stats(times[0]),candidate:stats(times[1])}));}
