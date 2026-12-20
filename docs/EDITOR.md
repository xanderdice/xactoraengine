# Editor guide — 0.10.37

The editor is an application of the engine, never an alternative simulation or renderer. Create/open projects in the local server. Save and Play; exported scripts execute only with explicit trust, in the isolated game package. Do not run the file-management server as a public hosting service.

## Project Browser

The local project service resolves the OS Documents folder on Windows through the system known-folder API exposed by .NET PowerShell. Other supported hosts use `~/Documents`. The default subdirectory is exactly `xactora proyects`; it is created on the first successful project creation, not merely by opening the browser. Existing projects under other paths remain untouched and can be opened using an absolute directory or `.xac` manifest. Search and select a project, double-click to open, or choose New Project, enter its name and confirm the destination. Creation is exclusive and reports conflicts; a project created on disk but failing to initialize WebGPU is not claimed as successfully opened. Cataloguing reads manifests and checks entry scene existence without loading assets or opening scenes. Invalid project candidates are reported and symbolic-link directories are skipped. The last successfully opened project and scene use the existing `xeProjectName`, `xeProjectPath`, `xeProjectScene` localStorage keys, not sessionStorage, so browser restarts do not discard them. If restoration fails, the browser displays the error and allows selecting another project. The old `.259` scene v1 limitation of the 0.10 editor is unchanged.

The project browser adapts to the browser width and height. In the open-project view only the project list scrolls; the heading, search and action buttons stay in place. Drag the heading to move the dialog. It is clamped to the viewport when the browser is resized. The create form can scroll internally when needed, and exceptionally short viewports (320 CSS pixels high or less) allow the form to scroll to preserve access to all controls.


The header follows the workspace in HTML; CSS grid positions it in the top row and the workspace is an isolated painting group. The menu uses normal paint order, with no numeric stacking priority on the header or dropdown.

## Workspace

Hierarchy: multi-select, component/name/tag/GUID/script search, collapsible branches, context actions, parent changes and Actant count. The primary Actant icon becomes FX when `particleSystem` or `volumeEffect` is present (including disabled components). Removing the last effect restores the original type icon; no extra marker is added. The inspector contains transform, enabled state, persistent identity, tags, schema-backed components, script bindings and material links. Component headers expose enable/disable (mixed selection supported), copy, compatible paste and remove, even when collapsed. The Add component section appears before Transform; selecting a type does not commit until Add is pressed. Copy is single-selection; paste can target multiple compatible nodes. Multi-object TRS edits are atomic via the existing Worker command. More complex topology/component changes still use a validated scene reload. Viewport: right mouse + WASD, Q/E, move/rotate/scale gizmos, grid, icons, group transforms and undo/redo. Preferences stores theme, text scale, statistics visibility, grid/icons and snapping locally.

Assets: grid or detailed list, Ctrl/Shift selection, registered asset identity, declared reference report and validated move/rename. GLB packages and linked mesh/material descriptors are not moved by the generic command. References do not include arbitrary dynamically resolved script dependencies and must not be treated as proof that deletion is safe. Material editing uses the original `.mat` and common loader; texture preview is bounded and on demand. Model statistics describe source mesh primitives (not per-frame submitted triangle count). KTX2 metadata is a header inspection, not proof of successful GPU upload. Audio uses a same-origin signed media URL and native browser controls; no additional game audio simulation. Leaving an inspector stops the audio and aborts pending property reads.

Project: general metadata, description, start scene and runtime settings. Scene inspector: file size, modification, count, background, lighting, shadows and other schema controls. Back up saved scenes and recover to a new name to avoid overwriting. Export dialog selects scenes and their entry point; runtime prefab selection and deferred loading are configured in the project inspector. Play uses the current scene in a new tab. The local service performs validated, exclusive operations rather than arbitrary filesystem access.

## Additional tools in 0.10.4

The workspace restores script editing commands, visual preferences, camera navigation settings, hierarchy branch lock/hide and sibling ordering. Locks and visibility filters are local to the current authoring scene and do not modify exported content. Hide filters geometry, not simulation or lighting. Project settings include HUD and touch layout authoring, and prefab updates preserve the registered prefab GUID. Clip selection on an authored native GLB root uses the validated scene reload. The source node hierarchy is read-only and limited to 1000 displayed entries.

