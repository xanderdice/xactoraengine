import { assetIdValid } from '../assets/asset-input.js';
// Legacy single-asset documents remain readable. New authored bindings carry
// independent parameters and enable flags without serializing executable classes.
export function scriptBindings(component){
    if(!component)return [];
    if(component.bindings!==undefined)return validateScriptBindings(component.bindings);
    return component.asset?[{asset:component.asset,enabled:true,attributes:{}}]:[];
}
export function validateScriptBindings(value){
    if(!Array.isArray(value)||value.length>64)throw Error('Invalid script bindings');
    return value.map(binding=>{
        if(!binding||Object.getPrototypeOf(binding)!==Object.prototype||Object.keys(binding).some(k=>!['asset','enabled','attributes'].includes(k))||!assetIdValid(binding.asset)||typeof binding.enabled!=='boolean')throw Error('Invalid script binding');
        const attrs=binding.attributes??{};
        if(!attrs||Object.getPrototypeOf(attrs)!==Object.prototype||Object.keys(attrs).length>64)throw Error('Invalid script attributes');
        const entries=Object.entries(attrs);
        for(const [key,v] of entries)if(!/^[A-Za-z_$][\w$]{0,63}$/.test(key)||['__proto__','constructor','prototype'].includes(key)||!(typeof v==='boolean'||typeof v==='string'&&v.length<=4096||typeof v==='number'&&Number.isFinite(v)))throw Error('Invalid script attribute: '+key);
        return {asset:binding.asset,enabled:binding.enabled,attributes:Object.fromEntries(entries)};
    });
}
// Packaged modules are imported only in the selected simulation context.
export async function registerModuleScripts(registry, entries){
    for(const [id,url] of entries){
        try{const {default:Type}=await import(url.href);registry.register(id,Type,url.href);}
        catch(error){throw Error('Script '+url.href+' · import: '+String(error?.message??error),{cause:error});}
    }
}
// Only constructed on an error; the successful simulation path keeps its cadence.
function scriptFailure(entry,actant,callback,error){
    const file=entry.file??entry.asset??entry.type?.name??'anonymous script';
    return Error(`Script ${file} · Actante ${actant.name} (${actant.guid}) · ${callback}: ${String(error?.message??error)}`,{cause:error});
}
// Scripts are explicit component entries; only script components are visited.
export class Script {
    constructor({ engine, actant, attributes }) {
        this.engine = engine;
        this.actant = actant;
        this.attributes = attributes;
    }
}
export class ScriptSystem {
    constructor(engine) {
        this.engine = engine;
        this.records = new Map();
        this.types = new Map();
        this.sources = new Map();
        this.disposed = false;
    }
    register(asset, Type, file = null) {
        if (this.disposed || !assetIdValid(asset) || typeof Type !== 'function') throw Error('Invalid script registration');
        if (this.types.has(asset)) throw Error('Script asset already registered');
        this.types.set(asset, Type);
        if(file!==null)this.sources.set(asset,file);
    }
    unregister(asset) { this.sources.delete(asset);return this.types.delete(asset); }
    clearRegistrations() { this.sources.clear();this.types.clear(); }
    // Explicit preparation before simulation. Never load project source in the ECS.
    prepare(root, {validateOnly=false}={}) {
        if (this.disposed || root.destroyed || root.world !== this.engine.world) throw Error('Invalid script root');
        const plan = [];
        for (const c of this.engine.world.components.get('script') || []) {
            const bindings=scriptBindings(c);if(!bindings.length)continue;
            let e=c.actant;while(e && e!==root)e=e.parent;
            if (!e) continue;
            if (c.scripts?.length) throw Error('Script already prepared');
            for(const binding of bindings){
                const Type=this.types.get(binding.asset);
                if(!Type)throw Error('Script no registrado: '+binding.asset);
                plan.push([c.actant,Type,binding]);
            }
        }
        if (!validateOnly) for (const [actant,Type,binding] of plan) {
            const entry=this.add(actant,Type,binding.attributes,binding.enabled);
            entry.asset=binding.asset;entry.file=this.sources.get(binding.asset);
        }
        return plan.length;
    }
    add(actant, Type, attributes = {}, enabled = true) {
        if (this.disposed || actant.destroyed || actant.world !== this.engine.world)
            throw Error('Invalid script actant');
        if (typeof Type !== 'function') throw Error('Expected script class');
        const component = actant.getComponent('script') || actant.addComponent('script', { scripts: [] });
        const entry = { type: Type, attributes, enabled };
        actant.updateComponent('script', { scripts: [...(component.scripts || []), entry] });
        return entry;
    }
    remove(actant, entry) {
        const component = actant.getComponent('script');
        if (!component?.scripts?.includes(entry)) return false;
        actant.updateComponent('script', { scripts: component.scripts.filter(s => s !== entry) });
        return true;
    }
    attached(r) {
        return !r.actant.destroyed && r.actant.getComponent('script') === r.component && r.component.scripts?.includes(r.entry);
    }
    active(r) {
        return this.attached(r) && r.actant.active && r.component.enabled && r.entry.enabled !== false;
    }
    deactivate(r) {
        if (!r.active) return;
        r.active = false;
        r.elapsed = r.phase = 0;
        try { r.instance.onDisable?.(); } catch(error) { throw scriptFailure(r.entry,r.actant,'onDisable',error); }
    }
    destroy(r) {
        this.records.delete(r.entry);
        let disabledError;
        try { this.deactivate(r); } catch(error){disabledError=error;}
        try { r.instance.onDestroy?.(); } catch(error){
            const failure=scriptFailure(r.entry,r.actant,'onDestroy',error);
            if(disabledError)throw new AggregateError([disabledError,failure],disabledError.message+'\n'+failure.message);
            throw failure;
        }
        if(disabledError)throw disabledError;
    }
    releaseDetached() {
        for (const r of this.records.values()) if (!this.attached(r)) this.destroy(r);
    }
    sync() {
        this.releaseDetached();
        for (const c of this.engine.world.components.get('script') || []) {
            for (const entry of c.scripts || []) {
                const existing = this.records.get(entry);
                if (existing) {
                    if (existing.component !== c) throw Error('Script entries cannot be shared between entities');
                    continue;
                }
                if (!c.enabled || !c.actant.active || entry.enabled === false) continue;
                if (typeof entry.type !== 'function') throw Error('Expected script class in script component');
                let instance;
                try { instance = new entry.type({ engine: this.engine, actant: c.actant, attributes: entry.attributes || {} }); }
                catch(error){throw scriptFailure(entry,c.actant,'constructor',error);}
                const updates = typeof instance.onUpdate === 'function';
                if(['initialize','fixedUpdate','update','postUpdate','destroy'].some(name=>typeof instance[name]==='function'))throw Error('Legacy script callbacks unsupported; use onInitialize, onUpdate and onDestroy');
                const hz = entry.type.updateHz??(updates?this.engine.scriptHz:undefined);
                if (hz !== undefined && (!updates || !Number.isFinite(hz) || hz <= 0 || hz > 1 / this.engine.clock.step + 1e-9)) throw Error('Invalid unified script updateHz');
                const record = { entry, component: c, actant: c.actant, instance, updates, interval: hz === undefined ? 0 : 1/hz, elapsed: 0, phase: 0, dt: 0, initialized: false, active: false };
                Object.defineProperty(instance, 'dt', { get: () => record.dt, enumerable: false });
                this.records.set(entry, record);
            }
        }
    }
    step(dt) {
        if (this.disposed) return;
        if(!Number.isFinite(dt)||dt<=0)throw Error('Invalid script simulation step');
        this.sync();
        for (const r of this.records.values()) {
            if (!this.active(r)) { this.deactivate(r); continue; }
            if (!r.initialized) {
                r.initialized = true;
                try { r.instance.onInitialize?.(); } catch(error){throw scriptFailure(r.entry,r.actant,'onInitialize',error);}
            }
            if (!this.active(r)) { this.deactivate(r); continue; }
            if (!r.active) {
                r.active = true;
                try { r.instance.onEnable?.(); } catch(error){throw scriptFailure(r.entry,r.actant,'onEnable',error);}
            }
            if (this.active(r)) {
                if (r.updates) {
                    r.elapsed += dt;
                    r.phase += dt;
                    if (r.phase + 1e-9 >= r.interval) {
                        r.dt = r.elapsed;
                        r.elapsed = 0;
                        r.phase = r.interval ? Math.max(0, r.phase - r.interval) : 0;
                        const world=this.engine.world,previous=world.scriptDelta;
                        world.scriptDelta=r.dt;
                        try { r.instance.onUpdate(); }
                        catch(error){throw scriptFailure(r.entry,r.actant,'onUpdate',error);}
                        finally { world.scriptDelta=previous; }
                    }
                }
            }
            if (!this.active(r)) this.deactivate(r);
        }
        this.releaseDetached();
    }
    clear({detach=false}={}) {
        const errors = [];
        for (const r of this.records.values()) {
            try { this.destroy(r); } catch (err) { errors.push(err); }
        }
        // Stop discards all runtime entries, including those reparented outside the checkpoint.
        if (detach) for (const c of this.engine.world.components.get('script') || []) {
            if (c.scripts?.length) c.actant.updateComponent('script',{scripts:[]});
        }
        if (errors.length) throw new AggregateError(errors, 'Script disposal failed: '+errors.map(error=>error.message).join('\n'));
    }
    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        try { this.clear(); } finally { this.clearRegistrations(); }
    }
}
