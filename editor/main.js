import {openProjectGame} from '../src/assets/project-game.js';
import {xactoraengine,Gizmos,sceneSettings} from '../src/engine.js';
import {ASSET_LIMIT,JSON_LIMIT,ProjectSession,projectRequest,openProjectKTXWriter,readProject,writeProject} from './projects.js';
import {snapshotJSON,renderSceneSettings,renderProjectRuntimeSettings} from './scenes.js';
import {componentSection} from './fields.js';
import {ScriptEditor} from './script-editor.js';
import {field,renderComponents,componentDefaults,patchComponents} from './inspector.js';
import {viewportDefaults,viewportDocument,newDocument,nodeDocument,insertNode,removeBranch,reparent,duplicateBranch,transformKeys,gestureTarget,branchPrefab,insertPrefab,reorderSibling,branchMarked} from './authoring.js';
import {renderMaterialFields} from './material.js';
import {materialDocument,isMaterialAsset,textureMime} from '../src/assets/material-document.js';
import {assetBytes} from '../src/assets/project-resources.js';
import {VirtualRows} from './virtual-rows.js';
import {previewTexture} from './texture-preview.js';
import {isPrefabAsset} from './scenes.js';
import {environmentCubeDocument,isEnvironmentFaceAsset} from '../src/assets/environment-document.js';
import {panelWidth} from './navigation.js';
import {hierarchyItems,formatBytes,properties,actionButton,projectFields} from './panel-tools.js';
import {ContextMenu} from './context-menu.js';
import {readPreferences,writePreferences,normalizePreferences} from './preferences.js';
import {isAudioAsset} from '../src/audio/audio.js';
import {setLanguage,t} from './i18n.js';
import {openGameInterface} from './game-interface.js';
import {captureAssetPreview} from './asset-preview.js';
import {hudImage} from '../src/assets/project-resources.js';
import {adaptiveTargetFPS} from '../src/renderer/adaptive-quality.js';
import {cameraViewTarget,viewAngles} from '../src/core/camera.js';

