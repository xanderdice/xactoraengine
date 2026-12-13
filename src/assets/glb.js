import {RGBA_BAND_BYTES,rgbaUploadBandBytes} from './texture-transfer.js';
import {packVertices} from '../gpu/vertex-layout.js';
import {registerGLBSourceActant} from './glb-identity.js';
import {parseGLB,readGLBInput,viewRange,viewBytes,glbViewRanges,accessorViews,withGLBViews,accessor,mirrorTrackX,nodeMatrix,prepareGLBSkinsAsync} from './glb-data.js';
export {parseGLB,viewBytes,accessor,nodeMatrix,prepareGLBSkins,loadGLBAnimationClips} from './glb-data.js';
import {readGLBLightmapPackage} from './glb-lightmap-package.js';
import {validateGLBLightmaps,applyGLBLightmaps,installGLBLightmapLayouts,prepareRegionalGLBLightmaps,matchesGLBLightmapPlacement} from './glb-lightmaps.js';
import {VisualChunkJobs} from '../streaming/chunk-jobs.js';
import {CooperativeWork} from '../core/cooperative-work.js';
import {skinLODBytes} from './skin-lod.js';
import {createGLBInstances,releaseGLBResources} from './glb-instances.js';
import {MorphState} from '../animation/morph.js';
import {packMorph,packMorphSteps} from '../renderer/morph.js';
import {packSkin} from '../renderer/skinning.js';
const LARGE_RASTER_DECODE_BYTES=16*1048576;
const SLOW_RASTER_HANDOFF_BUDGET_RATIO=5;

