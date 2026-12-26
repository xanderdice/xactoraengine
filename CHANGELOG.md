## 0.10.129 — Hot-path allocations and scene quality precedence

- Compare streaming box cones and validated scene settings structurally, without JSON serialization.
- Reuse impostor capture bind groups and reuse dynamic video IBL diffuse bindings only for the same external texture and SH buffer lifetime.
- Track dirty instance batches and baked-lighting guards separately; cache aggregate instance diagnostics after structural rebuild.
- Track static physics triggers when rebuilding the spatial index, including direct trigger-flag edits.
- Reuse temporal AA signature buffers with indexed writes and immediate mismatch detection.
- Preserve authored geometry LOD off/manual policies when the project quality profile changes; inherited global policies follow the new profile.
- Add targeted regression coverage for structural equality and LOD quality precedence. No changes to AGENTS.md or dependencies.
- Physical WebGPU certification of 0.10.129 remains pending.

## 0.10.128 — Engine/editor boundary and audit cleanup

- Scene authoring metadata is opaque to the engine; legacy viewport and cursor migration belongs to the editor.
- WebGPU overlay primitives remain in the engine; editor gizmo interaction and snapping live in the editor.
- Source-coupled historical browser audits moved to test-only fixtures, with their test consumers updated.
- Updated active documentation and archived maintenance reports without changing AGENTS.md.

## 0.10.127 — External regression fixture closure

- Recognize a separate `xactora-test-assets` directory beside the engine, or `XACTORA_TEST_ASSETS`, for the six original GLB regression fixtures. Product tests install temporary copies and remove them after the audit.
- Serve only the required `lod-sample.glb` viewport regression fixture from that directory, without exposing arbitrary external files or changing the single manual GLB picker.
- Keep binary GLB files out of the source distribution. No renderer or component behavior changes.

## 0.10.126 — Scene component defaults and persistence

- Use engine creation values in the Inspector, toolbar and initial scene. New cameras, lights, colliders and Gaussian splats persist their fixed settings. Preserve pose, shadow, preset and automatic occluder inheritance.
- Share motion detection with the renderer so opening or saving a legacy scene never silently opts a moving hierarchy into LOD or impostors. Keep explicit overrides, including false and zero.
- Resolve vector edits against each selected component's own preset. Keep script bindings separate from legacy asset references.
- Cover all 14 authored components and 111 schema properties across creation, editing, project storage and runtime capture. Extend the Inspector lab with inherited vector edits.

## 0.10.125 — Fixture lifecycle safety
- Preserve temporary GLB test fixtures if another process changes them during the audit; report the conflict rather than silently deleting data.
- Add regression coverage for changed fixtures. No GLB binaries included.
- No changes to renderer, LOD or occlusion behavior.

## 0.10.124 — Regression preflight accuracy and consolidation review

- Remove a synthetic GLB URL literal from the fixture scanner self-test: it was incorrectly reported as a real missing `assets/robot.glb` in the full product audit. The test continues to exercise temporary external fixture installation and cleanup.
- Review the 0.10.123 physical report: external LOD0/1/2, occlusion/reveal, origin shifting, and volume effects passed; 35 Node failures remain while exact external regression GLBs are absent.
- No change to rendering behavior, dependencies, or source distribution policy. This remains a development release pending complete regression fixtures and physical revalidation.

## 0.10.123 — External regression fixtures and LOD/occlusion validation maintenance

- Product audit accepts optional `XACTORA_TEST_ASSETS` directory containing exact regression GLBs at their repository-relative paths. Missing fixtures are temporarily copied without overwriting existing files, then removed even when the audit fails. No GLBs are bundled.
- Keep the existing operator-selected GLB in Unified Update Lab for real GPU LOD tests; it does not replace specialized regression assets.
- Add regression coverage for external fixture lifecycle and preserve explicit missing-resource failures.
- No changes to engine LOD/occlusion algorithms; the 0.10.122 physical report confirms tested LOD0/1/2 and occlusion/reveal paths, but does not certify all cases.

## 0.10.122 — Portable regression fixture diagnostics

- Fix a confirmed Windows-only product test regression: repository-relative fixture paths are now reported with forward slashes on all platforms. Filesystem lookups still use native paths.
- Preserve exact per-test failure attribution, full test execution, and the separation between missing fixture evidence and unresolved test failures.
- Add a regression for Windows-style test paths. No GPU renderer, scene, editor, or build runtime behavior changed.
- Repository GLB test fixtures remain absent from source-only distributions and are not replaced with an unrelated operator-selected model.

## 0.10.121 — Conservative product audit diagnostics

- Distinguish actual missing-file (`ENOENT`) failures from file-level runner failures that merely share a missing GLB dependency. Do not misclassify generic `test failed` as a proven fixture error.
- Report failure categories alongside the original per-test errors, preserving the existing complete suite and operator-selected GPU GLB workflow.
- Centralize fixture-to-test association and test Windows/Unix path handling; no engine runtime or editor behavior changed.
- Repository binary GLB fixtures remain excluded from the source distribution. A clean product suite requires the exact original fixtures, not a replacement GLB.

## 0.10.120 — Explicit regression fixture diagnostics

- Product audit now inventories missing literal GLB regression fixtures before executing the full Node suite, reporting exact repository-relative paths and affected test files. Existing failures remain failures; no test is skipped or substituted with the operator GLB.
- File-level failures now include the missing fixture paths that may explain generic Node `test failed` errors; the original error and stack remain intact.
- Viewport audit reports the exact missing fixture URL and HTTP status instead of a generic unavailable message.
- The user-selected GLB continues to be tested separately; source ZIPs continue to exclude binary GLB fixtures.

## 0.10.119 — Conservative dependency and regression cleanup

- Removed the backend project service's dependency on the browser Inspector for scene normalization. The backend now imports the authoritative scene codec directly from the engine.
- Fixed a Gaussian Splat asset-assignment regression: the Inspector now obtains the initial source axes from the engine component factory instead of referencing an undefined local constant.
- Kept the Inspector compatibility aliases, cohesive large modules, and the native bundler's known dynamic-import transformations: they have active consumers or runtime contracts and cannot be safely removed without broader validation.
- Local validation: 369 JavaScript syntax checks and the native build passed. Full Node suite: 1,041 passed, 35 failed due to missing GLB fixtures in the source-only distribution. No fixture tests were disabled, and physical GPU validation was not rerun.

## 0.10.118 — Engine-owned component defaults

- Moved component default recipes and Inspector fallback values into the native scene codec. Editor queries engine exports instead of maintaining its own defaults.
- Moved legacy render normalization into the engine; preserved dynamic implicit LOD policy and automatic occluder selection.
- Kept explicit false and context-dependent values intact; shared codec now powers scene JSON snapshots.

## 0.10.117 — Inspector contract audit and laboratory expectation

- Correct the browser Inspector audit: an absent optional numeric property must be visibly unset with its suggested default as a placeholder, not silently committed to the input. The previous assertion expected the obsolete behavior and reported a false failure.
- Audit all 111 component-schema fields across 14 component types. Three intentionally optional fields have no generic effective fallback (`camera.target`, `light.direction`, `audioListener.target`); their behavior is context-dependent.
- Preserve the scene migration introduced in 0.10.116; no engine runtime behavior or occlusion policy changed. Physical validation of this version remains pending.

## 0.10.116 — Scene render default migration

- Normalize missing Render defaults when opening legacy scenes in the editor and when serializing or saving them, including camera-viewport-only autosaves.
- Preserve explicit `false`, authored values, and automatic occluder semantics. New Render components now serialize their visible defaults.
- Keep LOD selection separate from editor field serialization; physical camera-motion LOD validation remains pending.

## 0.10.115 — Visual LOD and explicit occluder separation (partial)

- Remove the explicit-occluder exclusion from visual rigid LOD and impostor eligibility. The existing dedicated rigid occluder depth pass continues to use the original mesh, independently of the visual LOD.
- Update focused regression tests for this contract.
- **Not implemented in this release:** per-scene/per-actant AABB, real-mesh and conservative-simplified occluder geometry selection, or adaptive occlusion budgets. These require separate GPU depth representation and correctness validation; the existing automatic occlusion policy is unchanged.
- Preserve AGENTS.md byte-for-byte. Physical GPU validation remains pending.

## 0.10.114 — Inspector authored values

- Keep absent component fields unset in the Editor instead of displaying suggested values as committed values.
- Show tri-state checkboxes for missing booleans and placeholders for suggested scalar/vector values across all component types.
- Add regression coverage for absent versus explicit properties across render, light, camera, audio and physics.

## 0.10.113 — Effective renderer policy diagnostics

- Expose the renderer's actual mobility and LOD eligibility policy as a read-only engine API for the editor, without duplicating the policy in editor code.
- Show authored versus suggested LOD, impostor and mobility values separately from runtime eligibility and explain why an instance stays at LOD0.
- Distinguish shared impostor atlas availability from per-Actant eligibility and clarify dynamic light baking and inherited editor hints.
- Preserve the renderer's conservative occluder/deforming policies, shared GLB resources and the operator-owned AGENTS.md.

## 0.10.112 — Scene LOD and impostor editor controls

- Fix the scene inspector LOD profile selector: all supported profiles are now selectable, including Performance, Balanced, Realistic, Quality, Auto and Manual. Previously Global/Manual were the only options when either was selected, making the other profiles inaccessible.
- Explain project-quality inheritance, automatic hardware selection, manual pixel thresholds, baked-only mode and impostor behavior directly beside the existing scene controls.
- Keep the engine settings schema, renderer and debug capture unchanged; the 0.10.111 native GPU checkpoint remains the baseline.

## 0.10.111 — First-frame GLB LOD resolution consistency

- Apply the requested 640×360 canvas resolution to renderer targets before calculating physical LOD probe distances. `setCanvasResolution` schedules a resize; `renderer.resize()` makes it effective before the first GPU capture.
- Preserve strict simultaneous, swapped, retry and isolated assertions. The renderer LOD policy is unchanged.
- Add a regression test for the initial-resolution mismatch and projection stability.

## 0.10.110 — GLB LOD bounds and transform diagnostics

- Record each instance world bounds centre, effective radius, radial distance, projected diameter, GPU thresholds and predicted LOD before and after native GPU capture.
- Retry a failing first three-instance arrangement after a second GPU capture, preserving the original failure and strict pass criteria.
- No renderer behavior or streaming defaults changed; physical GPU validation remains pending.

## 0.10.109 — Radial LOD physical audit correction

- Corrected the three-instance GLB LOD audit layout: preserve camera-to-bounds-centre distance when placing instances off axis, matching the GPU LOD policy.
- Corrected horizontal screen sampling for the native -Z camera. Individual and simultaneous GPU tests remain strict; no renderer policy was changed.
- Physical verification still requires the operator-provided GLB and browser WebGPU run.

## 0.10.107 — External GLB resident LOD audit

- Fix Unified Update Lab GLB probe to disable static streaming with the documented boolean `streaming: false`; the previous string `"off"` was truthy and caused partitioned streaming without immediate render meshes.
- Report streaming state when a shared-mesh check fails.
- Add regression for three clones sharing a resident render mesh with static streaming available.
- Keep externally selected GLBs out of the distribution.

## 0.10.106 — External GLB diagnostic reliability

- Node GLB instancing regression now uses the bundled small fixture by default, without requiring Krampus in the ZIP.
- External WebGPU diagnostic inspects actual render-component mesh identities and records per-instance counts when sharing cannot be established.
- No engine LOD fix is claimed; physical validation is pending.

## 0.10.105 — External GLB LOD diagnostic

- Unified Update Lab accepts an optional local GLB (up to 64 MiB) without uploading it to the server or bundling it in the source ZIP.
- Native WebGPU audit instantiates the same rigid single-mesh GLB three times, checks LOD generation, simultaneous GPU LOD selection and fragment debug colors, swaps distances, and verifies resource release. An unselected GLB is explicitly reported as not tested.
- Product regression uses the existing small GLB fixture when no operator path is provided, removing the previous skipped test; `KRAMPUS_GLB_PATH` still enables exact real-model Node assertions.
- No claim of a fixed LOD renderer bug until the optional physical GLB audit passes.

## 0.10.104 — Krampus reproducible import diagnostic (no renderer fix)

- Bundle the user-provided Krampus GLB as a test fixture and a Node test for three instances sharing one uploaded mesh.
- Existing Unified Update Lab GPU tests remain unchanged: this diagnostic does not reproduce three simultaneous visible GLB LOD colors or fix the reported editor defect.
- No changes to renderer, editor, or AGENTS.md.

## 0.10.103 — Native GPU per-instance debug pixel audit

- Extend shared-mesh LOD regression with actual HDR pixel readback for each of three instances before and after swapping depths. Compare GPU fragment colors to the existing LOD debug palette.
- Isolate each instance during pixel sampling to avoid foreground occlusion, retaining simultaneous multi-instance geometry checks. Restore debug mode after auditing. No renderer policy or editor UI changes.
- Physical GPU verification remains pending.

## 0.10.102 — Shared GLB instance LOD regression audit

- Unified Update Lab tests three Actants sharing one GPU mesh/material at distinct LOD distances, then swaps their depths and checks independent GPU LOD and impostor counters.
- No rendering policy or editor behavior changed pending physical evidence.

## 0.10.101 — Editor-only LOD debug and physical boundary checks

- Expose the renderer's existing GPU LOD color debug in Scene > Rendering > GeometryLOD. Toggle it only in the editor viewport, with a color legend; do not persist it in authored scene settings or export it to Play/build.
- Extend the native GPU distance LOD audit to sample both sides of the effective impostor boundary in quality, balanced and performance, and verify return to mesh LOD when approaching.
- Preserve the engine/editor separation, GPU atlas limits, scene schema and immutable AGENTS.md. Physical WebGPU confirmation of the expanded audit is pending.

## 0.10.100 — Earlier impostor screen-space transitions

- Move automatic impostor transitions closer to the camera: quality 48 px, balanced 64 px, performance 80 px (previously 16/28/40 px).
- Preserve separate final mesh LOD bands, manual thresholds, explicit per-asset impostor overrides, distance-mode behavior and existing GPU atlas memory budgets.
- Add regression coverage for the final mesh-to-impostor boundary; physical WebGPU visual validation remains necessary.

## 0.10.99 — Single-instance impostor eligibility and physical atlas audit

- Automatically bake impostors for one eligible complex mesh (256+ triangles), while keeping the existing two-instance path for smaller meshes and the bounded GPU atlas budget.
- Show single-instance eligibility accurately in the editor inspector.
- Extend the physical GPU LOD fixture to require automatic discovery, atlas allocation and actual impostor rendering without a manual request or duplicate instance.
- Preserve per-profile and manual impostor pixel thresholds; no new dependencies.

## 0.10.98 — Physical LOD audit calibration (development)

- Replace stale fixed-pixel GPU LOD audit samples with probes derived from the renderer’s effective profile thresholds, asserting actual GPU geometry counts across all cooked levels.
- Add a fixed-position, changed-view-target GPU capture to detect camera-rotation-dependent LOD switching.
- Preserve the 0.10.97 renderer policy and all manual overrides; no new dependencies. The updated physical audit requires a browser run before claiming PASS.

## 0.10.97 — Radial screen-space LOD

- Select GPU LOD using the full instance bounding sphere and camera-to-centre radial distance, independent of camera pitch and screen clipping.
- Increase automatic transition thresholds for performance, balanced and quality profiles while preserving manual overrides and independent impostor thresholds.
- Add GPU shader regression assertions for radial projection and retain all existing tests.
- Physical Unified Update Lab and user GLB verification remain pending.

## 0.10.96 — Earlier progressive screen-space LOD (development)

- Raised automatic pixel-diameter thresholds for Performance (600/300/150), Balanced (450/225/110), and Realistic/quality (320/160/80). Impostors use 40/28/16 px respectively.
- Bounded geometry-error correction to 0.85–1.15 so per-mesh estimates do not postpone automatic transitions excessively. Manual and distance-based LOD remain unchanged.
- GPU selection continues using the full projected bounding sphere, not the visible fraction of partially occluded or clipped geometry.
- Added regression coverage for all LOD bands and error correction. Physical GLB verification remains pending.

## 0.10.95 — Individually named LOD disk derivatives (development)

- Store each cooked level as an independent `.xlod` file named after its source GLB, ending in `-lod1`, `-lod2`, or `-lod3`. A recipe-specific directory retains mesh index, source SHA-256, and profile to avoid collisions.
- Preserve the engine-facing combined artifact API: disk reads reassemble validated individual levels, and the published game loads the same levels without recooking. The format and algorithm versions remain in each binary header, not in the filename.
- Migrate by recooking old `-v2.xlod` cache entries; the new reader does not misinterpret them as individual LODs. Invalidating a recipe also retires legacy entries.
- Test progressive file sizes on the representative grid, disk read/write, invalidation, publication and baked-only load. No new dependencies; AGENTS.md unchanged.
- This release changes artifact storage and naming, not LOD GPU transition logic or the visual quality of a particular GLB. Physical GLB distance progression remains unverified.

## 0.10.93 — Screen-space LOD calibration and impostor audit (development)

- Calibrate the three hardware quality profiles to nominal pixel diameters for progressively earlier geometry LOD selection, preserving measured mesh-error adjustment, manual overrides, and the unchanged GPU selection shader.
- Extend the existing physical viewport audit with two eligible instances, native impostor baking and GPU geometry counters. Browser execution is required before this new gate can be certified.
- Preserve the existing Node disk-cache integration coverage for atomic persistence and cache-only second load with zero simplification calls. A first-load/second-load end-to-end disk audit inside the browser laboratory remains outstanding.
- No dependency additions or AGENTS.md changes.

## 0.10.92 — Project-inherited geometry LOD and physical distance audit (development)

- Inherit the project performance profile by default, with backward-compatible explicit scene LOD profiles and manual pixel error/impostor thresholds.
- Preserve the native GPU LOD selection shader and per-asset world-distance overrides.
- Extend the existing adaptive quality controller to choose realistic/balanced/performance LOD tiers according to headroom and hardware resource tier.
- Add a WebGPU viewport audit for real triangle savings across distances and profiles; physical browser execution is pending.
- Retain the existing disk cache and Node disk integration tests. A browser-to-disk cache roundtrip audit is not yet included; do not treat the viewport audit as evidence of it.

## 0.10.91 — Physical lab editorScale and AVI quality correction

- Update the editor-scale HUD contract to include the four already-visible LOD/impostor metrics without removing existing metrics.
- Keep AVI sampling quality tied to project quality, independent of the scene geometry LOD profile; preserve existing GPU sample and memory budgets.
- Add regression coverage for project performance quality with a balanced geometry LOD profile.

## 0.10.90 — Play LOD Worker and editor stylesheet fixes

- Keep `onLODCooked` on the main thread: only structured-cloneable LOD parameters are sent to the Worker.
- Serve the single shared `game-ui.css` stylesheet from its explicit allowlisted path without exposing other `/src/` modules.
- Add regression tests for both issues.

## 0.10.89 — LOD cache integration (development)

- Editor and Play cache provider with atomic project-side LOD artifacts and source-hash validation.
- Scene-driven geometry LOD policy and published baked-only fallback.
- Export includes verified cached LOD derivatives and reports missing bakes.

## 0.10.88 — LOD artifact engine contract (Step 1)

- Add versioned binary rigid-geometry LOD artifacts with SHA-256 GLB identity, simplifier version, profile parameters, bounded payloads and strict validation.
- Add optional `ProjectResources` LOD provider, with validated cached load, background Worker generation in `auto`, and LOD0-only fallback in `baked-only`/`off`.
- Expose `Renderer.installLOD()` and `generateLOD(..., {onLODCooked})` to reuse GPU LOD registration without rerunning simplification.
- Add focused tests for roundtrip, invalidation, provider reuse, baked-only misses and real LODJobs Worker output.
- Scope: rigid geometry core only; editor disk persistence, published build inclusion, scene settings, skinned LOD artifacts and runtime publication policies remain later stages.

