import test from 'node:test';import assert from 'node:assert/strict';
import {alphaPolicy,materialBatch,canOcclude,occluderFlag,sortTransparent,pbrLayout} from '../src/renderer/material-policy.js';
import {maskedShadowWGSL,renderWGSL,pbrShader} from '../src/renderer/shaders.js';
import {lodFlags} from '../src/renderer/mobility.js';
import {World} from '../src/core/world.js';
import {ImpostorManager} from '../src/renderer/impostors.js';
test('alpha modes follow glTF codes and validate cutoffs',()=>{assert.deepEqual(alphaPolicy('MASK',.7),{mode:'mask',cutoff:.7,code:1});assert.equal(alphaPolicy('BLEND').code,2);assert.equal(alphaPolicy().code,0);assert.throws(()=>alphaPolicy('wrong'));assert.throws(()=>alphaPolicy('mask',NaN));});
test('opaque and mask batch; blend separates entities and skips shadow casting',()=>{const c={mesh:{id:1},material:{id:2,alphaMode:'mask'},actant:{id:3},occluder:true};const other={...c,actant:{id:4}};assert.deepEqual(materialBatch(c),materialBatch(other));assert.equal(materialBatch(c).castShadows,true);assert.equal(canOcclude(c),false);c.material.alphaMode='blend';assert.notEqual(materialBatch(c).key,materialBatch(other).key);assert.equal(materialBatch(c).castShadows,false);c.material.alphaMode='opaque';assert.equal(canOcclude(c),true);});
test('transparency sorted back to front in view space, stable ties',()=>{const b=(id,z)=>{const data=new Float32Array(28);data[22]=z;return {data,items:[{actant:{id}}]};};const view=new Float32Array(16);view[10]=1;assert.deepEqual(sortTransparent([b(3,-2),b(2,-8),b(1,-8)],view).map(b=>b.items[0].actant.id),[1,2,3]);view[10]=-1;assert.deepEqual(sortTransparent([b(3,-2),b(2,-8)],view).map(b=>b.items[0].actant.id),[3,2]);});
test('alpha masks retain mesh LOD but not impostors; blended objects retain LOD0',()=>{const w=new World(),e=w.createActant('a');e.addComponent('render',{material:{alphaMode:'mask'}});const c=e.getComponent('render');assert.equal(lodFlags(c),2);c.material.alphaMode='blend';assert.equal(lodFlags(c),1);const mesh={id:1,indexCount:300,radius:1};const im=new ImpostorManager({meshes:new Set([mesh]),materials:new Set([c.material])});assert.equal(im.request(mesh,c.material),false);});
test('PBR layout is explicit and shared across alpha variants',()=>{const d={createBindGroupLayout:x=>x,createPipelineLayout:x=>x},l=pbrLayout(d,{VERTEX:1,FRAGMENT:2});assert.deepEqual(l.bindGroupLayouts.map(x=>x.entries.length),[5,9,3,5]);assert.equal(l.bindGroupLayouts[2].entries[1].texture.sampleType,'depth');assert.equal(l.bindGroupLayouts[3].entries[3].texture.viewDimension,'cube-array');});
test('masked shadow and main fragment both use texture and factor alpha',()=>{assert.match(maskedShadowWGSL,/textureSample\(baseTexture,baseSampler,v.uv\).a\*material.factor.a\*v.alpha/);assert.match(renderWGSL,/baseSample.a\*material.factor.a\*v.color.a/);assert.match(renderWGSL,/vec4f\(result,outputAlpha\)/);});
import {customSurfaceShader} from '../src/renderer/material-policy.js';
test('custom WGSL hook preserves the shared PBR shader and rejects missing entry',()=>{const hook='fn customSurface(base:vec3f,worldPosition:vec3f,uv:vec2f,normal:vec3f)->vec3f{return base*vec3f(1,0,0);}';const s=customSurfaceShader(renderWGSL,hook);assert.ok(s.includes(hook));assert.ok(s.includes('fn brdf('));assert.equal(s.match(/fn customSurface/g).length,1);assert.throws(()=>customSurfaceShader(renderWGSL,'fn wrong(){}'));});
test('shared direct BRDF uses correlated visibility and shadow bias excludes tangent-space normal maps',()=>{
    assert.match(renderWGSL,/let visibility=0\.5\/max\(gv\+gl,1e-6\)/);
    assert.match(renderWGSL,/let denom=\(1\.0-nh\)\*\(1\.0\+nh\)\+a2\*nh\*nh/);
    assert.match(renderWGSL,/let biasNormal=select\(meshNormal,n,material.maps.x<0\.0\)/);
    assert.match(renderWGSL,/shadowFactor\(slot,v.pos,biasNormal,l\)/);
});

