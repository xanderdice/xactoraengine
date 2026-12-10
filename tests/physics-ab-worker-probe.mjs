// Test-only bridge: execute the actual browser Worker module in a fresh Node
// worker thread, serving the same bytes through a file-backed fetch adapter.
import {parentPort,workerData} from 'node:worker_threads';
import {readFile} from 'node:fs/promises';
const root=new URL('../',import.meta.url),nativeFetch=globalThis.fetch;
globalThis.fetch=async (url,options)=>{
    const u=new URL(url);if(u.protocol!=='file:')return nativeFetch(url,options);
    if(!u.href.startsWith(root.href))throw Error('Unexpected fixture URL');
    let bytes=await readFile(u);
    if(workerData?.corrupt&&u.pathname.endsWith('/reference-physics-09184/src/core/world.js')){bytes=Buffer.from(bytes);bytes[0]^=1;}
    return new Response(bytes);
};
globalThis.self={postMessage:value=>parentPort.postMessage(value)};
await import('../editor/audits/physics-ab-worker.js');
parentPort.on('message',data=>self.onmessage({data}));
