import { lodSourceHash, lodArtifactIdentity, serializeLODArtifact, deserializeLODArtifact } from './lod-artifact.js';
import {splatFormat} from './gaussian-splat.js';
import {environmentCubeDocument,isEnvironmentAsset,isEnvironmentFaceAsset,isEnvironmentCubeAsset,isEnvironmentVideoAsset} from './environment-document.js';
import {prepareEnvironmentHDRStream, prepareEnvironmentImages, releaseEnvironmentSky, releaseEnvironmentIBL, iblSize, lightingFields, IBL_SIZES} from '../renderer/environment.js';
import { renderDocuments, referencedAssets } from '../core/scene-references.js';
import { loadRasterTexture, materialMapColorSpace } from './glb.js';
import { releaseGLBResources } from './glb-instances.js';
import { materialSnapshot, createAuthoredMaterial, textureMime, isMaterialAsset, sameMaterialMaps } from './material-document.js';
import { CooperativeWork } from '../core/cooperative-work.js';
import { materialUsesTexture } from '../gpu/resources.js';
import { isAudioAsset } from '../audio/audio.js';
import { assetIdValid, LEGACY_ASSET_LIMIT, ASSET_LIMIT } from './asset-input.js';
import {serializeScene} from '../core/scene.js';
import {boxGeometry,sphereGeometry} from '../renderer/geometry.js';

