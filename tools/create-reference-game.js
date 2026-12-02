import { World } from '../src/core/world.js';
import { serializeScene } from '../src/core/scene.js';
import { EditorProjects } from './editor-projects.js';
import { copyFile, appendFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
export function referenceScene(){
    const world=new World(),root=world.createActant('Crystal Run'),box={},sphere={},matte={},assets=new Map([['box',box],['sphere',sphere],['matte',matte]]);
    function node(name,position,scale=[1,1,1],parent=root){const e=world.createActant(name,false);parent.addChild(e);e.transform.setPosition(...position).setScale(...scale);return e;}
    const render=(e,mesh,color)=>e.addComponent('render',{mesh,material:matte,color,castShadows:true,receiveShadows:true});
    function solid(name,p,s,color){const e=node(name,p,s);render(e,box,color);e.addComponent('collider',{type:'box',halfExtents:[.5,.5,.5]});return e;}
    solid('Floor',[0,-.5,4],[10,1,12],[.22,.29,.35,1]);
    for(const x of [-5,5])solid('Side wall',[x,.5,4],[.3,1,12],[.35,.42,.48,1]);
    for(const z of [-2,10])solid('End wall',[0,.5,z],[10,1,.3],[.35,.42,.48,1]);
    const player=node('Player',[0,.03,0]);player.tags.add('player');player.addComponent('character',{playerInput:true,cameraRelative:false,radius:.35,height:1.5,speed:4});
    render(node('Avatar',[0,.75,0],[.7,1.4,.7],player),sphere,[.2,.6,1,1]);
    for(const [i,z] of [2,4,6].entries()){const e=node('Crystal '+(i+1),[0,.55,z],[.7,.7,.7]);render(e,sphere,[1,.68,.12,1]);e.tags.add('crystal');e.addComponent('collider',{type:'sphere',radius:.6,trigger:true});}
    const goal=node('Goal',[0,.25,8],[2,.5,1]);render(goal,box,[.2,.85,.35,1]);goal.tags.add('goal');goal.addComponent('collider',{type:'box',halfExtents:[.5,.5,.5],trigger:true});
    node('Camera',[0,10,-7]).addComponent('camera',{target:[0,0,4],near:.1,far:60,fov:55});
    node('Ambient',[0,0,0]).addComponent('light',{type:'ambient',color:[1,1,1],intensity:.45});
    node('Sun',[0,5,0]).addComponent('light',{type:'directional',color:[1,1,.94],direction:[-.4,-1,.3],intensity:3,castShadows:true});
    return serializeScene(root,{assets,format:'entities'});
}
export async function createReferenceGame(base){
    const service=new EditorProjects(base),project=await service.run('create',{base,name:'Crystal Run',document:referenceScene()});
    const call=(op,data)=>service.run(op,{project:project.path,...data});
    const item=(id,type,text,x,y,width)=>({id,type,text,x,y,width,anchor:'top-left'});
    await call('projectSettings',{settings:{hud:[item('score','text','Cristales: 0/3',.03,.03,.6),{...item('progress','progress','Cristales',.03,.14,.4),value:0},{...item('replay','button','Reiniciar',.72,.03,.25),action:'restart'}]}});
    const script=await call('assetCreate',{kind:'script',name:'CrystalRun'});
    await copyFile(new URL('./reference-game.js',import.meta.url),join(project.path,'assets','CrystalRun.js'));
    const document=referenceScene();document.entities[document.root].components.script={enabled:true,asset:script.id};
    await call('sceneSave',{name:'Main.json',document});
    const result=await call('gameExport',{name:'Game',trustedScripts:true,startScene:'Main.json',scenes:['Main.json'],settings:{quality:'auto',fps:60,resolution:null,touch:true}});
    // HUD is a read-only view of the published roster; gameplay runs in CrystalRun.
    await appendFile(join(result.path,'game.js'),"\nif(game){const update=()=>{const targets=game.inspectorTargets;if(!targets.length)return;const score=3-targets.filter(a=>/^Crystal [123]$/.test(a.name)).length;const won=targets.some(a=>a.name==='Victory');hud?.setText('score',won?'¡Ganaste! Reiniciá para volver a jugar':`Cristales: ${score}/3`);hud?.setProgress('progress',score/3);};update();const timer=setInterval(update,200);window.addEventListener('pagehide',event=>{if(!event.persisted)clearInterval(timer);});}\n");
    return result;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    if(!process.argv[2])throw Error('Usage: node tools/create-reference-game.js <absolute base folder>');
    console.log(await createReferenceGame(resolve(process.argv[2])));
}
