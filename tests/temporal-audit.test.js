import test from 'node:test';
import assert from 'node:assert/strict';
import {boxReference,imageMAE,timestampSummary,timestampDelta} from '../lab/temporal-aa-audit.js';
test('supersampled reference uses explicit 2x2 box, retaining fractional code values',()=>{
 const a=new Uint8Array([0,0,0,255,1,2,3,255,2,4,6,255,4,8,12,255]);
 const ref=boxReference(a,1,1);assert.deepEqual([...ref],[1.75,3.5,5.25,255]);
 assert.equal(imageMAE(ref,new Float32Array([1.75,3.5,5.25,0])),0);
 assert.throws(()=>boxReference(a,2,2),/dimensions/);
});
test('timestamp audit never reports a zero duration as a 100 percent speedup',()=>{
 const base=timestampSummary([.065536,.065536,.065536]);assert.equal(base.resolved,false);
 const coarse=timestampSummary([0,.065536,0]);assert.equal(coarse.zeroSamples,2);assert.equal(coarse.resolved,false);
 assert.equal(timestampDelta(base,coarse),null);
 const a=timestampSummary([10,11,12]),b=timestampSummary([20,22,24]);assert.equal(timestampDelta(a,b),100);
 assert.equal(timestampDelta(a,timestampSummary([1,null,2])),null);
 assert.equal(timestampSummary([.065536,.131072,.065536]).resolved,false);
 assert.equal(timestampDelta(a,timestampSummary([11,12,13])),null);
});
