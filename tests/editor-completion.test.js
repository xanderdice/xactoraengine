import test from 'node:test';
import assert from 'node:assert/strict';
import {gameInterfaceDraft,interfaceDocument} from '../editor/public/game-interface.js';
import {previewSource,previewPose} from '../editor/public/asset-preview.js';
import {newDocument,viewportDocument,reorderSibling,branchMarked,branchPrefab,textValidationDocument,validateTextSession} from '../editor/public/authoring.js';
import {validateGameManifest} from '../src/assets/project-game.js';
import {compose} from '../src/core/math.js';
const id='asset-00000000-0000-4000-8000-000000000001';
test('HUD draft is detached, validates touch bounds and strips irrelevant widget fields',()=>{
 const info={hud:[{id:'label',type:'text',text:'Hello',anchor:'top-left',x:.1,y:.1,width:.3}]},draft=gameInterfaceDraft(info);draft.widgets[0].text='New';assert.equal(info.hud[0].text,'Hello');const doc=interfaceDocument(draft);assert.equal(doc.hud[0].text,'New');assert.equal(doc.hud[0].asset,undefined);draft.layout.jumpStart=.1;assert.throws(()=>interfaceDocument(draft),/touch layout/);
});
test('preview recipe uses one common source; only KTX2 adds temporary unlit material',async()=>{
 const source={readAsset:(id)=>({path:'T.ktx2',id})},recipe=previewSource({id:'T.ktx2',assetId:id},source);validateGameManifest(recipe.source.manifest);const doc=await recipe.source.readScene(),subject=doc.entities[recipe.subject],material=subject.components.render.material;assert.equal(subject.components.render.mesh,'box');assert.notEqual(material,id);const file=await recipe.source.readAsset(material);assert.deepEqual(JSON.parse(new TextDecoder().decode(file.bytes)).maps,{texture:id});assert.equal((await recipe.source.readAsset(id)).id,id);
 const model=previewSource({id:'Rig.glb',assetId:id,clip:2},source);assert.deepEqual((await model.source.readScene()).entities[model.subject].model,{asset:id,clip:2});assert.equal((await model.source.readAsset(id)).id,id);
});
test('preview pose uses finite world bounds and rejects missing geometry',()=>{
 const root={active:true,children:[],getComponent:()=>({mesh:{bounds:{low:[-1,-1,-1],high:[1,1,1]}}}),transform:{update:()=>compose([3,4,5],[0,0,0],[1,1,1])}};
 const pose=previewPose(root,true);assert.equal(pose.position[0],3);assert.equal(pose.position[1],4);assert.ok(pose.position[2]<5);assert.ok(pose.rotation.every(Number.isFinite));assert.throws(()=>previewPose({...root,getComponent:()=>null}),/geometría/);
});
test('viewport preferences are applied to ordinary camera recipe, not authored scene',()=>{
 const doc=newDocument(),recipe=viewportDocument(doc,{position:[0,0,0],rotation:[0,0,0]},'view',{speed:8,sensitivity:2});assert.equal(recipe.entities.view.components.cameraController.speed,8);assert.equal(recipe.entities.view.components.cameraController.sensitivity,.006);assert.equal(doc.entities.view,undefined);
});

test('editor hierarchy markers and sibling order preserve authored identity',()=>{
 const doc=newDocument(),ids=[...doc.entities[doc.root].children],marks=new Set([ids[0]]);assert.equal(branchMarked(doc,ids[0],marks),true);assert.equal(branchMarked(doc,ids[1],marks),false);assert.equal(reorderSibling(doc,ids[0],1),true);assert.deepEqual(doc.entities[doc.root].children,[ids[1],ids[0],...ids.slice(2)]);assert.equal(doc.entities[ids[0]].enabled,true);assert.ok(marks.has(ids[0]));
});

test('raster and KTX2 use the same temporary material recipe for validation',async()=>{const source={readAsset:key=>({path:'T.png',id:key})};const recipe=previewSource({id:'T.png',assetId:id},source);const doc=await recipe.source.readScene();const material=doc.entities[recipe.subject].components.render.material;assert.equal(doc.entities[recipe.subject].components.render.mesh,'box');assert.deepEqual(JSON.parse(new TextDecoder().decode((await recipe.source.readAsset(material)).bytes)).maps,{texture:id});assert.equal((await recipe.source.readAsset(id)).id,id);});

test('text candidate validates v2 and prefab structure without modifying active scene',()=>{const doc=newDocument(),original=structuredClone(doc),id=doc.entities[doc.root].children[0],prefab=branchPrefab(doc,id);assert.deepEqual(textValidationDocument('scene',JSON.stringify(doc)),doc);const candidate=textValidationDocument('prefab',JSON.stringify(prefab));assert.equal(Object.keys(candidate.entities).length,2);assert.deepEqual(doc,original);assert.throws(()=>textValidationDocument('scene','{"version":1}'),/v2/);});
test('text validation restores active scene even after load failure and reports failed restoration',async()=>{let staged,seen=[];const previous={id:'previous'},candidate={id:'candidate'},stage=x=>{staged=x;};const game={load:async()=>{seen.push(staged.id);if(staged===candidate)throw Error('bad component');}};await assert.rejects(validateTextSession(game,candidate,previous,stage),/bad component/);assert.deepEqual(seen,['candidate','previous']);seen=[];await validateTextSession({load:async()=>seen.push(staged.id)},candidate,previous,stage);assert.deepEqual(seen,['candidate','previous']);await assert.rejects(validateTextSession({load:async()=>{throw Error('failure');}},candidate,previous,stage),AggregateError);});
