import {textureMime} from '../src/assets/material-document.js';
import {assetBytes} from '../src/assets/project-resources.js';
import {rasterDimensions} from '../src/assets/glb.js';
import {CooperativeWork} from '../src/core/cooperative-work.js';
export async function previewTexture(engine,read,id,{maxEdge=256,maxBytes=Infinity,signal}={}){
        signal?.throwIfAborted();const file=await read(id,maxBytes,signal),mime=textureMime(file.path);signal?.throwIfAborted();
        if(!mime||mime==='image/ktx2')throw Error('Expected a supported raster image');
        const bytes=assetBytes(file),work=new CooperativeWork(engine),abort=()=>work.abort(signal.reason);
        signal?.addEventListener('abort',abort,{once:true});
        try{
            work.adjustInputBytes(bytes.byteLength);work.check();
            const {width,height}=rasterDimensions(bytes,mime);
            const ratio=Math.min(1,maxEdge/Math.max(width,height)),w=Math.max(1,Math.round(width*ratio)),h=Math.max(1,Math.round(height*ratio));
            // Reserve the estimated full decode as native decoders may allocate it internally.
            // The JS thumbnail path never reads or retains full-resolution RGBA.
            work.reserveDecoded(width*height*4+w*h*4);work.check();
            const bitmap=await createImageBitmap(new Blob([bytes],{type:mime}),{resizeWidth:w,resizeHeight:h,resizeQuality:'high',colorSpaceConversion:'none',premultiplyAlpha:'none'});
            try{
                work.check();if(bitmap.width!==w||bitmap.height!==h)throw Error('Thumbnail resize mismatch');const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;canvas.getContext('2d').drawImage(bitmap,0,0);return {canvas,width,height};
            }finally{bitmap.close();}
        }finally{signal?.removeEventListener('abort',abort);work.releaseInput();work.releaseDecoded();}
    }
