export class LODJobs {
    constructor(){this.pending=new Map();this.next=0;this.worker=null;}
    get active(){return this.pending.size;}
    submit(message,transfer){
        if(this.terminalError)return Promise.reject(this.terminalError);
        if(!this.worker){this.worker=new Worker(new URL('./lod-worker.js',import.meta.url),{type:'module'});this.worker.onmessage=({data})=>{const p=this.pending.get(data.id);if(!p)return;this.pending.delete(data.id);data.error?p.reject(Error(data.error)):p.resolve(data.levels);};this.worker.onerror=e=>this.close(Error(e.message||'LOD worker error'));}
        const id=++this.next;return new Promise((resolve,reject)=>{this.pending.set(id,{resolve,reject});try{this.worker.postMessage({id,...message},transfer);}catch(e){this.pending.delete(id);reject(e);}});
    }
    generate(geometry,options={},consumeGeometry=false){if(this.terminalError)return Promise.reject(this.terminalError);const copy=consumeGeometry?geometry:{vertices:geometry.vertices.slice(),indices:geometry.indices.slice(),radius:geometry.radius,...(geometry.uv2?{uv2:geometry.uv2.slice()}:{})};return this.submit({geometry:copy,options},[copy.vertices.buffer,copy.indices.buffer,...(copy.uv2?[copy.uv2.buffer]:[])]);}
    generateSkin(geometry,joints,weights,morph,options={}){if(this.terminalError)return Promise.reject(this.terminalError);const g={vertices:geometry.vertices.slice(),indices:geometry.indices.slice(),radius:geometry.radius},j=joints.slice(),w=weights.slice(),m=morph?{...morph,data:morph.data.slice(),radii:morph.radii.slice()}:null;return this.submit({geometry:g,skin:{joints:j,weights:w,morph:m},options},[g.vertices.buffer,g.indices.buffer,j.buffer,w.buffer,...(m?[m.data.buffer,m.radii.buffer]:[])]);}
    close(error=Error('LOD worker cerrado'),terminal=false){
        if(terminal)this.terminalError??=error;
        if(this.worker){const worker=this.worker;this.worker=null;worker.onmessage=worker.onerror=null;worker.terminate();}
        for(const p of this.pending.values())p.reject(error);this.pending.clear();
    }
}