const $=id=>document.getElementById(id),canvas=$('sceneCanvas'),inspector=$('inspector'),tree=$('tree');
const project=new ProjectSession(undefined,saving=>{$('savingIndicator').hidden=!saving;});
const viewportId=crypto.randomUUID();
let game=null,gizmos=null,authored=null,staged=null,selected=null,view=structuredClone(viewportDefaults),busy=false,dirty=false,folder='',assetItems=[],assetSelection=null,scenePanel=false,projectMode='open';
const treeRows=new VirtualRows(tree),assetRows=new VirtualRows($('assets')),selection=new Set();
const locked=new Set(),hiddenBranches=new Set();let branchClipboard=null;
const collapsed=new Set(),assetSelected=new Set();let assetAnchor=null,inspectorAbort=null,scriptNames=new Map();
const menu=new ContextMenu($('panelContextMenu'));
let prefs=readPreferences(localStorage);
function applyPreferences(){setLanguage(prefs.language);document.documentElement.dataset.theme=prefs.theme;document.documentElement.dataset.fontScale=prefs.fontScale;for(const key of ['grid','icons']){ $(key).setAttribute('aria-pressed',String(prefs[key]));if(gizmos)gizmos[key]=prefs[key];} $('viewStats').hidden=!prefs.stats;if(gizmos)for(const key of ['snapPosition','snapRotation','snapScale'])gizmos[key]=prefs[key];}
function setPreferences(patch){prefs=normalizePreferences({...prefs,...patch});writePreferences(localStorage,prefs);applyPreferences();}
function applyVisibility(engine){engine.renderer.setRenderFilter(hiddenBranches.size?actant=>{for(let e=actant;e;e=e.parent)if(hiddenBranches.has(e.guid))return false;return true;}:null);}
function applyGraphics(engine){engine.setQuality(prefs.gameQuality);engine.setFPS(prefs.viewportFPS);engine.renderer.resolutionScale=prefs.viewportScale;engine.quality.configure({enabled:prefs.viewportAdaptive&&prefs.gameQuality==='auto',targetFPS:adaptiveTargetFPS(prefs.viewportFPS),adaptResolution:prefs.viewportAdaptResolution,adaptShadows:prefs.viewportAdaptShadows,adaptLOD:prefs.viewportAdaptLOD,adaptPost:prefs.viewportAdaptPost,minResolutionScale:Math.min(prefs.viewportMinScale,prefs.viewportScale)});}
async function configurePreference(key,value){const before=prefs;setPreferences({[key]:value});try{if(game&&['speed','sensitivity'].includes(key))await replace(authored);else if(game&&(key.startsWith('viewport')||key==='gameQuality'))applyGraphics(game.engine);}catch(e){prefs=before;writePreferences(localStorage,prefs);applyPreferences();if(game&&!game.engine.deviceLoss)applyGraphics(game.engine);throw e;}}
const undo=[],redo=[];let historyChars=0,componentClipboard=null;
const MAX_HISTORY_CHARS=2*1024*1024,MAX_HISTORY=32;
const status=message=>{$('status').textContent=message;};
function error(e){console.error(e);status(String(e?.message??e));}
function notice(message,state='loading'){$('viewportNoticeText').textContent=message;$('viewportNotice').dataset.state=state;$('viewportNotice').hidden=!message;}
function controls(){
    for(const el of document.querySelectorAll('[data-scene]'))el.disabled=!game||busy;
    for(const el of document.querySelectorAll('[data-project]'))el.disabled=!project.current||busy;
    $('gamePlay').disabled=!game||!project.current||busy;$('gameStop').disabled=busy||!playTab;
    $('undo').disabled=!game||busy||!undo.length;$('redo').disabled=!game||busy||!redo.length;
    for(const id of ['duplicate','remove'])$(id).disabled=!game||busy||!selected||selection.has(authored?.root)||selected===authored?.root;
    $('newProject').disabled=$('openProject').disabled=busy;
    inspector.inert=busy;tree.inert=busy;$('assets').inert=busy;
}
async function run(fn,{refresh=false}={}){
    if(busy)return false;busy=true;controls();
    try{await fn();return true;}catch(e){error(e);return false;}finally{busy=false;controls();if(refresh&&authored)renderInspector();}
}
function showDeviceRecovery(){const dialog=$('deviceRecovery');if(dialog.open)return;$('recoverGpuSave').disabled=!project.current;$('recoverGpuSave').onclick=async()=>{try{if(authored&&project.current){await project.save(snapshotJSON(authored),{serialized:true});await project.writes;}location.reload();}catch(e){$('gpuRecoveryError').textContent=e.message;}};$('recoverGpuDownload').onclick=()=>{if(authored)download(snapshotJSON(authored),'scene-recovery.json');};dialog.showModal();}
function download(content,name,type='application/json'){
    const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const scriptEditor=new ScriptEditor($('scripteditor'),{project,status,reportError:error,download,menu:$('menubar'),beforeSave:doc=>{if(/^scenes\//i.test(doc.filePath)||/\.prefab\.json$/i.test(doc.filePath))throw Error('Edición textual de escenas/prefabs pendiente de validación autoritativa. Usá el inspector de escena.');},onSaved:async()=>{if(project.current){scriptNames=new Map((await project.call('scriptAssets')).map(a=>[a.id,a.path]));renderTree();}return false;}});
async function showScripts(){if(!project.current)return;$('viewport').hidden=true;$('viewport').inert=true;$('scripteditor').hidden=false;$('scripteditor').inert=false;await game?.pause();for(const e of document.querySelectorAll('[data-script-command]'))e.hidden=false;for(const e of document.querySelectorAll('[data-scene-menu]'))e.hidden=true;await scriptEditor.show();}
async function showViewport(){scriptEditor.hide();$('scripteditor').hidden=true;$('scripteditor').inert=true;$('viewport').hidden=false;$('viewport').inert=false;for(const e of document.querySelectorAll('[data-script-command]'))e.hidden=true;for(const e of document.querySelectorAll('[data-scene-menu]'))e.hidden=false;if(game&&!game.running&&!document.hidden)await game.play();}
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
        readScene:async()=>viewportDocument(staged??authored,view,viewportId,prefs),
        readAsset:(id,maxBytes,signal,options)=>request('assetRead',{id,maxBytes:Math.min(maxBytes,ASSET_LIMIT),...options},signal),
        modelLinks:(id,signal)=>request('modelLinks',{id},signal),textureCache:cache};
}
async function newGame(path,doc){
    const source=path?projectSource(path,doc):{manifest:{version:2,scenes:['authoring.json'],startScene:'authoring.json',assets:{},modelLinks:{},settings:{fps:60,quality:'auto',touch:false}},readScene:async()=>viewportDocument(staged??authored,view,viewportId,prefs),readAsset:async()=>{throw Error('El demo no usa archivos externos');}};
    thumbnailAbort?.abort();thumbnailJobs=[];await game?.dispose();game=null;gizmos=null;
    staged=doc;
    try{
        game=await openProjectGame(canvas,null,{source,systems:{scripts:false,physics:false,animation:false,audio:false},createEngine:async(canvas,options)=>{
            const engine=await xactoraengine.create(canvas,options);
            try{gizmos=await Gizmos.create(engine.renderer);gizmos.root=engine.root;gizmos.pickFilter=a=>!!authored?.entities[a.guid];gizmos.grid=$('grid').getAttribute('aria-pressed')==='true';gizmos.icons=$('icons').getAttribute('aria-pressed')==='true';engine.unscaledSystems.add(stats);applyPreferences();return engine;}catch(e){await engine.dispose();throw e;}
        },onError:e=>{error(e);notice(String(e.message??e),'error');if(game?.engine.deviceLoss)showDeviceRecovery();}});
        await game.waitForPresentation();authored=doc;applyGraphics(game.engine);applyVisibility(game.engine);await game.play();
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
    if(!authored.entities[selected])selected=null;syncSelection();renderTree();renderInspector();
}
async function structural(mutate){
    const previous=snapshotJSON(authored),next=structuredClone(authored);const choice=mutate(next);
    for(const [id,node] of Object.entries(authored.entities))if(branchMarked(authored,id,locked)&&JSON.stringify(node)!==JSON.stringify(next.entities[id]))throw Error('Edición bloqueada en la jerarquía');
    await replace(next);remember(previous);dirty=true;if(typeof choice==='string'&&authored.entities[choice]){selected=choice;selection.clear();selection.add(choice);}
    renderTree();renderInspector();syncSelection();await persist();
}
async function editTransforms(ids,patchFor){
    if(ids.some(id=>branchMarked(authored,id,locked)))throw Error('Actante bloqueado');
    const entries=ids.map(guid=>{const node=authored.entities[guid];if(!node)throw Error('Actante no disponible');return {guid,patch:patchFor(node)};});
    if(ids.some(id=>authored.entities[id].model||authored.entities[id].matrix)){await structural(d=>{for(const {guid,patch} of entries)Object.assign(d.entities[guid],patch);});return;}
    const previous=snapshotJSON(authored),running=game.running;
    if(running)await game.pause();
    try{
        const {actants}=await game.editActants(entries);if(actants?.length!==entries.length)throw Error('Cambio no confirmado');
        for(const [i,{guid,patch}] of entries.entries()){
            const node=authored.entities[guid],accepted=actants[i];
            for(const key of transformKeys)if(Object.hasOwn(patch,key))node[key]=accepted.transform[key];
            if(Object.hasOwn(patch,'enabled'))node.enabled=accepted.enabled;
        }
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
    notice('Cargando proyecto…');selected=null;selection.clear();scenePanel=false;if(project.current?.path!==result.path||project.current?.scene!==result.scene){locked.clear();hiddenBranches.clear();}
    if(game&&project.current?.path===result.path)await replace(doc,doc.editorViewport??viewportDefaults);
    else{view=structuredClone(doc.editorViewport??viewportDefaults);await newGame(result.path,doc);}
    if(project.current?.path!==result.path||project.current?.scene!==result.scene){componentClipboard=null;branchClipboard=null;collapsed.clear();locked.clear();hiddenBranches.clear();}project.adopt(result);applyVisibility(game.engine);scriptNames=new Map((await project.call('scriptAssets')).map(a=>[a.id,a.path]));writeProject(localStorage,project.current);scriptEditor.reset();resetHistory();dirty=false;folder='';assetSelection=null;assetSelected.clear();assetAnchor=null;
    $('projectName').textContent=project.current.name+' · '+project.current.scene;renderTree();renderScenes();renderInspector();await refreshAssets();notice('');status('Proyecto abierto');
}
function selectedRoots(){
    if(!authored||!selected)return [];
    if(!selection.has(selected)){selection.clear();selection.add(selected);}
    for(const id of selection)if(!authored.entities[id])selection.delete(id);
    return [...selection].filter(id=>{for(let p=authored.entities[id].parent;p!==null;p=authored.entities[p].parent)if(selection.has(p))return false;return true;});
}
function syncSelection(){
    if(!selected)selection.clear();
    if(!gizmos||!game)return;
    const roots=selectedRoots(),mirrors=roots.map(id=>game.engine.world.guids.get(id));
    if(!roots.length||mirrors.some(m=>!m)||roots.some(id=>branchMarked(authored,id,locked)||branchMarked(authored,id,hiddenBranches))){gizmos.setSelection(null);return;}
    const index=roots.includes(selected)?roots.indexOf(selected):0,targets=roots.map((id,i)=>gestureTarget(authored.entities[id],mirrors[i]));
    // Only detached TRS values can be mutated by the gizmo. The graphical
    // mirrors are used solely for picking and bounds.
    if(mirrors.length===1)gizmos.setSelection(mirrors[0],null,targets[0]);
    else if(targets.every(Boolean))gizmos.setSelection(mirrors[index],mirrors,targets[index],targets);
    else gizmos.setSelection(mirrors[index],mirrors);
}
function clearAssetSelection(){assetSelected.clear();assetAnchor=null;for(const el of $('assets').querySelectorAll('[data-asset-name].selected')){el.classList.remove('selected');el.setAttribute('aria-pressed','false');}}
function select(id,additive=false){if(!authored?.entities[id])return;clearAssetSelection();if(!additive)selection.clear();if(additive&&selection.has(id)){selection.delete(id);selected=[...selection].at(-1)??null;}else{selection.add(id);selected=id;}scenePanel=false;assetSelection=null;syncSelection();renderTree();renderInspector();controls();}
function renderTree(){
    if(!authored){treeRows.set([],{rowRem:2,render:()=>document.createElement('div')});return;}
    const query=$('filter').value.trim(),fields=$('searchFields').value==='all'?['name','guid','tags','component','script']:[$('searchFields').value],items=hierarchyItems(authored,query,fields,collapsed,scriptNames);
    const render=({id,depth})=>{const node=authored.entities[id],row=document.createElement('div'),b=document.createElement('button'),toggle=document.createElement('button');row.className='tree-row'+(selection.has(id)||selected===id?' selected':'')+(!node.enabled?' inactive':'');if(branchMarked(authored,id,locked))row.dataset.viewLocked='';if(branchMarked(authored,id,hiddenBranches))row.dataset.viewHidden='';row.setAttribute('role','treeitem');row.setAttribute('aria-level',String(depth+1));row.setAttribute('aria-selected',String(selection.has(id)||selected===id));row.style.paddingLeft=`${depth*12}px`;row.draggable=id!==authored.root;
        toggle.type='button';toggle.className='tree-toggle';toggle.dataset.icon=collapsed.has(id)&&!query?'chevron':'down';toggle.disabled=!node.children.length||!!query;toggle.setAttribute('aria-label','Expandir/contraer '+node.name);if(node.children.length)row.setAttribute('aria-expanded',String(!collapsed.has(id)||!!query));toggle.onclick=()=>{collapsed.has(id)?collapsed.delete(id):collapsed.add(id);renderTree();};
        b.type='button';b.className='tree-label';b.dataset.icon=node.model?'mesh':node.components.camera?'camera':node.components.light?'light':node.components.render?'box':'group';b.textContent=node.name;b.onclick=e=>select(id,e.ctrlKey||e.metaKey||e.shiftKey);row.append(toggle,b);
        const context=e=>{if(busy)return;e.preventDefault();if(!selection.has(id))select(id);menu.open([{label:locked.has(id)?'Desbloquear edición':'Bloquear edición',disabled:id===authored.root,run:()=>{locked.has(id)?locked.delete(id):locked.add(id);syncSelection();renderTree();renderInspector();}},{label:hiddenBranches.has(id)?'Mostrar en viewport':'Ocultar en viewport',disabled:id===authored.root,run:()=>{hiddenBranches.has(id)?hiddenBranches.delete(id):hiddenBranches.add(id);applyVisibility(game.engine);syncSelection();renderTree();}},{label:'Subir',disabled:id===authored.root,run:()=>run(()=>structural(d=>reorderSibling(d,id,-1)))},{label:'Bajar',disabled:id===authored.root,run:()=>run(()=>structural(d=>reorderSibling(d,id,1)))},{label:'Copiar rama',disabled:id===authored.root,run:()=>{branchClipboard=branchPrefab(authored,id);status('Rama copiada');}},{label:'Pegar como hijo',disabled:!branchClipboard||!!node.model,run:()=>run(()=>structural(d=>insertPrefab(d,branchClipboard,id)))},{label:'Duplicar',icon:'copy',disabled:id===authored.root,run:()=>$('duplicate').click()},{label:'Eliminar',icon:'trash',danger:true,disabled:id===authored.root,run:()=>$('remove').click()},{label:'Guardar como prefab',disabled:!project.current||id===authored.root,run:()=>run(()=>savePrefab(id))}],e.clientX,e.clientY,b);};row.oncontextmenu=context;
        row.ondragstart=e=>{e.dataTransfer.setData('application/x-xactora-actant',id);e.dataTransfer.effectAllowed='move';};row.ondragover=e=>{if(e.dataTransfer.types.includes('application/x-xactora-actant'))e.preventDefault();};row.ondrop=e=>{e.preventDefault();const child=e.dataTransfer.getData('application/x-xactora-actant');if(child&&!busy)void run(()=>structural(d=>reparent(d,child,id)));};return row;};
    treeRows.set(items,{rowRem:2,reveal:items.findIndex(item=>item.id===selected),render});$('actantCount').textContent=Object.keys(authored.entities).length;
}
function renderScenes(){const host=$('sceneList');host.replaceChildren();for(const scene of project.current?.scenes??[]){const b=document.createElement('button');b.textContent=scene.name;b.className='tree-label';b.setAttribute('aria-pressed',String(scene.name===project.current.scene));b.onclick=()=>run(async()=>{await persist();await adopt(await project.openScene(scene.name));});host.append(b);}}
function renderInspector(){
    inspectorAbort?.abort();inspectorAbort=new AbortController();
    for(const audio of inspector.querySelectorAll('audio')){audio.pause();audio.removeAttribute('src');audio.load();}
    inspector.replaceChildren();if(!authored)return;
    if(scenePanel==='project'){projectFields(inspector,project.current.info,project.current.scenes,patch=>run(()=>project.saveSettings(patch),{refresh:true}));renderProjectRuntimeSettings(inspector,project.current.info.gameSettings,(key,value)=>run(async()=>{await project.saveSettings({gameSettings:{[key]:value}});status('Configuración del juego guardada');},{refresh:true}));void projectPrefabSettings(inspectorAbort.signal);actionButton(inspector,'Interfaz del juego / HUD',()=>run(editGameInterface));return;}
    if(scenePanel){const info=project.current?.scenes.find(x=>x.name===project.current.scene);if(info)properties(inspector,'Archivo de escena',{Nombre:info.name,Tamaño:formatBytes(info.bytes),Modificado:info.modified,Actantes:info.count});renderSceneSettings(inspector,authored.entities[authored.root].name,sceneSettings(authored.settings),(path,value)=>run(()=>structural(d=>{d.settings=sceneSettings(d.settings);let o=d.settings;for(const key of path.slice(0,-1))o=o[key];o[path.at(-1)]=value;}),{refresh:true}),()=>project.current?project.call('hdrAssets'):[],game?.engine.renderer.environment?.backgroundReport,project.current?{choose:(apply,id)=>void chooseTexture(id,apply,false,'environmentFace').catch(error),create:async(name,faces)=>{let item;const ok=await run(async()=>{if(!name.trim())throw Error('Nombre de cubemap requerido');const recipe=environmentCubeDocument({version:1,faces});item=await project.call('assetImport',{folder,name:name.trim().replace(/\.env\.json$/i,'')+'.env.json',file:new Blob([JSON.stringify(recipe)],{type:'application/json'})});await refreshAssets();});return ok?item:null;}}:null);return;}
    if(assetSelection){
        const entries=assetItems.filter(x=>x.assetId&&assetSelected.has(x.id));
        if(entries.length>1){properties(inspector,'Assets seleccionados',{Cantidad:entries.length,Tamaño:formatBytes(entries.reduce((n,x)=>n+(x.bytes??0),0))});actionButton(inspector,'Consultar referencias',()=>run(()=>assetReferences(entries)));actionButton(inspector,'Mover selección',()=>run(()=>moveAssets(entries)));return;}
        const item=assetSelection;properties(inspector,item.id,{Tipo:item.kind,Tamaño:formatBytes(item.bytes),GUID:item.assetId,...item.properties});
        if(item.assetId){actionButton(inspector,'Consultar referencias',()=>run(()=>assetReferences([item])));void inspectAsset(item,inspectorAbort.signal);}
        if(item.assetId&&/\.glb$/i.test(item.id))actionButton(inspector,'Añadir a escena',()=>run(()=>addModel(item)));
        if(item.assetId&&isMaterialAsset(item.id))void showMaterial(item);
        if(item.assetId&&isPrefabAsset(item.id)){actionButton(inspector,'Instanciar prefab',()=>run(()=>placePrefab(item)));actionButton(inspector,'Actualizar desde Actante…',()=>run(()=>updatePrefab(item)));}return;}
    const node=authored.entities[selected];if(!node){inspector.textContent='Seleccioná un Actante o la configuración de escena.';return;}
    const id=selected,ids=[...selection].filter(key=>authored.entities[key]);if(!ids.includes(id))ids.push(id);
    if(ids.some(key=>branchMarked(authored,key,locked))){properties(inspector,'Edición bloqueada',{Nombre:node.name,GUID:id});actionButton(inspector,'Desbloquear rama',()=>{for(let key=id;key!=null;key=authored.entities[key]?.parent??null)locked.delete(key);syncSelection();renderTree();renderInspector();});return;}
    const nodes=ids.map(key=>authored.entities[key]),section=componentSection(inspector,nodes.length>1?`${nodes.length} Actantes`:node.name,true,false);
    if(nodes.length===1)field(section,'Nombre',node.name,value=>run(()=>structural(d=>{if(!value.trim())throw Error('Nombre vacío');d.entities[id].name=value.trim();}),{refresh:true}));
    field(section,'Habilitado',node.enabled,value=>run(()=>editTransforms(ids,()=>({enabled:value})),{refresh:true}),null,{values:nodes.map(n=>n.enabled),kind:'boolean'});
    if(nodes.length===1){properties(inspector,'Identidad',{GUID:id,Padre:node.parent?authored.entities[node.parent]?.name:'—',Hijos:node.children.length});field(section,'Tags',(node.tags??[]).join(', '),value=>run(()=>structural(d=>{d.entities[id].tags=[...new Set(value.split(',').map(v=>v.trim()).filter(Boolean))];}),{refresh:true}));}
    const tr=componentSection(inspector,'Transform',true);
    if(nodes.some(n=>n.matrix)){tr.textContent='Matriz de transformación importada · solo lectura';}
    else for(const key of transformKeys)field(tr,key,node[key],(value,axis)=>run(()=>editTransforms(ids,n=>({[key]:axis===undefined?value:n[key].map((v,i)=>i===axis?value:v)})),{refresh:true}),null,{values:nodes.map(n=>n[key]),kind:3});
    const scene=authored,path=project.current?.path;
    const change=fn=>run(async()=>{if(!section.isConnected||authored!==scene||project.current?.path!==path)throw Error('Inspector desactualizado');await structural(fn);},{refresh:true});
    const patch=(type,key,value,axis=null)=>change(d=>patchComponents(d,ids,type,key,typeof value==='function'?value(d.entities[id].components[type]):value,axis));
    renderComponents(inspector,nodes,{project:!!project.current,edit:patch,
        add:type=>change(d=>{for(const key of ids)d.entities[key].components[type]=componentDefaults(type);}),
        remove:type=>change(d=>{for(const key of ids){const c=d.entities[key].components;delete c[type];if(type==='camera')delete c.cameraController;}}),
        copy:(type,data)=>{componentClipboard={type,data:structuredClone(data),path};status('Componente copiado');renderInspector();},
        canPaste:componentClipboard?.path===path&&!!componentClipboard&&nodes.every(n=>!n.model&&(componentClipboard.type!=='cameraController'||n.components.camera)),
        paste:()=>change(d=>{const {type,data}=componentClipboard;for(const key of ids){const next={...d.entities[key].components[type],...structuredClone(data)};if(type==='script'){if(data.bindings!==undefined)delete next.asset;else if(data.asset!==undefined)delete next.bindings;}d.entities[key].components[type]=next;}}),
        pick:(kind,current,apply)=>void chooseReference(kind,current,apply).catch(error),
        inspectMaterial:project.current?id=>void inspectMaterialReference(id).catch(error):null});
    if(nodes.length===1&&id!==authored.root&&project.current){const b=document.createElement('button');b.type='button';b.textContent='Guardar como prefab';b.onclick=()=>run(()=>savePrefab(id));inspector.append(b);}
    if(node.model&&project.current)void inspectNativeModel(node,inspectorAbort.signal);
}
async function addModel(item){const parent=selected??authored.root;await structural(d=>insertNode(d,{...nodeDocument(item.id,parent),model:{asset:item.assetId}}));}
async function refreshAssets(){assetSelected.clear();assetAnchor=null;assetSelection=null;if(!project.current){assetItems=[];renderAssets();return;}assetItems=await project.assets(folder);renderAssets();if(!selected&&!scenePanel)renderInspector();}
// Only mounted raster thumbnails are decoded; no second resident texture cache.
let thumbnailAbort=null,thumbnailJobs=[],thumbnailRunning=false;
async function drainThumbnails(){
    if(thumbnailRunning)return;thumbnailRunning=true;
    try{while(thumbnailJobs.length){const job=thumbnailJobs.shift();await job();}}finally{thumbnailRunning=false;}
}
function renderAssets(){
    const host=$('assets'),q=$('assetSearch').value.toLowerCase();$('assetPath').textContent=folder||'/';$('assetCount').textContent=assetItems.length;
    const grid=host.classList.contains('asset-grid'),items=assetItems.filter(item=>item.id.toLowerCase().includes(q));
    if(folder)items.unshift({id:'…',up:true,folder:true,icon:'folder'});
    assetRows.set(items,{rowRem:grid?7:2.2,cellRem:grid?7:0,gap:grid?6:2,resetRows:()=>{thumbnailAbort?.abort();thumbnailJobs=[];thumbnailAbort=new AbortController();},render:item=>{
        const b=document.createElement('button'),name=document.createElement('span'),icon=document.createElement('span'),text=document.createElement('span');b.className='asset-item';name.className='asset-name';icon.className='asset-thumb';icon.dataset.icon=item.icon??'file';text.textContent=item.id;name.append(icon,text);b.append(name);b.title=item.id;b.dataset.assetName=item.id;b.classList.toggle('selected',assetSelected.has(item.id));b.setAttribute('aria-pressed',String(assetSelected.has(item.id)));if(!grid){const kind=document.createElement('span'),size=document.createElement('span');kind.className='asset-kind';size.className='asset-size';kind.textContent=item.kind??'';size.textContent=item.bytes==null?'—':formatBytes(item.bytes);b.append(kind,size);}
        if(item.up){b.onclick=()=>run(async()=>{folder=folder.split('/').slice(0,-1).join('/');await refreshAssets();});return b;}
        const choose=(e={})=>{if(!item.assetId||(!e.ctrlKey&&!e.metaKey&&!e.shiftKey))assetSelected.clear();if(item.assetId&&e.shiftKey&&assetAnchor){const a=items.findIndex(x=>x.id===assetAnchor),z=items.indexOf(item);if(a>=0){for(const x of items.slice(Math.min(a,z),Math.max(a,z)+1))if(x.assetId)assetSelected.add(x.id);}else assetSelected.add(item.id);}else if((e.ctrlKey||e.metaKey)&&assetSelected.has(item.id))assetSelected.delete(item.id);else assetSelected.add(item.id);assetAnchor=item.id;assetSelection=assetSelected.has(item.id)?item:assetItems.find(x=>assetSelected.has(x.id))??null;scenePanel=false;selected=null;syncSelection();renderInspector();renderTree();controls();for(const el of host.querySelectorAll('[data-asset-name]')){const on=assetSelected.has(el.dataset.assetName);el.classList.toggle('selected',on);el.setAttribute('aria-pressed',String(on));}};
        b.onclick=choose;b.oncontextmenu=e=>{if(!item.assetId||busy)return;e.preventDefault();if(!assetSelected.has(item.id))choose();const entries=assetItems.filter(x=>x.assetId&&assetSelected.has(x.id));menu.open([{label:'Consultar referencias',icon:'eye',run:()=>run(()=>assetReferences(entries))},{label:'Mover o renombrar',icon:'move',disabled:entries.some(x=>/\.glb$|\.mesh\.json$/i.test(x.id)||isMaterialAsset(x.id)),run:()=>run(()=>moveAssets(entries))}],e.clientX,e.clientY,b,'Menú de assets');};
        b.ondblclick=()=>{if(item.folder)void run(async()=>{folder=[folder,item.id].filter(Boolean).join('/');await refreshAssets();});else if(/\.glb$/i.test(item.id))void run(()=>addModel(item));else if(isPrefabAsset(item.id))void run(()=>placePrefab(item));else if(/\.js$/i.test(item.id))void run(async()=>{await showScripts();await scriptEditor.open(item.assetId,['assets',folder,item.id].filter(Boolean).join('/'));});};
        const mime=textureMime(item.id),engine=game?.engine,path=project.current?.path,signal=thumbnailAbort?.signal;
        if(mime&&item.assetId){b.draggable=true;b.ondragstart=e=>{e.dataTransfer.setData('application/x-webgpu-texture',item.assetId);e.dataTransfer.effectAllowed='copy';};}
        if(grid&&engine&&path&&mime&&mime!=='image/ktx2'&&item.assetId){thumbnailJobs.push(async()=>{
            if(signal.aborted||!icon.isConnected)return;
            try{const {canvas}=await previewTexture(engine,(id,maxBytes,signal)=>projectRequest('assetRead',{project:path,id,maxBytes},signal),item.assetId,{maxEdge:64,maxBytes:Math.min(ASSET_LIMIT,engine.renderer.resourcePolicy.streamingSourceBudget()),signal});if(!signal.aborted&&icon.isConnected){canvas.className='asset-preview-thumb';icon.append(canvas);}}catch(e){if(!signal.aborted)icon.title=String(e.message??e);}
        });queueMicrotask(drainThumbnails);}
        return b;
    }});
}
async function projectPrefabSettings(signal){
    const path=project.current.path,host=componentSection(inspector,'Prefabs de runtime'),valid=()=>!signal.aborted&&host.isConnected&&path===project.current?.path;
    field(host,'Carga diferida',project.current.info.deferRuntimePrefabs??false,value=>run(()=>project.saveSettings({deferRuntimePrefabs:value}),{refresh:true}));
    actionButton(host,'Configurar catálogo de prefabs…',()=>run(async()=>{
        const items=await project.call('prefabAssets');if(!valid())return;const selected=new Set(project.current.info.runtimePrefabs??[]),body=$('prefabChoices');body.replaceChildren();
        for(const item of items){const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.value=item.id;input.checked=selected.has(item.id);label.append(input,document.createTextNode(item.path));body.append(label);}
        $('prefabForm').onsubmit=e=>{e.preventDefault();const ids=[...body.querySelectorAll('input:checked')].map(x=>x.value);$('prefabDialog').close();if(valid())void run(()=>project.saveSettings({runtimePrefabs:ids}),{refresh:true});};$('prefabDialog').showModal();
    }));
}
async function inspectAsset(item,signal){
    const path=project.current?.path,host=document.createElement('div');inspector.append(host);host.textContent='Cargando propiedades…';
    const valid=()=>!signal.aborted&&host.isConnected&&project.current?.path===path;
    try{
        const info=await projectRequest('assetInfo',{project:path,id:item.assetId},signal);if(!valid())return;host.replaceChildren();properties(host,'Archivo',{Ruta:info.path,Tamaño:formatBytes(info.bytes),Modificado:info.modified});
        if(info.model){const {animations,metadataBytes,hierarchy,hierarchyTruncated,...model}=info.model;properties(host,'Modelo GLB · geometría fuente',{...model,Animaciones:animations.length,'Metadatos leídos (pico B)':metadataBytes});if(animations.length)properties(host,'Clips',Object.fromEntries(animations.map((name,i)=>[i+1,name])));}
        if(info.texture)properties(host,'Textura KTX2 · cabecera',info.texture);
        if(info.model||info.texture||isMaterialAsset(info.path))actionButton(host,'Previsualización 3D / GPU (bajo demanda)',()=>run(()=>showAssetPreview(item,host,signal)));
        if(/\.mesh\.json$/i.test(info.path)){const mesh=await projectRequest('meshInfo',{project:path,id:item.assetId},signal);if(valid())properties(host,'Malla',mesh);}
        if(textureMime(info.path)&&!info.texture){const {canvas,width,height}=await previewTexture(game.engine,(id,maxBytes,signal)=>projectRequest('assetRead',{project:path,id,maxBytes},signal),item.assetId,{maxBytes:Math.min(ASSET_LIMIT,game.engine.renderer.resourcePolicy.streamingSourceBudget()),signal});if(valid()){properties(host,'Textura',{Ancho:width,Alto:height,Formato:textureMime(info.path)});canvas.className='inspector-raster';host.append(canvas);}}
        if(info.mediaURL&&isAudioAsset(info.path)){const audio=document.createElement('audio');audio.controls=true;audio.preload='metadata';audio.src=info.mediaURL;host.append(audio);audio.onloadedmetadata=()=>{if(valid())properties(host,'Audio',{Duración:Number.isFinite(audio.duration)?audio.duration.toFixed(2)+' s':'—'});};}
    }catch(e){if(valid())host.textContent=String(e.message??e);}
}
async function assetReferences(entries){await project.writes;if(project.unsaved||dirty)throw Error('Guardá la escena antes de consultar referencias');const report=await project.call('assetReferences',{ids:entries.filter(x=>x.assetId).map(x=>x.assetId)});$('referenceReport').textContent=`Assets: ${report.registered} · Escenas: ${report.scenes}\nReferencias: ${report.referenceCount}\n`+report.references.map(x=>x.from+' → '+x.to).join('\n')+`\nSin referencias detectadas: ${report.unreferencedCount}\n`+report.unreferenced.join('\n');$('referenceDialog').showModal();}
async function moveAssets(entries){if(entries.some(x=>!x.assetId||/\.glb$|\.mesh\.json$/i.test(x.id)||isMaterialAsset(x.id)))throw Error('La selección contiene assets vinculados no admitidos para mover');const multiple=entries.length>1,path=prompt(multiple?'Carpeta de destino relativa a assets':'Ruta relativa a assets',multiple?folder:[folder,entries[0].id].filter(Boolean).join('/'));if(path===null)return;const parts=path.split('/'),name=multiple?null:parts.pop(),destination=multiple?path:parts.join('/');const moved=await project.call('assetMove',multiple?{ids:entries.map(x=>x.assetId),folder:destination}:{id:entries[0].assetId,name,folder:destination});for(const item of Array.isArray(moved)?moved:[moved])if(/\.js$/i.test(item.path))scriptNames.set(item.id,item.path);folder=destination;assetSelection=null;await refreshAssets();renderInspector();renderTree();}
async function editGameInterface(){const path=project.current.path,images=(await project.call('textureAssets')).filter(x=>['image/png','image/jpeg','image/webp'].includes(textureMime(x.path)));openGameInterface({info:project.current.info,images,resolveImage:(id,signal)=>hudImage((id,maxBytes,signal)=>projectRequest('assetRead',{project:path,id,maxBytes},signal),id,signal),save:async patch=>{if(project.current?.path!==path)throw Error('Proyecto cambiado');await project.saveSettings(patch);renderInspector();status('Interfaz del juego guardada');},reportError:error});}
function updatePrefab(item){const scene=authored,path=project.current.path;showReferencePicker(Object.values(scene.entities).filter(n=>n.resource_id!==scene.root).map(n=>({id:n.resource_id,path:n.name+' · '+n.resource_id})),selected,id=>run(async()=>{if(authored!==scene||project.current?.path!==path)throw Error('Escena cambiada');if(!confirm('¿Actualizar este prefab conservando su GUID?'))return;await project.savePrefab(item.assetId,branchPrefab(scene,id));await refreshAssets();status('Prefab actualizado');}),()=>authored===scene&&project.current?.path===path);}
async function showAssetPreview(item,host,signal){if(!confirm('La captura usa temporalmente otra instancia del mismo motor y puede aumentar la memoria. ¿Continuar?'))return;const path=project.current.path,running=game.running;if(running)await game.pause();try{const canvas=await captureAssetPreview(item,projectSource(path,authored),{signal});if(!signal.aborted&&host.isConnected){host.querySelector('.gpu-preview')?.remove();canvas.className='inspector-raster gpu-preview';host.append(canvas);}}finally{if(running&&!document.hidden&&!game.engine.deviceLoss)await game.play();}}
async function inspectNativeModel(node,signal){const path=project.current.path,host=componentSection(inspector,'Modelo GLB nativo'),scene=authored;try{const info=await projectRequest('assetInfo',{project:path,id:node.model.asset},signal);if(signal.aborted||!host.isConnected)return;properties(host,'Fuente',{Ruta:info.path,GUID:node.model.asset,Nodos:info.model?.nodes,Animaciones:info.model?.animations.length});if(info.model?.animations.length){const choice=document.createElement('select');for(const [i,name] of info.model.animations.entries())choice.add(new Option(name,i));choice.value=String(node.model.clip??0);choice.onchange=()=>run(async()=>{if(scene!==authored)throw Error('Inspector desactualizado');await structural(d=>{d.entities[node.resource_id].model.clip=Number(choice.value);});});host.append(choice);actionButton(host,'Previsualizar clip',()=>run(()=>showAssetPreview({id:info.path,assetId:node.model.asset,clip:Number(choice.value)},host,signal)));}if(info.model?.hierarchy?.length){const summary=document.createElement('details'),title=document.createElement('summary'),pre=document.createElement('pre');title.textContent='Subactantes GLB · sólo lectura'+(info.model.hierarchyTruncated?' (primeros 1000)':'');pre.textContent=info.model.hierarchy.map(n=>`${n.index}: ${n.name} · hijos: ${n.children.join(', ')}`).join('\n');summary.append(title,pre);host.append(summary);} }catch(e){if(!signal.aborted&&host.isConnected)host.textContent=e.message;}}
function showPreferences(){const dialog=$('preferencesDialog'),host=$('preferencesFields');host.replaceChildren();const body=componentSection(host,'Interfaz y herramientas');for(const [key,label,choices] of [['language','Idioma',['es','en']],['theme','Tema',['ice','matrix','graphite']],['fontScale','Tamaño de texto',['1','1.15','1.3']],['stats','Estadísticas'],['grid','Grilla'],['icons','Iconos'],['snap','Ajuste de gizmos'],['snapPosition','Paso de posición'],['snapRotation','Paso de rotación'],['snapScale','Paso de escala']]){const value=prefs[key];field(body,label,value,v=>setPreferences({[key]:v}),choices,{kind:typeof value==='boolean'?'boolean':typeof value==='number'?'number':'string'});}const graphics=componentSection(host,'Gráficos y rendimiento');for(const [key,label,options] of [['gameQuality','Perfil',['auto','performance','balanced','realistic','manual']],['viewportFPS','Límite FPS'],['viewportScale','Escala de resolución'],['viewportMinScale','Escala mínima'],['viewportAdaptive','Calidad adaptativa'],['viewportAdaptResolution','Adaptar resolución'],['viewportAdaptShadows','Adaptar sombras'],['viewportAdaptLOD','Adaptar LOD'],['viewportAdaptPost','Adaptar postprocesado'],['speed','Velocidad de cámara'],['sensitivity','Sensibilidad']])field(graphics,label,prefs[key],v=>void run(()=>configurePreference(key,v)),options);dialog.showModal();}
$('backupScene').onclick=()=>run(async()=>{await persist();const result=await project.call('sceneBackup',{name:project.current.scene});status('Copia de seguridad: '+result.name);});
$('recoverScene').onclick=()=>run(async()=>{const entries=await project.call('sceneBackups');if(!entries.length){status('No hay copias de seguridad');return;}const host=$('backupList');host.replaceChildren();for(const entry of entries)actionButton(host,entry.name,()=>{$('backupDialog').close();void run(async()=>{const name=prompt('Nombre de nueva escena','Recovered.json');if(!name)return;await project.call('sceneRecover',{backup:entry.name,name:name.endsWith('.json')?name:name+'.json'});await adopt(await project.openScene(name.endsWith('.json')?name:name+'.json'));});});$('backupDialog').showModal();});
async function readDocument(id){const file=await project.call('assetRead',{id,maxBytes:JSON_LIMIT});return JSON.parse(new TextDecoder().decode(assetBytes(file)));}
async function placePrefab(item){const recipe=await readDocument(item.assetId);await structural(d=>insertPrefab(d,recipe,selected??d.root));}
async function savePrefab(id){const name=prompt('Nombre del prefab',authored.entities[id].name);if(!name?.trim())return;const recipe=branchPrefab(authored,id);await project.call('assetImport',{folder,name:name.trim().replace(/\.prefab\.json$/i,'')+'.prefab.json',file:new Blob([JSON.stringify(recipe)],{type:'application/json'})});await refreshAssets();status('Prefab guardado');}
// Reuse the material schema and existing project transaction; .mat remains authoritative.
async function showMaterial(item){
    const host=document.createElement('div'),path=project.current.path;inspector.append(host);host.textContent='Cargando material…';
    const current=()=>host.isConnected&&assetSelection===item&&project.current?.path===path;
    try{
        let previous=materialDocument(await readDocument(item.assetId));const choices=await project.call('textureAssets',{ids:Object.values(previous.maps??{})});if(!current())return;
        host.replaceChildren();renderMaterialFields(host,previous,choices,document=>run(async()=>{
            if(!current())throw Error('Material no seleccionado');if(dirty)await persist();
            const saved=await project.saveMaterial(item.assetId,document);
            try{const next=(await project.openScene(project.current.scene)).document;await replace(next);previous=saved;status('Material guardado');}
            catch(e){try{await project.saveMaterial(item.assetId,previous);await replace((await project.openScene(project.current.scene)).document);}catch(recovery){throw new AggregateError([e,recovery],'No se pudo restaurar el material');}throw e;}
        },{refresh:true}),v=>v,(id,apply,dropped)=>{void chooseTexture(id,apply,dropped).catch(error);},async id=>{
            if(!current())return null;return (await previewTexture(game.engine,(id,maxBytes,signal)=>projectRequest('assetRead',{project:path,id,maxBytes},signal),id,{maxEdge:64,maxBytes:Math.min(ASSET_LIMIT,game.engine.renderer.resourcePolicy.streamingSourceBudget())})).canvas;
        },(wrap,input,reset)=>{const b=document.createElement('button');b.type='button';b.className='property-clear';b.textContent='↶';b.title='Restablecer valor sugerido';b.onclick=()=>{if(current()&&!busy&&!input.matches(':disabled'))reset();};const frame=document.createElement('div');frame.className='inline-property label-property';wrap.replaceWith(frame);frame.append(wrap,b);});
    }catch(e){if(current()){host.textContent=String(e.message??e);error(e);}}
}
async function chooseTexture(id,apply,dropped,kind='texture'){
    const path=project.current.path,operation={texture:'textureAssets',environmentFace:'hdrAssets',material:'materialAssets',script:'scriptAssets',audio:'audioAssets'}[kind];if(!operation)throw Error('Tipo de selector inválido');
    const catalogue=await project.call(operation),items=kind==='environmentFace'?catalogue.filter(x=>isEnvironmentFaceAsset(x.path)):catalogue;if(project.current?.path!==path)return;
    if(dropped){const item=items.find(x=>x.id===id);if(!item)throw Error('Textura no registrada');await apply(item.id,item.path);return;}
    showReferencePicker(items,id,apply,()=>project.current?.path===path);
}
async function inspectMaterialReference(id){
    const scene=authored,path=project.current?.path;if(!path)return;
    const item=(await project.call('materialAssets')).find(a=>a.id===id);
    if(authored!==scene||project.current?.path!==path)return;if(!item)throw Error('Material de proyecto no disponible');
    clearAssetSelection();assetSelection={assetId:item.id,id:item.path,kind:'material'};selected=null;selection.clear();scenePanel=false;syncSelection();renderTree();renderInspector();controls();
}
async function chooseReference(kind,current,apply){
    const scene=authored,path=project.current?.path,valid=()=>authored===scene&&project.current?.path===path;
    if(kind==='actant')return showReferencePicker(Object.values(scene.entities).map(n=>({id:n.resource_id,path:n.name})),current,apply,valid);
    if(kind==='mesh'){
        // Only authored flat mesh handles, never native model internals. The loader owns assets.
        const ids=new Set(['box','sphere',...Object.values(scene.entities).map(n=>n.components.render?.mesh).filter(Boolean)]);
        return showReferencePicker([...ids].map(id=>({id,path:id})),current,apply,valid);
    }
    if(kind==='material'){
        const assets=project.current?await project.call('materialAssets'):[];if(!valid())return;
        const items=[{id:'matte',path:'matte'},...assets],known=new Set(items.map(a=>a.id));
        for(const n of Object.values(scene.entities)){const id=n.components.render?.material;if(id&&!known.has(id)){known.add(id);items.push({id,path:id});}}
        return showReferencePicker(items,current,apply,valid);
    }
    if(!project.current)throw Error('Abrí un proyecto para seleccionar assets');
    return chooseTexture(current,(id,path)=>{if(valid())return apply(id,path);},false,kind);
}
function showReferencePicker(items,id,apply,valid){
    const dialog=document.createElement('dialog'),filter=document.createElement('input'),list=document.createElement('div'),close=document.createElement('button');filter.placeholder='Buscar';list.style.cssText='height:45vh;overflow:auto';close.textContent='Cancelar';dialog.append(filter,list,close);document.body.append(dialog);const rows=new VirtualRows(list);
    const draw=()=>rows.set(items.filter(x=>x.path.toLowerCase().includes(filter.value.toLowerCase())),{rowRem:2,render:item=>{const b=document.createElement('button');b.textContent=item.path;b.setAttribute('aria-pressed',String(item.id===id));b.onclick=()=>{dialog.close();if(valid())void Promise.resolve().then(()=>apply(item.id,item.path)).catch(error);};return b;}});
    filter.oninput=()=>{list.scrollTop=0;draw();};close.onclick=()=>dialog.close();dialog.onclose=()=>{rows.dispose();dialog.remove();};dialog.showModal();draw();filter.focus();
}
let playTab=null,playPackage=null;
async function stopPlay(){const tab=playTab,pkg=playPackage;tab?.close();if(pkg)await projectRequest('gamePreviewClose',{project:pkg.path,id:pkg.id});playTab=playPackage=null;$('gameStop').disabled=true;}
async function play(){
    if(!project.current||!game||busy)return;
    if(playTab&&!playTab.closed){playTab.focus();return;}
    if(!confirm('Play ejecutará los scripts del proyecto en una pestaña de origen aislado. ¿Confiás en este código?'))return;
    const tab=window.open('about:blank','_blank');if(!tab)throw Error('El navegador bloqueó la pestaña');
    busy=true;controls();const path=project.current.path;let result;
    try{if(playPackage)await stopPlay();await persist();await project.writes;result=await project.call('gamePreview',{startScene:project.current.scene,scenes:[project.current.scene],trustedScripts:true});if(tab.closed)throw Error('Se cerró la pestaña');tab.opener=null;tab.location.replace(result.url+'?preview=1');playTab=tab;playPackage={path,id:result.id};$('gameStop').disabled=false;status('Juego abierto en otra pestaña');}
    catch(e){tab.close();if(result)await projectRequest('gamePreviewClose',{project:path,id:result.id});throw e;}finally{busy=false;controls();}
}
async function projectDialog(mode){projectMode=mode;$('projectTitle').textContent=mode==='create'?'Nuevo proyecto':'Abrir proyecto';$('baseLabel').hidden=$('nameLabel').hidden=mode!=='create';$('pathLabel').hidden=mode==='create';$('projectForm').querySelector('.dialog-error').textContent='';if(mode==='create'&&!$('projectForm').elements.base.value)$('projectForm').elements.base.value=await project.defaultBase();if(!$('projectDialog').open)$('projectDialog').showModal();}
$('projectForm').onsubmit=e=>{e.preventDefault();void run(async()=>{const f=e.target.elements;try{if(dirty)await persist();const result=projectMode==='create'?await project.create(f.base.value,f.name.value,newDocument()):await project.open(f.path.value);await adopt(result);$('projectDialog').close();}catch(e){$('projectForm').querySelector('.dialog-error').textContent=e.message;throw e;}});};
inspector.onsubmit=e=>e.preventDefault();$('dialogCreate').onclick=()=>run(()=>projectDialog('create'));$('dialogOpen').onclick=()=>run(()=>projectDialog('open'));$('newProject').onclick=()=>run(()=>projectDialog('create'));$('openProject').onclick=()=>run(()=>projectDialog('open'));$('projectCancel').onclick=()=>$('projectDialog').close();
$('demo').onclick=()=>run(async()=>{if(dirty)await persist();view=structuredClone(viewportDefaults);locked.clear();hiddenBranches.clear();await newGame(null,newDocument('Demo'));project.current=null;selected=null;selection.clear();resetHistory();dirty=false;renderTree();renderScenes();renderInspector();await refreshAssets();$('projectName').textContent='Demo sin guardar';$('projectDialog').close();notice('');status('Demo · Abrí un proyecto para guardar o jugar');});
$('save').onclick=()=>run(async()=>{await persist();});$('downloadScene').onclick=()=>download(snapshotJSON(authored),project.current?.scene??'Main.json');
$('gamePlay').onclick=()=>{void play().catch(error);};
$('exportGame').onclick=()=>{if(!project.current||busy)return;const form=$('exportForm'),host=$('exportScenes');host.replaceChildren();form.elements.trusted.checked=false;const select=form.elements.startScene;select.replaceChildren();for(const scene of project.current.scenes){const label=document.createElement('label'),input=document.createElement('input'),option=document.createElement('option');input.type='checkbox';input.name='scene';input.value=scene.name;input.checked=true;label.append(input,document.createTextNode(scene.name));host.append(label);option.value=scene.name;option.textContent=scene.name;select.append(option);}select.value=project.current.info.startScene??project.current.scene;$('exportDialog').showModal();};
$('cancelPrefabs').onclick=()=>$('prefabDialog').close();
$('cancelExport').onclick=()=>$('exportDialog').close();
$('exportForm').onsubmit=e=>{e.preventDefault();const data=new FormData(e.currentTarget),scenes=data.getAll('scene'),startScene=data.get('startScene');if(!data.get('trusted')){status('Autorización de scripts requerida');return;}if(!scenes.includes(startScene)){status('La escena inicial debe incluirse en el paquete');return;}$('exportDialog').close();void run(async()=>{await persist();const result=await project.call('gameExport',{name:data.get('name'),startScene,scenes,trustedScripts:true});status('Juego exportado: '+result.path);});};
async function createScene(){const name=prompt('Nombre de escena','Scene');if(!name)return;await persist();await adopt(await project.createScene(name.endsWith('.json')?name:name+'.json',newDocument(name)));}
$('newScene').onclick=$('addScene').onclick=()=>run(createScene);
$('undo').onclick=()=>run(()=>history(undo,redo));$('redo').onclick=()=>run(()=>history(redo,undo));$('duplicate').onclick=()=>run(()=>structural(d=>{let id;for(const root of selectedRoots())id=duplicateBranch(d,root);return id;}));$('remove').onclick=()=>{if(confirm('¿Eliminar los Actantes seleccionados y sus hijos?'))void run(()=>structural(d=>{for(const root of selectedRoots())removeBranch(d,root);}));};
$('primitiveMenu').onchange=e=>{const type=e.target.value;e.target.value='';if(!type)return;void run(()=>structural(d=>insertNode(d,nodeDocument(({empty:'Actante',box:'Cube',sphere:'Sphere',camera:'Camera',light:'Light'})[type],selected??d.root,type==='empty'?{}:['box','sphere'].includes(type)?{render:{enabled:true,mesh:type,material:'matte'}}:{[type]:defaultComponent(type)}))));};
$('gameStop').onclick=()=>run(stopPlay);$('gameInterface').onclick=()=>run(editGameInterface);$('projectSettings').onclick=()=>{if(!project.current||busy)return;scenePanel='project';clearAssetSelection();assetSelection=null;selected=null;syncSelection();renderInspector();renderTree();controls();};
$('sceneSettings').onclick=()=>{scenePanel=true;clearAssetSelection();assetSelection=null;selected=null;syncSelection();renderInspector();renderTree();};$('filter').oninput=renderTree;$('searchFields').onchange=renderTree;
for(const b of document.querySelectorAll('[data-tree-tab]'))b.onclick=()=>{for(const tab of document.querySelectorAll('[data-tree-tab]'))tab.setAttribute('aria-pressed',String(tab===b));$('hierarchy').hidden=b.dataset.treeTab!=='hierarchy';$('scenes').hidden=b.dataset.treeTab!=='scenes';};
$('refreshAssets').onclick=()=>run(refreshAssets);$('assetSearch').oninput=renderAssets;$('assetView').onclick=()=>{$('assets').classList.toggle('asset-detail',$('assets').classList.toggle('asset-grid')===false);renderAssets();};
$('importAssets').onclick=()=>$('assetFiles').click();$('assetFiles').onchange=e=>{const files=[...e.target.files];e.target.value='';void run(async()=>{for(const file of files)await project.call('assetImport',{folder,name:file.name,file});await refreshAssets();status('Assets importados');});};
$('newAsset').onclick=()=>run(async()=>{const kind=prompt('Tipo: folder, material, script, shader, json, text','folder');if(!kind)return;const name=prompt('Nombre');if(!name)return;await project.createAsset(folder,kind,name);await refreshAssets();});
$('workspaceScripts').onclick=()=>run(showScripts);$('workspaceViewport').onclick=()=>run(showViewport);$('workspaceSettings').onclick=()=>showPreferences();$('showScripts').onclick=()=>run(showScripts);$('showViewport').onclick=()=>run(showViewport);for(const b of document.querySelectorAll('[data-script-command]'))b.onclick=()=>scriptEditor.command(b.dataset.scriptCommand);
for(const key of ['grid','icons'])$(key).onclick=()=>{if(!gizmos)return;setPreferences({[key]:!gizmos[key]});};
$('resetView').onclick=()=>run(async()=>{const running=game.running;if(running)await game.pause();try{await game.editActant(viewportId,structuredClone(viewportDefaults));view=structuredClone(viewportDefaults);}finally{if(running)await game.play();}});
$('expandView').onclick=()=>{$('expandView').setAttribute('aria-pressed',String($('viewport').classList.toggle('expanded')));};$('toggleStats').onclick=()=>setPreferences({stats:!prefs.stats});$('theme').onclick=()=>showPreferences();$('help').onclick=()=>$('helpDialog').showModal();
// Coalesce input: at most one outstanding Worker edit and one latest patch.
// No scene reload, history entry or disk write for each pointer movement.
let dragJob=null;
const coords=e=>{const r=canvas.getBoundingClientRect();return [(e.clientX-r.left)*gizmos.w/r.width,(e.clientY-r.top)*gizmos.h/r.height];};
const gesturePatch=target=>Object.fromEntries(transformKeys.map(k=>[k,[...target.transform[k]]]));
const gestureEntries=job=>job.targets.map((target,i)=>({guid:job.ids[i],patch:gesturePatch(target)}));
function drainDrag(job){
    if(job.work)return job.work;
    job.work=(async()=>{try{await job.paused;while(job.pending){const patch=job.pending;job.pending=null;job.accepted=(await game.editActants(patch)).actants;}}catch(e){job.error=e;job.pending=null;}})().finally(()=>{job.work=null;if(job.pending&&!job.error)drainDrag(job);});
    return job.work;
}
async function finishDrag(cancel=false){
    const job=dragJob;if(!job||job.finishing)return;job.finishing=true;
    if(cancel){gizmos.cancel();job.pending=job.initial;}else{gizmos.end();job.pending=gestureEntries(job);}
    try{await drainDrag(job);while(job.work)await job.work;if(job.error)throw job.error;
        if(!cancel&&job.accepted){for(const actor of job.accepted)for(const key of transformKeys)authored.entities[actor.guid][key]=actor.transform[key];remember(job.previous);dirty=true;}
    }catch(e){error(e);try{await game.editActants(job.initial);}catch(recovery){error(recovery);}}
    finally{dragJob=null;try{if(dirty&&!cancel)await persist();}catch(e){error(e);}try{if(job.running&&!document.hidden)await game.play();}catch(e){error(e);}busy=false;controls();renderInspector();syncSelection();}
}
for(const button of document.querySelectorAll('[data-mode]'))button.onclick=()=>{if(!gizmos||busy)return;gizmos.setMode(button.dataset.mode);for(const b of document.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b===button));};
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('pointerdown',e=>{canvas.focus();if(e.button===2&&game&&!busy){void game.engine.input.requestPointerLock().catch(error);return;}if(e.button!==0||!gizmos||busy)return;
    const p=coords(e),target=gizmos.editTarget;
    if(target&&gizmos.begin(...p)){e.preventDefault();busy=true;controls();canvas.setPointerCapture(e.pointerId);const running=game.running,ids=selectedRoots(),targets=gizmos.editGroup??[target];dragJob={ids,targets,previous:snapshotJSON(authored),running,paused:running?game.pause():Promise.resolve(),pending:null,work:null};dragJob.initial=gestureEntries(dragJob);drainDrag(dragJob);return;}
    const picked=gizmos.pick(...p);if(picked&&authored.entities[picked.guid])select(picked.guid,e.ctrlKey||e.metaKey||e.shiftKey);
});
canvas.addEventListener('pointermove',e=>{if(!gizmos)return;if(dragJob&&!dragJob.finishing&&!dragJob.error){if(gizmos.move(...coords(e),e.shiftKey||prefs.snap)){dragJob.pending=gestureEntries(dragJob);drainDrag(dragJob);}}else if(!busy)gizmos.move(...coords(e));});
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
window.addEventListener('beforeunload',e=>{if(dirty||project.pendingWrites||project.unsaved||scriptEditor.dirty){e.preventDefault();e.returnValue='';}});
for(const e of document.querySelectorAll('header button,header summary, .panel-head button,.panel-head h2, footer button')){const text=[...e.childNodes].find(n=>n.nodeType===3&&n.textContent.trim());if(text)e.dataset.i18n=text.textContent.trim();}
applyPreferences();controls();void run(async()=>{const last=readProject(localStorage);if(last){try{await adopt(await project.open(last.path,last.scene));return;}catch(e){error(e);}}await projectDialog('open');});
