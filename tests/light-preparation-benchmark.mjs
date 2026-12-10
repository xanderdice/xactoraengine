// CPU preparation with real World and Renderer, simulated queue and shadow registration.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const modules=await Promise.all(process.argv.slice(2).map(async root=>{
    const load=path=>import(pathToFileURL(resolve(root,path)));
    return {Renderer:(await load('src/renderer/renderer.js')).Renderer,World:(await load('src/core/world.js')).World};
}));
assert.equal(modules.length,2,'Pass baseline and candidate roots');
function fixture({Renderer,World},n,visible){
    const world=new World(),camera=world.createActant('cam');camera.addComponent('camera',{target:[0,0,1],far:100});
    for(let i=0;i<n;i++){
        const e=world.createActant('light'+i);e.transform.setPosition(visible||i%10===0?i%5:500,0,10);
        e.transform.setRotation(.1,i*.01,0);e.addComponent('light',{type:i%2?'spot':'point',color:[.2,.5,.8],intensity:i%11===0?0:2,range:2,castShadows:true});
    }
    const data=new ArrayBuffer(288),lightBuffer={},uploads={calls:0,bytes:0},r={clearColor:[0,0,0,1],environment:{enabled:false,background:false,prepare(){}},fog:{enabled:false},world,width:100,height:100,view:new Float32Array(16),proj:new Float32Array(16),vp:new Float32Array(16),cameraData:data,cameraF:new Float32Array(data),cameraU:new Uint32Array(data),lightData:new Float32Array(n*16),shadows:{begin(){},register(){return 1;}},stats:{},lightCulling:true,culling:true,lightBuffer,cameraBuffer:{},device:{queue:{writeBuffer(buffer,_offset,_data,_start,length){if(buffer===lightBuffer){uploads.calls++;uploads.bytes+=length*4;}}}}};
    return {r,uploads,run:()=>Renderer.prototype.updateCamera.call(r,camera)};
}
function stats(a){a.sort((x,y)=>x-y);return {p50:a[Math.floor(a.length/2)],p95:a[Math.ceil(a.length*.95)-1]};}
for(const visible of [false,true])for(const n of [100,1000,4000]){
    const f=modules.map(m=>fixture(m,n,visible)),times=[[],[]];
    for(let i=0;i<100;i++)for(const j of [i%2,1-i%2]){const t=performance.now();f[j].run();if(i>=20)times[j].push(performance.now()-t);}
    assert.deepEqual(f[0].r.cameraF,f[1].r.cameraF);assert.deepEqual(f[0].r.lightData,f[1].r.lightData);assert.deepEqual(f[0].r.stats,f[1].r.stats);
    console.log(JSON.stringify({n,visible,accepted:f[0].r.stats.localLights,base:stats(times[0]),candidate:stats(times[1]),uploads:f.map(v=>v.uploads)}));
}
