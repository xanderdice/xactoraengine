import {isConstrainedHardware} from '../../../src/gpu/resource-policy.js';
import {assessBestEffortCase} from './unified-update-audit.js';
export {assessBestEffortCase};
import {waitForGPUProfile} from '../../../editor/public/audits/post-benchmark.js';
import {inventorySignature} from '../../../editor/public/audits/../memory-trace.js';
import {SimulationWorker} from '../../../src/core/simulation-worker.js';
import {verifyPhysicsModules} from '../../../editor/public/audits/physics-comparison.js';
import {startReferenceLoop,prepareReferenceLoop} from './reference-loop.js';
import {getGLBSourceIdentity,resolveGLBSourceActant} from '../../../src/assets/glb-identity.js';
import {samplePose} from '../../../src/animation/pose.js';
import {World} from '../../../src/core/world.js';
import {Clock} from '../../../src/core/clock.js';
import {cameraReach,worldBounds} from '../../../src/streaming/visibility-priority.js';
import {ScriptSystem} from '../../../src/core/scripts.js';
import {Physics} from '../../../src/physics/physics.js';
import {AnimationSystem} from '../../../src/animation/animator.js';
import {SceneManager} from '../../../src/core/scene-manager.js';
import {cameraViewTarget,updateCameraController} from '../../../src/core/camera.js';
import {stepSimulation} from '../../../src/core/simulation-step.js';
import {registerSimulationScripts,makeRuntimePrefabCatalog,makeWorkerScalabilityScene,makeSnapshotDeltaScene} from './worker-scene-fixture.js';
import {releaseGLBResources,getGLBSimulationDefinition} from '../../../src/assets/glb-instances.js';

// Compare the real thread with the conventional codec/scene manager and fixed
// phase, using a non-rendering test reference with shared asset identities.
export async function auditWorkerScene(client,document,{presentation=null,renderer=null,assets=null,reparent=false}={}){
    const world=new World(),clock=new Clock({fps:0,fixedHz:client.fixedHz}),engine={world,root:world.root,renderer:{meshes:renderer?.meshes??new Set(),materials:renderer?.materials??new Set()},clock,physics:new Physics(world),animation:new AnimationSystem(world),camera:null,fixedSystems:new Set(),get time(){return clock.current;}};
    engine.scripts=new ScriptSystem(engine);engine.scenes=new SceneManager(engine);
    registerSimulationScripts(engine.scripts);
    const ids=Object.keys(document.entities),source=JSON.stringify(document),roundTrips=[];
    let maxError=0,referenceMs=0,workerStepMs=0,bytes=0,buffer,markerActivated=false,markerDeactivated=false,mirrorMs=0,mirrorMaxError=0;
    let reparentCuts=0,rejectedPolls=0,cutError=0,audioError=0,audioInvalidations=0;
    const cuts=reparent?new Map([[1,['probe','marker']],[2,['probe','floor']],[3,['probe','arm']],[4,['tip','floor']],[5,['tip','arm']],[6,['probe','scene']]]):null;
    try{
        engine.scenes.load(document,{assets:assets??new Map(),prepareScripts:true,validateGameplay:true,requireCamera:true});
        engine.animation.update(0,engine.camera,{simulationHz:client.fixedHz,deferRenderPoses:true});
        updateCameraController(engine.camera,null,0,engine.physics);
        if(client.targets.length!==ids.length||new Set(client.targets.map(t=>t.guid)).size!==ids.length||client.targets.some(t=>!ids.includes(t.guid)))throw Error('Worker scene identity mismatch');
        presentation?.bindTargets(client.targets);
        for(let i=0;i<=60;i++){
            if(i){let start=performance.now();clock.tick(start,(dt,t)=>stepSimulation(engine,dt,t),()=>{},{manualFrame:true});referenceMs+=performance.now()-start;
                start=performance.now();const stepped=await client.step();workerStepMs+=performance.now()-start;
                if(stepped.timing.fixedFrame!==i||!stepped.paused)throw Error('Worker scene manual step mismatch');}
            if(cuts?.has(i)){
                const poll=await client.exchange(undefined,{capture:false});
                if(poll.buffer!==undefined||poll.timing.fixedFrame!==i)throw Error('Hierarchy poll transferred a graphic snapshot');
                rejectedPolls++;
                const source=world.guids.get('worker-reparent-probe'),sample=poll.audio?.[0];
                if(poll.audio?.length!==1||sample.guid!==source.guid||sample.active!==source.active||sample.stopRevision!==1)throw Error('Hierarchy audio identity or invalidation mismatch');
                const matrix=source.transform.updateSimulation();
                for(let k=0;k<16;k++)audioError=Math.max(audioError,Math.abs(matrix[k]-sample.matrix[k]));
                if(!Number.isFinite(audioError)||audioError>1e-6)throw Error('Hierarchy audio matrix mismatch');
                if(presentation){
                    const stopped=presentation.applyAudio(poll.audio);
                    audioInvalidations+=stopped.length;
                    if(stopped.length!==Number(i===1))throw Error('Hierarchy audio replay or lost invalidation');
                }
            }
            const start=performance.now(),snapshot=await client.snapshot(buffer);roundTrips.push(performance.now()-start);buffer=snapshot.buffer;bytes+=buffer.byteLength;
            if(!snapshot.paused||snapshot.timing.fixedFrame!==clock.fixedFrame||snapshot.timing.droppedSimulationTime!==0||buffer.byteLength!==ids.length*68)throw Error('Worker scene snapshot timing/layout mismatch');
            const values=new Float32Array(buffer);
            for(let j=0;j<client.targets.length;j++){
                const a=world.guids.get(client.targets[j].guid),offset=j*17;
                if(values[offset]!==Number(a.active))throw Error('Worker scene activation mismatch');
                if(a.active){const matrix=a.transform.updateSimulation();for(let k=0;k<16;k++)maxError=Math.max(maxError,Math.abs(values[offset+1+k]-matrix[k]));}
                else if(values.subarray(offset+1,offset+17).some(v=>v!==0))throw Error('Inactive matrix contains stale data');
            }
            if(cuts?.has(i)){
                const [subject,parent]=cuts.get(i),guid=subject==='probe'?'worker-reparent-probe':'worker-'+subject,a=world.guids.get(guid),index=client.targets.findIndex(t=>t.guid===guid);
                if(a.parent?.guid!=='worker-'+parent||Boolean(values[index*17])!==(i!==1))throw Error('Hierarchy fixture did not execute expected cut');
                if(client.interpolatePhysics){
                    const visual=await client.visualSnapshot(undefined,.5),sample=new Float32Array(visual.buffer);
                    for(let k=0;k<values.length;k++)cutError=Math.max(cutError,Math.abs(values[k]-sample[k]));
                    if(!Number.isFinite(cutError)||cutError>1e-6)throw Error('Hierarchy cut did not snap to exact state');
                }
                reparentCuts++;
            }
            if(snapshot.camera?.guid!==engine.camera.guid)throw Error('Worker scene camera identity mismatch');
            if(presentation){
                if(reparent&&presentation.applyAudio(snapshot.audio).length)throw Error('Hierarchy audio replay on snapshot');
                const start=performance.now(),camera=presentation.apply(snapshot);mirrorMs+=performance.now()-start;
                if(camera?.guid!==engine.camera.guid||camera.getComponent('cameraController'))throw Error('Presentation camera mismatch');
                for(const [j,t] of client.targets.entries()){
                    const a=renderer.world.guids.get(t.guid);if(!a)continue;
                    if(a.active!==Boolean(values[j*17]))throw Error('Presentation activation mismatch');
                    if(a.active){const matrix=a.transform.updateSimulation();for(let k=0;k<16;k++)mirrorMaxError=Math.max(mirrorMaxError,Math.abs(matrix[k]-values[j*17+1+k]));}
                    const c=a.getComponent('render');if(c&&(c.mesh!==assets.get('box')||c.material!==assets.get('mat')))throw Error('Presentation resource copied or replaced');
                    if(['script','collider','rigidbody','character','cameraController'].some(type=>a.getComponent(type)))throw Error('Duplicated gameplay in presentation');
                }
                if(!Number.isFinite(mirrorMaxError)||mirrorMaxError>1e-6||cameraViewTarget(camera).some((v,j)=>Math.abs(v-snapshot.camera.target[j])>1e-6))throw Error('Presentation matrix or view mismatch');
            }

            const target=cameraViewTarget(engine.camera,engine.camera.transform.updateSimulation(),true);
            for(let k=0;k<3;k++)maxError=Math.max(maxError,Math.abs(target[k]-snapshot.camera.target[k]));
            if(!Number.isFinite(maxError)||maxError>1e-6)throw Error('Worker scene parity regression: '+maxError);
            const markerIndex=client.targets.findIndex(t=>t.guid==='worker-marker');
            if(i===29&&values[markerIndex*17]!==0)throw Error('Marker enabled too early');
            if(i===30)markerActivated=values[markerIndex*17]===1;
            if(i===44&&values[markerIndex*17]!==1)throw Error('Marker disabled too early');
            if(i===45)markerDeactivated=values[markerIndex*17]===0;
        }
        const player=world.guids.get('worker-npc'),ball=world.guids.get('worker-ball');
        if(JSON.stringify(document)!==source||!markerActivated||!markerDeactivated||Math.abs(player.transform.position[0]-2)>1e-4||!(ball.transform.position[1]<2))throw Error('Worker scene fixture did not exercise gameplay');
        roundTrips.sort((a,b)=>a-b);
        return {passed:true,scope:reparent?'authored rigid hierarchy cuts inside one managed scene; unchanged identities and components; conventional fixed phase vs actual Worker':'authored v2 scene; conventional fixed phase vs actual Worker; no GPU, remote input or runtime topology changes',...(reparent?{reparentCuts,rejectedPolls,cutError,audioError,audioInvalidations}:{}),actants:ids.length,steps:60,comparedSnapshots:roundTrips.length,maxError,markerActivated,markerDeactivated,positionX:player.transform.position[0],ballY:ball.transform.position[1],snapshotBytes:buffer.byteLength,transferredSnapshotBytes:bytes,referenceStepMs:referenceMs,workerStepRoundTripMs:workerStepMs,snapshotP50Ms:roundTrips[Math.floor(roundTrips.length*.5)],snapshotP95Ms:roundTrips[Math.ceil(roundTrips.length*.95)-1],snapshotMaxMs:roundTrips.at(-1),...(presentation?{presentation:{passed:true,mirrors:presentation.mirrorCount,maxError:mirrorMaxError,applyTotalMs:mirrorMs,sharedAssets:true}}:{})};
    }finally{try{engine.scenes.dispose();}finally{engine.scripts.dispose();}}
}

// Compare the transported pose and matching attachment from the same fixed step.
export async function auditWorkerAnimation(client,rig,clipIndex=1,onPose=null){
    const {skeleton,clips}=rig,clip=clips[clipIndex];
    let buffer,maxError=0,maxAttachmentError=0,maxTimeError=0,paletteBytes=0,rayMisses=0;
    const layout=client.poses?.[0];
    if(client.poses?.length!==1||layout.guid!==client.targets[0].guid||layout.offset!==34||layout.joints!==skeleton.jointCount)throw Error('Worker GLB pose identity/layout mismatch');
    for(let i=0;i<=60;i++){
        if(i)await client.step();
        const state=await client.snapshot(buffer);buffer=state.buffer;
        const {metrics,timing}=state;
        if(!state.paused||timing.fixedFrame!==i||timing.droppedSimulationTime!==0||metrics.calls!==i||buffer.byteLength!==136+skeleton.jointCount*64)throw Error('Worker GLB timing mismatch');
        const time=Math.min(clip.duration,i/client.fixedHz),expected=samplePose(skeleton,clip,time,{loop:false});
        maxTimeError=Math.max(maxTimeError,Math.abs(metrics.time-time));rayMisses=metrics.rayMisses;
        const values=new Float32Array(buffer),palette=values.subarray(layout.offset,layout.offset+layout.joints*16);
        if(metrics.palette!==undefined||palette.length!==expected.palette.length)throw Error('Worker GLB palette layout');
        paletteBytes+=palette.byteLength;
        if(values[0]!==1||values[17]!==1)throw Error('Worker GLB inactive attachment');
        for(let k=0;k<expected.palette.length;k++)maxError=Math.max(maxError,Math.abs(palette[k]-expected.palette[k]));
        for(let k=0;k<16;k++)maxAttachmentError=Math.max(maxAttachmentError,Math.abs(values[18+k]-expected.model[4*16+k]));
        if(!Number.isFinite(maxError+maxAttachmentError+maxTimeError)||Math.max(maxError,maxAttachmentError,maxTimeError)>1e-6||rayMisses)throw Error('Worker GLB pose/attachment parity regression');
        await onPose?.(palette,i,time);
    }
    return {passed:true,scope:'GLB rig initialization and transferable pose parity; configured worker, not authored animation scene integration',snapshotBytes:buffer.byteLength,joints:skeleton.jointCount,clips:clips.length,steps:60,comparedSnapshots:61,maxError,maxAttachmentError,maxTimeError,rayMisses,paletteBytes};
}

// The caller deliberately reverses model order in the Worker. Match by source
// identity, not runtime GUID, name, hierarchy ordinal or pose-array order.
export async function auditWorkerGLBIdentities(client,models,rig,clipIndex=1){
    if(client.targets.length!==models.length||client.poses.length!==models.length)throw Error('GLB identity layout mismatch');
    const world=models[0].model.root.world,state=await client.snapshot(),values=new Float32Array(state.buffer),seen=new Set();
    let maxError=0,distinctRuntimeGuids=0;const palettes=[];
    for(const target of client.targets){
        const actor=resolveGLBSourceActant(world,target.source),entry=models.find(m=>m.model.root.guid===target.source.rootGuid);
        if(!entry||seen.has(actor)||actor!==entry.model.animators[0]||getGLBSourceIdentity(actor)?.key!=='skin:0')throw Error('GLB identity mismatch');
        seen.add(actor);if(actor.guid!==target.guid)distinctRuntimeGuids++;
        const pose=client.poses.find(p=>p.guid===target.guid);
        if(!pose||pose.joints!==rig.skeleton.jointCount)throw Error('GLB identity pose missing');
        const expected=samplePose(rig.skeleton,rig.clips[clipIndex],entry.seek,{loop:false}).palette;
        const actual=values.subarray(pose.offset,pose.offset+expected.length);palettes.push(actual);
        for(let i=0;i<expected.length;i++)maxError=Math.max(maxError,Math.abs(expected[i]-actual[i]));
    }
    if(distinctRuntimeGuids!==models.length||!Number.isFinite(maxError)||maxError>1e-6||palettes.every(p=>p.every((v,i)=>v===palettes[0][i])))throw Error('GLB cross-thread identity parity');
    return {passed:true,models:models.length,distinctRuntimeGuids,matchedRigs:seen.size,maxError,snapshotBytes:state.buffer.byteLength};
}

// Conventional imported template vs the actual Worker loading the very same
// authored v2 document via SceneManager. References are test-only instances.
export async function auditWorkerAuthoredGLB(client,renderer,template,document,referenceFrames=null){
    const world=renderer.world,animation=renderer.animation;
    const engine={world,root:world.root,renderer,animation,clock:new Clock({fps:0,fixedHz:client.fixedHz}),physics:new Physics(world),camera:null,fixedSystems:new Set()};
    engine.scripts=new ScriptSystem(engine);engine.scenes=new SceneManager(engine);
    let buffer,maxMatrixError=0,maxPoseError=0,maxMorphError=0,bytes=0,referenceStepMs=0,workerStepRoundTripMs=0,distinctPoses=false,disabledTargets=0;
    const source=JSON.stringify(document);
    try{
        const root=engine.scenes.load(document,{assets:new Map([['robot',template]]),prepareScripts:true,validateGameplay:true});
        const reference=[root];for(let i=0;i<reference.length;i++)reference.push(...reference[i].children);
        if(reference.length!==client.targets.length||client.poses.length!==3)throw Error('Authored GLB target layout mismatch');
        const targets=client.targets.map(t=>t.source?resolveGLBSourceActant(world,t.source):world.guids.get(t.guid));
        if(new Set(targets).size!==reference.length||targets.some(a=>!reference.includes(a)))throw Error('Authored GLB source identity mismatch');
        const poses=client.poses.map(p=>({...p,actor:targets[client.targets.findIndex(t=>t.guid===p.guid)]}));
        const morphs=(client.morphs??[]).map(m=>{
            const actor=targets[client.targets.findIndex(t=>t.guid===m.actorGuid)],prefix=m.rootGuid+'/primitive:'+m.key.slice(5)+':';
            const matches=targets.filter(a=>authoredIdentity(a).startsWith(prefix)).map(a=>a.getComponent('render')?.mesh).filter(Boolean);
            if(!matches.length||matches.some(mesh=>mesh.skinActor!==actor||!mesh.morphState||mesh.morphState!==matches[0].morphState||mesh.morphState.output.length!==m.count))throw Error('Authored GLB morph identity mismatch');
            return {...m,actor,state:matches[0].morphState};
        });
        const compare=(a,b)=>{if(a.length!==b.length||a.some(v=>!Number.isFinite(v))||b.some(v=>!Number.isFinite(v)))throw Error('Invalid authored GLB state');let error=0;for(let i=0;i<a.length;i++)error=Math.max(error,Math.abs(a[i]-b[i]));return error;};
        animation.update(0,null,{simulationHz:client.fixedHz,deferRenderPoses:true});
        for(let i=0;i<=60;i++){
            if(i){let start=performance.now();engine.clock.tick(start,(dt,t)=>stepSimulation(engine,dt,t),()=>{},{manualFrame:true});referenceStepMs+=performance.now()-start;start=performance.now();await client.step();workerStepRoundTripMs+=performance.now()-start;}
            const state=await client.snapshot(buffer);buffer=state.buffer;bytes+=buffer.byteLength;
            if(state.timing.fixedFrame!==i||!state.paused||state.timing.droppedSimulationTime!==0||buffer.byteLength!==(targets.length*17+poses.reduce((n,p)=>n+p.joints*16,0)+morphs.reduce((n,m)=>n+m.count,0))*4)throw Error('Authored GLB timing/layout mismatch');
            const values=new Float32Array(buffer);disabledTargets=0;
            for(const [j,a] of targets.entries()){
                const o=j*17,m=values.subarray(o+1,o+17);
                if(values[o]!==Number(a.active))throw Error('Authored GLB activation mismatch');
                if(a.active){const matrix=a.transform.updateSimulation();maxMatrixError=Math.max(maxMatrixError,compare(m,client.targets[j].localMatrix?a.transform.local:matrix));}
                else{disabledTargets++;if(m.some(v=>v!==0))throw Error('Inactive GLB matrix not cleared');}
            }
            const activePalettes=[];
            for(const p of poses){
                const m=values.subarray(p.offset,p.offset+p.joints*16);
                if(!p.actor.active){if(m.some(v=>v!==0))throw Error('Inactive GLB pose not cleared');continue;}
                const pose=animation.getPose(p.actor);if(!pose)throw Error('Missing reference GLB pose');
                maxPoseError=Math.max(maxPoseError,compare(m,pose.palette));activePalettes.push(m);
            }
            for(const m of morphs){
                const weights=values.subarray(m.offset,m.offset+m.count);
                if(!m.actor.active){if(weights.some(v=>v!==0))throw Error('Inactive GLB morph not cleared');continue;}
                const c=m.actor.getComponent('animator'),expected=m.state.sample(c.clip,animation.getSampleTime(m.actor),animation.getBlendSample(m.actor));
                maxMorphError=Math.max(maxMorphError,compare(weights,expected));
            }
            if(activePalettes.length!==2)throw Error('Authored GLB active rigs mismatch');
            distinctPoses ||= activePalettes[0].some((v,j)=>v!==activePalettes[1][j]);
            if(Math.max(maxMatrixError,maxPoseError,maxMorphError)>1e-6)throw Error('Authored GLB state parity regression');
            // Detached reference frames are test-only, never retained by the runtime.
            if(referenceFrames)referenceFrames.push(new Map(targets.map(a=>[authoredIdentity(a),{active:a.active,matrix:a.active?a.transform.updateSimulation().slice():null,palette:a.active?animation.getPose(a)?.palette.slice():null,weights:a.active?a.getComponent('render')?.mesh.morphState?.output.slice():null}])));
        }
        if(!distinctPoses||!disabledTargets||JSON.stringify(document)!==source)throw Error('Authored GLB fixture did not exercise independent poses/activation');
        return {passed:true,scope:'authored native GLB via original codec and import blueprint; headless simulation only, no remote presentation binding',models:3,activeModels:2,actants:targets.length,rigs:poses.length,steps:60,comparedSnapshots:61,maxMatrixError,maxPoseError,...(morphs.length?{morphStates:morphs.length,maxMorphError}:{}),distinctPoses,disabledTargets,snapshotBytes:buffer.byteLength,transferredSnapshotBytes:bytes,referenceStepMs,workerStepRoundTripMs};
    }finally{try{engine.scenes.dispose();}finally{engine.scripts.dispose();}}
}

