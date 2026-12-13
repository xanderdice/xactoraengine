# Editor guide — 0.10.4

The editor is an application of the engine, never an alternative simulation or renderer. Create/open projects in the local server. Save and Play; exported scripts execute only with explicit trust, in the isolated game package. Do not run the file-management server as a public hosting service.

## Workspace

Hierarchy: multi-select, component/name/tag/GUID/script search, collapsible branches, context actions, parent changes and Actant count. The inspector contains transform, enabled state, persistent identity, tags, schema-backed components, script bindings and material links. Multi-object TRS edits are atomic via the existing Worker command. More complex topology/component changes still use a validated scene reload. Viewport: right mouse + WASD, Q/E, move/rotate/scale gizmos, grid, icons, group transforms and undo/redo. Preferences stores theme, text scale, statistics visibility, grid/icons and snapping locally.

Assets: grid or detailed list, Ctrl/Shift selection, registered asset identity, declared reference report and validated move/rename. GLB packages and linked mesh/material descriptors are not moved by the generic command. References do not include arbitrary dynamically resolved script dependencies and must not be treated as proof that deletion is safe. Material editing uses the original `.mat` and common loader; texture preview is bounded and on demand. Model statistics describe source mesh primitives (not per-frame submitted triangle count). KTX2 metadata is a header inspection, not proof of successful GPU upload. Audio uses a same-origin signed media URL and native browser controls; no additional game audio simulation. Leaving an inspector stops the audio and aborts pending property reads.

Project: general metadata, description, start scene and runtime settings. Scene inspector: file size, modification, count, background, lighting, shadows and other schema controls. Back up saved scenes and recover to a new name to avoid overwriting. Export dialog selects scenes and their entry point; runtime prefab selection and deferred loading are configured in the project inspector. Play uses the current scene in a new tab. The local service performs validated, exclusive operations rather than arbitrary filesystem access.

## Additional tools in 0.10.4

The workspace restores script editing commands, visual and graphics preferences, camera navigation settings, hierarchy branch lock/hide and sibling ordering. Locks and visibility filters are local to the current authoring scene and do not modify exported content. Hide filters geometry, not simulation or lighting. Project settings include HUD and touch layout authoring, and prefab updates preserve the registered prefab GUID. Clip selection on an authored native GLB root uses the validated scene reload. The source node hierarchy is read-only and limited to 1000 displayed entries.

Model, material and KTX2 inspectors offer an explicit still capture. It creates and disposes a temporary instance of the same engine, pauses/resumes the active session as necessary, and retains only a small 2D canvas. This is not an interactive viewport or raw texture decoder. The active scene remains resident during capture: peak memory can increase, so user confirmation is required. Large streamed or animated model framing is not guaranteed. Native validation of this capture is pending.

Device loss offers a save/reload or JSON recovery path. Play Stop closes the tab when the browser still exposes its handle and closes the preview package; browser isolation can sever that handle, in which case the user must close the tab manually.

## Remaining parity work and API boundaries

- Native GLB generated subactants: source inspection only; independent edit/delete/reparent is not exposed by the current authoritative commands.
- Live clip play/pause/seek, independent blend/weight and generated-node animation tools: not exposed as authoritative session operations. Selection of the authored clip uses a scene reload instead.
- Structural edits and component changes remain validated scene reloads. Full incremental topology and hot resource replacement are not supported by the current editor-facing API. Raw scene/prefab script-workspace editing is not enabled because it bypasses the staged authoring validation.
- Still captures replace the former local interactive preview; no orbit, timeline scrub, or exact KTX2 texel inspection. Full localization, cursor options and certain advanced preferences remain partial. Audio preview uses browser playback, not the spatial game audio pipeline.
- The full historical Unified Update Lab and physical low-end certification remain separate engine verification work.

Do not restore `startPreview`, a second World authority or direct mutation of visual projections. The current instruction is to adapt the editor to the engine without changing executable engine modules. See [roadmap](ROADMAP.md) and [manual](../src/manual.md).
