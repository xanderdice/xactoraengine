// Uniform grid for bounded static colliders; large colliders occupy a separate list.
export const overlaps = (a,b) => a.min.every((v,i)=>v<=b.max[i] && a.max[i]>=b.min[i]);
export const bounds = (center,half,delta=[0,0,0]) => ({min:center.map((v,i)=>v-half[i]+Math.min(0,delta[i])),max:center.map((v,i)=>v+half[i]+Math.max(0,delta[i]))});
export class SpatialGrid {
    constructor(cellSize=4,maxCells=256){this.cellSize=cellSize;this.maxCells=maxCells;this.cells=new Map();this.large=[];this.entries=[];}
    range(b){
        const lo=b.min.map(v=>Math.floor(v/this.cellSize)),hi=b.max.map(v=>Math.floor(v/this.cellSize));
        let count=1;
        for(let i=0;i<hi.length;i++){
            // Outside the safe integer range, incrementing a cell index can stall.
            if(!Number.isSafeInteger(lo[i])||!Number.isSafeInteger(hi[i]))return {lo,hi,count:Infinity};
            count*=hi[i]-lo[i]+1;
        }
        return {lo,hi,count};
    }
    clear(){this.cells.clear();this.large.length=0;this.entries.length=0;}
    insert(entry){this.entries.push(entry);const {lo,hi,count}=this.range(entry.bounds);if(!Number.isFinite(count)||count>this.maxCells){this.large.push(entry);return;}
        for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++){const key=`${x},${y},${z}`;let cell=this.cells.get(key);if(!cell)this.cells.set(key,cell=[]);cell.push(entry);}}
    query(b){const {lo,hi,count}=this.range(b);if(!Number.isFinite(count)||count>this.maxCells)return this.entries.filter(e=>overlaps(b,e.bounds));const result=new Set();
        for(const e of this.large)if(overlaps(b,e.bounds))result.add(e);
        for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++)for(const e of this.cells.get(`${x},${y},${z}`)||[])if(overlaps(b,e.bounds))result.add(e);
        return result;}
}
