import { toLinear, toSRGB } from '../src/gpu/textures.js';
import { labelControl, selectControl, componentSection } from './fields.js';
import { materialTextureSlots, newMaterialDocument, textureMime } from '../src/assets/material-document.js';
export * from '../src/assets/material-document.js';
const materialHints={specularFactor:1,specularColor:[1,1,1],normalScale:1,aoStrength:1,emissiveColor:[0,0,0],unlit:false,alphaMode:'opaque',alphaCutoff:.5};
export function renderMaterialFields(container, material, choices, onSave, t, chooseTexture, readTexture, resetProperty){
    const doc=container.ownerDocument,fieldset=doc.createElement('fieldset'),legend=doc.createElement('legend');fieldset.className='component component-body';fieldset.append(legend);
    const sg=material.workflow==='specularGlossiness';
    legend.textContent=sg?'PBR Specular Glossiness':'PBR Metallic Roughness';
    const hints={...newMaterialDocument(),...materialHints};
    let body;
    function section(label){body=componentSection(fieldset,t(label));body.parentElement.classList.add('material-section');}
    function field(label,control,hint){
        const wrap=labelControl(body,t(label),control);
        if(hint!==undefined&&resetProperty)resetProperty(wrap,control,()=>{
            if(control.type==='checkbox')control.checked=hint;else control.value=hint;
            control.dispatchEvent(new Event('input',{bubbles:true}));
            control.dispatchEvent(new Event('change',{bubbles:true}));
        });
        return control;
    }
    function number(label,value,hint,max=1){const input=doc.createElement('input');input.type='number';input.min='0';input.max=String(max);input.step='any';input.required=true;input.value=value;return field(label,input,hint);}
    function select(label,items,value,hint){return field(label,selectControl(doc,items,value),hint);}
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
        const apply=async(id,path)=>{if(!button.isConnected||fieldset.disabled)return;if(id!==button.value)set(id,path);await commit();};
        button.onclick=()=>chooseTexture(button.value,apply);
        const accepts=ev=>!fieldset.disabled&&ev.dataTransfer?.types.includes('application/x-webgpu-texture');
        button.ondragover=ev=>{if(accepts(ev)){ev.preventDefault();ev.dataTransfer.dropEffect='copy';}};
        button.ondrop=ev=>{if(accepts(ev)){ev.preventDefault();const id=ev.dataTransfer.getData('application/x-webgpu-texture');if(id)chooseTexture(id,apply,true);}};
        clear.onclick=()=>{set('','');void commit();};control.append(button,clear);field(label,control);maps[slot]=button;
    }
    section('Color base');map('texture');
    const base=material.baseColor.map((v,i)=>number(['R','G','B','A'][i],v,hints.baseColor[i]));colorSwatch(base);
    section(sg?'Specular Glossiness':'Metallic Roughness');
    const roughness=number(sg?'Glossiness':'Roughness',sg?1-material.roughness:material.roughness,sg?1:hints.roughness),metallic=sg?null:number('Metallic',material.metallic,hints.metallic);
    if(!sg)map('ormMap');
    section('Specular');if(!sg)map('specularMap');map('specularColorMap',sg?'Specular Glossiness (RGBA)':'Specular Color (RGB)');
    const specularFactor=sg?null:number('Specular',material.specularFactor??hints.specularFactor,hints.specularFactor),specularColor=(material.specularColor??hints.specularColor).map((v,i)=>number('Specular '+['R','G','B'][i],v,hints.specularColor[i],sg?1:65504));
    colorSwatch(specularColor);
    section('Normal');map('normalMap');const normalScale=number('Escala normal',material.normalScale??hints.normalScale,hints.normalScale,65504);
    section('Oclusión ambiental');map('aoMap');const aoStrength=number('Intensidad AO',material.aoStrength??hints.aoStrength,hints.aoStrength);
    section('Emisión');map('emissiveMap');const emission=(material.emissiveColor??hints.emissiveColor).map((v,i)=>number('HDR '+['R','G','B'][i],v,hints.emissiveColor[i],65504));
    colorSwatch(emission);
    section('Renderizado');
    const unlit=doc.createElement('input');unlit.type='checkbox';unlit.checked=material.unlit??hints.unlit;field('Sin iluminación',unlit,hints.unlit);
    const alphaMode=select('Modo alfa',[['opaque',t('Opaco')],['mask',t('Recorte')],['blend',t('Transparente')]],material.alphaMode??hints.alphaMode,hints.alphaMode);
    const alphaCutoff=number('Umbral alfa',material.alphaCutoff??hints.alphaCutoff,hints.alphaCutoff);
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
