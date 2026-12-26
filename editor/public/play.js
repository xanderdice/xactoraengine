// Play owns its engine, Worker session and event listeners independently of Editor.
import {openProjectGame} from '../../build/xactora-engine.min.js';

const canvas=document.getElementById('game');
const overlay=document.getElementById('error');
const params=new URLSearchParams(location.search);
let game=null;
let disposed=false;
let disposePromise=null;

function fail(error){
    console.error('Xactora Play:',error);
    overlay.hidden=false;
    overlay.textContent=error?.stack??String(error);
}
function resize(){
    game?.engine.renderer.resize();
}
function click(){
    if(document.pointerLockElement!==canvas)void canvas.requestPointerLock?.().catch(fail);
}
function close(){
    void dispose().catch(fail);
}
async function dispose(){
    if(disposePromise)return disposePromise;
    disposed=true;
    window.removeEventListener('resize',resize);
    canvas.removeEventListener('click',click);
    window.removeEventListener('pagehide',close);
    window.removeEventListener('beforeunload',close);
    window.removeEventListener('error',windowError);
    window.removeEventListener('unhandledrejection',unhandledRejection);
    return disposePromise=(async()=>{
        // The engine is owned by openProjectGame until it resolves. If the tab
        // closes during startup, main() releases it as soon as it becomes available.
        if(game){
            const active=game;
            game=null;
            await active.dispose(); // closes WorkerSceneSession and GPU resources
        }
        if(document.pointerLockElement===canvas)document.exitPointerLock?.();
        canvas.remove();
    })();
}
function windowError(event){fail(event.error??event.message);}
function unhandledRejection(event){fail(event.reason);}
async function main(){
    const project=params.get('project'),scene=params.get('scene');
    if(!project||!/^[0-9a-f-]{36}$/.test(project)||!scene||!/^[^/\\]+\.json$/i.test(scene))throw Error('Invalid Play URL');
    if(!navigator.gpu)throw Error('WebGPU is not available in this browser');
    const lodBase=`/__play/${project}/lod/`;
    const lodProvider={
        read:async({id,meshIndex,identity,signal})=>{
            const response=await fetch(lodBase+`read/${id}/${meshIndex}/${identity.profile}`,{signal,cache:'no-store'});
            if(response.status===404)return null;
            if(!response.ok)throw Error('Play LOD cache HTTP '+response.status);
            return new Uint8Array(await response.arrayBuffer());
        },
        write:async({id,meshIndex,identity,bytes,signal})=>{
            const response=await fetch(lodBase+`write/${id}/${meshIndex}/${identity.profile}`,{
                method:'POST',headers:{'Content-Type':'application/octet-stream'},body:bytes,signal});
            if(!response.ok)throw Error('Play LOD cache write HTTP '+response.status);
        }
    };
    const opened=await openProjectGame(canvas,`/__play/${project}/game.json`,{allowProjectScripts:true,lodProvider,onError:fail});
    game=opened;
    if(disposed){await opened.dispose();game=null;return;}
    window.addEventListener('resize',resize);
    canvas.addEventListener('click',click);
    resize();
    await opened.play();
    await opened.waitForPresentation();
    if(!disposed)canvas.focus({preventScroll:true});
}
window.addEventListener('error',windowError);
window.addEventListener('unhandledrejection',unhandledRejection);
window.addEventListener('pagehide',close);
window.addEventListener('beforeunload',close);
main().catch(async error=>{
    try{await dispose();}catch(cleanup){error=new AggregateError([error,cleanup],'Play startup and cleanup failed');}
    fail(error);
});
