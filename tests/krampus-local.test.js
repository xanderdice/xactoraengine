import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseGLB, loadGLB } from '../src/assets/glb.js';
import { World } from '../src/core/world.js';

// Local diagnostic: supply KRAMPUS_GLB_PATH to test the user's real asset.
test('real Krampus GLB shares one mesh among three instantiated models', async (t) => {
    const path = process.env.KRAMPUS_GLB_PATH || new URL('../editor/public/audits/assets/lod-sample.glb', import.meta.url);
    const bytes = await readFile(path);
    const parsed = parseGLB(bytes);
    assert.ok(parsed.json.meshes.length >= 1);
    assert.ok(parsed.json.meshes[0].primitives.length >= 1);
    if (process.env.KRAMPUS_GLB_PATH) {
        assert.equal(parsed.json.meshes.length, 1);
        assert.equal(parsed.json.accessors[parsed.json.meshes[0].primitives[0].indices].count / 3, 800000);
    }
    const world = new World();
    let uploaded = 0;
    const borrowedMaterial = {};
    const renderer = { materials: new Set([borrowedMaterial]),
        createMesh(geometry) {
            uploaded++;
            return { radius: geometry.radius, indexCount: geometry.indices.length, lod: null };
        },
        createMaterial(options) { return options; }
    };
    const engine = { world, renderer, createActant: name => world.createActant(name) };
    const original = await loadGLB(engine, bytes, { autoLOD: false, autoImpostor: false, streaming: false,
        ...(process.env.KRAMPUS_GLB_PATH ? {materialOverrides: new Map([[0, borrowedMaterial]])} : {}) });
    const a = original.instantiate({ name: 'Krampus A' });
    const b = original.instantiate({ name: 'Krampus B' });
    try {
        assert.equal(uploaded, original.meshes.length);
        assert.ok(original.meshes.length >= 1);
        assert.strictEqual(a.meshes[0], original.meshes[0]);
        assert.strictEqual(b.meshes[0], original.meshes[0]);
        assert.equal([...world.query('render')].length, 3 * parsed.json.nodes.filter(node => node.mesh !== undefined).length * parsed.json.meshes[0].primitives.length);
    } finally {
        b.destroy();
        a.destroy();
        original.destroy();
    }
});
