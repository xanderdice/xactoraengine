import {World} from '../../../src/core/world.js';
import {Physics} from '../../../src/physics/physics.js';
export function auditDynamics(){
 const w=new World(),p=new Physics(w),check=(ok,label)=>{if(!ok)throw Error('Dynamic audit: '+label);};
 function body(pos,rb={},type='box'){const e=w.createActant();e.transform.setPosition(...pos);e.addComponent('collider',{type});const b=e.addComponent('rigidbody',{type:'dynamic',...rb});return {e,b};}
 const a=body([-.55,10,0],{gravityScale:0,velocity:[3,0,0],restitution:1},'sphere'),b=body([.55,10,0],{gravityScale:0,velocity:[-3,0,0],restitution:1},'sphere');
 for(let i=0;i<4;i++)p.step(1/60);
 const elastic=[a.b.velocity[0],b.b.velocity[0]];check(Math.abs(elastic[0]+3)<.01&&Math.abs(elastic[1]-3)<.01,'elastic sphere contact');a.e.destroy();b.e.destroy();
 const floor=w.createActant();floor.transform.setPosition(0,-.5,0);floor.addComponent('collider',{halfExtents:[100,.5,100]});
 const stacks=[];for(let i=0;i<8;i++)for(let j=0;j<3;j++)stacks.push(body([i*3,.5+j*1.04,0]));
 const samples=[];let maxPairs=0,maxCandidates=0;
 for(let i=0;i<300;i++){p.step(1/60);if(i>=60)samples.push(p.stats.stepMs);maxPairs=Math.max(maxPairs,p.stats.dynamicPairs);maxCandidates=Math.max(maxCandidates,p.stats.dynamicCandidateTests);}
 const heights=stacks.map(({e})=>e.transform.position[1]),maxHeightError=Math.max(...heights.map((y,i)=>Math.abs(y-(.5+i%3))));check(maxHeightError<.08,'stack heights '+maxHeightError);
 const scratch={bodyRecords:p.entryPool.length,contactRecords:p.solver.pairs.length,emptyCellArrays:p.solver.grid.freeCells.length,referencesReleased:p.entryPool.every(e=>e.c===null&&e.rb===null&&e.s===null)&&p.solver.pairs.every(e=>e.a===null&&e.b===null)&&p.candidateScratch.size===0&&p.solver.candidates.size===0&&p.solver.grid.freeCells.every(c=>c.length===0)};
 check(scratch.referencesReleased,'scratch references retained');
 samples.sort((a,b)=>a-b);
 return {simulation:true,scratch,elastic,stackBodies:stacks.length,maxHeightError,maxPairs,maxCandidates,allPossiblePairs:stacks.length*(stacks.length-1)/2,iterations:p.solver.iterations,cpuStepP50Ms:samples[Math.floor(samples.length*.5)],cpuStepP95Ms:samples[Math.ceil(samples.length*.95)-1],samples:samples.length};
}

const phaseSummary=samples=>Object.fromEntries(Object.keys(samples[0]).map(key=>{
 const values=samples.map(sample=>sample[key]).sort((a,b)=>a-b);return [key,{p50:values[Math.floor(values.length/2)],p95:values[Math.ceil(values.length*.95)-1]}];
}));
// Alternate detailed and coarse sampling on the same workload. Keep historical
// detailed fields intact; no timestamps per body in the coarse window.
function samplePhases(physics,reset,contacts){
 const detail=[],coarse=[],prior=physics.profileSteps;
 try{
  for(let i=0;i<10;i++)for(const mode of i%2?['coarse',true]:[true,'coarse']){
   reset();physics.profileSteps=mode;physics.step(1/60);
   if(physics.stats.dynamicContacts!==contacts)throw Error('Profile contact parity');
   (mode===true?detail:coarse).push({...physics.stats.phases,stepMs:physics.stats.stepMs});
  }
 }finally{physics.profileSteps=prior;}
 const summarize=samples=>{const summary=phaseSummary(samples);const step=summary.stepMs;delete summary.stepMs;return {phases:summary,step};};
 const a=summarize(detail),b=summarize(coarse);
 return {phaseSamples:detail.length,phases:a.phases,coarsePhaseSamples:coarse.length,coarsePhases:b.phases,profileCost:{scope:'Alternating independent detailed/coarse samples; not checkpoint timing',detailedStepMs:a.step,coarseStepMs:b.step}};
}
// Independent pairs, reset outside timing; same solver as gameplay. No GPU.
export function auditMassDynamics(){
 const world=new World(),physics=new Physics(world),bodies=[],samples=[];
 for(let i=0;i<1000;i++){
  const e=world.createActant(),x=Math.floor(i/2)*4+(i%2)*.85;
  e.addComponent('collider',{type:i%4<2?'box':'sphere'});
  const rb=e.addComponent('rigidbody',{type:'dynamic',gravityScale:0,mass:1+i%3,friction:.6,restitution:.4});
  bodies.push({e,rb,x});
 }
 const reset=()=>{for(const [i,{e,rb,x}] of bodies.entries()){e.transform.setPosition(x,2,0);rb.velocity=[i%2?-1:1,0,i%2?.4:-.4];}};
 for(let frame=0;frame<40;frame++){
  reset();physics.step(1/60);
  if(physics.stats.dynamicContacts!==500||physics.stats.dynamicCandidateTests!==500||physics.stats.dynamicIterations!==6)throw Error('Mass dynamics contact parity');
  if(frame>=10)samples.push(physics.stats.stepMs);
 }
 const profile=samplePhases(physics,reset,500);
 const released=physics.entryPool.every(e=>e.c===null&&e.rb===null&&e.s===null)&&physics.solver.pairs.every(p=>p.a===null&&p.b===null);
 if(!released||bodies.some(({e,rb})=>!e.transform.position.every(Number.isFinite)||!rb.velocity.every(Number.isFinite)))throw Error('Mass dynamics state/scratch');
 samples.sort((a,b)=>a-b);
 return {passed:true,scope:'CPU fixed step, independent contacting pairs, reset outside timing; no GPU',bodies:bodies.length,contacts:500,iterations:6,referencesReleased:released,...profile,samples:samples.length,cpuStepP50Ms:samples[Math.floor(samples.length*.5)],cpuStepP95Ms:samples[Math.ceil(samples.length*.95)-1],cpuStepP99Ms:samples[Math.ceil(samples.length*.99)-1]};
}

