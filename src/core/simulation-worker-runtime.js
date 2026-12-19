import {deltaEligible,encodeSnapshotDelta} from './snapshot-delta.js';
import {createHeadlessGLBTemplate,getHeadlessGLBMorphs,headlessGLBMembers} from '../assets/glb-instance-nodes.js';
import {getGLBSourceIdentity} from '../assets/glb-identity.js';
import {chunkSizeField,resolveChunkSize} from '../streaming/world-grid.js';
import {World,validGuid} from './world.js';
import {Clock} from './clock.js';
import {ScriptSystem} from './scripts.js';
import {Physics,physicsGridRangeBytes} from '../physics/physics.js';
import {ParallelContacts} from '../physics/parallel-contacts.js';
import {AnimationSystem} from '../animation/animator.js';
import {continuousPoseClip,validLocalPose} from '../animation/pose.js';
import {stepSimulation,simulationSystems} from './simulation-step.js';
import {cameraViewTarget,updateCameraController} from './camera.js';
import {SimulationInput,cameraRelativeMove,readPlayerControls} from './input.js';
import {PhysicsPresentation} from './physics-presentation.js';
import {AudioClipCommands} from '../audio/audio.js';
import {sceneModelAsset,captureWorkerAudioComponents,workerAudioTypes,sceneLimits,captureSceneComponent,captureWorkerRender,captureWorkerLight,captureWorkerEffect,workerEffectTypes,validateWorkerControlComponent,workerDynamicComponentTypes,sceneComponentSchemas,validateSceneComponent,runtimePrefabSelection} from './scene.js';

const WORKER_STEP_BUDGET_RATIO=.75;
const STEP_TIMING_WINDOW=120;
const STEP_P95_REFRESH_STEPS=15;
const STEP_P95_QUANTILE=.95;
const dynamicComponentTypes=new Set(workerDynamicComponentTypes);
function usesLocalMatrix(a){
    const source=getGLBSourceIdentity(a);
    return !!source&&source.key!=='root';
}

