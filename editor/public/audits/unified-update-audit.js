import {isConstrainedHardware} from '../../../src/gpu/resource-policy.js';
import { Clock } from '../../../src/core/clock.js';
import { World } from '../../../src/core/world.js';
import { Script, ScriptSystem } from '../../../src/core/scripts.js';
import { Physics } from '../../../src/physics/physics.js';
import { AnimationSystem } from '../../../src/animation/animator.js';
import { createSkeleton, createAnimationClip } from '../../../src/animation/pose.js';
import { updateCameraController, cameraViewTarget } from '../../../src/core/camera.js';
import { PhysicsPresentation } from '../../../src/core/physics-presentation.js';
import { multiply } from '../../../src/core/math.js';
import { stepSimulation } from '../../../src/core/simulation-step.js';
import { cameraRelativeMove } from '../../../src/core/input.js';
import { configureSimulation } from './async-simulation-fixture.js';
import { auditDynamics,auditMassDynamics,auditMassSpatial } from './dynamic-audit.js';
import { auditPoseHotPath } from './animation-audit.js';

// Isolated CPU audit: identical simulated input at different presentation caps.
// Measures presentation coherence, smoothness and simulation independence.
export function auditUnifiedUpdate() {
    const results=[];
    for(const scriptHz of [60,30,15,5]) for(const fps of [15,30,60,120]) {
        const world=new World(),clock=new Clock({fps}),engine={world,clock},physics=new Physics(world),animation=new AnimationSystem(world),scripts=new ScriptSystem(engine);
        const player=world.createActant('Player');player.addComponent('character',{gravityScale:0,speed:2});
        const sword=world.createActant('Sword');player.addChild(sword);
        const skeleton=createSkeleton([{name:'root'},{name:'RightHand',parent:0,translation:[1,1,0]}]);
        const q=Math.SQRT1_2,clip=createAnimationClip(skeleton,{duration:1,tracks:[{joint:0,path:'rotation',times:[0,.5,1],values:[0,0,0,1,0,0,q,q,0,0,0,1]}]});
        player.addComponent('animator',{skeleton,clip,attachments:[null,sword],updateHz:60});
        const camera=world.createActant('Camera');camera.addComponent('camera');camera.addComponent('cameraController',{mode:'lookAt',target:sword.guid,lookHeight:0});camera.transform.setPosition(0,4,-5);
        const presentation=new PhysicsPresentation(world);
        Object.assign(engine,{physics,animation,scripts,camera,physicsPresentation:presentation,fixedSystems:new Set()});
        animation.update(0,camera,{simulationHz:60});
        updateCameraController(camera,null,0,physics);
        const counter={calls:0,dt:0,slowCalls:0,slowDt:0};
        class Movement extends Script {static updateHz=scriptHz;onInitialize(){physics.setCharacterMove(this.actant,1,0);}onUpdate(){if(arguments.length||this.actant!==player)throw Error('Unified script contract');counter.calls++;counter.dt+=this.dt;physics.setCharacterMove(this.actant,1,0);}}
        class Ambient extends Script {static updateHz=15;onUpdate(){counter.slowCalls++;counter.slowDt+=this.dt;}}
        scripts.add(player,Movement);scripts.add(player,Ambient);
        let maxSwordError=0,maxCameraError=0,maxPhysicsError=0,maxTrajectoryError=0,frames=0,heldFrames=0,lastX;
        try {
            for(let i=0;i<=120;i++)clock.tick(i*1000/120,(dt,timing)=>stepSimulation(engine,dt,timing),(dt,alpha,legacy,timing)=>{
                presentation.begin(alpha,timing.fixedFrame);
                const fixedCamera=Array.from(camera.transform.updateSimulation()),fixedView=Array.from(camera.getComponent('cameraController').viewDelta);
                try{if(world.presentationEpoch)updateCameraController(camera,null,0,physics,presentation);
                const expected=multiply(player.transform.update(),animation.getPose(player).model.subarray(16,32)),actual=sword.transform.update(),cm=camera.transform.update(),point=cameraViewTarget(camera,cm);
                maxSwordError=Math.max(maxSwordError,...actual.map((v,j)=>Math.abs(v-expected[j])));
                maxCameraError=Math.max(maxCameraError,...point.map((v,j)=>Math.abs(v-actual[12+j])));
                if(fixedCamera.some((v,j)=>v!==camera.transform.updateSimulation()[j])||fixedView.some((v,j)=>v!==camera.getComponent('cameraController').viewDelta[j]))throw Error('Presentation mutated authoritative camera');
                maxPhysicsError=Math.max(maxPhysicsError,Math.abs(player.transform.updateSimulation()[12]-player.transform.position[0]));
                const x=player.transform.update()[12];
                maxTrajectoryError=Math.max(maxTrajectoryError,Math.abs(x-2*Math.max(0,timing.time-clock.step)));
                if(lastX===x)heldFrames++;lastX=x;frames++;
                }finally{presentation.end();}
            });
            const result={fps,scriptHz,frames,steps:clock.fixedFrame,...counter,positionX:player.transform.position[0],maxSwordError,maxCameraError,maxPhysicsError,maxTrajectoryError,heldFrames};
            if(counter.calls!==scriptHz||clock.fixedFrame!==60||frames!==fps+1||counter.slowCalls!==15||Math.abs(counter.dt-1)>1e-8||Math.abs(counter.slowDt-1)>1e-8||maxSwordError>1e-5||maxCameraError>1e-5||maxPhysicsError>1e-5||maxTrajectoryError>1e-5||heldFrames>(fps===120?2:fps===60?1:0)||Math.abs(result.positionX-2)>1e-4)throw Error('Unified Update regression: '+JSON.stringify(result));
            results.push(result);
        }finally{scripts.dispose();}
    }
    return {passed:true,mode:'CPU synthetic timestamps; independent script and presentation rates; real physics, scripts, skeletal pose and camera; physical TRS interpolation; no GPU render',results,stress:auditTemporalStress(),camera:auditCameraParity(),physicsHotPath:{passed:true,...auditDynamics(),mass:auditMassDynamics(),spatial:auditMassSpatial()},poseHotPath:auditPoseHotPath()};
}

