import test from 'node:test';import assert from 'node:assert/strict';import {AuditSuite,isAuditId} from '../editor/audits/audit-suite.js';
test('suite runs awaited actions in order, collects failures and explicit skips, captures actual JSON',async()=>{const log=[],out={log:(...a)=>log.push(a),error:(...a)=>log.push(a)},s=new AuditSuite(out),sequence=[];s.register('oneAudit','one',async()=>{sequence.push(1);await Promise.resolve();s.log('First JSON','{"value":42}');sequence.push(2);});s.register('twoAudit','two',()=>{sequence.push(3);s.error(Error('caught'));});s.register('threeAudit','three',()=>{throw Error('uncaught');});s.register('fourAudit','four',()=>assert.fail('skipped action'),()=> 'scene-specific');s.register('fiveAudit','five',()=>{sequence.push(4);s.log('Last',{ok:true});});const a=await s.runAll();assert.deepEqual(sequence,[1,2,3,4]);assert.deepEqual([a.total,a.completed,a.failed,a.skipped],[5,2,2,1]);assert.deepEqual(a.records[0].results,[{label:'First JSON',data:{value:42}}]);assert.equal(a.records[1].errors[0],'caught');assert.equal(a.records[2].errors[0],'uncaught');assert.equal(a.records[3].reason,'scene-specific');assert.equal(s.current,null);assert.ok(isAuditId('futureFeatureAudit'));assert.ok(!isAuditId('runAllAudits'));});
test('suite does not claim successful completion without a result',async()=>{const s=new AuditSuite({log(){},error(){}});s.register('aAudit','a',()=>{});const a=await s.runAll();assert.equal(a.failed,1);assert.equal(a.records[0].status,'failed');});
test('native GPU error-like objects preserve their message in audit reports',async()=>{const s=new AuditSuite({log(){},error(){}});s.register('gpuAudit','gpu',()=>s.error({message:'Binding mismatch'}));const a=await s.runAll();assert.deepEqual(a.records[0].errors,['Binding mismatch']);});
test('only the documented experimental failure is classified separately; raw failures are retained',async()=>{
 const s=new AuditSuite({log(){},error(){}}),options={experimentalFailure:m=>m.startsWith('UV2 LOD HDR mismatch ')};
 s.register('knownAudit','known',()=>{throw Error('UV2 LOD HDR mismatch {"delta":15}');},()=>null,options);
 s.register('restoreAudit','restore',()=>{throw Error('UV2 LOD restore');},()=>null,options);
 s.register('weatherAudit','weather',()=>{throw Error('Weather integration mismatch');});
 s.register('mixedAudit','mixed',()=>{s.error('UV2 LOD HDR mismatch {}');s.error('GPU validation');},()=>null,options);
 const r=await s.runAll();assert.equal(r.failed,4);assert.equal(r.experimentalFailures,1);assert.equal(r.blockingFailures,3);assert.equal(r.records[0].status,'failed');assert.equal(r.records[0].knownExperimentalFailure,true);assert.equal(r.records[1].knownExperimentalFailure,false);
});

import {knownUV2LODFailure} from '../editor/audits/baked-lighting-audit.js';
test('known UV2 failure classification rejects new coverage, restore, or numerical regressions',()=>{
 const data={diff:{channels:1554,maxCodeDelta:15},analytic:{coverageMismatch:0,interiorPixels:66306,full:{maxCodeDelta:23},lod:{maxCodeDelta:23}},constant:{hdr:{channels:0},restore:{channels:0}},restore:{channels:0}};
 const msg=d=>'UV2 LOD HDR mismatch '+JSON.stringify(d);assert.equal(knownUV2LODFailure(msg(data)),true);
 for(const mutate of [d=>d.diff.maxCodeDelta=16,d=>d.analytic.coverageMismatch=1,d=>d.restore.channels=1,d=>d.constant.hdr.channels=1,d=>d.analytic.lod.maxCodeDelta=24]){const d=structuredClone(data);mutate(d);assert.equal(knownUV2LODFailure(msg(d)),false);}
 assert.equal(knownUV2LODFailure('GPU validation: '+msg(data)),false);assert.equal(knownUV2LODFailure('UV2 LOD HDR mismatch {}'),false);
});
