import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world.js';
import { Physics } from '../src/physics/physics.js';
import { ScriptSystem } from '../src/core/scripts.js';
import { SceneManager } from '../src/core/scene-manager.js';
import { serializeScene, instantiateScene } from '../src/core/scene.js';
function fixture(){
    const world=new World(),engine={world,root:world.root,renderer:{meshes:new Set(),materials:new Set()},physics:new Physics(world),camera:null};
    engine.scripts=new ScriptSystem(engine);engine.scenes=new SceneManager(engine);
    const root=world.createActant('Level'),camera=world.createActant('Camera');root.addChild(camera);camera.addComponent('camera');camera.tags.add('camera','playable');
    const actor=world.createActant('Actor');root.addChild(actor);actor.tags.add('enemy','npc');actor.addComponent('character',{playerInput:true});actor.addComponent('npc');
    const doc=serializeScene(root,{format:'entities'});root.destroy();return {world,engine,doc,cameraId:camera.guid,actorId:actor.guid};
}
test('tags are case-sensitive, OR/AND queries, subtree scope, roundtrip v1/v2 and atomic rejection',()=>{
    const {world,engine,doc,actorId}=fixture(),root=instantiateScene(engine,doc),actor=world.guids.get(actorId);
    assert.deepEqual(actor.tags.list(),['enemy','npc']);assert.equal(actor.tags.has('NPC'),false);assert.equal(actor.tags.has(['enemy','npc']),true);assert.equal(actor.tags.has(['enemy','playable']),false);
    assert.deepEqual(root.findByTag('enemy','camera').map(e=>e.name),['Camera','Actor']);
    const outside=world.createActant('Outside');outside.tags.add('enemy');assert.equal(root.findByTag('enemy').length,1);assert.equal(world.findByTag('enemy').length,2);
    const version=world.revision;assert.equal(actor.tags.add('npc'),false);assert.equal(world.revision,version);assert.throws(()=>actor.tags.add('bad,tag'),/Invalid/);assert.deepEqual(actor.tags.list(),['enemy','npc']);
    const v1=serializeScene(root),copy=instantiateScene(engine,v1);assert.deepEqual(copy.findByTag('npc')[0].tags.list(),['enemy','npc']);assert.ok(copy.findByTag('npc')[0].getComponent('npc').enabled);
    const bad=structuredClone(doc);bad.entities[actorId].tags=['duplicate','duplicate'];const count=world.actants.size;assert.throws(()=>instantiateScene(engine,bad),/Invalid actant tags/);assert.equal(world.actants.size,count);
    actor.tags.remove('enemy');assert.equal(root.findByTag('enemy').length,0);actor.tags.clear();assert.equal(actor.tags.size,0);assert.equal(Object.hasOwn(serializeScene(root,{format:'entities'}).entities[actorId],'tags'),false);root.destroy();copy.destroy();outside.destroy();assert.equal(world.findByTag('npc').length,0);
});
test('NPC marker blocks human input but preserves manual character movement',()=>{
    const {world,engine,doc,actorId}=fixture();engine.scenes.load(doc);const actor=world.guids.get(actorId);let reads=0;const input=()=>{reads++;return {x:1,z:0,jump:false};};
    engine.physics.setCharacterMove(actor,0,1);for(let i=0;i<10;i++)engine.physics.step(1/60,input);assert.equal(reads,0);assert.ok(actor.transform.position[2]>0);assert.equal(actor.transform.position[0],0);
    actor.setComponentEnabled('npc',false);engine.physics.step(1/60,input);assert.equal(reads,1);assert.ok(actor.transform.position[0]>0);engine.scenes.clear();
});
test('scene replace validates before destroying; additive roots independent; assets and external actants survive',()=>{
    const {world,engine,doc,cameraId}=fixture(),persist=world.createActant('Persistent');
    const a=engine.scenes.load(doc);assert.equal(engine.camera.guid,cameraId);assert.deepEqual(engine.scenes.loaded,[a]);
    const bad=structuredClone(doc);bad.origin=[1,0,0];assert.throws(()=>engine.scenes.load(bad),/origin mismatch/);assert.equal(engine.scenes.current,a);assert.equal(a.destroyed,false);
    const b=engine.scenes.load(doc,{additive:true});assert.notEqual(a.guid,b.guid);assert.equal(engine.camera.guid,cameraId);assert.deepEqual(engine.scenes.loaded,[a,b]);
    assert.ok(engine.scenes.unload(b));assert.equal(engine.scenes.current,a);assert.equal(b.destroyed,true);assert.equal(engine.camera.guid,cameraId);
    const replacement=engine.scenes.load(doc);assert.equal(a.destroyed,true);assert.equal(replacement.guid,a.guid);assert.equal(engine.camera.guid,cameraId);assert.notEqual(engine.camera,undefined);assert.ok(!persist.destroyed);
    engine.scenes.clear();assert.equal(engine.scenes.loaded.length,0);assert.equal(engine.camera,null);assert.equal(world.actants.size,2);assert.equal(world.guids.size,2);assert.equal(engine.scenes.unload(persist),false);
});
test('scene manager prepares only explicitly registered scripts and releases lifecycle on unload',()=>{
    const {world,engine,doc,actorId}=fixture();const id='asset-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';doc.entities[actorId].components.script={enabled:true,asset:id};
    assert.throws(()=>engine.scenes.load(doc,{prepareScripts:true}),/no registrado/);assert.equal(engine.scenes.loaded.length,0);assert.equal(world.actants.size,1);
    let destroys=0;class Trusted {onDestroy(){destroys++;}}engine.scripts.register(id,Trusted);
    const root=engine.scenes.load(doc,{prepareScripts:true});engine.scripts.step(1/60);assert.equal(engine.scripts.records.size,1);engine.scenes.unload(root);assert.equal(destroys,1);assert.equal(engine.scripts.records.size,0);
});
test('asynchronous scene loading is bounded, cancellable and rejects concurrent operations',async()=>{
    const {engine,doc}=fixture(),url='data:application/json,'+encodeURIComponent(JSON.stringify(doc));
    const loading=engine.scenes.loadURL(url);assert.throws(()=>engine.scenes.load(doc),/progress/);const root=await loading;assert.equal(engine.scenes.current,root);
    await assert.rejects(engine.scenes.loadURL('data:application/json,invalid'),SyntaxError);assert.equal(engine.scenes.current,root);
    const cancel=engine.scenes.loadURL(url);engine.scenes.cancelLoad();await assert.rejects(cancel,{name:'AbortError'});assert.equal(engine.scenes.current,root);
    const disposal=engine.scenes.loadURL(url);engine.scenes.dispose();await assert.rejects(disposal,{name:'AbortError'});assert.ok(root.destroyed);assert.throws(()=>engine.scenes.load(doc),/unavailable/);
});
test('direct destruction unregisters managed roots and recovers the surviving scene camera',()=>{
    const {world,engine,doc}=fixture(),a=engine.scenes.load(doc),camera=engine.camera;
    const b=engine.scenes.load(doc,{additive:true,activateCamera:true});assert.notEqual(engine.camera,camera);
    b.destroy();assert.equal(engine.scenes.current,a);assert.deepEqual(engine.scenes.loaded,[a]);assert.equal(engine.camera,camera);assert.equal(engine.scenes.unload(b),false);
    for(let i=0;i<100;i++){const root=engine.scenes.load(doc,{additive:true});root.destroy();assert.equal(engine.scenes.current,a);assert.equal(engine.scenes.unload(root),false);}
    a.destroy();assert.equal(engine.scenes.current,null);assert.equal(engine.camera,null);assert.equal(engine.scenes.loaded.length,0);assert.equal(world.actants.size,1);assert.equal(world.guids.size,1);
});

