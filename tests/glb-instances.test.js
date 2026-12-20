import {expectedMorphRobot} from '../editor/public/audits/morph-audit.js';
import {expectedBlendRobot} from '../editor/public/audits/animation-blending-audit.js';
import {referenceSkin,skinPaletteData} from '../src/renderer/skinning.js';
import {referenceMorph} from '../src/renderer/morph.js';
import {maxVertexError} from '../editor/public/audits/animated-glb-audit.js';
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {parseGLB,loadGLB} from '../src/assets/glb.js';import {World} from '../src/core/world.js';import {AnimationSystem} from '../src/animation/animator.js';import {Resources} from '../src/gpu/resources.js';import {SkinningManager} from '../src/renderer/skinning.js';import {Renderer} from '../src/renderer/renderer.js';
const bytes=await readFile(new URL('../editor/public/audits/assets/morph-robot.glb',import.meta.url));
async function setup(input=bytes,configure=()=>{}){globalThis.GPUBufferUsage={STORAGE:1,COPY_SRC:2,COPY_DST:4,INDEX:8,VERTEX:16,INDIRECT:32};const device={limits:{maxStorageBufferBindingSize:1e7,maxBufferSize:1e7,maxComputeWorkgroupsPerDimension:65535},createBuffer:({size})=>({size,destroy(){}}),queue:{writeBuffer(b,offset,data){if(offset===0)b.data=data.slice();},async onSubmittedWorkDone(){}},createBindGroup:x=>x,createComputePipelineAsync:async()=>({getBindGroupLayout:()=>({})})};const world=new World(),r={world,device,resources:new Resources(device),animation:new AnimationSystem(world),nextId:1,meshes:new Set(),materials:new Set(),batches:new Map(),casterRevision:0,occluderRevision:0,compute:{getBindGroupLayout:()=>({})},lod:{release(){},renderGroup(){}},shadows:{releaseBatch(){},resetBatch(){}},occlusion:{resetBatch(){}},releaseBatch:Renderer.prototype.releaseBatch,rebuild:Renderer.prototype.rebuild,revision:-1,createMaterial(o){const m={...o,id:this.nextId++,alphaMode:o.alphaMode.toLowerCase(),buffer:this.resources.buffer('material',64,4)};this.materials.add(m);return m;}};const s=r.skinning=new SkinningManager(r);await s.init(async()=>({}));const engine={world,renderer:r,createActant:n=>world.createActant(n)};configure(r);const source=await loadGLB(engine,input);const frame=(dt=0)=>{r.animation.update(dt);s.prune();const changed=s.resolveShared();if(changed||r.revision!==world.revision)Renderer.prototype.rebuild.call(r);s.prepare();s.render({beginComputePass(){return {setPipeline(){},setBindGroup(){},dispatchWorkgroups(){},end(){}};}});};const cleanup=()=>{frame();assert.equal(s.assets.size,0);assert.equal(s.meshes.size,0);assert.equal(s.slots.size,0);assert.equal(r.materials.size,0);assert.equal(r.resources.bytes,0);assert.equal(world.actants.size,1);};return {r,s,source,world,frame,cleanup,engine};}
const pause=m=>{m.playAnimation(1,{playing:false,seek:.25});for(const a of m.animators)a.updateComponent('animator',{updateHz:60});};
test('GLB instances share asset, materials, skeleton and deformation; independent transforms and final owner release',async()=>{const {r,s,source,world,frame,cleanup}=await setup();const clones=Array.from({length:100},(_,i)=>source.instantiate({name:'clone '+i,compact:true}));const asset=source.meshes[0].skinAsset,mat=source.materials[0];for(const [i,m] of [source,...clones].entries()){m.root.transform.setPosition(i,0,0);pause(m);assert.equal(m.meshes[0].skinAsset,asset);assert.equal(m.materials[0],mat);}frame();assert.equal(s.assets.size,1);assert.equal(s.slots.size,1);assert.equal(r.batches.size,1);assert.equal([...r.batches.values()][0].items.length,101);assert.deepEqual([...world.query('render')].map(c=>c.actant.transform.update()[12]),Array.from({length:101},(_,i)=>i));const buffer=source.meshes[0].vertex;source.destroy();frame();assert.equal(s.assets.size,1);assert.equal(s.slots.size,1);assert.equal(clones[0].meshes[0].vertex,buffer);const extra=clones[0].instantiate();pause(extra);frame();assert.equal(s.slots.size,1);for(const m of [...clones,extra])m.destroy();cleanup();});
test('GLB instances isolate manual morph and playback then merge on reset',async()=>{const {s,source,frame,cleanup}=await setup();const other=source.instantiate(),independent=source.instantiate({sharePose:false});for(const m of [source,other,independent])pause(m);frame();const node=source.morphs[0].node;assert.equal(source.meshes[0].vertex,other.meshes[0].vertex);assert.notEqual(source.meshes[0].vertex,independent.meshes[0].vertex);other.setMorphWeights(node,[.9,.1]);frame();assert.equal(s.slots.size,2);assert.deepEqual([...source.getMorphWeights(node)],[.25,.75]);assert.notEqual(other.meshes[0].vertex,source.meshes[0].vertex);other.resetMorphWeights(node);frame();assert.equal(s.slots.size,1);other.playAnimation(1,{playing:false,seek:.5});frame();assert.equal(s.slots.size,2);pause(other);frame();assert.equal(s.slots.size,1);for(const m of [other,source,independent])m.destroy();cleanup();});
test('compact instances retain rendered transforms and remove unused skeleton entities',async()=>{const {source,world,frame,cleanup}=await setup();const size=world.actants.size;const full=source.instantiate();const fullSize=world.actants.size-size;const compact=source.instantiate({compact:true});const compactSize=world.actants.size-size-fullSize;assert.ok(compactSize<fullSize);assert.equal(compact.animators.length,full.animators.length);assert.equal(compact.meshes.length,full.meshes.length);frame();source.destroy();full.destroy();compact.destroy();cleanup();});
test('failed clone construction rolls back its entities and leaves original assets alive',async()=>{const {s,source,world,frame,cleanup}=await setup();const before=world.actants.size,original=s.createMesh;s.createMesh=()=>{throw Error('simulated failure');};assert.throws(()=>source.instantiate(),/simulated failure/);s.createMesh=original;assert.equal(world.actants.size,before);assert.equal(s.assets.size,1);assert.equal(s.meshes.size,1);frame();source.destroy();cleanup();});