Model, material and KTX2 inspectors offer an explicit still capture. It creates and disposes a temporary instance of the same engine, pauses/resumes the active session as necessary, and retains only a small 2D canvas. This is not an interactive viewport or raw texture decoder. The active scene remains resident during capture: peak memory can increase, so user confirmation is required. Large streamed or animated model framing is not guaranteed. Native material capture passed in the operator 0.10.4 report. Model and KTX2 capture coverage and peak-memory measurements are still limited.

Device loss offers a save/reload or JSON recovery path. Play Stop closes the tab when the browser still exposes its handle and closes the preview package; browser isolation can sever that handle, in which case the user must close the tab manually.

## Additional tools in 0.10.5

- Hierarchy: Shift range uses the currently visible order; context creation, fold/unfold branch and branch clipboard. Model/prefab drops use the existing scene recipe loader and target a selected parent or the drop row. Locked and native generated nodes are not mutated directly.
- Viewport: local/global space, group pivot, snap, F to frame selection, reset, authored camera preview. Preview switches the active camera in a detached scene recipe and disables controllers, so it is a static camera view rather than a gameplay simulation. Fixed output resolution is a project setting shared with Play and export. The floating stats panel and explicit profiler use existing CPU/GPU samples and inventory; no duplicate render timer. Timestamp samples require adapter support and are enabled while stats are visible; detailed CPU capture is opt-in and bounded.
- Scenes: project tree, file properties, double-click open, import JSON v2 with undo. In the script workspace, authored scene/prefab text is validated through a temporary session load on the active engine, then the original scene is restored before the existing optimistic-hash disk save. Active scene saves reload the validated disk document. The workspace must be paused. This does not retain a second World; complex edits can reload resources. Generated descriptors are editable copies only.
- Assets: create form, import batches with per-file outcomes, drop from filesystem, raster pan/zoom, GLB animation/skeleton/morph descriptors. Existing GLB or texture names trigger explicit replacement confirmation, preserving their registered identity. GLB layout validation and candidate material capture use the common loader, with no writes to candidate texture derivatives. Disk replacement is done by the existing service, then the editor reloads from disk. A reload failure is reported as committed, not a successful live replacement; reopen the project to recover. Large candidates may be refused by resource limits.

## Additional tools in 0.10.6

Scene settings affecting only rendering can be applied in place when their environment asset identities are unchanged. The editor uses the existing Main-side scene settings codec and reads the active session's resolved asset map; the authoritative Worker remains responsible for physics and Actants. Scripts and physics are disabled in the editor. The next structural load or export receives the persisted authored settings. No new resource manager, simulation or renderer is created. Normal transform edits and compatible Undo/Redo use the existing batch command. Identical changes skip writes/reloads. An unused material or unchanged effective material recipe does not require a scene reload; a referenced material with changed render parameters still does. Structural/component/physics edits and new environment identities still reload. The notice no longer covers the entire viewport during those operations; a physical gap can remain.

The Cursor 3D toolbar button selects the numeric cursor position. The current engine does not provide a graphical projection for this nonvisual helper; direct gizmo movement is not verified/supported by the current integration. The helper is an ordinary Actant in the detached viewport recipe, not in the authored entities or exported runtime. `editorCursor` stores its local position under the scene root. New primitives/models/prefabs convert the authored root-relative cursor position to the chosen parent's local space, using the engine's shared matrix math without requiring graphical mirrors; a singular relative parent is rejected. Visibility is configurable. Context menu groups selected siblings into an identity group at their first position. Keyboard shortcuts W/E/R, X, P and Ctrl+Y are restored, and editing shortcuts do not run while pointer-locked or a modal is open.

## Remaining parity work and API boundaries

