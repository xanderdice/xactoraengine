import {openProjectGame} from '../src/assets/project-game.js';
import {xactoraengine,Gizmos,sceneSettings} from '../src/engine.js';
import {ASSET_LIMIT,ProjectSession,projectRequest,openProjectKTXWriter,readProject,writeProject} from './projects.js';
import {snapshotJSON,renderSceneSettings} from './scenes.js';
import {componentSection,labelControl,selectControl} from './fields.js';
import {ScriptEditor} from './script-editor.js';
import {sceneComponentSchemas,sceneComponentOptions} from '../src/core/scene.js';
import {viewportDefaults,viewportDocument,newDocument,nodeDocument,insertNode,removeBranch,reparent,duplicateBranch,transformKeys,gestureTarget} from './authoring.js';
import {panelWidth} from './navigation.js';
import {cameraViewTarget,viewAngles} from '../src/core/camera.js';

const $=id=>document.getElementById(id),canvas=$('sceneCanvas'),inspector=$('inspector'),tree=$('tree');
const project=new ProjectSession(undefined,saving=>{$('savingIndicator').hidden=!saving;});
const viewportId=crypto.randomUUID();
let game=null,gizmos=null,authored=null,staged=null,selected=null,view=structuredClone(viewportDefaults),busy=false,dirty=false,folder='',assetItems=[],assetSelection=null,scenePanel=false,projectMode='open';
const undo=[],redo=[];let historyChars=0;
const MAX_HISTORY_CHARS=2*1024*1024,MAX_HISTORY=32;
const status=message=>{$('status').textContent=message;};
function error(e){console.error(e);status(String(e?.message??e));}
function notice(message,state='loading'){$('viewportNoticeText').textContent=message;$('viewportNotice').dataset.state=state;$('viewportNotice').hidden=!message;}
function controls(){
    for(const el of document.querySelectorAll('[data-scene]'))el.disabled=!game||busy;
    for(const el of document.querySelectorAll('[data-project]'))el.disabled=!project.current||busy;
    $('gamePlay').disabled=!game||!project.current||busy;
    $('undo').disabled=!game||busy||!undo.length;$('redo').disabled=!game||busy||!redo.length;
    for(const id of ['duplicate','remove'])$(id).disabled=!game||busy||!selected||selected===authored?.root;
    $('newProject').disabled=$('openProject').disabled=busy;
    inspector.inert=busy;tree.inert=busy;
}
async function run(fn,{refresh=false}={}){
    if(busy)return false;busy=true;controls();
    try{await fn();return true;}catch(e){error(e);return false;}finally{busy=false;controls();if(refresh&&authored)renderInspector();}
}
function download(content,name,type='application/json'){
    const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const scriptEditor=new ScriptEditor($('scripteditor'),{project,status,reportError:error,download,menu:$('menubar'),beforeSave:doc=>{if(/^scenes\//i.test(doc.filePath)||/\.prefab\.json$/i.test(doc.filePath))throw Error('Edición textual de escenas/prefabs pendiente de validación autoritativa. Usá el inspector de escena.');}});
async function showScripts(){if(!project.current)return;$('viewport').hidden=true;$('viewport').inert=true;$('scripteditor').hidden=false;$('scripteditor').inert=false;await game?.pause();for(const e of document.querySelectorAll('[data-script-command]'))e.hidden=false;await scriptEditor.show();}
async function showViewport(){scriptEditor.hide();$('scripteditor').hidden=true;$('scripteditor').inert=true;$('viewport').hidden=false;$('viewport').inert=false;for(const e of document.querySelectorAll('[data-script-command]'))e.hidden=true;if(game&&!game.running&&!document.hidden)await game.play();}
function resetHistory(){undo.length=redo.length=0;historyChars=0;}
function remember(previous){
    for(const entry of redo)historyChars-=entry.length;redo.length=0;
    if(previous.length>MAX_HISTORY_CHARS){resetHistory();return;}
    undo.push(previous);historyChars+=previous.length;
    while(undo.length>MAX_HISTORY||historyChars>MAX_HISTORY_CHARS)historyChars-=undo.shift().length;
}
function projectSource(path,doc){
    const request=(op,data,signal)=>projectRequest(op,{project:path,...data},signal);
    const cache=(id,slot)=>({
        readRange:async(key,signal,{maxBytes,verification,scratch,...range})=>{const result=await request('textureCacheRead',{id,slot,key,maxBytes,range,scratch},signal);return result.bytes?result:null;},
        write:(key,bytes,signal)=>request('textureCacheWrite',{id,slot,key,file:new Blob([bytes])},signal),
        ...(typeof navigator.storage?.getDirectory==='function'?{positionalWrites:true,openWriter:(key,signal,size)=>openProjectKTXWriter(signal,size,file=>request('textureCacheWrite',{id,slot,key,file},signal))}:{}),
        ...(slot==='image'?{preparePages:(maxDecodedBytes,signal)=>request('texturePagePrepare',{id,maxDecodedBytes},signal)}:{})
    });
    return {manifest:{version:2,scenes:['authoring.json'],startScene:'authoring.json',assets:Object.fromEntries((doc.assets??[]).map(a=>[a.id,a.path])),modelLinks:{},settings:{fps:60,quality:'auto',touch:false}},
        readScene:async()=>viewportDocument(staged??authored,view,viewportId),
        readAsset:(id,maxBytes,signal,options)=>request('assetRead',{id,maxBytes:Math.min(maxBytes,ASSET_LIMIT),...options},signal),
        modelLinks:(id,signal)=>request('modelLinks',{id},signal),textureCache:cache};
}
async function newGame(path,doc){
    const source=path?projectSource(path,doc):{manifest:{version:2,scenes:['authoring.json'],startScene:'authoring.json',assets:{},modelLinks:{},settings:{fps:60,quality:'auto',touch:false}},readScene:async()=>viewportDocument(staged??authored,view,viewportId),readAsset:async()=>{throw Error('El demo no usa archivos externos');}};
    await game?.dispose();game=null;gizmos=null;
    staged=doc;
    try{
        game=await openProjectGame(canvas,null,{source,systems:{scripts:false,physics:false,animation:false,audio:false},createEngine:async(canvas,options)=>{
            const engine=await xactoraengine.create(canvas,options);
            try{gizmos=await Gizmos.create(engine.renderer);gizmos.root=engine.root;gizmos.pickFilter=a=>!!authored?.entities[a.guid];gizmos.grid=$('grid').getAttribute('aria-pressed')==='true';gizmos.icons=$('icons').getAttribute('aria-pressed')==='true';engine.unscaledSystems.add(stats);return engine;}catch(e){await engine.dispose();throw e;}
        },onError:e=>{error(e);notice(String(e.message??e),'error');}});
        await game.waitForPresentation();authored=doc;await game.play();
    }finally{staged=null;}
}
async function refreshView(){
    if(!game)return;
    const camera=game.engine.world.guids.get(viewportId);if(!camera)return;
    // Persist the visible viewport pose, including when Play makes the tab hidden.
    const matrix=camera.transform.update(),position=Array.from(matrix.subarray(12,15)),{pitch,yaw}=viewAngles(position,cameraViewTarget(camera,matrix));
    if([...position,pitch,yaw].every(Number.isFinite))view={position,rotation:[pitch,yaw,0]};
}
async function persist(){
    if(!authored||!project.current)return;
    await refreshView();
    authored.editorViewport=structuredClone(view);await project.save(snapshotJSON(authored),{serialized:true});dirty=false;renderScenes();status('Escena guardada');
}
async function replace(next,nextView=null){
    if(!game)throw Error('No hay motor activo');
    const previous=authored;await refreshView();const previousView=view;if(nextView)view=structuredClone(nextView);staged=next;notice('Actualizando escena…');
    try{await game.load('authoring.json');await game.waitForPresentation();authored=next;if(!game.running&&!document.hidden)await game.play();notice('');}
    catch(e){staged=previous;authored=previous;view=previousView;try{await game.load('authoring.json');if(!game.running&&!document.hidden)await game.play();notice('');}catch(recovery){notice('No se pudo restaurar la escena','error');throw new AggregateError([e,recovery],'Error de escena y restauración');}throw e;}
    finally{staged=null;}
    if(!authored.entities[selected])selected=null;renderTree();renderInspector();syncSelection();
}
async function structural(mutate){
    const previous=snapshotJSON(authored),next=structuredClone(authored);const choice=mutate(next);
    await replace(next);remember(previous);dirty=true;if(typeof choice==='string'&&authored.entities[choice])selected=choice;
    renderTree();renderInspector();syncSelection();await persist();
}
async function editTransform(id,patch){
    const node=authored.entities[id];if(!node)throw Error('Actante no disponible');
    if(node.model||node.matrix){await structural(d=>Object.assign(d.entities[id],patch));return;}
    const previous=snapshotJSON(authored),running=game.running;
    if(running)await game.pause();
    try{
        const state=await game.editActant(id,patch),accepted=state.actant;
        if(!accepted)throw Error('Cambio no confirmado');
        for(const key of transformKeys)if(Object.hasOwn(patch,key))node[key]=accepted.transform[key];
        if(Object.hasOwn(patch,'enabled'))node.enabled=accepted.enabled;
        remember(previous);dirty=true;
    }finally{if(running&&!document.hidden)await game.play();}
    renderTree();renderInspector();syncSelection();await persist();
}
async function history(from,to){
    if(!from.length)return;const entry=from.at(-1),previous=snapshotJSON(authored);await replace(JSON.parse(entry));from.pop();historyChars-=entry.length;
    if(previous.length<=MAX_HISTORY_CHARS){to.push(previous);historyChars+=previous.length;while(to.length>MAX_HISTORY||historyChars>MAX_HISTORY_CHARS)historyChars-=to.shift().length;}else resetHistory();
    dirty=true;await persist();
}
async function adopt(result){
    if(!scriptEditor.canReplace())throw Error('Guardá o descartá los cambios del script');
    await showViewport();const doc=result.document;
    if(doc.version!==2)throw Error('La reconstrucción requiere escenas v2');
    notice('Cargando proyecto…');selected=null;scenePanel=false;
    if(game&&project.current?.path===result.path)await replace(doc,doc.editorViewport??viewportDefaults);
    else{view=structuredClone(doc.editorViewport??viewportDefaults);await newGame(result.path,doc);}
    project.adopt(result);writeProject(localStorage,project.current);scriptEditor.reset();resetHistory();dirty=false;folder='';assetSelection=null;
    $('projectName').textContent=project.current.name+' · '+project.current.scene;renderTree();renderScenes();renderInspector();await refreshAssets();notice('');status('Proyecto abierto');
}
function syncSelection(){if(gizmos&&game){const mirror=selected?game.engine.world.guids.get(selected)??null:null;gizmos.setSelection(mirror,null,gestureTarget(authored?.entities[selected],mirror));}}
function select(id){if(!authored?.entities[id])return;selected=id;scenePanel=false;assetSelection=null;renderTree();renderInspector();syncSelection();controls();}
function renderTree(){
    tree.replaceChildren();if(!authored)return;
    const query=$('filter').value.trim().toLowerCase(),visible=new Set();
    if(query)for(const [id,node] of Object.entries(authored.entities))if((node.name+' '+id).toLowerCase().includes(query))for(let p=id;p!==null;p=authored.entities[p].parent)visible.add(p);
    const add=(id,depth)=>{if(query&&!visible.has(id))return;const node=authored.entities[id],row=document.createElement('div'),b=document.createElement('button');row.className='tree-row'+(selected===id?' selected':'')+(!node.enabled?' inactive':'');row.setAttribute('role','treeitem');row.setAttribute('aria-selected',String(selected===id));row.style.paddingLeft=`${depth*12}px`;row.draggable=id!==authored.root;b.type='button';b.className='tree-label';b.textContent=node.name;b.onclick=()=>select(id);row.append(b);row.ondragstart=e=>{e.dataTransfer.setData('application/x-xactora-actant',id);e.dataTransfer.effectAllowed='move';};row.ondragover=e=>{if(e.dataTransfer.types.includes('application/x-xactora-actant'))e.preventDefault();};row.ondrop=e=>{e.preventDefault();const child=e.dataTransfer.getData('application/x-xactora-actant');if(child&&!busy)void run(()=>structural(d=>reparent(d,child,id)));};tree.append(row);for(const child of node.children)add(child,depth+1);};
    add(authored.root,0);$('actantCount').textContent=Object.keys(authored.entities).length;
}
function renderScenes(){const host=$('sceneList');host.replaceChildren();for(const scene of project.current?.scenes??[]){const b=document.createElement('button');b.textContent=scene.name;b.className='tree-label';b.setAttribute('aria-pressed',String(scene.name===project.current.scene));b.onclick=()=>run(async()=>{await persist();await adopt(await project.openScene(scene.name));});host.append(b);}}
function field(parent,label,value,onChange,options){
    let input;
    if(options){input=selectControl(document,options.map(v=>[v,v]),value);input.onchange=()=>onChange(input.value);}
    else if(Array.isArray(value)){
        input=document.createElement('div');input.className='vector';input.style.gridTemplateColumns=`repeat(${value.length},minmax(0,1fr))`;
        const fields=value.map((v,i)=>{const f=document.createElement('input');f.type='number';f.step='any';f.required=true;f.value=v;f.setAttribute('aria-label',label+' '+i);input.append(f);return f;});
        for(const f of fields)f.onchange=()=>{if(fields.every(x=>Number.isFinite(x.valueAsNumber)))onChange(fields.map(x=>x.valueAsNumber));};
    }else{input=document.createElement('input');if(typeof value==='boolean'){input.type='checkbox';input.checked=value;input.onchange=()=>onChange(input.checked);}else if(typeof value==='number'){input.type='number';input.step='any';input.value=value;input.onchange=()=>{if(Number.isFinite(input.valueAsNumber))onChange(input.valueAsNumber);};}else{input.type='text';input.value=value??'';input.onchange=()=>onChange(input.value);}}
    return labelControl(parent,label,input);
}
function renderInspector(){
    inspector.replaceChildren();if(!authored)return;
    if(scenePanel){renderSceneSettings(inspector,authored.entities[authored.root].name,sceneSettings(authored.settings),(path,value)=>run(()=>structural(d=>{d.settings=sceneSettings(d.settings);let o=d.settings;for(const key of path.slice(0,-1))o=o[key];o[path.at(-1)]=value;}),{refresh:true}),()=>project.current?project.call('hdrAssets'):[]);return;}
    if(assetSelection){const h=document.createElement('h3');h.textContent=assetSelection.id;inspector.append(h);const p=document.createElement('p');p.textContent=assetSelection.kind+' · '+(assetSelection.bytes??0)+' B';inspector.append(p);if(assetSelection.assetId&&/\.glb$/i.test(assetSelection.id)){const b=document.createElement('button');b.type='button';b.textContent='Añadir a escena';b.onclick=()=>run(()=>addModel(assetSelection));inspector.append(b);}return;}
    const node=authored.entities[selected];if(!node){inspector.textContent='Seleccioná un Actante o la configuración de escena.';return;}
    const id=selected,section=componentSection(inspector,node.name,true,false),edit=(key,value)=>run(()=>editTransform(id,{[key]:value}),{refresh:true});
    field(section,'Nombre',node.name,value=>run(()=>structural(d=>{if(!value.trim())throw Error('Nombre vacío');d.entities[id].name=value.trim();}),{refresh:true}));
    field(section,'Habilitado',node.enabled,value=>edit('enabled',value));
    const tr=componentSection(inspector,'Transform',true);
    if(node.matrix){tr.textContent='Matriz de transformación importada · solo lectura';}
    else for(const key of transformKeys)field(tr,key,node[key],value=>edit(key,value));
    for(const [type,data] of Object.entries(node.components)){
        const group=componentSection(inspector,type,true),update=(key,value)=>run(()=>structural(d=>{d.entities[id].components[type][key]=value;}),{refresh:true});
        field(group,'Habilitado',data.enabled!==false,v=>update('enabled',v));
        for(const [key,v] of Object.entries(data))if(key!=='enabled'&&(typeof v==='number'||typeof v==='boolean'||typeof v==='string'||Array.isArray(v)&&v.every(n=>typeof n==='number')))field(group,key,v,value=>update(key,value),sceneComponentOptions[type]?.[key]);
        const b=document.createElement('button');b.type='button';b.textContent='Quitar componente';b.onclick=()=>run(()=>structural(d=>{delete d.entities[id].components[type];}),{refresh:true});group.append(b);
    }
    if(node.model){const p=document.createElement('p');p.textContent='Modelo: '+node.model.asset;inspector.append(p);}
    const choices=Object.keys(sceneComponentSchemas).filter(type=>!Object.hasOwn(node.components,type)&&['camera','cameraController','light','render','collider','rigidbody','character','audioSource','audioListener'].includes(type));
    const add=selectControl(document,[['','Añadir componente…'],...choices.map(v=>[v,v])],'');add.onchange=()=>{const type=add.value;if(type)void run(()=>structural(d=>{d.entities[id].components[type]=defaultComponent(type);}),{refresh:true});};inspector.append(add);
}
function defaultComponent(type){return {enabled:true,...({render:{mesh:'box',material:'matte'},camera:{near:.1,far:1000,fov:60},cameraController:{mode:'wasdFly'},light:{type:'directional',intensity:1,color:[1,1,1]},collider:{type:'box'},rigidbody:{type:'dynamic',mass:1}}[type]??{})};}
async function addModel(item){const parent=selected??authored.root;await structural(d=>insertNode(d,{...nodeDocument(item.id,parent),model:{asset:item.assetId}}));}
async function refreshAssets(){if(!project.current){assetItems=[];renderAssets();return;}assetItems=await project.assets(folder);renderAssets();}
function renderAssets(){const host=$('assets');host.replaceChildren();const q=$('assetSearch').value.toLowerCase();$('assetPath').textContent=folder||'/';$('assetCount').textContent=assetItems.length;if(folder){const b=document.createElement('button');b.textContent='…';b.onclick=()=>run(async()=>{folder=folder.split('/').slice(0,-1).join('/');await refreshAssets();});host.append(b);}
    for(const item of assetItems){if(!item.id.toLowerCase().includes(q))continue;const b=document.createElement('button'),name=document.createElement('span'),icon=document.createElement('span'),text=document.createElement('span');b.className='asset-item';name.className='asset-name';icon.className='asset-thumb';icon.dataset.icon=item.icon??'file';text.textContent=item.id;name.append(icon,text);b.append(name);b.title=item.id;b.onclick=()=>{assetSelection=item;scenePanel=false;selected=null;renderInspector();syncSelection();renderTree();};b.ondblclick=()=>{if(item.folder)void run(async()=>{folder=[folder,item.id].filter(Boolean).join('/');await refreshAssets();});else if(/\.glb$/i.test(item.id))void run(()=>addModel(item));else if(/\.js$/i.test(item.id))void run(async()=>{await showScripts();await scriptEditor.open(item.assetId,['assets',folder,item.id].filter(Boolean).join('/'));});};host.append(b);}}
async function play(){
    if(!project.current||!game||busy)return;
    if(!confirm('Play ejecutará los scripts del proyecto en una pestaña de origen aislado. ¿Confiás en este código?'))return;
    const tab=window.open('about:blank','_blank');if(!tab)throw Error('El navegador bloqueó la pestaña');
    busy=true;controls();const path=project.current.path;let result;
    try{await persist();await project.writes;result=await project.call('gamePreview',{startScene:project.current.scene,scenes:[project.current.scene],trustedScripts:true});if(tab.closed)throw Error('Se cerró la pestaña');tab.opener=null;tab.location.replace(result.url+'?preview=1');status('Juego abierto en otra pestaña');}
    catch(e){tab.close();if(result)await projectRequest('gamePreviewClose',{project:path,id:result.id});throw e;}finally{busy=false;controls();}
}
async function projectDialog(mode){projectMode=mode;$('projectTitle').textContent=mode==='create'?'Nuevo proyecto':'Abrir proyecto';$('baseLabel').hidden=$('nameLabel').hidden=mode!=='create';$('pathLabel').hidden=mode==='create';$('projectForm').querySelector('.dialog-error').textContent='';if(mode==='create'&&!$('projectForm').elements.base.value)$('projectForm').elements.base.value=await project.defaultBase();if(!$('projectDialog').open)$('projectDialog').showModal();}
$('projectForm').onsubmit=e=>{e.preventDefault();void run(async()=>{const f=e.target.elements;try{if(dirty)await persist();const result=projectMode==='create'?await project.create(f.base.value,f.name.value,newDocument()):await project.open(f.path.value);await adopt(result);$('projectDialog').close();}catch(e){$('projectForm').querySelector('.dialog-error').textContent=e.message;throw e;}});};
inspector.onsubmit=e=>e.preventDefault();$('dialogCreate').onclick=()=>run(()=>projectDialog('create'));$('dialogOpen').onclick=()=>run(()=>projectDialog('open'));$('newProject').onclick=()=>run(()=>projectDialog('create'));$('openProject').onclick=()=>run(()=>projectDialog('open'));$('projectCancel').onclick=()=>$('projectDialog').close();
$('demo').onclick=()=>run(async()=>{if(dirty)await persist();view=structuredClone(viewportDefaults);await newGame(null,newDocument('Demo'));project.current=null;selected=null;resetHistory();dirty=false;renderTree();renderScenes();renderInspector();await refreshAssets();$('projectName').textContent='Demo sin guardar';$('projectDialog').close();notice('');status('Demo · Abrí un proyecto para guardar o jugar');});
$('save').onclick=()=>run(async()=>{await persist();});$('downloadScene').onclick=()=>download(snapshotJSON(authored),project.current?.scene??'Main.json');
$('gamePlay').onclick=()=>{void play().catch(error);};
$('exportGame').onclick=()=>run(async()=>{const name=prompt('Nombre de la carpeta de exportación','Game');if(!name)return;if(!confirm('¿Autorizás incluir los scripts de confianza de este proyecto?'))return;await persist();const result=await project.call('gameExport',{name,startScene:project.current.scene,scenes:project.current.scenes.map(s=>s.name),trustedScripts:true});status('Juego exportado: '+result.path);});
async function createScene(){const name=prompt('Nombre de escena','Scene');if(!name)return;await persist();await adopt(await project.createScene(name.endsWith('.json')?name:name+'.json',newDocument(name)));}
$('newScene').onclick=$('addScene').onclick=()=>run(createScene);
$('undo').onclick=()=>run(()=>history(undo,redo));$('redo').onclick=()=>run(()=>history(redo,undo));$('duplicate').onclick=()=>run(()=>structural(d=>duplicateBranch(d,selected)));$('remove').onclick=()=>{if(confirm('¿Eliminar el Actante y sus hijos?'))void run(()=>structural(d=>removeBranch(d,selected)));};
$('primitiveMenu').onchange=e=>{const type=e.target.value;e.target.value='';if(!type)return;void run(()=>structural(d=>insertNode(d,nodeDocument(({empty:'Actante',box:'Cube',sphere:'Sphere',camera:'Camera',light:'Light'})[type],selected??d.root,type==='empty'?{}:['box','sphere'].includes(type)?{render:{enabled:true,mesh:type,material:'matte'}}:{[type]:defaultComponent(type)}))));};
$('sceneSettings').onclick=()=>{scenePanel=true;assetSelection=null;selected=null;syncSelection();renderInspector();renderTree();};$('filter').oninput=renderTree;
for(const b of document.querySelectorAll('[data-tree-tab]'))b.onclick=()=>{for(const tab of document.querySelectorAll('[data-tree-tab]'))tab.setAttribute('aria-pressed',String(tab===b));$('hierarchy').hidden=b.dataset.treeTab!=='hierarchy';$('scenes').hidden=b.dataset.treeTab!=='scenes';};
$('refreshAssets').onclick=()=>run(refreshAssets);$('assetSearch').oninput=renderAssets;$('assetView').onclick=()=>$('assets').classList.toggle('asset-detail',$('assets').classList.toggle('asset-grid')===false);
$('importAssets').onclick=()=>$('assetFiles').click();$('assetFiles').onchange=e=>{const files=[...e.target.files];e.target.value='';void run(async()=>{for(const file of files)await project.call('assetImport',{folder,name:file.name,file});await refreshAssets();status('Assets importados');});};
$('newAsset').onclick=()=>run(async()=>{const kind=prompt('Tipo: folder, material, script, shader, json, text','folder');if(!kind)return;const name=prompt('Nombre');if(!name)return;await project.createAsset(folder,kind,name);await refreshAssets();});
$('showScripts').onclick=()=>run(showScripts);$('showViewport').onclick=()=>run(showViewport);for(const b of document.querySelectorAll('[data-script-command]'))b.onclick=()=>scriptEditor.command(b.dataset.scriptCommand);
for(const key of ['grid','icons'])$(key).onclick=()=>{if(!gizmos)return;gizmos[key]=!gizmos[key];$(key).setAttribute('aria-pressed',String(gizmos[key]));};
$('resetView').onclick=()=>run(async()=>{const running=game.running;if(running)await game.pause();try{await game.editActant(viewportId,structuredClone(viewportDefaults));view=structuredClone(viewportDefaults);}finally{if(running)await game.play();}});
$('expandView').onclick=()=>{$('expandView').setAttribute('aria-pressed',String($('viewport').classList.toggle('expanded')));};$('toggleStats').onclick=()=>{$('viewStats').hidden=!$('viewStats').hidden;};$('theme').onclick=()=>{const themes=['ice','matrix','graphite'],el=document.documentElement;el.dataset.theme=themes[(themes.indexOf(el.dataset.theme??'ice')+1)%themes.length];};$('help').onclick=()=>$('helpDialog').showModal();
// Coalesce input: at most one outstanding Worker edit and one latest patch.
// No scene reload, history entry or disk write for each pointer movement.
let dragJob=null;
const coords=e=>{const r=canvas.getBoundingClientRect();return [(e.clientX-r.left)*gizmos.w/r.width,(e.clientY-r.top)*gizmos.h/r.height];};
const gesturePatch=target=>Object.fromEntries(transformKeys.map(k=>[k,[...target.transform[k]]]));
function drainDrag(job){
    if(job.work)return job.work;
    job.work=(async()=>{try{await job.paused;while(job.pending){const patch=job.pending;job.pending=null;job.accepted=(await game.editActant(job.id,patch)).actant;}}catch(e){job.error=e;job.pending=null;}})().finally(()=>{job.work=null;if(job.pending&&!job.error)drainDrag(job);});
    return job.work;
}
async function finishDrag(cancel=false){
    const job=dragJob;if(!job||job.finishing)return;job.finishing=true;
    if(cancel){gizmos.cancel();job.pending=job.initial;}else{gizmos.end();job.pending=gesturePatch(job.target);}
    try{await drainDrag(job);while(job.work)await job.work;if(job.error)throw job.error;
        if(!cancel&&job.accepted){for(const key of transformKeys)authored.entities[job.id][key]=job.accepted.transform[key];remember(job.previous);dirty=true;}
    }catch(e){error(e);try{await game.editActant(job.id,job.initial);}catch(recovery){error(recovery);}}
    finally{dragJob=null;try{if(dirty&&!cancel)await persist();}catch(e){error(e);}try{if(job.running&&!document.hidden)await game.play();}catch(e){error(e);}busy=false;controls();renderInspector();syncSelection();}
}
for(const button of document.querySelectorAll('[data-mode]'))button.onclick=()=>{if(!gizmos||busy)return;gizmos.setMode(button.dataset.mode);for(const b of document.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b===button));};
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('pointerdown',e=>{canvas.focus();if(e.button===2&&game&&!busy){void game.engine.input.requestPointerLock().catch(error);return;}if(e.button!==0||!gizmos||busy)return;
    const p=coords(e),target=gizmos.editTarget;
    if(target&&gizmos.begin(...p)){e.preventDefault();busy=true;controls();canvas.setPointerCapture(e.pointerId);const running=game.running;dragJob={id:selected,target,initial:gesturePatch(target),previous:snapshotJSON(authored),running,paused:running?game.pause():Promise.resolve(),pending:null,work:null};drainDrag(dragJob);return;}
    const picked=gizmos.pick(...p);if(picked&&authored.entities[picked.guid])select(picked.guid);
});
canvas.addEventListener('pointermove',e=>{if(!gizmos)return;if(dragJob&&!dragJob.finishing&&!dragJob.error){if(gizmos.move(...coords(e),e.shiftKey)){dragJob.pending=gesturePatch(dragJob.target);drainDrag(dragJob);}}else if(!busy)gizmos.move(...coords(e));});
canvas.addEventListener('pointerup',e=>{if(e.button===2)game?.engine.input.exitPointerLock();if(e.button===0&&dragJob)void finishDrag();});
canvas.addEventListener('pointercancel',()=>void finishDrag(true));
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&dragJob){e.preventDefault();void finishDrag(true);}});
function splitter(id,move){const el=$(id);el.onpointerdown=e=>{el.setPointerCapture(e.pointerId);};el.onpointermove=e=>{if(el.hasPointerCapture(e.pointerId))move(e);};}
splitter('splitLeft',e=>document.documentElement.style.setProperty('--left',panelWidth('left',e.clientX,innerWidth,$('panelatributes').clientWidth)+'px'));splitter('splitRight',e=>document.documentElement.style.setProperty('--right',panelWidth('right',innerWidth-e.clientX,innerWidth,$('panelactant').clientWidth)+'px'));splitter('splitAssets',e=>{const r=$('centerWorkspace').getBoundingClientRect();document.documentElement.style.setProperty('--asset-height',Math.max(120,Math.min(r.height*.7,r.bottom-e.clientY))+'px');});
window.addEventListener('keydown',e=>{if(e.target.matches('input,textarea,select')||$('viewport').hidden||busy)return;if(e.key==='Escape'){$('viewport').classList.remove('expanded');return;}if(e.ctrlKey&&e.key.toLowerCase()==='s'){e.preventDefault();$('save').click();}else if(e.ctrlKey&&e.key.toLowerCase()==='z'){e.preventDefault();(e.shiftKey?$('redo'):$('undo')).click();}else if(e.ctrlKey&&e.key.toLowerCase()==='d'){e.preventDefault();$('duplicate').click();}else if(e.key==='Delete')$('remove').click();});
// No independent animation timer: use the common presentation callbacks for UI counters.
let lastStat=0;function stats(){if(!game||performance.now()-lastStat<500)return;lastStat=performance.now();const e=game.engine,r=e.renderer,ms=e.frameTimeMs;$('statFPS').textContent=ms>0?(1000/ms).toFixed(1):'—';$('statDraws').textContent=r.stats?.drawCalls??'—';$('statVRAM').textContent=(r.resources.bytes/1048576).toFixed(2)+' MiB';$('statHeap').textContent=performance.memory?(performance.memory.usedJSHeapSize/1048576).toFixed(2)+' MiB':'—';}
// Install once per engine at creation, before its scene opens.
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&game&&!game.running&&!busy&&!$('viewport').hidden)void game.play().catch(error);});
window.addEventListener('pagehide',()=>{void game?.dispose();});
controls();void run(async()=>{const last=readProject(localStorage);if(last){try{await adopt(await project.open(last.path,last.scene));return;}catch(e){error(e);}}await projectDialog('open');});
