# UV2 native validation (0.3.89)

The .88 sampler did not remove the reproducible 15 half-code discrepancy between the two tessellations. The opt-in restriction and strict acceptance remain. The audit now reports analytic bilinear irradiance at pixel centers, independent errors for each tessellation, silhouette mismatch and timings even on HDR failure. This is diagnostic only, not a new runtime interpolation or a confirmed correction.

# Native irradiance sampler and safe UV2 LOD opt-in (0.3.88)

Single-level HDR lightmaps use a shared native linear clamp sampler (anisotropy 1, explicit mip 0); other material maps still use the original sampler. Since .87 failed the strict native nonuniform HDR test, UV2 automatic geometry reduction is disabled by default until the new sampler passes. Explicitly opt in via `lodOptions:{allowUV2:true}` or call `generateLOD` directly. The strict audit remains unchanged in its acceptance limit and now reports pixel positions. Native validation pending.

# Shared lightmap UV2 LOD (0.3.87)

The existing Worker may reduce a verified affine rectangular UV2 mesh to its four original corners when `autoLOD` is enabled. It does not unwrap, rebake, duplicate or rescale the lightmap. The existing WGSL LOD selection binds the reduced UV2 vertex stream and uses the same instance atlas rectangle. A nonempty ratio list requests a lower level; for this exact case the level is always two triangles. Arbitrary curved or multi-chart meshes are not supported by automatic reduction yet. The existing manual LOD path remains available with author-provided compatible UV2. Direct total-irradiance bake still requires `lod:false`. Geometry plus UV2 are charged to the existing optional LOD budget (172 B for this level), and LOD visibility/args/params buffers are charged as usual. No new render pipeline. The native audit reports command counts and timings because lower geometry is not automatically faster for small draws.

# Optional diffuse multi-bounce radiosity (0.3.86)

Both existing offline entry points accept `bounces: 1` (legacy) or 2–4 and `radiositySamples: 64` (8–256). Example: `bakeMeshUV2({...settings, bounces: 4, radiositySamples: 128})`. Use rigid, non-overlapping authored UV2, world-space occluder geometry and linear RGB diffuse reflectance per triangle. Keep `includeDirect: false` when direct light is rendered realtime. `skyBounce: true` includes sky-driven reflected radiance as before. Extra bounces use deterministic face-centroid visibility and Jacobi propagation, not recursive path tracing. The same RGB lightmap and atlas API consumes the result, with no runtime radiosity work. `radiosityRays` counts transport sample rays (not sun visibility or receiver sampling rays). The transport table is limited to 2,097,152 links per bake. No shared cross-chart transport cache yet. Large faces, uneven tessellation, incomplete geometry or missing blockers can produce lighting errors. Shipped demo floor assets remain the previous single-bounce bake; new native multi-bounce audit uses an isolated fixture. Reflection/SH probe baker is still first-hit only.

# Mesh UV2 offline baking (0.3.84)

`bakeMeshUV2({receiver, geometry, width, height=width, samples=64, sun, sky, skyScale=1, maxDistance=Infinity, skyBounce=false, includeDirect=false, padding=2})` from `tools/lightmap-baker.js` returns RGB irradiance, optional direct irradiance, bounce buffer and coverage counters. `receiver.vertices` is Float32Array stride 8 (world-space position, normalized world-space normal, UV0); `receiver.indices` Uint16Array or Uint32Array; `receiver.uv2` Float32Array with two values per vertex in [0,1]. `geometry` uses the existing world-space occluder format (positions, indices, RGB per triangle). Include all relevant static occluders, including receiver geometry where appropriate. Transform normals with inverse transpose before baking. The direct option is only for an explicitly validated total-irradiance workflow or when the corresponding realtime contribution is absent; default indirect-only is safe for existing mixed lighting. Use `createLightmap` and existing material/atlas APIs with the original local mesh UV2. For multiple charts use authored separation and existing atlas packer. `coveredTexels`, `paddedTexels`, `emptyTriangles` and `triangles` describe sampled coverage. Overlaps are detected at texel centers only; charts must be correctly unwrapped and spaced by the producer. Tiny triangles may have no sampled texels. No automatic GLB bake assignment, recursive GI, texture-dependent bounce or compression encoder.

# 0.3.80 — Performance validation

The existing lightmap audit adds paired CPU submission timing of incremental and forced structural updates. Wind batch reuse shares the same retention path. Native regional BC6H was validated in City, Lighting Lab and Mountain: one shared 4096 B texture, exact HDR after reload and 0 B after final release. Current floor atlases remain indirect-only; no realtime light removal.

# 0.3.79 — Regional native HDR streaming

