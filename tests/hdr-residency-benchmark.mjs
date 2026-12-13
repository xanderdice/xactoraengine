import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
// Development-only synthetic comparison; no physical gate or GPU certification.
const root=resolve(process.argv[2]??'.'),url=p=>pathToFileURL(root+'/'+p);
const {prepareEnvironmentHDRStream,EnvironmentManager}=await import(url('src/renderer/environment.js'));
const {Resources}=await import(url('src/gpu/resources.js'));
const {ResourcePolicy}=await import(url('src/gpu/resource-policy.js'));
const {CooperativeWork}=await import(url('src/core/cooperative-work.js'));
const {World}=await import(url('src/core/world.js'));
const version=JSON.parse(readFileSync(url('package.json'),'utf8')).version,mode=process.argv[3],selective=mode==='on-demand'||mode==='combined';
const width=1024,height=512,header=new TextEncoder().encode(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`);
const source=()=>{let y=-1;return new ReadableStream({pull(c){if(y===-1){y=0;c.enqueue(header);return;}if(y===height){c.close();return;}const count=Math.min(16,height-y),rows=new Uint8Array(width*count*4);for(let i=0;i<count;i++)for(let x=0;x<width;x++){const j=(i*width+x)*4;rows[j]=32+x%192;rows[j+1]=64+(y+i)%128;rows[j+2]=16+(x+y+i)%160;rows[j+3]=128+((x>>7)+(y+i>>6))%6;}y+=count;c.enqueue(rows);}});};
globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2};globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2};
const device={features:new Set(['texture-compression-bc']),limits:{maxTextureDimension2D:8192},pushErrorScope(){},async popErrorScope(){return null;},createTexture:d=>({d,createView:()=>({d}),destroy(){}}),createSampler:()=>({}),createBuffer:d=>({d,destroy(){}}),queue:{writeTexture(){},writeBuffer(){},onSubmittedWorkDone:async()=>{}}};
const resources=new Resources(device),resourcePolicy=new ResourcePolicy(resources,4),renderer={device,resources,resourcePolicy,world:new World()};
if(!mode){
    const work=new CooperativeWork({renderer});
    const t=performance.now(),prepared=await prepareEnvironmentHDRStream(source(),128,{maxSourceBytes:header.length+width*height*4,renderer,work,includeSky:true});
    const hash=createHash('sha256'),buffers=new Set();for(const levels of Object.values(prepared.compressedCubes))for(const l of levels)for(const f of l.faces){hash.update(new Uint8Array(f.buffer,f.byteOffset,f.byteLength));buffers.add(f.buffer);}hash.update(new Uint8Array(prepared.sh.buffer));
    console.log(JSON.stringify({version:JSON.parse(readFileSync(url('package.json'),'utf8')).version,scope:'synthetic 1024x512 nonuniform HDR, 128 cube, BC6H, GPU mock no upload copies, 64KiB stream',elapsedMs:performance.now()-t,profileAndSHHash:hash.digest('hex'),reportedIBLBytes:prepared.iblCPUBytes,uniqueIBLBufferBytes:[...buffers].reduce((n,b)=>n+b.byteLength,0),gpuBytes:resources.bytes,peakInputReserved:work.peakInputReserved,peakDecodedReserved:work.peakDecodedReserved,inputReserved:work.inputReserved,decodedReserved:work.decodedReserved}));
}else{
    const read=async(profile,signal,includeSky)=>{
        const work=new CooperativeWork({renderer}),t=performance.now();
        const prepared=await prepareEnvironmentHDRStream(source(),128,{maxSourceBytes:header.length+width*height*4,renderer,work,includeSky,signal,...(selective?{profileSize:profile}:{})});
        return {prepared,work,ms:performance.now()-t};
    };
    const hashProfile=(prepared,size)=>{const hash=createHash('sha256');for(const l of prepared.compressedCubes[size])for(const f of l.faces)hash.update(new Uint8Array(f.buffer,f.byteOffset,f.byteLength));hash.update(new Uint8Array(prepared.sh.buffer));return hash.digest('hex');};
    const combined=mode==='combined',env=new EnvironmentManager(renderer),initial=await read(64,undefined,!combined),prepared=initial.prepared;
    const hash64=hashProfile(prepared,64),initialCPUBytes=prepared.iblCPUBytes,initialHash32=selective?null:hashProfile(prepared,32);
    let reload=null,hash32=initialHash32,reads=1;const transitionWorks=[];
    if(combined){prepared.reopenSky=async signal=>{reads++;const work=new CooperativeWork({renderer});transitionWorks.push(work);return prepareEnvironmentHDRStream(source(),128,{maxSourceBytes:header.length+width*height*4,renderer,work,signal,includeIBL:false});};prepared.reopenCombined=async(profile,signal)=>{reads++;reload=await read(profile,signal,true);transitionWorks.push(reload.work);hash32=hashProfile(reload.prepared,profile);return reload.prepared;};}
    if(selective)prepared.reopenIBL=async(profile,signal)=>{reads++;reload=await read(profile,signal,false);hash32=hashProfile(reload.prepared,profile);transitionWorks.push(reload.work);return reload.prepared;};
    env.usePreparedHDR(prepared);env.enabled=true;env.background=!combined;env.size=64;env.prepare();await resources.waitForRetirements();const residentCPUBytes=env.iblCPUBytes,residentGPUBytes=resources.bytes;
    let peakAggregateInput=0,peakAggregateDecoded=0;const adjust=resourcePolicy.adjustImportBytes.bind(resourcePolicy);resourcePolicy.adjustImportBytes=(...args)=>{adjust(...args);peakAggregateInput=Math.max(peakAggregateInput,resourcePolicy.pendingImportBytes);peakAggregateDecoded=Math.max(peakAggregateDecoded,resourcePolicy.pendingDecodedBytes);};
    const start=performance.now();env.size=32;if(combined)env.background=true;env.prepare();await Promise.all([env.iblTask,prepared.skyTask]);env.prepare();await resources.waitForRetirements();const transitionMs=performance.now()-start;
    console.log(JSON.stringify({version,scope:'synthetic 1024x512 nonuniform HDR, max cube 128, active 64 then 32, BC6H, GPU mock no upload copies, 64KiB stream',selective,initialPreparationMs:initial.ms,hash64,hash32,initialCPUBytes,residentCPUBytes,residentGPUBytes,peakInputReserved:initial.work.peakInputReserved,peakDecodedReserved:initial.work.peakDecodedReserved,finalInputReserved:initial.work.inputReserved,finalDecodedReserved:initial.work.decodedReserved,transitionMs,transitionPeakDecodedReserved:reload?.work.peakDecodedReserved??0,transitionFinalCPUBytes:env.iblCPUBytes,transitionFinalGPUBytes:resources.bytes,peakGPUBytes:resources.peak,sourceReads:reads,transitionReadCount:reads-1,peakAggregateInput,peakAggregateDecoded,transitionStageScanlines:transitionWorks.reduce((n,w)=>n+(w.stages['HDR scanline']?.calls??0),0),transitionDecodedPeakPerJob:transitionWorks.map(w=>w.peakDecodedReserved),transitionFinalReservations:transitionWorks.map(w=>[w.inputReserved,w.decodedReserved]),backgroundStatus:prepared.background.status}));
    resources.dispose();
}
