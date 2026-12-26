# Public integration API — 0.10.32

For a real website use an exported project's `game.json` and module tree. The standard consumer entry point is `openProjectGame` from `src/index.js`. It owns the engine, prepares referenced resources, opens the authoritative scene and returns the session. Do not construct a second local World to implement gameplay.

```js
import { openProjectGame } from './src/index.js';
const game = await openProjectGame(canvas, new URL('./game.json', import.meta.url), {
    allowProjectScripts: true
});
try {
    await game.play();
    await game.waitForPresentation();
    console.log(game.presentation());
    await game.pause();
    await game.step();
    await game.load(game.manifest.startScene);
} finally {
    await game.dispose();
}
```

The manifest must be a valid v2 package. The loader accepts `systems` (`scripts`, `physics`, `animation`, `camera`, `audio` booleans), `allowProjectScripts`, `onError`, and the optional custom `source` for script-disabled authoring. All systems default to enabled, but packaged scripts require explicit trust. The package controls simulation and presentation frequencies, quality, touch, resolution and optional prefab/HUD configuration.

| Method | Meaning |
|---|---|
| `play()` / `pause()` | Resume or pause authoritative simulation/presentation. |
| `step()` | Request one fixed step through the paused session. |
| `load(name)` | Load an included scene; release previous scene resources as applicable. |
| `presentation()` | Current presentation and pipeline counters. |
| `waitForPresentation({after})` | Wait for a completed submission newer than the supplied counter; without `after`, wait for initial presentation. |
| `inspectorTargets` | List of currently available authoritative GUID/name records. |
| `inspectActant(guid)` | Query the Worker for the current state of an admitted target. |
| `editActants(entries)` | Validated grouped edits, while paused, for supported Actants and TRS/enabled fields. |
| `dispose()` | End the session and release its resources; safe to await. |

### Procedural scene without project files

The custom source path is the same one used by the editor. A valid scene has a v2 root, entity map, coordinate convention and settings. The built-in handles `box`, `sphere` and `matte` are supplied by the common project loader. See the runnable [procedural recipe](../lab/procedural-source.js). No project scripts execute through this source. The editor's detached documents are not a second simulated World.

### Native engine services

`Engine` (also `xactoraengine`) is exported by `src/engine.js`. `Engine.create(canvas, options)` initializes WebGPU; `engine.openScene(scene, options)` opens the authoritative Worker session with an asset map when using the lower-level API. `engine.loadGLB(urlOrBlob, options)` uses the common importer and returns the prepared model; callers must keep its resource lifetime consistent with scene consumers. For captured scenes use [`engine.loadSOG` or `engine.loadSplat`](GAUSSIAN_SPLAT.md#loading-from-javascript) and pass the returned asset in the scene asset map. Prefer `openProjectGame` for ownership and disposal of package assets. Never add active Main Actants as a substitute for `openScene`. See `src/engine.js` and `src/core/scene.js` for validated options, not archived 0.9 calls.

### Script and component contract

Project scripts extend `Script`, using `this.actant` and `this.dt`. Lifecycle callbacks: `onInitialize`, `onEnable`, `onUpdate()`, `onDisable`, `onDestroy`. The `sceneComponentSchemas` and `sceneComponentOptions` exports define authored fields; `validateSceneComponent` validates them. `materialDocument()` defines material records; `.mat` remains authoritative. Coordinates are left-handed, Y up, +Z forward. GUIDs identify authored records; do not reuse destroyed runtime identities. See [assets](ASSETS.md).

### Scene component defaults

Use `createSceneComponent(type)` for a new authored component. Each call returns independent data, including `enabled`. The toolbar and starter scene apply their specific choices, such as a Sun's color and intensity, to this same record. The Inspector reads the authored value first. `sceneComponentDefaultValue(type, key, component)` supplies an editing hint for an absent field. A hint can differ from the renderer's final decision.

- A camera or listener can derive its target from its pose. A light can derive its direction, shadow distances, near plane and sampling settings from the scene and renderer. Automatic Render occluders depend on geometry and material. Omission preserves those choices.
- Particle and volume components store a preset and explicit overrides. Changing one vector axis keeps the other axes from each selected component's own preset. Clearing the override restores inheritance.
- Existing Gaussian splats without a basis keep native axes. New splats use 3DGS axes. New scripts use an ordered `bindings` array. Editing a legacy script replaces its single `asset` reference with bindings.

The editor uses `normalizeSceneComponentDefaults(document)` on v2 scenes. Missing Render color, shadow flags and occlusion participation reset to their creation values. Missing LOD and impostor flags reset only for static renders. An explicit mobility choice takes precedence over inferred motion. Other unset optional properties stay absent across saves, including camera-only saves. Explicit false, zero, empty strings and arrays are preserved.

## Application entry point (0.10.17)

Use `import * as engineAPI from './src/index.js'` for the complete application-facing engine namespace or import it from `build/xactora-engine.min.js` in a distribution. The 59 existing named exports from `src/engine.js` remain available; the additional exports expose existing shared runtime and document utilities without copying implementations. `openProjectGame` is now available directly from this application entry.

### Public boundary review (0.10.25)

The application entry retains its previous 126 named exports. Runtime lifecycle and quality operations belong to the engine (`openProjectGame`, `Engine`, `applyPresentationQuality`); document codecs and authoring utilities share the same validations, and are not additional simulation systems. Editor viewport validation and migration are editor-owned; the engine accepts only opaque optional scene `metadata` and ignores it during simulation. The generated module's `__xactoraModule` is an internal build/transport diagnostic, not a recommended application API. No public exports were removed just because the editor does not consume them.

## Current reference (0.10.32)

The [English programming manual](../src/manual.md) describes the current lifecycle, declarative schemas, runtime quality fields, materials and all 126 named exports. The source entry and all engine JavaScript/WGSL are unchanged from physically approved 0.10.31. The 0.10.32 editor diagnostics read existing sampled renderer fields; no new engine configuration or public API is introduced.

## Effects (0.10.44 candidate)

`particleSystem` and `volumeEffect` share the existing scene component lifecycle but have independent schemas and render modes. The application entry has 134 named exports, including legacy `vfxPresetNames`, `vfxDefaultPreset`, `vfxSettings` and new `volumePresetNames`, `volumeDefaultPreset`, `volumeQualityPresets`, `volumeEffectSettings`, `migrateEffectComponents`. Old authored `vfx` records are migrated at document boundaries. Direct script calls must use `particleSystem`. Paused authoring sessions with scripts and physics disabled can update both through `editActant`'s `effects` patch. See [manual](../src/manual.md#effects-01044-candidate).
