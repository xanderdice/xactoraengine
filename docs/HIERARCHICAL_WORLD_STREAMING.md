# Hierarchical World Streaming — 0.3.27

## Scope and design decisions

This is the first **Merged Mesh** HLOD stage, not a simplified mesh hierarchy or virtualized geometry. Static opaque GLB primitives eligible for the 0.3.26 spatial partition automatically get an optional two-level exact hierarchy of spatially neighboring pages, independent of the demo scene. Groups contain 2–4 disjoint leaf pages of the same original primitive/material, retain all eight original vertex attributes, triangle multiplicity and winding, and share one backing vertex array with their leaves. Only the remapped parent index array adds persistent CPU payload (at most 25% of detailed geometry bytes, subject to the existing global source budget). Parents are capped at 256 KiB per upload. Worker preparation remains bounded; synchronous fallback is limited to small input by the existing policy. No new shaders, GPU passes or npm packages.

The runtime selects a compact distant parent when all its children are within the desired residency range, based on the projected world-space bounding diameter and quality profile (64/96/160 px for quality/balanced/performance); 25% exit hysteresis reduces oscillation. This is a screen-footprint heuristic, **not** a measured simplification error. An exact parent preserves all triangles, so this stage reduces render units, not triangles or stable GPU geometry bytes. It can worsen culling granularity or use additional CPU memory, and its real draw/dispatch/energy benefit must be benchmarked. The hierarchy is optional and may be rejected under source budget constraints.

Parent and children are not rendered simultaneously within a source. The old representation remains attached until all requested replacement pages have been uploaded. The scheduler budgets stable coverage first, then uses spare capacity for transition overlap; if overlap does not fit, it retains the current representation and reports `transitionBlocked`. A genuine residency-budget contraction may still force eviction, and teleporting to previously unloaded content can still expose missing regions. Clones share each mesh allocation but choose their representations independently. Both managers use the original shared geometry budget; the frame loop still limits uploads to one region/page across them. Physics, scripts, character animation and colliders are not unloaded with render pages.

## Visibility priority

`StreamingVisibility` is shared by the two core managers. It builds camera planes from the current camera transform/target, render aspect, near/far and FOV. Imported geometry uses conservative transformed AABBs. Procedural providers can optionally supply conservative world-space bounds per chunk, otherwise only a coarse horizontal directional hint is used. Nearest chunks are protected against demotion. Known visible/unknown candidates retain normal priority; outside and fully box-occluded candidates receive distance-squared scheduling penalties of 2x and 4x respectively. Admission and eviction remain distance/budget based, not controlled by visibility. This deliberately does not guarantee that only visible content is resident. Pending procedural commits are prioritized as well as new requests. No synchronous GPU readback, no extra Hi-Z generation, no arbitrary bounding-box occluders, no physics-derived occluders. The existing GPU Hi-Z still handles final render culling independently. Only verified solid opaque box meshes explicitly marked as occluders are reused for the CPU cone test. Scan is bounded to the first 128 registered render components, eight certified candidates and a 100 ms discovery interval; missing occluders simply reduce the benefit. Current transformed cones are recomputed on view changes; stationary visibility hints may lag changes by up to the discovery interval. Uncertain bounds fail open, and hints never unconditionally remove geometry. Cached visibility is a hint, not a correctness dependency.

## API

```js
const model = await engine.loadGLB('world.glb'); // automatic when eligible
// Opt out of proxy preparation while retaining ordinary streaming:
const detail = await engine.loadGLB('world.glb', { streamingOptions: { hlod: false } });
// A/B test runtime representation; pre-existing overlap must still fit the budget.
engine.staticStreaming.hlodEnabled = false;
console.log(engine.staticStreaming.report().hlod);
console.log(engine.staticStreaming.report().priority);
// Generic procedural data: optional conservative bounds, NOT scene-specific logic.
engine.visualStreaming.configure({
  chunkSize: 64, source: loadChunk,
  bounds: (x,z) => ({low:[x*64,minY,z*64], high:[(x+1)*64,maxY,(z+1)*64]})
});
```

`sourceBytes` includes extra proxy indices; `detailSourceBytes` is the full detailed partition baseline. `residentPages`/`residentTriangles` count all GPU allocations including overlap; `hlod.activeRenderPages`/`activeTriangles` count attached representations (per instance). These are not GPU-visible triangles or measured draw calls. `hlod.transitionBlocked` is the current planning result; it is not a failure count. `geometryReductionPercent` in the legacy GLB audit remains based on detailed partition bytes to preserve comparable results.

## Remaining work and acceptance

- True simplified parent proxies with locked/shared borders and validated geometric/silhouette/UV/normal error; screen-space error, parent coverage at greater distances and coarse fallback for unloaded detail. Current exact merge is intentionally not a simplification algorithm. No automatic HLOD grouping across separate GLB primitives/materials, City objects or procedural terrain yet. The priority system is shared, but procedural HLOD requires a provider-independent hierarchy/LOD contract and seam-safe generation.
- Camera-only residency selection still needs independent shadow/multicamera/reflection coverage; never use occlusion alone as a residency veto. Do not treat proxy bounds as guaranteed solid occluders. A future optional GPU visibility feedback path may test unresident cell bounds with existing Hi-Z and compact asynchronous readback; invalidate on teleport/rotation/occluder changes, keep a grace window and measure whether the added work is beneficial, especially on mobile. No second depth prepass solely for streaming.
- GLB import is still monolithic in CPU memory; production offline partition/proxy caches and range/page-based IO are separate work. Avoid expensive preprocessing at every startup. Texture/material streaming and total device memory remain separate tasks.
- `hierarchicalStreamingAudit` runs from all demos. It verifies allocation, exact triangle-count coverage each transition, clones, refinement, request order with a certified wall, reveal, independent physics and release. Native GPU allocations in browser, not pixel comparison or GPU timer. Node runs use real Worker threads and simulated buffers. Render-image regression and sustained GPU/CPU A/B on actual low-end mobiles are required before claiming FPS improvement.

## Research references

- Epic Games, World Partition HLOD (Instancing / Merged Mesh / Simplified Mesh): https://dev.epicgames.com/documentation/unreal-engine/world-partition-hierarchical-level-of-detail-in-unreal-engine
- Epic Games, Visibility and Occlusion Culling: https://dev.epicgames.com/documentation/en-us/unreal-engine/visibility-and-occlusion-culling-in-unreal-engine
- Unity 6 URP, GPU Occlusion Culling: https://docs.unity.com/en-us/engine/6000.0/manual/analysis/graphics-performance-profiling/in-urp/gpu-culling
- OGC 3D Tiles 1.1, geometric error / screen-space error and replacement refinement: https://docs.ogc.org/cs/22-025r4/22-025r4.html

These references informed the design; no external engine implementation code was copied. RAGE internals were not assumed.
