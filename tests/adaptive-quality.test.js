import test from 'node:test';
import assert from 'node:assert/strict';
import { QualityPolicy, AdaptiveQuality, qualityPlan } from '../src/renderer/adaptive-quality.js';
import {applyPresentationQuality} from '../src/assets/project-settings.js';
import { LODManager } from '../src/renderer/lod.js';
const make=()=>({renderSerial:0,canvas:{clientWidth:1280,clientHeight:720},pixelRatio:1,resolutionScale:1,shadows:{enabled:true,resolution:1024},lod:{enabled:true,mode:'auto',profile:'balanced'},postprocessing:{enabled:true,ao:{enabled:true,quality:'high',preset:'realistic',strength:.7},bloom:{enabled:true,quality:'high',preset:'manual',intensity:.2},aa:{enabled:false,quality:'high',preset:'realistic'}},profiler:{supported:true,interval:0,sample:null},stats:{cpuSubmitMs:1},render(){this.renderSerial++;this.actual={scale:this.resolutionScale,shadow:this.shadows.resolution,lod:this.lod.adaptiveProfile,ao:this.postprocessing.ao.quality,bloom:this.postprocessing.bloom.quality,interval:this.profiler.interval};}});
function feed(policy,ms,n,clock,source='gpu'){const events=[];for(let i=0;i<n;i++){clock.now+=600;const e=policy.observe({ms,budget:1000/60,now:clock.now,source});if(e)events.push(e);}return events;}
test('adaptive quality reduces in steps and recovers slowly with GPU headroom',()=>{const p=new QualityPolicy(),c={now:0};assert.equal(feed(p,25,2,c).length,0);assert.equal(feed(p,25,1,c).length,1);assert.equal(p.level,1);assert.equal(feed(p,25,4,c).length,0);feed(p,25,25,c);assert.equal(p.level,4);feed(p,4,80,c);assert.equal(p.level,0);});
test('adaptive quality ignores isolated spikes, deadband and long sample gaps',()=>{const p=new QualityPolicy(),c={now:0};for(let i=0;i<8;i++){feed(p,25,1,c);feed(p,12,1,c);}assert.equal(p.level,0);feed(p,25,2,c);c.now+=5000;feed(p,25,1,c);assert.equal(p.level,0);assert.equal(p.observe({ms:NaN,budget:16,now:c.now}),null);});
test('fallback reacts only to sustained frame misses and never claims GPU recovery',()=>{const p=new QualityPolicy(),c={now:0};feed(p,25,30,c,'frame-fallback');assert.equal(p.level,4);feed(p,5,100,c,'frame-fallback');assert.equal(p.level,4);});
test('plan respects manual post and LOD settings, resolution ceiling, and opt outs',()=>{const r=make();r.resolutionScale=.5;assert.deepEqual(qualityPlan(r,4),{scale:.25,shadowResolution:256,lodProfile:'performance',postLow:['ao']});r.lod.mode='manual';assert.equal(qualityPlan(r,4).lodProfile,null);assert.deepEqual(qualityPlan(r,4,{adaptPost:false,adaptShadows:false,adaptLOD:false}),{scale:.25,shadowResolution:1024,lodProfile:null,postLow:[]});r.resolutionScale=.25;assert.equal(qualityPlan(r,4).scale,.25);});
test('runtime quality overlays only gameplay and restores base values even on error',()=>{const r=make(),q=new AdaptiveQuality(r);q.configure({enabled:true});q.policy.level=4;q.render(null,{now:0});assert.deepEqual(r.actual,{scale:.5,shadow:256,lod:'performance',ao:'low',bloom:'high',interval:600});assert.equal(r.resolutionScale,1);assert.equal(r.shadows.resolution,1024);assert.equal(r.postprocessing.ao.quality,'high');assert.equal(r.postprocessing.ao.strength,.7);assert.equal(r.profiler.interval,0);const resume=q.suspend();q.render(null,{now:1});assert.equal(r.actual.scale,1);resume();resume();assert.equal(q.suspended,0);r.render=()=>{throw Error('fail');};assert.throws(()=>q.render(null,{now:2}));assert.equal(r.resolutionScale,1);assert.equal(r.postprocessing.ao.quality,'high');});
test('duplicate, stale and pre-resume timestamp samples do not trigger degradation',()=>{const r=make(),q=new AdaptiveQuality(r);q.configure({enabled:true});q.render(null,{now:0});r.profiler.sample={frame:1,timestamp:0,gpuMs:30};q.render(null,{now:600});for(let i=0;i<8;i++)q.render(null,{now:700+i*50});assert.equal(q.policy.over,1);q.resetSampling();q.render(null,{now:1500});assert.equal(q.policy.over,0);for(let i=0;i<3;i++){r.profiler.sample={frame:r.renderSerial,timestamp:1800+i*600,gpuMs:30};q.render(null,{now:1800+i*600});}assert.equal(q.policy.level,1);assert.equal(q.transitions.length,1);});
test('clock cap sets effective target and disabled quality makes no changes',()=>{const r=make(),q=new AdaptiveQuality(r);q.configure({enabled:true,targetFPS:60});q.render(null,{now:0,fps:30});assert.equal(q.report().effectiveTargetFPS,30);q.configure({enabled:false});q.render(null,{now:600});assert.equal(r.actual.interval,0);assert.equal(r.actual.scale,1);assert.throws(()=>q.configure({targetFPS:0}));});
test('adaptive LOD profile affects automatic geometry only',()=>{const lod=new LODManager({});const base={radius:1,indexCount:1000},level={radius:1,indexCount:300,lodErrorRatio:.1},spec={meshes:[base,level],thresholds:[55],automatic:true};const b=lod.effectiveThresholds(spec);lod.adaptiveProfile='performance';assert.ok(lod.effectiveThresholds(spec)[0]>b[0]);assert.deepEqual(lod.effectiveThresholds({...spec,automatic:false}),[55]);assert.deepEqual(lod.effectiveThresholds({...spec,automatic:false,distanceMode:true}),[55]);lod.configure({mode:'manual'});assert.deepEqual(lod.effectiveThresholds(spec),[100]);});
test('timestamp-less fallback refuses CPU-bound frames and lowers quality only after sustained misses',()=>{const r=make(),q=new AdaptiveQuality(r);r.profiler.supported=false;q.configure({enabled:true});for(let i=0;i<160;i++)q.render(null,{now:i*30,frameTimeMs:30,cpuGameMs:14,fps:60});assert.equal(q.policy.level,0);for(let i=160;i<260;i++)q.render(null,{now:i*30,frameTimeMs:30,cpuGameMs:1,fps:60});assert.ok(q.policy.level>0);assert.equal(q.report().source,'frame-fallback');assert.equal(r.profiler.interval,0);});
test('manual setting changes invalidate in-flight samples',()=>{const r=make(),q=new AdaptiveQuality(r);q.configure({enabled:true});q.render(null,{now:0});r.profiler.sample={frame:1,timestamp:0,gpuMs:30};r.resolutionScale=.75;q.render(null,{now:600});assert.equal(q.policy.over,0);assert.equal(q.report().effectiveScale,.75);r.profiler.sample={frame:r.renderSerial,timestamp:600,gpuMs:30};r.canvasResolution=[360,640];q.render(null,{now:1200});assert.equal(q.policy.over,0);});
test('reusable settings signature detects nested authored changes without rebuilding its storage',()=>{const r=make(),q=new AdaptiveQuality(r);q.configure({enabled:true});q.render(null,{now:0});const storage=q.signature,n=storage.length;r.profiler.sample={frame:r.renderSerial,timestamp:0,gpuMs:25};q.render(null,{now:600});assert.equal(q.policy.over,1);assert.equal(q.signature,storage);assert.equal(storage.length,n);r.postprocessing.ao.strength=.8;q.render(null,{now:1200});assert.equal(q.policy.over,0);assert.equal(q.signature,storage);});

