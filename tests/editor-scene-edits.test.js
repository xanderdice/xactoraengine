import test from 'node:test';
import assert from 'node:assert/strict';
import {newDocument,viewportDocument,cursorPosition,cursorSpawnPosition,viewportCursorId,groupSiblings,nodeDocument,insertNode} from '../editor/public/authoring.js';
import {planSceneEdit,hierarchyChanged} from '../editor/public/scene-edits.js';
import {backgroundModeChange} from "../editor/public/scenes.js";
import {sceneSettings} from "../src/core/scene-settings.js";
import {xactoraengine} from '../src/engine.js';
import {compose} from '../src/core/math.js';
const edit=(doc,fn)=>{const next=structuredClone(doc);fn(next);return next;};
test('no-op, ordinary transforms and undo/redo do not request scene reload',()=>{
 const doc=newDocument(),id=doc.entities[doc.root].children[0];assert.equal(planSceneEdit(doc,structuredClone(doc)).kind,'none');
 const next=edit(doc,d=>{d.entities[id].position=[2,3,4];});assert.deepEqual(planSceneEdit(doc,next),{kind:'transforms',entries:[{guid:id,patch:{position:[2,3,4]}}]});
 assert.deepEqual(planSceneEdit(next,doc).entries,[{guid:id,patch:{position:doc.entities[id].position}}]);
 const root=edit(doc,d=>{d.entities[d.root].position=[1,0,0];});assert.equal(planSceneEdit(doc,root).kind,'transforms');
});
test('graphics only edits use existing Main settings path, physics, new assets and components reload',()=>{
 const doc=newDocument(),id=doc.entities[doc.root].children[0];
 const next=edit(doc,d=>{d.settings.rendering.exposure=2;});const plan=planSceneEdit(doc,next);assert.equal(plan.kind,'graphics');assert.equal(plan.after.rendering.exposure,2);
 assert.equal(planSceneEdit(next,doc).kind,'graphics');
 assert.equal(planSceneEdit(doc,edit(doc,d=>{d.settings.physics.gravity=[0,-8,0];})).kind,'reload');
 assert.equal(planSceneEdit(doc,edit(doc,d=>{d.settings.environment.background.asset='asset-00000000-0000-4000-8000-000000000001';})).kind,'reload');
 assert.equal(planSceneEdit(doc,edit(doc,d=>{d.entities[id].components.render.castShadows=false;})).kind,'reload');
 assert.throws(()=>planSceneEdit(doc,edit(doc,d=>{d.settings.rendering.exposure=-1;})),/Invalid scene setting/);
});
test('graphics edit reuses scene codec, requires disabled simulation and rolls back on apply failure',()=>{
 const doc=newDocument(),next=edit(doc,d=>{d.settings.rendering.exposure=2;}),plan=planSceneEdit(doc,next),applied=[];
 const fields=['ao','bloom','streak','flare','vignette','autoExposure','grading','lut','aa','sharpen'];const post=Object.fromEntries(fields.map(k=>[k,{}]));
 const environment={proceduralSource:()=>{},setSources(){},configureLightingQuality(){},ambient:{},weather:{configureQuality(){},disable(){}},wind:{configure(){}}};environment.source=environment.proceduralSource;
 const renderer={environment,postprocessing:post,shadows:{configureQuality(){}},set exposure(value){applied.push(value);if(value===2&&this.fail)throw Error('gpu settings');}};
 const session={systems:{scripts:false,physics:false},settingsAssets:new Map()},game={engine:{renderer,_workerScene:session,applySceneGraphics:xactoraengine.prototype.applySceneGraphics}};
 game.engine.applySceneGraphics(plan.before,plan.after);assert.deepEqual(applied,[2]);assert.equal(game.engine._workerScene,session);renderer.fail=true;assert.throws(()=>game.engine.applySceneGraphics(plan.before,plan.after),/gpu settings/);assert.deepEqual(applied,[2,2,1]);
 session.systems.scripts=true;assert.throws(()=>game.engine.applySceneGraphics(plan.before,plan.after),/autoría/);
});
test('cursor is a normal helper only in the viewport recipe, incremental move and inverse parent placement',()=>{
 const doc=newDocument(),id=viewportCursorId('view'),next=edit(doc,d=>{(d.metadata??={}).editorCursor=[3,4,5];});const recipe=viewportDocument(next,{position:[0,2,-5],rotation:[0,0,0]},'view');
 assert.deepEqual(recipe.entities[id].position,[3,4,5]);assert.equal(recipe.entities[id].parent,doc.root);assert.ok(recipe.entities[doc.root].children.includes(id));assert.equal(next.entities[id],undefined);assert.deepEqual(cursorPosition(doc),[0,0,0]);
 assert.deepEqual(planSceneEdit(doc,next,id),{kind:'transforms',entries:[{guid:id,patch:{position:[3,4,5]}}]});assert.deepEqual(planSceneEdit(next,doc,id).entries[0].patch.position,[0,0,0]);
 const parent=insertNode(next,nodeDocument('Group',next.root,{}, {position:[1,2,3],scale:[2,2,2]}));
 assert.deepEqual(cursorSpawnPosition(next,next.root),[3,4,5]);assert.deepEqual(cursorSpawnPosition(next,parent),[1,1,1]);
 const child=insertNode(next,nodeDocument('Nested',parent,{}, {position:[1,0,0]}));assert.deepEqual(cursorSpawnPosition(next,child),[0,1,1]);
 next.entities[next.root].position=[100,200,300];assert.deepEqual(cursorSpawnPosition(next,child),[0,1,1]);
 next.entities[child].matrix=Array.from(compose([1,0,0],[0,0,0],[1,2,1]));assert.deepEqual(cursorSpawnPosition(next,child),[0,.5,1]);
 next.entities[parent].scale=[0,2,2];assert.throws(()=>cursorSpawnPosition(next,child),/singular/);assert.throws(()=>cursorSpawnPosition(next,'missing'),/Padre/);
});

