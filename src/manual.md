# Xactora Engine — Programming Manual

**API reference for 0.10.128** · [Visibility and world grid](../docs/OCCLUSION.md) · [README](../README.md) · [Architecture](../docs/ARCHITECTURE.md) · [Editor](../docs/EDITOR.md) · [Asset formats](../docs/ASSETS.md) · [Performance](../docs/PERFORMANCE.md)

This manual is written for JavaScript developers integrating Xactora into games, interactive websites and tools, with or without the visual editor. It documents the current application entry, runtime lifecycle, scene and material contracts, resource handling, graphics configuration and public exports. The field tables and member inventory at the end were regenerated from the current source rather than copied from historical line numbers. Scene `metadata` is an optional plain object opaque to the runtime; authoring applications own their metadata contracts and migration. The source validators remain authoritative; an exported implementation detail is not necessarily a supported high-level application operation.

## 1. Installation and deployment

Use a WebGPU-capable browser in a secure context (localhost or HTTPS). Node.js 20+ is required only for local tooling. The core does not require installing npm packages. From the repository root:

```sh
npm run build
npm start
```

Open `http://127.0.0.1:8918/editor/`. On Windows, `START.bat` starts the local server and opens the editor; `START.bat` ensures the compiled engine and editor are current. On other supported hosts run `npm run build` then `npm start`.

The canonical source entry is `src/index.js`. The generated ES module is `build/xactora-engine.min.js`. It also carries Worker entry points. Do not load it as a classic script. Preserve same-origin Worker URLs and correct JavaScript MIME types. Production games can be served as static files; the local editor project service is not a public web server. Do not expose it to the internet. Some optional Worker facilities depend on browser capabilities and cross-origin isolation (COOP/COEP); the local server supplies the headers. Do not disable security policies to bypass errors. A secure context alone does not guarantee GPU support.

The source ZIP excludes generated builds, screenshots and user projects. There is currently no public npm installation contract. The project license must be selected by its owner before public redistribution or use rights can be asserted.

## 2. Runtime lifecycle

Prefer `openProjectGame(canvas, manifestURL, options)`. It validates a v2 package, initializes the engine, opens the authoritative scene and resolves asset ownership. The returned object is a game session, not a second engine.

```js
import { openProjectGame } from './src/index.js';

const game = await openProjectGame(document.querySelector('canvas'),
    new URL('./game.json', import.meta.url), {
        allowProjectScripts: true // Trust only code you control.
    });
try {
    await game.play();
    await game.waitForPresentation();
    console.log(game.presentation());
    await game.pause();
    await game.step();
} finally {
    await game.dispose();
}
```

For long-lived applications, keep the session until the user closes the game. Start audio in response to a user gesture when required by the browser (`game.engine.audio.unlock()`). Do not concurrently call load, edit, pause and disposal operations. Await transitions. After disposal, create a new session rather than reusing a closed engine.

| Session API | Contract |
| --- | --- |
| `engine`, `manifest`, `running` | Owned engine, validated manifest, current run state. |
| `play()`, `pause()`, `step()` | Resume, pause or advance a paused authoritative session. |
| `load(name)` | Switch to a scene listed by the package, with managed resources. |
| `presentation()` | Snapshot of output/internal sizes, camera, scene render state and submission counters. |
| `waitForPresentation({after=0, timeoutMs=15000, signal})` | Wait for a newer submission and its queue completion; not a display FPS measurement. |
| `inspectorTargets`, `inspectActant(guid)` | Read admitted authoritative targets and their current state. |
| `editActant(guid, patch)`, `editActants(entries)` | While paused, validate supported TRS/enabled edits as a batch. Not a general topology/component mutation API. |
| `playAudio(actant)` | Play an admitted audio target while the scene is running. |
| `imageURL(id, signal)` | Resolve a HUD image; release the returned handle when no longer used. |
| `dispose()` | Await release of the session, Worker and owned resources. |

Options include `allowProjectScripts` (default false), `systems` (`scripts`, `physics`, `animation`, `camera`, `audio`), `source`, `createEngine` and `onError`. Systems default to enabled. A custom source requires scripts disabled; trust packaged scripts explicitly, since a Worker is not a security sandbox for arbitrary code. Use the standard loader rather than manually building a parallel simulation. See [API](../docs/API.md).

## 3. Your first procedural scene