test('imported compact GLB derives a shared exact plan for an unused animated joint',async()=>{const a=parseGLB(bytes),j=a.json,id=j.nodes.length;j.nodes.push({name:'Auxiliary',translation:[0,2,0]});j.nodes[1].children.push(id);j.skins[0].joints.push(id);delete j.skins[0].inverseBindMatrices;j.animations[1].channels.push({sampler:0,target:{node:id,path:'rotation'}});const raw=Buffer.from(JSON.stringify(j)),n=Math.ceil(raw.length/4)*4,b=Math.ceil(a.bin.length/4)*4,out=Buffer.alloc(28+n+b);[0x46546c67,2,out.length,n,0x4e4f534a].forEach((v,i)=>out.writeUInt32LE(v,i*4));out.fill(32,20,20+n);raw.copy(out,20);out.writeUInt32LE(b,20+n);out.writeUInt32LE(0x004e4942,24+n);out.set(a.bin,28+n);const {r,s,source,world,cleanup}=await setup(out);const clones=[source.instantiate({compact:true}),source.instantiate({compact:true})],camera=world.createActant();for(const m of [source,...clones]){m.root.transform.setPosition(0,0,100);pause(m);}const c=clones[0].animators[0].getComponent('animator');assert.equal(c._skinJointPlan.jointCount,8);assert.equal(c._skinJointPlan,clones[1].animators[0].getComponent('animator')._skinJointPlan);r.animation.update(0,camera);assert.equal(r.animation.stats.skeletalLODActors,2);assert.equal(r.animation.getRenderPose(clones[0].animators[0]),r.animation.getRenderPose(clones[1].animators[0]));assert.equal(r.animation.getPose(clones[0].animators[0]).bonesEvaluated,r.animation.getPose(source.animators[0]).bonesEvaluated);const m=s.createMesh(source.meshes[0].skinAsset,clones[0].animators[0],clones[0].meshes[0].morphState,{sharePose:false});assert.equal(c._skinJointPlan,null);assert.equal(r.animation.getRenderPose(clones[0].animators[0]),r.animation.getPose(clones[0].animators[0]));s.releaseMesh(m);camera.destroy();for(const m of [source,...clones])m.destroy();cleanup();});

test('original imported animator and full clone opt into deferred visual sampling without compact hierarchy',async()=>{const {source,r,world,cleanup}=await setup();const clone=source.instantiate();const camera=world.createActant();for(const m of [source,clone])assert.equal(m.animators[0].getComponent('animator')._renderOnly,true);r.animation.update(.1,camera,{deferRenderPoses:true});assert.equal(r.animation.stats.deferredActors,2);assert.ok(r.animation.getPose(source.animators[0]));assert.equal(r.animation.stats.deferredUnevaluated,1);source.destroy();clone.destroy();camera.destroy();cleanup();});

 test('GLB crossfade blends actual uploaded compact palette and morph data, shares slots and releases all resources',async()=>{const {source,s,frame,cleanup}=await setup();const clone=source.instantiate({compact:true}),node=source.morphs[0].node;for(const m of [source,clone]){m.playAnimation(1,{loop:false});m.animators[0].updateComponent('animator',{updateHz:60});}frame();for(const m of [source,clone])m.playAnimation(2,{loop:false,seek:.25,fade:.5});frame(.25);assert.equal(s.slots.size,1);const mesh=source.meshes[0],a=mesh.skinAsset,slot=s.resolveMesh(mesh),morphed=referenceMorph(a.vertex.data,{...a.morph,vertexCount:a.vertexCount,data:a.morphBuffer.data},slot.morphWeights.data);assert.deepEqual([...source.getMorphWeights(node)],[.375,.625]);assert.ok(maxVertexError(referenceSkin(morphed,a.influence.data,slot.palette.data),expectedBlendRobot([.375,.625]))<1e-5);clone.setMorphWeights(node,[.2,.8]);frame();assert.equal(s.slots.size,2);clone.resetMorphWeights(node);frame();assert.equal(s.slots.size,1);frame(.25);assert.deepEqual([...source.getMorphWeights(node)],[.75,.25]);assert.equal(s.r.animation.getBlendSample(source.animators[0]),null);source.destroy();clone.destroy();cleanup();});

test('GLB graph resolves clips by name, queues a trigger through a fade, isolates clone and cleans registry',async()=>{const {source,r,s,frame,cleanup}=await setup();const {createAnimationGraph}=await import('../src/animation/state-machine.js');const graph=createAnimationGraph({initial:'idle',parameters:{moving:false,face:{type:'trigger'}},states:{idle:{clip:'Idle'},walk:{clip:'Walk',loop:false},face:{clip:'Facial',loop:false}},transitions:[{from:'idle',to:'walk',when:[{param:'moving'}],fade:.5},{from:'*',to:'face',when:[{param:'face'}],priority:10,fade:.25},{from:'face',to:'idle',exitTime:1,fade:0}]});const clone=source.instantiate({compact:true}),c=clone.createAnimationController(graph),other=source.createAnimationController(graph),node=clone.morphs[0].node;for(const m of [source,clone])m.animators[0].updateComponent('animator',{updateHz:60});frame();c.set('moving',true);frame(.25);c.trigger('face');frame(.25);assert.equal(c.state,'walk');assert.equal(other.state,'idle');assert.equal(c.get('face'),true);const mesh=clone.meshes[0],slot=s.resolveMesh(mesh),before=slot.lastPose;const verify=(time,weights,walk)=>{const a=mesh.skinAsset,o=s.resolveMesh(mesh),v=referenceMorph(a.vertex.data,{...a.morph,vertexCount:a.vertexCount,data:a.morphBuffer.data},o.morphWeights.data);assert.ok(maxVertexError(referenceSkin(v,a.influence.data,o.palette.data),expectedMorphRobot(time,weights,walk))<1e-5);};assert.deepEqual([...clone.getMorphWeights(node)],[.5,.5]);verify(.5,[.5,.5],true);frame(0);assert.equal(c.state,'face');assert.equal(c.get('face'),false);assert.deepEqual(s.resolveMesh(mesh).lastPose.palette,before.palette);assert.deepEqual([...clone.getMorphWeights(node)],[.5,.5]);verify(.5,[.5,.5],true);frame(.25);assert.deepEqual([...clone.getMorphWeights(node)],[.25,.75]);verify(.25,[.25,.75],false);assert.equal(r.animation.getBlendSample(clone.animators[0]),null);frame(.75);frame(0);assert.equal(c.state,'idle');source.playAnimation(1);assert.equal(r.animation.controllers.size,1);source.destroy();clone.destroy();assert.equal(r.animation.controllers.size,0);cleanup();});

test('GLB blend tree synchronizes clips and morphs, shares output, and restores normal playback',async()=>{const {source,r,s,frame,cleanup}=await setup();const {createBlendTree}=await import('../src/animation/blend-tree.js');const tree=createBlendTree({points:[{value:0,clip:'Walk'},{value:2,clip:'Facial'}]}),clone=source.instantiate({compact:true}),node=source.morphs[0].node;const controls=[source,clone].map(m=>{m.animators[0].updateComponent('animator',{updateHz:60});return m.createBlendTreeController(tree,{value:1,phase:.25});});frame();assert.equal(s.slots.size,1);const mesh=source.meshes[0],a=mesh.skinAsset,slot=s.resolveMesh(mesh),v=referenceMorph(a.vertex.data,{...a.morph,vertexCount:a.vertexCount,data:a.morphBuffer.data},slot.morphWeights.data);assert.deepEqual([...source.getMorphWeights(node)],[.25,.75]);assert.ok(maxVertexError(referenceSkin(v,a.influence.data,slot.palette.data),expectedBlendRobot([.25,.75]))<1e-5);controls[1].set('speed',2);frame();assert.equal(s.slots.size,2);controls[1].set('speed',1);frame();assert.equal(s.slots.size,1);source.playAnimation(1,{seek:.25,playing:false});frame();assert.equal(source.animators[0].getComponent('animator')._blendTree,null);assert.equal(r.animation.controllers.size,1);source.destroy();clone.destroy();cleanup();});

