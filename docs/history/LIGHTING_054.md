# 0.5.4 — Persistent binary GLB lightmap packages (B)

- Native 0.5.3 Lighting Lab: 77 passed, 0 blocking, 1 known UV2 LOD experimental failure, 8 skipped. Authored and generated UV2 both imported two receivers sharing one 512 B RGB9E5 atlas, exact HDR restoration, zero added draw/dispatch calls, moved fallback and owner release. Generated layout 44 B. Textured bounce exact (789 rays). GPU post P50/P95 0.524288/0.589824 ms; CPU render P95 0.370 ms. 175 callbacks, no moving frames, no gaps >25 ms. Timings are not controlled version comparisons. Long run and mobile certification remain open.
- WGLM binary sidecar stores exact Float32 RGB and UV2, Uint16/32 corner indices and a compact JSON manifest. Little-endian magic WLM1, manifest length, aligned payload, SHA-256 trailer. Entire file <=48 MiB, manifest <=16 MiB, existing 32 MiB logical atlas/8 MiB generated geometry limits. Read actual network bytes with a cap, validate checksum before JSON parsing and array views; then use the original GLB source hash, semantic validation, topology, budget, texture ownership and rollback path. Checksum detects corruption, not authenticity or external lighting changes. Little-endian hosts only. Input snapshot and network concatenation can temporarily duplicate CPU payload; limits are logical, not peak heap. No compression of HDR on disk beyond avoiding JSON number strings; GPU format selection remains existing RGB9E5/other supported path.
- Public `bakedLightmaps` option accepts the old in-memory object, ArrayBuffer/typed view, Blob/File or URL. HTTP/decode/integrity/semantic failures keep realtime and emit warning. No automatic URL discovery or per-frame work. Explicit sidecar path avoids a second fetch for models without a bake. No new manager, shader or GPU pass.
- Node 619/619, 217 syntax checks. Real disk roundtrip of authored and generated fixture, exact decoded values, deterministic encoding, mock GPU upload/lifetime, corruption/truncation/invalid manifest/oversized stream/stale GLB fallback. Generated fixture 2036 B vs 6552 B compact JSON with numeric arrays (-68.93%); authored 1928 vs 7697 (-74.95%). Both comparisons include metadata, not compressed JSON. No rebake required on load. Native audit now exercises binary Blob for authored and persisted URL for generated, retaining all prior HDR assertions. Native 0.5.4 pending.
- Core 85 JS, 677936→683795 B (+0.864%), sum individual gzip 234337→236596 B (+0.964%). One new codec module and one importer integration. START.bat port 8504.

## API

```js
import {bakeStaticGLBLightmaps} from './tools/lightmap-baker.js';
import {encodeGLBLightmapPackage} from './src/assets/glb-lightmap-package.js';
const result = await bakeStaticGLBLightmaps(glbBytes, settings);
if (!result.admitted) throw Error(result.reason);
const binary = await encodeGLBLightmapPackage(result.package);
// Store binary as model.wglm using fs.writeFile or a browser File/Blob.
// In a future session, load without running the baker:
const model = await engine.loadGLB('model.glb', {bakedLightmaps: 'model.wglm'});
```

The fixture `examples/assets/bake-transport-generated.wglm` is already baked; it is generated from the corresponding GLB with the exact settings in `tests/lightmaps.test.js`. The test reads it and verifies byte equality. Next: regional atlas residency for imported packages, external light invalidation, dynamic receiver GI, lightmapped LOD/impostors. Path Tracing Baker deferred.
