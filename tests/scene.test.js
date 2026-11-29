import test from 'node:test';
import assert from 'node:assert/strict';
import { Physics } from '../src/physics/physics.js';
import { World } from '../src/core/world.js';
import { serializeScene, instantiateScene } from '../src/engine.js';

const engineFor = (world, meshes = [], materials = []) => ({world,root:world.root,renderer:{meshes:new Set(meshes),materials:new Set(materials)}});
function fixture() {
    const world = new World(), root = world.createEntity('Room'), child = world.createEntity('Object');
    root.transform.setPosition(1,2,3).setRotation(0,Math.PI/2,0);
    root.addChild(child); child.transform.setPosition(0,0,4).setScale(2,1,1);
    const mesh = {}, material = {}, assets = new Map([['box',mesh],['white',material]]);
    child.addComponent('render',{mesh,material,color:new Float32Array([1,0,0,1]),lod:false});
    child.addComponent('collider',{type:'box',halfExtents:[.5,.5,.5]});
    root.addComponent('light',{type:'point',intensity:2,enabled:false});
    return {world,root,child,mesh,material,assets,engine:engineFor(world,[mesh],[material])};
}
test('scene roundtrip and independent prefab transforms share registered assets',()=>{
    const {world,root,child,mesh,material,assets,engine} = fixture();
    const data = JSON.parse(JSON.stringify(serializeScene(root,{assets})));
    const copy = instantiateScene(engine,data,{assets}), second = instantiateScene(engine,data,{assets});
    const c = [...copy.children][0], s = [...second.children][0];
    assert.deepEqual(serializeScene(copy,{assets}),data);
    assert.deepEqual(c.transform.update(),child.transform.update());
    assert.ok(Math.abs(c.transform.world[12]-5)<1e-6);
    assert.equal(c.getComponent('render').mesh,mesh); assert.equal(s.getComponent('render').material,material);
    assert.equal(copy.getComponent('light').enabled,false);
    c.getComponent('render').color[0]=0; assert.equal(s.getComponent('render').color[0],1);
    copy.destroy(); second.destroy(); assert.equal(world.entities.size,3);
});
test('matrix override, disabled hierarchy and explicit camera target roundtrip',()=>{
    const world = new World(), root = world.createEntity('camera'); root.setEnabled(false);
    const matrix = [1,0,0,0,0,1,0,0,0,0,1,0,3,4,5,1];
    root.transform.setLocalMatrix(matrix); root.addComponent('camera',{target:[0,1,10],near:.1,far:100});
    const copy = instantiateScene(engineFor(world),serializeScene(root));
    assert.deepEqual(Array.from(copy.transform.update()),matrix); assert.equal(copy.active,false);
    assert.deepEqual(copy.getComponent('camera').target,[0,1,10]);
});
test('bad format, hierarchy, assets and components reject before modifying world',()=>{
    const {world,root,assets,engine} = fixture(), data = serializeScene(root,{assets});
    const bad = [d=>d.coordinates='RH',d=>d.version=2,d=>d.nodes[1].parent=1,d=>d.nodes[1].components[0].data.mesh='missing',d=>d.nodes[0].transform.position[0]=NaN,d=>d.nodes[1].components.push(d.nodes[1].components[0]),d=>d.nodes[1].components[0].data.entity={},d=>d.origin[0]=32];
    for (const mutate of bad) {
        const d = structuredClone(data); mutate(d); const revision = world.revision;
        assert.throws(()=>instantiateScene(engine,d,{assets}),/Scene:/); assert.equal(world.entities.size,3); assert.equal(world.revision,revision);
    }
    assert.throws(()=>serializeScene(root),/unregistered/);
    root.addComponent('script',{}); assert.throws(()=>serializeScene(root,{assets}),/unsupported component/);
});
test('unexpected commit failure rolls back all created entities and components',()=>{
    const {world,root,assets,engine} = fixture(), data = serializeScene(root,{assets});
    const register = world.register.bind(world);
    world.register = (type,c) => { register(type,c); if(type==='collider')throw Error('injected'); };
    assert.throws(()=>instantiateScene(engine,data,{assets}),/injected/);
    assert.equal(world.entities.size,3); assert.equal(world.root.children.size,1);
    assert.equal(world.components.get('render').size,1); assert.equal(world.components.get('collider').size,1);
});

