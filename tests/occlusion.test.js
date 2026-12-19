import test from 'node:test';
import assert from 'node:assert/strict';
import { pyramidLayout, OcclusionManager } from '../src/renderer/occlusion.js';
import { Resources } from '../src/gpu/resources.js';
import { perspective } from '../src/core/math.js';

// Independent CPU reference for the conservative max-depth reduction. This
// deliberately lives only in tests; runtime visibility remains on the GPU.
function referencePyramid(w,h,pixels){
    const l=pyramidLayout(w,h), mips=[];
    for(let i=0;i<l.levels.length;i++){
        const [cw,ch]=l.levels[i], out=new Float32Array(cw*ch);
        for(let y=0;y<ch;y++)for(let x=0;x<cw;x++){
            let z=0;
            for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++){
                const px=x*2+dx,py=y*2+dy;
                if(i===0)z=Math.max(z,px>=w||py>=h?1:pixels[py*w+px]);
                else {const [pw,ph]=l.levels[i-1];z=Math.max(z,mips[i-1][Math.min(py,ph-1)*pw+Math.min(px,pw-1)]);}
            }
            out[y*cw+x]=z;
        }
        mips.push(out);
    }
    return {l,mips};
}
function hiddenRect(w,h,p,lo,hi,nearest,bias=.0002){
    const a=lo.map((v,i)=>Math.max(0,Math.floor(v*[w,h][i])-1));
    const b=hi.map((v,i)=>Math.min([w,h][i]-1,Math.ceil(v*[w,h][i])+1));
    if(a.some((v,i)=>v>b[i]))return false;
    const level=Math.min(p.l.levels.length-1,Math.max(0,Math.ceil(Math.log2(Math.max(...b.map((v,i)=>v-a[i]+1))))-2));
    const scale=2*2**level, [mw,mh]=p.l.levels[level];
    let far=0;
    for(let y=Math.floor(a[1]/scale);y<=Math.floor(b[1]/scale);y++)for(let x=Math.floor(a[0]/scale);x<=Math.floor(b[0]/scale);x++){
        assert.ok(x>=0&&x<mw&&y>=0&&y<mh);far=Math.max(far,p.mips[level][y*mw+x]);
    }
    return nearest>far+bias;
}
function project(m,p,r){
    const lo=[Infinity,Infinity],hi=[-Infinity,-Infinity];let nearest=1;
    for(let j=0;j<8;j++){
        const q=p.map((v,i)=>v+((j>>i)&1?1:-1)*r);
        const c=[0,1,2,3].map(i=>m[i]*q[0]+m[i+4]*q[1]+m[i+8]*q[2]+m[i+12]);
        if(c[3]<=.00001||c[2]<=.00001)return null;
        const uv=[.5+c[0]/c[3]*.5,.5-c[1]/c[3]*.5];
        for(let i=0;i<2;i++){lo[i]=Math.min(lo[i],uv[i]);hi[i]=Math.max(hi[i],uv[i]);}
        nearest=Math.min(nearest,c[2]/c[3]);
    }
    return {lo,hi,nearest};
}
test('Hi-Z layout: half-resolution, odd dimensions, 1x1, exact bytes',()=>{
    assert.deepEqual(pyramidLayout(1,1),{width:1,height:1,levels:[[1,1]],bytes:4});
    assert.deepEqual(pyramidLayout(9,5),{width:8,height:4,levels:[[8,4],[4,2],[2,1],[1,1]],bytes:172});
    const p=pyramidLayout(1920,1080);assert.equal(p.width,1024);assert.equal(p.height,1024);assert.equal(p.bytes,5592404);
    assert.throws(()=>pyramidLayout(0,4));
});
test('maximum-depth pyramid preserves holes, odd edges and far padding',()=>{
    const data=new Float32Array(9*5).fill(.2);data[2*9+2]=1;
    const {mips}=referencePyramid(9,5,data);
    assert.equal(mips[0][1*8+1],1);assert.equal(mips[0][4],1);assert.equal(mips.at(-1)[0],1);
});
test('occlusion reference rejects hidden bounds but preserves front, holes, depth bias and off-screen',()=>{
    const w=128,h=128,data=new Float32Array(w*h).fill(.5),p=referencePyramid(w,h,data);
    assert.ok(hiddenRect(w,h,p,[.45,.45],[.55,.55],.75));
    assert.ok(!hiddenRect(w,h,p,[.45,.45],[.55,.55],.4));
    assert.ok(!hiddenRect(w,h,p,[.45,.45],[.55,.55],.5001));
    assert.ok(!hiddenRect(w,h,p,[1.2,.45],[1.4,.55],.75));
    data[64*w+64]=1;const hole=referencePyramid(w,h,data);
    assert.ok(!hiddenRect(w,h,hole,[.45,.45],[.55,.55],.75));
});
test('projected bounding cube stays conservative near camera and encloses sphere samples',()=>{
    const m=perspective(Math.PI/3,1,.1,100);
    assert.equal(project(m,[0,0,-.15],.1),null);
    assert.equal(project(m,[0,0,1],.1),null);
    const p=project(m,[1,0,-5],.5);assert.ok(p&&p.nearest>0&&p.nearest<1);
    for(let j=0;j<100;j++){
        const t=j*.618*2*Math.PI,z=j/50-1,s=Math.sqrt(Math.max(0,1-z*z));
        const q=[1+.5*s*Math.cos(t),.5*s*Math.sin(t),-5+.5*z];
        const a=project(m,q,0);assert.ok(a.nearest>=p.nearest-1e-8);for(let i=0;i<2;i++)assert.ok(a.lo[i]>=p.lo[i]-1e-8&&a.hi[i]<=p.hi[i]+1e-8);
    }
});
test('randomized reference: a visible pixel inside queried rectangle prevents rejection',()=>{
    const w=71,h=43;let seed=123;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    for(let i=0;i<100;i++){
        const x=Math.floor(rand()*w),y=Math.floor(rand()*h),x2=Math.min(w-1,x+Math.floor(rand()*30)),y2=Math.min(h-1,y+Math.floor(rand()*25));
        const data=new Float32Array(w*h).fill(.1);data[(y+Math.floor(rand()*(y2-y+1)))*w+x+Math.floor(rand()*(x2-x+1))]=1;
        assert.ok(!hiddenRect(w,h,referencePyramid(w,h,data),[x/w,y/h],[x2/w,y2/h],.9));
    }
});
test('Hi-Z resources are demand allocated, reused, resized and released when disabled',()=>{
    globalThis.GPUTextureUsage={TEXTURE_BINDING:1,STORAGE_BINDING:2};globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2};
    const resource=()=>({destroy(){this.dead=true;},createView(){return {};}});
    const device={createBuffer:resource,createTexture:resource,createBindGroup:()=>({}),queue:{writeBuffer(){}}};
    const b={occluderCount:0},r={device,resources:new Resources(device),width:128,height:96,vp:new Float32Array(16),occluderRevision:1,depth:{},depthView:{},culling:true,batches:new Map([[1,b]])};
    const o=new OcclusionManager(r),pipe={getBindGroupLayout:()=>({})};o.base=o.reduce=pipe;
    o.prepare();assert.equal(o.active,false);assert.equal(r.resources.bytes,0);
    b.occluderCount=1;r.stats={instances:1};o.prepare();assert.equal(o.active,false);assert.equal(r.resources.bytes,0);
    r.stats.instances=2;o.prepare();assert.equal(o.active,true);const old=o.texture;assert.equal(r.resources.bytes,o.layout.bytes+16);
    o.prepare();assert.equal(o.texture,old);
    const enc={beginComputePass:()=>({setPipeline(){},setBindGroup(){},dispatchWorkgroups(){},end(){}})};
    o.build(enc);assert.equal(o.valid,false);o.prepare();assert.equal(o.dirty,true);
    o.build(enc);o.submitted();o.prepare();assert.equal(o.dirty,false);assert.equal(o.stats().occlusionCached,true);
    r.vp[0]=1;o.prepare();assert.equal(o.dirty,true);o.build(enc);
    o.prepare();assert.equal(o.dirty,true);o.build(enc);o.submitted();o.prepare();assert.equal(o.dirty,false);
    r.occluderRevision++;o.prepare();assert.equal(o.dirty,true);o.build(enc);o.submitted();
    o.cache=false;o.prepare();assert.equal(o.dirty,true);o.cache=true;
    r.width=257;r.depth={};o.prepare();assert.ok(old.dead);assert.equal(r.resources.bytes,o.layout.bytes+16);
    o.enabled=false;o.prepare();assert.equal(r.resources.bytes,0);assert.equal(o.stats().hiZBytes,0);assert.equal(o.active,false);
    o.enabled=true;r.culling=false;o.prepare();assert.equal(o.active,false);assert.equal(r.resources.bytes,0);
});

