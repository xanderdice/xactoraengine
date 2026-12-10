import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world.js';
import { Script, ScriptSystem } from '../src/core/scripts.js';
function setup() {
    const engine = { world: new World() };
    const system = new ScriptSystem(engine), actant = engine.world.createActant();
    return { engine, system, actant };
}
test('script lifecycle and multiple independent instances', () => {
    const { system, actant } = setup(), events = [];
    class Move extends Script {
        onInitialize() { events.push(`init:${this.attributes.speed}`); }
        onEnable() { events.push('enable'); }
        onUpdate() { events.push(`tick:${this.dt}`); }
        onDisable() { events.push('disable'); }
        onDestroy() { events.push('destroy'); }
    }
    const a = system.add(actant, Move, { speed: 1 });
    const b = system.add(actant, Move, { speed: 2 });
    b.enabled = false;
    system.step(.1);
    system.step(.2);
    a.enabled = false;
    system.step(.3);
    a.enabled = true;
    system.step(.4);
    system.remove(actant, a);
    system.step(.5);
    b.enabled = true;
    system.step(.6);
    system.dispose();
    assert.deepEqual(events, ['init:1','enable','tick:0.1','tick:0.2','disable','enable','tick:0.4','disable','destroy','init:2','enable','tick:0.6','disable','destroy']);
});
test('script component respects hierarchy and destruction', () => {
    const { engine, system, actant } = setup(), seen = [];
    class Custom extends Script { onUpdate() { seen.push(this.actant.id); } onDestroy() { seen.push('destroy'); } }
    actant.addComponent('script', { scripts: [{ type: Custom }] });
    const parent = engine.world.createActant(); parent.addChild(actant);
    parent.setEnabled(false); system.step(1);
    parent.setEnabled(true); system.step(1);
    parent.destroy(); system.step(1);
    assert.deepEqual(seen, [actant.id, 'destroy']);
});
test('script destroying its actant prevents later scripts from running', () => {
    const { system, actant } = setup(), seen = [];
    class First extends Script { onUpdate() { this.actant.destroy(); } }
    class Second extends Script { onUpdate() { seen.push('unexpected'); } }
    system.add(actant, First); system.add(actant, Second);
    system.step(1);
    assert.deepEqual(seen, []); assert.equal(system.records.size, 0);
});

test('authored scripts require explicit trusted registration and preparation; Stop resets instances',()=>{
    const {engine,system,actant}=setup(),id='asset-00000000-0000-4000-8000-000000000001',events=[];
    actant.addComponent('script',{asset:id});
    system.step(1);assert.equal(system.records.size,0);
    assert.throws(()=>system.prepare(actant,{validateOnly:true}),/no registrado/);
    class Move extends Script {
        onInitialize(){events.push('init');this.counter=0;}
        onEnable(){events.push('enable');}
        onUpdate(){this.counter++;this.actant.transform.setPosition(this.counter,0,0);}
        onDisable(){events.push('disable');}
        onDestroy(){events.push('destroy');}
    }
    system.register(id,Move);assert.throws(()=>system.register(id,Move),/already registered/);
    assert.equal(system.prepare(actant,{validateOnly:true}),1);assert.equal(actant.getComponent('script').scripts,undefined);
    assert.equal(system.prepare(actant),1);assert.equal(system.records.size,0);
    assert.throws(()=>system.prepare(actant),/already prepared/);
    system.step(1);assert.equal(actant.transform.position[0],1);
    system.clear();assert.equal(system.records.size,0);assert.deepEqual(events,['init','enable','disable','destroy']);
    actant.destroy();const second=engine.world.createActant();second.addComponent('script',{asset:id});system.prepare(second);system.step(1);
    assert.equal(second.transform.position[0],1);system.dispose();assert.equal(system.types.size,0);assert.deepEqual(events,['init','enable','disable','destroy','init','enable','disable','destroy']);
});
test('script preflight is scoped and rejects unresolved references without partial attachment',()=>{
    const {engine,system,actant}=setup(),id='asset-00000000-0000-4000-8000-000000000001',missing='asset-00000000-0000-4000-8000-000000000002';
    const child=engine.world.createActant(),outside=engine.world.createActant();actant.addChild(child);
    actant.addComponent('script',{asset:id});child.addComponent('script',{asset:missing});outside.addComponent('script',{asset:missing});
    system.register(id,Script);assert.throws(()=>system.prepare(actant),/no registrado/);assert.equal(actant.getComponent('script').scripts,undefined);
    child.removeComponent('script');assert.equal(system.prepare(actant),1);assert.equal(outside.getComponent('script').scripts,undefined);
});
test('clear continues through throwing cleanup and can be reused without disposing ScriptSystem',()=>{
    const {system,actant}=setup(),seen=[];
    class Broken extends Script {onDisable(){throw Error('disable');}onDestroy(){seen.push('broken destroyed');}}
    class Good extends Script {onDestroy(){seen.push('good destroyed');}}
    system.add(actant,Broken);system.add(actant,Good);system.step(1);
    assert.throws(()=>system.clear({detach:true}),AggregateError);assert.equal(actant.getComponent('script').scripts.length,0);assert.deepEqual(seen,['broken destroyed','good destroyed']);assert.equal(system.records.size,0);assert.equal(system.disposed,false);
});

