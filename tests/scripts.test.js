import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world.js';
import { Script, ScriptSystem } from '../src/core/scripts.js';
function setup() {
    const engine = { world: new World() };
    const system = new ScriptSystem(engine), entity = engine.world.createEntity();
    return { engine, system, entity };
}
test('script lifecycle and multiple independent instances', () => {
    const { system, entity } = setup(), events = [];
    class Move extends Script {
        initialize() { events.push(`init:${this.attributes.speed}`); }
        onEnable() { events.push('enable'); }
        fixedUpdate(dt) { events.push(`fixed:${dt}`); }
        update(dt) { events.push(`frame:${dt}`); }
        onDisable() { events.push('disable'); }
        destroy() { events.push('destroy'); }
    }
    const a = system.add(entity, Move, { speed: 1 });
    const b = system.add(entity, Move, { speed: 2 });
    b.enabled = false;
    system.run('fixedUpdate', .1);
    system.run('update', .2);
    a.enabled = false;
    system.run('update', .3);
    a.enabled = true;
    system.run('update', .4);
    system.remove(entity, a);
    system.run('update', .5);
    b.enabled = true;
    system.run('update', .6);
    system.dispose();
    assert.deepEqual(events, ['init:1','enable','fixed:0.1','frame:0.2','disable','enable','frame:0.4','disable','destroy','init:2','enable','frame:0.6','disable','destroy']);
});
test('script component respects hierarchy and destruction', () => {
    const { engine, system, entity } = setup(), seen = [];
    class Custom extends Script { update() { seen.push(this.entity.id); } destroy() { seen.push('destroy'); } }
    entity.addComponent('script', { scripts: [{ type: Custom }] });
    const parent = engine.world.createEntity(); parent.addChild(entity);
    parent.setEnabled(false); system.run('update', 1);
    parent.setEnabled(true); system.run('update', 1);
    parent.destroy(); system.run('update', 1);
    assert.deepEqual(seen, [entity.id, 'destroy']);
});
test('script destroying its entity prevents later scripts from running', () => {
    const { system, entity } = setup(), seen = [];
    class First extends Script { update() { this.entity.destroy(); } }
    class Second extends Script { update() { seen.push('unexpected'); } }
    system.add(entity, First); system.add(entity, Second);
    system.run('update', 1);
    assert.deepEqual(seen, []); assert.equal(system.records.size, 0);
});

test('authored scripts require explicit trusted registration and preparation; Stop resets instances',()=>{
    const {engine,system,entity}=setup(),id='asset-00000000-0000-4000-8000-000000000001',events=[];
    entity.addComponent('script',{asset:id});
    system.run('update',1);assert.equal(system.records.size,0);
    assert.throws(()=>system.prepare(entity,{validateOnly:true}),/no registrado/);
    class Move extends Script {
        initialize(){events.push('init');this.counter=0;}
        onEnable(){events.push('enable');}
        fixedUpdate(){this.counter++;}
        update(){this.entity.transform.setPosition(this.counter,0,0);}
        onDisable(){events.push('disable');}
        destroy(){events.push('destroy');}
    }
    system.register(id,Move);assert.throws(()=>system.register(id,Move),/already registered/);
    assert.equal(system.prepare(entity,{validateOnly:true}),1);assert.equal(entity.getComponent('script').scripts,undefined);
    assert.equal(system.prepare(entity),1);assert.equal(system.records.size,0);
    assert.throws(()=>system.prepare(entity),/already prepared/);
    system.run('fixedUpdate',1);system.run('update',1);assert.equal(entity.transform.position[0],1);
    system.clear();assert.equal(system.records.size,0);assert.deepEqual(events,['init','enable','disable','destroy']);
    entity.destroy();const second=engine.world.createEntity();second.addComponent('script',{asset:id});system.prepare(second);system.run('update',1);
    assert.equal(second.transform.position[0],0);system.dispose();assert.equal(system.types.size,0);assert.deepEqual(events,['init','enable','disable','destroy','init','enable','disable','destroy']);
});
test('script preflight is scoped and rejects unresolved references without partial attachment',()=>{
    const {engine,system,entity}=setup(),id='asset-00000000-0000-4000-8000-000000000001',missing='asset-00000000-0000-4000-8000-000000000002';
    const child=engine.world.createEntity(),outside=engine.world.createEntity();entity.addChild(child);
    entity.addComponent('script',{asset:id});child.addComponent('script',{asset:missing});outside.addComponent('script',{asset:missing});
    system.register(id,Script);assert.throws(()=>system.prepare(entity),/no registrado/);assert.equal(entity.getComponent('script').scripts,undefined);
    child.removeComponent('script');assert.equal(system.prepare(entity),1);assert.equal(outside.getComponent('script').scripts,undefined);
});
test('clear continues through throwing cleanup and can be reused without disposing ScriptSystem',()=>{
    const {system,entity}=setup(),seen=[];
    class Broken extends Script {onDisable(){throw Error('disable');}destroy(){seen.push('broken destroyed');}}
    class Good extends Script {destroy(){seen.push('good destroyed');}}
    system.add(entity,Broken);system.add(entity,Good);system.run('update',1);
    assert.throws(()=>system.clear({detach:true}),AggregateError);assert.equal(entity.getComponent('script').scripts.length,0);assert.deepEqual(seen,['broken destroyed','good destroyed']);assert.equal(system.records.size,0);assert.equal(system.disposed,false);
});

test('Stop detaches runtime entries even on actors moved outside the checkpoint or never initialized',()=>{
    const {engine,system,entity}=setup(),id='asset-00000000-0000-4000-8000-000000000003',child=engine.world.createEntity(),never=engine.world.createEntity();entity.addChild(child);entity.addChild(never);never.setEnabled(false);
    child.addComponent('script',{asset:id});never.addComponent('script',{asset:id});let destroyed=0;
    class Move extends Script {destroy(){destroyed++;}}
    system.register(id,Move);system.prepare(entity);system.run('update',1);engine.world.root.addChild(child);
    system.clear({detach:true});assert.equal(destroyed,1);assert.equal(child.getComponent('script').scripts.length,0);assert.equal(never.getComponent('script').scripts.length,0);
    system.run('update',1);assert.equal(system.records.size,0);system.clearRegistrations();assert.equal(system.types.size,0);
});
