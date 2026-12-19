import {clamp} from '../core/math.js';
// Native 3DGS binary little-endian PLY, DC colour, quantized scale/rotation/opacity.
// No object per Gaussian. The compact source is retained only while the asset is used.
export const SPLAT_WORDS=8,SPLAT_BYTES=SPLAT_WORDS*4;
export const SPLAT_DISTANCE_LEVELS=4;
export const SPLAT_PAGE_SIZE=1024;
// Packed records + permutation indices + bounded per-page/index scratch.
export const splatPartitionBytes=count=>count*(SPLAT_BYTES+4)+Math.min(count,SPLAT_PAGE_SIZE)*20+32;
const lodCounts=n=>{const counts=[n];while(n>1){n=Math.ceil(n/2);counts.push(n);}return counts;};
// Normal presence uses bits 24..30; the spare top bit records the training filter.
export const SPLAT_ANTIALIAS_FLAG=0x80000000;
export const splatFormat=path=>typeof path==='string'?/\.(ply|xgs|sog)$/i.exec(path)?.[1].toLowerCase():undefined;
export const isGaussianSplatAsset=path=>!!splatFormat(path);
const TYPES={float:[4,'getFloat32'],float32:[4,'getFloat32'],double:[8,'getFloat64'],float64:[8,'getFloat64'],uchar:[1,'getUint8'],uint8:[1,'getUint8'],char:[1,'getInt8'],int8:[1,'getInt8'],short:[2,'getInt16'],int16:[2,'getInt16'],ushort:[2,'getUint16'],uint16:[2,'getUint16'],int:[4,'getInt32'],int32:[4,'getInt32'],uint:[4,'getUint32'],uint32:[4,'getUint32']};

