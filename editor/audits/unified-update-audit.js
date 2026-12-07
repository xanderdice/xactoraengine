import { Clock } from '../../src/core/clock.js';
import { World } from '../../src/core/world.js';
import { Script, ScriptSystem } from '../../src/core/scripts.js';
import { Physics } from '../../src/physics/physics.js';
import { AnimationSystem } from '../../src/animation/animator.js';
import { createSkeleton, createAnimationClip } from '../../src/animation/pose.js';
import { updateCameraController, cameraViewTarget } from '../../src/core/camera.js';
import { PhysicsPresentation } from '../../src/core/physics-presentation.js';
import { multiply } from '../../src/core/math.js';
import { stepSimulation } from '../../src/core/simulation-step.js';
import { cameraRelativeMove } from '../../src/core/input.js';
import { configureSimulation } from './async-simulation-fixture.js';
import { auditDynamics } from './dynamic-audit.js';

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
    return {passed:true,mode:'CPU synthetic timestamps; independent script and presentation rates; real physics, scripts, skeletal pose and camera; physical TRS interpolation; no GPU render',results,stress:auditTemporalStress(),camera:auditCameraParity(),physicsHotPath:{passed:true,...auditDynamics()}};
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