test('loaded collider uses existing physics index and disappears on destruction',()=>{
    const {world,root,assets,engine} = fixture(), data = serializeScene(root,{assets});
    const copy = instantiateScene(engine,data,{assets}); root.destroy();
    const physics = new Physics(world), child = [...copy.children][0];
    const p = child.transform.update();
    const hit = physics.raycast([p[12],p[13]+4,p[14]],[0,-1,0],{maxDistance:8});
    assert.equal(hit.entity,child); assert.ok(Math.abs(hit.distance-3.5)<1e-6);
    copy.destroy(); assert.equal(physics.raycast([p[12],p[13]+4,p[14]],[0,-1,0],{maxDistance:8}),null);
});

test('renderer ownership and asset kind checked before commit',()=>{
    const {world,root,assets,engine} = fixture(), data = serializeScene(root,{assets});
    const swapped = new Map([['box',assets.get('white')],['white',assets.get('box')]]);
    const rev = world.revision;
    assert.throws(()=>instantiateScene(engine,data,{assets:swapped}),/wrong kind/);
    assert.throws(()=>instantiateScene(engineFor(world),data,{assets}),/not owned/);
    engine.disposed=true; assert.throws(()=>instantiateScene(engine,data,{assets}),/unavailable/);
    assert.equal(world.revision,rev);
});

test('entity-map v2 preserves IDs, ordered children, component map and shared assets across reload',()=>{
    const {root,child,assets,engine,mesh,material}=fixture();const extra=engine.world.createEntity('Second');root.addChild(extra);
    const data=serializeScene(root,{assets,format:'entities'});assert.equal(data.version,2);const r=data.entities[data.root];assert.equal(r.parent,null);assert.equal(r.children.length,2);
    assert.equal(data.entities[r.children[0]].name,child.name);assert.equal(data.entities[r.children[0]].components.render.mesh,'box');
    const freshWorld=new World(),freshEngine=engineFor(freshWorld,[mesh],[material]);const restored=instantiateScene(freshEngine,JSON.parse(JSON.stringify(data)),{assets});assert.deepEqual(serializeScene(restored,{assets,format:'entities'}),data);
    const copy=instantiateScene(engine,JSON.parse(JSON.stringify(data)),{assets});assert.notEqual(copy.guid,root.guid);assert.equal([...copy.children][0].getComponent('render').mesh,mesh);
    // Conflicting prefab IDs are remapped at creation, not at serialization.
    root.addChild(copy);const merged=serializeScene(root,{assets,format:'entities'});assert.equal(merged.root,data.root);assert.equal(Object.keys(merged.entities).length,6);assert.equal(new Set(Object.keys(merged.entities)).size,6);
    assert.deepEqual(serializeScene(root,{assets,format:'entities'}),merged);
});
test('direct v2 serialization preserves exact breadth-first layout, transforms, tags and excluded subtree',()=>{
    const {world,root,child,assets,engine}=fixture();
    const second=world.createEntity('Second'),grandchild=world.createEntity('Grandchild'),excluded=world.createEntity('Excluded');
    root.addChild(second);child.addChild(grandchild);root.addChild(excluded);excluded.addChild(world.createEntity('Hidden'));
    child.tags.add('player','visible');second.setEnabled(false);
    grandchild.transform.setLocalMatrix([1,0,0,0,0,1,0,0,0,0,1,0,3,4,5,1]);
    const opts={assets,exclude:excluded},legacy=serializeScene(root,opts),order=[root,child,second,grandchild];
    const entities={};
    for(const [i,n] of legacy.nodes.entries()){
        const id=order[i].guid,parent=n.parent<0?null:order[n.parent].guid;
        entities[id]={resource_id:id,name:n.name,enabled:n.enabled,parent,children:[],...n.transform,components:Object.fromEntries(n.components.map(c=>[c.type,c.data])),...(n.tags?{tags:n.tags}:{})};
        if(parent!==null)entities[parent].children.push(id);
    }
    const expected={version:2,coordinates:legacy.coordinates,origin:legacy.origin,root:root.guid,entities};
    const actual=serializeScene(root,{...opts,format:'entities'});
    assert.equal(JSON.stringify(actual),JSON.stringify(expected));
    assert.equal(Object.hasOwn(actual.entities,excluded.guid),false);
    const copy=instantiateScene(engine,actual,{assets});
    assert.equal([...copy.children].length,2);
    assert.deepEqual([...copy.children][0].tags.list(),['player','visible']);
    copy.destroy();
    child.getComponent('render').color[0]=.5;
    assert.equal(actual.entities[child.guid].components.render.color[0],1);
});
test('entity-map validation rejects cycles, dangling or inconsistent links, duplicates and unreachable records before mutation',()=>{
    const {root,assets,engine,world}=fixture(),data=serializeScene(root,{assets,format:'entities'}),id=data.root,child=data.entities[id].children[0];
    const invalid=[d=>d.entities[id].children.push(id),d=>d.entities[id].children.push(child),d=>d.entities[id].children.push('missing'),d=>d.entities[child].parent=null,d=>d.entities[child].resource_id='other',d=>d.entities[id].children=[],d=>d.entities[child].matrix=Array(16).fill(0),d=>d.entities[child].components.render.mesh='missing'];
    for(const mutate of invalid){const d=structuredClone(data);mutate(d);const revision=world.revision;assert.throws(()=>instantiateScene(engine,d,{assets}),/Scene:/);assert.equal(world.revision,revision);assert.equal(world.entities.size,3);}
});

