import {boxGeometry} from '../../../src/renderer/geometry.js';
import {samplePose} from '../../../src/animation/pose.js';
import {createSkeleton,createAnimationClip} from '../../../src/animation/pose.js';
export const robotJoints=[{name:'hips',translation:[0,.85,0]},{name:'torso',parent:0,translation:[0,.15,0]},{name:'head',parent:1,translation:[0,.65,0]},{name:'leftArm',parent:1,translation:[-.33,.43,0]},{name:'rightArm',parent:1,translation:[.33,.43,0]},{name:'leftLeg',parent:0,translation:[-.14,0,0]},{name:'rightLeg',parent:0,translation:[.14,0,0]}];
export const robotSkeleton=createSkeleton(robotJoints);
const q=x=>[Math.sin(x/2),0,0,Math.cos(x/2)];
const swing=(joint,sign)=>({joint,path:'rotation',times:[0,.25,.5,.75,1],values:[0,.55*sign,0,-.55*sign,0].flatMap(q)});
export const robotWalkTracks=[swing('leftArm',1),swing('rightArm',-1),swing('leftLeg',-1),swing('rightLeg',1),{joint:'hips',path:'translation',times:[0,.25,.5,.75,1],values:[0,.85,0,0,.89,0,0,.85,0,0,.89,0,0,.85,0]}];
export const robotWalk=createAnimationClip(robotSkeleton,{name:'Walk',duration:1,tracks:robotWalkTracks});
export const robotIdleTracks=[{joint:'torso',path:'rotation',times:[0,1,2],values:[0,.045,0].flatMap(q)}];
export const robotIdle=createAnimationClip(robotSkeleton,{name:'Idle',duration:2,tracks:robotIdleTracks});
// A single skinned mesh for the entire robot; shoulder/hip edge vertices blend two bones.
export function robotSkinGeometry(){const shapes=[[[0,0,0],[.35,.22,.23]],[[0,.28,0],[.48,.55,.26]],[[0,.13,0],[.31,.31,.31]],[[0,-.23,0],[.17,.48,.19]],[[0,-.23,0],[.17,.48,.19]],[[0,-.39,0],[.21,.78,.22]],[[0,-.39,0],[.21,.78,.22]]],base=boxGeometry(),bind=samplePose(robotSkeleton).model,vertices=[],indices=[],joints=[],weights=[];
 for(let i=0;i<shapes.length;i++){const [pos,scale]=shapes[i],offset=vertices.length/8;for(let j=0;j<base.vertices.length;j+=8){const p=base.vertices,n=p[j+4],blend=i>=3&&p[j+1]>.49?.35:0;vertices.push(p[j]*scale[0]+pos[0]+bind[i*16+12],p[j+1]*scale[1]+pos[1]+bind[i*16+13],p[j+2]*scale[2]+pos[2]+bind[i*16+14],p[j+3],n,p[j+5],p[j+6],p[j+7]);joints.push(i,i<=4?1:0,0,0);weights.push(1-blend,blend,0,0);}for(const idx of base.indices)indices.push(offset+idx);}
 return {geometry:{vertices:new Float32Array(vertices),indices:new Uint16Array(indices)},joints:new Uint8Array(joints),weights:new Float32Array(weights)};
}
export function addRobot(engine,material,actor){const animator=actor.addComponent('animator',{skeleton:robotSkeleton,clip:robotIdle}),data=robotSkinGeometry(),skin=engine.renderer.skinning,asset=skin.createAsset(data.geometry,data.joints,data.weights,robotSkeleton),deformed=skin.createMesh(asset,actor);actor.addComponent('render',{mesh:deformed,material,color:[.22,.62,.85,1],lod:false,impostor:false});return animator;}
