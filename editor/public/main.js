import {migrateSceneMetadata} from './scene-metadata.js';
import {engineAPI} from './engine-api.js';
import {EditorGizmos} from './editor-gizmos.js';
const {openProjectGame,xactoraengine,sceneSettings,materialDocument,materialSnapshot,isMaterialAsset,textureMime,assetBytes,runtimeFieldValue,environmentCubeDocument,isEnvironmentFaceAsset,isAudioAsset,hudImage,cameraViewTarget,viewAngles,flyAxes,splatModelMatrix,isGaussianSplatAsset}=engineAPI;
import {ASSET_LIMIT,JSON_LIMIT,SCENE_LIMIT,ProjectSession,projectRequest,openProjectKTXWriter,readProject,writeProject} from './projects.js';
import {snapshotJSON,renderSceneSettings,renderProjectRuntimeSettings} from './scenes.js';
import {componentSection} from './fields.js';
import {ScriptEditor} from './script-editor.js';
import {EffectsEditor} from './effects-editor.js';
import {field,renderComponents,renderComponentAdd,componentDefaults,patchComponents} from './inspector.js';
import {splatInteriorPose,flipSplatZ,viewportDefaults,viewportDocument,readViewportPose,newDocument,nodeDocument,insertNode,removeBranch,reparent,duplicateBranch,groupSiblings,transformKeys,gestureTarget,branchPrefab,insertPrefab,reorderSibling,branchMarked,textValidationDocument,validateTextSession,cursorPosition,viewportCursorId,cursorSpawnPosition} from './authoring.js';
import {renderMaterialFields} from './material.js';
import {VirtualRows} from './virtual-rows.js';
import {previewTexture} from './texture-preview.js';
import {isPrefabAsset} from './scenes.js';
import {panelWidth,bindFloatingDrag} from './navigation.js';
import {hierarchyItems,setHierarchyLabel,formatBytes,properties,actionButton,projectFields,insertPrimitive,subassetProperties} from './panel-tools.js';
import {ContextMenu} from './context-menu.js';
import {readPreferences,writePreferences,normalizePreferences,defaults as preferenceDefaults} from './preferences.js';
import {renderPreferences} from './preferences-panel.js';
import {setLanguage,t} from './i18n.js';
import {openGameInterface} from './game-interface.js';
import {mountRasterPreview,renderProfiler,configureViewportLayout,applyViewportQuality,geometryStatDisplay} from './visual-tools.js';
import {captureAssetPreview} from './asset-preview.js';
import {planSceneEdit,hierarchyChanged,sameValue} from './scene-edits.js';
import {projectBrowser} from './project-browser.js';

const $=id=>document.getElementById(id),canvas=$('sceneCanvas'),inspector=$('inspector'),tree=$('tree');
// Version is supplied by the engine server, which reads package.json.
// Never keep a separate editor version or silently display a stale value.
async function showEngineVersion(){
    const response=await fetch('/__engine/version',{cache:'no-store'});
    if(!response.ok)throw Error('No se pudo consultar la versión del motor');
    const {version}=await response.json();
    if(typeof version!=='string'||!/^\d+\.\d+\.\d+$/.test(version))throw Error('Versión del motor inválida');
    document.title=`Xactora Engine · Editor ${version}`;
    $('helpDialog').querySelector('h2').textContent=`Xactora Engine ${version}`;
    $('engineVersion').textContent=`Xactora Engine ${version}`;
    $('engineVersion').title=`Xactora Engine ${version}`;
}
void showEngineVersion().catch(error=>{
    console.error(error);
    $('engineVersion').textContent='Versión del motor no disponible';
    $('status').classList.add('error');
});