// The Worker owns authoritative data. The consumer pulls complete matrices
// for a declared layout; authored scenes publish a new revision when their layout changes.
// No GPU objects, DOM or editor privileges cross it.
export function createSimulationEndpoint(post,{createContactWorker=null}={}) {
    let engine,targets,metrics,poseTargets=[],morphTargets=[],snapshotFloats=0,sceneShape,sceneRevision,sceneDataRevision,localMatrices,timer=null,paused=true,closed=false,initializing=false,fault=null,interpolatePoses=false,combinedInterpolation=false,poseEpoch=0,visualMatrixOffset=0,audioActors=[],audioByActor=new Map(),audioSequence=0,sceneRoot,topologyRevision=0,topologyDirty=false,prefabRequest=null,workerRenderCount=0,workerModelNodes=0;
    let recoveryChannel=null,settingsRevision=-1;
    // Fixed-size rolling timing window; no per-step allocations or sorts.
    const stepSamples=new Float64Array(STEP_TIMING_WINDOW),stepScratch=new Float64Array(STEP_TIMING_WINDOW);
    let stepCount=0,stepSum=0,stepP95=null,stepP95At=0;
    function timingReport(){
        if(stepCount&&(!stepP95At||stepCount-stepP95At>=STEP_P95_REFRESH_STEPS)){
            const n=Math.min(stepCount,stepSamples.length),sample=stepScratch.subarray(0,n);
            sample.set(stepSamples.subarray(0,n));sample.sort();stepP95=sample[Math.ceil(n*STEP_P95_QUANTILE)-1];stepP95At=stepCount;
        }
        const helper=engine.physics.parallelContacts;
        // Explicit backing buffers only; animation stats describe the last frame.
        // No traversal of the world or new message on the presentation path.
        return {workerTimingBufferBytes:stepSamples.byteLength+stepScratch.byteLength,
            workerSnapshotRetainedBytes:(deltaBase?.byteLength??0)+(deltaScratch?.byteLength??0),
            workerPhysicsGridRangeBytes:physicsGridRangeBytes(engine.physics),
            workerAnimationFrameAssetBytes:engine.animation.stats.assetBytes,workerAnimationFramePoseBytes:engine.animation.stats.poseBytes,
            workerPhysicsAuxSharedBytes:(helper?.data?.byteLength??0)+(helper?.control?.byteLength??0),workerPhysicsAuxScratchBytes:helper?.scratchBytes()??0,
            ...engine.clock.report(),workerStepMeanMs:stepCount?stepSum/Math.min(stepCount,stepSamples.length):null,workerStepP95Ms:stepP95,workerStepSamples:Math.min(stepCount,stepSamples.length),workerSleepingBodies:engine.physics.stats.sleepingBodies??0,workerDynamicBodies:engine.physics.stats.dynamicBodies??0};
    }
    let originRevision=0,originOverride,projectChunkSize=chunkSizeField.value;
    let deltaBase=null,deltaScratch=null,deltaId=null,deltaTopology=-1,deltaCooldown=0;
    // Shared admission for initial definitions and subsequently prepared assets.
    // A failed prefab registration never publishes a partial logical registry.
    function stageAssets(assets,renders,models){
        if(!Array.isArray(renders)||!Array.isArray(models)||workerRenderCount+renders.length>3*sceneLimits.maxActants||models.length>sceneLimits.maxActants)throw Error('Invalid worker asset definitions');
        const staged=new Map();let nodes=0;
        for(const definition of renders){
            if(!Array.isArray(definition)||definition.length!==2)throw Error('Invalid worker render asset definition');
            const [id,kind]=definition;
            if(typeof id!=='string'||!id||assets.has(id)||staged.has(id)||!['mesh','material','gaussianSplat'].includes(kind))throw Error('Invalid worker render asset definition');
            staged.set(id,Object.freeze({id,kind}));
        }
        for(const entry of models){
            if(!Array.isArray(entry)||entry.length!==2)throw Error('Invalid worker model definitions');
            const [key,definition]=entry;
            if(typeof key!=='string'||!key||assets.has(key)||staged.has(key)||workerModelNodes+(nodes+=definition?.nodes?.length??10001)>sceneLimits.maxActants)throw Error('Invalid worker model definitions');
            staged.set(key,createHeadlessGLBTemplate(engine,definition));
        }
        return {staged,nodes,renderCount:renders.length};
    }
    function installAssets(assets,{staged,nodes,renderCount},validate){
        for(const [id,asset] of staged)assets.set(id,asset);
        try{validate?.();}catch(error){for(const id of staged.keys())assets.delete(id);throw error;}
        workerModelNodes+=nodes;workerRenderCount+=renderCount;
    }
    function takePrefabRequest(){if(prefabRequest===null)return {};const id=prefabRequest;prefabRequest=null;return {prefabRequest:id};}
    function describeTargets(){return targets.map((a,i)=>{
        const source=getGLBSourceIdentity(a),shape=sceneShape?.get(a);
        return {
                guid:a.guid,
                name:a.name,
                ...(source?{source,...(sceneShape&&source.key==='root'?{modelAsset:sceneModelAsset(a)}:{})}:{}),
                ...(localMatrices?.[i]?{localMatrix:true}:{}),
                ...(shape?.render?{render:shape.render}:{}),
                ...(shape?.light?{light:shape.light,lightOrder:shape.lightOrder}:{}),
                ...Object.fromEntries(workerEffectTypes.filter(type=>shape?.[type]).map(type=>[type,shape[type]])),
                ...(shape?.camera?{camera:true}:{})
            };
    });}
    const describePoses=()=>poseTargets.length?{poses:poseTargets.map(({guid,offset,joints,localOffset})=>({guid,offset,joints,...(interpolatePoses?{localOffset}:{})}))}:{};
    const describeMorphs=()=>morphTargets.length?{morphs:morphTargets.map(({rootGuid,key,actor,offset,count})=>({rootGuid,key,actorGuid:actor.guid,offset,count}))}:{};
    function topologyState(){
        if(!sceneShape)return {};
        const state={topologyRevision,...(topologyDirty?{targets:describeTargets(),poses:[],morphs:[],...describePoses(),...describeMorphs()}: {})};
        if(originRevision||engine.floatingOrigin){
            state.origin=engine.world.origin;
            state.originRevision=originRevision;
        }
        topologyDirty=false;
        if(settingsRevision!==engine.scenes.settingsRevision){state.settings=engine.scenes.settings;settingsRevision=engine.scenes.settingsRevision;}
        return state;
    }
    function validateDynamicTopology(){
        const {world}=engine;
        if(!sceneRoot||sceneRoot.destroyed||sceneRoot.parent!==world.root||engine.scenes.current!==sceneRoot||engine.scenes.loaded.length!==1)throw Error('Worker dynamic scene replacement not supported');
        if(world.actants.size-1>sceneLimits.maxActants)throw Error('Worker dynamic scene actant budget exceeded');
        // Validate the complete hierarchy and component ownership before publishing
        // a new layout. Rigid render components refer only to registered logical handles.
        const dataChanged=sceneDataRevision!==world.componentDataRevision;
        const stack=[[sceneRoot,0]],next=new Map(),newNative=new Map();let changed=false,rosterChanged=false,visualChanged=false,audioChanged=false;
        const lightOrders=new Map([...(world.components.get('light')??[])].map((c,i)=>[c,i]));
        while(stack.length){
            const [a,depth]=stack.pop(),old=sceneShape.get(a);
            if(depth>=sceneLimits.maxDepth||a.destroyed||next.has(a)||world.guids.get(a.guid)!==a)throw Error('Invalid worker dynamic hierarchy');
            const source=getGLBSourceIdentity(a);
            if(source){
                const nativeRoot=world.guids.get(source.rootGuid);
                if(old){
                    if(!old.native||old.nativeRoot!==nativeRoot||old.parent!==a.parent||a.components.size!==old.components.length||old.components.some(([type,c])=>a.getComponent(type)!==c))throw Error('Worker scene topology changes not supported for native models');
                    next.set(a,old);
                }else{
                    // New source groups must originate from the same resident
                    // model codec, with every generated member intact.
                    if(sceneShape.has(nativeRoot))throw Error('Worker scene topology changes not supported for native models');
                    let group=newNative.get(nativeRoot);
                    if(!group){
                        const members=headlessGLBMembers(engine.workerRenderAssets.get(sceneModelAsset(nativeRoot)),world);
                        if(!members)throw Error('Unregistered worker native model');
                        newNative.set(nativeRoot,group={members,seen:new Set()});
                    }
                    const expected=group.members.get(source.key),parent=getGLBSourceIdentity(a.parent),animator=a.getComponent('animator');
                    if(!expected||group.seen.has(source.key)||source.key==='root'&&parent||source.key!=='root'&&(parent?.rootGuid!==source.rootGuid||parent.key!==expected.parent)||a.components.size!==Number(!!expected.skeleton)||animator?.skeleton!==expected.skeleton)throw Error('Invalid new worker native model topology');
                    group.seen.add(source.key);next.set(a,{parent:a.parent,native:true,nativeRoot,components:[...a.components]});
                    rosterChanged=changed=true;
                }
                for(const child of a.children){if(child.parent!==a)throw Error('Invalid worker dynamic hierarchy');stack.push([child,depth+1]);}
                continue;
            }
            if(old?.native||old?.parent!==a.parent&&getGLBSourceIdentity(a.parent))throw Error('Worker scene topology changes not supported for native models');
            if(!old){rosterChanged=true;changed=true;}
            if(old&&old.parent!==a.parent)changed=true;
            const components=[...a.components],previous=old?.components??[];
            let renderReplaced=false,lightReplaced=false;const effectsReplaced=new Set();
            for(const [type,c] of previous)if(a.getComponent(type)!==c){
                if(!dynamicComponentTypes.has(type)||workerAudioTypes.includes(type)&&!engine.remoteAudio)throw Error('Worker dynamic visual/audio component changes not supported');
                if(workerAudioTypes.includes(type))audioChanged=true;
                changed=true;
            }
            for(const [type,c] of components)if(!previous.some(([t,v])=>t===type&&v===c)){
                if(!dynamicComponentTypes.has(type)||workerAudioTypes.includes(type)&&!engine.remoteAudio)throw Error('Worker dynamic visual/audio creation not supported');
                if(workerAudioTypes.includes(type))audioChanged=true;
                // ScriptSystem.add is the existing programmatic registration API.
                if(type==='script'){
                    if(!Array.isArray(c.scripts)||!c.scripts.length||c.scripts.some(entry=>typeof entry.type!=='function'))throw Error('Use ScriptSystem.add for dynamic scripts');
                }else if(type==='render')renderReplaced=true;
                else if(type==='light')lightReplaced=true;
                else if(workerEffectTypes.includes(type))effectsReplaced.add(type);
                else {
                    const data=captureSceneComponent(type,c,new Map());
                    validateWorkerControlComponent(type,data,!!engine.input,guid=>world.guids.has(guid)&&guid!==world.root.guid);
                }
                changed=true;
            }
            const render=a.getComponent('render'),description=!render?undefined:dataChanged||renderReplaced||!old?.render?captureWorkerRender(render,engine.workerRenderAssets,old?.render):old.render;
            const light=a.getComponent('light'),lightDescription=light?(dataChanged||lightReplaced||!old?.light?captureWorkerLight(light,old?.light):old.light):undefined,lightOrder=lightOrders.get(light),camera=!!a.getComponent('camera');
            const effects={};for(const type of workerEffectTypes){const c=a.getComponent(type);if(c)effects[type]=dataChanged||effectsReplaced.has(type)||!old?.[type]?captureWorkerEffect(type,c,old?.[type]):old[type];}
            if(description!==old?.render||lightDescription!==old?.light||workerEffectTypes.some(type=>effects[type]!==old?.[type])||lightOrder!==old?.lightOrder||camera!==(old?.camera??false))visualChanged=true;
            next.set(a,{parent:a.parent,components,render:description,light:lightDescription,lightOrder,...effects,camera});
            for(const child of a.children){if(child.parent!==a)throw Error('Invalid worker dynamic hierarchy');stack.push([child,depth+1]);}
        }
        for(const {members,seen} of newNative.values())if(members.size!==seen.size)throw Error('Incomplete new worker native model');
        if(next.size!==world.actants.size-1)throw Error('Worker dynamic actors must belong to managed scene');
        if(next.size!==targets.length)rosterChanged=true;
        if(rosterChanged){
            for(const a of targets)if(!next.has(a)&&(!a.destroyed||sceneShape.get(a).nativeRoot&&!sceneShape.get(a).nativeRoot.destroyed))throw Error('Worker dynamic actor ownership changed or partial native model removed');
            engine.physics.validateGameplay(sceneRoot);
            // Preserve stable order for survivors; new members follow World insertion order.
            targets=[...world.actants.values()].filter(a=>a!==world.root);
            // Repack the deformation suffix for the live roster only.
            const oldPoses=new Map(poseTargets.map(p=>[p.a,p]));
            buildDeformationLayout(targets.filter(a=>a.getComponent('animator')),true,oldPoses);
            if(localMatrices)localMatrices=targets.map(usesLocalMatrix);
            changed=true;
        }else if(changed)engine.physics.validateGameplay(sceneRoot);
        if(engine.remoteAudio&&(rosterChanged||audioChanged))refreshAudioActors();
        if(rosterChanged||visualChanged){topologyRevision++;topologyDirty=true;resetSnapshotDelta();}
        if(changed){engine.physicsPresentation?.reset();if(interpolatePoses)poseEpoch++;}
        sceneShape=next;sceneRevision=world.revision;sceneDataRevision=world.componentDataRevision;
    }
    function buildDeformationLayout(poseActors,authored,previous=new Map()){
        snapshotFloats=targets.length*17;
        let jointTotal=0;
        poseTargets=poseActors.map(a=>{
            const animator=a.getComponent('animator'),skeleton=animator?.skeleton,joints=skeleton?.jointCount;
            if(!animator?.enabled||!Number.isInteger(joints)||joints<1||joints>256||(jointTotal+=joints)>10000)throw Error('Invalid worker pose budget or rig');
            const entry=previous.get(a)??{a,animator,skeleton,guid:a.guid,joints};
            if(entry.animator!==animator||entry.skeleton!==skeleton)throw Error('Worker pose target changed');
            entry.offset=snapshotFloats;snapshotFloats+=joints*16;
            if(interpolatePoses){entry.localOffset=snapshotFloats;snapshotFloats+=joints*10+1;entry.morphStates=[];}
            return entry;
        });
        if(engine.physicsPresentation&&poseTargets.length&&!combinedInterpolation)throw Error('Visual interpolation of skinned scenes requires consumer poses');
        const targetSet=new Set(targets);let morphTotal=0;morphTargets=[];
        if(authored)for(const root of targets)for(const {key,actor,state} of getHeadlessGLBMorphs(root)??[]){
            const count=state.defaults.length;
            if((morphTotal+=count)>10000||!targetSet.has(actor))throw Error('Invalid worker morph budget or owner');
            morphTargets.push({rootGuid:root.guid,key,actor,state,offset:snapshotFloats,count});snapshotFloats+=count;
        }
        if(interpolatePoses){
            const byActor=new Map(poseTargets.map(entry=>[entry.a,entry]));
            for(const m of morphTargets){const entry=byActor.get(m.actor);if(!entry)throw Error('Missing interpolation morph owner');entry.morphStates.push(m.state);}
        }
        if(combinedInterpolation){visualMatrixOffset=snapshotFloats;snapshotFloats+=targets.length*17;}
    }
    function cancel(){
        if(timer!==null)clearTimeout(timer);timer=null;
        if(recoveryChannel){recoveryChannel.port1.onmessage=null;recoveryChannel.port1.close();recoveryChannel.port2.close();recoveryChannel=null;}
    }
    function validateSceneTopology(){
        if(!sceneShape)return;
        const {world}=engine;
        if(world.originShifts!==originRevision)throw Error('Unscheduled Worker scene origin changes not supported');
        if(sceneRevision===world.revision)return;
        validateDynamicTopology();
    }
    // Paused debug edits do not bypass physics, animation or script contracts.
    function editableActant(a){
        return !!a&&!a.destroyed&&a!==engine.scenes.current&&a!==engine.world.root&&!getGLBSourceIdentity(a)&&!a.transform.matrixOverride&&
            (engine.systems?.scripts===false&&engine.systems?.physics===false||!a.children.size&&[...a.components.keys()].every(type=>['npc','render','light','audioSource','audioListener','camera','cameraController',...workerEffectTypes].includes(type)));
    }
    function validateActantPatch(a,patch){
        if(!paused||!editableActant(a))throw Error('Worker edit requires a paused, editable Actant');
        if(!patch||Object.getPrototypeOf(patch)!==Object.prototype||!Object.keys(patch).length||Object.keys(patch).some(key=>!['enabled','position','rotation','scale','effects'].includes(key)))throw Error('Invalid worker actant patch');
        if(Object.hasOwn(patch,'enabled')&&typeof patch.enabled!=='boolean')throw Error('Invalid worker enabled');
        if(Object.hasOwn(patch,'effects')){
            if(engine.systems?.scripts!==false||engine.systems?.physics!==false||!patch.effects||Object.getPrototypeOf(patch.effects)!==Object.prototype||!Object.keys(patch.effects).length)throw Error('Invalid Worker effect edit');
            for(const [type,value] of Object.entries(patch.effects)){if(!workerEffectTypes.includes(type))throw Error('Unsupported Worker effect edit');if(value!==null){validateSceneComponent(type,value);if(type==='gaussianSplat'&&value.asset&&engine.workerRenderAssets.get(value.asset)?.kind!=='gaussianSplat')throw Error('Unregistered Gaussian asset');}}
        }
        for(const key of ['position','rotation','scale'])if(Object.hasOwn(patch,key)&&(!Array.isArray(patch[key])||patch[key].length!==3||!Array.from(patch[key]).every(v=>typeof v==='number'&&Number.isFinite(Math.fround(v)))))throw Error('Invalid worker transform');
    }
    function applyActantPatch(a,patch){
        const t=a.transform;
        if(patch.position)t.setPosition(...patch.position);
        if(patch.rotation)t.setRotation(...patch.rotation);
        if(patch.scale)t.setScale(...patch.scale);
        if(Object.hasOwn(patch,'enabled')&&a.enabled!==patch.enabled)a.setEnabled(patch.enabled);
        if(patch.effects)for(const [type,value] of Object.entries(patch.effects)){
            const current=a.getComponent(type);if(value===null){a.removeComponent(type);continue;}
            if(!current)a.addComponent(type,value);else{for(const key of Object.keys(sceneComponentSchemas[type]))if(!Object.hasOwn(value,key))delete current[key];a.updateComponent(type,value);}
        }
    }
    function editActants(entries){
        if(!paused||!Array.isArray(entries)||!entries.length||entries.length>sceneLimits.maxActants)throw Error('Invalid Worker edit batch');
        const seen=new Set(),staged=[];
        for(const entry of entries){if(!entry||!validGuid(entry.guid)||seen.has(entry.guid))throw Error('Invalid Worker edit identity');seen.add(entry.guid);const a=engine.world.guids.get(entry.guid);validateActantPatch(a,entry.patch);staged.push([a,entry.patch]);}
        // Validate the entire batch first; publish exactly once.
        for(const [a,patch] of staged)applyActantPatch(a,patch);
        engine.physicsPresentation?.reset();if(interpolatePoses)poseEpoch++;
        validateSceneTopology();updateOrigin();if(audioActors.length)trackAudio();
        return staged.map(([a])=>a);
    }
    function inspection(a){
        if(!a||a===engine.world.root||a.destroyed)return null;
        const {world}=engine,t=a.transform,source=getGLBSourceIdentity(a),components=[];
        for(const [type,c] of a.components){
            const entry={type,enabled:c.enabled};
            if(type==='render')entry.data=captureWorkerRender(c,engine.workerRenderAssets,sceneShape.get(a)?.render);
            else if(type!=='render'&&type!=='script'&&Object.hasOwn(sceneComponentSchemas,type))entry.data=captureSceneComponent(type,c,new Map());
            components.push(entry);
        }
        return {guid:a.guid,name:a.name,parent:a.parent===world.root?null:a.parent?.guid??null,enabled:a.enabled,active:a.active,editable:editableActant(a),transform:t.matrixOverride?{matrix:Array.from(t.matrixOverride)}:{position:Array.from(t.position),rotation:Array.from(t.rotation),scale:Array.from(t.scale)},worldMatrix:Array.from(t.updateSimulation()),components,...(source?{source}:{})};
    }
    // Coalesce voice invalidations, not playback requests. A disable/re-enable
    // or clip change between polls must not resurrect the previous voice.
    function audioEntry(a){
        if(!a)return undefined;
        let entry=audioByActor.get(a);
        if(!entry&&workerAudioTypes.some(type=>a.getComponent(type))){entry={a,stopRevision:0,active:false,clip:undefined};audioByActor.set(a,entry);}
        return entry;
    }
    function refreshAudioActors(){
        for(const [a,entry] of audioByActor){
            if(a.destroyed){engine.audio.invalidate(a);audioByActor.delete(a);}
            else if(!workerAudioTypes.some(type=>a.getComponent(type)))trackAudioEntry(entry);
        }
        audioActors=targets.filter(a=>workerAudioTypes.some(type=>a.getComponent(type))).map(audioEntry);
    }
    function trackAudioEntry(entry){
        if(!entry)return;
        const c=entry.a.getComponent('audioSource'),active=!!c&&entry.a.active&&c.enabled;
        if(entry.source&&entry.source!==c||entry.active&&(!active||entry.clip!==c?.clip)){entry.stopRevision++;engine.audio.invalidate(entry.a);}
        entry.source=c;entry.active=active;entry.clip=c?.clip;
    }
    function trackAudio(){for(const entry of audioActors)trackAudioEntry(entry);}
    function audioState(){
        if(!audioActors.length&&!engine.remoteAudio)return {};
        const audio=audioActors.map(({a,stopRevision})=>({guid:a.guid,active:a.active,matrix:Array.from(a.transform.updateSimulation()),components:captureWorkerAudioComponents(a),stopRevision}));
        // World.query selects the first active listener in component registration
        // order, not Actant creation order. Preserve that choice on the owner.
        if(audio.length>1){
            const listener=engine.world.query('audioListener').next().value?.actant.guid;
            const index=listener?audio.findIndex(entry=>entry.guid===listener):-1;
            if(index>0)audio.unshift(audio.splice(index,1)[0]);
        }
        return {audio};
    }
    function takeAudioCommands(){
        const commands=engine.audio?.drain();
        return commands?{audioCommands:{sequence:++audioSequence,commands}}:{};
    }
    function resetSnapshotDelta(){
        deltaBase=deltaScratch=null;deltaId=null;deltaTopology=-1;deltaCooldown=0;
    }
    // Shift between steps or during paused setup. Absolute offsets let
    // presentation skip any number of intermediate publications.
    function updateOrigin(){
        if(!sceneShape||!engine.floatingOrigin||!engine.camera?.active)return;
        const {world,worldSettings}=engine;
        const m=engine.camera.transform.updateSimulation(),threshold=worldSettings.originThreshold;
        if(Math.max(Math.abs(m[12]),Math.abs(m[14]))<threshold)return;
        const quantum=Math.min(threshold,resolveChunkSize(worldSettings,projectChunkSize));
        const x=Math.round(m[12]/quantum)*quantum,z=Math.round(m[14]/quantum)*quantum;
        const anchors=world.originAnchors(sceneRoot);
        world.rebaseOrigin(x,z,anchors);
        originRevision=world.originShifts;
        engine.physics.streaming.syncOrigin();
        engine.physicsPresentation?.reset();
        if(interpolatePoses)poseEpoch++;
        resetSnapshotDelta();
    }
    function step(dt,timing){
        const start=performance.now();stepSimulation(engine,dt,timing);validateSceneTopology();updateOrigin();if(audioActors.length)trackAudio();
        const slot=stepCount++%stepSamples.length,ms=performance.now()-start;stepSum+=ms-stepSamples[slot];stepSamples[slot]=ms;
    }
    function tick(){
        timer=null;
        if(paused||closed||fault)return;
        try{
            const start=performance.now(),clock=engine.clock;
            clock.tick(start,step,()=>{},
                {canPresent:()=>false,canStep:()=>performance.now()-start<clock.step*1000*WORKER_STEP_BUDGET_RATIO});
            // Wake near the next fixed deadline instead of polling four times per step.
            // Subtract work already performed; bounded catch-up still yields to messages.
            const untilStep=clock.timeScale>0?Math.max(0,clock.step-clock.acc)/clock.timeScale*1000:clock.step*1000;
            const elapsed=performance.now()-start;
            if(clock.timeScale>0&&(clock.bestEffort?elapsed>=untilStep:clock.acc>=clock.step&&elapsed>=clock.step*1000*WORKER_STEP_BUDGET_RATIO)&&typeof MessageChannel==='function'){
                // Yield one task rather than a nested, clamped timer while
                // recovering debt. Keep the existing fixed-step budget.
                if(!recoveryChannel){
                    const channel=recoveryChannel=new MessageChannel();
                    channel.port1.onmessage=()=>{if(recoveryChannel===channel)tick();};
                }
                recoveryChannel.port2.postMessage(null);
            }else timer=setTimeout(tick,Math.max(1,Math.ceil(Math.min(clock.step*1000,untilStep)-elapsed)));
        }catch(error){fault=String(error.message??error);paused=true;cancel();}
    }
    function resume(){
        if(!paused)return;
        paused=false;
        if(interpolatePoses)poseEpoch++;
        if(engine.input instanceof SimulationInput)engine.input.clear();
        if(engine.physicsPresentation instanceof PhysicsPresentation)engine.physicsPresentation.reset();
        engine.clock.rebase();
        stepCount=stepSum=stepP95At=0;stepP95=null;stepSamples.fill(0);
        tick();
    }
    function pause(){
        paused=true;
        engine?.physics.parallelContacts?.close();
        if(interpolatePoses)poseEpoch++;
        cancel();
        if(engine?.input instanceof SimulationInput)engine.input.clear();
        if(engine?.physicsPresentation instanceof PhysicsPresentation)engine.physicsPresentation.reset();
        engine?.clock.rebase();
    }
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
                originOverride=message.options?.floatingOrigin;
                projectChunkSize=message.options?.projectChunkSize??chunkSizeField.value;
                if(originOverride!==undefined&&typeof originOverride!=='boolean'||!Number.isInteger(projectChunkSize)||projectChunkSize<chunkSizeField.min||projectChunkSize>chunkSizeField.max)throw Error('Invalid Worker world options');
                interpolatePoses=message.options?.interpolatePoses===true;
                if(interpolatePoses&&!authored)throw Error('Consumer pose interpolation requires authored scene');
                combinedInterpolation=interpolatePoses&&message.options?.interpolatePhysics===true;
                let poseActors=[];
                const systems=simulationSystems(message.options?.systems);
                const module=message.moduleURL===undefined||!systems.scripts&&authored?null:await import(message.moduleURL);
                if(closed)return;
                if(!authored&&typeof module?.configureSimulation!=='function')throw Error('Expected trusted configureSimulation export');
                if(authored&&module&&typeof module.registerSimulationScripts!=='function')throw Error('Expected trusted registerSimulationScripts export');
                const world=new World({retireGuids:true}),clock=new Clock({...message.clock,fps:0});
                engine={
                    world,
                    systems,
                    root:world.root,
                    get floatingOrigin(){return originOverride??this.worldSettings?.floatingOrigin??false;},
                    get origin(){return world.origin;},
                    toGlobal:p=>world.toGlobal(p),
                    toLocal:p=>world.toLocal(p),
                    clock,
                    scriptHz:message.clock?.scriptHz,
                    physics:new Physics(world,{autoSleep:clock.bestEffort}),
                    animation:new AnimationSystem(world),
                    camera:null,
                    fixedSystems:new Set(),
                    createActant:name=>world.createActant(name),
                    get time(){
                        return clock.current;
                    }
                };
                const animationPreset=message.options?.animationPreset;
                if(animationPreset!==undefined){if(!['performance','balanced','realistic'].includes(animationPreset))throw Error('Invalid animation preset');engine.animation.preset=animationPreset;}
                if(systems.physics&&createContactWorker&&message.options?.parallelContactAdmission){
                    engine.physics.parallelContacts=new ParallelContacts(message.options.parallelContactAdmission,createContactWorker);
                }
                engine.scripts=new ScriptSystem(engine);
                if(message.options?.remoteAudio===true){
                    if(!authored)throw Error('Remote audio requires authored scene');
                    engine.remoteAudio=true;
                    engine.audio=new AudioClipCommands(world,a=>trackAudioEntry(audioEntry(a)));
                }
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
                    engine.workerRenderAssets=assets;
                    installAssets(assets,stageAssets(assets,message.options?.renderAssets??[],models));
                    const deferred=runtimePrefabSelection(message.options?.deferredPrefabs);
                    if(message.options?.prefabs?.length||deferred.length){
                        engine.scenes.setPrefabCatalog(message.options?.prefabs??[],assets,{deferred,request:id=>{
                            if(prefabRequest!==null)throw Error('Worker prefab request already pending');
                            prefabRequest=id;
                        }});
                    }
                    engine.scenes.load(message.scene,{assets,prepareScripts:systems.scripts,validateGameplay:true});settingsRevision=engine.scenes.settingsRevision;
                    targets=[...world.actants.values()].filter(a=>a!==world.root);
                    poseActors=targets.filter(a=>a.getComponent('animator'));
                    if(engine.remoteAudio){
                        audioActors=targets.filter(a=>workerAudioTypes.some(type=>a.getComponent(type))).map(a=>({a,stopRevision:0,active:false,clip:undefined}));
                        for(const entry of audioActors)audioByActor.set(entry.a,entry);
                        trackAudio();
                    }
                    const lightOrders=new Map([...(world.components.get('light')??[])].map((c,i)=>[c,i]));
                    sceneShape=new Map(targets.map(a=>{
                        const render=!getGLBSourceIdentity(a)&&a.getComponent('render')?captureWorkerRender(a.getComponent('render'),engine.workerRenderAssets):undefined;
                        const source=getGLBSourceIdentity(a);
                        const light=!source?a.getComponent('light'):undefined;
                        return [a,{
                            parent:a.parent,
                            native:!!source,
                            nativeRoot:source?world.guids.get(source.rootGuid):null,
                            components:[...a.components],
                            ...(render?{render}:{}),
                            ...(light?{light:captureWorkerLight(light),lightOrder:lightOrders.get(light)}:{}),
                            ...(!source?Object.fromEntries(workerEffectTypes.filter(type=>a.getComponent(type)).map(type=>[type,captureWorkerEffect(type,a.getComponent(type))])):{}),
                            camera:!source&&!!a.getComponent('camera')
                        }];
                    }));
                    sceneRoot=engine.scenes.current;sceneRevision=world.revision;sceneDataRevision=world.componentDataRevision;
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
                // Local matrices avoid an inverse (and work with zero scale).
                localMatrices=authored
                    ?targets.map(usesLocalMatrix):null;
                if(engine.physicsPresentation&&poseActors.length&&!combinedInterpolation)throw Error('Visual interpolation of skinned scenes requires consumer poses');
                buildDeformationLayout(poseActors,authored);
                engine.animation.update(0,engine.camera,{simulationHz:1/clock.step,deferRenderPoses:authored});
                if(authored&&engine.camera?.getComponent('cameraController')?.target)updateCameraController(engine.camera,null,0,engine.physics);
                if(authored){validateSceneTopology();updateOrigin();}
                if(!message.startPaused)resume();
                post({
                    id,
                    ok:true,
                    targets:describeTargets(),
                    ...(authored?{topologyRevision}:{}),
                    fixedHz:1/clock.step,
                    ...(engine.input instanceof SimulationInput?{remoteInput:true}:{}),
                    ...(engine.physicsPresentation?{interpolatePhysics:true}:{}),
                    ...describePoses(),
                    ...describeMorphs()
                });
            }else{
                if(!targets)throw Error('Simulation not initialized');
                if(fault&&type!=='close')throw Error(fault);
                if(type==='input'){
                    acceptInput(message.sample);post({id,ok:true,acceptedAtFrame:engine.clock.fixedFrame});
                }else if(type==='inspect'||type==='editActant'||type==='editActants'){
                    if(!sceneShape)throw Error('Invalid authored worker inspection');
                    validateSceneTopology();const {world,clock}=engine;
                    if(type==='editActants'){
                        const actors=editActants(message.entries);
                        post({id,ok:true,inspections:{fixedFrame:clock.fixedFrame,actants:actors.map(inspection)}});
                    }else{
                        if(!validGuid(message.guid))throw Error('Invalid authored worker inspection');
                        const a=world.guids.get(message.guid);
                        if(type==='editActant')editActants([{guid:message.guid,patch:message.patch}]);
                        post({id,ok:true,inspection:{fixedFrame:clock.fixedFrame,actant:inspection(a)}});
                    }
                }else if(type==='registerPrefab'){
                    if(!sceneShape)throw Error('Deferred worker prefab unavailable');
                    const assets=engine.workerRenderAssets,stage=stageAssets(assets,message.renderAssets,message.models);
                    installAssets(assets,stage,()=>engine.scenes.registerPreparedPrefab(message.prefab,message.document,assets));
                    post({id,ok:true});
                }else if(type==='prefabFailed'){
                    if(!sceneShape||typeof message.error!=='string')throw Error('Invalid worker prefab failure');
                    engine.scenes.rejectPreparedPrefab(message.prefab,message.error);post({id,ok:true});
                }else if(type==='cancelPrefab'){
                    if(!sceneShape||!paused)throw Error('Pause worker scene before cancelling a prefab');
                    if(prefabRequest!==null)throw Error('Worker prefab request has not been delivered');
                    engine.scenes.cancelPreparedPrefab(message.prefab);post({id,ok:true});
                }else if(type==='poll'){
                    validateSceneTopology();
                    if(message.sample!==undefined)acceptInput(message.sample);
                    post({id,ok:true,timing:timingReport(),paused,...(engine.physics.parallelContacts?{physicsParallel:engine.physics.parallelContacts.report()}:{}),...topologyState(),...audioState(),...takeAudioCommands(),...takePrefabRequest()});
                }else if(type==='snapshot'){
                    const packStart=performance.now();
                    validateSceneTopology();
                    const visual=message.visual===true,clock=engine.clock,presentation=engine.physicsPresentation;
                    if(visual&&!(presentation instanceof PhysicsPresentation))throw Error('Worker visual interpolation not enabled');
                    if(message.alpha!==undefined&&(!visual||!Number.isFinite(message.alpha)||message.alpha<0||message.alpha>1))throw Error('Invalid visual interpolation fraction');
                    if(message.sample!==undefined)acceptInput(message.sample);
                    // Only estimate the current phase of the authoritative clock;
                    // never advance it from a presentation request or extrapolate.
                    const alpha=visual?(message.alpha??(paused||clock.last===null?1:Math.min(1,(clock.acc+Math.max(0,performance.now()-clock.last)/1000*clock.timeScale)/clock.step))):1;
                    const sampleVisual=visual&&(message.alpha!==undefined||!paused);
                    const audio=audioState();
                    try{
                        const beginVisual=()=>{
                            presentation.begin(alpha,clock.fixedFrame);
                            if(engine.world.presentationEpoch)updateCameraController(engine.camera,null,0,engine.physics,presentation);
                        };
                        if(sampleVisual&&!combinedInterpolation)beginVisual();

                        const bytes=snapshotFloats*4;
                        const deltaRequested=Object.hasOwn(message,'deltaBase');
                        if(deltaRequested&&message.deltaBase!==null&&(!Number.isSafeInteger(message.deltaBase)||message.deltaBase<=0))throw Error('Invalid snapshot base acknowledgement');
                        const eligible=deltaRequested&&deltaEligible(bytes)&&deltaCooldown===0;
                        const buffer=eligible&&deltaScratch?.byteLength===bytes?deltaScratch:message.buffer instanceof ArrayBuffer&&message.buffer.byteLength===bytes?message.buffer:new ArrayBuffer(bytes);
                        deltaScratch=null;
                        const values=new Float32Array(buffer),validatedPoses=poseTargets.length>1?new Map():null;
                        // Resolve any lazy pose before copying the matching world matrices.
                        for(const entry of poseTargets){
                            const {a,animator,skeleton,offset,joints,localOffset}=entry;
                            if(a.getComponent('animator')!==animator||!animator.enabled||animator.skeleton!==skeleton||!a.active&&!sceneShape)throw Error('Worker pose target changed');
                            if(!a.active){values.fill(0,offset,interpolatePoses?localOffset+joints*10+1:offset+joints*16);if(interpolatePoses)entry.previousSample=null;continue;}
                            const pose=engine.animation.getPose(a);
                            if(!pose||pose.palette.length!==joints*16)throw Error('Invalid worker pose');
                            if(validatedPoses?.get(pose)!==skeleton){
                                for(let i=0;i<pose.palette.length;i++)if(!Number.isFinite(pose.palette[i]))throw Error('Invalid worker pose');
                                if(interpolatePoses&&!validLocalPose(skeleton,pose.localTRS))throw Error('Invalid worker local pose');
                                validatedPoses?.set(pose,skeleton);
                            }
                            values.set(pose.palette,offset);
                            if(interpolatePoses){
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
                            // With no presentation epoch the combined visual block equals the exact block.
                            if(combinedInterpolation&&visual&&!engine.world.presentationEpoch)values.copyWithin(offset,0,targets.length*17);
                            else {
                                // No gameplay callbacks run during this synchronous pack.
                                // Consecutive siblings share the parent's activation chain.
                                let parent, parentActive=true;
                                for(let i=0,o=offset;i<targets.length;i++,o+=17){
                                    const a=targets[i];
                                    if(a.parent!==parent){parent=a.parent;parentActive=parent===null||parent.active;}
                                    const active=!a.destroyed&&a.enabled&&parentActive;values[o]=active?1:0;
                                    if(active){
                                        const t=a.transform,presenting=visual&&t.presenting;
                                        if(localMatrices?.[i]){
                                            // Native descendants publish local TRS. Their world
                                            // presentation matrix is only needed by a world consumer.
                                            if(t.dirty)t.updateSimulation();
                                            values.set(presenting?t.presentationLocal??t.local:t.local,o+1);
                                        }else values.set(presenting?t.update():t.dirty?t.updateSimulation():t.world,o+1);
                                    }
                                    else if(sceneShape)values.fill(0,o+1,o+17);
                                }
                            }
                            const c=sceneShape&&engine.camera?.active&&engine.camera.getComponent('camera');
                            return c?.enabled?{
                                guid:engine.camera.guid,
                                target:cameraViewTarget(engine.camera,visual?engine.camera.transform.update():engine.camera.transform.updateSimulation(),!visual),
                                projection:{near:c.near??.1,far:c.far??1000,fov:c.fov??60}
                            }:null;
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
                        let wire=buffer,encoding='full';
                        const baseId=deltaId;
                        if(eligible){
                            const compatible=deltaBase?.byteLength===bytes&&message.deltaBase===deltaId&&deltaTopology===topologyRevision;
                            const delta=compatible?encodeSnapshotDelta(deltaBase,buffer):null;
                            if(delta){wire=delta;encoding='delta';deltaScratch=deltaBase;deltaBase=buffer;}
                            else if(compatible){
                                // Dense changes: return to recycled complete transfers
                                // for eight captures before trying another keyframe.
                                deltaBase=null;deltaCooldown=8;
                            }else{
                                if(deltaBase?.byteLength!==bytes)deltaBase=new ArrayBuffer(bytes);
                                new Uint32Array(deltaBase).set(new Uint32Array(buffer));
                            }
                            deltaId=deltaBase?id:null;deltaTopology=deltaBase?topologyRevision:-1;
                        }else{
                            deltaBase=null;deltaId=null;deltaTopology=-1;
                            deltaCooldown=deltaRequested&&deltaEligible(bytes)?Math.max(0,deltaCooldown-1):0;
                        }
                        const transport=deltaRequested?{
                            snapshotEncoding:encoding,
                            snapshotLength:bytes,
                            snapshotBaseReady:deltaBase!==null,
                            deltaWorkerBytes:(deltaBase?.byteLength??0)+(deltaScratch?.byteLength??0),
                            ...(encoding==='delta'?{snapshotBase:baseId}:{})
                        }:{};
                        const packedAt=performance.now();
                        post({
                            id,
                            ok:true,
                            buffer:wire,
                            ...transport,
                            timing:timingReport(),
                            metrics:metrics?.()??null,
                            ...(engine.physics.parallelContacts?{physicsParallel:engine.physics.parallelContacts.report()}:{}),
                            ...(sceneShape?{camera}:{}),
                            paused,
                            ...(visual?{visual:true,alpha}:{}),
                            ...(visualCamera!==undefined?{visualCamera}:{}),
                            ...(interpolatePoses?{poseEpoch}:{}),
                            capturedAt:performance.timeOrigin+packedAt,
                            packMs:packedAt-packStart,
                            ...topologyState(),
                            ...audio,
                            ...takeAudioCommands(),
                            ...takePrefabRequest()
                        },[wire]);
                    }finally{if(sampleVisual)presentation.end();}
                }else if(type==='step'){
                    if(!paused)throw Error('Pause simulation before stepping');
                    engine.clock.rebase();
                    try{engine.clock.tick(performance.now(),step,()=>{},{manualFrame:true,canStep:engine.clock.timeScale===1?()=>false:undefined});}
                    catch(error){fault=String(error.message??error);throw error;}
                    post({id,ok:true,paused,timing:timingReport()});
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
        if(closed)return;closed=true;pause();deltaBase=deltaScratch=null;deltaId=null;
        try{engine?.physics.parallelContacts?.close();engine?.scenes?.dispose();}finally{
            try{
                engine?.scripts.dispose();
            }finally{
                engine=null;
                targets=null;
                metrics=null;
                poseTargets=[];
                morphTargets=[];
                audioActors=[];
                audioByActor.clear();
                sceneShape=null;
                sceneRoot=null;
                localMatrices=null;
            }
        }
    }
    return {receive,dispose};
}
