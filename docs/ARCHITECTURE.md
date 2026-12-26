# Arquitectura técnica — rama 0.10

## Responsabilidades

| Capa | Entrada / código | Responsabilidad |
|---|---|---|
| Aplicaciones | `editor/public/main.js`, `editor/public/play.js`, `tools/build.js` | Autoría, UI, archivos, exportación, elección de sistemas |
| Runtime común | `src/assets/project-game.js` | `openProjectGame`, preparación de escena y assets, apertura y cierre de sesión |
| Motor | `src/engine.js` | Inicialización, proyección visual, servicios compartidos, ciclo de vida |
| Sesión | `src/core/worker-scene-session.js`, `simulation-worker.js` | Comandos, snapshots, pacing de presentaciones, cierre |
| Simulación | `src/core/simulation-worker-runtime.js`, `clock.js`, `simulation-step.js` | World lógico, Clock y sistemas de simulación |
| Presentación | `src/core/frame-presentation.js`, `src/renderer/` | Timing validado, renderer, pipeline asíncrono |
| Assets | `src/assets/`, `src/gpu/`, `src/streaming/` | Lecturas, compresión, transferencias, residencia, fences |
| Autoría | `editor/public/authoring.js`, `editor/public/inspector.js`, `editor/public/material.js` | Documentos v2, controles guiados por esquema, comandos y guardado |

La interfaz de editor no posee una simulación propia. Main mantiene un World de proyección visual, plantillas de assets y consultas locales; no debe convertirse en una segunda autoridad lógica. La cámara de viewport es un Actante auxiliar que se agrega sólo al documento de ejecución, y no se guarda ni exporta. Las herramientas sólo modifican valores de gesto separados y solicitan cambios al Worker. El Clock mide simulación y no debe depender de completar trabajo GPU. Cada instancia tiene una autoridad temporal; dos pestañas con instancias separadas tienen sus propios recursos.

## Contratos

