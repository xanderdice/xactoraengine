import {readFileSync} from 'node:fs';
import {parseGLB,primitiveGeometry} from '../src/assets/glb.js';
import {geometryBounds} from '../src/renderer/geometry.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneSettings,applySceneSettings} from '../src/core/scene-settings.js';
import {gameSettings,runtimeFieldValue} from '../src/assets/project-settings.js';
import {VisualStreaming} from '../src/streaming/visual.js';
import {cellSize,gridIndex,resolveChunkSize} from '../src/streaming/world-grid.js';
import {blocked,occlusionPlan,readBake} from '../src/renderer/visibility-cells.js';
import {OcclusionManager,pyramidLayout} from '../src/renderer/occlusion.js';
import {occluderFlag} from '../src/renderer/material-policy.js';
import {perspective,matrixScaleBound} from '../src/core/math.js';

function fixture(options={}){
    const writes=[];
    const r={world:{origin:[0,0,0]},device:{queue:{writeBuffer:(b,offset,words,start=0,length=words.length-start)=>writes.push([b,offset,...words.slice(start,start+length)])}},
        cameraF:new Float32Array(44),proj:perspective(Math.PI/3,16/9,.1,50),renderSerial:0,stats:{instances:26}};
    const batch=(name,count,z,size)=>{
        const mesh={solidBox:true},items=[],data=new Float32Array(count*28);
        for(let i=0;i<count;i++){
            items.push({mesh,material:{},mobility:'static'});
            const j=i*28;
            data[j]=data[j+5]=size;data[j+10]=Math.min(1,size);data[j+14]=z;data[j+15]=1;
            data[j+22]=z;data[j+23]=size*.87;data[j+25]=2;
        }
        return {mesh,items,data,visible:name,capacity:count,material:{},occluderCount:count};
    };
    const wall=batch('wall',1,6,12),targets=batch('targets',25,16,.25);
    r.opaqueBatches=[wall,targets];r.batches=new Map([[1,wall],[2,targets]]);
    const o=new OcclusionManager(r),s=sceneSettings({occlusion:{persistentCache:false,...options}});
    o.configure(s.occlusion,s.world,64);
    const update=(x=0,y=0,z=-4)=>{
        r.cameraF.set([x,y,z],16);
        const cell=o.cells.update(occlusionPlan(o.settings));
        if(o.selection!==cell)o.select(cell);
        return o.selectedRejects;
    };
    return {r,o,wall,targets,writes,update};
}

test('world grid inherits project size, floors negative coordinates and reconfigures a registered source',()=>{
    const p=gameSettings({worldChunkSize:128}),r={projectChunkSize:runtimeFieldValue(p,'worldChunkSize')};
    const visual=new VisualStreaming(r,{origin:[0,0,0]});
    visual.configure({source:()=>[]});
    assert.equal(visual.chunkSize,128);
    const world=sceneSettings({world:{worldChunkSize:32}}).world;
    visual.applyWorld(world,32);assert.equal(visual.chunkSize,32);
    assert.equal(cellSize(world,32),4);assert.equal(gridIndex(-.5,32),-1);
    visual.applyWorld({...world,streaming:'disabled'},32);assert.equal(visual.enabled,false);
    visual.applyWorld(world,32);assert.equal(visual.enabled,true);visual.disable();
    assert.throws(()=>gameSettings({worldChunkSize:0}));
    assert.throws(()=>sceneSettings({world:{maxSubdivisionDepth:9}}));
    assert.throws(()=>sceneSettings({occlusion:{mode:'always'}}));
    assert.throws(()=>sceneSettings({occlusion:{depthReduction:3}}));
    assert.equal(applySceneSettings({},{}).world.worldChunkSize,0);
});

