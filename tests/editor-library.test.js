import test from 'node:test';
import assert from 'node:assert/strict';
import { World, Actant } from '../src/core/world.js';
import { SceneSession } from '../editor/session.js';
import { sceneCount, snapshotJSON, referencedAssets } from '../editor/scenes.js';
import { SCENE_LIMIT } from '../editor/projects.js';
import { describeAsset,formatBytes } from '../editor/assets.js';
import { dropPlacement } from '../editor/hierarchy.js';
import { normalizePreferences } from '../editor/preferences.js';
function fixture(){
    const world=new World(),renderer={meshes:new Set(),materials:new Set()},engine={world,root:world.root,renderer,createActant:n=>world.createActant(n)};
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
    assert.deepEqual(dropPlacement(b,[a,c],.9,root),{parent:root,before:null,mode:'after'});
    const child=session.add(a,'Child');assert.equal(dropPlacement(child,[a,c],.5,root),null);assert.equal(dropPlacement(a,[a,c],.1,root),null);
});
test('font scale accepts supported values only and ignores retired viewport hints',()=>{assert.equal(Object.hasOwn(normalizePreferences({hints:true}),'hints'),false);assert.equal(normalizePreferences({fontScale:'1.3'}).fontScale,'1.3');assert.equal(normalizePreferences({fontScale:'99'}).fontScale,'1');});

test('Actant is the canonical ECS type and the version-2 scene codec stays compatible',()=>{
    const {world,session}=fixture();const a=world.createActant(),b=world.createActant();
    assert.equal(world.createEntity,undefined);assert.equal(world.entities,undefined);assert.ok(a instanceof Actant&&b instanceof Actant);assert.equal(a.name,'Actant');assert.equal(b.name,'Actant');
    session.root.addChild(a);a.addChild(b);const doc=session.document();assert.ok(doc.entities);assert.ok(!Object.hasOwn(doc,'actants'));
    session.replace(doc);const child=[...session.root.children][0];assert.equal(child.name,'Actant');assert.equal([...child.children][0].name,'Actant');
});
test('built-in folder names are invariant models and materials',()=>{
    const mesh={},material={},r={meshes:new Set([mesh]),materials:new Set([material])};
    assert.equal(describeAsset('mesh',mesh,r).kind,'models');assert.equal(describeAsset('material',material,r).kind,'materials');
});

test('scene cursor stays in authoring metadata and does not inflate scene counts',()=>{
    const {session:old}=fixture();old.root.destroy();const session=new SceneSession(old.engine,old.assets,{cursor:true});
    session.cursor.transform.setPosition(2,3,4);session.add(session.root,'One');const doc=session.document();assert.equal(sceneCount(doc),2);session.replace(doc);assert.deepEqual([...session.cursor.transform.position],[2,3,4]);
});

test('scene snapshot UTF-8 fast path preserves exact byte limit, including multibyte and surrogate pairs',()=>{
    const threshold=Math.floor(SCENE_LIMIT/3);
    for(const text of ['plain','ñ😀漢\ud800','漢'.repeat(threshold-11),'x'.repeat(SCENE_LIMIT-11),'漢'.repeat(Math.floor((SCENE_LIMIT-11)/3)),'😀'.repeat(Math.floor((SCENE_LIMIT-11)/4))]){
        const doc={text},json=JSON.stringify(doc);assert.equal(snapshotJSON(doc),json);assert.ok(new Blob([json]).size<=SCENE_LIMIT);
    }
    for(const text of ['x'.repeat(SCENE_LIMIT-10),'漢'.repeat(Math.floor((SCENE_LIMIT-11)/3)+1),'😀'.repeat(Math.floor((SCENE_LIMIT-11)/4)+1)]){
        const doc={text};assert.ok(new Blob([JSON.stringify(doc)]).size>SCENE_LIMIT);assert.throws(()=>snapshotJSON(doc),/8 MiB/);
    }
});


test('history asset references preserve model-first discovery order and filter options in v1 and v2',()=>{
    const nodes=[
        {components:{render:{mesh:'asset-mesh:mesh:1',material:'asset-mat'},audioSource:{clip:'asset-audio'},script:{asset:'asset-script'}}},
        {model:{asset:'asset-model'},components:{render:{mesh:'asset-model:mesh:0',material:'matte'},audioSource:{clip:'asset-audio'}}},
        {components:{render:{mesh:'box',material:'asset-mat'},script:{asset:'asset-script-2'}}},
        {},
    ];
    const flat={version:2,entities:Object.fromEntries(nodes.map((node,i)=>[i,node]))};
    const legacy={version:1,nodes:nodes.map(node=>({...node,components:Object.entries(node.components??{}).map(([type,data])=>({type,data}))}))};
    for(const document of [flat,legacy]){
        assert.deepEqual([...referencedAssets(document)],['asset-model','asset-mesh','asset-mat','asset-audio','asset-script','asset-script-2']);
        assert.deepEqual([...referencedAssets(document,{includeAudio:false,includeScripts:false})],['asset-model','asset-mesh','asset-mat']);
        assert.deepEqual([...referencedAssets(document,{includeAudio:false})],['asset-model','asset-mesh','asset-mat','asset-script','asset-script-2']);
        assert.deepEqual([...referencedAssets(document,{includeScripts:false})],['asset-model','asset-mesh','asset-mat','asset-audio']);
    }
});

test('gizmo snap preferences preserve legacy defaults and validate independent increments',()=>{
    const a=normalizePreferences({snapPosition:.25,snapRotation:22.5,snapScale:.2});assert.deepEqual([a.snapPosition,a.snapRotation,a.snapScale],[.25,22.5,.2]);
    const b=normalizePreferences({snapPosition:0,snapRotation:Infinity,snapScale:-1});assert.deepEqual([b.snapPosition,b.snapRotation,b.snapScale],[1,15,.1]);
});
