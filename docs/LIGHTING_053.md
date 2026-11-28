# 0.5.3 — Generated UV2 in imported indirect lightmaps (B)

- Native 0.5.2 Lighting Lab: 77 passed, 0 blocking, 1 known experimental UV2 LOD failure, 8 skipped. Two imported receivers share one RGB9E5 atlas (512 B), exact HDR restoration and moved fallback, zero added draws/dispatches, owner release. Textured bounce remains exact at 789 rays. GPU post P50/P95 0.524288/1.507328 ms; CPU render P95 0.365 ms. 96 callbacks, no moving frames, no gaps >25 ms. No causal timing comparison; mobile and 600 s gates open.
- `bakeStaticGLBLightmaps` now accepts eligible rigid primitives without TEXCOORD_1. The existing page planner generates UV2 once per unique geometry; the producer preserves the exact chart UVs and remapped corner indices used by that bake. Optional `layouts` in the in-memory version 1 package; authored-only packages remain compatible. No runtime unwrap or duplicate generator. GLB source hash remains mandatory.
- Import validates layout identity, typed arrays, range, geometry budget (8 MiB generated geometry), device buffer limits and receiver membership before GPU upload. Each generated vertex is reconstructed exclusively from the original corner mapping, preserving position, normal, UV0, triangle order and winding. Staged replacements commit only after every layout succeeds; invalid layout uses original geometry and realtime lighting. Shared mesh, material and texture ownership unchanged. Late atlas/material failure preserves realtime materials but can retain generated geometry; the non-partitioned UV2 path and default UV2 autoLOD restriction still apply. Budget measures logical payload, not transient JS/driver memory. Source hash does not bind external illumination. Packages are trusted authored data, not proof of chart validity for arbitrary edits.
- Tests: real GLB without receiver UV2, exact uploaded corner attributes and indices, one layout for two receivers, clone lifetime, five invalid layout cases and folded seam (4→6 vertices, same two triangles). Plane fixture geometry 140→172 B (+22.86% vs no UV2), 44 B layout payload, 1024 B nominal atlas budget unchanged vs authored fixture. Folded seam geometry 140→252 B (+80%, includes UV2). Node 617/617, 216 syntax checks. Core 84 JS, 674745→677936 B (+0.473%), sum individual gzip 233489→234337 B (+0.363%). Two core files modified, no new shaders, managers or frame algorithms. Existing native static GLB audit now covers authored and generated input, HDR toggles, move fallback, restoration, commands and release. Native 0.5.3 pending.
- START.bat port 8503. Run static GLB transport audit in Lighting Lab first. Next: persist packages (bounded format), regional residency, external lighting invalidation, dynamic receiver GI and lightmapped LOD/impostors. Path Tracing Baker deferred.

## API

```js
const result = await bakeStaticGLBLightmaps(input, {
    selectReceiver: s => s.material === 0, // example selection, not a core rule
    tileWidth: 32, padding: 3, texelsPerUnit: 2, samples: 64
});
const model = await engine.loadGLB(input, { bakedLightmaps: result.package });
// Unsupported/insufficient chart layouts fail closed offline; inspect admitted/warnings.
```
