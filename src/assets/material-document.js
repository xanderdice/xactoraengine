import { specularPolicy } from '../renderer/material-policy.js';
import { assetIdValid } from './asset-input.js';
// One authoring contract, shared with the local project service. Linear PBR values.
export const materialTextureSlots=Object.freeze({texture:'Color base',normalMap:'Normal',ormMap:'ORM (R: AO, G: roughness, B: metallic)',aoMap:'Oclusión ambiental',emissiveMap:'Emisión',specularMap:'Specular (A)',specularColorMap:'Specular RGB / Glossiness A'});
export function sameMaterialMaps(a={},b={}){return Object.keys(a).length===Object.keys(b).length&&Object.entries(a).every(([slot,id])=>b[slot]===id);}
export const isMaterialAsset=path=>/\.(mat|material\.json)$/i.test(path);
const imageTypes=Object.freeze({png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',ktx2:'image/ktx2'});
export function textureMime(path){const extension=/\.([a-z0-9]+)$/i.exec(path)?.[1].toLowerCase();return Object.hasOwn(imageTypes,extension)?imageTypes[extension]:undefined;}
// The authored field contract is consumed by both the codec and Inspector.
// Identity, provenance and texture IDs have their own validation below.
export const materialFieldSchema=Object.freeze({
    baseColor:{kind:4,default:[1,1,1,1],max:1,required:true,color:true},
    roughness:{kind:'number',default:.65,max:1,required:true,sgDefault:0},
    metallic:{kind:'number',default:0,max:1,required:true,metallicOnly:true},
    workflow:{kind:'string',default:'metallicRoughness',options:['metallicRoughness','specularGlossiness'],readonly:true},
    specularFactor:{kind:'number',default:1,max:1,metallicOnly:true},
    specularColor:{kind:3,default:[1,1,1],max:65504,sgMax:1,color:true},
    normalScale:{kind:'number',default:1,max:65504},
    aoStrength:{kind:'number',default:1,max:1},
    emissiveColor:{kind:3,default:[0,0,0],max:65504,color:true},
    unlit:{kind:'boolean',default:false},
    alphaMode:{kind:'string',default:'opaque',options:['opaque','mask','blend']},
    alphaCutoff:{kind:'number',default:.5,max:1}
});
for(const field of Object.values(materialFieldSchema)){
    if(Array.isArray(field.default))Object.freeze(field.default);
    if(field.options)Object.freeze(field.options);
    Object.freeze(field);
}
export function materialFieldMax(field,document){return document.workflow==='specularGlossiness'?(field.sgMax??field.max):field.max;}
const record=value=>!!value&&Object.getPrototypeOf(value)===Object.prototype;
export function materialDocument(value,{includeProvenance=true}={}){
    if(!value||value.version!==1||Object.keys(value).some(k=>!['version','guid','gltf','maps'].includes(k)&&!Object.hasOwn(materialFieldSchema,k)))throw Error('Unsupported material document');
    const result={version:1};
    for(const [key,field] of Object.entries(materialFieldSchema)){
        const v=value[key];if(v===undefined&&!field.required)continue;
        const max=materialFieldMax(field,value),valid=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=max;
        const ok=typeof field.kind==='number'?Array.isArray(v)&&v.length===field.kind&&v.every(valid):field.kind==='number'?valid(v):typeof v===field.kind&&(!field.options||field.options.includes(v));
        if(!ok)throw Error('Invalid '+key);
        result[key]=Array.isArray(v)?v.slice():v;
    }
    if(value.guid!==undefined){if(typeof value.guid!=='string'||!value.guid.trim()||value.guid.length>512)throw Error('Invalid material GUID');result.guid=value.guid;}
    if(value.gltf!==undefined){
        const source=value.gltf;
        if(!record(source)||!assetIdValid(source.model)||(source.index!==null&&(!Number.isInteger(source.index)||source.index<0))||!record(source.material)||!Array.isArray(source.presentExtensions)||!source.presentExtensions.every(x=>typeof x==='string')||!record(source.textures)||Object.entries(source.textures).some(([key,info])=>!/^\d+$/.test(key)||!assetIdValid(info?.asset)))throw Error('Invalid GLB material provenance');
        if(includeProvenance)result.gltf=structuredClone(source);
    }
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

export function newMaterialDocument(){return {version:1,...Object.fromEntries(Object.entries(materialFieldSchema).filter(([,field])=>field.required).map(([key,field])=>[key,structuredClone(field.default)]))};}
