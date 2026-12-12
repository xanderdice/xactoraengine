import { openProjectGame } from './src/assets/project-game.js';
import { mountGameHUD } from './src/core/game-ui.js';
const $=id=>document.getElementById(id),canvas=$('game'),status=$('status'),scene=$('scene');
let game,hud,busy=false,activeScene,failed=false;
const params=new URLSearchParams(location.search),preview=params.get('preview')==='1',embedded=preview&&params.get('embedded')==='1'&&parent!==window;
$('stop').hidden=!preview||embedded;
document.querySelector('nav').hidden=embedded;
if(embedded){document.body.dataset.embedded='';status.hidden=true;}
const parentOrigin=embedded&&document.referrer?new URL(document.referrer).origin:null;
function notify(state){if(parentOrigin)parent.postMessage({type:'xe-preview-state',state,...(state==='error'?{error:status.textContent.slice(0,4096)}:{})},parentOrigin);}
function report(error){status.hidden=false;status.textContent=error.message??String(error);console.error(error);}
function refresh(){
    const disabled=busy||failed||!game||!!game.engine.deviceLoss;
    $('play').disabled=disabled||game.running;$('pause').disabled=disabled||!game.running;
    $('step').disabled=disabled||game.running;$('pointer').disabled=disabled||!game.running||typeof canvas.requestPointerLock!=='function';
    $('restart').disabled=$('change').disabled=scene.disabled=disabled;
    $('stop').disabled=busy;
    $('inspect').hidden=!preview;
    $('inspect').disabled=disabled||game.running;
    notify(failed?'error':game?.running?'playing':'paused');
}
function fail(error){failed=true;report(error);refresh();}
async function action(fn){if(busy||failed||!game||inspectorBusy)return;inspector.close();busy=true;if(embedded)status.hidden=true;refresh();try{await fn();}catch(error){report(error);}finally{busy=false;refresh();}}
async function pause(){await game.pause();status.textContent='Pausa';}
async function load(name){await pause();await game.load(name);activeScene=name;scene.value=name;status.textContent='Escena lista';}
// Embedded Play waits for the host to delegate focus; it cannot claim it on load.
async function play(){if(navigator.userActivation?.isActive)void unlockGameAudio().catch(report);await game.play();if(!embedded&&document.hasFocus())canvas.focus({preventScroll:true});status.textContent='En juego';}
// Preview may auto-play without activation. The first actual input gesture
// enables authored audio without blocking gameplay on autoplay policy.
let unlockingAudio=null;
function unlockGameAudio(){
    if(!game||!game.engine.world.components.get('audioSource')?.size||game.engine.audio.context?.state==='running')return Promise.resolve();
    return unlockingAudio??=game.engine.audio.unlock().finally(()=>{unlockingAudio=null;});
}
const unlockFromInput=()=>{if(game?.running)void unlockGameAudio().catch(report);};
canvas.addEventListener('pointerdown',unlockFromInput);
canvas.addEventListener('keydown',unlockFromInput);
$('stop').onclick=async()=>{
    if(!preview||embedded||busy||inspectorBusy)return;inspector.close();
    busy=true;refresh();
    try{await game?.dispose();}catch(error){report(error);}
    finally{failed=true;busy=false;refresh();status.textContent='Juego detenido';try{await fetch('/__preview/close',{method:'POST'});}catch(error){console.error(error);}window.close();}
};
// Only the isolated Play preview exposes this diagnostic UI. All state and
// validation belong to the Worker; the form never edits the editor's World.
const inspector=$('runtimeInspector'),fields=$('runtimeFields'),target=$('runtimeActant'),vectors=['position','rotation','scale'];
let inspected=null,inspectorBusy=false,inspectionSerial=0;
if(preview)for(const [key,title] of [['position','Posición (m)'],['rotation','Rotación (rad)'],['scale','Escala']]){
    const label=document.createElement('label'),text=document.createElement('span');text.textContent=title;label.append(text);
    for(const axis of ['X','Y','Z']){const input=document.createElement('input');input.type='number';input.step='any';input.required=true;input.name=key+axis;input.setAttribute('aria-label',title+' '+axis);label.append(input);}
    $('runtimeVectors').append(label);
}
function inspectorControls(){
    const editable=!inspectorBusy&&!!inspected?.actant?.editable&&!game?.running;
    target.disabled=inspectorBusy;$('runtimeTransform').disabled=!editable;$('runtimeApply').disabled=!editable;
}
function showInspection(state){
    inspected=state;const a=state.actant;
    $('runtimeInfo').textContent=a?`${a.name} · ${a.guid} · paso ${state.fixedFrame} · ${a.editable?'Editable en pausa':'Solo lectura'}`:'El Actante ya no existe';
    fields.elements.enabled.checked=!!a?.enabled;
    for(const key of vectors)for(const [i,axis] of ['X','Y','Z'].entries())fields.elements[key+axis].value=a?.transform[key]?.[i]??'';
    $('runtimeComponents').textContent=a?JSON.stringify({parent:a.parent,active:a.active,transform:a.transform,components:a.components},null,2):'';
}
async function inspectSelection(patch){
    if(inspectorBusy||busy||failed||!game||game.running||!inspector.open||!target.value)return;
    const serial=++inspectionSerial;inspectorBusy=true;inspected=null;inspectorControls();
    try{
        const state=await (patch?game.editActant(target.value,patch):game.inspectActant(target.value));
        if(serial===inspectionSerial&&inspector.open)showInspection(state);
    }catch(error){if(serial===inspectionSerial)$('runtimeInfo').textContent=error.message;}
    finally{inspectorBusy=false;inspectorControls();}
}
$('inspect').onclick=()=>{
    if(!preview||busy||failed||!game||game.running||inspectorBusy)return;
    target.replaceChildren();for(const {guid,name} of game.inspectorTargets){const option=document.createElement('option');option.value=guid;option.textContent=`${name} · ${guid}`;target.append(option);}
    inspected=null;$('runtimeInfo').textContent='';$('runtimeComponents').textContent='';inspectorControls();inspector.showModal();void inspectSelection();
};
target.onchange=()=>void inspectSelection();
fields.onsubmit=event=>{
    event.preventDefault();if(!inspected?.actant?.editable||!fields.reportValidity())return;
    const patch={enabled:fields.elements.enabled.checked};for(const key of vectors)patch[key]=['X','Y','Z'].map(axis=>fields.elements[key+axis].valueAsNumber);
    void inspectSelection(patch);
};
$('runtimeClose').onclick=()=>inspector.close();
inspector.onclose=()=>{inspectionSerial++;inspected=null;inspectorControls();};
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
    if(command==='focus'&&game?.running&&!inspector.open&&document.hasFocus())canvas.focus({preventScroll:true});
    else if(['play','pause','step','inspect'].includes(command))$(command).click();
});
const qualityTimer=preview?setInterval(()=>{
    if(!game||failed||document.hidden||!game.running)return;
    const r=game.engine.renderer,q=game.engine.quality.report(),profile=r.resourcePolicy.plan.profile,scale=q.effectiveScale,shadowSize=r.shadows.views.length?r.shadows.size:0;
    if(embedded&&parentOrigin)parent.postMessage({type:'xe-preview-quality',profile,scale,shadowSize},parentOrigin);
    else{const output=$('previewQuality');output.hidden=false;output.value=`${profile} · ${Math.round(scale*100)}% · ${shadowSize?shadowSize+'²':'—'}`;}
},500):null;
window.addEventListener('pagehide',event=>{if(!event.persisted){if(qualityTimer!==null)clearInterval(qualityTimer);hud?.dispose();game?.dispose().catch(console.error);if(preview)fetch('/__preview/close',{method:'POST',keepalive:true}).catch(()=>{});}});
