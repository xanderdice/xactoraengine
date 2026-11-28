import { assetIdValid } from './projects.js';
// One authoring contract, shared with the local project service. Linear PBR values.
export const materialTextureSlots=Object.freeze({texture:'Color base',normalMap:'Normal',ormMap:'ORM (R: AO, G: roughness, B: metallic)',aoMap:'Oclusión ambiental',emissiveMap:'Emisión'});
export function sameMaterialMaps(a={},b={}){return Object.keys(a).length===Object.keys(b).length&&Object.entries(a).every(([slot,id])=>b[slot]===id);}
export const isMaterialAsset=path=>/\.(mat|material\.json)$/i.test(path);
const imageTypes=Object.freeze({png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',ktx2:'image/ktx2'});
export function textureMime(path){const extension=/\.([a-z0-9]+)$/i.exec(path)?.[1].toLowerCase();return Object.hasOwn(imageTypes,extension)?imageTypes[extension]:undefined;}
const unit=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1;
const hdr=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=65504;
const vector=(v,n,valid)=>Array.isArray(v)&&v.length===n&&v.every(valid);
export function materialDocument(value){
    if(!value||value.version!==1||Object.keys(value).some(k=>!['version','baseColor','roughness','metallic','maps','emissiveColor','alphaMode','alphaCutoff','normalScale','aoStrength','unlit'].includes(k)))throw Error('Unsupported material document');
    if(!vector(value.baseColor,4,unit)||!unit(value.roughness)||!unit(value.metallic))throw Error('Invalid PBR values (0–1)');
    const result={version:1,baseColor:value.baseColor.slice(),roughness:value.roughness,metallic:value.metallic};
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
    if(value.emissiveColor!==undefined){if(!vector(value.emissiveColor,3,hdr))throw Error('Invalid HDR emissive color');result.emissiveColor=value.emissiveColor.slice();}
    if(value.alphaMode!==undefined){if(!['opaque','mask','blend'].includes(value.alphaMode))throw Error('Invalid alpha mode');result.alphaMode=value.alphaMode;}
    for(const key of ['alphaCutoff','aoStrength','normalScale'])if(value[key]!==undefined){
        if(!(key==='normalScale'?hdr:unit)(value[key]))throw Error('Invalid '+key);result[key]=value[key];
    }
    return result;
}
export function createAuthoredMaterial(renderer,document,textures={}){
    const {version,baseColor,maps,...options}=materialDocument(document);
    return renderer.createMaterial({color:baseColor,...options,...textures});
}

export function renderMaterialFields(container, material, choices, onSave, t){
    const doc=container.ownerDocument,fieldset=doc.createElement('fieldset'),legend=doc.createElement('legend');legend.textContent='PBR';fieldset.className='component component-body';fieldset.append(legend);
    function field(label,control){const row=doc.createElement('label');const name=doc.createElement('span');name.textContent=t(label);row.append(name,control);fieldset.append(row);return control;}
    function number(label,value,max=1){const input=doc.createElement('input');input.type='number';input.min='0';input.max=String(max);input.step='any';input.required=true;input.value=value;return field(label,input);}
    function select(label,items,value){const input=doc.createElement('select');for(const [id,name] of items){const option=doc.createElement('option');option.value=id;option.textContent=name;input.append(option);}input.value=value;return field(label,input);}
    const maps={};
    for(const [slot,label] of Object.entries(materialTextureSlots)){
        const current=material.maps?.[slot]??'',items=[['',t('Sin textura')],...choices.map(a=>[a.id,a.path])];
        if(current&&!choices.some(a=>a.id===current))items.push([current,current]);
        maps[slot]=select(label,items,current);
    }
    const unlit=doc.createElement('input');unlit.type='checkbox';unlit.checked=material.unlit??false;field('Sin iluminación',unlit);
    const alphaMode=select('Modo alfa',[['opaque',t('Opaco')],['mask',t('Recorte')],['blend',t('Transparente')]],material.alphaMode??'opaque');
    const alphaCutoff=number('Umbral alfa',material.alphaCutoff??.5),normalScale=number('Escala normal',material.normalScale??1,65504),aoStrength=number('Intensidad AO',material.aoStrength??1);
    const emission=(material.emissiveColor??[0,0,0]).map((v,i)=>number('HDR '+['R','G','B'][i],v,65504));
    const base=material.baseColor.map((v,i)=>number(['R','G','B','A'][i],v));
    const roughness=number('Roughness',material.roughness),metallic=number('Metallic',material.metallic);
    const commit=async()=>{
        if(![...fieldset.querySelectorAll('input')].every(i=>i.reportValidity()))return;
        fieldset.disabled=true;
        try{await onSave({version:1,unlit:unlit.checked,baseColor:base.map(i=>i.valueAsNumber),roughness:roughness.valueAsNumber,metallic:metallic.valueAsNumber,
            maps:Object.fromEntries(Object.entries(maps).filter(([,i])=>i.value).map(([slot,i])=>[slot,i.value])),alphaMode:alphaMode.value,alphaCutoff:alphaCutoff.valueAsNumber,
            normalScale:normalScale.valueAsNumber,aoStrength:aoStrength.valueAsNumber,emissiveColor:emission.map(i=>i.valueAsNumber)});}finally{fieldset.disabled=false;}
    };fieldset.onchange=commit;container.append(fieldset);
}
