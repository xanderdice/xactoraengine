// CPU-only worker payloads. Count unique backing buffers (not views), and
// transfer ownership once even when several descriptors share a geometry.
export function chunkPayload(data,maxBytes){
 // Raster bands, digests and packed vertices are single binary leaves.
 // The generic walk is only needed for structured payloads.
 if(ArrayBuffer.isView(data)||data instanceof ArrayBuffer){
  const buffer=ArrayBuffer.isView(data)?data.buffer:data;
  if(!(buffer instanceof ArrayBuffer))throw Error('Shared visual worker buffers are not supported');
  const bytes=buffer.byteLength;if(bytes>maxBytes)throw Error('Visual worker payload exceeds byte budget');
  return {bytes,transfer:[buffer]};
 }
 const seen=new Set(),buffers=new Set();let bytes=0,nodes=0;
 function visit(v,depth){
  if(++nodes>65536||depth>32)throw Error('Visual worker payload too complex');
  if(v===null||v===undefined||typeof v==='string'||typeof v==='boolean'||typeof v==='number')return;
  if(typeof v!=='object')throw Error('Invalid visual worker payload');
  if(seen.has(v))return;seen.add(v);
  const b=ArrayBuffer.isView(v)?v.buffer:v instanceof ArrayBuffer?v:null;
  if(b){if(!(b instanceof ArrayBuffer))throw Error('Shared visual worker buffers are not supported');if(!buffers.has(b)){buffers.add(b);bytes+=b.byteLength;if(bytes>maxBytes)throw Error('Visual worker payload exceeds byte budget');}return;}
  if(!Array.isArray(v)&&Object.getPrototypeOf(v)!==Object.prototype&&Object.getPrototypeOf(v)!==null)throw Error('Invalid visual worker payload object');
  for(const value of Object.values(v))visit(value,depth+1);
 }
 visit(data,0);return {bytes,transfer:[...buffers]};
}
