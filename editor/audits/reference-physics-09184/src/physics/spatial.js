// Uniform grid for bounded static colliders; large colliders occupy a separate list.
export const overlaps = (a,b) => {for(let i=0;i<a.min.length;i++)if(!(a.min[i]<=b.max[i]&&a.max[i]>=b.min[i]))return false;return true;};
// Exact packed keys for the usual local-world range; string keys preserve
// the full safe-integer domain without aliasing or changing iteration order.
function cellKey(x,y,z){
    if(x>=-512&&x<512&&y>=-512&&y<512&&z>=-512&&z<512)return ((x+512)<<20)|((y+512)<<10)|(z+512);
    if(x>=-65536&&x<65536&&y>=-65536&&y<65536&&z>=-65536&&z<65536)return 1073741824+((x+65536)*131072+y+65536)*131072+z+65536;
    return `${x},${y},${z}`;
}
const zero=Object.freeze([0,0,0]);
export function bounds(center,half,delta=zero,out=null){
    if(!out)return {min:center.map((v,i)=>v-half[i]+Math.min(0,delta[i])),max:center.map((v,i)=>v+half[i]+Math.max(0,delta[i]))};
    const min=out.min,max=out.max;
    for(let i=0;i<center.length;i++){min[i]=center[i]-half[i]+Math.min(0,delta[i]);max[i]=center[i]+half[i]+Math.max(0,delta[i]);}
    return out;
}
export class SpatialGrid {
    constructor(cellSize=4,maxCells=256){this.cellSize=cellSize;this.maxCells=maxCells;this.cells=new Map();this.large=[];this.entries=[];this.freeCells=[];this.orderedRanges=null;this.previousRange={lo:[0,0,0],hi:[0,0,0],count:0};this.scratchRange={lo:[0,0,0],hi:[0,0,0],count:0};}
    range(b,out=null){
        const lo=out?out.lo:b.min.map(v=>Math.floor(v/this.cellSize)),hi=out?out.hi:b.max.map(v=>Math.floor(v/this.cellSize));
        if(out)for(let i=0;i<3;i++){lo[i]=Math.floor(b.min[i]/this.cellSize);hi[i]=Math.floor(b.max[i]/this.cellSize);}
        let count=1;
        for(let i=0;i<hi.length;i++){
            // Outside the safe integer range, incrementing a cell index can stall.
            if(!Number.isSafeInteger(lo[i])||!Number.isSafeInteger(hi[i])){if(out){out.count=Infinity;return out;}return {lo,hi,count:Infinity};}
            count*=hi[i]-lo[i]+1;
        }
        if(out){out.count=count;return out;}return {lo,hi,count};
    }
    clear(reuse=false){
        // Retain only the last populated grid's cell arrays, never collider references.
        this.freeCells.length=0;
        if(reuse)for(const cell of this.cells.values()){cell.length=0;this.freeCells.push(cell);}
        this.cells.clear();this.large.length=0;this.entries.length=0;this.orderedRanges=null;
    }
    insert(entry,range=null){this.entries.push(entry);const {lo,hi,count}=range??this.range(entry.bounds,Array.isArray(entry.bounds.min)&&entry.bounds.min.length===3&&Array.isArray(entry.bounds.max)&&entry.bounds.max.length===3?this.scratchRange:null);if(!Number.isFinite(count)||count>this.maxCells){this.large.push(entry);return;}
        for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++){const key=cellKey(x,y,z);let cell=this.cells.get(key);if(!cell)this.cells.set(key,cell=this.freeCells.pop()??[]);cell.push(entry);}}
    // Ordered working sets (solver pool or immutable query records). Keep
    // memberships in a compact numeric array; preserve the original cell order.
    storeRange(index,r){const a=this.orderedRanges,o=index*7;for(let k=0;k<3;k++){a[o+k]=r.lo[k];a[o+3+k]=r.hi[k];}a[o+6]=r.count;}
    syncOrdered(entries){
        if(this.entries.length!==entries.length||this.orderedRanges?.length!==entries.length*7||this.entries.some((e,i)=>e.index!==i)){
            this.clear(true);this.orderedRanges=new Float64Array(entries.length*7);
            for(let i=0;i<entries.length;i++){const e=entries[i];const r=this.range(e.bounds,this.scratchRange);this.insert(e,r);this.storeRange(i,r);}
            return entries.length;
        }
        let changed=0;
        for(let i=0;i<entries.length;i++)if(this.updateOrdered(i,entries[i]))changed++;
        if(this.freeCells.length>this.cells.size)this.freeCells.length=this.cells.size;
        return changed;
    }
    updateOrdered(index,entry){
        const old=this.entries[index],a=this.orderedRanges,o=index*7,after=this.range(entry.bounds,this.scratchRange);
        const wasLarge=!Number.isFinite(a[o+6])||a[o+6]>this.maxCells,isLarge=!Number.isFinite(after.count)||after.count>this.maxCells;
        const same=wasLarge&&isLarge||!wasLarge&&!isLarge&&a[o]===after.lo[0]&&a[o+1]===after.lo[1]&&a[o+2]===after.lo[2]&&a[o+3]===after.hi[0]&&a[o+4]===after.hi[1]&&a[o+5]===after.hi[2];
        if(same&&old===entry)return false;
        const before=this.previousRange;for(let k=0;k<3;k++){before.lo[k]=a[o+k];before.hi[k]=a[o+3+k];}before.count=a[o+6];
        const visit=(r,large,fn)=>{if(large){fn(this.large,null);return;}for(let x=r.lo[0];x<=r.hi[0];x++)for(let y=r.lo[1];y<=r.hi[1];y++)for(let z=r.lo[2];z<=r.hi[2];z++){const key=cellKey(x,y,z);fn(this.cells.get(key),key);}};
        if(same)visit(before,wasLarge,cell=>{cell[cell.indexOf(old)]=entry;});
        else{
            visit(before,wasLarge,(cell,key)=>{cell.splice(cell.indexOf(old),1);if(key!==null&&!cell.length){this.cells.delete(key);this.freeCells.push(cell);}});
            visit(after,isLarge,(cell,key)=>{if(!cell){cell=this.freeCells.pop()??[];this.cells.set(key,cell);}let j=cell.length;while(j&&cell[j-1].index>index)j--;cell.splice(j,0,entry);});
        }
        this.entries[index]=entry;this.storeRange(index,after);
        return true;
    }
    query(b,out=null,afterIndex=-1,borrowSingleton=false,syncedRange=false){
        // The step-owned Set can return immediately when there are no colliders.
        // Public queries retain their existing return contract for large ranges.
        if(out&&this.entries.length<=1){
            out.clear();const e=this.entries[0];
            if(e&&(afterIndex<0||e.index>afterIndex)&&overlaps(b,e.bounds)){
                // A synchronous resident-only sweep may borrow the existing list.
                if(borrowSingleton)return this.entries;
                out.add(e);
            }
            return out;
        }
        // The solver queries the exact ordered bounds immediately after syncOrdered.
        // Reuse its existing numeric range instead of dividing the same six values again.
        let x0,y0,z0,x1,y1,z1,count;
        if(syncedRange){
            const a=this.orderedRanges,o=afterIndex*7;
            if(this.entries[afterIndex]?.bounds!==b||!a)throw Error('Expected synchronized ordered bounds');
            x0=a[o];y0=a[o+1];z0=a[o+2];x1=a[o+3];y1=a[o+4];z1=a[o+5];count=a[o+6];
        }else{
            const range=this.range(b,Array.isArray(b.min)&&b.min.length===3&&Array.isArray(b.max)&&b.max.length===3?this.scratchRange:null);
            const {lo,hi}=range;x0=lo[0];y0=lo[1];z0=lo[2];x1=hi[0];y1=hi[1];z1=hi[2];count=range.count;
        }
        if(out)out.clear();
        if(!Number.isFinite(count)||count>this.maxCells){if(!out)return this.entries.filter(e=>(afterIndex<0||e.index>afterIndex)&&overlaps(b,e.bounds));for(const e of this.entries)if((afterIndex<0||e.index>afterIndex)&&overlaps(b,e.bounds))out.add(e);return out;}
        const result=out??new Set();
        for(const e of this.large)if((afterIndex<0||e.index>afterIndex)&&overlaps(b,e.bounds))result.add(e);
        if(!this.cells.size)return result;
        for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)for(let z=z0;z<=z1;z++){
            const cell=this.cells.get(cellKey(x,y,z));
            if(cell)for(const e of cell)if((afterIndex<0||e.index>afterIndex)&&!result.has(e)&&overlaps(b,e.bounds))result.add(e);
        }
        return result;}
}