- Escenas v2 con GUID persistente, jerarquía, TRS, componentes y referencias de assets. Ejes LH: +X derecha, +Y arriba, +Z adelante. No reutilizar una identidad de Actante destruido dentro del runtime.
- El esquema `sceneComponentSchemas`, `sceneComponentOptions` y codec `src/core/scene.js` gobiernan los componentes. El inspector trabaja sobre copias del documento de autoría y usa el codec; no modifica proyecciones gráficas directamente. Cada alta usa los valores de `createSceneComponent`. Los campos heredados permanecen ausentes. El motor también define qué valores se completan en los Render de escenas anteriores. Ver [valores iniciales y persistencia](API.md#scene-component-defaults). La validación completa de assets y topología se realiza en el cargador común.
- `.mat` es la fuente de verdad de parámetros y referencias PBR. `materialFieldSchema` y `materialDocument()` son compartidos. Guardar y recargar mediante transacción; conservar texturas si los mapas no cambian, retirar buffers anteriores mediante fences.
- Scripts usan `this.actant`, `this.dt`, `onInitialize`, `onEnable`, `onUpdate()`, `onDisable`, `onDestroy`. Los bindings guardan referencias y atributos; el origen del editor no ejecuta código arbitrario del proyecto.
- `editActants` procesa lotes TRS en una sesión pausada, valida todo antes de modificar, captura una proyección sin avanzar simulación. Componentes y topología aún requieren recarga de sesión. No usar una recarga por cada movimiento de gizmo.
- El renderer necesita timing finito y no negativo. La sesión construye el delta de presentación a partir del Clock del Worker y la última presentación efectiva. Nunca permitir que `undefined` contamine la exposición automática.
- El importador decide rango o carga completa automáticamente. No precargar binarios completos en el consumidor por comodidad. No copiar texturas ni geometría recuperable en memoria permanente sin necesidad demostrada. No introducir cachés, nuevas dependencias o downscale de fuentes como solución incidental.

## Validación

La comparación de la rama 0.10 con 0.9.259 debe conservar escenas, resoluciones, ajustes, hardware, navegador, metodología y umbrales. Medir cadencia, colas, tiempo de CPU/GPU, transferencias, estabilidad y memoria por categorías. El laboratorio nativo actual verifica escenas pequeñas y no constituye la certificación del motor completo. Mantener el A/B histórico .184 y los 16 criterios en la referencia original hasta migrarlos de manera verificable; no relajar umbrales para declarar PASS.

## Editor panels in 0.10.3

`editor/public/panel-tools.js` operates on detached authoring records, no simulation loop. `editor/editor-projects.js` provides authorized file metadata and management services. GLB metadata uses the existing range parser with a bounded JSON read; it does not create meshes, materials, or GPU resources. Audio audition uses the existing authenticated media endpoint and browser controls. These application features do not add a Clock, GPU pipeline or project-specific rules to the engine. The original preview implementation is deliberately not restored where it depended on a separate local scene and `startPreview()`.

## Distribución nativa (0.10.16)

`START.bat` invoca `tools/ensure-build.js`, que ejecuta `tools/build.js` cuando el bundle falta o está desactualizado con Node y el parser/enlazador de módulos VM nativo. El grafo de dependencias estáticas se valida antes de generar los dos archivos; las importaciones nombradas del proyecto se resuelven por identidad de módulo y se inicializan bajo demanda. No hay cambios de código en `src/`. Los cinco puntos de entrada Worker se ejecutan mediante la URL del motor unificado con parámetro de entrada; los trabajos internos de recursos resuelven sus módulos dentro de la misma instancia del bundle. El servidor conserva origen, CSP y aislamiento; sólo el editor compilado recibe el hash exacto de su módulo inline. No se relajan permisos de scripts o Workers. La distribución mantiene fuentes de proyecto externas y no reemplaza el empaquetador de juegos existente. Véase README.

## Entrada pública única (0.10.17)

`src/index.js` reúne la API existente de `src/engine.js` y las funciones compartidas de autoría, recursos y runtime. No contiene lógica nueva ni depende del editor. `src/engine.js` conserva su contrato y evita un ciclo con `project-game.js`. El único import del motor en la aplicación del editor reside en `editor/public/engine-api.js`: `import * as engineAPI from '../../build/xactora-engine.min.js'`. Los demás módulos usan esa referencia inmutable. El build sustituye únicamente ese enlace por la importación del namespace de `xactora-engine.min.js`; rechaza enlaces adicionales desde el editor hacia `src/`. Los audits históricos de bajo nivel no forman parte del editor distribuido.

### Presentation contracts (0.10.24)

`applyPresentationQuality(engine, settings, {refreshProfile})` validates the shared project settings, applies output size and internal scale and configures adaptive quality. The packaged loader already selects the initial profile and FPS, so it uses `refreshProfile:false`. The editor loads the same project presentation settings through the package loader and applies the same contract when project settings change. It owns only the canvas CSS layout and authoring preferences, not a second graphics configuration.

`engine.applySceneGraphics(before, after)` is the synchronous graphics-only update contract for a live session with scripts and physics disabled. It validates both documents, refuses physics changes, reuses the session's resolved assets and restores previous graphics settings on failure. `engine.sceneGeneration` is a monotonic scene-open counter for invalidating presentation diagnostics without accessing Worker internals. Scene `metadata` is opaque to the engine. Editor-owned viewport/cursor validation and legacy document migration are performed only in `editor/`. White-box laboratory tests may inspect internals and are not shipped in the editor bundle.

In 0.10.24 Temporal AA stored the jittered VP of the submitted history (superseded in 0.10.25). A single moving-instance frame may retain the two allocated textures, but marks their content invalid; sustained motion or other incompatible modes release them. The first compatible frame never blends invalid history. Physical visual quality and performance must be checked with the native laboratory; camera-only reprojection is not temporal super-resolution.

### Core quality and temporal resolve (0.10.25)

The temporal history is now on the stable output grid. The renderer continues using a shared jittered raster projection for geometry, culling and Hi-Z; the temporal resolve stores a separate unjittered VP from the submitted frame. Stationary cameras blend at the identical history texel, including silhouette coverage. For moving cameras the current depth approximates the unjittered ray; depth mismatch and neighborhood bounds reject unsuitable history. This remains camera-only TAA, not per-object motion or temporal super-resolution.

`TemporalAA.ensureHistory` owns allocation and rollback; `updateHistoryValidity` owns invalidation and reuses two signature arrays; `prepare` uploads uniforms and applies raster jitter. `submitted` commits the previous stable VP. The existing fallback retains one moving frame's allocation but never its pixels. No extra GPU textures or uniform bytes.

The scene codec validates metadata at the original document boundary once (v2 maps, v1 nodes). Runtime plan validation and legacy viewport metadata compatibility remain intact. `Renderer.drawSky` owns sky/video binding and encoding inside the opaque render pass. Shared mathematical clamp has exactly the same min/max evaluation semantics as its four original callers.

The source/build entry exports remain compatible. The compiler rejects any static edge from `src/` into application directories, and the editor has one engine import. White-box audits remain separate from production.

### Output-grid temporal reconstruction (0.10.26)

`TemporalAA` owns HDR history and the resolve pass. Raster dimensions follow project/adaptive resolution; both ping-pong histories use canvas dimensions. Native TAA retains same-grid behavior. At reduced resolution, the stable output pixel maps to the jittered raster sample with a confidence-weighted nearest/linear reconstruction and accumulation. Camera motion uses the depth sample's unjittered ray, rejects invalid depth and limits history contribution. This is an approximation and must be measured for ghosting and fine detail. History alpha stores depth; no additional velocity or reconstruction target. Internal-scale changes rebind views and invalidate history; output-size changes recreate it. `PostProcessing` selects actual resolved HDR dimensions for presentation and sharpening. The renderer defers the camera upload until after optional jitter, avoiding the former second partial camera write. The ordinary direct `updateCamera` call retains its upload behavior.

Per-object motion evaluation: existing packed instance matrices contain current transforms only. A robust path requires previous transforms keyed by persistent identity across rebuilds, previous skinned/morphed positions (or equivalent previous pose evaluation), a velocity attachment and reactive/disocclusion handling for transparency, particles, impostors and wind. A rigid-only approximation cannot represent deformation. At Full HD, RG16float velocity alone adds 7.91 MiB before previous transforms and write bandwidth. Do not implement a second simulation or synthesize motion on Main. Keep spatial fallback for incompatible content; a general velocity contract requires a separate measured design.


### Stable core boundary (0.10.27)

The production editor consumes the shared entry and owns presentation and authoring preferences; renderer quality, history ownership and frame scheduling remain runtime concerns. Geometry measurement is observational: the camera uniform slot used to request geometry counters is excluded from the temporal radiance signature, unlike lighting, fog and world/material revision. The post path suppresses spatial AA when temporal resolve is active without disabling sharpening or creating a new temporary settings object each frame. The existing temporal pass callback is bound once per post-processing instance. No new shader, clock, public API, or resource owner.

### Maintenance boundary (0.10.31)

`fitsTrackedBudget(resources, policy, additional)` centralizes the inclusive admission rule for optional GPU allocations: live tracked bytes (including resources awaiting retirement), pending LOD reservations and the additional request must fit the same tracked target. LOD retains its separate subsystem limit. GI, volume and TAA continue to own their targets and fallback decisions. The helper does not allocate or release resources and is not added to the public entry.

Optional GI, volumetric and spatial pipelines share the sequential validation-scope helper inside PostProcessing; an individual failure remains observable and independent. Adaptive quality applies temporary settings inside its existing try/finally and restores authored values. The lab executes the same ordered checks without a second controller or simulation clock. No shader or scene-format change.

## 0.10.35 — Shared daylight medium

EnvironmentManager consumes the same directional light selected during renderer camera preparation, with no additional light query or clock. The existing procedural sampler, cubemap prefilter and SH bake remain the only sky/IBL source. Processing and visual presets are separate. Haze maps to an internal exponential fog mode that excludes the sky; the existing volume uniform takes the same density and phase parameter when active. No new render pass, GPU allocation class or public API export. Legacy fog, weather and independent environment sources remain available.

## 0.10.36 — Maintaining the atmosphere

For a new maintainer, start at `core/scene-settings.js` (document validation and composition), then `renderer/environment.js` (atmosphere schema, appearance presets, source lifecycle and cube/SH bake). `renderer/renderer.js` selects the first active directional light and calls `syncAtmosphereSun` before `environment.prepare()`. `renderer/fog.js` packs the effective medium; `renderer/volumetric.js` and `postprocessing.js` consume the same density and phase. The editor reads the scene schema through the public engine API; it does not own another renderer or time source.

`configureAtmosphere` compares effective optical values and processing samples, not just authored fields. Haze-only edits reuse the existing sky source and linked sun. `publishAtmosphere` updates the medium, and changes source identity only when the sky needs rebuilding. `syncAtmosphereSun` limits admissions using presentation time, not a second simulation clock. Keep authored manual fallback values intact when a linked light exists. Regression tests live in `tests/environment.test.js`; real browser checks are in `lab/performance-audit.js`.

## Authored effects

The authoritative Worker owns `particleSystem` and `volumeEffect` descriptors; presentation reconciles both in the shared renderer. An emitter creates analytical particle instances, while AVI evaluates a local animated field on a single billboard. The two share the transparent pass, resource tracking and scene clock, not an emitter simulation. The editor uses the same runtime and validation in the scene and its temporary Effects preview. No engine dependency on editor modules is introduced. Legacy scene/prefab `vfx` migrates at document boundaries.

AVI admission packs only selected fields into shared storage, sorted back-to-front with alpha emitters. The existing particle shader indexes a single record for particles or an array for volume instances. Consecutive volume runs share one draw; other transparent emitters can split the runs. No new renderer, clock or pass is introduced. The renderer still traverses resident components; a million-effect catalogue would require partitioned placement/streaming and a bounded Worker working set, not merely increasing scene limits.
