import {Physics,accelerateBody,advanceBody} from './physics.js';
import {bounds} from './spatial.js';
import {Transform} from '../core/world.js';
import {contactBodyStride,contactPairStride,contactTimingFloats,motionHeader,motionStride,contactLaneStatus as status} from './parallel-contacts.js';

// No world, scripts, clocks, GUID registry, graphics or static resources are
// copied into the lane. Only the bounded numeric contact working set is shared.
const entries=[],pairs=[];
const world={originShifts:false,origin:[0,0,0]},physics=new Physics(world),solver=physics.solver;
physics.wake=()=>{throw Error('Unexpected sleeping contact');};
const staticShape={center:[0,0,0],half:[0,0,0]},staticCollider={actant:{},type:'box'},staticBounds={min:[0,0,0],max:[0,0,0]};
const staticEntry={c:staticCollider,s:staticShape,bounds:staticBounds};let staticInstalled=false;
function clearStatic(){if(staticInstalled){physics.grid.clear();staticInstalled=false;}}
function configureStatic(data,hasStatic){
    if(!hasStatic){clearStatic();return;}
    let changed=!staticInstalled;
    for(let k=0;k<3;k++){
        if(!Object.is(staticShape.center[k],data[5+k])||!Object.is(staticShape.half[k],data[8+k]))changed=true;
        staticShape.center[k]=data[5+k];staticShape.half[k]=data[8+k];
    }
    staticCollider.layer=data[11];staticCollider.mask=data[12];staticShape.radius=data[13]<0?undefined:data[13];
    if(changed){clearStatic();bounds(staticShape.center,staticShape.half,undefined,staticBounds);physics.grid.insert(staticEntry);staticInstalled=true;}
}
const motionShape={center:[0,0,0],half:[0,0,0]},motionCollider={actant:{}},motionRB={},position=[0,0,0],velocity=[0,0,0],remain=[0,0,0];
function motion({data,bodies}){
    if(!(data instanceof Float64Array)||!(data.buffer instanceof SharedArrayBuffer)||!Number.isSafeInteger(bodies)||bodies<1||bodies>5000||data.length<motionHeader+bodies*motionStride||!(data[0]>0))throw Error('Invalid motion work');
    const start=performance.now(),dt=data[0],hasStatic=data[4]===1;for(let k=0;k<3;k++)physics.gravity[k]=data[1+k];physics.stats.narrowTests=0;
    configureStatic(data,hasStatic);
    try{
        for(let i=0;i<bodies;i++){
            const o=motionHeader+i*motionStride;
            for(let k=0;k<3;k++){position[k]=data[o+k];velocity[k]=data[o+3+k];motionShape.half[k]=data[o+6+k];}
            motionShape.radius=data[o+9]<0?undefined:data[o+9];motionRB.restitution=data[o+11];motionCollider.layer=data[o+12];motionCollider.mask=data[o+13];
            accelerateBody(velocity,physics.gravity,data[o+10],dt,remain);
            const grounded=advanceBody(physics,motionCollider,motionShape,position,velocity,remain,hasStatic,motionRB);
            for(let k=0;k<3;k++){data[o+k]=position[k];data[o+3+k]=velocity[k];}data[o+14]=Number(grounded);
        }
        data[14]=physics.stats.narrowTests;
    }finally{data[15]=performance.now()-start;}
}

let control;
function entry(){
    const actor={world,children:new Set()},rb={velocity:[0,0,0],sleeping:false};actor.transform=new Transform(actor);
    return {c:{actant:actor},rb,s:{center:[0,0,0],half:[0,0,0]},motionVersion:0};
}
function solve({data,bodies,pairs:count,iterations}){
    if(!(data instanceof Float64Array)||!(data.buffer instanceof SharedArrayBuffer)||!Number.isSafeInteger(bodies)||bodies<1||bodies>5000||!Number.isSafeInteger(count)||count<1||count>8192||!Number.isInteger(iterations)||iterations<1||iterations>12||data.length<bodies*contactBodyStride+count*contactPairStride+contactTimingFloats)throw Error('Invalid contact work');
    clearStatic();
    const start=performance.now(),timingOffset=bodies*contactBodyStride+count*contactPairStride;
    for(let i=0;i<bodies;i++){
        const e=entries[i]??(entries[i]=entry()),o=i*contactBodyStride;
        for(let k=0;k<3;k++){e.s.center[k]=data[o+k];e.s.half[k]=data[o+3+k];e.rb.velocity[k]=data[o+6+k];}
        e.c.actant.transform.position.set(e.s.center);e.c.actant.transform.dirty=true;e.inv=data[o+9];e.s.radius=data[o+10]<0?undefined:data[o+10];e.grounded=data[o+11]===1;e.motionVersion=0;
    }
    entries.length=bodies;let reused=0;
    for(let i=0;i<count;i++){
        const o=bodies*contactBodyStride+i*contactPairStride,a=data[o],b=data[o+1];
        const p=pairs[i]??(pairs[i]={normal:[0,0,0],tangent:[0,0,0],correctionNormal:[0,0,0]}),aEntry=entries[a],bEntry=entries[b];
        // The same pooled records prove that the endpoints were previously
        // validated. Shrinking/regrowing the roster or changing an edge forces
        // validation again; no authored world references cross the boundary.
        if(aEntry&&bEntry&&p.a===aEntry&&p.b===bEntry)reused++;
        else{if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<0||a>=bodies||b>=bodies||a===b)throw Error('Invalid contact endpoints');p.a=aEntry;p.b=bEntry;}
        p.sum=p.a.inv+p.b.inv;p.impulse=0;p.tangent.fill(0);p.aVersion=p.bVersion=0;
        for(let k=0;k<3;k++)p.correctionNormal[k]=p.normal[k]=data[o+2+k];
        p.depth=data[o+5];p.mu=data[o+6];p.target=data[o+7];
    }
    pairs.length=count;const packed=performance.now();solver.iterate(physics,pairs,iterations);const solved=performance.now();
    for(let i=0;i<bodies;i++){
        const e=entries[i],o=i*contactBodyStride;
        for(let k=0;k<3;k++){data[o+k]=e.s.center[k];data[o+6+k]=e.rb.velocity[k];}
        data[o+11]=e.motionVersion;
    }
    data[timingOffset]=packed-start;data[timingOffset+1]=solved-packed;data[timingOffset+2]=performance.now()-solved;data[timingOffset+3]=reused;
}
self.onmessage=({data:message})=>{
    if(message.kind==='init'){
        control=message.control;if(!(control instanceof Int32Array)||control.length!==1||!(control.buffer instanceof SharedArrayBuffer))throw Error('Invalid contact control');
        Atomics.store(control,0,status.READY);Atomics.notify(control,0);return;
    }
    if(!control||Atomics.load(control,0)!==status.BUSY)return;
    try{if(message.kind==='solve')solve(message);else if(message.kind==='motion')motion(message);else throw Error('Unknown physics work');Atomics.store(control,0,status.DONE);}
    catch(error){Atomics.store(control,0,status.FAILED);}
    finally{Atomics.notify(control,0);}
};
