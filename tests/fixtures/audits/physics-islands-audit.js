// Developer/Unified Update feasibility test; no changes to authoritative runtime.
import {World} from '../../../src/core/world.js';
import {Physics} from '../../../src/physics/physics.js';
import {VisualChunkJobs} from '../../../src/streaming/chunk-jobs.js';
import {physicsWorkerPlan} from '../../../src/gpu/resource-policy.js';
const groupSize=4,stateStride=6,stepSeconds=1/60;
let fixture=null;
export function prepareIslandAudit(_x,_z,{input,maxBytes}){
    if(input.kind==='init'){
        const {start,end}=input;
        if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<=start||start%groupSize||end%groupSize||(end-start)*stateStride*8>maxBytes)throw Error('Invalid island partition');
        const world=new World(),physics=new Physics(world),actors=[];
        for(let i=start;i<end;i+=groupSize){
            const group=[];
            for(let j=0;j<groupSize;j++){
                const actor=world.createActant('island-'+(i+j),true,{guid:'island-'+(i+j)});
                actor.transform.setPosition(i/groupSize*12+[0,.85,2.4,3.25][j],2,0);
                actor.addComponent('collider',{type:'box'});
                const body=actor.addComponent('rigidbody',{type:'dynamic',gravityScale:0,allowSleep:false,velocity:[j%2?-.4:.4,0,0],mass:1+j%2,friction:.5});
                group.push(actor);actors.push({actor,body});
            }
            group[1].addComponent('joint',{type:'rope',connected:group[2],length:1.4});
        }
        fixture={physics,actors,start,end};return {start,end};
    }
    if(input.kind!=='step'||!fixture||input.start!==fixture.start)throw Error('Invalid island step');
    const {physics,actors,start,end}=fixture;
    physics.step(stepSeconds);
    const state=new Float64Array(actors.length*stateStride);
    for(let i=0;i<actors.length;i++){
        const {actor,body}=actors[i],position=actor.transform.position,origin=Math.floor((start+i)/groupSize)*12;
        // The fixture is independent only while this conservative envelope holds.
        if(position[0]<origin-3||position[0]>origin+7)throw Error('Island envelope exceeded');
        state.set(position,i*stateStride);state.set(body.velocity,i*stateStride+3);
    }
    return {start,end,state,contacts:physics.stats.dynamicContacts,joints:physics.stats.joints};
}
const stats=values=>{values.sort((a,b)=>a-b);return {p50:values[Math.floor(values.length*.5)],p95:values[Math.ceil(values.length*.95)-1],samples:values.length};};
function partitions(count,lanes){
    // The nominal half split would cut a contact/joint component. Keep every
    // connected fixture group intact, including the rope crossing that split.
    const middle=Math.ceil(count/2/groupSize)*groupSize;
    return lanes===1?[[0,count]]:[[0,middle],[middle,count]];
}
export async function auditPhysicsIslands({cores,memoryHint,resourceWorkers=0,availableBytes,bodyCount=1004,steps=64,signal,onProgress=()=>{}}){
    if(!Number.isSafeInteger(bodyCount)||bodyCount<12||bodyCount>5000||bodyCount%groupSize||!Number.isSafeInteger(steps)||steps<4||steps>120)throw Error('Invalid island audit workload');
    const stateBytes=bodyCount*stateStride*8,traceBytes=stateBytes*steps;
    const plan=physicsWorkerPlan({cores,memoryHint,resourceWorkers,availableBytes,requiredBytes:traceBytes+stateBytes*2});
    const report={scope:'Independent authored contact and rope components; actual Workers, step barrier, state transfer; no dynamic island discovery, scripts, GPU, runtime migration or certification',plan,bodyCount,steps,stateBytes,traceBytes,runs:[],passed:false};
    if(plan.lanes<2)return {...report,status:'not-admitted',reason:plan.reason};
    const execute=async(lanes,trace,record)=>{
        const ranges=partitions(bodyCount,lanes),jobs=new VisualChunkJobs({module:import.meta.url,exportName:'prepareIslandAudit',resolve:()=>null,workers:lanes,maxBytes:stateBytes});
        const submit=(input)=>jobs.submit(0,0,{chunkSize:1,input,signal,maxBytes:stateBytes});
        try{
            const ready=await Promise.all(ranges.map(([start,end])=>submit({kind:'init',start,end})));
            if(ready.some(({payload},i)=>payload.start!==ranges[i][0]||payload.end!==ranges[i][1]))throw Error('Island initialization mismatch');
            const times=[];let contacts=0,joints=0;
            for(let step=0;step<steps;step++){
                signal?.throwIfAborted();const begin=performance.now();
                const result=await Promise.all(ranges.map(([start])=>submit({kind:'step',start})));
                const elapsed=performance.now()-begin;if(step>=Math.floor(steps/3))times.push(elapsed);
                let c=0,j=0;
                for(let lane=0;lane<result.length;lane++){
                    const {payload:p}=result[lane],[start,end]=ranges[lane];
                    if(p.start!==start||p.end!==end||!(p.state instanceof Float64Array)||p.state.length!==(end-start)*stateStride)throw Error('Island state mismatch');
                    c+=p.contacts;j+=p.joints;
                    if(record)trace[step].state.set(p.state,start*stateStride);
                    else{
                        const a=new Uint32Array(p.state.buffer),b=new Uint32Array(trace[step].state.buffer,start*stateStride*8,a.length);
                        for(let k=0;k<a.length;k++)if(a[k]!==b[k])throw Error(`Island parity mismatch at step ${step}, lane ${lane}`);
                    }
                }
                if(record){trace[step].contacts=c;trace[step].joints=j;}
                else if(c!==trace[step].contacts||j!==trace[step].joints)throw Error('Island constraint counts differ');
                contacts+=c;joints+=j;
            }
            if(!contacts||!joints)throw Error('Island fixture did not exercise contacts and joints');
            return {lanes,ranges,wall:stats(times),contacts,joints,transport:jobs.report()};
        }finally{jobs.close();}
    };
    try{
        for(const order of [[1,2],[2,1]]){
            const trace=Array.from({length:steps},()=>({state:new Float64Array(bodyCount*stateStride)}));
            onProgress(order.join(' / '));const first=await execute(order[0],trace,true),second=await execute(order[1],trace,false);
            report.runs.push({order,exact:true,results:[first,second]});
        }
        report.passed=true;report.status='completed';
    }catch(error){report.status='failed';report.error=String(error.message??error);}
    return report;
}

