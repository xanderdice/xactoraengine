// Real production simulation protocol, trusted developer fixture only.
// Same solver, fixed systems, snapshots and workload in both modes.
import {openTestWorker} from './fixtures/simulation-worker-node.js';
import {createHash} from 'node:crypto';
const reverse=process.argv.includes('--reverse'),order=reverse?[true,false]:[false,true],typedVelocities=process.argv.includes('--typed-velocities');
const url=new URL('./fixtures/compact-physics-fixture.mjs',import.meta.url).href;
const stats=s=>{const a=s.slice().sort((x,y)=>x-y);return {p50:a[Math.floor(a.length*.5)],p95:a[Math.ceil(a.length*.95)-1],samples:s};};
const same=(a,b)=>Buffer.from(a).equals(Buffer.from(b));
for(const count of [1000,2500,5000])for(const scenario of ['floor','islands']){
    const clients=[],buffers=[null,null],times=order.map(()=>({step:[],pack:[],total:[],physics:[]}));
    let contacts=0,joints=0,trace=createHash('sha256'),memory;
    try{
        for(const compactPositions of order){
            const {client}=openTestWorker();clients.push(client);
            const ready=await client.request('init',{moduleURL:url,clock:{fixedHz:60},options:{adaptiveCount:count,adaptiveScenario:scenario,compactPositions,typedVelocities},startPaused:true});
            if(ready.targets.length!==count)throw Error('Target roster mismatch');
        }
        for(let step=0;step<40;step++){
            const results=[];
            for(const lane of [step%2,1-step%2]){
                const client=clients[lane],start=performance.now(),advanced=await client.step(),afterStep=performance.now();
                const sample=await client.snapshot(buffers[lane]),end=performance.now();buffers[lane]=sample.buffer;results[lane]=sample;
                if(advanced.timing.fixedFrame!==step+1||sample.timing.fixedFrame!==step+1)throw Error('Fixed step mismatch');
                if(step>=12){const t=times[lane];t.step.push(afterStep-start);t.pack.push(sample.packMs);t.total.push(end-start);t.physics.push(sample.metrics.stepMs);}
            }
            const [a,b]=results,m=a.metrics,n=b.metrics;
            if(!same(a.buffer,b.buffer)||!same(m.state.buffer,n.state.buffer)||['staticColliders','dynamicBodies','dynamicContacts','joints','narrowTests','dynamicIterations'].some(k=>m[k]!==n[k]))throw Error(`Parity mismatch ${scenario}/${count}/${step}`);
            trace.update(Buffer.from(a.buffer));trace.update(Buffer.from(m.state.buffer));contacts+=m.dynamicContacts;joints+=m.joints;
            memory=results.map(({metrics:{positionBytes,positionBackings,velocityBytes,velocityBackings}})=>({positionBytes,positionBackings,velocityBytes,velocityBackings}));
        }
        if(scenario==='islands'&&(!contacts||!joints))throw Error('Missing constraints');
        console.log(JSON.stringify({count,scenario,typedVelocities,order:order.map(x=>x?'compact':'original'),exact:true,steps:40,contacts,joints,trace:trace.digest('hex'),results:times.map((t,i)=>({...memory[i],...Object.fromEntries(Object.entries(t).map(([k,s])=>[k,stats(s)]))}))}));
    }finally{await Promise.allSettled(clients.map(c=>c.close()));}
}
