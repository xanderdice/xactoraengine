import {VisualChunkJobs} from '../streaming/chunk-jobs.js';
// Material texture formats and exact logical block allocation accounting.
const formats = new Map();
function add(vk, name, bw, bh, bytes, feature = null) { formats.set(vk, {name,bw,bh,bytes,feature}); }
add(37,'rgba8unorm',1,1,4); add(43,'rgba8unorm-srgb',1,1,4); add(97,'rgba16float',1,1,8);
add(123,'rgb9e5ufloat',1,1,4); add(143,'bc6h-rgb-ufloat',4,4,16,'texture-compression-bc');
for (const [vk,name,bytes] of [[131,'bc1-rgba-unorm',8],[133,'bc1-rgba-unorm',8],[135,'bc2-rgba-unorm',16],[137,'bc3-rgba-unorm',16],[145,'bc7-rgba-unorm',16],[147,'etc2-rgb8unorm',8],[149,'etc2-rgb8a1unorm',8],[151,'etc2-rgba8unorm',16]]) {
    const feature=name.startsWith('bc')?'texture-compression-bc':'texture-compression-etc2';
    add(vk,name,4,4,bytes,feature);add(vk+1,name+'-srgb',4,4,bytes,feature);
}
[[4,4],[5,4],[5,5],[6,5],[6,6],[8,5],[8,6],[8,8],[10,5],[10,6],[10,8],[10,10],[12,10],[12,12]].forEach(([w,h],i)=>{
    add(157+i*2,`astc-${w}x${h}-unorm`,w,h,16,'texture-compression-astc');add(158+i*2,`astc-${w}x${h}-unorm-srgb`,w,h,16,'texture-compression-astc');
});
export const textureFormat = vk=>formats.get(vk);
// Linear nonnegative RGB with a shared 5-bit exponent and 9-bit mantissas.
// Reject a whole atlas if any channel would exceed the error budget. In
// particular, preserve dim channels next to very bright colored illumination.
// Input is already validated by createLightmap; preparation only, never per frame.
export function packLightmapRGB9E5(rgb){
    const data=new Uint8Array(rgb.length/3*4),view=new DataView(data.buffer);
    for(let i=0,j=0;i<rgb.length;i+=3,j+=4){
        const r=rgb[i],g=rgb[i+1],b=rgb[i+2],max=Math.max(r,g,b);
        if(max>65408)return null;
        let e=Math.max(0,Math.min(31,Math.floor(Math.log2(max))+16)),step=2**(e-24);
        if(Math.round(max/step)>511&&e<31){e++;step*=2;}
        const a=Math.round(r/step),c=Math.round(g/step),d=Math.round(b/step);
        if(Math.abs(a*step-r)>Math.max(.0005,r*.01)||Math.abs(c*step-g)>Math.max(.0005,g*.01)||Math.abs(d*step-b)>Math.max(.0005,b*.01))return null;
        view.setUint32(j,(e<<27)|(d<<18)|(c<<9)|a,true);
    }
    return data;
}

