import {splatModelMatrix} from './gaussian-splat-settings.js';
import { compose, fromEuler, quatToEuler, rotateVectorQuat, multiplyQuat, cross3, dot, normalize, worldBounds, parentLocalDelta, add3 as add, sub3 as subtract } from '../core/math.js';

const axes=[[1,0,0],[0,1,0],[0,0,1]], colors=[[1,.25,.25,1],[.28,.9,.38,1],[.3,.57,1,1]];
const yellow=[1,.86,.32,1], gridColor=[.48,.57,.63,.32], gridMajor=[.57,.67,.73,.5];
const MAX_VERTICES=16384, STRIDE=8;
export const gizmoSnapDefaults=Object.freeze({snapPosition:1,snapRotation:15,snapScale:.1});
const origin=m=>[m[12],m[13],m[14]];
const direction=(m,v)=>[m[0]*v[0]+m[4]*v[1]+m[8]*v[2],m[1]*v[0]+m[5]*v[1]+m[9]*v[2],m[2]*v[0]+m[6]*v[1]+m[10]*v[2]];
// TRS orientation is independent of scale; authored matrices have no such contract.
function orientation(e){
    let q=[0,0,0,1];for(;e;e=e.parent){if(e.transform.matrixOverride)return null;q=multiplyQuat(fromEuler(e.transform.rotation),q);}return q;
}
const inverseQuat=q=>[-q[0],-q[1],-q[2],q[3]];
const finite=v=>v.every(n=>Number.isFinite(Math.fround(n)));
function dragTarget(actant){
    const t=actant.transform;return {actant,parent:actant.parent?.transform.update().slice(),world:origin(t.update()),position:Array.from(t.position),rotation:Array.from(t.rotation),scale:Array.from(t.scale)};
}
export { parentLocalDelta } from '../core/math.js';
function clip(m,p){return [0,1,2,3].map(i=>m[i]*p[0]+m[4+i]*p[1]+m[8+i]*p[2]+m[12+i]);}
const planes=[p=>p[3]+p[0],p=>p[3]-p[0],p=>p[3]+p[1],p=>p[3]-p[1],p=>p[2],p=>p[3]-p[2],p=>p[3]-1e-6];
const screen=(p,w,h)=>[(p[0]/p[3]+1)*w*.5,(1-p[1]/p[3])*h*.5,p[2]/p[3]];
// Transform the ray to mesh-local space: distance parameter remains in world units.
export function meshRayDistance(m,mesh,eye,ray){
    const o=parentLocalDelta(m,eye.map((v,i)=>v-m[12+i])),d=parentLocalDelta(m,ray);if(!o||!d)return Infinity;
    if(mesh.solidBox){let lo=-Infinity,hi=Infinity;for(let i=0;i<3;i++){if(Math.abs(d[i])<1e-12){if(Math.abs(o[i])>.5)return Infinity;continue;}const a=(-.5-o[i])/d[i],b=(.5-o[i])/d[i];lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));if(lo>hi)return Infinity;}return lo>=0?lo:hi>=0?hi:Infinity;}
    const center=mesh.boundsCenter??[0,0,0],radius=mesh.boundsRadius??mesh.radius;if(!(radius>=0))return Infinity;
    const delta=o.map((v,i)=>v-center[i]),a=dot(d,d),b=dot(delta,d),disc=b*b-a*(dot(delta,delta)-radius*radius);
    if(disc<0||a<=0)return Infinity;const near=(-b-Math.sqrt(disc))/a,far=(-b+Math.sqrt(disc))/a;return near>=0?near:far>=0?far:Infinity;
}
export function projectPoint(vp,p,w,h){const q=clip(vp,p);return q[3]>1e-6&&q[2]>=0&&q[2]<=q[3]?screen(q,w,h):null;}
// Clip in homogeneous coordinates before dividing by W (including near plane).
export function projectSegment(vp,a,b,w,h){
    a=clip(vp,a);b=clip(vp,b);let lo=0,hi=1;
    for(const f of planes){const u=f(a),v=f(b);if(u<0&&v<0)return null;if(u<0)lo=Math.max(lo,u/(u-v));else if(v<0)hi=Math.min(hi,u/(u-v));if(lo>hi)return null;}
    const at=t=>screen(a.map((v,i)=>v+(b[i]-v)*t),w,h);
    return [at(lo),at(hi)];
}
// Use the same rendered camera basis for selection and dragging.
function rayAt(r,x,y,w,h){
    const v=r.view,nx=(2*x/w-1)/r.proj[0],ny=(1-2*y/h)/r.proj[5];
    return normalize([v[0]*nx+v[1]*ny-v[2],v[4]*nx+v[5]*ny-v[6],v[8]*nx+v[9]*ny-v[10]]);
}
function axisParameter(eye,ray,center,axis){
    const c=dot(axis,ray),denom=1-c*c;if(denom<.002)return null;
    const w=subtract(eye,center);return (dot(axis,w)-c*dot(ray,w))/denom;
}
function planePoint(eye,ray,center,normal){
    const denom=dot(ray,normal);if(Math.abs(denom)<.035)return null;
    const t=dot(subtract(center,eye),normal)/denom;return t>0?add(eye,ray,t):null;
}
function insidePolygon(x,y,points){
    let sign=0;for(let i=0;i<points.length;i++){
        const a=points[i],b=points[(i+1)%points.length],d=(b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0]);
        if(Math.abs(d)<1e-5)continue;const next=Math.sign(d);if(sign&&next!==sign)return false;sign=next;
    }return sign!==0;
}
function closest(x,y,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/l)):0;return Math.hypot(x-a[0]-dx*t,y-a[1]-dy*t);}
function* hierarchy(root,filter){if(!root)return;const stack=[root];while(stack.length){const e=stack.pop();if(e.destroyed||!e.active||filter&&!filter(e))continue;yield e;for(const c of e.children)stack.push(c);}}
const shader=`
@group(0) @binding(0) var sceneDepth: texture_depth_2d;
struct VertexOut { @builtin(position) pos:vec4f, @location(0) color:vec4f, @location(1) uv:vec2f, @location(2) @interpolate(flat) depthTest:f32 };
@vertex fn vs(@location(0) p:vec4f, @location(1) color:vec4f)->VertexOut {
 var o:VertexOut; o.pos=vec4f(p.xyz,1); o.color=color; o.uv=p.xy*vec2f(.5,-.5)+vec2f(.5); o.depthTest=p.w; return o;
}
@fragment fn fs(i:VertexOut)->@location(0) vec4f {
 if(i.depthTest>.5){let dim=vec2i(textureDimensions(sceneDepth));let p=clamp(vec2i(i.uv*vec2f(dim)),vec2i(0),dim-vec2i(1));if(i.pos.z>textureLoad(sceneDepth,p,0)+.00005){discard;}}
 return i.color;
}`;
// Optional authoring/debug layer. No world entities, no new game cameras, no HDR contamination.
export class Gizmos {
    static async create(renderer){
        if(renderer.disposed||renderer.gizmos)throw Error('Gizmos already attached or renderer unavailable');
        const g=new Gizmos(renderer),d=renderer.device,m=d.createShaderModule({label:'Gizmo overlay',code:shader});
        g.pipeline=await d.createRenderPipelineAsync({label:'Gizmo overlay',layout:'auto',vertex:{module:m,entryPoint:'vs',buffers:[{arrayStride:32,attributes:[{shaderLocation:0,offset:0,format:'float32x4'},{shaderLocation:1,offset:16,format:'float32x4'}]}]},fragment:{module:m,entryPoint:'fs',targets:[{format:renderer.format,blend:{color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}}}]},primitive:{topology:'triangle-list'}});
        if(renderer.disposed||renderer.gizmos)throw Error('Gizmo attachment cancelled');
        renderer.gizmos=g;return g;
    }
    constructor(renderer){
        this.renderer=renderer;this.enabled=true;this.grid=true;this.icons=true;this.cursorVisible=true;this.mode='translate';this.space='world';this.root=null;this.cursor=null;this.selected=null;this.editTarget=null;this.editGroup=null;this.selectionGroup=null;this.pivot='center';this.hover=null;this.drag=null;Object.assign(this,gizmoSnapDefaults);
        this.data=new Float32Array(MAX_VERTICES*STRIDE);this.count=0;this.handles=[];this.targets=[];this.stats={draws:0,vertices:0,uploadedBytes:0,bufferBytes:0};
    }
    setSelection(actant,group=null,editTarget=null,editGroup=null){if(this.selected!==actant||this.selectionGroup!==group||this.editTarget!==editTarget||this.editGroup!==editGroup){this.cancel();this.selected=actant;this.editTarget=editTarget;this.editGroup=editGroup;this.selectionGroup=group;this.hover=null;this.handles.length=0;}}
    setMode(mode){if(!['translate','rotate','scale'].includes(mode))throw Error('Invalid gizmo mode');this.cancel();this.mode=mode;this.hover=null;}
    setSpace(space){if(!['world','local'].includes(space))throw Error('Invalid gizmo space');this.cancel();this.space=space;this.hover=null;}
    setPivot(pivot){if(!['center','active'].includes(pivot))throw Error('Invalid gizmo pivot');this.cancel();this.pivot=pivot;this.hover=null;}
    vertex(p,color,depth){if(this.count>=MAX_VERTICES)return;this.data.set([p[0]*2/this.w-1,1-p[1]*2/this.h,Math.max(0,Math.min(1,p[2])),depth?1:0,...color],this.count++*STRIDE);}
    line(a,b,color,width=1,depth=false){
        if(!a||!b||this.count+6>MAX_VERTICES)return;const dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy);if(l<.001)return;
        const ox=-dy/l*width*.5,oy=dx/l*width*.5,A=[a[0]+ox,a[1]+oy,a[2]],B=[a[0]-ox,a[1]-oy,a[2]],C=[b[0]+ox,b[1]+oy,b[2]],D=[b[0]-ox,b[1]-oy,b[2]];
        for(const p of [A,B,C,C,B,D])this.vertex(p,color,depth);
    }
    worldLine(a,b,color,width=1,depth=false){const s=projectSegment(this.vp,a,b,this.w,this.h);if(s)this.line(...s,color,width,depth);return s;}
    screenCircle(p,r,color,width=1,n=20){for(let i=0;i<n;i++){const a=i*2*Math.PI/n,b=(i+1)*2*Math.PI/n;this.line([p[0]+Math.cos(a)*r,p[1]+Math.sin(a)*r,p[2]],[p[0]+Math.cos(b)*r,p[1]+Math.sin(b)*r,p[2]],color,width);}}
    drawGrid(eye){
        const view=this.renderer.view,forward=[-view[2],-view[6],-view[10]];
        const distance=Math.max(1,Math.min(500,forward[1]*eye[1]<-.01?-eye[1]/forward[1]:20));
        const step=1,n=24;
        const [ox,,oz]=this.renderer.world?.origin??[0,0,0];
        const x=Math.floor((eye[0]+forward[0]*distance+ox)/step)*step,z=Math.floor((eye[2]+forward[2]*distance+oz)/step)*step;
        for(let i=-n;i<=n;i++){
            const a=x+i*step,b=z+i*step;
            this.worldLine([a-ox,.002,z-n*step-oz],[a-ox,.002,z+n*step-oz],Math.abs(a)<step*.01?colors[2]:Math.round(a/step)%5===0?gridMajor:gridColor,1,true);
            this.worldLine([x-n*step-ox,.002,b-oz],[x+n*step-ox,.002,b-oz],Math.abs(b)<step*.01?colors[0]:Math.round(b/step)%5===0?gridMajor:gridColor,1,true);
        }
    }
    drawIcon(e,p){
        const c=e.getComponent('camera'),l=e.getComponent('light');if(!c?.enabled&&!l?.enabled)return false;
        if(e===this.selected)return true; // The AABB replaces the selected icon.
        const color=c?.enabled?[.55,.8,1,1]:[1,.83,.4,1];
        if(c?.enabled){
            const x=p[0],y=p[1],z=p[2],q=(dx,dy)=>[x+dx,y+dy,z];
            const box=[q(-9,-6),q(5,-6),q(5,6),q(-9,6)];for(let i=0;i<4;i++)this.line(box[i],box[(i+1)%4],color,1.6);
            this.line(q(5,-3),q(12,-8),color,1.6);this.line(q(12,-8),q(12,8),color,1.6);this.line(q(12,8),q(5,3),color,1.6);
        }else{
            this.screenCircle(p,6,color,1.6,12);for(let i=0;i<8;i++){const a=i*Math.PI/4;this.line([p[0]+Math.cos(a)*9,p[1]+Math.sin(a)*9,p[2]],[p[0]+Math.cos(a)*13,p[1]+Math.sin(a)*13,p[2]],color,1.5);}
        }
        return true;
    }
    selectionBounds(entities,{framing=false}={}){
        const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];
        for(const e of entities){
            let found=false;
            // A selected model/group includes its active render descendants, in world axes.
            for(const child of hierarchy(e,this.renderer.renderFilter)){
                if(child===this.cursor)continue;
                const render=child.getComponent('render'),mesh=render?.enabled?render.mesh:null;
                const splat=child.getComponent('gaussianSplat'),asset=splat?.enabled?this.renderer.splats?.assets.get(splat.asset):null,splatBounds=framing?(asset?.framingBounds??asset?.bounds):asset?.bounds;
                let meshBounds=mesh?.bounds;
                if(mesh&&!meshBounds){const radius=mesh.solidBox ? .5 : mesh.boundsRadius??mesh.radius,center=mesh.boundsCenter??[0,0,0];
                    if(Number.isFinite(radius)&&radius>=0)meshBounds={low:center.map(v=>v-radius),high:center.map(v=>v+radius)};
                }
                for(const bounds of [meshBounds,splatBounds]){if(!bounds)continue;
                    const world=child.transform.update(),b=worldBounds(bounds,bounds===splatBounds?splatModelMatrix(world,splat.sourceAxes):world);if(!b.low.every(Number.isFinite)||!b.high.every(Number.isFinite))continue;found=true;
                    for(let i=0;i<3;i++){low[i]=Math.min(low[i],b.low[i]);high[i]=Math.max(high[i],b.high[i]);}
                }
            }
            // Non-rendering actants have no mesh AABB: show a small world-space marker.
            if(!found){
                const p=origin(e.transform.update());for(let i=0;i<3;i++){low[i]=Math.min(low[i],p[i]-.25);high[i]=Math.max(high[i],p[i]+.25);}
            }
        }
        return {low,high};
    }
    drawSelection(e,bounds){
        if(!this.selectionGroup&&(!e.active||e===this.cursor))return;
        const {low,high}=bounds??this.selectionBounds(this.selectionGroup??[e]);
        const vertices=Array.from({length:8},(_,i)=>axes.map((_,j)=>(i&(1<<j))?high[j]:low[j]));
        const color=[1,.74,.25,.9];
        for(let i=0;i<8;i++)for(let j=0;j<3;j++)if(!(i&(1<<j)))this.worldLine(vertices[i],vertices[i|(1<<j)],color,1.25);
    }
    drawHandles(e,bounds){
        const group=this.selectionGroup,t=e.transform;
        if(group?group.some(node=>node.destroyed||node.transform.matrixOverride):t.matrixOverride||e.destroyed||!e.active)return;
        const q=group&&this.space==='local'?(this.drag?.group?this.drag.orientation:orientation(e)):null;
        if(group&&this.space==='local'&&!q)return;
        const center=group?(this.drag?.group&&this.mode!=='translate'?this.drag.center:this.pivot==='active'?origin(t.update()):bounds.low.map((v,i)=>(v+bounds.high[i])*.5)):origin(t.update()),p=projectPoint(this.vp,center,this.w,this.h);if(!p)return;
        // Constant apparent size at the selected depth, using the actual projection.
        const clipW=clip(this.vp,center)[3],size=82*2*clipW/(this.h*Math.abs(this.renderer.proj[5]));if(!Number.isFinite(size)||size<=0)return;
        const parent=group?null:e.parent?.transform.update(),basis=[];
        for(let i=0;i<3;i++){
            let axis=axes[i],axisLocal=axis;
            if(group){if(q)axis=axisLocal=rotateVectorQuat(q,axis);}
            else if(this.mode==='rotate'){
                // Rz*Ry*Rx: the selected Euler degree of freedom uses its prefix.
                const r=t.rotation,prefix=compose([0,0,0],[0,i===0?r[1]:0,i<2?r[2]:0],[1,1,1]);
                axisLocal=normalize(direction(prefix,axis));axis=normalize(parent?direction(parent,axisLocal):axisLocal);
            }else if(this.space==='local'||this.mode==='scale'){
                const local=compose([0,0,0],t.rotation,[1,1,1]);axis=direction(local,axis);if(parent)axis=direction(parent,axis);axis=normalize(axis);
            }
            if(Math.hypot(...axis)<.9)continue;basis[i]=axis;
            const color=this.drag?.axisIndex===i||this.hover?.axisIndex===i?yellow:colors[i];
            if(this.mode==='rotate'){
                const u=normalize(cross3(axisLocal,Math.abs(axisLocal[1])>.9?axes[0]:axes[1])),v=cross3(axisLocal,u),n=48;
                const wu=parent?direction(parent,u):u,wv=parent?direction(parent,v):v,scale=size*.85/Math.max(Math.hypot(...wu),Math.hypot(...wv));
                if(!Number.isFinite(scale))continue;
                const ring=a=>add(add(center,wu,Math.cos(a)*scale),wv,Math.sin(a)*scale);
                for(let j=0;j<n;j++){
                    const seg=this.worldLine(ring(j*2*Math.PI/n),ring((j+1)*2*Math.PI/n),color,2.2);
                    if(seg)this.handles.push({axisIndex:i,axis,axisLocal,center,a:seg[0],b:seg[1],unit:2*Math.PI/n,mode:this.mode});
                }
            }else{
                const end=projectPoint(this.vp,add(center,axis,size),this.w,this.h);if(!end)continue;
                const dx=end[0]-p[0],dy=end[1]-p[1],len=Math.hypot(dx,dy);if(len<12)continue;
                const ux=dx/len,uy=dy/len,start=[p[0]+ux*10,p[1]+uy*10,p[2]];this.line(start,end,color,3);
                if(this.mode==='translate'){for(const sign of [-1,1])this.line(end,[end[0]-ux*12+sign*uy*5,end[1]-uy*12-sign*ux*5,end[2]],color,3);}
                else{const q=(x,y)=>[end[0]+x,end[1]+y,end[2]];const sq=[q(-4,-4),q(4,-4),q(4,4),q(-4,4)];for(let j=0;j<4;j++)this.line(sq[j],sq[(j+1)%4],color,3);}
                this.handles.push({axisIndex:i,axis,center,size,a:start,b:end,dx,dy,unit:this.mode==='scale'?1:size,mode:this.mode});
            }
        }
        if(this.mode==='translate')for(let i=0;i<3;i++){
            const u=basis[(i+1)%3],v=basis[(i+2)%3];if(!u||!v)continue;
            const normal=normalize(cross3(u,v));if(Math.hypot(...normal)<.9)continue;
            const points=[[.23,.23],[.45,.23],[.45,.45],[.23,.45]].map(([a,b])=>projectPoint(this.vp,add(add(center,u,a*size),v,b*size),this.w,this.h));
            if(points.some(q=>!q))continue;
            const area=Math.abs(points.reduce((a,q,j)=>a+q[0]*points[(j+1)%4][1]-q[1]*points[(j+1)%4][0],0));if(area<40)continue;
            const axisIndex=i+3,color=this.hover?.axisIndex===axisIndex||this.drag?.axisIndex===axisIndex?yellow:colors[i];
            if(this.count+6<=MAX_VERTICES)for(const j of [0,1,2,0,2,3])this.vertex(points[j],[...color.slice(0,3),.23],false);
            for(let j=0;j<4;j++)this.line(points[j],points[(j+1)%4],color,1.5);
            this.handles.push({axisIndex,center,normal,u,v,points,mode:'translate'});
        }
        if(this.mode==='scale'){
            const points=[[-6,-6],[6,-6],[6,6],[-6,6]].map(([x,y])=>[p[0]+x,p[1]+y,p[2]]),color=this.hover?.axisIndex===-1||this.drag?.axisIndex===-1?yellow:[.9,.9,.9,1];
            if(this.count+6<=MAX_VERTICES)for(const j of [0,1,2,0,2,3])this.vertex(points[j],color,false);
            this.handles.push({axisIndex:-1,center,points,mode:'scale',uniform:true});
        }
    }
    build(){
        this.count=0;this.handles.length=0;this.targets.length=0;
        const r=this.renderer;this.w=r.canvas.clientWidth;this.h=r.canvas.clientHeight;this.vp=r.vp;
        if(!this.enabled||!this.w||!this.h)return;
        if(this.grid)this.drawGrid(r.cameraF.subarray(16,19));
        const cursorVisible=this.icons&&this.cursorVisible;
        if(cursorVisible&&this.cursor?.active&&!this.cursor.destroyed){
            const p=projectPoint(this.vp,origin(this.cursor.transform.update()),this.w,this.h);
            if(p){const q=(x,y)=>[p[0]+x,p[1]+y,p[2]],color=[1,.35,.18,1];this.screenCircle(p,10,color,2,24);this.line(q(-15,0),q(15,0),[1,1,1,1],1.5);this.line(q(0,-15),q(0,15),[1,1,1,1],1.5);this.targets.push({actant:this.cursor,p,radius:15});}
        }
        if(this.icons)for(const e of hierarchy(this.root,this.renderer.renderFilter)){
            if(this.count+2400>=MAX_VERTICES)break;
            const m=e.transform.update(),p=projectPoint(this.vp,origin(m),this.w,this.h);if(p&&this.drawIcon(e,p))this.targets.push({actant:e,p,radius:15});
        }
        if(this.selected&&!this.selected.destroyed&&(this.selected!==this.cursor||cursorVisible)){const bounds=this.selectionGroup?this.selectionBounds(this.selectionGroup):null;this.drawSelection(this.selected,bounds);this.drawHandles(this.editTarget??this.selected,bounds);}
    }
    hit(x,y){
        if(!this.enabled||this.selected===this.cursor&&(!this.icons||!this.cursorVisible))return null;let best=null,distance=8;
        for(const h of this.handles){
            if(h.points){if(insidePolygon(x,y,h.points)&&distance>2){best=h;distance=2;}continue;}
            const d=closest(x,y,h.a,h.b);if(d<distance){distance=d;best=h;}
        }return best;
    }
    pick(x,y){
        if(!this.enabled||!this.vp||!this.w||!this.h)return null;
        let best=null,depth=Infinity;if(this.icons)for(const t of this.targets)if((t.actant!==this.cursor||this.cursorVisible)&&(!this.pickFilter||this.pickFilter(t.actant))&&(!this.renderer.renderFilter||this.renderer.renderFilter(t.actant))&&Math.hypot(x-t.p[0],y-t.p[1])<=t.radius&&t.p[2]<depth){best=t.actant;depth=t.p[2];}
        // Deliberate overlay icon priority; mesh selection uses local shape bounds.
        if(best)return best;
        const r=this.renderer,eye=Array.from(r.cameraF.subarray(16,19)),ray=rayAt(r,x,y,this.w,this.h);let nearest=Infinity;
        for(const e of hierarchy(this.root,this.renderer.renderFilter)){
            if(this.pickFilter&&!this.pickFilter(e))continue;
            const c=e.getComponent('render'),mesh=c?.mesh;if(!c?.enabled||!mesh)continue;
            const d=meshRayDistance(e.transform.update(),mesh,eye,ray);
            if(d<nearest&&projectPoint(this.vp,add(eye,ray,d),this.w,this.h)){nearest=d;best=e;}
        }
        return best;
    }
    begin(x,y){
        const h=this.hit(x,y),e=this.editTarget??this.selected,group=this.editGroup??this.selectionGroup;if(!h||!e)return false;
        const entities=group??[e];if(entities.some(node=>node.destroyed||node.transform.matrixOverride))return false;
        const targets=entities.map(dragTarget),r=this.renderer,eye=Array.from(r.cameraF.subarray(16,19)),ray=rayAt(r,x,y,this.w,this.h);
        const d={...h,...targets[0],x,y,eye,group:group?targets:null};
        if(group){
            d.orientation=this.space==='local'?orientation(e):null;
            d.parent=null; // Gesture is solved in the shared world basis, not the primary local space.
            for(const target of targets){
                if(!parentLocalDelta(target.parent,[1,0,0]))return false;
                if(h.mode==='rotate'){const q=orientation(target.actant.parent);if(!q)return false;target.axisLocal=rotateVectorQuat(inverseQuat(q),h.axis);}
                if(h.mode==='scale'&&!h.uniform)target.axes=axes.map(axis=>normalize(direction(target.actant.transform.update(),axis)));
            }
        }
        const parent=d.parent;
        if(h.uniform){this.drag=d;return true;}
        if(h.normal){
            d.planeStart=planePoint(eye,ray,h.center,h.normal);if(!d.planeStart||!parentLocalDelta(parent,h.u)||!parentLocalDelta(parent,h.v))return false;
        }else{
            d.dx=h.dx??h.b[0]-h.a[0];d.dy=h.dy??h.b[1]-h.a[1];d.l=d.dx*d.dx+d.dy*d.dy;if(d.l<1)return false;
            if(h.mode==='translate'){d.localAxis=parentLocalDelta(parent,h.axis);if(!d.localAxis)return false;}
            if(h.mode==='rotate'){
                const o=parentLocalDelta(parent,subtract(eye,h.center)),v=parentLocalDelta(parent,ray);
                d.rotateStart=o&&v?planePoint(o,normalize(v),[0,0,0],h.axisLocal):null;
                if(d.rotateStart)d.rotateStart=normalize(d.rotateStart);d.angle=0;d.lastAngle=0;
            }else d.axisStart=axisParameter(eye,ray,h.center,h.axis);
        }
        this.drag=d;return true;
    }
    move(x,y,snap=false){
        if(!this.drag){this.hover=this.hit(x,y);return false;}
        const d=this.drag,t=d.actant.transform;if(d.group?d.group.some(target=>target.actant.destroyed||target.actant.transform.matrixOverride):d.actant.destroyed||t.matrixOverride){this.cancel();return false;}
        const ray=rayAt(this.renderer,x,y,this.w,this.h);
        if(d.normal){
            const p=planePoint(d.eye,ray,d.center,d.normal);if(!p)return false;let delta=subtract(p,d.planeStart);
            if(snap){const uv=dot(d.u,d.v),denom=1-uv*uv;if(denom<1e-6)return false;const a=(dot(delta,d.u)-uv*dot(delta,d.v))/denom,b=(dot(delta,d.v)-uv*dot(delta,d.u))/denom;const step=this.snapPosition;delta=add(d.u.map(v=>v*Math.round(a/step)*step),d.v,Math.round(b/step)*step);}
            if(d.group)return this.moveGroup(d,delta);
            const local=parentLocalDelta(d.parent,delta);if(!local)return false;const v=add(d.position,local);if(!finite(v))return false;t.setPosition(...v);return true;
        }
        let delta=d.uniform?((x-d.x)-(y-d.y))/100:((x-d.x)*d.dx+(y-d.y)*d.dy)/d.l*d.unit;
        if(d.mode==='rotate'&&d.rotateStart){
            const o=parentLocalDelta(d.parent,subtract(d.eye,d.center)),v=parentLocalDelta(d.parent,ray),p=o&&v?planePoint(o,normalize(v),[0,0,0],d.axisLocal):null;
            if(!p)return false;const n=normalize(p),angle=Math.atan2(dot(d.axisLocal,cross3(d.rotateStart,n)),dot(d.rotateStart,n));let step=angle-d.lastAngle;if(step>Math.PI)step-=2*Math.PI;if(step<-Math.PI)step+=2*Math.PI;d.angle+=step;d.lastAngle=angle;delta=d.angle;
        }else if(!d.uniform&&d.axisStart!==null&&d.axisStart!==undefined){
            const parameter=axisParameter(d.eye,ray,d.center,d.axis);if(parameter!==null)delta=(parameter-d.axisStart)/(d.mode==='scale'?d.size:1);
        }
        if(snap){const step=d.mode==='rotate'?this.snapRotation*Math.PI/180:d.mode==='scale'?this.snapScale:this.snapPosition;delta=Math.round(delta/step)*step;}
        if(!Number.isFinite(delta))return false;
        if(d.group)return this.moveGroup(d,d.mode==='translate'?d.axis.map(v=>v*delta):delta);
        const v=d.mode==='translate'?add(d.position,d.localAxis,delta):d.mode==='rotate'?d.rotation.slice():d.scale.slice();
        if(d.mode==='rotate')v[d.axisIndex]+=delta;
        else if(d.mode==='scale'){const k=Math.max(.001,1+delta);if(d.uniform)for(let i=0;i<3;i++)v[i]*=k;else v[d.axisIndex]*=k;}
        if(!finite(v))return false;
        if(d.mode==='translate')t.setPosition(...v);else if(d.mode==='rotate')t.setRotation(...v);else t.setScale(...v);
        return true;
    }
    moveGroup(d,delta){
        const rotate=d.mode==='rotate',scale=d.mode==='scale',k=scale?Math.max(.001,1+delta):1;
        const quaternion=axis=>[...axis.map(v=>v*Math.sin(delta*.5)),Math.cos(delta*.5)];
        const q=rotate?quaternion(d.axis):null;
        // Compute every result before mutating anything. Keep local TRS (never bake shear).
        const values=[];
        for(const target of d.group){
            const offset=subtract(target.world,d.center);let worldDelta=delta,rotation=target.rotation,dimensions=target.scale;
            if(rotate){worldDelta=subtract(rotateVectorQuat(q,offset),offset);if(delta!==0)rotation=quatToEuler(multiplyQuat(quaternion(target.axisLocal),fromEuler(rotation)));}
            if(scale){worldDelta=d.uniform?offset.map(v=>v*(k-1)):d.axis.map(v=>v*dot(offset,d.axis)*(k-1));dimensions=dimensions.map((v,i)=>v*(d.uniform?k:Math.sqrt(Math.max(0,1+(k*k-1)*Math.min(1,dot(target.axes[i],d.axis)**2)))));}
            const local=parentLocalDelta(target.parent,worldDelta);if(!local)return false;
            const position=add(target.position,local);if(![position,rotation,dimensions].every(finite))return false;
            values.push({position,rotation,dimensions});
        }
        for(let i=0;i<values.length;i++){const {position,rotation,dimensions}=values[i];d.group[i].actant.transform.setPosition(...position).setRotation(...rotation).setScale(...dimensions);}
        return true;
    }
    end(){const active=!!this.drag;this.drag=null;return active;}
    cancel(){const d=this.drag;this.drag=null;if(!d)return false;for(const target of d.group??[d])if(!target.actant.destroyed&&!target.actant.transform.matrixOverride)target.actant.transform.setPosition(...target.position).setRotation(...target.rotation).setScale(...target.scale);return true;}
    encode(encoder,output){
        this.stats.draws=this.stats.vertices=this.stats.uploadedBytes=0;if(!this.enabled){this.handles.length=this.targets.length=0;return;}
        this.build();if(!this.count)return;const r=this.renderer,d=r.device,bytes=this.count*32;
        if(!this.buffer||bytes>this.stats.bufferBytes){const size=Math.min(MAX_VERTICES*32,Math.max(4096,2**Math.ceil(Math.log2(bytes))));const next=r.resources.buffer('Gizmo overlay vertices',size,GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST);r.resources.release(this.buffer);this.buffer=next;this.stats.bufferBytes=size;}
        if(this.depthView!==r.depthView){this.group=d.createBindGroup({layout:this.pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:r.depthView}]});this.depthView=r.depthView;}
        d.queue.writeBuffer(this.buffer,0,this.data.subarray(0,this.count*STRIDE));
        const pass=encoder.beginRenderPass({label:'Gizmo overlay',colorAttachments:[{view:output,loadOp:'load',storeOp:'store'}]});pass.setPipeline(this.pipeline);pass.setBindGroup(0,this.group);pass.setVertexBuffer(0,this.buffer);pass.draw(this.count);pass.end();
        Object.assign(this.stats,{draws:1,vertices:this.count,uploadedBytes:bytes});
    }
    dispose(){this.cancel();this.renderer.resources.release(this.buffer);this.buffer=null;this.group=null;this.depthView=null;this.pipeline=null;this.enabled=false;this.stats.bufferBytes=0;this.selected=this.editTarget=this.editGroup=this.root=this.cursor=this.selectionGroup=this.pickFilter=null;this.handles.length=this.targets.length=0;if(this.renderer.gizmos===this)this.renderer.gizmos=null;}
}