test('whole-cell proof rejects peeking at edges, crossing geometry and near clipping',()=>{
    const wall=[-3,-3,5,3,3,6],target=[-1,-1,10,1,1,12];
    assert.ok(blocked([-1,-1,0,1,1,1],wall,target,.2));
    assert.ok(!blocked([-1,-1,0,7,1,1],wall,target,.2));
    assert.ok(!blocked([-1,-1,0,1,1,4.9],wall,target,.2));
    assert.ok(!blocked([-1,-1,0,1,1,1],wall,[-1,-1,4,1,1,12],.2));
    assert.ok(blocked([-1,-1,12,1,1,13],wall,[-1,-1,0,1,1,1],.2));
});

test('hybrid cache hit survives direction changes, masks cross word boundaries, moving wall invalidates',()=>{
    const {o,update,targets,writes,wall}=fixture();
    assert.equal(update(),25);assert.equal(o.omitted,1);
    assert.deepEqual(writes.find(row=>row[0]==='targets'),['targets',100,0xaaaaaaaa,0x2aaaa]);
    assert.equal(update(1,1,-3),25);assert.equal(writes.length,2);
    assert.equal(update(40),0);assert.equal(update(),25);assert.equal(o.cells.hits,1);
    wall.data[14]=wall.data[22]=26;o.cells.invalidate();
    assert.equal(update(),0);assert.equal(targets.cellHidden,false);
    assert.equal(targets.cellBits[0]&0xaaaaaaaa,0);
});

test('bake is portable, bounded, and revalidates external or stale pairs before rejection',async()=>{
    const f=fixture();f.update();
    const result=await f.o.bake({maxCells:1});
    assert.equal(result.partial,true);assert.equal(result.covered,1);
    const baked=fixture({mode:'baked',bake:result.data});
    assert.equal(baked.update(),25);assert.equal(baked.update(40),0);
    baked.wall.data[1]=.1;baked.o.cells.invalidate();assert.equal(baked.update(),0);
    const stale=fixture({mode:'baked',bake:result.data});
    stale.targets.items[1].occlusionCull=false;
    assert.equal(stale.update(),24);
    const changed=fixture({mode:'baked',bake:result.data});
    changed.o.configure(changed.o.settings,changed.o.world,128);
    assert.equal(changed.update(),0);
    assert.throws(()=>readBake('{"version":1,"size":4,"rows":[[0,0,0,2]]}'));
    assert.throws(()=>readBake(' '.repeat(524289)));
});

test('realtime, automatic opt-out, dynamic objects and runtime cache controls remain independent',()=>{
    assert.equal(fixture({mode:'realtime'}).update(),0);
    assert.equal(fixture({automaticOccluders:false}).update(),0);
    assert.equal(fixture({runtimeCache:false}).update(),0);
    const f=fixture();f.targets.items[0].mobility='dynamic';
    assert.equal(f.update(),24);
    f.o.clearRuntime();assert.equal(f.o.cells.runtime.size,0);
    for(let i=0;i<500;i++)f.o.cells.put(String(i),[i,0,0,...Array(256).fill(0)]);
    assert.ok(f.o.cells.bytes<=512*1024);
    assert.ok(f.o.cells.runtime.size<500);
});

test('rigid GLB uses triangle depth only, never an AABB proof, with profile and budget controls',()=>{
    const mesh={rigidGLB:true},material={alphaMode:'opaque'};
    assert.equal(occluderFlag({mesh,material}),3);
    assert.equal(occluderFlag({mesh,material,mobility:'dynamic'}),0);
    assert.equal(occluderFlag({mesh,material:{alphaMode:'mask'}}),0);
    const f=fixture({processing:'manual',maxOccluders:1});
    f.wall.mesh.solidBox=false;f.wall.data[25]=3;
    assert.equal(f.update(),0);assert.equal(f.o.sources,1);
    const settings=sceneSettings().occlusion;
    assert.equal(occlusionPlan(settings,{plan:{animationPreset:'performance'}}).depthReduction,4);
    assert.ok(pyramidLayout(1920,1080,4).bytes<pyramidLayout(1920,1080,2).bytes);
    const pressure=occlusionPlan(settings,{plan:{animationPreset:'balanced'}},4);
    assert.equal(pressure.depthReduction,8);
    assert.ok(pressure.maxOccluders<=16);
    assert.equal(occlusionPlan({...settings,adaptiveBudget:false},{plan:{animationPreset:'balanced'}},4).depthReduction,2);
});

