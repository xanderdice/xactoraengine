# World streaming: engine-owned architecture (requirements)

**Checkpoint .146:** la cámara proyectada por Worker dirige el mismo turno `Engine.updateStreaming(camera)` del hilo principal, incluidas celdas GLB nativas estáticas y proveedor procedural. Preparación en Workers existentes mediante transferibles; retirada por fence. Prueba HTTP real y aceptación física pendiente: [EDITOR_09146.md](EDITOR_09146.md). La descarga inicial monolítica no es streaming de red por celda. Las notas históricas siguientes no describen todas las capacidades actuales.


Scene examples supply content, never their own residency, performance scheduler, or automatic quality policy. The core must work with arbitrary static geometry, procedural sources, imported GLB worlds, and mixed scenes. Device tiers are capability/budget hints, not fixed per-scene tuning. Preserve JS ES modules, WGSL, no mandatory external runtime dependencies.

## Current state (0.3.26)

- First stage of generic GLB static residency now implemented, independent of demo scene. See `SMART_WORLD_STREAMING.md`. The prior 0.3.25+fix.1 reports confirmed all three async audits. Remaining gates include broader asset classification, globally fair scheduling, seam-safe LOD and coarse fallback, shadow/multiview residency, offline packages and texture/instance streaming.

## Previous state (0.3.25+fix.1)

- `Engine` owns and updates `VisualStreaming`; `configure` installs one provider, replacing the previous one. Procedural Mountain explicitly supplies geometry and material mapping. Shared mesh descriptors only stream instances, not the original asset's GPU buffers. Owned chunk geometry is created without per-chunk LOD/impostor support. Static GLB import (`src/assets/glb.js`) creates GPU meshes eagerly and can request auto LOD/impostors; it does not register a world-region provider or partition a large primitive. No automatic streaming of arbitrary GLB worlds yet.
- Mountain is a workload, not a requirement for streaming. Current terrain source is a specific procedural height function. Its sample count, extent and material are content, not universal policy. Physical residency is independent.
- Hotfix is limited to the async audit wait condition. Browser/GPU validation still required.

## Next implementation gates

1. Introduce a central region/asset registry that supports multiple sources concurrently, shared resource identity and reference counting, cancellation/versioning, global CPU/worker/GPU budgets, bounded queues, and per-camera selection. Preserve existing provider compatibility. No scene-name checks or runtime branching by demo.
2. Inspect GLB metadata and static geometry before allocating GPU buffers. Classify render-only, movable, animated, skinned, morphed, collider-bearing and scripted content conservatively. Do not assume unanimated means static forever; allow mobility/streaming intent and opt-out. Retain entity/transform hierarchy and gameplay state. Handle instanced assets as shared geometry plus per-region instance references. Do not duplicate meshes for each cell.
3. For large eligible static meshes, spatially partition in a Worker or offline preparation using bounded chunks/cluster geometry. Preserve complete triangles, indices, normals, UVs, material groups, transforms, conservative bounds, seams, and coverage; avoid overlapping duplicated faces. Provide a shared coarse representation for far and pending detail. Avoid conversion overhead for small assets; cache prepared assets. No full-res GPU upload before deciding eligibility. Monolithic GLB generally requires initial access to source bytes; network streaming and peak import RAM reduction need prepared chunk packages or indexed/range-readable assets. Do not claim network streaming merely from GPU eviction.
4. Continuous terrain LOD is an engine service for suitable heightfields/grid geometry; imported irregular/cliff/overhang meshes use generic spatial mesh LOD, not conversion to a heightfield. Protect shared boundaries and avoid holes when switching levels. Colliders retain independent fidelity/residency. Shadows and other render views participate in conservative residency.
5. Integrate material/texture mip residency, vegetation instancing and resource budgets with the same registry. Limit upload bytes and per-frame main-thread work; subdivide large uploads. Prefer offline prep or cache for weak mobiles; avoid running full scans, mesh simplification or Worker jobs every frame. Measure actual peak memory, render/update P95/P99, traversal hitches, worker cost, draw/dispatch count and visual correctness. Adapt on thermal/CPU/GPU pressure and memory, without scene-specific tuning. Actual memory is larger than tracked buffers.

## Acceptance workloads

Procedural terrain, a single large static GLB primitive, a multi-node/material static GLB, repeated objects/shared geometry, a mixed static/animated GLB (including morphs), multiple worlds/providers, movement/teleports, low resource budget and no-worker fallback. Verify complete cleanup, cancellation/reentry, hierarchy/physics invariance, no visual cracks or missing shadows, resource sharing, and P50/P95/P99/max on comparable paths. Validate real low-end WebGPU-capable devices. An import test without active streaming is not evidence of streamed GLB geometry.

## 0.3.34 — Shared visual residency scheduling

`Engine.updateStreaming()` alternates first choice between procedural chunks and GLB pages each presentation. Both update their selection, evictions and preparation; only one may attempt a commit, including a failed upload. If the first has no commit, the second can use that turn. This is a commit limit, not a one-mesh or byte/time limit. No new GPU passes, runtime manager or Worker implementation. Both use `cameraReach` for conservative corner reach. The shared budget remains `ResourcePolicy`; ownership, per-source selection and HLOD/terrain transitions remain separate. Global near-first admission across both sources and physical VRAM measurements are not implemented. Existing static GLB audit now tests mixed residency and releases both sources.
