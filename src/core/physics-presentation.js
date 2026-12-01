import {fromEuler,slerpQuat,composeQuatTRS,identity} from './math.js';
// Optional TRS interpolation. Simulation transforms remain authoritative.
export class PhysicsPresentation {
    constructor(world) {
        this.world=world;
        this.cache=new WeakMap();
        this.records=[];
        this.frame=-1;
        this.serial=0;
    }
    capture(physics,frame) {
        this.records.length=0;
        this.frame=frame;
        this.origin=this.world.originShifts;
        for(const type of ['rigidbody','character']) for(const c of this.world.query(type)) {
            const actant=c.actant;
            if(type==='rigidbody'&&c.type!=='dynamic'||type==='character'&&actant.getComponent('rigidbody')?.enabled||!physics.supportsMotion(actant))continue;
            const t=actant.transform;
            let record=this.cache.get(t);
            if(!record){record={actant,before:new Float64Array(9),after:new Float64Array(9),trs:new Float64Array(10),local:identity()};this.cache.set(t,record);}
            record.parent=actant.parent;
            record.parent.transform.updateSimulation();
            record.parentVersion=record.parent.transform.simulationVersion;
            this.read(record.before,t);
            this.records.push(record);
        }
    }
    read(out,t){out.set(t.position,0);out.set(t.rotation,3);out.set(t.scale,6);}
    matches(values,t){for(let i=0;i<3;i++)if(values[i]!==t.position[i]||values[i+3]!==t.rotation[i]||values[i+6]!==t.scale[i])return false;return true;}
    complete() {for(const r of this.records)this.read(r.after,r.actant.transform);}
    begin(alpha,frame) {
        if(this.world.presentationEpoch)throw Error('Nested physics presentation');
        if(frame!==this.frame||this.origin!==this.world.originShifts||alpha>=1||!this.records.length)return;
        const epoch=++this.serial;
        for(const r of this.records){
            const a=r.actant,t=a.transform;
            if(!a.active||a.parent!==r.parent||t.matrixOverride||!this.matches(r.after,t))continue;
            r.parent.transform.updateSimulation();
            if(r.parent.transform.simulationVersion!==r.parentVersion)continue;
            if(!a.getComponent('character')?.enabled&&!(a.getComponent('rigidbody')?.enabled&&a.getComponent('rigidbody').type==='dynamic'))continue;
            if(r.before.every((v,i)=>v===r.after[i]))continue;
            for(let i=0;i<3;i++){
                r.trs[i]=r.before[i]+(r.after[i]-r.before[i])*alpha;
                r.trs[i+7]=r.before[i+6]+(r.after[i+6]-r.before[i+6])*alpha;
            }
            slerpQuat(fromEuler(r.before.subarray(3,6)),fromEuler(r.after.subarray(3,6)),alpha,r.trs,0,0,3);
            composeQuatTRS(r.trs,0,r.local);
            this.markBranch(a,epoch,r.local);
        }
        this.world.presentationEpoch=epoch;
    }
    markBranch(actant,epoch,local=null) {
        const t=actant.transform;
        t.presentationEpoch=epoch;
        t.presentationLocal=local;
        for(const child of actant.children)this.markBranch(child,epoch);
    }
    end(){this.world.presentationEpoch=0;}
    reset(){this.end();this.records.length=0;this.frame=-1;}
}
