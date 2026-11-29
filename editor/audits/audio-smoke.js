import { AudioSystem } from '../../src/audio/audio.js';
import { World } from '../../src/core/world.js';
import { ResourcePolicy } from '../../src/gpu/resource-policy.js';

const check = (condition, message) => { if (!condition) throw Error(message); };
export async function auditAudio() {
    const world = new World(), audio = new AudioSystem(world, new ResourcePolicy({bytes:0, optionalLODBytes:0}, 2));
    let result;
    try {
        const ctx = await audio.unlock();
        check(ctx.state === 'running', 'AudioContext not running');
        const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate / 10), ctx.sampleRate);
        const make = props => {const e = world.createEntity();e.addComponent('audioSource', props);return e;};
        const music = make({bus:'music', spatial:false, loop:true}), spatial = make({bus:'sfx', loop:true});
        const a = audio.play(music, buffer), b = audio.play(spatial, buffer);
        audio.setBusVolume('music', .25);
        audio.setBusVolume('master', .5);
        check(audio.buses.get('music').gain.value === .25 && audio.master.gain.value === .5, 'Bus volume mismatch');
        const actors = [music, spatial];
        while (actors.length < audio.voiceLimit) {const e = make({spatial:false, loop:true});audio.play(e,buffer);actors.push(e);}
        let capped = false;
        try {audio.play(make({spatial:false}),buffer);} catch(error) {capped = /budget/.test(error.message);}
        check(capped && audio.active.size === 16, 'Voice budget mismatch');
        const pcmBytes = buffer.length * buffer.numberOfChannels * 4;
        check(audio.activePCMBytes === pcmBytes, 'Shared PCM counted more than once');
        const replacement = audio.play(music, buffer);
        check(replacement !== a && a.source.onended === null && audio.active.size === 16, 'Replacement mismatch');
        spatial.setEnabled(false);audio.update();
        check(!audio.active.has(spatial) && b.source.onended === null, 'Disabled voice still active');
        for (const e of actors) audio.stop(e);
        check(audio.activePCMBytes === 0, 'Stopped PCM still retained');
        const short = make({spatial:false});audio.play(short,buffer);
        const deadline = performance.now() + 3000;
        while (audio.active.has(short) && performance.now() < deadline) await new Promise(resolve=>setTimeout(resolve,25));
        check(!audio.active.has(short), 'Natural completion timeout');
        check(audio.activePCMBytes === 0, 'Completed PCM still retained');
        const p = audio.dispose();check(p === audio.dispose(), 'Disposal promise mismatch');await p;
        check(ctx.state === 'closed' && audio.active.size === 0 && audio.buses.size === 0, 'Audio resources not released');
        result = {passed:true, sampleRate:ctx.sampleRate, voiceLimit:audio.voiceLimit, capped, replacement:true, disabled:true, naturalEnd:true, sharedPCMBytes:pcmBytes,pcmBudget:audio.pcmBudget,pcmAfter:audio.activePCMBytes,activeAfter:audio.active.size, busesAfter:audio.buses.size, context:ctx.state};
    } catch (error) {
        result = {passed:false,error:String(error)};
    } finally {
        try {await audio.dispose();} catch(error) {result = {...result,passed:false,cleanupError:String(error)};}
    }
    return result;
}
const button=document.getElementById('run'),output=document.getElementById('result');
if(button&&output)button.onclick=async()=>{button.disabled=true;output.textContent='Ejecutando…';try{const result=await auditAudio();output.textContent=JSON.stringify(result,null,2);console.info('Audio native audit JSON',JSON.stringify(result));}finally{button.disabled=false;}};
