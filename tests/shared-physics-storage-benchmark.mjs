// Developer-only feasibility test: directly shared numeric positions/velocities
// vs a copied working set. Same integration functions, same Float32 position
// rounding, real Node worker_threads. No contact graph or authored World.
import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import assert from 'node:assert/strict';
import {accelerateBody,advanceBody} from '../src/physics/physics.js';
const dt=1/60,gravity=[0,-9.81,0],physics={},rb={},scratch=[0,0,0];
if(!isMainThread){
    let positions,velocities,views;
    parentPort.on('message',message=>{
        if(message.kind==='init'){
            positions=new Float32Array(message.position);velocities=new Float64Array(message.velocity);
            views=Array.from({length:positions.length/3},(_,i)=>[positions.subarray(i*3,i*3+3),velocities.subarray(i*3,i*3+3)]);
        }else for(const [p,v] of views)advanceBody(physics,null,null,p,v,accelerateBody(v,gravity,1,dt,scratch),false,rb);
        parentPort.postMessage('done');
    });
}else{
    const n=5000,steps=160,warm=40,make=(Type,length)=>new Type(new SharedArrayBuffer(Type.BYTES_PER_ELEMENT*length));
    async function run(direct){
        const p=direct?make(Float32Array,n*3):new Float32Array(n*3),v=direct?make(Float64Array,n*3):new Float64Array(n*3);
        const pp=direct?p:make(Float32Array,n*3),vv=direct?v:make(Float64Array,n*3);
        for(let i=0;i<n;i++){p[i*3]=i*.125;p[i*3+1]=2;p[i*3+2]=-i*.125;v[i*3]=.25;v[i*3+2]=-.5;}
        const worker=new Worker(new URL(import.meta.url));
        const request=message=>new Promise((resolve,reject)=>{const error=e=>{worker.off('message',done);reject(e);},done=()=>{worker.off('error',error);resolve();};worker.once('error',error);worker.once('message',done);worker.postMessage(message);});
        const times=[];
        try{
            await request({kind:'init',position:pp.buffer,velocity:vv.buffer});
            for(let i=0;i<steps;i++){
                const t=performance.now();
                if(!direct){pp.set(p);vv.set(v);}
                await request({kind:'step'});
                if(!direct){p.set(pp);v.set(vv);}
                if(i>=warm)times.push(performance.now()-t);
            }
            times.sort((a,b)=>a-b);
            return {p,v,metrics:{mode:direct?'direct-shared':'copy',p50:times[Math.ceil(times.length*.5)-1],p95:times[Math.ceil(times.length*.95)-1],samples:times.length,logicalBytes:p.byteLength+v.byteLength,explicitBytes:p.byteLength+v.byteLength+(direct?0:pp.byteLength+vv.byteLength),copyBytesPerStep:direct?0:2*(p.byteLength+v.byteLength)}};
        }finally{await worker.terminate();}
    }
    const results=[];
    for(const order of [[false,true],[true,false]]){
        const a=await run(order[0]),b=await run(order[1]);
        assert.deepEqual(new Uint8Array(a.p.buffer),new Uint8Array(b.p.buffer));assert.deepEqual(new Uint8Array(a.v.buffer),new Uint8Array(b.v.buffer));
        results.push({exact:true,order:order.map(v=>v?'direct-shared':'copy'),results:[a.metrics,b.metrics]});
    }
    console.log(JSON.stringify({scope:'5,000 independent bodies, gravity and unswept linear integration only, same native math, Worker barrier; no collision, scripts, topology, origin shift or WebGPU; test-only storage',n,steps,warm,results}));
}
