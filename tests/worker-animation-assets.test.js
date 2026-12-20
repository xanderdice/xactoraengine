import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {loadGLBAnimationClips,parseGLB,prepareGLBSkins} from '../src/assets/glb-data.js';
import {getAnimationRigDefinition,createAnimationRig,createSkeleton,createAnimationClip,samplePose} from '../src/animation/pose.js';
import {openTestWorker} from './fixtures/simulation-worker-node.js';
import {auditWorkerAnimation} from '../editor/public/audits/worker-scene-audit.js';
import {primitiveGeometry,skinPrimitive} from '../src/assets/glb.js';
import {World} from '../src/core/world.js';
import {Resources} from '../src/gpu/resources.js';
import {AnimationSystem} from '../src/animation/animator.js';
import {SkinningManager,packSkin,referenceSkin} from '../src/renderer/skinning.js';
import {expectedRobot} from '../editor/public/audits/animated-glb-audit.js';
const bytes=await readFile(new URL('../editor/public/audits/assets/animated-robot.glb',import.meta.url));
const fixture=new URL('../editor/public/audits/worker-scene-fixture.js',import.meta.url).href;
const rig=await loadGLBAnimationClips(bytes,{strict:true});
const near=(a,b)=>assert.ok(a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i])<=1e-6));

test('CPU GLB graph has no renderer dependency; conventional imports reuse same functions',async()=>{
    const {loadGLBAnimationClips:legacy,prepareGLBSkins:legacyPrepare}=await import('../src/assets/glb.js');
    assert.equal(legacy,loadGLBAnimationClips);assert.equal(legacyPrepare,prepareGLBSkins);
    const seen=new Set();
    async function visit(url){if(seen.has(url.href))return;seen.add(url.href);assert.ok(!url.pathname.includes('/renderer/'),url.pathname);
        const text=await readFile(url,'utf8');for(const match of text.matchAll(/\bfrom\s*['"](\.{1,2}\/[^'"]+)['"]/g))await visit(new URL(match[1],url));}
    await visit(new URL('../src/assets/glb-data.js',import.meta.url));
});
test('GLB rig descriptor preserves explicit and default inverse binds, clips and private ownership',()=>{
    for(const implicit of [false,true]){
        const a=parseGLB(bytes);if(implicit)delete a.json.skins[0].inverseBindMatrices;
        const source=prepareGLBSkins(a,a.json.scenes[0]).rigs.get(0),definition=getAnimationRigDefinition(source.skeleton,source.clips),copy=structuredClone(definition),other=createAnimationRig(copy);
        assert.deepEqual(getAnimationRigDefinition(other.skeleton,other.clips).inverseBindMatrices,definition.inverseBindMatrices);
        for(const [i,c] of source.clips.entries())for(let n=0;n<=60;n++){
            const x=samplePose(source.skeleton,c,n*c.duration/60,{loop:false}),y=samplePose(other.skeleton,other.clips[i],n*c.duration/60,{loop:false});near(x.model,y.model);near(x.palette,y.palette);
        }
        copy.inverseBindMatrices.fill(0);copy.joints[0].translation.fill(999);copy.clips[0].tracks[0].values.fill(999);
        near(samplePose(source.skeleton,source.clips[0],.5).palette,samplePose(other.skeleton,other.clips[0],.5).palette);
    }
});
test('rig descriptor preserves non-axis rotations and cubic quaternion keys within Float32 precision',()=>{
    const s=createSkeleton([{rotation:[.12,.34,.56,.78]},{parent:0,translation:[.8,1.1,.7],rotation:[.23,.45,.67,.89]}]);
    const c=createAnimationClip(s,{duration:1,tracks:[{joint:1,path:'rotation',interpolation:'CUBICSPLINE',times:[0,1],values:[0,0,0,0,.12,.34,.56,.78,.5,0,0,0,0,0,0,0,.23,.45,.67,.89,0,0,0,0]}]});
    const d=getAnimationRigDefinition(s,[c]),r=createAnimationRig(structuredClone(d));
    for(let i=0;i<=60;i++)near(samplePose(s,c,i/60,{loop:false}).palette,samplePose(r.skeleton,r.clips[0],i/60,{loop:false}).palette);
    assert.throws(()=>getAnimationRigDefinition(s,[rig.clips[0]]),/Invalid animation rig/);
    assert.throws(()=>createAnimationRig({...d,inverseBindMatrices:new Float32Array(1)}),/inverse bind/);
    assert.throws(()=>createAnimationRig({...d,clips:[{...d.clips[0],tracks:[{...d.clips[0].tracks[0],joint:9}]}]}),/animation track/);
});
test('real worker reconstructs imported GLB rig and matches full palette, attachment and collision for 61 states',async()=>{
    const {client,worker}=openTestWorker();
    try{
        const ready=await client.request('init',{moduleURL:fixture,startPaused:true,options:{rig:getAnimationRigDefinition(rig.skeleton,rig.clips),clipIndex:1}});
        Object.assign(client,{targets:ready.targets,fixedHz:ready.fixedHz,poses:ready.poses});
        const result=await auditWorkerAnimation(client,rig);assert.equal(result.passed,true);console.log('Worker GLB assets',JSON.stringify(result));
        await client.close();
    }finally{client.dispose();await worker.terminate();}
});

