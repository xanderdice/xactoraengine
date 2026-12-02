export const audioBuses = Object.freeze(['master', 'music', 'sfx', 'voice']);
export const isAudioAsset = path => /\.(wav|mp3|ogg|m4a|flac|aac)$/i.test(path);

// Authored clip intent is identical in both simulation contexts. Native nodes
// remain on the Web Audio owner. One bounded, ordered batch per exchange.
const MAX_AUDIO_COMMANDS = 256;
export class AudioClipCommands {
    constructor(world, beforeCommand = null) {
        this.world = world;
        this.beforeCommand = beforeCommand;
        this.queue = [];
    }
    get hasPending() { return this.queue.length>0; }
    enqueue(command, actant = null) {
        this.beforeCommand?.(actant);
        if(this.queue.length >= MAX_AUDIO_COMMANDS) throw Error('Audio command budget exceeded');
        this.queue.push({command,actant,source:actant?.getComponent('audioSource')});
    }
    playClip(actant) {
        const c = actant?.getComponent('audioSource');
        if(actant?.world !== this.world || !actant.active || !c?.enabled || !c.clip) throw Error('No active audio clip');
        this.enqueue({type:'play',guid:actant.guid,clip:c.clip},actant);
    }
    stopClip(actant) {
        if(actant?.world !== this.world) throw Error('Invalid audio source');
        if(actant.destroyed||!actant.getComponent('audioSource'))return;
        this.enqueue({type:'stop',guid:actant.guid},actant);
    }
    setClipBusVolume(bus, volume) {
        if(!audioBuses.includes(bus) || !Number.isFinite(volume) || volume<0 || volume>1) throw Error('Invalid audio bus volume');
        this.enqueue({type:'bus',bus,volume});
    }
    invalidate(actant) {
        if(this.hasPending)this.queue=this.queue.filter(entry=>entry.command.type!=='play'||entry.actant!==actant);
    }
    drain() {
        if(!this.queue.length) return undefined;
        const batch=this.queue;this.queue=[];
        const commands=[];
        for(const {command,actant,source} of batch){
            if(actant){
                const c=actant.getComponent('audioSource');
                if(!c||actant.destroyed||this.world.guids.get(actant.guid)!==actant)continue;
                if(command.type==='play'&&(c!==source||!actant.active||!c.enabled||c.clip!==command.clip))continue;
            }
            commands.push(command);
        }
        return commands.length?commands:undefined;
    }
}

function validClipOwner(actant,clip,source){return actant.active&&source.enabled&&actant.getComponent('audioSource')===source&&source.clip===clip;}

// Web Audio exposes PCM as 32-bit floats, one array per channel.
function pcmBytes(buffer) {
    const {length, numberOfChannels} = buffer ?? {};
    const bytes = length * numberOfChannels * 4;
    if (!Number.isSafeInteger(length) || length <= 0 ||
        !Number.isSafeInteger(numberOfChannels) || numberOfChannels <= 0 ||
        !Number.isSafeInteger(bytes)) throw Error('Invalid audio buffer');
    return bytes;
}

