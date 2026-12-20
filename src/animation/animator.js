import {blendSampleKey} from './motion-sample.js';
import {matrixScaleBound} from '../core/math.js';
import {clipTime,samplePose} from './pose.js';
export const animationPresets=Object.freeze({performance:Object.freeze([30,15,5,3]),balanced:Object.freeze([60,20,10,5]),realistic:Object.freeze([60,30,15,10])});
// Imported visual actors can use an extra temporal tier; zoom/scale counteract distance.
export function temporalAnimationRate(rates,d,near,far,compact,scale=1,fov=60){
    const effective=compact?d*Math.tan(fov*Math.PI/360)/Math.tan(Math.PI/6)/Math.max(scale,1e-6):d;
    return rates[effective<near?0:effective<far?1:compact&&effective>=far*2?3:2];
}
const quant=(clip,t,loop,rate)=>!loop&&t===clip.duration?clip.duration:Math.min(clip.duration,Math.floor(t*rate+1e-7)/rate);
function graphSample(m,rate){
    const phase=m.phase==null?null:Math.min(m.phase,Math.floor(m.phase*m.duration*rate+1e-7)/(m.duration*rate)),time=phase===null?quant(m.clip,clipTime(m.clip,m.time,m.loop),m.loop,rate):phase*m.clip.duration;
    if(m.samples){
        let blend=null,total=m.samples[0].weight;
        for(let i=1;i<m.samples.length;i++){
            const prev=m.samples[i-1],q=m.samples[i];
            total+=q.weight;
            blend={fromClip:prev.clip,fromTime:phase*prev.clip.duration,weight:q.weight/total,fromBlend:blend};
        }
        return {time,blend};
    }
    return {time,blend:m.fromClip?{fromClip:m.fromClip,fromTime:phase*m.fromClip.duration,weight:m.weight}:null};
}
const empty=()=>({animators:0,poseEvaluations:0,sharedHits:0,reusedPoses:0,uniquePoses:0,poseBytes:0,assetBytes:0,bonesEvaluated:0,tracksEvaluated:0,fullBonesEquivalent:0,skeletalLODActors:0,blendingActors:0,blendTreeActors:0,stateControllers:0,stateTransitions:0,deferredActors:0,deferredResolved:0,deferredUnevaluated:0,deferredMs:0,stepMs:0});
export class AnimationSystem {
    constructor(world){
        this.world=world;
        this.states=new WeakMap();
        this.stats=empty();
        this.preset='balanced';
        this.nearDistance=15;
        this.farDistance=45;
        this.skeletalLODEnabled=true;
        this.cpuCullingEnabled=true;
        this.frameId=0;
        this.frame=null;
        this.controllers=new Map();
    }
    addController(root,controller){this.controllers.set(root,controller);}
    removeController(root,controller){if(this.controllers.get(root)===controller)this.controllers.delete(root);}
    fullPose(s){if(!s.plan)return s.pose;if(!s.fullPose)s.fullPose=samplePose(s.skeleton,s.clip,s.sampleTime,{loop:false,blend:s.blendSample,retainLocalTRS:this.retainLocalTRS===true});return s.fullPose;}
    getRenderPose(actant){
        const c=actant?.getComponent('animator'),s=c?.enabled&&actant.active?this.states.get(c):null;
        if(!s)return null;
        this.resolvePending(s,c);
        if(!s.pose)return null;
        return s.plan&&(c._skinJointPlan!==s.plan||c.attachments?.some(Boolean)||!this.skeletalLODEnabled)?this.fullPose(s):s.pose;
    }
    getPose(actant){const c=actant?.getComponent('animator'),s=c?.enabled&&actant.active?this.states.get(c):null;if(!s)return null;this.resolvePending(s,c);return s.pose?this.fullPose(s):null;}
    // Read the unquantized clock, including a transport command not sampled yet.
    getPlaybackTime(actant){
        const c=actant?.getComponent('animator');if(!c?.clip)return 0;
        const s=this.states.get(c),loop=c.loop!==false;
        return s&&s.clip===c.clip&&s.skeleton===c.skeleton&&s.loop===loop&&s.seek===c.seek&&s.playRevision===c.playRevision?s.time:clipTime(c.clip,c.seek??0,loop);
    }
    getSampleTime(actant){const c=actant?.getComponent('animator'),s=c?.enabled&&actant.active?this.states.get(c):null;if(s)this.prepareSample(s,c);return s?.sampleTime??0;}
    getBlendSample(actant){const c=actant?.getComponent('animator'),s=c?.enabled&&actant.active?this.states.get(c):null;if(s)this.prepareSample(s,c);return s?.blendSample??null;}
    isDeferred(actant){
        const c=actant?.getComponent('animator'),s=c?.enabled&&actant.active?this.states.get(c):null;
        return !!((s?.pending||s?.pendingSample&&this.cpuCullingEnabled)&&s.clip===c.clip&&s.skeleton===c.skeleton&&!c.attachments?.some(Boolean));
    }
    resolvePending(s,c){
        this.prepareSample(s,c,true);
        if(!s.pending)return;
        const start=performance.now(),q=s.pending;
        s.pending=null;
        const current=q.frameId===this.frameId,frame=current?this.frame:{cache:new Map(),held:new Set(),stats:empty()};
        const plan=c.attachments?.some(Boolean)||c._skinJointPlan!==q.plan||!this.skeletalLODEnabled?null:q.plan;
        this.evaluate(s,c,plan,q.time,q.poseTime,q.key,frame);
        if(current){
            const stats=frame.stats;
            stats.deferredResolved++;
            stats.deferredUnevaluated--;
            stats.deferredMs+=performance.now()-start;
        }
    }
    evaluate(s,c,plan,time,poseTime,key,frame){const {skeleton,clip}=s,{actant}=c,{cache,held,stats}=frame;let byPlan=cache.get(key);if(!byPlan){byPlan=new Map();cache.set(key,byPlan);}let bucket=byPlan.get(plan);if(!bucket){bucket=new Map();byPlan.set(plan,bucket);}let pose=bucket.get(poseTime);
        if(pose){stats.sharedHits++;}else if(s.pose&&s.poseTime===poseTime&&s.plan===plan&&s.poseClip===clip&&s.poseSource===s.blendSample?.fromClip){
            pose=s.pose;
            stats.reusedPoses++;
            bucket.set(poseTime,pose);
        }else{
            pose=samplePose(skeleton,clip,time,{loop:false,jointPlan:plan,blend:s.blendSample,retainLocalTRS:this.retainLocalTRS===true});
            bucket.set(poseTime,pose);
            stats.poseEvaluations++;
            stats.bonesEvaluated+=pose.bonesEvaluated;
            stats.tracksEvaluated+=pose.tracksEvaluated;
            stats.fullBonesEquivalent+=skeleton.jointCount;
        }
        if(pose!==s.pose||s.attachments!==c.attachments){
            for(const [i,target] of (c.attachments??[]).entries()){
                if(!target||i>=skeleton.jointCount||target.parent!==actant||target.destroyed)continue;
                target.transform.setLocalMatrix(pose.model.subarray(i*16,i*16+16));
            }
            s.attachments=c.attachments;
        }
        if(s.pose!==pose||s.plan!==plan)s.fullPose=null;
        s.plan=plan;
        s.pose=pose;
        s.poseTime=poseTime;
        s.poseClip=clip;
        s.poseSource=s.blendSample?.fromClip;
        if(!held.has(pose)){
            held.add(pose);
            stats.uniquePoses++;
            stats.poseBytes+=pose.byteLength;
        }
    }
    update(dt,camera=null,{deferRenderPoses=false,simulationHz=0}={}){if(!Number.isFinite(dt)||dt<0)throw Error('Invalid animation delta');const stats=empty();this.stats=stats;this.frameId++;this.frame=null;if(!this.controllers.size&&!this.world.components.get('animator')?.size)return stats;const start=performance.now();for(const [root,controller] of this.controllers){
        if(root.destroyed)this.controllers.delete(root);else if(root.active){
            stats.stateControllers++;
            if(controller.update(dt))stats.stateTransitions++;
        }
    }if(!this.world.components.get('animator')?.size){stats.stepMs=performance.now()-start;return stats;}const eye=camera?.active?camera.transform.update():null,frame=this.frame={id:this.frameId,cache:new Map(),held:new Set(),stats,assets:new Set(),camera,eye,simulationHz,deferRenderPoses,preset:this.preset};
        for(const c of this.world.query('animator')){const {actant,skeleton,clip}=c;if(!skeleton||clip&&clip.skeleton!==skeleton)throw Error('Animator needs compatible skeleton and clip');const loop=c.loop!==false,speed=c.speed??1;if(!Number.isFinite(speed))throw Error('Invalid animation speed');if(c.updateHz!=null&&(!Number.isFinite(c.updateHz)||c.updateHz<=0))throw Error('Invalid animation updateHz');let s=this.states.get(c);if(!s){s={time:0};this.states.set(c,s);}const tree=c._blendTree,motion=c._graphMotion;const changed=s.graphActive!==!!motion||s.treeActive!==!!tree||s.clip!==clip||s.skeleton!==skeleton||s.loop!==loop||s.seek!==c.seek||s.playRevision!==c.playRevision;
            if(changed){s.graphActive=!!motion;s.treeActive=!!tree;const fade=c.fadeDuration??0;if(!Number.isFinite(fade)||fade<0)throw Error('Invalid animation fadeDuration');
                // On interruption, transition from the previous destination clip (no nested graphs).
                s.transition=!tree&&!motion&&fade>0&&s.clip&&clip&&s.clip!==clip&&s.skeleton===skeleton?{fromClip:s.clip,fromTime:s.time,loop:s.loop,speed:s.speed??1,elapsed:0,duration:fade}:null;
                s.blendSample=null;
                s.time=clip?clipTime(clip,c.seek??0,loop):0;
                s.clip=clip;
                s.skeleton=skeleton;
                s.loop=loop;
                s.seek=c.seek;
                s.playRevision=c.playRevision;
                s.pose=null;}
            s.speed=speed;
            if(motion){
                s.time=motion.current.phase==null?clipTime(clip,motion.current.time,motion.current.loop):motion.current.phase*clip.duration;
                s.transition=null;
            }else if(tree){s.time=tree.phase*clip.duration;s.transition=null;}else if(clip&&c.playing!==false){
                s.time=clipTime(clip,s.time+dt*speed,loop);
                const f=s.transition;
                if(f){
                    f.elapsed=Math.min(f.duration,f.elapsed+dt);
                    f.fromTime=clipTime(f.fromClip,f.fromTime+dt*f.speed,f.loop);
                    if(f.elapsed>=f.duration-1e-9)s.transition=null;
                }
            }
            s.pending=null;s.pendingSample=null;
            this.addAsset(frame,skeleton);if(clip)this.addAsset(frame,clip);
            // Visual-only actors advance logical time at fixed cadence, but do
            // not prepare a pose that no presentation or script will consume.
            if(simulationHz&&deferRenderPoses&&c._renderOnly===true&&!c.attachments?.some(Boolean)&&clip?.trackCount&&this.cpuCullingEnabled&&eye){
                s.pendingSample=frame.id;stats.deferredActors++;stats.deferredUnevaluated++;
            }else this.sampleState(s,c,frame);
            stats.animators++;
        }
        stats.stepMs=performance.now()-start;return stats;
    }
    addAsset(frame,asset){if(!frame.assets.has(asset)){frame.assets.add(asset);frame.stats.assetBytes+=asset.byteLength;}}
    // A consumer requesting the actual pose need not allocate another deferred record.
    prepareSample(s,c,resolvePose=false){
        if(s.pendingSample==null)return;
        const id=s.pendingSample;s.pendingSample=null;
        // Preview temporarily replaces frame; a stale sample never holds the
        // previous frame cache alive. Fall back to sampling current state.
        const frame=this.frame?.id===id?this.frame:{id,cache:new Map(),held:new Set(),assets:new Set(),stats:empty(),camera:null,eye:null,simulationHz:0,deferRenderPoses:false,preset:this.preset};
        const start=performance.now();this.sampleState(s,c,frame,this.frame===frame,resolvePose);
        if(this.frame===frame)frame.stats.deferredMs+=performance.now()-start;
    }
    sampleState(s,c,frame,alreadyDeferred=false,resolvePose=false){
        const {actant}=c,{skeleton,clip,loop}=s,{camera,eye,stats,simulationHz,deferRenderPoses,preset}=frame;
        const tree=c._blendTree,motion=c._graphMotion;
        const rates=animationPresets[c.preset??preset]??animationPresets.balanced;
        let rate=c.updateHz,d=0,m=null;
        if(eye&&(rate==null||this.skeletalLODEnabled&&c._skinJointPlan)){
            m=actant.transform.update();
            d=Math.hypot(m[12]-eye[12],m[13]-eye[13],m[14]-eye[14]);
        }
        if(rate==null){
            const compact=c._renderOnly===true&&!c.attachments?.some(Boolean);
            const scale=compact&&m?matrixScaleBound(m):1;
            rate=temporalAnimationRate(rates,d,this.nearDistance,this.farDistance,compact,scale,camera?.getComponent('camera')?.fov??60);
        }
        if(!Number.isFinite(rate)||rate<=0)throw Error('Invalid animation updateHz');
        // Attachments can be gameplay collision anchors: never quantize them below the simulation rate.
        if(simulationHz&&c.attachments?.some(Boolean))rate=Math.max(rate,simulationHz);
        const plan=this.skeletalLODEnabled&&eye&&d>=this.farDistance&&!c.attachments?.some(Boolean)&&c._skinJointPlan?.skeleton===skeleton?c._skinJointPlan:null;if(plan)stats.skeletalLODActors++;
        const phase=tree?Math.min(tree.phase,Math.floor(tree.phase*tree.duration*rate+1e-7)/(tree.duration*rate)):null;
        let time=tree?phase*clip.duration:clip?quant(clip,s.time,loop,rate):0;
        let poseTime=clip?.trackCount?time:0,key=clip?.trackCount?clip:skeleton,hasTracks=!!clip?.trackCount;
        const f=tree?.fromClip?tree:s.transition;
        if(motion){
            const current=graphSample(motion.current,rate);
            time=current.time;
            s.blendSample=current.blend;
            if(motion.current.phase!=null)stats.blendTreeActors++;
            if(motion.previous){
                const prev=graphSample(motion.previous,rate);
                s.blendSample={fromClip:motion.previous.clip,fromTime:prev.time,weight:Math.min(1,Math.floor(motion.weight*motion.duration*rate+1e-7)/(motion.duration*rate)),fromBlend:prev.blend,toBlend:current.blend};
            }
            const visit=(cl,b)=>{
                if(cl){
                    this.addAsset(frame,cl);
                    hasTracks ||= !!cl.trackCount;
                }
                if(b){
                    visit(b.fromClip,b.fromBlend);
                    if(b.toBlend)visit(cl,b.toBlend);
                }
            };
            visit(clip,s.blendSample);
            if(s.blendSample)stats.blendingActors++;
            key=skeleton;
            poseTime=hasTracks?'graph:'+blendSampleKey(clip,time,s.blendSample):0;
        }
        else if(f){if(tree)stats.blendTreeActors++;const fromTime=tree?phase*f.fromClip.duration:quant(f.fromClip,f.fromTime,f.loop,rate),weight=tree?f.weight:Math.min(1,Math.floor(f.elapsed*rate+1e-7)/rate/f.duration);s.blendSample={fromClip:f.fromClip,fromTime,weight};stats.blendingActors++;this.addAsset(frame,f.fromClip);hasTracks ||= !!f.fromClip.trackCount;
            if(hasTracks){
                const keys=frame.blendKeys??=new Map();
                let bySource=keys.get(clip);
                if(!bySource)keys.set(clip,bySource=new Map());
                if(!bySource.has(f.fromClip))bySource.set(f.fromClip,{});
                key=bySource.get(f.fromClip);
                poseTime=`${time}:${fromTime}:${weight}`;
            }
        }else {if(tree)stats.blendTreeActors++;s.blendSample=null;}
        s.pending=null;s.sampleTime=time;
        if(!resolvePose&&deferRenderPoses&&this.cpuCullingEnabled&&eye&&c._renderOnly===true&&hasTracks&&!c.attachments?.some(Boolean)){
            s.pending={plan,time,poseTime,key,frameId:frame.id};
            if(s.poseTime!==poseTime||s.plan!==plan||s.poseClip!==clip||s.poseSource!==s.blendSample?.fromClip){s.pose=null;s.fullPose=null;}
            if(!alreadyDeferred){stats.deferredActors++;stats.deferredUnevaluated++;}
        }else{
            this.evaluate(s,c,plan,time,poseTime,key,frame);
            if(alreadyDeferred){stats.deferredResolved++;stats.deferredUnevaluated--;}
        }
    }

}