test('Stop detaches runtime entries even on actors moved outside the checkpoint or never initialized',()=>{
    const {engine,system,actant}=setup(),id='asset-00000000-0000-4000-8000-000000000003',child=engine.world.createActant(),never=engine.world.createActant();actant.addChild(child);actant.addChild(never);never.setEnabled(false);
    child.addComponent('script',{asset:id});never.addComponent('script',{asset:id});let destroyed=0;
    class Move extends Script {onDestroy(){destroyed++;}}
    system.register(id,Move);system.prepare(actant);system.step(1);engine.world.root.addChild(child);
    system.clear({detach:true});assert.equal(destroyed,1);assert.equal(child.getComponent('script').scripts.length,0);assert.equal(never.getComponent('script').scripts.length,0);
    system.step(1);assert.equal(system.records.size,0);system.clearRegistrations();assert.equal(system.types.size,0);
});

test('authored ordered bindings retain independent attributes and disabled instances',()=>{
    const {engine,system,actant}=setup(),id='asset-00000000-0000-4000-8000-000000000011',seen=[];
    class Logic extends Script{onUpdate(){seen.push(this.attributes.speed);}}
    system.register(id,Logic);actant.addComponent('script',{bindings:[{asset:id,enabled:true,attributes:{speed:2}},{asset:id,enabled:false,attributes:{speed:3}},{asset:id,enabled:true,attributes:{speed:4}}]});
    assert.equal(system.prepare(actant),3);system.step(1/60);assert.deepEqual(seen,[2,4]);system.dispose();
});

test('authored script failures preserve file, Actant GUID, callback and cause without changing lifecycle',async()=>{
    const {registerModuleScripts}=await import('../src/core/scripts.js');
    const id='asset-00000000-0000-4000-8000-000000000012';
    for(const callback of ['constructor','onInitialize','onEnable','onUpdate','onDisable','onDestroy']){
        const {system,actant,engine}=setup();actant.name='Diagnostic Player';
        const body=callback==='constructor'?`constructor(args){super(args);throw Error('original error');}`:`${callback}(){throw Error('original error');}`;
        const url=new URL('data:text/javascript,'+encodeURIComponent(`export default class Logic {${body.replace('super(args);','')}}`));
        await registerModuleScripts(system,[[id,url]]);
        actant.addComponent('script',{asset:id});system.prepare(actant);
        const check=error=>{
            assert.ok(error.message.includes(url.href));assert.ok(error.message.includes(actant.name));assert.ok(error.message.includes(actant.guid));assert.ok(error.message.includes(callback));assert.match(error.message,/original error/);
            if(error instanceof AggregateError)error=error.errors[0];assert.equal(error.cause.message,'original error');return true;
        };
        if(callback==='onDisable'||callback==='onDestroy'){system.step(1);assert.throws(()=>system.clear({detach:true}),check);assert.equal(system.records.size,0);}
        else {assert.throws(()=>system.step(1),check);assert.equal(engine.world.scriptDelta,undefined);}
        system.dispose();assert.equal(system.sources.size,0);
    }
});
