<p align="center"><img src="editor/xactoraengine.webp" alt="Xactora Engine" width="260"></p>

# Xactora Engine

**Native WebGPU. Asynchronous simulation. One engine for every application.**

Xactora is a dependency-free 3D engine and scene editor for the web, written in JavaScript ES modules and native WGSL. It is designed to deliver modern graphics and responsive simulation while keeping CPU, GPU, JavaScript heap and GPU resource residency under control. Lightweight devices are a first-class optimization target, not a separate runtime.

**Release:** 0.10.27 · [Changelog](CHANGELOG.md) · [Architecture](docs/ARCHITECTURE.md) · [Manual](src/manual.md) · [API](docs/API.md) · [Editor](docs/EDITOR.md) · [Performance](docs/PERFORMANCE.md)

> The 0.10 series uses a unified Worker-based simulation and presentation architecture. Advanced editor parity with 0.9.259 and the complete historical performance certification are still in progress. See [Roadmap](docs/ROADMAP.md) for the exact remaining work.

## Native distribution build (Windows)

Run `BUILD.bat` (or `npm run build`) from the repository. Node.js 20+ is already required by the local server; no `npm install` or third-party bundler is used. The build uses Node's native experimental VM module parser/linker to validate the repository's acyclic module graph. It fails on unsupported module forms or unresolved dependencies. The two generated files are:

- `build/xactora.min.js`: engine modules, WGSL and Worker entry points in one ES module. Workers use the same file URL with a validated entry parameter; only their dependency graph is initialized. The editor consumes the public engine namespace from a single import, not an internal registry or another engine copy.
- `build/editor.html`: editor HTML, CSS, logo and editor JavaScript, importing `./xactora.min.js`.

The shared application entry is `src/index.js`; the original `src/engine.js` exports remain compatible. In development `editor/engine-api.js` imports the namespace once; the build maps only that import to `./xactora.min.js`. Other editor modules consume `engineAPI` and never import engine implementation paths.

Run `START.bat --build` to use the built editor (the server generates the build if either generated file is missing), or `START.bat` for development. Do not double-click `build/editor.html`; a direct file URL shows launch instructions without importing the engine. Source ZIP releases exclude `build/`. Run `BUILD.bat` before the full native laboratory when using the source editor. The built editor still needs the existing local project/filesystem service; it is not a standalone `file://` program. Projects, project scripts, optional local Basis codec and the development laboratory remain separate. Play/export keep the existing packaging contract. For an independent web application, serve the engine from HTTP(S) on the same origin as its Workers; WebGPU requires a secure context. Use `import {xactoraengine} from './xactora.min.js'` or `<script type="module" src="xactora.min.js"></script>`. A classic script may call `import('./xactora.min.js')` asynchronously; loading this ES module directly with classic `<script src>` is not supported.

The build preserves source JavaScript and WGSL rather than applying unsafe textual minification. It reports actual sizes, gzip estimates and SHA-256 values. A generated `.min.js` name does not imply aggressive identifier mangling. The tool is intentionally limited to this project's module conventions; it is not a general-purpose JS bundler. The build's native browser runtime gate is included in the single-action laboratory. Re-run `BUILD.bat` after source changes. Generated artifacts are not the source of truth.

## Highlights

| Area | Capabilities in the engine |
| --- | --- |
| Rendering | Native WebGPU/WGSL, linear HDR, metallic-roughness PBR, direct and image-based lighting, directional/point/spot lights, dynamic shadows, AO, tone mapping, auto-exposure, bloom, grading and LUTs. |
| Environment | HDR/LDR panoramas and cube maps, static diffuse SH and GGX-filtered reflections, procedural lighting, video backgrounds and dynamic video IBL, independently configurable background and lighting. |
| Geometry | GLB 2.0 loading, frustum culling, HiZ, GPU instancing, LOD, impostors, spatial streaming, skeletal and morph animation infrastructure. |
| Simulation | Persistent Actant identities, hierarchical transforms, fixed-step rigid-body physics, colliders, character controllers, camera controls, script lifecycle and audio. |
| Resources | Automatic HTTP Range or complete GLB reads, transferable buffers, bounded cooperative loading, native compressed KTX2 textures, BC7 and compatible BC6H environments, explicit GPU lifetime tracking. |
| Authoring | Project and scene management, hierarchy, component and material inspectors, asset library, viewport gizmos, script editor, prefabs, undo/redo and standalone game export. |