test('adaptive comparison only acts on completed GPU timestamps and rechecks after cooldown',()=>{
    const {r,o}=fixture();r.profiler={supported:true};r.stats.instances=200;
    o.adapt(false);
    for(let i=0;i<6;i++){
        r.renderSerial=o.trial.next;
        const on=o.adapt(false);assert.equal(on,i%2===0);
        r.profiler.sample={frame:r.renderSerial,gpuMs:on?4:2};
        r.renderSerial++;o.adapt(false);
    }
    assert.equal(o.trial.result.savedPercent,-100);
    assert.equal(o.adapt(false),false);
    r.renderSerial=o.trial.next;assert.equal(o.adapt(false),true);
});

test('fully proven batches skip the pyramid, preserve mask on reuse and restore geometry on a miss',()=>{
    globalThis.GPUTextureUsage={TEXTURE_BINDING:1,STORAGE_BINDING:2};globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2};
    const {o,r,writes}=fixture();
    Object.assign(r,{depth:{},width:320,height:180,culling:true,vp:new Float32Array(16)});
    o.resources={texture:()=>({createView:()=>({})}),buffer:()=>({}),release(){}};
    o.base=o.reduce={getBindGroupLayout:()=>({})};o.device.createBindGroup=d=>d;
    o.device.queue.writeBuffer=(b,offset,words)=>writes.push([b,offset,words.byteLength]);
    r.cameraF[18]=-4;o.prepare();
    assert.equal(o.stats().cellRejected,25);assert.equal(o.skippedDraws,1);
    assert.equal(o.depthEnabled,false);assert.equal(o.dirty,false);
    const count=writes.length;o.prepare();assert.equal(writes.length,count);
    r.cameraF[16]=12;o.prepare();assert.equal(o.skippedDraws,0);assert.equal(o.depthEnabled,true);
    assert.equal(o.dirty,true);assert.equal(o.u[2]>>16,1);
    o.enabled=false;o.prepare();assert.equal(o.active,false);assert.equal(o.texture,null);
});

test('persistent records survive reopening and never suppress moved geometry or a new grid',()=>{
    const storage=new Map(),original=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
        getItem:key=>storage.get(key),setItem:(key,text)=>storage.set(key,text),removeItem:key=>storage.delete(key)
    }});
    try{
        const open=()=>{
            const f=fixture({persistentCache:true});f.o.setScene('scene');
            f.o.configure(f.o.settings,f.o.world,64);
            return f;
        };
        const a=open();a.update();a.o.cells.flush();assert.equal(storage.size,1);
        const b=open();assert.equal(b.o.cells.runtime.size,1);
        b.wall.data[12]=b.wall.data[20]=50;assert.equal(b.update(),0);
        b.o.configure(b.o.settings,b.o.world,32);assert.equal(b.o.cells.runtime.size,0);
        b.o.clearRuntime();assert.equal(storage.size,0);
    }finally{
        if(original)Object.defineProperty(globalThis,'localStorage',original);else delete globalThis.localStorage;
    }
});

test('adaptive grid stays coarse outdoors, separates floors and retains global addresses after a rebase',()=>{
    const f=fixture();f.update();assert.equal(f.o.snapshot().size,4);
    f.update(640);assert.equal(f.o.snapshot().size,64);
    f.update(0,16);assert.equal(f.o.snapshot().cell[1],16);
    f.r.world.origin=[640,0,0];f.update(-640);assert.equal(f.o.cells.current.x,0);
});