// Long graphics intervals without blocking the simulation thread. The same
// authoritative fixture is also run by the independent Worker laboratory.
export function auditTemporalStress(){
    const results=[];
    for(const fps of [240,20,1,.1]){
        const world=new World(),clock=new Clock({fps}),physics=new Physics(world),animation=new AnimationSystem(world);
        const engine={world,clock,physics,animation,camera:null,fixedSystems:new Set()};engine.scripts=new ScriptSystem(engine);
        const fixture=configureSimulation(engine);animation.update(0,null,{simulationHz:60});
        try{
            for(let i=0;i<=2400;i++)clock.tick(i*1000/240,(dt,timing)=>stepSimulation(engine,dt,timing),()=>{});
            const result={fps,steps:clock.fixedFrame,frames:clock.frame,...fixture.metrics(),dropped:clock.droppedTime};
            if(result.steps!==600||result.calls!==600||result.rayMisses||result.maxPoseAge>1e-5||Math.abs(result.positionX-100)>.001||result.arrivedAt===null||Math.abs(result.arrivedAt-10)>1e-8||result.dropped>1e-8)throw Error('Temporal stress regression '+JSON.stringify(result));
            results.push(result);
        }finally{engine.scripts.dispose();}
    }
    return {passed:true,results};
}

// Same fixed input trace, including mouse deltas and a rotating follow target.
// Compare every completed simulation step, not just the endpoint.
export function auditCameraParity(){
    const results=[];
    for(const mode of ['firstPerson','thirdPerson','orbit','topDown','lookAt','freeFly','wasdFly']){
        let reference;
        for(const interpolate of [false,true]){
            for(const fps of [60,20,1,.1,120]){
                const world=new World(),clock=new Clock({fps}),physics=new Physics(world),animation=new AnimationSystem(world);
                const camera=world.createActant('Camera'),target=world.createActant('Target'),player=world.createActant('Player');
                camera.transform.setPosition(0,2,-5);camera.addComponent('camera');camera.addComponent('cameraController',{mode,target:target.guid});
                player.addComponent('character',{playerInput:true,cameraRelative:true,speed:2,gravityScale:0});
                const presentation=interpolate?new PhysicsPresentation(world):null;
                let reads=0;
                const engine={world,clock,physics,animation,camera,physicsPresentation:presentation,fixedSystems:new Set(),
                    input:{readCameraControls(){reads++;return {x:0,y:0,z:1,dx:reads===15?20:0,dy:0,wheel:0,buttons:2};}},
                    _readPlayerInput:()=>({x:0,z:1,jump:false}),_cameraRelativeMove:(x,z)=>cameraRelativeMove(camera,x,z)};
                engine.scripts=new ScriptSystem(engine);
                class Turn extends Script{onUpdate(){this.actant.transform.rotateAt(0,Math.PI/2,0).moveAt(1,0,0);}}
                engine.scripts.add(target,Turn);updateCameraController(camera,null,0,physics);
                const trace=[];let maxError=0,frames=0;
                try{
                    for(let i=0;i<=120;i++)clock.tick(i*1000/120,(dt,t)=>{
                        stepSimulation(engine,dt,t);
                        const sample=[...player.transform.position,...camera.transform.updateSimulation(),...cameraViewTarget(camera,camera.transform.updateSimulation(),true)];
                        if(reference)maxError=Math.max(maxError,...sample.map((v,j)=>Math.abs(v-reference[trace.length][j])));
                        trace.push(sample);
                    },(dt,alpha,legacy,t)=>{
                        frames++;if(!presentation)return;
                        const auth=JSON.stringify([Array.from(camera.transform.updateSimulation()),camera.getComponent('cameraController').viewDelta,camera.getComponent('cameraController').controlState,reads]);
                        presentation.begin(alpha,t.fixedFrame);
                        try{if(world.presentationEpoch)updateCameraController(camera,null,0,physics,presentation);cameraViewTarget(camera);}
                        finally{presentation.end();}
                        if(auth!==JSON.stringify([Array.from(camera.transform.updateSimulation()),camera.getComponent('cameraController').viewDelta,camera.getComponent('cameraController').controlState,reads]))throw Error('Camera presentation changed simulation or input');
                    });
                    const expectedReads=['firstPerson','thirdPerson','orbit','freeFly','wasdFly'].includes(mode)?60:0;
                    if(clock.fixedFrame!==60||clock.droppedTime>1e-8||reads!==expectedReads||maxError>1e-6)throw Error('Camera parity regression '+JSON.stringify({mode,interpolate,fps,reads,maxError,steps:clock.fixedFrame}));
                    reference??=trace;
                    results.push({mode,interpolate,fps,frames,steps:clock.fixedFrame,inputReads:reads,maxError,position:Array.from(player.transform.position)});
                }finally{engine.scripts.dispose();presentation?.reset();}
            }
        }
    }
    return {passed:true,results};
}

