<p align="center"><img src="editor/xactoraengine.webp" alt="Xactora Engine logo" width="260"></p>

# Xactora Engine

**Native WebGPU. Independent simulation. Modern 3D graphics with a small runtime footprint.**

Xactora is a JavaScript and WGSL 3D game engine for the web, with an integrated visual scene editor. It combines real-time rendering, physics, animation, scripting, audio and asset streaming in a single engine. Its design emphasizes bounded resource use, responsive gameplay and scalable rendering, including devices with limited CPU and GPU capacity.

**Version 0.10.62** · [World grid and visibility](docs/OCCLUSION.md) · [Get started](#get-started) · [Programming manual](src/manual.md) · [API](docs/API.md) · [Editor](docs/EDITOR.md) · [Performance](docs/PERFORMANCE.md) · [Changelog](CHANGELOG.md)

| Native technologies | Development status |
| --- | --- |
| JavaScript ES modules, WebGPU, WGSL, Web Workers | Active development, pre-1.0 |
| No third-party package installation required for the core build | Latest supplied passing physical report: 0.10.41 |
| One runtime for games, websites and authoring | 19/19 native checks, 1016/1016 product tests in the 0.10.41 report |

## Why Xactora?

- **Small, native runtime:** JavaScript modules and native GPU shaders, without a required frontend framework or third-party bundler. An optional local Basis texture codec is separate from the core.
- **Independent simulation and presentation:** an authoritative Worker advances the game clock while the main thread prepares graphics. Rendering backpressure is managed without making GPU throughput the simulation clock.
- **GPU-efficient scene processing:** instancing, indirect visibility, frustum and hierarchical depth (Hi-Z) occlusion culling, LOD and impostors reduce unnecessary rendering. Optional opaque render bundles reuse compatible commands.
- **Memory-conscious asset processing:** shared resource identities, demand loading, partial GLB reads, mip and geometry streaming, compatible block-compressed textures and bounded temporary work reduce avoidable residency and transfers.
- **Scalable visual quality:** profiles and adaptive rendering budgets adjust resolution, LOD, shadows and eligible effects. Temporal history can fall back to a smaller grid or spatial AA under memory pressure.
- **One engine, multiple applications:** use the same public API from the editor, a game, a product configurator, a visualization or an interactive website. The editor is not required at runtime.
- **Observable performance:** explicit CPU/GPU diagnostics, resource accounting, image comparison, regression tests and sustained workloads make optimizations measurable.

These are architectural advantages, not claims that Xactora is faster than Three.js, Babylon.js, PlayCanvas or Unreal Engine. Matched-quality comparisons and broader hardware certification remain future work.

## Feature overview

| Area | Available capabilities |
| --- | --- |
| Graphics | Native WebGPU/WGSL; HDR rendering; metallic-roughness and supported specular-glossiness PBR; directional, point and spot lights; clustered lighting; cascaded shadows, PCF/PCSS options and shadow caching. |
| Lighting | Image-based lighting (IBL), diffuse spherical harmonics and prefiltered GGX reflections, lightmap infrastructure, local environment probes, screen-space indirect illumination and volumetric lighting. |
| Environment | HDR/LDR panoramas, six-face cubemaps, independent background/IBL sources, supported video backgrounds and video IBL, linked daylight atmosphere, aerial haze, independent visual and processing presets, fog, weather and wind. |
| Image quality | Horizon AO and SSAO with compact RG16Float targets; tone mapping (neutral, ACES, Reinhard, AgX or none), bloom, streak, flare, vignette, auto-exposure, color grading, LUTs, sharpening, spatial AA and camera-only temporal reconstruction. |
| Geometry | GLB 2.0 import, GPU instancing, frustum/Hi-Z culling, LOD, impostors, spatial streaming and optional opaque render bundles. |
| Animation | Skeletal animation, morph targets, animation clips, blend trees, state machines and retargeting utilities. |
| Gameplay | Actants with persistent authored identities, hierarchical transforms, components, fixed-step rigid bodies, collision shapes, character controllers, script lifecycle, input and audio. |
| Resources | Automatic range or complete GLB reads, transferable buffers, resource budgets, compatible KTX2/BC7/BC6H support, deferred GPU destruction and explicit disposal. |
| Authoring | Project browser, scene hierarchy, multi-selection, component and material inspectors, viewport tools, asset previews, script workspace, prefabs, undo/redo, HUD/touch settings, game preview and static export. |

The feature set is capability- and asset-dependent. Not every glTF extension or combination is supported. Some low-level features (for example probes and experimental bundle admission) are engine APIs rather than visual editor controls. Temporal AA currently falls back for incompatible dynamic content; it is not general motion-vector reconstruction. The daylight atmosphere can follow the first active directional light or use independent authored solar angles. It shares an optional aerial haze medium with existing volumetric lighting. Procedural sky/IBL updates are rate-limited; independent HDR/LDR and video environment sources remain unchanged. Appearance (`normal`, `cinematic`, `manual`) is independent of processing quality. See the [Editor guide](docs/EDITOR.md).

## Gaussian splatting (experimental)

Use `await engine.loadSOG('./cafe.sog')` to prepare a bundled capture, or `await engine.loadSplat(input, options)` for SOG, PLY and XGS. Both return an inactive asset with its ID, component recipe and explicit release method. The editor and exported projects use the same loader. [Worker scene example and lifetime](docs/GAUSSIAN_SPLAT.md#loading-from-javascript).

Native WebGPU `gaussianSplat` components support range-read binary little-endian 3DGS PLY and bundled SOG v1/v2/v3 (DC color), compact 32-byte records, spatial pages with four approximate LOD levels and the native prefix-only range-streamed XGS2 format (XGS1 readable). Use `node tools/convert-splat.js input.ply output.xgs` for offline conversion. The shared GPU batch projects anisotropic covariance, sorts depth keys with a stable GPU radix network and draws indirectly. Directional relighting/shadow reception are approximate; optional threshold depth casting and per-splat wind weights are implemented. See [Gaussian splatting](docs/GAUSSIAN_SPLAT.md) for limits and validation. 0.10.44 remains the physically approved core checkpoint.

## Get started

### Requirements

- A browser and GPU with working WebGPU support, in a secure context (HTTPS or localhost).
- Node.js 20 or later for the local authoring server, build and automated tests. No `npm install` is required.
- HTTP(S) serving with JavaScript module MIME types. Do not launch the editor or game through `file://`.

Download or clone the repository into a local directory. Open a terminal in that directory:

```sh
npm run build
npm start
```

On Windows, `BUILD.bat` and `START.bat` provide the same workflow with a launcher. `START.bat --build` opens the built editor; re-run the build after source changes. On other hosts use the Node commands above (`npm start -- --build` for the built editor).

| Application | Local address |
| --- | --- |
| Source editor | [http://127.0.0.1:8918/editor/](http://127.0.0.1:8918/editor/) |
| Native validation laboratory | [http://127.0.0.1:8918/lab/](http://127.0.0.1:8918/lab/) |

Create a project in the Project Browser, add a camera, light and geometry or import a GLB asset. Edit the scene, save and press Play. The default project directory is `Documents/xactora proyects`; existing projects can be opened from an absolute directory or `.xac` manifest. The last opened project and scene are restored locally. Play runs in a separate browser tab. Export a trusted project for static web hosting.

### First scene without the editor

Create `lab/hello.html` and `lab/hello.js` (shown below), then open `http://127.0.0.1:8918/lab/hello.html` through the running local server. This example uses the same procedural fixture as the native laboratory, not a separate rendering path.

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Xactora — First scene</title>
<style>body{margin:0}canvas{display:block;width:100vw;height:100vh}</style>
<canvas id="game" tabindex="0"></canvas>
<script type="module" src="./hello.js"></script>
</html>
```

```js
import { openProjectGame } from '../src/index.js';
import { proceduralSource } from './procedural-source.js';

const game = await openProjectGame(document.querySelector('#game'), null, {
    source: proceduralSource(),
    systems: { scripts: false, physics: false, audio: false }
});
await game.play();
window.addEventListener('pagehide', () => { void game.dispose(); }, { once: true });
```

The local server permits these external modules without relaxing its Content Security Policy. See the [manual](src/manual.md) for the manifest and scene contract.

### Embed an exported game

Preserve the export's generated files and layout. Place a canvas and a Start button in your web page, then load the package from the same origin:

```js
import { openProjectGame } from './src/index.js';

const game = await openProjectGame(document.querySelector('canvas'),
    new URL('./game.json', import.meta.url), {
        allowProjectScripts: true // Only authorize code you trust.
    });
document.querySelector('#start').onclick = async () => {
    await game.play();
};
window.addEventListener('pagehide', () => { void game.dispose(); }, { once: true });
```

The engine also supports script-disabled viewers. Use `systems: { scripts: false, physics: false, audio: false }` in the options to disable systems not required by your application. Exported scripts use the `xactora` module mapping supplied by the package. A Worker is not a security sandbox for arbitrary untrusted code; never authorize unfamiliar scripts.

### Write gameplay scripts

Create a `.js` asset and attach it to an Actant's Script component. The exported project's script loader resolves `xactora`.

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

`rotateAt`, `moveAt` and `scaleAt` receive rates per second and integrate simulation time internally. Do not multiply those rates by `this.dt` again. Lifecycle callbacks run under the Worker authority; gameplay scripts do not directly access the DOM or WebGPU device.

## Architecture

```text
Editor / Game / Website
           |
      Public engine API
           |
  Authoritative simulation Worker
  Clock | Actants | Scripts | Physics | Animation
           | commands / snapshots
           v
  Main thread: presentation, input, GPU resource ownership
           | bounded asynchronous submission
           v
       WebGPU queue / completion fences
```

One authoritative Clock per engine instance coordinates simulation. Presentation is driven independently by `requestAnimationFrame` and bounded GPU admission. Simulation and rendering can overlap, and stale presentations may be skipped. Actual throughput depends on hardware, workload and browser scheduling; real-time simulation is not guaranteed when CPU capacity is insufficient. The source editor and exported game share the runtime rather than running two competing simulation systems.

## Editor

The visual editor is designed for ordinary web-game authoring. It provides a hierarchical scene, a navigable viewport, schema-backed editing, material and asset tools and project export. Right mouse + WASD navigates; Q/E moves vertically. W/E/R choose transform gizmos. The editor supports English and Spanish interface settings, although some legacy labels and diagnostics remain untranslated.

Graphics options are organized by responsibility: **Project → runtime / quality** is the single authority for FPS, output resolution, profile, internal scale and adaptive settings in the editor and game; **Scene → rendering/environment** holds AA, post effects, shadows, atmosphere and IBL; **Preferences** contains only editor interface, tool and camera settings. Project presentation edits take effect in the active viewport without reloading the scene. Automatic resolution follows each canvas; adaptive quality and incompatible authoring helpers may produce different effective settings. The existing performance diagnostics provide a separate read-only view of effective temporal history, bundles, visibility work and adaptive caps. The compact statistics overlay remains focused on performance metrics. See the [Editor guide](docs/EDITOR.md).

The local authoring server owns project and filesystem operations. It must not be exposed as a public hosting service. Deploy exported games or a standalone web application instead. Actual editor screenshots can be placed in the repository by the maintainer; they are intentionally excluded from source ZIP distributions.

## Performance and validation

Historical performance baseline: **0.10.36**, Windows, Node.js 24.16.0, Chrome user agent. The browser reported 23 logical processors and a 32 GB device-memory hint; the hint is not a physical memory measurement.

| Measured result | Scope |
| --- | --- |
| 17/17 native blocks; 1005/1005 product tests | Fixed native laboratory and Node regression suite; zero failed/skipped/cancelled product tests. |
| 30.102 submitted frames/s, 452 submissions | 1,000 instances at 1280×720, 15.016 seconds, capped at 30 FPS. |
| 30.109 submitted frames/s, 452 submissions | 1,000 dynamic bodies at 1280×720, 15.012 seconds, capped at 30 FPS. |
| 10.69 MiB peak tracked GPU resources in each sustained fixture | Engine-accounted allocation, not total physical VRAM. |
| 35.67% / 45.97% lower image error | Native-resolution camera-only TAA versus spatial AA in simple/dense fixed fixtures; MAE against 2× area-averaged reference. |
| 50% lower AO target bytes per texel | RG16Float versus RGBA16Float, exact equality of tested retained channels. |

These figures are workload-specific, not maximum FPS, a device-wide memory measurement or an independent comparison with another engine. The low-end target (including N5030/UHD 605, 4 GB shared-memory systems and entry-level mobile devices) still requires separate physical certification. Half-pixel reconstruction in the 0.10.36 physical report did not meet the native spatial error target in either fixture. The 0.10.37 Development report passed both native spatial error targets (17/17 blocks, 1006/1006 product tests). The 0.10.38 particle-effect report passed 18/18 blocks and 1009/1009 product tests, including temporal quality targets. 0.10.40 physically passed 18/19 blocks and 1013/1013 product tests, with only the explosion preset pixel oracle failing; 0.10.41 passes 19/19 native blocks and 1016/1016 product tests, including all AVI presets and a native 1,024-volume single draw. 0.10.42 physically passed 19/19 blocks and 1017/1017 tests, including eight single-volume close views. 0.10.43 physically passed 19/19 native blocks and 1018/1018 product tests, including all three close-volume pixel contributions. 0.10.44 generalizes sample admission without a larger maximum budget and physically passes 19/19 blocks and 1019/1019 product tests. 0.10.46 replaces the hierarchy FX marker introduced in 0.10.45 with the primary Actant icon; its physical repeat is pending. GPU timestamp precision varies with the browser and workload. See [performance methodology](docs/PERFORMANCE.md).

```sh
npm run check
npm test
npm run build
```

Run all native checks from `/lab/` with the tab visible during the sustained workloads. The lab produces one JSON report with functional results, benchmarks and the Node suite. The historical 16-gate Unified Update continuity certification is not replaced by the current 19-block laboratory.

The native lab offers **Development** (default: 15 s + 15 s sustained checks) and **Certification** (300 s + 60 s). Both run the same complete native suite and export one JSON; the short run does not replace prolonged certification.

## Distribution and integration

The dependency-free native build generates two files: `build/xactora.min.js` (engine and Worker entries) and `build/editor.html` (editor UI and a single engine import). The former is an ES module, not a classic script; the filename does not imply identifier mangling. To use the built engine in a same-origin application, import `Engine` or `openProjectGame` from it. Worker URLs must remain valid. The editor requires the local service even when compiled.

The repository is currently source-distributed; the npm package is private and no public npm/CDN distribution is assumed. The source archive excludes generated builds, user projects and screenshots. Build locally and preserve the exported runtime layout. Use strong ETags and correct byte-range responses for partial asset reads when supported by the host.

## Documentation

| Document | Purpose |
| --- | --- |
| [Programming manual](src/manual.md) | English integration guide, current configuration tables and public export index. |
| [API](docs/API.md) | Runtime lifecycle and application boundary. |
| [Architecture](docs/ARCHITECTURE.md) | Simulation, presentation and resource ownership. |
| [Editor guide](docs/EDITOR.md) | Authoring and graphics configuration. |
| [Assets](docs/ASSETS.md) | Documents, GLB, textures and environments. |
| [Performance](docs/PERFORMANCE.md) | Measurement methodology and physical results. |
| [Roadmap](docs/ROADMAP.md) | Remaining work and limitations. |
| [Changelog](CHANGELOG.md) | Version history. |

## Contributing and licensing

Use the root [AGENTS.md](AGENTS.md) as the project's authoritative development policy. Keep the engine independent of the editor, preserve public contracts and report reproducible tests. The codebase uses native JavaScript ES modules and WGSL.

No root license grant is included in this distribution. Public source visibility alone does not grant permission to redistribute, modify or use the software commercially. A project-wide license must be selected by the maintainer before unrestricted public adoption; bundled third-party material is subject to its own terms. The project name, logo and all performance claims should be used accurately.

### Effects (0.10.44 candidate)

Add `particleSystem` (15 procedural emitter presets) and `volumeEffect` (13 shader-based presets) independently or together on an Actant. Legacy authored `vfx` components migrate to `particleSystem` on document loading; scripts using the old component name must change it explicitly. Open **Effects** for an isolated native preview, orbit with right mouse drag and zoom with the wheel while playing, adjust the shared inspector fields, and apply to the selected Actant. The scene viewport pauses while the preview is active. Admitted AVI effects share one instance buffer and one draw per contiguous transparent run; particle emitters retain per-emitter GPU instancing. This does not lift the 10,000-Actant scene or Worker limit.

Adaptive Volume Impostors (AVI) use one camera-facing quad, local-space animated density and bounded depth integration (2/4/6 samples). No individual particles, additional textures or new render pass are required for these presets. Under overlap pressure, admission reduces some effects to one sample before clipping; normal quality is restored when the load permits. This is an approximate participating-medium effect, not fluid simulation or a demonstrated photorealistic/low-end performance result. See [Editor](docs/EDITOR.md) and [Performance](docs/PERFORMANCE.md).

### Coordinate controls (0.10.39)

Editor coordinate vectors display X (red), Y (green), Z (blue), and W (neutral when present). Color vectors use RGBA labels. HUD X/Y coordinates follow the same palette. These are presentation-only changes.
