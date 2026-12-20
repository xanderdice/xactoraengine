import test from 'node:test';
import assert from 'node:assert/strict';
import { AuditLock } from '../editor/public/audits/audit-lock.js';
test('async audit actions are exclusive and restore previous control state',async()=>{
 const lock=new AuditLock(),controls=[{disabled:false},{disabled:true}];let resolve;
 const first=lock.run(controls,()=>new Promise(r=>resolve=r));
 assert.equal(lock.busy,true);assert.deepEqual(controls.map(c=>c.disabled),[true,true]);
 assert.equal(await lock.run(controls,()=>assert.fail('concurrent action')),false);
 resolve();assert.equal(await first,true);assert.equal(lock.busy,false);assert.deepEqual(controls.map(c=>c.disabled),[false,true]);
 await assert.rejects(lock.run(controls,()=>{throw Error('test');}));assert.equal(lock.busy,false);assert.deepEqual(controls.map(c=>c.disabled),[false,true]);
});
