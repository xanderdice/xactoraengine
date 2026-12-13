# Editor guide — 0.10.3

The editor is an application of the engine, never an alternative simulation or renderer. Create/open projects in the local server. Save and Play; exported scripts execute only with explicit trust, in the isolated game package. Do not run the file-management server as a public hosting service.

## Workspace

Hierarchy: multi-select, component/name/tag/GUID/script search, collapsible branches, context actions, parent changes and Actant count. The inspector contains transform, enabled state, persistent identity, tags, schema-backed components, script bindings and material links. Multi-object TRS edits are atomic via the existing Worker command. More complex topology/component changes still use a validated scene reload. Viewport: right mouse + WASD, Q/E, move/rotate/scale gizmos, grid, icons, group transforms and undo/redo. Preferences stores theme, text scale, statistics visibility, grid/icons and snapping locally.

Assets: grid or detailed list, Ctrl/Shift selection, registered asset identity, declared reference report and validated move/rename. GLB packages and linked mesh/material descriptors are not moved by the generic command. References do not include arbitrary dynamically resolved script dependencies and must not be treated as proof that deletion is safe. Material editing uses the original `.mat` and common loader; texture preview is bounded and on demand. Model statistics describe source mesh primitives (not per-frame submitted triangle count). KTX2 metadata is a header inspection, not proof of successful GPU upload. Audio uses a same-origin signed media URL and native browser controls; no additional game audio simulation. Leaving an inspector stops the audio and aborts pending property reads.

Project: general metadata, description, start scene and runtime settings. Scene inspector: file size, modification, count, background, lighting, shadows and other schema controls. Back up saved scenes and recover to a new name to avoid overwriting. Export dialog selects scenes and their entry point; runtime prefab selection and deferred loading are configured in the project inspector. Play uses the current scene in a new tab. The local service performs validated, exclusive operations rather than arbitrary filesystem access.

## Remaining parity work

The 0.9.259 editor is the functional reference. Interactive 3D model/material previews, KTX2 pixel previews, native subactant editing, advanced animation tools, the full preference set, complete prefab update and HUD/touch controls, advanced hierarchy lock/hide/reorder and device-loss recovery UI are not yet recovered. Do not restore the legacy `startPreview`, `World` ownership or old mutating preview code to implement them. See [roadmap](ROADMAP.md).
