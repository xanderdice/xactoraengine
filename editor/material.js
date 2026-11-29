import { toLinear, toSRGB } from '../src/gpu/textures.js';
import { specularPolicy } from '../src/renderer/material-policy.js';
import { assetIdValid } from './projects.js';
import { labelControl, selectControl, componentSection } from './fields.js';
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

export function renderMaterialFields(container, material, choices, onSave, t, chooseTexture, readTexture){
    const doc=container.ownerDocument,fieldset=doc.createElement('fieldset'),legend=doc.createElement('legend');fieldset.className='component component-body';fieldset.append(legend);
    const sg=material.workflow==='specularGlossiness';
    legend.textContent=sg?'PBR Specular Glossiness':'PBR Metallic Roughness';
    let body;
    function section(label){body=componentSection(fieldset,t(label));body.parentElement.classList.add('material-section');}
    function field(label,control){labelControl(body,t(label),control);return control;}
    function number(label,value,max=1){const input=doc.createElement('input');input.type='number';input.min='0';input.max=String(max);input.step='any';input.required=true;input.value=value;return field(label,input);}
    function select(label,items,value){return field(label,selectControl(doc,items,value));}
    // Swatches belong only to the mounted inspector. Serialize raster reads and
    // reuse another slot's visible canvas instead of decoding the same asset again.
    const maps={};let swatchReads=Promise.resolve();
    function colorSwatch(inputs){
        const swatch=doc.createElement('output'),sample=doc.createElement('span'),picker=doc.createElement('input');
        swatch.className='material-color-swatch';picker.type='color';picker.setAttribute('aria-label',t('Color (sRGB)'));swatch.append(sample,picker);
        const update=()=>{
            const values=inputs.map(input=>input.valueAsNumber);
            if(!values.every(Number.isFinite))return;
            // SDR display only. Untouched channels (including HDR) and alpha stay authored.
            const rgb=values.slice(0,3).map(v=>Math.round(255*toSRGB(Math.max(0,Math.min(1,v)))));
            picker.value='#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('');
            sample.style.backgroundColor=`rgba(${rgb.join(',')},${Math.max(0,Math.min(1,values[3]??1))})`;
            swatch.title=values.join(', ');
        };
        for(const input of inputs)input.addEventListener('input',update);
        picker.addEventListener('change',()=>{
            const hex=picker.value;
            for(let i=0;i<3;i++){
                const byte=parseInt(hex.slice(1+i*2,3+i*2),16),input=inputs[i];
                if(byte!==Math.round(255*toSRGB(Math.max(0,Math.min(1,input.valueAsNumber)))))input.value=String(toLinear(byte/255));
            }
            update(); // The bubbling change uses the existing single material commit.
        });
        update();field('Color',swatch);
    }
    function map(slot,label=materialTextureSlots[slot]){
        const current=material.maps?.[slot]??'',control=doc.createElement('div'),button=doc.createElement('button'),clear=doc.createElement('button');
        control.className='material-map';button.type=clear.type='button';button.dataset.materialMap=slot;clear.dataset.clearMaterialMap=slot;
        clear.textContent='×';clear.title=t('Quitar textura');clear.setAttribute('aria-label',t('Quitar textura')+' · '+t(label));
        let revision=0;
        function set(id,path){
            const version=++revision;
            button.value=id;button.title=path||t('Sin textura');clear.disabled=!id;
            const label=doc.createElement('span');label.className='material-map-name';label.textContent=button.title;button.replaceChildren(label);
            const mime=textureMime(path);if(!id||!readTexture||!mime||mime==='image/ktx2')return;
            const valid=()=>button.isConnected&&revision===version;
            swatchReads=swatchReads.then(async()=>{
                if(!valid())return;
                try{
                    const source=Object.values(maps).find(other=>other!==button&&other.value===id&&other.querySelector('canvas'))?.querySelector('canvas')??await readTexture(id);
                    if(!source||!valid())return;
                    const canvas=doc.createElement('canvas');canvas.className='material-texture-swatch';canvas.width=source.width;canvas.height=source.height;
                    canvas.getContext('2d').drawImage(source,0,0);button.prepend(canvas);
                }catch(error){if(valid())console.warn('Material texture swatch:',id,error.message??error);}
            });
        }
        set(current,choices.find(a=>a.id===current)?.path??current);
        button.onclick=()=>chooseTexture(button.value,async(id,path)=>{if(id!==button.value)set(id,path);await commit();});
        clear.onclick=()=>{set('','');void commit();};control.append(button,clear);field(label,control);maps[slot]=button;
    }
    section('Color base');map('texture');
    const base=material.baseColor.map((v,i)=>number(['R','G','B','A'][i],v));colorSwatch(base);
    section(sg?'Specular Glossiness':'Metallic Roughness');
    const roughness=number(sg?'Glossiness':'Roughness',sg?1-material.roughness:material.roughness),metallic=sg?null:number('Metallic',material.metallic);
    if(!sg)map('ormMap');
    section('Specular');if(!sg)map('specularMap');map('specularColorMap',sg?'Specular Glossiness (RGBA)':'Specular Color (RGB)');
    const specularFactor=sg?null:number('Specular',material.specularFactor??1),specularColor=(material.specularColor??[1,1,1]).map((v,i)=>number('Specular '+['R','G','B'][i],v,sg?1:65504));
    colorSwatch(specularColor);
    section('Normal');map('normalMap');const normalScale=number('Escala normal',material.normalScale??1,65504);
    section('Oclusión ambiental');map('aoMap');const aoStrength=number('Intensidad AO',material.aoStrength??1);
    section('Emisión');map('emissiveMap');const emission=(material.emissiveColor??[0,0,0]).map((v,i)=>number('HDR '+['R','G','B'][i],v,65504));
    colorSwatch(emission);
    section('Renderizado');
    const unlit=doc.createElement('input');unlit.type='checkbox';unlit.checked=material.unlit??false;field('Sin iluminación',unlit);
    const alphaMode=select('Modo alfa',[['opaque',t('Opaco')],['mask',t('Recorte')],['blend',t('Transparente')]],material.alphaMode??'opaque');
    const alphaCutoff=number('Umbral alfa',material.alphaCutoff??.5);
    // Compare only editable fields, including their displayed defaults. An unchanged
    // confirmation must not rewrite .mat, recreate GPU material or invalidate previews.
    const values=()=>({unlit:unlit.checked,baseColor:base.map(i=>i.valueAsNumber),roughness:sg?1-roughness.valueAsNumber:roughness.valueAsNumber,metallic:metallic?.valueAsNumber??0,
        specularFactor:specularFactor?.valueAsNumber??1,specularColor:specularColor.map(i=>i.valueAsNumber),
        maps:Object.fromEntries(Object.entries(maps).filter(([,i])=>i.value).map(([slot,i])=>[slot,i.value])),alphaMode:alphaMode.value,alphaCutoff:alphaCutoff.valueAsNumber,
        normalScale:normalScale.valueAsNumber,aoStrength:aoStrength.valueAsNumber,emissiveColor:emission.map(i=>i.valueAsNumber)});
    let committed=JSON.stringify(values());
    const commit=async()=>{
        if(fieldset.disabled||![...fieldset.querySelectorAll('input')].every(i=>i.reportValidity()))return;
        const next=values(),json=JSON.stringify(next);
        if(json===committed)return;
        fieldset.disabled=true;
        try{if(await onSave({...material,...next})===true)committed=json;}finally{fieldset.disabled=false;}
    };fieldset.onchange=commit;container.append(fieldset);
    if(material.guid){const label=doc.createElement('p');label.textContent='GUID: '+material.guid;label.style.overflowWrap='anywhere';container.append(label);}
    if(material.gltf){
        const details=doc.createElement('details'),summary=doc.createElement('summary'),note=doc.createElement('p'),source=doc.createElement('textarea');
        summary.textContent=t('Datos GLB originales');note.textContent=t('Procedencia y valores glTF. Los efectos no soportados son sólo datos conservados.');
        source.readOnly=true;source.rows=12;source.style.width='100%';details.addEventListener('toggle',()=>{if(details.open&&!source.value)source.value=JSON.stringify(material.gltf,null,2);});details.append(summary,note,source);container.append(details);
    }
}
