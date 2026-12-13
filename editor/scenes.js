import { SCENE_LIMIT } from './projects.js';
export function snapshotJSON(document){
    const json=JSON.stringify(document);
    // UTF-8 uses at most three bytes per UTF-16 code unit, including surrogates.
    // Only ambiguous sizes require allocating a Blob to measure exact bytes.
    if(json.length>SCENE_LIMIT||(json.length>Math.floor(SCENE_LIMIT/3)&&new Blob([json]).size>SCENE_LIMIT))throw Error('Escena supera 8 MiB');
    return json;
}
export { isPrefabAsset, prefabDocument } from '../src/core/scene.js';
export * from '../src/core/scene-references.js';

import {t} from './i18n.js';
import {runtimeSettingsSchema,runtimeFieldValue} from '../src/assets/project-settings.js';
import {runtimeOptions,resolutionLabel,parseResolution} from './preferences.js';
import {ENVIRONMENT_FACES,isEnvironmentVideoAsset} from '../src/assets/environment-document.js';
import {sceneSettingsSchema} from '../src/core/scene-settings.js';
import {componentSection,labelControl,selectControl,colorControl} from './fields.js';
const sectionIcons=Object.freeze({environment:'sphere',background:'image',lighting:'sun',fog:'fog',weather:'weather',wind:'wind',physics:'box',rendering:'camera',lightmapping:'light',globalIllumination:'sun',shadows:'sun',volumetricLighting:'light',streak:'light',flare:'sun',vignette:'frame',autoExposure:'eye',grading:'settings',lut:'image',aa:'grid',sharpen:'frame'});
// The authoring schema supplies every field; this is presentation, not validation.
export function renderSceneSettings(form,name,settings,change,listHDR,backgroundInfo,cubeAuthoring){
    const doc=form.ownerDocument;form.replaceChildren();
    const title=doc.createElement('h3');title.textContent=name;form.append(title);
    function section(parent,schema,data,path){
        let hdrDraft=false,assetInput,modeInput,note;
        const isLighting=path.join('.')==='environment.lighting';
        for(const [key,d] of Object.entries(schema)){
            const next=[...path,key],value=data[key];
            if(!Object.hasOwn(d,'value')){const body=componentSection(parent,key,true),heading=body.previousElementSibling,icon=doc.createElement('span');icon.dataset.icon=sectionIcons[key]??'settings';icon.setAttribute('aria-hidden','true');heading.prepend(icon);section(body,d,value,next);continue;}
            if(d.manualPreset&&data[d.manualPreset]!=='manual')continue;
            if(key==='videoUpdateHz'&&(!isLighting||data.source!=='background'||settings.environment.background.type!=='video'))continue;
            if(key.startsWith('video')&&!isLighting&&data.type!=='video'&&backgroundInfo?.projection!=='video')continue;
            let input;
            const commit=v=>change(next,v);
            if(d.assetKind==='environmentHDR'){
                input=assetInput=selectControl(doc,[['','—'],...(value?[[value,value]]:[])],value);
                const itemsById=new Map();input.disabled=true;
                void Promise.resolve().then(listHDR).then(items=>{if(!input.isConnected)return;const eligible=isLighting?items.filter(a=>!isEnvironmentVideoAsset(a.path)):items;for(const a of eligible)itemsById.set(a.id,a);input.replaceChildren(...selectControl(doc,[['','—'],...eligible.map(a=>[a.id,a.path])],value).children);input.value=value;input.disabled=false;if(hdrDraft)input.focus();}).catch(error=>{input.title=String(error.message??error);if(note){note.hidden=false;note.textContent=input.title;}});
                input.onchange=()=>{if(isLighting){if(input.value)change(path,{...data,source:'asset',asset:input.value});else if(!hdrDraft)change(path,{...data,source:'procedural',asset:''});return;}
                    if(input.value){const item=itemsById.get(input.value);change(path,{...data,type:data.type==='solid'&&!hdrDraft?'solid':isEnvironmentVideoAsset(item?.path??'')?'video':'hdr',asset:input.value});}else if(!hdrDraft)change(path,{...data,type:data.type==='solid'?'solid':'procedural',asset:''});};
            }else if(d.options){
                input=selectControl(doc,d.options.map(v=>[v,key==='type'&&schema.asset?.assetKind==='environmentHDR'&&v==='hdr'?t('Imagen de entorno'):v==='video'?t('Video panorámico'):isLighting&&key==='source'?t(({background:'Compartir fondo',asset:'Imagen IBL independiente',procedural:'Cielo procedural'})[v]):v]),value);
                if(isLighting&&key==='source'){
                    modeInput=input;note=doc.createElement('p');note.className='readonly';note.hidden=true;note.textContent=t('Seleccioná una imagen IBL estática.');
                    input.onchange=()=>{hdrDraft=input.value==='asset'&&!data.asset;note.hidden=!hdrDraft;if(hdrDraft){assetInput?.focus();return;}change(path,{...data,source:input.value,asset:input.value==='asset'?data.asset:''});};
                }else if(key==='type'&&schema.asset?.assetKind==='environmentHDR'){
                    modeInput=input;note=doc.createElement('p');note.className='readonly';note.hidden=true;note.textContent=t('Seleccioná una panorámica HDR, PNG, JPG, WebP, MP4, WebM o un cubemap.');
                    input.onchange=()=>{hdrDraft=['hdr','video'].includes(input.value)&&(!data.asset||input.value!==data.type);note.hidden=!hdrDraft;if(hdrDraft){assetInput?.focus();return;}commit(input.value);};
                }else input.onchange=()=>commit(typeof value==='number'?Number(input.value):input.value);
            }else if(Array.isArray(value)){
                input=doc.createElement('div');input.className='vector';input.style.gridTemplateColumns=`repeat(${value.length},minmax(0,1fr))`;
                const fields=value.map((v,i)=>{const f=doc.createElement('input');f.type='number';f.step='any';f.min=d.min;f.max=d.max;f.value=v;f.setAttribute('aria-label',key+' '+(d.valueType==='linearColor'?'RGBA':'XYZW')[i]);input.append(f);return f;});
                for(const f of fields)f.onchange=()=>{if(fields.every(e=>e.value!==''&&e.validity.valid))commit(fields.map(e=>e.valueAsNumber));};
                if(d.valueType==='linearColor'){const combined=doc.createElement('div');combined.className='color-vector';combined.append(colorControl(doc,key,value,commit),input);input=combined;}
            }else{input=doc.createElement('input');if(typeof value==='boolean'){input.type='checkbox';input.checked=value;input.onchange=()=>commit(input.checked);}else{input.type='number';input.step=d.integer?'1':'any';input.min=d.min;input.max=d.max;input.value=value;input.onchange=()=>{if(input.value!==''&&input.validity.valid)commit(input.valueAsNumber);};}}
            if(Array.isArray(value)){
                const row=doc.createElement('div'),name=doc.createElement('span');row.className='property-row vector-property';name.className='property-label';name.textContent=key;row.append(name,input);parent.append(row);
            }else labelControl(parent,key==='videoFrameRate'?t('FPS del fondo (0 = original)'):key==='videoUpdateHz'?t('Frecuencia IBL (Hz, 0 = auto)'):isLighting&&key==='asset'?t('Imagen IBL independiente'):key,input);
            if(input===assetInput&&backgroundInfo&&!isLighting){const kind=backgroundInfo.projection==='cube'?'Cubemap ×6':backgroundInfo.range??'HDR';const info=doc.createElement('p');info.className='readonly';info.textContent=backgroundInfo.status==='not-required'?`${kind} ${backgroundInfo.width} × ${backgroundInfo.height} · IBL · 0 bytes background`:backgroundInfo.status==='loading'?`${kind} ${backgroundInfo.width} × ${backgroundInfo.height} · ${t('Cargando')}…`:backgroundInfo.status==='independent-sky-unavailable'?`${t('Fondo no disponible')} (${backgroundInfo.reason})`:backgroundInfo.status==='native'?`${kind} ${backgroundInfo.width} × ${backgroundInfo.height} · ${t('Resolución original')}${backgroundInfo.format==='bc6h-rgb-ufloat'?' · BC6H':''}`:`${kind} ${backgroundInfo.width} × ${backgroundInfo.height} · ${t('Fondo IBL reducido')} (${backgroundInfo.status})`;parent.append(info);}
            if(input===modeInput)parent.append(note);
        }
        if(schema.asset?.assetKind==='environmentHDR'&&cubeAuthoring){
            const toggle=doc.createElement('button');toggle.type='button';toggle.dataset.icon='image';toggle.textContent=t('Crear cubemap…');parent.append(toggle);
            const panel=doc.createElement('div');panel.hidden=true;parent.append(panel);
            const name=doc.createElement('input');name.type='text';name.value='Cubemap';labelControl(panel,t('Nombre'),name);
            const faces={},save=doc.createElement('button');save.type='button';save.textContent=t('Crear y aplicar cubemap');save.disabled=true;
            for(const face of ENVIRONMENT_FACES){const pick=doc.createElement('button');pick.type='button';pick.textContent=t('Elegir imagen…');labelControl(panel,face,pick);
                pick.onclick=()=>cubeAuthoring.choose((id,path)=>{if(!pick.isConnected)return;faces[face]=id;pick.textContent=path;pick.title=path;save.disabled=ENVIRONMENT_FACES.some(key=>!faces[key]);},faces[face]);}
            panel.append(save);toggle.onclick=()=>{panel.hidden=!panel.hidden;};
            save.onclick=async()=>{if(save.disabled)return;save.disabled=true;try{const item=await cubeAuthoring.create(name.value,faces);if(item&&panel.isConnected)await change(path,isLighting?{...data,source:'asset',asset:item.id}:{...data,type:'hdr',asset:item.id});}finally{if(panel.isConnected)save.disabled=false;}};
        }
    }
    const {environment,rendering,physics,lightmapping,globalIllumination,shadows,volumetricLighting}=sceneSettingsSchema;
    const group=(title,parent=form)=>{const body=componentSection(parent,title,true),icon=doc.createElement('span');icon.dataset.icon=sectionIcons[title]??'settings';icon.setAttribute('aria-hidden','true');body.previousElementSibling.prepend(icon);return body;};
    const {background,lighting,...environmentFields}=environment;
    const env=group('environment');
    section(env,{background,lighting},settings.environment,['environment']);
    for(const [key,schema] of Object.entries({shadows,globalIllumination,volumetricLighting,lightmapping}))if(schema)section(group(key,env),schema,settings[key],[key]);
    section(env,environmentFields,settings.environment,['environment']);
    section(group('rendering'),rendering,settings.rendering,['rendering']);
    section(group('physics'),physics,settings.physics,['physics']);
}

