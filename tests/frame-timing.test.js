import {startReferenceLoop} from '../editor/audits/reference-loop.js';
import test from 'node:test';import assert from 'node:assert/strict';
import {Clock} from '../src/core/clock.js';
import {CPUFrameProfiler} from '../src/gpu/profiler.js';import {xactoraengine} from '../src/engine.js';
import {Physics} from '../src/physics/physics.js';
import {World} from '../src/core/world.js';import {AnimationSystem} from '../src/animation/animator.js';
import {PhysicsPresentation} from "../src/core/physics-presentation.js";
import {cameraRelativeMove} from "../src/core/input.js";
import {createSkeleton,createAnimationClip} from '../src/animation/pose.js';import {auditFrameTiming} from '../editor/audits/frame-timing-audit.js';
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
test('dropped 500ms frames advance directly to the expected skeletal pose at both 60 and 15 FPS',()=>{const a=auditFrameTiming();assert.equal(a.stall.presentations,3);assert.equal(a.stall.samples[1].time,.5);close(a.stall.samples[1].hand[1],1);assert.equal(a.stall.maxSteps,5);assert.equal(a.skippedFrames,58);});
test('irregular cadence does not double count scheduling remainder or lose time on FPS change',()=>{const c=new Clock({fps:30});let sum=0,last=0;for(const t of [0,17,38,59,87,101,126,148,171,189,222,251,300,400,1000]){if(t===101)c.setFPS(60);c.tick(t,()=>{},dt=>{sum+=dt;close(sum,(t-last+last)/1000);last=t;});}close(sum,1);});
test('pause/reset discards background elapsed and bounds variable gameplay delta',()=>{const c=new Clock({fps:0,maxSteps:3});let steps=0;const d=[];const tick=t=>c.tick(t,()=>steps++,(...a)=>d.push(a));tick(0);tick(1000);assert.equal(steps,3);assert.equal(d[1][0],1);assert.equal(d[1][2],.25);c.reset();tick(20000);assert.equal(d[2][0],0);tick(20016);close(d[3][0],.016);});
test('engine render loop routes completed simulation time to gameplay and animation, preserves raw wall delta',()=>{const saved={raf:globalThis.requestAnimationFrame,caf:globalThis.cancelAnimationFrame};let next;globalThis.requestAnimationFrame=f=>{next=f;return 1;};globalThis.cancelAnimationFrame=()=>{};try{const e=Object.create(xactoraengine.prototype),w=new World(),anim=new AnimationSystem(w),actor=w.createActant(),sk=createSkeleton([{}]),clip=createAnimationClip(sk,{duration:2,tracks:[{joint:0,path:'translation',times:[0,2],values:[0,0,0,2,0,0]}]});actor.addComponent('animator',{skeleton:sk,clip,updateHz:60});let fixed=0,game,real;Object.assign(e,{clock:new Clock(),animation:anim,quality:{enabled:false,resetSampling(){}},scripts:{step(){}},fixedSystems:new Set(),unscaledSystems:new Set(),frameSystems:new Set([(dt,a,elapsed)=>{game=dt;real=elapsed;}]),physics:{step(){fixed++;}},visualStreaming:{uploadBytes:0,update(){}},staticStreaming:{update(){}},renderer:{culling:false},audio:{update(){}},camera:null,onError:e=>{throw e;}});startReferenceLoop.call(e);next(0);next(1000);assert.equal(fixed,5);close(game,5/60);assert.equal(real,1);close(anim.getSampleTime(actor),5/60);close(anim.getPose(actor).model[12],5/60);e.stop();startReferenceLoop.call(e);next(50000);close(anim.getSampleTime(actor),5/60);e.stop();}finally{globalThis.requestAnimationFrame=saved.raf;globalThis.cancelAnimationFrame=saved.caf;}});

