import {readTextureBytes,RGBA_BAND_BYTES} from '../../src/assets/texture-transfer.js';
import {openKTXWriter} from '../projects.js';
import {CooperativeWork} from '../../src/core/cooperative-work.js';
import {loadRasterTexture,decodeGLBImage} from '../../src/assets/glb.js';
import {rgbaMipChain} from '../../src/gpu/textures.js';
import {memoryTrace} from '../memory-trace.js';
import {resourcePlan} from '../../src/gpu/resource-policy.js';

// Readback belongs to audits only; padding is not part of the image.
export async function readRGBA8Mip(renderer,handle,mip=handle.baseMip){
    const l=handle.source.levels[mip],row=Math.ceil(l.width*4/256)*256,d=renderer.device;
    if(mip<handle.baseMip||!['rgba8unorm','rgba8unorm-srgb'].includes(handle.format))throw Error('RGBA8 mip not resident');
    const staging=renderer.resources.buffer('native mip audit readback',row*l.height,GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ);
    try{
        const encoder=d.createCommandEncoder();encoder.copyTextureToBuffer({texture:handle.texture,mipLevel:mip-handle.baseMip},{buffer:staging,bytesPerRow:row},[l.width,l.height,1]);d.queue.submit([encoder.finish()]);
        await staging.mapAsync(GPUMapMode.READ);const raw=new Uint8Array(staging.getMappedRange()),out=new Uint8Array(l.width*l.height*4);
        for(let y=0;y<l.height;y++)out.set(raw.subarray(y*row,y*row+l.width*4),y*l.width*4);
        staging.unmap();return out;
    }finally{renderer.resources.release(staging);}
}
const maxDelta=(a,b)=>{if(a.length!==b.length)throw Error('Texture readback size mismatch');let max=0;for(let i=0;i<a.length;i++)max=Math.max(max,Math.abs(a[i]-b[i]));return max;};

