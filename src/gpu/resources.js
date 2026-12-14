import {adaptTransferBand} from "../core/cooperative-work.js";
// Scope a synchronous WebGPU operation, never an asynchronous job. Drain
// both scopes even on a JS exception; the caller owns any staged resource.
export async function checkedGPU(device,label,action){
    device.pushErrorScope('out-of-memory');device.pushErrorScope('validation');
    let result,failure,failed=false;
    try{result=action();}catch(error){failure=error;failed=true;}
    let errors;
    try{errors=await Promise.all([device.popErrorScope(),device.popErrorScope()]);}
    catch(error){if(failed)throw failure;throw error;}
    if(failed)throw failure;
    const error=errors.find(Boolean);if(error)throw Error(label+': '+error.message);
    return result;
}
export class Resources {
    #retirementBatch;
    #retirements=new Set();
    constructor(device) {
        this.device = device;
        this.live = new Map();
        this.bytes = 0;
        this.peak = 0;
        this.optionalLODBytes = 0;
        this.retiringBytes = 0;
    }
    track(resource, bytes, label) {
        this.live.set(resource, { bytes, label });
        this.bytes += bytes;
        this.peak = Math.max(this.peak, this.bytes);
        return resource;
    }
    buffer(label, size, usage, data) {
        size = Math.max(4, Math.ceil(size / 4) * 4);
        const b = this.device.createBuffer({ label, size, usage });
        this.track(b, size, label);
        try { if (data) {
            if (data.byteLength % 4) {
                const bytes = new Uint8Array(Math.ceil(data.byteLength / 4) * 4);
                bytes.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
                this.device.queue.writeBuffer(b, 0, bytes);
            }
            else
                this.device.queue.writeBuffer(b, 0, data);
        } } catch(error) { this.release(b); throw error; }
        return b;
    }
    async writeBufferAsync(buffer,baseOffset,data,work,stage='bufferUpload',band=(work.geometryUploadBand??={bytes:256*1024,fast:0})) {
        const bytes=new Uint8Array(data.buffer,data.byteOffset,data.byteLength),stats=work.geometryPreparation;
        const initial=work.checkpoint(work.sliceMs>=work.budgetMs);if(initial)await initial;
        for(let offset=0;offset<bytes.length;){
            // Scope only this synchronous burst. Pop before any cooperative
            // yield; no fence is added to successful uploads.
            await work.wait(stage+'Validation',()=>checkedGPU(this.device,stage,()=>{
                do{
                    const length=Math.min(band.bytes,bytes.length-offset),written=Math.ceil(length/4)*4;
                    work.run(stage,()=>{
                        if(length%4){const tail=new Uint8Array(written);tail.set(bytes.subarray(offset,offset+length));this.device.queue.writeBuffer(buffer,baseOffset+offset,tail);}
                        else this.device.queue.writeBuffer(buffer,baseOffset+offset,bytes,offset,length);
                    });
                    const ms=work.lastOperation.ms;stats.uploadWrites++;stats.uploadMaxWriteBytes=Math.max(stats.uploadMaxWriteBytes,written);stats.uploadMinWriteBytes=Math.min(stats.uploadMinWriteBytes||written,written);stats.uploadMaxWriteMs=Math.max(stats.uploadMaxWriteMs,ms);
                    const change=adaptTransferBand(band,ms,work.budgetMs,16*1024,256*1024);
                    if(change<0)stats.uploadReductions++;else if(change>0)stats.uploadGrowths++;
                    offset+=length;
                }while(offset<bytes.length&&work.sliceMs<work.budgetMs);
            }),false);
            work.check();
            // Native calls cannot be preempted. Back off future writes and yield between bursts.
            const pending=work.checkpoint(work.sliceMs>=work.budgetMs);if(pending)await pending;
        }
        work.check();
    }
    async allocateBufferAsync(label,size,usage,work,stage='bufferUpload'){
        let buffer;
        try{
            await work.wait(stage+'Validation',()=>checkedGPU(this.device,stage,()=>{buffer=work.run(stage,()=>this.buffer(label,size,usage));}),false);
            work.check();return buffer;
        }catch(error){if(buffer)this.release(buffer);throw error;}
    }
    async bufferAsync(label, data, usage, work, stage='bufferUpload') {
        const buffer=await this.allocateBufferAsync(label,data.byteLength,usage,work,stage);
        try{
            await this.writeBufferAsync(buffer,0,data,work,stage);return buffer;
        }catch(error){try{await this.device.queue.onSubmittedWorkDone?.();}finally{this.release(buffer);}throw error;}
    }
    texture(label, descriptor, estimatedBytes) {
        return this.track(this.device.createTexture({ label, ...descriptor }), estimatedBytes, label);
    }
    markOptionalLOD(resource) {
        const info=this.live.get(resource);
        if(!info||info.optionalLOD)throw Error('Invalid optional LOD resource');
        info.optionalLOD=true;this.optionalLODBytes+=info.bytes;
    }
    release(resource) {
        const info = this.live.get(resource);
        if (!info||info.retiring)return;
        if(this.#retirementBatch){
            info.retiring=true;this.retiringBytes+=info.bytes;
            this.#retirementBatch.push(resource);return;
        }
        this.#destroyTracked(resource,info);
    }
    #destroyTracked(resource,info){
        resource.destroy();
        if(info.retiring)this.retiringBytes-=info.bytes;
        this.live.delete(resource);
        this.bytes -= info.bytes;
        if(info.optionalLOD)this.optionalLODBytes-=info.bytes;
    }
    // Rebuild detaches old GPU buffers synchronously, but their physical
    // lifetime extends through all previously submitted queue work. One fence
    // per retirement batch, not one fence per resource or ordinary frame.
    deferReleases(work,onError){
        if(this.#retirementBatch||typeof onError!=='function'||typeof this.device.queue?.onSubmittedWorkDone!=='function')throw Error('GPU retirement unavailable');
        const batch=this.#retirementBatch=[];
        try{return work();}
        finally{
            this.#retirementBatch=null;
            if(batch.length){
                const completion=this.device.queue.onSubmittedWorkDone().then(()=>{
                    for(const resource of batch){const info=this.live.get(resource);if(info)this.#destroyTracked(resource,info);}
                });
                this.#retirements.add(completion);
                completion.then(()=>this.#retirements.delete(completion),error=>{
                    this.#retirements.delete(completion);onError(error);
                });
            }
        }
    }
    releaseAfterQueue(resource,onError){
        if(this.#retirementBatch)this.release(resource);
        else this.deferReleases(()=>this.release(resource),onError);
    }
    async waitForRetirements(){await Promise.all(this.#retirements);}
    inventory(grouped=true){
        const groups=grouped?new Map():null,categories={compressedTextures:0,otherMaterialTextures:0,geometry:0,renderTargets:0,compressionTemporary:0,other:0};let bytes=0,retiringBytes=0;
        for(const [resource,info] of this.live){
            const texture=typeof resource.format==='string',label=info.label;
            const category=/^BC7 (native mip staging|blocks|readback|band)$|^material mip staging /.test(label)?'compressionTemporary':label.startsWith('material texture ')?(/^(bc|etc2|eac|astc)/.test(resource.format??label.slice(17))?'compressedTextures':'otherMaterialTextures'):/^mesh (vertices|indices|UV2)$|^skin (bind vertices|deformed vertices|shared indices|influences)$/.test(label)?'geometry':texture&&/^HDR color$|^depth$|^Hi-Z |^shadow depth array$|^temporal HDR history |^post (?!fallback$)|^impostor bake /i.test(label)?'renderTargets':'other';
            bytes+=info.bytes;categories[category]+=info.bytes;if(info.retiring)retiringBytes+=info.bytes;
            if(grouped){
                const descriptor=texture?{format:resource.format,width:resource.width,height:resource.height,layers:resource.depthOrArrayLayers,mips:resource.mipLevelCount,samples:resource.sampleCount}:{};
                const key=JSON.stringify([label,texture?'texture':'buffer',descriptor,!!info.retiring]);
                let group=groups.get(key);if(!group){group={label,kind:texture?'texture':'buffer',category,...descriptor,retiring:!!info.retiring,count:0,bytes:0};groups.set(key,group);}
                group.count++;group.bytes+=info.bytes;
            }
        }
        if(bytes!==this.bytes||retiringBytes!==this.retiringBytes)throw Error('GPU inventory disagrees with Resources ledger');
        return {trackedBytes:bytes,retiringBytes,resources:this.live.size,categories,...(grouped?{byResource:[...groups.values()].sort((a,b)=>a.label.localeCompare(b.label)||a.bytes-b.bytes)}:{})};
    }
    report() {
        return { retiringBytes:this.retiringBytes,allocatedBytes: this.bytes, peakBytes: this.peak, resources: this.live.size, byLabel: [...this.live.values()] };
    }
    dispose() {
        // Device teardown is the terminal owner, even after a rejected fence.
        for (const [r,info] of this.live)this.#destroyTracked(r,info);
    }
}
// Shared ownership guard: no temporary array of every material on release.
export function materialUsesTexture(materials, texture) {
    if (materials) for (const m of materials) if (m.textures?.includes(texture)) return true;
    return false;
}
// Owner must detach render entities first. Skinning owns its separate output buffers.
export function releaseStaticMesh(renderer,mesh){
    renderer.meshes?.delete(mesh);
    renderer.resources?.release(mesh.vertex);
    renderer.resources?.release(mesh.index);
    if(mesh.uv2)renderer.resources?.release(mesh.uv2);
}
export async function openGPU() {
    if (!globalThis.navigator?.gpu)
        throw Error('WebGPU no disponible. Usa un navegador compatible en localhost o HTTPS.');
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter)
        throw Error('No hay adaptador WebGPU disponible');
    const maxTextureDimension2D=adapter.limits?.maxTextureDimension2D;
    const device = await adapter.requestDevice({...(Number.isSafeInteger(maxTextureDimension2D)?{requiredLimits:{maxTextureDimension2D}}:{}),requiredFeatures: ['timestamp-query','texture-compression-bc','texture-compression-etc2','texture-compression-astc'].filter(f=>adapter.features.has(f))});
    return { adapter, device };
}