- Native .78 City 61/0/7, Lighting Lab 60/0/8. Regional RGB fixture: one shared 8 B atlas across two regions, zero bytes after last release, exact HDR on reload. Live frames City 538/124 moving, Lab 151/13 moving; max callback gaps 23.195/16.985 ms, no >25 ms intervals. Short captures, not physical presentation timing.
- Regional CPU atlas descriptors now accept `ktx2: Uint8Array | ArrayBuffer` for single-level linear native BC6H, RGB9E5 or RGBA16F, with optional `rgb: Float32Array` fallback. Share standalone native selection and the existing texture manager; no native CPU decompression or RGB conversion when supported. Reserve actual native level bytes instead of worst-case expanded RGBA16F. Source work limit counts parsed KTX2 bytes and RGB bytes if used. Unsupported native format/alignment without RGB, oversize or texture budget denial uses normal material; invalid in-budget KTX2 fails the chunk and rolls back. Conservative admission may still reject a shared atlas near the global cap. No automatic retry until reload, no progressive mip streaming, no new encoder or Basis HDR decoder. Source callbacks can fetch only the compatible asset, but the commit itself remains synchronous and bounded, not a guarantee of hitch-free streaming.
- Mock GPU regression uses a 512x512 BC6H atlas (256 KiB vs 2 MiB RGBA16F), two regions share one upload and release on last owner; tests missing RGB, unsupported GPU, budget denial, malformed KTX2 and source cap. Existing native audit adds a distinct 64x64 BC6H fixture with RGB fallback, analytic pixels and reload comparison. No shader changes, new manager, direct-light suppression, or clock changes. Native .79 pending.

# 0.3.78 — Regional HDR atlas residency

- Native .77: City 61 passed / 0 failed / 7 skipped; Lighting Lab 60 / 0 / 8. Atlas structural transfers (instance + chart) 112/288992 B and 112/1936 B respectively; retained binding, exact HDR and chart-edit restore. City one callback gap of 33.44 ms without movement; Lab maximum 18.07 ms. Real scene previews off in both reports; no direct diffuse coverage.
- Optional `VisualStreaming` CPU descriptors can supply a regional HDR RGB atlas and per-receiver rect. Existing texture-manager owner tokens deduplicate identical atlas data across regions; the last owner releases it unless an external/manual reference remains. The chunk owns its material variants, not the original mesh/material. Shared base material and atlas within one tile use one instanced material variant. Release and failed commit roll back using the existing ownership path. Geometry is admitted independently; budget failure falls back to the original material, not missing geometry. Atlas residency/fallback counts are exposed in `visualStreaming.report().lightmaps`. No extra per-frame pass, shaders, or manager.
- Preparation is synchronous at the existing maximum-one-chunk commit, bounded by existing worker limit (or a conservative policy share for nonworker sources). This is not proof of hitch-free uploads. Reserve worst-case RGBA16F size against tracked budget, plus remaining geometry and pending LOD. Texture manager enforces its own budget; conservatively rejected pages may fit after deduplication or packing. Fallback receivers retry on region reload, not automatically while resident. Native KTX2 regional inputs and progressive/mip atlas streaming remain pending; standalone `loadLightmap` still supports KTX2 and now accepts optional owner.
- Chart placement comparison accounts for horizontal origin shifts exactly when representable; actual object movement still invalidates it. Precision loss during very large rebases may conservatively invalidate. Bake dependency snapshots still conservatively invalidate on rebase. No new direct-light solver/suppression, no clock/physics changes.
- Node tests: 548/548; regional deduplication, last-owner release, reload, chart rebase, budget fallback and failed commit cleanup. Native fixture checks two analytic HDR receivers and exact reload pixels; GPU execution pending.

## Regional lightmaps API

```js
await engine.renderer.prepareLightmapPipeline(true);
engine.visualStreaming.configure({
    chunkSize: 64,
    source: async (x, z, { signal }) => {
        // Return CPU data only. The application provides this asset loader.
        const atlas = await fetchRegionalIrradiance(x, z, signal);
        // atlas = { width, height, ktx2: Uint8Array, rgb: optionalFloat32Array }
        // Or supply only rgb: Float32Array, format: 'auto'.
        return [{ mesh, material: baseMaterial, position: [x * 64, 0, z * 64],
            lightmap: { atlas, rect: [1, 1, 0, 0] } }];
    }
});
```

The mesh needs UV2, the base material must be an owned opaque lit noncustom material without a lightmap, and receivers must be rigid/non-wind. Rects use the existing normalized texel-aligned convention. Share the same descriptor object among receivers in a region. `baseMaterial` remains unchanged; chunk-owned variants must not be reused by external entities. Sources supply already baked indirect irradiance, not direct light. Load/prepare the pipeline before enabling the source. Worker resolve may map CPU payloads to creator-owned base meshes/materials, using the existing worker byte budget. No automatic bake or atlas generation. Native regional KTX2 is supported from 0.3.79; RGB fallback is optional CPU data supplied by the source. Global OFF suppresses application, not residency, consistent with the existing generic lightmap mode. `visualStreaming.report().lightmaps.residentBytes` is unique logical atlas payload referenced by resident chunks, not exclusive ownership or physical VRAM. Budget fallback is counted and retried when the chunk reloads. Physics streaming remains independent.

# 0.3.77 — Retain rigid lightmapped batches during structural churn

