import test from 'node:test';
import assert from 'node:assert/strict';
import {World} from '../src/core/world.js';
import {identity} from '../src/core/math.js';
import {createSkeleton,createAnimationClip,createJointPlan,samplePose,clipTime} from '../src/animation/pose.js';
import {AnimationSystem} from '../src/animation/animator.js';
import {auditAnimation} from '../editor/public/audits/animation-audit.js';
const close=(a,b,eps=1e-5)=>{assert.equal(a.length,b.length);for(let i=0;i<a.length;i++)assert.ok(Math.abs(a[i]-b[i])<eps,`${i}: ${a[i]} != ${b[i]}`);};
const q=a=>[0,0,Math.sin(a/2),Math.cos(a/2)];
const rig=()=>createSkeleton([{name:'root',translation:[1,2,3],rotation:q(.7),scale:[2,3,4]},{name:'tip',parent:0,translation:[0,2,0],rotation:q(-.4)}]);
test('bind palette is identity even with nonuniform parent scale and child rotation',()=>{const a=rig(),p=samplePose(a);close(p.palette.subarray(0,16),identity());close(p.palette.subarray(16),identity());assert.equal(p.byteLength,256);});
test('skeletal hierarchy and translation, scale and shortest arc quaternion interpolation',()=>{const a=createSkeleton([{name:'root'},{name:'tip',parent:0,translation:[1,0,0]}]);const clip=createAnimationClip(a,{duration:2,tracks:[{joint:'root',path:'translation',times:[0,2],values:[0,0,0,2,0,0]},{joint:0,path:'rotation',times:[0,2],values:[...q(0),...q(Math.PI/2).map(x=>-x)]},{joint:1,path:'scale',times:[0,2],values:[1,1,1,3,3,3]}]});const p=samplePose(a,clip,1);close(p.model.subarray(28,31),[1+Math.SQRT1_2,Math.SQRT1_2,0]);close(p.model.subarray(16,19),[Math.SQRT2,Math.SQRT2,0]);});
test('clip time looping, reverse and clamping; endpoint included for nonloop',()=>{const a=createSkeleton([{}]),c=createAnimationClip(a,{duration:1,tracks:[{joint:0,path:'translation',times:[0,1],values:[0,0,0,1,0,0]}]});assert.equal(clipTime(c,-.25),.75);assert.equal(clipTime(c,2),0);assert.equal(samplePose(a,c,1,{loop:false}).model[12],1);assert.equal(samplePose(a,c,1).model[12],0);});
test('invalid skeletons and tracks rejected; asset input copied',()=>{assert.throws(()=>createSkeleton([{parent:0}]));assert.throws(()=>createSkeleton([{scale:[0,1,1]}]));assert.throws(()=>createSkeleton([{name:'x'},{name:'x'}]));const t=[1,2,3],a=createSkeleton([{translation:t}]);t[0]=99;assert.equal(samplePose(a).model[12],1);assert.throws(()=>createAnimationClip(a,{duration:1,tracks:[{joint:0,path:'rotation',times:[0],values:[0,0,0,0]}]}));assert.throws(()=>createAnimationClip(a,{duration:1,tracks:[{joint:0,path:'translation',times:[.5,.5],values:[0,0,0,0,0,0]}]}));assert.throws(()=>samplePose(a,createAnimationClip(rig(),{duration:1})));});
test('animators share poses, update rigid attachments and keep distinct world transforms',()=>{const w=new World(),sys=new AnimationSystem(w),a=createSkeleton([{translation:[1,0,0]}]),clip=createAnimationClip(a,{duration:1});const entities=[0,10].map(x=>{const e=w.createActant();e.transform.setPosition(x,0,0);const joint=w.createActant();e.addChild(joint);e.addComponent('animator',{skeleton:a,clip,attachments:[joint]});return [e,joint];});const stats=sys.update(0);assert.equal(stats.poseEvaluations,1);assert.equal(stats.sharedHits,1);assert.equal(sys.getPose(entities[0][0]),sys.getPose(entities[1][0]));assert.equal(entities[0][1].transform.update()[12],1);assert.equal(entities[1][1].transform.update()[12],11);entities[0][0].setEnabled(false);assert.equal(sys.update(0).animators,1);assert.equal(sys.getPose(entities[0][0]),null);});
test('distance LOD reduces evaluation rate, phase advances and clip change invalidates cached pose',()=>{const w=new World(),sys=new AnimationSystem(w),a=createSkeleton([{}]),clip=createAnimationClip(a,{duration:2,tracks:[{joint:0,path:'translation',times:[0,2],values:[0,0,0,2,0,0]}]}),camera=w.createActant(),near=w.createActant(),far=w.createActant();far.transform.setPosition(100,0,0);for(const e of [near,far])e.addComponent('animator',{skeleton:a,clip});sys.update(0,camera);let n=0,f=0;for(let i=0;i<60;i++){let np=sys.getPose(near),fp=sys.getPose(far);sys.update(1/60,camera);if(np!==sys.getPose(near))n++;if(fp!==sys.getPose(far))f++;}assert.equal(n,60);assert.equal(f,10);close([sys.getPose(far).model[12]],[1]);far.updateComponent('animator',{clip:null});sys.update(0,camera);assert.equal(sys.getPose(far).model[12],0);far.destroy();near.destroy();assert.equal(sys.update(0).poseBytes,0);});
test('nonloop playback stops at end and pause preserves phase',()=>{const w=new World(),sys=new AnimationSystem(w),a=createSkeleton([{}]),clip=createAnimationClip(a,{duration:.95,tracks:[{joint:0,path:'translation',times:[0,.95],values:[0,0,0,1,0,0]}]}),e=w.createActant();e.addComponent('animator',{skeleton:a,clip,loop:false,updateHz:10});sys.update(.3);const before=sys.getPose(e);e.updateComponent('animator',{playing:false});sys.update(.5);assert.equal(sys.getPose(e),before);e.updateComponent('animator',{playing:true});sys.update(1);assert.ok(sys.getPose(e).model[12]>.9999);});
test('256 actor animation audit shares matrices without retaining active payload after release',()=>{const r=auditAnimation();assert.equal(r.uniquePoses,1);assert.equal(r.afterReleaseBytes,0);assert.ok(r.poseBytesSavedPercent>99);});

