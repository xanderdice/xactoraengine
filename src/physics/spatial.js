// Uniform grid for bounded static colliders; large colliders occupy a separate list.
export const overlaps = (a,b) => {for(let i=0;i<a.min.length;i++)if(!(a.min[i]<=b.max[i]&&a.max[i]>=b.min[i]))return false;return true;};
const zero=Object.freeze([0,0,0]);
export function bounds(center,half,delta=zero,out=null){
    if(!out)return {min:center.map((v,i)=>v-half[i]+Math.min(0,delta[i])),max:center.map((v,i)=>v+half[i]+Math.max(0,delta[i]))};
    for(let i=0;i<center.length;i++){out.min[i]=center[i]-half[i]+Math.min(0,delta[i]);out.max[i]=center[i]+half[i]+Math.max(0,delta[i]);}
    return out;
}
export class SpatialGrid {
    constructor(cellSize=4,maxCells=256){this.cellSize=cellSize;this.maxCells=maxCells;this.cells=new Map();this.large=[];this.entries=[];this.freeCells=[];this.scratchRange={lo:[0,0,0],hi:[0,0,0],count:0};}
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
        this.cells.clear();this.large.length=0;this.entries.length=0;
    }
    insert(entry){this.entries.push(entry);const {lo,hi,count}=this.range(entry.bounds,Array.isArray(entry.bounds.min)&&entry.bounds.min.length===3&&Array.isArray(entry.bounds.max)&&entry.bounds.max.length===3?this.scratchRange:null);if(!Number.isFinite(count)||count>this.maxCells){this.large.push(entry);return;}
        for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++){const key=`${x},${y},${z}`;let cell=this.cells.get(key);if(!cell)this.cells.set(key,cell=this.freeCells.pop()??[]);cell.push(entry);}}
    query(b,out=null){const {lo,hi,count}=this.range(b,Array.isArray(b.min)&&b.min.length===3&&Array.isArray(b.max)&&b.max.length===3?this.scratchRange:null);
        if(out)out.clear();
        if(!Number.isFinite(count)||count>this.maxCells){if(!out)return this.entries.filter(e=>overlaps(b,e.bounds));for(const e of this.entries)if(overlaps(b,e.bounds))out.add(e);return out;}
        const result=out??new Set();
        for(const e of this.large)if(overlaps(b,e.bounds))result.add(e);
        for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++){const cell=this.cells.get(`${x},${y},${z}`);if(cell)for(const e of cell)if(overlaps(b,e.bounds))result.add(e);}
        return result;}
}