- Native .76 audit: City 61/0/7, Lighting Lab 60/0/8, Mountain 61/0/7. Structural uploads (incremental vs full) 112/288848 B, 112/1792 B and 11312/291536 B respectively; all HDR channel comparisons and binding checks pass. Mountain last rebuild retained 2500 instances; rolling CPU render P95 0.465 ms vs 1.975 ms in .75 (different sample windows; not a controlled CPU speedup). No movement-associated callback gaps >25 ms in any scene; City and Lab one isolated gap each.
- Extend the existing rigid batch retention predicate to opaque lightmapped materials, including fallback groups. Instanced atlas rects are checked against uploaded values on structural rebuild when transform version is unchanged; moved receivers use the existing transform-driven update/fallback. No new per-frame work, GPU buffers, shaders or managers. Direct chart edits refresh the affected batch conservatively; explicit world.touch still forces refresh. Clearing an old chart is allowed after receiver mobility or material changes; assigning a chart still requires a static atlas receiver.
- Mock GPU regression: 100 instanced atlas receivers and one ordinary lightmapped receiver; an unrelated page uploads only 112 B, zero chart bytes and retains the atlas binding. Transform movement uploads one 16 B chart plus one 112 B instance, exact chart restore, chart edits/removal, dynamic fallback and global OFF covered. Existing native lightmap audit adds atlasBatchReuse, comparing HDR against forced refresh, page removal and chart edit/restore. Native .77 pending.
- Direct diffuse suppression remains pending, since current real atlas content is indirect-only. No new bake algorithm, no changes to physics or clock. Shared across all scenes; prepares regional atlas streaming without duplicate batch logic.

## 0.3.75 — Direct diffuse coverage declarations (inspection only)

```js
// A future bake producer supplies only pairs whose direct diffuse irradiance
// it actually integrated, at the correct receiver/atlas rect.
const snapshot = engine.captureBakeDependencies(); // after installing assets
const report = engine.inspectBakeCoverage({snapshot, directDiffuse: [
    {receiver: entity.getComponent('render'), light: lamp.getComponent('light'), atlas, rect: [1,1,0,0]}
]});
```

This is a live-session validation/report, not portable bake metadata or a direct-light solver. Call without arguments to inspect eligibility without asserting coverage. The snapshot alone cannot prove asset content or that the producer baked the correct inputs; the producer is responsible for that evidence. Claims require an owned active lightmapped static receiver, valid instance chart (when applicable), matching atlas and texel-aligned normalized rect, unmodified dependency snapshot, full unit blend and intensity, and a candidate static or mixed light. Duplicate pairs are rejected. All active lit geometry is counted conservatively without local light range pruning. `allDiffuseDeclared` is a declaration-completeness indicator only; even when true, specular, moving-caster shadows and dynamic receivers need their own correct lighting. No light or shadow is suppressed by this API. Existing demo irradiance is indirect only, with zero direct declarations. No new baker or per-frame inspection.

## 0.3.74 — Prepared atlas selection

```js
const atlas = await engine.renderer.loadLightmap({
    width: 2048, height: 2048,
    ktx2: compressedBytes, // already encoded native single-level linear HDR
    rgb: async () => loadFallbackRGB(), // Float32Array of linear irradiance
    format: 'auto' // fallback only
});
```

BC6H requires `texture-compression-bc` and block-aligned base dimensions; unsupported hardware/alignment uses the lazy RGB fallback. RGB9E5 or RGBA16F native KTX2 is also accepted. Invalid assets fail explicitly; no fallback on allocation/budget failure. The existing texture manager owns all allocations and deduplicates the selected variant. Source preparation and upload are not guaranteed hitch-free; use during loading. A 2048² single-level BC6H atlas has 4 MiB logical payload vs 32 MiB RGBA16F (-87.5%); no encoder or Basis HDR transcoder bundled. Native .74 audit uses synthetic constant BC6H blocks, not a full production encoder or real scene compressed bake. All realtime direct lighting remains.

## 0.3.73 — Shadow depth reuse

Native .72 confirmed RGB9E5 fixture parity and 50% atlas bytes. The new spatial shadow-cache optimization is independent of baked lighting: it retains a valid unchanged light view only for a single tracked rigid transform revision whose old/new sphere union is wholly outside the view. It never removes a light or shadow contribution. `shadowSpatiallyCachedViews` is a per-frame count, not a measured time saving. Disable the existing cache to compare. Direct bake coverage, BC6H/Basis encoding, mips/streaming and probes remain pending.

## 0.3.72 — Native compact HDR storage

The existing lightmap API defaults to RGBA16F. Pass `{format:'auto'}` to `createLightmap` as fourth argument to request RGB9E5 with whole-atlas fallback to RGBA16F if any channel exceeds the absolute/relative error budget or packed range. RGB9E5 is native linear filterable RGB; no shader or layout change. Explicit `rgb9e5ufloat` is strict. `r.loadKTX2(bytes,{colorSpace:'linear'})` can load a single-level native RGB9E5 or unsigned BC6H atlas (the latter requires BC feature, block-aligned dimensions and previously encoded data); then use the existing material API. No native BC6H encoding or HDR Basis transcoding yet. Do not use sRGB or LDR formats for irradiance. Format and logical GPU bytes are reported. Demo defaults to auto; `?lightmapFormat=rgba16float` keeps original format. All supplied maps pass the CPU error budget; native GPU packed HDR comparison pending. Atlas mips/streaming and direct coverage are separate unfinished tasks.

# 0.3.71 — Preparation-time dependency snapshots

```js
const snapshot = engine.captureBakeDependencies({ referenceLights: [sunLightComponent] });
// Prepare the bake from this scene state; validate before using the result.
const check = engine.validateBakeDependencies(snapshot);
if (!check.valid) console.warn(check.changes);
```

