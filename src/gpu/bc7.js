import {checkedGPU} from './resources.js';
// BC7 mode 6 (one subset, RGBA endpoints, 4-bit indices). No codec or CPU
// block encoding. The mode is intentionally bounded; not a multi-mode optimizer.
// https://registry.khronos.org/DataFormat/specs/1.4/dataformat.1.4.inline.html
export const bc7WGSL = `
@group(0) @binding(0) var image: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> blocks: array<vec4u>;
@group(0) @binding(2) var<uniform> band: vec4u;
override srgb: bool = false;
const weights = array<u32,16>(0u,4u,9u,13u,17u,21u,26u,30u,34u,38u,43u,47u,51u,55u,60u,64u);
fn encodeSRGB(v: vec3f) -> vec3f {
    return select(1.055 * pow(max(v,vec3f(0.0)),vec3f(1.0/2.4))-0.055,12.92*v,v<=vec3f(0.0031308));
}
fn distance2(a:vec4f,b:vec4f)->f32 { let d=a-b; return dot(d,d); }
fn quantize(v: vec4f, p:u32)->vec4u {
    return vec4u(clamp(round((v-f32(p))*0.5),vec4f(0.0),vec4f(127.0)))*2u+vec4u(p);
}
fn endpoint(v:vec4f,opaque:bool)->vec4u {
    let a=quantize(v,0u);let b=quantize(v,1u);
    return select(a,b,opaque||distance2(v,vec4f(b))<distance2(v,vec4f(a)));
}
fn put(blockBits:ptr<function,vec4u>,offset:ptr<function,u32>,value:u32,n:u32) {
    let word=*offset/32u;let bit=*offset%32u;
    (*blockBits)[word]=(*blockBits)[word]|(value<<bit);
    if(bit+n>32u){(*blockBits)[word+1u]=(*blockBits)[word+1u]|(value>>(32u-bit));}
    *offset+=n;
}
@compute @workgroup_size(8,8) fn compress(@builtin(global_invocation_id) id:vec3u) {
    let size=textureDimensions(image);let grid=(size+vec2u(3u))/4u;
    if(id.x>=grid.x||id.y>=band.y){return;}
    let block=vec2u(id.x,id.y+band.x);
    var pixels:array<vec4f,16>;var mean=vec4f(0.0);var opaque=true;
    for(var i=0u;i<16u;i++){
        let p=min(block*4u+vec2u(i%4u,i/4u),size-vec2u(1u));
        var v=textureLoad(image,vec2i(p),0);
        if(srgb){v=vec4f(encodeSRGB(v.rgb),v.a);}
        v=round(clamp(v,vec4f(0.0),vec4f(1.0))*255.0);
        pixels[i]=v;mean+=v;opaque=opaque&&v.a==255.0;
    }
    mean/=16.0;
    // Two farthest-point searches approximate the block's principal axis.
    var lo=pixels[0];var hi=pixels[0];var far=-1.0;
    for(var i=0u;i<16u;i++){let e=distance2(pixels[i],mean);if(e>far){lo=pixels[i];far=e;}}
    far=-1.0;
    for(var i=0u;i<16u;i++){let e=distance2(pixels[i],lo);if(e>far){hi=pixels[i];far=e;}}
    var a=endpoint(lo,opaque);var b=endpoint(hi,opaque);
    var indices:array<u32,16>;
    // Project onto the endpoint axis, then evaluate neighboring quantized weights.
    let axis=vec4f(b)-vec4f(a);let norm=max(dot(axis,axis),1.0);
    for(var i=0u;i<16u;i++){
        var best=1e30;var index=0u;
        let center=i32(round(clamp(dot(pixels[i]-vec4f(a),axis)/norm,0.0,1.0)*15.0));
        for(var k=max(0,center-2);k<=min(15,center+2);k++){
            let j=u32(k);
            let w=weights[j];let v=vec4f((a*(64u-w)+b*w+vec4u(32u))>>vec4u(6u));
            let e=distance2(v,pixels[i]);if(e<best){best=e;index=j;}
        }
        indices[i]=index;
    }
    // Mode 6 omits the high bit of texel 0's index. Swap endpoints if needed.
    if(indices[0]>=8u){let t=a;a=b;b=t;for(var i=0u;i<16u;i++){indices[i]=15u-indices[i];}}
    var blockBits=vec4u(0u);var offset=0u;
    put(&blockBits,&offset,64u,7u);
    for(var c=0u;c<4u;c++){put(&blockBits,&offset,a[c]>>1u,7u);put(&blockBits,&offset,b[c]>>1u,7u);}
    put(&blockBits,&offset,a.x&1u,1u);put(&blockBits,&offset,b.x&1u,1u);
    for(var i=0u;i<16u;i++){put(&blockBits,&offset,indices[i],select(4u,3u,i==0u));}
    blocks[id.y*grid.x+id.x]=blockBits;
}`;

