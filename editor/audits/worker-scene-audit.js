import {getGLBSourceIdentity,resolveGLBSourceActant} from '../../src/assets/glb-identity.js';
import {samplePose} from '../../src/animation/pose.js';
import {World} from '../../src/core/world.js';
import {Clock} from '../../src/core/clock.js';
import {ScriptSystem} from '../../src/core/scripts.js';
import {Physics} from '../../src/physics/physics.js';
import {AnimationSystem} from '../../src/animation/animator.js';
import {SceneManager} from '../../src/core/scene-manager.js';
import {cameraViewTarget,updateCameraController} from '../../src/core/camera.js';
import {stepSimulation} from '../../src/core/simulation-step.js';
import {registerSimulationScripts} from './worker-scene-fixture.js';

// Compare the real thread with the conventional codec/scene manager and fixed
// phase, using a renderer-free *test* reference (no render assets in document).
export async function auditWorkerScene(client,document,{presentation=null,renderer=null,assets=null}={}){
    const world=new World(),clock=new Clock({fps:0,fixedHz:client.fixedHz}),engine={world,root:world.root,renderer:{},clock,physics:new Physics(world),animation:new AnimationSystem(world),camera:null,fixedSystems:new Set(),get time(){return clock.current;}};
    engine.scripts=new ScriptSystem(engine);engine.scenes=new SceneManager(engine);
    registerSimulationScripts(engine.scripts);
    const ids=Object.keys(document.entities),source=JSON.stringify(document),roundTrips=[];
    let maxError=0,referenceMs=0,workerStepMs=0,bytes=0,buffer,markerActivated=false,markerDeactivated=false,mirrorMs=0,mirrorMaxError=0;
    try{
        engine.scenes.load(document,{prepareScripts:true,validateGameplay:true,requireCamera:true});
        engine.animation.update(0,engine.camera,{simulationHz:client.fixedHz,deferRenderPoses:true});
        updateCameraController(engine.camera,null,0,engine.physics);
        if(client.targets.length!==ids.length||new Set(client.targets.map(t=>t.guid)).size!==ids.length||client.targets.some(t=>!ids.includes(t.guid)))throw Error('Worker scene identity mismatch');
        presentation?.bindTargets(client.targets);
        for(let i=0;i<=60;i++){
            if(i){let start=performance.now();clock.tick(start,(dt,t)=>stepSimulation(engine,dt,t),()=>{},{manualFrame:true});referenceMs+=performance.now()-start;
                start=performance.now();const stepped=await client.step();workerStepMs+=performance.now()-start;
                if(stepped.timing.fixedFrame!==i||!stepped.paused)throw Error('Worker scene manual step mismatch');}
            const start=performance.now(),snapshot=await client.snapshot(buffer);roundTrips.push(performance.now()-start);buffer=snapshot.buffer;bytes+=buffer.byteLength;
            if(!snapshot.paused||snapshot.timing.fixedFrame!==clock.fixedFrame||snapshot.timing.droppedSimulationTime!==0||buffer.byteLength!==ids.length*68)throw Error('Worker scene snapshot timing/layout mismatch');
            const values=new Float32Array(buffer);
            for(let j=0;j<client.targets.length;j++){
                const a=world.guids.get(client.targets[j].guid),offset=j*17;
                if(values[offset]!==Number(a.active))throw Error('Worker scene activation mismatch');
                if(a.active){const matrix=a.transform.updateSimulation();for(let k=0;k<16;k++)maxError=Math.max(maxError,Math.abs(values[offset+1+k]-matrix[k]));}
                else if(values.subarray(offset+1,offset+17).some(v=>v!==0))throw Error('Inactive matrix contains stale data');
            }
            if(snapshot.camera?.guid!==engine.camera.guid)throw Error('Worker scene camera identity mismatch');
            if(presentation){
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
        return {passed:true,scope:'authored v2 scene; conventional fixed phase vs actual Worker; no GPU, remote input or runtime topology changes',actants:ids.length,steps:60,comparedSnapshots:roundTrips.length,maxError,markerActivated,markerDeactivated,positionX:player.transform.position[0],ballY:ball.transform.position[1],snapshotBytes:buffer.byteLength,transferredSnapshotBytes:bytes,referenceStepMs:referenceMs,workerStepRoundTripMs:workerStepMs,snapshotP50Ms:roundTrips[Math.floor(roundTrips.length*.5)],snapshotP95Ms:roundTrips[Math.ceil(roundTrips.length*.95)-1],snapshotMaxMs:roundTrips.at(-1),...(presentation?{presentation:{passed:true,mirrors:presentation.mirrorCount,maxError:mirrorMaxError,applyTotalMs:mirrorMs,sharedAssets:true}}:{})};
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
                if(a.active)maxMatrixError=Math.max(maxMatrixError,compare(m,a.transform.updateSimulation()));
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
    return {passed:true,scope:'authored GLB visual binding, fixed topology, no local animator or interpolation',mirrors:visual.length,registeredMeshes:meshes.length,activeMeshes:2,comparedSnapshots,maxMatrixError,maxPoseError,...(client.morphs?.length?{morphStates:client.morphs.length,maxMorphError}:{}),applyTotalMs,sharedAssets:true,localAnimator:false,snapshotBytes:buffer.byteLength};
}

// Actual worker vs conventional fixed phase, with processed input and the
// existing PhysicsPresentation. The conventional reference never consumes a
// snapshot; it advances from the same commands and exposes its own transforms.
export async function auditWorkerInput(client,document){
    const {SimulationInput,readPlayerControls,cameraRelativeMove}=await import('../../src/core/input.js');
    const {PhysicsPresentation}=await import('../../src/core/physics-presentation.js');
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
        return {passed:true,scope:'processed input, fixed topology rigid scene, existing source-side TRS/rate interpolation; no skinned interpolation or autonomous browser input pumping',steps:90,snapshots,visualSnapshots,changedSamples,maxError,maxVisualError,peakY,initial,final,snapshotBytes:paused.buffer.byteLength,inputRoundTripTotalMs:inputMs,visualRoundTripTotalMs:visualMs};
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
    return {passed:true,scope:'consumer-side sampled local TRS and morph; fixed topology, unchanged external matrices, continuous linear tracks only',comparedSnapshots:exact.comparedSnapshots,visualSamples,interpolatedRigs,changedSamples,maxPoseError,maxMorphError,maxMatrixError,exactPreserved,loopSnap,skippedSnap,pauseSnap,snapshotBytes:exact.snapshotBytes,sampleTotalMs,localAnimator:false};
}

// Exercise the public engine runtime, not a manually stepped worker protocol.
// Synthetic input in the browser uses the real Input event handlers; Node
// supplies the same processed controls via a test-only driver.
export async function auditWorkerSession(engine,document,assets,driveInput=null,options={interpolatePhysics:true}){
    const before=engine.clock.fixedFrame,originalFPS=engine.clock.fps,world=engine.world,canvas=engine.renderer.canvas;
    const initialOwners=world.actants.size,meshCount=engine.renderer.meshes.size,materialCount=engine.renderer.materials.size;
    const originalAdmission=engine.canSubmitFrame,tabIndex=canvas?.tabIndex;
    const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const wait=async predicate=>{const deadline=performance.now()+5000;while(!predicate()){if(performance.now()>deadline)throw Error('Worker session did not advance');await delay(10);}};
    const drive=driveInput??(pressed=>{canvas.tabIndex=0;canvas.focus({preventScroll:true});canvas.dispatchEvent(new KeyboardEvent(pressed?'keydown':'keyup',{code:'KeyW',bubbles:true}));});
    let session;
    try{
        session=await engine.openWorkerScene(document,{assets,remoteInput:true,...options});
        if(session.running||session.timing.fixedFrame!==0||engine.clock.fixedFrame!==before)throw Error('Worker session initial ownership');
        let conventionalRejected=false;try{engine.start();}catch(error){if(!/Close worker scene/.test(error.message))throw error;conventionalRejected=true;}
        if(!conventionalRejected)throw Error('Conventional simulation was allowed during worker session');
        const first=await session.step();if(first.fixedFrame!==1||session.running)throw Error('Worker session step mismatch');
        const start=world.guids.get('worker-npc').transform.updateSimulation().slice(),submitted=session.submitted,published=session.published,snapshots=session.samples,snapshotBytes=session.snapshotBytes;
        // Force graphic backpressure, while input and simulation still run.
        engine.canSubmitFrame=()=>false;engine.setFPS(1);
        await session.resume();drive(true);
        await wait(()=>session.timing.fixedFrame>=first.fixedFrame+15&&session.inputSamples>=3);
        drive(false);await session.pause();
        const end=world.guids.get('worker-npc').transform.updateSimulation(),movement=Math.hypot(end[12]-start[12],end[14]-start[14]);
        const paused=session.report(),pausedBytes=session.buffer.byteLength;
        if(movement<.05||paused.submitted!==submitted||paused.published!==published+1||paused.samples!==snapshots+1||paused.snapshotBytes!==snapshotBytes+session.buffer.byteLength||paused.polls<3||paused.timing.droppedSimulationTime!==0||engine.clock.fixedFrame!==before||engine.time.fixedFrame!==paused.timing.fixedFrame)throw Error('Worker session input, backpressure or clock ownership');
        await delay(80);
        if(session.timing.fixedFrame!==paused.timing.fixedFrame||session.samples!==paused.samples)throw Error('Paused worker session advanced');
        engine.canSubmitFrame=originalAdmission;engine.setFPS(60);
        const stepped=await session.step();if(stepped.fixedFrame!==paused.timing.fixedFrame+1)throw Error('Worker session manual step was not exact');
        await session.resume();await wait(()=>session.timing.fixedFrame>=stepped.fixedFrame+4&&session.submitted>submitted);
        const live=session.report();await session.close();const count=session.samples;
        await delay(60);
        if(!session.closed||session.samples!==count||engine._workerScene||world.actants.size!==initialOwners||engine.renderer.meshes.size!==meshCount||engine.renderer.materials.size!==materialCount||engine.clock.fixedFrame!==before)throw Error('Worker session close/resource mismatch');
        // Immediate engine stop must also prevent stale callbacks and release mirrors.
        session=await engine.openWorkerScene(document,{assets,remoteInput:true,...options});await session.resume();engine.stop();await delay(50);
        if(!session.closed||engine._workerScene||world.actants.size!==initialOwners)throw Error('Worker session abort mismatch');
        return {passed:true,scope:'engine-owned opt-in '+(options.interpolatePoses?'animated GLB':'rigid')+' scene; autonomous Worker and rAF input/snapshot pump, native input handlers or test processed controls; fixed topology',conventionalRejected,initialStep:first.fixedFrame,stepsWhileGraphicsRejected:paused.timing.fixedFrame-first.fixedFrame,inputSamples:paused.inputSamples,movement,graphicsSubmissionsDuringRejection:paused.submitted-submitted,visualPublicationsDuringRejection:paused.published-published-1,snapshotsDuringRejection:paused.samples-snapshots-1,transferredBytesDuringRejection:paused.snapshotBytes-snapshotBytes-pausedBytes,timingPolls:paused.polls,dropped:paused.timing.droppedSimulationTime,pausedStable:true,manualStep:true,resumed:true,submitted:live.submitted,localClockUnchanged:true,closed:true,aborted:true,sharedAssets:true,...(options.interpolatePoses?{interpolatedRigs:live.interpolatedRigs,interpolatedSamples:live.interpolatedSamples}:{})};
    }finally{
        engine.canSubmitFrame=originalAdmission;engine.setFPS(originalFPS);await session?.close();
        if(!driveInput&&canvas)canvas.tabIndex=tabIndex;
    }
}

// Combined mode has distinct exact and sampled matrix blocks. Check controlled
// fractions against the fixed endpoints and the independent clip sampler,
// then restore exact state. The live session is audited separately.
export async function auditWorkerCombinedMotion(engine,document,assets,onSample=null){
    const before=engine.clock.fixedFrame,world=engine.world,renderer=engine.renderer,owners=world.actants.size;
    let session,buffer,maxMotionError=0,maxCameraError=0,maxPoseError=0,maxMorphError=0,visualSamples=0,interpolatedRigs=0,exactPreserved=true;
    const diff=(a,b)=>{if(a.length!==b.length||a.some(v=>!Number.isFinite(v)))throw Error('Combined sample layout');let error=0;for(let i=0;i<a.length;i++)error=Math.max(error,Math.abs(a[i]-b[i]));return error;};
    const midpoint=(a,b)=>a.map((v,i)=>(v+b[i])*.5);
    const sample={focused:true,character:{x:0,z:1,jump:false},camera:{x:0,y:0,z:0,dx:0,dy:0,wheel:0,buttons:0,locked:false,fast:false}};
    try{
        session=await engine.openWorkerScene(document,{assets,remoteInput:true,interpolatePhysics:true,interpolatePoses:true,morph:true});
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
                let rejected=false;try{projection.apply(invalid);}catch(error){if(!/invalid combined interpolation matrix/.test(error.message))throw error;rejected=true;}
                if(!rejected||diff(read().root,current.root))throw Error('Invalid combined sample changed presentation');
            }
            const intermediate=projection.sample(.5);if(intermediate.interpolatedRigs!==2)throw Error('Combined motion did not interpolate at step '+i);
            const observed=read(),time=(i-.5)/client.fixedHz;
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
        if(movement<.3||engine.clock.fixedFrame!==before)throw Error('Combined movement or Clock ownership');
        const bytes=buffer.byteLength;
        await client.step();await client.step();let cut=await client.visualSnapshot(buffer,.5);buffer=cut.buffer;projection.apply(cut);
        const skippedSnap=projection.sample(.5).interpolatedRigs===0;
        await client.pause();cut=await client.visualSnapshot(buffer,.5);projection.apply(cut);
        const pauseSnap=projection.sample(.5).interpolatedRigs===0;
        if(!skippedSnap||!pauseSnap)throw Error('Combined discontinuity interpolated');
        await session.close();if(world.actants.size!==owners)throw Error('Combined resources not released');
        return {passed:true,scope:'authored moving GLB, camera and morph; fixed topology; controlled producer phase and consumer joint interpolation',steps:12,visualSamples,interpolatedRigs,movement,maxMotionError,maxCameraError,maxPoseError,maxMorphError,exactPreserved,skippedSnap,pauseSnap,invalidRejected:true,snapshotBytes:bytes,localClockUnchanged:true};
    }finally{await session?.close();}
}
