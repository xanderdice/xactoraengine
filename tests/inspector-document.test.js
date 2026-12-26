import test from 'node:test';
import assert from 'node:assert/strict';
import {componentFields,componentDefaults,patchComponents,availableComponents,normalizeSceneRenderDefaults} from '../editor/public/inspector.js';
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
    assert.deepEqual(field.effective,[undefined,undefined,false]);
    assert.deepEqual(field.values,[undefined,undefined,false]);
    assert.deepEqual(field.authored,[undefined,undefined,false]);
});

test('legacy GLB renders materialize defaults without changing explicit overrides',()=>{
 const scene={version:2,entities:{a:{components:{render:{mesh:asset,material:asset}}},b:{components:{render:{mesh:asset,lod:false,impostor:false,occlusionCull:false}}}}};
 const result=normalizeSceneRenderDefaults(scene);
 assert.equal(result.entities.a.components.render.lod,true);
 assert.equal(result.entities.a.components.render.impostor,true);
 assert.equal(result.entities.b.components.render.lod,false);
 assert.equal(result.entities.b.components.render.impostor,false);
 assert.equal(result.entities.b.components.render.occlusionCull,false);
 assert.equal(Object.hasOwn(result.entities.a.components.render,'occluder'),false);
 assert.equal(Object.hasOwn(scene.entities.a.components.render,'lod'),false);
 assert.equal(normalizeSceneRenderDefaults(result),result);
});

test('engine codec is the source of editor defaults and preserves dynamic LOD policy',async()=>{
 const {createSceneComponent,sceneComponentDefaultValue,normalizeSceneComponentDefaults}=await import('../src/core/scene.js');
 for(const type of Object.keys(sceneComponentSchemas))assert.deepEqual(componentDefaults(type),createSceneComponent(type));
 assert.equal(sceneComponentDefaultValue('render','occluder',{mesh:'box'}),undefined);
 const scene={version:2,entities:{a:{components:{render:{mesh:'box',mobility:'dynamic'}}},b:{components:{render:{mesh:'box',mobility:'static',lod:false,occluder:false}}}}};
 const normalized=normalizeSceneComponentDefaults(scene);
 assert.equal(Object.hasOwn(normalized.entities.a.components.render,'lod'),false);
 assert.equal(Object.hasOwn(normalized.entities.a.components.render,'impostor'),false);
 assert.equal(normalized.entities.b.components.render.lod,false);
 assert.equal(normalized.entities.b.components.render.occluder,false);
 assert.equal(normalized.entities.b.components.render.occlusionCull,true);
});

test('new component values are independent of other creations and Inspector hints', () => {
    const camera = componentDefaults('camera');
    assert.deepEqual(camera, {enabled:true, followPlayer:false, followOffset:[0,2,-5], near:.1, far:1000, fov:60});
    const collider = componentDefaults('collider');
    assert.deepEqual(collider, {enabled:true, type:'box', radius:.5, halfExtents:[.5,.5,.5], trigger:false, layer:1, mask:0xffffffff});
    const light = componentDefaults('light');
    assert.equal(light.range, 10);
    assert.equal(light.castShadows, false);
    assert.equal(light.intensity, 1);
    for (const key of ['direction','shadowNear','shadowDistance','shadowCasterDistance','shadowStrength','shadowFilter']) {
        assert.equal(Object.hasOwn(light, key), false, key);
    }
    assert.deepEqual(componentDefaults('audioListener'), {enabled:true});
    assert.deepEqual(componentDefaults('script'), {enabled:true, bindings:[]});
    camera.followOffset[1] = 99;
    collider.halfExtents[0] = 99;
    componentFields('light', [light]).find(field => field.key === 'color').hint[1] = 99;
    assert.deepEqual(componentDefaults('camera').followOffset, [0,2,-5]);
    assert.deepEqual(componentDefaults('collider').halfExtents, [.5,.5,.5]);
    assert.deepEqual(componentDefaults('light').color, [1,1,1]);
});

test('mixed preset axis edits use each inherited vector and clearing restores inheritance', () => {
    const d = doc('particleSystem', {enabled:true, preset:'fire'}, {enabled:true, preset:'smoke'});
    const components = () => Object.values(d.entities).map(node => node.components.particleSystem);
    const velocity = () => componentFields('particleSystem', components()).find(field => field.key === 'velocity');
    const before = velocity();
    assert.equal(before.hint, undefined);
    assert.notDeepEqual(before.effective[0], before.effective[1]);
    patchComponents(d, ['a','b'], 'particleSystem', 'velocity', 7, 0);
    assert.deepEqual(velocity().values, before.effective.map(([,y,z]) => [7,y,z]));
    patchComponents(d, ['a','b'], 'particleSystem', 'velocity', undefined);
    assert.deepEqual(velocity(), before);
    for (const component of components()) assert.equal(Object.hasOwn(component, 'velocity'), false);
});

test('legacy Render migration follows implicit motion on the Actant and its parents', () => {
    for (const motion of [{rigidbody:{type:'dynamic'}}, {character:{}}, {script:{}}, {render:{mobility:'dynamic'}}]) {
        const scene = {version:2, entities:{
            parent:{components:motion},
            child:{parent:'parent', components:{render:{}}},
            fixed:{parent:'parent', components:{render:{mobility:'static'}}}
        }};
        const result = normalizeSceneRenderDefaults(scene);
        const child = result.entities.child.components.render;
        assert.equal(Object.hasOwn(child, 'lod'), false);
        assert.equal(Object.hasOwn(child, 'impostor'), false);
        assert.equal(result.entities.fixed.components.render.lod, true);
        assert.equal(normalizeSceneRenderDefaults(result), result);
    }
    const scene = {version:2, entities:{a:{components:{script:{}, render:{lod:true, occluder:true}}}}};
    const render = normalizeSceneRenderDefaults(scene).entities.a.components.render;
    assert.equal(render.lod, true);
    assert.equal(render.occluder, true);
    assert.equal(Object.hasOwn(render, 'impostor'), false);
});
