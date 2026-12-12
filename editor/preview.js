// Offscreen authoring preview. Uses the existing ECS, PBR renderer and
// project ownership. No separate engine, shader, or persistent GPU preview cache.
import { skinRadius } from '../src/renderer/skinning.js';
import { morphRadius } from '../src/renderer/morph.js';
import { skinWorldScale } from '../src/renderer/skin-lod-policy.js';
import { PREVIEW_SIZE } from './projects.js';
import { readModelDescriptor } from './project-resources.js';
export { PREVIEW_SIZE };
export function previewBounds(root,animation){
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity],stack=[root],spheres=[];
    while(stack.length){
        const e=stack.pop();if(!e.active)continue;
        const c=e.getComponent('render'),mesh=c?.mesh;
        if(c?.enabled&&mesh){
            const m=e.transform.update(),center=mesh.boundsCenter??[0,0,0];
            let localRadius=mesh.boundsRadius??mesh.radius;
            if(mesh.skinAsset&&animation){
                const a=mesh.skinAsset,actor=mesh.skinActor,pose=animation.getPose(actor)??a.bind;
                const weights=mesh.morphState?.sample(actor.getComponent('animator')?.clip,animation.getSampleTime(actor));
                localRadius=skinRadius(a.radius+(weights?morphRadius(a.morph,weights):0),pose.palette,a.usedJoints);
            }
            const radius=localRadius*skinWorldScale(m),position=center.map((_,i)=>m[12+i]+m[i]*center[0]+m[4+i]*center[1]+m[8+i]*center[2]);
            spheres.push({position,radius});
            for(let i=0;i<3;i++){min[i]=Math.min(min[i],position[i]-radius);max[i]=Math.max(max[i],position[i]+radius);}
        }
        for(const child of e.children)stack.push(child);
    }
    if(!min.every(Number.isFinite)||!max.every(Number.isFinite))throw Error('No finite render bounds for preview');
    const center=min.map((x,i)=>x/2+max[i]/2);let radius=.001;
    for(const sphere of spheres)radius=Math.max(radius,Math.hypot(...sphere.position.map((v,i)=>v-center[i]))+sphere.radius);
    if(!Number.isFinite(radius))throw Error('Invalid preview bounds');
    return {center,radius};
}
export function previewPixels(raw,width,height,row,bgra){
    const stride=width*4,result=new Uint8ClampedArray(stride*height);
    if(row===stride)result.set(raw.subarray(0,result.length));
    else for(let y=0;y<height;y++)result.set(raw.subarray(y*row,y*row+stride),y*stride);
    for(let i=0;i<result.length;i+=4){
        if(bgra){const red=result[i];result[i]=result[i+2];result[i+2]=red;}
        result[i+3]=255;
    }
    return result;
}
export function previewCanvas(pixels,size=PREVIEW_SIZE){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=size;canvas.getContext('2d').putImageData(new ImageData(pixels,size,size),0,0);return canvas;
}
// View offsets are in degrees; zoom is relative to the canonical thumbnail.
export function previewView(view){
    const dir=[-.53,.36,-.768];
    if(view===undefined)return {dir,zoom:1};
    const {yaw,pitch,zoom}=view;
    if(![yaw,pitch,zoom].every(Number.isFinite)||Math.abs(yaw)>180||pitch< -80||pitch>60||zoom<.5||zoom>2)throw Error('Invalid preview view');
    if(yaw===0&&pitch===0)return {dir,zoom};
    const length=Math.hypot(...dir),a=Math.atan2(dir[0],dir[2])+yaw*Math.PI/180,b=Math.asin(dir[1]/length)+pitch*Math.PI/180;
    return {dir:[Math.sin(a)*Math.cos(b)*length,Math.sin(b)*length,Math.cos(a)*Math.cos(b)*length],zoom};
}
export async function previewAsset3D(resources,id,sceneRoot,gizmos,{signal,mesh=false,clip=false,view,residentKind}={}){
    if(residentKind!==undefined&&!['mesh','material'].includes(residentKind))throw Error('Invalid resident preview kind');
    const {dir,zoom}=previewView(view);
    const engine=resources.engine,r=engine.renderer,d=engine.device,owned=r.resources,retained=new Set(resources.loaded.keys()),size=PREVIEW_SIZE,row=Math.ceil(size*4/256)*256;
    const previous={running:engine.running,sceneEnabled:sceneRoot.enabled,gizmos:gizmos.enabled,post:r.postprocessing.enabled,background:r.environment.background,ambient:r.environment.ambient,weather:r.environment.weather.enabled,fog:r.fog,clear:r.clearColor,tonemap:r.tonemap,exposure:r.exposure,debug:r.lod.debug};
    let group,modelRoot,modelEnabled,output,staging,pixels,scope=false,isolated=false,metrics,animationSnapshot;
    const begin=performance.now();let loadMs;
    try{
        // Loading can yield; do not stop the viewport until all assets are ready.
        const descriptor=mesh||clip?await readModelDescriptor(resources,id,mesh,signal):null;
        const item=residentKind?null:await resources.load(descriptor?.source??id,{signal,forPreview:true});signal?.throwIfAborted();
        const resident=residentKind?resources.assets.get(id):null;
        if(residentKind&&!(residentKind==='mesh'?r.meshes:r.materials).has(resident))throw Error('Resident preview resource unavailable');
        loadMs=performance.now()-begin;
        if(engine.disposed||engine.deviceLoss)throw Error('Editor closed');
        if(!/^(rgba8unorm|bgra8unorm)(-srgb)?$/.test(r.format))throw Error('Unsupported preview output format');
        engine.stop();isolated=true;sceneRoot.setEnabled(false);gizmos.enabled=false;
        r.postprocessing.enabled=false;r.environment.background=false;r.environment.ambient={color:[1,1,1],intensity:.55};r.environment.weather.enabled=false;r.fog={...r.fog,enabled:false};r.clearColor=[.035,.04,.05,1];r.tonemap='neutral';r.exposure=1;r.lod.debug=false;
        group=engine.createActant('Asset preview');
        let subject=group;
        if(residentKind){
            group.addComponent('render',{mesh:residentKind==='mesh'?resident:resources.assets.get('sphere'),material:residentKind==='material'?resident:resources.assets.get('matte'),castShadows:false,receiveShadows:false});
        }else if(mesh){
            const materials=new Map(),stack=[item.model.root];while(stack.length){const e=stack.pop(),c=e.getComponent('render');if(c)materials.set(c.mesh,c.material);for(const child of e.children)stack.push(child);}
            for(let i=0;i<descriptor.primitives.length;i++){const mesh=item.model.getStaticMesh(descriptor.index,i);if(!mesh||!materials.has(mesh)){if(item.nativeInstance)throw Error('Skinned mesh preview requires the full model');continue;}const e=engine.createActant('Preview primitive');group.addChild(e);e.addComponent('render',{mesh,material:materials.get(mesh),castShadows:false,receiveShadows:false});}
        }else if(item.kind==='model'){modelRoot=item.model.root;modelEnabled=modelRoot.enabled;modelRoot.setEnabled(true);subject=modelRoot;}
        else if(item.kind==='material')group.addComponent('render',{mesh:resources.assets.get('sphere'),material:item.material,castShadows:false,receiveShadows:false});
        else throw Error('Unsupported 3D preview asset');
        let animation=null;
        if(modelRoot&&item.nativeInstance){
            animation=engine.animation;
            // The scene is disabled; preserve its frame cache while sampling the temporary rig.
            animationSnapshot={animation,frame:animation.frame,frameId:animation.frameId,stats:animation.stats};
            const clips=item.model.animations;
            const index=clip?clips.findIndex(a=>a.sourceIndex===descriptor.index):0;
            if(clip&&index<0)throw Error('Animation is not supported by the GLB importer');
            if(clips.length){const seek=clip?clips[index].duration/4:0;item.model.playAnimation(index,{playing:false,loop:false,seek});}
            animation.update(0);
        }else if(clip)throw Error('Expected animated GLB');
        const {center,radius}=previewBounds(subject,animation),camera=engine.createActant('Preview camera');group.addChild(camera);
        const fov=40,distance=radius/Math.sin(fov*Math.PI/360)*1.1/zoom;
        camera.transform.setPosition(...center.map((v,i)=>v+dir[i]*distance));camera.addComponent('camera',{target:center,fov,near:Math.max(.0001,distance-radius*1.2),far:distance+radius*2});
        for(const [type,direction,intensity] of [['directional',[.5,-.7,.5],3]]){
            const light=engine.createActant('Preview '+type);group.addChild(light);light.addComponent('light',{type,direction,intensity,color:[1,1,1],castShadows:false});
        }
        d.pushErrorScope('validation');scope=true;
        output=owned.texture('asset preview output',{size:[size,size],format:r.format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC},size*size*4);
        staging=owned.buffer('asset preview readback',row*size,GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ);
        const renderStart=performance.now();r.render(camera,null,{width:size,height:size,view:output.createView()});
        const submitMs=performance.now()-renderStart,encoder=d.createCommandEncoder();encoder.copyTextureToBuffer({texture:output},{buffer:staging,bytesPerRow:row,rowsPerImage:size},[size,size]);d.queue.submit([encoder.finish()]);
        await staging.mapAsync(GPUMapMode.READ);
        try{signal?.throwIfAborted();pixels=previewPixels(new Uint8Array(staging.getMappedRange()),size,size,row,r.format.startsWith('bgra'));}finally{staging.unmap();}
        metrics={submitMs,readbackMs:performance.now()-renderStart,outputBytes:size*size*4,stagingBytes:row*size};
        scope=false;const error=await d.popErrorScope();if(error)throw Error(error.message);signal?.throwIfAborted();
    }finally{
        try{
            try{if(scope)await d.popErrorScope();}finally{
                if(staging)owned.release(staging);if(output)owned.release(output);
                if(animationSnapshot){const {animation,frame,frameId,stats}=animationSnapshot;Object.assign(animation,{frame,frameId,stats});}
                if(modelRoot&&!modelRoot.destroyed)modelRoot.setEnabled(modelEnabled);
                group?.destroy();resources.releaseExcept(retained);
            }
        }finally{
            if(isolated){
                sceneRoot.setEnabled(previous.sceneEnabled);gizmos.enabled=previous.gizmos;r.postprocessing.enabled=previous.post;r.environment.background=previous.background;r.environment.ambient=previous.ambient;r.environment.weather.enabled=previous.weather;r.fog=previous.fog;r.clearColor=previous.clear;r.tonemap=previous.tonemap;r.exposure=previous.exposure;r.lod.debug=previous.debug;
                if(!engine.disposed&&!engine.deviceLoss){
                    try{if(engine.camera?.active)r.render(engine.camera);}finally{if(previous.running)engine.startPreview();}
                }
            }
        }
    }
    signal?.throwIfAborted();
    return {canvas:previewCanvas(pixels,size),pixels,width:size,height:size,metrics:{...metrics,loadMs,totalMs:performance.now()-begin}};
}

