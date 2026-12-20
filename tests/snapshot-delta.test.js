import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeSnapshotDelta,applySnapshotDelta,deltaEligible} from '../src/core/snapshot-delta.js';
import {openTestWorker} from './fixtures/simulation-worker-node.js';
import {makeSnapshotDeltaScene} from '../editor/public/audits/worker-scene-fixture.js';

test('delta block codec bit-exact at boundaries, signed zero, sparse, unchanged, dense and invalid payload',()=>{
    for(const count of [128,129,1024,1025,4097]){
        const base=new Uint32Array(count),target=base.slice();for(let i=0;i<count;i++)base[i]=target[i]=i*1234567;
        const same=encodeSnapshotDelta(base.buffer,target.buffer);assert.ok(same.byteLength<base.byteLength);assert.deepEqual(applySnapshotDelta(base.slice().buffer,same),target.buffer);
        target[0]=0x80000000;target[count-1]=0x7fc12345;target[32]=0x12345678;
        const encoded=encodeSnapshotDelta(base.buffer,target.buffer);assert.ok(encoded);assert.deepEqual(applySnapshotDelta(base.slice().buffer,encoded),target.buffer);
        const before=base.slice();assert.throws(()=>applySnapshotDelta(base.buffer,encoded.slice(0,-4)),/payload|size/);assert.deepEqual(base,before);
        target.fill(0xffffffff);assert.equal(encodeSnapshotDelta(base.buffer,target.buffer),null);
    }
    assert.equal(deltaEligible(508),false);assert.equal(deltaEligible(2*1024*1024+4),false);
    const base=new ArrayBuffer(516),mask=new Uint32Array([0x80000000]);assert.throws(()=>applySnapshotDelta(base,mask.buffer),/bitmap/);
});

test('actual Worker delta and full parity, skipped polls, topology revision, resync, close',async()=>{
    const a=openTestWorker().client,b=openTestWorker().client,scene=makeSnapshotDeltaScene(88);
    // More unchanged transforms than moving transforms, including partial final block.
    const moduleURL=new URL('./fixtures/worker-scene-lifecycle.js',import.meta.url).href;
    scene.entities['worker-npc'].components.script.bindings[0].attributes.change='destroy';
    try{
        await Promise.all([a,b].map(c=>c.request('init',{scene,moduleURL,startPaused:true})));
        const compare=async(expected)=>{const [delta,full]=await Promise.all([a.exchange(undefined,{delta:true}),b.snapshot()]);assert.equal(delta.snapshotEncoding,expected);assert.deepEqual(delta.buffer,full.buffer);assert.deepEqual(delta.camera,full.camera);assert.equal(delta.topologyRevision,full.topologyRevision);return delta;};
        await compare('full');const idle=await compare('delta');assert.ok(idle.wireBytes<idle.buffer.byteLength/10);
        await Promise.all([a,b].map(c=>c.step()));
        const polls=await Promise.all([a,b].map(c=>c.exchange(undefined,{capture:false})));assert.equal(polls[0].topologyRevision,1);assert.equal(polls[0].buffer,undefined);
        await compare('full');await compare('delta');
        await a.snapshot();await compare('full');await compare('delta');
        // Missing acknowledgement must recover with a full keyframe.
        a.deltaId=99999;await compare('full');
    }finally{await Promise.allSettled([a.close(),b.close()]);a.dispose();b.dispose();}
    assert.equal(a.deltaBuffer,null);
});

test('dense motion returns to recycled full buffers and periodically retries a base',async()=>{
    const {client}=openTestWorker();
    const moduleURL='data:text/javascript,'+encodeURIComponent(`export function configureSimulation(engine){const actants=Array.from({length:1000},(_,i)=>engine.createActant('Moving '+i));engine.fixedSystems.add(()=>{for(const a of actants)a.transform.setPosition(a.transform.position[0]+1,0,0);});return {actants};}`);
    try{
        await client.request('init',{moduleURL,startPaused:true});let state=await client.exchange(undefined,{delta:true});assert.equal(state.snapshotBaseReady,true);
        await client.step();state=await client.exchange(state.buffer,{delta:true});assert.equal(state.snapshotEncoding,'full');assert.equal(state.snapshotBaseReady,false);assert.equal(state.deltaWorkerBytes,0);
        for(let i=0;i<8;i++){
            const old=state.buffer;await client.step();state=await client.exchange(old,{delta:true});assert.equal(old.byteLength,0);assert.equal(state.snapshotBaseReady,false);assert.equal(state.deltaWorkerBytes,0);
        }
        await client.step();state=await client.exchange(state.buffer,{delta:true});assert.equal(state.snapshotBaseReady,true);assert.equal(state.snapshotEncoding,'full');
        state=await client.exchange(state.buffer,{delta:true});assert.equal(state.snapshotEncoding,'delta');assert.ok(state.wireBytes<state.snapshotLength/100);
    }finally{await client.close();}
});


test('sparse transport 1000 Actants compares 121 real Worker states bit for bit',async()=>{
    const {auditSnapshotTransport}=await import('../editor/public/audits/worker-scene-audit.js');
    const open=async(scene,{moduleURL,startPaused})=>{const {client}=openTestWorker();try{await client.request('init',{scene,moduleURL,startPaused});return client;}catch(error){client.dispose();throw error;}};
    const result=await auditSnapshotTransport(new URL('../editor/public/audits/worker-scene-fixture.js',import.meta.url).href,{open});
    assert.equal(result.maxBitDifferences,0);assert.equal(result.snapshots,121);assert.ok(result.reductionPercent>90);console.log('Snapshot A/B',JSON.stringify(result));
});

test('contiguous full bitmap word with partial final block preserves original wire layout',()=>{
    const base=new Uint32Array(2040),target=base.slice();for(let i=1024;i<target.length;i++)target[i]=(i*1234567)>>>0;
    const encoded=encodeSnapshotDelta(base.buffer,target.buffer),wire=new Uint32Array(encoded);
    assert.deepEqual(wire.subarray(0,2),Uint32Array.of(0,0xffffffff));assert.deepEqual(wire.subarray(2),target.subarray(1024));
    const before=base.slice();assert.throws(()=>applySnapshotDelta(base.buffer,encoded.slice(0,-4)),/payload/);assert.deepEqual(base,before);
    assert.deepEqual(applySnapshotDelta(base.buffer,encoded),target.buffer);
});
