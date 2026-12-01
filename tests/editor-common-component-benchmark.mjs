// Compare identical authoring work with repeated versus shared registry validation.
// No DOM, scene serialization, GPU or disk. Each case alternates both paths.
import assert from 'node:assert/strict';
import { World } from '../src/core/world.js';
import { validateSceneComponent } from '../src/core/scene.js';
import { patchCommonComponent } from '../editor/inspector.js';
for(const [count,assetCount] of [[100,100],[1000,1000],[1000,10000]]){
    let scans=0;
    class Registry extends Map{[Symbol.iterator](){scans++;return super[Symbol.iterator]();}}
    const assets=new Registry(Array.from({length:assetCount},(_,i)=>['asset'+i,{}]));
    const world=new World(),entities=Array.from({length:count},()=>{const e=world.createActant();e.addComponent('light',{type:'point',intensity:1});return e;});
    const context={assets};
    function repeated(value){
        const checked=entities.map(e=>validateSceneComponent('light',{...e.getComponent('light'),intensity:value},context).intensity);
        entities.forEach((e,i)=>e.updateComponent('light',{intensity:checked[i]}));
    }
    const shared=value=>patchCommonComponent(entities,'light','intensity',value,context);
    const before=[],after=[];
    for(let i=0;i<15;i++)for(const [fn,times,expected] of (i%2?[[shared,after,1],[repeated,before,count]]:[[repeated,before,count],[shared,after,1]])){
        scans=0;const start=performance.now();fn(i+2);const elapsed=performance.now()-start;
        assert.equal(scans,expected);assert.ok(entities.every(e=>e.getComponent('light').intensity===i+2));
        if(i>=3)times.push(elapsed);
    }
    const summary=times=>{times.sort((a,b)=>a-b);return {p50:times[Math.ceil(times.length*.5)-1],p95:times[Math.ceil(times.length*.95)-1]};};
    console.log(JSON.stringify({count,assetCount,samples:before.length,before:summary(before),after:summary(after),scansBefore:count,scansAfter:1}));
}
