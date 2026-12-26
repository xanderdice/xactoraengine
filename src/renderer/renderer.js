import {yieldToTask} from '../core/cooperative-work.js';
import {vertexLayouts,vertexStride,packVertices,VERTEX_CHUNK,PACK_MIN_VERTICES,createVertexVariants,meshPipeline} from '../gpu/vertex-layout.js';
import { cameraViewTarget } from '../core/camera.js';
import {GaussianSplatRenderer} from './gaussian-splat.js';
import {ParticleSystem} from './particles.js';
import {isSolidBoxGeometry,geometryBounds} from './geometry.js';
import { SkinningManager } from './skinning.js';
import { skinWorldScale } from './skin-lod-policy.js';
import {windStrength,windLODFlag,windBatchBounds,windBatchMayDeform,windBatchOnlyImpostors} from './wind.js';
import { CAMERA_BASE_BYTES, CAMERA_BYTES, fogPreset, fogUniform, fogAmount } from './fog.js';
import { lightmappingFields, SPECULAR_COLOR, SPECULAR_FACTOR, SPECULAR_MODE, SPECULAR_MAP, SPECULAR_COLOR_MAP, specularPolicy, alphaPolicy, materialBatch, canOcclude, depthSourceEnabled, occluderFlag, sortTransparent, pbrLayout, customSurfaceShader, lightmapRect, bakedReceiver, writeLightmapChart, directBakeState } from './material-policy.js';
import { TransparentOrder, useOrderedTransparency } from './transparent-order.js';
import { PostProcessing } from './postprocessing.js';
import {renderingFields} from './post-presets.js';
import { lodFlags,captureBakeLighting,matchesBakeLighting } from './mobility.js';
import { ImpostorManager } from './impostors.js';
import { LODJobs } from '../assets/lod-jobs.js';
import { LODManager } from './lod.js';
import { TextureManager, textureFormat, packLightmapRGB9E5, parseKTX2 } from '../gpu/textures.js';
import { EnvironmentManager, skyWGSL, videoSkyWGSL, half, backgroundFields } from './environment.js';
import { GPUProfiler, CPUFrameProfiler } from '../gpu/profiler.js';
import { ClusterManager } from './clusters.js';
import { buf, makeGroup } from '../gpu/bindings.js';
import { ResourcePolicy, staticLODBytes } from '../gpu/resource-policy.js';
import { Resources, checkedGPU, releaseStaticMesh, materialUsesTexture } from '../gpu/resources.js';
import { perspective, lookAt, multiply, frustumPlanes, normalize, sphereVisible, matrixScaleBound } from '../core/math.js';
import { RenderGraph } from './graph.js';
import { cullingWGSL, orderedCullingWGSL, renderWGSL, pbrShader, shadowWGSL, maskedShadowWGSL } from './shaders.js';
import { ShadowManager, extendShadowBounds, resetShadowBounds } from './shadows.js';
import { OcclusionManager } from './occlusion.js';
import { INSTANCE, INSTANCE_FLOATS, INSTANCE_BYTES, INDIRECT_BYTES, INDIRECT_FRUSTUM_OFFSET, indirectData, summarizeGeometry, visibilityWords } from './visibility-metrics.js';
const INITIAL_LIGHTS = 32;
const bufferUsage = () => GPUBufferUsage;
// The ordered texture list is also the ownership/residency dependency list.
function materialTextures(fallback, texture, normal, orm, lightmap, ao, emission, specular, specularColor) {
    const textures = [texture, normal || fallback, orm || fallback];
    if (lightmap) textures.push(lightmap);
    if (ao) textures.push(ao);
    if (emission) textures.push(emission);
    if (specular) textures.push(specular);
    if (specularColor) textures.push(specularColor);
    return textures;
}
// One synchronous binding transaction may reference the same texture in
// several slots or groups. Reuse its identical default view within that
// transaction only; a replacement or rollback never retains a cached view.
function materialViewResolver(){
    const views=new Map();
    return texture=>{
        if(!views.has(texture))views.set(texture,texture.createView());
        return views.get(texture);
    };
}
// Slots are derived from resident batches; no world scan on transform edits.
function releaseInstanceSlots(renderer,b){
    for(const c of b.items){const t=c.actant.transform;if(renderer.instanceSlots?.get(t)?.b===b)renderer.instanceSlots.delete(t);}
}
function invalidateInstance(renderer,t){
    const slot=renderer.instanceSlots?.get(t);
    if(slot&&!slot.b.fullInstanceUpload){slot.b.dirtyIndices.add(slot.i);(renderer.dirtyBatches??=new Set()).add(slot.b);}
}
function meshUV2(geometry){
    if (!geometry.vertices.length || geometry.vertices.length % 8 || !geometry.indices.length || !Number.isFinite(geometry.radius) || geometry.radius < 0)throw Error('Invalid geometry');
    const uv2=geometry.uv2;
    if(uv2!==undefined&&(!(uv2 instanceof Float32Array)||uv2.length!==geometry.vertices.length/4))throw Error('Invalid UV2');
    return uv2;
}
function publishMesh(renderer,geometry,bounds,vertex,index,uv2Buffer,{autoLOD=false,lodOptions={},consumeGeometry=false,rigidGLB=false},vertexStride=32){
    const mesh={
        id:renderer.nextId++,
        vertex,
        index,
        vertexStride,
        indexCount:geometry.indices.length,
        vertexCount:geometry.vertices.length/8,
        indexFormat:geometry.indices instanceof Uint32Array?'uint32':'uint16',
        radius:geometry.radius,
        bounds,
        lodErrorRatio:geometry.lodErrorRatio
    };
    if(uv2Buffer)mesh.uv2=uv2Buffer;
    if(isSolidBoxGeometry(geometry))mesh.solidBox=true;
    if(rigidGLB)mesh.rigidGLB=true;
    renderer.meshes.add(mesh);
    if(autoLOD)mesh.lodReady=geometry.uv2&&lodOptions.allowUV2!==true?Promise.resolve([]):renderer.generateLOD(mesh,geometry,lodOptions,consumeGeometry).catch(error=>{
        mesh.lodError=String(error.message||error);
        return [];
    });
    return mesh;
}
export class Renderer {
    constructor(device, canvas, world, stableVisibility=true, memoryHint) {
        this.device = device;
        this.canvas = canvas;
        this.world = world;
        this.resources = new Resources(device);
        this.resourcePolicy=new ResourcePolicy(this.resources,memoryHint);
        this.profiler = new GPUProfiler(device,this.resources);
        this.cpuProfiler = new CPUFrameProfiler();
        this.skinning=new SkinningManager(this);
        this.particles=new ParticleSystem(this);this.splats=new GaussianSplatRenderer(this);
        this.context = canvas.getContext('webgpu');
        if (!this.context)
            throw Error('Cannot create WebGPU context');
        this.format = navigator.gpu.getPreferredCanvasFormat();
        this.context.configure({ device, format: this.format, alphaMode: 'opaque' });
        this.batches = new Map();
        this.dirtyBatches=new Set();
        this.bakedLightingBatches=new Set();
        this._bakingLights=lightmappingFields.bakingLights.value;
        this.transparentBatchingEnabled=true;
        this.transparentOrder=new TransparentOrder();
        this.meshes = new Set();
        this.vertexVariants=new Map();
        this.materials = new Set();
        this.textureManager = new TextureManager(device,this.resources,h=>this.refreshTexture(h));
        this.textureManager.compactSources=this.resourcePolicy.plan.tier==='small';
        this.textureStreamingEnabled=false;this.textureStreamingTime=-Infinity;this.textureStreamingScan=null;
        this.materialStreamingEnabled=false;this.textureIdleSince=null;
        this.nextId = 1;
        this.lodJobs=new LODJobs();
        this.disposed=false;
        this.resolutionScale = 1;
        this.pixelRatio = Math.min(devicePixelRatio || 1, 2);
        this.culling = true;
        this.opaqueBundles = false; // enable only after a matched native comparison
        this.stableVisibility = stableVisibility !== false; // preserve source order by default
        this.lightCulling = true;
        this.geometryMetricsInterval = 0; // opt-in; milliseconds between asynchronous samples
        this.geometryMetrics = null;
        this.geometrySampleTime = -Infinity;
        this.geometryPending = null;
        this.captureGeometry = false;
        this.renderSerial = 0;
        this.tonemap = renderingFields.tonemap.value;
        this.exposure = renderingFields.exposure.value;
        this.fog = {enabled:false,...fogPreset()};
        this.clearColor = backgroundFields.color.value.slice();
        this.stats = {};
        this.view = new Float32Array(16);
        this.proj = new Float32Array(16);
        this.vp = new Float32Array(16);
        this.cameraData = new ArrayBuffer(CAMERA_BYTES);
        this.cameraF = new Float32Array(this.cameraData);
        this.cameraU = new Uint32Array(this.cameraData);
        this.lightData = new Float32Array(INITIAL_LIGHTS * 16);
        this.lightUploadedCount=0;
        this.maxLocalLights = 4096;
        this.revision = -1;
        this.instanceStride = INSTANCE_BYTES;
        this.casterRevision = 0;
        this.occluderRevision = 0;
        this.width = 0;
        this.height = 0;
    }
    async init() {
        const d = this.device, u = bufferUsage(), r = this.resources;
        // WebGPU compilation is asynchronous, but its surrounding native calls
        // and JS continuations can run in a single task. Give a visible UI
        // opportunities to paint without changing pipeline dependencies.
        const checkpoint=()=>globalThis.document&&!globalThis.document.hidden?yieldToTask():undefined;
        await checkpoint();
        this.cameraBuffer = r.buffer('camera', CAMERA_BYTES, u.UNIFORM | u.COPY_DST);
        this.lightBuffer = r.buffer('lights', this.lightData.byteLength, u.STORAGE | u.COPY_DST);
        this.sampler = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', maxAnisotropy: 4 });
        this.white = this.createTexture(1, 1, new Uint8Array([255, 255, 255, 255]), {pinned:true});
        this.whiteLinear = this.createTexture(1, 1, new Uint8Array([255,255,255,255]), {colorSpace:'linear',pinned:true});
        const module = async (code, label) => {
            const m = d.createShaderModule({ code, label });
            const info = await m.getCompilationInfo();
            const errors = info.messages.filter(x => x.type === 'error');
            if (errors.length)
                throw Error(`${label}: ${errors.map(x => `${x.lineNum}: ${x.message}`).join('\n')}`);
            return m;
        };
        this.compileModule=module;
        const types=['uniform','read-only-storage','storage','storage'];
        this.visibilityLayout=d.createPipelineLayout({bindGroupLayouts:[d.createBindGroupLayout({entries:types.map((type,binding)=>({binding,visibility:GPUShaderStage.COMPUTE,buffer:{type}}))})]});
        const [c, m, sh] = await Promise.all([module(cullingWGSL, 'culling'), module(renderWGSL, 'PBR'), module(shadowWGSL, 'shadow depth')]);
        const vertex={module:m,entryPoint:'vs',buffers:[vertexLayouts[32]]};
        const layout=pbrLayout(d);
        const descriptor={
            layout,
            vertex,
            fragment:{module:m,entryPoint:'fs',targets:[{format:'rgba16float'}]},
            primitive:{topology:'triangle-list',cullMode:'none'},
            depthStencil:{format:'depth32float',depthWriteEnabled:true,depthCompare:'less'}
        };
        const blend={color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha',operation:'add'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha',operation:'add'}};
        this.pbrDescriptor=descriptor;this.pbrBlend=blend;this.customPipelines=new Map();
        const mask=await module(maskedShadowWGSL,'Masked shadow');
        const V=GPUShaderStage.VERTEX,F=GPUShaderStage.FRAGMENT;
        const shadowEntries=[{binding:0,visibility:V,buffer:{type:'uniform'}},{binding:1,visibility:V,buffer:{type:'read-only-storage'}},{binding:2,visibility:V,buffer:{type:'read-only-storage'}}];
        const rigidDepthLayout=d.createBindGroupLayout({entries:shadowEntries});
        const shadowLayout=d.createPipelineLayout({bindGroupLayouts:[d.createBindGroupLayout({entries:[...shadowEntries,{binding:3,visibility:V,buffer:{type:'uniform'}}]})]});
        const maskLayout=d.createPipelineLayout({bindGroupLayouts:[rigidDepthLayout,d.createBindGroupLayout({entries:[{binding:0,visibility:F,buffer:{type:'uniform'}},{binding:1,visibility:F,texture:{sampleType:'float'}},{binding:2,visibility:F,sampler:{type:'filtering'}}]})]});
        const occluderLayout=d.createPipelineLayout({bindGroupLayouts:[rigidDepthLayout]});
        const variants=descriptor=>createVertexVariants(this,descriptor);
        [this.compute,this.pipeline,this.blendPipeline,this.shadowPipeline,this.maskedShadowPipeline,this.windPipeline,this.occluderPipeline]=await Promise.all([
            d.createComputePipelineAsync({layout:this.visibilityLayout,compute:{module:c,entryPoint:'main'}}),
            variants(descriptor),
            variants({...descriptor,fragment:{...descriptor.fragment,targets:[{format:'rgba16float',blend}]},depthStencil:{...descriptor.depthStencil,depthWriteEnabled:false}}),
            variants({
            layout:shadowLayout,
            vertex:{module:sh,entryPoint:'vs',buffers:[{arrayStride:32,attributes:[{shaderLocation:0,offset:0,format:'float32x3'}]}]},
            primitive:descriptor.primitive,
            depthStencil:descriptor.depthStencil
        }),
            variants({
            layout:maskLayout,
            vertex:{module:mask,entryPoint:'vs',buffers:[{arrayStride:32,attributes:[{shaderLocation:0,offset:0,format:'float32x3'},{shaderLocation:2,offset:24,format:'float32x2'}]}]},
            fragment:{module:mask,entryPoint:'fs',targets:[]},
            primitive:descriptor.primitive,
            depthStencil:descriptor.depthStencil
        }),
            variants({...descriptor,vertex:{...vertex,constants:{USE_WIND:1}}}),
            variants({
            label:"Rigid occluder depth",
            layout:occluderLayout,
            vertex:{module:sh,entryPoint:"rigid",buffers:[{arrayStride:32,attributes:[{shaderLocation:0,offset:0,format:"float32x3"}]}]},
            primitive:descriptor.primitive,
            depthStencil:descriptor.depthStencil
        })
        ]);
        await checkpoint();
        await this.skinning.init(module);
        this.environment = new EnvironmentManager(this);
        this.clusters = new ClusterManager(this);
        await this.clusters.init(module);
        const skyModule=await module(skyWGSL,'HDR sky');
        this.skyPipeline=await d.createRenderPipelineAsync({
            layout:'auto',
            vertex:{module:skyModule,entryPoint:'vs'},
            fragment:{module:skyModule,entryPoint:'fs',targets:[{format:'rgba16float'}]},
            depthStencil:{format:'depth32float',depthWriteEnabled:false,depthCompare:'equal'}
        });
        await checkpoint();
        this.shadows = new ShadowManager(this);
        this.occlusion = new OcclusionManager(this);
        this.lod = new LODManager(this);
        await this.lod.init(module);
        this.impostors=new ImpostorManager(this);
        await this.impostors.init(module);
        await this.occlusion.init(c,module);
        if(this.stableVisibility)await this.prepareOrderedVisibility();
        await checkpoint();
        this.postprocessing=new PostProcessing(this);
        await this.postprocessing.init(module);
        this.graph = new RenderGraph().add('skinning',{enabled:()=>this.skinning.pending.length>0,run:ctx=>this.skinning.render(ctx.encoder)}).add('shadows',{after:['skinning'],run:ctx=>this.shadows.render(ctx.encoder),enabled:()=>this.shadows.views.length>0}).add('occluderDepth',{after:['shadows'],enabled:()=>this.occlusion.active&&this.occlusion.dirty,run:ctx=>this.occlusion.renderDepth(ctx.encoder)}).add('hiZ',{after:['occluderDepth'],enabled:()=>this.occlusion.active&&this.occlusion.dirty,run:ctx=>this.occlusion.build(ctx.encoder)}).add('visibility', { after:['hiZ'],run: ctx => this.cull(ctx.encoder), enabled: () => this.batches.size > 0 }).add('lod',{after:['visibility'],run:ctx=>this.lod.render(ctx.encoder)}).add('clusters', {after:['visibility'],enabled:()=>this.clusters.active,run:ctx=>this.clusters.render(ctx.encoder)}).add('gaussianSplats',{after:['shadows'],enabled:()=>!!this.splats?.count,run:ctx=>this.splats.encode(ctx.encoder)}).add('opaque', { after: ['lod','visibility','shadows','clusters','gaussianSplats'], run: ctx => this.opaque(ctx.encoder) }).add('postprocessing',{after:['opaque'],enabled:()=>this.postprocessing.hasPasses,run:ctx=>this.postprocessing.render(ctx.encoder)}).add('present', { after: ['postprocessing'], run: ctx => this.postprocessing.present(ctx.encoder,ctx.outputView) });
        return this;
    }
    createTexture(width,height,rgba,options={}) {return this.textureManager.rgba(width,height,rgba,options);}
    async loadKTX2(input,options={}) {return this.textureManager.ktx2(input,options);}
    // RGB irradiance in linear units, converted once during preparation.
    createLightmap(width,height,rgb,{format='rgba16float',owner=null,shadowMask=null}={}) {
        const limit=this.device.limits.maxTextureDimension2D;
        if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width>limit||height>limit||!(rgb instanceof Float32Array)||rgb.length!==width*height*3||!rgb.every(v=>Number.isFinite(v)&&v>=0&&v<=65504))throw Error('Invalid lightmap irradiance');
        if(!['auto','rgba16float','rgb9e5ufloat'].includes(format))throw Error('Invalid lightmap format');
        if(shadowMask!==null){
            if(!(shadowMask instanceof Uint8Array)||shadowMask.length!==width*height||!shadowMask.every(v=>v<=1))throw Error('Invalid lightmap shadow mask');
            if(format!=='rgba16float')throw Error('Shadow mask requires RGBA16F; no automatic expansion of RGB formats');
        }
        const budget=this.textureManager.budgetBytes;
        if(width*height*(format==='rgba16float'?8:4)>budget)throw Object.assign(Error('Lightmap exceeds texture budget'),{code:'TEXTURE_BUDGET'});
        if(format!=='rgba16float'){
            const packed=packLightmapRGB9E5(rgb);
            if(packed)return this.textureManager.create({format:textureFormat(123),levels:[{width,height,data:packed}]},{owner});
            if(format==='rgb9e5ufloat')throw Error('Lightmap RGB9E5 exceeds precision budget');
        }
        if(width*height*8>budget)throw Object.assign(Error('Lightmap exceeds texture budget'),{code:'TEXTURE_BUDGET'});
        const pixels=new Uint16Array(width*height*4);
        for(let i=0,j=0;i<pixels.length;i+=4,j+=3){
            pixels[i]=half(rgb[j]);
            pixels[i+1]=half(rgb[j+1]);
            pixels[i+2]=half(rgb[j+2]);
            pixels[i+3]=shadowMask===null||shadowMask[j/3]===1?0x3c00:0;
        }
        return this.textureManager.create({format:textureFormat(97),levels:[{width,height,data:new Uint8Array(pixels.buffer)}]},{owner});
    }
    // Shared native format selection for standalone and regional lightmaps.
    // Return null only for a valid asset unsupported by this device.
    nativeLightmapSource(width,height,ktx2){
        const limit=this.device.limits.maxTextureDimension2D;
        if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width>limit||height>limit)throw Error('Invalid lightmap dimensions');
        const source=parseKTX2(ktx2),f=source.format;
        if(!f||!['rgba16float','rgb9e5ufloat','bc6h-rgb-ufloat'].includes(f.name)||source.supercompression!==0||source.levels.length!==1||source.width!==width||source.height!==height)throw Error('Invalid native HDR lightmap KTX2');
        return (!f.feature||this.device.features.has(f.feature))&&this.textureManager.validBase(f,source.levels[0])?source:null;
    }
    // Prepared HDR variants, selected once at asset load. Never decode a native
    // compressed atlas on CPU or fetch the RGB fallback on a compatible GPU.
    async loadLightmap({width,height,ktx2=null,rgb=null,format='auto',owner=null}={}) {
        const limit=this.device.limits.maxTextureDimension2D;
        if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width>limit||height>limit)throw Error('Invalid lightmap dimensions');
        if(!['auto','rgba16float','rgb9e5ufloat'].includes(format))throw Error('Invalid lightmap fallback format');
        const source=ktx2===null?null:this.nativeLightmapSource(width,height,ktx2);
        if(source)return this.textureManager.create(source,{owner});
        if(rgb===null)throw Error('Compatible lightmap fallback required');
        const pixels=typeof rgb==='function'?await rgb():rgb;
        return this.createLightmap(width,height,pixels,{format,owner});
    }
    get bakingLights(){return this._bakingLights??lightmappingFields.bakingLights.value;}
    set bakingLights(mode){
        if(!lightmappingFields.bakingLights.options.includes(mode))throw Error('bakingLights must be autobake or off');
        if(mode!==this.bakingLights){
            this._bakingLights=mode;
            this.world.touch();
        }
    }
    // Caller supplies authored total irradiance and explicit receiver charts.
    // Null uninstalls; stale inputs automatically fall back to realtime.
    setDirectBake(config){
        if(config===null){this.directBake=null;return;}
        if(!config?.snapshot||!config.light||!Array.isArray(config.receivers))throw Error('Direct bake requires snapshot, directional light and receiver claims');
        if(config.mode!==undefined&&!['direct','shadowMask'].includes(config.mode))throw Error('Invalid direct bake mode');
        const candidate={mode:config.mode,snapshot:config.snapshot,light:config.light,receivers:config.receivers.map(c=>({receiver:c.receiver,atlas:c.atlas,rect:Array.from(c.rect??[])}))};
        const state=directBakeState(this,candidate);if(!state.active)throw Error('Direct bake: '+state.reason);
        this.directBake=candidate;const {staticCasters,...report}=state;return report;
    }
    // A chart is valid for this receiver placement, mesh and material only.
    setLightmapChart(actant,rect,worldMatrix=null){
        const c=actant.getComponent('render');
        if(actant.world!==this.world||!c||actant.destroyed)throw Error('Lightmap chart requires a render receiver in this world');
        if(rect!==null&&(!c.material?.instanceAtlas||!c.mesh||!bakedReceiver(c,c.mesh,'autobake',windStrength(c)>0)))throw Error('Lightmap chart requires a static atlas receiver');
        if(worldMatrix!==null&&(worldMatrix.length!==16||!Array.from(worldMatrix).every(Number.isFinite)))throw Error('Invalid authored lightmap placement');
        const chart=rect===null?null:Object.freeze({
            rect:Object.freeze(lightmapRect(c.material.lightmap,rect)),
            matrix:Object.freeze(Array.from(worldMatrix??actant.transform.update())),
            origin:worldMatrix===null?this.world.origin:Object.freeze([0,0,0]),
            material:c.material,
            mesh:c.mesh
        });
        actant.updateComponent('render',{lightmapChart:chart});
    }
    async prepareLightmapPipeline(instanceAtlas=false){
        if(this.disposed)throw Error('Renderer disposed');
        if(instanceAtlas)await this.prepareLightmapPipeline();
        const key=instanceAtlas?'atlasPipeline':'lightmapPipeline',taskKey=key+'Task';
        if(!this[taskKey])this[taskKey]=(async()=>{
            const d=this.device,base=this.pbrDescriptor;let m,validation;
            this.irradianceSampler??=d.createSampler({magFilter:"linear",minFilter:"linear",mipmapFilter:"nearest",addressModeU:"clamp-to-edge",addressModeV:"clamp-to-edge",maxAnisotropy:1});
            d.pushErrorScope('validation');
            try{
                m=d.createShaderModule({code:pbrShader(true,instanceAtlas),label:instanceAtlas?'PBR instanced irradiance atlas':'PBR baked indirect irradiance'});
            }finally{
                validation=await d.popErrorScope();
            }
            if(validation)throw Error(validation.message);
            const info=await m.getCompilationInfo(),errors=info.messages.filter(x=>x.type==='error');
            if(errors.length)throw Error(errors.map(x=>`${x.lineNum}: ${x.message}`).join('\n'));
            const pipeline=await createVertexVariants(this,{
                ...base,
                layout:pbrLayout(d,GPUShaderStage,instanceAtlas?this.lightmapPipeline:this.pipeline,instanceAtlas),
                vertex:{...base.vertex,module:m,buffers:[...base.vertex.buffers,{arrayStride:8,attributes:[{shaderLocation:3,offset:0,format:'float32x2'}]}]},
                fragment:{...base.fragment,module:m}
            });
            if(this.disposed)throw Error('Renderer disposed');return this[key]=pipeline;
        })();
        const task=this[taskKey];try{return await task;}catch(error){if(this[taskKey]===task)this[taskKey]=null;throw error;}
    }
    async createLightmappedMaterial(options={}) {
        if(!options.lightmap)throw Error('Lightmap required');
        await this.prepareLightmapPipeline(options.lightmap.instanced===true);
        if(this.disposed)throw Error('Renderer disposed');return this.createMaterial(options);
    }
    // A regional atlas uses the authored base material, never modifies it.
    createLightmapVariant(base,atlas){
        if(!this.materials.has(base)||base.lightmap||base.water||base.customPipeline||base.alphaMode!=='opaque'||base.data[7]>.5)throw Error('Regional lightmap requires an opaque lit base material');
        const a=base.data,[texture,normal,orm]=base.textures;
        return this.createMaterial({
            color:a.subarray(0,4),
            metallic:a[4],
            roughness:a[5],
            emissive:a[6],
            emissiveColor:a.subarray(16,19),
            emissiveMap:base.emissiveMap,
            workflow:base.workflow,
            specularFactor:a[SPECULAR_FACTOR],
            specularColor:a.subarray(SPECULAR_COLOR,SPECULAR_FACTOR),
            specularMap:base.specularMap,
            specularColorMap:base.specularColorMap,
            weatherExposure:base.weatherExposure,
            lightingModel:a[7]<0?'lambert':'pbr',
            specularAA:a[7]===.25,
            texture,
            normalMap:a[8]?normal:null,
            ormMap:(a[9]&1)?orm:null,
            aoMap:base.aoMap,
            normalScale:a[10],
            aoStrength:a[11],
            alphaMode:base.alphaMode,
            alphaCutoff:base.alphaCutoff,
            lightmap:{texture:atlas,instanced:true}
        });
    }
    bindMaterial(material,lightmapped=false,pipeline=lightmapped?this.lightmapPipeline:this.pipeline,view=materialViewResolver()) {
        const [texture,normal,orm]=material.textures;
        return makeGroup(this.device,pipeline,1,[buf(material.buffer),view(texture),this.sampler,view(normal),view(orm),view(material.aoMap||this.whiteLinear),view(material.emissiveMap||this.white),view(material.specularMap||this.whiteLinear),view(material.specularColorMap||this.white),...(lightmapped?[view(material.lightmap),this.irradianceSampler]:[])]);
    }
    // Stage every dependent group before publishing any: TextureManager can
    // roll back a failed texture replacement without leaving stale GPU views.
    buildMaterialGroups(material,view=materialViewResolver()) {
        const groups = { group: this.bindMaterial(material,false,this.pipeline,view) };
        if (material.lightmap) groups.lightmapGroup = this.bindMaterial(material,true,this.lightmapPipeline,view);
        if (material.alphaMode === 'mask') {
            groups.shadowGroup = makeGroup(this.device, this.maskedShadowPipeline, 1,
                [buf(material.buffer), view(material.textures[0]), this.sampler]);
        }
        return groups;
    }
    refreshTexture(handle) {
        this.temporalMaterialRevision=(this.temporalMaterialRevision??0)+1;
        const replacements = [];
        let view;
        for (const m of this.materials) {
            if (m.textures.includes(handle)) replacements.push([m, this.buildMaterialGroups(m,view??=materialViewResolver())]);
        }
        for (const [m, groups] of replacements) {
            Object.assign(m, groups);
            this.impostors?.invalidate(m);
            if (m.alphaMode === 'mask') this.casterRevision++;
        }
    }
    setMaterialTextures(material, {
        texture = material.textures[0],
        normalMap = material.data[8] ? material.textures[1] : null,
        ormMap = (material.data[9] & 1) ? material.textures[2] : null,
        aoMap = material.aoMap,
        emissiveMap = material.emissiveMap,
        specularMap = material.specularMap,
        specularColorMap = material.specularColorMap
    } = {}) {
        if (!this.materials.has(material)) throw Error('Material desconocido');
        const a=material.data,mode=specularPolicy({
            workflow:material.workflow,
            metallic:a[4],
            specularFactor:a[SPECULAR_FACTOR],
            specularColor:a.subarray(SPECULAR_COLOR,SPECULAR_FACTOR),
            ormMap,
            specularMap,
            specularColorMap,
            unlit:a[7]>.5,
            lightingModel:a[7]<0?'lambert':'pbr',
            water:material.water
        });
        if (material.directBake && (normalMap || ormMap || aoMap || specularMap || specularColorMap)) throw Error('Direct bake cannot use normal/ORM/AO maps');
        const old = { textures: material.textures, aoMap: material.aoMap, emissiveMap: material.emissiveMap, specularMap:material.specularMap,specularColorMap:material.specularColorMap };
        material.aoMap = aoMap || undefined;
        material.emissiveMap = emissiveMap || undefined;
        material.specularMap=specularMap||undefined;material.specularColorMap=specularColorMap||undefined;
        material.textures = materialTextures(this.whiteLinear, texture, normalMap, ormMap, material.lightmap, aoMap, emissiveMap,specularMap,specularColorMap);
        try {
            Object.assign(material, this.buildMaterialGroups(material));
        } catch (error) {
            Object.assign(material, old);
            throw error;
        }
        material.data[8] = Number(!!normalMap);
        material.data[9] = Number(!!ormMap) + 2 * Number(!!aoMap);
        this.device.queue.writeBuffer(material.buffer, 32, material.data.subarray(8, 10));
        const emissionFlag = Math.fround(Number(!!emissiveMap) + (material.weatherExposure ?? 0) * .25);
        if (material.data[19] !== emissionFlag) {
            material.data[19] = emissionFlag;
            this.device.queue.writeBuffer(material.buffer, 76, material.data.subarray(19, 20));
        }
        if(material.data[SPECULAR_MODE]!==mode||material.data[SPECULAR_MAP]!==Number(!!specularMap)||material.data[SPECULAR_COLOR_MAP]!==Number(!!specularColorMap)){
            material.data.set([mode,Number(!!specularMap),Number(!!specularColorMap)],SPECULAR_MODE);
            this.device.queue.writeBuffer(material.buffer,SPECULAR_MODE*4,material.data.subarray(SPECULAR_MODE,SPECULAR_COLOR_MAP+1));
        }
        this.temporalMaterialRevision=(this.temporalMaterialRevision??0)+1;
        this.impostors?.invalidate(material);
        if (material.alphaMode === 'mask') this.casterRevision++;
    }
    releaseTexture(texture) {
        if (texture.pinned || materialUsesTexture(this.materials, texture)) return false;
        return this.textureManager.release(texture);
    }
    createMesh(geometry,options={}) {
        const u=bufferUsage(),uv2=meshUV2(geometry),bounds=geometryBounds(geometry),vertices=geometry.vertices;
        if(uv2&&!uv2.every(Number.isFinite))throw Error('Invalid UV2');
        const stride=options.compactVertices===true&&this.vertexVariants&&vertices.length/8>=PACK_MIN_VERTICES?vertexStride(vertices):32;
        let vertex,index,uv2Buffer;
        try{
            if(stride===32)vertex=this.resources.buffer('mesh vertices',vertices.byteLength,u.VERTEX|u.COPY_DST,vertices);
            else{
                vertex=this.resources.buffer('mesh vertices',vertices.length/8*stride,u.VERTEX|u.COPY_DST);
                const scratch=new Uint8Array(VERTEX_CHUNK*stride);
                for(let i=0;i<vertices.length/8;i+=VERTEX_CHUNK){
                    const data=packVertices(vertices.subarray(i*8,(i+VERTEX_CHUNK)*8),stride,scratch);
                    this.device.queue.writeBuffer(vertex,i*stride,data);
                }
            }
            index=this.resources.buffer('mesh indices',geometry.indices.byteLength,u.INDEX|u.COPY_DST,geometry.indices);
            if(uv2)uv2Buffer=this.resources.buffer('mesh UV2',uv2.byteLength,u.VERTEX|u.COPY_DST,uv2);
            return publishMesh(this,geometry,bounds,vertex,index,uv2Buffer,options,stride);
        }catch(error){for(const b of [vertex,index,uv2Buffer])if(b)this.resources.release(b);throw error;}
    }
    async createMeshAsync(geometry,options,work){
        const u=bufferUsage(),uv2=meshUV2(geometry),bounds={low:[Infinity,Infinity,Infinity],high:[-Infinity,-Infinity,-Infinity]},chunk=VERTEX_CHUNK*8,vertices=geometry.vertices;
        let stride=this.vertexVariants&&vertices.length/8>=PACK_MIN_VERTICES?20:32;
        for(let offset=0;offset<vertices.length;offset+=chunk){
            const end=Math.min(vertices.length,offset+chunk);
            work.run('meshBounds',()=>geometryBounds(geometry,bounds,offset,end));
            if(stride!==32)stride=work.run('meshLayout',()=>vertexStride(vertices,offset,end,stride));
            const pending=work.checkpoint(work.sliceMs>=work.budgetMs);if(pending)await pending;
        }
        if(uv2)for(let offset=0;offset<uv2.length;offset+=chunk){
            work.run('meshUV2',()=>{if(!uv2.subarray(offset,offset+chunk).every(Number.isFinite))throw Error('Invalid UV2');});
            const pending=work.checkpoint(work.sliceMs>=work.budgetMs);if(pending)await pending;
        }
        let vertex,index,uv2Buffer;
        try{
            if(stride===32)vertex=await this.resources.bufferAsync('mesh vertices',vertices,u.VERTEX|u.COPY_DST,work,'meshUpload');
            else{
                vertex=await this.resources.allocateBufferAsync('mesh vertices',vertices.length/8*stride,u.VERTEX|u.COPY_DST,work,'meshUpload');
                // One transferable scratch; its ownership returns from the resource worker per chunk.
                const scratchBytes=VERTEX_CHUNK*32;work.reserveDecoded(scratchBytes);
                try{
                    let scratch=new Uint8Array(scratchBytes);
                    for(let i=0;i<vertices.length/8;i+=VERTEX_CHUNK){
                        const input=vertices.subarray(i*8,(i+VERTEX_CHUNK)*8),count=input.length/8;let data;
                        if(options.packChunk){
                            work.run('meshPackCopy',()=>new Float32Array(scratch.buffer).set(input));
                            scratch=await options.packChunk(scratch,stride,count);
                            data=scratch.subarray(0,count*stride);
                        }
                        else data=work.run('meshPack',()=>packVertices(input,stride,scratch));
                        await this.resources.writeBufferAsync(vertex,i*stride,data,work,'meshUpload');
                    }
                }finally{work.releaseDecoded(scratchBytes);}
            }
            index=await this.resources.bufferAsync('mesh indices',geometry.indices,u.INDEX|u.COPY_DST,work,'meshUpload');
            if(uv2)uv2Buffer=await this.resources.bufferAsync('mesh UV2',uv2,u.VERTEX|u.COPY_DST,work,'meshUpload');
            work.check();return publishMesh(this,geometry,bounds,vertex,index,uv2Buffer,options,stride);
        }catch(error){try{await this.device.queue.onSubmittedWorkDone?.();}finally{for(const b of [vertex,index,uv2Buffer])if(b)this.resources.release(b);}throw error;}
    }
    installLOD(mesh, levels, options={}) {
        if (this.disposed || !this.meshes.has(mesh)) throw Error('LOD mesh unavailable');
        if (mesh.lod) return mesh.lod.meshes.slice(1);
        const meshes = [];
        const reservation = this.resourcePolicy?.reserveLOD(levels.reduce((sum, level) => sum + staticLODBytes(level), 0));
        if (this.resourcePolicy && !reservation) { mesh.lodDiagnostic = 'Presupuesto de memoria LOD insuficiente'; return []; }
        try {
            for (const level of levels) {
                if (!!level.uv2 !== !!mesh.uv2) throw Error('LOD UV2 mismatch');
                const bytes = staticLODBytes(level);
                if (reservation && !reservation.canFit(bytes)) break;
                const child = this.createMesh(level, { compactVertices: mesh.vertexStride !== 32 });
                meshes.push(child);
                reservation?.commit([child.vertex, child.index, child.uv2]);
            }
            if (meshes.length) this.lod.set(mesh, meshes, options.thresholds?.slice(0, meshes.length));
            mesh.lodDiagnostic = meshes.length < 3 ? `Disponibles ${meshes.length}/3 LOD; el artefacto o presupuesto no contiene más niveles` : null;
            return meshes;
        } catch (error) {
            for (const child of meshes) releaseStaticMesh(this, child);
            throw error;
        } finally { reservation?.close(); }
    }
    async generateLOD(mesh,geometry,options={},consumeGeometry=false){
        if(this.lodJobs?.terminalError)throw this.lodJobs.terminalError;
        if(mesh.lod)return mesh.lod.meshes.slice(1);
        // UV2 reduction is restricted to verified affine rectangular charts.
        if(!!geometry.uv2!==!!mesh.uv2)return [];
        if(mesh.lodJob)return mesh.lodJob;
        if(geometry.indices.length/3<(options.minTriangles??64)){
            mesh.lodDiagnostic=`Malla con ${geometry.indices.length/3} triángulos; mínimo ${options.minTriangles??64}`;
            return [];
        }
        const policy=this.resourcePolicy, reservation=policy?.reserveLOD(staticLODBytes(geometry)*Math.min(3,options.ratios?.length??2));
        if(policy&&!reservation){mesh.lodDiagnostic='Presupuesto de memoria LOD insuficiente';return [];}
        mesh.lodJob=Promise.resolve().then(()=>this.lodJobs.generate(geometry,(({onLODCooked, ...workerOptions}) => workerOptions)(options),consumeGeometry)).then(async levels=>{
            if(this.lodJobs?.terminalError)throw this.lodJobs.terminalError;
            if(this.disposed||mesh.lod||!this.meshes.has(mesh))return [];
            const meshes=[];
            try{
                if (options.onLODCooked && levels.length) {
                    // The callback may serialize immediately; it must not retain the geometry.
                    await options.onLODCooked(levels);
                }
                for(const g of levels){
                    const bytes=staticLODBytes(g);
                    if(reservation&&!reservation.canFit(bytes))break;
                    const m=this.createMesh(g,{compactVertices:mesh.vertexStride!==32});
                    meshes.push(m);
                    reservation?.commit([m.vertex,m.index,m.uv2]);
                }
                if(meshes.length)this.lod.set(mesh,meshes,options.thresholds?.slice(0,meshes.length));
                mesh.lodDiagnostic=meshes.length<3?`Solo ${meshes.length}/3 niveles LOD: geometría no simplificable o presupuesto insuficiente`:null;
                return meshes;
            }
            catch(error){for(const m of meshes){releaseStaticMesh(this,m);}throw error;}
        }).finally(()=>{reservation?.close();delete mesh.lodJob;});return mesh.lodJob;
    }
    createMaterial({
        water = false,
        color = water ? [.015,.07,.09,1] : [1, 1, 1, 1],
        metallic = 0,
        roughness = water ? .12 : .65,
        emissive = 0,
        emissiveColor = [0,0,0],
        emissiveMap = null,
        workflow = 'metallicRoughness',
        specularFactor = 1,
        specularColor = [1,1,1],
        specularMap = null,
        specularColorMap = null,
        weatherExposure = 0,
        unlit = false,
        lightingModel = 'pbr',
        texture = this.white,
        normalMap = null,
        ormMap = null,
        aoMap = null,
        specularAA = water || !!normalMap,
        normalScale = 1,
        aoStrength = 1,
        alphaMode = 'opaque',
        alphaCutoff = .5,
        textureStreaming = false,
        lightmap = null
    } = {}) {
        const u = bufferUsage();
        const alpha=alphaPolicy(alphaMode,alphaCutoff);
        if(typeof water!=='boolean'||water&&(unlit||lightingModel!=='pbr'||metallic!==0||weatherExposure!==0||lightmap||alpha.mode!=='opaque'))throw Error('Water requires opaque nonmetallic realtime PBR without weather coating or lightmap');
        if(!Number.isFinite(weatherExposure)||weatherExposure<0||weatherExposure>1)throw Error('Invalid weather exposure');
        if(emissiveColor?.length!==3||!Array.from(emissiveColor).every(v=>Number.isFinite(v)&&v>=0&&v<=65504))throw Error('Invalid HDR emissive color');
        if(!['pbr','lambert'].includes(lightingModel)||lightingModel==='lambert'&&(unlit||metallic!==0))throw Error('Invalid lighting model');
        const specMode=specularPolicy({workflow,metallic,specularFactor,specularColor,ormMap,specularMap,specularColorMap,unlit,lightingModel,water});
        let rect,lm,intensity=0,blend=0;
        if(lightmap){
            lm=lightmap.texture;intensity=lightmap.intensity??1;blend=lightmap.blend??1;
            if(!Number.isFinite(blend)||blend<0||blend>1)throw Error('Lightmap blend must be 0–1');
            if(!Number.isFinite(intensity)||intensity<0||intensity>16)throw Error('Lightmap intensity must be 0–16');
            if(!this.lightmapPipeline||alpha.mode!=='opaque'||unlit||!this.textureManager.handles.has(lm)||!['rgba16float','rgb9e5ufloat','bc6h-rgb-ufloat'].includes(lm.format)||lm.source.levels.length!==1||lightmap.instanced===true&&!this.atlasPipeline)throw Error('Lightmap requires prepared pipeline, opaque lit material, single-level linear HDR texture and valid atlas rect');
            // Atlas edges must align to texels so clamping cannot read another chart.
            rect=lightmapRect(lm,lightmap.rect);
            if(lightmap.shadowMask===true&&(lightmap.direct===true||lm.format!=='rgba16float'||lightmap.instanced!==true||intensity!==1||blend!==1))throw Error('Shadow mask requires full-strength RGBA16F UV2 atlas');
            if(lightmap.direct===true&&(lightingModel!=='lambert'||normalMap||ormMap||aoMap||lightmap.instanced!==true||intensity!==1||blend!==1))throw Error('Direct lightmap requires Lambert, full strength, UV2 atlas and no normal/ORM/AO map');
        }
        const data = new Float32Array([color[0], color[1], color[2], color[3] ?? 1, metallic, roughness, emissive, lightingModel==='lambert'?-1:unlit?1:water?(specularAA ? .375 : .125):specularAA ? .25 : 0, Number(!!normalMap), Number(!!ormMap)+2*Number(!!aoMap), normalScale, aoStrength,alpha.code,alpha.cutoff,intensity,lightmap?.shadowMask===true?-2:lightmap?.direct===true?-blend:blend,...emissiveColor,Number(!!emissiveMap)+weatherExposure*.25,...specularColor,specularFactor,specMode,Number(!!specularMap),Number(!!specularColorMap),0,...(rect??[])]);
        const material = {
            id: this.nextId++,
            alphaMode:alpha.mode,
            alphaCutoff:alpha.cutoff,
            textureStreaming,
            weatherExposure,
            water,
            workflow,
            data,
            buffer: this.resources.buffer('material', data.byteLength, u.UNIFORM | u.COPY_DST, data)
        };
        if (lm) {
            material.lightmap = lm;
            material.directBake = lightmap.direct === true;
            material.shadowMask = lightmap.shadowMask === true;
            material.instanceAtlas = lightmap.instanced === true;
        }
        if (aoMap) material.aoMap = aoMap;
        if (emissiveMap) material.emissiveMap = emissiveMap;
        if(specularMap)material.specularMap=specularMap;
        if(specularColorMap)material.specularColorMap=specularColorMap;
        material.textures = materialTextures(this.whiteLinear, texture, normalMap, ormMap, lm, aoMap, emissiveMap,specularMap,specularColorMap);
        try {
            Object.assign(material, this.buildMaterialGroups(material));
        } catch (error) {
            this.resources.release(material.buffer);
            throw error;
        }
        this.materials.add(material);
        return material;
    }
    // Reuse the unused impostor.z slot: lightmapped materials cannot be impostors.
    setLightmapIntensity(material,intensity) {
        if(!this.materials.has(material)||!material.lightmap)throw Error('Lightmap material required');
        if((material.directBake||material.shadowMask)&&intensity!==1)throw Error('Direct bake must use full intensity');
        if(!Number.isFinite(intensity)||intensity<0||intensity>16)throw Error('Lightmap intensity must be 0–16');
        const value=Math.fround(intensity);if(material.data[14]===value)return false;
        const old=material.data[14];material.data[14]=value;
        try{this.device.queue.writeBuffer(material.buffer,56,material.data.subarray(14,15));}catch(error){material.data[14]=old;throw error;}
        this.temporalMaterialRevision=(this.temporalMaterialRevision??0)+1;
        return true;
    }
    // Diffuse replacement weight; the fourth impostor slot is unused by lightmapped materials.
    setLightmapBlend(material,blend) {
        if(!this.materials.has(material)||!material.lightmap)throw Error('Lightmap material required');
        if(material.directBake||material.shadowMask){if(blend!==1)throw Error('Direct bake must use full blend');return false;}
        if(!Number.isFinite(blend)||blend<0||blend>1)throw Error('Lightmap blend must be 0–1');
        const value=Math.fround(blend);if(material.data[15]===value)return false;
        const old=material.data[15];material.data[15]=value;
        try{this.device.queue.writeBuffer(material.buffer,60,material.data.subarray(15,16));}catch(error){material.data[15]=old;throw error;}
        this.temporalMaterialRevision=(this.temporalMaterialRevision??0)+1;
        return true;
    }
    // Compile an opt-in color hook once per source/mode; existing materials stay intact on error.
    async createCustomMaterial(hook,options={}){
        if(options.lightmap)throw Error('Custom lightmapped materials not supported');
        const code=customSurfaceShader(renderWGSL,hook),alpha=alphaPolicy(options.alphaMode,options.alphaCutoff);
        const key=JSON.stringify([alpha.mode==='blend',hook]);let task=this.customPipelines.get(key);
        if(!task){task=(async()=>{
            const d=this.device,base=this.pbrDescriptor;
            d.pushErrorScope('validation');let module,validation;
            try{module=d.createShaderModule({code,label:'Custom material surface'});}finally{validation=await d.popErrorScope();}
            const info=await module.getCompilationInfo(),errors=info.messages.filter(x=>x.type==='error');
            if(errors.length)throw Error(errors.map(x=>`${x.lineNum}: ${x.message}`).join('\n'));
            if(validation)throw Error(validation.message);
            const blend=alpha.mode==='blend';
            return createVertexVariants(this,{
                    ...base,
                    vertex:{...base.vertex,module},
                    fragment:{...base.fragment,module,targets:[{format:'rgba16float',...(blend?{blend:this.pbrBlend}:{})}]},
                    depthStencil:{...base.depthStencil,depthWriteEnabled:!blend}
                });
        })();this.customPipelines.set(key,task);}
        let pipeline;try{pipeline=await task;}catch(error){if(this.customPipelines.get(key)===task)this.customPipelines.delete(key);throw error;}
        const mat=this.createMaterial(options);mat.customPipeline=pipeline;return mat;
    }
    resize(target=null) {
        const max = this.device.limits.maxTextureDimension2D;
        let iw,ih;
        if(target){
            ({width:iw,height:ih}=target);
            if(!target.view||![iw,ih].every(v=>Number.isInteger(v)&&v>0&&v<=max))throw Error('Invalid render target');
        }else{
            const w = this.canvasResolution?.[0] ?? Math.max(1, Math.min(max, Math.round(this.canvas.clientWidth * this.pixelRatio)));
            const h = this.canvasResolution?.[1] ?? Math.max(1, Math.min(max, Math.round(this.canvas.clientHeight * this.pixelRatio)));
            if (this.canvas.width !== w) this.canvas.width = w;
            if (this.canvas.height !== h) this.canvas.height = h;
            const scale=this.resolutionScale;
            iw = Math.max(1, Math.round(w * scale)); ih = Math.max(1, Math.round(h * scale));
        }
        if (iw === this.width && ih === this.height)
            return;
        this.width = iw;
        this.height = ih;
        this.resources.release(this.hdr);
        this.resources.release(this.depth);
        const usage = GPUTextureUsage;
        this.hdr = this.resources.texture('HDR color', { size: [iw, ih], format: 'rgba16float', usage: usage.RENDER_ATTACHMENT | usage.TEXTURE_BINDING | usage.COPY_SRC }, iw * ih * 8);
        this.depth = this.resources.texture('depth', { size: [iw, ih], format: 'depth32float', usage: usage.RENDER_ATTACHMENT | usage.TEXTURE_BINDING }, iw * ih * 4);
        this.hdrView = this.hdr.createView();
        this.depthView = this.depth.createView();
    }
    // Override only the canvas output size. Offscreen targets and HDR scaling keep their contracts.
    setCanvasResolution(width=null,height=null) {
        if(width===null&&height===null){this.canvasResolution=null;return;}
        const max=this.device.limits.maxTextureDimension2D;
        if(![width,height].every(v=>Number.isInteger(v)&&v>0&&v<=max))throw Error('Invalid canvas resolution');
        if(this.canvasResolution?.[0]!==width||this.canvasResolution[1]!==height)this.canvasResolution=Object.freeze([width,height]);
    }
    setResolutionScale(v) {
        if (!Number.isFinite(v) || v < .25 || v > 1)
            throw Error('Resolution scale must be 0.25–1');
        this.resolutionScale = v;
    }
    // Optional presentation-only filter. The World and its components stay intact.
    setRenderFilter(filter=null) {
        if(filter!==null&&typeof filter!=='function')throw Error('Invalid render filter');
        if(filter===null&&!this.renderFilter)return;
        this.renderFilter=filter;this.revision=-1;
    }
    releaseBatch(b) {
        this.opaqueBundle=null;
        releaseInstanceSlots(this,b);
        this.lod?.release(b);
        this.shadows.releaseBatch(b);
        if(b.atlasBuffer)this.resources.release(b.atlasBuffer);
        for (const r of [b.instances, b.visible, b.args])
            this.resources.release(r);
    }
    rebuild() {
        const groups = new Map(),blends=[],slots=this.instanceSlots??=new Map();
        // Structural churn (e.g. streamed pages) need not reset unchanged
        // opaque instance batches, including GPU-deformed wind receivers. Explicit touch/rebuild retains the full-refresh contract.
        const retain=this.revision>=0&&this.revision!==this.world.revision&&this.rebuildTouchRevision===this.world.touchRevision;
        // Keep shadow depth views if every caster batch survives unchanged.
        // Explicit refreshes and any changed/removed caster remain conservative.
        let retainedBatches=0,retainedInstances=0,hasOccluders=false,chartRect,casterChanged=!retain;
        const add=(c,mesh,groupBlend=false)=>{
            const {castShadows,key:baseKey,wind}=materialBatch(c,mesh,groupBlend);
            const lightmapped=bakedReceiver(c,mesh,this.bakingLights,wind),key=lightmapped?baseKey+':baked':baseKey;
            if (!groups.has(key))groups.set(key,{mesh,material:c.material,castShadows,wind,lightmapped,items:[]});
            groups.get(key).items.push(c);
        };
        for (const c of this.world.query('render')) {
            if(this.renderFilter&&!this.renderFilter(c.actant))continue;
            if (!this.meshes.has(c.mesh) || !this.materials.has(c.material))
                continue;
            const mesh=this.skinning.resolveMesh(c.mesh);if(!mesh)continue;
            if(c.material.alphaMode==='blend')blends.push([c,mesh]);
            else{add(c,mesh);hasOccluders||=depthSourceEnabled(this,c)&&canOcclude(c);}
        }
        this.hasOccluders=hasOccluders;
        this.orderedTransparency=useOrderedTransparency(this,hasOccluders);
        for(const [c,mesh] of blends)add(c,mesh,this.orderedTransparency);
        for (const [key, b] of this.batches)
            if (!groups.has(key)) {
                casterChanged||=b.castShadows;
                this.releaseBatch(b);
                this.batches.delete(key);
            }
        for (const [key, g] of groups) {
            let b = this.batches.get(key);
            const count = g.items.length;
            // Skinning and non-opaque paths keep the conservative
            // refresh. Wind animation uses shared uniforms: retain its instance
            // data only if packed bend/LOD flags match. Changed transforms use
            // updateInstances, which also invalidates wind and shadow bounds.
            // The custom surface hook changes fragment base color, not instance packing.
            const reusable=g.material.alphaMode==='opaque'&&!g.mesh.skinAsset;
            if(retain&&reusable&&b?.retainInstances&&b.mesh===g.mesh&&b.material===g.material&&b.items.length===count){
                let same=true;
                for(let i=0;i<count&&same;i++){
                    const c=g.items[i],j=i*INSTANCE_FLOATS,color=c.color,bend=g.wind?windStrength(c):0;
                    same=c===b.items[i]&&b.versions[i]>=0&&!c.mesh.skinAsset&&
                        b.data[j+INSTANCE.receiveShadows]===Number(c.receiveShadows!==false)&&b.data[j+INSTANCE.occluder]===(bend>0?Math.fround(-bend):occluderFlag(c,bend))&&
                        b.data[j+INSTANCE.windLOD]===Math.fround(windLODFlag(c,bend))&&b.data[j+INSTANCE.lod]===lodFlags(c);
                    for(let k=0;k<4&&same;k++)same=b.data[j+INSTANCE.color+k]===Math.fround(color?color[k]:1);
                    if(same&&b.atlasBuffer){
                        const t=c.actant.transform,m=t.update();
                        if(b.versions[i]===t.version){
                            chartRect??=new Float32Array(4);
                            writeLightmapChart(c,m,chartRect,0);
                            for(let k=0;k<4&&same;k++)same=b.atlasData[i*4+k]===chartRect[k];
                        }
                    }
                }
                if(same){retainedBatches++;retainedInstances+=count;continue;}
            }
            casterChanged||=g.castShadows;
            if (!b || b.capacity < count) {
                if (b)
                    this.releaseBatch(b);
                const capacity = g.material.alphaMode==='blend'&&this.orderedTransparency?count:2 ** Math.ceil(Math.log2(count));
                const u = bufferUsage();
                if (capacity * INSTANCE_BYTES > this.device.limits.maxStorageBufferBindingSize)
                    throw Error('Instance batch exceeds GPU binding limit');
                b = {
                    ...g,
                    capacity,
                    data: new Float32Array(capacity * INSTANCE_FLOATS),
                    versions: new Float64Array(capacity),
                    instances: this.resources.buffer('instances', capacity * INSTANCE_BYTES, u.STORAGE | u.COPY_DST),
                    visible: this.resources.buffer('visible indices', (g.material.alphaMode==='blend'&&this.orderedTransparency?capacity:visibilityWords(capacity,g.mesh.rigidGLB))*4, u.STORAGE | u.COPY_DST),
                    args: this.resources.buffer('indirect args', INDIRECT_BYTES, u.STORAGE | u.INDIRECT | u.COPY_DST | u.COPY_SRC, indirectData(g.mesh.indexCount))
                };
                this.batches.set(key, b);
            }
            releaseInstanceSlots(this,b);
            b.items = g.items;
            for(let i=0;i<count;i++)slots.set(b.items[i].actant.transform,{b,i});
            b.retainInstances=reusable;
            b.lightmapped=g.lightmapped;
            if(b.lightmapped&&g.material.instanceAtlas&&!b.atlasBuffer){
                b.atlasData=new Float32Array(b.capacity*4);
                b.atlasBuffer=this.resources.buffer('instance lightmap rects',b.capacity*16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST);
            }
            // Classify only on structural/component changes, not per frame.
            b.lodEligible=0;b.impostorEligible=0;
            for(let i=0;i<count;i++){
                const flag=lodFlags(g.items[i]);
                b.data[i*INSTANCE_FLOATS+INSTANCE.lod]=flag;
                b.lodEligible+=Number(flag!==1);b.impostorEligible+=Number(flag===0);
            }
            this.lod?.release(b);
            b.occluderCount=b.explicitDepth=0;
            for(const c of g.items)if(canOcclude(c)){
                b.occluderCount++;
                if(c.occluder===true)b.explicitDepth++;
            }
            this.occlusion.resetBatch(b);
            b.versions.fill(-1);b.shadowBoundsDirty=true;b.visibilityFrame=-1;
            b.fullInstanceUpload=true;b.dirtyIndices??=new Set();b.dirtyIndices.clear();
            this.shadows.resetBatch(b);
            b.computeGroup = g.material.alphaMode==='blend'&&this.orderedTransparency?null:makeGroup(this.device, this.compute, 0, [buf(this.cameraBuffer), buf(b.instances, count * INSTANCE_BYTES), buf(b.visible), buf(b.args)]);
            b.renderGroup = this.lod.renderGroup(b);
        }
        // Register only resident render transforms. Rebuild remaps slots after
        // structural changes; retained batches keep their pending invalidations.
        if(!this.instanceObserver){
            this.instanceObserver=t=>invalidateInstance(this,t);
            (this.world.transformObservers??=new Set()).add(this.instanceObserver);
        }
        if(this.presentedTransforms)for(const t of this.presentedTransforms)if(!slots.has(t))this.presentedTransforms.delete(t);
        (this.dirtyBatches??=new Set()).clear();(this.bakedLightingBatches??=new Set()).clear();
        let totalInstances=0,totalWindInstances=0,totalWindBatches=0,totalAtlasBytes=0;
        for(const b of this.batches.values()){
            totalInstances+=b.items.length;
            if(b.wind){totalWindInstances+=b.items.length;totalWindBatches++;}
            if(b.atlasBuffer)totalAtlasBytes+=b.capacity*16;
            if(b.fullInstanceUpload||b.dirtyIndices?.size)this.dirtyBatches.add(b);
            if(b.atlasBuffer&&b.material.bakeLighting)this.bakedLightingBatches.add(b);
        }
        this.batchTotals={instances:totalInstances,windInstances:totalWindInstances,windBatches:totalWindBatches,atlasBytes:totalAtlasBytes};
        this.transparentBatches=[];this.opaqueBatches=[];
        for(const b of this.batches.values())(b.material.alphaMode==='blend'?this.transparentBatches:this.opaqueBatches).push(b);
        this.transparentOrder??=new TransparentOrder();
        this.transparentOrder.reset(this.orderedTransparency?this.transparentBatches:[]);
        this.revision = this.world.revision;
        this.rebuildTouchRevision=this.world.touchRevision;
        if(this.stats)Object.assign(this.stats,{rebuildRetainedBatches:retainedBatches,rebuildRetainedInstances:retainedInstances,rebuildUpdatedBatches:groups.size-retainedBatches});
        if(casterChanged)this.casterRevision++;
        this.occluderRevision++;
        this.occlusion?.cells?.invalidate();
    }
    updateInstances(lighting) {
        let bytes = 0, atlasBytes=0,atlasUploads=0, instances = 0, windBytes=0,windInstances=0,windBatches=0, casterChanged = false, occluderChanged = false;
        let spatialSafe=!!(this.shadows?.cache&&this.shadows.coarseCulling),bounds=null;
        this.shadowTransformRevision=-1;
        let checked=0,updated=0;
        const presented=this.presentedTransforms??=new Set(),epoch=this.world?.presentationEpoch;
        // Ending/changing a presentation epoch can restore the simulation
        // matrix without marking the Transform simulation-dirty.
        if(epoch!==this.instancePresentationEpoch){
            for(const t of presented)invalidateInstance(this,t);
            presented.clear();this.instancePresentationEpoch=epoch;
        }
        const order=this.instanceDirtyOrder??=[];
        const pending=this.instancePendingBatches??=new Set();
        pending.clear();
        for(const b of this.dirtyBatches??this.batches.values())pending.add(b);
        for(const b of this.bakedLightingBatches??[])pending.add(b);
        for (const b of pending) {
            // Once per frame with imported baked receivers; only upload atlas rows
            // on validity transitions. No geometry or shadow invalidation.
            const guard=b.atlasBuffer&&b.material.bakeLighting;
            let lightingChanged=false;
            if(guard){
                lighting??=captureBakeLighting(this);
                const valid=matchesBakeLighting(guard,lighting);
                lightingChanged=(b.bakeLightingValid??true)!==valid;
                b.bakeLightingValid=b.material.bakeLightingValid=valid;
            }
            const full=b.fullInstanceUpload||lightingChanged||!b.dirtyIndices||b.dirtyIndices.size===b.items.length;
            order.length=0;
            if(!full){for(const i of b.dirtyIndices)order.push(i);if(order.length>1)order.sort((a,b)=>a-b);}
            const count=full?b.items.length:order.length;
            let start = -1,last=-1;
            const flush = end => {
                if (start < 0)
                    return;
                const offset = start * INSTANCE_FLOATS, length = (end - start) * INSTANCE_FLOATS;
                this.device.queue.writeBuffer(b.instances, start * INSTANCE_BYTES, b.data, offset, length);
                if(b.atlasBuffer&&!lightingChanged){this.device.queue.writeBuffer(b.atlasBuffer,start*16,b.atlasData,start*4,(end-start)*4);atlasUploads+=(end-start)*16;}
                if(b.lod)b.lod.cacheFrame=-1;
                b.visibilityFrame=-1;
                bytes += length * 4;if(b.castShadows)b.shadowBoundsDirty=true;if(b.wind){windBytes+=length*4;b.windBounds=null;}
                start = -1;
            };
            for (let k = 0; k < count; k++) {
                const i=full?k:order[k];
                if(last>=0&&i!==last+1)flush(last+1);
                last=i;checked++;
                const c = b.items[i], t = c.actant.transform, m = t.update();
                if(t.presenting)presented.add(t);
                if (b.versions[i] === t.version) {
                    if(lightingChanged)writeLightmapChart(c,m,b.atlasData,i*4);
                    flush(i);
                    continue;
                }
                if(this.occlusion?.cells?.indexed?.has(c))this.occlusion.cells.invalidate(c);
                updated++;const previousVersion=b.versions[i];
                b.versions[i] = t.version;
                if (start < 0)
                    start = i;
                const j = i * INSTANCE_FLOATS;
                if(b.castShadows){
                    casterChanged=true;
                    if(spatialSafe){
                        if(previousVersion<0||b.wind||b.mesh.skinAsset)spatialSafe=false;
                        else{
                            bounds??=resetShadowBounds(this.shadowTransformBounds??=new Float64Array(7));
                            spatialSafe=extendShadowBounds(bounds,b.data,j+INSTANCE.x);
                        }
                    }
                }
                const bend=windStrength(c),occluder=occluderFlag(c,bend);
                occluderChanged||=occluder>0;
                b.data[j+INSTANCE.receiveShadows] = Number(c.receiveShadows !== false);
                b.data[j+INSTANCE.occluder] = bend>0?-bend:occluder;
                b.data[j+INSTANCE.windLOD] = windLODFlag(c,bend);
                b.data.set(m, j);
                if(b.atlasBuffer)writeLightmapChart(c,m,b.atlasData,i*4);
                if(c.color)b.data.set(c.color,j+INSTANCE.color);else b.data.fill(1,j+INSTANCE.color,j+INSTANCE.x);
                // Spatial pages keep original vertex positions, so their bounding
                // sphere may be centered away from the model origin.
                const center=b.mesh.boundsCenter;
                b.data[j+INSTANCE.x] = center?m[12]+m[0]*center[0]+m[4]*center[1]+m[8]*center[2]:m[12];
                b.data[j+INSTANCE.y] = center?m[13]+m[1]*center[0]+m[5]*center[1]+m[9]*center[2]:m[13];
                b.data[j+INSTANCE.z] = center?m[14]+m[2]*center[0]+m[6]*center[1]+m[10]*center[2]:m[14];
                b.data[j+INSTANCE.radius]=(b.mesh.boundsRadius??b.mesh.radius)*matrixScaleBound(m)+bend;
                if(b.castShadows&&spatialSafe)spatialSafe=extendShadowBounds(bounds,b.data,j+INSTANCE.x);
            }
            flush(last+1);
            b.fullInstanceUpload=false;b.dirtyIndices?.clear();
            if(lightingChanged){this.device.queue.writeBuffer(b.atlasBuffer,0,b.atlasData,0,b.items.length*4);atlasUploads+=b.items.length*16;}
            if(b.atlasBuffer)atlasBytes+=b.capacity*16;
            instances += b.items.length;if(b.wind){windInstances+=b.items.length;windBatches++;b.windBounds??=windBatchBounds(b.data,b.items.length,INSTANCE_FLOATS);}
        }
        this.dirtyBatches?.clear();
        if(casterChanged){this.casterRevision++;if(spatialSafe&&bounds)this.shadowTransformRevision=this.casterRevision;}
        if (occluderChanged) this.occluderRevision++;
        this.stats.instanceUploadBytes = bytes;
        this.stats.instanceChecks=checked;this.stats.instanceUpdates=updated;
        this.stats.lightmapInstanceBytes=this.batchTotals?.atlasBytes??atlasBytes;this.stats.lightmapInstanceUploadBytes=atlasUploads;
        this.stats.instances=this.batchTotals?.instances??instances;
        Object.assign(this.stats,{windInstances:this.batchTotals?.windInstances??windInstances,windBatches:this.batchTotals?.windBatches??windBatches,windInstanceUploadBytes:windBytes});
    }
    // Reuse already packed instance spheres. Shared textures use the maximum
    // demand across all materials and instances; unknown consumers fail open.
    updateTextureStreaming(now){
        if(now-this.textureStreamingTime<100)return false;
        if(this.textureStreamingEnabled!==true){this.textureIdleSince=null;if(this.textureManager.backingDemand)this.textureManager.backingDemand=null;return false;}
        const continuous=now-this.textureStreamingTime<=500;
        this.textureStreamingTime=now;
        const demand=new Map(),eligible=new Map(),protectedHandles=new Set();
        for(const m of this.materials){
            const handles=m.textures.filter(h=>!h.pinned&&h.source?.levels.length>1);
            if(!handles.length)continue;
            const safe=m.textureStreaming&&m.alphaMode==='opaque'&&!m.customPipeline&&!m.lightmap;
            if(safe)eligible.set(m,handles);
            else for(const h of handles)protectedHandles.add(h);
        }
        // Explicit impostor bake requests and retained atlases may outlive their render batches.
        if(this.materialStreamingEnabled&&this.impostors?.enabled){
            for(const jobs of [this.impostors.pending,this.impostors.records])for(const job of jobs?.values()??[])
                for(const h of eligible.get(job.material)??[])protectedHandles.add(h);
        }
        const scan=this.textureStreamingScan={
            eligibleMaterials:eligible.size,
            protectedHandles:protectedHandles.size,
            checkedInstances:0,
            demandedHandles:0,
            fullDemandHandles:0,
            idleWaitingHandles:0,
            idleDemandHandles:0,
            aborted:false,
            changed:false
        };
        for(const h of protectedHandles)if(h.baseMip>h.requestedMip)demand.set(h,Infinity);
        if(!eligible.size&&!demand.size){this.textureIdleSince=null;this.textureManager.backingDemand=null;this.textureManager.backingLastTick=null;return false;}
        let checked=0;const eye=this.cameraF,view=this.view,scale=this.height*Math.abs(this.proj[5]);
        for(const b of this.batches.values()){
            const handles=eligible.get(b.material);if(!handles)continue;
            // Preserve source detail for impostor baking, as well as unknown bounds.
            let pixels=0;
            if(this.impostors?.enabled&&b.impostorEligible>0)pixels=Infinity;
            else for(let i=0;i<b.items.length;i++){
                scan.checkedInstances=++checked;
                if(checked>4096){
                    scan.aborted=true;
                    this.textureIdleSince=null;
                    this.textureManager.backingDemand=null;
                    this.textureManager.backingLastTick=null;
                    return false;
                } // never use partial demand
                const j=i*INSTANCE_FLOATS,d=b.data,x=d[j+INSTANCE.x]-eye[16],y=d[j+INSTANCE.y]-eye[17],z=d[j+INSTANCE.z]-eye[18];
                const r=b.mesh.skinAsset?b.mesh.radius*skinWorldScale(b.items[i].actant.transform.update()):d[j+INSTANCE.radius];
                // Skinning.prepare has updated the current pose bound.
                if(!Number.isFinite(r)||r<0||!Number.isFinite(x+y+z+scale)||scale<=0){pixels=Infinity;break;}
                const depth=-(x*view[2]+y*view[6]+z*view[10]);
                const projected=depth>r?r*scale/Math.max(.0001,depth-r):Infinity;
                pixels=Math.max(pixels,projected);if(!Number.isFinite(pixels))break;
            }
            for(const h of handles)demand.set(h,Math.max(demand.get(h)??0,protectedHandles.has(h)?Infinity:pixels));
        }
        // Cold materials share the same residency manager and 128-texel floor.
        // Only a handle with no active or protected consumer may become idle.
        if(this.materialStreamingEnabled){
            const previous=continuous?this.textureIdleSince:null,idle=new Map();
            for(const handles of eligible.values())for(const h of handles){
                if(demand.has(h)||protectedHandles.has(h)||idle.has(h))continue;
                const since=previous?.get(h)??now;idle.set(h,since);
                if(now-since>=2000){demand.set(h,0);scan.idleDemandHandles++;}else scan.idleWaitingHandles++;
            }
            this.textureIdleSince=idle;
        }else this.textureIdleSince=null;
        scan.demandedHandles=demand.size;
        for(const pixels of demand.values())if(!Number.isFinite(pixels))scan.fullDemandHandles++;
        return scan.changed=this.textureManager.updateStreaming(demand,now);
    }
    ensureLightCapacity(count) {
        if(count<=this.lightData.length/16)return;
        const capacity=Math.min(this.lightLimit,2**Math.ceil(Math.log2(count)));
        const data=new Float32Array(capacity*16);data.set(this.lightData);this.lightData=data;
        const old=this.lightBuffer;
        this.lightBuffer=this.resources.buffer('lights',data.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST);
        this.lightUploadedCount=0;
        for(const b of this.batches.values())b.renderGroup=this.lod.renderGroup(b);
        this.resources.release(old);
    }
    updateCamera(camera, timing=null, upload=true) {
        const c = camera.getComponent('camera'), m = camera.transform.update(), eye = [m[12], m[13], m[14]], target = cameraViewTarget(camera,m);
        lookAt(eye, target, [0, 1, 0], this.view);
        perspective((c.fov ?? 60) * Math.PI / 180, this.width / this.height, c.near ?? .1, c.far ?? 1000, this.proj);
        multiply(this.proj, this.view, this.vp);
        const f = this.cameraF;
        f.set(this.vp, 0);
        f.set([...eye, Number(!!this.lod?.debug)], 16);
        const planes=frustumPlanes(this.vp, f.subarray(20, 44));
        f.fill(0, 44, 60);
        const weather=this.environment.weather?.frame,ambientScale=weather?.ambientScale??1;
        const ambient=this.environment.ambient;
        f.set(ambient.color.map(x=>x*ambient.intensity*ambientScale),52);
        this.shadows.begin(target, c.far ?? 1000,{eye,view:this.view,proj:this.proj,near:c.near??.1,far:c.far??1000});
        const bakeStart=this.directBake?performance.now():0,bake=this.directBake?directBakeState(this,this.directBake):null;
        this.shadows.staticCasters=bake?.staticCasters??null;
        if(bake){const {staticCasters,...report}=bake;report.validationMs=performance.now()-bakeStart;this.stats.directBake=report;}else this.stats.directBake=null;
        this.volumetricSun=0;
        let count = 0, sun = false, atmosphereDirection, atmosphereColor, atmosphereIntensity, localRegistered = 0, localCulled = 0, localOverflow = 0;
        // The staging prefix mirrors the last successful upload, not a second retained light list.
        // Invalidate before mutating it: interrupted preparation must never suppress a retry.
        const uploaded=this.lightUploadedCount??0,previousLightBuffer=this.lightBuffer;
        this.lightUploadedCount=0;
        let lightDirty=false;
        this.lightLimit=Math.max(0,Math.min(Math.floor(this.maxLocalLights??4096),Math.floor((this.device.limits?.maxStorageBufferBindingSize??262144)/64),Math.floor((this.device.limits?.maxBufferSize??262144)/64)));
        for (const light of this.world.query('light')) {
            const color = light.color || [1, 1, 1], intensity = light.intensity ?? 1;
            const mat = light.actant.transform.update();
            if (light.type === 'directional') {
                if (!sun) {
                    const direction = normalize(light.direction || [mat[8], mat[9], mat[10]]);
                    atmosphereDirection=direction;atmosphereColor=color;atmosphereIntensity=intensity*(weather?.sunScale??1);
                    f.set([...direction, bake?.omitSun?0:atmosphereIntensity], 44);
                    f.set([...color, 0], 48);
                    this.cameraU[58] = bake?.omitShadow?0:this.shadows.register(light, [mat[12],mat[13],mat[14]], direction,bake?.mask?this.directBake:null);
                    this.volumetricSun=light.volumetric&&intensity>0&&!bake?.omitSun?Math.max(0,Math.min(16,light.volumetricIntensity??1)):0;
                    sun = true;
                }
                continue;
            }
            if (light.type === 'point' || light.type === 'spot') {
                localRegistered++;
                const range = Number.isFinite(light.range) ? Math.max(.01,light.range) : 10;
                if (!(intensity > 0)) { localCulled++; continue; }
                const position = [mat[12], mat[13], mat[14]];
                // Sphere encloses the entire point/spot influence, not merely its origin.
                // Only direct lighting is culled here; future reflection/GI passes need their own lists.
                if (this.lightCulling && !sphereVisible(planes,position,range+1e-4*(1+range))) { localCulled++; continue; }
                if (count >= this.lightLimit) { localOverflow++; continue; }
                if(count>=this.lightData.length/16)this.ensureLightCapacity(count+1);
                const j = count++ * 16;
                const direction = normalize(light.direction || [mat[8], mat[9], mat[10]]);
                const shadowSlot = this.shadows.register(light, position, direction);
                const values=[mat[12], mat[13], mat[14], range, ...color, intensity, ...direction, Math.cos((light.outerAngle ?? 35) * Math.PI / 180), Number(light.type === 'spot'), Math.cos((light.innerAngle ?? 20) * Math.PI / 180), shadowSlot, light.volumetric?Math.max(0,Math.min(16,light.volumetricIntensity??1)):0];
                if(!lightDirty){
                    lightDirty=count>uploaded||this.lightBuffer!==previousLightBuffer||values.length!==16;
                    // Object.is preserves signed zero; never assume NaN payloads are identical.
                    for(let k=0;k<16&&!lightDirty;k++){
                        const raw=values[k];
                        if(typeof raw!=='number'){lightDirty=true;break;}
                        const value=Math.fround(raw);
                        lightDirty=Number.isNaN(value)||!Object.is(value,this.lightData[j+k]);
                    }
                }
                if(lightDirty)this.lightData.set(values,j);
            }
        }
        f[55]=bake?.mask?2:Number(!!bake?.active);
        this.cameraU[56] = count;
        this.cameraU[57] = Number(this.culling);
        this.stats.localLights = count;
        this.stats.localLightsRegistered = localRegistered;
        this.stats.localLightsCulled = localCulled;
        this.stats.localLightsOverflow = localOverflow;
        this.stats.localLightCapacity = this.lightData.length/16;
        this.cameraU[59] = Number(this.sampleThisFrame);
        if(this.environment.atmosphereSettings?.enabled)this.environment.syncAtmosphereSun(atmosphereDirection,atmosphereColor,atmosphereIntensity,performance.now());
        // Weather remains the explicit scene override; do not combine two fogs.
        this.atmosphereMedium=weather?null:this.environment.atmosphereMedium;
        const sky=this.environment.skyVisible,far=c.far??1000;
        const fogSettings=weather?{enabled:weather.fogDensity>0,mode:'global',density:weather.fogDensity,color:weather.fogColor,intensity:1}:this.atmosphereMedium??this.fog;
        const fog=fogUniform(fogSettings,far,this.clearColor,sky);f.set(fog.color,60);f.set(fog.params,64);
        f.set([timing?.time??this.lastGameTime??0,timing?.deltaTime??0,timing?.unscaledTime??this.lastUnscaledTime??0,timing?.unscaledDeltaTime??0],68);
        const amount=(fog.params[0]===2||fog.params[0]===4)?0:fogAmount(far,far,fog.color,fog.params);
        this.fogClear=this.clearColor.map((v,i)=>i<3?v+(fog.color[i]-v)*amount:v);
        this.stats.fogMode=fog.params[0]?(fogSettings.mode??'global'):'off';
        const wind=this.environment.wind;
        if(wind){f.set(wind.gpuData.subarray(0,wind.gpuLength),CAMERA_BASE_BYTES/4);f[82]=this.height*Math.abs(this.proj[5]);}
        if(upload)this.uploadCamera();
        if(count&&lightDirty)this.device.queue.writeBuffer(this.lightBuffer,0,this.lightData,0,count*16);
        this.lightUploadedCount=count;
        this.localLightUploadBytes=lightDirty?count*64:0;
        const lighting=this.environment?.prepare();
        this.clusters?.prepare(count,c.near??.1,c.far??1000);return lighting;
    }
    uploadCamera(){
        const wind=this.environment.wind;
        this.device.queue.writeBuffer(this.cameraBuffer,0,this.cameraData,0,wind?CAMERA_BASE_BYTES+wind.gpuLength*4:this.cameraData.byteLength);
    }
    // Explicit fast mode skips ordered pipeline preparation until requested.
    async prepareVideoSky(){
        if(this.videoSkyPipeline)return;
        this.videoSkyTask??=(async()=>{
            const module=await this.compileModule(videoSkyWGSL,'Video sky');
            const pipeline=await this.device.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'vs'},fragment:{module,entryPoint:'fs',targets:[{format:'rgba16float'}]},depthStencil:{format:'depth32float',depthWriteEnabled:false,depthCompare:'equal'}});
            const group=await checkedGPU(this.device,'Video sky bindings',()=>this.device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:buf(this.clusters.uniform)},{binding:1,resource:buf(this.environment.uniform)},{binding:4,resource:buf(this.cameraBuffer)}]}));
            if(this.disposed)throw Error('Renderer disposed');this.videoSkyGroup=group;this.videoSkyPipeline=pipeline;
        })().finally(()=>{this.videoSkyTask=null;});
        await this.videoSkyTask;
    }
    async prepareOrderedVisibility(){
        if(this.disposed)throw Error('Renderer disposed');
        if(this.orderedCompute)return;
        this.orderedVisibilityTask??=(async()=>{
            const d=this.device,m=await this.compileModule(orderedCullingWGSL,'Ordered GPU visibility');
            const pipeline=(entryPoint,layout)=>d.createComputePipelineAsync({layout,compute:{module:m,entryPoint}});
            const [compute,filter,select,lod]=await Promise.all([pipeline('orderedMain',this.visibilityLayout),pipeline('orderedFilter',this.occlusion.filterLayout),pipeline('orderedSelect',this.visibilityLayout),this.lod.prepareOrdered(this.compileModule)]);
            if(this.disposed)throw Error('Renderer disposed');
            this.occlusion.orderedFilter=filter;this.occlusion.orderedSelect=select;this.lod.orderedPipeline=lod;this.orderedCompute=compute;
        })();
        const task=this.orderedVisibilityTask;try{await task;}finally{if(this.orderedVisibilityTask===task)this.orderedVisibilityTask=null;}
    }
    dispatchVisibility(encoder,pipeline,group,include=()=>true,label='GPU visibility',ordered=null) {
        let count=0;
        for(const b of this.batches.values())if(include(b)){count++;encoder.clearBuffer(b.args,4,4);if(this.sampleThisFrame)encoder.clearBuffer(b.args,INDIRECT_FRUSTUM_OFFSET,4);}
        if(!count)return 0;
        const pass=encoder.beginComputePass({label});let active=null;
        for(const b of this.batches.values())if(include(b)){
            const stable=this.stableVisibility&&ordered&&b.items.length>1,next=stable?ordered:pipeline;
            if(next!==active){pass.setPipeline(next);active=next;}
            pass.setBindGroup(0,group(b));pass.dispatchWorkgroups(stable?1:Math.ceil(b.items.length/64));
        }
        pass.end();return count;
    }
    cull(encoder) {
        const o=this.occlusion,frame=this.renderSerial;
        this.visibilityDispatches=0;this.visibilityCachedBatches=0;
        if(o.active){
            this.visibilityFrame=-1;
            // Keep diagnostic frustum counts exact on sample frames. Otherwise
            // fully rejected batches need neither visibility compute nor a draw.
            if(o.skippedDraws&&!this.sampleThisFrame){
                for(const b of this.opaqueBatches)if(b.cellHidden){
                    encoder.clearBuffer(b.args,4,4);
                }
            }
            this.visibilityDispatches=this.dispatchVisibility(encoder,o.filter,b=>o.groupsFor(b).filter,
                b=>this.sampleThisFrame||!b.cellHidden,'GPU frustum + Hi-Z culling',o.orderedFilter);
            return;
        }
        if(this.orderedTransparency&&!this.opaqueBatches.length){this.visibilityFrame=-1;return;}
        // Reuse only ordered, submitted pure-frustum results. Rebuilds and
        // actual instance writes invalidate individual batches; camera cuts,
        // sampling and Hi-Z invalidate the entire result.
        const cacheable=this.visibilityCache!==false&&this.stableVisibility&&!!this.orderedCompute&&Number.isSafeInteger(frame)&&this.cameraF?.length>=44;
        const planes=this.visibilityPlanes??(this.visibilityPlanes=new Float32Array(24));
        let same=cacheable&&this.visibilityFrame===frame-1&&this.visibilitySubmittedFrame===frame-1&&this.visibilityCulling===this.culling&&this.visibilityOrdered===this.orderedTransparency;
        if(cacheable)for(let i=0;i<24;i++){const value=this.cameraF[20+i];if(!Number.isFinite(value)||value!==planes[i])same=false;planes[i]=value;}
        this.visibilityFrame=cacheable?frame:-1;this.visibilityCulling=this.culling;this.visibilityOrdered=this.orderedTransparency;
        const pending=this.visibilityPending??(this.visibilityPending=new Set());pending.clear();
        for(const b of this.batches.values()){
            if(this.orderedTransparency&&b.material.alphaMode==='blend'){b.visibilityFrame=-1;continue;}
            if(same&&!this.sampleThisFrame&&b.visibilityFrame===frame-1)this.visibilityCachedBatches++;
            else pending.add(b);
            b.visibilityFrame=cacheable?frame:-1;
        }
        this.visibilityDispatches=this.dispatchVisibility(encoder,this.compute,b=>b.computeGroup,b=>pending.has(b),'GPU frustum culling',this.orderedCompute);
        pending.clear();
    }
    drawBatch(pass,b,args=b.args){
        pass.setVertexBuffer(0,b.mesh.vertex);
        if(b.lightmapped)pass.setVertexBuffer(1,b.mesh.uv2);
        pass.setIndexBuffer(b.mesh.index,b.mesh.indexFormat);
        pass.drawIndexedIndirect(args,0);
    }
    drawSky(pass) {
        const environment=this.environment;
        if(!environment.skyVisible)return;
        const video=environment.skyVideo;
        if(video?.external){
            const group=video.heldFrame&&video.skyBindGroup||makeGroup(this.device,this.videoSkyPipeline,1,[video.external,video.sampler]);
            if(video.heldFrame)video.skyBindGroup=group;
            pass.setPipeline(this.videoSkyPipeline);
            pass.setBindGroup(0,this.videoSkyGroup);
            pass.setBindGroup(1,group);
            pass.draw(3);
            return;
        }
        if(environment.skyPrepared?.videoSource!==undefined||!environment.skyDrawable)return;
        if(this.skyRevision!==environment.revision||this.boundSkyView!==environment.skyView||
           this.boundSkyFloatView!==environment.skyFloatView||this.boundSkyCubeView!==environment.skyCubeView){
            this.skyGroup=makeGroup(this.device,this.skyPipeline,0,[buf(this.clusters.uniform),...environment.bindings(true),
                buf(this.cameraBuffer),environment.skyView,environment.skyFloatView,environment.skySampler]);
            this.skyRevision=environment.revision;
            this.boundSkyView=environment.skyView;
            this.boundSkyFloatView=environment.skyFloatView;
            this.boundSkyCubeView=environment.skyCubeView;
        }
        pass.setPipeline(this.skyPipeline);
        pass.setBindGroup(0,this.skyGroup);
        pass.draw(3);
    }
    // One command path for direct rendering and native render bundles. A bundle
    // captures references, not instance data: indirect counts remain GPU-owned.
    encodeOpaque(pass) {
        pass.setPipeline(this.pipeline);
        pass.setBindGroup(2, this.shadows.group);
        pass.setBindGroup(3, this.clusters.renderGroup);
        let currentPipeline=this.pipeline;
        for (const b of this.opaqueBatches) {
            if(this.occlusion?.active&&b.cellHidden)continue;
            const base=b.lightmapped?(b.atlasBuffer?this.atlasPipeline:this.lightmapPipeline):b.windActive?this.windPipeline:(b.material.customPipeline??this.pipeline),next=meshPipeline(this,base,b.mesh);
            if(next!==currentPipeline){
                pass.setPipeline(next);
                currentPipeline=next;
            }
            pass.setBindGroup(0, b.renderGroup);
            pass.setBindGroup(1, b.lightmapped?b.material.lightmapGroup:b.material.group);
            if(!this.lod.draw(pass,b,base,next))this.drawBatch(pass,b);
            else currentPipeline=null;
        }
    }
    drawOpaque(pass) {
        const batches=this.opaqueBatches;
        this.stats.opaqueBundleUsed=false;
        this.stats.opaqueBundleRebuilt=false;
        // LOD, custom pipelines and wind can change command topology. Leave them
        // on the existing path. Opt-in until matched native measurements exist.
        if(this.occlusion?.skippedDraws||this.opaqueBundles!==true||!batches.length||!this.device.createRenderBundleEncoder||!pass.executeBundles||
           batches.some(b=>b.lod||b.wind||b.material.customPipeline||b.mesh.skinAsset||b.lightmapped)){
            this.opaqueBundle=null;
            this.encodeOpaque(pass);
            return;
        }
        let cache=this.opaqueBundle;
        const matches=cache&&cache.shadow===this.shadows.group&&cache.cluster===this.clusters.renderGroup&&
            cache.pipeline===this.pipeline&&cache.entries.length===batches.length&&batches.every((b,i)=>{
                const e=cache.entries[i];
                return e.batch===b&&e.mesh===b.mesh&&e.vertex===b.mesh.vertex&&e.index===b.mesh.index&&e.indexFormat===b.mesh.indexFormat&&e.vertexStride===b.mesh.vertexStride&&
                    e.args===b.args&&e.group===b.renderGroup&&e.material===b.material.group;
            });
        if(!matches){
            const encoder=this.device.createRenderBundleEncoder({label:'Opaque indirect commands',colorFormats:['rgba16float'],depthStencilFormat:'depth32float'});
            this.encodeOpaque(encoder);
            cache=this.opaqueBundle={bundle:encoder.finish(),shadow:this.shadows.group,cluster:this.clusters.renderGroup,pipeline:this.pipeline,
                entries:batches.map(b=>({batch:b,mesh:b.mesh,vertex:b.mesh.vertex,index:b.mesh.index,indexFormat:b.mesh.indexFormat,vertexStride:b.mesh.vertexStride,args:b.args,group:b.renderGroup,material:b.material.group}))};
            this.stats.opaqueBundleRebuilt=true;
        }
        pass.executeBundles([cache.bundle]);
        this.stats.opaqueBundleUsed=true;
    }
    opaque(encoder) {
        const pass = encoder.beginRenderPass({
            label: 'HDR opaque',
            colorAttachments: [{ view: this.hdrView, clearValue: this.fogClear??this.clearColor, loadOp: 'clear', storeOp: 'store' }],
            depthStencilAttachment: { view: this.depthView, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: this.postprocessing.depthNeeded||this.gizmos?.enabled?'store':'discard' }
        });
        this.drawOpaque(pass);
        let currentPipeline;
        this.drawSky(pass);
        if(this.transparentBatches.length){
            pass.setPipeline(this.blendPipeline);pass.setBindGroup(2,this.shadows.group);pass.setBindGroup(3,this.clusters.renderGroup);
            currentPipeline=this.blendPipeline;
            const bind=b=>{
                const next=meshPipeline(this,b.material.customPipeline??this.blendPipeline,b.mesh);
                if(next!==currentPipeline){
                    pass.setPipeline(next);
                    currentPipeline=next;
                }
                pass.setBindGroup(0,b.renderGroup);
                pass.setBindGroup(1,b.material.group);
            };
            if(this.orderedTransparency){
                for(const run of this.transparentOrder.runs){
                    const b=run.batch;
                    bind(b);
                    pass.setVertexBuffer(0,b.mesh.vertex);
                    pass.setIndexBuffer(b.mesh.index,b.mesh.indexFormat);
                    pass.drawIndexed(b.mesh.indexCount,run.count,0,0,run.start);
                }
            }
            else for(const b of sortTransparent(this.transparentBatches,this.view)){bind(b);this.drawBatch(pass,b);}
        }
        this.splats?.draw(pass);
        this.particles.draw(pass);
        pass.end();
    }
    render(camera,timing=null,target=null) {
        if(timing){this.lastGameTime=timing.time;this.lastUnscaledTime=timing.unscaledTime;}
        const begin = performance.now();
        const cpu=this.cpuProfiler?.enabled&&timing?this.cpuProfiler:null;
        const autoSample = !target && this.geometryMetricsInterval > 0 && !this.geometryPending && begin-this.geometrySampleTime >= this.geometryMetricsInterval;
        this.sampleThisFrame = !target && (this.captureGeometry || autoSample);
        if(!target)this.captureGeometry = false;
        this.renderSerial++;
        cpu?.begin(this.renderSerial,begin);
        this.resize(target);
        this.skinning.prune();
        const gameTime=timing?.time??this.lastGameTime??0;
        const weather=this.environment.weather?.prepare(gameTime);
        this.environment.wind.prepare(gameTime,weather?.windScale??1);
        cpu?.mark();
        const lighting=this.updateCamera(camera,timing,false);
        cpu?.mark();
        this.particles.prepare(gameTime);this.splats?.prepare(gameTime);
        cpu?.mark();
        // Current-frame light selection and camera frusta are available before deformation.
        const regrouped=this.skinning.resolveShared(camera,this.skinning.cullingEnabled&&this.culling?{main:this.cameraF.subarray(20,44),shadows:this.shadows.pending}:null);
        if (regrouped||this.revision !== this.world.revision||(this.transparentBatches?.length&&this.orderedTransparency!==useOrderedTransparency(this,this.hasOccluders)))
            this.rebuild();
        this.skinning.prepare();
        this.updateInstances(lighting);
        cpu?.mark();
        if(timing)this.updateTextureStreaming(begin);
        this.impostors.tick();
        this.postprocessing.prepareTemporal(camera,target);
        // Upload the final raster projection once, after optional jitter.
        this.uploadCamera();
        this.lod.prepare();
        cpu?.mark();
        const wind=this.environment.wind;
        const f=this.cameraF,eye=f.subarray(16,19);
        let activeWindBatches=0,inactiveWindInstances=0,windCasters=false,windImpostorOnlyBatches=0,windImpostorOnlyInstances=0,windLODShadows=false;
        for(const b of this.opaqueBatches){
            b.windActive=!!(b.wind&&wind.frameSettings.enabled&&wind.maxSpeed>0&&windBatchMayDeform(b.windBounds,eye,f[82]));
            if(b.windActive&&windBatchOnlyImpostors(b,f)){b.windActive=false;windImpostorOnlyBatches++;windImpostorOnlyInstances+=b.items.length;}
            if(b.windActive){activeWindBatches++;windCasters||=b.castShadows;windLODShadows||=b.castShadows&&!!b.lod?.spec.impostor;}
            else if(b.wind)inactiveWindInstances+=b.items.length;
        }
        Object.assign(this.stats,{windActiveBatches:activeWindBatches,windInactiveInstances:inactiveWindInstances,windImpostorOnlyBatches,windImpostorOnlyInstances});
        if(windCasters){
            const key=[wind.gpuRevision,f[16],f[17],f[18],f[82],...(windLODShadows?[f[3],f[7],f[11],f[15]]:[])];
            if(!this.windShadowKey||key.length!==this.windShadowKey.length||key.some((v,i)=>v!==this.windShadowKey[i])){this.windShadowKey=key;this.casterRevision++;}
        }else if(this.windShadowKey){this.windShadowKey=null;this.casterRevision++;}
        this.shadows.prepare(this.casterRevision);
        cpu?.mark();
        this.occlusion.prepare(target);
        if(this.orderedTransparency&&this.transparentBatches.length)this.transparentOrder.prepare(this.transparentBatches,this.view,this.culling?this.cameraF.subarray(20,44):null,this.device.queue);
        this.postprocessing.prepare(camera,timing,target);
        cpu?.mark();
        const encoder = this.device.createCommandEncoder();
        const gpuTiming=target?null:this.profiler.begin(encoder,this.renderSerial,begin,this.occlusion.probe);
        this.environment.prepareVideos(gpuTiming?.encoder??encoder,(timing?.unscaledTime??performance.now()/1000));
        this.graph.execute({ encoder:gpuTiming?.encoder??encoder,outputView:target?.view });
        this.profiler.encode(encoder,gpuTiming);
        cpu?.mark();
        this.device.queue.submit([encoder.finish()]);
        this.postprocessing.temporal.submitted();
        this.environment.finishVideos();
        this.lod.submitted();this.visibilitySubmittedFrame=this.renderSerial;
        this.shadows.submitted();this.occlusion.submitted();this.clusters.submitted();
        this.profiler.submitted(gpuTiming);
        cpu?.mark();
        const transparentDraws=this.orderedTransparency?this.transparentOrder.draws:this.transparentBatches.length;
        const visibilityDispatches=this.batches.size?this.visibilityDispatches??0:0;
        Object.assign(this.stats, {
            orderedTransparency:this.orderedTransparency,
            transparentDraws,
            transparentOrderUploadBytes:this.orderedTransparency?this.transparentOrder.uploadedBytes:0,
            visibilityDispatches,
            visibilityCachedBatches:this.batches.size?this.visibilityCachedBatches??0:0,
            lodDispatches:this.lod.dispatches,
            lodCachedBatches:this.lod.cachedBatches,
            cpuSubmitMs: performance.now() - begin,
            transparentBatches:this.transparentBatches.length,
            drawCalls: (this.splats?.stats.splatDraws??0) + this.particles.stats.particleDraws + (this.particles.stats.volumeDraws??0) + this.opaqueBatches.length - this.occlusion.skippedDraws + transparentDraws - this.lod.drawnBatches + this.lod.drawCalls + this.postprocessing.drawCalls + (this.gizmos?.stats.draws??0) + Number(this.environment.skyVisible) + this.shadows.drawCalls + this.occlusion.drawCalls,
            dispatches: (this.splats?.stats.splatDispatches??0) + this.skinning.stats.skinDispatches + visibilityDispatches + this.lod.dispatches + this.shadows.dispatches + this.occlusion.dispatches + this.clusters.dispatches + this.postprocessing.dispatches,
            renderWidth: this.width,
            renderHeight: this.height,
            allocatedBytes: this.resources.bytes,
            visibleInstances: null,
            gpuMs: this.profiler.sample?.gpuMs??null,
            gpuTiming:this.profiler.sample,
            gpuTimingSupported:this.profiler.supported,
            environmentBytes:this.environment.bytes,environmentCubeSize:this.environment.residentSize,environmentCubeFormat:this.environment.cubeFormat,environmentIBLCPUBytes:this.environment.iblCPUBytes,environmentHDRSourceCPUBytes:this.environment.hdrSourceCPUBytes,environmentIBLResidency:this.environment.iblResidency,environmentBackground:this.environment.backgroundReport,environmentVideo:(this.environment.skyVideo??this.environment.video)?.report()??null,
            environmentEnabled:this.environment.enabled,
            ...this.shadows.stats(),
            ...this.occlusion.stats(),
            ...this.clusters.stats(),
            localLightUploadBytes:this.localLightUploadBytes,
            ...this.impostors.stats(),
            ...this.postprocessing.stats(),
            ...this.skinning.stats,
            ...this.particles.stats, ...this.splats?.stats
        });
        if(autoSample){
            this.geometrySampleTime=begin;
            this.geometryPending=this.measureGeometry().then(m=>{
                this.geometryMetrics=m;
                this.geometryMetricsError=null;
            }).catch(e=>{
                this.geometryMetricsError=String(e.message||e);
            }).finally(()=>{
                this.geometryPending=null;
            });
        }
    }
    // Read actual GPU indirect instance counts. Snapshot metadata before awaiting.
    async measureGeometry({details=false}={}) {
        const batches = [...this.batches.values()];
        const metadata=batches.map(b=>({
            orderedDraws:this.orderedTransparency&&b.material?.alphaMode==='blend'?b.orderDraws:undefined,
            count:b.items.length,
            indexCount:b.mesh.indexCount,
            vertexCount:b.mesh.vertexCount,
            impostor:b.lod?.spec.impostor,
            levels:b.lod?.spec.meshes.map(m=>({indexCount:m.indexCount,vertexCount:m.vertexCount}))
        }));
        const slots=metadata.reduce((n,m)=>n+2+(m.levels?.length??0),0);
        const frustumMeasured=!this.occlusion.active || this.sampleThisFrame;
        const sample={frame:this.renderSerial, timestamp:performance.now(), occlusion:this.occlusion.active, hiZ:!!(this.occlusion.active&&this.occlusion.depthEnabled), culling:this.culling};
        if (!batches.length) return {...sample,...summarizeGeometry(metadata,[],true),...(details?{heaviestBatches:[]}:{})};
        const descriptions=details?batches.map(b=>({
            meshId:b.mesh.id,
            exampleActant:b.items[0]?.actant.name,
            exampleParent:b.items[0]?.actant.parent?.name,
            lodEligible:b.lodEligible??null,
            lodAvailable:!!b.mesh.lod,
            lodError:b.mesh.lodError??null,
            lodThresholds:b.lod?this.lod.effectiveThresholds(b.lod.spec):[],
            lodUnit:b.lod?.spec.distanceMode?'world':'pixels'
        })):null;
        const u = bufferUsage();
        const staging = this.resources.buffer('visibility audit staging', slots * 4, u.MAP_READ | u.COPY_DST);
        try {
            const encoder = this.device.createCommandEncoder();
            let offset=0;
            for(const b of batches){
                encoder.copyBufferToBuffer(b.args,4,staging,offset,4);
                if(this.occlusion.active&&frustumMeasured)encoder.copyBufferToBuffer(b.args,INDIRECT_FRUSTUM_OFFSET,staging,offset+4,4);
                offset+=8;
                if(b.lod)for(let j=0;j<b.lod.spec.meshes.length;j++,offset+=4)encoder.copyBufferToBuffer(b.lod.args,j*INDIRECT_BYTES+4,staging,offset,4);
            }
            this.device.queue.submit([encoder.finish()]);
            await staging.mapAsync(GPUMapMode.READ);
            const counts = new Uint32Array(staging.getMappedRange()).slice();
            const pairs=new Uint32Array(batches.length*2), lodCounts=[];let at=0;
            for(let i=0;i<metadata.length;i++){
                pairs[2*i]=counts[at];pairs[2*i+1]=sample.occlusion?counts[at+1]:counts[at];at+=2;
                const n=metadata[i].levels?.length??0;lodCounts.push(n?counts.slice(at,at+n):null);at+=n;
            }
            const result=summarizeGeometry(metadata,pairs,frustumMeasured,lodCounts);
            if(descriptions)result.heaviestBatches=metadata.map((m,i)=>{
                const {registeredInstances,visibleInstances,submittedTriangles,lodInstances,impostorInstances}=summarizeGeometry([m],pairs.subarray(i*2,i*2+2),frustumMeasured,[lodCounts[i]]);
                return {
                    ...descriptions[i],
                    registeredInstances,
                    visibleInstances,
                    trianglesPerInstance:m.indexCount/3,
                    levelTriangles:m.levels?.map(l=>l.indexCount/3)??[],
                    submittedTriangles,
                    lodInstances,
                    impostorInstances
                };
            }).sort((a,b)=>b.submittedTriangles-a.submittedTriangles).slice(0,10);
            staging.unmap();
            return {...sample,...result};
        }
        finally { this.resources.release(staging); }
    }
    // Diagnostic only: copy HDR pixels from the completed primary pass.
    async readHDR({x=0,y=0,width=this.width-x,height=this.height-y}={}) {
        if(![x,y,width,height].every(Number.isInteger)||x<0||y<0||width<1||height<1||x+width>this.width||y+height>this.height)throw Error('Invalid HDR readback region');
        const row=Math.ceil(width*8/256)*256;
        const staging=this.resources.buffer('HDR audit staging',row*height,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);
        try{
            const encoder=this.device.createCommandEncoder();
            encoder.copyTextureToBuffer({texture:this.hdr,origin:[x,y,0]},{buffer:staging,bytesPerRow:row,rowsPerImage:height},[width,height]);
            this.device.queue.submit([encoder.finish()]);
            await staging.mapAsync(GPUMapMode.READ);const raw=new Uint16Array(staging.getMappedRange()),pixels=new Uint16Array(width*height*4);
            for(let y=0;y<height;y++)pixels.set(raw.subarray(y*row/2,y*row/2+width*4),y*width*4);
            staging.unmap();return pixels;
        }finally{this.resources.release(staging);}
    }
    async captureGeometryNow(camera,options) { this.captureGeometry=true;this.render(camera);return this.measureGeometry(options); }
    async measureVisible() { return (await this.measureGeometry()).visibleInstances; }
    dispose() {
        this.disposed=true;this.opaqueBundle=null;this.renderFilter=null;this.gizmos?.dispose();this.lodJobs?.close(Error('Renderer disposed'),true);this.assetJobs?.close();
        this.occlusion?.dispose();
        this.impostors?.clear();
        this.profiler.dispose();this.cpuProfiler.configure(false);
        this.textureIdleSince=null;
        this.particles.dispose();this.splats?.dispose();
        this.textureManager.dispose();
        this.environment?.useProcedural();
        this.resources.dispose();
        this.context.unconfigure();
        this.skinning.assets.clear();this.skinning.meshes.clear();this.skinning.shared.clear();this.skinning.slots.clear();this.skinning.pending.length=0;
        this.transparentOrder.reset([]);
        this.world?.transformObservers?.delete(this.instanceObserver);
        this.instanceSlots?.clear();this.presentedTransforms?.clear();
        this.batches.clear();this.dirtyBatches?.clear();this.bakedLightingBatches?.clear();
        this.meshes.clear();
        this.materials.clear();this.customPipelines?.clear();this.vertexVariants?.clear();
    }
}
