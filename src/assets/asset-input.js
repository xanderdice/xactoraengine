// Stable project asset IDs (metadata only; not paths or executable code).
export const assetIdValid=id=>typeof id==='string'&&/^asset-[0-9a-f-]{36}$/.test(id);
export const ASSET_LIMIT=256*1024*1024;
export const LEGACY_ASSET_LIMIT=16*1024*1024;
// Bound encoded sources before parsing or allocating GPU resources. The
// reservation survives the read until the final encoded-source consumer. Browser
// buffers, temporary copies and decoded data are not included in this budget.
export async function readAssetBytes(input,{maxBytes,label,signal,work,openedResponse}={}){
 if(!Number.isSafeInteger(maxBytes)||maxBytes<1)throw Error(`${label} invalid input limit`);
 const check=()=>{work?.check();signal?.throwIfAborted();};
 let reserved=0;
 const reserve=size=>{
  if(size>maxBytes)throw Error(`${label} input exceeds byte limit (${maxBytes})`);
  work?.adjustInputBytes?.(size-reserved);
  reserved=size;
 };
 try{
  check();
  if(typeof input==='string'||input instanceof URL){
   const response=openedResponse??await fetch(input,{signal});
   if(!response.ok){response.body?.cancel().catch(()=>{});throw Error(`${label} HTTP ${response.status}`);}
   const reader=response.body?.getReader();if(!reader)throw Error(`${label} missing response body`);
   let size=0,declared=null,target=null,bufferedCapacity=0;const chunks=[];
   const stats=work?work.assetInput??(work.assetInput={networkReads:0,assemblyPeakBytes:0,assemblyCopiedBytes:0,knownLengthReads:0,bufferedReads:0}):null;
   const peak=n=>{if(stats)stats.assemblyPeakBytes=Math.max(stats.assemblyPeakBytes,n);};
   const copy=(dest,chunk,offset)=>{dest.set(chunk,offset);if(stats)stats.assemblyCopiedBytes+=chunk.byteLength;};
   if(stats)stats.networkReads++;
   try{
    check();const length=response.headers.get('content-length');
    if(length!==null&&!response.headers.get('content-encoding')){
     const n=Number(length);
     if(Number.isSafeInteger(n)&&n>=0){reserve(n);declared=n;}
    }
    if(stats)stats[declared===null?'bufferedReads':'knownLengthReads']++;
    for(;;){
     check();const {done,value}=await reader.read();check();if(done)break;
     const previous=size;size+=value.byteLength;
     if(size>reserved)reserve(size);
     if(!value.byteLength)continue;
     // A trustworthy-sized response is assembled directly into its final buffer.
     // On length mismatch retain the received prefix and fall back to exact assembly.
     if(declared!==null&&size<=declared){
      if(!target&&previous===0){
       if(size===declared){target=value;peak(size);continue;}
       target=new Uint8Array(declared);
      }
      peak(target.byteLength+value.byteLength);copy(target,value,previous);
     }else{
      if(target){bufferedCapacity+=target.byteLength;chunks.push(target.subarray(0,previous));target=null;}
      declared=null;chunks.push(value);bufferedCapacity+=value.byteLength;peak(bufferedCapacity);
     }
    }
    reserve(size);
   }finally{reader.cancel().catch(()=>{});reader.releaseLock();}
   if(target){
    if(target.byteLength===size)return target;
    peak(target.byteLength+size);const bytes=new Uint8Array(size);copy(bytes,target.subarray(0,size),0);return bytes;
   }
   if(chunks.length===1)return chunks[0];
   peak(bufferedCapacity+size);const bytes=new Uint8Array(size);let offset=0;
   for(const chunk of chunks){copy(bytes,chunk,offset);offset+=chunk.byteLength;}
   return bytes;
  }
  if(input instanceof Blob){reserve(input.size);const bytes=await input.arrayBuffer();check();return bytes;}
  if(input instanceof ArrayBuffer||ArrayBuffer.isView(input)){
   reserve(input.byteLength);
   return input instanceof ArrayBuffer?input:new Uint8Array(input.buffer,input.byteOffset,input.byteLength);
  }
  throw Error(`${label} invalid input`);
 }catch(error){
  if(openedResponse?.body&&!openedResponse.body.locked)openedResponse.body.cancel().catch(()=>{});
  if(reserved)work?.adjustInputBytes?.(-reserved);
  throw error;
 }
}