function authoredIdentity(a){const source=getGLBSourceIdentity(a);return source?source.rootGuid+'/'+source.key:a.guid;}

// Actual Worker -> native visual clones. Reference frames come from the prior
// conventional run; no second active simulation or Animator in this scene.
export async function auditWorkerAuthoredPresentation(client,renderer,presentation,template,referenceFrames,onFrame=null){
    const {world,skinning}=renderer,assets=new Set(template.meshes.map(m=>m.skinAsset).filter(Boolean)),materials=new Set(template.materials);
    presentation.bindTargets(client.targets,client.poses,client.morphs);
    const visual=[];
    for(const guid of Object.keys(presentation.simulationDocument.entities)){
        const root=world.guids.get(guid);if(!root)continue;
        const nodes=[root];for(let i=0;i<nodes.length;i++)nodes.push(...nodes[i].children);
        visual.push(...nodes);
    }
    const compare=(a,b)=>{if(!a||!b||a.length!==b.length)throw Error('Authored presentation layout');let error=0;for(let i=0;i<a.length;i++){if(!Number.isFinite(a[i])||!Number.isFinite(b[i]))throw Error('Invalid authored presentation values');error=Math.max(error,Math.abs(a[i]-b[i]));}return error;};
    const entries=visual.map(a=>({a,key:authoredIdentity(a)}));
    const meshes=visual.flatMap(a=>{const render=a.getComponent('render');return render?[render]:[];});
    if(visual.length!==presentation.mirrorCount||visual.length>=client.targets.length||visual.some(a=>a.getComponent('animator'))||meshes.length!==3||meshes.some(r=>!assets.has(r.mesh.skinAsset)||!materials.has(r.material)))throw Error('Authored presentation ownership');
    let buffer,maxMatrixError=0,maxPoseError=0,maxMorphError=0,applyTotalMs=0,comparedSnapshots=0;
    for(let i=0;i<referenceFrames.length;i++){
        if(i)await client.step();
        const state=await client.snapshot(buffer);buffer=state.buffer;
        if(state.timing.fixedFrame!==i||state.timing.droppedSimulationTime!==0||!state.paused)throw Error('Authored presentation timing');
        const start=performance.now();presentation.apply(state);applyTotalMs+=performance.now()-start;
        const reference=referenceFrames[i];
        for(const {a,key} of entries){const expected=reference.get(key);if(!expected||a.active!==expected.active)throw Error('Authored presentation activation');if(a.active)maxMatrixError=Math.max(maxMatrixError,compare(a.transform.updateSimulation(),expected.matrix));}
        const active=meshes.filter(r=>r.actant.active);
        if(active.length!==2)throw Error('Authored presentation active meshes');
        for(const r of active){const actor=r.mesh.skinActor,expected=reference.get(authoredIdentity(actor));maxPoseError=Math.max(maxPoseError,compare(skinning.poseFor(r.mesh).palette,expected.palette));
            if(r.mesh.morphState){if(!r.mesh.morphState.external)throw Error('Local morph sampler active');maxMorphError=Math.max(maxMorphError,compare(r.mesh.morphState.sample(null,0),reference.get(authoredIdentity(r.actant)).weights));}}
        if(Math.max(maxMatrixError,maxPoseError,maxMorphError)>1e-6)throw Error('Authored presentation parity');
        comparedSnapshots++;
        await onFrame?.(active,i,reference,state);
    }
    return {passed:true,scope:'authored GLB visual binding, unchanged roster, no local animator or interpolation',mirrors:visual.length,registeredMeshes:meshes.length,activeMeshes:2,comparedSnapshots,maxMatrixError,maxPoseError,...(client.morphs?.length?{morphStates:client.morphs.length,maxMorphError}:{}),applyTotalMs,sharedAssets:true,localAnimator:false,snapshotBytes:buffer.byteLength};
}

// Actual worker vs conventional fixed phase, with processed input and the
// existing PhysicsPresentation. The conventional reference never consumes a
// snapshot; it advances from the same commands and exposes its own transforms.
export async function auditWorkerInput(client,document){
    const {SimulationInput,readPlayerControls,cameraRelativeMove}=await import('../../../src/core/input.js');
    const {PhysicsPresentation}=await import('../../../src/core/physics-presentation.js');
    const world=new World(),clock=new Clock({fps:0,fixedHz:client.fixedHz}),engine={world,root:world.root,renderer:{},clock,physics:new Physics(world),animation:new AnimationSystem(world),camera:null,fixedSystems:new Set(),get time(){return clock.current;}};
    engine.input=new SimulationInput();engine._readPlayerInput=()=>readPlayerControls(engine.camera,engine.input);engine._cameraRelativeMove=(x,z)=>cameraRelativeMove(engine.camera,x,z);
    engine.physicsPresentation=new PhysicsPresentation(world);
    engine.scripts=new ScriptSystem(engine);engine.scenes=new SceneManager(engine);registerSimulationScripts(engine.scripts);
    let maxError=0,maxVisualError=0,snapshots=0,visualSnapshots=0,changedSamples=0,peakY=0,buffer,inputMs=0,visualMs=0,initial,final;
    const alphas=[0,.25,.5,.75,1];
    const compare=(state,visual)=>{
        if(state.timing.fixedFrame!==clock.fixedFrame||state.buffer.byteLength!==client.targets.length*68)throw Error('Remote input timing/layout mismatch');
        const values=new Float32Array(state.buffer);let error=0;
        for(const [i,t] of client.targets.entries()){
            const a=world.guids.get(t.guid),o=i*17;
            if(!a||values[o]!==Number(a.active))throw Error('Remote input target mismatch');
            if(a.active){const matrix=visual?a.transform.update():a.transform.updateSimulation();for(let k=0;k<16;k++)error=Math.max(error,Math.abs(matrix[k]-values[o+1+k]));}
        }
        const target=cameraViewTarget(engine.camera,engine.camera.transform.update(),!visual);
        if(state.camera?.guid!==engine.camera.guid)throw Error('Remote input camera mismatch');
        for(let k=0;k<3;k++)error=Math.max(error,Math.abs(target[k]-state.camera.target[k]));
        if(!Number.isFinite(error)||error>1e-6)throw Error('Remote input / visual parity error '+error);
        if(visual)maxVisualError=Math.max(maxVisualError,error);else maxError=Math.max(maxError,error);
    };
    const send=async sample=>{engine.input.accept(sample);const start=performance.now();const ack=await client.sendInput(sample);inputMs+=performance.now()-start;if(ack.acceptedAtFrame!==clock.fixedFrame)throw Error('Input accepted at wrong frame');};
    try{
        engine.scenes.load(document,{prepareScripts:true,validateGameplay:true,requireCamera:true});
        engine.animation.update(0,engine.camera,{simulationHz:client.fixedHz,deferRenderPoses:true});updateCameraController(engine.camera,null,0,engine.physics);
        const actor=world.guids.get('worker-npc');initial=Array.from(actor.transform.position);
        for(let i=1;i<=90;i++){
            const focused=i<76,move=i<51?1:i<65?-1:0;
            const sample={focused,character:{x:0,z:move,jump:i===12},camera:{x:0,y:0,z:move,dx:i<51?3:0,dy:0,wheel:0,buttons:2,locked:false,fast:false}};
            // Multiple messages before one fixed step: latest held axes, accumulated
            // pointer deltas and a single native-style jump edge.
            if(i===12){await send({...sample,camera:{...sample.camera,dx:7}});sample.character.jump=false;}
            await send(sample);
            clock.rebase();clock.tick(performance.now(),(dt,t)=>stepSimulation(engine,dt,t),()=>{},{manualFrame:true});
            const stepped=await client.step();if(stepped.timing.fixedFrame!==i)throw Error('Remote input step mismatch');
            const authoritative=await client.snapshot(buffer);buffer=authoritative.buffer;compare(authoritative,false);snapshots++;
            const exact=new Float32Array(buffer).slice();peakY=Math.max(peakY,actor.transform.position[1]);
            for(const alpha of (i%5===0?alphas:[])){
                const start=performance.now(),visual=await client.visualSnapshot(buffer,alpha);visualMs+=performance.now()-start;buffer=visual.buffer;
                if(visual.alpha!==alpha||visual.visual!==true)throw Error('Visual interpolation metadata mismatch');
                try{
                    engine.physicsPresentation.begin(alpha,clock.fixedFrame);
                    if(world.presentationEpoch)updateCameraController(engine.camera,null,0,engine.physics,engine.physicsPresentation);
                    compare(visual,true);
                }finally{engine.physicsPresentation.end();}
                if(new Float32Array(buffer).some((v,k)=>v!==exact[k]))changedSamples++;
                visualSnapshots++;
            }
            if(i%5===0){const after=await client.snapshot(buffer);buffer=after.buffer;compare(after,false);if(new Float32Array(buffer).some((v,k)=>v!==exact[k]))throw Error('Visual sampling mutated simulation');}
        }
        final=Array.from(actor.transform.position);
        if(Math.hypot(final[0]-initial[0],final[2]-initial[2])<.1||peakY<.2||!changedSamples)throw Error('Input or visual interpolation fixture did not exercise motion');
        const exact=await client.snapshot(buffer),paused=await client.visualSnapshot();
        if(new Float32Array(paused.buffer).some((v,k)=>v!==new Float32Array(exact.buffer)[k]))throw Error('Paused presentation must be exact by default');
        return {passed:true,scope:'processed input, unchanged roster rigid scene, existing source-side TRS/rate interpolation; no skinned interpolation or autonomous browser input pumping',steps:90,snapshots,visualSnapshots,changedSamples,maxError,maxVisualError,peakY,initial,final,snapshotBytes:paused.buffer.byteLength,inputRoundTripTotalMs:inputMs,visualRoundTripTotalMs:visualMs};
    }finally{engine.scenes.dispose();engine.scripts.dispose();}
}

// Interpolate two accepted snapshots in the consumer; the same fixture has
// linear joint and morph tracks with keys on fixed-step boundaries. Its direct
// fractional clip sample is an independent oracle for the transported TRS.
export async function auditWorkerPoseInterpolation(client,renderer,presentation,template,referenceFrames,onSample=null){
    const scene=presentation.simulationDocument,frames=new Set([1,7,15,29,45]),alphas=[.25,.5,.75];
    let maxPoseError=0,maxMorphError=0,maxMatrixError=0,visualSamples=0,interpolatedRigs=0,changedSamples=0,sampleTotalMs=0,loopSnap=false,exactPreserved=false;
    const compare=(a,b)=>{
        if(!a||!b||a.length!==b.length||a.some(v=>!Number.isFinite(v)))throw Error('Interpolated pose layout');
        let error=0;for(let i=0;i<a.length;i++)error=Math.max(error,Math.abs(a[i]-b[i]));return error;
    };
    const exact=await auditWorkerAuthoredPresentation(client,renderer,presentation,template,referenceFrames,async(active,frame,reference,state)=>{
        if(frame===60){
            loopSnap=presentation.sample(.5).interpolatedRigs===0;
            for(const {mesh} of active)if(compare(renderer.skinning.poseFor(mesh).palette,reference.get(authoredIdentity(mesh.skinActor)).palette)!==0)throw Error('Loop cut changed exact pose');
            if(!loopSnap)throw Error('Loop boundary interpolated');
            return;
        }
        if(!frames.has(frame))return;
        if(frame===1){
            if(presentation.sample(0).interpolatedRigs!==active.length)throw Error('Missing previous pose endpoint');
            for(const {mesh,actant} of active){
                const before=referenceFrames[0];
                if(compare(renderer.skinning.poseFor(mesh).palette,before.get(authoredIdentity(mesh.skinActor)).palette)!==0||compare(mesh.morphState.output,before.get(authoredIdentity(actant)).weights)!==0)throw Error('Previous pose endpoint not exact');
            }
        }
        for(const alpha of alphas){
            const start=performance.now(),sample=presentation.sample(alpha);sampleTotalMs+=performance.now()-start;
            if(sample.interpolatedRigs!==active.length)throw Error('Continuous GLB pose did not interpolate');
            interpolatedRigs+=sample.interpolatedRigs;visualSamples++;
            const time=(frame-1+alpha)/client.fixedHz;
            for(const {mesh,actant} of active){
                const actor=mesh.skinActor,clip=scene.entities[getGLBSourceIdentity(actor).rootGuid].model.clip;
                const expected=samplePose(mesh.skinAsset.skeleton,template.getAnimationClip(clip),time,{loop:false}).palette;
                const pose=renderer.skinning.poseFor(mesh).palette;
                maxPoseError=Math.max(maxPoseError,compare(pose,expected));
                changedSamples+=Number(compare(pose,reference.get(authoredIdentity(actor)).palette)>1e-7);
                maxMatrixError=Math.max(maxMatrixError,compare(actant.transform.updateSimulation(),reference.get(authoredIdentity(actant)).matrix));
                const before=referenceFrames[frame-1].get(authoredIdentity(actant)).weights,after=reference.get(authoredIdentity(actant)).weights;
                const weights=mesh.morphState.output,expectedWeights=Float32Array.from(after,(v,i)=>before[i]*(1-alpha)+v*alpha);
                maxMorphError=Math.max(maxMorphError,compare(weights,expectedWeights));
            }
            if(Math.max(maxPoseError,maxMorphError,maxMatrixError)>1e-6)throw Error('Interpolated GLB parity');
            if(alpha===.5)await onSample?.(active,time,frame,alpha);
        }
        if(frame===15){
            const check=await client.snapshot();
            exactPreserved=compare(new Float32Array(check.buffer),new Float32Array(state.buffer))===0;
            if(!exactPreserved)throw Error('Visual sampling mutated authoritative state');
        }
        presentation.sample(1);
        for(const {mesh,actant} of active){
            if(compare(renderer.skinning.poseFor(mesh).palette,reference.get(authoredIdentity(mesh.skinActor)).palette)!==0||compare(mesh.morphState.output,reference.get(authoredIdentity(actant)).weights)!==0)throw Error('Exact pose not restored');
        }
    });
    await client.step();await client.step();
    const skipped=await client.snapshot();presentation.apply(skipped);
    const skippedSnap=presentation.sample(.5).interpolatedRigs===0;
    await client.pause();const reset=await client.snapshot(skipped.buffer);presentation.apply(reset);
    const pauseSnap=presentation.sample(.5).interpolatedRigs===0;
    if(!skippedSnap||!pauseSnap||!exactPreserved||!changedSamples)throw Error('Pose interpolation discontinuity or fixture coverage');
    return {passed:true,scope:'consumer-side sampled local TRS and morph; unchanged roster, unchanged external matrices, continuous linear tracks only',comparedSnapshots:exact.comparedSnapshots,visualSamples,interpolatedRigs,changedSamples,maxPoseError,maxMorphError,maxMatrixError,exactPreserved,loopSnap,skippedSnap,pauseSnap,snapshotBytes:exact.snapshotBytes,sampleTotalMs,localAnimator:false};
}