test('runtime prefab instantiates independent v1 subtrees with resident assets and registered scripts; rejects invalid templates atomically',async()=>{
    const {makeRuntimePrefab}=await import('../editor/public/audits/worker-scene-fixture.js');
    const {world,engine,doc}=fixture(),mesh={},material={},assets=new Map([['box',mesh],['mat',material]]);
    engine.renderer.meshes.add(mesh);engine.renderer.materials.add(material);
    const root=engine.scenes.load(doc,{assets});const prefab=makeRuntimePrefab(),id=prefab.nodes[0].components[1].data.bindings[0].asset;
    const before=world.actants.size,original=JSON.stringify(prefab);
    assert.throws(()=>engine.scenes.instantiatePrefab(prefab),/no registrado/);assert.equal(world.actants.size,before);
    let initialized=0,destroyed=0;class Probe{onInitialize(){initialized++;}onDestroy(){destroyed++;}}
    engine.scripts.register(id,Probe);
    for(const mutate of [p=>p.nodes[1].components[0].data.mesh='missing',p=>p.nodes[1].components.push({type:'light',data:{enabled:true,type:'invalid-light'}}),p=>p.nodes[0].components[1].data.bindings=[]]){
        const invalid=structuredClone(prefab);mutate(invalid);const revision=world.revision;
        assert.throws(()=>engine.scenes.instantiatePrefab(invalid));assert.equal(world.actants.size,before);assert.equal(world.revision,revision);
    }
    const outside=world.createActant('Outside');assert.throws(()=>engine.scenes.instantiatePrefab(prefab,{parent:outside}),/managed scene/);outside.destroy();
    const viewPrefab=structuredClone(prefab);viewPrefab.nodes[1].components.push({type:'light',data:{enabled:true,type:'point'}},{type:'audioSource',data:{enabled:true,clip:'asset-audio'}},{type:'camera',data:{enabled:true}},{type:'cameraController',data:{enabled:true,mode:'lookAt',target:0}});
    const a=engine.scenes.instantiatePrefab(prefab),b=engine.scenes.instantiatePrefab(viewPrefab,{parent:root});
    const child=[...b.children][0];assert.equal(child.getComponent('light').type,'point');assert.equal(child.getComponent('audioSource').clip,'asset-audio');assert.ok(child.getComponent('camera'));assert.equal(child.getComponent('cameraController').target,b.guid);
    const issued=new Set([a.guid,b.guid,...[...a.children,...b.children].map(c=>c.guid)]);assert.equal(issued.size,4);
    assert.equal(a.parent,root);assert.equal(a.getComponent('render').mesh,mesh);assert.equal([...b.children][0].getComponent('render').material,material);
    engine.scripts.step(1/60);assert.equal(initialized,2);a.destroy();engine.scripts.step(1/60);assert.equal(destroyed,1);
    const c=engine.scenes.instantiatePrefab(prefab);assert.ok(!issued.has(c.guid)&&![...c.children].some(a=>issued.has(a.guid)));assert.equal(JSON.stringify(prefab),original);
    engine.scenes.clear();assert.equal(world.actants.size,1);assert.equal(engine.scripts.records.size,0);assert.equal(destroyed,2);
});

test('runtime prefab budget ignores detached templates but rejects overflow of the managed subtree',async()=>{
    const {makeRuntimePrefab}=await import('../editor/public/audits/worker-scene-fixture.js'),{sceneLimits}=await import('../src/core/scene.js');
    const {world,engine,doc}=fixture(),mesh={},material={},assets=new Map([['box',mesh],['mat',material]]);
    engine.renderer.meshes.add(mesh);engine.renderer.materials.add(material);
    const root=engine.scenes.load(doc,{assets}),prefab=makeRuntimePrefab();prefab.nodes[0].components.pop();
    const detached=Array.from({length:sceneLimits.maxActants-4},()=>world.createActant('Template',false));
    const a=engine.scenes.instantiatePrefab(prefab);assert.equal(a.parent,root);a.destroy();
    for(const e of detached)root.addChild(e);
    const before=world.actants.size,revision=world.revision;
    assert.throws(()=>engine.scenes.instantiatePrefab(prefab),/hierarchy limit|invalid node count/);assert.equal(world.actants.size,before);assert.equal(world.revision,revision);
    engine.scenes.clear();assert.equal(world.actants.size,1);
});