// Read actual hardware BC7 sampling, not just acceptance of compressed bytes.
async function sampleBC7(renderer,handle){
    const d=renderer.device,width=handle.width,height=handle.height,format=handle.format.endsWith('-srgb')?'rgba8unorm-srgb':'rgba8unorm';
    const target=renderer.resources.texture('BC7 audit decoded',{size:[width,height],format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC},width*height*4);
    d.pushErrorScope('validation');let validation;
    try{
        const module=d.createShaderModule({code:`@group(0) @binding(0) var image:texture_2d<f32>;
            @vertex fn vertex(@builtin(vertex_index) i:u32)->@builtin(position) vec4f{let p=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));return vec4f(p[i],0,1);}
            @fragment fn fragment(@builtin(position) p:vec4f)->@location(0) vec4f{return textureLoad(image,vec2i(p.xy),0);}`});
        const pipeline=d.createRenderPipeline({layout:'auto',vertex:{module,entryPoint:'vertex'},fragment:{module,entryPoint:'fragment',targets:[{format}]}}),group=d.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:handle.createView({baseMipLevel:0,mipLevelCount:1})}]});
        const encoder=d.createCommandEncoder(),pass=encoder.beginRenderPass({colorAttachments:[{view:target.createView(),loadOp:'clear',clearValue:[0,0,0,0],storeOp:'store'}]});pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.draw(3);pass.end();d.queue.submit([encoder.finish()]);
        validation=d.popErrorScope();const error=await validation;if(error)throw Error(error.message);
        return await readRGBA8Mip(renderer,{texture:target,source:{levels:[{width,height}]},format,baseMip:0},0);
    }finally{if(!validation)await d.popErrorScope();await d.queue.onSubmittedWorkDone();renderer.resources.release(target);}
}
async function auditBC7(engine,canvas){
    const r=engine.renderer,tm=r.textureManager;
    if(!tm.supportsBC7(8,8))return {status:'unsupported',reason:'BC feature unavailable'};
    canvas.width=8;canvas.height=8;const results=[];
    for(const options of [{colorSpace:'srgb'},{colorSpace:'linear',normal:true},{colorSpace:'linear'}]){
        const pixels=new Uint8ClampedArray(8*8*4);
        for(let y=0;y<8;y++)for(let x=0;x<8;x++){const b=(x>>2)+2*(y>>2);pixels.set(options.normal?[128+b*4,128,255,255]:[30+b*45,50+b*30,200-b*40,255],(y*8+x)*4);}
        canvas.getContext('2d').putImageData(new ImageData(pixels,8,8),0,0);
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png')),bytes=new Uint8Array(await blob.arrayBuffer()),owner={},work=new CooperativeWork(engine);let stored=null,writes=0,reads=0;
        const cache={read:async()=>{reads++;return stored;},write:async(_,data)=>{writes++;stored=data;}};
        try{
            work.adjustInputBytes(bytes.byteLength);
            const h=await loadRasterTexture(r,bytes,'image/png',{...options,owner,cache},work);
            const error=maxDelta(await sampleBC7(r,h),pixels);
            if(h.baseMip!==0||!h.format.startsWith('bc7-')||h.width!==8||h.height!==8||error>2||writes!==1||h.compressionCacheHit)throw Error('BC7 uniform block readback/admission failed: '+error);
            tm.releaseOwner(owner);await r.device.queue.onSubmittedWorkDone();await r.resources.waitForRetirements();
            const cached=await loadRasterTexture(r,bytes,'image/png',{...options,owner,cache},work),cacheError=maxDelta(await sampleBC7(r,cached),pixels);
            if(!cached.compressionCacheHit||cacheError!==error||writes!==1||reads!==2)throw Error('BC7 cache reload failed');
            tm.releaseOwner(owner);await r.device.queue.onSubmittedWorkDone();await r.resources.waitForRetirements();
            const rangeCache={readRange:async(_,signal,{offset,length,version})=>{signal.throwIfAborted();if(version&&version!=='audit-v1')throw Error('Audit version changed');return {bytes:stored.slice(offset,offset+length),totalBytes:stored.length,version:'audit-v1'};}};
            const disk=await loadRasterTexture(r,bytes,'image/png',{...options,owner,cache:rangeCache},work);
            if(!disk.source.disk||disk.source.levels.some(l=>l.data)||!disk.compressionCacheHit||maxDelta(await sampleBC7(r,disk),pixels)!==error)throw Error('BC7 ranged cache sampling failed');
            tm.setMip(disk,1);await r.resources.waitForRetirements();
            if(await tm.setMipAsync(disk,0)!==0||maxDelta(await sampleBC7(r,disk),pixels)!==error)throw Error('BC7 ranged cache restore failed');
            await r.resources.waitForRetirements();
            results.push({passed:true,colorSpace:options.colorSpace,normal:!!options.normal,maxError:error,cacheError,bytes:disk.bytes,cacheHit:true,rangeCache:{passed:true,retainedBytes:disk.source.levels.reduce((n,l)=>n+(l.data?.byteLength??0),0),restored:true}});
        }finally{tm.releaseOwner(owner);work.releaseInput();work.releaseDecoded();await r.device.queue.onSubmittedWorkDone();await r.resources.waitForRetirements();}
    }
    return {passed:true,scope:'8x8 uniform blocks, hardware BC7 sampling and in-memory KTX2 reload; not full-image quality certification',results};
}