test('LOD-capable GLB only enters the prepass within the conservative original-mesh range',()=>{
    const f=fixture();f.wall.mesh.solidBox=false;f.wall.data[25]=3;
    f.wall.lod={fullRange:8,spec:{distanceMode:true}};
    f.update();assert.equal(f.wall.depthCount,0);
    f.wall.lod.fullRange=30;f.o.cells.invalidate();f.update();assert.equal(f.wall.depthCount,1);
});

test('chunk resolution shares scene, project and default precedence',()=>{
    assert.equal(resolveChunkSize({worldChunkSize:32},128),32);
    assert.equal(resolveChunkSize({worldChunkSize:0},128),128);
    assert.equal(resolveChunkSize({worldChunkSize:0}),64);
});
test('streaming visibility hints reject nonfinite or inverted bounds',()=>{
    const {o,update}=fixture();update();
    const cells=o.cells,eye=[0,0,-4];
    const bounds={low:[0,0,16],high:[0,0,16]};
    assert.equal(cells.containsHiddenBounds(eye,bounds),true);
    assert.equal(cells.containsHiddenBounds([NaN,0,-4],bounds),false);
    assert.equal(cells.containsHiddenBounds(eye,{...bounds,low:[NaN,0,16]}),false);
    assert.equal(cells.containsHiddenBounds(eye,{...bounds,low:[.1,0,16]}),false);
});

test('an explicit depth source survives adaptive off frames even outside the static index',()=>{
    const {o,r,wall,update}=fixture({mode:'realtime',automaticOccluders:false});
    wall.items[0].mobility='dynamic';
    wall.data[25]=1;
    wall.explicitDepth=1;
    r.profiler={supported:true};
    r.stats.instances=100;
    update();
    assert.equal(o.sources,1);
    o.adapt(false);
    r.renderSerial=30;
    assert.equal(o.adapt(false),true);
    r.profiler.sample={frame:30,gpuMs:2};
    r.renderSerial=31;
    o.adapt(false);
    r.renderSerial=46;
    assert.equal(o.adapt(false),true);
    assert.equal(o.trial,null);
});

test('a partial previous proof cannot prevent discovery of newly hidden targets',()=>{
    const {o,targets,update}=fixture();
    targets.data[12]=targets.data[20]=30;
    assert.equal(update(),24);
    targets.data[12]=targets.data[20]=0;
    o.cells.invalidate();
    assert.equal(update(),25);
    assert.equal(targets.cellHidden,true);
    assert.equal(update(20),0);
    assert.equal(targets.cellHidden,false);
    assert.equal(update(),25);
});

test('hybrid mode completes partial baked coverage while baked-only keeps the authored limit',()=>{
    const bake=JSON.stringify({version:1,size:4,chunkSize:64,rows:[[0,0,-1,1,0]]});
    assert.equal(fixture({mode:'baked',bake}).update(),1);
    assert.equal(fixture({mode:'hybrid',bake}).update(),25);
});

test('camera movement clears and restores target bits in the explicit wall batch',()=>{
    const {r,o,wall,targets,update}=fixture({automaticOccluders:false});
    const packed=new Float32Array(26*28);
    packed.set(wall.data);
    packed[25]=1;
    packed.set(targets.data,28);
    wall.data=packed;
    wall.capacity=26;
    wall.items.push(...targets.items);
    wall.explicitDepth=1;
    r.opaqueBatches=[wall];
    r.batches.delete(2);
    for(const [x,hidden] of [[17,0],[0,25],[17,0],[0,25]]){
        assert.equal(update(x),hidden);
        assert.equal(o.sources,1);
        assert.equal(wall.cellHidden,false);
        for(let i=0;i<26;i++){
            const bits=wall.cellBits[i>>>4]>>>((i&15)*2);
            assert.equal(bits&2,i>0&&hidden?2:0);
        }
    }
});

