import test from 'node:test';
import assert from 'node:assert/strict';
import {volumeEffectSettings,volumePresetNames} from '../src/renderer/volume-settings.js';
import {migrateEffectComponents,validateSceneComponent,createWorkerScenePresentation} from '../src/core/scene.js';
import {componentDefaults,availableComponents,componentFields} from '../editor/public/inspector.js';
import {effectsPreviewDocument} from '../editor/public/effects-editor.js';
import {planSceneEdit} from '../editor/public/scene-edits.js';
import {World} from '../src/core/world.js';
import {openTestWorker} from './fixtures/simulation-worker-node.js';

test('legacy VFX migrates without overwriting either component, in V1 and V2',()=>{
 const data={enabled:false,preset:'smoke',count:12,size:.2};
 const scene=effectsPreviewDocument('vfx',data),before=JSON.stringify(scene),next=migrateEffectComponents(scene);
 assert.equal(JSON.stringify(scene),before);assert.deepEqual(next.entities['effects-subject'].components,{particleSystem:data});assert.equal(migrateEffectComponents(next),next);
 const prefab={version:1,nodes:[{components:[{type:'vfx',data}]}]};assert.deepEqual(migrateEffectComponents(prefab).nodes[0].components,[{type:'particleSystem',data}]);
 scene.entities['effects-subject'].components.particleSystem=data;assert.throws(()=>migrateEffectComponents(scene),/conflicting/);
});
test('both component choices are available and all volume presets have validated independent defaults',()=>{
 const available=availableComponents([{components:{}}]);assert.ok(available.includes('particleSystem')&&available.includes('volumeEffect'));assert.ok(!available.includes('vfx'));
 for(const preset of volumePresetNames){const value={enabled:true,preset};assert.deepEqual(validateSceneComponent('volumeEffect',value),value);const settings=volumeEffectSettings(value);assert.ok(settings.size.every(x=>x>0));settings.size[0]=99;assert.notEqual(volumeEffectSettings(value).size[0],99);}
 for(const data of [{preset:'bad'},{size:[0,1,1]},{density:-1},{speed:Infinity},{seed:.5},{qualityPreset:'bad'},{color:[1,1,1,2]},{count:2}])assert.throws(()=>validateSceneComponent('volumeEffect',{enabled:true,...data}));
 const defaults=componentDefaults('volumeEffect');assert.equal(componentFields('volumeEffect',[defaults]).find(x=>x.key==='size').kind,3);
});
test('actual paused authoring Worker edits both effects atomically and keeps phase, projection identity and component ownership',async()=>{
 const doc=effectsPreviewDocument('volumeEffect',{enabled:true,preset:'fire'}),id='effects-subject';doc.entities[id].components.vfx={enabled:true,preset:'embers',count:9};
 const world=new World(),renderer={world,meshes:new Set(),materials:new Set()},projection=createWorkerScenePresentation(renderer,doc,{remoteInput:true}),client=openTestWorker().client;
 try{
  const ready=await client.request('init',{scene:projection.simulationDocument,startPaused:true,options:{...projection.simulationOptions,systems:{scripts:false,physics:false,animation:false,audio:false}}});
  const target=ready.targets.find(t=>t.guid===id);assert.equal(target.volumeEffect.preset,'fire');assert.equal(target.particleSystem.count,9);assert.equal(target.vfx,undefined);
  projection.bindTargets(ready.targets);let snap=await client.snapshot();projection.reconcileTopology(snap);projection.apply(snap);
  const actor=world.guids.get(id),component=actor.getComponent('volumeEffect'),before=snap.timing.fixedFrame;
  const next=migrateEffectComponents(doc),edited=structuredClone(next);edited.entities[id].components.volumeEffect={enabled:true,preset:'smoke',density:3};delete edited.entities[id].components.particleSystem;
  const plan=planSceneEdit(next,edited);assert.equal(plan.kind,'transforms');assert.deepEqual(plan.entries[0].patch.effects,{particleSystem:null,volumeEffect:{enabled:true,preset:'smoke',density:3}});
  await assert.rejects(client.editActants([{guid:id,patch:{effects:{volumeEffect:{enabled:true,preset:'fire',density:-1}}}}]),/Invalid volume effect/);
  await client.editActants(plan.entries);snap=await client.snapshot();projection.reconcileTopology(snap);projection.apply(snap);assert.equal(snap.timing.fixedFrame,before);assert.equal(actor.getComponent('volumeEffect'),component);assert.equal(component.preset,'smoke');assert.equal(component.density,3);assert.equal(actor.getComponent('particleSystem'),undefined);
  await client.editActants([{guid:id,patch:{effects:{volumeEffect:null,particleSystem:{enabled:true,preset:'sparks'}}}}]);snap=await client.snapshot();projection.reconcileTopology(snap);projection.apply(snap);assert.equal(actor.getComponent('volumeEffect'),undefined);assert.equal(actor.getComponent('particleSystem').preset,'sparks');
  await client.close();
 }finally{client.dispose();projection.dispose();}
 assert.equal(world.actants.size,1);
});
