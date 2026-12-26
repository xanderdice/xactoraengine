import {engineAPI} from './engine-api.js';
const {isPrefabAsset,prefabDocument,audioDocuments,referencedAssets,renderDocuments,sceneCount,scriptDocuments,runtimeSettingsSchema,runtimeFieldValue,ENVIRONMENT_FACES,isEnvironmentVideoAsset,sceneSettingsSchema,normalizeSceneComponentDefaults}=engineAPI;
export {isPrefabAsset,prefabDocument,audioDocuments,referencedAssets,renderDocuments,sceneCount,scriptDocuments};
import { SCENE_LIMIT } from './projects.js';
export function snapshotJSON(document){
    const json=JSON.stringify(normalizeSceneComponentDefaults(document));
    // UTF-8 uses at most three bytes per UTF-16 code unit, including surrogates.
    // Only ambiguous sizes require allocating a Blob to measure exact bytes.
    if(json.length>SCENE_LIMIT||(json.length>Math.floor(SCENE_LIMIT/3)&&new Blob([json]).size>SCENE_LIMIT))throw Error('Escena supera 8 MiB');
    return json;
}

import {t} from './i18n.js';
import {componentSection,labelControl,selectControl,colorControl,axisControl} from './fields.js';
import {properties,formatBytes} from './panel-tools.js';
const sectionIcons=Object.freeze({environment:'sphere',background:'image',lighting:'sun',atmosphere:'weather',fog:'fog',weather:'weather',wind:'wind',physics:'box',rendering:'camera',lightmapping:'light',globalIllumination:'sun',shadows:'sun',volumetricLighting:'light',streak:'light',flare:'sun',vignette:'frame',autoExposure:'eye',grading:'settings',lut:'image',aa:'grid',sharpen:'frame'});
// A mode change and its asset reference are one authored operation. A null
// result means the inspector must wait for the user to select a compatible asset.
export function backgroundModeChange(background,type,assetPath){
    if(type==='procedural')return {...background,type,asset:''};
    if(type==='solid')return {...background,type};
    if(!background.asset||(!assetPath?type!==background.type:(type==='video')!==isEnvironmentVideoAsset(assetPath)))return null;
    return {...background,type};
}
// The authoring schema supplies every field; this is presentation, not validation.
export function renderSceneSettings(form,info,settings,change,listHDR,backgroundInfo,cubeAuthoring,visibility,lodDebug){
    const doc=form.ownerDocument;form.replaceChildren();
    if(info)properties(form,'Archivo de escena',{Nombre:info.name,Tamaño:formatBytes(info.bytes),Modificado:info.modified,Actantes:info.count});
    const atmosphereSettings=settings.environment.atmosphere;
    const sharedMedium=atmosphereSettings.enabled&&atmosphereSettings.hazeEnabled&&(atmosphereSettings.visualPreset!=='manual'||atmosphereSettings.hazeDensity>0)&&!settings.environment.weather.enabled;
    function section(parent,schema,data,path){
        let hdrDraft=false,assetInput,modeInput,note,refreshAssetOptions=()=>{};
        const itemsById=new Map();
        const sectionPath=path.join('.'),isLighting=sectionPath==='environment.lighting',isAtmosphere=sectionPath==='environment.atmosphere';
        if(sharedMedium&&(sectionPath==='environment.fog'||sectionPath==='volumetricLighting')){
            const info=doc.createElement('p');
            info.className='readonly';
            info.textContent=t('La atmósfera controla el medio: desactivá haze para editar la niebla y la densidad volumétrica independientes.');
            parent.append(info);
            if(sectionPath==='environment.fog')return;
        }
        for(const [key,d] of Object.entries(schema)){
            const next=[...path,key],value=data[key];
            if(!Object.hasOwn(d,'value')){
                const body=componentSection(parent,key,true),heading=body.previousElementSibling,icon=doc.createElement('span');
                icon.dataset.icon=sectionIcons[key]??'settings';
                icon.setAttribute('aria-hidden','true');
                heading.prepend(icon);
                section(body,d,value,next);
                if(next.join('.')==='rendering.geometryLOD'&&lodDebug){
                    const toggle=doc.createElement('input');
                    toggle.type='checkbox';
                    toggle.checked=lodDebug.enabled;
                    toggle.onchange=()=>lodDebug.set(toggle.checked);
                    labelControl(body,'Debug LOD (solo editor)',toggle);
                    const legend=doc.createElement('p');
                    legend.className='readonly';
                    legend.textContent='LOD0 verde · LOD1 azul · LOD2 naranja · LOD3 violeta · Impostor rojo. Vista de diagnóstico: desactiva temporalmente el posprocesado del viewport. No se guarda en la escena ni se exporta.';
                    body.append(legend);
                }
                continue;
            }
            if(sectionPath==='occlusion'&&key==='bake')continue;
            if(d.manualPreset&&data[d.manualPreset]!=='manual')continue;
            if(sharedMedium&&sectionPath==='volumetricLighting'&&['density','anisotropy'].includes(key))continue;
            if(isAtmosphere&&key!=='enabled'&&(!data.enabled||(['sunElevation','sunAzimuth'].includes(key)&&data.sunSource!=='manual')||(key==='hazeDensity'&&!data.hazeEnabled)))continue;
            if(key==='videoUpdateHz'&&(!isLighting||data.source!=='background'||settings.environment.background.type!=='video'))continue;
            if(key.startsWith('video')&&!isLighting&&data.type!=='video'&&backgroundInfo?.projection!=='video')continue;
            let input;
            const commit=v=>change(next,v);
            if(d.assetKind==='environmentHDR'){
                input=assetInput=selectControl(doc,[['','—'],...(value?[[value,value]]:[])],value);
                input.disabled=true;
                refreshAssetOptions=()=>{
                    const eligible=[...itemsById.values()].filter(a=>isLighting?!isEnvironmentVideoAsset(a.path):!hdrDraft||(modeInput.value==='video')===isEnvironmentVideoAsset(a.path));
                    input.replaceChildren(...selectControl(doc,[['','—'],...eligible.map(a=>[a.id,a.path])],hdrDraft?'':value).children);
                };
                void Promise.resolve().then(listHDR).then(items=>{
                    if(!input.isConnected)return;
                    for(const a of items)itemsById.set(a.id,a);
                    refreshAssetOptions();
                    input.disabled=false;
                    if(hdrDraft)input.focus();
                }).catch(error=>{
                    input.title=String(error.message??error);
                    if(note){note.hidden=false;note.textContent=input.title;}
                });
                input.onchange=()=>{if(isLighting){
                    if(input.value)change(path,{...data,source:'asset',asset:input.value});else if(!hdrDraft)change(path,{...data,source:'procedural',asset:''});else{
                        hdrDraft=false;
                        modeInput.value=data.source;
                        note.hidden=true;
                        refreshAssetOptions();
                    }
                    return;
                }
                    if(input.value){
                        const item=itemsById.get(input.value);
                        change(path,{...data,type:data.type==='solid'&&!hdrDraft?'solid':isEnvironmentVideoAsset(item?.path??'')?'video':'hdr',asset:input.value});
                    }else if(!hdrDraft)change(path,{...data,type:data.type==='solid'?'solid':'procedural',asset:''});else{
                        hdrDraft=false;
                        modeInput.value=data.type;
                        note.hidden=true;
                        refreshAssetOptions();
                    }};
            }else if(d.options){
                input=selectControl(doc,d.options.map(v=>[v,key==='type'&&schema.asset?.assetKind==='environmentHDR'&&v==='hdr'?t('Imagen de entorno'):v==='video'?t('Video panorámico'):isLighting&&key==='source'?t(({background:'Compartir fondo',asset:'Imagen IBL independiente',procedural:'Cielo procedural'})[v]):v]),value);
                if(isLighting&&key==='source'){
                    modeInput=input;note=doc.createElement('p');note.className='readonly';note.hidden=true;note.textContent=t('Seleccioná una imagen IBL estática.');
                    input.onchange=()=>{
                        hdrDraft=input.value==='asset'&&!data.asset;
                        note.hidden=!hdrDraft;
                        if(hdrDraft){refreshAssetOptions();assetInput?.focus();return;}
                        change(path,{...data,source:input.value,asset:input.value==='asset'?data.asset:''});
                    };
                }else if(key==='type'&&schema.asset?.assetKind==='environmentHDR'){
                    modeInput=input;note=doc.createElement('p');note.className='readonly';note.hidden=true;note.textContent=t('Seleccioná una panorámica HDR, PNG, JPG, WebP, MP4, WebM o un cubemap.');
                    input.onchange=()=>{
                        const patch=backgroundModeChange(data,input.value,itemsById.get(data.asset)?.path);
                        hdrDraft=patch===null;
                        note.hidden=!hdrDraft;
                        if(hdrDraft){refreshAssetOptions();assetInput?.focus();return;}
                        change(path,patch);
                    };
                }else input.onchange=()=>commit(typeof value==='number'?Number(input.value):input.value);
            }else if(Array.isArray(value)){
                input=doc.createElement('div');input.className='vector';input.style.gridTemplateColumns=`repeat(${value.length},minmax(0,1fr))`;
                const fields=value.map((v,i)=>{
                    const f=doc.createElement('input');
                    f.type='number';
                    f.step='any';
                    f.min=d.min;
                    f.max=d.max;
                    f.value=v;
                    axisControl(input,f,key,(d.valueType==='linearColor'?'RGBA':'XYZW')[i]??String(i+1));
                    return f;
                });
                for(const f of fields)f.onchange=()=>{if(fields.every(e=>e.value!==''&&e.validity.valid))commit(fields.map(e=>e.valueAsNumber));};
                if(d.valueType==='linearColor'){const combined=doc.createElement('div');combined.className='color-vector';combined.append(colorControl(doc,key,value,commit),input);input=combined;}
            }else{
                input=doc.createElement('input');
                if(typeof value==='boolean'){
                    input.type='checkbox';
                    input.checked=value;
                    input.onchange=()=>commit(input.checked);
                }else{
                    input.type='number';
                    input.step=d.integer?'1':'any';
                    input.min=d.min;
                    input.max=d.max;
                    input.value=value;
                    input.onchange=()=>{
                        if(input.value!==''&&input.validity.valid)commit(input.valueAsNumber);
                    };
                }
            }
            if(Array.isArray(value)){
                const row=doc.createElement('div'),name=doc.createElement('span');
                row.className='property-row vector-property';
                name.className='property-label';
                name.textContent=key;
                row.append(name,input);
                parent.append(row);
            }else labelControl(parent,key==='videoFrameRate'?t('FPS del fondo (0 = original)'):key==='videoUpdateHz'?t('Frecuencia IBL (Hz, 0 = auto)'):isLighting&&key==='asset'?t('Imagen IBL independiente'):key,input);
            if(sectionPath==='rendering.geometryLOD'&&key==='profile'){
                const explanation=doc.createElement('p');
                explanation.className='readonly';
                explanation.textContent=t('Global hereda la calidad del proyecto. Auto adapta el perfil al hardware. Performance, Balanced y Quality fijan el perfil; Realistic utiliza Quality. Manual habilita los umbrales de error e impostores en píxeles.');
                parent.append(explanation);
            }
            if(sectionPath==='rendering.geometryLOD'&&key==='mode'){
                const explanation=doc.createElement('p');
                explanation.className='readonly';
                explanation.textContent=t('Auto genera LOD cuando se necesitan; baked-only utiliza solo niveles precalculados; off desactiva LOD e impostores en esta escena.');
                parent.append(explanation);
            }
            if(input===assetInput&&backgroundInfo&&!isLighting){
                const kind=backgroundInfo.projection==='cube'?'Cubemap ×6':backgroundInfo.range??'HDR';
                const info=doc.createElement('p');
                info.className='readonly';
                info.textContent=backgroundInfo.status==='not-required'?`${kind} ${backgroundInfo.width} × ${backgroundInfo.height} · IBL · 0 bytes background`:backgroundInfo.status==='loading'?`${kind} ${backgroundInfo.width} × ${backgroundInfo.height} · ${t('Cargando')}…`:backgroundInfo.status==='independent-sky-unavailable'?`${t('Fondo no disponible')} (${backgroundInfo.reason})`:backgroundInfo.status==='native'?`${kind} ${backgroundInfo.width} × ${backgroundInfo.height} · ${t('Resolución original')}${backgroundInfo.format==='bc6h-rgb-ufloat'?' · BC6H':''}`:`${kind} ${backgroundInfo.width} × ${backgroundInfo.height} · ${t('Fondo IBL reducido')} (${backgroundInfo.status})`;
                parent.append(info);
            }
            if(input===modeInput)parent.append(note);
            if(isAtmosphere&&key==='enabled'){
                const info=doc.createElement('p');
                info.className='readonly';
                info.textContent=t('Atmósfera: cielo, IBL procedural y haze. directional sigue la primera luz direccional activa; manual conserva un sol independiente. Sin luz activa se usa el sol manual guardado. Los presets visuales no cambian el presupuesto de procesamiento.');
                parent.append(info);
                const {background,lighting}=settings.environment;
                const proceduralIBL=lighting.mode==='ibl'&&(lighting.source==='procedural'||(lighting.source==='background'&&!background.asset));
                const status=doc.createElement('p');
                status.className='readonly';
                status.textContent=t(background.type==='procedural'||proceduralIBL?'La atmósfera puede afectar al cielo procedural o al IBL seleccionados en background y lighting.':'Sin consumidor procedural: el haze puede afectar la geometría, pero el cielo y el IBL de imágenes y videos independientes no cambian.');
                parent.append(status);
            }
            if(isAtmosphere&&key==='hazeEnabled'){
                const info=doc.createElement('p');
                info.className='readonly';
                info.textContent=t('Haze reutiliza fog y comparte densidad y anisotropía con la volumetría activa. Weather tiene prioridad; desactivá haze para usar los ajustes independientes de fog y volumetricLighting.');
                parent.append(info);
            }
            if(path.join('.')==='rendering.aa'&&key==='mode'){
                const info=doc.createElement('p');
                info.className='readonly';
                info.textContent=t('Temporal (TAA): activá enabled y usá la vista de cámara sin gizmos. Si hay contenido dinámico incompatible, el motor usa AA espacial. Con resolución interna reducida, reconstruye a la resolución de salida si hay presupuesto; si no, utiliza historial interno y escalado espacial.');
                parent.append(info);
            }
        }
        if(schema.asset?.assetKind==='environmentHDR'&&cubeAuthoring){
            const toggle=doc.createElement('button');toggle.type='button';toggle.dataset.icon='image';toggle.textContent=t('Crear cubemap…');parent.append(toggle);
            const panel=doc.createElement('div');panel.hidden=true;parent.append(panel);
            const name=doc.createElement('input');name.type='text';name.value='Cubemap';labelControl(panel,t('Nombre'),name);
            const faces={},save=doc.createElement('button');save.type='button';save.textContent=t('Crear y aplicar cubemap');save.disabled=true;
            for(const face of ENVIRONMENT_FACES){const pick=doc.createElement('button');pick.type='button';pick.textContent=t('Elegir imagen…');labelControl(panel,face,pick);
                pick.onclick=()=>cubeAuthoring.choose((id,path)=>{
                    if(!pick.isConnected)return;
                    faces[face]=id;
                    pick.textContent=path;
                    pick.title=path;
                    save.disabled=ENVIRONMENT_FACES.some(key=>!faces[key]);
                },faces[face]);}
            panel.append(save);toggle.onclick=()=>{panel.hidden=!panel.hidden;};
            save.onclick=async()=>{
                if(save.disabled)return;
                save.disabled=true;
                try{
                    const item=await cubeAuthoring.create(name.value,faces);
                    if(item&&panel.isConnected)await change(path,isLighting?{...data,source:'asset',asset:item.id}:{...data,type:'hdr',asset:item.id});
                }finally{if(panel.isConnected)save.disabled=false;}
            };
        }
    }
    const {environment,rendering,physics,lightmapping,globalIllumination,shadows,volumetricLighting}=sceneSettingsSchema;
    const group=(title,parent=form)=>{
        const body=componentSection(parent,title,true),icon=doc.createElement('span');
        icon.dataset.icon=sectionIcons[title]??'settings';
        icon.setAttribute('aria-hidden','true');
        body.previousElementSibling.prepend(icon);
        return body;
    };
    const {background,lighting,atmosphere,...environmentFields}=environment;
    const render=group('rendering');
    section(render,rendering,settings.rendering,['rendering']);
    const occlusion=group('Occlusion Culling',render);
    section(occlusion,sceneSettingsSchema.occlusion,settings.occlusion,['occlusion']);
    if(visibility)visibilityTools(occlusion,visibility,settings.occlusion);
    const world=group('World');
    section(world,sceneSettingsSchema.world,settings.world,['world']);
    const hint=doc.createElement('p');hint.className='readonly';
    hint.textContent=t('worldChunkSize en 0 hereda el proyecto. Streaming necesita una fuente de contenido. El origen flotante se aplica al jugar. originThreshold se mide en unidades de escena. El editor conserva las coordenadas originales.');
    world.append(hint);
    const env=group('environment');
    section(env,{background,lighting,atmosphere},settings.environment,['environment']);
    for(const [key,schema] of Object.entries({shadows,globalIllumination,volumetricLighting,lightmapping}))if(schema)section(group(key,env),schema,settings[key],[key]);
    section(env,environmentFields,settings.environment,['environment']);
    section(group('physics'),physics,settings.physics,['physics']);
}

