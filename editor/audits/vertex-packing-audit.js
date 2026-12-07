import {CooperativeWork} from '../../src/core/cooperative-work.js';
import {vertexLayouts} from '../../src/gpu/vertex-layout.js';
import {releaseStaticMesh} from '../../src/gpu/resources.js';

// Native vertex-fetch readback. Positions and UVs must be unchanged, normals
// may differ by at most half a SNORM8 quantization step. No production readback.
export async function auditVertexPacking(engine){
    const r=engine.renderer,d=r.device,baseline=r.resources.bytes,results=[];
    const module=d.createShaderModule({code:`struct V { @builtin(position) clip:vec4f, @location(0) @interpolate(flat) a:vec4f, @location(1) @interpolate(flat) b:vec4f };
        @vertex fn vs(@location(0) p:vec3f,@location(1) n:vec3f,@location(2) uv:vec2f,@builtin(vertex_index) i:u32)->V {return V(vec4f(-1.0+(f32(i)+0.5)*0.5,0,0,1),vec4f(p,uv.x),vec4f(n,uv.y));}
        struct F { @location(0) a:vec4f, @location(1) b:vec4f };
        @fragment fn fs(v:V)->F{return F(v.a,v.b);}`});
    for(const stride of [20,24]){
        const work=new CooperativeWork(engine),vertices=new Float32Array(4096*8),targets=[];let mesh,readback,mapped=false,scope=true;
        const values=new Float32Array([1.12345,-2.3456,3.4567,.2,-.4,.8,.5,-.25,4,5,6,-.73,.1,.68,1,0,7,8,9,0,1,0,-2,3,10,11,12,-1,0,0,0.125,0.75]);
        if(stride===24)values[6]=.1234567;
        for(let i=0;i<4096;i++)vertices.set(values.subarray(i%4*8,i%4*8+8),i*8);
        d.pushErrorScope('validation');
        try{
            mesh=await r.createMeshAsync({vertices,indices:new Uint32Array([0,1,2]),radius:32},{},work);
            if(mesh.vertexStride!==stride||mesh.vertex.size!==4096*stride)throw Error('Unexpected packed vertex layout');
            for(let i=0;i<2;i++)targets.push(r.resources.texture('vertex packing audit',{size:[4,1],format:'rgba32float',usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC},64));
            readback=r.resources.buffer('vertex packing audit readback',512,GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ);
            const pipeline=await d.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'vs',buffers:[vertexLayouts[stride]]},fragment:{module,entryPoint:'fs',targets:[{format:'rgba32float'},{format:'rgba32float'}]},primitive:{topology:'point-list'}});
            const encoder=d.createCommandEncoder(),pass=encoder.beginRenderPass({colorAttachments:targets.map(t=>({view:t.createView(),loadOp:'clear',clearValue:[0,0,0,0],storeOp:'store'}))});
            pass.setPipeline(pipeline);pass.setVertexBuffer(0,mesh.vertex);pass.draw(4);pass.end();
            for(let i=0;i<2;i++)encoder.copyTextureToBuffer({texture:targets[i]},{buffer:readback,offset:i*256,bytesPerRow:256},[4,1,1]);
            d.queue.submit([encoder.finish()]);const validation=await d.popErrorScope();scope=false;if(validation)throw Error(validation.message);
            await readback.mapAsync(GPUMapMode.READ);mapped=true;const f=new Float32Array(readback.getMappedRange());let positionError=0,uvError=0,normalError=0;
            for(let i=0;i<4;i++){for(let j=0;j<3;j++){positionError=Math.max(positionError,Math.abs(f[i*4+j]-values[i*8+j]));normalError=Math.max(normalError,Math.abs(f[64+i*4+j]-values[i*8+3+j]));}uvError=Math.max(uvError,Math.abs(f[i*4+3]-values[i*8+6]),Math.abs(f[64+i*4+3]-values[i*8+7]));}
            if(positionError!==0||uvError!==0||normalError>.5/127+1e-6||!Number.isFinite(normalError))throw Error('Packed vertex fetch numerical mismatch');
            results.push({passed:true,stride,vertexBytes:mesh.vertex.size,positionError,uvError,normalError});
        }finally{if(scope)await d.popErrorScope();if(mapped)readback.unmap();await d.queue.onSubmittedWorkDone();if(mesh)releaseStaticMesh(r,mesh);for(const t of targets)r.resources.release(t);if(readback)r.resources.release(readback);work.releaseDecoded();work.releaseInput();}
    }
    if(r.resources.bytes!==baseline)throw Error('Packed vertex audit leaked GPU resources');
    return {passed:true,scope:'native vertex fetch readback, exact float32 positions and UVs; SNORM8 normal precision',results,released:true};
}
