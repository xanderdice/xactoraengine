import { renderDocuments, referencedAssets } from './scenes.js';
export { referencedAssets } from './scenes.js';
import { decodeGLBImage, materialMapColorSpace } from '../src/assets/glb.js';
import { releaseGLBResources } from '../src/assets/glb-instances.js';
import { serializeScene, instantiateScene, sceneLimits, sceneEntityCount } from '../src/engine.js';
import { materialSnapshot, mergeMaterialDocument, createAuthoredMaterial, textureMime, isMaterialAsset, sameMaterialMaps } from './material.js';
import { CooperativeWork } from '../src/core/cooperative-work.js';
import { parseKTX2 } from '../src/gpu/textures.js';
import { materialUsesTexture } from '../src/gpu/resources.js';
import { isAudioAsset } from '../src/audio/audio.js';
import { LEGACY_ASSET_LIMIT } from './projects.js';

export function encodeAsset(bytes){let result='';for(let i=0;i<bytes.length;i+=32768)result+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(result);}
export function decodeAsset(text){const data=atob(text);return Uint8Array.from(data,c=>c.charCodeAt(0));}
export const assetBytes=file=>file.bytes??decodeAsset(file.base64);
// Keep the actual importer ownership alive, without rendering its template root.
// All authored instances reference the same engine-owned meshes and materials.
export class ProjectResources {
    constructor(engine,builtins,read,modelLinks=async()=>[]){this.engine=engine;this.assets=new Map(builtins);this.read=read;this.modelLinks=modelLinks;this.loaded=new Map();}
    async prepare(document,session=null){
        const retained=new Set(this.loaded.keys()),staged=[];
        try{
            if(session)for(const {id,document:recipe} of document.assets??[]){
                const item=this.loaded.get(id);if(item?.kind!=='material'||!recipe||JSON.stringify(item.document)===JSON.stringify(recipe))continue;
                const file=await this.read(id),next=materialSnapshot(JSON.parse(new TextDecoder().decode(assetBytes(file))));
                if(JSON.stringify(next)!==JSON.stringify(recipe))throw Error('Material changed during scene load; reopen scene');
                staged.push([id,item,await this.buildMaterial(next,item)]);
            }
            const nodes=document.version===2?Object.values(document.entities??{}):document.nodes??[];
            const models=new Set(nodes.filter(n=>n.model).map(n=>n.model.asset));
            for(const id of referencedAssets(document,{includeAudio:false,includeScripts:false}))await this.load(id,{forScene:models.has(id)});
        }catch(error){for(const [,item,next] of staged)releaseGLBResources(this.engine.renderer,[],[next.material],[],next.owner===item.owner?null:next.owner);this.releaseExcept(retained);throw error;}
        for(const [id,item,next] of staged)this.commitMaterial(id,item,next,session);
        for(const render of renderDocuments(document))if(render?.material){const item=this.loaded.get(render.material.split(':')[0]);if(item?.aliases?.has(render.material))render.material=item.aliases.get(render.material);}
        return staged.length;
    }
    // Audio references are authored metadata, not resident renderer resources.
    async playAudio(entity){
        const source=entity.getComponent('audioSource'),id=source?.clip,audio=this.engine.audio;
        if(!id||!source.enabled||!entity.active)throw Error('No active audio clip');
        await audio.unlock();
        const policy=this.engine.renderer.resourcePolicy,limit=Math.min(LEGACY_ASSET_LIMIT,policy.streamingSourceBudget());
        const file=await this.read(id,limit);
        if(!isAudioAsset(file.path))throw Error('Expected an audio asset');
        const bytes=assetBytes(file);if(!bytes.length||bytes.byteLength>limit)throw Error('Audio exceeds source budget');
        const buffer=await audio.decode(bytes.byteOffset===0&&bytes.byteLength===bytes.buffer.byteLength?bytes.buffer:bytes.slice().buffer);
        if(entity.getComponent('audioSource')?.clip!==id||!entity.active)throw Error('Audio target changed during load');
        return audio.play(entity,buffer);
    }
    async previewTexture(id,{maxEdge=256,maxBytes=Infinity,signal}={}){
        signal?.throwIfAborted();const file=await this.read(id,maxBytes,signal),mime=textureMime(file.path);signal?.throwIfAborted();
        if(!mime||mime==='image/ktx2')throw Error('Expected a supported raster image');
        const bytes=assetBytes(file),work=new CooperativeWork(this.engine),policy=this.engine.renderer.resourcePolicy,abort=()=>work.abort(signal.reason);
        signal?.addEventListener('abort',abort,{once:true});
        try{
            work.adjustInputBytes(bytes.byteLength);work.check();
            const {width,height,data}=await decodeGLBImage(bytes,mime,{work,direct:true,maxBytes:Math.min(policy.decodedImportBudget(),16*1024*1024)});
            const ratio=Math.min(1,maxEdge/Math.max(width,height)),w=Math.max(1,Math.round(width*ratio)),h=Math.max(1,Math.round(height*ratio));
            work.reserveDecoded(w*h*4);work.check();
            const image=new ImageData(new Uint8ClampedArray(data.buffer,data.byteOffset,data.byteLength),width,height);
            const bitmap=await createImageBitmap(image,{resizeWidth:w,resizeHeight:h,resizeQuality:'high'});
            try{
                work.check();const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;canvas.getContext('2d').drawImage(bitmap,0,0);return {canvas,width,height};
            }finally{bitmap.close();}
        }finally{signal?.removeEventListener('abort',abort);work.releaseInput();work.releaseDecoded();}
    }
    async buildMaterial(document,previous=null,read=this.read,signal){
        signal?.throwIfAborted();
        // Callers pass a validated render recipe, never a full authoring document.
        const r=this.engine.renderer,maps=document.maps??{},oldMaps=previous?.document.maps??{};
        // Parameter-only edits must not decode/upload unchanged maps again.
        if(previous&&sameMaterialMaps(maps,oldMaps)){
            return {kind:'material',document,material:createAuthoredMaterial(r,document,previous.textures),owner:previous.owner,textures:previous.textures};
        }
        const owner={},work=new CooperativeWork(this.engine),textures={},recipes=new Map(),abort=()=>work.abort(signal.reason);
        signal?.addEventListener('abort',abort,{once:true});
        try{
            for(const [slot,id] of Object.entries(maps)){
                const colorSpace=materialMapColorSpace(slot),normal=slot==='normalMap',key=`${id}:${colorSpace}:${normal}`;
                if(!recipes.has(key)){
                    const file=await read(id),mime=textureMime(file.path);
                    if(!mime)throw Error('Expected a supported texture asset');
                    const bytes=assetBytes(file);work.adjustInputBytes(bytes.byteLength);
                    let handle;
                    try{
                        const options={owner,colorSpace,normal};
                        if(mime==='image/ktx2')handle=await r.loadKTX2(bytes,options);
                        else{
                            const {width,height,data}=await decodeGLBImage(bytes,mime,{work,direct:true,maxBytes:r.resourcePolicy.decodedImportBudget()});
                            handle=await r.textureManager.rgbaAsync(width,height,data,options,work);
                        }
                        work.check();recipes.set(key,handle);
                    }finally{work.releaseInput();}
                }
                textures[slot]=recipes.get(key);
            }
            work.check();return {kind:'material',document,material:createAuthoredMaterial(r,document,textures),owner,textures};
        }catch(error){r.textureManager?.releaseOwner(owner,h=>materialUsesTexture(r.materials,h));throw error;}
        finally{signal?.removeEventListener('abort',abort);work.releaseInput();work.releaseDecoded();}
    }
    async load(id,{signal,forPreview=false,forScene=false}={}){
        signal?.throwIfAborted();
        if(this.loaded.has(id)){
            const item=this.loaded.get(id);
            if(item.nativeInstance&&!forPreview&&!forScene)throw Error('Animated GLB requires a native model instance');
            if(forScene&&item.nativeInstance&&!this.assets.has(id)){this.assets.set(id,item.model);item.keys.push(id);}
            return item;
        }
        const file=await this.read(id,Infinity,signal),bytes=assetBytes(file);signal?.throwIfAborted();
        if(isMaterialAsset(file.path)){
            const document=materialSnapshot(JSON.parse(new TextDecoder().decode(bytes))),item=await this.buildMaterial(document,null,key=>this.read(key,Infinity,signal),signal);
            this.assets.set(id,item.material);this.loaded.set(id,item);return item;
        }
        if(!/\.glb$/i.test(file.path))throw Error('Expected GLB or material asset');
        let animated;
        const canonical=new Map();
        const model=await this.engine.loadGLB(bytes,{signal,name:file.path.split('/').pop(),streaming:false,autoImpostor:false,
            prepareImport:async(json,signal)=>{
                animated=!!(json.animations?.length||json.skins?.length||json.meshes?.some(m=>m.primitives?.some(p=>p.targets?.length)));
                if(animated&&!forPreview&&!forScene)throw Error('Animated GLB requires a native model instance');
                const links=new Map();
                for(const descriptor of await this.modelLinks(id,signal)){
                    const primitives=json.meshes?.[descriptor.index]?.primitives;
                    if(!primitives||primitives.length!==descriptor.primitives.length)throw Error('GLB mesh descriptor mismatch');
                    for(const [i,p] of primitives.entries()){
                        const materialId=descriptor.primitives[i].material;if(!materialId)continue;
                        if(p.material!==undefined&&!Number.isInteger(p.material)||links.has(p.material)&&links.get(p.material)!==materialId)throw Error('Conflicting GLB material link');
                        links.set(p.material,materialId);
                    }
                }
                const overrides=new Map();
                for(const [index,materialId] of links){const item=await this.load(materialId,{signal});if(item.kind!=='material')throw Error('Expected linked material');overrides.set(index,item.material);canonical.set(item.material,materialId);}
                return {materialOverrides:overrides.size?overrides:null,autoLOD:!animated&&!forPreview};
            }});
        const keys=[],aliases=new Map();
        try{
            if(animated){
                // Animated models retain native ownership; never flatten animator or skin into a rigid scene.
                model.root.setEnabled(false);
                if(forScene){this.assets.set(id,model);keys.push(id);}
                const item={kind:'model',id,model,keys,aliases,nativeInstance:true};this.loaded.set(id,item);return item;
            }
            for(const [kind,list] of [['mesh',model.meshes],['material',model.materials]])for(const [index,resource] of list.entries()){
                const key=`${id}:${kind}:${index}`;if(kind==='material'&&canonical.has(resource)){aliases.set(key,canonical.get(resource));continue;}if(this.assets.has(key))throw Error('Duplicate imported resource');this.assets.set(key,resource);keys.push(key);
            }
            const document=serializeScene(model.root,{assets:this.assets});model.root.setEnabled(false);
            const item={kind:'model',model,document,keys,aliases};this.loaded.set(id,item);return item;
        }catch(error){for(const key of keys)this.assets.delete(key);model.destroy();throw error;}
    }
    place(item,session,position){
        if(item.kind!=='model')throw Error('Expected a model asset');
        if(item.nativeInstance){
            if(this.assets.get(item.id)!==item.model)throw Error('Animated GLB requires a native model instance registered for scene authoring');
            const clip=item.model.animations[0]?.sourceIndex;
            return session.add(session.root,item.model.root.name,[],{position},{asset:item.id,...(clip===undefined?{}:{clip})});
        }
        const maxEntities=sceneLimits.maxEntities-sceneEntityCount(session.root,session.cursor);
        if(item.document.nodes.length>maxEntities)throw Error('Scene node limit');
        const document=structuredClone(item.document);document.nodes[0].transform.position=position;
        return instantiateScene(this.engine,document,{assets:this.assets,parent:session.root,maxEntities});
    }
    async saveMaterial(id,document,save,session){
        const item=await this.load(id);if(item.kind!=='material')throw Error('Expected material asset');
        // The project service merges this recipe into the authoritative .mat.
        // Do not reread, clone or transfer its immutable GLB provenance.
        const next=mergeMaterialDocument(item.document,document,{includeProvenance:false}),r=this.engine.renderer,replacement=await this.buildMaterial(next,item),{material}=replacement;
        try{await save(next);}catch(error){releaseGLBResources(r,[],[material],[],replacement.owner===item.owner?null:replacement.owner);throw error;}
        this.commitMaterial(id,item,replacement,session);return item;
    }
    commitMaterial(id,item,replacement,session){
        const r=this.engine.renderer,old=item.material,{material}=replacement;
        // Native GLB instances and future clones share the updated import recipe.
        for(const model of this.loaded.values())if(model.kind==='model')model.model.replaceBorrowedMaterial(old,material);
        // Rigid authored copies are reconstructed by the scene codec, not GLB instantiate().
        const queue=[session.root];
        for(let i=0;i<queue.length;i++){const e=queue[i],c=e.getComponent('render');if(c?.material===old)e.updateComponent('render',{material});for(const child of e.children)queue.push(child);}
        this.assets.set(id,material);const oldOwner=item.owner;Object.assign(item,replacement);releaseGLBResources(r,[],[old],[],oldOwner===item.owner?null:oldOwner);
    }
    async refreshTexture(id,session,{file=null,save=async()=>{}}={}){
        const r=this.engine.renderer,staged=[];
        const source=file??await this.read(id),read=key=>key===id?Promise.resolve(source):this.read(key);
        try{
            for(const [key,item] of this.loaded)if(item.kind==='material'&&Object.values(item.document.maps??{}).includes(id))staged.push([key,item,await this.buildMaterial(item.document,null,read)]);
            if(!staged.length){
                const bytes=assetBytes(source),mime=textureMime(source.path),work=new CooperativeWork(this.engine);
                if(!mime||!bytes.length)throw Error('Expected a supported texture asset');
                try{work.adjustInputBytes(bytes.byteLength);if(mime==='image/ktx2')parseKTX2(bytes);else await decodeGLBImage(bytes,mime,{work,direct:true,maxBytes:r.resourcePolicy.decodedImportBudget()});work.check();}
                finally{work.releaseInput();work.releaseDecoded();}
            }
            await save();
        }catch(error){for(const [, ,next] of staged)releaseGLBResources(r,[],[next.material],[],next.owner);throw error;}
        for(const [key,item,next] of staged)this.commitMaterial(key,item,next,session);
        return staged.length;
    }
    // Keep direct references from the active scene and surviving history, plus
    // materials borrowed by retained GLB templates.
    releaseUnused(document,history=[]){
        const before=this.loaded.size;
        if(!before)return {before,after:0,released:0};
        const retained=referencedAssets(document),borrowed=new Set();
        for(const ids of history)for(const id of ids)retained.add(id);
        for(const id of retained){const item=this.loaded.get(id);if(item?.kind==='model')for(const material of item.model.materials)borrowed.add(material);}
        for(const [id,item] of this.loaded)if(item.kind==='material'&&borrowed.has(item.material))retained.add(id);
        this.releaseExcept(retained);return {before,after:this.loaded.size,released:before-this.loaded.size};
    }
    // Release preview-only imports (models before their borrowed materials).
    releaseExcept(retained){
        const r=this.engine.renderer,models=[],materials=[];
        // Snapshot only evictions, preserving insertion order within each kind.
        // Templates must be destroyed before materials they may borrow.
        for(const [id,item] of this.loaded){
            if(retained.has(id))continue;
            (item.kind==='model'?models:materials).push([id,item]);
        }
        for(const [id,item] of models){
            item.model.destroy();for(const key of item.keys)this.assets.delete(key);this.loaded.delete(id);
        }
        for(const [id,item] of materials){
            releaseGLBResources(r,[],[item.material],[],item.owner);this.assets.delete(id);this.loaded.delete(id);
        }
    }
    dispose(){this.releaseExcept(new Set());}
}
