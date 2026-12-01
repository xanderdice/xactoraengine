import { xactoraengine } from '../engine.js';
import { ProjectResources, createBuiltinAssets, hudImage } from './project-resources.js';
import { readAssetBytes } from './asset-input.js';
import { resourcePlan } from '../gpu/resource-policy.js';
import { touchLayout } from '../core/input.js';
import { gameHUD } from '../core/game-ui.js';

export function gameSettings({quality='auto',fps=60,resolution=null,touch=true}={}){
    resourcePlan(quality);
    if(![30,60,120,0].includes(fps)||typeof touch!=='boolean'||resolution!==null&&(!Array.isArray(resolution)||resolution.length!==2||!resolution.every(n=>Number.isInteger(n)&&n>0&&n<=4096)))throw Error('Invalid game settings');
    return {quality,fps,resolution,touch};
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
    const engine=await createEngine(canvas,{quality:settings.quality,fps:settings.fps,bakingLights:'off',interpolatePhysics:true});
    let resources,pending=null,controller=null,disposed=false,disposePromise;
    engine.onError=onError;
    async function readAsset(id,maxBytes=Infinity,signal){
        if(!Object.hasOwn(manifest.assets,id))throw Error('Unknown packaged asset: '+id);
        const path=manifest.assets[id];
        return {path,bytes:await read('assets/'+path,Math.min(maxBytes,engine.renderer.resourcePolicy.streamingSourceBudget()),signal)};
    }
    async function load(name){
        if(disposed||engine.deviceLoss)throw Error('Game unavailable');
        if(pending)throw Error('Scene operation in progress');
        if(!manifest.scenes.includes(name))throw Error('Scene not included in package');
        const abort=controller=new AbortController(),signal=abort.signal,old=engine.scenes.current,wasRunning=engine.running;
        engine.stop();
        const retained=new Set(resources.loaded.keys());
        pending=(async()=>{
            let document;
            try{
                document=decode(await read('scenes/'+name,8*1024*1024,signal));
                await resources.prepare(document,null,signal);signal.throwIfAborted();
                const root=engine.scenes.load(document,{assets:resources.assets,prepareScripts:true,validateGameplay:true,requireCamera:true});
                resources.releaseUnused(document);return root;
            }catch(error){
                // Cleanup callbacks may fail after SceneManager has committed.
                if(engine.scenes.current===old)resources.releaseExcept(retained);
                else if(document)resources.releaseUnused(document);
                throw error;
            }
        })();
        try{return await pending;}
        finally{pending=null;controller=null;if(wasRunning&&!disposed&&!engine.deviceLoss&&engine.scenes.current)engine.start();}
    }
    function dispose(){
        if(disposePromise)return disposePromise;
        disposed=true;controller?.abort();engine.stop();
        return disposePromise=(async()=>{
            await pending?.catch(()=>{});
            const errors=[];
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
        for(const id of scripts){
            const path=safePath(manifest.assets[id]);
            try{const {default:Type}=await import(new URL('assets/'+path,base).href);engine.scripts.register(id,Type);}
            catch(error){throw Error('Script '+path+': '+error.message,{cause:error});}
        }
        await load(manifest.startScene);
        return {engine,manifest,load,dispose,playAudio:actant=>resources.playAudio(actant),imageURL:(id,signal)=>hudImage(readAsset,id,signal)};
    }catch(error){try{await dispose();}catch(cleanup){throw new AggregateError([error,cleanup],'Game initialization failed');}throw error;}
}
