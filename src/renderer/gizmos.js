const MAX_VERTICES=16384, STRIDE=8;
function clip(m,p){return [0,1,2,3].map(i=>m[i]*p[0]+m[4+i]*p[1]+m[8+i]*p[2]+m[12+i]);}
const planes=[p=>p[3]+p[0],p=>p[3]-p[0],p=>p[3]+p[1],p=>p[3]-p[1],p=>p[2],p=>p[3]-p[2],p=>p[3]-1e-6];
const screen=(p,w,h)=>[(p[0]/p[3]+1)*w*.5,(1-p[1]/p[3])*h*.5,p[2]/p[3]];
export function projectPoint(vp,p,w,h){const q=clip(vp,p);return q[3]>1e-6&&q[2]>=0&&q[2]<=q[3]?screen(q,w,h):null;}
// Clip in homogeneous coordinates before dividing by W (including near plane).
export function projectSegment(vp,a,b,w,h){
    a=clip(vp,a);b=clip(vp,b);let lo=0,hi=1;
    for(const f of planes){const u=f(a),v=f(b);if(u<0&&v<0)return null;if(u<0)lo=Math.max(lo,u/(u-v));else if(v<0)hi=Math.min(hi,u/(u-v));if(lo>hi)return null;}
    const at=t=>screen(a.map((v,i)=>v+(b[i]-v)*t),w,h);
    return [at(lo),at(hi)];
}
const shader=`
@group(0) @binding(0) var sceneDepth: texture_depth_2d;
struct VertexOut { @builtin(position) pos:vec4f, @location(0) color:vec4f, @location(1) uv:vec2f, @location(2) @interpolate(flat) depthTest:f32 };
@vertex fn vs(@location(0) p:vec4f, @location(1) color:vec4f)->VertexOut {
 var o:VertexOut; o.pos=vec4f(p.xyz,1); o.color=color; o.uv=p.xy*vec2f(.5,-.5)+vec2f(.5); o.depthTest=p.w; return o;
}
@fragment fn fs(i:VertexOut)->@location(0) vec4f {
 if(i.depthTest>.5){let dim=vec2i(textureDimensions(sceneDepth));let p=clamp(vec2i(i.uv*vec2f(dim)),vec2i(0),dim-vec2i(1));if(i.pos.z>textureLoad(sceneDepth,p,0)+.00005){discard;}}
 return i.color;
}`;
// Optional GPU overlay; the caller supplies transient primitives without changing the scene.
export class Gizmos {
    static async create(renderer){
        if(renderer.disposed||renderer.gizmos)throw Error('Gizmos already attached or renderer unavailable');
        const g=new this(renderer),d=renderer.device,m=d.createShaderModule({label:'Gizmo overlay',code:shader});
        g.pipeline=await d.createRenderPipelineAsync({label:'Gizmo overlay',layout:'auto',vertex:{module:m,entryPoint:'vs',buffers:[{arrayStride:32,attributes:[{shaderLocation:0,offset:0,format:'float32x4'},{shaderLocation:1,offset:16,format:'float32x4'}]}]},fragment:{module:m,entryPoint:'fs',targets:[{format:renderer.format,blend:{color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}}}]},primitive:{topology:'triangle-list'}});
        if(renderer.disposed||renderer.gizmos)throw Error('Gizmo attachment cancelled');
        renderer.gizmos=g;return g;
    }
    constructor(renderer){
        this.renderer=renderer;this.enabled=true;this.data=new Float32Array(MAX_VERTICES*STRIDE);this.count=0;this.stats={draws:0,vertices:0,uploadedBytes:0,bufferBytes:0};
    }
    projectPoint(p){return projectPoint(this.vp,p,this.w,this.h);}
    vertex(p,color,depth){if(this.count>=MAX_VERTICES)return;this.data.set([p[0]*2/this.w-1,1-p[1]*2/this.h,Math.max(0,Math.min(1,p[2])),depth?1:0,...color],this.count++*STRIDE);}
    line(a,b,color,width=1,depth=false){
        if(!a||!b||this.count+6>MAX_VERTICES)return;const dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy);if(l<.001)return;
        const ox=-dy/l*width*.5,oy=dx/l*width*.5,A=[a[0]+ox,a[1]+oy,a[2]],B=[a[0]-ox,a[1]-oy,a[2]],C=[b[0]+ox,b[1]+oy,b[2]],D=[b[0]-ox,b[1]-oy,b[2]];
        for(const p of [A,B,C,C,B,D])this.vertex(p,color,depth);
    }
    worldLine(a,b,color,width=1,depth=false){const s=projectSegment(this.vp,a,b,this.w,this.h);if(s)this.line(...s,color,width,depth);return s;}
    screenCircle(p,r,color,width=1,n=20){for(let i=0;i<n;i++){const a=i*2*Math.PI/n,b=(i+1)*2*Math.PI/n;this.line([p[0]+Math.cos(a)*r,p[1]+Math.sin(a)*r,p[2]],[p[0]+Math.cos(b)*r,p[1]+Math.sin(b)*r,p[2]],color,width);}}
    encode(encoder,output){
        this.stats.draws=this.stats.vertices=this.stats.uploadedBytes=0;if(!this.enabled){return;}
        if(!this.count)return;const r=this.renderer,d=r.device,bytes=this.count*32;
        if(!this.buffer||bytes>this.stats.bufferBytes){const size=Math.min(MAX_VERTICES*32,Math.max(4096,2**Math.ceil(Math.log2(bytes))));const next=r.resources.buffer('Gizmo overlay vertices',size,GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST);r.resources.release(this.buffer);this.buffer=next;this.stats.bufferBytes=size;}
        if(this.depthView!==r.depthView){this.group=d.createBindGroup({layout:this.pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:r.depthView}]});this.depthView=r.depthView;}
        d.queue.writeBuffer(this.buffer,0,this.data.subarray(0,this.count*STRIDE));
        const pass=encoder.beginRenderPass({label:'Gizmo overlay',colorAttachments:[{view:output,loadOp:'load',storeOp:'store'}]});pass.setPipeline(this.pipeline);pass.setBindGroup(0,this.group);pass.setVertexBuffer(0,this.buffer);pass.draw(this.count);pass.end();
        Object.assign(this.stats,{draws:1,vertices:this.count,uploadedBytes:bytes});
    }
    dispose(){this.renderer.resources.release(this.buffer);this.buffer=null;this.group=null;this.depthView=null;this.pipeline=null;this.enabled=false;this.stats.bufferBytes=0;if(this.renderer.gizmos===this)this.renderer.gizmos=null;}
}