- Native GLB generated subactants: source inspection only; independent edit/delete/reparent is not exposed by the current authoritative commands.
- Live clip play/pause/seek, independent blend/weight and generated-node animation tools: not exposed as authoritative session operations. Selection of the authored clip uses a scene reload instead.
- General structural edits and component changes remain validated scene reloads; renderer-only settings and ordinary pose-only history edits now have in-place routes. Full incremental topology and hot resource replacement are not supported by the current editor-facing API. Raw scene/prefab editing now uses the actual common loader with session restoration; it is not an incremental edit. External scene JSON accepts v2 only, not the legacy local v1 path.
- Still captures replace the former local interactive preview; no orbit, timeline scrub, or exact KTX2 texel inspection. Full localization, exact rigid GLB mesh selection beyond authored handles, and some advanced visual panel preferences remain incomplete. Audio preview uses browser playback, not the spatial game audio pipeline.
- The full historical Unified Update Lab and physical low-end certification remain separate engine verification work. The new editor integration, import replacement, textual validation and profiler still need end-to-end browser validation.

Do not restore `startPreview`, a second World authority or direct mutation of visual projections. The current instruction is to adapt the editor to the engine without changing executable engine modules. See [roadmap](ROADMAP.md) and [manual](../src/manual.md).

## 0.10.7 — Navigation and environment authoring

Right-button navigation ends with a debounced `editorViewport` metadata-only save (250 ms). The view is restored per scene, including both position and rotation. Ordinary scene saves also preserve the current view. The autosave uses the visible camera; explicit saves may inspect the authoritative Worker camera. Pending writes still use the existing serialized project queue. No extra renderer or frame loop.

Background type and asset are edited as a single valid setting. Procedural clears the asset. HDR/video selection drafts offer compatible sources; solid may retain an invisible source for shared IBL. During pending operations UI interaction is blocked without toggling the entire toolbar's disabled opacity. Hierarchy rows are retained for changes that do not affect their displayed metadata. Scene settings now retain scene file metadata above the form. Component/structural changes without incremental APIs can still reload the viewport.

## 0.10.8 — Direct Play, viewport fit and sampled geometry

Play starts directly from the explicit button click, which authorizes trusted project scripts for that preview. It still exports and serves the game on its isolated origin; the editor does not run those scripts and export keeps its separate authorization. The fixed viewport resolution is fitted inside the editor panel, preserving aspect ratio and aligning the canvas box with input and gizmo coordinates. Automatic resolution follows panel size; object-fit preserves the previous bitmap during resize until the renderer submits at the new size.

The compact performance panel samples main-pass mesh triangles, nonempty mesh draws and combined occlusion rejects through the existing asynchronous geometry readback every 600 ms while statistics are enabled. Hover for details. Stale or missing samples display `—`. Total Draw calls includes empty indirect commands, shadows, depth passes and postprocessing. Shared instancing can reduce triangles without reducing draws. Splats and effects are outside these mesh counters.

Open **Project → World** for the default chunk size and **Scene → World** for an override. Zero inherits the project value. **Scene → Rendering → Occlusion Culling** exposes the mode, processing profile, caching and manual parameters. Bake after the scene has rendered, inspect the coverage message and save the scene. The XZ buttons take a snapshot of cells and candidates. Red marks certified exclusions, yellow marks depth candidates and green marks the remaining indexed objects. The diagram is a diagnostic snapshot, independent of scene content.

Built-in boxes and eligible rigid opaque GLBs are automatic depth candidates. Enable Render → `occluder` explicitly to prioritize an opaque wall, or set it to false to opt out. Use `occlusionCull` to control rejection independently. See [visibility policy and limits](OCCLUSION.md).

## 0.10.9 — Compact statistics and expanded viewport

The compact viewport shows only the sampled submitted triangle count, not mesh vertices. The engine metrics and detailed audit retain vertices. Expanded viewport hides the editor header (menu and workspaces), footer and side panels; the viewport toolbar remains available to exit expansion. CSS derives header visibility from the same visible expanded viewport state, including Escape restoration. The browser layout test is part of the existing viewport gate.


## 0.10.14 — Scalable panels and shared toolbar

