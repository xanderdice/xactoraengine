import test from 'node:test';
import assert from 'node:assert/strict';
import {Clock} from '../src/core/clock.js';
import {assessBestEffortCase} from '../editor/public/audits/worker-scene-audit.js';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
test('best effort caps work, reports discarded time and retains only fractional phase',()=>{
 const c=new Clock({runtimePolicy:'best-effort',fixedHz:60,maxFPS:30});let count=0,renders=0;
 for(const t of [0,1000,1050,1060,2060,2061,2090]){
  c.tick(t,dt=>{near(dt,1/60);count++;},()=>renders++,{canStep:()=>false});
  assert.ok(c.acc>=0&&c.acc<c.step);assert.ok(c.lastSteps<=1);near(c.time+c.droppedTime,c.unscaledTime);near(c.fixedTime+c.acc,c.time);
 }
 assert.equal(c.fixedFrame,count);assert.ok(c.droppedTime>1.9);assert.ok(renders>1);assert.equal(c.report().maxSteps,2);near(c.report().maxFrameDelta,2/60);
 const strict=new Clock();strict.tick(0,()=>{},()=>{});strict.tick(500,()=>{},()=>{},{canStep:()=>false});assert.ok(strict.acc>.4);assert.equal(strict.droppedTime,0);
});
test('best-effort presentation ceilings do not throttle fixed simulation',()=>{
 for(const fps of [0,30,60]){const c=new Clock({runtimePolicy:'best-effort',maxFPS:fps});let frames=0;for(let i=0;i<240;i++)c.tick(i*1000/120,()=>{},()=>frames++);assert.equal(frames,2*(fps||120));assert.equal(c.fixedFrame,119);assert.equal(c.droppedTime,0);}
});
test('best-effort gate requires bounded debt, actual workload, cadence and telemetry independently of discarded time',()=>{
 const row={status:'measured',workerTargets:5000,seconds:10,physicsDebtEndSeconds:.001,cpuRecoverySkips:0,fixedSteps:300,frames:290,droppedSimulationTime:4,budget:{withinBudget:true},qualityEnd:{active:true},instanceProcessing:{samples:290},submissionsPerSecond:29,frameIntervalsMs:{p95:50},workerPipeline:{runtimePolicy:'best-effort',dynamicBodies:4997,sleepingBodies:4997,observedDebtMaxSeconds:.016,workerStepMeanMs:20,workerStepP95Ms:30,workerStepSamples:120}};
 const good=assessBestEffortCase(row);assert.equal(good.passed,true);assert.equal(good.simulationTimePreserved,false);
 for(const patch of [{workerTargets:4999},{physicsDebtEndSeconds:.2},{cpuRecoverySkips:1},{submissionsPerSecond:27},{fixedSteps:0},{workerPipeline:null},{seconds:9}])assert.equal(assessBestEffortCase({...row,...patch}).passed,false);
 assert.equal(assessBestEffortCase({...row,submissionsPerSecond:15,workerPipeline:{...row.workerPipeline,sleepingBodies:0}},{requireCadence:false}).passed,true);
});

test('project continuity retains a short scheduling stall and best effort remains explicitly selectable',async()=>{
 const {gameSettings,runtimeFieldValue}=await import('../src/assets/project-settings.js');
 const runtimePolicy=runtimeFieldValue(gameSettings(),'runtimePolicy');
 assert.equal(runtimePolicy,'continuity');
 const c=new Clock({runtimePolicy});
 for(const now of [0,16,32,79.60833333929394,96,112,128])c.tick(now,()=>{},()=>{});
 assert.equal(c.droppedTime,0);
 near(c.fixedTime+c.acc,.128);
 assert.equal(gameSettings({runtimePolicy:'best-effort'}).runtimePolicy,'best-effort');
 assert.throws(()=>gameSettings({runtimePolicy:'invalid'}));
});