// Required suites must report success; feasibility studies may explicitly
// decline admission on small hardware, but an unknown or failed run is not OK.
export function completeAuditPassed(report){
    const passed=key=>report[key]?.passed===true;
    const feasible=key=>report[key]?.status==='not-admitted'||(report[key]?.status==='completed'&&passed(key));
    return report.mode==='complete'&&!report.error&&!report.restoreError&&
        ['cpu','worker','workerScene','renderWork','nativeVertexPacking','nativeTextures','physicsAB','product','deviceLifecycle','packagedRuntime'].every(passed)&&
        report.gpu?.status==='completed'&&feasible('adaptivePhysics')&&feasible('physicsIslands')&&
        (passed('localTextureGLB')||report.localTextureGLB?.status==='not-selected');
}

export function assessBestEffortCase(row,{fixedHz=60,targetSubmissions=28,requireCadence=true}={}){
    const p=row.workerPipeline,limit=2/fixedHz;
    const checks={coverage:row.status==='measured'&&row.workerTargets===5000&&p?.dynamicBodies===4997&&row.seconds>=10,
        actualMode:row.qualityEnd?.active===true&&row.instanceProcessing?.samples===row.frames&&Number.isInteger(p?.sleepingBodies)&&(requireCadence?p.sleepingBodies>0:p.sleepingBodies===0),
        boundedDebt:[row.physicsDebtEndSeconds,p?.observedDebtMaxSeconds].every(x=>Number.isFinite(x)&&x>=0&&x<=limit+1e-9),
        noRecoverySkips:row.cpuRecoverySkips===0,progress:row.fixedSteps>0&&row.frames>0&&Number.isFinite(row.droppedSimulationTime)&&row.droppedSimulationTime>=0,
        budget:row.budget?.withinBudget===true,policy:p?.runtimePolicy==='best-effort',
        telemetry:Number.isFinite(p?.workerStepMeanMs)&&Number.isFinite(p?.workerStepP95Ms)&&p.workerStepSamples>0,
        cadence:row.submissionsPerSecond>=targetSubmissions&&Number.isFinite(row.frameIntervalsMs?.p95)&&row.frameIntervalsMs.p95<=2000/targetSubmissions};
    return {checks,passed:Object.entries(checks).every(([key,value])=>value||key==='cadence'&&!requireCadence),requireCadence,simulationTimePreserved:row.droppedSimulationTime===0};
}
// The operator approved best effort for genuinely constrained reference hosts.
// A budget preset alone does not establish the hardware class.
export function checkpointSimulationPolicy(env){
    const constrained=v=>Number.isFinite(v)&&v>0&&v<=4;
    return env?.mode==='reference-4gb'&&env.hardwareEmulated===false&&(constrained(env.deviceMemoryHint)||constrained(env.logicalProcessors))?'best-effort':'continuity';
}
function bestEffortCheckpoint(b){
    if(!b)return null;
    if(b.passed===false||b.validationError||b.error)return false;
    if(b.passed!==true||b.status!=='passed'||b.fixedHz!==60||b.targetSubmissions!==28||b.windowMs!==10000||b.results?.length!==2)return null;
    const active=b.results.find(x=>x.optimized===false),optimized=b.results.find(x=>x.optimized===true);
    if(!active||!optimized)return null;
    return assessBestEffortCase(active,{requireCadence:false}).passed&&assessBestEffortCase(optimized).passed;
}

