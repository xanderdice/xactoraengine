# Continuidad de desarrollo — 0.10.13

Base de trabajo 0.10.4; referencia funcional y comparativa 0.9.259. `AGENTS.md` exclusivamente del operador, SHA-256 esperado `b847db7635609638f941662ecd6a2ac319d99286ebfe87aa6955b29daed1310b`. Leer completo y verificar antes/después. No cambiar arquitectura sin autorización. Motor único, JavaScript ES Modules/WGSL nativos, Clock en Worker, GPU en Main, recursos con retiro por fence, sin cachés adicionales ni downscale de fuentes. El editor consume la misma API; no ejecutar scripts del proyecto en editor. Play pestaña aislada. Mantener N5030/UHD 605/4 GB y móviles como objetivo físico, no como resultado implícito de un perfil.

## Informe del operador

0.10.2 PASS: 920/920 Windows Node 24.16.0, dos ciclos runtime GPU, postprocesamiento y exposición válidos, paridad de píxeles muestreados 0, edición agrupada con sesión y paso fijo conservados, GPU contabilizada 0 al cerrar, 7/7 comprobaciones DOM. Escena 320×180 y 12 triángulos. No equivale a 16 gates ni certificación de gama baja. Ver PERFORMANCE.md. Informe original fuera del ZIP.

## 0.10.3

Recupera información y gestión de paneles, jerarquía y preferencias parciales, metadatos GLB/KTX2, preescucha audio, referencias y gestión de assets, backups y selección de escenas exportadas. README en inglés técnico, ejemplos ejecutables y guías actuales; histórico 0.9 copiado desde el changelog disponible y documentos históricos separados. Las capturas originales y archivo histórico separado anterior a .183 no fueron suministrados. Se conservan todos los módulos del motor de 0.10.2. No se restauró la arquitectura antigua de preview.

## 0.10.4

El operador confirmó que la 0.10.3 levanta y funciona; no adjuntó un nuevo informe físico. Esta entrega adapta exclusivamente el editor, herramientas, pruebas y documentación, con el manual dentro de src. Recupera preferencias, comandos de scripts, HUD/touch, actualización de prefabs, jerarquía, metadatos de nodos y selección de clips, capturas temporales del motor común y recuperación WebGPU. Se elimina del ZIP la colección histórica redundante, no el changelog ni los ZIP originales.

## Validación local

929/929 regresión y suite oficial de producto (Linux Node 22.16.0), 305/305 sintaxis JavaScript. Los 124 archivos originales del núcleo y AGENTS.md se conservan byte por byte. El único agregado en src es manual.md. El entorno de navegador no inicializó GPU; las pruebas nuevas DOM y nativas se incorporan al laboratorio pero no se declaran ejecutadas físicamente.

## Pendientes

Ver EDITOR.md, ROADMAP.md y tests/MIGRATION.md. Las limitaciones de edición nativa, animación viva y topología no se eluden con una segunda simulación. Capturas temporales requieren medir pico de memoria. No declarar paridad total ni certificación física histórica. No abrir otra versión sin orden del operador. El código actual y AGENTS.md prevalecen sobre referencias históricas.

## 0.10.5 — editor only

Physical 0.10.4 report passed all eight checks, 929/929 Windows, native preview and web example. Current release restores viewport and management controls, validated text save/import and explicit profiler; see EDITOR.md and CHANGELOG. Local full product 935/935, focused 18/18, 306 JS syntax. An initial parallel suite run timed out before completion and was not counted; official product rerun completed. No native browser/GPU execution for this release in the development environment. All 125 src files (124 engine files plus manual) byte-exact, AGENTS.md unchanged. The manual retains its original version label deliberately. Do not change src to adapt the editor. No claim of full editor parity or low-end certification.

## 0.10.6 — live settings and cursor

Operator 0.10.5 JSON PASS all eight checks, 935/935 Windows; native optical exposure, sampled parity 0, preview, DOM, web example and GPU release. The operator reported viewport flicker on inspector edits. Root cause: structural() called replace() / game.load() for scene settings and other changes, closing the current Worker; the opaque viewport notice also covered the entire image. The editor now classifies supported changes and uses the existing Main settings codec or paused pose batch; general component/structural changes still require validated reload. Restored cursor and grouping as editor-only functionality. No engine code changes. The settings path reads the internal session asset map; no new API or direct mutation of visual Actants. No promise of complete flicker removal for unsupported reloads. Local product 940/940, focused 18/18, syntax 308/308. Chromium GPU process failed to initialize; new native audit added but physical validation not completed here. All 125 src files and AGENTS.md intact.

## 0.10.7 — editor-only corrections

Physical 0.10.6 passed all 9 gates and 940 Windows tests. User reported invalid procedural/HDR mode combination, toolbar flicker and camera navigation not autosaved. Fixed editor-side atomic background mode and asset changes, draft type filtering, inert UI locking (rather than temporary disabled styling), stable hierarchy and scene-list rendering, metadata-only camera saves, and .259 toolbar/search/asset-view controls. Existing engine and manual untouched. Node product 943/943; 18/18 focal; 308 syntax. Native camera pose and real DOM environment transitions added to lab, but the local Chromium DOM run timed out. Confirm in operator environment. No complete editor parity or low-end certification claimed.