// PLY stores logit opacity: the two infinities are exact endpoints.
export const opacityByte=logit=>Math.round(255/(1+Math.exp(-logit)));
export const pack8=(a,b,c,d)=>(a&255)|((b&255)<<8)|((c&255)<<16)|((d&255)<<24);
// Both formats end up in the same XYZW SNORM8 and DC RGBA8 layout.
export function packSplatRotation(x,y,z,w){
 const length=Math.hypot(x,y,z,w);
 if(!(length>1e-8)||!Number.isFinite(length))throw Error('Invalid Gaussian rotation');
 return pack8(Math.round(x/length*127),Math.round(y/length*127),
              Math.round(z/length*127),Math.round(w/length*127));
}
const dcByte=value=>Math.round(clamp(.5+.28209479177387814*value,0,1)*255);
export const packSplatColor=(r,g,b,alpha)=>pack8(dcByte(r),dcByte(g),dcByte(b),alpha);
export const logCode=x=>Math.round(clamp(x,-16,16)*1024);
export const pair=(a,b)=>(a&65535)|((b&65535)<<16);
const signed=x=>x<<16>>16;
const scaleAt=(d,i,k)=>Math.exp(signed(k===2?d[i+4]:k===1?d[i+3]>>>16:d[i+3])/1024);
const maxScale=(d,i)=>Math.max(scaleAt(d,i,0),scaleAt(d,i,1),scaleAt(d,i,2));
export function gaussianPLYHeader(bytes,totalBytes=bytes.length){
 if(!(bytes instanceof Uint8Array))throw Error('Expected PLY bytes');
 const limit=Math.min(bytes.length,65536);let end=-1;
 for(let i=0;i<limit-10;i++)if((i===0||bytes[i-1]===10)&&bytes[i]===101&&bytes[i+1]===110&&bytes[i+2]===100&&bytes[i+3]===95&&bytes[i+4]===104&&bytes[i+5]===101&&bytes[i+6]===97&&bytes[i+7]===100&&bytes[i+8]===101&&bytes[i+9]===114){let n=i+10;if(bytes[n]===13)n++;if(bytes[n]===10){end=n+1;break;}}
 if(end<0)throw Error('PLY header missing or exceeds 64 KiB');
 const lines=new TextDecoder('ascii').decode(bytes.subarray(0,end)).trim().split(/\r?\n/);if(lines[0]!=='ply'||lines[1]!=='format binary_little_endian 1.0')throw Error('Only binary little-endian Gaussian PLY is supported');
 let count=0,stride=0,vertex=false,antiAlias=false;const properties=new Map();
 for(const line of lines.slice(2,-1)){const [kind,a,b,c,...extra]=line.trim().split(/\s+/);if(kind==='comment'){const comment=line.trim().slice(7).trim();if(/^(?:postshot\.anti_aliasing=1|antialiased 1|SplatRenderMode:\s*mip)$/i.test(comment))antiAlias=true;else if(/^(?:postshot\.anti_aliasing=0|antialiased 0|SplatRenderMode:\s*(?:default|2dgs))$/i.test(comment))antiAlias=false;continue;}if(kind==='obj_info'||!kind)continue;
  if(kind==='element'){if(a!=='vertex'||count||!/^\d+$/.test(b??'')||c!==undefined)throw Error('Gaussian PLY requires a single vertex element');count=Number(b);vertex=true;continue;}
  if(kind!=='property'||!vertex||!Object.hasOwn(TYPES,a)||!b||c!==undefined||extra.length||properties.has(b))throw Error('Unsupported Gaussian PLY property');
  const [size,get]=TYPES[a];properties.set(b,{offset:stride,get});stride+=size;
 }
 if(!Number.isSafeInteger(count)||count<1||count>8000000||!stride||end+count*stride!==totalBytes)throw Error('Invalid Gaussian PLY length/count');
 for(const key of ['x','y','z','scale_0','scale_1','scale_2','rot_0','rot_1','rot_2','rot_3','opacity','f_dc_0','f_dc_1','f_dc_2'])if(!properties.has(key))throw Error('Gaussian PLY missing '+key);
 return {end,count,stride,properties,antiAlias};
}
// Nested stratified representatives. Each coarser prefix contains original
// anisotropic records, never a fabricated opaque/isotropic Gaussian.
// Morton ordering keeps pair reductions local in all three dimensions.
function spreadBits(v){v=(v|(v<<16))&0x030000ff;v=(v|(v<<8))&0x0300f00f;v=(v|(v<<4))&0x030c30c3;return (v|(v<<2))&0x09249249;}
function hashIndex(v){v=Math.imul(v^(v>>>16),0x7feb352d);v=Math.imul(v^(v>>>15),0x846ca68b);return (v^(v>>>16))>>>0;}
function nestedOrder(ids,packed,f,lo,hi){
 const n=ids.length;if(n<2)return;
 const keys=new Uint32Array(n),rank=new Float32Array(n),order=new Uint32Array(n),winners=new Uint32Array(n),out=new Uint32Array(n);
 const scale=hi.map((v,k)=>v>lo[k]?1023/(v-lo[k]):0);
 for(let k=0;k<n;k++){
  const id=ids[k],j=id*SPLAT_WORDS;
  keys[k]=spreadBits(clamp(Math.round((f[j]-lo[0])*scale[0]),0,1023))|(spreadBits(clamp(Math.round((f[j+1]-lo[1])*scale[1]),0,1023))<<1)|(spreadBits(clamp(Math.round((f[j+2]-lo[2])*scale[2]),0,1023))<<2);
  // Stable weighted reservoir priority: prefer opacity without letting a rare
  // large-scale outlier monopolize the representative hierarchy.
  const alpha=(packed[j+6]>>>24)/255;
  rank[k]=-Math.log((hashIndex(id)+1)/4294967297)/Math.max(.015,Math.sqrt(alpha));
  order[k]=k;
 }
 order.sort((a,b)=>keys[a]-keys[b]||a-b);
 winners.set(order);let length=n;
 while(length>1){
  let write=0,discard=Math.ceil(length/2);
  for(let j=0;j<length;j+=2){const a=winners[j];if(j+1===length){winners[write++]=a;continue;}
   const b=winners[j+1],swap=rank[b]<rank[a];winners[write++]=swap?b:a;out[discard++]=swap?a:b;
  }
  length=write;
 }
 out[0]=winners[0];for(let k=0;k<n;k++)order[k]=ids[out[k]];ids.set(order);
}
// Permute in place, consuming the new-index -> old-index map. No second
// full-sized packed buffer, and all LOD views share the one original allocation.
async function applyPermutation(packed,indices,signal,checkpoint){
 const scratch=new Uint32Array(SPLAT_WORDS);let processed=0;
 for(let i=0;i<indices.length;i++){
  if(indices[i]!==i){
   scratch.set(packed.subarray(i*SPLAT_WORDS,(i+1)*SPLAT_WORDS));
   let j=i,next=indices[j];
   while(next!==i){packed.copyWithin(j*SPLAT_WORDS,next*SPLAT_WORDS,(next+1)*SPLAT_WORDS);indices[j]=j;j=next;next=indices[j];
    if(++processed%8192===0){signal?.throwIfAborted();if(checkpoint)await checkpoint();}
   }
   packed.set(scratch,j*SPLAT_WORDS);indices[j]=j;
  }
  if((i&8191)===8191){signal?.throwIfAborted();if(checkpoint)await checkpoint();}
 }
}
async function packPLY(bytes,{count,stride,properties,antiAlias},packed,{first=0,offset=0,rowStart=first,signal,checkpoint,diagnostics}={}){
 const f=new Float32Array(packed.buffer,packed.byteOffset,packed.length);
 const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const normals=properties.has('nx')&&properties.has('ny')&&properties.has('nz');
 const wind=properties.has('wind_weight');
 // Resolve DataView accessors once per block, not for every property of every vertex.
 let o=offset,i=0;
 function reader(key){
  const property=properties.get(key);
  if(!property)return null;
  const {get,offset:relative}=property;
  return ()=>{
   const v=dv[get](o+relative,true);
   if(Number.isNaN(v)||(!Number.isFinite(v)&&key!=='opacity'))throw Error('Non-finite Gaussian '+key+' at vertex '+(rowStart+i));
   return v;
  };
 }
 const [x,y,z,sx,sy,sz,qw,qx,qy,qz,r,g,b,opacity,nx,ny,nz,weight]=[
  'x','y','z','scale_0','scale_1','scale_2','rot_0','rot_1','rot_2','rot_3',
  'f_dc_0','f_dc_1','f_dc_2','opacity','nx','ny','nz','wind_weight'
 ].map(reader);
 for(;i<count;i++,o+=stride){
  const j=(first+i)*SPLAT_WORDS,px=x(),py=y(),pz=z();
  if(Math.max(Math.abs(px),Math.abs(py),Math.abs(pz))>1e7)throw Error('Gaussian position out of range');
  f[j]=px;f[j+1]=py;f[j+2]=pz;
  const lx=sx(),ly=sy(),lz=sz(),largest=Math.max(lx,ly,lz);
  if(largest>16)throw Error('Gaussian log scale above 16 at vertex '+(rowStart+i)+': '+largest);
  if(diagnostics&&Math.min(lx,ly,lz)< -16)diagnostics.smallScales++;
  packed[j+3]=pair(logCode(lx),logCode(ly));
  packed[j+4]=pair(logCode(lz),wind?Math.round(clamp(weight(),0,1)*65535):0);
  packed[j+5]=packSplatRotation(qx(),qy(),qz(),qw());
  packed[j+6]=packSplatColor(r(),g(),b(),opacityByte(opacity()));
  if(normals){
   const a=nx(),b=ny(),c=nz(),length=Math.hypot(a,b,c);
   if(length>1e-6)packed[j+7]=pack8(Math.round(a/length*127),Math.round(b/length*127),Math.round(c/length*127),127);
  }
  if(antiAlias)packed[j+7]|=SPLAT_ANTIALIAS_FLAG;
  if((i&8191)===8191){signal?.throwIfAborted();if(checkpoint)await checkpoint();}
 }
}
function plyWarnings(asset,diagnostics){if(diagnostics.smallScales)asset.warnings=[`PLY: ${diagnostics.smallScales} vertices have log scales below -16, quantized to the minimum representable scale.`];return asset;}
export async function decodeGaussianPLY(bytes,{maxBytes=128*1048576,signal,checkpoint,work}={}){
 const header=gaussianPLYHeader(bytes),{count,end}=header;
 if(bytes.byteLength+splatPartitionBytes(count)>maxBytes)throw Error('Gaussian PLY exceeds import working-set budget');
 const reserved=splatPartitionBytes(count);
 work?.reserveDecoded(reserved);
 try{
  const packed=new Uint32Array(count*SPLAT_WORDS),diagnostics={smallScales:0};
  await packPLY(bytes,header,packed,{offset:end,signal,checkpoint,diagnostics});
  return plyWarnings(await gaussianPackedPages(packed,{sourceBytes:bytes.byteLength,signal,checkpoint}),diagnostics);
 }finally{work?.releaseDecoded(reserved);}
}
export async function gaussianPackedPages(packed,{sourceBytes=0,signal,checkpoint}={}){
 const count=packed.length/SPLAT_WORDS,f=new Float32Array(packed.buffer,packed.byteOffset,packed.length),indices=new Uint32Array(count);
 for(let i=0;i<count;i++)indices[i]=i;
 const pages=[];
 async function partition(ids){
  signal?.throwIfAborted();const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  for(const id of ids){const j=id*SPLAT_WORDS;for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],f[j+k]);hi[k]=Math.max(hi[k],f[j+k]);}}
  const spans=hi.map((v,k)=>v-lo[k]),axis=spans.indexOf(Math.max(...spans));
  if(ids.length>SPLAT_PAGE_SIZE){ids.sort((a,b)=>f[a*SPLAT_WORDS+axis]-f[b*SPLAT_WORDS+axis]||a-b);if(checkpoint)await checkpoint();const mid=ids.length>>1;await partition(ids.subarray(0,mid));await partition(ids.subarray(mid));return;}
  const center=lo.map((v,k)=>(v+hi[k])*.5);let radius=0;
  for(const id of ids){const j=id*SPLAT_WORDS;radius=Math.max(radius,Math.hypot(f[j]-center[0],f[j+1]-center[1],f[j+2]-center[2])+3*maxScale(packed,j));}
  nestedOrder(ids,packed,f,lo,hi);
  const first=(ids.byteOffset-indices.byteOffset)/4,n=ids.length;
  pages.push({center,radius,extent:spans[axis],first,count:n,levels:lodCounts(n).map(c=>packed.subarray(first*SPLAT_WORDS,(first+c)*SPLAT_WORDS))});
  if(checkpoint)await checkpoint();
 }
 await partition(indices);await applyPermutation(packed,indices,signal,checkpoint);signal?.throwIfAborted();
 return {kind:'gaussianSplat',count,pages,bytes:packed.byteLength,sourceBytes};
}

