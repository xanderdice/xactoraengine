// Compare real versions, not duplicate the baseline implementation in the candidate.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { previewPixels } from '../editor/preview.js';
if(!process.env.XE_BASELINE_ROOT)throw Error('Set XE_BASELINE_ROOT to the extracted previous version');
const {previewPixels:baseline}=await import(pathToFileURL(resolve(process.env.XE_BASELINE_ROOT,'editor/preview.js')));
const quantile=(samples,q)=>samples.slice().sort((a,b)=>a-b)[Math.ceil(samples.length*q)-1];
for(const [width,height] of [[256,256],[257,256]])for(const bgra of [false,true]){
    const row=Math.ceil(width*4/256)*256,raw=new Uint8Array(row*height);
    for(let i=0;i<raw.length;i++)raw[i]=(i*17+3)%256;
    assert.deepEqual(previewPixels(raw,width,height,row,bgra),baseline(raw,width,height,row,bgra));
    const functions=[baseline,previewPixels],samples=[[],[]];
    for(const fn of functions)for(let i=0;i<100;i++)fn(raw,width,height,row,bgra);
    for(let i=0;i<50;i++)for(const j of i%2?[1,0]:[0,1]){
        const start=performance.now();
        for(let n=0;n<20;n++)functions[j](raw,width,height,row,bgra);
        samples[j].push((performance.now()-start)/20);
    }
    console.log(JSON.stringify({width,height,row,bgra,baseline:{p50:quantile(samples[0],.5),p95:quantile(samples[0],.95)},candidate:{p50:quantile(samples[1],.5),p95:quantile(samples[1],.95)}}));
}
