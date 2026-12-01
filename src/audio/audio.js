export const audioBuses = Object.freeze(['master', 'music', 'sfx', 'voice']);
export const isAudioAsset = path => /\.(wav|mp3|ogg|m4a|flac|aac)$/i.test(path);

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
        this.active = new Map();
        this.buses = new Map();
        this.disposed = false;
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
        const voice = { source: null, gain: null, panner: null, clip:c.clip };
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
            const m = actant.transform.update();
            voice.panner.positionX.value = m[12];
            voice.panner.positionY.value = m[13];
            voice.panner.positionZ.value = -m[14];
        }
    }
    update() {
        if (!this.context || this.disposed) return;
        for (const c of this.world.query('audioListener')) {
            const m = c.actant.transform.update(), l = this.context.listener;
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
            break;
        }
        for (const [e, v] of this.active) {
            const c=e.getComponent('audioSource');
            if (!e.active || !c?.enabled || c.clip!==v.clip) this.stop(e);
            else this.updateVoice(e, v);
        }
    }
    dispose() {
        if (this.disposed) return this.disposal;
        this.disposed = true;
        for (const e of this.active.keys()) this.stop(e);
        for (const bus of this.buses.values()) bus.disconnect();
        this.buses.clear();
        const ctx = this.context;
        this.context = null;
        this.master = null;
        return this.disposal = ctx ? ctx.close() : Promise.resolve();
    }
}
