import {robotSkeleton,robotSkinGeometry} from './animation-rig.js';
import {createAnimationClip,samplePose} from '../../../src/animation/pose.js';
import {packSkin,referenceSkin} from '../../../src/renderer/skinning.js';
import {maxVertexError,reflectFixture} from './animated-glb-audit.js';
import {expectedMorphRobot} from './morph-audit.js';
// Independent oracle: at the midpoint of Walk(.25) -> Facial(.5), local
// limb angles and hip bob are half their authored Walk key values.
const q=a=>[Math.sin(a/2),0,0,Math.cos(a/2)];
const midpoint=createAnimationClip(robotSkeleton,{duration:1,tracks:[{joint:'hips',path:'translation',times:[0],values:[0,.87,0]},...['leftArm','rightArm','leftLeg','rightLeg'].map((joint,i)=>({joint,path:'rotation',times:[0],values:q(.275*[1,-1,-1,1][i])}))]});
export function expectedBlendRobot(weights){const f=robotSkinGeometry(),v=f.geometry.vertices.slice();v[0]+=.2*weights[0];v[4]+=.25*weights[0];v[9]+=.4*weights[1];const skinWeights=Float32Array.from(f.weights,w=>Math.round(w*255)/255);for(let i=0;i<skinWeights.length;i+=4)skinWeights[i]=1-skinWeights[i+1]-skinWeights[i+2]-skinWeights[i+3];return reflectFixture(referenceSkin(v,packSkin(f.geometry,f.joints,skinWeights,robotSkeleton).data,samplePose(robotSkeleton,midpoint).palette));}
export async function auditAnimationBlending(engine,camera){const r=engine.renderer,s=r.skinning,anim=engine.animation,baseline=s.assets.size,meshBaseline=s.meshes.size;let model,result;try{
 model=await engine.loadGLB(new URL('../../../editor/public/audits/assets/morph-robot.glb',import.meta.url),{strict:true});model.root.transform.setPosition(0,100000,0);const mesh=model.meshes[0],node=model.morphs[0].node,actor=model.animators[0];actor.updateComponent('animator',{updateHz:60});for(const c of engine.world.query('render'))if(c.mesh===mesh)c.castShadows=false;
 model.playAnimation(1,{loop:false});anim.update(0,camera);r.render(camera);const startError=maxVertexError(await s.readMesh(mesh),expectedMorphRobot(0,[0,1],true));
 model.playAnimation(2,{loop:false,seek:.25,fade:.5});anim.update(.25,camera);r.render(camera);const blend=anim.getBlendSample(actor),midWeights=Array.from(model.getMorphWeights(node)),midError=maxVertexError(await s.readMesh(mesh),expectedBlendRobot([.375,.625]));if(blend?.weight!==.5||midWeights.some((w,i)=>Math.abs(w-[.375,.625][i])>1e-6))throw Error('Blend clock/morph mismatch');
 r.render(camera);const unchangedDispatches=s.stats.skinDispatches;if(unchangedDispatches!==0)throw Error('Unchanged blended pose dispatched');
 model.setMorphWeights(node,[.2,.8]);r.render(camera);const manualError=maxVertexError(await s.readMesh(mesh),expectedBlendRobot([.2,.8]));model.resetMorphWeights(node);r.render(camera);const resetError=maxVertexError(await s.readMesh(mesh),expectedBlendRobot([.375,.625]));
 anim.update(.25,camera);r.render(camera);const endError=maxVertexError(await s.readMesh(mesh),expectedMorphRobot(.75,[.75,.25],false));if(anim.getBlendSample(actor)!==null)throw Error('Blend source retained after completion');const maxError=Math.max(startError,midError,manualError,resetError,endError);if(maxError>1e-5)throw Error(`Blend GPU mismatch: ${maxError}`);
 result={duration:.5,midWeight:blend.weight,midWeights,startError,midError,manualError,resetError,endError,maxError,unchangedDispatches,sourceReleased:true};
 }finally{model?.destroy();anim.update(0,camera);r.render(camera);}if(s.assets.size!==baseline||s.meshes.size!==meshBaseline)throw Error('Blend asset leak');return {...result,released:true};}