// Exercise the public engine runtime, not a manually stepped worker protocol.
// Synthetic input in the browser uses the real Input event handlers; Node
// supplies the same processed controls via a test-only driver.
export async function auditWorkerSession(engine,document,assets,driveInput=null,options={interpolatePhysics:true}){
    const before=engine.clock,originalFPS=engine.presentationFPS,world=engine.world,canvas=engine.renderer.canvas;
    const initialOwners=world.actants.size,meshCount=engine.renderer.meshes.size,materialCount=engine.renderer.materials.size;
    const originalAdmission=engine.canSubmitFrame,tabIndex=canvas?.tabIndex;
    const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const wait=async predicate=>{const deadline=performance.now()+5000;while(!predicate()){if(performance.now()>deadline)throw Error('Worker session did not advance');await delay(10);}};
    const drive=driveInput??(pressed=>{canvas.tabIndex=0;canvas.focus({preventScroll:true});canvas.dispatchEvent(new KeyboardEvent(pressed?'keydown':'keyup',{code:'KeyW',bubbles:true}));});
    let session,audioMetrics=null;
    try{
        session=await engine.openScene(document,{assets,remoteInput:true,...options});
        if(options.remoteAudio){
            const apply=session.projection.applyAudio,encoder=new TextEncoder();
            if(!apply||engine.audio.remoteMatrices!==session.projection.audioMatrices)throw Error('Worker audio ownership');
            audioMetrics={samples:0,jsonEquivalentBytes:0,applyMs:0};
            session.projection.applyAudio=state=>{
                const start=performance.now(),stopped=apply(state);audioMetrics.applyMs+=performance.now()-start;
                audioMetrics.samples++;audioMetrics.jsonEquivalentBytes+=encoder.encode(JSON.stringify(state)).byteLength;
                return stopped;
            };
        }
        if(session.running||session.timing.fixedFrame!==0||engine.clock!==before)throw Error('Worker session initial ownership');
        const previewRejected=typeof engine.startPreview==='undefined'&&engine.clock===undefined;
        if(!previewRejected)throw Error('Authoring preview was allowed during worker session');
        const first=await session.step();if(first.fixedFrame!==1||session.running)throw Error('Worker session step mismatch');
        const start=world.guids.get('worker-npc').transform.updateSimulation().slice(),submitted=session.submitted,published=session.published,snapshots=session.samples,snapshotBytes=session.snapshotBytes;
        // Force graphic backpressure, while input and simulation still run.
        engine.canSubmitFrame=()=>false;engine.setFPS(1);
        await session.resume();drive(true);
        await wait(()=>session.timing.fixedFrame>=first.fixedFrame+15&&session.inputSamples>=3);
        const requested=session.inspectActant('worker-npc');
        let bounded=false;try{await session.inspectActant('worker-camera');}catch(error){bounded=/unavailable/.test(error.message);}
        const inspected=await requested,inspectedMatrix=inspected.actant?.worldMatrix;
        if(!bounded||inspected.fixedFrame<first.fixedFrame+15||!inspectedMatrix||Math.hypot(inspectedMatrix[12]-start[12],inspectedMatrix[14]-start[14])<.05||session.samples!==snapshots)throw Error('Remote inspection depends on graphics or has stale state');
        if(audioMetrics){
            const actor=world.guids.get('worker-npc'),matrix=session.projection.audioMatrices.get(actor),graphic=actor.transform.updateSimulation();
            const moved=Math.hypot(matrix[12]-start[12],matrix[14]-start[14]);
            if(moved<.05||graphic.some((v,i)=>v!==start[i])||session.samples!==snapshots||session.published!==published||session.submitted!==submitted)throw Error('Worker audio coupled to graphics');
            Object.assign(audioMetrics,{movementWhileRejected:moved,graphicUnchanged:true,transportScope:'exact audio metadata; JSON-equivalent bytes, not structured-clone wire bytes; no audible playback'});
        }
        drive(false);await session.pause();
        const end=world.guids.get('worker-npc').transform.updateSimulation(),movement=Math.hypot(end[12]-start[12],end[14]-start[14]);
        const paused=session.report(),pausedBytes=session.buffer.byteLength;
        if(movement<.05||paused.submitted!==submitted||paused.published!==published+1||paused.samples!==snapshots+1||paused.snapshotBytes!==snapshotBytes+session.buffer.byteLength||paused.polls<3||paused.timing.droppedSimulationTime!==0||engine.clock!==before||engine.time.fixedFrame!==paused.timing.fixedFrame)throw Error('Worker session input, backpressure or clock ownership: '+JSON.stringify({movement,submitted,actualSubmitted:paused.submitted,published,actualPublished:paused.published,snapshots,actualSamples:paused.samples,snapshotBytes,actualBytes:paused.snapshotBytes,bufferBytes:session.buffer.byteLength,polls:paused.polls,dropped:paused.timing.droppedSimulationTime,before,localFixed:engine.clock,exposedFixed:engine.time.fixedFrame,workerFixed:paused.timing.fixedFrame}));
        await delay(80);
        if(session.timing.fixedFrame!==paused.timing.fixedFrame||session.samples!==paused.samples)throw Error('Paused worker session advanced');
        engine.canSubmitFrame=originalAdmission;engine.setFPS(60);
        const stepped=await session.step();if(stepped.fixedFrame!==paused.timing.fixedFrame+1)throw Error('Worker session manual step was not exact');
        await session.resume();await wait(()=>session.timing.fixedFrame>=stepped.fixedFrame+4&&session.submitted>submitted);
        const live=session.report();await session.close();const count=session.samples;
        await delay(60);
        if(!session.closed||session.samples!==count||engine._workerScene||options.remoteAudio&&engine.audio.remoteMatrices!==null||world.actants.size!==initialOwners||engine.renderer.meshes.size!==meshCount||engine.renderer.materials.size!==materialCount||engine.clock!==before)throw Error('Worker session close/resource mismatch');
        // Immediate engine stop must also prevent stale callbacks and release mirrors.
        session=await engine.openScene(document,{assets,remoteInput:true,...options});await session.resume();engine.stop();await delay(50);
        if(!session.closed||engine._workerScene||world.actants.size!==initialOwners)throw Error('Worker session abort mismatch');
        return {passed:true,scope:'engine-owned opt-in '+(options.interpolatePoses?'animated GLB':'rigid')+' scene; autonomous Worker and rAF input/snapshot pump, native input handlers or test processed controls; unchanged roster',previewRejected,inspection:{passed:true,bounded,withoutGraphics:true,fixedFrame:inspected.fixedFrame},initialStep:first.fixedFrame,stepsWhileGraphicsRejected:paused.timing.fixedFrame-first.fixedFrame,inputSamples:paused.inputSamples,movement,graphicsSubmissionsDuringRejection:paused.submitted-submitted,visualPublicationsDuringRejection:paused.published-published-1,snapshotsDuringRejection:paused.samples-snapshots-1,transferredBytesDuringRejection:paused.snapshotBytes-snapshotBytes-pausedBytes,timingPolls:paused.polls,dropped:paused.timing.droppedSimulationTime,pausedStable:true,manualStep:true,resumed:true,submitted:live.submitted,localClockUnchanged:true,closed:true,aborted:true,sharedAssets:true,...(audioMetrics?{audio:{...audioMetrics,released:engine.audio.remoteMatrices===null}}:{}),...(options.interpolatePoses?{interpolatedRigs:live.interpolatedRigs,interpolatedSamples:live.interpolatedSamples,combinedSamples:live.combinedSamples}:{})};
    }finally{
        engine.canSubmitFrame=originalAdmission;engine.setFPS(originalFPS);await session?.close();
        if(!driveInput&&canvas)canvas.tabIndex=tabIndex;
    }
}

// Paused inspection and editing use authoritative state, not renderer mirrors.
export async function auditWorkerInspection(engine,document,assets){
    const {world}=engine,owners=world.actants.size,localFrame=engine.clock.fixedFrame,admission=engine.canSubmitFrame;
    let session;
    try{
        engine.canSubmitFrame=()=>false;
        session=await engine.openWorkerScene(document,{assets,remoteInput:true,interpolatePhysics:true});
        const id='worker-marker',before=await session.inspectActant(id),mirror=world.guids.get(id),samples=session.samples;
        if(!before.actant?.editable||!mirror||before.actant.enabled)throw Error('Missing editable worker marker');
        const patch={position:[7,2,3],rotation:[0,.5,0],scale:[2,1,1],enabled:true};
        const after=await session.editActant(id,patch);
        const t=after.actant.transform;
        if(!after.actant.enabled||!after.actant.active||after.fixedFrame!==before.fixedFrame||session.timing.fixedFrame!==before.fixedFrame||session.samples!==samples+1||session.submitted!==0||!mirror.active||t.position.some((v,i)=>v!==patch.position[i])||t.rotation.some((v,i)=>v!==patch.rotation[i])||t.scale.some((v,i)=>v!==patch.scale[i])||mirror.transform.updateSimulation().some((v,i)=>v!==after.actant.worldMatrix[i]))throw Error('Worker edit did not publish exact paused state');
        const invalid=[[id,{position:[8,2,3],scale:[1,NaN,1]}],[id,{position:Array(3)}],[id,{enabled:1}],[id,{guid:'replacement'}],['worker-npc',{position:[0,0,0]}],['worker-scene',{enabled:false}],['missing-guid',{enabled:true}]];
        let rejected=0;
        for(const [guid,change] of invalid){try{await session.editActant(guid,change);}catch(error){if(!/Invalid worker|paused, editable rigid leaf/.test(error.message))throw error;rejected++;}}
        if(rejected!==invalid.length||session.samples!==samples+1||JSON.stringify(await session.inspectActant(id))!==JSON.stringify(after))throw Error('Invalid edit altered authoritative state');
        await session.resume();let liveRejected=false;
        try{await session.editActant(id,{enabled:false});}catch(error){liveRejected=/Pause worker scene/.test(error.message);}
        await session.pause();if(!liveRejected||!(await session.inspectActant(id)).actant.enabled)throw Error('Live edit was allowed');
        await session.close();if(world.actants.size!==owners||engine.clock.fixedFrame!==localFrame)throw Error('Inspector ownership leak');
        return {passed:true,scope:'paused rigid leaf TRS/enable, authoritative edit and exact presentation under graphic rejection; unsafe targets read only',invalidRejected:rejected,liveRejected,exactMirror:true,unchangedClock:true,graphicSubmissions:0,released:true};
    }finally{engine.canSubmitFrame=admission;await session?.close();}
}

// Combined mode has distinct exact and sampled matrix blocks. Check controlled
// fractions against the fixed endpoints and the independent clip sampler,
// then restore exact state. The live session is audited separately.
export async function auditWorkerCombinedMotion(engine,document,assets,onSample=null){
    const before=engine.clock,world=engine.world,renderer=engine.renderer,owners=world.actants.size;
    let session,buffer,maxMotionError=0,maxCameraError=0,maxPoseError=0,maxMorphError=0,visualSamples=0,interpolatedRigs=0,exactPreserved=true;
    const publication={baseline:0,optimized:0,maxDelta:0,baselineMs:0,optimizedMs:0};
    const diff=(a,b)=>{if(a.length!==b.length||a.some(v=>!Number.isFinite(v)))throw Error('Combined sample layout');let error=0;for(let i=0;i<a.length;i++)error=Math.max(error,Math.abs(a[i]-b[i]));return error;};
    const midpoint=(a,b)=>a.map((v,i)=>(v+b[i])*.5);
    const sample={focused:true,character:{x:0,z:1,jump:false},camera:{x:0,y:0,z:0,dx:0,dy:0,wheel:0,buttons:0,locked:false,fast:false}};
    try{
        session=await engine.openScene(document,{assets,remoteInput:true,interpolatePhysics:true,interpolatePoses:true,morph:true});
        const {client,projection}=session,root=world.guids.get('worker-glb-a'),camera=world.guids.get('worker-camera');
        const active=[...world.query('render')].filter(c=>c.mesh.skinActor),template=assets.get('robot');
        if(active.length!==2||active.some(c=>c.mesh.skinActor.getComponent('animator')||!c.mesh.morphState?.external))throw Error('Combined pose ownership');
        const read=()=>({root:root.transform.updateSimulation().slice(12,15),camera:camera.transform.updateSimulation().slice(12,15),target:camera.getComponent('camera').target.slice(),morphs:active.map(c=>c.mesh.morphState.output.slice())});
        let previous=read();const initial=previous.root.slice();
        for(let i=1;i<=12;i++){
            await client.sendInput(sample);await session.step();const current=read();
            const exact=await client.snapshot(buffer);buffer=exact.buffer;
            const exactValues=new Float32Array(buffer).slice(0,buffer.byteLength/4-client.targets.length*17);
            const visual=await client.visualSnapshot(buffer,.5);buffer=visual.buffer;projection.apply(visual);
            if(i===1){
                const invalid=structuredClone(visual),values=new Float32Array(invalid.buffer);
                values[values.length-client.targets.length*17+1]=NaN;
                let rejected=false;try{projection.applyAndSample(invalid,.5);}catch(error){if(!/invalid combined interpolation matrix/.test(error.message))throw error;rejected=true;}
                if(!rejected||diff(read().root,current.root))throw Error('Invalid combined sample changed presentation');
                // The visual camera has a distinct target even though its
                // activation/owner/projection is bound to the exact sample.
                const badCamera=structuredClone(visual);badCamera.visualCamera.target[0]=NaN;
                rejected=false;try{projection.applyAndSample(badCamera,.5);}catch(error){if(!/invalid presentation camera/.test(error.message))throw error;rejected=true;}
                if(!rejected||diff(read().target,current.target)||diff(read().root,current.root))throw Error('Invalid combined camera changed presentation');
            }
            // Compare the two synchronous publication paths on the same
            // accepted state, without another transport or simulation step.
            const skinning=renderer.skinning,originalPublish=skinning.publishExternalPose,ownPublish=Object.hasOwn(skinning,'publishExternalPose');
            const measure=(mode,run)=>{
                const start=performance.now();
                skinning.publishExternalPose=function(...args){publication[mode]++;return originalPublish.apply(this,args);};
                try{return run();}finally{if(ownPublish)skinning.publishExternalPose=originalPublish;else delete skinning.publishExternalPose;publication[mode+'Ms']+=performance.now()-start;}
            };
            const baseline=measure('baseline',()=>{projection.apply(visual);return projection.sample(.5);});
            const baselineState=read(),baselinePoses=active.map(c=>skinning.poseFor(c.mesh).palette.slice());
            const intermediate=measure('optimized',()=>projection.applyAndSample(visual,.5));
            if(intermediate.interpolatedRigs!==2||baseline.interpolatedRigs!==intermediate.interpolatedRigs)throw Error('Combined motion did not interpolate at step '+i);
            const observed=read(),time=(i-.5)/client.fixedHz;
            publication.maxDelta=Math.max(publication.maxDelta,diff(observed.root,baselineState.root),diff(observed.camera,baselineState.camera),diff(observed.target,baselineState.target),...observed.morphs.map((w,j)=>diff(w,baselineState.morphs[j])),...active.map((c,j)=>diff(skinning.poseFor(c.mesh).palette,baselinePoses[j])));
            if(publication.maxDelta!==0)throw Error('Combined single publication parity');
            maxMotionError=Math.max(maxMotionError,diff(observed.root,midpoint(previous.root,current.root)));
            maxCameraError=Math.max(maxCameraError,diff(observed.camera,midpoint(previous.camera,current.camera)),diff(observed.target,midpoint(previous.target,current.target)));
            for(const [j,c] of active.entries()){
                const mesh=c.mesh,clip=document.entities[getGLBSourceIdentity(mesh.skinActor).rootGuid].model.clip;
                maxPoseError=Math.max(maxPoseError,diff(renderer.skinning.poseFor(mesh).palette,samplePose(mesh.skinAsset.skeleton,template.getAnimationClip(clip),time,{loop:false}).palette));
                maxMorphError=Math.max(maxMorphError,diff(observed.morphs[j],midpoint(previous.morphs[j],current.morphs[j])));
            }
            if(Math.max(maxMotionError,maxCameraError,maxPoseError,maxMorphError)>1e-5)throw Error('Combined movement/pose mismatch');
            visualSamples++;interpolatedRigs+=intermediate.interpolatedRigs;
            await onSample?.(active,time,camera,i);
            // A different fraction cannot reuse source-side matrices.
            projection.sample(1);const restored=read();
            if(diff(restored.root,current.root)||diff(restored.camera,current.camera)||diff(restored.target,current.target)||restored.morphs.some((w,j)=>diff(w,current.morphs[j])))throw Error('Combined exact state not restored');
            // No authored simulation is advanced by presentation requests.
            const check=await client.snapshot();
            exactPreserved&&=check.timing.fixedFrame===i&&diff(new Float32Array(check.buffer).subarray(0,exactValues.length),exactValues)===0&&diff(new Float32Array(visual.buffer).subarray(0,exactValues.length),exactValues)===0;
            if(!exactPreserved)throw Error('Combined sampling changed simulation');
            previous=current;
        }
        const movement=Math.hypot(...previous.root.map((v,i)=>v-initial[i]));
        if(movement<.3||engine.clock!==before)throw Error('Combined movement or Clock ownership');
        const bytes=buffer.byteLength;
        await client.step();await client.step();let cut=await client.visualSnapshot(buffer,.5);buffer=cut.buffer;
        const skippedSnap=projection.applyAndSample(cut,.5).interpolatedRigs===0;
        await client.pause();cut=await client.visualSnapshot(buffer,.5);
        const pauseSnap=projection.applyAndSample(cut,.5).interpolatedRigs===0;
        if(!skippedSnap||!pauseSnap||publication.baseline!==visualSamples*4||publication.optimized!==visualSamples*2)throw Error('Combined discontinuity or publication work mismatch');
        // A paused visual capture includes rigid transforms, skin and morph.
        // Compare a full diagnostic capture against the reconstructed delta.
        const raw=await client.visualSnapshot(undefined,.5);
        const key=await client.exchange(undefined,{delta:true,visual:true,alpha:.5});
        const compressed=await client.exchange(key.buffer,{delta:true,visual:true,alpha:.5});
        const expected=new Uint32Array(raw.buffer),actual=new Uint32Array(compressed.buffer);
        if(compressed.snapshotEncoding!=='delta'||expected.length!==actual.length||expected.some((word,i)=>word!==actual[i]))throw Error('Animated visual delta bit parity');
        const deltaTransport={passed:true,logicalBytes:raw.buffer.byteLength,wireBytes:compressed.wireBytes,maxBitDifferences:0};
        await session.close();if(world.actants.size!==owners)throw Error('Combined resources not released');
        return {passed:true,scope:'authored moving GLB, camera and morph; unchanged roster; controlled producer phase and consumer joint interpolation',steps:12,visualSamples,interpolatedRigs,movement,maxMotionError,maxCameraError,maxPoseError,maxMorphError,exactPreserved,skippedSnap,pauseSnap,invalidRejected:true,invalidVisualCameraRejected:true,deltaTransport,publication:{...publication,scope:'skin publications, same snapshot, fixed baseline-first order; timings diagnostic, not GPU time'},snapshotBytes:bytes,localClockUnchanged:true};
    }finally{await session?.close();}
}

// Controlled authored commands travel on polls, not graphical snapshots.
// The native mixer remains locked: this checks state/lifecycle, not audible sound.
export async function auditWorkerAudioCommands(engine,document,assets,moduleURL){
    const audio=engine.audio,originalLoader=audio.clipLoader,admission=engine.canSubmitFrame;
    if(audio.context||audio.active.size||audio.needsUpdate)throw Error('Audio command audit requires a fresh, locked audio owner');
    let session;const samples=[],localFrame=engine.clock.fixedFrame;
    try{
        audio.clipLoader=()=>{throw Error('Locked audio must not decode');};
        engine.canSubmitFrame=()=>false;
        session=await engine.openWorkerScene(document,{assets,moduleURL,remoteInput:true,remoteAudio:true,interpolatePhysics:true});
        const actor=engine.world.guids.get('worker-npc');
        const check=(step,sequence,pending,active)=>{
            if(session.timing.fixedFrame!==step||session.audioSequence!==sequence||audio.pendingClips.has(actor)!==pending||actor.active!==active||audio.context||audio.clipLoad)throw Error('Audio command lifecycle mismatch at '+step);
            samples.push({step,sequence,pending,active});
        };
        const pollStep=async()=>{await session.client.step();await session.capture(false);};
        await pollStep();check(1,1,true,true);
        const poll=await session.client.exchange(undefined,{capture:false});
        if(poll.audioCommands!==undefined||poll.buffer!==undefined)throw Error('Audio command replay or graphic payload on poll');
        if(audio.pendingBusVolumes.get('sfx')!==.35)throw Error('Audio bus command missing');
        await pollStep();check(2,2,false,true);
        await pollStep();check(3,3,true,true);
        await pollStep();check(4,3,false,false);
        await session.step();check(5,4,true,true);
        if(session.submitted!==0||session.polls!==4||session.samples!==2||audio.active.size||engine.clock.fixedFrame!==localFrame)throw Error('Audio command admission mismatch');
        await session.close();
        if(audio.pendingClips.size||audio.pendingBusVolumes.size||audio.remoteMatrices!==null)throw Error('Audio command owner not released');
        return {passed:true,scope:'actual Worker authored script; locked Web Audio owner; manual step and replay-free poll; no decode or audible output',samples,commandBatches:4,pollsWithoutGraphics:4,graphicSubmissions:0,replay:false,busVolume:.35,released:true};
    }finally{await session?.close();audio.clipLoader=originalLoader;engine.canSubmitFrame=admission;}
}

