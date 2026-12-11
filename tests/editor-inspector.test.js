import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world.js';
import { sceneComponentSchemas, validateSceneComponents, captureSceneComponent } from '../src/engine.js';
import { describeComponent,componentPatch,componentDefaults,patchCommonComponent,availableComponents,pasteCommonComponent } from '../editor/inspector.js';
import { flyAxes,flyDelta,viewAngles,panelWidth } from '../editor/navigation.js';
test('inspector derives controls from engine schema and current value, exposes unknown fields safely',()=>{
    const fields=describeComponent('light',{enabled:true,type:'spot',intensity:3,color:new Float32Array([1,.5,0]),future:true,actant:{}});
    const map=Object.fromEntries(fields.map(p=>[p.key,p]));assert.equal(map.intensity.kind,'number');assert.equal(map.color.kind,3);assert.equal(map.type.kind,'string');assert.ok(map.type.options.includes('spot'));assert.equal(map.future.kind,'boolean');assert.equal(map.future.editable,false);assert.equal(map.range.present,false);assert.equal(map.range.defaultValue,10);assert.equal(map.actant,undefined);
    for(const key of Object.keys(sceneComponentSchemas.light))assert.ok(map[key]);
    const unknown=describeComponent('newComponent',{enabled:true,a:'x',b:7,c:[1,2,3,4],ref:{}});assert.equal(unknown.find(p=>p.key==='c').kind,4);assert.ok(unknown.every(p=>!p.editable));
});
test('inspector patch validates through codec before mutating and shares registered assets',()=>{
    const world=new World(),e=world.createActant('Camera'),camera=e.addComponent('camera',{near:.1,far:100,fov:60});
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
    const world=new World(),actant=world.createActant(),assets=new Map(),renderer={meshes:new Set(),materials:new Set()},context={assets,renderer};
    const rb=actant.addComponent('rigidbody',componentDefaults('rigidbody',assets,renderer));assert.equal(rb.type,'dynamic');assert.equal(rb.mass,1);componentPatch(actant,'rigidbody','mass',2,context);assert.equal(rb.mass,2);
    const rev=world.revision;assert.throws(()=>componentPatch(actant,'rigidbody','mass',0,context),/configuration/);assert.throws(()=>componentPatch(actant,'rigidbody','angular',true,context),/solid sphere/);assert.throws(()=>componentPatch(actant,'rigidbody','velocity',[1,2,3],context),/no editable/);assert.equal(world.revision,rev);
    actant.removeComponent('rigidbody');const c=actant.addComponent('character',componentDefaults('character',assets,renderer));assert.equal(c.speed,4);componentPatch(actant,'character','speed',3,context);assert.equal(c.speed,3);
    assert.throws(()=>componentPatch(actant,'character','height',.1,context),/character dimensions/);assert.equal(c.height,1.8);
});


test('common component patch validates all targets first and preserves distinct vector axes',()=>{
    const world=new World(),a=world.createActant('A'),b=world.createActant('B'),context={assets:new Map(),renderer:{meshes:new Set(),materials:new Set()}};
    a.addComponent('camera',{near:.1,far:100,fov:60});b.addComponent('camera',{near:.1,far:10,fov:90});
    const revision=world.revision;
    assert.throws(()=>patchCommonComponent([a,b],'camera','near',50,context),/camera projection/);
    assert.equal(world.revision,revision);assert.equal(a.getComponent('camera').near,.1);assert.equal(b.getComponent('camera').near,.1);
    patchCommonComponent([a,b],'camera','fov',75,context);
    assert.equal(a.getComponent('camera').fov,75);assert.equal(b.getComponent('camera').fov,75);
    a.addComponent('light',{type:'point',color:[1,.25,.5]});b.addComponent('light',{type:'point',color:[.5,.75,1]});
    patchCommonComponent([a,b],'light','color',.125,context,0);
    assert.deepEqual(Array.from(a.getComponent('light').color),[.125,.25,.5]);assert.deepEqual(Array.from(b.getComponent('light').color),[.125,.75,1]);
    assert.ok(availableComponents(a,[a,b]).includes('cameraController'));
    b.removeComponent('camera');assert.ok(!availableComponents(a,[a,b]).includes('cameraController'));
    assert.ok(!availableComponents(a,[a,b]).includes('camera'));
});


