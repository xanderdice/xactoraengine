export function rasterDimensions(bytes,mime){
    const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),n=bytes.length;
    let width=0,height=0;
    if(mime==='image/png'&&n>=24&&v.getUint32(0)===0x89504e47&&v.getUint32(4)===0x0d0a1a0a&&v.getUint32(12)===0x49484452){width=v.getUint32(16);height=v.getUint32(20);}
    else if(mime==='image/jpeg'&&n>=4&&v.getUint16(0)===0xffd8){
        for(let i=2;i+3<n;){
            if(bytes[i++]!==255)break;
            while(i<n&&bytes[i]===255)i++;
            const marker=bytes[i++];
            if(marker===0xda||marker===0xd9||i+2>n)break;
            const len=v.getUint16(i);
            if(len<2||i+len>n)break;
            if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)&&len>=8){
                height=v.getUint16(i+3);
                width=v.getUint16(i+5);
                break;
            }
            i+=len;
        }
    }else if(mime==='image/webp'&&n>=25&&v.getUint32(0)===0x52494646&&v.getUint32(8)===0x57454250){
        for(let i=12;i+8<=n;){const type=v.getUint32(i),len=v.getUint32(i+4,true),p=i+8;if(len>n-p)break;
            if(type===0x56503858&&len>=10){width=1+bytes[p+4]+bytes[p+5]*256+bytes[p+6]*65536;height=1+bytes[p+7]+bytes[p+8]*256+bytes[p+9]*65536;break;}
            if(type===0x5650384c&&len>=5&&bytes[p]===47){const b=v.getUint32(p+1,true);width=(b&16383)+1;height=((b>>>14)&16383)+1;break;}
            if(type===0x56503820&&len>=10&&bytes[p+3]===157&&bytes[p+4]===1&&bytes[p+5]===42){
                width=v.getUint16(p+6,true)&16383;
                height=v.getUint16(p+8,true)&16383;
                break;
            }
            i=p+len+(len%2);
        }
    }
    if(!width||!height||!Number.isSafeInteger(width*height*4))throw Error('Unsupported or invalid raster dimensions');
    return {width,height};
}
// Preserve PNG source channels for both linear and sRGB maps; sampling performs sRGB conversion.
// Keep the Canvas fallback on browsers without native RGB frame access.
// Retain native decoder backing only while a single image is being consumed.
// The same pixel path serves full-image callers and the BC7 regional reader.
export async function openRaster(bytes,mimeType,{maxBytes=Infinity,direct=false,colorSpaceConversion='none',rawOnly=false}={}){
    if(direct&&(mimeType==='image/png'||rawOnly&&mimeType==='image/webp')&&typeof ImageDecoder!=='undefined'&&await ImageDecoder.isTypeSupported(mimeType)){
        const decoder=new ImageDecoder({data:bytes,type:mimeType,colorSpaceConversion:'none'});let frame,keep=false;
        try{
            frame=(await decoder.decode({frameIndex:0})).image;
            const {width,height,x=0,y=0}=frame.visibleRect;
            if(width*height*4>maxBytes)throw Error('GLB decoded image budget exceeded');
            if(['RGBA','RGBX','BGRA','BGRX'].includes(frame.format)){
                keep=true;return {width,height,decoder:'image-decoder',async read(row,rows,scratch){
                    const data=scratch?scratch.subarray(0,width*rows*4):new Uint8Array(width*rows*4),layout=[{offset:0,stride:width*4}];
                    await frame.copyTo(data,{layout,...(row===0&&rows===height?{}:{rect:{x,y:y+row,width,height:rows}})});
                    if(frame.format.startsWith('BG'))for(let i=0;i<data.length;i+=4){const r=data[i];data[i]=data[i+2];data[i+2]=r;}
                    if(frame.format.endsWith('X'))for(let i=3;i<data.length;i+=4)data[i]=255;
                    return data;
                },close(){frame.close();decoder.close();}};
            }
        }finally{if(!keep){frame?.close();decoder.close();}}
    }
    if(rawOnly)throw Error('Native raw image channels unavailable');
    const bitmap=await createImageBitmap(new Blob([bytes],{type:mimeType}),{colorSpaceConversion,premultiplyAlpha:'none'});
    const {width,height}=bitmap;if(width*height*4>maxBytes){bitmap.close();throw Error('GLB decoded image budget exceeded');}
    let canvas,ctx;
    return {width,height,decoder:'canvas',read(row,rows,scratch){
        if(!canvas){
                canvas=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(width,rows):Object.assign(document.createElement('canvas'),{width,height:rows});
                ctx=canvas.getContext('2d',{willReadFrequently:true});
            }
        else if(canvas.height!==rows)canvas.height=rows;
        ctx.globalCompositeOperation='copy';ctx.drawImage(bitmap,0,row,width,rows,0,0,width,rows);
        const data=ctx.getImageData(0,0,width,rows).data;
            if(scratch){
                const out=scratch.subarray(0,data.byteLength);
                out.set(data);
                return out;
            }
            return new Uint8Array(data.buffer,data.byteOffset,data.byteLength);
    },close(){if(canvas){canvas.width=0;canvas.height=0;}bitmap.close();}};
}
