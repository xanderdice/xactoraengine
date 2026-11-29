// Lossless authoring metadata. Runtime PBR is deliberately separate: these
// properties must not imply that an unsupported shader feature is rendered.
const extensionDefaults={
    KHR_materials_clearcoat:{clearcoatFactor:0,clearcoatTexture:null,clearcoatRoughnessFactor:0,clearcoatRoughnessTexture:null,clearcoatNormalTexture:null},
    KHR_materials_transmission:{transmissionFactor:0,transmissionTexture:null},
    KHR_materials_volume:{thicknessFactor:0,thicknessTexture:null,attenuationDistance:null,attenuationColor:[1,1,1]},
    KHR_materials_ior:{ior:1.5},
    KHR_materials_specular:{specularFactor:1,specularTexture:null,specularColorFactor:[1,1,1],specularColorTexture:null},
    KHR_materials_sheen:{sheenColorFactor:[0,0,0],sheenColorTexture:null,sheenRoughnessFactor:0,sheenRoughnessTexture:null},
    KHR_materials_iridescence:{iridescenceFactor:0,iridescenceTexture:null,iridescenceIor:1.3,iridescenceThicknessMinimum:100,iridescenceThicknessMaximum:400,iridescenceThicknessTexture:null},
    KHR_materials_anisotropy:{anisotropyStrength:0,anisotropyRotation:0,anisotropyTexture:null},
    KHR_materials_dispersion:{dispersion:0},
    KHR_materials_emissive_strength:{emissiveStrength:1},
    KHR_materials_diffuse_transmission:{diffuseTransmissionFactor:0,diffuseTransmissionTexture:null,diffuseTransmissionColorFactor:[1,1,1],diffuseTransmissionColorTexture:null},
    KHR_materials_pbrSpecularGlossiness:{diffuseFactor:[1,1,1,1],diffuseTexture:null,specularFactor:[1,1,1],glossinessFactor:1,specularGlossinessTexture:null}
};

// Color interpretation belongs to each binding, not the shared image.
const textureSemantics={
    baseColorTexture:['srgb','RGB:color A:linear alpha'],
    metallicRoughnessTexture:['linear','G:roughness B:metallic'],
    normalTexture:['linear','RGB'],occlusionTexture:['linear','R'],emissiveTexture:['srgb','RGB'],
    clearcoatTexture:['linear','R'],clearcoatRoughnessTexture:['linear','G'],clearcoatNormalTexture:['linear','RGB'],
    transmissionTexture:['linear','R'],thicknessTexture:['linear','G'],
    specularTexture:['linear','A'],specularColorTexture:['srgb','RGB'],
    sheenColorTexture:['srgb','RGB'],sheenRoughnessTexture:['linear','A'],
    iridescenceTexture:['linear','R'],iridescenceThicknessTexture:['linear','G'],
    anisotropyTexture:['linear','RG:direction B:strength'],
    diffuseTransmissionTexture:['linear','A'],diffuseTransmissionColorTexture:['srgb','RGB'],
    diffuseTexture:['srgb','RGB:color A:linear alpha'],specularGlossinessTexture:['srgb','RGB:specular A:linear glossiness']
};

export function sourceAssetGuid(asset){
    for(const object of [asset.extras,asset])for(const key of ['guid','GUID','uuid','UUID','materialGuid','materialGUID','uniqueId','uniqueID','id','Id','ID']){
        const value=object?.[key];
        if(typeof value==='string'&&value.trim()&&value.length<=512)return value;
        if(Number.isSafeInteger(value))return String(value);
    }
    return null;
}

// Null denotes an absent texture or unbounded attenuation distance (JSON has
// no Infinity). presentExtensions distinguishes absent extensions from defaults.
export function gltfMaterialMetadata(json,index,model,images){
    const original=json.materials?.[index]??{},material=structuredClone(original);
    const presentExtensions=Object.keys(material.extensions??{});
    material.name??=null;material.extras??=null;
    material.pbrMetallicRoughness={baseColorFactor:[1,1,1,1],baseColorTexture:null,metallicFactor:1,roughnessFactor:1,metallicRoughnessTexture:null,...material.pbrMetallicRoughness};
    for(const [key,value] of Object.entries({normalTexture:null,occlusionTexture:null,emissiveTexture:null,emissiveFactor:[0,0,0],alphaMode:'OPAQUE',alphaCutoff:.5,doubleSided:false}))if(!Object.hasOwn(material,key))material[key]=value;
    material.extensions??={};
    for(const [name,defaults] of Object.entries(extensionDefaults))material.extensions[name]={...structuredClone(defaults),...material.extensions[name]};
    material.extensions.KHR_materials_unlit??=null;
    const textures={};
    function textureInfo(owner,key,path){
        const info=owner[key];if(!info)return;
        const i=info.index,texture=json.textures?.[i];if(!Number.isInteger(i)||!texture)throw Error('Invalid GLB material texture index');
        const source=texture.extensions?.KHR_texture_basisu?.source??texture.extensions?.EXT_texture_webp?.source??texture.source;
        if(!Number.isInteger(source)||!images[source])throw Error('Invalid GLB material texture image');
        const sampler=texture.sampler===undefined?{}:json.samplers?.[texture.sampler];if(!sampler)throw Error('Invalid GLB texture sampler');
        const transform=info.extensions?.KHR_texture_transform;
        // Keep transform presence distinct; fill its defaults only when authored.
        info.extensions??={};
        info.extensions.KHR_texture_transform=transform?{offset:[0,0],scale:[1,1],rotation:0,texCoord:info.texCoord??0,...transform}:null;
        info.texCoord??=0;
        if(key==='normalTexture'||key==='clearcoatNormalTexture')info.scale??=1;
        if(key==='occlusionTexture')info.strength??=1;
        const binding=textures[i]??={asset:images[source],texture:structuredClone(texture),sampler:{magFilter:null,minFilter:null,wrapS:10497,wrapT:10497,...structuredClone(sampler)},image:structuredClone(json.images[source]),uses:{}};
        const [colorSpace,channels]=textureSemantics[key];
        binding.uses[path]={colorSpace,channels};
    }
    const owners=[['',material],['pbrMetallicRoughness.',material.pbrMetallicRoughness],...Object.keys(extensionDefaults).map(name=>['extensions.'+name+'.',material.extensions[name]])];
    for(const [prefix,owner] of owners)for(const key of Object.keys(owner))if(Object.hasOwn(textureSemantics,key)&&owner[key])textureInfo(owner,key,prefix+key);
    return {model,index,material,presentExtensions,textures};
}
