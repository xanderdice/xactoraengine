// Diagnostic fixtures shared by the browser lab and optional developer-only Node runner.
// No runtime dependency. Equal numerical state (including signed zero) is required.
export function assertExact(a,b,label='benchmark parity'){
    if(typeof a==='number'&&!Number.isFinite(a))throw Error(label+': non-finite state');
    if(Object.is(a,b))return;
    if(a!==null&&b!==null&&typeof a==='object'&&typeof b==='object'){
        const keys=Object.keys(a);
        if(a.constructor===b.constructor&&(!Array.isArray(a)||a.length===b.length)&&keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k))){
            for(const k of keys)assertExact(a[k],b[k],label);return;
        }
    }
    throw Error(label+': different states');
}
// The comparison kernels return timings in input order. The report instead
// names the historical reference and candidate consistently in both passes.
export function orientPhysicsRows(rows,referenceFirst){
    if(!referenceFirst)for(const row of rows)if(Object.hasOwn(row,'base'))[row.base,row.candidate]=[row.candidate,row.base];
    return rows;
}
export async function loadPhysicsModules(root){
    const load=path=>import(new URL(path,root));
    return {...await load('src/core/world.js'),...await load('src/physics/physics.js'),...await load('src/core/physics-presentation.js'),...await load('src/physics/compound.js'),...await load('src/core/simulation-step.js')};
}
function fixture({World,Physics},n){const w=new World(),p=new Physics(w),entities=[];for(let i=0;i<n;i++){const e=w.createActant('body'+i,true,{guid:'body'+i});e.addComponent('collider',{type:i%4<2?'box':'sphere'});const rb=e.addComponent('rigidbody',{type:'dynamic',gravityScale:0,mass:1+i%3,friction:.6,restitution:.4});entities.push({e,rb,pos:[Math.floor(i/2)*4+(i%2)*.85,2,0]});}return {p,entities};}
function reset({entities}){for(const [i,{e,rb,pos}] of entities.entries()){e.transform.setPosition(...pos);rb.velocity=[i%2?-1:1,0,i%2?.4:-.4];}}
function snapshot({p,entities}){const {stepMs,...stats}=p.stats;return {stats,states:entities.map(({e,rb})=>[...e.transform.position,...rb.velocity])};}
function stats(a){a.sort((a,b)=>a-b);return {p50:a[Math.floor(a.length*.5)],p95:a[Math.ceil(a.length*.95)-1]};}

export function compareContactAndRay(modules,onResult=()=>{}){
    const results=[],emit=value=>{results.push(value);onResult(value);};
    for(const n of [50,200,1000]){const fixtures=modules.map(m=>fixture(m,n)),times=[[],[]];for(let i=0;i<45;i++){for(const j of [i%2,1-i%2]){const f=fixtures[j];reset(f);const start=performance.now();f.p.step(1/60);if(i>=15)times[j].push(performance.now()-start);}assertExact(snapshot(fixtures[0]),snapshot(fixtures[1]));}emit({n,contacts:fixtures[0].p.stats.dynamicContacts,base:stats(times[0]),candidate:stats(times[1])});}
    // Bounded ray: all dynamic boxes are outside its bounds. Shape creation is real.
    for(const n of [100,1000,5000]){const fixtures=modules.map(({World,Physics})=>{const w=new World(),p=new Physics(w);for(let i=0;i<n;i++){const e=w.createActant('box'+i,true,{guid:'box'+i});e.transform.setPosition(100+i*4,2,10);e.addComponent('collider',{type:'box'});e.addComponent('rigidbody',{type:'dynamic'});}return p;}),times=[[],[]];for(let i=0;i<65;i++)for(const j of [i%2,1-i%2]){const p=fixtures[j],start=performance.now();const hit=p.raycast([0,2,0],[1,0,0],{maxDistance:5});if(i>=15)times[j].push(performance.now()-start);assertExact(hit,null);assertExact(p.queryStats.dynamicCandidates,0);}emit({n,scenario:'bounded-ray',base:stats(times[0]),candidate:stats(times[1])});}

    // A moving bounded ray forces ordered index updates and checks both the
    // nearest hit and the effect of mutable collider extents. No sleeping.
    const moving=modules.map(({World,Physics})=>{
        const w=new World(),p=new Physics(w),actors=[];
        for(let i=0;i<5000;i++){
            const a=w.createActant('ray'+i,true,{guid:'ray'+i});
            a.transform.setPosition(2+i*2,2,0);
            a.addComponent('collider',{type:'box',halfExtents:[.4,.4,.4]});
            a.addComponent('rigidbody',{type:'dynamic',allowSleep:false});actors.push(a);
        }
        return {p,actors};
    }),rayTimes=[[],[]];
    for(let i=0;i<65;i++){
        const hits=[];
        for(const j of [i%2,1-i%2]){
            const {p,actors}=moving[j],a=actors[0];
            a.transform.setPosition(2,2,i%2?2:0);
            a.getComponent('collider').halfExtents[0]=i%3?.4:.6;
            const start=performance.now(),hit=p.raycast([0,2,0],[1,0,0],{maxDistance:5});
            if(i>=15)rayTimes[j].push(performance.now()-start);
            hits[j]=hit?{guid:hit.actant.guid,distance:hit.distance,normal:hit.normal,point:hit.point}:null;
        }
        assertExact(hits[0],hits[1],'moving bounded ray '+i);
    }
    emit({n:5000,scenario:'moving-bounded-ray',exact:true,base:stats(rayTimes[0]),candidate:stats(rayTimes[1])});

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
     assertExact(trace(sustained[0]),trace(sustained[1]),'continuous fixed step '+step);
    }
    emit({scenario:'continuous mixed parity',steps:180,exact:true});
    return results;
}