test('graph tree state crossfades to clip and back with exact handoff, morphs, shared slots, and clean release',async()=>{const {source,r,s,frame,cleanup}=await setup();const {createAnimationGraph}=await import('../src/animation/state-machine.js'),{createBlendTree}=await import('../src/animation/blend-tree.js');const tree=createBlendTree({points:[{value:0,clip:'Walk'},{value:2,clip:'Facial'}]}),graph=createAnimationGraph({initial:'move',parameters:{speed:1,face:{type:'trigger'},back:{type:'trigger'}},states:{move:{tree},face:{clip:'Facial',loop:false}},transitions:[{from:'move',to:'face',when:[{param:'face'}],fade:.5},{from:'face',to:'move',when:[{param:'back'}],fade:.5}]});const clone=source.instantiate({compact:true}),node=source.morphs[0].node,cs=[source,clone].map(m=>{m.animators[0].updateComponent('animator',{updateHz:60});return m.createAnimationController(graph);});const verify=(expected,weights)=>{const m=source.meshes[0],a=m.skinAsset,o=s.resolveMesh(m),v=referenceMorph(a.vertex.data,{...a.morph,vertexCount:a.vertexCount,data:a.morphBuffer.data},o.morphWeights.data);assert.deepEqual([...source.getMorphWeights(node)],weights);assert.ok(maxVertexError(referenceSkin(v,a.influence.data,o.palette.data),expected)<1e-5);assert.equal(s.slots.size,1);};frame(.25);verify(expectedBlendRobot([.25,.75]),[.25,.75]);for(const c of cs)c.trigger('face');frame();verify(expectedBlendRobot([.25,.75]),[.25,.75]);assert.ok(r.animation.getBlendSample(source.animators[0]).fromBlend);frame(.25);verify(expectedMorphRobot(.5,[.375,.625],false),[.375,.625]);for(const c of cs)c.trigger('back');frame(.25);assert.equal(cs[0].state,'face');verify(expectedMorphRobot(.5,[.5,.5],false),[.5,.5]);frame();assert.equal(cs[0].state,'move');verify(expectedMorphRobot(.5,[.5,.5],false),[.5,.5]);frame(.5);verify(expectedMorphRobot(.5,[.5,.5],false),[.5,.5]);source.playAnimation(1,{playing:false});frame();assert.equal(source.animators[0].getComponent('animator')._graphMotion,null);source.destroy();clone.destroy();cleanup();});

test('100 graph-controlled GLB actors keep one shared pose across tree-to-tree fade with independent parameters',async()=>{const {source,r,s,frame,cleanup}=await setup();const {createAnimationGraph}=await import('../src/animation/state-machine.js'),{createBlendTree}=await import('../src/animation/blend-tree.js');const first=createBlendTree({parameter:'speed',points:[{value:0,clip:'Idle'},{value:2,clip:'Walk'}]}),second=createBlendTree({parameter:'face',points:[{value:0,clip:'Walk'},{value:2,clip:'Facial'}]}),graph=createAnimationGraph({initial:'a',parameters:{speed:1,face:1,switch:{type:'trigger'}},states:{a:{tree:first},b:{tree:second}},transitions:[{from:'a',to:'b',when:[{param:'switch'}],fade:.5}]});const models=[source,...Array.from({length:99},()=>source.instantiate({compact:true}))],ctrls=models.map(m=>{m.animators[0].updateComponent('animator',{updateHz:60});return m.createAnimationController(graph);});frame(.25);assert.equal(s.slots.size,1);for(const c of ctrls)c.trigger('switch');frame(.25);assert.equal(s.slots.size,1);assert.equal(r.animation.stats.poseEvaluations,1);assert.equal(r.animation.stats.sharedHits,99);const blend=r.animation.getBlendSample(source.animators[0]);assert.ok(blend.fromBlend&&blend.toBlend);ctrls[0].set('face',2);frame();assert.equal(s.slots.size,2);ctrls[0].set('face',1);frame();assert.equal(s.slots.size,1);frame(.25);assert.equal(s.slots.size,1);assert.equal(r.animation.getBlendSample(source.animators[0]).fromBlend,undefined);for(const m of models)m.destroy();cleanup();});

test('2D standalone and graph sample exact analytic three-clip deformation, share and split slots',async()=>{const {source,s,frame,cleanup}=await setup();const {directionalTree,expectedDirectionalRobot}=await import('../editor/public/audits/blend-space-audit.js'),{createAnimationGraph}=await import('../src/animation/state-machine.js');const tree=directionalTree(),clone=source.instantiate({compact:true}),node=source.morphs[0].node;const models=[source,clone];for(const m of models)m.animators[0].updateComponent('animator',{updateHz:120});const cs=models.map(m=>m.createBlendTreeController(tree,{value:{x:.25,y:.25},phase:.25}));const verify=()=>{const m=source.meshes[0],a=m.skinAsset,o=s.resolveMesh(m),v=referenceMorph(a.vertex.data,{...a.morph,vertexCount:a.vertexCount,data:a.morphBuffer.data},o.morphWeights.data);assert.deepEqual([...source.getMorphWeights(node)],[.25,.625]);assert.ok(maxVertexError(referenceSkin(v,a.influence.data,o.palette.data),expectedDirectionalRobot())<1e-5);};frame();verify();assert.equal(s.slots.size,1);cs[1].set('y',1).set('x',0);frame();assert.equal(s.slots.size,2);cs[1].set('x',.25).set('y',.25);frame();assert.equal(s.slots.size,1);const graph=createAnimationGraph({initial:'move',parameters:{x:.25,y:.25,stop:{type:'trigger'}},states:{move:{tree},stop:{clip:'Facial'}},transitions:[{from:'move',to:'stop',when:[{param:'stop'}],fade:.5}]});const c=source.createAnimationController(graph);frame(.375);verify();c.trigger('stop');frame();verify();frame(.5);assert.deepEqual([...source.getMorphWeights(node)],[.5,.5]);assert.equal(c.state,'stop');source.destroy();clone.destroy();cleanup();});

test('100 graph actors share one pose during six-leaf 2D tree crossfade',async()=>{const {source,r,s,frame,cleanup}=await setup();const {directionalTree}=await import('../editor/public/audits/blend-space-audit.js'),{createAnimationGraph}=await import('../src/animation/state-machine.js');const tree=directionalTree(),graph=createAnimationGraph({initial:'a',parameters:{x:.25,y:.25,switch:{type:'trigger'}},states:{a:{tree},b:{tree}},transitions:[{from:'a',to:'b',when:[{param:'switch'}],fade:.5}]});const models=[source,...Array.from({length:99},()=>source.instantiate({compact:true}))],cs=models.map(m=>{m.animators[0].updateComponent('animator',{updateHz:120});return m.createAnimationController(graph);});frame(.375);for(const c of cs)c.trigger('switch');frame(.25);assert.equal(s.slots.size,1);assert.equal(r.animation.stats.poseEvaluations,1);assert.equal(r.animation.stats.sharedHits,99);const b=r.animation.getBlendSample(source.animators[0]);assert.ok(b.fromBlend.fromBlend&&b.toBlend.fromBlend);frame(.25);assert.equal(s.slots.size,1);for(const m of models)m.destroy();cleanup();});