// Shared runtime schema, same native controls as scene settings.
export function renderProjectRuntimeSettings(form,settings,change){
 const doc=form.ownerDocument;
 for(const [name,fields] of Object.entries(runtimeSettingsSchema)){
  const body=componentSection(form,name,true),icon=doc.createElement('span');icon.dataset.icon=name==='runtime'?'play':'settings';icon.setAttribute('aria-hidden','true');body.previousElementSibling.prepend(icon);
  for(const [key,d] of Object.entries(fields)){
   const nativeValue=runtimeFieldValue(settings,key),value=key==='resolution'?resolutionLabel(nativeValue):nativeValue,choices=key==='fps'?null:runtimeOptions(key,value)??d.options;
   const input=choices?selectControl(doc,choices.map(v=>[String(v),String(v)]),String(value)):doc.createElement('input');
   if(!choices){input.type=typeof value==='boolean'?'checkbox':'number';if(input.type==='checkbox')input.checked=value;else{input.min=d.min;if(Number.isFinite(d.max))input.max=d.max;input.step=d.integer?'1':'any';input.value=value;input.required=true;}}
   input.dataset.projectSetting=key;labelControl(body,key,input);
   input.onchange=()=>{if(!input.checkValidity())return;const v=key==='resolution'?parseResolution(input.value):typeof value==='boolean'?input.checked:typeof value==='number'?Number(input.value):input.value;change(key,v);};
  }
 }
}
