import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world.js';
import { Clock } from '../src/core/clock.js';
import { Script, ScriptSystem } from '../src/core/scripts.js';
import { Physics } from '../src/physics/physics.js';
import { PhysicsPresentation } from '../src/core/physics-presentation.js';
import { auditUnifiedUpdate } from '../editor/audits/unified-update-audit.js';

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`);

test('Unified Update: physical position, sword, camera and script rates at 15/30/60/120 FPS',()=>{
    const report=auditUnifiedUpdate();assert.equal(report.passed,true);assert.equal(report.results.length,16);
    for(const r of report.results){assert.equal(r.calls,r.scriptHz);assert.equal(r.steps,60);assert.equal(r.frames,r.fps+1);close(r.dt,1);close(r.positionX,2);assert.ok(r.maxTrajectoryError<1e-5);assert.ok(r.heldFrames<=(r.fps===120?2:r.fps===60?1:0));}
    assert.ok(report.results.every(r=>r.maxSwordError<1e-5&&r.maxCameraError<1e-5&&r.maxPhysicsError===0));
    assert.equal(report.results[3].heldFrames,2);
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
