import {startReferenceLoop,prepareReferenceLoop} from './reference-loop.js';
import {Script,boxGeometry} from '../../src/engine.js';
import {Clock} from '../../src/core/clock.js';
import {World} from '../../src/core/world.js';
import {Physics} from '../../src/physics/physics.js';
import {AnimationSystem} from '../../src/animation/animator.js';
import {createSkeleton,createAnimationClip,samplePose} from '../../src/animation/pose.js';

// Deterministic timestamps, actual CPU animation system and skeletal matrices.
// Never deliberately stall the browser to test dropped presentation frames.
export function auditFrameTiming(){
    const skeleton=createSkeleton([{name:'shoulder'},{name:'hand',parent:0,translation:[1,0,0]}]);
    const q=Math.SQRT1_2,clip=createAnimationClip(skeleton,{duration:1,tracks:[{joint:0,path:'rotation',times:[0,.5,1],values:[0,0,0,1,0,0,q,q,0,0,q,q]}]});
    function run(fps,timestamps){
        const w=new World(),a=w.createActant(),anim=new AnimationSystem(w),clock=new Clock({fps,maxSteps:5});a.addComponent('animator',{skeleton,clip,loop:false,updateHz:60});
        let presentations=0,steps=0,maxSteps=0,elapsed=0,maxGameDelta=0,maxLegacyDelta=0;const samples=[];
        for(const now of timestamps){let n=0;clock.tick(now,()=>{n++;steps++;},(dt,alpha,legacyDelta)=>{elapsed+=dt;maxGameDelta=Math.max(maxGameDelta,dt);maxLegacyDelta=Math.max(maxLegacyDelta,legacyDelta);anim.update(dt);presentations++;const pose=anim.getPose(a),time=anim.getSampleTime(a),reference=samplePose(skeleton,clip,Math.min(1,now/1000),{loop:false}),error=Math.max(...pose.model.map((x,i)=>Math.abs(x-reference.model[i])));samples.push({now,time,hand:[...pose.model.subarray(28,31)],error});});maxSteps=Math.max(maxSteps,n);}
        return {fps,presentations,steps,maxSteps,elapsed,maxGameDelta,maxLegacyDelta,clock:clock.report(),samples};
    }
    const regular=run(60,Array.from({length:61},(_,i)=>i*1000/60)),stall=run(60,[0,500,1000]),lowFPS=run(15,[0,500,1000]);
    for(const r of [regular,stall,lowFPS])if(Math.abs(r.elapsed-1)>1e-8||r.maxSteps>5||r.samples.some(s=>s.error>1e-5))throw Error('Animation presentation clock regression');
    const recovery=auditPhysicsTiming();
    return {mode:'synthetic timestamps; actual CPU skeletal sampling and physics, no GPU benchmark',recovery,regular:{presentations:regular.presentations,elapsed:regular.elapsed,final:regular.samples.at(-1)},stall,lowFPS,expectedHalfSecondHand:[0,1,0],skippedFrames:regular.presentations-stall.presentations};
}

// Actual solver and analytic motion share the clock, with independently bounded catch-up.
export function auditPhysicsTiming(){
 const w=new World(),p=new Physics(w),body=w.createActant();body.transform.setPosition(0,2,0);body.addComponent('collider',{type:'box'});body.addComponent('rigidbody',{type:'dynamic',gravityScale:0,velocity:[2,0,0]});
 const c=new Clock({fps:60}),samples=[];let visualX=0;const tick=t=>c.tick(t,dt=>p.step(dt),(dt,a,l,ctx)=>{visualX+=2*dt;if(!Number.isFinite(visualX))throw Error('Invalid motion');});
 tick(0);tick(500);samples.push({phase:'afterStall',...c.report(),visualX,physicsX:body.transform.position[0]});
 for(let i=31;i<=60;i++)tick(i*1000/60);samples.push({phase:'recovered',...c.report(),visualX,physicsX:body.transform.position[0]});
 if(Math.abs(c.fixedTime-1)>1e-8||Math.abs(body.transform.position[0]-2)>1e-4||Math.abs(visualX-2)>1e-8||c.acc>1e-8||c.droppedTime>1e-8)throw Error('Fixed recovery regression');
 const overflow=new Clock({maxDebt:.5});overflow.tick(0,()=>{},()=>{});overflow.tick(2000,()=>{},()=>{},{canStep:()=>false});const o=overflow.report();if(o.lastSteps!==1||Math.abs(o.droppedSimulationTime-1.5)>1e-8)throw Error('Fixed budget regression');
 return {samples,overflow:o};
}