test('common component validation checks a shared registry once and retains asset identity',()=>{
    let iterations=0;
    class Registry extends Map{[Symbol.iterator](){iterations++;return super[Symbol.iterator]();}}
    const mesh={},material={},assets=new Registry([['mesh',mesh],['mat',material]]),renderer={meshes:new Set([mesh]),materials:new Set([material])};
    const world=new World(),nodes=Array.from({length:100},()=>{const node=world.createActant();node.addComponent('render',{mesh,material,color:[1,1,1,1]});return node;});
    patchCommonComponent(nodes,'render','color',.25,{assets,renderer},1);
    assert.equal(iterations,1);assert.ok(nodes.every(node=>node.getComponent('render').mesh===mesh&&node.getComponent('render').material===material));
    assert.notEqual(nodes[0].getComponent('render').color,nodes[1].getComponent('render').color);
    assert.deepEqual(nodes[0].getComponent('render').color,[1,.25,1,1]);
    const revision=world.revision;assets.set('duplicate',mesh);
    assert.throws(()=>patchCommonComponent(nodes,'render','color',.75,{assets,renderer},1),/ambiguous asset registry/);assert.equal(world.revision,revision);
    assert.throws(()=>validateSceneComponents('npc',Array(10001).fill({enabled:true})),/component batch/);
});


test('component clipboard stores authored values and IDs, resolving current owners on paste',()=>{
    const world=new World(),a=world.createActant(),b=world.createActant(),c=world.createActant();
    const oldMesh={},mesh={},material={},assets=new Map([['mesh',oldMesh],['mat',material]]),renderer={meshes:new Set([oldMesh]),materials:new Set([material])};
    a.addComponent('render',{mesh:oldMesh,material,color:[.25,.5,.75,1]});
    b.addComponent('render',{mesh:oldMesh,material,castShadows:false});
    const recipe=captureSceneComponent('render',a.getComponent('render'),assets);
    assert.deepEqual(recipe,{enabled:true,mesh:'mesh',material:'mat',color:[.25,.5,.75,1]});
    a.getComponent('render').color[0]=1;
    assets.set('mesh',mesh);renderer.meshes.delete(oldMesh);renderer.meshes.add(mesh);
    pasteCommonComponent([b,c],'render',recipe,{assets,renderer});
    for(const node of [b,c]){const value=node.getComponent('render');assert.equal(value.mesh,mesh);assert.equal(value.material,material);assert.deepEqual(value.color,[.25,.5,.75,1]);assert.notEqual(value.color,recipe.color);}
    assert.notEqual(b.getComponent('render').color,c.getComponent('render').color);
    assert.equal(b.getComponent('render').castShadows,false);
    const revision=world.revision;assets.delete('mesh');assert.throws(()=>pasteCommonComponent([b,c],'render',recipe,{assets,renderer}),/unregistered render asset/);assert.equal(world.revision,revision);
});

test('component clipboard rejects an incompatible target before publishing any change and excludes solver state',()=>{
    const world=new World(),a=world.createActant(),b=world.createActant(),c=world.createActant(),context={assets:new Map()};
    a.addComponent('rigidbody',{type:'dynamic',mass:2,velocity:[1,2,3],sleeping:true});
    const recipe=captureSceneComponent('rigidbody',a.getComponent('rigidbody'),context.assets);
    assert.deepEqual(recipe,{enabled:true,type:'dynamic',mass:2});
    c.addComponent('character',componentDefaults('character',context.assets,{}));
    const revision=world.revision;assert.throws(()=>pasteCommonComponent([b,c],'rigidbody',recipe,context));assert.equal(world.revision,revision);assert.equal(b.getComponent('rigidbody'),undefined);
    a.addComponent('camera',{near:.1,far:100,fov:60});a.addComponent('cameraController',{mode:'fixed'});b.addComponent('camera',{near:.1,far:100,fov:60});
    const camera=captureSceneComponent('cameraController',a.getComponent('cameraController'),context.assets);
    assert.throws(()=>pasteCommonComponent([b,c],'cameraController',camera,context),/no compatible/);assert.equal(b.getComponent('cameraController'),undefined);
});

