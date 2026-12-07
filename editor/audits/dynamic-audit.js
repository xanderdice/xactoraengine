import {World} from '../../src/core/world.js';
import {Physics} from '../../src/physics/physics.js';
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