`referenceLights` is optional: pass active light components whose energy is included despite dynamic roles (for example a sun baked at one fixed time). All active static/mixed directional, spot and point candidates are included automatically. The snapshot conservatively includes the renderer's active static non-wind geometry (world matrix, mesh/material identity, material data except lightmap controls, first three texture handles, instance color, caster/receiver flags), relevant light parameters, environment source/intensity/weather and world origin. Supported public edits to these dependencies can be detected at explicit validation; moving dynamic actors or changing the lightmap blend do not invalidate the static snapshot. Geometry and texture source handles are assumed immutable: internal GPU-buffer edits or in-place source mutations are not covered. Snapshot identity is local to the same renderer and is not a serialized manifest or portable content hash. A valid result means the tracked inputs match, **not** that an atlas was actually produced from them or contains all direct lighting. `directCoverage` is always false. No automatic invalidation, realtime omission, or live per-frame traversal. Caller must validate and choose fallback; future per-region bake manifest/coverage and runtime invalidation remain required.

Demo paused HDR comparison can temporarily enable an inactive floor preview at compatible reference lighting while global AutoBake is on; it reports `temporary`, `previousState`, `restoredState`. Restores controls and disposes only temporary resources. Global OFF or incompatible lighting remains a skip. Query parameters survive the root server redirect.

## 0.3.68 — future preparation preferences

`xactoraengine.create(canvas,{bakingLights:"autobake",bakeMethod:"normal",bakeQuality:"balanced"})`. Method values `normal`, `raytracing`, `pathtracing`; quality `preview`, `balanced`, `high`, `production`. Setters validate and store preferences for a future editor/offline exporter only. They do not invoke a baker, change existing atlas data, change runtime lighting or imply that an algorithm is implemented. Current offline planar tool is unchanged. Future compression: evaluate KTX2/Basis UASTC HDR to native BC6H or ASTC HDR only if API and device support the target; avoid assuming LDR Basis preserves HDR. RGB9E5 or RGBA16F fallback; quantify decoded HDR error, filtering, block padding and mip isolation, transfer, actual GPU allocation and peak worker memory. Atlas pages per spatial region; retain per-instance rect and sharing. Basis readiness still false in .67 reports.

# 0.3.67 — Instanced lightmap atlas and global policy

```js
const engine = await xactoraengine.create(canvas, {bakingLights:'autobake'});
const r = engine.renderer;
// atlas = r.createLightmap(width, height, rgbIrradiance); mesh has UV2.
const material = await r.createLightmappedMaterial({lightmap:{texture:atlas,instanced:true}});
entityA.addComponent('render',{mesh,material,mobility:'static'});
entityB.addComponent('render',{mesh,material,mobility:'static'});
r.setLightmapChart(entityA,[0.5,1,0,0]);
r.setLightmapChart(entityB,[0.5,1,0.5,0]);
engine.bakingLights = 'off'; // global legacy lighting
engine.bakingLights = 'autobake';
```

Charts are normalized scale/offset, aligned to texels. Assign only after final placement; the new instance-specific map checks exact world matrix, mesh and material and falls back on missing or mismatched data, returning to the original chart if exact placement returns. `setLightmapChart(entity,null)` removes the assignment. Static classification reuses render mobility, including deforming and dynamic exclusions. Chart snapshots are caller-owned bake assignments, not a full scene/light dependency signature: invalidate/reassign after other static geometry or lighting changes. A rebased world can invalidate charts conservatively. Legacy per-material rects do not acquire a per-instance transform snapshot. The global mode does not schedule ray tracing or remove realtime lights/shadows. All existing direct-light/shadow rules remain.

The optional atlas shader reads a 16-byte chart rect per instance slot using original instance index, including culling/LOD remapping. Same atlas and material can batch, with shared UV2 geometry. The ordinary shader and prior per-material variant remain unchanged. New storage buffer is allocated only for eligible instanced-lightmap batches; `off` releases it on rebuild. Capacity is rounded to power of two, CPU staging also 16 B/slot. Chart registration stores a matrix snapshot and metadata. Dirty instance updates upload the corresponding chart range; stable batches upload zero. No new render pass. Atlas material setup compiles a lazy extra pipeline; the texture and mesh remain caller-owned even with global off.

Offline `packLightmapAtlas(charts,{width,height,padding:1,maxBytes:33554432})` in `tools/lightmap-baker.js` accepts `{width,height,rgb:Float32Array}` per chart, returns RGB page, placements with `rect`, used texels and GPU bytes. It sorts by height/width for a deterministic shelf layout, duplicates edges into gutters, rejects overflow/bad input. `maxBytes` bounds RGB output only. Use each `placements[i].rect` when assigning that chart to an entity. Single-level RGBA16F only; no unwrap, multi-page optimization, direct bake, UV chart rasterization or streaming integration yet.

Demo global selector and `?bakingLights=off`; existing floor preview still uses its own compatibility checks and can be compared with `?lightmaps=1`. Existing `Auditar lightmaps HDR GPU` now includes separate versus shared instance rects and fallback checks. Native shader/pixel validation pending; no claim of mobile FPS.

# Lightmaps HDR — 0.3.66 (experimental)

The first runtime foundation for static indirect illumination. It consumes **precomputed diffuse irradiance**, not outgoing radiance, albedo or a baked direct light term. An experimental offline planar baker is included; no dynamic GI is implemented. By default the lightmap replaces global diffuse ambient/IBL for eligible receivers, while direct lights, real-time shadows and specular IBL remain active. Its diffuse contribution is `baseColor * (1 - metallic) * irradiance * materialAO / PI * intensity`. The existing screen-space AO still attenuates combined HDR; indirect-only screen AO and mixed-light shadow masks are future work. Do not put direct light into this atlas and also evaluate it live.