test('60 Hz jitter does not skip refreshes or alter game time; 120 Hz still respects 30/60 caps',()=>{
 const c=new Clock({fps:60});let n=0,t=0,sum=0;const render=dt=>{n++;sum+=dt;};c.tick(0,()=>{},render);
 for(let i=0;i<600;i++){t+=(1000/60)+(i%2===0?-.9:.9);c.tick(t,()=>{},render);}
 assert.equal(n,601);assert.equal(c.pacingSkips,0);close(sum,10);assert.equal(c.fixedFrame,600);
 for(const fps of [30,60]){const high=new Clock({fps});for(let i=0;i<=120;i++)high.tick(i*1000/120,()=>{},()=>{});assert.equal(high.frame,fps+1);assert.equal(high.pacingSkips,120-fps);}
});
test('pacing retains early phase credit, does not catch up renders after stall, and distinguishes rAF gaps from cap skips',()=>{
 const c=new Clock({fps:60});const samples=[];const tick=t=>c.tick(t,()=>{},(dt,a,legacy,ctx)=>samples.push({...ctx}));
 tick(0);tick(15.8);tick(33.333333333);tick(40);tick(50);tick(100);
 assert.equal(samples.length,5);assert.equal(samples[3].rafCallbacks,2);assert.ok(samples[3].rafMaxGapMs<11);assert.equal(samples[4].rafCallbacks,1);close(samples[4].rafMaxGapMs,50);assert.equal(c.pacingSkips,1);
 c.rebase();tick(5000);assert.equal(samples.at(-1).rafCallbacks,1);assert.equal(samples.at(-1).rafMaxGapMs,0);
});

test('real engine loop suppresses authored physics and scripts in editing, enables both in Play',async()=>{
    const {Physics}=await import('../src/physics/physics.js');const w=new World(),scene=w.createActant('Scene'),body=w.createActant('Body');scene.addChild(body);body.transform.setPosition(0,3,0);body.addComponent('rigidbody',{type:'dynamic'});
    const raf=globalThis.requestAnimationFrame,caf=globalThis.cancelAnimationFrame;let next;globalThis.requestAnimationFrame=f=>{next=f;return 1;};globalThis.cancelAnimationFrame=()=>{};
    const engine=Object.create(xactoraengine.prototype);let scripts=0,fixed=0,frames=0;
    Object.assign(engine,{clock:new Clock(),animation:new AnimationSystem(w),quality:{enabled:false,resetSampling(){}},scripts:{step(){scripts++;}},fixedSystems:new Set([()=>fixed++]),unscaledSystems:new Set(),frameSystems:new Set([()=>frames++]),physics:new Physics(w),visualStreaming:{uploadBytes:0,update(){}},staticStreaming:{update(){}},renderer:{culling:false},audio:{update(){}},camera:null,onError:e=>{throw e;},simulationEnabled:false});
    try{startReferenceLoop.call(engine);next(0);next(100);assert.equal(body.transform.position[1],3);assert.equal(body.getComponent('rigidbody').velocity,undefined);assert.equal(scripts,0);assert.equal(fixed,0);assert.ok(frames>0);
        engine.simulationEnabled=true;next(200);assert.ok(body.transform.position[1]<3);assert.ok(scripts>0&&fixed>0);engine.stop();
    }finally{engine.stop();globalThis.requestAnimationFrame=raf;globalThis.cancelAnimationFrame=caf;}
});


test('manual presentation advances a nominal fixed interval, ignores pause wall time and FPS cap',()=>{
    const c=new Clock({fps:15});let fixed=0,frames=0;
    const simulate=()=>fixed++,render=()=>frames++;
    c.tick(0,simulate,render);c.tick(8,simulate,render);
    assert.throws(()=>c.tick(100,simulate,render,{manualFrame:true}),/Rebase/);
    c.rebase();const before=c.report();
    c.tick(9000,simulate,render,{manualFrame:true});
    assert.equal(frames,2);assert.equal(fixed,1);assert.equal(c.rafTicks,before.rafTicks);
    close(c.time,before.time+c.step);close(c.current.deltaTime,.008+c.step);close(c.acc,.008);
    c.setTimeScale(.5);c.tick(15000,simulate,render,{manualFrame:true});
    close(c.time,before.time+1.5*c.step);assert.equal(fixed,1);assert.equal(frames,3);
    c.setTimeScale(0);c.tick(20000,simulate,render,{manualFrame:true});
    assert.equal(fixed,1);assert.equal(frames,4);close(c.current.deltaTime,0);
    c.setTimeScale(1);const paused=c.time;c.tick(60000,simulate,render);close(c.time,paused);
    c.tick(60000+1000/60,simulate,render);close(c.time,paused+c.step);
    close(c.time,c.fixedTime+c.acc+c.droppedTime);
    const backlog=new Clock({maxSteps:2,timeScale:4});backlog.tick(0,simulate,render);backlog.tick(100,simulate,render);backlog.rebase();
    const debt=backlog.acc,previousFixed=backlog.fixedFrame,previousFrame=backlog.frame;
    backlog.tick(9000,simulate,render,{manualFrame:true});
    assert.equal(backlog.fixedFrame,previousFixed+2);assert.equal(backlog.frame,previousFrame+1);assert.ok(backlog.acc>debt);
});