// Probe a 12-byte GLB header, not a full download. A 200 response is the
// ordinary GET; reuse its stream. Only a strong validator permits later ranges.
export async function openAssetRangeSource(input,{maxBytes,label,signal,work}){
 if(!Number.isSafeInteger(maxBytes)||maxBytes<1)throw Error(`${label} invalid input limit`);
 let requested;
 try{requested=new URL(input,globalThis.location?.href);}catch{/* Keep the original Fetch validation for relative inputs. */}
 // If-Range is not CORS-safelisted. Do not change cross-origin requirements.
 const sameOrigin=url=>!globalThis.location||url.origin===globalThis.location.origin;
 const canProbe=requested&&/^https?:$/.test(requested.protocol)&&sameOrigin(requested);
 work.check();const response=await fetch(input,canProbe?{signal,headers:{Range:'bytes=0-11'}}:{signal});
 const discard=()=>response.body?.cancel().catch(()=>{});
 try{work.check();}catch(error){await discard();throw error;}
 if(!canProbe)return {response};
 if(response.status!==206){
  // A tiny/non-GLB resource can reject a header range. Retry only the
  // ordinary GET, before accepting any partial representation.
  if([400,416,501].includes(response.status)){await discard();work.check();return {};}
  return {response};
 }
 const match=/^bytes 0-11\/(\d+)$/.exec(response.headers.get('content-range')??''),size=Number(match?.[1]),tag=response.headers.get('etag'),url=response.url;
 if(!url||!sameOrigin(new URL(url))||response.headers.get('content-encoding')||!/^"[\x21\x23-\x7e]{1,256}"$/.test(tag??'')||!Number.isSafeInteger(size)||size<20){await discard();work.check();return {};}
 if(size>maxBytes){await discard();throw Error(`${label} input exceeds byte limit (${maxBytes})`);}
 let probe=response;
 const stats=work.assetRangeInput={requests:0,bytes:0,maxReadBytes:0};
 return {source:{size,closeProbe(){const pending=probe;probe=null;return pending?.body?.cancel().catch(()=>{});},async read(start,end,destination){
  work.check();if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<start||end>size)throw Error(`${label} invalid range`);
  const length=end-start,target=destination??new Uint8Array(length);
  if(target.byteLength!==length)throw Error(`${label} invalid range destination`);
  if(!length)return target;
  let part;
  if(probe&&start===0&&end===12){part=probe;probe=null;}
  else part=await fetch(url,{signal,cache:'no-store',redirect:'error',headers:{Range:`bytes=${start}-${end-1}`,'If-Range':tag}});
  const reader=part.body?.getReader();
  try{
   work.check();
   if(part.status!==206||part.url!==url||part.headers.get('etag')!==tag||part.headers.get('content-encoding')||part.headers.get('content-range')!==`bytes ${start}-${end-1}/${size}`||!reader)throw Error(`${label} range identity or response changed`);
   let offset=0;
   for(;;){const {done,value}=await reader.read();work.check();if(done)break;if(value.byteLength>length-offset)throw Error(`${label} range exceeds length`);work.run('glbRangeCopy',()=>target.set(value,offset));offset+=value.byteLength;const pending=work.checkpoint();if(pending)await pending;}
   if(offset!==length)throw Error(`${label} range truncated`);
   stats.requests++;stats.bytes+=length;stats.maxReadBytes=Math.max(stats.maxReadBytes,length);return target;
  }finally{if(reader){reader.cancel().catch(()=>{});reader.releaseLock();}}
 }}};
}
