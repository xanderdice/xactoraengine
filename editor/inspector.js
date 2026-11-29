import { t as translate } from './i18n.js';
import { labelControl, selectControl, componentSection } from './fields.js';
import { defaultFollowOffset, cameraControllerDefaults } from '../src/core/camera.js';
import { physicsComponentError } from '../src/physics/physics.js';
import { toLinear, toSRGB } from '../src/gpu/textures.js';
import { sceneComponentSchemas, sceneComponentOptions, validateSceneComponent, sceneModelRoot, sceneModelAnimation, setSceneModelClip, controlSceneModelAnimation, seekSceneModelAnimation } from '../src/engine.js';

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
    const schema=sceneComponentSchemas[type]??{},keys=new Set(['enabled',...Object.keys(schema),...Object.keys(data)]);keys.delete('entity');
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
export function componentPatch(entity,type,key,value,context){
    const c=entity.getComponent(type);if(!c)throw Error('Componente inexistente');
    if(key!=='enabled'&&!Object.hasOwn(sceneComponentSchemas[type]??{},key))throw Error('Campo no editable');
    const checked=validateSceneComponent(type,{...c,[key]:value},context);
    if(['rigidbody','character','collider'].includes(type)){
        const get=name=>name===type?checked:entity.getComponent(name);
        const error=physicsComponentError(get('rigidbody'),get('character'),get('collider'));if(error)throw Error(error);
    }
    entity.updateComponent(type,{[key]:checked[key]});
}
export function componentDefaults(type,assets,renderer){
    const data={enabled:true,...(['audioSource','rigidbody','character','script','cameraController'].includes(type)?suggestions[type]:{})};
    for(const [key,kind] of Object.entries(sceneComponentSchemas[type]??{})){
        if(kind==='asset'){
            const owner=key==='mesh'?renderer.meshes:renderer.materials;
            const found=[...assets.values()].find(a=>owner.has(a));if(!found)throw Error('Falta un asset para '+key);data[key]=found;
        }else if(key==='type')data[key]=suggestions[type]?.type??sceneComponentOptions[type]?.type?.[0]??'';
    }
    return validateSceneComponent(type,data,{assets,renderer});
}
export const componentLabel=type=>type==='npc'?'NPC':type==='character'?'Character Controller':type==='cameraController'?'Camera Controller':type[0].toUpperCase()+type.slice(1);
export const availableComponents=e=>Object.keys(sceneComponentSchemas).filter(type=>!e.components.has(type)&&(type!=='cameraController'||e.components.has('camera')));
const labelFor=key=>key==='playerInput'?translate('Control del jugador'):key==='cameraRelative'?translate('Movimiento relativo a cámara'):key==='followPlayer'?translate('Seguir al jugador'):key==='followOffset'?translate('Desplazamiento de seguimiento · m'):key.replace(/([a-z])([A-Z])/g,'$1 $2');
export function renderInspector(form,e,{assets,renderer,change,onCameraChange,transformInputs,selection=null,cursor=null,cursorVisible=true,onCursorVisibility=null,chooseModel=null,chooseMesh=null,chooseMaterial=null,chooseAudio=null,chooseScript=null,chooseActant=null,audioPlayback=null,playback=change}){
    const openStates=new Map([...form.querySelectorAll('details[data-section]')].map(el=>[el.dataset.section,el.open]));
    form.replaceChildren();transformInputs.length=0;
    const labelled=(parent,label,control)=>labelControl(parent,translate(label),control);
    const field=(parent,label,value,kind,setter,options,commit=change)=>{
        let input;
        if(options)input=selectControl(parent.ownerDocument,options,value??'');
        else{input=document.createElement('input');input.type=kind==='boolean'?'checkbox':kind==='number'?'number':'text';if(kind==='boolean')input.checked=value;else input.value=value??'';if(kind==='number'){input.step='any';input.defaultValue=input.value;}}
        labelled(parent,label,input);input.onchange=()=>{const next=kind==='boolean'?input.checked:kind==='number'?input.valueAsNumber:input.value;if(kind==='number'&&!Number.isFinite(Math.fround(next))){input.value=input.defaultValue;return;}commit(()=>setter(next));};return input;
    };
    const section=(title,open=true)=>{const body=componentSection(form,translate(title),openStates.get(title)??open);body.parentElement.dataset.section=title;return body;};
    const vector=(parent,label,values,setter,tracked)=>{
        const name=document.createElement('span'),row=document.createElement('div');name.className='property-label';name.textContent=translate(label);row.className='vector';row.setAttribute('role','group');row.setAttribute('aria-label',translate(label));row.style.gridTemplateColumns=`repeat(${values.length},minmax(0,1fr))`;parent.append(name,row);
        Array.from(values).forEach((value,i)=>{const input=field(row,['X','Y','Z','W'][i],value,'number',v=>{const next=Array.from(tracked?tracked():values);next[i]=v;setter(next,i);},undefined,tracked?fn=>change(fn,true):change);if(tracked)transformInputs.push({input,read:()=>tracked()[i]});});
    };
    const info=section('Actante'),entities=selection?.size>1?[...selection]:[e],multi=entities.length>1;
    if(multi){
        const count=document.createElement('div');count.className='readonly';count.textContent=entities.length+' '+translate('actantes seleccionados');info.append(count);
    }else{
        const name=field(info,'Nombre',e.name,'string',v=>{e.name=v;});name.dataset.actantName='';name.disabled=e===cursor;
    }
    if(e===cursor){if(onCursorVisibility)field(info,'Mostrar cursor en viewport',cursorVisible,'boolean',onCursorVisibility,undefined,fn=>fn());}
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
            const read=()=>key==='rotation'?Array.from(e.transform.rotation,v=>v*180/Math.PI):e.transform[key];
            const values=multi?Array.from(read(),(v,i)=>entities.every(node=>node.transform[key][i]===e.transform[key][i])?v:null):read();
            vector(trans,label,values,(next,i)=>{
                if(multi)for(const node of entities){const values=Array.from(node.transform[key]);values[i]=key==='rotation'?next[i]*Math.PI/180:next[i];node.transform[setter](...values);}
                else e.transform[setter](...(key==='rotation'?next.map(v=>v*Math.PI/180):next));
            },multi?undefined:read);
        }
    }
    if(multi||e===cursor)return;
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
    for(const [type,c] of e.components){
        const body=section(componentLabel(type)),schema=sceneComponentSchemas[type];
        if(type==='camera'&&c.target||type==='light'&&c.direction){const note=document.createElement('p');note.textContent=translate('Objetivo/dirección explícita de mundo: tiene prioridad sobre la rotación del Transform.');body.append(note);}
        if(type==='camera'&&c.followPlayer!==undefined){const note=document.createElement('p');note.textContent=translate('Seguimiento en Play: un único personaje con Control del jugador. Desplazamiento mundial desde el centro de su cápsula.');body.append(note);}
        if(type==='cameraController'){const note=document.createElement('p');note.textContent=translate('La cámara controla su propia vista en Play. Target: actante independiente, no necesita Character Controller.');body.append(note);}
        if(type==='character'){const note=document.createElement('p');note.textContent=translate('Control del jugador: WASD/flechas, Espacio para saltar, stick izquierdo y botón principal del gamepad; gestos táctiles en Play. Movimiento relativo a cámara opcional.');body.append(note);}
        if(type==='rigidbody'||type==='character'){const note=document.createElement('p');note.textContent=translate('Simulación en Play. Los actantes móviles requieren padres con transformación identidad; el controlador usa una cápsula propia.');body.append(note);}
        const update=(key,value)=>{if(type==='camera'||type==='cameraController')onCameraChange();componentPatch(e,type,key,value,{assets,renderer});};
        if(type==='script'){const note=document.createElement('p');note.textContent=translate('Play requiere una clase registrada por código. La ejecución de archivos JS del proyecto aún no está habilitada.');body.append(note);}
        for(const p of describeComponent(type,c)){
            if(type==='script'&&p.key==='scripts')continue;
            if(type==='camera'&&['followPlayer','followOffset'].includes(p.key)&&!p.present)continue;
            if(type==='cameraController'){
                const fields=cameraFields[c.mode??'fixed']??[];
                if(!['enabled','mode'].includes(p.key)&&!fields.includes(p.key))continue;
                if(p.key==='collisionRadius'&&!c.collision)continue;
            }
            const label=type==='camera'&&p.key==='target'?translate('Punto de mira · m'):labelFor(p.key);
            if(p.kind==='actant'&&chooseActant){
                const target=e.world.guids.get(p.value),button=document.createElement('button');button.type='button';button.textContent=target?.name??translate(p.value?'Objetivo no disponible':'Elegir actante…');button.dataset.targetId=p.value??'';button.title=p.value??'';button.onclick=()=>chooseActant(e,p.value);labelled(body,'Target',button);
                if(p.value){const clear=document.createElement('button');clear.type='button';clear.textContent=translate('Quitar objetivo');clear.onclick=()=>change(()=>update(p.key,''));body.append(clear);}continue;
            }
            const scriptPicker=type==='script'&&p.key==='asset'&&chooseScript;
            const audioPicker=type==='audioSource'&&p.key==='clip'&&chooseAudio;
            if(scriptPicker||audioPicker){
                const b=document.createElement('button');b.type='button';
                b.dataset[scriptPicker?'scriptId':'audioId']=p.value??'';
                b.textContent=translate(scriptPicker?'Elegir script…':'Elegir audio…');
                b.onclick=()=>(scriptPicker||audioPicker)(e,p.value);labelled(body,label,b);
                const value=document.createElement('div');value.className='readonly';value.textContent=p.value||'—';body.append(value);
                if(p.value){const clear=document.createElement('button');clear.type='button';clear.textContent=translate(scriptPicker?'Quitar script':'Quitar clip');clear.onclick=()=>change(()=>update(p.key,''));body.append(clear);}
                continue;
            }
            if(!p.editable){const note=document.createElement('div');note.className='readonly';note.textContent=`${label}: ${p.value==null?String(p.value):typeof p.value==='object'?'[referencia / datos internos]':String(p.value)}`;body.append(note);continue;}
            if(p.kind==='asset'){
                const current=[...assets].find(([,a])=>a===p.value)?.[0];
                if(type==='render'&&p.key==='material'&&chooseMaterial){
                    const b=document.createElement('button');b.type='button';b.dataset.icon='material';b.dataset.materialId=current??'';b.textContent=translate('Elegir material…');b.title=current??'';b.onclick=()=>chooseMaterial(e,current);labelled(body,label,b);
                    const value=document.createElement('div');value.className='readonly';value.textContent=current??'—';body.append(value);continue;
                }
                if(p.key==='mesh'&&chooseMesh){
                    const b=document.createElement('button');b.type='button';b.dataset.meshId=current??'';b.textContent=current??translate('Elegir malla…');b.title=b.textContent;b.onclick=()=>chooseMesh(e,current);labelled(body,label,b);
                }else{
                    const owner=p.key==='mesh'?renderer.meshes:renderer.materials,opts=[...assets].filter(([,a])=>owner.has(a)).map(([id])=>[id,id]);
                    field(body,label,current,'string',v=>update(p.key,assets.get(v)),opts);
                }
                if(type==='render'&&p.key==='mesh'&&chooseModel){const b=document.createElement('button');b.type='button';b.dataset.icon='mesh';b.textContent=translate('Elegir modelo del proyecto…');b.onclick=()=>chooseModel(e);body.append(b);}
                continue;
            }
            if(!p.present){const button=document.createElement('button');button.type='button';button.textContent=translate('Añadir');button.onclick=()=>change(()=>update(p.key,Array.isArray(p.defaultValue)?p.defaultValue.slice():p.defaultValue));labelled(body,label,button).className='optional';continue;}
            if(typeof p.kind==='number'&&isVector(p.value)){
                if(p.key==='color'&&(p.kind===3||p.kind===4)){
                    const hex='#'+Array.from(p.value).slice(0,3).map(n=>Math.round(Math.max(0,Math.min(1,toSRGB(Math.max(0,n))))*255).toString(16).padStart(2,'0')).join('');
                    const input=field(body,'Color (sRGB)',hex,'string',v=>{const next=[1,3,5].map(i=>toLinear(parseInt(v.slice(i,i+2),16)/255));if(p.kind===4)next.push(p.value[3]);update(p.key,next);});input.type='color';input.value=hex;
                }
                vector(body,label,p.value,v=>update(p.key,v));continue;
            }
            if(['string','boolean','number'].includes(p.kind)){
                const opts=p.options?.map(v=>[v,type==='cameraController'&&p.key==='mode'?cameraModeLabels[v]:v]);if(opts&&!opts.some(([v])=>v===p.value))opts.push([p.value,p.value]);
                field(body,label,p.value,p.kind,v=>update(p.key,v),opts);continue;
            }
            const note=document.createElement('p');note.textContent=`${label}: tipo no editable`;body.append(note);
        }
        if(type==='audioSource'&&c.clip&&audioPlayback){
            for(const [command,label] of [['play','Reproducir audio'],['stop','Detener audio']]){const b=document.createElement('button');b.type='button';b.textContent=translate(label);b.onclick=()=>audioPlayback(e,command);body.append(b);}
        }
        if(schema){const remove=document.createElement('button');remove.type='button';remove.className='danger';remove.textContent=translate('Quitar componente');remove.onclick=()=>change(()=>{if(type==='camera'||type==='cameraController')onCameraChange();e.removeComponent(type);});body.append(remove);}
        else {const note=document.createElement('p');note.textContent=translate('Sin contrato de autoría: no se puede guardar este componente todavía.');body.append(note);}
    }
    const available=availableComponents(e);
    if(available.length){const body=section('Añadir componente',false),select=selectControl(body.ownerDocument,available.map(type=>[type,['character','cameraController','npc'].includes(type)?componentLabel(type):type])),button=document.createElement('button');button.type='button';button.textContent=translate('Añadir');button.onclick=()=>change(()=>e.addComponent(select.value,componentDefaults(select.value,assets,renderer)));body.append(select,button);}
}
