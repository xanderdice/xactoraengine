import { xactoraengine } from '../engine.js';
import { ProjectResources, createBuiltinAssets, hudImage } from './project-resources.js';
import { readAssetBytes } from './asset-input.js';
import { resourcePlan } from '../gpu/resource-policy.js';
import { touchLayout } from '../core/input.js';
import { gameHUD } from '../core/game-ui.js';
import { registerModuleScripts } from '../core/scripts.js';

export function gameSettings({quality='auto',fps=60,resolution=null,touch=true,execution='main'}={}){
    resourcePlan(quality);
    if(!['main','worker'].includes(execution)||![30,60,120,0].includes(fps)||typeof touch!=='boolean'||resolution!==null&&(!Array.isArray(resolution)||resolution.length!==2||!resolution.every(n=>Number.isInteger(n)&&n>0&&n<=4096)))throw Error('Invalid game settings');
    return {quality,fps,resolution,touch,...(execution==='worker'?{execution}:{})};
}
const safePath=(path)=>{
    if(typeof path!=='string'||!path||path.split('/').some(part=>!part||part==='.'||part==='..'||/[\\\x00-\x1f]/.test(part)))throw Error('Invalid packaged path');
    return path.split('/').map(encodeURIComponent).join('/');
};
const decode=bytes=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));

