import {sceneSettings} from '../core/scene-settings.js';
import {readTextureBytes} from './texture-transfer.js';
import { xactoraengine } from '../engine.js';
import { ProjectResources, createBuiltinAssets, hudImage } from './project-resources.js';
import { readAssetBytes, ASSET_LIMIT } from './asset-input.js';
import {runtimeFieldValid} from '../core/runtime-settings.js';
import { resourcePlan } from '../gpu/resource-policy.js';
import { touchLayout } from '../core/input.js';
import { gameHUD } from '../core/game-ui.js';
import { scriptBindings } from '../core/scripts.js';
import { isPrefabAsset, runtimePrefabSelection, runtimePrefabDocument, runtimePrefabBudget, sceneLimits, validateWorkerGameScene } from '../core/scene.js';
import { referencedAssets, scriptDocuments } from '../core/scene-references.js';

export function gameSettings({quality='auto',fps=60,resolution=null,touch=true,deferPrefabs=false,physicsHz,scriptHz,adaptiveQuality,adaptResolution,adaptShadows,adaptLOD,adaptPost,resolutionScale,minResolutionScale}={}){
    resourcePlan(quality);
    if(![30,60,120,0].includes(fps)||typeof touch!=='boolean'||typeof deferPrefabs!=='boolean'||resolution!==null&&(!Array.isArray(resolution)||resolution.length!==2||!resolution.every(n=>Number.isInteger(n)&&n>0&&n<=4096)))throw Error('Invalid game settings');
    const advanced={physicsHz,scriptHz,adaptiveQuality,adaptResolution,adaptShadows,adaptLOD,adaptPost,resolutionScale,minResolutionScale};
    for(const [key,value] of Object.entries(advanced)){
        if(value===undefined){delete advanced[key];continue;}
        const valid=runtimeFieldValid(key,value);
        if(!valid)throw Error('Invalid game setting '+key);
    }
    if((scriptHz??physicsHz??60)>(physicsHz??60)||(minResolutionScale??Math.min(.55,resolutionScale??1))>(resolutionScale??1))throw Error('Invalid game timing or resolution interval');
    return {quality,fps,resolution,touch,...(deferPrefabs?{deferPrefabs:true}:{}),...advanced};
}
const safePath=(path)=>{
    if(typeof path!=='string'||!path||path.split('/').some(part=>!part||part==='.'||part==='..'||/[\\\x00-\x1f]/.test(part)))throw Error('Invalid packaged path');
    return path.split('/').map(encodeURIComponent).join('/');
};
const decode=bytes=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));

// Shared preflight: the exporter and standalone loader use the same manifest
// contract, before publishing the package or creating GPU/Worker resources.
export function validateGameManifest(manifest){
    const record=v=>v!==null&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype;
    const unique=v=>Array.isArray(v)&&new Set(v).size===v.length;
    if(!record(manifest)||manifest.version!==2||!unique(manifest.scenes)||!manifest.scenes.length||manifest.scenes.length>1000||!manifest.scenes.includes(manifest.startScene)||!record(manifest.assets)||!record(manifest.modelLinks))throw Error('Invalid game manifest; export again with the current engine');
    for(const name of manifest.scenes){if(typeof name!=='string'||name.includes('/')||!/\.json$/i.test(name))throw Error('Invalid packaged scene');safePath(name);}
    const paths=new Set();
    for(const [id,path] of Object.entries(manifest.assets)){
        if(!id||paths.has(path))throw Error('Invalid packaged asset registry');safePath(path);paths.add(path);
    }
    for(const [id,links] of Object.entries(manifest.modelLinks)){
        if(!Object.hasOwn(manifest.assets,id)||!/\.glb$/i.test(manifest.assets[id])||!unique(links)||links.some(key=>typeof key!=='string'||!Object.hasOwn(manifest.assets,key)||!/\.mesh\.json$/i.test(manifest.assets[key])))throw Error('Invalid packaged model links');
    }
    const derivatives=manifest.textureDerivatives??[];
    if(!unique(derivatives))throw Error('Invalid packaged texture derivatives');
    for(const path of derivatives){safePath(path);if(!path.startsWith('assets/.xactora-textures/')||!/\.ktx2$/i.test(path))throw Error('Invalid packaged texture derivative');}
    const prefabIds=runtimePrefabSelection(manifest.prefabs);
    if(prefabIds.some(id=>!Object.hasOwn(manifest.assets,id)||!isPrefabAsset(manifest.assets[id])))throw Error('Invalid packaged prefab');
    const scripts=manifest.scripts??[];
    if(!unique(scripts)||scripts.length>10000||scripts.some(id=>typeof id!=='string'||!Object.hasOwn(manifest.assets,id)||!/\.js$/i.test(manifest.assets[id])))throw Error('Invalid packaged scripts');
    const settings=gameSettings(manifest.settings),layout=touchLayout(manifest.touchLayout),hud=gameHUD(manifest.hud);
    for(const widget of hud)if(widget.type==='image'&&!Object.hasOwn(manifest.assets,widget.asset))throw Error('Invalid packaged HUD image');
    return {prefabIds,scripts,settings,layout,hud};
}

