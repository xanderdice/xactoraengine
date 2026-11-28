import test from 'node:test';
import assert from 'node:assert/strict';
import {FrameDiagnostics} from '../src/core/frame-diagnostics.js';
import {xactoraengine} from '../src/engine.js';

test('bake preferences validate separately from runtime baking policy',()=>{
 const e=Object.create(xactoraengine.prototype);assert.equal(e.bakeMethod,'normal');assert.equal(e.bakeQuality,'balanced');
 for(const v of ['normal','raytracing','pathtracing']){e.bakeMethod=v;assert.equal(e.bakeMethod,v);}
 for(const v of ['preview','balanced','high','production']){e.bakeQuality=v;assert.equal(e.bakeQuality,v);}
 assert.throws(()=>{e.bakeMethod='bad';},/bakeMethod/);assert.equal(e.bakeMethod,'pathtracing');assert.throws(()=>{e.bakeQuality='bad';},/bakeQuality/);assert.equal(e.bakeQuality,'production');
});
test('lifetime diagnostics distinguish callback entry delays from rAF timestamps, preserve old counts and ignore paused gaps',()=>{
 const d=new FrameDiagnostics(2),camera={transform:{version:0}};d.start(0);
 const frame=(stamp,entry,work=1,fps=60)=>{d.begin(stamp,entry);camera.transform.version++;d.rendered(camera,fps,{},d.renders);d.end(entry+work);};
 frame(0,0);d.hud(2);d.streaming(1.5);d.end(3);frame(16,16);frame(32,56);frame(48,116);frame(64,176);d.mark(180);
 let r=d.report();assert.equal(r.callbackOver25,3);assert.equal(r.callbackOver50,2);assert.equal(r.renderOverBudget,3);assert.equal(r.movingOverBudget,3);assert.equal(r.maxStampGap,16);assert.equal(r.maxCallbackGap,60);assert.equal(r.events.length,2);assert.equal(r.maxHudMs,2);assert.equal(r.maxStreamingMs,1.5);assert.equal(r.marks.length,1);
 d.stop();d.start(1000);frame(1000,1000);frame(1033,1033,1,30);frame(1066,1066,1,30);r=d.report();assert.equal(r.renderOverBudget,3);assert.equal(r.renderOver50,2);assert.equal(r.maxRenderGap,60);d.stop();
});
test('long frame attribution is bounded and excludes entries before session',()=>{
 const d=new FrameDiagnostics(1);d.start(100);d.capture([{entryType:'longtask',startTime:99,duration:100},{entryType:'longtask',startTime:100,duration:49},{entryType:'long-animation-frame',startTime:120,duration:55,scripts:[{sourceURL:'example.js',duration:51}]}]);assert.equal(d.report().browserCount,1);assert.equal(d.report().browser[0].scripts[0].source,'example.js');d.stop();d.capture([{startTime:150,duration:80}]);assert.equal(d.report().browserCount,1);
});

test('manual marker preserves preceding frame context even without a threshold event',()=>{
 const d=new FrameDiagnostics(),camera={transform:{version:1}};d.start(0);d.begin(0,1);d.rendered(camera,60,{drawCalls:9},10);d.end(2);
 d.begin(16,18);camera.transform.version++;d.rendered(camera,60,{drawCalls:11,shadowDrawCalls:2,gpuTiming:{gpuMs:1.2,timestamp:12,frame:10}},11);d.hud(.3);d.streaming(.1);d.end(20);d.mark(23);
 const r=d.report(),m=r.marks[0];assert.equal(r.events.length,0);assert.equal(m.lastFrame,11);assert.equal(m.lastCallbackGapMs,17);assert.equal(m.lastStampGapMs,16);assert.equal(m.lastRenderGapMs,17);assert.equal(m.lastRenderAgeMs,5);assert.equal(m.lastMoving,true);assert.equal(m.lastTickMs,2);assert.equal(m.lastHudMs,.3);assert.equal(m.lastStreamingMs,.1);assert.equal(m.lastShadowDrawCalls,2);assert.equal(m.gpuSampleAgeMs,11);d.stop();
});
