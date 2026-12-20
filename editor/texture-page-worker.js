import {parentPort,workerData,isMainThread} from 'node:worker_threads';
import {open,statfs} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import {createInflate} from 'node:zlib';
import {texturePageLayout} from '../src/assets/texture-pages.js';

// Bounded, non-interlaced RGB/RGBA PNG preparation. No full-image allocation.
// Preserve decoded sample bytes (including alpha); no color conversion or resize.
const crcTable=Uint32Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++)i=(i>>>1)^((i&1)?0xedb88320:0);return i;});
function crcUpdate(crc,bytes){for(const b of bytes)crc=(crc>>>8)^crcTable[(crc^b)&255];return crc;}
function paeth(a,b,c){const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;}
export async function preparePNGPages({source,target,tileSize=256,maxDecodedBytes}){
    const file=await open(source,'r');let output;
    const hash=createHash('sha256');let offset=0;
    async function take(n){const data=Buffer.allocUnsafe(n);let i=0;while(i<n){const {bytesRead}=await file.read(data,i,n-i,offset+i);if(!bytesRead)throw Error('Truncated PNG');i+=bytesRead;}offset+=n;hash.update(data);return data;}
    async function chunkHeader(){const h=await take(8);return {length:h.readUInt32BE(0),type:h.subarray(4)};}
    async function* chunkData({length,type}){let crc=crcUpdate(0xffffffff,type);while(length){const b=await take(Math.min(length,65536));length-=b.length;crc=crcUpdate(crc,b);yield b;}if(((crc^0xffffffff)>>>0)!==(await take(4)).readUInt32BE(0))throw Error('PNG CRC mismatch');}
    try{
        if(!(await take(8)).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error('Invalid PNG signature');
        const header=await chunkHeader();if(header.type.toString()!=='IHDR'||header.length!==13)throw Error('Missing PNG IHDR');
        let ihdr;for await(const b of chunkData(header))ihdr=b;
        const width=ihdr.readUInt32BE(0),height=ihdr.readUInt32BE(4),channels=ihdr[9]===2?3:ihdr[9]===6?4:0;
        if(!channels||ihdr[8]!==8||ihdr[10]||ihdr[11]||ihdr[12])throw Error('Paged PNG requires non-interlaced 8-bit RGB/RGBA');
        const layout=texturePageLayout(width,height,tileSize),rowBytes=width*channels,peakBytes=layout.stripBytes+2*(rowBytes+1)+2*65536;
        if(!Number.isSafeInteger(maxDecodedBytes)||peakBytes>maxDecodedBytes)throw Error('Paged PNG exceeds decoded strip budget');
        const disk=await statfs(source,{bigint:true});if(disk.bavail*disk.bsize<BigInt(layout.bytes))throw Error('Insufficient space for lossless texture pages');
        output=await open(target,'wx');
        async function* idat(){let seen=false,ended=false;for(;;){const c=await chunkHeader(),name=c.type.toString('ascii');if(name==='IDAT'){if(ended)throw Error('Non-contiguous PNG IDAT');seen=true;yield* chunkData(c);}else{if(seen)ended=true;if(name==='tRNS'||name==='acTL'||name==='PLTE'&&channels===4||name==='IHDR'||(name[0]===name[0].toUpperCase()&&!['IEND','PLTE'].includes(name)))throw Error('Unsupported PNG chunk '+name);for await(const _ of chunkData(c)){}if(name==='IEND'){if(!seen||c.length!==0||(await file.stat()).size!==offset)throw Error('Invalid PNG end');break;}}}}
        const input=Readable.from(idat(),{objectMode:false,highWaterMark:65536}),inflater=createInflate({chunkSize:65536});input.on('error',error=>inflater.destroy(error));input.pipe(inflater);
        let row=Buffer.alloc(rowBytes+1),previous=Buffer.alloc(rowBytes+1),strip=Buffer.alloc(layout.stripBytes),filled=0,y=0,written=0;
        async function flush(){let i=0;while(i<strip.length){const {bytesWritten}=await output.write(strip,i,strip.length-i,written+i);if(!bytesWritten)throw Error('Incomplete tile write');i+=bytesWritten;}written+=strip.length;strip.fill(0);}
        try{for await(const chunk of inflater){let at=0;while(at<chunk.length){if(y>=height)throw Error('PNG inflated data exceeds dimensions');const n=Math.min(row.length-filled,chunk.length-at);chunk.copy(row,filled,at,at+n);filled+=n;at+=n;if(filled!==row.length)continue;
            const filter=row[0];if(filter>4)throw Error('Invalid PNG filter');
            for(let i=1;i<row.length;i++){const a=i>channels?row[i-channels]:0,b=previous[i],c=i>channels?previous[i-channels]:0;row[i]=(row[i]+(filter===1?a:filter===2?b:filter===3?(a+b)>>1:filter===4?paeth(a,b,c):0))&255;}
            for(let x=0;x<layout.columns;x++){const start=x*tileSize,count=Math.min(tileSize,width-start),dest=x*layout.tileBytes+(y%tileSize)*tileSize*4;if(channels===4)row.copy(strip,dest,1+start*4,1+(start+count)*4);else for(let i=0;i<count;i++){const p=1+(start+i)*3,q=dest+i*4;strip[q]=row[p];strip[q+1]=row[p+1];strip[q+2]=row[p+2];strip[q+3]=255;}}
            y++;[row,previous]=[previous,row];filled=0;if(y%tileSize===0||y===height)await flush();
        }}if(y!==height||filled||written!==layout.bytes)throw Error('Incomplete PNG pages');}finally{input.destroy();inflater.destroy();}
        // Ensure the IDAT iterator reached and validated IEND (zlib may end early).
        if((await file.stat()).size!==offset)throw Error('Incomplete PNG chunk validation');
        await output.sync();return {...layout,sourceHash:hash.digest('hex'),peakDecodedBytes:peakBytes};
    }finally{await output?.close();await file.close();}
}
if(!isMainThread)preparePNGPages(workerData).then(result=>parentPort.postMessage({result}),error=>parentPort.postMessage({error:String(error.message??error)}));