test('retargeted GLB clip library shares one converted clip with existing and future clones and survives source release',async()=>{const {source,r,s,frame,cleanup}=await setup(),{retargetFixture}=await import('../editor/public/audits/retarget-audit.js'),{createAnimationGraph}=await import('../src/animation/state-machine.js');const c=retargetFixture(),old=source.instantiate({compact:true}),entry=source.addRetargetedAnimation(c);assert.equal(old.addRetargetedAnimation(c),entry);assert.equal(old.animations.at(-1).name,'RetargetedWalk');assert.equal(source.getAnimationClip(entry.index),entry.clip);const newer=old.instantiate({compact:true}),graph=createAnimationGraph({initial:'walk',states:{walk:{clip:'RetargetedWalk',seek:.25}}});for(const m of [source,old,newer]){m.createAnimationController(graph);m.animators[0].updateComponent('animator',{updateHz:60});}frame();assert.equal(r.animation.stats.poseEvaluations,1);assert.equal(s.slots.size,1);assert.equal(entry.report.mappedJoints,7);source.destroy();frame();assert.equal(s.slots.size,1);old.destroy();newer.destroy();cleanup();});

test('100 GLB actors share retargeted deformation and compact GPU palette, matching the original native animation',async()=>{const {source,r,s,frame,cleanup}=await setup(await readFile(new URL('../editor/public/audits/assets/animated-robot.glb',import.meta.url))),{retargetFixture}=await import('../editor/public/audits/retarget-audit.js'),{expectedRobot}=await import('../editor/public/audits/animated-glb-audit.js');const entry=source.addRetargetedAnimation(retargetFixture()),models=[source,...Array.from({length:99},()=>source.instantiate({compact:true}))];for(const m of models){m.playAnimation(entry.index,{seek:.25,playing:false});m.animators[0].updateComponent('animator',{updateHz:120});}frame();assert.equal(r.animation.stats.poseEvaluations,1);assert.equal(s.slots.size,1);const m=source.meshes[0],a=m.skinAsset,o=s.resolveMesh(m);assert.ok(maxVertexError(referenceSkin(a.vertex.data,a.influence.data,o.palette.data),expectedRobot(.25))<1e-5);for(const m of models)m.destroy();cleanup();});

// Actual embedded uncompressed KTX2 in a GLB, mock WebGPU allocations.
test('textured GLB imports and clones share ownership, release on final model and roll back failed imports',async()=>{
 const {TextureManager}=await import('../src/gpu/textures.js');const {json:j,bin}=parseGLB(bytes),image=Buffer.alloc(128+64);image.set([0xab,0x4b,0x54,0x58,0x20,0x32,0x30,0xbb,0x0d,0x0a,0x1a,0x0a]);
 for(const [o,v] of [[12,43],[16,1],[20,4],[24,4],[36,1],[40,1]])image.writeUInt32LE(v,o);for(const [o,v] of [[80,128],[88,64],[96,64]])image.writeBigUInt64LE(BigInt(v),o);image.fill(87,128);
 const offset=Math.ceil(bin.length/4)*4,b=Buffer.alloc(offset+image.length);b.set(bin);b.set(image,offset);const view=j.bufferViews.length;j.bufferViews.push({buffer:0,byteOffset:offset,byteLength:image.length});j.buffers[0].byteLength=b.length;j.images=[{bufferView:view,mimeType:'image/ktx2'}];j.textures=[{source:0}];j.materials[0].pbrMetallicRoughness.baseColorTexture={index:0};
 const raw=Buffer.from(JSON.stringify(j)),n=Math.ceil(raw.length/4)*4,out=Buffer.alloc(28+n+b.length);[0x46546c67,2,out.length,n,0x4e4f534a].forEach((v,i)=>out.writeUInt32LE(v,i*4));out.fill(32,20,20+n);raw.copy(out,20);out.writeUInt32LE(b.length,20+n);out.writeUInt32LE(0x004e4942,24+n);out.set(b,28+n);
 const {r,source,engine,cleanup}=await setup(out,r=>{globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2};r.device.features=new Set();r.device.limits.maxTextureDimension2D=4096;r.device.createTexture=d=>({width:d.size[0],height:d.size[1],createView(){return this;},destroy(){}});r.device.queue.writeTexture=()=>{};r.textureManager=new TextureManager(r.device,r.resources);r.loadKTX2=(data,options)=>r.textureManager.ktx2(data,options);const create=r.createMaterial;r.createMaterial=o=>Object.assign(create.call(r,o),{textures:[o.texture].filter(Boolean)});});
 const clone=source.instantiate(),other=await loadGLB(engine,out),h=source.materials[0].texture;assert.equal(h,other.materials[0].texture);assert.equal(r.textureManager.bytes,64);assert.equal(h.owners.size,2);
 source.destroy();assert.equal(h.owners.size,2);clone.destroy();assert.equal(h.owners.size,1);other.destroy();assert.equal(r.textureManager.bytes,0);assert.equal(r.textureManager.report().sourceBytes,0);cleanup();
 r.createMaterial=()=>{throw Error('material failure');};await assert.rejects(()=>loadGLB(engine,out),/material failure/);assert.equal(r.textureManager.handles.size,0);assert.equal(r.textureManager.report().sourceBytes,0);cleanup();
});

test('destroying a scene subtree releases GLB instance ownership without explicit model.destroy',async()=>{
    const {source,world,r,s,frame,cleanup}=await setup();
    const scene=world.createActant('Scene'),a=source.instantiate(),b=source.instantiate();
    scene.addChild(a.root);scene.addChild(b.root);pause(a);pause(b);
    const {createAnimationGraph}=await import('../src/animation/state-machine.js');
    a.createAnimationController(createAnimationGraph({initial:'idle',states:{idle:{clip:'Idle'}},transitions:[]}));frame();
    assert.equal(r.animation.controllers.size,1);assert.equal(s.assets.size,1);assert.equal(s.meshes.size,3);
    scene.destroy();assert.ok(a.root.destroyed&&b.root.destroyed);
    assert.equal(r.animation.controllers.size,0);
    assert.equal(s.meshes.size,1);assert.equal(s.assets.size,1);assert.equal(r.materials.size,1);
    a.destroy();b.destroy();assert.equal(s.meshes.size,1);
    source.root.destroy();source.destroy();cleanup();
});

// Measure ownership at the deletion boundary, before any prune/render can mask leaks.
test('repeated scene deletion returns skin and shared GPU allocations to baseline',async()=>{
    const {source,world,r,s,frame,cleanup}=await setup();source.root.setEnabled(false);
    const baseline={bytes:r.resources.bytes,meshes:s.meshes.size,assets:s.assets.size};const times=[],creationTimes=[];let peakBytes=baseline.bytes;
    for(let i=0;i<20;i++){
        const scene=world.createActant('Temporary scene'),creationStart=performance.now();
        for(let j=0;j<5;j++){const model=source.instantiate({sharePose:false});scene.addChild(model.root);pause(model);}
        creationTimes.push(performance.now()-creationStart);
        frame();peakBytes=Math.max(peakBytes,r.resources.bytes);const start=performance.now();scene.destroy();times.push(performance.now()-start);
        if(i===0&&process.env.XE_LIFECYCLE_METRICS)console.log('Lifecycle first deletion JSON '+JSON.stringify({baseline,peakBytes,after:{bytes:r.resources.bytes,meshes:s.meshes.size,assets:s.assets.size}}));
        // Batches are rebuilt by the next normal renderer update; instance skin meshes release immediately.
        assert.equal(s.meshes.size,baseline.meshes);assert.equal(s.assets.size,baseline.assets);frame();
    }
    times.sort((a,b)=>a-b);creationTimes.sort((a,b)=>a-b);const p=q=>times[Math.ceil(times.length*q)-1],cp=q=>creationTimes[Math.ceil(creationTimes.length*q)-1];
    if(process.env.XE_LIFECYCLE_METRICS)console.log('Lifecycle benchmark JSON '+JSON.stringify({samples:times.length,p50:p(.5),p95:p(.95),p99:p(.99),createP50:cp(.5),createP95:cp(.95),baseline,peakBytes,afterBytes:r.resources.bytes}));
    source.root.destroy();cleanup();
});