## API

```js
const r = engine.renderer;
const geometry = { vertices, indices, radius, uv2 }; // existing 8-float vertices; separate Float32Array of two floats per vertex
const mesh = r.createMesh(geometry);
const atlas = r.createLightmap(width, height, rgbIrradiance); // Float32Array RGB, linear, nonnegative
const material = await r.createLightmappedMaterial({
    color: [1, 1, 1, 1], roughness: 0.8,
    lightmap: { texture: atlas, rect: [1, 1, 0, 0], intensity: 1, blend: 1 }
});
entity.addComponent('render', { mesh, material });
```

Atlas rect order is `[scaleU, scaleV, offsetU, offsetV]`, normalized, positive, inside the atlas, and aligned to texel boundaries. The shader clamps UV2 to texel centers inside that rect; internal chart padding remains the asset author's responsibility. Single-level RGBA16float (8 B/texel), linear filtering, no mipmaps or compression yet. Existing texture-manager deduplication, budget and ownership apply. A 32x32 atlas uses 8192 tracked GPU bytes; a 1024x1024 atlas uses 8 MiB. UV2 adds 8 bytes per vertex only on meshes that supply it, a 25% increase versus the original 32-byte vertex payload, excluding indices. Each lightmapped material adds 16 uniform bytes. No new GPU passes or instance fields. `intensity` defaults to 1, accepts 0–16. `r.setLightmapIntensity(material, value)` updates a single existing float (4 bytes, no new allocation). Zero intensity removes baked diffuse only. Use `blend: 0` or `r.setLightmapBlend(material, 0)` to restore legacy diffuse. `blend` defaults to 1 (old behavior); it is a linear replacement weight in [0,1], not additive GI. At intermediate values the existing diffuse is multiplied by `1 - blend` and the baked term by `blend`. Specular and direct lighting remain unchanged. The blend setter uses existing uniform offset 60 (4 bytes); no new buffer or pass. Mixed IBL evaluates the existing SH diffuse terms, unlike full-bake mode. The extra pipeline is compiled asynchronously on first use and cached. The legacy shader and original vertex layout are unchanged; no mandatory extra lightmap buffers or texture for ordinary content.

`await engine.loadGLB(input, { lightmapUV2: true })` retains `TEXCOORD_1` for eligible rigid non-morph primitives (float or normalized unsigned byte/short). Opt-in, off by default. Assign a lightmapped material explicitly to the chosen render component; glTF core has no standard baked-lightmap material assignment. The importer does not generate or unwrap UV2. Shared geometry/clones can reuse the same UV2/atlas; baked irradiation only remains meaningful if the receiver's placement and lighting match the bake.

## Limits and ownership

- Opaque lit rigid receivers only. Missing UV2, skinning or a wind receiver use the existing normal material path. Masked, transparent and unlit lightmapped material creation is rejected. A texture must belong to this renderer. Do not combine the optional material with custom shaders.
- Manual compatible mesh LODs can share the atlas only if they retain appropriate UV2. Incompatible LOD sets use base geometry. As of 0.3.87 automatic LOD is limited to verified affine rectangular UV2 charts; other UV2 geometry is kept unchanged. Static GLB partition and lightmapped impostors remain unsupported. General UV2-aware simplification/partition/impostors are future work. This can raise geometry cost for such assets; not an open-world performance claim.
- Use normal mesh/material/texture ownership; destroy instances before releasing their shared assets, never manually release a shared atlas while still referenced. The renderer owns buffers and texture handles. Texture streaming does not downsample this single-level atlas.
- First offline planar bake available; general UV unwrap, HDR compression, spatial GI probes and dynamic rebake remain pending. Native 0.3.64 intensity audit passed; 0.3.65 scene integration pending.

## Offline planar baker (0.3.65)

`npm run bake:demo` regenerates the included Float32 RGB binaries with little-endian width/height header. `tools/lightmap-baker.js` accepts static triangle positions, indices and linear RGB per triangle, a horizontal receiver center/size, resolution, sample count, sky sampler/scale and directional sun. It traces cosine-weighted hemisphere rays through the existing triangle BVH. A miss integrates visible sky radiance; a hit contributes Lambertian reflected solar radiance `albedo * sunRGB * max(N·L,0) / PI` only if a second ray reaches the sun unobstructed. Irradiance is PI times the mean radiance. No direct sun on receiver or receiver albedo is included. There is no sky bounce at hit, multiple bounce, texture sampling, general UV rasterization, atlas chart packing, emissive/local light bake or dynamic actor contribution. Static demo box transforms/colors are shared with the baker. The top floor uses planar UV2, sides inherit its edge; metal spheres and moving objects are omitted from bake geometry. The baked preview is for fixed reference lighting only. All CPU tracing runs offline, not on the user's phone.

## Verification

