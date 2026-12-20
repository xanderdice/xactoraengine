import test from 'node:test';
import assert from 'node:assert/strict';
import {OrbitInput,OrbitTrace} from '../editor/public/audits/orbit-input.js';
const e=(x,y,extra={})=>({pointerId:1,isPrimary:true,button:0,clientX:x,clientY:y,timeStamp:0,...extra});
test('orbit consumes CSS coordinate deltas, independent of movementX or coalescing',()=>{
 const a=new OrbitInput(),b=new OrbitInput();a.begin(e(10,20));b.begin(e(10,20));
 a.move(e(20,25,{movementX:200}));a.move(e(30,40));b.move(e(30,40,{movementY:900}));assert.equal(a.dx,b.dx);assert.equal(a.dy,b.dy);assert.equal(a.dx,20);assert.equal(a.dy,20);a.clear();assert.equal(a.dx,0);a.move(e(31,41));assert.equal(a.dx,1);
});
test('orbit isolates pointer IDs and retains final delta after release, cancels on loss',()=>{
 const a=new OrbitInput();assert.equal(a.begin(e(10,10,{button:2})),false);assert.equal(a.begin(e(10,10,{isPrimary:false})),false);assert.equal(a.begin(e(10,10)),true);assert.equal(a.begin(e(20,20,{pointerId:2})),false);assert.equal(a.move(e(99,99,{pointerId:2})),false);a.move(e(15,20));a.end(e(15,20));assert.equal(a.cancel(e(15,20)),false);assert.equal(a.dy,10);a.clear();a.begin(e(70,70));a.move(e(80,80));a.cancel();assert.equal(a.id,null);assert.equal(a.dx,0);
});
test('manual trace separates moving, stationary, and event-bearing frames',()=>{
 const a=new OrbitInput(),t=new OrbitTrace();a.begin(e(0,0));a.move(e(3,4,{timeStamp:5}));a.move(e(6,8,{timeStamp:15}));t.observe(a);a.clear();t.observe(a);a.move(e(6,8,{timeStamp:45}));t.observe(a);a.clear();a.end(e(6,8));t.observe(a);assert.deepEqual(t.report(),{frames:4,dragFrames:3,eventFrames:2,movingFrames:1,events:3,maxEventsPerFrame:2,maxEventGapMs:30,maxDeltaCssPx:10,totalDeltaCssPx:10});
});
test('automatic ordinary-drag trace distinguishes missing input and missed frame deadlines, bounded ring',async()=>{const {DragFrameTrace}=await import('../editor/public/audits/orbit-input.js'),a=new OrbitInput(),t=new DragFrameTrace(2);a.begin(e(0,0));a.move(e(5,0));t.observe(a,{unscaledDeltaTime:.016,rafMaxGapMs:16},60);a.clear();t.observe(a,{unscaledDeltaTime:.033,rafMaxGapMs:33},60);t.observe(a,{unscaledDeltaTime:.06,rafMaxGapMs:60},60);const r=t.report();assert.equal(r.frames,3);assert.equal(r.zeroMotionFrames,2);assert.equal(r.eventFrames,1);assert.equal(r.longIntervals,2);assert.equal(r.over50ms,1);assert.equal(r.intervals.samples,2);assert.ok(Math.abs(r.intervals.p99-60)<.01);});

test('free-camera travel is independent of fixed steps and visual cadence',async()=>{
 const {advanceOrbitTarget}=await import('../editor/public/audits/orbit-input.js');
 const keys=new Set(['w']),a=[0,1,0],b=[0,1,0];
 for(let i=0;i<60;i++)assert.equal(advanceOrbitTarget(a,keys,0,1/60),true);
 for(let i=0;i<144;i++)advanceOrbitTarget(b,keys,0,1/144);
 assert.ok(Math.abs(a[2]+8)<1e-10);assert.ok(Math.abs(a[2]-b[2])<1e-10);
 assert.equal(advanceOrbitTarget(b,new Set(),0,1),false);assert.equal(advanceOrbitTarget(b,keys,0,0),false);assert.equal(b[1],1);
});