test('GLB source identities survive full and compact clones, without changing persistent GUIDs',async()=>{
    const {source,world,cleanup}=await setup();
    const {getGLBSourceIdentity,resolveGLBSourceActant}=await import('../src/assets/glb-identity.js');
    const full=source.instantiate({identity:{guid:'authored-model'}}),compact=source.instantiate({compact:true});
    const all=root=>{const out=[root];for(let i=0;i<out.length;i++)out.push(...out[i].children);return out;};
    const original=new Map(all(source.root).map(a=>[getGLBSourceIdentity(a).key,a]));
    assert.equal(original.size,all(source.root).length);
    for(const model of [full,compact])for(const a of all(model.root)){
        const id=getGLBSourceIdentity(a);assert.equal(id.rootGuid,model.root.guid);assert.ok(original.has(id.key));assert.notEqual(a.guid,original.get(id.key).guid);assert.equal(resolveGLBSourceActant(world,id),a);
    }
    assert.equal(full.root.guid,'authored-model');assert.equal(all(full.root).length,original.size);assert.ok(all(compact.root).length<original.size);
    const actor=full.animators[0],id=getGLBSourceIdentity(actor);actor.name='renamed';assert.equal(resolveGLBSourceActant(world,id),actor);
    world.root.addChild(actor);assert.equal(getGLBSourceIdentity(actor),null);assert.throws(()=>resolveGLBSourceActant(world,id),/Unknown GLB source key/);full.root.addChild(actor);
    const stale=getGLBSourceIdentity(full.root);full.destroy();assert.throws(()=>resolveGLBSourceActant(world,stale),/Unknown GLB source root/);
    source.destroy();compact.destroy();cleanup();
});

test('real Worker resolves two imported instances by source key with reversed target order and independent poses',async()=>{
    const bytes=await readFile(new URL('../editor/public/audits/assets/animated-robot.glb',import.meta.url));
    const {source,cleanup}=await setup(bytes),clone=source.instantiate({compact:true});
    const {loadGLBAnimationClips}=await import('../src/assets/glb-data.js');
    const {getAnimationRigDefinition}=await import('../src/animation/pose.js');
    const {openTestWorker}=await import('./fixtures/simulation-worker-node.js');
    const {auditWorkerGLBIdentities}=await import('../editor/public/audits/worker-scene-audit.js');
    const rig=await loadGLBAnimationClips(bytes,{strict:true}),models=[{model:source,seek:0},{model:clone,seek:.25}],{client,worker}=openTestWorker();
    try{
        const ready=await client.request('init',{moduleURL:new URL('../editor/public/audits/worker-scene-fixture.js',import.meta.url).href,startPaused:true,options:{rig:getAnimationRigDefinition(rig.skeleton,rig.clips),clipIndex:1,identityModels:models.map(({model,seek})=>({rootGuid:model.root.guid,seek})).reverse()}});
        Object.assign(client,{targets:ready.targets,poses:ready.poses});
        assert.equal(client.targets[0].source.rootGuid,clone.root.guid);
        const result=await auditWorkerGLBIdentities(client,models,rig);assert.equal(result.maxError,0);console.log('GLB source identity',JSON.stringify(result));
        assert.equal(source.meshes[0].skinAsset,clone.meshes[0].skinAsset);await client.close();
    }finally{client.dispose();await worker.terminate();clone.destroy();source.destroy();cleanup();}
});

test('authored native GLB scene expands the same shared logical blueprint in a real Worker',async()=>{
    const input=await readFile(new URL('../editor/public/audits/assets/animated-robot.glb',import.meta.url));
    const {source,r,world,cleanup}=await setup(input);
    const {getGLBSimulationDefinition}=await import('../src/assets/glb-instances.js');
    const {createHeadlessGLBTemplate}=await import('../src/assets/glb-instance-nodes.js');
    const {makeWorkerAuthoredGLBScene}=await import('../editor/public/audits/worker-scene-fixture.js');
    const {auditWorkerAuthoredGLB}=await import('../editor/public/audits/worker-scene-audit.js');
    const {openTestWorker}=await import('./fixtures/simulation-worker-node.js');
    const definition=getGLBSimulationDefinition(source),scene=makeWorkerAuthoredGLBScene();
    assert.equal(definition.rigs.length,1);assert.ok(definition.nodes.every(n=>!n.mesh&&!n.render&&!n.material));
    const before=world.actants.size,assets=r.skinning.assets.size,meshes=r.skinning.meshes.size;
    const {client,worker}=openTestWorker();
    try{
        const ready=await client.request('init',{scene,startPaused:true,options:{models:[['robot',definition]]}});
        Object.assign(client,{targets:ready.targets,poses:ready.poses,fixedHz:ready.fixedHz});
        const result=await auditWorkerAuthoredGLB(client,r,source,scene);assert.equal(result.passed,true);console.log('Authored GLB parity',JSON.stringify(result));
        assert.equal(world.actants.size,before);assert.equal(r.skinning.assets.size,assets);assert.equal(r.skinning.meshes.size,meshes);await client.close();
        const w=new World(),e={world:w,createActant:n=>w.createActant(n)};
        for(const mutate of [d=>d.nodes[1].parent=1,d=>d.nodes[1].sourceKey='root',d=>d.nodes[0].position[0]=NaN,d=>d.rigs=[],d=>d.animations[1].sourceIndex=0]){
            const invalid=structuredClone(definition);mutate(invalid);assert.throws(()=>createHeadlessGLBTemplate(e,invalid),/GLB simulation/);assert.equal(w.actants.size,1);
        }
    }finally{client.dispose();await worker.terminate();source.destroy();cleanup();}
});

test('GLB logical blueprint explicitly rejects unsupported morph assets',async()=>{
    const {source,cleanup}=await setup();const {getGLBSimulationDefinition}=await import('../src/assets/glb-instances.js');
    try{assert.throws(()=>getGLBSimulationDefinition(source),/does not support morph/);}finally{source.destroy();cleanup();}
});