test('a rigid GLB with a distant pivot is culled only while its mesh is behind the box',()=>{
    const {o,targets,update}=fixture();
    targets.mesh.solidBox=false;
    targets.mesh.rigidGLB=true;
    targets.mesh.bounds={low:[-41,-1,-1],high:[-39,1,1]};
    for(let i=0;i<25;i++){
        const d=targets.data,j=i*28;
        d[j]=d[j+5]=d[j+10]=1;
        d[j+12]=d[j+20]=40;
        d[j+23]=42;
        d[j+25]=3;
    }
    assert.equal(update(),25);
    assert.equal(update(17),0);
    assert.equal(update(),25);
    targets.data[12]=targets.data[20]=65;
    o.cells.invalidate();
    assert.equal(update(),24);
    targets.lod={spec:{meshes:[targets.mesh,{bounds:{low:[-1,-1,-1],high:[1,1,1]}}]}};
    o.cells.invalidate();
    assert.equal(update(),0);
});

test('project GLB bounds cover 1M instanced triangles and stay separate from mask words',()=>{
    const asset=parseGLB(new Uint8Array(readFileSync(new URL('../editor/public/audits/assets/lod-sample.glb',import.meta.url))));
    const geometry=primitiveGeometry(asset,asset.json.meshes[0].primitives[0]);
    const {targets,update,writes,o}=fixture({automaticOccluders:false});
    const wall=o.r.opaqueBatches[0];
    wall.data[25]=1;
    wall.explicitDepth=1;
    const mesh=targets.mesh={rigidGLB:true,bounds:geometryBounds(geometry)};
    const count=676;
    assert.equal(count*geometry.indices.length/3,1038336);
    targets.capacity=1024;
    targets.items=[];
    const d=targets.data=new Float32Array(28*targets.capacity);
    for(let i=0;i<count;i++){
        targets.items.push({mesh,mobility:'static'});
        const j=i*28;
        d[j]=14;d[j+5]=d[j+10]=.05;d[j+15]=1;
        d[j+13]=d[j+21]=(i%26-12.5)*.1;
        d[j+14]=d[j+22]=16+Math.floor(i/26)*.1;
        d[j+23]=14*geometry.radius;d[j+25]=3;
    }
    assert.equal(update(),count);
    const offset=(count+Math.ceil(count/16))*4;
    const uploads=()=>writes.filter(([name,at])=>name==='targets'&&at===offset);
    assert.deepEqual(uploads(),[['targets',offset,-.5,-.5,-.5,.5,.5,.5]]);
    assert.equal(update(30),0);
    assert.equal(update(),count);
    assert.equal(uploads().length,1);
    targets.lod={spec:{impostor:true,meshes:[mesh]}};
    o.cells.invalidate();
    assert.equal(update(),186);
    assert.equal(targets.gpuBounds,null);
});

test('mixed GLB batch skips proven targets in depth and restores them after a cell change',()=>{
    const {o,wall,targets,update}=fixture({processing:'manual',maxOccluders:64,minCoverage:0});
    wall.data[25]=wall.explicitDepth=1;
    Object.assign(targets.mesh,{solidBox:false,rigidGLB:true,bounds:{low:[-.5,-.5,-.5],high:[.5,.5,.5]}});
    for(let i=0;i<25;i++){
        const d=targets.data,j=i*28;
        d[j]=d[j+5]=d[j+10]=4;
        d[j+23]=3.47;
        d[j+25]=3;
    }
    targets.data[12]=targets.data[20]=15;
    for(const x of [0,32,0]){
        const hidden=x===0?24:0;
        assert.equal(update(x),hidden);
        assert.equal(targets.depthCount,25-hidden);
        assert.equal(o.sources,26-hidden);
        assert.equal(targets.cellHidden,false);
        const view=o.snapshot();
        assert.equal(view.objects.filter(item=>item.source).length,26-hidden);
        for(let i=0;i<25;i++){
            const bits=(targets.cellBits[i>>>4]>>>((i&15)*2))&3;
            assert.equal(bits,hidden&&i?2:1);
        }
    }
    assert.equal(o.cells.hits,1);
});

