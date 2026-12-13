import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world.js';
import { Clock } from '../src/core/clock.js';
import { Script, ScriptSystem } from '../src/core/scripts.js';
import { Physics } from '../src/physics/physics.js';
import { PhysicsPresentation } from '../src/core/physics-presentation.js';
import { auditUnifiedUpdate, assessCheckpoint, assessLowEndEvidence, completeAuditPassed } from '../editor/audits/unified-update-audit.js';

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`);

test('Unified Update: physical position, sword, camera and script rates at 15/30/60/120 FPS',()=>{
    const report=auditUnifiedUpdate();assert.equal(report.passed,true);assert.equal(report.results.length,16);
    for(const r of report.results){assert.equal(r.calls,r.scriptHz);assert.equal(r.steps,60);assert.equal(r.frames,r.fps+1);close(r.dt,1);close(r.positionX,2);assert.ok(r.maxTrajectoryError<1e-5);assert.ok(r.heldFrames<=(r.fps===120?2:r.fps===60?1:0));}
    assert.ok(report.results.every(r=>r.maxSwordError<1e-5&&r.maxCameraError<1e-5&&r.maxPhysicsError===0));
    assert.equal(report.results[3].heldFrames,2);
    assert.equal(report.physicsHotPath.mass.contacts,500);assert.equal(report.physicsHotPath.mass.referencesReleased,true);
    assert.equal(report.poseHotPath.maxError,0);assert.equal(report.poseHotPath.posesPerBatch,50);
    assert.equal(report.camera.passed,true);assert.equal(report.camera.results.length,70);
    assert.ok(report.camera.results.every(r=>r.steps===60&&r.maxError<=1e-6));
});
test('onUpdate has no arguments, read-only per-instance dt, stable average frequency and no presentation callbacks',()=>{
    const engine={world:new World(),clock:new Clock()},scripts=new ScriptSystem(engine),a=engine.world.createActant();
    let calls=0,total=0,init=0,disabled=0,destroyed=0;
    class Logic extends Script {
        static updateHz=23;
        onInitialize(){init++;assert.equal(this.dt,0);}
        onUpdate(){assert.equal(this.actant,a);assert.equal(arguments.length,0);assert.throws(()=>{this.dt=10;},TypeError);calls++;total+=this.dt;}
        onDisable(){disabled++;}
        onDestroy(){destroyed++;}
    }
    const entry=scripts.add(a,Logic);
    for(let i=0;i<60;i++){scripts.step(1/60);}
    assert.equal(calls,23);close(total,1);assert.equal(init,1);
    entry.enabled=false;scripts.step(1/60);assert.equal(disabled,1);
    for(let i=0;i<10;i++)scripts.step(1/60);
    entry.enabled=true;for(let i=0;i<3;i++)scripts.step(1/60);
    assert.equal(calls,24);close(total,1.05);scripts.dispose();assert.equal(destroyed,1);
});
test('reject mixed legacy and unified update and invalid frequencies',()=>{
    for(const Type of [class extends Script{onUpdate(){} update(){}},class extends Script{static updateHz=61;onUpdate(){}}]){
        const engine={world:new World(),clock:new Clock()},scripts=new ScriptSystem(engine);scripts.add(engine.world.createActant(),Type);
        assert.throws(()=>scripts.step(1/60),/Legacy|updateHz/);scripts.dispose();
    }
});
function fixture(){
    const w=new World(),p=new Physics(w),v=new PhysicsPresentation(w),a=w.createActant();
    a.addComponent('rigidbody',{type:'dynamic',gravityScale:0,velocity:[2,0,0]});a.addComponent('collider',{type:'box',halfExtents:[.5,.5,.5]});
    const child=w.createActant();a.addChild(child);child.transform.setPosition(1,0,0);
    return {w,p,v,a,child};
}
test('visual matrices have distinct cache versions and do not contaminate collider queries',()=>{
    const {p,v,a,child}=fixture();v.capture(p,1);p.step(1/60);v.complete();const x=a.transform.position[0];
    const auth=a.transform.update()[12],version=a.transform.version;close(auth,x);const hit=p.raycast([-2,0,0],[1,0,0]);
    v.begin(.5,1);try{close(a.transform.update()[12],x*.5);close(child.transform.update()[12],1+x*.5);assert.notEqual(a.transform.version,version);close(p.raycast([-2,0,0],[1,0,0]).distance,hit.distance);close(a.transform.updateSimulation()[12],x);close(a.transform.position[0],x);}finally{v.end();}
    close(a.transform.update()[12],x);assert.equal(a.transform.version,version);
});
test('teleport, reparent, floating-origin shift, and stale frame invalidate interpolation',()=>{
    for(const change of [(a)=>a.transform.setPosition(30,0,0),(a,w)=>w.createActant().addChild(a),(a,w)=>w.rebaseOrigin(100,0)]){
        const {w,p,v,a}=fixture();v.capture(p,1);p.step(1/60);v.complete();change(a,w);v.begin(.5,1);try{close(a.transform.update()[12],a.transform.updateSimulation()[12]);}finally{v.end();}
    }
    const {p,v,a}=fixture();v.capture(p,1);p.step(1/60);v.complete();v.begin(.5,0);try{close(a.transform.update()[12],a.transform.position[0]);}finally{v.reset();}
});

test('rate APIs use the calling script dt, preserve absolute setters and reject use outside onUpdate',()=>{
    for(const hz of [15,30,60]){
        const engine={world:new World(),clock:new Clock()},scripts=new ScriptSystem(engine),a=engine.world.createActant();
        class Move extends Script {static updateHz=hz;onUpdate(){const t=this.actant.transform;t.moveAt(2,0,0);t.rotateAt(0,1,0);t.scaleAt(0,.5,0);}}
        scripts.add(a,Move);for(let i=0;i<60;i++)scripts.step(1/60);
        close(a.transform.position[0],2);close(a.transform.rotation[1],1);close(a.transform.scale[1],1.5);
        assert.throws(()=>a.transform.moveAt(1,0,0),/onUpdate/);assert.equal(engine.world.scriptDelta,undefined);
        a.transform.setPosition(100,0,0);close(a.transform.position[0],100);scripts.dispose();
    }
});
test('TRS presentation rotates and scales child matrices without changing simulation, including shortest-arc rotation',()=>{
    const {p,v,a,child}=fixture();a.transform.setRotation(0,Math.PI*170/180,0);v.capture(p,1);
    a.transform.setRotation(0,-Math.PI*170/180,0).setScale(3,3,3);v.complete();
    const authoritative=Array.from(child.transform.updateSimulation());v.begin(.5,1);
    try{const m=child.transform.update();close(m[12],-2);close(m[14],0);close(m[0],-2);assert.deepEqual(Array.from(child.transform.updateSimulation()),authoritative);}
    finally{v.end();}assert.deepEqual(Array.from(child.transform.update()),authoritative);
});
test('rate context restored on failure, and simulated bodies reject direct rate transforms',()=>{
    const engine={world:new World(),clock:new Clock()},scripts=new ScriptSystem(engine),a=engine.world.createActant();
    a.addComponent('rigidbody',{type:'dynamic'});class Bad extends Script {onUpdate(){this.actant.transform.moveAt(1,0,0);}}
    scripts.add(a,Bad);assert.throws(()=>scripts.step(1/60),/physics\/controller/);assert.equal(engine.world.scriptDelta,undefined);scripts.dispose();
});

// Changing a render cap must not reset or retime the active script schedule.
test('render cap changes preserve the cadence and physics commands of a 15 Hz script',()=>{
    const world=new World(),clock=new Clock({fps:60}),physics=new Physics(world),scripts=new ScriptSystem({world,clock});
    const a=world.createActant();a.addComponent('character',{gravityScale:0,speed:2});
    let calls=0,dtSum=0;
    class Walk extends Script {static updateHz=15;onInitialize(){physics.setCharacterMove(a,1,0);}onUpdate(){calls++;dtSum+=this.dt;physics.setCharacterMove(a,calls>=8?-1:1,0);}}
    scripts.add(a,Walk);
    let frames=0;
    const tick=i=>clock.tick(i*1000/120,dt=>{scripts.step(dt);physics.step(dt);},()=>frames++);
    for(let i=0;i<=60;i++)tick(i);
    assert.equal(calls,7);assert.equal(clock.fixedFrame,30);assert.equal(frames,31);close(a.transform.position[0],1);
    clock.setFPS(15);
    for(let i=61;i<=120;i++)tick(i);
    assert.equal(calls,15);assert.equal(clock.fixedFrame,60);close(dtSum,1);
    assert.ok(frames>=38&&frames<=39);
    // The direction change occurs on step 32, not on a presentation boundary.
    close(a.transform.position[0],2/60*2);scripts.dispose();
});

test('rate presentation smooths 5 Hz authored TRS without mutating authoritative state; setters invalidate immediately',()=>{
    const world=new World(),clock=new Clock({fps:120}),physics=new Physics(world),presentation=new PhysicsPresentation(world),scripts=new ScriptSystem({world,clock}),a=world.createActant();
    const child=world.createActant();a.addChild(child);child.transform.setPosition(1,0,0);
    class Rate extends Script{static updateHz=5;onUpdate(){this.actant.transform.moveAt(2,0,0).rotateAt(0,2,0).scaleAt(0,.5,0);}}
    scripts.add(a,Rate);let last=null,held=0,maxJump=0;
    for(let i=0;i<=240;i++)clock.tick(i*1000/120,(dt,t)=>{presentation.startStep(t.fixedTime,dt);scripts.step(dt);presentation.capture(physics,t.fixedFrame);physics.step(dt);presentation.complete();},(dt,alpha,legacy,t)=>{
        presentation.begin(alpha,t.fixedFrame);try{
            const m=a.transform.update(),authoritative=a.transform.updateSimulation(),x=m[12];
            close(authoritative[12],a.transform.position[0]);
            if(last!==null&&i>=26){if(x===last)held++;maxJump=Math.max(maxJump,Math.abs(x-last));}
            const cm=child.transform.update();close(cm[12],m[12]+m[0]);close(cm[14],m[14]+m[2]);
            last=x;
        }finally{presentation.end();}
    });
    close(a.transform.position[0],4);close(a.transform.rotation[1],4);close(a.transform.scale[1],2);
    assert.ok(held<=1,`held ${held}`);assert.ok(maxJump<.018,`jump ${maxJump}`);
    a.transform.setPosition(100,0,0);presentation.begin(.5,clock.fixedFrame);try{close(a.transform.update()[12],100);}finally{presentation.end();}
    a.destroy();assert.equal(presentation.rateRecords.size,0);scripts.dispose();
});

import {updateCameraController,cameraViewTarget} from '../src/core/camera.js';
import {cameraRelativeMove} from '../src/core/input.js';

test('camera presentation follows interpolated target without changing authoritative camera or physics queries',()=>{
    const {w,p,v,a}=fixture(),camera=w.createActant('Camera');
    camera.addComponent('camera');const c=camera.addComponent('cameraController',{mode:'thirdPerson',target:a.guid,collision:true});
    updateCameraController(camera,null,0,p);
    v.capture(p,1);p.step(1/60);updateCameraController(camera,null,1/60,p);v.complete();
    const pose=Array.from(camera.transform.updateSimulation()),state=JSON.stringify(c.controlState),view=Array.from(c.viewDelta),move=cameraRelativeMove(camera,0,1);
    v.begin(.5,1);try{
        assert.ok(updateCameraController(camera,null,0,p,v));
        const visual=camera.transform.update(),target=a.transform.update();
        close(visual[12],target[12]);close(cameraViewTarget(camera)[0],target[12]);
        assert.notEqual(visual[12],pose[12]);assert.deepEqual(cameraRelativeMove(camera,0,1),move);
        assert.deepEqual(Array.from(camera.transform.updateSimulation()),pose);assert.deepEqual(c.viewDelta,view);assert.equal(JSON.stringify(c.controlState),state);
    }finally{v.end();}
    assert.deepEqual(Array.from(camera.transform.update()),pose);assert.equal(v.cameraView(camera),null);
});

test('flying camera uses existing TRS interpolation and consumes a mouse delta only in the fixed step',()=>{
    const w=new World(),p=new Physics(w),v=new PhysicsPresentation(w),camera=w.createActant('Camera');
    camera.addComponent('camera');camera.addComponent('cameraController',{mode:'freeFly',speed:6,sensitivity:.01});
    let reads=0;const input={readCameraControls(){reads++;return {x:0,y:0,z:1,dx:Math.PI*50,dy:0,wheel:0,buttons:2};}};
    v.capture(p,1);v.captureCamera(camera);updateCameraController(camera,input,1/60,p);v.complete();
    const auth=Array.from(camera.transform.updateSimulation()),move=cameraRelativeMove(camera,0,1);
    v.begin(.5,1);try{
        assert.equal(updateCameraController(camera,input,0,p,v),false);assert.equal(reads,1);
        const m=camera.transform.update(),point=cameraViewTarget(camera,m);
        close(m[12],.05);close(m[14],0);close(point[0]-m[12],Math.SQRT1_2);close(point[2]-m[14],Math.SQRT1_2);
        assert.deepEqual(cameraRelativeMove(camera,0,1),move);assert.deepEqual(Array.from(camera.transform.updateSimulation()),auth);
    }finally{v.end();}
    camera.transform.setPosition(10,0,0);v.begin(.5,1);try{close(camera.transform.update()[12],10);}finally{v.end();}
});

function checkpointFixture(){
    return {passed:true,auditEnvironment:{mode:'reference-4gb',referencePassed:true},workerScene:{snapshotTransport:{passed:true,steps:120,snapshots:121,deltaSnapshots:119,fullSnapshots:2,fullBytes:8228000,wireBytes:193852,maxBitDifferences:0,peakWorkerBytes:136000},soak:{passed:true,seconds:300,validationError:null,results:['static','physics','animated'].map(variant=>({variant,passed:true,released:true,result:{status:'measured',seconds:100,droppedSimulationTime:0,budget:{withinBudget:true},frames:6000,fixedSteps:6000},memory:[{},{}]}))},scalability:{complete:true,results:[1000,2500,5000].flatMap(count=>['static','physics','animated'].map(variant=>({count,variant,status:'measured',droppedSimulationTime:0,budget:{withinBudget:true}})))}},nativeTextures:{regionalCompression:{passed:true}},localTextureGLB:{status:'loaded',referenceFixture:true,file:'krampus.glb',fileBytes:34116444,triangles:800000,textures:[{},{},{}],residentBytes:67108944,released:true,accountedBudget:{passed:true},browserRaf:{samples:2},persistentReload:{passed:true,browserRaf:{samples:2}},performanceTargets:{coldRafUnder100ms:true,warmRafUnder100ms:true,coldMaxSliceUnder32ms:true,coldRGBAWriteUnder32ms:true,warmMaxSliceUnder32ms:true},reloadCycles:{passed:true,coldRelease:{released:true},results:[1,2,3].map(cycle=>({cycle,released:true,cacheHits:3,rangeBytes:67108944,rafSamples:2,rafMaxMs:16,maxSliceMs:2}))}}};
}
test('checkpoint approval requires reference coverage, not just functional success',()=>{
    const r=checkpointFixture();assert.equal(assessCheckpoint(r).status,'passed');
    const variants=[x=>{x.workerScene.soak.results[2].variant='static';},x=>{x.workerScene.snapshotTransport.wireBytes=null;},x=>{x.localTextureGLB={status:'not-selected'};},x=>{x.localTextureGLB.performanceTargets.warmMaxSliceUnder32ms=null;},x=>{x.auditEnvironment.mode='native';},x=>{x.nativeTextures.regionalCompression={status:'unsupported'};},x=>{x.workerScene.scalability.results[8].status='budget-limited';x.workerScene.scalability.complete=false;},x=>{x.localTextureGLB.reloadCycles.results.pop();},x=>{x.localTextureGLB.reloadCycles.results[2].rafSamples=0;},x=>{x.workerScene.scalability.results[8]={...x.workerScene.scalability.results[0]};}];
    for(const change of variants){const sample=structuredClone(r);change(sample);assert.equal(assessCheckpoint(sample).status,'incomplete');assert.equal(sample.passed,true);}
});
test('checkpoint fails for actual regressions without rewriting functional status',()=>{
    for(const change of [x=>{x.workerScene.soak.results[0].released=false;},x=>{x.workerScene.snapshotTransport.maxBitDifferences=1;},x=>{x.passed=false;},x=>{x.localTextureGLB.performanceTargets.coldRafUnder100ms=false;},x=>{x.workerScene.scalability.results[0].droppedSimulationTime=.01;},x=>{x.workerScene.scalability.results[0].budget.withinBudget=false;},x=>{x.localTextureGLB.reloadCycles.results[1].released=false;},x=>{x.localTextureGLB.reloadCycles.results[2].maxSliceMs=32;},x=>{x.localTextureGLB.reloadCycles.results[1].cacheHits=2;}]){const r=checkpointFixture();change(r);assert.equal(assessCheckpoint(r).status,'failed');}
});

test('stationary physical endpoints skip visual publication; moving typed endpoints retain quaternion interpolation',()=>{
    const w=new World(),p=new Physics(w),v=new PhysicsPresentation(w),still=w.createActant(),moving=w.createActant();
    for(const a of [still,moving])a.addComponent('rigidbody',{type:'dynamic',gravityScale:0,velocity:[0,0,0]});
    moving.getComponent('rigidbody').velocity[0]=2;
    v.capture(p,1);p.step(1/60);moving.transform.setRotation(.1,.2,.3);v.complete();
    v.begin(.5,1);try{assert.equal(still.transform.presenting,false);assert.equal(moving.transform.presenting,true);close(moving.transform.update()[12],moving.transform.position[0]/2);assert.ok(moving.transform.update().every(Number.isFinite));}finally{v.end();}
});

test('completed presentation keeps only changed endpoints and recaptures a formerly stationary body',()=>{
    const {p,v,a,child}=fixture(),rb=a.getComponent('rigidbody');
    rb.velocity.fill(0);v.capture(p,1);p.step(1/60);v.complete();
    assert.equal(v.records.length,0);v.begin(.5,1);assert.equal(a.transform.presenting,false);assert.equal(child.transform.presenting,false);v.end();
    rb.velocity[0]=2;v.capture(p,2);p.step(1/60);v.complete();
    assert.equal(v.records.length,1);v.begin(.5,2);try{close(a.transform.update()[12],a.transform.position[0]/2);close(child.transform.update()[12],1+a.transform.position[0]/2);}finally{v.end();}
    rb.velocity.fill(0);v.capture(p,3);p.step(1/60);v.complete();assert.equal(v.records.length,0);
    v.begin(.5,3);try{close(a.transform.update()[12],a.transform.position[0]);}finally{v.end();}
});

test('fixed phase shares active component roster and captures all endpoints before integration',async()=>{
    const {stepSimulation}=await import('../src/core/simulation-step.js');
    const w=new World(),p=new Physics(w),v=new PhysicsPresentation(w),a=w.createActant(),b=w.createActant();
    a.addComponent('rigidbody',{type:'dynamic',gravityScale:0,velocity:[2,0,0],allowSleep:false});
    b.addComponent('rigidbody',{type:'dynamic',gravityScale:0,velocity:[0,0,0],allowSleep:false});
    b.transform.setPosition(4,0,0);a.transform.updateSimulation();b.transform.updateSimulation();
    w.transformObservers=new Set([t=>{if(t.actant===a)b.transform.setPosition(10,0,0);}]);
    const query=w.query,counts=new Map();w.query=function(type){counts.set(type,(counts.get(type)??0)+1);return query.call(this,type);};
    const engine={world:w,physics:p,physicsPresentation:v,scripts:{step(){}},animation:{update(){}},fixedSystems:new Set()};
    stepSimulation(engine,1/60,{fixedFrame:1,fixedTime:1/60});
    assert.equal(counts.get('rigidbody'),1);assert.equal(counts.get('character'),1);
    assert.equal(b.transform.position[0],10);assert.equal(v.records.length,2);
    v.begin(.5,1);try{close(b.transform.update()[12],7);close(a.transform.update()[12],a.transform.position[0]/2);}finally{v.end();}
    assert.equal(p.stepBodies.length,0);assert.equal(p.stepCharacters.length,0);
    assert.throws(()=>p.step(1/60,null,null,{capture(){throw Error('capture failed');}},2),/capture failed/);
    assert.equal(p.stepBodies.length,0);assert.equal(p.stepCharacters.length,0);
});


test('translation with identical nonzero Euler endpoints retains exact normalized quaternion interpolation',async()=>{
    const {fromEuler,slerpQuat,composeQuatTRS}=await import('../src/core/math.js');
    const {p,v,a}=fixture();a.transform.setRotation(.37,-.23,.49).setScale(1.2,.8,1.7);
    v.capture(p,1);p.step(1/60);v.complete();
    const r=v.records[0],expected=new Float32Array(16),trs=new Float64Array(10);
    for(const alpha of [0,.1,.5,.9]){
        for(let i=0;i<3;i++){trs[i]=r.before[i]+(r.after[i]-r.before[i])*alpha;trs[i+7]=r.before[i+6]+(r.after[i+6]-r.before[i+6])*alpha;}
        slerpQuat(fromEuler(r.before,new Float64Array(4),3),fromEuler(r.after,new Float64Array(4),3),alpha,trs,0,0,3);
        composeQuatTRS(trs,0,expected);v.begin(alpha,1);try{assert.deepEqual(r.local,expected);}finally{v.end();}
    }
});

// Consecutive equal linear endpoints reuse the exact matrix; different scale,
// rotation and observer callbacks retain the original independent calculation.
test('presentation linear reuse is bit exact for equal and distinct endpoints',async()=>{
    const {fromEuler,slerpQuat,composeQuatTRS}=await import('../src/core/math.js');
    const w=new World(),p=new Physics(w),v=new PhysicsPresentation(w),actors=[];
    for(let i=0;i<6;i++){
        const a=w.createActant();a.addComponent('rigidbody',{type:'dynamic',gravityScale:0,velocity:[i+1,0,0]});
        a.transform.setPosition(i*4,0,0).setRotation(.37,-.23,.49).setScale(1.2,.8,1.7);actors.push(a);
    }
    v.capture(p,1);p.step(1/60);
    actors[2].transform.setRotation(-.2,.4,.9);actors[3].transform.setScale(.8,2,1);v.complete();
    const trs=new Float64Array(10),expected=new Float32Array(16);
    for(const observers of [false,true]){
        if(observers)w.transformObservers=new Set([()=>{}]);
        for(const alpha of [0,.1,.5,.9]){
            v.begin(alpha,1);
            try{for(const r of v.records){
                for(let i=0;i<3;i++){trs[i]=r.before[i]+(r.after[i]-r.before[i])*alpha;trs[i+7]=r.before[i+6]+(r.after[i+6]-r.before[i+6])*alpha;}
                slerpQuat(fromEuler(r.before,new Float64Array(4),3),fromEuler(r.after,new Float64Array(4),3),alpha,trs,0,0,3);
                composeQuatTRS(trs,0,expected);assert.deepEqual(r.local,expected);assert.deepEqual(r.trs,trs);
            }}finally{v.end();}
        }
    }
});


test('physical hierarchy identity and captured TRS remain exact after mutable parent and endpoint edits',()=>{
    const w=new World(),p=new Physics(w),v=new PhysicsPresentation(w),container=w.createActant(),nested=w.createActant(),a=w.createActant();
    container.addChild(nested);nested.addChild(a);
    a.addComponent('rigidbody',{type:'dynamic',gravityScale:0,velocity:[1,0,0]});
    assert.equal(p.supportsMotion(a),true);
    for(let i=0;i<16;i++){
        const matrix=new Float32Array(16);matrix[0]=matrix[5]=matrix[10]=matrix[15]=1;
        matrix[i]+=.125;nested.transform.setLocalMatrix(matrix);
        assert.equal(p.supportsMotion(a),false,`matrix index ${i}`);
        nested.transform.clearLocalMatrix();assert.equal(p.supportsMotion(a),true);
    }
    container.transform.setPosition(1,0,0);assert.equal(p.supportsMotion(a),false);
    container.transform.setPosition(0,0,0);assert.equal(p.supportsMotion(a),true);
    const ancestorBody=container.addComponent('rigidbody',{type:'dynamic'});assert.equal(p.supportsMotion(a),false);
    ancestorBody.enabled=false;assert.equal(p.supportsMotion(a),true);
    for(const [kind,setter] of [['position','setPosition'],['rotation','setRotation'],['scale','setScale']]){
        for(let axis=0;axis<3;axis++){
            v.capture(p,1,[a.getComponent('rigidbody')],[]);
            const r=v.records[0],before=Array.from(r.before),next=Array.from(a.transform[kind]);next[axis]+=.125;
            a.transform[setter](...next);v.complete();assert.equal(v.records.length,1);
            assert.deepEqual(Array.from(r.before),before);
            assert.deepEqual(Array.from(r.after),[...a.transform.position,...a.transform.rotation,...a.transform.scale]);
            v.capture(p,2,[a.getComponent('rigidbody')],[]);v.complete();assert.equal(v.records.length,0);
        }
    }
});

test('physical presentation skips empty rate lookups while preserving live channel cancellation and character fallback',()=>{
    const w=new World(),p=new Physics(w),v=new PhysicsPresentation(w),a=w.createActant(),free=w.createActant();
    const rb=a.addComponent('rigidbody',{type:'dynamic',gravityScale:0,velocity:[1,0,0]});
    a.transform.setPosition(0,2,0);assert.equal(v.rateRecords.size,0);
    v.startStep(1/60,1/60);w.scriptDelta=1/60;
    try{free.transform.moveAt(2,0,0).rotateAt(0,1,0);}finally{w.scriptDelta=undefined;}
    const channels=v.rateRecords.get(free.transform).channels;
    assert.deepEqual([...channels.keys()],['position','rotation']);
    a.transform.setPosition(0,3,0);assert.equal(v.rateRecords.size,1);
    free.transform.setPosition(7,0,0);assert.deepEqual([...channels.keys()],['rotation']);
    free.transform.setRotation(0,0,0);assert.equal(v.rateRecords.size,0);
    v.capture(p,1);p.step(1/60);v.complete();assert.equal(v.records.length,1);
    const x=a.transform.position[0];
    v.begin(.5,1);try{close(a.transform.update()[12],x/2);}finally{v.end();}
    rb.enabled=false;
    v.begin(.5,1);try{assert.equal(a.transform.presenting,false);close(a.transform.update()[12],x);}finally{v.end();}
    const c=a.addComponent('character',{});
    v.begin(.5,1);try{assert.equal(a.transform.presenting,true);close(a.transform.update()[12],x/2);}finally{v.end();}
    c.enabled=false;
    v.begin(.5,1);try{assert.equal(a.transform.presenting,false);close(a.transform.update()[12],x);}finally{v.end();}
});


test('borrowed physics roster shares only synchronous parent eligibility and revalidates next capture',()=>{
    const w=new World(),p=new Physics(w),v=new PhysicsPresentation(w),parent=w.createActant(),other=w.createActant();
    const body=container=>{const a=w.createActant();container.addChild(a);a.addComponent('rigidbody',{type:'dynamic'});return a;};
    const a=body(parent),b=body(parent),c=body(other),d=body(parent);
    b.transform.setLocalMatrix(b.transform.local);
    const bodies=p.stepBodies;bodies.push(...[a,b,c,d].map(a=>a.getComponent('rigidbody')));
    v.capture(p,1,bodies,[]);assert.deepEqual(v.records.map(r=>r.actant),[a,c,d]);
    other.transform.setPosition(1,0,0);parent.addComponent('rigidbody',{type:'dynamic'});
    v.capture(p,2,bodies,[]);assert.equal(v.records.length,0);
    parent.getComponent('rigidbody').enabled=false;other.transform.setPosition(0,0,0);b.transform.clearLocalMatrix();
    v.capture(p,3,bodies,[]);assert.deepEqual(v.records.map(r=>r.actant),[a,b,c,d]);
});

test('moving capture slots survive reordering, stationary filtering and removal without stale endpoints',()=>{
    const w=new World(),p=new Physics(w),v=new PhysicsPresentation(w),actors=Array.from({length:3},()=>w.createActant());
    const bodies=actors.map(a=>a.addComponent('rigidbody',{type:'dynamic'}));
    v.capture(p,1,bodies,[]);const records=v.records.slice();
    actors[0].transform.setPosition(1,0,0);actors[2].transform.setPosition(3,0,0);v.complete();
    assert.deepEqual(v.records,[records[0],records[2]]);
    v.capture(p,2,[bodies[2],bodies[1],bodies[0]],[]);
    assert.deepEqual(v.records,[records[2],records[1],records[0]]);
    assert.equal(v.records[0].before[0],3);assert.equal(v.records[2].before[0],1);
    actors[1].destroy();actors[2].transform.setPosition(4,0,0);v.complete();
    v.capture(p,3,[bodies[2]],[]);assert.deepEqual(v.records,[records[2]]);assert.equal(v.records[0].before[0],4);
});

test('independent audit preserves a thrown failure and still runs BC7 and product',async()=>{
    const {recordAudit}=await import('../editor/audits/unified-update-audit.js');
    const report={},calls=[];
    await recordAudit(report,'soak',()=>{calls.push('soak');throw Error('continuity');});
    await recordAudit(report,'nativeTextures',()=>{calls.push('bc7');return {passed:true,regionalCompression:{passed:true}};});
    await recordAudit(report,'product',()=>{calls.push('product');return {passed:true};});
    assert.deepEqual(calls,['soak','bc7','product']);assert.equal(report.soak.passed,false);assert.match(report.soak.stack,/continuity/);assert.equal(report.nativeTextures.regionalCompression.passed,true);assert.equal(report.product.passed,true);
});

test('low-end evidence never certifies hardware from a budget profile or browser hints',()=>{
    const r=checkpointFixture();r.checkpoint=assessCheckpoint(r);const original=structuredClone(r.checkpoint);
    Object.assign(r.auditEnvironment,{hardwareEmulated:false,deviceMemoryHint:32,logicalProcessors:14});
    assert.equal(assessLowEndEvidence(r).hardwareClass,'nonreference-hints');assert.equal(assessLowEndEvidence(r).physicalCertification.status,'not-established');
    Object.assign(r.auditEnvironment,{deviceMemoryHint:4,logicalProcessors:4});
    const evidence=assessLowEndEvidence(r);assert.equal(evidence.hardwareClass,'reference-hints');assert.equal(evidence.physicalCertification.status,'pending-operator-verification');assert.equal(evidence.physicalCertification.requiredConsecutivePasses,2);assert.equal(evidence.scalability.length,9);assert.equal(evidence.scalability[0].submissionHz,null);assert.deepEqual(r.checkpoint,original);
    r.auditEnvironment.hardwareEmulated=true;assert.equal(assessLowEndEvidence(r).hardwareClass,'unverified');assert.equal(assessLowEndEvidence({}).hardwareClass,'unverified');
});

function completeFixture(){
    const r=checkpointFixture();r.mode='complete';
    for(const key of ['cpu','worker','workerScene','renderWork','nativeVertexPacking','nativeTextures','physicsAB','product','deviceLifecycle','packagedRuntime','localTextureGLB'])r[key]={...r[key],passed:true};
    r.gpu={status:'completed'};r.physicsIslands={status:'completed',passed:true};r.adaptivePhysics={status:'completed',passed:true};
    return r;
}

test('complete audit cannot approve failed or missing device recovery or final restoration',()=>{
    const r=completeFixture();assert.equal(completeAuditPassed(r),true);
    for(const lifecycle of [undefined,{passed:false,status:'error'},{passed:false,status:'not-run'},{passed:'true'}]){
        const sample={...r,deviceLifecycle:lifecycle};sample.passed=completeAuditPassed(sample);
        assert.equal(sample.passed,false);assert.equal(assessCheckpoint(sample).checks.functional,'fail');
    }
    assert.equal(completeAuditPassed({...r,restoreError:'restore failed'}),false);
    assert.equal(completeAuditPassed({...r,error:'audit failed'}),false);
});

test('complete audit requires every mandatory suite and accepts only explicit optional nonadmission',()=>{
    const r=completeFixture();
    for(const key of ['cpu','worker','workerScene','renderWork','nativeVertexPacking','nativeTextures','physicsAB','product','deviceLifecycle','packagedRuntime','gpu','localTextureGLB','adaptivePhysics','physicsIslands']){
        assert.equal(completeAuditPassed({...r,[key]:undefined}),false,key);
    }
    for(const key of ['adaptivePhysics','physicsIslands']){
        for(const invalid of [{},{status:'completed',passed:false},{status:'unknown',passed:true},{status:'failed',passed:true}])assert.equal(completeAuditPassed({...r,[key]:invalid}),false,key);
        assert.equal(completeAuditPassed({...r,[key]:{status:'not-admitted',passed:false}}),true,key);
    }
    const optional={...r,localTextureGLB:{status:'not-selected'}};optional.passed=completeAuditPassed(optional);
    assert.equal(optional.passed,true);assert.equal(assessCheckpoint(optional).status,'incomplete');
    assert.equal(completeAuditPassed({...r,mode:'product-only'}),false);
});

test('constrained reference selects best-effort evidence without masking strict loss or unrelated failures',()=>{
 const r=checkpointFixture();Object.assign(r.auditEnvironment,{hardwareEmulated:false,deviceMemoryHint:4,logicalProcessors:4});
 r.workerScene.scalability.results[8].droppedSimulationTime=.4;
 const row={status:'measured',workerTargets:5000,seconds:10,qualityEnd:{active:true},instanceProcessing:{samples:300},frames:300,physicsDebtEndSeconds:.01,cpuRecoverySkips:0,fixedSteps:400,droppedSimulationTime:3,budget:{withinBudget:true},submissionsPerSecond:30,frameIntervalsMs:{p95:45},workerPipeline:{dynamicBodies:4997,sleepingBodies:4997,observedDebtMaxSeconds:.016,runtimePolicy:'best-effort',workerStepMeanMs:20,workerStepP95Ms:22,workerStepSamples:120}};
 r.workerScene.bestEffort={passed:true,status:'passed',windowMs:10000,fixedHz:60,targetSubmissions:28,validationError:null,results:[{...row,optimized:false,workerPipeline:{...row.workerPipeline,sleepingBodies:0}},{...row,optimized:true}]};
 let result=assessCheckpoint(r);assert.equal(result.status,'passed');assert.equal(result.simulationPolicy,'best-effort');assert.equal(result.strictSimulationContinuity,'fail');
 for(const patch of [{cpuRecoverySkips:1},{submissionsPerSecond:27},{physicsDebtEndSeconds:.1},{droppedSimulationTime:undefined}]){const x=structuredClone(r);Object.assign(x.workerScene.bestEffort.results[1],patch);assert.equal(assessCheckpoint(x).checks.simulationContinuity,'fail');}
 const missing=structuredClone(r);delete missing.workerScene.bestEffort;assert.equal(assessCheckpoint(missing).checks.simulationContinuity,'incomplete');
 const high=structuredClone(r);Object.assign(high.auditEnvironment,{deviceMemoryHint:32,logicalProcessors:14});assert.equal(assessCheckpoint(high).checks.simulationContinuity,'fail');
 r.localTextureGLB.performanceTargets.coldRafUnder100ms=false;assert.equal(assessCheckpoint(r).status,'failed');
});