test('authored Worker scene drives compact GLB presentation with exact world matrices and external poses',async()=>{
    const input=await readFile(new URL('../editor/public/audits/assets/animated-robot.glb',import.meta.url));
    const {source,r,world,frame,cleanup}=await setup(input);source.root.setEnabled(false);
    const {getGLBSimulationDefinition}=await import('../src/assets/glb-instances.js');
    const {createWorkerScenePresentation}=await import('../src/core/scene.js');
    const {makeWorkerAuthoredGLBScene}=await import('../editor/public/audits/worker-scene-fixture.js');
    const {auditWorkerAuthoredGLB,auditWorkerAuthoredPresentation}=await import('../editor/public/audits/worker-scene-audit.js');
    const {getGLBSourceIdentity}=await import('../src/assets/glb-identity.js');
    const {expectedRobot}=await import('../editor/public/audits/animated-glb-audit.js');
    const {robotIdle,robotWalk}=await import('../editor/public/audits/animation-rig.js');
    const {openTestWorker}=await import('./fixtures/simulation-worker-node.js');
    const scene=makeWorkerAuthoredGLBScene(),assets=new Map([['robot',source]]),referenceFrames=[];
    // Include nonuniform/negative and singular transforms; no matrix inversion.
    scene.entities['worker-glb-a'].scale=[0,2,-1];scene.entities['worker-glb-b'].scale=[2,.7,-1];
    const baseline={actants:world.actants.size,meshes:r.skinning.meshes.size,assets:r.skinning.assets.size};
    let client,worker,projection;
    const open=async (document,options)=>{({client,worker}=openTestWorker());const ready=await client.request('init',{scene:document,options,startPaused:true});Object.assign(client,{targets:ready.targets,poses:ready.poses,fixedHz:ready.fixedHz});};
    const close=async()=>{try{await client?.close();}finally{await worker?.terminate();client=worker=null;}};
    try{
        await open(scene,{models:[['robot',getGLBSimulationDefinition(source)]]});
        await auditWorkerAuthoredGLB(client,r,source,scene,referenceFrames);await close();
        projection=createWorkerScenePresentation(r,scene,{assets});
        assert.equal(projection.simulationOptions.models.length,1);
        assert.equal([...world.query('render')].length,0);
        await open(projection.simulationDocument,projection.simulationOptions);
        assert.throws(()=>projection.bindTargets(client.targets.map(t=>({...t,localMatrix:false})),client.poses),/target identities/);
        assert.throws(()=>projection.bindTargets(client.targets,client.poses.slice(1)),/pose layout/);
        assert.ok(client.targets.some(t=>t.localMatrix));
        const result=await auditWorkerAuthoredPresentation(client,r,projection,source,referenceFrames,(active,i,reference,state)=>{
            if(i%15===0){frame();for(const c of active){const mesh=r.skinning.resolveMesh(c.mesh);assert.ok(mesh?.lastPose);assert.deepEqual(mesh.lastPose.palette,r.skinning.poseFor(c.mesh).palette);
                const asset=mesh.skinAsset,clip=scene.entities[getGLBSourceIdentity(c.mesh.skinActor).rootGuid].model.clip;
                assert.ok(maxVertexError(referenceSkin(asset.vertex.data,asset.influence.data,mesh.palette.data),expectedRobot(i/60,clip===0?robotIdle:robotWalk))<1e-5);
            }}
            if(i===60){
                const first=active[0].actant.transform.updateSimulation().slice(),pose=r.skinning.poseFor(active[0].mesh);
                const invalid=structuredClone(state),values=new Float32Array(invalid.buffer),p=client.poses.find(p=>p.guid===client.targets.find(t=>t.source?.rootGuid==='worker-glb-b'&&t.source.key==='skin:0').guid);
                values[p.offset]=NaN;
                assert.throws(()=>projection.apply(invalid),/Invalid external skin pose/);assert.deepEqual(active[0].actant.transform.updateSimulation(),first);assert.equal(r.skinning.poseFor(active[0].mesh),pose);
                assert.throws(()=>projection.apply({...state,timing:{fixedFrame:59}}),/stale/);
            }
        });
        assert.equal(result.maxMatrixError,0);assert.equal(result.maxPoseError,0);assert.equal(result.comparedSnapshots,61);assert.equal(projection.simulationOptions,null);
        console.log('Authored GLB presentation',JSON.stringify(result));
        projection.dispose({gpuIdle:true});projection=null;frame();
        assert.equal(world.actants.size,baseline.actants);assert.equal(r.skinning.meshes.size,baseline.meshes);assert.equal(r.skinning.assets.size,baseline.assets);
    }finally{client?.dispose();await worker?.terminate();projection?.dispose({gpuIdle:true});source.destroy();cleanup();}
});

test('authored GLB morph weights and palettes cross a real worker once, drive existing skin buffers and release',async()=>{
    const {source,r,world,frame,cleanup}=await setup();source.root.setEnabled(false);
    const {getGLBSimulationDefinition}=await import('../src/assets/glb-instances.js');
    const {createWorkerScenePresentation}=await import('../src/core/scene.js');
    const {makeWorkerMorphScene}=await import('../editor/public/audits/worker-scene-fixture.js');
    const {auditWorkerAuthoredGLB,auditWorkerAuthoredPresentation}=await import('../editor/public/audits/worker-scene-audit.js');
    const {openTestWorker}=await import('./fixtures/simulation-worker-node.js');
    const {getGLBSourceIdentity}=await import('../src/assets/glb-identity.js');
    const scene=makeWorkerMorphScene(),reference=[],definition=getGLBSimulationDefinition(source,{morph:true});
    assert.equal(definition.morphs.length,1);assert.equal(definition.morphs[0].defaults.length,2);
    let client,worker,projection;
    async function open(doc,options){({client,worker}=openTestWorker());const ready=await client.request('init',{scene:doc,startPaused:true,options});Object.assign(client,ready);}
    async function close(){await client.close();await worker.terminate();client=worker=null;}
    try{
        await open(scene,{models:[['robot',definition]]});assert.equal(client.morphs.length,3);
        const headless=await auditWorkerAuthoredGLB(client,r,source,scene,reference);assert.equal(headless.maxMorphError,0);await close();
        projection=createWorkerScenePresentation(r,scene,{assets:new Map([['robot',source]]),morph:true});
        await open(projection.simulationDocument,projection.simulationOptions);
        assert.throws(()=>projection.bindTargets(client.targets,client.poses,client.morphs.slice(1)),/morph layout/);
        let samples=0,maxVertex=0,changedWeights=false,prior;
        const result=await auditWorkerAuthoredPresentation(client,r,projection,source,reference,(active,i,ref,state)=>{
            const first=active[0].mesh.morphState.output;changedWeights ||= !!prior&&first.some((v,k)=>v!==prior[k]);prior=first.slice();
            if(i%15===0){frame();for(const c of active){
                const m=r.skinning.resolveMesh(c.mesh),asset=m.skinAsset,weights=m.morphState.output,clip=scene.entities[getGLBSourceIdentity(c.mesh.skinActor).rootGuid].model.clip;
                assert.deepEqual(m.morphWeights.data,weights);
                const actual=referenceSkin(referenceMorph(asset.vertex.data,{...asset.morph,vertexCount:asset.vertexCount,data:asset.morphBuffer.data},m.morphWeights.data),asset.influence.data,m.palette.data);
                const expected=expectedMorphRobot(i/60,weights,clip===1);
                maxVertex=Math.max(maxVertex,maxVertexError(actual,expected));samples++;
            }}
            if(i===60){const invalid=structuredClone(state),entry=client.morphs.find(m=>m.rootGuid==='worker-glb-a');new Float32Array(invalid.buffer)[entry.offset]=NaN;
                const before=first.slice();assert.throws(()=>projection.apply(invalid),/Invalid external morph/);assert.deepEqual(first,before);}
        });
        assert.equal(result.maxMorphError,0);assert.equal(result.maxPoseError,0);assert.equal(samples,10);assert.ok(maxVertex<1e-5);assert.ok(changedWeights);
        console.log('Authored remote morph',JSON.stringify({headless,presentation:result,maxVertex,samples,changedWeights}));await close();
    }finally{client?.dispose();await worker?.terminate();projection?.dispose({gpuIdle:true});source.destroy();cleanup();}
});

