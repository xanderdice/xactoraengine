import {fromEuler,slerpQuat,composeQuatTRS,identity} from './math.js';
// Optional TRS interpolation. Simulation transforms remain authoritative.
export class PhysicsPresentation {
    constructor(world) {
        this.world=world;
        this.cache=new WeakMap();
        this.records=[];
        this.frame=-1;
        this.serial=0;
        this.quatBefore=new Float64Array(4);this.quatAfter=new Float64Array(4);
        this.rateRecords=new Map();
        this.rateTime=0;this.rateStep=0;
        world.ratePresentation=this;
    }
    startStep(time,dt){
        this.rateTime=time;this.rateStep=dt;
        for(const [t,record] of this.rateRecords){
            if(!t.actant.active||record.parent!==t.actant.parent||record.origin!==this.world.originShifts){this.rateRecords.delete(t);continue;}
            for(const [kind,r] of record.channels)if(time-dt>=r.end+1e-9)record.channels.delete(kind);
            if(!record.channels.size)this.rateRecords.delete(t);
        }
    }
    cancelRate(t,kind){
        // Most physical setters have no live script rate to cancel.
        if(!this.rateRecords.size)return;
        const r=this.rateRecords.get(t);if(!r)return;
        if(kind)r.channels.delete(kind);else r.channels.clear();
        if(!r.channels.size)this.rateRecords.delete(t);
    }
    recordRate(t,kind,before,dt){
        if(!this.rateStep||before.every((v,i)=>v===t[kind][i]))return;
        let record=this.rateRecords.get(t);
        if(!record||record.parent!==t.actant.parent||record.origin!==this.world.originShifts){
            record={parent:t.actant.parent,origin:this.world.originShifts,channels:new Map(),trs:new Float64Array(10),local:identity()};
            this.rateRecords.set(t,record);
        }
        const old=record.channels.get(kind),start=this.rateTime-this.rateStep;
        // Commands affect authoritative TRS immediately; visual state trails
        // the last known sample instead of extrapolating unknown script code.
        const from=old?this.rateValue(old,start):before;
        record.channels.set(kind,{from,to:Array.from(t[kind]),start,end:start+dt});
    }
    rateValue(r,time){const a=Math.max(0,Math.min(1,(time-r.start)/(r.end-r.start)));return r.from.map((v,i)=>v+(r.to[i]-v)*a);}
    capture(physics,frame,bodies=this.world.query('rigidbody'),characters=this.world.query('character')) {
        let used=0;
        this.frame=frame;
        this.origin=this.world.originShifts;
        // Previous moving endpoints already occupy the usual ordered slots.
        // Reuse those records only for the same Transform; WeakMap handles
        // changed membership, order, and stationary bodies.
        try{
            if(bodies===physics.stepBodies){
                // The collected step roster is read synchronously, without user callbacks.
                // Reuse only the immediately preceding parent's eligibility, never across steps.
                let parent=null,eligible=false;
                for(const c of bodies){
                    const a=c.actant;
                    if(c.type!=='dynamic'||!a.parent||a.transform.matrixOverride)continue;
                    if(a.parent!==parent){parent=a.parent;eligible=physics.supportsMotionParent(parent);}
                    if(eligible)this.captureActant(a,null,used++);
                }
            }else for(const c of bodies)if(c.type==='dynamic'&&physics.supportsMotion(c.actant))this.captureActant(c.actant,null,used++);
            for(const c of characters)if(!c.actant.components.get('rigidbody')?.enabled&&physics.supportsMotion(c.actant))this.captureActant(c.actant,null,used++);
            this.records.length=used;
        }catch(error){this.records.length=0;throw error;}
    }
    captureActant(actant,controller=null,index=this.records.length){
        const t=actant.transform;
        let record=this.records[index];
        if(record?.transform!==t)record=this.cache.get(t);
        if(!record){record={actant,transform:t,before:new Float64Array(9),after:new Float64Array(9),trs:new Float64Array(10),local:identity()};this.cache.set(t,record);}
        const parent=actant.parent?.transform;
        record.parent=actant.parent;
        if(parent?.dirty)parent.updateSimulation();
        record.parentVersion=parent?.simulationVersion;
        record.controller=controller;record.mode=controller?.mode;
        this.read(record.before,t);
        this.records[index]=record;
    }
    captureCamera(camera){
        const c=camera?.active&&camera.getComponent('cameraController');
        const view=camera?.getComponent('camera');
        if(c?.enabled&&view?.enabled&&(!view.target||c.viewDelta)&&(c.mode==='freeFly'||c.mode==='wasdFly')&&!camera.transform.matrixOverride&&!camera.getComponent('rigidbody')?.enabled&&!camera.getComponent('character')?.enabled)this.captureActant(camera,c);
    }
    read(out,t){
        const p=t.position,r=t.rotation,s=t.scale;
        out[0]=p[0];out[1]=p[1];out[2]=p[2];
        out[3]=r[0];out[4]=r[1];out[5]=r[2];
        out[6]=s[0];out[7]=s[1];out[8]=s[2];
    }
    matches(values,t){
        const p=t.position,r=t.rotation,s=t.scale;
        return values[0]===p[0]&&values[3]===r[0]&&values[6]===s[0]&&
            values[1]===p[1]&&values[4]===r[1]&&values[7]===s[1]&&
            values[2]===p[2]&&values[5]===r[2]&&values[8]===s[2];
    }
    complete() {
        // The fixed step has finished: retain only interpolable endpoint pairs.
        // Reuse the capture list; unchanged bodies remain in simulation.
        let count=0;
        for(const r of this.records){
            const t=r.actant.transform;
            if(this.matches(r.before,t))continue;
            this.read(r.after,t);
            this.records[count++]=r;
        }
        this.records.length=count;
    }
    begin(alpha,frame,manual=false) {
        if(this.world.presentationEpoch)throw Error('Nested physics presentation');
        if(manual)return;
        const physical=frame===this.frame&&this.origin===this.world.originShifts&&alpha<1&&this.records.length;
        if(!physical&&!this.rateRecords.size)return;
        const epoch=++this.serial;
        let previous=null;
        if(physical)for(const r of this.records){
            const a=r.actant,t=a.transform;
            if(!a.active||a.parent!==r.parent||t.matrixOverride||!this.matches(r.after,t))continue;
            const parent=r.parent?.transform;
            if(parent?.dirty)parent.updateSimulation();
            if(parent?.simulationVersion!==r.parentVersion)continue;
            if(r.controller){
                if(a.getComponent('cameraController')!==r.controller||!r.controller.enabled||r.controller.mode!==r.mode||!a.getComponent('camera')?.enabled||a.getComponent('rigidbody')?.enabled||a.getComponent('character')?.enabled)continue;
            }else {
                const rb=a.getComponent('rigidbody');
                // An enabled dynamic body already qualifies; only check the
                // controller for the remaining records.
                if(!(rb?.enabled&&rb.type==='dynamic')&&!a.getComponent('character')?.enabled)continue;
            }
            for(let i=0;i<3;i++){
                r.trs[i]=r.before[i]+(r.after[i]-r.before[i])*alpha;
                r.trs[i+7]=r.before[i+6]+(r.after[i+6]-r.before[i+6])*alpha;
            }
            // Consecutive bodies with identical linear TRS endpoints share
            // the exact composed columns for this sample only. Translation is
            // independent; signed zero must not alias a different rotation.
            let same=previous!==null&&!this.world.transformObservers?.size;
            if(same)for(let i=3;i<9;i++)if(!Object.is(r.before[i],previous.before[i])||!Object.is(r.after[i],previous.after[i])){same=false;break;}
            if(same){
                for(let i=3;i<7;i++)r.trs[i]=previous.trs[i];
                r.local.set(previous.local);
                r.local[12]=r.trs[0];r.local[13]=r.trs[1];r.local[14]=r.trs[2];
            }else{
                const before=fromEuler(r.before,this.quatBefore,3);
                const sameRotation=Object.is(r.before[3],r.after[3])&&Object.is(r.before[4],r.after[4])&&Object.is(r.before[5],r.after[5]);
                const after=sameRotation?before:fromEuler(r.after,this.quatAfter,3);
                slerpQuat(before,after,alpha,r.trs,0,0,3);
                composeQuatTRS(r.trs,0,r.local);
            }
            previous=r;
            this.markBranch(a,epoch,r.local);
        }
        const time=this.rateTime-this.rateStep+alpha*this.rateStep;
        for(const [t,r] of this.rateRecords){
            const a=t.actant,rb=a.getComponent('rigidbody');
            if(!a.active||a.parent!==r.parent||r.origin!==this.world.originShifts||t.matrixOverride||rb?.enabled&&rb.type==='dynamic'||a.getComponent('character')?.enabled){this.rateRecords.delete(t);continue;}
            r.trs.set(t.position,0);r.trs.set(t.scale,7);
            let rotation=fromEuler(t.rotation),changed=false;
            for(const [kind,c] of r.channels){
                if(c.to.some((v,i)=>v!==t[kind][i])){r.channels.delete(kind);continue;}
                if(time>=c.end)continue;
                changed=true;
                // Euler-rate commands retain winding (including >180° per callback).
                const v=this.rateValue(c,time);
                if(kind==='rotation')rotation=fromEuler(v);else r.trs.set(v,kind==='position'?0:7);
            }
            if(!r.channels.size){this.rateRecords.delete(t);continue;}
            if(changed){r.trs.set(rotation,3);composeQuatTRS(r.trs,0,r.local);this.markBranch(a,epoch,r.local);}
        }
        this.world.presentationEpoch=epoch;
    }
    markBranch(actant,epoch,local=null) {
        const t=actant.transform;
        if(t.presentationEpoch!==epoch||local){t.presentationEpoch=epoch;t.presentationLocal=local;}
        t.presentationMatrixEpoch=0;
        t.notifyChange();
        if(actant.children.size)for(const child of actant.children)this.markBranch(child,epoch);
    }
    cameraPose(camera,local,target){
        const epoch=this.world.presentationEpoch;
        if(!epoch)throw Error('Camera pose outside presentation');
        this.markBranch(camera,epoch,local);
        this.visualCamera=camera;this.visualTarget=target;
    }
    cameraView(camera){return this.world.presentationEpoch&&this.visualCamera===camera?this.visualTarget:null;}
    end(){this.world.presentationEpoch=0;this.visualCamera=null;this.visualTarget=null;}
    reset(){this.end();this.records.length=0;this.rateRecords.clear();this.rateStep=0;this.frame=-1;}
}