// Canonical, un-supercompressed KTX2 (VK_FORMAT_BC7_*_BLOCK). DFD for a
// single 128-bit BC7 sample, orientation rd by default. Smallest mip first.
export function bc7KTX2Header(source){
    const {levels,format}=source,srgb=format.name==='bc7-rgba-unorm-srgb';
    if(!srgb&&format.name!=='bc7-rgba-unorm')throw Error('Expected BC7 source');
    if(!levels.length)throw Error('Missing BC7 levels');
    const dfdOffset=80+levels.length*24,dfdLength=44,align=n=>Math.ceil(n/16)*16;
    let end=align(dfdOffset+dfdLength);const offsets=[];
    for(let i=levels.length-1;i>=0;i--){const l=levels[i],length=bc7LevelBytes(l);if(l.data&&l.data.length!==length)throw Error('Invalid BC7 level');offsets[i]=end;end+=length;}
    const out=new Uint8Array(align(dfdOffset+dfdLength)),v=new DataView(out.buffer),u=(o,n)=>v.setUint32(o,n,true);
    out.set([0xab,0x4b,0x54,0x58,0x20,0x32,0x30,0xbb,0x0d,0x0a,0x1a,0x0a]);
    u(12,srgb?146:145);u(16,1);u(20,levels[0].width);u(24,levels[0].height);u(36,1);u(40,levels.length);u(48,dfdOffset);u(52,dfdLength);
    for(let i=0;i<levels.length;i++){const o=80+i*24,l=levels[i];v.setBigUint64(o,BigInt(offsets[i]),true);v.setBigUint64(o+8,BigInt(bc7LevelBytes(l)),true);v.setBigUint64(o+16,BigInt(bc7LevelBytes(l)),true);}
    u(dfdOffset,dfdLength);v.setUint16(dfdOffset+8,2,true);v.setUint16(dfdOffset+10,40,true);
    out.set([134,1,srgb?2:1,0,3,3,0,0,16,0,0,0,0,0,0,0],dfdOffset+12);
    out[dfdOffset+30]=127; // sample bitLength minus one; channel BC7_COLOR = 0
    u(dfdOffset+40,0xffffffff);
    return {header:out,offsets,size:end};
}
const bc7LevelBytes=l=>Math.ceil(l.width/4)*Math.ceil(l.height/4)*16;
export function bc7KTX2Parts(source){
    const {header}=bc7KTX2Header(source);
    if(source.levels.some(l=>!l.data))throw Error('Missing BC7 payload');
    return [header,...source.levels.slice().reverse().map(l=>l.data)];
}
export function writeBC7KTX2(source){
    const parts=bc7KTX2Parts(source),out=new Uint8Array(parts.reduce((n,p)=>n+p.byteLength,0));let offset=0;
    for(const part of parts){out.set(part,offset);offset+=part.byteLength;}return out;
}