export function createBuiltinAssets(renderer){
    return new Map([['box',renderer.createMesh(boxGeometry())],['sphere',renderer.createMesh(sphereGeometry())],['matte',renderer.createMaterial({roughness:.65})]]);
}
export function encodeAsset(bytes){let result='';for(let i=0;i<bytes.length;i+=32768)result+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(result);}
export function decodeAsset(text){const data=atob(text);return Uint8Array.from(data,c=>c.charCodeAt(0));}
export const assetBytes=file=>file.bytes??decodeAsset(file.base64);
export async function hudImage(read,id,signal){
    const file=await read(id,LEGACY_ASSET_LIMIT,signal),mime=textureMime(file.path);
    if(!mime||mime==='image/ktx2')throw Error('HUD requires a raster image');
    signal?.throwIfAborted();const url=URL.createObjectURL(new Blob([assetBytes(file)],{type:mime}));
    return {url,release:()=>URL.revokeObjectURL(url)};
}
// Keep the actual importer ownership alive, without rendering its template root.
// All authored instances reference the same engine-owned meshes and materials.
export function environmentLoadOptions(settings,id){
    const b=settings?.environment?.background,l=settings?.environment?.lighting;
    return {includeSky:b?.asset===id&&b.type!=='solid',lighting:l};
}
export class ProjectResources {
    constructor(engine,builtins,read,modelLinks=async()=>[],{textureCache=null,lodProvider=null,lodMode='auto',lodProfile='balanced'}={}){this.lodProvider=lodProvider;this.lodMode=lodMode;this.lodProfile=lodProfile;this.textureCache=textureCache;this.engine=engine;this.assets=new Map(builtins);this.read=read;this.modelLinks=modelLinks;this.loaded=new Map();}
    async prepareEnvironmentSettings(settings,signal){
        const retained=new Set(this.loaded.keys());
        try{for(const id of new Set([settings.environment.background.asset,settings.environment.lighting.asset]))if(id)await this.load(id,{...environmentLoadOptions(settings,id),signal});}
        catch(error){this.releaseExcept(retained);throw error;}
    }
    async prepare(document,session=null,signal){
        const retained=new Set(this.loaded.keys()),staged=[];
        try{
            if(session)for(const {id,document:recipe} of document.assets??[]){
                const item=this.loaded.get(id);if(item?.kind!=='material'||!recipe||JSON.stringify(item.document)===JSON.stringify(recipe))continue;
                const file=await this.read(id,LEGACY_ASSET_LIMIT,signal),next=materialSnapshot(JSON.parse(new TextDecoder().decode(assetBytes(file))));
                if(JSON.stringify(next)!==JSON.stringify(recipe))throw Error('Material changed during scene load; reopen scene');
                staged.push([id,item,await this.buildMaterial(next,item,key=>this.read(key,Infinity,signal),signal)]);
            }
            const nodes=document.version===2?Object.values(document.entities??{}):document.nodes??[];
            const models=new Set(nodes.filter(n=>n.model).map(n=>n.model.asset)),bakes=new Map();
            for(const {model} of nodes)if(model&&Object.hasOwn(model,'bakeSource')){
                if(bakes.has(model.asset)&&bakes.get(model.asset)!==model.bakeSource)throw Error('Conflicting baked model sources');
                bakes.set(model.asset,model.bakeSource);
            }
            const flat=new Set(renderDocuments(document).flatMap(r=>[r?.mesh,r?.material]).filter(id=>typeof id==='string').map(id=>id.split(':')[0]));
            for(const id of referencedAssets(document,{includeAudio:false,includeScripts:false,includeBakeSources:false})){
                if(flat?.has(id)&&this.loaded.get(id)?.model?.streaming?.primitives)throw Error('Streamed GLB cannot also resolve flattened subresources: '+id);
                await this.load(id,{signal,forScene:models.has(id),bakeSource:bakes.get(id),nativeStreaming:models.has(id)&&!flat.has(id),...environmentLoadOptions(document.settings,id)});
            }
        }catch(error){for(const [,item,next] of staged)releaseGLBResources(this.engine.renderer,[],[next.material],[],next.owner===item.owner?null:next.owner);this.releaseExcept(retained);throw error;}
        for(const [id,item,next] of staged)this.commitMaterial(id,item,next,session);
        for(const render of renderDocuments(document))if(render?.material){const item=this.loaded.get(render.material.split(':')[0]);if(item?.aliases?.has(render.material))render.material=item.aliases.get(render.material);}
        return staged.length;
    }
    // Audio references are authored metadata, not resident renderer resources.
    async playAudio(actant,{signal,reuseActive=false}={}){
        signal?.throwIfAborted();
        const source=actant.getComponent('audioSource'),id=source?.clip,audio=this.engine.audio;
        if(!id||!source.enabled||!actant.active)throw Error('No active audio clip');
        await audio.unlock();signal?.throwIfAborted();
        if(actant.getComponent('audioSource')!==source||source.clip!==id||!source.enabled||!actant.active)throw Error('Audio target changed during load');
        // Immutable game packages may reuse an already-resident authored clip.
        // No new persistent PCM cache; native arbitrary AudioBuffers are excluded.
        if(reuseActive)for(const voice of audio.active.values())if(voice.authoredClip===id){
            const result=audio.play(actant,voice.source.buffer);result.authoredClip=id;return result;
        }
        const policy=this.engine.renderer.resourcePolicy,limit=Math.min(LEGACY_ASSET_LIMIT,policy.streamingSourceBudget());
        const file=await this.read(id,limit,signal);signal?.throwIfAborted();
        if(!isAudioAsset(file.path))throw Error('Expected an audio asset');
        const bytes=assetBytes(file);if(!bytes.length||bytes.byteLength>limit)throw Error('Audio exceeds source budget');
        const buffer=await audio.decode(bytes.byteOffset===0&&bytes.byteLength===bytes.buffer.byteLength?bytes.buffer:bytes.slice().buffer);
        signal?.throwIfAborted();
        if(actant.getComponent('audioSource')!==source||source.clip!==id||!source.enabled||!actant.active)throw Error('Audio target changed during load');
        const voice=audio.play(actant,buffer);if(voice)voice.authoredClip=id;return voice;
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
                        const options={owner,colorSpace,normal,cache:this.textureCache?.(id,'image'),forceCompression:file.reimport===true};
                        if(mime==='image/ktx2')handle=await r.loadKTX2(bytes,options);
                        else handle=await loadRasterTexture(r,bytes,mime,options,work);
                        work.check();recipes.set(key,handle);
                    }finally{work.releaseInput();}
                }
                textures[slot]=recipes.get(key);
            }
            work.check();return {kind:'material',document,material:createAuthoredMaterial(r,document,textures),owner,textures};
        }catch(error){r.textureManager?.releaseOwner(owner,h=>materialUsesTexture(r.materials,h));throw error;}
        finally{signal?.removeEventListener('abort',abort);work.releaseInput();work.releaseDecoded();}
    }
    async prepareHDR(file,{signal,includeSky=true,includeIBL=true,profileSize=IBL_SIZES.at(-1)}={}){
        if(signal?.aborted){await file.stream?.cancel();signal.throwIfAborted();}if(!/\.hdr$/i.test(file.path)){await file.stream?.cancel();throw Error('Expected an HDR environment asset');}
        const renderer=this.engine.renderer,work=new CooperativeWork(this.engine),options={maxSourceBytes:ASSET_LIMIT,work,signal,renderer,includeSky,includeIBL,profileSize};
        if(file.stream)return prepareEnvironmentHDRStream(file.stream,IBL_SIZES.at(-1),options);
        const bytes=assetBytes(file);if(bytes.byteLength>(renderer.resourcePolicy?.streamingSourceBudget?.()??128*1048576))throw Error('HDR source exceeds import budget');
        const stream=new ReadableStream({start(controller){controller.enqueue(bytes);controller.close();}});
        return prepareEnvironmentHDRStream(stream,IBL_SIZES.at(-1),options);
    }
    async prepareEnvironment(file,{signal,includeSky=true,includeIBL=true,profileSize=IBL_SIZES.at(-1)}={}){
        if(/\.hdr$/i.test(file.path))return this.prepareHDR(file,{signal,includeSky,includeIBL,profileSize});
        if(!isEnvironmentAsset(file.path))throw Error('Expected environment image or cubemap asset');
        const renderer=this.engine.renderer,work=new CooperativeWork(this.engine),cube=isEnvironmentCubeAsset(file.path),size=IBL_SIZES.at(-1);
        let faces=null;if(cube){const bytes=assetBytes(file);if(bytes.byteLength>2*1048576)throw Error('Environment descriptor exceeds limit');faces=environmentCubeDocument(JSON.parse(new TextDecoder().decode(bytes))).faces;}
        if(cube)file=null;
        const read=async(name,signal)=>{
            if(!cube){const bytes=assetBytes(file);file=null;return bytes;}
            const source=await this.read(faces[name],ASSET_LIMIT,signal);
            if(!isEnvironmentFaceAsset(source.path))throw Error('Expected an image for cube face '+name);
            return assetBytes(source);
        };
        const environment=await prepareEnvironmentImages(read,size,{projection:cube?'cube':'panorama',renderer,work,signal,includeSky,includeIBL,profileSize});
        if(faces)environment.sourceAssets=Object.values(faces);return environment;
    }
    async load(id,{signal,forPreview=false,forScene=false,nativeStreaming=false,bakeSource,includeSky=true,lighting}={}){
        signal?.throwIfAborted();
        if(this.loaded.has(id)){
            const item=this.loaded.get(id);
            if(item.bakeSource!==bakeSource)throw Error('Baked model source mismatch');
            if(item.nativeInstance&&!forPreview&&!forScene)throw Error(item.model.streaming?.primitives?'Streamed GLB requires a native model instance':'Animated GLB requires a native model instance');
            if(forScene&&item.kind==='model'&&!this.assets.has(id)){this.assets.set(id,item.model);item.keys.push(id);}
            return item;
        }
        if(bakeSource!==undefined){
            if(!forScene||!assetIdValid(id)||!assetIdValid(bakeSource)||id===bakeSource)throw Error('Invalid baked model reference');
            const budget=this.engine.renderer.resourcePolicy.streamingSourceBudget();
            const sidecar=await this.read(id,Math.min(budget,48*1048576),signal),bakedLightmaps=assetBytes(sidecar);
            if(!/\.wglm$/i.test(sidecar.path)||!bakedLightmaps.byteLength||bakedLightmaps.byteLength>=budget)throw Error('Invalid baked model package or source budget');
            const source=await this.read(bakeSource,budget-bakedLightmaps.byteLength,signal,{seekableGLB:true}),input=source.assetURL??source.blob??assetBytes(source);
            if(!/\.glb$/i.test(source.path)||(input.byteLength??input.size??0)+bakedLightmaps.byteLength>budget)throw Error('Invalid baked model source or combined budget');
            signal?.throwIfAborted();
            const model=await this.engine.loadGLB(input,{signal,maxInputBytes:budget-bakedLightmaps.byteLength,name:source.path.split('/').pop(),bakedLightmaps,streaming:false,autoLOD:false,autoImpostor:false,textureCache:index=>this.textureCache?.(bakeSource,'image'+index)});
            try{
                const fallback=model.warnings.find(w=>w.includes('GLB lightmap fallback'));
                if(fallback)throw Error(fallback);
                if(model.animations.length||model.morphs.length)throw Error('Baked model requires rigid static content');
                model.bakeSource=bakeSource;model.root.setEnabled(false);
                const item={kind:'model',id,model,keys:[id],aliases:new Map(),nativeInstance:true,bakeSource};
                this.assets.set(id,model);this.loaded.set(id,item);return item;
            }catch(error){model.destroy();throw error;}
        }
        const renderer=this.engine.renderer;
        const profileSize=renderer.device&&lighting?iblSize(lighting.qualityPreset??lightingFields.qualityPreset.value,renderer.resourcePolicy,lighting.cubeSize??lightingFields.cubeSize.value):IBL_SIZES.at(-1);
        let file=await this.read(id,Infinity,signal,{streamHDR:true,seekableGLB:true,seekableSplat:true});
        if(isEnvironmentVideoAsset(file.path)){
            if(!file.videoURL)throw Error('Expected seekable video URL, not asset bytes');
            const environment=await renderer.environment.prepareVideo(file.videoURL,{size:IBL_SIZES.at(-1),signal,dynamic:false});
            if(signal?.aborted){environment.producer.close();signal.throwIfAborted();}
            const item={kind:'environmentHDR',environment};this.assets.set(id,environment);this.loaded.set(id,item);return item;
        }
        if(isEnvironmentAsset(file.path)){
            const pending=this.prepareEnvironment(file,{signal,includeSky,profileSize});file=null;const environment=await pending;
            if(signal?.aborted){releaseEnvironmentSky(this.engine.renderer,environment);signal.throwIfAborted();}
            const reopen=async(signal,options)=>this.prepareEnvironment(await this.read(id,Infinity,signal,{streamHDR:true}),{signal,...options});
            environment.reopenSky=signal=>reopen(signal,{includeIBL:false});
            environment.reopenIBL=(profileSize,signal)=>reopen(signal,{includeSky:false,profileSize});
            environment.reopenCombined=(profileSize,signal)=>reopen(signal,{profileSize});
            if(environment.background&& !['native','not-required'].includes(environment.background.status))console.warn('Environment background uses IBL fallback',environment.background);
            const item={kind:'environmentHDR',environment};this.assets.set(id,environment);this.loaded.set(id,item);return item;
        }
        signal?.throwIfAborted();
        const format=splatFormat(file.path);
        if(format){
            const asset=await this.engine.loadSplat(file.assetURL??file.blob??assetBytes(file),{id,format,signal});
            if(signal?.aborted){asset.destroy();signal.throwIfAborted();}
            for(const warning of asset.warnings)console.warn(warning);
            this.assets.set(id,asset);
            this.loaded.set(id,asset);
            return asset;
        }
        if(isMaterialAsset(file.path)){
            const document=materialSnapshot(JSON.parse(new TextDecoder().decode(assetBytes(file)))),item=await this.buildMaterial(document,null,key=>this.read(key,Infinity,signal),signal);
            this.assets.set(id,item.material);this.loaded.set(id,item);return item;
        }
        if(!/\.glb$/i.test(file.path))throw Error('Expected GLB or material asset');
        let animated;
        const canonical=new Map();
        let glbInput=file.assetURL??file.blob??assetBytes(file);
        let lodCache=null;
        if (this.lodProvider && this.lodMode !== 'off' && !forPreview && !nativeStreaming) {
            // Hash the actual source bytes, not a filename, mtime or untrusted manifest field.
            const bytes=glbInput instanceof Uint8Array ? glbInput :
                glbInput instanceof Blob ? new Uint8Array(await glbInput.arrayBuffer()) :
                new Uint8Array(await (async()=>{
                    const response=await fetch(glbInput,{signal});
                    if(!response.ok)throw Error(`GLB source HTTP ${response.status}`);
                    return response.arrayBuffer();
                })());
            glbInput=bytes;
            const identity=lodArtifactIdentity(await lodSourceHash(bytes),this.lodProfile);
            const provider=this.lodProvider;
            lodCache={mode:this.lodMode,identity,
                read:meshIndex=>provider.read({id,meshIndex,identity,signal}),
                write:provider.write ? (meshIndex,bytes)=>provider.write({id,meshIndex,identity,bytes,signal}) : null,
                encode:levels=>serializeLODArtifact(levels,identity),
                decode:bytes=>deserializeLODArtifact(bytes,identity)};
        }
        const model=await this.engine.loadGLB(glbInput,{lodCache,
            lodOptions:lodCache?{...lodCache.identity?.parameters}:undefined,signal,name:file.path.split('/').pop(),streaming:nativeStreaming?'auto':false,autoImpostor:false,textureCache:index=>this.textureCache?.(id,'image'+index),forceCompression:file.reimport===true,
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
                return {materialOverrides:overrides.size?overrides:null,autoLOD:!animated&&!forPreview&&this.lodMode!=='off'&&(this.lodMode!=='baked-only'||!!lodCache)};
            }});
        const keys=[],aliases=new Map();
        try{
            if(animated||model.streaming?.primitives){
                // Animated and partitioned models retain native ownership; never flatten animator or skin into a rigid scene.
                model.root.setEnabled(false);
                if(forScene){this.assets.set(id,model);keys.push(id);}
                const item={kind:'model',id,model,keys,aliases,nativeInstance:true};this.loaded.set(id,item);return item;
            }
            for(const [kind,list] of [['mesh',model.meshes],['material',model.materials]])for(const [index,resource] of list.entries()){
                const key=`${id}:${kind}:${index}`;if(kind==='material'&&canonical.has(resource)){aliases.set(key,canonical.get(resource));continue;}if(this.assets.has(key))throw Error('Duplicate imported resource');this.assets.set(key,resource);keys.push(key);
            }
            const document=serializeScene(model.root,{assets:this.assets});document.nodes[0].enabled=true;model.root.setEnabled(false);
            if(forScene){this.assets.set(id,model);keys.push(id);}
            const item={kind:'model',model,document,keys,aliases};this.loaded.set(id,item);return item;
        }catch(error){for(const key of keys)this.assets.delete(key);model.destroy();throw error;}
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
    // Keep direct references from the active scene and surviving history, plus
    // materials borrowed by retained GLB templates.
    releaseUnused(document,history=[]){
        const before=this.loaded.size;
        if(!before)return {before,after:0,released:0};
        const active=referencedAssets(document,{includeBakeSources:false}),retained=new Set(active),borrowed=new Set();
        for(const ids of history)for(const id of ids)retained.add(id);
        for(const id of retained){
            const item=this.loaded.get(id);
            if(item?.kind==='environmentHDR'&&!active.has(id)){
                const environment=item.environment;if(environment.videoSource!==undefined)this.engine.renderer.environment.closeVideo(environment);releaseEnvironmentIBL(environment);releaseEnvironmentSky(this.engine.renderer,environment);
                if(environment.background&&environment.background.status!=='not-required')environment.background={...environment.background,bytes:0,status:'not-required'};
            }
            if(item?.kind==='model')for(const material of item.model.materials)borrowed.add(material);
        }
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
            if(item.kind==='gaussianSplat'){item.destroy();this.assets.delete(id);this.loaded.delete(id);continue;}
            if(item.kind==='environmentHDR'){if(item.environment.videoSource!==undefined)r.environment.closeVideo(item.environment);releaseEnvironmentIBL(item.environment);releaseEnvironmentSky(r,item.environment);this.assets.delete(id);this.loaded.delete(id);continue;}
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
