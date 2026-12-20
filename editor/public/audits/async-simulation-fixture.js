import {Script} from '../../../src/core/scripts.js';
import {createSkeleton,createAnimationClip} from '../../../src/animation/pose.js';

// Trusted diagnostic scene; no second simulation runs on the presentation side.
export function configureSimulation(engine){
    const {world,physics,animation,clock,scripts}=engine;
    const player=world.createActant('Player');player.addComponent('character',{speed:10,gravityScale:0,playerInput:false});
    const hand=world.createActant('Hand');player.addChild(hand);
    const sword=world.createActant('Sword');hand.addChild(sword);sword.transform.setPosition(.25,0,0);sword.addComponent('collider',{type:'sphere',radius:.08,layer:2});
    const skeleton=createSkeleton([{name:'Root'},{name:'Hand',parent:0,translation:[1,1,0]}]);
    const clip=createAnimationClip(skeleton,{duration:30,tracks:[{joint:1,path:'translation',times:[0,30],values:[1,1,0,31,1,0]}]});
    player.addComponent('animator',{skeleton,clip,loop:false,attachments:[null,hand],updateHz:5});
    let calls=0,rayMisses=0,maxPoseAge=0,arrivedAt=null;
    class Movement extends Script{
        onInitialize(){physics.setCharacterMove(player,1,0);}
        onUpdate(){
            calls++;
            const previous=Math.max(0,clock.fixedTime-clock.step),pose=animation.getSampleTime(player);
            maxPoseAge=Math.max(maxPoseAge,Math.abs(Math.min(previous,30)-pose));
            const expected=player.transform.position[0]+1.25+Math.min(previous,30);
            if(physics.raycast([expected,1,-1],[0,0,1],{maxDistance:2,layerMask:2})?.actant!==sword)rayMisses++;
            if(clock.fixedFrame>600){physics.setCharacterMove(player,0,0);arrivedAt??=previous;}
        }
    }
    scripts.add(player,Movement);
    return {actants:[player,hand,sword],metrics:()=>({calls,rayMisses,maxPoseAge,positionX:player.transform.position[0],arrivedAt:arrivedAt??(clock.fixedFrame===600&&Math.abs(player.transform.position[0]-100)<.001?clock.fixedTime:null)})};
}