// Small scripted game running through the actual Engine loop. The caller owns
// the isolated engine and disposes it after this test (including GPU assets).
export async function auditRuntimeSmoke(engine){
    const check=(ok,label)=>{if(!ok)throw Error('Runtime smoke: '+label);};
    const {renderer:r,physics,clock}=engine,doc=globalThis.document;
    check(!doc?.hidden,'tab hidden before start');
    if(!engine.fixedSystems)prepareReferenceLoop(engine);
    const mesh=r.createMesh(boxGeometry()),material=r.createMaterial({unlit:true});
    const floor=engine.createActant('Floor');floor.transform.setPosition(0,-.5,0).setScale(12,1,12);floor.addComponent('collider',{type:'box'});floor.addComponent('render',{mesh,material});
    const wall=engine.createActant('Wall');wall.transform.setPosition(3,1,0).setScale(.4,2,4);wall.addComponent('collider',{type:'box'});wall.addComponent('render',{mesh,material});
    const trigger=engine.createActant('Checkpoint');trigger.transform.setPosition(1,1,0);trigger.addComponent('collider',{type:'box',halfExtents:[.1,1,1],trigger:true});
    const player=engine.createActant('Player'),character=player.addComponent('character');
    const body=engine.createActant('Player model');player.addChild(body);body.transform.setPosition(0,.9,0).setScale(.6,1.8,.6);body.addComponent('render',{mesh,material});
    const camera=engine.createActant('Camera');camera.transform.setPosition(5,4,8);camera.addComponent('camera',{target:[1,1,0],near:.1,far:40,fov:60});engine.camera=camera;
    const calls={initialize:0,enable:0,disable:0,destroy:0,fixed:0,update:0},events=new Set();
    class PlayerScript extends Script{
        onInitialize(){calls.initialize++;}
        onEnable(){calls.enable++;}
        onUpdate(){check(arguments.length===0&&engine.time.isFixed&&this.dt===clock.step&&this.actant===player,'unified clock');calls.fixed++;calls.update++;physics.setCharacterMove(this.actant,1,0);}
        onDisable(){calls.disable++;if(!player.destroyed)physics.setCharacterMove(player,0,0);}
        onDestroy(){calls.destroy++;}
    }
    const entry=engine.scripts.add(player,PlayerScript);
    engine.fixedSystems.add(()=>{for(const e of physics.triggerEvents)if(e.trigger===trigger)events.add(e.type);});
    async function run(steps){
        const goal=clock.fixedFrame+steps,frames=engine.frameCount;
        let listener,timer,visibility;
        const previousError=engine.onError;
        try{
            await new Promise((resolve,reject)=>{
                const details=()=>`fixed=${clock.fixedFrame}/${goal}, frames=${engine.frameCount-frames}, running=${engine.running}, hidden=${!!doc?.hidden}`;
                visibility=()=>{if(doc?.hidden)reject(Error('Runtime smoke interrupted: tab hidden; '+details()));};
                listener=()=>{if(clock.fixedFrame>=goal)resolve();};
                engine.onError=error=>{reject(error);previousError.call(engine,error);};
                doc?.addEventListener('visibilitychange',visibility);
                if(doc?.hidden){visibility();return;}
                engine.frameSystems.add(listener);
                timer=setTimeout(()=>reject(Error('Runtime smoke timed out; '+details())),8000);startReferenceLoop.call(engine);
            });
            check(engine.frameCount>frames,'rendered frames');
        }finally{clearTimeout(timer);doc?.removeEventListener('visibilitychange',visibility);engine.frameSystems.delete(listener);engine.stop();engine.onError=previousError;}
    }
    await run(30);const firstX=player.transform.position[0],paused=clock.report();
    check(character.grounded&&firstX>1,'grounded movement');
    await new Promise(resolve=>setTimeout(resolve,60));
    check(clock.time===paused.time&&clock.fixedFrame===paused.fixedFrame&&player.transform.position[0]===firstX,'pause');
    await run(30);const wallX=player.transform.position[0];
    check(character.grounded&&wallX>firstX&&wallX<2.46,'solid wall');
    check(['enter','stay','exit'].every(x=>events.has(x)),'checkpoint events');
    check(Math.abs(body.transform.update()[12]-wallX)<1e-5,'child world transform');
    entry.enabled=false;await run(3);check(calls.disable===1&&Math.abs(player.transform.position[0]-wallX)<1e-5,'disable');
    entry.enabled=true;await run(3);check(calls.enable===2&&calls.initialize===1,'reenable');
    player.destroy();await run(3);check(calls.destroy===1&&calls.disable===2&&engine.scripts.records.size===0&&!engine.world.actants.has(body.id),'destroy hierarchy and scripts');
    return {firstX,wallX,events:[...events],calls,frames:engine.frameCount,fixedSteps:clock.fixedFrame,paused:true,childDestroyed:body.destroyed};
}

