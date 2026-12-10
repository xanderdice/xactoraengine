import test from 'node:test';
import assert from 'node:assert/strict';
import {Renderer} from '../src/renderer/renderer.js';
import {TextureManager} from '../src/gpu/textures.js';
import {Resources} from '../src/gpu/resources.js';

function fixture(){
    globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2};
    const r=Object.create(Renderer.prototype),views=[],groups=[],pipeline={getBindGroupLayout:i=>i};
    const device={features:new Set(),limits:{maxTextureDimension2D:4096},queue:{writeTexture(){}},
        createTexture(d){return {width:d.size[0],height:d.size[1],createView(){const view={texture:this};views.push(view);return view;},destroy(){this.destroyed=true;}};},
        createBindGroup(g){groups.push(g);return g;}};
    Object.assign(r,{device,pipeline,lightmapPipeline:pipeline,maskedShadowPipeline:pipeline,sampler:{},irradianceSampler:{},materials:new Set(),casterRevision:0});
    r.resources=new Resources(device);r.textureManager=new TextureManager(device,r.resources,h=>r.refreshTexture(h));
    const solid=(v,space='srgb')=>r.textureManager.rgba(1,1,new Uint8Array([v,v,v,255]),{colorSpace:space,pinned:true});
    r.white=solid(255);r.whiteLinear=solid(255,'linear');
    return {r,views,groups,solid};
}
const at=(group,i)=>group.entries[i].resource;
test('identical default views are shared within each material transaction, without altering slot layout',()=>{
    const {r,views,solid}=fixture();
    const material={buffer:{},textures:[r.white,r.whiteLinear,r.whiteLinear],alphaMode:'opaque'};
    const {group}=r.buildMaterialGroups(material);
    assert.equal(views.length,2);assert.equal(group.entries.length,9);
    for(const i of [1,6,8])assert.equal(at(group,i).texture,r.white.texture);
    for(const i of [3,4,5,7])assert.equal(at(group,i).texture,r.whiteLinear.texture);
    assert.equal(at(group,1),at(group,6));assert.equal(at(group,3),at(group,7));
    const atlas=solid(123,'linear');material.lightmap=atlas;material.textures.push(atlas);
    views.length=0;const bound=r.buildMaterialGroups(material);
    assert.equal(views.length,3);assert.equal(bound.lightmapGroup.entries.length,11);
    assert.equal(at(bound.lightmapGroup,9).texture,atlas.texture);assert.equal(at(bound.group,1),at(bound.lightmapGroup,1));
    delete material.lightmap;material.textures.pop();material.alphaMode='mask';views.length=0;
    const masked=r.buildMaterialGroups(material);assert.equal(views.length,2);assert.equal(at(masked.group,1),at(masked.shadowGroup,1));
    assert.notEqual(at(group,1),at(bound.group,1),'no persistent cache across transactions');
});
test('texture replacement shares views across affected groups and rollback leaves old groups intact',()=>{
    const {r,views}=fixture(),tm=r.textureManager;
    const shared=tm.rgba(4,4,new Uint8Array(64).fill(77),{colorSpace:'srgb'});
    const mats=Array.from({length:6},()=>({buffer:{},textures:[shared,r.whiteLinear,r.whiteLinear],alphaMode:'mask'}));
    for(const m of mats){Object.assign(m,r.buildMaterialGroups(m));r.materials.add(m);}
    const oldTexture=shared.texture,oldGroups=mats.map(m=>m.group);
    views.length=0;tm.replace(shared,1);
    assert.notEqual(shared.texture,oldTexture);assert.ok(oldTexture.destroyed);
    assert.equal(views.length,3);assert.equal(r.casterRevision,6);
    for(const [i,m] of mats.entries()){
        assert.notEqual(m.group,oldGroups[i]);assert.equal(at(m.group,1).texture,shared.texture);
        assert.equal(at(m.group,1),at(mats[0].group,1));assert.equal(at(m.shadowGroup,1),at(m.group,1));
    }
    const current=shared.texture,currentGroups=mats.map(m=>m.group),bytes=r.resources.bytes;
    const create=r.device.createBindGroup;let calls=0;r.device.createBindGroup=g=>{if(++calls===3)throw Error('binding failure');return create(g);};
    assert.throws(()=>tm.replace(shared,0),/binding failure/);assert.equal(shared.texture,current);assert.equal(r.resources.bytes,bytes);
    assert.equal(r.casterRevision,6);for(const [i,m] of mats.entries())assert.equal(m.group,currentGroups[i]);
    r.device.createBindGroup=create;views.length=0;tm.replace(shared,0);assert.equal(views.length,3);assert.notEqual(shared.texture,current);
    for(const m of mats)assert.equal(at(m.group,1).texture,shared.texture);
});
