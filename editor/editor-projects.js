import {validateEditorViewport,migrateSceneMetadata,stripSceneMetadata} from './public/scene-metadata.js';
import {openSOGArchive} from '../src/assets/gaussian-sog.js';
import {lodArtifactIdentity,deserializeLODArtifact,serializeLODArtifact,lodLevelPaths,serializeLODLevels,deserializeLODLevels} from '../src/assets/lod-artifact.js';
import {isGaussianSplatAsset,isStreamedSplatAsset,gaussianPLYHeader,gaussianStreamHeader,gaussianStreamIndex} from '../src/assets/gaussian-splat.js';
import {splatDocuments} from '../src/core/scene-references.js';
import {serveFile,mediaType} from './media-stream.js';
import {environmentCubeDocument,isEnvironmentAsset,isEnvironmentFaceAsset,isEnvironmentCubeAsset,isEnvironmentVideoAsset} from '../src/assets/environment-document.js';
import {pipeline} from 'node:stream/promises';
import {sceneSettings} from '../src/core/scene-settings.js';
import {resolveGeometryLODProfile} from '../src/renderer/lod-quality.js';
import {scriptBindings} from '../src/core/scripts.js';
import { mkdir, readdir, readFile, writeFile, stat, rename, unlink, lstat, realpath, rmdir, link, open, mkdtemp, copyFile, rm } from 'node:fs/promises';
import { resolve, join, relative, isAbsolute, sep, extname, dirname, basename } from 'node:path';
import { homedir, tmpdir, totalmem, freemem } from 'node:os';
import { randomUUID, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { createReadStream } from 'node:fs';
import { texturePageLayout, texturePageRange } from '../src/assets/texture-pages.js';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { auditProduct } from '../tools/product-audit.js';
import { ASSET_LIMIT, LEGACY_ASSET_LIMIT, assetIdValid, PREVIEW_SIZE, JSON_LIMIT, SCENE_LIMIT, sceneWriteOperation } from './public/projects.js';
import { newMaterialDocument, materialDocument, materialSnapshot, mergeMaterialDocument, textureMime, isMaterialAsset, materialTextureSlots } from './public/material.js';
import { sceneLimits, normalizeSceneComponentDefaults, runtimePrefabSelection, runtimePrefabDocument, runtimePrefabBudget } from '../src/core/scene.js';
import { sceneCount, referencedAssets, renderDocuments, audioDocuments, scriptDocuments, isPrefabAsset, prefabDocument } from './public/scenes.js';
import { isAudioAsset } from '../src/audio/audio.js';
import { setTimeout as delay } from 'node:timers/promises';
import { rmSync, constants } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {runtimeSettingKey} from '../src/assets/project-settings.js';
import { gameSettings, validateGameManifest } from '../src/assets/project-game.js';
import { touchLayout } from '../src/core/input.js';
import { gameHUD } from '../src/core/game-ui.js';
import { parseKTX2, textureCacheRangeLimit, textureFormat } from '../src/gpu/textures.js';
import { readTextureRange } from './texture-cache-range.js';
import {bc7KTX2Header} from '../src/gpu/bc7.js';
import { decodeGLBLightmapPackage } from '../src/assets/glb-lightmap-package.js';
import {parseGLBRanges} from '../src/assets/glb-data.js';
import {CooperativeWork} from '../src/core/cooperative-work.js';
import {buildFingerprint} from '../tools/build-fingerprint.js';
import { planGLBPackage, validateGLBReimport } from './glb-package.js';



const assetPath=(folder,name)=>folder?folder+'/'+name:name;
const textureCacheFolder='.xactora-textures';
const cacheRecipe=/^bc7m6-v1-(?:srgb|linear)-[01]-[01]-[a-f0-9]{64}$/;
const importable=/\.(ply|xgs|sog|glb|wglm|hdr|mp4|webm|png|jpe?g|webp|gif|ktx2|mat|json|js|wgsl|txt|md|html?|css)$/i;
// Both directions belong to this request only. Validate the manifest once.
function records(manifest){
    const registry=new Map(),paths=new Map();
    if(manifest.assets!==undefined&&(manifest.assets===null||Object.getPrototypeOf(manifest.assets)!==Object.prototype))throw Error('Invalid asset registry');
    for(const [id,path] of Object.entries(manifest.assets??{})){
        if(!assetIdValid(id)||typeof path!=='string'||path.length>2048||!path.split('/').every(nameValid)||paths.has(path))throw Error('Invalid asset registry');
        registry.set(id,path);
        paths.set(path,id);
    }
    return {registry,paths};
}
function registeredPath(registry,id){if(!registry.has(id))throw Error('Unknown asset ID');return registry.get(id);}
function importedBytes(value){
    if(typeof value!=='string'||value.length>Math.ceil(LEGACY_ASSET_LIMIT/3)*4||value.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(value))throw Error('Invalid or oversized asset data');
    const bytes=Buffer.from(value,'base64');
    if(bytes.toString('base64')!==value||bytes.length>LEGACY_ASSET_LIMIT)throw Error('Asset exceeds 16 MiB');
    return bytes;
}
// The service queue admits one upload at a time. Content-Length is mandatory
// for binary File/Blob requests; allocate exactly once, not chunks + concat.
async function uploadedBytes(req,limit=ASSET_LIMIT){
    const length=Number(req.headers['content-length']);
    if(!Number.isSafeInteger(length)||length<0||length>limit)throw Error(`Asset exceeds ${limit/1048576} MiB or invalid Content-Length`);
    const bytes=Buffer.allocUnsafe(length);let offset=0;
    for await(const chunk of req){if(offset+chunk.length>length)throw Error('Invalid upload length');chunk.copy(bytes,offset);offset+=chunk.length;}
    if(offset!==length||!req.complete)throw Error('Incomplete asset upload');return bytes;
}
async function validateSplatSource(name,source){
    if(isStreamedSplatAsset(name)){const header=await source.read(0,12),{length}=gaussianStreamHeader(header,source.size);gaussianStreamIndex(header,await source.read(12,12+length),source.size);}
    else if(/\.sog$/i.test(name))await openSOGArchive(source);
    else gaussianPLYHeader(await source.read(0,Math.min(65536,source.size)),source.size);
}
async function readBinaryAsset(file,maxBytes){
    const limit=maxBytes??ASSET_LIMIT;if(!Number.isSafeInteger(limit)||limit<0||limit>ASSET_LIMIT)throw Error('Invalid asset read limit');
    const handle=await open(file,'r');
    try{
        const {size}=await handle.stat();if(size>limit)throw Error(`Asset exceeds read budget (${(limit/1048576).toFixed(2)} MiB)`);
        const bytes=Buffer.allocUnsafe(size);let offset=0;
        while(offset<size){const {bytesRead}=await handle.read(bytes,offset,size-offset,offset);if(!bytesRead)throw Error('Asset changed during read');offset+=bytesRead;}
        if((await handle.stat()).size!==size)throw Error('Asset changed during read');return bytes;
    }finally{await handle.close();}
}
const json=value=>JSON.stringify(value,null,2)+'\n';
const nameValid=name=>typeof name==='string'&&name.length<=128&&name.length>0&&name.trim()===name&&!/[<>:"/\\|?*\x00-\x1f]/.test(name)&&!/[. ]$/.test(name)&&!/^\.{1,2}$/.test(name)&&! /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name);
function nameOf(name){if(!nameValid(name))throw Error('Invalid file or project name');return name;}
async function readJSON(file,limit=JSON_LIMIT){
    return retryBusy(async()=>{
        const s=await lstat(file);
        if(!s.isFile()||s.size>limit)throw Error('Invalid or oversized JSON file');
        return JSON.parse(await readFile(file,'utf8'));
    });
}
export async function retryBusy(operation,{timeout=10000,interval=100}={}){
    const deadline=Date.now()+timeout;
    for(;;){try{return await operation();}catch(error){if(!['EBUSY','EPERM','EACCES','ETXTBSY'].includes(error.code)||Date.now()>=deadline)throw error;await delay(interval);}}
}
async function atomicFile(file,content,{exclusive=false}={}){
    const tmp=file+'.'+randomUUID()+'.tmp';
    try{
        if(exclusive){const handle=await open(tmp,'wx');try{await handle.writeFile(content);await handle.sync();}finally{await handle.close();}await link(tmp,file);}
        else{await writeFile(tmp,content,{flag:'wx'});await retryBusy(()=>rename(tmp,file));}
    }finally{await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
}
function boundedJSON(value){const content=json(value);if(Buffer.byteLength(content)>JSON_LIMIT)throw Error('JSON exceeds 2 MiB');return content;}
async function atomicJSON(file,value){await atomicFile(file,boundedJSON(value));}
function sceneJSON(value){
    const compact=JSON.stringify(value)+'\n',bytes=Buffer.byteLength(compact);
    if(bytes>SCENE_LIMIT)throw Error(`Scene exceeds ${SCENE_LIMIT/1048576} MiB`);
    // Preserve readable small scenes, avoid whitespace overhead on large ones.
    if(bytes<=JSON_LIMIT){const pretty=json(value);if(Buffer.byteLength(pretty)<=JSON_LIMIT)return pretty;}
    return compact;
}
// Resolve only existing paths inside a declared project subtree. Reject links, including junctions.
async function inside(root,path='',directory=true){
    if(typeof path!=='string'||path.length>2048)throw Error('Invalid path');
    let target=root;
    for(const part of path?path.split('/'):[]){target=join(target,nameOf(part));const s=await lstat(target);if(s.isSymbolicLink())throw Error('Links are not supported');}
    const canonical=await realpath(target),rel=relative(root,canonical);
    if(rel==='..'||rel.startsWith('..'+sep)||isAbsolute(rel))throw Error('Path outside project');
    const s=await lstat(canonical);if(directory?!s.isDirectory():!s.isFile())throw Error('Invalid path type');return canonical;
}
function sceneName(name){nameOf(name);if(!name.toLowerCase().endsWith('.json'))throw Error('Expected .json scene');return name;}
function environmentDependencies(registry,value){
    const faces=Object.values(environmentCubeDocument(value).faces);
    for(const face of faces)if(!isEnvironmentFaceAsset(registeredPath(registry,face)))throw Error('Expected cube face image asset');
    return faces;
}
function checkScene(scene){
    scene=migrateSceneMetadata(scene);
    if(!scene||![1,2].includes(scene.version)||scene.coordinates!=='LH-Y-up-Z-forward'||(scene.version===2?!scene.entities?.[scene.root]:!Array.isArray(scene.nodes)))throw Error('Invalid scene document');
    const count=sceneCount(scene);
    if(count<1||count>sceneLimits.maxActants)throw Error('Scene node limit');
    if(scene.metadata?.editorViewport!==undefined)validateEditorViewport(scene.metadata.editorViewport);
    if(Object.hasOwn(scene,'settings'))sceneSettings(scene.settings);
    return scene;
}
const assetTypes={folder:'',json:'.json',material:'.mat',script:'.js',shader:'.wgsl',text:'.txt'};
const subassetKinds={prefab:'Prefab',material:'Material',mesh:'Malla',animation:'Animación',skeleton:'Esqueleto',morph:'Morph targets'};
function subassetType(name){if(isPrefabAsset(name))return 'prefab';if(isMaterialAsset(name))return 'material';return /\.(material|mesh|animation|skeleton|morph)\.json$/i.exec(name)?.[1].toLowerCase();}
// All supported text can be opened. Managed metadata and backups are editable
// copies only; authored scenes and prefabs use their existing validation.
function projectTextMode(p,path){
    if(typeof path!=='string'||path.length>2048||!path.split('/').every(part=>nameValid(part)&&!part.startsWith('.'))||!/\.(js|json|html?|css|md|txt)$/i.test(path))return null;
    if(path.toLowerCase()===p.manifestFile.toLowerCase()||/^backups(?:\/|$)/i.test(path))return 'copy';
    if(/^scenes\/[^/]+\.json$/i.test(path))return 'scene';
    if(path.startsWith('assets/')&&isPrefabAsset(path))return 'prefab';
    if(subassetType(path)||isEnvironmentCubeAsset(path))return 'copy';
    return 'text';
}
function assetIcon(name){
    return (isEnvironmentCubeAsset(name)||/\.hdr$/i.test(name)?'image':isPrefabAsset(name)?'group':subassetType(name))??((/\.(glb|gltf)$/i.test(name)||isGaussianSplatAsset(name))?'mesh':/\.(js|wgsl)$/i.test(name)?'code':/\.(png|jpe?g|webp|gif|ktx2)$/i.test(name)?'image':'file');
}

// Syntax only: use the same Node parser as npm run check, without importing
// the submitted module. Source is stdin, never a shell argument or a file path.
function checkScript(source){
    if(typeof source!=='string'||Buffer.byteLength(source)>JSON_LIMIT)throw Error('Script exceeds 2 MiB or invalid source');
    return new Promise((resolve,reject)=>{
        const child=spawn(process.execPath,['--check','--input-type=module'],{stdio:['pipe','ignore','pipe'],windowsHide:true,env:{...process.env,NODE_OPTIONS:''}});
        let stderr='',tail='',failed=false;
        const fail=error=>{if(!failed){failed=true;child.kill();reject(error);}};
        const timer=setTimeout(()=>fail(Error('Script syntax check timed out')),5000);
        child.stderr.setEncoding('utf8');child.stderr.on('data',chunk=>{stderr=(stderr+chunk).slice(0,256);tail=(tail+chunk).slice(-8192);});
        child.on('error',fail);child.stdin.on('error',error=>{if(error.code!=='EPIPE')fail(error);});
        child.on('close',(code,signal)=>{
            clearTimeout(timer);if(failed)return;
            if(code===0){resolve({ok:true});return;}
            const message=/^SyntaxError: (.+)$/m.exec(tail)?.[1],line=Number(/^\[stdin\]:(\d+)/m.exec(stderr)?.[1]);
            if(signal||!message){reject(Error('Script syntax check failed'));return;}
            resolve({ok:false,message,line:Number.isInteger(line)?line:null});
        });
        child.stdin.end(source,'utf8');
    });
}

// Parse and link the derived package without evaluating any authored module.
// Node's module parser is the authority, not the editor's highlighting lexer.
const executeFile=promisify(execFile);
// Windows Documents can be relocated (including OneDrive or a network share).
// Ask the operating system, not the browser or a guessed English folder name.
export async function defaultProjectBase({platform=process.platform,home=homedir(),documents}={}){
    if(documents===undefined&&platform==='win32'){
        const executable=join(process.env.SystemRoot??'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
        const {stdout}=await executeFile(executable,['-NoProfile','-NonInteractive','-Command',"[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; [Environment]::GetFolderPath('MyDocuments')"],{timeout:10000,maxBuffer:16384,windowsHide:true,encoding:'utf8'});
        documents=stdout.trim();
        if(!documents||!isAbsolute(documents))throw Error('No se pudo localizar la carpeta Documentos de Windows');
    }
    return join(documents??join(home,'Documents'),'xactora proyects');
}
async function validateExportScripts(target,entries,scripts){
    try{
        const command=executeFile(process.execPath,['--experimental-vm-modules',fileURLToPath(new URL('./validate-game-scripts.js',import.meta.url)),target],{
            timeout:30000,maxBuffer:65536,windowsHide:true,env:{...process.env,NODE_OPTIONS:''}
        });
        command.child.stdin.on('error',()=>{});
        command.child.stdin.end(JSON.stringify({entries,scripts}));
        await command;
    }catch(error){throw Error('Script export preflight: '+(error.stderr?.trim().slice(-4000)||error.message));}
}

// Metadata-only inspector reads use the engine parser and a pinned open handle.
async function modelMetadata(file){
    const handle=await open(file,'r'),work=new CooperativeWork({});
    try{
        const initial=await handle.stat(),source={size:initial.size,read:async(start,end)=>{
            if(end-start>JSON_LIMIT)throw Error('GLB metadata exceeds inspector budget');
            const bytes=Buffer.alloc(end-start),{bytesRead}=await handle.read(bytes,0,bytes.length,start);
            if(bytesRead!==bytes.length)throw Error('GLB metadata truncated');return bytes;
        }};
        const {json}=await parseGLBRanges(source,ASSET_LIMIT,work),final=await handle.stat();
        if(final.size!==initial.size||final.mtimeMs!==initial.mtimeMs||final.ctimeMs!==initial.ctimeMs)throw Error('GLB metadata source changed');
        return {json,metadataBytes:work.peakInputReserved};
    }finally{work.releaseInput();await handle.close();}
}

export class EditorProjects {
    #mediaKey=randomBytes(32);
    mediaURL(project,id){
        const payload=Buffer.from(JSON.stringify([project,id])).toString('base64url');
        const tag=createHmac('sha256',this.#mediaKey).update(payload).digest('hex');
        return '/__editor/media?key='+payload+'.'+tag;
    }
    async serveAsset(req,res,url){
        const host=req.headers.host??'',origin=req.headers.origin,site=req.headers['sec-fetch-site'];
        if(!/^127\.0\.0\.1:\d+$|^localhost:\d+$/.test(host)||origin&&origin!==`http://${host}`||site!=='same-origin')throw Error('Invalid media origin');
        const key=url.searchParams.get('key')??'',m=/^([A-Za-z0-9_-]{1,12000})\.([a-f0-9]{64})$/.exec(key);
        if(!m||!timingSafeEqual(Buffer.from(m[2],'hex'),createHmac('sha256',this.#mediaKey).update(m[1]).digest()))throw Error('Invalid media key');
        const [project,id]=JSON.parse(Buffer.from(m[1],'base64url').toString());
        if(!this.opened.has(project))throw Error('Project not open');const p=await this.project(project);
        if(p.root!==project)throw Error('Project path changed');const path=registeredPath(p.registry,id);
        if(!isEnvironmentVideoAsset(path)&&!isAudioAsset(path)&&!/\.glb$/i.test(path)&&!isGaussianSplatAsset(path))throw Error('Expected seekable asset');
        await serveFile(req,res,await inside(p.assets,path,false),{'Content-Type':isAudioAsset(path)?({'wav':'audio/wav','mp3':'audio/mpeg','ogg':'audio/ogg','m4a':'audio/mp4','flac':'audio/flac','aac':'audio/aac'}[extname(path).slice(1).toLowerCase()]):isEnvironmentVideoAsset(path)?mediaType(path):isGaussianSplatAsset(path)?'application/octet-stream':'model/gltf-binary'});
    }
    constructor(base=null,protectedRoot=null){this.base=base;this.protectedRoot=protectedRoot;this.opened=new Set();this.queue=Promise.resolve();}
    run(op,data={},upload=null,signal){const result=this.queue.then(()=>this.execute(op,data,upload,signal));this.queue=result.catch(()=>{});return result;}
    requireOutsideEngine(path){
        if(!this.protectedRoot)return;
        const rel=relative(this.protectedRoot,path);
        if(!rel||!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep))throw Error('Project folders must be outside the engine source directory');
    }
    async defaultBase(){if(this.base===null)this.base=await defaultProjectBase();return this.base;}
    async catalogue(signal){
        const base=await this.defaultBase();let entries;
        this.requireOutsideEngine(resolve(base));
        try{const canonical=await realpath(base);this.requireOutsideEngine(canonical);entries=await readdir(canonical,{withFileTypes:true});}
        catch(error){if(error.code==='ENOENT')return {base,projects:[],unavailable:[]};throw error;}
        const projects=[],unavailable=[];
        for(const entry of entries){
            signal?.throwIfAborted();
            if(!entry.isDirectory()||!nameValid(entry.name))continue;
            const path=join(base,entry.name);let files;
            try{files=await readdir(path,{withFileTypes:true});}catch(error){unavailable.push({name:entry.name,error:error.message});continue;}
            if(!files.some(f=>f.name.toLowerCase().endsWith('.xac')||f.name==='project.json'))continue;
            try{const p=await this.project(path),meta=await lstat(p.manifestPath);await inside(p.scenes,p.manifest.startScene,false);
                projects.push({name:p.manifest.name,path:p.root,file:p.manifestFile,description:p.manifest.description??'',startScene:p.manifest.startScene,modified:meta.mtime.toISOString(),legacy:p.manifestFile==='project.json'});
            }catch(error){unavailable.push({name:entry.name,error:error.message});}
        }
        projects.sort((a,b)=>b.modified.localeCompare(a.modified)||a.name.localeCompare(b.name));
        return {base,projects,unavailable};
    }
    async project(path){
        if(typeof path!=='string'||!isAbsolute(path))throw Error('Choose an absolute project path');
        const selected=await lstat(path);
        if(selected.isSymbolicLink())throw Error('Links are not supported');
        const root=await realpath(selected.isFile()?dirname(path):path);this.requireOutsideEngine(root);
        const entries=await readdir(root,{withFileTypes:true});
        const files=entries.filter(e=>e.name.toLowerCase().endsWith('.xac')||e.name==='project.json');
        if(files.length!==1)throw Error('Expected exactly one .xac or legacy project.json manifest');
        const manifestFile=files[0].name;
        if(selected.isFile()&&basename(path)!==manifestFile)throw Error('Invalid project manifest');
        const manifestPath=await inside(root,manifestFile,false),manifest=await readJSON(manifestPath);
        if(manifest.version!==1||manifest.coordinates!=='LH-Y-up-Z-forward'||!nameValid(manifest.name)||manifestFile!=='project.json'&&manifestFile!==manifest.name+'.xac')throw Error('Unsupported project format');
        if(manifest.gameSettings!==undefined)gameSettings(manifest.gameSettings);
        sceneName(manifest.startScene);const {registry,paths}=records(manifest);
        if(manifest.hud!==undefined)gameHUD(manifest.hud);if(manifest.touchLayout!==undefined)touchLayout(manifest.touchLayout);
        if(manifest.deferRuntimePrefabs!==undefined&&typeof manifest.deferRuntimePrefabs!=='boolean')throw Error('Invalid runtime prefab loading mode');
        for(const id of runtimePrefabSelection(manifest.runtimePrefabs))if(!isPrefabAsset(registeredPath(registry,id)))throw Error('Expected runtime prefab asset');
        if(manifest.description!==undefined&&(typeof manifest.description!=='string'||manifest.description.length>4096))throw Error('Invalid project description');
        const assets=await inside(root,'assets'),scenes=await inside(root,'scenes');
        return {root,manifest,manifestFile,manifestPath,assets,scenes,registry,paths};
    }
    projectInfo(p){
        return {name:p.manifest.name,file:p.manifestFile,version:p.manifest.version,coordinates:p.manifest.coordinates,startScene:p.manifest.startScene,description:p.manifest.description??'',assetCount:p.registry.size,gameSettings:gameSettings(p.manifest.gameSettings),...(p.manifest.runtimePrefabs===undefined?{}:{runtimePrefabs:p.manifest.runtimePrefabs}),...(p.manifest.deferRuntimePrefabs===undefined?{}:{deferRuntimePrefabs:p.manifest.deferRuntimePrefabs}),legacy:p.manifestFile==='project.json',...(p.manifest.hud===undefined?{}:{hud:p.manifest.hud}),...(p.manifest.touchLayout===undefined?{}:{touchLayout:p.manifest.touchLayout})};
    }
    async listing(project){
        const result=[];
        for(const entry of await readdir(project.scenes,{withFileTypes:true})){
            if(!entry.isFile()||!nameValid(entry.name)||extname(entry.name).toLowerCase()!=='.json')continue;
            const s=await lstat(join(project.scenes,entry.name));
            let count=null;
            try{
                count=sceneCount(checkScene(await readJSON(join(project.scenes,entry.name),SCENE_LIMIT)));
            }catch{/* Invalid external scene remains visible and cannot be counted. */}
            result.push({name:entry.name,bytes:s.size,modified:s.mtime.toISOString(),count});
        }
        return result.sort((a,b)=>a.name.localeCompare(b.name));
    }
    // sceneDocument replaces only derived assets; compare those rather than serializing the entire scene twice.
    async activate(project,scene){
        const file=sceneName(scene),path=await inside(project.scenes,file,false),previous=checkScene(await readJSON(path,SCENE_LIMIT)),document=await this.sceneDocument(project,project.registry,previous);
        if(JSON.stringify(previous.assets)!==JSON.stringify(document.assets))await atomicFile(path,sceneJSON(document));
        const scenes=await this.listing(project);
        this.opened.add(project.root);
        return {path:project.root,name:project.manifest.name,scene:file,document,scenes,info:this.projectInfo(project)};
    }
    async saveRegistry(p,registry){await atomicJSON(p.manifestPath,{...p.manifest,assets:Object.fromEntries(registry)});}
    async modelLinks(p,registry,source=null,knownMeshes=null){
        const meshes=[];
        for(const [id,path] of registry){
            if(!/\.mesh\.json$/i.test(path))continue;
            const doc=knownMeshes?.get(id)??await readJSON(await inside(p.assets,path,false));
            if(doc.version!==1||!assetIdValid(doc.source)||!Number.isInteger(doc.index)||doc.index<0||!Array.isArray(doc.primitives))throw Error('Invalid mesh descriptor');
            if(!registry.has(doc.source)||!/\.glb$/i.test(registry.get(doc.source)))throw Error('Unknown source model');
            if(source!==null&&!(source instanceof Set?source.has(doc.source):doc.source===source))continue;
            for(const primitive of doc.primitives)if(primitive.material!==null&&!isMaterialAsset(registeredPath(registry,primitive.material)))throw Error('Invalid linked material');
            meshes.push({...doc,id});
        }
        return meshes;
    }
    // Persist a derived manifest, never a second authority for PBR or binary data.
    async sceneDocument(p,registry,document,override=null,verifyBakes=false){
        document=checkScene(document);
        const ids=referencedAssets(document),models=new Set();
        const background=document.settings?.environment?.background,hdr=background?.asset;
        if(hdr){
            const path=registeredPath(registry,hdr);
            if(!isEnvironmentAsset(path))throw Error('Expected HDR, image or video environment asset');
            if(background.type!=='solid'&&(background.type==='video')!==isEnvironmentVideoAsset(path))throw Error('Environment source type mismatch');
        }
        const ibl=document.settings?.environment?.lighting?.asset;
        if(ibl){
            const path=registeredPath(registry,ibl);
            if(!isEnvironmentAsset(path)||isEnvironmentVideoAsset(path))throw Error('Independent IBL requires a static environment asset');
        }
        for(const script of scriptDocuments(document))for(const binding of scriptBindings(script))if(!/\.js$/i.test(registeredPath(registry,binding.asset)))throw Error('Expected a script asset');
        for(const splat of splatDocuments(document))if(splat?.asset&&!isGaussianSplatAsset(registeredPath(registry,splat.asset)))throw Error('Expected Gaussian splat asset');
        for(const source of audioDocuments(document))if(source?.clip&&!isAudioAsset(registeredPath(registry,source.clip)))throw Error('Expected an audio asset');
        const bakes=new Map();
        for(const {model} of document.version===2?Object.values(document.entities):document.nodes)if(model?.asset){
            const path=registeredPath(registry,model.asset);
            if(Object.hasOwn(model,'bakeSource')){
                if(!/\.wglm$/i.test(path)||model.asset===model.bakeSource||Object.hasOwn(model,'clip')||!/\.glb$/i.test(registeredPath(registry,model.bakeSource)))throw Error('Invalid baked model reference');
                if(bakes.has(model.asset)&&bakes.get(model.asset)!==model.bakeSource)throw Error('Conflicting baked model sources');
                bakes.set(model.asset,model.bakeSource);models.add(model.bakeSource);
            }else{if(/\.wglm$/i.test(path))throw Error('WGLM requires a source GLB');models.add(model.asset);}
        }
        if(verifyBakes)for(const [id,source] of bakes){
            const plan=await decodeGLBLightmapPackage(await readBinaryAsset(await inside(p.assets,registeredPath(registry,id),false),48*1048576));
            const hash=createHash('sha256');for await(const chunk of createReadStream(await inside(p.assets,registeredPath(registry,source),false)))hash.update(chunk);
            if(hash.digest('hex')!==plan.sourceHash)throw Error('Invalid or stale GLB lightmap package');
        }
        for(const render of renderDocuments(document))for(const key of [render?.mesh,render?.material])if(key?.startsWith('asset-')&&key.includes(':'))models.add(key.split(':')[0]);
        if(models.size)for(const mesh of await this.modelLinks(p,registry,models)){ids.add(mesh.id);for(const primitive of mesh.primitives)if(primitive.material)ids.add(primitive.material);}
        const assets=[];
        for(const id of ids){
            const path=registeredPath(registry,id),file=await inside(p.assets,path,false),entry={id,path};
            if(isMaterialAsset(path)){
                const pbr=materialSnapshot(override?.get(id)??await readJSON(file));
                // Keep the derived scene manifest compact. Original GLB provenance lives only in .mat.
                entry.document=pbr;
                for(const texture of Object.values(entry.document.maps??{})){if(!textureMime(registeredPath(registry,texture)))throw Error('Expected a supported texture asset');ids.add(texture);}
            }
            if(isEnvironmentCubeAsset(path))for(const face of environmentDependencies(registry,await readJSON(file)))ids.add(face);
            if(textureMime(path)||/\.mesh\.json$/i.test(path))Object.assign(entry,{guid:id,name:basename(path)});
            assets.push(entry);
        }
        assets.sort((a,b)=>a.id.localeCompare(b.id));
        return {...document,assets};
    }
    // Reuse mesh descriptors only within the current dependency operation.
    async previewSource(p,registry,id,knownMeshes){
        const path=registeredPath(registry,id);
        if(isMaterialAsset(path))return null;
        let source=id;
        if(/\.(mesh|animation)\.json$/i.test(path)){
            const descriptor=await readJSON(await inside(p.assets,path,false));source=descriptor.source;
            if(/\.mesh\.json$/i.test(path))knownMeshes.set(id,descriptor);
        }
        if(!/\.glb$/i.test(registeredPath(registry,source)))throw Error('Expected 3D preview asset');
        return source;
    }
    async materialPreviewDependents(p,registry,id,candidates){
        if(!isMaterialAsset(registeredPath(registry,id)))throw Error('Expected material asset');
        if(!Array.isArray(candidates)||candidates.length>10000||!candidates.every(assetIdValid))throw Error('Invalid preview candidates');
        const affected=new Set(),models=new Map(),knownMeshes=new Map();
        for(const candidate of new Set(candidates)){
            if(candidate===id){affected.add(id);continue;}
            const source=await this.previewSource(p,registry,candidate,knownMeshes);
            if(source!==null){if(!models.has(source))models.set(source,[]);models.get(source).push(candidate);}
        }
        if(models.size){
            // Match previewKey: every view of a model depends on its linked materials,
            // even a single mesh or clip. Resolve once for the candidate sources.
            for(const mesh of await this.modelLinks(p,registry,new Set(models.keys()),knownMeshes))
                if(mesh.primitives.some(primitive=>primitive.material===id))for(const candidate of models.get(mesh.source))affected.add(candidate);
        }
        return [...affected];
    }
    async previewKey(p,registry,id){
        const dependencies=new Set([id]),knownMeshes=new Map(),source=await this.previewSource(p,registry,id,knownMeshes);let links=[];
        if(source!==null){
            dependencies.add(source);
            links=await this.modelLinks(p,registry,source,knownMeshes);for(const mesh of links)for(const primitive of mesh.primitives)if(primitive.material)dependencies.add(primitive.material);
        }
        for(const key of dependencies){
            const name=registeredPath(registry,key);
            if(isMaterialAsset(name))for(const texture of Object.values(materialSnapshot(await readJSON(await inside(p.assets,name,false))).maps??{}))dependencies.add(texture);
        }
        const hash=createHash('sha256').update(JSON.stringify([p.root,id,links]));
        for(const key of [...dependencies].sort()){
            const name=registeredPath(registry,key),file=await inside(p.assets,name,false),stat=await lstat(file);
            hash.update(JSON.stringify([key,name,stat.size,stat.mtimeMs,stat.ctimeMs,stat.ino]));
        }
        return hash.digest('hex');
    }
    // Read-only snapshot of declared references, not a proof of runtime reachability.
    async scriptLinks(p,registry,ids){
        if(!Array.isArray(ids)||ids.length>10000||!ids.every(id=>assetIdValid(id)&&/\.js$/i.test(registeredPath(registry,id))))throw Error('Invalid script link selection');
        const pending=new Set(ids),linked=[];
        const collect=document=>{for(const script of scriptDocuments(document))for(const {asset} of scriptBindings(script))if(pending.delete(asset))linked.push(asset);};
        if(!pending.size)return linked;
        let count=0;
        for(const entry of await readdir(p.scenes,{withFileTypes:true})){
            if(!entry.isFile()||!nameValid(entry.name)||!/\.json$/i.test(entry.name))continue;
            if(++count>10000)throw Error('Scene catalogue exceeds 10000 entries');
            collect(checkScene(await readJSON(await inside(p.scenes,entry.name,false),SCENE_LIMIT)));
            if(!pending.size)return linked;
        }
        for(const path of registry.values())if(isPrefabAsset(path)){
            collect(prefabDocument(await readJSON(await inside(p.assets,path,false))));
            if(!pending.size)break;
        }
        return linked;
    }
    async assetReferences(p,registry,ids){
        if(!Array.isArray(ids)||!ids.length||ids.length>10000||registry.size>10000||!ids.every(assetIdValid))throw Error('Invalid reference selection or catalogue limit');
        const selected=new Set(ids),used=new Set(),references=[],unreferenced=[];
        for(const id of selected)registeredPath(registry,id);
        const limit=100;let referenceCount=0,scenes=0,unreferencedCount=0;
        const record=(from,source,targets)=>{
            for(const id of targets instanceof Set?targets:new Set(targets)){
                const to=registeredPath(registry,id);used.add(id);
                if(selected.has(source)||selected.has(id)){
                    referenceCount++;
                    if(references.length<limit)references.push({from,to:'assets/'+to});
                }
            }
        };
        const packageLink=(id,model)=>{
            if(!/\.glb$/i.test(registeredPath(registry,model)))throw Error('Invalid source model');
            record('assets/'+registry.get(model),model,[id]);
        };
        record(p.manifestFile,null,[...gameHUD(p.manifest.hud).filter(widget=>widget.type==='image').map(widget=>widget.asset),...runtimePrefabSelection(p.manifest.runtimePrefabs)]);
        for(const entry of await readdir(p.scenes,{withFileTypes:true})){
            if(!nameValid(entry.name)||!entry.name.toLowerCase().endsWith('.json')||entry.isDirectory())continue;
            if(++scenes>10000)throw Error('Scene catalogue exceeds 10000 entries');
            record('scenes/'+entry.name,null,referencedAssets(checkScene(await readJSON(await inside(p.scenes,entry.name,false),SCENE_LIMIT))));
        }
        for(const mesh of await this.modelLinks(p,registry)){
            packageLink(mesh.id,mesh.source);
            record('assets/'+registry.get(mesh.id),mesh.id,[mesh.source,...mesh.primitives.map(primitive=>primitive.material).filter(id=>id!==null)]);
        }
        for(const [id,path] of registry){
            if(/\.mesh\.json$/i.test(path))continue; // already validated and read by modelLinks
            const file=await inside(p.assets,path,false),from='assets/'+path;
            if(isMaterialAsset(path)){
                const raw=await readJSON(file),material=materialSnapshot(raw),source=raw.gltf;
                const textures=new Set(Object.values(material.maps??{}));
                if(source){packageLink(id,source.model);for(const binding of Object.values(source.textures))textures.add(binding.asset);}
                for(const texture of textures)if(!textureMime(registeredPath(registry,texture)))throw Error('Expected a supported texture asset');
                record(from,id,source?[source.model,...textures]:textures);
            }else if(isEnvironmentCubeAsset(path))record(from,id,environmentDependencies(registry,await readJSON(file)));
            else if(isPrefabAsset(path))record(from,id,referencedAssets(prefabDocument(await readJSON(file))));
            else if(/\.(animation|skeleton|morph)\.json$/i.test(path)){
                const doc=await readJSON(file);
                if(doc.version!==1||!Number.isInteger(doc.index)||doc.index<0)throw Error('Invalid subasset descriptor');
                packageLink(id,doc.source);record(from,id,[doc.source]);
            }
        }
        for(const [id,path] of registry)if(!used.has(id)){
            unreferencedCount++;
            if(unreferenced.length<limit)unreferenced.push('assets/'+path);
        }
        return {registered:registry.size,scenes,referenceCount,references,unreferencedCount,unreferenced};
    }
    async texturePages(p,registry,op,data,signal){
        const source=await inside(p.assets,registeredPath(registry,data.id),false);
        if(textureMime(source)!=='image/png')throw Error('Paged preparation currently requires a non-interlaced RGB/RGBA8 PNG source');
        const parent=textureCacheFolder+'/'+data.id;
        if(op==='texturePageRead'){
            if(!data.binary)throw Error('Binary texture page read required');
            if(!/^[a-f0-9]{64}$/.test(data.hash))throw Error('Invalid page source hash');
            const folder=parent+'/pages-v1-'+data.hash,manifest=await readJSON(await inside(p.assets,folder+'/manifest.json',false));
            if(manifest.sourceHash!==data.hash)throw Error('Texture page identity mismatch');
            const range=texturePageRange(manifest,data.x,data.y),file=await open(await inside(p.assets,folder+'/base.rgba',false),'r');
            try{
                const bytes=Buffer.alloc(range.bytes);
                let n=0;
                while(n<bytes.length){
                    const result=await file.read(bytes,n,bytes.length-n,range.offset+n);
                    if(!result.bytesRead)throw Error('Truncated texture page');
                    n+=result.bytesRead;
                }
                return {bytes};
            }finally{await file.close();}
        }
        if(!Number.isSafeInteger(data.maxDecodedBytes)||data.maxDecodedBytes<1||data.maxDecodedBytes>256*1048576)throw Error('Invalid texture page budget');
        const digest=createHash('sha256');for await(const bytes of createReadStream(source,{signal}))digest.update(bytes);const hash=digest.digest('hex');
        if(data.hash&&data.hash!==hash)throw Error('Original texture changed during preparation');
        for(const relativePath of [textureCacheFolder,parent]){try{await mkdir(join(p.assets,relativePath));}catch(error){if(error.code!=='EEXIST')throw error;}await inside(p.assets,relativePath);}
        const dir=await inside(p.assets,parent),name='pages-v1-'+hash,folder=parent+'/'+name;
        try{
            const manifest=await readJSON(await inside(p.assets,folder+'/manifest.json',false)),layout=texturePageLayout(manifest.width,manifest.height,manifest.tileSize);
            if(manifest.sourceHash!==hash||(await lstat(await inside(p.assets,folder+'/base.rgba',false))).size!==layout.bytes)throw Error('Invalid persistent texture pages');
            return {...manifest,cached:true};
        }catch(error){if(error.code!=='ENOENT')throw error;}
        const temporary=await mkdtemp(join(dir,'.prepare-'));let worker;
        try{
            signal?.throwIfAborted();
            const result=await new Promise((resolve,reject)=>{
                worker=new Worker(new URL('./texture-page-worker.js',import.meta.url),{workerData:{source,target:join(temporary,'base.rgba'),tileSize:256,maxDecodedBytes:data.maxDecodedBytes}});
                const abort=()=>reject(signal.reason);signal?.addEventListener('abort',abort,{once:true});
                worker.once('message',value=>value.error?reject(Error(value.error)):resolve(value.result));
                worker.once('error',reject);
                worker.once('exit',code=>reject(Error('Texture page worker exited '+code)));
                worker.once('exit',()=>signal?.removeEventListener('abort',abort));if(signal?.aborted)abort();
            });
            if(result.sourceHash!==hash)throw Error('Original texture changed during page preparation');signal?.throwIfAborted();
            await atomicJSON(join(temporary,'manifest.json'),result);await rename(temporary,join(dir,name));
            // Derived versions only; the original asset is never touched.
            for(const entry of await readdir(dir,{withFileTypes:true}))if(entry.isDirectory()&&entry.name!==name&&/^pages-v1-[a-f0-9]{64}$/.test(entry.name))await rm(await inside(p.assets,parent+'/'+entry.name),{recursive:true});
            return {...result,cached:false};
        }finally{await worker?.terminate();await rm(temporary,{recursive:true,force:true});}
    }
    // Derived geometry is private to the project, never a registered asset.
    // The source digest is recomputed on every admission, not trusted from the client.
    async lodCache(p,registry,op,data,upload,signal){
        const sourcePath=registeredPath(registry,data.id);
        if(!/\.glb$/i.test(sourcePath))throw Error('LOD cache requires a GLB asset');
        if(op!=='lodCacheInvalidate'||data.meshIndex!==undefined)if(!Number.isInteger(data.meshIndex)||data.meshIndex<0||data.meshIndex>65535)throw Error('Invalid LOD mesh index');
        const profile=data.profile??'balanced';
        const source=await inside(p.assets,sourcePath,false);
        const sourceStat=await stat(source);
        const stamp=`${sourceStat.size}:${sourceStat.mtimeMs}:${sourceStat.ctimeMs}`;
        this.lodDigests??=new Map();
        let cached=this.lodDigests.get(source);
        if(!cached||cached.stamp!==stamp){
            const digest=createHash('sha256');
            for await(const part of createReadStream(source)){signal?.throwIfAborted();digest.update(part);}
            const after=await stat(source);
            if(`${after.size}:${after.mtimeMs}:${after.ctimeMs}`!==stamp)throw Error('GLB changed during LOD cache validation');
            cached={stamp,hash:digest.digest('hex')};
            if(this.lodDigests.size>=64)this.lodDigests.delete(this.lodDigests.keys().next().value);
            this.lodDigests.set(source,cached);
        }
        const identity=lodArtifactIdentity(cached.hash,profile);
        const folder='.xactora-lod/'+data.id;
        const paths=lodLevelPaths(sourcePath,data.meshIndex??0,identity);
        const recipe=paths[0].split('/')[0];
        const readLevels=async()=>{
            const parts=[];
            for(const path of paths){
                try{parts.push(await readBinaryAsset(await inside(p.assets,folder+'/'+path,false),64*1024*1024));}
                catch(error){if(error.code==='ENOENT')break;throw error;}
            }
            if(!parts.length)return null;
            const levels=deserializeLODLevels(parts,identity);
            return new Uint8Array(serializeLODArtifact(levels,identity));
        };
        if(op==='lodCacheInvalidate'){
            let dir;
            try{dir=await inside(p.assets,folder);}catch(error){if(error.code==='ENOENT')return {invalidated:0};throw error;}
            let count=0;
            for(const entry of await readdir(dir,{withFileTypes:true})){
                if(!entry.isDirectory()||!entry.name.endsWith('-'+profile))continue;
                if(data.meshIndex!==undefined&&!entry.name.startsWith(data.meshIndex+'-'))continue;
                const target=await inside(p.assets,folder+'/'+entry.name);
                count+=(await readdir(target)).filter(name=>/-lod[123]\.xlod$/.test(name)).length>0?1:0;
                await rm(target,{recursive:true});
            }
            // Remove legacy recipe files as well; they are not valid in the new layout.
            for(const entry of await readdir(dir,{withFileTypes:true}))if(entry.isFile()&&
                (data.meshIndex===undefined||entry.name.startsWith(data.meshIndex+'-'))&&entry.name.endsWith('-'+profile+'-v2.xlod')){
                await unlink(await inside(p.assets,folder+'/'+entry.name,false));count++;
            }
            return {invalidated:count};
        }
        if(op==='lodCacheRead'||op==='lodCacheStatus'){
            try{
                const bytes=await readLevels();
                return op==='lodCacheStatus'?{status:bytes?'Cached':'Not baked',sourceHash:identity.sourceHash}:{bytes};
            }catch(error){if(error.code==='ENOENT'||/Invalid LOD artifact|LOD artifact identity|Invalid individual LOD/.test(error.message))return op==='lodCacheStatus'?{status:'Not baked'}:{bytes:null};throw error;}
        }
        if(op!=='lodCacheWrite'||!upload)throw Error('Invalid LOD cache operation');
        const bytes=await uploadedBytes(upload,64*1024*1024);
        signal?.throwIfAborted();
        const levels=deserializeLODArtifact(bytes,identity);
        if(!levels.length)throw Error('LOD cache requires at least one level');
        const parts=serializeLODLevels(levels,identity);
        for(const part of ['.xactora-lod',folder,folder+'/'+recipe]){
            try{await mkdir(join(p.assets,part));}catch(error){if(error.code!=='EEXIST')throw error;}
            await inside(p.assets,part);
        }
        const dir=await inside(p.assets,folder+'/'+recipe);
        for(let i=0;i<parts.length;i++)await atomicFile(join(dir,paths[i].split('/')[1]),parts[i]);
        // A shorter recook must not leave a stale higher LOD behind.
        for(let i=parts.length;i<paths.length;i++)await unlink(join(dir,paths[i].split('/')[1])).catch(error=>{if(error.code!=='ENOENT')throw error;});
        // Retire obsolete recipes only after the replacement has been written.
        const parent=await inside(p.assets,folder);
        for(const entry of await readdir(parent,{withFileTypes:true})){
            if(entry.isDirectory()&&entry.name!==recipe&&entry.name.startsWith(data.meshIndex+'-')&&entry.name.endsWith('-'+profile))
                await rm(await inside(p.assets,folder+'/'+entry.name),{recursive:true});
            if(entry.isFile()&&entry.name.startsWith(data.meshIndex+'-')&&entry.name.endsWith('-'+profile+'-v2.xlod'))
                await unlink(await inside(p.assets,folder+'/'+entry.name,false));
        }
        return {stored:true,bytes:parts.reduce((sum,part)=>sum+part.byteLength,0),levels:parts.length};
    }
    async textureCache(p,registry,op,data,upload,signal){
        const path=registeredPath(registry,data.id);
        if(!textureMime(path)&&!/\.glb$/i.test(path))throw Error('Invalid texture cache asset');
        if(typeof data.slot!=='string'||typeof data.key!=='string'||!/^image(?:[0-9]{1,6})?$/.test(data.slot)||!cacheRecipe.test(data.key))throw Error('Invalid texture cache key');
        // The prefix + digest may exceed the ordinary asset name limit. Keep
        // identities in a dedicated subdirectory, never register derivatives.
        const folder=textureCacheFolder+'/'+data.id,shortName=data.slot+'-'+data.key+'.ktx2';
        if(op==='textureCacheRead'){
            if(!data.binary)throw Error('Binary texture cache read required');
            try{
                const file=await inside(p.assets,folder+'/'+shortName,false);
                return data.range?await readTextureRange(file,{...data.range,maxBytes:data.maxBytes}):{bytes:await readBinaryAsset(file,data.maxBytes)};
            }
            catch(error){if(error.code==='ENOENT')return {bytes:null};throw error;}
        }
        if(!upload)throw Error('Expected binary texture cache');
        // Create each directory exclusively when absent and recheck no links.
        for(const relativePath of [textureCacheFolder,folder]){
            try{await mkdir(join(p.assets,relativePath));}catch(error){if(error.code!=='EEXIST')throw error;}
            await inside(p.assets,relativePath);
        }
        const dir=await inside(p.assets,folder),file=join(dir,shortName);
        try{await inside(p.assets,folder+'/'+shortName,false);}catch(error){if(error.code!=='ENOENT')throw error;}
        // Stream the disk-backed File to a private candidate. Validate the
        // canonical header and length before replacing any live derivative.
        const length=Number(upload.headers['content-length']);
        if(!Number.isSafeInteger(length)||length<80||length>ASSET_LIMIT)throw Error('Invalid BC7 upload length');
        const temporary=file+'.'+randomUUID()+'.tmp';
        try{
            const handle=await open(temporary,'wx');let offset=0;
            try{
                for await(const chunk of upload){
                    signal?.throwIfAborted();if(offset+chunk.length>length)throw Error('Invalid BC7 upload length');
                    let n=0;while(n<chunk.length){const {bytesWritten}=await handle.write(chunk,n,chunk.length-n,offset+n);if(!bytesWritten)throw Error('Incomplete BC7 write');n+=bytesWritten;}offset+=n;
                }
                if(offset!==length||!upload.complete)throw Error('Incomplete BC7 upload');
            }finally{await handle.close();}
            const prefix=(await readTextureRange(temporary,{offset:0,length:80,maxBytes:length})).bytes,count=prefix.readUInt32LE(40),headerLength=Math.ceil((80+count*24+44)/16)*16;
            if(count<1||count>32||headerLength>length)throw Error('Invalid compressed derivative header');
            const header=(await readTextureRange(temporary,{offset:0,length:headerLength,maxBytes:length})).bytes,parsed=parseKTX2(header,length),canonical=bc7KTX2Header(parsed);
            if(parsed.supercompression!==0||parsed.vk!==(data.key.includes('-srgb-')?146:145)||count!==(data.key.split('-')[4]==='1'?1+Math.floor(Math.log2(Math.max(parsed.width,parsed.height))):1)||canonical.size!==length||!header.equals(canonical.header))throw Error('Invalid compressed derivative');
            // Preserve the inode/version on byte-identical recompression.
            let identical=false;
            try{
                const stat=await lstat(file);
                if(stat.size===length){
                    let offset=0;
                    identical=true;
                    for await(const part of createReadStream(file,{highWaterMark:textureCacheRangeLimit})){
                        const candidate=await readTextureRange(temporary,{offset,length:part.length,maxBytes:length});
                        if(!part.equals(candidate.bytes)){identical=false;break;}
                        offset+=part.length;
                    }
                    identical=identical&&offset===length;
                }
            }catch(error){if(error.code!=='ENOENT')throw error;}
            signal?.throwIfAborted();if(!identical)await retryBusy(()=>rename(temporary,file));
        }finally{await unlink(temporary).catch(error=>{if(error.code!=='ENOENT')throw error;});}
        // A candidate may have been prepared before source replacement commits.
        // Keep the old derivative usable until that commit succeeds.
        if(textureMime(path)){
            const digest=createHash('sha256');
            for await(const chunk of createReadStream(await inside(p.assets,path,false)))digest.update(chunk);
            if(digest.digest('hex')!==data.key.slice(-64))return {stored:true,bytes:length};
        }
        // Only retire older derived versions of this exact slot and recipe.
        const family=data.slot+'-'+data.key.slice(0,-64);
        for(const entry of await readdir(dir,{withFileTypes:true}))if(entry.isFile()&&entry.name!==shortName&&entry.name.startsWith(family)&&entry.name.length===shortName.length&&/^[a-f0-9]{64}\.ktx2$/.test(entry.name.slice(family.length)))await unlink(await inside(p.assets,folder+'/'+entry.name,false));
        return {stored:true,bytes:length};
    }
    async previewCache(p,registry,op,data,upload){
        const key=await this.previewKey(p,registry,data.id),size=PREVIEW_SIZE**2*4;
        if(op==='previewRead'){
            if(!this.previewDir||!this.previewKeys?.has(key))return {key,base64:null};
            let bytes;try{bytes=await readBinaryAsset(join(this.previewDir,key),size);}catch(error){if(error.code!=='ENOENT')throw error;this.previewKeys.delete(key);return {key,base64:null};}
            if(bytes.length!==size)throw Error('Invalid cached preview size');
            this.previewKeys.delete(key);this.previewKeys.add(key);return data.binary?{key,bytes}:{key,base64:bytes.toString('base64')};
        }
        if(data.key!==key)return {stored:false}; // dependency changed during capture
        const bytes=upload?await uploadedBytes(upload,size):importedBytes(data.base64);if(bytes.length!==size)throw Error('Invalid preview size');
        if(!this.previewDir){
            const dir=await mkdtemp(join(tmpdir(),'xactora-preview-'));this.previewDir=dir;this.previewKeys=new Set();
            process.once('exit',()=>{try{rmSync(dir,{recursive:true,force:true});}catch{/* OS can reclaim abandoned temporary files. */}});
        }
        if(!this.previewKeys.has(key)){
            if(this.previewKeys.size>=64){
                const oldest=this.previewKeys.values().next().value;
                await unlink(join(this.previewDir,oldest)).catch(error=>{if(error.code!=='ENOENT')throw error;});
                this.previewKeys.delete(oldest);
            }
            await writeFile(join(this.previewDir,key),bytes,{flag:'wx'});this.previewKeys.add(key);
        }
        return {stored:true};
    }
    // A Play session exposes original project files, not an exported copy.
    // Tokens are short-lived and grant read access only to validated dependencies.
    async createPlaySession(p,data){
        const scene=sceneName(data.scene);
        const source=checkScene(await readJSON(await inside(p.scenes,scene,false),SCENE_LIMIT));
        if(source.version!==2)throw Error('Play requires a v2 scene; save it first');
        const assets=new Map(),models=new Set(),scripts=new Set();
        const collect=async document=>{
            for(const component of scriptDocuments(document))for(const binding of scriptBindings(component))scripts.add(binding.asset);
            const derived=await this.sceneDocument(p,p.registry,document,null,true);
            for(const entry of derived.assets){assets.set(entry.id,entry.path);if(/\.glb$/i.test(entry.path))models.add(entry.id);}
            return derived;
        };
        const document=await collect(source);
        delete document.metadata;
        const prefabs=runtimePrefabSelection(p.manifest.runtimePrefabs);
        for(const id of prefabs){
            const path=registeredPath(p.registry,id);
            if(!isPrefabAsset(path))throw Error('Invalid runtime prefab');
            const prefab=runtimePrefabDocument(await readJSON(await inside(p.assets,path,false),JSON_LIMIT));
            await collect(prefab);assets.set(id,path);
        }
        const hud=gameHUD(p.manifest.hud),layout=touchLayout(p.manifest.touchLayout);
        for(const widget of hud)if(widget.type==='image'){
            const path=registeredPath(p.registry,widget.asset);
            if(!textureMime(path)||textureMime(path)==='image/ktx2')throw Error('Invalid HUD image');
            assets.set(widget.asset,path);
        }
        const modelLinks=Object.fromEntries([...models].map(id=>[id,[]]));
        if(models.size)for(const mesh of await this.modelLinks(p,p.registry,models))modelLinks[mesh.source].push(mesh.id);
        for(const id of scripts)if(!/\.js$/i.test(registeredPath(p.registry,id)))throw Error('Invalid game script');
        // Relative imports in authored scripts may reference other registered modules.
        if(scripts.size)for(const [id,path] of p.registry)if(/\.js$/i.test(path))assets.set(id,path);
        const manifest={version:2,name:p.manifest.name,startScene:scene,scenes:[scene],assets:Object.fromEntries(assets),modelLinks,
            settings:gameSettings({...p.manifest.gameSettings,deferPrefabs:p.manifest.deferRuntimePrefabs??false}),hud,touchLayout:layout,
            ...(prefabs.length?{prefabs}:{}),...(scripts.size?{scripts:[...scripts]}:{})};
        validateGameManifest(manifest);
        for(const path of assets.values()){
            const file=await inside(p.assets,path,false);
            if((await lstat(file)).size>ASSET_LIMIT)throw Error('Play asset exceeds byte limit: '+path);
        }
        const id=randomUUID();
        this.playSessions??=new Map();
        // A bounded catalogue prevents forgotten tabs from retaining sessions.
        for(const [key,session] of this.playSessions)if(Date.now()-session.created>3600000)this.playSessions.delete(key);
        if(this.playSessions.size>=8)throw Error('Too many Play sessions; close a game tab');
        this.playSessions.set(id,{created:Date.now(),root:p.root,scene,document,manifest,paths:new Set(assets.values()),scripts:[...scripts].map(key=>[key,assets.get(key)])});
        return {id,scene};
    }
    async servePlay(req,res,url){
        if(!['GET','HEAD','POST'].includes(req.method))throw Error('Read only');
        const parts=url.pathname.split('/').slice(2),id=parts.shift(),session=this.playSessions?.get(id);
        if(!session||Date.now()-session.created>3600000)throw Error('Play session expired');
        if(!this.opened.has(session.root))throw Error('Project closed');
        const p=await this.project(session.root);
        if(p.root!==session.root)throw Error('Project changed');
        const path=parts.map(part=>decodeURIComponent(part)).join('/');
        const json=value=>{
            const bytes=Buffer.from(JSON.stringify(value));
            res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Content-Length':bytes.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
            res.end(req.method==='HEAD'?undefined:bytes);
        };
        if(path.startsWith('lod/')){
            const [_,op,id,index,profile]=path.split('/');
            if(!['read','write'].includes(op)||!session.manifest.assets[id]||!/\.glb$/i.test(session.manifest.assets[id])||
                !/^[0-9]{1,5}$/.test(index)||!['performance','balanced','quality'].includes(profile))throw Error('Invalid Play LOD request');
            if(op==='write'&&req.method!=='POST'||op==='read'&&req.method==='POST')throw Error('Invalid Play LOD method');
            if(op==='write'&&(req.headers.origin!==`http://${req.headers.host}`||req.headers['content-type']!=='application/octet-stream'))throw Error('Invalid Play LOD origin');
            const result=await this.lodCache(p,p.registry,op==='read'?'lodCacheRead':'lodCacheWrite',
                {id,meshIndex:Number(index),profile},op==='write'?req:null);
            if(op==='write'){json(result);return;}
            if(!result.bytes){res.writeHead(404,{'Cache-Control':'no-store'});res.end();return;}
            res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':result.bytes.length,'Cache-Control':'no-store'});
            res.end(req.method==='HEAD'?undefined:result.bytes);return;
        }
        if(req.method==='POST')throw Error('Read only');
        if(path==='game.json'){json(session.manifest);return;}
        if(path==='scenes/'+session.scene){json(session.document);return;}
        if(path==='game-scripts.js'){
            const entries=session.scripts.map(([key,file])=>[key,'./assets/'+file.split('/').map(encodeURIComponent).join('/')]);
            const source=`import {registerModuleScripts} from '/build/xactora-engine.min.js';\nconst entries=${JSON.stringify(entries)};\nexport function registerSimulationScripts(registry){return registerModuleScripts(registry,entries.map(([id,path])=>[id,new URL(path,import.meta.url)]));}\n`;
            const bytes=Buffer.from(source);
            res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Content-Length':bytes.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
            res.end(req.method==='HEAD'?undefined:bytes);return;
        }
        if(path.startsWith('assets/')){
            const asset=path.slice(7);
            if(!session.paths.has(asset))throw Error('Unknown Play asset');
            const file=await inside(p.assets,asset,false);
            if(extname(asset).toLowerCase()==='.js'){
                // The browser Worker has no import map. Resolve the authored
                // public engine alias at the HTTP boundary without rewriting disk files.
                const source=await readFile(file,'utf8');
                const rewritten=source.replace(/(\b(?:import|export)\s+(?:[^;\n]*?\s+from\s*)?)(["\'])xactora\2/g,
                    (_match,prefix)=>prefix+"'/build/xactora-engine.min.js'");
                const bytes=Buffer.from(rewritten);
                res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Content-Length':bytes.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
                res.end(req.method==='HEAD'?undefined:bytes);
                return;
            }
            await serveFile(req,res,file,{'Content-Type':({'.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.glb':'model/gltf-binary','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.ktx2':'image/ktx2','.hdr':'application/octet-stream','.mp4':'video/mp4','.webm':'video/webm','.wav':'audio/wav','.mp3':'audio/mpeg','.ogg':'audio/ogg'}[extname(asset).toLowerCase()]??'application/octet-stream'),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
            return;
        }
        throw Error('Unknown Play resource');
    }
    async collectBuildAssets(p,data,target){
        const settings=gameSettings({...p.manifest.gameSettings,deferPrefabs:p.manifest.deferRuntimePrefabs??false,...data.settings}),startScene=sceneName(data.startScene);
        if(!Array.isArray(data.scenes)||!data.scenes.length||data.scenes.length>1000||!data.scenes.includes(startScene)||new Set(data.scenes).size!==data.scenes.length)throw Error('Invalid export scene selection');
        const assets=new Map(),models=new Set(),scripts=new Set(),prefabs=runtimePrefabSelection(Object.hasOwn(data,'prefabs')?data.prefabs:p.manifest.runtimePrefabs),prefabFiles=new Map();
        if(data.trustedScripts!==undefined&&typeof data.trustedScripts!=='boolean')throw Error('Invalid script authorization');
        const collectDocument=async(source,name)=>{
            for(const component of scriptDocuments(source))for(const binding of scriptBindings(component)){
                if(data.trustedScripts!==true)throw Error('Export of authored scripts requires explicit trusted registration: '+name);
                scripts.add(binding.asset);
            }
            const document=await this.sceneDocument(p,p.registry,source,null,true);
            for(const entry of document.assets){assets.set(entry.id,entry.path);if(/\.glb$/i.test(entry.path))models.add(entry.id);}
            return document;
        };
        await mkdir(target); // exclusive staging directory
        try{
            await mkdir(join(target,'scenes'));
            let prefabBytes=0,prefabNodes=0;
            for(const id of prefabs){
                const path=registeredPath(p.registry,id);
                if(!isPrefabAsset(path))throw Error('Expected runtime prefab asset');
                const bytes=await readBinaryAsset(await inside(p.assets,path,false),Math.min(JSON_LIMIT,runtimePrefabBudget-prefabBytes));
                prefabBytes+=bytes.length;
                const source=runtimePrefabDocument(JSON.parse(bytes.toString('utf8')));
                if((prefabNodes+=source.nodes.length)>sceneLimits.maxActants)throw Error('Runtime prefab catalog node budget exceeded');
                await collectDocument(source,path);
                assets.set(id,path);prefabFiles.set(path,bytes);
            }
            for(const scene of data.scenes){
                const source=checkScene(await readJSON(await inside(p.scenes,sceneName(scene),false),SCENE_LIMIT));
                if(source.version!==2)throw Error('Worker games require v2 scene identities; save the scene in the editor before export');
                const document=await collectDocument(source,scene);
                delete document.metadata;
                await writeFile(join(target,'scenes',scene),sceneJSON(document),{flag:'wx'});
            }
            const hud=gameHUD(p.manifest.hud),layout=touchLayout(p.manifest.touchLayout);
            for(const widget of hud)if(widget.type==='image'){
                const path=registeredPath(p.registry,widget.asset),mime=textureMime(path);if(!mime||mime==='image/ktx2')throw Error('HUD requires a raster image');assets.set(widget.asset,path);
            }
            const modelLinks=Object.fromEntries([...models].map(id=>[id,[]]));
            if(models.size)for(const mesh of await this.modelLinks(p,p.registry,models))modelLinks[mesh.source].push(mesh.id);
            const copy=async(source,path)=>{
                const file=join(target,path);
                await mkdir(dirname(file),{recursive:true});
                await copyFile(source,file,constants.COPYFILE_EXCL|constants.COPYFILE_FICLONE);
            };
            // Relative ES module imports may depend on any registered JS module.
            // Include those files once, preserving their paths; only bound entrypoints are imported.
            if(scripts.size)for(const [id,path] of p.registry)if(/\.js$/i.test(path))assets.set(id,path);
            for(const path of assets.values()){ 
                const source=await inside(p.assets,path,false);if((await lstat(source)).size>ASSET_LIMIT)throw Error('Export asset exceeds byte limit: '+path);
                if(prefabFiles.has(path)){const file=join(target,'assets',path);await mkdir(dirname(file),{recursive:true});await writeFile(file,prefabFiles.get(path),{flag:'wx'});}
                else await copy(source,'assets/'+path);
            }
            const engineRoot=fileURLToPath(new URL('../',import.meta.url));
            // Copy source modules only, including worker entrypoints; no editor/tests/audits.
            async function modules(dir,relativePath){
                for(const entry of await readdir(dir,{withFileTypes:true})){
                    const path=join(dir,entry.name),target=relativePath+'/'+entry.name;
                    if(entry.isDirectory())await modules(path,target);
                    else if(entry.isFile()&&/\.(js|css)$/.test(entry.name))await copy(path,target);
                }
            }
            await modules(join(engineRoot,'src'),'src');
            const textureDerivatives=[];
            for(const id of assets.keys()){
                const folder=textureCacheFolder+'/'+id;let dir;
                try{dir=await inside(p.assets,folder);}catch(error){if(error.code==='ENOENT')continue;throw error;}
                for(const entry of await readdir(dir,{withFileTypes:true}))if(entry.isFile()&&/^image[0-9]*-bc7m6-v1-(?:srgb|linear)-[01]-[01]-[a-f0-9]{64}\.ktx2$/.test(entry.name)){
                    const path='assets/'+folder+'/'+entry.name;
                    await copy(await inside(p.assets,folder+'/'+entry.name,false),path);
                    textureDerivatives.push(path);
                }
            }
            textureDerivatives.sort();
            const lodDerivatives=[],lodMissing=[];
            const lodProfiles=new Set();
            for(const scene of data.scenes){
                const document=checkScene(await readJSON(await inside(p.scenes,scene,false),SCENE_LIMIT));
                const policy=sceneSettings(document.settings).rendering.geometryLOD;
                if(policy.mode!=='off')lodProfiles.add(resolveGeometryLODProfile(policy,{profile:settings.quality}));
            }
            for(const id of models){
                const source=await inside(p.assets,registeredPath(p.registry,id),false);
                const digest=createHash('sha256');
                for await(const part of createReadStream(source))digest.update(part);
                const sourceHash=digest.digest('hex');
                for(const profile of lodProfiles){
                    const identity=lodArtifactIdentity(sourceHash,profile);
                    const folder='.xactora-lod/'+id;
                    let entries=[];
                    try{entries=await readdir(await inside(p.assets,folder),{withFileTypes:true});}
                    catch(error){if(error.code!=='ENOENT')throw error;}
                    let found=0;
                    for(const entry of entries){
                        if(!entry.isDirectory()||!new RegExp(`^[0-9]+-${sourceHash}-${profile}$`).test(entry.name))continue;
                        const meshIndex=Number(entry.name.split('-')[0]);
                        const paths=lodLevelPaths(registeredPath(p.registry,id),meshIndex,identity);
                        const parts=[];
                        for(const relative of paths){
                            try{parts.push(await readBinaryAsset(await inside(p.assets,folder+'/'+relative,false),64*1024*1024));}
                            catch(error){if(error.code==='ENOENT')break;throw error;}
                        }
                        if(!parts.length)continue;
                        try{deserializeLODLevels(parts,identity);}
                        catch(error){lodMissing.push({asset:id,profile,meshIndex,reason:error.message});continue;}
                        for(let i=0;i<parts.length;i++){
                            const path=folder+'/'+paths[i];
                            await copy(await inside(p.assets,path,false),'assets/'+path);
                            lodDerivatives.push('assets/'+path);
                        }
                        found++;
                    }
                    if(!found)lodMissing.push({asset:id,profile,reason:'Not baked'});
                }
            }
            lodDerivatives.sort();
            if(scripts.size){
                await validateExportScripts(target,[...scripts].map(id=>'assets/'+assets.get(id)),[...assets.values()].filter(path=>/\.js$/i.test(path)).map(path=>'assets/'+path));
                const entries=[...scripts].map(id=>[id,'./assets/'+assets.get(id).split('/').map(encodeURIComponent).join('/')]);
                const registration=`import {registerModuleScripts} from './src/core/scripts.js';\nconst entries=${JSON.stringify(entries)};\nexport function registerSimulationScripts(registry){return registerModuleScripts(registry,entries.map(([id,path])=>[id,new URL(path,import.meta.url)]));}\n`;
                await writeFile(join(target,'game-scripts.js'),registration,{flag:'wx'});
            }
            const manifest={version:2,name:p.manifest.name,startScene,scenes:data.scenes,assets:Object.fromEntries(assets),modelLinks,settings,hud,touchLayout:layout,...(textureDerivatives.length?{textureDerivatives}:{}),...(lodDerivatives.length?{lodDerivatives}:{}),...(lodMissing.length?{lodMissing}:{}),...(prefabs.length?{prefabs}:{}),...(scripts.size?{scripts:[...scripts]}:{})};
            validateGameManifest(manifest);
            return manifest;
        }catch(error){try{await rm(target,{recursive:true,force:true});}catch(cleanup){throw new AggregateError([error,cleanup],'Export failed; cleanup incomplete');}throw error;}
    }
    async buildProject(p,data={}){
        if(data.trustedScripts!==true)throw Error('Build requires explicit authorization of project scripts');
        const scenes=(await readdir(p.scenes,{withFileTypes:true})).filter(entry=>entry.isFile()&&/\.json$/i.test(entry.name)).map(entry=>entry.name).sort();
        if(!scenes.length)throw Error('Project has no scenes');
        const startScene=sceneName(p.manifest.startScene);
        if(!scenes.includes(startScene))throw Error('Start scene is missing');
        const stage=join(p.root,'.build-stage-'+randomUUID());
        const output=join(p.root,'build');
        const backup=join(p.root,'.build-backup-'+randomUUID());
        let backedUp=false,published=false;
        try{
            // Collect and validate project resources once; no legacy preview package.
            const manifest=await this.collectBuildAssets(p,{startScene,scenes,trustedScripts:true},stage);
            const packageAssets=join(stage,'assets');
            await mkdir(packageAssets,{recursive:true});
            await rename(join(stage,'scenes'),join(packageAssets,'scenes'));
            // Preflight-only source modules and registration never ship.
            for(const name of ['src','game-scripts.js']){
                await rm(join(stage,name),{recursive:true,force:true});
            }
            // Publication consumes the same verified engine artifact as Editor and Play.
            // Never compile a second runtime or rewrite the generated bundle.
            const engineRoot=fileURLToPath(new URL('../',import.meta.url));
            const engineFile=join(engineRoot,'build','xactora-engine.min.js');
            const engineStat=await stat(engineFile).catch(()=>null);
            if(!engineStat?.isFile())throw Error('Motor compilado no disponible. Ejecutá START.bat para compilar el motor antes de exportar.');
            const compiledText=await readFile(engineFile,'utf8');
            if(!compiledText.startsWith(`// Xactora Engine — generated; do not edit.\n// Xactora source SHA256: ${buildFingerprint(engineRoot)}\n`))throw Error('Motor compilado desactualizado. Ejecutá START.bat para compilar el motor antes de exportar.');
            await copyFile(engineFile,join(stage,'xactora-engine.min.js'));
            // Browser module import maps do not apply inside module Workers.
            // Normalize only the packaged copies of authored engine imports.
            // The original project sources are never modified.
            for(const path of Object.values(manifest.assets))if(/\.js$/i.test(path)){
                const file=join(packageAssets,path);
                const source=await readFile(file,'utf8');
                const target=relative(dirname(file),join(stage,'xactora-engine.min.js')).split(sep).join('/');
                const specifier=target.startsWith('.')?target:'./'+target;
                const updated=source.replace(/(["'])xactora\1/g,(_,quote)=>quote+specifier+quote)
                    .replace(/(["'])(?:\.\.\/|\.\/)+src\/(?:core\/scripts|engine)\.js\1/g,(_,quote)=>quote+specifier+quote);
                if(updated!==source)await writeFile(file,updated);
            }
            // A standalone game owns only a canvas and its initial scene.
            // Runtime scripts are registered directly with the authoritative Worker.
            const embedded=JSON.stringify(manifest).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
            const html=`<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${nameOf(p.manifest.name).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;')}</title>
<style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#000}canvas{display:block;width:100vw;height:100vh;touch-action:none}#error{position:fixed;inset:0;color:white;background:#151515;padding:2rem;font:16px sans-serif;white-space:pre-wrap}#error[hidden]{display:none}</style>
</head><body><canvas id="game" tabindex="0" aria-label="Game"></canvas><pre id="error" role="alert" hidden></pre>
<script>window.__XACTORA_CONFIG__=${embedded};</script>
<script type="module">
import {openProjectGame} from './xactora-engine.min.js';
const canvas=document.getElementById('game'),error=document.getElementById('error');
const report=cause=>{error.textContent=String(cause?.stack??cause);error.hidden=false;console.error(cause);};
try{
    const game=await openProjectGame(canvas,null,{publication:{manifest:window.__XACTORA_CONFIG__,baseURL:new URL('./assets/',import.meta.url)},allowProjectScripts:true,onError:report});
    await game.play();
}catch(cause){report(cause);}
</script></body></html>
`;
            await writeFile(join(stage,'index.html'),html,{flag:'wx'});
            // A local HTTP origin is required for browser ES modules and WebGPU.
            // Keep the launcher self-contained: no installed packages or extra server files.
            const launcher=`@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js no encontrado. Instala Node.js 20 o superior.
  pause
  exit /b 1
)
node -e "const http=require('node:http');const fs=require('node:fs');const path=require('node:path');const cp=require('node:child_process');const root=process.cwd();const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.css':'text/css; charset=utf-8','.wasm':'application/wasm','.wgsl':'text/plain; charset=utf-8','.glb':'model/gltf-binary','.gltf':'model/gltf+json','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.ktx2':'image/ktx2','.mp4':'video/mp4','.webm':'video/webm','.svg':'image/svg+xml'};const server=http.createServer((req,res)=>{if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);res.end();return;}let file;try{const url=new URL(req.url,'http://localhost');file=path.resolve(root,'.'+decodeURIComponent(url.pathname));const rel=path.relative(root,file);if(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel))throw Error('Invalid path');if(fs.statSync(file).isDirectory())file=path.join(file,'index.html');}catch{res.writeHead(404);res.end();return;}res.setHeader('Content-Type',mime[path.extname(file).toLowerCase()]||'application/octet-stream');const stream=fs.createReadStream(file);stream.on('error',()=>{if(!res.headersSent)res.writeHead(404);res.end();});if(req.method==='HEAD'){stream.destroy();res.end();}else stream.pipe(res);});server.listen(0,'127.0.0.1',()=>{const url='http://localhost:'+server.address().port+'/';console.log('Xactora Game: '+url);cp.execFile('rundll32.exe',['url.dll,FileProtocolHandler',url]);});server.on('error',e=>{console.error(e);process.exitCode=1;});"
if errorlevel 1 (
  echo ERROR: No se pudo iniciar el servidor local.
  pause
  exit /b 1
)
`;
            await writeFile(join(stage,'run.bat'),launcher,{flag:'wx'});
            // Never follow links in a previous build or delete it before the new one validates.
            try{await inside(p.root,'build');await rename(output,backup);backedUp=true;}catch(error){if(error.code!=='ENOENT')throw error;}
            await rename(stage,output);published=true;
            if(backedUp)await rm(backup,{recursive:true,force:true});
            const files=[];
            async function inventory(folder,prefix=''){
                for(const entry of await readdir(folder,{withFileTypes:true})){
                    const name=prefix+entry.name,path=join(folder,entry.name);
                    if(entry.isDirectory())await inventory(path,name+'/');
                    else if(entry.isFile())files.push({path:name,bytes:(await lstat(path)).size});
                }
            }
            await inventory(output);files.sort((a,b)=>a.path.localeCompare(b.path));
            return {path:output,files,totalBytes:files.reduce((sum,file)=>sum+file.bytes,0),scenes:scenes.length,lodMissing:manifest.lodMissing??[],lodCached:manifest.lodDerivatives?.length??0};
        }catch(error){
            if(!published){await rm(stage,{recursive:true,force:true}).catch(()=>{});if(backedUp)await rename(backup,output).catch(()=>{});}
            throw error;
        }
    }

    async createProject(data){
        if(typeof data.base!=='string'||!isAbsolute(data.base))throw Error('Choose an absolute base folder');
        const name=nameOf(data.name),manifestFile=nameOf(name+'.xac'),document={...checkScene(data.document),assets:[]};
        if(referencedAssets(document).size)throw Error('New project cannot reference unregistered assets');
        const content=sceneJSON(document);
        this.requireOutsideEngine(resolve(data.base));await mkdir(data.base,{recursive:true});const base=await realpath(data.base),root=join(base,name);this.requireOutsideEngine(root);
        // Exclusive creation remains the authority, including races and non-project folders.
        try{await mkdir(root);}catch(error){if(error.code!=='EEXIST')throw error;throw Object.assign(Error('Project folder already exists'),{code:'PROJECT_EXISTS',projectPath:root});}
        try{
            await mkdir(join(root,'assets'));
            await mkdir(join(root,'scenes'));
            await writeFile(join(root,manifestFile),json({version:1,name,coordinates:'LH-Y-up-Z-forward',startScene:'Main.json'}),{flag:'wx'});
            await writeFile(join(root,'scenes','Main.json'),content,{flag:'wx'});
        }
        catch(error){
            for(const file of ['scenes/Main.json',manifestFile])await unlink(join(root,file)).catch(()=>{});
            for(const dir of ['assets','scenes',''])await rmdir(join(root,dir)).catch(()=>{});
            throw error;
        }
        return this.activate(await this.project(root),'Main.json');
    }

    async updateProjectSettings(p,data){
        const patch=data.settings;
        if(!patch||Object.getPrototypeOf(patch)!==Object.prototype||Object.keys(patch).some(k=>!['description','startScene','hud','touchLayout','runtimePrefabs','deferRuntimePrefabs','gameSettings'].includes(k)))throw Error('Invalid project settings');
        if(Object.hasOwn(patch,'deferRuntimePrefabs')&&typeof patch.deferRuntimePrefabs!=='boolean')throw Error('Invalid runtime prefab loading mode');
        if(Object.hasOwn(patch,'description')&&(typeof patch.description!=='string'||patch.description.length>4096))throw Error('Invalid project description');
        if(Object.hasOwn(patch,'startScene'))checkScene(await readJSON(await inside(p.scenes,sceneName(patch.startScene),false),SCENE_LIMIT));
        const manifest={...p.manifest,...patch};
        if(Object.hasOwn(patch,'gameSettings')){
            if(!patch.gameSettings||Object.getPrototypeOf(patch.gameSettings)!==Object.prototype)throw Error('Invalid game settings patch');
            if(Object.keys(patch.gameSettings).some(k=>!runtimeSettingKey(k)))throw Error('Unknown game setting');
            manifest.gameSettings=gameSettings({...p.manifest.gameSettings,...patch.gameSettings});
        }
        if(Object.hasOwn(patch,'hud')){
            manifest.hud=gameHUD(patch.hud);
            for(const widget of manifest.hud)if(widget.type==='image'){
                const path=registeredPath(p.registry,widget.asset),mime=textureMime(path);if(!mime||mime==='image/ktx2')throw Error('HUD requires a raster image');await inside(p.assets,path,false);
            }
        }
        if(Object.hasOwn(patch,'touchLayout'))manifest.touchLayout=touchLayout(patch.touchLayout);
        if(Object.hasOwn(patch,'runtimePrefabs')){
            let bytes=0,nodes=0;
            for(const id of runtimePrefabSelection(patch.runtimePrefabs)){
                const path=registeredPath(p.registry,id);if(!isPrefabAsset(path))throw Error('Expected runtime prefab asset');
                const source=await readBinaryAsset(await inside(p.assets,path,false),Math.min(JSON_LIMIT,runtimePrefabBudget-bytes));
                bytes+=source.length;
                if((nodes+=runtimePrefabDocument(JSON.parse(source.toString('utf8'))).nodes.length)>sceneLimits.maxActants)throw Error('Runtime prefab catalog node budget exceeded');
            }
        }
        if(JSON.stringify(manifest)!==JSON.stringify(p.manifest))await atomicJSON(p.manifestPath,manifest);
        return this.projectInfo({...p,manifest});
    }

    async saveSceneDocument(p,data){
        const name=sceneName(data.name),file=await inside(p.scenes,name,false);
        const viewport=Object.hasOwn(data,'editorViewport')?validateEditorViewport(data.editorViewport):null;
        // View-only saves preserve authored entities and derived recipes on disk.
        // The same service queue and atomic writer order them with ordinary saves.
        let document;
        if(data.document===undefined&&viewport){
            document=normalizeSceneComponentDefaults(checkScene(await readJSON(file,SCENE_LIMIT)));(document.metadata??={}).editorViewport=viewport;
        }else{
            const source=viewport?{...migrateSceneMetadata(data.document),metadata:{...migrateSceneMetadata(data.document).metadata,editorViewport:viewport}}:data.document;
            document=await this.sceneDocument(p,p.registry,source);
        }
        await atomicFile(file,sceneJSON(document));
        // Autosave must not read and parse all unrelated scenes on every edit.
        if(data.summaryOnly){const s=await lstat(file);return {name,bytes:s.size,modified:s.mtime.toISOString(),count:sceneCount(document)};}
        return this.listing(p);
    }

    async listProjectFiles(p,data,register){
        const {registry}=p;
        const folder=data.folder??'';
        if(typeof folder!=='string'||folder.split('/').some(part=>part.startsWith('.')))throw Error('Invalid project folder');
        const dir=await inside(p.root,folder),entries=await readdir(dir,{withFileTypes:true});
        if(entries.length>10000)throw Error('Project folder exceeds 10000 entries');
        const before=registry.size,items=[];
        for(const entry of entries){
            if(!nameValid(entry.name)||entry.name.startsWith('.')||!entry.isDirectory()&&!entry.isFile())continue;
            const path=assetPath(folder,entry.name),isFolder=entry.isDirectory();
            // Preserve the persistent script identity used by the Inspector.
            let id=null;
            if(!isFolder&&path.startsWith('assets/')&&/\.js$/i.test(path)){
                const relative=path.slice(7);await inside(p.assets,relative,false);id=register(relative);
            }
            const mode=isFolder?null:projectTextMode(p,path);
            items.push({name:entry.name,path,folder:isFolder,id,editable:!!mode,...(mode==='copy'?{copyOnly:true}:{})});
        }
        if(registry.size!==before)await this.saveRegistry(p,registry);
        return items.sort((a,b)=>Number(b.folder)-Number(a.folder)||a.name.localeCompare(b.name));
    }

    async describeAsset(p,data){
        const {registry}=p;
        const path=registeredPath(registry,data.id),file=await inside(p.assets,path,false),stat=await lstat(file);
        const result={path,bytes:stat.size,modified:stat.mtime.toISOString()};
        if(/\.glb$/i.test(path)){
            const {json,metadataBytes}=await modelMetadata(file);
            let vertices=0,triangles=0,primitives=0;
            for(const mesh of json.meshes??[])for(const primitive of mesh.primitives??[]){
                const count=json.accessors?.[primitive.attributes?.POSITION]?.count,indexCount=primitive.indices===undefined?count:json.accessors?.[primitive.indices]?.count;
                if(!Number.isSafeInteger(count)||count<0||!Number.isSafeInteger(indexCount)||indexCount<0)throw Error('Invalid mesh accessor count');
                vertices+=count;primitives++;if((primitive.mode??4)===4)triangles+=Math.floor(indexCount/3);else if([5,6].includes(primitive.mode))triangles+=Math.max(0,indexCount-2);
            }
            result.model={vertices,triangles,primitives,meshes:json.meshes?.length??0,materials:json.materials?.length??0,nodes:json.nodes?.length??0,skins:json.skins?.length??0,animations:(json.animations??[]).map((a,i)=>a.name??`Animation ${i+1}`),metadataBytes:metadataBytes,hierarchyTruncated:(json.nodes?.length??0)>1000,hierarchy:(json.nodes??[]).slice(0,1000).map((node,index)=>({index,name:node.name??`Node ${index}`,children:(node.children??[]).slice(0,1000)}))};
        }else if(/\.ktx2$/i.test(path)){
            const handle=await open(file,'r');try{const bytes=Buffer.alloc(80),{bytesRead}=await handle.read(bytes,0,80,0);
                if(bytesRead!==80||!bytes.subarray(0,12).equals(Buffer.from([171,75,84,88,32,50,48,187,13,10,26,10])))throw Error('Invalid KTX2 header');
                const vk=bytes.readUInt32LE(12),width=bytes.readUInt32LE(20),height=bytes.readUInt32LE(24),levels=bytes.readUInt32LE(40);
                if(!width||!height||!levels||levels>1+Math.floor(Math.log2(Math.max(width,height))))throw Error('Invalid KTX2 dimensions');
                result.texture={width,height,levels,format:textureFormat(vk)?.name??`VkFormat ${vk}`,supercompression:bytes.readUInt32LE(44)};
            }finally{await handle.close();}
        }else if(isAudioAsset(path))result.mediaURL=this.mediaURL(p.root,data.id);
        return result;
    }

    async moveAssets(p,data){
        const {registry,paths}=p;
        const multiple=Object.hasOwn(data,'ids'),ids=multiple?data.ids:[data.id];
        if(!Array.isArray(ids)||!ids.length||ids.length>10000||new Set(ids).size!==ids.length||multiple&&(typeof data.folder!=='string'||Object.hasOwn(data,'id')||Object.hasOwn(data,'name')))throw Error('Invalid asset move selection');
        const first=registeredPath(registry,ids[0]),folder=data.folder??first.split('/').slice(0,-1).join('/'),directory=await inside(p.assets,folder);
        const moves=[],destinations=new Set(),result=[];
        for(const id of ids){
            const path=registeredPath(registry,id),file=await inside(p.assets,path,false),name=nameOf(multiple?basename(path):data.name),nextPath=assetPath(folder,name);
            result.push({id,path:nextPath});if(nextPath===path)continue;
            if(paths.has(nextPath)||destinations.has(nextPath)||isEnvironmentCubeAsset(path)!==isEnvironmentCubeAsset(nextPath)||assetIcon(path)!==assetIcon(nextPath)||(extname(path).toLowerCase()!==extname(nextPath).toLowerCase()&&!(isMaterialAsset(path)&&isMaterialAsset(nextPath))))throw Error('Asset move conflicts or changes file type');
            destinations.add(nextPath);moves.push({id,file,target:join(directory,name),nextPath});
        }
        // Stage exclusive links before committing the registry once. Original files
        // remain intact if staging or registry publication fails.
        const staged=[];
        try{
            for(const move of moves){await link(move.file,move.target);staged.push(move);registry.set(move.id,move.nextPath);}
            if(staged.length)await this.saveRegistry(p,registry);
        }catch(error){
            const failures=[];for(const move of staged)try{await unlink(move.target);}catch(cleanup){failures.push(cleanup.message);}
            if(failures.length)throw Error(`Asset move failed: ${error.message}; staged link cleanup failed: ${failures.join('; ')}`);
            throw error;
        }
        const failures=[];
        for(const move of staged)try{await retryBusy(()=>unlink(move.file));}catch(error){failures.push(`${move.file}: ${error.message}`);}
        if(failures.length)throw Error(`Asset registry moved; original file cleanup failed: ${failures.join('; ')}`);
        return multiple?result:result[0];
    }

    async scriptFile(p,op,data,upload){
        const {registry}=p;
        const registered=data.id!==undefined;
        if(registered&&data.path!==undefined)throw Error('Specify one file identity');
        const relative=registered?registeredPath(registry,data.id):data.path;
        const path=registered?'assets/'+relative:relative;
        const mode=projectTextMode(p,path);
        if(!mode||op==='scriptSave'&&mode==='copy')throw Error('Invalid script save or read: protected or unsupported file');
        const file=await inside(p.root,path,false),before=await readBinaryAsset(file,JSON_LIMIT);
        if(op==='scriptRead'){if(!data.binary)throw Error('Expected binary text read');return {path,bytes:before};}
        if(typeof data.expectedHash!=='string'||! /^[a-f0-9]{64}$/.test(data.expectedHash))throw Error('Invalid script save');
        if(createHash('sha256').update(before).digest('hex')!==data.expectedHash)throw Error('Script changed on disk; reopen before saving');
        let bytes=upload?await uploadedBytes(upload,JSON_LIMIT):Buffer.from(typeof data.source==='string'?data.source:'','utf8');
        if(!upload&&typeof data.source!=='string'||bytes.length>JSON_LIMIT)throw Error('Script exceeds 2 MiB or invalid source');
        const source=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
        let normalized;
        if(mode==='scene'||mode==='prefab'){
            const document=JSON.parse(source);
            const checked=await this.sceneDocument(p,registry,mode==='prefab'?prefabDocument(document):document);
            if(mode==='scene'&&JSON.stringify(document.assets)!==JSON.stringify(checked.assets)){
                const content=sceneJSON(checked);
                normalized=(bytes[0]===0xef&&bytes[1]===0xbb&&bytes[2]===0xbf?'\uFEFF':'')+(source.includes('\r\n')?content.replace(/\n/g,'\r\n'):content);bytes=Buffer.from(normalized);
                if(bytes.length>JSON_LIMIT)throw Error('Scene exceeds text editor budget');
            }
        }
        const changed=!before.equals(bytes);if(changed)await atomicFile(file,bytes);
        return {id:data.id,path:relative,changed,hash:createHash('sha256').update(bytes).digest('hex'),...(normalized===undefined?{}:{source:normalized})};
    }

    async execute(op,data,upload,signal){
        if(op==='auditHostMemory'){
            if(Object.keys(data).length)throw Error('Invalid host memory audit parameters');
            const total=totalmem(),free=freemem();
            return {totalBytes:total,freeBytes:free,usedBytes:Math.max(0,total-free),timestamp:Date.now()};
        }
        if(op==='productAudit'){if(Object.keys(data).length)throw Error('Invalid product audit parameters');return auditProduct(signal);}
        if(op==='defaultBase')return {base:await this.defaultBase()};
        if(op==='projectCatalogue'){if(Object.keys(data).length)throw Error('Invalid project catalogue parameters');return this.catalogue(signal);}
        if(op==='create')return this.createProject(data);
        if(op==='open'){const p=await this.project(data.path);return this.activate(p,data.scene??p.manifest.startScene);}
        if(!this.opened.has(data.project))throw Error('Project not open; reopen it');
        const p=await this.project(data.project);
        if(p.root!==data.project)throw Error('Project path changed; reopen it');
        if(op==='projectInfo')return this.projectInfo(p);
        if(op==='scriptCheck')return checkScript(data.source);
        if(op==='playSession')return this.createPlaySession(p,data);
        if(op==='playSessionClose'){
            const session=this.playSessions?.get(data.id);
            if(session?.root===p.root)this.playSessions.delete(data.id);
            return {closed:true};
        }
        if(op==='projectBuild')return this.buildProject(p,data);
        if(op==='projectSettings')return this.updateProjectSettings(p,data);
        if(op==='projectConvert'){
            if(p.manifestFile!=='project.json')return this.projectInfo(p);
            const manifestFile=nameOf(p.manifest.name+'.xac'),manifestPath=join(p.root,manifestFile);
            // Explicit conversion; hard link prevents overwriting any existing file.
            // If unlink fails, remove only the link created by this operation.
            await link(p.manifestPath,manifestPath);
            try{await unlink(p.manifestPath);}catch(error){await unlink(manifestPath);throw error;}
            return this.projectInfo({...p,manifestFile,manifestPath});
        }
        if(op==='sceneBackups'){
            let dir;try{dir=await inside(p.root,'backups');}catch(error){if(error.code==='ENOENT')return [];throw error;}
            const files=[];for(const entry of await readdir(dir,{withFileTypes:true}))if(entry.isFile()&&nameValid(entry.name)&&entry.name.endsWith('.json')){
                const meta=await lstat(join(dir,entry.name));files.push({name:entry.name,bytes:meta.size,modified:meta.mtime.toISOString()});
            }
            return files.sort((a,b)=>b.modified.localeCompare(a.modified));
        }
        if(op==='sceneBackup'){
            const file=await inside(p.scenes,sceneName(data.name),false),bytes=await readBinaryAsset(file,SCENE_LIMIT);checkScene(JSON.parse(bytes.toString('utf8')));
            await mkdir(join(p.root,'backups'),{recursive:true});const dir=await inside(p.root,'backups');
            const name=new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID()+'.json',target=join(dir,name);
            await atomicFile(target,bytes,{exclusive:true});
            return {name,bytes:bytes.length};
        }
        if(op==='sceneRecover'){
            const dir=await inside(p.root,'backups'),source=await inside(dir,sceneName(data.backup),false),name=sceneName(data.name);
            const document=await this.sceneDocument(p,p.registry,checkScene(await readJSON(source,SCENE_LIMIT)));
            await atomicFile(join(p.scenes,name),sceneJSON(document),{exclusive:true});
            return this.listing(p);
        }
        if(op==='scenes')return this.listing(p);
        if(op==='sceneOpen')return this.activate(p,data.name);
        if(op==='sceneSave')return this.saveSceneDocument(p,data);
        if(op==='sceneCreate'){
            const name=sceneName(data.name),content=sceneJSON(await this.sceneDocument(p,p.registry,data.document));
            await atomicFile(join(p.scenes,name),content,{exclusive:true});
            return this.activate(p,name);
        }
        const {registry,paths}=p;
        const register=(path,sourceGuid)=>{
            let id=paths.get(path);
            if(!id){
                const candidate=typeof sourceGuid==='string'?'asset-'+sourceGuid.replace(/^asset-/i,'').toLowerCase():null;
                id=candidate&&/^asset-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(candidate)&&!registry.has(candidate)?candidate:'asset-'+randomUUID();
                registry.set(id,path);
                paths.set(path,id);
            }
            return id;
        };
        if(op==='projectFiles')return this.listProjectFiles(p,data,register);
        if(op==='texturePagePrepare'||op==='texturePageRead')return this.texturePages(p,registry,op,data,signal);
        if(op==='textureCacheRead'||op==='textureCacheWrite')return this.textureCache(p,registry,op,data,upload,signal);
        if(['lodCacheRead','lodCacheWrite','lodCacheStatus','lodCacheInvalidate'].includes(op))return this.lodCache(p,registry,op,data,upload,signal);
        if(op==='previewRead'||op==='previewWrite')return this.previewCache(p,registry,op,data,upload);
        if(op==='assetReferences')return this.assetReferences(p,registry,data.ids);
        if(op==='scriptLinks')return this.scriptLinks(p,registry,data.ids);
        if(op==='materialPreviewDependents')return this.materialPreviewDependents(p,registry,data.id,data.candidates);
        if(op==='assetPaths'){
            if(!Array.isArray(data.ids)||data.ids.length>64||!data.ids.every(assetIdValid))throw Error('Invalid asset path selection');
            return [...new Set(data.ids)].map(id=>({id,path:registeredPath(registry,id)}));
        }
        if(op==='modelAssets'||op==='materialAssets'||op==='audioAssets'||op==='scriptAssets'||op==='prefabAssets'||op==='hdrAssets'||op==='splatAssets'){
            const matches=op==='splatAssets'?isGaussianSplatAsset:op==='hdrAssets'?isEnvironmentAsset:op==='modelAssets'?path=>/\.glb$/i.test(path):op==='audioAssets'?isAudioAsset:op==='scriptAssets'?path=>/\.js$/i.test(path):op==='prefabAssets'?isPrefabAsset:isMaterialAsset;
            const before=registry.size,items=[],queue=[''];let visited=0;
            for(const folder of queue){
                const dir=await inside(p.assets,folder);
                for(const e of await readdir(dir,{withFileTypes:true})){
                    if(++visited>10000)throw Error('Asset catalogue exceeds 10000 entries');
                    if(!nameValid(e.name)||e.name===textureCacheFolder)continue;const path=assetPath(folder,e.name);
                    if(e.isDirectory()){queue.push(path);continue;}
                    if(e.isFile()&&matches(e.name)){await inside(p.assets,path,false);items.push({id:register(path),path});}
                }
            }
            if(registry.size!==before)await this.saveRegistry(p,registry);
            return items.sort((a,b)=>a.path.localeCompare(b.path));
        }
        if(op==='modelLinks'){if(!/\.glb$/i.test(registeredPath(registry,data.id)))throw Error('Expected model asset');return this.modelLinks(p,registry,data.id);}
        if(op==='assetInfo')return this.describeAsset(p,data);
        if(op==='meshInfo'){
            const path=registeredPath(registry,data.id);if(!/\.mesh\.json$/i.test(path))throw Error('Expected mesh descriptor');
            const doc=await readJSON(await inside(p.assets,path,false)),source=registeredPath(registry,doc.source);
            if(doc.version!==1||!Number.isInteger(doc.index)||doc.index<0||!/\.glb$/i.test(source))throw Error('Invalid mesh descriptor');
            const {json}=await modelMetadata(await inside(p.assets,source,false)),mesh=json.meshes?.[doc.index];
            if(!mesh?.primitives?.length)throw Error('Invalid mesh index');
            let vertices=0,triangles=0;const attributes=new Set();
            for(const primitive of mesh.primitives){const count=json.accessors?.[primitive.attributes?.POSITION]?.count,indexCount=primitive.indices===undefined?count:json.accessors?.[primitive.indices]?.count;
                if(!Number.isSafeInteger(count)||count<0||!Number.isSafeInteger(indexCount)||indexCount<0)throw Error('Invalid mesh accessor count');
                vertices+=count;if((primitive.mode??4)===4)triangles+=indexCount/3;else if([5,6].includes(primitive.mode))triangles+=Math.max(0,indexCount-2);
                for(const key of Object.keys(primitive.attributes??{}))attributes.add(key);
            }
            return {'Vértices':vertices,'Triángulos':triangles,'Primitivas':mesh.primitives.length,'Esqueleto':attributes.has('JOINTS_0')?'✓':'—','Atributos':[...attributes].sort().join(', '),'Modelo fuente':source,'Índice':doc.index};
        }
        if(op==='textureAssets'){
            const ids=data.ids;
            if(ids!==undefined&&(!Array.isArray(ids)||ids.length>Object.keys(materialTextureSlots).length||!ids.every(assetIdValid)))throw Error('Invalid texture ID selection');
            const entries=ids===undefined?[...registry]:[...new Set(ids)].map(id=>[id,registry.get(id)]);
            return entries.filter(([,path])=>path&&textureMime(path)).map(([id,path])=>({id,path})).sort((a,b)=>a.path.localeCompare(b.path));
        }
        if(op==='assetMove')return this.moveAssets(p,data);
        if(op==='scriptRead'||op==='scriptSave')return this.scriptFile(p,op,data,upload);
        if(op==='assetRead'||op==='materialSave'||op==='textureReplace'||op==='modelReimport'||op==='prefabSave'){
            const path=registeredPath(registry,data.id),file=await inside(p.assets,path,false);
            if(op==='assetRead'){
                if(data.seekableSplat===true&&isGaussianSplatAsset(path)){
                    const size=(await lstat(file)).size;
                    if(size>ASSET_LIMIT)throw Error('Gaussian asset exceeds file limit');
                    return {id:data.id,path,assetURL:this.mediaURL(p.root,data.id)};
                }
                if(data.seekableGLB===true&&/\.glb$/i.test(path)){
                    const size=(await lstat(file)).size;
                    if(!Number.isSafeInteger(data.maxBytes)||data.maxBytes<1||size>Math.min(data.maxBytes,ASSET_LIMIT))throw Error('GLB exceeds asset file limit');
                    return {id:data.id,path,assetURL:this.mediaURL(p.root,data.id)};
                }
                if(data.streamHDR===true&&isEnvironmentVideoAsset(path))return {id:data.id,path,videoURL:this.mediaURL(p.root,data.id)};
                if(data.binary&&data.streamHDR===true&&/\.hdr$/i.test(path)){
                    const handle=await open(file,'r');
                    try{
                        const {size}=await handle.stat();
                        if(!size||size>ASSET_LIMIT)throw Error('HDR source exceeds file limit');
                        return {id:data.id,path,size,stream:handle.createReadStream({end:size-1,signal})};
                    }catch(error){await handle.close();throw error;}
                }
                if(data.binary)return {id:data.id,path,bytes:await readBinaryAsset(file,data.maxBytes)};
                const stat=await lstat(file);
                if(stat.size>LEGACY_ASSET_LIMIT)throw Error('Asset exceeds 16 MiB');
                return {id:data.id,path,base64:(await readFile(file)).toString('base64')};}
            if(op==='prefabSave'){
                if(!isPrefabAsset(path))throw Error('Expected prefab asset');
                const document=prefabDocument(data.document),content=Buffer.from(JSON.stringify(document));
                if(content.length>JSON_LIMIT)throw Error('Prefab JSON exceeds 2 MiB');
                await this.sceneDocument(p,registry,document);
                const previous=await readBinaryAsset(file,JSON_LIMIT);
                if(previous.equals(content))return {id:data.id,path,changed:false};
                await atomicFile(file,content);return {id:data.id,path,changed:true};
            }
            if(op==='materialSave'){if(!isMaterialAsset(path))throw Error('Expected material asset');const existing=materialDocument(await readJSON(file));
                // Older editors may omit provenance; never change imported identity or source metadata on save.
                const value=mergeMaterialDocument(existing,data.document);
                for(const id of new Set(Object.values(value.maps??{}))){
                    const path=registeredPath(registry,id);
                    if(!textureMime(path))throw Error('Expected a supported texture asset');
                    await inside(p.assets,path,false);
                }// Validate both files before publishing; restore the material on scene write failure.
                let sceneFile,sceneContent;
                if(data.scene!==undefined){
                    sceneFile=await inside(p.scenes,sceneName(data.scene),false);
                    const previous=checkScene(await readJSON(sceneFile,SCENE_LIMIT));
                    const next=await this.sceneDocument(p,registry,previous,new Map([[data.id,value]]));
                    if(next.assets.some(asset=>asset.id===data.id)&&JSON.stringify(previous)!==JSON.stringify(next))sceneContent=sceneJSON(next);
                }
                const old=sceneContent!==undefined?await retryBusy(()=>readFile(file)):null;
                await atomicJSON(file,value);
                if(sceneContent!==undefined)try{await atomicFile(sceneFile,sceneContent);}catch(error){
                    try{await atomicFile(file,old);}catch(rollback){throw Error(`Material saved but scene sync and rollback failed: ${error.message}; ${rollback.message}`);}
                    throw error;
                }
                return value;}
            if(op==='modelReimport'){
                if(!/\.glb$/i.test(path)||!/\.glb$/i.test(nameOf(data.name)))throw Error('Expected GLB model');
                const bytes=upload?await uploadedBytes(upload):importedBytes(data.base64),previous=await readBinaryAsset(file);
                validateGLBReimport(previous,bytes);
                const folder=path.split('/').slice(0,-1).join('/');
                const plan=planGLBPackage(basename(path),bytes,name=>{
                    const id=paths.get(assetPath(folder,name));if(!id)throw Error('GLB package layout changed or asset moved; import as a new model instead');return id;
                });
                const materials=new Map(),writes=[];
                if(!previous.equals(bytes))writes.push({file,old:previous,next:bytes});
                for(const entry of plan.entries)if(isMaterialAsset(entry.file)){
                    const target=await inside(p.assets,registeredPath(registry,entry.id),false),old=await readBinaryAsset(target,JSON_LIMIT),existing=materialDocument(JSON.parse(old.toString('utf8')));
                    const next=materialDocument({...JSON.parse(entry.data.toString('utf8')),guid:existing.guid??entry.id});
                    materials.set(entry.id,next);
                    if(JSON.stringify(existing)!==JSON.stringify(next))writes.push({file:target,old,next:boundedJSON(next)});
                }
                if(data.scene!==undefined){
                    const target=await inside(p.scenes,sceneName(data.scene),false),old=await readBinaryAsset(target,SCENE_LIMIT),existing=checkScene(JSON.parse(old.toString('utf8'))),next=await this.sceneDocument(p,registry,existing,materials);
                    if(JSON.stringify(existing)!==JSON.stringify(next))writes.push({file:target,old,next:sceneJSON(next)});
                }
                const changed=writes.length>0;
                if(data.preview===true)return {id:data.id,path,changed,materials:Object.fromEntries(materials)};
                // Validate and stage all files before writing. Roll back completed writes on failure.
                const completed=[];
                try{for(const write of writes){await atomicFile(write.file,write.next);completed.push(write);}}
                catch(error){
                    const failures=[];
                    for(const write of completed.reverse())try{await atomicFile(write.file,write.old);}catch(rollback){failures.push(rollback.message);}
                    if(failures.length)throw Error(`GLB reimport failed: ${error.message}; rollback failed: ${failures.join("; ")}`);
                    throw error;
                }
                return {id:data.id,path,bytes:bytes.length,changed};
            }
            if(op==='textureReplace'){
                if(!textureMime(path)||textureMime(path)!==textureMime(nameOf(data.name)))throw Error('Replacement must use the same texture format');
                const bytes=upload?await uploadedBytes(upload):importedBytes(data.base64);if(!bytes.length)throw Error('Empty texture');
                await atomicFile(file,bytes);
                // Source is committed; derivatives for obsolete content must no longer accumulate.
                // A cleanup failure cannot roll back the already committed original.
                let cacheCleanupWarning=null;
                try{const relativePath=textureCacheFolder+'/'+data.id,dir=await inside(p.assets,relativePath),hash=createHash('sha256').update(bytes).digest('hex');
                    for(const entry of await readdir(dir,{withFileTypes:true}))if(entry.isFile()&&/^image-bc7m6-v1-(?:srgb|linear)-[01]-[01]-[a-f0-9]{64}\.ktx2$/.test(entry.name)&&!entry.name.endsWith(hash+'.ktx2'))await unlink(await inside(p.assets,relativePath+'/'+entry.name,false));
                }catch(error){if(error.code!=='ENOENT')cacheCleanupWarning=String(error.message??error);}
                return {id:data.id,path,bytes:bytes.length,...(cacheCleanupWarning?{cacheCleanupWarning}:{})};
            }

        }
        const folderPath=data.folder??'',folder=await inside(p.assets,folderPath);
        if(op==='assets'){
            const query=data.query??'';if(typeof query!=='string'||query.length>2048)throw Error('Invalid asset search');
            const q=query.trim().toLowerCase(),before=registry.size,items=[],pending=[q?'':folderPath];
            while(pending.length){signal?.throwIfAborted();const relative=pending.pop(),dir=await inside(p.assets,relative);
                for(const e of await readdir(dir,{withFileTypes:true})){signal?.throwIfAborted();if(!nameValid(e.name)||e.name===textureCacheFolder||!e.isDirectory()&&!e.isFile())continue;const path=assetPath(relative,e.name);const s=await lstat(join(dir,e.name));if(s.isSymbolicLink())continue;
                    if(q&&e.isDirectory())pending.push(path);if(q&&!path.toLowerCase().includes(q))continue;
                    items.push({id:q?path:e.name,path,assetId:e.isFile()?register(path):null,folder:e.isDirectory(),kind:e.isDirectory()?'Carpeta':subassetKinds[subassetType(e.name)]??(extname(e.name).slice(1)||'Archivo'),icon:e.isDirectory()?'folder':assetIcon(e.name),bytes:e.isDirectory()?null:s.size,properties:{'Modificado':s.mtime.toISOString()}});
                }
            }
            if(registry.size!==before){
                if(Buffer.byteLength(json({...p.manifest,assets:Object.fromEntries(registry)}))>JSON_LIMIT)throw Error('Asset registry exceeds project manifest budget');
                await this.saveRegistry(p,registry);
            }
            const linked=new Set();for(const mesh of await this.modelLinks(p,registry))for(const primitive of mesh.primitives)if(primitive.material)linked.add(primitive.material);
            for(const id of [...linked]){
                const doc=materialSnapshot(await readJSON(await inside(p.assets,registeredPath(registry,id),false)));
                for(const texture of Object.values(doc.maps??{}))linked.add(texture);
            }
            for(const id of await this.scriptLinks(p,registry,items.filter(item=>!item.folder&&/\.js$/i.test(item.id)).map(item=>item.assetId)))linked.add(id);
            for(const item of items)if(linked.has(item.assetId))item.linked=true;
            return items.sort((a,b)=>Number(b.folder)-Number(a.folder)||a.id.localeCompare(b.id));
        }
        if(op==='assetCreate'){
            if(!Object.hasOwn(assetTypes,data.kind))throw Error('Unsupported asset type');
            const name=nameOf(nameOf(data.name)+assetTypes[data.kind]);
            if(isPrefabAsset(name))throw Error('Use Save as prefab');
            if(isEnvironmentCubeAsset(name))throw Error('Use Create cubemap');
            const file=join(folder,name);
            if(paths.has(assetPath(folderPath,name)))throw Error('EEXIST: asset path already registered');
            if(data.kind==='folder')await mkdir(file);else await writeFile(file,{json:'{}\n',material:json(newMaterialDocument()),script:'import { Script } from \"xactora\";\n\nexport default class Behaviour extends Script {\n    onUpdate() {\n        // this.actant · this.dt\n    }\n}\n',shader:'// WGSL\n',text:''}[data.kind],{flag:'wx'});
            if(data.kind==='folder')return {name};
            const id=register(assetPath(folderPath,name));try{await this.saveRegistry(p,registry);}catch(error){await unlink(file);throw error;}return {name,id};
        }
        if(op==='assetImportTarget'){
            const name=nameOf(data.name),path=assetPath(folderPath,name),model=/\.glb$/i.test(name);
            const target=model?(paths.has(path)?path:assetPath(assetPath(folderPath,name.slice(0,-4)),name)):path;
            const id=paths.get(target);if(!id)return null;
            await inside(p.assets,target,false);return {id,path:target,folder:target.split('/').slice(0,-1).join('/'),name};
        }
        if(op==='assetImport'){
            const name=nameOf(data.name);if(!importable.test(name)&&!isAudioAsset(name))throw Error('Unsupported asset extension');
            const path=assetPath(folderPath,name),file=join(folder,name);
            if(/\.glb$/i.test(name)){
                const stem=nameOf(name.slice(0,-4)),packagePath=assetPath(folderPath,stem),target=join(folder,stem);
                const existing=paths.get(path)??paths.get(assetPath(packagePath,name));
                if(existing&&data.replace===true){
                    const result=await this.execute('modelReimport',{...data,id:existing,base64:data.base64},upload,signal);
                    return {...result,name,folder:result.path.split('/').slice(0,-1).join('/'),reimported:true};
                }
                if([...paths.keys()].some(path=>path===packagePath||path.startsWith(packagePath+'/')))throw Error('EEXIST: model package already registered');
                const bytes=upload?await uploadedBytes(upload):importedBytes(data.base64);
                const plan=planGLBPackage(name,bytes,(file,sourceGuid)=>{
                    const path=assetPath(packagePath,nameOf(file));if(path.length>2048||paths.has(path))throw Error('Invalid or conflicting package path');return register(path,sourceGuid);
                });
                // Exclusive folder, then one manifest commit; roll back only files we created.
                await mkdir(target);const written=[];
                try{for(const entry of plan.entries){
                    const file=join(target,entry.file);
                    const handle=await open(file,'wx');
                    written.push(file);
                    try{await handle.writeFile(entry.data);}finally{await handle.close();}
                }
                    await this.saveRegistry(p,registry);
                }catch(error){for(const file of written)await unlink(file);await rmdir(target);throw error;}
                return {name,id:plan.source,path:assetPath(packagePath,name),folder:packagePath,counts:plan.counts,extractedBytes:plan.extractedBytes};
            }
            if(paths.has(path)){
                if(data.replace===true&&textureMime(name)){const result=await this.execute('textureReplace',{...data,id:paths.get(path)},upload,signal);return {...result,name,reimported:true};}
                throw Error('EEXIST: asset path already registered');
            }
            if(upload&&(isEnvironmentVideoAsset(name)||isGaussianSplatAsset(name))){
                const length=Number(upload.headers['content-length']);if(!Number.isSafeInteger(length)||length<1||length>ASSET_LIMIT)throw Error('Invalid streamed asset upload length');
                const handle=await open(file,'wx');let count=0;
                try{try{
                    for await(const chunk of upload){
                        signal?.throwIfAborted();
                        count+=chunk.length;
                        if(count>length)throw Error('Invalid upload length');
                        await handle.writeFile(chunk);
                    }
                    if(count!==length||!upload.complete)throw Error('Incomplete streamed asset upload');
                }finally{await handle.close();}
                    if(isGaussianSplatAsset(name)){
                        const input=await open(file,'r');
                        try{
                            await validateSplatSource(name,{size:length,read:async(start,end)=>{
                                const bytes=Buffer.alloc(end-start);
                                let offset=0;
                                while(offset<bytes.length){
                                    const {bytesRead}=await input.read(bytes,offset,bytes.length-offset,start+offset);
                                    if(!bytesRead)throw Error('Truncated splat upload');
                                    offset+=bytesRead;
                                }
                                return bytes;
                            }});
                        }finally{await input.close();}
                    }
                    const id=register(path);await this.saveRegistry(p,registry);return {name,id};
                }catch(error){await unlink(file);throw error;}
            }
            const bytes=upload?await uploadedBytes(upload):importedBytes(data.base64);
            if(isGaussianSplatAsset(name))await validateSplatSource(name,{size:bytes.length,read:async(start,end)=>bytes.subarray(start,end)});
            if(/\.wglm$/i.test(name))await decodeGLBLightmapPackage(bytes);
            if(isPrefabAsset(name)){
                if(bytes.length>JSON_LIMIT)throw Error('Prefab JSON exceeds 2 MiB');
                await this.sceneDocument(p,registry,prefabDocument(JSON.parse(bytes.toString('utf8'))));
            }
            if(isEnvironmentCubeAsset(name)){if(bytes.length>JSON_LIMIT)throw Error('Environment document exceeds 2 MiB');environmentDependencies(registry,JSON.parse(bytes.toString('utf8')));}
            if(isMaterialAsset(name)){if(bytes.length>JSON_LIMIT)throw Error('Material JSON exceeds 2 MiB');materialDocument(JSON.parse(bytes.toString('utf8')));}
            await writeFile(file,bytes,{flag:'wx'});const id=register(path);
            try{await this.saveRegistry(p,registry);}catch(error){await unlink(file);throw error;}return {name,id};
        }
        throw Error('Unknown editor operation');
    }
}

export async function editorRequest(req,res,projects){
    // Loopback only, same-origin explicit requests. No CORS or arbitrary filesystem access.
    const host=req.headers.host??'',origin=req.headers.origin,type=req.headers['content-type']??'';
    const binary=/^application\/octet-stream(?:;|$)/i.test(type),upload=req.headers['x-webgpu-asset']==='1',sceneWrite=req.headers['x-webgpu-scene']==='1';
    if(req.method!=='POST'||!/^127\.0\.0\.1:\d+$|^localhost:\d+$/.test(host)||origin&&origin!==`http://${host}`||req.headers['x-webgpu-editor']!=='1'||!(binary?upload:/^application\/json(?:;|$)/i.test(type))){res.writeHead(403);res.end();return;}
    const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
    try{
        let op,data;
        if(binary){
            ({op,data}=JSON.parse(decodeURIComponent(req.headers['x-webgpu-asset-meta']??'')));
        }else{
            const limit=upload?Math.ceil(LEGACY_ASSET_LIMIT/3)*4+65536:(sceneWrite?SCENE_LIMIT:JSON_LIMIT)+65536;
            // A bounded discard lets a local client finish writing before we close
            // the connection. Otherwise Windows may report a reset instead of 413.
            // Rejected bytes are never retained, parsed or admitted to the project.
            const discardLimit=limit+SCENE_LIMIT,declared=Number(req.headers['content-length']);
            const rejectLarge=()=>{res.setHeader('Connection','close');send(413,{error:'Request too large'});req.resume();};
            if(declared>discardLimit){rejectLarge();return;}
            let size=0,rejected=false,discardTimer;const chunks=[];
            const discard=()=>{
                if(rejected)return;
                rejected=true;chunks.length=0;
                // A peer that stalls after exceeding the budget must not hold the request open.
                discardTimer=setTimeout(()=>req.destroy(),10000);
            };
            try{
                if(declared>limit)discard();
                for await(const chunk of req.iterator({destroyOnReturn:false})){
                    size+=chunk.length;
                    if(size>discardLimit){rejectLarge();return;}
                    if(size>limit)discard();
                    if(!rejected)chunks.push(chunk);
                }
                if(rejected){rejectLarge();return;}
                ({op,data}=JSON.parse(Buffer.concat(chunks).toString('utf8')));
            }finally{clearTimeout(discardTimer);}
        }
        if(sceneWrite&&(upload||!sceneWriteOperation(op)))throw Error('Invalid scene write request');
        if(upload!==(['assetImport','textureReplace','modelReimport','scriptSave'].includes(op)||binary&&(['previewWrite','textureCacheWrite','lodCacheWrite'].includes(op))))throw Error('Invalid upload request');
        const read=(op==='assetRead'||op==='scriptRead'||op==='previewRead'||op==='textureCacheRead'||op==='texturePageRead'||op==='lodCacheRead')&&req.headers.accept==='application/octet-stream';
        if(op==='assetRead'||op==='scriptRead'||op==='previewRead'||op==='textureCacheRead'||op==='texturePageRead'||op==='lodCacheRead')data={...data,binary:read};
        const controller=new AbortController();res.once('close',()=>{if(!res.writableFinished)controller.abort(new Error('Project request cancelled'));});
        const result=await projects.run(op,data,binary?req:null,controller.signal);
        if(read&&result.stream){
            res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':result.size,'X-WebGPU-Asset-Path':encodeURIComponent(result.path),'Cache-Control':'no-store'});
            await pipeline(result.stream,res,{signal:controller.signal});
        }
        else if(read&&result.bytes){
            res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':result.bytes.length,...(op==='textureCacheRead'&&result.version?{'X-WebGPU-Texture-Version':result.version,'X-WebGPU-Texture-Bytes':result.totalBytes}:{}),...((op==='textureCacheRead'||op==='texturePageRead'||op==='lodCacheRead')?{}:op!=='previewRead'?{'X-WebGPU-Asset-Path':encodeURIComponent(result.path)}:{'X-WebGPU-Preview-Key':result.key}),'Cache-Control':'no-store'});
            res.end(result.bytes);
        }
        else send(200,result);
    }catch(error){if(!res.destroyed&&!res.headersSent){const exists=error.code==='PROJECT_EXISTS';send(exists?409:400,{error:error.message,...(exists?{code:error.code,projectPath:error.projectPath}:{})});}}
    finally{if(binary&&!req.complete&&!req.destroyed)req.resume();}
}