// Full-width block bands preserve the original block coordinates and mip filter.
// The same storage/readback pair is reused for all levels. A persistent sink
// consumes each mapped stripe before unmap; no full compressed chain in JS.
export const BC7_BAND_BYTES=256*1024;
export async function compressBC7(manager,texture,levels,work,sink=null,resident=null,provideMip=null){
    const {device,resources}=manager,format=texture.format.endsWith('-srgb')?'srgb':'linear';
    const pipeline=await work.wait('textureBC7Pipeline',()=>manager.bc7Pipeline(format));work.check();
    const policy=work.engine.renderer?.resourcePolicy,limit=Math.floor(Math.min(BC7_BAND_BYTES,device.limits.maxBufferSize,device.limits.maxStorageBufferBindingSize)/16)*16,maxRow=Math.ceil(levels[0].width/4)*16;
    if(maxRow>limit||Math.ceil(maxRow/128)>device.limits.maxComputeWorkgroupsPerDimension)throw Error('BC7 compression exceeds GPU limits; tiled source required');
    const capacity=Math.min(limit,bc7LevelBytes(levels[0]));
    if(policy&&resources.bytes+policy.pendingLODBytes+2*capacity+16>policy.plan.trackedTarget)throw Error('BC7 staging exceeds tracked GPU budget');
    const result=sink?null:levels.map(l=>({...l,data:null}));let output,readback,uniform,resultReserved=0,completed=false;
    // Wall-clock map wait includes queue work, GPU execution, mapping and JS
    // scheduling. These counters are diagnostic, not a GPU timestamp query.
    const stats=work.textureTransfers.bc7??(work.textureTransfers.bc7={bands:0,bytes:0,maxBandBytes:0,submitMs:0,mapWaitMs:0,mapOver32Ms:0,mapOver100Ms:0,mapStartMs:0,rangeMs:0,sinkMs:0,unmapMs:0,worstMap:null});
    work.reserveDecoded(capacity);
    try{
        await checkedGPU(device,'BC7 scratch allocation',()=>{
            output=work.run('textureBC7ScratchAllocate',()=>resources.buffer('BC7 blocks',capacity,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC));
            readback=work.run('textureBC7ScratchAllocate',()=>resources.buffer('BC7 readback',capacity,GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ));
            uniform=work.run('textureBC7ScratchAllocate',()=>resources.buffer('BC7 band',16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST));
        });
        const params=new Uint32Array(4);
        // Sequential writers retain smallest-first order. Positional writers can
        // consume the exact same blocks in generation order.
        for(let n=0;n<levels.length;n++){
            const i=provideMip?n:levels.length-1-n;
            const l=levels[i],cols=Math.ceil(l.width/4),rows=Math.ceil(l.height/4),row=cols*16,step=Math.min(Math.floor(capacity/row),device.limits.maxComputeWorkgroupsPerDimension*8);
            if(!step)throw Error('Invalid BC7 band size');
            if(result){const n=bc7LevelBytes(l);work.reserveDecoded(n);resultReserved+=n;result[i].data=new Uint8Array(n);}
            let consumed=0;
            // Source stripes always begin at local row zero. Global block
            // offsets address the resident mip and the unchanged KTX2 layout.
            const consume=async(mipTexture,mipLevel,first=0,count=rows)=>{
                work.check();if(first!==consumed||!Number.isInteger(count)||count<1||count>rows-first)throw Error('Invalid BC7 source stripe');
                const group=await checkedGPU(device,'BC7 bind group',()=>device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:mipTexture.createView({baseMipLevel:mipLevel,mipLevelCount:1})},{binding:1,resource:{buffer:output}},{binding:2,resource:{buffer:uniform}}]}));
                for(let local=0;local<count;local+=step){
                    const y=first+local,h=Math.min(step,count-local),bytes=h*row;params[0]=local;params[1]=h;
                    // Native copies require a 256-byte row pitch, except for a single block row.
                    // Keep the unpadded encoder/KTX2 layout; odd multi-row bands use the mapped sink.
                    const direct=!!resident&&i>=resident.baseMip&&(h===1||row%256===0);
                    await checkedGPU(device,'BC7 band submission',()=>work.run('textureBC7BandSubmit',()=>{device.queue.writeBuffer(uniform,0,params);const encoder=device.createCommandEncoder({label:'BC7 mip '+i+' band '+y});const pass=encoder.beginComputePass();pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.dispatchWorkgroups(Math.ceil(cols/8),Math.ceil(h/8));pass.end();
                        if(direct)encoder.copyBufferToTexture({buffer:output,...(h>1?{bytesPerRow:row}:{})},{texture:resident.texture,mipLevel:i-resident.baseMip,origin:[0,y*4,0]},[cols*4,h*4,1]);
                        encoder.copyBufferToBuffer(output,0,readback,0,bytes);device.queue.submit([encoder.finish()]);}));
                    if(direct){const transfers=work.textureTransfers;transfers.bc7ResidentBytes=(transfers.bc7ResidentBytes??0)+bytes;transfers.bc7GPUCopyBytes=(transfers.bc7GPUCopyBytes??0)+bytes;transfers.bc7GPUCopies=(transfers.bc7GPUCopies??0)+1;}
                    const submitMs=work.lastOperation.ms;stats.submitMs+=submitMs;
                    await work.wait('textureBC7MapWait',()=>readback.mapAsync(GPUMapMode.READ,0,bytes));
                    const wait=work.lastWait.ms,mapStartMs=work.lastOperation.ms;
                    stats.bands++;stats.bytes+=bytes;stats.maxBandBytes=Math.max(stats.maxBandBytes,bytes);stats.mapWaitMs+=wait;stats.mapStartMs+=mapStartMs;
                    if(wait>=32)stats.mapOver32Ms++;if(wait>=100)stats.mapOver100Ms++;
                    if(!stats.worstMap||wait>stats.worstMap.waitMs)stats.worstMap={mip:i,width:l.width,height:l.height,blockRow:y,blockRows:h,bytes,submitMs,mapStartMs,waitMs:wait};
                    try{
                        work.check();const mapped=work.run('textureBC7Map',()=>new Uint8Array(readback.getMappedRange(0,bytes),0,bytes));
                        stats.rangeMs+=work.lastOperation.ms;
                        const start=work.now();
                        try{if(sink)await sink(i,y*row,mapped,direct);else work.run('textureBC7ReadbackCopy',()=>result[i].data.set(mapped,y*row));}
                        finally{stats.sinkMs+=work.now()-start;}
                    }finally{const start=work.now();readback.unmap();stats.unmapMs+=work.now()-start;}
                    await work.checkpoint(true);
                }
                consumed+=count;
            };
            if(provideMip)await provideMip(i,consume);else await consume(texture,i);
            if(consumed!==rows)throw Error('Incomplete BC7 mip source');
        }
        completed=true;return result;
    }finally{
        try{await work.wait('textureBC7Fence',()=>device.queue.onSubmittedWorkDone(),false);}
        catch(error){completed=false;throw error;}
        finally{if(uniform)resources.release(uniform);if(readback)resources.release(readback);if(output)resources.release(output);work.releaseDecoded(capacity+(completed?0:resultReserved));}
    }
}