## 0.10.87 — Play scripts and lifecycle recovery

- Serve Play script registration and authored `xactora` imports from the shared compiled public engine entry, preserving the server-side `/src/` denial and the project's original script files.
- Export `registerModuleScripts` from the public engine entry for the Worker-side script registration protocol; do not create a second runtime.
- Centralize Play tab disposal, listener removal, pointer lock and canvas cleanup, including failed startup and tab close.
- Test authored script execution in a Node Worker against the compiled runtime, plus Play cleanup on failed play, failed presentation and tab close.
- Preserve operator-owned AGENTS.md byte-for-byte.

## 0.10.86 — Conservative code review maintenance

- Audit the nine requested modules without splitting cohesive files or modifying AGENTS.md.
- Ensure packaged-runtime fixture fetch failures are explicit and the temporary canvas is always removed, including when the fixture cannot load.
- Retain existing runtime architecture; document remaining Play script alias and cleanup risks for separate validation.

## 0.10.85 — Laboratory Runtime Recovery

- Laboratory audits consume the compiled engine module instead of browser-blocked `src/` modules.
- Keep the source directory private; restore Development and Certification initialization.
- Reuse the existing compiled engine internal-module lookup for diagnostic audits; no second runtime or external dependencies.

## 0.10.84 — Single game publication pipeline

- Retire the obsolete packaged preview service, templates and operations. Play remains a separate, read-only browser tab.
- Keep one project publication path: validated asset/script collection, embedded manifest, shared compiled engine and atomic output with `run.bat`.
- Migrate relevant publication, script, video and BC7 validation to current tests; update laboratory fixtures to publication mode.
- Preserve the operator-owned AGENTS.md byte-for-byte. Historical release notes below describe earlier versions and are not current implementation instructions.

## 0.10.83 — Unified Windows launcher and operator rules

- Adopt the operator-provided AGENTS.md byte-for-byte.
- Remove root BUILD.bat: START.bat is the sole Windows launcher and automatically rebuilds stale/missing artifacts.
- Update active diagnostics and documentation; retain historical changelog entries as historical records.

- 0.10.82: Audited AGENTS.md and independent engine modules; consolidated current publication/runtime documentation, removed superseded intermediate build reports, and added regression guards for source independence and the still-consumed legacy preview. No runtime behavior changed.
- 0.10.81: The exported game launcher is named `run.bat` instead of `START.bat`; the editor launcher `START.bat` remains unchanged.
## 0.10.80 — Local game launcher

- Published games include a self-contained Windows `START.bat` that serves the build over localhost using Node.js, then opens the browser. No external dependencies or separate server files.
- Retain the minified engine, minimal HTML and game assets; browser modules and WebGPU are no longer launched via `file://`.

## 0.10.79 — START automatic build

- START.bat checks the deterministic runtime fingerprint, builds when missing/stale, and only starts the editor after successful verification.
- Existing BUILD.bat remains available for explicit builds.

## 0.10.78 — Shared compiled runtime for editor, Play and publication (development)

- `BUILD.bat` now produces the single runtime `build/xactora-engine.min.js` alongside `editor.html`. Source editor and standalone Play import that exact public module; generated editor imports the same artifact.
- The editor server no longer auto-builds. Missing or stale artifacts fail explicitly with instructions to execute `BUILD.bat`; `/src/` is not served to browser clients. Source modules remain available to Node development tests and server-side asset validation.
- A deterministic SHA-256 fingerprint of engine/editor sources and compiler inputs is embedded at build time and checked before editor startup and project publication. The build pipeline copies the verified bundle byte-for-byte; no project-specific compilation or bundle string patching.
- Project publication retains the minimal `index.html`, `xactora-engine.min.js`, `assets/` tree. Play remains on a separate read-only browser origin.
- The engine builder performs source-safe compaction, not a general-purpose minification pass. Native browser/WebGPU validation and complete regression still require certification.

## 0.10.77 — Minimal project publication (development)

- Project build now publishes exactly `index.html`, `xactora-engine.js`, and `assets/`. The canvas, startup and embedded validated manifest live in the HTML. No preview HUD, game.js, CSS, game.json, game-scripts.js, or src tree ships.
- `openProjectGame` accepts an explicit publication manifest/base URL and passes a validated script-ID/URL registry to the authoritative Worker; the Worker registers user modules without a generated registration module. Existing URL-manifest games and preview retain their prior contract.
- The production bundle is copied unchanged from the engine builder. Packaged authored script import aliases are normalized only in their copied assets (original project files remain untouched); browser Worker module imports do not inherit document import maps.
- Keep legacy preview/export code because it still has consumers and tests. Restore native builder's public API parity by removing the redundant generated-only export.
- Added minimal-tree, deterministic rebuild and compiled-module tests. Physical browser/WebGPU startup still requires separate validation.

## 0.10.76 — Source-free project builds (development)

- Project-local export no longer publishes `assets/src/`; the temporary source copy remains only during export script validation.
- Production engine bundle exposes `registerModuleScripts` alongside the existing public `Script` API, so authored Worker modules and script registrations import the compiled engine instead of engine source files.
- Normalize project-build asset, texture derivative and script registration URLs relative to `build/assets/`, preserving the original export pipeline and project source files.
- Preserve the game UI stylesheet as `assets/game-ui.css`; no changes to `src/`, Play preview, or the standalone legacy game exporter.
- Build tests assert that `assets/src/` is absent and packaged scripts resolve to the compiled engine.

## 0.10.75 — Unified project export (development)

- Unify Archivo > Exportar juego and the project inspector into the same project-local build pipeline. Remove the obsolete export dialog and duplicate Crear Build menu entry.
- Explicit confirmation before replacing an existing build, including trusted authored scripts.

## 0.10.74 — Project-local distributable build (development)

- Added **Crear Build** to Project settings and the File menu. Saves pending scene/scripts before publishing and reports output path, file count and byte size.
- Reuses the existing validated export pipeline to package all project scenes, referenced assets, scripts and dependencies into `<project>/build/assets/`, and bundles the engine into `<project>/build/xactora-engine.js`.
- Embeds the runtime manifest directly in `index.html` and adapts the generated engine bundle to read it without fetching `game.json` at startup. Keeps the JSON file inside assets for inspection.
- Added project build integration tests; physical browser/Worker validation of the generated distribution is still required.

## 0.10.73 — Conservative maintenance audit (source patch)

- Documented path migration, Play versus legacy packaged preview consumers, export ownership and remaining browser lifecycle limits in `docs/MAINTENANCE-AUDIT-0.10.73.md`.
- Revoke a newly allocated Play session if the tab launch fails before navigation; preserve existing preview tabs on failed saves.
- Kept the existing version number, engine source, `AGENTS.md`, public APIs and dependencies unchanged.

## 0.10.73 — Play script module resolution (development)

- Avoid the harmless `/favicon.ico` 404 in Play.
- Add regression coverage for script resolution.

## 0.10.72 — Direct source-project Play tab (development)
- Added standalone `editor/public/play.html` and `play.js`: the game imports only the public engine entry and creates its own WebGPU runtime and Worker.
- Save the active scene and pending script before Play; keep a named tab target, show runtime failures and resize the canvas.
- Serve Play from `localhost` with project-write endpoints restricted to `127.0.0.1`; keep server implementation files inaccessible via HTTP.
- Keep standalone Play out of the generated editor bundle; added Play source tests.
- Caveat: browser COOP isolation may sever the editor's tab handle; reuse/focus/Stop across origins cannot be guaranteed. Full physical WebGPU and 1090-test certification remain pending.

## 0.10.71 — Lab routes after editor relocation
- Fix the laboratory HTML and stylesheet fetches to use the public editor path. No changes to engine runtime.

## 0.10.70 — Editor backend/frontend separation

- Moved browser UI and audit fixtures to `editor/public/`; editor server and project/export services now live under `editor/`.
- Restricted editor static HTTP exposure to `editor/public/` while retaining authenticated project/media endpoints.
- Updated source build, start scripts, tests, laboratory imports and documentation for the new layout.
- Preserved the engine `src/` and user-owned `AGENTS.md` unchanged.

## 0.10.69 — Source audit and readability

- Clarify shared GLB and texture asynchronous task ownership and cleanup without changing their concurrency semantics.
- Make Worker scene fault handling more readable.
- Document classification of dynamic imports, WGSL `var` and loose-equality candidates.
- Preserve AGENTS.md byte-for-byte.

## 0.10.68 — Version identity and verification

- Editor title, About dialog and initial status use the actual engine version from the existing server endpoint backed by package.json.
- Native laboratory reads the same version immediately before running tests; exported JSON and filename no longer contain a stale hard-coded release.
- No engine runtime, Worker, renderer, or physics changes. AGENTS.md unchanged.

## 0.10.67 — Readability and error-path review

- Made WorkerSceneSession abort cleanup and snapshot accounting easier to inspect without changing resource-retirement ordering.
- Clarified the ownership of rejected shared asset/texture jobs; errors remain delivered to the originating caller.
- Preserved the user-owned AGENTS.md byte-for-byte and kept the legacy floating-origin migration test excluded.
- No public API, Worker/Clock, GPU scheduling, or fixture data changes intended.

## 0.10.66 — Maintenance (incremental)

- Improve human readability of WorkerSceneSession reporting and cleanup statements without changing their behavior.
- Extend the existing syntax-check coverage inherited from 0.10.65.
- Document the legacy floating-origin test migration boundary; keep it excluded pending a Worker-protocol rewrite.
- Adopt the user-supplied AGENTS.md unchanged.

# Changelog

## 0.10.64 — World visibility and simulation continuity

- Packaged projects default to continuity. The project schema exposes an explicit best-effort option, applied on opening the game. Preserve the strict temporal audit.
- Select the nearest 4096 resident static bounds across all eligible batches. Overflow reselects on world-sector changes. Nearby entries can no longer be excluded solely by batch order.
- Query spatial buckets for automatic depth candidates and retain only the highest-ranked bounded set. Explicit sources remain eligible independently of distance.
- Coarsen camera cells progressively away from occupied sectors. Runtime cache reuse requires the same cell span.
- For a transform-only update within a complete index, retain proofs whose targets, witnesses and selected sources are unchanged. Revalidate empty or affected records. Structural changes and overflowing indices still rebuild conservatively.
- Partition compact, opaque static primitives from 8192 triangles. Adapt page size for large primitives within the existing 512-page, Uint16 and memory limits. Preserve exact triangle attributes and multiplicity.
- Use tight local bounds for streamed HLOD proxies as well as detail pages.
- Add regressions for scheduling stalls, runtime policy propagation, overflowing indices, teleports, graduated subdivision, moving witnesses and partial exclusion of a 1.1-million-triangle primitive.

## 0.10.63 — Visibility and maintenance

- Reuse unchanged cell masks within one geometry generation. Keep depth history invalidation independent of mask uploads.
- Share matrix stretch calculations and instance offsets between rendering paths. Read joint matrices by offset without temporary views.
- Separate Worker initialization, snapshots and topology preflight. Validate identity reuse without intermediate GUID arrays.
- Split project file operations, scene preparation and GLB primitive preparation into named functions. Share texture ownership checks.
- Consolidate asset selection and script opening, prevent repeated recovery saves during a pending write, and organize English editor messages in one dictionary.
- Add regression coverage for mask reuse, geometry invalidation, restored visibility and joint matrix offsets.

## 0.10.62 — Mixed-batch occlusion maintenance

- Exclude proven hidden instances from automatic depth selection even when other members of the same batch remain visible. Preserve explicit sources, shadows and realtime-only selection.
- Share packed visibility constants between JavaScript and WGSL. Separate cell selection from GPU uploads and reuse the six-float upload buffer.
- Write transformed bounds directly into the retained target array. Preserve the public worldBounds result.
- Test depth selection across cached camera returns and reflected, sheared transforms. Extend the native viewport audit with a partially hidden GLB batch. Physical validation pending.

## 0.10.61 — Rigid GLB occlusion bounds

- Use local mesh bounds across rigid LODs for visibility cells and Hi-Z. Keep frustum, shadow and LOD selection independent.
- Store six floats per rigid batch after the visibility masks. Use conservative spheres for wind, skinning, billboards and missing bounds.
- Extend the viewport audit with an imported GLB behind a box, using hybrid and realtime modes and a reveal check. Hardware verification pending.

## 0.10.60 — Occlusion and viewport statistics

- Keep explicit opaque depth sources active during adaptive Hi-Z decisions. Complete partial hybrid proofs after edits and when loading baked hints.
- Refresh the three viewport geometry counters together when GPU results arrive. Check all nine statistics rows in the editor audit.
- Add a native camera round trip with an explicit wall and shared batch. Physical validation pending.

## 0.10.59 - Core maintenance (incremental)

- Share scene/project chunk-size resolution between the Worker and scene settings.
- Reject non-finite or inverted streaming visibility hint bounds before using cached proofs.
- Add regression tests for both changes. Native hardware validation remains pending.

## 0.10.58 — Worker floating origin

- Add opt-in scene rebasing on X and Z, shared with physics and presentation through absolute offsets and revisions.
- Reset interpolation, delta baselines, temporal accumulation and visibility proofs across origin changes.
- Keep editor authoring coordinates stable and exercise scene reload and occlusion after rebasing in the native viewport audit. Hardware confirmation pending.

## 0.10.57 — Hybrid visibility and shared world grid

- Share project and scene chunk sizing between visual streaming and camera cells.
- Add bounded static visibility proofs, scene baking, local reuse and a conservative WebGPU fallback with profile-based depth reduction and optional timing comparisons.
- Integrate rigid GLB depth selection, whole-batch omission and per-instance masks. Preserve independent shadow visibility.
- Add scene controls, bake and clear operations, XZ diagnostics and a camera-return check in the viewport audit. See [limits and configuration](docs/OCCLUSION.md). Native validation pending.

## 0.10.56 — Automatic box occlusion and mesh counters

- Use eligible opaque boxes as automatic depth sources and allow them to be culled behind other objects. Test transformed corners against finer conservative Hi-Z cells. Preserve explicit overrides.
- Show nonempty mesh draws and Hi-Z rejects alongside triangles and total draw commands. Count LOD levels and ordered transparent runs separately.
- Exercise an unmarked wall, 25 hidden boxes and subsequent reveal in the existing viewport audit. Physical validation pending.

## 0.10.55 — Shared Gaussian asset loading

- Add Engine.loadSOG and Engine.loadSplat. Project loading, exported games and direct callers share format dispatch, input limits, WebGPU registration, cancellation and release.
- Reject duplicate, released and foreign handles. Recheck the live memory budget at registration and page completion. Ignore retired page requests and prevent unloading active scene assets.
- Share color and quaternion packing between SOG and PLY. Resolve PLY accessors once per block and remove per-record temporary arrays from both decoders. Keep existing axis behavior and packed layouts.
- Add API, ownership, concurrency, rollback, URL and quaternion regressions. Extend the native laboratory without adding another report. The 0.10.54 physical results predate these changes.

## 0.10.54 — Native Gaussian source orientation

- Apply 3DGS axes to the splat model only. New editor assignments use the corrected basis. Existing scenes without sourceAxes retain their authored appearance.
- Use the same matrix for rendering, LOD, shadow views, selection and interior framing. Add an optional native cafe orientation comparison and automated transform, inspector and bounds regressions.

## 0.10.53 — Gaussian interior authoring

- Add explicit Z half-turn and interior viewport actions for a single assigned Gaussian splat. Preserve saved transforms on open and the standard exterior frame command. No changes to the renderer.
- The 0.10.52 physical report passed 20 checks, including a fixed-camera cafe capture. Static contrast and motion checks do not establish orientation in an authored scene.

## 0.10.52 — Gaussian capture visibility and stable GPU radix (experimental)

- Replace opacity-inflating merged LOD with nested spatially stratified original anisotropic records; all levels reuse one compact allocation. XGS2 stores only the detailed prefix ordering; read XGS1 by rebuilding from detail.
- Guard perspective projection against eye-plane intersection, work in pixel-space covariance with a stable determinant and retain native anisotropy. Use globally stable eight-pass GPU radix sorting, bounded staging, camera-independent upload order and hardware/resource-aware admission.
- Separate SOG resident and import working-set budgets, report only present unsupported attributes, and frame dense capture bounds without using outliers as editor zoom targets.
- Reproduce the failure with the original 997,391-record cafe SOG using a CPU reference rasterizer; the new low and balanced selections reconstruct the scene instead of a near-uniform image. This is not physical WebGPU validation. Add native radix, eye-plane and optional exact cafe SOG gates to the single laboratory report.

## 0.10.51 — Gaussian WGSL compilation fix (experimental)

- Rename the reserved WGSL identifier `filter` to `dilation` in Gaussian projection; no changes to covariance, quality, memory, loaders or rendering policy. Fix the reported project-open shader compilation failure.
- Add a targeted source regression for the offending declaration; native Gaussian gate still required for full shader compilation and real-asset visibility.

## 0.10.50 — Gaussian visibility and coverage (experimental)

- Accept finite PLY log scales below -16 using the existing compact minimum and warn once with affected vertex count; oversized and non-finite geometry still fail.
- Apply subpixel opacity compensation only to recorded antialiased training; preserve its flag in the existing 32-byte record and XGS1 wire layout.
- Reserve coarse coverage for visible PLY/SOG pages before refining detail, preserve project count caps and prioritize color over shadow-only pages. Native fallback levels extend to one record per page. XGS1 retains four stored levels.
- Frame imported Gaussian asset bounds in editor selection. Add tiny-scale PLY/SOG native pixel gates and codec, admission and framing regressions. Actual user files and physical validation are pending.

## 0.10.49 — Gaussian import compatibility (experimental)

- Accept exact PLY logit opacity endpoints ±Infinity, while rejecting NaN and invalid geometry with the absolute zero-based vertex index. Preserve range and page budgets.
- Support legacy bundled SOG with per-channel quantization ranges and means.shape, plus validated shorter codebooks. Field-specific metadata errors; quantize tiny scales with a warning; preserve ZIP/CRC, image and allocation limits.
- Add endpoint, legacy archive, codebook and server regressions; include legacy SOG in the single native Gaussian gate. No renderer shader changes. Operator assets not available for exact reproduction.

## 0.10.48 — Bounded Gaussian Asset Loading (experimental)

- PLY and SOG use the existing signed range transport in editor and packaged games; ordinary full asset read budgets remain unchanged. Binary splat uploads stream to disk with rollback and header/index validation.
- PLY ranges use bounded reads and global compact partitioning when it fits, otherwise a bounded index of source pages with on-demand LOD reconstruction. Unordered PLY fallback locality is limited; prefer XGS for repeated large scene loading.
- Bundled SOG v2/v3 supports lossless WebP base attributes using native raw ImageDecoder channels, validated ZIP lengths and CRC. Higher SH, special models, blind data and opacity above one are not represented. No dependency, no change to renderer or GPU buffers. SOG full compact working-set budget remains enforced.
- Regression coverage includes >128 MiB range PLY, signed editor transport, archive validation, and native PLY/SOG scene gates. Physical validation of the new loading routes is pending.

## 0.10.47 — Native Gaussian Splatting (experimental)

