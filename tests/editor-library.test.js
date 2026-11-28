import test from 'node:test';
import assert from 'node:assert/strict';
import { World, Entity, Actant } from '../src/core/world.js';
import { SceneSession } from '../editor/session.js';
import { sceneCount } from '../editor/scenes.js';
import { describeAsset,formatBytes } from '../editor/assets.js';
import { dropPlacement } from '../editor/hierarchy.js';
import { normalizePreferences } from '../editor/preferences.js';
function fixture(){
    const world=new World(),renderer={meshes:new Set(),materials:new Set()},engine={world,root:world.root,renderer,createEntity:n=>world.createEntity(n)};
    const session=new SceneSession(engine,new Map());return {world,session};
}
test('scene count includes every authored descendant',()=>{
    const {session}=fixture();const a=session.add(session.root,'A');session.add(a,'B');assert.equal(sceneCount(session.document()),3);
});
test('asset description reports owned buffer sizes without counting shared textures or inventing disk size',()=>{
    const mesh={solidBox:true,vertex:{size:128},index:{size:24},vertexCount:4,indexCount:6,radius:1},material={buffer:{size:80},data:[1,1,1,1,.5,.6],alphaMode:'opaque'},r={meshes:new Set([mesh]),materials:new Set([material])};
    assert.equal(describeAsset('box',mesh,r).bytes,152);assert.equal(describeAsset('matte',material,r).bytes,80);assert.equal(describeAsset('box',mesh,r).properties.Triángulos,2);assert.equal(formatBytes(1024),'1.0 KiB');
});
test('hierarchy hit zones insert before, after or inside without self insertion',()=>{
    const {session}=fixture(),root=session.root,a=session.add(root,'A'),b=session.add(root,'B'),c=session.add(root,'C');
    assert.deepEqual(dropPlacement(b,a,.1,root),{parent:root,before:b,mode:'before'});
    assert.deepEqual(dropPlacement(b,c,.9,root),{parent:root,before:null,mode:'after'});
    assert.deepEqual(dropPlacement(b,a,.5,root),{parent:b,before:null,mode:'child'});assert.equal(dropPlacement(a,a,.5,root),null);
});
test('font scale accepts supported values only and ignores retired viewport hints',()=>{assert.equal(Object.hasOwn(normalizePreferences({hints:true}),'hints'),false);assert.equal(normalizePreferences({fontScale:'1.3'}).fontScale,'1.3');assert.equal(normalizePreferences({fontScale:'99'}).fontScale,'1');});

test('Actant is the existing ECS type and creation preserves legacy API and scene codec',()=>{
    const {world,session}=fixture();const a=world.createActant(),b=world.createEntity();
    assert.equal(Actant,Entity);assert.equal(world.actants,world.entities);assert.ok(a instanceof Actant&&b instanceof Actant);assert.equal(a.name,'Actant');assert.equal(b.name,'Entity');
    session.root.addChild(a);a.addChild(b);const doc=session.document();assert.ok(doc.entities);assert.ok(!Object.hasOwn(doc,'actants'));
    session.replace(doc);const child=[...session.root.children][0];assert.equal(child.name,'Actant');assert.equal([...child.children][0].name,'Entity');
});
test('built-in folder names are invariant models and materials',()=>{
    const mesh={},material={},r={meshes:new Set([mesh]),materials:new Set([material])};
    assert.equal(describeAsset('mesh',mesh,r).kind,'models');assert.equal(describeAsset('material',material,r).kind,'materials');
});

test('scene cursor stays in authoring metadata and does not inflate scene counts',()=>{
    const {session:old}=fixture();old.root.destroy();const session=new SceneSession(old.engine,old.assets,{cursor:true});
    session.cursor.transform.setPosition(2,3,4);session.add(session.root,'One');const doc=session.document();assert.equal(sceneCount(doc),2);session.replace(doc);assert.deepEqual([...session.cursor.transform.position],[2,3,4]);
});
