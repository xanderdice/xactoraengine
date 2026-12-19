import {engineAPI} from './engine-api.js';
const {sceneComponentSchemas,sceneComponentOptions,validateSceneComponent,defaultFollowOffset,cameraControllerDefaults,physicsComponentError,scriptBindings,validateScriptBindings,vfxSettings,vfxDefaultPreset,volumeEffectSettings,volumeDefaultPreset,defaultSplatAxes,gaussianSplatSettings}=engineAPI;
import {componentSection,labelControl,selectControl,inlineProperty,colorControl,axisControl,axisLabel} from './fields.js';
import {t} from './i18n.js';

// Presentation hints only; the engine's scene codec validates every resulting document.
const suggestions={
    camera:{followPlayer:false,followOffset:defaultFollowOffset,near:.1,far:1000,fov:60},
    cameraController:cameraControllerDefaults,
    light:{type:'point',color:[1,1,1],intensity:1,range:10,innerAngle:20,outerAngle:35,bakeMode:'auto',castShadows:false,shadowCascades:1,shadowDistance:40,shadowCasterDistance:40,shadowSplitLambda:.75,shadowBias:.001,shadowNormalBias:.025,shadowSoftness:1,shadowStrength:1,shadowNear:.1,volumetric:false,volumetricIntensity:1,shadowFilter:'pcf',shadowAngularRadius:.27,shadowMaxPenumbra:12},
    render:{color:[1,1,1,1],castShadows:true,receiveShadows:true,lod:true,impostor:true,occlusionCull:true,mobility:'static'},
    collider:{type:'box',radius:.5,halfExtents:[.5,.5,.5],trigger:false,layer:1,mask:0xffffffff},
    rigidbody:{type:'dynamic',mass:1,gravityScale:1,restitution:0,friction:.5,allowSleep:false,angular:false,angularDamping:.05},
    character:{playerInput:false,cameraRelative:false,radius:.35,height:1.8,skin:.02,stepHeight:.28,slopeLimit:45,groundSnap:.12,gravityScale:1,speed:4,jumpSpeed:5,layer:1,mask:0xffffffff},
    script:{asset:''},
    audioSource:{clip:'',bus:'master',volume:1,loop:false,spatial:true,refDistance:1,maxDistance:100,rolloff:1}
};
const cameraFields={
    fixed:[],freeFly:['speed','sensitivity'],wasdFly:['speed','sensitivity'],
    thirdPerson:['target','distance','height','lookHeight','sensitivity','collision','collisionRadius'],
    firstPerson:['target','height','sensitivity'],orbit:['target','distance','lookHeight','sensitivity','collision','collisionRadius'],
    topDown:['target','height','distance','lookHeight'],lookAt:['target','lookHeight']
};
const same=(a,b)=>Array.isArray(a)&&Array.isArray(b)?a.length===b.length&&a.every((v,i)=>v===b[i]):a===b;
export function componentFields(type,components){
    const schema=sceneComponentSchemas[type];if(!schema||!components.length)return [];
    const settings=type==='particleSystem'?components.map(c=>vfxSettings(c)):type==='volumeEffect'?components.map(c=>volumeEffectSettings(c)):type==='gaussianSplat'?components.map(c=>gaussianSplatSettings(c)):null;
    return Object.entries({enabled:'boolean',...schema}).filter(([key])=>key!=='bindings'&&!(type==='script'&&key==='asset')).map(([key,kind])=>{
        const fallback=i=>{
            if(key==='enabled')return true;
            if(type==='render'&&key==='occluder')return components[i].mesh==='box';
            return settings?settings[i][key]:suggestions[type]?.[key];
        };
        const hint=fallback(0),authored=components.map(c=>c[key]),values=authored.map((v,i)=>v??fallback(i));
        const dependent=type==='cameraController'&&Object.values(cameraFields).some(fields=>fields.includes(key));
        const disabled=dependent&&!components.every(c=>(cameraFields[c.mode??cameraControllerDefaults.mode]??[]).includes(key)&&(key!=='collisionRadius'||(c.collision??cameraControllerDefaults.collision)));
        return {key,kind,hint,values,authored,disabled,options:sceneComponentOptions[type]?.[key],required:key==='enabled'||kind==='asset'||key==='type'&&['light','rigidbody'].includes(type)||['particleSystem','volumeEffect'].includes(type)&&key==='preset'};
    });
}
export function componentDefaults(type){
    if(!Object.hasOwn(sceneComponentSchemas,type))throw Error('Componente desconocido');
    const defaults=['audioSource','rigidbody','character','cameraController'].includes(type)?suggestions[type]:{};
    return {enabled:true,...structuredClone(defaults),...({render:{mesh:'box',material:'matte'},particleSystem:{preset:vfxDefaultPreset},volumeEffect:{preset:volumeDefaultPreset},gaussianSplat:{asset:'',sourceAxes:defaultSplatAxes},light:{type:'point'},collider:{type:'box'},script:{bindings:[]}}[type]??{})};
}
// Edit authored records, not graphical mirrors. All changes are staged before
// publication; the shared scene loader handles asset and cross-component validation.
export function patchComponents(doc,ids,type,key,value,axis=null){
    if(!Object.hasOwn(sceneComponentSchemas,type)||key!=='enabled'&&!Object.hasOwn(sceneComponentSchemas[type],key))throw Error('Campo no editable');
    const staged=ids.map(id=>{
        const data=doc.entities[id]?.components[type];if(!data)throw Error('Componente inexistente');
        const field=componentFields(type,[data]).find(f=>f.key===key);
        if(field?.disabled)throw Error('Propiedad no disponible en el modo actual');
        const next={...data};
        if(value===undefined){if(field?.required||key==='bindings'||key==='asset')throw Error('Campo obligatorio');delete next[key];}
        else if(axis!==null){const kind=sceneComponentSchemas[type][key],base=data[key]??field?.hint;if(!Number.isInteger(kind)||!Number.isInteger(axis)||axis<0||axis>=kind||!base||!Number.isFinite(value))throw Error('Vector inválido');next[key]=Array.from(base);next[key][axis]=value;}
        else if(key==='bindings'){next.bindings=validateScriptBindings(value);delete next.asset;}
        else next[key]=structuredClone(value);
        if(type==='gaussianSplat'&&key==='asset'&&value&&value!==data.asset&&data.sourceAxes===undefined)next.sourceAxes=defaultSplatAxes;
        const checked=type==='render'?next:validateSceneComponent(type,next);
        if(['rigidbody','character','collider'].includes(type)){const get=key=>key===type?checked:doc.entities[id].components[key],error=physicsComponentError(get('rigidbody'),get('character'),get('collider'));if(error)throw Error(error);}
        return checked;
    });
    ids.forEach((id,i)=>{doc.entities[id].components[type]=staged[i];});
}
function button(parent,label,click){const b=parent.ownerDocument.createElement('button');b.type='button';b.textContent=label;b.onclick=click;parent.append(b);return b;}
// Shared scalar/vector controls for transforms, metadata and schema fields.
export function field(parent,label,value,onChange,options,{kind=Array.isArray(value)?value.length:typeof value,values=[value],hint,disabled=false,clear=null,unset=false,inherited=false,axis=null}={}){
    const doc=parent.ownerDocument,controls=[],mixed=values.some(v=>!same(v,value));let input;
    const numeric=()=>{const f=doc.createElement('input');f.type='number';f.step='any';return f;};
    if(options){input=selectControl(doc,[...(mixed||value===undefined?[['','—']]:[]),...options.map(v=>[v,v])],mixed||value===undefined?'':value);if(mixed||value===undefined)input.options[0].disabled=true;input.onchange=()=>onChange(input.value);controls.push(input);}
    else if(typeof kind==='number'){
        input=doc.createElement('div');input.className='vector';input.style.gridTemplateColumns=`repeat(${kind},minmax(0,1fr))`;
        const base=value??hint;
        for(let i=0;i<kind;i++){const f=numeric(),v=base?.[i];f.value=v!==undefined&&values.every(other=>other?.[i]===v)?v:'';f.placeholder='—';axisControl(input,f,label,(label==='color'?'RGBA':'XYZW')[i]??String(i+1));controls.push(f);
            f.onchange=()=>{if(!Number.isFinite(f.valueAsNumber))return;if(base&&values.length>1)onChange(f.valueAsNumber,i);else if(controls.slice(0,kind).every(x=>Number.isFinite(x.valueAsNumber)))onChange(controls.slice(0,kind).map(x=>x.valueAsNumber));};}
        if(label==='color'&&!mixed&&base){const picker=colorControl(doc,label,base,onChange),combined=doc.createElement('div');combined.className='color-vector';combined.append(picker,input);input=combined;controls.push(picker);}
    }else{
        input=kind==='number'?numeric():doc.createElement('input');controls.push(input);
        if(kind==='boolean'){input.type='checkbox';input.checked=value===true;input.indeterminate=mixed||value===undefined;input.onchange=()=>onChange(input.checked);}
        else {input.value=mixed?'':value??'';input.placeholder=mixed?'Valores distintos':unset?'Heredado':'';input.onchange=()=>{if(kind!=='number'||Number.isFinite(input.valueAsNumber))onChange(kind==='number'?input.valueAsNumber:input.value);};}
    }
    let row;if(typeof kind==='number'){row=doc.createElement('div');row.className='property-row vector-property';const name=doc.createElement('span');name.className='property-label';name.textContent=label;row.append(name,input);parent.append(row);}else {row=labelControl(parent,label,input);if(axis){axisLabel(row.firstElementChild,axis);input.setAttribute('aria-label',axis);}}inlineProperty(row,controls,{unset,disabled,reason:'Propiedad no disponible en el modo actual',clear,label,clearLabel:'Quitar valor fijado',unsetLabel:'Sin definir',inherited,inheritedLabel:'Valor sugerido, no fijado'});return row;
}
function scriptFields(parent,data,{commit,pick}){
    const bindings=scriptBindings(data),change=fn=>commit(next=>{const list=scriptBindings(next);fn(list);return validateScriptBindings(list);});
    for(const [i,binding] of bindings.entries()){
        const body=componentSection(parent,`Script ${i+1}`,true);
        button(body,binding.asset,()=>pick('script',binding.asset,id=>change(list=>{list[i].asset=id;})));
        field(body,'Habilitado',binding.enabled,v=>change(list=>{list[i].enabled=v;}));
        for(const [key,value] of Object.entries(binding.attributes)){
            field(body,key,value,v=>change(list=>{list[i].attributes[key]=v;}));button(body,'− '+key,()=>change(list=>{delete list[i].attributes[key];}));
        }
        const name=body.ownerDocument.createElement('input');name.placeholder='Nombre del atributo';name.maxLength=64;body.append(name);
        const kind=selectControl(body.ownerDocument,[['number','Number'],['boolean','Boolean'],['string','String']]);body.append(kind);
        button(body,'Añadir atributo',()=>change(list=>{const key=name.value;if(Object.hasOwn(list[i].attributes,key))throw Error('Atributo duplicado');Object.defineProperty(list[i].attributes,key,{value:kind.value==='number'?0:kind.value==='boolean'?false:'',enumerable:true,writable:true,configurable:true});}));
        if(i)button(body,'↑ Script',()=>change(list=>{[list[i-1],list[i]]=[list[i],list[i-1]];}));
        button(body,'Quitar script',()=>change(list=>{list.splice(i,1);}));
    }
    button(parent,'Añadir script',()=>pick('script','',id=>change(list=>{list.push({asset:id,enabled:true,attributes:{}});})));
}
function componentAction(parent,icon,label,type,run,disabled=false){
    const b=parent.ownerDocument.createElement('button');b.type='button';b.className='icon-button';b.dataset.icon=icon;b.title=t(label)+' · '+type;b.setAttribute('aria-label',b.title);b.disabled=disabled;
    b.onclick=event=>{event.preventDefault();event.stopPropagation();if(!b.disabled)run();};parent.append(b);return b;
}
export function availableComponents(nodes){
    return nodes.length?Object.keys(sceneComponentSchemas).filter(type=>nodes.every(n=>!n.model&&!Object.hasOwn(n.components,type)&&(type!=='cameraController'||Object.hasOwn(n.components,'camera')))):[];
}
export function renderComponentAdd(parent,nodes,{add,paste,clipboardType}){
    if(!nodes.length||nodes.some(n=>n.model))return;
    const available=availableComponents(nodes),body=componentSection(parent,'Añadir componente',true,false);
    body.classList.add('component-add');
    const choice=selectControl(parent.ownerDocument,available.length?available.map(v=>[v,v]):[['',t('No hay componentes disponibles')]]);
    choice.setAttribute('aria-label',t('Añadir componente'));body.append(choice);
    const confirm=button(body,t('Añadir'),()=>{if(available.includes(choice.value))add(choice.value);});choice.disabled=confirm.disabled=!available.length;
    if(clipboardType&&!nodes.every(n=>Object.hasOwn(n.components,clipboardType))){
        const b=componentAction(body,'paste','Pegar componente',clipboardType,()=>paste(clipboardType));b.dataset.pasteComponent=clipboardType;
    }
}
export function renderComponents(parent,nodes,{edit,pick,remove,copy,paste,clipboardType,project,inspectMaterial,interior,flipZ}){
    const common=Object.keys(sceneComponentSchemas).filter(type=>nodes.every(n=>Object.hasOwn(n.components,type)));
    for(const type of common){
        const components=nodes.map(n=>n.components[type]),body=componentSection(parent,type,true);
        const heading=body.previousElementSibling,toggle=body.ownerDocument.createElement('input');
        toggle.type='checkbox';toggle.className='component-enabled';toggle.checked=components.every(c=>c.enabled??true);toggle.indeterminate=!toggle.checked&&components.some(c=>c.enabled??true);
        toggle.title=t('Activar/desactivar componente')+' · '+type;toggle.setAttribute('aria-label',toggle.title);
        toggle.onclick=event=>event.stopPropagation();toggle.onchange=()=>edit(type,'enabled',toggle.checked);heading.append(toggle);
        componentAction(heading,'copy','Copiar componente',type,()=>copy(type,components[0]),nodes.length!==1||!copy).dataset.copyComponent=type;
        componentAction(heading,'paste','Pegar componente',type,()=>paste(type),!paste||clipboardType!==type).dataset.pasteComponent=type;
        componentAction(heading,'trash','Quitar componente',type,()=>remove(type),!remove).classList.add('danger','component-remove');
        if(type==='gaussianSplat'&&nodes.length===1&&components[0].asset){
            if(flipZ&&!nodes[0].matrix)button(body,t('Girar actante 180° en Z'),flipZ);
            if(interior&&nodes[0].enabled&&components[0].enabled)button(body,t('Vista interior'),interior);
        }
        for(const f of componentFields(type,components)){
            if(f.key==='enabled')continue;
            const {key,kind,values,authored,hint,options,disabled,required}=f,mixed=values.some(v=>!same(v,values[0]));
            const clear=required?null:()=>edit(type,key,undefined),state={kind,values,hint,disabled,clear,unset:values.every(v=>v===undefined),inherited:authored.every(v=>v===undefined)&&hint!==undefined};
            const reference=type==='gaussianSplat'&&key==='asset'?'gaussianSplat':kind==='actant'?'actant':kind==='asset'?key:type==='audioSource'&&key==='clip'?'audio':null;
            if(reference&&(project||reference==='actant'||reference==='mesh'||reference==='material')){
                const b=body.ownerDocument.createElement('button');b.type='button';b.textContent=mixed?'Valores distintos':values[0]||'Elegir…';b.onclick=()=>pick(reference,mixed?'':values[0],v=>edit(type,key,v));
                inlineProperty(labelControl(body,key,b),[b],{...state,label:key,clearLabel:'Quitar referencia',unsetLabel:'Sin referencia'});
                if(reference==='material'&&!mixed&&inspectMaterial&&values[0]?.startsWith('asset-')&&!values[0].includes(':'))button(body,'Inspeccionar material',()=>inspectMaterial(values[0]));
            }else field(body,key,values[0],(v,axis)=>edit(type,key,v,axis),options,state);
        }
        if(type==='particleSystem'){const note=body.ownerDocument.createElement('p');note.className='readonly';note.textContent=t('Partículas procedurales: los valores del preset son heredados. Fijá un campo para personalizarlo.');body.append(note);}
        if(type==='light'&&components.some(c=>c.type==='directional')){const note=body.ownerDocument.createElement('p');note.className='readonly';note.textContent=t('Luz directional: el motor usa la primera luz direccional activa como sol principal. Ilumina directamente los objetos y puede generar sombras según castShadows y la configuración de escena. direction indica hacia dónde viaja la luz y prevalece sobre la orientación del Actante cuando está definido. Si atmosphere.sunSource = directional, también controla el cielo y el IBL procedural vinculados.');body.append(note);}
        if(type==='script'&&nodes.length>1){const note=body.ownerDocument.createElement('p');note.textContent='Seleccioná un solo Actante para editar sus bindings.';body.append(note);}
        if(type==='script'&&project&&nodes.length===1)scriptFields(body,components[0],{pick,commit:fn=>edit(type,'bindings',fn)});
    }
}
