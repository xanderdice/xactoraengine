// One cancellable job per worker; streaming bounds concurrent jobs with maxPending.
const cooked=new WeakSet();
export const isWorkerCooked=asset=>!!asset&&cooked.has(asset);
export function cookTriangleMeshAsync(positions,indices,{signal,maxTriangles=65536,workerFactory=()=>new Worker(new URL('./mesh-cook-worker.js',import.meta.url),{type:'module'})}={}){
    if(signal?.aborted)return Promise.reject(new DOMException('Mesh cook aborted','AbortError'));
    if(!(positions instanceof Float32Array)||!(indices instanceof Uint16Array||indices instanceof Uint32Array)||positions.length%3||indices.length%3||!indices.length||indices.length/3>maxTriangles||positions.length/3>maxTriangles*3)return Promise.reject(Error('Invalid mesh cook payload'));
    return new Promise((resolve,reject)=>{
        let worker,done=false;
        const finish=(error,asset)=>{if(done)return;done=true;signal?.removeEventListener('abort',abort);worker?.terminate();if(error)reject(error);else{Object.freeze(asset);cooked.add(asset);resolve(asset);}};
        const abort=()=>finish(new DOMException('Mesh cook aborted','AbortError'));
        try{worker=workerFactory();signal?.addEventListener('abort',abort,{once:true});worker.onmessage=({data})=>{if(data.error||!data.asset)finish(Error(data.error||'Invalid worker response'));else finish(null,data.asset);};worker.onerror=e=>finish(Error(e.message||'Mesh worker error'));worker.onmessageerror=()=>finish(Error('Mesh worker message error'));const p=positions.slice(),i=indices.slice();worker.postMessage({positions:p,indices:i,maxTriangles},[p.buffer,i.buffer]);if(signal?.aborted)abort();}catch(e){finish(e);}
    });
}
