import test from 'node:test';
import assert from 'node:assert/strict';
import {performanceFixtures,performanceSource,soakDurations,assessSoak} from '../lab/performance-audit.js';
import {validateGameManifest} from '../src/assets/project-game.js';
import {validateWorkerGameScene,sceneLimits} from '../src/core/scene.js';
import {World} from '../src/core/world.js';
import {materialSnapshot} from '../src/assets/material-document.js';
import {assetIdValid} from '../src/assets/asset-input.js';

test('performance recipes are deterministic valid authoritative scene documents within production limits',async()=>{
 for(const spec of performanceFixtures){
  const source=await performanceSource(spec),doc=await source.readScene();
  assert.deepEqual(doc,await (await performanceSource(spec)).readScene());
  validateGameManifest(source.manifest);
  assert.ok(Object.keys(doc.entities).length<=sceneLimits.maxActants);
  assert.ok(JSON.stringify(doc).length<8*1024*1024);
  const renderCount=Object.values(doc.entities).filter(n=>n.components.render).length;
  assert.equal(renderCount,spec.boxes+Number(!!spec.occlusion)+Number(!!spec.hybrid)+Number(!!spec.physics));
  const box={},sphere={},matte={},assets=new Map([['box',box],['sphere',sphere],['matte',matte]]),materials=new Set([matte]);
  for(const id of Object.keys(source.manifest.assets)){
   assert.ok(assetIdValid(id));const file=await source.readAsset(id);assert.equal(file.path,source.manifest.assets[id]);
   materialSnapshot(JSON.parse(new TextDecoder().decode(file.bytes)));const material={};assets.set(id,material);materials.add(material);
  }
  const world=new World(),engine={world,root:world.root,renderer:{meshes:new Set([box,sphere]),materials}};
  validateWorkerGameScene(engine,doc,assets);
 }
});


test('development and certification keep every fixture and use the intended soak durations',()=>{
 const names=performanceFixtures.filter(x=>x.soak).map(x=>x.name);
 assert.deepEqual(names,['shared1000','physics1000']);
 assert.deepEqual(soakDurations.development,{shared1000:15000,physics1000:15000});
 assert.deepEqual(soakDurations.certification,{shared1000:300000,physics1000:60000});
 assert.deepEqual(Object.keys(soakDurations.development),names);
 assert.deepEqual(Object.keys(soakDurations.certification),names);
});

test('soak requires functional progress, unchanged simulation time and sampled GPU budget',()=>{
 const input={submitted:10,elapsed:15000,durationMs:15000,deviceLoss:false,initial:{droppedSimulationTime:0},pipeline:{droppedSimulationTime:0},rows:[{droppedSimulationTime:0,gpuTrackedBytes:100,trackedTarget:100}]};
 assert.deepEqual(assessSoak(input),{functionalPassed:true,continuityMet:true,budgetMet:true,passed:true});
 for(const patch of [{submitted:0},{elapsed:14999},{deviceLoss:true},{rows:[]},{pipeline:{droppedSimulationTime:1}},{rows:[{...input.rows[0],droppedSimulationTime:1}]},{rows:[{...input.rows[0],gpuTrackedBytes:101}]}])assert.equal(assessSoak({...input,...patch}).passed,false);
 assert.equal(assessSoak({...input,submitted:1}).passed,true); // FPS is a separate goal, not a functional gate.
});
