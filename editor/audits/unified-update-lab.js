import {xactoraengine, Script, boxGeometry} from '../../src/engine.js';
import {addRobot,robotWalk} from './animation-rig.js';
import {auditUnifiedUpdate} from './unified-update-audit.js';
const $=id=>document.getElementById(id),status=$('status');
function fail(error){status.className='error';status.textContent=String(error.message??error);console.error(error);}
$('audit').onclick=()=>{try{const r=auditUnifiedUpdate();$('result').textContent=JSON.stringify(r,null,2);console.info('Unified Update CPU JSON',JSON.stringify(r));}catch(e){fail(e);}};
let engine;
try{
    engine=await xactoraengine.create($('view'),{fps:60,fixedHz:60,interpolatePhysics:true,bakingLights:'off'});
    engine.onError=fail;
    const r=engine.renderer,mesh=r.createMesh(boxGeometry()),material=r.createMaterial({roughness:.65}),blade=r.createMaterial({color:[.85,.9,1,1],metallic:.7,roughness:.3});
    function box(name,position,scale,color,parent,mat=material){const a=engine.createActant(name);if(parent)parent.addChild(a);a.transform.setPosition(...position).setScale(...scale);a.addComponent('render',{mesh,material:mat,color});return a;}
    const ground=box('Ground',[0,-.1,0],[20,.2,20],[.3,.38,.42,1]);ground.addComponent('collider',{type:'box',halfExtents:[.5,.5,.5]});
    for(let x=-4;x<=4;x++)box('Ground marker',[x,.012,0],[.035,.025,4],[.65,.7,.75,1]);
    const player=engine.createActant('Player');player.addComponent('character',{speed:2,radius:.35,height:1.8,playerInput:false});
    const rig=engine.createActant('Robot');player.addChild(rig);addRobot(engine,material,rig);
    const hand=engine.createActant('Sword socket');rig.addChild(hand);
    const attachments=Array(7).fill(null);attachments[4]=hand;
    rig.updateComponent('animator',{clip:robotWalk,attachments,updateHz:60});
    box('Sword blade',[0,-.52,.12],[.09,.72,.055],[1,1,1,1],hand,blade);
    box('Sword guard',[0,-.17,.12],[.26,.055,.09],[.9,.65,.12,1],hand);
    let direction=1, calls=0, walkEntry;
    function setScriptHz(hz){
        class Walk extends Script {
            static updateHz=hz;
            onUpdate(){
                calls++;
                const x=this.actant.transform.position[0];
                if(x>3)direction=-1;else if(x< -3)direction=1;
                this.engine.physics.setCharacterMove(this.actant,direction,0);
            }
        }
        if(walkEntry)engine.scripts.remove(player,walkEntry);
        walkEntry=engine.scripts.add(player,Walk);
    }
    engine.physics.setCharacterMove(player,direction,0);
    setScriptHz(Number($('scriptHz').value));
    engine.createActant('Sun').addComponent('light',{type:'directional',direction:[-.4,-.9,-.2],intensity:4,castShadows:true});
    engine.createActant('Ambient').addComponent('light',{type:'ambient',intensity:.5});
    const camera=engine.createActant('Camera');camera.addComponent('camera',{fov:50,near:.1,far:100});camera.transform.setPosition(4,3,-7);camera.addComponent('cameraController',{mode:'thirdPerson',target:player.guid,distance:6,height:2.7,lookHeight:1});engine.camera=camera;
    let sample=null;
    function resetSample(){sample={time:engine.clock.unscaledTime,frames:engine.clock.frame,steps:engine.clock.fixedFrame,calls};}
    engine.frameSystems.add(()=>{
        if(!sample){resetSample();return;}
        const clock=engine.clock,elapsed=clock.unscaledTime-sample.time;
        if(elapsed<1)return;
        status.textContent=`Presentación ${((clock.frame-sample.frames)/elapsed).toFixed(1)} FPS · Física ${((clock.fixedFrame-sample.steps)/elapsed).toFixed(1)} Hz · Script ${((calls-sample.calls)/elapsed).toFixed(1)} Hz`;
        resetSample();
    });
    $('fps').onchange=()=>{engine.setFPS(Number($('fps').value));sample=null;};
    $('scriptHz').onchange=()=>{setScriptHz(Number($('scriptHz').value));sample=null;};
    $('scriptHz').disabled=false;
    $('pause').onclick=()=>{if(engine.running){engine.stop();$('pause').textContent='Continuar';}else{engine.start();$('pause').textContent='Pausa';}};
    $('step').onclick=()=>{engine.stop();engine.start({singleFrame:true});$('pause').textContent='Continuar';};
    $('camera').onclick=()=>{const mode=camera.getComponent('cameraController').mode;camera.updateComponent('cameraController',{mode:mode==='thirdPerson'?'lookAt':'thirdPerson',target:mode==='thirdPerson'?hand.guid:player.guid});};
    for(const id of ['pause','step','camera'])$(id).disabled=false;
    window.addEventListener('pagehide',()=>engine.dispose(),{once:true});engine.start();status.textContent='WebGPU · física 60 Hz · midiendo cadencias…';
}catch(e){if(engine)await engine.dispose();fail(e);}