test('best-effort light start and CPU pressure change visual workload, not authored settings',()=>{
 const r=make(),q=new AdaptiveQuality(r);q.configure({enabled:true,bestEffort:true,lightStart:true});
 assert.equal(q.report().effectiveScale,.75);assert.equal(q.report().shadowDistanceScale,.75);
 for(let i=0;i<4;i++)q.render(null,{now:i*20,timing:{workerStepP95Ms:30}});
 assert.equal(q.policy.level,4);assert.equal(r.actual.scale,.55);assert.equal(q.report().shadowDistanceScale,.55);assert.equal(r.resolutionScale,1);assert.equal(r.shadows.distanceScale,undefined);
 for(let i=0;i<180;i++){const now=9000+i*100;r.profiler.sample={frame:r.renderSerial,timestamp:now,gpuMs:3};q.render(null,{now,timing:{workerStepP95Ms:2}});if(i<179)assert.equal(q.policy.level,4);}
 assert.equal(q.policy.level,3);
});

test('authored resolution and adaptive resolution floor are independent from shadow adaptation',()=>{
 const r=make();r.resolutionScale=.8;
 assert.equal(qualityPlan(r,4,{adaptResolution:false}).scale,.8);
 assert.equal(qualityPlan(r,4,{minResolutionScale:.65}).scale,.65);
 assert.equal(qualityPlan(r,4,{adaptResolution:false}).shadowResolution,256);
 r.resolutionScale=.5;assert.equal(qualityPlan(r,4,{minResolutionScale:.65}).scale,.5);
});

