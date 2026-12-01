import {registerGLBSourceActant} from '../../src/assets/glb-identity.js';
import {createAnimationRig} from '../../src/animation/pose.js';
import {World} from '../../src/core/world.js';
import {serializeScene} from '../../src/core/scene.js';
import {Script} from '../../src/core/scripts.js';

const patrol='asset-00000000-0000-0000-0000-000000000101';
const beacon='asset-00000000-0000-0000-0000-000000000102';
const binding=(asset,attributes)=>({bindings:[{asset,enabled:true,attributes}]});
// An authored v2 scene, produced by the production codec, with persistent GUIDs,
// nested transforms, a character, dynamic body, colliders and registered scripts.
// It intentionally has no visual assets or remote input.
export function makeWorkerScene(){
    const world=new World(),root=world.createActant('Scene',true,{guid:'worker-scene'});
    const add=(name,guid,p,parent=root)=>{const a=world.createActant(name,true,{guid});parent.addChild(a);a.transform.setPosition(...p);return a;};
    const floor=add('Floor','worker-floor',[0,-.5,0]);floor.addComponent('collider',{type:'box',halfExtents:[10,.5,10]});
    const actor=add('NPC','worker-npc',[0,0,0]);actor.addComponent('npc');actor.addComponent('character',{speed:2,playerInput:false,gravityScale:1});actor.addComponent('script',binding(patrol,{direction:1}));
    const arm=add('Attachment','worker-arm',[0,1,0],actor);arm.addComponent('script',binding(beacon,{rate:2}));
    const tip=add('Tip','worker-tip',[0,0,1],arm);tip.addComponent('collider',{type:'sphere',radius:.08,layer:2,trigger:true});
    const body=add('Ball','worker-ball',[4,2,0]);body.addComponent('collider',{type:'sphere',radius:.25});body.addComponent('rigidbody',{type:'dynamic',mass:1,allowSleep:true});
    const camera=add('Camera','worker-camera',[0,4,-6]);camera.addComponent('camera');camera.addComponent('cameraController',{mode:'lookAt',target:tip.guid,lookHeight:0});
    const marker=add('Disabled marker','worker-marker',[1,2,3]);marker.setEnabled(false);
    return serializeScene(root,{format:'entities'});
}
export function registerSimulationScripts(scripts){
    class Patrol extends Script{
        onInitialize(){this.engine.physics.setCharacterMove(this.actant,this.attributes.direction,0);}
        onUpdate(){
            const {world,physics,clock}=this.engine,tip=world.guids.get('worker-tip'),m=tip.transform.updateSimulation();
            if(physics.raycast([m[12],m[13],m[14]-1],[0,0,1],{maxDistance:2,layerMask:2,includeTriggers:true})?.actant!==tip)throw Error('Authored attachment collider out of sync');
            if(clock.fixedFrame===30||clock.fixedFrame===45)world.guids.get('worker-marker').setEnabled(clock.fixedFrame===30);
        }
    }
    class Beacon extends Script{
        static updateHz=15;
        onUpdate(){this.actant.transform.rotateAt(0,this.attributes.rate,0);}
    }
    scripts.register(patrol,Patrol);scripts.register(beacon,Beacon);
}

// All render IDs are resolved against existing renderer-owned assets by the
// production projection. No assets or extra simulation code go to the Worker.
export function makeWorkerVisualScene(){
    const scene=makeWorkerScene();
    for(const id of ['worker-floor','worker-tip','worker-ball','worker-marker'])scene.entities[id].components.render={enabled:true,mesh:'box',material:'mat',color:[.7,.8,.9,1]};
    scene.entities['worker-scene'].components.light={enabled:true,type:'directional',direction:[-.4,-.9,-.2],intensity:3};
    return scene;
}

