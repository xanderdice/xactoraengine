import { openProjectGame } from './src/assets/project-game.js';
import { mountGameHUD } from './src/core/game-ui.js';
const $=id=>document.getElementById(id),canvas=$('game'),status=$('status'),scene=$('scene');
let game,hud,busy=false,activeScene,failed=false;
function report(error){status.textContent=error.message??String(error);console.error(error);}
function refresh(){
    const disabled=busy||failed||!game||!!game.engine.deviceLoss;
    $('play').disabled=disabled||game.engine.running;$('pause').disabled=disabled||!game.engine.running;
    $('restart').disabled=$('change').disabled=scene.disabled=disabled;
}
function fail(error){failed=true;report(error);refresh();}
async function action(fn){if(busy||failed||!game)return;busy=true;refresh();try{await fn();}catch(error){report(error);}finally{busy=false;refresh();}}
async function pause(){game.engine.stop();if(game.engine.audio.context?.state==='running')await game.engine.audio.context.suspend();status.textContent='Pausa';}
async function load(name){await pause();await game.load(name);activeScene=name;scene.value=name;status.textContent='Escena lista';}
async function play(){if(game.engine.audio.context?.state==='suspended')await game.engine.audio.context.resume();game.engine.start();canvas.focus({preventScroll:true});status.textContent='En juego';}
$('play').onclick=()=>action(play);
$('pause').onclick=()=>action(pause);$('restart').onclick=()=>action(()=>load(activeScene));$('change').onclick=()=>action(()=>load(scene.value));
try{
    game=await openProjectGame(canvas,new URL('./game.json',import.meta.url),{onError:fail,allowProjectScripts:true});
    document.title=game.manifest.name;
    for(const name of game.manifest.scenes){const option=document.createElement('option');option.value=option.textContent=name;scene.append(option);}
    activeScene=scene.value=game.manifest.startScene;
    const resolution=game.manifest.settings.resolution;if(resolution){canvas.parentElement.dataset.aspect='';canvas.parentElement.style.setProperty('--aspect',resolution[0]/resolution[1]);}
    if(game.manifest.hud.length)hud=mountGameHUD(canvas.parentElement,game.manifest.hud,{resolveImage:game.imageURL,onError:report,onAction:item=>{if(item.action==='play')action(play);else if(item.action==='pause')action(pause);else if(item.action==='restart')action(()=>load(activeScene));else canvas.dispatchEvent(new CustomEvent('xactora-ui',{detail:{id:item.id}}));}});
    status.textContent='Escena lista · WASD, mouse o táctil';refresh();
}catch(error){fail(error);}
window.addEventListener('pagehide',event=>{if(!event.persisted){hud?.dispose();game?.dispose().catch(console.error);}});