import {inspectBakeCoverage} from '../src/renderer/material-policy.js';
import {captureBakeDependencies} from '../src/renderer/mobility.js';
function coverageFixture(instanced=false){
 const world=new World(),atlas={width:8,height:8},mesh={vertex:{},index:{},uv2:{}},data=new Float32Array(32);
 data.set([1,1],14);data.set([1,1,0,0],28);
 const material={alphaMode:'opaque',data,lightmap:atlas,textures:[{},{},{},atlas],instanceAtlas:instanced};
 const receiver=world.createActant('static receiver').addComponent('render',{mesh,material});
 const light=world.createActant('lamp').addComponent('light',{type:'spot',bakeMode:'static'});
 const r={world,bakingLights:'autobake',meshes:new Set([mesh]),materials:new Set([material]),textureManager:{handles:new Set([atlas])},environment:{source:{},enabled:true,intensity:1}};
 const rect=[1,1,0,0];if(instanced)receiver.lightmapChart={material,mesh,matrix:Array.from(receiver.actant.transform.update()),rect};
 return {r,receiver,light,atlas,material,mesh,claim:{receiver,light,atlas,rect}};
}
test('direct diffuse coverage must be explicitly declared; indirect atlas never implies coverage',()=>{
 const {r,claim}=coverageFixture(),snapshot=captureBakeDependencies(r);
 const empty=inspectBakeCoverage(r);assert.equal(empty.atlasReady,1);assert.equal(empty.lights[0].declared,0);assert.equal(empty.lights[0].uncovered,1);
 assert.throws(()=>inspectBakeCoverage(r,{directDiffuse:[claim]}),/snapshot/);
 const full=inspectBakeCoverage(r,{snapshot,directDiffuse:[claim,claim]});assert.equal(full.rejected,1);assert.equal(full.lights[0].allDiffuseDeclared,true);assert.equal(full.lights[0].realtimeRequired,true);assert.equal(full.realtimeSuppression,false);
});
test('coverage rejects stale dependencies, scaled irradiance, wrong atlas and wrong rect',()=>{
 const {r,claim,material,light,receiver}=coverageFixture(),snapshot=captureBakeDependencies(r),run=()=>inspectBakeCoverage(r,{snapshot,directDiffuse:[claim]});
 material.data[15]=.8;assert.equal(run().rejected,1);material.data[15]=1;material.data[14]=0;assert.equal(run().rejected,1);material.data[14]=1;
 claim.atlas={};assert.equal(run().rejected,1);claim.atlas=material.lightmap;claim.rect=[.5,1,0,0];assert.equal(run().rejected,1);claim.rect=[1,1,0,0];
 light.intensity=2;assert.equal(run().dependencies.valid,false);assert.equal(run().lights[0].declared,0);light.intensity=1;
 receiver.actant.transform.setPosition(1,0,0);assert.equal(run().dependencies.valid,false);assert.equal(run().rejected,1);
});
test('moving receivers, invalid charts and disabled autobake remain uncovered',()=>{
 const {r,claim,receiver,mesh,material}=coverageFixture(true);
 const actor=r.world.createActant('actor');actor.addComponent('render',{mesh,material,mobility:'dynamic'});
 const snapshot=captureBakeDependencies(r),run=()=>inspectBakeCoverage(r,{snapshot,directDiffuse:[claim]});
 let result=run();assert.equal(result.movable,1);assert.equal(result.lights[0].declared,1);assert.equal(result.lights[0].uncovered,1);assert.equal(result.lights[0].allDiffuseDeclared,false);
 receiver.lightmapChart=null;result=run();assert.equal(result.atlasReady,0);assert.equal(result.rejected,1);
 r.bakingLights='off';result=run();assert.equal(result.lights.length,0);assert.equal(result.rejected,1);
});

test('specular AA uses final normal derivatives before divergent alpha discard and shared roughness',()=>{
 for(const code of [renderWGSL,pbrShader(true),pbrShader(true,true)]){
  const fs=code.slice(code.lastIndexOf('@fragment fn fs(v:VOut)'));
  assert.ok(fs.indexOf('dpdx(n)')>fs.indexOf('surfaceNormalUnit(meshNormal,v.pos,v.uv)'));
  assert.ok(fs.indexOf('dpdx(n)')<fs.indexOf('{discard;}'));
  assert.match(fs,/if\(material\.surface\.w==0\.25\|\|material\.surface\.w==0\.375\)/);assert.ok(fs.indexOf("fwidth(a)")>fs.indexOf("surfaceNormalUnit(meshNormal,v.pos,v.uv)")&&fs.indexOf("fwidth(a)")<fs.indexOf("dpdx(n)"));assert.match(fs,/if\(material\.surface\.w==0\.125\|\|material\.surface\.w==0\.375\)/);assert.match(fs,/rough=sqrt\(sqrt\(min\(1\.0,a\*a\+variance\)\)\)/);
  assert.match(fs,/environmentLight\(n,eye,base,metal,rough/);assert.match(fs,/directLighting\(n,eye,l,base,metal,rough/);
 }
});

test('shared derivative tangent basis recovers tiny UV scales without altering sampling gradients',()=>{
 for(const code of [renderWGSL,pbrShader(true),pbrShader(true,true)]){
  assert.match(code,/if\(abs\(det\)<=1e-10\)/);assert.match(code,/u\/=scale;v\/=scale;det=u.x\*v.y-u.y\*v.x/);
  assert.match(code,/if\(abs\(det\)<=1e-6\)\{det=0.0;\}/);assert.match(code,/textureSampleGrad\(normalTexture,baseSampler,uv,ux,uy\)/);
  assert.match(code,/dot\(cross\(n,tangent\),rawB\)>=0.0/);
 }
});

test('automatic depth is restricted to rigid opaque canonical boxes and respects opt-out',()=>{
    const box={mesh:{solidBox:true},material:{alphaMode:'opaque'}};
    assert.equal(occluderFlag(box),2);
    assert.equal(occluderFlag({...box,occluder:true}),1);
    assert.equal(canOcclude({...box,occluder:false}),false);
    assert.equal(canOcclude({...box,occlusionCull:false}),true);
    assert.equal(canOcclude(box,.2),false);
    for(const mesh of [{},{solidBox:true,lod:{}},{solidBox:true,skinAsset:{}}])
        assert.equal(canOcclude({...box,mesh}),false);
    for(const material of [{alphaMode:'mask'},{alphaMode:'blend'},{customPipeline:{}},{water:true}])
        assert.equal(canOcclude({...box,material}),false);
    assert.equal(canOcclude({...box,mesh:{},occluder:true}),true);
});
