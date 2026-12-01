import { specularPolicy } from '../renderer/material-policy.js';
import { assetIdValid } from './asset-input.js';
// One authoring contract, shared with the local project service. Linear PBR values.
export const materialTextureSlots=Object.freeze({texture:'Color base',normalMap:'Normal',ormMap:'ORM (R: AO, G: roughness, B: metallic)',aoMap:'Oclusión ambiental',emissiveMap:'Emisión',specularMap:'Specular (A)',specularColorMap:'Specular RGB / Glossiness A'});
export function sameMaterialMaps(a={},b={}){return Object.keys(a).length===Object.keys(b).length&&Object.entries(a).every(([slot,id])=>b[slot]===id);}
export const isMaterialAsset=path=>/\.(mat|material\.json)$/i.test(path);
const imageTypes=Object.freeze({png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',ktx2:'image/ktx2'});
export function textureMime(path){const extension=/\.([a-z0-9]+)$/i.exec(path)?.[1].toLowerCase();return Object.hasOwn(imageTypes,extension)?imageTypes[extension]:undefined;}
const unit=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1;
const hdr=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=65504;
const vector=(v,n,valid)=>Array.isArray(v)&&v.length===n&&v.every(valid);
const record=value=>!!value&&Object.getPrototypeOf(value)===Object.prototype;
export function materialDocument(value,{includeProvenance=true}={}){
    if(!value||value.version!==1||Object.keys(value).some(k=>!['version','guid','gltf','baseColor','roughness','metallic','maps','emissiveColor','alphaMode','alphaCutoff','normalScale','aoStrength','unlit','workflow','specularFactor','specularColor'].includes(k)))throw Error('Unsupported material document');
    if(!vector(value.baseColor,4,unit)||!unit(value.roughness)||!unit(value.metallic))throw Error('Invalid PBR values (0–1)');
    const result={version:1,baseColor:value.baseColor.slice(),roughness:value.roughness,metallic:value.metallic};
    if(value.guid!==undefined){if(typeof value.guid!=='string'||!value.guid.trim()||value.guid.length>512)throw Error('Invalid material GUID');result.guid=value.guid;}
    if(value.gltf!==undefined){
        const source=value.gltf;
        if(!record(source)||!assetIdValid(source.model)||(source.index!==null&&(!Number.isInteger(source.index)||source.index<0))||!record(source.material)||!Array.isArray(source.presentExtensions)||!source.presentExtensions.every(x=>typeof x==='string')||!record(source.textures)||Object.entries(source.textures).some(([key,info])=>!/^\d+$/.test(key)||!assetIdValid(info?.asset)))throw Error('Invalid GLB material provenance');
        if(includeProvenance)result.gltf=structuredClone(source);
    }
    if(value.unlit!==undefined){if(typeof value.unlit!=='boolean')throw Error('Invalid unlit flag');result.unlit=value.unlit;}
    if(value.maps!==undefined){
        if(!value.maps||Object.getPrototypeOf(value.maps)!==Object.prototype)throw Error('Invalid texture references');
        const maps={};
        for(const [slot,id] of Object.entries(value.maps)){
            if(!Object.hasOwn(materialTextureSlots,slot)||!assetIdValid(id))throw Error('Invalid texture reference');
            maps[slot]=id;
        }
        result.maps=maps;
    }
    specularPolicy({...value,...value.maps});
    if(value.workflow!==undefined)result.workflow=value.workflow;
    if(value.specularFactor!==undefined)result.specularFactor=value.specularFactor;
    if(value.specularColor!==undefined){if(!Array.isArray(value.specularColor))throw Error('Invalid specular color');result.specularColor=value.specularColor.slice();}
    if(value.emissiveColor!==undefined){if(!vector(value.emissiveColor,3,hdr))throw Error('Invalid HDR emissive color');result.emissiveColor=value.emissiveColor.slice();}
    if(value.alphaMode!==undefined){if(!['opaque','mask','blend'].includes(value.alphaMode))throw Error('Invalid alpha mode');result.alphaMode=value.alphaMode;}
    for(const key of ['alphaCutoff','aoStrength','normalScale'])if(value[key]!==undefined){
        if(!(key==='normalScale'?hdr:unit)(value[key]))throw Error('Invalid '+key);result[key]=value[key];
    }
    return result;
}
// The original identity and source data are not editable PBR values.
export function mergeMaterialDocument(previous,value,options){
    if(previous.guid!==undefined&&value?.guid!==undefined&&value.guid!==previous.guid)throw Error('Material GUID is immutable');
    return materialDocument({...value,...(previous.guid===undefined?{}:{guid:previous.guid}),...(previous.gltf===undefined?{}:{gltf:previous.gltf})},options);
}
// Scene entries are derived render recipes, without bulky GLB provenance.
export function materialSnapshot(document){return materialDocument(document,{includeProvenance:false});}
export function createAuthoredMaterial(renderer,document,textures={}){
    // ProjectResources passes a validated, detached render recipe.
    const {guid,version,baseColor,maps,...options}=document;
    return renderer.createMaterial({color:baseColor,...options,...textures});
}

export function newMaterialDocument(){return {version:1,baseColor:[1,1,1,1],roughness:.65,metallic:0};}
