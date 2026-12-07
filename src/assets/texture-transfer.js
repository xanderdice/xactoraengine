// One row is the indivisible upload unit. For ordinary 4K RGBA the scratch
// holds sixteen rows; the renderer can submit fewer rows based on timing.
export const RGBA_BAND_BYTES=256*1024;

// A bounded range reader for native byte streams. BYOB transfers the buffer's
// ownership to the stream and returns it (possibly as a different JS object).
// Default streams may allocate chunks, but never assemble another full range.
export async function readTextureBytes(stream,scratch,length){
    if(!(scratch instanceof Uint8Array)||scratch.byteOffset!==0||scratch.byteLength!==scratch.buffer.byteLength||!Number.isSafeInteger(length)||length<1||length>scratch.byteLength)throw Error('Invalid texture range scratch');
    const capacity=scratch.byteLength;let reader,byob=true,offset=0;
    try{reader=stream.getReader({mode:'byob'});}catch(error){if(!(error instanceof TypeError))throw error;byob=false;reader=stream.getReader();}
    try{
        while(offset<length){
            const {value,done}=await (byob?reader.read(scratch.subarray(offset,length)):reader.read());
            if(done||!value?.byteLength||value.byteLength>length-offset)throw Error('Invalid texture range body length');
            if(byob){if(value.byteOffset!==offset||value.buffer.byteLength!==capacity)throw Error('Invalid BYOB texture range');scratch=new Uint8Array(value.buffer);}
            else scratch.set(value,offset);
            offset+=value.byteLength;
        }
        // Verify EOF, too: a server must not smuggle trailing bytes behind a
        // correct Content-Length. The probe cannot extend the range scratch.
        const tail=await (byob?reader.read(new Uint8Array(1)):reader.read());
        if(!tail.done||tail.value?.byteLength)throw Error('Invalid texture range body length');
        return scratch.subarray(0,length);
    }catch(error){try{await reader.cancel();}catch{}throw error;}
    finally{reader.releaseLock();}
}
