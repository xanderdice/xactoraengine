import {engineAPI} from './engine-api.js';
const {toLinear,toSRGB,materialTextureSlots,materialFieldSchema,materialFieldMax,textureMime,createAuthoredMaterial,isMaterialAsset,materialDocument,materialSnapshot,mergeMaterialDocument,newMaterialDocument,sameMaterialMaps}=engineAPI;
export {createAuthoredMaterial,isMaterialAsset,materialDocument,materialFieldMax,materialFieldSchema,materialSnapshot,materialTextureSlots,mergeMaterialDocument,newMaterialDocument,sameMaterialMaps,textureMime};
import { labelControl, selectControl, componentSection } from './fields.js';
export function renderMaterialFields(container, material, choices, onSave, t, chooseTexture, readTexture, resetProperty){
    const doc=container.ownerDocument,fieldset=doc.createElement('fieldset'),legend=doc.createElement('legend');fieldset.className='component component-body';fieldset.append(legend);
    const sg=material.workflow==='specularGlossiness';
    legend.textContent=sg?'PBR Specular Glossiness':'PBR Metallic Roughness';
    let body;
    function section(label){body=componentSection(fieldset,t(label));body.parentElement.classList.add('material-section');}
    function field(label,control,hint){
        const wrap=labelControl(body,label,control);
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
    function colorSwatch(key,inputs){
        const swatch=doc.createElement('output'),sample=doc.createElement('span'),picker=doc.createElement('input');
        swatch.className='material-color-swatch';picker.type='color';picker.setAttribute('aria-label',key+' (sRGB)');swatch.append(sample,picker);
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
        update();field(key,swatch);
    }
    function map(slot){
        const label='maps.'+slot;
        const current=material.maps?.[slot]??'',control=doc.createElement('div'),button=doc.createElement('button'),clear=doc.createElement('button');
        control.className='material-map';button.type=clear.type='button';button.dataset.materialMap=slot;clear.dataset.clearMaterialMap=slot;
        clear.className='property-clear';clear.textContent='×';clear.title=t('Quitar textura');clear.setAttribute('aria-label',t('Quitar textura')+' · '+label);
        let revision=0;
        function set(id,path){
            const version=++revision;
            button.value=id;button.title=path||t('Sin textura');clear.hidden=!id;clear.disabled=!id;button.dataset.propertyState=id?'pinned':'unset';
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
    const readers={};
    // The codec's canonical keys, defaults and kinds drive the form. Only the
    // existing texture-reference and color widgets need specialized rendering.
    section('material');
    for(const [key,contract] of Object.entries(materialFieldSchema)){
        const hint=sg?(contract.sgDefault??contract.default):contract.default,value=material[key]??hint;
        if(contract.readonly||sg&&contract.metallicOnly){
            const output=doc.createElement('output');output.textContent=String(value);output.className='disabled-property';field(key,output);continue;
        }
        if(typeof contract.kind==='number'){
            const inputs=value.map((v,i)=>number(`${key}[${i}]`,v,hint[i],materialFieldMax(contract,material)));
            if(contract.color)colorSwatch(key,inputs);
            readers[key]=()=>inputs.map(input=>input.valueAsNumber);
        }else if(contract.kind==='number'){
            const input=number(key,value,hint,materialFieldMax(contract,material));readers[key]=()=>input.valueAsNumber;
        }else if(contract.kind==='boolean'){
            const input=doc.createElement('input');input.type='checkbox';input.checked=value;field(key,input,hint);readers[key]=()=>input.checked;
        }else if(contract.options){
            const input=select(key,contract.options.map(v=>[v,v]),value,hint);readers[key]=()=>input.value;
        }else{
            const input=doc.createElement('input');input.type='text';input.value=value;field(key,input,hint);readers[key]=()=>input.value;
        }
    }
    section('maps');
    for(const slot of Object.keys(materialTextureSlots))if(!sg||!['ormMap','specularMap'].includes(slot))map(slot);
    readers.maps=()=>Object.fromEntries(Object.entries(maps).filter(([,input])=>input.value).map(([slot,input])=>[slot,input.value]));
    const values=()=>Object.fromEntries(Object.entries(readers).map(([key,read])=>[key,read()]));
    let committed=values(),authored=material;
    const commit=async()=>{
        if(fieldset.disabled||![...fieldset.querySelectorAll('input')].every(i=>i.reportValidity()))return;
        const next=values(),patch=Object.fromEntries(Object.entries(next).filter(([key,value])=>JSON.stringify(value)!==JSON.stringify(committed[key])));
        if(!Object.keys(patch).length)return;
        fieldset.disabled=true;
        try{const document={...authored,...patch};if(await onSave(document)===true){committed=next;authored=document;}}finally{fieldset.disabled=false;}
    };fieldset.onchange=commit;container.append(fieldset);
    if(material.guid){const label=doc.createElement('p');label.textContent='GUID: '+material.guid;label.style.overflowWrap='anywhere';container.append(label);}
    if(material.gltf){
        const details=doc.createElement('details'),summary=doc.createElement('summary'),note=doc.createElement('p'),source=doc.createElement('textarea');
        summary.textContent=t('Datos GLB originales');note.textContent=t('Procedencia y valores glTF. Los efectos no soportados son sólo datos conservados.');
        source.readOnly=true;source.rows=12;source.style.width='100%';details.addEventListener('toggle',()=>{if(details.open&&!source.value)source.value=JSON.stringify(material.gltf,null,2);});details.append(summary,note,source);container.append(details);
    }
}
