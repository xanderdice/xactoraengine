// Stable project asset IDs (metadata only; not paths or executable code).
export const assetIdValid=id=>typeof id==='string'&&/^asset-[0-9a-f-]{36}$/.test(id);
export const ASSET_LIMIT=256*1024*1024;
export const LEGACY_ASSET_LIMIT=16*1024*1024;
// Bound encoded sources before parsing or allocating GPU resources. The
// reservation survives the read until the owning import finishes. Browser
// buffers, temporary copies and decoded data are not included in this budget.
export async function readAssetBytes(input,{maxBytes,label,signal,work}={}){
 if(!Number.isSafeInteger(maxBytes)||maxBytes<1)throw Error(`${label} invalid input limit`);
 const check=()=>{work?.check();signal?.throwIfAborted();};
 let reserved=0;
 const reserve=size=>{
  if(size>maxBytes)throw Error(`${label} input exceeds byte limit (${maxBytes})`);
  work?.adjustInputBytes?.(size-reserved);
  reserved=size;
 };
 check();
 try{
  if(typeof input==='string'||input instanceof URL){
   const response=await fetch(input,{signal});
   if(!response.ok){response.body?.cancel().catch(()=>{});throw Error(`${label} HTTP ${response.status}`);}
   const reader=response.body?.getReader();if(!reader)throw Error(`${label} missing response body`);
   let size=0;const chunks=[];
   try{
    check();const length=response.headers.get('content-length');
    if(length!==null&&!response.headers.get('content-encoding')){
     const declared=Number(length);
     if(Number.isSafeInteger(declared)&&declared>=0)reserve(declared);
    }
    for(;;){
     check();const {done,value}=await reader.read();check();if(done)break;
     size+=value.byteLength;
     if(size>reserved)reserve(size);
     chunks.push(value);
    }
    reserve(size);
   }finally{reader.cancel().catch(()=>{});reader.releaseLock();}
   if(chunks.length===1)return chunks[0];
   const bytes=new Uint8Array(size);let offset=0;
   for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
   return bytes;
  }
  if(input instanceof Blob){reserve(input.size);const bytes=await input.arrayBuffer();check();return bytes;}
  if(input instanceof ArrayBuffer||ArrayBuffer.isView(input)){
   reserve(input.byteLength);
   return input instanceof ArrayBuffer?input:new Uint8Array(input.buffer,input.byteOffset,input.byteLength);
  }
  throw Error(`${label} invalid input`);
 }catch(error){
  if(reserved)work?.adjustInputBytes?.(-reserved);
  throw error;
 }
}