test('optional property clear removes authored keys, preserves identity and validates before publishing',()=>{
    const world=new World(),a=world.createActant(),b=world.createActant(),context={assets:new Map()};
    const first=a.addComponent('camera',{fov:75,near:.1}),second=b.addComponent('camera',{fov:90,near:.2});
    patchCommonComponent([a,b],'camera','fov',undefined,context);
    assert.equal(a.getComponent('camera'),first);assert.equal(b.getComponent('camera'),second);
    assert.equal(Object.hasOwn(first,'fov'),false);assert.equal(Object.hasOwn(second,'fov'),false);
    assert.equal(Object.hasOwn(captureSceneComponent('camera',first,context.assets),'fov'),false);
    const revision=world.revision;assert.throws(()=>patchCommonComponent([a,b],'camera','enabled',undefined,context),/enabled/);assert.equal(world.revision,revision);
    assert.equal(first.enabled,true);assert.equal(second.enabled,true);
    // Absent axes use the current transform-derived default, while authored axes survive.
    b.updateComponent('camera',{target:[4,5,6]});
    patchCommonComponent([a,b],'camera','target',2,context,0);
    assert.deepEqual(first.target,[2,0,1]);assert.deepEqual(second.target,[2,5,6]);
    patchCommonComponent([a,b],'camera','target',undefined,context);
    assert.equal(Object.hasOwn(first,'target'),false);assert.equal(Object.hasOwn(second,'target'),false);
    a.addComponent('light',{type:'point',castShadows:false,intensity:0});
    const light=a.getComponent('light');assert.equal(describeComponent('light',light).find(p=>p.key==='castShadows').present,true);
    assert.equal(describeComponent('light',light).find(p=>p.key==='intensity').present,true);
    assert.throws(()=>componentPatch(a,'light','type',undefined,context),/light type/);assert.equal(light.type,'point');
});


test('every authored component uses the same enabled contract and retains its identity and data',()=>{
    const world=new World(),mesh={},material={},assets=new Map([['mesh',mesh],['mat',material]]),renderer={meshes:new Set([mesh]),materials:new Set([material])},context={assets,renderer};
    for(const type of Object.keys(sceneComponentSchemas)){
        assert.match(type,/^[a-z][a-zA-Z0-9]*$/);
        const a=world.createActant(type),b=world.createActant(type);
        const first=a.addComponent(type,componentDefaults(type,assets,renderer)),second=b.addComponent(type,componentDefaults(type,assets,renderer));
        const recipe=captureSceneComponent(type,first,assets);
        patchCommonComponent([a,b],type,'enabled',false,context);
        assert.equal(a.getComponent(type),first);assert.equal(b.getComponent(type),second);
        assert.equal(a.enabled,true);assert.equal(b.enabled,true);
        assert.ok(![...world.query(type)].includes(first));assert.ok(![...world.query(type)].includes(second));
        assert.deepEqual(captureSceneComponent(type,first,assets),{...recipe,enabled:false});
        patchCommonComponent([a,b],type,'enabled',true,context);
        assert.ok([...world.query(type)].includes(first));assert.ok([...world.query(type)].includes(second));
        assert.deepEqual(captureSceneComponent(type,first,assets),recipe);
    }
    const a=world.createActant(),rb=a.addComponent('rigidbody',{type:'dynamic',enabled:false});a.addComponent('character',componentDefaults('character',assets,renderer));
    assert.throws(()=>componentPatch(a,'rigidbody','enabled',true,context),/cannot both be enabled/);assert.equal(rb.enabled,false);
});


test('inherited defaults are display values, not authored data; context-dependent defaults follow engine policies',()=>{
    const world=new World(),a=world.createActant();a.transform.setPosition(2,3,4);
    const camera=a.addComponent('camera',{}),renderer={shadows:{far:25,bias:.003,normalBias:.04,softness:2,strength:.8}};
    const field=(type,data,key)=>describeComponent(type,data,renderer).find(p=>p.key===key);
    assert.equal(field('camera',camera,'fov').defaultValue,60);assert.equal(field('camera',camera,'fov').present,false);
    assert.deepEqual(field('camera',camera,'target').defaultValue,[2,3,5]);
    assert.equal(field('camera',camera,'followPlayer').defaultValue,false);
    assert.deepEqual(captureSceneComponent('camera',camera,new Map()),{enabled:true});
    const light=a.addComponent('light',{type:'spot',range:1,intensity:0,castShadows:false});
    assert.equal(field('light',light,'shadowDistance').defaultValue,25);assert.equal(field('light',light,'shadowNear').defaultValue,.05);
    assert.equal(field('light',light,'shadowBias').defaultValue,.003);assert.equal(field('light',light,'intensity').value,0);assert.equal(field('light',light,'castShadows').value,false);
    const render=a.addComponent('render',{mesh:{},material:{}});
    assert.equal(field('render',render,'mobility').defaultValue,'static');assert.equal(field('render',render,'lod').defaultValue,true);
    a.addComponent('rigidbody',{type:'dynamic'});assert.equal(field('render',render,'mobility').defaultValue,'dynamic');assert.equal(field('render',render,'lod').defaultValue,false);
    assert.equal(Object.hasOwn(render,'lod'),false);assert.equal(Object.hasOwn(render,'mobility'),false);
});