// Checkpoint evidence is stricter than the functional suite. A supported but
// unmeasured case is not a pass; missing optional hardware is not a regression.
export function assessCheckpoint(report){
    const checks={};
    const check=(name,value)=>{checks[name]=value===true?'pass':value===false?'fail':'incomplete';};
    const scale=report.workerScene?.scalability,glb=report.localTextureGLB;
    const env=report.auditEnvironment,targets=glb?.performanceTargets;
    const cases=scale?.results??[];
    const expected=[1000,2500,5000].flatMap(count=>['static','physics','animated'].map(variant=>`${count}-${variant}`));
    const measured=cases.filter(x=>x.status==='measured');
    check('functional',report.passed===true);
    check('referenceProfile',env?.mode==='reference-4gb'?env.referencePassed:null);
    check('scalabilityCoverage',scale?.complete===true&&measured.length===expected.length&&expected.every(key=>measured.some(x=>`${x.count}-${x.variant}`===key))?true:null);
    const strictContinuity=measured.some(x=>Number.isFinite(x.droppedSimulationTime)&&x.droppedSimulationTime>0)?false:measured.length===expected.length&&measured.every(x=>x.droppedSimulationTime===0)?true:null;
    const simulationPolicy=checkpointSimulationPolicy(env);
    check('simulationContinuity',simulationPolicy==='best-effort'?bestEffortCheckpoint(report.workerScene?.bestEffort):strictContinuity);
    check('scalabilityBudget',cases.some(x=>x.status==='budget-exceeded'||x.budget?.withinBudget===false)?false:measured.length===expected.length&&measured.every(x=>x.budget?.withinBudget===true)?true:null);
    check('referenceGLB',glb?.status==='loaded'&&glb.referenceFixture===true?true:null);
    check('glbRelease',glb?.released);
    check('glbBudget',glb?.accountedBudget?.passed);
    check('persistentReload',glb?.persistentReload?.passed);
    check('bc7RegionalParity',report.nativeTextures?.regionalCompression?.passed);
    const timingNames=['coldRafUnder100ms','warmRafUnder100ms','coldMaxSliceUnder32ms','coldRGBAWriteUnder32ms','warmMaxSliceUnder32ms'];
    check('importTiming',timingNames.some(k=>targets?.[k]===false)?false:timingNames.every(k=>targets?.[k]===true)&&glb.browserRaf?.samples>0&&glb.persistentReload?.browserRaf?.samples>0?true:null);
    const cycles=glb?.reloadCycles;
    check('repeatedRelease',cycles?.passed===false||cycles?.results?.some(x=>x.released===false)?false:cycles?.passed===true&&cycles.coldRelease?.released===true&&cycles.results?.length===3&&cycles.results.every((x,i)=>x.cycle===i+1&&x.released===true)?true:null);
    check('repeatedTiming',cycles?.results?.some(x=>x.rafMaxMs>100||x.maxSliceMs>=32)?false:cycles?.results?.length===3&&cycles.results.every(x=>x.rafSamples>0&&Number.isFinite(x.rafMaxMs)&&Number.isFinite(x.maxSliceMs))?true:null);
    const transport=report.workerScene?.snapshotTransport,soak=report.workerScene?.soak,windows=soak?.results??[];
    check('snapshotDelta',transport?.passed===false||transport?.maxBitDifferences>0||transport?.peakWorkerBytes>4*1024*1024?false:transport?.passed===true&&transport.steps>=120&&transport.snapshots===transport.steps+1&&transport.deltaSnapshots+transport.fullSnapshots===transport.snapshots&&transport.deltaSnapshots>=transport.steps/2&&transport.fullSnapshots>=2&&transport.wireBytes>0&&transport.wireBytes<transport.fullBytes&&transport.maxBitDifferences===0&&Number.isFinite(transport.peakWorkerBytes)?true:null);
    check('sustainedStability',soak?.passed===false||windows.some(x=>x.passed===false||x.released===false||x.result?.droppedSimulationTime>0||x.result?.budget?.withinBudget===false)||soak?.validationError?false:soak?.passed===true&&soak.seconds>=300&&soak.validationError===null&&windows.length===3&&['static','physics','animated'].every(v=>windows.some(x=>x.variant===v&&x.passed===true&&x.released===true&&x.result?.status==='measured'&&x.result.seconds>=100&&x.result.droppedSimulationTime===0&&x.result.budget?.withinBudget===true&&x.result.frames>0&&x.result.fixedSteps>0&&x.memory?.length>=2))?true:null);
    check('referenceCache',glb?.referenceFixture===true&&cycles?.results?.length===3?cycles.results.every(x=>x.cacheHits===glb.textures?.length&&x.rangeBytes===glb.residentBytes):null);
    const values=Object.values(checks);
    return {status:values.includes('fail')?'failed':values.includes('incomplete')?'incomplete':'passed',checks,simulationPolicy,strictSimulationContinuity:strictContinuity===null?'incomplete':strictContinuity?'pass':'fail',scope:'reference functional checkpoint for declared simulation policy; best-effort permits reported time loss; strict continuity reported separately; not sustained FPS, mobile certification or physical memory; GLB identity by name/size/triangle count, not content hash'};
}

