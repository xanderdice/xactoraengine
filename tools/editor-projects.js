import { mkdir, readdir, readFile, writeFile, rename, unlink, lstat, realpath, rmdir, link, open, mkdtemp } from 'node:fs/promises';
import { resolve, join, relative, isAbsolute, sep, extname, dirname, basename } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { randomUUID, createHash } from 'node:crypto';
import { ASSET_LIMIT, LEGACY_ASSET_LIMIT, assetIdValid, PREVIEW_SIZE, JSON_LIMIT, SCENE_LIMIT, sceneWriteOperation } from '../editor/projects.js';
import { materialDocument, materialSnapshot, mergeMaterialDocument, textureMime, isMaterialAsset, materialTextureSlots } from '../editor/material.js';
import { sceneLimits, validateEditorViewport } from '../src/core/scene.js';
import { sceneCount, referencedAssets, renderDocuments, audioDocuments, scriptDocuments, isPrefabAsset, prefabDocument } from '../editor/scenes.js';
import { isAudioAsset } from '../src/audio/audio.js';
import { setTimeout as delay } from 'node:timers/promises';
import { rmSync } from 'node:fs';
import { parseGLB } from '../src/assets/glb.js';
import { planGLBPackage, validateGLBReimport } from './glb-package.js';



const assetPath=(folder,name)=>folder?folder+'/'+name:name;
const importable=/\.(glb|png|jpe?g|webp|gif|ktx2|mat|json|js|wgsl|txt)$/i;
function records(manifest){
    const result=new Map(),paths=new Set();
    if(manifest.assets!==undefined&&(manifest.assets===null||Object.getPrototypeOf(manifest.assets)!==Object.prototype))throw Error('Invalid asset registry');
    for(const [id,path] of Object.entries(manifest.assets??{})){if(!assetIdValid(id)||typeof path!=='string'||path.length>2048||!path.split('/').every(nameValid)||paths.has(path))throw Error('Invalid asset registry');result.set(id,path);paths.add(path);}
    return result;
}
function registeredPath(registry,id){if(!registry.has(id))throw Error('Unknown asset ID');return registry.get(id);}
function importedBytes(value){if(typeof value!=='string'||value.length>Math.ceil(LEGACY_ASSET_LIMIT/3)*4||value.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(value))throw Error('Invalid or oversized asset data');const bytes=Buffer.from(value,'base64');if(bytes.toString('base64')!==value||bytes.length>LEGACY_ASSET_LIMIT)throw Error('Asset exceeds 16 MiB');return bytes;}
// The service queue admits one upload at a time. Content-Length is mandatory
// for binary File/Blob requests; allocate exactly once, not chunks + concat.
async function uploadedBytes(req,limit=ASSET_LIMIT){
    const length=Number(req.headers['content-length']);
    if(!Number.isSafeInteger(length)||length<0||length>limit)throw Error(`Asset exceeds ${limit/1048576} MiB or invalid Content-Length`);
    const bytes=Buffer.allocUnsafe(length);let offset=0;
    for await(const chunk of req){if(offset+chunk.length>length)throw Error('Invalid upload length');chunk.copy(bytes,offset);offset+=chunk.length;}
    if(offset!==length||!req.complete)throw Error('Incomplete asset upload');return bytes;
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
async function readJSON(file,limit=JSON_LIMIT){return retryBusy(async()=>{const s=await lstat(file);if(!s.isFile()||s.size>limit)throw Error('Invalid or oversized JSON file');return JSON.parse(await readFile(file,'utf8'));});}
export async function retryBusy(operation,{timeout=10000,interval=100}={}){
    const deadline=Date.now()+timeout;
    for(;;){try{return await operation();}catch(error){if(!['EBUSY','EPERM','EACCES','ETXTBSY'].includes(error.code)||Date.now()>=deadline)throw error;await delay(interval);}}
}
async function atomicFile(file,content){const tmp=file+'.'+randomUUID()+'.tmp';try{await writeFile(tmp,content,{flag:'wx'});await retryBusy(()=>rename(tmp,file));}finally{await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e;});}}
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
function checkScene(scene){if(!scene||![1,2].includes(scene.version)||scene.coordinates!=='LH-Y-up-Z-forward'||(scene.version===2?!scene.entities?.[scene.root]:!Array.isArray(scene.nodes)))throw Error('Invalid scene document');const count=sceneCount(scene);if(count<1||count>sceneLimits.maxEntities)throw Error('Scene node limit');if(Object.hasOwn(scene,'editorViewport'))validateEditorViewport(scene.editorViewport);return scene;}
const assetTypes={folder:'',json:'.json',material:'.mat',script:'.js',shader:'.wgsl',text:'.txt'};
const subassetKinds={prefab:'Prefab',material:'Material',mesh:'Malla',animation:'Animación',skeleton:'Esqueleto',morph:'Morph targets'};
function subassetType(name){if(isPrefabAsset(name))return 'prefab';if(isMaterialAsset(name))return 'material';return /\.(material|mesh|animation|skeleton|morph)\.json$/i.exec(name)?.[1].toLowerCase();}
function assetIcon(name){return (isPrefabAsset(name)?'group':subassetType(name))??(/\.(glb|gltf)$/i.test(name)?'mesh':/\.(js|wgsl)$/i.test(name)?'code':/\.(png|jpe?g|webp|gif|ktx2)$/i.test(name)?'image':'file');}