test('single frame runs real engine pipeline once and does not schedule RAF or resume on failure',()=>{
    const w=new World(),camera=w.createActant('Camera'),body=w.createActant('Body');camera.addComponent('camera');body.transform.setPosition(0,3,0);body.addComponent('rigidbody',{type:'dynamic'});
    const engine=Object.create(xactoraengine.prototype),stages=[];let requests=0;
    const raf=globalThis.requestAnimationFrame,caf=globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame=()=>{requests++;return requests;};globalThis.cancelAnimationFrame=()=>{};
    Object.assign(engine,{clock:new Clock({fps:15}),animation:new AnimationSystem(w),quality:{enabled:false,resetSampling(){},render(c,{timing}){assert.equal(c,camera);assert.equal(timing.isFixed,false);stages.push('render');}},scripts:{step(){stages.push('onUpdate');}},fixedSystems:new Set(),unscaledSystems:new Set(),frameSystems:new Set(),physics:new Physics(w),visualStreaming:{update(){}},staticStreaming:{update(){}},renderer:{culling:false},audio:{update(){stages.push('audio');}},camera,frameCount:0,onError:e=>{throw e;},simulationEnabled:true});
    try{
        startReferenceLoop.call(engine,{singleFrame:true});startReferenceLoop.call(engine,{singleFrame:true});
        assert.deepEqual(stages,['onUpdate','audio','render','onUpdate','audio','render']);
        assert.ok(body.transform.position[1]<3);assert.equal(engine.frameCount,2);
        assert.equal(engine.clock.frame,2);assert.equal(engine.clock.fixedFrame,2);assert.equal(requests,0);assert.equal(engine.running,false);assert.equal(engine.raf,null);
        startReferenceLoop.call(engine);assert.throws(()=>startReferenceLoop.call(engine,{singleFrame:true}),/Pause/);engine.stop();
        engine.frameSystems.add(()=>{throw Error('injected failure');});assert.throws(()=>startReferenceLoop.call(engine,{singleFrame:true}),/injected failure/);assert.equal(engine.running,false);assert.equal(engine.raf,null);assert.equal(requests,1);
    }finally{engine.stop();globalThis.requestAnimationFrame=raf;globalThis.cancelAnimationFrame=caf;}
});


test('engine CPU capture attributes fixed steps across skipped presentations and clears pending marks on pause',t=>{
 const w=new World(),camera=w.createActant('Camera');camera.addComponent('camera');
 const profile=new CPUFrameProfiler(8).configure(),renderer={cpuProfiler:profile,renderSerial:0,stats:{cpuSubmitMs:1},batches:new Map(),culling:false};
 const engine=Object.create(xactoraengine.prototype);let next,now=0,physicsSteps=0;
 const raf=globalThis.requestAnimationFrame,caf=globalThis.cancelAnimationFrame;
 globalThis.requestAnimationFrame=f=>{next=f;return 1;};globalThis.cancelAnimationFrame=()=>{};
 t.mock.method(performance,'now',()=>now);
 const quality={enabled:false,suspended:0,resetSampling(){},render(){profile.begin(++renderer.renderSerial,now);for(let i=0;i<9;i++)profile.mark(now+=.125);}};
 Object.assign(engine,{clock:new Clock({fps:15}),animation:{update(){now+=.75;}},quality,scripts:{step(){now+=.25;}},fixedSystems:new Set([()=>now+=.125]),unscaledSystems:new Set(),frameSystems:new Set([()=>now+=.375]),physics:{step(){physicsSteps++;now+=.5;}},visualStreaming:{update(){now+=.25;}},staticStreaming:{update(){now+=.125;}},renderer,audio:{update(){now+=.125;}},camera,frameCount:0,onError:e=>{throw e;}});
 try{
  startReferenceLoop.call(engine);next(0);next(17);next(34);next(51);assert.equal(profile.report().samples,1);assert.equal(physicsSteps,3);next(68);
  const second=profile.report().spikes.find(s=>s.frame===2);assert.equal(second.physics,2);assert.equal(second.fixedScripts,1);assert.equal(second.fixedSystems,.5);assert.equal(second.updateScripts,0);assert.equal(second.frameSystems,.375);assert.equal(second.streaming,.375);assert.equal(second.animation,3);assert.equal(second.audio,.125);assert.equal(second.rafCallbacks,4);
  next(85);engine.stop();startReferenceLoop.call(engine);next(1000);assert.equal(profile.report().spikes.find(s=>s.frame===3).physics,0);
  engine.simulationEnabled=false;next(1068);const editing=profile.report().spikes.find(s=>s.frame===4);assert.equal(editing.physics,0);assert.equal(editing.updateScripts,0);assert.equal(editing.animation,.75);
  quality.suspended=1;next(1136);assert.equal(profile.report().samples,4);quality.suspended=0;next(1204);assert.equal(profile.report().samples,5);
  profile.configure(false);next(1272);assert.equal(profile.rows,null);assert.equal(profile.gameStages,null);
 }finally{engine.stop();globalThis.requestAnimationFrame=raf;globalThis.cancelAnimationFrame=caf;}
});

