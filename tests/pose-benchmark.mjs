// Independent CPU poses, without GPU, animation sharing or rendering.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const modules=await Promise.all(process.argv.slice(2).map(root=>import(pathToFileURL(resolve(root,'src/animation/pose.js')))));
assert.equal(modules.length,2,'Specify baseline and candidate roots');
function fixture(api,count){
    const joints=Array.from({length:count},(_,j)=>({parent:j?Math.floor((j-1)/3):-1,translation:[.02*j,.03,.04],scale:[1,.99,1.01]}));
    const skeleton=api.createSkeleton(joints);
    const make=sign=>api.createAnimationClip(skeleton,{duration:1,tracks:joints.flatMap((_,j)=>[
        {joint:j,path:'translation',times:[0,1],values:[.02*j,.03,.04,.02*j+sign*.1,.06,.08]},
        {joint:j,path:'rotation',times:[0,1],values:[0,0,0,1,0,Math.sin(sign*.2),0,Math.cos(.2)]}
    ])});
    return {api,skeleton,a:make(1),b:make(-1)};
}
function sample(f,i,blend){const t=(i%101)/100;return f.api.samplePose(f.skeleton,f.a,t,{loop:false,blend:blend?{fromClip:f.b,fromTime:t,weight:.4,toBlend:{fromClip:f.b,fromTime:1-t,weight:.6}}:null});}
function stats(a){a.sort((a,b)=>a-b);return {p50:a[Math.floor(a.length*.5)],p95:a[Math.ceil(a.length*.95)-1]};}
for(const count of [55,128,256])for(const blend of [false,true]){
    const f=modules.map(m=>fixture(m,count)),times=[[],[]];
    for(let i=0;i<60;i++)for(const j of [i%2,1-i%2]){const t=performance.now();for(let k=0;k<50;k++)sample(f[j],i*50+k,blend);if(i>=15)times[j].push(performance.now()-t);}
    for(let i=0;i<=100;i+=5)assert.deepEqual(sample(f[0],i,blend),sample(f[1],i,blend));
    console.log(JSON.stringify({joints:count,blend,posesPerBatch:50,base:stats(times[0]),candidate:stats(times[1])}));
}
