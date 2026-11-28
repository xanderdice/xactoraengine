export class Resources {
    constructor(device) {
        this.device = device;
        this.live = new Map();
        this.bytes = 0;
        this.peak = 0;
        this.optionalLODBytes = 0;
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
        if (!info)
            return;
        resource.destroy();
        this.live.delete(resource);
        this.bytes -= info.bytes;
        if(info.optionalLOD)this.optionalLODBytes-=info.bytes;
    }
    report() {
        return { allocatedBytes: this.bytes, peakBytes: this.peak, resources: this.live.size, byLabel: [...this.live.values()] };
    }
    dispose() {
        for (const r of this.live.keys())
            this.release(r);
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
    const device = await adapter.requestDevice({requiredFeatures: ['timestamp-query','texture-compression-bc','texture-compression-etc2','texture-compression-astc'].filter(f=>adapter.features.has(f))});
    return { adapter, device };
}