// One runtime owner for a packaged project's resources. SceneManager remains
// responsible for reconstruction, GUIDs, script preparation and scene lifetime.
export async function openProjectGame(canvas,manifestURL,{createEngine=xactoraengine.create,registerScripts=null,allowProjectScripts=false,onError=console.error}={}){
    const url=new URL(manifestURL,globalThis.location?.href),base=new URL('./',url);
    const read=(path,maxBytes,signal)=>readAssetBytes(new URL(safePath(path),base),{maxBytes,label:'Game package',signal});
    const manifest=decode(await readAssetBytes(url,{maxBytes:2*1024*1024,label:'Game manifest'}));
    if(manifest.version!==1||!Array.isArray(manifest.scenes)||!manifest.scenes.includes(manifest.startScene)||!manifest.assets||!manifest.modelLinks)throw Error('Invalid game manifest');
    const scripts=manifest.scripts??[];
    if(!Array.isArray(scripts)||scripts.length>10000||new Set(scripts).size!==scripts.length||scripts.some(id=>typeof id!=='string'||!Object.hasOwn(manifest.assets,id)||!/\.js$/i.test(manifest.assets[id])))throw Error('Invalid packaged scripts');
    if(scripts.length&&!allowProjectScripts)throw Error('Packaged scripts require explicit trust');
    const settings=gameSettings(manifest.settings),layout=touchLayout(manifest.touchLayout);manifest.hud=gameHUD(manifest.hud);
    const workerMode=settings.execution==='worker';
    if(workerMode&&registerScripts)throw Error('Worker package requires module-based script registration');
    const scriptModule=workerMode&&scripts.length?new URL('game-scripts.js',base):undefined;
    const engine=await createEngine(canvas,{quality:settings.quality,fps:settings.fps,bakingLights:'off',interpolatePhysics:true});
    let resources,pending=null,controller=null,disposed=false,disposePromise,worker=null;
    engine.onError=onError;
    async function readAsset(id,maxBytes=Infinity,signal){
        if(!Object.hasOwn(manifest.assets,id))throw Error('Unknown packaged asset: '+id);
        const path=manifest.assets[id];
        return {path,bytes:await read('assets/'+path,Math.min(maxBytes,engine.renderer.resourcePolicy.streamingSourceBudget()),signal)};
    }
    function isRunning(){return workerMode?!!worker?.running:engine.running;}
    async function pause(){if(workerMode){if(worker?.running)await worker.pause();}else engine.stop();}
    async function play(){if(disposed||pending||engine.deviceLoss)throw Error('Game unavailable');if(workerMode){if(!worker||worker.closed)throw Error('No worker scene loaded');await worker.resume();}else engine.start();}
    async function step(){if(disposed||pending||engine.deviceLoss)throw Error('Game unavailable');if(workerMode){if(!worker||worker.closed)throw Error('No worker scene loaded');return worker.step();}return engine.start({singleFrame:true});}
    async function load(name){
        if(disposed||engine.deviceLoss)throw Error('Game unavailable');
        if(pending)throw Error('Scene operation in progress');
        if(!manifest.scenes.includes(name))throw Error('Scene not included in package');
        const abort=controller=new AbortController(),signal=abort.signal,old=engine.scenes.current,previousWorker=worker,wasRunning=isRunning();
        const retained=new Set(resources.loaded.keys());
        pending=(async()=>{
            let document;
            try{
                await pause();signal.throwIfAborted();
                document=decode(await read('scenes/'+name,8*1024*1024,signal));
                await resources.prepare(document,null,signal);signal.throwIfAborted();
                if(workerMode){
                    // ProjectResources has resolved the visual assets. The derived
                    // authoring manifest is not part of the simulation document.
                    if(document.assets!==undefined&&!Array.isArray(document.assets))throw Error('Invalid scene assets');
                    delete document.assets;
                    const nodes=document.version===2?Object.values(document.entities):document.nodes;
                    const hasRigs=nodes.some(node=>node.model&&resources.assets.get(node.model.asset)?.animators?.length);
                    // The previous Worker must release its projections before a
                    // different scene can acquire the same persistent GUIDs.
                    if(worker){await worker.close();worker=null;}
                    signal.throwIfAborted();
                    worker=await engine.openWorkerScene(document,{assets:resources.assets,moduleURL:scriptModule,remoteInput:true,interpolatePhysics:true,morph:true,interpolatePoses:hasRigs});
                    if(!worker.camera||signal.aborted){await worker.close();worker=null;signal.throwIfAborted();throw Error('Scene requires an active camera');}
                    resources.releaseUnused(document);return worker;
                }
                const root=engine.scenes.load(document,{assets:resources.assets,prepareScripts:true,validateGameplay:true,requireCamera:true});
                resources.releaseUnused(document);return root;
            }catch(error){
                // Cleanup callbacks may fail after SceneManager has committed.
                if(workerMode){if(!worker)resources.releaseExcept(new Set());else if(worker===previousWorker)resources.releaseExcept(retained);}
                else if(engine.scenes.current===old)resources.releaseExcept(retained);
                else if(document)resources.releaseUnused(document);
                throw error;
            }
        })();
        try{return await pending;}
        finally{pending=null;controller=null;if(wasRunning&&!disposed&&!engine.deviceLoss&&(workerMode?worker&&!worker.closed:engine.scenes.current))await play();}
    }
    function dispose(){
        if(disposePromise)return disposePromise;
        disposed=true;controller?.abort();if(!workerMode)engine.stop();
        return disposePromise=(async()=>{
            await pending?.catch(()=>{});
            const errors=[];
            try{if(worker)await worker.close();}catch(error){errors.push(error);}finally{worker=null;}
            try{engine.scenes.clear();}catch(error){errors.push(error);}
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
        });
        if(registerScripts)await registerScripts(engine,manifest);
        if(!workerMode)await registerModuleScripts(engine.scripts,scripts.map(id=>[id,new URL('assets/'+safePath(manifest.assets[id]),base)]));
        await load(manifest.startScene);
        return {engine,manifest,load,dispose,play,pause,step,get running(){return isRunning();},playAudio:actant=>{if(workerMode)throw Error('Worker audio not supported');return resources.playAudio(actant);},imageURL:(id,signal)=>hudImage(readAsset,id,signal)};
    }catch(error){try{await dispose();}catch(cleanup){throw new AggregateError([error,cleanup],'Game initialization failed');}throw error;}
}
