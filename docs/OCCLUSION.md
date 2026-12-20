# World grid and hybrid mesh visibility

## Runtime contract

The engine owns the scene schema, validation, camera grid, streaming decisions, visibility proofs, GPU commands and diagnostics. They are available without the editor. The editor uses the same public entry point as a game. Existing scene files inherit defaults.

```js
import {sceneSettings} from './src/index.js';

const settings = sceneSettings({
    world: {worldChunkSize: 64, subdivision: 'auto', maxSubdivisionDepth: 4},
    occlusion: {mode: 'hybrid', processing: 'global', persistentCache: true}
});
documentData.settings = settings;
// Open documentData through the normal scene API, then present a frame.
const visibility = engine.renderer.occlusion;
const result = await visibility.bake({maxCells: 1024});
documentData.settings.occlusion.bake = result.data;
// Save the document and open it normally to use the exported bake.
console.log(result.covered, result.visited, result.total, result.partial);
console.log(visibility.snapshot());
visibility.clearRuntime();
```

A bake is returned to the caller. It never mutates a scene or saves a project implicitly. To remove a saved bake set the scene's `occlusion.bake` to an empty string. `clearRuntime()` removes the temporary cache and its browser copy. The current session can generate new records on the next frame.

## Grid and streaming

The project sets `worldChunkSize` in world units, default 64. A scene uses 0 for inheritance or an integer from 1 to 65536 for an override. A change of graphics quality does not change grid identity. The visual chunk source and camera cells use floor division in absolute coordinates, including negative positions. Camera cells use Y as well as X and Z. Existing origin offsets are honored. Enable `settings.world.floatingOrigin` to rebase horizontal simulation coordinates at `originThreshold` (default 4096 scene units, range 16 to 16777216). The Worker checks the active camera on load, after fixed steps and after paused actant edits. At the threshold on either axis it rounds both offsets to the nearest multiple of the smaller of the effective chunk size and the threshold. This works without streaming.

The Worker publishes the cumulative offset and revision with its state. A revision change starts fresh interpolation and temporal history, even after skipped publications. Cell keys remain global. Proofs must be revalidated. The editor preserves authored coordinates and Play follows the scene setting. The default is off. Use identity, non-spatial parent groups for dynamic bodies and characters. Script-owned coordinates stored between updates need explicit conversion to global space. The mechanism does not recover precision already lost in authored transforms or handle vertical rebasing.

- `auto` refines chunks containing depth candidates and their neighbors toward 4-unit cells. Outside that neighborhood, cell sizes grow by powers of two up to the parent size. Cache entries also record their span.
- `fixed` uses the maximum depth everywhere. `off` uses the parent chunk. Depth ranges from 0 to 8.
- `streaming` controls a registered visual source. Auto uses the source when present, disabled suspends it and enabled resumes it. The project must provide the source through `engine.visualStreaming.configure({source})`. The grid and occlusion also work in fully resident scenes.
- A visibility hint can lower the loading priority of covered pages. It cannot evict a needed caster or suppress gameplay. Physics maintains its own collision grid. Asset page partitioning, terrain, Gaussian splat LOD and effects retain their existing resource formats.

## Visibility policy

| Mode | Reuse | Remaining work |
| --- | --- | --- |
| realtime | Depth pyramid if the view and sources are unchanged | Frustum and Hi-Z |
| baked | Validated scene records | Frustum, uncertain objects remain candidates |
| hybrid | Scene bake and bounded runtime records | Frustum and Hi-Z for remaining candidates |

`enabled` gates the pass. `cache` controls pyramid reuse. `runtimeCache` controls learning in hybrid mode. `persistentCache` allows reuse on this browser origin across sessions with the same scene root. Visibility records are separate from the scene bake and are never required for correctness. The default runtime budget is 512 KiB of estimated record storage. It excludes the scene document, static index, JS object overhead and GPU buffers. Browser storage is optional. Writes are batched with a ten-second delay and flushed on scene change or disposal. Storage failures appear in `occlusionCacheError`.

| Processing | Automatic candidates | Minimum radius / distance | Distance | Base depth reduction |
| --- | ---: | ---: | ---: | ---: |
| performance | 16 | .08 | 200 | 4 |
| balanced | 64 | .04 | 500 | 2 |
| realistic | 128 | .02 | 1000 | 2 |

Global inherits project quality. Auto uses the device resource policy. Manual exposes these settings and depth bias. The coverage criterion uses the camera cell center and is an estimate. A reduction of 4 means each base texel stores maximum depth across 4 by 4 pixels of the existing depth attachment. It reduces pyramid size and keeps full-resolution depth rasterization. Uncovered pixels remain far depth.

Automatic candidates include rigid opaque boxes and eligible original rigid GLB geometry. GLB depth uses actual triangles. When a mesh LOD transition could occur inside the cell the automatic GLB source is excluded. Explicit `render.occluder=true` retains its full-geometry contract and takes priority over the automatic budget. False opts out of depth contribution. `render.occlusionCull=false` protects the target. Transparency, wind and skinning do not supply automatic depth.

## Reuse and limits

The bake starts at the camera and scans the bounds of indexed resident geometry. It analytically checks the entire camera cell in every direction. Each proof requires a solid axis-aligned box face strictly between the camera cell and the entire target bound. A wall opening, uncertain coverage, near-plane overlap, an unsupported shape or missing data leaves the target eligible for drawing. Arbitrary GLBs and rotated boxes can contribute realtime depth but cannot certify a whole-cell exclusion. Camera direction remains free, with ordinary frustum testing every frame.