Feature availability depends on asset layout, hardware support and integration status. The presence of an implementation does not imply all combinations have been validated. See the current API and roadmap instead of archived examples for the 0.10 contract.

## Architecture

The engine is independent of its editor. A game, an authoring tool or a website calls the same engine API. Only the systems and scene content differ.

```text
Editor / Game / Website
         │
  openProjectGame / Engine.openScene
         │
   Simulation Worker ───────────────┐
   Clock · ECS · Scripts            │ snapshots / commands
   Physics · Animation · Camera    ▼
                         Main: input, visual projection,
                         frame admission, WebGPU resources
                                    │
                          asynchronous GPU queue
                                    │
                            completion fences
```

Simulation advances on the authoritative Clock in the Worker. Presentation uses `requestAnimationFrame` on Main, subject to a configurable frame-rate target, and consumes the latest available visual state. The GPU can draw a completed state while the Worker computes the next. A slow GPU must not force gameplay to slow down solely because frames cannot be presented at the same rate. Queue limits avoid indefinitely accumulating stale presentations. A fast display can schedule more than 60 rAF callbacks per second; 60 Hz is not a browser limit. Xactora does not promise real-time simulation when CPU capacity is insufficient.

The same pipeline is used by the editor and exported games; there is no special `editorMode` or local simulation fallback. Each independent application instance owns its resources and has one authoritative Clock.

## Why Xactora?

Xactora combines a small native web stack with explicit performance and resource-management contracts. These are design advantages relative to implementations that use the contrasting approaches, **not a claim of benchmark superiority over another named engine**.

| Technique | Practical advantage |
| --- | --- |
| No runtime framework or package dependencies | Fewer external runtime layers; native module deployment. |
| Independent simulation and presentation | Avoid coupling gameplay speed to graphics throughput. |
| Bounded asynchronous GPU submission | Reduce unnecessary queued work and input-to-image latency under overload. |
| Delta snapshots | Transfer changed state rather than repeatedly sending a complete scene. |
| Automatic partial GLB loading | Avoid retaining a full binary container when a stable seekable source is available. |
| Asset identity, demand loading and shared GPU handles | Avoid unnecessary duplicate geometry and textures within an instance. |
| Native GPU texture compression | Reduce compatible texture storage and bandwidth without downscaling the source image. |
| Instancing, culling, LOD and impostors | Avoid geometry and draw submissions where they are not useful. |
| Bounded preparation and deferred destruction | Limit temporary allocations and avoid destroying resources still used by queued GPU work. |
| A shared editor/game runtime | Authoring and playback exercise the same rendering, loading and simulation mechanisms. |

The optimization targets include Intel N5030/UHD 605 systems with 4 GB shared memory and low-end mobile devices, subject to their actual browser and GPU capabilities. The current physical evidence does not certify that entire hardware class. [Performance methodology and measurements](docs/PERFORMANCE.md).

## Quick start

Requirements: Node.js 20+ for the local authoring server and tests; a WebGPU-capable browser for rendering. No package installation is needed. The exported runtime can be hosted on a static HTTPS website.

```sh
npm start
```

On Windows, `START.bat` launches the local server and editor. Open:

| Application | Local URL |
| --- | --- |
| Scene editor | http://127.0.0.1:8918/editor/ |
| Native validation lab | http://127.0.0.1:8918/lab/ |

The Project Browser lists projects in the operating system’s Documents folder under `xactora proyects` (Windows uses the actual Documents known folder, including redirected locations). Create a project there or choose an existing absolute folder or `.xac` manifest. The last successfully opened project and scene are restored from browser localStorage. Existing projects outside the default location are not moved. Keep a backup of existing projects while migrating from 0.9.259. Create an Actant, add components, import assets, save the scene and press Play. Play directly opens a standalone game in a separate browser tab (the browser controls window placement). Press Play only for a project whose scripts you trust; the click is the authorization to execute them in the isolated preview. Export from the project menu to produce a self-contained static game package.

## Embed a game in your website