test('authored audio source and listener persist by reference in both formats, reject invalid data',()=>{
    const world=new World(),engine=engineFor(world),root=world.createEntity('Audio'),id='asset-00000000-0000-4000-8000-000000000001';
    root.addComponent('audioSource',{clip:id,bus:'music',volume:.4,loop:true,spatial:false,refDistance:1,maxDistance:50,rolloff:1});
    root.addComponent('audioListener',{target:[0,0,10]});
    for(const format of ['nodes','entities']){
        const doc=serializeScene(root,{format}),copy=instantiateScene(engine,JSON.parse(JSON.stringify(doc)),{replaceRoot:format==='entities'?root:null});
        assert.equal(copy.getComponent('audioSource').clip,id);assert.equal(copy.getComponent('audioSource').bus,'music');assert.deepEqual(copy.getComponent('audioListener').target,[0,0,10]);copy.destroy();
    }
    for(const patch of [{clip:'../file.wav'},{bus:'unknown'},{volume:2},{refDistance:0},{maxDistance:.1},{rolloff:-1}]){
        const doc=serializeScene(root);Object.assign(doc.nodes[0].components.find(c=>c.type==='audioSource').data,patch);
        assert.throws(()=>instantiateScene(engine,doc),/audio/);
    }
});

test('physics authored configuration is strict in v1/v2 while known live solver state is excluded',()=>{
    const world=new World(),engine=engineFor(world),root=world.createEntity('Scene'),body=world.createEntity('Body'),character=world.createEntity('Controller');root.addChild(body);root.addChild(character);
    const rb=body.addComponent('rigidbody',{type:'dynamic',mass:3,gravityScale:1,restitution:.4,friction:.7,allowSleep:true,angular:false,angularDamping:.1,velocity:[1,2,3],sleepTime:.4,sleeping:true,sleepPosition:[0,0,0],angularVelocity:[0,0,0]});
    character.addComponent('character',{playerInput:true,cameraRelative:true,radius:.4,height:2,skin:.02,stepHeight:.3,slopeLimit:45,groundSnap:.1,speed:2,jumpSpeed:5,gravityScale:1,layer:1,mask:0xffffffff,grounded:true,verticalVelocity:2,velocity:[0,0,0],moveInput:[1,0],jumpRequested:true,groundNormal:[0,1,0],collisionFlags:4});
    for(const format of ['nodes','entities']){
        const doc=serializeScene(root,{format}),copy=instantiateScene(engine,JSON.parse(JSON.stringify(doc)),{replaceRoot:format==='entities'?root:null});
        assert.deepEqual(serializeScene(copy,{format}),doc);const [b,c]=copy.children;assert.equal(b.getComponent('rigidbody').velocity,undefined);assert.equal(c.getComponent('character').grounded,undefined);copy.destroy();
        for(const [which,key,value] of [['body','velocity',[1,2,3]],['body','mass',0],['body','type','kinematic'],['body','friction',1.1],['body','restitution',-1],['body','angularDamping',-1],['character','playerInput','true'],['character','cameraRelative','true'],['character','grounded',true],['character','height',.1],['character','speed',-1],['character','mask',1.5]]){
            const bad=structuredClone(doc),data=format==='nodes'?bad.nodes[which==='body'?1:2].components[0].data:bad.entities[which==='body'?body.guid:character.guid].components[which==='body'?'rigidbody':'character'];data[key]=value;
            const rev=world.revision;assert.throws(()=>instantiateScene(engine,bad),/Scene:/);assert.equal(world.revision,rev);
        }
    }
    rb.unknownState=1;assert.throws(()=>serializeScene(root),/unsupported rigidbody.unknownState/);delete rb.unknownState;
    body.addComponent('character');assert.throws(()=>serializeScene(root),/cannot both be enabled/);body.removeComponent('character');
    body.addComponent('collider',{type:'obb'});assert.throws(()=>serializeScene(root),/Collider must be static/);body.removeComponent('collider');
    const doc=serializeScene(root);doc.nodes[1].components.push({type:'character',data:{enabled:true}});const rev=world.revision;assert.throws(()=>instantiateScene(engine,doc),/cannot both be enabled/);assert.equal(world.revision,rev);
});