Run `START.bat`, confirm `window.demoVersion === '0.3.66'`. City (14 h) and Lighting Lab (10.5 h) load the shipped baked floor by default with original procedural sky, IBL strength 1 and weather off. Toggle **Lightmap HDR (bake real del suelo)** or use `?lightmaps=0` to compare normal environmental lighting. Demo GI strength defaults to 1, adjustable 0–2: 0 switches back to the ordinary material; 0–1 crossfades toward 80% baked / 20% original diffuse; above 1 only baked intensity increases. The 20% ambient share is a preview approximation with possible light leaks, not a default runtime rule. Other lighting settings suspend the preview and returning to reference restores it. GPU atlas bytes: City 131072, Lab 32768; additional floor mesh/material payload 1112 bytes. Disable releases owned preview assets. No new passes, shaders or instance payload. The lightmap audit retains the analytic fixture and adds paused actual-scene HDR A/B if the preview is active. Use the downloaded JSON, not truncated console. Native 0.3.64 verified the intensity shader. Native .65 analytic and active scene A/B passed; the user reported black shadows. Native .66, real phones and perceptual motion remain to be validated.

## 0.3.66 — Secondary sky visibility and mixed lighting preview

`bakePlanar({ ..., skyBounce: true })` (off by default for existing callers) adds one independent low-discrepancy cosine-weighted direction at each front-facing surface hit. Only upward directions reaching unoccluded sky contribute `hitAlbedo * skyRadiance * skyScale`; the primary hemisphere integration multiplies by PI as before. `skyBounceRays` counts generated secondary directions (including rejected downward rays), `skyBounceVisible` counts unblocked upward directions. One surface bounce of sky or sun, no recursive tracing, no sky reflected from below the horizon. Runtime remains unchanged except the optional material blend. Both shipped demo binaries regenerated at the same size. Lighting Lab now starts with PCF; `?shadowFilter=pcss&shadowAngle=0.27` enables the experimental solar filter for comparison. Changing these defaults does not prove all self-shadow artifacts are solved.

## Light participation policy (0.3.70)

Set `bakeMode` on a light component (`auto` by default, or `static`, `mixed`, `dynamic`). These are preparation roles, not realtime switches. `engine.inspectBakingLights()` returns active roles, direct-bake candidates and light-only signatures. Inspect again when preparing or validating assets; signatures detect relevant light changes but are not proof of baked receiver/caster coverage. Moving/deforming hierarchies stay dynamic; explicitly mark externally animated lights dynamic. No new baker or static-shadow removal yet.

## 0.3.83 — Oriented planar charts

`bakePlanar({...settings, axes:[[0,-1,0],[0,0,-1]]})` bakes a wall facing +X. The center is the world-space chart center, size is width/height in world units, and the axes define increasing U/V coordinates. Omit axes for the legacy floor chart (+X/-Z, normal +Y). For a downward-facing ceiling use `[[1,0,0],[0,0,1]]`. Match the receiver UV2 mapping to these directions and do not include the receiver itself in the occluder proxy unless it is offset correctly. The result uses the existing HDR atlas packer and material API. The baker still models one diffuse surface bounce from sun/sky, not multiple recursive bounces or a general mesh unwrap. Use linear albedo for bake geometry. Runtime unchanged.

For realistic lighting, start with neutral AgX/ACES, physically coherent albedo/roughness/normal maps, localized reflection/SH volumes, baked indirect irradiance and realtime contact shadows. Apply a restrained LUT last. The wall audit verifies color transfer, not an entire photorealistic room.

## Offline automatic UV2 (0.3.91)

`tools/lightmap-baker.js` exports `generateLightmapUV2(mesh, layout)` and `bakeAutomaticUV2({receiver,layout,geometry,sun,...settings})`. Layout: `{width:128,height:128,texelsPerUnit:16,padding:3,maxGeometryBytes:8*1024*1024}`. The mesh uses rigid interleaved position/normal/UV0 (8 float32 values per vertex), Uint16/Uint32 indices and positive radius. Generate in the coordinate system of the bake; transform static meshes consistently with the occluder geometry. Result `geometry` is a new mesh, with a separate UV2 buffer, original attributes copied per chart and index remap; `bake` provides the existing HDR irradiance payload. Create the runtime mesh and lightmap through the existing APIs, not by rebaking each frame. `bakeAutomaticUV2` overrides bake dimensions/padding from the layout and rejects any unsampled triangle.

Coplanar connected indexed faces share one chart. Curved meshes can split into many charts; the tool does not weld disconnected UV0 seams or attempt globally optimized unwrap, detect continuous overlap below texel sampling, rescale automatically, or support skinning/morph/extra vertex attributes. Reject or increase atlas size/density within the existing limits when the bake cannot cover every triangle. No automatic GLB import integration or changes to UV2 autoLOD policy.

## .92: bake por página de receptores rígidos

`tools/lightmap-baker.js` exporta `bakeReceiverAtlas({receivers, geometry, width, height, tileWidth, tileHeight, padding, texelsPerUnit, maxGeometryBytes, ...settings})`. Cada receptor es `{mesh, translation:[x,y,z]}`. Malla local interleaved posición/normal/UV0, índices y radio; UV2 existente se conserva, y si falta se genera una sola vez por identidad de mesh dentro de la página. Solo traslación, sin skinning, morph, rotación ni escalado. `geometry` debe contener toda la geometría estática de transporte necesaria en coordenadas mundo (incluidos oclusores), colores difusos por cara. Es responsabilidad del llamador. `settings` son los de `bakeMeshUV2`, p.ej. `sun`, `samples`, `bounces`, `sky`. Para una sola página se usa un único BVH y radiosidad, no una preparación por objeto. El presupuesto geométrico incluye mallas únicas preparadas y buffers temporales combinados; se respetan los límites del rasterizador. Falla si no caben los tiles, se solapan texeles o quedan triángulos sin muestrear. No es validación continua de solapamiento.