test('consumer interpolates actual Worker GLB local poses and morph, preserves authority and snaps discontinuities',async()=>{
    const {source,r,world,frame,cleanup}=await setup();source.root.setEnabled(false);
    const {getGLBSimulationDefinition}=await import('../src/assets/glb-instances.js');
    const {createWorkerScenePresentation}=await import('../src/core/scene.js');
    const {makeWorkerMorphScene}=await import('../editor/public/audits/worker-scene-fixture.js');
    const {auditWorkerAuthoredGLB,auditWorkerPoseInterpolation}=await import('../editor/public/audits/worker-scene-audit.js');
    const {openTestWorker}=await import('./fixtures/simulation-worker-node.js');
    const {getGLBSourceIdentity}=await import('../src/assets/glb-identity.js');
    const scene=makeWorkerMorphScene(),reference=[],definition=getGLBSimulationDefinition(source,{morph:true}),assets=new Map([['robot',source]]);
    // Preserve nonuniform and reflected root transforms, without decomposition.
    scene.entities['worker-glb-a'].scale=[-1,2,.5];
    let client,worker,projection;
    async function open(doc,options,moduleURL){({client,worker}=openTestWorker());const ready=await client.request('init',{scene:doc,startPaused:true,options,moduleURL});Object.assign(client,ready);}
    async function close(){await client.close();await worker.terminate();client=worker=null;}
    try{
        await open(scene,{models:[['robot',definition]]});await auditWorkerAuthoredGLB(client,r,source,scene,reference);await close();
        // No physical presentation epoch: the exact and visual matrix blocks
        // must match bit-for-bit, including native local matrices and disabled owners.
        await open(scene,{models:[['robot',definition]],interpolatePhysics:true,interpolatePoses:true});
        for(const alpha of [.5,1]){
            const state=await client.visualSnapshot(undefined,alpha),bits=new Uint32Array(state.buffer),n=client.targets.length*17;
            assert.deepEqual(bits.slice(0,n),bits.slice(-n));assert.deepEqual(state.visualCamera,state.camera);
            await client.step();
        }
        await close();
        projection=createWorkerScenePresentation(r,scene,{assets,morph:true,interpolatePoses:true});await open(projection.simulationDocument,projection.simulationOptions);
        let maxVertexErrorObserved=0,samples=0;
        const result=await auditWorkerPoseInterpolation(client,r,projection,source,reference,(active,time)=>{
            frame();
            for(const c of active){
                const m=r.skinning.resolveMesh(c.mesh),asset=m.skinAsset,clip=scene.entities[getGLBSourceIdentity(c.mesh.skinActor).rootGuid].model.clip;
                const actual=referenceSkin(referenceMorph(asset.vertex.data,{...asset.morph,vertexCount:asset.vertexCount,data:asset.morphBuffer.data},m.morphWeights.data),asset.influence.data,m.palette.data);
                maxVertexErrorObserved=Math.max(maxVertexErrorObserved,maxVertexError(actual,expectedMorphRobot(time,m.morphState.output,clip===1)));samples++;
            }
            projection.sample(.5);frame();assert.equal(r.skinning.stats.skinDispatches,0);
        });
        assert.equal(result.visualSamples,15);assert.equal(result.interpolatedRigs,30);assert.equal(samples,10);assert.ok(maxVertexErrorObserved<1e-5);
        const state=await client.snapshot(),rig=client.poses[0],mesh=[...world.query('render')][0].mesh,prior=r.skinning.poseFor(mesh);
        const invalid=structuredClone(state);new Float32Array(invalid.buffer)[rig.localOffset+3]=NaN;
        assert.throws(()=>projection.apply(invalid),/invalid interpolation pose/);assert.equal(r.skinning.poseFor(mesh),prior);
        const conflict=structuredClone(state);new Float32Array(conflict.buffer)[rig.offset+12]+=1;
        assert.throws(()=>projection.apply(conflict),/conflicting exact/);
        assert.throws(()=>projection.sample(-.1),/fraction/);
        assert.throws(()=>projection.apply({...state,poseEpoch:state.poseEpoch-1}),/stale pose epoch/);
        console.log('Consumer GLB interpolation',JSON.stringify({...result,maxVertexErrorObserved,samples}));
        await close();projection.dispose({gpuIdle:true});projection=null;
        // Real moving scene: a trusted script rotates the authored parent;
        // never blend a rig against mismatched external matrices.
        const moving=makeWorkerMorphScene();moving.entities[moving.root].components.script={enabled:true,bindings:[{asset:'asset-00000000-0000-0000-0000-000000000102',enabled:true,attributes:{rate:2}}]};
        projection=createWorkerScenePresentation(r,moving,{assets,morph:true,interpolatePoses:true});
        await open(projection.simulationDocument,projection.simulationOptions,new URL('../editor/public/audits/worker-scene-fixture.js',import.meta.url).href);
        projection.bindTargets(client.targets,client.poses,client.morphs);
        let buffer,previous,changed=0;
        for(let i=0;i<=12;i++){
            if(i)await client.step();const state=await client.snapshot(buffer);buffer=state.buffer;projection.apply(state);
            const values=new Float32Array(buffer).slice(0,client.targets.length*17);
            if(previous&&values.some((v,k)=>v!==previous[k])){assert.equal(projection.sample(.5).interpolatedRigs,0);changed++;}previous=values;
        }
        assert.ok(changed>0);await close();projection.dispose({gpuIdle:true});projection=null;
        const cuts=makeWorkerMorphScene();cuts.entities[cuts.root].components.script={enabled:true,bindings:[{asset:'asset-00000000-0000-0000-0000-000000000101',enabled:true,attributes:{change:'pose'}}]};
        await open(cuts,{models:[['robot',definition]],interpolatePoses:true},new URL('./fixtures/worker-scene-lifecycle.js',import.meta.url).href);
        const flagFor=id=>{const target=client.targets.find(t=>t.source?.rootGuid===id&&t.source.key==='skin:0'),p=client.poses.find(p=>p.guid===target.guid);return p.localOffset+p.joints*10;};
        const flags=[];buffer=undefined;
        for(let i=0;i<=5;i++){if(i)await client.step();const state=await client.snapshot(buffer);buffer=state.buffer;flags.push(new Float32Array(buffer)[flagFor('worker-glb-a')]);}
        assert.deepEqual(flags,[0,1,0,1,0,1]);await close();
        const stepDefinition=structuredClone(definition);
        stepDefinition.rigs[0].clips[1].tracks[0].interpolation='STEP';
        stepDefinition.morphs[0].tracks.find(([i])=>i===2)[1].interpolation='STEP';
        await open(scene,{models:[['robot',stepDefinition]],interpolatePoses:true});
        await client.snapshot();await client.step();const stepState=await client.snapshot();
        assert.equal(new Float32Array(stepState.buffer)[flagFor('worker-glb-a')],0);assert.equal(new Float32Array(stepState.buffer)[flagFor('worker-glb-b')],0);
        await close();
    }finally{client?.dispose();await worker?.terminate();projection?.dispose({gpuIdle:true});source.destroy();cleanup();}
});

