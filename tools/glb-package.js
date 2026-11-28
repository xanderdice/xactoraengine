import { isDeepStrictEqual } from 'node:util';
import { parseGLB, viewBytes, glbTextureSource, glbMaterialRecipe } from '../src/assets/glb.js';
import { materialDocument } from '../editor/material.js';
import { ASSET_LIMIT } from '../editor/projects.js';

const extensions=new Map([['image/png','png'],['image/jpeg','jpg'],['image/webp','webp'],['image/ktx2','ktx2']]);
const label=(value)=>typeof value==='string'?value.replace(/[^\p{L}\p{N}_-]+/gu,'_').slice(0,60).replace(/^_+|_+$/g,''):'';
// Authoring only: one original binary, lossless embedded images, and indexed
// subasset references. No geometry/animation conversion or GPU allocations here.
export function planGLBPackage(name,bytes,register){
    const asset=parseGLB(bytes),j=asset.json,entries=[],counts={models:1,textures:0,materials:0,meshes:0,animations:0,skeletons:0,morphs:0};
    let extractedBytes=0;
    function add(file,data){
        if(entries.length>=1024)throw Error('GLB package exceeds 1024 files');
        if(data!==bytes){extractedBytes+=data.byteLength;if(extractedBytes>ASSET_LIMIT)throw Error(`GLB extracted assets exceed ${ASSET_LIMIT/1048576} MiB`);}
        const id=register(file);entries.push({file,data,id});return id;
    }
    const source=add(name,bytes);
    function filename(kind,index,entry,suffix){const authored=label(entry.name);return `${kind}_${index}${authored?'_'+authored:''}.${suffix}`;}
    function descriptor(kind,index,entry,extra){return add(filename(kind,index,entry,kind+'.json'),Buffer.from(JSON.stringify({version:1,source,index,name:typeof entry.name==='string'?entry.name:'',...extra},null,2)+'\n'));}
    for(const key of ['images','textures','materials','meshes','animations','skins'])if(j[key]!==undefined&&!Array.isArray(j[key]))throw Error('Invalid GLB '+key);
    const images=(j.images??[]).map((image,index)=>{
        const ext=extensions.get(image.mimeType);if(!ext||image.uri!==undefined)throw Error('Unsupported or external GLB image');
        const data=viewBytes(asset,image.bufferView);if(!data.byteLength)throw Error('Empty GLB image');counts.textures++;
        return add(filename('texture',index,image,ext),data);
    });
    const materials=(j.materials??[]).map((entry,index)=>{
        const {properties,maps}=glbMaterialRecipe(asset,index),{color,alphaMode,...rest}=properties,refs={};
        for(const [slot,info] of Object.entries(maps))if(info){const {index}=glbTextureSource(asset,info);refs[slot]=images[index];}
        const document=materialDocument({version:1,baseColor:color,alphaMode:alphaMode.toLowerCase(),...rest,maps:refs});counts.materials++;
        return add(filename('material',index,entry,'mat'),Buffer.from(JSON.stringify(document,null,2)+'\n'));
    });
    for(const [index,mesh] of (j.meshes??[]).entries()){
        if(!Array.isArray(mesh.primitives)||!mesh.primitives.length)throw Error('Invalid GLB mesh');
        descriptor('mesh',index,mesh,{primitives:mesh.primitives.map(p=>{if(p.material!==undefined&&!materials[p.material])throw Error('Invalid GLB material index');return {material:materials[p.material]??null};})});counts.meshes++;
        const targets=mesh.primitives.reduce((n,p)=>Math.max(n,p.targets?.length??0),0);
        if(targets){descriptor('morph',index,mesh,{targets});counts.morphs++;}
    }
    for(const [index,animation] of (j.animations??[]).entries()){
        if(!Array.isArray(animation.channels)||!Array.isArray(animation.samplers))throw Error('Invalid GLB animation');
        descriptor('animation',index,animation,{channels:animation.channels.length,samplers:animation.samplers.length});counts.animations++;
    }
    for(const [index,skin] of (j.skins??[]).entries()){
        if(!Array.isArray(skin.joints))throw Error('Invalid GLB skin');descriptor('skeleton',index,skin,{joints:skin.joints.length});counts.skeletons++;
    }
    return {source,entries,counts,extractedBytes};
}

// Indexed subassets and authored scene references remain valid only while the
// source layout stays compatible. Preserve independently authored textures/PBR.
export function validateGLBReimport(previous,next){
    const a=parseGLB(previous),b=parseGLB(next);
    for(const asset of [a,b]){
        delete asset.json.asset.generator;
        for(const accessor of asset.json.accessors??[]){
            for(const key of ['min','max']){
                if(accessor[key]!==undefined&&(!Array.isArray(accessor[key])||!accessor[key].every(Number.isFinite)))throw Error('Invalid GLB accessor bounds');
                delete accessor[key];
            }
        }
    }
    if(a.bin.length!==b.bin.length||!isDeepStrictEqual(a.json,b.json))throw Error('GLB reimport requires unchanged indexed layout; import as a new model instead');
    for(const image of a.json.images??[]){
        const x=viewBytes(a,image.bufferView),y=viewBytes(b,image.bufferView);
        if(!Buffer.from(x.buffer,x.byteOffset,x.byteLength).equals(y))throw Error('GLB reimport cannot change embedded images; replace extracted textures separately');
    }
}
