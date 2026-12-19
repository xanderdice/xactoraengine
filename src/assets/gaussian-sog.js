// Bundled SOG v1/v2/v3, base colour only. Format: PlayCanvas SOG specification.
import {openRaster} from './raster.js';
import {SPLAT_WORDS,splatPartitionBytes,packSplatRotation,packSplatColor,pair,logCode,opacityByte,gaussianPackedPages,SPLAT_ANTIALIAS_FLAG} from './gaussian-splat.js';
const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength),text=b=>new TextDecoder('utf-8',{fatal:true}).decode(b);
const crcTable=Uint32Array.from({length:256},(_,i)=>{for(let k=0;k<8;k++)i=(i>>>1)^((i&1)?0xedb88320:0);return i;});
function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=(c>>>8)^crcTable[(c^b)&255];return (c^0xffffffff)>>>0;}
// Never extract a ZIP to disk. Only root entries, bounded central directory,
// supported compression and exact lengths/CRC. ZIP64 and encryption are rejected.
export async function openSOGArchive(source){
 const size=source.size,tail=await source.read(Math.max(0,size-65557),size),d=view(tail);let e=tail.length-22;
 for(;e>=0;e--)if(d.getUint32(e,true)===0x06054b50&&e+22+d.getUint16(e+20,true)===tail.length)break;
 if(e<0||d.getUint16(e+4,true)||d.getUint16(e+6,true))throw Error('Invalid SOG ZIP directory');
 const n=d.getUint16(e+10,true),length=d.getUint32(e+12,true),start=d.getUint32(e+16,true);
 if(!n||n>256||d.getUint16(e+8,true)!==n||length>1048576||start+length!==size-tail.length+e)throw Error('Unsupported SOG ZIP directory');
 const dir=await source.read(start,start+length),v=view(dir),entries=new Map();let p=0;
 for(let i=0;i<n;i++){
  if(p+46>length||v.getUint32(p,true)!==0x02014b50)throw Error('Invalid SOG ZIP entry');
  const flags=v.getUint16(p+8,true),method=v.getUint16(p+10,true),crc=v.getUint32(p+16,true),compressed=v.getUint32(p+20,true),bytes=v.getUint32(p+24,true),nameLength=v.getUint16(p+28,true),extra=v.getUint16(p+30,true),comment=v.getUint16(p+32,true),offset=v.getUint32(p+42,true),next=p+46+nameLength+extra+comment;
  if(next>length||flags&~0x80e||![0,8].includes(method)||v.getUint16(p+34,true)||offset+30+compressed>start||!nameLength)throw Error('Unsupported SOG ZIP entry');
  const name=text(dir.subarray(p+46,p+46+nameLength));if(!/^[^/\\\x00-\x1f]{1,128}$/.test(name)||name==='.'||name==='..'||entries.has(name))throw Error('Invalid SOG ZIP filename');
  entries.set(name,{flags,method,crc,compressed,bytes,offset,name});p=next;
 }
 if(p!==length)throw Error('Invalid SOG ZIP directory length');
 async function read(name,maxBytes){const entry=entries.get(name);if(!entry||!entry.bytes||entry.bytes>maxBytes||entry.compressed>maxBytes)throw Error('Missing or oversized SOG entry: '+name);
  const h=view(await source.read(entry.offset,entry.offset+30));if(h.getUint32(0,true)!==0x04034b50||h.getUint16(6,true)!==entry.flags||h.getUint16(8,true)!==entry.method)throw Error('Invalid SOG local ZIP header');
  const nameLength=h.getUint16(26,true),at=entry.offset+30+nameLength+h.getUint16(28,true);if(at+entry.compressed>start||nameLength>512||text(await source.read(entry.offset+30,entry.offset+30+nameLength))!==name)throw Error('Invalid SOG ZIP entry range');
  const encoded=await source.read(at,at+entry.compressed);let result=encoded;
  if(entry.method===8){const reader=new Blob([encoded]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();result=new Uint8Array(entry.bytes);let offset=0;try{for(;;){const {value,done}=await reader.read();if(done)break;if(value.length>result.length-offset)throw Error('SOG ZIP expansion exceeds declared size');result.set(value,offset);offset+=value.length;}if(offset!==result.length)throw Error('Truncated SOG ZIP entry');}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}}
  if(result.length!==entry.bytes||crc32(result)!==entry.crc)throw Error('SOG ZIP entry integrity failure');return result;
 }
 const meta=JSON.parse(text(await read('meta.json',1048576)));
 if(!meta||typeof meta!=='object'||Array.isArray(meta))throw Error('Invalid SOG metadata object');
 const fail=field=>{throw Error('Invalid SOG metadata: '+field);};
 const vector=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite);
 const range=(field,n)=>{const f=meta[field];if(!vector(f?.mins,n)||!vector(f?.maxs,n)||f.mins.some((v,k)=>v>f.maxs[k]||!Number.isFinite(f.maxs[k]-v)))fail(field+'.mins/maxs');};
 const files=(field,n)=>{const f=meta[field]?.files;if(!Array.isArray(f)||f.length!==n||new Set(f).size!==n||!f.every(x=>typeof x==='string'&&entries.has(x)&&/\.webp$/i.test(x)))fail(field+'.files');};
 const book=field=>{const b=meta[field]?.codebook;if(!Array.isArray(b)||!b.length||b.length>256||!b.every(Number.isFinite))fail(field+'.codebook');};
 // Older SOG assets use a shape and channel-specific ranges, not codebooks.
 if(meta.version===undefined||meta.version===1){if(!Array.isArray(meta.means?.shape)||meta.means.shape.length!==2||meta.means.shape[1]!==3)fail('legacy means.shape');meta.version=1;meta.count=meta.means.shape[0];}
 if(![1,2,3].includes(meta.version))throw Error('Unsupported SOG metadata version: '+String(meta.version).slice(0,80));
 if(!Number.isSafeInteger(meta.count)||meta.count<1||meta.count>8000000)fail('count');
 files('means',2);files('scales',1);files('quats',1);files('sh0',1);range('means',3);
 if([...meta.means.mins,...meta.means.maxs].some(x=>Math.abs(x)>Math.log1p(1e7)))fail('means position range');
 if(meta.version===1){range('scales',3);range('sh0',4);if(meta.scales.maxs.some(x=>x>16))fail('scales maximum exceeds compact range');}
 else{book('scales');book('sh0');if(meta.scales.codebook.some(x=>x>16))fail('scales.codebook maximum exceeds compact range');}
 return {meta,read};
}
// Inspect lossless WebP dimensions before invoking the native decoder. No
// Canvas 2D premultiplication or colour conversion of encoded data channels.
export function sogWebPSize(bytes){const d=view(bytes);if(bytes.length<25||d.getUint32(0,true)!==0x46464952||d.getUint32(8,true)!==0x50424557||d.getUint32(4,true)+8!==bytes.length)throw Error('Invalid SOG WebP');
 let size=null,extended=null;for(let p=12;p+8<=bytes.length;){const type=d.getUint32(p,true),n=d.getUint32(p+4,true),a=p+8;if(a+n>bytes.length)throw Error('Truncated SOG WebP');
  if(type===0x4c385056){if(n<5||bytes[a]!==47||size)throw Error('Invalid lossless SOG WebP');const x=d.getUint32(a+1,true);size=[(x&16383)+1,((x>>>14)&16383)+1];}
  if(type===0x58385056){if(n!==10||bytes[a]&2)throw Error('Unsupported animated SOG WebP');extended=[1+bytes[a+4]+256*bytes[a+5]+65536*bytes[a+6],1+bytes[a+7]+256*bytes[a+8]+65536*bytes[a+9]];}
  if(type===0x20385056||type===0x4d494e41||type===0x464d4e41)throw Error('SOG requires lossless static WebP');p=a+n+(n&1);
 }if(!size||extended&&extended.some((x,i)=>x!==size[i]))throw Error('Invalid SOG WebP dimensions');return size;}
