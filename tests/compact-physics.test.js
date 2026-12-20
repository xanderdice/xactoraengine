import test from 'node:test';
import assert from 'node:assert/strict';
import {World} from '../src/core/world.js';
import {Physics} from '../src/physics/physics.js';
import {PhysicsPresentation} from '../src/core/physics-presentation.js';
import {Script,ScriptSystem} from '../src/core/scripts.js';
import {stepSimulation} from '../src/core/simulation-step.js';
import {packPositions} from './fixtures/compact-physics-fixture.mjs';
import {assertExact} from '../editor/public/audits/physics-comparison.js';

function scene(compact){
    const world=new World({retireGuids:true}),physics=new Physics(world),physicsPresentation=new PhysicsPresentation(world);
    const engine={world,physics,physicsPresentation,animation:{update(){}},fixedSystems:new Set()};engine.scripts=new ScriptSystem(engine);
    const make=(name,x,rb)=>{const a=world.createActant(name,true,{guid:name});a.transform.setPosition(x,2,0);a.addComponent('collider',{type:'box'});if(rb)a.addComponent('rigidbody',rb);return a;};
    const floor=world.createActant('floor');floor.transform.setPosition(0,-.5,0).setScale(40,1,40);floor.addComponent('collider',{type:'box'});
    const trigger=make('trigger',0);trigger.updateComponent('collider',{trigger:true});
    const parent=world.createActant('parent',true,{guid:'parent'}),a=make('a',-.5,{type:'dynamic',velocity:new Float32Array([.1,0,0]),allowSleep:true}),b=make('b',.5,{type:'dynamic',velocity:[-.1,0,0],allowSleep:true}),c=make('c',4,{type:'dynamic',velocity:new Float64Array([0,0,0]),allowSleep:true});
    parent.addChild(a);a.addComponent('joint',{type:'rope',connected:b,length:1.5});
    const actors=[a,b,c];if(compact)assert.equal(packPositions(actors),36);
    const original=a.transform.position,originalVelocity=a.getComponent('rigidbody').velocity;
    let calls=0,disabled=0,destroyed=0;
    class Move extends Script{onUpdate(){calls++;if(calls===3){this.actant.transform.setPosition(-.25,1.5,0);this.actant.getComponent('rigidbody').velocity[0]=.25;}}onDisable(){disabled++;}onDestroy(){destroyed++;}}
    engine.scripts.add(a,Move);
    return {world,physics,physicsPresentation,engine,parent,actors,original,originalVelocity,counts:()=>[calls,disabled,destroyed]};
}
function trace(f,frame){
    const {stepMs,...stats}=f.physics.stats;
    const state=f.actors.map(a=>({guid:a.guid,destroyed:a.destroyed,active:a.active,position:Array.from(a.transform.position),velocity:Array.from(a.getComponent('rigidbody')?.velocity??[]),sleep:a.getComponent('rigidbody')?.sleeping,world:Array.from(a.transform.updateSimulation())}));
    f.physicsPresentation.begin(.5,frame);let visual;try{visual=f.actors.map(a=>Array.from(a.transform.update()));}finally{f.physicsPresentation.end();}
    return {state,stats,visual,counts:f.counts(),events:f.physics.triggerEvents.map(e=>[e.actant.guid,e.trigger.guid,e.type])};
}
test('compact position experiment preserves exact solver, script, hierarchy, sleeping, trigger and presentation trace',()=>{
    const fixtures=[scene(false),scene(true)];
    for(let i=0;i<100;i++){
        for(const f of fixtures){
            const [a,b,c]=f.actors;
            if(i===5){assert.equal(a.transform.position,f.original);assert.equal(a.getComponent('rigidbody').velocity,f.originalVelocity);}
            if(i===10)f.world.root.addChild(a);
            if(i===15)b.setEnabled(false);
            if(i===20)b.setEnabled(true);
            if(i===25)c.removeComponent('rigidbody');
            if(i===30)c.addComponent('rigidbody',{type:'dynamic',velocity:[0,0,0],allowSleep:true});
            if(i===40)f.world.rebaseOrigin(64,-64);
            if(i===45)f.world.rebaseOrigin(-64,64);
            if(i===60){a.removeComponent('joint');a.destroy();assert.throws(()=>f.world.createActant('again',true,{guid:'a'}),/already issued/);}
            stepSimulation(f.engine,1/60,{fixedFrame:i,fixedTime:(i+1)/60});
        }
        assertExact(trace(fixtures[0],i),trace(fixtures[1],i),'compact trace '+i);
    }
    assert.equal(fixtures[0].counts()[2],1);
});
test('compact fixture rejects invalid/duplicate positions before replacing any view and never recycles destroyed slots',()=>{
    const w=new World({retireGuids:true}),a=w.createActant('a'),b=w.createActant('b');const old=a.transform.position;
    assert.throws(()=>packPositions([a,a]),/Unsupported/);assert.equal(a.transform.position,old);
    packPositions([a,b]);const stale=a.transform.position;a.destroy();const next=w.createActant('new');next.transform.setPosition(4,5,6);stale[0]=88;
    assert.deepEqual(Array.from(next.transform.position),[4,5,6]);assert.equal(b.transform.position[0],0);
    assert.throws(()=>packPositions([b,a]),/Unsupported/);
});