const resolutionChoices=['auto','360x640','640x360','720x1280','1280x720'];
// Shared runtime schema, same native controls as scene settings.
export function renderProjectRuntimeSettings(form,settings,change){
 const doc=form.ownerDocument;
 for(const [name,fields] of Object.entries(runtimeSettingsSchema)){
  const body=componentSection(form,name,true),icon=doc.createElement('span');
  icon.dataset.icon=name==='runtime'?'play':'settings';
  icon.setAttribute('aria-hidden','true');
  body.previousElementSibling.prepend(icon);
  for(const [key,d] of Object.entries(fields)){
   const nativeValue=runtimeFieldValue(settings,key),value=key==='resolution'?nativeValue?.join('x')??'auto':nativeValue;
   const choices=key==='resolution'?(resolutionChoices.includes(value)?resolutionChoices:[...resolutionChoices,value]):d.options;
   const input=choices?selectControl(doc,choices.map(v=>[String(v),String(v)]),String(value)):doc.createElement('input');
   if(!choices){
       input.type=typeof value==='boolean'?'checkbox':'number';
       if(input.type==='checkbox')input.checked=value;else{
           input.min=d.min;
           if(Number.isFinite(d.max))input.max=d.max;
           input.step=d.integer?'1':'any';
           input.value=value;
           input.required=true;
       }
   }
   input.dataset.projectSetting=key;labelControl(body,key,input);
   if(key==='runtimePolicy'){
    const info=doc.createElement('p');info.className='readonly';
    info.textContent=t('continuity conserva el tiempo ante retrasos breves. best-effort limita el trabajo y puede descartar tiempo. Se aplica al abrir el juego.');
    body.append(info);
   }
   if(key==='resolutionScale'){
    const presets=doc.createElement('datalist');presets.id='projectResolutionScalePresets';
    for(const [scale,label] of [[1,t('100% · nativa')],[.85,'85%'],[.75,'75%'],[Math.SQRT1_2,t('70,71% · mitad de píxeles')],[2/3,'66,67%'],[.5,t('50% · cuarto de píxeles')],[.25,'25%']]){
        const option=doc.createElement('option');
        option.value=scale;
        option.label=label;
        presets.append(option);
    }
    input.setAttribute('list',presets.id);body.append(presets);
    const info=doc.createElement('p');
    info.className='readonly';
    info.textContent=t('Escala interna del proyecto (0.25–1). 0.70710678 = mitad de píxeles; 0.5 = cuarto de píxeles. La salida no cambia. La calidad adaptativa puede reducirla más. El editor y el juego comparten esta configuración. El método depende del AA de escena y del presupuesto.');
    body.append(info);
   }
   input.onchange=()=>{
       if(!input.checkValidity())return;
       const v=key==='resolution'?(input.value==='auto'?null:input.value.split('x').map(Number)):typeof value==='boolean'?input.checked:typeof value==='number'?Number(input.value):input.value;
       change(key,v);
   };
  }
 }
}

