import test from 'node:test';
import assert from 'node:assert/strict';
import {sameBoxCones} from '../src/streaming/visibility-priority.js';
import {sameSettingsValue} from '../src/core/scene-manager.js';
import {xactoraengine} from '../src/engine.js';
import {sceneSettings} from '../src/core/scene-settings.js';

test('streaming cones compare every numeric field without serialization',()=>{
 const a=[{eye:[1,2,3],axis:1,sign:-1,distance:5,sides:[[1,0,0],[0,1,0]],pixelScale:300}];
 const b=structuredClone(a);
 assert.equal(sameBoxCones(a,b),true);
 for(const change of [c=>c.eye[0]++,c=>c.axis++,c=>c.sign++,c=>c.distance++,c=>c.sides[1][1]++,c=>c.pixelScale++]){
  const other=structuredClone(a);change(other[0]);assert.equal(sameBoxCones(a,other),false);
 }
 assert.equal(sameBoxCones(a,[]),false);
});

test('settings structural comparison handles reordered keys, nested arrays and changes',()=>{
 assert.equal(sameSettingsValue({a:[1,{b:2}],z:true},{z:true,a:[1,{b:2}]}),true);
 assert.equal(sameSettingsValue({a:[1,2]},{a:[1,3]}),false);
 assert.equal(sameSettingsValue({a:1},{a:1,b:undefined}),false);
 assert.equal(sameSettingsValue(null,{}),false);
});

test('quality changes preserve authored scene LOD off/manual and refresh inherited global',()=>{
 const calls=[];
 const plan={profile:'balanced',lodProfile:'balanced',memoryHint:2,targetFPS:30,textureBudget:100};
 const renderer={
  resourcePolicy:{plan,configure(profile){this.plan={...plan,profile,lodProfile:profile==='realistic'?'quality':'performance'};return this.plan;},report(){return this.plan;}},
  lod:{enabled:true,configure(value){calls.push(value);Object.assign(this,value);}},
  textureManager:{setBudget(){}},environment:{refreshLightingQuality(){}},impostors:{},shadows:{configureQuality(){}},
  occlusion:{configure(){}},worldChunkSize:64
 };
 const engine={renderer,quality:{configure(){}},simulationConfig:{runtimePolicy:'continuity'},presentationFPS:60,worldSettings:{}};
 for(const [mode,profile] of [['off','global'],['auto','manual'],['auto','global']]){
  const settings=sceneSettings({rendering:{geometryLOD:{mode,profile,errorPixels:4,impostorPixels:36}}});
  renderer.sceneGeometryLOD={...settings.rendering.geometryLOD};
  calls.length=0;
  xactoraengine.prototype.setQuality.call(engine,'realistic');
  assert.equal(calls.length,1);
  assert.equal(renderer.lod.enabled,mode!=='off');
  assert.equal(renderer.lod.mode,profile==='manual'?'manual-pixels':'auto');
  assert.equal(renderer.lod.errorPixels,4);
  if(profile==='global')assert.equal(renderer.lod.profile,'quality');
 }
});
