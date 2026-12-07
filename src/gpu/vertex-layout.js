// CPU geometry ABI stays eight floats. Native vertex fetch decodes the compact
// rigid ABI; skin compute retains its established full-precision ABI.
export const vertexLayouts={
    32:{arrayStride:32,attributes:[{shaderLocation:0,offset:0,format:'float32x3'},{shaderLocation:1,offset:12,format:'float32x3'},{shaderLocation:2,offset:24,format:'float32x2'}]},
    24:{arrayStride:24,attributes:[{shaderLocation:0,offset:0,format:'float32x3'},{shaderLocation:1,offset:12,format:'snorm8x4'},{shaderLocation:2,offset:16,format:'float32x2'}]},
    20:{arrayStride:20,attributes:[{shaderLocation:0,offset:0,format:'float32x3'},{shaderLocation:1,offset:12,format:'snorm8x4'},{shaderLocation:2,offset:16,format:'float16x2'}]}
};
// Small meshes do not justify another pipeline switch. Half UVs must be exact,
// not merely in range: half an ulp at 1.0 can shift a 4K+ texture by pixels.
export const PACK_MIN_VERTICES=4096;
function exactHalf(x){
    if(!Number.isFinite(x)||Math.abs(x)>65504)return -1;
    const a=Math.abs(x),sign=x<0||Object.is(x,-0)?32768:0;
    if(a<2**-14){const m=a*2**24;return Number.isInteger(m)?sign+m:-1;}
    const e=Math.floor(Math.log2(a)),m=(a/2**e-1)*1024;
    return Number.isInteger(m)?sign+((e+15)<<10)+m:-1;
}
export function vertexStride(vertices,start=0,end=vertices.length,stride=20){
    for(let i=start;i<end;i+=8){
        // Non-unit-range authored normals are not silently clamped.
        for(let j=3;j<6;j++)if(!Number.isFinite(vertices[i+j])||Math.abs(vertices[i+j])>1)return 32;
        if(stride===20&&(exactHalf(vertices[i+6])<0||exactHalf(vertices[i+7])<0))stride=24;
    }
    return stride;
}
export const VERTEX_CHUNK=8192;
export function packVertices(vertices,stride,target,count=vertices.length/8){
    if(![20,24].includes(stride)||!Number.isInteger(count)||count<0||count*8>vertices.length||target.byteLength<count*stride)throw Error('Invalid vertex packing range');
    const out=new DataView(target.buffer,target.byteOffset,target.byteLength);
    for(let i=0;i<count;i++){
        const a=i*8,b=i*stride;
        for(let j=0;j<3;j++)out.setFloat32(b+j*4,vertices[a+j],true);
        for(let j=0;j<3;j++)out.setInt8(b+12+j,Math.round(vertices[a+3+j]*127));
        out.setInt8(b+15,0);
        if(stride===20){for(let j=0;j<2;j++){const h=exactHalf(vertices[a+6+j]);if(h<0)throw Error('Inexact half UV');out.setUint16(b+16+j*2,h,true);}}
        else for(let j=0;j<2;j++)out.setFloat32(b+16+j*4,vertices[a+6+j],true);
    }
    return target.subarray(0,count*stride);
}
// One descriptor transformation, shared by PBR, masked depth and capture.
export async function createVertexVariants(renderer,descriptor){
    const base=await renderer.device.createRenderPipelineAsync(descriptor);
    if(!renderer.vertexVariants)return base;
    const variants=await Promise.all([20,24].map(stride=>renderer.device.createRenderPipelineAsync({...descriptor,vertex:{...descriptor.vertex,buffers:[{arrayStride:stride,attributes:descriptor.vertex.buffers[0].attributes.map(a=>vertexLayouts[stride].attributes.find(b=>b.shaderLocation===a.shaderLocation))},...descriptor.vertex.buffers.slice(1)]}})));
    renderer.vertexVariants.set(base,{20:variants[0],24:variants[1]});return base;
}
export function meshPipeline(renderer,base,mesh){if(!mesh.vertexStride||mesh.vertexStride===32)return base;const variant=renderer.vertexVariants?.get(base)?.[mesh.vertexStride];if(!variant)throw Error(`Missing pipeline for ${mesh.vertexStride}-byte vertex layout`);return variant;}
