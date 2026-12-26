import {__xactoraModule} from '../../build/xactora-engine.min.js';
const {videoRadianceWGSL,videoCubeBytes}=__xactoraModule('src/renderer/environment-video.js');
const {readTextureBytes,RGBA_BAND_BYTES}=__xactoraModule('src/assets/texture-transfer.js');
import {openKTXWriter} from '../../editor/public/projects.js';
const {CooperativeWork}=__xactoraModule('src/core/cooperative-work.js');
const {FrameDiagnostics}=__xactoraModule('src/core/frame-diagnostics.js');
const {loadRasterTexture,decodeGLBImage}=__xactoraModule('src/assets/glb.js');
const {rgbaMipChain}=__xactoraModule('src/gpu/textures.js');
import {memoryTrace,inventorySignature} from '../../editor/public/memory-trace.js';
import {nativeMipFixture} from './native-mip-fixture.js';
const {resourcePlan}=__xactoraModule('src/gpu/resource-policy.js');
const {Resources,checkedGPU}=__xactoraModule('src/gpu/resources.js');
const {EnvironmentManager,prepareEnvironmentHDRStream,releaseEnvironmentSky,cubeDirection,cubeSampler,bakeCube,diffuseSH}=__xactoraModule('src/renderer/environment.js');
// Readback belongs to audits only; padding is not part of the image.
const MAX_IMPORT_RAF_GAP_MS=100;
const MAX_IMPORT_SLICE_MS=32;
const MAX_RGBA_WRITE_MS=32;
const RELOAD_CYCLES=3;
const SETTLE_MS=1500;
const MAX_LONG_TASK_ENTRIES=128;
const MAX_LOAF_ENTRIES=64;
const BC7_PARITY_READ_BYTES=256*1024;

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
            const diskBytes=disk.bytes;tm.releaseOwner(owner);await r.device.queue.onSubmittedWorkDone();await r.resources.waitForRetirements();
            const memory=await loadRasterTexture(r,bytes,'image/png',{...options,owner},work);
            const retainedBytes=memory.source.levels.reduce((n,l)=>n+(l.data?.byteLength??0),0);
            if(memory.source.disk||retainedBytes!==diskBytes||maxDelta(await sampleBC7(r,memory),pixels)!==error)throw Error('BC7 no-store source mismatch');
            tm.setMip(memory,1);tm.setMip(memory,0);
            if(maxDelta(await sampleBC7(r,memory),pixels)!==error)throw Error('BC7 no-store restore failed');
            results.push({passed:true,colorSpace:options.colorSpace,normal:!!options.normal,maxError:error,cacheError,bytes:diskBytes,cacheHit:true,rangeCache:{passed:true,retainedBytes:0,restored:true},memoryBacking:{passed:true,retainedBytes,restored:true}});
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
                const fullStaging=work.textureTransfers.bc7RawStagingPeakBytes;
                work.textureTransfers.bc7RawStagingPeakBytes=0;
                const disk=await loadRasterTexture(r,bytes,'image/png',{...options,owner,cache:cache.cache(results.length)},work);
                const source=disk.source;let compared=0,residentCompared=0;
                if(!source.disk||source.levels.some(l=>l.data)||source.disk.totalBytes!==stored.byteLength)throw Error('BC7 band cache ownership mismatch');
                for(const l of source.levels){
                    for(let offset=0;offset<l.length;offset+=BC7_PARITY_READ_BYTES){
                        const length=Math.min(BC7_PARITY_READ_BYTES,l.length-offset),start=l.offset+offset;
                        await tm.readDiskRange(source,{offset:start,length},work,data=>{if(maxDelta(data,stored.subarray(start,start+length))!==0)throw Error('BC7 regional/full raster mip differs');});compared+=length;
                    }
                }
                // Verify the new direct upload, not only the OPFS derivative. Read the
                // small fixture in bounded, block-aligned rows; skip padding in comparison.
                const device=r.device;
                for(const [i,l] of source.levels.entries()){
                    const row=Math.ceil(l.width/4)*16,padded=Math.ceil(row/256)*256,rows=Math.ceil(l.height/4),step=Math.max(1,Math.floor(BC7_PARITY_READ_BYTES/padded));
                    const staging=r.resources.buffer('BC7 audit resident readback',padded*Math.min(rows,step),GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ);
                    try{
                        for(let y=0;y<rows;y+=step){
                            const n=Math.min(step,rows-y),encoder=device.createCommandEncoder();
                            encoder.copyTextureToBuffer({texture:disk.texture,mipLevel:i,origin:[0,y*4,0]},{buffer:staging,bytesPerRow:padded},[row/16*4,n*4,1]);device.queue.submit([encoder.finish()]);
                            await staging.mapAsync(GPUMapMode.READ);
                            try{const bytes=new Uint8Array(staging.getMappedRange());for(let j=0;j<n;j++){
                                const offset=l.offset+(y+j)*row;
                                if(maxDelta(bytes.subarray(j*padded,j*padded+row),stored.subarray(offset,offset+row))!==0)throw Error('BC7 resident mip differs');residentCompared+=row;
                            }}finally{staging.unmap();}
                        }
                    }finally{try{await device.queue.onSubmittedWorkDone();}finally{r.resources.release(staging);}}
                }
                if(compared!==disk.bytes||residentCompared!==disk.bytes||disk.baseMip!==0)throw Error('BC7 band comparison incomplete');
                const transfers=work.report().textureTransfers;
                // The streamed disk path reports its direct and CPU fallback transfers.
                if(transfers.bc7RollingJobs!==1||transfers.bc7RegionalJobs!==1||!(transfers.bc7RasterStripes>1)||!(transfers.bc7RawStagingPeakBytes<fullStaging))throw Error('BC7 rolling staging was not exercised');
                if(!(transfers.bc7GPUCopyBytes>0&&transfers.bc7CPUUploadBytes>0)||transfers.bc7GPUCopyBytes+transfers.bc7CPUUploadBytes!==disk.bytes)throw Error('BC7 direct/fallback transfer accounting mismatch');
                results.push({passed:true,...options,gpuCopyBytes:transfers.bc7GPUCopyBytes,cpuUploadBytes:transfers.bc7CPUUploadBytes,dimensions:[w,h],comparedBytes:compared,residentComparedBytes:residentCompared,levels:source.levels.length,bitExact:true,fullStagingBytes:fullStaging,regionalStagingBytes:transfers.bc7RawStagingPeakBytes,rasterStripes:transfers.bc7RasterStripes,stages:work.report().stages});
            }finally{tm.releaseOwner(owner);work.releaseInput();work.releaseDecoded();await r.device.queue.onSubmittedWorkDone();await r.resources.waitForRetirements();}
        }
        if(r.resources.bytes!==baseline)throw Error('BC7 band audit leaked resources');
        return {passed:true,scope:'native BC7 bytes of every disk and resident mip, regional vs full raster, sRGB and linear normal',results,released:true};
    }finally{await cache.close();}
}

