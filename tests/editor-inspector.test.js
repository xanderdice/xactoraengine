import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world.js';
import { sceneComponentSchemas } from '../src/engine.js';
import { describeComponent,componentPatch,componentDefaults } from '../editor/inspector.js';
import { flyAxes,flyDelta,viewAngles,panelWidth } from '../editor/navigation.js';
test('inspector derives controls from engine schema and current value, exposes unknown fields safely',()=>{
    const fields=describeComponent('light',{enabled:true,type:'spot',intensity:3,color:new Float32Array([1,.5,0]),future:true,entity:{}});
    const map=Object.fromEntries(fields.map(p=>[p.key,p]));assert.equal(map.intensity.kind,'number');assert.equal(map.color.kind,3);assert.equal(map.type.kind,'string');assert.ok(map.type.options.includes('spot'));assert.equal(map.future.kind,'boolean');assert.equal(map.future.editable,false);assert.equal(map.range.present,false);assert.equal(map.range.defaultValue,10);assert.equal(map.entity,undefined);
    for(const key of Object.keys(sceneComponentSchemas.light))assert.ok(map[key]);
    const unknown=describeComponent('newComponent',{enabled:true,a:'x',b:7,c:[1,2,3,4],ref:{}});assert.equal(unknown.find(p=>p.key==='c').kind,4);assert.ok(unknown.every(p=>!p.editable));
});
test('inspector patch validates through codec before mutating and shares registered assets',()=>{
    const world=new World(),e=world.createEntity('Camera'),camera=e.addComponent('camera',{near:.1,far:100,fov:60});
    const context={assets:new Map(),renderer:{meshes:new Set(),materials:new Set()}};
    componentPatch(e,'camera','fov',75,context);assert.equal(camera.fov,75);const revision=world.revision;assert.throws(()=>componentPatch(e,'camera','near',150,context),/camera projection/);assert.equal(camera.near,.1);assert.equal(world.revision,revision);
    const mesh={},material={},assets=new Map([['mesh',mesh],['material',material]]),renderer={meshes:new Set([mesh]),materials:new Set([material])};const data=componentDefaults('render',assets,renderer);assert.equal(data.mesh,mesh);assert.equal(data.material,material);assert.equal(componentDefaults('light',assets,renderer).type,'point');
});
test('Unreal-style fly direction uses Unity axes, normalized diagonal motion and bounded panel width',()=>{
    const forward=flyAxes(0,0).forward;assert.deepEqual(forward.map(v=>v||0),[0,0,1]);const east=flyAxes(Math.PI/2,0).forward;assert.ok(Math.abs(east[0]-1)<1e-10);
    const d=flyDelta(0,0,{forward:1,right:1},6);assert.ok(Math.abs(Math.hypot(...d)-6)<1e-10&&d[0]>0&&d[2]>0);
    const a=viewAngles([0,0,0],[1,1,0]);assert.ok(Math.abs(a.yaw-Math.PI/2)<1e-10&&a.pitch<0);
    assert.equal(panelWidth('left',1000,1200,320),600);assert.equal(panelWidth('right',50,1200,250),180);assert.equal(panelWidth('right',700,900,250),380);
});

test('physics inspector defaults are editable authored settings and invalid patches leave components unchanged',()=>{
    const world=new World(),entity=world.createEntity(),assets=new Map(),renderer={meshes:new Set(),materials:new Set()},context={assets,renderer};
    const rb=entity.addComponent('rigidbody',componentDefaults('rigidbody',assets,renderer));assert.equal(rb.type,'dynamic');assert.equal(rb.mass,1);componentPatch(entity,'rigidbody','mass',2,context);assert.equal(rb.mass,2);
    const rev=world.revision;assert.throws(()=>componentPatch(entity,'rigidbody','mass',0,context),/configuration/);assert.throws(()=>componentPatch(entity,'rigidbody','angular',true,context),/solid sphere/);assert.throws(()=>componentPatch(entity,'rigidbody','velocity',[1,2,3],context),/no editable/);assert.equal(world.revision,rev);
    entity.removeComponent('rigidbody');const c=entity.addComponent('character',componentDefaults('character',assets,renderer));assert.equal(c.speed,4);componentPatch(entity,'character','speed',3,context);assert.equal(c.speed,3);
    assert.throws(()=>componentPatch(entity,'character','height',.1,context),/character dimensions/);assert.equal(c.height,1.8);
});
