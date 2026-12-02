import test from 'node:test';
import assert from 'node:assert/strict';
import { LUT_LOOKS, gradeLook, generateLUT, parseCube, packLUT } from '../src/renderer/color-lut.js';
import { summarizeSamples } from '../editor/audits/post-benchmark.js';
const rows=Array.from({length:8},(_,i)=>`${i&1} ${(i>>1)&1} ${(i>>2)&1}`).join('\n');
test('native looks are deterministic, unique, finite, and red-fastest',()=>{
 const variants=new Set();for(const look of Object.keys(LUT_LOOKS)){
  const a=generateLUT(look);assert.equal(a.data.length,17**3*3);assert.ok(a.data.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
  const j=3*(12+17*5+17**2*8);assert.deepEqual([...a.data.slice(j,j+3)],gradeLook(look,12/16,5/16,8/16).map(Math.fround));variants.add([...a.data.slice(j,j+3)].join(','));
 }assert.equal(variants.size,Object.keys(LUT_LOOKS).length);assert.equal(generateLUT('natural',33).size,33);assert.throws(()=>generateLUT('bogus'));
 const bw=gradeLook('noir',.1,.7,.3);assert.equal(bw[0],bw[1]);assert.equal(bw[1],bw[2]);
});
test('parse standard .cube, title comments BOM CRLF, red-fastest and signed half values',()=>{
 const cube=parseCube('\uFEFF# comment\r\nTITLE "A # B" # outside\r\nLUT_3D_SIZE 2\r\nDOMAIN_MIN -1 0 0\r\nDOMAIN_MAX 1 1 2\r\n'+rows.replaceAll('\n','\r\n'));
 assert.equal(cube.title,'A # B');assert.equal(cube.size,2);assert.deepEqual(cube.min,[-1,0,0]);assert.deepEqual(cube.max,[1,1,2]);assert.deepEqual([...cube.data.slice(3,6)],[1,0,0]);assert.deepEqual([...cube.data.slice(12,15)],[0,0,1]);
 cube.data[0]=-.5;cube.data[1]=.5;assert.deepEqual([...packLUT(cube).slice(0,4)],[0xb800,0x3800,0,0x3c00]);
});
test('parser validates domains, sample counts, limits and unsupported shapers',()=>{
 assert.throws(()=>parseCube('LUT_3D_SIZE 66'));assert.throws(()=>parseCube('LUT_3D_SIZE 2\n0 0 0'));assert.throws(()=>parseCube('LUT_3D_SIZE 2\n'+rows+'\n0 0 0'));
 assert.throws(()=>parseCube('LUT_3D_SIZE 2\nDOMAIN_MIN 1 0 0\n'+rows));assert.throws(()=>parseCube('LUT_1D_SIZE 2\nLUT_3D_SIZE 2\n'+rows));assert.throws(()=>parseCube('LUT_3D_SIZE 2\n'+rows.replace('0 0 0','NaN 0 0')));
 assert.throws(()=>parseCube('LUT_3D_SIZE 2\nDOMAIN_MIN 0 0 0\nLUT_3D_INPUT_RANGE 0 1\n'+rows));assert.deepEqual(parseCube('LUT_3D_SIZE 2\nLUT_3D_INPUT_RANGE -1 2\n'+rows).max,[2,2,2]);
});
test('benchmark statistics are robust and do not modify samples',()=>{
 const x=[5,1,3,2,4];assert.deepEqual(summarizeSamples(x),{samples:5,p50:3,p95:5,min:1,max:5});assert.deepEqual(x,[5,1,3,2,4]);assert.equal(summarizeSamples([1,2,3,4]).p50,2.5);assert.throws(()=>summarizeSamples([]));assert.throws(()=>summarizeSamples([NaN]));
});

function benchmarkFixture({fail=false}={}){
 const post={enabled:true,available:true,debug:'none',lastAdaptTime:123,preset(name){this.ao.quality=name;this.lut.resolution=17;}};
 for(const key of ['ao','bloom','streak','flare','vignette','autoExposure','grading','lut','aa','sharpen'])post[key]={enabled:key==='ao'||key==='lut',preset:'realistic',intensity:.65};post.ao.quality='high';post.lut.resolution=33;post.lut.look='cinematic';
 const profiler={supported:true,interval:600,pending:false,last:10,sample:null};const r={postprocessing:post,profiler,geometryMetricsInterval:600,lod:{debug:true},device:{queue:{async onSubmittedWorkDone(){}}},world:{revision:1},impostors:{baked:1,pending:new Map()},width:100,height:100,canvas:{width:100,height:100},resolutionScale:1,renderSerial:0,resize(){},render(){this.renderSerial++;const ms=post.enabled?(post.ao.quality==='performance'?2:3):1;this.stats={cpuSubmitMs:.2,postBytes:post.enabled?10:0,postFlags:post.enabled?129:0,postDrawCalls:post.enabled?2:1,postDispatches:0};if(profiler.interval)profiler.sample={frame:this.renderSerial,gpuMs:fail?null:ms,passes:{'HDR opaque':1}};}};
 const engine={renderer:r,running:true,stop(){this.running=false;},startPreview(){this.running=true;}};return {engine,r,post,profiler};
}
test('benchmark measures exact frame timestamps and restores original settings',async()=>{
 const {benchmarkPost}=await import('../editor/audits/post-benchmark.js');const {engine,r,post,profiler}=benchmarkFixture();const result=await benchmarkPost(engine,{}, {samples:4});assert.equal(result.profiles.off.gpuMs.p50,1);assert.equal(result.profiles.performance.gpuMs.p50,2);assert.equal(result.profiles.current.gpuMs.p50,3);assert.equal(result.profiles.current.deltaPercent,200);assert.equal(post.ao.quality,'high');assert.equal(post.lut.resolution,33);assert.equal(post.lut.look,'cinematic');assert.equal(r.geometryMetricsInterval,600);assert.equal(profiler.interval,600);assert.equal(r.lod.debug,true);assert.equal(engine.running,true);
});
test('failed GPU benchmark restores state rather than leaving paused rendering',async()=>{
 const {benchmarkPost}=await import('../editor/audits/post-benchmark.js');const {engine,r,post,profiler}=benchmarkFixture({fail:true});await assert.rejects(()=>benchmarkPost(engine,{}, {samples:4}),/Muestra GPU incompleta/);assert.equal(post.enabled,true);assert.equal(r.lod.debug,true);assert.equal(profiler.interval,600);assert.equal(engine.running,true);
});
