// Internal CPU-only diagnostic: real simulation Worker, actual scene projection,
// no GPU, no artificial sleep or work in the authoritative fixed step.
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {makeWorkerScalabilityScene} from '../editor/audits/worker-scene-fixture.js';
import {openTestWorker} from './fixtures/simulation-worker-node.js';
const roots=process.argv.slice(2);
if(roots.length!==2)throw Error('Two engine roots required');
const load=(root,path)=>import(pathToFileURL(resolve(root,path)));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
globalThis.requestAnimationFrame=fn=>setTimeout(()=>fn(performance.now()),1000/60);
globalThis.cancelAnimationFrame=clearTimeout;
for(const root of roots){
 const version=JSON.parse(readFileSync(resolve(root,"package.json"),"utf8")).version;
 const runtimePolicy=version==="0.9.212"?"continuity":"best-effort";
 for(const optimized of (runtimePolicy==="continuity"?[false]:[false,true])){
    const {World}=await load(root,'src/core/world.js'),{createWorkerScenePresentation}=await load(root,'src/core/scene.js'),{WorkerSceneSession}=await load(root,'src/core/worker-scene-session.js');
    const world=new World(),mesh={},material={},assets=new Map([['box',mesh],['mat',material]]),renderer={world,meshes:new Set([mesh]),materials:new Set([material]),renderSerial:0};
    const scene=makeWorkerScalabilityScene(5000,'physics').document;
    if(optimized)for(const node of Object.values(scene.entities))if(node.components.rigidbody)delete node.components.rigidbody.allowSleep;
    const projection=createWorkerScenePresentation(renderer,scene,{assets,interpolatePhysics:true});
    const {client,worker}=openTestWorker(pathToFileURL(resolve(root,'src/core/simulation-worker-runtime.js')).href);
    let fault=null,session;
    try{
        Object.assign(client,await client.request('init',{scene:projection.simulationDocument,options:projection.simulationOptions,startPaused:true,clock:{runtimePolicy}}));
        const engine={clock:{fps:60,runtimePolicy},renderer,frameCount:0,canSubmitFrame:()=>true,quality:{resetSampling(){},render(){for(const a of world.actants.values())a.transform.updateSimulation();renderer.renderSerial++;}},trackFrameSubmission(){},onError(error){fault=error;}};
        session=new WorkerSceneSession(engine,client,projection);
        await session.initialize();await session.resume();await delay(2000);
        const before=session.report(),start=performance.now();await delay(4000);const elapsed=(performance.now()-start)/1000,after=session.report();
        if(fault)throw fault;if(!after.timing||!before.timing)throw Error('Missing timing');
        const steps=after.timing.fixedFrame-before.timing.fixedFrame;
        console.log(JSON.stringify({root,version,runtimePolicy,optimized,scope:'5000 authored Actants; real Worker and CPU projection, no GPU; 2s warmup + 4s measured',elapsed,steps,hz:steps/elapsed,debtStart:before.timing.physicsDebt,debtEnd:after.timing.physicsDebt,dropped:after.timing.droppedSimulationTime-before.timing.droppedSimulationTime,snapshots:after.samples-before.samples,polls:after.polls-before.polls,recoverySkips:engine._cpuRecoverySkips??0,budgetLimitedTicks:after.timing.budgetLimitedTicks-before.timing.budgetLimitedTicks,submitted:after.submitted-before.submitted,observedDebtMax:after.observedDebtMax??null,workerStepMeanMs:after.timing.workerStepMeanMs??null,workerStepP95Ms:after.timing.workerStepP95Ms??null,sleepingBodies:after.timing.workerSleepingBodies??null,dynamicBodies:after.timing.workerDynamicBodies??null}));
    }finally{session?.cancelFrame();await session?.inFlight;await client.close();await worker.terminate();projection.dispose();}
}

}