export class AudioSystem {
    constructor(world, resourcePolicy = null) {
        this.world = world;
        this.resourcePolicy = resourcePolicy;
        this.context = null;
        this.unlocked = false;
        this.remoteMatrices = null;
        this.active = new Map();
        this.buses = new Map();
        this.disposed = false;
        this.clipCommands = new AudioClipCommands(world);
        this.pendingClips = new Map();
        this.pendingBusVolumes = new Map();
        this.clipLoad = null;
        this.clipLoader = null;
        this.clipFailure = null;
    }
    // A package supplies its existing GUID-based asset loader. These synchronous
    // requests never return native AudioBufferSourceNodes to gameplay scripts.
    playClip(actant) { if(!this.clipLoader||this.disposed)throw Error('Authored audio clip loader unavailable');this.clipCommands.playClip(actant); }
    stopClip(actant) { if(this.disposed)throw Error('Audio system disposed');this.clipCommands.stopClip(actant); }
    setClipBusVolume(bus, volume) { if(this.disposed)throw Error('Audio system disposed');this.clipCommands.setClipBusVolume(bus,volume); }
    get needsUpdate() {return !!(this.context||this.clipCommands.hasPending||this.pendingClips.size||this.pendingBusVolumes.size||this.clipLoad||this.clipFailure);}
    cancelPendingClip(actant) {
        this.pendingClips.delete(actant);
        if(this.clipLoad?.actant===actant) this.clipLoad.abort.abort();
    }
    cancelClipCommands() {
        this.clipCommands.drain();
        this.pendingClips.clear();this.pendingBusVolumes.clear();
        this.clipLoad?.abort.abort();
    }
    acceptClipCommands(batch, remote = false) {
        if(batch===undefined)return;
        if(this.disposed||!Array.isArray(batch)||batch.length>MAX_AUDIO_COMMANDS)throw Error('Invalid audio command batch');
        // Validate identities and the resulting queue budget before effects.
        const next=new Set(this.pendingClips.keys());
        const commands=batch.map(c=>{
            if(!c||typeof c!=='object')throw Error('Invalid audio command');
            if(c.type==='bus'&&Object.keys(c).length===3&&audioBuses.includes(c.bus)&&Number.isFinite(c.volume)&&c.volume>=0&&c.volume<=1)return [c,null,null];
            if(!((c.type==='stop'&&Object.keys(c).length===2)||(c.type==='play'&&Object.keys(c).length===3&&typeof c.clip==='string'&&c.clip)))throw Error('Invalid audio command');
            const a=this.world.guids.get(c.guid),source=a?.getComponent('audioSource');
            if(!source||a.destroyed)throw Error('Invalid audio command target');
            if(remote&&!this.remoteMatrices?.has(a))throw Error('Invalid audio command target');
            next.delete(a);
            if(c.type==='stop'||!a.active||!source.enabled||source.clip!==c.clip)return [c,a,null];
            if(!this.clipLoader)throw Error('Authored audio clip loader unavailable');
            next.add(a);
            if(next.size>this.voiceLimit)throw Error('Audio pending voice budget exceeded');
            return [c,a,source];
        });
        for(const [c,a,source] of commands){
            if(c.type==='bus'){this.pendingBusVolumes.set(c.bus,c.volume);continue;}
            if(!a)continue;
            this.cancelPendingClip(a);
            if(c.type==='stop')this.stop(a);
            else if(source)this.pendingClips.set(a,{clip:c.clip,source});
        }
    }
    // Apply commands and invalidate old voice/clip owners even if several fixed
    // steps occur before the next presentation. No native decode in this phase.
    fixedStep() {
        if(this.disposed)return;
        if(this.clipCommands.hasPending)this.acceptClipCommands(this.clipCommands.drain());
        for(const [a,{clip,source}] of this.pendingClips)if(!validClipOwner(a,clip,source))this.cancelPendingClip(a);
        if(this.clipLoad){const {actant,clip,source,abort}=this.clipLoad;if(!validClipOwner(actant,clip,source))abort.abort();}
        for(const [a,v] of this.active)if(!validClipOwner(a,v.clip,v.component))this.stop(a);
    }
    updateClips(allowPlayback) {
        // Retain bounded intent until an explicit gesture unlocks the context.
        // Manual stepping or a paused game never starts audible playback.
        if(!allowPlayback||this.context?.state!=='running')return;
        for(const [bus,volume] of this.pendingBusVolumes)this.setBusVolume(bus,volume);
        this.pendingBusVolumes.clear();
        if(this.clipLoad||!this.pendingClips.size)return;
        const [actant,request]=this.pendingClips.entries().next().value;
        this.pendingClips.delete(actant);
        const abort=new AbortController(),load={actant,...request,abort};this.clipLoad=load;
        // At most one native decode from scripted intent is in flight, even if
        // stop/replacement cancels a decode which cannot be interrupted natively.
        void Promise.resolve().then(()=>{abort.signal.throwIfAborted();return this.clipLoader(actant,{signal:abort.signal});}).catch(error=>{
            if(!abort.signal.aborted)this.clipFailure=error;
        }).finally(()=>{if(this.clipLoad===load)this.clipLoad=null;});
    }
    get voiceLimit() {
        return this.resourcePolicy?.audioVoiceBudget() ?? 32;
    }
    get pcmBudget() {
        // Independent resident-audio allowance, using the existing decoded size policy.
        return this.resourcePolicy?.decodedImportBudget() ?? 128 * 1024 * 1024;
    }
    get activePCMBytes() {
        return this.#countPCMBytes();
    }
    #countPCMBytes(replacing = null, candidate = null) {
        const buffers = new Set();
        if (candidate !== null) buffers.add(candidate);
        for (const [actant, voice] of this.active) {
            if (actant !== replacing) buffers.add(voice.source.buffer);
        }
        let bytes = 0;
        for (const buffer of buffers) bytes += pcmBytes(buffer);
        return bytes;
    }
    async unlock() {
        if (this.disposed) throw Error('Audio system disposed');
        if (!this.context) {
            const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
            if (!Audio) throw Error('Web Audio unavailable');
            const ctx = new Audio();
            try {
                this.master = ctx.createGain();
                this.master.connect(ctx.destination);
                this.buses.set('master', this.master);
                this.context = ctx;
            } catch (error) {
                await ctx.close().catch(() => {});
                throw error;
            }
        }
        const ctx = this.context;
        await ctx.resume();
        if (this.disposed) throw Error('Audio system disposed');
        this.unlocked=true;
        return ctx;
    }
    async decode(arrayBuffer) {
        const ctx = await this.unlock();
        const buffer = await ctx.decodeAudioData(arrayBuffer);
        if (this.disposed) throw Error('Audio system disposed');
        return buffer;
    }
    bus(name) {
        if (!audioBuses.includes(name)) throw Error('Unknown audio bus');
        if (!this.context || this.disposed) throw Error('Unlock audio first');
        let node = this.buses.get(name);
        if (!node) {
            node = this.context.createGain();
            node.connect(this.master);
            this.buses.set(name, node);
        }
        return node;
    }
    setBusVolume(name, volume) {
        if (!Number.isFinite(volume) || volume < 0 || volume > 1) throw Error('Invalid audio bus volume');
        this.bus(name).gain.value = volume;
    }
    play(actant, buffer, options = {}) {
        if (this.disposed || !this.context || this.context.state !== 'running')
            throw Error('Unlock audio from a user gesture first');
        const c = actant.getComponent('audioSource');
        if (actant.world !== this.world || !c?.enabled || !actant.active)
            throw Error('No active audioSource');
        if (!this.active.has(actant) && this.active.size >= this.voiceLimit)
            throw Error('Audio voice budget exceeded');
        // Admit the resulting set of unique buffers before creating any audio nodes.
        // Keep the previous voice alive if admission or start fails.
        if (buffer == null) throw Error('Invalid audio buffer');
        if (this.#countPCMBytes(actant, buffer) > this.pcmBudget)
            throw Error('Audio aggregate decoded budget exceeded');
        const output = this.bus(options.bus ?? c.bus ?? 'master');
        const ctx = this.context;
        const voice = { source: null, gain: null, panner: null, clip:c.clip, component:c };
        try {
            voice.source = ctx.createBufferSource();
            voice.gain = ctx.createGain();
            voice.source.buffer = buffer;
            voice.source.loop = options.loop ?? c.loop ?? false;
            voice.source.connect(voice.gain);
            if (c.spatial !== false) {
                const panner = voice.panner = ctx.createPanner();
                panner.panningModel = 'HRTF';
                panner.distanceModel = 'inverse';
                panner.refDistance = c.refDistance ?? 1;
                panner.maxDistance = c.maxDistance ?? 100;
                panner.rolloffFactor = c.rolloff ?? 1;
                voice.gain.connect(panner);
                panner.connect(output);
            } else {
                voice.gain.connect(output);
            }
            this.updateVoice(actant, voice);
            voice.source.onended = () => {
                if (this.active.get(actant) === voice) this.active.delete(actant);
                this.disconnectVoice(voice);
            };
            voice.source.start();
        } catch (error) {
            this.disconnectVoice(voice);
            throw error;
        }
        this.stop(actant);
        this.active.set(actant, voice);
        return voice;
    }
    disconnectVoice(voice) {
        if (voice.source) voice.source.onended = null;
        voice.source?.disconnect();
        voice.gain?.disconnect();
        voice.panner?.disconnect();
    }
    stop(actant) {
        const voice = this.active.get(actant);
        if (!voice) return;
        this.active.delete(actant);
        this.disconnectVoice(voice);
        try { voice.source.stop(); } catch {}
    }
    updateVoice(actant, voice) {
        const c = actant.getComponent('audioSource');
        const volume = c?.volume ?? 1;
        if (voice.gain.gain.value !== volume) voice.gain.gain.value = volume;
        if (voice.panner) {
            const m = this.remoteMatrices?.get(actant) ?? actant.transform.updateSimulation();
            voice.panner.positionX.value = m[12];
            voice.panner.positionY.value = m[13];
            voice.panner.positionZ.value = -m[14];
        }
    }
    update({allowPlayback=true}={}) {
        if(this.disposed)return;
        if(this.clipFailure){const error=this.clipFailure;this.clipFailure=null;throw error;}
        this.fixedStep();
        if(this.pendingClips.size||this.pendingBusVolumes.size)this.updateClips(allowPlayback);
        if (!this.context) return;
        let listener;
        if(this.remoteMatrices){
            for(const a of this.remoteMatrices.keys()){
                const c=a.getComponent('audioListener');
                if(a.active&&c?.enabled){listener=c;break;}
            }
        }else listener=this.world.query('audioListener').next().value;
        if(listener){
            const c=listener,m=this.remoteMatrices?.get(c.actant)??c.actant.transform.updateSimulation(),l=this.context.listener;
            const x = c.target ? c.target[0] - m[12] : m[8];
            const y = c.target ? c.target[1] - m[13] : m[9];
            const z = c.target ? c.target[2] - m[14] : m[10];
            const len = Math.hypot(x, y, z) || 1;
            l.positionX.value = m[12];
            l.positionY.value = m[13];
            l.positionZ.value = -m[14];
            l.forwardX.value = x / len;
            l.forwardY.value = y / len;
            l.forwardZ.value = -z / len;
            l.upX.value = 0;
            l.upY.value = 1;
            l.upZ.value = 0;
        }
        for (const [e, v] of this.active) this.updateVoice(e,v);
    }
    dispose() {
        if (this.disposed) return this.disposal;
        this.disposed = true;
        this.cancelClipCommands();this.unlocked=false;
        this.remoteMatrices = null;
        for (const e of this.active.keys()) this.stop(e);
        for (const bus of this.buses.values()) bus.disconnect();
        this.buses.clear();
        const ctx = this.context;
        this.context = null;
        this.master = null;
        return this.disposal = ctx ? ctx.close() : Promise.resolve();
    }
}
