import {INSTANCE,INSTANCE_FLOATS} from './visibility-metrics.js';
// Blend ordering must not depend on atomic GPU visibility compaction. A group
// can share instance storage but may be drawn in several globally ordered runs.
// Existing Hi-Z path is retained whenever a depth pyramid is needed.
export function useOrderedTransparency(renderer,hasOccluders){
    return renderer.transparentBatchingEnabled!==false && !(renderer.culling && renderer.occlusion?.enabled && hasOccluders);
}

export class TransparentOrder {
    entries=[];
    visible=[];
    runs=[];
    draws=0;
    uploadedBytes=0;
    reset(batches){
        this.entries.length=this.visible.length=this.runs.length=this.draws=0;
        for(const b of batches){
            b.order=new Uint32Array(b.items.length);b.orderCount=-1;b.countWord=new Uint32Array(1);
            for(let i=0;i<b.items.length;i++)this.entries.push({b,i,id:b.items[i].actant.id,depth:0});
        }
    }
    prepare(batches,view,planes,queue){
        this.visible.length=0;this.draws=0;this.uploadedBytes=0;
        for(const b of batches){b.nextCount=0;b.orderDraws=0;b.orderDirty=false;}
        for(const e of this.entries){
            const d=e.b.data,j=e.i*INSTANCE_FLOATS,x=d[j+INSTANCE.x],y=d[j+INSTANCE.y],z=d[j+INSTANCE.z],radius=d[j+INSTANCE.radius];
            // Conservative rounding margin for f32 GPU plane dot products.
            let rejected=false;
            if(planes)for(let p=0;p<24;p+=4){
                const a=planes[p]*x,b=planes[p+1]*y,c=planes[p+2]*z,w=planes[p+3];
                const margin=1e-6*(Math.abs(a)+Math.abs(b)+Math.abs(c)+Math.abs(w)+Math.abs(radius)+1);
                if(a+b+c+w < -radius-margin){rejected=true;break;}
            }
            if(rejected)continue;
            e.depth=-(view[2]*x+view[6]*y+view[10]*z+view[14]);
            this.visible.push(e);
        }
        this.visible.sort((a,b)=>b.depth-a.depth||a.id-b.id);
        let run=null;
        for(const e of this.visible){
            const b=e.b,offset=b.nextCount++;
            if(b.order[offset]!==e.i){b.order[offset]=e.i;b.orderDirty=true;}
            if(!run||run.batch!==b){
                run=this.runs[this.draws]??(this.runs[this.draws]={});this.draws++;
                b.orderDraws++;run.batch=b;run.start=offset;run.count=0;
            }
            run.count++;
        }
        this.runs.length=this.draws;
        for(const b of batches){
            if(b.orderDirty||b.orderCount!==b.nextCount){
                if(b.nextCount){queue.writeBuffer(b.visible,0,b.order,0,b.nextCount);this.uploadedBytes+=b.nextCount*4;}
                // Maintain the existing geometry readback format (instanceCount).
                b.countWord[0]=b.nextCount;queue.writeBuffer(b.args,4,b.countWord);this.uploadedBytes+=4;
                b.orderCount=b.nextCount;
            }
        }
        return this.runs;
    }
}