## 0.10.8 — editor-only viewport and Play

Operator 0.10.7 passed all nine gates, 943/943 Windows. Removed Play confirmation per explicit request, kept script authorization at the click and isolated preview. Fixed fixed-resolution editor canvas fitting and automatic resize bitmap aspect. Reused renderer.geometryMetricsInterval and geometryMetrics (600 ms opt-in), displayed submittedTriangles/submittedVertices without inventing values. Metrics are sampled mesh counts, not all GPU work. Local product 946/946, new focused tests 3/3, syntax 310/310. Browser layout attempt timed out; new native viewport audit added to single lab report. No native Hi-Z or visual validation of this version claimed. All 125 src files and AGENTS.md untouched. No low-end certification or broader editor parity claimed.

## 0.10.9 — editor only

Operator 0.10.8 physical PASS 10/10 gates and 946/946 Windows, wall fixture 312 → 12 primary-pass triangles. Remove vertex readout only from compact panel; retain engine counters. Expanded viewport uses existing state for CSS header/footer visibility. Product 947/947, focused 4/4, 310 JS syntax checks. Chromium local layout timed out; expanded layout checks added to existing viewport audit. All 125 src files and AGENTS.md byte-exact; no change in DPR, render scale or resolution policy. See PERFORMANCE.md for proposal, not implemented policy.

## 0.10.10 — Project management and menu

Editor/server only. Restored working project creation path by removing stale `statVertices` DOM access. Project Browser lists manifests in Documents/`xactora proyects`; Windows known folder via system PowerShell, other hosts `~/Documents`. Existing project locations remain supported. Browser localStorage saves last successfully opened project and scene. Menu DOM follows main; grid layout + isolated main, no numeric z-index on menu. Local product 950/950, 63 focal tests, temporary HTTP create/list/open and isolated Chromium DOM tests passed. Full native editor navigation blocked by local policy (`ERR_BLOCKED_BY_ADMINISTRATOR`); Windows known-folder resolution and WebGPU restart require operator validation. All `src/` and AGENTS.md unchanged.

## 0.10.11 — Responsive project browser

Editor-only: responsive dialog height and width; scroll project list without moving title or actions; reuse floating panel drag with viewport clamping. Compact small-window layout, internal create-pane scrolling and a form fallback for heights at or below 320 CSS pixels. No project service or runtime change. Real Chromium DOM fixture 13/13, actual mouse drag and six viewport sizes checked, local regression 950/950, focused 71/71, syntax 312/312. All 125 src files and AGENTS.md unchanged.

## 0.10.12 — Actant creation

Fix authoring placement by resolving the cursor relative to the authored scene root and the selected parent using shared matrix math. The previous implementation required Main mirrors of nonvisual nodes (absent by design), reproducing `Cursor o padre no disponible` with the real Worker. Primitives, GLB and prefab placement share the corrected function; selected new nodes expand their ancestors. Floating project and statistics titles use the default pointer while keeping drag. The numeric 3D cursor position is supported; its visual helper still has no Main mirror and is not addressed by this fix. No engine changes.

## 0.10.13 — Component inspector

Restore .259 component headings (enable, copy, paste, remove), mixed-selection checkbox and explicit add section before Transform. Clipboard stays project-scoped and cameraController requires a camera; native GLB model nodes cannot add authored components. Commands still pass through the same validated scene edits; no new incremental API. DOM audit covers the header and add controls; no source engine changes.

## 0.10.17 — Single engine API

Operator confirmed .16 BUILD generates files, but the compiled editor did not start and requested a single engine import. Production editor uses the immutable `engineAPI` namespace; source entry `src/index.js`, build entry `xactora.min.js`. Existing engine modules are unchanged, one export-only entry added to avoid a cycle with `project-game.js`. Regression 957/957, 322 syntax checks, isolated Chromium project dialog and preferences pass. Local browser cannot navigate localhost; no native editor/WebGPU claim.

## 0.10.18 — Local HTTP build launch

Source ZIP releases exclude `build/`. `BUILD.bat` produces the two distribution files; `START.bat --build` generates them if missing. The generated HTML checks the file protocol before its single engine import and shows launch instructions instead of a blocked CORS request. Native HTTP delivery preserves the existing security policy. The full laboratory needs the generated files.

## 0.10.32 — Documentation and editor feature visibility

0.10.31 passed 17/17 native checks and 995/995 Windows product tests. The engine executable sources remain byte-identical. README and manual are in international English; obsolete manual anchors were replaced with current schemas and public exports. Editor graphics diagnostics reuse existing reports; no new runtime configuration or project migration. Preserve AGENTS.md and distribution exclusions. Validate the editor display with the native lab; no public license or npm publication authorized.
