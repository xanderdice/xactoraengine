import {sceneModelAsset} from '../src/core/scene.js';
import {scriptBindings,validateScriptBindings} from '../src/core/scripts.js';
import { t as translate } from './i18n.js';
import { labelControl, selectControl, componentSection, inlineProperty } from './fields.js';
import { renderMobility, lodFlags } from '../src/renderer/mobility.js';
import { defaultFollowOffset, cameraControllerDefaults } from '../src/core/camera.js';
import { physicsComponentError } from '../src/physics/physics.js';
import { toLinear, toSRGB } from '../src/gpu/textures.js';
import { sceneComponentSchemas, sceneComponentOptions, validateSceneComponent, validateSceneComponents, sceneModelRoot, sceneModelAnimation, setSceneModelClip, controlSceneModelAnimation, seekSceneModelAnimation } from '../src/engine.js';

// Presentation hints only. Field names/types and save/load validation come from the
// engine codec. New codec fields appear without adding an inspector branch.
const suggestions={
    camera:{followPlayer:false,followOffset:defaultFollowOffset,near:.1,far:1000,fov:60},
    cameraController:cameraControllerDefaults,
    light:{type:'point',color:[1,1,1],intensity:1,range:10,innerAngle:20,outerAngle:35,bakeMode:'auto',castShadows:false,shadowCascades:1,shadowDistance:40,shadowCasterDistance:40,shadowSplitLambda:.75,shadowBias:.001,shadowNormalBias:.025,shadowSoftness:1,shadowStrength:1,shadowNear:.1,shadowFilter:'pcf',shadowAngularRadius:.27,shadowMaxPenumbra:12},
    render:{color:[1,1,1,1],castShadows:true,receiveShadows:true,lod:true,impostor:true,occluder:false,occlusionCull:true,mobility:'static'},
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
const isVector=v=>(Array.isArray(v)||ArrayBuffer.isView(v))&&v.length>=2&&v.length<=4&&Array.from(v).every(Number.isFinite);
function infer(value,kind){if(kind==='asset'||kind==='actant')return kind;if(isVector(value))return value.length;if(['number','string','boolean'].includes(typeof value))return typeof value;return 'readonly';}
// Resolve contextual defaults without materializing them into the authored component.
// An inherited target/direction follows the transform; an explicit vector does not.
function fieldDefault(type,data,key,renderer){
    const hint=key==='enabled'?true:suggestions[type]?.[key];
    if(type==='camera'&&key==='target'||type==='audioListener'&&key==='target'||type==='light'&&key==='direction'){
        const m=data.actant?.transform?.updateSimulation();
        if(m)return key==='direction'?Array.from(m.slice(8,11)):[m[12]+m[8],m[13]+m[9],m[14]+m[10]];
        return [0,0,1];
    }
    if(type==='render'&&data.actant){
        if(key==='mobility')return renderMobility(data)==='static'?'static':'dynamic';
        if(key==='lod'||key==='impostor'){const flags=lodFlags(data);return key==='lod'?flags!==1:flags===0;}
    }
    if(type==='light'){
        if(key==='shadowDistance')return Math.min(renderer?.shadows?.far??40,40);
        if(key==='shadowCasterDistance')return Math.min(renderer?.shadows?.far??Infinity,data.shadowDistance??fieldDefault(type,data,'shadowDistance',renderer));
        if(key==='shadowNear')return Math.min(.1,Math.max(.05,data.range??10)*.05);
        const globalKey={shadowBias:'bias',shadowNormalBias:'normalBias',shadowSoftness:'softness',shadowStrength:'strength'}[key];
        if(globalKey)return renderer?.shadows?.[globalKey]??hint;
    }
    return hint;
}
export function describeComponent(type,data,renderer){
    const schema=sceneComponentSchemas[type]??{},keys=new Set(['enabled',...Object.keys(schema),...Object.keys(data)]);keys.delete('actant');
    return [...keys].map(key=>{
        const present=Object.hasOwn(data,key)&&data[key]!==undefined,kind=key==='enabled'?'boolean':schema[key],value=data[key];
        const inferred=present?infer(value,kind):kind??'readonly';
        // Hints do not override changed field types. Unknown fields are diagnostic only, not editable
        // until a serializable authoring contract exists.
        const hint=fieldDefault(type,data,key,renderer),options=inferred==='string'?sceneComponentOptions[type]?.[key]:undefined;
        const defaultValue=hint!==undefined&&infer(hint,kind)===inferred?hint:undefined;
        return {key,kind:inferred,present,value,options,defaultValue,editable:Object.hasOwn(sceneComponentSchemas,type)&&(key==='enabled'||Object.hasOwn(schema,key)&&inferred!=='readonly')};
    });
}
function checkPhysicsPatch(actant,type,checked){
    if(['rigidbody','character','collider'].includes(type)){
        const get=name=>name===type?checked:actant.getComponent(name);
        const error=physicsComponentError(get('rigidbody'),get('character'),get('collider'));if(error)throw Error(error);
    }
}
export function setScriptBindings(actant,bindings){
    const checked=validateScriptBindings(bindings);actant.updateComponent('script',{asset:'',bindings:checked});
}
export function componentPatch(actant,type,key,value,context){
    patchCommonComponent([actant],type,key,value,context);
}
// Validate every target before publishing any property change. The caller owns history.
export function patchCommonComponent(entities,type,key,value,context,axis=null){
    if(key!=='enabled'&&!Object.hasOwn(sceneComponentSchemas[type]??{},key))throw Error('Campo no editable');
    const documents=entities.map(actant=>{
        const c=actant.getComponent(type);if(!c)throw Error('Componente inexistente');
        const document={...c};
        if(value===undefined)delete document[key];
        else if(axis!==null){const next=Array.from(c[key]??fieldDefault(type,c,key,context.renderer));next[axis]=value;document[key]=next;}
        else document[key]=value;
        return document;
    });
    const checked=checkedComponents(entities,type,documents,context);
    entities.forEach((actant,i)=>{
        // The scene codec represents an inherited value by an absent key, not undefined.
        if(value===undefined){const component=actant.getComponent(type);if(Object.hasOwn(component,key)){delete component[key];actant.updateComponent(type,{});}}
        else if(key==='enabled')actant.setComponentEnabled(type,checked[i][key]);
        else actant.updateComponent(type,{[key]:checked[i][key]});
    });
}
function checkedComponents(entities,type,documents,context){
    const checked=validateSceneComponents(type,documents,context);
    entities.forEach((actant,i)=>checkPhysicsPatch(actant,type,checked[i]));
    return checked;
}
// Copy only authored properties. Existing optional values not in the copy remain.
export function pasteCommonComponent(entities,type,data,context){
    if(!Object.hasOwn(sceneComponentSchemas,type)||entities.some(node=>node.destroyed||sceneModelRoot(node)||type==='cameraController'&&!node.getComponent('camera')))throw Error('Componente no compatible con la selección');
    const recipe={...data};if(type==='script'&&recipe.bindings!==undefined)recipe.asset='';
    for(const [key,kind] of Object.entries(sceneComponentSchemas[type]))if(kind==='asset'&&Object.hasOwn(recipe,key))recipe[key]=context.assets.get(recipe[key]);
    const checked=checkedComponents(entities,type,entities.map(node=>{const next={...node.getComponent(type),...recipe};if(type==='script'&&recipe.bindings===undefined&&Object.hasOwn(recipe,'asset'))delete next.bindings;return next;}),context);
    entities.forEach((node,i)=>{
        if(node.getComponent(type)){if(type==='script'){const c=node.getComponent(type);delete c.asset;delete c.bindings;node.updateComponent(type,checked[i]);}else node.updateComponent(type,Object.fromEntries(Object.keys(recipe).map(key=>[key,checked[i][key]])));}
        else node.addComponent(type,checked[i]);
    });
}
function componentRecipe(type,assets,renderer){
    const data={enabled:true};
    const defaults=['audioSource','rigidbody','character','script','cameraController'].includes(type)?suggestions[type]:{};
    for(const [key,kind] of Object.entries(sceneComponentSchemas[type]??{})){
        if(Object.hasOwn(defaults??{},key)&&infer(defaults[key],kind)===kind)data[key]=defaults[key];
        if(kind==='asset'){
            const owner=key==='mesh'?renderer.meshes:renderer.materials;
            const found=[...assets.values()].find(a=>owner.has(a));if(!found)throw Error('Falta un asset para '+key);data[key]=found;
        }else if(key==='type')data[key]=suggestions[type]?.type??sceneComponentOptions[type]?.type?.[0]??'';
    }
    return data;
}
export function componentDefaults(type,assets,renderer){
    return validateSceneComponent(type,componentRecipe(type,assets,renderer),{assets,renderer});
}
export const availableComponents=(e,entities=[e])=>Object.keys(sceneComponentSchemas).filter(type=>entities.every(node=>!node.components.has(type)&&(type!=='cameraController'||node.components.has('camera'))));
// Reference rows share the asset picker and identify the resource for the existing thumbnail queue.
function renderReference(parent,kind,id,{choose,open,inspect,disabled=false,mixed=false}={}){
    const navigate=id&&inspect?()=>inspect(control):null;
    const row=document.createElement('div'),control=document.createElement(navigate||choose?'button':'div'),name=document.createElement('span');
    row.className='render-reference';control.className='render-reference-value';name.className='render-reference-name';
    name.textContent=mixed?translate('Valores distintos'):id??'—';control.title=name.textContent;
    if(navigate||choose){control.type='button';if(choose)control.dataset[kind+'Id']=id??'';control.disabled=!navigate&&disabled;control.onclick=navigate||choose;}
    if(id){const thumb=document.createElement('span');thumb.className='render-reference-thumb';thumb.dataset.icon=kind==='model'?'mesh':kind;thumb.setAttribute('aria-hidden','true');control.dataset.renderPreview=kind;control.dataset.referenceId=id;control.append(thumb);}
    control.append(name);
    row.append(control);
    if(open||choose){const button=document.createElement('button');button.type='button';button.className='icon-button';button.dataset.icon='open-project';button.title=translate(kind==='material'?'Elegir material…':open?'Elegir modelo del proyecto…':'Elegir malla…');button.setAttribute('aria-label',button.title);button.disabled=disabled;button.onclick=open||choose;row.append(button);}
    parent.append(row);
}
function importedRenderSummary(e,assets){
    // A GLB with several primitives is represented by separate Render components.
    // Show their actual materials at the model/group root without making generated children editable.
    const native=sceneModelAsset(e),stack=[...e.children],materials=new Set(),keys=new Map([...assets].map(([id,value])=>[value,id]));let source=native;
    while(stack.length){const node=stack.pop(),render=node.getComponent('render');if(render){
        if(!native){const id=keys.get(render.mesh),model=id?.split(':mesh:')[0];if(!id?.includes(':mesh:')||source&&model!==source)return null;source=model;}
        const material=keys.get(render.material);if(material)materials.add(material);
    }for(const child of node.children)stack.push(child);}
    return source?{source,materials}:null;
}
export function renderInspector(form,e,{assets,renderer,change,onCameraChange,transformInputs,selection=null,cursor=null,cursorVisible=true,cursorVisibilityEnabled=true,onCursorVisibility=null,chooseModel=null,chooseMesh=null,chooseMaterial=null,chooseAudio=null,chooseScript=null,chooseActant=null,inspectReference=null,audioPlayback=null,playback=change,clipboard=null,copyComponent=null,pasteComponent=null,resetProperty=null}){
    const openStates=new Map([...form.querySelectorAll('details[data-section]')].map(el=>[el.dataset.section,el.open]));
    form.replaceChildren();transformInputs.length=0;
    const labelled=(parent,label,control)=>labelControl(parent,label,control);
    const field=(parent,label,value,kind,setter,options,commit=change,reset=undefined,property=null)=>{
        const unset=property?.unset??false;
        let input;
        if(options){
            if(unset)options=[['',translate('Sin definir')],...options];
            input=selectControl(parent.ownerDocument,options,unset?'':value??'');
        }else{
            input=document.createElement('input');input.type=kind==='boolean'?'checkbox':kind==='number'?'number':'text';
            if(kind==='boolean'){input.checked=Boolean(value);input.indeterminate=unset;}
            else input.value=unset?'':value??'';
            if(kind==='number'){input.step='any';input.defaultValue=input.value;}
            if(unset&&kind!=='boolean')input.placeholder=property.group?'—':translate('Sin definir');
        }
        const wrap=labelled(parent,label,input);
        if(property&&!property.group){
            inlineProperty(wrap,[input],{...property,label,clearLabel:translate('Quitar valor fijado'),unsetLabel:translate('Sin definir')});
        }
        if(reset!==undefined)resetProperty?.(wrap,input,()=>commit(()=>setter(reset)));
        input.onchange=()=>{
            if(input.matches(':disabled'))return;
            if(property?.clear&&kind!=='boolean'&&input.value===''&&!input.validity.badInput){property.clear();return;}
            const next=kind==='boolean'?input.checked:kind==='number'?input.valueAsNumber:input.value;
            if(kind==='number'&&!Number.isFinite(Math.fround(next))){input.value=input.defaultValue;if(property){input.dataset.propertyState=unset?'unset':'pinned';input.dispatchEvent(new Event('input'));}return;}
            commit(()=>setter(next));
        };return input;
    };
    const section=(title,{collapsible=true,canonical=false}={})=>{const body=componentSection(form,canonical?title:translate(title),openStates.get(title)??true,collapsible);body.parentElement.dataset.section=title;return body;};
    const vector=(parent,label,values,setter,tracked,reset,property=null,colorPicker=null)=>{
        const group=document.createElement('div'),name=document.createElement('span'),row=document.createElement('div');group.className='property-row vector-property';name.className='property-label';name.textContent=label;row.className='vector';row.setAttribute('role','group');row.setAttribute('aria-label',name.textContent);row.style.gridTemplateColumns=`repeat(${values.length},minmax(0,1fr))`;group.append(name,row);parent.append(group);
        const inputs=Array.from(values,(value,i)=>{
            const input=field(row,['X','Y','Z','W'][i],value,'number',v=>{const next=tracked?Array.from(values,(_,j)=>tracked(j)):Array.from(values);next[i]=v;setter(next,i);},undefined,tracked?fn=>change(fn,true):change,reset?.[i],property?{...property,group:true}:null);
            if(tracked)transformInputs.push({input,read:()=>tracked(i)});return input;
        });
        if(property)inlineProperty(row,inputs,{...property,label,clearLabel:translate('Quitar valor fijado'),unsetLabel:translate('Sin definir')});
        if(colorPicker){const controls=group.lastElementChild,combined=document.createElement('div');combined.className='color-vector';controls.replaceWith(combined);combined.append(colorPicker,controls);}
    };
    const info=section('Actante',{collapsible:false}),entities=selection?.size>1?[...selection]:[e],multi=entities.length>1;
    if(multi){
        const count=document.createElement('div');count.className='readonly';count.textContent=entities.length+' '+translate('actantes seleccionados');info.append(count);
    }else{
        const name=field(info,'name',e.name,'string',v=>{e.name=v;});name.dataset.actantName='';name.disabled=e===cursor;if(name.disabled)name.title=translate('Nombre del cursor reservado');
    }
    if(e===cursor){if(onCursorVisibility){const input=field(info,translate('Mostrar cursor en viewport'),cursorVisible,'boolean',onCursorVisibility,undefined,fn=>fn());input.disabled=!cursorVisibilityEnabled;if(input.disabled)input.title=translate('Iconos de escena deshabilitados');}}
    else{
        const enabled=entities.every(node=>node.enabled),active=field(info,'enabled',enabled,'boolean',v=>{onCameraChange();for(const node of entities)node.setEnabled(v);});active.indeterminate=!enabled&&entities.some(node=>node.enabled);
        if(!multi){const guid=document.createElement('div');guid.className='readonly';guid.textContent='GUID: '+e.guid;info.append(guid);field(info,'tags',e.tags.list().join(', '),'string',v=>e.tags.set([...new Set(v.split(',').map(s=>s.trim()).filter(Boolean))]));}
    }
    const iconButton=(icon,title,run,disabled=false)=>{const b=document.createElement('button');b.type='button';b.className='icon-button';b.dataset.icon=icon;b.title=title;b.setAttribute('aria-label',title);b.disabled=disabled;b.onclick=event=>{event.preventDefault();event.stopPropagation();run();};return b;};
    if(e!==cursor&&!entities.some(node=>sceneModelRoot(node))){
        const available=availableComponents(e,entities),body=section('Añadir componente',{collapsible:false});
        const select=selectControl(body.ownerDocument,available.length?available.map(type=>[type,type]):[['',translate('No hay componentes disponibles')]]),button=document.createElement('button');
        body.classList.add('component-add');select.setAttribute('aria-label',translate('Añadir componente'));
        select.disabled=button.disabled=!available.length;
        button.type='button';button.textContent=translate('Añadir');button.onclick=()=>change(()=>{
            const type=select.value,recipe=componentRecipe(type,assets,renderer),checked=checkedComponents(entities,type,Array(entities.length).fill(recipe),{assets,renderer});
            entities.forEach((node,i)=>node.addComponent(type,checked[i]));
        });body.append(select,button);
        if(clipboard&&pasteComponent&&!entities.every(node=>node.components.has(clipboard.type))){
            const paste=iconButton('paste',translate('Pegar componente')+' · '+clipboard.type,()=>pasteComponent(entities,clipboard.type),clipboard.type==='cameraController'&&!entities.every(node=>node.components.has('camera')));paste.dataset.pasteComponent=clipboard.type;body.append(paste);
        }
    }
    const trans=section('Transform');
    if(entities.some(node=>node.transform.matrixOverride)){
        const note=document.createElement('p');note.textContent=translate(multi?'La selección contiene matrices locales; TRS bloqueado.':'Matriz local authored · TRS y gizmos bloqueados para conservar la matriz.');trans.append(note);
    }else{
        for(const [key,label,setter] of [['position','position','setPosition'],['rotation','rotation','setRotation'],['scale','scale','setScale']]){
            if(e===cursor&&key!=='position')break;
            const common=i=>{const v=e.transform[key][i];return multi&&!entities.every(node=>node.transform[key][i]===v)?null:key==='rotation'?v*180/Math.PI:v;};
            vector(trans,label,[0,1,2].map(common),(next,i)=>{
                if(multi)for(const node of entities){const values=Array.from(node.transform[key]);values[i]=key==='rotation'?next[i]*Math.PI/180:next[i];node.transform[setter](...values);}
                else e.transform[setter](...(key==='rotation'?next.map(v=>v*Math.PI/180):next));
            },common,key==='scale'?[1,1,1]:[0,0,0]);
        }
    }
    if(e===cursor||multi&&entities.some(node=>sceneModelRoot(node)))return;
    if(!multi&&e.parent&&!e.getComponent('render')&&e.children.size){
        const summary=importedRenderSummary(e,assets);
        if(summary){const body=section('render',{canonical:true});const mesh=document.createElement('span');mesh.className='property-label';mesh.textContent='mesh';body.append(mesh);renderReference(body,'model',summary.source,{inspect:inspectReference});const label=document.createElement('span');label.className='property-label';label.textContent='material';body.append(label);for(const id of summary.materials)renderReference(body,'material',id,{inspect:inspectReference});}
    }
    if(sceneModelRoot(e)===e){
        const state=sceneModelAnimation(e,renderer.animation);
        if(state.clips.length){
            const body=section('Animación');
            field(body,'clip',String(state.clip),'string',v=>setSceneModelClip(e,Number(v)),state.clips.map(c=>[String(c.sourceIndex),`${c.name} · ${Number(c.duration.toFixed(3))} s`]));
            const timeLabel=document.createElement('label'),caption=document.createElement('span'),slider=document.createElement('input'),value=document.createElement('output');
            caption.textContent=translate('Ir a tiempo · s');slider.type='range';slider.min=0;slider.max=state.duration;slider.step='any';slider.value=state.time??0;
            const show=()=>{value.textContent=`${Number(slider.value).toFixed(3)} / ${Number(state.duration.toFixed(3))} s`;};
            slider.oninput=show;slider.onchange=()=>{const time=slider.valueAsNumber;playback(()=>seekSceneModelAnimation(e,time));};
            show();timeLabel.append(caption,slider);body.append(timeLabel,value);
            for(const [command,label] of [['play','Reproducir'],['pause','Pausar'],['restart','Reiniciar animación'],['stop','Detener animación']]){
                const button=document.createElement('button');button.type='button';button.textContent=translate(label);
                button.disabled=command==='play'&&state.playing||command==='pause'&&!state.playing;
                button.onclick=()=>playback(()=>controlSceneModelAnimation(e,command));body.append(button);
            }
        }
        return;
    }
    for(const [type,c] of e.components){
        if(multi&&(!Object.hasOwn(sceneComponentSchemas,type)||!entities.every(node=>node.components.has(type))))continue;
        const body=section(type,{canonical:true}),schema=sceneComponentSchemas[type],components=multi?entities.map(node=>node.getComponent(type)):null;
        if(type==='camera'&&c.target||type==='light'&&c.direction){const note=document.createElement('p');note.textContent=translate('Objetivo/dirección explícita de mundo: tiene prioridad sobre la rotación del Transform.');body.append(note);}
        if(type==='camera'&&c.followPlayer!==undefined){const note=document.createElement('p');note.textContent=translate('Seguimiento en Play: un único personaje con Control del jugador. Desplazamiento mundial desde el centro de su cápsula.');body.append(note);}
        if(type==='cameraController'){const note=document.createElement('p');note.textContent=translate('La cámara controla su propia vista en Play. Target: actante independiente, no necesita character.');body.append(note);}
        if(type==='character'){const note=document.createElement('p');note.textContent=translate('Control del jugador: WASD/flechas, Espacio para saltar, stick izquierdo y botón principal del gamepad; gestos táctiles en Play. Movimiento relativo a cámara opcional.');body.append(note);}
        if(type==='rigidbody'||type==='character'){const note=document.createElement('p');note.textContent=translate('Simulación en Play. Los actantes móviles requieren padres con transformación identidad; el controlador usa una cápsula propia.');body.append(note);}
        const update=(key,value,axis=null)=>{if(type==='camera'||type==='cameraController')onCameraChange();if(multi)patchCommonComponent(entities,type,key,value,{assets,renderer},axis);else componentPatch(e,type,key,value,{assets,renderer});};
        if(schema){
            const toggle=document.createElement('input'),heading=body.previousElementSibling;
            toggle.type='checkbox';toggle.className='component-enabled';toggle.checked=multi?components.every(other=>other.enabled):c.enabled;
            toggle.indeterminate=multi&&!toggle.checked&&components.some(other=>other.enabled);
            toggle.title=translate('Activar/desactivar componente')+' · '+type;toggle.setAttribute('aria-label',toggle.title);
            toggle.onclick=event=>event.stopPropagation();toggle.onchange=()=>change(()=>update('enabled',toggle.checked));
            const copy=iconButton('copy',translate('Copiar componente')+' · '+type,()=>copyComponent(e,type),multi||!copyComponent);copy.dataset.copyComponent=type;
            const paste=iconButton('paste',translate('Pegar componente')+' · '+type,()=>pasteComponent(entities,type),!pasteComponent||clipboard?.type!==type);paste.dataset.pasteComponent=type;
            heading.append(toggle,copy,paste);
        }
        if(type==='script'){const note=document.createElement('p');note.textContent=translate('Play ejecuta los scripts del proyecto en un Worker de simulación aislado del editor.');body.append(note);}
        for(const p of describeComponent(type,c,renderer)){
            if(schema&&(p.key==='enabled'||!Object.hasOwn(schema,p.key)))continue;
            if(type==='script'&&(p.key==='scripts'||p.key==='bindings'||p.key==='asset'&&c.bindings!==undefined))continue;
            const label=p.key;
            const modeDependent=Object.values(cameraFields).some(keys=>keys.includes(p.key));
            const applies=other=>type!=='cameraController'||!modeDependent||((cameraFields[other.mode??cameraControllerDefaults.mode]??[]).includes(p.key)&&(p.key!=='collisionRadius'||(other.collision??cameraControllerDefaults.collision)));
            const disabled=!p.editable||!(multi?components.every(applies):applies(c));
            const reason=disabled?translate(p.editable?'Propiedad no disponible en el modo actual':'Sin contrato de autoría: no se puede guardar este componente todavía.'):'';
            const authored=multi?components.map(other=>other[p.key]):[p.value];
            const values=multi?components.map(other=>other[p.key]??fieldDefault(type,other,p.key,renderer)):[p.value??p.defaultValue];
            if(multi&&(!p.editable||authored.some(value=>value!==undefined&&infer(value,schema?.[p.key])!==p.kind)))continue;
            const baseValue=p.value??p.defaultValue,unset=values.every(value=>value===undefined),mixed=!unset&&values.some(value=>isVector(baseValue)&&isVector(value)?value.some((v,i)=>v!==baseValue[i]):value!==baseValue),currentValue=mixed?undefined:baseValue;
            const inherited=authored.every(value=>value===undefined);
            const required=p.key==='enabled'||p.kind==='asset'||p.key==='type'&&['light','rigidbody'].includes(type);
            const reference=p.kind==='actant'||type==='script'&&p.key==='asset'||type==='audioSource'&&p.key==='clip';
            const clear=required?null:()=>change(()=>update(p.key,reference?'':undefined));
            const property={unset:reference?values.every(value=>!value):unset,disabled,reason,clear,inherited:!reference&&inherited&&!unset,
                inheritedLabel:translate(type==='rigidbody'&&p.key==='allowSleep'?'Valor heredado · la política de simulación puede habilitar reposo automático':'Valor predeterminado (heredado)')};
            if(p.kind==='actant'&&chooseActant){
                const target=e.world.guids.get(currentValue),button=document.createElement('button');button.type='button';button.textContent=mixed?translate('Valores distintos'):target?.name??translate(currentValue?'Objetivo no disponible':'Elegir actante…');button.dataset.targetId=currentValue??'';button.title=currentValue??'';button.onclick=()=>chooseActant(e,currentValue);
                inlineProperty(labelled(body,label,button),[button],{...property,label,clearLabel:translate('Quitar valor fijado'),unsetLabel:translate('Sin definir')});continue;
            }
            const scriptPicker=type==='script'&&p.key==='asset'&&chooseScript;
            const audioPicker=type==='audioSource'&&p.key==='clip'&&chooseAudio;
            if(scriptPicker||audioPicker){
                const b=document.createElement('button');b.type='button';
                b.dataset[scriptPicker?'scriptId':'audioId']=currentValue??'';
                b.textContent=mixed?translate('Valores distintos'):currentValue||translate(scriptPicker?'Elegir script…':'Elegir audio…');b.title=b.textContent;
                b.onclick=()=>(scriptPicker||audioPicker)(e,currentValue);
                inlineProperty(labelled(body,label,b),[b],{...property,label,clearLabel:translate('Quitar valor fijado'),unsetLabel:translate('Sin definir')});continue;
            }
            if(!p.editable){const note=document.createElement('div');note.className='readonly disabled-property';note.title=reason;note.textContent=`${label}: ${p.value==null?String(p.value):typeof p.value==='object'?'[referencia / datos internos]':String(p.value)}`;body.append(note);continue;}
            if(p.kind==='asset'){
                const current=mixed?undefined:[...assets].find(([,a])=>a===currentValue)?.[0];
                if(type==='render'&&(p.key==='mesh'&&chooseMesh||p.key==='material'&&chooseMaterial)){
                    const group=document.createElement('div'),heading=document.createElement('span'),references=document.createElement('div');group.className='property-row';heading.className='property-label';heading.textContent=label;references.className='render-reference-list';group.append(heading,references);body.append(group);
                    const choose=p.key==='mesh'?()=>chooseMesh(e,current):()=>chooseMaterial(e,current);
                    renderReference(references,p.key,current,{choose,open:p.key==='mesh'&&chooseModel?()=>chooseModel(e):null,inspect:inspectReference,disabled,mixed});
                    if(mixed){
                        const distinct=new Set(values);
                        for(const [id,value] of assets)if(distinct.delete(value))renderReference(references,p.key,id,{inspect:inspectReference});
                    }
                }else{
                    const owner=p.key==='mesh'?renderer.meshes:renderer.materials,opts=[...assets].filter(([,a])=>owner.has(a)).map(([id])=>[id,id]);
                    if(mixed)opts.unshift(['',translate('Valores distintos')]);
                    const input=field(body,label,current??'','string',v=>update(p.key,assets.get(v)),opts);if(mixed)input.options[0].disabled=true;
                }
                continue;
            }
            const reset=p.defaultValue;
            if(typeof p.kind==='number'){
                const base=baseValue??Array(p.kind).fill(null);
                let colorPicker=null;
                if(!multi&&p.key==='color'&&(p.kind===3||p.kind===4)){
                    const hex='#'+Array.from(base).slice(0,3).map(n=>Math.round(Math.max(0,Math.min(1,toSRGB(Math.max(0,n))))*255).toString(16).padStart(2,'0')).join('');
                    colorPicker=document.createElement('input');colorPicker.type='color';colorPicker.value=hex;colorPicker.setAttribute('aria-label',label+' (sRGB)');colorPicker.disabled=disabled;colorPicker.dataset.propertyState=unset?'unset':'pinned';if(disabled)colorPicker.title=reason;
                    colorPicker.onchange=()=>{const v=colorPicker.value,next=[1,3,5].map(i=>toLinear(parseInt(v.slice(i,i+2),16)/255));if(p.kind===4)next.push(base[3]);change(()=>update(p.key,next));};
                }
                const common=multi?Array.from(base,(v,i)=>values.every(other=>other?.[i]===v)?v:null):base;
                vector(body,label,common,(next,i)=>multi?update(p.key,next[i],i):update(p.key,next),null,reset,property,colorPicker);continue;
            }
            if(['string','boolean','number','actant'].includes(p.kind)){
                const opts=p.options?.map(v=>[v,v]);if(opts&&p.present&&!opts.some(([v])=>v===p.value))opts.push([p.value,p.value]);
                if(opts&&mixed)opts.unshift(['',translate('Valores distintos')]);
                const input=field(body,label,mixed?null:baseValue,p.kind,v=>update(p.key,v),opts,change,reset,property);
                if(mixed){if(p.kind==='boolean')input.indeterminate=true;else if(opts)input.options[0].disabled=true;else input.placeholder=translate('Valores distintos');}
                continue;
            }
            const note=document.createElement('p');note.textContent=`${label}: tipo no editable`;body.append(note);
        }
        if(type==='script'&&!multi&&chooseScript){
            const button=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=translate(label);b.onclick=fn;body.append(b);return b;};
            if(c.bindings!==undefined){
                const bindings=scriptBindings(c);
                const modify=(index,fn)=>change(()=>{const next=scriptBindings(e.getComponent('script'));fn(next,index);setScriptBindings(e,next);});
                for(const [index,binding] of bindings.entries()){
                    const heading=document.createElement('strong');heading.textContent=`bindings[${index}]`;body.append(heading);
                    const pick=button(binding.asset,()=>chooseScript(e,binding.asset,index));pick.title=binding.asset;labelled(body,'asset',pick);
                    field(body,'enabled',binding.enabled,'boolean',v=>{const next=scriptBindings(e.getComponent('script'));next[index].enabled=v;setScriptBindings(e,next);});
                    for(const [key,value] of Object.entries(binding.attributes)){
                        field(body,key,value,typeof value,v=>{const next=scriptBindings(e.getComponent('script'));next[index].attributes[key]=v;setScriptBindings(e,next);});
                        button('− '+key,()=>modify(index,(next,i)=>delete next[i].attributes[key]));
                    }
                    const name=document.createElement('input');name.placeholder='Nombre del atributo';name.maxLength=64;body.append(name);
                    const kind=selectControl(document,[['number','Number'],['boolean','Boolean'],['string','String']]);body.append(kind);
                    button('Añadir atributo',()=>modify(index,(next,i)=>{if(Object.hasOwn(next[i].attributes,name.value))throw Error('Duplicate script attribute');const value=kind.value==='number'?0:kind.value==='boolean'?false:'';Object.defineProperty(next[i].attributes,name.value,{value,enumerable:true,writable:true,configurable:true});}));
                    if(index>0)button('↑ Script',()=>modify(index,(next,i)=>{[next[i-1],next[i]]=[next[i],next[i-1]];}));
                    button('Quitar script',()=>modify(index,(next,i)=>next.splice(i,1)));
                }
            }else if(c.asset){button('Configurar atributos',()=>change(()=>setScriptBindings(e,scriptBindings(c))));}
            button('Añadir otro script',()=>chooseScript(e,null,-1));
        }
        if(!multi&&type==='audioSource'&&c.clip&&audioPlayback){
            for(const [command,label] of [['play','Reproducir audio'],['stop','Detener audio']]){const b=document.createElement('button');b.type='button';b.textContent=translate(label);b.onclick=()=>audioPlayback(e,command);body.append(b);}
        }
        if(schema){
            const remove=iconButton('trash',translate('Quitar componente'),()=>change(()=>{if(type==='camera'||type==='cameraController')onCameraChange();for(const node of entities)node.removeComponent(type);}));remove.classList.add('danger','component-remove');
            body.previousElementSibling.append(remove);
        }
        else {const note=document.createElement('p');note.textContent=translate('Sin contrato de autoría: no se puede guardar este componente todavía.');body.append(note);}
    }

}
