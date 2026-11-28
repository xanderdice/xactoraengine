# Smart World Streaming — 0.3.26 (first static GLB stage)

Engine-owned, scene-independent static geometry residency. `Engine.loadGLB()` now considers large opaque static primitives before allocating their geometry on the GPU. The existing `VisualStreaming` provider remains for procedural/external regions. `Engine.staticStreaming` manages multiple imported assets/nodes/instances; both paths share the geometry allowance and engine frame loop. Scenes never implement partitioning or scheduling.

## Usage

```js
const model = await engine.loadGLB('world.glb');
console.log(model.streaming, engine.staticStreaming.report());
// For assets that must be always resident (or are used by application code as a single mesh):
const dynamicModel = await engine.loadGLB('moving-object.glb', {streaming:false});
```

`model.meshes` contains currently resident GPU meshes for streamed primitives, not a permanent list. `model.streaming` reports logical streamed primitives, page count and resident meshes. The hierarchy/root and material ownership are preserved. Clones share the same CPU pages and currently resident GPU buffers, independently of their position; `destroy()` releases the last owner's pages. Renderer uses per-page conservative sphere centers without altering vertex coordinates or WGSL. GPU buffers are committed one page at a time; the engine prevents two nonempty geometry commits in one frame. `engine.staticStreaming.retryFailed()` permits explicit retry after an allocation failure.

## Admission and limits

The default heuristic considers fully static GLBs (no animations, skins or morph rigs) and opaque primitives with at least 8,192 triangles and a local bounding extent of at least 128 units. Local glTF units are usually meters; classification does not yet infer later root scale. Small, animated, MASK/BLEND, spatially concentrated or excessive duplication/size cases retain the original import path. The settings `streamingOptions.minTriangles`, `minExtent`, `pageTriangles`, `maxPages` allow controlled tuning, but page size is capped at 2,048 triangles and 512 pages per primitive. Duplicated vertices at page edges preserve all attributes exactly and triangles are neither clipped nor duplicated. The partition is rejected if page bytes exceed 150% of original geometry bytes or the available CPU source budget.

A persistent single Worker handles eligible partitions using transferred typed arrays. Existing worker transport reused. If Workers are unavailable, only sources of up to 1 MiB are partitioned synchronously; larger ones fall back to the established resident import. On worker failure the original GLB primitive is decoded again. Concurrent imports do not queue arbitrary numbers of partition jobs; a busy worker falls back to the conventional path. CPU source page data is budgeted at 1/4 of the tracked resource target at admission. Geometry residency of both visual paths together is budgeted at 1/8 of the target and subject to the remaining tracked GPU budget. These are engine policy hints, not measured device memory. The imported source CPU pages are retained until last owner destruction; budget shrinking does not yet evict them. Temporary import/worker allocations, textures, batch buffers and browser overhead are not fully included in these source/page counts. The conventional fallback is not a hard memory safety guarantee for very large raw GLBs.

The page BVH queries transformed AABBs using the camera position and far clip plus conservative frustum-corner reach and hysteresis. It recomputes when camera position/reach or source transforms change, not every triangle every frame. The nearest pages win within the imported asset budget. Procedural provider currently has first commit priority; no unified cross-source eviction priority yet. Only the engine's active camera is considered; independent shadow views, multi-camera residency, fallback coarse geometry and prefetch prediction are future work. Pages can temporarily be absent during loading or pressure. LOD and impostors are disabled for partitioned pages until seam-safe LOD/coarse representation is implemented. Existing unpartitioned assets keep their previous LOD/impostor behavior. No automatic physics creation from a GLB; existing colliders/physics streaming remain independent. Objects expected to use a stable full mesh or complex gameplay/render behavior should opt out.

A raw monolithic GLB must still be read and decoded in full initially. This is GPU geometry residency streaming, not partial network/disk GLB loading. Offline prepared packages, CPU page eviction/cache, streaming multi-node collections of small objects, arbitrary entity geometry admission, mixed static/animated assets, texture/material residency, vegetation and mobile measurements remain future work.

## Test

`examples/assets/static-world.glb` is a single indexed 18,432-triangle, 768 m × 768 m sample. Import from any demo scene. The `Auditar streaming GLB estático` action uses an isolated test world, the same importer and core manager, and real renderer buffer allocation; it does not render pixels or measure GPU timestamps. It verifies automatic partition, partial residency, clone sharing, teleport eviction, physics-component preservation and resource release. Node tests use real worker_threads transport and simulated GPU buffers; browser and mobile validation still required. Existing audit suite remains available.
