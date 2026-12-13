# 0.5.2 — Imported indirect lightmap pages (B)

- Native 0.5.1 Lighting Lab: 77 passed, 0 blocking, 1 experimental UV2 failure, 8 skipped. Native ImageDecoder confirmed; face error 6.623e-9, 789 bounce rays, RGB [0.6768272612,3.4024910182,0], direct irradiance exact. Weather and GPU lifecycle pass. 210 callbacks, 18 moving, 0 gaps >25 ms; the 600 s and mobile gates remain open. GPU current post P50/P95 0.589824/2.162688 ms, CPU render P95 0.295 ms; no causal comparison across sessions.
- Offline `bakeStaticGLBLightmaps(input,settings)` reuses textured transport and memory-neutral receiver page planner. Returns `admitted`, `package`, receiver count, nominal RGBA16F atlas bytes. Package v1 includes SHA-256 of the GLB bytes, indirect-only Float32 RGB pages, node/primitive identities, exact source world matrices and texel-aligned rects. Explicit authored UV2 only. The tool rejects direct irradiance/shadow mask and unsupported transport content; no bake during gameplay. A dedup rejection returns `package:null` rather than silently expanding the atlas.
- `engine.loadGLB(input,{bakedLightmaps:package})` validates source and page layout, loads UV2 for affected meshes, maps by node/primitive, allocates via existing texture manager (auto HDR encoding), uses existing `createLightmapVariant` and `setLightmapChart`. One transaction before the root becomes active; invalid source, placement, texture/tracked budget or assignment error falls back to original materials, with warning and package resources released. Existing owner model retains atlas/materials across clones and releases them at final instance destruction. Existing placement guard rejects moved charts; `bakingLights:'off'` selects realtime. No direct light or shadow suppression, new shader or per-frame system. Source signature binds the GLB, not external lighting dependencies; user must bake for matching authored illumination and geometry. Package is an in-memory API, not a serialized sidecar format; generated UV2 installation, regional streaming integration, dynamic receiver GI and full invalidation of external scene changes are pending. UV2 meshes stay on existing non-partitioned path; late rollback retains decoded UV2, so may forgo streaming/autoLOD. Auto HDR format can differ from independent maps; 1024 B is a conservative RGBA16F upper bound, not a proof of physical VRAM or independent packed-format savings.
- Tests: 615/615, 216 syntax checks. Actual GLB + existing Renderer/TextureManager with mock WebGPU: two receivers/one atlas/one variant, original and clone lifetime, move/restore, invalid identity/duplicate receiver/matrix/nonfinite irradiance/budget and failure after first chart assignment. Original material preserved and tracked fixture resources released. Native `staticGLBTransportAudit` now also imports through public API and checks HDR toggles, move fallback, restoration, commands, release. Native execution pending; no new FPS measurement. Core 83→84 JS, 669704→674745 B (+0.7527%), gzip 231431→233489 B (+0.8892%), 3 core files changed/added. No new manager or shader.
- START.bat port 8502. Run static GLB transport audit first in Lighting Lab, then all if successful. Next: generated UV2 install, package serialization and streamed residency, external bake validity and dynamic receiver lighting. Keep UV2 LOD opt-in and strict diagnostic. Path Tracing Baker deferred.

## API (offline producer → runtime consumer)

```js
import { bakeStaticGLBLightmaps } from './tools/lightmap-baker.js';
const input = await (await fetch('./scene.glb')).arrayBuffer();
const result = await bakeStaticGLBLightmaps(input, {
    selectReceiver: s => s.mesh.uv2 != null,
    tileWidth: 32, samples: 64,
    sun: { direction: [0,-1,0], color: [1,1,1], intensity: 2 }
});
const model = await engine.loadGLB(input, { bakedLightmaps: result.package });
// Check model.warnings for fallback. The package is optional.
// No direct-light replacement is inferred from indirect irradiance.
```
