import {writeFile,mkdir} from 'node:fs/promises';
import {World} from '../src/core/world.js';
import {serializeScene} from '../src/core/scene.js';
import {sceneSettings} from '../src/core/scene-settings.js';
const world=new World(),root=world.createActant('Main',true,{guid:'scene-main'}),box={},sphere={},matte={},assets=new Map([['box',box],['sphere',sphere],['matte',matte]]);
function node(name,guid,p,s=[1,1,1]){const a=world.createActant(name,true,{guid});root.addChild(a);a.transform.setPosition(...p).setScale(...s);return a;}
const render=(a,mesh,color)=>a.addComponent('render',{mesh,material:matte,color,castShadows:true,receiveShadows:true});
const floor=node('Piso','floor',[0,-.5,4],[12,1,12]);render(floor,box,[.3,.36,.43,1]);floor.addComponent('collider',{type:'box'});
const cube=node('Cubo editable','cube',[-1,.75,3],[1.5,1.5,1.5]);render(cube,box,[.2,.6,.95,1]);
const spin=node('Cubo con script','spin',[1,.75,3],[1.5,1.5,1.5]);render(spin,box,[1,.45,.15,1]);spin.addComponent('script',{asset:'asset-00000000-0000-0000-0000-000000000001'});
const ball=node('Esfera dinámica','ball',[0,4,5]);render(ball,sphere,[.4,.85,.4,1]);ball.addComponent('collider',{type:'sphere',radius:.5});ball.addComponent('rigidbody',{type:'dynamic',mass:1});
const camera=node('Cámara','camera',[0,2,-5]);camera.addComponent('camera',{near:.1,far:100,fov:60});camera.addComponent('cameraController',{mode:'wasdFly',speed:5,sensitivity:.003,collision:false});
node('Sol','sun',[0,5,0]).addComponent('light',{type:'directional',direction:[-.3,-1,.4],color:[1,.95,.85],intensity:3,castShadows:true});
const doc=serializeScene(root,{assets,format:'entities'});doc.settings=sceneSettings({environment:{background:{type:'solid',color:[.09,.25,.45,1]},lighting:{mode:'ibl',source:'procedural',intensity:1}},rendering:{tonemap:'neutral',autoExposure:{enabled:true},bloom:true,grading:{enabled:true},lut:{enabled:true,look:'tealOrange'}}});
const dir=new URL('../tests/fixtures/demo/',import.meta.url);await mkdir(new URL('scenes/',dir),{recursive:true});
await writeFile(new URL('scenes/Main.json',dir),JSON.stringify(doc,null,2)+'\n');
await writeFile(new URL('game.json',dir),JSON.stringify({version:2,name:'Xactora Engine Demo',scenes:['Main.json'],startScene:'Main.json',assets:{'asset-00000000-0000-0000-0000-000000000001':'spin.js'},modelLinks:{},scripts:['asset-00000000-0000-0000-0000-000000000001'],settings:{quality:'auto',fps:60,touch:false}},null,2)+'\n');
