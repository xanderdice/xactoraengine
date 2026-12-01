import test from 'node:test';
import assert from 'node:assert/strict';
import {CPUFrameProfiler} from '../src/gpu/profiler.js';
const frame=(p,id,render=9,interval=16.7)=>{p.begin(id,id*100);for(let i=1;i<=9;i++)p.mark(id*100+i);return p.record(id,interval,2,{cpuSubmitMs:render,drawCalls:7,shadowDrawCalls:2,shadowCachedViews:3,shadowCoarseRejectedBatches:5,particleInstances:256,particleEstimatedPixels:802816},3);};
test('CPU profile is opt-in, stores bounded samples, and releases storage on disable',()=>{const p=new CPUFrameProfiler(3);assert.equal(frame(p,1),false);assert.deepEqual(p.report(),{enabled:false,samples:0});p.configure();for(let i=1;i<=5;i++)assert.equal(frame(p,i,i*10),true);const r=p.report();assert.equal(r.samples,3);assert.equal(r.metrics.renderMs.p50,40);assert.equal(r.metrics.renderMs.p95,50);assert.equal(r.metrics.particles.max,1);assert.equal(r.spikes[0].frame,5);assert.equal(r.spikes[0].particleInstances,256);assert.equal(r.spikes[0].shadowCachedViews,3);assert.equal(r.spikes[0].shadowCoarseRejectedBatches,5);assert.equal(r.bufferBytes,(3*34+19)*8);p.configure(false);assert.equal(p.rows,null);assert.equal(p.stages,null);});
test('CPU frame profiler rejects incomplete or duplicate samples and excludes nonconsecutive frame intervals',()=>{const p=new CPUFrameProfiler(8).configure();p.begin(1,0);p.mark(1);assert.equal(p.record(1,17,2,{},0),false);assert.equal(frame(p,2),true);assert.equal(p.record(2,17,2,{},0),false);frame(p,3,9,17);frame(p,9,9,900);frame(p,10,9,33);const r=p.report();assert.equal(r.samples,4);assert.equal(r.metrics.frameIntervalMs.samples,2);assert.equal(r.metrics.frameIntervalMs.max,33);assert.equal(r.intervalSpikes[0].frame,10);});
test('CPU profile reset and reporting do not retain past samples or mutate recording order',()=>{const p=new CPUFrameProfiler(2).configure();frame(p,1);frame(p,2);assert.deepEqual(p.report(),p.report());p.reset();assert.equal(p.report().samples,0);frame(p,3);assert.equal(p.report().metrics.frameIntervalMs.samples,0);assert.equal(p.report().metrics.submit.p50,1);});

test('live profile separates long single-callback gaps from skipped callbacks and reports preceding work',()=>{
 const p=new CPUFrameProfiler(8).configure();
 for(let i=1;i<=4;i++){p.begin(i,i*100);for(let j=1;j<=9;j++)p.mark(i*100+j);p.record(i,i===2?34:i===3?40:16.7,2,{cpuSubmitMs:i},3,{rafCallbacks:i===2?2:1,rafMaxGapMs:i===3?40:17},60);}
 const r=p.report();assert.deepEqual(r.pacing,{samples:3,longIntervals:2,multipleCallbacks:1,singleCallback:1});assert.equal(r.intervalSpikes[0].previousFrame.frame,2);assert.equal(r.intervalSpikes[0].previousFrame.renderMs,2);assert.equal(r.metrics.rafMaxGapMs.max,40);
});

test('game stages accumulate across fixed callbacks, reset after record and remain unavailable without marks',()=>{
 const p=new CPUFrameProfiler(2).configure();
 p.gameMark('physics',0,2);p.gameMark('physics',4,7);p.gameMark('animation',7,11);assert.throws(()=>p.gameMark('unknown',0,1),/Unknown/);
 frame(p,1);const r=p.report();assert.equal(r.metrics.physics.p50,5);assert.equal(r.metrics.animation.max,4);assert.equal(r.metrics.audio.max,0);
 frame(p,2);assert.equal(p.report().metrics.physics.samples,1);assert.equal(p.report().spikes.find(s=>s.frame===2).physics,null);
 p.gameMark('physics',0,100);p.clearGame();p.gameMark('audio',1,2);frame(p,3);assert.equal(p.report().metrics.physics.p50,0);assert.equal(p.report().metrics.audio.max,1);
 p.gameMark('physics',0,100);p.reset();frame(p,4);assert.equal(p.report().metrics.physics.samples,0);p.configure(false);assert.equal(p.gameStages,null);
});
