import test from 'node:test';
import assert from 'node:assert/strict';
import {componentFields,componentDefaults,patchComponents,availableComponents} from '../editor/public/inspector.js';
import {sceneComponentSchemas,validateSceneComponent} from '../src/core/scene.js';
import {scriptBindings} from '../src/core/scripts.js';
const asset='asset-00000000-0000-4000-8000-000000000001';
const doc=(type,a,b)=>({entities:{a:{components:{[type]:a}},b:{components:{[type]:b}}}});
test('inspector enumerates the current codec, including omitted optional fields',()=>{
 for(const [type,schema] of Object.entries(sceneComponentSchemas)){
  const fields=componentFields(type,[componentDefaults(type)]);assert.deepEqual(fields.map(f=>f.key),['enabled',...Object.keys(schema).filter(k=>k!=='bindings'&&!(type==='script'&&k==='asset'))]);
 }
 const f=componentFields('light',[{enabled:true,type:'spot'}]);assert.equal(f.find(x=>x.key==='range').hint,10);assert.equal(f.find(x=>x.key==='shadowFilter').options.includes('pcss'),true);assert.equal(f.find(x=>x.key==='range').authored[0],undefined);
});
test('camera controller only exposes controls applicable to all selected modes',()=>{
 const f=componentFields('cameraController',[{mode:'orbit',collision:true},{mode:'orbit',collision:false}]);assert.equal(f.find(x=>x.key==='collisionRadius').disabled,true);assert.equal(f.find(x=>x.key==='distance').disabled,false);assert.equal(f.find(x=>x.key==='speed').disabled,true);
});
test('axis edits preserve distinct values and inheritance; required fields cannot clear',()=>{
 const d=doc('light',{enabled:true,type:'point',color:[.1,.2,.3]},{enabled:true,type:'spot'});
 patchComponents(d,['a','b'],'light','color',.7,1);assert.deepEqual(d.entities.a.components.light.color,[.1,.7,.3]);assert.deepEqual(d.entities.b.components.light.color,[1,.7,1]);
 patchComponents(d,['a','b'],'light','color',undefined);assert.equal(Object.hasOwn(d.entities.a.components.light,'color'),false);assert.equal(Object.hasOwn(d.entities.b.components.light,'color'),false);
 assert.throws(()=>patchComponents(d,['a','b'],'light','type',undefined));assert.throws(()=>patchComponents(d,['a','b'],'light','runtimeField',1));
});
test('batch stages all edits before touching document; camera mode and axis checks',()=>{
 const d=doc('cameraController',{enabled:true,mode:'orbit'},{enabled:true,mode:'fixed'}),before=structuredClone(d);
 assert.throws(()=>patchComponents(d,['a','b'],'cameraController','distance',5));assert.deepEqual(d,before);
 assert.throws(()=>patchComponents(d,['a','absent'],'cameraController','mode','orbit'));assert.deepEqual(d,before);
 const light=doc('light',{enabled:true,type:'point'},{enabled:true,type:'point'}),copy=structuredClone(light);assert.throws(()=>patchComponents(light,['a','b'],'light','color',1,4));assert.deepEqual(light,copy);
});
test('script bindings convert legacy asset, preserve independent attributes, and reject invalid batches',()=>{
 const d=doc('script',{enabled:true,asset},{enabled:true,bindings:[]});const list=scriptBindings(d.entities.a.components.script);list.push({asset,enabled:false,attributes:{speed:3}});patchComponents(d,['a'],'script','bindings',list);
 assert.equal(Object.hasOwn(d.entities.a.components.script,'asset'),false);assert.deepEqual(validateSceneComponent('script',d.entities.a.components.script),{enabled:true,bindings:list});
 const before=structuredClone(d);assert.throws(()=>patchComponents(d,['a','b'],'script','bindings',[{asset,enabled:true,attributes:{speed:Infinity}}]));assert.deepEqual(d,before);
});
test('new component recipes use the same codec and do not share mutable defaults',()=>{
 for(const type of Object.keys(sceneComponentSchemas))if(type!=='render')assert.doesNotThrow(()=>validateSceneComponent(type,componentDefaults(type)),type);
 const a=componentDefaults('cameraController');a.speed=200;assert.notEqual(componentDefaults('cameraController').speed,200);
});

test('component menu offers only common valid additions and excludes native models',()=>{
 const a={components:{light:{type:'point'}}},b={components:{camera:{}}};
 assert.ok(availableComponents([a]).includes('camera'));assert.ok(!availableComponents([a]).includes('cameraController'));assert.ok(!availableComponents([a,b]).includes('light'));assert.ok(!availableComponents([a,b]).includes('camera'));assert.ok(availableComponents([b]).includes('cameraController'));
 assert.deepEqual(availableComponents([a,{model:{asset},components:{}}]),[]);assert.deepEqual(availableComponents([]),[]);
});

test('box depth defaults are inherited per selection and authored false wins',()=>{
    const components=[{mesh:'box'},{mesh:'sphere'},{mesh:'box',occluder:false}];
    const field=componentFields('render',components).find(f=>f.key==='occluder');
    assert.deepEqual(field.values,[true,false,false]);
    assert.deepEqual(field.authored,[undefined,undefined,false]);
});