test('group selected siblings at the first position without moving their transforms',()=>{
 const doc=newDocument(),[a,b,c]=doc.entities[doc.root].children,before=structuredClone(doc);const group=groupSiblings(doc,[c,a]);assert.deepEqual(doc.entities[doc.root].children,[group,b]);assert.deepEqual(doc.entities[group].children,[a,c]);assert.deepEqual(doc.entities[group].position,[0,0,0]);for(const id of [a,c]){assert.equal(doc.entities[id].parent,group);assert.deepEqual(doc.entities[id].position,before.entities[id].position);}assert.throws(()=>groupSiblings(doc,[a,b]),/hermanos/);
});

test('graphics, camera metadata and ordinary pose changes do not invalidate hierarchy rows',()=>{
 const doc=newDocument(),id=doc.entities[doc.root].children[0];
 assert.equal(hierarchyChanged(doc,edit(doc,d=>{d.settings.rendering.exposure=2;(d.metadata??={}).editorViewport={position:[2,3,4],rotation:[0,1,0]};d.entities[id].position=[1,2,3];})),false);
 for(const change of [d=>{d.entities[id].name='New';},d=>{d.entities[id].enabled=false;},d=>{d.entities[id].tags=['Tag'];},d=>{d.entities[id].components.script={enabled:true,asset:'asset-00000000-0000-4000-8000-000000000001'};}])assert.equal(hierarchyChanged(doc,edit(doc,change)),true);
});
test('environment mode changes atomically clear incompatible references and defer missing selections',()=>{
 const asset='asset-00000000-0000-4000-8000-000000000001',doc=newDocument(),b=doc.settings.environment.background;
 const hdr={...b,type:'hdr',asset},video={...b,type:'video',asset};
 const validated=patch=>sceneSettings({environment:{background:patch}}).environment.background;
 assert.equal(validated(backgroundModeChange(hdr,'procedural','sky.hdr')).asset,'');
 assert.equal(validated(backgroundModeChange(video,'procedural','sky.mp4')).asset,'');
 assert.equal(validated(backgroundModeChange(hdr,'solid','sky.hdr')).asset,asset);
 assert.equal(backgroundModeChange(hdr,'video','sky.hdr'),null);
 assert.equal(backgroundModeChange(video,'hdr','sky.mp4'),null);
 assert.equal(backgroundModeChange(b,'hdr'),null);
 assert.equal(validated(backgroundModeChange({...b,asset},'hdr','sky.env.json')).type,'hdr');
 assert.equal(validated(backgroundModeChange({...b,asset},'video','sky.webm')).type,'video');
 assert.equal(hdr.asset,asset);
});

test('scene AA persists without changing project scale; old scene scales are accepted but not applied',()=>{
 const doc=newDocument(),next=edit(doc,d=>{d.settings.rendering.aa={enabled:true,mode:'temporal'};});
 const plan=planSceneEdit(doc,JSON.parse(JSON.stringify(next)));assert.equal(plan.kind,'graphics');assert.equal(plan.after.rendering.resolutionScale,undefined);
 const post=Object.fromEntries(['ao','bloom','streak','flare','vignette','autoExposure','grading','lut','aa','sharpen'].map(k=>[k,{}]));
 const environment={proceduralSource:()=>{},setSources(){},configureLightingQuality(){},ambient:{},weather:{configureQuality(){},disable(){}},wind:{configure(){}}};environment.source=environment.proceduralSource;
 const renderer={environment,postprocessing:post,shadows:{configureQuality(){}},resolutionScale:.85};
 const session={systems:{scripts:false,physics:false},settingsAssets:new Map()},game={engine:{renderer,_workerScene:session,applySceneGraphics:xactoraengine.prototype.applySceneGraphics}};
 game.engine.applySceneGraphics(plan.before,plan.after);assert.equal(renderer.sceneResolutionScale,undefined);assert.equal(renderer.resolutionScale,.85);assert.equal(post.aa.mode,'temporal');assert.equal(post.aa.enabled,true);
 game.engine.applySceneGraphics(next.settings,doc.settings);assert.equal(renderer.sceneResolutionScale,undefined);assert.equal(post.aa.enabled,false);assert.equal(renderer.resolutionScale,.85);assert.equal(game.engine._workerScene,session);
 assert.equal(sceneSettings({rendering:{resolutionScale:.5}}).rendering.resolutionScale,undefined);
 assert.throws(()=>sceneSettings({rendering:{resolutionScale:.1}}),/Invalid scene setting/);
});

test('adding or removing FX invalidates hierarchy rows; toggling enabled or editing the preset does not',()=>{
 const doc=newDocument(),id=doc.entities[doc.root].children[0];
 for(const type of ['particleSystem','volumeEffect']){
  const added=edit(doc,d=>{d.entities[id].components[type]={enabled:true,preset:'fire'};});
  assert.equal(hierarchyChanged(doc,added),true);assert.equal(hierarchyChanged(added,doc),true);
  assert.equal(hierarchyChanged(added,edit(added,d=>{d.entities[id].components[type].enabled=false;d.entities[id].components[type].preset='smoke';})),false);
 }
});