// The exact reference is independent of Canvas, browser encoding and GPU.
// The old Canvas round trip is retained as a diagnostic, not an oracle for
// the bytes in a PNG that may already differ from putImageData input.
function pixelDifference(actual,expected,width){
    const maxError=maxDelta(actual,expected),i=actual.findIndex((v,i)=>v!==expected[i]);
    return {maxError,firstMismatch:i<0?null:{x:Math.floor(i/4)%width,y:Math.floor(i/4/width),channel:i%4,actual:actual[i],expected:expected[i]}};
}
async function canvasDiagnostic(canvas,w,h,pixels){
    try{
        canvas.width=w;canvas.height=h;
        const ctx=canvas.getContext('2d');ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels),w,h),0,0);
        const readback=pixelDifference(ctx.getImageData(0,0,w,h).data,pixels,w);
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw Error('Fixture PNG encode failed');
        const decoded=await decodeGLBImage(new Uint8Array(await blob.arrayBuffer()),'image/png',{direct:true});
        if(decoded.width!==w||decoded.height!==h)throw Error('Canvas diagnostic dimensions changed');
        return {readback,decoded:pixelDifference(decoded.data,pixels,w),decoder:decoded.decoder};
    }catch(error){return {error:String(error.message??error)};}
}
// Verify native BC6H sampling (or full-resolution RGBE fallback) and all cube
// mip levels, including the 2x2 and 1x1 padded blocks, on the operator's GPU.
async function auditHDRCompression(engine){
    const device=engine.renderer.device,resources=new Resources(device),renderer={device,resources,world:engine.world};
    const bc=device.features.has('texture-compression-bc'),width=8,height=4;
    const header=new TextEncoder().encode('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 4 +X 8\n'),source=new Uint8Array(header.length+width*height*4);source.set(header);
    for(let i=header.length;i<source.length;i+=4)source.set([128,64,32,131],i);
    let prepared,validation,oom,readback,output,report;
    device.pushErrorScope('out-of-memory');device.pushErrorScope('validation');
    try{
        prepared=await prepareEnvironmentHDRStream(new Blob([source]).stream(),32,{maxSourceBytes:source.length,renderer});
        const env=new EnvironmentManager(renderer);env.usePreparedHDR(prepared);env.enabled=true;env.prepare();
        const skyFormat=prepared.sky.format,cubeFormat=env.texture.format,expectedFormat=bc?'bc6h-rgb-ufloat':'rgba8uint';
        if(skyFormat!==expectedFormat||cubeFormat!==(bc?'bc6h-rgb-ufloat':'rgba16float'))throw Error('HDR texture format mismatch');
        const size=(1+env.levels*6)*16;
        output=resources.buffer('HDR compression audit output',size,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC);
        readback=resources.buffer('HDR compression audit readback',size,GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ);
        const sourceType=bc?'f32':'u32',skyValue=bc?'textureSampleLevel(panorama,smp,vec2f(.5,.5),0.0).rgb':'vec3f(textureLoad(panorama,vec2i(4,2),0).rgb)*exp2(f32(textureLoad(panorama,vec2i(4,2),0).a)-136.0)';
        const module=device.createShaderModule({code:`@group(0) @binding(0) var panorama:texture_2d<${sourceType}>;
            @group(0) @binding(1) var cube:texture_cube_array<f32>;
            @group(0) @binding(2) var smp:sampler;
            @group(0) @binding(3) var<storage,read_write> samples:array<vec4f>;
            @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id:vec3u){
                let i=id.x;if(i==0u){samples[0]=vec4f(${skyValue},1.0);return;}
                let j=i-1u;let dirs=array<vec3f,6>(vec3f(1,0,0),vec3f(-1,0,0),vec3f(0,1,0),vec3f(0,-1,0),vec3f(0,0,1),vec3f(0,0,-1));
                samples[i]=textureSampleLevel(cube,smp,dirs[j%6u],0,f32(j/6u));}`});
        const pipeline=await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'main'}}),group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:prepared.skyView},{binding:1,resource:env.view},{binding:2,resource:env.sampler},{binding:3,resource:{buffer:output}}]});
        const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.dispatchWorkgroups(1+env.levels*6);pass.end();encoder.copyBufferToBuffer(output,0,readback,0,size);device.queue.submit([encoder.finish()]);
        // Close error scopes before waiting for mapAsync; a failed dispatch must not pass on zeroes.
        validation=await device.popErrorScope();oom=await device.popErrorScope();if(validation||oom)throw Error((validation??oom).message);
        await readback.mapAsync(GPUMapMode.READ);
        let relativeError=0;
        try{const values=new Float32Array(readback.getMappedRange());for(let i=0;i<values.length;i+=4)for(let c=0;c<3;c++){const expected=[4,2,1][c],value=values[i+c];if(!Number.isFinite(value))throw Error('Invalid HDR sample');relativeError=Math.max(relativeError,Math.abs(value-expected)/expected);}}finally{readback.unmap();}
        const backgroundBytes=prepared.background.bytes,cubeBytes=env.bytes;
        if(relativeError>.035||backgroundBytes!==(bc?32:128)||cubeBytes!==(bc?8352:65520))throw Error('HDR radiance or byte accounting mismatch');
        env.enabled=false;env.backgroundOnly=true;env.prepare();if(env.residentSize!==1)throw Error('Unneeded HDR IBL GPU cube remained resident');
        let reads=0;prepared.reopenSky=signal=>{reads++;return prepareEnvironmentHDRStream(new Blob([source]).stream(),32,{maxSourceBytes:source.length,renderer,signal,includeIBL:false});};
        env.enabled=true;env.prepare();const originalCube=env.texture,originalSH=prepared.sh,originalSky=prepared.sky,beforeHide=resources.bytes;
        env.background=false;env.prepare();await resources.waitForRetirements();
        const afterHide=resources.bytes;
        if(beforeHide-afterHide!==backgroundBytes||prepared.skyView||resources.live.has(originalSky)||env.texture!==originalCube)throw Error('HDR sky retirement changed IBL or leaked resources');
        env.prepare();if(reads!==0)throw Error('Hidden HDR reread');
        env.background=true;env.prepare();const reload=prepared.skyTask;env.prepare();if(prepared.skyTask!==reload)throw Error('Duplicate HDR reload');await reload;
        if(reads!==1||!prepared.skyView||prepared.sky===originalSky||env.texture!==originalCube||prepared.sh!==originalSH||resources.bytes!==beforeHide)throw Error('HDR sky reload mismatch');
        const profiles=prepared.compressedCubes;
        const sharedTail=bc?[4,8,16].every(size=>profiles[size].at(-1)===profiles[32].at(-1)):null;
        const uniqueBytes=bc?Array.from(new Set(Object.values(profiles).flatMap(levels=>levels.flatMap(level=>level.faces.map(face=>face.buffer))))).reduce((n,buffer)=>n+buffer.byteLength,0):env.iblCPUBytes;
        if(bc&&(!sharedTail||uniqueBytes!==env.iblCPUBytes||uniqueBytes!==11520))throw Error('HDR IBL duplicate tail or accounting mismatch');
        const residency={passed:true,backgroundReleasedBytes:beforeHide-afterHide,backgroundRestoredBytes:resources.bytes-afterHide,reopens:reads,iblPreserved:true};
        const legacyIBLBytes=env.iblCPUBytes;
        // Retain the preceding all-profile checks for one-shot data. Exercise
        // the real reopenable path as well, without another lab action or gate.
        const selectiveBake=[];
        const reopen=async(profileSize,signal,includeSky=false)=>{
            const work=new CooperativeWork({renderer,clock:engine.clock});
            const result=await prepareEnvironmentHDRStream(new Blob([source]).stream(),32,{maxSourceBytes:source.length,renderer,work,signal,includeSky,profileSize});
            const rows=work.stages['HDR GGX prefilter row'].calls-1;
            if(rows!==6*(2*profileSize-1)||work.decodedReserved||work.inputReserved){releaseEnvironmentSky(renderer,result);throw Error('HDR selective bake rows or temporary reservations mismatch');}
            selectiveBake.push({profileSize,rows,peakDecodedReserved:work.peakDecodedReserved,prefilterMs:work.stages['HDR GGX prefilter row'].totalMs});
            return result;
        };
        const next=await reopen(32,undefined,true);let iblReads=0;
        next.reopenIBL=(profile,signal)=>{iblReads++;return reopen(profile,signal);};
        next.reopenSky=signal=>prepareEnvironmentHDRStream(new Blob([source]).stream(),32,{maxSourceBytes:source.length,renderer,signal,includeIBL:false});
        const initialCPUBytes=next.iblCPUBytes??next.cube.reduce((n,l)=>n+l.faces.reduce((a,f)=>a+f.byteLength,0),0);
        env.usePreparedHDR(next);prepared=next;env.prepare();await env.iblTask;await resources.waitForRetirements();
        if(env.iblCPUBytes!==0||env.iblResidency.status!=='resident'||env.residentSize!==32)throw Error('Recoverable IBL retained CPU derivatives');
        let switchedError=0;
        for(const profile of [16,32]){
            const old=env.texture;env.size=profile;env.prepare();const pending=env.iblTask;env.prepare();
            if(!pending||env.iblTask!==pending||env.texture!==old)throw Error('IBL quality transition replaced the active cube early or duplicated IO');
            await pending;if(env.texture!==old||env.iblResidency.status!=='ready')throw Error('IBL quality preparation failed');
            env.prepare();const upload=env.iblTask;
            if(!upload||env.texture!==old||!resources.live.has(old)||env.iblResidency.status!=='uploading')throw Error('IBL published before GPU validation');
            await upload;
            device.pushErrorScope('out-of-memory');device.pushErrorScope('validation');
            let switchErrors;
            try{
                env.prepare();
                if(env.residentSize!==profile||env.iblCPUBytes!==0||env.iblResidency.status!=='resident'||env.texture===old)throw Error('IBL profile residency mismatch');
                const bind=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:prepared.skyView},{binding:1,resource:env.view},{binding:2,resource:env.sampler},{binding:3,resource:{buffer:output}}]});
                const command=device.createCommandEncoder(),compute=command.beginComputePass();compute.setPipeline(pipeline);compute.setBindGroup(0,bind);compute.dispatchWorkgroups(1+env.levels*6);compute.end();command.copyBufferToBuffer(output,0,readback,0,(1+env.levels*6)*16);device.queue.submit([command.finish()]);
            }finally{switchErrors=await Promise.all([device.popErrorScope(),device.popErrorScope()]);}
            if(switchErrors.some(Boolean))throw Error(switchErrors.find(Boolean).message);
            await readback.mapAsync(GPUMapMode.READ);
            try{const values=new Float32Array(readback.getMappedRange());for(let i=0;i<(1+env.levels*6)*4;i+=4)for(let c=0;c<3;c++){const expected=[4,2,1][c],value=values[i+c];if(!Number.isFinite(value))throw Error('Invalid switched HDR sample');switchedError=Math.max(switchedError,Math.abs(value-expected)/expected);}}finally{readback.unmap();}
            await resources.waitForRetirements();if(resources.live.has(old)||switchedError>.035)throw Error('IBL profile parity or retirement failed');
            env.prepare();
        }
        if(iblReads!==2)throw Error('Unexpected IBL reads during profile changes');
        env.enabled=false;env.backgroundOnly=true;env.prepare();await resources.waitForRetirements();env.prepare();
        if(env.residentSize!==1||env.iblCPUBytes!==0||iblReads!==2)throw Error('Inactive IBL was not released');
        env.enabled=true;env.prepare();await env.iblTask;env.prepare();await env.iblTask;await resources.waitForRetirements();
        if(env.residentSize!==32||env.iblCPUBytes!==0||iblReads!==3)throw Error('IBL activation did not restore the requested cube');
        // Both consumers request the same source in one prepare call. Keep this
        // within the existing physical HDR audit and check the native result.
        let combinedReads=0,skyOnlyReads=0;
        next.reopenCombined=(profile,signal)=>{combinedReads++;return reopen(profile,signal,true);};
        next.reopenSky=signal=>{skyOnlyReads++;return prepareEnvironmentHDRStream(new Blob([source]).stream(),32,{maxSourceBytes:source.length,renderer,signal,includeIBL:false});};
        env.background=false;env.prepare();await resources.waitForRetirements();
        const oldCube=env.texture;env.background=true;env.size=16;env.prepare();const combinedTask=env.iblTask;
        if(!combinedTask||combinedTask!==next.skyTask||env.texture!==oldCube)throw Error('Combined HDR request did not share the existing task');
        await combinedTask;
        env.prepare();const combinedUpload=env.iblTask;
        if(!combinedUpload||env.texture!==oldCube||!resources.live.has(oldCube)||env.iblResidency.status!=='uploading')throw Error('Combined HDR published before GPU validation');
        await combinedUpload;
        device.pushErrorScope('out-of-memory');device.pushErrorScope('validation');
        let combinedErrors;
        try{
            env.prepare();
            if(env.iblResidency.status!=='resident'||env.texture===oldCube||combinedReads!==1||skyOnlyReads!==0||iblReads!==3||!next.skyView||next.background.bytes!==backgroundBytes||env.residentSize!==16||env.iblCPUBytes!==0)throw Error('Combined HDR residency mismatch');
            const combinedBind=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:next.skyView},{binding:1,resource:env.view},{binding:2,resource:env.sampler},{binding:3,resource:{buffer:output}}]});
            const combinedCommand=device.createCommandEncoder(),combinedCompute=combinedCommand.beginComputePass();combinedCompute.setPipeline(pipeline);combinedCompute.setBindGroup(0,combinedBind);combinedCompute.dispatchWorkgroups(1+env.levels*6);combinedCompute.end();combinedCommand.copyBufferToBuffer(output,0,readback,0,(1+env.levels*6)*16);device.queue.submit([combinedCommand.finish()]);
        }finally{combinedErrors=await Promise.all([device.popErrorScope(),device.popErrorScope()]);}
        if(combinedErrors.some(Boolean))throw Error(combinedErrors.find(Boolean).message);
        await resources.waitForRetirements();if(resources.live.has(oldCube))throw Error('Combined HDR retirement mismatch');
        env.prepare();if(combinedReads!==1||skyOnlyReads!==0||iblReads!==3)throw Error('Combined HDR idle reread');
        await readback.mapAsync(GPUMapMode.READ);let combinedError=0;
        try{const values=new Float32Array(readback.getMappedRange());for(let i=0;i<(1+env.levels*6)*4;i+=4)for(let c=0;c<3;c++){const expected=[4,2,1][c],value=values[i+c];if(!Number.isFinite(value))throw Error('Invalid combined HDR sample');combinedError=Math.max(combinedError,Math.abs(value-expected)/expected);}}finally{readback.unmap();}
        if(combinedError>.035)throw Error('Combined HDR radiance mismatch');
        const combinedReopen={passed:true,combinedReads,skyOnlyReads,iblOnlyReads:0,retainedCPUBytes:env.iblCPUBytes,profileSize:16,channels:3,facesAndMips:env.levels*6,relativeError:combinedError,retirementVerified:true};
        report={passed:true,status:'measured',scope:'GPU native sampling, constant linear RGB HDR; six faces at every mip, no file writes',bc6h:bc,dimensions:[width,height],skyFormat,cubeFormat,backgroundBytes,cubeBytes,iblCPUBytes:legacyIBLBytes,iblProfileStorage:{sharedTail,uniqueBytes},relativeError,facesAndMips:36,residency,iblOnDemand:{passed:true,initialCPUBytes,retainedCPUBytes:env.iblCPUBytes,profiles:[32,16,32],reopens:iblReads,relativeError:switchedError,retirementVerified:true,transactionalPublication:true,selectiveBake,combinedReopen}};
    }finally{
        if(validation===undefined)validation=await device.popErrorScope();if(oom===undefined)oom=await device.popErrorScope();
        await device.queue.onSubmittedWorkDone();if(prepared)releaseEnvironmentSky(renderer,prepared);await resources.waitForRetirements();resources.dispose();
    }
    if(validation||oom)throw Error((validation??oom).message);
    return {...report,released:resources.bytes===0};
}
// Real browser decoding and native sampling for each new source kind. The
// reference cube is generated from uncompressed linear source texels, not a
// second GPU bake. Old HDR and BC7 oracles remain unchanged.
export async function auditEnvironmentSources(engine){
    const device=engine.renderer.device,resources=new Resources(device),renderer={device,resources,world:engine.world},env=new EnvironmentManager(renderer),canvas=document.createElement('canvas'),results=[];
    env.enabled=true;
    const linear=n=>{const x=n/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;};
    const halfValue=v=>{const e=(v>>10)&31;return e?2**(e-15)*(1+(v&1023)/1024):(v&1023)*2**-24;};
    const names=['right','left','up','down','front','back'];
    async function image(mime,w,h,pixel){canvas.width=w;canvas.height=h;const data=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++)data.set([...pixel(x,y),255],(y*w+x)*4);canvas.getContext('2d').putImageData(new ImageData(data,w,h),0,0);const blob=await new Promise(resolve=>canvas.toBlob(resolve,mime,1));if(blob?.type!==mime)throw Error('Browser cannot encode '+mime);return blob;}
    async function samples(view,cube,queries){
        let output,readback;
        try{
            const expr=queries.map(([dir,lod],i)=>`out[${i}]=textureSampleLevel(tex,smp,vec${cube?3:2}f(${dir.map(n=>Number(n).toFixed(8)).join(',')}),${cube?'0,':''}${lod}.0);`).join('');
            const module=device.createShaderModule({code:`@group(0) @binding(0) var tex:texture_${cube?'cube_array':'2d'}<f32>;@group(0) @binding(1) var smp:sampler;@group(0) @binding(2) var<storage,read_write> out:array<vec4f>;@compute @workgroup_size(1) fn main(){${expr}}`});
            const pipeline=await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'main'}}),bytes=queries.length*16;
            await checkedGPU(device,'Environment native sampling',()=>{output=resources.buffer('environment audit samples',bytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC);readback=resources.buffer('environment audit readback',bytes,GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ);const bind=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:view},{binding:1,resource:env.sampler},{binding:2,resource:{buffer:output}}]});const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();pass.setPipeline(pipeline);pass.setBindGroup(0,bind);pass.dispatchWorkgroups(1);pass.end();encoder.copyBufferToBuffer(output,0,readback,0,bytes);device.queue.submit([encoder.finish()]);});
            await readback.mapAsync(GPUMapMode.READ);try{return new Float32Array(readback.getMappedRange()).slice();}finally{readback.unmap();}
        }finally{if(output)resources.release(output);if(readback)resources.release(readback);}
    }
    const error=(actual,expected)=>{let max=0;for(let i=0;i<expected.length;i++)for(let c=0;c<3;c++){const v=actual[i*4+c];if(!Number.isFinite(v))throw Error('Nonfinite environment radiance');max=Math.max(max,Math.abs(v-expected[i][c]));}return max;};
    async function load(source){await env.loadEnvironment(source,{size:4});env.prepare();await env.iblTask;await resources.waitForRetirements();if(env.iblCPUBytes||env.iblResidency.status!=='resident'||env.residentSize!==4)throw Error('Environment IBL residency mismatch');return env.preparedHDR;}
    const axes=names.map((_,f)=>cubeDirection(f,0,0)),queries=Array.from({length:3},(_,m)=>axes.map(d=>[d,m])).flat();
    try{
        for(const mime of ['image/png','image/jpeg','image/webp']){
            const rgb=[128,96,160],expected=rgb.map(linear),p=await load(await image(mime,8,4,()=>rgb));
            const skyError=error(await samples(env.skyFloatView,false,[[[.5,.5],0]]),[expected]),iblError=error(await samples(env.view,true,queries),queries.map(()=>expected));
            if(p.background.range!=='LDR'||skyError>.035||iblError>.035)throw Error(mime+' linear radiance mismatch '+skyError+'/'+iblError);
            results.push({mime,projection:'panorama',format:p.background.format,skyError,iblError,facesAndMips:queries.length});
        }
        const faces={},linearFaces=[],skyQueries=[],skyExpected=[];
        for(let f=0;f<6;f++){
            const pixel=(x,y)=>[32+20*f+5*x+9*y,42+16*f+6*x+8*y,52+14*f+7*x+6*y];faces[names[f]]=await image('image/png',8,8,pixel);
            const pixels=new Float32Array(8*8*3);for(let y=0;y<8;y++)for(let x=0;x<8;x++)pixels.set(pixel(x,y).map(linear),(y*8+x)*3);linearFaces.push(pixels);
            for(const [x,y] of [[2,5],[5,2]]){skyQueries.push([cubeDirection(f,2*(x+.5)/8-1,2*(y+.5)/8-1),0]);skyExpected.push(pixel(x,y).map(linear));}
        }
        const p=await load(faces),skyError=error(await samples(env.skyCubeView,true,skyQueries),skyExpected),reference=bakeCube(cubeSampler(8,linearFaces),4),expected=queries.map((_,i)=>{const level=reference[Math.floor(i/6)],pixels=level.faces[i%6],s=level.size,a=Math.floor((s-1)/2),b=Math.floor(s/2);return [0,1,2].map(c=>[a,b].reduce((n,y)=>n+[a,b].reduce((n,x)=>n+halfValue(pixels[(y*s+x)*4+c]),0),0)/4);}),iblError=error(await samples(env.view,true,queries),expected);
        if(p.background.projection!=='cube'||env.skyCubeView===env.view||skyError>.045||iblError>.045)throw Error('Cube orientation/radiance mismatch '+skyError+'/'+iblError);
        const old=env.texture,sky=p.sky;env.background=false;env.prepare();await resources.waitForRetirements();if(p.sky||resources.live.has(sky)||env.texture!==old)throw Error('Cube sky hide affected IBL');env.background=true;env.prepare();await p.skyTask;if(!p.sky||p.sky===sky||env.texture!==old)throw Error('Cube sky restore failed');
        const restoreError=error(await samples(env.skyCubeView,true,skyQueries),skyExpected);if(restoreError>.045)throw Error('Cube restored radiance mismatch');
        results.push({mime:'image/png',projection:'cube',format:p.background.format,skyError,iblError,restoreError,orientationSamples:skyQueries.length,facesAndMips:queries.length});
        const header=new TextEncoder().encode('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 8 +X 8\n'),raw=new Uint8Array(8*8*4);for(let i=0;i<raw.length;i+=4)raw.set([128,64,32,131],i);const hdr=new Blob([header,raw]),h=await load(Object.fromEntries(names.map(n=>[n,hdr]))),hdrExpected=[4,2,1];
        const hdrSky=error(await samples(env.skyCubeView,true,skyQueries),skyQueries.map(()=>hdrExpected)),hdrIBL=error(await samples(env.view,true,queries),queries.map(()=>hdrExpected));if(h.background.range!=='HDR'||hdrSky>.14||hdrIBL>.14)throw Error('HDR cube radiance mismatch');
        results.push({mime:'image/vnd.radiance',projection:'cube',format:h.background.format,skyError:hdrSky,iblError:hdrIBL,facesAndMips:queries.length});
        return {passed:true,results,scope:'native browser image decode, sky orientation, linear GPU samples, GGX mip parity, independent sky restore'};
    }finally{env.useProcedural();await resources.waitForRetirements();resources.dispose();canvas.width=canvas.height=0;if(resources.bytes!==0)throw Error('Environment source audit leaked resources');}
}
// A real two-segment video; the decoded Canvas color is the independent
// reference, and native GPU readback checks every cube face/mip and all SH RGB.
export async function auditVideoEnvironment(engine){
    const r=engine.renderer,device=r.device,resources=new Resources(device),renderer={device,resources,world:engine.world,compileModule:r.compileModule,prepareVideoSky:()=>r.prepareVideoSky()},env=new EnvironmentManager(renderer),canvas=document.createElement('canvas'),results=[];
    env.enabled=true;canvas.width=64;canvas.height=32;
    let output,readback;
    try{
        const module=await r.compileModule(videoRadianceWGSL+`@group(0) @binding(2) var cube:texture_cube_array<f32>;
        @group(0) @binding(3) var<storage,read_write> out:array<vec4f>;
        @compute @workgroup_size(1) fn main(){
         let dirs=array<vec3f,6>(vec3f(1,0,0),vec3f(-1,0,0),vec3f(0,1,0),vec3f(0,-1,0),vec3f(0,0,1),vec3f(0,0,-1));
         out[0]=vec4f(videoRadiance(vec3f(0,0,1)),1.0);
         for(var m=0u;m<6u;m++){for(var f=0u;f<6u;f++){out[1u+m*6u+f]=textureSampleLevel(cube,videoSampler,dirs[f],0,f32(m));}}
        }`,'Native video environment samples'),pipeline=await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'main'}}),bytes=37*16;
        output=resources.buffer('video audit samples',bytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC);
        readback=resources.buffer('video audit readback',bytes+144,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);
        const linear=n=>{const x=n/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;};
        async function seek(video,time){await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{video.removeEventListener('seeked',done);reject(Error('Video seek timeout'));},5000);function done(){clearTimeout(timer);resolve();}video.addEventListener('seeked',done,{once:true});video.currentTime=time;});}
        async function measure(time,expected,expectedUpdates){
            const video=env.video;
            await checkedGPU(device,'Video IBL native sample',()=>{
                env.prepare();const encoder=device.createCommandEncoder();video.prepare(encoder,time);
                const pass=encoder.beginComputePass();pass.setPipeline(pipeline);pass.setBindGroup(0,device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:video.external},{binding:1,resource:video.sampler},{binding:2,resource:env.view},{binding:3,resource:{buffer:output}}]}));pass.dispatchWorkgroups(1);pass.end();encoder.copyBufferToBuffer(output,0,readback,0,bytes);encoder.copyBufferToBuffer(video.sh,0,readback,bytes,144);device.queue.submit([encoder.finish()]);video.external=null;
            });
            await readback.mapAsync(GPUMapMode.READ);let skyError=0,iblError=0,shError=0;
            try{const data=new Float32Array(readback.getMappedRange()),sh=diffuseSH(()=>expected);for(let i=0;i<37;i++)for(let c=0;c<3;c++){const v=data[i*4+c];if(!Number.isFinite(v))throw Error('Nonfinite video radiance');const error=Math.abs(v-expected[c]);if(i===0)skyError=Math.max(skyError,error);else iblError=Math.max(iblError,error);}for(let i=0;i<36;i++)if(i%4!==3){const v=data[37*4+i];if(!Number.isFinite(v))throw Error('Nonfinite video SH');shError=Math.max(shError,Math.abs(v-sh[i]));}}finally{readback.unmap();}
            if(skyError>.045||iblError>.045||shError>.16||video.updates!==expectedUpdates)throw Error('Video radiance/cadence mismatch '+JSON.stringify({skyError,iblError,shError,updates:video.updates,expectedUpdates}));
            return {skyError,iblError,shError,updates:video.updates};
        }
        // Hybrid uses an independent static PNG, and samples the original
        // panorama at a capped cadence without any dynamic IBL work.
        const staticRGB=[80,145,210],staticLinear=staticRGB.map(linear);
        canvas.width=8;canvas.height=4;const ctx=canvas.getContext('2d');ctx.fillStyle=`rgb(${staticRGB.join(',')})`;ctx.fillRect(0,0,8,4);
        const staticImage=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
        await env.loadEnvironment(staticImage,{size:32,target:'lighting'});
        const backgroundURL=new URL('../../editor/public/audits/assets/environment-video.webm',import.meta.url);
        try{await env.loadBackgroundVideo(backgroundURL,{frameRate:2,loop:false});}
        catch(error){throw Error(`Video background fixture ${backgroundURL}: ${error.message??error}`,{cause:error});}
        env.prepare();await env.iblTask;await resources.waitForRetirements();
        const hybridProducer=env.skyVideo,hybridVideo=hybridProducer.media.video,staticCube=env.texture,staticSH=Array.from(env.data.slice(0,36));
        env.prepare();hybridProducer.playRequested=true;canvas.width=64;canvas.height=32;
        const color=()=>{const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(hybridVideo,0,0);return Array.from(ctx.getImageData(16,16,1,1).data.subarray(0,3),linear);};
        async function hybridSample(time,skyExpected,updates){
            await checkedGPU(device,'Independent video sky native sample',()=>{
                env.prepare();const encoder=device.createCommandEncoder();env.prepareVideos(encoder,time);
                const pass=encoder.beginComputePass();pass.setPipeline(pipeline);pass.setBindGroup(0,device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:hybridProducer.external},{binding:1,resource:hybridProducer.sampler},{binding:2,resource:env.view},{binding:3,resource:{buffer:output}}]}));pass.dispatchWorkgroups(1);pass.end();encoder.copyBufferToBuffer(output,0,readback,0,bytes);device.queue.submit([encoder.finish()]);env.finishVideos();
            });
            await readback.mapAsync(GPUMapMode.READ);let skyError=0,iblError=0;
            try{const data=new Float32Array(readback.getMappedRange());for(let i=0;i<37;i++)for(let c=0;c<3;c++){const v=data[i*4+c],error=Math.abs(v-(i?staticLinear:skyExpected)[c]);if(!Number.isFinite(v))throw Error('Nonfinite hybrid radiance');if(i)iblError=Math.max(iblError,error);else skyError=Math.max(skyError,error);}}finally{readback.unmap();}
            if(skyError>.045||iblError>.045||env.texture!==staticCube||hybridProducer.updates!==0||hybridProducer.ggx||hybridProducer.sh||hybridProducer.skyUpdates!==updates||hybridProducer.report().heldFrames!==1||Array.from(env.data.slice(0,36)).some((v,i)=>i%4!==3&&v!==staticSH[i]))throw Error('Hybrid source/cadence mismatch '+JSON.stringify({skyError,iblError,updates,report:hybridProducer.report()}));
            return {skyError,iblError,skyUpdates:updates,dynamicUpdates:hybridProducer.updates};
        }
        await seek(hybridVideo,.3);const hybridA=color(),hybridFirst=await hybridSample(0,hybridA,1);
        await seek(hybridVideo,1.3);const hybridB=color();if(Math.max(...hybridA.map((v,i)=>Math.abs(v-hybridB[i])))<.2)throw Error('Hybrid fixture did not change');
        const hybridHeld=await hybridSample(.1,hybridA,1),hybridNext=await hybridSample(.6,hybridB,2),hybridFormat=env.cubeFormat;
        env.useProcedural();env.enabled=false;env.background=false;env.prepare();await resources.waitForRetirements();env.enabled=true;env.background=true;
        if(hybridProducer.status!=='closed'||hybridProducer.heldFrame||resources.live.has(staticCube))throw Error('Hybrid resource retirement failed');
        const hybrid={passed:true,first:hybridFirst,held:hybridHeld,next:hybridNext,staticFormat:hybridFormat,sameCube:true,closed:true,dynamicUpdates:0};
        for(const [ext,mime] of [['webm','video/webm; codecs="vp8"'],['mp4','video/mp4; codecs="avc1.64000a"']]){
            if(ext==='mp4'&&!document.createElement('video').canPlayType(mime)){results.push({ext,status:'unsupported',reason:'Browser does not advertise H.264'});continue;}
            const source=new URL('../../editor/public/audits/assets/environment-video.'+ext,import.meta.url);
            try{await env.loadVideo(source,{size:32,updateHz:2,loop:false});}
            catch(error){throw Error(`Video IBL fixture ${source}: ${error.message??error}`,{cause:error});}
            const producer=env.video,video=producer.media.video;producer.playRequested=true; // deterministic seek, not wall-time playback
            const expected=()=>{const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(video,0,0);return Array.from(ctx.getImageData(16,16,1,1).data.subarray(0,3),linear);};
            await seek(video,.3);const a=expected(),first=await measure(0,a,1),cube=env.texture;
            const repeated=await measure(.1,a,1);await seek(video,1.3);const b=expected();if(Math.max(...a.map((v,i)=>Math.abs(v-b[i])))<.2)throw Error('Video fixture did not change radiance');
            // Next eligible frame is coalesced, not queued. No cube allocation on revision.
            const second=await measure(.6,b,2);if(env.texture!==cube||env.bytes!==videoCubeBytes(32))throw Error('Video IBL unexpectedly replaced cube');
            env.useProcedural();env.enabled=false;env.background=false;env.prepare();await resources.waitForRetirements();env.enabled=true;env.background=true;if(resources.live.has(cube)||producer.status!=='closed'||producer.sh||producer.external)throw Error('Video producer not released');
            results.push({ext,status:'measured',first,repeated,second,facesAndMips:36,cubeBytes:videoCubeBytes(32),sameCube:true,closed:true});
        }
        return {passed:true,results,hybrid,scope:'Native media decode, external texture, 36 cube face/mip samples and SH readback, frame cadence, hybrid static radiance and held frame, source retirement; sky pipeline compilation'};
    }finally{env.useProcedural();await resources.waitForRetirements();if(output)resources.release(output);if(readback)resources.release(readback);resources.dispose();canvas.width=canvas.height=0;if(resources.bytes)throw Error('Video audit leaked tracked GPU resources');}
}
export async function auditNativeTextures(engine){
    const r=engine.renderer,tm=r.textureManager,before=tm.report(),resourcesBefore=r.resources.bytes,results=[];
    const canvas=document.createElement('canvas');
    try{
        for(const options of [{colorSpace:'srgb'},{colorSpace:'linear'},{colorSpace:'linear',normal:true}]){
            const {width:w,height:h,pixels,bytes}=nativeMipFixture(options.normal),work=new CooperativeWork(engine),owner={};let handle;
            const result={colorSpace:options.colorSpace,normal:!!options.normal,fixture:'independent RGBA8 PNG',passed:false};results.push(result);
            try{
                result.canvasDiagnostic=await canvasDiagnostic(canvas,w,h,pixels);
                const decoded=await decodeGLBImage(bytes,'image/png',{direct:true});
                if(decoded.width!==w||decoded.height!==h)throw Error('Native decoder dimensions differ');
                result.mainDecode={decoder:decoded.decoder,...pixelDifference(decoded.data,pixels,w)};
                work.adjustInputBytes(bytes.byteLength);
                handle=await loadRasterTexture(r,bytes,'image/png',{...options,owner},work);
                if(!handle.source.encoded||handle.baseMip!==0||handle.originalWidth!==w||handle.virtualHeight!==h||work.decodedReserved!==0)throw Error('Native texture ownership/residency mismatch');
                const expected=rgbaMipChain(w,h,pixels,options).levels,initial=[],errors=[];
                for(let i=0;i<expected.length;i++){
                    const actual=await readRGBA8Mip(r,handle,i);initial.push(actual);
                    // Generated levels retain the existing quantized filtering tolerance.
                    const ref=i?rgbaMipChain(expected[i-1].width,expected[i-1].height,initial[i-1],options).levels[1].data:expected[0].data;
                    errors.push(maxDelta(actual,ref));
                }
                Object.assign(result,{dimensions:expected.map(l=>[l.width,l.height]),errors,baseReadback:pixelDifference(initial[0],pixels,w),baseVsMainDecode:pixelDifference(initial[0],decoded.data,w),encodedBytes:bytes.byteLength,peakDecodedBytes:work.peakDecodedReserved});
                if(errors[0]!==0||result.mainDecode.maxError!==0){
                    // Reuse the actual import decoder (Worker where available) to
                    // distinguish decoder/transfer differences from GPU readback.
                    const e=handle.source.encoded;
                    try{
                        const raster=await e.decode(e.bytes,e.mime,{work,direct:true,maxBytes:w*h*4});
                        result.importDecoder={decoder:raster.decoder,...pixelDifference(raster.data,pixels,w),vsGPU:pixelDifference(initial[0],raster.data,w)};
                    }finally{work.releaseDecoded();}
                }
                tm.setMip(handle,1);await r.resources.waitForRetirements();
                const lowError=maxDelta(await readRGBA8Mip(r,handle,1),initial[1]);
                if(await tm.setMipAsync(handle,0)!==0)throw Error('Native mip restore did not fit');
                await r.resources.waitForRetirements();const restoreErrors=[];
                for(let i=0;i<expected.length;i++)restoreErrors.push(maxDelta(await readRGBA8Mip(r,handle,i),initial[i]));
                Object.assign(result,{lowError,restoreErrors});
                if(lowError||restoreErrors.some(Boolean))throw Error('Native mip copy/restore differs');
                if(result.mainDecode.maxError!==0||errors[0]!==0||errors.slice(1).some(n=>n>2))throw Error('Native mip numerical parity: '+errors.join(',')+'; main decoder: '+result.mainDecode.maxError);
                result.passed=true;
            }catch(error){result.error=String(error.message??error);}
            finally{tm.releaseOwner(owner);work.releaseInput();work.releaseDecoded();await r.device.queue.onSubmittedWorkDone();await r.resources.waitForRetirements();}
        }
        // A failed mip fixture must not suppress the independent BC7 checks.
        const run=async fn=>{try{return await fn(engine,canvas);}catch(error){return {passed:false,error:String(error.message??error)};}};
        const compression=await run(auditBC7),regionalCompression=await run(auditBC7Bands),hdrCompression=await run(auditHDRCompression),environmentSources=await run(auditEnvironmentSources),videoEnvironment=await run(auditVideoEnvironment);
        const after=tm.report(),released=after.sourceBytes===before.sourceBytes&&after.residentBytes===before.residentBytes&&r.resources.bytes===resourcesBefore;
        const accepted=x=>x.passed===true||x.status==='unsupported';
        const passed=released&&results.every(x=>x.passed)&&accepted(compression)&&accepted(regionalCompression)&&hdrCompression.passed===true&&hdrCompression.released===true&&environmentSources.passed===true&&videoEnvironment.passed===true;
        return {passed,scope:'independent RGBA8 PNG, native WGSL readback, exact decode/base/restoration; generated mip tolerance <= 2 codes; Canvas diagnostic separate',results,compression,regionalCompression,hdrCompression,environmentSources,videoEnvironment,released,...(!released?{error:'Native texture audit leaked resources'}:!passed?{error:'Native texture audit failed; see individual cases'}:{}),deviceLimit:r.device.limits.maxTextureDimension2D,adapterLimit:engine.adapter?.limits?.maxTextureDimension2D??null};
    }finally{canvas.width=0;canvas.height=0;}
}

