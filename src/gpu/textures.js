import {checkedGPU} from './resources.js';
import {CooperativeWork,adaptTransferBand} from '../core/cooperative-work.js';
import {bc7WGSL,compressBC7,writeBC7KTX2,bc7KTX2Header,BC7_BAND_BYTES} from './bc7.js';
import {RGBA_BAND_BYTES,LOW_END_RGBA_BAND_BYTES,rgbaUploadBandBytes} from '../assets/texture-transfer.js';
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
export function parseKTX2(input, fileBytes=null) {
    const data=input instanceof Uint8Array?input:new Uint8Array(input);
    if(data.length<80||!id.every((x,i)=>data[i]===x))throw Error('KTX2 inválido');
    const headerOnly=fileBytes!==null,total=headerOnly?fileBytes:data.length;
    if(!Number.isSafeInteger(total)||total<data.length)throw Error('KTX2 invalid file size');
    const v=new DataView(data.buffer,data.byteOffset,data.byteLength), u=o=>v.getUint32(o,true), big=o=>{
        const n=v.getBigUint64(o,true);
        if(n>BigInt(Number.MAX_SAFE_INTEGER))throw Error('KTX2 offset fuera de rango');
        return Number(n);
    };
    const vk=u(12),width=u(20),height=u(24),count=u(40),supercompression=u(44);
    if(!width||!height||u(28)||u(32)||u(36)!==1||!count||count>1+Math.floor(Math.log2(Math.max(width,height)))||80+count*24>data.length)throw Error('KTX2: solo texturas 2D, sin arrays ni cubemaps, con niveles explícitos');
    const format=formats.get(vk), levels=[];
    if(vk!==0&&!format)throw Error(`KTX2 VkFormat ${vk} no soportado`);
    for(let i=0;i<count;i++){
        const o=80+i*24,start=big(o),len=big(o+8),raw=big(o+16),w=mipSize(width,i),h=mipSize(height,i);
        if(start<80+count*24||!len||start>total||len>total-start)throw Error('KTX2 nivel truncado');
        if(format&&supercompression===0&&(len!==levelBytes(format,w,h)||raw!==len))throw Error('KTX2 tamaño de nivel incorrecto');
        levels.push(headerOnly?{width:w,height:h,offset:start,length:len}:{width:w,height:h,data:data.subarray(start,start+len)});
    }
    const kvStart=u(56),kvBytes=u(60);
    if(headerOnly&&kvBytes)throw Error('Unexpected metadata in BC7 cache');
    if(kvBytes){
        if(kvStart<80+count*24||kvStart>data.length||kvBytes>data.length-kvStart)throw Error('KTX2 metadata truncada');
        let p=kvStart;
        const end=p+kvBytes;
        while(p<end){
            if(p+4>end)throw Error('KTX2 metadata inválida');
            const len=u(p);
            p+=4;
            if(!len||len>end-p)throw Error('KTX2 metadata inválida');
            const entry=data.subarray(p,p+len),zero=entry.indexOf(0);
            if(zero<1)throw Error('KTX2 metadata inválida');
            const key=new TextDecoder().decode(entry.subarray(0,zero));
            if(key==='KTXorientation'&&new TextDecoder().decode(entry.subarray(zero+1)).replace(/\0+$/,'')!=='rd')throw Error('KTX2 orientación no soportada; exportar rd');
            p+=Math.ceil(len/4)*4;
            if(p>end)throw Error('KTX2 metadata inválida');
        }
    }
    return {width,height,vk,format,supercompression,levels,...(headerOnly?{}:{source:data})};
}
// Only the engine's native BC7 derivatives use the bounded range protocol.
// Validate the entire index before admitting any GPU allocation; no payload is retained.
export const textureCacheRangeLimit=1048576;
const BC7_KTX_WRITE_BYTES=128*1024;
const BC7_MIN_KTX_WRITE_BYTES=16*1024;
const DEFER_RGBA_FENCE=Object.freeze({deferFence:true});
function* bc7Ranges(source,m=0){
    for(let i=m;i<source.levels.length;i++){
        const l=source.levels[i],row=Math.ceil(l.width/4)*16,rows=Math.ceil(l.height/4),step=Math.max(1,Math.floor(textureCacheRangeLimit/row));
        for(let y=0;y<rows;y+=step){const n=Math.min(step,rows-y);yield {i,y:y*4,width:Math.ceil(l.width/4)*4,height:n*4,row,offset:l.offset+y*row,length:n*row,localOffset:y*row};}
    }
}
async function readBC7Index(cache,key,work,expected,{verification=false}={}){
    const n=Math.min(80+expected.count*24+44,expected.size);work.reserveDecoded(n);
    try{
        const entry=await work.wait('textureKTXIndexRead',()=>cache.readRange(key,work.signal,{offset:0,length:n,maxBytes:expected.size,verification}));
        work.check();
        if(entry===undefined)return undefined;
        if(!entry?.bytes)return null;
        if(typeof entry.version!=='string'||!entry.version||entry.totalBytes!==expected.size||entry.bytes.byteLength!==n)throw Error('Invalid persistent BC7 header response');
        const source=parseKTX2(entry.bytes,entry.totalBytes);
        if(source.supercompression!==0||source.format?.name!==expected.format.name||source.width!==expected.width||source.height!==expected.height||source.levels.length!==expected.count)throw Error('Invalid cached BC7 recipe');
        // Our writer emits a 44-byte DFD and tightly packed reverse mip order.
        const v=new DataView(entry.bytes.buffer,entry.bytes.byteOffset,entry.bytes.byteLength),indexEnd=80+expected.count*24;
        if(v.getUint32(48,true)!==indexEnd||v.getUint32(52,true)!==44||v.getUint32(56,true)!==0||v.getUint32(60,true)!==0||v.getBigUint64(64,true)!==0n||v.getBigUint64(72,true)!==0n)throw Error('Invalid native BC7 cache layout');
        let offset=Math.ceil((indexEnd+44)/16)*16;
        for(let i=source.levels.length-1;i>=0;i--){const l=source.levels[i];if(l.offset!==offset)throw Error('Invalid BC7 mip offsets');offset+=l.length;}
        if(offset!==entry.totalBytes)throw Error('Invalid BC7 cache size');
        return {...source,disk:{cache,key,version:entry.version,totalBytes:entry.totalBytes}};
    }finally{work.releaseDecoded(n);}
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
export function rgbaMipChain(width,height,rgba,options={}) {
    const it=rgbaMipSteps(width,height,rgba,options);
    let result;
    do{
        result=it.next();
    }while(!result.done);
    return result.value;
}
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
function* hashSteps(source){
    let h=2166136261;
    for(const l of source.levels){
        for(let start=0;start<l.data.length;start+=65536){
            const end=Math.min(start+65536,l.data.length);
            for(let i=start;i<end;i++)h=Math.imul(h^l.data[i],16777619);
            yield;
        }
    }
    return `${source.format.name}:${source.levels.map(l=>`${l.width}x${l.height}`).join(',')}:${h>>>0}`;
}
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
    if(a.width!==b.width||a.height!==b.height||a.archived||b.archived||!a.data||!b.data)return false;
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
// Render-to-mip uses the texture format for sRGB decode/encode. Integer
// footprints match rgbaMipSteps, including odd and one-pixel dimensions.
const nativeMipWGSL=`
@group(0) @binding(0) var source: texture_2d<f32>;
override normalMap: bool = false;
@vertex fn vertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
    let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
    return vec4f(xy * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
    let src = textureDimensions(source, 0);
    let dst = max(vec2u(1u), src / 2u);
    let p = vec2u(position.xy);
    let lo = p * src / dst;
    let hi = (p + 1u) * src / dst;
    var sum = vec4f(0.0);
    for (var y = lo.y; y < hi.y; y++) {
        for (var x = lo.x; x < hi.x; x++) {
            sum += textureLoad(source, vec2i(i32(x), i32(y)), 0);
        }
    }
    var value = sum / f32((hi.x - lo.x) * (hi.y - lo.y));
    if (normalMap) {
        let n = round(sum.xyz * 255.0) * 2.0 - vec3f(255.0 * f32((hi.x - lo.x) * (hi.y - lo.y)));
        var rgb = vec3f(0.5, 0.5, 1.0);
        if (length(n) > 1e-8) { rgb = normalize(n) * 0.5 + 0.5; }
        value = vec4f(rgb, value.a);
    }
    return value;
}`;
function textureHandle(source,{baseMip=0,pinned=false,owner=null}={}){
    return {source,pinned,owners:new Set(owner?[owner]:[]),manual:!owner,requestedMip:baseMip,bytes:0,texture:null,baseMip:0,
        get originalWidth(){return this.source.levels[0]?.width;},get originalHeight(){return this.source.levels[0]?.height;},
        get virtualWidth(){return this.originalWidth;},get virtualHeight(){return this.originalHeight;},
        get width(){
            return this.texture.width;
        },
        get height(){
            return this.texture.height;
        },
        get format(){
            return this.source.format.name;
        },
        get mipLevelCount(){
            return this.source.levels.length-this.baseMip;
        },
        createView(...args){
            return this.texture.createView(...args);
        }
    };
}
// Stable handles permit physical mip replacement without breaking material references.
export class TextureManager {
    constructor(device,resources,onChange=()=>{}){
        this.device=device;
        this.resources=resources;
        this.onChange=onChange;
        this.handles=new Set();
        this.cache=new Map();
        this.rgbaCache=new Map();
        this.budgetBytes=128*1048576;
        this.basis=null;
        this.jobs=null;
        this.closed=false;
        this.streamingChanges=0;
        this.streamingError=null;
        this.compactSources=false;
        this.uploadedBytes=0;
        this.copiedBytes=0;
        this.copySubmissions=0;
        this.backingJob=null;
        this.archivedBytes=0;
        this.restoredBytes=0;
        this.autoBackingEnabled=false;
        this.backingStableSince=null;
        this.backingLastTick=null;
        this.backingDemand=null;
        this.backingRejected=new WeakSet();
        this.autoBackingJobs=0;
        this.backingError=null;
        this.encodedJob=null;
        this.mipPipelines=new Map();
        this.encodedUploads=0;
        this.encodedRestores=0;
        this.encodedPeakStagingBytes=0;
        this.bc7Pipelines=new Map();
        this.diskReadBytes=0;
        this.diskReadCalls=0;
        this.diskPendingBytes=0;
        this.diskPeakPendingBytes=0;
    }
    get encodedPressure(){for(const h of this.handles)if(h.source.encoded&&!h.pinned&&h.baseMip>h.requestedMip)return true;return false;}
    get bytes(){let n=0;for(const h of this.handles)n+=h.bytes;return n;}
    report(detailed=true){
        let residentBytes=0,sourceBytes=0,encodedSourceBytes=0,diskSourceBytes=0,diskSources=0,baseline=0,fullBytes=0,compactLevels=0,archivedLevels=0,archivedSourceBytes=0;
        const residentMips=detailed?{}:null,sources=new Set();
        for(const h of this.handles){
            residentBytes+=h.bytes;
            if(detailed){
                residentMips[h.baseMip]=(residentMips[h.baseMip]??0)+1;
                fullBytes+=this.sizeAt(h,0);
            }
            if(!sources.has(h.source)){
                sources.add(h.source);
                if(h.source.disk){
                    diskSources++;
                    diskSourceBytes+=h.source.disk.totalBytes;
                }
                if(h.source.encoded){
                    encodedSourceBytes+=h.source.encoded.bytes.byteLength;
                    sourceBytes+=h.source.encoded.bytes.byteLength;
                }
                for(const l of h.source.levels){
                    sourceBytes+=(l.data?.byteLength??0)+(l.constants?.byteLength??0);
                    if(l.mask!==undefined)compactLevels++;
                    if(l.archived){
                        archivedLevels++;
                        archivedSourceBytes+=l.data.byteLength;
                    }
                }
            }
            if(detailed)baseline+=h.source.levels.reduce((n,l)=>n+l.width*l.height*4,0);
        }
        // Memory sampling needs the same ledger, not mip histograms, format
        // discovery or preparation-worker diagnostics. No second accounting cache.
        const memory={residentBytes,sourceBytes,encodedSourceBytes,diskSources,diskSourceBytes,
            diskReadBytes:this.diskReadBytes,diskReadCalls:this.diskReadCalls,diskPendingBytes:this.diskPendingBytes,
            diskPeakPendingBytes:this.diskPeakPendingBytes,compactLevels};
        if(!detailed)return memory;
        return {
            textures:this.handles.size,
            uniqueSources:sources.size,
            ...memory,
            encodedUploads:this.encodedUploads,
            encodedRestores:this.encodedRestores,
            encodedPeakStagingBytes:this.encodedPeakStagingBytes,
            encodedPending:!!this.encodedJob,
            maxTextureDimension2D:this.device.limits.maxTextureDimension2D,
            fullBytes,
            archivedLevels,
            archivedSourceBytes,
            backingPending:!!this.backingJob,
            autoBackingEnabled:this.autoBackingEnabled,
            autoBackingJobs:this.autoBackingJobs,
            backingError:this.backingError,
            archivedBytes:this.archivedBytes,
            restoredBytes:this.restoredBytes,
            compactSources:this.compactSources,
            residentMips,
            rgba8BaselineBytes:baseline,
            budgetBytes:this.budgetBytes,
            formats:supportedTextureFormats(this.device.features),
            basisReady:!!this.basis,
            preparationWorker:this.jobs?.report()??null,
            streamingChanges:this.streamingChanges,
            streamingError:this.streamingError,
            uploadedBytes:this.uploadedBytes,
            copiedBytes:this.copiedBytes,
            copySubmissions:this.copySubmissions
        };
    }
    // rgbaMipChain owns its arrays, including a defensive copy of the input.
    rgba(w,h,data,options={}){return this._create(rgbaMipChain(w,h,data,options),options,undefined,true);}
    async rgbaAsync(w,h,data,options={},work){
        work.check();if(this.closed)throw Error('Texture manager disposed');
        const {colorSpace='srgb',normal=false}=options;validateRGBA(w,h,data,colorSpace,normal);
        // Limit synchronous exact base comparison to the usual worker-sized inputs.
        // Packed backing is intentionally not expanded for this fast path.
        const recipe=data.byteLength>=262144&&data.byteLength<=16*1048576?rgbaRecipeKey(w,h,data,options):null;
        if(recipe){
            const cached=work.run('textureBaseLookup',()=>{
                for(const candidate of this.rgbaCache.get(recipe)??[])if(!candidate.source.levels.some(l=>l.archived)&&equalMip(candidate.source.levels[0],{width:w,height:h,data}))return candidate;
            });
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
                        const copy=data.slice();
                        return this.jobs.submit(0,0,{chunkSize:1,maxBytes:limit,input:{width:w,height:h,data:copy,compact,options:{colorSpace:options.colorSpace,mipmaps:options.mipmaps,normal:options.normal}},transfer:[copy.buffer]});
                    });
                    prepared=result.payload;
                    work.texturePreparation.workerJobs++;
                    work.texturePreparation.workerMs+=result.workerMs;
                    work.texturePreparation.transferredBytes+=result.bytes;
                }catch(error){work.check();if(this.closed)throw error;work.texturePreparation.workerFailures++;this.jobs.unavailable=true;this.jobs.close();}
                finally{work.texturePreparation.waitMs+=performance.now()-begin;}
            }
        }
        work.check();if(this.closed)throw Error('Texture manager disposed');
        if(!prepared){
            work.texturePreparation.cooperativeJobs++;
            const source=await work.iterate('textureMipmaps',rgbaMipSteps(w,h,data,options));
            prepared={source,key:await work.iterate('textureHash',hashSteps(source))};
            if(compact)await work.iterate('textureCompact',compactMipSteps(source));
        }
        await work.checkpoint();if(this.closed)throw Error('Texture manager disposed');
        // Both paths own their mip arrays; avoid a redundant copy at commit.
        return this.rememberRGBA(this._create(prepared.source,options,prepared.key,true,work),recipe);
    }
    supportsNativeMips(){
        return typeof this.device.createRenderPipeline==='function'&&typeof this.device.createShaderModule==='function'&&typeof this.device.queue.onSubmittedWorkDone==='function'&&typeof GPUTextureUsage.RENDER_ATTACHMENT==='number'&&typeof GPUTextureUsage.COPY_SRC==='number';
    }
    // One decode/upload at a time per device; the import caller retains its input reservation.
    async encodedWork(work,fn){
        // The previous import receives its own rejection; only wait for its slot.
        while (this.encodedJob) {
            try { await this.encodedJob; } catch { /* Previous caller handles the error. */ }
            work.check();
        }
        work.check();
        if (this.closed) throw Error('Texture manager disposed');
        const job = fn();
        this.encodedJob = job;
        try {
            return await job;
        } finally {
            if (this.encodedJob === job) this.encodedJob = null;
        }
    }
    async encodedAsync(width,height,bytes,mime,decode,options,work){
        const {colorSpace='srgb',normal=false,mipmaps=true,baseMip=0,pinned=false,owner=null}=options;
        if(!['linear','srgb'].includes(colorSpace)||normal&&colorSpace!=='linear'||!Number.isSafeInteger(width*height*4)||width<1||height<1)throw Error('Invalid encoded texture');
        const f=formats.get(colorSpace==='srgb'?43:37),count=mipmaps?1+Math.floor(Math.log2(Math.max(width,height))):1;
        if(!Number.isInteger(baseMip)||baseMip<0||baseMip>=count)throw Error('Mip inválido');
        const key=`encoded:${mime}:${normal}:${count}:`+await work.iterate('textureEncodedHash',hashSteps({format:f,levels:[{width,height,data:bytes}]}));
        return this.encodedWork(work,async()=>{
            const bucket=this.cache.get(key)??[];
            const existing=bucket.find(h=>h.pinned===pinned&&h.requestedMip===baseMip&&bytesEqual(h.source.encoded.bytes,bytes));
            if(existing){if(owner)existing.owners.add(owner);else existing.manual=true;work.texturePreparation.reusedSources++;return existing;}
            const shared=bucket.find(h=>bytesEqual(h.source.encoded.bytes,bytes))?.source;
            const source=shared??{format:f,levels:Array.from({length:count},(_,i)=>({width:mipSize(width,i),height:mipSize(height,i)})),encoded:{bytes:new Uint8Array(bytes),mime,decode,normal}};
            const h=textureHandle(source,options);h.key=key;
            await this.prepareEncoded(h,baseMip,work,false);
            try{work.check();if(this.closed)throw Error('Texture manager disposed');}catch(error){this.resources.release(h.texture);throw error;}
            const current=this.cache.get(key)??[];this.handles.add(h);current.push(h);this.cache.set(key,current);this.encodedEngine=work.engine;this.encodedUploads++;return h;
        });
    }
    async bc7Pipeline(colorSpace){
        let pipeline=this.bc7Pipelines.get(colorSpace);
        if(!pipeline){
            pipeline=(async()=>{
                if(!this.bc7Module){
                    let module;
                    await checkedGPU(this.device,'BC7 shader module',()=>{module=this.device.createShaderModule({label:'BC7 mode 6',code:bc7WGSL});});
                    if(this.closed)throw Error('Texture manager disposed');
                    this.bc7Module??=module;
                }
                return this.device.createComputePipelineAsync({label:'BC7 '+colorSpace,layout:'auto',compute:{module:this.bc7Module,entryPoint:'compress',constants:{srgb:colorSpace==='srgb'?1:0}}});
            })();
            this.bc7Pipelines.set(colorSpace,pipeline);
        }
        try{return await pipeline;}catch(error){this.bc7Pipelines.delete(colorSpace);throw error;}
    }
    // Only block-aligned textures on BC-capable devices. Unsupported formats
    // retain native RGBA dimensions, or explicitly fail admission.
    supportsBC7(width,height){return this.device.features.has('texture-compression-bc')&&width%4===0&&height%4===0&&typeof this.device.createComputePipelineAsync==='function';}
    async readDiskRange(source,range,work,consume,scratch=null){
        const {disk}=source,n=range.length;
        work.reserveDecoded(n);this.diskPendingBytes+=n;this.diskPeakPendingBytes=Math.max(this.diskPeakPendingBytes,this.diskPendingBytes);
        try{
            const result=await work.wait('textureDiskRead',()=>disk.cache.readRange(disk.key,work.signal,{offset:range.offset,length:n,maxBytes:disk.totalBytes,version:disk.version,...(scratch?{scratch:scratch.data}: {})}));
            work.check();
            if(result?.version!==disk.version||result.totalBytes!==disk.totalBytes||!(result.bytes instanceof Uint8Array)||result.bytes.byteLength!==n)throw Error('Persistent BC7 source changed or truncated');
            if(scratch&&result.scratchReused){
                if(result.bytes.byteOffset!==0||result.bytes.buffer.byteLength!==scratch.capacity)throw Error('Invalid persistent range scratch');
                scratch.data=result.bytes.byteLength===scratch.capacity?result.bytes:new Uint8Array(result.bytes.buffer);work.textureTransfers.diskScratchReads++;
            }
            this.diskReadCalls++;this.diskReadBytes+=n;return await consume(result.bytes);
        }finally{this.diskPendingBytes-=n;work.releaseDecoded(n);}
    }
    async equalDisk(source,prepared,work){
        if(source.format.name!==prepared.format.name||source.levels.length!==prepared.levels.length)return false;
        for(const range of bc7Ranges(source))if(!await this.readDiskRange(source,range,work,data=>bytesEqual(data,prepared.levels[range.i].data.subarray(range.localOffset,range.localOffset+range.length))))return false;
        return true;
    }
    async uploadDisk(h,m,work){
        const source=h.source,old=h.texture,oldMip=h.baseMip,oldBytes=h.bytes,f=source.format,base=source.levels[m],bytes=this.sizeAt(h,m),policy=work.engine.renderer?.resourcePolicy;
        const check=()=>{
            work.check();
            if(this.closed||h.source!==source||h.texture!==old||old&&!this.handles.has(h))throw Error('Persistent texture upload cancelled');
            if(bytes>this.budgetBytes-this.bytes+oldBytes||policy&&this.resources.bytes+policy.pendingLODBytes>policy.plan.trackedTarget)throw Error('Persistent texture exceeds budget');
        };
        check();if(policy&&this.resources.bytes+policy.pendingLODBytes+bytes>policy.plan.trackedTarget)throw Error('Persistent texture exceeds tracked GPU budget');
        let t=null,scratch=null;
        const capacity=Math.min(textureCacheRangeLimit,base.length),band={bytes:textureCacheRangeLimit/2,fast:0},stats=work.textureTransfers;
        try{
            // One reusable range buffer per serialized upload. The read reservation
            // additionally covers an adapter's temporary stream chunks.
            work.reserveDecoded(capacity);
            try{scratch={data:new Uint8Array(capacity),capacity};}catch(error){work.releaseDecoded(capacity);throw error;}
            work.textureTransfers.diskScratchBytes=Math.max(work.textureTransfers.diskScratchBytes,capacity);
            await checkedGPU(this.device,'Persistent BC7 allocation',()=>{
                t=this.resources.texture('material texture '+f.name,{size:[base.width,base.height],format:f.name,mipLevelCount:source.levels.length-m,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.COPY_SRC},bytes);
            });
            for(const range of bc7Ranges(source,m)){
                check();await this.readDiskRange(source,range,work,async data=>{
                    // Preserve disk-range ownership and the single range fence;
                    // adapt native writes independently, aligned to BC7 block rows.
                    for(let offset=0;offset<data.byteLength;){
                        check();
                        if(work.sliceMs>=work.budgetMs)await work.checkpoint(true);
                        check();
                        const size=Math.min(data.byteLength-offset,Math.max(1,Math.floor(band.bytes/range.row))*range.row);
                        const chunk=size===data.byteLength?data:data.subarray(offset,offset+size);
                        await checkedGPU(this.device,'Persistent BC7 upload',()=>{
                            work.run('textureDiskUpload',()=>this.device.queue.writeTexture({texture:t,mipLevel:range.i-m,origin:[0,range.y+offset/range.row*4,0]},chunk,{bytesPerRow:range.row},[range.width,size/range.row*4,1]));
                        });
                        const ms=work.lastOperation.ms;
                        stats.diskWrites++;stats.diskMaxWriteBytes=Math.max(stats.diskMaxWriteBytes,size);
                        stats.diskMinWriteBytes=stats.diskMinWriteBytes?Math.min(stats.diskMinWriteBytes,size):size;
                        const change=adaptTransferBand(band,ms,work.budgetMs,range.row,textureCacheRangeLimit);
                        if(change<0)stats.diskReductions++;else if(change>0)stats.diskGrowths++;
                        offset+=size;
                    }
                    // Bound outstanding writes as well as explicit CPU payloads. Never wait in render().
                    await work.wait('textureDiskFence',()=>this.device.queue.onSubmittedWorkDone());check();this.uploadedBytes+=range.length;
                },scratch);
                const pending=work.checkpoint(work.sliceMs>=work.budgetMs);if(pending)await pending;
            }
            check();h.texture=t;h.baseMip=m;h.bytes=bytes;
            try{if(old)this.onChange(h);}catch(error){h.texture=old;h.baseMip=oldMip;h.bytes=oldBytes;throw error;}
            t=null;if(old)this.resources.releaseAfterQueue(old,error=>work.engine.onError?.(error));return m;
        }finally{if(scratch)work.releaseDecoded(capacity);if(t){try{await this.device.queue.onSubmittedWorkDone();}finally{this.resources.release(t);}}}
    }
    async createDisk(source,options,key,work,prepared=null){
        source=this.cache.get(key)?.find(h=>h.source.disk?.version===source.disk.version)?.source??source;
        const h=textureHandle(source,options),m=this.choose(h,options.baseMip??0,this.budgetBytes-this.bytes);
        if(prepared){
            work.check();if(this.closed)throw Error('Texture manager disposed');
            const policy=work.engine.renderer?.resourcePolicy;
            if(policy&&this.resources.bytes+policy.pendingLODBytes>policy.plan.trackedTarget)throw Error('Persistent texture exceeds tracked GPU budget');
            h.texture=prepared;h.baseMip=m;h.bytes=this.sizeAt(h,m);
            this.uploadedBytes+=h.bytes;
        }else{
            try{
                await this.uploadDisk(h,m,work);work.check();if(this.closed)throw Error('Texture manager disposed');
                const policy=work.engine.renderer?.resourcePolicy;
                if(h.bytes>this.budgetBytes-this.bytes||policy&&this.resources.bytes+policy.pendingLODBytes>policy.plan.trackedTarget)throw Error('Persistent texture budget changed during upload');
            }catch(error){if(h.texture){try{await this.device.queue.onSubmittedWorkDone();}finally{this.resources.release(h.texture);}}throw error;}
        }
        this.publishCreated(h,key);this.diskEngine=work.engine;return h;
    }
    async flushBC7Raster(work,band){
        if(!band.pendingBytes)return;
        await work.wait('textureRGBAFence',()=>this.device.queue.onSubmittedWorkDone());
        work.check();band.pendingBytes=0;
    }
    async uploadBC7Raster(staging,data,width,height,work,yOffset=0,band={bytes:LOW_END_RGBA_BAND_BYTES,fast:0},{deferFence=false}={}){
        const row=width*4,stats=work.textureTransfers,cap=rgbaUploadBandBytes(work.engine.renderer?.resourcePolicy?.plan?.memoryHint??undefined);
        band.bytes=Math.min(band.bytes,cap);
        band.pendingBytes??=0;
        for(let y=0;y<height;){
            const h=Math.min(height-y,Math.max(1,Math.floor(band.bytes/row))),n=h*row;
            if(band.pendingBytes&&band.pendingBytes+n>RGBA_BAND_BYTES)await this.flushBC7Raster(work,band);
            if(work.sliceMs>=work.budgetMs)await work.checkpoint(true);
            await checkedGPU(this.device,'BC7 raster upload',()=>work.run('textureRGBAUpload',()=>this.device.queue.writeTexture({texture:staging,origin:[0,yOffset+y,0]},data.subarray(y*row,y*row+n),{bytesPerRow:row},[width,h])));
            const ms=work.lastOperation.ms;
            if(!stats.slowestRGBAWrite||ms>stats.slowestRGBAWrite.ms)stats.slowestRGBAWrite={ms,bytes:n,rows:h,width,y:yOffset+y};
            stats.rgbaWrites++;
            stats.rgbaMaxWriteBytes=Math.max(stats.rgbaMaxWriteBytes,n);
            stats.rgbaMinWriteBytes=stats.rgbaMinWriteBytes?Math.min(stats.rgbaMinWriteBytes,n):n;
            // Feedback controls future calls, never hides an individual driver stall.
            const change=adaptTransferBand(band,ms,work.budgetMs,row,cap);
            if(change<0)stats.rgbaReductions++;else if(change>0)stats.rgbaGrowths++;
            y+=h;band.pendingBytes+=n;
            if(work.sliceMs>=work.budgetMs)await work.checkpoint(true);
            if(y<height?band.pendingBytes>=RGBA_BAND_BYTES:!deferFence)await this.flushBC7Raster(work,band);
        }
    }
    // Zero-copy views over the mapped BC7 band. A slow native
    // write start backs off future calls, without changing encoder bands or KTX offsets.
    async writeBC7Band(writer,data,work,band,position=null){
        const stats=work.textureTransfers;
        band.bytes=Math.min(band.bytes,BC7_KTX_WRITE_BYTES);
        for(let offset=0;offset<data.byteLength;){
            const size=Math.min(band.bytes,data.byteLength-offset);
            const chunk=offset===0&&size===data.byteLength?data:data.subarray(offset,offset+size);
            await work.wait('textureKTXWrite',()=>position===null?writer.write(chunk):writer.writeAt(position+offset,chunk));
            stats.ktxWrites++;stats.ktxMaxWriteBytes=Math.max(stats.ktxMaxWriteBytes,size);stats.ktxMinWriteBytes=stats.ktxMinWriteBytes?Math.min(stats.ktxMinWriteBytes,size):size;
            const ms=work.lastOperation.ms;
            const change=adaptTransferBand(band,ms,work.budgetMs,BC7_MIN_KTX_WRITE_BYTES,BC7_KTX_WRITE_BYTES);
            if(change<0)stats.ktxReductions++;else if(change>0)stats.ktxGrowths++;
            offset+=size;
            if(offset<data.byteLength)await work.checkpoint(true,true);
        }
    }
    async uploadBC7ResidentBand(prepared,level,mip,offset,data,work,policy){
        if(this.closed||policy&&this.resources.bytes+policy.pendingLODBytes>policy.plan.trackedTarget)throw Error('BC7 resident upload cancelled or over budget');
        const row=Math.ceil(level.width/4)*16,step=Math.max(1,Math.floor(BC7_KTX_WRITE_BYTES/row))*row;
        for(let start=0;start<data.byteLength;start+=step){
            const chunk=data.subarray(start,Math.min(start+step,data.byteLength));
            await checkedGPU(this.device,'BC7 resident upload',()=>work.run('textureBC7ResidentUpload',()=>this.device.queue.writeTexture({texture:prepared,mipLevel:mip,origin:[0,(offset+start)/row*4,0]},chunk,{bytesPerRow:row},[row/16*4,chunk.byteLength/row*4,1])));
            work.textureTransfers.bc7ResidentWrites=(work.textureTransfers.bc7ResidentWrites??0)+1;
            work.textureTransfers.bc7ResidentBytes=(work.textureTransfers.bc7ResidentBytes??0)+chunk.byteLength;
            work.textureTransfers.bc7CPUUploadBytes=(work.textureTransfers.bc7CPUUploadBytes??0)+chunk.byteLength;
            if(work.sliceMs>=work.budgetMs)await work.checkpoint(true);
        }
    }
    async prepareBC7Raster(staging,width,height,bytes,mime,decode,decodedBytes,reserved,work){
        if(decode.regions){
            const band={bytes:LOW_END_RGBA_BAND_BYTES,fast:0};
            // writeTexture snapshots its input before returning. Let the decoder
            // reuse its one transferable scratch while the prior GPU band drains.
            // The next upload still fences before exceeding the existing byte cap.
            await decode.regions(bytes,mime,{work,maxBytes:decodedBytes},(data,y,h)=>this.uploadBC7Raster(staging,data,width,h,work,y,band,DEFER_RGBA_FENCE));
            await this.flushBC7Raster(work,band);
        }else{
            let decoded=await work.wait('textureRasterDecode',()=>decode(bytes,mime,{work,direct:true,maxBytes:decodedBytes}));work.check();
            if(decoded.width!==width||decoded.height!==height)throw Error('Decoded texture dimensions differ from source');
            await this.uploadBC7Raster(staging,decoded.data,width,height,work);decoded=null;work.releaseDecoded(work.decodedReserved-reserved);
        }
    }
    async compressedRasterAsync(width,height,bytes,mime,decode,options,work){
        const {colorSpace='srgb',normal=false,mipmaps=true,cache=null}=options;
        const f=formats.get(colorSpace==='srgb'?146:145),rgba=formats.get(colorSpace==='srgb'?43:37),count=mipmaps?1+Math.floor(Math.log2(Math.max(width,height))):1;
        const levels=Array.from({length:count},(_,i)=>({width:mipSize(width,i),height:mipSize(height,i)})),resident=levels.reduce((n,l)=>n+levelBytes(f,l.width,l.height),0),raw=levels.reduce((n,l)=>n+levelBytes(rgba,l.width,l.height),0);
        if(!Number.isInteger(options.baseMip??0)||(options.baseMip??0)<0||(options.baseMip??0)>=count)throw Error('Mip inválido');
        if(!this.validBase(f,levels[0]))throw Object.assign(Error('Texture exceeds effective device dimension; paged source required'),{code:'TEXTURE_PAGED_SOURCE_REQUIRED'});
        return this.encodedWork(work,async()=>{
            // Keep hashing inside the same device admission as decode/upload.
            // Digest includes bytes + fixed encoder recipe. No live encoding on a cache hit.
            if(!decode.digest)work.texturePreparation.hashDirectJobs++;
            const digest=await (decode.digest?decode.digest(bytes,work):work.wait('textureHash',()=>crypto.subtle.digest('SHA-256',bytes)));work.check();
            const key='bc7m6-v1-'+colorSpace+'-'+Number(normal)+'-'+Number(mipmaps)+'-'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
            const existing=this.cache.get(key)?.find(h=>h.requestedMip===(options.baseMip??0)&&h.pinned===!!options.pinned);
            const policy=work.engine.renderer?.resourcePolicy;
            const checkBudget=()=>{
                if(!existing&&resident>this.budgetBytes-this.bytes)throw Object.assign(Error('Full-resolution BC7 exceeds texture budget; paged source required'),{code:'TEXTURE_PAGED_SOURCE_REQUIRED'});
                if(!existing&&policy&&this.resources.bytes+policy.pendingLODBytes+resident>policy.plan.trackedTarget)throw Error('BC7 resident exceeds tracked GPU budget');
            };
            checkBudget();
            const expectedSize=resident+Math.ceil((80+count*24+44)/16)*16,expected={size:expectedSize,format:f,width,height,count};
            let diskSource=null;
            if(!options.forceCompression&&cache?.readRange)diskSource=await readBC7Index(cache,key,work,expected);
            const retainExisting=()=>{
                work.check();
                if(this.closed||!this.handles.has(existing))throw Error('BC7 shared texture released during compression');
                if(options.owner)existing.owners.add(options.owner);
                else existing.manual=true;
            };
            if(existing&&this.handles.has(existing)&&!options.forceCompression&&(!cache?.write&&!cache?.openWriter||diskSource||!cache.readRange&&!existing.source.disk)){
                // A shared handle need not imply a derivative for the new asset.
                if(cache?.write&&!cache.readRange){
                    const stored=await cache.read?.(key,work.signal,expectedSize);
                    work.check();
                    if(!stored){
                        work.reserveDecoded(expectedSize);
                        try{
                            await cache.write(key,writeBC7KTX2(existing.source),work.signal);
                            work.check();
                        }finally{
                            work.releaseDecoded(expectedSize);
                        }
                    }
                }
                retainExisting();
                work.texturePreparation.reusedSources++;
                return existing;
            }
            const reuseDiskSource=()=>{
                retainExisting();
                const previous=existing.source;
                for(const h of this.handles)if(h.source===previous)h.source=diskSource;
                existing.compressionCacheHit=false;this.diskEngine=work.engine;return existing;
            };
            const reserved=work.decodedReserved;let staging=null,handle=null,writer=null,prepared=null;const staged={handle:null,newHandle:false};
            try{
                let source;
                if(diskSource){handle=await this.createDisk(diskSource,options,key,work);handle.compressionRecipe=key;handle.compressionCacheHit=true;return handle;}
                const cached=options.forceCompression||cache?.readRange&&diskSource!==undefined?null:await cache?.read?.(key,work.signal,expectedSize);work.check();
                let same=false,streamSame=!!existing;
                if(cached){
                    source=parseKTX2(cached);
                    if(source.supercompression!==0||source.format.name!==f.name||source.width!==width||source.height!==height||source.levels.length!==count)throw Error('Invalid cached BC7 recipe');
                    work.reserveDecoded(cached.byteLength);
                }else{
                    const decodedBytes=width*height*4,stream=!!(cache?.openWriter&&cache.readRange),band=Math.min(BC7_BAND_BYTES,levelBytes(f,width,height));
                    const rolling=stream?cache.positionalWrites===true:!cache?.write;
                    // The base is block-aligned. A full-width stripe and its half-size
                    // mip use the original filter without changing global texels.
                    // Odd dimensions in subsequent mips use ordinary rolling views.
                    const stripeRows=Math.min(height,Math.max(4,Math.floor(BC7_BAND_BYTES/(width*4))*4),Math.max(4,Math.floor(height/2/4)*4));
                    const regional=stream&&rolling&&!!decode.regions&&height>stripeRows&&decodedBytes>=RGBA_BAND_BYTES;
                    const firstRaw=regional?width*stripeRows*4:rolling?decodedBytes:raw;
                    const mip1=levels[1]?levelBytes(rgba,levels[1].width,levels[1].height):0,mip2=levels[2]?levelBytes(rgba,levels[2].width,levels[2].height):0;
                    const rawPeak=regional?Math.max(firstRaw+(mip1?firstRaw/4+mip1:0),mip1+mip2):rolling?decodedBytes+mip1:raw;
                    // Without a writable derivative, the compressed chain is the
                    // recoverable source; no serialization allocation is needed.
                    const cpuNeed=Math.max(decodedBytes+(decode.regions?2*Math.min(decodedBytes,RGBA_BAND_BYTES):0)+(regional?band*(existing?.source.disk?2:1):0),stream?band*2:Math.max(resident+band,cache?.write?resident+expectedSize:0));
                    if(policy&&policy.pendingDecodedBytes+cpuNeed>policy.decodedImportBudget())throw Object.assign(Error('BC7 native decode/cache exceeds CPU budget; paged source required'),{code:'TEXTURE_PAGED_SOURCE_REQUIRED'});
                    if(policy&&this.resources.bytes+policy.pendingLODBytes+rawPeak+2*band+16>policy.plan.trackedTarget)throw Object.assign(Error('BC7 staging exceeds GPU budget; paged source required'),{code:'TEXTURE_PAGED_SOURCE_REQUIRED'});
                    await checkedGPU(this.device,'BC7 staging allocation',()=>{
                        staging=work.run('textureBC7Allocate',()=>this.resources.texture('BC7 native mip staging',{size:[width,regional?stripeRows:height],format:rgba.name,mipLevelCount:rolling?1:count,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT},firstRaw));
                    });
                    if(!regional)await this.prepareBC7Raster(staging,width,height,bytes,mime,decode,decodedBytes,reserved,work);
                    // Preserve the original whole-image mip filter and global BC7 block coordinates.
                    if(!rolling)await this.generateBC7Mips(staging,levels,rgba,normal,work);
                    const transfers=work.textureTransfers;
                    transfers.bc7RawStagingPeakBytes=Math.max(transfers.bc7RawStagingPeakBytes??0,firstRaw);
                    if(regional)transfers.bc7RegionalJobs=(transfers.bc7RegionalJobs??0)+1;
                    if(rolling)transfers.bc7RollingJobs=(transfers.bc7RollingJobs??0)+1;
                    const provideMip=rolling?async(i,consume)=>{
                        if(regional&&i===0){
                            // The regional helper owns its output until successful
                            // completion; the caller retains the base stripe on failure.
                            const next=await this.compressBC7BaseRegions(staging,width,height,stripeRows,bytes,mime,decode,rgba,normal,levels[1],work,consume,policy);
                            this.resources.release(staging);staging=next;
                            return;
                        }
                        if(i&&!(regional&&i===1)){
                            const l=levels[i],n=levelBytes(rgba,l.width,l.height),previous=staging;let next=null;
                            if(policy&&this.resources.bytes+policy.pendingLODBytes+n>policy.plan.trackedTarget)throw Error('BC7 rolling mip exceeds tracked GPU budget');
                            try{
                                await this.submitBC7Mip(work,rgba.name,normal,()=>{
                                    next=this.resources.texture('BC7 native mip staging',{size:[l.width,l.height],format:rgba.name,mipLevelCount:1,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT},n);
                                    const encoder=this.device.createCommandEncoder({label:'BC7 native mip '+i});
                                    this.generateMip(encoder,previous.createView(),next.createView(),rgba.name,normal,i);
                                    this.device.queue.submit([encoder.finish()]);
                                });
                                transfers.bc7RawStagingPeakBytes=Math.max(transfers.bc7RawStagingPeakBytes,levelBytes(rgba,levels[i-1].width,levels[i-1].height)+n);
                                await work.wait('textureBC7MipFence',()=>this.device.queue.onSubmittedWorkDone());work.check();
                                this.resources.release(previous);staging=next;next=null;
                            }finally{if(next){try{await this.device.queue.onSubmittedWorkDone();}finally{this.resources.release(next);}}}
                        }
                        await consume(staging,0);
                    }:null;
                    if(stream){
                        const {header,size,offsets}=bc7KTX2Header({format:f,levels});
                        writer=await work.wait('textureKTXOpen',()=>cache.openWriter(key,work.signal,size));
                        if(rolling&&typeof writer.writeAt!=='function')throw Error('Positional BC7 writer unavailable');
                        await work.wait('textureKTXWrite',()=>writer.write(header));
                        const writeBand={bytes:BC7_KTX_WRITE_BYTES,fast:0};
                        const m=options.baseMip??0,base=levels[m],sizeAtMip=this.sizeAt({source:{format:f,levels}},m);
                        // Use the mapped encoder band for both destinations, not an OPFS reread.
                        // Under pressure retain the original serialized path instead of increasing the GPU cap.
                        if(!existing&&this.validBase(f,base)&&sizeAtMip<=this.budgetBytes-this.bytes&&(!policy||this.resources.bytes+policy.pendingLODBytes+sizeAtMip+2*band+16+(rawPeak-firstRaw)<=policy.plan.trackedTarget)){
                            await checkedGPU(this.device,'BC7 resident allocation',()=>{
                                prepared=work.run('textureBC7ResidentAllocate',()=>this.resources.texture('material texture '+f.name,{size:[base.width,base.height],format:f.name,mipLevelCount:levels.length-m,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.COPY_SRC},sizeAtMip));
                            });
                        }
                        await compressBC7(this,staging,levels,work,async(i,offset,data,direct)=>{
                            if(streamSame){if(this.closed||!this.handles.has(existing))throw Error('BC7 shared texture released during compression');const previous=existing.source,l=previous.levels[i];
                                const equal=previous.disk?await this.readDiskRange(previous,{offset:l.offset+offset,length:data.byteLength},work,b=>bytesEqual(b,data)):bytesEqual(l.data.subarray(offset,offset+data.byteLength),data);
                                if(!equal){
                                    if(previous.disk||resident>this.budgetBytes-this.bytes||policy&&this.resources.bytes+policy.pendingLODBytes+resident>policy.plan.trackedTarget)throw Error('Recompressed texture differs from live source; release existing asset before replacement');
                                    streamSame=false;
                                }
                            }
                            if(prepared&&i>=m&&!direct){
                                await this.uploadBC7ResidentBand(prepared,levels[i],i-m,offset,data,work,policy);
                            }
                            await this.writeBC7Band(writer,data,work,writeBand,rolling?offsets[i]+offset:null);
                        },prepared?{texture:prepared,baseMip:m}:null,provideMip);
                    }else source={format:f,levels:await compressBC7(this,staging,levels,work,null,null,provideMip)};
                    await work.wait('textureBC7FinalFence',()=>this.device.queue.onSubmittedWorkDone());
                    work.check();
                    this.resources.release(staging);staging=null;
                    if(stream){
                        const stored=await work.wait('textureKTXCommit',()=>writer.commit());writer=null;work.check();
                        if(stored?.stored!==true||stored.bytes!==expectedSize)throw Error('BC7 incremental write not confirmed');
                        diskSource=await readBC7Index(cache,key,work,expected,{verification:true});if(!diskSource)throw Error('Persistent BC7 write not readable');
                        if(streamSame)return reuseDiskSource();
                        handle=await this.createDisk(diskSource,options,key,work,prepared);prepared=null;handle.compressionRecipe=key;handle.compressionCacheHit=false;return handle;
                    }
                    same=!!existing&&(existing.source.disk?await this.equalDisk(existing.source,source,work):equal(existing.source,source));
                    if(existing&&!same&&(existing.source.disk||resident>this.budgetBytes-this.bytes||policy&&this.resources.bytes+policy.pendingLODBytes+resident>policy.plan.trackedTarget))throw Error('Recompressed texture differs from live source; release existing asset before replacement');
                    if(cache?.write){
                        work.reserveDecoded(expectedSize);
                        {
                            const stored=await cache.write(key,work.run('textureKTXSerialize',()=>writeBC7KTX2(source)),work.signal);
                            if(cache.readRange&&stored?.stored!==true)throw Error('BC7 persistent write not confirmed');
                        }
                        work.check();
                        work.releaseDecoded(expectedSize);
                        if(cache.readRange){
                            diskSource=await readBC7Index(cache,key,work,expected,{verification:true});if(!diskSource)throw Error('Persistent BC7 write not readable');
                            // All compressed arrays are now recoverable; release the references before range upload.
                            source=null;work.releaseDecoded(work.decodedReserved-reserved);
                            if(same)return reuseDiskSource();
                            handle=await this.createDisk(diskSource,options,key,work);handle.compressionRecipe=key;handle.compressionCacheHit=false;return handle;
                        }
                    }
                }
                // Explicit reimport of identical content regenerates the disk derivative without
                // allocating a second full texture. Preserve the live handle until scene commit.
                if(existing&&(same||equal(existing.source,source))){
                    retainExisting();
                    existing.compressionCacheHit=false;
                    return existing;
                }
                if(existing&&(resident>this.budgetBytes-this.bytes||policy&&this.resources.bytes+policy.pendingLODBytes+resident>policy.plan.trackedTarget))throw Error('Recompressed texture differs and replacement exceeds budget');
                checkBudget();
                await checkedGPU(this.device,'BC7 upload validation',()=>{
                    this._create(source,options,key,true,work,staged);
                });
                await this.device.queue.onSubmittedWorkDone();
                work.check();if(this.closed)throw Error('Texture manager disposed');
                const candidate=staged.handle;
                if(staged.newHandle){
                    if(candidate.bytes>this.budgetBytes-this.bytes||policy&&this.resources.bytes+policy.pendingLODBytes>policy.plan.trackedTarget)throw Error('BC7 budget changed during upload');
                    this.publishCreated(candidate,key);
                }else{
                    if(!this.handles.has(candidate))throw Error('BC7 shared texture released during upload');
                    if(options.owner)candidate.owners.add(options.owner);else candidate.manual=true;
                }
                handle=candidate;staged.handle=null;
                handle.compressionRecipe=key;handle.compressionCacheHit=!!cached;return handle;
            }catch(error){if(handle){if(options.owner)handle.owners.delete(options.owner);if(handle!==existing)this.release(handle);}throw error;}
            finally{
                try{
                    if(writer)await writer.abort();
                }finally{
                    work.releaseDecoded(work.decodedReserved-reserved);
                    if(staging||prepared||staged.newHandle&&staged.handle?.texture){
                        try{
                            await work.wait('textureBC7CleanupFence',()=>this.device.queue.onSubmittedWorkDone(),false);
                        }finally{
                            if(staging)this.resources.release(staging);
                            if(prepared)this.resources.release(prepared);
                            if(staged.newHandle&&staged.handle?.texture)this.resources.release(staged.handle.texture);
                        }
                    }
                }
            }
        });
    }
    async compressBC7BaseRegions(staging,width,height,stripeRows,bytes,mime,decode,format,normal,mip1,work,consume,policy){
        const row=width*4,raw=width*stripeRows*4,transfers=work.textureTransfers;
        let next=null,half=null,readRows=0,first=0,filled=0,completed=false;
        const band={bytes:LOW_END_RGBA_BAND_BYTES,fast:0};
        try{
            if(mip1){
                const n=levelBytes(format,mip1.width,mip1.height),scratchBytes=raw/4;
                if(policy&&this.resources.bytes+policy.pendingLODBytes+n+scratchBytes>policy.plan.trackedTarget)throw Error('BC7 regional mip exceeds tracked GPU budget');
                await checkedGPU(this.device,'BC7 regional mip allocation',()=>work.run('textureBC7Allocate',()=>{
                    next=this.resources.texture('BC7 native mip staging',{size:[mip1.width,mip1.height],format:format.name,mipLevelCount:1,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT},n);
                    half=this.resources.texture('BC7 native mip staging',{size:[mip1.width,stripeRows/2],format:format.name,mipLevelCount:1,usage:GPUTextureUsage.COPY_SRC|GPUTextureUsage.RENDER_ATTACHMENT},scratchBytes);
                }));
                transfers.bc7RawStagingPeakBytes=Math.max(transfers.bc7RawStagingPeakBytes,raw+n+scratchBytes);
            }
            await decode.regions(bytes,mime,{work,maxBytes:width*height*4},async(data,y,rows)=>{
                if(y!==readRows||!Number.isInteger(rows)||rows<1||rows>height-y||data.byteLength!==rows*row)throw Error('Invalid BC7 raster stripe');
                for(let offset=0;offset<rows;){
                    const n=Math.min(rows-offset,stripeRows-filled);
                    await this.uploadBC7Raster(staging,data.subarray(offset*row,(offset+n)*row),width,n,work,filled,band,DEFER_RGBA_FENCE);
                    filled+=n;offset+=n;readRows+=n;
                    if(filled!==stripeRows&&readRows!==height)continue;
                    if(filled%4)throw Error('Unaligned BC7 raster stripe');
                    if(next)await this.submitBC7Mip(work,format.name,normal,()=>{
                        const encoder=this.device.createCommandEncoder({label:'BC7 regional mip 1'});
                        this.generateMip(encoder,staging.createView(),half.createView(),format.name,normal,1);
                        encoder.copyTextureToTexture({texture:half},{texture:next,origin:[0,first/2,0]},[mip1.width,filled/2,1]);
                        this.device.queue.submit([encoder.finish()]);
                    });
                    await consume(staging,0,first/4,filled/4);
                    // Mapping the compressed band drained the preceding uploads
                    // and downsample. Reuse the same stripe without another fence.
                    band.pendingBytes=0;transfers.bc7RasterStripes=(transfers.bc7RasterStripes??0)+1;
                    first+=filled;filled=0;
                }
            });
            if(readRows!==height||first!==height||filled)throw Error('Incomplete BC7 regional raster');
            await work.wait('textureBC7RegionalFence',()=>this.device.queue.onSubmittedWorkDone());work.check();
            completed=true;return next;
        }finally{
            if(half||next&&!completed){
                try{if(!completed)await this.device.queue.onSubmittedWorkDone();}
                finally{if(half)this.resources.release(half);if(next&&!completed)this.resources.release(next);}
            }
        }
    }
    async generateBC7Mips(staging,levels,format,normal,work){
        await work.checkpoint(true);
        let previousFence=Infinity;
        for(let first=1;first<levels.length;){
            // Only group small levels after a fast fence and no observed long
            // presentation gap. Slow shared-memory GPUs retain one level per turn.
            let end=first+1,bytes=levelBytes(format,levels[first].width,levels[first].height);
            while(previousFence<=work.budgetMs&&work.maxFrameIntervalMs<=1000/(work.engine.presentationFPS||60)*1.5&&end<levels.length){
                const next=levelBytes(format,levels[end].width,levels[end].height);
                if(bytes+next>RGBA_BAND_BYTES)break;
                bytes+=next;
                end++;
            }
            await this.submitBC7Mip(work,format.name,normal,()=>{
                const encoder=this.device.createCommandEncoder({label:'BC7 native mip '+first});
                this.generateMips(encoder,staging,end,format.name,normal,first);
                this.device.queue.submit([encoder.finish()]);
            });
            await work.wait('textureBC7MipFence',()=>this.device.queue.onSubmittedWorkDone());previousFence=work.lastWait.ms;work.check();await work.checkpoint(true);first=end;
        }
    }
    async submitBC7Mip(work,format,normal,action){
        const key=format+':'+normal,hadPipeline=this.mipPipelines.has(key),hadModule=!!this.mipModule;
        try{await checkedGPU(this.device,'BC7 mip generation',()=>work.run('textureBC7MipSubmit',action));}
        catch(error){if(!hadPipeline)this.mipPipelines.delete(key);if(!hadModule)this.mipModule=null;throw error;}
    }
    mipPipeline(format,normal){
        const key=format+':'+normal;let pipeline=this.mipPipelines.get(key);
        if(!pipeline){
            this.mipModule??=this.device.createShaderModule({label:'material mipmaps',code:nativeMipWGSL});
            pipeline=this.device.createRenderPipeline({
                label:'material mipmaps '+key,
                layout:'auto',
                vertex:{module:this.mipModule,entryPoint:'vertex'},
                fragment:{module:this.mipModule,entryPoint:'fragment',constants:{normalMap:normal?1:0},targets:[{format}]}
            });
            this.mipPipelines.set(key,pipeline);
        }
        return pipeline;
    }
    generateMips(encoder,texture,count,format,normal,first=1){
        if(count<2)return;
        for(let i=first;i<count;i++){
            const view=mip=>texture.createView({baseMipLevel:mip,mipLevelCount:1});
            this.generateMip(encoder,view(i-1),view(i),format,normal,i);
        }
    }
    generateMip(encoder,source,destination,format,normal,i){
        const pipeline=this.mipPipeline(format,normal);
        const group=this.device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:source}]});
        const pass=encoder.beginRenderPass({label:'material mip '+i,colorAttachments:[{view:destination,loadOp:'clear',clearValue:[0,0,0,0],storeOp:'store'}]});
        pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.draw(3);pass.end();
    }
    // Generate exact native-size mip footprints before discarding nonresident prefixes.
    // Very large monolithic images must wait for paged sources; never silently resize.
    async prepareEncoded(h,requested,work,restore){
        if(this.closed||restore&&!this.handles.has(h))throw Error('Texture released before preparation');
        const source=h.source,{format:f,encoded:e,levels}=source,base=levels[0],decodedBytes=base.width*base.height*4,policy=work.engine.renderer?.resourcePolicy;
        if(!this.validBase(f,base))throw Object.assign(Error(`Texture ${base.width}x${base.height} exceeds device limit ${this.device.limits.maxTextureDimension2D}; paged source required`),{code:'TEXTURE_PAGED_SOURCE_REQUIRED'});
        if(policy&&policy.pendingDecodedBytes+decodedBytes>policy.decodedImportBudget())throw Object.assign(Error(`Texture native decode requires ${decodedBytes} bytes; paged source required`),{code:'TEXTURE_PAGED_SOURCE_REQUIRED'});
        const old=h.texture,oldMip=h.baseMip,oldBytes=h.bytes;
        const check=()=>{work.check();if(this.closed||restore&&(!this.handles.has(h)||h.texture!==old))throw Error('Texture residency changed during decode');};
        const plan=()=>{
            const m=this.choose(h,requested,this.budgetBytes-this.bytes+oldBytes),resident=this.sizeAt(h,m),staging=m?levels.slice(0,m+1).reduce((n,l)=>n+levelBytes(f,l.width,l.height),0):0;
            if(policy&&this.resources.bytes+policy.pendingLODBytes+resident+staging>policy.plan.trackedTarget)throw Object.assign(Error('Texture native staging exceeds tracked GPU budget; paged source required'),{code:'TEXTURE_PAGED_SOURCE_REQUIRED'});
            return {m,resident,staging};
        };
        check();const admission=plan();if(restore&&admission.m>=oldMip)return oldMip;
        let t=null,scratch=null,decoded=null;const reserved=work.decodedReserved;
        try{
            decoded=await e.decode(e.bytes,e.mime,{work,direct:true,maxBytes:decodedBytes});check();
            if(decoded.width!==base.width||decoded.height!==base.height)throw Error('Decoded texture dimensions differ from source');
            const {m,resident,staging}=plan();if(restore&&m>=oldMip)return oldMip;
            const l=levels[m],usage=GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.COPY_SRC|GPUTextureUsage.RENDER_ATTACHMENT;
            this.encodedPeakStagingBytes=Math.max(this.encodedPeakStagingBytes,staging);
            await checkedGPU(this.device,'Native texture validation',()=>{
                t=this.resources.texture('material texture '+f.name,{size:[l.width,l.height],format:f.name,mipLevelCount:levels.length-m,usage},resident);
                if(m)scratch=this.resources.texture('material mip staging '+f.name,{size:[base.width,base.height],format:f.name,mipLevelCount:m+1,usage},staging);
                this.device.queue.writeTexture({texture:scratch??t},decoded.data,{bytesPerRow:base.width*4},[base.width,base.height]);
                decoded=null;work.releaseDecoded(work.decodedReserved-reserved);
                const encoder=this.device.createCommandEncoder({label:'native material mipmaps'});
                if(scratch){this.generateMips(encoder,scratch,m+1,f.name,e.normal);encoder.copyTextureToTexture({texture:scratch,mipLevel:m},{texture:t},[l.width,l.height,1]);}
                this.generateMips(encoder,t,levels.length-m,f.name,e.normal);this.device.queue.submit([encoder.finish()]);
            });
            await this.device.queue.onSubmittedWorkDone();check();
            if(this.bytes-oldBytes+resident>this.budgetBytes)throw Error('Texture budget changed during upload');
            if(policy&&this.resources.bytes>policy.plan.trackedTarget)throw Error('Texture tracked GPU budget changed during upload');
            if(scratch){this.resources.release(scratch);scratch=null;}
            h.texture=t;h.baseMip=m;h.bytes=resident;
            try{if(old)this.onChange(h);}catch(error){h.texture=old;h.baseMip=oldMip;h.bytes=oldBytes;throw error;}
            t=null;if(old)this.resources.releaseAfterQueue(old,error=>work.engine.onError?.(error));this.uploadedBytes+=decodedBytes;
            if(restore)this.encodedRestores++;return m;
        }finally{
            decoded=null;work.releaseDecoded(work.decodedReserved-reserved);
            // If upload/encoding failed after submitting work, retain GPU resources until its fence.
            if(t||scratch){try{await this.device.queue.onSubmittedWorkDone();}finally{if(t)this.resources.release(t);if(scratch)this.resources.release(scratch);}}
        }
    }
    rememberRGBA(h,recipe){
        if(recipe&&!h.rgbaKey){let bucket=this.rgbaCache.get(recipe);if(!bucket)this.rgbaCache.set(recipe,bucket=new Set());bucket.add(h);h.rgbaKey=recipe;}
        return h;
    }
    async enableBasis(path='/vendor/basis/'){
        if(this.basis)return this.basis;
        const root=new URL(path,location.href);if(root.origin!==location.origin)throw Error('El codec debe estar alojado localmente');
        const url=new URL('basis_transcoder.js',root);
        if(typeof globalThis.BASIS!=='function')await new Promise((resolve,reject)=>{
            const script=document.createElement('script');
            script.src=url.href;
            script.onload=resolve;
            script.onerror=()=>reject(Error('Faltan basis_transcoder.js y .wasm en vendor/basis/'));
            document.head.append(script);
        });
        if(typeof globalThis.BASIS!=='function')throw Error('Se necesita el wrapper clásico BASIS de Emscripten');
        const module=await globalThis.BASIS({locateFile:file=>new URL(file,root).href});
        if(!module?.KTX2File)throw Error('Codec Basis sin soporte KTX2');
        this.basis=module;
        return module;
    }
    async ktx2(input,options={}){
        const p=parseKTX2(input);let source=p;
        if(p.vk===0){
            if(!this.basis)throw Error('Instalá/configurá el transcoder Basis Universal local para ETC1S/UASTC');
            source=await transcodeBasis(p,this.basis,this.device.features,options);
        }
        else if(p.supercompression!==0)throw Error('KTX2 supercompresión nativa no soportada; usar bloques sin supercompresión o Basis');
        if(options.colorSpace&&!['linear','srgb'].includes(options.colorSpace))throw Error('Espacio de color inválido');
        if(options.colorSpace){
            const desired=options.colorSpace==='srgb';
            if(desired!==source.format.name.endsWith('-srgb'))throw Error('KTX2 espacio de color no coincide con el material');
        }
        return this.create(source,options);
    }
    validBase(f,l){return l.width<=this.device.limits.maxTextureDimension2D&&l.height<=this.device.limits.maxTextureDimension2D&&l.width%f.bw===0&&l.height%f.bh===0;}
    sizeAt(h,m){return h.source.levels.slice(m).reduce((n,l)=>n+levelBytes(h.source.format,l.width,l.height),0);}
    choose(h,requested,available,allowDownscale=false){
        for(let m=requested;m<(allowDownscale?h.source.levels.length:requested+1);m++)if(this.validBase(h.source.format,h.source.levels[m])&&this.sizeAt(h,m)<=available)return m;
        throw Object.assign(Error('Presupuesto o alineación de textura incompatible'),{code:'TEXTURE_BUDGET'});
    }
    create(source,options={}){return this._create(source,options);}
    _create(source,{baseMip=0,pinned=false,owner=null}={},preparedKey,owned=false,work=null,stage=null){
        if(this.closed)throw Error('Texture manager disposed');
        const f=source.format;if(!f||!source.levels?.length)throw Error('Fuente de textura vacía');
        const base=source.levels[0];
        if(source.levels.length>1+Math.floor(Math.log2(Math.max(base.width,base.height)))||source.levels.some((l,i)=>!Number.isSafeInteger(l.width)||!Number.isSafeInteger(l.height)||l.width<1||l.height<1||l.width!==mipSize(base.width,i)||l.height!==mipSize(base.height,i)||!validMipData(f,l,owned)))throw Error('Fuente de textura inválida');
        if(f.feature&&!this.device.features.has(f.feature))throw Error(`GPU no soporta ${f.feature}`);
        if(!Number.isInteger(baseMip)||baseMip<0||baseMip>=source.levels.length)throw Error('Mip inválido');
        const key=preparedKey??hashSource(source),bucket=this.cache.get(key)||[];
        let shared=null;
        const lookup=()=>bucket.find(h=>{if(!equal(h.source,source))return false;shared??=h.source;return h.pinned===pinned&&h.requestedMip===baseMip;});
        const existing=work?work.run('textureCacheLookup',lookup):lookup();if(existing){if(stage)stage.handle=existing;else if(owner)existing.owners.add(owner);else existing.manual=true;return existing;}
        const h=textureHandle(shared??(owned?source:{format:f,levels:source.levels.map(l=>({...l,data:l.data.slice()}))}),{baseMip,pinned,owner});
        const m=this.choose(h,baseMip,this.budgetBytes-this.bytes);
        if(stage){stage.handle=h;stage.newHandle=true;}
        if(work)work.run('textureUpload',()=>this.replace(h,m,!!stage));else this.replace(h,m);
        if(!stage)this.publishCreated(h,key);
        return h;
    }
    publishCreated(h,key){
        const bucket=this.cache.get(key)??[];
        this.handles.add(h);bucket.push(h);this.cache.set(key,bucket);h.key=key;
    }
    replace(h,m,staged=false){
        const f=h.source.format,levels=h.source.levels.slice(m),base=levels[0],bytes=this.sizeAt(h,m);
        // RGBA8 and persistent BC7 can reuse resident GPU subresources. Other
        // compressed formats keep their existing CPU backing upload path.
        const copyable=(!!h.source.disk||f.bw===1&&f.bh===1&&f.bytes===4)&&typeof GPUTextureUsage.COPY_SRC==='number'&&typeof this.device.createCommandEncoder==='function'&&typeof this.device.queue.submit==='function';
        const old=h.texture,oldMip=h.baseMip,oldBytes=h.bytes;
        if(h.source.encoded||h.source.disk){
            if(!copyable||!old||m<oldMip)throw Error('Recoverable mip requires setMipAsync');
            const policy=(h.source.disk?this.diskEngine:this.encodedEngine)?.renderer?.resourcePolicy;
            if(policy&&this.resources.bytes+policy.pendingLODBytes+bytes>policy.plan.trackedTarget)throw Error('Texture mip replacement exceeds tracked GPU budget');
        }
        if(levels.some((l,i)=>l.archived&&!(copyable&&old&&(old.usage&GPUTextureUsage.COPY_SRC)&&m+i>=oldMip)))throw Error('Mip CPU archivado; usar setMipAsync');
        const t=this.resources.texture('material texture '+f.name,{size:[base.width,base.height],format:f.name,mipLevelCount:levels.length,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|(copyable?GPUTextureUsage.COPY_SRC:0)},bytes);
        // A private candidate owns even a partially written allocation; its
        // async caller retires it only after the queue has drained.
        if(staged)h.texture=t;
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
        }catch(err){if(!staged)this.resources.release(t);throw err;}
        h.texture=t;h.baseMip=m;h.bytes=bytes;
        try{if(old)this.onChange(h);}catch(err){h.texture=old;h.baseMip=oldMip;h.bytes=oldBytes;this.resources.release(t);throw err;}
        if(old){
            if(h.source.encoded||h.source.disk)this.resources.releaseAfterQueue(old,error=>(h.source.disk?this.diskEngine:this.encodedEngine)?.onError?.(error));else this.resources.release(old);
        }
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
        if(source.encoded)return 0;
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
        if(h.source.disk&&m<h.baseMip){
            const work=new CooperativeWork(this.diskEngine);
            const result=await this.encodedWork(work,()=>{
                const next=this.choose(h,m,this.budgetBytes-this.bytes+h.bytes);
                return this.uploadDisk(h,next,work);
            });
            h.requestedMip=m;
            return result;
        }
        if(h.source.encoded&&m<h.baseMip){
            const work=new CooperativeWork(this.encodedEngine);
            const result=await this.encodedWork(work,()=>this.prepareEncoded(h,m,work,true));h.requestedMip=m;return result;
        }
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
            let next;try{next=this.choose(h,desired,available+h.bytes,true);}catch{blocked=true;continue;}
            if(next>desired)blocked=true;
            if(next===h.baseMip||(h.source.encoded||h.source.disk)&&next<h.baseMip&&(this.encodedJob||performance.now()<(h.encodedRetryAt??0)))continue;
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
        if(best.upgrade&&(best.h.source.encoded||best.h.source.disk)){
            const work=new CooperativeWork(best.h.source.disk?this.diskEngine:this.encodedEngine);
            const oldMip=best.h.baseMip;
            this.encodedWork(work,()=>best.h.source.disk?this.uploadDisk(best.h,best.next,work):this.prepareEncoded(best.h,best.next,work,true)).then(m=>{
                if(m!==oldMip)this.streamingChanges++;
                this.streamingError=null;
            },error=>{
                best.h.encodedRetryAt=performance.now()+2000;
                this.streamingError=String(error.message??error);
            });
            return false;
        }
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
        for(const h of this.handles){
            const limit=eligible(h)?h.baseMip:0,previous=sources.get(h.source);
            if(previous)previous.limit=Math.min(previous.limit,limit);else sources.set(h.source,{h,limit});
        }
        for(const [source,{h,limit}] of sources){
            const f=source.format;if(source.encoded||!limit||f.bw!==1||f.bh!==1||f.bytes!==4)continue;
            for(let i=0;i<limit;i++){const l=h.source.levels[i],n=l.data.byteLength;
                if(l.archived||l.mask!==undefined||n<262144||n>16*1048576||this.backingRejected.has(l.data))continue;
                if(!best||n>best.n)best={h,i,n,source:h.source};
            }
        }
        if(!best)return;
        this.autoBackingJobs++;
        this.changeBacking(best.h,true,{first:best.i,last:best.i+1,guard:()=>this.autoBackingEnabled&&[...this.handles].filter(h=>h.source===best.source).every(eligible)}).catch(error=>{
            this.backingError=String(error.message??error);
        });
    }
    setMip(h,m){
        if(!this.handles.has(h)||h.pinned)throw Error('Textura no administrada o fija');
        if(!Number.isInteger(m)||m<0||m>=h.source.levels.length)throw Error('Mip inválido');
        const next=this.choose(h,m,this.budgetBytes-this.bytes+h.bytes);
        if(next!==h.baseMip)this.replace(h,next);
        h.requestedMip=m;
        return next;
    }
    setBudget(bytes,{allowDownscale=false}={}){
        if(!Number.isSafeInteger(bytes)||bytes<0)throw Error('Presupuesto inválido');
        if(!allowDownscale&&this.bytes>bytes)throw Error('Presupuesto inferior a residencia actual; reducción requiere autorización explícita');
        const plan=new Map([...this.handles].map(h=>[h,h.baseMip]));
        let total=this.bytes;
        while(total>bytes){
            let best=null;
            for(const [h,m] of plan){
                if(h.pinned)continue;
                for(let n=m+1;n<h.source.levels.length;n++){
                    if(!this.validBase(h.source.format,h.source.levels[n]))continue;
                    const saving=this.sizeAt(h,m)-this.sizeAt(h,n);
                    if(saving>0&&(!best||saving>best.saving))best={h,n,saving};
                    break;
                }
            }
            if(!best)throw Error('Presupuesto inferior al mínimo residente');
            plan.set(best.h,best.n);
            total-=best.saving;
        }
        for(const [h,m] of plan)if(m!==h.baseMip)this.replace(h,m);this.budgetBytes=bytes;return this.bytes;
    }
    // A GLB asset (not each clone) owns its textures until its last instance dies.
    releaseOwner(owner,isUsed=()=>false){if(!owner)return;for(const h of this.handles)if(h.owners.delete(owner)&&!h.owners.size&&!h.manual&&!h.pinned&&!isUsed(h))this.release(h);}
    release(h){
        if(!this.handles.has(h)||h.owners.size)return false;
        this.handles.delete(h);
        this.backingDemand?.delete(h);
        if(h.rgbaKey){
            const aliases=this.rgbaCache.get(h.rgbaKey);
            aliases.delete(h);
            if(!aliases.size)this.rgbaCache.delete(h.rgbaKey);
            h.rgbaKey=null;
        }
        const bucket=this.cache.get(h.key).filter(x=>x!==h);
        if(bucket.length)this.cache.set(h.key,bucket);else this.cache.delete(h.key);
        this.resources.release(h.texture);
        h.texture=null;
        h.bytes=0;
        h.source={format:h.source.format,levels:[]};
        return true;
    }
    dispose(){
        this.closed=true;
        this.mipPipelines.clear();
        this.bc7Pipelines.clear();
        this.bc7Module=null;
        this.mipModule=null;
        this.jobs?.close();
        for(const h of this.handles){
            h.owners.clear();
            this.release(h);
        }
    }
}
