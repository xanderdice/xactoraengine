export class RenderGraph {
    constructor() {
        this.passes = new Map();
        this.order = [];
        this.dirty = true;
    }
    add(name, { after = [], run, enabled = () => true }) {
        if (this.passes.has(name))
            throw Error(`Duplicate pass ${name}`);
        this.passes.set(name, { name, after, run, enabled });
        this.dirty = true;
        return this;
    }
    compile() {
        const visiting = new Set(), done = new Set(), out = [];
        const visit = name => {
            if (done.has(name))
                return;
            if (visiting.has(name))
                throw Error('Render graph cycle');
            const p = this.passes.get(name);
            if (!p)
                throw Error(`Missing pass ${name}`);
            visiting.add(name);
            for (const d of p.after)
                visit(d);
            visiting.delete(name);
            done.add(name);
            out.push(p);
        };
        for (const n of this.passes.keys())
            visit(n);
        this.order = out;
        this.dirty = false;
        return out.map(p => p.name);
    }
    execute(ctx) {
        if (this.dirty)
            this.compile();
        for (const p of this.order)
            if (p.enabled(ctx))
                p.run(ctx);
    }
}