// Independent native devices; no destruction of the operator's live scene.
// The second device reconstructs a bounded authored recipe, not a transparent
// restoration of arbitrary GPU resources or a running simulation session.
export async function auditDeviceLifecycle(create){
    const check=(ok,label)=>{if(!ok)throw Error('GPU lifecycle: '+label);};
    const draw=async probe=>{
        const r=probe.renderer;
        r.setCanvasResolution(16,16);r.setResolutionScale(1);
        probe.device.pushErrorScope('validation');
        let actor,pixels;
        try{
            const mesh=r.createMesh(boxGeometry()),material=r.createMaterial({unlit:true,color:[.25,.5,.75,1]});
            actor=probe.createActant('Recovery fixture');actor.transform.setPosition(0,0,3);actor.addComponent('render',{mesh,material,castShadows:false});
            const camera=probe.createActant('Recovery camera');camera.addComponent('camera',{target:[0,0,3],near:.1,far:10});probe.camera=camera;
            r.render(camera);pixels=await r.readHDR();await probe.device.queue.onSubmittedWorkDone();
            check(r.stats.drawCalls>0&&pixels.length===16*16*4,'fixture did not render');
            actor.setEnabled(false);r.render(camera);const background=await r.readHDR();actor.setEnabled(true);
            check(background.length===pixels.length&&pixels.some((v,i)=>v!==background[i]),'fixture not visible in HDR');
        }finally{const error=await probe.device.popErrorScope();if(error)throw Error('GPU lifecycle validation: '+error.message);}
        return {actor,pixels};
    };
    let probe,replacement;
    try{
        probe=await create();const errors=[];probe.onError=error=>errors.push(error);
        const first=await draw(probe),before=probe.renderer.resources.report();
        check(errors.length===0,'initial device errors');
        probe.startPreview();probe.device.destroy();await probe.device.lost;
        let rejected=false;try{probe.startPreview();}catch(error){rejected=error===probe.deviceLoss;}
        check(!probe.running&&rejected&&errors.length===1&&errors[0]===probe.deviceLoss&&!probe.deviceLoss.cleanupErrors?.length,'loss/stop contract');
        check(!first.actor.destroyed&&first.actor.transform.position[2]===3,'authored state lost');
        const a=probe.dispose(),b=probe.dispose();check(a===b,'concurrent disposal');await a;
        const after=probe.renderer.resources.report();check(after.allocatedBytes===0&&after.resources===0,'retained tracked GPU resources');
        replacement=await create();check(replacement.device!==probe.device,'replacement device not independent');
        const replacementErrors=[];replacement.onError=error=>replacementErrors.push(error);
        const second=await draw(replacement);let differingChannels=0;
        for(let i=0;i<first.pixels.length;i++)if(first.pixels[i]!==second.pixels[i])differingChannels++;
        check(replacementErrors.length===0,'replacement device errors');
        await replacement.dispose();const replacementAfter=replacement.renderer.resources.report();check(replacementAfter.allocatedBytes===0&&replacementAfter.resources===0,'replacement tracked GPU resources');
        return {passed:true,scope:'Native deliberate device.destroy, tracked release and fresh engine rendering of identical generated recipe; no transparent scene restoration, spontaneous driver loss or physical VRAM claim',beforeBytes:before.allocatedBytes,afterBytes:after.allocatedBytes,replacementAfterBytes:replacementAfter.allocatedBytes,restartRejected:rejected,authoredStatePreserved:true,errorNotifications:errors.length,sharedDisposal:a===b,replacementRendered:true,differingHDRChannels:differingChannels};
    }finally{try{await replacement?.dispose();}finally{await probe?.dispose();}}
}
