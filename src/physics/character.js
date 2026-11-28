import {capsuleDistance} from './casts.js';
import {add3 as add,dot} from '../core/math.js';
export const CollisionFlags=Object.freeze({SIDES:1,ABOVE:2,BELOW:4});
export function characterConfig(c){
    const radius=c.radius??.35,height=c.height??1.8,skin=c.skin??.02,stepHeight=c.stepHeight??.28,slopeLimit=c.slopeLimit??45,snap=c.groundSnap??.12;
    if(![radius,height,skin,stepHeight,slopeLimit,snap].every(Number.isFinite)||radius<=0||height<2*radius||skin<0||skin>=radius||stepHeight<0||stepHeight>=height||slopeLimit<0||slopeLimit>=90||snap<0)throw Error('Invalid character dimensions/configuration');
    return {radius,height,segment:height/2-radius,skin,stepHeight,snap,floor:Math.cos(slopeLimit*Math.PI/180)};
}
export function stepCharacter(physics,c,dt){
    const cfg=characterConfig(c),e=c.entity,t=e.transform;
    const offset=cfg.height/2,p0=[t.position[0],t.position[1]+offset,t.position[2]],v=c.verticalVelocity??0;
    let vy=v+physics.gravity[1]*(c.gravityScale??1)*dt;
    if(c.jumpRequested&&c.grounded)vy=c.jumpSpeed??5;
    c.jumpRequested=false;
    const input=c.moveInput??[0,0],length=Math.hypot(...input),speed=c.speed??4,scale=speed*dt/Math.max(1,length),horizontal=[input[0]*scale,0,input[1]*scale];
    const cast=(p,d)=>physics.castCharacter(c,cfg,p,d);
    // Recover modest overlap caused by teleporting or edits, not arbitrary deep intersections.
    let p=p0;for(let i=0;i<4;i++){const h=physics.characterOverlap(c,cfg,p);if(!h)break;p=add(p,h.normal,Math.min(cfg.radius,cfg.skin-h.distance+1e-5));}
    let flags=0,grounded=false,groundNormal=null,stepped=false;
    function classify(h){if(h.normal[1]>=cfg.floor){flags|=CollisionFlags.BELOW;grounded=true;groundNormal=h.normal;}else if(h.normal[1]<-.5)flags|=CollisionFlags.ABOVE;else flags|=CollisionFlags.SIDES;}
    function slide(start,delta,allowStep){let pos=start,remain=delta;
        for(let i=0;i<4&&Math.hypot(...remain)>1e-7;i++){
            const h=cast(pos,remain);if(!h){pos=add(pos,remain);break;}
            const before=pos;pos=add(pos,remain,Math.max(0,h.fraction-1e-6));
            if(allowStep&&cfg.stepHeight>0&&h.normal[1]<cfg.floor&&h.normal[1]>-.5){
                const up=[0,cfg.stepHeight+cfg.skin,0],raised=add(before,up);
                if(!cast(before,up)&&!cast(raised,remain)){
                    const forward=add(raised,remain),down=[0,-(cfg.stepHeight+cfg.skin+cfg.snap),0],land=cast(forward,down);
                    if(land&&land.normal[1]>0.05){stepped=true;flags|=CollisionFlags.BELOW;grounded=true;groundNormal=land.normal;return add(forward,down,Math.max(0,land.fraction-1e-6));}
                }
            }
            classify(h);remain=remain.map(v=>v*(1-h.fraction));
            let normal=h.normal;if(h.normal[1]>0&&h.normal[1]<cfg.floor&&Math.abs(delta[1])<1e-8){const n=Math.hypot(normal[0],normal[2]);if(n>1e-6)normal=[normal[0]/n,0,normal[2]/n];}
            const inward=dot(remain,normal);if(inward<0)remain=add(remain,normal,-inward);else break;
        }return pos;}
    p=slide(p,horizontal,c.grounded&&vy<=0);
    // Only vertical travel here; ground snap avoids losing contact on a small descent.
    if(!stepped){grounded=false;groundNormal=null;flags&=~CollisionFlags.BELOW;
    p=slide(p,[0,vy*dt,0],false);}
    if(vy<=0&&!grounded&&c.grounded&&cfg.snap>0){const down=[0,-cfg.snap,0],h=cast(p,down);if(h&&h.normal[1]>=cfg.floor){p=add(p,down,Math.max(0,h.fraction-1e-6));classify(h);}}
    if(grounded&&vy<0||flags&CollisionFlags.ABOVE&&vy>0)vy=0;
    c.verticalVelocity=vy;c.grounded=grounded;c.groundNormal=groundNormal;c.collisionFlags=flags;
    t.setPosition(p[0],p[1]-offset,p[2]);c.velocity=[(p[0]-p0[0])/dt,(p[1]-p0[1])/dt,(p[2]-p0[2])/dt];
    physics.trackTriggers(c,p,[cfg.radius,cfg.height/2,cfg.radius],s=>capsuleDistance(p,cfg.radius,cfg.segment,s).distance<=0);
}