test('adaptive settings signature supports a renderer without optional postprocessing',()=>{
 const r=make();delete r.postprocessing;delete r.shadows;delete r.lod;r.render=()=>{r.renderSerial++;};
 const q=new AdaptiveQuality(r);q.configure({enabled:true});q.render(null,{now:0});
 assert.equal(r.renderSerial,1);assert.equal(q.settingsChanged(60),false);
 q.policy.level=4;q.render(null,{now:1});assert.equal(r.resolutionScale,1);
});

test('project resolution ceiling controls adaptive quality and is preserved when adaptation is disabled',()=>{const r=make();r.resolutionScale=Math.SQRT1_2;assert.equal(qualityPlan(r,0).scale,Math.SQRT1_2);assert.equal(qualityPlan(r,4,{adaptResolution:false}).scale,Math.SQRT1_2);assert.equal(qualityPlan(r,4).scale,Math.SQRT1_2*.5);r.resolutionScale=.5;assert.equal(qualityPlan(r,0).scale,.5);});

test('package and interactive presentation use the same validated quality settings',()=>{
 const calls=[],renderer={setCanvasResolution(...v){calls.push(['resolution',...v]);},setResolutionScale(v){calls.push(['scale',v]);}};
 const engine={renderer,quality:{policy:{level:0},configure(v){calls.push(['adaptive',v]);}},setQuality(v){calls.push(['quality',v]);},setFPS(v){calls.push(['fps',v]);}};
 const settings={quality:'auto',fps:30,resolution:[640,360],resolutionScale:.5,minResolutionScale:.4,adaptResolution:false};
 applyPresentationQuality(engine,settings);const interactive=calls.splice(0);
 applyPresentationQuality(engine,settings,{refreshProfile:false});assert.deepEqual(calls,interactive.slice(2));
 assert.deepEqual(calls[0],['resolution',640,360]);assert.deepEqual(calls[1],['scale',.5]);assert.equal(calls[2][1].targetFPS,30);assert.equal(calls[2][1].adaptResolution,false);
 assert.throws(()=>applyPresentationQuality(engine,{resolutionScale:.2}),/Invalid game setting/);
});

test('supported but unresolved GPU samples cannot hide sustained presentation pressure',()=>{
 const r=make(),q=new AdaptiveQuality(r);q.configure({enabled:true});
 for(let i=0;i<200;i++){
  const now=i*30;
  if(i%20===0)r.profiler.sample={frame:r.renderSerial,timestamp:now,gpuMs:i%40===0?0:.065536};
  q.render(null,{now,frameTimeMs:30,cpuGameMs:1,fps:60});
 }
 assert.ok(q.policy.level>0);assert.equal(q.report().source,'frame-fallback');
});
test('adaptive optical budgets lower GI, volume and temporal workload without rewriting authored settings',()=>{
 const r=make(),q=new AdaptiveQuality(r),p=r.postprocessing;
 Object.assign(p,{gi:{enabled:true,qualityPreset:'realistic',samples:16,resolutionDivisor:2},volume:{enabled:true,qualityPreset:'realistic',steps:32,resolutionDivisor:2,maxLocalLights:4},aa:{enabled:true,mode:'temporal',preset:'realistic',quality:'high'}});
 const authored=structuredClone(p);q.configure({enabled:true});q.policy.level=4;
 const expected={gi:{samples:4,resolutionDivisor:4},volume:{steps:8,resolutionDivisor:4,maxLocalLights:1},aa:{mode:'spatial'}};
 assert.deepEqual(q.report().postCaps,expected);
 r.render=()=>{assert.equal(p.gi.samples,4);assert.equal(p.volume.steps,8);assert.equal(p.aa.mode,'spatial');throw Error('render failure');};
 assert.throws(()=>q.render(null,{now:0}),/render failure/);assert.deepEqual(p,authored);
 p.gi.qualityPreset=p.volume.qualityPreset=p.aa.preset='manual';assert.equal(qualityPlan(r,4).postCaps,undefined);
 assert.equal(qualityPlan(r,4,{adaptPost:false}).postCaps,undefined);
});
test('packaged quality preserves initial constrained-hardware light start',()=>{
 const engine={renderer:{setCanvasResolution(){},setResolutionScale(){}},quality:{policy:{level:0},configure(v){this.last=v;}},setQuality(){this.quality.policy.level=3;},setFPS(){}};
 applyPresentationQuality(engine,{quality:'auto'});assert.equal(engine.quality.last.lightStart,true);
});
test('frame fallback does not attribute slow Worker simulation to GPU pressure',()=>{
 const r=make(),q=new AdaptiveQuality(r);q.configure({enabled:true});
 for(let i=0;i<200;i++)q.render(null,{now:i*30,frameTimeMs:40,cpuGameMs:1,fps:60,timing:{fixedHz:60,workerStepP95Ms:14}});
 assert.equal(q.policy.level,0);
});
