# Native Gaussian splatting — experimental feature (documented for 0.10.127)

The 0.10.44 physical checkpoint remains the rollback. This is an initial integration, not a low-end certification or a complete PlayCanvas-compatible importer.

## Loading from JavaScript

Use an initialized Engine and an authored version 2 document with a camera and a node named by the GUID `room`. This example assumes the other required assets are already in `assets` and the engine has no open scene.

```js
const capture = await engine.loadSOG('./cafe.sog');
assets.set(capture.id, capture);
try {
    scene.entities.room.components.gaussianSplat = {
        ...capture.component,
        receiveShadows: false
    };
    await engine.openScene(scene, {assets});
    try {
        await engine.start();
        await untilUserExits(); // Application-provided promise.
    } finally {
        await engine.closeScene();
    }
} finally {
    capture.destroy();
    assets.delete(capture.id);
}
```

- `engine.loadSOG(input, options)` selects the SOG decoder even for a signed URL without an extension. `engine.loadSplat(input, options)` infers `sog`, `ply` or `xgs` from a URL pathname or File name. For a Blob without a name, ArrayBuffer or typed view pass `{format:'ply'}` or the corresponding format. URL strings and URL objects are supported.
- `options.id` can supply a persistent asset ID. Otherwise a new ID is generated. Reuse one handle across Actants. Duplicate live or in-flight IDs are rejected. Use `options.signal` to cancel import. After completion the handle owns any streaming reads. Keep XGS backing data available and unchanged until release.
- The immutable handle exposes `id`, `kind`, `format`, `count`, `bytes` (initial registered source bytes), `warnings`, `component` and `destroy()`. The component defaults to 3dgs axes. Specify `{sourceAxes:'native'}` for prealigned data. Loading alone does not instantiate an Actant. A handle belongs to exactly one engine and must be kept out of serialized scene data. Store its ID in the component instead.
- `destroy()` returns true on release and false for an already released handle. It rejects removal during scene opening or while the current Worker scene still references the asset. The engine also releases owned assets during disposal. Project-managed assets have automatic lifetimes. Use `engine.memoryReport().activeSplatImports` to inspect in-flight imports.

## Authoring

The editor sets `sourceAxes: '3dgs'` on new Gaussian components, including drag/drop and double-click. This applies the capture-space Z half-turn in the native splat model matrix, before the Actant transform. A conventional SOG, 3DGS PLY or XGS converted from one can use identity rotation and scale. Bounds, camera framing, page selection, shadows, normals and color use the same basis. Source bytes and child transforms are untouched. Choose `native` for a source already in engine axes. The file extension alone cannot prove which way is up.

Existing components without this field retain their original axes. Replacing their asset from the inspector selects the new convention unless an explicit choice is present. For code-created components set `sourceAxes: '3dgs'` explicitly. For a legacy room already rotated by π in Z, leave it alone or switch to 3dgs and remove that manual turn together. **Rotate Actant 180° around Z** still affects children. **Interior view** moves the editor camera to an estimated interior location and may land inside geometry. Normal framing shows the whole object.

The optional native café test compares two views at the same camera, first with identity Actant rotation and 3dgs axes, then with the legacy manual turn and native axes. It reports mean absolute RGB difference as `orientationDelta` (threshold below one byte per channel).

Import a binary little-endian 3DGS `.ply` file containing a single vertex element with position, log scales, quaternion (`rot_0` is W), opacity logit (including ±Infinity for exact opacity endpoints; NaN remains invalid) and DC SH color. Optional explicit normals (`nx`, `ny`, `nz`) and `wind_weight` (0–1) are accepted. Higher SH coefficients are not retained; captured lighting remains baked. Ordinary point-cloud/mesh PLY is not accepted. In the editor double-click the asset or drag it onto the hierarchy. Alternatively add the `gaussianSplat` component and select the asset. Editor and game use the same renderer.

The editor uses signed byte-range URLs for PLY, XGS and bundled SOG; raw PLY is read in blocks of at most 1 MiB, without a full-file array. If global compact partitioning exceeds the working-set budget, PLY scans consecutive source pages and keeps only their index, rebuilding requested LODs on demand. Unordered PLY may have poorer page locality in this fallback. For large or frequently reused assets, prefer offline spatial conversion: `node tools/convert-splat.js street.ply street.xgs`. Import the resulting file. XGS requires same-origin HTTP byte ranges with a strong ETag for disk-backed streaming. The native server supplies these; in-memory sources can also open XGS within the source budget. XGS is a versioned internal format, not SOG/SPZ. No external packages. The 256 MiB asset file limit still applies, as do the index/working-set limits. A conversion may fail explicitly if source or output is too large. XGS2 stores each compact original record once; legacy XGS1 assets remain readable.

## Representation and rendering

