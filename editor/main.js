import {environmentCubeDocument,isEnvironmentFaceAsset} from '../src/assets/environment-document.js';
import {adaptiveTargetFPS} from '../src/renderer/adaptive-quality.js';
import {runtimeSettingsSchema} from '../src/assets/project-settings.js';
import {qualityProfiles} from '../src/gpu/resource-policy.js';
import {sceneSettings,applySceneSettings} from '../src/core/scene-settings.js';
import {renderSceneSettings,renderProjectRuntimeSettings} from './scenes.js';
import {scriptBindings} from '../src/core/scripts.js';
import { hudImage } from '../src/assets/project-resources.js';
import { gameHUD, mountGameHUD, hudTypes, hudAnchors, hudActions } from '../src/core/game-ui.js';
import { touchLayout } from '../src/core/input.js';
import { ProjectResources, createBuiltinAssets, referencedAssets, assetBytes, readModelDescriptor } from './project-resources.js';
import { renderMaterialFields } from './material.js';
import { materialDocument, textureMime, isMaterialAsset, sameMaterialMaps } from '../src/assets/material-document.js';
import { ProjectSession, openProjectKTXWriter, absoluteProjectInput, readProject, writeProject, clearProject, ASSET_LIMIT, JSON_LIMIT, SCENE_LIMIT, assetIdValid } from './projects.js';
import { setLanguage, t } from './i18n.js';
import { sceneModelRoot, sceneNodeDocument, captureSceneComponent, instantiateScene, xactoraengine, Gizmos } from '../src/engine.js';
import { AssetBrowser, renderAssetInspector, renderAssetProperties, formatBytes, isPreview3D, thumbnailCanvas } from './assets.js';
import { ContextMenu } from './context-menu.js';
import { renderHierarchy, selectHierarchy, hierarchyRange, isHierarchyBranch, setHierarchyCollapsed, branchMarked } from './hierarchy.js';
import { VirtualRows } from './virtual-rows.js';
import { SceneSession } from './session.js';
import { isPrefabAsset, prefabDocument, snapshotJSON } from './scenes.js';
import { renderInspector, patchCommonComponent, componentDefaults, pasteCommonComponent, setScriptBindings } from './inspector.js';
import { labelControl, selectControl } from './fields.js';
import { memoryTrace } from './memory-trace.js';
import { auditAudio } from './audits/audio-smoke.js';
import { previewAsset3D, previewCanvas, PREVIEW_SIZE, PreviewQueue } from './preview.js';
import {defaults, normalizePreferences, readPreferences, writePreferences,runtimeChoices} from './preferences.js';
import { viewAngles, flyAxes, flyDelta, panelWidth, bindFloatingDrag } from './navigation.js';
const $=id=>document.getElementById(id), canvas=$('sceneCanvas');
// The editor owns context menus, including while WebGPU is unavailable.
document.addEventListener('contextmenu',ev=>ev.preventDefault());
const HISTORY_LIMIT=24, HISTORY_CHARS=8*1024*1024;
const status=(text,error=false)=>{const el=$('status'),message=t(text);el.textContent=el.title=message;el.className=error?'error':'';const dialog=document.querySelector('dialog[open] .dialog-error');if(dialog)dialog.textContent=error?message:'';};
let engine,session,gizmos,selected,viewCamera,starter,assetBrowser,busy=false,layer='viewport';
const project=new ProjectSession(undefined,saving=>{$('savingIndicator').hidden=!saving;}),previewQueue=new PreviewQueue(()=>!game&&!busy&&!actionDepth&&!fly&&dragPointer===null&&layer==='viewport'&&!document.hidden&&!document.querySelector('dialog:modal')&&!!project.current&&!engine.disposed&&!engine.deviceLoss);
let actionDepth=0,game=null,actantMenu,actantClipboard=null,componentClipboard=null;
const previewDone=new Map(),warmAssets=new Map();
let previewSources=[];
const storage=(()=>{try{return window.localStorage;}catch{return null;}})();
let retryPreview=null, interactivePreviewKey=null;
let inspectorContext='scene',selectedScene=null, projectBase='', projectMode='create', projectResources=null, builtinAssets;
const activeAsset=()=>inspectorContext==='asset'?assetBrowser?.selection??null:null;
const externalSelection=()=>inspectorContext!=='scene';
function inspectScene(){inspectorContext='scene';selectedScene=null;}
const reportError=error=>{status(error.message??String(error),true);console.error(error);};
let preferences={...defaults};
let yaw=0,pitch=0,speed=defaults.speed,fly=null,dragPointer=null,dragState=null;
let viewportTimer=null,lastViewport=null;
let revealSelection=false,scriptNames=new Map(),scriptSearchSerial=0;
const collapsed=new Set(),transformInputs=[],undo=[],redo=[];
let selection=new Set(),selectionAnchor=null;
const hiddenBranches=new Set(),lockedBranches=new Set();
const visibleInView=e=>!branchMarked(e,hiddenBranches),selectableInView=e=>!branchMarked(e,lockedBranches);
// Protect both a marked branch and ancestors whose mutation would affect it.
function editBlocked(nodes,descendants=true){
    if(!lockedBranches.size)return false;
    const targets=nodes instanceof Set?nodes:new Set(nodes);
    for(const node of targets)if(!selectableInView(node))return true;
    if(descendants)for(const id of lockedBranches)for(let p=engine.world.guids.get(id)?.parent;p;p=p.parent)if(targets.has(p))return true;
    return false;
}
function requireEditable(nodes,descendants=true){if(editBlocked(nodes,descendants))throw Error(t('Edición bloqueada en la selección'));}
const selectedRoots=()=>[...selection].filter(e=>{for(let p=e.parent;p;p=p.parent)if(selection.has(p))return false;return true;});
const selectedGuids=()=>selection.size>1?new Set([...selection].map(e=>e.guid)):null;
function syncGizmoSelection(){
    if(editBlocked(selection)){gizmos.setSelection(null);return;}
    if(!hiddenBranches.size&&!lockedBranches.size){gizmos.setSelection(selected,selection.size>1?selectedRoots():null);return;}
    const roots=selectedRoots().filter(e=>visibleInView(e)&&selectableInView(e));
    const primary=visibleInView(selected)&&selectableInView(selected)?selected:roots.at(-1);
    gizmos.setSelection(primary??null,selection.size>1&&roots.length?roots:null);
}
function applyViewFilters(enabled=true,visibilityChanged=false){
    const r=engine.renderer,filter=enabled&&hiddenBranches.size?visibleInView:null;
    if(visibilityChanged||(r.renderFilter??null)!==filter)r.setRenderFilter(filter);
    gizmos.pickFilter=enabled&&lockedBranches.size?selectableInView:null;
}
function toggleBranchMarks(marks){
    cancelPointer();editorView();
    const roots=selectedRoots(),clear=roots.every(e=>marks.has(e.guid));
    for(const e of roots)if(clear)marks.delete(e.guid);else marks.add(e.guid);
    applyViewFilters(true,marks===hiddenBranches);syncGizmoSelection();refreshTree();refreshInspector();
}
const action=(fn,gameControl=false)=>async(...args)=>{
    if((game&&!gameControl)||(gameControl&&actionDepth)||busy||!session||!project.current||engine.disposed||engine.deviceLoss)return;
    actionDepth++;
    try{
        const draining=previewQueue.cancel();if(draining){busy=true;try{await draining.catch(()=>{});}finally{busy=false;}}
        return await fn(...args);
    }catch(error){reportError(error);}finally{actionDepth--;resumePreviews();}
};
function component(type,data){return {type,data:{enabled:true,...data}};}
function add(kind,parent=externalSelection()||selected===session.cursor?session.root:selected){
    const types={group:['Group',[]],box:['Cube',[component('render',{mesh:'box',material:'matte',color:[.85,.38,.16,1],castShadows:true,receiveShadows:true})]],sphere:['Sphere',[component('render',{mesh:'sphere',material:'matte',color:[.2,.55,.9,1],castShadows:true,receiveShadows:true})]],camera:['Camera',[component('camera',{near:.1,far:100,fov:60})]]};
    if(!types[kind]){
        if(!['point','directional','spot'].includes(kind))throw Error('Tipo de actante desconocido');
        const data={type:kind,color:[1,1,1],intensity:kind==='directional'?3:12,castShadows:kind==='directional'};
        if(['point','spot'].includes(kind))data.range=10;if(kind==='spot'){data.innerAngle=20;data.outerAngle=35;}
        types[kind]=[`${kind} light`,[component('light',data)]];
    }
    return session.add(parent,...types[kind]);
}
function defaultScene(){
    const root=session.root;
    const floor=add('box',root);floor.name='Floor';floor.transform.setPosition(0,-.5,3).setScale(8,1,8);floor.updateComponent('render',{color:[.35,.42,.5,1]});floor.addComponent('collider',{type:'box'});
    add('box',root).transform.setPosition(-1,.5,3);add('sphere',root).transform.setPosition(1,.5,3);
    const sun=add('directional',root);sun.name='Sun';sun.transform.setPosition(-2,3,2).setRotation(1.1,-.75,0);sun.updateComponent('light',{color:[1,.95,.85],shadowDistance:25,shadowCascades:1});
    session.settings=sceneSettings({environment:{lighting:{color:[.55,.65,1],intensity:.3}}});applySceneSettings(engine,session.settings,session.assets);
    add('camera',root).transform.setPosition(0,1.7,-2);
}
function editorView(){engine.camera=viewCamera;gizmos.enabled=true;$('preview').setAttribute('aria-pressed','false');}
function viewPose(position,target){const {pitch,yaw}=viewAngles(position,target);return {position,rotation:[Math.fround(pitch),Math.fround(yaw),0]};}
function defaultViewportPose(){return viewPose([-6,5,-5],[0,.5,3]);}
function applyViewportPose(pose){[pitch,yaw]=pose.rotation;viewCamera.transform.setPosition(...pose.position).setRotation(...pose.rotation);editorView();}
function setView(position,target){applyViewportPose(viewPose(position,target));}
function viewportPose(){const transform=viewCamera.transform;return {position:Array.from(transform.position),rotation:Array.from(transform.rotation)};}
function clearViewportTimer(){if(viewportTimer!==null)clearTimeout(viewportTimer);viewportTimer=null;}
function queueSceneSave(document,options={}){
    clearViewportTimer();const pose=viewportPose(),key=JSON.stringify(pose),current=project.current;
    const pending={key};lastViewport=pending;
    return project.save(document,{...options,editorViewport:pose}).catch(error=>{
        if(project.current===current&&lastViewport===pending)lastViewport=null;
        throw error;
    });
}
function flushViewport(){
    clearViewportTimer();if(game||!project.current||JSON.stringify(viewportPose())===lastViewport?.key)return;
    queueSceneSave(undefined).catch(reportError);
}
function scheduleViewport(){
    if(game||!project.current)return;
    clearViewportTimer();viewportTimer=setTimeout(flushViewport,250);
}
function resetView(save=true){applyViewportPose(defaultViewportPose());if(save)scheduleViewport();}
function loadViewport(pose){
    clearViewportTimer();
    applyViewportPose(pose??defaultViewportPose());
    lastViewport={key:JSON.stringify(viewportPose())};
}
function frameSelection(){
    if(!selected)return;
    const {low,high}=gizmos.selectionBounds(selectedRoots()),p=low.map((v,i)=>(v+high[i])/2),radius=Math.hypot(...high.map((v,i)=>v-p[i]));
    const f=flyAxes(yaw,pitch).forward,d=Math.max(2,Math.min(1000,radius*3.5*Math.max(1,canvas.clientHeight/Math.max(1,canvas.clientWidth))));setView(p.map((v,i)=>v-f[i]*d),p);scheduleViewport();
}
function capture(document=session.document()){
    const json=snapshotJSON(document);
    return {json,guid:selected===session.cursor?null:(selected??session.root).guid,assetIds:referencedAssets(document),...(selection.size>1?{guids:[...selectedGuids()]}:{})};
}
function boundedPush(stack,state){
    stack.push(state);let chars=stack.reduce((n,s)=>n+s.json.length,0),evicted=false;
    while(stack.length>HISTORY_LIMIT||chars>HISTORY_CHARS){chars-=stack.shift().json.length;evicted=true;}
    return evicted;
}
function historyButtons(){$('undo').disabled=!undo.length;$('redo').disabled=!redo.length;}
function pruneHistoryResources(document){
    pruneSceneResources(document,[...undo,...redo].map(state=>state.assetIds));
}
function refreshScriptLinks(){return assetBrowser?.refreshScriptLinks(ids=>project.call('scriptLinks',{ids}));}
function autoSave(json,before,after){
    if(game)throw Error('Cannot save gameplay state');
    const scripts=assetBrowser?.items.filter(item=>/\.js$/i.test(item.id))??[];
    const ids=scripts.length?(after instanceof Set?after:referencedAssets(after)):null;
    const changed=scripts.some(item=>before.has(item.assetId)!==ids.has(item.assetId));
    queueSceneSave(json,{serialized:true}).then(()=>changed&&refreshScriptLinks()).catch(reportError);
}
function record(before){
    const document=session.document();
    const json=snapshotJSON(document);
    if(json!==before.json){
        const evicted=boundedPush(undo,before),branched=redo.length>0;redo.length=0;
        if(evicted||branched)pruneHistoryResources(document);
        autoSave(json,before.assetIds,document);
    }
}
function restore(state){const document=JSON.parse(state.json),root=session.replace(document);applySceneSettings(engine,session.settings,session.assets);editorView();gizmos.setSelection(null);gizmos.root=root;gizmos.cursor=session.cursor;select(state.guids?state.guids.map(id=>engine.world.guids.get(id)):state.guid===null?session.cursor:engine.world.guids.get(state.guid),false);return document;}
function historyMove(from,to){
    if(!from.length)return;
    const current=capture(),next=from.at(-1),document=restore(next);from.pop();
    if(boundedPush(to,current))pruneHistoryResources(document);
    autoSave(next.json,current.assetIds,next.assetIds);refresh();
}
function edit(fn,transformOnly=false,targets=selection,descendants=true){
    requireEditable(targets,descendants);
    const before=capture();
    try{fn();record(before);if(transformOnly){refreshTransform(true);historyButtons();}else refresh();}
    catch(error){try{if(snapshotJSON(session.document())!==before.json)restore(before);}catch{restore(before);}refresh();throw error;}
}
function select(e,updateUI=true){
    inspectScene();
    const next=new Set((Array.isArray(e)?e:[e]).filter(node=>session.contains(node)).map(node=>sceneModelRoot(node)??node));
    if(next.size>1){next.delete(session.root);next.delete(session.cursor);}
    if(!next.size)next.add(session.root);
    const primary=[...next].at(-1);
    if((selected!==primary||next.size>1)&&engine.camera!==viewCamera)editorView();
    selection=next;selected=selectionAnchor=primary;syncGizmoSelection();revealSelection=true;if(selected===session.cursor)setMode('translate');
    let expanded=false;for(const node of selection)for(let p=node.parent;p;p=p.parent)if(collapsed.delete(p.guid))expanded=true;
    if(updateUI){if(expanded||!selectHierarchy($('tree'),selected,true,selectedGuids()))refreshTree();else revealSelection=false;refreshSceneSelection();refreshInspector();historyButtons();}
}
function selectGesture(e,ev,range=false){
    e=sceneModelRoot(e)??e;
    if(e===session.root||e===session.cursor||selected===session.root||selected===session.cursor)return select(e);
    if(range&&ev.shiftKey){const anchor=selectionAnchor,nodes=hierarchyRange($('tree'),anchor,e);select([...nodes.filter(node=>node!==e),e]);selectionAnchor=anchor;return;}
    if(ev.ctrlKey||ev.metaKey||ev.shiftKey){const nodes=new Set(selection);if(nodes.has(e)){if(nodes.size>1)nodes.delete(e);}else nodes.add(e);return select([...nodes]);}
    select(e);
}
function groupSelection(){
    const roots=selectedRoots(),parent=roots[0]?.parent;
    if(roots.length<2||!roots.every(e=>e.parent===parent))throw Error(t('Seleccioná actantes hermanos'));
    const ordered=[...parent.children].filter(e=>selection.has(e));
    const group=session.add(parent,'Group',[],{position:[0,0,0]});session.reparent(group,parent,ordered[0]);
    for(const node of ordered)session.reparent(node,group);
    select(group,false);
}
function refreshTree(){
    // Do not retain IDs of deleted actants. Undo restores authored data, not UI flags.
    for(const marks of [hiddenBranches,lockedBranches])for(const id of marks)if(!engine.world.guids.has(id))marks.delete(id);
    if(!hiddenBranches.size&&engine.renderer.renderFilter||!lockedBranches.size&&gizmos.pickFilter)applyViewFilters();
    $('actantCount').textContent=renderHierarchy($('tree'),session.root,{
        filter:$('filter').value,search:{fields:searchFields(),smart:$('smartSearch').checked,scriptNames},collapsed,reveal:revealSelection,cursor:session.cursor,selected,selection:selectedGuids(),
        hidden:hiddenBranches,locked:lockedBranches,
        context:action((e,ev)=>{if(!selection.has(e))select(e);else if(externalSelection()){inspectScene();refreshSceneSelection();refreshInspector();}openPrimitiveMenu(ev);}),
        select:action((e,ev)=>selectGesture(e,ev,true)),frame:action(e=>{select(e);frameSelection();}),
        dragRoots:selectedRoots,move:action((children,parent,before)=>{const nodes=Array.isArray(children)?children:[children];requireEditable([parent],false);edit(()=>{const keep=nodes.length>1||selection.has(nodes[0])&&selection.size>1;for(const child of nodes)session.reparent(child,parent,before);select(keep?[...selection]:nodes,false);status('Jerarquía actualizada · TRS local conservado');},false,nodes);})
    });
    revealSelection=false;
}
function refreshSceneSelection(){
    const current=project.current;if(!current)return;
    const root=$('sceneList').querySelector('[data-project-node]');root?.setAttribute('aria-pressed',String(selectedScene?.project===true));
    for(const row of $('sceneList').querySelectorAll('[data-scene-node]'))row.setAttribute('aria-pressed',String(selectedScene?.id===row.dataset.sceneNode||!selectedScene&&row.dataset.sceneNode===current.scene));
}
function refreshScenes(){
    const list=$('sceneList');list.replaceChildren();
    const current=project.current;if(!current)return;
    const root=document.createElement('button');root.type='button';root.dataset.icon='open-project';root.dataset.projectNode='';root.textContent=current.name;root.title=current.info?.file??current.path;
    root.onclick=action(async()=>{await project.writes;current.info=await project.call('projectInfo');inspectorContext='project';selectedScene={project:true};refreshSceneSelection();refreshInspector();});
    list.append(root);
    const children=document.createElement('div');children.className='project-scenes';children.setAttribute('role','group');children.setAttribute('aria-label',t('Escenas'));
    const entries=current.scenes.map(e=>({...e,id:e.name,active:e.name===current.scene}));
    for(const entry of entries){
        const b=document.createElement('button');b.type='button';b.dataset.icon='scene';b.dataset.sceneNode=entry.name;b.textContent=entry.name;const count=document.createElement('span');count.className='count';count.textContent=entry.active?$('actantCount').textContent:entry.count??'—';b.append(count);
        b.onclick=()=>{
            if(game||busy||project.current!==current||engine.disposed||engine.deviceLoss)return;
            // Selection is metadata-only. Don't lock out the following dblclick while a preview drains.
            inspectorContext='project';selectedScene=entry;refreshSceneSelection();
            const draining=previewQueue.cancel();if(draining)draining.then(resumePreviews,resumePreviews);else resumePreviews();
            refreshInspector();
        };
        b.ondblclick=action(()=>openSceneEntry(entry));children.append(b);
    }
    list.append(children);refreshSceneSelection();$('sceneNote').textContent=t('Escenas guardadas en el proyecto.');
}
function renderProjectInspector(form,current){
    form.replaceChildren();const info=current.info;
    const heading=document.createElement('h3');heading.textContent=current.name;form.append(heading);
    const list=document.createElement('dl');list.className='asset-properties';
    for(const [label,value] of Object.entries({'Tipo':'Proyecto','Archivo del proyecto':info.file,'Carpeta del proyecto':current.path,'Versión de formato':info.version,'Coordenadas':info.coordinates,'Escenas':current.scenes.length,'Assets':info.assetCount})){
        const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=t(label);dd.textContent=label==='Tipo'?t(value):value;list.append(dt,dd);
    }
    form.append(list);
    const start=selectControl(form.ownerDocument,current.scenes.map(({name})=>[name,name]),info.startScene);start.dataset.projectSetting='startScene';labelControl(form,t('Escena inicial'),start);
    const desc=document.createElement('textarea');desc.dataset.projectSetting='description';desc.rows=4;desc.maxLength=4096;desc.value=info.description;labelControl(form,t('Descripción'),desc);
    renderProjectRuntimeSettings(form,info.gameSettings??{},action(async(key,value)=>{if(project.current!==current)return;try{await project.saveSettings({gameSettings:{[key]:value}});}finally{if(project.current===current&&selectedScene?.project)refreshInspector();}}));
    // Commit only the edited field, synchronously enqueue before any scene/project switch.
    // A response must not rebuild the inspector or overwrite a newer local edit.
    for(const control of [start,desc]){
        let revision=0;
        control.onchange=()=>{
            if(game||project.current!==current)return;
            const key=control.dataset.projectSetting,value=control.value,serial=++revision;
            project.saveSettings({[key]:value}).then(()=>{
                if(project.current===current&&!project.pendingWrites)status('Propiedades del proyecto guardadas');
            }).catch(error=>{
                if(project.current===current&&control.isConnected&&revision===serial&&control.value===value)control.value=current.info[key];
                reportError(error);
            });
        };
    }
}
async function openSceneEntry(entry){
    if(entry.active)return;
    await withProject(async()=>{await queueSceneSave(session.document());if(!await adoptProject(await project.openScene(entry.name)))reportError(Error(t('No se pudo guardar la sesión en LocalStorage.')));});
}
async function adoptProject(result){
    const previous=projectResources,oldProject=project.current;
    const resources=oldProject?.path===result.path?previous:new ProjectResources(engine,builtinAssets,(id,maxBytes=ASSET_LIMIT,signal,{streamHDR=false}={})=>project.request('assetRead',{project:result.path,id,maxBytes:Math.min(maxBytes,ASSET_LIMIT,engine.renderer.resourcePolicy.streamingSourceBudget()),...(streamHDR?{streamHDR:true}:{})},signal),(id,signal)=>project.request('modelLinks',{project:result.path,id},signal),{textureCache:(id,slot)=>({
        readRange:async(key,signal,{maxBytes,verification,scratch,...range})=>{const data=await project.request('textureCacheRead',{project:result.path,id,slot,key,maxBytes,range,scratch},signal);if(range.offset===0&&range.version===undefined)console.info('Editor texture cache JSON '+JSON.stringify({id,slot,key,status:data.bytes?(verification?'verified':'hit'):'miss',bytes:data.totalBytes??0,range:true}));return data.bytes?data:null;},
        write:async(key,bytes,signal)=>{const resultData=await project.request('textureCacheWrite',{project:result.path,id,slot,key,file:new Blob([bytes])},signal);console.info('Editor texture cache JSON '+JSON.stringify({id,slot,key,status:'written',bytes:bytes.byteLength}));return resultData;},
        ...(typeof navigator.storage?.getDirectory==='function'?{positionalWrites:true,openWriter:(key,signal,size)=>openProjectKTXWriter(signal,size,async file=>{const resultData=await project.request('textureCacheWrite',{project:result.path,id,slot,key,file},signal);console.info('Editor texture cache JSON '+JSON.stringify({id,slot,key,status:'written',bytes:file.size,incremental:true}));return resultData;})}:{}),
        ...(slot==='image'?{preparePages:(maxDecodedBytes,signal)=>project.request('texturePagePrepare',{project:result.path,id,maxDecodedBytes},signal)}:{})
    })});
    const document=result.document,retained=new Set(resources.loaded.keys());
    let committed=false;const trace=memoryTrace(engine,'project-load');
    try{
        const refreshedMaterials=await resources.prepare(document,session);
        switchScene(()=>{const root=session.replace(document,resources.assets);committed=true;project.adopt(result);scriptSearchSerial++;scriptNames=new Map((document.assets??[]).map(({id,path})=>[id,path]));projectResources=resources;return root;});
        loadViewport(document.editorViewport);
        if(refreshedMaterials)assetBrowser.invalidate3D();
    }catch(error){
        if(!committed){if(resources!==previous)resources.dispose();else resources.releaseExcept(retained);}
        throw error;
    }finally{trace.mark(committed?'project-prepared':'project-failed');console.info('Editor texture memory timeline JSON '+JSON.stringify(trace.finish()));}
    if(oldProject?.path!==result.path){scriptEditor?.reset();if(layer==='scripteditor')await showScriptEditor();}
    if(previous!==resources){actantClipboard=componentClipboard=null;engine.scripts.clearRegistrations();warmAssets.clear();previewDone.clear();if(previous)previous.dispose();}
    pruneSceneResources(document);
    refreshScriptSearch();
    if(document.version!==2||Object.keys(document.entities).some(id=>!session.contains(engine.world.guids.get(id))))await queueSceneSave(session.document());
    $('projectLabel').textContent=result.name; $('projectLabel').title=result.path; $('newAsset').disabled=false;
    return writeProject(storage,project.current);
}
function pruneSceneResources(document,history=null){
    const begin=performance.now(),r=engine.renderer,beforeBytes=r.resources.bytes;
    const counts=projectResources.releaseUnused(document,history??[]);
    if(!history||counts.released)console.info((history?'Editor history resources JSON ':'Editor scene resources JSON ')+JSON.stringify({...counts,beforeBytes,afterBytes:r.resources.bytes,totalMs:performance.now()-begin}));
}
async function withProject(fn){busy=true;try{await previewQueue.cancel()?.catch(()=>{});return await fn();}finally{busy=false;resumePreviews();}}
function showProjectDialog(mode){
    projectMode=mode;const create=mode==='create',form=$('projectForm'),dialog=$('projectDialog');
    $('baseLabel').hidden=$('nameLabel').hidden=!create;$('pathLabel').hidden=create;
    for(const key of ['base','name','path']){const input=form.elements.namedItem(key);input.disabled=key==='path'?create:!create;input.required=!input.disabled;}
    if(!dialog.open){form.elements.base.value=projectBase;form.elements.path.value=project.current?.path??readProject(storage)?.path??'';}
    form.elements.path.placeholder=projectBase?projectBase+(projectBase.startsWith('/')?'/':'\\')+'Mi proyecto':'';
    $('projectRequired').hidden=!!project.current;$('projectCancel').hidden=!project.current;
    $('projectCreateMode').setAttribute('aria-pressed',String(create));$('projectOpenMode').setAttribute('aria-pressed',String(!create));
    dialog.querySelector('.dialog-error').textContent='';$('projectTitle').textContent=$('projectConfirm').textContent=t(create?'Crear proyecto':'Abrir proyecto');if(!dialog.open)dialog.showModal();
}
function unlockProject(){
    for(const element of document.querySelectorAll('body > header, body > main, body > footer'))element.inert=false;
    if(layer==='viewport')engine.startPreview();
}
async function initializeProjects(){
    const saved=readProject(storage);let failure;
    try{projectBase=await project.defaultBase();}catch(error){failure=error;}
    if(saved){try{const result=await project.open(saved.path,saved.scene);const persisted=await adoptProject(result);sceneTextPending=null;await assetBrowser.setDisk(folder=>project.assets(folder),reportError);unlockProject();status(persisted?'Proyecto listo':'No se pudo guardar la sesión en LocalStorage.',!persisted);return;}catch(error){failure=error;clearProject(storage);}}
    else clearProject(storage);
    showProjectDialog(saved?'open':'create');if(saved)$('projectForm').elements.path.value=saved.path;if(failure)reportError(failure);
}
function freshDocument(name,withStarter=false){
    // Every new scene/project is created by the engine, never by copying GUIDs.
    const temp=new SceneSession(engine,builtinAssets);
    try{if(withStarter)temp.replace(JSON.parse(starter));temp.root.name=name;return {...temp.document(),editorCursor:[0,0,0],editorViewport:defaultViewportPose()};}finally{temp.root.destroy();}
}
async function createProjectScene(){
    const name=prompt(t('Nombre')+' (.json)');if(!name)return;
    await withProject(async()=>{await queueSceneSave(session.document());const doc=freshDocument(name.replace(/\.json$/i,''));if(!await adoptProject(await project.createScene(/\.json$/i.test(name)?name:name+'.json',doc)))reportError(Error(t('No se pudo guardar la sesión en LocalStorage.')));});
}
function copyActant(){
    if(externalSelection()||selection.size>1||selected===session.root||selected===session.cursor)return;
    const document=session.snapshot(selected);snapshotJSON(document);
    actantClipboard={path:project.current.path,document};
}
async function pasteActant(){
    if(externalSelection()||selection.size>1||selected===session.cursor||sceneModelRoot(selected)||actantClipboard?.path!==project.current.path)return;
    const parent=selected,document=structuredClone(actantClipboard.document);requireEditable([parent],false);
    await withProject(async()=>{
        try{await projectResources.prepare(document);edit(()=>select(session.paste(document,parent),false),false,[parent],false);}
        catch(error){pruneHistoryResources(session.document());throw error;}
    });
}
function copyComponent(actant,type){
    session.require(actant);
    componentClipboard={path:project.current.path,type,data:captureSceneComponent(type,actant.getComponent(type),session.assets)};
    refreshInspector();status('Componente copiado');
}
function validateCameraTarget(actant,id){
    const target=engine.world.guids.get(id);if(!session.contains(target)||target===session.cursor||sceneModelRoot(target)&&sceneModelRoot(target)!==target)throw Error('Target unavailable');
    for(let p=target;p;p=p.parent)if(p===actant)throw Error('Camera cannot follow itself or its descendants');
}
async function pasteComponent(entities,expectedType=componentClipboard?.type){
    if(componentClipboard?.path!==project.current.path||componentClipboard?.type!==expectedType)return;
    const {type,data}=structuredClone(componentClipboard),resources=projectResources;
    await withProject(async()=>{
        requireEditable(entities);for(const actant of entities)session.require(actant);
        if(type==='cameraController'&&data.target)for(const actant of entities)validateCameraTarget(actant,data.target);
        const references=type==='script'?scriptBindings(data).map(b=>b.asset):type==='audioSource'&&data.clip?[data.clip]:[];
        if(references.length){const ids=new Set((await project.call(type==='script'?'scriptAssets':'audioAssets')).map(item=>item.id));if(references.some(id=>!ids.has(id)))throw Error('Asset target unavailable');}
        const retained=new Set(resources.loaded.keys());let committed=false;
        try{
            if(type==='render'&&(!resources.assets.has(data.mesh)||!resources.assets.has(data.material))){
                // Reuse the existing dependency preparation (including GLB material aliases).
                await resources.prepare(sceneNodeDocument(engine.world,[{parent:-1,name:'Component',enabled:true,transform:{position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]},components:[{type,data}]}]));
            }
            edit(()=>{
                if(type==='camera'||type==='cameraController')editorView();
                pasteCommonComponent(entities,type,data,{assets:session.assets,renderer:engine.renderer});
                if(type==='audioSource')for(const actant of entities)engine.audio.stop(actant);
            },false,entities);committed=true;
        }finally{if(!committed)resources.releaseExcept(retained);}
    });
}
const searchFields=()=>[...$('hierarchySearchOptions').querySelectorAll('[data-search-field]:checked')].map(input=>input.dataset.searchField);
function closeSearchOptions(){const panel=$('hierarchySearchOptions');if(panel.hidden)return;panel.hidden=true;$('hierarchyFilter').setAttribute('aria-expanded','false');}
async function refreshScriptSearch(){
    if(!project.current||!searchFields().includes('script'))return;
    const current=project.current,serial=++scriptSearchSerial;
    try{const catalog=await project.call('scriptAssets');if(project.current===current&&serial===scriptSearchSerial){scriptNames=new Map(catalog.map(({id,path})=>[id,path]));if(!game)refreshTree();}}
    catch(error){if(project.current===current&&serial===scriptSearchSerial)reportError(error);}
}
function bindHierarchySearch(){
    const panel=$('hierarchySearchOptions'),button=$('hierarchyFilter'),all=$('searchSelectAll');
    const fields=[...panel.querySelectorAll('[data-search-field]')];
    const changed=()=>{all.dataset.i18n=fields.every(input=>input.checked)?'Deseleccionar todo':'Seleccionar todo';all.textContent=t(all.dataset.i18n);refreshTree();};
    button.onclick=()=>{if(!panel.hidden){closeSearchOptions();return;}actantMenu.close();panel.hidden=false;button.setAttribute('aria-expanded','true');refreshScriptSearch();};
    panel.onchange=ev=>{changed();if(ev.target.dataset.searchField==='script'&&ev.target.checked)refreshScriptSearch();};
    all.onclick=()=>{const check=!fields.every(input=>input.checked);for(const input of fields)input.checked=check;changed();if(check)refreshScriptSearch();};
    document.addEventListener('pointerdown',ev=>{if(!panel.contains(ev.target)&&!button.contains(ev.target)&&ev.target!==$('filter'))closeSearchOptions();});
    document.addEventListener('keydown',ev=>{if(ev.key==='Escape'&&!panel.hidden){ev.preventDefault();ev.stopPropagation();closeSearchOptions();button.focus({preventScroll:true});}},true);
    window.addEventListener('blur',closeSearchOptions);
}
function openPrimitiveMenu(ev,creationOnly=false){
    closeSearchOptions();
    const e=creationOnly&&(externalSelection()||selected===session.cursor)?session.root:selected;
    const multi=selection.size>1&&!externalSelection(),protectedActant=e===session.root||e===session.cursor,blocked=editBlocked(selection),canChild=!multi&&e!==session.cursor&&!sceneModelRoot(e)&&!editBlocked([e],false);
    const command=(id,label,icon,run,disabled=false,shortcut,danger=false)=>({id,label,icon,run,disabled,shortcut,danger});
    const group=(label,icon,children,disabled=false)=>({label,icon,children,disabled});
    const create=(kind,label,icon)=>command('create-'+kind,label,icon,action(()=>edit(()=>select(add(kind,e),false),false,[e],false)),!canChild);
    const newComponent=type=>command('create-'+type,type,'group',action(()=>edit(()=>select(session.add(e,type,[component(type,componentDefaults(type,session.assets,engine.renderer))]),false),false,[e],false)),!canChild);
    const creation=[create('group','Grupo vacío','group'),group('3D','box',[create('box','Cubo','box'),create('sphere','Esfera','sphere')],!canChild),group('Audio','group',[newComponent('audioSource'),newComponent('audioListener')],!canChild),create('camera','Cámara','camera'),group('Luz','sun',[create('directional','Luz direccional','sun'),create('point','Luz puntual','light'),create('spot','Luz spot','spot')],!canChild)];
    const roots=multi?selectedRoots():[];
    const canFold=!multi&&isHierarchyBranch(e)&&!$('filter').value.trim();
    const fold=collapse=>()=>{setHierarchyCollapsed(e,collapsed,collapse);refreshTree();};
    const items=creationOnly?creation:[
        group('Nuevo actante','add',creation,!canChild),null,
        command('contextRename','Renombrar','file',()=>{const input=$('inspector').querySelector('[data-actant-name]');input?.focus();input?.select();},multi||e===session.cursor||blocked),
        command('contextEnabled',e.enabled?'Desactivar actante':'Activar actante','eye',action(()=>edit(()=>{const enabled=!e.enabled;for(const node of selection)node.setEnabled(enabled);})),protectedActant||blocked),
        group('Estado del viewport','eye',[
            command('contextHide',selectedRoots().every(node=>hiddenBranches.has(node.guid))?'Mostrar rama':'Ocultar rama','eye',action(()=>toggleBranchMarks(hiddenBranches)),protectedActant),
            command('contextLock',selectedRoots().every(node=>lockedBranches.has(node.guid))?'Desbloquear edición':'Bloquear edición','eye',action(()=>toggleBranchMarks(lockedBranches)),protectedActant),
            command('contextClearView','Restaurar visibilidad y selección','eye',action(()=>{cancelPointer();hiddenBranches.clear();lockedBranches.clear();applyViewFilters();syncGizmoSelection();refreshTree();refreshInspector();}),!hiddenBranches.size&&!lockedBranches.size)
        ]),
        command('contextFrame','Encuadrar selección','frame',()=>$('frame').click()),
        command('contextExpand','Expandir rama','down',fold(false),!canFold),
        command('contextCollapse','Contraer rama','chevron',fold(true),!canFold),null,
        command('contextCopy','Copiar','copy',action(copyActant),multi||protectedActant,'Ctrl+C'),
        command('contextPaste','Pegar como hijo','copy',action(pasteActant),!canChild||actantClipboard?.path!==project.current.path,'Ctrl+V'),
        ...(multi?[command('contextGroup','Agrupar selección','group',action(()=>edit(groupSelection)),blocked||roots.length<2||!roots.every(node=>node.parent===roots[0].parent))]:[]),
        command('contextDuplicate','Duplicar','copy',()=>$('duplicate').click(),protectedActant||blocked,'Ctrl+D'),null,
        command('contextRemove','Eliminar','trash',()=>$('remove').click(),protectedActant||blocked,'Delete',true)
    ];
    actantMenu.open(items,ev.clientX,ev.clientY,creationOnly?$('primitiveMenu'):$('tree').querySelector('.tree-row.selected .tree-label'));
}
function switchScene(load){
    actantMenu?.close();closeSearchOptions();cancelPointer();const root=load();applySceneSettings(engine,session.settings,session.assets);assetBrowser.assets=session.assets;hiddenBranches.clear();lockedBranches.clear();applyViewFilters();editorView();gizmos.root=root;gizmos.cursor=session.cursor;collapsed.clear();undo.length=redo.length=0;select(root,false);refresh();status(t('Escena activa · ')+root.name);
}
async function savePrefab(){
    const document=session.prefab(selected),name=prompt(t('Nombre del prefab'),selected.name);
    if(name===null)return;
    const file=new Blob([JSON.stringify(document)],{type:'application/json'});
    if(file.size>JSON_LIMIT)throw Error('Prefab JSON exceeds 2 MiB');
    await withProject(async()=>{
        await project.writes;
        await project.call('assetImport',{folder:assetBrowser.folder,name:name.trim()+'.prefab.json',file});
        if(!await assetBrowser.refresh())throw Error('Prefab saved, asset list could not be refreshed');
        await refreshScriptLinks();status('Prefab guardado');
    });
}
async function placePrefab(id){
    const resources=projectResources,retained=new Set(resources.loaded.keys());
    let committed=false;
    try{
        const file=await resources.read(id,JSON_LIMIT);
        if(!isPrefabAsset(file.path))throw Error('Expected a prefab asset');
        const document=prefabDocument(JSON.parse(new TextDecoder().decode(assetBytes(file))));
        await resources.prepare(document);
        edit(()=>select(session.placePrefab(document),false),false,[session.root],false);committed=true;
    }finally{if(!committed)resources.releaseExcept(retained);}
}
async function placeAsset(id,bakeSource){
    if(!projectResources)throw Error('Open a project first');
    if(!bakeSource&&/\.wglm$/i.test(assetBrowser.items.find(item=>item.assetId===id)?.id??'')){
        const resources=projectResources;
        return openAssetPicker(source=>{if(projectResources!==resources)throw Error('Project changed');return placeAsset(id,source);},null,'bakeSource');
    }
    await withProject(async()=>{
        if(isPrefabAsset(assetBrowser.items.find(item=>item.assetId===id)?.id??'')){
            await placePrefab(id);status('Asset aplicado');return;
        }
        const item=await projectResources.load(id,{forScene:true,bakeSource});
        if(item.kind!=='model')throw Error('Expected a model asset');
        const position=session.spawnPosition();
        edit(()=>select(projectResources.place(item,session,position),false),false,[session.root],false);
        status('Asset aplicado');
    });
}
// Reconstruct a resident scene against staged resources before replacing the
// disk source. On validation or write failure the original scene stays alive.
async function reimportModel(id,assetName,source,insideImport=false){
    const previous=projectResources,wasRunning=engine.running,resident=previous.loaded.has(id),begin=performance.now();
    const budget=Math.min(ASSET_LIMIT,engine.renderer.resourcePolicy.streamingSourceBudget());
    if(!/\.glb$/i.test(source.name)||source.size>budget)throw Error('Invalid GLB or model exceeds read budget');
    if(!confirm(t('Reimportar GLB? Se restablecerán sus materiales originales y, si están en uso, el historial de la escena.')))return;
    const replace=async()=>{
        let staged=null,resources=null,committed=false,diskChanged=false;
        engine.stop();
        try{
            await engine.device.queue.onSubmittedWorkDone();await engine.renderer.resources.waitForRetirements();
            await project.writes;if(project.unsaved)await queueSceneSave(session.document());
            const args={id,name:source.name,file:source,scene:project.current.scene};
            const plan=await project.call('modelReimport',{...args,preview:true});
            const resetMaterials=new Map(Object.entries(plan.materials)),textureIds=new Set([...resetMaterials.values()].flatMap(doc=>Object.values(doc.maps??{})));
            let candidate={path:assetName,bytes:new Uint8Array(await source.arrayBuffer()),reimport:true};
            resources=new ProjectResources(engine,builtinAssets,async(key,maxBytes=Infinity,signal)=>{
                signal?.throwIfAborted();
                if(candidate&&resetMaterials.has(key))return Promise.resolve({path:key+'.mat',bytes:new TextEncoder().encode(JSON.stringify(resetMaterials.get(key)))});
                if(key!==id||!candidate){const file=await previous.read(key,maxBytes,signal);return candidate&&textureIds.has(key)?{...file,reimport:true}:file;}
                if(candidate.bytes.byteLength>maxBytes)throw Error('Model exceeds read budget');
                return Promise.resolve(candidate);
            },previous.modelLinks,{textureCache:previous.textureCache});
            await resources.load(id,{forScene:true});
            if(resident||[...resetMaterials.keys()].some(key=>previous.loaded.has(key))){
                const document=session.document();await resources.prepare(document);
                staged=new SceneSession(engine,resources.assets,{cursor:true});staged.replace(document,resources.assets,session.root);
            }
            const validationMs=performance.now()-begin;
            const result=await project.enqueueWrite(()=>project.call('modelReimport',args));diskChanged=result.changed;candidate=null;resources.read=previous.read;
            if(staged){
                const old=session;session=staged;staged=null;projectResources=resources;resources=null;committed=true;
                old.root.destroy();previous.dispose();switchScene(()=>session.root);pruneSceneResources(session.document());
            }
            warmAssets.clear();previewDone.clear();await assetBrowser.refreshSelection();if(assetBrowser.items.some(a=>a.id===assetName)){assetBrowser.select(assetName);assetSelectionChanged();}
            status('Modelo reimportado');
            console.info('Editor model reimport JSON '+JSON.stringify({id,bytes:source.size,changed:result.changed,sceneRebuilt:committed,validationMs,totalMs:performance.now()-begin,passed:true}));return {...result,folder:result.path.split('/').slice(0,-1).join('/'),reimported:true};
        }catch(error){console.error('Editor model reimport JSON '+JSON.stringify({id,bytes:source.size,diskChanged,sceneRebuilt:committed,totalMs:performance.now()-begin,passed:false,error:error.message}));throw error;}
        finally{try{staged?.root.destroy();resources?.dispose();}finally{if(wasRunning&&!engine.disposed&&!engine.deviceLoss)engine.startPreview();}}
    };
    return insideImport?replace():withProject(replace);
}
// Mounted Inspector consumers use the same bounded thumbnail cache and PreviewQueue.
const visibleInspectorPreviews=new Set();
const inspectorPreviewObserver=new IntersectionObserver(entries=>{
    for(const entry of entries){if(entry.isIntersecting&&entry.target.isConnected)visibleInspectorPreviews.add(entry.target);else visibleInspectorPreviews.delete(entry.target);}
    scheduleInspectorPreviews();
},{root:$('inspector').parentElement});
function resetInspectorPreviews(){inspectorPreviewObserver.disconnect();visibleInspectorPreviews.clear();}
function observeInspectorPreviews(form){for(const row of form.querySelectorAll('[data-render-preview]'))inspectorPreviewObserver.observe(row);}
function inspectorNeedsPreview(id){return [...visibleInspectorPreviews].some(row=>row.dataset.thumbnailId===id);}
async function inspectorPreviewAsset(row,resources,path){
    const {referenceId:id,renderPreview:kind}=row.dataset;
    const nameFor=async key=>{
        const listed=assetBrowser.items.find(asset=>asset.assetId===key);
        return listed?.id??(await project.request('assetPaths',{project:path,ids:[key]}))[0]?.path;
    };
    let asset={assetId:id,id,residentKind:kind},name=id;
    if(assetIdValid(id)){
        name=await nameFor(id);
        if(kind==='model'||kind==='material')asset={assetId:id,id:name};
    }else if(id.includes(':')){
        const source=id.split(':')[0],model=resources.loaded.get(source)?.model;
        if(kind==='mesh'&&model){
            const mesh=resources.assets.get(id),links=await project.request('modelLinks',{project:path,id:source});
            for(const link of links){
                const index=link.primitives.findIndex((_,i)=>model.getStaticMesh(link.index,i)===mesh);
                if(index<0)continue;
                name=link.name||`Mesh ${link.index}`;
                if(link.primitives.length===1)asset={assetId:link.id,id:'.mesh.json'};
                else name+=` · ${index+1}`;
                break;
            }
        }
        if(name===id)name=`${(await nameFor(source)).split('/').at(-1)} · ${kind} ${id.split(':').at(-1)}`;
    }
    return {asset,name};
}
function paintInspectorPreview(row,canvas){
    const thumb=row.querySelector('.render-reference-thumb');
    if(!thumb.querySelector('canvas'))thumb.append(thumbnailCanvas(canvas));
    thumb.removeAttribute('title');
}
function scheduleInspectorPreviews(){
    if(game||busy||actionDepth||layer!=='viewport'||!project.current||!projectResources||!assetBrowser)return;
    const resources=projectResources,path=project.current.path;
    for(const row of visibleInspectorPreviews){
        if(!row.isConnected||row.dataset.previewPending||row.dataset.previewFailed||row.querySelector('canvas'))continue;
        row.dataset.previewPending='1';const epoch=assetBrowser.previewEpoch;
        const current=()=>row.isConnected&&projectResources===resources&&assetBrowser.previewEpoch===epoch;
        (async()=>{
            let asset;
            try{
                const result=await inspectorPreviewAsset(row,resources,path);asset=result.asset;
                if(!current())return;
                row.querySelector('.render-reference-name').textContent=result.name.split('/').at(-1);row.title=result.name;
            }catch(error){
                if(!current())return;
                console.warn('Inspector asset metadata:',error.message);
                const kind=row.dataset.renderPreview,id=row.dataset.referenceId;
                if(kind==='model')throw error;
                asset={assetId:id,id,residentKind:kind};
            }
            if(!current())return;
            const id=asset.assetId;row.dataset.thumbnailId=id;
            if(!visibleInspectorPreviews.has(row))return;
            const cached=assetBrowser.previews.get(id);
            if(cached){paintInspectorPreview(row,cached);return;}
            if(busy||actionDepth||game||layer!=='viewport')return;
            const result=await requestPreview(asset,1);
            if(current()&&visibleInspectorPreviews.has(row))paintInspectorPreview(row,assetBrowser.previews.get(id)??result.canvas);
        })().catch(error=>{
            if(current()&&error.name!=='AbortError'){row.dataset.previewFailed='1';row.querySelector('.render-reference-thumb').title=t('Vista previa no disponible')+' · '+error.message;console.warn('Inspector preview:',error.message);}
        }).finally(()=>{
            delete row.dataset.previewPending;
            if(row.isConnected&&visibleInspectorPreviews.has(row)&&!row.dataset.previewFailed&&!row.querySelector('canvas'))scheduleInspectorPreviews();
        });
    }
}
function previewKind(asset){return {mesh:/\.mesh\.json$/i.test(asset.id),clip:/\.animation\.json$/i.test(asset.id)};}
function requestPreview(asset,priority=0){
    const id=asset.assetId,resources=projectResources,path=project.current.path;
    return previewQueue.request(id,async (signal,scheduling)=>{
        const begin=performance.now(),request=(op,data)=>project.request(op,{project:path,id,...data},signal);
        try{
            signal.throwIfAborted();
            let cached;if(!asset.residentKind)try{cached=await request('previewRead',{});}catch(error){signal.throwIfAborted();console.warn('Preview cache:',error.message);}
            const cacheReadMs=performance.now()-begin;
            signal.throwIfAborted();let result;
            if(cached?.bytes||cached?.base64){
                const bytes=assetBytes(cached);if(bytes.length!==PREVIEW_SIZE**2*4)throw Error('Invalid cached preview');
                result={canvas:previewCanvas(new Uint8ClampedArray(bytes.buffer)),width:PREVIEW_SIZE,height:PREVIEW_SIZE,metrics:{cached:true,totalMs:performance.now()-begin,outputBytes:bytes.length}};
            }else{
                // Resolve the scene root at execution, not when the job was queued.
                result=await previewAsset3D(resources,id,session.root,gizmos,{signal,...previewKind(asset),residentKind:asset.residentKind});signal.throwIfAborted();
                const captureMs=result.metrics.totalMs,writeStart=performance.now();
                let saved;if(cached?.key)try{saved=await request('previewWrite',{key:cached.key,file:new Blob([result.pixels])});}catch(error){signal.throwIfAborted();console.warn('Preview cache:',error.message);}
                if(saved&&!saved.stored)throw Error('Asset changed during preview; select it again');
                result.metrics.cached=false;result.metrics.captureMs=captureMs;result.metrics.cacheWriteMs=performance.now()-writeStart;result.metrics.totalMs=performance.now()-begin;
            }
            signal.throwIfAborted();if(projectResources!==resources)throw new DOMException('Project changed','AbortError');
            if(!asset.residentKind){previewDone.set(id,true);warmAssets.delete(id);}
            if(inspectorNeedsPreview(id)||assetBrowser.items.some(item=>item.assetId===id))assetBrowser.cache3D(id,result.canvas);
            console.info('Editor asset preview JSON '+JSON.stringify({id,...scheduling,cacheReadMs,...result.metrics}));
            return result;
        }catch(error){
            if(!signal.aborted&&projectResources===resources){if(!asset.residentKind){previewDone.set(id,false);warmAssets.delete(id);}console.warn('Editor asset preview:',id,error.message);}
            throw error;
        }
    },priority);
}
function scheduleFolderPreviews(refill=false){
    if(game||busy||actionDepth||layer!=='viewport'||!project.current||!projectResources||!assetBrowser)return;
    if(!refill){
        const folder=assetBrowser.items,ids=new Set(warmAssets.keys());
        for(const asset of folder)if(isPreview3D(asset))ids.add(asset.assetId);
        if(interactivePreviewKey)ids.add(interactivePreviewKey);
        for(const row of visibleInspectorPreviews)if(row.dataset.thumbnailId)ids.add(row.dataset.thumbnailId);
        previewQueue.retain(ids);previewSources=[warmAssets.values(),folder.values()];
        // Invalidating a thumbnail does not cause a new intersection event for
        // its mounted row. Restore visible priority before speculative refill.
        for(const id of assetBrowser.visiblePreviews)if(!assetBrowser.previews.has(id))assetBrowser.onPreviewVisible(id);
    }
    while(previewQueue.pending.size<16&&previewSources.length){
        const next=previewSources[0].next();if(next.done){previewSources.shift();continue;}
        const asset=next.value,id=asset.assetId;
        if(!isPreview3D(asset)||previewDone.has(id)||assetBrowser.previews.has(id)||previewQueue.pending.has(id)||previewQueue.active?.id===id)continue;
        requestPreview(asset).then(()=>scheduleFolderPreviews(true),()=>{if(previewDone.has(id))scheduleFolderPreviews(true);});
    }
}
async function invalidateMaterialPreviews(id){
    const begin=performance.now(),candidates=[...previewDone.keys()];
    let affected=null;
    try{
        // Work is drained by withProject; cache and completion state agree.
        const ids=await project.call('materialPreviewDependents',{id,candidates});
        if(!Array.isArray(ids)||ids.some(value=>!previewDone.has(value)))throw Error('Invalid preview dependency response');
        affected=new Set(ids);
    }catch(error){console.warn('Preview dependencies:',error.message);}
    assetBrowser.invalidate3D(affected);
    console.info('Editor preview invalidation JSON '+JSON.stringify({candidates:candidates.length,invalidated:affected?.size??candidates.length,fallback:affected===null,totalMs:performance.now()-begin}));
}
function resumePreviews(){
    if(game||busy||actionDepth||layer!=='viewport')return;
    retryPreview?.();scheduleInspectorPreviews();scheduleFolderPreviews();previewQueue.kick();
}
function assetActions(asset){
    const form=$('inspector'),id=asset.assetId;if(!id)return;
    const material=isMaterialAsset(asset.id),mime=textureMime(asset.id),threeD=!!asset.residentKind||isPreview3D(asset);
    const previewHost=document.createElement('div');
    let viewport,info;
    if(threeD||mime){
        previewHost.className=material?'material-preview':'asset-preview-host';
        viewport=document.createElement('div');viewport.className='preview-surface';previewHost.append(viewport);
        info=document.createElement('p');info.className='asset-preview-info';previewHost.append(info);form.prepend(previewHost);
    }
    const button=(label,icon,fn)=>{const b=document.createElement('button');b.type='button';b.dataset.icon=icon;b.textContent=t(label);b.onclick=action(fn);form.append(b);};
    if(/\.js$/i.test(asset.id))button('Editar script','code',()=>openProjectScript(id));
    if(isPrefabAsset(asset.id)||/\.(glb|wglm)$/i.test(asset.id))button('Añadir a escena','add',()=>placeAsset(id));
    if(/\.glb$/i.test(asset.id)){
        const picker=document.createElement('input');picker.type='file';picker.hidden=true;picker.accept='.glb';form.append(picker);
        button('Reimportar GLB','asset-import',()=>{picker.value='';picker.click();});
        picker.onchange=action(async()=>{const source=picker.files[0];if(source&&activeAsset()?.assetId===id)await reimportModel(id,asset.id,source);});
    }
    const currentPreview=()=>previewHost.isConnected&&activeAsset()?.assetId===id;
    const showPreview=result=>{
        if(!currentPreview())return;
        result.canvas.className='asset-preview';result.canvas.setAttribute('role','img');result.canvas.setAttribute('aria-label',asset.id);
        viewport.replaceChildren(result.canvas);
        info.textContent=`${result.width} × ${result.height} px`;
    };
    const automaticPreview=()=>{
        info.textContent=t('Generando previsualización…');retryPreview=null;
        requestPreview(asset,2).then(result=>{
            if(!currentPreview())return;
            retryPreview=null;showPreview(result);bind3DPreview();
        },error=>{
            if(!currentPreview())return;
            if(error.name==='AbortError'){retryPreview=()=>{if(currentPreview())automaticPreview();};return;}
            retryPreview=null;info.textContent=t('Previsualización no disponible')+' · '+error.message;
        });
    };
    function bind3DPreview(){
        const key=Symbol(id),resources=projectResources,view={yaw:0,pitch:0,zoom:1};
        interactivePreviewKey=key;
        const current=()=>currentPreview()&&interactivePreviewKey===key&&projectResources===resources;
        let revision=0,displayed=0,running=false;
        async function update(){
            if(running||!current())return;
            running=true;let requested=revision;
            try{
                const result=await previewQueue.request(key,async(signal,scheduling)=>{
                    if(!current())throw new DOMException('Preview selection changed','AbortError');
                    requested=revision;
                    const result=await previewAsset3D(resources,id,session.root,gizmos,{signal,...previewKind(asset),residentKind:asset.residentKind,view:{...view}});
                    console.info('Editor interactive preview JSON '+JSON.stringify({id,...scheduling,...result.metrics}));return result;
                },2);
                if(current()&&revision===requested){showPreview(result);displayed=requested;}
            }catch(error){if(current()&&revision===requested&&error.name!=='AbortError')info.textContent=t('Previsualización no disponible')+' · '+error.message;}
            finally{running=false;if(current()&&revision!==requested)update();}
        }
        const change=(yaw,pitch,zoom)=>{
            if(yaw===view.yaw&&pitch===view.pitch&&zoom===view.zoom&&(running||displayed===revision))return;
            Object.assign(view,{yaw,pitch,zoom});revision++;void update();
        };
        bindPreviewPointer(viewport,(dx,dy)=>change(((view.yaw+dx*.5+180)%360+360)%360-180,Math.max(-80,Math.min(60,view.pitch+dy*.5)),view.zoom),
            delta=>change(view.yaw,view.pitch,Math.max(.5,Math.min(2,view.zoom*Math.exp(-delta*.002)))),()=>change(0,0,1));
    }
    if(threeD)automaticPreview();
    if(mime&&mime!=='image/ktx2'){
        const key=Symbol(id),resources=projectResources;interactivePreviewKey=key;
        const current=()=>currentPreview()&&interactivePreviewKey===key&&projectResources===resources;
        const rasterPreview=()=>{
            info.textContent=t('Generando previsualización…');retryPreview=null;
            previewQueue.request(key,signal=>resources.previewTexture(id,{maxBytes:ASSET_LIMIT,signal}),2).then(result=>{
                if(!current())return;showPreview(result);
                let x=0,y=0,zoom=1;
                const apply=()=>{result.canvas.style.transform=`translate(${x}px,${y}px) scale(${zoom})`;};
                bindPreviewPointer(viewport,(dx,dy)=>{if(zoom===1)return;x+=dx;y+=dy;apply();},delta=>{zoom=Math.max(1,Math.min(8,zoom*Math.exp(-delta*.002)));if(zoom===1)x=y=0;apply();},()=>{x=y=0;zoom=1;apply();});
            },error=>{if(!current())return;if(error.name==='AbortError'){retryPreview=()=>{if(current())rasterPreview();};return;}info.textContent=t('Previsualización no disponible')+' · '+error.message;});
        };
        rasterPreview();
    }else if(mime)info.textContent=t('Previsualización no disponible');
    if(/\.mesh\.json$/i.test(asset.id)){
        const host=document.createElement('div');form.append(host);
        project.call('meshInfo',{id}).then(properties=>{if(host.isConnected&&activeAsset()?.assetId===id)renderAssetProperties(host,'Geometría',properties);},error=>{if(host.isConnected)host.textContent=error.message;});
    }
    if(/\.(animation|skeleton|morph)\.json$/i.test(asset.id))button('Inspeccionar subasset','eye',async()=>{
        const data=await withProject(async()=>{const file=await project.call('assetRead',{id,maxBytes:JSON_LIMIT});return JSON.parse(new TextDecoder().decode(assetBytes(file)));});
        if(activeAsset()?.assetId!==id)return;
        const info={'Modelo fuente':data.source,'Índice':data.index,'Nombre original':data.name};
        for(const [key,title] of Object.entries({primitives:'Primitivas',channels:'Canales',samplers:'Samplers',joints:'Huesos',targets:'Morph targets'}))if(data[key]!==undefined)info[title]=Array.isArray(data[key])?data[key].length:data[key];
        renderAssetInspector(form,{...asset,properties:{...asset.properties,...info}});assetActions(asset);
    });
    if(material){
        // Read authoring metadata independently of the renderer/preview queue. Only
        // committing edits needs GPU ownership and the existing mutation barrier.
        const resources=projectResources,host=document.createElement('div');form.append(host);
        const current=()=>host.isConnected&&activeAsset()?.assetId===id&&projectResources===resources;
        const note=document.createElement('p');note.textContent=t('Cargando propiedades…');host.append(note);
        resources.read(id,JSON_LIMIT).then(async file=>{
            if(!current())return;
            let previous=materialDocument(JSON.parse(new TextDecoder().decode(assetBytes(file))));
            const ids=Object.values(previous.maps??{}),choices=ids.length?await project.call('textureAssets',{ids}):[];
            if(!current())return;host.replaceChildren();
            renderMaterialFields(host,previous,choices,action(async document=>{
                if(!current())return;
                try{
                    const linksChanged=!sameMaterialMaps(previous.maps,document.maps);
                    await withProject(async()=>{
                        await resources.saveMaterial(id,document,async document=>{await project.writes;if(project.unsaved)await queueSceneSave(session.document());return project.saveMaterial(id,document);},session);
                        previous=document;
                        if(linksChanged)await assetBrowser.refreshSelection();else await invalidateMaterialPreviews(id);
                        if(current()){viewport.replaceChildren();interactivePreviewKey=null;}
                    });
                    if(current())automaticPreview();status('Material guardado');return true;
                }catch(error){if(current())refreshInspector();throw error;}
            }),t,(current,apply,dropped)=>openAssetPicker(apply,current,'texture',dropped),async textureId=>{
                if(!current())return null;
                // Reuse the Assets raster canvas when available; otherwise read
                // through the existing bounded texture preview path, not WebGPU.
                const cached=assetBrowser.previews.get(textureId);
                if(cached&&cached.dataset.previewKind!=='3d')return cached;
                return (await resources.previewTexture(textureId,{maxEdge:64,maxBytes:ASSET_LIMIT})).canvas;
            },bindPropertyReset);
        }).catch(error=>{if(current()){note.textContent=error.message;reportError(error);}});
    }
}
// The surface survives asynchronous canvas replacement, so pointer capture remains valid.
function bindPreviewPointer(surface,drag,zoom,reset){
    surface.tabIndex=0;surface.setAttribute('aria-label',t('Arrastrar para mover u orbitar · rueda para zoom · doble clic para restablecer'));
    let pointer=null;
    surface.onpointerdown=ev=>{if(ev.button!==0)return;ev.preventDefault();surface.focus({preventScroll:true});pointer={id:ev.pointerId,x:ev.clientX,y:ev.clientY};surface.setPointerCapture(ev.pointerId);};
    surface.onpointermove=ev=>{if(pointer?.id!==ev.pointerId)return;const dx=ev.clientX-pointer.x,dy=ev.clientY-pointer.y;pointer.x=ev.clientX;pointer.y=ev.clientY;if(dx||dy)drag(dx,dy);};
    surface.onlostpointercapture=surface.onpointercancel=()=>{pointer=null;};
    surface.onwheel=ev=>{ev.preventDefault();zoom(ev.deltaY);};
    surface.ondblclick=reset;
    surface.onkeydown=ev=>{const moves={ArrowLeft:[-20,0],ArrowRight:[20,0],ArrowUp:[0,-20],ArrowDown:[0,20]};if(moves[ev.key])drag(...moves[ev.key]);else if(ev.key==='+'||ev.key==='=')zoom(-100);else if(ev.key==='-')zoom(100);else if(ev.key==='0')reset();else return;ev.preventDefault();ev.stopPropagation();};
}
const movableAsset=asset=>!/\.(glb|mesh\.json)$/i.test(asset.id)&&!isMaterialAsset(asset.id);
async function moveSelectedAssets(assets){
    const multiple=assets.length>1,source=assetBrowser.folder;
    const path=prompt(multiple?`${t('Carpeta de destino relativa a assets')} · ${assets.length}`:t('Ruta relativa a assets'),multiple?source:[source,assets[0].id].filter(Boolean).join('/'));if(path===null)return;
    const parts=path.split('/'),name=multiple?null:parts.pop(),folder=multiple?path:parts.join('/');
    await withProject(async()=>{await project.call('assetMove',multiple?{ids:assets.map(asset=>asset.assetId),folder}:{id:assets[0].assetId,folder,name});
        if(!await assetBrowser.navigate(folder))throw Error('Asset list could not be refreshed');
        assetBrowser.select(multiple?assets.map(asset=>asset.id):name);assetSelectionChanged();if(assets.some(asset=>/\.js$/i.test(asset.id)))await refreshScriptSearch();});
}
async function refreshSelectedTexture(asset,source=null){
    const id=asset.assetId,mime=textureMime(asset.id);let options;
    if(source){if(textureMime(source.name)!==mime)throw Error('Replacement must use the same texture format');
        const budget=Math.min(ASSET_LIMIT,engine.renderer.resourcePolicy.streamingSourceBudget());if(source.size>budget)throw Error(`Texture exceeds read budget (${(budget/1048576).toFixed(2)} MiB)`);
        const bytes=new Uint8Array(await source.arrayBuffer());options={file:{path:source.name,bytes},save:()=>project.call('textureReplace',{id,name:source.name,file:source})};}
    const count=await withProject(async()=>{const value=await projectResources.refreshTexture(id,session,options);await assetBrowser.refreshSelection();return value;});
    refreshInspector();status(`${t('Textura actualizada')} · ${count}`);
}
async function showAssetReferences(assets){
    const report=await withProject(async()=>{
        await project.writes;
        if(project.unsaved)throw Error(t('Guardá la escena antes de consultar referencias'));
        return project.call('assetReferences',{ids:assets.map(asset=>asset.assetId)});
    });
    const lines=(count,rows)=>[...rows,...(count>rows.length?[`… (+${count-rows.length})`]:[])].join('\n')||'—';
    $('assetReferenceReport').textContent=[`${t('Assets registrados')} · ${report.registered} | ${t('Escenas')} · ${report.scenes}`,
        `${t('Referencias de la selección')} · ${report.referenceCount}\n${lines(report.referenceCount,report.references.map(ref=>`${ref.from} → ${ref.to}`))}`,
        `${t('Sin referencias detectadas')} · ${report.unreferencedCount}\n${lines(report.unreferencedCount,report.unreferenced)}`].join('\n\n');
    const dialog=$('assetReferenceDialog');dialog.onclose=()=>{$('assetReferenceReport').textContent='';};dialog.showModal();
}
function openAssetContext(asset,ev,opener){
    const assets=assetBrowser.selectedEntries,items=[{label:'Consultar referencias',icon:'eye',run:action(()=>showAssetReferences(assets))}];
    if(assets.length>1){items.push({label:'Mover selección',icon:'move',disabled:!assets.every(movableAsset),run:action(()=>moveSelectedAssets(assets))});actantMenu.open(items,ev.clientX,ev.clientY,opener,t('Menú de assets'));return;}
    if(textureMime(asset.id))items.push({label:'Recargar textura',icon:'refresh',run:action(()=>refreshSelectedTexture(asset))},{label:'Reemplazar textura',icon:'asset-import',run:()=>{
        const picker=document.createElement('input');picker.type='file';picker.accept=asset.id.slice(asset.id.lastIndexOf('.'));
        const resources=projectResources;picker.onchange=action(()=>{if(picker.files[0]&&resources===projectResources)return refreshSelectedTexture(asset,picker.files[0]);});picker.click();
    }});
    if(movableAsset(asset))items.push({label:'Mover o renombrar',icon:'move',run:action(()=>moveSelectedAssets([asset]))});
    if(items.length)actantMenu.open(items,ev.clientX,ev.clientY,opener,t('Menú de assets'));
}

