import {applySceneSettings,applyValidatedSceneSettings,sceneSettings,validateSceneSettingsAssets} from './scene-settings.js';
import { instantiateScene, sceneActantCount, sceneLimits, runtimePrefabEntries, runtimePrefabSelection, validateRuntimePrefab } from './scene.js';
import { readAssetBytes } from '../assets/asset-input.js';

export function sameSettingsValue(a,b){
 if(Object.is(a,b))return true;
 if(a===null||b===null||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
 const keys=Object.keys(a);
 if(keys.length!==Object.keys(b).length)return false;
 for(const key of keys)if(!Object.hasOwn(b,key)||!sameSettingsValue(a[key],b[key]))return false;
 return true;
}

// Runtime scene ownership. The existing codec owns validation and reconstruction;
// caller-supplied asset registries retain ownership of shared GPU resources.
export class SceneManager {
    #roots=new Set();
    #assets=new WeakMap();
    #settings=new WeakMap();
    #settingsRevision=0;
    #pending=null;
    #busy=false;
    #disposed=false;
    #current=null;
    #prefabs=null;
    #deferred=null;
    #requestPrefab=null;
    #prefabPending=null;
    #prefabFailures=null;
    constructor(engine){this.engine=engine;}
    get current(){if(this.#current?.destroyed)this.#forget(this.#current);return this.#current;}
    get settings(){const current=this.#settings.get(this.current);return current?structuredClone(current):sceneSettings();}
    get settingsRevision(){return this.#settingsRevision;}
    // Settings changes are explicit, not detected by scanning properties each step.
    configureSettings(input){
        this.#requireIdle();const root=this.current;if(!root)throw Error('No managed scene');
        const next=sceneSettings(input),previous=this.#settings.get(root);
        if(!this.engine.renderer?.environment&&['background','lighting'].some(key=>next.environment[key].asset&&next.environment[key].asset!==previous.environment[key].asset))throw Error('Worker cannot load a new HDR asset');
        if(sameSettingsValue(next,previous))return this.settings;
        applyValidatedSceneSettings(this.engine,next,this.#assets.get(root));this.#settings.set(root,next);this.#settingsRevision++;return this.settings;
    }
    get loaded(){
        const live=[];
        for(const root of this.#roots){if(root.destroyed)this.#roots.delete(root);else live.push(root);}
        return live;
    }
    #requireIdle(){
        if(this.#disposed||this.engine.disposed||this.engine.deviceLoss)throw Error('Scene manager unavailable');
        if(this.#busy||this.#pending)throw Error('Scene operation in progress');
    }
    load(document,options={}){
        this.#requireIdle();this.#busy=true;
        try{return this.#commit(document,options);}finally{this.#busy=false;}
    }
    setPrefabCatalog(entries,assets,{deferred=[],request=null}={}){
        this.#requireIdle();
        if(this.loaded.length)throw Error('Set prefab catalog before loading scenes');
        runtimePrefabEntries(entries);runtimePrefabSelection(deferred);
        if(deferred.length&&typeof request!=='function'||entries.length+deferred.length>1000||entries.some(([id])=>deferred.includes(id)))throw Error('Invalid deferred prefab catalog');
        for(const [,document] of entries)validateRuntimePrefab(this.engine,document,assets);
        this.#prefabs=new Map(entries);this.#deferred=deferred.length?new Set(deferred):null;this.#requestPrefab=request;this.#prefabPending=null;this.#prefabFailures=null;
    }
    // Synchronous gameplay contract: request once, retry on a later onUpdate.
    // Never suspend the fixed simulation while the resource owner performs I/O.
    requestPrefab(id){
        this.#requireIdle();
        if(this.#prefabs?.has(id))return true;
        if(!this.#deferred?.has(id))throw Error('Unknown runtime prefab: '+id);
        if(this.#prefabFailures?.has(id))throw Error('Runtime prefab preparation failed: '+this.#prefabFailures.get(id));
        if(this.#prefabPending!==null)return false;
        this.#prefabPending=id;
        try{this.#requestPrefab(id);}catch(error){this.#prefabPending=null;throw error;}
        return false;
    }
    registerPreparedPrefab(id,document,assets){
        this.#requireIdle();
        if(this.#prefabPending!==id||!this.#deferred?.has(id)||this.#prefabs.has(id))throw Error('Unexpected runtime prefab preparation');
        runtimePrefabEntries([...this.#prefabs,[id,document]]);validateRuntimePrefab(this.engine,document,assets);
        this.#prefabs.set(id,document);this.#prefabPending=null;
    }
    rejectPreparedPrefab(id,error){
        this.#requireIdle();
        if(this.#prefabPending!==id)throw Error('Unexpected runtime prefab failure');
        this.#prefabFailures??=new Map();this.#prefabFailures.set(id,String(error).slice(0,512));this.#prefabPending=null;
    }
    // A scene transition can abandon unfinished I/O without poisoning the
    // previous scene if the destination subsequently fails to load.
    cancelPreparedPrefab(id){
        this.#requireIdle();
        if(this.#prefabPending===null||this.#prefabPending!==id)throw Error('Unexpected runtime prefab cancellation');
        this.#prefabPending=null;
    }
    resetDeferredPrefabs(){
        this.#requireIdle();
        if(this.#prefabPending!==null)throw Error('Runtime prefab preparation still pending');
        if(this.#deferred)for(const id of this.#deferred)this.#prefabs.delete(id);
        this.#prefabFailures=null;
    }
    // Runtime instantiation reuses the managed scene's registry and original
    // v1 codec. No authored GUIDs, additional scene root or asset ownership.
    instantiatePrefab(document,{parent=this.current}={}){
        this.#requireIdle();
        if(typeof document==='string'){
            const id=document;document=this.#prefabs?.get(id);
            if(!document)throw Error(this.#deferred?.has(id)?'Runtime prefab not ready; call requestPrefab first: '+id:'Unknown runtime prefab: '+id);
        }
        let root=parent;
        while(root&&!this.#roots.has(root))root=root.parent;
        if(!root||parent.destroyed||root.destroyed)throw Error('Prefab parent must belong to a managed scene');
        // World size is an upper bound on managed actors. Only count the
        // subtrees when detached asset templates could prevent a valid spawn.
        const available=sceneLimits.maxActants-(this.engine.world.actants.size-1);
        const maxActants=Array.isArray(document?.nodes)&&document.nodes.length<=available&&!document.nodes.some(n=>n.model)
            ?available:sceneLimits.maxActants-this.loaded.reduce((n,a)=>n+sceneActantCount(a),0);
        if(maxActants<1)throw Error('Managed scene actant budget exhausted');
        this.#busy=true;
        try{
            const instance=instantiateScene(this.engine,document,{assets:this.#assets.get(root),parent,maxActants,runtimePrefab:true});
            try{
                this.engine.physics.validateGameplay(instance);
                if(this.engine.systems?.scripts!==false)this.engine.scripts.prepare(instance);
            }catch(error){instance.destroy();throw error;}
            return instance;
        }finally{this.#busy=false;}
    }
    async loadURL(url,options={}){
        this.#requireIdle();
        const controller=this.#pending=new AbortController();
        try{
            const bytes=await readAssetBytes(url,{maxBytes:8*1024*1024,label:'Scene',signal:controller.signal});
            controller.signal.throwIfAborted();
            if(this.#disposed||this.engine.disposed||this.engine.deviceLoss)throw Error('Scene manager unavailable');
            this.#busy=true;
            return this.#commit(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)),options);
        }finally{this.#busy=false;if(this.#pending===controller)this.#pending=null;}
    }
    cancelLoad(){this.#pending?.abort();}
    #commit(document,{assets=new Map(),additive=false,activateCamera=!additive,prepareScripts=false,validateGameplay=false,requireCamera=false}={}){
        const engine=this.engine,old=this.loaded;
        const settings=sceneSettings(document.settings);if(engine.renderer?.environment)validateSceneSettingsAssets(settings,assets);
        const remaining=additive?old.reduce((n,root)=>n+sceneActantCount(root),0):0;
        const maxActants=sceneLimits.maxActants-remaining;
        if(maxActants<1)throw Error('Managed scene actant budget exhausted');
        // Keep previous roots alive until codec validation and optional registered
        // script preparation succeed. Never load or evaluate authored JS here.
        const next=instantiateScene(engine,document,{assets,maxActants,replaceRoot:!additive&&this.current&&!this.current.destroyed?this.current:null});
        try{
            if(validateGameplay)engine.physics.validateGameplay(next);
            if(requireCamera&&!this.#cameraIn(next))throw Error('Scene requires an active camera');
            if(prepareScripts)engine.scripts.prepare(next);
        }
        catch(error){next.destroy();throw error;}
        try{applyValidatedSceneSettings(engine,settings,assets);}catch(error){next.destroy();throw error;}
        this.#roots.add(next);this.#assets.set(next,assets);this.#settings.set(next,settings);this.#settingsRevision++;this.#current=next;
        next.onDestroy(()=>{
            this.#forget(next);
            if(!this.#busy&&engine.camera?.destroyed)engine.camera=this.#current?this.#cameraIn(this.#current):null;
        });
        const errors=[];
        if(!additive)for(const root of old){try{this.#remove(root);}catch(error){errors.push(error);}}
        if(activateCamera||!engine.camera?.active){
            const camera=this.#cameraIn(next);
            if(camera||!engine.camera?.active)engine.camera=camera;
        }
        if(errors.length)throw new AggregateError(errors,'Scene loaded, previous scene cleanup failed');
        return next;
    }
    #cameraIn(root){
        for(const c of this.engine.world.query('camera'))for(let e=c.actant;e;e=e.parent)if(e===root)return c.actant;
        return null;
    }
    #forget(root){
        this.#roots.delete(root);this.#assets.delete(root);
        if(this.#current===root){this.#current=this.loaded.at(-1)??null;this.#settingsRevision++;if(!this.#busy&&!this.#disposed)applySceneSettings(this.engine,this.#settings.get(this.#current),this.#assets.get(this.#current));}
    }
    #remove(root){
        const engine=this.engine;
        try{if(!root.destroyed)root.destroy();}
        finally{
            if(root.destroyed)this.#forget(root);
            if(engine.camera?.destroyed)engine.camera=null;
            engine.physics?.releaseDestroyed();
            for(const actant of engine.audio?.active?.keys()??[])if(actant.destroyed)engine.audio.stop(actant);
            engine.scripts?.releaseDetached?.();
        }
    }
    unload(root=this.current){
        this.#requireIdle();if(!this.#roots.has(root))return false;
        this.#busy=true;
        try{this.#remove(root);if(this.current)applySceneSettings(this.engine,this.#settings.get(this.current),this.#assets.get(this.current));else applySceneSettings(this.engine);if(!this.engine.camera?.active&&this.current)this.engine.camera=this.#cameraIn(this.current);return true;}
        finally{this.#busy=false;}
    }
    clear(){
        if(this.#busy)throw Error('Scene operation in progress');
        this.cancelLoad();this.#busy=true;
        const errors=[];
        try{for(const root of this.#roots){try{this.#remove(root);}catch(error){errors.push(error);}}if(!this.#disposed)applySceneSettings(this.engine);}
        finally{this.#busy=false;}
        if(errors.length)throw new AggregateError(errors,'Scene disposal failed');
    }
    dispose(){if(this.#disposed)return;this.#disposed=true;this.#prefabs=this.#deferred=this.#requestPrefab=this.#prefabPending=this.#prefabFailures=null;this.clear();}
}