- Add the Gaussian component, binary PLY DC decoder, 32-byte packed representation, local page LOD and XGS range streaming with bounded demand reads.
- GPU covariance projection, global bitonic sorting and a shared indirect draw; approximate directional relighting, shadow-map reception and threshold depth casting, weighted wind.
- Integrate the editor asset catalog, inspector, worker scene protocol, source and packaged runtime. Add focused tests and a separate Gaussian gate in the single Development report.
- Native physical validation pending. SOG, SPZ, compressed PLY, glTF splats, higher SH, full relighting, Hi-Z and hardware throughput certification are not implemented in this revision.

## 0.10.46 — Primary hierarchy FX icon (editor-only)

- Replace the original Actant icon with FX when either effect component is present. Restore the ordinary icon when the last effect is removed; remove the secondary marker DOM and CSS. Preserve virtual rows, component-change invalidation and the frozen engine. Update regression checks and the laboratory heading.

## 0.10.45 — Hierarchy FX indicator (editor-only)

- Record the passing 0.10.44 physical Development report (19/19, 1019/1019). Keep 0.10.44 as the physically validated core checkpoint.
- Show one FX marker on hierarchy rows containing `particleSystem` or `volumeEffect`, including disabled components. Preserve the existing type icon, virtual rows and component-change invalidation; add product and native DOM regressions. No runtime changes or new dependencies.
- Gaussian splatting is a research proposal only, not a runtime feature of this delivery.

## 0.10.44 — Effects consolidation (candidate)

- Record 0.10.43 native Development: 19/19, 1018/1018, TAA targets and multi-volume pixel gates passed.
- Replace the fixed three-effect allowance with footprint-scaled bounded headroom and one-sample overload admission, restore normal and higher quality as budget permits, prioritize nearer visible effects under pressure, and classify culling before budget rejection. Preserve maximum weighted budgets, packed 96-byte records, shared pipeline and draw ordering.
- Retain existing native close-group oracles and add four-volume pressure coverage; extend product regressions to six full-screen effects, culling and quality restoration. Physical repeat pending. No new dependency, shader, pass or scene limit.

## 0.10.43 — Multi-volume continuity (candidate)

- Record 0.10.42 physical Development: 19/19 blocks, 1017/1017 product tests, eight close views and 1,024-volume instancing passed.
- Fix budget starvation for two or three large visible AVI effects. Admit minimum samples before optional quality upgrades, with a bounded continuity allowance for the first three admitted effects; expose nominal target separately from actual admission budget. Preserve storage limits, 96-byte records, shader and instanced draws.
- Add a failing-before/passing-after product regression and native per-effect pixel comparisons at far/near/far views inside the existing volume audit. Preserve one JSON, 19 blocks, and 15+15 second Development soaks. Physical validation pending.

## 0.10.42 — Close-camera volume continuity (candidate)

- Record 0.10.41 physical Development: 19/19 blocks, 1016/1016 product tests, TAA quality targets met; all 13 AVI presets and 1,024-volume instancing passed.
- Fix premature rejection of AVI when its bounding sphere reaches the near plane. Use a viewport proxy with near-clipped view rays, preserving the 96-byte instance record, shared pipeline and weighted pixel budget. Depth composition remains approximate.
- Add a CPU-side regression and close/inside native raster checks to the existing volume audit; preserve all previous gates, single JSON and 15+15 second Development soaks. Physical validation pending.

## 0.10.41 — Instanced Volume Effects (candidate)

- Record 0.10.40 native Development: 18/19 blocks and 1013/1013 product tests. The explosion preset failed the unchanged pixel-delta oracle; all other AVI presets passed.
- Intersect the expanding explosion ellipsoid before sampling density, rather than sampling a small mask in the full ellipsoid. Preserve the phase envelope, preset schema and sample budgets.
- Pack admitted AVI instances into a shared storage buffer, upload once, and issue an instanced draw per consecutive volume run. Preserve back-to-front composition with alpha emitters using a common depth key; particle emitters retain their existing per-emitter instancing. Reuse bounded scratch, retire replaced/empty buffers through the existing GPU fence, and defer inverse calculation until after admission.
- Distinguish AVI `volumeEffectBytes` from postprocessing `volumeBytes`; expose instance counts and explicit CPU/upload bytes. The existing 10,000-Actant scene and Worker limit is unchanged. No million-Actant residency or low-end performance claim.
- Add three product regressions (10,000 renderer records with GPU doubles, mixed alpha order/storage limits, fence retirement), plus a 1,024-volume native fixture inside the existing 19-block single-action lab. Preserve the Development 15+15 s soaks and existing pixel oracles. Physical validation pending.

## 0.10.40 — Effects System (candidate)

- Separate `particleSystem` from `volumeEffect`; migrate legacy authored `vfx` scene and prefab records, preserving overrides. Existing script component names must be updated.
- Add 13 AVI presets with bounded local-space density integration on one quad, independent admission counters and shared transparency resources. Retain all 15 particle presets.
- Add Effects workspace using the common runtime, orbital camera, live paused Worker transactions, playback controls and Apply to Actant; pause the main viewport and dispose temporary preview on close.
- Add four product tests and a native volume Effects audit to the existing 19-block single-action lab. Development remains 15+15 seconds. No new dependencies. Physical validation, near-camera/depth improvements and low-end/visual quality measurements remain pending.

## 0.10.39 — Consistent Coordinate Controls

- Restore visible, accessible and color-coded vector labels in the Actant and scene inspectors, the 3D cursor and HUD coordinate controls. Share the axis presentation helper; retain existing validation, multi-selection and persistence. Color vectors use RGBA.
- Extend the existing browser inspector and panel audits with axis-label and vector-commit assertions.
- Record 0.10.38 physical Development acceptance; keep its particle component contract unchanged. Shader-based volumetric effects remain a separate design proposal.
- No engine, renderer, shader or dependency changes. Physical Development validation pending.

## 0.10.38 — Authored procedural VFX (candidate)

- Add `vfx` to the scene codec, authoritative Worker descriptor/reconciliation and schema-driven Actant inspector. Presets inherit settings; explicit fields remain overrides.
- 15 procedural presets share existing analytical GPU particles, screen/count/VRAM admission, fog and wind. Fire uses animated procedural noise and additive emission; smoke uses approximate view-dependent directional shading and premultiplied alpha. Emitter-level alpha ordering is approximate; no flipbooks, six-way baked lighting, soft-depth intersections or true fluids yet.
- Add VFX product regressions and a native VFX lab block; Development remains 15+15 seconds in one JSON. Physical and low-end visual/performance validation remain pending.
- 0.10.37 physical Development passed 17/17, 1006/1006 and `qualityTargetsMet: true`.

## 0.10.37 — Stationary temporal reconstruction

- Accumulate actual raster samples with output-footprint weighting in stationary reduced-resolution TAA; keep initial/moving reconstruction and history validation unchanged.
- Preserve history allocation, API, fallback behavior and native image quality thresholds. Add a synthetic CPU sampling regression; native quality acceptance is pending.
- Record 0.10.36 as the stable operator-approved checkpoint. No new VFX runtime, dependencies or editor changes.

## 0.10.36 — Atmosphere maintenance

- Preserve the linked sun and existing procedural cube on haze-only edits and inactive manual settings; rebake only for effective optical or filter-sample changes.
- Remove intermediate RGB arrays from daylight sampling and avoid constructing unused cubemap directions. Keep the optical equations and WGSL unchanged.
- Read atmosphere settings once per scene validation through the existing codec. Reuse effective solar intensity in camera preparation.
- Repair stale bilingual directional-light help assertions; add haze-only source/revision checks to the existing native performance fixture.
- Keep Development at 15 + 15 seconds, all 17 native blocks, existing presets and API. 1005/1005 Node tests passed locally; native verification pending.

## 0.10.35 — Linked daylight atmosphere

- Link the procedural sun to the first active directional light, including linear color/intensity, with stored manual angles as fallback. Preserve independent HDR/LDR/video sources.
- Separate processing quality (existing profiles, bounded update cadence and prefilter sample count) from normal/cinematic/manual visual presets. Preserve legacy authored atmospheres.
- Use existing geometry fog for optional atmospheric haze; share density and anisotropy with volume lighting. Avoid fogging the procedural sky again and suppress duplicate direct solar volume on background-only procedural sky pixels. Weather retains priority.
- Reuse schema-driven controls; hide linked solar angles and inactive independent medium settings. Update English/Spanish help and English documentation.
- Preserve the 17 native gates and Development default; add linked sky, visual preset and medium checks to existing blocks. 1004 Node tests passed; native verification pending.

## 0.10.34 — Development and certification modes

- Default native laboratory Development mode runs both sustained fixtures for 15 seconds each; Certification preserves 300 seconds of presentation and 60 seconds of physics. All other gates remain unchanged. Record mode and requested durations in the single JSON. Require functional progress, simulation continuity and sampled GPU budget; report 30 FPS target separately.
- Place atmosphere alongside background and lighting, explain procedural consumers and directional light independence in both inspectors (English/Spanish). No automatic synchronization, schema or rendering changes.
- Preserve engine sources and project graphics settings. Physical verification pending.

## 0.10.33 — Shared project graphics settings

- Remove the Graphics and performance preferences category and its local quality values. Ignore obsolete stored keys without modifying project files. Interface, tools and camera preferences remain.
- Initialize the editor from the project presentation settings and apply validated project profile, FPS, resolution, scale and adaptive controls in place. Play and export retain the same project settings; automatic sizing and adaptive decisions remain session-specific.
- Preserve the engine and public API; update English documentation and the existing native editor checks. Physics and script timing remain session creation settings.

## 0.10.32 — International documentation and graphics diagnostics

- Record the physically approved 0.10.31 checkpoint (17/17 native blocks, 995/995 product tests). Rewrite the English README and programming manual with current public entry, tested scope, schema-derived field tables and 126-export inventory. Correct the script rate example and clarify deployment and licensing limits.
- Keep all engine JavaScript and WGSL byte-identical. Add a read-only section to the existing editor Performance Diagnostics for temporal history, visibility, bundles, GI/volume and adaptive quality; translate the latest graphics help through the existing English/Spanish catalog. No new project fields, controls or per-frame work.
- Correct stale editor version labels. Add a regression for unavailable versus inactive graphics diagnostics. Physical validation of the updated editor is pending. No npm publication or license change.

## 0.10.31 — Maintenance and clean core

- Preserve the physically approved 0.10.30 (17/17 native gates, 993/993 product tests) and its shader algorithms, editor, public entry and project/scene contracts.
- Share tracked GPU admission (including pending LOD reservations) among LOD commits, GI, volume and temporal history. Remove redundant numeric validators and reuse the existing clamp for ordered limits; remove two unused imports.
- Consolidate optional post-pipeline validation and independent fallback handling. Simplify adaptive quality restoration and retain the frame-sampling array instead of replacing it after every observation.
- Make the existing single-action lab runner readable, keeping all 17 gates in their original order and deriving the report version, scope prefix and filename from one local value. Add two focused regressions for admission boundaries and independent optional pipeline failures.
- No new rendering features, UI, dependencies or broad speculative rewrite. The subsequent supplied physical report passes all 17 native blocks and 995 product tests; competitive quality, target-device certification and exhaustive debt removal are not inferred from regression tests.

## 0.10.30 — Bounded graphics resources and daylight

- Preserve the 0.10.29 MP4 repair and existing native gates. Prefer output-sized temporal history; if it exceeds the budget, reuse the same resolve at internal size when possible. Account for pending LOD reservations; report limited resolution explicitly. No new motion vectors or equivalent-quality claim.
- Store AO occlusion and depth in RG16Float instead of RGBA16Float, retaining both binary16 channels. Recover safely after partial post-target allocation and handle diagnostic readback formats explicitly. Account for reserved LOD memory in optional GI and volume admission.
- Invalidate opaque command bundles when vertex stride changes.
- Optional static single-scattering daylight sky uses the existing procedural cubemap/SH bake, with authored sun direction, turbidity and ground albedo. No per-frame sky integration, dynamic day/night system or change to HDR assets; direct sun is authored independently. Default unchanged.
- Extend the single-action native report with compact AO reference parity, daylight rebake/identity, temporal budget downgrade/upgrade, and one-minute 1,000-body physics soak in addition to the existing five-minute static soak. Physical confirmation pending.
- General per-object velocities, SSR, contact shadows, virtual geometry, competitive comparisons and low-end/mobile physical certification remain open. No new dependencies or advanced PBR.

## 0.10.29 — Native asset checkpoint repair

- Restore the original H.264 MP4 fixture from 0.9.259 (64x32, 2 seconds), omitted from recent source distributions. Preserve WebM and all native video radiance/cadence checks; add fixture-path context to decode errors and a regression for both media containers.
- 0.10.28 physical result: 16/17 native blocks, 986/986 product, eight performance fixtures passed. Sole failure: video environment decode in native asset audit. The missing MP4 is a concrete packaging defect; physical confirmation of the repair remains required.
- Preserve every engine source file byte for byte. No new runtime features or speculative cleanup. 0.10.27 remains the physical rollback checkpoint.

## 0.10.28 — Integrated performance candidate

- Preserve 0.10.27 as the physically verified functional checkpoint (15/15, 980/980). Add opt-in native opaque Render Bundles using the existing draw encoder and resource identity invalidation; incompatible content remains on the ordinary path.
- Extend adaptive post caps for non-manual GI, volume and temporal AA. Use sustained frame pressure and independent CPU evidence when GPU timestamps are unavailable or inadequate. Preserve authored settings and constrained-device startup policy.
- Skip unchanged Hi-Z parameter uploads. Preserve the authoritative clock, shader reconstruction, PBR and public entry exports.
- Integrate eight real project performance fixtures, matched cache/bundle comparisons, 100/500 lights, hybrid lighting, five-minute presentation soak, and historical texture/HDR/environment/static streaming audits into one native report.
- No measured competitor superiority, new general motion vectors, SSR, contact shadows, atmosphere or virtual geometry. No external dependencies or excluded new features. Native qualification pending.

## 0.10.27 — Stable Core consolidation candidate

- Preserve the physically validated 0.10.26 reconstruction shader, quality settings, public exports, build and editor layout. Geometry diagnostic sampling no longer invalidates stationary HDR history: the camera diagnostic flag is not a scene radiance input.
- Remove two per-frame temporary allocations in the temporal post path (disabled spatial-AA object and bound render callback). Preserve independent sharpening.
- Add regression coverage and native checks for history continuity while geometry sampling starts and stops; retain all prior functional and visual quality checks.
- Record the 0.10.26 native 15/15 and product 978/978 result, with qualityTargetsMet=false. Freeze feature development: unresolved native-quality equality, general object motion, low-end/mobile/soak certification and cross-engine performance comparisons remain explicitly outside the functional checkpoint. 0.10.27 requires its own native confirmation.

## 0.10.26 — Temporal Reconstruction & Performance

- Use one HDR resolve for native TAA and reduced-resolution temporal reconstruction directly into canvas-sized history, with jitter-aware samples and conservative camera-motion rejection. No per-object motion vectors; preserve spatial fallback.
- Reuse output histories across internal-scale changes, invalidate content and rebind inputs; no additional reconstruction pass or texture. Output histories cost 16 bytes per output pixel plus 144 bytes, subject to the GPU budget.
- Present resolved HDR without a second spatial upscale; optional sharpen runs at the resolved size. Categorize temporal textures as render targets. Upload the final raster camera uniform once rather than rewriting its jittered prefix.
- Extend the native benchmark with output history admission, explicit quality goals, dense fine geometry and authoritative camera motion. No quality-equivalence or competitor-speed claim without evidence.
- Preserve editor layout, project/scene settings, public exports and PBR.

## 0.10.25 — Core Quality & Temporal Optimization

- Resolve TAA on a stable pixel grid; stationary accumulation uses the same history texel across jitter phases. Moving cameras reproject against the previous stable projection; dynamic-content fallback unchanged.
- Separate history allocation and validity logic, reuse signature buffers, release partially allocated resources even on view creation failure.
- Native audit v2: explicit 2x2 display-space reference, eight image phases, 32 warmup and 64 timing frames, matched spatial controls, suppress unresolved GPU percentage comparisons.
- Consolidate identical clamp helpers; remove repeated v2 scene metadata validation; isolate sky draw responsibility and reuse its existing video binding.
- Build rejects engine-to-application dependencies explicitly; production editor audit covers nested modules. Public entry exports and document compatibility retained. No new effects or PBR changes. Physical quality/performance certification pending.

## 0.10.24 — Clean architecture and core consolidation

- Route editor graphics changes through the public engine API and scene generation counter. Retain scene metadata validation for compatible authored files.
- Share the validated project presentation settings application between game and editor; editor owns only layout and its preference selection.
- Reproject TAA history using the previous submitted jittered projection; invalidate history on movement, reuse allocations for one transient frame, release for sustained movement and disabled/incompatible modes.
- Bundle only modules reachable from public, Worker and explicit resource entries; retain tooling modules in source. Generate missing artifacts at local server startup in either mode.
- No new graphic effects, PBR changes or editor controls. Physical TAA quality remains to be measured.

## 0.10.23 — Scene inspector and statistics cleanup

- Show scene-file metadata first, then rendering; remove the redundant standalone scene name.
- Remove AA and render/output rows and their update logic from viewport statistics. Keep graphics settings and native diagnostic measurements unchanged.
- Verify section order, absence of loose headings and remaining statistics in the native DOM audits.

## 0.10.22 — Project quality and direct scene inspector

- Project Quality is the sole authored resolution scale; reuse the existing game manifest setting and apply it to the editor viewport as a ceiling. Legacy scene scales are accepted and discarded, not copied across unrelated scenes.
- Single-click scene selection opens its settings; inactive scenes load through the existing project flow. Rendering is first; remove the intermediate scene-file inspector and its three actions. Keep the general text workspace and its existing validation.
- Update native panel and graphics checks, and report the HTTP failure when build artifacts are unavailable.

## 0.10.21 — Scene rendering controls

- Persist `rendering.resolutionScale` as a scene ceiling independent of project and editor resolution ceilings; adaptive quality respects the lowest ceiling. Offscreen render targets are unchanged.
- Scene inspector exposes internal scale presets (including half pixel count and half dimensions) and explains spatial versus temporal AA. Existing `rendering.aa.enabled` and `mode` remain authoritative. HUD displays actual render/output dimensions and active AA with fallback reason.
- Native temporal audit adds half-pixel and half-dimension cases. No temporal super-resolution or native-quality equivalence claimed. PBR unchanged.

## 0.10.20 — Temporal AA and Worker lifecycle ownership

- Pause/resume synchronization is owned by the engine session. Guarded visibility recovery uses the public project-game API; editor no longer waits on private Worker fields for that operation.
- Opt-in `rendering.aa.mode: "temporal"` implements eight-phase jitter, linear HDR accumulation, camera reprojection, depth validation and neighborhood clipping. Existing scenes retain spatial AA. Dynamic/deforming/transparent content, overlays, offscreen renders and budget denials fall back to spatial AA; no per-object velocity buffer or temporal super-resolution is claimed.
- Native Lab compares spatial AA with temporal AA at native and 2/3 internal resolution on the same paused scene; reports CPU submit, optional GPU timestamp, fence wall time, tracked bytes and image error against a 2x supersampled reference. Reduced resolution still uses spatial output scaling. No competitor timings are inferred.
- Existing PBR shading and material feature contract remain unchanged. Source distribution excludes generated build, projects, examples, game, screenshots and .gitignore.

## 0.10.19 — Worker visibility recovery

- Wait for the existing exclusive Worker operation when the editor viewport becomes visible; reconcile only the current visible scene under the normal authoring lock. Defer visibility recovery while editing, and keep genuine errors observable.
- Recheck hidden state after each pending transition, preventing overlapping automatic pauses. Exclusive operations now settle after clearing their busy state. No extra timer, Clock or frame loop.
- Local validation: 960/960 Node tests (484 + 476 in two disjoint runs), including three new deterministic visibility regressions; 322 syntax checks; native build generated successfully. Physical monitor switching and WebGPU on Windows pending. Source release excludes build, game, examples, projects, screenshots and .gitignore.

