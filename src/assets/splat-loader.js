import {newGuid} from '../core/world.js';
import {CooperativeWork} from '../core/cooperative-work.js';
import {ASSET_LIMIT,assetIdValid,openAssetRangeSource,readAssetBytes} from './asset-input.js';
import {decodeGaussianPLY,openGaussianPLY,openGaussianStream,splatFormat} from './gaussian-splat.js';
import {decodeGaussianSOG} from './gaussian-sog.js';
import {splatSourceAxes,defaultSplatAxes} from '../renderer/gaussian-splat-settings.js';

const label='Gaussian asset';

// Only streaming assets keep their source after import. A range reader must
// not capture the caller's full project document or a larger backing buffer.
function memorySource(bytes){
    return {size:bytes.byteLength,read:async(start,end)=>bytes.slice(start,end)};
}
function blobSource(blob){
    return {size:blob.size,read:async(start,end)=>new Uint8Array(await blob.slice(start,end).arrayBuffer())};
}

async function openSource(input,format,budget,work){
    const {signal}=work;
    if(input instanceof Blob){
        if(input.size>ASSET_LIMIT)throw Error('Gaussian asset exceeds file limit');
        return {source:blobSource(input)};
    }
    let openedResponse;
    if(typeof input==='string'||input instanceof URL){
        const opened=await openAssetRangeSource(input,{maxBytes:ASSET_LIMIT,label,signal,work});
        if(opened.source)return opened;
        openedResponse=opened.response;
        if(format==='xgs'){
            await openedResponse?.body?.cancel();
            throw Error('XGS requires same-origin byte ranges with a strong ETag');
        }
    }
    const data=await readAssetBytes(input,{maxBytes:Math.min(budget,ASSET_LIMIT),label,signal,work,openedResponse});
    let bytes=data instanceof ArrayBuffer?new Uint8Array(data):data;
    // A typed-array subview may otherwise pin a much larger allocation.
    if(format==='xgs'&&bytes.buffer.byteLength!==bytes.byteLength)bytes=bytes.slice();
    return {source:memorySource(bytes),bytes};
}

async function decodeSource(input,format,work){
    const {renderer}=work.engine,policy=renderer.resourcePolicy;
    const budget=policy.streamingSourceBudget(renderer.splats.sourceBytes);
    if(!budget)throw Error('Gaussian source budget exhausted');
    const {source,bytes}=await openSource(input,format,budget,work);
    const inline=bytes?.byteLength??0;
    const options={signal:work.signal,work,checkpoint:()=>work.checkpoint(true),maxBytes:budget-inline};
    try{
        work.check();
        if(format==='sog'){
            const maxBytes=policy.decodedImportBudget()-policy.pendingDecodedBytes-inline;
            return await decodeGaussianSOG(source,{...options,residentMaxBytes:budget,maxBytes});
        }
        if(format==='xgs'){
            const asset=await openGaussianStream(source,options);
            asset.bytes+=inline;
            return asset;
        }
        if(bytes)return await decodeGaussianPLY(bytes,{...options,maxBytes:budget});
        return await openGaussianPLY(source,options);
    }finally{
        await source.closeProbe?.();
    }
}

// Handles retain metadata, never the packed records. Identity is checked even
// after an application releases an ID and later uses it for a different file.
function splatHandle(engine,id,format,sourceAxes,{count,bytes,warnings=[]}){
    const registry=engine.renderer.splats;
    const handle=Object.freeze({
        kind:'gaussianSplat',id,format,count,bytes,warnings:Object.freeze([...warnings]),
        component:Object.freeze({enabled:true,asset:id,sourceAxes}),
        destroy(){
            if(registry.assets.get(id)?.handle!==handle)return false;
            if(engine._workerSceneOpening||engine._workerScene?.projection.usesRenderAsset(id))
                throw Error('Close the scene before releasing a referenced Gaussian asset');
            registry.unregister(id);
            return true;
        }
    });
    return handle;
}

export async function loadSplat(engine,input,{id='asset-'+newGuid(),format,sourceAxes=defaultSplatAxes,signal}={}){
    if(engine.disposed||engine._initializing||!engine.renderer?.splats)throw Error('Gaussian import requires an initialized engine');
    const name=typeof input==='string'?input:input instanceof URL?input.pathname:input?.name;
    if(format===undefined)format=typeof name==='string'?splatFormat(name.split(/[?#]/,1)[0]):undefined;
    else if(typeof format!=='string'||format.toLowerCase()!==splatFormat('.'+format))throw Error('Unsupported Gaussian format');
    else format=format.toLowerCase();
    if(!format)throw Error('Specify Gaussian format sog, ply or xgs for unnamed inputs');
    if(!assetIdValid(id)||!splatSourceAxes.includes(sourceAxes))throw Error('Invalid Gaussian ID or source axes');
    const registry=engine.renderer.splats;
    if(registry.assets.has(id)||registry.imports.has(id))throw Error('Duplicate Gaussian asset ID');
    signal?.throwIfAborted();
    const work=new CooperativeWork(engine),abort=()=>work.abort(signal.reason);
    signal?.addEventListener('abort',abort,{once:true});
    registry.imports.set(id,work);
    let registered=false;
    try{
        work.check();
        const asset=await decodeSource(input,format,work);
        work.check();
        if(asset.readPage)asset.close=()=>work.abort();
        asset.handle=splatHandle(engine,id,format,sourceAxes,asset);
        await registry.register(id,asset,work.signal);
        registered=true;
        work.check();
        return asset.handle;
    }catch(error){
        work.abort(error);
        if(registered)registry.unregister(id);
        throw error;
    }finally{
        registry.imports.delete(id);
        signal?.removeEventListener('abort',abort);
        work.releaseInput();
        work.releaseDecoded();
    }
}
