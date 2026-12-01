import test from 'node:test';
import assert from 'node:assert/strict';
import {AudioSystem} from '../src/audio/audio.js';
import {World} from '../src/core/world.js';
import {ResourcePolicy} from '../src/gpu/resource-policy.js';

const param = () => ({value:1});
const buffer = (length=100,numberOfChannels=1) => ({length,numberOfChannels});
class Node {
    constructor(){this.outputs=[];this.gain=param();this.positionX=param();this.positionY=param();this.positionZ=param();}
    connect(node){this.outputs.push(node);}
    disconnect(){this.outputs.length=0;}
    start(){if(this.fail)throw Error('start failed');}
    stop(){this.stopped=true;}
}
function fixture(t, tier=2){
    const world=new World(), policy=new ResourcePolicy({bytes:0,optionalLODBytes:0},tier);
    const audio=new AudioSystem(world,policy);
    class Context {
        constructor(){this.state='suspended';this.destination=new Node();}
        async resume(){this.state='running';}
        createGain(){return new Node();}
        createPanner(){return new Node();}
        createBufferSource(){const node=new Node();node.fail=this.fail;return node;}
        async close(){this.state='closed';this.closes=(this.closes??0)+1;}
    }
    const saved=globalThis.AudioContext;globalThis.AudioContext=Context;
    t.after(async()=>{await audio.dispose();globalThis.AudioContext=saved;});
    const actant=(props={})=>{const e=world.createActant();e.addComponent('audioSource',props);return e;};
    return {audio,actant};
}
test('audio mixer shares lazy bus gain, isolates master and routes spatial voices',async t=>{
    const {audio,actant}=fixture(t);await audio.unlock();assert.equal(audio.buses.size,1);
    const a=actant({bus:'music',spatial:false}), b=actant({bus:'music'}), c=actant();
    const va=audio.play(a,buffer()),vb=audio.play(b,buffer()),vc=audio.play(c,buffer());
    const music=audio.buses.get('music');assert.equal(va.gain.outputs[0],music);assert.equal(vb.panner.outputs[0],music);assert.equal(vc.panner.outputs[0],audio.master);
    audio.setBusVolume('music',.25);assert.equal(music.gain.value,.25);assert.equal(audio.master.gain.value,1);
    assert.throws(()=>audio.setBusVolume('unknown',.5));assert.throws(()=>audio.setBusVolume('music',NaN));
});
test('audio admission limits voices and permits replacing an existing voice',async t=>{
    const {audio,actant}=fixture(t);await audio.unlock();assert.equal(audio.voiceLimit,16);
    const entities=Array.from({length:16},()=>actant({spatial:false}));for(const e of entities)audio.play(e,buffer());
    assert.throws(()=>audio.play(actant(),buffer()),/budget/);const a=entities[0],previous=audio.active.get(a);
    audio.play(a,buffer());assert.equal(audio.active.size,16);assert.equal(previous.source.outputs.length,0);assert.equal(previous.source.stopped,true);
    audio.stop(a);audio.play(actant(),buffer());assert.equal(audio.active.size,16);
    assert.equal(new ResourcePolicy({},4).audioVoiceBudget(),32);assert.equal(new ResourcePolicy({},8).audioVoiceBudget(),64);
});
test('audio failed start preserves old voice; natural end, disable and dispose release graph',async t=>{
    const {audio,actant}=fixture(t);const ctx=await audio.unlock(), a=actant(), b=actant();const va=audio.play(a,buffer()), vb=audio.play(b,buffer());
    ctx.fail=true;assert.throws(()=>audio.play(a,buffer()),/start failed/);assert.equal(audio.active.get(a),va);ctx.fail=false;
    vb.source.onended();assert.equal(audio.active.has(b),false);assert.equal(vb.panner.outputs.length,0);
    a.setEnabled(false);audio.update();assert.equal(audio.active.size,0);assert.equal(va.source.outputs.length,0);assert.equal(va.gain.outputs.length,0);assert.equal(va.panner.outputs.length,0);
    const p=audio.dispose();assert.equal(p,audio.dispose());await p;assert.equal(ctx.closes,1);assert.equal(audio.buses.size,0);await assert.rejects(audio.unlock(),/disposed/);
});
test('audio unlock resumed after disposal rejects without reopening context',async t=>{
    const {audio}=fixture(t);const ctx=await audio.unlock();let finish;
    ctx.resume=()=>new Promise(resolve=>{finish=resolve;});
    const pending=audio.unlock();await audio.dispose();finish();await assert.rejects(pending,/disposed/);
    assert.equal(audio.context,null);assert.equal(ctx.closes,1);
});

test('Unity world axes map to Web Audio right-handed boundary',async t=>{
 const {audio,actant}=fixture(t),ctx=await audio.unlock();ctx.listener=Object.fromEntries(['position','forward','up'].flatMap(k=>['X','Y','Z'].map(a=>[k+a,param()])));
 const l=audio.world.createActant();l.addComponent('audioListener');l.transform.setPosition(1,2,3);const e=actant();e.transform.setPosition(2,3,4);const v=audio.play(e,buffer());audio.update();
 assert.equal(ctx.listener.positionZ.value,-3);assert.equal(ctx.listener.forwardZ.value,-1);assert.equal(v.panner.positionX.value,2);assert.equal(v.panner.positionY.value,3);assert.equal(v.panner.positionZ.value,-4);
 l.transform.setRotation(0,Math.PI/2,0);audio.update();assert.ok(Math.abs(ctx.listener.forwardX.value-1)<1e-6);
});