## 0.10.18 — Local HTTP build launch

- Guard the generated editor against direct `file://` execution before the single dynamic engine import; show instructions instead of triggering a CORS failure. Use the existing localhost project service and preserve CSP and Worker isolation.
- `START.bat --build` generates missing outputs via `BUILD.bat`; direct server invocation fails early with instructions if either output is missing. Source ZIP releases omit `build/`; generated files are ignored by Git. Run the build before the full native laboratory.
- Local verification: 957/957 Node tests, 322 syntax checks, direct-file guard exercised with the generated module in a DOM test double; actual HTTP delivery, redirect, exact CSP hash and Worker URL passed. Chromium file and localhost navigation blocked by environment policy; Windows BAT and physical WebGPU pending. AGENTS.md and all src files byte-exact.

## 0.10.17 — Single engine API for editor

- Replace editor imports of engine implementation paths with one shared immutable namespace from `editor/public/engine-api.js`, backed by `src/index.js`. Keep existing engine exports and implementations intact; expose existing shared functions without a dependency cycle.
- Generate the editor HTML with one native namespace import of `xactora.min.js`; eliminate editor access to the build module registry. Add a build guard against direct internal engine imports and regression checks for namespace identity and API parity. Historical standalone audits stay outside the bundled editor.
- Local verification: 957/957 product tests, 322 JavaScript syntax checks, isolated Chromium startup/preferences passed with simulated catalogue. Browser navigation to localhost blocked by environment policy; actual editor server startup and WebGPU remain pending in Windows. No new dependencies, all original src files and AGENTS.md byte-exact.

## 0.10.16 — Native Build System

- Add `BUILD.bat` and dependency-free Node build generator: one ES module engine, one self-contained editor HTML referencing it, same-file Worker entries, original named API and source-preserving compaction.
- Serve the generated editor and engine through the existing localhost service (`START.bat --build`), with the exact inline script CSP hash and no relaxed Worker policy. Source editor, game export and project assets retain their existing contracts.
- Add regression test using the generated files and actual Node Worker threads; add native WebGPU build gate to the same laboratory. No production engine source modifications.
- Local validation: 956/956 Node tests, 320 JavaScript syntax checks, isolated Chromium startup/project catalogue/preferences with simulated local services. Native browser navigation blocked by the execution environment; Windows BAT and physical WebGPU validation remain pending.

## 0.10.15 — Preferences layout

- Full-editor preferences with a left category navigator and a right property list; independent vertical scrolling, fixed dialog actions, one editable property per row.
- Preserve all existing preference keys, validation, immediate commits and local persistence; category navigation only changes presentation. Reuse shared field controls and theme styles.
- Extend the real browser editor-scale audit with category coverage, commits, reset, narrow layout and independent scroll checks. No engine changes.
- Local verification: Node regression 955/955; syntax 317/317; isolated Chromium editor-scale audit 12/12, including independent scroll at 380×190. Native WebGPU lab pending; AGENTS.md and src byte-exact.

## 0.10.14 — Shared toolbar and scalable editor panels

- Reuse the editor toolbar palette, buttons and controls in exported/preview games through one shared stylesheet.
- Put texture previews at the top of the inspector; consolidate asset display modes into one toggle. Remove the Assets root breadcrumb; keep parent navigation. Search the full project assets subtree with path-aware results, stable GUIDs, cancellation and symlink exclusion.
- Share bounded scroll geometry between hierarchy, asset grid/list, scene list and existing virtual lists. Use an 8-million-pixel physical track when logical height exceeds that budget; flatten hierarchy with a depth-bounded traversal and reuse the current hierarchy projection on selection.
- Fit preferences to the editor viewport, move project name beside Help without the scene name, and show FPS/close in the performance panel header; drag from the entire panel except controls.
- Video background: retain at most one decoded frame across seeks and buffering in uncapped mode as well as capped mode when VideoFrame is available. No extra renderer, clock, cube or persistent texture. The actual media must have matching end/start frames for a visually seamless content loop.
- Chromium isolated DOM audit passed on 10,000,000 synthetic hierarchy/assets entries and 500 synthetic scenes (35/44/32/29 maximum mounted nodes in the tested 420×300 panel). This does not increase the 10,000-Actant scene limit, the scene/manifest size limits or certify million-file filesystem performance. A new native scale gate and actual decoder/WebGPU loop gate run in the existing single-action lab.
- Local Node regression: 955/955 in two complete runs; final run 35.39 s, 316 syntax checks. Native physical WebGPU lab pending. AGENTS.md byte-exact; only executable engine file changed is the targeted video producer.

## 0.10.13 — Component inspector

- Restore .259 heading actions: enable/disable, copy, paste and remove. Keep actions available in collapsed sections and show mixed enabled state.
- Restore Add component immediately before Transform; selection alone does not modify the document. Confirm with Add. Use existing clipboard scope and scene validation.
- Product 951/951; focused 7/7; Chromium DOM 15/15 and four heading widths verified using isolated fixtures. Native editor/GPU integration not rerun. All src files and AGENTS.md byte-exact.

## 0.10.12 — Actant creation

- Resolve cursor placement from authored scene transforms, independent of graphical projections. Fix creation under nonvisual roots/groups for primitives, GLB and prefabs; reveal the selected new node by expanding ancestors.
- Use the default pointer on project and statistics drag handles.
- Extend Worker integration and native editor audit to verify structural creation.
- Local product 950/950, focused 18/18 (including the real Worker with GPU doubles), 314 JavaScript syntax checks; both floating panels dragged in Chromium with default cursor. Full WebGPU editor navigation blocked by the browser environment, so the added native audit remains pending. All src files and AGENTS.md byte-exact.

## 0.10.11 — Responsive project browser

- Keep the project list as the flexible scrolling area; retain the header, search and action bar. Fit the dialog to the browser viewport, with compact styles for smaller windows and an accessibility fallback for exceptionally short heights.
- Reuse the existing floating-panel drag behavior for the project browser heading. Clamp the moved dialog when the browser is resized; release the audit fixture observer on cleanup.
- Local regression 950/950, focused 71/71, syntax 312/312. Actual Chromium DOM with deterministic project catalogue: 13/13 checks; separate real pointer drag, six viewport sizes and list-only scroll passed. No changes to engine, server API, project persistence or AGENTS.md. No native GPU rerun required by the UI-only change; physical lab available for operator confirmation.

## 0.10.10 — Project Browser and menu paint order

- Fixed the remaining reference to the removed vertex statistics element that could abort engine initialization in the editor.
- Added a searchable local project catalogue, a project creation form with destination preview, explicit errors and exclusive creation. Windows resolves the real Documents folder; default subfolder: `xactora proyects`. Existing projects are not moved.
- Restore the last successfully opened project/scene using the existing localStorage keys.
- Reordered header after workspace in HTML, positioned grid rows and isolated workspace paint; removed numerical z-index from the main menu.
- Product regression: 950/950 on Linux; focused tests 63/63. Real Chromium DOM with injected catalogue: 9/9 checks and menu/expanded layout passed. HTTP create/list/open passed in temporary Documents. Browser navigation to localhost was blocked by environment policy, so full native editor startup and Windows folder lookup remain unverified locally. Engine and AGENTS.md unchanged.

## 0.10.9 — Compact geometry and expanded viewport

- Display submitted triangles only in the compact overlay; retain full engine geometry counters and native audit assertions. Missing or stale measurements still display a dash.
- Hide the header/menu and footer when the viewport is expanded, deriving visibility directly from the existing expanded state instead of the unused root class. Keep toolbar and restore normal layout on exit.
- Document canvas resolution and DPR tradeoffs without changing the render policy. Operator 0.10.8: 10/10 gates, 946/946 Windows, native Hi-Z 312 → 12 triangles. Local 0.10.9: 947/947 product, 4/4 focal tests, 310 JS syntax checks. Chromium layout attempt timed out; updated layout audit pending native browser execution. All src and AGENTS.md unchanged.

## 0.10.8 — Direct Play and truthful viewport geometry statistics

- Remove the redundant Play confirmation: the explicit user action authorizes project scripts for the existing isolated preview; export authorization and origin isolation remain unchanged.
- Fit fixed editor canvas resolution with the same aspect-preserving layout as the game, including portrait; automatic mode follows panel size without stretching the previous bitmap. No engine changes.
- Replace compact Quality with submitted triangles and vertices from existing asynchronous GPU visibility/LOD counters, sampled every 600 ms while statistics are enabled. Display sample age, Hi-Z state and rejected instances on hover; missing, stale or failed measurements show a dash. Counts are scene mesh submissions, not all render passes or hardware vertex invocations.
- Operator 0.10.7: 9/9 lab gates and 943/943 Windows. Local 0.10.8: product 946/946, new focal tests 3/3, 310 JavaScript syntax. Added browser aspect and native wall-occlusion audit (expected 312 → 12 triangles, not yet physically measured in this release); local Chromium timed out. All 125 src files and AGENTS.md byte-exact.

## 0.10.7 — Background authoring and stable editor controls

- Fix procedural background mode retaining an incompatible environment asset. Mode and asset identity now commit together through the existing scene codec; static and video draft selectors offer compatible assets. Solid mode may retain an environment for shared IBL as before.
- Keep toolbar/menu availability independent of short pending operations: use inert interaction guards without globally fading buttons. Preserve mounted hierarchy rows when their visible metadata is unchanged; update scene-list summaries in place. Restore scene file metadata above the settings inspector.
- Restore .259 hierarchy create/filter buttons, selectable search fields and smart matching, separate grid/detail asset icons, tool ordering and menu icons. Keep the additional 0.10 cursor and Stop controls.
- Debounced viewport-pose-only autosave after navigation, using the visible camera and existing sceneSave metadata operation; explicit scene saves can inspect the authoritative camera. Position and rotation are saved per scene and restored through the existing viewport recipe. No per-frame disk writes and no additional simulation state. Closing during a pending save retains the unsaved-changes warning.
- Operator 0.10.6: 9/9 lab checks, 940/940 Windows tests, native background color edit preserved session. Local product 943/943, focused 18/18, syntax 308/308. Added DOM environment transition checks and native camera pose assertion. Local browser DOM attempt timed out; native/visual confirmation remains pending. All 125 src files and AGENTS.md byte-exact.

## 0.10.6 — Live editor settings and 3D cursor

- Avoid scene reloads for renderer-only scene settings with unchanged environment asset identities, ordinary TRS/enabled edits and compatible Undo/Redo. Validate through the existing scene codec and use its Main-side graphics application with the current session's resolved assets (read-only internal session access). Physics, new asset identities, native models and general component/topology changes still need validated reload. No new engine APIs.
- Skip no-op edits and avoid reloading for material changes that do not affect the current scene or effective render recipe. Preserve inspector scroll and section disclosure state across synchronous refreshes; avoid duplicate success refreshes. The loading indicator for unavoidable reloads is a small non-modal notice, not a full viewport cover. This is not proof that structural reloads never flicker.
- Restore 3D cursor: ordinary editor-only helper, numeric and gizmo movement via the existing paused batch command, persisted editorCursor, parent-relative placement for primitives/models/prefabs, preference visibility. Recover sibling grouping preserving transforms and order, W/E/R/X/P and Ctrl+Y, prevent shortcuts during camera navigation/modal dialogs.
- Physical 0.10.5: all eight checks and 935/935 Windows PASS. Local 0.10.6: 940/940 product, 18/18 focused, 308 JavaScript syntax. Added a native settings/cursor audit; local Chromium GPU initialization failed, so the visual result remains unverified locally. All 125 files in src and AGENTS.md byte-exact.

## 0.10.5 — Editor parity and authoring workflows

- Restore scene/project tree navigation, range selection, context creation, branch copy/paste, viewport frame selection, local/global space, pivot, snap, authored camera view and reset. Camera preview uses the same loader and is static; controllers are disabled in the detached preview recipe.
- Restore fixed viewport resolution, editor CPU/GPU/memory profiler and movable statistics, using existing renderer counters and opt-in capture.
- Recover asset import dialog, drag/drop files and model/prefab placement, linked subasset metadata, raster zoom/pan and validated model/texture replacement with GUID preservation. Replacement preflights the candidate in a temporary shared engine, then commits via the existing server and recreates the active session. Not hot replacement; explicit confirmation and peak-memory caveat.
- Restore v2 scene JSON opening and scene/prefab text save through the common loader with session restoration before disk save. No project scripts run. Managed descriptors remain copy-only.
- Physical 0.10.4: 8/8 lab checks, 929/929 Windows, native material capture and web example pass; no 16-gate or low-end certification.
- Local 0.10.5: 935/935 official full product suite, 18/18 focused, 306 JS syntax checks. New native/DOM checks require physical execution. All 125 files under src (including manual.md) and AGENTS.md are byte-exact.
- Remaining parity limits are documented in docs/EDITOR.md; no new engine API, cache or dependencies.

## 0.10.4 — Editor workspace and engine manual

- Espacio de scripts, preferencias gráficas y cámara, HUD y controles táctiles, actualización de prefabs con selector de Actantes, orden y bloqueo/ocultación visual de jerarquías, selección de clips GLB e información de nodos fuente.
- Previsualización fija bajo demanda de GLB, materiales y KTX2 mediante una instancia temporal de la misma API; confirmación de memoria y cierre obligatorio. No se restaura el preview local antiguo.
- Recuperación ante pérdida de dispositivo, guardado de emergencia y control Stop de Play.
- Manual `src/manual.md` con guía inicial, ejemplos, esquemas e inventario de 59 clases, propiedades declaradas y métodos. Se retira el archivo de documentación histórica redundante; se conserva el changelog disponible.
- Regresión y producto 929/929; sintaxis 305/305; código ejecutable de src sin cambios. Nuevas pruebas de navegador y GPU pendientes.
- No se declara paridad completa con .259: ver `docs/EDITOR.md` para límites de la API actual y de la interfaz.

## 0.10.3 — Editor panels, asset inspection & web documentation

- Búsqueda de jerarquía por nombre, GUID, tags, componentes y scripts; ramas colapsables, iconos y menú contextual.
- Inspector de identidad y tags, metadatos de proyecto/escena, información GLB sin leer BIN, KTX2 de cabecera, imágenes raster y preescucha de audio bajo demanda.
- Selección múltiple de assets, vistas detalladas, referencias, mover/renombrar con GUID preservado, copias de seguridad y recuperación como escena nueva, preferencias de interfaz y snap, exportación con elección de escenas.
- README profesional con logotipo existente, ejemplo web ejecutable, guía de API, técnicas de rendimiento, editor y roadmap. Recupera el historial disponible de .259. Las capturas solicitadas y el archivo anterior a .183 no se recibieron.
- Validación local: 924/924 regresión y producto; 303/303 sintaxis JavaScript; 124/124 archivos del núcleo intactos. Auditoría nativa de los paneles y ejemplo web pendiente.
- Núcleo sin cambios; no se declara paridad de los previews 3D/KTX2, edición nativa avanzada, operaciones estructurales incrementales ni laboratorio histórico de 16 gates.

## 0.10.2 — Inspector y documentación

- Inspector de Actantes guiado por el esquema del motor: campos opcionales, enums, vectores y controles de color, campos dependientes del modo de cámara, valores sugeridos y eliminación de valores fijados.
- Edición común de componentes y transformaciones por eje, copia/pegado de componentes dentro del proyecto, selección de referencias de Actantes y recursos. Transformaciones agrupadas mediante el comando Worker existente.
- Edición de bindings múltiples de scripts y atributos tipados; reutilización del validador de scripts y del codec de componentes. No ejecutar scripts del proyecto en el editor.
- Inspector de materiales: acceso desde referencia de render, restablecimiento de valores sugeridos, relectura tras guardado o error. Se mantiene la fuente `.mat`, los mapas y la reutilización de texturas residentes.
- Pruebas nuevas de inspector de documentos y auditoría DOM integrada en el laboratorio nativo. README, arquitectura y continuidad actualizados. El núcleo de `src/` no cambia en esta entrega.
- Validación local: 920/920 Node en la regresión y producto; 297/297 sintaxis JS; 124/124 archivos `src/` intactos.
- Validación física recibida: 920/920 Windows; DOM 7/7, paridad muestreada 0, edición agrupada, GPU nativa y liberación correctas. Sigue pendiente la certificación integral; la recarga de sesión para cambios estructurales y de componentes permanece. No se declara paridad total de inspector/preview con .259.

## 0.10.1 — Consolidación de editor y núcleo

- Selección múltiple, gizmos de grupo, edición TRS agrupada, biblioteca y jerarquía virtualizadas, miniaturas raster, inspector PBR, prefabs, cubemaps y configuración de runtime.
- Conservación de texturas residentes al modificar parámetros de material sin cambiar mapas. 914 pruebas automatizadas aprobadas.
- Informe físico recibido: 914/914 Windows; runtime GPU 2/2, exposición 2/2, diferencia de muestras gráfica 0, edición agrupada en misma sesión y mismo paso fijo, liberación GPU contabilizada a cero. No equivale a auditoría física histórica completa.

## 0.10.0 — Arquitectura unificada

- Reconstrucción del ciclo del motor con una sola sesión de simulación Worker y Clock autoritativo. Editor y juego llaman al mismo cargador y pipeline de presentación; los sistemas se configuran independientemente.
- Recuperación de interfaz, proyectos, jerarquía, gizmos, scripts, Undo/Redo, Play en otra pestaña y exportación aislada; no existe `startPreview()` ni `editorMode`.
- 481/481 Node; informe físico GPU y paridad de configuración PASS. La referencia 0.9.259 se conserva separada.



---

# Historical releases (0.9.x)

Imported from the complete changelog available in the 0.9.259 ZIP. Historical claims and API names describe those releases, not the current architecture. The separate pre-0.9.183 historical archive is not included in the supplied material. The historical documentation archive is not bundled in 0.10.4; retain earlier ZIPs if needed.

# Xactora Engine 0.9.259 — Shared Presentation Boundary (candidata parcial)