function bindAssetPicker(){
    const dialog=$('materialDialog'),panel=$('materialChoices'),filter=$('materialFilter'),apply=$('applyMaterial'),rows=new VirtualRows(panel);
    const types={
        bakeSource:{catalog:'modelAssets',title:'Elegir GLB original del bake…',icon:'mesh'},
        model:{catalog:'modelAssets',title:'Elegir modelo del proyecto…',icon:'mesh',component:'render'},
        mesh:{title:'Elegir malla…',icon:'mesh',component:'render'},
        texture:{catalog:'textureAssets',title:'Elegir textura…',icon:'image'},
        environmentFace:{catalog:'hdrAssets',title:'Elegir imagen de entorno…',icon:'image'},
        material:{catalog:'materialAssets',title:'Elegir material…',icon:'material',component:'render'},
        audio:{catalog:'audioAssets',title:'Elegir audio…',icon:'file',component:'audioSource'},
        script:{catalog:'scriptAssets',title:'Elegir script…',icon:'code',component:'script'},
        prefab:{catalog:'prefabAssets',title:'Elegir prefab…',icon:'group'},
        actant:{title:'Elegir actante…',icon:'group',component:'cameraController'}
    };
    let items=[],targets=[],choice=null,kind='material',stagedModel=null,scriptIndex;
    const validTargets=()=>targets.length>0&&targets.every(node=>session.contains(node)&&node.getComponent(types[kind].component));
    // One commit path for the picker and property drops; never retain a second registry.
    const assignReference=async(entities,kind,id,valid)=>{
        const resources=projectResources;
        const patch=(type,key,value)=>patchCommonComponent(entities,type,key,value,{assets:session.assets,renderer:engine.renderer});
        if(!valid())throw Error('Asset target unavailable');requireEditable(entities);
        if(kind==='mesh'){
            const mesh=session.assets.get(id);if(!engine.renderer.meshes.has(mesh))throw Error('Invalid mesh');
            edit(()=>{patch('render','mesh',mesh);select(entities,false);},false,entities);return true;
        }
        if(kind==='actant'){
            for(const node of entities)validateCameraTarget(node,id);
            edit(()=>patch('cameraController','target',id),false,entities);return true;
        }
        if(kind==='script'){
            edit(()=>{
                if(scriptIndex===undefined&&entities.every(a=>a.getComponent('script').bindings===undefined))patch('script','asset',id);
                else for(const a of entities){const bindings=scriptBindings(a.getComponent('script')),index=scriptIndex??-1;if(index<0)bindings.push({asset:id,enabled:true,attributes:{}});else {if(!bindings[index])throw Error('Script binding unavailable');bindings[index]={asset:id,enabled:bindings[index].enabled,attributes:{}};}setScriptBindings(a,bindings);}
            },false,entities);return true;
        }
        if(kind==='audio'){edit(()=>{patch('audioSource','clip',id);for(const node of entities)engine.audio.stop(node);},false,entities);return true;}
        const retained=new Set(resources.loaded.keys());let committed=false;
        try{
            let material=resources.assets.get(id);
            if(!material){const item=await resources.load(id);if(item.kind!=='material')throw Error('Expected material asset');material=item.material;}
            if(projectResources!==resources||!valid())return false;
            edit(()=>{patch('render','material',material);select(entities,false);},false,entities);committed=true;return true;
        }finally{if(!committed)resources.releaseExcept(retained);}
    };
    const releaseStaged=()=>{if(stagedModel){const {resources,retained}=stagedModel;stagedModel=null;if(resources===projectResources)resources.releaseExcept(retained);}};
    const choose=id=>{choice=id;apply.disabled=!choice;if(kind==='model'){apply.dataset.i18n=items.find(item=>item.id===id)?.resident?'Aplicar':'Cargar mallas';apply.textContent=t(apply.dataset.i18n);}for(const row of rows.window.children)row.setAttribute('aria-pressed',String(row.dataset.id===id));};
    const render=(reveal=false)=>{
        const query=filter.value.trim().toLowerCase(),visible=items.filter(a=>a.path.toLowerCase().includes(query)||a.id.toLowerCase().includes(query));
        if(choice&&!visible.some(a=>a.id===choice))choose(null);
        rows.set(visible,{rowRem:2,render:item=>{const b=document.createElement('button');b.type='button';b.dataset.id=item.id;b.dataset.icon=types[kind].icon;b.textContent=item.path;b.title=item.path;b.setAttribute('aria-pressed',String(item.id===choice));b.onclick=()=>choose(item.id);return b;},reveal:reveal?visible.findIndex(a=>a.id===choice):-1});
        $('materialCount').textContent=String(visible.length);
    };
    const openChoices=(entities,available,current)=>{
        items=available;targets=entities;choice=current??(kind==='model'?items[0]?.id??null:null);filter.value='';panel.scrollTop=0;
        const searchLabel=kind==='actant'?'Buscar actantes':'Buscar assets';filter.parentElement.dataset.i18n=searchLabel;filter.parentElement.firstChild.textContent=t(searchLabel)+' ';
        const title=types[kind].title;dialog.querySelector('h2').dataset.i18n=title;dialog.querySelector('h2').textContent=t(title);panel.setAttribute('aria-label',t(title));
        apply.dataset.i18n=kind==='model'?'Cargar mallas':'Aplicar';apply.textContent=t(apply.dataset.i18n);dialog.querySelector('.dialog-error').textContent='';if(!dialog.open)dialog.showModal();render(true);choose(choice);
    };
    const loadMeshes=async(id,entities,valid,descriptor=null)=>{
        const resources=projectResources,retained=new Set(resources.loaded.keys());let ready=false;
        try{
            const item=await resources.load(id);
            if(item.kind!=='model')throw Error('Expected a model');
            if(projectResources!==resources||!valid())return;
            let keys=item.keys.filter(key=>key.startsWith(id+':mesh:'));
            if(descriptor){
                const byMesh=new Map(keys.map(key=>[resources.assets.get(key),key]));
                keys=descriptor.primitives.map((_,i)=>byMesh.get(item.model.getStaticMesh(descriptor.index,i)));
                if(keys.some(key=>!key)||item.model.getStaticMesh(descriptor.index,keys.length))throw Error('Invalid mesh descriptor');
            }
            if(!keys.length)throw Error('Model has no selectable meshes');
            if(descriptor&&keys.length===1){ready=await assignReference(entities,'mesh',keys[0],valid);return;}
            const meshes=keys.map(key=>({id:key,path:'Mesh '+key.split(':').at(-1)}));
            kind='mesh';openChoices(entities,meshes,meshes[0].id);stagedModel={resources,retained};ready=true;
        }finally{if(!ready)resources.releaseExcept(retained);}
    };
    filter.oninput=()=>{panel.scrollTop=0;render();};
    $('cancelMaterial').onclick=()=>dialog.close();
    dialog.onclose=()=>{releaseStaged();items=[];targets=[];choice=null;rows.set([],{rowRem:2,render:()=>document.createElement('div')});};
    $('materialForm').onsubmit=ev=>{ev.preventDefault();return action(async()=>{
        const entities=targets,actant=entities.at(-1),id=choice,resources=projectResources;
        if(kind==='texture'||kind==='bakeSource'||kind==='environmentFace'){const item=items.find(item=>item.id===id);if(!item||typeof actant!=='function')throw Error('Asset target unavailable');dialog.close();await actant(id,item.path);return;}
        if(!id||!session.contains(actant)||types[kind].component&&!validTargets())throw Error('Asset target unavailable');
        if(kind==='model'){
            const valid=()=>dialog.open&&targets===entities&&choice===id&&validTargets();
            if(items.find(item=>item.id===id)?.resident){if(await assignReference(entities,'mesh',id,valid))dialog.close();}
            else await withProject(()=>loadMeshes(id,entities,valid));return;
        }
        if(kind==='prefab'){
            const document=session.prefab(actant),path=items.find(item=>item.id===id)?.path;
            if(!path)throw Error('Prefab target unavailable');
            if(!confirm(t('¿Actualizar esta plantilla? Las copias existentes no cambiarán.')+'\n'+path))return;
            await withProject(async()=>{
                const {changed}=await project.savePrefab(id,document);
                if(changed&&assetBrowser.items.some(item=>item.assetId===id)&&!await assetBrowser.refresh())throw Error('Prefab saved, asset list could not be refreshed');
                if(changed)await refreshScriptLinks();dialog.close();status('Prefab actualizado');
            });return;
        }
        const valid=()=>dialog.open&&targets===entities&&choice===id&&projectResources===resources&&validTargets();
        const assign=()=>assignReference(entities,kind,id,valid);
        if(await (kind==='material'?withProject(assign):assign())){stagedModel=null;dialog.close();}
    })();};
    return action(async(actant,current,assetKind='material',dropped=false,bindingIndex)=>{
        scriptIndex=bindingIndex;
        if(dropped&&assetKind==='texture'){
            const [item]=await withProject(()=>project.call('textureAssets',{ids:[current]}));
            if(!item||typeof actant!=='function')throw Error('Asset target unavailable');
            await actant(item.id,item.path);return;
        }
        await withProject(async()=>{
            if(dropped&&assetKind==='meshdescriptor'){
                const resources=projectResources,entities=selection.has(actant)?[...selection]:[actant];
                const valid=()=>projectResources===resources&&entities.every(node=>session.contains(node)&&node.getComponent('render'));
                requireEditable(entities);const descriptor=await readModelDescriptor(resources,current,true);
                if(!valid())throw Error('Asset target unavailable');
                await loadMeshes(descriptor.source,entities,valid,descriptor);return;
            }
            kind=assetKind;const entities=types[kind].component&&selection.has(actant)?[...selection]:[actant];if(types[kind].component)requireEditable(entities);let catalog;
            if(kind==='actant'){
                catalog=[];const excluded=new Set(entities),stack=[{e:session.root,path:''}];while(stack.length){const {e,path}=stack.pop();if(e===session.cursor||excluded.has(e))continue;const name=path?path+' / '+e.name:e.name;catalog.push({id:e.guid,path:name});if(!sceneModelRoot(e))for(const child of e.children)stack.push({e:child,path:name});}
            }else if(kind==='mesh'){catalog=[];for(const [id,mesh] of session.assets)if(engine.renderer.meshes.has(mesh))catalog.push({id,path:id});}
            else{catalog=await project.call(types[kind].catalog);if(kind==='environmentFace')catalog=catalog.filter(item=>isEnvironmentFaceAsset(item.path));if(kind==='script'){scriptSearchSerial++;scriptNames=new Map(catalog.map(({id,path})=>[id,path]));}}
            const byId=new Map(catalog.map(item=>[item.id,item]));
            if(kind==='model')for(const [id,mesh] of session.assets)if(engine.renderer.meshes.has(mesh)&&!byId.has(id))byId.set(id,{id,path:id,resident:true});
            if(kind==='material')for(const [id,material] of session.assets)if(engine.renderer.materials.has(material)&&!byId.has(id))byId.set(id,{id,path:id});
            if(dropped){
                if(!byId.has(current))throw Error('Asset target unavailable');
                const valid=()=>entities.every(node=>session.contains(node)&&node.getComponent(types[assetKind].component));
                if(kind!=='model'){await assignReference(entities,kind,current,valid);return;}
                if(!valid())throw Error('Asset target unavailable');
            }
            openChoices(entities,[...byId.values()].sort((a,b)=>Number(!!a.resident)-Number(!!b.resident)||a.path.localeCompare(b.path)),byId.has(current)?current:null);
        });
    });
}
let openAssetPicker;
function bindPropertyReset(wrap,input,run,blocked=()=>false){
    wrap.title=t('Restablecer valor sugerido');
    const allowed=()=>!game&&!busy&&input.isConnected&&!input.matches(':disabled')&&!blocked();
    wrap.oncontextmenu=ev=>{
        ev.preventDefault();if(!allowed())return;
        const r=input.getBoundingClientRect();actantMenu.open([{label:'Restablecer valor sugerido',run:()=>{if(allowed())run();}}],ev.clientX||r.left,ev.clientY||r.bottom,input,t('Propiedad'));
    };
}
function assetSelectionChanged(){
    cancelPointer();selectedScene=null;inspectorContext=assetBrowser.selection?'asset':'scene';
    refreshSceneSelection();refreshInspector();
}
async function inspectRenderReference(control){
    const id=control.dataset.referenceId;
    const resources=projectResources,path=project.current.path;
    const current=()=>control.isConnected&&resources===projectResources&&path===project.current?.path;
    if(!current())return;
    const {asset}=await inspectorPreviewAsset(control,resources,path);
    if(!current())return;
    if(asset.residentKind){assetBrowser.selectResident(id);assetSelectionChanged();return;}
    const [entry]=await project.request('assetPaths',{project:path,ids:[asset.assetId]});
    if(!current())return;
    const folder=entry.path.split('/').slice(0,-1).join('/');
    if(assetBrowser.folder!==folder&&!await assetBrowser.navigate(folder))return;
    if(!current())return;
    const item=assetBrowser.items.find(item=>item.assetId===asset.assetId);
    if(!item)throw Error('Asset inexistente');
    assetBrowser.search.value='';assetBrowser.select(item.id);assetBrowser.render();assetSelectionChanged();
}
function refreshInspector(){
    if(inspectorContext==='asset'&&!activeAsset())inspectScene();
    resetInspectorPreviews();
    retryPreview=null;interactivePreviewKey=null;
    refreshModeButtons();
    const selectedAsset=activeAsset(),blocked=!externalSelection()&&editBlocked(selection);
    $('duplicate').disabled=$('remove').disabled=!!externalSelection()||selected===session.root||selected===session.cursor||blocked;
    $('updatePrefab').disabled=$('savePrefab').disabled=$('duplicate').disabled||selection.size>1;
    $('space').disabled=selection.size===1&&gizmos.mode!=='translate';updateSpaceIcon();updatePivotButton();
    $('preview').disabled=!!externalSelection()||selection.size>1||!selected.getComponent('camera')?.enabled||!selected.active;
    if(selectedAsset?.multiple){transformInputs.length=0;const assets=assetBrowser.selectedEntries;renderAssetInspector($('inspector'),{id:`${t('Assets seleccionados')} (${assets.length})`,kind:'Assets',disk:true,bytes:assets.reduce((sum,a)=>sum+a.bytes,0)});return;}
    if(selectedAsset){transformInputs.length=0;renderAssetInspector($('inspector'),selectedAsset);if(selectedAsset.disk||selectedAsset.residentKind)assetActions(selectedAsset);return;}
    if(selectedScene?.project){transformInputs.length=0;renderProjectInspector($('inspector'),project.current);return;}
    if(selectedScene?.active){transformInputs.length=0;renderSceneSettings($('inspector'),selectedScene.name,session.settings,action(async(path,value)=>{
        const next=structuredClone(session.settings);let group=next;for(const key of path.slice(0,-1))group=group[key];group[path.at(-1)]=value;
        if(path.join('.')==='environment.background.asset'){if(value&&group.type==='procedural')group.type='hdr';else if(!value&&group.type==='hdr')group.type='procedural';}
        if(path.join('.')==='environment.background.type'&&value==='procedural')group.asset='';
        try{
        const validated=sceneSettings(next);
        if(validated.environment.background.asset)await withProject(()=>projectResources.load(validated.environment.background.asset,{includeSky:validated.environment.background.type==='hdr',lighting:validated.environment.lighting}));
        const before=capture();session.settings=applySceneSettings(engine,validated,session.assets);record(before);historyButtons();
        }finally{refreshInspector();}
    }),()=>project.call('hdrAssets'),session.assets.get(session.settings.environment.background.asset)?.background,{
        choose:(choose,id)=>openAssetPicker(choose,id,'environmentFace'),
        create:action(async(name,faces)=>withProject(async()=>{
            const document=environmentCubeDocument({version:1,faces}),file=new Blob([JSON.stringify(document)],{type:'application/json'});
            if(!name.trim())throw Error('Cubemap name required');
            const item=await project.call('assetImport',{folder:assetBrowser.folder,name:name.trim()+'.env.json',file});
            await assetBrowser.refreshSelection();return item;
        }))});return;}
    if(selectedScene){transformInputs.length=0;const entry=selectedScene,form=$('inspector');renderAssetInspector(form,{id:entry.name,kind:'Escena',disk:!!project.current,bytes:entry.bytes??0,properties:{'Escena activa':entry.active?'✓':'—','Archivo de escena':project.current?'scenes/'+entry.name:undefined,'Modificado':entry.modified}});const button=document.createElement('button');button.type='button';button.dataset.icon='scene';button.textContent=t('Abrir escena');button.disabled=entry.active;button.onclick=action(()=>openSceneEntry(entry));form.append(button);return;}
    const form=$('inspector'),targets=selection;
    renderInspector(form,selected,{assets:session.assets,renderer:engine.renderer,change:action((fn,transformOnly)=>edit(fn,transformOnly,targets)),playback:action(fn=>{requireEditable(targets);fn();refreshInspector();}),onCameraChange:()=>{if(engine.camera!==viewCamera)editorView();},transformInputs,selection,clipboard:componentClipboard?.path===project.current?.path?componentClipboard:null,copyComponent:action(copyComponent),pasteComponent:action(pasteComponent),resetProperty:(wrap,input,run)=>bindPropertyReset(wrap,input,run,()=>editBlocked(targets)),cursor:session.cursor,cursorVisible:preferences.cursorVisible,cursorVisibilityEnabled:preferences.icons,onCursorVisibility:action(v=>applyPreferences({...preferences,cursorVisible:v})),inspectReference:action(inspectRenderReference),chooseModel:project.current?e=>openAssetPicker(e,null,'model'):null,chooseMesh:project.current?(e,id)=>openAssetPicker(e,id,'mesh'):null,chooseMaterial:project.current?openAssetPicker:null,chooseAudio:project.current?(e,id)=>openAssetPicker(e,id,'audio'):null,chooseScript:project.current?(e,id,index)=>openAssetPicker(e,id,'script',false,index):null,chooseActant:(e,id)=>openAssetPicker(e,id,'actant'),audioPlayback:action(async(e,command)=>{requireEditable([e]);if(command==='stop')engine.audio.stop(e);else await withProject(()=>projectResources.playAudio(e));})});
    if(blocked){const note=document.createElement('p');note.className='readonly';note.textContent=t('Edición bloqueada en la selección');form.prepend(note);for(const control of form.querySelectorAll('input,select,textarea,button')){control.disabled=true;control.title=note.textContent;}}
    observeInspectorPreviews(form);
}
function refresh(){
    if(!session.contains(selected))select(session.root,false);
    refreshTree();refreshScenes();refreshInspector();historyButtons();
}
function refreshTransform(force=false){for(const {input,read} of transformInputs){const n=read(),value=n===null?'':Number(n.toFixed(5));if(force)input.defaultValue=value;if(force||document.activeElement!==input)input.value=value;}}
function download(text,name,type,limit=JSON_LIMIT){const blob=new Blob([text],{type});if(blob.size>limit)throw Error('Archivo supera el límite de tamaño');const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return blob.size;}
function refreshModeButtons(){
    for(const b of document.querySelectorAll('[data-mode]')){
        const active=b.dataset.mode===gizmos.mode;
        b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));
        b.disabled=selected===session.cursor&&b.dataset.mode!=='translate';
    }
}
function setMode(mode){
    if(selected===session.cursor&&mode!=='translate')return;cancelPointer();
    gizmos.setMode(mode);refreshModeButtons();
    $('space').disabled=selection.size===1&&mode!=='translate';updateSpaceIcon();
    if(selection.size>1)status(t('Transformación de selección · ')+t(mode==='translate'?'Mover':mode==='rotate'?'Rotar':'Escalar'));else if(mode==='rotate'||mode==='scale')status(mode==='rotate'?'Rotación Euler local (orden XYZ)':'Escala local');
}
function updateSpaceIcon(){const local=selection.size===1&&gizmos.mode!=='translate'||gizmos.space==='local';const b=$('space');b.dataset.icon=local?'local':'global';b.setAttribute('aria-pressed',String(local));b.title=t(local?'Espacio local':'Espacio global');}
function changeSpace(){if(selection.size===1&&gizmos.mode!=='translate')return;cancelPointer();gizmos.setSpace(gizmos.space==='world'?'local':'world');updateSpaceIcon();}
function updatePivotButton(){const b=$('pivot'),active=gizmos.pivot==='active';b.disabled=selection.size<2;b.setAttribute('aria-pressed',String(active));b.title=t(active?'Pivote del actante activo':'Centro de selección');b.setAttribute('aria-label',b.title);}
function changePivot(){if(selection.size<2)return;cancelPointer();gizmos.setPivot(gizmos.pivot==='center'?'active':'center');updatePivotButton();}
function updateEditorFly(unscaled){
    if(!fly||busy||game||engine.camera!==viewCamera)return;
    const input=engine.input,held=code=>Number(input.isDown(code)),t=viewCamera.transform,d=flyDelta(yaw,pitch,{forward:held('KeyW')-held('KeyS'),right:held('KeyD')-held('KeyA'),up:held('KeyE')-held('KeyQ')},speed*(input.isDown('ShiftLeft')||input.isDown('ShiftRight')?3:1)*Math.min(.05,unscaled));
    if(d.some(Boolean))t.setPosition(...Array.from(t.position,(v,i)=>v+d[i]));
}
function finishFly(){const moved=!!fly;fly=null;if(moved)engine.unscaledSystems.delete(updateEditorFly);return moved;}
function cancelPointer(){const moved=finishFly();if(moved||viewportTimer!==null)flushViewport();if(dragPointer!==null){gizmos.cancel();dragPointer=null;dragState=null;refreshTransform(true);}gizmos.hover=null;previewQueue.kick();}
function bindViewport(){
    const input=engine.input; // input owns keyboard and pointer capture; editor owns authoring gestures.
    const local=ev=>{const rect=canvas.getBoundingClientRect();return [ev.clientX-rect.left,ev.clientY-rect.top];};
    canvas.addEventListener('contextmenu',ev=>ev.preventDefault());
    canvas.addEventListener('pointerdown',()=>{if(game)canvas.focus({preventScroll:true});});
    canvas.addEventListener('pointerdown',action(ev=>{
        canvas.focus({preventScroll:true});if(engine.camera!==viewCamera){editorView();return;}
        if(ev.button===2){if(dragPointer!==null)return;clearViewportTimer();fly={id:ev.pointerId,x:ev.clientX,y:ev.clientY};engine.unscaledSystems.add(updateEditorFly);ev.preventDefault();return;}
        if(ev.button!==0||fly||dragPointer!==null)return;
        const [x,y]=local(ev);
        // Capture once per gesture; no scene serialization while moving.
        if(gizmos.hit(x,y)){if(externalSelection()){inspectScene();refreshSceneSelection();refreshInspector();}requireEditable(selection);if(gizmos.begin(x,y)){try{dragState=capture();dragPointer=ev.pointerId;}catch(error){gizmos.cancel();throw error;}}else status("Transformación no disponible para esta selección",true);return;}
        const e=gizmos.pick(x,y);selectGesture(e??session.root,ev);
    }));
    canvas.addEventListener('pointermove',ev=>{
        if(game||busy||previewQueue.active||!project.current)return;
        if(fly?.id===ev.pointerId){if(!(ev.buttons&2)){finishFly();flushViewport();return;}const dx=ev.clientX-fly.x,dy=ev.clientY-fly.y;fly.x=ev.clientX;fly.y=ev.clientY;yaw+=dx*.003*preferences.sensitivity;pitch=Math.max(-1.54,Math.min(1.54,pitch+dy*.003*preferences.sensitivity));viewCamera.transform.setRotation(pitch,yaw,0);return;}
        if(dragPointer===ev.pointerId){if(gizmos.move(...local(ev),preferences.snap||ev.ctrlKey))refreshTransform();return;}
        if(dragPointer===null&&!fly)gizmos.move(...local(ev));
    });
    canvas.addEventListener('pointerup',action(ev=>{
        if(fly?.id===ev.pointerId){finishFly();flushViewport();}
        if(dragPointer===ev.pointerId){gizmos.end();dragPointer=null;const before=dragState;dragState=null;try{if(before)record(before);}catch(error){if(before){restore(before);refresh();}throw error;}refreshTransform(true);historyButtons();}
    }));
    for(const type of ['pointercancel','lostpointercapture'])canvas.addEventListener(type,ev=>{if(fly?.id===ev.pointerId||dragPointer===ev.pointerId)cancelPointer();});
    canvas.addEventListener('blur',cancelPointer);window.addEventListener('blur',cancelPointer);document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelPointer();else previewQueue.kick();});document.addEventListener('close',()=>previewQueue.kick(),true);
    // Preview captures use their own camera; wheel navigation only updates
    // editorViewport metadata, so a background preview must not swallow it.
    canvas.addEventListener('wheel',ev=>{ev.preventDefault();if(game||engine.camera!==viewCamera||busy||!project.current)return;if(fly){speed=Math.max(.1,Math.min(100, speed*Math.exp(-ev.deltaY*.002)));status(`${t('Velocidad de navegación')}: ${speed.toFixed(1)} m/s`);return;}const t=viewCamera.transform,f=flyAxes(yaw,pitch).forward,d=Math.max(-5,Math.min(5,-ev.deltaY*.012));t.setPosition(...Array.from(t.position,(v,i)=>v+f[i]*d));scheduleViewport();},{passive:false});
    document.addEventListener('keydown',ev=>{
        if(game||!$('actantContextMenu').hidden||!$('hierarchySearchOptions').hidden||!project.current||document.querySelector('dialog:modal')||layer!=='viewport'||busy||previewQueue.active||ev.repeat||ev.target.closest('#profilerDialog, #gameDestinationMenu')||/^(INPUT|SELECT|TEXTAREA)$/.test(ev.target.tagName)||ev.target.isContentEditable)return;
        if(ev.code==='Escape'){cancelPointer();if(engine.camera!==viewCamera)editorView();else if($('viewport').classList.contains('expanded'))toggleExpand();return;}
        if(fly||dragPointer!==null)return;
        const ctrl=ev.ctrlKey||ev.metaKey;
        if(ev.target.closest('#assetPanel,#sceneList')||externalSelection())return;
        if(ctrl&&ev.code==='KeyZ'){ev.preventDefault();$(ev.shiftKey?'redo':'undo').click();}
        else if(ctrl&&ev.code==='KeyY'){ev.preventDefault();$('redo').click();}
        else if(ctrl&&ev.code==='KeyC'&&selected!==session.root&&selected!==session.cursor&&!window.getSelection()?.toString()){ev.preventDefault();action(copyActant)();}
        else if(ctrl&&ev.code==='KeyV'&&selected!==session.cursor&&!sceneModelRoot(selected)&&actantClipboard?.path===project.current.path&&!window.getSelection()?.toString()){ev.preventDefault();action(pasteActant)();}
        else if(ctrl&&ev.code==='KeyD'){ev.preventDefault();$('duplicate').click();}
        else if(ev.code==='Delete'&&selected!==session.root){ev.preventDefault();$('remove').click();}
        else if(!ctrl&&ev.code==='KeyF'&&ev.target.closest('#tree')){ev.preventDefault();frameSelection();}
        else if(ev.target===canvas&&!ctrl){const mode={KeyW:'translate',KeyE:'rotate',KeyR:'scale'}[ev.code];if(mode)setMode(mode);else if(ev.code==='KeyX')changeSpace();else if(ev.code==='KeyP')changePivot();else if(ev.code==='KeyF')frameSelection();}
    });
}
function bindSplitters(){
    const root=$('viewport'),setters=[];
    for(const [id,side,otherId] of [['splitLeft','left','panelatributes'],['splitRight','right','panelactant']]){
        const el=$(id),panel=$(side==='left'?'panelactant':'panelatributes');let pointer=null;
        const set=requested=>{if(root.clientWidth<=620||root.classList.contains('expanded')||layer!=='viewport')return;const w=panelWidth(side,requested,root.clientWidth,$(otherId).clientWidth);root.style.setProperty('--'+side,w+'px');el.setAttribute('aria-valuenow',String(w));};
        setters.push(()=>set(panel.clientWidth));
        el.onpointerdown=ev=>{if(ev.button!==0)return;pointer=ev.pointerId;el.setPointerCapture(pointer);el.classList.add('dragging');ev.preventDefault();};
        el.onpointermove=ev=>{if(pointer!==ev.pointerId)return;const rect=root.getBoundingClientRect();set(side==='left'?ev.clientX-rect.left:rect.right-ev.clientX);};
        const end=()=>{pointer=null;el.classList.remove('dragging');};el.onpointerup=end;el.onpointercancel=end;el.onlostpointercapture=end;
        el.onkeydown=ev=>{if(!['ArrowLeft','ArrowRight'].includes(ev.key))return;ev.preventDefault();const sign=(ev.key==='ArrowRight'?1:-1)*(side==='left'?1:-1);set(panel.clientWidth+sign*12);};
    }
    const split=$('splitAssets'),center=$('centerWorkspace'),panel=$('assetPanel');let assetPointer=null;
    const setHeight=value=>{if(root.classList.contains('expanded'))return;const height=Math.max(120,Math.min(Math.max(120,center.clientHeight-160),value));center.style.setProperty('--asset-height',height+'px');split.setAttribute('aria-valuenow',String(height));};
    split.onpointerdown=ev=>{if(ev.button!==0)return;assetPointer=ev.pointerId;split.setPointerCapture(assetPointer);split.classList.add('dragging');ev.preventDefault();};
    split.onpointermove=ev=>{if(assetPointer===ev.pointerId)setHeight(center.getBoundingClientRect().bottom-ev.clientY);};
    const endAsset=()=>{assetPointer=null;split.classList.remove('dragging');};split.onpointerup=endAsset;split.onpointercancel=endAsset;split.onlostpointercapture=endAsset;
    split.onkeydown=ev=>{if(!['ArrowUp','ArrowDown'].includes(ev.key))return;ev.preventDefault();setHeight(panel.clientHeight+(ev.key==='ArrowUp'?12:-12));};
    const resize=()=>{for(const set of setters)set();};
    if(typeof ResizeObserver==='function')new ResizeObserver(resize).observe(root);else window.addEventListener('resize',resize);
}
let scriptEditor,sceneTextPending=null;
// Validate authored JSON against the actual codec and current renderer before
// allowing the text workspace to replace its disk source. No script execution.
async function validateTextSave(doc,source){
    const scene=/^scenes\/[^/]+\.json$/i.test(doc.filePath),prefab=doc.filePath.startsWith('assets/')&&isPrefabAsset(doc.filePath);
    if(!scene&&!prefab)return;
    const document=JSON.parse(source),resources=projectResources,retained=new Set(resources.loaded.keys());
    await withProject(async()=>{
        let root;
        try{
            if(prefab)prefabDocument(document);
            await resources.prepare(document);
            root=instantiateScene(engine,document,{assets:resources.assets});
            if(scene&&sceneModelRoot(root))throw Error('Scene root cannot be a native model');
        }finally{root?.destroy();engine.physics?.releaseDestroyed();resources.releaseExcept(retained);}
    });
}
async function reloadTextScene(){
    if(sceneTextPending!==project.current)return;
    await withProject(async()=>{await adoptProject(await project.openScene(project.current.scene));sceneTextPending=null;});
}
async function textSaved(doc,saved){
    if(!saved.changed)return;
    if(/^scenes\/[^/]+\.json$/i.test(doc.filePath)){
        const active=doc.filePath==='scenes/'+project.current.scene;
        if(active){sceneTextPending=project.current;await reloadTextScene();}
        else{project.current.scenes=await project.call('scenes');refreshScenes();}
        await refreshScriptLinks();return active;
    }else if(doc.filePath.startsWith('assets/')&&isPrefabAsset(doc.filePath))await refreshScriptLinks();
}
async function showScriptEditor(){
    const {ScriptEditor}=await import('./script-editor.js');
    if(layer!=='scripteditor')return;
    scriptEditor??=new ScriptEditor($('scripteditor'),{project,status,reportError,download,menu:$('menubar'),beforeSave:validateTextSave,onSaved:textSaved});
    await scriptEditor.show();
}
async function switchLayer(next){
    if(next===layer||scriptEditor?.saving)return;
    if(next==='viewport')await reloadTextScene();
    actantMenu.close();closeSearchOptions();cancelPointer();
    if(layer==='scripteditor')scriptEditor?.hide();
    if(layer==='viewport'){
        $('profilerDialog').close();
        engine.stop();
        for(const actant of engine.audio.active?.keys()??[])engine.audio.stop(actant);
    }
    layer=next;
    document.documentElement.classList.toggle('viewport-expanded',layer==='viewport'&&$('viewport').classList.contains('expanded'));
    for(const name of ['viewport','scripteditor','settings']){
        const root=$(name);root.hidden=root.inert=name!==layer;
    }
    for(const tab of document.querySelectorAll('.workspaces [data-layer]'))tab.classList.toggle('active',tab.dataset.layer===layer);
    updateWorkspaceMenu();
    if(layer==='viewport'){engine.startPreview();canvas.focus({preventScroll:true});}
    else if(layer==='scripteditor')await showScriptEditor();
}
async function openProjectScript(id){
    await switchLayer('scripteditor');
    if(layer==='scripteditor'&&scriptEditor)await scriptEditor.run(()=>scriptEditor.open(id));
}
function updateWorkspaceMenu(){
    for(const item of document.querySelectorAll('#menubar [data-workspace],#helpDialog [data-workspace]'))item.hidden=!item.dataset.workspace.split(' ').includes(layer);
    for(const menu of $('menubar').querySelectorAll('details[open]'))menu.open=false;
}
function bindLayers(){
    updateWorkspaceMenu();
    for(const b of document.querySelectorAll('[data-layer]'))b.onclick=action(()=>switchLayer(b.dataset.layer));
    window.addEventListener('beforeunload',ev=>{if(scriptEditor?.dirty){ev.preventDefault();ev.returnValue='';}});
}
function applyPreferences(next, {persist=true, resetSpeed=false}={}) {
    const previous=preferences,before=previous.language,oldCursor=previous.cursorVisible,oldIcons=previous.icons;preferences=normalizePreferences(next);
    if(before!==preferences.language||document.documentElement.lang!==preferences.language){setLanguage(preferences.language);for(const button of $('settingsGroups').children)button.textContent=t(button.dataset.groupLabel);assetBrowser?.render();if(session&&selected)refresh();}
    if(resetSpeed)speed=preferences.speed;
    const profileChanged=engine.renderer.resourcePolicy.plan.profile!==preferences.gameQuality;if(profileChanged)engine.setQuality(preferences.gameQuality);
    if(engine.clock.fps!==preferences.viewportFPS)engine.setFPS(preferences.viewportFPS);
    const viewportResolution=preferences.gameResolution==='auto'?null:preferences.gameResolution.split('x').map(Number);engine.renderer.setCanvasResolution(...(viewportResolution??[null,null]));
    engine.renderer.setResolutionScale(preferences.viewportScale);
    if(profileChanged||['viewportFPS','viewportAdaptive','viewportAdaptResolution','viewportAdaptShadows','viewportAdaptLOD','viewportAdaptPost','viewportMinScale','viewportScale'].some(k=>previous[k]!==preferences[k])||!persist)engine.quality.configure({enabled:preferences.viewportAdaptive&&preferences.gameQuality==='auto',targetFPS:adaptiveTargetFPS(preferences.viewportFPS),adaptResolution:preferences.viewportAdaptResolution,adaptShadows:preferences.viewportAdaptShadows,adaptLOD:preferences.viewportAdaptLOD,adaptPost:preferences.viewportAdaptPost,minResolutionScale:Math.min(preferences.viewportMinScale,preferences.viewportScale),lightStart:engine.quality.policy.level>=3});
    document.documentElement.dataset.theme=preferences.theme;
    document.documentElement.dataset.fontScale=preferences.fontScale;
    for(const key of ['grid','icons','snap']) {
        if(key!=='snap')gizmos[key]=preferences[key];
        $(key).setAttribute('aria-pressed',String(preferences[key]));
    }
    gizmos.cursorVisible=preferences.cursorVisible;
    for(const key of ['snapPosition','snapRotation','snapScale'])gizmos[key]=preferences[key];
    if((oldCursor!==preferences.cursorVisible||oldIcons!==preferences.icons)&&selected===session?.cursor)refreshInspector();
    $('viewStats').hidden=!preferences.stats;
    engine.renderer.profiler.interval=preferences.stats&&engine.renderer.profiler.supported?600:0;
    $('toggleStats').setAttribute('aria-pressed',String(preferences.stats));
    for(const [key,value] of Object.entries(preferences)) {
        const input=$('preferences').elements.namedItem(key);
        if(input.type==='checkbox')input.checked=value;else {if(input.tagName==='SELECT'&&['viewportFPS','gameResolution'].includes(key)){for(const option of [...input.options])if(option.dataset.custom)option.remove();if(![...input.options].some(o=>o.value===String(value))){const option=new Option(String(value),String(value));option.dataset.custom='true';input.add(option);}}input.value=value;}
    }
    $('preferences').elements.namedItem('cursorVisible').disabled=!preferences.icons;
    if(persist&&!writePreferences(storage,preferences))reportError(Error(t('No se pudo guardar la sesión en LocalStorage.')));
}
function bindPreferences(){
    const form=$('preferences');
    const {runtime,quality}=runtimeSettingsSchema,exportFields=$('exportForm').elements;
    for(const [select,descriptor] of [[form.elements.gameQuality,quality.quality],[exportFields.quality,quality.quality],[form.elements.viewportFPS,runtime.fps],[exportFields.fps,runtime.fps],[form.elements.gameResolution,quality.resolution],[exportFields.resolution,quality.resolution]]){
        select.replaceChildren(...(descriptor.options??runtimeChoices[descriptor===runtime.fps?'fps':'resolution']).map(value=>{
            const free=value===0||value==='auto'&&descriptor===quality.resolution;
            const option=new Option(free?t('Libre'):String(value).replace('x',' × '),String(value));
            if(free)option.dataset.i18n='Libre';return option;
        }));
    }
    for(const [key,d] of [['viewportScale',quality.resolutionScale],['viewportMinScale',quality.minResolutionScale]]){const input=form.elements[key];input.min=d.min;input.max=d.max;}
    form.onsubmit=ev=>ev.preventDefault();
    const groups=[...form.querySelectorAll('[data-settings-group]')],nav=$('settingsGroups');
    for(const group of groups){const b=document.createElement('button');b.type='button';b.textContent=t(group.dataset.settingsGroup);b.dataset.groupLabel=group.dataset.settingsGroup;b.onclick=()=>{for(const g of groups)g.hidden=g!==group;for(const tab of nav.children)tab.setAttribute('aria-pressed',String(tab===b));};nav.append(b);}
    nav.firstElementChild.click();
    form.onchange=action(ev=>{
        const input=ev.target;if(!Object.hasOwn(defaults,input.name))return;
        if(!input.checkValidity()){applyPreferences(preferences,{persist:false});return;}
        const value=input.type==='checkbox'?input.checked:input.type==='number'?input.valueAsNumber:input.name==='viewportFPS'?Number(input.value):input.value;
        applyPreferences({...preferences,[input.name]:value},{resetSpeed:input.name==='speed'});
    });
    $('toggleStats').onclick=action(()=>applyPreferences({...preferences,stats:!preferences.stats}));
    $('closeStats').onclick=action(()=>{applyPreferences({...preferences,stats:false});canvas.focus({preventScroll:true});});
    $('resetPreferences').onclick=action(()=>applyPreferences(defaults,{resetSpeed:true}));
    for(const key of ['grid','icons','snap'])$(key).onclick=action(()=>applyPreferences({...preferences,[key]:!preferences[key]}));
    // Local storage can be blocked by browser policy.
    preferences=readPreferences(storage);
    applyPreferences(preferences,{persist:false,resetSpeed:true});
}
// Device loss is terminal for this engine instance. Disk operations remain
// available, but never serialize the transient gameplay world.
function recoverySceneJSON(){
    if(!session||!project.current)throw Error('No hay escena para recuperar');
    return dragState?.json??snapshotJSON(session.document());
}
function bindBackups(){
    const dialog=$('backupDialog'),form=$('backupForm');
    async function refreshList(){
        const files=await project.call('sceneBackups'),select=form.elements.backup;select.replaceChildren();
        for(const file of files){const option=document.createElement('option');option.value=file.name;option.textContent=file.name+' · '+formatBytes(file.bytes);select.append(option);}
        $('recoverBackup').disabled=!files.length;
    }
    $('sceneBackups').onclick=action(async()=>{await project.writes;await refreshList();form.elements.name.value='Recovered.json';dialog.querySelector('.dialog-error').textContent='';dialog.showModal();});
    $('createBackup').onclick=action(()=>withProject(async()=>{
        await queueSceneSave(session.document());const result=await project.call('sceneBackup',{name:project.current.scene});await refreshList();status(t('Copia de escena creada')+' · '+result.name);
    }));
    form.onsubmit=ev=>{ev.preventDefault();return action(()=>withProject(async()=>{
        await project.writes;const name=form.elements.name.value;project.current.scenes=await project.call('sceneRecover',{backup:form.elements.backup.value,name});refreshScenes();dialog.close();status(t('Escena recuperada')+' · '+name);
    }))();};
    $('backupCancel').onclick=()=>{if(!busy)dialog.close();};dialog.addEventListener('cancel',ev=>{if(busy)ev.preventDefault();});
}
function bindRecovery(){
    const dialog=$('deviceLossDialog');
    const recover=()=>download(recoverySceneJSON(),project.current.scene,'application/json',SCENE_LIMIT);
    $('downloadRecovery').onclick=()=>{try{recover();}catch(error){reportError(error);}};
    $('retryRecoverySave').onclick=async()=>{
        if(busy||actionDepth||!project.current){reportError(Error(t('Hay una operación en curso')));return;}
        busy=true;$('retryRecoverySave').disabled=true;
        try{
            await project.writes;
            if(game){if(project.unsaved)throw Error('Gameplay checkpoint is not saved');}
            else await queueSceneSave(recoverySceneJSON(),{serialized:true});
            status(t('Guardado')+' · '+project.current.scene);
        }catch(error){reportError(error);}finally{busy=false;$('retryRecoverySave').disabled=false;}
    };
    $('reloadEditor').onclick=async()=>{
        if(busy||actionDepth){reportError(Error(t('Hay una operación en curso')));return;}
        await project.writes;
        if(project.unsaved){reportError(Error(t('Guardá la escena antes de recargar')));return;}
        window.location.reload();
    };
    dialog.addEventListener('cancel',ev=>ev.preventDefault());
}
function handleEngineError(error){
    reportError(error);
    if(!engine.deviceLoss)return;
    clearViewportTimer();previewQueue.cancel()?.catch(console.error);
    const dialog=$('deviceLossDialog');
    $('downloadRecovery').disabled=$('retryRecoverySave').disabled=!project.current;
    if(!dialog.open)dialog.showModal();
    dialog.querySelector('.dialog-error').textContent=error.message??String(error);
}
function bindGameExport(){
    const dialog=$('exportDialog'),form=$('exportForm'),fields=form.elements;
    const prefabPanel=$('runtimePrefabChoices'),prefabFilter=$('runtimePrefabFilter'),prefabRows=new VirtualRows(prefabPanel);
    let prefabs=[],selection=new Set();
    const count=()=>{$('runtimePrefabCount').textContent=t('Seleccionados')+': '+selection.size;};
    function renderPrefabs(){
        const query=prefabFilter.value.trim().toLowerCase();
        prefabRows.set(prefabs.filter(({id,path})=>path.toLowerCase().includes(query)||id.includes(query)),{rowRem:2,render:({id,path})=>{
            const row=document.createElement('button');row.type='button';row.textContent=row.title=path;row.setAttribute('aria-pressed',String(selection.has(id)));
            row.onclick=()=>{if(selection.has(id))selection.delete(id);else selection.add(id);row.setAttribute('aria-pressed',String(selection.has(id)));count();};
            return row;
        }});count();
    }
    prefabFilter.oninput=()=>{prefabPanel.scrollTop=0;renderPrefabs();};
    dialog.addEventListener('close',()=>{prefabs=[];selection.clear();renderPrefabs();});
    $('exportGame').onclick=action(async()=>{
        await project.writes;
        if(project.unsaved)throw Error(t('Guardá la escena antes de exportar'));
        const scenes=await project.call('scenes');prefabs=await project.call('prefabAssets');
        selection=new Set(project.current.info.runtimePrefabs??[]);fields.deferPrefabs.checked=project.current.info.deferRuntimePrefabs===true;prefabFilter.value='';prefabPanel.scrollTop=0;renderPrefabs();
        fields.name.value='Game';fields.trustedScripts.checked=false;fields.startScene.replaceChildren();fields.scenes.replaceChildren();
        for(const entry of scenes){
            for(const select of [fields.startScene,fields.scenes]){const option=document.createElement('option');option.value=option.textContent=entry.name;option.selected=select===fields.scenes||entry.name===project.current.info.startScene;select.append(option);}
        }
        fields.startScene.value=project.current.info.startScene;const resolution=project.current.info.gameSettings.resolution?.join('x')??'auto';for(const option of [...fields.resolution.options])if(option.dataset.custom)option.remove();if(![...fields.resolution.options].some(option=>option.value===resolution)){const option=new Option(resolution.replace('x',' × '),resolution);option.dataset.custom='true';fields.resolution.add(option);}fields.resolution.value=resolution;fields.quality.value=project.current.info.gameSettings.quality;for(const option of [...fields.fps.options])if(option.dataset.custom)option.remove();const fps=String(project.current.info.gameSettings.fps);if(![...fields.fps.options].some(option=>option.value===fps)){const option=new Option(fps,fps);option.dataset.custom='true';fields.fps.add(option);}fields.fps.value=fps;for(const field of [fields.quality,fields.fps,fields.resolution])field.disabled=true;
        dialog.querySelector('.dialog-error').textContent='';dialog.showModal();
    });
    const selectedPrefabs=()=>[...selection];
    $('saveRuntimePrefabs').onclick=action(async()=>{await project.saveSettings({runtimePrefabs:selectedPrefabs(),deferRuntimePrefabs:fields.deferPrefabs.checked});status(t('Prefabs de ejecución guardados'));});
    $('exportCancel').onclick=()=>dialog.close();
    form.onsubmit=ev=>{ev.preventDefault();return action(async()=>{
        const data={name:fields.name.value,trustedScripts:fields.trustedScripts.checked,startScene:fields.startScene.value,prefabs:selectedPrefabs(),scenes:Array.from(fields.scenes.selectedOptions,option=>option.value),settings:{deferPrefabs:fields.deferPrefabs.checked,touch:fields.touch.checked}};
        await withProject(async()=>{
            await project.writes;if(project.unsaved)throw Error(t('Guardá la escena antes de exportar'));
            $('exportConfirm').disabled=$('exportCancel').disabled=true;
            try{const result=await project.call('gameExport',data);dialog.close();status(t('Juego exportado')+' · '+result.path);}
            finally{$('exportConfirm').disabled=$('exportCancel').disabled=false;}
        });
    })();};
    dialog.addEventListener('cancel',ev=>{if(busy)ev.preventDefault();});
}
function bindGameInterface(){
    const dialog=$('gameInterfaceDialog'),panel=$('hudFields'),preview=$('hudPreview'),select=$('hudSelect'),layoutForm=$('touchFields');
    let draft=[],layout,overlay=null,serial=0;
    const number=(parent,label,obj,key,min,max,step)=>{const input=document.createElement('input');input.type='number';input.min=min;input.max=max;input.step=step;input.value=obj[key];input.required=true;input.oninput=()=>obj[key]=input.valueAsNumber;labelControl(parent,label,input);};
    const options=(parent,label,obj,key,values,change)=>{const input=selectControl(document,values.map(v=>[v,t(v)]),obj[key]);input.onchange=()=>{obj[key]=input.value;change?.();};labelControl(parent,label,input);};
    function render(id=select.value){
        select.replaceChildren();for(const widget of draft){const option=document.createElement('option');option.value=widget.id;option.textContent=widget.id+' · '+widget.type;select.append(option);}
        if(draft.some(w=>w.id===id))select.value=id;
        panel.replaceChildren();const item=draft.find(w=>w.id===select.value);$('hudRemove').disabled=!item;$('hudAdd').disabled=draft.length>=32;if(!item)return;
        options(panel,t('Tipo'),item,'type',hudTypes,()=>render(item.id));
        const input=document.createElement('input');input.maxLength=256;input.value=item.text;input.oninput=()=>item.text=input.value;labelControl(panel,t('Texto'),input);
        options(panel,t('Anclaje'),item,'anchor',hudAnchors);
        number(panel,'X (0–1)',item,'x',0,1,.01);number(panel,'Y (0–1)',item,'y',0,1,.01);number(panel,t('Ancho (0–1)'),item,'width',.05,1,.01);
        if(item.type==='progress')number(panel,t('Progreso'),item,'value',0,1,.01);
        if(item.type==='button')options(panel,t('Acción'),item,'action',hudActions);
        if(item.type==='image'){const button=document.createElement('button');button.type='button';button.textContent=item.asset||t('Elegir textura…');button.onclick=()=>openAssetPicker((id,path)=>{if(!dialog.open||!draft.includes(item))return;if(!textureMime(path)||textureMime(path)==='image/ktx2')throw Error('HUD requires a raster image');item.asset=id;render(item.id);},item.asset,'texture');labelControl(panel,t('Imagen'),button);}
    }
    function showPreview(){const widgets=gameHUD(draft),config=touchLayout(layout);overlay?.dispose();overlay=mountGameHUD(preview,widgets,{interactive:false,resolveImage:(id,signal)=>hudImage(projectResources.read,id,signal),onError:reportError});preview.style.setProperty('--move-end',config.moveEnd*100+'%');preview.style.setProperty('--jump-start',config.jumpStart*100+'%');preview.style.setProperty('--jump-top',config.jumpTop*100+'%');}
    $('gameInterface').onclick=action(()=>{draft=gameHUD(project.current.info.hud).map(w=>({asset:'',action:'event',value:0,...w}));layout=touchLayout(project.current.info.touchLayout);layoutForm.replaceChildren();for(const [key,label,min,max,step] of [['moveEnd','Mover hasta X',.15,.75,.01],['jumpStart','Salto desde X',.15,.95,.01],['jumpTop','Salto desde Y',.25,.95,.01],['radius','Radio del joystick (px)',12,128,1]])number(layoutForm,t(label),layout,key,min,max,step);render();dialog.showModal();showPreview();});
    select.onchange=()=>render();$('hudAdd').onclick=()=>{if(draft.length>=32)return;let id;do{id='widget-'+(++serial);}while(draft.some(w=>w.id===id));draft.push({id,type:'text',text:'Texto',anchor:'top-left',x:.04,y:.04,width:.3,action:'event',value:0,asset:''});render(id);};
    $('hudRemove').onclick=()=>{draft=draft.filter(w=>w.id!==select.value);render();};$('hudRefresh').onclick=action(showPreview);
    $('hudCancel').onclick=()=>{if(!busy)dialog.close();};dialog.addEventListener('cancel',ev=>{if(busy)ev.preventDefault();});dialog.onclose=()=>{overlay?.dispose();overlay=null;draft=[];layout=null;panel.replaceChildren();layoutForm.replaceChildren();select.replaceChildren();};
    $('hudForm').onsubmit=ev=>{ev.preventDefault();return action(()=>withProject(async()=>{await project.saveSettings({hud:gameHUD(draft),touchLayout:touchLayout(layout)});dialog.close();status('Interfaz de juego guardada');}))();};
}
function bindMenus(){
    bindGameExport();bindRecovery();bindBackups();bindGameInterface();
    const bar=$('menubar'),menus=[...bar.querySelectorAll('details')];
    const close=except=>{for(const menu of menus)if(menu!==except)menu.open=false;};
    for(const menu of menus)menu.addEventListener('toggle',()=>{if(menu.open)close(menu);});
    bar.addEventListener('click',ev=>{
        const button=ev.target.closest('button,a');if(!button)return;
        close();
        if(button.hidden||button.disabled)return;
        if(button.dataset.command)$(button.dataset.command).click();
        else if(button.dataset.scriptCommand&&layer==='scripteditor')scriptEditor?.command(button.dataset.scriptCommand);
    });
    document.addEventListener('pointerdown',ev=>{if(!bar.contains(ev.target))close();});
    document.addEventListener('keydown',ev=>{if(ev.key==='Escape')close();});
    $('openScene').onclick=()=> $('open').click();
    $('unifiedLab').onclick=()=>window.open('./audits/unified-update.html','_blank','noopener');$('help').onclick=()=>$('helpDialog').showModal();$('profiler').onclick=$('refreshProfiler').onclick=action(showProfiler);$('cpuProfileCapture').onclick=action(toggleCpuProfile);
}
// Explicit samples only. Heap is browser-reported (when available); other
// categories are logical counters, not additive physical RAM measurements.
function memoryReport(){
    return {...engine.memoryReport(),editor:{residentAssets:projectResources?.loaded.size??0,
        undoStates:undo.length,redoStates:redo.length,historyJSONChars:[...undo,...redo].reduce((n,state)=>n+state.json.length,0),
        thumbnailEntries:assetBrowser.previews.size,thumbnailRGBABytesEstimate:[...assetBrowser.previews.values()].reduce((n,c)=>n+(c?c.width*c.height*4:0),0),pendingWrites:project.pendingWrites}};
}
function renderCpuProfile(report){
    const panel=$('cpuProfileReport'),button=$('cpuProfileCapture'),profile=engine.renderer.cpuProfiler;panel.replaceChildren();
    button.disabled=!profile;button.textContent=t(profile?.enabled?'Detener registro CPU':'Iniciar registro CPU');
    if(!report?.enabled)return;
    renderAssetProperties(panel,'Registro CPU',{'Muestras':report.samples,'Capacidad':report.capacity,'Buffer CPU':formatBytes(report.bufferBytes)});
    const metrics=Object.fromEntries(Object.entries(report.metrics).filter(([key])=>key!=='rafCallbacks').map(([key,m])=>[key,[m.p50,m.p95,m.p99,m.max].map(v=>v==null?'—':v.toFixed(3)).join(' / ')]));
    renderAssetProperties(panel,'CPU P50 / P95 / P99 / Máx · ms',metrics);
}
function toggleCpuProfile(){
    if(layer!=='viewport')return;
    const profile=engine.renderer.cpuProfiler;if(!profile)return;
    if(profile.enabled){const report=profile.report();profile.configure(false);renderCpuProfile(report);}
    else{profile.configure(true);$('profilerDialog').close();}
}
const availableBytes=n=>Number.isFinite(n)?formatBytes(n):'—';

