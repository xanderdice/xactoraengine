import { ProjectResources as RuntimeProjectResources, assetBytes } from '../src/assets/project-resources.js';
export { encodeAsset, decodeAsset, assetBytes, createBuiltinAssets } from '../src/assets/project-resources.js';
export { referencedAssets } from './scenes.js';
import { decodeGLBImage, rasterDimensions, loadRasterTexture } from '../src/assets/glb.js';
import { releaseGLBResources } from '../src/assets/glb-instances.js';
import { instantiateScene, sceneLimits, sceneActantCount } from '../src/engine.js';
import { mergeMaterialDocument, textureMime } from '../src/assets/material-document.js';
import { CooperativeWork } from '../src/core/cooperative-work.js';
import { parseKTX2 } from '../src/gpu/textures.js';
import { JSON_LIMIT } from './projects.js';

export async function readModelDescriptor(resources,id,mesh,signal){
    const file=await resources.read(id,JSON_LIMIT,signal),descriptor=JSON.parse(new TextDecoder().decode(assetBytes(file)));
    if(!(mesh?/\.mesh\.json$/i:/\.animation\.json$/i).test(file.path)||descriptor.version!==1||!Number.isInteger(descriptor.index)||descriptor.index<0||typeof descriptor.source!=='string'||mesh&&!Array.isArray(descriptor.primitives))throw Error('Invalid model descriptor');
    return descriptor;
}
// Editor-only operations extend the same resource ownership; no second cache.
export class ProjectResources extends RuntimeProjectResources {
    async previewTexture(id,{maxEdge=256,maxBytes=Infinity,signal}={}){
        signal?.throwIfAborted();const file=await this.read(id,maxBytes,signal),mime=textureMime(file.path);signal?.throwIfAborted();
        if(!mime||mime==='image/ktx2')throw Error('Expected a supported raster image');
        const bytes=assetBytes(file),work=new CooperativeWork(this.engine),abort=()=>work.abort(signal.reason);
        signal?.addEventListener('abort',abort,{once:true});
        try{
            work.adjustInputBytes(bytes.byteLength);work.check();
            const {width,height}=rasterDimensions(bytes,mime);
            const ratio=Math.min(1,maxEdge/Math.max(width,height)),w=Math.max(1,Math.round(width*ratio)),h=Math.max(1,Math.round(height*ratio));
            // Reserve the estimated full decode as native decoders may allocate it internally.
            // The JS thumbnail path never reads or retains full-resolution RGBA.
            work.reserveDecoded(width*height*4+w*h*4);work.check();
            const bitmap=await createImageBitmap(new Blob([bytes],{type:mime}),{resizeWidth:w,resizeHeight:h,resizeQuality:'high',colorSpaceConversion:'none',premultiplyAlpha:'none'});
            try{
                work.check();if(bitmap.width!==w||bitmap.height!==h)throw Error('Thumbnail resize mismatch');const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;canvas.getContext('2d').drawImage(bitmap,0,0);return {canvas,width,height};
            }finally{bitmap.close();}
        }finally{signal?.removeEventListener('abort',abort);work.releaseInput();work.releaseDecoded();}
    }
    place(item,session,position){
        if(item.kind!=='model')throw Error('Expected a model asset');
        if(item.nativeInstance){
            if(this.assets.get(item.id)!==item.model)throw Error('Animated GLB requires a native model instance registered for scene authoring');
            const clip=item.model.animations[0]?.sourceIndex;
            return session.add(session.root,item.model.root.name,[],{position:item.bakeSource?[0,0,0]:position},{asset:item.id,...(item.bakeSource?{bakeSource:item.bakeSource}:{}),...(clip===undefined?{}:{clip})});
        }
        const maxActants=sceneLimits.maxActants-sceneActantCount(session.root,session.cursor);
        if(item.document.nodes.length>maxActants)throw Error('Scene node limit');
        const document=structuredClone(item.document);document.nodes[0].transform.position=position;
        return instantiateScene(this.engine,document,{assets:this.assets,parent:session.root,maxActants});
    }
    async saveMaterial(id,document,save,session){
        const item=await this.load(id);if(item.kind!=='material')throw Error('Expected material asset');
        // The project service merges this recipe into the authoritative .mat.
        // Do not reread, clone or transfer its immutable GLB provenance.
        const next=mergeMaterialDocument(item.document,document,{includeProvenance:false}),r=this.engine.renderer,replacement=await this.buildMaterial(next,item),{material}=replacement;
        try{await save(next);}catch(error){releaseGLBResources(r,[],[material],[],replacement.owner===item.owner?null:replacement.owner);throw error;}
        this.commitMaterial(id,item,replacement,session);return item;
    }
    async refreshTexture(id,session,{file=null,save=async()=>{}}={}){
        for(const [key,item] of this.loaded)if(item.kind==='environmentHDR'&&(key===id||item.environment.sourceAssets?.includes(id)))throw Error('Environment image is loaded; unload its environment and history before replacing or refreshing it');
        const r=this.engine.renderer,staged=[];
        const source={...(file??await this.read(id)),reimport:true},read=key=>key===id?Promise.resolve(source):this.read(key);
        try{
            for(const [key,item] of this.loaded)if(item.kind==='material'&&Object.values(item.document.maps??{}).includes(id))staged.push([key,item,await this.buildMaterial(item.document,null,read)]);
            if(!staged.length){
                const bytes=assetBytes(source),mime=textureMime(source.path),work=new CooperativeWork(this.engine),owner={};
                if(!mime||!bytes.length)throw Error('Expected a supported texture asset');
                try{work.adjustInputBytes(bytes.byteLength);if(mime==='image/ktx2')parseKTX2(bytes);else if(r.textureManager?.supportsNativeMips?.())await loadRasterTexture(r,bytes,mime,{owner,colorSpace:'srgb',cache:this.textureCache?.(id,'image'),forceCompression:true},work);else await decodeGLBImage(bytes,mime,{work,direct:true,maxBytes:r.resourcePolicy.decodedImportBudget()});work.check();}
                finally{try{await r.device?.queue?.onSubmittedWorkDone?.();}finally{r.textureManager?.releaseOwner(owner);work.releaseInput();work.releaseDecoded();}}
            }
            await save();
            if(staged.length)await r.device?.queue?.onSubmittedWorkDone?.();
        }catch(error){for(const [, ,next] of staged)releaseGLBResources(r,[],[next.material],[],next.owner);throw error;}
        for(const [key,item,next] of staged)this.commitMaterial(key,item,next,session);
        return staged.length;
    }
}
