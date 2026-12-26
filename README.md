<p align="center"><img src="editor/public/xactoraengine.webp" width="240" alt="Xactora Engine"></p>

# Xactora Engine — JavaScript 3D game engine for WebGPU

Build 3D browser games and interactive websites with **JavaScript, WebGPU and WGSL**. Xactora includes a visual scene editor, a standalone runtime and a local performance lab. Import a GLB model, add physics and scripts, then export your game for static hosting.

[Quick start](#quick-start) · [First scene in JavaScript](#first-scene-in-javascript) · [Editor guide](docs/EDITOR.md) · [API](docs/API.md) · [Performance test](#webgpu-occlusion-test) · [Changelog](CHANGELOG.md)

**0.10.129 · Pre-1.0** · No npm packages to install for the core build.

## Quick start

Use Node.js 20 or later and a browser with WebGPU enabled on a supported GPU. Download or clone the source, open a terminal at the repository root and run these commands.

```sh
npm run build
npm start
```

1. Open the [local editor](http://127.0.0.1:8918/editor/public/) and create a project.
2. Add a cube or import a glTF 2.0 binary model (`.glb`). Make sure the scene has an active camera and a light.
3. Save the scene and press **Play**. The game opens in a separate tab.

On Windows, run `START.bat`: it builds the runtime when missing or outdated and opens the editor. The editor requires the local Node.js service. Serve exported games over HTTPS or localhost. Opening the files directly with `file://` will not work.

## Why use Xactora?

- **Keep gameplay on its own clock.** A Web Worker runs the simulation, scripts and physics. The main thread handles rendering, so a slow GPU frame can be skipped while simulation continues within CPU limits.
- **Control the cost of large scenes.** GPU instancing, indirect draws, frustum culling, hierarchical depth (Hi-Z), level of detail (LOD) and spatial streaming work together to reduce unnecessary geometry.
- **See what the GPU receives.** The viewport reports submitted triangles, nonempty mesh draws and rejected instances. Move the camera around a wall to see how visibility changes.
- **Use the runtime without the editor.** Embed a scene in a product viewer, interactive website or game using ES modules.

## First scene in JavaScript

With the local server running, create the following two files. The example uses the [included scene](lab/procedural-source.js) with a cube, camera and directional light.

**`lab/hello.html`**

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>My first Xactora scene</title>
</head>
<body>
  <canvas id="game" width="800" height="450" tabindex="0"></canvas>
  <script type="module" src="./hello.js"></script>
</body>
</html>
```

**`lab/hello.js`**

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

Open [your first scene](http://127.0.0.1:8918/lab/hello.html). To change the cube color, edit the cube’s `color` array in `lab/procedural-source.js` and reload the page. See the [programming manual](src/manual.md) for scene documents, components and gameplay scripts.

## WebGPU occlusion test

How many triangles reach the main pass when a wall hides a model? The 0.10.62 development run used a 12-triangle wall and 676 instances of a 1,536-triangle GLB mesh.

| View | GLB instances rejected | Main-pass triangles |
| --- | ---: | ---: |
| Occlusion disabled | 0 | 1,038,348 |
| Wall in front, hybrid visibility | 676 | 12 |
| Wall in front, realtime Hi-Z | 676 | 12 |
| Wall moved behind the models | 0 | 1,038,348 |

In a separate mixed-batch check, one GLB remained visible. The main pass submitted **1,548 triangles** for the wall and that instance. The two visible objects were selected as depth sources.

These counts cover instanced geometry in a controlled scene. They exclude depth and shadow passes. A single partially visible mesh can still submit all its triangles. Frame time depends on the workload and device.

**Reproduce the test** — Start the [local lab](http://127.0.0.1:8918/lab/), run Development and inspect `checks.viewport.rigidGLB` and `checks.viewport.mixedGLB` in the JSON report. The recorded run passed 20/20 native checks and 1,083/1,083 automated tests with 15-second sustained test windows. See [visibility and limitations](docs/OCCLUSION.md) and the [test implementation](lab/viewport-audit.js).

## Features and documentation

| If you want to… | Start here |
| --- | --- |
| Build scenes with Actants, components, materials, prefabs and a HUD | [Visual editor](docs/EDITOR.md) |
| Import GLB models, textures, skeletal animation and morph targets | [Assets](docs/ASSETS.md) |
| Add scripts, fixed-step physics, character controls and audio | [Programming manual](src/manual.md) |
| Configure PBR, image-based lighting, shadows, atmosphere, particles and post-processing | [Editor guide](docs/EDITOR.md) |
| Explore experimental 3D Gaussian splatting with PLY, SOG and XGS | [Gaussian splatting](docs/GAUSSIAN_SPLAT.md) |
| Understand simulation timing, Worker ownership and GPU resource lifetime | [Architecture](docs/ARCHITECTURE.md) |
| Profile CPU and GPU work or investigate memory use | [Performance](docs/PERFORMANCE.md) |
| Check current limitations and remaining work | [Roadmap](docs/ROADMAP.md) |

## Building and reporting issues

`npm run build` generates `build/xactora-engine.min.js` and `build/editor.html`. Import the engine as an ES module. Keep the generated package layout intact when deploying a game. Only enable project scripts you trust.

Run `npm run check` for JavaScript syntax and `npm test` for automated regression tests. For rendering issues, include the engine version, browser, OS, GPU, reproduction steps, expected result and a minimal scene you can share. Remove private project data from reports.

Read [AGENTS.md](AGENTS.md) before making changes. Only the project owner edits that file.

## License

The 0.10.129 source distribution includes no project-wide license grant. Contact the maintainer for permission before redistributing the engine or using it commercially. Bundled third-party components retain their own terms.


### Optional external GLB regression fixtures

The source archive intentionally excludes binary GLB test assets. Unified Update Lab
provides an optional **GLB for LOD** file picker for physical WebGPU testing.
The Node regression suite requires specific assets and cannot substitute an
arbitrary operator-selected model.

To provide those assets without changing the source distribution, set
`XACTORA_TEST_ASSETS` to a local directory that mirrors repository paths:

```text
Xactora Test Assets/
  tests/fixtures/animated-robot.glb
  editor/public/audits/assets/lod-sample.glb
  editor/public/audits/assets/animated-robot.glb
  editor/public/audits/assets/material-emissive.glb
  editor/public/audits/assets/material-ao.glb
```

Other paths, when required, are listed in the audit JSON's `product.fixtureStatus.missing`.
For Windows PowerShell, set `$env:XACTORA_TEST_ASSETS = 'C:\Xactora Test Assets'`
before starting the editor or running the suite. The product audit temporarily
installs only absent assets and removes its own copies afterward. Without the
folder, missing-resource tests still run and report failures; they are not
skipped or counted as successful. The browser's file picker does not grant
Node access to local folders.

### Optional native regression assets

The six original GLB regression assets are distributed separately from the source ZIP.
Extract the companion `xactora-test-assets.zip` **beside** the extracted engine folder:

```text
parent/
  xactora-engine-0.10.129/
  xactora-test-assets/
    editor/public/audits/assets/*.glb
    tests/fixtures/animated-robot.glb
```

The Node product audit temporarily installs these resources for its tests, then
removes the temporary copies. The local editor server reads only the exact
`lod-sample.glb` viewport regression file from the external directory.
`XACTORA_TEST_ASSETS` can point to a different external fixture directory.
The Unified Update Lab still requires only one manually selected operator GLB.
Without the companion assets, the corresponding regression checks report missing
fixtures; they are not silently skipped.