test('Wind expanded sphere can be legally retained by far padding; compact bound rejects behind a solid depth field',()=>{
 const w=1920,h=899,p=referencePyramid(w,h,new Float32Array(w*h).fill(.98)),m=perspective(Math.PI/3,w/h,.1,35);
 const original=project(m,[0,-1,-10],Math.hypot(.3,2)+1),compact=project(m,[0,-.25,-10],(Math.hypot(.3,2)+1)*.25);
 assert.ok(original&&compact);assert.equal(hiddenRect(w,h,p,original.lo,original.hi,original.nearest),false);assert.equal(hiddenRect(w,h,p,compact.lo,compact.hi,compact.nearest),true);
});

import {shadowWGSL} from '../src/renderer/shaders.js';
test('Certified rigid occluders bind three resources and use their own depth pipeline, never the four-binding wind shadow pipeline',()=>{
 const pipe=n=>({getBindGroupLayout:()=>({n})}),rigid=pipe(3),shadow=pipe(4),select=pipe(4),filter=pipe(6),events=[];
 const device={createBindGroup(d){assert.equal(d.entries.length,d.layout.n);return d;}};
 const b={mesh:{vertexStride:32},instances:{},visible:{},args:{},items:[{}],occluderCount:1},r={device,resources:{},instanceStride:112,cameraBuffer:{},depthView:{},occluderPipeline:rigid,shadowPipeline:shadow,batches:new Map([[1,b]]),dispatchVisibility(){},drawBatch(){events.push('draw');}};
 const o=new OcclusionManager(r);o.selectOccluders=select;o.filter=filter;o.view={};o.uniform={};
 const groups=o.groupsFor(b);assert.equal(groups.depth.entries.length,3);assert.equal(o.groupsFor(b),groups);
 const encoder={beginRenderPass:()=>({setPipeline(p){events.push(p)},setBindGroup(i,g){assert.equal(g,groups.depth)},end(){}})};
 o.renderDepth(encoder);assert.deepEqual(events,[rigid,'draw']);
 const entry=shadowWGSL.split('@vertex fn rigid(')[1].split('@vertex fn vs(')[0];assert.match(entry,/camera\.vp\*instances\[visible\[index\]\]/);assert.doesNotMatch(entry,/windBend|shadowLOD/);
});

test('tighter mip cells reject a covered rectangle near an uncovered wall edge',()=>{
    const depth=new Float32Array(128*128).fill(1);
    for(let y=56;y<72;y++)depth.fill(.3,y*128+56,y*128+72);
    const covered=()=>hiddenRect(128,128,referencePyramid(128,128,depth),[59/128,59/128],[69/128,69/128],.6);
    assert.equal(covered(),true);
    depth[64*128+64]=1;
    assert.equal(covered(),false);
});