// Shared embedded texture source and pixel decoder for runtime import and offline bake.
export const materialMapColorSpace=slot=>['texture','emissiveMap','specularColorMap'].includes(slot)?'srgb':'linear';
export const glbTextureUVSupported=info=>(info.texCoord??0)===0&&!info.extensions?.KHR_texture_transform;
export function glbTextureSource(asset,info,{metadataOnly=false}={}){
    if(!glbTextureUVSupported(info))throw Error('GLB requiere TEXCOORD_0 sin transform');
    const t=asset.json.textures?.[info.index],index=t?.extensions?.KHR_texture_basisu?.source??t?.source,im=asset.json.images?.[index];
    if(!im||im.uri)throw Error('GLB imagen externa o inválida');
    if(metadataOnly){viewRange(asset,im.bufferView);return {index,image:im,texture:t};}
    return {index,image:im,texture:t,bytes:viewBytes(asset,im.bufferView)};
}
// The runtime and authoring importer share the same glTF PBR interpretation.
export function glbMaterialRecipe(asset,index,{metadataOnly=false}={}){
    const m=asset.json.materials?.[index]??{},p=m.pbrMetallicRoughness??{};
    const spec=m.extensions?.KHR_materials_specular,sg=m.extensions?.KHR_materials_pbrSpecularGlossiness;
    if(spec&&sg||m.extensions?.KHR_materials_unlit&&(spec||sg))throw Error('Conflicting glTF material workflows');
    const orm=sg?undefined:p.metallicRoughnessTexture;
    const sameAO=m.occlusionTexture&&orm&&m.occlusionTexture.index===orm.index&&(!metadataOnly||glbTextureUVSupported(m.occlusionTexture)&&glbTextureUVSupported(orm));
    if(sameAO&&!metadataOnly)glbTextureSource(asset,m.occlusionTexture,{metadataOnly:!!asset.rangeSource});
    const strength=m.extensions?.KHR_materials_emissive_strength?.emissiveStrength??1,factor=m.emissiveFactor??[0,0,0];
    if(!Number.isFinite(strength)||strength<0||!Array.isArray(factor)||factor.length!==3||!factor.every(x=>Number.isFinite(x)&&x>=0&&x<=1))throw Error('Invalid GLB emissive factor/strength');
    const properties={
        emissiveColor:factor.map(x=>x*strength),
        alphaMode:m.alphaMode??'OPAQUE',
        alphaCutoff:m.alphaCutoff??.5,
        color:sg?(sg.diffuseFactor??[1,1,1,1]):p.baseColorFactor??[1,1,1,1],
        metallic:sg?0:p.metallicFactor??1,
        roughness:sg?1-(sg.glossinessFactor??1):p.roughnessFactor??1,
        unlit:!!m.extensions?.KHR_materials_unlit,
        normalScale:m.normalTexture?.scale??1,
        aoStrength:m.occlusionTexture?m.occlusionTexture.strength??1:0
    };
    const maps={emissiveMap:m.emissiveTexture,texture:sg?sg.diffuseTexture:p.baseColorTexture,normalMap:m.normalTexture,ormMap:orm,aoMap:sameAO?null:m.occlusionTexture};
    if(spec||sg){
        properties.workflow=sg?'specularGlossiness':'metallicRoughness';
        properties.specularFactor=sg?1:spec.specularFactor??1;
        properties.specularColor=(sg?sg.specularFactor:spec.specularColorFactor)??[1,1,1];
        maps.specularMap=spec?.specularTexture;
        maps.specularColorMap=sg?sg.specularGlossinessTexture:spec.specularColorTexture;
    }
    return {properties,maps};
}
// Read dimensions without allocating decoded pixels. PNG/JPEG/WebP are the supported raster sources.
export function rasterDimensions(bytes,mime){
    const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),n=bytes.length;
    let width=0,height=0;
    if(mime==='image/png'&&n>=24&&v.getUint32(0)===0x89504e47&&v.getUint32(4)===0x0d0a1a0a&&v.getUint32(12)===0x49484452){width=v.getUint32(16);height=v.getUint32(20);}
    else if(mime==='image/jpeg'&&n>=4&&v.getUint16(0)===0xffd8){
        for(let i=2;i+3<n;){
            if(bytes[i++]!==255)break;
            while(i<n&&bytes[i]===255)i++;
            const marker=bytes[i++];
            if(marker===0xda||marker===0xd9||i+2>n)break;
            const len=v.getUint16(i);
            if(len<2||i+len>n)break;
            if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)&&len>=8){
                height=v.getUint16(i+3);
                width=v.getUint16(i+5);
                break;
            }
            i+=len;
        }
    }else if(mime==='image/webp'&&n>=25&&v.getUint32(0)===0x52494646&&v.getUint32(8)===0x57454250){
        for(let i=12;i+8<=n;){const type=v.getUint32(i),len=v.getUint32(i+4,true),p=i+8;if(len>n-p)break;
            if(type===0x56503858&&len>=10){width=1+bytes[p+4]+bytes[p+5]*256+bytes[p+6]*65536;height=1+bytes[p+7]+bytes[p+8]*256+bytes[p+9]*65536;break;}
            if(type===0x5650384c&&len>=5&&bytes[p]===47){const b=v.getUint32(p+1,true);width=(b&16383)+1;height=((b>>>14)&16383)+1;break;}
            if(type===0x56503820&&len>=10&&bytes[p+3]===157&&bytes[p+4]===1&&bytes[p+5]===42){
                width=v.getUint16(p+6,true)&16383;
                height=v.getUint16(p+8,true)&16383;
                break;
            }
            i=p+len+(len%2);
        }
    }
    if(!width||!height||!Number.isSafeInteger(width*height*4))throw Error('Unsupported or invalid raster dimensions');
    return {width,height};
}
// Same native pipeline for embedded and extracted project raster assets.
export async function loadRasterTexture(renderer,bytes,mime,options,work){
    const manager=renderer.textureManager;
    if(manager?.supportsNativeMips?.()){
        const {width,height}=rasterDimensions(bytes,mime);
        const decode=(input,type,settings)=>decodeRasterInWorker(renderer,input,type,settings);
        decode.regions=(input,type,settings,consume)=>decodeRasterRegions(renderer,input,type,settings,consume);
        decode.digest=(input,work)=>hashRasterSource(renderer,input,work);
        try{
            if(options.compression!==false&&manager.supportsBC7?.(width,height))return await manager.compressedRasterAsync(width,height,bytes,mime,decode,options,work);
            return await manager.encodedAsync(width,height,bytes,mime,decode,options,work);
        }catch(error){
            if(mime==='image/png'&&!options.forceCompression&&options.cache?.preparePages&&['TEXTURE_PAGED_SOURCE_REQUIRED','TEXTURE_BUDGET'].includes(error.code)){
                work.check();const pages=await options.cache.preparePages(renderer.resourcePolicy.decodedImportBudget(),work.signal);work.check();
                throw Object.assign(Error(`Texture ${width}x${height} preserved in ${pages.columns}x${pages.rows} pages; virtual GPU residency not implemented`),{code:'TEXTURE_VIRTUAL_RESIDENCY_REQUIRED',pages});
            }
            throw error;
        }
    }
    // CPU-only/test renderers retain their existing canonical RGBA path.
    const {width,height,data}=await decodeGLBImage(bytes,mime,{work,direct:true});await work.checkpoint();
    return manager?.rgbaAsync?manager.rgbaAsync(width,height,data,options,work):work.run('textureUpload',()=>renderer.createTexture(width,height,data,options));
}
// Preserve PNG source channels for both linear and sRGB maps; sampling performs sRGB conversion.
// Keep the Canvas fallback on browsers without native RGB frame access.
// Retain native decoder backing only while a single image is being consumed.
// The same pixel path serves full-image callers and the BC7 regional reader.
async function openRaster(bytes,mimeType,{maxBytes=Infinity,direct=false}={}){
    if(direct&&mimeType==='image/png'&&typeof ImageDecoder!=='undefined'&&await ImageDecoder.isTypeSupported(mimeType)){
        const decoder=new ImageDecoder({data:bytes,type:mimeType,colorSpaceConversion:'none'});let frame,keep=false;
        try{
            frame=(await decoder.decode({frameIndex:0})).image;
            const {width,height,x=0,y=0}=frame.visibleRect;
            if(width*height*4>maxBytes)throw Error('GLB decoded image budget exceeded');
            if(['RGBA','RGBX','BGRA','BGRX'].includes(frame.format)){
                keep=true;return {width,height,decoder:'image-decoder',async read(row,rows,scratch){
                    const data=scratch?scratch.subarray(0,width*rows*4):new Uint8Array(width*rows*4),layout=[{offset:0,stride:width*4}];
                    await frame.copyTo(data,{layout,...(row===0&&rows===height?{}:{rect:{x,y:y+row,width,height:rows}})});
                    if(frame.format.startsWith('BG'))for(let i=0;i<data.length;i+=4){const r=data[i];data[i]=data[i+2];data[i+2]=r;}
                    if(frame.format.endsWith('X'))for(let i=3;i<data.length;i+=4)data[i]=255;
                    return data;
                },close(){frame.close();decoder.close();}};
            }
        }finally{if(!keep){frame?.close();decoder.close();}}
    }
    const bitmap=await createImageBitmap(new Blob([bytes],{type:mimeType}),{colorSpaceConversion:'none',premultiplyAlpha:'none'});
    const {width,height}=bitmap;if(width*height*4>maxBytes){bitmap.close();throw Error('GLB decoded image budget exceeded');}
    let canvas,ctx;
    return {width,height,decoder:'canvas',read(row,rows,scratch){
        if(!canvas){
                canvas=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(width,rows):Object.assign(document.createElement('canvas'),{width,height:rows});
                ctx=canvas.getContext('2d',{willReadFrequently:true});
            }
        else if(canvas.height!==rows)canvas.height=rows;
        ctx.globalCompositeOperation='copy';ctx.drawImage(bitmap,0,row,width,rows,0,0,width,rows);
        const data=ctx.getImageData(0,0,width,rows).data;
            if(scratch){
                const out=scratch.subarray(0,data.byteLength);
                out.set(data);
                return out;
            }
            return new Uint8Array(data.buffer,data.byteOffset,data.byteLength);
    },close(){if(canvas){canvas.width=0;canvas.height=0;}bitmap.close();}};
}
export async function decodeGLBImage(bytes,mimeType,{maxBytes=Infinity,work,direct=false}={}){
    const raster=await openRaster(bytes,mimeType,{maxBytes,direct});
    try{
        const {width,height,decoder}=raster;work?.reserveDecoded(width*height*4);
        const data=await (work?work.run('textureReadPixels',()=>raster.read(0,height)):raster.read(0,height));return {width,height,data,decoder};
    }finally{raster.close();}
}
// Worker-local decoder session, owned by the serialized resource job lease.
let rasterSession=null;
// CPU-only asset preparation using the existing bounded resource-worker transport.
// No GPU objects cross threads. A browser does not fall back to blocking decode.
export async function prepareAssetTask(_x,_z,{input,maxBytes}){
    if(input.kind==='sha256'){
        if(!(input.bytes instanceof Uint8Array)||maxBytes<32)throw Error('Invalid raster digest input');
        return crypto.subtle.digest('SHA-256',input.bytes);
    }
    if(input.kind==='raster')return decodeGLBImage(input.bytes,input.mime,{direct:true,maxBytes});
    if(input.kind==='rasterOpen'){
        if(rasterSession)throw Error('Raster session already open');
        rasterSession=await openRaster(input.bytes,input.mime,{direct:true,maxBytes:input.maxBytes});
        return {width:rasterSession.width,height:rasterSession.height};
    }
    if(input.kind==='rasterRead'){
        const {y,rows,scratch}=input,r=rasterSession;
        if(!r||!Number.isInteger(y)||!Number.isInteger(rows)||y<0||rows<1||y+rows>r.height||r.width*rows*4>maxBytes)throw Error('Invalid raster region');
        if(scratch!==undefined&&(!(scratch instanceof Uint8Array)||scratch.byteOffset!==0||scratch.byteLength!==scratch.buffer.byteLength||scratch.byteLength>maxBytes||scratch.byteLength<r.width*rows*4))throw Error('Invalid raster scratch');
        return r.read(y,rows,scratch);
    }
    if(input.kind==='rasterClose'){rasterSession?.close();rasterSession=null;return null;}
    if(input.kind==='packVertices'){const scratch=input.scratch;packVertices(new Float32Array(scratch.buffer),input.stride,scratch,input.count);return scratch;}
    if(input.kind==='geometry'){
        let reserved=0;
        const asset={json:input.json,bin:input.bin,work:{reserveDecoded(n){reserved+=n;if(reserved>input.decodedLimit)throw Error('GLB aggregate decoded budget exceeded');}}};
        const geometry=primitiveGeometry(asset,input.primitive,input.options);
        return {geometry,reserved};
    }
    throw Error('Unknown asset preparation task');
}
async function withAssetWorker(renderer,work,operation,retain=false){
    if(renderer.disposed)throw Error('Asset preparation disposed');
    while(renderer.assetTask){try{await renderer.assetTask;}catch{}work.check();}
    renderer.assetJobs??=new VisualChunkJobs({module:import.meta.url,exportName:'prepareAssetTask',resolve:()=>null,workers:1,maxBytes:renderer.resourcePolicy?.decodedImportBudget()??128*1048576,timeoutMs:120000});
    const jobs=renderer.assetJobs;
    const submit=async(input,transfer,maxBytes)=>{
        work.check();const begin=performance.now(),submitBefore=jobs.stats.submitMs,receiveBefore=jobs.stats.receiveMainMs;
        const rasterRead=input.kind==='rasterRead',rasterOpen=input.kind==='rasterOpen';
        try{
            const dispatch=()=>jobs.submit(0,0,{chunkSize:1,input,transfer,maxBytes,signal:work.signal,traceTiming:rasterRead||rasterOpen});
            // The hash lease starts in a deferred task, outside textureHashStart.
            // Account native Worker construction and postMessage on Main as well.
            const result=await (input.kind==='sha256'?work.run('textureHashDispatch',dispatch):dispatch());work.check();
            const preparation=work.texturePreparation;
            preparation.workerJobs++;preparation.workerMs+=result.workerMs;preparation.transferredBytes+=result.bytes;
            preparation.workerReceiveMaxMs=Math.max(preparation.workerReceiveMaxMs,jobs.stats.receiveMainMs-receiveBefore);
            preparation.workerLifetimePostMessageMaxMs=Math.max(preparation.workerLifetimePostMessageMaxMs,jobs.stats.postMessageMaxMs);
            preparation.workerLifetimeCreateMaxMs=Math.max(preparation.workerLifetimeCreateMaxMs,jobs.stats.createMaxMs);
            if(rasterRead||rasterOpen){
                const endedAt=performance.now(),elapsedMs=endedAt-begin;
                const key=rasterOpen?'slowestRasterOpen':'slowestRasterRead';
                if(!preparation[key]||elapsedMs>preparation[key].elapsedMs)preparation[key]={startedAt:begin,endedAt,elapsedMs,workerMs:result.workerMs,submitMs:jobs.stats.submitMs-submitBefore,receiveMainMs:jobs.stats.receiveMainMs-receiveBefore,bytes:result.bytes,transportTiming:result.transportTiming??null};
                if(rasterRead){
                    // A delayed band can resume a chain of GPU writes and sends in
                    // the message task's microtasks. Give rendering a normal-priority
                    // task boundary after a missed slice, not on every fast band.
                    if(elapsedMs>=work.budgetMs*SLOW_RASTER_HANDOFF_BUDGET_RATIO){
                        preparation.rasterSlowHandoffs++;
                        const start=performance.now();await work.checkpoint(true,true);
                        preparation.rasterHandoffMs+=performance.now()-start;
                    }
                }
            }
            return result.payload;
        }
        catch(error){work.texturePreparation.workerFailures++;throw error;}
        finally{work.texturePreparation.waitMs+=performance.now()-begin;}
    };
    const task=Promise.resolve().then(()=>operation(submit,jobs));renderer.assetTask=task;
    try{return await task;}
    finally{if(renderer.assetTask===task){renderer.assetTask=null;if(!retain){jobs.close();renderer.assetJobs=null;}}}
}
function assetTask(renderer,work,input,transfer,maxBytes,retain=false){return withAssetWorker(renderer,work,submit=>submit(input,transfer,maxBytes),retain);}
// Embedded images are views of the original GLB: transfer an owned copy,
// not its entire backing buffer. Charge it before allocation at each caller.
async function copyRasterInput(bytes,work){
    const copy=work.run('textureSourceAllocate',()=>new Uint8Array(bytes.byteLength));
    for(let offset=0;offset<bytes.byteLength;offset+=RGBA_BAND_BYTES){
        work.run('textureSourceCopy',()=>copy.set(bytes.subarray(offset,offset+RGBA_BAND_BYTES),offset));
        const pending=work.checkpoint(work.sliceMs>=work.budgetMs);if(pending)await pending;
    }
    return copy;
}
async function hashRasterSource(renderer,bytes,work){
    work.check();
    const policy=work.engine.renderer?.resourcePolicy,stats=work.texturePreparation;
    // Preserve cache-hit compatibility when even a temporary copy cannot fit.
    // This is the pre-existing direct native path, not an unbounded reservation.
    const fits=!policy||bytes.byteLength<=policy.streamingSourceBudget(policy.pendingImportBytes);
    if(typeof Worker!=='function'||!fits){
        stats.hashDirectJobs++;
        if(!fits)stats.hashBudgetFallbacks++;
        return work.wait('textureHash',()=>crypto.subtle.digest('SHA-256',bytes));
    }
    work.adjustInputBytes(bytes.byteLength);
    try{
        const copy=await copyRasterInput(bytes,work);
        stats.hashCopyBytes+=copy.byteLength;
        // loadGLB already owns cleanup of retained asset workers. Reuse this
        // worker for the following raster job or cache lookup in that scope.
        const retain=work.engine._activeGLBImports?.has(work)===true;
        const digest=await work.wait('textureHash',()=>assetTask(renderer,work,{kind:'sha256',bytes:copy},[copy.buffer],32,retain));
        work.check();
        if(!(digest instanceof ArrayBuffer)||digest.byteLength!==32)throw Error('Invalid raster worker digest');
        stats.hashWorkerJobs++;
        return digest;
    }finally{work.adjustInputBytes(-bytes.byteLength);}
}
// No full RGBA TypedArray crosses into Main. Native decoder backing is charged
// conservatively; one bounded pixel band is owned until writeTexture copies it.
async function decodeRasterRegions(renderer,bytes,mime,{work,maxBytes=Infinity},consume){
    const {width,height}=rasterDimensions(bytes,mime),size=width*height*4,row=width*4,step=Math.max(1,Math.floor(RGBA_BAND_BYTES/row)),capacity=Math.min(height,step)*row;
    if(size>maxBytes)throw Error('GLB decoded image budget exceeded');
    work.reserveDecoded(size);let inputReserved=false,scratchReserved=false;
    const regions=async(info,read,workerBacked=false)=>{
        if(info.width!==width||info.height!==height)throw Error('Decoded texture dimensions differ from source');
        // Canvas getImageData cannot accept caller memory. Account for its one
        // temporary band in addition to the reusable transferable scratch.
        work.reserveDecoded(capacity*2);scratchReserved=true;
        let scratch=new Uint8Array(capacity);
        work.textureTransfers.rasterScratchBytes=Math.max(work.textureTransfers.rasterScratchBytes,capacity);
        for(let y=0;y<height;y+=step){
            const rows=Math.min(step,height-y),n=rows*row;
            const data=await work.wait('textureRasterBandRead',()=>read(y,rows,scratch));work.check();
            if(!(data instanceof Uint8Array)||data.byteLength!==n||data.byteOffset!==0||data.buffer.byteLength!==capacity)throw Error('Invalid raster worker band');
            scratch=data.byteLength===capacity?data:new Uint8Array(data.buffer);work.textureTransfers.rasterScratchReads++;
            await consume(data,y,rows);
            // The next Worker message already crosses a task boundary. Keep
            // the CPU slice guard, and keep explicit yielding for direct reads.
            const pending=work.checkpoint(!workerBacked||work.sliceMs>=work.budgetMs,true);if(pending)await pending;
        }
    };
    try{
        if(typeof Worker!=='function'){
            const raster=await work.wait('textureRasterDecode',()=>openRaster(bytes,mime,{direct:true,maxBytes}));
            try{await regions(raster,(y,rows,scratch)=>raster.read(y,rows,scratch));}finally{raster.close();}return;
        }
        work.adjustInputBytes(bytes.byteLength);inputReserved=true;
        const copy=await copyRasterInput(bytes,work);
        await withAssetWorker(renderer,work,async submit=>{
            // Native decode may be lazy until the first pixel read. Give the
            // visible UI a normal task boundary before both expensive starts.
            // Do not repeatedly decode cropped copies of the compressed input.
            const constrained=size>=LARGE_RASTER_DECODE_BYTES&&rgbaUploadBandBytes(renderer.resourcePolicy?.plan?.memoryHint??undefined)<RGBA_BAND_BYTES;
            if(constrained)await work.checkpoint(true,true);
            const info=await work.wait('textureRasterDecode',()=>submit({kind:'rasterOpen',bytes:copy,mime,maxBytes},[copy.buffer],1));
            if(constrained)await work.checkpoint(true,true);
            await regions(info,(y,rows,scratch)=>submit({kind:'rasterRead',y,rows,scratch},[scratch.buffer],capacity),true);
            await submit({kind:'rasterClose'},[],1);
        });
    }finally{if(inputReserved)work.adjustInputBytes(-bytes.byteLength);if(scratchReserved)work.releaseDecoded(capacity*2);work.releaseDecoded(size);}
}
async function decodeRasterInWorker(renderer,bytes,mime,{work,maxBytes=Infinity,direct=true}){
    if(typeof Worker!=='function')return decodeGLBImage(bytes,mime,{work,maxBytes,direct});
    const {width,height}=rasterDimensions(bytes,mime),size=width*height*4;
    if(size>maxBytes)throw Error('GLB decoded image budget exceeded');
    work.reserveDecoded(size);let inputReserved=false;
    try{
        work.adjustInputBytes(bytes.byteLength);inputReserved=true;
        const copy=await copyRasterInput(bytes,work),result=await assetTask(renderer,work,{kind:'raster',bytes:copy,mime},[copy.buffer],size);
        if(result.width!==width||result.height!==height||result.data?.byteLength!==size)throw Error('Invalid raster worker result');
        return result;
    }catch(error){work.releaseDecoded(size);throw error;}
    finally{if(inputReserved)work.adjustInputBytes(-bytes.byteLength);}
}
function geometryAccessorIndices(p,options){
    const indices=[p.attributes?.POSITION,p.attributes?.NORMAL,p.attributes?.TEXCOORD_0,p.indices];
    if(options.lightmapUV2&&!options.skinned&&!p.targets?.length)indices.push(p.attributes?.TEXCOORD_1);
    return indices;
}
function geometryOnMain(asset,p,options,work){
    return withGLBViews(asset,accessorViews(asset,geometryAccessorIndices(p,options)),work,()=>{
        const before=work.decodedReserved,g=work.run('geometry',()=>primitiveGeometry(asset,p,options));
        const retained=g.vertices.byteLength+g.indices.byteLength+(g.uv2?.byteLength??0);
        work.releaseDecoded(work.decodedReserved-before-retained);return g;
    });
}
// Transfer only the buffer views needed by this primitive. The original GLB
// stays with its caller and the worker runs the canonical geometry algorithm.
async function geometryInWorker(renderer,asset,p,options,work){
    if(typeof Worker!=='function')return geometryOnMain(asset,p,options,work);
    const indices=geometryAccessorIndices(p,options);
    const accessors={},views={};let decoded=0,viewSourceBytes=0;
    const sizes={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};
    for(const index of indices){
        if(index===undefined)continue;
        const a=asset.json.accessors?.[index],n=sizes[a?.type];
        if(!a||!n||!Number.isSafeInteger(a.count)||a.count<1||a.count*n>16777216)throw Error('GLB accessor no soportado');
        decoded+=a.count*n*4;accessors[index]=a;
    }
    const {ranges,bytes:sourceBytes}=glbViewRanges(asset,accessorViews(asset,indices));
    for(const range of ranges)for(const [v,start] of range.views){
        views[v]={...asset.json.bufferViews[v],byteOffset:range.offset+start-range.start};viewSourceBytes+=views[v].byteLength;
    }
    const n=asset.json.accessors?.[p.attributes?.POSITION]?.count;if(!n)throw Error('GLB POSITION inválido');
    const ix=p.indices===undefined?n:asset.json.accessors[p.indices].count;
    decoded+=n*32+(p.indices===undefined?n*4:0)+(n<=65536?ix*2:0);
    // Do not allocate a transferable copy while another asset owns the lease.
    return withAssetWorker(renderer,work,async (submit,jobs)=>{
        work.reserveDecoded(decoded);let inputReserved=false;
        try{
            work.adjustInputBytes(sourceBytes);inputReserved=true;
            // Start the existing leased worker before allocating/copying geometry.
            // Creation remains measured inside the cold import, never hidden by prewarming.
            work.run('geometryWorkerPrepare',()=>jobs.prepare());
            work.texturePreparation.workerLifetimeCreateMaxMs=Math.max(work.texturePreparation.workerLifetimeCreateMaxMs,jobs.stats.createMaxMs);
            const handoff=work.checkpoint(work.sliceMs>=work.budgetMs,true);
            if(handoff)await handoff;
            let bin;
            const preparation=work.geometryPreparation;
            preparation.sourceBytes+=sourceBytes;preparation.viewBytes+=viewSourceBytes;
            if(asset.rangeSource instanceof Blob){
                // Blob parts reference immutable file ranges; the resulting owned
                // ArrayBuffer goes straight to the worker, without a Main copy.
                const parts=ranges.map(range=>asset.rangeSource.slice(asset.binOffset+range.start,asset.binOffset+range.end));
                bin=new Uint8Array(await work.wait('geometrySourceRangeRead',()=>new Blob(parts).arrayBuffer()));work.check();
                if(bin.byteLength!==sourceBytes)throw Error('GLB geometry range truncated');
                preparation.rangeReadBytes=(preparation.rangeReadBytes??0)+sourceBytes;
            }else if(asset.rangeSource){
                bin=work.run('geometrySourceAllocate',()=>new Uint8Array(sourceBytes));
                for(const range of ranges){
                    await work.wait('geometrySourceRangeRead',()=>asset.rangeSource.read(asset.binOffset+range.start,asset.binOffset+range.end,bin.subarray(range.offset,range.offset+range.end-range.start)));work.check();
                }
                preparation.rangeReadBytes=(preparation.rangeReadBytes??0)+sourceBytes;
            }else{
                bin=work.run('geometrySourceAllocate',()=>new Uint8Array(sourceBytes));
                let band=131072,fast=0;
                for(const range of ranges)for(let offset=range.start;offset<range.end;){
                    const end=Math.min(range.end,offset+band);
                    work.run('geometrySourceCopy',()=>bin.set(asset.bin.subarray(offset,end),range.offset+offset-range.start));
                    const ms=work.lastOperation.ms,bytes=end-offset;offset=end;
                    preparation.copiedBytes+=bytes;preparation.maxCopyBytes=Math.max(preparation.maxCopyBytes,bytes);
                    if(ms>work.budgetMs&&band>32768){band/=2;fast=0;preparation.reductions++;}
                    else if(ms<work.budgetMs/4){if(++fast===4&&band<262144){band*=2;fast=0;preparation.growths++;}}
                    else fast=0;
                    const pending=work.checkpoint(work.sliceMs>=work.budgetMs,true);
                    if(pending)await pending;
                }
            }
            const result=await work.wait('geometryWorker',()=>submit({kind:'geometry',json:{accessors,bufferViews:views,buffers:[{byteLength:sourceBytes}]},bin,primitive:p,options,decodedLimit:decoded},[bin.buffer],decoded));
            if(!Number.isSafeInteger(result.reserved)||result.reserved>decoded||!(result.geometry.vertices instanceof Float32Array)||!(result.geometry.indices instanceof Uint16Array||result.geometry.indices instanceof Uint32Array))throw Error('Invalid geometry worker result');
            const g=result.geometry,retained=g.vertices.byteLength+g.indices.byteLength+(g.uv2?.byteLength??0);
            if(result.reserved<retained)throw Error('Invalid geometry worker reservation');
            preparation.decodedAllocationBytes+=result.reserved;preparation.decodedAvoidedBytes+=decoded-result.reserved;
            work.releaseDecoded(decoded-retained);return g;
        }catch(error){work.releaseDecoded(decoded);throw error;}
        finally{if(inputReserved)work.adjustInputBytes(-sourceBytes);}
    },true);
}
export function primitiveGeometry(asset,p,{skinned=false,allowMorphFallback=false,lightmapUV2=false}={}){
    if((p.mode??4)!==4||(!allowMorphFallback&&p.targets?.length)||(!skinned&&(p.attributes?.JOINTS_0!==undefined||p.attributes?.WEIGHTS_0!==undefined)))throw Error('GLB: triángulos sin morph targets; skin requiere nodo con skin');
    const readOnly={borrowFloat32:true,borrowStridedFloat32:true};
    const pos=accessor(asset,p.attributes?.POSITION,readOnly),normal=p.attributes.NORMAL===undefined?null:accessor(asset,p.attributes.NORMAL,readOnly),uv=p.attributes.TEXCOORD_0===undefined?null:accessor(asset,p.attributes.TEXCOORD_0,readOnly);
    if(pos.size!==3||pos.componentType!==5126||(normal&&(normal.size!==3||normal.count!==pos.count))||(uv&&(uv.size!==2||uv.count!==pos.count)))throw Error('GLB atributos incompatibles');
    const indexAccessor=p.indices===undefined?null:accessor(asset,p.indices,{borrowIndices:true});
    if(indexAccessor&&(indexAccessor.size!==1||![5121,5123,5125].includes(indexAccessor.componentType)))throw Error('GLB tipo de índice inválido');
    if(!indexAccessor)asset.work?.reserveDecoded(pos.count*4);
    const sourceIndices=indexAccessor?.data??Uint32Array.from({length:pos.count},(_,i)=>i);
    if((!indexAccessor?.borrowed&&!(sourceIndices instanceof Uint32Array))||sourceIndices.length%3)throw Error('GLB índices inválidos');
    let ix=sourceIndices;
    if(indexAccessor?.borrowed){
        const Type=pos.count<=65536?Uint16Array:Uint32Array;
        asset.work?.reserveDecoded(sourceIndices.length*Type.BYTES_PER_ELEMENT);
        ix=new Type(sourceIndices.length);
        for(let i=0;i<ix.length;i+=3){
            const a=sourceIndices[i],b=sourceIndices[i+1],c=sourceIndices[i+2];
            if(a>=pos.count||b>=pos.count||c>=pos.count)throw Error('GLB índices inválidos');
            ix[i]=a;ix[i+1]=c;ix[i+2]=b;
        }
    }else if(ix.some(i=>i>=pos.count))throw Error('GLB índices inválidos');
    asset.work?.reserveDecoded(pos.count*32);
    const vertices=new Float32Array(pos.count*8),ps=pos.stride??3,ns=normal?.stride??3,us=uv?.stride??2;let radius=0;
    for(let i=0;i<pos.count;i++){
        const j=i*ps,k=i*8,n=i*ns,t=i*us,x=-pos.data[j],y=pos.data[j+1],z=pos.data[j+2];
        if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z))throw Error('GLB posición inválida');
        vertices[k]=x;vertices[k+1]=y;vertices[k+2]=z;
        radius=Math.max(radius,Math.hypot(x,y,z));
        if(normal){vertices[k+3]=-normal.data[n];vertices[k+4]=normal.data[n+1];vertices[k+5]=normal.data[n+2];}
        if(uv){vertices[k+6]=uv.data[t];vertices[k+7]=uv.data[t+1];}
    }
    if(!indexAccessor?.borrowed)for(let i=0;i<ix.length;i+=3){const b=ix[i+1];ix[i+1]=ix[i+2];ix[i+2]=b;}
    if(!normal){
        for(let i=0;i<ix.length;i+=3){
            const a=ix[i]*8,b=ix[i+1]*8,c=ix[i+2]*8,x=vertices[b]-vertices[a],y=vertices[b+1]-vertices[a+1],z=vertices[b+2]-vertices[a+2],u=vertices[c]-vertices[a],v=vertices[c+1]-vertices[a+1],w=vertices[c+2]-vertices[a+2];
            const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u;
            for(let j=i;j<i+3;j++){
                const k=ix[j]*8;
                vertices[k+3]+=nx;
                vertices[k+4]+=ny;
                vertices[k+5]+=nz;
            }
        }
        for(let i=0;i<vertices.length;i+=8){
            const n=Math.hypot(vertices[i+3],vertices[i+4],vertices[i+5]);
            if(n){
                for(let k=3;k<6;k++)vertices[i+k]/=n;
            }else vertices[i+4]=1;
        }
    }
    let uv2;
    if(lightmapUV2&&!skinned&&!p.targets?.length&&p.attributes.TEXCOORD_1!==undefined){
        const a=accessor(asset,p.attributes.TEXCOORD_1);
        if(a.size!==2||a.count!==pos.count||!(a.componentType===5126&&!a.normalized||[5121,5123].includes(a.componentType)&&a.normalized)||!a.data.every(Number.isFinite))throw Error('GLB TEXCOORD_1 inválido');
        uv2=a.data;
    }
    if(pos.count<=65536&&!(ix instanceof Uint16Array)){asset.work?.reserveDecoded(ix.length*2);ix=new Uint16Array(ix);}
    return {vertices,indices:ix,radius,...(uv2?{uv2}:{})};
}
function morphTarget(asset,t,n){
    const decode=key=>{
        if(t[key]===undefined)return null;
        const a=accessor(asset,t[key]);
        if(a.size!==3||a.count!==n||a.componentType!==5126||a.normalized||!a.data.every(Number.isFinite))throw Error('GLB morph accessor inválido');
        return mirrorTrackX(a.data,3);
    };
    return {position:decode('POSITION'),normal:decode('NORMAL')};
}
export function morphPrimitive(asset,p,geometry,options){const n=geometry.vertices.length/8;return packMorph(n,p.targets.map(t=>morphTarget(asset,t,n)),options);}
export async function morphPrimitiveAsync(asset,p,geometry,options,work){
    const n=geometry.vertices.length/8,targets=[],before=work.decodedReserved;
    for(const t of p.targets){
        targets.push(await withGLBViews(asset,accessorViews(asset,[t.POSITION,t.NORMAL]),work,()=>work.run('morphDecode',()=>morphTarget(asset,t,n))));
        const pending=work.checkpoint();
        if(pending)await pending;
    }
    const packed=await work.iterate('morphPack',packMorphSteps(n,targets,{...options,reserve:bytes=>work.reserveDecoded(bytes)}));
    work.releaseDecoded(work.decodedReserved-before-packed.data.byteLength-packed.radii.byteLength);
    return packed;
}
export function skinPrimitive(asset,p,geometry,rig){
    const a=p.attributes??{};
    if(a.JOINTS_1!==undefined||a.WEIGHTS_1!==undefined)throw Error('GLB skin admite cuatro influencias');
    const joints=accessor(asset,a.JOINTS_0),weights=accessor(asset,a.WEIGHTS_0),count=geometry.vertices.length/8;
    if(joints.size!==4||weights.size!==4||joints.count!==count||weights.count!==count||![5121,5123].includes(joints.componentType)||joints.normalized||!(weights.componentType===5126&&!weights.normalized||[5121,5123].includes(weights.componentType)&&weights.normalized))throw Error('GLB skin attributes inválidos');
    asset.work?.reserveDecoded(joints.data.length);
    const remapped=Uint8Array.from(joints.data,i=>{
        if(!Number.isInteger(i)||i<0||i>=rig.remap.length)throw Error('GLB joint index inválido');
        return rig.remap[i];
    });
    packSkin(geometry,remapped,weights.data,rig.skeleton,{validateOnly:true});
    asset.work?.releaseDecoded(joints.data.byteLength);
    return {joints:remapped,weights:weights.data};
}
export async function loadGLB(engine,input,options={}){
    const work=new CooperativeWork(engine);let model,success=false;const signal=options.signal,abort=()=>work.abort(signal.reason);
    if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});engine._activeGLBImports?.add(work);
    try{const pending=importGLB(engine,input,options,work);input=null;model=await pending;success=true;return model;}
    finally{
        const r=engine.renderer;
        if(r&&!r.assetTask){
            r.assetJobs?.close();
            r.assetJobs=null;
        }
        work.releaseInput();
        work.releaseDecoded();
        signal?.removeEventListener('abort',abort);
        engine._activeGLBImports?.delete(work);
        const report={...work.report(),success};
        engine.lastGLBImport=report;
        if(model)model.importPerformance=report;
    }
}
async function importGLB(engine,input,{
    autoLOD=true,
    autoImpostor=true,
    lodOptions={},
    name='GLB model',
    strict=false,
    sharePose=true,
    animatedLOD,
    skinLODOptions={},
    streaming='auto',
    streamingOptions={},
    lightmapUV2=false,
    bakedLightmaps=null,
    specularAA=undefined,
    weatherExposure=0,
    materialOverrides=null,
    prepareImport=null,
    textureCache=null,
    forceCompression=false,
    maxInputBytes=engine.renderer.resourcePolicy?.streamingSourceBudget()??64*1048576
}={},work){
    let {inputBytes,asset}=await readGLBInput(input,maxInputBytes,work,!bakedLightmaps);
    input=null;
    const j=asset.json,r=engine.renderer,meshCache=new Map(),materials=new Map(),images=new Map(),textureOwner={},bakeOwner=bakedLightmaps?{}:null,warnings=[],impostorActants=[],streamed=new Map();
    // Trusted authoring callers resolve borrowed materials from the admitted JSON.
    // Keep the source reservation and cancellation alive across this preparation.
    if(prepareImport!==null){
        if(typeof prepareImport!=='function'||materialOverrides!==null||bakedLightmaps||autoImpostor)throw Error('Invalid GLB import preparation');
        await work.checkpoint();
        const prepared=await prepareImport(j,work.signal);work.check();
        if(!prepared||typeof prepared.autoLOD!=='boolean'||!(prepared.materialOverrides===null||prepared.materialOverrides instanceof Map))throw Error('Invalid GLB import preparation result');
        ({materialOverrides,autoLOD}=prepared);
    }
    if(materialOverrides&&(!(materialOverrides instanceof Map)||bakedLightmaps||autoImpostor))throw Error('Material overrides require an unbaked import without automatic impostors');
    if(animatedLOD===undefined)animatedLOD=autoLOD;
    const borrowed=materialOverrides?new Set(materialOverrides.values()):null;
    const ownedMaterials=()=>borrowed?[...materials.values()].filter(m=>!borrowed.has(m)):materials.values();
    asset.work=work;
    await work.checkpoint();
    const scene=j.scenes?.[j.scene??0];
    if(!scene)throw Error('GLB sin escena');
    const prepared=await prepareGLBSkinsAsync(asset,scene,{strict,releaseRawTracks:true},work);
    const {rigs,order,animations,compatibility,morphNodes}=work.run('rigMetadata',()=>{
        // TRS import arrays were released clip by clip. Morph nodes retain
        // their original tracks; model metadata needs neither list.
        prepared.animations=prepared.animations.map(({name,duration,sourceIndex})=>({name,duration,sourceIndex}));
        work.input.animationRawTrackBytesReleased=prepared.rawTrackBytesReleased;
        work.input.animationCompiledClipBytes=[...new Set(prepared.rigs.values())].reduce((n,rig)=>n+rig.clips.reduce((sum,clip)=>sum+clip.byteLength,0),0);
        return prepared;
    }),geometries=new Map(),skinData=new Map(),skinAssets=new Map(),skinMeshes=new Set(),actors=new Map(),morphData=new Map(),morphStates=new Map();
    await work.checkpoint();
    let bake=null,regional=null;
    const regionalRequested=streaming!==false&&streamingOptions.lightmaps===true&&!!engine.staticStreaming?.procedural;
    const bakeActants=bakedLightmaps?new Map():null;
    if(bakedLightmaps)try{
        bake=await validateGLBLightmaps(inputBytes,asset,order,await readGLBLightmapPackage(bakedLightmaps,work),r,regionalRequested);
        work.check();
    }catch(error){
        work.check();
        warnings.push('GLB lightmap fallback: '+error.message);
    }
    inputBytes=null; // The BIN view is now the sole importer-owned source reference.
    // Validate every used primitive before allocating GPU resources.
    for(const i of order){
        const node=j.nodes[i];
        if(node.mesh===undefined)continue;
        const primitives=j.meshes?.[node.mesh]?.primitives;
        if(!primitives)throw Error('GLB mesh inválida');
        for(let k=0;k<primitives.length;k++){
            const p=primitives[k],key=`${node.mesh}:${k}`,skinned=node.skin!==undefined;
            if(!geometries.has(key)){
                if(p.attributes.TANGENT!==undefined)compatibility.authoredTangentPrimitives++;
                if(p.targets?.length){
                    compatibility.morphPrimitives++;
                    compatibility.morphTargets+=p.targets.length;
                    compatibility.morphTangentTargets+=p.targets.filter(t=>t.TANGENT!==undefined).length;
                }
                geometries.set(key,await geometryInWorker(r,asset,p,{skinned,allowMorphFallback:true,lightmapUV2:lightmapUV2||bake?.meshKeys.has(key)},work));
            }
            if(p.targets?.length&&!morphData.has(key))morphData.set(key,await morphPrimitiveAsync(asset,p,geometries.get(key),{maxBytes:Math.min(r.device?.limits.maxStorageBufferBindingSize??134217728,r.device?.limits.maxBufferSize??134217728)},work));
            if(skinned){
                const sk=`${node.skin}:${key}`;
                if(!skinData.has(sk))skinData.set(sk,await withGLBViews(asset,accessorViews(asset,[p.attributes.JOINTS_0,p.attributes.WEIGHTS_0]),work,()=>work.run('skin',()=>skinPrimitive(asset,p,geometries.get(key),rigs.get(node.skin)))));
            }else if(p.attributes.JOINTS_0!==undefined||p.attributes.WEIGHTS_0!==undefined)throw Error('GLB skin attributes sin skin');
            await work.checkpoint();
        }
    }
    if(bake?.layouts.size)try{
        work.run('lightmapLayouts',()=>installGLBLightmapLayouts(bake,geometries,r));
    }catch(error){
        work.check();
        bake=null;
        warnings.push('GLB lightmap fallback: '+error.message);
    }
    if(compatibility.authoredTangentPrimitives)warnings.push(`Tangentes GLB explícitas omitidas: ${compatibility.authoredTangentPrimitives}; el motor deriva tangentes de posición/UV`);
    if(compatibility.morphTangentTargets)warnings.push(`Morph tangents omitidos: ${compatibility.morphTangentTargets}; el motor deriva tangentes de posición/UV`);
    if(compatibility.ignoredMorphChannels)warnings.push(`Canales de morph omitidos: ${compatibility.ignoredMorphChannels}`);
    if(compatibility.ignoredNodeChannels)warnings.push(`Canales TRS fuera del esqueleto omitidos: ${compatibility.ignoredNodeChannels}`);
    if(compatibility.frozenRigidMeshes)warnings.push(`Mallas rígidas animadas conservadas en pose base: ${compatibility.frozenRigidMeshes}`);
    if(compatibility.omittedClips)warnings.push(`Clips sin canales esqueléticos compatibles omitidos: ${compatibility.omittedClips}`);
    if(rigs.size&&!r.skinning)throw Error('GLB skin requiere GPU Skinning');
    async function texture(info,colorSpace,normal=false){
        if(!info)return undefined;
        const {texture:t,index,image:im}=glbTextureSource(asset,info,{metadataOnly:true}),key=`${index}:${colorSpace}:${normal}`;
        if(images.has(key))return images.get(key);
        const handle=await withGLBViews(asset,[im.bufferView],work,async()=>{
            const bytes=viewBytes(asset,im.bufferView);
            if(im.mimeType==='image/ktx2'){
                await work.checkpoint();const handle=await r.loadKTX2(bytes,{colorSpace,owner:textureOwner});work.check();return handle;
            }
            return loadRasterTexture(r,bytes,im.mimeType,{colorSpace,normal,owner:textureOwner,cache:textureCache?.(index),forceCompression},work);
        });
        if(t.sampler!==undefined)warnings.push('Sampler GLB usa filtrado y wrap global del motor');images.set(key,handle);return handle;}
    async function material(index){
        if(materials.has(index))return materials.get(index);
        if(materialOverrides?.has(index)){
            const mat=materialOverrides.get(index);
            if(!r.materials.has(mat))throw Error('Invalid borrowed GLB material');
            materials.set(index,mat);
            return mat;
        }
        const {properties,maps}=glbMaterialRecipe(asset,index);
        const config={textureStreaming:true,specularAA,weatherExposure,...properties};
        for(const [slot,info] of Object.entries(maps))config[slot]=info===null?null:await texture(info,materialMapColorSpace(slot),slot==='normalMap');
        await work.checkpoint();const mat=work.run('material',()=>r.createMaterial(config));materials.set(index,mat);return mat;}
    // Auto-classify only fully static imports. Skins, morphs, animated hierarchies,
    // and blended primitives retain their established render path.
    const manager=engine.staticStreaming,eligible=manager&&streaming!==false&&!(j.animations?.length)&&!rigs.size;
    const root=engine.createActant(name),visited=new Set();registerGLBSourceActant(root,root,'root');root.setEnabled(false);
    // The caller may limit an import further; it cannot bypass the shared admission budget.
    let explicitRemaining=skinLODOptions.maxBytes??Infinity;
    function uploadSkin(geometry,d,skeleton,morph,stage){
        // The packed influence buffer exists only until writeBuffer consumes it.
        const bytes=geometry.vertices.length/8*20+skeleton.jointCount;
        work.reserveDecoded(bytes);
        try{return work.run(stage,()=>r.skinning.createAsset(geometry,d.joints,d.weights,skeleton,morph));}
        finally{work.releaseDecoded(bytes);}
    }
    async function buildSkinLOD(a,geometry,d,morph){
        const diagnostic=a.lodDiagnostic={baseTriangles:a.indexCount/3,requestedRatios:skinLODOptions.ratios??[.5,.2,.05],candidateTriangles:[],generatedTriangles:[],residentBytes:0,reason:null};
        if(!animatedLOD||!sharePose||!r.lodJobs){diagnostic.reason='disabled';return;}
        if(explicitRemaining<=0){diagnostic.reason='budget';return;}
        if(geometry.indices.length/3<(skinLODOptions.minTriangles??128)){diagnostic.reason='smallMesh';return;}
        const policy=r.resourcePolicy, estimate=(a.vertex.size+a.index.size+a.influence.size+(a.morphBuffer?.size??0))*Math.min(3,skinLODOptions.ratios?.length??3);
        let reservation;
        try{reservation=policy?.reserveLOD(estimate,explicitRemaining);if(policy&&!reservation){diagnostic.reason='budget';return;}
            const levels=await r.lodJobs.generateSkin(geometry,d.joints,d.weights,morph??null,{...skinLODOptions,maxBytes:reservation?.remaining??Math.min(estimate,explicitRemaining)});
            Object.assign(diagnostic,levels.diagnostics??{candidateTriangles:levels.map(l=>l.geometry.indices.length/3),reason:'unknown'});diagnostic.generatedTriangles=[];
            for(const l of levels){
                if(r.disposed){
                    diagnostic.reason='disposed';
                    break;
                }
                const bytes=skinLODBytes(l)+(4-l.geometry.indices.byteLength%4)%4;
                if(bytes>explicitRemaining||reservation&&!reservation.canFit(bytes)){
                    diagnostic.reason='budget';
                    break;
                }
                await work.checkpoint();
                const child=work.run('skinLODUpload',()=>r.skinning.createAsset(l.geometry,l.joints,l.weights,a.skeleton,l.morph));
                child.lodErrorRatio=l.geometry.lodErrorRatio;
                try{
                    reservation?.commit([child.vertex,child.index,child.influence,child.morphBuffer]);
                    r.skinning.addLOD(a,child);
                }catch(error){
                    r.skinning.releaseAsset(child);
                    throw error;
                }
                explicitRemaining-=bytes;
                diagnostic.generatedTriangles.push(child.indexCount/3);
                diagnostic.residentBytes+=child.vertex.size+child.index.size+child.influence.size+(child.morphBuffer?.size??0);
            }
        }
        catch(error){diagnostic.reason='error';warnings.push(`Skin LOD conserva niveles válidos: ${error.message}`);}finally{reservation?.close();}}

    async function createRigidMesh(geometry,consumeGeometry=false){
        const options={autoLOD,lodOptions,consumeGeometry};
        if(typeof Worker==='function')options.packChunk=async(scratch,stride,count)=>{
            const size=scratch.byteLength,result=await assetTask(r,work,{kind:'packVertices',scratch,stride,count},[scratch.buffer],size,true);
            if(!(result instanceof Uint8Array)||result.byteLength!==size)throw Error('Invalid packed vertex worker result');return result;
        };
        await work.checkpoint();return r.createMeshAsync?await r.createMeshAsync(geometry,options,work):work.run('meshUpload',()=>r.createMesh(geometry,options));
    }
    async function visit(index,parent){
        await work.checkpoint();
        if(visited.has(index)||!j.nodes?.[index])throw Error('GLB nodo inválido/cíclico');
        visited.add(index);
        const node=j.nodes[index],e=work.run('actant',()=>{
            const e=engine.createActant(node.name??`Node ${index}`);
            parent.addChild(e);
            registerGLBSourceActant(root,e,`node:${index}`);
            e.transform.setLocalMatrix(nodeMatrix(node));
            return e;
        });
        if(node.mesh!==undefined){
            const primitives=j.meshes[node.mesh].primitives;
            let owner=e;
            const morphInfo=morphNodes.get(index),rigKey=node.skin??morphInfo?.key;
            let morphState=null;
            if(rigKey!==undefined){
                let actor=actors.get(rigKey);
                if(!actor){
                    const rig=rigs.get(rigKey);
                    actor=engine.createActant(`Skin ${rigKey}`);
                    (node.skin!==undefined?root:e).addChild(actor);
                    registerGLBSourceActant(root,actor,typeof rigKey==='number'?`skin:${rigKey}`:rigKey);
                    actor.addComponent('animator',{skeleton:rig.skeleton,clip:rig.clips[0]??null,loop:true,_renderOnly:true});
                    actors.set(rigKey,actor);
                }
                owner=actor;
                if(morphInfo){
                    morphState=new MorphState(morphInfo.defaults,morphInfo.names,morphInfo.tracks);
                    morphStates.set(index,morphState);
                }
            }
        for(let i=0;i<primitives.length;i++){const key=`${node.mesh}:${i}`,geometry=geometries.get(key),mat=await material(primitives[i].material);let mesh;
        if(regional?.assets.has(key)){
            const child=engine.createActant(`Primitive ${i}`);
                    owner.addChild(child);
                    registerGLBSourceActant(root,child,`primitive:${index}:${i}`);
                    const claim=regional.claims.get(index+':'+i);
            child._streamAsset={asset:regional.assets.get(key),config:{material:mat,...(claim?{lightmap:claim}:{})}};
            if(claim)bakeActants.set(index+':'+i,child);continue;
        }
        if(eligible&&!geometry?.uv2&&(j.materials?.[primitives[i].material]?.alphaMode??'OPAQUE')==='OPAQUE'&&(!materialOverrides?.has(primitives[i].material)||mat.alphaMode==='opaque')){
            if(!streamed.has(key)){
                let result;
                const vertexBytes=geometry.vertices.byteLength,indexBytes=geometry.indices.byteLength;
                try{
                    result=await manager.prepare(geometry,streamingOptions,work.signal);
                }catch(error){
                    work.check();
                    if(manager.closed)throw error;
                    warnings.push('Static partition fallback: '+String(error.message??error));
                    // Partition reads immutable geometry, but a failed transfer may
                    // have detached its buffers. Reopen the original views only then.
                    if(geometry.vertices.byteLength===vertexBytes&&geometry.indices.byteLength===indexBytes)result={geometry};
                    else{
                        geometries.delete(key);geometry.vertices=null;geometry.indices=null;work.releaseDecoded(vertexBytes+indexBytes);
                        result={geometry:await geometryOnMain(asset,primitives[i],{allowMorphFallback:true},work)};
                    }
                }
                streamed.set(key,result.asset??null);if(result.asset)geometries.delete(key);else geometries.set(key,result.geometry);
            }
            const pageAsset=streamed.get(key);
                    if(pageAsset){
                        const child=engine.createActant(`Primitive ${i}`);
                        owner.addChild(child);
                        registerGLBSourceActant(root,child,`primitive:${index}:${i}`);
                        child._streamAsset={asset:pageAsset,config:{material:mat}};
                        continue;
                    }
        }
        const residentGeometry=geometries.get(key);
                if(rigKey!==undefined){
                    const sk=`${node.skin??'morph'}:${key}`;
                    let a=skinAssets.get(sk);
                    if(!a){
                        let d=skinData.get(sk);
                        if(!d){
                            const n=geometry.vertices.length/8;
                            work.reserveDecoded(n*20);
                            d={joints:new Uint8Array(n*4),weights:new Float32Array(n*4)};
                            for(let k=0;k<n;k++)d.weights[k*4]=1;
                        }
                        await work.checkpoint();
                        a=uploadSkin(geometry,d,rigs.get(rigKey).skeleton,morphData.get(key),'skinUpload');
                        skinAssets.set(sk,a);
                        await buildSkinLOD(a,geometry,d,morphData.get(key));
                        skinData.delete(sk);work.releaseDecoded(d.joints.byteLength+d.weights.byteLength);d=null;
                    }
                    mesh=r.skinning.createMesh(a,owner,morphState,{sharePose});
                    skinMeshes.add(mesh);
                }else{
                    mesh=meshCache.get(key);
                    if(!mesh){
                        await work.checkpoint();
                        mesh=await createRigidMesh(residentGeometry);
                        meshCache.set(key,mesh);
                    }
                }
                work.run('actant',()=>{
                    const child=engine.createActant(`Primitive ${i}`);
                    owner.addChild(child);
                    registerGLBSourceActant(root,child,`primitive:${index}:${i}`);
                    child.addComponent('render',{mesh,material:mat,impostor:rigKey===undefined&&autoImpostor});
                    if(autoImpostor&&rigKey===undefined)impostorActants.push(child);
                    if(bake?.keys.has(index+':'+i))bakeActants.set(index+':'+i,child);
                });
                await work.checkpoint();
            }
        }
        for(const c of node.children??[])await visit(c,e);}
    let destroyed=false;
    function destroy(){
        if(destroyed)return;
        destroyed=true;
        root.destroy();
        for(const a of streamed.values())manager?.discard(a);
        for(const m of skinMeshes)r.skinning.releaseMesh(m);
        releaseGLBResources(r,skinAssets.values(),ownedMaterials(),meshCache.values(),textureOwner,bakeOwner);
    }
    try{
        if(bake&&regionalRequested)try{
            regional=await prepareRegionalGLBLightmaps(manager,bake,geometries,j,work);
            for(const [key,a] of regional.assets)streamed.set(key,a);
        }catch(error){
            work.check();
            warnings.push('GLB lightmap regional fallback: '+error.message);
        }
        // For exclusively rigid non-streamed imports, publish resident buffers
        // before texture decode; no raw geometry needs to coexist with raster staging.
        if(!eligible&&!bake&&!rigs.size&&r.createMeshAsync){
            for(const [key,geometry] of geometries){
                const retained=geometry.vertices.byteLength+geometry.indices.byteLength+(geometry.uv2?.byteLength??0);
                meshCache.set(key,await createRigidMesh(geometry,true));geometries.delete(key);
                if(!autoLOD)work.releaseDecoded(retained);
            }
            await work.checkpoint(true);
        }
        for(const i of scene.nodes??[])await visit(i,root);
        // The remaining bake/publication steps use prepared geometry/materials, not the GLB BIN.
        asset.bin=null;asset.rangeSource=null;work.input.sourceReleasedBytes=work.inputReserved;work.releaseInput();work.input.sourceReleasedAtMs=work.now()-work.started;
        await work.checkpoint();
        if(regional&&[...regional.claims].some(([key,c])=>!matchesGLBLightmapPlacement(bakeActants.get(key),c.matrix))){
            for(const e of bakeActants.values())delete e._streamAsset.config.lightmap;
            warnings.push('GLB lightmap fallback: receiver placement mismatch');
        }
        if(bake&&!regional)try{
            const constantLOD=autoLOD&&(lodOptions.allowUV2===undefined||lodOptions.allowUV2==='constant');
            const allowed=await applyGLBLightmaps(r,bake,bakeActants,materials,bakeOwner,work,constantLOD);
            // Admit optional LOD only after the required atlas has been allocated.
            if(allowed.size)for(const [key,mesh] of meshCache){
                const variants=allowed.get(mesh);
                if(!variants)continue;
                mesh.lodReady=r.generateLOD(mesh,geometries.get(key),lodOptions).then(levels=>{
                    if(levels.length&&mesh.lod)mesh.lod.constantLightmaps=variants;
                    return levels;
                }).catch(error=>{
                    mesh.lodError=String(error.message||error);
                    return [];
                });
            }
        }catch(error){work.check();warnings.push('GLB lightmap fallback: '+error.message);}
        geometries.clear();skinData.clear();
        for(const m of morphData.values())work.releaseDecoded(m.data.byteLength+m.radii.byteLength);morphData.clear();
        root.setEnabled(true);
        if(r.impostors)for(const child of impostorActants){
            const {mesh,material}=child.getComponent('render');
            if(!material.lightmap&&mesh.indexCount/3>=r.impostors.minTriangles)r.impostors.request(mesh,material);
        }
        const morphDescriptors=new Map([...morphStates].map(([node])=>[node,{name:j.nodes[node].name??`Node ${node}`,key:morphNodes.get(node).key}]));
        return work.run('finalize',()=>createGLBInstances(engine,{root,actors,morphStates,skinMeshes},{
            rigs,
            animations,
            morphNodes:morphDescriptors,
            compatibility,
            warnings,
            materials,
            ownedMaterials:materialOverrides?[...ownedMaterials()]:null,
            meshCache,
            skinAssets,
            sharePose,
            textureOwner,
            bakeOwner
        }));
    }catch(e){destroy();throw e;}
}