// Exercise the actual remote mixer owner without unlocking Web Audio or
// capturing a graphical snapshot. Component replacement is a voice cut even
// when the clip GUID and Actant GUID are unchanged.
export async function auditWorkerDynamicAudio(engine,document,assets,moduleURL){
    const {audio,world}=engine,loader=audio.clipLoader,admission=engine.canSubmitFrame,owners=world.actants.size,localFrame=engine.clock.fixedFrame;
    if(audio.context||audio.needsUpdate)throw Error('Dynamic audio audit requires locked audio');
    let session,mirror;const samples=[];
    try{
        audio.clipLoader=()=>{throw Error('Locked audio must not decode');};engine.canSubmitFrame=()=>false;
        session=await engine.openWorkerScene(document,{assets,moduleURL,remoteInput:true,remoteAudio:true});
        if(!session.projection.audioMatrices||session.projection.audioMatrices.size)throw Error('Expected empty remote audio owner');
        const expected=[[true,true,'worker-marker',1],[true,false,'worker-camera',1],[true,true,'worker-camera',2],[false,false,'worker-marker',2],[true,true,'worker-marker',3],[false,false,null,3],[false,false,null,4]];
        for(let i=0;i<expected.length;i++){
            await session.client.step();await session.capture(false);
            const actor=world.guids.get('worker-audio-spawn'),source=!!actor?.getComponent('audioSource'),pending=audio.pendingClips.has(actor);
            const listener=[...audio.remoteMatrices.keys()].find(a=>a.active&&a.getComponent('audioListener')?.enabled)?.guid??null;
            const [expectedSource,expectedPending,expectedListener,sequence]=expected[i];
            if(source!==expectedSource||pending!==expectedPending||listener!==expectedListener||session.audioSequence!==sequence||session.timing.fixedFrame!==i+1)throw Error('Dynamic audio lifecycle mismatch at '+(i+1));
            if(i===0)mirror=actor;
            if(i<5&&(actor!==mirror||source&&audio.remoteMatrices.get(actor)[14]!==4)||i>=5&&(!mirror.destroyed||actor))throw Error('Dynamic audio identity or spatial mismatch');
            samples.push({step:i+1,source,pending,listener,sequence});
        }
        if(session.submitted||session.published!==1||session.polls!==7||audio.remoteMatrices.size||audio.pendingClips.size||audio.pendingBusVolumes.get('sfx')!==.6||engine.clock.fixedFrame!==localFrame)throw Error('Dynamic audio admission mismatch');
        await session.close();
        if(world.actants.size!==owners||audio.remoteMatrices!==null||audio.needsUpdate)throw Error('Dynamic audio owner leaked');
        return {passed:true,scope:'actual Worker dynamic audioSource/audioListener, locked audio, no decode or audible output',samples,pollsWithoutGraphics:7,graphicSubmissions:0,replacementCancelled:true,identityPreserved:true,released:true,localClockUnchanged:true};
    }finally{await session?.close();audio.clipLoader=loader;engine.canSubmitFrame=admission;}
}

export async function auditWorkerDynamicView(engine,document,assets,moduleURL){
    const {renderer,world}=engine,resources=renderer.resources,admission=engine.canSubmitFrame,owners=world.actants.size,localFrame=engine.clock.fixedFrame;
    const refWorld=new World(),clock=new Clock({fps:0}),ref={world:refWorld,root:refWorld.root,clock,renderer,physics:new Physics(refWorld),animation:new AnimationSystem(refWorld),camera:null,fixedSystems:new Set(),get time(){return clock.current;}};
    ref.scripts=new ScriptSystem(ref);ref.scenes=new SceneManager(ref);registerSimulationScripts(ref.scripts);
    let session,firstCamera,firstLight,maxError=0,compared=0;const samples=[];
    try{
        ref.scenes.load(document,{assets,prepareScripts:true,validateGameplay:true,requireCamera:true});
        engine.canSubmitFrame=()=>true;
        session=await engine.openWorkerScene(document,{assets,moduleURL,remoteInput:true});
        for(let i=1;i<=6;i++){
            clock.tick(performance.now(),(dt,t)=>stepSimulation(ref,dt,t),()=>{},{manualFrame:true});
            await session.client.step();
            if(i===2||i===3||i===5){engine.canSubmitFrame=()=>false;const count=session.submitted;await session.capture(false);if(session.submitted!==count)throw Error('Dynamic view poll submitted graphics');}
            engine.canSubmitFrame=()=>true;await session.capture(false,true);
            const light=world.guids.get('worker-live-light'),camera=world.guids.get('worker-live-camera');
            if(i===1){firstCamera=camera;firstLight=light;}
            if(i<5&&(camera!==firstCamera||light!==firstLight)||i>=5&&(camera||light||!firstCamera.destroyed||!firstLight.destroyed))throw Error('Dynamic view identity mismatch');
            const expected=[...refWorld.query('light')],actual=[...world.query('light')];
            if(expected.length!==actual.length||expected.some((c,j)=>c.actant.guid!==actual[j].actant.guid||c.intensity!==actual[j].intensity||c.castShadows!==actual[j].castShadows))throw Error('Dynamic light state/order mismatch');
            const view=session.camera,c=view?.getComponent('camera'),refCamera=ref.camera,rc=refCamera.getComponent('camera');
            if(view?.guid!==refCamera.guid||c.near!==(rc.near??.1)||c.far!==(rc.far??1000)||c.fov!==(rc.fov??60))throw Error('Dynamic camera state mismatch');
            for(const a of [...expected.map(c=>c.actant),refCamera]){
                const m=a.transform.updateSimulation(),n=world.guids.get(a.guid).transform.updateSimulation();
                for(let j=0;j<16;j++)maxError=Math.max(maxError,Math.abs(m[j]-n[j]));compared++;
            }
            if(!Number.isFinite(maxError)||maxError>1e-6)throw Error('Dynamic view matrix mismatch '+maxError);
            samples.push({step:i,lights:actual.map(c=>c.actant.guid),camera:view.guid,revision:session.topologyRevisions});
        }
        if(session.polls!==3||session.submitted!==7||session.topologyRevisions!==5||engine.clock.fixedFrame!==localFrame)throw Error('Dynamic view lifecycle mismatch');
        await session.close();await resources.waitForRetirements();if(world.actants.size!==owners||resources.retiringBytes)throw Error('Dynamic view owner leak');
        return {passed:true,scope:'actual Worker dynamic light/camera/controller, main parity and registration order',samples,compared,maxError,pollsWithoutGraphics:3,graphicSubmissions:7,released:true,localClockUnchanged:true};
    }finally{engine.canSubmitFrame=admission;try{await session?.close();}finally{ref.scenes.dispose();ref.scripts.dispose();}}
}

// Observe retirement synchronously, before the real queue fence can resolve.
// The delayed-fence regression separately proves lifetime under a held queue.
export async function auditWorkerTopology(engine,document,assets,moduleURL){
    const {renderer,world,audio}=engine,resources=renderer.resources,admission=engine.canSubmitFrame,loader=audio.clipLoader,defer=resources.deferReleases;
    if(audio.context||audio.active.size||audio.needsUpdate)throw Error('Topology audit requires locked audio');
    const owners=world.actants.size,localFrame=engine.clock.fixedFrame,meshes=renderer.meshes.size,materials=renderer.materials.size;
    let session,retiringBytes=0,retained=false,oldBuffers=[];
    try{
        audio.clipLoader=()=>{throw Error('Locked audio must not decode');};
        engine.canSubmitFrame=()=>true;
        session=await engine.openWorkerScene(document,{assets,moduleURL,remoteAudio:true,interpolatePhysics:true});
        const actor=world.guids.get('worker-retired-probe');
        const batch=[...renderer.batches.values()].find(b=>b.items.some(c=>c.actant===actor));
        if(!batch||batch.items.length!==1||session.submitted!==1)throw Error('Missing retirement batch');
        oldBuffers=[batch.instances,batch.visible,batch.args];
        resources.deferReleases=function(work,onError){const result=defer.call(this,work,onError);retiringBytes=this.retiringBytes;retained=oldBuffers.every(b=>this.live.get(b)?.retiring);return result;};
        engine.canSubmitFrame=()=>false;
        const poll=async()=>{await session.client.step();await session.capture(false);};
        await poll();const inspected=await session.inspectActant('worker-dynamic-first');if(inspected.fixedFrame!==1||inspected.actant?.guid!=='worker-dynamic-first'||!inspected.actant.components.some(c=>c.type==='collider'))throw Error('Missing authoritative inspection');
        if(session.topologyRevisions!==1||!audio.pendingClips.has(actor)||!session.client.targets.some(t=>t.guid==='worker-dynamic-first'))throw Error('Dynamic creation missing');
        await poll();const retired=await session.inspectActant(actor.guid);if(retired.fixedFrame!==2||retired.actant!==null)throw Error('Stale destroyed inspection');
        if(session.topologyRevisions!==2||!actor.destroyed||audio.pendingClips.has(actor)||world.guids.has(actor.guid)||[...renderer.batches.values()].some(b=>b.items.some(c=>c.actant===actor))||!retained||!retiringBytes)throw Error('Unsafe GPU retirement or stale audio');
        resources.deferReleases=defer;
        await poll();if(session.topologyRevisions!==3||session.client.targets.some(t=>t.guid==='worker-dynamic-first')||!session.client.targets.some(t=>t.guid==='worker-dynamic-second'))throw Error('Dynamic identity replacement mismatch');
        await resources.waitForRetirements();if(oldBuffers.some(b=>resources.live.has(b)))throw Error('GPU retirement not completed');
        await session.step();
        if(session.timing.fixedFrame!==4||session.samples!==2||session.polls!==3||session.submitted!==1||session.retiredMirrors!==1||!world.guids.get('worker-marker').active||renderer.meshes.size!==meshes||renderer.materials.size!==materials||engine.clock.fixedFrame!==localFrame||session.timing.droppedSimulationTime!==0)throw Error('Topology lifecycle mismatch');
        const snapshotBytes=session.buffer.byteLength;
        await session.close();if(world.actants.size!==owners||audio.remoteMatrices!==null||resources.retiringBytes!==0)throw Error('Topology owner leak');
        return {passed:true,scope:'actual Worker rigid authored scene; logical creation/destruction and components; real renderer queue retirement; locked audio, no new visual assets',steps:4,topologyRevision:3,inspection:{created:true,destroyedAbsent:true,withoutGraphics:true},retiredMirrors:1,pollsWithoutGraphics:3,submissionsDuringRejection:0,retainedUntilFence:retained,retiringBytes,retiredBuffers:oldBuffers.length,snapshotBytes,sharedAssets:true,localClockUnchanged:true,released:true};
    }finally{resources.deferReleases=defer;engine.canSubmitFrame=admission;audio.clipLoader=loader;await session?.close();}
}


// Compare the same authored script with real asset handles on main and logical
// handles in the Worker. Presentation uses the production renderer and session.
export async function auditWorkerVisualTopology(engine,document,assets,moduleURL){
    const {renderer,world}=engine,resources=renderer.resources,admission=engine.canSubmitFrame,defer=resources.deferReleases;
    const owners=world.actants.size,localFrame=engine.clock.fixedFrame,meshes=renderer.meshes.size,materials=renderer.materials.size;
    const refWorld=new World(),clock=new Clock({fps:0}),ref={world:refWorld,root:refWorld.root,clock,renderer,physics:new Physics(refWorld),animation:new AnimationSystem(refWorld),camera:null,fixedSystems:new Set(),get time(){return clock.current;}};
    ref.scripts=new ScriptSystem(ref);ref.scenes=new SceneManager(ref);registerSimulationScripts(ref.scripts);
    let session,firstMirror,oldBuffers=[],retained=false,retiringBytes=0,maxError=0,layoutBytes=0,compared=0;
    const batchesFor=a=>[...renderer.batches.values()].filter(b=>b.items.some(c=>c.actant===a));
    try{
        ref.scenes.load(document,{assets,prepareScripts:true,validateGameplay:true,requireCamera:true});
        ref.animation.update(0,ref.camera,{simulationHz:1/clock.step,deferRenderPoses:true});updateCameraController(ref.camera,null,0,ref.physics);
        engine.canSubmitFrame=()=>true;
        session=await engine.openWorkerScene(document,{assets,moduleURL,interpolatePhysics:true});
        const initial=batchesFor(world.guids.get('worker-tip'))[0];
        if(!initial||initial.capacity>=initial.items.length+3)throw Error('Visual topology fixture does not force batch growth');
        oldBuffers=[initial.instances,initial.visible,initial.args];
        const baseCapacity=initial.capacity,baseCount=initial.items.length;
        let grownCapacity=0;
        for(let i=1;i<=5;i++){
            clock.tick(performance.now(),(dt,t)=>stepSimulation(ref,dt,t),()=>{},{manualFrame:true});
            const before=session.report();engine.canSubmitFrame=()=>false;
            await session.client.step();await session.capture(false);
            if(session.samples!==before.samples||session.submitted!==before.submitted||session.topologyRevisions!==Math.min(i,4))throw Error('Visual topology poll mismatch');
            if(i<=4)layoutBytes+=JSON.stringify(session.client.targets).length;
            const first=world.guids.get('worker-visual-1');
            if(i===1){
                firstMirror=first;
                if(!first||first.active||batchesFor(first).length||oldBuffers.some(b=>!resources.live.has(b)))throw Error('New mirror published before image');
                resources.deferReleases=function(work,onError){
                    const result=defer.call(this,work,onError);
                    retained=oldBuffers.every(b=>this.live.get(b)?.retiring);retiringBytes=this.retiringBytes;return result;
                };
            }
            if(i===2&&(!first||first!==firstMirror||first.getComponent('render')||batchesFor(first).length))throw Error('Render component removal did not preserve identity');
            if(i===3&&(first!==firstMirror||!first.getComponent('render')||world.guids.has('worker-visual-2')||world.guids.has('worker-visual-3')))throw Error('Reattached render or destruction mismatch');
            if(i>=4&&(!firstMirror.destroyed||first||world.guids.get('worker-npc')?.getComponent('render')))throw Error('Final visual topology mismatch');
            engine.canSubmitFrame=()=>true;await session.capture(false,true);
            resources.deferReleases=defer;
            if(i===1){
                const grown=batchesFor(first)[0];grownCapacity=grown?.capacity??0;
                if(!retained||!retiringBytes||grownCapacity<=baseCapacity||grown.items.length!==baseCount+3)throw Error('Unsafe batch growth retirement');
            }
            for(const source of refWorld.actants.values()){
                if(source===refWorld.root)continue;
                const c=source.getComponent('render'),mirror=world.guids.get(source.guid),actual=mirror?.getComponent('render');
                if(!!c!==!!actual)throw Error('Render component parity mismatch');
                if(!c)continue;
                if(actual.mesh!==c.mesh||actual.material!==c.material||actual.castShadows!==c.castShadows||actual.enabled!==c.enabled||actual.color?.some((v,j)=>v!==c.color?.[j])||mirror.active!==source.active)throw Error('Render asset/state parity mismatch');
                if(source.active){
                    const a=source.transform.updateSimulation(),b=mirror.transform.updateSimulation();
                    for(let k=0;k<16;k++)maxError=Math.max(maxError,Math.abs(a[k]-b[k]));
                    if(!Number.isFinite(maxError)||maxError>1e-6||batchesFor(mirror).length!==1)throw Error('Visual topology transform or batch mismatch');
                }
                compared++;
            }
        }
        await resources.waitForRetirements();
        if(oldBuffers.some(b=>resources.live.has(b))||session.retiredMirrors!==3||session.polls!==5||session.submitted!==6||renderer.meshes.size!==meshes||renderer.materials.size!==materials||engine.clock.fixedFrame!==localFrame||session.timing.droppedSimulationTime!==0)throw Error('Visual topology lifetime mismatch');
        const snapshotBytes=session.buffer.byteLength;
        await session.close();if(world.actants.size!==owners||resources.retiringBytes!==0)throw Error('Visual topology leak');
        return {passed:true,scope:'authored rigid resident render handles; same script main vs Worker; production renderer batch growth and deferred retirement',steps:5,topologyRevisions:4,pollsWithoutGraphics:5,compared,baseCapacity,grownCapacity,retainedUntilFence:retained,retiringBytes,retiredMirrors:3,maxError,layoutJSONEquivalentBytes:layoutBytes,snapshotBytes,sharedAssets:true,localClockUnchanged:true,released:true};
    }finally{resources.deferReleases=defer;engine.canSubmitFrame=admission;try{await session?.close();}finally{ref.scenes.dispose();ref.scripts.dispose();}}
}

