// Isolated v2 codec A/B; heapUsed delta is a sample, not a peak or allocation count.
// Run with --expose-gc --max-semi-space-size=128; no browser, GPU, HTTP or disk.
import {pathToFileURL,fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const base=process.env.XE_BASELINE_ROOT;
if(!base||!global.gc)throw Error('Set XE_BASELINE_ROOT to 0.9.75 and run Node with --expose-gc');
const candidate=fileURLToPath(new URL('..',import.meta.url));
const {World}=await import(pathToFileURL(resolve(base,'src/core/world.js')));
const fns=await Promise.all([base,candidate].map(async root=>(await import(pathToFileURL(resolve(root,'src/core/scene.js')))).serializeScene));
const quant=(arr,p)=>arr.sort((a,b)=>a-b)[Math.ceil(arr.length*p)-1];
for(const count of [100,1000,5000,10000]){
 const world=new World(),root=world.createActant('Scene'),mesh={},material={},assets=new Map([['mesh',mesh],['mat',material]]);
 for(let i=1;i<count;i++) {const e=world.createActant('Actant '+i);root.addChild(e);if(i%3===0)e.addComponent('render',{mesh,material,color:[1,.5,.3,1]});if(i%7===0)e.addComponent('light',{type:'point',intensity:1});}
 const opts={assets,format:'entities'};assert.equal(JSON.stringify(fns[0](root,opts)),JSON.stringify(fns[1](root,opts)));
 const stats=[[],[]];for(let i=0;i<24;i++)for(const j of i%2?[1,0]:[0,1]){global.gc();const before=process.memoryUsage().heapUsed,t=performance.now();const doc=fns[j](root,opts);const elapsed=performance.now()-t,allocated=process.memoryUsage().heapUsed-before;assert.equal(Object.keys(doc.entities).length,count);if(i>=4)stats[j].push([elapsed,allocated]);}
 console.log(JSON.stringify({count,samples:20,baseline:{p50:quant(stats[0].map(x=>x[0]),.5),p95:quant(stats[0].map(x=>x[0]),.95),heapDeltaP50:quant(stats[0].map(x=>x[1]),.5)},candidate:{p50:quant(stats[1].map(x=>x[0]),.5),p95:quant(stats[1].map(x=>x[0]),.95),heapDeltaP50:quant(stats[1].map(x=>x[1]),.5)}}));
}