test('floating origin preserves explicit camera and audio listener targets and spatial orientation',async t=>{
    const {audio}=fixture(t),ctx=await audio.unlock();
    ctx.listener=Object.fromEntries(['position','forward','up'].flatMap(k=>['X','Y','Z'].map(a=>[k+a,param()])));
    const listener=audio.world.createActant();listener.transform.setPosition(100,2,200);
    listener.addComponent('audioListener',{target:[101,2,204]});
    listener.addComponent('camera',{target:[101,2,204]});
    audio.update();const before=['forwardX','forwardY','forwardZ'].map(k=>ctx.listener[k].value);
    audio.world.rebaseOrigin(100,200);audio.update();
    assert.deepEqual(listener.getComponent('audioListener').target,[1,2,4]);
    assert.deepEqual(listener.getComponent('camera').target,[1,2,4]);
    assert.deepEqual(['forwardX','forwardY','forwardZ'].map(k=>ctx.listener[k].value),before);
    assert.equal(ctx.listener.positionX.value,0);assert.equal(ctx.listener.positionZ.value,-0);
});

test('changing a persistent clip releases the previous active voice on the existing update pass',async t=>{
    const {audio,actant}=fixture(t);await audio.unlock();const e=actant({clip:'asset-one'}),voice=audio.play(e,buffer());
    e.updateComponent('audioSource',{clip:'asset-two'});audio.update();assert.equal(audio.active.size,0);assert.equal(voice.source.stopped,true);
});

test('PCM admission counts shared buffers once and enforces the aggregate limit before allocating nodes', async t => {
    const {audio,actant}=fixture(t);
    const ctx=await audio.unlock(), budget=audio.pcmBudget;
    assert.equal(budget,48*1024*1024);
    const clip=buffer(budget/8), half=buffer(budget/8);
    const a=actant(), b=actant(), c=actant();
    audio.play(a,clip);audio.play(b,clip);
    assert.equal(audio.activePCMBytes,budget/2);
    audio.play(c,half);
    assert.equal(audio.activePCMBytes,budget);
    let allocations=0;
    const create=ctx.createBufferSource.bind(ctx);
    ctx.createBufferSource=()=>{allocations++;return create();};
    const old=audio.active.get(a);
    assert.throws(()=>audio.play(a,buffer(1)),/aggregate decoded budget/);
    assert.throws(()=>audio.play(actant(),buffer(1)),/aggregate decoded budget/);
    assert.equal(allocations,0);assert.equal(audio.active.get(a),old);
    assert.equal(audio.activePCMBytes,budget);
    audio.stop(a);assert.equal(audio.activePCMBytes,budget); // b still uses clip
    audio.stop(b);assert.equal(audio.activePCMBytes,budget/2);
    audio.play(c,buffer(budget/4)); // replacement can use entire budget
    assert.equal(audio.activePCMBytes,budget);
    audio.active.get(c).source.onended();assert.equal(audio.activePCMBytes,0);
});

test('PCM accounting preserves old buffer on failed start and releases on destroy, clip change and dispose',async t=>{
    const {audio,actant}=fixture(t), ctx=await audio.unlock(), a=actant({clip:'old'}),b=actant();
    const first=buffer(300,2), next=buffer(600,2);
    const v=audio.play(a,first);audio.play(b,first);
    assert.equal(audio.activePCMBytes,2400);
    ctx.fail=true;assert.throws(()=>audio.play(a,next),/start failed/);
    assert.equal(audio.active.get(a),v);assert.equal(audio.activePCMBytes,2400);
    ctx.fail=false;audio.play(a,next);assert.equal(audio.activePCMBytes,7200);
    b.destroy();audio.update();assert.equal(audio.activePCMBytes,4800);
    a.updateComponent('audioSource',{clip:'new'});audio.update();assert.equal(audio.activePCMBytes,0);
    audio.play(a,next);await audio.dispose();assert.equal(audio.activePCMBytes,0);
});

test('PCM budget follows existing profiles and rejects invalid buffers or oversized single clips',async t=>{
    const {audio,actant}=fixture(t), ctx=await audio.unlock(), a=actant();
    const old=audio.play(a,buffer());
    for(const invalid of [null,{},buffer(0),buffer(1,0),buffer(NaN),buffer(1.5),buffer(Number.MAX_SAFE_INTEGER,2)]) {
        assert.throws(()=>audio.play(a,invalid),/Invalid audio buffer/);
    }
    assert.throws(()=>audio.play(a,buffer(audio.pcmBudget/4+1)),/aggregate decoded budget/);
    assert.equal(audio.active.get(a),old);assert.equal(audio.activePCMBytes,400);
    audio.resourcePolicy.configure('balanced');assert.equal(audio.pcmBudget,64*1024*1024);
    audio.play(a,buffer(audio.pcmBudget/4));
    audio.resourcePolicy.configure('performance');assert.equal(audio.pcmBudget,48*1024*1024);
    assert.equal(audio.activePCMBytes,64*1024*1024); // no unsolicited eviction
    assert.throws(()=>audio.play(actant(),buffer()),/aggregate decoded budget/);
    audio.play(a,buffer());assert.equal(audio.activePCMBytes,400);
    assert.equal(new AudioSystem(audio.world).pcmBudget,128*1024*1024);
    assert.equal(ctx.state,'running');
});