// Independent prefab instances have different GUIDs in each simulation. Compare
// the authored names and transforms, while checking uniqueness within each run.
export async function auditWorkerPrefabTopology(engine,document,assets,moduleURL,{catalog=false,nativeFrames=null,onNativeSample=null}={}){
    const {renderer,world}=engine,resources=renderer.resources,admission=engine.canSubmitFrame,defer=resources.deferReleases;
    const owners=world.actants.size,localFrame=engine.clock.fixedFrame,meshes=renderer.meshes.size,materials=renderer.materials.size;
    const refWorld=new World(),clock=new Clock({fps:0}),ref={world:refWorld,root:refWorld.root,clock,renderer,physics:new Physics(refWorld),animation:new AnimationSystem(refWorld),camera:null,fixedSystems:new Set(),get time(){return clock.current;}};
    ref.scripts=new ScriptSystem(ref);ref.scenes=new SceneManager(ref);registerSimulationScripts(ref.scripts);
    const issued=new Set(),live=new Set();let session,compared=0,maxError=0,oldBuffers=[],retained=false,retiringBytes=0,layoutBytes=0,catalogMaterial=null,catalogOpenMs=0,nativeCompared=0,maxNativeMatrixError=0,maxNativePoseError=0,maxNativeMorphError=0,cutSnaps=0,interpolatedSamples=0,rejectedNativeLayouts=0,sessionMeshes=0,sessionMaterials=0,nativeOwners=null,nativeRoster=null;
    const batchFor=a=>[...renderer.batches.values()].find(b=>b.items.some(c=>c.actant===a));
    try{
        const prefabs=catalog?makeRuntimePrefabCatalog():[];
        if(catalog){
            catalogMaterial=renderer.createMaterial({color:[.1,.9,.2,1]});
            assets=new Map([...assets,['catalog-material',catalogMaterial]]);
            ref.scenes.setPrefabCatalog(prefabs,assets);
        }
        // Rigid reference still uses the conventional scene codec and scripts.
        // Native deformation reference comes from the same previously sampled
        // native scene (only the outer identity group is added to this scene).
        let refDocument=document;
        if(nativeFrames){
            refDocument=structuredClone(document);
            const group=refDocument.entities['worker-glb-scene'];
            for(const id of [group.resource_id,...group.children])delete refDocument.entities[id];
            refDocument.entities[refDocument.root].children=refDocument.entities[refDocument.root].children.filter(id=>id!==group.resource_id);
        }
        ref.scenes.load(refDocument,{assets,prepareScripts:true,validateGameplay:true,requireCamera:true});
        engine.canSubmitFrame=()=>true;
        const start=performance.now();
        session=await engine.openWorkerScene(document,{assets,moduleURL,interpolatePhysics:true,prefabs,...(nativeFrames?{interpolatePoses:true,morph:true}:{})});
        catalogOpenMs=performance.now()-start;
        sessionMeshes=renderer.meshes.size;sessionMaterials=renderer.materials.size;
        if(nativeFrames){
            nativeRoster=new Map(session.client.targets.filter(t=>t.source).map(t=>[t.guid,t.source.rootGuid+'/'+t.source.key]));
            nativeOwners=new Map([...world.actants.values()].filter(a=>nativeFrames[0].has(authoredIdentity(a))&&getGLBSourceIdentity(a)).map(a=>[authoredIdentity(a),a]));
            if(nativeRoster.size!==36||nativeOwners.size!==9||session.client.poses.length!==3||session.client.morphs.length!==3)throw Error('Mixed initial native roster mismatch');
        }
        const compare=(a,b)=>{if(!a||!b||a.length!==b.length||a.some(v=>!Number.isFinite(v)))throw Error('Invalid mixed native state');return a.reduce((max,v,i)=>Math.max(max,Math.abs(v-b[i])),0);};
        for(let i=1;i<=6;i++){
            clock.tick(performance.now(),(dt,t)=>stepSimulation(ref,dt,t),()=>{},{manualFrame:true});
            const before=session.report();engine.canSubmitFrame=()=>false;
            if(i===5){
                const batch=batchFor([...world.actants.values()].find(a=>a.name==='Prefab A'));
                if(!batch)throw Error('Missing prefab retirement batch');
                oldBuffers=[batch.instances,batch.visible,batch.args];
                resources.deferReleases=function(work,onError){const result=defer.call(this,work,onError);retained=oldBuffers.every(b=>this.live.get(b)?.retiring);retiringBytes=this.retiringBytes;return result;};
            }
            await session.client.step();await session.capture(false);resources.deferReleases=defer;
            if(session.samples!==before.samples||session.submitted!==before.submitted||session.timing.fixedFrame!==i)throw Error('Prefab poll transferred graphics');
            if(session.topologyRevisions!==before.topologyRevision)layoutBytes+=JSON.stringify(session.client.targets).length;
            const targets=session.client.targets.filter(t=>t.name.startsWith('Prefab ')),next=new Set(targets.map(t=>t.guid));
            if(next.size!==targets.length||targets.length!==(i<=4?4:0))throw Error('Prefab roster mismatch');
            for(const guid of next){if(!live.has(guid)&&issued.has(guid))throw Error('Prefab GUID reused');issued.add(guid);}
            live.clear();for(const guid of next)live.add(guid);
            if(i===3&&issued.size!==6)throw Error('Recreated prefab did not receive fresh identities');
            if(i===5&&(!retained||!retiringBytes))throw Error('Prefab GPU resources retired prematurely');
            engine.canSubmitFrame=()=>true;await session.capture(false,true);
            if(nativeFrames){
                const {client,projection}=session,reference=nativeFrames[i];
                if(client.targets.filter(t=>t.source).length!==nativeRoster.size||client.targets.some(t=>t.source&&nativeRoster.get(t.guid)!==t.source.rootGuid+'/'+t.source.key))throw Error('Mixed native identities changed');
                if(i===1){
                    const layout={topologyRevision:session.topologyRevisions+1,targets:client.targets,poses:client.poses,morphs:client.morphs};
                    for(const invalid of [
                        {...layout,targets:layout.targets.filter(t=>t.guid!==client.poses[0].guid)},
                        {...layout,poses:layout.poses.map((p,j)=>j?p:{...p,offset:p.offset+1})},
                        {...layout,morphs:layout.morphs.map((m,j)=>j?m:{...m,offset:m.offset+1})}
                    ]){
                        let rejected=false;try{projection.reconcileTopology(invalid);}catch(error){if(!/native worker topology removed|invalid worker topology pose layout|invalid worker topology morph layout/.test(error.message))throw error;rejected=true;}
                        if(!rejected)throw Error('Invalid mixed layout accepted');rejectedNativeLayouts++;
                    }
                }
                for(const [key,a] of nativeOwners){
                    const expected=reference.get(key);
                    if(a.destroyed||authoredIdentity(a)!==key||a.active!==expected?.active)throw Error('Mixed native identity or activation mismatch');
                    if(a.active){
                        maxNativeMatrixError=Math.max(maxNativeMatrixError,compare(a.transform.updateSimulation(),expected.matrix));
                        const mesh=a.getComponent('render')?.mesh;
                        if(mesh?.skinActor){
                            const rig=mesh.skinActor;
                            if(rig.getComponent('animator')||!mesh.morphState?.external)throw Error('Mixed local animator active');
                            maxNativePoseError=Math.max(maxNativePoseError,compare(renderer.skinning.poseFor(mesh).palette,reference.get(authoredIdentity(rig)).palette));
                            maxNativeMorphError=Math.max(maxNativeMorphError,compare(mesh.morphState.output,expected.weights));
                            nativeCompared++;
                        }
                    }
                }
                if(Math.max(maxNativeMatrixError,maxNativePoseError,maxNativeMorphError)>1e-5)throw Error('Mixed native exact state parity');
                await onNativeSample?.(session.camera,i,reference);
                const visual=await client.visualSnapshot(undefined,.5);
                projection.apply(visual);
                const sample=projection.sample(.5);
                if(session.topologyRevisions!==before.topologyRevision){
                    if(sample.interpolatedRigs!==0)throw Error('Mixed topology cut blended stale poses');cutSnaps++;
                }else if(sample.interpolatedRigs)interpolatedSamples++;
                projection.sample(1);
            }
            const refs=[...refWorld.actants.values()].filter(a=>a.name.startsWith('Prefab '));
            if(refs.length!==targets.length)throw Error('Prefab main/Worker count mismatch');
            for(const source of refs){
                const target=targets.find(t=>t.name===source.name),mirror=world.guids.get(target?.guid),c=source.getComponent('render'),actual=mirror?.getComponent('render');
                if(!actual||actual.mesh!==c.mesh||actual.material!==c.material||mirror.active!==source.active)throw Error('Prefab render parity mismatch');
                if(source.active){
                    const a=source.transform.updateSimulation(),b=mirror.transform.updateSimulation();
                    for(let k=0;k<16;k++)maxError=Math.max(maxError,Math.abs(a[k]-b[k]));
                    if(!batchFor(mirror)||!Number.isFinite(maxError)||maxError>1e-6)throw Error('Prefab transform/batch parity mismatch');
                    if(i===2&&source.name==='Prefab A'&&a[12]<=2)throw Error('Prefab script did not update');
                }
                compared++;
            }
        }
        await resources.waitForRetirements();
        if(issued.size!==6||session.retiredMirrors!==6||session.polls!==6||oldBuffers.some(b=>resources.live.has(b))||renderer.meshes.size!==sessionMeshes||renderer.materials.size!==sessionMaterials||engine.clock.fixedFrame!==localFrame||session.timing.droppedSimulationTime!==0||!refWorld.guids.get('worker-marker').active)throw Error('Prefab lifecycle mismatch');
        if(nativeFrames&&(!cutSnaps||!nativeCompared))throw Error('Mixed topology test did not cover layout cuts');
        await session.close();if(world.actants.size!==owners||resources.retiringBytes!==0||renderer.meshes.size!==meshes||renderer.materials.size!==materials+Number(catalog))throw Error('Prefab resource leak');
        return {passed:true,scope:nativeFrames?'rigid catalog and fixed native GLB rigs; exact matrices, palettes and morphs across layout changes; renderer queue retirement':catalog?'registered rigid prefab GUIDs and exclusive resident catalog material; same scripts main/Worker; renderer queue retirement':'same v1 resident rigid prefab document and authored scripts in main and Worker; independent runtime GUIDs; renderer queue retirement',...(catalog?{catalogPrefabs:prefabs.length,catalogJSONEquivalentBytes:JSON.stringify(prefabs).length}:{}),...(nativeFrames?{nativeCompared,maxNativeMatrixError,maxNativePoseError,maxNativeMorphError,cutSnaps,interpolatedSamples,rejectedNativeLayouts,nativeTargets:nativeRoster.size,nativeMirrors:nativeOwners.size}:{}),sessionOpenMs:catalogOpenMs,steps:6,instancesCreated:3,issuedGuids:issued.size,retiredMirrors:6,pollsWithoutGraphics:6,compared,maxError,retainedUntilFence:retained,retiringBytes,layoutJSONEquivalentBytes:layoutBytes,sharedAssets:true,localClockUnchanged:true,released:true};
    }finally{resources.deferReleases=defer;engine.canSubmitFrame=admission;try{await session?.close();}finally{try{ref.scenes.dispose();ref.scripts.dispose();}finally{if(catalogMaterial)releaseGLBResources(renderer,[],[catalogMaterial],[]);}}}
}

// Retire complete native source groups while presentation is rejected. Compare
// surviving native actors against the independent exact native scene oracle.
export async function auditWorkerNativeRetirement(engine,document,assets,moduleURL,referenceFrames){
    const {renderer,world}=engine,resources=renderer.resources,admission=engine.canSubmitFrame,defer=resources.deferReleases;
    const skin=renderer.skinning,ownerCount=world.actants.size,meshCount=renderer.meshes.size,skinCount=skin.meshes.size,assetCount=skin.assets.size,frame=engine.clock.fixedFrame;
    const ids=['worker-glb-a','worker-glb-disabled','worker-glb-b'];
    let session,retiredBuffers=0,sharedBuffersRetained=0,retiringBytes=0,compared=0,maxError=0;
    const roster=[],snapshotBytes=[];
    const error=(a,b)=>{if(!a||!b||a.length!==b.length||a.some(v=>!Number.isFinite(v)))throw Error('Invalid surviving native state');return a.reduce((max,v,i)=>Math.max(max,Math.abs(v-b[i])),0);};
    try{
        engine.canSubmitFrame=()=>true;
        session=await engine.openWorkerScene(document,{assets,moduleURL,interpolatePhysics:true,interpolatePoses:true,morph:true});
        const {client,projection}=session,initial=client.targets.filter(t=>t.source),oldGuids=new Set(initial.map(t=>t.guid));
        if(initial.length!==36||client.poses.length!==3||client.morphs.length!==3)throw Error('Native retirement initial layout mismatch');
        const nativeMirrors=[...world.actants.values()].filter(a=>initial.some(t=>t.source.rootGuid+'/'+t.source.key===authoredIdentity(a)));
        for(let step=1;step<=6;step++){
            const rootGuid=step%2?ids[(step-1)/2]:null,before=session.report(),oldSkin=[...skin.meshes].filter(m=>getGLBSourceIdentity(m.skinActor)?.rootGuid===rootGuid);
            const outputs=new Set(oldSkin.flatMap(m=>{const out=skin.resolveMesh(m);return out?[out.vertex,out.palette,out.morphWeights].filter(Boolean):[];}));
            const retired=new Set();
            resources.deferReleases=function(work,onError){const result=defer.call(this,work,onError);for(const b of outputs)if(this.live.get(b)?.retiring)retired.add(b);retiringBytes=Math.max(retiringBytes,this.retiringBytes);return result;};
            engine.canSubmitFrame=()=>false;
            await client.step();await session.capture(false);resources.deferReleases=defer;
            if(session.samples!==before.samples||session.submitted!==before.submitted||session.timing.fixedFrame!==step)throw Error('Native retirement poll transferred graphics');
            if(rootGuid&&(client.targets.some(t=>t.source?.rootGuid===rootGuid)||oldSkin.some(m=>skin.meshes.has(m))))throw Error('Native retirement retained active owner');
            // Exact shared slots survive the destruction of any single owner.
            const survivingOutputs=new Set([...skin.meshes].flatMap(m=>{const out=skin.resolveMesh(m);return out?[out.vertex,out.palette,out.morphWeights].filter(Boolean):[];}));
            for(const b of outputs){
                if(survivingOutputs.has(b)){if(retired.has(b)||!resources.live.has(b)||resources.live.get(b).retiring)throw Error('Shared native output retired with live owner');sharedBuffersRetained++;}
                else if(!retired.has(b))throw Error('Native output retired before GPU fence');
            }
            retiredBuffers+=retired.size;
            await resources.waitForRetirements();
            if([...retired].some(b=>resources.live.has(b)))throw Error('Native output retirement leak');
            const rigs=3-Math.ceil(step/2);
            if(client.poses.length!==rigs||client.morphs.length!==rigs||client.targets.filter(t=>t.source).length!==rigs*12||client.targets.some(t=>t.source&&!oldGuids.has(t.guid)))throw Error('Native retirement layout mismatch');
            engine.canSubmitFrame=()=>true;await session.capture(false,true);
            const reference=referenceFrames[step];
            for(const a of nativeMirrors){
                if(a.destroyed)continue;
                const expected=reference.get(authoredIdentity(a));
                if(!expected||a.active!==expected.active)throw Error('Native survivor activation mismatch');
                if(!a.active)continue;
                maxError=Math.max(maxError,error(a.transform.updateSimulation(),expected.matrix));
                const mesh=a.getComponent('render')?.mesh;
                if(mesh?.skinActor){maxError=Math.max(maxError,error(skin.poseFor(mesh).palette,reference.get(authoredIdentity(mesh.skinActor)).palette),error(mesh.morphState.output,expected.weights));compared++;}
            }
            if(maxError>1e-5)throw Error('Native survivor parity');
            const visual=await client.visualSnapshot(undefined,.5);projection.apply(visual);projection.sample(.5);projection.sample(1);
            roster.push(rigs);snapshotBytes.push(visual.buffer.byteLength);
        }
        if(!compared||!retiredBuffers||!retiringBytes||session.timing.droppedSimulationTime!==0||engine.clock.fixedFrame!==frame||skin.meshes.size!==skinCount||skin.assets.size!==assetCount||nativeMirrors.some(a=>!a.destroyed))throw Error('Native retirement lifecycle mismatch');
        await session.close();
        if(world.actants.size!==ownerCount||renderer.meshes.size!==meshCount||resources.retiringBytes)throw Error('Native retirement resource leak');
        return {passed:true,scope:'whole resident GLB roots, surviving exact pose/morph/matrices, native GPU output retirement; no new native roots',steps:6,retiredRoots:3,roster,snapshotBytes,compared,maxError,retiredBuffers,sharedBuffersRetained,retiringBytes,retainedUntilFence:true,sharedAssets:true,localClockUnchanged:true,released:true};
    }finally{resources.deferReleases=defer;engine.canSubmitFrame=admission;await session?.close();}
}

