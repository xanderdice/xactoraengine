// The authoritative Worker owns the world, broad phase and joints. The helper
// only evaluates disconnected contact components using the same iteration kernel.
import {Physics} from './physics.js';

export const contactBodyStride=12,contactPairStride=8,motionHeader=16,motionStride=15;
const MIN_CONTACT_PAIRS=256;
const MAX_PARALLEL_BODIES=5000;
const MAX_CONTACT_PAIRS=8192;
const MIN_MOTION_BODIES=1000;
const HELPER_IDLE_STEPS=120;
const HELPER_READY_TIMEOUT_MS=2000;
const CALIBRATION_SAMPLES=8;
const CALIBRATION_WARMUP_STEPS=4;
const HELPER_WAIT_TIMEOUT_MS=8;
const CALIBRATION_MEDIAN_INDEX=4;
const CALIBRATION_TAIL_RATIO=1.05;
const READY=1,BUSY=2,DONE=3,FAILED=4;
export const contactTimingFloats=4;
// Compare against the actual shared record (including helper output), not a
// second authoritative copy. Object.is preserves signed zero.
function writeShared(data,index,value){if(Object.is(data[index],value))return 0;data[index]=value;return 8;}
function writeShared3(data,index,value){return writeShared(data,index,value[0])+writeShared(data,index+1,value[1])+writeShared(data,index+2,value[2]);}
const primitive=type=>type==='box'||type==='sphere';
export const contactLaneStatus={READY,BUSY,DONE,FAILED};

// Rebuild from the current ordered constraint roster: contacts may merge or
// separate islands every step. Joint edges are conservative (even slack ropes).
export function partitionContacts(entries,pairs,joints,parent,counts,lane,jointEdges=null,jointEnd=0){
    const n=entries.length;
    for(let i=0;i<n;i++){parent[i]=i;counts[i]=0;lane[i]=-1;}
    const root=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;};
    const union=(a,b)=>{a=root(a);b=root(b);if(a!==b)parent[b]=a;};
    for(const p of pairs)union(p.aIndex,p.bIndex);
    if(jointEdges){for(let i=pairs.length*2;i<jointEnd;i+=2)union(jointEdges[i],jointEdges[i+1]);}
    else if(joints?.length){
        const byActor=new Map();for(let i=0;i<n;i++)byActor.set(entries[i].c.actant,i);
        for(const j of joints){const a=byActor.get(j.actant),b=byActor.get(j.connected);if(a!==undefined&&b!==undefined)union(a,b);}
    }
    for(let i=0;i<n;i++)parent[i]=root(i);
    for(const p of pairs)counts[parent[p.aIndex]]++;
    let a=0,b=0,islands=0;
    // Greedy allocation by ordered component. Preserve the pair ordering in
    // each lane; the iteration loop never crosses components.
    for(let i=0;i<n;i++)if(counts[i]){islands++;if(a<=b){lane[i]=0;a+=counts[i];}else{lane[i]=1;b+=counts[i];}}
    return {localPairs:a,remotePairs:b,islands};
}

