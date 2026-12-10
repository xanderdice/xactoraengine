import { finite3, parentLocalDelta, compose } from './math.js';
import { bounds } from '../physics/spatial.js';

export const defaultFollowOffset = Object.freeze([0, 2, -5]);
export const validFollowOffset = v => finite3(v) && Array.from(v).every(n=>Number.isFinite(Math.fround(n))) && Math.hypot(...v)>1e-6;
export const cameraModes=Object.freeze(['fixed','freeFly','wasdFly','thirdPerson','firstPerson','orbit','topDown','lookAt']);
export const cameraControllerDefaults=Object.freeze({mode:'fixed',target:'',speed:6,sensitivity:.003,distance:5,height:2,lookHeight:1,collision:false,collisionRadius:.2});
const flying=mode=>mode==='freeFly'||mode==='wasdFly';
const interactive=mode=>flying(mode)||mode==='thirdPerson'||mode==='firstPerson'||mode==='orbit';
export function cameraUsesInput(camera){
    const c=camera?.active&&camera.getComponent('cameraController');
    return !!(c?.enabled&&camera.getComponent('camera')?.enabled&&interactive(c.mode));
}
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export function viewAngles(position,target){const [x,y,z]=target.map((v,i)=>v-position[i]);return {yaw:Math.atan2(x,z),pitch:Math.atan2(-y,Math.hypot(x,z))};}
export function flyAxes(yaw,pitch){return {forward:[Math.sin(yaw)*Math.cos(pitch),-Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)],right:[Math.cos(yaw),0,-Math.sin(yaw)]};}
export function flyDelta(yaw,pitch,{forward=0,right=0,up=0},distance){
    const basis=flyAxes(yaw,pitch),v=basis.forward.map((a,i)=>a*forward+basis.right[i]*right+(i===1?up:0)),n=Math.hypot(...v);return n?v.map(a=>a*distance/n):[0,0,0];
}
// All camera consumers use this same view direction. A runtime delta, rather than
// an absolute point, survives floating-origin shifts and never overwrites authored target.
export function cameraViewTarget(camera,m=camera.transform.update(),simulation=false){
    const visual=!simulation&&camera.world.ratePresentation?.cameraView(camera);
    if(visual)return visual;
    const controller=camera.getComponent('cameraController'),delta=controller?.enabled&&controller.mode!=='fixed'&&controller.viewDelta;
    if(delta&&!simulation&&camera.transform.presenting&&flying(controller.mode)){
        const n=Math.hypot(m[8],m[9],m[10]);
        if(n>1e-6){const length=Math.hypot(...delta)/n*Math.sign(camera.transform.scale[2]);return [m[12]+m[8]*length,m[13]+m[9]*length,m[14]+m[10]*length];}
    }
    return delta?[m[12]+delta[0],m[13]+delta[1],m[14]+delta[2]]:camera.getComponent('camera')?.target??[m[12]+m[8],m[13]+m[9],m[14]+m[10]];
}
export function cameraConsumesMovement(camera,input){
    const c=camera?.active&&camera.getComponent('cameraController');
    return !!(c?.enabled&&camera.getComponent('camera')?.enabled&&flying(c.mode)&&input?.focused()&&(c.mode==='freeFly'||input.pointerLocked?.()||input.mouseButtons()&2||input.touchNavigationActive?.()));
}
function setPose(camera,position,target,controller=null,presentation=null){
    const parent=camera.parent?.transform.update(),local=parentLocalDelta(parent,position.map((v,i)=>v-(parent?.[12+i]??0))),delta=target.map((v,i)=>v-position[i]);
    if(!local||!local.every(v=>Number.isFinite(Math.fround(v)))||!validFollowOffset(delta))return false;
    // Keep Transform forward consistent for other consumers (e.g. AudioListener).
    let rotation=camera.transform.rotation;
    if(controller){
        const direction=parentLocalDelta(parent,delta);if(!direction||!validFollowOffset(direction))return false;
        const {yaw,pitch}=viewAngles([0,0,0],direction);rotation=[pitch,yaw,0];
    }
    // A render-only pose never writes Transform, controller state or authored target.
    if(presentation){presentation.cameraPose(camera,compose(local,rotation,camera.transform.scale),target);return true;}
    if(controller){camera.transform.setRotation(...rotation);controller.viewDelta=delta;}
    else camera.getComponent('camera').target=target;
    camera.transform.setPosition(...local);return true;
}
// Backward-compatible 0.9.57 behavior, only when no explicit controller exists.
// It uses the same pose application; new cameras never search character components.
function legacyFollow(camera,c,presentation){
    if(c.followPlayer!==true)return false;
    let player;
    for(const character of camera.world.query('character')){if(character.playerInput!==true||character.actant.getComponent('npc')?.enabled)continue;if(player)return false;player=character;}
    if(!player)return false;
    for(let e=player.actant;e;e=e.parent)if(e===camera)return false;
    const offset=c.followOffset??defaultFollowOffset;if(!validFollowOffset(offset))return false;
    if(presentation&&!player.actant.transform.presenting&&!camera.parent?.transform.presenting)return false;
    const m=player.actant.transform.update(),target=[m[12],m[13]+(player.height??1.8)*.5,m[14]];
    return setPose(camera,target.map((v,i)=>v+offset[i]),target,null,presentation);
}
export function updateCameraController(camera,input=null,dt=0,physics=null,presentation=null){
    const c=camera?.active&&camera.getComponent('camera');if(!c?.enabled)return false;
    const controller=camera.getComponent('cameraController');
    const reset=()=>{if(controller&&!presentation){delete controller.viewDelta;delete controller.controlState;}return false;};
    if(camera.transform.matrixOverride||camera.getComponent('rigidbody')?.enabled||camera.getComponent('character')?.enabled)return reset();
    if(!controller)return legacyFollow(camera,c,presentation);
    const mode=controller.mode??'fixed';
    if(!controller.enabled||mode==='fixed'||!cameraModes.includes(mode))return reset();
    if(presentation&&flying(mode))return false;
    if(!presentation&&controller.controlState?.mode!==mode)delete controller.controlState;
    const cfg={...cameraControllerDefaults,...controller},m=camera.transform.update(),eye=Array.from(m.slice(12,15));
    const controls=(interactive(mode)&&!presentation?input?.readCameraControls():null)??{x:0,y:0,z:0,dx:0,dy:0,wheel:0,buttons:0,fast:false};
    const look=!!(controls.locked||controls.touchLook||controls.buttons&(mode==='freeFly'?3:2));
    const sensitivity=cfg.sensitivity;
    if(flying(mode)){
        if(mode==='wasdFly'&&!(controls.buttons&2)&&!controls.touchActive&&!controls.locked)return false;
        if((!look||!controls.dx&&!controls.dy)&&!controls.x&&!controls.y&&!controls.z)return false;
        const a=viewAngles(eye,cameraViewTarget(camera,m));
        const yaw=a.yaw+(look?controls.dx*sensitivity:0),pitch=clamp(a.pitch+(look?controls.dy*sensitivity:0),-1.54,1.54);
        const magnitude=controls.touchMove?Math.min(1,Math.hypot(controls.x,controls.z)):1;
        const delta=flyDelta(yaw,pitch,{right:controls.x,up:controls.y,forward:controls.z},cfg.speed*magnitude*(controls.fast?3:1)*clamp(dt,0,.05));
        const pos=eye.map((v,i)=>v+delta[i]),forward=flyAxes(yaw,pitch).forward;
        return setPose(camera,pos,pos.map((v,i)=>v+forward[i]),controller);
    }
    const target=camera.world.guids.get(cfg.target);
    if(!target?.active)return reset();
    for(let e=target;e;e=e.parent)if(e===camera)return reset();
    if(presentation&&!target.transform.presenting&&!camera.parent?.transform.presenting)return false;
    const tm=target.transform.update(),base=Array.from(tm.slice(12,15));
    const focus=[base[0],base[1]+cfg.lookHeight,base[2]],targetYaw=Math.atan2(tm[8],tm[10]);
    let pos,point=focus;
    if(mode==='lookAt')pos=eye;
    else if(mode==='topDown')pos=[base[0],base[1]+cfg.height+cfg.distance,base[2]];
    else{
        let state=controller.controlState;
        if(state?.mode!==mode||state.target!==cfg.target){
            if(presentation)return false;
            state=controller.controlState={mode,target:cfg.target,yaw:0,pitch:0,zoom:1};
            if(mode==='orbit'){
                const a=viewAngles(eye,focus);state.yaw=Math.hypot(eye[0]-focus[0],eye[2]-focus[2])>1e-6?a.yaw:targetYaw;
                state.pitch=Math.hypot(...eye.map((v,i)=>v-focus[i]))>1e-6?clamp(a.pitch,-1.54,1.54):.3;
            }
        }
        if(!presentation&&look){state.yaw+=controls.dx*sensitivity;state.pitch=clamp(state.pitch+controls.dy*sensitivity,-1.54,1.54);}
        if(mode==='firstPerson'){
            pos=[base[0],base[1]+cfg.height,base[2]];
            const forward=flyAxes(targetYaw+state.yaw,state.pitch).forward;point=pos.map((v,i)=>v+forward[i]);
        }else if(mode==='thirdPerson'){
            const forward=flyAxes(targetYaw+state.yaw,state.pitch).forward;
            pos=[base[0]-forward[0]*cfg.distance,base[1]+cfg.height-forward[1]*cfg.distance,base[2]-forward[2]*cfg.distance];
        }else{
            if(!presentation&&controls.wheel)state.zoom=clamp(state.zoom*Math.exp(clamp(controls.wheel,-1000,1000)*.001),.1,10);
            const forward=flyAxes(state.yaw,state.pitch).forward;pos=focus.map((v,i)=>v-forward[i]*cfg.distance*state.zoom);
        }
    }
    if(cfg.collision&&physics&&(mode==='thirdPerson'||mode==='orbit')){
        const delta=pos.map((v,i)=>v-focus[i]),distance=Math.hypot(...delta),state=controller.controlState;
        if(distance>1e-6){
            let limit=distance;
            const stream=physics.streaming;
            if(stream.enabled){
                // Missing physics tiles are not certified empty. Restrict the boom
                // to a resident swept AABB, independent of visual streaming/LOD.
                const half=[cfg.collisionRadius,cfg.collisionRadius,cfg.collisionRadius];
                const ready=f=>stream.ready(bounds(focus,half,delta.map(v=>v*f)));
                if(!ready(1)){
                    if(!ready(0))return false;
                    let lo=0,hi=1;
                    for(let i=0;i<12;i++){const mid=(lo+hi)*.5;if(ready(mid))lo=mid;else hi=mid;}
                    limit=distance*lo;
                }
            }
            const hit=physics.sphereCast(focus,cfg.collisionRadius,delta,{maxDistance:limit,filter:actant=>{
                for(let e=actant;e;e=e.parent)if(e===target||e===camera)return false;
                return true;
            }});
            if(hit)limit=Math.min(limit,Math.max(0,hit.distance-.01));
            // No valid boom when its origin overlaps geometry or an unknown tile.
            // Keep the last pose rather than fabricate a position inside the wall.
            if(limit<=1e-5){if(!presentation)state.collisionDistance=0;return false;}
            // Retract immediately; recover smoothly after moving/unloaded obstacles.
            // Recompute the safe limit at every fixed update. A visual solve may
            // retract further, but must not advance the authoritative recovery.
            const previous=state.collisionDistance;
            const length=previous!==undefined&&limit>previous?Math.min(limit,previous+(limit-previous)*(-Math.expm1(-12*clamp(dt,0,.05)))):limit;
            const resolved=limit-length<.001?limit:length;
            if(!presentation)state.collisionDistance=resolved<distance?resolved:undefined;
            if(resolved<=1e-5)return false;
            pos=focus.map((v,i)=>v+delta[i]*resolved/distance);
        }
    }else if(!presentation&&controller.controlState)delete controller.controlState.collisionDistance;
    return setPose(camera,pos,point,controller,presentation);
}
// Historical API retained for existing callers; one implementation.
export const updateCameraFollow=updateCameraController;
