import { instantiateScene, sceneActantCount, sceneLimits } from './scene.js';
import { readAssetBytes } from '../assets/asset-input.js';

// Runtime scene ownership. The existing codec owns validation and reconstruction;
// caller-supplied asset registries retain ownership of shared GPU resources.
export class SceneManager {
    #roots=new Set();
    #pending=null;
    #busy=false;
    #disposed=false;
    #current=null;
    constructor(engine){this.engine=engine;}
    get current(){if(this.#current?.destroyed)this.#forget(this.#current);return this.#current;}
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
        this.#roots.add(next);this.#current=next;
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
        this.#roots.delete(root);
        if(this.#current===root)this.#current=this.loaded.at(-1)??null;
    }
    #remove(root){
        const engine=this.engine;
        try{if(!root.destroyed)root.destroy();}
        finally{
            if(root.destroyed)this.#forget(root);
            if(engine.camera?.destroyed)engine.camera=null;
            engine.physics?.releaseDestroyed();
            for(const actant of engine.audio?.active.keys()??[])if(actant.destroyed)engine.audio.stop(actant);
            engine.scripts?.releaseDetached?.();
        }
    }
    unload(root=this.current){
        this.#requireIdle();if(!this.#roots.has(root))return false;
        this.#busy=true;
        try{this.#remove(root);if(!this.engine.camera?.active&&this.current)this.engine.camera=this.#cameraIn(this.current);return true;}
        finally{this.#busy=false;}
    }
    clear(){
        if(this.#busy)throw Error('Scene operation in progress');
        this.cancelLoad();this.#busy=true;
        const errors=[];
        try{for(const root of this.#roots){try{this.#remove(root);}catch(error){errors.push(error);}}}
        finally{this.#busy=false;}
        if(errors.length)throw new AggregateError(errors,'Scene disposal failed');
    }
    dispose(){if(this.#disposed)return;this.#disposed=true;this.clear();}
}
