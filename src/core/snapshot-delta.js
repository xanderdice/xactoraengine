// Lossless snapshot transport. The existing packed Float32 layout is unchanged;
// compare its raw bits in fixed blocks, including signed zero. A bitmap and
// packed changed blocks are useful only when smaller than a full publication.
const blockWords=32;
export const deltaEligible=bytes=>bytes>=512&&bytes<=2*1024*1024&&bytes%4===0;
const blockCount=words=>Math.ceil(words/blockWords);
const maskWords=blocks=>Math.ceil(blocks/32);
export function encodeSnapshotDelta(previous,current){
    if(previous.byteLength!==current.byteLength||!deltaEligible(current.byteLength))return null;
    const a=new Uint32Array(previous),b=new Uint32Array(current),blocks=blockCount(b.length),mask=new Uint32Array(maskWords(blocks));
    let changedWords=0;
    for(let block=0;block<blocks;block++){
        const start=block*blockWords,end=Math.min(start+blockWords,b.length);
        for(let i=start;i<end;i++)if(a[i]!==b[i]){
            mask[block>>>5]|=1<<(block&31);changedWords+=end-start;break;
        }
        // Bound dense-scene work and avoid transmitting larger deltas.
        if((mask.length+changedWords)*4>=current.byteLength*.875)return null;
    }
    const out=new Uint32Array(mask.length+changedWords);out.set(mask);
    let offset=mask.length;
    for(let word=0;word<mask.length;word++){
        const bits=mask[word];
        if(bits===0xffffffff){
            // A complete bitmap word represents one contiguous span. Copy it
            // once, including a possibly partial final data block.
            const start=word*32*blockWords,end=Math.min(start+32*blockWords,b.length);
            out.set(b.subarray(start,end),offset);offset+=end-start;continue;
        }
        for(let remaining=bits;remaining;remaining&=remaining-1){
            const block=word*32+31-Math.clz32(remaining&-remaining),start=block*blockWords,end=Math.min(start+blockWords,b.length);
            for(let i=start;i<end;i++)out[offset++]=b[i];
        }
    }
    return out.buffer;
}
export function applySnapshotDelta(base,payload){
    if(!(base instanceof ArrayBuffer)||!deltaEligible(base.byteLength)||!(payload instanceof ArrayBuffer)||payload.byteLength%4!==0||payload.byteLength>=base.byteLength)throw Error('Invalid snapshot delta size');
    const values=new Uint32Array(base),delta=new Uint32Array(payload),blocks=blockCount(values.length),words=maskWords(blocks);
    if(delta.length<words||blocks%32&&delta[words-1]>>>(blocks%32))throw Error('Invalid snapshot delta bitmap');
    let expected=words;
    for(let word=0;word<words;word++){
        const bits=delta[word];
        if(bits===0xffffffff){expected+=Math.min(32*blockWords,values.length-word*32*blockWords);continue;}
        for(let remaining=bits;remaining;remaining&=remaining-1){
            const block=word*32+31-Math.clz32(remaining&-remaining);expected+=Math.min(blockWords,values.length-block*blockWords);
        }
    }
    if(expected!==delta.length)throw Error('Invalid snapshot delta payload');
    // All bounds are validated before mutating the acknowledged base.
    let offset=words;
    for(let word=0;word<words;word++){
        const bits=delta[word];
        if(bits===0xffffffff){
            const start=word*32*blockWords,count=Math.min(32*blockWords,values.length-start);
            values.set(delta.subarray(offset,offset+count),start);offset+=count;continue;
        }
        for(let remaining=bits;remaining;remaining&=remaining-1){
            const block=word*32+31-Math.clz32(remaining&-remaining),start=block*blockWords,count=Math.min(blockWords,values.length-start);
            for(let i=start;i<start+count;i++)values[i]=delta[offset++];
        }
    }
    return base;
}