export class EditorProjects {
    constructor(base=join(homedir(),'Documents','projects webgpu'),protectedRoot=null){this.base=base;this.protectedRoot=protectedRoot;this.opened=new Set();this.queue=Promise.resolve();}
    run(op,data={},upload=null){const result=this.queue.then(()=>this.execute(op,data,upload));this.queue=result.catch(()=>{});return result;}
    requireOutsideEngine(path){if(!this.protectedRoot)return;const rel=relative(this.protectedRoot,path);if(!rel||!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep))throw Error('Project folders must be outside the engine source directory');}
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
        sceneName(manifest.startScene);records(manifest);
        if(manifest.description!==undefined&&(typeof manifest.description!=='string'||manifest.description.length>4096))throw Error('Invalid project description');
        const assets=await inside(root,'assets'),scenes=await inside(root,'scenes');
        return {root,manifest,manifestFile,manifestPath,assets,scenes};
    }
    projectInfo(p){return {name:p.manifest.name,file:p.manifestFile,version:p.manifest.version,coordinates:p.manifest.coordinates,startScene:p.manifest.startScene,description:p.manifest.description??'',assetCount:Object.keys(p.manifest.assets??{}).length,legacy:p.manifestFile==='project.json'};}
    async listing(project){const result=[];for(const entry of await readdir(project.scenes,{withFileTypes:true})){if(!entry.isFile()||!nameValid(entry.name)||extname(entry.name).toLowerCase()!=='.json')continue;const s=await lstat(join(project.scenes,entry.name));let count=null;try{count=sceneCount(checkScene(await readJSON(join(project.scenes,entry.name),SCENE_LIMIT)));}catch{/* Invalid external scene remains visible and cannot be counted. */}result.push({name:entry.name,bytes:s.size,modified:s.mtime.toISOString(),count});}return result.sort((a,b)=>a.name.localeCompare(b.name));}
    async activate(project,scene){const file=sceneName(scene),path=await inside(project.scenes,file,false),previous=checkScene(await readJSON(path,SCENE_LIMIT)),document=await this.sceneDocument(project,records(project.manifest),previous);if(JSON.stringify(previous)!==JSON.stringify(document))await atomicFile(path,sceneJSON(document));const scenes=await this.listing(project);this.opened.add(project.root);return {path:project.root,name:project.manifest.name,scene:file,document,scenes,info:this.projectInfo(project)};}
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
    async sceneDocument(p,registry,document,override=null){
        checkScene(document);
        const ids=referencedAssets(document),models=new Set();
        for(const script of scriptDocuments(document))if(script?.asset&&!/\.js$/i.test(registeredPath(registry,script.asset)))throw Error('Expected a script asset');
        for(const source of audioDocuments(document))if(source?.clip&&!isAudioAsset(registeredPath(registry,source.clip)))throw Error('Expected an audio asset');
        for(const node of document.version===2?Object.values(document.entities):document.nodes)if(node.model?.asset)models.add(node.model.asset);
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
        for(const key of dependencies){const name=registeredPath(registry,key);if(isMaterialAsset(name))for(const texture of Object.values(materialSnapshot(await readJSON(await inside(p.assets,name,false))).maps??{}))dependencies.add(texture);}
        const hash=createHash('sha256').update(JSON.stringify([p.root,id,links]));
        for(const key of [...dependencies].sort()){
            const name=registeredPath(registry,key),file=await inside(p.assets,name,false),stat=await lstat(file);
            hash.update(JSON.stringify([key,name,stat.size,stat.mtimeMs,stat.ctimeMs,stat.ino]));
        }
        return hash.digest('hex');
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
            if(this.previewKeys.size>=64){const oldest=this.previewKeys.values().next().value;await unlink(join(this.previewDir,oldest)).catch(error=>{if(error.code!=='ENOENT')throw error;});this.previewKeys.delete(oldest);}
            await writeFile(join(this.previewDir,key),bytes,{flag:'wx'});this.previewKeys.add(key);
        }
        return {stored:true};
    }
    async execute(op,data,upload){
        if(op==='defaultBase')return {base:this.base};
        if(op==='create'){
            if(typeof data.base!=='string'||!isAbsolute(data.base))throw Error('Choose an absolute base folder');
            const name=nameOf(data.name),manifestFile=nameOf(name+'.xac'),document={...checkScene(data.document),assets:[]};if(referencedAssets(document).size)throw Error('New project cannot reference unregistered assets');const content=sceneJSON(document);
            this.requireOutsideEngine(resolve(data.base));await mkdir(data.base,{recursive:true});const base=await realpath(data.base),root=join(base,name);this.requireOutsideEngine(root);
            await mkdir(root); // exclusive; never overwrite an existing project
            try{await mkdir(join(root,'assets'));await mkdir(join(root,'scenes'));await writeFile(join(root,manifestFile),json({version:1,name,coordinates:'LH-Y-up-Z-forward',startScene:'Main.json'}),{flag:'wx'});await writeFile(join(root,'scenes','Main.json'),content,{flag:'wx'});}
            catch(error){for(const file of ['scenes/Main.json',manifestFile])await unlink(join(root,file)).catch(()=>{});for(const dir of ['assets','scenes',''])await rmdir(join(root,dir)).catch(()=>{});throw error;}
            return this.activate(await this.project(root),'Main.json');
        }
        if(op==='open'){const p=await this.project(data.path);return this.activate(p,data.scene??p.manifest.startScene);}
        if(!this.opened.has(data.project))throw Error('Project not open; reopen it');
        const p=await this.project(data.project);
        if(p.root!==data.project)throw Error('Project path changed; reopen it');
        if(op==='projectInfo')return this.projectInfo(p);
        if(op==='projectSettings'){
            const patch=data.settings;
            if(!patch||Object.getPrototypeOf(patch)!==Object.prototype||Object.keys(patch).some(k=>!['description','startScene'].includes(k)))throw Error('Invalid project settings');
            if(Object.hasOwn(patch,'description')&&(typeof patch.description!=='string'||patch.description.length>4096))throw Error('Invalid project description');
            if(Object.hasOwn(patch,'startScene'))checkScene(await readJSON(await inside(p.scenes,sceneName(patch.startScene),false),SCENE_LIMIT));
            const manifest={...p.manifest,...patch};
            if(JSON.stringify(manifest)!==JSON.stringify(p.manifest))await atomicJSON(p.manifestPath,manifest);
            return this.projectInfo({...p,manifest});
        }
        if(op==='projectConvert'){
            if(p.manifestFile!=='project.json')return this.projectInfo(p);
            const manifestFile=nameOf(p.manifest.name+'.xac'),manifestPath=join(p.root,manifestFile);
            // Explicit conversion; hard link prevents overwriting any existing file.
            // If unlink fails, remove only the link created by this operation.
            await link(p.manifestPath,manifestPath);
            try{await unlink(p.manifestPath);}catch(error){await unlink(manifestPath);throw error;}
            return this.projectInfo({...p,manifestFile,manifestPath});
        }
        if(op==='scenes')return this.listing(p);
        if(op==='sceneOpen')return this.activate(p,data.name);
        if(op==='sceneSave'){
            const name=sceneName(data.name),file=await inside(p.scenes,name,false);
            const viewport=Object.hasOwn(data,'editorViewport')?validateEditorViewport(data.editorViewport):null;
            // View-only saves preserve authored entities and derived recipes on disk.
            // The same service queue and atomic writer order them with ordinary saves.
            let document;
            if(data.document===undefined&&viewport){
                document=checkScene(await readJSON(file,SCENE_LIMIT));document.editorViewport=viewport;
            }else{
                const source=viewport?{...data.document,editorViewport:viewport}:data.document;
                document=await this.sceneDocument(p,records(p.manifest),source);
            }
            await atomicFile(file,sceneJSON(document));
            // Autosave must not read and parse all unrelated scenes on every edit.
            if(data.summaryOnly){const s=await lstat(file);return {name,bytes:s.size,modified:s.mtime.toISOString(),count:sceneCount(document)};}
            return this.listing(p);
        }
        if(op==='sceneCreate'){const name=sceneName(data.name),content=sceneJSON(await this.sceneDocument(p,records(p.manifest),data.document));await writeFile(join(p.scenes,name),content,{flag:'wx'});return this.activate(p,name);}
        const registry=records(p.manifest),paths=new Map([...registry].map(([id,path])=>[path,id]));
        const register=(path,sourceGuid)=>{let id=paths.get(path);if(!id){const candidate=typeof sourceGuid==='string'?'asset-'+sourceGuid.replace(/^asset-/i,'').toLowerCase():null;id=candidate&&/^asset-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(candidate)&&!registry.has(candidate)?candidate:'asset-'+randomUUID();registry.set(id,path);paths.set(path,id);}return id;};
        if(op==='previewRead'||op==='previewWrite')return this.previewCache(p,registry,op,data,upload);
        if(op==='materialPreviewDependents')return this.materialPreviewDependents(p,registry,data.id,data.candidates);
        if(op==='modelAssets'||op==='materialAssets'||op==='audioAssets'||op==='scriptAssets'||op==='prefabAssets'){
            const matches=op==='modelAssets'?path=>/\.glb$/i.test(path):op==='audioAssets'?isAudioAsset:op==='scriptAssets'?path=>/\.js$/i.test(path):op==='prefabAssets'?isPrefabAsset:isMaterialAsset;
            const before=registry.size,items=[],queue=[''];let visited=0;
            for(const folder of queue){
                const dir=await inside(p.assets,folder);
                for(const e of await readdir(dir,{withFileTypes:true})){
                    if(++visited>10000)throw Error('Asset catalogue exceeds 10000 entries');
                    if(!nameValid(e.name))continue;const path=assetPath(folder,e.name);
                    if(e.isDirectory()){queue.push(path);continue;}
                    if(e.isFile()&&matches(e.name)){await inside(p.assets,path,false);items.push({id:register(path),path});}
                }
            }
            if(registry.size!==before)await this.saveRegistry(p,registry);
            return items.sort((a,b)=>a.path.localeCompare(b.path));
        }
        if(op==='modelLinks'){if(!/\.glb$/i.test(registeredPath(registry,data.id)))throw Error('Expected model asset');return this.modelLinks(p,registry,data.id);}
        if(op==='meshInfo'){
            const path=registeredPath(registry,data.id);if(!/\.mesh\.json$/i.test(path))throw Error('Expected mesh descriptor');
            const doc=await readJSON(await inside(p.assets,path,false)),source=registeredPath(registry,doc.source);
            if(doc.version!==1||!Number.isInteger(doc.index)||doc.index<0||!/\.glb$/i.test(source))throw Error('Invalid mesh descriptor');
            const {json}=parseGLB(await readBinaryAsset(await inside(p.assets,source,false))),mesh=json.meshes?.[doc.index];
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
        if(op==='assetRead'||op==='materialSave'||op==='assetMove'||op==='textureReplace'||op==='modelReimport'||op==='prefabSave'){
            const path=registeredPath(registry,data.id),file=await inside(p.assets,path,false);
            if(op==='assetRead'){if(data.binary)return {id:data.id,path,bytes:await readBinaryAsset(file,data.maxBytes)};const stat=await lstat(file);if(stat.size>LEGACY_ASSET_LIMIT)throw Error('Asset exceeds 16 MiB');return {id:data.id,path,base64:(await readFile(file)).toString('base64')};}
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
                const value=mergeMaterialDocument(existing,data.document);for(const id of new Set(Object.values(value.maps??{}))){const path=registeredPath(registry,id);if(!textureMime(path))throw Error('Expected a supported texture asset');await inside(p.assets,path,false);}// Validate both files before publishing; restore the material on scene write failure.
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
                catch(error){const failures=[];for(const write of completed.reverse())try{await atomicFile(write.file,write.old);}catch(rollback){failures.push(rollback.message);}if(failures.length)throw Error(`GLB reimport failed: ${error.message}; rollback failed: ${failures.join("; ")}`);throw error;}
                return {id:data.id,path,bytes:bytes.length,changed};
            }
            if(op==='textureReplace'){
                if(!textureMime(path)||textureMime(path)!==textureMime(nameOf(data.name)))throw Error('Replacement must use the same texture format');
                const bytes=upload?await uploadedBytes(upload):importedBytes(data.base64);if(!bytes.length)throw Error('Empty texture');
                await atomicFile(file,bytes);
                return {id:data.id,path,bytes:bytes.length};
            }
            const name=nameOf(data.name),targetFolder=data.folder??path.split('/').slice(0,-1).join('/'),target=join(await inside(p.assets,targetFolder),name),nextPath=assetPath(targetFolder,name);
            if(nextPath===path)return {id:data.id,path};
            if(paths.has(nextPath)||assetIcon(path)!==assetIcon(nextPath)||(extname(path).toLowerCase()!==extname(nextPath).toLowerCase()&&!(isMaterialAsset(path)&&isMaterialAsset(nextPath))))throw Error('Asset move conflicts or changes file type');
            // Exclusive hard link then update registry. No overwrite of an existing file.
            await link(file,target);registry.set(data.id,nextPath);
            try{await this.saveRegistry(p,registry);}catch(error){await unlink(target);throw error;}
            await unlink(file);return {id:data.id,path:nextPath};
        }
        const folderPath=data.folder??'',folder=await inside(p.assets,folderPath);
        if(op==='assets'){
            const before=registry.size,items=[];for(const e of await readdir(folder,{withFileTypes:true})){if(!nameValid(e.name)||!e.isDirectory()&&!e.isFile())continue;const s=await lstat(join(folder,e.name));if(s.isSymbolicLink())continue;items.push({id:e.name,assetId:e.isFile()?register(assetPath(folderPath,e.name)):null,folder:e.isDirectory(),kind:e.isDirectory()?'Carpeta':subassetKinds[subassetType(e.name)]??(extname(e.name).slice(1)||'Archivo'),icon:e.isDirectory()?'folder':assetIcon(e.name),bytes:e.isDirectory()?null:s.size,properties:{'Modificado':s.mtime.toISOString()}});}
            if(registry.size!==before)await this.saveRegistry(p,registry);
            const linked=new Set();for(const mesh of await this.modelLinks(p,registry))for(const primitive of mesh.primitives)if(primitive.material)linked.add(primitive.material);
            for(const id of [...linked]){const doc=materialSnapshot(await readJSON(await inside(p.assets,registeredPath(registry,id),false)));for(const texture of Object.values(doc.maps??{}))linked.add(texture);}
            for(const item of items)if(linked.has(item.assetId))item.linked=true;
            return items.sort((a,b)=>Number(b.folder)-Number(a.folder)||a.id.localeCompare(b.id));
        }
        if(op==='assetCreate'){
            if(!Object.hasOwn(assetTypes,data.kind))throw Error('Unsupported asset type');const name=nameOf(nameOf(data.name)+assetTypes[data.kind]);if(isPrefabAsset(name))throw Error('Use Save as prefab');const file=join(folder,name);if(paths.has(assetPath(folderPath,name)))throw Error('EEXIST: asset path already registered');
            if(data.kind==='folder')await mkdir(file);else await writeFile(file,{json:'{}\n',material:json({version:1,baseColor:[1,1,1,1],roughness:.65,metallic:0}),script:'// JavaScript ES Modules\n',shader:'// WGSL\n',text:''}[data.kind],{flag:'wx'});
            if(data.kind==='folder')return {name};
            const id=register(assetPath(folderPath,name));try{await this.saveRegistry(p,registry);}catch(error){await unlink(file);throw error;}return {name,id};
        }
        if(op==='assetImport'){
            const name=nameOf(data.name);if(!importable.test(name)&&!isAudioAsset(name))throw Error('Unsupported asset extension');
            const bytes=upload?await uploadedBytes(upload):importedBytes(data.base64),path=assetPath(folderPath,name),file=join(folder,name);
            if(/\.glb$/i.test(name)){
                const stem=nameOf(name.slice(0,-4)),packagePath=assetPath(folderPath,stem),target=join(folder,stem);
                if([...paths.keys()].some(path=>path===packagePath||path.startsWith(packagePath+'/')))throw Error('EEXIST: model package already registered');
                const plan=planGLBPackage(name,bytes,(file,sourceGuid)=>{
                    const path=assetPath(packagePath,nameOf(file));if(path.length>2048||paths.has(path))throw Error('Invalid or conflicting package path');return register(path,sourceGuid);
                });
                // Exclusive folder, then one manifest commit; roll back only files we created.
                await mkdir(target);const written=[];
                try{for(const entry of plan.entries){const file=join(target,entry.file);const handle=await open(file,'wx');written.push(file);try{await handle.writeFile(entry.data);}finally{await handle.close();}}
                    await this.saveRegistry(p,registry);
                }catch(error){for(const file of written)await unlink(file);await rmdir(target);throw error;}
                return {name,id:plan.source,path:assetPath(packagePath,name),folder:packagePath,counts:plan.counts,extractedBytes:plan.extractedBytes};
            }
            if(paths.has(path))throw Error('EEXIST: asset path already registered');
            if(isPrefabAsset(name)){
                if(bytes.length>JSON_LIMIT)throw Error('Prefab JSON exceeds 2 MiB');
                await this.sceneDocument(p,registry,prefabDocument(JSON.parse(bytes.toString('utf8'))));
            }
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
            const limit=upload?Math.ceil(LEGACY_ASSET_LIMIT/3)*4+65536:(sceneWrite?SCENE_LIMIT:JSON_LIMIT)+65536;let size=0;const chunks=[];
            const rejectLarge=()=>{res.setHeader('Connection','close');send(413,{error:'Request too large'});req.resume();};
            if(Number(req.headers['content-length'])>limit){rejectLarge();return;}
            for await(const chunk of req.iterator({destroyOnReturn:false})){size+=chunk.length;if(size>limit){rejectLarge();return;}chunks.push(chunk);}
            ({op,data}=JSON.parse(Buffer.concat(chunks).toString('utf8')));
        }
        if(sceneWrite&&(upload||!sceneWriteOperation(op)))throw Error('Invalid scene write request');
        if(upload!==(['assetImport','textureReplace','modelReimport'].includes(op)||binary&&op==='previewWrite'))throw Error('Invalid upload request');
        const read=(op==='assetRead'||op==='previewRead')&&req.headers.accept==='application/octet-stream';
        if(op==='assetRead'||op==='previewRead')data={...data,binary:read};
        const result=await projects.run(op,data,binary?req:null);
        if(read&&result.bytes){res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':result.bytes.length,...(op==='assetRead'?{'X-WebGPU-Asset-Path':encodeURIComponent(result.path)}:{'X-WebGPU-Preview-Key':result.key}),'Cache-Control':'no-store'});res.end(result.bytes);}
        else send(200,result);
    }catch(error){if(!res.destroyed&&!res.headersSent)send(400,{error:error.message});}
    finally{if(binary&&!req.complete&&!req.destroyed)req.resume();}
}
