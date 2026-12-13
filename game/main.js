import {openProjectGame} from '../src/assets/project-game.js';
import {mountGameHUD} from '../src/core/game-ui.js';
const $=id=>document.getElementById(id),canvas=$('canvas'),message=$('message');
let game=null,busy=false,hud=null,failed=false;
const manifest=new URL(new URLSearchParams(location.search).get('manifest')??'/projects/demo/game.json',location.href);
const trustedSample=manifest.origin===location.origin&&manifest.pathname==='/projects/demo/game.json'&&!manifest.search&&!manifest.hash;
function error(e){failed=true;message.hidden=false;message.textContent=String(e?.message??e);console.error(e);controls();}
function controls(){const ready=game&&!busy&&!failed;$('start').disabled=busy||!!game||failed;$('pause').disabled=!ready||!game?.running;$('resume').disabled=!ready||game?.running;$('restart').disabled=!ready;$('pointer').disabled=!ready||!game?.running;}
async function run(fn){if(busy||failed)return;busy=true;controls();try{await fn();}catch(e){error(e);}finally{busy=false;controls();}}
async function start(){if(!trustedSample)throw Error('Proyecto no permitido');message.hidden=false;message.textContent='Inicializando motor, assets y Worker…';game=await openProjectGame(canvas,manifest,{allowProjectScripts:true,onError:error});if(game.manifest.hud.length)hud=mountGameHUD(canvas.parentElement,game.manifest.hud,{resolveImage:game.imageURL,onError:error,onAction:widget=>{if(widget.action==='restart')void run(restart);else if(widget.action==='play')void run(resume);else if(widget.action==='pause')void run(pause);}});await resume();}
async function resume(){const after=game.presentation().submitted;await game.play();await game.waitForPresentation({after});message.hidden=true;console.info('Game presentation JSON '+JSON.stringify(game.presentation()));canvas.focus();}
async function pause(){await game.pause();}
async function restart(){await game.load(game.manifest.startScene);if(!game.running)await resume();}
$('start').onclick=()=>{if(trustedSample)void run(start);};$('pause').onclick=()=>run(pause);$('resume').onclick=()=>run(resume);$('restart').onclick=()=>run(restart);$('pointer').onclick=()=>{if(game?.running)void game.engine.input.requestPointerLock().catch(error);};
window.addEventListener('pagehide',()=>{hud?.dispose?.();void game?.dispose();});
if(trustedSample)void run(start);else message.textContent='Esta página sólo ejecuta el demo incluido. Usá Play para proyectos externos aislados.';
