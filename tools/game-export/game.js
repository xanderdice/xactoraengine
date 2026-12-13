const $=id=>document.getElementById(id),canvas=$('game'),status=$('status'),scene=$('scene');
let game,hud,busy=false,activeScene,failed=false,geometryDiagnostic=false;
const preview=new URLSearchParams(location.search).get('preview')==='1';
$('stop').hidden=!preview;
document.querySelector('nav').hidden=false;
function report(error){status.hidden=false;status.textContent=error.message??String(error);console.error(error);}
function refresh(){
    const disabled=busy||failed||!game||!!game.engine.deviceLoss;
    $('play').disabled=disabled||game.running;$('pause').disabled=disabled||!game.running;
    $('step').disabled=disabled||game.running;$('pointer').disabled=disabled||!game.running||typeof canvas.requestPointerLock!=='function';
    $('restart').disabled=$('change').disabled=scene.disabled=disabled;
    $('stop').disabled=busy;
    $('inspect').hidden=$('diagnoseImage').hidden=!preview;
    $('diagnoseImage').disabled=disabled;
    $('inspect').disabled=disabled||game.running;
}
function fail(error){failed=true;report(error);refresh();}
async function action(fn){if(busy||failed||!game||inspectorBusy)return;inspector.close();busy=true;refresh();try{await fn();}catch(error){report(error);}finally{busy=false;refresh();}}
async function pause(){await game.pause();status.textContent='Pausa';}
// An explicit, paused A/B on the real scene. No simulation step, file write,
// additional engine, permanent setting change or per-frame readback.
async function diagnoseImage(){
    await pause();
    const {engine}=game,r=engine.renderer,camera=engine.world.guids.get(game.presentation().camera);
    if(!camera||document.hidden)throw Error('Diagnóstico requiere cámara y pestaña visible');
    await engine.device.queue.onSubmittedWorkDone();
    const sample=document.createElement('canvas');sample.width=sample.height=1;
    const ctx=sample.getContext('2d',{willReadFrequently:true});
    const saved={enabled:r.postprocessing.enabled,tonemap:r.tonemap,exposure:r.exposure};
    const positions=[[.05,.05],[.5,.5],[.95,.05],[.05,.95],[.95,.95]];
    async function capture(){
        // Render with the normal engine's pipeline and wait for the actual work.
        r.render(camera);await engine.device.queue.onSubmittedWorkDone();
        const pixels=[];
        // Capture the browser canvas before issuing the asynchronous HDR copies.
        for(const [u,v] of positions){const x=Math.floor(u*canvas.width),y=Math.floor(v*canvas.height);ctx.clearRect(0,0,1,1);ctx.drawImage(canvas,x,y,1,1,0,0,1,1);pixels.push({uv:[u,v],canvas:Array.from(ctx.getImageData(0,0,1,1).data)});}
        for(const pixel of pixels){const [u,v]=pixel.uv;pixel.hdr=Array.from(await r.readHDR({x:Math.floor(u*r.width),y:Math.floor(v*r.height),width:1,height:1}));}
        return {flags:r.stats.postFlags,tonemap:r.tonemap,exposure:r.exposure,clearColor:r.clearColor,fogClear:r.fogClear,iblIntensity:r.environment?.intensity,pixels};
    }
    let authored,base;
    try{authored=await capture();r.postprocessing.enabled=false;r.tonemap='none';r.exposure=1;base=await capture();}
    finally{r.postprocessing.enabled=saved.enabled;r.tonemap=saved.tonemap;r.exposure=saved.exposure;if(!engine.disposed&&!engine.deviceLoss&&!document.hidden){r.render(camera);await engine.device.queue.onSubmittedWorkDone();}}
    console.info('Game image JSON '+JSON.stringify({format:'canvas RGBA8; HDR raw binary16',authored,base}));
    status.textContent='Diagnóstico gráfico en consola · juego en pausa';
}
async function load(name){await pause();status.textContent='Cargando escena…';await game.load(name);await game.waitForPresentation();activeScene=name;scene.value=name;status.textContent='Escena lista';}
// Do not label the game as running until its live scene has submitted and
// completed a frame. Submission is not proof of visible, non-black pixels.
async function play(){
    if(navigator.userActivation?.isActive)void unlockGameAudio().catch(report);
    const after=game.presentation().submitted;status.textContent='Esperando primera presentación WebGPU…';
    try{await game.play();const evidence=await game.waitForPresentation({after});if(failed)throw Error('Runtime failed during presentation');console.info('Game presentation JSON '+JSON.stringify(evidence));
        // One diagnostic readback per preview launch, never per frame.
        // The engine's existing counters distinguish zero visibility from a
        // successful submission; they do not claim the canvas is visible.
        if(preview&&!geometryDiagnostic&&typeof game.engine.renderer.measureGeometry==='function'){
            geometryDiagnostic=true;const owner=game;void owner.engine.renderer.measureGeometry().then(geometry=>{if(game===owner&&!owner.engine.disposed)console.info('Game geometry JSON '+JSON.stringify(geometry));},error=>{if(!owner.engine.disposed)console.warn('Game geometry diagnostic: '+error.message);});
        }}
    catch(error){try{await game.pause();}catch(cleanup){error=new AggregateError([error,cleanup],error.message);}throw error;}
    if(document.hasFocus())canvas.focus({preventScroll:true});status.textContent='En juego';
}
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
    if(!preview||busy||inspectorBusy)return;inspector.close();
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
$('diagnoseImage').onclick=()=>action(diagnoseImage);
$('pause').onclick=()=>action(pause);$('step').onclick=()=>action(()=>game.step());$('pointer').onclick=()=>action(()=>game.engine.input.pointerLocked()?game.engine.input.exitPointerLock():game.engine.input.requestPointerLock());$('restart').onclick=()=>action(()=>load(activeScene));$('change').onclick=()=>action(()=>load(scene.value));
try{
    busy=true;refresh();
    // A tab can be opened in the background by the browser. Do not start
    // an authoritative scene until a visible document can present it.
    if(document.hidden){status.textContent='Activá esta pestaña para iniciar el juego…';await new Promise(resolve=>{const visible=()=>{if(!document.hidden){document.removeEventListener('visibilitychange',visible);resolve();}};document.addEventListener('visibilitychange',visible);visible();});}
    status.textContent='Cargando motor y escena…';
    // Import inside the error boundary: a blocked or missing engine module
    // must reach the host as an error instead of leaving a blank game window.
    const [{openProjectGame},{mountGameHUD}]=await Promise.all([import('./src/assets/project-game.js'),import('./src/core/game-ui.js')]);
    game=await openProjectGame(canvas,new URL('./game.json',import.meta.url),{onError:fail,allowProjectScripts:true});
    document.title=game.manifest.name;
    for(const name of game.manifest.scenes){const option=document.createElement('option');option.value=option.textContent=name;scene.append(option);}
    activeScene=scene.value=game.manifest.startScene;
    const resolution=game.manifest.settings.resolution;if(resolution){canvas.parentElement.dataset.aspect='';canvas.parentElement.style.setProperty('--aspect',resolution[0]/resolution[1]);}
    if(game.manifest.hud.length)hud=mountGameHUD(canvas.parentElement,game.manifest.hud,{resolveImage:game.imageURL,onError:report,onAction:item=>{if(item.action==='play')action(play);else if(item.action==='pause')action(pause);else if(item.action==='restart')action(()=>load(activeScene));else canvas.dispatchEvent(new CustomEvent('xactora-ui',{detail:{id:item.id}}));}});
    if(failed)throw Error(status.textContent);
    if(preview)await play();else{status.textContent='Esperando primera presentación WebGPU…';await game.waitForPresentation();status.textContent='Escena lista · WASD, mouse o táctil';}
}catch(error){fail(error);}finally{busy=false;refresh();}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&game)refresh();});
const qualityTimer=preview?setInterval(()=>{
    if(!game||failed||document.hidden||!game.running)return;
    const r=game.engine.renderer,q=game.engine.quality.report(),profile=r.resourcePolicy.plan.profile,scale=q.effectiveScale,shadowSize=r.shadows.views.length?r.shadows.size:0;
    const output=$('previewQuality');output.hidden=false;output.value=`${profile} · ${Math.round(scale*100)}% · ${shadowSize?shadowSize+'²':'—'}`;
},500):null;
window.addEventListener('pagehide',event=>{if(!event.persisted){if(qualityTimer!==null)clearInterval(qualityTimer);hud?.dispose();game?.dispose().catch(console.error);if(preview)fetch('/__preview/close',{method:'POST',keepalive:true}).catch(()=>{});}});
