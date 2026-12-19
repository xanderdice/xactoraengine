import {Script} from '../../src/core/scripts.js';
import {resolveGLBSourceActant} from '../../src/assets/glb-identity.js';
export const events=[];
export function registerSimulationScripts(scripts){
    class Lifecycle extends Script{
        onInitialize(){events.push('initialize');}
        onEnable(){events.push('enable');}
        onUpdate(){
            const {world}=this.engine;
            if(this.attributes.change==='create')world.createActant('unsupported');
            else if(this.attributes.change==='reparent')world.root.addChild(this.actant);
            else if(this.attributes.change==='destroy')world.guids.get('worker-marker').destroy();
            else if(this.attributes.change==='component')this.actant.addComponent('audioSource');
            else if(this.attributes.change==='particleSystem'){
                const frame=this.engine.clock.fixedFrame;
                if(frame===1){const a=world.createActant('VFX probe',true,{guid:'worker-particleSystem-test'});this.engine.scenes.current.addChild(a);a.addComponent('particleSystem',{preset:'smoke'});}
                else if(frame===2){this.actant.updateComponent('particleSystem',{preset:'embers'});world.guids.get('worker-particleSystem-test').setComponentEnabled('particleSystem',false);}
                else if(frame===3){this.actant.removeComponent('particleSystem');world.guids.get('worker-particleSystem-test').destroy();}
            }
            else if(this.attributes.change==='origin')world.rebaseOrigin(100,0);
            else if(this.attributes.change==='nativeReparent')this.actant.addChild(resolveGLBSourceActant(world,{rootGuid:'worker-glb-a',key:'skin:0'}));
            else if(this.attributes.change==='nativeRootReparent')world.guids.get('worker-glb-b').addChild(world.guids.get('worker-glb-a'));
            else if(this.attributes.change==='pose'){
                const frame=this.engine.clock.fixedFrame;
                if(frame!==2&&frame!==4)return;
                const actor=resolveGLBSourceActant(world,{rootGuid:'worker-glb-a',key:'skin:0'}),c=actor.getComponent('animator');
                const clip=frame===2?c.clip:resolveGLBSourceActant(world,{rootGuid:'worker-glb-b',key:'skin:0'}).getComponent('animator').clip;
                actor.updateComponent('animator',{clip,seek:.25,playRevision:(c.playRevision??0)+1});
            }
        }
        onDisable(){events.push('disable');}
        onDestroy(){events.push('destroy');}
    }
    scripts.register('asset-00000000-0000-0000-0000-000000000101',Lifecycle);
    scripts.register('asset-00000000-0000-0000-0000-000000000102',class extends Script{});
}
export function configureSimulation(engine){
    const actant=engine.world.createActant('debt');
    // Controlled pre-pause debt, not wall timing. At unit scale a Step command
    // should advance exactly one additional fixed step without draining debt.
    engine.clock.acc=engine.clock.step*3;
    return {actants:[actant]};
}