// Independent main/Worker instances: compare by authored prefab name and
// source key, never by the independently issued runtime GUID.
export async function auditWorkerNativeSpawn(engine,document,assets,moduleURL,prefabs,{deferred=false}={}){
    const {renderer,world}=engine,{resources,skinning:skin}=renderer,admission=engine.canSubmitFrame,defer=resources.deferReleases;
    const baseline={owners:world.actants.size,meshes:renderer.meshes.size,skin:skin.meshes.size,assets:skin.assets.size},frame=engine.clock.fixedFrame;
    const clock=new Clock({fps:0}),ref={world,root:world.root,clock,renderer,physics:new Physics(world),animation:renderer.animation,camera:null,fixedSystems:new Set(),get time(){return clock.current;}};
    ref.scripts=new ScriptSystem(ref);ref.scenes=new SceneManager(ref);registerSimulationScripts(ref.scripts);
    const frames=[],key=a=>{const s=getGLBSourceIdentity(a);return s&&world.guids.get(s.rootGuid)?.name+'/'+s.key;};
    const compare=(a,b)=>{if(!a||!b||a.length!==b.length||a.some(v=>!Number.isFinite(v)))throw Error('Invalid native prefab state');return a.reduce((max,v,i)=>Math.max(max,Math.abs(v-b[i])),0);};
    let session,compared=0,maxError=0,retiredBuffers=0,retiringBytes=0,rejected=0,retained=false;
    const issued=new Set(),live=new Set(),roster=[],snapshotBytes=[];
    let unblock,requests=0,waitingSteps=0,cancellations=0;const gate=new Promise(resolve=>unblock=resolve);
    try{
        ref.scenes.setPrefabCatalog(prefabs,assets);
        const root=ref.scenes.load(document,{assets,prepareScripts:true,validateGameplay:true,requireCamera:true});
        for(let i=1;i<=6;i++){
            clock.tick(performance.now(),(dt,t)=>stepSimulation(ref,dt,t),()=>{},{manualFrame:true});
            const nodes=[root],state=new Map();
            for(let j=0;j<nodes.length;j++){
                const a=nodes[j],id=key(a);nodes.push(...a.children);
                if(!id||!a.active)continue;
                const mesh=a.getComponent('render')?.mesh,c=mesh?.skinActor?.getComponent('animator');
                state.set(id,{matrix:a.transform.updateSimulation().slice(),palette:ref.animation.getPose(a)?.palette.slice(),weights:c&&mesh.morphState?.sample(c.clip,ref.animation.getSampleTime(mesh.skinActor),ref.animation.getBlendSample(mesh.skinActor)).slice()});
            }
            frames.push(state);
        }
    }finally{ref.scenes.dispose();ref.scripts.dispose();}
    try{
        engine.canSubmitFrame=()=>true;
        const available=deferred?new Map(assets):assets;
        if(deferred)available.delete('robot');
        session=await engine.openWorkerScene(document,{assets:available,moduleURL,prefabs:deferred?[]:prefabs,interpolatePhysics:true,interpolatePoses:true,morph:true,...(deferred?{deferredPrefabs:prefabs.map(([id])=>id),preparePrefab:async(id,signal)=>{
            requests++;
            if(requests===1)await new Promise((_,reject)=>{
                const cancel=()=>{cancellations++;reject(signal.reason);};
                if(signal.aborted)cancel();else signal.addEventListener('abort',cancel,{once:true});
            });
            await gate;signal.throwIfAborted();available.set('robot',assets.get('robot'));
            return {document:prefabs.find(([key])=>key===id)[1],rollback:()=>available.delete('robot')};
        }}:{})});
        const {client,projection}=session;
        if(client.poses.length||client.morphs.length)throw Error('Native prefab initial layout not empty');
        if(deferred){
            engine.canSubmitFrame=()=>false;const initial=session.report();
            for(let i=0;i<3;i++){
                await client.step();await session.capture(false);waitingSteps++;
                if(i===0){await session.finishPrefabLoad({cancelPending:true});if(cancellations!==1||session.prefabLoad)throw Error('Deferred native prefab cancellation failed');}
            }
            if(requests!==2||client.poses.length||client.morphs.length||session.samples!==initial.samples||session.submitted!==initial.submitted||session.timing.fixedFrame!==waitingSteps)throw Error('Deferred native prefab blocked simulation, failed to retry or published early');
            unblock();await session.finishPrefabLoad();
        }
        for(let i=1;i<=6;i++){
            const before=session.report(),oldSkin=[...skin.meshes].filter(m=>key(m.skinActor)?.startsWith('Native ')),outputs=new Set(oldSkin.flatMap(m=>{const out=skin.resolveMesh(m);return out?[out.vertex,out.palette,out.morphWeights].filter(Boolean):[];})),retired=new Set();
            resources.deferReleases=function(work,onError){const result=defer.call(this,work,onError);for(const b of outputs)if(this.live.get(b)?.retiring)retired.add(b);retiringBytes=Math.max(retiringBytes,this.retiringBytes);return result;};
            if(i===1){
                const reconcile=projection.reconcileTopology;
                projection.reconcileTopology=(state,options)=>{
                    if(!state.targets)return reconcile(state,options);
                    projection.reconcileTopology=reconcile;
                    const count=world.actants.size;
                    for(const targets of [state.targets.map(t=>t.modelAsset?{...t,modelAsset:'invalid'}:t),state.targets.filter(t=>t.source?.key!=='skin:0')]){
                        let failed=false;try{reconcile({...state,targets},options);}catch{failed=true;}
                        if(!failed||world.actants.size!==count)throw Error('Invalid native prefab layout published');rejected++;
                    }
                    return reconcile(state,options);
                };
            }
            engine.canSubmitFrame=()=>false;
            await client.step();await session.capture(false);resources.deferReleases=defer;
            if(session.samples!==before.samples||session.submitted!==before.submitted||session.timing.fixedFrame!==i+waitingSteps)throw Error('Native spawn poll transferred graphics');
            const next=new Set(client.targets.filter(t=>t.source).map(t=>t.guid));
            for(const guid of next){if(!live.has(guid)&&issued.has(guid))throw Error('Native prefab GUID reused');issued.add(guid);}
            live.clear();for(const guid of next)live.add(guid);
            retiredBuffers+=retired.size;retained||=retired.size>0;
            await resources.waitForRetirements();if([...retired].some(b=>resources.live.has(b)))throw Error('Native prefab retirement leak');
            engine.canSubmitFrame=()=>true;await session.capture(false,true);
            const expected=frames[i-1],actual=[...world.actants.values()].filter(a=>a.active&&key(a)?.startsWith('Native '));
            if(actual.length!==expected.size/4||next.size!==expected.size)throw Error('Native prefab active roster mismatch '+actual.length+'/'+expected.size);
            for(const a of actual){
                const e=expected.get(key(a));if(!e)throw Error('Native prefab source missing');
                maxError=Math.max(maxError,compare(a.transform.updateSimulation(),e.matrix));
                const mesh=a.getComponent('render')?.mesh;
                if(mesh?.skinActor){maxError=Math.max(maxError,compare(skin.poseFor(mesh).palette,expected.get(key(mesh.skinActor)).palette),compare(mesh.morphState.output,e.weights));compared++;}
            }
            if(maxError>1e-5)throw Error('Native prefab parity '+maxError);
            roster.push(client.poses.length);snapshotBytes.push(session.buffer.byteLength);
        }
        if(roster.join()!=='1,2,1,2,0,0'||issued.size!==36||!retained||!compared||rejected!==2||engine.clock.fixedFrame!==frame||session.timing.droppedSimulationTime)throw Error('Native prefab lifecycle mismatch '+JSON.stringify({roster,issued:issued.size,retained,compared,rejected}));
        await session.close();
        if(world.actants.size!==baseline.owners||renderer.meshes.size!==baseline.meshes||skin.meshes.size!==baseline.skin||skin.assets.size!==baseline.assets||resources.retiringBytes)throw Error('Native prefab resource leak');
        return {passed:true,scope:deferred?'deferred native GLB admission with delayed owner availability (not file I/O); exact matrices/skin/morph and GPU retirement':'resident native GLB prefab from empty scene; same authored script main/Worker; exact matrices/skin/morph and GPU retirement',...(deferred?{waitingSteps,requests,cancellations}:{}),steps:6,issuedGuids:issued.size,roster,snapshotBytes,compared,maxError,rejectedLayouts:rejected,retiredBuffers,retiringBytes,retainedUntilFence:retained,localClockUnchanged:true,released:true};
    }finally{unblock();resources.deferReleases=defer;engine.canSubmitFrame=admission;await session?.close();}
}

// Compare the production loops, not manual step round trips. Every window
// starts from the same authored document and uses the same renderer and cap.
// This is an audit, not a policy for automatically selecting execution.
// Inventory only at audit boundaries, not in the production hot path.
export function auditGPUInventory(renderer){
    const {resources:r,canvas}=renderer;
    return {...r.inventory(),viewport:{cssWidth:canvas.clientWidth,cssHeight:canvas.clientHeight,canvasWidth:canvas.width,canvasHeight:canvas.height,dpr:globalThis.devicePixelRatio??1,pixelRatio:renderer.pixelRatio,resolutionScale:renderer.resolutionScale,renderWidth:renderer.width,renderHeight:renderer.height,effectiveRenderScale:canvas.width?renderer.width/canvas.width:null}};
}

// The ResourcePolicy targets are advisory estimates, not physical VRAM caps.
// Check existing policy, including pending reservations, without summing overlapping categories.
export function auditBudget(renderer){
    const policy=renderer.resourcePolicy.report(),textures=renderer.textureManager,textureBytes=textures.bytes;
    return {profile:policy.profile,tier:policy.tier,memoryHint:policy.memoryHint,trackedBytes:policy.trackedBytes,trackedTarget:policy.trackedTarget,textureBytes,textureBudget:Math.min(textures.budgetBytes,policy.textureBudget),lodBytes:policy.lodResidentBytes,lodPendingBytes:policy.lodPendingBytes,lodBudget:policy.lodBudget,
        importSourcePendingBytes:policy.importSourcePendingBytes,importSourceBudget:policy.importSourceBudget,importDecodedPendingBytes:policy.importDecodedPendingBytes,importDecodedBudget:policy.importDecodedBudget,
        withinBudget:policy.trackedBytes+policy.lodPendingBytes<=policy.trackedTarget&&textureBytes<=Math.min(textures.budgetBytes,policy.textureBudget)&&policy.lodResidentBytes+policy.lodPendingBytes<=policy.lodBudget&&policy.importSourcePendingBytes<=policy.importSourceBudget&&policy.importDecodedPendingBytes<=policy.importDecodedBudget};
}

export function auditSimulationWindow(before,after,wallSeconds){
    const seconds=after.unscaledTime-before.unscaledTime,steps=after.fixedFrame-before.fixedFrame;
    if(!Number.isFinite(seconds)||seconds<0||!Number.isSafeInteger(steps)||steps<0)throw Error('Invalid simulation sample window');
    return {simulationSeconds:seconds,simulationWindowSkewMs:(seconds-wallSeconds)*1000,fixedSteps:steps,fixedStepsPerSecond:seconds>0?steps/seconds:null,physicsDebtStartSeconds:before.physicsDebt,physicsDebtEndSeconds:after.physicsDebt,droppedSimulationTime:after.droppedSimulationTime-before.droppedSimulationTime};
}
export async function auditRuntimeComparison(engine,document,assets,moduleURL,{interpolatePoses=false,windowMs=2000,warmupMs=500,onProgress=()=>{},scalability=false,onWindowSample=null,profileGPU=false,referenceOpen=null,runtimePolicy='continuity',adaptiveQuality=false}={}){
    const {renderer,world}=engine,visibility=globalThis.document,originalCamera=engine.camera,originalFPS=engine.clock.fps;
    if(engine.running||engine._workerScene||engine.scenes.current||[...world.actants.values()].some(a=>a!==world.root&&a.active))throw Error('Runtime comparison requires an isolated stopped viewport');
    const owners=world.actants.size,meshCount=renderer.meshes.size,materialCount=renderer.materials.size;
    const hadReference=Object.hasOwn(engine,'fixedSystems');if(!hadReference)prepareReferenceLoop(engine,{interpolatePhysics:true});
    const oldTypes=new Set(engine.scripts.types.keys()),oldFrames=[...engine.frameSystems],track=engine.trackFrameSubmission,oldError=engine.onError;
    const releaseQuality=adaptiveQuality?()=>{}:engine.quality.suspend(),results=[],originalAdmission=engine.canSubmitFrame;
    let budgetFailure=null,observedPeak=0;const budgetError=Error('Scalability resource policy exceeded');
    const checkBudget=()=>{if(!scalability)return;const budget=auditBudget(renderer);observedPeak=Math.max(observedPeak,budget.trackedBytes);if(!budget.withinBudget){budgetFailure=budget;throw budgetError;}};
    let session,root,error=null,hidden=!!visibility?.hidden,samples=null,startup=null,gpuCapture=null;
    const onVisibility=()=>{if(visibility.hidden)hidden=true;};
    const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const check=()=>{if(hidden||visibility?.hidden)throw Error('Runtime comparison interrupted: hidden tab');if(error)throw error;if(engine.disposed||engine.deviceLoss)throw Error('Runtime comparison interrupted: device unavailable');checkBudget();};
    const stats=values=>{if(!values.length)return null;values.sort((a,b)=>a-b);const q=p=>values[Math.min(values.length-1,Math.ceil(values.length*p)-1)];return {samples:values.length,p50:q(.5),p95:q(.95),p99:q(.99),max:values.at(-1)};};
    async function cleanup(){
        samples=null;startup=null;
        if(session){await session.close();session=null;}
        else engine.stop();
        if(!engine.deviceLoss&&!engine.disposed)await engine.device.queue.onSubmittedWorkDone();
        if(root){engine.scenes.unload(root);root=null;}
        if(!engine.deviceLoss&&!engine.disposed)renderer.rebuild();
    }
    // Separate diagnostic window: timestamp queries do not contaminate the
    // original two-second scalability cadence or the 100 s soak windows.
    async function profilePasses(){
        const p=renderer.profiler;
        if(!p?.supported)return {status:'unsupported',samples:0};
        await waitForGPUProfile(renderer);
        const saved={interval:p.interval,query:p.query,sample:p.sample,last:p.last,error:p.error,completion:p.completion};
        const rows=[],first=renderer.renderSerial+1;let last=-1,truncated=0;
        const collect=()=>{const sample=p.sample;if(!sample||sample.frame<first||sample.frame===last)return;last=sample.frame;
            if(sample.truncated||!Number.isFinite(sample.gpuMs)){truncated++;return;}
            rows.push({gpuMs:sample.gpuMs,passes:{...sample.passes}});
        };
        try{
            gpuCapture=collect;p.last=-Infinity;p.error=null;p.interval=200;
            await delay(1500);check();p.interval=0;await waitForGPUProfile(renderer);collect();
            const names=new Set(rows.flatMap(x=>Object.keys(x.passes)));
            return {status:rows.length?'measured':'incomplete',scope:'separate live window, asynchronous timestamp queries; diagnostic, not display FPS',samples:rows.length,truncated,error:p.error??null,gpuMs:stats(rows.map(x=>x.gpuMs)),passes:Object.fromEntries([...names].map(name=>[name,stats(rows.map(x=>x.passes[name]??0))]))};
        }finally{
            gpuCapture=null;p.interval=0;
            try{if(!engine.deviceLoss&&!engine.disposed)await waitForGPUProfile(renderer);}finally{
                if(!saved.query&&p.query&&!engine.disposed&&!engine.deviceLoss){p.dispose();p.query=p.resolve=p.read=null;}
                Object.assign(p,{interval:saved.interval,sample:saved.sample,last:saved.last,error:saved.error,completion:saved.completion});
            }
        }
    }
    visibility?.addEventListener('visibilitychange',onVisibility);
    engine.onError=e=>{error=e;};
    engine.frameSystems.clear();
    engine.trackFrameSubmission=function(){
        if(scalability)observedPeak=Math.max(observedPeak,renderer.resources.bytes);
        if(startup&&startup.first===null)startup.first=performance.now();
        if(samples){const now=performance.now();if(samples.last!==null)samples.intervals.push(now-samples.last);samples.last=now;
            const ms=renderer.stats.cpuSubmitMs;if(Number.isFinite(ms))samples.submit.push(ms);
            const {instances,instanceChecks,instanceUpdates,instanceUploadBytes}=renderer.stats;
            const {visibilityDispatches,visibilityCachedBatches,postExactTexel}=renderer.stats;
            if(Number.isFinite(visibilityDispatches)&&Number.isFinite(visibilityCachedBatches)){const v=samples.visibility;v.samples++;v.dispatches+=visibilityDispatches;v.cached+=visibilityCachedBatches;v.exactToneFrames+=Number(postExactTexel===true);}
            const {skinDispatches,skinVertices,skinSharedActors,skinSharedSlots,skinPaletteUploadBytes}=renderer.stats;
            if([skinDispatches,skinVertices,skinSharedActors,skinSharedSlots,skinPaletteUploadBytes].every(Number.isFinite)){
                const work=samples.skin;work.samples++;work.dispatches+=skinDispatches;work.vertices+=skinVertices;work.sharedActors+=skinSharedActors;work.slots+=skinSharedSlots;work.paletteUploadBytes+=skinPaletteUploadBytes;
            }
            if([instances,instanceChecks,instanceUpdates,instanceUploadBytes].every(Number.isFinite)){
                if(instanceChecks>instances||instanceUpdates>instanceChecks||instanceUploadBytes!==instanceUpdates*renderer.instanceStride)throw Error('Instance processing counters inconsistent');
                const work=samples.instances;work.samples++;work.registered+=instances;work.checked+=instanceChecks;work.updated+=instanceUpdates;work.uploadBytes+=instanceUploadBytes;work.maxChecked=Math.max(work.maxChecked,instanceChecks);
            }
        }
        if(gpuCapture)gpuCapture();
        const result=track.call(this);checkBudget();return result;
    };
    try{
        registerSimulationScripts(engine.scripts);engine.setFPS(60);
        if(scalability)engine.canSubmitFrame=function(){checkBudget();return originalAdmission.call(this);};
        for(const mode of scalability?['worker']:['main','worker','worker','main']){
            check();onProgress(mode,results.length+1);
            const localBefore=engine.clock.fixedFrame,openStart=performance.now();startup={first:null};
            if(mode==='worker'){
                // Lab-only historical client; restore the current factory after opening.
                const open=SimulationWorker.openScene;
                try{
                    if(referenceOpen)SimulationWorker.openScene=referenceOpen;
                    session=await engine.openWorkerScene(document,{assets,moduleURL,interpolatePhysics:true,morph:true,interpolatePoses,remoteAudio:true,runtimePolicy});
                }finally{SimulationWorker.openScene=open;}
                if(scalability){startup.workerTargets=session.client.targets.length;startup.poseTargets=session.client.poses?.length??0;checkBudget();}
                await session.resume();
            }else{
                root=engine.scenes.load(document,{assets,prepareScripts:true,validateGameplay:true,requireCamera:true});startReferenceLoop.call(engine);
            }
            const startReturnMs=performance.now()-openStart;
            await delay(warmupMs);check();
            const before=engine.framePipelineReport(),remoteBefore=session?.report(),clockBefore=remoteBefore?.timing??engine.clock.report(),start=performance.now();
            samples={last:null,intervals:[],submit:[],visibility:{samples:0,dispatches:0,cached:0,exactToneFrames:0},instances:{samples:0,registered:0,checked:0,updated:0,uploadBytes:0,maxChecked:0},skin:{samples:0,dispatches:0,vertices:0,sharedActors:0,slots:0,paletteUploadBytes:0}};
            if(onWindowSample){
                onWindowSample(0,session);
                while(performance.now()-start<windowMs){
                    await delay(Math.min(5000,Math.max(0,windowMs-(performance.now()-start))));check();
                    onWindowSample(performance.now()-start,session);
                }
            }else{await delay(windowMs);check();}
            const seconds=(performance.now()-start)/1000,after=engine.framePipelineReport(),remoteAfter=session?.report(),measured=samples;samples=null;
            if(mode==='worker'&&(!session.running||engine.clock.fixedFrame!==localBefore)||mode==='main'&&!engine.running)throw Error('Runtime comparison simulation ownership');
            const clockAfter=remoteAfter?.timing??engine.clock.report();
            const frames=after.submitted-before.submitted,simulation=auditSimulationWindow(clockBefore,clockAfter,seconds),{fixedSteps,droppedSimulationTime:dropped}=simulation;
            if((!scalability&&(frames<2||fixedSteps<1))||dropped<0||frames<0||fixedSteps<0)throw Error('Runtime comparison did not advance: '+JSON.stringify({mode,seconds,frames,fixedSteps,dropped,rafCallbacks:after.rafCallbacks-before.rafCallbacks,queueSkips:after.skipped-before.skipped,workerTicks:remoteAfter?clockAfter.rafTicks-clockBefore.rafTicks:null}));
            const delta=key=>remoteAfter[key]-remoteBefore[key];
            const average=(total,count)=>delta(count)>0?delta(total)/delta(count):null;
            const workerPipeline=remoteAfter?{
                runtimePolicy:remoteAfter.runtimePolicy??null,observedDebtMaxSeconds:remoteAfter.observedDebtMax??null,workerStepMeanMs:clockAfter.workerStepMeanMs??null,workerStepP95Ms:clockAfter.workerStepP95Ms??null,workerStepSamples:clockAfter.workerStepSamples??null,sleepingBodies:clockAfter.workerSleepingBodies??null,dynamicBodies:clockAfter.workerDynamicBodies??null,recoveryLevelEnd:remoteAfter.recoveryLevel??null,busyCallbacks:delta('busyCallbacks'),snapshots:delta('samples'),polls:delta('polls'),combinedSamples:delta('combinedSamples'),
                fullSnapshots:delta('fullSnapshots'),deltaSnapshots:delta('deltaSnapshots'),wireSnapshotBytes:delta('wireSnapshotBytes'),logicalSnapshotBytes:delta('snapshotBytes'),deltaWorkerBytes:remoteAfter.deltaWorkerBytes,
                snapshotRoundTripMeanMs:average('snapshotRoundTripTotalMs','samples'),pollRoundTripMeanMs:average('pollRoundTripTotalMs','polls'),
                snapshotPackMeanMs:average('snapshotPackTotalMs','samples'),snapshotReceiveAgeMeanMs:average('snapshotReceiveAgeTotalMs','samples'),
                snapshotReconcileApplyMeanMs:average('snapshotApplyTotalMs','published'),snapshotSubmitAgeMeanMs:average('snapshotSubmitAgeTotalMs','submitted'),physicsParallel:remoteAfter.physicsParallel??null
            }:null;
            results.push({mode,seconds,startReturnMs,firstSubmissionMs:startup.first===null?null:startup.first-openStart,frames,submissionsPerSecond:frames/seconds,...simulation,
                fixedStepsPerWallSecond:seconds>0?fixedSteps/seconds:null,budgetLimitedTicks:clockAfter.budgetLimitedTicks-clockBefore.budgetLimitedTicks,workerClockTicks:remoteAfter?clockAfter.rafTicks-clockBefore.rafTicks:null,
                rafCallbacks:after.rafCallbacks-before.rafCallbacks,pacingSkips:after.pacingSkips-before.pacingSkips,presentationSkips:after.presentationSkips-before.presentationSkips,
                queueSkips:after.skipped-before.skipped,cpuRecoverySkips:after.cpuRecoverySkips-before.cpuRecoverySkips,
                frameIntervalsMs:stats(measured.intervals),cpuSubmitMs:stats(measured.submit),gpuTrackedBytes:renderer.resources.bytes,
                snapshotBytes:remoteAfter?delta('snapshotBytes'):0,...(scalability?{workerTargets:startup.workerTargets,poseTargets:startup.poseTargets,snapshotPayloadMeanKiB:delta('samples')>0?delta('snapshotBytes')/delta('samples')/1024:null,wireSnapshotPayloadMeanKiB:delta('samples')>0?delta('wireSnapshotBytes')/delta('samples')/1024:null,physicsDebtSeconds:after.physicsDebt,gpuTrackedObservedPeakBytes:observedPeak,budget:auditBudget(renderer),viewport:auditGPUInventory(renderer).viewport}:{}),instanceProcessing:{...measured.instances,meanChecked:measured.instances.samples?measured.instances.checked/measured.instances.samples:null,avoidedChecksPercent:measured.instances.registered?100*(1-measured.instances.checked/measured.instances.registered):null},visibilityProcessing:{...measured.visibility},skinProcessing:{...measured.skin,meanDispatches:measured.skin.samples?measured.skin.dispatches/measured.skin.samples:null,meanSharedActors:measured.skin.samples?measured.skin.sharedActors/measured.skin.samples:null,meanSharedSlots:measured.skin.samples?measured.skin.slots/measured.skin.samples:null},...(workerPipeline?{workerPipeline}:{})});
            if(adaptiveQuality)results.at(-1).qualityEnd=engine.quality.report();
            if(profileGPU)results.at(-1).gpuPassProfile=await profilePasses();
            await cleanup();check();
            if(world.actants.size!==owners||renderer.meshes.size!==meshCount||renderer.materials.size!==materialCount)throw Error('Runtime comparison resource leak');
        }
        if(scalability)return {status:results[0].frames&&results[0].fixedSteps?'measured':'no-progress',...results[0]};
        const mean=(mode,read)=>{const values=results.filter(r=>r.mode===mode).map(read);return values.every(Number.isFinite)?values.reduce((a,b)=>a+b,0)/values.length:null;};
        const comparisons={};
        for(const [key,read] of Object.entries({submissionsPerSecond:r=>r.submissionsPerSecond,fixedStepsPerSecond:r=>r.fixedStepsPerSecond,frameP95Ms:r=>r.frameIntervalsMs?.p95,cpuSubmitP50Ms:r=>r.cpuSubmitMs?.p50,firstSubmissionMs:r=>r.firstSubmissionMs,gpuTrackedBytes:r=>r.gpuTrackedBytes})){
            const main=mean('main',read),worker=mean('worker',read);comparisons[key]={main,worker,workerChangePercent:main>0&&worker!==null?(worker/main-1)*100:null};
        }
        return {passed:true,scope:'same authored scene and viewport, fixed quality, capped 60 submissions/s; test-only main-thread CPU reference vs autonomous Worker; no alternative production runtime; not display FPS or physical memory',authoredActants:Object.keys(document.entities).length,results,comparisons};
    }catch(e){
        if(!scalability||e!==budgetError||!budgetFailure)throw e;
        return {status:'budget-exceeded',reason:String(e.message??e),budget:budgetFailure,gpuTrackedObservedPeakBytes:observedPeak};
    }finally{
        try{await cleanup();if(scalability){await renderer.resources.waitForRetirements();if(world.actants.size!==owners||renderer.meshes.size!==meshCount||renderer.materials.size!==materialCount)throw Error('Scalability resource leak');}}finally{
            if(scalability)engine.canSubmitFrame=originalAdmission;engine.trackFrameSubmission=track;engine.onError=oldError;engine.camera=originalCamera;engine.setFPS(originalFPS);releaseQuality();
            for(const id of engine.scripts.types.keys())if(!oldTypes.has(id))engine.scripts.unregister(id);
            for(const callback of oldFrames)engine.frameSystems.add(callback);
            if(!hadReference)for(const key of ['simulationEnabled','physicsPresentation','_readPlayerInput','_cameraRelativeMove','fixedSystems'])delete engine[key];
            visibility?.removeEventListener('visibilitychange',onVisibility);
        }
    }
}