test('packed GLB bounds handle a nonzero matrix offset, reflection and shear',()=>{
    const {o,targets,update}=fixture();
    Object.assign(targets.mesh,{solidBox:false,rigidGLB:true,bounds:{low:[-1,-2,-3],high:[2,1,4]}});
    const d=targets.data,j=28;
    d[j]=-2;d[j+4]=.5;d[j+5]=3;d[j+10]=1;
    d[j+12]=d[j+20]=1;
    d[j+23]=10;
    update();
    const margin=.001+.00002*(1+16+10);
    assert.deepEqual(o.cells.items[2].target,[-4-margin,-6-margin,13-margin,3.5+margin,3+margin,20+margin]);
});

test('cell crossings reuse identical masks until geometry or visibility changes',()=>{
    const {o,update,writes,targets}=fixture();
    for(const x of [0,1,-1,0,-1])assert.equal(update(x),25);
    assert.equal(writes.length,2);
    o.cells.invalidate();
    assert.equal(update(-1),25);
    assert.ok(writes.length>2);
    assert.equal(update(40),0);
    assert.equal(targets.cellHidden,false);
    assert.ok(targets.cellBits.every(word=>word===0));
    assert.equal(update(0),25);
});

test('matrix stretch accounts for shear and joint palette offsets',()=>{
    const palette=new Float32Array(32);
    palette.set([-2,0,0,0,1,3,0,0,0,0,1,0,100,0,0,1],16);
    assert.equal(matrixScaleBound(palette,16),Math.sqrt(12));
    assert.equal(matrixScaleBound(palette),0);
});

test('late nearby entries survive an overflowing world index and teleport reselects the working set',()=>{
    const {o,r,wall,update}=fixture();
    const count=9000,data=new Float32Array(count*28);
    const items=Array.from({length:count},(_,i)=>{
        const j=i*28;
        data[j]=data[j+5]=data[j+10]=data[j+15]=1;
        data[j+12]=data[j+20]=10000+i;
        data[j+14]=data[j+22]=16;
        data[j+23]=1;data[j+25]=2;
        return {mesh:wall.mesh,material:{},mobility:'static'};
    });
    const distant={mesh:wall.mesh,items,data,visible:'distant',capacity:count,material:{},occluderCount:count};
    r.opaqueBatches.unshift(distant);r.batches.set(3,distant);
    assert.equal(update(),25);
    assert.equal(o.cells.truncated,true);
    assert.equal(o.cells.items.length,4096);
    assert.ok(o.cells.items.some(item=>item.b===wall));
    assert.ok(o.cells.indexed.has(items.at(-1)));
    update(18000);
    assert.ok(!o.cells.items.some(item=>item.b===wall));
    assert.equal(update(),25);
});

test('hierarchical cells refine progressively and cache records require matching spans',()=>{
    const {o,update}=fixture();update();
    const cells=o.cells,max=cells.chunkSize/cells.size;
    const spans=[2,4,8].map(offset=>cells.spanAt(2*max+offset,0));
    assert.deepEqual(spans,[2,4,8].map(x=>Math.min(x,max)));
    cells.put('test',[0,0,0],true,[],8);
    assert.equal(cells.runtime.get('test').span,8);
});

test('moving a cached witness invalidates its proofs while unrelated cells retain their cache generation',()=>{
    const {o,wall,targets,update}=fixture();assert.equal(update(),25);
    const cells=o.cells,wallIndex=cells.items.findIndex(item=>item.b===wall);
    cells.put('unrelated',[100,0,0,1,2],true,[]);
    cells.put('dependent',[0,0,0,1,wallIndex],true,[]);
    cells.invalidate(wall.items[0]);
    assert.equal(cells.runtime.get('unrelated').generation,cells.generation);
    assert.notEqual(cells.runtime.get('dependent').generation,cells.generation);
    wall.data[12]=wall.data[20]=100;
    assert.equal(update(),0);
    assert.equal(targets.cellHidden,false);
    cells.invalidate(wall.items[0]);wall.data[12]=wall.data[20]=0;
    assert.equal(update(),25);
});