// Physical lab cache is isolated from project assets. OPFS File slices exercise
// the same native range path without retaining an entire derivative in JS.
async function temporaryTextureCache(){
    if(typeof navigator.storage?.getDirectory!=='function')return null;
    const root=await navigator.storage.getDirectory(),name='xactora-bc7-audit-'+crypto.randomUUID(),dir=await root.getDirectoryHandle(name,{create:true});
    const versions=new Map();let writes=0,hits=0;
    return {cache:index=>({
        positionalWrites:true,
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
    const referenceFixture=file.name.toLowerCase()==='krampus.glb'&&file.size===34116444;
    const r=engine.renderer,tm=r.textureManager,policy=r.resourcePolicy,profile=resourcePlan('auto',4),savedPlan=policy.plan,savedBudget=tm.budgetBytes;
    if(tm.bytes>profile.textureBudget||r.resources.bytes>profile.trackedTarget)throw Error('Existing lab resources exceed 4 GB profile');
    const before=tm.report(),inventoryBefore=r.resources.inventory(),gpuBefore=inventoryBefore.trackedBytes,existing=new Set(tm.handles);
    let model,result,cache=null,rafId=null,previousFrame,previousCallback,rafSamples,maxRafGapMs,maxGapContext,maxCallbackGapMs,maxCallbackContext,contextCount,contextTotalMs,contextMaxMs;
    const trace=memoryTrace(engine,'prepare');
    // Reuse the existing bounded native browser attribution collector, only
    // when LoAF is available. No extra frame loop or GPU waits.
    const animationFrames=globalThis.PerformanceObserver?.supportedEntryTypes?.includes('long-animation-frame')?new FrameDiagnostics(MAX_LOAF_ENTRIES):null;
    animationFrames?.start(performance.now(),{deferBrowser:true});
    const resetRaf=()=>{previousFrame=previousCallback=performance.now();rafSamples=maxRafGapMs=maxCallbackGapMs=0;maxGapContext=maxCallbackContext=null;contextCount=contextTotalMs=contextMaxMs=0;};
    resetRaf();
    // rAF's frame timestamp precedes callback entry. Correlate operations and
    // long tasks with actual callback-entry intervals, not just frame stamps.
    const observe=now=>{
        const entry=performance.now(),gap=now-previousFrame,callbackGap=entry-previousCallback;
        if(gap>maxRafGapMs||callbackGap>maxCallbackGapMs){
            // Only retain the winning interval and current immutable operation
            // references. Build arrays and correlate slow operations after import.
            const context={from:previousFrame,to:now,callbackFrom:previousCallback,callbackTo:entry,previousCallbackObserved:rafSamples>0,heap:trace.latest,imports:[]};
            if(engine._activeGLBImports)for(const w of engine._activeGLBImports)context.imports.push([w.lastOperation??null,w.activeWait,w.lastWait??null,w.texturePreparation.slowestRasterRead??null]);
            if(gap>maxRafGapMs){maxRafGapMs=gap;maxGapContext=context;}
            if(callbackGap>maxCallbackGapMs){maxCallbackGapMs=callbackGap;maxCallbackContext=context;}
            const cost=performance.now()-entry;contextCount++;contextTotalMs+=cost;contextMaxMs=Math.max(contextMaxMs,cost);
        }
        previousFrame=now;previousCallback=entry;rafSamples++;rafId=requestAnimationFrame(observe);
    };
    const rafReport=performanceReport=>{
        const expand=c=>{
            if(!c)return null;
            const {heap,imports,...timing}=c,gap=c.to-c.from,callbackGap=c.callbackTo-c.callbackFrom,observed=c.previousCallbackObserved;
            return {...timing,callbackDelayMs:c.callbackTo-c.to,previousCallbackDelayMs:observed?c.callbackFrom-c.from:null,frameTimestampIntervalMs:gap,callbackEntryIntervalMs:callbackGap,callbackDelayChangeMs:observed?callbackGap-gap:null,heapBytes:heap?.heapBytes??null,heapSampleMs:heap?.ms??null,lastOperations:imports.map(w=>w[0]),waits:imports.map(w=>({active:w[1],last:w[2]})),rasterReads:imports.map(w=>w[3]),slowOperations:(performanceReport?.slowOperations??[]).filter(op=>op.endedAt>=c.callbackFrom&&op.startedAt<=c.callbackTo)};
        };
        return {samples:rafSamples,maxGapMs:maxRafGapMs,context:expand(maxGapContext),maxCallbackGapMs,callbackContext:expand(maxCallbackContext),contextCost:{count:contextCount,totalMs:contextTotalMs,maxMs:contextMaxMs},heapContextScope:"Latest periodic memory sample; ms relative to memoryTimeline start, not callback-entry heap",slowOperationScope:'Overlap with final bounded import report; older entries may have been evicted'};
    };
    let phase='prepare',longTasks=[],longTasksDropped=0,longTaskObserver=null;const phaseStarts=[{phase,at:performance.now()}];
    const captureLongTasks=entries=>{for(const e of entries){if(longTasks.length<MAX_LONG_TASK_ENTRIES)longTasks.push({phase:phaseStarts.findLast(p=>p.at<=e.startTime)?.phase??'prepare',startTime:e.startTime,duration:e.duration});else longTasksDropped++;}};
    if(globalThis.PerformanceObserver?.supportedEntryTypes?.includes('longtask')){longTaskObserver=new PerformanceObserver(list=>captureLongTasks(list.getEntries()));longTaskObserver.observe({entryTypes:['longtask']});}
    const mark=next=>{if(longTaskObserver)captureLongTasks(longTaskObserver.takeRecords());phase=next;phaseStarts.push({phase,at:performance.now()});trace.mark(next);};
    if(typeof requestAnimationFrame==='function')rafId=requestAnimationFrame(observe);
    try{
        policy.plan=profile;tm.setBudget(profile.textureBudget);
        cache=await temporaryTextureCache();
        const options={streaming:false,autoLOD:false,autoImpostor:false,...(cache?{textureCache:cache.cache}:{})};
        mark('cold-import');resetRaf();
        model=await engine.loadGLB(file,options);await r.device.queue.onSubmittedWorkDone();await r.resources.waitForRetirements();
        const handles=[...new Set(model.materials.flatMap(m=>m.textures))].filter(h=>!existing.has(h));
        const textures=handles.map(h=>({original:[h.originalWidth,h.originalHeight],virtual:[h.virtualWidth,h.virtualHeight],resident:[h.width,h.height],baseMip:h.baseMip,format:h.format,bytes:h.bytes,encodedBytes:h.source.encoded?.bytes.byteLength??0,compressionRecipe:h.compressionRecipe??null,compressionCacheHit:h.compressionCacheHit??null}));
        const report=tm.report(),budget=policy.report(),inventory=r.resources.inventory();
        if(inventory.categories.compressionTemporary!==0)throw Error('Compression staging remains after fence');
        const inventoryDelta=Object.fromEntries(Object.entries(inventory.categories).map(([key,n])=>[key,n-inventoryBefore.categories[key]]));
        if(textures.some(t=>t.baseMip!==0||t.original[0]!==t.resident[0]||t.original[1]!==t.resident[1]))throw Error('Native GLB resolution not preserved');
        if(referenceFixture&&(inventoryDelta.otherMaterialTextures!==0||textures.length!==3||textures.some(t=>t.original[0]!==4096||t.original[1]!==4096||!t.format.startsWith('bc7-'))||textures.reduce((n,t)=>n+t.bytes,0)!==67108944))throw Error('Krampus native BC7 admission differs from expected layout');
        if(!textures.length||report.residentBytes>profile.textureBudget||budget.overTrackedTarget||policy.pendingDecodedBytes||policy.pendingImportBytes)throw Error('GLB texture admission/ownership mismatch');
        const geometryPacking=model.meshes.map(m=>({vertexCount:m.vertexCount,stride:m.vertexStride??32,vertexBytes:m.vertex.size,indexBytes:m.index.size,fullVertexBytes:m.vertexCount*32,savedBytes:m.vertexCount*32-m.vertex.size}));
        if(referenceFixture&&!geometryPacking.some(m=>m.vertexCount===530808&&m.stride===24&&m.savedBytes===4246464))throw Error('Krampus compact geometry mismatch');
        const {input,geometryPreparation,textureTransfers:transfers}=model.importPerformance;
        if(input.mode==='blob-ranges'&&(input.sourceReleasedBytes!==0||geometryPreparation.copiedBytes!==0||(typeof Worker==='function'&&geometryPreparation.rangeReadBytes!==geometryPreparation.sourceBytes)))throw Error('GLB local range ownership mismatch');
        if(transfers.rgbaMaxWriteBytes>RGBA_BAND_BYTES||transfers.rasterScratchBytes>RGBA_BAND_BYTES)throw Error('RGBA transfer exceeded bounded scratch');
        const triangles=model.meshes.reduce((n,m)=>n+m.indexCount/3,0);
        if(referenceFixture&&triangles!==800000)throw Error('Krampus triangle count differs from reference');
        mark('cold-resident');
        result={passed:true,status:'loaded',referenceFixture,scope:'local GLB original, profile 4 GB, actual native GPU texture preparation; no display FPS',file:file.name,fileBytes:file.size,triangles,textures,geometryPacking,residentBytes:report.residentBytes-before.residentBytes,encodedSourceBytes:report.encodedSourceBytes-before.encodedSourceBytes,importPerformance:model.importPerformance,budget,inventoryBefore,inventory,inventoryDelta,browserRaf:rafReport(model.importPerformance),deviceLimit:r.device.limits.maxTextureDimension2D,adapterLimit:engine.adapter?.limits?.maxTextureDimension2D??null};
        if(cache){
            const cold=tm.report(),coldStats=cache.stats(),bc7=handles.filter(h=>h.format.startsWith('bc7-'));
            if(bc7.some(h=>!h.source.disk||h.source.levels.some(l=>l.data))||cold.diskPendingBytes)throw Error('BC7 disk source retained CPU payload');
            // Compare grouped resources rather than only total bytes; sort ties
            // independently of allocation order. No physical memory inference.
            const baseline=inventorySignature(inventoryBefore);
            const release=async label=>{
                model.destroy();model=null;await r.device.queue.onSubmittedWorkDone();await r.resources.waitForRetirements();mark(label);
                const state=tm.report(),inventory=r.resources.inventory();
                if(state.sourceBytes!==before.sourceBytes||state.diskSourceBytes!==before.diskSourceBytes||state.diskPendingBytes!==before.diskPendingBytes||state.residentBytes!==before.residentBytes||policy.pendingDecodedBytes||policy.pendingImportBytes||inventorySignature(inventory)!==baseline)throw Error('GLB resource ledger differs after '+label);
                return {released:true,trackedBytes:inventory.trackedBytes,resources:inventory.resources,retiringBytes:inventory.retiringBytes,sourceBytes:state.sourceBytes,diskSourceBytes:state.diskSourceBytes};
            };
            const coldRelease=await release('cold-released');
            await new Promise(resolve=>setTimeout(resolve,SETTLE_MS));mark('cold-settled');
            const cycles=[];let previous=cold,previousStats=coldStats;
            for(let i=0;i<RELOAD_CYCLES;i++){
                const label=i===0?'warm-reload':`warm-reload-${i+1}`;
                mark(label);resetRaf();
                model=await engine.loadGLB(file,options);await r.device.queue.onSubmittedWorkDone();await r.resources.waitForRetirements();
                const warm=tm.report(),stats=cache.stats(),warmHandles=[...new Set(model.materials.flatMap(m=>m.textures))].filter(h=>!existing.has(h)&&h.format.startsWith('bc7-'));
                if(stats.writes!==coldStats.writes||warmHandles.length!==bc7.length||warmHandles.some(h=>!h.compressionCacheHit||!h.source.disk||h.source.levels.some(l=>l.data))||warm.diskPendingBytes||warm.sourceBytes!==cold.sourceBytes||warm.residentBytes!==cold.residentBytes||warm.diskPeakPendingBytes>1048576)throw Error('Persistent BC7 reload failed');
                const transfers=model.importPerformance.textureTransfers;
                if(transfers.diskScratchReads!==warm.diskReadCalls-previous.diskReadCalls||transfers.diskScratchBytes>1048576)throw Error('Persistent BC7 reload did not reuse bounded range storage');
                mark(i===0?'warm-resident':`${label}-resident`);
                const measurement={passed:true,scope:'temporary browser OPFS cache; actual GPU upload; independent of editor project files',writes:coldStats.writes,cacheHits:stats.hits-previousStats.hits,textureCPUBytes:cold.sourceBytes-before.sourceBytes,textureDiskSourceBytes:cold.diskSourceBytes-before.diskSourceBytes,textureGPUBytes:cold.residentBytes-before.residentBytes,rangeBytes:warm.diskReadBytes-previous.diskReadBytes,rangeCalls:warm.diskReadCalls-previous.diskReadCalls,peakRangeBytes:warm.diskPeakPendingBytes,browserRaf:rafReport(model.importPerformance),importPerformance:model.importPerformance};
                if(i===0)result.persistentReload=measurement;
                // Observe natural GC, without forcing it or using heap as a gate.
                if(i===0){await new Promise(resolve=>setTimeout(resolve,SETTLE_MS));mark('warm-settled');}
                const released=await release(`${label}-released`);
                cycles.push({cycle:i+1,cacheHits:measurement.cacheHits,rangeBytes:measurement.rangeBytes,rafSamples:measurement.browserRaf.samples,rafMaxMs:measurement.browserRaf.maxGapMs,maxSliceMs:measurement.importPerformance.maxSliceMs,maxOperation:measurement.importPerformance.maxOperation??null,slowOperations:measurement.importPerformance.slowOperations??[],slowOperationsDropped:measurement.importPerformance.slowOperationsDropped??0,rafContext:measurement.browserRaf.context,maxCallbackGapMs:measurement.browserRaf.maxCallbackGapMs,callbackContext:measurement.browserRaf.callbackContext,...released});
                previous=warm;previousStats=stats;
            }
            result.reloadCycles={passed:true,scope:'cold release and three sequential warm reloads; full tracked inventory equality after fences; no forced GC',coldRelease,results:cycles};
        }else result.persistentReload={status:'unsupported',reason:'Browser OPFS unavailable; test project cache in editor'};
    }finally{if(rafId!==null)cancelAnimationFrame(rafId);try{model?.destroy();await r.device.queue.onSubmittedWorkDone();await r.resources.waitForRetirements();}finally{policy.plan=savedPlan;tm.setBudget(savedBudget);mark('released');longTaskObserver?.disconnect();animationFrames?.stop();const timeline=trace.finish();if(result){
                const contexts=[result.browserRaf?.context,result.browserRaf?.callbackContext,result.persistentReload?.browserRaf?.context,result.persistentReload?.browserRaf?.callbackContext,...(result.reloadCycles?.results??[]).flatMap(c=>[c.rafContext,c.callbackContext])];
                const frames=animationFrames?.report();
                result.longAnimationFrames={supported:frames?.browserSupport==='long-animation-frame',count:frames?.browserCount??0,entries:frames?.browser??[],observerCost:frames?.browserObserverCost??null,scope:'Buffered native LoAF retrieved after measured imports; browser may omit older entries; no live LoAF callback during import; diagnostic only'};
                for(const context of new Set(contexts.filter(Boolean))){
                    context.overlappingLongTasks=longTasks.filter(t=>t.startTime+t.duration>=context.callbackFrom&&t.startTime<=context.callbackTo);
                    context.overlappingLongAnimationFrames=result.longAnimationFrames.entries.filter(t=>t.start+t.duration>=context.callbackFrom&&t.start<=context.callbackTo);
                }
                result.longTasks={supported:!!longTaskObserver,entries:longTasks,dropped:longTasksDropped,phaseStarts,scope:'phase by entry start time; overlap with callback-entry intervals is diagnostic, not proof of GC or I/O cause; original rAF timestamp gates unchanged'};result.performanceTargets={coldRafUnder100ms:result.browserRaf.maxGapMs<=MAX_IMPORT_RAF_GAP_MS,warmRafUnder100ms:result.persistentReload?.passed?result.persistentReload.browserRaf.maxGapMs<=MAX_IMPORT_RAF_GAP_MS:null,coldMaxSliceUnder32ms:result.importPerformance.maxSliceMs<MAX_IMPORT_SLICE_MS,coldRGBAWriteUnder32ms:result.importPerformance.stages.textureRGBAUpload?result.importPerformance.stages.textureRGBAUpload.maxMs<MAX_RGBA_WRITE_MS:null,warmMaxSliceUnder32ms:result.persistentReload?.passed?result.persistentReload.importPerformance.maxSliceMs<MAX_IMPORT_SLICE_MS:null};result.memoryTimeline=timeline;const coldStart=timeline.phaseStarts['cold-import']?.heapBytes,warmStart=timeline.phaseStarts['warm-reload']?.heapBytes;result.heapComparison={scope:'natural GC; separate phase baselines, not forced equalization or physical process memory',coldStartBytes:coldStart??null,warmStartBytes:warmStart??null,startDifferenceBytes:typeof coldStart==='number'&&typeof warmStart==='number'?warmStart-coldStart:null,coldPeakIncrease:timeline.phasePeakIncrease['cold-import']?.heapBytes??null,warmPeakIncrease:timeline.phasePeakIncrease['warm-reload']?.heapBytes??null};result.accountedBudget={sourceLimit:profile.trackedTarget/4,decodedLimit:profile.trackedTarget/2,gpuLimit:profile.trackedTarget,passed:timeline.peaks.importSourcePendingBytes<=profile.trackedTarget/4&&timeline.peaks.importDecodedPendingBytes<=profile.trackedTarget/2&&timeline.peaks.gpuTrackedBytes<=profile.trackedTarget};if(!result.accountedBudget.passed)result.passed=false;}await cache?.close();}}
    if(tm.report().sourceBytes!==before.sourceBytes||tm.bytes!==before.residentBytes||r.resources.bytes!==gpuBefore)throw Error('Local GLB texture audit leaked resources');
    return {...result,inventoryAfter:r.resources.inventory(),released:true};
}