// Non-uniform raster crossing both RGBA and 256 KiB BC7 band boundaries.
// Compare every compressed mip byte to the canonical full-raster input path.
async function auditBC7Bands(engine,canvas){
    const r=engine.renderer,tm=r.textureManager,w=512,h=516;
    if(!tm.supportsBC7(w,h))return {status:'unsupported',reason:'BC feature unavailable'};
    const cache=await temporaryTextureCache();if(!cache)return {status:'unsupported',reason:'OPFS unavailable'};
    const baseline=r.resources.bytes,owner={},results=[];
    try{
        canvas.width=w;canvas.height=h;const pixels=new Uint8ClampedArray(w*h*4);
        for(let y=0;y<h;y++)for(let x=0;x<w;x++)pixels.set([x*13%256,y*19%256,(x+y*3)%256,255],(y*w+x)*4);
        canvas.getContext('2d').putImageData(new ImageData(pixels,w,h),0,0);
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png')),bytes=new Uint8Array(await blob.arrayBuffer());
        for(const options of [{colorSpace:'srgb'},{colorSpace:'linear',normal:true}]){
            const work=new CooperativeWork(engine);let reference,stored;work.adjustInputBytes(bytes.byteLength);
            try{
                // Reference retains a small fixture only, outside the production cache path.
                reference=await tm.compressedRasterAsync(w,h,bytes,'image/png',decodeGLBImage,{...options,owner,cache:{write:async(_,data)=>{stored=data;}}},work);
                tm.releaseOwner(owner);await r.device.queue.onSubmittedWorkDone();await r.resources.waitForRetirements();reference=null;
                const disk=await loadRasterTexture(r,bytes,'image/png',{...options,owner,cache:cache.cache(results.length)},work);
                const source=disk.source;let compared=0;
                if(!source.disk||source.levels.some(l=>l.data)||source.disk.totalBytes!==stored.byteLength)throw Error('BC7 band cache ownership mismatch');
                for(const l of source.levels){
                    for(let offset=0;offset<l.length;offset+=262144){
                        const length=Math.min(262144,l.length-offset),start=l.offset+offset;
                        await tm.readDiskRange(source,{offset:start,length},work,data=>{if(maxDelta(data,stored.subarray(start,start+length))!==0)throw Error('BC7 regional/full raster mip differs');});compared+=length;
                    }
                }
                if(compared!==disk.bytes||disk.baseMip!==0)throw Error('BC7 band comparison incomplete');
                results.push({passed:true,...options,dimensions:[w,h],comparedBytes:compared,levels:source.levels.length,bitExact:true,stages:work.report().stages});
            }finally{tm.releaseOwner(owner);work.releaseInput();work.releaseDecoded();await r.device.queue.onSubmittedWorkDone();await r.resources.waitForRetirements();}
        }
        if(r.resources.bytes!==baseline)throw Error('BC7 band audit leaked resources');
        return {passed:true,scope:'native BC7 bytes of every mip, regional vs full raster, sRGB and linear normal',results,released:true};
    }finally{await cache.close();}
}