export class ParallelContacts {
    constructor(admission,createWorker){
        if(!(admission instanceof Int32Array)||admission.length!==1||!(admission.buffer instanceof SharedArrayBuffer))throw Error('Invalid physics admission');
        this.admission=admission;this.createWorker=createWorker;
        this.local=[];this.remote=[];this.parent=null;this.counts=null;this.lane=null;this.remoteIndex=null;this.remoteRoster=null;this.edges=null;this.partition=null;this.edgeLength=0;this.actorIndices=new Map();this.velocities=new Set();
        this.worker=null;this.control=null;this.data=null;this.disabled=false;this.contactDisabled=false;this.motionDisabled=false;this.serialSamples=[];this.parallelSamples=[];this.motionSerial=[];this.motionParallel=[];this.idleSteps=0;this.warm=null;this.warmCounts={motion:0,contacts:0};this.lastContacts=0;
        this.stats={partitionHits:0,partitionBuilds:0,partitionMisses:{capacity:0,bodyCount:0,pairCount:0,contactEdges:0,jointEdges:0,edgeCount:0,cold:0},jointMappingHits:0,packedWrittenBytes:0,packedComparedBytes:0,consolidatedWrites:0,consolidatedCompared:0,helperEndpointReuses:0,phaseMs:{contactValidate:0,contactPartition:0,contactPack:0,contactLocalCompute:0,contactHelperPack:0,contactHelperCompute:0,contactHelperCommit:0,contactConsolidate:0,motionValidate:0,motionPack:0,motionHelperCompute:0,motionLocalCompute:0,motionConsolidate:0},motionWarmups:0,contactWarmups:0,binaryTransferBytes:0,coordinatorScratchBytes:0,attempts:0,parallelSteps:0,serialSteps:0,fallbacks:0,islands:0,remotePairs:0,remoteBodies:0,sharedBytes:0,packedBytes:0,waitMs:0,parallelMs:0,motionAttempts:0,motionSteps:0,motionFallbacks:0,motionSerialSteps:0,motionMs:0,motionWaitMs:0,motionReason:'idle',reason:'idle'};
    }
    report(){return {...this.stats,phaseMs:{...this.stats.phaseMs},partitionMisses:{...this.stats.partitionMisses}};}
    scratchBytes(){return (this.parent?.byteLength??0)*5+(this.edges?.byteLength??0);}
    recordPacked(written,compared){this.stats.packedWrittenBytes+=written;this.stats.packedComparedBytes+=compared;}
    close(){this.worker?.terminate();this.worker=null;this.control=null;this.data=null;this.parent=this.counts=this.lane=this.remoteIndex=this.remoteRoster=this.edges=null;this.partition=null;this.edgeLength=0;this.actorIndices.clear();this.velocities.clear();this.local.length=this.remote.length=0;this.stats.sharedBytes=0;this.stats.coordinatorScratchBytes=0;this.warm=null;this.warmCounts.motion=this.warmCounts.contacts=0;}
    maintain(previousContacts=0){
        this.lastContacts=previousContacts;
        // A rejected motion-only lane must not keep shared buffers or a
        // helper alive merely to wait out the idle timeout. Contacts may
        // reopen the existing lane if a qualifying workload appears later.
        const unusedMotion=this.motionDisabled&&previousContacts<MIN_CONTACT_PAIRS&&this.stats.contactWarmups===0&&this.stats.attempts===0;
        if(this.worker&&(unusedMotion||this.contactDisabled&&this.motionDisabled||Atomics.load(this.admission,0)<this.scratchBytes()+(this.data?.byteLength??0)+4||++this.idleSteps>HELPER_IDLE_STEPS))this.close();
    }
    ready(){
        const status=Atomics.load(this.control,0);
        if(status===FAILED||status!==READY&&status!==DONE&&performance.now()-this.startedAt>HELPER_READY_TIMEOUT_MS){this.close();this.disabled=true;return false;}
        if(status===DONE&&this.warm){this.warmCounts[this.warm]++;this.warm=null;}
        return status===READY||status===DONE;
    }
    deny(reason){this.stats.reason=reason;return false;}
    start(){
        this.control=new Int32Array(new SharedArrayBuffer(4));
        try{
            this.worker=this.createWorker();const control=this.control;
            this.worker.onerror=()=>{Atomics.store(control,0,FAILED);Atomics.notify(control,0);};
            this.worker.postMessage({kind:'init',control});this.startedAt=performance.now();this.idleSteps=0;
        }
        catch(error){this.close();this.disabled=true;this.stats.reason='worker-start-failed';return false;}
        return true;
    }
    contactCandidate(entries,pairs){
        if(this.disabled||this.contactDisabled)return this.deny('disabled');
        if(pairs.length<MIN_CONTACT_PAIRS||entries.length>MAX_PARALLEL_BODIES||pairs.length>MAX_CONTACT_PAIRS)return this.deny('workload');
        if(Atomics.load(this.admission,0)<=0){if(this.worker)this.close();return this.deny('admission');}
        return true;
    }
    eligible(physics,entries,pairs){
        // A correction may query the static world or invoke arbitrary transform
        // observers. Do not duplicate these resources or publish partial state.
        if(physics.grid.entries.length||physics.streaming.enabled||physics.world.transformObservers?.size||physics.correctDynamic!==Physics.prototype.correctDynamic||physics.wake!==Physics.prototype.wake)return this.deny('world-dependency');
        const velocities=this.velocities;
        try{for(const e of entries){
            const a=e.c.actant,t=a.transform,v=e.rb.velocity,s=e.s;
            if(a.children.size||t.matrixOverride||!(t.position instanceof Float32Array)||e.rb.sleeping||e.blocked||s.parts||!primitive(e.c.type)||!Array.isArray(v)||v.length!==3||velocities.has(v))return this.deny('body-dependency');
            for(let i=0;i<3;i++)if(!Object.is(s.center[i],t.position[i])||!Number.isFinite(v[i])||!Number.isFinite(s.half[i])||!Number.isFinite(s.center[i]))return this.deny('body-state');
            if(s.radius!=null&&(!Number.isFinite(s.radius)||s.radius<0))return this.deny('body-state');
            velocities.add(v);
        }}finally{velocities.clear();}
        return true;
    }
    serial(physics,solver,pairs,iterations,reason){
        const start=performance.now();solver.iterate(physics,pairs,iterations);this.stats.serialSteps++;this.stats.reason=reason;
        if(this.stats.serialSteps>CALIBRATION_WARMUP_STEPS&&this.serialSamples.length<CALIBRATION_SAMPLES)this.serialSamples.push((performance.now()-start)/pairs.length);
        return true;
    }
    // The existing integration phase only queries static colliders. With no
    // streaming/observers and simple independent bodies, compute a contiguous
    // suffix while the authority integrates the prefix in the original order.
    motionCandidate(n){
        if(this.disabled||this.motionDisabled)return false;
        // Cheap roster test before any shared-memory access or closure allocation.
        if(n<MIN_MOTION_BODIES||n>MAX_PARALLEL_BODIES||Atomics.load(this.admission,0)<=0){this.stats.motionReason='admission-or-workload';return false;}
        return true;
    }
    beginMotion(physics,bodies,dt,shapeFor){
        const begin=performance.now(),n=bodies.length;
        const deny=reason=>{this.stats.motionReason=reason;return null;};
        const statics=physics.grid.entries,staticEntry=statics[0];
        if(!statics.length&&this.lastContacts>=MIN_CONTACT_PAIRS)return deny('contact-priority');
        if(physics.streaming.enabled||physics.world.transformObservers?.size||physics.sweepBody!==Physics.prototype.sweepBody||physics.candidates!==Physics.prototype.candidates||physics.accepts!==Physics.prototype.accepts||statics.length>1||staticEntry&&(staticEntry.c.trigger||!primitive(staticEntry.c.type)||staticEntry.s.parts||staticEntry.s.obb||staticEntry.s.heightfield||staticEntry.s.trimesh||staticEntry.s.convex))return deny('world-dependency');
        // Baseline collection and pending warmups execute the original serial
        // step. Revalidate the complete live roster only before a dispatch.
        if(this.worker){
            this.idleSteps=0;
            if(!this.ready()||this.motionSerial.length<CALIBRATION_SAMPLES){this.stats.motionReason='baseline';return {begin:performance.now(),n,start:Infinity,remoteReady:false};}
        }
        const seen=this.velocities,standardParent=physics.supportsMotion===Physics.prototype.supportsMotion&&physics.supportsMotionParent===Physics.prototype.supportsMotionParent;
        let previousParent=null,parentValid=false;
        for(let k=0;k<3;k++)if(!Number.isFinite(physics.gravity[k]))return deny('body-state');
        try{for(const rb of bodies){
            const a=rb.actant,c=a.components.get('collider'),t=a.transform,v=rb.velocity;
            if(standardParent&&a.parent!==previousParent){previousParent=a.parent;parentValid=!!previousParent&&physics.supportsMotionParent(previousParent);}
            if(!c?.enabled||c.trigger||!primitive(c.type)||a.children.size||!(standardParent?parentValid&&!t.matrixOverride:physics.supportsMotion(a))||a.components.get('character')?.enabled||rb.sleeping||rb.allowSleep===true||physics.autoSleep&&rb.allowSleep!==false||rb.angular===true||!(t.position instanceof Float32Array)||!Array.isArray(v)||v.length!==3||seen.has(v)||!Number.isFinite(rb.gravityScale??1)||!Number.isFinite(rb.restitution??0))return deny('body-dependency');
            for(let k=0;k<3;k++)if(!Number.isFinite(v[k])||!Number.isFinite(t.position[k]))return deny('body-state');
            seen.add(v);
        }}finally{seen.clear();this.stats.phaseMs.motionValidate+=performance.now()-begin;}
        if(!this.worker&&!this.start())return null;
        this.idleSteps=0;
        const batch={begin,n,start:Infinity,remoteReady:false};
        if(!this.ready()||this.motionSerial.length<CALIBRATION_SAMPLES){this.stats.motionReason='baseline';batch.begin=performance.now();return batch;}
        const start=Math.ceil(n/2),floats=motionHeader+(n-start)*motionStride,bytes=floats*8,budget=Atomics.load(this.admission,0),partitionBytes=this.scratchBytes();
        if(bytes+partitionBytes+4>budget)return deny('explicit-byte-budget');
        if(!this.data||this.data.length<floats||this.data.byteLength+partitionBytes+4>budget)this.data=new Float64Array(new SharedArrayBuffer(bytes));
        const data=this.data;
        if(staticEntry&&(!staticEntry.s.center.every(Number.isFinite)||!staticEntry.s.half.every(Number.isFinite)||staticEntry.s.radius!=null&&(!Number.isFinite(staticEntry.s.radius)||staticEntry.s.radius<0)))return deny('static-state');
        const packStart=performance.now();let written=0,compared=0;
        written+=writeShared(data,0,dt)+writeShared3(data,1,physics.gravity)+writeShared(data,4,Number(!!staticEntry));compared+=40;
        if(staticEntry){const {s,c}=staticEntry;written+=writeShared3(data,5,s.center)+writeShared3(data,8,s.half)+writeShared(data,11,c.layer??1)+writeShared(data,12,c.mask??0xffffffff)+writeShared(data,13,s.radius??-1);compared+=72;}
        written+=writeShared(data,14,0);compared+=8;
        for(let i=start;i<n;i++){
            const rb=bodies[i],c=rb.actant.components.get('collider'),p=rb.actant.transform.position,s=shapeFor(rb,i),o=motionHeader+(i-start)*motionStride;
            if(!s.half.every(Number.isFinite)||s.radius!=null&&(!Number.isFinite(s.radius)||s.radius<0))return deny('shape-state');
            written+=writeShared3(data,o,p)+writeShared3(data,o+3,rb.velocity)+writeShared3(data,o+6,s.half);
            written+=writeShared(data,o+9,s.radius??-1)+writeShared(data,o+10,rb.gravityScale??1)+writeShared(data,o+11,rb.restitution??0)+writeShared(data,o+12,c.layer??1)+writeShared(data,o+13,c.mask??0xffffffff)+writeShared(data,o+14,0);compared+=motionStride*8;
        }
        this.recordPacked(written,compared);this.stats.phaseMs.motionPack+=performance.now()-packStart;
        // No authoritative position/velocity has changed. A dispatch failure
        // simply takes the unchanged serial path for the entire step.
        this.startedAt=performance.now();Atomics.store(this.control,0,BUSY);
        try{this.worker.postMessage({kind:'motion',data,bodies:n-start});}
        catch(error){this.close();this.disabled=true;return deny('dispatch-failed');}
        this.stats.sharedBytes=data.byteLength+4;this.stats.coordinatorScratchBytes=partitionBytes;this.stats.packedBytes+=bytes;
        if(this.warmCounts.motion<2){this.warm='motion';this.stats.motionWarmups++;return null;}
        batch.start=start;batch.data=data;batch.localStart=performance.now();this.stats.motionAttempts++;
        return batch;
    }
    finishMotion(physics,batch){
        const start=performance.now(),data=batch.data;this.stats.phaseMs.motionLocalCompute+=start-batch.localStart;
        Atomics.wait(this.control,0,BUSY,HELPER_WAIT_TIMEOUT_MS);this.stats.motionWaitMs+=performance.now()-start;
        let valid=Atomics.load(this.control,0)===DONE&&Number.isSafeInteger(data[14])&&data[14]>=0&&Number.isFinite(data[15])&&data[15]>=0;
        for(let i=batch.start;i<batch.n&&valid;i++){
            const o=motionHeader+(i-batch.start)*motionStride;
            for(let k=0;k<6;k++)if(!Number.isFinite(data[o+k])||k<3&&!Number.isFinite(Math.fround(data[o+k])))valid=false;
            if(data[o+14]!==0&&data[o+14]!==1)valid=false;
        }
        if(!valid){this.stats.motionFallbacks++;this.stats.motionReason='barrier-fallback';this.disabled=true;this.close();return;}
        this.stats.phaseMs.motionHelperCompute+=data[15];physics.stats.narrowTests+=data[14];batch.remoteReady=true;batch.commitStart=performance.now();
    }
    readMotion(batch,index,p,v){
        const o=motionHeader+(index-batch.start)*motionStride,data=batch.data;
        for(let k=0;k<3;k++){p[k]=data[o+k];v[k]=data[o+3+k];}
        return data[o+14]===1;
    }
    // P95 of eight trials is their maximum. Require a median improvement as
    // well; the complete candidate timing includes packing and the barrier.
    worthwhile(serial,parallel){
        const a=serial.slice().sort((x,y)=>x-y),b=parallel.slice().sort((x,y)=>x-y);
        return b[CALIBRATION_MEDIAN_INDEX]<a[CALIBRATION_MEDIAN_INDEX]&&b[CALIBRATION_SAMPLES-1]<=a[CALIBRATION_SAMPLES-1]*CALIBRATION_TAIL_RATIO;
    }
    // Continue checking after calibration: an initially profitable helper can
    // regress when render work, scheduling or scene state changes. Keep only
    // the most recent eight trials and retain the original median/tail limits.
    rejectSample(serial,parallel,sample){
        if(parallel.length===CALIBRATION_SAMPLES)parallel.shift();
        parallel.push(sample);
        return sample>Math.max(...serial)*CALIBRATION_TAIL_RATIO||parallel.length===CALIBRATION_SAMPLES&&!this.worthwhile(serial,parallel);
    }
    recordMotion(batch){
        const elapsed=performance.now()-batch.begin;
        if(batch.remoteReady){
            this.stats.phaseMs.motionConsolidate+=performance.now()-batch.commitStart;this.stats.motionSteps++;this.stats.motionMs+=elapsed;this.stats.motionReason='parallel';
            if(this.rejectSample(this.motionSerial,this.motionParallel,elapsed/batch.n)){this.motionDisabled=true;this.stats.motionReason='latency-regression';}
        }else if(batch.start===Infinity){this.stats.motionSerialSteps++;if(this.stats.motionSerialSteps>CALIBRATION_WARMUP_STEPS&&this.motionSerial.length<CALIBRATION_SAMPLES)this.motionSerial.push(elapsed/batch.n);}
        batch.data=null;
    }
    contactPartition(entries,pairs,joints,budget){
        const n=entries.length,maxEdges=(pairs.length+(joints?.length??0))*2;
        if(Math.max(n,this.parent?.length??0)*20+Math.max(maxEdges,this.edges?.length??0)*4+(this.data?.byteLength??0)+4>budget)return null;
        let resized=false;
        if(!this.parent||this.parent.length<n){resized=true;this.parent=new Int32Array(n);this.counts=new Int32Array(n);this.lane=new Int32Array(n);this.remoteIndex=new Int32Array(n);this.remoteRoster=new Int32Array(n);this.partition=null;}
        if(!this.edges||this.edges.length<maxEdges){resized=true;this.edges=new Int32Array(maxEdges);this.partition=null;}
        if(this.scratchBytes()+4>budget)return null;
        const previous=this.partition;
        let miss=resized?'capacity':!previous?'cold':previous.n!==n?'bodyCount':previous.pairCount!==pairs.length?'pairCount':null,length=0;
        const edges=this.edges;
        for(const p of pairs){if(edges[length]!==p.aIndex||edges[length+1]!==p.bIndex){miss??='contactEdges';edges[length]=p.aIndex;edges[length+1]=p.bIndex;}length+=2;}
        const jointCount=joints?.length??0;
        if(jointCount){
            // Revalidate only the known joint endpoints against the live roster.
            // This is exact, not a revision/hash assumption. Unmapped joints
            // or changed roster indices require the full map again.
            let mapped=this.partition?.pairCount===pairs.length&&this.partition.jointCount===jointCount&&this.partition.allJointsMapped;
            if(mapped)for(let i=0;i<jointCount;i++){
                const o=length+i*2,j=joints[i];
                if(entries[edges[o]]?.c.actant!==j.actant||entries[edges[o+1]]?.c.actant!==j.connected){mapped=false;break;}
            }
            if(mapped){length+=jointCount*2;this.stats.jointMappingHits++;}
            else{
                const byActor=this.actorIndices;
                try{
                    for(let i=0;i<n;i++)byActor.set(entries[i].c.actant,i);
                    for(const j of joints){const a=byActor.get(j.actant),b=byActor.get(j.connected);if(a===undefined||b===undefined)continue;if(edges[length]!==a||edges[length+1]!==b){miss??='jointEdges';edges[length]=a;edges[length+1]=b;}length+=2;}
                }finally{byActor.clear();}
            }
        }
        if(length!==this.edgeLength)miss??='edgeCount';this.edgeLength=length;
        const allJointsMapped=length===(pairs.length+jointCount)*2;
        if(!miss){this.stats.partitionHits++;this.partition.jointCount=jointCount;this.partition.allJointsMapped=allJointsMapped;return this.partition;}
        this.stats.partitionMisses[miss]++;
        const plan=partitionContacts(entries,pairs,null,this.parent,this.counts,this.lane,edges,length);
        this.remoteIndex.fill(-1,0,n);let bodies=0;
        for(const p of pairs)if(this.lane[this.parent[p.aIndex]]===1){this.remoteIndex[p.aIndex]=0;this.remoteIndex[p.bIndex]=0;}
        // Preserve authoritative roster order during consolidation; each lane
        // still iterates the original ordered constraints.
        for(let i=0;i<n;i++)if(this.remoteIndex[i]>=0){this.remoteIndex[i]=bodies;this.remoteRoster[bodies++]=i;}
        this.stats.partitionBuilds++;return this.partition={...plan,n,pairCount:pairs.length,jointCount,allJointsMapped,bodies};
    }
    solve(physics,solver,entries,pairs,iterations,joints){
        if(!this.contactCandidate(entries,pairs))return false;
        // No remote calculation is published while collecting baseline samples.
        // Avoid repeating per-body validation on a known serial step.
        if(this.worker){
            this.idleSteps=0;
            if(!this.ready())return this.serial(physics,solver,pairs,iterations,'warming');
            if(this.serialSamples.length<CALIBRATION_SAMPLES)return this.serial(physics,solver,pairs,iterations,'baseline');
        }
        const begin=performance.now(),eligible=this.eligible(physics,entries,pairs);
        this.stats.phaseMs.contactValidate+=performance.now()-begin;
        if(!eligible)return false;
        if(!this.worker&&!this.start())return false;
        this.idleSteps=0;
        if(!this.ready())return this.serial(physics,solver,pairs,iterations,'warming');
        if(this.serialSamples.length<CALIBRATION_SAMPLES)return this.serial(physics,solver,pairs,iterations,'baseline');
        const partitionStart=performance.now(),plan=this.contactPartition(entries,pairs,joints,Atomics.load(this.admission,0));
        this.stats.coordinatorScratchBytes=this.scratchBytes();
        if(!plan){this.stats.phaseMs.contactPartition+=performance.now()-partitionStart;this.close();return this.deny('explicit-byte-budget');}
        const {localPairs,remotePairs,islands,bodies}=plan;
        this.stats.islands=islands;
        if(!localPairs||!remotePairs||Math.min(localPairs,remotePairs)<pairs.length/4){this.stats.phaseMs.contactPartition+=performance.now()-partitionStart;return this.deny('unbalanced-islands');}
        this.local.length=this.remote.length=0;
        for(const p of pairs)(this.lane[this.parent[p.aIndex]]===0?this.local:this.remote).push(p);
        this.stats.phaseMs.contactPartition+=performance.now()-partitionStart;
        const bodyFloats=bodies*contactBodyStride,pairFloats=remotePairs*contactPairStride,bytes=(bodyFloats+pairFloats+contactTimingFloats)*8;
        const budget=Atomics.load(this.admission,0);
        // Partition/edge arrays + explicitly shared scratch are charged. JS
        // object/engine overhead is not a physical RAM measurement.
        const reserved=bytes+this.scratchBytes()+4;
        try{
            if(reserved>budget){this.close();return this.deny('explicit-byte-budget');}
            if(!this.data||this.data.byteLength<bytes||this.data.byteLength+this.scratchBytes()+4>budget)this.data=new Float64Array(new SharedArrayBuffer(bytes));
            const data=this.data;
            this.stats.sharedBytes=data.byteLength+4;this.stats.coordinatorScratchBytes=this.scratchBytes();this.stats.remotePairs=remotePairs;this.stats.remoteBodies=bodies;this.stats.packedBytes+=bytes;
            const packStart=performance.now();let written=0;
            for(let index=0;index<bodies;index++){
                const e=entries[this.remoteRoster[index]],o=index*contactBodyStride;
                written+=writeShared3(data,o,e.s.center)+writeShared3(data,o+3,e.s.half)+writeShared3(data,o+6,e.rb.velocity);
                written+=writeShared(data,o+9,e.inv)+writeShared(data,o+10,e.s.radius??-1)+writeShared(data,o+11,Number(e.grounded));
            }
            for(let i=0;i<remotePairs;i++){
                const p=this.remote[i],o=bodyFloats+i*contactPairStride;
                written+=writeShared(data,o,this.remoteIndex[p.aIndex])+writeShared(data,o+1,this.remoteIndex[p.bIndex])+writeShared3(data,o+2,p.normal);
                written+=writeShared(data,o+5,p.depth)+writeShared(data,o+6,p.mu)+writeShared(data,o+7,p.target);
            }
            this.recordPacked(written,(bodyFloats+pairFloats)*8);this.stats.phaseMs.contactPack+=performance.now()-packStart;
            this.startedAt=performance.now();Atomics.store(this.control,0,BUSY);
            try{this.worker.postMessage({kind:'solve',data,bodies,pairs:remotePairs,iterations});}
            catch(error){this.close();this.disabled=true;return this.deny('dispatch-failed');}
            if(this.warmCounts.contacts<2){this.warm='contacts';this.stats.contactWarmups++;return this.serial(physics,solver,pairs,iterations,'warming');}
            this.stats.attempts++;
            // The two lanes have disjoint writable bodies. The original solver
            // remains available for the untouched remote subset on failure.
            const localStart=performance.now();try{solver.iterate(physics,this.local,iterations);}catch(error){this.close();this.disabled=true;throw error;}
            this.stats.phaseMs.contactLocalCompute+=performance.now()-localStart;
            const waitStart=performance.now();
            // Never wait on Main; this object is installed only by the simulation
            // Worker entry. Bound the barrier rather than queue additional steps.
            Atomics.wait(this.control,0,BUSY,HELPER_WAIT_TIMEOUT_MS);
            this.stats.waitMs+=performance.now()-waitStart;
            const mergeStart=performance.now();let valid=Atomics.load(this.control,0)===DONE;
            if(valid)for(let i=0;i<bodies&&valid;i++){
                const o=i*contactBodyStride;
                for(let k=0;k<3;k++)if(!Number.isFinite(data[o+k])||!Number.isFinite(data[o+6+k]))valid=false;
                if(!Number.isSafeInteger(data[o+11])||data[o+11]<0)valid=false;
            }
            const timingOffset=bodyFloats+pairFloats;
            if(valid){for(let i=0;i<contactTimingFloats-1;i++)if(!Number.isFinite(data[timingOffset+i])||data[timingOffset+i]<0)valid=false;const hits=data[timingOffset+3];if(!Number.isSafeInteger(hits)||hits<0||hits>remotePairs)valid=false;}
            if(!valid){
                // The helper never mutates authoritative state. Complete the
                // untouched remote subset locally; do not repeat the local lane.
                this.worker.terminate();this.worker=null;this.disabled=true;
                this.stats.fallbacks++;this.stats.reason='barrier-fallback';
                try{solver.iterate(physics,this.remote,iterations);}finally{this.close();}
                return true;
            }
            this.stats.phaseMs.contactHelperPack+=data[timingOffset];this.stats.phaseMs.contactHelperCompute+=data[timingOffset+1];this.stats.phaseMs.contactHelperCommit+=data[timingOffset+2];this.stats.helperEndpointReuses+=data[timingOffset+3];
            let changed=0;
            for(let index=0;index<bodies;index++){
                const e=entries[this.remoteRoster[index]],o=index*contactBodyStride,t=e.c.actant.transform;
                if(data[o+11]){t.setPosition(data[o],data[o+1],data[o+2]);t.markDirty(true);}
                for(let k=0;k<3;k++){
                    if(!Object.is(e.s.center[k],data[o+k])){e.s.center[k]=data[o+k];changed++;}
                    if(!Object.is(e.rb.velocity[k],data[o+6+k])){e.rb.velocity[k]=data[o+6+k];changed++;}
                }
                e.motionVersion=data[o+11];
            }
            this.stats.consolidatedWrites+=changed;this.stats.consolidatedCompared+=bodies*6;
            this.stats.phaseMs.contactConsolidate+=performance.now()-mergeStart;
            const elapsed=performance.now()-begin;this.stats.parallelSteps++;this.stats.parallelMs+=elapsed;this.stats.reason='parallel';
            if(this.rejectSample(this.serialSamples,this.parallelSamples,elapsed/pairs.length)){this.contactDisabled=true;this.stats.reason='latency-regression';}
            return true;
        }finally{this.local.length=this.remote.length=0;}
    }
}
