import test from 'node:test';
import assert from 'node:assert/strict';
import {Engine,createWorkerScenePresentation,decodeGaussianPLY,encodeGaussianStream,assetIdValid} from '../src/index.js';
import {World} from '../src/core/world.js';
import {ProjectResources} from '../src/assets/project-resources.js';
import {ResourcePolicy} from '../src/gpu/resource-policy.js';
import {GaussianSplatRenderer} from '../src/renderer/gaussian-splat.js';
import {gaussianFixture} from '../lab/gaussian-fixture.js';
import {sogFixture} from '../lab/sog-fixture.js';
import {proceduralSource} from '../lab/procedural-source.js';

const id='asset-00000000-0000-4000-8000-000000000055';
function deferred(){
    let resolve;
    const promise=new Promise(done=>{resolve=done;});
    return {promise,resolve};
}
function fixture(){
    const engine=new Engine();
    const renderer=engine.renderer={world:new World(),resourcePolicy:new ResourcePolicy({bytes:0},4)};
    const splats=renderer.splats=new GaussianSplatRenderer(renderer);
    splats.init=async()=>{}; // No GPU in Node. Keep actual registration, accounting and cleanup.
    return {engine,renderer,splats};
}
function idle({splats,renderer}){
    assert.equal(splats.imports.size,0);
    assert.equal(renderer.resourcePolicy.pendingImportBytes,0);
    assert.equal(renderer.resourcePolicy.pendingDecodedBytes,0);
}
test('loadSplat admits a Worker scene, protects live assets and rejects foreign and released handles',async()=>{
    const f=fixture(),{engine,renderer,splats}=f;
    const h=await engine.loadSplat(new File([gaussianFixture()],'Room.PLY'));
    assert.ok(assetIdValid(h.id));assert.equal(h.count,64);assert.equal(h.bytes,64*32);
    assert.deepEqual(h.component,{enabled:true,asset:h.id,sourceAxes:'3dgs'});
    const doc=await proceduralSource().readScene();
    doc.entities.cube.components={gaussianSplat:h.component};
    const opts={assets:new Map([[h.id,h]])};
    assert.throws(()=>createWorkerScenePresentation(fixture().renderer,doc,opts),/foreign/);
    const projection=createWorkerScenePresentation(renderer,doc,opts);
    engine._workerScene={projection};
    assert.throws(()=>h.destroy(),/Close the scene/);
    projection.dispose({gpuIdle:true});engine._workerScene=null;
    assert.equal(h.destroy(),true);assert.equal(h.destroy(),false);
    assert.equal(splats.sourceBytes,0);idle(f);
    const next=await engine.loadSplat(gaussianFixture(),{format:'ply',id:h.id,sourceAxes:'native'});
    assert.equal(next.component.sourceAxes,'native');assert.equal(h.destroy(),false);
    assert.throws(()=>createWorkerScenePresentation(renderer,doc,opts),/released/);
    assert.equal(next.destroy(),true);
});
test('loadSOG runs the ZIP parser and native raster interface, project loader shares the handle lifecycle',async t=>{
    const f=fixture(),{engine,splats}=f;
    const prior=Object.getOwnPropertyDescriptor(globalThis,'ImageDecoder');
    t.after(()=>{if(prior)Object.defineProperty(globalThis,'ImageDecoder',prior);else delete globalThis.ImageDecoder;});
    let reads=0,closed=0;
    globalThis.ImageDecoder=class{
        static isTypeSupported(type){return type==='image/webp';}
        decode(){
            const rgba=[[0,0,0,255],[0,0,0,255],[0,1,2,255],[128,128,128,255],[0,1,1,199]][reads++%5];
            return {image:{format:'RGBA',visibleRect:{width:8,height:8},copyTo(out){for(let i=0;i<out.length;i+=4)out.set(rgba,i);},close(){}}};
        }
        close(){closed++;}
    };
    const bytes=sogFixture(3);
    const h=await engine.loadSOG(bytes.buffer,{id});
    assert.equal(h.format,'sog');assert.equal(h.count,64);assert.equal(closed,5);h.destroy();
    const resources=new ProjectResources(engine,new Map(),async()=>({path:'cafe.sog',blob:new Blob([bytes])}));
    const item=await resources.load(id);
    assert.equal(await resources.load(id),item);assert.equal(reads,10);assert.equal(closed,10);
    assert.equal(resources.assets.get(id),item);resources.dispose();assert.equal(splats.sourceBytes,0);idle(f);
});
test('loadSplat URL fallback consumes a single response and infers format without query parameters',async t=>{
    const f=fixture(),bytes=gaussianFixture(),calls=[];
    t.mock.method(globalThis,'fetch',async(url,options)=>{calls.push(options);return new Response(bytes);});
    const h=await f.engine.loadSplat(new URL('https://example.test/cloud.PLY?token=1#data'));
    assert.equal(calls.length,1);assert.equal(h.format,'ply');h.destroy();idle(f);
});
test('loadSplat rejects concurrent duplicate IDs, abort and registration failure roll back reservations',async()=>{
    const f=fixture(),{engine,splats}=f,bytes=gaussianFixture();
    const controller=new AbortController(),first=engine.loadSplat(bytes,{id,format:'ply',signal:controller.signal});
    await assert.rejects(engine.loadSplat(bytes,{id,format:'ply'}),/Duplicate/);
    controller.abort();await assert.rejects(first,{name:'AbortError'});idle(f);
    splats.init=async()=>{throw Error('Pipeline failure');};
    await assert.rejects(engine.loadSplat(bytes,{id,format:'ply'}),/Pipeline failure/);
    await assert.rejects(engine.loadSOG(bytes),/ZIP/);
    await assert.rejects(engine.loadSplat(bytes),/format/);
    await assert.rejects(engine.loadSplat(bytes,{id:'invalid',format:'ply'}),/Invalid Gaussian/);
    await assert.rejects(new Engine().loadSOG(bytes),/initialized/);
    assert.equal(splats.assets.size,0);idle(f);
});
test('XGS view offsets, cancellation and page retirement do not retain late reads',async()=>{
    const f=fixture(),{engine,splats}=f;
    const xgs=await encodeGaussianStream(await decodeGaussianPLY(gaussianFixture())).arrayBuffer();
    const backing=new Uint8Array(xgs.byteLength+413);backing.set(new Uint8Array(xgs),7);
    const h=await engine.loadSplat(new DataView(backing.buffer,7,xgs.byteLength),{format:'xgs'});
    const asset=splats.assets.get(h.id),page=asset.pages[0];
    assert.equal(h.bytes,xgs.byteLength+44);
    assert.equal((await asset.readPage(page,page.levels[0])).length,64*8);
    const result=deferred();asset.readPage=()=>result.promise;
    splats.pageData(asset,page,0);assert.equal(splats.pending.size,1);
    h.destroy();result.resolve(new Uint32Array(512));await result.promise;
    assert.equal(splats.pending.size,0);assert.equal(splats.sourceBytes,0);idle(f);
});
test('Concurrent imports recheck remaining source budget at publication',async()=>{
    const f=fixture(),{engine,splats,renderer}=f,bytes=gaussianFixture();
    const ready=deferred();let n=0;
    splats.init=async()=>{if(++n===2){renderer.resourcePolicy.plan.trackedTarget=64*32*4;ready.resolve();}await ready.promise;};
    const results=await Promise.allSettled([1,2].map(()=>engine.loadSplat(bytes,{format:'ply'})));
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
    assert.match(results.find(r=>r.status==='rejected').reason.message,/source budget/);
    assert.equal(splats.sourceBytes,2048);splats.dispose();idle(f);
});
test('Engine cancellation and malformed format never publish an asset',async()=>{
    const f=fixture(),{engine,splats}=f;
    const bytes=gaussianFixture();
    await assert.rejects(engine.loadSplat(bytes,{format:'invalid.ply'}),/format/);
    const pending=engine.loadSplat(new Blob([bytes]),{format:'PLY'});
    splats.abortImports(Error('device lost'));
    await assert.rejects(pending,/device lost/);
    assert.equal(splats.assets.size,0);idle(f);
});
test('SOG v2 restores each omitted WXYZ quaternion component in packed XYZW order',async()=>{
    const {decodeGaussianSOG}=await import('../src/assets/gaussian-sog.js');
    const {packSplatRotation}=await import('../src/assets/gaussian-splat.js');
    const bytes=sogFixture(2);
    for(let mode=0;mode<4;mode++){
        let plane=0;
        const asset=await decodeGaussianSOG({size:bytes.length,read:async(a,b)=>bytes.slice(a,b)},{
            decodeRGBA:async()=>{
                const data=new Uint8Array(256);
                const pixel=[[0,0,0,255],[0,0,0,255],[0,1,2,255],[101,140,178,252+mode],[0,1,1,243]][plane++];
                for(let i=0;i<data.length;i+=4)data.set(pixel,i);
                return data;
            }
        });
        const q=[101,140,178].map(x=>(x/255-.5)*Math.SQRT2);
        q.splice(mode,0,Math.sqrt(1-q.reduce((sum,v)=>sum+v*v,0)));
        assert.equal(asset.pages[0].levels[0][5],packSplatRotation(q[1],q[2],q[3],q[0])>>>0);
    }
});
