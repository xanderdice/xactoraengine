import {open} from 'node:fs/promises';
import {fileVersion} from './media-stream.js';
import {ASSET_LIMIT} from '../src/assets/asset-input.js';
import {textureCacheRangeLimit} from '../src/gpu/textures.js';

export async function readTextureRange(file,{offset,length,maxBytes,version}){
    if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(length)||length<1||length>textureCacheRangeLimit||!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>ASSET_LIMIT||version!==undefined&&(typeof version!=='string'||version.length>256))throw Error('Invalid texture cache range');
    const handle=await open(file,'r');
    try{
        const stat=await handle.stat({bigint:true}),token=fileVersion(stat),totalBytes=Number(stat.size);
        if(totalBytes>maxBytes||offset+length>totalBytes||version!==undefined&&version!==token)throw Error('Texture cache changed or range exceeds file');
        const bytes=Buffer.allocUnsafe(length);let n=0;
        while(n<length){const {bytesRead}=await handle.read(bytes,n,length-n,offset+n);if(!bytesRead)throw Error('Texture cache truncated');n+=bytesRead;}
        if(fileVersion(await handle.stat({bigint:true}))!==token)throw Error('Texture cache changed during read');
        return {bytes,totalBytes,version:token};
    }finally{await handle.close();}
}