The same `VirtualRows` implementation serves hierarchy, scenes, assets (grid/list), script tree and asset pickers. A bounded 8,000,000-pixel physical scroll track maps to the logical row range, keeping only a small DOM window of nearby clusters. The hierarchy projection is reused until the authored document, search or collapse state changes. Asset thumbnails are still decoded only for mounted rows. Global asset search is recursive under the project's `assets` directory; full relative paths distinguish duplicate filenames, GUIDs remain authoritative, and links/junctions and internal texture cache directories are excluded. Search is debounced and cancelled on changes. Parent navigation remains in the breadcrumb without a synthetic Assets root.

The game preview and exported game copy the editor's shared toolbar stylesheet; no editor scripts are shipped. Preferences fill the editor viewport, project name is next to the main menu without scene suffix, and the compact stats header shows FPS/close while its noninteractive surface is draggable. Texture previews are placed before metadata; KTX2 still uses the explicit GPU preview action.

Scale audit: the DOM fixture uses random-access synthetic providers with up to 10 million items. It is not a test of loading a million real Actants or files. Existing scene/manifest validation limits remain unchanged. End-to-end scale requires explicit architectural approval for partitioned scene/catalogue persistence and paginated/streamed queries. Video playback received a narrow common-renderer bug fix requested by the operator: retain the last decoded frame during seek/buffering; the independent IBL cadence is unchanged. This is not an authoring API extension. No VideoFrame support means the original uncapped direct-import fallback remains; seamless source content and physical hardware presentation must be verified separately.

## 0.10.16 — Preferences layout

The original four-category preferences dialog was reduced to Interface, Tools and Camera in 0.10.33. Only the selected category is rendered; each property occupies a separate labeled row. Category navigation and the property pane scroll vertically and independently when necessary. Close and Reset remain in the fixed footer. Category changes do not save or reload the scene; existing preference commits, validation, camera reloads when required, and local storage are unchanged. Reset affects all preferences, not just the current category.

## 0.10.17 — Shared engine namespace

All production editor modules access engine functions through `engineAPI` from `editor/public/engine-api.js`. Do not import implementation modules from `src/` in the editor. The generated HTML contains only one external module import, `./xactora.min.js`. Local editor-to-editor imports remain modular during development.

## 0.10.18 — Local HTTP build launch

The generated editor uses one conditional dynamic import of the shared engine namespace. Direct file URLs display launch instructions before importing the engine. Open through `START.bat --build`, which generates missing outputs. The local HTTP service remains required.

## 0.10.19 — Viewport visibility recovery

When a viewport returns to visibility, wait for the active Worker transition before resuming. Defer recovery until authoring releases its lock; verify current scene identity, visibility and device state. Never resume the hidden script workspace or suppress genuine Worker errors. No additional frame loop or timer.

### Project quality and scene AA (0.10.23)

Select the project and open `quality`: `resolutionScale` caps internal width and height without changing canvas output. 0.70710678 is approximately half the pixels; 0.5 is one quarter. Adaptive quality may lower it further; the viewport no longer has a separate local ceiling. Scene scale from 0.10.21 is accepted for compatibility but no longer applied; set the desired value in project Quality. Select a scene to open its inspector directly (an inactive scene is loaded on selection). Scene file metadata is the first section, followed by `rendering`; there is no separate scene-name heading. Scene JSON editing is no longer offered as an inspector action. `aa.enabled` and `aa.mode` configure spatial or camera-only temporal AA; use game camera preview without gizmos to see temporal AA when eligible. The viewport statistics show performance metrics only; render dimensions and AA remain available to the native lab. With temporal AA active, reduced resolution reconstructs on the output grid; otherwise spatial scaling remains active. The GPU budget and unsupported content can trigger spatial fallback. No new editor controls.

## Current graphics features and controls (0.10.35)