function floorFixture({World,Physics,PhysicsPresentation,stepSimulation},n,moving){
    const w=new World(),p=new Physics(w),v=new PhysicsPresentation(w),floor=w.createActant(),actors=[],side=Math.ceil(Math.sqrt(n));
    floor.transform.setPosition(0,-.25,0).setScale(100,.5,100);floor.addComponent('collider',{type:'box'});
    for(let i=0;i<n;i++){
        const a=w.createActant();a.transform.setPosition((i%side-(side-1)/2)*1.2,.225,(Math.floor(i/side)-(side-1)/2)*1.2).setScale(.45,.45,.45);
        a.addComponent('collider',{type:'box'});a.addComponent('rigidbody',{type:'dynamic',allowSleep:false,...(moving?{velocity:[.5,0,.25]}:{})});actors.push(a);
    }
    const engine={world:w,physics:p,physicsPresentation:v,scripts:{step(){}},animation:{update(){}},fixedSystems:new Set()};
    return {w,p,v,actors,engine,stepSimulation};
}
const stat=v=>({...stats(v),samples:v.length});
function present({v,actors},i){v.begin(.5,i);try{for(const a of actors)a.transform.update();}finally{v.end();}}
function exactTrace(f){return f.actors.map(a=>[...a.transform.position,...a.getComponent('rigidbody').velocity,...a.transform.updateSimulation()]);}
function visualTrace(f,i){f.v.begin(.5,i);try{return f.actors.map(a=>Array.from(a.transform.update()));}finally{f.v.end();}}
export function compareIntegration(modules,onResult=()=>{},runtime=false){
    const results=[];
    for(const n of runtime?[2500,5000]:[1000,2500,5000]){
        const f=modules.map(m=>floorFixture(m,n,runtime));
        const time=[[],[]],physics=[[],[]],presentation=[[],[]],capture=[[],[]],complete=[[],[]];
        for(let i=0;i<130;i++)for(const j of [i%2,1-i%2]){
            const x=f[j],{p,v}=x,start=performance.now();
            if(runtime)x.stepSimulation(x.engine,1/60,{fixedTime:(i+1)/60,fixedFrame:i});
            else{v.capture(p,i);p.step(1/60);v.complete();}
            const pm=p.stats.stepMs,before=performance.now();present(x,i);const end=performance.now();
            if(i>=80){time[j].push(end-start);physics[j].push(pm);presentation[j].push(end-before);}
        }
        if(!runtime)for(let i=130;i<150;i++)for(const j of [i%2,1-i%2]){
            const x=f[j],{p,v}=x;let start=performance.now();v.capture(p,i);capture[j].push(performance.now()-start);p.step(1/60);start=performance.now();v.complete();complete[j].push(performance.now()-start);present(x,i);
        }
        assertExact(exactTrace(f[0]),exactTrace(f[1]),'authoritative floor '+n);
        assertExact(visualTrace(f[0],runtime?129:149),visualTrace(f[1],runtime?129:149),'visual floor '+n);
        const result=j=>({total:stat(time[j]),physics:stat(physics[j]),presentation:stat(presentation[j]),...(!runtime?{captureDiagnostic:stat(capture[j]),completeDiagnostic:stat(complete[j])}:{})});
        const row={n,exact:true,...(runtime?{scenario:'moving bodies; real stepSimulation; no scripts or animation workload'}:{}),base:result(0),candidate:result(1)};
        results.push(row);onResult(row);
    }
    return results;
}

const hex=buffer=>Array.from(new Uint8Array(buffer),n=>n.toString(16).padStart(2,'0')).join('');
const sha=async bytes=>hex(await crypto.subtle.digest('SHA-256',bytes));
export async function verifyPhysicsModules(root,identity){
    const rows=[];
    for(const [name,expected] of Object.entries(identity.files)){
        const response=await fetch(new URL(name,root),{cache:'no-store'});
        if(!response.ok)throw Error('Missing physics reference module: '+name);
        const actual=await sha(await response.arrayBuffer());
        if(actual!==expected)throw Error('Physics comparison module differs: '+name);
        rows.push(name+'\0'+actual+'\n');
    }
    if(await sha(new TextEncoder().encode(rows.join('')))!==identity.treeSHA256)throw Error('Physics comparison inventory differs');
    return {version:identity.version,declaredCoreTreeSHA256:identity.coreTreeSHA256,verifiedModuleTreeSHA256:identity.treeSHA256,verifiedFiles:rows.length,agentsSHA256:identity.agentsSHA256};
}
