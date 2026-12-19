import {choice,integer,freezeSchema} from '../core/settings-schema.js';

export const chunkSizeField=integer(64,1,65536);
export const worldFields=freezeSchema({
    worldChunkSize:integer(0,0,chunkSizeField.max), // 0 inherits the project
    floatingOrigin:{value:false},
    originThreshold:integer(4096,16,16777216),
    subdivision:choice('auto',['auto','fixed','off']),
    maxSubdivisionDepth:integer(4,0,8),
    streaming:choice('auto',['auto','disabled','enabled'])
});
export const resolveChunkSize=(world,projectSize)=>world.worldChunkSize||projectSize||chunkSizeField.value;
export const gridIndex=(coordinate,size)=>Math.floor(coordinate/size);
export function cellSize(world,size){
    if(world.subdivision==='off')return size;
    const depth=world.subdivision==='auto'?Math.max(0,Math.ceil(Math.log2(size/4))):world.maxSubdivisionDepth;
    return size/2**Math.min(depth,world.maxSubdivisionDepth);
}