// Same HTTP-imported model, after the authoritative session is closed. The
// injected monotonic timestamps make the TTL boundary deterministic; the GPU
// allocation and queue fence remain native in the browser, mocked in Node.
async function auditStreamingCache(engine,model,boxGeometry){
    const {renderer:r,world,staticStreaming:s,visualStreaming:v}=engine,res=r.resources,policy=r.resourcePolicy;
    const ttl=policy.streamingCacheTTL(),cam=world.createActant('TTL audit camera'),oldHLOD=s.hlodEnabled,oldCulling=r.culling;
    const source=[...s.sources][0],page=source?.asset.pages[0];let clone,now=performance.now(),error=null,maxCommits=0,peakCacheBytes=0;
    const tick=async(manager,time=now)=>{
        const loaded=manager.loaded;
        res.deferReleases(()=>manager.update(cam,{now:time}),e=>{error=e;});
        maxCommits=Math.max(maxCommits,manager.loaded-loaded);
        await res.waitForRetirements();if(error)throw error;
        peakCacheBytes=Math.max(peakCacheBytes,s.report().cache.bytes+v.report().cache.bytes);
    };
    const settle=async(manager)=>{for(let i=0;i<256;i++){await tick(manager);if(manager===s?!s.dirty&&s.cursor>=s.candidates.length:v.settled)return;}throw Error('TTL audit did not settle');};
    const require=(ok,message)=>{if(!ok)throw Error('Streaming TTL: '+message);};
    try{
        require(page&&source&&!source.actant.active,'missing disabled HTTP template');
        cam.addComponent('camera',{far:40,fov:60});s.hlodEnabled=false;model.root.setEnabled(true);
        const reach=cameraReach(cam.getComponent('camera'),r),b=worldBounds(page,source.actant.transform.update()),y=(b.low[1]+b.high[1])*.5,z=(b.low[2]+b.high[2])*.5;
        const move=factor=>cam.transform.setPosition(b.low[0]-reach*factor,y,z);
        const rootGuid=model.root.guid,sourceBytes=s.sourceBytes;
        move(.95);await settle(s);const mesh=page.mesh,original=page.users.get(source),startLoads=s.loaded,startUnloads=s.unloaded,startUploaded=s.uploadedBytes,startHits=s.cacheHits,startExpired=s.cacheExpired;
        require(mesh&&original,'initial page not resident');
        const originalGuid=original.guid;
        // Pure turns and culling changes must not remove requested shadow coverage.
        cam.updateComponent('camera',{target:[b.low[0]+reach,y,z]});await settle(s);
        cam.updateComponent('camera',{target:[b.low[0]-reach*3,y,z]});await settle(s);
        r.culling=false;await settle(s);r.culling=oldCulling;
        require(page.mesh===mesh&&page.users.get(source)===original&&s.loaded===startLoads,'turn changed requested residency');
        move(1.18);now+=10;await settle(s);const cold=s.report().cache;
        require(page.mesh===mesh&&!page.users.size&&original.destroyed&&s.resident.get(page)>now,'spatial exit not cached');
        move(.95);now+=Math.min(100,ttl/2);await settle(s);const fast=s.report(),reattached=page.users.get(source);
        require(page.mesh===mesh&&reattached&&reattached.guid!==originalGuid&&model.root.guid===rootGuid&&s.sourceBytes===sourceBytes,'cache hit changed identity or backing');
        const warm={loads:s.loaded-startLoads,unloads:s.unloaded-startUnloads,uploadedBytes:s.uploadedBytes-startUploaded,hits:fast.cache.hits-startHits,cachedPageBytes:page.bytes};
        // Multiple instances use the same page; disabling one cannot evict another.
        clone=model.instantiate({compact:true});await settle(s);require(page.users.size>=2&&page.mesh===mesh,'shared page duplicated');
        clone.root.setEnabled(false);await settle(s);require(page.users.size===1&&page.mesh===mesh,'shared visible page lost');
        clone.destroy();clone=null;await settle(s);
        move(1.18);now+=10;await settle(s);const deadline=s.resident.get(page),buffers=[mesh.vertex,mesh.index];
        require(deadline>now,'second exit not cached');
        now=deadline;res.deferReleases(()=>s.update(cam,{now}),e=>{error=e;});
        const retainedUntilFence=buffers.every(b=>res.live.get(b)?.retiring),retiringBytes=res.retiringBytes;
        require(retainedUntilFence&&!page.mesh,'expiry did not retire through the queue');
        await res.waitForRetirements();require(!error&&buffers.every(b=>!res.live.has(b)),'expired buffers not destroyed after fence');
        const expired=s.report().cache.expired-startExpired,oldLoads=s.loaded;
        move(.95);now+=1;await settle(s);require(page.mesh&&page.mesh!==mesh&&s.loaded>oldLoads&&page.users.get(source).guid!==reattached.guid,'expired page did not reload');
        const reloadsAfterExpiry=s.loaded-oldLoads;
        move(1.18);now+=10;await settle(s);require(s.resident.get(page)>now,'pressure fixture not cached');
        res.deferReleases(()=>s.evictCached(),e=>{error=e;});await res.waitForRetirements();require(!error&&!page.mesh&&!s.report().cache.pages,'cold pressure eviction failed');
        model.root.setEnabled(false);await settle(s);require(!s.bytes,'disabled template retained geometry');
        // Procedural ring reuses the same visual Actant; no new source request.
        cam.transform.setPosition(0,0,0);cam.updateComponent('camera',{far:30,target:[0,0,1]});
        let requests=0;const geometry=boxGeometry(),material=model.materials[0];
        v.configure({contains:(x,z)=>x===0&&z===0,source:()=>{requests++;return [{geometry,material,position:[0,0,0]}];}});
        await settle(v);const tile=v.tiles.get('0,0'),actor=tile.entities[0],tileBytes=tile.bytes,exit=(v.center.radius+2)*v.chunkSize;
        cam.transform.setPosition(exit,0,0);now+=10;await settle(v);require(tile.cacheUntil>now,'procedural ring not cached');
        cam.transform.setPosition(0,0,0);now+=Math.min(100,ttl/2);await settle(v);require(v.tiles.get('0,0')===tile&&requests===1&&!actor.destroyed,'procedural reentry reloaded');
        cam.transform.setPosition(exit,0,0);now+=10;await settle(v);now=tile.cacheUntil;await settle(v);require(actor.destroyed&&!v.tiles.size,'procedural TTL did not expire');
        cam.transform.setPosition(0,0,0);now++;await settle(v);require(requests===2&&v.tiles.get('0,0').entities[0].guid!==actor.guid,'procedural reload reused identity');
        const procedural={requests,cache:v.report().cache,tileBytes};
        res.deferReleases(()=>v.disable(),e=>{error=e;});await res.waitForRetirements();require(!error&&!v.bytes&&maxCommits<=1,'cleanup or commit limit failed');
        return {passed:true,scope:'HTTP-imported geometry; synthetic TTL timestamps; actual queue writes/fence in browser, simulated GPU in Node; no pixel comparison',ttlMs:ttl,warm,expired,reloadsAfterExpiry,retainedUntilFence,retiringBytes,peakCacheBytes,maxCommitsPerTick:maxCommits,procedural,sharedPageRetained:true,turnPreservedCoverage:true,sourceBytesUnchanged:true,rootGuidUnchanged:true,released:true};
    }finally{
        r.culling=oldCulling;s.hlodEnabled=oldHLOD;
        res.deferReleases(()=>{v.disable();clone?.destroy();model.root.setEnabled(false);cam.destroy();},e=>{error=e;});await res.waitForRetirements();
        if(error)throw error;
    }
}

// Actual HTTP GLB, actual partition worker and the production simulation session.
// Fences are awaited only by this audit, to measure retired cell allocations.
export async function auditWorkerStreaming(engine,{scene,id,document},moduleURL,url,{slowURL=new URL('?auditSlow=1',url)}={}){
    const r=engine.renderer,s=engine.staticStreaming,v=engine.visualStreaming,res=r.resources,policy=r.resourcePolicy;
    if(s.sources.size||v.enabled)throw Error('Streaming audit requires an isolated viewport');
    await res.waitForRetirements();await r.device.queue.onSubmittedWorkDone();
    const baseline={actants:engine.world.actants.size,meshes:r.meshes.size,materials:r.materials.size,clock:engine.clock.fixedFrame,source:s.sourceBytes,input:policy.pendingImportBytes,decoded:policy.pendingDecodedBytes};
    const memorySample=()=>({...auditGPUInventory(r),quality:engine.quality.report()});
    const memoryBefore=memorySample();
    const assets=new Map(),admission=engine.canSubmitFrame,partitionWorkers=s.partitionWorkers,transferred=s.jobs?.report().transferredBytes??0;
    let session,model,requests=0,cancellations=0,maxCommits=0,near,far,returned,oldBuffers=[],retiringBytes=0,retainedUntilFence=false,stepsDuringDownload=0;
    const preparePrefab=async(_,signal)=>{
        requests++;
        try{model=await engine.loadGLB(requests===1?slowURL:url,{signal,autoLOD:false,autoImpostor:false,streaming:'auto'});}
        catch(error){if(signal.aborted&&error.name==='AbortError')cancellations++;throw error;}
        model.root.setEnabled(false);assets.set('stream-world',model);
        return {document,rollback:()=>{assets.delete('stream-world');model.destroy();model=null;}};
    };
    const cellBuffers=()=>[...new Set([...s.resident.keys()].map(p=>p.mesh).concat([...v.tiles.values()].flatMap(t=>t.meshes)).flatMap(m=>[m.vertex,m.index,m.uv2]).filter(Boolean))];
    const sample=()=>({residentPages:s.resident.size,proceduralChunks:v.tiles.size,geometryBytes:s.bytes+v.bytes,cellGPUBytes:cellBuffers().reduce((n,b)=>n+(res.live.get(b)?.bytes??0),0),trackedGPUBytes:res.bytes,gpuMemory:memorySample()});
    const pollStep=async()=>{await session.client.step();await session.capture(false);};
    const fence=async()=>{await res.waitForRetirements();await r.device.queue.onSubmittedWorkDone();};
    try{
        session=await engine.openWorkerScene(scene,{assets,moduleURL,deferredPrefabs:[id],preparePrefab,interpolatePhysics:true});
        engine.canSubmitFrame=()=>false;
        await pollStep();
        const deadline=performance.now()+5000;
        while(policy.pendingImportBytes<=baseline.input&&!session.prefabLoad?.done&&performance.now()<deadline)await new Promise(resolve=>setTimeout(resolve,10));
        if(!session.prefabLoad||session.prefabLoad.done||policy.pendingImportBytes<=baseline.input)throw Error('Slow GLB HTTP response did not remain in flight');
        const reservedBytes=policy.pendingImportBytes-baseline.input,start=session.timing.fixedFrame,published=session.published;
        await pollStep();await pollStep();stepsDuringDownload=session.timing.fixedFrame-start;
        if(stepsDuringDownload!==2||session.published!==published||session.prefabLoad.done)throw Error('Simulation did not continue during GLB download');
        await session.finishPrefabLoad({cancelPending:true});
        if(cancellations!==1||session.prefabLoad||model||assets.size||policy.pendingImportBytes!==baseline.input||policy.pendingDecodedBytes!==baseline.decoded||s.sourceBytes!==baseline.source)throw Error('HTTP GLB cancellation leaked resources');
        await pollStep();await session.finishPrefabLoad();
        if(requests!==2||model?.streaming.primitives!==1||s.partitionWorkers!==partitionWorkers+1||s.resident.size||model.importPerformance?.input.bytes!==reservedBytes)throw Error('GLB retry did not partition actual file');
        const initial=s.report(),material=model.materials[0];
        const geometryModule=new URL('../../../src/renderer/geometry.js',import.meta.url),items=geometry=>[{geometry,material,position:[16,3,16]}];
        const {boxGeometry}=await import(geometryModule.href);
        v.configure({contains:(x,z)=>x===0&&z===0,source:()=>items(boxGeometry()),worker:{module:geometryModule,exportName:'boxGeometry',resolve:items}});
        engine.canSubmitFrame=()=>true;
        let targetCount,proceduralTransferred=0;const submittedBefore=session.submitted,frameBefore=session.timing.fixedFrame;
        const originalDefer=res.deferReleases;
        for(let phase=1;phase<=34;phase++){
            const loaded=s.loaded+v.loaded;
            if(phase===16)res.deferReleases=function(work,onError){const result=originalDefer.call(this,work,onError);if(oldBuffers.length&&oldBuffers.every(b=>this.live.get(b)?.retiring)){retainedUntilFence=true;retiringBytes=this.retiringBytes;}return result;};
            try{await session.step();}finally{if(phase===16)res.deferReleases=originalDefer;}
            maxCommits=Math.max(maxCommits,s.loaded+v.loaded-loaded);
            if(phase===1)targetCount=session.client.targets.length;
            if(phase<34&&session.client.targets.length!==targetCount)throw Error('Visual cells entered simulation roster');
            await v.waitForPreparation();await fence();
            if(phase===15){near=sample();oldBuffers=cellBuffers();if(!near.residentPages||!near.proceduralChunks||!near.cellGPUBytes||near.residentPages>=initial.totalPages)throw Error('Mixed spatial residency missing: '+JSON.stringify({near,static:s.report(),visual:v.report()}));}
            if(phase===16){far=sample();if(far.geometryBytes||far.cellGPUBytes||far.residentPages||far.proceduralChunks||!retainedUntilFence||oldBuffers.some(b=>res.live.has(b)))throw Error('Cell GPU retirement failed: '+JSON.stringify({far,retainedUntilFence,retiringBytes}));}
            if(phase===33){returned=sample();proceduralTransferred=v.jobs.report().transferredBytes;if(returned.cellGPUBytes!==near.cellGPUBytes||returned.residentPages!==near.residentPages||!proceduralTransferred||cellBuffers().some(b=>oldBuffers.includes(b)))throw Error('Spatial reload did not restore residency');}
        }
        if(s.resident.size||s.failures||v.errors.size||maxCommits!==1||session.submitted-submittedBefore!==34||session.timing.fixedFrame-frameBefore!==34||session.timing.droppedSimulationTime!==0||engine.clock.fixedFrame!==baseline.clock)throw Error('Streaming session invariant failed');
        const partitionTransferredBytes=s.jobs.report().transferredBytes-transferred,sourceBytes=s.sourceBytes,loadedPages=s.loaded,unloadedPages=s.unloaded;
        if(partitionTransferredBytes<=0)throw Error('Missing transferable partition output');
        await session.close();session=null;const cache=await auditStreamingCache(engine,model,boxGeometry);model.destroy();model=null;assets.clear();await fence();
        if(s.sources.size||s.assets.size||s.bytes||s.sourceBytes!==baseline.source||v.enabled||v.bytes||res.retiringBytes||engine.world.actants.size!==baseline.actants||r.meshes.size!==baseline.meshes||r.materials.size!==baseline.materials)throw Error('Streaming session resources not released');
        return {passed:true,scope:'real HTTP GLB cancellation and retry, simulation Worker and existing resource Workers, shared main-owned spatial planner; tracked GPU buffer bytes, not physical VRAM',fileBytes:reservedBytes,requests,cancellations,stepsDuringDownload,partitionWorkers:1,partitionTransferredBytes,proceduralTransferredBytes:proceduralTransferred,sourceBytes,totalPages:initial.totalPages,near,far,returned,cache,memoryBefore,memoryAfter:memorySample(),maxCommitsPerTick:maxCommits,retainedUntilFence,retiringBytes,loadedPages,unloadedPages,localClockUnchanged:true,visualCellsExcludedFromSimulation:true,steps:34,submissions:34,droppedSimulationTime:0,released:true};
    }finally{engine.canSubmitFrame=admission;await session?.close();model?.destroy();assets.clear();if(v.enabled)v.disable();await fence();}
}