Records store target and witness indices. Data loaded from storage or the scene is rechecked against current transforms before use. Camera projection changes affecting near reach, origin changes, structural rebuilds, indexed motion and LOD changes invalidate proofs. A transform-only change in a complete index keeps cached proofs whose targets, witnesses and selected sources are unchanged. Empty records and affected proofs are rechecked. Structural changes, projection changes, rebasing and overflowing working sets still invalidate the complete generation. Retained proofs can postpone discovery of additional exclusions until their next invalidation, but cannot hide newly visible geometry. Within one valid generation a cache hit reuses both exclusions and selected sources. Full hidden batches skip main draws and normally skip visibility and LOD dispatches. Sample frames still measure the frustum. Mixed batches use two bits per instance in the GPU visibility buffer. A proven hidden instance cannot also be an automatic depth source. On a cell change, the renderer resets depth history and the timing trial. It can keep the uploaded mask when the ordered target and source indices match within the same geometry generation. A generation change forces selection and upload checks even if indices look identical. Explicit sources still contribute depth. The diagnostic view uses the same masks as the GPU. Shadow rendering remains independent.

The working index retains the nearest 4096 static bounds after examining eligible resident batches. Distance is measured to the bounding sphere, with stable batch order for ties. When overflowing, entering a new world sector rebuilds the working set. Automatic sources are queried by spatial buckets and a bounded ranking heap. Index rebuilding still scans resident entries, so its cost must be measured on large scenes. At most eight solid box witnesses are tested per cell. The default bake visits at most 1024 addresses, configurable up to 4096. The serialized bake is bounded to 524288 characters. Partial coverage is reported and unvisited regions remain safe. Runtime storage uses least-recently-used eviction. These limits favor conservative fallback on large scenes.

With `adaptive` and timestamp queries available, automatic-only scenes of at least 64 instances can compare three pairs of asynchronous GPU frame spans with and without the remaining Hi-Z pass in the same cell. The slower median disables the extra pass until a new trial after 600 frames. Camera and workload changes may affect the comparison. Without timestamps the configured profile is used. The comparison does not measure CPU cost. Inspect `renderer.stats.occlusionAB`, `cellRejected`, `cellSkippedDraws`, `visibilityCellHits`, `visibilityCellMisses` and `visibilityCellBytes`.

## Validation

The existing viewport audit in Unified Update Lab exercises a wall and 25 targets, realtime depth, hybrid reuse after a camera round trip, baked replay and recovery after moving the wall. The native test must be run on actual WebGPU hardware before release certification.

## Checking a manually marked wall

With culling enabled in hybrid or realtime mode, an eligible explicit depth source keeps adaptive trials from disabling Hi-Z. This can cost extra GPU time if the wall hides little geometry. Hybrid mode can skip the pyramid when cell proofs already account for every other instance. On revalidation, hybrid runtime discovery also checks targets missing from a partial record. Baked-only mode remains restricted to recorded pairs.

The viewport audit moves the camera sideways and back with automatic sources off. The wall and targets share a batch, so one nonempty mesh draw can submit 312, then 12, then 312 triangles. Compare submitted triangles and rejected instances together. The editor refreshes these counters from the next completed GPU sample. They exclude the occluder depth pass and shadows.

## Rigid GLB targets

The importer already computes local bounds at upload time. The cell index transforms the union of the mesh and its active LOD bounds into a world box. Hi-Z projects the eight local corners through the model matrix. The visibility buffer reserves 24 extra bytes per rigid GLB batch, independent of triangle and instance count. Its binding ends at the active data length, so unused capacity cannot be mistaken for bounds. Wind, skinning, billboard LODs and incomplete bounds retain the sphere path. The original sphere still drives frustum and distance policies.

Culling operates on a whole draw instance or existing streamed page. A mesh that extends past a wall may still submit all its triangles. Explicit occluders and targets with `occlusionCull=false` retain their exemptions. The native viewport audit uses 676 copies of the bundled 1,536-triangle GLB. This tests a million instanced triangles, not one million distinct triangles in one primitive.

The mixed GLB audit enables automatic sources with a budget large enough for the entire fixture. With 675 hidden instances it expects two selected sources (the wall and one GLB), then only the wall when all 676 are hidden. The source count describes eligibility before frustum testing. Submitted triangles measure the main pass. Neither counter measures GPU elapsed time.

## Imported geometry and world residency

The existing static asset manager partitions eligible GLB primitives into spatial pages and schedules their residency alongside procedural chunks. A compact model can now partition without a minimum 128-unit extent. The default threshold remains 8192 triangles. Page size grows for large primitives, up to 21845 triangles per Uint16 page and at most 512 pages. CPU and GPU budgets still apply. UV2, animated and blended paths retain their existing exclusions. Unsupported or over-budget inputs keep the original mesh path.

A regression partitions one primitive with 1,100,000 triangles into two separated spatial regions. The analytic wall proof excludes exactly 550,000 triangles through their page bounds and retains the other half. This is CPU verification of partition and proof integration. Physical WebGPU validation of that new fixture remains required.

Procedural world content still comes from the project's registered source. A grid alone cannot manufacture scene content or decide gameplay residency. Visual occlusion remains a priority hint for streaming, so it does not remove shadow casters or simulation objects.

## Simulation policy

Project runtime settings now include runtimePolicy. The default continuity policy retains short scheduling delays for later fixed steps, bounded by the Clock debt limit. An explicit best-effort setting keeps the existing capped-work behavior and reports discarded time. The setting takes effect when opening the game. The strict lab continuity criterion is unchanged.