// On-demand XZ inspection. The scene remains untouched and the diagram
// uses the same visibility snapshot that the runtime submits.
function visibilityTools(parent,actions,settings){
    const doc=parent.ownerDocument,info=doc.createElement('p'),chart=doc.createElement('canvas');
    info.className='readonly';chart.hidden=true;chart.width=chart.height=320;chart.style.width='100%';
    const button=(name,fn,disabled=false)=>{
        const el=doc.createElement('button');el.type='button';el.textContent=t(name);
        el.onclick=fn;el.disabled=disabled;parent.append(el);
    };
    const view=actions.snapshot();
    info.textContent=view?view.chunkSize+' m · '+t('Celda')+' '+view.size+' m · '+t('Precálculo')+' '+view.baked+' · '+t('Caché')+' '+view.cached:t('Sin celdas activas');
    button('Precalcular oclusión',()=>actions.bake((i,total)=>{info.textContent=t('Celdas recorridas')+' '+i+' / '+total;}),!settings.enabled||!view);
    button('Borrar precálculo',actions.clearBake,!settings.bake);
    button('Vaciar caché',actions.clearRuntime);
    function draw(showObjects){
        const v=actions.snapshot();if(!v)return;
        const [x,y,z]=v.cell,size=v.size,scale=320/Math.max(size*5,v.chunkSize*1.5);
        const px=n=>160+(n-x-size/2)*scale,pz=n=>160-(n-z-size/2)*scale;
        chart.hidden=false;
        const ctx=chart.getContext('2d');ctx.fillStyle='#101924';ctx.fillRect(0,0,320,320);
        for(const step of [size,v.chunkSize]){
            if(step*scale<3)continue;
            ctx.strokeStyle=step===size?'#314458':'#6484a6';
            const count=Math.ceil(160/(step*scale))+1;
            for(let i=-count;i<=count;i++){
                const u=px((Math.floor(x/step)+i)*step),w=pz((Math.floor(z/step)+i)*step);
                ctx.beginPath();ctx.moveTo(u,0);ctx.lineTo(u,320);ctx.moveTo(0,w);ctx.lineTo(320,w);ctx.stroke();
            }
        }
        ctx.fillStyle='#428bc9';ctx.fillRect(px(x),pz(z+size),size*scale,size*scale);
        if(showObjects)for(const item of v.objects){
            ctx.fillStyle=item.hidden?'#ff806c':item.source?'#ffcf65':'#8adfc4';
            ctx.fillRect(px(item.x)-2,pz(item.z)-2,4,4);
        }
        info.textContent='XZ · Y '+y+'…'+(y+size)+' m · '+(showObjects?t('Rojo oculto · Amarillo oclusor · Verde candidato'):t('Azul celda actual'));
    }
    button('Ver celdas',()=>draw(false),!view);
    button('Ver visibilidad',()=>draw(true),!view);
    parent.append(info,chart);
}