Resultado: `page.bake.rgb`, `page.width`, `page.height`, `page.items` (en orden de entrada) con `geometry`, `translation`, `rect` normalizado `[scaleU,scaleV,offsetU,offsetV]` y coordenadas de tile. Reusar un GPU mesh por identidad `item.geometry`, crear un atlas HDR con `createLightmap`, un material compatible mediante `createLightmappedMaterial` con `lightmap:{texture:atlas,instanced:true}`, ubicar cada entidad estática en la traslación usada y asignar `setLightmapChart(entity,item.rect)`. El lightmap común conserva irradiancia distinta por instancia; no usar el modo direct de AutoBake sin snapshot/claims correctos. El fixture usa Lambert sin luz realtime para probar la irradiancia; no implica que el bake directo se pueda aplicar a PBR. La página puede ocupar más bytes que las texturas individuales; medir y ajustar dimensiones. No modifica el runtime ni automatiza el importador GLB.

## .93: páginas compactas y matrices afines

Omitir `width` y `height` en `bakeReceiverAtlas` selecciona una página equilibrada de tiles iguales con padding. Prioriza menor área entre candidatos de aspecto hasta 2:1; si no existe, el aspecto más cercano a 1:1. Límite 4096 por dimensión y 262144 texeles totales, dimensiones explícitas siguen admitidas. Dos tiles 8×8 con padding 2 usan una página 12×24, 2304 bytes RGBA16F frente a 4096 bytes de la página explícita anterior. La memoria puede seguir siendo mayor que las texturas independientes; no elegir un atlas sin evaluar el presupuesto. No garantiza alineamiento para BC6H.

Cada receptor admite `{mesh, matrix}` en lugar de `{mesh, translation}`. Matriz afín column-major de 16 elementos, determinante positivo mayor a 1e-12, sin perspectiva ni valores no finitos. Se transforma posición y normal con cofactores (equivalente a inversa transpuesta normalizada), sin modificar malla local, UV0 ni UV2. `item.matrix` es una copia Float32 de la matriz usada; si se usa `matrix`, instalarla como transformación mundo del receptor (o local si no tiene padre) antes de llamar `setLightmapChart`. El contrato de invalidación existente vuelve el rect a cero si cambia la transformación. No admitir matrices reflejadas o singulares, no rescalar automáticamente densidad de texeles y suministrar geometría de transporte en el mismo espacio del bake. La prueba nativa adicional usa una matriz con shear y escala no uniforme, referencia analítica solar, atlas compartido, invalidación de chart y restauración. No cambia el shader, el renderizador ni la importación GLB.

## .94: atlas sin sobrecoste de textura por defecto

`planReceiverAtlas({count,tileWidth,tileHeight,width,height,outerPadding:0,maxAtlasOverhead:0,maxAtlasBytes:2097152})` no inicia bake ni reserva GPU. Devuelve `accepted`, `reason` (capacity/budget/overhead o null), bytes lógicos de texturas individuales/compartida y dimensiones si caben. `bakeReceiverAtlas` aplica esta política antes de preparar geometría. Si se rechaza, separar las páginas o conservar mapas individuales con el bake existente; no reduce resolución ni crea fallback implícito. Es una comparación RGBA16F, no de memoria física ni global.

El sampler existente limita UV a los centros de texel del rect y lee mip 0. Se elimina el gutter entre receptores, NO el padding interno de los charts (`padding`, mínimo 2). La dilatación se restringe a cada slot, para no copiar iluminación desde otro receptor. Para reproducir una página .93 con padding exterior explícito, pasar `outerPadding:2` y `maxAtlasOverhead:1.25` (o el límite adecuado). Páginas con mips o BC6H requieren evaluar filtrado y alineamiento de bloques por separado. `page.plan` informa la decisión. No hay modificación del runtime.

## Optional static solar visibility (0.3.95)

The offline bake APIs accept `shadowMask: true` instead of `includeDirect: true`. The output `rgb` remains indirect irradiance; `shadowMask` is a `Uint8Array(width*height)` with binary values 0/1. A value of 1 requires a front-facing texel and an unblocked ray towards the authored directional light, using the supplied static geometry and ray distance. UV2 padding follows the existing owner/region isolation. Example:

```js
const baked = bakeMeshUV2({ receiver, geometry, width: 64, sun, shadowMask: true });
const atlas = renderer.createLightmap(baked.width, baked.height, baked.rgb, {
  format: 'rgba16float', shadowMask: baked.shadowMask
});
```

The alpha channel stores 0 or 1 as float16. It is not opacity, nor an extra texture. At identical RGBA16F resolution it costs zero additional logical GPU texture bytes; the optional temporary offline mask costs one byte per texel. Existing RGB9E5/BC6H atlases cannot preserve alpha. `auto` and `rgb9e5ufloat` are rejected when a mask is requested; existing RGB-only upload and compressed assets are unchanged. The current renderer still evaluates realtime shadows as before and uses only the RGB irradiance. This is preparation for mixed shadows, not the completed mixed runtime.

## Mixed directional mask runtime (0.3.96, opt-in)

