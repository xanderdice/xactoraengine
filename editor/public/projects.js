import {engineAPI} from './engine-api.js';
const {readTextureBytes,migrateEffectComponents,normalizeSceneComponentDefaults,assetIdValid,LEGACY_ASSET_LIMIT,ASSET_LIMIT}=engineAPI;
export {assetIdValid,LEGACY_ASSET_LIMIT,ASSET_LIMIT};
export const PREVIEW_SIZE=256;
export const JSON_LIMIT=2*1024*1024;
// Scene-specific budget, independent of ordinary JSON and binary assets.
export const SCENE_LIMIT=8*1024*1024;
export const sceneWriteOperation=op=>op==='create'||op==='sceneCreate'||op==='sceneSave';
// The legacy JSON transport remains bounded; new clients send binary files.

// Match the server's path convention without resolving relative paths in the browser.
export function absoluteProjectInput(path,base=''){
    const posix=path.startsWith('/'),windows=/^(?:[a-z]:[\\/]|[\\/]{2}[^\\/]+[\\/][^\\/]+)/i.test(path);
    return base.startsWith('/')?posix:base?windows:posix||windows;
}

// Local project service; the engine never performs disk I/O. Requests are explicit.
export async function projectRequest(op,data={},signal,sceneJSON){
    const {scratch,...requestData}=data;data=requestData;
    const upload=['assetImport','textureReplace','modelReimport','scriptSave'].includes(op),binary=(upload||op==='previewWrite'||op==='textureCacheWrite'||op==='lodCacheWrite')&&data.file instanceof Blob;
    const {file,...metadata}=data;
    const headers={'Content-Type':binary?'application/octet-stream':'application/json','X-WebGPU-Editor':'1',...(upload||binary?{'X-WebGPU-Asset':'1'}:{}),...(sceneWriteOperation(op)?{'X-WebGPU-Scene':'1'}:{})};
    if(binary)headers['X-WebGPU-Asset-Meta']=encodeURIComponent(JSON.stringify({op,data:metadata}));
    if(op==='assetRead'||op==='scriptRead'||op==='previewRead'||op==='textureCacheRead'||op==='texturePageRead'||op==='lodCacheRead')headers.Accept='application/octet-stream';
    let body;
    if(sceneJSON!==undefined){
        if(op!=='sceneSave'||typeof sceneJSON!=='string'||'document' in data)throw Error('Invalid serialized scene request');
        // The editor supplies its already stringified, size-checked snapshot.
        // Preserve the existing JSON envelope without traversing the scene again.
        body=JSON.stringify({op,data}).slice(0,-2)+',"document":'+sceneJSON+'}}';
    }else body=binary?file:JSON.stringify({op,data});
    const response=await fetch('/__editor/project',{method:'POST',headers,signal,body});
    if(response.ok&&['assetRead','scriptRead'].includes(op)&&response.headers.get('content-type')==='application/octet-stream'){
        const path=decodeURIComponent(response.headers.get('x-webgpu-asset-path'));
        if(op==='assetRead'&&data.streamHDR&&/\.hdr$/i.test(path))return {id:data.id,path,stream:response.body};
        return {id:data.id,path,bytes:new Uint8Array(await response.arrayBuffer())};
    }
    if(response.ok&&(op==='textureCacheRead'||op==='texturePageRead'||op==='lodCacheRead')&&response.headers.get('content-type')==='application/octet-stream'){
        if(data.range&&Number(response.headers.get('content-length'))!==data.range.length){await response.body?.cancel();throw Error('Invalid texture cache range response');}
        const bytes=scratch&&data.range?await readTextureBytes(response.body,scratch,data.range.length):new Uint8Array(await response.arrayBuffer());
        return {bytes,...(scratch&&data.range?{scratchReused:true}:{}),...(data.range?{version:response.headers.get('x-webgpu-texture-version'),totalBytes:Number(response.headers.get('x-webgpu-texture-bytes'))}:{})};
    }
    if(response.ok&&op==='previewRead'&&response.headers.get('content-type')==='application/octet-stream'){
        const key=response.headers.get('x-webgpu-preview-key'),bytes=new Uint8Array(await response.arrayBuffer());
        if(!key||bytes.length!==PREVIEW_SIZE**2*4)throw Error('Invalid cached preview');
        return {key,bytes};
    }
    if(!response.headers.get('content-type')?.includes('application/json'))throw Error('Local editor server unavailable');
    const result=await response.json();if(!response.ok){const error=Error(result.error??'Project operation failed');if(result.code==='PROJECT_EXISTS'){error.code=result.code;error.projectPath=result.projectPath;}throw error;}return result;
}
// One KTX2 writer: OPFS holds payload off the JS heap. Positional writes
// permit releasing large raw mips in generation order. Require exact,
// nonoverlapping coverage before publishing the unchanged KTX2 layout.
export async function openKTXWriter(handle,signal,size,publish,cleanup=async()=>{}){
    if(!Number.isSafeInteger(size)||size<1)throw Error('Invalid KTX2 size');
    signal.throwIfAborted();const writable=await handle.createWritable();let offset=0,closed=false,busy=false;const ranges=[];
    async function write(bytes,start,positional){
        signal.throwIfAborted();
        if(closed||busy||!(bytes instanceof Uint8Array)||!bytes.byteLength||!Number.isSafeInteger(start)||start<0||bytes.byteLength>size-start)throw Error('Invalid KTX2 write');
        const end=start+bytes.byteLength;let i=ranges.findIndex(r=>r[1]>=start);if(i<0)i=ranges.length;
        const left=ranges[i],right=left?.[1]===start?ranges[i+1]:left;
        if(right&&right[0]<end)throw Error('Overlapping KTX2 write');
        // At most one contiguous interval per mip plus the header, even
        // when the levels arrive in reverse file order (GLB mip limit < 32).
        if(ranges.length>=64&&left?.[1]!==start&&right?.[0]!==end)throw Error('Too many KTX2 write ranges');
        busy=true;
        try{
            await writable.write(positional?{type:'write',position:start,data:bytes}:bytes);
            const joinLeft=left?.[1]===start,joinRight=right?.[0]===end;
            ranges.splice(i,Number(joinLeft)+Number(joinRight),[joinLeft?left[0]:start,joinRight?right[1]:end]);
            offset=end;
        }finally{busy=false;}
    }
    return {
        write:bytes=>write(bytes,offset,false),
        writeAt:(start,bytes)=>write(bytes,start,true),
        async commit(){signal.throwIfAborted();if(closed||busy||ranges.length!==1||ranges[0][0]!==0||ranges[0][1]!==size)throw Error('Incomplete KTX2 write');await writable.close();closed=true;try{signal.throwIfAborted();return await publish(await handle.getFile());}finally{await cleanup();}},
        async abort(){try{if(!closed){closed=true;await writable.abort();}}finally{await cleanup();}}
    };
}
export async function openProjectKTXWriter(signal,size,publish){
    const root=await navigator.storage.getDirectory(),name='xactora-bc7-'+crypto.randomUUID();
    const dir=await root.getDirectoryHandle(name,{create:true}),cleanup=()=>root.removeEntry(name,{recursive:true}).catch(error=>{if(error.name!=='NotFoundError')throw error;});
    try{return await openKTXWriter(await dir.getFileHandle('texture.ktx2',{create:true}),signal,size,publish,cleanup);}catch(error){await cleanup();throw error;}
}
function openedScene(result) {
    result.document = normalizeSceneComponentDefaults(migrateEffectComponents(result.document));
    return result;
}