// Floor workload mirrors the scalability body's dimensions and spacing; the
// CPU query fixture exercises hit order, nearest, miss and fresh transforms.
export function auditMassSpatial(){
 const results=[];
 for(const count of [1000,2500,5000]){
  const world=new World(),physics=new Physics(world),floor=world.createActant();floor.transform.setPosition(0,-.25,0).setScale(100,.5,100);floor.addComponent('collider',{type:'box'});
  const bodies=[],side=Math.ceil(Math.sqrt(count));
  for(let i=0;i<count;i++){const e=world.createActant();e.transform.setPosition((i%side-(side-1)/2)*1.2,.225,(Math.floor(i/side)-(side-1)/2)*1.2).setScale(.45,.45,.45);e.addComponent('collider',{type:'box'});e.addComponent('rigidbody',{type:'dynamic',allowSleep:false});bodies.push(e);}
  const step=[],ray=[],miss=[];
  const summary=a=>{a.sort((x,y)=>x-y);return {samples:a.length,p50:a[Math.floor(a.length/2)],p95:a[Math.ceil(a.length*.95)-1],max:a.at(-1)};};
  for(let i=0;i<20;i++){physics.step(1/60);if(i>=5)step.push(physics.stats.stepMs);}
  const profile=samplePhases(physics,()=>{},0);
  const origin=[bodies[0].transform.position[0]-1,.225,bodies[0].transform.position[2]],direction=[1,0,0],options={maxDistance:side*1.2+2};
  const coldStart=performance.now(),all=physics.raycastAll(origin,direction,options),coldRayMs=performance.now()-coldStart,nearest=physics.raycast(origin,direction,options);
  if(!nearest||nearest.actant!==all[0]?.actant||nearest.distance!==all[0]?.distance)throw Error('Mass spatial nearest parity');
  for(let i=0;i<20;i++){
   let start=performance.now();const hit=physics.raycast(origin,direction,options);if(i>=5)ray.push(performance.now()-start);if(hit?.actant!==nearest.actant||hit.distance!==nearest.distance)throw Error('Mass spatial hit changed');
   start=performance.now();const none=physics.raycast([0,20,0],direction,{maxDistance:2});if(i>=5)miss.push(performance.now()-start);if(none)throw Error('Mass spatial miss');
  }
  const exact=bodies.every(e=>Math.abs(e.transform.position[1]-.225)<.00001);
  if(!exact||physics.stats.dynamicContacts!==0)throw Error('Mass floor state');
  // Update one remote collider and compare an unchanged query, then restore.
  const moved=bodies.at(-1),original=Array.from(moved.transform.position);moved.transform.setPosition(original[0],original[1]+10,original[2]);
  const movedStart=performance.now(),updated=physics.raycast(origin,direction,options),movedRayMs=performance.now()-movedStart;
  if(updated?.actant!==nearest.actant||updated.distance!==nearest.distance)throw Error('Incremental ray parity');moved.transform.setPosition(...original);
  results.push({count,...profile,movedRayMs,contacts:physics.stats.dynamicContacts,floorHeightParity:exact,coldRayAllMs:coldRayMs,stepMs:summary(step),nearestRayMs:summary(ray),missRayMs:summary(miss),rayHits:all.length});
 }
 return {passed:true,scope:'CPU only, fixed-step independent boxes on static floor; nearest-hit and miss, no GPU; diagnostic timings',results};
}