Export a trusted project, preserve the exported package layout and serve it over HTTPS or localhost. The following minimal page assumes `src/`, `vendor/`, `game.json`, `game-scripts.js`, `scenes/` and `assets/` are available at their exported paths. Save the HTML and JavaScript next to `game.json`. No editor is required in production.

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>My Xactora game</title>
  <style>canvas { display: block; width: 100%; height: 80vh; }</style>
</head>
<body>
  <canvas id="game" tabindex="0"></canvas>
  <button id="start">Start</button>
  <script type="module" src="main.js"></script>
</body>
</html>
```

```js
import { openProjectGame } from './src/assets/project-game.js';

const canvas = document.querySelector('#game');
let game;
document.querySelector('#start').onclick = async (event) => {
    event.currentTarget.disabled = true;
    try {
        game = await openProjectGame(canvas,
            new URL('./game.json', import.meta.url), {
                allowProjectScripts: true // only for code you trust
            });
        const after = game.presentation().submitted;
        await game.play();
        await game.waitForPresentation({ after });
    } catch (error) {
        console.error(error);
        await game?.dispose();
        game = null;
        document.querySelector('#start').disabled = false;
    }
};
window.addEventListener('pagehide', () => { void game?.dispose(); });
```

For a viewer or configurator that does not need gameplay, use the same loader with the systems you require:

```js
const viewer = await openProjectGame(canvas, packageURL, {
    systems: { scripts: false, physics: false, audio: false }
});
await viewer.play();
// When the application closes:
await viewer.dispose();
```

The website must provide correct JS MIME types, same-origin module/Worker URLs or explicitly authorized cross-origin resources, and a secure context. Range requests with strong ETags allow partial GLB loading; valid full responses have a fallback. Never expose the local editor's project-file API to the public internet. Export trusted scripts only; the Worker is not a security sandbox for untrusted code.

## Script example

Create an asset in the project script editor, attach it to an Actant's Script component, then Play or export. The exporter resolves the `xactora` module name for project scripts.

```js
import { Script } from 'xactora';

export default class Spin extends Script {
    onUpdate() {
        this.actant.transform.rotateAt(0, this.dt, 0);
    }
}
```

`onUpdate()` runs at the configured script cadence. `this.dt` is the elapsed simulation time supplied to the callback, not the display-frame interval. Physics and render frequencies can be configured independently. For scene documents, lifecycle, Actant editing and assets, see the [API guide](docs/API.md).

## Editor

The editor provides a hierarchy, a navigable 3D viewport, an inspector, a virtualized asset browser and a script workspace. Right mouse + WASD navigates, Q/E moves vertically. Edit properties directly; changes are submitted automatically to the shared engine. The editor does not execute project scripts. `.mat` files are the source of truth for materials. Play and Export use the common packaged runtime.

Project metadata, scene settings, component properties, material maps, image previews, GLB statistics, KTX2 metadata, audio audition, asset references, scene backups and export selection are part of the authoring workflow. See [Editor guide](docs/EDITOR.md) for the current limits.

### Screenshots

The requested real editor screenshots are not present in this source distribution. Screenshots are intentionally excluded from the source ZIP. The logo above is the original repository asset, not a simulated screenshot.

## Validation

```sh
npm test
```

The native lab runs packaged runtime rendering, optical effects, sampled pixel parity, authoritative batch editing, inspector and management-panel controls, procedural web example and the fixed Node product suite. It emits one JSON report. In the last operator-supplied physical report (0.10.2), 920/920 Node tests passed on Windows, both native runtime cycles and all seven DOM checks passed, sampled pixel difference was zero, and tracked GPU bytes returned to zero after disposal. These small fixtures are not complete engine benchmarks. The original 16-gate Unified Update Lab remains a migration requirement.

## Project layout

```text
src/         engine, simulation, GPU, assets and streaming
editor/      visual authoring application
projects/    bundled demo data
lab/         native validation fixtures
tests/      automated regression tests
tools/      local project service and standalone exporter
docs/       current technical contracts; historical archive separated
```

Start with [architecture](docs/ARCHITECTURE.md), [Manual](src/manual.md) · [API](docs/API.md), [assets](docs/ASSETS.md), [performance](docs/PERFORMANCE.md) and [roadmap](docs/ROADMAP.md). For contributors, read the root `AGENTS.md` in full; it is the operator's protected source of development rules. [Continuity](docs/REBUILD.md) records the latest validated state, and the [changelog](CHANGELOG.md) preserves available release history.