| Feature | Authoring location or behavior |
| --- | --- |
| Output resolution, FPS ceiling, internal scale and adaptive flags | Project → runtime / quality; shared package schema. |
| Viewport profile, scale and adaptive caps | Same Project → runtime / quality settings as Play; live updates without reloading. |
| Spatial or temporal AA | Scene → rendering → aa; enable AA, choose `mode`, use camera view without incompatible helpers. Output history or internal history is selected by budget. |
| Daylight atmosphere | Scene → environment → atmosphere; choose linked or manual sun, visual and processing presets, and optional haze. See the current guide below. |
| GI and volume | Scene → environment → globalIllumination / volumetricLighting; manual preset fields when applicable. |
| Compact AO and resource admission | Automatic implementation details, not new user controls. |
| Render bundles and visibility caching | Existing engine behavior; bundles stay opt-in through the low-level renderer, not a persisted project preference. |

Performance Diagnostics now adds a read-only graphics sample: actual temporal activity, history use/size, fallback and bytes; bundle use/rebuild; visibility dispatch and cache counts; AO mode, GI/volume activity and effective sample/step caps; adaptive source and effective scale. The downloadable diagnostic report includes these fields. Missing values remain unavailable, not guessed zero. This section reuses the existing renderer and quality reports; it creates no extra GPU pass and does not change the compact viewport statistics. The recent atmosphere, temporal and internal-scale help is available in English and Spanish through the existing translation catalog. Older untranslated UI text remains outside this change.

## 0.10.33 — Shared project presentation

The project is the only authority for the global profile, output resolution, FPS ceiling, internal resolution scale, adaptive quality and its flags/floor. The initial authoring session uses the project settings through the common package loader. Live edits save validated project settings and apply the shared presentation contract to the active engine; only the CSS aspect ratio is editor-specific. Preferences no longer has graphics controls; legacy local quality keys are ignored and removed on the next preferences save, not copied into the project. The demo uses engine defaults. Physics/script timing is still configured for Play on session creation, not a live graphics setting.

Automatic output size can differ between the editor panel and game window. Adaptive quality responds to each session's own workload, and camera/gizmo eligibility, disabled authoring simulation and local hidden branches may affect the result. Use authored camera preview without helpers for the closest static preview; Play is still needed to validate gameplay. An already open Play tab is a separate package snapshot; launch a new Play session to use subsequently saved project settings.

## 0.10.34 — Sky and direct light

Scene → environment → atmosphere sits alongside background and lighting. It affects only procedural sky and procedural IBL consumers, not independent HDR/LDR or video sources. The inspector indicates whether a procedural consumer is selected. The first active Actant with `light.type = directional` provides direct sunlight and optional shadows. An authored `direction` points along the rays and overrides the Actant orientation; for a coherent sun, point it opposite the sky sun direction. For example, `sunElevation = 45`, `sunAzimuth = 0` corresponds to a light `direction` of approximately `[0, -0.7071, -0.7071]`. Neither modifies the other. Both inspectors explain the distinction in English and Spanish.

## 0.10.35 — Linked atmosphere and independent presets

Use a procedural background and procedural IBL for a fully coordinated outdoor scene. Enable atmosphere and select `sunSource = directional` to follow the first active directional light. Its `direction` points along the rays (opposite the visible sun). For independent art direction choose `manual`. If no light is active, stored manual angles provide the fallback. Only procedural environment sources follow the sun; independent images and video do not.

- `qualityPreset` controls the cost of the existing bake (global/auto/performance/balanced/realistic/manual); `visualPreset` chooses normal/cinematic/manual separately. Manual fields are displayed only when their respective preset is manual.
- Haze uses the existing fog and shares density/anisotropy with the existing volume. The editor hides inactive independent fog and volume medium controls while atmosphere owns them. Weather overrides haze. Turn haze off to restore those controls.
- Enable `volumetricLighting` in the scene and `volumetric` on the desired light for light shafts. Volume quality still follows its own existing processing profile.
- Older authored atmospheres keep their independent sun and original optical settings. Select `directional`, `normal` or `cinematic`, and enable haze to adopt the new behavior. Daylight sky/IBL rebakes are capped in frequency, not per frame.