test('real worker palette drives existing compact GPU uploads with no local animator, stable cache and release',async()=>{
    globalThis.GPUBufferUsage={STORAGE:1,COPY_SRC:2,COPY_DST:4,INDEX:8,VERTEX:16};
    const device={limits:{maxStorageBufferBindingSize:1e6,maxBufferSize:1e6,maxComputeWorkgroupsPerDimension:65535},createBuffer:({size})=>({size,destroy(){}}),queue:{writeBuffer(b,offset,data){assert.ok(data.byteLength+offset<=b.size);b.data=data.slice();}},createBindGroup:x=>x,createComputePipelineAsync:async()=>({getBindGroupLayout:()=>({})})};
    const world=new World(),renderer={world,device,resources:new Resources(device),animation:new AnimationSystem(world),nextId:1,meshes:new Set(),batches:new Map(),casterRevision:0};
    const skin=new SkinningManager(renderer);await skin.init(async()=>({}));
    const glb=parseGLB(bytes),source=prepareGLBSkins(glb,glb.json.scenes[0]).rigs.get(0),p=glb.json.meshes[0].primitives[0],geometry=primitiveGeometry(glb,p,{skinned:true}),{joints,weights}=skinPrimitive(glb,p,geometry,source);
    const asset=skin.createAsset(geometry,joints,weights,source.skeleton),actor=world.createActant();actor.addComponent('animator',{skeleton:source.skeleton});const mesh=skin.createMesh(asset,actor);renderer.batches.set(mesh.id,{mesh,versions:new Float64Array(1),castShadows:true});
    const {client,worker}=openTestWorker();let lastPalette,maxError=0,dispatches=0;
    try{
        assert.throws(()=>skin.publishExternalPose(actor,new Float32Array(128),0),/owner/);
        actor.removeComponent('animator');
        const ready=await client.request('init',{moduleURL:fixture,startPaused:true,options:{rig:getAnimationRigDefinition(rig.skeleton,rig.clips),clipIndex:1}});
        Object.assign(client,{targets:ready.targets,fixedHz:ready.fixedHz,poses:ready.poses});
        const result=await auditWorkerAnimation(client,rig,1,(palette,frame,time)=>{
            skin.publishExternalPose(actor,palette,frame);skin.prepare();dispatches+=skin.stats.skinDispatches;
            const actual=referenceSkin(geometry.vertices,asset.influence.data,mesh.palette.data),expected=expectedRobot(time);
            assert.equal(actual.length,expected.length);for(let i=0;i<actual.length;i++)maxError=Math.max(maxError,Math.abs(actual[i]-expected[i]));
            const pose=mesh.lastPose;assert.notEqual(pose.palette.buffer,palette.buffer);
            skin.publishExternalPose(actor,palette,frame);skin.prepare();assert.equal(skin.stats.skinDispatches,0);assert.equal(mesh.lastPose,pose);
            lastPalette=palette.slice();
        });
        assert.equal(result.maxError,0);assert.ok(maxError<=1e-5);assert.ok(dispatches>1);assert.equal(renderer.animation.getPose(actor),null);
        assert.throws(()=>skin.publishExternalPose(actor,lastPalette,59),/Stale/);
        const wrong=lastPalette.slice();wrong[0]+=1;assert.throws(()=>skin.publishExternalPose(actor,wrong,60),/Conflicting/);
        wrong[0]=NaN;assert.throws(()=>skin.publishExternalPose(actor,wrong,61),/Invalid/);
        assert.throws(()=>skin.publishExternalPose(actor,new Float32Array(1),61),/Invalid/);
        assert.deepEqual(mesh.lastPose.palette,lastPalette);
        actor.addComponent('animator',{skeleton:source.skeleton});assert.throws(()=>skin.prepare(),/local animator/);actor.removeComponent('animator');
        await client.close();
        console.log('Remote skin upload CPU oracle',JSON.stringify({maxError,dispatches,unchangedDispatches:0,snapshotBytes:result.snapshotBytes}));
    }finally{client.dispose();await worker.terminate();actor.destroy();skin.prune();renderer.batches.clear();assert.equal(skin.releaseAsset(asset),true);assert.equal(renderer.resources.bytes,0);assert.equal(skin.externalPoses?.has(actor),false);}
});

test('local joint interpolation preserves rigid rotation and signed scale, rejects singular crossings and invalid quaternions',async()=>{
    const {interpolatePosePalette,continuousPoseClip}=await import('../src/animation/pose.js');
    const skeleton=createSkeleton([{scale:[-1,2,1]},{parent:0,translation:[0,2,0]}]);
    const clip=createAnimationClip(skeleton,{duration:1,tracks:[{joint:0,path:'rotation',times:[0,1],values:[0,0,0,1,0,0,1,0]}]});
    const a=samplePose(skeleton,clip,0,{loop:false,retainLocalTRS:true}),b=samplePose(skeleton,clip,1,{loop:false,retainLocalTRS:true}),out=new Float32Array(32),work={};
    assert.equal(continuousPoseClip(clip),true);
    assert.equal(interpolatePosePalette(skeleton,a.localTRS,b.localTRS,.5,out,work),true);
    near(out,samplePose(skeleton,clip,.5,{loop:false}).palette);
    assert.equal(samplePose(skeleton,clip).localTRS,undefined);
    const changed=b.localTRS.slice();changed[7]=0;const original=out.slice();
    assert.equal(interpolatePosePalette(skeleton,a.localTRS,changed,.5,out,work),false);assert.deepEqual(out,original);
    changed[7]=1;assert.equal(interpolatePosePalette(skeleton,a.localTRS,changed,.5,out,work),false);assert.deepEqual(out,original);
    changed.fill(0,3,7);assert.throws(()=>interpolatePosePalette(skeleton,a.localTRS,changed,.5,out,work),/Invalid local pose/);
    const step=createAnimationClip(skeleton,{duration:1,tracks:[{joint:0,path:'rotation',interpolation:'STEP',times:[0,1],values:[0,0,0,1,0,0,1,0]}]});
    assert.equal(continuousPoseClip(step),false);
});
