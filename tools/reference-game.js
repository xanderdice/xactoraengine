import { Script } from 'xactora';
// Trusted example, executed exclusively in the simulation Worker.
export default class CrystalRun extends Script {
    onInitialize(){this.score=0;this.won=false;}
    onUpdate(){
        if(this.won)return;
        for(const event of this.engine.physics.triggerEvents){
            if(event.type!=='enter'||!event.actant.tags.has('player')||event.trigger.destroyed)continue;
            if(event.trigger.tags.has('crystal')){event.trigger.destroy();this.score++;}
            if(event.trigger.tags.has('goal')&&this.score===3){this.won=true;const marker=this.engine.world.createActant('Victory',false);this.actant.addChild(marker);}
        }
    }
}