See [manual](../src/manual.md#linked-daylight-atmosphere) for exact settings and limitations.

## VFX authoring (0.10.38 candidate)

Select an Actant and add `particleSystem` or `volumeEffect` in the existing component list. Both can coexist. Select `preset`; inherited fields are shown inline, and clearing an override restores the preset. Component-only effect edits use the paused authoritative Worker transaction without reloading the scene; other structural edits retain their existing path. Enable, copy, paste, remove and save use the normal component workflow. Legacy scene and prefab `vfx` records migrate to `particleSystem` on load.

Open the **Effects** workspace with a scene loaded. Choose from 15 particle and 13 volume presets, adjust the shared fields, and use Play, Pause, Restart and Apply to Actant. Right drag to orbit and use the wheel to zoom while Play is active. Restart resets the preview phase and camera. The preview is a built-in isolated scene using the same engine and a temporary Worker; the main viewport is paused but its resources remain resident. Closing the workspace disposes its preview and restores the scene. Apply writes the selected component to the selected Actant using the normal document workflow. Preview settings are not a separate project asset. Curves, ribbons, burst events, flipbooks, six-way lighting and soft intersections remain future work.

## Coordinate controls (0.10.39)

The shared field controls label spatial vectors X/Y/Z/W using red/green/blue/neutral, and color vectors R/G/B/A. The scene inspector, Actant components, cursor and HUD use the same axis conventions. Multi-selection and inherited values retain their existing commit semantics.

### Gaussian splat assets (experimental)

Import a compatible `.ply`, `.xgs` or bundled `.sog` v2/v3 file, then double-click it or drag it to the hierarchy. Alternatively add `gaussianSplat` to an Actant and select its asset. Change LOD, relighting, shadow and wind settings in the inspector. Changes may reload the scene. See [format and limits](GAUSSIAN_SPLAT.md).


## Source layout (0.10.70)

- `editor/public/`: browser HTML, CSS, ES modules, images and audit fixtures.
- `editor/`: Node server, project management, game preview/export, GLB packaging and texture processing.
- `tools/`: engine build, validation, conversion and product-audit utilities.
- `START.bat` verifies the shared compiled engine and editor, builds them if absent or stale, then starts `editor/server.js`. The source-layout editor is served at `/editor/public/`; the generated editor is `/build/editor.html`. Both import `/build/xactora-engine.min.js`. The editor backend is not publicly served.

## Direct Play tab (0.10.72 development)

The editor's Play button saves the current scene and any edited project script, then opens a standalone browser tab at `http://localhost:<port>/editor/public/play.html`. The tab imports only `../../build/xactora-engine.min.js` and reads a short-lived, read-only view of the saved scene and registered project assets through `/__play/<session>/`. It does not export a package or copy the project and does not reuse the editor's GPU/Worker state. Stop attempts to close the tab and revoke the session.

The preview uses a separate loopback browser origin so authored game scripts cannot call the editor's privileged `/__editor/project` endpoint. Browsers enforcing COOP may detach the window reference after cross-origin navigation; in that case the editor cannot reliably focus, reuse or close the old tab. Close it manually if needed. This is not a substitute for a physical browser integration test.

## Project publication (0.10.84)

**Exportar juego** invokes `projectBuild` and publishes `<project>/build/`: `index.html`, `xactora-engine.min.js`, `run.bat`, and `assets/` (scene JSON and referenced project resources). `run.bat` starts a loopback HTTP server using the installed Node.js and opens the game; `file://` is unsupported for browser modules and WebGPU assets. The HTML embeds the validated manifest and starts the default scene. The published engine is a byte-exact copy of the fingerprint-verified runtime.

`EditorProjects.collectBuildAssets` is the only asset collection and script-validation stage. It validates scene identities, registered dependencies, authored script imports and optional runtime prefabs before publication. Temporary preflight files are discarded. The build is published atomically; the previous build survives failures. The independent Play tab uses read-only scene/asset sessions and never calls the project publisher.

`src/` is the independent, unbundled engine source for development and unit tests. Editor and Play browser runtimes use only the shared compiled engine. See [REBUILD.md](REBUILD.md) for build and fingerprint rules.

### Laboratory runtime

Launch with `START.bat` and open `/lab/` on the editor server. Laboratory audits
reuse `build/xactora-engine.min.js`; source modules under `/src/` are not served.
Development and Certification are duration profiles, not separate engine builds.