// Actual runtime fixture. Unlike the earlier feasibility test, the coordinator
// discovers the components itself. Contacts/joints can merge and split between
// ticks; floor motion exercises the same shape and sweep path as scalability.
export function configureSimulation(engine,{adaptiveCount,adaptiveScenario}){
    const count=adaptiveCount,floor=adaptiveScenario==='floor';
    if(![1000,2500,5000].includes(count)||!['floor','islands'].includes(adaptiveScenario))throw Error('Invalid adaptive physics fixture');
    const {world,physics}=engine,actors=[],side=Math.ceil(Math.sqrt(count));
    if(floor){const a=world.createActant('floor');a.transform.setPosition(0,-.25,0).setScale(150,.5,150);a.addComponent('collider',{type:'box'});}
    for(let i=0;i<count;i++){
        const a=world.createActant('adaptive-'+i,true,{guid:'adaptive-'+i});
        const p=floor?[(i%side-side/2)*1.2,.225,(Math.floor(i/side)-side/2)*1.2]:[Math.floor(i/4)*12+[0,.85,2.4,3.25][i%4],2,0];
        a.transform.setPosition(...p);if(floor)a.transform.setScale(.45,.45,.45);
        a.addComponent('collider',{type:floor||i%4!==3?'box':'sphere'});
        const rb=a.addComponent('rigidbody',{type:'dynamic',allowSleep:false,gravityScale:floor?1:0,velocity:[floor?.05:i%2?-.4:.4,0,.05],friction:.5});actors.push({a,rb,p});
    }
    if(!floor){
        for(let i=0;i<count;i+=4)actors[i+1].a.addComponent('joint',{type:'rope',connected:actors[i+2].a,length:1.4});
        // Reset contact fixture outside physics timing, changing actual graph
        // connectivity on successive steps. The floor fixture is continuous.
        engine.fixedSystems.add((_dt,{fixedFrame})=>{
            const mode=fixedFrame%3;
            for(let i=0;i<count;i++){
                const {a,rb,p}=actors[i];a.transform.setPosition(p[0]+(i%4>=2&&mode===1?-1.1:0),p[1],p[2]);
                rb.velocity[0]=i%2?-.4:.4;rb.velocity[1]=0;rb.velocity[2]=.05;
                if(i%4===1)a.setComponentEnabled('joint',mode!==2);
            }
        });
    }
    const state=new Float64Array(count*6);
    return {actants:actors.map(({a})=>a),metrics:()=>{
        for(let i=0;i<count;i++){const {a,rb}=actors[i];state.set(a.transform.position,i*6);state.set(rb.velocity,i*6+3);}
        const {stepMs,staticColliders,dynamicBodies,dynamicContacts,joints,narrowTests,dynamicIterations}=physics.stats;
        return {state,stepMs,staticColliders,dynamicBodies,dynamicContacts,joints,narrowTests,dynamicIterations};
    }};
}