async function nativeRGBA(bytes,width,height){
 const raster=await openRaster(bytes,'image/webp',{maxBytes:width*height*4,direct:true,rawOnly:true});
 try{if(raster.width!==width||raster.height!==height)throw Error('SOG image dimensions changed');return await raster.read(0,height);}finally{raster.close();}
}
export async function decodeGaussianSOG(source,{maxBytes=128*1048576,residentMaxBytes=maxBytes,signal,checkpoint,work,decodeRGBA=nativeRGBA}={}){
 const {meta:m,read}=await openSOGArchive(source),count=m.count,packedBytes=count*SPLAT_WORDS*4,partitionBytes=splatPartitionBytes(count);
 if(packedBytes>residentMaxBytes||partitionBytes>maxBytes)throw Error('SOG compact working set exceeds budget; use spatially streamed XGS');
 work?.reserveDecoded(packedBytes);let reserved=packedBytes,smallScale=false,overOpacity=false;
 try{const packed=new Uint32Array(count*SPLAT_WORDS),f=new Float32Array(packed.buffer);let dimensions;
  async function plane(name,apply){signal?.throwIfAborted();const available=maxBytes-packedBytes-1048576;if(available<1)throw Error('SOG image budget exhausted');const encoded=await read(name,Math.floor(available/3)),[w,h]=sogWebPSize(encoded),raw=w*h*4;
   if(w*h<count||dimensions&&(w!==dimensions[0]||h!==dimensions[1])||packedBytes+encoded.byteLength*3+raw*3>maxBytes)throw Error('SOG image dimensions or decode budget exceeded');dimensions=[w,h];const temporary=encoded.byteLength*3+raw*3;work?.reserveDecoded(temporary);
   try{const rgba=await decodeRGBA(encoded,w,h);if(!(rgba instanceof Uint8Array)||rgba.length!==raw)throw Error('Invalid decoded SOG plane');for(let i=0;i<count;i++){apply(i*SPLAT_WORDS,rgba,i*4);if((i&8191)===8191){signal?.throwIfAborted();if(checkpoint)await checkpoint();}}}finally{work?.releaseDecoded(temporary);}}
  await plane(m.means.files[0],(j,p,i)=>{for(let k=0;k<3;k++)packed[j+k]=p[i+k];});
  await plane(m.means.files[1],(j,p,i)=>{for(let k=0;k<3;k++){const t=(packed[j+k]+256*p[i+k])/65535,n=m.means.mins[k]+t*(m.means.maxs[k]-m.means.mins[k]);f[j+k]=Math.sign(n)*Math.expm1(Math.abs(n));}});
  const value=(field,k,b)=>{const f=m[field];if(m.version===1)return f.mins[k]+(f.maxs[k]-f.mins[k])*(b/255);if(b>=f.codebook.length)throw Error('Invalid SOG '+field+' codebook index '+b);return f.codebook[b];};
  const scale=(k,b)=>{const x=value('scales',k,b);if(x< -16)smallScale=true;return logCode(x);};
  await plane(m.scales.files[0],(j,p,i)=>{packed[j+3]=pair(scale(0,p[i]),scale(1,p[i+1]));packed[j+4]=pair(scale(2,p[i+2]),0);});
  await plane(m.quats.files[0],(j,p,i)=>{
   if(m.version===3){
    const x=(p[i]-128)/127,y=(p[i+1]-128)/127,z=(p[i+2]-128)/127;
    const radius=Math.hypot(x,y,z),theta=Math.PI*radius/2,k=radius?Math.sin(theta)/radius:0;
    packed[j+5]=packSplatRotation(x*k,y*k,z*k,Math.cos(theta));
    return;
   }
   // Legacy WebP omits one component in WXYZ order.
   const a=(p[i]/255-.5)*Math.SQRT2,b=(p[i+1]/255-.5)*Math.SQRT2,c=(p[i+2]/255-.5)*Math.SQRT2;
   const missing=Math.sqrt(Math.max(0,1-(a*a+b*b+c*c)));
   switch(p[i+3]){
    case 252:packed[j+5]=packSplatRotation(a,b,c,missing);break;
    case 253:packed[j+5]=packSplatRotation(missing,b,c,a);break;
    case 254:packed[j+5]=packSplatRotation(b,missing,c,a);break;
    case 255:packed[j+5]=packSplatRotation(b,c,missing,a);break;
    default:throw Error('Invalid SOG quaternion mode');
   }
  });
  await plane(m.sh0.files[0],(j,p,i)=>{
   const code=p[i+3];
   if(m.version===3&&code>204)overOpacity=true;
   const alpha=m.version===1?opacityByte(value('sh0',3,code)):m.version===2?code:Math.round(255*Math.min(1,(code/204)**2));
   packed[j+6]=packSplatColor(value('sh0',0,p[i]),value('sh0',1,p[i+1]),value('sh0',2,p[i+2]),alpha);
   if(m.model==='antialiased')packed[j+7]|=SPLAT_ANTIALIAS_FLAG;
  });
  work?.reserveDecoded(partitionBytes-packedBytes);
  reserved=partitionBytes;
  const result=await gaussianPackedPages(packed,{sourceBytes:source.size,signal,checkpoint});
  const warnings=result.warnings=[];
  if(m.shN)warnings.push('SOG higher spherical harmonics not rendered; using DC colour.');
  if(m.model==='2dgs')warnings.push('SOG 2DGS-specific rendering not supported.');
  if(m.blind)warnings.push('SOG blind attributes not rendered.');
  if(overOpacity)warnings.push('SOG opacity above 1 clamped.');
  if(smallScale)warnings.push('SOG log scales below -16 quantized to the minimum representable scale.');
  return result;
 }finally{work?.releaseDecoded(reserved);}
}