// Trusted fixture: initialize one detached GLB rig, then publish poses using
// the production snapshot layout. No GLB geometry or GPU resources cross.
export function configureSimulation(engine,{rig,clipIndex,identityModels,modelRootGuid}){
    const {skeleton,clips}=createAnimationRig(rig),clip=clips[clipIndex];
    if(!clip)throw Error('Missing diagnostic clip');
    const {world,animation,physics,scripts}=engine;
    if(identityModels){
        const actants=identityModels.map(({rootGuid,seek})=>{
            const root=world.createActant('Model',true,{guid:rootGuid});
            registerGLBSourceActant(root,root,'root');
            const actor=world.createActant('Rig');root.addChild(actor);
            registerGLBSourceActant(root,actor,'skin:0');
            actor.addComponent('animator',{skeleton,clip,loop:false,playing:false,seek});
            return actor;
        });
        return {actants,poseActants:actants};
    }
    const actor=world.createActant('Imported rig'),hand=world.createActant('Attachment');
    if(modelRootGuid!==undefined){
        const root=world.createActant('Model',true,{guid:modelRootGuid});
        registerGLBSourceActant(root,root,'root');root.addChild(actor);registerGLBSourceActant(root,actor,'skin:0');
    }
    actor.addChild(hand);hand.addComponent('collider',{type:'sphere',radius:.08,layer:2});
    const attachments=Array(skeleton.jointCount).fill(null);attachments[4]=hand;
    actor.addComponent('animator',{skeleton,clip,loop:false,attachments,updateHz:5});
    let rayMisses=0,calls=0;
    class Probe extends Script{
        onUpdate(){
            calls++;
            const m=hand.transform.updateSimulation();
            if(physics.raycast([m[12],m[13],m[14]-1],[0,0,1],{maxDistance:2,layerMask:2})?.actant!==hand)rayMisses++;
        }
    }
    scripts.add(actor,Probe);
    return {actants:[actor,hand],poseActants:[actor],metrics:()=>({calls,rayMisses,time:animation.getSampleTime(actor)})};
}

// Two independent authored instances of the same imported native asset and
// one disabled instance. No user project, extra codec or executable asset.
export function makeWorkerAuthoredGLBScene(){
    const root='worker-glb-scene',ids=['worker-glb-a','worker-glb-b','worker-glb-disabled'];
    const node=(id,parent,children,position,enabled=true)=>({resource_id:id,name:id,parent,children,enabled,position,rotation:[0,.15,0],scale:[1,1,1],components:{}});
    return {version:2,coordinates:'LH-Y-up-Z-forward',origin:[0,0,0],root,entities:{
        [root]:node(root,null,ids,[2,0,3]),
        ...Object.fromEntries(ids.map((id,i)=>[id,{...node(id,root,[],[i*2,0,0],i!==2),model:{asset:'robot',clip:i===0?0:1}}]))
    }};
}

// Real authored player/camera, including a slower script on its descendant.
export function makeWorkerInputScene(){
    const scene=makeWorkerScene(),actor=scene.entities['worker-npc'],camera=scene.entities['worker-camera'];
    delete actor.components.npc;delete actor.components.script;
    Object.assign(actor.components.character,{playerInput:true,cameraRelative:true});
    Object.assign(camera.components.cameraController,{mode:'thirdPerson',target:'worker-npc',height:2,distance:5,lookHeight:1});
    return scene;
}

export function makeWorkerMorphScene(){
    const scene=makeWorkerAuthoredGLBScene();
    scene.entities['worker-glb-a'].model.clip=1;
    scene.entities['worker-glb-b'].model.clip=2;
    return scene;
}

// A normal authored rigid game scene for the engine-owned runtime session.
export function makeWorkerSessionScene(){
    const scene=makeWorkerInputScene();
    delete scene.entities['worker-arm'].components.script;
    for(const id of ['worker-npc','worker-floor','worker-ball'])scene.entities[id].components.render={enabled:true,mesh:'box',material:'mat',color:[.7,.8,.9,1]};
    scene.entities['worker-scene'].components.light={enabled:true,type:'directional',direction:[-.4,-.9,-.2],intensity:3};
    return scene;
}

// Same authored player scene, with a moving native model, a second active
// instance with independent morph/clip state, and an inactive instance.
export function makeWorkerAnimatedSessionScene(){
    const scene=makeWorkerSessionScene(),models=makeWorkerMorphScene();
    for(const id of models.entities[models.root].children){
        const parent=id==='worker-glb-a'?'worker-npc':scene.root;
        scene.entities[id]={...models.entities[id],parent};scene.entities[parent].children.push(id);
    }
    return scene;
}
