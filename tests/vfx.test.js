import test from 'node:test';
import assert from 'node:assert/strict';
import {vfxSettings,vfxPresetNames} from '../src/renderer/particle-settings.js';
import {validateSceneComponent,createWorkerScenePresentation} from '../src/core/scene.js';
import {componentDefaults,componentFields,patchComponents} from '../editor/public/inspector.js';
import {World} from '../src/core/world.js';
import {makeWorkerScene} from '../editor/public/audits/worker-scene-fixture.js';
import {openTestWorker} from './fixtures/simulation-worker-node.js';

test('VFX preset catalogue is validated, inherited and isolated from modifications',()=>{
 assert.equal(vfxPresetNames.length,15);
 for(const preset of vfxPresetNames){const authored={enabled:true,preset};assert.deepEqual(validateSceneComponent('particleSystem',authored),authored);const settings=vfxSettings(authored);assert.ok(settings.count>0&&settings.size>0);assert.equal(settings.preset,preset);settings.velocity[0]=999;assert.notEqual(vfxSettings(authored).velocity[0],999);}
 for(const data of [{preset:'unknown'},{count:1.5},{size:0},{lifetime:-1},{seed:-1},{windResponse:11},{color:[1,1,1,2]},{spread:[-1,0,0]},{style:'glow'}])assert.throws(()=>validateSceneComponent('particleSystem',{enabled:true,...data}));
 const d={entities:{a:{components:{particleSystem:componentDefaults('particleSystem')}},b:{components:{particleSystem:{enabled:true,preset:'smoke'}}}}};
 patchComponents(d,['a'],'particleSystem','preset','smoke');assert.equal(d.entities.a.components.particleSystem.count,undefined);assert.equal(componentFields('particleSystem',[d.entities.a.components.particleSystem]).find(x=>x.key==='count').hint,vfxSettings({preset:'smoke'}).count);
 patchComponents(d,['a','b'],'particleSystem','count',11);patchComponents(d,['a'],'particleSystem','preset','fireball');assert.equal(d.entities.a.components.particleSystem.count,11);
 patchComponents(d,['a'],'particleSystem','count',undefined);assert.equal(d.entities.a.components.particleSystem.count,undefined);assert.equal(componentFields('particleSystem',[d.entities.a.components.particleSystem]).find(x=>x.key==='count').values[0],40);
});

test('actual Worker publishes authored VFX, dynamic creation, edits and removal through the existing layout',async()=>{
 const scene=makeWorkerScene();scene.entities['worker-npc'].components.particleSystem={enabled:true,preset:'fireball',count:17};
 scene.entities['worker-npc'].components.script.bindings[0].attributes.change='particleSystem';
 const world=new World(),renderer={world,meshes:new Set(),materials:new Set()},projection=createWorkerScenePresentation(renderer,scene),client=openTestWorker().client;
 try{
  const ready=await client.request('init',{scene:projection.simulationDocument,moduleURL:new URL('./fixtures/worker-scene-lifecycle.js',import.meta.url).href,startPaused:true,options:projection.simulationOptions});
  assert.deepEqual(ready.targets.find(t=>t.guid==='worker-npc').particleSystem,{enabled:true,preset:'fireball',count:17});
  projection.bindTargets(ready.targets);let snap=await client.snapshot();projection.reconcileTopology(snap);projection.apply(snap);
  assert.equal(world.guids.get('worker-npc').getComponent('particleSystem').count,17);
  await client.step();let state=await client.exchange(undefined,{capture:false});
  assert.equal(state.topologyRevision,1);assert.ok(state.targets.some(t=>t.guid==='worker-particleSystem-test'));
  const forged=structuredClone(state);forged.targets.find(t=>t.guid==='worker-particleSystem-test').particleSystem.count=-1;
  const before=world.revision;assert.throws(()=>projection.reconcileTopology(forged),/Invalid particle settings/);assert.equal(world.revision,before);
  projection.reconcileTopology(state);assert.equal(world.guids.get('worker-particleSystem-test').getComponent('particleSystem').preset,'smoke');
  snap=await client.snapshot();projection.reconcileTopology(snap);projection.apply(snap);assert.equal(world.guids.get('worker-particleSystem-test').active,true);
  await client.step();state=await client.exchange(undefined,{capture:false});projection.reconcileTopology(state);
  assert.equal(world.guids.get('worker-npc').getComponent('particleSystem').preset,'embers');assert.equal(world.guids.get('worker-particleSystem-test').getComponent('particleSystem').enabled,false);
  await client.step();state=await client.exchange(undefined,{capture:false});projection.reconcileTopology(state);
  assert.equal(world.guids.get('worker-npc').getComponent('particleSystem'),undefined);assert.equal(world.guids.has('worker-particleSystem-test'),false);
  await client.close();
 }finally{client.dispose();projection.dispose();}
 assert.equal(world.actants.size,1);
});