export const mipSize=(n,m)=>Math.max(1,Math.floor(n/2**m));
export const levelBytes=(f,w,h)=>Math.ceil(w/f.bw)*Math.ceil(h/f.bh)*f.bytes;
const id=[0xab,0x4b,0x54,0x58,0x20,0x32,0x30,0xbb,0x0d,0x0a,0x1a,0x0a];
export function parseKTX2(input) {
    const data=input instanceof Uint8Array?input:new Uint8Array(input);
    if(data.length<80||!id.every((x,i)=>data[i]===x))throw Error('KTX2 inválido');
    const v=new DataView(data.buffer,data.byteOffset,data.byteLength), u=o=>v.getUint32(o,true), big=o=>{const n=v.getBigUint64(o,true);if(n>BigInt(Number.MAX_SAFE_INTEGER))throw Error('KTX2 offset fuera de rango');return Number(n);};
    const vk=u(12),width=u(20),height=u(24),count=u(40),supercompression=u(44);
    if(!width||!height||u(28)||u(32)||u(36)!==1||!count||count>1+Math.floor(Math.log2(Math.max(width,height)))||80+count*24>data.length)throw Error('KTX2: solo texturas 2D, sin arrays ni cubemaps, con niveles explícitos');
    const format=formats.get(vk), levels=[];
    if(vk!==0&&!format)throw Error(`KTX2 VkFormat ${vk} no soportado`);
    for(let i=0;i<count;i++){
        const o=80+i*24,start=big(o),len=big(o+8),raw=big(o+16),w=mipSize(width,i),h=mipSize(height,i);
        if(start<80+count*24||!len||start>data.length||len>data.length-start)throw Error('KTX2 nivel truncado');
        if(format&&supercompression===0&&(len!==levelBytes(format,w,h)||raw!==len))throw Error('KTX2 tamaño de nivel incorrecto');
        levels.push({width:w,height:h,data:data.subarray(start,start+len)});
    }
    const kvStart=u(56),kvBytes=u(60);
    if(kvBytes){if(kvStart<80+count*24||kvStart>data.length||kvBytes>data.length-kvStart)throw Error('KTX2 metadata truncada');let p=kvStart;const end=p+kvBytes;while(p<end){if(p+4>end)throw Error('KTX2 metadata inválida');const len=u(p);p+=4;if(!len||len>end-p)throw Error('KTX2 metadata inválida');const entry=data.subarray(p,p+len),zero=entry.indexOf(0);if(zero<1)throw Error('KTX2 metadata inválida');const key=new TextDecoder().decode(entry.subarray(0,zero));if(key==='KTXorientation'&&new TextDecoder().decode(entry.subarray(zero+1)).replace(/\0+$/,'')!=='rd')throw Error('KTX2 orientación no soportada; exportar rd');p+=Math.ceil(len/4)*4;if(p>end)throw Error('KTX2 metadata inválida');}}
    return {width,height,vk,format,supercompression,levels,source:data};
}
export const toLinear=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
const linear8=Float64Array.from({length:256},(_,i)=>toLinear(i/255));
export const toSRGB=x=>x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055;
function validateRGBA(width,height,rgba,colorSpace,normal){
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||!(rgba instanceof Uint8Array)||rgba.length!==width*height*4||!['srgb','linear'].includes(colorSpace)||normal&&colorSpace!=='linear')throw Error('Expected RGBA8 data');
}
function* rgbaMipSteps(width,height,rgba,{colorSpace='srgb',mipmaps=true,normal=false}={}) {
    validateRGBA(width,height,rgba,colorSpace,normal);
    const levels=[{width,height,data:new Uint8Array(rgba)}],srgb=colorSpace==='srgb',sum=[0,0,0,0];
    while(mipmaps&&(width>1||height>1)){
        const prev=levels.at(-1),w=mipSize(width,1),h=mipSize(height,1),data=new Uint8Array(w*h*4);
        for(let y=0;y<h;y++){for(let x=0;x<w;x++){
            sum.fill(0);let n=0;
            for(let sy=Math.floor(y*height/h);sy<Math.floor((y+1)*height/h);sy++)for(let sx=Math.floor(x*width/w);sx<Math.floor((x+1)*width/w);sx++){
                const k=(sy*width+sx)*4;n++;for(let c=0;c<4;c++){const v=prev.data[k+c]/255;sum[c]+=srgb&&c<3?linear8[prev.data[k+c]]:v;}
            }
            const k=(y*w+x)*4;for(let c=0;c<4;c++)sum[c]/=n;
            if(normal){const l=Math.hypot(sum[0]*2-1,sum[1]*2-1,sum[2]*2-1);for(let c=0;c<3;c++)sum[c]=l>1e-8?(sum[c]*2-1)/l*.5+.5:c===2?1:.5;}
            for(let c=0;c<4;c++)data[k+c]=Math.round(255*(srgb&&c<3?toSRGB(sum[c]):sum[c]));
        }
        yield; }
        levels.push({width:w,height:h,data});width=w;height=h;
    }
    return {format:formats.get(srgb?43:37),levels};
}
export function rgbaMipChain(width,height,rgba,options={}) {const it=rgbaMipSteps(width,height,rgba,options);let result;do{result=it.next();}while(!result.done);return result.value;}
export function supportedTextureFormats(features){return [...new Set([...formats.values()].filter(f=>!f.feature||features.has(f.feature)).map(f=>f.name))];}
export function basisTarget(features,{srgb=true,alpha=true}={}){
    const suffix=srgb?'-srgb':'';
    if(features.has('texture-compression-astc'))return {code:10,format:'astc-4x4-unorm'+suffix};
    if(features.has('texture-compression-bc'))return {code:6,format:'bc7-rgba-unorm'+suffix};
    if(features.has('texture-compression-etc2'))return {code:alpha?1:0,format:(alpha?'etc2-rgba8unorm':'etc2-rgb8unorm')+suffix};
    return {code:13,format:'rgba8unorm'+suffix};
}
// Adapter for official Basis Universal Emscripten transcoder, provided locally by the application.
export async function transcodeBasis(parsed, module, features, options={}){
    const api=await module;if(!api?.KTX2File||!api.initializeBasis)throw Error('Basis Universal KTX2 transcoder no disponible');
    api.initializeBasis();const file=new api.KTX2File(parsed.source);
    try{
        if(!file.isValid()||file.isHDR?.()||(!file.isETC1S()&&!file.isUASTC())||!file.startTranscoding())throw Error('Basis KTX2 LDR ETC1S/UASTC inválido o no soportado');
        const target=basisTarget(features,{srgb:options.colorSpace?options.colorSpace==='srgb':(file.isSRGB?.()??file.getDFDTransferFunc()===2),alpha:!!file.getHasAlpha()});
        const format=[...formats.values()].find(f=>f.name===target.format);
        const levels=parsed.levels.map(({width,height},i)=>{
            const size=file.getImageTranscodedSizeInBytes(i,0,0,target.code);
            if(size!==levelBytes(format,width,height))throw Error('Basis tamaño transcodificado inesperado');
            const data=new Uint8Array(size);if(!file.transcodeImage(data,i,0,0,target.code,0,-1,-1))throw Error(`Basis error en mip ${i}`);return {width,height,data};
        });return {format,levels};
    }finally{file.close();file.delete();}
}
function* hashSteps(source){let h=2166136261;for(const l of source.levels){for(let start=0;start<l.data.length;start+=65536){const end=Math.min(start+65536,l.data.length);for(let i=start;i<end;i++)h=Math.imul(h^l.data[i],16777619);yield;}}return `${source.format.name}:${source.levels.map(l=>`${l.width}x${l.height}`).join(',')}:${h>>>0}`;}
function hashSource(source){const it=hashSteps(source);let result;do{result=it.next();}while(!result.done);return result.value;}
// Optional lossless backing for RGBA8: omit channels constant within a mip.
// The GPU format and canonical hash always describe the original RGBA bytes.
function* compactMipSteps(source){
    if(source.format.name!=='rgba8unorm'&&source.format.name!=='rgba8unorm-srgb')return source;
    for(let m=0;m<source.levels.length;m++){
        const l=source.levels[m],raw=l.data;if(raw.length<65536)continue;
        const constants=raw.slice(0,4);let mask=0;
        // Find varying channels independently; most channels differ within a few pixels.
        for(let c=0;c<4;c++){
            for(let start=0;start<raw.length;start+=65536){
                const end=Math.min(start+65536,raw.length);let differs=false;
                for(let i=start+c;i<end;i+=4)if(raw[i]!==constants[c]){differs=true;break;}
                if(differs){mask|=1<<c;break;}yield;
            }
        }
        if(mask===15)continue;
        const stride=[0,1,2,3].filter(c=>mask&(1<<c)).length,data=new Uint8Array(raw.length/4*stride);let j=0;
        if(stride)for(let start=0;start<raw.length;start+=65536){
            const end=Math.min(start+65536,raw.length);
            for(let i=start;i<end;i+=4){if(mask&1)data[j++]=raw[i];if(mask&2)data[j++]=raw[i+1];if(mask&4)data[j++]=raw[i+2];if(mask&8)data[j++]=raw[i+3];}
            yield;
        }
        source.levels[m]={width:l.width,height:l.height,data,mask,constants};
    }
    return source;
}
function unpackMip(l){
    if(l.archived)throw Error("Mip CPU archivado; usar setMipAsync");
    if(l.mask===undefined)return l.data;
    const data=new Uint8Array(l.width*l.height*4);let j=0;
    const [r,g,b,a]=l.constants,mask=l.mask,raw=l.data;
    if(mask===0){new Uint32Array(data.buffer).fill(new Uint32Array(l.constants.slice().buffer)[0]);return data;}
    if(mask===7){for(let i=0;i<data.length;i+=4){data[i]=raw[j++];data[i+1]=raw[j++];data[i+2]=raw[j++];data[i+3]=a;}return data;}
    for(let i=0;i<data.length;i+=4){data[i]=mask&1?raw[j++]:r;data[i+1]=mask&2?raw[j++]:g;data[i+2]=mask&4?raw[j++]:b;data[i+3]=mask&8?raw[j++]:a;}
    return data;
}
function validMipData(f,l,owned){
    if(!(l.data instanceof Uint8Array))return false;
    if(l.mask===undefined)return l.data.length===levelBytes(f,l.width,l.height);
    return owned&&(f.name==='rgba8unorm'||f.name==='rgba8unorm-srgb')&&Number.isInteger(l.mask)&&l.mask>=0&&l.mask<15&&l.constants instanceof Uint8Array&&l.constants.length===4&&l.data.length===l.width*l.height*[0,1,2,3].filter(c=>l.mask&(1<<c)).length;
}
// CPU-only entry point for the existing persistent module-worker transport.
export function prepareTexture(_x,_z,{input}){
    const {width,height,data,options,compact}=input,source=rgbaMipChain(width,height,data,options),key=hashSource(source);
    if(compact)for(const _ of compactMipSteps(source)){} // same generator as cooperative fallback
    return {source,key};
}
// Hash selects candidates only. Compare exact bytes, using aligned words when possible.
function bytesEqual(a,b){
    if(a===b)return true;
    if(a.length!==b.length)return false;
    let i=0;
    if((a.byteOffset|b.byteOffset)%4===0){
        const n=Math.floor(a.length/4),x=new Uint32Array(a.buffer,a.byteOffset,n),y=new Uint32Array(b.buffer,b.byteOffset,n);
        for(let j=0;j<n;j++)if(x[j]!==y[j])return false;
        i=n*4;
    }
    for(;i<a.length;i++)if(a[i]!==b[i])return false;
    return true;
}
// Compare exact canonical pixels without expanding compact backing into a new array.
function equalMip(a,b){
    if(a.width!==b.width||a.height!==b.height||a.archived||b.archived)return false;
    if(a.mask===b.mask)return bytesEqual(a.data,b.data)&&(a.mask===undefined||bytesEqual(a.constants,b.constants));
    const am=a.mask??15,bm=b.mask??15;let ai=0,bi=0;
    for(let i=0;i<a.width*a.height;i++)for(let c=0;c<4;c++){
        const bit=1<<c,av=am&bit?a.data[ai++]:a.constants[c],bv=bm&bit?b.data[bi++]:b.constants[c];
        if(av!==bv)return false;
    }
    return true;
}
function equal(a,b){return a===b||a.format.name===b.format.name&&a.levels.length===b.levels.length&&a.levels.every((l,i)=>equalMip(l,b.levels[i]));}
// A sampled base-image key is only a cheap candidate selector. The full base
// bytes and the mip recipe must match before skipping preparation entirely.
function rgbaRecipeKey(w,h,data,{colorSpace='srgb',mipmaps=true,normal=false}={}){
    let key=`${w}x${h}:${colorSpace}:${!!mipmaps}:${!!normal}`;
    for(let i=0;i<16;i++){const p=Math.floor((w*h-1)*i/15)*4;key+=`:${data[p]|data[p+1]<<8|data[p+2]<<16|data[p+3]<<24}`;}
    return key;
}
// Stable handles permit physical mip replacement without breaking material references.
export class TextureManager {
    constructor(device,resources,onChange=()=>{}){this.device=device;this.resources=resources;this.onChange=onChange;this.handles=new Set();this.cache=new Map();this.rgbaCache=new Map();this.budgetBytes=128*1048576;this.basis=null;this.jobs=null;this.closed=false;this.streamingChanges=0;this.streamingError=null;this.compactSources=false;this.uploadedBytes=0;this.copiedBytes=0;this.copySubmissions=0;this.backingJob=null;this.archivedBytes=0;this.restoredBytes=0;this.autoBackingEnabled=false;this.backingStableSince=null;this.backingLastTick=null;this.backingDemand=null;this.backingRejected=new WeakSet();this.autoBackingJobs=0;this.backingError=null;}
    get bytes(){let n=0;for(const h of this.handles)n+=h.bytes;return n;}
    report(){let sourceBytes=0,baseline=0,fullBytes=0,compactLevels=0,archivedLevels=0,archivedSourceBytes=0;const residentMips={},sources=new Set();for(const h of this.handles){residentMips[h.baseMip]=(residentMips[h.baseMip]??0)+1;fullBytes+=this.sizeAt(h,0);if(!sources.has(h.source)){sources.add(h.source);for(const l of h.source.levels){sourceBytes+=l.data.byteLength+(l.constants?.byteLength??0);if(l.mask!==undefined)compactLevels++;if(l.archived){archivedLevels++;archivedSourceBytes+=l.data.byteLength;}}}baseline+=h.source.levels.reduce((n,l)=>n+l.width*l.height*4,0);}return {textures:this.handles.size,uniqueSources:sources.size,residentBytes:this.bytes,sourceBytes,fullBytes,compactLevels,archivedLevels,archivedSourceBytes,backingPending:!!this.backingJob,autoBackingEnabled:this.autoBackingEnabled,autoBackingJobs:this.autoBackingJobs,backingError:this.backingError,archivedBytes:this.archivedBytes,restoredBytes:this.restoredBytes,compactSources:this.compactSources,residentMips,rgba8BaselineBytes:baseline,budgetBytes:this.budgetBytes,formats:supportedTextureFormats(this.device.features),basisReady:!!this.basis,preparationWorker:this.jobs?.report()??null,streamingChanges:this.streamingChanges,streamingError:this.streamingError,uploadedBytes:this.uploadedBytes,copiedBytes:this.copiedBytes,copySubmissions:this.copySubmissions};}
    // rgbaMipChain owns its arrays, including a defensive copy of the input.
    rgba(w,h,data,options={}){return this._create(rgbaMipChain(w,h,data,options),options,undefined,true);}
    async rgbaAsync(w,h,data,options={},work){
        work.check();if(this.closed)throw Error('Texture manager disposed');
        const {colorSpace='srgb',normal=false}=options;validateRGBA(w,h,data,colorSpace,normal);
        // Limit synchronous exact base comparison to the usual worker-sized inputs.
        // Packed backing is intentionally not expanded for this fast path.
        const recipe=data.byteLength>=262144&&data.byteLength<=16*1048576?rgbaRecipeKey(w,h,data,options):null;
        if(recipe){
            const cached=work.run('textureBaseLookup',()=>{for(const candidate of this.rgbaCache.get(recipe)??[])if(!candidate.source.levels.some(l=>l.archived)&&equalMip(candidate.source.levels[0],{width:w,height:h,data}))return candidate;});
            if(cached){work.texturePreparation.reusedSources++;return this.rememberRGBA(this._create(cached.source,options,cached.key,true,work),recipe);}
        }
        let prepared;const compact=this.compactSources;
        const limit=Math.min(32*1048576,Math.floor(this.budgetBytes/2));
        // The full mip chain is < 4/3 of the base for 2D square textures;
        // a factor of two also covers thin textures and bounds the transfer.
        if(data instanceof Uint8Array&&data.byteLength>=262144&&data.byteLength*2<=limit&&typeof Worker==='function'){
            this.jobs??=new VisualChunkJobs({module:import.meta.url,exportName:'prepareTexture',resolve:()=>null,workers:1,maxBytes:32*1048576});
            if(this.jobs.available){
                const begin=performance.now();
                try{
                    const result=await work.run('textureWorkerSubmit',()=>{
                        // Never detach the caller's data; it is also the fallback source.
                        const copy=data.slice();return this.jobs.submit(0,0,{chunkSize:1,maxBytes:limit,input:{width:w,height:h,data:copy,compact,options:{colorSpace:options.colorSpace,mipmaps:options.mipmaps,normal:options.normal}},transfer:[copy.buffer]});
                    });
                    prepared=result.payload;work.texturePreparation.workerJobs++;work.texturePreparation.workerMs+=result.workerMs;work.texturePreparation.transferredBytes+=result.bytes;
                }catch(error){work.check();if(this.closed)throw error;work.texturePreparation.workerFailures++;this.jobs.unavailable=true;this.jobs.close();}
                finally{work.texturePreparation.waitMs+=performance.now()-begin;}
            }
        }
        work.check();if(this.closed)throw Error('Texture manager disposed');
        if(!prepared){work.texturePreparation.cooperativeJobs++;const source=await work.iterate('textureMipmaps',rgbaMipSteps(w,h,data,options));prepared={source,key:await work.iterate('textureHash',hashSteps(source))};if(compact)await work.iterate('textureCompact',compactMipSteps(source));}
        await work.checkpoint();if(this.closed)throw Error('Texture manager disposed');
        // Both paths own their mip arrays; avoid a redundant copy at commit.
        return this.rememberRGBA(this._create(prepared.source,options,prepared.key,true,work),recipe);
    }
    rememberRGBA(h,recipe){
        if(recipe&&!h.rgbaKey){let bucket=this.rgbaCache.get(recipe);if(!bucket)this.rgbaCache.set(recipe,bucket=new Set());bucket.add(h);h.rgbaKey=recipe;}
        return h;
    }
    async enableBasis(path='/vendor/basis/'){
        if(this.basis)return this.basis;
        const root=new URL(path,location.href);if(root.origin!==location.origin)throw Error('El codec debe estar alojado localmente');
        const url=new URL('basis_transcoder.js',root);
        if(typeof globalThis.BASIS!=='function')await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=url.href;script.onload=resolve;script.onerror=()=>reject(Error('Faltan basis_transcoder.js y .wasm en vendor/basis/'));document.head.append(script);});
        if(typeof globalThis.BASIS!=='function')throw Error('Se necesita el wrapper clásico BASIS de Emscripten');
        const module=await globalThis.BASIS({locateFile:file=>new URL(file,root).href});if(!module?.KTX2File)throw Error('Codec Basis sin soporte KTX2');this.basis=module;return module;
    }
    async ktx2(input,options={}){
        const p=parseKTX2(input);let source=p;
        if(p.vk===0){if(!this.basis)throw Error('Instalá/configurá el transcoder Basis Universal local para ETC1S/UASTC');source=await transcodeBasis(p,this.basis,this.device.features,options);}
        else if(p.supercompression!==0)throw Error('KTX2 supercompresión nativa no soportada; usar bloques sin supercompresión o Basis');
        if(options.colorSpace&&!['linear','srgb'].includes(options.colorSpace))throw Error('Espacio de color inválido');
        if(options.colorSpace){const desired=options.colorSpace==='srgb';if(desired!==source.format.name.endsWith('-srgb'))throw Error('KTX2 espacio de color no coincide con el material');}
        return this.create(source,options);
    }
    validBase(f,l){return l.width<=this.device.limits.maxTextureDimension2D&&l.height<=this.device.limits.maxTextureDimension2D&&l.width%f.bw===0&&l.height%f.bh===0;}
    sizeAt(h,m){return h.source.levels.slice(m).reduce((n,l)=>n+levelBytes(h.source.format,l.width,l.height),0);}
    choose(h,requested,available){for(let m=requested;m<h.source.levels.length;m++)if(this.validBase(h.source.format,h.source.levels[m])&&this.sizeAt(h,m)<=available)return m;throw Object.assign(Error('Presupuesto o alineación de textura incompatible'),{code:'TEXTURE_BUDGET'});}
    create(source,options={}){return this._create(source,options);}
    _create(source,{baseMip=0,pinned=false,owner=null}={},preparedKey,owned=false,work=null){
        if(this.closed)throw Error('Texture manager disposed');
        const f=source.format;if(!f||!source.levels?.length)throw Error('Fuente de textura vacía');
        const base=source.levels[0];if(source.levels.length>1+Math.floor(Math.log2(Math.max(base.width,base.height)))||source.levels.some((l,i)=>!Number.isSafeInteger(l.width)||!Number.isSafeInteger(l.height)||l.width<1||l.height<1||l.width!==mipSize(base.width,i)||l.height!==mipSize(base.height,i)||!validMipData(f,l,owned)))throw Error('Fuente de textura inválida');
        if(f.feature&&!this.device.features.has(f.feature))throw Error(`GPU no soporta ${f.feature}`);
        if(!Number.isInteger(baseMip)||baseMip<0||baseMip>=source.levels.length)throw Error('Mip inválido');
        const key=preparedKey??hashSource(source),bucket=this.cache.get(key)||[];
        let shared=null;
        const lookup=()=>bucket.find(h=>{if(!equal(h.source,source))return false;shared??=h.source;return h.pinned===pinned&&h.requestedMip===baseMip;});
        const existing=work?work.run('textureCacheLookup',lookup):lookup();if(existing){if(owner)existing.owners.add(owner);else existing.manual=true;return existing;}
        const h={source:shared??(owned?source:{format:f,levels:source.levels.map(l=>({...l,data:l.data.slice()}))}),pinned,owners:new Set(owner?[owner]:[]),manual:!owner,requestedMip:baseMip,bytes:0,texture:null,baseMip:0,get width(){return this.texture.width;},get height(){return this.texture.height;},get format(){return this.source.format.name;},get mipLevelCount(){return this.source.levels.length-this.baseMip;},createView(...args){return this.texture.createView(...args);}};
        const m=this.choose(h,baseMip,this.budgetBytes-this.bytes);if(work)work.run('textureUpload',()=>this.replace(h,m));else this.replace(h,m);this.handles.add(h);bucket.push(h);this.cache.set(key,bucket);h.key=key;return h;
    }
    replace(h,m){
        const f=h.source.format,levels=h.source.levels.slice(m),base=levels[0],bytes=this.sizeAt(h,m);
        // Only uncompressed RGBA8 uses GPU copies for now. Compressed formats
        // retain the existing block-aligned upload path, including tiny mips.
        const copyable=f.bw===1&&f.bh===1&&f.bytes===4&&typeof GPUTextureUsage.COPY_SRC==='number'&&typeof this.device.createCommandEncoder==='function'&&typeof this.device.queue.submit==='function';
        const old=h.texture,oldMip=h.baseMip,oldBytes=h.bytes;
        if(levels.some((l,i)=>l.archived&&!(copyable&&old&&(old.usage&GPUTextureUsage.COPY_SRC)&&m+i>=oldMip)))throw Error('Mip CPU archivado; usar setMipAsync');
        const t=this.resources.texture('material texture '+f.name,{size:[base.width,base.height],format:f.name,mipLevelCount:levels.length,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|(copyable?GPUTextureUsage.COPY_SRC:0)},bytes);
        let encoder=null,uploaded=0,copied=0;
        try{
            for(let i=0;i<levels.length;i++){
                const l=levels[i],w=Math.ceil(l.width/f.bw)*f.bw,ht=Math.ceil(l.height/f.bh)*f.bh,n=levelBytes(f,l.width,l.height),sourceMip=m+i-oldMip;
                if(copyable&&old&&(old.usage&GPUTextureUsage.COPY_SRC)&&sourceMip>=0){
                    encoder??=this.device.createCommandEncoder({label:'material mip residency'});
                    encoder.copyTextureToTexture({texture:old,mipLevel:sourceMip},{texture:t,mipLevel:i},[w,ht,1]);copied+=n;
                }else{this.device.queue.writeTexture({texture:t,mipLevel:i},unpackMip(l),{bytesPerRow:w/f.bw*f.bytes},[w,ht]);uploaded+=n;}
            }
            if(encoder)this.device.queue.submit([encoder.finish()]);
        }catch(err){this.resources.release(t);throw err;}
        h.texture=t;h.baseMip=m;h.bytes=bytes;
        try{if(old)this.onChange(h);}catch(err){h.texture=old;h.baseMip=oldMip;h.bytes=oldBytes;this.resources.release(t);throw err;}
        if(old)this.resources.release(old);
        this.uploadedBytes+=uploaded;this.copiedBytes+=copied;if(encoder)this.copySubmissions++;
    }
    // Explicit opt-in lossless backing for nonresident RGBA mip prefixes.
    // Native asynchronous streams, one bounded operation per manager. No GPU readback.
    async archiveSource(h){return this.changeBacking(h,true);}
    async restoreSource(h){return this.changeBacking(h,false);}
    async changeBacking(h,archive,{first=0,last=Infinity,guard=()=>true}={}){
        if(!this.handles.has(h)||this.closed)throw Error('Textura no administrada');
        if(this.backingJob)throw Error('Hay una operación de fuentes CPU pendiente');
        const source=h.source,f=source.format;
        if(f.bw!==1||f.bh!==1||f.bytes!==4||typeof CompressionStream!=='function'||typeof DecompressionStream!=='function')return 0;
        const live=()=>[...this.handles].filter(x=>x.source===source);
        if(archive&&live().some(x=>x.pinned||!(x.texture.usage&GPUTextureUsage.COPY_SRC)))return 0;
        const minMip=()=>Math.min(...live().map(x=>x.baseMip));
        const job=(async()=>{
            let changed=0;
            for(let i=first;i<Math.min(last,source.levels.length);i++){
                const l=source.levels[i];
                if(this.closed||!live().length||!guard())break;
                if(archive?(i>=minMip()||l.archived||l.mask!==undefined||l.data.byteLength<262144||l.data.byteLength>16*1048576||this.backingRejected.has(l.data)):!l.archived)continue;
                const original=l.data,codec=archive?new CompressionStream('deflate'):new DecompressionStream('deflate');
                const data=new Uint8Array(await new Response(new Blob([original]).stream().pipeThrough(codec)).arrayBuffer());
                if(this.closed||!live().length||!guard())break;
                if(archive){
                    // Recheck demand after awaiting; never replace a newly resident level.
                    if(i>=minMip()||live().some(x=>x.pinned||!(x.texture.usage&GPUTextureUsage.COPY_SRC)))continue;
                    if(data.byteLength>original.byteLength*.75){this.backingRejected.add(original);continue;}
                    l.data=data;l.archived=true;changed+=original.byteLength-data.byteLength;this.archivedBytes+=original.byteLength-data.byteLength;
                }else{
                    if(data.byteLength!==levelBytes(f,l.width,l.height))throw Error('Fuente CPU archivada inválida');
                    l.data=data;delete l.archived;changed+=data.byteLength;this.restoredBytes+=data.byteLength;
                }
            }
            return changed;
        })();
        this.backingJob=job;
        try{return await job;}finally{if(this.backingJob===job)this.backingJob=null;}
    }
    async setMipAsync(h,m){
        if(this.backingJob)await this.backingJob;
        if(!this.handles.has(h)||h.pinned||!Number.isInteger(m)||m<0||m>=h.source.levels.length)throw Error('Textura o mip inválido');
        if(h.source.levels.slice(m,h.baseMip).some(l=>l.archived))await this.changeBacking(h,false,{first:m,last:h.baseMip});
        return this.setMip(h,m);
    }
    // Pixel demand is an estimate supplied by the renderer, not GPU feedback.
    // Manual base mip remains the finest permitted level. Change one handle per call.
    updateStreaming(demand,now){
        let best=null,blocked=false;const available=this.budgetBytes-this.bytes;
        for(const [h,pixels] of demand){
            if(!this.handles.has(h)||h.pinned||h.source.levels.length<2)continue;
            let desired=h.requestedMip;
            // Two texels per projected pixel, minimum 128 texels for automatic reductions.
            const minSize=2*Math.max(0,pixels);
            if(Number.isFinite(minSize))for(let m=desired+1;m<h.source.levels.length;m++){
                const l=h.source.levels[m];if(Math.max(l.width,l.height)<Math.max(128,minSize*(m>h.baseMip?1.25:.8)))break;
                if(this.validBase(h.source.format,l))desired=m;
            }
            let next;try{next=this.choose(h,desired,available+h.bytes);}catch{blocked=true;continue;}
            if(next>desired)blocked=true;
            if(next===h.baseMip)continue;
            const upgrade=next<h.baseMip,delta=Math.abs(this.sizeAt(h,next)-h.bytes);
            if(!best||upgrade&&!best.upgrade||upgrade===best.upgrade&&delta>best.delta)best={h,next,upgrade,delta};
        }
        // Only archive after sustained settled demand; any change or long sampling gap resets the dwell.
        if(this.autoBackingEnabled&&Number.isFinite(now)){
            if(best||blocked||this.backingLastTick===null||now<this.backingLastTick||now-this.backingLastTick>500)this.backingStableSince=now;
            this.backingLastTick=now;this.backingDemand=best||blocked?null:demand;
            if(!best&&!blocked&&now-this.backingStableSince>=2000&&!this.backingJob)this.archiveIdleMip();
        }else{this.backingStableSince=null;this.backingLastTick=null;this.backingDemand=null;}
        if(!best)return false;
        // Keep drawing the current GPU texture while the exact backing is recovered.
        if(best.upgrade&&best.h.source.levels.slice(best.next,best.h.baseMip).some(l=>l.archived)){
            if(!this.backingJob)this.changeBacking(best.h,false,{first:best.next,last:best.h.baseMip}).catch(error=>{this.streamingError=String(error.message??error);});
            return false;
        }
        try{this.replace(best.h,best.next);this.streamingChanges++;this.streamingError=null;return true;}
        catch(error){this.streamingError=String(error.message??error);return false;}
    }
    archiveIdleMip(){
        if(typeof CompressionStream!=='function'||typeof DecompressionStream!=='function'||this.backingError)return;
        let best=null;const sources=new Map();
        const eligible=h=>!h.pinned&&h.baseMip>0&&(h.texture.usage&GPUTextureUsage.COPY_SRC)&&Number.isFinite(this.backingDemand?.get(h));
        for(const h of this.handles){const limit=eligible(h)?h.baseMip:0,previous=sources.get(h.source);if(previous)previous.limit=Math.min(previous.limit,limit);else sources.set(h.source,{h,limit});}
        for(const [source,{h,limit}] of sources){
            const f=source.format;if(!limit||f.bw!==1||f.bh!==1||f.bytes!==4)continue;
            for(let i=0;i<limit;i++){const l=h.source.levels[i],n=l.data.byteLength;
                if(l.archived||l.mask!==undefined||n<262144||n>16*1048576||this.backingRejected.has(l.data))continue;
                if(!best||n>best.n)best={h,i,n,source:h.source};
            }
        }
        if(!best)return;
        this.autoBackingJobs++;
        this.changeBacking(best.h,true,{first:best.i,last:best.i+1,guard:()=>this.autoBackingEnabled&&[...this.handles].filter(h=>h.source===best.source).every(eligible)}).catch(error=>{this.backingError=String(error.message??error);});
    }
    setMip(h,m){if(!this.handles.has(h)||h.pinned)throw Error('Textura no administrada o fija');if(!Number.isInteger(m)||m<0||m>=h.source.levels.length)throw Error('Mip inválido');const next=this.choose(h,m,this.budgetBytes-this.bytes+h.bytes);if(next!==h.baseMip)this.replace(h,next);h.requestedMip=m;return next;}
    setBudget(bytes){if(!Number.isSafeInteger(bytes)||bytes<0)throw Error('Presupuesto inválido');const plan=new Map([...this.handles].map(h=>[h,h.baseMip]));let total=this.bytes;
        while(total>bytes){let best=null;for(const [h,m] of plan){if(h.pinned)continue;for(let n=m+1;n<h.source.levels.length;n++){if(!this.validBase(h.source.format,h.source.levels[n]))continue;const saving=this.sizeAt(h,m)-this.sizeAt(h,n);if(saving>0&&(!best||saving>best.saving))best={h,n,saving};break;}}if(!best)throw Error('Presupuesto inferior al mínimo residente');plan.set(best.h,best.n);total-=best.saving;}
        for(const [h,m] of plan)if(m!==h.baseMip)this.replace(h,m);this.budgetBytes=bytes;return this.bytes;
    }
    // A GLB asset (not each clone) owns its textures until its last instance dies.
    releaseOwner(owner,isUsed=()=>false){if(!owner)return;for(const h of this.handles)if(h.owners.delete(owner)&&!h.owners.size&&!h.manual&&!h.pinned&&!isUsed(h))this.release(h);}
    release(h){if(!this.handles.has(h)||h.owners.size)return false;this.handles.delete(h);this.backingDemand?.delete(h);if(h.rgbaKey){const aliases=this.rgbaCache.get(h.rgbaKey);aliases.delete(h);if(!aliases.size)this.rgbaCache.delete(h.rgbaKey);h.rgbaKey=null;}const bucket=this.cache.get(h.key).filter(x=>x!==h);if(bucket.length)this.cache.set(h.key,bucket);else this.cache.delete(h.key);this.resources.release(h.texture);h.texture=null;h.bytes=0;h.source={format:h.source.format,levels:[]};return true;}
    dispose(){this.closed=true;this.jobs?.close();for(const h of this.handles){h.owners.clear();this.release(h);}}
}