// PLY is seekable even though its source is not spatially indexed. Read only
// bounded blocks. If compact global partitioning cannot fit, retain a small
// index of consecutive source pages and reconstruct selected LODs on demand.
export async function openGaussianPLY(source,{maxBytes=128*1048576,signal,checkpoint,work}={}){
 const read=async(start,end)=>{signal?.throwIfAborted();const length=end-start;work?.adjustInputBytes(length);try{const bytes=await source.read(start,end);if(bytes.byteLength!==length)throw Error('Truncated Gaussian PLY range');return bytes;}finally{work?.adjustInputBytes(-length);}};
 if(maxBytes<Math.min(65536,source.size))throw Error('Gaussian PLY header exceeds working-set budget');
 const header=gaussianPLYHeader(await read(0,Math.min(65536,source.size)),source.size),{count,stride,end}=header;
 const rows=Math.max(1,Math.min(8192,Math.floor(1048576/stride))),scratch=rows*stride,diagnostics={smallScales:0};
 if(scratch+splatPartitionBytes(count)<=maxBytes){
  work?.reserveDecoded(splatPartitionBytes(count));
  try{const packed=new Uint32Array(count*SPLAT_WORDS);for(let first=0;first<count;first+=rows){const n=Math.min(rows,count-first);await packPLY(await read(end+first*stride,end+(first+n)*stride),{...header,count:n},packed,{first,signal,checkpoint,diagnostics});if(checkpoint)await checkpoint();}
   return plyWarnings(await gaussianPackedPages(packed,{sourceBytes:source.size,signal,checkpoint}),diagnostics);
  }finally{work?.releaseDecoded(splatPartitionBytes(count));}
 }
 const pageRows=Math.min(SPLAT_PAGE_SIZE,rows),pageCount=Math.ceil(count/pageRows),indexBytes=pageCount*256;
 if(indexBytes+2*(pageRows*stride+splatPartitionBytes(pageRows))>maxBytes)throw Error('Gaussian PLY page index exceeds working-set budget; convert to XGS');
 const pages=[];const decode=async(first,n,diagnostics)=>{const reserved=n*stride+splatPartitionBytes(n);work?.reserveDecoded(reserved);try{const packed=new Uint32Array(n*SPLAT_WORDS);await packPLY(await read(end+first*stride,end+(first+n)*stride),{...header,count:n},packed,{rowStart:first,signal,checkpoint,diagnostics});return (await gaussianPackedPages(packed,{signal,checkpoint})).pages[0];}finally{work?.releaseDecoded(reserved);}};
 for(let first=0;first<count;first+=pageRows){const n=Math.min(pageRows,count-first),p=await decode(first,n,diagnostics);pages.push({center:p.center,radius:p.radius,extent:p.extent,first,count:n,levels:p.levels.map((l,level)=>({length:l.length,level}))});}
 return plyWarnings({kind:'gaussianSplat',count,pages,bytes:indexBytes,sourceBytes:source.size,readPage:async(page,level)=>(await decode(page.first,page.count)).levels[level.level].slice()},diagnostics);
}