export async function auditNativeTextures(engine){
    const r=engine.renderer,tm=r.textureManager,before=tm.report(),resourcesBefore=r.resources.bytes,results=[];
    const w=7,h=5,canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
    try{
        for(const options of [{colorSpace:'srgb'},{colorSpace:'linear'},{colorSpace:'linear',normal:true}]){
            const pixels=new Uint8ClampedArray(w*h*4);
            for(let i=0;i<w*h;i++)pixels.set(options.normal?[160+i%29,100+i%37,220,255]:[i*37%256,i*19%256,i*67%256,255],i*4);
            canvas.getContext('2d').putImageData(new ImageData(pixels,w,h),0,0);
            const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw Error('Fixture PNG encode failed');
            const bytes=new Uint8Array(await blob.arrayBuffer()),work=new CooperativeWork(engine),owner={};let handle;
            try{
                work.adjustInputBytes(bytes.byteLength);
                handle=await loadRasterTexture(r,bytes,'image/png',{...options,owner},work);
                if(!handle.source.encoded||handle.baseMip!==0||handle.originalWidth!==w||handle.virtualHeight!==h||work.decodedReserved!==0)throw Error('Native texture ownership/residency mismatch');
                const expected=rgbaMipChain(w,h,new Uint8Array(pixels.buffer),options).levels,initial=[],errors=[];
                for(let i=0;i<expected.length;i++){
                    const actual=await readRGBA8Mip(r,handle,i);initial.push(actual);
                    // Compare each level against the reference of its actual preceding
                    // level. Hardware sRGB/UNORM rounding may differ by one code.
                    const ref=i?rgbaMipChain(expected[i-1].width,expected[i-1].height,initial[i-1],options).levels[1].data:expected[0].data;
                    errors.push(maxDelta(actual,ref));
                }
                if(errors[0]!==0||errors.slice(1).some(n=>n>2))throw Error('Native mip numerical parity: '+errors.join(','));
                tm.setMip(handle,1);await r.resources.waitForRetirements();
                const lowError=maxDelta(await readRGBA8Mip(r,handle,1),initial[1]);
                if(await tm.setMipAsync(handle,0)!==0)throw Error('Native mip restore did not fit');
                await r.resources.waitForRetirements();const restoreErrors=[];
                for(let i=0;i<expected.length;i++)restoreErrors.push(maxDelta(await readRGBA8Mip(r,handle,i),initial[i]));
                if(lowError||restoreErrors.some(Boolean))throw Error('Native mip copy/restore differs');
                results.push({colorSpace:options.colorSpace,normal:!!options.normal,dimensions:expected.map(l=>[l.width,l.height]),errors,lowError,restoreErrors,encodedBytes:bytes.byteLength,peakDecodedBytes:work.peakDecodedReserved,passed:true});
            }finally{tm.releaseOwner(owner);work.releaseInput();work.releaseDecoded();await r.device.queue.onSubmittedWorkDone();await r.resources.waitForRetirements();}
        }
        const compression=await auditBC7(engine,canvas),regionalCompression=await auditBC7Bands(engine,canvas);
        const after=tm.report();if(after.sourceBytes!==before.sourceBytes||after.residentBytes!==before.residentBytes||r.resources.bytes!==resourcesBefore)throw Error('Native texture audit leaked resources');
        return {passed:true,scope:'native WGSL readback, odd dimensions, exact base and mip restoration; quantized filtering tolerance <= 2 codes per generated level',results,compression,regionalCompression,released:true,deviceLimit:r.device.limits.maxTextureDimension2D,adapterLimit:engine.adapter?.limits?.maxTextureDimension2D??null};
    }finally{canvas.width=0;canvas.height=0;}
}

