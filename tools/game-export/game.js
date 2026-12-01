import { openProjectGame } from './src/assets/project-game.js';
import { mountGameHUD } from './src/core/game-ui.js';
const $=id=>document.getElementById(id),canvas=$('game'),status=$('status'),scene=$('scene');
let game,hud,busy=false,activeScene,failed=false;
const params=new URLSearchParams(location.search),preview=params.get('preview')==='1',embedded=preview&&params.get('embedded')==='1'&&parent!==window;
$('stop').hidden=!preview||embedded;
const parentOrigin=embedded&&document.referrer?new URL(document.referrer).origin:null;
function notify(state){if(parentOrigin)parent.postMessage({type:'xe-preview-state',state},parentOrigin);}
function report(error){status.textContent=error.message??String(error);console.error(error);}
function refresh(){
    const disabled=busy||failed||!game||!!game.engine.deviceLoss;
    $('play').disabled=disabled||game.running;$('pause').disabled=disabled||!game.running;
    $('step').disabled=disabled||game.running;$('pointer').disabled=disabled||!game.running||typeof canvas.requestPointerLock!=='function';
    $('restart').disabled=$('change').disabled=scene.disabled=disabled;
    $('stop').disabled=busy;
    notify(failed?'error':game?.running?'playing':'paused');
}
function fail(error){failed=true;report(error);refresh();}
async function action(fn){if(busy||failed||!game)return;busy=true;refresh();try{await fn();}catch(error){report(error);}finally{busy=false;refresh();}}
async function pause(){await game.pause();if(game.engine.audio.context?.state==='running')await game.engine.audio.context.suspend();status.textContent='Pausa';}
async function load(name){await pause();await game.load(name);activeScene=name;scene.value=name;status.textContent='Escena lista';}
async function play(){if(navigator.userActivation?.isActive)canvas.focus({preventScroll:true});if(game.engine.audio.context?.state==='suspended')await game.engine.audio.context.resume();await game.play();status.textContent='En juego';}
$('stop').onclick=async()=>{
    if(!preview||embedded||busy)return;
    busy=true;refresh();
    try{await game?.dispose();}catch(error){report(error);}
    finally{failed=true;busy=false;refresh();status.textContent='Juego detenido';try{await fetch('/__preview/close',{method:'POST'});}catch(error){console.error(error);}window.close();}
};
$('play').onclick=()=>action(play);
$('pause').onclick=()=>action(pause);$('step').onclick=()=>action(()=>game.step());$('pointer').onclick=()=>action(()=>game.engine.input.pointerLocked()?game.engine.input.exitPointerLock():game.engine.input.requestPointerLock());$('restart').onclick=()=>action(()=>load(activeScene));$('change').onclick=()=>action(()=>load(scene.value));
try{
    game=await openProjectGame(canvas,new URL('./game.json',import.meta.url),{onError:fail,allowProjectScripts:true});
    document.title=game.manifest.name;
    for(const name of game.manifest.scenes){const option=document.createElement('option');option.value=option.textContent=name;scene.append(option);}
    activeScene=scene.value=game.manifest.startScene;
    const resolution=game.manifest.settings.resolution;if(resolution){canvas.parentElement.dataset.aspect='';canvas.parentElement.style.setProperty('--aspect',resolution[0]/resolution[1]);}
    if(game.manifest.hud.length)hud=mountGameHUD(canvas.parentElement,game.manifest.hud,{resolveImage:game.imageURL,onError:report,onAction:item=>{if(item.action==='play')action(play);else if(item.action==='pause')action(pause);else if(item.action==='restart')action(()=>load(activeScene));else canvas.dispatchEvent(new CustomEvent('xactora-ui',{detail:{id:item.id}}));}});
    status.textContent='Escena lista · WASD, mouse o táctil';if(preview)await play();refresh();
}catch(error){fail(error);}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&game)refresh();});
window.addEventListener('message',event=>{
    if(!embedded||event.source!==parent||event.origin!==parentOrigin||event.data?.type!=='xe-preview-command')return;
    const command=event.data.command;
    if(command==='play')void action(play);else if(command==='pause')void action(pause);else if(command==='step')void action(()=>game.step());
});
window.addEventListener('pagehide',event=>{if(!event.persisted){hud?.dispose();game?.dispose().catch(console.error);if(preview)fetch('/__preview/close',{method:'POST',keepalive:true}).catch(()=>{});}});