// XGS2: one spatially ordered record span per page, all LODs are prefixes.
// XGS1 remains readable; regenerate its LODs from detail, not the old merged data.
const MAGIC1=0x31534758,MAGIC2=0x32534758,INDEX_BYTES=32,HEADER_BYTES=12;
export const isStreamedSplatAsset=path=>splatFormat(path)==='xgs';
export function gaussianStreamHeader(bytes,totalBytes){
 if(!(bytes instanceof Uint8Array)||bytes.byteLength!==HEADER_BYTES)throw Error('Invalid XGS header');
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),magic=d.getUint32(0,true),length=d.getUint32(4,true),count=d.getUint32(8,true);
 if(![MAGIC1,MAGIC2].includes(magic)||!length||length%INDEX_BYTES||length>2*1048576||!count||count>8000000||HEADER_BYTES+length>=totalBytes)throw Error('Invalid XGS index or count');return {length,count,version:magic===MAGIC2?2:1};
}
export function gaussianStreamIndex(header,index,totalBytes){
 const {length,count,version}=gaussianStreamHeader(header,totalBytes);if(!(index instanceof Uint8Array)||index.byteLength!==length)throw Error('Invalid XGS index length');
 const d=new DataView(index.buffer,index.byteOffset,index.byteLength),pages=[];let offset=HEADER_BYTES+length,detailCount=0;
 for(let j=0;j<length;j+=INDEX_BYTES){const center=[0,4,8].map(k=>d.getFloat32(j+k,true)),radius=d.getFloat32(j+12,true),extent=d.getFloat32(j+16,true),n=d.getUint32(j+20,true),num=d.getUint32(j+24,true);
  if(center.some(x=>!Number.isFinite(x)||Math.abs(x)>1e7)||!Number.isFinite(radius)||radius<0||radius>1e8||!Number.isFinite(extent)||extent<0||extent>2e7||!n||n>SPLAT_PAGE_SIZE||!num||num>(version===1?4:11)||d.getUint32(j+28,true)!==0)throw Error('Invalid XGS page');
  const counts=lodCounts(n);if(num>counts.length&&version===2)throw Error('Invalid XGS prefix level count');
  const levels=counts.map(c=>({length:c*SPLAT_WORDS,offset,bytes:c*SPLAT_BYTES}));
  if(version===1){let c=n;for(let k=0;k<num;k++){offset+=c*SPLAT_BYTES;c=Math.ceil(c/2);}}else offset+=n*SPLAT_BYTES;
  if(offset>totalBytes)throw Error('Truncated XGS page');
  pages.push({center,radius,extent,first:detailCount,count:n,levels});detailCount+=n;
 }
 if(offset!==totalBytes||detailCount!==count)throw Error('Invalid XGS total length/count');
 return {kind:'gaussianSplat',count,pages,version,bytes:length+HEADER_BYTES,sourceBytes:totalBytes};
}
export function encodeGaussianStream(asset){
 if(asset.kind!=='gaussianSplat'||asset.readPage||!asset.pages.length||asset.pages.length*INDEX_BYTES>2*1048576)throw Error('Invalid Gaussian stream asset');
 const length=asset.pages.length*INDEX_BYTES,header=new Uint8Array(HEADER_BYTES+length),d=new DataView(header.buffer);d.setUint32(0,MAGIC2,true);d.setUint32(4,length,true);d.setUint32(8,asset.count,true);let offset=HEADER_BYTES;const chunks=[header];
 for(const p of asset.pages){const detail=p.levels[0];p.center.forEach((v,k)=>d.setFloat32(offset+k*4,v,true));const radius=p.radius;d.setFloat32(offset+12,radius+Math.max(.00001,radius*1e-6),true);d.setFloat32(offset+16,p.extent,true);d.setUint32(offset+20,detail.length/SPLAT_WORDS,true);d.setUint32(offset+24,lodCounts(detail.length/SPLAT_WORDS).length,true);offset+=INDEX_BYTES;
  chunks.push(new Uint8Array(detail.buffer,detail.byteOffset,detail.byteLength));
 }const blob=new Blob(chunks,{type:'application/octet-stream'});gaussianStreamIndex(header.subarray(0,HEADER_BYTES),header.subarray(HEADER_BYTES),blob.size);return blob;
}
// Validate external compact records before admitting them to GPU storage.
export function validateGaussianPage(bytes,page,level){
 if(!(bytes instanceof Uint8Array)||bytes.byteLength!==level.bytes||bytes.byteOffset%4)throw Error('Invalid XGS page data');
 const d=new Uint32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4),f=new Float32Array(d.buffer,d.byteOffset,d.length);
 for(let i=0;i<d.length;i+=SPLAT_WORDS){const x=f[i],y=f[i+1],z=f[i+2],q=d[i+5];if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z)||Math.abs(x)>1e7||Math.abs(y)>1e7||Math.abs(z)>1e7||!q||[signed(d[i+3]),signed(d[i+3]>>>16),signed(d[i+4])].some(v=>Math.abs(v)>16384)||Math.hypot(x-page.center[0],y-page.center[1],z-page.center[2])+3*maxScale(d,i)>page.radius+Math.max(.001,page.radius*1e-5))throw Error('Invalid XGS Gaussian record');}return d;
}
export async function openGaussianStream(source,{signal}={}){
 const header=await source.read(0,HEADER_BYTES),{length}=gaussianStreamHeader(header,source.size),index=await source.read(HEADER_BYTES,HEADER_BYTES+length);signal?.throwIfAborted();
 const asset=gaussianStreamIndex(header,index,source.size);
 asset.readPage=async(page,level)=>{
  signal?.throwIfAborted();const descriptor=asset.version===1?page.levels[0]:level;
  const data=validateGaussianPage(await source.read(descriptor.offset,descriptor.offset+descriptor.bytes),page,descriptor);
  if(asset.version===2)return data;
  // Legacy detail was not prefix ordered; reconstruct the safe hierarchy once
  // for the requested bounded page. Return only the requested records.
  const sorted=await gaussianPackedPages(data,{signal});
  return sorted.pages[0].levels[page.levels.indexOf(level)].slice();
 };return asset;
}