// One runtime owner for a packaged project's resources. SceneManager remains
// responsible for reconstruction, GUIDs, script preparation and scene lifetime.
export async function openProjectGame(canvas,manifestURL,{createEngine=xactoraengine.create,allowProjectScripts=false,onError=console.error}={}){
    const url=new URL(manifestURL,globalThis.location?.href),base=new URL('./',url);
    const read=(path,maxBytes,signal)=>readAssetBytes(new URL(safePath(path),base),{maxBytes,label:'Game package',signal});
    const manifest=decode(await readAssetBytes(url,{maxBytes:2*1024*1024,label:'Game manifest'}));
    const {prefabIds,scripts,settings,layout,hud}=validateGameManifest(manifest);
    const prefabs=[],prefabAssets=new Set(),deferredDocuments=new Map();
    if(scripts.length&&!allowProjectScripts)throw Error('Packaged scripts require explicit trust');
    manifest.hud=hud;
    const scriptModule=scripts.length?new URL('game-scripts.js',base):undefined;
    // Every exported game owns one authoritative Worker. Main owns resources only.
    const engine=await createEngine(canvas,{quality:settings.quality,fps:settings.fps,fixedHz:settings.physicsHz??60,scriptHz:settings.scriptHz,runtimePolicy:'best-effort',bakingLights:Object.values(manifest.assets).some(path=>/\.wglm$/i.test(path))?'autobake':'off'});
    if(engine.quality){engine.renderer.resolutionScale=settings.resolutionScale??1;engine.quality.configure({enabled:settings.adaptiveQuality??settings.quality==='auto',targetFPS:settings.fps||60,adaptResolution:settings.adaptResolution??true,adaptShadows:settings.adaptShadows??true,adaptLOD:settings.adaptLOD??true,adaptPost:settings.adaptPost??true,minResolutionScale:settings.minResolutionScale??Math.min(.55,settings.resolutionScale??1),lightStart:(engine.quality.policy?.level??0)>=3});}
    let resources,pending=null,controller=null,disposed=false,disposePromise,worker=null;
    engine.onError=onError;
    async function readAsset(id,maxBytes=Infinity,signal,{streamHDR=false}={}){
        if(!Object.hasOwn(manifest.assets,id))throw Error('Unknown packaged asset: '+id);
        const path=manifest.assets[id];
        if(streamHDR&&/\.hdr$/i.test(path)){
            const response=await fetch(new URL(safePath('assets/'+path),base),{signal});
            if(!response.ok||!response.body){await response.body?.cancel();throw Error('HDR HTTP '+response.status);}
            if(Number(response.headers.get('content-length'))>ASSET_LIMIT){await response.body.cancel();throw Error('HDR source exceeds file limit');}
            return {path,stream:response.body};
        }
        return {path,bytes:await read('assets/'+path,Math.min(maxBytes,engine.renderer.resourcePolicy.streamingSourceBudget()),signal)};
    }
    async function preparePrefab(id,signal){
        const source=deferredDocuments.get(id);if(!source)throw Error('Unknown deferred runtime prefab');
        const document=structuredClone(source),retained=new Set(resources.loaded.keys());
        const rollback=()=>resources.releaseExcept(retained);
        try{
            await resources.prepare(document,null,signal);signal.throwIfAborted();
            const renderer=engine.renderer;
            if(renderer.resources?.bytes>renderer.resourcePolicy.plan?.trackedTarget)throw Error('Deferred prefab exceeds tracked GPU resource target');
            return {document,rollback};
        }catch(error){rollback();throw error;}
    }
    function isRunning(){return !!worker?.running;}
    async function pause(){if(worker?.running)await worker.pause();}
    function requireWorker(){if(disposed||pending||engine.deviceLoss)throw Error('Game unavailable');if(!worker||worker.closed)throw Error('No worker scene loaded');return worker;}
    async function play(){await requireWorker().resume();}
    async function step(){return requireWorker().step();}
    async function load(name){
        if(disposed||engine.deviceLoss)throw Error('Game unavailable');
        if(pending)throw Error('Scene operation in progress');
        if(!manifest.scenes.includes(name))throw Error('Scene not included in package');
        const abort=controller=new AbortController(),signal=abort.signal,previousWorker=worker,wasRunning=isRunning();
        let retained;
        pending=(async()=>{
            let document;
            try{
                await pause();
                if(previousWorker)await previousWorker.finishPrefabLoad({cancelPending:true});
                retained=new Set(resources.loaded.keys());signal.throwIfAborted();
                document=decode(await read('scenes/'+name,8*1024*1024,signal));
                await resources.prepare(document,null,signal);signal.throwIfAborted();
                // ProjectResources has resolved the visual assets. The derived
                // authoring manifest is not part of the simulation document.
                if(document.assets!==undefined&&!Array.isArray(document.assets))throw Error('Invalid scene assets');
                delete document.assets;document.settings=sceneSettings(document.settings);
                if(document.version!==2)throw Error('Worker game requires v2 scene identities; save the scene in the editor and export again');
                validateWorkerGameScene(engine,document,resources.assets);
                const nodes=Object.values(document.entities);
                const hasRigs=nodes.some(node=>node.model&&resources.assets.get(node.model.asset)?.animators?.length)||prefabs.some(([,doc])=>doc.nodes.some(node=>node.model&&resources.assets.get(node.model.asset)?.animators?.length))||[...deferredDocuments.values()].some(doc=>doc.nodes.some(node=>node.model));
                // The previous Worker must release its projections before a
                // different scene can acquire the same persistent GUIDs.
                if(worker){await worker.close();worker=null;}
                signal.throwIfAborted();
                worker=await engine.openWorkerScene(document,{assets:resources.assets,moduleURL:scriptModule,remoteInput:true,interpolatePhysics:true,morph:true,interpolatePoses:hasRigs,remoteAudio:true,prefabs,...(deferredDocuments.size?{deferredPrefabs:prefabIds,preparePrefab}:{})});
                if(!worker.camera||signal.aborted){await worker.close();worker=null;signal.throwIfAborted();throw Error('Scene requires an active camera');}
                resources.releaseUnused(document,[prefabAssets]);return worker;
            }catch(error){
                if(retained){if(!worker)resources.releaseUnused({version:1,nodes:[]},[prefabAssets]);else if(worker===previousWorker)resources.releaseExcept(retained);}
                throw error;
            }
        })();
        try{return await pending;}
        finally{pending=null;controller=null;if(wasRunning&&!disposed&&!engine.deviceLoss&&worker&&!worker.closed)await play();}
    }
    function dispose(){
        if(disposePromise)return disposePromise;
        disposed=true;controller?.abort();worker?.prefabLoad?.controller.abort();
        return disposePromise=(async()=>{
            await pending?.catch(()=>{});
            const errors=[];
            try{if(worker)await worker.close();}catch(error){errors.push(error);}finally{worker=null;}
            try{engine.scenes.clear();}catch(error){errors.push(error);}
            if(engine.audio){engine.audio.cancelClipCommands();engine.audio.clipLoader=null;}
            try{resources?.dispose();}catch(error){errors.push(error);}
            try{await engine.dispose();}catch(error){errors.push(error);}
            if(errors.length)throw new AggregateError(errors,'Game cleanup failed');
        })();
    }
    try{
        if(settings.resolution)engine.renderer.setCanvasResolution(...settings.resolution);
        engine.input.setTouchControls(settings.touch,layout);
        resources=new ProjectResources(engine,createBuiltinAssets(engine.renderer),readAsset,async(id,signal)=>{
            const links=Object.hasOwn(manifest.modelLinks,id)?manifest.modelLinks[id]:[];
            const result=[];for(const key of links)result.push(decode((await readAsset(key,2*1024*1024,signal)).bytes));return result;
        },{streamNativeModels:true,textureCache:(id,slot)=>{
            const derivative=key=>'assets/.xactora-textures/'+id+'/'+slot+'-'+key+'.ktx2';
            const available=path=>manifest.textureDerivatives?.includes(path);
            return {read:async(key,signal,maxBytes)=>{const path=derivative(key);return available(path)?read(path,maxBytes,signal):null;},
                readRange:async(key,signal,{offset,length,maxBytes,version,scratch})=>{
                    const path=derivative(key);if(!available(path))return null;
                    const response=await fetch(new URL(safePath(path),base),{signal,headers:{Range:`bytes=${offset}-${offset+length-1}`,...(version?{'If-Range':version}:{})}});
                    const etag=response.headers.get('etag');
                    // A static host need not support range requests or strong ETags.
                    // Do not buffer the unexpected full response before the legacy fallback.
                    if(!version&&(response.status===200||response.status===206&&(!etag||!/^"[^"\r\n]+"$/.test(etag)))){await response.body?.cancel();return undefined;}
                    const match=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get('content-range')??''),totalBytes=Number(match?.[3]);
                    if(response.status!==206||!etag||version&&version!==etag||!match||Number(match[1])!==offset||Number(match[2])!==offset+length-1||!Number.isSafeInteger(totalBytes)||totalBytes>maxBytes||offset+length>totalBytes||Number(response.headers.get('content-length'))!==length){await response.body?.cancel();throw Error('Packaged BC7 range changed or invalid');}
                    const bytes=scratch?await readTextureBytes(response.body,scratch,length):new Uint8Array(await response.arrayBuffer());
                    return {bytes,totalBytes,version:etag,...(scratch?{scratchReused:true}:{})};
                }};
        }});
        if(engine.audio)engine.audio.clipLoader=(actant,options)=>resources.playAudio(actant,{...options,reuseActive:true});
        let prefabBytes=0,prefabNodes=0;
        const registeredScripts=new Set(scripts);
        for(const id of prefabIds){
            const {bytes}=await readAsset(id,Math.min(2*1024*1024,runtimePrefabBudget-prefabBytes));
            prefabBytes+=bytes.byteLength;
            const document=runtimePrefabDocument(decode(bytes));
            if((prefabNodes+=document.nodes.length)>sceneLimits.maxActants)throw Error('Runtime prefab catalog node budget exceeded');
            for(const component of scriptDocuments(document))for(const binding of scriptBindings(component))if(!registeredScripts.has(binding.asset))throw Error('Undeclared packaged prefab script: '+binding.asset);
            if(settings.deferPrefabs)deferredDocuments.set(id,document);
            else{
                await resources.prepare(document);
                for(const key of referencedAssets(document))prefabAssets.add(key);
                prefabs.push([id,document]);
            }
        }
        await load(manifest.startScene);
        return {engine,manifest,load,dispose,play,pause,step,get running(){return isRunning();},
            get inspectorTargets(){return worker&&!worker.closed&&!pending&&!disposed?worker.client.targets.map(({guid,name})=>({guid,name})):[];},
            inspectActant(guid){if(!worker||pending||disposed)throw Error('Worker inspector unavailable');return worker.inspectActant(guid);},
            editActant(guid,patch){if(!worker||pending||disposed)throw Error('Worker inspector unavailable');return worker.editActant(guid,patch);},
            playAudio:async actant=>{
            if(disposed||pending||engine.deviceLoss)throw Error('Game unavailable');
            if(!worker?.running||!worker.audioAbort||!worker.projection.audioMatrices?.has(actant))throw Error('Worker audio requires a running scene and its audio target');
            return resources.playAudio(actant,{signal:worker.audioAbort.signal});
        },imageURL:(id,signal)=>hudImage(readAsset,id,signal)};
    }catch(error){try{await dispose();}catch(cleanup){throw new AggregateError([error,cleanup],'Game initialization failed');}throw error;}
}
