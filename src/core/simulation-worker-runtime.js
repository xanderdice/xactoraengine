import {createHeadlessGLBTemplate,getHeadlessGLBMorphs} from '../assets/glb-instance-nodes.js';
import {getGLBSourceIdentity} from '../assets/glb-identity.js';
import {World} from './world.js';
import {Clock} from './clock.js';
import {ScriptSystem} from './scripts.js';
import {Physics} from '../physics/physics.js';
import {AnimationSystem} from '../animation/animator.js';
import {continuousPoseClip,validLocalPose} from '../animation/pose.js';
import {stepSimulation} from './simulation-step.js';
import {cameraViewTarget,updateCameraController} from './camera.js';
import {SimulationInput,cameraRelativeMove,readPlayerControls} from './input.js';
import {PhysicsPresentation} from './physics-presentation.js';

// Experimental headless execution contract. The worker owns authoritative data;
// the consumer pulls complete matrices for a declared, fixed set of actants.
// No GPU objects, DOM, scene/editor mutation, or untrusted project code crosses it.
export function createSimulationEndpoint(post) {
    let engine,targets,metrics,poseTargets=[],morphTargets=[],snapshotFloats=0,sceneShape,sceneRevision,localMatrices,timer=null,paused=true,closed=false,initializing=false,fault=null,interpolatePoses=false,combinedInterpolation=false,poseEpoch=0,visualMatrixOffset=0;
    function cancel(){if(timer!==null)clearTimeout(timer);timer=null;}
    function validateSceneTopology(){
        if(!sceneShape)return;
        const {world}=engine;
        if(world.originShifts)throw Error('Worker scene origin changes not supported');
        if(sceneRevision===world.revision)return;
        if(world.actants.size!==targets.length+1||targets.some((a,i)=>a.destroyed||a.parent!==sceneShape[i].parent))throw Error('Worker scene topology changes not supported');
        if(targets.some((a,i)=>a.components.size!==sceneShape[i].components.length||sceneShape[i].components.some(([type,c])=>a.getComponent(type)!==c)))throw Error('Worker scene component changes not supported');
        // Trusted scripts may change transforms and activation, not add new resource
        // owners or remote input/streaming. This is a capability contract, not a sandbox.
        sceneRevision=world.revision;
    }
    function step(dt,timing){stepSimulation(engine,dt,timing);validateSceneTopology();}
    function tick(){
        if(paused||closed||fault)return;
        try{
            const start=performance.now(),clock=engine.clock;
            clock.tick(start,step,()=>{},
                {canPresent:()=>false,canStep:()=>performance.now()-start<clock.step*1000*.75});
            // Wake near the next fixed deadline instead of polling four times per step.
            // Subtract work already performed; bounded catch-up still yields to messages.
            const untilStep=clock.timeScale>0?Math.max(0,clock.step-clock.acc)/clock.timeScale*1000:clock.step*1000;
            timer=setTimeout(tick,Math.max(1,Math.ceil(Math.min(clock.step*1000,untilStep)-(performance.now()-start))));
        }catch(error){fault=String(error.message??error);paused=true;cancel();}
    }
    function resume(){if(!paused)return;paused=false;if(interpolatePoses)poseEpoch++;if(engine.input instanceof SimulationInput)engine.input.clear();if(engine.physicsPresentation instanceof PhysicsPresentation)engine.physicsPresentation.reset();engine.clock.rebase();tick();}
    function pause(){paused=true;if(interpolatePoses)poseEpoch++;cancel();if(engine?.input instanceof SimulationInput)engine.input.clear();if(engine?.physicsPresentation instanceof PhysicsPresentation)engine.physicsPresentation.reset();engine?.clock.rebase();}
    // A flag relates this sample to the previous captured fixed step, not to
    // a second clock. Cuts, wraparound, skipped steps and unsupported motion
    // types deliberately snap. No extra animation sampling during simulation.
    function poseContinuous(entry){
        const {a,animator}=entry,clock=engine.clock,frame=clock.fixedFrame,previous=entry.previousSample;
        if(previous?.frame===frame&&previous.epoch===poseEpoch)return previous.continuous;
        const clip=animator.clip,time=engine.animation.getPlaybackTime(a),sampleTime=engine.animation.getSampleTime(a),speed=animator.speed??1,playing=animator.playing!==false,loop=animator.loop!==false;
        const eligible=continuousPoseClip(clip)&&!animator._blendTree&&!animator._graphMotion&&!animator.attachments?.some(Boolean)&&!engine.animation.getBlendSample(a)&&entry.morphStates.every(state=>!state.manual&&(!state.tracks.get(clip)||state.tracks.get(clip).interpolation==='LINEAR'));
        const predicted=previous?previous.time+(playing?speed*clock.step:0):0;
        const expected=loop?predicted:Math.max(0,Math.min(clip?.duration??0,predicted));
        const continuous=!!(eligible&&previous?.eligible&&previous.frame+1===frame&&previous.epoch===poseEpoch&&previous.clip===clip&&previous.seek===animator.seek&&previous.revision===animator.playRevision&&previous.speed===speed&&previous.playing===playing&&previous.loop===loop&&(!loop||predicted>=0&&predicted<clip.duration)&&Math.abs(time-expected)<1e-8&&(sampleTime-previous.sampleTime)*speed>=0);
        entry.previousSample={frame,epoch:poseEpoch,clip,time,sampleTime,speed,playing,loop,seek:animator.seek,revision:animator.playRevision,eligible,continuous};
        return continuous;
    }
    function acceptInput(sample){
        if(!(engine.input instanceof SimulationInput))throw Error('Remote input not enabled');
        engine.input.accept(sample);
    }
    async function receive(message){
        const {id,type}=message??{};
        try{
            if(closed)throw Error('Simulation endpoint closed');
            if(type==='init'){
                if(engine||initializing)throw Error('Simulation already initialized');
                initializing=true;
                const authored=message.scene!==undefined;
                interpolatePoses=message.options?.interpolatePoses===true;
                if(interpolatePoses&&!authored)throw Error('Consumer pose interpolation requires authored scene');
                combinedInterpolation=interpolatePoses&&message.options?.interpolatePhysics===true;
                let poseActors=[];
                const module=message.moduleURL===undefined?null:await import(message.moduleURL);
                if(closed)return;
                if(!authored&&typeof module?.configureSimulation!=='function')throw Error('Expected trusted configureSimulation export');
                if(authored&&module&&typeof module.registerSimulationScripts!=='function')throw Error('Expected trusted registerSimulationScripts export');
                const world=new World(),clock=new Clock({...message.clock,fps:0});
                engine={world,root:world.root,clock,physics:new Physics(world),animation:new AnimationSystem(world),camera:null,fixedSystems:new Set(),createActant:name=>world.createActant(name),get time(){return clock.current;}};
                engine.scripts=new ScriptSystem(engine);
                if(interpolatePoses)engine.animation.retainLocalTRS=true;
                if(message.options?.remoteInput===true){
                    if(!authored)throw Error('Remote input requires authored scene');
                    engine.input=new SimulationInput();
                    engine._readPlayerInput=()=>readPlayerControls(engine.camera,engine.input);
                    engine._cameraRelativeMove=(x,z)=>cameraRelativeMove(engine.camera,x,z);
                }
                if(message.options?.interpolatePhysics===true){
                    if(!authored)throw Error('Visual interpolation requires authored scene');
                    engine.physicsPresentation=new PhysicsPresentation(world);
                }
                if(authored){
                    const {SceneManager}=await import('./scene-manager.js');
                    if(closed)return;
                    engine.scenes=new SceneManager(engine);
                    if(module)await module.registerSimulationScripts(engine.scripts);
                    if(closed)return;
                    const assets=new Map(),models=message.options?.models??[];
                    if(!Array.isArray(models)||models.length>10000)throw Error('Invalid worker model definitions');
                    let modelNodes=0;
                    for(const [key,definition] of models){
                        if(typeof key!=='string'||!key||assets.has(key)||(modelNodes+=definition?.nodes?.length??10001)>10000)throw Error('Invalid worker model definitions');
                        assets.set(key,createHeadlessGLBTemplate(engine,definition));
                    }
                    engine.scenes.load(message.scene,{assets,prepareScripts:true,validateGameplay:true});
                    targets=[...world.actants.values()].filter(a=>a!==world.root);
                    poseActors=targets.filter(a=>a.getComponent('animator'));
                    sceneShape=targets.map(a=>({parent:a.parent,components:[...a.components]}));sceneRevision=world.revision;
                }else{
                    const configured=await module.configureSimulation(engine,message.options??{});
                    if(closed)return;
                    targets=configured?.actants;metrics=configured?.metrics;poseActors=configured?.poseActants??[];
                }
                if(!Array.isArray(targets)||targets.length>10000||targets.some(a=>a?.world!==world||a.destroyed))throw Error('Invalid worker presentation targets');
                const targetSet=new Set(targets);
                if(targetSet.size!==targets.length)throw Error('Invalid worker presentation targets');
                // Optional fixed, explicit rig layout. Keep ordinary matrix-only snapshots unchanged.
                if(!Array.isArray(poseActors)||new Set(poseActors).size!==poseActors.length||poseActors.some(a=>!targetSet.has(a)))throw Error('Invalid worker pose targets');
                // Native descendants keep their original hierarchy on the visual side.
                // Opt-in local matrices avoid an inverse (and work with zero scale).
                localMatrices=authored&&message.options?.modelLocalMatrices===true
                    ?targets.map(a=>{const source=getGLBSourceIdentity(a);return !!source&&source.key!=='root';}):null;
                if(engine.physicsPresentation&&poseActors.length&&!combinedInterpolation)throw Error('Visual interpolation of skinned scenes requires consumer poses');
                snapshotFloats=targets.length*17;
                let jointTotal=0;
                poseTargets=poseActors.map(a=>{
                    const animator=a.getComponent('animator'),skeleton=animator?.skeleton,joints=skeleton?.jointCount;
                    if(!animator?.enabled||!Number.isInteger(joints)||joints<1||joints>256||(jointTotal+=joints)>10000)throw Error('Invalid worker pose budget or rig');
                    const entry={a,animator,skeleton,guid:a.guid,offset:snapshotFloats,joints};snapshotFloats+=joints*16;
                    if(interpolatePoses){entry.localOffset=snapshotFloats;snapshotFloats+=joints*10+1;}
                    return entry;
                });
                let morphTotal=0;
                if(authored)for(const root of targets)for(const {key,actor,state} of getHeadlessGLBMorphs(root)??[]){
                    const count=state.defaults.length;
                    if((morphTotal+=count)>10000||!targetSet.has(actor))throw Error('Invalid worker morph budget or owner');
                    morphTargets.push({rootGuid:root.guid,key,actor,state,offset:snapshotFloats,count});snapshotFloats+=count;
                }
                if(interpolatePoses){
                    if(!poseTargets.length)throw Error('Consumer pose interpolation requires rigs');
                    const byActor=new Map(poseTargets.map(entry=>{entry.morphStates=[];return [entry.a,entry];}));
                    for(const m of morphTargets){const entry=byActor.get(m.actor);if(!entry)throw Error('Missing interpolation morph owner');entry.morphStates.push(m.state);}
                }
                if(combinedInterpolation){visualMatrixOffset=snapshotFloats;snapshotFloats+=targets.length*17;}
                engine.animation.update(0,engine.camera,{simulationHz:1/clock.step,deferRenderPoses:authored});
                if(authored&&engine.camera?.getComponent('cameraController')?.target)updateCameraController(engine.camera,null,0,engine.physics);
                if(!message.startPaused)resume();
                post({id,ok:true,targets:targets.map((a,i)=>{const source=getGLBSourceIdentity(a);return {guid:a.guid,name:a.name,...(source?{source}:{}),...(localMatrices?.[i]?{localMatrix:true}:{})};}),fixedHz:1/clock.step,...(engine.input instanceof SimulationInput?{remoteInput:true}:{}),...(engine.physicsPresentation?{interpolatePhysics:true}:{}),...(poseTargets.length?{poses:poseTargets.map(({guid,offset,joints,localOffset})=>({guid,offset,joints,...(interpolatePoses?{localOffset}:{})}))}:{}),...(morphTargets.length?{morphs:morphTargets.map(({rootGuid,key,actor,offset,count})=>({rootGuid,key,actorGuid:actor.guid,offset,count}))}:{})});
            }else{
                if(!targets)throw Error('Simulation not initialized');
                if(fault&&type!=='close')throw Error(fault);
                if(type==='input'){
                    acceptInput(message.sample);post({id,ok:true,acceptedAtFrame:engine.clock.fixedFrame});
                }else if(type==='poll'){
                    validateSceneTopology();
                    if(message.sample!==undefined)acceptInput(message.sample);
                    post({id,ok:true,timing:engine.clock.report(),paused});
                }else if(type==='snapshot'){
                    validateSceneTopology();
                    const visual=message.visual===true,clock=engine.clock,presentation=engine.physicsPresentation;
                    if(visual&&!(presentation instanceof PhysicsPresentation))throw Error('Worker visual interpolation not enabled');
                    if(message.alpha!==undefined&&(!visual||!Number.isFinite(message.alpha)||message.alpha<0||message.alpha>1))throw Error('Invalid visual interpolation fraction');
                    if(message.sample!==undefined)acceptInput(message.sample);
                    // Only estimate the current phase of the authoritative clock;
                    // never advance it from a presentation request or extrapolate.
                    const alpha=visual?(message.alpha??(paused||clock.last===null?1:Math.min(1,(clock.acc+Math.max(0,performance.now()-clock.last)/1000*clock.timeScale)/clock.step))):1;
                    const sampleVisual=visual&&(message.alpha!==undefined||!paused);
                    try{
                        const beginVisual=()=>{presentation.begin(alpha,clock.fixedFrame);if(engine.world.presentationEpoch)updateCameraController(engine.camera,null,0,engine.physics,presentation);};
                        if(sampleVisual&&!combinedInterpolation)beginVisual();

                        const bytes=snapshotFloats*4;
                        const buffer=message.buffer instanceof ArrayBuffer&&message.buffer.byteLength===bytes?message.buffer:new ArrayBuffer(bytes);
                        const values=new Float32Array(buffer);
                        // Resolve any lazy pose before copying the matching world matrices.
                        for(const entry of poseTargets){
                            const {a,animator,skeleton,offset,joints,localOffset}=entry;
                            if(a.getComponent('animator')!==animator||!animator.enabled||animator.skeleton!==skeleton||!a.active&&!sceneShape)throw Error('Worker pose target changed');
                            if(!a.active){values.fill(0,offset,interpolatePoses?localOffset+joints*10+1:offset+joints*16);if(interpolatePoses)entry.previousSample=null;continue;}
                            const pose=engine.animation.getPose(a);
                            if(!pose||pose.palette.length!==joints*16||!pose.palette.every(Number.isFinite))throw Error('Invalid worker pose');
                            values.set(pose.palette,offset);
                            if(interpolatePoses){
                                if(!validLocalPose(skeleton,pose.localTRS))throw Error('Invalid worker local pose');
                                values.set(pose.localTRS,localOffset);values[localOffset+joints*10]=Number(poseContinuous(entry));
                            }
                        }
                        for(const {actor,state,offset,count} of morphTargets){
                            if(!actor.active){values.fill(0,offset,offset+count);continue;}
                            const animator=actor.getComponent('animator');
                            const weights=state.sample(animator.clip,engine.animation.getSampleTime(actor),engine.animation.getBlendSample(actor));
                            if(weights.length!==count||!weights.every(Number.isFinite))throw Error('Invalid worker morph weights');
                            values.set(weights,offset);
                        }
                        const packMatrices=(offset,visual)=>{
                            for(let i=0;i<targets.length;i++){
                                const a=targets[i],o=offset+i*17,active=a.active;values[o]=active?1:0;
                                if(active){const t=a.transform,matrix=visual?t.update():t.updateSimulation();values.set(localMatrices?.[i]?(visual&&t.presenting?t.presentationLocal??t.local:t.local):matrix,o+1);}
                                else if(sceneShape)values.fill(0,o+1,o+17);
                            }
                            const c=sceneShape&&engine.camera?.active&&engine.camera.getComponent('camera');
                            return c?.enabled?{guid:engine.camera.guid,target:cameraViewTarget(engine.camera,visual?engine.camera.transform.update():engine.camera.transform.updateSimulation(),!visual),projection:{near:c.near??.1,far:c.far??1000,fov:c.fov??60}}:null;
                        };
                        const camera=packMatrices(0,sampleVisual&&!combinedInterpolation);
                        // Keep exact matrices and palettes together. A second, optional
                        // matrix block is sampled by the existing PhysicsPresentation
                        // at the same fraction used by the consumer for joint TRS.
                        let visualCamera;
                        if(combinedInterpolation){
                            if(sampleVisual){beginVisual();visualCamera=packMatrices(visualMatrixOffset,true);}
                            else values.fill(0,visualMatrixOffset);
                        }
                        post({id,ok:true,buffer,timing:engine.clock.report(),metrics:metrics?.()??null,...(sceneShape?{camera}:{}),paused,...(visual?{visual:true,alpha}:{}),...(visualCamera!==undefined?{visualCamera}:{}),...(interpolatePoses?{poseEpoch}:{}),capturedAt:performance.timeOrigin+performance.now()},[buffer]);
                    }finally{if(sampleVisual)presentation.end();}
                }else if(type==='step'){
                    if(!paused)throw Error('Pause simulation before stepping');
                    engine.clock.rebase();
                    try{engine.clock.tick(performance.now(),step,()=>{},{manualFrame:true,canStep:engine.clock.timeScale===1?()=>false:undefined});}
                    catch(error){fault=String(error.message??error);throw error;}
                    post({id,ok:true,paused,timing:engine.clock.report()});
                }else if(type==='pause'||type==='resume'){
                    if(type==='pause')pause();else resume();
                    post({id,ok:true,paused});
                }else if(type==='close'){
                    dispose();post({id,ok:true});
                }else throw Error('Unknown simulation worker command');
            }
        }catch(error){post({id,ok:false,error:String(error.message??error)});}
    }
    function dispose(){
        if(closed)return;closed=true;pause();
        try{engine?.scenes?.dispose();}finally{
            try{engine?.scripts.dispose();}finally{engine=null;targets=null;metrics=null;poseTargets=[];morphTargets=[];sceneShape=null;}
        }
    }
    return {receive,dispose};
}
