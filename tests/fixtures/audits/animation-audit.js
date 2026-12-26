import {createSkeleton,createAnimationClip,samplePose,interpolatePosePalette} from '../../../src/animation/pose.js';
import { World } from '../../../src/core/world.js';
import { AnimationSystem } from '../../../src/animation/animator.js';
import { robotSkeleton,robotWalk } from './animation-rig.js';
export function auditAnimation(){const w=new World(),system=new AnimationSystem(w),actors=[];for(let i=0;i<256;i++){const e=w.createActant();e.addComponent('animator',{skeleton:robotSkeleton,clip:robotWalk,updateHz:30,seek:0});actors.push(e);}const times=[];let evaluations=0,hits=0,maxPoses=0,maxBytes=0;for(let frame=0;frame<120;frame++){const s=system.update(1/60);if(frame>=10)times.push(s.stepMs);evaluations+=s.poseEvaluations;hits+=s.sharedHits;maxPoses=Math.max(maxPoses,s.uniquePoses);maxBytes=Math.max(maxBytes,s.poseBytes);}if(maxPoses!==1||system.getPose(actors[0])!==system.getPose(actors[255]))throw Error('Pose sharing failed');const independent=256*maxBytes,assetBytes=system.stats.assetBytes;actors.forEach(e=>e.destroy());const released=system.update(0);if(released.poseBytes!==0||released.animators!==0)throw Error('Animation release failed');times.sort((a,b)=>a-b);return {simulation:true,actors:256,joints:robotSkeleton.jointCount,frames:120,poseEvaluations:evaluations,sharedHits:hits,uniquePoses:maxPoses,sharedPoseBytes:maxBytes,independentPoseBytes:independent,poseBytesSavedPercent:100*(1-maxBytes/independent),assetBytes,afterReleaseBytes:released.poseBytes,cpuP50Ms:times[Math.floor(times.length*.5)],cpuP95Ms:times[Math.floor(times.length*.95)],samples:times.length};}

// Fifty independent pose evaluations, no sharing/LOD, and an exact analytical
// hierarchy/palette oracle for a dyadic translation clip.
export function auditPoseHotPath(){
 const count=55,skeleton=createSkeleton(Array.from({length:count},(_,j)=>({parent:j-1})));
 const clip=createAnimationClip(skeleton,{duration:1,tracks:Array.from({length:count},(_,joint)=>({joint,path:'translation',times:[0,1],values:[0,0,0,1,0,0]}))});
 const samples=[];let pose;
 for(let batch=0;batch<40;batch++){
  const start=performance.now();
  for(let i=0;i<50;i++)pose=samplePose(skeleton,clip,(i+batch)%64/64,{loop:false});
  if(batch>=10)samples.push(performance.now()-start);
 }
 const before=samplePose(skeleton,clip,.25,{loop:false,retainLocalTRS:true}),after=samplePose(skeleton,clip,.75,{loop:false,retainLocalTRS:true});
 const middle=samplePose(skeleton,clip,.5,{loop:false}),interpolated=new Float32Array(count*16);
 if(!interpolatePosePalette(skeleton,before.localTRS,after.localTRS,.5,interpolated,{}))throw Error('Pose interpolation rejected');
 let maxError=0;
 for(let j=0;j<count;j++)for(let i=0;i<16;i++){
  const expected=i===12?(j+1)*.5:i%5===0?1:0,k=j*16+i;
  maxError=Math.max(maxError,Math.abs(middle.model[k]-expected),Math.abs(middle.palette[k]-expected),Math.abs(interpolated[k]-expected));
 }
 if(maxError!==0||pose.bonesEvaluated!==count)throw Error('Packed pose parity');
 samples.sort((a,b)=>a-b);
 return {passed:true,scope:'CPU independent poses, no GPU; analytic TRS and palette parity',joints:count,posesPerBatch:50,maxError,samples:samples.length,cpuBatchP50Ms:samples[Math.floor(samples.length*.5)],cpuBatchP95Ms:samples[Math.ceil(samples.length*.95)-1],cpuBatchP99Ms:samples[Math.ceil(samples.length*.99)-1]};
}
