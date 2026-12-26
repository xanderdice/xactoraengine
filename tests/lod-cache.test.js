import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { generateLODs } from '../src/assets/simplify.js';
import { lodSourceHash, lodArtifactIdentity, LOD_FORMAT_VERSION, LOD_ALGORITHM_VERSION, serializeLODArtifact, deserializeLODArtifact, lodLevelPaths, serializeLODLevels, deserializeLODLevels } from '../src/assets/lod-artifact.js';
import { ProjectResources } from '../src/assets/project-resources.js';

const cryptoBefore = globalThis.crypto;
if (!cryptoBefore) globalThis.crypto = webcrypto;

function geometry() {
    const vertices = new Float32Array(16 * 16 * 8);
    for (let y=0;y<16;y++) for(let x=0;x<16;x++) {
        const i=(y*16+x)*8;
        vertices.set([x,y,0,0,0,1,x/15,y/15],i);
    }
    const indices=[];
    for(let y=0;y<15;y++)for(let x=0;x<15;x++){
        const a=y*16+x,b=a+1,c=a+16,d=c+1;
        indices.push(a,b,c,b,d,c);
    }
    return {vertices,indices:new Uint16Array(indices),radius:12};
}
const source=new TextEncoder().encode('GLB binary source bytes');
const identity=async(profile='balanced',bytes=source)=>lodArtifactIdentity(await lodSourceHash(bytes),profile);

test('LOD artifact round-trips actual simplified geometry exactly',async()=>{
    const levels=generateLODs(geometry(),{ratios:[.55,.28,.12],minTriangles:64});
    assert.equal(levels.length,3);
    const key=await identity(),blob=serializeLODArtifact(levels,key);
    const restored=deserializeLODArtifact(blob,key);
    assert.equal(restored.length,levels.length);
    for(let i=0;i<levels.length;i++){
        assert.deepEqual(restored[i].vertices,levels[i].vertices);
        assert.deepEqual(restored[i].indices,levels[i].indices);
        assert.equal(restored[i].radius,levels[i].radius);
        assert.equal(restored[i].lodErrorRatio,levels[i].lodErrorRatio);
    }
});

test('LOD artifact rejects changed GLB, profile, version and corrupted header',async()=>{
    const key=await identity(),blob=serializeLODArtifact(generateLODs(geometry()),key);
    const changed=await identity('balanced',new TextEncoder().encode('changed'));
    assert.throws(()=>deserializeLODArtifact(blob,{...key,sourceHash:changed.sourceHash}),/mismatch/);
    assert.throws(()=>deserializeLODArtifact(blob,{...key,profile:'performance'}),/mismatch/);
    assert.throws(()=>deserializeLODArtifact(blob,{...key,algorithmVersion:3}),/identity/);
    const corrupt=blob.slice(0);new DataView(corrupt).setUint32(4,99,true);
    assert.throws(()=>deserializeLODArtifact(corrupt,key),/header/);
});

test('ProjectResources supplies a validated artifact to GLB loader with no simplification',async()=>{
    const key=await identity(),levels=generateLODs(geometry());
    const artifact=serializeLODArtifact(levels,key);
    const reads=[],writes=[];
    const engine={renderer:{resourcePolicy:{streamingSourceBudget:()=>Infinity}},loadGLB:async(input,options)=>{
        assert.deepEqual(input,source);
        const imported=await options.lodCache.read(0);
        const restored=options.lodCache.decode(imported);
        assert.deepEqual(restored[0].vertices,levels[0].vertices);
        assert.equal(options.lodCache.mode,'baked-only');
        return {streaming:{primitives:[{}]},root:{setEnabled(){}},meshes:[],materials:[],animations:[],morphs:[],destroy(){}};
    }};
    const provider={read:async args=>{reads.push(args);return artifact;},write:async args=>writes.push(args)};
    const resources=new ProjectResources(engine,new Map(),async()=>({path:'model.glb',bytes:source}),async()=>[],{lodProvider:provider,lodMode:'baked-only'});
    await resources.load('model',{forScene:true});
    assert.equal(reads.length,1);
    assert.equal(reads[0].identity.sourceHash,key.sourceHash);
    assert.equal(writes.length,0);
});

