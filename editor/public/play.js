// Standalone browser game: the editor does not participate in this runtime.
import {openProjectGame} from '../../build/xactora-engine.min.js';

const canvas=document.getElementById('game');
const overlay=document.getElementById('error');
const params=new URLSearchParams(location.search);
let game;
function fail(error){
    console.error('Xactora Play:',error);
    overlay.hidden=false;
    overlay.textContent=error?.stack??String(error);
}
async function main(){
    const project=params.get('project'),scene=params.get('scene');
    if(!project||!/^[0-9a-f-]{36}$/.test(project)||!scene||!/^[^/\\]+\.json$/i.test(scene))throw Error('Invalid Play URL');
    if(!navigator.gpu)throw Error('WebGPU is not available in this browser');
    // A fresh engine, Worker, input system and GPU device for this tab.
    game=await openProjectGame(canvas,`/__play/${project}/game.json`,{allowProjectScripts:true,onError:fail});
    const resize=()=>{
        const width=Math.max(1,window.innerWidth),height=Math.max(1,window.innerHeight);
        game.engine.renderer.resize();
    };
    window.addEventListener('resize',resize);
    resize();
    await game.play();
    await game.waitForPresentation();
    canvas.focus({preventScroll:true});
    canvas.addEventListener('click',()=>{if(document.pointerLockElement!==canvas)void canvas.requestPointerLock?.().catch(fail);});
    window.addEventListener('pagehide',()=>{void game?.dispose().catch(fail);},{once:true});
}
window.addEventListener('error',event=>fail(event.error??event.message));
window.addEventListener('unhandledrejection',event=>fail(event.reason));
main().catch(fail);
