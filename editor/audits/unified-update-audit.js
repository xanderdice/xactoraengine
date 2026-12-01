import { Clock } from '../../src/core/clock.js';
import { World } from '../../src/core/world.js';
import { Script, ScriptSystem } from '../../src/core/scripts.js';
import { Physics } from '../../src/physics/physics.js';
import { AnimationSystem } from '../../src/animation/animator.js';
import { createSkeleton, createAnimationClip } from '../../src/animation/pose.js';
import { updateCameraController } from '../../src/core/camera.js';
import { PhysicsPresentation } from '../../src/core/physics-presentation.js';
import { multiply } from '../../src/core/math.js';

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
        const counter={calls:0,dt:0,slowCalls:0,slowDt:0};
        class Movement extends Script {static updateHz=scriptHz;onInitialize(){physics.setCharacterMove(this.actant,1,0);}onUpdate(){if(arguments.length||this.actant!==player)throw Error('Unified script contract');counter.calls++;counter.dt+=this.dt;physics.setCharacterMove(this.actant,1,0);}}
        class Ambient extends Script {static updateHz=15;onUpdate(){counter.slowCalls++;counter.slowDt+=this.dt;}}
        scripts.add(player,Movement);scripts.add(player,Ambient);
        let maxSwordError=0,maxCameraError=0,maxPhysicsError=0,maxTrajectoryError=0,frames=0,heldFrames=0,lastX;
        try {
            for(let i=0;i<=120;i++)clock.tick(i*1000/120,(dt,timing)=>{scripts.step(dt);presentation.capture(physics,timing.fixedFrame);physics.step(dt);presentation.complete();},(dt,alpha,legacy,timing)=>{
                presentation.begin(alpha,timing.fixedFrame);
                try{animation.update(dt,camera);updateCameraController(camera,null,dt,physics);
                const expected=multiply(player.transform.update(),animation.getPose(player).model.subarray(16,32)),actual=sword.transform.update(),cm=camera.transform.update(),delta=camera.getComponent('cameraController').viewDelta;
                maxSwordError=Math.max(maxSwordError,...actual.map((v,j)=>Math.abs(v-expected[j])));
                maxCameraError=Math.max(maxCameraError,...delta.map((v,j)=>Math.abs(cm[12+j]+v-actual[12+j])));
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
    return {passed:true,mode:'CPU synthetic timestamps; independent script and presentation rates; real physics, scripts, skeletal pose and camera; physical TRS interpolation; no GPU render',results};
}