// One sequential suite on the existing Worker runtime, fixed viewport/quality.
// No throughput gate at 60 Hz: an overloaded scene is a measurement, not a PASS claim.
export async function auditWorkerScalability(engine,assets,moduleURL,{onProgress=()=>{}}={}){
    const r=engine.renderer,template=assets.get('robot'),definition=getGLBSimulationDefinition(template,{morph:true});
    const layout={modelNodes:definition.nodes.length,joints:template.animators.reduce((n,a)=>n+a.getComponent('animator').skeleton.jointCount,0),morphWeights:(definition.morphs??[]).reduce((n,m)=>n+m.defaults.length,0),clips:definition.animations.length};
    const previousResolution=r.canvasResolution,viewport=auditGPUInventory(r).viewport,results=[];
    const counts=[1000,2500,5000],variants=['static','physics','animated'],stopped=new Set();
    const previousScale=r.resolutionScale,releaseQuality=engine.quality.suspend();
    try{
        r.setCanvasResolution(viewport.canvasWidth,viewport.canvasHeight);
        for(const count of counts)for(const variant of variants){
            if(globalThis.document?.hidden||engine.deviceLoss||engine.disposed)throw Error('Scalability interrupted');
            onProgress(variant,count,results.length+1);
            const {document,...workload}=makeWorkerScalabilityScene(count,variant,layout);
            if(stopped.has(variant)){results.push({...workload,status:'skipped',reason:'Lower scale reached a resource limit or stopped advancing'});continue;}
            if(!document){results.push(workload);stopped.add(variant);continue;}
            // Conservative buffer allowance for this fixture (unshadowed rigid
            // batches, native skin outputs, no generated LOD). The actual
            // central policy is also checked at each admission and after warm-up.
            const stride=r.instanceStride,skinBytes=template.meshes.reduce((n,m)=>{const a=m.skinAsset;return n+(a?a.vertexCount*32+a.skeleton.jointCount*64+(a.morph?.targetCount??0)*4:0);},0);
            const estimatedAdditionalBytes=2*(workload.rigid+workload.animated*template.meshes.length+1)*(stride+4+24)+workload.animated*skinBytes;
            const budget=auditBudget(r);
            if(!budget.withinBudget||budget.trackedBytes+estimatedAdditionalBytes>budget.trackedTarget){results.push({...workload,status:'budget-limited',reason:'Scalability preflight tracked GPU target',estimatedAdditionalBytes,budget});stopped.add(variant);continue;}
            const result=await auditRuntimeComparison(engine,document,assets,moduleURL,{scalability:true,interpolatePoses:variant==='animated',windowMs:2000,warmupMs:500,profileGPU:true});
            if(result.status==='measured'&&result.workerTargets!==count)throw Error('Scalability authoritative roster mismatch: '+JSON.stringify({count,actual:result.workerTargets,variant}));
            if(result.status==='measured'&&result.instanceProcessing.samples!==result.frames)throw Error('Scalability instance counters incomplete');
            if(result.status==='measured'&&result.budget.withinBudget!==true)throw Error('Scalability budget not respected');
            if(result.status==='no-progress')stopped.add(variant);
            if(r.resolutionScale!==previousScale)throw Error('Scalability resolution scale changed');
            results.push({...workload,...result,estimatedAdditionalBytes});
            if(result.status==='budget-exceeded')throw Error('Observed scalability allocation exceeded resource policy');
            if(result.frames&&(result.viewport.renderWidth!==Math.round(viewport.canvasWidth*previousScale)||result.viewport.renderHeight!==Math.round(viewport.canvasHeight*previousScale)))throw Error('Scalability render dimensions changed');
        }
        return {passed:true,scope:'sequential actual Worker; 60 Hz target; counts include support Actants and generated GLB nodes; fixed camera and output; shared low-poly fixture, not display FPS or physical VRAM',windowMs:2000,warmupMs:500,viewport,layout,quality:engine.quality.report(),fixedHz:1/engine.clock.step,queueLimit:engine.framePipelineReport().limit,results,measured:results.filter(r=>r.status==='measured').length,complete:results.every(r=>r.status==='measured')};
    }catch(error){return {passed:false,error:String(error.message??error),viewport,layout,results};}
    finally{r.setCanvasResolution(...(previousResolution??[null,null]));releaseQuality();}
}

export async function auditBestEffortRuntime(engine,assets,moduleURL,{onProgress=()=>{}}={}){
    const r=engine.renderer,q=engine.quality,previousResolution=r.canvasResolution,viewport=auditGPUInventory(r).viewport;
    const saved={enabled:q.enabled,targetFPS:q.targetFPS,adaptPost:q.adaptPost,adaptShadows:q.adaptShadows,adaptLOD:q.adaptLOD,bestEffort:q.bestEffort},level=q.policy.level,results=[];
    const lowHints=isConstrainedHardware(globalThis.navigator?.deviceMemory,globalThis.navigator?.hardwareConcurrency,'both');
    const windowMs=10000,warmupMs=2000,fixedHz=1/engine.clock.step,targetSubmissions=28;
    try{
        r.setCanvasResolution(viewport.canvasWidth,viewport.canvasHeight);
        for(const optimized of [false,true]){
            onProgress(optimized?'sleep eligible':'all active');
            const {document,...workload}=makeWorkerScalabilityScene(5000,'physics');
            if(optimized)for(const node of Object.values(document.entities))if(node.components.rigidbody)delete node.components.rigidbody.allowSleep;
            q.configure({enabled:true,bestEffort:true,lightStart:lowHints,targetFPS:60});
            const row=await auditRuntimeComparison(engine,document,assets,moduleURL,{scalability:true,runtimePolicy:'best-effort',adaptiveQuality:true,windowMs,warmupMs});
            results.push({...workload,...row,optimized,acceptance:assessBestEffortCase(row,{fixedHz,targetSubmissions,requireCadence:optimized})});
        }
        const passed=results.every(row=>row.acceptance.passed);
        return {passed,status:passed?'passed':'failed',scope:'best-effort only; all-active and sleep-eligible fixtures, adaptive graphics, no display FPS claim; discarded game time explicitly measured',windowMs,warmupMs,fixedHz,targetSubmissions,displayFPSMeasured:false,viewport,results};
    }finally{q.configure(saved);q.policy.level=level;r.setCanvasResolution(...(previousResolution??[null,null]));}
}

// Same current Main/GPU, different verified Worker versions. No production
// version switch. Windows are separate from checkpoint scalability gates.
export async function auditConcurrentPhysicsAB(engine,assets,moduleURL,{onProgress=()=>{},windowMs=2000,warmupMs=500,counts=[2500,5000]}={}){
    const report={passed:false,scope:'Same current Main/renderer and authored physics scene; previous and current authoritative Worker/client, alternating order; real WebGPU on operator host; diagnostic windows, not display FPS or checkpoint gates',windowMs,warmupMs,results:[]};
    const renderer=engine.renderer,previousResolution=renderer.canvasResolution,viewport=auditGPUInventory(renderer).viewport,scale=renderer.resolutionScale;
    const releaseQuality=engine.quality.suspend();
    try{
        const ref=new URL('./reference-physics-09184/',import.meta.url),current=new URL('../../../',import.meta.url);
        const response=await fetch(new URL('../../../editor/public/audits/physics-ab-manifest.json',import.meta.url),{cache:'no-store'});
        if(!response.ok)throw Error('Concurrent A/B manifest missing');
        const manifest=await response.json();
        report.versions=[await verifyPhysicsModules(ref,manifest.reference),await verifyPhysicsModules(current,manifest.candidate)];
        const {SimulationWorker:Reference}=await import(new URL('src/core/simulation-worker.js',ref));
        const referenceOpen=Reference.openScene.bind(Reference);
        renderer.setCanvasResolution(viewport.canvasWidth,viewport.canvasHeight);
        for(const count of counts){
            const {document,...workload}=makeWorkerScalabilityScene(count,'physics');
            const runs=[];
            for(const order of [['reference','candidate'],['candidate','reference']]){
                const results=[];
                for(const version of order){
                    onProgress(count,version,runs.length+1);
                    const result=await auditRuntimeComparison(engine,document,assets,moduleURL,{scalability:true,windowMs,warmupMs,referenceOpen:version==='reference'?referenceOpen:null});
                    if(result.status!=='measured'||result.workerTargets!==count||!result.budget.withinBudget||result.instanceProcessing.samples!==result.frames||renderer.resolutionScale!==scale||result.viewport.renderWidth!==Math.round(viewport.canvasWidth*scale)||result.viewport.renderHeight!==Math.round(viewport.canvasHeight*scale))throw Error('Concurrent A/B coverage or budget mismatch: '+version+' '+count);
                    results.push(result);
                }
                runs.push({order,results});
            }
            report.results.push({...workload,runs});
        }
        report.passed=true;
    }catch(error){report.error=String(error.message??error);}
    finally{try{renderer.setCanvasResolution(...(previousResolution??[null,null]));}finally{releaseQuality();}}
    return report;
}

// Same deterministic authored workload, two independent authoritative Workers.
// The full reference keeps its normal transferable-buffer reuse.
export async function auditSnapshotTransport(moduleURL,{steps=120,open=(doc,options)=>SimulationWorker.openScene(doc,options)}={}){
    const doc=makeSnapshotDeltaScene();
    let a,b,reference,fullBytes=0,wireBytes=0,deltaSnapshots=0,fullSnapshots=0,fullPackMs=0,deltaPackMs=0,peakWorkerBytes=0,workerTimingBufferBytes=0;
    try{
        a=await open(doc,{moduleURL,startPaused:true});b=await open(doc,{moduleURL,startPaused:true});
        for(let i=0;i<=steps;i++){
            if(i){await Promise.all([a.step(),b.step()]);}
            if(i===Math.floor(steps/2)){
                const poll=await a.exchange(undefined,{capture:false});if(poll.buffer!==undefined)throw Error('Delta poll transferred snapshot');
                // Explicit diagnostic full snapshot drops the acknowledged base.
                const full=await a.snapshot();
                if(full.timing.workerSnapshotRetainedBytes!==0)throw Error('Full snapshot retained a delta base');
            }
            const [x,y]=await Promise.all([a.exchange(undefined,{delta:true}),b.snapshot(reference)]);reference=y.buffer;
            const v=new Uint32Array(x.buffer),w=new Uint32Array(y.buffer);
            if(v.length!==w.length||v.some((word,j)=>word!==w[j])||x.timing.fixedFrame!==y.timing.fixedFrame||JSON.stringify(x.camera)!==JSON.stringify(y.camera))throw Error('Snapshot delta bit parity');
            if(x.timing.workerSnapshotRetainedBytes!==x.deltaWorkerBytes||y.timing.workerSnapshotRetainedBytes!==0||x.timing.workerTimingBufferBytes!==1920||y.timing.workerTimingBufferBytes!==1920)throw Error('Worker explicit snapshot memory accounting');
            workerTimingBufferBytes=x.timing.workerTimingBufferBytes;
            if(x.snapshotEncoding==='delta')deltaSnapshots++;else fullSnapshots++;
            fullBytes+=y.buffer.byteLength;wireBytes+=x.wireBytes;fullPackMs+=y.packMs;deltaPackMs+=x.packMs;peakWorkerBytes=Math.max(peakWorkerBytes,x.deltaWorkerBytes);
        }
        if(deltaSnapshots<steps/2||fullSnapshots<2||wireBytes>=fullBytes||peakWorkerBytes>4*1024*1024)throw Error('Snapshot delta coverage or budget');
        return {passed:true,scope:'two paused actual Workers; 1000 Actants, sparse changes; raw bit equality, full reference transfer reuse; timings diagnostic',steps,snapshots:steps+1,deltaSnapshots,fullSnapshots,fullBytes,wireBytes,reductionPercent:100*(1-wireBytes/fullBytes),fullPackMs,deltaPackMs,peakWorkerBytes,workerTimingBufferBytes,explicitMemoryParity:true,maxBitDifferences:0};
    }finally{await Promise.allSettled([a?.close(),b?.close()]);a?.dispose();b?.dispose();}
}

// Long-run browser audit shares the existing production session, budget checks,
// sampling and cleanup. No forced GC; heap samples are diagnostic, not RSS.
export async function auditWorkerSoak(engine,assets,moduleURL,layout,{onProgress=()=>{},compare=auditRuntimeComparison}={}){
    const r=engine.renderer,results=[],windowMs=100000;
    const cpuLedger=()=>{const m=engine.memoryReport();return Object.fromEntries(['textureSourceBytes','textureDiskSourceBytes','textureDiskPendingBytes','staticGeometrySourceBytes','terrainSourceBytes','audioPCMBytes','importSourcePendingBytes','importDecodedPendingBytes'].map(k=>[k,m[k]]));};
    for(const variant of ['static','physics','animated']){
        if(globalThis.document?.hidden||engine.deviceLoss||engine.disposed){results.push({variant,passed:false,status:'incomplete',error:'Soak interrupted: device unavailable or hidden tab'});continue;}
        try{
            const workload=makeWorkerScalabilityScene(1000,variant,layout);
            if(!workload.document)throw Error('Soak workload unavailable');
            // Direct resize uses authored scale (1.0 in reference profile). The comparison
            // suspends adaptive quality; settle the same baseline before inventory.
            r.resize();
            await r.resources.waitForRetirements();const before=r.resources.inventory(),cpuBefore=cpuLedger(),memory=[];
            const result=await compare(engine,workload.document,assets,moduleURL,{scalability:true,interpolatePoses:variant==='animated',windowMs,warmupMs:1000,onWindowSample:(ms,session)=>{
                const m=engine.memoryReport(),s=session.report();
                memory.push({ms,heapBytes:m.heap?.usedBytes??null,gpuTrackedBytes:m.gpuTrackedBytes,gpuRetiringBytes:m.gpuTrackedRetiringBytes,importSourcePendingBytes:m.importSourcePendingBytes,importDecodedPendingBytes:m.importDecodedPendingBytes,deltaWorkerBytes:s.deltaWorkerBytes,workerTimingBufferBytes:m.workerTimingBufferBytes??null,workerSnapshotRetainedBytes:m.workerSnapshotRetainedBytes??null,workerPhysicsGridRangeBytes:m.workerPhysicsGridRangeBytes??null,workerAnimationFrameAssetBytes:m.workerAnimationFrameAssetBytes??null,workerAnimationFramePoseBytes:m.workerAnimationFramePoseBytes??null,workerPhysicsAuxSharedBytes:m.workerPhysicsAuxSharedBytes??null,workerPhysicsAuxScratchBytes:m.workerPhysicsAuxScratchBytes??null,logicalSnapshotBytes:s.snapshotBytes,wireSnapshotBytes:s.wireSnapshotBytes});
                onProgress(variant,Math.min(windowMs,ms),windowMs);
            }});
            await r.resources.waitForRetirements();const after=r.resources.inventory(),cpuAfter=cpuLedger();
            const released=inventorySignature(before)===inventorySignature(after)&&after.retiringBytes===0&&JSON.stringify(cpuBefore)===JSON.stringify(cpuAfter)&&cpuAfter.importSourcePendingBytes===0&&cpuAfter.importDecodedPendingBytes===0;
            const checks={duration:result.status==='measured'&&result.seconds>=windowMs/1000,continuity:result.droppedSimulationTime===0,budget:result.budget?.withinBudget===true,progress:result.fixedSteps>0&&result.frames>0,release:released,memory:memory.length>=2};
            const passed=Object.values(checks).every(Boolean);
            results.push({variant,passed,released,checks,before,after,cpuBefore,cpuAfter,result,memory});
        }catch(error){results.push({variant,passed:false,status:'error',error:String(error?.message??error),stack:error?.stack??null});}
    }
    const passed=results.length===3&&results.every(x=>x.passed),seconds=results.reduce((n,x)=>n+(x.result?.seconds??0),0);
    return {passed,scope:'three 100 s actual Worker windows; tracked inventory and sampled JS heap, no forced GC or physical memory guarantee',seconds,results,...(!passed?{error:results.filter(x=>!x.passed).map(x=>'Sustained '+x.variant+': '+(x.error??Object.keys(x.checks).filter(k=>!x.checks[k]).join(', '))).join('; ')}:{})};
}