// Physical lab cache is isolated from project assets. OPFS File slices exercise
// the same native range path without retaining an entire derivative in JS.
async function temporaryTextureCache(){
    if(typeof navigator.storage?.getDirectory!=='function')return null;
    const root=await navigator.storage.getDirectory(),name='xactora-bc7-audit-'+crypto.randomUUID(),dir=await root.getDirectoryHandle(name,{create:true});
    const versions=new Map();let writes=0,hits=0;
    return {cache:index=>({
        async readRange(key,signal,{offset,length,maxBytes,version,verification,scratch}){
            signal.throwIfAborted();const filename=index+'-'+key+'.ktx2';let file;
            try{file=await (await dir.getFileHandle(filename)).getFile();}catch(error){if(error.name==='NotFoundError')return null;throw error;}
            const current=versions.get(filename);if(!current||version&&version!==current||file.size>maxBytes||offset+length>file.size)throw Error('Audit cache range invalid');
            const slice=file.slice(offset,offset+length),bytes=scratch?await readTextureBytes(slice.stream(),scratch,length):new Uint8Array(await slice.arrayBuffer());signal.throwIfAborted();if(!offset&&!version&&!verification)hits++;
            return {bytes,totalBytes:file.size,version:current,...(scratch?{scratchReused:true}:{})};
        },
        async openWriter(key,signal,size){
            const filename=index+'-'+key+'.ktx2',handle=await dir.getFileHandle(filename,{create:true});
            return openKTXWriter(handle,signal,size,file=>{writes++;versions.set(filename,String(writes));return {stored:true,bytes:file.size};});
        }
    }),stats:()=>({writes,hits}),close:()=>root.removeEntry(name,{recursive:true})};
}
// Optional local GLB: no model distributed or uploaded by the lab. The 4 GB
// policy is explicit; other fixtures and normal project settings are restored.
export async function auditNativeTextureGLB(engine,file){
    if(!file)return {status:'not-selected',scope:'optional local original GLB'};
    const r=engine.renderer,tm=r.textureManager,policy=r.resourcePolicy,profile=resourcePlan('auto',4),savedPlan=policy.plan,savedBudget=tm.budgetBytes;
    if(tm.bytes>profile.textureBudget||r.resources.bytes>profile.trackedTarget)throw Error('Existing lab resources exceed 4 GB profile');
    const before=tm.report(),inventoryBefore=r.resources.inventory(),gpuBefore=inventoryBefore.trackedBytes,existing=new Set(tm.handles);let model,result,cache=null,rafId=null,previousFrame=performance.now(),rafSamples=0,maxRafGapMs=0,maxGapContext=null;const trace=memoryTrace(engine,'prepare');
    const observe=now=>{const gap=now-previousFrame;if(gap>maxRafGapMs){maxRafGapMs=gap;maxGapContext={from:previousFrame,to:now,lastOperations:[...(engine._activeGLBImports??[])].map(w=>w.lastOperation??null),waits:[...(engine._activeGLBImports??[])].map(w=>({active:w.activeWait,last:w.lastWait??null}))};}previousFrame=now;rafSamples++;rafId=requestAnimationFrame(observe);};
    let phase='prepare',longTasks=[],longTasksDropped=0,longTaskObserver=null;
    const captureLongTasks=entries=>{for(const e of entries){if(longTasks.length<128)longTasks.push({phase,startTime:e.startTime,duration:e.duration});else longTasksDropped++;}};
    if(globalThis.PerformanceObserver?.supportedEntryTypes?.includes('longtask')){longTaskObserver=new PerformanceObserver(list=>captureLongTasks(list.getEntries()));longTaskObserver.observe({entryTypes:['longtask']});}
    const mark=next=>{if(longTaskObserver)captureLongTasks(longTaskObserver.takeRecords());phase=next;trace.mark(next);};
    if(typeof requestAnimationFrame==='function')rafId=requestAnimationFrame(observe);
    try{
        policy.plan=profile;tm.setBudget(profile.textureBudget);
        cache=await temporaryTextureCache();
        const options={streaming:false,autoLOD:false,autoImpostor:false,...(cache?{textureCache:cache.cache}:{})};
        mark('cold-import');previousFrame=performance.now();rafSamples=0;maxRafGapMs=0;maxGapContext=null;
        model=await engine.loadGLB(file,options);await r.device.queue.onSubmittedWorkDone();await r.resources.waitForRetirements();
        const handles=[...new Set(model.materials.flatMap(m=>m.textures))].filter(h=>!existing.has(h));
        const textures=handles.map(h=>({original:[h.originalWidth,h.originalHeight],virtual:[h.virtualWidth,h.virtualHeight],resident:[h.width,h.height],baseMip:h.baseMip,format:h.format,bytes:h.bytes,encodedBytes:h.source.encoded?.bytes.byteLength??0,compressionRecipe:h.compressionRecipe??null,compressionCacheHit:h.compressionCacheHit??null}));
        const report=tm.report(),budget=policy.report(),inventory=r.resources.inventory();
        if(inventory.categories.compressionTemporary!==0)throw Error('Compression staging remains after fence');
        const inventoryDelta=Object.fromEntries(Object.entries(inventory.categories).map(([key,n])=>[key,n-inventoryBefore.categories[key]]));
        if(textures.some(t=>t.baseMip!==0||t.original[0]!==t.resident[0]||t.original[1]!==t.resident[1]))throw Error('Native GLB resolution not preserved');
        if(file.name.toLowerCase()==='krampus.glb'&&file.size===34116444&&(inventoryDelta.otherMaterialTextures!==0||textures.length!==3||textures.some(t=>t.original[0]!==4096||t.original[1]!==4096||!t.format.startsWith('bc7-'))||textures.reduce((n,t)=>n+t.bytes,0)!==67108944))throw Error('Krampus native BC7 admission differs from expected layout');
        if(!textures.length||report.residentBytes>profile.textureBudget||budget.overTrackedTarget||policy.pendingDecodedBytes||policy.pendingImportBytes)throw Error('GLB texture admission/ownership mismatch');
        const geometryPacking=model.meshes.map(m=>({vertexCount:m.vertexCount,stride:m.vertexStride??32,vertexBytes:m.vertex.size,indexBytes:m.index.size,fullVertexBytes:m.vertexCount*32,savedBytes:m.vertexCount*32-m.vertex.size}));
        if(file.name.toLowerCase()==='krampus.glb'&&file.size===34116444&&!geometryPacking.some(m=>m.vertexCount===530808&&m.stride===24&&m.savedBytes===4246464))throw Error('Krampus compact geometry mismatch');
        const transfers=model.importPerformance.textureTransfers;
        if(transfers.rgbaMaxWriteBytes>RGBA_BAND_BYTES||transfers.rasterScratchBytes>RGBA_BAND_BYTES)throw Error('RGBA transfer exceeded bounded scratch');
        mark('cold-resident');
        result={passed:true,status:'loaded',scope:'local GLB original, profile 4 GB, actual native GPU texture preparation; no display FPS',file:file.name,fileBytes:file.size,triangles:model.meshes.reduce((n,m)=>n+m.indexCount/3,0),textures,geometryPacking,residentBytes:report.residentBytes-before.residentBytes,encodedSourceBytes:report.encodedSourceBytes-before.encodedSourceBytes,importPerformance:model.importPerformance,budget,inventoryBefore,inventory,inventoryDelta,browserRaf:{samples:rafSamples,maxGapMs:maxRafGapMs,context:maxGapContext},deviceLimit:r.device.limits.maxTextureDimension2D,adapterLimit:engine.adapter?.limits?.maxTextureDimension2D??null};
        if(cache){
            const cold=tm.report(),coldStats=cache.stats(),bc7=handles.filter(h=>h.format.startsWith('bc7-'));
            if(bc7.some(h=>!h.source.disk||h.source.levels.some(l=>l.data))||cold.diskPendingBytes)throw Error('BC7 disk source retained CPU payload');
            model.destroy();model=null;await r.device.queue.onSubmittedWorkDone();await r.resources.waitForRetirements();mark('cold-released');
            if(tm.report().sourceBytes!==before.sourceBytes||tm.bytes!==before.residentBytes||r.resources.bytes!==gpuBefore)throw Error('Cold GLB leaked resources');
            await new Promise(resolve=>setTimeout(resolve,1500));mark('cold-settled');
            mark('warm-reload');previousFrame=performance.now();rafSamples=0;maxRafGapMs=0;maxGapContext=null;model=await engine.loadGLB(file,options);await r.device.queue.onSubmittedWorkDone();await r.resources.waitForRetirements();
            const warm=tm.report(),stats=cache.stats(),warmHandles=[...new Set(model.materials.flatMap(m=>m.textures))].filter(h=>!existing.has(h)&&h.format.startsWith('bc7-'));
            if(stats.writes!==coldStats.writes||warmHandles.length!==bc7.length||warmHandles.some(h=>!h.compressionCacheHit||!h.source.disk||h.source.levels.some(l=>l.data))||warm.diskPendingBytes||warm.sourceBytes!==cold.sourceBytes||warm.residentBytes!==cold.residentBytes||warm.diskPeakPendingBytes>1048576)throw Error('Persistent BC7 reload failed');
            const warmTransfers=model.importPerformance.textureTransfers;
            if(warmTransfers.diskScratchReads!==warm.diskReadCalls-cold.diskReadCalls||warmTransfers.diskScratchBytes>1048576)throw Error('Persistent BC7 reload did not reuse bounded range storage');
            mark('warm-resident');
            result.persistentReload={passed:true,scope:'temporary browser OPFS cache; actual GPU upload; independent of editor project files',writes:coldStats.writes,cacheHits:stats.hits-coldStats.hits,textureCPUBytes:cold.sourceBytes-before.sourceBytes,textureDiskSourceBytes:cold.diskSourceBytes-before.diskSourceBytes,textureGPUBytes:cold.residentBytes-before.residentBytes,rangeBytes:warm.diskReadBytes-cold.diskReadBytes,rangeCalls:warm.diskReadCalls-cold.diskReadCalls,peakRangeBytes:warm.diskPeakPendingBytes,browserRaf:{samples:rafSamples,maxGapMs:maxRafGapMs,context:maxGapContext},importPerformance:model.importPerformance};
            // Observe naturally occurring GC; never force it or treat a sampled heap value as a pass criterion.
            await new Promise(resolve=>setTimeout(resolve,1500));mark('warm-settled');
        }else result.persistentReload={status:'unsupported',reason:'Browser OPFS unavailable; test project cache in editor'};
    }finally{if(rafId!==null)cancelAnimationFrame(rafId);try{model?.destroy();await r.device.queue.onSubmittedWorkDone();await r.resources.waitForRetirements();}finally{policy.plan=savedPlan;tm.setBudget(savedBudget);mark('released');longTaskObserver?.disconnect();const timeline=trace.finish();if(result){result.longTasks={supported:!!longTaskObserver,entries:longTasks,dropped:longTasksDropped};result.performanceTargets={coldRafUnder100ms:result.browserRaf.maxGapMs<=100,warmRafUnder100ms:result.persistentReload?.passed?result.persistentReload.browserRaf.maxGapMs<=100:null,coldMaxSliceUnder32ms:result.importPerformance.maxSliceMs<32,coldRGBAWriteUnder32ms:result.importPerformance.stages.textureRGBAUpload?result.importPerformance.stages.textureRGBAUpload.maxMs<32:null,warmMaxSliceUnder32ms:result.persistentReload?.passed?result.persistentReload.importPerformance.maxSliceMs<32:null};result.memoryTimeline=timeline;const coldStart=timeline.phaseStarts['cold-import']?.heapBytes,warmStart=timeline.phaseStarts['warm-reload']?.heapBytes;result.heapComparison={scope:'natural GC; separate phase baselines, not forced equalization or physical process memory',coldStartBytes:coldStart??null,warmStartBytes:warmStart??null,startDifferenceBytes:typeof coldStart==='number'&&typeof warmStart==='number'?warmStart-coldStart:null,coldPeakIncrease:timeline.phasePeakIncrease['cold-import']?.heapBytes??null,warmPeakIncrease:timeline.phasePeakIncrease['warm-reload']?.heapBytes??null};result.accountedBudget={sourceLimit:profile.trackedTarget/4,decodedLimit:profile.trackedTarget/2,gpuLimit:profile.trackedTarget,passed:timeline.peaks.importSourcePendingBytes<=profile.trackedTarget/4&&timeline.peaks.importDecodedPendingBytes<=profile.trackedTarget/2&&timeline.peaks.gpuTrackedBytes<=profile.trackedTarget};if(!result.accountedBudget.passed)result.passed=false;}await cache?.close();}}
    if(tm.report().sourceBytes!==before.sourceBytes||tm.bytes!==before.residentBytes||r.resources.bytes!==gpuBefore)throw Error('Local GLB texture audit leaked resources');
    return {...result,inventoryAfter:r.resources.inventory(),released:true};
}