- Frontera de presentación común para datos temporales, callbacks, observación de importaciones, contabilidad de frames, perfil CPU y retiro diferido. Conserva los deltas Worker y la corrección de pantalla negra confirmada en .258.
- Captura de píxeles del laboratorio en la misma tarea de envío del canvas, con los mismos oráculos. No se declara validación física de esta corrección.
- No migra todavía la escena de autoría ni elimina su coordinador. Conserva APIs, edición, carga, compresión y políticas existentes. Continuidad y pendientes (`CONTINUITY_09259.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.258 — Worker Presentation Timing (candidata)

- Completa los deltas temporal y no escalado de la presentación Worker a partir de los tiempos acumulados autoritativos; sólo consume tiempo al enviar una presentación. Conserva el Clock único, cadencia, física, scripts y contratos de transporte.
- Evita introducir NaN en el uniforme de exposición automática; deltas inválidos producen error explícito. Sin cambios en shaders, efectos, escena, calidad, assets, IBL ni apertura en pestaña.
- Pruebas de deltas con GPU rechazada, pausas, pasos y cambio de escena; validación nativa de exposición y píxeles con gameplay activo. Continuidad (`CONTINUITY_09258.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.257 — Browser Tab & Optical Isolation (candidata)

- Play solicita pestaña normal sin característica popup; mantiene aislamiento y navegación síncrona ante el gesto del usuario. El navegador conserva la decisión final sobre pestaña/ventana. Favicon vacío declarado para evitar petición inexistente.
- Diagnóstico gráfico manual en preview: pausa y espera GPU, compara HDR regional y canvas con parámetros authored y composición básica; restaura ajustes, sin persistir datos ni añadir trabajo por frame. `readHDR` admite región validada y conserva contrato completo anterior.
- Auditoría nativa amplía los dos ciclos originales con la combinación bloom, streak, autoexposición, grading, LUT y volumen (según soporte), IBL procedural y fondo sólido con alpha cero. No afirma reproducir el proyecto real ni resolver el negro.
- .256 físico 16/16, Windows 425/425, runtime nativo 2/2 con píxeles y cierre correctos. Continuidad (`CONTINUITY_09257.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.256 — Runtime Evidence Repair (candidata)

- .255 físico FAIL 15/16: fixture empaquetado inválido en dos componentes. Se corrige el documento, no se modifica el validador. Prueba Node del mismo paquete y Worker real con GPU simulada.
- Diagnóstico puntual de cámara/estado de render y geometría en preview; diagnóstico HDR en fixture nativo, sin eliminar la comprobación de píxeles del canvas. Pantalla negra del operador sigue pendiente de reproducción.
- Focalizadas 5/5, sintaxis de cambios PASS; regresión y producto completos no concluidos, GPU nativa pendiente. Continuidad (`CONTINUITY_09256.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.255 — Runtime Consolidation & Code Cleanup (candidata)

- Play independiente, sin iframe, selector, mensajes de control ni duplicación de toolbar. Editor sigue activo. Runtime espera envío real y fence, con timeout y error explícito; no se declara resuelto el canvas negro del operador.
- Editor y juego pasan al importador GLB una fuente seekable; mantiene selección automática de rango/total, fallback legítimo y hash completo de bake. Servidores comparten streaming condicional, sin readFile de archivos ordinarios; copia de preview COW si soportada, snapshot independiente conservado.
- Unified Update Lab agrega runtime empaquetado nativo, píxeles del canvas, script y dos ciclos de cierre dentro de gate functional; mantiene 16 gates históricos. 1267/1267 Node, 424/424 producto Linux, pendiente físico. Ver continuidad.

# Xactora Engine 0.9.254 — Cooperative Viewport Startup & Play Diagnostics (candidata)

- Arranque del renderer con límites de tarea cooperativos, reutilizando trabajo existente; overlay de carga y errores dentro del viewport, sin modificar Clock, Worker ni dependencias de editor.
- Play informa preparación del paquete y espera del juego, evita solicitud duplicada, mantiene origen aislado y captura fallos de import del runtime exportado. Stop y foco conservan contratos.
- Auditoría estática de código activo y pruebas de carga, errores, paquete y controles; 1265/1265 regresión, 422/422 producto, 392/392 sintaxis. No certifica arranque sin tareas largas ni Play WebGPU nativo. Continuidad (`CONTINUITY_09254.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.253 — Scene Inspector Layout

- Inspector de escena: background, lighting y shadows consecutivos como secciones hermanas en Environment; GI, volumetricLighting y lightmapping a continuación, seguidos de fog, weather y wind. Rendering y physics conservan sus grupos.
- Sin cambios de campos, persistencia, API ni código del motor. Prueba DOM Chromium verifica orden y rutas de edición.

# Xactora Engine 0.9.252 — Independent Environment Sources (checkpoint físico aprobado)

- Separación de fuentes, cadencias, residencia y retiro de fondo/IBL en el motor; IBL híbrido estático sin compute SH/GGX periódico ni recursos de filtrado de video.
- `loadBackgroundVideo`, `loadEnvironment(...,{target:'lighting'})`, `setVideoFrameRate`; compatibilidad de las APIs combinadas y migración de frecuencia de escenas .251.
- VideoFrame acotado a una referencia retenida; reutilización de textura externa y bind group hasta nueva muestra. Sin reducción de resolución ni caché persistente. No garantiza reducción de trabajo de decodificación nativa.
- Selector de IBL independiente, fuente compartida o procedural, dos referencias GUID y exportación sin editor. Fallback de fondo estático separado nunca usa por error el cubemap de otro origen.
- Unified Update Lab añade oráculo nativo híbrido y mantiene gates históricos; validación física .252: 16/16, producto Windows 422/422, modo híbrido PASS; certificación low-end/móvil/producto pendiente.

# Xactora Engine 0.9.251 — Dynamic Environment & IBL (candidata)

- Video panorámico SDR MP4/WebM 2:1: decodificación nativa, textura externa efímera, cielo a resolución original y SH/GGX compute WGSL sobre el mismo contrato PBR. Cadencia configurable y coalescing de revisiones, sin recompresión BC6H por frame.
- Mismo Clock, presentación Main y simulación Worker; control de pausa, presupuesto, retiro diferido, restauración por fuente y cierre del decodificador. Probes horneados y lightmaps sensibles al entorno dinámico no se declaran válidos.
- Importación binaria directa a disco, URL autenticada de asset GUID, rangos HTTP y exportación standalone; inspector con tipo video, loop, frecuencia y calidad existentes. Sin segundo asset estático simultáneo ni día/noche procedural nuevo.
- Unified Update: fixture MP4/WebM, comprobación nativa de radiancia, SH/GGX, cadencia y retiro, dentro de nativeTextures; mantiene los 16 gates. Evidencia física pendiente. Continuidad (`CONTINUITY_09251.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.250 — Unified Environment & IBL (checkpoint físico aprobado)

- Motor: `loadEnvironment` para panorámica HDR/PNG/JPEG/WebP o seis caras con nombres canónicos; convierte LDR a lineal, procesa caras secuenciales y reutiliza SH/GGX, BC6H, publicación transaccional y residencia selectiva. Fondo cúbico separado sin nuevo pase ni modificación WGSL.
- Editor/servicio/exportador: lista entornos, crea `.env.json` v1 por GUID, resuelve y verifica dependencias, protege fuentes cargadas contra reemplazo, copia originales sin editor en el juego. Sin nuevas cachés persistentes.
- Laboratorio: casos nativos de formatos, orientación, radiancia, GGX y restauración integrados en nativeTextures; conserva las 16 puertas. Pruebas Node y Chromium de decodificación/autoría; ver evidencia y límites en continuidad (`CONTINUITY_09250.md`, archivo histórico de la rama 0.9).
- Cielo dinámico futuro separado de fuente/derivados; no implementado. AGENTS.md original intacto.

# Xactora Engine 0.9.249 — Regional BC7 & Memory Consolidation (checkpoint físico aprobado)

- Staging de base por bandas alineadas y generación sucesiva de mipmaps. Conserva filtro WGSL, codec, calidad y formatos. Reutiliza scratch y escritor KTX2; acceso posicional sólo con soporte explícito. Comprueba cobertura y evita solapamientos. Mantiene escritor secuencial compatible.
- Sin almacenamiento escribible: conserva sólo el respaldo comprimido necesario para restauración síncrona, sin serialización KTX2 innecesaria. Ajusta admisión de temporales, conserva rollback y publicación transaccional.
- Oráculo 512×516 con GPU simulada: staging −34,73%, pico GPU contabilizado −21,40%, KTX2 y bloques idénticos; cálculo staging 4096² −76,56%, pendiente medir físicamente. Amplía laboratorio único con comparación regional sRGB/normal y restauración sin disco.
- Diagnóstico de ventana Worker sin avance detalla contadores; no modifica condiciones temporales ni afirma causa resuelta. AGENTS.md, referencia .184 y gates intactos. Continuidad (`CONTINUITY_09249.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.248 — GPU Transactional Safety (checkpoint físico aprobado)

- BC7: reutiliza scopes de error por ráfaga síncrona; no mantiene scopes sobre await de disco/raster/map/fence. Valida la subida antes de publicar el handle o agregar ownership. Limpia el candidato y sus reservas en fallo/cancelación/dispose; los errores de compresión preceden al commit KTX2. Conserva un derivado válido ya confirmado si una subida residente posterior falla.
- IBL HDR recuperable: separa preparación/validación de publicación del cubemap; conserva el residente hasta éxito, retira el candidato obsoleto o fallido por fence, conserva estados de solicitud y ruta síncrona no recuperable. Sin retry por frame ante fallo de upload.
- LOD Worker: contador `active` refleja el mapa de trabajos pendientes; corrige diagnóstico/admisión existente.
- Unified Update: amplía el oráculo HDR existente con publicación transaccional y paridad; sin alterar 16 gates ni referencia histórica. Pruebas de fallo inyectado de asignación, subida, cancelación y cierre.
- AGENTS.md intacto; sin dependencias, cachés persistentes nuevas ni reducción de calidad. Continuidad y validación (`CONTINUITY_09248.md`, archivo histórico de la rama 0.9).

Validación automatizada: producto 412/412, focalizadas 141/141, sintaxis 387/387; regresión integral 1253/1254 por una ventana temporal Worker sin avance, aislada PASS en ambas versiones. Sin cambios de umbrales; no regresión íntegramente aprobada ni causa demostrada. Validación física .248: 16/16, producto 412/412, continuidad estricta y paridad BC7 PASS.

# Xactora Engine 0.9.247 — HTTP Range & GPU Safety (checkpoint físico aprobado)

- Entrada GLB seekable por HTTP(S) same-origin con GET de cabecera de 12 B, ETag fuerte, If-Range, URL, rango y longitud verificados; no mezcla representaciones ni reintenta en lectura admitida fallida. Reutiliza 200 y conserva el camino completo si no hay identidad fuerte o el consumidor verifica el hash completo. A/B de clips con servidor real: 12308→5084 B, 8400920→5088 B, definición SHA-256 exacta. Son cuerpos de respuesta y no memoria física ni latencia certificada.
- Geometría: llena directamente el único buffer transferible desde los rangos unidos. Reservas y rollback de importación conservados. Parser compartido rechaza JSON/BIN duplicados aun si el primero es nulo/vacío.
- Scopes GPU por ráfaga síncrona de creación/subida de buffers de malla: validación y OOM, liberación en fallo, sin fence añadido al camino exitoso. Helper compartido con panorama HDR. No cubre todavía todo BC7/IBL, recursos síncronos ni device lost.
- Unified Update: fixture HTTP condicional del servidor local, verificación de clips/rig y propiedad de entrada/transferencia en prueba existente. Sin cambios de gates ni de referencia histórica.
- Base .246 física aprobada; AGENTS.md intacto, sin dependencias ni cachés persistentes nuevas. Continuidad (`CONTINUITY_09247.md`, archivo histórico de la rama 0.9).

Validación automatizada: producto 409/409, focalizadas 128/128, sintaxis 387/387. Primera regresión 1250/1251 por ventana Worker `no-progress`; prueba aislada PASS en ambas versiones; segunda regresión completa con concurrencia 2: 1251/1251. Criterios intactos. Validación física .247: 16/16, producto 409/409, continuidad estricta y A/B PASS; auditorías físicas auxiliares not-admitted.

# Xactora Engine 0.9.246 — Memory & Stability Consolidation (checkpoint físico aprobado)

- GLB runtime y extracción independiente de clips: compilan cada animación usando el constructor existente y liberan TRS crudo tras su último consumidor. Conservan la preparación CPU pública con tracks independientes, los morph tracks y el orden de los clips. Reservas del esqueleto e inverse bind temporales corregidas; el driver del generador se cierra al fallar/cancelarse. Los timestamps ignorados liberan su reserva.
- A/B CPU sintético reproducible, 64 clips × 5 tracks × 2048 claves: pico decoded 25167186→12782306 B (-49,21%), 12582912 B de tracks crudos liberados durante la preparación, clips compilados y definición exactos. No se afirma mejora física ni temporal.
- Worker: contadores explícitos de buffers de timing, base/scratch delta, grillas, assets/poses del último frame, auxiliar compartido y scratch. Sin solicitudes adicionales ni recorrido del mundo por frame. Memory trace y soak exponen los valores; null si no hay medición de Worker. No sumar categorías solapadas ni confundir con heap total.
- Auditoría física: comprueba los tres canales RGB de la restauración HDR/IBL combinada, captura también errores GPU del upload del cubemap, y verifica el inventario explícito delta/full en el mismo oráculo bit a bit. No modifica los 16 gates.
- Prueba del auxiliar físico espera el estado compartido READY/DONE durante arranque y warmup, en vez de una espera fija de 150 ms. Conserva límites de runtime, paridad y criterio de actividad; diagnóstico de intermitencia histórica, no cambio de solver.
- Base .245 físicamente aprobada, AGENTS.md y referencia histórica intactos. Continuidad (`CONTINUITY_09246.md`, archivo histórico de la rama 0.9).

Validación automatizada Linux Node v22.16.0: regresión 1245/1245, producto 403/403, focalizadas finales 93/93, sintaxis 387/387 JS y benchmark .mjs comprobado. Validación física .246: 16/16, producto 403/403, continuidad estricta y A/B PASS.

# Xactora Engine 0.9.245 — GLB Clip and Instance Lifecycle (checkpoint físico aprobado)

- `loadGLBAnimationClips` local usa los rangos inmutables, validación y preparación CPU existentes; URL y bytes conservan lectura completa. Reserva de entrada por rangos y cancelación de cada lectura, sin cambiar el contrato público ni añadir dependencia GPU.
- Último root GLB: libera el import compartido y vacía registros privados, incluyendo rigs, blueprint y retargeting; conserva metadata y listas públicas de objetos destruidos. Clones vivos conservan ownership.
- A/B de lecturas reales de Blob (no RAM física): robot original 12308→5084 B, variante con 8 MiB de BIN no consumido 8400920→5088 B, definición idéntica. Más llamadas de lectura, no se afirma una mejora temporal.
- Unified Update Lab compara definición de clips URL/Blob, exige lecturas parciales y preserva los 16 gates. Base .244 físicamente aprobada. Continuidad (`CONTINUITY_09245.md`, archivo histórico de la rama 0.9).

- Producto 401/401, focalizadas 60/60, sintaxis 387/387. Regresión inicial 1242/1243 (admisión auxiliar física), prueba aislada PASS en .244 y .245; segunda integral 1243/1243 con concurrencia de pruebas 2, sin cambiar oráculos. Causa inicial abierta. Validación física .245 16/16, producto 401/401, continuidad estricta y A/B PASS; definición de clips locales exacta.

# Xactora Engine 0.9.244 — Seekable Animated GLB (checkpoint físico aprobado)

- Extiende el origen local `Blob/File` por rangos a rigs, clips, skin y morph del importador runtime sin bake. Un único algoritmo de preparación de rig y acceso síncrono público preservado. Lee sólo el accessor efectivamente consumido y libera su reserva de origen. HTTP, buffers completos y hash de bake conservados.
- Corrige fallback de partición estática cuando sus buffers se transfirieron antes de fallar; si permanecen intactos, se reutilizan. Recuperación por el mismo decodificador CPU y origen seekable, reserva antigua liberada antes de recuperar.
- A/B robots reales del repositorio, Worker Node y doble GPU: pico de reserva 18188→5880 B y 19700→5880 B, decoded peak igual, geometría y definición simulación exactas, reservas finales cero. Más latencia en fixtures pequeños; no medir FPS ni RAM física a partir de este ensayo.
- Unified Update Lab: fixture morph por Blob con ownership de rangos verificado y las mismas comprobaciones de deformación GPU y continuidad; ruta URL preservada en escalabilidad. 16 gates intactos. Regresión 1241/1241, producto 399/399, focalizadas 143/143. Validación física 16/16, producto 399/399 y continuidad estricta PASS; paridad morph y pose con error cero. Ver continuidad (`CONTINUITY_09244.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.243 — Memory Architecture Consolidation (checkpoint físico aprobado)

- GLB rígido local no horneado: cabecera/JSON y rangos de bufferView bajo demanda; unión compartida con geometría Worker, transferencia de ArrayBuffer propio sin copia JS intermedia; lectura individual de imágenes, liberación de reservas y cancelación. Mismo límite total de archivo. Rutas URL/bytes, clips, skin/morph y hash de bake conservadas.
- Runtime de animación: descartar tracks TRS de importación tras compilar, conservar metadatos y tracks morph activos. API pública de preparación intacta.
- A/B sintético de 33555236 B: reserva entrada 41943812→8388608 B (-80,00%), copia JS de geometría 8388576→0 B, decoded peak igual, SHA-256 exacto y reservas finales cero. No medición de heap físico ni GPU real.
- Base .242 aprobada físicamente 16/16, producto 392/392 y continuidad estricta PASS. .243 producto 396/396, focalizadas 87/87; regresión final 1238/1238. Corrige configuración de prueba temporal (continuity explícito en lugar de default best-effort), añade prueba de políticas separadas y conserva criterios. Corridas previas y límites documentados. Corrida física aprobada 16/16 y 396/396; reserva entrada Krampus 60702300→26585856 B frente a .242. Ver continuidad (`CONTINUITY_09243.md`, archivo histórico de la rama 0.9), pruebas y límites pendientes.

# Xactora Engine 0.9.242 — Global Memory Lifecycle (checkpoint físico aprobado)

- Memoria: ensamblado HTTP de longitud conocida sin acumulación de chunks; 32 MiB fixture, pico lógico 64→32,06 MiB, bytes exactos. GLB libera referencia/reserva del BIN tras el último consumidor; skin sin segundo packed de validación y contabilización de scratch morph.
- BC7 copia directa buffer GPU→textura para bandas alineadas, fallback original y KTX2 readback conservados; fixture GPU simulado 351792 B directos / 1344 B CPU, bytes exactos. Sin nuevos cachés ni requisitos de escritura.
- Diagnóstico de memoria global y observación natural tras liberar GLB (0/1/5/10/30/60 s), una acción y JSON. No cambiar 16 gates. Error Worker temporal más informativo sin cambiar criterio.
- Base .241 física 16/16, producto 367/367, continuidad estricta pass. .242 regresión 1232/1232, producto ampliado 392/392, sintaxis 387 JS. Primera regresión 1231/1232 por operación faltante en doble GPU, corregida con prueba de paridad intacta. Intermitencia Worker no reproducida, causa abierta. Validación física .242: 16/16, 392/392, continuidad estricta PASS; heap natural 142,11→17,72 MiB y copia BC7 directa 67104912 B. Continuidad (`CONTINUITY_09242.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.241 — Shared HDR Reopen (checkpoint físico aprobado)

- Reapertura combinada en el núcleo para panorama e IBL solicitados simultáneamente desde URL o identidad de proyecto; mismo decodificador incremental, rutas individuales conservadas. Cancelación compartida, descarte de resultados tardíos, presupuesto y retiro por fence. No nuevo cache, dependencia ni IO por frame.
- Fixture sintético: dos lecturas a una, scanlines 1024→512, reserva agregada input 589832→327684 B (-44,44%); decoded 5714156→5710060 B (-0,07%); mediana 210,86→208,82 ms (-0,97%, no mejora certificada). IBL/SH exactos y GPU contabilizada igual. Focalizadas 63/63, producto 367/367. Regresión completa 1228/1229, fallo intermitente Worker (aislado PASS ambas versiones); no modificar criterios. Validación física .241 pendiente.
- Nueva comprobación de reapertura combinada dentro de auditoría HDR de Unified Update Lab. AGENTS.md y referencia .184 intactos. Base .240 aprobada 16/16.

Validación y continuidad (`CONTINUITY_09241.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.240 — Exact Selective IBL Bake (checkpoint de desarrollo aprobado)

- El bake incremental de un perfil IBL evalúa los texels fuente necesarios para el remapeo exacto; comparte GGX, coordenadas, cuantización FP16 y mezcla con el camino de cubemap completo. Evita reservar y cocinar el cubemap máximo descartable. Preserva ruta one-shot, SH, panorama nativo y BC6H/FP16.
- Comparación sintética (tres corridas por versión): preparación inicial 699,51→413,58 ms (-40,88%); reconstrucción 569,73→161,13 ms (-71,72%); reservas decoded 6693100→5906668 B inicial y 6295552→5312512 B en reconstrucción. Datos IBL/SH exactos, GPU contabilizada y residencia CPU final iguales. No certificación física de estas mejoras.
- Base .239 física 16/16, continuidad estricta PASS, producto 363/363, residencia recuperable 0 B de derivados tras upload real. Candidata .240: 364/364 producto, 1226/1226 regresión en primera ejecución, focalizadas 60/60, sintaxis 386/386. Se extiende auditoría HDR existente con filas, tiempo de prefiltrado y reserva decoded; sin alterar gates. Identidad A/B actualizada, .184 y AGENTS.md intactos.
- No se modifica Clock, Worker, física, editor funcional, formatos, dependencias, caché persistente ni contrato síncrono setHDR. Coordinación de reaperturas simultáneas y errores asíncronos de GPU siguen pendientes. Validación física .240: 16/16, continuidad estricta PASS y producto 364/364; bake selectivo y residencia HDR PASS.

Validación y continuidad (`CONTINUITY_09240.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.239 — On-Demand IBL Residency (candidata)

- Perfil IBL recuperable único por carga, reconstrucción asíncrona por origen y liberación CPU tras upload. Preserva el cubemap activo, cancela solicitudes obsoletas, evita relecturas estables y retira GPU por fence; historial conserva identidad y metadatos.
- `setHDR` síncrono con floats no recuperables permanece compatible; el núcleo comparte los algoritmos existentes. Sin nueva caché persistente, escritura obligatoria, dependencias ni cambios temporales/Worker.
- Fixture BC6H: preparados 175488→32928 B (-81.24%); residentes 175488→0 B (-100% de derivados), GPU y pico temporal inicial iguales. Hash exacto de perfiles 64/32 y SH. Cambio de calidad requiere reapertura; no es mejora de FPS certificada.
- Base física .238: 16/16, continuidad estricta y producto 356/356. Candidata .239: producto 363/363, focalizadas 59/59, sintaxis 386 JS y benchmark MJS, regresión 1225/1225 en repetición (primera 1224/1225 por intermitencia Worker conocida; aislada PASS en ambas versiones). Audit físico HDR existente ampliado sin modificar puertas ni acción/JSON únicos. Referencia .184 y AGENTS.md intactos. Pendiente validación física .239.

Validación, mediciones y límites (`CONTINUITY_09239.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.238 — HDR Working Set Consolidation (candidata)

- Cola BC6H compartida sin cambios de bytes por perfil; reservas de entrada, bandas, acumulación y rejilla se liberan al dejar de tener consumidores.
- Transición de ownership común `setHDR`/`loadHDR`/proyecto/procedural; se preserva el contrato síncrono y los floats prestados. Diagnóstico separado del buffer fuente. No se añade caché ni dependencias.
- Paridad SHA-256 de perfiles y SH en fixture no uniforme; 480 B menos de IBL retenido y 6.15% menos pico decoded reservado. No se elimina el resto de variantes porque soportan cambios inmediatos.
- Producto 356/356, focalizadas 52/52, sintaxis 386 JS, regresión completa 1218/1218 en repetición; primera 1217/1218 con fallo temporal Worker, aislado PASS en ambas versiones. Unified Update conserva gates y añade diagnóstico de cola compartida al audit HDR. Identidad A/B candidata regenerada, referencia .184 y AGENTS.md intactos. Pendiente corrida física .238.

Validación y límites (`CONTINUITY_09238.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.237 — Selective HDR Residency (candidata)

- Carga IBL-only sin panorama GPU y retiro diferido de fondos recuperables ocultos o sustituidos. Reactivación desde el origen por identidad/URL, sin rebake SH/GGX, sin I/O por frame ni caché nueva.
- Un único cargador por bandas con selección de panorama/IBL; las peticiones reemplazadas se cancelan y no publican texturas obsoletas. Fallback IBL mientras se recarga; errores observables sin reintentos continuos. Se preserva la propiedad de entradas no recuperables.
- Extiende la auditoría física HDR de Unified Update y añade cuatro pruebas de producto. Producto 354/354, focalizadas 50/50, sintaxis 386 JS. Identidad A/B de candidata actualizada; referencia histórica y AGENTS.md intactos.
- Medición aislada del HDR de 8K con GPU simulada: panorama omitido libera 32 MiB contabilizados; no se retienen reservas temporales al terminar. No se cambia la API síncrona setHDR ni se elimina el conjunto de variantes IBL de CPU. Pendiente validación WebGPU física, visual y regresión integral.

Validación y límites (`CONTINUITY_09237.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.236 — A/B Audit Identity Recovery (candidata)

- Corrige la identidad candidata A/B que todavía apuntaba a 0.9.234. Incluye las dos nuevas dependencias transitivas HDR; referencia histórica 0.9.184 intacta.
- Incorpora la comprobación A/B al conjunto fijo de producto y valida el hash de todo src/ para evitar nuevas entregas con inventario desactualizado.
- Núcleo intacto byte por byte. No se cambian criterios de checkpoint, tolerancias, formatos persistentes ni cachés. No se añaden funcionalidades gráficas.
- Producto 350/350, focalizadas 8/8, paridad A/B en Worker Node en ambos órdenes. Nueva corrida física pendiente.

Validación y límites (`CONTINUITY_09236.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.235 — Native HDR Compression (candidata)

- Compresión nativa BC6H mode 11 (JavaScript puro, sin dependencias) de panoramas HDR con dimensiones alineadas y soporte BC; lectura RGBE incremental, bloques cooperativos y upload acotado. No se escribe un derivado a disco.
- Cubemaps IBL BC6H con mips incluyendo colas 2×2 y 1×1, variantes de calidad preparadas una vez en memoria y sin retención de la cadena FP16 en el camino BC. SH no se comprime. El fondo visible usa filtrado lineal nativo.
- Cielo HDR nativo sin IBL activo: sólo permanece el cubemap mínimo de fallback. Fondo referenciado por IBL aunque no sea visible: residencia selectiva completa pendiente (cambios síncronos desde scripts/Worker).
- `EnvironmentManager.loadHDR` comparte el flujo incremental, cancela solicitudes reemplazadas y retira recursos propios. `setHDR` síncrono sigue siendo el camino original.
- Pruebas de compresión, fallback, liberación y perfiles, auditoría de muestreo GPU nativo dentro de Unified Update Lab y estadísticas de formato y bytes CPU del IBL.
- Sin modificación de caché BC7 existente, ASTC HDR, EXR, cubemap de seis caras ni devicePixelRatio. Sin certificación WebGPU física en el entorno de desarrollo.

Validación y límites (`CONTINUITY_09235.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.234 — Native HDR Background & CSS Compatibility (candidata)

Base preservada 0.9.233, SHA-256 `a2e53c8cf051995d7cd4911b9ef68cddddfa244dabcd4a737c2a9868c2d80cbc`. Informe del operador 0.9.233 complete PASS, checkpoint 16/16 y producto 341/341. No equivale a certificación móvil. AGENTS.md intacto SHA-256 `b847db7635609638f941662ecd6a2ac319d99286ebfe87aa6955b29daed1310b`.

- Fondo HDR nativo de proyectos y juegos publicados: se conserva la textura equirectangular original en RGBE (`rgba8uint`, 4 bytes por píxel) y se interpola radiancia decodificada en WGSL. La salida HDR del renderer sigue limitada a FP16. El IBL sigue calculando SH y GGX independientemente; perfiles de iluminación 32/64/128 no reducen el fondo. No se modifica el archivo fuente ni se añade una copia Float32 de la imagen completa al heap. La ruta directa `setHDR/loadHDR` no recibe esta mejora en esta versión.
- Carga por scanlines y bandas de hasta 256 KiB. Admisión por límite de dimensión de dispositivo y presupuesto total contabilizado existente (incluye LOD pendiente). Si no cabe, se conserva el fondo anterior derivado del IBL y se informa `tracked-budget`/`device-limit` en Inspector, consola y estadísticas. Es un fallback explícito, no un downscale del asset. Un error de GPU durante la carga sigue siendo un fallo. Propiedad `environmentBackground` en estadísticas. Retiro de textura al liberar asset tras fence de cola. El HDR referenciado puede quedar residente aunque el fondo sea sólido, para soportar cambio de configuración desde scripts/undo; reevaluación de admisión automática y liberación más fina pendientes. Cuota global es orientativa, no VRAM física. La textura fallback de 1 píxel ocupa 4 bytes. No se modificó devicePixelRatio.
- CSS editor, switch, laboratorio y presentación de juego: prefijos de appearance/user-select donde aplican; fallbacks vh, inset físico, word-wrap, tamaño fuente, subgrid, container query, focus y textura de transparencia. Estados de expansión, juego, script e inline label no requieren :has para esas reglas. Se conservan temas, FUI y CSS moderno; algunos selectores y APIs modernos siguen siendo necesarios. Objetivo visual razonable 2020+ con degradación, objetivo interfaz moderna 2024+ sujeto a capacidades. IE/EdgeHTML/Opera Presto no son plataformas del motor. Sólo Chromium probado; no certificación Firefox/Safari/Opera/Samsung ni versiones antiguas. Sin nuevas dependencias.
- EXR y ensamblado de seis caras no implementados. Propuesta futura: herramienta de autoría, no una dependencia del editor en el núcleo; usar la orientación +X derecha/+Y arriba/+Z delante, validar caras cuadradas de igual resolución, conversión sRGB→lineal si LDR y prefilter automático existente. No inventar radiancia HDR desde LDR. 

Validación y límites (`CONTINUITY_09234.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.233 — Engine Independence & Configuration Cleanup (candidata)

- Retira las enumeraciones visuales de FPS y resolución de los contratos nativos; proyecto acepta FPS personalizados. Se conserva la política de intervalos del paquete y se acota por separado el objetivo del controlador adaptativo.
- Metadatos semánticos de configuración y presentación a cargo del editor; evita normalizaciones repetidas de configuraciones ya validadas. Conserva la aplicación de escena en runtime y el canal Worker existente.
- Auditoría física de distribución sin carpeta editor en Node, con GPU simulada: 102/102 pruebas de subsistemas más fixture de Engine y Worker. Focalizadas 35/35; Inspector Chromium PASS; sintaxis 384 JS. Regresión/producto completos y WebGPU físico pendientes. Continuidad (`CONTINUITY_09233.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.232 — Configuration Architecture Refactor (candidata)

- Composición de contratos de escena y proyecto desde Clock, política de recursos, calidad adaptativa, entorno, niebla, viento, sombras, postprocesamiento, volumétricas, física y lightmapping. Descriptores inmutables compartidos.
- Elimina `src/core/runtime-settings.js`; `src/assets/project-settings.js` consolida configuración y validación. `gameSettings` conserva su export público en `project-game.js`. El editor y la exportación consumen el mismo contrato; se mantienen separadas las preferencias del viewport y los valores del proyecto.
- Corrige acceso a módulos gráficos opcionales no inicializados durante la adaptación. No cambia el Clock ni los algoritmos de física, IBL, GI, sombras o volumétricas.
- Producto 340/340, regresión 1204/1205 (fallo intermitente Worker, posterior prueba individual PASS; sin alterar el criterio), sintaxis 383/383, Inspector Chromium PASS. Sin certificación física WebGPU. Continuidad (`CONTINUITY_09232.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.231 — Play Focus Delegation (candidata)

- Elimina el intento de foco autónomo del canvas durante Play integrado. El editor conserva la delegación explícita tras recibir playing; el hijo verifica foco del documento y el mensaje del host. No se amplían permisos ni se modifica Input.
- Prueba de navegador del controlador exportado ampliada para arranque, pausa, reanudación, foco delegado y origen incorrecto. Chromium 144, fixture de mismo origen; política cross-origin de Chromium reciente pendiente de prueba física. Continuidad (`CONTINUITY_09231.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.230 — Project Settings, Shadows & Volumetric Lighting (candidata)

- Configuración del proyecto persistente en .xac: FPS, física/scripts, perfil, resolución, escala mínima, adaptación por sistema. Play y exportación comparten contrato; preferencias Viewport independientes.
- Inspector de escena reorganizado con lighting, sombras y volumétricas; se conservan los efectos post. Sombras con seis presets, límites de atlas y vistas, filtrado, caché y culling existentes. Se normaliza el antiguo booleano rendering.shadows.
- Iluminación volumétrica experimental a resolución reducida, profundidad y shadow atlas compartidos, 8/16/32 pasos, participación por light, liberación de recursos al desactivar. In-scattering aditivo, no un medio volumétrico físico completo. Desactivada por defecto.
- Calidad solicitada y resolución efectiva visibles; sin nuevas dependencias. Producto 338/338, focalizadas 83/83 y verificación posterior 50/50 (suites solapadas), sintaxis 382 JS, Inspector Chromium PASS. Regresión integral y WGSL/WebGPU físico pendientes. Continuidad (`CONTINUITY_09230.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.229 — GI Diagnostics & Post Effects (candidata)

- Inspector rendering: streak, flare, vignette, autoExposure, grading, lut, aa, sharpen; activación, presets, parámetros manuales y persistencia desde el contrato existente. Bloom manual admite modo classic/physical. LUT permite looks nativos, intensidad y resolución; importación .cube como asset de escena pendiente.
- GI SSGI: atenuación lineal, filtrado bilateral con normalización acotada, intensidad 0–4 (default nuevo 1), diagnóstico del aporte aislado en espacio lineal convertido para pantalla. Preserva intensidad explícita de escenas anteriores. Sin pases, muestras ni targets GI nuevos.
- Continuidad (`CONTINUITY_09229.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.228 — Lighting Profiles & Experimental GI (candidata)

- IBL HDR: presets comunes, cubemap especular 32/64/128, prefiltrado GGX cooperativo con kernel por nivel y selección de derivados preservando la escala de rugosidad. No se modifica el HDR original.
- Horizon AO: selector horizon/ssao, perfiles low/medium/high, direcciones uniformes, eliminación de taps repetidos y reconstrucción de normales compartida. La composición aún aplica AO al HDR total.
- GI difusa experimental de espacio de pantalla: un rebote aproximado a partir de HDR y profundidad actuales; 4/8/16 muestras, cuarto/cuarto/mitad de resolución lineal, sin realimentación temporal ni geometría extra. Desactivada por defecto; presupuesto y liberación de target, diagnóstico de errores, render graph integrado.
- Inspector de escena con los seis perfiles y parámetros manuales, icono globalIllumination. Contratos persistentes, versión de auditoría y manifiesto candidato sincronizados.
- 69/69 pruebas focalizadas, producto 335/335, Inspector Chromium PASS. No se realizó regresión integral ni ejecución WebGPU física; navegación de compilación WGSL bloqueada por política del entorno. Continuidad (`CONTINUITY_09228.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.227 — Unified Quality Profiles (candidata)

- Perfiles canónicos con herencia global y auto en postprocesamiento y clima; selector de perfil general en preferencias y Play/export.
- Calidad meteorológica independiente: presupuesto de precipitación y detalle de nubes; controles manuales persistentes.
- Iconos CSS en las nueve secciones de escena; AO y bloom con perfiles y controles manuales.
- Producto 334/334, sintaxis 380 JS, pruebas específicas y Chromium PASS. Regresión integral incompleta con fallo temporal Worker observado. Sin certificación física. Continuidad (`CONTINUITY_09227.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.226 — Environment Fixes (candidata)

- Selección HDR atómica en el Inspector de escena: seleccionar el modo no persiste una escena inválida; la elección de asset confirma el cambio.
- Lectura HTTP incremental de HDR de proyecto en editor y juego; comparte parser RGBE existente y prepara cubemap/SH desde una rejilla angular temporal acotada de hasta 512×256. Se conserva el original, el límite de archivo de 256 MiB y los presupuestos de memoria existentes. No se incorpora todavía un skybox de alta resolución.
- Campos de color declarados en el esquema y control sRGB compartido con componentes; valores persistidos lineales, preservación de HDR/alfa no modificados.
- Producto 333/333, sintaxis 380 JS, pruebas específicas de HDR y Chromium PASS. Regresión integral 1190/1191; prueba temporal de Worker PASS aislada sin cambiar tolerancias. Sin WebGPU físico. Continuidad (`CONTINUITY_09226.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.225 — FUI Motion (candidata)

- Microinteracciones CSS con tokens de duración y curva, realimentación de hover/foco/selección y pulsación, giro del indicador de componentes, desplazamiento del switch y aparición breve de menús/diálogos. Se conserva el layout y los temas; sin animación de viewport, glow, filtros, tamaños ni bucles adicionales. Respeta `prefers-reduced-motion` y forced colors.
- Chromium: comparación geométrica .224/.225 en tres temas, cero animaciones en reposo en fixture, accesibilidad, layout de assets y virtualización 10.000/10.000 PASS. Node focalizado 151/151, producto 331/331 y sintaxis 380 JS. Sin repetir suite Node integral ni certificación física WebGPU. Continuidad (`CONTINUITY_09225.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.224 — Scene Environment Architecture (candidata)

- Configuración global de escena con esquema, defaults, validación, Inspector, historial, guardado y exportación. Ambient deja de ser tipo de light. Fondo e IBL independientes; importación HDR registrada por GUID, presupuesto de decodificación y recurso derivado compartido.
- Gravedad autoritativa en Worker; cambios explícitos de settings enviados en el intercambio existente sólo por revisión. API `SceneManager.settings` y `configureSettings`; no incorpora carga HDR dinámica en Worker.
- Ajusta fixtures y dependencias de baking al nuevo contrato. Actualiza inventario de API y manifiesto candidato A/B; referencia histórica intacta. No se modifican gates temporales.
- Node 1188/1189, fallo temporal de sesión Worker PASS aislado; producto 331/331; seis pruebas nuevas PASS; sintaxis 380 JS. Prueba DOM bloqueada por política del navegador del entorno; sin certificación física. Continuidad (`CONTINUITY_09224.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.223 — Independent Selection Contexts (candidata)

- Actualización documental del 11/12/2026: AGENTS.md aportado por el operador incorporado byte por byte; retirada de docs/CODING_RULES.md por obsoleto. Sin cambios de código, versión de runtime ni criterios de certificación.

- Desacopla selección de escena, assets y contexto del Inspector. Conserva selección múltiple, resaltado, gizmos y navegación a referencias; limpiar un panel no borra el otro. Protege atajos de mutación de Actantes en Assets. Sin cambios en núcleo ni formatos.
- DOM focalizado, referencias y virtualización PASS; producto 325/325, sintaxis 377 JS; regresión general 1182/1183 con prueba temporal Worker aprobada en ejecución aislada. Continuidad (`CONTINUITY_09223.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.222 — Play Focus & Asset Navigation (candidata)

- Play y Resume transfieren el foco al iframe y al canvas del juego al confirmar el estado playing, sin listeners globales ni cambios en Input; la activación de audio conserva la política del navegador. El Inspector muestra defaults heredados sin materializarlos en escena y conserva reset, validación, selección múltiple y Undo/Redo. Clic en miniatura/nombre de mesh/material inspecciona el recurso; carpeta independiente selecciona GLB, mallas residentes o materiales. Los recursos internos siguen de sólo lectura. Sin modificaciones en `src/`, formatos, dependencias ni gates.
- Pruebas Node 1183/1183, producto 325/325, sintaxis 377 JS; pruebas DOM focalizadas y controlador de juego con Input real y runtime simulado. Continuidad (`CONTINUITY_09222.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.221 — Schema-Driven Inspector (candidata)

- Carpetas de mesh/material separadas y alineadas arriba; selector color y vector numérico en una misma fila. Conserva caché, picker y representación de referencias del editor.
- Cabecera con enabled, copiar, pegar compatible y papelera. Portapapeles existente por proyecto, selección múltiple para pegar, validación e historial, icono alternativo en Añadir componente cuando falta el tipo.
- Elimina alias de propiedades y modos; campos de componentes consumen claves del codec. Materiales generados desde el contrato `materialFieldSchema` compartido con validación y persistencia; conserva mapas, HDR, workflow, procedencia y GUID. Sólo se guardan los campos modificados. Continuidad (`CONTINUITY_09221.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.220 — Inspector & Component Consistency (candidata)

- Unifica la alineación de etiquetas/controles de Inspector y ajustes; centra verticalmente las carpetas respecto a las miniaturas, conserva el flujo de referencia y adapta vectores y referencias al ancho disponible. Actante y Añadir componente son secciones permanentes adyacentes; selector inerte cuando no quedan componentes disponibles.
- Habilita interruptor en la cabecera de los once tipos de autoría, incluso plegados; utiliza `setComponentEnabled` con validación del codec, selección común, historial y guardado existente. No crea un flag paralelo. Mantiene restricciones físicas y protección de internals nativos.
- Elimina `componentLabel` y muestra claves canónicas en Inspector, selector, búsqueda y creación de componentes. Conserva `character` como identidad vigente y elimina consulta redundante `characterController` de movilidad. Ajusta diagnóstico físico a nombres canónicos; sin cambios de esquema, solver, protocolo Worker, dependencias o WGSL. Continuidad (`CONTINUITY_09220.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.219 — Compact Render Inspector (candidata)

- Mueve Quitar componente a la cabecera con papelera SVG existente, acción accesible, incluso plegado; conserva el commit de historial y bloqueo.
- Mesh y Material muestran miniatura/nombre y accesos compactos a pickers existentes. Mesh conserva selector de mallas residentes y carpeta para GLB. Material usa carpeta integrada. Selección múltiple distingue valores y muestra sus referencias; grupos de un mismo GLB muestran resumen de materiales registrados sin editar hijos nativos.
- Reutiliza cache de biblioteca, cola y renderer de preview: petición visible por IntersectionObserver, descriptor de una sola primitiva cuando coincide exactamente, captura de recurso residente para primitivas múltiples y builtins; no se almacena binario adicional. Consulta acotada de nombres por ID en servicio local. `src/`, formatos, puertas y presupuestos intactos. Continuidad (`CONTINUITY_09219.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.218 — Editor Inline Properties (candidata)

- Reemplaza el botón de creación de valores opcionales por controles directos. Estados sin fijar, fijado y bloqueado, con reset visible sólo al fijar, validación, borrado real de campos opcionales y conservación de referencias vacías. Las propiedades de Camera Controller no aplicables quedan visibles y bloqueadas con motivo. Se conserva el menú contextual de valor sugerido para no confundir sugerencia con ausencia.
- Centraliza la presentación en `editor/public/fields.js` y tokens de `style.css`, conserva el codec y las transacciones, añade cobertura de DOM, selección múltiple, ausencia en disco y Undo/Redo. Los selectores de assets obligatorios y acciones de creación conservan su contrato.
- Núcleo y referencia .184 intactos; manifest A/B candidato .218 con inventario idéntico. Corrección de la expectativa de versión del test de descarga product-only a partir de `package.json`. Sin cambios de gates ni certificación física nueva. Continuidad (`CONTINUITY_09218.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.217 — Code Quality & Clean Refactor (candidata)

- Base .216 física Low-End 15/16 y 16/16, una aprobación consecutiva; no certificación heredada. Refactorización de constantes, hints, calidad, preparación y upload BC7, sleeping y paso de personajes. Los contratos OR/AND y límites de admisión conservan exactamente valores. No cambia solver ni gate; no nuevos módulos/Workers/dependencias.
- A/B de estado exacto con .216 en dos órdenes; 40320 ticks de Clock, 16000 frames de calidad, 240 pasos con sleeping; evaluación de ambos JSON físicos idéntica. Tiempos mixtos, GPU física pendiente. 1178/1178 regresión, 320/320 producto, 377 JS. Objetivo de longitud/anidamiento no cumplido globalmente; no lint formal. Continuidad (`CONTINUITY_09217.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.216 — Low-End Import Latency (candidata)

- .215 Low-End 15/16, único fallo importTiming; rAF frío 266.59 ms, slice 36.49 ms, RGBA 33.325 ms. Subida BC7 directa y paridad de GPU residente PASS.
- Límite RGBA por llamada 128 KiB en equipo limitado; scratch/cola, resolución y persistencia intactos. Muestreo frío 250 ms; correlación fuera de callback rAF; cesiones de tarea antes de apertura y primera banda, telemetría de apertura separada. No decode progresivo nativo ni promesa de latencia.
- A/B de bytes exactos, 36→64 llamadas, 32 fences iguales. 1177/1177, 320/320 producto, 45/45 focalizadas, 377 JS. Sin nuevos Workers, dependencias, gates ni presupuestos; GPU física pendiente. Continuidad (`CONTINUITY_09216.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.215 — BC7 Cold Import (candidata)

- .214 física Low-End 15/16, best-effort 39.60 envíos/s, soak y functional PASS; rAF frío 283.32 ms y espera GPU textureDiskFence 259.565 ms; slice 5.35 ms. No causa única demostrada.
- Subida BC7 desde la misma banda mapeada del encoder y persistencia incremental <=128 KiB con cesión normal entre fragmentos. Evita relecturas/fences en frío si hay margen GPU; fallback previo, commit e índice validados antes de publicar. Sin nueva cola/Workers/dependencias, límites, formato, shaders o física. Pico temporal puede aumentar una textura BC7, dentro de cap existente.
- Oráculo no uniforme 353136 B exactos: 0 vs 10 relecturas/fences directo vs fallback; cancelación y fallos liberan recursos. Auditoría nativa conserva bytes KTX2 y compara residentes; pendiente hardware. 1174/1174, producto 320/320, 99/99 focalizadas, 377 JS. Continuidad (`CONTINUITY_09215.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.214 — Low-End Certification Alignment (candidata)

- Base .213 Low-End: best effort PASS (36.80 envíos/s, 16.63 ms deuda observada, cero recovery skips; 3.179 s descartados en ventana optimizada); checkpoint 12/16, producto 320/320. Selección del gate de simulación por política explícita y revalidación de dos ventanas; continuidad estricta separada.
- Soak: restaurar tamaño real de render targets a escala authored antes de inventario inicial y fence; no filtrar recursos ni relajar igualdad. Diferencia previa 6,981,696 B de render targets por .55→1.
- LoAF: capturar buffer nativo después del tramo medido, mantener rAF y umbrales. Sin cambios de física, Clock, calidad, dependencias, Workers ni texturas. GPU física pendiente. Continuidad (`CONTINUITY_09214.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.213 — Ceiling-Only / Best-Effort Runtime (candidata)

- Nuevo contrato de runtime por defecto en Engine y exportación, mismo Clock con fixedHz independiente. Hasta dos pasos por tick, descarte explícito de exceso, sólo fase fraccional; no saltos visuales para perseguir deuda. Conserva modo continuity para referencia histórica.
- Admisión auxiliar desde seis hilos, sin nuevas dependencias ni Workers. Sleeping implícito conservador sobre soporte estático único, opt-out y reactivación. Dirty matrices y codec lossless existentes se conservan; sin dt*2 por distancia ni migración de almacenamiento de Transform.
- Metadatos CPU mean/P95 del Worker, calidad gráfica adaptativa relativa 1/.75/.55, distancia de sombras, LOD y 180 frames de margen para mejorar calidad. No es una garantía de FPS.
- Auditoría independiente best-effort (5000 Actantes activos y elegibles para sleep, 10 s cada uno), con deuda, descarte, cadencia GPU y telemetría; los 16 gates históricos no se rebajan. Evidencia CPU real local de sleeping y límite de deuda, latencia P95 mixta; GPU nativa pendiente. Continuidad (`CONTINUITY_09213.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.212 — Physics Debt Recovery (candidata)

- .211 baja 15/16, alta 16/16; única puerta fallida simulationContinuity en baja. Importación aprobada.
- Reducir temporalmente capturas visuales bajo deuda, conservar intercambio de control y recuperar cadencia normal; tarea de catch-up en mismo Worker con cancelación, sin segundo Clock ni cambio de solver.
- Liberar antes auxiliar de movimiento rechazado sin consumidor de contactos. Diagnóstico de deuda, presupuesto y skips en JSON único. Sin modificar gates.
- A/B CPU real Worker con afinidad a una CPU lógica: menor deuda de calentamiento en ambos órdenes, ambas versiones recuperan ~60 Hz; no prueba física N5030. Experimento de integración descartado por P95 mixto.
- 1166/1166 en una ejecución, producto 320/320, focalizadas 69/69, 376 JS. AGENTS y .184 intactos. Validación física .212 pendiente. Continuidad (`CONTINUITY_09212.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.211 — Certification Integrity (candidata)

- .210 física gama alta 16/16, producto 320/320, soak 300.010345 s, frame abandonado y recreación aislada HDR exactos.
- Corregir agregación funcional: recuperación nativa obligatoria, estados auxiliares explícitos, publicar resultado sólo después de restaurar el laboratorio; errores conservados. Seis falsos positivos reproducidos, PASS original preservado; GLB ausente sigue incompleto para checkpoint.
- 1163/1163 en cinco lotes disjuntos, producto 320/320, focalizadas 27/27, sintaxis 376 JS. Núcleo, AGENTS y referencia .184 idénticos. No cambios de rendimiento, gates numéricos ni presupuesto.
- Medir misma candidata en tres gamas; .205 Low-End 14/16, media no certificada, .206–.210 alta 16/16. Continuidad (`CONTINUITY_09211.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.210 — Render Cache Submission Safety (candidata)

- .209 física gama alta 16/16, luces locales HDR exactas, producto 320/320, recreación de dispositivo aislado PASS.
- Invalidar resultados de sombras, Hi-Z y clusters antes de codificar cambios; confirmar validez sólo tras retorno de queue.submit. Un frame descartado obliga a regeneración, sin nuevas esperas ni buffers persistentes.
- Regresión reproducida .209 30/33 → .210 33/33; nueva comprobación nativa de abandono y reintento HDR en renderWork. Pendiente física .210. 1161/1161 en cuatro lotes, producto 320/320, sintaxis 376 JS. AGENTS y .184 intactos.
- Tras PASS de la candidata en gama alta, priorizar medición de misma versión en gama baja y media; no confundir diagnóstico de presupuesto con certificación real. Continuidad (`CONTINUITY_09210.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.209 — Local Light Upload Reuse (candidata)

- .208 física gama alta 16/16, sombras y recreación nativa de fixture con HDR exacto; RAM global medida sin atribución. Última referencia .205 sigue 14/16.
- Omitir carga repetida de la lista de luces locales si el prefijo Float32 es exacto y válido; forzar cuando cambia el contenido/capacidad o tras error. No nueva lista, ni cambio de layout, shaders, calidad, Clock, física o gates.
- A/B Node con GPU simulada: 12/12 comparaciones exactas al final; 100→1 escrituras en cada caso estático, 99% de bytes de transferencia evitados; P95 CPU mixto. Paridad HDR de luz visible nueva en renderWork, pendiente GPU física.
- 1161/1161 en cuatro lotes disjuntos, producto 320/320, sintaxis 376 JS. AGENTS y .184 intactos. Ruta de cierre por hardware explícita en continuidad (`CONTINUITY_09209.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.208 — Low-End Performance & Recovery (candidata)

- Evitar writeBuffer de uniforme de sombras sólo cuando payload completo bit idéntico; contadores y paridad HDR nativa en renderWork.
- Conservar feedback de bandas de geometría entre buffers del mismo import; prueba de bytes exactos.
- Device loss: detener productores, cancelar jobs/LOD terminal, conservar autoría, registrar fallos de limpieza; caso nativo aislado de destrucción/recreación en Unified Update. RAM global host agregada y no atribuible, fuera de ventanas medidas; no cambiar gates.
- Dos experimentos de física revertidos tras 8/8 paridades y P95 mixto. .207 gama alta 16/16, .205 Low-End 14/16; aún no certificada .208 físicamente.
- 1160 casos distintos aprobados en dos lotes (primer intento interrumpido), 320/320 producto, 376 sintaxis. Continuidad (`CONTINUITY_09208.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.207 — Low-End Consolidation (candidata)

- .206 gama alta 16/16, .205 Low-End 14/16; no confundir perfil presupuestario con emulación física.
- Delta lossless: copia contigua de grupos completos, mismas puertas, wire format y paridad; mejora P50 apply ~88% en caso aislado 75% contiguo, P95 mixto en otras fases.
- Escrituras de geometría adaptativas alineadas, reutilizar feedback de texturas, métricas de banda y latencia, contabilización residente en una sola pasada; mismos formatos, tamaños y presupuestos.
- Evidencia Low-End separada en Unified Update; prueba interna con afinidad a una CPU lógica, no emulación de UHD605/N5030. Experimentos físicos revertidos por P95 mixto. Física, Clock y .184 íntegros.
- Suite 1157/1157, producto 320/320, sintaxis 376 JS; sin nueva certificación física. Continuidad (`CONTINUITY_09207.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.206 — Low-End Efficiency (candidata)

- .205 física PASS funcional, producto 320/320, soak 300 s, checkpoint 14/16. 2500/5000 físicos 35.471/15.454 Hz, descarte .249228/.951358 s. rAF frío 449.965 ms, slice 47.800 ms. Rechazo del auxiliar por latencia tras un paso paralelo en las dos cargas masivas.
- Reutilizar vistas predeterminadas idénticas de textura sólo dentro de la construcción síncrona de los grupos de material o reemplazo de textura. Sin caché persistente ni cambios de formatos, texturas, shaders o política de recursos. Pruebas de identidad de vistas, slots y rollback.
- A/B de conteo con GPU simulada: material básico 7→2 vistas, mask 8→2, lightmap 15→3, reemplazo seis materiales mask 48→3. No son tiempos GPU.
- Experimentos CPU de proyección y elegibilidad de integración, exactos 12/12 y 6/6, P95 mixto: revertidos íntegramente. Sólo se conservan benchmarks de desarrollo. No se altera física, Clock, gates ni referencia .184.
- Suite completa 1154/1154, producto 320/320, sintaxis 376 JS y dos MJS; Node 22.16.0 Linux. Sin certificación GPU física.
- Continuidad vigente (`CONTINUITY_09206.md`, archivo histórico de la rama 0.9). Desarrollo diario en equipo potente; checkpoint Low-End pendiente.

# Xactora Engine 0.9.205 — Adaptive Latency Guard (candidata)

- .204 física PASS funcional, 320/320 producto, 300 s soak, checkpoint 14/16; 2500/5000 físicos 31.991/10.464 Hz pared y descarte .372413/1.064762 s. rAF frío 216.660 ms, slice 37.720 ms.
- Mantener control de regresión después de las ocho muestras iniciales; ventana rodante de ocho, mismos límites de mediana y máximo, fallback conservador existente. Sin cambios al solver, Clock, importador, presupuestos, ABI, texturas ni criterios.
- Node Linux 22.16.0: A/B real serial/adaptativo 24/24 exacto, P95 mixto, no acelerar por decreto; cuarta corrida reintentada tras interrupción. Suite 1152/1152 en cuatro lotes disjuntos, producto 320/320, 375 JS sintaxis. No solicitar repetición en N5030 sin mejora integral demostrada. Continuidad vigente (`CONTINUITY_09205.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.204 — Authoritative Physics Data Path (prototipo / diagnóstico)

- .203 físico: PASS funcional, 320/320 producto, 300 s, checkpoint 14/16; 5000 físicos 27.986 Hz, descarte .478160 s; rAF frío 199.965 ms, slice 13.425 ms.
- Dos prototipos de backing contiguo antes del primer paso, únicamente en tests. 24/24 A/B exactos, 960 pares de pasos; P95 mixto, no se migra almacenamiento ni se modifica la API. Misma física, reloj y referencia .184.
- Diagnóstico existente: duración pack, snapshot round trip y ciclo completo en prueba adaptativa; distinción de timestamps rAF/entrada y layout nativo LoAF. Mismo trabajo, criterios y presupuesto.
- Linux Node 22.16.0: 1104 resultados aprobados antes de interrupción de herramienta, restantes 47/47 por separado; 1151 casos cubiertos. Producto 320/320; sintaxis 375 JS y dos MJS nuevos. Pendiente certificación física; no pedir repetición en N5030 sin mejora medida. Continuidad vigente (`CONTINUITY_09204.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.203 — Import Scheduling & Evidence (candidata)

- .202 físico: PASS funcional, 320/320 producto, 300 s soak, checkpoint 14/16. Persisten `simulationContinuity` e `importTiming`. 2.500/5.000 físicos: 39,99/27,96 Hz; descarte 0,062315/0,477530 s. rAF frío 283,345 ms; slice máximo 134,445 ms.
- Arranque del Worker de geometría dentro del lease y reservas vigentes, antes de copia de entrada, con cesión cooperativa normal si agota el presupuesto. Contabilización de construcción separada de despacho; ambos siguen dentro de la importación fría. Se conserva el Worker existente y su retiro, transferencia, cancelación y presupuestos. No cambiar bandas RGBA, BC7, texturas, Clock ni gates.
- Experimento de consultas espaciales exacto pero A/B integral mixto entre órdenes; descartado por completo. Física, snapshot delta, referencia A/B .184 y solver intactos.
- Linux Node 22.16.0: 1124 pruebas aprobadas en ejecución general interrumpida tras 1125 resultados (una expectativa de cesión corregida), 30/30 focalizadas tras corrección, 23/23 restantes del Worker, 320/320 auditoría producto, 374 JS de sintaxis. Cobertura de 1148 casos en lotes, no una ejecución única final completa. Sin GPU física local. Continuidad vigente (`CONTINUITY_09203.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.202 — Consolidation (candidata)

- Base .201: PASS funcional, 320/320 producto Windows/Node 26.14, estabilidad real 300 s, checkpoint 14/16. No afirmar 16/16. .196 conserva 15/16, .184 referencia congelada.
- Evitar recorrer/validar todos los cuerpos en pasos de calibración serial o mientras el auxiliar no está listo; revalidar campos vivos al despachar. Rechazo temprano si una muestra supera el máximo permitido del baseline serial: matemáticamente imposible cumplir el criterio original de ocho muestras. No cambiar el límite ni los gates.
- A/B local en procesos separados .201/.202 y .202/.201: 12/12 escenarios comparados exactos (6 por orden), validación acumulada 152.711→44.363 ms y 150.430→47.568 ms; pasos auxiliares completados 48→11 y 32→7; 0 fallbacks en candidata, dos en el segundo orden de la referencia. No prueba aceleración sostenida ni equivalencia de carga física del host entre procesos.
- Linux Node 22.16.0: 1146/1146 suite, 320/320 producto, sintaxis 374 JS, 9/9 focalizadas. Sin cambio en Clock, solver, importador, shaders, texturas, presupuestos, arquitectura ni referencia A/B. Pendiente validar en hardware físico. Continuidad vigente (`CONTINUITY_09202.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.201 — Stability Recovery (candidata)

- .200 FAIL físico de continuidad: 1,423 s descartados, 5.914 pasos en 100 s, 997 cuerpos dinámicos, cero pasos del auxiliar. No hay prueba causal de una regresión concreta del solver. .200 producto 319/319, checkpoint 4/16, nueve incompletos.
- Tres ventanas de 100 s con resultado individual y motivos exactos. No retornar prematuramente por una pérdida de continuidad; conservar FAIL y ejecutar pruebas independientes de snapshots, escalabilidad, A/B, render, texturas, GLB y producto tras restaurar fixtures. No ejecutar GPU sobre dispositivo inválido o fixtures no restaurados. Mantener gates.
- Preflight de carga antes de acceso atómico y creación de closure; omitir actualización redundante de admisión cuando entradas iguales. Contadores de causas de invalidación de islas. Sin nuevo Worker ni modificación de Clock/solver, ABI, texturas, bandas, shaders o presupuestos.
- A/B serial .196/.199/.200 y .200/.201 exacto en ambas direcciones; latencias mixtas. Se conserva el caché exacto y no se revierte código sin evidencia reproducible. Prototipo Node de almacenamiento compartido directo: 19–23% menos P50 de un kernel lineal aislado, no equivale a integración de autoridad de producción.
- Linux Node 22.16.0: suite 1144/1144, producto 320/320, sintaxis 374 JS. Ensayo adaptativo real 6/6, 240 pasos exactos, 48 paralelos, sin fallos de barrera; P95 regresivo, política de protección intacta. Regresión del FAIL inyectado y mapeo BC7 lento/error de sink con doubles. Recuperación física de 300 s y BC7 real pendientes. Continuidad vigente (`CONTINUITY_09201.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.200 — Shared Physics Optimization (candidata)

- Dirty tracking bit-exacto de campos compartidos, caché de aristas ordenadas y extremos de articulaciones, consolidación sólo del roster remoto y sin escrituras iguales; reutilización de extremos de contactos y collider estático del auxiliar.
- Scratch contabilizado dentro del presupuesto existente de 4 MiB; invalidación conservadora. Sin nuevo Worker, cambio de solver, Clock o protocolo de snapshots.
- Fases de física y lectura BC7 desglosadas en el informe único; sin modificar bandas, compresión, shaders ni gates. Eliminar segundo recorrido de comprobación de cámaras en reconciliación.
- A/B local .196/.198/.199 en ambos órdenes, paridad exacta, tiempos mixtos. En suelo 5.000 cuerpos, 2.221.048 de 3.001.200 bytes de escrituras de campos evitados. No equivale a ahorro de RAM ni aceleración sostenida. 480 pasos comparados en runtime, 88 paralelos y un fallback exacto.
- Linux Node 22.16.0: 1140/1140, producto 319/319, sintaxis 374/374. Pendiente validación física. Continuidad vigente (`CONTINUITY_09200.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.198 — Import Handoff & Physics Islands (candidata)

- Base .197 física PASS funcional, 318/318 producto, checkpoint 14/16; .196 conserva 15/16. A/B local directo .196/.197 en ambos órdenes y paridad exacta; rendimiento mixto.
- Ruta binaria directa con comprobación de backing y límites; medir máximos de recepción/postMessage. Cesión de tareas normal después de roundtrip raster lento y guard de slice también con motor detenido. Reutilizar vista de scratch; conservar memoria, bytes y fences.
- Reusar validación de meshes/materiales compartidos en cada publicación síncrona, sin caché entre snapshots ni alterar ABI.
- Ensayo adicional automático Unified Update de 1.004 cuerpos con contactos y articulaciones, dos órdenes, Workers reales, paridad binaria. Admisión adaptativa explícita y P95 mixto/regresivo: no activar segundo Worker en gameplay. Diseñar descubrimiento/migración segura sin duplicar autoridad. No modificar gates, Clock, texturas, shaders, solver ni presupuestos. Continuidad vigente (`CONTINUITY_09198.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.197 — Mass Physics Recovery (candidata)

- Base .196 física PASS funcional, producto 318/318, checkpoint 15/16; importación y recargas aprobadas, continuidad física pendiente. No se certifica .197 aún.
- Índices GLB unsigned compactos alineados: préstamo de lectura y escritura del índice final con winding y validación, sin array intermedio; fallback intacto. A/B sintético exacto de 530.808 vértices y 800.000 triángulos: 87,18→28,40 ms, inverso 88,06→28,33 ms, asignaciones iguales; fixture de índices 16 bits evita 9,6 MB explícitos.
- Reutilización de matrices propias en reconciliación packed, padres limpios, registros de captura estables y agrupación de padres consecutivos durante empaquetado. Paridad exacta; empaquetado Worker real 5.000 cuerpos P50 0,854→0,615 ms, inverso 0,767→0,670 ms. Integración integral resultados mixtos; variantes espaciales descartadas.
- Experimento Node con 1/2 Workers para grupos independientes sin contactos entre ellos: mediana mejora, P95 mixto; no cambia arquitectura ni incorpora Workers al runtime. Requiere autorización y diseño de fronteras, articulaciones, ownership y memoria antes de implementación general.
- Linux Node 22.16.0: 1128/1128 suite completa, 318/318 producto, 122/122 focalizadas, 369 JS. AGENTS.md, Clock, texturas, shaders, presupuestos, gates y referencia .184 intactos. Validación física pendiente. Continuidad vigente (`CONTINUITY_09197.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.196 — Diagnostic & Memory Recovery (candidata)

- Base .195 física PASS funcional, 318/318 producto, checkpoint 14/16. Importación 11.187 ms; máximo rAF 283,395 ms, mayor slice 13,265 ms; LoAF atribuye 181,73 ms a un callback del observador, sin prueba causal exclusiva.
- Captura LoAF acotada, extracción de scripts diferida al informe, contadores del callback; mismas entradas, mediciones y puertas. Sin reducción de cobertura.
- Geometría Float32 intercalada alineada: lectura prestada de posiciones/normales/UV, sin arrays densificados; fallback general intacto. A/B local 300.000 vértices P50 98,23→29,08 ms, inverso 88,64→26,84 ms; 20,4→10,8 MB de asignaciones explícitas, paridad exacta. No atribuir ahorro a Krampus hasta medir.
- Reutilización de vistas de scratch BC7 completas, copia bit-exacta delta sin subarrays por bloque y comparación directa del mismo frame/época. Sin cambios de ABI, presupuesto o gates. Variantes físicas descartadas por falta de mejora consistente.
- Linux Node 22.16.0: 1125/1125 suite completa, 318/318 producto, 130/130 focalizadas, 369 JS. Sin WebGPU físico ni certificación de navegador Windows. AGENTS.md y referencia .184 intactos. Continuidad vigente (`CONTINUITY_09196.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.195 — Geometry Import Optimization (candidata)

- Base .194 PASS funcional, producto 318/318, checkpoint 14/16. Importación fría 15.87 s, slice 21.02 ms, rAF máximo 199.98 ms durante preparación de geometría. No se demuestra causa única.
- Atributos Float32 densos y alineados de posición/normal/UV se leen sin asignación intermedia; no modificar el original ni retener vistas en geometría de salida. Fallback general para stride, sparse, desalineación, backing compartido o endian distinto. Índices y UV2 conservan propiedad.
- Empaqueta la unión de rangos válidos por primitiva, reutiliza Worker serializado, admite copia y reserva decodificada al adquirir turno; bandas adaptativas 32–256 KiB, cesión por tarea normal, contadores de bytes y coste nativo de despacho sin duplicar medición. No cambia límites, texturas, shaders ni Clock.
- Captura del roster físico propio reutiliza únicamente elegibilidad del padre anterior durante la misma captura, sin estado persistente ni omitir revalidación durante integración. Paridad exacta; A/B de ciclo integral mixto.
- Benchmark CPU denso 300.000 vértices: P50 89.32→26.63 ms y 91.65→27.36 ms; asignaciones explícitas 20.4→10.8 MB. No es tiempo GLB completo ni memoria física. Linux Node 22.16.0: 1122/1122, producto 318/318, focalizadas 63/63, 369 JS. Validación WebGPU física pendiente. Ver continuidad (`CONTINUITY_09195.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.194 — Bounded Raster Overlap (candidata)

- Base .193 PASS funcional, producto 318/318, checkpoint 14/16. SHA-256 Worker confirmado; tres recargas aprobadas. Pendientes importTiming y simulationContinuity.
- Solapa lectura raster y drenaje GPU sin incrementar scratch, Workers o límite de bytes pendientes. Conserva la adaptación de escrituras, fence antes de exceder el límite y antes de mipmaps; limpieza con fence en cancelación. Las bandas completas conservan el número de fences; bandas pequeñas pueden compartir uno dentro del mismo límite.
- Comparación determinista de 256 bandas con GPU simulada: 1796→1537 ms virtuales; 256 fences, 260 escrituras, 67,108,864 bytes y pico pendiente 262,144 bytes en ambas rutas. No es tiempo físico.
- Linux Node 22.16.0: 1116/1116 pruebas en dos lotes disjuntos, 318/318 producto, 30/30 focalizadas, 369 JS. Worker real Node con decoder/GPU dobles, identidad exacta de bytes y liberación. Navegación a origen seguro bloqueada; WebGPU físico pendiente. Sin cambios físicos, Clock, dimensiones, shaders, dependencias ni gates. Continuidad vigente (`CONTINUITY_09194.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.193 — Non-Blocking Import (candidata)

- Base .192 PASS funcional, 318/318 producto, checkpoint 14/16. repeatedTiming recuperado; importTiming y simulationContinuity pendientes.
- SHA-256 nativo BC7 en el Worker de recursos existente, admisión serializada, copia de entrada cooperativa de hasta 256 KiB por tramo y transferencia de su buffer propio. Identidad de caché intacta. Fallback directo observable si no hay Worker o no cabe la copia; no ampliar presupuesto. Reutilización dentro del GLB y liberación en finally.
- Copias raster existentes también cooperativas. Medir creación/envío de Worker en Main; diagnóstico RGBA más lenta con bytes, filas y posición. No modificar política de tamaños ni fences; sin cambios físicos, Clock, shaders, dimensiones ni criterios.
- Linux Node 22.16.0: 1112/1112 pruebas en dos lotes disjuntos, 318/318 producto, 23/23 focalizadas, 369 JS; paridad PNG/JPEG directa Chromium. Benchmark aislado hash con Worker caliente: 8 MiB P50 operación máxima 12.06→0.33 ms; 20 MiB 49.72→0.98 ms. Arranque frío y copia temporal tienen coste; no equivale a GPU física. Continuidad vigente (`CONTINUITY_09193.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.192 — Physics & Import Recovery (candidata)

- Base .191 PASS funcional, 318/318 producto en Windows/Node 26, checkpoint 13/16; nuevo fallo repeatedTiming, además de simulationContinuity e importTiming.
- Comparación exacta de umbral de norma para barridos de integración y aplicación de impulsos de fricción; fallback al cálculo anterior en casos ambiguos. Paridad exacta, A/B de ciclo completo mixto.
- Escrituras BC7 de rango persistente adaptativas, inicial 512 KiB y máximo anterior 1 MiB, alineadas a filas de bloques; mismo rango, reserva, fence y rollback. KTX2 inicial 128 KiB, máximo anterior 256 KiB. No modifica mips, resolución, bytes residentes ni compresión. Diagnósticos de bandas en el informe existente.
- Linux Node 22.16.0: 1107/1107 pruebas, 318/318 producto, 44/44 focalizadas, 369 JS; Chromium Workers con puente de prueba, ambos órdenes y paridad PASS. No se certifica GPU física ni cierre de los tres gates. Continuidad vigente (`CONTINUITY_09192.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.191 — Physics Regression Recovery (candidata)

- Base .190 PASS funcional, 318/318 producto en Windows/Node 26, checkpoint 14/16.
- Corrige identidad de referencia/candidata en A/B inverso: roles explícitos y métricas orientadas por versión, sin modificar resultados, fixtures ni gates. La regresión consistente atribuida anteriormente a .190 no está demostrada.
- Elimina consultas redundantes de mapa de tasas vacío y del controlador de personajes para un rigidbody dinámico habilitado; conserva cancelación y alternativa Character. A/B local de ciclo total mixto, paridad exacta. Solver, grid, Clock, importador, calidad y referencia .184 intactos.
- Linux Node 22.16.0: 1105/1105 suite completa con concurrencia 2, 318/318 producto, 24/24 focalizadas, 369 JS comprobados; Chromium Workers (puente de prueba), ambos órdenes y cancelación PASS. Pendientes validación física, simulationContinuity, importTiming y certificación integral. Continuidad vigente (`CONTINUITY_09191.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.190 — Diagnostic Efficiency (candidata)

- Base .189: PASS funcional, producto 318/318 en Windows/Node 26.14.0, checkpoint 14/16.
- Consulta de memoria de texturas sin histogramas, cálculo de niveles completos ni diagnósticos ajenos a memoria; misma fuente de verdad y paridad de contadores. Informe detallado por defecto intacto en contenido.
- Muestreo de memoria conserva cadencia 100 ms y picos; observador rAF omite operaciones finalizadas antes del intervalo, preservando orden y criterios de evaluación.
- A/B CPU local sintético: P50 de consulta de 3 texturas 1.192→0.108 µs y 256 texturas 55.205→11.975 µs. Orden inverso confirma mejora; no demuestra reducción equivalente de stalls físicos.
- Solver experimental descartado por resultados mixtos pese a paridad exacta. Física .189, Clock, importador, shaders, referencia .184 y puertas intactos.
- Linux Node 22.16.0: 1103/1103 pruebas, 318/318 producto, 20/20 focalizadas, 369 JS verificados. Pendiente validación física .190. Continuidad vigente (`CONTINUITY_09190.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.189 — Physics Hot Path (candidata)

- Base .188 física PASS funcional, 318/318 producto, checkpoint 14/16; continuidad física e importación pendientes.
- Comprobación explícita de 16 componentes de matriz identidad y acceso directo a los nueve endpoints TRS; conserva validación, jerarquías, interpolación y orden de simulación. Sin nuevas cachés ni dependencias.
- Linux Node 22.16.0: 1102/1102 pruebas, 318/318 producto, 369 archivos JS comprobados; paridad A/B CPU experimental exacta. Medición aislada de captura P50 15–27% mejor; rendimiento integral no demostrado. Gates y referencia .184 intactos.
- Continuidad vigente (`CONTINUITY_09189.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.188 — Import Scheduling (candidata)

- Base .187 física PASS funcional, 318/318 producto, checkpoint 14/16. Persistencia HTTP confirmada en Windows Node 26.
- Reducir cesiones redundantes entre bandas raster del Worker, mantener guard temporal y ruta directa; diagnóstico opcional de transporte en el informe existente.
- Linux Node 22.16.0: 1101/1101 pruebas, 369 archivos JS; paridad regional Chromium directa aprobada. Sin nueva dependencia, cambios de Clock, física, WGSL, presupuesto ni gates. Pendiente validar GPU y rendimiento físico.
- Continuidad vigente (`CONTINUITY_09188.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.187 — Product Reliability (candidata)

- Rechazo HTTP de JSON sobredimensionado con descarte acotado y plazo finito. No se aumenta el presupuesto de admisión ni se procesa contenido rechazado.
- Regresión de JSON chunked sobredimensionado; prueba existente de 10.000 Actantes intacta.
- Linux Node 22.16.0: 1100/1100 pruebas, 318/318 producto, 369 archivos JS comprobados.
- Núcleo y AGENTS.md idénticos a .186. Sin nuevas dependencias. Windows/Node 26, importTiming, simulationContinuity y certificación integral pendientes.
- Continuidad vigente (`CONTINUITY_09187.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.186 — Product Completion (validación parcial)

- Reporter nativo de Node: eventos de fallo completos, errores anidados, ubicación, stack y resumen, sin recortar TAP; opción Solo producto en Unified Update.
- Contexto de errores de constructor y lifecycle de scripts authored, conservando la causa en el Worker.
- Importar WGLM v2, seleccionar GLB original, persistir referencia de modelo nativo, restaurar y exportar ambos assets; conservar charts, presupuestos, checksum, hash de fuente y guardas de lighting existentes. No es un baker general de escenas authored.
- Única referencia A/B .184; núcleo de física, renderizador, Clock, shaders y presupuestos congelado. Validación Windows/Node 26 pendiente, fallo .185 sin identidad recuperable.
- Continuidad vigente (`CONTINUITY_09186.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.185 — Product Integration

- Preservar `src/` de .184 byte por byte, AGENTS.md y gates originales.
- Capturar destino de guardado al encolar; publicación atómica de nueva escena.
- Preflight de scripts exportados con parser/linker nativo Node sin evaluación; adaptación de imports estáticos de xactora; dependencias ausentes y exports inválidos rechazan el build. Orden determinista de derivados de texturas.
- Mostrar detalle de errores terminales del preview en el editor, sin ejecutar código authored en Main.
- Integrar 15 suites de producto en Unified Update con operación local fija, sin comandos ni rutas suministrados por el cliente. Referencia A/B única .184.
- Certificación integral pendiente: bake authored y persistencia WGLM, diagnóstico contextual completo de scripts, interacción y juego autónomo WebGPU real. Ver continuidad (`CONTINUITY_09185.md`, archivo histórico de la rama 0.9).

# Xactora Engine 0.9.184 — Stable Core Low-End (candidata)

- Consolidar documentación vigente y archivar 175 documentos de continuidad históricos (conservar 0.9.70), README, CHANGELOG y ROADMAP originales sin pérdida en el ZIP histórico separado.
- Mejorar legibilidad de siete módulos mediante cambios de espacios y saltos de línea con AST idéntico. Compartir selección de matrices locales de descendientes GLB en el Worker, sin nueva capa ni estado.
- Mantener pruebas y referencia .183 exacta única; A/B CPU y concurrente dentro del mismo Unified Update. Sin modificar precisión, formato, calidad, Clock o puertas.
- Base física .183 PASS funcional, 14/16; estabilidad sostenida aprobada. No declarar 16/16 ni 1.0 estable. Ver continuidad (`CONTINUITY_09184.md`, archivo histórico de la rama 0.9) y archivo histórico (`HISTORY.md`, archivo histórico de la rama 0.9).

## 0.9.199 — Adaptive Parallel Physics

- Núcleo: un helper opcional del Worker autoritativo, partición dinámica de contactos con enlaces de articulaciones, orden determinista local/remoto y fallback acotado.
- Integración paralela restringida a cuerpos primitivos independientes y hasta un estático compatible. Articulaciones seriales en la autoridad; sin migración de propiedad.
- Admisión por capacidades y presupuesto, revocación por importación, SAB reutilizado sin transferir payload binario, calentamiento no bloqueante y rechazo de regresión de latencia.
- Unified Update: `adaptivePhysics` con 1.000/2.500/5.000 cuerpos en suelo e islas, comparación serial/adaptativa y paridad binaria; puertas originales intactas.
- Importación: cesión real de CPU también en editor visible detenido, sin alterar el Clock ni texturas.
- Candidata: paridad local aprobada; P95 paralelo regresivo. Pendiente validación física y cierre del checkpoint.

## 0.9.183 — Última base física


- Auditoría periódica de memoria usa los mismos totales e invariantes sin inventario agrupado; evita claves JSON, descriptores y ordenamiento, conserva verificaciones completas y muestras de 100 ms. Contexto rAF usa última muestra heap y una pasada de imports; añade costos diagnósticos, no cambia puertas.
- Recuperar deduplicación de AABB en grid y lecturas directas de coordenadas, sin modificar solver, transformaciones, Clock, importador, shaders, compresión, presupuestos ni retiro de recursos. A/B local mixto; no afirmar recuperación física en N5030 hasta comprobarla.
- Una referencia exacta .182 para A/B aislado y concurrente dentro de Unified Update, reemplaza .181. Documentar límites reales, evidencia y siguiente puerta en Historial .183 (`HISTORY.md`, archivo histórico de la rama 0.9). Cierre de etapa propuesto, validada posteriormente: PASS funcional, checkpoint 14/16.


Historial íntegro anterior: archivo separado (`HISTORY.md`, archivo histórico de la rama 0.9).