test('packed joint TRS preserves independent roots, joint subsets and detached pose snapshots',()=>{
    const skeleton=createSkeleton([
        {translation:[1,2,3],rotation:q(Math.PI/2),scale:[2,3,4]},
        {parent:0,translation:[1,0,0]},
        {translation:[7,8,9],scale:[-2,1,1]}
    ]);
    const clip=createAnimationClip(skeleton,{duration:1,tracks:[
        {joint:1,path:'translation',interpolation:'STEP',times:[0,1],values:[1,0,0,2,0,0]},
        {joint:2,path:'scale',times:[0,1],values:[-2,1,1,-4,2,3]}
    ]});
    const pose=samplePose(skeleton,clip,1,{loop:false});
    close(pose.model.subarray(28,31),[1,6,3]);
    close(pose.model.subarray(32,35),[-4,0,0]);
    close(pose.model.subarray(44,47),[7,8,9]);
    assert.equal(pose.bonesEvaluated,2);
    const plan=createJointPlan(skeleton,[1]);
    const subset=samplePose(skeleton,clip,1,{loop:false,jointPlan:plan});
    assert.deepEqual(subset.palette.subarray(0,32),pose.palette.subarray(0,32));
    assert.equal(subset.bonesEvaluated,1);
    const saved=pose.palette.slice();
    const next=samplePose(skeleton,clip,0,{loop:false});
    assert.notDeepEqual(next.palette,saved);
    next.model.fill(0);next.palette.fill(0);
    assert.deepEqual(pose.palette,saved);
    assert.deepEqual(samplePose(skeleton,clip,1,{loop:false}).palette,saved);
});

test('packed matrix multiplication is exact and writes only the requested destination',async()=>{
    const {multiply}=await import('../src/core/math.js');
    const a=Float32Array.from({length:48},(_,i)=>Math.sin(i)*3);
    const b=Float32Array.from({length:48},(_,i)=>Math.cos(i)*2);
    const expected=multiply(a.subarray(16,32),b.subarray(32,48));
    const dst=new Float32Array(48).fill(123);
    assert.equal(multiply(a,b,dst,16,32,16),dst);
    assert.deepEqual(dst.subarray(16,32),expected);
    assert.ok(dst.subarray(0,16).every(x=>x===123)&&dst.subarray(32).every(x=>x===123));
    const parent=a.subarray(0,16).slice(),child=multiply(parent,b.subarray(0,16));
    multiply(a,b,a,0,0,16);assert.deepEqual(a.subarray(0,16),parent);assert.deepEqual(a.subarray(16,32),child);
});