test('script authoring persists only registered asset identity, never runtime code or entries',()=>{
    const world=new World(),root=world.createEntity(),engine=engineFor(world),id='asset-00000000-0000-4000-8000-000000000001';
    root.addComponent('script',{asset:id,scripts:[{type:class {},attributes:{runtime:42}}]});
    for(const format of ['nodes','entities']){
        const doc=serializeScene(root,{format}),copy=instantiateScene(engine,JSON.parse(JSON.stringify(doc)));
        assert.deepEqual(copy.getComponent('script').asset,id);assert.equal(copy.getComponent('script').scripts,undefined);
        assert.equal(JSON.stringify(doc).includes('runtime'),false);copy.destroy();
        const invalid=structuredClone(doc),c=format==='nodes'?invalid.nodes[0].components[0].data:invalid.entities[invalid.root].components.script;
        c.scripts=[];assert.throws(()=>instantiateScene(engine,invalid),/unsupported script.scripts/);delete c.scripts;c.asset='../test.js';assert.throws(()=>instantiateScene(engine,invalid),/invalid script asset/);
    }
});

test('camera follow settings round-trip and reject malformed offsets without world mutation',()=>{
    const world=new World(),engine=engineFor(world),camera=world.createEntity('Follow camera');
    camera.addComponent('camera',{followPlayer:true,followOffset:[0,2,-5],near:.1,far:100,fov:60});
    for(const format of ['nodes','entities']){
        const doc=serializeScene(camera,{format}),copy=instantiateScene(engine,structuredClone(doc),{replaceRoot:format==='entities'?camera:null});
        assert.deepEqual(serializeScene(copy,{format}),doc);copy.destroy();
        for(const patch of [{followPlayer:'true'},{followOffset:[0,0,0]},{followOffset:[1,2]},{followOffset:[1,Infinity,2]}]){
            const bad=structuredClone(doc),data=format==='nodes'?bad.nodes[0].components[0].data:bad.entities[camera.guid].components.camera;
            Object.assign(data,patch);const rev=world.revision;assert.throws(()=>instantiateScene(engine,bad),/Scene:/);assert.equal(world.revision,rev);
        }
    }
});

test('camera controller references remap for V1 copies and V2 conflicts, preserve GUIDs at replacement',()=>{
 const w=new World(),engine=engineFor(w),root=w.createEntity('Group'),camera=w.createEntity('Camera'),target=w.createEntity('AI target');root.addChild(camera);root.addChild(target);
 camera.addComponent('camera');const c=camera.addComponent('cameraController',{mode:'thirdPerson',target:target.guid});c.viewDelta=[0,0,1];c.controlState={mode:'thirdPerson'};
 const v1=serializeScene(root),v2=serializeScene(root,{format:'entities'});
 assert.equal(v1.nodes[1].components.find(c=>c.type==='cameraController').data.target,2);assert.equal(v2.entities[camera.guid].components.cameraController.target,target.guid);assert.equal(v2.entities[camera.guid].components.cameraController.viewDelta,undefined);
 for(const doc of [v1,v2]){const copy=instantiateScene(engine,doc),[cam,actor]=copy.children;assert.notEqual(actor.guid,target.guid);assert.equal(cam.getComponent('cameraController').target,actor.guid);copy.destroy();}
 const solo=instantiateScene(engine,serializeScene(camera));assert.equal(solo.getComponent('cameraController').target,target.guid);solo.destroy();
 const replace=instantiateScene(engine,v2,{replaceRoot:root});root.destroy();const [cam,actor]=replace.children;assert.equal(cam.guid,camera.guid);assert.equal(actor.guid,target.guid);assert.equal(cam.getComponent('cameraController').target,actor.guid);
 for(const [doc,patch] of [[v1,{target:99}],[v2,{target:1}],[v2,{mode:'unknown'}],[v2,{target:'not a guid'}],[v2,{distance:0}],[v2,{viewDelta:[0,0,1]}]]){
    const invalid=structuredClone(doc),data=invalid.version===1?invalid.nodes[1].components.find(c=>c.type==='cameraController').data:invalid.entities[camera.guid].components.cameraController;Object.assign(data,patch);const size=w.entities.size,revision=w.revision;
    assert.throws(()=>instantiateScene(engine,invalid),/Scene:/);assert.equal(w.entities.size,size);assert.equal(w.revision,revision);
 }
});