The native laboratory includes a complete valid recipe, [`proceduralSource()`](../lab/procedural-source.js). The [README quick start](../README.md#first-scene-without-the-editor) provides HTML and an external module that can be served by the local server. This is the smallest supported path without an authored project:

```js
import { openProjectGame } from '../src/index.js';
import { proceduralSource } from './procedural-source.js';

const game = await openProjectGame(document.querySelector('canvas'), null, {
    source: proceduralSource(),
    systems: { scripts: false, physics: false, audio: false }
});
await game.play();
```

These paths assume a module under `lab/`. The source provider supplies a v2 manifest, `readScene` and `readAsset`; this recipe uses built-in `box`, `sphere` and `matte` handles. For real assets use the exported package so identities, metadata, resource dependencies and disposal are managed together.

A scene v2 document has `version: 2`, `coordinates: 'LH-Y-up-Z-forward'`, `origin`, `root`, `entities` and `settings`. Each entity record uses `resource_id`, `name`, `enabled`, `parent`, `children`, `position`, `rotation`, `scale` and `components`; optional authored tags/model and imported matrices are validated by the scene codec. The root is a persistent GUID/key and parent-child references must agree. The authored schema limits depth and record count (see `sceneLimits`); synthetic virtual-list sizes are not ECS capacity claims. Coordinates are left-handed: +X right, +Y up, +Z forward. Local rotation angles are radians; use consistent world units (normally metres). Light/camera field units are defined by their respective implementations. Use `sceneSettings()` to obtain validated defaults, and `validateSceneComponent`/`validateSceneComponents` for component validation. Never reuse a destroyed runtime identity.

## 4. Architecture and timing

Each engine instance has one authoritative simulation Clock in its Worker. Scripts, physics, animation and enabled camera systems advance there; the main thread owns input, visual projection, GPU resources and bounded asynchronous rendering. Presentation uses `requestAnimationFrame`. Configurable FPS is a ceiling, not a guarantee. A slow GPU alone should not slow gameplay, and old presentations can be skipped. CPU saturation, browser suspension or device loss can still prevent real-time progression. No secondary local gameplay World or editor-only renderer should be added.

Use `game.presentation()` and `engine.framePipelineReport()` to distinguish submissions, completions, in-flight work, skips and simulation debt. `engine.setFPS(fps)` sets the presentation ceiling (zero means no engine-specific limit); the package sets `physicsHz` and `scriptHz`. `engine.setTimeScale(scale)` must be called before opening the Worker scene. Keep transitions serialized and handle reported errors. Do not set time scale or start an independent timer to compensate for missed rendering deadlines.

## 5. Scripts and Actants

Create a JavaScript asset, attach its Script component and configure its binding attributes. The trusted exported package resolves the module name `xactora`.

```js
import { Script } from 'xactora';

export default class Spin extends Script {
    onInitialize() {
        this.speed = this.attributes.speed ?? 1;
    }
    onUpdate() {
        this.actant.transform.rotateAt(0, this.speed, 0);
    }
}
```

| Callback / context | Meaning |
| --- | --- |
| `onInitialize()` | Initialize script instance. |
| `onEnable()` / `onDisable()` | Active-state transitions. |
| `onUpdate()` | Script tick; no positional delta argument. |
| `onDestroy()` | Lifecycle cleanup. |
| `this.actant` | Owned logical Actant. |
| `this.engine` | Worker-side gameplay API. |
| `this.attributes` | Declared script binding attributes. |
| `this.dt` | Simulation delta for the callback, not display-frame duration. |

`Transform.setPosition`, `setRotation`, `setScale` assign local TRS; `moveAt`, `rotateAt`, `scaleAt` take per-second rates and apply the active simulation delta internally. Do not pass `this.dt` as a rate. `Actant.active` includes ancestor activation while `enabled` is the local setting. Use `setEnabled`, component APIs and hierarchy methods to preserve revision and lifecycle behavior. The main rendering projection is not the place to implement gameplay. For dynamic bodies and characters use the physics API under Worker authority rather than overwriting transforms. `Physics` supports character movement and jump, ray/sphere queries, and applicable impulse/torque operations; collider/body constraints are validated. Angular motion has shape restrictions. Lower-level joint and mesh-cooking utilities are not all exposed as authored inspector components.

For paused authoring, use the admitted targets instead of mutating the main projection:

```js
await game.pause();
const target = game.inspectorTargets.find(a => a.name === 'Cube');
if (target) {
    const after = game.presentation().submitted;
    await game.editActant(target.guid, { position: [0, 1, 3] });
    await game.waitForPresentation({ after });
}
await game.play();
```

## 6. Engine-level integration and resources

For Gaussian captures, call `const room = await engine.loadSOG(url)`. Assign `{...room.component}` to a scene node's `components.gaussianSplat` and register `assets.set(room.id, room)` before opening the scene. Call `room.destroy()` after the last consuming scene closes. See [the complete example](../docs/GAUSSIAN_SPLAT.md#loading-from-javascript).

`Engine` and `xactoraengine` refer to the same class. `await Engine.create(canvas, options)` initializes WebGPU. `await engine.openScene(scene, options)` establishes a Worker session with the required asset map; it is a lower-level alternative to `openProjectGame`. `start`, `pause`, `closeScene` and `dispose` operate on this authority. Do not open another session before the previous one closes, or admit active local Actants alongside it. `engine.loadGLB(input, options)` prepares an inactive recipe; it does not spawn independent active gameplay objects. `applySceneGraphics(before, after)` supports validated graphics-only edits in a paused authoring session; it is not a physics/script editing route.

GLB 2.0 imports support validated asset identities, partial range loading when the source can be safely sought, full-response fallback, derived mesh/material metadata, compatible compressed textures and asynchronous resource preparation. Preserve source asset identity and references; `.mat` is authoritative for material values. Prefab instances need fresh identities. A `game.json` package contains selected scenes, registry, settings and required script/asset declarations. Preserve all generated files and paths when hosting; use proper Range responses and stable strong ETags for partial loading. Do not keep recoverable binary data permanently in JS heap merely to avoid I/O, nor read files per frame.

`engine.memoryReport()` distinguishes heap hints, CPU source/scratch categories and GPU-accounted bytes. `gpuTrackedBytes` is not the process's physical VRAM, and the browser heap is not total RAM. Categories may overlap: do not sum them indiscriminately. GPU resources are retired safely after queued use; always dispose the owning session. Optional effects use shared budget admission and can fall back safely.

## 7. Rendering, lighting and quality

Use the scene schema for visual settings and project runtime settings for presentation. The editor uses the same schemas; do not invent a second configuration store.

| System | Configuration and limitations |
| --- | --- |
| PBR | Metallic-roughness and supported specular-glossiness materials, normal/ORM/AO/emissive/specular maps, unlit and alpha modes. Not every glTF extension is supported. |
| Environment | `environment.background` and `environment.lighting` may use distinct sources. HDR/LDR panoramas, six-face cubemaps, and compatible videos; independent IBL requires a static asset. |
| Atmosphere | `environment.atmosphere`: `sunSource` selects the first active directional light or independent manual angles. `visualPreset` controls artistic optical values; `qualityPreset` controls bake cost and cadence. `hazeEnabled` shares the fog/volume medium. See the atmosphere guide below. |
| Lighting | Directional/point/spot, clustered local lights, lightmap/probe infrastructure, screen-space indirect light (`globalIllumination`) and `volumetricLighting`. Probes are lower-level API via `setEnvironmentProbes`; not a universal editor authoring workflow. |
| Shadows | Scene `shadows` and per-light shadow properties, cascades, PCF/PCSS choices and mobility/caching. |
| Post | `rendering` contains tone mapping, exposure, AO, bloom, streak, flare, vignette, auto-exposure, grading, LUT, AA and sharpen. Use manual preset to edit fields marked manual. |
| AO | Horizon or SSAO; compact RG16Float stores AO and depth, not unused channels. |
| Temporal AA | `rendering.aa.enabled: true`, `mode: 'temporal'`. Camera-only reprojection and output-grid reconstruction when admitted. Stationary reduced-resolution frames accumulate footprint-weighted raster samples; moving frames retain the existing reconstruction. Incompatible dynamic/transparent content and editor helpers can cause spatial fallback. Budget pressure can use internal-grid history instead; that is TAA plus spatial scaling, not output-grid temporal reconstruction. |
| Geometry | Instancing, frustum/Hi-Z, LOD, impostors, spatial streaming and optional command bundles. Bundle admission is an experimental low-level renderer control; the default remains disabled. |

`engine.setQuality(profile)` accepts `auto`, `performance`, `balanced`, `realistic`, `manual`. Subsystem presets may inherit `global`. `applyPresentationQuality(engine, settings)` applies the shared package presentation contract. `resolution` sets the output size or null for automatic sizing; `resolutionScale` is the internal dimension multiplier, not the fraction of pixels. `0.70710678` uses about half the pixels, `0.5` about a quarter. `minResolutionScale` sets the adaptation floor. The editor and packaged game use the same project presentation settings, without a separate viewport quality ceiling. Project presentation edits update the active viewport without reloading the scene. Automatic output size follows each canvas; adaptive decisions are evaluated independently in each session. `adaptResolution`, `adaptShadows`, `adaptLOD`, `adaptPost` opt in/out of specific adaptive changes; authored values are preserved and manual effect presets are respected. Profiles do not guarantee a particular FPS on a device.

### Geometry LOD quality (0.10.92)

`rendering.geometryLOD.profile` defaults to `global` and inherits the project
`quality` setting (`performance`, `balanced`, `realistic`, `auto`, or `manual`).
Legacy explicit `performance`, `balanced`, and `quality` scene values remain valid.
The renderer uses projected pixels, not fixed world distances: performance targets
5.5 px error and 40 px impostor activation, balanced 3/24 px, and realistic
1.5/12 px. Automatic quality can cap LOD on sustained GPU/CPU pressure; on
large-memory devices its top level may use the realistic LOD tier. This does not
change the simplifier's disk artifact identity or the GPU selection shader.

Select `profile: 'manual'` to expose `errorPixels` (0.5–16) and `impostorPixels`
(2–256) in the scene inspector. These apply to automatic rigid mesh LODs.
`renderer.lod.setDistances()` remains available for assets requiring explicit
world-distance transitions. Skin/morph animation cadence continues to follow the
project's existing animation quality presets and adaptive pressure policy.
The new viewport laboratory samples real GPU triangle savings at different
projected sizes; a physical browser run is required to validate that audit.

## 8. Diagnostics and troubleshooting

Use the existing native lab (`/lab/`) for all physical checks in one report. Development defaults to 15 seconds per sustained fixture; Certification preserves 300 seconds of presentation and 60 seconds of physics. Both run all gates. Keep the tab visible. Inspect `engine.audit()`, `memoryReport()`, `framePipelineReport()`, and the editor's on-demand Performance Diagnostics. Its graphics section distinguishes temporal history dimensions, temporal active/fallback state, tracked history bytes, visibility dispatch/cached counts, bundle use/rebuild and effective adaptive caps. Counters are sampled, not physical device utilization; optional timestamps may be unresolved. The compact viewport overlay remains a metrics-only view.

| Symptom | Check |
| --- | --- |
| No rendering | WebGPU support, secure context, active camera, console and device errors. |
| Module/Worker fails | Same-origin URLs, JS MIME type, HTTP(S), CSP and complete exported files. Never disable security. |
| TAA not active | Scene AA mode, actual camera view without helpers, dynamic content, adaptive caps and GPU budget; inspect fallback. |
| Atmosphere not visible | Procedural background and/or procedural IBL source; a static HDR/video source remains authoritative when selected. |
| Low FPS | Compare CPU, Worker, GPU and queue timings; lower internal scale or eligible effects and measure again. |
| Asset import rejected | Valid GLB/texture format, supported features, stable identity, project paths, declared references and available budget. |
| Stale build | Re-run `npm run build`; generated output does not update automatically after every source edit. |
| Device lost | Save/recover authored project data where possible, dispose and reload. Do not reuse a lost device. |

Current physical checkpoint (0.10.31): 17/17 native blocks and 995/995 product tests. This validates the tested scenarios, not arbitrary projects, mobile devices or competitive superiority. Per-object motion vectors, material-aware SSR, additional contact shadows, virtual geometry, full historical continuity certification and matched competitor measurements remain open. See [Roadmap](../docs/ROADMAP.md).

## 9. Declarative field reference

The following tables are generated from the current exported schemas. JSON values are written literally, including camelCase field names. A vector length describes the number of numeric elements. `enabled` is mandatory for serialized components; other component fields can be optional. Semantic constraints, ranges in component validators, required references and inter-field invariants are not fully represented by a type table. For example, a camera's near/far interval, scene fog interval, physics/controller compatibility and material workflow constraints are validated separately. Scene defaults are copied by `sceneSettings()`; package defaults may depend on other fields (see `runtimeFieldValue`). Color values are linear where indicated by schema or material contract. Do not edit generated table values as if they were configuration defaults.

### Component fields

#### `npc`

| Field | Type or vector length | Declared choices |
| --- | --- | --- |
| `enabled` | boolean | — |

#### `camera`

| Field | Type or vector length | Declared choices |
| --- | --- | --- |
| `enabled` | boolean | — |
| `followPlayer` | boolean | — |
| `followOffset` | 3 | — |
| `target` | 3 | — |
| `near` | number | — |
| `far` | number | — |
| `fov` | number | — |

#### `cameraController`

| Field | Type or vector length | Declared choices |
| --- | --- | --- |
| `enabled` | boolean | — |
| `mode` | string | `["fixed","freeFly","wasdFly","thirdPerson","firstPerson","orbit","topDown","lookAt"]` |
| `target` | actant | — |
| `speed` | number | — |
| `sensitivity` | number | — |
| `distance` | number | — |
| `height` | number | — |
| `lookHeight` | number | — |
| `collision` | boolean | — |
| `collisionRadius` | number | — |

#### `light`

| Field | Type or vector length | Declared choices |
| --- | --- | --- |
| `enabled` | boolean | — |
| `type` | string | `["directional","point","spot"]` |
| `color` | 3 | — |
| `direction` | 3 | — |
| `intensity` | number | — |
| `range` | number | — |
| `innerAngle` | number | — |
| `outerAngle` | number | — |
| `bakeMode` | string | `["auto","static","mixed","dynamic"]` |
| `castShadows` | boolean | — |
| `shadowCascades` | number | — |
| `shadowDistance` | number | — |
| `shadowCasterDistance` | number | — |
| `shadowSplitLambda` | number | — |
| `shadowBias` | number | — |
| `shadowNormalBias` | number | — |
| `shadowSoftness` | number | — |
| `shadowStrength` | number | — |
| `shadowNear` | number | — |
| `volumetric` | boolean | — |
| `volumetricIntensity` | number | — |
| `shadowFilter` | string | `["pcf","pcss"]` |
| `shadowAngularRadius` | number | — |
| `shadowMaxPenumbra` | number | — |

#### `render`

| Field | Type or vector length | Declared choices |
| --- | --- | --- |
| `enabled` | boolean | — |
| `mesh` | asset | — |
| `material` | asset | — |
| `color` | 4 | — |
| `castShadows` | boolean | — |
| `receiveShadows` | boolean | — |
| `lod` | boolean | — |
| `impostor` | boolean | — |
| `occluder` | boolean | Unset allows automatic selection of rigid opaque boxes and eligible GLB meshes. True explicitly selects eligible opaque geometry. False opts out. |
| `occlusionCull` | boolean | False exempts this mesh from Hi-Z rejection. |
| `mobility` | string | `["static","dynamic"]` |

#### `collider`

| Field | Type or vector length | Declared choices |
| --- | --- | --- |
| `enabled` | boolean | — |
| `type` | string | `["box","sphere","obb"]` |
| `radius` | number | — |
| `halfExtents` | 3 | — |
| `trigger` | boolean | — |
| `layer` | number | — |
| `mask` | number | — |

#### `rigidbody`

| Field | Type or vector length | Declared choices |
| --- | --- | --- |
| `enabled` | boolean | — |
| `type` | string | `["static","dynamic"]` |
| `mass` | number | — |
| `gravityScale` | number | — |
| `restitution` | number | — |
| `friction` | number | — |
| `allowSleep` | boolean | — |
| `angular` | boolean | — |
| `angularDamping` | number | — |

#### `character`

| Field | Type or vector length | Declared choices |
| --- | --- | --- |
| `enabled` | boolean | — |
| `playerInput` | boolean | — |
| `cameraRelative` | boolean | — |
| `radius` | number | — |
| `height` | number | — |
| `skin` | number | — |
| `stepHeight` | number | — |
| `slopeLimit` | number | — |
| `groundSnap` | number | — |
| `gravityScale` | number | — |
| `speed` | number | — |
| `jumpSpeed` | number | — |
| `layer` | number | — |
| `mask` | number | — |

#### `script`

| Field | Type or vector length | Declared choices |
| --- | --- | --- |
| `enabled` | boolean | — |
| `asset` | string | — |
| `bindings` | scriptBindings | — |

#### `audioListener`

| Field | Type or vector length | Declared choices |
| --- | --- | --- |
| `enabled` | boolean | — |
| `target` | 3 | — |

#### `audioSource`

| Field | Type or vector length | Declared choices |
| --- | --- | --- |
| `enabled` | boolean | — |
| `clip` | string | — |
| `bus` | string | `["master","music","sfx","voice"]` |
| `volume` | number | — |
| `loop` | boolean | — |
| `spatial` | boolean | — |
| `refDistance` | number | — |
| `maxDistance` | number | — |
| `rolloff` | number | — |

### Scene settings

#### `environment`

| Path | Default | Choices / range | Notes |
| --- | --- | --- | --- |
| `environment.background.type` | `"solid"` | `["solid","procedural","hdr","video"]` | — |
| `environment.background.color` | `[0.035,0.055,0.09,1]` | 0 to 64 | linearColor |
| `environment.background.asset` | `""` | environmentHDR | — |
| `environment.background.intensity` | `1` | 0 to 64 | — |
| `environment.background.videoLoop` | `true` | — | — |
| `environment.background.videoFrameRate` | `0` | 0 to 60 (integer) | — |
| `environment.lighting.mode` | `"ambient"` | `["none","ambient","ibl"]` | — |
| `environment.lighting.source` | `"background"` | `["background","asset","procedural"]` | — |
| `environment.lighting.asset` | `""` | environmentHDR | — |
| `environment.lighting.videoUpdateHz` | `0` | 0 to 60 (integer) | — |
| `environment.lighting.color` | `[0.12,0.14,0.19]` | 0 to 64 | linearColor |
| `environment.lighting.intensity` | `1` | 0 to 64 | — |
| `environment.lighting.qualityPreset` | `"global"` | `["performance","balanced","realistic","auto","manual","global"]` | — |
| `environment.lighting.cubeSize` | `64` | `[32,64,128]` | Manual: `qualityPreset` |
| `environment.atmosphere.enabled` | `false` | — | — |
| `environment.atmosphere.sunSource` | `"directional"` | `"directional"`, `"manual"` | — |
| `environment.atmosphere.sunElevation` | `35` | 5 to 90 degrees | Manual sun |
| `environment.atmosphere.sunAzimuth` | `0` | -180 to 180 degrees | Manual sun |
| `environment.atmosphere.qualityPreset` | `"global"` | `"performance"`, `"balanced"`, `"realistic"`, `"auto"`, `"manual"`, `"global"` | Processing |
| `environment.atmosphere.updateHz` | `1` | 0.1 to 4 | Manual: `qualityPreset` |
| `environment.atmosphere.bakeSamples` | `64` | 16, 32, 64 | Manual: `qualityPreset` |
| `environment.atmosphere.visualPreset` | `"normal"` | `"normal"`, `"cinematic"`, `"manual"` | Appearance |
| `environment.atmosphere.hazeEnabled` | `true` | — | Only while atmosphere is enabled |
| `environment.atmosphere.turbidity` | `2` | 1 to 8 | Manual: `visualPreset` |
| `environment.atmosphere.groundAlbedo` | `0.2` | 0 to 1 | Manual: `visualPreset` |
| `environment.atmosphere.rayleigh` | `1` | 0 to 4 | Manual: `visualPreset` |
| `environment.atmosphere.mie` | `1` | 0 to 4 | Manual: `visualPreset` |
| `environment.atmosphere.anisotropy` | `0.76` | -0.9 to 0.9 | Manual: `visualPreset` |
| `environment.atmosphere.hazeDensity` | `0.002` | 0 to 2 | Manual: `visualPreset` |
| `environment.fog.enabled` | `false` | — | — |
| `environment.fog.mode` | `"global"` | `["global","distance","dense"]` | — |
| `environment.fog.color` | `[0.38,0.46,0.53]` | 0 to 64 | linearColor |
| `environment.fog.density` | `0.004` | 0 to 10 | — |
| `environment.fog.start` | `0.65` | 0 to 0.98 | — |
| `environment.fog.end` | `0.97` | 0.001 to 1 | — |
| `environment.fog.intensity` | `1` | 0 to 1 | — |
| `environment.weather.enabled` | `false` | — | — |
| `environment.weather.preset` | `"clear"` | `["clear","clouds","wet","puddles","overcast","rain","snow","mist"]` | — |
| `environment.weather.qualityPreset` | `"global"` | `["performance","balanced","realistic","auto","manual","global"]` | — |
| `environment.weather.rainCount` | `2400` | 0 to 8192 (integer) | Manual: `qualityPreset` |
| `environment.weather.snowCount` | `1200` | 0 to 8192 (integer) | Manual: `qualityPreset` |
| `environment.weather.cloudOctaves` | `2` | 1 to 3 (integer) | Manual: `qualityPreset` |
| `environment.wind.enabled` | `false` | — | — |
| `environment.wind.velocity` | `[0,0,0]` | -100 to 100 | — |
| `environment.wind.gust` | `0` | 0 to 1 | — |
| `environment.wind.period` | `8` | 0.1 to 3600 | — |
| `environment.wind.turbulence` | `0` | 0 to 100 | — |
| `environment.wind.wavelength` | `32` | 0.1 to 1000000 | — |

#### `physics`

| Path | Default | Choices / range | Notes |
| --- | --- | --- | --- |
| `physics.gravity` | `[0,-9.81,0]` | -1000000 to 1000000 | — |

#### `rendering`

| Path | Default | Choices / range | Notes |
| --- | --- | --- | --- |
| `rendering.tonemap` | `"neutral"` | `["none","neutral","aces","reinhard","agx"]` | — |
| `rendering.exposure` | `1` | 0.001 to 100 | — |
| `rendering.ambientOcclusion` | `false` | — | — |
| `rendering.ambientOcclusionMode` | `"horizon"` | `["horizon","ssao"]` | — |
| `rendering.ambientOcclusionPreset` | `"global"` | `["performance","balanced","realistic","auto","manual","global"]` | — |
| `rendering.ambientOcclusionQuality` | `"low"` | `["low","medium","high"]` | Manual: `ambientOcclusionPreset` |
| `rendering.ambientOcclusionRadius` | `0.8` | 0.01 to 10 | Manual: `ambientOcclusionPreset` |
| `rendering.ambientOcclusionStrength` | `0.5` | 0 to 4 | Manual: `ambientOcclusionPreset` |
| `rendering.bloom` | `false` | — | — |
| `rendering.bloomPreset` | `"global"` | `["performance","balanced","realistic","auto","manual","global"]` | — |
| `rendering.bloomQuality` | `"low"` | `["low","high"]` | Manual: `bloomPreset` |
| `rendering.bloomIntensity` | `0.1` | 0 to 4 | Manual: `bloomPreset` |
| `rendering.bloomThreshold` | `1` | 0 to 64 | Manual: `bloomPreset` |
| `rendering.bloomRadius` | `1` | 0.01 to 10 | Manual: `bloomPreset` |
| `rendering.bloomMode` | `"physical"` | `["classic","physical"]` | Manual: `bloomPreset` |
| `rendering.streak.enabled` | `false` | — | — |
| `rendering.streak.preset` | `"global"` | `["performance","balanced","realistic","auto","manual","global"]` | — |
| `rendering.streak.quality` | `"low"` | `["low","high"]` | Manual: `preset` |
| `rendering.streak.length` | `4` | 1 to 5 (integer) | Manual: `preset` |
| `rendering.streak.threshold` | `1.5` | 0.01 to 100 | Manual: `preset` |
| `rendering.streak.intensity` | `0.1` | 0 to 2 | Manual: `preset` |
| `rendering.flare.enabled` | `false` | — | — |
| `rendering.flare.preset` | `"global"` | `["performance","balanced","realistic","auto","manual","global"]` | — |
| `rendering.flare.hdr` | `true` | — | Manual: `preset` |
| `rendering.flare.intensity` | `0.45` | 0 to 5 | Manual: `preset` |
| `rendering.vignette.enabled` | `false` | — | — |
| `rendering.vignette.preset` | `"global"` | `["performance","balanced","realistic","auto","manual","global"]` | — |
| `rendering.vignette.intensity` | `0.12` | 0 to 1 | Manual: `preset` |
| `rendering.autoExposure.enabled` | `false` | — | — |
| `rendering.autoExposure.preset` | `"global"` | `["performance","balanced","realistic","auto","manual","global"]` | — |
| `rendering.autoExposure.key` | `0.18` | 0.02 to 0.8 | Manual: `preset` |
| `rendering.autoExposure.min` | `0.5` | 0.01 to 32 | Manual: `preset` |
| `rendering.autoExposure.max` | `2` | 0.01 to 64 | Manual: `preset` |
| `rendering.autoExposure.speedUp` | `1.2` | 0.05 to 20 | Manual: `preset` |
| `rendering.autoExposure.speedDown` | `2.5` | 0.05 to 20 | Manual: `preset` |
| `rendering.autoExposure.compensation` | `0` | -4 to 4 | Manual: `preset` |
| `rendering.grading.enabled` | `false` | — | — |
| `rendering.grading.preset` | `"global"` | `["performance","balanced","realistic","auto","manual","global"]` | — |
| `rendering.grading.contrast` | `1` | 0.5 to 2 | Manual: `preset` |
| `rendering.grading.saturation` | `1` | 0 to 2 | Manual: `preset` |
| `rendering.grading.intensity` | `1` | 0 to 1 | Manual: `preset` |
| `rendering.lut.enabled` | `false` | — | — |
| `rendering.lut.preset` | `"global"` | `["performance","balanced","realistic","auto","manual","global"]` | — |
| `rendering.lut.look` | `"natural"` | `["natural","cinematic","warm","cool","tealOrange","vintage","noir"]` | — |
| `rendering.lut.intensity` | `0.65` | 0 to 1 | — |
| `rendering.lut.resolution` | `17` | `[17,33]` | Manual: `preset` |
| `rendering.aa.enabled` | `false` | — | — |
| `rendering.aa.preset` | `"global"` | `["performance","balanced","realistic","auto","manual","global"]` | — |
| `rendering.aa.mode` | `"spatial"` | `["spatial","temporal"]` | — |
| `rendering.aa.quality` | `"low"` | `["low","high"]` | Manual: `preset` |
| `rendering.aa.intensity` | `0.8` | 0 to 1 | Manual: `preset` |
| `rendering.sharpen.enabled` | `false` | — | — |
| `rendering.sharpen.preset` | `"global"` | `["performance","balanced","realistic","auto","manual","global"]` | — |
| `rendering.sharpen.intensity` | `0.25` | 0 to 1 | Manual: `preset` |

#### `shadows`

| Path | Default | Choices / range | Notes |
| --- | --- | --- | --- |
| `shadows.enabled` | `true` | — | — |
| `shadows.qualityPreset` | `"global"` | `["performance","balanced","realistic","auto","manual","global"]` | — |
| `shadows.resolution` | `1024` | `[128,256,512,1024,2048,4096]` | Manual: `qualityPreset` |
| `shadows.maxCascades` | `2` | 1 to 3 (integer) | Manual: `qualityPreset` |
| `shadows.maxViews` | `6` | 1 to 8 (integer) | Manual: `qualityPreset` |
| `shadows.filter` | `"light"` | `["light","pcf","pcss"]` | Manual: `qualityPreset` |
| `shadows.cache` | `true` | — | — |
| `shadows.coarseCulling` | `true` | — | — |

#### `globalIllumination`

| Path | Default | Choices / range | Notes |
| --- | --- | --- | --- |
| `globalIllumination.enabled` | `false` | — | — |
| `globalIllumination.qualityPreset` | `"global"` | `["performance","balanced","realistic","auto","manual","global"]` | — |
| `globalIllumination.samples` | `8` | 4 to 16 (integer) | Manual: `qualityPreset` |
| `globalIllumination.resolutionDivisor` | `4` | `[2,4]` | Manual: `qualityPreset` |
| `globalIllumination.radius` | `1.5` | 0.05 to 10 | — |
| `globalIllumination.intensity` | `1` | 0 to 4 | — |
| `globalIllumination.debug` | `false` | — | — |

#### `volumetricLighting`

| Path | Default | Choices / range | Notes |
| --- | --- | --- | --- |
| `volumetricLighting.enabled` | `false` | — | — |
| `volumetricLighting.qualityPreset` | `"global"` | `["performance","balanced","realistic","auto","manual","global"]` | — |
| `volumetricLighting.steps` | `16` | 4 to 32 (integer) | Manual: `qualityPreset` |
| `volumetricLighting.resolutionDivisor` | `4` | `[2,4]` | Manual: `qualityPreset` |
| `volumetricLighting.maxLocalLights` | `2` | 0 to 4 (integer) | Manual: `qualityPreset` |
| `volumetricLighting.density` | `0.02` | 0 to 2 | — |
| `volumetricLighting.intensity` | `1` | 0 to 16 | — |
| `volumetricLighting.anisotropy` | `0.6` | -0.9 to 0.9 | — |
| `volumetricLighting.maxDistance` | `100` | 0.1 to 1000 | — |

#### `lightmapping`

| Path | Default | Choices / range | Notes |
| --- | --- | --- | --- |
| `lightmapping.bakingLights` | `"autobake"` | `["off","autobake"]` | — |

### Package runtime settings

The group names below are editor categories; package settings are flat. Resolution is null or a positive integer pair up to 4096 per dimension. The FPS ceiling accepts finite non-negative values. `scriptHz` inherits `physicsHz` if omitted, adaptive enablement defaults to auto profile, and the minimum scale is bounded by the authored scale. `touch` defaults to true; deferred prefab loading is optional.

#### runtime

| Field | Schema default | Choices / range | Notes |
| --- | --- | --- | --- |
| `fps` | `60` | 0 to Infinity | — |
| `physicsHz` | `60` | 15 to 120 (integer) | — |
| `scriptHz` | `60` | 15 to 120 (integer) | — |

#### quality

| Field | Schema default | Choices / range | Notes |
| --- | --- | --- | --- |
| `quality` | `"auto"` | `["performance","balanced","realistic","auto","manual"]` | — |
| `resolution` | `null` | — | — |
| `resolutionScale` | `1` | 0.25 to 1 | — |
| `minResolutionScale` | `0.55` | 0.25 to 1 | — |
| `adaptiveQuality` | `true` | — | — |
| `adaptResolution` | `true` | — | — |
| `adaptShadows` | `true` | — | — |
| `adaptLOD` | `true` | — | — |
| `adaptPost` | `true` | — | — |

### Material document (.mat)

Version 1, with optional identity/provenance and a `maps` object of registered asset references. Required fields, defaults and supported choices follow the material codec; some fields depend on workflow. The validator is authoritative.

| Field | Type / length | Default | Maximum | Choices | Required |
| --- | --- | --- | --- | --- | --- |
| `baseColor` | 4 | `[1,1,1,1]` | 1 | — | Yes |
| `roughness` | number | `0.65` | 1 | — | Yes |
| `metallic` | number | `0` | 1 | — | Yes |
| `workflow` | string | `"metallicRoughness"` | — | `["metallicRoughness","specularGlossiness"]` | No |
| `specularFactor` | number | `1` | 1 | — | No |
| `specularColor` | 3 | `[1,1,1]` | 65504 | — | No |
| `normalScale` | number | `1` | 65504 | — | No |
| `aoStrength` | number | `1` | 1 | — | No |
| `emissiveColor` | 3 | `[0,0,0]` | 65504 | — | No |
| `unlit` | boolean | `false` | — | — | No |
| `alphaMode` | string | `"opaque"` | — | `["opaque","mask","blend"]` | No |
| `alphaCutoff` | number | `0.5` | 1 | — | No |

Texture map slots: `texture`, `normalMap`, `ormMap`, `aoMap`, `emissiveMap`, `specularMap`, `specularColorMap`.

## 10. Application entry point inventory

The following original 126 names and the eight additions listed under Effects below are exported from [`src/index.js`](index.js). The source links point to the current implementation modules. Signatures are derived from the runtime exports and are not a promise that arbitrary low-level calls are safe during an active scene. Start with the session API in section 2. The source validators and lifecycle contracts are authoritative.

| Export | Kind | Source |
| --- | --- | --- |
| `ASSET_LIMIT` | number | [assets/asset-input.js](assets/asset-input.js) |
| `Actant` | Class | [core/world.js](core/world.js) |
| `AnimationController` | Class | [animation/state-machine.js](animation/state-machine.js) |
| `AnimationSystem` | Class | [animation/animator.js](animation/animator.js) |
| `AudioClipCommands` | Class | [audio/audio.js](audio/audio.js) |
| `BlendTreeController` | Class | [animation/blend-tree.js](animation/blend-tree.js) |
| `Clock` | Class | [core/clock.js](core/clock.js) |
| `CollisionFlags` | Data / schema | [physics/character.js](physics/character.js) |
| `CooperativeWork` | Class | [core/cooperative-work.js](core/cooperative-work.js) |
| `ENVIRONMENT_FACES` | Array | [assets/environment-document.js](assets/environment-document.js) |
| `Engine` | Class | [engine.js](engine.js) |
| `Gizmos` | Class | [renderer/gizmos.js](renderer/gizmos.js) |
| `Input` | Class | [core/input.js](core/input.js) |
| `LEGACY_ASSET_LIMIT` | number | [assets/asset-input.js](assets/asset-input.js) |
| `MorphState` | Class | [animation/morph.js](animation/morph.js) |
| `Physics` | Class | [physics/physics.js](physics/physics.js) |
| `SceneManager` | Class | [core/scene-manager.js](core/scene-manager.js) |
| `Script` | Class | [core/scripts.js](core/scripts.js) |
| `SimulationInput` | Class | [core/input.js](core/input.js) |
| `SimulationWorker` | Class | [core/simulation-worker.js](core/simulation-worker.js) |
| `StaticAssetStreaming` | Class | [streaming/static-assets.js](streaming/static-assets.js) |
| `Transform` | Class | [core/world.js](core/world.js) |
| `VisualStreaming` | Class | [streaming/visual.js](streaming/visual.js) |
| `World` | Class | [core/world.js](core/world.js) |
| `adaptiveTargetFPS(fps)` | Function | [renderer/adaptive-quality.js](renderer/adaptive-quality.js) |
| `animationPresets` | Data / schema | [animation/animator.js](animation/animator.js) |
| `applyPresentationQuality(engine,input,{refreshProfile=true}={})` | Function | [assets/project-settings.js](assets/project-settings.js) |
| `applySceneSettings(engine,input={},assets=new Map())` | Function | [core/scene-settings.js](core/scene-settings.js) |
| `assetBytes(file)` | Function | [assets/project-resources.js](assets/project-resources.js) |
| `assetIdValid(id)` | Function | [assets/asset-input.js](assets/asset-input.js) |
| `audioDocuments(document)` | Function | [core/scene-references.js](core/scene-references.js) |
| `bakeCube(sample,size=32,samples=64)` | Function | [renderer/environment.js](renderer/environment.js) |
| `boxGeometry()` | Function | [renderer/geometry.js](renderer/geometry.js) |
| `cameraControllerDefaults` | Data / schema | [core/camera.js](core/camera.js) |
| `cameraViewTarget(camera,m=camera.transform.update(),simulation=false)` | Function | [core/camera.js](core/camera.js) |
| `capsuleGeometry(radius=.35,height=1.8,segments=16,hemisphereRings=6)` | Function | [renderer/geometry.js](renderer/geometry.js) |
| `captureSceneComponent(type,data,assets)` | Function | [core/scene.js](core/scene.js) |
| `compose(p, r, s, out = new Float32Array(16))` | Function | [core/math.js](core/math.js) |
| `controlSceneModelAnimation(actant,command)` | Function | [core/scene.js](core/scene.js) |
| `cookCompound(parts)` | Function | [physics/compound.js](physics/compound.js) |
| `cookConvex(positions,indices)` | Function | [physics/convex.js](physics/convex.js) |
| `cookTriangleMesh(positions,indices,{maxTriangles=65536}={})` | Function | [physics/triangle-mesh.js](physics/triangle-mesh.js) |
| `cookTriangleMeshAsync(positions,indices,{signal,maxTriangles=65536,workerFactory=()=>new Worker(new URL('./mesh-cook-worker.js',import.meta.url),{type:'module'})}={})` | Function | [physics/mesh-cook-async.js](physics/mesh-cook-async.js) |
| `createAnimationClip(skeleton,{name='Clip',duration,tracks=[]}={})` | Function | [animation/pose.js](animation/pose.js) |
| `createAnimationGraph({initial,parameters={},states,transitions=[]}={})` | Function | [animation/state-machine.js](animation/state-machine.js) |
| `createAuthoredMaterial(renderer,document,textures={})` | Function | [assets/material-document.js](assets/material-document.js) |
| `createBlendTree({parameter='speed',points}={})` | Function | [animation/blend-tree.js](animation/blend-tree.js) |
| `createBlendTree2D({parameters=['moveX','moveY'],points}={})` | Function | [animation/blend-space.js](animation/blend-space.js) |
| `createMorphTrack(times,values,width,interpolation='LINEAR')` | Function | [animation/morph.js](animation/morph.js) |
| `createSkeleton(joints,{inverseBindMatrices}={})` | Function | [animation/pose.js](animation/pose.js) |
| `createWorkerScenePresentation(renderer,scene,{assets=new Map(),remoteInput=false,interpolatePhysics=false,morph=false,interpolatePoses=false,remoteAudio=false,prefabs=[],deferredPrefabs=[]}={})` | Function | [core/scene.js](core/scene.js) |
| `cubeSampler(size,faces)` | Function | [renderer/environment.js](renderer/environment.js) |
| `defaultFollowOffset` | Array | [core/camera.js](core/camera.js) |
| `diffuseSH(sample,count=2048)` | Function | [renderer/environment.js](renderer/environment.js) |
| `environmentCubeDocument(value)` | Function | [assets/environment-document.js](assets/environment-document.js) |
| `flyAxes(yaw,pitch)` | Function | [core/camera.js](core/camera.js) |
| `flyDelta(yaw,pitch,{forward=0,right=0,up=0},distance)` | Function | [core/camera.js](core/camera.js) |
| `fogPreset(mode='global',preset='balanced')` | Function | [renderer/fog.js](renderer/fog.js) |
| `gameHUD(value=[])` | Function | [core/game-ui.js](core/game-ui.js) |
| `getAnimationTracks(clip)` | Function | [animation/pose.js](animation/pose.js) |
| `getSkeletonDefinition(skeleton)` | Function | [animation/pose.js](animation/pose.js) |
| `hudActions` | Array | [core/game-ui.js](core/game-ui.js) |
| `hudAnchors` | Array | [core/game-ui.js](core/game-ui.js) |
| `hudImage(read,id,signal)` | Function | [assets/project-resources.js](assets/project-resources.js) |
| `hudTypes` | Array | [core/game-ui.js](core/game-ui.js) |
| `instantiateScene(engine, scene, { assets = new Map(), parent = engine.root, maxActants=MAX_ACTANTS, replaceRoot=null, runtimePrefab=false } = {})` | Function | [core/scene.js](core/scene.js) |
| `isAudioAsset(path)` | Function | [audio/audio.js](audio/audio.js) |
| `isEnvironmentFaceAsset(path)` | Function | [assets/environment-document.js](assets/environment-document.js) |
| `isEnvironmentVideoAsset(path)` | Function | [assets/environment-document.js](assets/environment-document.js) |
| `isMaterialAsset(path)` | Function | [assets/material-document.js](assets/material-document.js) |
| `isPrefabAsset(name)` | Function | [core/scene.js](core/scene.js) |
| `loadGLBAnimationClips(input,{skinIndex,strict=false,maxInputBytes=64*1048576,signal}={})` | Function | [assets/glb-data.js](assets/glb-data.js) |
| `materialDocument(value,{includeProvenance=true}={})` | Function | [assets/material-document.js](assets/material-document.js) |
| `materialFieldMax(field,document)` | Function | [assets/material-document.js](assets/material-document.js) |
| `materialFieldSchema` | Data / schema | [assets/material-document.js](assets/material-document.js) |
| `materialSnapshot(document)` | Function | [assets/material-document.js](assets/material-document.js) |
| `materialTextureSlots` | Data / schema | [assets/material-document.js](assets/material-document.js) |
| `mergeMaterialDocument(previous,value,options)` | Function | [assets/material-document.js](assets/material-document.js) |
| `mountGameHUD(container,widgets,{onAction=()=>{},resolveImage,onError=console.error,interactive=true}={})` | Function | [core/game-ui.js](core/game-ui.js) |
| `multiply(a, b, out = new Float32Array(16), aOffset = 0, bOffset = 0, outOffset = 0, columns = 4)` | Function | [core/math.js](core/math.js) |
| `newMaterialDocument()` | Function | [assets/material-document.js](assets/material-document.js) |
| `openProjectGame(canvas,manifestURL,{createEngine=xactoraengine.create,allowProjectScripts=false,systems:systemOptions,source=null,onError=console.error}={})` | Function | [assets/project-game.js](assets/project-game.js) |
| `packMorph(vertexCount,targets,options)` | Function | [renderer/morph.js](renderer/morph.js) |
| `parentLocalDelta(parent,v)` | Function | [core/math.js](core/math.js) |
| `physicsComponentError(rb,character,collider)` | Function | [physics/physics.js](physics/physics.js) |
| `prefabDocument(document)` | Function | [core/scene.js](core/scene.js) |
| `rasterDimensions(bytes,mime)` | Function | [assets/glb.js](assets/glb.js) |
| `readTextureBytes(stream,scratch,length)` | Function | [assets/texture-transfer.js](assets/texture-transfer.js) |
| `referencedAssets(document,{includeAudio=true,includeScripts=true,includeBakeSources=true}={})` | Function | [core/scene-references.js](core/scene-references.js) |
| `renderDocuments(document)` | Function | [core/scene-references.js](core/scene-references.js) |
| `retargetAnimationClip(sourceClip,targetSkeleton,options={})` | Function | [animation/retarget.js](animation/retarget.js) |
| `runtimeFieldValid(key,value)` | Function | [assets/project-settings.js](assets/project-settings.js) |
| `runtimeFieldValue(settings,key)` | Function | [assets/project-settings.js](assets/project-settings.js) |
| `runtimeSettingsSchema` | Data / schema | [assets/project-settings.js](assets/project-settings.js) |
| `sameMaterialMaps(a={},b={})` | Function | [assets/material-document.js](assets/material-document.js) |
| `samplePose(skeleton,clip=null,time=0,{loop=true,jointPlan=null,blend=null,retainLocalTRS=false}={})` | Function | [animation/pose.js](animation/pose.js) |
| `sceneActantCount(root,exclude=null)` | Function | [core/scene.js](core/scene.js) |
| `sceneComponentOptions` | Data / schema | [core/scene.js](core/scene.js) |
| `sceneComponentSchemas` | Data / schema | [core/scene.js](core/scene.js) |
| `sceneCount(doc)` | Function | [core/scene-references.js](core/scene-references.js) |
| `sceneLimits` | Data / schema | [core/scene.js](core/scene.js) |
| `sceneModelAnimation(actant,animation=null)` | Function | [core/scene.js](core/scene.js) |
| `sceneModelRoot(actant)` | Function | [core/scene.js](core/scene.js) |
| `sceneNodeDocument(world,nodes)` | Function | [core/scene.js](core/scene.js) |
| `sceneSettings(input={})` | Function | [core/scene-settings.js](core/scene-settings.js) |
| `sceneSettingsSchema` | Data / schema | [core/scene-settings.js](core/scene-settings.js) |
| `scriptBindings(component)` | Function | [core/scripts.js](core/scripts.js) |
| `scriptDocuments(document)` | Function | [core/scene-references.js](core/scene-references.js) |
| `seekSceneModelAnimation(actant,time)` | Function | [core/scene.js](core/scene.js) |
| `serializeScene(root, { assets = new Map(), format = 'nodes', exclude = null } = {})` | Function | [core/scene.js](core/scene.js) |
| `setSceneModelClip(actant,sourceIndex)` | Function | [core/scene.js](core/scene.js) |
| `sphereGeometry(segments = 24, rings = 16)` | Function | [renderer/geometry.js](renderer/geometry.js) |
| `textureMime(path)` | Function | [assets/material-document.js](assets/material-document.js) |
| `toLinear(x)` | Function | [gpu/textures.js](gpu/textures.js) |
| `toSRGB(x)` | Function | [gpu/textures.js](gpu/textures.js) |
| `touchLayout(value=defaultTouchLayout)` | Function | [core/input.js](core/input.js) |
| `validateSceneComponent(type,data,context)` | Function | [core/scene.js](core/scene.js) |
| `validateSceneComponents(type,documents,{assets=new Map(),renderer}={})` | Function | [core/scene.js](core/scene.js) |
| `validateSceneSettingsAssets(settings,assets)` | Function | [core/scene-settings.js](core/scene-settings.js) |
| `validateScriptBindings(value)` | Function | [core/scripts.js](core/scripts.js) |
| `vec3(x = 0, y = 0, z = 0)` | Function | [core/math.js](core/math.js) |
| `viewAngles(position,target)` | Function | [core/camera.js](core/camera.js) |
| `worldBounds(b,m)` | Function | [core/math.js](core/math.js) |
| `xactoraengine` | Class | [engine.js](engine.js) |

### Class member reference

The following are current own prototype and static members of exported classes (excluding underscore-prefixed and private names). Instance properties are described in the lifecycle sections and source. Signatures show accepted parameter names and defaults, not complete validation. Internal lifecycle methods remain subject to ownership rules. `Engine` and `xactoraengine` are aliases.

#### `Actant` — [source](core/world.js)

| Member | Kind |
| --- | --- |
| `tags` | Accessor (read) |
| `findByTag(...groups)` | Method |
| `active` | Accessor (read) |
| `setEnabled(v)` | Method |
| `addChild(child, before = null)` | Method |
| `addComponent(type, data = {})` | Method |
| `getComponent(type)` | Method |
| `updateComponent(type, patch)` | Method |
| `setComponentEnabled(type, enabled)` | Method |
| `removeComponent(type)` | Method |
| `onDestroy(callback)` | Method |
| `destroy()` | Method |

#### `AnimationController` — [source](animation/state-machine.js)

| Member | Kind |
| --- | --- |
| `set(name,value)` | Method |
| `get(name)` | Method |
| `trigger(name)` | Method |
| `resetTrigger(name)` | Method |
| `setTrigger(name,value)` | Method |
| `update(dt)` | Method |
| `report()` | Method |

#### `AnimationSystem` — [source](animation/animator.js)

| Member | Kind |
| --- | --- |
| `addController(root,controller)` | Method |
| `removeController(root,controller)` | Method |
| `fullPose(s)` | Method |
| `getRenderPose(actant)` | Method |
| `getPose(actant)` | Method |
| `getPlaybackTime(actant)` | Method |
| `getSampleTime(actant)` | Method |
| `getBlendSample(actant)` | Method |
| `isDeferred(actant)` | Method |
| `resolvePending(s,c)` | Method |
| `evaluate(s,c,plan,time,poseTime,key,frame)` | Method |
| `update(dt,camera=null,{deferRenderPoses=false,simulationHz=0}={})` | Method |
| `addAsset(frame,asset)` | Method |
| `prepareSample(s,c,resolvePose=false)` | Method |
| `sampleState(s,c,frame,alreadyDeferred=false,resolvePose=false)` | Method |

#### `AudioClipCommands` — [source](audio/audio.js)

| Member | Kind |
| --- | --- |
| `hasPending` | Accessor (read) |
| `enqueue(command, actant = null)` | Method |
| `playClip(actant)` | Method |
| `stopClip(actant)` | Method |
| `setClipBusVolume(bus, volume)` | Method |
| `invalidate(actant)` | Method |
| `drain()` | Method |

#### `BlendTreeController` — [source](animation/blend-tree.js)

| Member | Kind |
| --- | --- |
| `set(name,value)` | Method |
| `get(name)` | Method |
| `update(dt)` | Method |
| `report()` | Method |

#### `Clock` — [source](core/clock.js)

| Member | Kind |
| --- | --- |
| `reset()` | Method |
| `rebase()` | Method |
| `setFPS(fps)` | Method |
| `setTimeScale(scale)` | Method |
| `publish(out,dt,real,fixed)` | Method |
| `report()` | Method |
| `tick(now,fixed,render,{canStep,canPresent,manualFrame=false,simulationPresentation=false,onTick}={})` | Method |
| `present(render,simulationPresentation=false)` | Method |

#### `CooperativeWork` — [source](core/cooperative-work.js)

| Member | Kind |
| --- | --- |
| `budgetMs` | Accessor (read) |
| `adjustInputBytes(delta)` | Method |
| `releaseInput()` | Method |
| `reserveDecoded(bytes)` | Method |
| `releaseDecoded(bytes=this.decodedReserved)` | Method |
| `abort(reason)` | Method |
| `check()` | Method |
| `run(stage,fn)` | Method |
| `wait(stage,fn,check=true)` | Method |
| `checkpoint(force=false,normalPriority=false)` | Method |
| `iterate(stage,iterator)` | Method |
| `observeFrame(dt)` | Method |
| `report()` | Method |

#### `Engine` — [source](engine.js)

| Member | Kind |
| --- | --- |
| `static create(canvas, options = {})` | Method |
| `init(canvas, options = {})` | Method |
| `input` | Accessor (read) |
| `bakeMethod` | Accessor (read/write) |
| `bakeQuality` | Accessor (read/write) |
| `setDirectBake(config)` | Method |
| `setEnvironmentProbes(probes,options)` | Method |
| `inspectEnvironmentProbes()` | Method |
| `inspectBakingLights()` | Method |
| `inspectBakeCoverage(options)` | Method |
| `captureBakeDependencies(options)` | Method |
| `validateBakeDependencies(snapshot)` | Method |
| `bakingLights` | Accessor (read/write) |
| `createActant(name)` | Method |
| `origin` | Accessor (read) |
| `toLocal(p)` | Method |
| `toGlobal(p)` | Method |
| `camera` | Accessor (read) |
| `running` | Accessor (read) |
| `sceneGeneration` | Accessor (read) |
| `applySceneGraphics(before,after)` | Method |
| `weather` | Accessor (read) |
| `wind` | Accessor (read) |
| `loadGLB(input,options={})` | Method |
| `loadSOG(input,options={})` | Prepare a bundled SOG for a Worker scene. |
| `loadSplat(input,options={})` | Prepare SOG, 3DGS PLY or XGS using the same [loader](../docs/GAUSSIAN_SPLAT.md#loading-from-javascript). |
| `setQuality(profile='auto')` | Method |
| `setFPS(fps)` | Method |
| `time` | Accessor (read) |
| `setTimeScale(scale)` | Method |
| `openScene(scene,options={})` | Method |
| `updateStreaming(camera=this.camera)` | Method |
| `start({singleFrame=false}={})` | Method |
| `pause()` | Method |
| `closeScene()` | Method |
| `setFrameQueueLimit(limit)` | Method |
| `canSubmitFrame()` | Method |
| `framePipelineReport()` | Method |
| `trackFrameSubmission()` | Method |
| `stop()` | Method |
| `memoryReport()` | Method |
| `audit()` | Method |
| `dispose()` | Method |

#### `Gizmos` — [source](renderer/gizmos.js)

The engine exposes immediate GPU overlay drawing only (`vertex`, `line`, `worldLine`, `screenCircle`, `encode`, `dispose`). Selection, picking, handles, snapping and TRS gestures belong exclusively to `editor/public/editor-gizmos.js`.

| Member | Kind |
| --- | --- |
| `static create(renderer)` | Method |
| `vertex(p,color,depth)` | Method |
| `line(a,b,color,width=1,depth=false)` | Method |
| `worldLine(a,b,color,width=1,depth=false)` | Method |
| `screenCircle(p,r,color,width=1,n=20)` | Method |
| `encode(encoder,output)` | Method |
| `dispose()` | Method |

#### `Input` — [source](core/input.js)

| Member | Kind |
| --- | --- |
| `isDown(code)` | Method |
| `getPointer(id)` | Method |
| `getGamepad(index = 0)` | Method |
| `focused()` | Method |
| `pointerLocked()` | Method |
| `requestPointerLock()` | Method |
| `exitPointerLock()` | Method |
| `mouseButtons()` | Method |
| `setTouchControls(enabled=true,layout=defaultTouchLayout)` | Method |
| `touchMovement()` | Method |
| `touchNavigationActive()` | Method |
| `readCameraControls()` | Method |
| `readCharacterControls()` | Method |
| `captureSimulationControls()` | Method |
| `clear()` | Method |
| `dispose()` | Method |

#### `MorphState` — [source](animation/morph.js)

| Member | Kind |
| --- | --- |
| `setWeights(values)` | Method |
| `reset()` | Method |
| `bindExternal()` | Method |
| `validateExternalWeights(weights,frame,sample=0)` | Method |
| `publishExternalWeights(weights,frame,sample=0)` | Method |
| `sampleNested(clip,time,blend,out,depth)` | Method |
| `sample(clip,time,blend=null)` | Method |

#### `Physics` — [source](physics/physics.js)

| Member | Kind |
| --- | --- |
| `supportsMotion(actant)` | Method |
| `supportsMotionParent(parent)` | Method |
| `validateGameplay(root)` | Method |
| `releaseDestroyed()` | Method |
| `refreshIndex()` | Method |
| `candidates(p,h,d,reuse=false)` | Method |
| `accepts(c,other)` | Method |
| `castCharacter(c,cfg,p,d)` | Method |
| `characterOverlap(c,cfg,p)` | Method |
| `setCharacterMove(actant,x,z)` | Method |
| `jump(actant)` | Method |
| `wake(actant)` | Method |
| `preserveTriggers(actant)` | Method |
| `trackTriggers(c,p,h,precise=null,bodyShape=null)` | Method |
| `clearRayIndex()` | Method |
| `boundedRayCandidates(b)` | Method |
| `queryShapes(b=null,indexedRay=false)` | Method |
| `sphereCastAll(origin,radius,direction,options)` | Method |
| `sphereCast(origin,radius,direction,options)` | Method |
| `raycastAll(origin,direction,options)` | Method |
| `raycast(origin, direction, options)` | Method |
| `sweepBody(c,s,p,delta,out=null)` | Method |
| `trackBodyTriggers(c,s,p)` | Method |
| `correctDynamic(entry,delta)` | Method |
| `angularBody(actant)` | Method |
| `applyTorque(actant,torque)` | Method |
| `applyAngularImpulse(actant,impulse)` | Method |
| `applyImpulseAtPoint(actant,impulse,point)` | Method |
| `stepCharactersWithInput(chars,stream,dt,readPlayerInput,cameraRelativeMove)` | Method |
| `canAutoSleep(rb,c,entry,autoSupport)` | Method |
| `step(dt, readPlayerInput, cameraRelativeMove, presentation=null, frame=-1)` | Method |

#### `SceneManager` — [source](core/scene-manager.js)

| Member | Kind |
| --- | --- |
| `current` | Accessor (read) |
| `settings` | Accessor (read) |
| `settingsRevision` | Accessor (read) |
| `configureSettings(input)` | Method |
| `loaded` | Accessor (read) |
| `load(document,options={})` | Method |
| `setPrefabCatalog(entries,assets,{deferred=[],request=null}={})` | Method |
| `requestPrefab(id)` | Method |
| `registerPreparedPrefab(id,document,assets)` | Method |
| `rejectPreparedPrefab(id,error)` | Method |
| `cancelPreparedPrefab(id)` | Method |
| `resetDeferredPrefabs()` | Method |
| `instantiatePrefab(document,{parent=this.current}={})` | Method |
| `loadURL(url,options={})` | Method |
| `cancelLoad()` | Method |
| `unload(root=this.current)` | Method |
| `clear()` | Method |
| `dispose()` | Method |

#### `Script` — [source](core/scripts.js)

| Member | Kind |
| --- | --- |

#### `SimulationInput` — [source](core/input.js)

| Member | Kind |
| --- | --- |
| `clear()` | Method |
| `accept(sample)` | Method |
| `focused()` | Method |
| `pointerLocked()` | Method |
| `mouseButtons()` | Method |
| `touchNavigationActive()` | Method |
| `readCharacterControls()` | Method |
| `readCameraControls()` | Method |

#### `SimulationWorker` — [source](core/simulation-worker.js)

| Member | Kind |
| --- | --- |
| `static open(moduleURL,options={})` | Method |
| `static openScene(scene,{moduleURL,...options}={})` | Method |
| `request(type,data={},transfer=[])` | Method |
| `snapshot(buffer)` | Method |
| `sendInput(input)` | Method |
| `visualSnapshot(buffer,alpha)` | Method |
| `exchange(buffer,{input=null,visual=false,capture=true,delta=false,alpha}={})` | Method |
| `inspectActant(guid)` | Method |
| `editActant(guid,patch)` | Method |
| `editActants(entries)` | Method |
| `pause()` | Method |
| `resume()` | Method |
| `step()` | Method |
| `close()` | Method |
| `dispose(error=Error('Simulation worker disposed'))` | Method |

#### `StaticAssetStreaming` — [source](streaming/static-assets.js)

| Member | Kind |
| --- | --- |
| `cpuBudget()` | Method |
| `budget()` | Method |
| `prepare(geometry,options={},signal)` | Method |
| `prepareWhole(geometry,atlases)` | Method |
| `discard(asset)` | Method |
| `register(actant,asset,config)` | Method |
| `detach(page,s,retain=false)` | Method |
| `release(page)` | Method |
| `evictCached(required=Infinity)` | Method |
| `expireCache(now)` | Method |
| `unregister(s)` | Method |
| `attach(page,s)` | Method |
| `select(s,transform,eye,reach,snapshot,profile)` | Method |
| `replan(cap,eye,reach,now)` | Method |
| `syncAttachments(plans=this.plans)` | Method |
| `update(camera,{allowUpload=true,now=performance.now()}={})` | Method |
| `retryFailed()` | Method |
| `meshesFor(sources)` | Method |
| `report()` | Method |
| `close()` | Method |

#### `Transform` — [source](core/world.js)

| Member | Kind |
| --- | --- |
| `setLocalMatrix(matrix,offset)` | Method |
| `clearLocalMatrix()` | Method |
| `setPosition(x, y, z)` | Method |
| `setRotation(x, y, z)` | Method |
| `setScale(x, y = x, z = x)` | Method |
| `moveAt(x,y,z)` | Method |
| `rotateAt(x,y,z)` | Method |
| `scaleAt(x,y,z)` | Method |
| `notifyChange()` | Method |
| `markDirty(translationOnly=false)` | Method |
| `presenting` | Accessor (read) |
| `version` | Accessor (read) |
| `update()` | Method |
| `updateSimulation()` | Method |

#### `VisualStreaming` — [source](streaming/visual.js)

| Member | Kind |
| --- | --- |
| `configure({source,chunkSize=64,contains=()=>true,worker=null,bounds=null,heightfieldLOD=false}={})` | Method |
| `preparedBytes()` | Method |
| `waitForPreparation()` | Method |
| `budget()` | Method |
| `release(k)` | Method |
| `releaseLightmaps(pages)` | Method |
| `regionalMaterial(item,pages,geometryBytes)` | Method |
| `evictCached(required=Infinity)` | Method |
| `trimCache()` | Method |
| `expireCache(now)` | Method |
| `cancel(k)` | Method |
| `disable()` | Method |
| `retryFailed()` | Method |
| `syncOrigin()` | Method |
| `select(camera)` | Method |
| `distance(t)` | Method |
| `prioritize(camera,force=false)` | Method |
| `refresh(center,now)` | Method |
| `validate(data)` | Method |
| `terrainSource(items,p)` | Method |
| `terrainLevel(t)` | Method |
| `updateTerrainLOD(nearOnly=false)` | Method |
| `buildTerrainLevel(a,level)` | Method |
| `commit(p)` | Method |
| `start(t)` | Method |
| `update(camera,{allowUpload=true,now=performance.now()}={})` | Method |
| `report()` | Method |

#### `World` — [source](core/world.js)

| Member | Kind |
| --- | --- |
| `toLocal(p)` | Method |
| `toGlobal(p)` | Method |
| `rebaseOrigin(x,z)` | Method |
| `createActant(name = 'Actant', attach = true, identity = null)` | Method |
| `register(type, c)` | Method |
| `unregister(type, c)` | Method |
| `findByTag(...groups)` | Method |
| `query(type)` | Method |
| `touch()` | Method |

For implementation details, consult [Architecture](../docs/ARCHITECTURE.md) and the linked modules. Do not treat internal property assignments as a supported integration API.

## Linked daylight atmosphere

Set `background.type = "procedural"`, `lighting.mode = "ibl"`, `lighting.source = "procedural"`, and `atmosphere.enabled = true` for an outdoor procedural environment. `sunSource = "directional"` uses the first active directional light's normalized ray direction, linear color and intensity; the sky direction is opposite the rays. If no usable directional light exists, the stored manual angles are the fallback. Direct light and shadows respond independently; the sky/IBL rebake is rate-limited (0.5, 1, or 2 Hz and 16, 32, or 64 filter samples for performance, balanced, realistic). The global and auto profiles resolve through the existing resource policy; manual chooses `updateHz` and `bakeSamples`. A global profile change takes effect at the next needed bake. The original lighting profile still owns IBL resolution. No second simulation clock, timer, new GPU pass, texture format or time-of-day system is introduced.

`visualPreset` is independent: normal uses turbidity 2 and haze density 0.002; cinematic uses turbidity 3.5 and density 0.006, with adjusted scattering/albedo/phase. Manual uses authored optical values, which are not overwritten when switching presets. Haze applies the existing exponential fog to geometry using an ambient sky tint sampled away from the solar forward lobe. It shares its density and anisotropy with active volumetric lighting, without changing its processing profile or authored values. The procedural sky is not fogged a second time; direct solar volume contribution is suppressed on background-only procedural sky pixels in this mode. Weather retains priority over fog; disabling haze restores independent fog/volume settings. Volumetric lighting still requires the existing scene switch and per-light `volumetric` opt-in. HDRI, panoramas, cubemaps and videos remain independent rather than being rotated or regenerated. Existing authored atmospheric scenes migrate to manual sun, visual and processing settings (64 samples), with haze off.

This is approximate daylight single scattering, ambient aerial perspective and optional shadowed direct in-scattering, not a spectral atmosphere or a full physical participating-medium solution. No night, lunar or cloud system is added. Haze-only edits and inactive manual values do not invalidate the procedural cube or reset the linked sun. Cubemap filtering remains CPU-side and synchronous on admitted updates; frame spikes, visual quality and low-end behavior must be evaluated using the native report.

## Effects (0.10.44 candidate)

`actant.addComponent('particleSystem', { preset: 'fireball' })` registers a logical visual component; use `actant.updateComponent('particleSystem', { count: 32 })`, `setComponentEnabled`, and `removeComponent` for changes. Authored JSON includes `enabled: true`. `vfxPresetNames`, `vfxDefaultPreset`, and `vfxSettings(options)` are exported from `src/index.js`. Settings resolve inherited `count`, `lifetime` (seconds), `size` (maximum half extent in world units), `seed`, `velocity`, `spread` (velocity variation), `acceleration`, `windResponse` and linear HDR `color` (RGBA). One looping emitter per Actant; use children to combine fire, smoke and embers. Emitter origin follows the Actant; ballistic velocity is world-space, not local rotation or scale. No gameplay collision or real heat, single-shot emission, soft particles or fluid simulation is implemented.

`actant.addComponent('volumeEffect', { preset: 'fire' })` creates an independent shader effect. Both components may coexist on one Actant. The 13 volume presets are `fire`, `smoke`, `fireball`, `explosion`, `plasma`, `steam`, `portal`, `vortex`, `energyShield`, `electricOrb`, `blackSmoke`, `torch`, and `campfire`. Optional overrides: `size` (XYZ local half extents, 0.01–1000 each), linear HDR `color` (RGBA, RGB 0–64, A 0–1), `density` and `speed` (0–16), integer `seed` (0–16777215), `qualityPreset` (`global`, `performance`, `balanced`, `realistic`). Presets inherit values until explicitly overridden. The explosion is a looping pulse, not a gameplay-triggered burst.

AVI integrates animated local density along the view ray inside an ellipsoid, using 2/4/6 samples and one billboard. It approximates absorption, emission and light response. For near-plane crossings, AVI uses a viewport quad and reconstructs view rays clipped to the near plane, rather than rejecting the bounding sphere. It retains the same record, instanced pipeline and sample budget. Depth testing is still approximate (center depth clamped to the clip range); correct intersections with opaque geometry remain pending. It has no soft depth intersection or six-way baked lighting. The renderer reserves the normal two-sample quality when possible, otherwise admits one-sample volumes before restoring samples. Continuity headroom scales with the largest visible footprint; the hard ceiling remains six screen equivalents or the nominal target, whichever is larger. Under overload, nearer candidates take priority before alpha composition is sorted back to front. Effects can still be omitted when the finite sample or memory budget is exhausted. `volumeTargetPixels` is the nominal budget and `volumeBudgetPixels` includes actual continuity work when required. Admitted AVI effects share a packed storage buffer (96 bytes per record, with bounded spare capacity after growth), one frame upload and one instanced draw per consecutive volume run. Alpha particle emitters may split the runs; no per-volume bind group is allocated. `volumeInstances` is the admitted count; `volumeDraws` is the actual run count. `volumeEffectBytes` counts current AVI GPU capacity, not postprocessing volume allocation or total VRAM; `volumeEffectCPUBytes` counts explicit packing scratch. Particles remain GPU-instanced per emitter. Scene/Worker limits remain 10,000 Actants. No physical speed or realism guarantee is implied.

The eight additions to the original 126-name application export inventory are `vfxPresetNames`, `vfxDefaultPreset`, `vfxSettings` ([particle-settings.js](renderer/particle-settings.js)), `volumePresetNames`, `volumeDefaultPreset`, `volumeQualityPresets`, `volumeEffectSettings` ([volume-settings.js](renderer/volume-settings.js)), and `migrateEffectComponents` ([scene.js](core/scene.js)). The first three retain their legacy helper names for API compatibility. Authored scene/prefab `vfx` records migrate to `particleSystem` without losing fields; conflicting legacy and canonical records are rejected. Programmatic calls using the old component name must be updated. Paused authoring sessions with scripts and physics disabled may use `editActant(guid, { effects: { volumeEffect: {enabled:true,preset:'smoke'} } })`; null removes a component. This is not a general gameplay editing API.

## Editor coordinate labels (0.10.39)

Vector inputs display explicit axis letters and a shared axis palette. Authored component and scene values, units and runtime API remain unchanged.

## gaussianSplat (0.10.47 experimental)

The editor creates Gaussian components with `sourceAxes: '3dgs'` to apply the local Z half-turn without rotating the Actant. Specify this field when creating components from code. Missing values behave like `'native'` for legacy scenes and already aligned captures.

Set `asset` to a registered PLY/XGS/SOG v1/v2/v3 asset ID. Optional fields: `qualityPreset` (`global`, `performance`, `balanced`, `realistic`), `lod` (true), `relighting` (false), `castShadows` (false), `receiveShadows` (true), `windResponse` (0, range 0–4). An empty asset is unassigned. Use `decodeGaussianPLY`, `encodeGaussianStream`, `openGaussianStream`, and `gaussianSplatSettings` for native asset processing. Runtime documents share assets by ID; see [limits and format](../docs/GAUSSIAN_SPLAT.md).

## Floating origin in Worker scenes

In the scene inspector under World, enable `floatingOrigin` and set `originThreshold` (4096 by default). For programmatic scenes, set both on `document.settings.world` before opening the scene. An explicit engine creation option `floatingOrigin: true` or `false` overrides the scene. The authoring viewport uses the false override. Play follows the scene.

Use world-space points for conversion, taking parent transforms into account. For example, in a Worker script, store a waypoint with `this.waypoint = this.engine.toGlobal(localWorldPoint)` and retrieve it later with `this.engine.toLocal(this.waypoint)`. The offset is available as `this.engine.origin`. Vectors and velocities require no conversion. See [world grid](../docs/OCCLUSION.md) for horizontal thresholds, physics groups and cache invalidation.