const project=new ProjectSession(undefined,saving=>{$('savingIndicator').hidden=!saving;});
const viewportId=crypto.randomUUID(),cursorId=viewportCursorId(viewportId);
let game=null,gizmos=null,authored=null,staged=null,selected=null,view=structuredClone(viewportDefaults),busy=false,dirty=false,folder='',assetItems=[],assetSelection=null,scenePanel=false;
const treeRows=new VirtualRows(tree),assetRows=new VirtualRows($('assets')),sceneRows=new VirtualRows($('sceneList')),selection=new Set();
const locked=new Set(),hiddenBranches=new Set();let branchClipboard=null,treeAnchor=null,previewCamera=false;
const collapsed=new Set(),assetSelected=new Set();let collapseRevision=0,assetAnchor=null,inspectorAbort=null,scriptNames=new Map();
const menu=new ContextMenu($('panelContextMenu'));
let prefs=readPreferences(localStorage);
let viewportTimer=null,viewportPending=false,viewportResumePending=false;
let gizmoMode='translate',gizmoSpace='world',gizmoPivot='center';
function applyPreferences(){
    setLanguage(prefs.language);
    document.documentElement.dataset.theme=prefs.theme;
    document.documentElement.dataset.fontScale=prefs.fontScale;
    for(const key of ['grid','icons']){
        $(key).setAttribute('aria-pressed',String(prefs[key]));
        if(gizmos)gizmos[key]=prefs[key];
    }
    if(gizmos)gizmos.cursorVisible=prefs.cursorVisible;
    $('viewStats').hidden=!prefs.stats;
    $('snap').setAttribute('aria-pressed',String(prefs.snap));
    if(gizmos){
        for(const key of ['snapPosition','snapRotation','snapScale'])gizmos[key]=prefs[key];
        const profiler=gizmos.renderer.profiler;
        profiler.interval=prefs.stats&&profiler.supported?600:0;
        const renderer=gizmos.renderer;
        if(prefs.stats&&!renderer.geometryMetricsInterval){
            statsSession=null;
            for(const id of ['statTriangles','statMeshDraws','statRejected','statLODInstances','statLODSaved','statImpostors','statImpostorSaved'])$(id).textContent='—';
            $('statTriangles').removeAttribute('title');
        }
        renderer.geometryMetricsInterval=prefs.stats?600:0;
    }
}
function setPreferences(patch){prefs=normalizePreferences({...prefs,...patch});writePreferences(localStorage,prefs);applyPreferences();}
function applyVisibility(engine){engine.renderer.setRenderFilter(hiddenBranches.size?actant=>{for(let e=actant;e;e=e.parent)if(hiddenBranches.has(e.guid))return false;return true;}:null);}
async function configurePreference(key,value){
    const before=prefs;setPreferences({[key]:value});
    try{if(game)await replace(authored);}
    catch(e){prefs=before;writePreferences(localStorage,prefs);applyPreferences();throw e;}
}
const undo=[],redo=[];let historyChars=0,componentClipboard=null;
const MAX_HISTORY_CHARS=2*1024*1024,MAX_HISTORY=32;
const status=message=>{$('status').textContent=$('status').title=message;$('status').classList.remove('error');};
function error(e){console.error(e);status(String(e?.message??e));$('status').classList.add('error');}
function notice(message,state='loading'){$('viewportNoticeText').textContent=message;$('viewportNotice').dataset.state=state;$('viewportNotice').hidden=!message;}
function controls(){
    for(const el of document.querySelectorAll('[data-scene]'))el.disabled=!game;
    for(const el of document.querySelectorAll('[data-project]'))el.disabled=!project.current;
    $('gamePlay').disabled=!game||!project.current;$('gameStop').disabled=!playTab;
    $('undo').disabled=!game||!undo.length;$('redo').disabled=!game||!redo.length;
    for(const id of ['duplicate','remove'])$(id).disabled=!game||!selected||selection.has(authored?.root)||selected===authored?.root;
    $('frame').disabled=!game||!selected||previewCamera;
    $('preview').disabled=!game;
    $('space').disabled=!gizmos||(selection.size<2&&gizmoMode!=='translate');
    $('pivot').disabled=!gizmos||selection.size<2;
    $('copyBranch').disabled=!selected||selected===authored?.root;
    $('pasteBranch').disabled=!branchClipboard||!game;
    $('profiler').disabled=!game;
    $('cursor').disabled=!game||previewCamera;
    for(const b of document.querySelectorAll('[data-mode]'))b.disabled=!game||scenePanel==='cursor'&&b.dataset.mode!=='translate';
    // Availability is stable during a short commit. Inert prevents interaction
    // without toggling the disabled opacity of every toolbar button.
    for(const el of [document.querySelector('header'),$('toolbarEdit'),$('panelactant'),$('assetPanel'),inspector])el.inert=busy;
    $('effectseditor').inert=busy||$('effectseditor').hidden;
    if(busy)menu.close();
    else if(viewportResumePending)queueMicrotask(resumePendingViewport);
}
async function run(fn,{refresh=false,refreshOnError=false}={}){
    if(busy||scriptEditor.saving)return false;busy=true;controls();
    let ok=false;try{await fn();ok=true;return true;}catch(e){error(e);return false;}finally{busy=false;controls();if((refresh||refreshOnError&&!ok)&&authored)renderInspector();}
}
function showDeviceRecovery(){
    const dialog=$('deviceRecovery'),save=$('recoverGpuSave'),error=$('gpuRecoveryError');
    if(dialog.open)return;
    error.textContent='';
    save.disabled=!project.current;
    save.onclick=async()=>{
        save.disabled=true;
        error.textContent='';
        try{
            if(authored&&project.current){
                await project.save(snapshotJSON(authored),{serialized:true});
                await project.writes;
            }
            location.reload();
        }catch(e){
            error.textContent=e.message;
            save.disabled=!project.current;
        }
    };
    const downloadScene=$('recoverGpuDownload');
    downloadScene.disabled=!authored;
    downloadScene.onclick=()=>{if(authored)download(snapshotJSON(authored),'scene-recovery.json');};
    dialog.showModal();
}
function download(content,name,type='application/json'){
    const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
// Text workspace uses the same loader and validation as visual authoring.
async function stopUnavailableScene(e){try{await game?.dispose();}finally{game=null;gizmos=null;notice('Reabrí el proyecto para recuperar la escena','error');controls();}throw e;}
async function validateTextSave(doc,source){
    const kind=/^scenes\/[^/]+\.json$/i.test(doc.filePath)?'scene':doc.filePath.startsWith('assets/')&&isPrefabAsset(doc.filePath)?'prefab':null;
    if(!kind)return;if(!game||game.running||doc.project!==project.current?.path)throw Error('La edición textual requiere una sesión pausada del proyecto');
    const candidate=textValidationDocument(kind,source),previous=previewCamera;busy=true;controls();
    try{await refreshView();await validateTextSession(game,candidate,authored,(next)=>{staged=next;previewCamera=next===authored?previous:false;});}
    catch(e){if(e instanceof AggregateError)await stopUnavailableScene(e);throw e;}
    finally{staged=null;previewCamera=previous;busy=false;controls();syncSelection();}
}
async function textSaved(doc,saved){
    if(!project.current||!saved.changed)return false;
    const active=doc.filePath==='scenes/'+project.current.scene;
    if(/^scenes\/[^/]+\.json$/i.test(doc.filePath)){
        if(active){
            try{
                const next=await project.openScene(project.current.scene);
                previewCamera=false;
                $('preview').setAttribute('aria-pressed','false');
                view=structuredClone(next.document.metadata?.editorViewport??view);
                staged=next.document;
                await game.load('authoring.json');
                authored=next.document;
                treeCache=null;
                project.adopt(next);
                dirty=false;
                resetHistory();
                selection.clear();
                selected=null;
                locked.clear();
                hiddenBranches.clear();
                applyVisibility(game.engine);
                renderTree();
                renderInspector();
                syncSelection();
            }catch(e){
                await stopUnavailableScene(Error('Escena guardada en disco; no se pudo reabrir: '+e.message,{cause:e}));
            }finally{staged=null;}
        }
        else project.current.scenes=await project.call('scenes');renderScenes();
    }
    scriptNames=new Map((await project.call('scriptAssets')).map(a=>[a.id,a.path]));renderTree();return active;
}
const scriptEditor=new ScriptEditor($('scripteditor'),{project,status,reportError:error,download,menu:$('menubar'),beforeSave:validateTextSave,onSaved:textSaved});
const effectsEditor=new EffectsEditor($('effectseditor'),{run,apply:async(type,component)=>{
    const id=selected;
    if(!id||!authored?.entities[id]||authored.entities[id].model)throw Error('Select an authored Actant first');
    await showViewport();
    await structural(doc=>{doc.entities[id].components[type]=component;});
}});
async function showEffects(){
    if(!game||effectsEditor.game)return;if(viewportPending)await persist();
    scriptEditor.hide();$('scripteditor').hidden=true;$('scripteditor').inert=true;
    await game.pause();$('viewport').hidden=true;$('viewport').inert=true;
    for(const e of document.querySelectorAll('[data-script-command],[data-scene-menu]'))e.hidden=true;
    const node=authored?.entities[selected],type=node?.components.volumeEffect?'volumeEffect':node?.components.particleSystem?'particleSystem':null;
    try{await effectsEditor.show({quality:project.current?.info.gameSettings?.quality??'balanced',type,component:node?.components[type],canApply:!!node&&!node.model});}
    catch(e){await showViewport();throw e;}
}
async function showScripts(){
    if(!project.current)return;
    await effectsEditor.hide();
    if(viewportPending)await persist();
    $('viewport').hidden=true;
    $('viewport').inert=true;
    $('scripteditor').hidden=false;
    $('scripteditor').inert=false;
    await game?.pause();
    for(const e of document.querySelectorAll('[data-script-command]'))e.hidden=false;
    for(const e of document.querySelectorAll('[data-scene-menu]'))e.hidden=true;
    await scriptEditor.show();
}
async function showViewport(){
    await effectsEditor.hide();
    scriptEditor.hide();
    $('scripteditor').hidden=true;
    $('scripteditor').inert=true;
    $('viewport').hidden=false;
    $('viewport').inert=false;
    for(const e of document.querySelectorAll('[data-script-command]'))e.hidden=true;
    for(const e of document.querySelectorAll('[data-scene-menu]'))e.hidden=false;
    if(game&&!game.running&&!document.hidden)await game.play();
}
function resetHistory(){undo.length=redo.length=0;historyChars=0;}
function remember(previous){
    for(const entry of redo)historyChars-=entry.length;redo.length=0;
    if(previous.length>MAX_HISTORY_CHARS){resetHistory();return;}
    undo.push(previous);historyChars+=previous.length;
    while(undo.length>MAX_HISTORY||historyChars>MAX_HISTORY_CHARS)historyChars-=undo.shift().length;
}
function projectSource(path,doc,settings){
    const request=(op,data,signal)=>projectRequest(op,{project:path,...data},signal);
    const cache=(id,slot)=>({
        readRange:async(key,signal,{maxBytes,verification,scratch,...range})=>{const result=await request('textureCacheRead',{id,slot,key,maxBytes,range,scratch},signal);return result.bytes?result:null;},
        write:(key,bytes,signal)=>request('textureCacheWrite',{id,slot,key,file:new Blob([bytes])},signal),
        ...(typeof navigator.storage?.getDirectory==='function'?{positionalWrites:true,openWriter:(key,signal,size)=>openProjectKTXWriter(signal,size,file=>request('textureCacheWrite',{id,slot,key,file},signal))}:{}),
        ...(slot==='image'?{preparePages:(maxDecodedBytes,signal)=>request('texturePagePrepare',{id,maxDecodedBytes},signal)}:{})
    });
    return {manifest:{version:2,scenes:['authoring.json'],startScene:'authoring.json',assets:Object.fromEntries((doc.assets??[]).map(a=>[a.id,a.path])),modelLinks:{},settings:{...settings,touch:false}},
        readScene:async()=>viewportDocument(staged??authored,view,viewportId,prefs,previewCamera),
        readAsset:(id,maxBytes,signal,options)=>request('assetRead',{id,maxBytes:Math.min(maxBytes,ASSET_LIMIT),...options},signal),
        modelLinks:(id,signal)=>request('modelLinks',{id},signal),
        lodMode:doc.settings?.rendering?.geometryLOD?.mode??'auto',
        lodProfile:engineAPI.resolveGeometryLODProfile(doc.settings?.rendering?.geometryLOD, {profile:settings?.quality??'auto'}),
        lodProvider:{
            read:async({id,meshIndex,identity,signal})=>{
                const result=await request('lodCacheRead',{id,meshIndex,profile:identity.profile},signal);
                window.dispatchEvent(new CustomEvent('xactora-lod-status',{detail:{id,status:result.bytes?'Cached':'Cooking...'}}));
                return result.bytes;
            },
            write:async({id,meshIndex,identity,bytes,signal})=>{
                await request('lodCacheWrite',{id,meshIndex,profile:identity.profile,file:new Blob([bytes])},signal);
                window.dispatchEvent(new CustomEvent('xactora-lod-status',{detail:{id,status:'Cached'}}));
            }
        },textureCache:cache};
}
async function newGame(path,doc,settings={}){
    const source=path?projectSource(path,doc,settings):{manifest:{version:2,scenes:['authoring.json'],startScene:'authoring.json',assets:{},modelLinks:{},settings:{touch:false}},readScene:async()=>viewportDocument(staged??authored,view,viewportId,prefs,previewCamera),readAsset:async()=>{throw Error('El demo no usa archivos externos');}};
    thumbnailAbort?.abort();thumbnailJobs=[];await game?.dispose();game=null;gizmos=null;statsSession=null;
    staged=doc;
    configureViewportLayout(canvas,source.manifest.settings.resolution??null);
    try{
        game=await openProjectGame(canvas,null,{source,systems:{scripts:false,physics:false,animation:false,audio:false},createEngine:async(canvas,options)=>{
            const engine=await xactoraengine.create(canvas,{...options,floatingOrigin:false});
            try{
                gizmos=await EditorGizmos.create(engine.renderer);
                gizmos.root=engine.root;
                gizmos.pickFilter=a=>a.guid===cursorId||!!authoredPickId(a);
                gizmos.setMode(gizmoMode);
                gizmos.setSpace(gizmoSpace);
                gizmos.setPivot(gizmoPivot);
                gizmos.grid=$('grid').getAttribute('aria-pressed')==='true';
                gizmos.icons=$('icons').getAttribute('aria-pressed')==='true';
                engine.unscaledSystems.add(stats);
                applyPreferences();
                return engine;
            }catch(e){await engine.dispose();throw e;}
        },onError:e=>{error(e);notice(String(e.message??e),'error');if(game?.engine.deviceLoss)showDeviceRecovery();}});
        await game.waitForPresentation();authored=doc;applyVisibility(game.engine);syncSelection();await game.play();
    }finally{staged=null;}
}
async function refreshView(authoritative=true){
    if(!game||previewCamera)return;
    const camera=game.engine.world.guids.get(viewportId);if(!camera)return;
    if(authoritative&&viewportPending&&!document.hidden){try{view=await readViewportPose(game,viewportId);return;}catch(e){if(!document.hidden)throw e;}}
    // Persist the visible viewport pose, including when Play makes the tab hidden.
    const matrix=camera.transform.update(),position=Array.from(matrix.subarray(12,15)),{pitch,yaw}=viewAngles(position,cameraViewTarget(camera,matrix));
    if([...position,pitch,yaw].every(Number.isFinite))view={position,rotation:[pitch,yaw,0]};
}
function clearViewportTimer(){if(viewportTimer!==null)clearTimeout(viewportTimer);viewportTimer=null;}
function scheduleViewportSave(){
    if(!game||!project.current||previewCamera)return;
    viewportPending=true;clearViewportTimer();viewportTimer=setTimeout(()=>{viewportTimer=null;void saveViewport().catch(error);},250);
}
async function saveViewport(){
    if(!viewportPending||!game||!project.current||previewCamera||document.hidden||document.pointerLockElement===canvas)return;
    if(busy||scriptEditor.saving){scheduleViewportSave();return;}
    // Persist the visible camera after navigation, without locking the inspector
    // or adding a Worker round trip. Explicit scene saves can query the Worker.
    const doc=authored,current=project.current,activeGame=game;
    await refreshView(false);
    if(busy||doc!==authored||current!==project.current||activeGame!==game){if(current===project.current&&activeGame===game)scheduleViewportSave();return;}
    const pose=structuredClone(view),previous=doc.metadata?.editorViewport;viewportPending=false;
    if(sameValue(previous,pose))return;
    (doc.metadata??={}).editorViewport=pose;
    try{await project.save(undefined,{editorViewport:pose});}
    catch(e){if(authored===doc&&project.current===current&&doc.metadata.editorViewport===pose){if(previous===undefined)delete doc.metadata.editorViewport;else doc.metadata.editorViewport=previous;viewportPending=true;}throw e;}
}
async function persist(){
    if(!authored||!project.current)return;
    clearViewportTimer();await refreshView();
    (authored.metadata??={}).editorViewport=structuredClone(view);
    viewportPending=false;
    try{
        await project.save(snapshotJSON(authored),{serialized:true});
    }catch(e){viewportPending=true;throw e;}
    dirty=false;
    renderScenes();
    status('Escena guardada');
}
async function replace(next,nextView=null,{refresh=true}={}){
    if(!game)throw Error('No hay motor activo');
    const previous=authored;await refreshView();const previousView=view;if(nextView)view=structuredClone(nextView);staged=next;notice('Actualizando escena…','updating');
    try{await game.load('authoring.json');await game.waitForPresentation();authored=next;if(!game.running&&!document.hidden)await game.play();notice('');}
    catch(e){
        staged=previous;
        authored=previous;
        view=previousView;
        try{
            await game.load('authoring.json');
            if(!game.running&&!document.hidden)await game.play();
            applyVisibility(game.engine);
            syncSelection();
            notice('');
        }catch(recovery){
            notice('No se pudo restaurar la escena','error');
            throw new AggregateError([e,recovery],'Error de escena y restauración');
        }
        throw e;
    }
    finally{staged=null;}
    if(!authored.entities[selected])selected=null;applyVisibility(game.engine);if(refresh){treeCache=null;syncSelection();renderTree();renderInspector();}
}
// One authoring commit path for inspector changes and history. Unsupported
// component/topology edits still go through the actual validated loader.
async function applyDocumentEdit(next){
    const plan=planSceneEdit(authored,next,cursorId);
    if(plan.kind==='none')return false;
    if(plan.kind==='graphics')game.engine.applySceneGraphics(plan.before,plan.after);
    else if(plan.kind==='transforms')await commitPose(plan.entries,next);
    else await replace(next,null,{refresh:false});
    authored=next;return true;
}
function refreshEditedScene(treeChanged=true){
    for(const marks of [locked,hiddenBranches,collapsed,selection])for(const id of marks)if(!authored.entities[id])marks.delete(id);
    if(!authored.entities[selected])selected=null;
    if(treeChanged){treeCache=null;renderTree();}
    renderInspector();
    syncSelection();
}
async function structural(mutate){
    const previous = snapshotJSON(authored);
    const draft = structuredClone(authored);
    const choice = mutate(draft);
    const next = engineAPI.normalizeSceneComponentDefaults(draft);
    if(locked.size)for(const [id,node] of Object.entries(authored.entities))if(branchMarked(authored,id,locked)&&node!==next.entities[id]&&!sameValue(node,next.entities[id]))throw Error('Edición bloqueada en la jerarquía');
    const treeChanged=hierarchyChanged(authored,next);
    if(!await applyDocumentEdit(next))return;
    remember(previous);
    dirty=true;
    if(typeof choice==='string'&&authored.entities[choice]){
        selected=choice;
        selection.clear();
        selection.add(choice);
        for(let p=authored.entities[choice].parent;p!==null;p=authored.entities[p].parent)collapsed.delete(p);
        collapseRevision++;
        scenePanel=false;
        assetSelection=null;
        clearAssetSelection();
    }
    refreshEditedScene(treeChanged||typeof choice==='string');await persist();
}
async function commitPose(entries,next){
    const running=game.running;if(running)await game.pause();
    try{
        const {actants}=await game.editActants(entries);if(actants?.length!==entries.length)throw Error('Cambio no confirmado');
        for(const [i,{guid,patch}] of entries.entries()){
            const accepted=actants[i];if(guid===cursorId){(next.metadata??={}).editorCursor=accepted.transform.position;continue;}
            const node=next.entities[guid];for(const key of transformKeys)if(Object.hasOwn(patch,key))node[key]=accepted.transform[key];
            if(Object.hasOwn(patch,'enabled'))node.enabled=accepted.enabled;
        }
    }finally{if(running&&!document.hidden)await game.play();}
}
async function editTransforms(ids,patchFor){
    if(ids.some(id=>branchMarked(authored,id,locked)))throw Error('Actante bloqueado');
    const entries=ids.flatMap(guid=>{
        const node=authored.entities[guid];
        if(!node)throw Error('Actante no disponible');
        const patch=patchFor(node);
        return Object.entries(patch).every(([k,v])=>sameValue(node[k],v))?[]:[{guid,patch}];
    });
    if(!entries.length)return;
    if(ids.some(id=>authored.entities[id].model||authored.entities[id].matrix)){await structural(d=>{for(const {guid,patch} of entries)Object.assign(d.entities[guid],patch);});return;}
    const previous=snapshotJSON(authored);await commitPose(entries,authored);remember(previous);dirty=true;refreshEditedScene(entries.some(({patch})=>Object.hasOwn(patch,'enabled')));await persist();
}
async function history(from,to){
    if(!from.length)return;
    const entry=from.at(-1),previous=snapshotJSON(authored),next=JSON.parse(entry),treeChanged=hierarchyChanged(authored,next);
    await applyDocumentEdit(next);
    from.pop();
    historyChars-=entry.length;
    if(previous.length<=MAX_HISTORY_CHARS){to.push(previous);historyChars+=previous.length;while(to.length>MAX_HISTORY||historyChars>MAX_HISTORY_CHARS)historyChars-=to.shift().length;}else resetHistory();
    dirty=true;refreshEditedScene(treeChanged);await persist();
}
async function adopt(result,{confirmed=false}={}){
    if(!confirmed&&!scriptEditor.canReplace())throw Error('Guardá o descartá los cambios del script');
    await showViewport();clearViewportTimer();viewportPending=false;const doc=result.document;
    if(doc.version!==2)throw Error('La reconstrucción requiere escenas v2');
    notice('Cargando proyecto…');
    selected=null;
    selection.clear();
    scenePanel=false;
    treeAnchor=null;
    previewCamera=false;
    $('preview').setAttribute('aria-pressed','false');
    if(project.current?.path!==result.path||project.current?.scene!==result.scene){locked.clear();hiddenBranches.clear();}
    if(game&&project.current?.path===result.path){
        await replace(doc,doc.metadata?.editorViewport??viewportDefaults);
        applyViewportQuality(game.engine,canvas,result.info.gameSettings);
    }
    else{
        view=structuredClone(doc.metadata?.editorViewport??viewportDefaults);
        try{await newGame(result.path,doc,result.info.gameSettings);}catch(e){
            try{await game?.dispose();}finally{
                game=null;
                gizmos=null;
                authored=null;
                project.current=null;
                assetItems=[];
                assetSelection=null;
                folder='';
                scriptEditor.reset();
                resetHistory();
                dirty=false;
                $('projectName').textContent='Sin proyecto';
                $('actantCount').textContent='0';
                renderTree();
                renderScenes();
                renderAssets();
                renderInspector();
                notice('No se pudo cargar el proyecto','error');
            }
            throw e;
        }
    }
    if(project.current?.path!==result.path||project.current?.scene!==result.scene){
        componentClipboard=null;
        branchClipboard=null;
        collapsed.clear();
        collapseRevision++;
        locked.clear();
        hiddenBranches.clear();
    }
    project.adopt(result);
    applyVisibility(game.engine);
    scriptNames=new Map((await project.call('scriptAssets')).map(a=>[a.id,a.path]));
    scriptEditor.reset();
    resetHistory();
    dirty=false;
    folder='';
    $('assetSearch').value='';
    assetSelection=null;
    assetSelected.clear();
    assetAnchor=null;
    treeCache=null;$('projectName').textContent=project.current.name;renderTree();renderScenes();renderInspector();await refreshAssets();writeProject(localStorage,project.current);notice('');status('Proyecto abierto');
}
function selectedRoots(){
    if(!authored||!selected)return [];
    if(!selection.has(selected)){selection.clear();selection.add(selected);}
    for(const id of selection)if(!authored.entities[id])selection.delete(id);
    return [...selection].filter(id=>{for(let p=authored.entities[id].parent;p!==null;p=authored.entities[p].parent)if(selection.has(p))return false;return true;});
}
function authoredPickId(actor){for(let a=actor;a;a=a.parent)if(authored?.entities[a.guid])return branchMarked(authored,a.guid,locked)?null:a.guid;return null;}
function syncSelection(){
    if(!selected)selection.clear();
    if(!gizmos||!game)return;
    gizmos.cursor=game.engine.world.guids.get(cursorId)??null;
    $('cursor').setAttribute('aria-pressed',String(scenePanel==='cursor'));
    gizmos.enabled=!previewCamera;
    if(previewCamera){gizmos.setSelection(null);return;}
    if(scenePanel==='cursor'){const mirror=gizmos.cursor;gizmos.setSelection(mirror,null,gestureTarget({position:cursorPosition(authored),rotation:[0,0,0],scale:[1,1,1]},mirror));return;}
    const roots=selectedRoots(),mirrors=roots.map(id=>game.engine.world.guids.get(id));
    if(!roots.length||mirrors.some(m=>!m)||roots.some(id=>branchMarked(authored,id,locked)||branchMarked(authored,id,hiddenBranches))){gizmos.setSelection(null);return;}
    const index=roots.includes(selected)?roots.indexOf(selected):0,targets=roots.map((id,i)=>gestureTarget(authored.entities[id],mirrors[i]));
    // Only detached TRS values can be mutated by the gizmo. The graphical
    // mirrors are used solely for picking and bounds.
    if(mirrors.length===1)gizmos.setSelection(mirrors[0],null,targets[0]);
    else if(targets.every(Boolean))gizmos.setSelection(mirrors[index],mirrors,targets[index],targets);
    else gizmos.setSelection(mirrors[index],mirrors);
    $('pivot').setAttribute('aria-pressed',String(gizmoPivot==='active'));$('space').dataset.icon=gizmoSpace==='local'?'local':'global';
}
function clearAssetSelection(){
    assetSelected.clear();
    assetAnchor=null;
    for(const el of $('assets').querySelectorAll('[data-asset-name].selected')){
        el.classList.remove('selected');
        el.setAttribute('aria-pressed','false');
    }
}
function select(id,additive=false,range=false){
    if(!authored?.entities[id])return;
    clearAssetSelection();
    if(range&&treeAnchor){
        const visible=treeRows.items??[],a=visible.findIndex(x=>x.id===treeAnchor),b=visible.findIndex(x=>x.id===id);
        if(!additive)selection.clear();
        if(a<0||b<0)selection.add(id);else for(let i=Math.min(a,b);i<=Math.max(a,b);i++)selection.add(visible[i].id);
        selected=id;
    }else{
        if(!additive)selection.clear();
        if(additive&&selection.has(id)){
            selection.delete(id);
            selected=[...selection].at(-1)??null;
        }else{selection.add(id);selected=id;}
        treeAnchor=id;
    }
    scenePanel=false;
    assetSelection=null;
    syncSelection();
    renderTree();
    renderInspector();
    controls();
}
function selectPanel(kind){
    clearAssetSelection();
    assetSelection=null;
    selected=null;
    selection.clear();
    treeAnchor=null;
    scenePanel=kind;
    syncSelection();
    renderTree();
    for(const b of $('sceneList').querySelectorAll('[data-scene-node]'))b.setAttribute('aria-pressed',String(kind==='project'?b.dataset.sceneNode==='':kind==='scene'&&b.dataset.sceneNode===project.current?.scene));
    renderInspector();
    controls();
}
function foldBranch(id,fold){
    const stack=[{children:[id],index:0}];
    while(stack.length){
        const level=stack.at(-1);
        if(level.index===level.children.length){stack.pop();continue;}
        const key=level.children[level.index++],node=authored.entities[key];
        if(node?.children.length){
            fold?collapsed.add(key):collapsed.delete(key);
            stack.push({children:node.children,index:0});
        }
    }
    collapseRevision++;
    renderTree();
}
function addPrimitive(type,parent=selected??authored.root){
    return structural(d=>{
        if(branchMarked(d,parent,locked)||d.entities[parent].model)throw Error('Padre no editable');
        return insertPrimitive(d,type,parent);
    });
}
function creationMenu(id){
    return [{label:'Grupo vacío',icon:'group',run:()=>run(()=>addPrimitive('empty',id))},{label:'3D',icon:'box',children:[{label:'Cubo',icon:'box',run:()=>run(()=>addPrimitive('box',id))},{label:'Esfera',icon:'sphere',run:()=>run(()=>addPrimitive('sphere',id))}]},{label:'Cámara',icon:'camera',run:()=>run(()=>addPrimitive('camera',id))},{label:'Luz',icon:'sun',children:['directional','point','spot'].map((type,i)=>({label:['Luz direccional','Luz puntual','Luz spot'][i],run:()=>run(()=>addPrimitive(type,id))}))},{label:'Audio',icon:'group',children:['audioSource','audioListener'].map(type=>({label:type,run:()=>run(()=>addPrimitive(type,id))}))}];
}
function copyBranch(){if(!selected||selected===authored.root)return;branchClipboard=branchPrefab(authored,selected);status('Rama copiada');controls();}
async function pasteBranch(){if(!branchClipboard)throw Error('No hay rama copiada');await structural(d=>insertPrefab(d,branchClipboard,selected??d.root));}

let treeCache=null;
function renderTree(){
    if(!authored){treeCache=null;treeRows.set([],{rowRem:2,render:()=>document.createElement('div')});return;}
    const query=$('filter').value.trim(),fields=[...document.querySelectorAll('[data-search-field]:checked')].map(box=>box.dataset.searchField),key=JSON.stringify([query,fields,$('smartSearch').checked,collapseRevision]);
    if(!treeCache||treeCache.key!==key||treeCache.scripts!==scriptNames){
        const items=hierarchyItems(authored,query,fields,collapsed,scriptNames,$('smartSearch').checked);
        treeCache={key,scripts:scriptNames,items,count:Object.keys(authored.entities).length,index:new Map(items.map((item,i)=>[item.id,i]))};
    }
    const items=treeCache.items;
    const render=({id,depth})=>{const node=authored.entities[id],row=document.createElement('div'),b=document.createElement('button'),toggle=document.createElement('button');row.className='tree-row'+(selection.has(id)||selected===id?' selected':'')+(!node.enabled?' inactive':'');if(branchMarked(authored,id,locked))row.dataset.viewLocked='';if(branchMarked(authored,id,hiddenBranches))row.dataset.viewHidden='';row.setAttribute('role','treeitem');row.setAttribute('aria-level',String(depth+1));row.setAttribute('aria-selected',String(selection.has(id)||selected===id));row.style.paddingLeft=`${depth*12}px`;row.draggable=id!==authored.root;
        toggle.type='button';
        toggle.className='tree-toggle';
        toggle.dataset.icon=collapsed.has(id)&&!query?'chevron':'down';
        toggle.disabled=!node.children.length||!!query;
        toggle.setAttribute('aria-label','Expandir/contraer '+node.name);
        if(node.children.length)row.setAttribute('aria-expanded',String(!collapsed.has(id)||!!query));
        toggle.onclick=()=>{
            collapsed.has(id)?collapsed.delete(id):collapsed.add(id);
            collapseRevision++;
            renderTree();
        };
        b.type='button';b.className='tree-label';setHierarchyLabel(b,node);b.onclick=e=>select(id,e.ctrlKey||e.metaKey,e.shiftKey);row.append(toggle,b);
        const context=e=>{
            if(busy)return;
            e.preventDefault();
            if(!selection.has(id))select(id);
            menu.open([{label:'Nuevo actante',icon:'add',children:creationMenu(id),disabled:!!node.model||branchMarked(authored,id,locked)},{label:'Renombrar',disabled:selection.size!==1||branchMarked(authored,id,locked),run:()=>{
                const input=inspector.querySelector('[data-actant-name]');
                input?.focus();
                input?.select();
            }},{label:'Encuadrar selección',icon:'frame',run:()=>run(frameSelection)},{label:'Expandir rama',disabled:!node.children.length,run:()=>foldBranch(id,false)},{label:'Contraer rama',disabled:!node.children.length,run:()=>foldBranch(id,true)},null,{label:locked.has(id)?'Desbloquear edición':'Bloquear edición',disabled:id===authored.root,run:()=>{
                locked.has(id)?locked.delete(id):locked.add(id);
                syncSelection();
                renderTree();
                renderInspector();
            }},{label:hiddenBranches.has(id)?'Mostrar en viewport':'Ocultar en viewport',disabled:id===authored.root,run:()=>{
                hiddenBranches.has(id)?hiddenBranches.delete(id):hiddenBranches.add(id);
                applyVisibility(game.engine);
                syncSelection();
                renderTree();
            }},{label:'Subir',disabled:id===authored.root,run:()=>run(()=>structural(d=>reorderSibling(d,id,-1)))},{label:'Bajar',disabled:id===authored.root,run:()=>run(()=>structural(d=>reorderSibling(d,id,1)))},{label:'Agrupar selección',icon:'group',disabled:selectedRoots().length<2||!selectedRoots().every(key=>authored.entities[key].parent===node.parent),run:()=>run(()=>structural(d=>groupSiblings(d,selectedRoots())))},{label:'Copiar rama',disabled:id===authored.root,run:copyBranch},{label:'Pegar como hijo',disabled:!branchClipboard||!!node.model,run:()=>run(()=>structural(d=>insertPrefab(d,branchClipboard,id)))},{label:'Duplicar',icon:'copy',disabled:id===authored.root,run:()=>$('duplicate').click()},{label:'Eliminar',icon:'trash',danger:true,disabled:id===authored.root,run:()=>$('remove').click()},{label:'Guardar como prefab',disabled:!project.current||id===authored.root,run:()=>run(()=>savePrefab(id))}],e.clientX,e.clientY,b);
        };
        row.oncontextmenu=context;
        row.ondragstart=e=>{
            e.dataTransfer.setData('application/x-xactora-actant',id);
            e.dataTransfer.effectAllowed='move';
        };
        row.ondragover=e=>{
            if(e.dataTransfer.types.some(type=>type==='application/x-xactora-actant'||type==='application/x-xactora-place'))e.preventDefault();
        };
        row.ondrop=e=>{
            e.preventDefault();
            e.stopPropagation();
            if(e.dataTransfer.types.includes('application/x-xactora-place')){
                void run(()=>dropAsset(e.dataTransfer.getData('application/x-xactora-place'),id));
                return;
            }
            const child=e.dataTransfer.getData('application/x-xactora-actant');
            if(child&&!busy)void run(()=>structural(d=>{
                if(d.entities[id].model||branchMarked(d,id,locked))throw Error('Padre no editable');
                reparent(d,child,id);
            }));
        };
        return row;};
    treeRows.set(items,{rowRem:2,reveal:treeCache.index.get(selected)??-1,render});$('actantCount').textContent=treeCache.count;
}
function renderScenes(){
    const current=project.current;
    const items=current?[null,...current.scenes]:[];
    const activeCount=current&&authored?Object.keys(authored.entities).length:0;
    sceneRows.set(items,{rowRem:2.2,gap:4,render:scene=>{
        const b=document.createElement('button');b.type='button';b.dataset.sceneNode=scene?.name??'';
        if(!scene){b.dataset.icon='open-project';b.textContent=current.name;b.title=current.path;b.onclick=()=>selectPanel('project');b.setAttribute('aria-pressed',String(scenePanel==='project'));return b;}
        const count=document.createElement('span'),name=scene.name;
        b.dataset.icon='scene';
        b.className='scene-child';
        b.textContent=name;
        count.className='count';
        count.textContent=String(name===current.scene?activeCount:scene.count??'—');
        b.append(count);
        b.title=name===current.scene?'Escena activa':'Seleccionar escena';b.setAttribute('aria-pressed',String(scenePanel==='scene'&&name===current.scene));
        b.onclick=()=>{
            if(busy)return;
            if(name===project.current?.scene){selectPanel('scene');return;}
            void run(async()=>{
                if(!scriptEditor.canReplace())return;
                await persist();
                await adopt(await project.openScene(name));
                selectPanel('scene');
            });
        };
        return b;
    }});
}

let inspectorIdentity=null;
function selectedAssets(){
    if(assetSelected.size>1)return assetItems.filter(item=>item.assetId&&assetSelected.has(item.id));
    return assetSelection?.assetId?[assetSelection]:[];
}

function movableAsset(item){
    return !!item.assetId&&!/\.glb$|\.mesh\.json$/i.test(item.id)&&!isMaterialAsset(item.id);
}

const isAssetText=item=>/\.(js|json|html?|css|md|txt)$/i.test(item.id);
async function openAssetScript(item){
    const readOnly=/\.(mesh|animation|skeleton|morph|material|env)\.json$/i.test(item.id);
    await showScripts();
    await scriptEditor.open(item.assetId,'assets/'+assetItemPath(item),readOnly);
}

function activateAsset(item,host){
    if(item.folder)return run(async()=>{
        folder=assetItemPath(item);
        $('assetSearch').value='';
        host.scrollTop=0;
        await refreshAssets();
    });
    if(isGaussianSplatAsset(item.id))return run(()=>addSplat(item));
    if(/\.glb$/i.test(item.id))return run(()=>addModel(item));
    if(isPrefabAsset(item.id))return run(()=>placePrefab(item));
    if(isAssetText(item))return run(()=>openAssetScript(item));
}

function renderInspector(){
    const identity=JSON.stringify([project.current?.path,project.current?.scene,scenePanel,assetSelection?.assetId??assetSelection?.id,selected,[...selection]]);
    const panel=inspector.parentElement,keep=identity===inspectorIdentity,scroll=keep?panel.scrollTop:0;
    const states=new Map();
    if(keep){
        for(const detail of inspector.querySelectorAll('details.component')){
            const key=detail.querySelector(':scope > summary')?.textContent;
            if(!states.has(key))states.set(key,[]);
            states.get(key).push(detail.open);
        }
    }
    inspectorIdentity=identity;
    try{renderInspectorContent();}finally{
        if(keep)for(const detail of inspector.querySelectorAll('details.component')){
            const key=detail.querySelector(':scope > summary')?.textContent,values=states.get(key);
            if(values?.length)detail.open=values.shift();
        }
        panel.scrollTop=scroll;
    }
}
function renderLODCacheControls(assetId){
    if(!assetId||!project.current)return;
    const mode=authored?.settings?.rendering?.geometryLOD?.mode??'auto';
    const profile=engineAPI.resolveGeometryLODProfile(authored?.settings?.rendering?.geometryLOD,game?.engine?.renderer?.resourcePolicy?.plan);
    const state=document.createElement('p');
    state.textContent='LOD: '+(mode==='off'?'Off':'Checking...');inspector.append(state);
    window.addEventListener('xactora-lod-status',event=>{
        if(event.detail.id===assetId&&state.isConnected)state.textContent='LOD: '+event.detail.status;
    },{signal:inspectorAbort.signal});
    if(mode!=='off')void projectRequest('lodCacheStatus',{project:project.current.path,id:assetId,meshIndex:0,profile},inspectorAbort.signal)
        .then(result=>{if(state.isConnected)state.textContent='LOD: '+result.status;})
        .catch(error=>{if(error.name!=='AbortError'&&state.isConnected)state.textContent='LOD: Not baked';});
    actionButton(inspector,'Recocinar LODs',()=>run(async()=>{
        await projectRequest('lodCacheInvalidate',{project:project.current.path,id:assetId,profile});
        if(authored){
            state.textContent='LOD: Cooking...';
            await newGame(project.current.path,authored,project.current.info?.gameSettings??{});
            renderInspector();
        }
    },{refresh:true}));
}
function renderInspectorContent(){
    inspectorAbort?.abort();inspectorAbort=new AbortController();
    for(const audio of inspector.querySelectorAll('audio')){audio.pause();audio.removeAttribute('src');audio.load();}
    inspector.replaceChildren();if(!authored)return;
    if(scenePanel==='cursor'){
        const value=cursorPosition(authored);
        properties(inspector,'Cursor 3D',{Uso:'Origen de nuevos Actantes y prefabs'});
        field(inspector,'Posición',value,v=>run(()=>structural(d=>{(d.metadata??={}).editorCursor=v;}),{refreshOnError:true}),null,{kind:3});
        actionButton(inspector,'Restablecer cursor',()=>run(()=>structural(d=>{(d.metadata??={}).editorCursor=[0,0,0];})));
        return;
    }
    if(scenePanel==='project'){
        projectFields(inspector,{...project.current.info,path:project.current.path},project.current.scenes,patch=>run(()=>project.saveSettings(patch),{refresh:true}));
        renderProjectRuntimeSettings(inspector,project.current.info.gameSettings,(key,value)=>run(async()=>{
            const patch={[key]:value};
            if(key==='resolutionScale'&&runtimeFieldValue(project.current.info.gameSettings,'minResolutionScale')>value)patch.minResolutionScale=value;
            await project.saveSettings({gameSettings:patch});
            if(game&&key!=='physicsHz'&&key!=='scriptHz'&&key!=='runtimePolicy')applyViewportQuality(game.engine,canvas,project.current.info.gameSettings);
            status('Configuración del juego guardada');
        },{refresh:true}));
        void projectPrefabSettings(inspectorAbort.signal);
        actionButton(inspector,'Interfaz del juego / HUD',()=>run(editGameInterface));
        actionButton(inspector,'Exportar juego…',()=>run(createProjectBuild));
        return;
    }
    if(scenePanel==='scene'){const info=project.current?.scenes.find(x=>x.name===project.current.scene);renderSceneSettings(inspector,info,sceneSettings(authored.settings),(path,value)=>run(()=>structural(d=>{d.settings=sceneSettings(d.settings);let o=d.settings;for(const key of path.slice(0,-1))o=o[key];o[path.at(-1)]=value;
        if(path[0]==='world'&&['worldChunkSize','subdivision','maxSubdivisionDepth'].includes(path[1]))d.settings.occlusion.bake='';
    }),{refreshOnError:true}),()=>project.current?project.call('hdrAssets'):[],game?.engine.renderer.environment?.backgroundReport,project.current?{choose:(apply,id)=>void chooseTexture(id,apply,false,'environmentFace').catch(error),create:async(name,faces)=>{
        let item;
        const ok=await run(async()=>{
            if(!name.trim())throw Error('Nombre de cubemap requerido');
            const recipe=environmentCubeDocument({version:1,faces});
            item=await project.call('assetImport',{folder,name:name.trim().replace(/\.env\.json$/i,'')+'.env.json',file:new Blob([JSON.stringify(recipe)],{type:'application/json'})});
            await refreshAssets();
        });
        return ok?item:null;
    }}:null,{
        snapshot:()=>game.engine.renderer.occlusion.snapshot(),
        bake:progress=>run(async()=>{
            const result=await game.engine.renderer.occlusion.bake({onProgress:progress});
            await structural(d=>{d.settings=sceneSettings(d.settings);d.settings.occlusion.bake=result.data;});
            notice(t('Celdas recorridas')+' '+result.visited+' / '+result.total+' · '+t('Con oclusión')+' '+result.covered+(result.partial?' · '+t('Parcial'):''));
        }),
        clearBake:()=>run(()=>structural(d=>{d.settings=sceneSettings(d.settings);d.settings.occlusion.bake='';})),
        clearRuntime:()=>run(()=>game.engine.renderer.occlusion.clearRuntime(),{refresh:true})
    },game?{
        get enabled(){return !!game?.engine?.renderer?.lod?.debug;},
        set(enabled){
            const renderer=game?.engine?.renderer;
            if(!renderer)return;
            renderer.lod.debug=enabled;
            renderer.lod.cacheFrame=-1;
        }
    }:null);return;}
    if(assetSelection){
        const entries=selectedAssets();
        if(entries.length>1){
            properties(inspector,'Assets seleccionados',{Cantidad:entries.length,Tamaño:formatBytes(entries.reduce((n,x)=>n+(x.bytes??0),0))});
            actionButton(inspector,'Consultar referencias',()=>run(()=>assetReferences(entries)));
            actionButton(inspector,'Mover selección',()=>run(()=>moveAssets(entries)));
            return;
        }
        const item=assetSelection,texture=!!textureMime(item.id);
        if(texture&&item.assetId)void inspectAsset(item,inspectorAbort.signal);
        properties(inspector,item.id,{Tipo:item.kind,Tamaño:formatBytes(item.bytes),GUID:item.assetId,...item.properties});
        if(item.assetId){actionButton(inspector,'Consultar referencias',()=>run(()=>assetReferences([item])));if(!texture)void inspectAsset(item,inspectorAbort.signal);}
        if(item.assetId&&isGaussianSplatAsset(item.id))actionButton(inspector,'Añadir a escena',()=>run(()=>addSplat(item)));
        if(item.assetId&&/\.glb$/i.test(item.id)){
            actionButton(inspector,'Añadir a escena',()=>run(()=>addModel(item)));
            renderLODCacheControls(item.assetId);
        }
        if(item.assetId&&isAssetText(item))actionButton(inspector,t('Abrir en scripts'),()=>run(()=>openAssetScript(item)));
        if(item.assetId&&isMaterialAsset(item.id))void showMaterial(item);
        if(item.assetId&&isPrefabAsset(item.id)){
            actionButton(inspector,'Instanciar prefab',()=>run(()=>placePrefab(item)));
            actionButton(inspector,'Actualizar desde Actante…',()=>run(()=>updatePrefab(item)));
        }
        return;}
    const node=authored.entities[selected];if(!node){inspector.textContent='Seleccioná un Actante o la configuración de escena.';return;}
    const id=selected,ids=[...selection].filter(key=>authored.entities[key]);if(!ids.includes(id))ids.push(id);
    if(ids.some(key=>branchMarked(authored,key,locked))){
        properties(inspector,'Edición bloqueada',{Nombre:node.name,GUID:id});
        actionButton(inspector,'Desbloquear rama',()=>{
            for(let key=id;key!=null;key=authored.entities[key]?.parent??null)locked.delete(key);
            syncSelection();
            renderTree();
            renderInspector();
        });
        return;
    }
    if(node.model?.asset&&project.current?.path)renderLODCacheControls(node.model.asset);
    const nodes=ids.map(key=>authored.entities[key]),section=componentSection(inspector,nodes.length>1?`${nodes.length} Actantes`:node.name,true,false);
    if(nodes.length===1)field(section,'Nombre',node.name,value=>run(()=>structural(d=>{
        if(!value.trim())throw Error('Nombre vacío');
        d.entities[id].name=value.trim();
    }),{refreshOnError:true})).querySelector('input').dataset.actantName='';
    field(section,'Habilitado',node.enabled,value=>run(()=>editTransforms(ids,()=>({enabled:value})),{refreshOnError:true}),null,{values:nodes.map(n=>n.enabled),kind:'boolean'});
    if(nodes.length===1){
        properties(inspector,'Identidad',{GUID:id,Padre:node.parent?authored.entities[node.parent]?.name:'—',Hijos:node.children.length});
        field(section,'Tags',(node.tags??[]).join(', '),value=>run(()=>structural(d=>{
            d.entities[id].tags=[...new Set(value.split(',').map(v=>v.trim()).filter(Boolean))];
        }),{refreshOnError:true}));
    }
    const scene=authored,path=project.current?.path;
    const change=fn=>run(async()=>{if(!section.isConnected||authored!==scene||project.current?.path!==path)throw Error('Inspector desactualizado');await structural(fn);},{refreshOnError:true});
    const patch=(type,key,value,axis=null)=>change(d=>patchComponents(d,ids,type,key,typeof value==='function'?value(d.entities[id].components[type]):value,axis));
    const clipboard=componentClipboard?.path===path&&componentClipboard&&nodes.every(n=>!n.model&&(componentClipboard.type!=='cameraController'||n.components.camera))?componentClipboard:null;
    const paste=type=>change(d=>{
        if(clipboard?.type!==type)throw Error('Portapapeles de componente incompatible');
        const {data}=clipboard;
        for(const key of ids){
            const next={...d.entities[key].components[type],...structuredClone(data)};
            if(type==='script'){
                if(data.bindings!==undefined)delete next.asset;else if(data.asset!==undefined)delete next.bindings;
            }
            d.entities[key].components[type]=next;
        }
    });
    renderComponentAdd(inspector,nodes,{clipboardType:clipboard?.type,paste,add:type=>change(d=>{for(const key of ids)d.entities[key].components[type]=componentDefaults(type);})});
    const tr=componentSection(inspector,'Transform',true);
    if(nodes.some(n=>n.matrix)){tr.textContent='Matriz de transformación importada · solo lectura';}
    else for(const key of transformKeys)field(tr,key,node[key],(value,axis)=>run(()=>editTransforms(ids,n=>({[key]:axis===undefined?value:n[key].map((v,i)=>i===axis?value:v)})),{refreshOnError:true}),null,{values:nodes.map(n=>n[key]),kind:3});
    renderComponents(inspector,nodes,{project:!!project.current,edit:patch,clipboardType:clipboard?.type,paste,
        lodDiagnostic:node=>{
            const r=game?.engine?.renderer,actor=game?.engine?.world?.guids?.get(id);
            const component=actor?.getComponent('render'),mesh=component?.mesh,material=component?.material;
            const policy=component?engineAPI.inspectRenderPolicy(component):null;
            if(!r||!mesh)return {'Estado':'Sin malla GPU activa para este Actante'};
            const levels=mesh.lod?.meshes??[mesh];
            const info={
                'LOD configurado':String(node.components.render.lod ?? 'No fijado'),
                'Impostor configurado':String(node.components.render.impostor ?? 'No fijado'),
                'Movilidad configurada':node.components.render.mobility??'Automática',
                'Movilidad efectiva':policy?.mobility??'No disponible',
                'LOD geométrico efectivo':policy?.geometricLOD?'Permitido':'LOD0 obligatorio',
                'Impostor efectivo':policy?.impostors?'Permitido por política':'No permitido por política',
                'Motivo de política':policy?.reason??'Sin componente Render activo'
            };
            levels.slice(0,4).forEach((m,i)=>{info[`LOD${i}`]=`${Math.floor(m.indexCount/3).toLocaleString('es-AR')} tris`;});
            for(let i=levels.length;i<4;i++)info[`LOD${i}`]='No generado';
            if(mesh.lodDiagnostic)info['Diagnóstico LOD']=mesh.lodDiagnostic;
            if(mesh.lodCacheError)info['Caché LOD']=mesh.lodCacheError;
            else if(mesh.lodSource)info['Origen LOD']=mesh.lodSource==='disk'?'Caché en disco':'Cocinado en Worker';
            const impostors=r.impostors;
            if(policy&&!policy.impostors)info['Impostor por Actante']='No elegible; el atlas compartido no modifica esta restricción';
            if(!impostors||!impostors.enabled)info['Impostor']='Deshabilitado';
            else if(!material)info['Impostor']='Sin material GPU';
            else {
                const key=impostors.key(mesh,material),record=impostors.records.get(key);
                if(record){
                    info['Impostor']='Capturado · 64×64 × 6 vistas';
                    info['Atlas VRAM']=`Página ${impostors.pages.indexOf(record.page)+1}, slot ${record.slot+1}`;
                }else if(impostors.pending.has(key))info['Impostor']='Captura pendiente';
                else if(impostors.failed.has(key))info['Impostor']=impostors.error??'Captura GPU fallida';
                else if(mesh.indexCount/3<impostors.minTriangles)info['Impostor']=`Malla < ${impostors.minTriangles} triángulos`;
                else if(material.lightmap||material.water||material.emissiveMap||material.customPipeline||(material.alphaMode??'opaque')!=='opaque')info['Impostor']='Material incompatible (transparencia, lightmap o shader especial)';
                else {
                    const count=[...r.batches.values()].filter(b=>b.mesh===mesh&&b.material===material).reduce((n,b)=>n+(b.impostorEligible??0),0);
                    const singleComplex=count===1&&mesh.indexCount/3>=impostors.singleInstanceTriangles;
                    info['Impostor']=count>=impostors.minInstances||singleComplex?'Elegible; pendiente de descubrimiento GPU':`Requiere ${impostors.minInstances} instancias o una malla individual de ${impostors.singleInstanceTriangles} triángulos (hay ${count})`;
                }
            }
            info['LOD activo']='La muestra GPU disponible es agregada por lote, no individual';
            return info;
        },
        lightDiagnostic:node=>{
            const actor=game?.engine?.world?.guids?.get(node.resource_id);
            const component=actor?.getComponent('light');
            if(!component)return {'Estado':'Sin luz activa en el runtime'};
            return {
                'Bake configurado':node.components.light.bakeMode ?? 'No fijado',
                'Bake efectivo':engineAPI.lightBakeMode(component),
                'Movilidad efectiva':engineAPI.renderMobility(component,true)
            };
        },
        interior:()=>run(async()=>{
            const actor=game.engine.world.guids.get(id),asset=game.engine.renderer.splats.assets.get(node.components.gaussianSplat.asset);
            if(!actor||!asset)throw Error('Splat no disponible en el visor');
            await setViewPose(splatInteriorPose(asset.framingBounds,splatModelMatrix(actor.transform.update(),node.components.gaussianSplat.sourceAxes)));
        }),
        flipZ:()=>run(()=>editTransforms([id],n=>({rotation:flipSplatZ(n.rotation)})),{refreshOnError:true}),
        remove:type=>change(d=>{for(const key of ids){const c=d.entities[key].components;delete c[type];if(type==='camera')delete c.cameraController;}}),
        copy:(type,data)=>{componentClipboard={type,data:structuredClone(data),path};status(t('Componente copiado'));renderInspector();},
        pick:(kind,current,apply)=>void chooseReference(kind,current,apply).catch(error),
        inspectMaterial:project.current?id=>void inspectMaterialReference(id).catch(error):null});
    if(nodes.length===1&&id!==authored.root&&project.current){
        const b=document.createElement('button');
        b.type='button';
        b.textContent='Guardar como prefab';
        b.onclick=()=>run(()=>savePrefab(id));
        inspector.append(b);
    }
    if(node.model&&project.current)void inspectNativeModel(node,inspectorAbort.signal);
}
async function addSplat(item,parent=selected??authored.root){
    await structural(d=>{
        if(d.entities[parent]?.model||branchMarked(d,parent,locked))throw Error('Padre no editable');
        return insertNode(d,nodeDocument(item.id.split('/').at(-1),parent,{gaussianSplat:{...componentDefaults('gaussianSplat'),asset:item.assetId}},{position:cursorSpawnPosition(d,parent)}));
    });
}
async function addModel(item,parent=selected??authored.root){
    await structural(d=>{
        if(d.entities[parent]?.model||branchMarked(d,parent,locked))throw Error('Padre no editable');
        return insertNode(d,{...nodeDocument(item.id.split('/').at(-1),parent,{}, {position:cursorSpawnPosition(d,parent)}),model:{asset:item.assetId}});
    });
}
let assetRequest=null,assetSearchTimer=0;
const assetItemPath=item=>item.path??[folder,item.id].filter(Boolean).join('/');
async function refreshAssets(){
    clearTimeout(assetSearchTimer);assetRequest?.abort();const request=assetRequest=new AbortController(),current=project.current,q=$('assetSearch').value.trim();
    assetSelected.clear();assetAnchor=null;assetSelection=null;
    if(!current){assetItems=[];renderAssets();return;}
    try{const items=await projectRequest('assets',{project:current.path,folder,...(q?{query:q}:{})},request.signal);
        if(request.signal.aborted||project.current!==current)return;assetItems=items;renderAssets();if(!selected&&!scenePanel)renderInspector();
    }catch(e){if(!request.signal.aborted)throw e;}
}
// Only mounted raster thumbnails are decoded; no second resident texture cache.
let thumbnailAbort=null,thumbnailJobs=[],thumbnailRunning=false;
async function drainThumbnails(){
    if(thumbnailRunning)return;thumbnailRunning=true;
    try{while(thumbnailJobs.length){const job=thumbnailJobs.shift();await job();}}finally{thumbnailRunning=false;}
}
function renderAssets(){
    const host=$('assets');renderAssetPath();$('assetCount').textContent=assetItems.length;
    const grid=host.classList.contains('asset-grid'),items=assetItems;
    assetRows.set(items,{rowRem:grid?7:2.2,cellRem:grid?7:0,gap:grid?6:2,resetRows:()=>{thumbnailAbort?.abort();thumbnailJobs=[];thumbnailAbort=new AbortController();},render:item=>{
        const b=document.createElement('button'),name=document.createElement('span'),icon=document.createElement('span'),text=document.createElement('span');
        b.className='asset-item';
        name.className='asset-name';
        icon.className='asset-thumb';
        icon.dataset.icon=item.icon??'file';
        text.textContent=item.id;
        name.append(icon,text);
        b.append(name);
        b.title=item.id;
        b.dataset.assetName=item.id;
        b.classList.toggle('selected',assetSelected.has(item.id));
        b.setAttribute('aria-pressed',String(assetSelected.has(item.id)));
        if(!grid){
            const kind=document.createElement('span'),size=document.createElement('span');
            kind.className='asset-kind';
            size.className='asset-size';
            kind.textContent=item.kind??'';
            size.textContent=item.bytes==null?'—':formatBytes(item.bytes);
            b.append(kind,size);
        }
        if(item.linked){const link=document.createElement('span');link.className='asset-linked';link.dataset.icon='linked';link.title='Asset referenciado';icon.append(link);}
        const choose=(e={})=>{
            if(!item.assetId||(!e.ctrlKey&&!e.metaKey&&!e.shiftKey))assetSelected.clear();
            if(item.assetId&&e.shiftKey&&assetAnchor){
                const a=items.findIndex(x=>x.id===assetAnchor),z=items.indexOf(item);
                if(a>=0){
                    for(let i=Math.min(a,z);i<=Math.max(a,z);i++)if(items[i].assetId)assetSelected.add(items[i].id);
                }else assetSelected.add(item.id);
            }else if((e.ctrlKey||e.metaKey)&&assetSelected.has(item.id))assetSelected.delete(item.id);else assetSelected.add(item.id);
            assetAnchor=item.id;
            assetSelection=assetSelected.has(item.id)?item:assetItems.find(x=>assetSelected.has(x.id))??null;
            scenePanel=false;
            selected=null;
            selection.clear();
            syncSelection();
            renderInspector();
            renderTree();
            controls();
            for(const el of host.querySelectorAll('[data-asset-name]')){
                const on=assetSelected.has(el.dataset.assetName);
                el.classList.toggle('selected',on);
                el.setAttribute('aria-pressed',String(on));
            }
        };
        b.onclick=choose;
        b.oncontextmenu=e=>{
            if(!item.assetId||busy)return;
            e.preventDefault();
            if(!assetSelected.has(item.id))choose();
            const entries=selectedAssets();
            menu.open([
                {label:'Consultar referencias',icon:'eye',run:()=>run(()=>assetReferences(entries))},
                {label:'Mover o renombrar',icon:'move',disabled:!entries.every(movableAsset),run:()=>run(()=>moveAssets(entries))}
            ],e.clientX,e.clientY,b,'Menú de assets');
        };
        b.ondblclick=()=>void activateAsset(item,host);
        const mime=textureMime(item.id),engine=game?.engine,path=project.current?.path,signal=thumbnailAbort?.signal;
        if(item.assetId&&(/\.glb$/i.test(item.id)||isPrefabAsset(item.id)||isGaussianSplatAsset(item.id))){
            b.draggable=true;
            b.ondragstart=e=>{
                e.dataTransfer.setData('application/x-xactora-place',item.assetId);
                e.dataTransfer.effectAllowed='copy';
            };
        }
        if(mime&&item.assetId){b.draggable=true;b.ondragstart=e=>{e.dataTransfer.setData('application/x-webgpu-texture',item.assetId);e.dataTransfer.effectAllowed='copy';};}
        if(grid&&engine&&path&&mime&&mime!=='image/ktx2'&&item.assetId){thumbnailJobs.push(async()=>{
            if(signal.aborted||!icon.isConnected)return;
            try{
                const {canvas}=await previewTexture(engine,(id,maxBytes,signal)=>projectRequest('assetRead',{project:path,id,maxBytes},signal),item.assetId,{maxEdge:64,maxBytes:Math.min(ASSET_LIMIT,engine.renderer.resourcePolicy.streamingSourceBudget()),signal});
                if(!signal.aborted&&icon.isConnected){
                    canvas.className='asset-preview-thumb';
                    icon.append(canvas);
                }
            }catch(e){if(!signal.aborted)icon.title=String(e.message??e);}
        });queueMicrotask(drainThumbnails);}
        return b;
    }});
}
function renderAssetPath(){
    const host=$('assetPath');host.replaceChildren();if(!folder)return;
    const parts=folder.split('/'),navigate=path=>run(async()=>{folder=path;$('assetSearch').value='';$('assets').scrollTop=0;await refreshAssets();});
    const up=document.createElement('button');
    up.type='button';
    up.dataset.icon='parent';
    up.title='Carpeta superior';
    up.setAttribute('aria-label',up.title);
    up.onclick=()=>navigate(parts.slice(0,-1).join('/'));
    host.append(up);
    for(let i=1;i<=parts.length;i++){
        const b=document.createElement('button');
        b.type='button';
        b.textContent=parts[i-1];
        b.title=parts.slice(0,i).join('/');
        b.disabled=i===parts.length;
        b.onclick=()=>navigate(parts.slice(0,i).join('/'));
        host.append(b);
    }
}
async function projectPrefabSettings(signal){
    const path=project.current.path,host=componentSection(inspector,'Prefabs de runtime'),valid=()=>!signal.aborted&&host.isConnected&&path===project.current?.path;
    field(host,'Carga diferida',project.current.info.deferRuntimePrefabs??false,value=>run(()=>project.saveSettings({deferRuntimePrefabs:value}),{refresh:true}));
    actionButton(host,'Configurar catálogo de prefabs…',()=>run(async()=>{
        const items=await project.call('prefabAssets');if(!valid())return;const selected=new Set(project.current.info.runtimePrefabs??[]),body=$('prefabChoices');body.replaceChildren();
        for(const item of items){
            const label=document.createElement('label'),input=document.createElement('input');
            input.type='checkbox';
            input.value=item.id;
            input.checked=selected.has(item.id);
            label.append(input,document.createTextNode(item.path));
            body.append(label);
        }
        $('prefabForm').onsubmit=e=>{
            e.preventDefault();
            const ids=[...body.querySelectorAll('input:checked')].map(x=>x.value);
            $('prefabDialog').close();
            if(valid())void run(()=>project.saveSettings({runtimePrefabs:ids}),{refresh:true});
        };
        $('prefabDialog').showModal();
    }));
}
async function inspectAsset(item,signal){
    const path=project.current?.path,host=document.createElement('div');inspector.append(host);host.textContent='Cargando propiedades…';
    const valid=()=>!signal.aborted&&host.isConnected&&project.current?.path===path;
    try{
        const info=await projectRequest('assetInfo',{project:path,id:item.assetId},signal);
        if(!valid())return;
        host.replaceChildren();
        properties(host,'Archivo',{Ruta:info.path,Tamaño:formatBytes(info.bytes),Modificado:info.modified});
        if(info.model){
            const {animations,metadataBytes,hierarchy,hierarchyTruncated,...model}=info.model;
            properties(host,'Modelo GLB · geometría fuente',{...model,Animaciones:animations.length,'Metadatos leídos (pico B)':metadataBytes});
            if(animations.length)properties(host,'Clips',Object.fromEntries(animations.map((name,i)=>[i+1,name])));
        }
        if(info.texture)properties(host,'Textura KTX2 · cabecera',info.texture);
        if(info.model||info.texture||isMaterialAsset(info.path)){
            const button=actionButton(host,'Previsualización 3D / GPU (bajo demanda)',()=>run(()=>showAssetPreview(item,host,signal)));
            if(info.texture)host.prepend(button);
        }
        if(/\.mesh\.json$/i.test(info.path)){const mesh=await projectRequest('meshInfo',{project:path,id:item.assetId},signal);if(valid())properties(host,'Malla',mesh);}
        if(/\.(animation|skeleton|morph)\.json$/i.test(info.path)){
            const file=await projectRequest('assetRead',{project:path,id:item.assetId,maxBytes:JSON_LIMIT},signal);
            if(valid())properties(host,'Subasset GLB',subassetProperties(JSON.parse(new TextDecoder().decode(assetBytes(file)))));
        }
        if(textureMime(info.path)&&!info.texture){
            const {canvas,width,height}=await previewTexture(game.engine,(id,maxBytes,signal)=>projectRequest('assetRead',{project:path,id,maxBytes},signal),item.assetId,{maxBytes:Math.min(ASSET_LIMIT,game.engine.renderer.resourcePolicy.streamingSourceBudget()),signal});
            if(valid()){
                properties(host,'Textura',{Ancho:width,Alto:height,Formato:textureMime(info.path)});
                canvas.className='inspector-raster';
                const surface=mountRasterPreview(host,canvas);
                host.prepend(surface);
            }
        }
        if(info.mediaURL&&isAudioAsset(info.path)){
            const audio=document.createElement('audio');
            audio.controls=true;
            audio.preload='metadata';
            audio.src=info.mediaURL;
            host.append(audio);
            audio.onloadedmetadata=()=>{
                if(valid())properties(host,'Audio',{Duración:Number.isFinite(audio.duration)?audio.duration.toFixed(2)+' s':'—'});
            };
        }
    }catch(e){if(valid())host.textContent=String(e.message??e);}
}
async function assetReferences(entries){
    await project.writes;
    if(project.unsaved||dirty)throw Error('Guardá la escena antes de consultar referencias');
    const report=await project.call('assetReferences',{ids:entries.filter(x=>x.assetId).map(x=>x.assetId)});
    $('referenceReport').textContent=`Assets: ${report.registered} · Escenas: ${report.scenes}\nReferencias: ${report.referenceCount}\n`+report.references.map(x=>x.from+' → '+x.to).join('\n')+`\nSin referencias detectadas: ${report.unreferencedCount}\n`+report.unreferenced.join('\n');
    $('referenceDialog').showModal();
}
async function moveAssets(entries){
    if(!entries.length||!entries.every(movableAsset))throw Error(t('La selección contiene assets vinculados no admitidos para mover'));
    const multiple=entries.length>1;
    const label=multiple?'Carpeta de destino relativa a assets':'Ruta relativa a assets';
    const path=prompt(t(label),multiple?folder:assetItemPath(entries[0]));
    if(path===null)return;
    const parts=path.split('/'),name=multiple?null:parts.pop();
    const destination=multiple?path:parts.join('/');
    const request=multiple
        ?{ids:entries.map(item=>item.assetId),folder:destination}
        :{id:entries[0].assetId,name,folder:destination};
    const moved=await project.call('assetMove',request);
    for(const item of Array.isArray(moved)?moved:[moved]){
        if(/\.js$/i.test(item.path))scriptNames.set(item.id,item.path);
    }
    treeCache=null;
    folder=destination;
    $('assetSearch').value='';
    assetSelection=null;
    await refreshAssets();
    renderInspector();
    renderTree();
}
async function editGameInterface(){
    const path=project.current.path,images=(await project.call('textureAssets')).filter(x=>['image/png','image/jpeg','image/webp'].includes(textureMime(x.path)));
    openGameInterface({info:project.current.info,images,resolveImage:(id,signal)=>hudImage((id,maxBytes,signal)=>projectRequest('assetRead',{project:path,id,maxBytes},signal),id,signal),save:async patch=>{
        if(project.current?.path!==path)throw Error('Proyecto cambiado');
        await project.saveSettings(patch);
        renderInspector();
        status('Interfaz del juego guardada');
    },reportError:error});
}
function updatePrefab(item){
    const scene=authored,path=project.current.path;
    showReferencePicker(Object.values(scene.entities).filter(n=>n.resource_id!==scene.root).map(n=>({id:n.resource_id,path:n.name+' · '+n.resource_id})),selected,id=>run(async()=>{
        if(authored!==scene||project.current?.path!==path)throw Error('Escena cambiada');
        if(!confirm('¿Actualizar este prefab conservando su GUID?'))return;
        await project.savePrefab(item.assetId,branchPrefab(scene,id));
        await refreshAssets();
        status('Prefab actualizado');
    }),()=>authored===scene&&project.current?.path===path);
}
async function showAssetPreview(item,host,signal){
    if(!confirm('La captura usa temporalmente otra instancia del mismo motor y puede aumentar la memoria. ¿Continuar?'))return;
    const path=project.current.path,running=game.running;
    if(running)await game.pause();
    try{
        const canvas=await captureAssetPreview(item,projectSource(path,authored),{signal});
        if(!signal.aborted&&host.isConnected){
            host.querySelector('.gpu-preview')?.remove();
            canvas.className='inspector-raster gpu-preview';
            host.prepend(canvas);
        }
    }finally{
        if(running&&!document.hidden&&!game.engine.deviceLoss)await game.play();
    }
}
async function inspectNativeModel(node,signal){
    const path=project.current.path,host=componentSection(inspector,'Modelo GLB nativo'),scene=authored;
    try{
        const info=await projectRequest('assetInfo',{project:path,id:node.model.asset},signal);
        if(signal.aborted||!host.isConnected)return;
        properties(host,'Fuente',{Ruta:info.path,GUID:node.model.asset,Nodos:info.model?.nodes,Animaciones:info.model?.animations.length});
        if(info.model?.animations.length){
            const choice=document.createElement('select');
            for(const [i,name] of info.model.animations.entries())choice.add(new Option(name,i));
            choice.value=String(node.model.clip??0);
            choice.onchange=()=>run(async()=>{
                if(scene!==authored)throw Error('Inspector desactualizado');
                await structural(d=>{
                    d.entities[node.resource_id].model.clip=Number(choice.value);
                });
            });
            host.append(choice);
            actionButton(host,'Previsualizar clip',()=>run(()=>showAssetPreview({id:info.path,assetId:node.model.asset,clip:Number(choice.value)},host,signal)));
        }
        if(info.model?.hierarchy?.length){
            const summary=document.createElement('details'),title=document.createElement('summary'),pre=document.createElement('pre');
            title.textContent='Subactantes GLB · sólo lectura'+(info.model.hierarchyTruncated?' (primeros 1000)':'');
            pre.textContent=info.model.hierarchy.map(n=>`${n.index}: ${n.name} · hijos: ${n.children.join(', ')}`).join('\n');
            summary.append(title,pre);
            host.append(summary);
        }
    }catch(e){
        if(!signal.aborted&&host.isConnected)host.textContent=e.message;
    }
}
function showPreferences(){
    const dialog=$('preferencesDialog');
    renderPreferences(dialog,{
        read:()=>prefs,
        change:(key,value)=>['speed','sensitivity'].includes(key)?run(()=>configurePreference(key,value)):setPreferences({[key]:value}),
        reset:()=>{if(!confirm('¿Restablecer preferencias del editor?'))return false;return run(async()=>{setPreferences(preferenceDefaults);if(game)await replace(authored);});}
    });
    dialog.showModal();
}
$('backupScene').onclick=()=>run(async()=>{await persist();const result=await project.call('sceneBackup',{name:project.current.scene});status('Copia de seguridad: '+result.name);});
$('recoverScene').onclick=()=>run(async()=>{
    const entries=await project.call('sceneBackups');
    if(!entries.length){status('No hay copias de seguridad');return;}
    const host=$('backupList');
    host.replaceChildren();
    for(const entry of entries)actionButton(host,entry.name,()=>{
        $('backupDialog').close();
        void run(async()=>{
            const name=prompt('Nombre de nueva escena','Recovered.json');
            if(!name)return;
            await project.call('sceneRecover',{backup:entry.name,name:name.endsWith('.json')?name:name+'.json'});
            await adopt(await project.openScene(name.endsWith('.json')?name:name+'.json'));
        });
    });
    $('backupDialog').showModal();
});
async function readDocument(id){const file=await project.call('assetRead',{id,maxBytes:JSON_LIMIT});return JSON.parse(new TextDecoder().decode(assetBytes(file)));}
async function placePrefab(item,parent=selected??authored.root){
    const recipe=await readDocument(item.assetId);
    await structural(d=>{
        if(d.entities[parent]?.model||branchMarked(d,parent,locked))throw Error('Padre no editable');
        const id=insertPrefab(d,recipe,parent),node=d.entities[id],position=cursorSpawnPosition(d,parent);
        if(node.matrix)node.matrix.splice(12,3,...position);else node.position=position;
        return id;
    });
}
async function savePrefab(id){
    const name=prompt('Nombre del prefab',authored.entities[id].name);
    if(!name?.trim())return;
    const recipe=branchPrefab(authored,id);
    await project.call('assetImport',{folder,name:name.trim().replace(/\.prefab\.json$/i,'')+'.prefab.json',file:new Blob([JSON.stringify(recipe)],{type:'application/json'})});
    await refreshAssets();
    status('Prefab guardado');
}
// Reuse the material schema and existing project transaction; .mat remains authoritative.
async function showMaterial(item){
    const host=document.createElement('div'),path=project.current.path;inspector.append(host);host.textContent='Cargando material…';
    const current=()=>host.isConnected&&assetSelection===item&&project.current?.path===path;
    try{
        let previous=materialDocument(await readDocument(item.assetId));const choices=await project.call('textureAssets',{ids:Object.values(previous.maps??{})});if(!current())return;
        host.replaceChildren();renderMaterialFields(host,previous,choices,document=>run(async()=>{
            if(!current())throw Error('Material no seleccionado');if(JSON.stringify(document)===JSON.stringify(previous))return;if(dirty||viewportPending)await persist();
            const saved=await project.saveMaterial(item.assetId,document);
            try{
                const next=(await project.openScene(project.current.scene)).document;
                if(next.assets?.some(a=>a.id===item.assetId)&&JSON.stringify(materialSnapshot(saved))!==JSON.stringify(materialSnapshot(previous)))await replace(next);
                previous=saved;
                status('Material guardado');
            }
            catch(e){
                try{
                    await project.saveMaterial(item.assetId,previous);
                    await replace((await project.openScene(project.current.scene)).document);
                }catch(recovery){
                    throw new AggregateError([e,recovery],'No se pudo restaurar el material');
                }
                throw e;
            }
        },{refresh:true}),v=>v,(id,apply,dropped)=>{void chooseTexture(id,apply,dropped).catch(error);},async id=>{
            if(!current())return null;
            return (await previewTexture(game.engine,(id,maxBytes,signal)=>projectRequest('assetRead',{project:path,id,maxBytes},signal),id,{maxEdge:64,maxBytes:Math.min(ASSET_LIMIT,game.engine.renderer.resourcePolicy.streamingSourceBudget())})).canvas;
        },(wrap,input,reset)=>{
            const b=document.createElement('button');
            b.type='button';
            b.className='property-clear';
            b.textContent='↶';
            b.title='Restablecer valor sugerido';
            b.onclick=()=>{
                if(current()&&!busy&&!input.matches(':disabled'))reset();
            };
            const frame=document.createElement('div');
            frame.className='inline-property label-property';
            wrap.replaceWith(frame);
            frame.append(wrap,b);
        });
    }catch(e){if(current()){host.textContent=String(e.message??e);error(e);}}
}
async function chooseTexture(id,apply,dropped,kind='texture'){
    const path=project.current.path,operation={texture:'textureAssets',environmentFace:'hdrAssets',material:'materialAssets',script:'scriptAssets',audio:'audioAssets'}[kind];
    if(!operation)throw Error('Tipo de selector inválido');
    const catalogue=await project.call(operation),items=kind==='environmentFace'?catalogue.filter(x=>isEnvironmentFaceAsset(x.path)):catalogue;if(project.current?.path!==path)return;
    if(dropped){const item=items.find(x=>x.id===id);if(!item)throw Error('Textura no registrada');await apply(item.id,item.path);return;}
    showReferencePicker(items,id,apply,()=>project.current?.path===path);
}
async function inspectMaterialReference(id){
    const scene=authored,path=project.current?.path;if(!path)return;
    const item=(await project.call('materialAssets')).find(a=>a.id===id);
    if(authored!==scene||project.current?.path!==path)return;if(!item)throw Error('Material de proyecto no disponible');
    clearAssetSelection();assetSelection={assetId:item.id,id:item.path,path:item.path,kind:'material'};selected=null;selection.clear();scenePanel=false;syncSelection();renderTree();renderInspector();controls();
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
    if(kind==='gaussianSplat'){const items=project.current?await project.call('splatAssets'):[];if(valid())return showReferencePicker(items,current,apply,valid);return;}
    if(!project.current)throw Error('Abrí un proyecto para seleccionar assets');
    return chooseTexture(current,(id,path)=>{if(valid())return apply(id,path);},false,kind);
}
function showReferencePicker(items,id,apply,valid){
    const dialog=document.createElement('dialog'),filter=document.createElement('input'),list=document.createElement('div'),close=document.createElement('button');
    filter.placeholder='Buscar';
    list.style.cssText='height:45vh;overflow:auto';
    close.textContent='Cancelar';
    dialog.append(filter,list,close);
    document.body.append(dialog);
    const rows=new VirtualRows(list);
    const draw=()=>rows.set(items.filter(x=>x.path.toLowerCase().includes(filter.value.toLowerCase())),{rowRem:2,render:item=>{
        const b=document.createElement('button');
        b.textContent=item.path;
        b.setAttribute('aria-pressed',String(item.id===id));
        b.onclick=()=>{
            dialog.close();
            if(valid())void Promise.resolve().then(()=>apply(item.id,item.path)).catch(error);
        };
        return b;
    }});
    filter.oninput=()=>{list.scrollTop=0;draw();};close.onclick=()=>dialog.close();dialog.onclose=()=>{rows.dispose();dialog.remove();};dialog.showModal();draw();filter.focus();
}
let playTab=null,playSessionId=null;
async function stopPlay(){
    const tab=playTab;
    playTab=null;
    tab?.close();
    const id=playSessionId;playSessionId=null;
    if(id&&project.current)await project.call('playSessionClose',{id});
    $('gameStop').disabled=true;
}
async function play(){
    if(!project.current||!game||busy||scriptEditor.saving)return;
    // Open synchronously in the user gesture; a pre-existing tab is reused.
    const tab=playTab&&!playTab.closed?playTab:window.open('about:blank','xactora-play');
    if(!tab)throw Error('El navegador bloqueó la pestaña');
    playTab=tab;
    tab.focus();
    busy=true;controls();
    let pendingSessionId=null;
    try{
        if(scriptEditor.dirty){
            if(!scriptEditor.doc?.filePath||scriptEditor.doc.copyOnly)throw Error('Guardá el script en un asset del proyecto antes de ejecutar');
            await scriptEditor.save();
        }
        await persist();
        await project.writes;
        const {id,scene}=await project.call('playSession',{scene:project.current.scene});
        pendingSessionId=id;
        if(tab.closed)throw Error('Se cerró la pestaña del juego');
        const url=new URL('./play.html',location.href);
        // Browser origin isolation: the Play tab cannot access editor writes.
        url.hostname='localhost';
        url.search=new URLSearchParams({project:id,scene}).toString();
        tab.location.replace(url.href);
        const previousId=playSessionId;
        playSessionId=id;
        pendingSessionId=null;
        if(previousId)await project.call('playSessionClose',{id:previousId});
        $('gameStop').disabled=false;
        status('Juego iniciado desde archivos del proyecto');
    }catch(e){
        // A session created before navigation must not survive a failed launch.
        if(pendingSessionId)await project.call('playSessionClose',{id:pendingSessionId}).catch(error);
        // Do not close a reused tab when saving fails; preserve its running game.
        if(!tab.closed&&tab.location.href==='about:blank'){tab.close();playTab=null;}
        throw e;
    }finally{busy=false;controls();}
}
const browser=projectBrowser($('projectDialog'),{request:projectRequest,lastProject:()=>readProject(localStorage),reportError:error,submit:async(mode,data)=>{
    if(busy||scriptEditor.saving)throw Error('Hay una operación en curso');
    if(!scriptEditor.canReplace())throw Error('Guardá o descartá los cambios del script');
    busy=true;controls();try{
        if(dirty||viewportPending)await persist();await project.writes;
        const result=mode==='create'?await project.create(data.base,data.name,newDocument()):await project.open(data.path);
        try{await adopt(result,{confirmed:true});}catch(e){if(mode==='create')throw Error('Proyecto creado en disco, pero no se pudo abrir: '+e.message,{cause:e});throw e;}
    }finally{busy=false;controls();}
}});
inspector.onsubmit=e=>e.preventDefault();$('newProject').onclick=()=>run(()=>browser.open('create'));$('openProject').onclick=()=>run(()=>browser.open('open'));
// Close menus when a command is chosen, another menu opens, or focus leaves
// the header. Their DOM order (not a numerical stacking priority) controls painting.
const menubar=$('menubar');for(const details of menubar.querySelectorAll('details'))details.addEventListener('toggle',()=>{
    if(details.open)for(const other of menubar.querySelectorAll('details[open]'))if(other!==details)other.open=false;
});
const closeMenus=()=>{for(const details of menubar.querySelectorAll('details[open]'))details.open=false;};
menubar.addEventListener('click',e=>{
    if(e.target.closest('.dropdown button,.dropdown a'))closeMenus();
});document.addEventListener('pointerdown',e=>{if(!menubar.contains(e.target))closeMenus();});document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMenus();});
$('demo').onclick=()=>run(async()=>{
    if(dirty||viewportPending)await persist();
    view=structuredClone(viewportDefaults);
    previewCamera=false;
    $('preview').setAttribute('aria-pressed','false');
    treeAnchor=null;
    scenePanel=false;
    locked.clear();
    hiddenBranches.clear();
    await newGame(null,newDocument('Demo'));
    project.current=null;
    selected=null;
    selection.clear();
    resetHistory();
    dirty=false;
    renderTree();
    renderScenes();
    renderInspector();
    await refreshAssets();
    $('projectName').textContent='Demo sin guardar';
    $('projectDialog').close();
    notice('');
    status('Demo · Abrí un proyecto para guardar o jugar');
});
$('save').onclick=()=>run(async()=>{await persist();});$('downloadScene').onclick=()=>download(snapshotJSON(authored),project.current?.scene??'Main.json');
$('gamePlay').onclick=()=>{void play().catch(error);};
$('exportGame').onclick=()=>run(createProjectBuild);
async function createProjectBuild(){
    if(!project.current)throw Error('Abrí un proyecto antes de crear el build');
    if(scriptEditor.dirty){
        if(!scriptEditor.doc?.filePath||scriptEditor.doc.copyOnly)throw Error('Guardá el script antes de crear el build');
        await scriptEditor.save();
    }
    if(!confirm('¿Exportar el juego a la carpeta build/ del proyecto? Se reemplazará el build anterior y se incluirán los scripts del proyecto.'))return;
    await persist();
    await project.writes;
    status('Generando build…');
    const result=await project.call('projectBuild',{trustedScripts:true});
    status('Build creado: '+result.path);
    const message=`Build creado correctamente\n${result.path}\n${result.files.length} archivos · ${result.totalBytes} bytes`;
    if(confirm(message+'\n\n¿Copiar la ruta al portapapeles?')){
        try{await navigator.clipboard.writeText(result.path);}catch(e){status('Build creado, pero no se pudo copiar la ruta: '+e.message);}
    }
}
async function createScene(){const name=prompt('Nombre de escena','Scene');if(!name)return;await persist();await adopt(await project.createScene(name.endsWith('.json')?name:name+'.json',newDocument(name)));}
$('newScene').onclick=$('addScene').onclick=()=>run(createScene);
$('openSceneJSON').onclick=()=>$('sceneJSONFile').click();$('sceneJSONFile').onchange=e=>{
    const file=e.target.files[0];
    e.target.value='';
    if(!file)return;
    void run(async()=>{
        if(!game||file.size>SCENE_LIMIT)throw Error('Escena no disponible o supera 8 MiB');
        if(!confirm('Cargar este JSON en la escena activa? Los cambios se podrán deshacer.'))return;
        const next=textValidationDocument('scene',await file.text()),previous=snapshotJSON(authored);
        if(previewCamera)await toggleCameraPreview();
        await replace(next,next.metadata.editorViewport??viewportDefaults);
        selection.clear();
        selected=null;
        locked.clear();
        hiddenBranches.clear();
        applyVisibility(game.engine);
        syncSelection();
        renderTree();
        renderInspector();
        remember(previous);
        dirty=true;
        await persist();
    });
};
$('undo').onclick=()=>run(()=>history(undo,redo));$('redo').onclick=()=>run(()=>history(redo,undo));$('duplicate').onclick=()=>run(()=>structural(d=>{
    let id;
    for(const root of selectedRoots())id=duplicateBranch(d,root);
    return id;
}));$('remove').onclick=()=>{
    if(confirm('¿Eliminar los Actantes seleccionados y sus hijos?'))void run(()=>structural(d=>{
        for(const root of selectedRoots())removeBranch(d,root);
    }));
};
$('primitiveMenu').onclick=()=>{
    if(!game||busy)return;
    const button=$('primitiveMenu');
    if(button.getAttribute('aria-expanded')==='true'){menu.close();return;}
    const r=button.getBoundingClientRect();
    menu.open(creationMenu(selected??authored.root),r.left,r.bottom,button);
};
$('gameStop').onclick=()=>run(stopPlay);$('gameInterface').onclick=()=>run(editGameInterface);$('projectSettings').onclick=()=>{if(project.current&&!busy)selectPanel('project');};
$('sceneSettings').onclick=()=>selectPanel('scene');$('filter').oninput=renderTree;function showHierarchyFilters(open){
    $('hierarchySearchOptions').hidden=!open;
    $('hierarchyFilter').setAttribute('aria-expanded',String(open));
}
$('hierarchyFilter').onclick=()=>showHierarchyFilters($('hierarchySearchOptions').hidden);$('smartSearch').onchange=renderTree;document.addEventListener('pointerdown',e=>{
    if(!$('hierarchySearchOptions').hidden&&!e.target.closest('#hierarchySearchOptions,#hierarchyFilter'))showHierarchyFilters(false);
});for(const box of document.querySelectorAll('[data-search-field]'))box.onchange=renderTree;$('searchSelectAll').onclick=()=>{
    const boxes=[...document.querySelectorAll('[data-search-field]')],checked=!boxes.every(b=>b.checked);
    for(const box of boxes)box.checked=checked;
    renderTree();
};
for(const b of document.querySelectorAll('[data-tree-tab]'))b.onclick=()=>{
    for(const tab of document.querySelectorAll('[data-tree-tab]'))tab.setAttribute('aria-pressed',String(tab===b));
    $('hierarchy').hidden=b.dataset.treeTab!=='hierarchy';
    $('scenes').hidden=b.dataset.treeTab!=='scenes';
};
$('refreshAssets').onclick=()=>run(refreshAssets);
$('assetSearch').oninput=()=>{
    assetRequest?.abort();
    clearTimeout(assetSearchTimer);
    assetItems=[];
    assetSelected.clear();
    assetAnchor=null;
    assetSelection=null;
    $('assets').scrollTop=0;
    renderAssets();
    if(!selected&&!scenePanel)renderInspector();
    assetSearchTimer=setTimeout(()=>void refreshAssets().catch(error),180);
};
$('assetViewToggle').onclick=()=>{
    const host=$('assets'),grid=!host.classList.contains('asset-grid'),button=$('assetViewToggle');
    host.classList.toggle('asset-grid',grid);
    host.classList.toggle('asset-detail',!grid);
    host.scrollTop=0;
    button.dataset.icon=grid?'list':'tiles';
    button.title=grid?'Vista detalle':'Iconos grandes';
    button.setAttribute('aria-label',button.title);
    renderAssets();
};
async function dropAsset(id,parent=selected??authored.root){
    const item=assetItems.find(x=>x.assetId===id);
    if(!item)throw Error('Asset no disponible');
    if(isGaussianSplatAsset(item.id))await addSplat(item,parent);else if(/\.glb$/i.test(item.id))await addModel(item,parent);else if(isPrefabAsset(item.id))await placePrefab(item,parent);else throw Error('Asset no instanciable');
}
canvas.addEventListener('dragover',e=>{if(!busy&&e.dataTransfer.types.includes('application/x-xactora-place')){e.preventDefault();e.dataTransfer.dropEffect='copy';}});
canvas.addEventListener('drop',e=>{if(!e.dataTransfer.types.includes('application/x-xactora-place'))return;e.preventDefault();void run(()=>dropAsset(e.dataTransfer.getData('application/x-xactora-place')));});
// Validate replacement with the existing common loader before any disk mutation.
async function replaceImported(target,file){
    if(!game)throw Error('Motor no disponible');const model=/\.glb$/i.test(target.path),mime=textureMime(target.path);
    if(!model&&!mime)throw Error('El archivo ya existe; usá el editor de texto o importá otro nombre');
    if(!confirm('Reemplazar '+target.path+' conservando su GUID? Se comprobará con una instancia temporal del motor y luego se recargará la escena. Puede aumentar el pico de memoria.'))return false;
    await persist();await project.writes;const args={id:target.id,name:file.name,file},op=model?'modelReimport':'textureReplace';
    const plan=model?await project.call(op,{...args,preview:true,scene:project.current.scene}):null;
    if(model&&!plan.changed)return true;
    const source=projectSource(project.current.path,authored),read=source.readAsset,running=game.running;
    source.readAsset=async(id,maxBytes,signal,options)=>{
        signal?.throwIfAborted();
        if(id===target.id){
            if(model)return {path:target.path,blob:file,reimport:true};
            if(file.size>maxBytes)throw Error('Textura supera presupuesto de lectura');
            return {path:target.path,bytes:new Uint8Array(await file.arrayBuffer())};
        }
        if(plan&&Object.hasOwn(plan.materials,id))return {path:'candidate.mat',bytes:new TextEncoder().encode(JSON.stringify(plan.materials[id]))};
        return read(id,maxBytes,signal,options);
    };
    // Validation must not populate the project's derivatives with candidate data.
    delete source.textureCache;
    if(running)await game.pause();try{const image=await captureAssetPreview({id:target.path,assetId:target.id},source);image.width=image.height=1;}finally{if(running&&!document.hidden)await game.play();}
    await project.enqueueWrite(()=>project.call(op,model?{...args,scene:project.current.scene}:args));
    try{
        const next=await project.openScene(project.current.scene);
        await refreshView();
        await newGame(next.path,next.document,next.info.gameSettings);
        project.adopt(next);
        resetHistory();
        dirty=false;
        syncSelection();
        renderTree();
        renderScenes();
        renderInspector();
    }
    catch(e){await stopUnavailableScene(Error('Archivo reemplazado en disco; no se pudo recargar la escena. Reabrí el proyecto: '+e.message,{cause:e}));}return true;
}
async function importFiles(files){
    const done=[],failed=[];
    for(const file of files){
        try{
            if(file.size<1||file.size>ASSET_LIMIT)throw Error('Tamaño fuera del límite de importación');
            const target=await project.call('assetImportTarget',{folder,name:file.name});
            if(target){
                if(await replaceImported(target,file))done.push(file.name+' · reemplazado');
            }else{
                await project.call('assetImport',{folder,name:file.name,file});
                done.push(file.name);
            }
        }catch(e){failed.push(file.name+': '+e.message);if(!game)break;}
    }
    await refreshAssets();
    $('importReport').textContent=[...done,...failed.map(x=>'ERROR: '+x)].join('\n')||'Sin cambios';
    $('importDialog').showModal();
    status(done.length+' importados / '+failed.length+' errores');
}
$('importAssets').onclick=()=>$('assetFiles').click();$('assetFiles').onchange=e=>{const files=[...e.target.files];e.target.value='';if(files.length)void run(()=>importFiles(files));};
$('assets').addEventListener('dragover',e=>{
    if(project.current&&!busy&&e.dataTransfer.types.includes('Files'))e.preventDefault();
});$('assets').addEventListener('drop',e=>{
    if(project.current&&!busy&&e.dataTransfer.files.length){
        e.preventDefault();
        void run(()=>importFiles([...e.dataTransfer.files]));
    }
});
$('cancelNewAsset').onclick=()=>$('newAssetDialog').close();$('newAsset').onclick=()=>{
    $('newAssetForm').reset();
    $('newAssetDialog').showModal();
};$('newAssetForm').onsubmit=e=>{
    e.preventDefault();
    const {kind,name}=Object.fromEntries(new FormData(e.currentTarget));
    void run(async()=>{
        await project.createAsset(folder,kind,name);
        $('newAssetDialog').close();
        await refreshAssets();
    });
};
$('workspaceEffects').onclick=()=>run(showEffects);$('workspaceScripts').onclick=()=>run(showScripts);$('workspaceViewport').onclick=()=>run(showViewport);$('workspaceSettings').onclick=()=>showPreferences();$('showScripts').onclick=()=>run(showScripts);$('showViewport').onclick=()=>run(showViewport);for(const b of document.querySelectorAll('[data-script-command]'))b.onclick=()=>scriptEditor.command(b.dataset.scriptCommand);
for(const key of ['grid','icons'])$(key).onclick=()=>{if(!gizmos)return;setPreferences({[key]:!gizmos[key]});};
async function setViewPose(pose){
    if(previewCamera){
        previewCamera=false;
        $('preview').setAttribute('aria-pressed','false');
        await replace(authored,pose);
        if(project.current)await persist();
        return;
    }
    const running=game.running;
    if(running)await game.pause();
    try{
        await game.editActant(viewportId,pose);
        view=structuredClone(pose);
    }finally{if(running&&!document.hidden)await game.play();}
    if(project.current)await persist();
}
async function frameSelection(){
    const targets=selectedRoots().map(id=>game.engine.world.guids.get(id)).filter(Boolean);
    if(!targets.length)throw Error('Selección sin representación');
    const {low,high}=gizmos.selectionBounds(targets,{framing:true}),center=low.map((v,i)=>(v+high[i])/2),radius=Math.hypot(...high.map((v,i)=>v-center[i]));
    if(!Number.isFinite(radius))throw Error('Límites no disponibles');
    await refreshView();
    const [pitch,yaw]=view.rotation,f=flyAxes(yaw,pitch).forward,d=Math.max(2,Math.min(1000,radius*3.5*Math.max(1,canvas.clientHeight/Math.max(1,canvas.clientWidth))));
    const position=center.map((v,i)=>v-f[i]*d);
    await setViewPose({position,rotation:[pitch,yaw,0]});
}
async function toggleCameraPreview(){
    const before=previewCamera;
    if(!before&&!Object.values(authored.entities).some(node=>{
        if(!node.components.camera||node.components.camera.enabled===false)return false;
        for(let id=node.resource_id;id!==null;id=authored.entities[id].parent)if(!authored.entities[id].enabled)return false;
        return true;
    }))throw Error('La escena no tiene una cámara activa');
    if(viewportPending&&project.current)await persist();else await refreshView();
    previewCamera=!previewCamera;
    try{
        await replace(authored);
        $('preview').setAttribute('aria-pressed',String(previewCamera));
    }catch(e){previewCamera=before;await replace(authored);throw e;}
}
$('resetView').onclick=()=>run(()=>setViewPose(structuredClone(viewportDefaults)));$('frame').onclick=()=>run(frameSelection);$('preview').onclick=()=>run(toggleCameraPreview);$('snap').onclick=()=>setPreferences({snap:!prefs.snap});$('space').onclick=()=>{
    gizmoSpace=gizmoSpace==='world'?'local':'world';
    gizmos.setSpace(gizmoSpace);
    $('space').dataset.icon=gizmoSpace==='local'?'local':'global';
    $('space').title=gizmoSpace==='local'?'Espacio local':'Espacio global';
};$('pivot').onclick=()=>{
    gizmoPivot=gizmoPivot==='center'?'active':'center';
    gizmos.setPivot(gizmoPivot);
    $('pivot').setAttribute('aria-pressed',String(gizmoPivot==='active'));
};$('cursor').onclick=()=>selectCursor();$('copyBranch').onclick=copyBranch;$('pasteBranch').onclick=()=>run(pasteBranch);