test('GPU admission gate skips stale presentations without stopping fixed simulation, and resumes without a catch-up frame burst',()=>{
    const c=new Clock({fps:60});let steps=0,frames=0,allow=true,dt;
    const tick=t=>c.tick(t,()=>steps++,(elapsed,a,l,ctx)=>{frames++;dt=elapsed;close(ctx.time,c.fixedTime);},{canPresent:()=>allow,simulationPresentation:true});
    tick(0);allow=false;for(let i=1;i<=60;i++)tick(i*1000/60);
    assert.equal(steps,60);assert.equal(frames,1);assert.equal(c.presentationSkips,60);allow=true;tick(61*1000/60);
    assert.equal(frames,2);close(dt,61/60);assert.equal(steps,61);
});
test('normal engine queue fences track regular submissions without awaiting GPU in a simulation callback',async()=>{
    const e=Object.create(xactoraengine.prototype),pending=[];e.device={queue:{onSubmittedWorkDone:()=>new Promise(resolve=>pending.push(resolve))}};
    e.trackFrameSubmission();e.trackFrameSubmission();assert.equal(e._gpuInFlight,2);assert.equal(e._gpuPeak,2);
    pending[0]();await Promise.resolve();await Promise.resolve();assert.equal(e._gpuInFlight,1);
    pending[1]();await Promise.resolve();await Promise.resolve();assert.equal(e._gpuInFlight,0);
});

test('bounded GPU admission tolerates delayed completion notification without retiming simulation',async()=>{
    // Synthetic notification lag, not GPU timings. Four refresh intervals can
    // be outstanding even though no CPU work is blocked by the queue.
    async function measure(limit,lag){
        const e=Object.create(xactoraengine.prototype),clock=e.clock=new Clock({fps:60}),pending=[];
        let tick=0,frames=0;
        e.setFrameQueueLimit(limit);
        e.device={queue:{onSubmittedWorkDone:()=>new Promise(resolve=>pending.push({due:tick+lag,resolve}))}};
        for(tick=0;tick<600;tick++){
            while(pending[0]?.due<=tick)pending.shift().resolve();
            await Promise.resolve();await Promise.resolve();
            clock.tick(tick*1000/60,()=>{},()=>{frames++;e.trackFrameSubmission();},{canPresent:()=>e.canSubmitFrame()});
        }
        assert.equal(clock.fixedFrame,599);assert.ok(e.framePipelineReport().peak<=limit);
        while(pending.length)pending.shift().resolve();await Promise.resolve();await Promise.resolve();
        assert.equal(e.framePipelineReport().inFlight,0);assert.equal(e.framePipelineReport().completed,frames);
        return {frames,report:e.framePipelineReport()};
    }
    assert.equal((await measure(2,4)).frames,300);
    assert.equal((await measure(4,4)).frames,600);
    assert.equal((await measure(4,1)).frames,600);
    const slow=await measure(4,20);assert.equal(slow.frames,120);assert.ok(slow.report.skipped>0);
});

