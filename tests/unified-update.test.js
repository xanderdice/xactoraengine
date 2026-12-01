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