Use a packed mask atlas from the previous section, with indirect RGB only. Prepare a material and chart for each static receiver, then capture a dependency snapshot and explicitly declare coverage:

```js
const material = await renderer.createLightmappedMaterial({
  lightmap: {texture: atlas, instanced: true, shadowMask: true}
});
entity.updateComponent('render', {material, lod: false});
renderer.setLightmapChart(entity, rect);
engine.setDirectBake({mode:'shadowMask', light: sun,
  snapshot: engine.captureBakeDependencies(),
  receivers: [{receiver: entity.getComponent('render'), atlas, rect}]
});
```

Declare all active lit shadow receivers, including off-camera ones. One static/mixed directional shadow light, full shadow strength, no other shadow lights, weather or local probes. Explicitly mark moving casters dynamic; static and moving casters sharing a batch currently fall back. All excluded static casters must be represented in the offline bake. No added texture lookup: the existing sampled alpha multiplies the directional shadow factor, never the indirect term. Realtime direct BRDF remains in use. `setDirectBake(null)` removes the mask policy and restores the complete realtime map; indirect maps remain active. Stale dependency snapshots automatically disable mask evaluation, but ordinary indirect lightmaps still require rebaking after authored changes. No automatic mask generation/installation from GLB yet. Native .96 audit passed in City, Mountain and Lighting Lab at interior test pixels; full realtime shadow boundary equivalence is not established. .97 optimizes CPU snapshot validation without changing the mask policy. The mode stays opt-in.


## Static GLB transport (.98)

The offline tool accepts GLB bytes, uses the existing decoder and preserves shared local geometry. Example (choose receivers by stable node/primitive IDs; IDs are asset-specific):

```js
import { prepareStaticGLBTransport, bakeReceiverAtlas } from '../tools/lightmap-baker.js';
const t = prepareStaticGLBTransport(glbBytes);
const receivers = t.surfaces.filter(s => selectedNodes.has(s.node));
const page = bakeReceiverAtlas({ receivers, geometry: t.geometry, tileWidth: 32, sun, shadowMask: true });
```

Choose compatible receivers, retain source-to-runtime mapping and matching transforms, and upload/apply charts with the existing renderer APIs. This does not install or modify runtime entities automatically. `maxSourceBytes` and `maxTransportBytes` default to 8 MiB each, `maxTriangles` to 65536 (also bounds vertex count to 3x that limit); they account for logical payloads, not peak process RAM or BVH allocations. Atlas capacity/budget is still separately enforced by `bakeReceiverAtlas`. Static opaque constant-factor materials only, with a diffuse approximation; unsupported geometry/material features fail closed. No reflected/degenerate transforms. No automatic arbitrary GLB UV2/scene bake or fully physical PBR yet.

# 0.5.5 — Regional residency for persistent GLB lightmaps (B)

- Native 0.5.4 Lighting Lab: 77 passed, 0 blocking, 1 known UV2 LOD experimental failure, 8 skipped. Binary Blob (1928 B) and persisted URL (2036 B) each import two receivers sharing a 512 B RGB9E5 atlas, exact HDR restore/moved fallback, zero extra draw/dispatch commands, owner release. Textured bounce still exact, 789 rays. Post GPU P50/P95 0.524288/0.917504 ms; live render CPU P95 0.300 ms (121 samples; performance audit line missing). P95 GPU +55.56% from 0.5.3, not a controlled comparison. 121 callbacks, no moving frames, no gaps >25 ms. Mobile and prolonged movement not certified.
- Opt-in `streamingOptions:{lightmaps:true}` with `bakedLightmaps` uses the existing StaticAssetStreaming selector and VisualStreaming regional atlas material/texture ownership. Each compatible rigid UV2 primitive remains whole, no HLOD/LOD/impostor rewriting. Shared geometry is one page per mesh; per-atlas receiver groups share variants and release their GPU atlas owner when the last attached receiver leaves, even if another atlas keeps the same geometry resident. Camera reach, existing budgets, and one shared geometry upload turn are unchanged. Authored absolute matrix is preserved across eviction, cloning and floating origin; moved charts fall back instead of reauthoring at the new transform. The base material is preserved on budget denial or allocation failure (unexpected allocation failures are reported).
- The source WGLM is read and validated in full; no HTTP range requests or network streaming. Atlas RGB is snapshotted, charged conservatively per mesh against existing CPU streaming source budget, and cleared on last asset release. Geometry upload bounded to min(8 MiB, tracked target/32); no splitting of oversized primitives. If regional preparation fails, the existing resident import is attempted within its budgets; if that fails, realtime. Regional texture denial remains until eviction/reentry; no new per-frame retry. Existing authored/generated UV2 validation remains, including conservative layout admission and full logical package limits. No automatic external light invalidation, no dynamic receiver GI, no UV2 HLOD. `streaming:false` overrides the new option. No changes to default import behavior.
- Node 622/622; syntax 217. Mock GPU tests: 0→512→0→512→0 B atlas; two distinct atlas pages over one mesh 1024→512 B while geometry stays resident; clones, transform fallback across unload/reload, origin rebasing, budget/exception fallback and CPU source release. Native audit extended with persisted URL, isolated streaming manager over actual GPU world, real HDR and eviction checks; native 0.5.5 pending. No new manager class, shader, or pass. Core 85 JS, 683795→688821 B (+0.735%), gzip 236596→238035 B (+0.608%). START.bat port 8505.