test('Engine-owned animated session combines producer movement/camera with consumer joint and morph interpolation',async()=>{
    const {xactoraengine}=await import('../src/engine.js'),{clockConfiguration}=await import('../src/core/clock.js');
    const {makeWorkerAnimatedSessionScene}=await import('../editor/public/audits/worker-scene-fixture.js');
    const {auditWorkerCombinedMotion,auditWorkerSession}=await import('../editor/public/audits/worker-scene-audit.js');
    const {openTestWorker}=await import('./fixtures/simulation-worker-node.js');
    const {r,source,world,cleanup,frame}=await setup();source.root.setEnabled(false);
    const mesh={},material={},assets=new Map([['robot',source],['box',mesh],['mat',material]]);r.meshes.add(mesh);r.materials.add(material);
    const engine=new xactoraengine(),threads=[],oldWorker=globalThis.Worker,oldRAF=globalThis.requestAnimationFrame,oldCancel=globalThis.cancelAnimationFrame;
    globalThis.Worker=class{constructor(){const bridge=openTestWorker();threads.push(bridge.worker);return bridge.client.worker;}};
    globalThis.requestAnimationFrame=fn=>setTimeout(()=>fn(performance.now()),8);globalThis.cancelAnimationFrame=clearTimeout;
    let pressed=false;const errors=[];
    Object.assign(engine,{world,root:world.root,renderer:r,device:r.device,simulationConfig:clockConfiguration(),presentationFPS:60,frameCount:0,canSubmitFrame:()=>true,trackFrameSubmission(){},quality:{resetSampling(){},render(){r.renderSerial++;}},onError:error=>errors.push(error),_input:{clear(){pressed=false;},captureSimulationControls(){return {focused:true,character:{x:0,z:Number(pressed),jump:false},camera:{x:0,y:0,z:0,dx:0,dy:0,wheel:0,buttons:0,locked:false,fast:false}};}}});
    r.renderSerial=0;
    try{
        const scene=makeWorkerAnimatedSessionScene();
        let vertexError=0,vertexSamples=0;
        const result=await auditWorkerCombinedMotion(engine,scene,assets,(active,time,camera,i)=>{
            if(i%3)return;
            for(const {mesh} of active){const a=mesh.skinAsset;
                const actual=referenceSkin(referenceMorph(a.vertex.data,{...a.morph,vertexCount:a.vertexCount,data:a.morphBuffer.data},mesh.morphState.output),a.influence.data,skinPaletteData(r.skinning.poseFor(mesh).palette,a.paletteLayout,new Float32Array(a.skeleton.jointCount*16)));
                // Clip identity uses the GLB root, not transient internal GUIDs.
                let owner=mesh.skinActor;while(owner&&!scene.entities[owner.guid]?.model)owner=owner.parent;
                assert.ok(owner);vertexError=Math.max(vertexError,maxVertexError(actual,expectedMorphRobot(time,mesh.morphState.output,scene.entities[owner.guid].model.clip===1)));vertexSamples++;
            }
        });assert.equal(vertexSamples,8);assert.ok(vertexError<1e-5);assert.equal(result.visualSamples,12);assert.equal(result.interpolatedRigs,24);assert.equal(result.publication.baseline,48);assert.equal(result.publication.optimized,24);assert.equal(result.publication.maxDelta,0);assert.equal(result.invalidVisualCameraRejected,true);assert.ok(result.maxPoseError<1e-5);console.log('Combined animated session',JSON.stringify({...result,vertexError,vertexSamples}));
        const live=await auditWorkerSession(engine,scene,assets,v=>{pressed=v;},{interpolatePhysics:true,interpolatePoses:true,morph:true});assert.equal(live.passed,true);assert.ok(live.combinedSamples>0);assert.deepEqual(errors,[]);console.log('Autonomous animated session',JSON.stringify(live));
    }finally{engine.stop();await Promise.all(threads.map(w=>w.terminate()));globalThis.Worker=oldWorker;globalThis.requestAnimationFrame=oldRAF;globalThis.cancelAnimationFrame=oldCancel;r.meshes.delete(mesh);r.materials.delete(material);source.destroy();cleanup();}
});

// Native descendants retain source-local matrices and model ownership. Moving a
// native child out of its root invalidates lookup, so use the identity at bind.
test('Worker hierarchy cuts still reject reparenting native GLB owners or descendants',async()=>{
    const input=await readFile(new URL('../editor/public/audits/assets/animated-robot.glb',import.meta.url));
    const {source,cleanup}=await setup(input);
    const {getGLBSimulationDefinition}=await import('../src/assets/glb-instances.js');
    const {makeWorkerAuthoredGLBScene}=await import('../editor/public/audits/worker-scene-fixture.js');
    const {openTestWorker}=await import('./fixtures/simulation-worker-node.js');
    const definition=getGLBSimulationDefinition(source);
    try{
        for(const change of ['nativeReparent','nativeRootReparent']){
            const scene=makeWorkerAuthoredGLBScene(),{client,worker}=openTestWorker();
            scene.entities[scene.root].components.script={enabled:true,bindings:[{asset:'asset-00000000-0000-0000-0000-000000000101',enabled:true,attributes:{change}}]};
            try{
                await client.request('init',{scene,startPaused:true,moduleURL:new URL('./fixtures/worker-scene-lifecycle.js',import.meta.url).href,options:{models:[['robot',definition]]}});
                await client.snapshot();await assert.rejects(client.step(),/topology changes not supported/);
                await assert.rejects(client.snapshot(),/topology changes not supported/);
                await client.close();
            }finally{client.dispose();await worker.terminate();}
        }
    }finally{source.destroy();cleanup();}
});

test('scalability fixtures have exact expanded Worker rosters and real physics/pose snapshots',async()=>{
    const {source,cleanup}=await setup();
    const {getGLBSimulationDefinition}=await import('../src/assets/glb-instances.js');
    const {makeWorkerScalabilityScene}=await import('../editor/public/audits/worker-scene-fixture.js');
    const {openTestWorker}=await import('./fixtures/simulation-worker-node.js');
    const definition=getGLBSimulationDefinition(source,{morph:true});
    const layout={modelNodes:definition.nodes.length,joints:source.animators.reduce((n,a)=>n+a.getComponent('animator').skeleton.jointCount,0),morphWeights:definition.morphs.reduce((n,m)=>n+m.defaults.length,0),clips:definition.animations.length};
    try{
        for(const count of [1000,2500,5000])for(const variant of ['static','physics','animated']){
            const workload=makeWorkerScalabilityScene(count,variant,layout);
            assert.equal(workload.status,'ready');
            const {client,worker}=openTestWorker();
            try{
                const ready=await client.request('init',{scene:workload.document,startPaused:true,options:{models:variant==='animated'?[['robot',definition]]:[],renderAssets:[['box','mesh'],['mat','material']],interpolatePhysics:true,interpolatePoses:variant==='animated'}});
                Object.assign(client,ready);assert.equal(ready.targets.length,count);
                await client.step();const state=await client.snapshot();assert.equal(state.timing.fixedFrame,1);assert.ok(state.buffer.byteLength>count*64);
                if(variant==='animated'){assert.equal(ready.poses.length,workload.animated);assert.equal(ready.morphs.length,workload.animated);}
                await client.close();
                console.log('Scalability fixture',variant,count,workload.animated,state.buffer.byteLength);
            }finally{client.dispose();await worker.terminate();}
        }
    }finally{source.destroy();cleanup();}
});
