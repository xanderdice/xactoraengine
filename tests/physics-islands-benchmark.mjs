// Developer-only feasibility experiment. Independent worlds with a guaranteed
// gap, no shared constraints, scripts, triggers or runtime topology. Does not
// change the engine scheduler, Clock or any checkpoint workload.
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';
import assert from 'node:assert/strict';
import {World} from '../src/core/world.js';
import {Physics} from '../src/physics/physics.js';
if(!isMainThread){
    const w=new World(),physics=new Physics(w),floor=w.createActant(),actors=[];
    floor.transform.setPosition(0,-.25,0).setScale(300,.5,300);floor.addComponent('collider',{type:'box'});
    const {start,count}=workerData;
    for(let i=start;i<start+count;i++){
        const a=w.createActant();const k=i%2500,side=i<2500?-1:1;
        a.transform.setPosition(side*55+(k%50-24.5)*1.2,.225,(Math.floor(k/50)-24.5)*1.2).setScale(.45,.45,.45);
        a.addComponent('collider',{type:'box'});const rb=a.addComponent('rigidbody',{type:'dynamic',allowSleep:false,velocity:[.05,0,.05]});actors.push({a,rb});
    }
    parentPort.on('message',message=>{
        if(message!=='step')return;
        const t=performance.now();physics.step(1/60);const state=new Float64Array(count*6);
        for(let i=0;i<actors.length;i++){const {a,rb}=actors[i];state.set(a.transform.position,i*6);state.set(rb.velocity,i*6+3);}
        parentPort.postMessage({state,ms:performance.now()-t,contacts:physics.stats.dynamicContacts},[state.buffer]);
    });
    parentPort.postMessage({ready:true});
}else{
    const spawn=async(start,count)=>{
        const worker=new Worker(new URL(import.meta.url),{workerData:{start,count}});
        await new Promise((resolve,reject)=>{worker.once('message',resolve);worker.once('error',reject);});
        return worker;
    };
    const run=async partitions=>{
        const workers=[];
        try{
            for(let i=0;i<partitions;i++)workers.push(await spawn(i*5000/partitions,5000/partitions));
            const samples=[],stepSamples=[],states=[];
            for(let i=0;i<90;i++){
                const t=performance.now();const result=await Promise.all(workers.map(w=>new Promise((resolve,reject)=>{const onMessage=value=>{w.off('error',onError);resolve(value);};const onError=error=>{w.off('message',onMessage);reject(error);};w.once('message',onMessage);w.once('error',onError);w.postMessage('step');})));
                const state=new Float64Array(5000*6);let offset=0;
                for(const r of result){assert.equal(r.contacts,0);state.set(r.state,offset);offset+=r.state.length;}
                if(i>=40){samples.push(performance.now()-t);stepSamples.push(Math.max(...result.map(r=>r.ms)));}
                states.push(state);
            }
            const stats=a=>{a.sort((a,b)=>a-b);return {p50:a[Math.floor(a.length*.5)],p95:a[Math.ceil(a.length*.95)-1],samples:a.length};};
            return {partitions,wall:stats(samples),criticalWorker:stats(stepSamples),states};
        }finally{await Promise.all(workers.map(w=>w.terminate()));}
    };
    const order=process.argv.includes('--reverse')?[2,1]:[1,2],results=[];
    for(const n of order)results.push(await run(n));
    assert.equal(results[0].states.length,results[1].states.length);
    for(let i=0;i<results[0].states.length;i++)assert.deepEqual(results[0].states[i],results[1].states[i]);
    console.log(JSON.stringify({exact:true,scope:'Node isolated independent worlds, barrier and transferred 6 Float64 values/body; no GPU, scripts, snapshot protocol or cross-island contacts',results:results.map(({states,...result})=>result)}));
}
