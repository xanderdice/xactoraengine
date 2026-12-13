import {openProjectGame} from '../src/assets/project-game.js';
import {newMaterialDocument} from '../src/assets/material-document.js';
import {sceneSettings} from '../src/core/scene-settings.js';
import {worldBounds} from '../src/core/math.js';
import {viewAngles} from '../src/core/camera.js';
import {nodeDocument,insertNode} from './authoring.js';
const SIZE=256;
// Explicit inspection only. No preview loop or cache; same public game loader,
// no mutation of the authoring World or its GPU mirrors.
export function previewSource(item,source){
    const root=nodeDocument('Preview',null),doc={version:2,coordinates:'LH-Y-up-Z-forward',origin:[0,0,0],root:root.resource_id,entities:{[root.resource_id]:root},settings:sceneSettings({rendering:{tonemap:'neutral'}})};
    const texture=/\.ktx2$/i.test(item.id),model=/\.glb$/i.test(item.id),material=texture?'asset-'+crypto.randomUUID():item.assetId;
    const subject=insertNode(doc,model?{...nodeDocument('Model',doc.root),model:{asset:item.assetId,...(item.clip===undefined?{}:{clip:item.clip})}}:nodeDocument('Preview surface',doc.root,{render:{enabled:true,mesh:texture?'box':'sphere',material,castShadows:false,receiveShadows:false}},{position:[0,0,0],scale:texture?[2,2,.02]:[2,2,2]}));
    const camera=insertNode(doc,nodeDocument('Preview camera',doc.root,{camera:{enabled:true,fov:40,near:.001,far:100000}}, {position:[0,0,-5]}));
    insertNode(doc,nodeDocument('Preview light',doc.root,{light:{enabled:true,type:'directional',direction:[.5,-.7,.5],intensity:3,color:[1,1,1],castShadows:false}}));
    const readAsset=(id,maxBytes,signal,options)=>{if(texture&&id===material){const bytes=new TextEncoder().encode(JSON.stringify({...newMaterialDocument(),unlit:true,maps:{texture:item.assetId}}));return {path:'preview.mat',bytes};}return source.readAsset(id,maxBytes,signal,options);};
    return {subject,camera,texture,source:{...source,manifest:{version:2,scenes:['preview.json'],startScene:'preview.json',assets:{},modelLinks:{},settings:{fps:60,quality:'manual',resolution:[SIZE,SIZE],touch:false,adaptiveQuality:false}},readScene:async()=>structuredClone(doc),readAsset}};
}
export function previewPose(root,flat=false){
    const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity],stack=[root];
    while(stack.length){const e=stack.pop();if(!e.active)continue;stack.push(...e.children);const mesh=e.getComponent('render')?.mesh;if(!mesh)continue;let bounds=mesh.bounds;
        if(!bounds){const c=mesh.boundsCenter??[0,0,0],r=mesh.boundsRadius??mesh.radius;if(!Number.isFinite(r))continue;bounds={low:c.map(v=>v-r),high:c.map(v=>v+r)};}
        const b=worldBounds(bounds,e.transform.update());for(let i=0;i<3;i++){low[i]=Math.min(low[i],b.low[i]);high[i]=Math.max(high[i],b.high[i]);}}
    if(!low.every(Number.isFinite)||!high.every(Number.isFinite))throw Error('No hay geometría residente para encuadrar');
    const center=low.map((v,i)=>(v+high[i])/2),radius=Math.max(.001,Math.hypot(...high.map((v,i)=>(v-low[i])/2))),distance=radius/Math.sin(20*Math.PI/180)*1.15,dir=flat?[0,0,-1]:[-.53,.36,-.768],position=center.map((v,i)=>v+dir[i]*distance),{pitch,yaw}=viewAngles(position,center);return {position,rotation:[pitch,yaw,0]};
}
export async function captureAssetPreview(item,source,{signal,open=openProjectGame}={}){
    signal?.throwIfAborted();const recipe=previewSource(item,source),canvas=document.createElement('canvas'),image=document.createElement('canvas');canvas.width=canvas.height=image.width=image.height=SIZE;canvas.style.cssText='position:fixed;left:-10000px;top:0;width:256px;height:256px';document.body.append(canvas);let game;
    try{game=await open(canvas,null,{source:recipe.source,systems:{scripts:false,physics:false,animation:true,audio:false}});signal?.throwIfAborted();await game.step();const actor=game.engine.world.guids.get(recipe.subject);if(!actor)throw Error('Modelo no proyectado');const pose=previewPose(actor,recipe.texture),r=game.engine.renderer,render=r.render,own=Object.hasOwn(r,'render');let captures=0;
        r.render=function(camera,timing,target){const result=render.call(this,camera,timing,target);if(!target){image.getContext('2d').drawImage(canvas,0,0,SIZE,SIZE);captures++;}return result;};
        try{const before=game.presentation().submitted;await game.editActant(recipe.camera,pose);await game.waitForPresentation({after:before});if(!captures)throw Error('No se capturó una presentación nueva');}finally{if(own)r.render=render;else delete r.render;}
        signal?.throwIfAborted();return image;
    }finally{try{await game?.dispose();}finally{canvas.remove();}}
}