// Diagnostic evidence is additive: never certify hardware from browser hints,
// nor reinterpret submissions as displayed FPS or tracked bytes as physical RAM.
export function assessLowEndEvidence(report){
    const env=report.auditEnvironment,glb=report.localTextureGLB,finite=x=>Number.isFinite(x)?x:null;
    const memoryHint=finite(env?.deviceMemoryHint),logicalProcessors=finite(env?.logicalProcessors);
    const referenceHints=env?.mode==='reference-4gb'&&env.hardwareEmulated===false&&isConstrainedHardware(memoryHint,logicalProcessors,'both');
    const hardwareClass=referenceHints?'reference-hints':memoryHint>4||logicalProcessors>4?'nonreference-hints':'unverified';
    return {scope:'Diagnostic only; browser hints do not identify CPU/GPU or physical RAM; no hardware emulation or display FPS inferred',hardwareClass,memoryHint,logicalProcessors,
        hardwareEmulated:env?.hardwareEmulated??null,checkpointStatus:report.checkpoint?.status??'unknown',
        physicalCertification:{status:referenceHints?'pending-operator-verification':'not-established',requiredConsecutivePasses:2,physicalMemoryMeasured:false,displayFPSMeasured:false,systemMemorySamples:report.hostMemory?.samples?.filter(x=>x.status==='measured').length??0,deviceLifecyclePassed:report.deviceLifecycle?.passed??null},
        diagnosticTargets:{simulationHz:60,submissionHz:30,bestEffortSubmissionHz:28},
        bestEffortStatus:report.workerScene?.bestEffort?.status??'unmeasured',
        scalability:(report.workerScene?.scalability?.results??[]).map(x=>({count:x.count,variant:x.variant,status:x.status,simulationHz:finite(x.fixedStepsPerWallSecond),droppedSeconds:finite(x.droppedSimulationTime),debtStartSeconds:finite(x.physicsDebtStartSeconds),debtEndSeconds:finite(x.physicsDebtEndSeconds),budgetLimitedTicks:finite(x.budgetLimitedTicks),cpuRecoverySkips:finite(x.cpuRecoverySkips),recoveryLevelEnd:finite(x.workerPipeline?.recoveryLevelEnd),submissionHz:finite(x.submissionsPerSecond),submissionIntervalP95Ms:finite(x.frameIntervalsMs?.p95),cpuSubmitP95Ms:finite(x.cpuSubmitMs?.p95),gpuTrackedPeakBytes:finite(x.gpuTrackedObservedPeakBytes),budgetWithin:x.budget?.withinBudget??null,snapshotPackMeanMs:finite(x.workerPipeline?.snapshotPackMeanMs),snapshotApplyMeanMs:finite(x.workerPipeline?.snapshotReconcileApplyMeanMs),snapshotRoundTripMeanMs:finite(x.workerPipeline?.snapshotRoundTripMeanMs)})),
        import:{status:glb?.status??'unknown',coldRafMaxMs:finite(glb?.browserRaf?.maxGapMs),coldSliceMaxMs:finite(glb?.importPerformance?.maxSliceMs),coldRGBAWriteMaxMs:finite(glb?.importPerformance?.stages?.textureRGBAUpload?.maxMs),geometryUpload:glb?.importPerformance?.geometryPreparation??null,timingTargets:glb?.performanceTargets??null},
        productCertification:report.productCertification?.status??'unknown'};
}

// A failed independent audit is evidence, not a reason to suppress later audits.
// The caller still owns fixture cleanup and decides whether a lost device or
// hidden tab makes later GPU work unsafe.
export async function recordAudit(target,key,run){
    try{return target[key]=await run();}
    catch(error){return target[key]={passed:false,status:'error',error:String(error?.message??error),stack:error?.stack??null};}
}
