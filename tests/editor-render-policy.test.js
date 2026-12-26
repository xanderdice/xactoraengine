import test from 'node:test';
import assert from 'node:assert/strict';
import {World} from '../src/core/world.js';
import {inspectRenderPolicy, lodFlags, lightBakeMode} from '../src/renderer/mobility.js';
import {componentFields} from '../editor/public/inspector.js';

// Reduced, source-derived regression fixture from the operator's Main.json.
const scene={entities:{
    root:{resource_id:'root',name:'Main',parent:null,components:{}},
    model:{resource_id:'model',name:'krampus',parent:'root',components:{}},
    cube:{resource_id:'cube',name:'Cube',parent:'root',components:{render:{mesh:'krampus:mesh:0',lod:true,occluder:true}}},
    primitive:{resource_id:'primitive',name:'Primitive 0',parent:'model',components:{render:{mesh:'krampus:mesh:0'}}},
    copy:{resource_id:'copy',name:'Primitive 0 copy',parent:'model',components:{render:{mesh:'krampus:mesh:0',mobility:'dynamic'},character:{enabled:true}}}
}};
const byName=name=>Object.values(scene.entities).find(e=>e.name===name&&e.components.render?.mesh?.includes(':mesh:0'));

test('editor suggestions are not persisted flags for the three real Krampus actants',()=>{
    const cube=byName('Cube'),primitive=byName('Primitive 0'),copy=byName('Primitive 0 copy');
    assert.ok(cube&&primitive&&copy);
    assert.equal(cube.components.render.lod,true);
    assert.equal(primitive.components.render.lod,undefined);
    assert.equal(copy.components.render.lod,undefined);
    const lod=componentFields('render',[copy.components.render]).find(field=>field.key==='lod');
    assert.equal(lod.hint,true);
    assert.deepEqual(lod.authored,[undefined]);
    assert.equal(lod.values[0],undefined);
});

test('runtime policy matches the renderer flags for the three real Krampus actants',()=>{
    const world=new World(),entities=scene.entities;
    const runtime=new Map();
    for(const node of Object.values(entities))runtime.set(node.resource_id,world.createActant(node.name));
    for(const node of Object.values(entities))if(node.parent)runtime.get(node.parent).addChild(runtime.get(node.resource_id));
    for(const node of Object.values(entities)){
        const actor=runtime.get(node.resource_id);
        for(const [type,data] of Object.entries(node.components)){
            if(type==='render')actor.addComponent(type,{...data,mesh:{},material:{alphaMode:'opaque'}});
            else if(['character','script','rigidbody','animator'].includes(type))actor.addComponent(type,data);
        }
    }
    const expected=new Map([['Cube',0],['Primitive 0',0],['Primitive 0 copy',1]]);
    for(const [name,flag] of expected){
        const node=byName(name),component=runtime.get(node.resource_id).getComponent('render');
        assert.equal(lodFlags(component),flag,name);
        assert.equal(inspectRenderPolicy(component).lodFlag,flag,name);
    }
    const copy=runtime.get(byName('Primitive 0 copy').resource_id).getComponent('render');
    copy.lod=true;
    assert.equal(inspectRenderPolicy(copy).lodFlag,2);
    copy.impostor=true;
    assert.equal(inspectRenderPolicy(copy).lodFlag,0);
});

test('light effective bake mode follows moving parents',()=>{
    const world=new World(),parent=world.createActant('parent'),child=world.createActant('child');
    parent.addChild(child);
    const light=child.addComponent('light',{type:'point',bakeMode:'static'});
    assert.equal(lightBakeMode(light),'static');
    parent.addComponent('script');
    assert.equal(lightBakeMode(light),'dynamic');
});


test('absent authored values remain unset for all component types, not just LOD',()=>{
    for(const [type,key,hint] of [
        ['render','lod',true],['render','impostor',true],
        ['render','occlusionCull',true],['render','mobility','static'],
        ['light','castShadows',false],['camera','followPlayer',false],
        ['audioSource','loop',false],['rigidbody','allowSleep',false],
        ['collider','trigger',false]
    ]){
        const field=componentFields(type,[{}]).find(item=>item.key===key);
        assert.ok(field,`${type}.${key}`);
        assert.equal(field.hint,hint,`${type}.${key} hint`);
        assert.deepEqual(field.authored,[undefined],`${type}.${key} authored`);
        assert.deepEqual(field.values,[undefined],`${type}.${key} visible`);
    }
    const explicit=componentFields('render',[{lod:true}]).find(field=>field.key==='lod');
    assert.deepEqual(explicit.values,[true]);
    const mixed=componentFields('render',[{lod:true},{}]).find(field=>field.key==='lod');
    assert.deepEqual(mixed.values,[true,undefined]);
});
