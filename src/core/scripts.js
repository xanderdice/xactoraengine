import { assetIdValid } from '../assets/asset-input.js';
// Scripts are explicit component entries; only script components are visited.
export class Script {
    constructor({ engine, entity, attributes }) {
        this.engine = engine;
        this.entity = entity;
        this.attributes = attributes;
    }
}
export class ScriptSystem {
    constructor(engine) {
        this.engine = engine;
        this.records = new Map();
        this.types = new Map();
        this.disposed = false;
    }
    register(asset, Type) {
        if (this.disposed || !assetIdValid(asset) || typeof Type !== 'function') throw Error('Invalid script registration');
        if (this.types.has(asset)) throw Error('Script asset already registered');
        this.types.set(asset, Type);
    }
    unregister(asset) { return this.types.delete(asset); }
    clearRegistrations() { this.types.clear(); }
    // Explicit preparation before simulation. Never load project source in the ECS.
    prepare(root, {validateOnly=false}={}) {
        if (this.disposed || root.destroyed || root.world !== this.engine.world) throw Error('Invalid script root');
        const plan = [];
        for (const c of this.engine.world.components.get('script') || []) {
            if (!c.asset) continue;
            let e=c.entity;while(e && e!==root)e=e.parent;
            if (!e) continue;
            const Type=this.types.get(c.asset);
            if (!Type) throw Error('Script no registrado: '+c.asset);
            if (c.scripts?.length) throw Error('Script already prepared');
            plan.push([c.entity,Type]);
        }
        if (!validateOnly) for (const [entity,Type] of plan) this.add(entity,Type);
        return plan.length;
    }
    add(entity, Type, attributes = {}) {
        if (this.disposed || entity.destroyed || entity.world !== this.engine.world)
            throw Error('Invalid script entity');
        if (typeof Type !== 'function') throw Error('Expected script class');
        const component = entity.getComponent('script') || entity.addComponent('script', { scripts: [] });
        const entry = { type: Type, attributes, enabled: true };
        entity.updateComponent('script', { scripts: [...(component.scripts || []), entry] });
        return entry;
    }
    remove(entity, entry) {
        const component = entity.getComponent('script');
        if (!component?.scripts?.includes(entry)) return false;
        entity.updateComponent('script', { scripts: component.scripts.filter(s => s !== entry) });
        return true;
    }
    attached(r) {
        return !r.entity.destroyed && r.entity.getComponent('script') === r.component && r.component.scripts?.includes(r.entry);
    }
    active(r) {
        return this.attached(r) && r.entity.active && r.component.enabled && r.entry.enabled !== false;
    }
    deactivate(r) {
        if (!r.active) return;
        r.active = false;
        r.instance.onDisable?.();
    }
    destroy(r) {
        this.records.delete(r.entry);
        try { this.deactivate(r); }
        finally { r.instance.destroy?.(); }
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
                if (!c.enabled || !c.entity.active || entry.enabled === false) continue;
                if (typeof entry.type !== 'function') throw Error('Expected script class in script component');
                const instance = new entry.type({ engine: this.engine, entity: c.entity, attributes: entry.attributes || {} });
                this.records.set(entry, { entry, component: c, entity: c.entity, instance, initialized: false, active: false });
            }
        }
    }
    run(hook, ...args) {
        if (this.disposed) return;
        this.sync();
        for (const r of this.records.values()) {
            if (!this.active(r)) { this.deactivate(r); continue; }
            if (!r.initialized) {
                r.initialized = true;
                r.instance.initialize?.();
            }
            if (!this.active(r)) { this.deactivate(r); continue; }
            if (!r.active) {
                r.active = true;
                r.instance.onEnable?.();
            }
            if (this.active(r)) r.instance[hook]?.(...args);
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
            if (c.scripts?.length) c.entity.updateComponent('script',{scripts:[]});
        }
        if (errors.length) throw new AggregateError(errors, 'Script disposal failed');
    }
    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        try { this.clear(); } finally { this.clearRegistrations(); }
    }
}