function sameBytes(a,b){
    if(a.byteLength!==b.byteLength)return false;
    const x=new Uint32Array(a),y=new Uint32Array(b);
    for(let i=0;i<x.length;i++)if(x[i]!==y[i])return false;
    return true;
}
// One report, real SimulationWorker protocol and the production nested lane.
// Pairwise comparison keeps only the current sample, not a 64-step trace.
export async function auditAdaptivePhysics({cores,memoryHint,resourceWorkers=0,availableBytes,counts=[1000,2500,5000],steps=40,signal,onProgress=()=>{},open=null}){
    if(!Array.isArray(counts)||!counts.length||counts.some(n=>![1000,2500,5000].includes(n))||!Number.isSafeInteger(steps)||steps<20||steps>120)throw Error('Invalid adaptive audit workload');
    const report={scope:'Authoritative runtime; continuous floor motion and reset contact/joint graph; alternating serial/adaptive step order; step and snapshot round trip reported separately and together; exact matrices and Float64 state per step; no GPU, no physical RAM measurement; separate from checkpoint gates',counts,steps,runs:[],passed:false};
    if(globalThis.crossOriginIsolated!==true||typeof SharedArrayBuffer!=='function')return {...report,status:'not-admitted',reason:'shared-memory-unavailable'};
    if(!open){const {SimulationWorker}=await import('../../../src/core/simulation-worker.js');open=(url,options)=>SimulationWorker.open(url,options);}
    try{
        for(const count of counts){
            // Account the current two matrices and source/received state arrays.
            const sampleBytes=count*(16*4+6*8*2)*2,remaining=Math.max(0,availableBytes-sampleBytes);
            // Charge the larger of the two fixture working sets, including
            // the new exact-edge cache and remote numeric roster. A group of
            // four contributes at most six contacts and one joint.
            const maxContacts=count*3/2,maxJoints=count/4;
            const motionBytes=Math.ceil(count/2)*15*8+128+4;
            const contactBytes=count*20+(maxContacts+maxJoints)*8+(count*12+maxContacts*8+4)*8+4;
            const plan=physicsWorkerPlan({cores,memoryHint,resourceWorkers,availableBytes:remaining,requiredBytes:Math.max(motionBytes,contactBytes)});
            if(plan.lanes<2){report.runs.push({count,status:'not-admitted',plan,sampleBytes});continue;}
            for(const scenario of ['floor','islands']){
                signal?.throwIfAborted();onProgress(`${count} · ${scenario}`);
                const admission=new Int32Array(new SharedArrayBuffer(4));Atomics.store(admission,0,remaining);
                const clients=[],buffers=[null,null],times=[[],[]],wall=[[],[]],pack=[[],[]],snapshot=[[],[]],total=[[],[]];let contacts=0,joints=0,last=null,parallelSamples=0;
                const abort=()=>{Atomics.store(admission,0,0);for(const c of clients)c.dispose();};
                signal?.addEventListener('abort',abort,{once:true});
                try{
                    for(let i=0;i<2;i++){
                        const client=await open(import.meta.url,{startPaused:true,clock:{fixedHz:60},simulation:{adaptiveCount:count,adaptiveScenario:scenario,...(i?{parallelContactAdmission:admission}:{})}});
                        clients.push(client);signal?.throwIfAborted();
                    }
                    for(let step=0;step<steps;step++){
                        signal?.throwIfAborted();const results=[];
                        for(const lane of [step%2,1-step%2]){
                            const start=performance.now(),advanced=await clients[lane].step(),elapsed=performance.now()-start;
                            const sample=await clients[lane].snapshot(buffers[lane]),end=performance.now();buffers[lane]=sample.buffer;results[lane]=sample;
                            if(advanced.timing.fixedFrame!==step+1||sample.timing.fixedFrame!==step+1)throw Error('Adaptive fixture fixed-step mismatch');
                            if(step>=12){times[lane].push(sample.metrics.stepMs);wall[lane].push(elapsed);pack[lane].push(sample.packMs);snapshot[lane].push(end-start-elapsed);total[lane].push(end-start);}
                        }
                        const [a,b]=results,m=a.metrics,n=b.metrics;
                        if(!sameBytes(a.buffer,b.buffer)||!sameBytes(m.state.buffer,n.state.buffer)||['staticColliders','dynamicBodies','dynamicContacts','joints','narrowTests','dynamicIterations'].some(k=>m[k]!==n[k]))throw Error(`Adaptive parity mismatch ${scenario}/${count}/${step}`);
                        contacts+=m.dynamicContacts;joints+=m.joints;
                        if(b.physicsParallel){const next=b.physicsParallel.motionSteps+b.physicsParallel.parallelSteps;if(next>(last?.motionSteps??0)+(last?.parallelSteps??0))parallelSamples++;last=b.physicsParallel;}
                    }
                    if(scenario==='islands'&&(!contacts||!joints))throw Error('Adaptive fixture did not exercise constraints');
                    report.runs.push({count,scenario,status:'completed',exact:true,plan,sampleBytes,contacts,joints,parallelSamples,serial:{physics:stats(times[0]),wall:stats(wall[0]),pack:stats(pack[0]),snapshotRoundTrip:stats(snapshot[0]),stepAndSnapshot:stats(total[0])},adaptive:{physics:stats(times[1]),wall:stats(wall[1]),pack:stats(pack[1]),snapshotRoundTrip:stats(snapshot[1]),stepAndSnapshot:stats(total[1]),lane:last}});
                }finally{signal?.removeEventListener('abort',abort);Atomics.store(admission,0,0);await Promise.allSettled(clients.map(c=>c.close()));}
            }
        }
        report.passed=report.runs.some(r=>r.status==='completed')&&report.runs.every(r=>r.status==='not-admitted'||r.exact===true);report.status=report.passed?'completed':'not-admitted';
    }catch(error){report.status='failed';report.error=String(error.message??error);}
    return report;
}
