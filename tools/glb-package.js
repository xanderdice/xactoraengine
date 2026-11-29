import { isDeepStrictEqual } from 'node:util';
import { parseGLB, viewBytes, glbTextureSource, glbMaterialRecipe, glbTextureUVSupported } from '../src/assets/glb.js';
import { sourceAssetGuid, gltfMaterialMetadata } from '../src/assets/gltf-material.js';
import { materialDocument } from '../editor/material.js';
import { ASSET_LIMIT, JSON_LIMIT } from '../editor/projects.js';

const extensions=new Map([['image/png','png'],['image/jpeg','jpg'],['image/webp','webp'],['image/ktx2','ktx2']]);
const label=(value)=>typeof value==='string'?value.replace(/[^\p{L}\p{N}_-]+/gu,'_').slice(0,60).replace(/^_+|_+$/g,''):'';
// Authoring only: one original binary, lossless embedded images, and indexed
// subasset references. No geometry/animation conversion or GPU allocations here.
export function planGLBPackage(name,bytes,register){
    const asset=parseGLB(bytes),j=asset.json,entries=[],counts={models:1,textures:0,materials:0,meshes:0,animations:0,skeletons:0,morphs:0};
    let extractedBytes=0;
    function add(file,data,registeredId){
        if(entries.length>=1024)throw Error('GLB package exceeds 1024 files');
        if(data!==bytes){extractedBytes+=data.byteLength;if(extractedBytes>ASSET_LIMIT)throw Error(`GLB extracted assets exceed ${ASSET_LIMIT/1048576} MiB`);}
        const id=registeredId??register(file);entries.push({file,data,id});return id;
    }
    const source=add(name,bytes);
    function filename(kind,index,entry,suffix){const authored=label(entry.name);return `${kind}_${index}${authored?'_'+authored:''}.${suffix}`;}
    function descriptor(kind,index,entry,extra){const file=filename(kind,index,entry,kind+'.json');return add(file,Buffer.from(JSON.stringify({version:1,source,index,name:typeof entry.name==='string'?entry.name:'',...extra},null,2)+'\n'),register(file,sourceAssetGuid(entry)));}
    for(const key of ['images','textures','materials','meshes','animations','skins'])if(j[key]!==undefined&&!Array.isArray(j[key]))throw Error('Invalid GLB '+key);
    const images=(j.images??[]).map((image,index)=>{
        const ext=extensions.get(image.mimeType);if(!ext||image.uri!==undefined)throw Error('Unsupported or external GLB image');
        const data=viewBytes(asset,image.bufferView);if(!data.byteLength)throw Error('Empty GLB image');counts.textures++;
        const file=filename('texture',index,image,ext);return add(file,data,register(file,sourceAssetGuid(image)));
    });
    function addMaterial(entry,index){
        const file=filename('material',index??'default',entry,'mat'),sourceGuid=sourceAssetGuid(entry),id=register(file,sourceGuid);
        const {properties,maps}=glbMaterialRecipe(asset,index,{metadataOnly:true}),{color,alphaMode,...rest}=properties,refs={};
        // Preserve unsupported UV mappings in provenance, never render them with incorrect UV0.
        for(const [slot,info] of Object.entries(maps))if(info&&glbTextureUVSupported(info)){const {index}=glbTextureSource(asset,info);refs[slot]=images[index];}
        if(entry.occlusionTexture&&!refs.aoMap&&!(refs.ormMap&&maps.aoMap===null))rest.aoStrength=0;
        const document=materialDocument({version:1,guid:sourceGuid??id,baseColor:color,alphaMode:alphaMode.toLowerCase(),...rest,maps:refs,gltf:gltfMaterialMetadata(j,index,source,images)});counts.materials++;
        const data=Buffer.from(JSON.stringify(document,null,2)+'\n');if(data.byteLength>JSON_LIMIT)throw Error('Material JSON exceeds 2 MiB');
        return add(file,data,id);
    }
    const materials=(j.materials??[]).map(addMaterial);
    let defaultMaterial;
    for(const [index,mesh] of (j.meshes??[]).entries()){
        if(!Array.isArray(mesh.primitives)||!mesh.primitives.length)throw Error('Invalid GLB mesh');
        descriptor('mesh',index,mesh,{primitives:mesh.primitives.map(p=>{if(p.material===undefined)return {material:defaultMaterial??=addMaterial({},null)};if(!Number.isInteger(p.material)||!materials[p.material])throw Error('Invalid GLB material index');return {material:materials[p.material]};})});counts.meshes++;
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
// source layout stays compatible. Reimport resets material recipes; image bytes stay fixed.
export function validateGLBReimport(previous,next){
    const a=parseGLB(previous),b=parseGLB(next);
    for(const asset of [a,b]){
        delete asset.json.asset.generator;
        // Material indices, names and authored identity must remain stable. Values may change.
        if(asset.json.materials)asset.json.materials=asset.json.materials.map(m=>({name:m.name,identity:sourceAssetGuid(m)}));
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