$('expandView').onclick=()=>{
    $('expandView').setAttribute('aria-pressed',String($('viewport').classList.toggle('expanded')));
};$('toggleStats').onclick=()=>setPreferences({stats:!prefs.stats});$('theme').onclick=()=>showPreferences();$('help').onclick=()=>$('helpDialog').showModal();
function selectCursor(){
    if(!game||busy||previewCamera)return;
    gizmoMode='translate';
    gizmos.setMode(gizmoMode);
    for(const b of document.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===gizmoMode));
    selectPanel('cursor');
}
// Coalesce input: at most one outstanding Worker edit and one latest patch.
// No scene reload, history entry or disk write for each pointer movement.
let dragJob=null;
const coords=e=>{const r=canvas.getBoundingClientRect();return [(e.clientX-r.left)*gizmos.w/r.width,(e.clientY-r.top)*gizmos.h/r.height];};
const gesturePatch=target=>Object.fromEntries(transformKeys.map(k=>[k,[...target.transform[k]]]));
const gestureEntries=job=>job.targets.map((target,i)=>({guid:job.ids[i],patch:gesturePatch(target)}));
function drainDrag(job){
    if(job.work)return job.work;
    job.work=(async()=>{
        try{
            await job.paused;
            while(job.pending){
                const patch=job.pending;
                job.pending=null;
                job.accepted=(await game.editActants(patch)).actants;
            }
        }catch(e){job.error=e;job.pending=null;}
    })().finally(()=>{
        job.work=null;
        if(job.pending&&!job.error)drainDrag(job);
    });
    return job.work;
}
async function finishDrag(cancel=false){
    const job=dragJob;if(!job||job.finishing)return;job.finishing=true;
    if(cancel){gizmos.cancel();job.pending=job.initial;}else{gizmos.end();job.pending=gestureEntries(job);}
    try{await drainDrag(job);while(job.work)await job.work;if(job.error)throw job.error;
        if(!cancel&&job.accepted){
            for(const actor of job.accepted){
                if(actor.guid===cursorId)(authored.metadata??={}).editorCursor=actor.transform.position;else for(const key of transformKeys)authored.entities[actor.guid][key]=actor.transform[key];
            }
            remember(job.previous);
            dirty=true;
        }
    }catch(e){error(e);try{await game.editActants(job.initial);}catch(recovery){error(recovery);}}
    finally{
        dragJob=null;
        try{if(dirty&&!cancel)await persist();}catch(e){error(e);}
        try{if(job.running&&!document.hidden)await game.play();}catch(e){error(e);}
        busy=false;
        controls();
        renderInspector();
        syncSelection();
    }
}
for(const button of document.querySelectorAll('[data-mode]'))button.onclick=()=>{
    if(!gizmos||busy||scenePanel==='cursor'&&button.dataset.mode!=='translate')return;
    gizmoMode=button.dataset.mode;
    gizmos.setMode(gizmoMode);
    controls();
    for(const b of document.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b===button));
};
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('pointerdown',e=>{canvas.focus();if(e.button===2&&game&&!busy&&!previewCamera){
    if(project.current)viewportPending=true;
    clearViewportTimer();
    void game.engine.input.requestPointerLock().catch(error);
    return;
}if(e.button!==0||!gizmos||busy||previewCamera)return;
    const p=coords(e),target=gizmos.editTarget;
    if(target&&gizmos.begin(...p)){
        e.preventDefault();
        busy=true;
        controls();
        canvas.setPointerCapture(e.pointerId);
        const running=game.running,ids=scenePanel==='cursor'?[cursorId]:selectedRoots(),targets=gizmos.editGroup??[target];
        dragJob={ids,targets,previous:snapshotJSON(authored),running,paused:running?game.pause():Promise.resolve(),pending:null,work:null};
        dragJob.initial=gestureEntries(dragJob);
        drainDrag(dragJob);
        return;
    }
    const actor=gizmos.pick(...p);
    if(actor?.guid===cursorId){selectCursor();return;}
    const picked=authoredPickId(actor);
    if(picked&&!branchMarked(authored,picked,locked))select(picked,e.ctrlKey||e.metaKey||e.shiftKey);
});
canvas.addEventListener('pointermove',e=>{
    if(!gizmos)return;
    if(dragJob&&!dragJob.finishing&&!dragJob.error){
        if(gizmos.move(...coords(e),e.shiftKey||prefs.snap)){
            dragJob.pending=gestureEntries(dragJob);
            drainDrag(dragJob);
        }
    }else if(!busy)gizmos.move(...coords(e));
});
canvas.addEventListener('pointerup',e=>{if(e.button===0&&dragJob)void finishDrag();});
window.addEventListener('pointerup',e=>{if(e.button!==2)return;if(document.pointerLockElement===canvas)game?.engine.input.exitPointerLock();if(viewportPending)scheduleViewportSave();});
canvas.addEventListener('pointercancel',()=>{void finishDrag(true);scheduleViewportSave();});
canvas.addEventListener('wheel',scheduleViewportSave,{passive:true});
document.addEventListener('pointerlockchange',()=>{
    if(document.pointerLockElement===canvas){
        if(project.current&&!previewCamera)viewportPending=true;
        clearViewportTimer();
    }else if(viewportPending)scheduleViewportSave();
});
window.addEventListener('blur',()=>{if(viewportPending)scheduleViewportSave();});
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&dragJob){e.preventDefault();void finishDrag(true);}});
function splitter(id,move){const el=$(id);el.onpointerdown=e=>{el.setPointerCapture(e.pointerId);};el.onpointermove=e=>{if(el.hasPointerCapture(e.pointerId))move(e);};}
splitter('splitLeft',e=>document.documentElement.style.setProperty('--left',panelWidth('left',e.clientX,innerWidth,$('panelatributes').clientWidth)+'px'));splitter('splitRight',e=>document.documentElement.style.setProperty('--right',panelWidth('right',innerWidth-e.clientX,innerWidth,$('panelactant').clientWidth)+'px'));splitter('splitAssets',e=>{
    const r=$('centerWorkspace').getBoundingClientRect();
    document.documentElement.style.setProperty('--asset-height',Math.max(120,Math.min(r.height*.7,r.bottom-e.clientY))+'px');
});
window.addEventListener('keydown',e=>{
    if(e.target.matches('input,textarea,select')||e.target.isContentEditable||$('viewport').hidden||busy||document.querySelector('dialog:modal')||e.repeat||document.pointerLockElement===canvas)return;
    const ctrl=e.ctrlKey||e.metaKey,key=e.key.toLowerCase();
    if(e.key==='Escape'){if(!$('hierarchySearchOptions').hidden){showHierarchyFilters(false);return;}$('viewport').classList.remove('expanded');$('expandView').setAttribute('aria-pressed','false');return;}
    if(ctrl&&key==='s'){e.preventDefault();$('save').click();}
    else if(ctrl&&(key==='z'||key==='y')){e.preventDefault();(key==='y'||e.shiftKey?$('redo'):$('undo')).click();}
    else if(ctrl&&key==='d'){e.preventDefault();$('duplicate').click();}
    else if(ctrl&&key==='c'&&!window.getSelection()?.toString()){e.preventDefault();$('copyBranch').click();}
    else if(ctrl&&key==='v'){e.preventDefault();$('pasteBranch').click();}
    else if(key==='f')$('frame').click();else if(e.key==='Delete')$('remove').click();
    else if(e.target===canvas&&!ctrl){
        const mode={w:'translate',e:'rotate',r:'scale'}[key];
        if(mode)document.querySelector(`[data-mode="${mode}"]`)?.click();else if(key==='x')$('space').click();else if(key==='p')$('pivot').click();
    }
});
// No independent animation timer: use the common presentation callbacks for UI counters.
let lastStat=0,statsSession=null,statsMinFrame=0,lastGeometryFrame=null;
function stats(){
    if(!game||!prefs.stats)return;
    const e=game.engine,r=e.renderer,now=performance.now(),ms=e.frameTimeMs;
    if(statsSession!==e.sceneGeneration){
        statsSession=e.sceneGeneration;
        statsMinFrame=r.renderSerial+1;
        lastStat=-Infinity;
    }
    // Show completed GPU samples immediately, without scheduling more readbacks.
    const frame=r.geometryMetrics?.frame;
    const refresh=now-lastStat>=500;
    if(refresh||frame!==lastGeometryFrame){
        lastGeometryFrame=frame;
        const geometry=geometryStatDisplay(r,now,statsMinFrame,prefs.language);
        $('statTriangles').textContent=geometry.triangles;
        $('statTriangles').title=geometry.title;
        $('statMeshDraws').textContent=geometry.draws;
        $('statRejected').textContent=geometry.rejected;
        $('statLODInstances').textContent=geometry.lodInstances;
        $('statLODSaved').textContent=geometry.lodSaved;
        $('statImpostors').textContent=geometry.impostors;
        $('statImpostorSaved').textContent=geometry.impostorSaved;
    }
    if(!refresh)return;
    lastStat=now;
    const s=r.stats,gpu=s?.gpuTiming;
    $('statFPS').textContent=ms>0?(1000/ms).toFixed(1):'—';
    $('statDraws').textContent=s?.drawCalls??'—';
    $('statFrame').textContent=ms>0?ms.toFixed(2):'—';
    $('statCPU').textContent=Number.isFinite(s?.cpuSubmitMs)?s.cpuSubmitMs.toFixed(2):'—';
    $('statGPU').textContent=Number.isFinite(gpu?.gpuMs)&&now-gpu.timestamp<=2500?gpu.gpuMs.toFixed(2):'—';
    $('statMeshDraws').title=prefs.language==='en'?'Nonempty scene mesh draws after culling and LOD':'Draws de malla con instancias después de culling y LOD';
    $('statDraws').title=prefs.language==='en'?'All passes, including empty indirect draws':'Todos los pases, incluidos los draws indirectos vacíos';
    $('statVRAM').textContent=(r.resources.bytes/1048576).toFixed(2)+' MiB';
    $('statHeap').textContent=performance.memory?(performance.memory.usedJSHeapSize/1048576).toFixed(2)+' MiB':'—';
}
$('closeStats').onclick=()=>setPreferences({stats:false});bindFloatingDrag($('viewStats'),$('viewStats'),$('viewStats').parentElement);
let profileReport=null;async function showProfiler(){
    const engine=game.engine;
    const host=$('profilerReport');
    profileReport=await renderProfiler(host,engine,{undoStates:undo.length,redoStates:redo.length,historyJSONChars:historyChars,pendingWrites:project.pendingWrites});
    $('cpuProfileCapture').textContent=engine.renderer.cpuProfiler.enabled?'Detener registro CPU':'Iniciar registro CPU';
    if(!$('profilerDialog').open)$('profilerDialog').show();
}
$('profiler').onclick=()=>run(showProfiler);$('refreshProfiler').onclick=()=>run(showProfiler);$('cpuProfileCapture').onclick=()=>run(async()=>{
    const profiler=game.engine.renderer.cpuProfiler;
    if(profiler.enabled){
        await showProfiler();
        profiler.configure(false);
        $('cpuProfileCapture').textContent='Iniciar registro CPU';
    }else{profiler.configure(true);$('profilerDialog').close();}
});$('downloadProfiler').onclick=()=>{
    if(profileReport)download(JSON.stringify(profileReport,null,2),'xactora-editor-performance.json');
};
// Install once per engine at creation, before its scene opens.
function resumePendingViewport(){
    if(!viewportResumePending||busy)return;
    viewportResumePending=false;
    if(!game||document.hidden||$('viewport').hidden||game.engine.deviceLoss)return;
    const current=game;
    // Use the normal authoring lock so a new edit cannot race automatic resume.
    void run(()=>current.play({when:()=>game===current&&!document.hidden&&!$('viewport').hidden}));
}
document.addEventListener('visibilitychange',()=>{
    if(document.hidden){viewportResumePending=false;clearViewportTimer();return;}
    if(effectsEditor.game){if(effectsEditor.wantsPlaying&&!effectsEditor.game.running)void run(()=>effectsEditor.game?.play());return;}
    viewportResumePending=true;resumePendingViewport();if(viewportPending)scheduleViewportSave();
});
window.addEventListener('pagehide',()=>{void effectsEditor.hide();void game?.dispose();});
window.addEventListener('beforeunload',e=>{if(dirty||viewportPending||project.pendingWrites||project.unsaved||scriptEditor.dirty){e.preventDefault();e.returnValue='';}});
for(const e of document.querySelectorAll('header button,header summary, .panel-head button,.panel-head h2, footer button')){
    const text=[...e.childNodes].find(n=>n.nodeType===3&&n.textContent.trim());
    if(text)e.dataset.i18n=text.textContent.trim();
}
applyPreferences();controls();void run(async()=>{
    const last=readProject(localStorage);
    let recovery='';
    if(last){
        try{
            await adopt(await project.open(last.path,last.scene));
            return;
        }catch(e){
            error(e);
            recovery='No se pudo reabrir '+last.name+': '+e.message;
        }
    }
    await browser.open('open',recovery);
});