test('queue limit can decrease while work is in flight without resetting counters',async()=>{
    const e=Object.create(xactoraengine.prototype),pending=[];e.device={queue:{onSubmittedWorkDone:()=>new Promise(resolve=>pending.push(resolve))}};
    assert.throws(()=>e.setFrameQueueLimit(100),/2–4/);e.setFrameQueueLimit(4);
    for(let i=0;i<4;i++){assert.ok(e.canSubmitFrame());e.trackFrameSubmission();}
    e.setFrameQueueLimit(2);assert.equal(e.canSubmitFrame(),false);
    for(let i=0;i<3;i++){pending[i]();await Promise.resolve();await Promise.resolve();}
    assert.ok(e.canSubmitFrame());pending[3]();await Promise.resolve();await Promise.resolve();
    assert.equal(e.framePipelineReport().inFlight,0);assert.equal(e.framePipelineReport().peak,4);
});

// Production Engine.start, not a second implementation of its scheduling.
test('gameplay camera and input remain fixed when GPU admission rejects every presentation',()=>{
    const raf=globalThis.requestAnimationFrame,caf=globalThis.cancelAnimationFrame;let next;
    globalThis.requestAnimationFrame=f=>{next=f;return 1;};globalThis.cancelAnimationFrame=()=>{};
    try{
        const run=admit=>{
            const world=new World(),camera=world.createActant('Camera'),target=world.createActant('Target'),player=world.createActant('Player');
            camera.addComponent('camera');camera.addComponent('cameraController',{mode:'firstPerson',target:target.guid});
            player.addComponent('character',{playerInput:true,cameraRelative:true,speed:2,gravityScale:0});
            const engine=Object.create(xactoraengine.prototype);let reads=0,renders=0;
            Object.assign(engine,{world,camera,clock:new Clock(),animation:new AnimationSystem(world),physics:new Physics(world),
                physicsPresentation:new PhysicsPresentation(world),quality:{enabled:false,resetSampling(){},render(){renders++;}},
                scripts:{step(){target.transform.setRotation(0,engine.clock.fixedTime*Math.PI/2,0);}},fixedSystems:new Set(),unscaledSystems:new Set(),frameSystems:new Set(),
                _input:{readCameraControls(){reads++;return {x:0,y:0,z:0,dx:reads===15?20:0,dy:0,wheel:0,buttons:2};},clear(){}},
                _readPlayerInput:()=>({x:0,z:1,jump:false}),_cameraRelativeMove:(x,z)=>cameraRelativeMove(camera,x,z),
                canSubmitFrame:()=>admit,renderer:{culling:false},audio:{update(){}},visualStreaming:{update(){}},staticStreaming:{update(){}},
                onError:e=>{throw e;},simulationEnabled:true,frameCount:0});
            startReferenceLoop.call(engine);for(let i=0;i<=1200;i++)next(i*1000/120);engine.stop();
            assert.equal(reads,600);assert.equal(engine.clock.fixedFrame,600);assert.equal(engine.clock.droppedTime,0);assert.ok(!world.presentationEpoch);
            assert.equal(renders,admit?601:0);
            return [...player.transform.position,...camera.transform.updateSimulation(),...camera.getComponent('cameraController').viewDelta];
        };
        assert.deepEqual(run(true),run(false));
    }finally{globalThis.requestAnimationFrame=raf;globalThis.cancelAnimationFrame=caf;}
});


test('conventional audio keeps updating once per CPU callback even at low FPS and total GPU rejection',()=>{
    const w=new World(),camera=w.createActant();camera.addComponent('camera');
    const engine=Object.create(xactoraengine.prototype);let next,calls=0,rendered=0;
    const raf=globalThis.requestAnimationFrame,caf=globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame=f=>{next=f;return 1;};globalThis.cancelAnimationFrame=()=>{};
    Object.assign(engine,{clock:new Clock({fps:.1}),animation:new AnimationSystem(w),quality:{enabled:false,resetSampling(){},render(){rendered++;}},scripts:{step(){}},fixedSystems:new Set(),unscaledSystems:new Set(),frameSystems:new Set(),physics:new Physics(w),visualStreaming:{update(){}},staticStreaming:{update(){}},renderer:{culling:false},audio:{context:{},update(){calls++;}},camera,frameCount:0,canSubmitFrame:()=>false,onError:e=>{throw e;},simulationEnabled:true});
    try{startReferenceLoop.call(engine);for(let i=0;i<=60;i++)next(i*1000/60);assert.equal(calls,61);assert.equal(rendered,0);assert.equal(engine.clock.fixedFrame,60);}
    finally{engine.stop();globalThis.requestAnimationFrame=raf;globalThis.cancelAnimationFrame=caf;}
});