async function showProfiler(){
    if(layer!=='viewport')return;
    const wasOpen=$('profilerDialog').open;
    busy=true;
    try{
        const r=engine.renderer,s={...r.stats},memory=engine.memoryReport(),frame=engine.frameTimeMs;
        const geometry=await r.measureGeometry?.()??r.geometryMetrics;
        const stat=$('profilerReport');stat.replaceChildren();
        const value=n=>Number.isFinite(n)?n:'—';
        renderAssetProperties(stat,'Render',{'Frame · ms':value(frame),'CPU envío · ms':value(s.cpuSubmitMs),'GPU · última muestra · ms':value(s.gpuTiming?.gpuMs),'Draw calls':value(s.drawCalls),'Instancias registradas':value(geometry?.registeredInstances??s.instances),'Instancias visibles':value(geometry?.visibleInstances),'Triángulos enviados':value(geometry?.submittedTriangles),'Frustum rechazados':value(geometry?.frustumRejected),'Oclusión rechazados':value(geometry?.occlusionRejected),'Instancias por LOD':geometry?.lodInstances?.join(' / ')??'—','Impostores':value(geometry?.impostorInstances)});
        if(s.gpuTiming?.passes)renderAssetProperties(stat,'GPU · ms',s.gpuTiming.passes);
        const pipeline=engine.framePipelineReport();
        renderAssetProperties(stat,'Pipeline',{'Límite de envíos':pipeline.limit,'Envíos pendientes':pipeline.inFlight,'Presentaciones omitidas por cola':pipeline.skipped,'Omitidas por recuperación CPU':pipeline.cpuRecoverySkips,'Notificación GPU media · ms':value(pipeline.fenceMeanMs),'Callbacks del navegador':pipeline.rafCallbacks,'Presentaciones omitidas por límite FPS':pipeline.pacingSkips});
        renderAssetProperties(stat,'Memoria',{'Heap JS':availableBytes(memory.heap?.usedBytes),'GPU contabilizada':availableBytes(memory.gpuTrackedBytes),'Pico GPU contabilizado':availableBytes(memory.gpuTrackedPeakBytes),'Fuentes CPU de textura':availableBytes(memory.textureSourceBytes),'Fuentes KTX2 en disco':availableBytes(memory.textureDiskSourceBytes),'Lectura KTX2 pendiente':availableBytes(memory.textureDiskPendingBytes),'Pico lectura KTX2':availableBytes(memory.textureDiskPeakPendingBytes),'Texturas GPU':availableBytes(memory.textureGPUBytes),'Fuentes de geometría':availableBytes(memory.staticGeometrySourceBytes),'Fuentes de terreno':availableBytes(memory.terrainSourceBytes),'Recursos residentes':projectResources?.loaded.size??0});
        const inventory=r.resources.inventory();console.info('Editor GPU inventory JSON '+JSON.stringify(inventory));
        renderAssetProperties(stat,'GPU · inventario contabilizado',Object.fromEntries(Object.entries(inventory.categories).map(([key,n])=>[key,availableBytes(n)])));
        renderAssetProperties(stat,'GPU · recursos',Object.fromEntries(inventory.byResource.map((g,i)=>[`${g.label} · ${i+1}`,availableBytes(g.bytes)])));
        const pages=engine.staticStreaming?.report(),chunks=engine.visualStreaming?.report();
        if(pages&&chunks)renderAssetProperties(stat,'Streaming',{'Páginas residentes':pages.residentPages,'Chunks residentes':chunks.residentChunks,'Chunks pendientes':chunks.pendingChunks,'Geometría de páginas':availableBytes(pages.geometryBytes),'Geometría de chunks':availableBytes(chunks.geometryBytes)});
        renderCpuProfile(r.cpuProfiler?.report());
        if(!wasOpen&&!$('profilerDialog').open)$('profilerDialog').show();
    }finally{busy=false;}
}
async function auditEditor(){
    busy=true;cancelPointer();applyViewFilters(false);status('Ejecutando auditoría…');
    const version=$('engineVersion').textContent,adapter=engine.adapter?.info?.description??null;
    try{
        const memoryBefore=memoryReport();console.info('Editor memory JSON '+JSON.stringify(memoryBefore));
        console.info('Editor frame pipeline JSON '+JSON.stringify(engine.framePipelineReport()));
        // Unlock audio before waiting on model jobs, while the user's gesture is recent.
        const audio=await auditAudio(),{auditInput}=await import('./audits/input-smoke.js'),input=auditInput();
        const {auditUnifiedUpdate}=await import('./audits/unified-update-audit.js'),unifiedUpdate=auditUnifiedUpdate();
        let result;try{await Promise.all([...projectResources.loaded.values()].map(item=>item.model?.lodReady));const {runEditorAudit}=await import('./audit.js');result=await runEditorAudit(engine,session,gizmos,viewCamera);}catch(error){result={passed:false,error:error.message??String(error)};}
        const passed=result.passed&&audio.passed&&input.passed&&unifiedUpdate.passed;
        console.info('Editor native audit JSON '+JSON.stringify({version,adapter,...result,audio,input,unifiedUpdate,passed,memoryBefore,memoryReport:memoryReport()}));
        console.info('Editor audit summary JSON '+JSON.stringify({version,passed,unifiedUpdate:unifiedUpdate.passed,stress:unifiedUpdate.stress?.passed,audio:audio.passed,input:input.passed,framePipeline:engine.framePipelineReport()}));
        status(passed?'Auditoría de editor aprobada':'Auditoría de editor fallida',!passed);
    }catch(error){console.error('Editor native audit JSON '+JSON.stringify({version,adapter,passed:false,error:error.message??String(error),memoryReport:memoryReport()}));throw error;}
    finally{applyViewFilters();busy=false;}
}
function toggleExpand(){
    cancelPointer();const expanded=$('viewport').classList.toggle('expanded');document.documentElement.classList.toggle('viewport-expanded',expanded&&layer==='viewport');
    for(const b of [$('expandView'),$('expandGameView')]){b.dataset.icon=expanded?'collapse':'expand';b.setAttribute('aria-pressed',String(expanded));b.title=t(expanded?'Restaurar viewport':'Expandir viewport');b.setAttribute('aria-label',b.title);}
}
// Disk import is explicit, sequential and independent of GPU resource creation.
function importReady(){
    if(!project.current||game)return false;
    if(busy){status('Hay una operación en curso',true);return false;}
    if(engine.disposed||engine.deviceLoss){reportError(engine.deviceLoss??Error('Editor cerrado'));return false;}
    return true;
}
async function importFiles(files){
    if(!files.length||!importReady())return;
    const folder=assetBrowser.folder,results=[],panel=$('assetPanel');
    panel.inert=true;
    let refreshed=false;const trace=memoryTrace(engine,'asset-import');
    try{await withProject(async()=>{
        for(const file of files){
            status(`${t('Importando assets')} · ${results.length+1}/${files.length} · ${file.name}`);
            const start=performance.now();
            try{
                if(file.size>ASSET_LIMIT)throw Error(`${t('Asset supera el límite de tamaño')} (${ASSET_LIMIT/1048576} MiB)`);
                const target=await project.call('assetImportTarget',{folder,name:file.name});
                let item;
                if(target&&/\.glb$/i.test(file.name)){
                    item=await reimportModel(target.id,file.name,file,true);if(!item)throw Error('Reimportación cancelada');
                }else if(target&&textureMime(file.name)){
                    const bytes=new Uint8Array(await file.arrayBuffer());
                    await projectResources.refreshTexture(target.id,session,{file:{path:target.path,bytes},save:()=>project.call('textureReplace',{id:target.id,name:file.name,file})});
                    item={...target,reimported:true};previewDone.clear();
                }else item=await project.call('assetImport',{folder,name:file.name,file});
                let pages=null;
                if(/\.png$/i.test(file.name)){
                    const header=new DataView(await file.slice(0,24).arrayBuffer());
                    if(header.byteLength===24&&header.getUint32(0)===0x89504e47){
                        const width=header.getUint32(16),height=header.getUint32(20),r=engine.renderer,policy=r.resourcePolicy;
                        const limit=r.device.limits.maxTextureDimension2D;
                        if(width>limit||height>limit||width*height*4>policy.decodedImportBudget()||width*height*4/3>policy.plan.textureBudget){
                            try{pages=await project.call('texturePagePrepare',{id:item.id,maxDecodedBytes:policy.decodedImportBudget()});}
                            catch(error){pages={error:String(error.message??error)};console.warn('Texture pages:',file.name,pages.error);}
                        }
                    }
                }
                results.push({name:file.name,bytes:file.size,id:item.id,...(item.folder?{folder:item.folder,path:item.path,counts:item.counts,extractedBytes:item.extractedBytes}:{}),...(pages?{pages}:{}),...(item.reimported?{reimported:true}:{}),passed:true,ms:performance.now()-start});
            }catch(error){results.push({name:file.name,bytes:file.size,passed:false,error:error.message??String(error),ms:performance.now()-start});}
        }
        refreshed=await assetBrowser.refresh();
        for(const result of results)if(result.passed&&result.folder){
            try{for(const item of await project.assets(result.folder))if(isPreview3D(item))warmAssets.set(item.assetId,item);}
            catch(error){console.warn('Preview warmup:',error.message);}
        }
    });}finally{panel.inert=false;trace.mark('asset-import-finished');console.info('Editor texture memory timeline JSON '+JSON.stringify(trace.finish()));}
    const failed=results.filter(item=>!item.passed),passed=results.length-failed.length;
    const message=`${t('Assets importados')}: ${passed}/${files.length}`;
    console.info('Editor asset import JSON '+JSON.stringify({version:$('engineVersion').textContent,folder,results,refreshed,passed:!failed.length&&refreshed}));
    if(failed.length||!refreshed){
        const details=[message,...failed.map(item=>`${item.name}: ${item.error}`),...(!refreshed?[t('No se pudo actualizar el panel de assets')]:[])].join('\n');
        $('importErrors').textContent=details;$('importDialog').showModal();status(details,true);
    }else status(message);
}
// Play always runs the isolated Worker package. The authored World is never
// used as a gameplay checkpoint or mutated by project scripts.
const gameStatus={loading:'Cargando juego…',playing:'Juego en ejecución',paused:'Juego en pausa',error:'Error en el juego; consultá el viewport',stopping:'Deteniendo juego…'};
function gameUI(){
    const state=game?.state??'editing',active=!!game,toolbar=$('toolbargame'),entering=active&&toolbar.hidden;
    if(entering){actantMenu?.close();closeSearchOptions();$('profilerDialog').close();$('gameDestinationMenu').hidePopover();for(const menu of document.querySelectorAll('#menubar details[open]'))menu.open=false;}
    if(toolbar.hidden===active){
        if(project.current)for(const el of document.querySelectorAll('body > header, #panelactant, #panelatributes, #assetPanel'))el.inert=active;
        $('toolbarEdit').hidden=$('toolbarEdit').inert=active;
        toolbar.hidden=toolbar.inert=!active;
        $('gamePlay').disabled=active;
    }
    $('gameResume').disabled=$('gameStep').disabled=$('gameInspect').disabled=state!=='paused';
    $('gamePause').disabled=state!=='playing';
    $('gameStop').disabled=!active||state==='stopping';
    $('viewport').dataset.game=state;document.body.classList.toggle('game-active',active);
    $('gameState').textContent=active?t(gameStatus[state]):'';if(!active||entering)$('gameQualityStatus').textContent='';
    if(entering)$('gameStop').focus({preventScroll:true});
}
function previewCommand(command){
    if(game?.state==='playing'||game?.state==='paused')game.frame.contentWindow.postMessage({type:'xe-preview-command',command},game.origin);
}
async function playPackagedGame(destination,popup=null){
    cancelPointer();busy=true;let preview,stopped=false;
    try{
        await project.writes;
        if(project.unsaved)throw Error(t('Guardá la escena antes de jugar'));
        if(![...engine.world.query('camera')].some(c=>session.contains(c.actant)))throw Error('La escena necesita una cámara activa');
        // No authored code is evaluated in the editor origin. The same package
        // builder used for export stages the saved scene and its dependencies.
        preview=await project.call('gamePreview',{startScene:project.current.scene,scenes:[project.current.scene],trustedScripts:true});
        if(destination==='tab'){
            if(!popup||popup.closed)throw Error('La pestaña de juego se cerró');
            popup.location.replace(preview.url+'?preview=1');status('Juego abierto en nueva pestaña');return;
        }
        engine.stop();stopped=true;for(const actant of engine.audio.active.keys())engine.audio.stop(actant);
        const frame=document.createElement('iframe');frame.id='gamePreviewFrame';frame.title='Xactora Game';
        frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-pointer-lock');
        frame.setAttribute('allow','cross-origin-isolated; autoplay; fullscreen');
        game={preview,frame,origin:new URL(preview.url).origin,state:'loading'};
        frame.src=preview.url+'?preview=1&embedded=1';canvas.parentElement.append(frame);gameUI();status(gameStatus.loading);
    }catch(error){
        popup?.close();if(preview)await project.call('gamePreviewClose',{id:preview.id}).catch(console.error);
        if(stopped){game?.frame?.remove();game=null;gameUI();engine.startPreview();}throw error;
    }finally{busy=false;}
}
async function stopGame(){
    if(!game)return;
    const {preview,frame}=game;game.state='stopping';gameUI();frame.remove();
    try{await project.call('gamePreviewClose',{id:preview.id});}
    finally{game=null;gameUI();engine.startPreview();$('gamePlay').focus({preventScroll:true});status('Edición restaurada');}
}
const playDestination=()=>document.querySelector('#gameDestinationMenu input:checked').value;
function bindViewportPanels(){
    const stats=$('viewStats'),profiler=$('profilerDialog'),menu=$('gameDestinationMenu'),destination=$('gameDestination');
    bindFloatingDrag(stats,stats,stats.parentElement);
    stats.ondblclick=ev=>{if(!ev.target.closest('button'))stats.toggleAttribute('data-compact');};
    bindFloatingDrag(profiler,$('profilerHeader'));
    menu.addEventListener('toggle',()=>{
        if(!menu.matches(':popover-open'))return;
        const rect=destination.getBoundingClientRect();
        menu.style.left=Math.max(0,Math.min(rect.left,innerWidth-menu.offsetWidth))+'px';
        menu.style.top=(rect.bottom+menu.offsetHeight<=innerHeight?rect.bottom:Math.max(0,rect.top-menu.offsetHeight))+'px';
    });
    for(const input of menu.querySelectorAll('input'))input.onclick=()=>{menu.hidePopover();destination.focus();};
    window.addEventListener('resize',()=>{if(menu.matches(':popover-open'))menu.hidePopover();});
}
function bind(){
    bindViewportPanels();
    window.addEventListener('message',event=>{
        if(!game||game.state==='stopping'||event.source!==game.frame.contentWindow||event.origin!==game.origin)return;
        if(event.data?.type==='xe-preview-quality'){const {profile,scale,shadowSize}=event.data;if(qualityProfiles.includes(profile)&&Number.isFinite(scale)&&scale>=.25&&scale<=1&&Number.isInteger(shadowSize)&&shadowSize>=0&&shadowSize<=16384)$('gameQualityStatus').textContent=`${profile} · ${Math.round(scale*100)}% · ${shadowSize?shadowSize+'²':'—'}`;return;}
        if(event.data?.type!=='xe-preview-state')return;
        const state=event.data.state;
        if(!['playing','paused','error'].includes(state))return;
        if(game.state!==state){game.state=state;gameUI();if(state==='playing'&&document.hasFocus()){game.frame.focus({preventScroll:true});if(document.activeElement===game.frame)previewCommand('focus');}}
        const detail=state==='error'&&typeof event.data.error==='string'?event.data.error.slice(0,4096):'';
        status(detail?gameStatus[state]+': '+detail:gameStatus[state],state==='error');
    });
    $('gamePlay').onclick=()=>{
        if(game||busy||actionDepth||!project.current||engine.disposed||engine.deviceLoss)return;
        const destination=playDestination();let popup=null;
        if(destination==='tab'){
            popup=window.open('about:blank','_blank');if(!popup){reportError(Error('El navegador bloqueó la nueva pestaña'));return;}
            popup.opener=null;
        }
        return action(()=>playPackagedGame(destination,popup))();
    };$('gameStop').onclick=action(stopGame,true);
    for(const [id,command] of [['gameResume','play'],['gamePause','pause'],['gameStep','step'],['gameInspect','inspect']])$(id).onclick=action(()=>previewCommand(command),true);
    $('expandGameView').onclick=action(toggleExpand,true);
    gameUI();
    $('inspector').onsubmit=ev=>ev.preventDefault();$('filter').oninput=refreshTree;
    for(const tab of document.querySelectorAll('[data-tree-tab]'))tab.onclick=()=>{actantMenu.close();closeSearchOptions();for(const b of document.querySelectorAll('[data-tree-tab]')){const active=b===tab;b.setAttribute('aria-pressed',String(active));$(b.dataset.treeTab).hidden=!active;}};
    $('addScene').onclick=action(createProjectScene);$('expandView').onclick=action(toggleExpand);
    $('savePrefab').onclick=action(savePrefab);
    $('updatePrefab').onclick=()=>openAssetPicker(selected,null,'prefab');
    $('duplicate').onclick=action(()=>edit(()=>select(selectedRoots().map(e=>session.duplicate(e)),false)));$('remove').onclick=action(()=>edit(()=>{editorView();const parents=selectedRoots().map(e=>session.remove(e));select(parents.at(-1),false);}));
    $('new').onclick=action(createProjectScene);
    $('save').onclick=action(async()=>{await withProject(()=>queueSceneSave(session.document()));refreshScenes();status(t('Guardado')+' · '+project.current.scene);});
    $('open').onchange=action(async ev=>{const file=ev.target.files[0];ev.target.value='';if(!file)return;if(file.size>SCENE_LIMIT)throw Error('Escena supera 8 MiB');requireEditable([session.root]);busy=true;try{const text=await file.text(),document=JSON.parse(text);if(projectResources)await projectResources.prepare(document);edit(()=>restore({json:text}),false,[session.root]);loadViewport(document.editorViewport);lastViewport=null;flushViewport();status('Escena cargada · formato v1/v2 compatible');}finally{busy=false;}});
    $('undo').onclick=action(()=>historyMove(undo,redo));$('redo').onclick=action(()=>historyMove(redo,undo));
    for(const b of document.querySelectorAll('[data-mode]'))b.onclick=action(()=>setMode(b.dataset.mode));$('space').onclick=action(changeSpace);$('pivot').onclick=action(changePivot);
    $('frame').onclick=action(frameSelection);$('resetView').onclick=action(()=>resetView());$('preview').onclick=action(()=>{if(externalSelection()||!selected.active||!selected.getComponent('camera')?.enabled)throw Error('Cámara inactiva');cancelPointer();gizmos.enabled=false;engine.camera=selected;$('preview').setAttribute('aria-pressed','true');status('Previsualización de cámara');});
    $('newProject').onclick=action(()=>showProjectDialog('create'));$('openProject').onclick=action(()=>showProjectDialog('open'));
    $('projectCreateMode').onclick=()=>{if(!busy)showProjectDialog('create');};$('projectOpenMode').onclick=()=>{if(!busy)showProjectDialog('open');};
    $('projectCancel').onclick=()=>{if(project.current&&!busy)$('projectDialog').close();};
    $('projectDialog').addEventListener('cancel',ev=>{if(!project.current||busy)ev.preventDefault();});
    $('projectForm').onsubmit=async ev=>{ev.preventDefault();if(game||busy)return;const f=ev.target.elements,base=f.base.value.trim(),name=f.name.value.trim(),path=f.path.value.trim();
        if(scriptEditor&&!scriptEditor.canReplace())return;
        if(!absoluteProjectInput(projectMode==='create'?base:path,projectBase)){status('Ingresá una ruta absoluta completa del proyecto o carpeta base.',true);return;}
        $('projectConfirm').disabled=true;try{await withProject(async()=>{
            if(project.current&&sceneTextPending!==project.current)await queueSceneSave(session.document());
            let result;if(projectMode==='create'){const document=freshDocument('Main',true);result=await project.create(base,name,document);}else result=await project.open(path);
            const persisted=await adoptProject(result);sceneTextPending=null;await assetBrowser.setDisk(folder=>project.assets(folder),reportError);$('projectDialog').close();unlockProject();status(persisted?'Proyecto listo':'No se pudo guardar la sesión en LocalStorage.',!persisted);
        });}catch(error){if(error.code==='PROJECT_EXISTS'&&projectMode==='create'){showProjectDialog('open');f.path.value=error.projectPath;status('La carpeta ya existe. Abrí el proyecto o elegí otro nombre; no se sobrescribió nada.',true);}else reportError(error);}finally{$('projectConfirm').disabled=false;}
    };
    $('newAsset').disabled=true;$('newAsset').onclick=action(()=>{$('assetForm').reset();$('assetDialog').querySelector('.dialog-error').textContent='';$('assetDialog').showModal();});$('assetCancel').onclick=()=>$('assetDialog').close();
    $('assetForm').onsubmit=ev=>{ev.preventDefault();return action(async ev=>{const f=ev.target.elements;await withProject(async()=>{await project.createAsset(assetBrowser.folder,f.kind.value,f.name.value.trim());await assetBrowser.refresh();$('assetDialog').close();refreshInspector();});})(ev);};
    const picker=$('assetFiles');
    $('importAssets').disabled=false;
    $('importAssets').onclick=()=>{
        if(!importReady())return;
        // Keep native file picker activation synchronous with the trusted click.
        try{if(typeof picker.showPicker==='function')picker.showPicker();else picker.click();}
        catch(error){reportError(error);}
    };
    picker.onchange=()=>{const files=[...picker.files];picker.value='';importFiles(files).catch(reportError);};
    const assetPanel=$('assetPanel');
    assetPanel.addEventListener('dragover',ev=>{if(ev.dataTransfer?.types.includes('Files')){ev.preventDefault();ev.dataTransfer.dropEffect=busy?'none':'copy';}});
    assetPanel.addEventListener('drop',ev=>{if(ev.dataTransfer?.types.includes('Files')){ev.preventDefault();importFiles([...ev.dataTransfer.files]).catch(reportError);}});
    canvas.addEventListener('dragover',ev=>{if(ev.dataTransfer?.types.includes('application/x-webgpu-asset')){ev.preventDefault();ev.dataTransfer.dropEffect='copy';}});
    canvas.addEventListener('drop',action(async ev=>{const id=ev.dataTransfer?.getData('application/x-webgpu-asset');if(!id)return;ev.preventDefault();await placeAsset(id);}));
    const propertyDropKind=ev=>{
        if(game||busy||externalSelection())return null;
        const button=ev.target.closest('[data-material-id],[data-mesh-id],[data-audio-id],[data-script-id]');
        if(!button||button.disabled)return null;
        const kind=button.hasAttribute('data-mesh-id')?(ev.dataTransfer?.types.includes('application/x-webgpu-meshdescriptor')?'meshdescriptor':'model'):button.hasAttribute('data-material-id')?'material':button.hasAttribute('data-audio-id')?'audio':'script';
        return ev.dataTransfer?.types.includes('application/x-webgpu-'+kind)?kind:null;
    };
    $('inspector').addEventListener('dragover',ev=>{if(propertyDropKind(ev)){ev.preventDefault();ev.dataTransfer.dropEffect='copy';}});
    $('inspector').addEventListener('drop',ev=>{
        const kind=propertyDropKind(ev);if(!kind)return;
        ev.preventDefault();const id=ev.dataTransfer.getData('application/x-webgpu-'+kind);if(id)openAssetPicker(selected,id,kind,true);
    });
    $('refreshAssets').onclick=action(async()=>{await assetBrowser.refresh();await refreshScriptSearch();});
    $('assets').addEventListener('click',ev=>{if(ev.target.closest('.asset-item,.asset-columns,button,input'))return;$('assets').focus({preventScroll:true});action(()=>{assetBrowser.clear();if(inspectorContext==='asset'){inspectScene();refreshInspector();}})();});
    $('tree').addEventListener('click',ev=>{if(!ev.target.closest('.tree-row,button,input'))action(()=>select(session.root))();});
    $('assetPanel').oncontextmenu=ev=>{if(!project.current||game||busy)return;const row=ev.target.closest('.asset-item');if(row){const item=assetBrowser.items.find(a=>a.assetId&&a.assetId===row.dataset.assetId);if(item){if(!assetBrowser.selectedIds.has(item.id))row.click();else if(inspectorContext!=='asset')assetSelectionChanged();openAssetContext(item,ev,$('assets').querySelector(`[data-asset-id="${item.assetId}"]`));}}else if(!ev.target.closest('input,button,nav'))$('newAsset').click();};
    $('hierarchy').oncontextmenu=action(ev=>{if(ev.target.closest('.hierarchy-tools,#hierarchySearchOptions'))return;ev.preventDefault();select(session.root);openPrimitiveMenu(ev);});
    const primitive=$('primitiveMenu');actantMenu=new ContextMenu($('actantContextMenu'));
    primitive.onclick=action(()=>{if(primitive.getAttribute('aria-expanded')==='true'){actantMenu.close(true);return;}const r=primitive.getBoundingClientRect();openPrimitiveMenu({clientX:r.left,clientY:r.bottom},true);});bindHierarchySearch();
    openAssetPicker=bindAssetPicker();$('audit').onclick=action(auditEditor);bindViewport();bindSplitters();bindLayers();bindPreferences();bindMenus();
}
async function main(){
    engine=await xactoraengine.create(canvas,{bakingLights:'off'});engine.onError=handleEngineError;
    try{
        const r=engine.renderer,assets=createBuiltinAssets(r);
        builtinAssets=assets;session=new SceneSession(engine,assets,{cursor:true});defaultScene();starter=JSON.stringify(session.snapshot());
        viewCamera=engine.createActant('Editor camera');viewCamera.addComponent('camera',{fov:60,near:.05,far:2000});
        gizmos=await Gizmos.create(r);gizmos.root=session.root;gizmos.cursor=session.cursor;resetView();select(session.root);bind();
        assetBrowser=new AssetBrowser($('assetPanel'),assets,r,(id,ev)=>{if(game||busy||!project.current||engine.disposed||engine.deviceLoss)return;assetBrowser.select(id,ev);assetSelectionChanged();},(id,options)=>projectResources.previewTexture(id,options));
        assetBrowser.onOpenScript=action(openProjectScript);
        assetBrowser.beforeNavigate=()=>{retryPreview=null;interactivePreviewKey=null;};
        assetBrowser.onPreviewInvalidated=ids=>{if(ids==null)previewDone.clear();else for(const id of ids)previewDone.delete(id);previewSources=[];
            for(const row of $('inspector').querySelectorAll('[data-render-preview]'))if(ids==null||ids.has(row.dataset.thumbnailId)){row.querySelector('canvas')?.remove();delete row.dataset.previewFailed;}
            queueMicrotask(scheduleInspectorPreviews);
        };
        assetBrowser.onPreviewVisible=id=>{
            if(game||layer!=='viewport'||!project.current||previewDone.get(id)===false||previewQueue.active?.id===id||(previewQueue.pending.get(id)?.priority??0)>=1)return;
            const asset=assetBrowser.items.find(item=>item.assetId===id);
            if(isPreview3D(asset))requestPreview(asset,1).then(()=>scheduleFolderPreviews(true),()=>{if(previewDone.has(id))scheduleFolderPreviews(true);});
        };
        assetBrowser.onNavigate=hadSelection=>{
            if(hadSelection&&inspectorContext==='asset'&&!activeAsset()){inspectScene();refreshInspector();}
            scheduleFolderPreviews();
        };
        await withProject(initializeProjects);
        const statFields=['statFPS','statDraws','statQuality','statGPU','statCPU','statFrame','statVRAM','statHeap'].map($);
        const ms=value=>Number.isFinite(value)?value.toFixed(2)+' ms':'—';
        let last=0;engine.frameSystems.add(()=>{const now=performance.now();if(!preferences.stats||layer!=='viewport'||now-last<250)return;last=now;const s=r.stats,frame=engine.frameTimeMs;const values=[frame>0?Math.round(1000/frame):'—',s.drawCalls??'—',`${r.resourcePolicy.plan.profile} · ${Math.round(engine.quality.report().effectiveScale*100)}%`,ms(s.gpuTiming&&now-s.gpuTiming.timestamp<=2500?s.gpuMs:null),ms(s.cpuSubmitMs),ms(frame>0?frame:null),availableBytes(r.resources.bytes),availableBytes(globalThis.performance?.memory?.usedJSHeapSize)];for(let i=0;i<values.length;i++){const value=String(values[i]);if(statFields[i].textContent!==value)statFields[i].textContent=value;}});
        window.addEventListener('beforeunload',ev=>{if(!engine.deviceLoss&&!game&&project.current&&(fly||viewportTimer!==null||lastViewport===null))flushViewport();if(project.pendingWrites||project.unsaved||(!engine.deviceLoss&&!game&&project.current&&lastViewport===null)){ev.preventDefault();ev.returnValue='';}});
        window.addEventListener('pagehide',ev=>{if(!ev.persisted){const draining=previewQueue.cancel();Promise.resolve(draining).catch(()=>{}).then(()=>engine.dispose()).catch(console.error);}});
    }catch(error){await engine.dispose();throw error;}
}
main().catch(error=>{status(error.message??String(error),true);console.error(error);});
