import { ProjectResources, referencedAssets, assetBytes, decodeAsset } from './project-resources.js';
import { renderMaterialFields, materialDocument, textureMime, isMaterialAsset, sameMaterialMaps } from './material.js';
import { ProjectSession, readProject, writeProject, clearProject, ASSET_LIMIT, JSON_LIMIT, SCENE_LIMIT } from './projects.js';
import { setLanguage, t } from './i18n.js';
import { sceneModelRoot, xactoraengine, Gizmos, boxGeometry, sphereGeometry } from '../src/engine.js';
import { AssetBrowser, renderAssetInspector, isPreview3D } from './assets.js';
import { ContextMenu } from './context-menu.js';
import { renderHierarchy, isHierarchyBranch, setHierarchyCollapsed } from './hierarchy.js';
import { VirtualRows } from './virtual-rows.js';
import { SceneSession } from './session.js';
import { isPrefabAsset, prefabDocument } from './scenes.js';
import { renderInspector, componentPatch, componentDefaults, componentLabel } from './inspector.js';
import { runEditorAudit } from './audit.js';
import { previewAsset3D, previewCanvas, PREVIEW_SIZE, PreviewQueue } from './preview.js';
import { defaults, normalizePreferences, readPreferences, writePreferences } from './preferences.js';
import { viewAngles, flyAxes, flyDelta, panelWidth } from './navigation.js';
const $=id=>document.getElementById(id), canvas=$('sceneCanvas');
// The editor owns context menus, including while WebGPU is unavailable.
document.addEventListener('contextmenu',ev=>ev.preventDefault());
const MAX_FILE=JSON_LIMIT, HISTORY_LIMIT=24, HISTORY_CHARS=8*1024*1024;
const status=(text,error=false)=>{const el=$('status'),message=t(text);el.textContent=el.title=message;el.className=error?'error':'';const dialog=document.querySelector('dialog[open] .dialog-error');if(dialog)dialog.textContent=error?message:'';};
let engine,session,gizmos,selected,viewCamera,starter,assetBrowser,busy=false,layer='viewport';
const project=new ProjectSession(undefined,saving=>{$('savingIndicator').hidden=!saving;}),previewQueue=new PreviewQueue(()=>!game&&!busy&&!actionDepth&&!fly&&dragPointer===null&&layer==='viewport'&&!document.hidden&&!document.querySelector('dialog[open]')&&!!project.current&&!engine.disposed&&!engine.deviceLoss);
let actionDepth=0,game=null,actantMenu,actantClipboard=null;
const previewDone=new Map(),warmAssets=new Map();
const storage=(()=>{try{return window.localStorage;}catch{return null;}})();
let modelTarget=null, retryPreview=null, interactivePreviewKey=null;
let selectedScene=null, projectBase='', projectMode='create', projectResources=null, builtinAssets;
const activeAsset=()=>assetBrowser?.selection??null;
const externalSelection=()=>activeAsset()||selectedScene;
const reportError=error=>{status(error.message??String(error),true);console.error(error);};
let preferences={...defaults};
let yaw=0,pitch=0,speed=defaults.speed,fly=null,dragPointer=null,dragState=null;
let revealSelection=false,scriptNames=new Map(),scriptSearchSerial=0;
const collapsed=new Set(),transformInputs=[],undo=[],redo=[];
const action=(fn,gameControl=false)=>async(...args)=>{
    if((game&&!gameControl)||(gameControl&&actionDepth)||busy||!session||!project.current||engine.disposed||engine.deviceLoss)return;
    actionDepth++;
    try{
        const draining=previewQueue.cancel();if(draining){busy=true;try{await draining.catch(()=>{});}finally{busy=false;}}
        await fn(...args);
    }catch(error){reportError(error);}finally{actionDepth--;resumePreviews();}
};
function component(type,data){return {type,data:{enabled:true,...data}};}
function add(kind,parent=externalSelection()||selected===session.cursor?session.root:selected){
    const types={group:['Group',[]],box:['Cube',[component('render',{mesh:'box',material:'matte',color:[.85,.38,.16,1],castShadows:true,receiveShadows:true})]],sphere:['Sphere',[component('render',{mesh:'sphere',material:'matte',color:[.2,.55,.9,1],castShadows:true,receiveShadows:true})]],camera:['Camera',[component('camera',{near:.1,far:100,fov:60})]]};
    if(!types[kind]){
        if(!['point','directional','spot','ambient'].includes(kind))throw Error('Tipo de actante desconocido');
        const data={type:kind,color:[1,1,1],intensity:kind==='ambient'?.3:kind==='directional'?3:12,castShadows:kind==='directional'};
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
    const ambient=add('ambient',root);ambient.name='Ambient';ambient.transform.setPosition(2,2,2);ambient.updateComponent('light',{color:[.55,.65,1]});
    add('camera',root).transform.setPosition(0,1.7,-2);
}
function editorView(){engine.camera=viewCamera;gizmos.enabled=true;$('preview').setAttribute('aria-pressed','false');}
function setView(position,target){const a=viewAngles(position,target);yaw=a.yaw;pitch=a.pitch;viewCamera.transform.setPosition(...position).setRotation(pitch,yaw,0);editorView();}
function resetView(){setView([-6,5,-5],[0,.5,3]);}
function frameSelection(){
    const e=selected;if(!e||externalSelection())return;const m=e.transform.update(),p=Array.from(m.subarray(12,15)),mesh=e.getComponent('render')?.mesh;
    const radius=(mesh?.boundsRadius??mesh?.radius??1)*Math.max(Math.hypot(m[0],m[1],m[2]),Math.hypot(m[4],m[5],m[6]),Math.hypot(m[8],m[9],m[10]));
    const f=flyAxes(yaw,pitch).forward,d=Math.max(2,Math.min(1000,radius*3.5));setView(p.map((v,i)=>v-f[i]*d),p);
}
function snapshotJSON(document){
    const json=JSON.stringify(document);if(new Blob([json]).size>SCENE_LIMIT)throw Error('Escena supera 8 MiB');return json;
}
function capture(document=session.document()){
    const json=snapshotJSON(document);
    return {json,guid:selected===session.cursor?null:(selected??session.root).guid,assetIds:referencedAssets(document)};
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
function autoSave(document){if(game)throw Error('Cannot save gameplay state');project.save(document,{takeOwnership:true}).catch(reportError);}
function record(before){
    const document=session.document();
    if(snapshotJSON(document)!==before.json){
        const evicted=boundedPush(undo,before),branched=redo.length>0;redo.length=0;
        if(evicted||branched)pruneHistoryResources(document);
        autoSave(document);
    }
}
function restore(state){const document=JSON.parse(state.json),root=session.replace(document);editorView();gizmos.setSelection(null);gizmos.root=root;gizmos.cursor=session.cursor;select(state.guid===null?session.cursor:engine.world.guids.get(state.guid),false);return document;}
function historyMove(from,to){
    if(!from.length)return;
    const current=capture(),next=from.at(-1),document=restore(next);from.pop();
    if(boundedPush(to,current))pruneHistoryResources(document);
    autoSave(document);refresh();
}
function edit(fn){
    const before=capture();
    try{fn();record(before);refresh();}
    catch(error){try{if(snapshotJSON(session.document())!==before.json)restore(before);}catch{restore(before);}refresh();throw error;}
}
function select(e,updateUI=true){
    assetBrowser?.clear();selectedScene=null;
    if(!session.contains(e))e=session.root;
    e=sceneModelRoot(e)??e;
    if(selected!==e&&engine.camera!==viewCamera)editorView();
    gizmos.setSelection(e);selected=e;revealSelection=true;if(e===session.cursor)setMode('translate');for(let p=e.parent;p;p=p.parent)collapsed.delete(p.guid);if(updateUI)refresh();
}
function refreshTree(){
    $('entityCount').textContent=renderHierarchy($('tree'),session.root,{
        filter:$('filter').value,search:{fields:searchFields(),smart:$('smartSearch').checked,scriptNames},collapsed,reveal:revealSelection,cursor:session.cursor,selected:externalSelection()?null:selected,
        context:action((e,ev)=>{select(e);openPrimitiveMenu(ev);}),
        select:action(e=>select(e)),frame:action(e=>{select(e);frameSelection();}),
        move:action((child,parent,before)=>edit(()=>{session.reparent(child,parent,before);select(child,false);status('Jerarquía actualizada · TRS local conservado');}))
    });
    revealSelection=false;
}
function refreshScenes(){
    const list=$('sceneList');list.replaceChildren();
    const current=project.current;if(!current)return;
    const root=document.createElement('button');root.type='button';root.dataset.icon='open-project';root.dataset.projectNode='';root.textContent=current.name;root.title=current.info?.file??current.path;root.setAttribute('aria-pressed',String(selectedScene?.project===true));
    root.onclick=action(async()=>{await project.writes;current.info=await project.call('projectInfo');assetBrowser.clear();selectedScene={project:true};gizmos.setSelection(null);refreshTree();refreshScenes();refreshInspector();});
    list.append(root);
    const children=document.createElement('div');children.className='project-scenes';children.setAttribute('role','group');children.setAttribute('aria-label',t('Escenas'));
    const entries=current.scenes.map(e=>({...e,id:e.name,active:e.name===current.scene}));
    for(const entry of entries){
        const b=document.createElement('button');b.type='button';b.dataset.icon='scene';b.dataset.sceneNode=entry.name;b.textContent=entry.name;const count=document.createElement('span');count.className='count';count.textContent=entry.active?$('entityCount').textContent:entry.count??'—';b.append(count);b.setAttribute('aria-pressed',String(selectedScene?.id===entry.id||!selectedScene&&entry.active));
        b.onclick=()=>{
            if(game||busy||project.current!==current||engine.disposed||engine.deviceLoss)return;
            // Selection is metadata-only. Don't lock out the following dblclick while a preview drains.
            assetBrowser.clear();selectedScene=entry;gizmos.setSelection(null);root.setAttribute('aria-pressed','false');for(const row of children.children)row.setAttribute('aria-pressed',String(row===b));
            const update=()=>{if(!game&&!busy&&project.current===current&&selectedScene===entry)refreshTree();resumePreviews();};
            const draining=previewQueue.cancel();if(draining)draining.then(update,update);else update();
            refreshInspector();
        };
        b.ondblclick=action(()=>openSceneEntry(entry));children.append(b);
    }
    list.append(children);$('sceneNote').textContent=t('Escenas guardadas en el proyecto.');
}
function renderProjectInspector(form,current){
    form.replaceChildren();const info=current.info;
    const heading=document.createElement('h3');heading.textContent=current.name;form.append(heading);
    const list=document.createElement('dl');list.className='asset-properties';
    for(const [label,value] of Object.entries({'Tipo':'Proyecto','Archivo del proyecto':info.file,'Carpeta del proyecto':current.path,'Versión de formato':info.version,'Coordenadas':info.coordinates,'Escenas':current.scenes.length,'Assets':info.assetCount})){
        const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=t(label);dd.textContent=label==='Tipo'?t(value):value;list.append(dt,dd);
    }
    form.append(list);
    const field=(label,control)=>{const wrap=document.createElement('label'),name=document.createElement('span');name.textContent=t(label);wrap.append(name,control);form.append(wrap);};
    const start=document.createElement('select');start.dataset.projectSetting='startScene';for(const entry of current.scenes){const o=document.createElement('option');o.value=o.textContent=entry.name;start.append(o);}start.value=info.startScene;field('Escena inicial',start);
    const desc=document.createElement('textarea');desc.dataset.projectSetting='description';desc.rows=4;desc.maxLength=4096;desc.value=info.description;field('Descripción',desc);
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
    await withProject(async()=>{await project.save(session.document());if(!await adoptProject(await project.openScene(entry.name)))reportError(Error(t('No se pudo guardar la sesión en LocalStorage.')));});
}
async function adoptProject(result){
    const previous=projectResources,oldProject=project.current;
    const resources=oldProject?.path===result.path?previous:new ProjectResources(engine,builtinAssets,(id,maxBytes=ASSET_LIMIT,signal)=>project.request('assetRead',{project:result.path,id,maxBytes:Math.min(maxBytes,ASSET_LIMIT,engine.renderer.resourcePolicy.streamingSourceBudget())},signal),(id,signal)=>project.request('modelLinks',{project:result.path,id},signal));
    const document=result.document,retained=new Set(resources.loaded.keys());
    let committed=false;
    try{
        await resources.prepare(document);
        switchScene(()=>{const root=session.replace(document,resources.assets);committed=true;project.adopt(result);scriptSearchSerial++;scriptNames=new Map((document.assets??[]).map(({id,path})=>[id,path]));projectResources=resources;return root;});
    }catch(error){
        if(!committed){if(resources!==previous)resources.dispose();else resources.releaseExcept(retained);}
        throw error;
    }
    if(previous!==resources){actantClipboard=null;engine.scripts.clearRegistrations();warmAssets.clear();previewDone.clear();if(previous)previous.dispose();}
    pruneSceneResources(document);
    refreshScriptSearch();
    if(document.version!==2||Object.keys(document.entities).some(id=>!session.contains(engine.world.guids.get(id))))await project.save(session.document());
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
    $('projectRequired').hidden=!!project.current;$('projectCancel').hidden=!project.current;
    $('projectCreateMode').setAttribute('aria-pressed',String(create));$('projectOpenMode').setAttribute('aria-pressed',String(!create));
    dialog.querySelector('.dialog-error').textContent='';$('projectTitle').textContent=$('projectConfirm').textContent=t(create?'Crear proyecto':'Abrir proyecto');if(!dialog.open)dialog.showModal();
}
function unlockProject(){
    for(const element of document.querySelectorAll('body > header, body > main, body > footer'))element.inert=false;
    if(layer==='viewport')engine.start();
}
async function initializeProjects(){
    const saved=readProject(storage);let failure;
    try{projectBase=await project.defaultBase();}catch(error){failure=error;}
    if(saved){try{const result=await project.open(saved.path,saved.scene);const persisted=await adoptProject(result);await assetBrowser.setDisk(folder=>project.assets(folder),reportError);unlockProject();status(persisted?'Proyecto listo':'No se pudo guardar la sesión en LocalStorage.',!persisted);return;}catch(error){failure=error;clearProject(storage);}}
    else clearProject(storage);
    showProjectDialog(saved?'open':'create');if(saved)$('projectForm').elements.path.value=saved.path;if(failure)reportError(failure);
}
function freshDocument(name,withStarter=false){
    // Every new scene/project is created by the engine, never by copying GUIDs.
    const temp=new SceneSession(engine,builtinAssets);
    try{if(withStarter)temp.replace(JSON.parse(starter));temp.root.name=name;return {...temp.document(),editorCursor:[0,0,0]};}finally{temp.root.destroy();}
}
async function createProjectScene(){
    const name=prompt(t('Nombre')+' (.json)');if(!name)return;
    await withProject(async()=>{await project.save(session.document());const doc=freshDocument(name.replace(/\.json$/i,''));if(!await adoptProject(await project.createScene(/\.json$/i.test(name)?name:name+'.json',doc)))reportError(Error(t('No se pudo guardar la sesión en LocalStorage.')));});
}
function copyActant(){
    if(externalSelection()||selected===session.root||selected===session.cursor)return;
    const document=session.snapshot(selected);snapshotJSON(document);
    actantClipboard={path:project.current.path,document};
}
async function pasteActant(){
    if(externalSelection()||selected===session.cursor||sceneModelRoot(selected)||actantClipboard?.path!==project.current.path)return;
    const parent=selected,document=structuredClone(actantClipboard.document);
    await withProject(async()=>{
        try{await projectResources.prepare(document);edit(()=>select(session.paste(document,parent),false));}
        catch(error){pruneHistoryResources(session.document());throw error;}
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
    const protectedEntity=e===session.root||e===session.cursor,canChild=e!==session.cursor&&!sceneModelRoot(e);
    const command=(id,label,icon,run,disabled=false,shortcut,danger=false)=>({id,label,icon,run,disabled,shortcut,danger});
    const group=(label,icon,children,disabled=false)=>({label,icon,children,disabled});
    const create=(kind,label,icon)=>command('create-'+kind,label,icon,action(()=>edit(()=>select(add(kind,e),false))),!canChild);
    const newComponent=type=>command('create-'+type,componentLabel(type),'group',action(()=>edit(()=>select(session.add(e,componentLabel(type),[component(type,componentDefaults(type,session.assets,engine.renderer))]),false))),!canChild);
    const creation=[create('group','Grupo vacío','group'),group('3D','box',[create('box','Cubo','box'),create('sphere','Esfera','sphere')],!canChild),group('Audio','group',[newComponent('audioSource'),newComponent('audioListener')],!canChild),create('camera','Cámara','camera'),group('Luz','sun',[create('directional','Luz direccional','sun'),create('point','Luz puntual','light'),create('spot','Luz spot','spot'),create('ambient','Luz ambiente','sun')],!canChild)];
    const canFold=isHierarchyBranch(e)&&!$('filter').value.trim();
    const fold=collapse=>()=>{setHierarchyCollapsed(e,collapsed,collapse);refreshTree();};
    const items=creationOnly?creation:[
        group('Nuevo actante','add',creation,!canChild),null,
        command('contextRename','Renombrar','file',()=>{const input=$('inspector').querySelector('[data-actant-name]');input?.focus();input?.select();},e===session.cursor),
        command('contextEnabled',e.enabled?'Desactivar actante':'Activar actante','eye',action(()=>edit(()=>e.setEnabled(!e.enabled))),protectedEntity),
        command('contextFrame','Encuadrar selección','frame',()=>$('frame').click()),
        command('contextExpand','Expandir rama','down',fold(false),!canFold),
        command('contextCollapse','Contraer rama','chevron',fold(true),!canFold),null,
        command('contextCopy','Copiar','copy',action(copyActant),protectedEntity,'Ctrl+C'),
        command('contextPaste','Pegar como hijo','copy',action(pasteActant),!canChild||actantClipboard?.path!==project.current.path,'Ctrl+V'),
        command('contextDuplicate','Duplicar','copy',()=>$('duplicate').click(),protectedEntity,'Ctrl+D'),null,
        command('contextRemove','Eliminar','trash',()=>$('remove').click(),protectedEntity,'Delete',true)
    ];
    actantMenu.open(items,ev.clientX,ev.clientY,creationOnly?$('primitiveMenu'):$('tree').querySelector('.tree-row.selected .tree-label'));
}
function switchScene(load){
    actantMenu?.close();closeSearchOptions();cancelPointer();const root=load();editorView();gizmos.root=root;gizmos.cursor=session.cursor;collapsed.clear();undo.length=redo.length=0;select(root,false);refresh();status(t('Escena activa · ')+root.name);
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
        status('Prefab guardado');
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
        edit(()=>select(session.placePrefab(document),false));committed=true;
    }finally{if(!committed)resources.releaseExcept(retained);}
}
async function placeAsset(id){
    if(!projectResources)throw Error('Open a project first');
    await withProject(async()=>{
        if(isPrefabAsset(assetBrowser.items.find(item=>item.assetId===id)?.id??'')){
            await placePrefab(id);status('Asset aplicado');return;
        }
        const item=await projectResources.load(id,{forScene:true});
        if(item.kind!=='model')throw Error('Expected a model asset');
        const position=session.spawnPosition();
        edit(()=>select(projectResources.place(item,session,position),false));
        status('Asset aplicado');
    });
}
// Reconstruct a resident scene against staged resources before replacing the
// disk source. On validation or write failure the original scene stays alive.
async function reimportModel(id,assetName,source){
    const previous=projectResources,wasRunning=engine.running,resident=previous.loaded.has(id),begin=performance.now();
    const budget=Math.min(ASSET_LIMIT,engine.renderer.resourcePolicy.streamingSourceBudget());
    if(!/\.glb$/i.test(source.name)||source.size>budget)throw Error('Invalid GLB or model exceeds read budget');
    if(!confirm(t(resident?'Reimportar GLB y reconstruir la escena? Se reiniciará el historial y la reproducción.':'Reemplazar el GLB conservando sus referencias?')))return;
    await withProject(async()=>{
        let staged=null,resources=null,committed=false,diskChanged=false;
        engine.stop();
        try{
            let candidate={path:assetName,bytes:new Uint8Array(await source.arrayBuffer())};
            resources=new ProjectResources(engine,builtinAssets,(key,maxBytes=Infinity,signal)=>{
                signal?.throwIfAborted();
                if(key!==id||!candidate)return previous.read(key,maxBytes,signal);
                if(candidate.bytes.byteLength>maxBytes)throw Error('Model exceeds read budget');
                return Promise.resolve(candidate);
            },previous.modelLinks);
            await resources.load(id,{forScene:true});
            if(resident){
                const document=session.document();await resources.prepare(document);
                staged=new SceneSession(engine,resources.assets,{cursor:true});staged.replace(document,resources.assets,session.root);
            }
            const validationMs=performance.now()-begin;
            const result=await project.call('modelReimport',{id,name:source.name,file:source});diskChanged=result.changed;candidate=null;resources.read=previous.read;
            if(result.changed&&staged){
                const old=session;session=staged;staged=null;projectResources=resources;resources=null;committed=true;
                old.root.destroy();previous.dispose();switchScene(()=>session.root);pruneSceneResources(session.document());
            }
            if(result.changed){warmAssets.clear();await assetBrowser.refreshSelection();if(assetBrowser.items.some(a=>a.id===assetName)){assetBrowser.select(assetName);refreshInspector();}}
            status(result.changed?'Modelo reimportado':'Modelo sin cambios');
            console.info('Editor model reimport JSON '+JSON.stringify({id,bytes:source.size,changed:result.changed,sceneRebuilt:committed,validationMs,totalMs:performance.now()-begin,passed:true}));
        }catch(error){console.error('Editor model reimport JSON '+JSON.stringify({id,bytes:source.size,diskChanged,sceneRebuilt:committed,totalMs:performance.now()-begin,passed:false,error:error.message}));throw error;}
        finally{try{staged?.root.destroy();resources?.dispose();}finally{if(wasRunning&&!engine.disposed&&!engine.deviceLoss)engine.start();}}
    });
}
function previewKind(asset){return {mesh:/\.mesh\.json$/i.test(asset.id),clip:/\.animation\.json$/i.test(asset.id)};}
function requestPreview(asset,priority=0){
    const id=asset.assetId,resources=projectResources,path=project.current.path;
    return previewQueue.request(id,async (signal,scheduling)=>{
        const begin=performance.now(),request=(op,data)=>project.request(op,{project:path,id,...data},signal);
        try{
            signal.throwIfAborted();
            let cached;try{cached=await request('previewRead',{});}catch(error){signal.throwIfAborted();console.warn('Preview cache:',error.message);}
            const cacheReadMs=performance.now()-begin;
            signal.throwIfAborted();let result;
            if(cached?.bytes||cached?.base64){
                const bytes=cached.bytes??decodeAsset(cached.base64);if(bytes.length!==PREVIEW_SIZE**2*4)throw Error('Invalid cached preview');
                result={canvas:previewCanvas(new Uint8ClampedArray(bytes.buffer)),width:PREVIEW_SIZE,height:PREVIEW_SIZE,metrics:{cached:true,totalMs:performance.now()-begin,outputBytes:bytes.length}};
            }else{
                // Resolve the scene root at execution, not when the job was queued.
                result=await previewAsset3D(resources,id,session.root,gizmos,{signal,...previewKind(asset)});signal.throwIfAborted();
                const captureMs=result.metrics.totalMs,writeStart=performance.now();
                let saved;if(cached?.key)try{saved=await request('previewWrite',{key:cached.key,file:new Blob([result.pixels])});}catch(error){signal.throwIfAborted();console.warn('Preview cache:',error.message);}
                if(saved&&!saved.stored)throw Error('Asset changed during preview; select it again');
                result.metrics.cached=false;result.metrics.captureMs=captureMs;result.metrics.cacheWriteMs=performance.now()-writeStart;result.metrics.totalMs=performance.now()-begin;
            }
            signal.throwIfAborted();if(projectResources!==resources)throw new DOMException('Project changed','AbortError');
            previewDone.set(id,true);warmAssets.delete(id);
            if(assetBrowser.items.some(item=>item.assetId===id))assetBrowser.cache3D(id,result.canvas);
            console.info('Editor asset preview JSON '+JSON.stringify({id,...scheduling,cacheReadMs,...result.metrics}));
            return result;
        }catch(error){
            if(!signal.aborted&&projectResources===resources){previewDone.set(id,false);warmAssets.delete(id);console.warn('Editor asset preview:',id,error.message);}
            throw error;
        }
    },priority);
}
function scheduleFolderPreviews(){
    if(game||!project.current||!projectResources||!assetBrowser)return;
    const candidates=new Map(warmAssets);
    for(const asset of assetBrowser.items)if(isPreview3D(asset))candidates.set(asset.assetId,asset);
    const ids=new Set(candidates.keys());if(interactivePreviewKey)ids.add(interactivePreviewKey);
    previewQueue.retain(ids);
    for(const [id,asset] of candidates)if(!previewDone.has(id)&&!assetBrowser.previews.has(id)&&!previewQueue.pending.has(id)&&previewQueue.active?.id!==id)requestPreview(asset).catch(()=>{});
}
function resumePreviews(){
    if(game||busy||actionDepth)return;
    retryPreview?.();scheduleFolderPreviews();previewQueue.kick();
}
function assetActions(asset){
    const form=$('inspector'),id=asset.assetId;if(!id)return;
    const material=isMaterialAsset(asset.id),previewHost=material?document.createElement('div'):form;
    let controls;
    if(material){previewHost.className='material-preview';form.prepend(previewHost);}
    const button=(label,icon,fn)=>{const b=document.createElement('button');b.type='button';b.dataset.icon=icon;b.textContent=t(label);b.onclick=action(fn);form.append(b);};
    if(isPrefabAsset(asset.id)||/\.glb$/i.test(asset.id))button('Añadir a escena','add',()=>placeAsset(id));
    if(/\.glb$/i.test(asset.id)){
        const picker=document.createElement('input');picker.type='file';picker.hidden=true;picker.accept='.glb';form.append(picker);
        button('Reimportar GLB','asset-import',()=>{picker.value='';picker.click();});
        picker.onchange=action(async()=>{const source=picker.files[0];if(source&&activeAsset()?.assetId===id)await reimportModel(id,asset.id,source);});
    }
    const showPreview=result=>{
        if(activeAsset()?.assetId!==id)return;
        previewHost.querySelector('.asset-preview')?.remove();previewHost.querySelector('.asset-preview-info')?.remove();
        result.canvas.className='asset-preview';result.canvas.setAttribute('role','img');result.canvas.setAttribute('aria-label',asset.id);
        const info=document.createElement('p');info.className='asset-preview-info';info.textContent=`${result.width} × ${result.height} px`;
        previewHost.insertBefore(result.canvas,controls??null);previewHost.insertBefore(info,controls??null);
    };
    const automaticPreview=()=>{
        previewHost.querySelector('.asset-preview-info')?.remove();
        const note=document.createElement('p');note.className='asset-preview-info';note.textContent=t('Generando previsualización…');previewHost.append(note);
        const current=()=>note.isConnected&&activeAsset()?.assetId===id;
        retryPreview=null;
        requestPreview(asset,2).then(result=>{
            if(!current())return;
            retryPreview=null;showPreview(result);if(!controls)addViewControls();
        },error=>{
            if(!current())return;
            if(error.name==='AbortError'){retryPreview=()=>{if(current())automaticPreview();};return;}
            retryPreview=null;note.textContent=t('Previsualización no disponible')+' · '+error.message;
        });
    };
    function addViewControls(){
        const key=Symbol(id),resources=projectResources,view={yaw:0,pitch:0,zoom:1};
        interactivePreviewKey=key;
        controls=document.createElement('div');controls.className='preview-view-controls';
        const note=document.createElement('p');note.className='preview-view-status';note.setAttribute('aria-live','polite');
        const current=()=>controls.isConnected&&interactivePreviewKey===key&&activeAsset()?.assetId===id&&projectResources===resources;
        let revision=0,running=false;
        async function update(){
            if(running||!current())return;
            running=true;let requested=revision;note.textContent=t('Generando previsualización…');
            try{
                const result=await previewQueue.request(key,async(signal,scheduling)=>{
                    if(!current())throw new DOMException('Preview selection changed','AbortError');
                    requested=revision;
                    const result=await previewAsset3D(resources,id,session.root,gizmos,{signal,...previewKind(asset),view:{...view}});
                    console.info('Editor interactive preview JSON '+JSON.stringify({id,...scheduling,...result.metrics}));return result;
                },2);
                if(current()&&revision===requested){showPreview(result);note.textContent='';}
            }catch(error){if(current()&&revision===requested)note.textContent=error.name==='AbortError'?t('Previsualización cancelada'):t('Previsualización no disponible')+' · '+error.message;}
            finally{running=false;if(current()&&revision!==requested)update();}
        }
        for(const [name,label,min,max,step] of [['yaw','Órbita',-180,180,5],['pitch','Elevación',-80,60,5],['zoom','Zoom',.5,2,.05]]){
            const row=document.createElement('label'),title=document.createElement('span'),input=document.createElement('input');
            title.textContent=t(label);input.type='range';input.min=min;input.max=max;input.step=step;input.value=view[name];input.dataset.previewView=name;
            input.onchange=()=>{view[name]=Number(input.value);revision++;update();};row.append(title,input);controls.append(row);
        }
        controls.append(note);previewHost.append(controls);
    }
    if(isPreview3D(asset))automaticPreview();
    const mime=textureMime(asset.id);
    if(mime&&mime!=='image/ktx2')button('Previsualizar textura','eye',async()=>{
        const result=await withProject(()=>projectResources.previewTexture(id));
        showPreview(result);
    });
    if(mime){
        const reload=async()=>{const count=await withProject(async()=>{const value=await projectResources.refreshTexture(id,session);await assetBrowser.refreshSelection();return value;});refreshInspector();status(`${t('Textura actualizada')} · ${count}`);};
        button('Recargar textura','refresh',reload);
        const picker=document.createElement('input');picker.type='file';picker.hidden=true;picker.accept=asset.id.slice(asset.id.lastIndexOf('.'));form.append(picker);
        button('Reemplazar textura','asset-import',()=>{picker.value='';picker.click();});
        picker.onchange=action(async()=>{const source=picker.files[0];if(!source)return;if(textureMime(source.name)!==mime)throw Error('Replacement must use the same texture format');
            const budget=Math.min(ASSET_LIMIT,engine.renderer.resourcePolicy.streamingSourceBudget());if(source.size>budget)throw Error(`Texture exceeds read budget (${(budget/1048576).toFixed(2)} MiB)`);
            const bytes=new Uint8Array(await source.arrayBuffer());
            const count=await withProject(async()=>{const value=await projectResources.refreshTexture(id,session,{file:{path:source.name,bytes},save:()=>project.call('textureReplace',{id,name:source.name,file:source})});await assetBrowser.refreshSelection();return value;});
            refreshInspector();status(`${t('Textura actualizada')} · ${count}`);
        });
    }
    if(/\.(animation|skeleton|morph)\.json$/i.test(asset.id))button('Inspeccionar subasset','eye',async()=>{
        const data=await withProject(async()=>{const file=await project.call('assetRead',{id,maxBytes:MAX_FILE});return JSON.parse(new TextDecoder().decode(assetBytes(file)));});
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
        Promise.all([resources.read(id,MAX_FILE),project.call('textureAssets')]).then(([file,choices])=>{
            if(!current())return;
            let previous=materialDocument(JSON.parse(new TextDecoder().decode(assetBytes(file))));host.replaceChildren();
            renderMaterialFields(host,previous,choices,action(async document=>{
                if(!current())return;
                try{
                    const linksChanged=!sameMaterialMaps(previous.maps,document.maps);
                    await withProject(async()=>{
                        await resources.saveMaterial(id,document,async document=>{await project.writes;if(project.unsaved)await project.save(session.document());return project.saveMaterial(id,document);},session);
                        previous=document;
                        if(linksChanged)await assetBrowser.refreshSelection();else assetBrowser.invalidate3D();
                        if(current()){previewHost.replaceChildren();controls=undefined;interactivePreviewKey=null;}
                    });
                    if(current())automaticPreview();status('Material guardado');
                }catch(error){if(current())refreshInspector();throw error;}
            }),t);
        }).catch(error=>{if(current()){note.textContent=error.message;reportError(error);}});
    }
    if(!/\.(glb|mesh\.json)$/i.test(asset.id)&&!material)button('Mover o renombrar','move',async()=>{
        const path=prompt(t('Ruta relativa a assets'),[assetBrowser.folder,asset.id].filter(Boolean).join('/'));if(path===null)return;
        const parts=path.split('/'),name=parts.pop();await withProject(async()=>{await project.call('assetMove',{id,folder:parts.join('/'),name});await assetBrowser.navigate(parts.join('/'));assetBrowser.select(name);refreshInspector();if(/\.js$/i.test(name))await refreshScriptSearch();});
    });
}
async function openModelPicker(entity){
    await withProject(async()=>{
        const models=await project.call('modelAssets');if(!models.length)throw Error(t('Sin modelos GLB'));
        modelTarget=entity;const select=$('modelChoice');select.replaceChildren();
        for(const {id,path} of models)select.add(new Option(path,id));
        resetModelChoice();$('modelDialog').querySelector('.dialog-error').textContent='';$('modelDialog').showModal();
    });
}
function resetModelChoice(){$('meshChoice').replaceChildren();$('meshChoice').disabled=$('applyModel').disabled=true;}
function bindModelPicker(){
    $('modelChoice').onchange=resetModelChoice;
    $('cancelModel').onclick=()=>$('modelDialog').close();
    $('loadModel').onclick=action(async()=>{
        resetModelChoice();await withProject(async()=>{
            const id=$('modelChoice').value,item=await projectResources.load(id);if(item.kind!=='model')throw Error('Expected a model');
            if(!$('modelDialog').open||$('modelChoice').value!==id)return;
            const mesh=$('meshChoice');for(const key of item.keys.filter(key=>key.startsWith(id+':mesh:')))mesh.add(new Option('Mesh '+key.split(':').at(-1),key));
            mesh.disabled=$('applyModel').disabled=!mesh.options.length;
        });
    });
    $('modelForm').onsubmit=ev=>{ev.preventDefault();return action(()=>{
        if(!session.contains(modelTarget)||!modelTarget.getComponent('render'))throw Error('Render target unavailable');
        const mesh=session.assets.get($('meshChoice').value);if(!engine.renderer.meshes.has(mesh))throw Error('Invalid mesh');
        edit(()=>{modelTarget.updateComponent('render',{mesh});select(modelTarget,false);});$('modelDialog').close();
    })();};
}
function bindAssetPicker(){
    const dialog=$('materialDialog'),panel=$('materialChoices'),filter=$('materialFilter'),apply=$('applyMaterial'),rows=new VirtualRows(panel);
    const types={
        material:{catalog:'materialAssets',title:'Elegir material…',icon:'material',component:'render'},
        audio:{catalog:'audioAssets',title:'Elegir audio…',icon:'file',component:'audioSource'},
        script:{catalog:'scriptAssets',title:'Elegir script…',icon:'code',component:'script'},
        prefab:{catalog:'prefabAssets',title:'Elegir prefab…',icon:'group'},
        actant:{title:'Elegir actante…',icon:'group',component:'cameraController'}
    };
    let items=[],target=null,choice=null,kind='material';
    const choose=id=>{choice=id;apply.disabled=!choice;for(const row of rows.window.children)row.setAttribute('aria-pressed',String(row.dataset.id===id));};
    const render=(reveal=false)=>{
        const query=filter.value.trim().toLowerCase(),visible=items.filter(a=>a.path.toLowerCase().includes(query)||a.id.toLowerCase().includes(query));
        if(choice&&!visible.some(a=>a.id===choice))choose(null);
        rows.set(visible,{rowRem:2,render:item=>{const b=document.createElement('button');b.type='button';b.dataset.id=item.id;b.dataset.icon=types[kind].icon;b.textContent=item.path;b.title=item.path;b.setAttribute('aria-pressed',String(item.id===choice));b.onclick=()=>choose(item.id);return b;},reveal:reveal?visible.findIndex(a=>a.id===choice):-1});
        $('materialCount').textContent=String(visible.length);
    };
    filter.oninput=()=>{panel.scrollTop=0;render();};
    $('cancelMaterial').onclick=()=>dialog.close();
    dialog.onclose=()=>{items=[];target=null;choice=null;rows.set([],{rowRem:2,render:()=>document.createElement('div')});};
    $('materialForm').onsubmit=ev=>{ev.preventDefault();return action(async()=>{
        const entity=target,id=choice,resources=projectResources;
        if(!id||!session.contains(entity))throw Error('Asset target unavailable');
        if(kind==='prefab'){
            const document=session.prefab(entity),path=items.find(item=>item.id===id)?.path;
            if(!path)throw Error('Prefab target unavailable');
            if(!confirm(t('¿Actualizar esta plantilla? Las copias existentes no cambiarán.')+'\n'+path))return;
            await withProject(async()=>{
                const {changed}=await project.savePrefab(id,document);
                if(changed&&assetBrowser.items.some(item=>item.assetId===id)&&!await assetBrowser.refresh())throw Error('Prefab saved, asset list could not be refreshed');
                dialog.close();status('Prefab actualizado');
            });return;
        }
        if(!entity.getComponent(types[kind].component))throw Error('Asset target unavailable');
        if(kind==='actant'){
            const actant=engine.world.guids.get(id);if(!session.contains(actant)||actant===session.cursor||sceneModelRoot(actant)&&sceneModelRoot(actant)!==actant)throw Error('Target unavailable');
            for(let p=actant;p;p=p.parent)if(p===entity)throw Error('Camera cannot follow itself or its descendants');
            edit(()=>componentPatch(entity,'cameraController','target',id,{assets:session.assets,renderer:engine.renderer}));dialog.close();return;
        }
        if(kind==='script'){edit(()=>componentPatch(entity,'script','asset',id,{assets:session.assets,renderer:engine.renderer}));dialog.close();return;}
        if(kind==='audio'){
            engine.audio.stop(entity);edit(()=>componentPatch(entity,'audioSource','clip',id,{assets:session.assets,renderer:engine.renderer}));dialog.close();return;
        }
        await withProject(async()=>{
            const retained=new Set(resources.loaded.keys());let committed=false;
            try{
                let material=resources.assets.get(id);
                if(!material){const item=await resources.load(id);if(item.kind!=='material')throw Error('Expected material asset');material=item.material;}
                if(!dialog.open||target!==entity||choice!==id||!session.contains(entity)||projectResources!==resources)return;
                edit(()=>{componentPatch(entity,'render','material',material,{assets:session.assets,renderer:engine.renderer});select(entity,false);});committed=true;dialog.close();
            }finally{if(!committed)resources.releaseExcept(retained);}
        });
    })();};
    return action(async(entity,current,assetKind='material')=>{
        await withProject(async()=>{
            kind=assetKind;let catalog;
            if(kind==='actant'){
                catalog=[];const stack=[{e:session.root,path:''}];while(stack.length){const {e,path}=stack.pop();if(e===session.cursor||e===entity)continue;const name=path?path+' / '+e.name:e.name;catalog.push({id:e.guid,path:name});if(!sceneModelRoot(e))for(const child of e.children)stack.push({e:child,path:name});}
            }else{catalog=await project.call(types[kind].catalog);if(kind==='script'){scriptSearchSerial++;scriptNames=new Map(catalog.map(({id,path})=>[id,path]));}}
            const byId=new Map(catalog.map(item=>[item.id,item]));
            if(kind==='material')for(const [id,material] of session.assets)if(engine.renderer.materials.has(material)&&!byId.has(id))byId.set(id,{id,path:id});
            items=[...byId.values()].sort((a,b)=>a.path.localeCompare(b.path));target=entity;choice=byId.has(current)?current:null;filter.value='';panel.scrollTop=0;
            const searchLabel=kind==='actant'?'Buscar actantes':'Buscar assets';filter.parentElement.dataset.i18n=searchLabel;filter.parentElement.firstChild.textContent=t(searchLabel)+' ';
            const title=types[kind].title;dialog.querySelector('h2').dataset.i18n=title;dialog.querySelector('h2').textContent=t(title);panel.setAttribute('aria-label',t(title));
            dialog.querySelector('.dialog-error').textContent='';dialog.showModal();render(true);choose(choice);
        });
    });
}
let openAssetPicker;
function refreshInspector(){
    retryPreview=null;interactivePreviewKey=null;
    refreshModeButtons();
    const selectedAsset=activeAsset();
    $('updatePrefab').disabled=$('savePrefab').disabled=$('duplicate').disabled=$('remove').disabled=!!externalSelection()||selected===session.root||selected===session.cursor;
    $('preview').disabled=!!externalSelection()||!selected.getComponent('camera')?.enabled||!selected.active;
    if(selectedAsset){transformInputs.length=0;renderAssetInspector($('inspector'),selectedAsset);if(selectedAsset.disk)assetActions(selectedAsset);return;}
    if(selectedScene?.project){transformInputs.length=0;renderProjectInspector($('inspector'),project.current);return;}
    if(selectedScene){transformInputs.length=0;const entry=selectedScene,form=$('inspector');renderAssetInspector(form,{id:entry.name,kind:'Escena',disk:!!project.current,bytes:entry.bytes??0,properties:{'Escena activa':entry.active?'✓':'—','Archivo de escena':project.current?'scenes/'+entry.name:undefined,'Modificado':entry.modified}});const button=document.createElement('button');button.type='button';button.dataset.icon='scene';button.textContent=t('Abrir escena');button.disabled=entry.active;button.onclick=action(()=>openSceneEntry(entry));form.append(button);return;}
    renderInspector($('inspector'),selected,{assets:session.assets,renderer:engine.renderer,change:action(fn=>edit(fn)),playback:action(fn=>{fn();refreshInspector();}),onCameraChange:()=>{if(engine.camera!==viewCamera)editorView();},transformInputs,cursor:session.cursor,cursorVisible:preferences.cursorVisible,onCursorVisibility:action(v=>applyPreferences({...preferences,cursorVisible:v})),chooseModel:project.current?action(openModelPicker):null,chooseMaterial:project.current?openAssetPicker:null,chooseAudio:project.current?(e,id)=>openAssetPicker(e,id,'audio'):null,chooseScript:project.current?(e,id)=>openAssetPicker(e,id,'script'):null,chooseActant:(e,id)=>openAssetPicker(e,id,'actant'),audioPlayback:action(async(e,command)=>{if(command==='stop')engine.audio.stop(e);else await withProject(()=>projectResources.playAudio(e));})});
}
function refresh(){
    if(!session.contains(selected))selected=session.root;
    refreshTree();refreshScenes();refreshInspector();historyButtons();
}
function refreshTransform(){for(const {input,read} of transformInputs)if(document.activeElement!==input)input.value=Number(read().toFixed(5));}
function download(text,name,type){const blob=new Blob([text],{type});if(blob.size>MAX_FILE)throw Error('Archivo supera 2 MiB');const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return blob.size;}
function refreshModeButtons(){
    for(const b of document.querySelectorAll('[data-mode]')){
        const active=b.dataset.mode===gizmos.mode;
        b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));
        b.disabled=selected===session.cursor&&b.dataset.mode!=='translate';
    }
}
function setMode(mode){
    if(selected===session.cursor&&mode!=='translate')return;
    gizmos.setMode(mode);refreshModeButtons();
    $('space').disabled=mode!=='translate';updateSpaceIcon();
    if(mode==='rotate'||mode==='scale')status(mode==='rotate'?'Rotación Euler local (orden XYZ)':'Escala local');
}
function updateSpaceIcon(){const local=gizmos.mode!=='translate'||gizmos.space==='local';const b=$('space');b.dataset.icon=local?'local':'global';b.setAttribute('aria-pressed',String(local));b.title=t(local?'Espacio local':'Espacio global');}
function changeSpace(){if(gizmos.mode!=='translate')return;gizmos.setSpace(gizmos.space==='world'?'local':'world');updateSpaceIcon();}
function cancelPointer(){fly=null;if(dragPointer!==null){gizmos.cancel();dragPointer=null;dragState=null;refreshTransform();}gizmos.hover=null;previewQueue.kick();}
function bindViewport(){
    const input=engine.input; // input owns keyboard and pointer capture; editor owns authoring gestures.
    const local=ev=>{const rect=canvas.getBoundingClientRect();return [ev.clientX-rect.left,ev.clientY-rect.top];};
    canvas.addEventListener('contextmenu',ev=>ev.preventDefault());
    canvas.addEventListener('pointerdown',()=>{if(game)canvas.focus({preventScroll:true});});
    canvas.addEventListener('pointerdown',action(ev=>{
        canvas.focus({preventScroll:true});if(engine.camera!==viewCamera){editorView();return;}
        if(ev.button===2){if(dragPointer!==null)return;fly={id:ev.pointerId,x:ev.clientX,y:ev.clientY};ev.preventDefault();return;}
        if(ev.button!==0||fly||dragPointer!==null)return;
        const [x,y]=local(ev);
        // Capture once per gesture; no scene serialization while moving.
        if(gizmos.hit(x,y)){const before=capture();if(gizmos.begin(x,y)){dragState=before;dragPointer=ev.pointerId;return;}}
        const e=gizmos.pick(x,y);select(e??session.root);
    }));
    canvas.addEventListener('pointermove',ev=>{
        if(game||busy||previewQueue.active||!project.current)return;
        if(fly?.id===ev.pointerId){if(!(ev.buttons&2)){fly=null;return;}const dx=ev.clientX-fly.x,dy=ev.clientY-fly.y;fly.x=ev.clientX;fly.y=ev.clientY;yaw+=dx*.003*preferences.sensitivity;pitch=Math.max(-1.54,Math.min(1.54,pitch+dy*.003*preferences.sensitivity));viewCamera.transform.setRotation(pitch,yaw,0);return;}
        if(dragPointer===ev.pointerId){if(gizmos.move(...local(ev),preferences.snap||ev.ctrlKey))refreshTransform();return;}
        if(dragPointer===null&&!fly)gizmos.move(...local(ev));
    });
    canvas.addEventListener('pointerup',action(ev=>{
        if(fly?.id===ev.pointerId)fly=null;
        if(dragPointer===ev.pointerId){gizmos.end();dragPointer=null;const before=dragState;dragState=null;try{if(before)record(before);}catch(error){if(before){restore(before);refresh();}throw error;}refresh();}
    }));
    for(const type of ['pointercancel','lostpointercapture'])canvas.addEventListener(type,ev=>{if(fly?.id===ev.pointerId||dragPointer===ev.pointerId)cancelPointer();});
    canvas.addEventListener('blur',cancelPointer);window.addEventListener('blur',cancelPointer);document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelPointer();else previewQueue.kick();});document.addEventListener('close',()=>previewQueue.kick(),true);
    canvas.addEventListener('wheel',ev=>{ev.preventDefault();if(game||engine.camera!==viewCamera||busy||previewQueue.active||!project.current)return;if(fly){speed=Math.max(.1,Math.min(100, speed*Math.exp(-ev.deltaY*.002)));status(`${t('Velocidad de navegación')}: ${speed.toFixed(1)} m/s`);return;}const t=viewCamera.transform,f=flyAxes(yaw,pitch).forward,d=Math.max(-5,Math.min(5,-ev.deltaY*.012));t.setPosition(...Array.from(t.position,(v,i)=>v+f[i]*d));},{passive:false});
    engine.frameSystems.add((dt,alpha,unscaled)=>{
        if(!fly||engine.camera!==viewCamera)return;
        const held=code=>Number(input.isDown(code)),t=viewCamera.transform,d=flyDelta(yaw,pitch,{forward:held('KeyW')-held('KeyS'),right:held('KeyD')-held('KeyA'),up:held('KeyE')-held('KeyQ')},speed*(input.isDown('ShiftLeft')||input.isDown('ShiftRight')?3:1)*Math.min(.05,unscaled));
        if(d.some(Boolean))t.setPosition(...Array.from(t.position,(v,i)=>v+d[i]));
    });
    document.addEventListener('keydown',ev=>{
        if(game||!$('actantContextMenu').hidden||!$('hierarchySearchOptions').hidden||!project.current||document.querySelector('dialog[open]')||layer!=='viewport'||busy||previewQueue.active||ev.repeat||/^(INPUT|SELECT|TEXTAREA)$/.test(ev.target.tagName)||ev.target.isContentEditable)return;
        if(ev.code==='Escape'){cancelPointer();if(engine.camera!==viewCamera)editorView();else if($('viewport').classList.contains('expanded'))toggleExpand();return;}
        if(fly||dragPointer!==null)return;
        const ctrl=ev.ctrlKey||ev.metaKey;
        if(ctrl&&ev.code==='KeyZ'){ev.preventDefault();$(ev.shiftKey?'redo':'undo').click();}
        else if(ctrl&&ev.code==='KeyY'){ev.preventDefault();$('redo').click();}
        else if(ctrl&&ev.code==='KeyC'&&!externalSelection()&&selected!==session.root&&selected!==session.cursor&&!window.getSelection()?.toString()){ev.preventDefault();action(copyActant)();}
        else if(ctrl&&ev.code==='KeyV'&&!externalSelection()&&selected!==session.cursor&&!sceneModelRoot(selected)&&actantClipboard?.path===project.current.path&&!window.getSelection()?.toString()){ev.preventDefault();action(pasteActant)();}
        else if(ctrl&&ev.code==='KeyD'){ev.preventDefault();$('duplicate').click();}
        else if(ev.code==='Delete'&&selected!==session.root){ev.preventDefault();$('remove').click();}
        else if(ev.target===canvas&&!ctrl){const mode={KeyW:'translate',KeyE:'rotate',KeyR:'scale'}[ev.code];if(mode)setMode(mode);else if(ev.code==='KeyX')changeSpace();else if(ev.code==='KeyF')frameSelection();}
    });
}
function bindSplitters(){
    const root=$('viewport'),setters=[];
    for(const [id,side,otherId] of [['splitLeft','left','panelatributes'],['splitRight','right','panelentity']]){
        const el=$(id),panel=$(side==='left'?'panelentity':'panelatributes');let pointer=null;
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
function bindLayers(){
    for(const b of document.querySelectorAll('[data-layer]'))b.onclick=action(()=>{
        const next=b.dataset.layer;if(next===layer)return;actantMenu.close();closeSearchOptions();cancelPointer();layer=next;
        for(const name of ['viewport','scripteditor','settings'])$(name).hidden=name!==layer;
        for(const tab of document.querySelectorAll('.workspaces [data-layer]'))tab.classList.toggle('active',tab.dataset.layer===layer);
        $('audit').disabled=layer!=='viewport';if(layer==='viewport'){engine.start();canvas.focus({preventScroll:true});}else engine.stop();
    });
    $('scriptOpen').onchange=action(async ev=>{const file=ev.target.files[0];ev.target.value='';if(!file)return;if(file.size>MAX_FILE)throw Error('Script supera 2 MiB');$('scriptText').value=await file.text();$('scriptName').value=file.name;});
    $('scriptSave').onclick=action(()=>{const name=$('scriptName').value.trim();if(!/^[^/\\]+\.js$/i.test(name))throw Error('Nombre .js inválido');download($('scriptText').value,name,'text/javascript');status('Script descargado · no ejecutado');});
    $('scriptText').onkeydown=ev=>{if(ev.key==='Tab'){ev.preventDefault();ev.target.setRangeText('    ',ev.target.selectionStart,ev.target.selectionEnd,'end');}};
}
function applyPreferences(next, {persist=true, resetSpeed=false}={}) {
    const before=preferences.language,oldCursor=preferences.cursorVisible;preferences=normalizePreferences(next);
    if(before!==preferences.language||document.documentElement.lang!==preferences.language){setLanguage(preferences.language);for(const button of $('settingsGroups').children)button.textContent=t(button.dataset.groupLabel);assetBrowser?.render();if(session&&selected)refresh();}
    if(resetSpeed)speed=preferences.speed;
    document.documentElement.dataset.theme=preferences.theme;
    document.documentElement.dataset.fontScale=preferences.fontScale;
    for(const key of ['grid','icons','snap']) {
        if(key!=='snap')gizmos[key]=preferences[key];
        $(key).setAttribute('aria-pressed',String(preferences[key]));
    }
    gizmos.cursorVisible=preferences.cursorVisible;
    if(oldCursor!==preferences.cursorVisible&&selected===session?.cursor)refreshInspector();
    $('viewStats').hidden=!preferences.stats;
    engine.renderer.profiler.interval=preferences.stats&&engine.renderer.profiler.supported?600:0;
    $('toggleStats').setAttribute('aria-pressed',String(preferences.stats));
    for(const [key,value] of Object.entries(preferences)) {
        const input=$('preferences').elements.namedItem(key);
        if(input.type==='checkbox')input.checked=value;else input.value=value;
    }
    if(persist&&!writePreferences(storage,preferences))reportError(Error(t('No se pudo guardar la sesión en LocalStorage.')));
}
function bindPreferences(){
    const form=$('preferences');
    form.onsubmit=ev=>ev.preventDefault();
    const groups=[...form.querySelectorAll('[data-settings-group]')],nav=$('settingsGroups');
    for(const group of groups){const b=document.createElement('button');b.type='button';b.textContent=t(group.dataset.settingsGroup);b.dataset.groupLabel=group.dataset.settingsGroup;b.onclick=()=>{for(const g of groups)g.hidden=g!==group;for(const tab of nav.children)tab.setAttribute('aria-pressed',String(tab===b));};nav.append(b);}
    nav.firstElementChild.click();
    form.onchange=action(ev=>{
        const input=ev.target;if(!Object.hasOwn(defaults,input.name))return;
        if(!input.checkValidity()){applyPreferences(preferences,{persist:false});return;}
        const value=input.type==='checkbox'?input.checked:input.type==='number'?input.valueAsNumber:input.value;
        applyPreferences({...preferences,[input.name]:value},{resetSpeed:input.name==='speed'});
    });
    $('toggleStats').onclick=action(()=>applyPreferences({...preferences,stats:!preferences.stats}));
    $('closeStats').onclick=action(()=>{applyPreferences({...preferences,stats:false});canvas.focus({preventScroll:true});},true);
    $('resetPreferences').onclick=action(()=>applyPreferences(defaults,{resetSpeed:true}));
    for(const key of ['grid','icons','snap'])$(key).onclick=action(()=>applyPreferences({...preferences,[key]:!preferences[key]}));
    // Local storage can be blocked by browser policy.
    preferences=readPreferences(storage);
    applyPreferences(preferences,{persist:false,resetSpeed:true});
}
function bindMenus(){
    const bar=$('menubar'),menus=[...bar.querySelectorAll('details')];
    const close=except=>{for(const menu of menus)if(menu!==except)menu.open=false;};
    for(const menu of menus)menu.addEventListener('toggle',()=>{if(menu.open)close(menu);});
    bar.addEventListener('click',ev=>{
        const button=ev.target.closest('button,a');if(!button)return;
        if(button.dataset.command)$(button.dataset.command).click();
        close();
    });
    document.addEventListener('pointerdown',ev=>{if(!bar.contains(ev.target))close();});
    document.addEventListener('keydown',ev=>{if(ev.key==='Escape')close();});
    $('openScene').onclick=()=> $('open').click();
    $('help').onclick=()=>$('helpDialog').showModal();
}
async function auditEditor(){
    busy=true;cancelPointer();
    try{await Promise.all([...projectResources.loaded.values()].map(item=>item.model?.lodReady));const result=await runEditorAudit(engine,session,gizmos,viewCamera);console.info('Editor native audit JSON '+JSON.stringify({version:$('engineVersion').textContent,adapter:engine.adapter?.info?.description??null,...result}));status(result.passed?'Auditoría de editor aprobada':'Auditoría de editor fallida',!result.passed);}
    catch(error){console.error('Editor native audit JSON '+JSON.stringify({version:$('engineVersion').textContent,passed:false,error:error.message??String(error)}));throw error;}
    finally{busy=false;}
}
function toggleExpand(){
    cancelPointer();const expanded=$('viewport').classList.toggle('expanded'),b=$('expandView');b.dataset.icon=expanded?'collapse':'expand';b.setAttribute('aria-pressed',String(expanded));b.title=t(expanded?'Restaurar viewport':'Expandir viewport');b.setAttribute('aria-label',b.title);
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
    let refreshed=false;
    try{await withProject(async()=>{
        for(const file of files){
            status(`${t('Importando assets')} · ${results.length+1}/${files.length} · ${file.name}`);
            const start=performance.now();
            try{
                if(file.size>ASSET_LIMIT)throw Error(`${t('Asset supera el límite de tamaño')} (${ASSET_LIMIT/1048576} MiB)`);
                const item=await project.call('assetImport',{folder,name:file.name,file});
                results.push({name:file.name,bytes:file.size,id:item.id,...(item.folder?{folder:item.folder,path:item.path,counts:item.counts,extractedBytes:item.extractedBytes}:{}),passed:true,ms:performance.now()-start});
            }catch(error){results.push({name:file.name,bytes:file.size,passed:false,error:error.message??String(error),ms:performance.now()-start});}
        }
        refreshed=await assetBrowser.refresh();
        for(const result of results)if(result.passed&&result.folder){
            try{for(const item of await project.assets(result.folder))if(isPreview3D(item))warmAssets.set(item.assetId,item);}
            catch(error){console.warn('Preview warmup:',error.message);}
        }
    });}finally{panel.inert=false;}
    const failed=results.filter(item=>!item.passed),passed=results.length-failed.length;
    const message=`${t('Assets importados')}: ${passed}/${files.length}`;
    console.info('Editor asset import JSON '+JSON.stringify({version:$('engineVersion').textContent,folder,results,refreshed,passed:!failed.length&&refreshed}));
    if(failed.length||!refreshed){
        const details=[message,...failed.map(item=>`${item.name}: ${item.error}`),...(!refreshed?[t('No se pudo actualizar el panel de assets')]:[])].join('\n');
        $('importErrors').textContent=details;$('importDialog').showModal();status(details,true);
    }else status(message);
}
// Gameplay borrows the existing world and renderer; authored data is a detached
// checkpoint. No authoring event or autosave may operate until it is restored.
function gameUI(){
    const active=!!game;if(active){actantMenu?.close();closeSearchOptions();}
    for(const el of document.querySelectorAll('body > header, #panelentity, #panelatributes, #assetPanel, #splitLeft, #splitRight, #splitAssets, .viewtools > button:not([data-game])'))if(project.current)el.inert=active;
    $('gamePlay').disabled=active&&(!game.paused||game.stopping);
    $('gamePause').disabled=!active||game.paused;
    $('gameStop').disabled=!active;
    $('gamePointerLock').disabled=!active||game.paused||typeof canvas.requestPointerLock!=='function';
    $('viewport').dataset.game=active?(game.paused?'paused':'playing'):'editing';
}
function stopVoices(){for(const entity of engine.audio.active.keys())engine.audio.stop(entity);}
async function playGame(){
    if(game){
        if(!game.paused||game.stopping)return;
        if(game.suspendedAudio){await engine.audio.context.resume();game.suspendedAudio=false;}
        engine.simulationEnabled=true;engine.input.setTouchControls(true);engine.start();game.paused=false;gameUI();canvas.focus({preventScroll:true});status('Juego en ejecución');return;
    }
    cancelPointer();
    const validCamera=e=>session.contains(e)&&!sceneModelRoot(e)&&e.active&&e.getComponent('camera')?.enabled;
    const camera=validCamera(selected)?selected:[...engine.world.query('camera')].map(c=>c.entity).find(validCamera);
    if(!camera)throw Error(t('La escena necesita una cámara activa'));
    engine.physics.validateGameplay(session.root);
    engine.scripts.prepare(session.root,{validateOnly:true});
    const checkpoint=capture(),cameraGuid=camera.guid;
    busy=true;
    try{
        await project.writes;
        if(project.unsaved)throw Error(t('Guardá la escena antes de jugar'));
        engine.stop();stopVoices();
        // Start from authored values, not from a temporary animation pose.
        try{restore(checkpoint);engine.scripts.prepare(session.root);}catch(error){engine.start();throw error;}
        game={checkpoint,paused:false,suspendedAudio:false};
        engine.camera=engine.world.guids.get(cameraGuid);gizmos.enabled=false;
        engine.clock.reset();engine.simulationEnabled=true;engine.input.setTouchControls(true);gameUI();engine.start();canvas.focus({preventScroll:true});status('Juego en ejecución');
    }finally{busy=false;}
}
async function pauseGame(){
    if(!game||game.paused)return;
    engine.stop();engine.input.setTouchControls(false);game.paused=true;gameUI();status('Juego en pausa');
    const ctx=engine.audio.context;
    if(ctx?.state==='running'){await ctx.suspend();game.suspendedAudio=true;}
}
function stopGame(){
    if(!game)return;
    engine.stop();engine.input.setTouchControls(false);engine.simulationEnabled=false;
    // Keep the checkpoint and authoring lock if reconstruction fails. Do not resume a torn-down session.
    game.paused=true;game.stopping=true;gameUI();
    let scriptError;try{engine.scenes?.clear();}catch(error){scriptError=error;}
    try{engine.scripts.clear({detach:true});}catch(error){scriptError=scriptError?new AggregateError([scriptError,error],'Gameplay cleanup failed'):error;}
    stopVoices();
    restore(game.checkpoint);game=null;engine.clock.reset();gameUI();refresh();engine.start();status('Edición restaurada');if(scriptError)throw scriptError;
}
function bind(){
    $('gamePointerLock').onclick=()=>{if(!game||game.paused)return;if(engine.input.pointerLocked())engine.input.exitPointerLock();else engine.input.requestPointerLock().catch(error=>{if(error.name!=='AbortError')reportError(error);});};
    document.addEventListener('pointerlockchange',()=>{$('gamePointerLock').setAttribute('aria-pressed',String(engine.input.pointerLocked()));});
    document.addEventListener('pointerlockerror',()=>{if(game)status('No se pudo bloquear el puntero',true);});
    $('gamePlay').onclick=action(playGame,true);$('gamePause').onclick=action(pauseGame,true);$('gameStop').onclick=action(stopGame,true);gameUI();
    $('inspector').onsubmit=ev=>ev.preventDefault();$('filter').oninput=refreshTree;
    for(const tab of document.querySelectorAll('[data-tree-tab]'))tab.onclick=()=>{actantMenu.close();closeSearchOptions();for(const b of document.querySelectorAll('[data-tree-tab]')){const active=b===tab;b.setAttribute('aria-pressed',String(active));$(b.dataset.treeTab).hidden=!active;}};
    $('addScene').onclick=action(createProjectScene);$('expandView').onclick=action(toggleExpand);
    $('savePrefab').onclick=action(savePrefab);
    $('updatePrefab').onclick=()=>openAssetPicker(selected,null,'prefab');
    $('duplicate').onclick=action(()=>edit(()=>select(session.duplicate(selected),false)));$('remove').onclick=action(()=>edit(()=>{editorView();select(session.remove(selected),false);}));
    $('new').onclick=action(createProjectScene);
    $('save').onclick=action(async()=>{await withProject(()=>project.save(session.document()));refreshScenes();status(t('Guardado')+' · '+project.current.scene);});
    $('open').onchange=action(async ev=>{const file=ev.target.files[0];ev.target.value='';if(!file)return;if(file.size>SCENE_LIMIT)throw Error('Escena supera 8 MiB');busy=true;try{const text=await file.text();if(projectResources)await projectResources.prepare(JSON.parse(text));edit(()=>restore({json:text}));status('Escena cargada · formato v1/v2 compatible');}finally{busy=false;}});
    $('undo').onclick=action(()=>historyMove(undo,redo));$('redo').onclick=action(()=>historyMove(redo,undo));
    for(const b of document.querySelectorAll('[data-mode]'))b.onclick=action(()=>setMode(b.dataset.mode));$('space').onclick=action(changeSpace);
    $('frame').onclick=action(frameSelection);$('resetView').onclick=action(resetView);$('preview').onclick=action(()=>{if(externalSelection()||!selected.active||!selected.getComponent('camera')?.enabled)throw Error('Cámara inactiva');cancelPointer();gizmos.enabled=false;engine.camera=selected;$('preview').setAttribute('aria-pressed','true');status('Previsualización de cámara');});
    $('newProject').onclick=action(()=>showProjectDialog('create'));$('openProject').onclick=action(()=>showProjectDialog('open'));
    $('projectCreateMode').onclick=()=>{if(!busy)showProjectDialog('create');};$('projectOpenMode').onclick=()=>{if(!busy)showProjectDialog('open');};
    $('projectCancel').onclick=()=>{if(project.current&&!busy)$('projectDialog').close();};
    $('projectDialog').addEventListener('cancel',ev=>{if(!project.current||busy)ev.preventDefault();});
    $('projectForm').onsubmit=async ev=>{ev.preventDefault();if(game||busy)return;const f=ev.target.elements,base=f.base.value.trim(),name=f.name.value.trim(),path=f.path.value.trim();
        $('projectConfirm').disabled=true;try{await withProject(async()=>{
            if(project.current)await project.save(session.document());
            let result;if(projectMode==='create'){const document=freshDocument('Main',true);result=await project.create(base,name,document);}else result=await project.open(path);
            const persisted=await adoptProject(result);await assetBrowser.setDisk(folder=>project.assets(folder),reportError);$('projectDialog').close();unlockProject();status(persisted?'Proyecto listo':'No se pudo guardar la sesión en LocalStorage.',!persisted);
        });}catch(error){reportError(error);}finally{$('projectConfirm').disabled=false;}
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
    $('refreshAssets').onclick=action(async()=>{await assetBrowser.refresh();await refreshScriptSearch();});
    $('assetPanel').oncontextmenu=ev=>{if(project.current&&!ev.target.closest('input,button,nav')){ev.preventDefault();$('newAsset').click();}};
    $('hierarchy').oncontextmenu=action(ev=>{if(ev.target.closest('.hierarchy-tools,#hierarchySearchOptions'))return;ev.preventDefault();select(session.root);openPrimitiveMenu(ev);});
    const primitive=$('primitiveMenu');actantMenu=new ContextMenu($('actantContextMenu'));
    primitive.onclick=action(()=>{if(primitive.getAttribute('aria-expanded')==='true'){actantMenu.close(true);return;}const r=primitive.getBoundingClientRect();openPrimitiveMenu({clientX:r.left,clientY:r.bottom},true);});bindHierarchySearch();
    bindModelPicker();openAssetPicker=bindAssetPicker();$('audit').onclick=action(()=>$('auditDialog').showModal());$('runNativeAudit').onclick=action(()=>{$('auditDialog').close();return auditEditor();});bindViewport();bindSplitters();bindLayers();bindPreferences();bindMenus();
}
async function main(){
    engine=await xactoraengine.create(canvas,{bakingLights:'off',simulationEnabled:false});engine.onError=error=>{status(error.message??String(error),true);console.error(error);};
    try{
        const r=engine.renderer,assets=new Map([['box',r.createMesh(boxGeometry())],['sphere',r.createMesh(sphereGeometry())],['matte',r.createMaterial({roughness:.65})]]);
        builtinAssets=assets;session=new SceneSession(engine,assets,{cursor:true});defaultScene();starter=JSON.stringify(session.snapshot());
        viewCamera=engine.createEntity('Editor camera');viewCamera.addComponent('camera',{fov:60,near:.05,far:2000});
        gizmos=await Gizmos.create(r);gizmos.root=session.root;gizmos.cursor=session.cursor;resetView();select(session.root);bind();
        assetBrowser=new AssetBrowser($('assetPanel'),assets,r,id=>{if(game||busy||!project.current||engine.disposed||engine.deviceLoss)return;cancelPointer();assetBrowser.select(id);selectedScene=null;gizmos.setSelection(null);
            const active=previewQueue.active;if(active){const update=()=>{if(!game&&activeAsset()&&!busy){editorView();refreshTree();}};active.task.then(update,update);}else{editorView();refreshTree();}refreshInspector();},(id,options)=>projectResources.previewTexture(id,options));
        assetBrowser.beforeNavigate=()=>{retryPreview=null;interactivePreviewKey=null;};
        assetBrowser.onPreviewInvalidated=()=>{previewDone.clear();};
        assetBrowser.onPreviewVisible=id=>{
            if(game||!project.current||previewDone.get(id)===false||previewQueue.active?.id===id||(previewQueue.pending.get(id)?.priority??0)>=1)return;
            const asset=assetBrowser.items.find(item=>item.assetId===id);
            if(isPreview3D(asset))requestPreview(asset,1).catch(()=>{});
        };
        assetBrowser.onNavigate=hadSelection=>{
            if(hadSelection&&!selectedScene){
                gizmos.setSelection(selected);const active=previewQueue.active;
                const update=()=>{if(!game&&!busy&&!activeAsset()&&!selectedScene){refreshTree();refreshInspector();}};
                if(active)active.task.then(update,update);else{refreshTree();refreshInspector();}
            }
            scheduleFolderPreviews();
        };
        await withProject(initializeProjects);
        const statFields=['statFPS','statDraws','statGPU','statCPU','statFrame'].map($);
        const ms=value=>Number.isFinite(value)?value.toFixed(2)+' ms':'—';
        let last=0;engine.frameSystems.add(()=>{const now=performance.now();if(!preferences.stats||layer!=='viewport'||now-last<250)return;last=now;const s=r.stats,frame=engine.frameTimeMs;const values=[frame>0?Math.round(1000/frame):'—',s.drawCalls??'—',ms(s.gpuTiming&&now-s.gpuTiming.timestamp<=2500?s.gpuMs:null),ms(s.cpuSubmitMs),ms(frame>0?frame:null)];for(let i=0;i<values.length;i++){const value=String(values[i]);if(statFields[i].textContent!==value)statFields[i].textContent=value;}});
        window.addEventListener('beforeunload',ev=>{if(project.pendingWrites||project.unsaved){ev.preventDefault();ev.returnValue='';}});
        window.addEventListener('pagehide',ev=>{if(!ev.persisted){const draining=previewQueue.cancel();Promise.resolve(draining).catch(()=>{}).then(()=>engine.dispose()).catch(console.error);}});
    }catch(error){await engine.dispose();throw error;}
}
main().catch(error=>{status(error.message??String(error),true);console.error(error);});