// Shared renderer: one active capture, deduplicated by asset ID. Selection
// promotes queued work, but never restarts an already running capture.
export class PreviewQueue {
    constructor(canRun=()=>true,delay=80){this.canRun=canRun;this.delay=delay;this.pending=new Map();this.active=null;this.timer=null;this.readyAt=0;}
    request(id,run,priority=0){
        if(priority===2){
            for(const job of this.pending.values())if(job.priority===2)job.priority=0;
            // A click must not inherit the idle delay of speculative work.
            if(this.timer!==null){clearTimeout(this.timer);this.timer=null;}
        }
        if(this.active?.id===id&&!this.active.controller.signal.aborted)return this.active.task;
        let job=this.pending.get(id);
        if(!job){
            if(!this.pending.size&&!this.active)this.readyAt=Math.max(this.readyAt,performance.now()+this.delay);
            job={id,run,controller:new AbortController(),priority,queuedAt:performance.now()};
            job.task=new Promise((resolve,reject)=>{job.resolve=resolve;job.reject=reject;});
            job.task.catch(()=>{});this.pending.set(id,job);
        }else job.priority=Math.max(job.priority,priority);
        this.kick();return job.task;
    }
    retain(ids){
        for(const [id,job] of this.pending)if(!ids.has(id)){
            this.pending.delete(id);job.controller.abort();job.reject(job.controller.signal.reason);
        }
    }
    cancel(){
        clearTimeout(this.timer);this.timer=null;this.retain(new Set());
        this.active?.controller.abort();return this.active?.task;
    }
    kick(){
        if(!this.pending.size||this.active||this.timer!==null||!this.canRun())return;
        let delay=Math.max(0,this.readyAt-performance.now());
        for(const job of this.pending.values())if(job.priority===2){delay=0;break;}
        this.timer=setTimeout(()=>{
            this.timer=null;if(!this.pending.size||this.active||!this.canRun())return;
            let job=this.pending.values().next().value;
            for(const candidate of this.pending.values()){
                if(candidate.priority>job.priority)job=candidate;
                if(job.priority===2)break;
            }
            this.pending.delete(job.id);this.active=job;
            // Only captures (or failed jobs) consume the background cooldown.
            const finish=(cached=false)=>{if(!cached)this.readyAt=performance.now()+this.delay;this.active=null;this.kick();};
            Promise.resolve().then(()=>job.run(job.controller.signal,{queueMs:performance.now()-job.queuedAt,priority:job.priority})).then(value=>{
                finish(value?.metrics?.cached===true&&!job.controller.signal.aborted);if(job.controller.signal.aborted)job.reject(job.controller.signal.reason);else job.resolve(value);
            },error=>{finish();job.reject(error);});
        },delay);
    }
}
