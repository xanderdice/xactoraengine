import {scriptBindings,validateScriptBindings} from '../src/core/scripts.js';
import { t as translate } from './i18n.js';
import { labelControl, selectControl, componentSection } from './fields.js';
import { defaultFollowOffset, cameraControllerDefaults } from '../src/core/camera.js';
import { physicsComponentError } from '../src/physics/physics.js';
import { toLinear, toSRGB } from '../src/gpu/textures.js';
import { sceneComponentSchemas, sceneComponentOptions, validateSceneComponent, validateSceneComponents, sceneModelRoot, sceneModelAnimation, setSceneModelClip, controlSceneModelAnimation, seekSceneModelAnimation } from '../src/engine.js';

// Presentation hints only. Field names/types and save/load validation come from the
// engine codec. New codec fields appear without adding an inspector branch.
const suggestions={
    camera:{followPlayer:false,followOffset:defaultFollowOffset,near:.1,far:1000,fov:60,target:[0,0,10]},
    cameraController:cameraControllerDefaults,
    light:{type:'point',color:[1,1,1],direction:[0,0,1],intensity:1,range:10,innerAngle:20,outerAngle:35,bakeMode:'auto',castShadows:false,shadowCascades:1,shadowDistance:25,shadowCasterDistance:25,shadowSplitLambda:.5,shadowBias:.001,shadowNormalBias:.02,shadowSoftness:1,shadowStrength:1,shadowNear:.1,shadowFilter:'pcf',shadowAngularRadius:.5,shadowMaxPenumbra:12},
    render:{color:[1,1,1,1],castShadows:true,receiveShadows:true,lod:true,impostor:true,occluder:false,occlusionCull:true,mobility:'static'},
    collider:{type:'box',radius:.5,halfExtents:[.5,.5,.5],trigger:false,layer:1,mask:0xffffffff},
    rigidbody:{type:'dynamic',mass:1,gravityScale:1,restitution:0,friction:.5,allowSleep:false,angular:false,angularDamping:.05},
    character:{playerInput:false,cameraRelative:false,radius:.35,height:1.8,skin:.02,stepHeight:.28,slopeLimit:45,groundSnap:.12,gravityScale:1,speed:4,jumpSpeed:5,layer:1,mask:0xffffffff},
    script:{asset:''},
    audioListener:{target:[0,0,10]},
    audioSource:{clip:'',bus:'master',volume:1,loop:false,spatial:true,refDistance:1,maxDistance:100,rolloff:1}
};
const cameraFields={
    fixed:[],freeFly:['speed','sensitivity'],wasdFly:['speed','sensitivity'],
    thirdPerson:['target','distance','height','lookHeight','sensitivity','collision','collisionRadius'],
    firstPerson:['target','height','sensitivity'],orbit:['target','distance','lookHeight','sensitivity','collision','collisionRadius'],
    topDown:['target','height','distance','lookHeight'],lookAt:['target','lookHeight']
};
const cameraModeLabels={fixed:'Fixed',freeFly:'Free Fly',wasdFly:'WASD Fly',thirdPerson:'Third Person',firstPerson:'First Person',orbit:'Orbit',topDown:'Top Down',lookAt:'Look At'};
const isVector=v=>(Array.isArray(v)||ArrayBuffer.isView(v))&&v.length>=2&&v.length<=4&&Array.from(v).every(Number.isFinite);
function infer(value,kind){if(kind==='asset'||kind==='actant')return kind;if(isVector(value))return value.length;if(['number','string','boolean'].includes(typeof value))return typeof value;return 'readonly';}
export function describeComponent(type,data){
    const schema=sceneComponentSchemas[type]??{},keys=new Set(['enabled',...Object.keys(schema),...Object.keys(data)]);keys.delete('actant');
    return [...keys].map(key=>{
        const present=Object.hasOwn(data,key)&&data[key]!==undefined,kind=key==='enabled'?'boolean':schema[key],value=data[key];
        const inferred=present?infer(value,kind):kind??'readonly';
        // Hints do not override changed field types. Unknown fields are visible but
        // readonly until a serializable authoring contract exists.
        const hint=suggestions[type]?.[key],options=inferred==='string'?sceneComponentOptions[type]?.[key]:undefined;
        const fallback=typeof inferred==='number'?Array(inferred).fill(0):inferred==='boolean'?false:inferred==='number'?0:'';
        const defaultValue=hint!==undefined&&infer(hint,kind)===inferred?hint:fallback;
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
        let next=value;
        if(axis!==null){next=Array.from(c[key]);next[axis]=value;}
        return {...c,[key]:next};
    });
    const checked=checkedComponents(entities,type,documents,context);
    entities.forEach((actant,i)=>actant.updateComponent(type,{[key]:checked[i][key]}));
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
    const data={enabled:true,...(['audioSource','rigidbody','character','script','cameraController'].includes(type)?suggestions[type]:{})};
    for(const [key,kind] of Object.entries(sceneComponentSchemas[type]??{})){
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
export const componentLabel=type=>type==='npc'?'NPC':type==='character'?'Character Controller':type==='cameraController'?'Camera Controller':type[0].toUpperCase()+type.slice(1);
export const availableComponents=(e,entities=[e])=>Object.keys(sceneComponentSchemas).filter(type=>entities.every(node=>!node.components.has(type)&&(type!=='cameraController'||node.components.has('camera'))));
const labelFor=key=>key==='playerInput'?translate('Control del jugador'):key==='cameraRelative'?translate('Movimiento relativo a cámara'):key==='followPlayer'?translate('Seguir al jugador'):key==='followOffset'?translate('Desplazamiento de seguimiento · m'):key.replace(/([a-z])([A-Z])/g,'$1 $2');
export function renderInspector(form,e,{assets,renderer,change,onCameraChange,transformInputs,selection=null,cursor=null,cursorVisible=true,cursorVisibilityEnabled=true,onCursorVisibility=null,chooseModel=null,chooseMesh=null,chooseMaterial=null,chooseAudio=null,chooseScript=null,chooseActant=null,audioPlayback=null,playback=change,clipboard=null,copyComponent=null,pasteComponent=null,resetProperty=null}){
    const openStates=new Map([...form.querySelectorAll('details[data-section]')].map(el=>[el.dataset.section,el.open]));
    form.replaceChildren();transformInputs.length=0;
    const labelled=(parent,label,control)=>labelControl(parent,translate(label),control);
    const field=(parent,label,value,kind,setter,options,commit=change,reset=undefined)=>{
        let input;
        if(options)input=selectControl(parent.ownerDocument,options,value??'');
        else{input=document.createElement('input');input.type=kind==='boolean'?'checkbox':kind==='number'?'number':'text';if(kind==='boolean')input.checked=value;else input.value=value??'';if(kind==='number'){input.step='any';input.defaultValue=input.value;}}
        const wrap=labelled(parent,label,input);
        if(reset!==undefined)resetProperty?.(wrap,input,()=>commit(()=>setter(reset)));
        input.onchange=()=>{const next=kind==='boolean'?input.checked:kind==='number'?input.valueAsNumber:input.value;if(kind==='number'&&!Number.isFinite(Math.fround(next))){input.value=input.defaultValue;return;}commit(()=>setter(next));};return input;
    };
    const section=(title,open=true)=>{const body=componentSection(form,translate(title),openStates.get(title)??open);body.parentElement.dataset.section=title;return body;};
    const vector=(parent,label,values,setter,tracked,reset)=>{
        const name=document.createElement('span'),row=document.createElement('div');name.className='property-label';name.textContent=translate(label);row.className='vector';row.setAttribute('role','group');row.setAttribute('aria-label',translate(label));row.style.gridTemplateColumns=`repeat(${values.length},minmax(0,1fr))`;parent.append(name,row);
        Array.from(values).forEach((value,i)=>{const input=field(row,['X','Y','Z','W'][i],value,'number',v=>{const next=tracked?Array.from(values,(_,j)=>tracked(j)):Array.from(values);next[i]=v;setter(next,i);},undefined,tracked?fn=>change(fn,true):change,reset?.[i]);if(tracked)transformInputs.push({input,read:()=>tracked(i)});});
    };
    const info=section('Actante'),entities=selection?.size>1?[...selection]:[e],multi=entities.length>1;
    if(multi){
        const count=document.createElement('div');count.className='readonly';count.textContent=entities.length+' '+translate('actantes seleccionados');info.append(count);
    }else{
        const name=field(info,'Nombre',e.name,'string',v=>{e.name=v;});name.dataset.actantName='';name.disabled=e===cursor;
    }
    if(e===cursor){if(onCursorVisibility)field(info,'Mostrar cursor en viewport',cursorVisible,'boolean',onCursorVisibility,undefined,fn=>fn()).disabled=!cursorVisibilityEnabled;}
    else{
        const enabled=entities.every(node=>node.enabled),active=field(info,'Activa',enabled,'boolean',v=>{onCameraChange();for(const node of entities)node.setEnabled(v);});active.indeterminate=!enabled&&entities.some(node=>node.enabled);
        if(!multi){const guid=document.createElement('div');guid.className='readonly';guid.textContent='GUID: '+e.guid;info.append(guid);field(info,'Tags',e.tags.list().join(', '),'string',v=>e.tags.set([...new Set(v.split(',').map(s=>s.trim()).filter(Boolean))]));}
    }
    const trans=section('Transform');
    if(entities.some(node=>node.transform.matrixOverride)){
        const note=document.createElement('p');note.textContent=translate(multi?'La selección contiene matrices locales; TRS bloqueado.':'Matriz local authored · TRS y gizmos bloqueados para conservar la matriz.');trans.append(note);
    }else{
        for(const [key,label,setter] of [['position','Posición · m','setPosition'],['rotation','Rotación · °','setRotation'],['scale','Escala','setScale']]){
            if(e===cursor&&key!=='position')break;
            const common=i=>{const v=e.transform[key][i];return multi&&!entities.every(node=>node.transform[key][i]===v)?null:key==='rotation'?v*180/Math.PI:v;};
            vector(trans,label,[0,1,2].map(common),(next,i)=>{
                if(multi)for(const node of entities){const values=Array.from(node.transform[key]);values[i]=key==='rotation'?next[i]*Math.PI/180:next[i];node.transform[setter](...values);}
                else e.transform[setter](...(key==='rotation'?next.map(v=>v*Math.PI/180):next));
            },common,key==='scale'?[1,1,1]:[0,0,0]);
        }
    }
    if(e===cursor||multi&&entities.some(node=>sceneModelRoot(node)))return;
    if(sceneModelRoot(e)===e){
        const state=sceneModelAnimation(e,renderer.animation);
        if(state.clips.length){
            const body=section('Animación');
            field(body,'Clip',String(state.clip),'string',v=>setSceneModelClip(e,Number(v)),state.clips.map(c=>[String(c.sourceIndex),`${c.name} · ${Number(c.duration.toFixed(3))} s`]));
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
    if(clipboard&&pasteComponent){
        const button=document.createElement('button');button.type='button';button.textContent=translate('Pegar componente')+' · '+componentLabel(clipboard.type);button.dataset.pasteComponent=clipboard.type;button.onclick=()=>pasteComponent(entities);info.append(button);
    }
    for(const [type,c] of e.components){
        if(multi&&(!Object.hasOwn(sceneComponentSchemas,type)||!entities.every(node=>node.components.has(type))))continue;
        const body=section(componentLabel(type)),schema=sceneComponentSchemas[type],components=multi?entities.map(node=>node.getComponent(type)):null;
        if(type==='camera'&&c.target||type==='light'&&c.direction){const note=document.createElement('p');note.textContent=translate('Objetivo/dirección explícita de mundo: tiene prioridad sobre la rotación del Transform.');body.append(note);}
        if(type==='camera'&&c.followPlayer!==undefined){const note=document.createElement('p');note.textContent=translate('Seguimiento en Play: un único personaje con Control del jugador. Desplazamiento mundial desde el centro de su cápsula.');body.append(note);}
        if(type==='cameraController'){const note=document.createElement('p');note.textContent=translate('La cámara controla su propia vista en Play. Target: actante independiente, no necesita Character Controller.');body.append(note);}
        if(type==='character'){const note=document.createElement('p');note.textContent=translate('Control del jugador: WASD/flechas, Espacio para saltar, stick izquierdo y botón principal del gamepad; gestos táctiles en Play. Movimiento relativo a cámara opcional.');body.append(note);}
        if(type==='rigidbody'||type==='character'){const note=document.createElement('p');note.textContent=translate('Simulación en Play. Los actantes móviles requieren padres con transformación identidad; el controlador usa una cápsula propia.');body.append(note);}
        const update=(key,value,axis=null)=>{if(type==='camera'||type==='cameraController')onCameraChange();if(multi)patchCommonComponent(entities,type,key,value,{assets,renderer},axis);else componentPatch(e,type,key,value,{assets,renderer});};
        if(type==='script'){const note=document.createElement('p');note.textContent=translate('Play ejecuta los scripts del proyecto en un Worker de simulación aislado del editor.');body.append(note);}
        for(const p of describeComponent(type,c)){
            if(type==='script'&&(p.key==='scripts'||p.key==='bindings'||p.key==='asset'&&c.bindings!==undefined))continue;
            if(type==='camera'&&['followPlayer','followOffset'].includes(p.key)&&!p.present)continue;
            if(type==='cameraController'){
                const fields=cameraFields[c.mode??'fixed']??[];
                if(!['enabled','mode'].includes(p.key)&&!fields.includes(p.key))continue;
                if(p.key==='collisionRadius'&&!c.collision)continue;
            }
            const label=type==='camera'&&p.key==='target'?translate('Punto de mira · m'):labelFor(p.key);
            let values=null;
            if(multi){
                if(!p.editable||p.kind==='readonly')continue;
                if(type==='cameraController'&&p.key!=='enabled'&&p.key!=='mode'&&!components.every(other=>(cameraFields[other.mode??'fixed']??[]).includes(p.key)&&(p.key!=='collisionRadius'||other.collision)))continue;
                values=components.map(other=>other[p.key]);
                if(!p.present||values.some(value=>value===undefined||infer(value,schema?.[p.key])!==p.kind))continue;
            }
            const mixed=multi&&!values.every(value=>value===p.value),currentValue=mixed?undefined:p.value;
            if(p.kind==='actant'&&chooseActant){
                const target=e.world.guids.get(currentValue),button=document.createElement('button');button.type='button';button.textContent=mixed?translate('Valores distintos'):target?.name??translate(currentValue?'Objetivo no disponible':'Elegir actante…');button.dataset.targetId=currentValue??'';button.title=currentValue??'';button.onclick=()=>chooseActant(e,currentValue);labelled(body,'Target',button);
                if(mixed||currentValue){const clear=document.createElement('button');clear.type='button';clear.textContent=translate('Quitar objetivo');clear.onclick=()=>change(()=>update(p.key,''));body.append(clear);}continue;
            }
            const scriptPicker=type==='script'&&p.key==='asset'&&chooseScript;
            const audioPicker=type==='audioSource'&&p.key==='clip'&&chooseAudio;
            if(scriptPicker||audioPicker){
                const b=document.createElement('button');b.type='button';
                b.dataset[scriptPicker?'scriptId':'audioId']=currentValue??'';
                b.textContent=translate(scriptPicker?'Elegir script…':'Elegir audio…');
                b.onclick=()=>(scriptPicker||audioPicker)(e,currentValue);labelled(body,label,b);
                const value=document.createElement('div');value.className='readonly';value.textContent=mixed?translate('Valores distintos'):currentValue||'—';body.append(value);
                if(mixed||currentValue){const clear=document.createElement('button');clear.type='button';clear.textContent=translate(scriptPicker?'Quitar script':'Quitar clip');clear.onclick=()=>change(()=>update(p.key,''));body.append(clear);}
                continue;
            }
            if(!p.editable){const note=document.createElement('div');note.className='readonly';note.textContent=`${label}: ${p.value==null?String(p.value):typeof p.value==='object'?'[referencia / datos internos]':String(p.value)}`;body.append(note);continue;}
            if(p.kind==='asset'){
                const current=mixed?undefined:[...assets].find(([,a])=>a===currentValue)?.[0];
                if(type==='render'&&p.key==='material'&&chooseMaterial){
                    const b=document.createElement('button');b.type='button';b.dataset.icon='material';b.dataset.materialId=current??'';b.textContent=translate('Elegir material…');b.title=current??'';b.onclick=()=>chooseMaterial(e,current);labelled(body,label,b);
                    const value=document.createElement('div');value.className='readonly';value.textContent=mixed?translate('Valores distintos'):current??'—';body.append(value);continue;
                }
                if(p.key==='mesh'&&chooseMesh){
                    const b=document.createElement('button');b.type='button';b.dataset.meshId=current??'';b.textContent=mixed?translate('Valores distintos'):current??translate('Elegir malla…');b.title=b.textContent;b.onclick=()=>chooseMesh(e,current);labelled(body,label,b);
                }else{
                    const owner=p.key==='mesh'?renderer.meshes:renderer.materials,opts=[...assets].filter(([,a])=>owner.has(a)).map(([id])=>[id,id]);
                    if(mixed)opts.unshift(['',translate('Valores distintos')]);
                    const input=field(body,label,current??'','string',v=>update(p.key,assets.get(v)),opts);if(mixed)input.options[0].disabled=true;
                }
                if(type==='render'&&p.key==='mesh'&&chooseModel){const b=document.createElement('button');b.type='button';b.dataset.icon='mesh';b.textContent=translate('Elegir modelo del proyecto…');b.onclick=()=>chooseModel(e);body.append(b);}
                continue;
            }
            if(!p.present){const button=document.createElement('button');button.type='button';button.textContent=translate('Añadir');button.onclick=()=>change(()=>update(p.key,Array.isArray(p.defaultValue)?p.defaultValue.slice():p.defaultValue));labelled(body,label,button).className='optional';continue;}
            const hint=p.key==='enabled'?true:suggestions[type]?.[p.key],reset=infer(hint,schema?.[p.key])===p.kind?hint:undefined;
            if(typeof p.kind==='number'&&isVector(p.value)){
                if(!multi&&p.key==='color'&&(p.kind===3||p.kind===4)){
                    const hex='#'+Array.from(p.value).slice(0,3).map(n=>Math.round(Math.max(0,Math.min(1,toSRGB(Math.max(0,n))))*255).toString(16).padStart(2,'0')).join('');
                    const input=field(body,'Color (sRGB)',hex,'string',v=>{const next=[1,3,5].map(i=>toLinear(parseInt(v.slice(i,i+2),16)/255));if(p.kind===4)next.push(p.value[3]);update(p.key,next);});input.type='color';input.value=hex;
                }
                const common=multi?Array.from(p.value,(v,i)=>values.every(other=>other[i]===v)?v:null):p.value;
                vector(body,label,common,(next,i)=>multi?update(p.key,next[i],i):update(p.key,next),null,reset);continue;
            }
            if(['string','boolean','number'].includes(p.kind)){
                const opts=p.options?.map(v=>[v,type==='cameraController'&&p.key==='mode'?cameraModeLabels[v]:v]);if(opts&&!opts.some(([v])=>v===p.value))opts.push([p.value,p.value]);
                if(opts&&mixed)opts.unshift(['',translate('Valores distintos')]);
                const input=field(body,label,mixed?null:p.value,p.kind,v=>update(p.key,v),opts,change,reset);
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
                    const heading=document.createElement('strong');heading.textContent=`Script ${index+1}`;body.append(heading);
                    const pick=button(binding.asset,()=>chooseScript(e,binding.asset,index));pick.title=binding.asset;
                    field(body,'Enabled',binding.enabled,'boolean',v=>{const next=scriptBindings(e.getComponent('script'));next[index].enabled=v;setScriptBindings(e,next);});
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
        if(schema&&!multi&&copyComponent){const button=document.createElement('button');button.type='button';button.textContent=translate('Copiar componente');button.dataset.copyComponent=type;button.onclick=()=>copyComponent(e,type);body.append(button);}
        if(schema){const remove=document.createElement('button');remove.type='button';remove.className='danger';remove.textContent=translate('Quitar componente');remove.onclick=()=>change(()=>{if(type==='camera'||type==='cameraController')onCameraChange();for(const node of entities)node.removeComponent(type);});body.append(remove);}
        else {const note=document.createElement('p');note.textContent=translate('Sin contrato de autoría: no se puede guardar este componente todavía.');body.append(note);}
    }
    const available=availableComponents(e,entities);
    if(available.length){const body=section('Añadir componente',false),select=selectControl(body.ownerDocument,available.map(type=>[type,['character','cameraController','npc'].includes(type)?componentLabel(type):type])),button=document.createElement('button');button.type='button';button.textContent=translate('Añadir');button.onclick=()=>change(()=>{
        const type=select.value,recipe=componentRecipe(type,assets,renderer),checked=checkedComponents(entities,type,Array(entities.length).fill(recipe),{assets,renderer});
        entities.forEach((node,i)=>node.addComponent(type,checked[i]));
    });body.append(select,button);}
}