One Actant can represent a scene with many Gaussians. Each compact record uses 32 bytes: float32 XYZ, quantized logarithmic scales, SNORM8 quaternion, UNORM8 DC color/opacity, optional packed normal/wind weight and a training-filter bit. Pages contain at most 1024 records. Deterministic Morton-local, opacity-weighted representative prefixes retain original anisotropic records at every LOD; no synthetic isotropic splats or opacity accumulation. All prefixes share one compact allocation. Four distance levels use projected point spacing; deeper prefixes down to one record per page are available only under admission pressure. All visible regions receive coverage before near-first refinement, then shadow-only pages may use remaining capacity. XGS2 reads the selected prefix; XGS1 reconstructs it from detailed records rather than using legacy merged levels. At most two page requests are active; previous resident detail remains until the replacement is ready. PLY range loading streams consecutive source pages when global partitioning will not fit. LOD is approximate, not trained or seamless.

Project profile ceilings by resource tier (not performance guarantees):

| Tier | Performance | Balanced | Realistic |
| --- | ---: | ---: | ---: |
| Small | 65,536 | 131,072 | 262,144 |
| Medium | 131,072 | 262,144 | 524,288 |
| Large | 262,144 | 1,048,576 | 2,097,152 |

Actual admission also obeys native binding/dispatch limits, available tracked allocation budget and deferred resource retirement. Per-component quality selects LOD and screen contribution thresholds, not the global cap. GPU buffers cost 100.25 bytes per allocated slot (36 input, 48 projected, 16 ping-pong keys, 0.25 histogram), plus actor uniforms and indirect/parameter buffers; allocations may round up. Bounded reusable input staging holds at most 16,384 records; only changed selections upload record data, actor data still uploads per frame. Source residency and import reservations are distinct limits; neither tracked count nor allocation represents measured total VRAM.

Native WebGPU computes anisotropic projection in pixel units, rejects Gaussian three-sigma support crossing the eye plane (where local perspective linearization is invalid), and evaluates the determinant from projected axes for numerical stability. Ordinary assets retain 0.3 pixel² covariance dilation; antialiased training uses 0.1 pixel² with matching opacity compensation. Performance and Balanced can reject negligible screen contributions. Eight stable GPU radix passes (histogram, section scan, stable scatter) order global depth keys, with culled sentinels last. A single indirect premultiplied HDR draw spans all components; shadow views draw separately. Center-depth sorting is approximate for intersecting transparency and mixed particles/meshes. TAA uses spatial fallback while splats are admitted. Editor framing uses weighted page-center quantiles in dense captures, while true conservative culling still includes outliers. No splat-specific Hi-Z or fragment-overdraw solver; the eye-plane guard can remove part of a Gaussian that intersects the camera.

## Lighting, shadows, wind

`relighting` applies directional and ambient illumination using supplied normals or a covariance-axis estimate. This is not inverse rendering, PBR material recovery, full IBL or local-light relighting. `receiveShadows` samples the existing directional shadow maps. `castShadows` draws thresholded Gaussian depth into existing shadow views; translucent shadow transport and exact self-shadowing are not solved. Off-camera caster selection is budgeted and approximate. Shadow and color use the same weighted wind displacement; wind is sampled at the Actant and varies across points by authored weights and phase. A missing weight defaults to zero, and `windResponse` defaults to zero. No deformation of buildings unless their weights are authored.

## Validation

Node tests cover the codec, range reads, nested LOD selection, stable radix algorithm oracle and page cache. The 0.10.54 physical Development run passed 20/20, including the original café orientation comparison (mean delta 0.00191). The 0.10.55 gate additionally checks direct loadSOG and release on the synthetic SOG v3. Physical validation of this change is pending. The updated native gate exercises HTTP-range PLY, SOG v1/v2/v3 and decoded base color, tiny scales, two Actants, distance LOD, near-eye rejection and multi-workgroup GPU radix readback. Optionally choose the exact original Back to the future cafe.sog in the existing laboratory before running all tests; its hash, visibility, contrast, same-camera stability, changed view and cleanup are included in the same JSON. Skipping the file explicitly marks that check untested. No additional commands or required reports.

A CPU reference diagnostic on the original 997,391-record SOG used the engine parser and real lossless RGBA planes (decoded outside the browser): 63,898,560 to 31,916,512 resident record bytes; the fraction of selected records with alpha above .99 dropped from 95.85% in the old coarse selection to .27% in the new medium/Performance selection. A reference rasterization reconstructs the cafe at 131,028 admitted records. This does not certify native image decoding, WGSL, physical FPS, low-end/mobile quality, shadows or relighting.

SOG v1/v2/v3 bundled archives decode means, log scales, quaternion, DC and bounded opacity with raw WebCodecs. Values below log scale -16 quantize to the minimum; higher SH, blind attributes, 2DGS-specific rendering and opacity above one are not represented when present. No Canvas fallback for encoded channels. SOG remains a full compact import, not spatial streaming; a device with insufficient CPU budgets may reject a large SOG. Prefer range-streamed XGS for large sources; the provided offline converter accepts PLY. Streamed SOG, SPZ, compressed PLY and glTF Gaussian extensions are not implemented. Native WebGPU and raw WebP ImageDecoder support are necessary. The 0.10.44 physical checkpoint remains the rollback until new gates pass on hardware.

References: [PlayCanvas SOG format](https://developer.playcanvas.com/user-manual/gaussian-splatting/formats/sog/), [WGSL specification](https://gpuweb.github.io/gpuweb/wgsl/).