export class ProjectSession {
    constructor(request=projectRequest,onSaving=()=>{}){this.request=request;this.current=null;this.onSaving=onSaving;this.writes=Promise.resolve();this.pendingWrites=0;this.unsaved=false;}
    async defaultBase(){return (await this.request('defaultBase')).base;}
    async open(path,scene){return openedScene(await this.request('open',{path,scene}));}
    async create(base, name, document) {
        const data = {base, name, document:normalizeSceneComponentDefaults(document)};
        return this.enqueueWrite(() => this.request('create', data));
    }
    adopt(result){this.current=result;delete this.current.document;this.unsaved=false;}
    call(op,data={}){if(!this.current)throw Error('Open a project first');return this.request(op,{...data,project:this.current.path});}
    enqueueWrite(operation){
        this.pendingWrites++;this.onSaving(true);
        const result=this.writes.then(operation).finally(()=>{if(--this.pendingWrites===0)this.onSaving(false);});
        this.writes=result.catch(()=>{});return result;
    }
    // Editor-generated documents are detached from ECS state and can be transferred.
    // External callers retain the defensive snapshot by default.
    save(document,{takeOwnership=false,serialized=false,editorViewport}={}){
        if(!this.current)throw Error('Open a project first');
        const current=this.current;
        if(serialized&&typeof document!=='string')throw Error('Expected serialized scene snapshot');
        const viewportOnly=document===undefined&&editorViewport!==undefined;
        const viewport=editorViewport===undefined?{}:{editorViewport:structuredClone(editorViewport)};
        const prepared=serialized&&this.request===projectRequest;
        // Serialized snapshots already went through the scene codec. Keep that path zero-copy.
        let snapshot = document;
        if (serialized) {
            if (!prepared) snapshot = JSON.parse(document);
        } else if (!viewportOnly) {
            const normalized = normalizeSceneComponentDefaults(document);
            snapshot = takeOwnership ? normalized : structuredClone(normalized);
        }
        // Capture the scene name now, not when an earlier queued write finishes.
        const {path,scene:name}=current;
        return this.enqueueWrite(async()=>{
            try{
                const data={project:path,name,summaryOnly:true,...viewport};
                // Injected request adapters keep receiving ordinary documents.
                const entry=prepared?await this.request('sceneSave',data,undefined,snapshot):await this.request('sceneSave',{...data,document:snapshot});
                current.scenes=current.scenes.map(scene=>scene.name===entry.name?entry:scene);
                if(!viewportOnly&&this.current===current)this.unsaved=false;
            }
            catch(error){if(!viewportOnly&&this.current===current)this.unsaved=true;throw error;}
        });
    }
    savePrefab(id,document){
        const {path}=this.current,snapshot=structuredClone(document);
        return this.enqueueWrite(()=>this.request('prefabSave',{project:path,id,document:snapshot}));
    }
    saveMaterial(id,document){
        const {path,scene}=this.current,snapshot=structuredClone(document);
        return this.enqueueWrite(()=>this.request('materialSave',{project:path,scene,id,document:snapshot}));
    }
    async saveSettings(settings){
        const current=this.current,snapshot=structuredClone(settings);
        if(!current)throw Error('Open a project first');
        return this.enqueueWrite(async()=>{const info=await this.request('projectSettings',{project:current.path,settings:snapshot});current.info=info;return info;});
    }
    async openScene(name){return openedScene(await this.call('sceneOpen',{name}));}
    async createScene(name, document) {
        const data = {project:this.current.path, name, document:normalizeSceneComponentDefaults(document)};
        return this.enqueueWrite(() => this.request('sceneCreate', data));
    }
    assets(folder){return this.call('assets',{folder});}
    createAsset(folder,kind,name){return this.call('assetCreate',{folder,kind,name});}
}

// The browser owns the current project; the server owns only validated project files.
export function readProject(storage){
    try {const name=storage.getItem('xeProjectName'),path=storage.getItem('xeProjectPath');return name?.trim()&&path?.trim()?{name,path,scene:storage.getItem('xeProjectScene')||undefined}:null;}
    catch {return null;}
}
export function writeProject(storage,project){
    try {storage.removeItem('xeProjectName');storage.setItem('xeProjectPath',project.path);storage.setItem('xeProjectScene',project.scene);storage.setItem('xeProjectName',project.name);return true;}
    catch {return false;}
}
export function clearProject(storage){
    try {for(const key of ['xeProjectName','xeProjectPath','xeProjectScene'])storage.removeItem(key);return true;}
    catch {return false;}
}
