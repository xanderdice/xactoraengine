import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveGeometryLODProfile} from '../src/renderer/lod-quality.js';
import {LOD_PROFILES,estimateThresholds,resolveThresholds} from '../src/renderer/lod-policy.js';
import {sceneSettings} from '../src/core/scene-settings.js';

test('global LOD inherits project quality; explicit legacy overrides survive',()=>{
 const global=sceneSettings().rendering.geometryLOD;
 for(const [quality,expected] of [['performance','performance'],['balanced','balanced'],['realistic','quality'],['manual','balanced']])
  assert.equal(resolveGeometryLODProfile(global,{profile:quality}),expected);
 assert.equal(resolveGeometryLODProfile({profile:'performance'},{profile:'realistic'}),'performance');
 assert.equal(resolveGeometryLODProfile({profile:'realistic'},{profile:'performance'}),'quality');
 assert.equal(resolveGeometryLODProfile({profile:'global'},{profile:'auto',memoryHint:2}),'performance');
 assert.equal(resolveGeometryLODProfile({profile:'global'},{profile:'auto',memoryHint:8}),'balanced');
});
test('screen-space profiles and manual pixel error have distinct thresholds',()=>{
 const levels=[{lodErrorRatio:.05},{lodErrorRatio:.1}];
 const fast=estimateThresholds({},levels,'performance');
 const high=estimateThresholds({},levels,'quality');
 assert.ok(fast[0]>high[0]);
 assert.ok(LOD_PROFILES.performance.impostorPixels>LOD_PROFILES.quality.impostorPixels);
 const spec={meshes:[{},...levels],automatic:true,impostor:true};
 const manual=resolveThresholds(spec,{mode:'manual-pixels',profile:'balanced',manualErrorPixels:6,manualImpostor:40});
 assert.ok(manual[0]>resolveThresholds(spec,{profile:'balanced'})[0]);
 assert.ok(manual.at(-1)>0);
 assert.throws(()=>sceneSettings({rendering:{geometryLOD:{errorPixels:20}}}),/Invalid scene setting/);
});

test('adaptive auto quality follows hardware headroom without overriding manual scene LOD',async()=>{
 const {qualityPlan}=await import('../src/renderer/adaptive-quality.js');
 const renderer={resolutionScale:1,resourcePolicy:{plan:{profile:'auto',tier:'large'}},
  lod:{enabled:true,mode:'auto'},shadows:{enabled:false,resolution:1024},postprocessing:{enabled:false}};
 assert.equal(qualityPlan(renderer,0).lodProfile,'quality');
 assert.equal(qualityPlan(renderer,1).lodProfile,'balanced');
 assert.equal(qualityPlan(renderer,4).lodProfile,'performance');
 renderer.lod.mode='manual-pixels';
 assert.equal(qualityPlan(renderer,4).lodProfile,null);
});