test('ProjectResources baked-only cache miss leaves LOD0 and never requests cooking',async()=>{
    let cooked=0;
    const engine={renderer:{resourcePolicy:{streamingSourceBudget:()=>Infinity}},loadGLB:async(input,options)=>{
        assert.equal(await options.lodCache.read(0),null);
        assert.equal(options.lodCache.mode,'baked-only');
        if(options.lodCache.mode!=='baked-only')cooked++;
        return {streaming:{primitives:[{}]},root:{setEnabled(){}},meshes:[],materials:[],animations:[],morphs:[],destroy(){}};
    }};
    const resources=new ProjectResources(engine,new Map(),async()=>({path:'model.glb',bytes:source}),async()=>[],{lodProvider:{read:async()=>null},lodMode:'baked-only'});
    await resources.load('model',{forScene:true});
    assert.equal(cooked,0);
});

test('LODJobs worker output serializes and installs without invoking the simplifier again',async()=>{
    const {Worker:NodeWorker}=await import('node:worker_threads');
    const {LODJobs}=await import('../src/assets/lod-jobs.js');
    const originalWorker=globalThis.Worker;
    class TestWorker {
        constructor(url){
            const wrapper=`const {parentPort}=require('node:worker_threads');
                globalThis.self={postMessage:(data,transfer)=>parentPort.postMessage(data,transfer)};
                const queue=[];let ready=false;
                parentPort.on('message',data=>ready?self.onmessage({data}):queue.push(data));
                import(${JSON.stringify(url.href)}).then(()=>{ready=true;for(const data of queue)self.onmessage({data});}).catch(error=>{throw error;});`;
            this.inner=new NodeWorker(wrapper,{eval:true});
            this.inner.on('message',data=>this.onmessage?.({data}));
            this.inner.on('error',error=>this.onerror?.(error));
        }
        postMessage(data,transfer){this.inner.postMessage(data,transfer);}
        terminate(){this.inner.terminate();}
    }
    globalThis.Worker=TestWorker;
    const jobs=new LODJobs();
    try{
        const levels=await jobs.generate(geometry());
        assert.ok(levels.length);
        const key=await identity(),bytes=serializeLODArtifact(levels,key);
        const restored=deserializeLODArtifact(bytes,key);
        const {Renderer}=await import('../src/renderer/renderer.js');
        const base={uv2:undefined},installed=[];
        const renderer={disposed:false,meshes:new Set([base]),resourcePolicy:null,
            createMesh:g=>{installed.push(g);return {vertex:{},index:{},uv2:undefined};},
            lod:{set(mesh,children){assert.equal(mesh,base);assert.equal(children.length,restored.length);}}};
        const result=Renderer.prototype.installLOD.call(renderer,base,restored);
        assert.equal(result.length,levels.length);
        assert.equal(installed.length,levels.length);
    }finally{jobs.close();globalThis.Worker=originalWorker;}
});


test('all three profiles cook three progressive LODs and reject obsolete two-level artifacts',async()=>{
    const base=geometry();
    for(const profile of ['performance','balanced','quality']){
        const key=await identity(profile);
        const levels=generateLODs(base,key.parameters);
        assert.equal(levels.length,3,profile);
        let previous=base.indices.length;
        for(const level of levels){assert.ok(level.indices.length<previous);previous=level.indices.length;}
        const bytes=serializeLODArtifact(levels,key);
        assert.equal(deserializeLODArtifact(bytes,key).length,3);
        const old=bytes.slice(0);
        new DataView(old).setUint32(4,LOD_FORMAT_VERSION-1,true);
        assert.throws(()=>deserializeLODArtifact(old,key),/header/);
        const obsolete={...key,parameters:{ratios:[0.5,0.2],minTriangles:64}};
        assert.throws(()=>deserializeLODArtifact(bytes,obsolete),/mismatch/);
    }
});

test('simple meshes expose an explicit LOD diagnostic',()=>{
    const base=geometry();
    const small={...base,indices:base.indices.slice(0,6)};
    const levels=generateLODs(small);
    assert.equal(levels.length,0);
    assert.match(levels.diagnostic,/mínimo/);
});

test('individual LOD names preserve source basename and distinct mesh recipes',async()=>{
    const key=await identity();
    const paths=lodLevelPaths('models/Arbol Roble.glb',2,key);
    assert.deepEqual(paths.map(path=>path.split('/').pop()),['Arbol_Roble-lod1.xlod','Arbol_Roble-lod2.xlod','Arbol_Roble-lod3.xlod']);
    assert.notEqual(paths[0],lodLevelPaths('models/Arbol Roble.glb',3,key)[0]);
    const levels=generateLODs(geometry(),key.parameters);
    const files=serializeLODLevels(levels,key);
    assert.equal(files.length,3);
    assert.deepEqual(deserializeLODLevels(files,key).map(level=>level.indices.length),levels.map(level=>level.indices.length));
    assert.throws(()=>deserializeLODLevels([serializeLODArtifact(levels,key)],key),/individual LOD/);
});
