import {openProjectGame} from '../../src/assets/project-game.js';
import {proceduralSource} from './scene.js';
const sample=document.querySelector('#sample');
const canvas=document.querySelector('#game'),status=document.querySelector('#status');
const start=document.querySelector('#start'),pause=document.querySelector('#pause'),close=document.querySelector('#close');
let game=null,busy=false,closing=false;
function buttons(){sample.disabled=busy||!!game;start.disabled=busy||!!game?.running;pause.disabled=busy||!game?.running;close.disabled=busy||!game;}
async function run(operation){if(busy||closing)return;busy=true;buttons();try{await operation();}catch(error){status.textContent=error.message;console.error(error);}finally{busy=false;buttons();}}
start.onclick=()=>run(async()=>{
    const procedural=sample.value==='procedural',onError=error=>{status.textContent=error.message;};
    game??=await openProjectGame(canvas,procedural?null:new URL('../../projects/demo/game.json',import.meta.url),procedural?{source:proceduralSource(),systems:{scripts:false,physics:false,audio:false},onError}:{allowProjectScripts:true,onError});
    const after=game.presentation().submitted;await game.play();await game.waitForPresentation({after});status.textContent='Running';
});
pause.onclick=()=>run(async()=>{await game.pause();status.textContent='Paused';});
close.onclick=()=>run(async()=>{const session=game;game=null;await session.dispose();status.textContent='Disposed';});
window.addEventListener('pagehide',()=>{closing=true;void game?.dispose().catch(console.error);});
