import {applySnapshotDelta,deltaEligible} from './snapshot-delta.js';
import {validGuid} from './world.js';
// Main-thread client. At most one outstanding request, with optional transfer
// of the consumed snapshot buffer back to its sole producer.
export class SimulationWorker {
    static open(moduleURL,options={}){
        return this.#open(moduleURL,options);
    }
    // An authored v2 document, not an executable module or a GPU resource graph.
    // Scripts, if needed, must be registered by a separately trusted module.
    static openScene(scene,{moduleURL,...options}={}){
        if(scene===undefined)return Promise.reject(Error('Expected scene document'));
        return this.#open(moduleURL,options,scene);
    }
    static async #open(moduleURL,options,scene){
        let url;
        if(moduleURL!==undefined){
            url=new URL(moduleURL,globalThis.location.href);
            if(url.origin!==globalThis.location.origin||!['http:','https:'].includes(url.protocol))throw Error('Simulation module must be same-origin');
        }else if(scene===undefined)throw Error('Expected trusted simulation module');
        const client=new SimulationWorker(new Worker(new URL('./simulation-worker-entry.js',import.meta.url),{type:'module'}));
        try{const ready=await client.request('init',{moduleURL:url?.href,scene,clock:options.clock,options:options.simulation,startPaused:options.startPaused===true});client.targets=ready.targets;client.fixedHz=ready.fixedHz;client.poses=ready.poses??[];client.morphs=ready.morphs??[];client.remoteInput=ready.remoteInput===true;client.interpolatePhysics=ready.interpolatePhysics===true;return client;}
        catch(error){client.dispose();throw error;}
    }
    constructor(worker){
        this.worker=worker;this.serial=0;this.pending=null;this.closed=false;this.deltaBuffer=null;this.deltaId=null;this.deltaTopology=-1;
        worker.addEventListener('message',({data})=>{
            const p=this.pending;if(!p||p.id!==data?.id)return;
            this.pending=null;clearTimeout(p.timeout);
            if(data.ok){
                if(data.topologyRevision!==undefined&&data.topologyRevision!==this.deltaTopology){this.deltaBuffer=null;this.deltaId=null;}
                if(data.targets!==undefined)this.targets=data.targets;
                if(data.poses!==undefined)this.poses=data.poses;
                if(data.morphs!==undefined)this.morphs=data.morphs;
                p.resolve(data);
            }else p.reject(Error(data.error));
        });
        worker.addEventListener('error',event=>{this.dispose(Error(event.message||'Simulation worker failed'));});
        worker.addEventListener('messageerror',()=>this.dispose(Error('Invalid simulation worker message')));
    }
    request(type,data={},transfer=[]){
        if(this.closed)return Promise.reject(Error('Simulation worker closed'));
        if(this.pending)return Promise.reject(Error('Simulation worker request already pending'));
        if(type==='snapshot'&&!Object.hasOwn(data,'deltaBase')){this.deltaBuffer=null;this.deltaId=null;}
        const id=++this.serial;
        return new Promise((resolve,reject)=>{
            const timeout=setTimeout(()=>this.dispose(Error('Simulation worker request timed out')),30000);
            this.pending={id,resolve,reject,timeout};
            try{this.worker.postMessage({id,type,...data},transfer);}
            catch(error){clearTimeout(timeout);this.pending=null;reject(error);}
        });
    }
    snapshot(buffer){return this.request('snapshot',{buffer},buffer?[buffer]:[]);}
    // The caller may pass native Input or a deterministic sample. Never consume
    // browser impulses while another request is in flight.
    sendInput(input){
        if(this.closed||this.pending)return Promise.reject(Error('Simulation worker unavailable for input'));
        if(this.remoteInput!==true)return Promise.reject(Error('Remote input not enabled'));
        try{return this.request('input',{sample:typeof input?.captureSimulationControls==='function'?input.captureSimulationControls():input});}
        catch(error){return Promise.reject(error);}
    }
    // Sample the existing rigid presentation interpolation, not a second Clock.
    // An optional explicit fraction is for controlled presentation/diagnostics.
    visualSnapshot(buffer,alpha){
        if(this.interpolatePhysics!==true)return Promise.reject(Error('Worker visual interpolation not enabled'));
        return this.request('snapshot',{buffer,visual:true,alpha},buffer?[buffer]:[]);
    }
    // Combine processed controls and the latest complete snapshot in one bounded request.
    exchange(buffer,{input=null,visual=false,capture=true,delta=false,alpha}={}){
        if(this.closed||this.pending)return Promise.reject(Error('Simulation worker unavailable for exchange'));
        if(input!==null&&this.remoteInput!==true)return Promise.reject(Error('Remote input not enabled'));
        if(visual&&this.interpolatePhysics!==true)return Promise.reject(Error('Worker visual interpolation not enabled'));
        if(!capture&&visual)return Promise.reject(Error('Visual exchange requires a snapshot'));
        if(alpha!==undefined&&(!visual||!Number.isFinite(alpha)||alpha<0||alpha>1))return Promise.reject(Error('Invalid visual interpolation fraction'));
        try{
            const sample=input===null?undefined:typeof input.captureSimulationControls==='function'?input.captureSimulationControls():input;
            const controls=sample===undefined?{}:{sample};
            if(!capture)return this.request('poll',controls);
            if(delta){
                const base=this.deltaBuffer?.byteLength?this.deltaId:null;
                const recycle=base===null&&buffer instanceof ArrayBuffer&&buffer.byteLength?buffer:null;
                return this.request('snapshot',{deltaBase:base,buffer:recycle,visual,alpha,...controls},recycle?[recycle]:[]).then(state=>{
                    try{
                        const wireBytes=state.buffer?.byteLength;
                        if(!(state.buffer instanceof ArrayBuffer)||typeof state.snapshotBaseReady!=='boolean'||state.snapshotBaseReady&&!deltaEligible(state.snapshotLength)||!Number.isSafeInteger(state.snapshotLength)||state.snapshotLength<0||state.snapshotLength%4!==0)throw Error('Invalid snapshot transport');
                        if(state.snapshotEncoding==='delta'){
                            if(!state.snapshotBaseReady||base===null||state.snapshotBase!==base||state.topologyRevision!==this.deltaTopology||this.deltaBuffer?.byteLength!==state.snapshotLength)throw Error('Snapshot delta base mismatch');
                            state.buffer=applySnapshotDelta(this.deltaBuffer,state.buffer);
                        }else if(state.snapshotEncoding!=='full'||wireBytes!==state.snapshotLength)throw Error('Invalid full snapshot transport');
                        this.deltaBuffer=state.snapshotBaseReady?state.buffer:null;this.deltaId=this.deltaBuffer?state.id:null;this.deltaTopology=state.topologyRevision;
                        state.wireBytes=wireBytes;return state;
                    }catch(error){this.deltaBuffer=null;this.deltaId=null;this.deltaTopology=-1;throw error;}
                });
            }
            return this.request('snapshot',{buffer,visual,alpha,...controls},buffer?[buffer]:[]);
        }catch(error){return Promise.reject(error);}
    }
    inspectActant(guid){if(!validGuid(guid))return Promise.reject(Error('Invalid actant GUID'));return this.request('inspect',{guid}).then(state=>state.inspection);}
    editActant(guid,patch){if(!validGuid(guid))return Promise.reject(Error('Invalid actant GUID'));return this.request('editActant',{guid,patch}).then(state=>state.inspection);}
    editActants(entries){return this.request('editActants',{entries}).then(state=>state.inspections);}
    pause(){return this.request('pause');}
    resume(){return this.request('resume');}
    step(){return this.request('step');}
    // Graceful teardown runs trusted script lifecycle; dispose remains immediate abort.
    async close(){try{if(!this.closed)await this.request('close');}finally{this.dispose();}}
    dispose(error=Error('Simulation worker disposed')){
        if(this.closed)return;this.closed=true;this.deltaBuffer=null;this.deltaId=null;this.worker.terminate();
        if(this.pending){clearTimeout(this.pending.timeout);this.pending.reject(error);this.pending=null;}
    }
}
