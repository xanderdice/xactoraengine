# 0.9.214 — Low-End Certification Alignment

> Registro histórico, no contrato actual. Reglas vigentes: únicamente `../AGENTS.md`; `CODING_RULES.md` fue retirado. Desde .255 Play es exclusivamente independiente; ver `CONTINUITY_09255.md`.


- Un módulo src modificado: FrameDiagnostics, modo diferido opcional para LoAF del import audit. 114 módulos src, 1,294,998→1,295,659 bytes raw (+661), gzip9 408,673→408,869 (+196). Sin cambios al Clock, física, protocolos, renderer o presupuestos. No nuevo Worker, dependencia o loop. Buffer browser bounded, atribución no garantiza cobertura completa.
- Gate autorizado por política, validador Best-Effort único compartido y continuidad histórica explícita. Soak recrea targets existentes antes de baseline, no excluye recursos. GPU nativa pendiente. Ver CONTINUITY_09214.md.

# 0.9.213 — Ceiling-Only / Best-Effort Runtime

- Diez módulos src modificados, mismo Clock, Worker y renderer, sin otra autoridad ni dependencias. Ring de timing 120 muestras + scratch 120 doubles (1920 B explícitos), guardas de sleeping en WeakMap sólo al dormir implícitamente. No almacenamiento duplicado de matrices o geometría. Políticas de ritmo en Clock y sesión existente; auxiliar sigue la única admisión central.
- Núcleo: 114 JS, 1,289,207 → 1,294,998 B raw (+5791); gzip9 acumulado por archivo 406,963 → 408,673 B (+1710). Sin recorte de resolución de texturas ni cambio WGSL. Adaptación de resolución de render y sombras sí autorizada. No se modifica precisión, número de iteraciones del solver ni fixture histórico. No se implementó time-slicing físico por cámara ni migración contigua; la latencia P95 de sleeping no demuestra mejora reproducible. Ver continuidad y evidencia A/B.
- Nuevo gate independiente de best-effort, mantiene reporte funcional histórico y descarte observable. La certificación física y FPS visibles requieren equipo real. AGENTS y referencia .184 conservados.

# 0.9.208 — Auditoría Low-End y recuperación

- Cinco módulos de núcleo modificados: shadows, resources, renderer, engine y lod-jobs. Una copia activa de 784 B para uniformes, feedback acotado por import, terminal LOD en pérdida/disposición; no nuevas capas, dependencias, Workers, shaders ni cambios del Clock/solver. Física experimental revertida tras paridad exacta y P95 mixto. Referencia .184 y AGENTS intactos.
- 114 JS src, 1,285,175 B (+2234), suma gzip9 405,765 B (+533), excluye editor/docs/assets/tests. 1160 casos distintos aprobados (1023 + 166, 29 repetidos, primera corrida interrumpida); 320/320 producto, 376 sintaxis. GPU física no disponible; ver CONTINUITY_09208.md. Nueva evidencia nativa y RAM global separada no sustituye memoria física atribuible, FPS, ni checkpoint Low-End.

# Xactora Engine 0.9.19 — Proyecto obligatorio y sesión local del navegador

- Eliminada la configuración global en disco: preferencias y sesión se guardan exclusivamente en LocalStorage, con claves `xeProjectName`, `xeProjectPath`, `xeProjectScene` y `xePreferences`. Los proyectos externos y `project.json` permanecen compatibles.
- Al entrar: restaurar proyecto/escena si ambos identificadores existen y el proyecto es válido; de lo contrario, mostrar modal obligatorio para crear o abrir un proyecto, con el editor bloqueado y el bucle del viewport detenido. Importar abre el selector nativo únicamente después de activar un proyecto.
- Puerto fijo de START: 8918; `npm start` conserva 8080, origen independiente. Si está ocupado, detener el servidor anterior; no hay cambio de puerto automático. Las referencias antiguas a configuración global en las secciones históricas no son instrucciones vigentes.
- Pruebas: 746/746 Node, 250 sintaxis; integración Chromium con HTTP/disco/GLB/PNG reales y almacenamiento de navegador/GPU simulados por restricciones del entorno. Núcleo 89 módulos idénticos. Sin dependencias nuevas. No incluir `validation/`. Ver `docs/EDITOR_0919.md` y `docs/CONTINUITY_0919.md`.

# 0.9.10 — Assets persistentes y materiales básicos (G/H)

- Importación acotada de archivos, IDs persistentes en project.json, movimiento/rename individual sin sobrescritura, GLB rígido reutilizando loader y codec, material PBR básico editable y asignable, reconstrucción de referencias. Texturas/audio aún archivos, no vinculados; animación/prefabs completos, play/stop y exportación pendientes. Ver `docs/EDITOR_0910.md`.
- 727/727 pruebas Node, 249 sintaxis, DOM Chromium + HTTP real + importador GLB real con renderer simulado aprobado. 89 JS de núcleo idénticos a 0.9.9; 0% crecimiento. No GPU nativa ni medición de FPS. START 8910, npm start 8080, `/editor/`. F/A/G/H/I/J abiertos.

# 0.9.9 — Proyectos locales e idiomas (G/H)

- Proyectos persistentes fuera del directorio del motor: `project.json`, `assets/`, `scenes/Main.json`; base editable sugerida `Documents/projects webgpu`. Configuración global `editor/editorconfig.json` con autoguardado y último proyecto/escena. Node local, sin dependencias nuevas ni API genérica de archivos.
- Editor español/inglés, panel assets redimensionable verticalmente, navegación real por carpetas, creación exclusiva de assets de autoría, inspector de escenas, menú contextual de entidades y SVG en menús. Assets creados aún no se importan al renderer. Guardar escena explícitamente o al cambiar, sin autoguardado continuo de escenas.
- 720/720 Node, 246 sintaxis, 942 importaciones estáticas sin ciclos/imports ausentes. 89 módulos del núcleo idénticos byte a byte. DOM Chromium aprobado para nuevos workflows mediante GPU simulada y HTTP real con puente de test. No GPU nativa ni certificación móvil. Detalles: `docs/EDITOR_099.md` y `validation/release-0.9.9.json`.

# 0.9.8 — Editor workspace, assets y reglas universales (A/G/H)

- `AGENTS.md`: reglas universales completas del operador + apéndice específico. Autorización explícita previa para dependencias, cambios mayores, destructivos, costos y riesgos. `CODING_RULES.md` complementa. Ver `docs/EDITOR_098.md` para alcance, deuda y evidencia.
- Editor: toolbar SVG CSS, expansión/restauración de viewport, biblioteca inferior con mosaico/detalle, navegación, miniaturas representativas e inspector de assets, jerarquía/escenas, reordenado/parenting sobre ECS, ajustes por grupos, fuente escalable y esquineros Ice. Una raíz activa y snapshots inactivos acotados; guardado individual JSON. Assets aún internos, sin importación externa ni render individual de thumbnails. No compatibilidad universal: WebGPU depende de navegador/hardware.
- DRY: reutiliza conversión sRGB/lineal, Worker adapter y diagnósticos. ECS admite inserción ordenada opcional de hermano; mantiene API anterior. 715/715 Node, 242 sintaxis, 930 relaciones estáticas, 0 ciclos/imports ausentes/externos no nativos, 14 grupos de cuerpos idénticos en tests/ejemplos, 0 en núcleo/editor bajo criterio exacto. No certifica ausencia de duplicación semántica. Chromium DOM GPU mock aprobado, no GPU nativa. Núcleo 89 JS, 756292→756870 B (+0.0764%), gzip9 259634→259783 B (+0.0574%), dos archivos modificados, cero nuevos managers/shaders/dependencias. Editor 62978→95451 B (+51.56%) con 3 módulos de autoría y SVG CSS, sin carga en juegos. START 8908, npm start 8080, `/editor/`. F/H y certificación nativa/móvil abiertos.

# 0.9.7 — KISS/DRY, menús, preferencias y tema PCSE (A/H)

- Reglas obligatorias para **todo el repositorio**: KISS, DRY, SOLID pragmático, YAGNI, separación de responsabilidades, fuente única de verdad y Performance First. Leer `AGENTS.md` y `docs/CODING_RULES.md`. Auditoría y deuda explícita en `docs/AUDIT_097.md`.
- Editor: Archivo, Edición, Ver, Help; layer `settings` con tema Ice/Matrix/Graphite, navegación, estadísticas, ayuda y gizmos; preferencias locales por origen. Estilo adaptado de los tokens y patrones CSS de PCSE/Scenvex, sin overlays costosos. Comandos y límites compartidos; elimina reconstrucciones redundantes. Corrección de orientación de audioListener al rebasear mundo. Reusa matemática de núcleo en gizmos y referencia CPU de skinning.
- 710/710 pruebas Node, 238 controles de sintaxis. 95 módulos, 240 relaciones estáticas, sin ciclos/rutas ausentes/cuerpos idénticos sobre umbral. Chromium DOM con GPU mock aprobado. Núcleo 89 JS, 756269 → 756292 B (+0.0030%), gzip9 259621 → 259634 B; cinco archivos modificados, cero nuevos shaders/managers/dependencias. No certifica GPU, móvil ni ausencia de duplicaciones semánticas. `START.bat` puerto 8907, `npm start` 8080: `/editor/`. F sigue abierto; validar GPU nativa de gizmos/editor antes de continuar.

# 0.9.0 — Runtime: audio (F/A)

- 0.8.3 nativa: 233 aprobadas en tres escenas, cero bloqueantes, 3 experimentales UV2 conocidos, 22 omitidas. Entrada y asignaciones decodificadas válidas, reservas finales cero. Logs conservados.
- AudioSystem: buses master/music/sfx/voice perezosos, límite central de voces 16/32/64, reemplazo seguro, desconexión inmediata y cierre idempotente. Sin nuevo manager ni shader. 674/674 tests, 221 checks, 86 JS núcleo, 713044→715434 B (+0.335%), gzip9 245770→246325 B. Ver `docs/RUNTIME_090.md`. START puerto 8900. Prueba Web Audio nativa independiente por gesto; Run All GPU, sesión larga y móvil pendientes. Path Tracing Baker pospuesto.

# 0.8.2 — Presupuesto agregado de entrada (A/E)

- 0.8.1 nativa: City 78, Mountain 78 y Lighting 77 aprobadas; total 233, cero bloqueantes, tres fallos experimentales UV2 conocidos, 22 omitidas. Logs preservados. Regresión de escritorio aprobada; estabilidad prolongada y móvil pendientes.
- ResourcePolicy contabiliza bytes fuente GLB/WGLM de importaciones activas; CooperativeWork libera la reserva al finalizar, cancelar o fallar. El lector compartido reserva longitud declarada válida y ajusta por bytes reales. No hay espera ni cola nueva: rechaza exceso de presupuesto y permite reintentar. `maxInputBytes` ya no permite sobrepasar el presupuesto agregado del perfil. No es límite de RAM real o datos decodificados.
- 667/667 tests, 219 checks; 86 archivos núcleo, 710633→711838 B (+0.170%), gzip9 245106→245482 B. Sin managers, shaders, pipelines ni trabajo por frame nuevos. Ver `docs/STABILITY_082.md`. START puerto 8802, validación nativa 0.8.2 pendiente. Path Tracing Baker pospuesto.

# 0.8.1 — Core stabilization & architecture cleanup (A)

- 0.8.0 nativa: 77 aprobadas, 0 bloqueantes, 1 experimental UV2 conocido, 8 omitidas. Entrada GLB limitada/abortada sin asignaciones rechazadas. Ciclo de vida 8092 B/28 → 0.
- Consolidación de lista de texturas, preparación de grupos y guard de propiedad; corrección de flags de mapas explícitos y rollback al fallar una máscara durante streaming. Sin features visuales, shaders, managers ni layouts nuevos. Cuatro regresiones nuevas; 665/665 pruebas, 219 checks. Núcleo 86 JS, 709280→710633 B (+0,191%), gzip9 244728→245106 B (+0,154%).
- Reglas obligatorias `AGENTS.md` y `docs/CODING_RULES.md`; auditoría, ownership, ABI y pendientes en `docs/STABILITY_081.md`. START puerto 8801. Validación nativa 0.8.1 pendiente: Run All de las tres escenas, giro sostenido, móvil y freeze API. A continúa transversalmente, E retoma presupuesto agregado tras validar sin bloqueantes. Path Tracing Baker pospuesto.

# Core architecture audit — 0.3.30 → 0.3.31

Scope: inspected source archive, module ownership, repeated helper definitions and cleanup paths, and baseline regression suite. Not a proof that no semantic duplication or dead code remains. No external runtime dependency added.

## Size baseline

Uncompressed `src/` totals 452431 bytes (0.3.24), 498638 (0.3.29), 507529 (0.3.30), 506807 (0.3.31). The full ZIP is not the shipped runtime size; examples include a 327 KiB static-world GLB; docs and tests are separate. 80 source modules in both 0.3.30 and 0.3.31. No shader changes.

## Consolidated

- `core/math.js`: one implementation of dot, Number-precision vector operations, finite vector validation and quaternion multiplication. Kept the existing Float32 output cross function because converting physics to Float32 changes its precision contract. Direct imports; old internal exports are aliases, not wrapper functions.
- `gpu/resource-policy.js`: one streaming geometry cap formula shared by procedural and static managers. Preserves pending LOD reservation and other-manager accounting. Paired managers share a visibility cache at construction rather than allocating and then replacing one.
- `gpu/resources.js`: one static mesh unregister/release operation, used by the streaming managers, impostors, GLB shared assets and LOD rollback. Skinned mesh lifetime remains under SkinningManager because its output can be shared by pose slots. The operation does not own entities or release a material it does not own.
- `assets/glb-instances.js`: GLB rollback and final-instance disposal use the same resource release code. Three clip-resolution branches now share one name/index validation implementation.
- Demo version label was stale (0.3.26) although the audit version was 0.3.30; aligned with package version.

## Remaining consolidation targets (not implemented)

1. Static GLB and procedural geometry have separate residency selection and eviction engines with shared cap and priorities. Consolidate scheduling and allocation incrementally when terrain LOD is introduced. Do not force both into a generic abstraction before cancellation, shared ownership, transition coverage and multiview contracts are defined.
2. Three Worker clients (LODJobs, VisualChunkJobs, cookTriangleMeshAsync) use different queue/cancellation/lifetime policies; only share genuinely common transport where beneficial. LODJobs does not currently have the same timeout/onmessageerror guarantees as VisualChunkJobs. Do not create a wrapper stack or unbounded global job queue.
3. GLB import and cloning own separate creation paths because asset preparation and instance cloning have different ownership. The three animation-controller routes still have distinct application paths; consolidate only after proving equivalent crossfade, 1D/2D blending and morph semantics.
4. Renderer (39 KB), skinning (28 KB), GLB importer (29 KB) are the largest individual runtime files; keep responsibilities clear rather than splitting solely by size. Several GPU visibility and shadow decisions are intentionally separate to preserve correct views. Avoid duplicating camera math and shader layout definitions in future work.
5. README repeats release history alongside CHANGELOG and docs; documentation debt does not affect runtime. Preserve history rather than removing useful API documentation without checking links.

## Regression

Baseline 394/394 Node tests; updated 398/398. Added coverage for Number precision, static resource release, shared budget including LOD reservations, shared visibility construction. 190 JavaScript files passed syntax checks. No browser/mobile execution for this maintenance version, no FPS or GPU memory improvement inferred from the small source size reduction. Input Mountain 0.3.30 report: 53 passed, 0 failed, 6 skipped; simplified HLOD 18432 → 14878 triangles, 443520 → 365332 tracked GPU geometry bytes, 0 residual, 0.245626 px estimated max projected error in the fixture (not pixel comparison). City/Character 0.3.30 reports not provided in this turn.

## Auditoría incremental 0.4.0

Se revisaron Engine, Renderer, Resources, CooperativeWork, ScriptSystem, audio, los caminos de cierre de streaming físico/visual/estático y el runner de auditorías. Se mantiene el ownership existente; no se incorpora otro manager ni otro loop. Dos JS de src modificados, mismos 83 módulos. Corrección de ciclo de vida y cancelación, no auditoría exhaustiva de duplicación semántica del motor. Se conservan todos los shaders y sistemas del renderer. Queda por validar el cierre durante imports/worker jobs activos en GPU real, recursos externos, fallos parciales del constructor después de configurar canvas, y recuperación por reconstrucción de escena. No se implementa recuperación transparente de device lost.

## Auditoría incremental 0.4.1

Revisados Engine, Renderer, LODManager y OcclusionManager: mismos caminos de compactación, layout y buffers. Dos archivos de núcleo cambian, +136 B fuente, +25 B gzip, 83 JS. No se duplica el sistema ni se agrega trabajo por frame; los cuatro pipelines preexistentes se preparan por defecto, con coste de compilación y ejecución no gratuito. Singleton bypass y modo rápido explícito conservados. Revisar coste nativo representativo y móvil antes de certificar; no se declara auditada toda la arquitectura.

## 0.4.2

Core unchanged byte for byte vs 0.4.1. The existing visual streaming audit is extended, no parallel manager or new runtime code. 606 tests, 215 syntax checks.

## 0.4.3

Core 83 JS / 667969 B / gzip por archivo 230809 B, byte idéntico a .42. Smoke reutiliza Engine y sus sistemas; el muestreo prolongado está exclusivamente en ejemplo. No duplicación de reloj, física, renderer, managers o shaders. Contrato propuesto y límites en STABILITY_043.md.

## 0.4.4

- Native 0.4.3: 232 passed, one blocking City runtime smoke timeout, three known experimental UV2 failures, 22 skipped. Mountain and Lighting Lab game/lifecycle passed (74 frames, 69 fixed steps, 28 GPU resources released, 8076→0 tracked bytes). Weather exact in all three. City timeout cause not established. No completed ten-minute sweep in supplied logs.
- Existing smoke audit now rejects hidden tabs immediately, propagates engine errors, and reports progress on timeout (same 8-second watchdog). The isolated device loss audit is attempted even after a smoke failure; the failure remains blocking. The long sweep displays active seconds and cannot be silently cancelled by audit buttons. Runtime src byte-identical; no new shaders, managers or dependencies. 609/609 Node tests; 215 syntax checks. Native 0.4.4 pending.
- START.bat 8404. City isolated smoke and Mountain completed ten-minute session are the remaining desktop validation tasks. Keep tab visible; wait for completion then download full report. Mobile remains unqualified; B–J unchanged; Path Tracing Baker deferred. See docs/STABILITY_044.md and validation/release-0.4.4.json.


# 0.5.0 — Textured diffuse transport (bloque B)

- Baseline native 0.4.4: 233 passed, 0 blocking, 3 known experimental UV2 failures, 22 skipped. Game smoke, lifecycle and weather exact/valid in all three scenes. 624 callbacks, zero moving; no completed 10-minute run. Freeze limited runtime API provisionally and advance B; long live session, mobile certification and strict UV2 diagnostic remain open. No stable/production claim.
- `prepareTexturedStaticGLBTransport` (browser/offline) and `prepareStaticGLBTransport(input,{decodedImages})` (sync, externally decoded RGBA8 Map keyed by image index) share the existing parser, geometry, transforms and transport builder. Embedded PNG/JPEG base-color, opaque rigid geometry, UV0, repeat wrapping and linear sampling at mip0. Three interior barycentric samples per triangle, sRGB decoded before interpolation, baseColorFactor × (1−metallicFactor). Reuses existing per-face linear RGB transport for planar, UV2, multibounce and probes. It is a coarse approximation, not texel-level ray-hit material sampling; high-frequency/large triangles may lose detail. No automatic bake installation or Path Tracing.
- Shared GLB source validation and browser image decoder now also used by realtime import; no new frame work, managers, shader, buffer layout or render pass. Decodes each embedded source once per bake; decoded RGBA budget 16 MiB, source budget includes per-face colors, transport budget unchanged. Browser transient decode memory is not bounded by the RGBA budget. Unsupported samplers, UV sets, transforms, texture formats, metallic-roughness/normal/emissive/AO maps, alpha and animated content rejected; runtime import remains as before. No automatic fallback to constant colors.
- Existing static GLB transport audit extended with real PNG fixture, linear interpolation analytic reference, shared face colors and direct-atlas equality, colored bounce vs black wall. Existing native GPU atlas test retained. Node 612/612, 215 syntax checks; new browser decode/native GPU audit pending. Fixture: source 344→368 B (+6.98%) plus 8 B decoded RGBA; transport 288→288 B; 789 bounce rays, red/green nonzero, blue zero and direct exact. Core 83 JS, 667969→668501 B (+0.07964%), gzip per file 230809→231022 B (+0.09228%). No measured GPU speedup.
- START.bat port 8500. Test Lighting Lab static GLB transport and Run All; keep Mountain 600 s session as remaining release gate. Next B: finish material transport and integrated atlas/material ownership/rollback, GI with LOD/impostors and dynamic receivers; then C–J. Path Tracing Baker deferred.


# 0.5.1 — Exact PNG readback candidate (B)

- Native 0.5.0 Lighting Lab: 76 passed, 1 blocking textured GLB diffuse-bounce failure, 1 known experimental UV2 failure, 8 skipped. Weather exact, game smoke and lifecycle pass. 1369 live callbacks, 29 moving, one gap >25 ms; long 600 s and mobile gates remain open. GPU post P50/P95 0.589824/2.228224 ms (different sessions, no causal regression claim).
- Actual embedded PNG decoded independently with Pillow: RGBA [128,0,0,255,0,255,0,255]. Replaying unchanged JS bake with first texel [129,0,1,255] reproduces all three reported bounce sums exactly. This is consistent with pixel readback variation; the underlying browser cause is unconfirmed.
- Shared decodeGLBImage now accepts direct:true for offline PNG. Native ImageDecoder packed RGB frame copy with no colorSpaceConversion, BGRA/BGRX swizzle and X alpha fill; release frame and decoder on all exits. Canvas path remains for runtime import, JPEG, unsupported type/API/format. Decode/copy failures propagate; no silent acceptance of altered pixels. Existing decoded-byte cap applies before copying; transient decoder memory not bounded. Strict face-color audit runs before bounce and reports backend and actual/expected face colors. No tolerance change, no new frame work or GPU resources. Native exactness not yet confirmed.
- Node 613/613 and 215 syntax checks; new mock test covers direct BGRA, budget/cleanup, unsupported format/type and existing import path. Core 83 files, 668501→669704 B (+0.180%), gzip 231022→231431 B (+0.177%). Native WebGPU unavailable in this environment; no measured speedup claimed. START.bat port 8501. Run only static GLB transport audit first, then Run All if it passes. Next: complete material transport and integrated atlas ownership/rollback, dynamic receiver GI, LOD/impostors. Path Tracing Baker deferred.


# 0.5.2 — Imported indirect lightmap pages (B)

- Native 0.5.1 Lighting Lab: 77 passed, 0 blocking, 1 experimental UV2 failure, 8 skipped. Native ImageDecoder confirmed; face error 6.623e-9, 789 bounce rays, RGB [0.6768272612,3.4024910182,0], direct irradiance exact. Weather and GPU lifecycle pass. 210 callbacks, 18 moving, 0 gaps >25 ms; the 600 s and mobile gates remain open. GPU current post P50/P95 0.589824/2.162688 ms, CPU render P95 0.295 ms; no causal comparison across sessions.
- Offline `bakeStaticGLBLightmaps(input,settings)` reuses textured transport and memory-neutral receiver page planner. Returns `admitted`, `package`, receiver count, nominal RGBA16F atlas bytes. Package v1 includes SHA-256 of the GLB bytes, indirect-only Float32 RGB pages, node/primitive identities, exact source world matrices and texel-aligned rects. Explicit authored UV2 only. The tool rejects direct irradiance/shadow mask and unsupported transport content; no bake during gameplay. A dedup rejection returns `package:null` rather than silently expanding the atlas.
- `engine.loadGLB(input,{bakedLightmaps:package})` validates source and page layout, loads UV2 for affected meshes, maps by node/primitive, allocates via existing texture manager (auto HDR encoding), uses existing `createLightmapVariant` and `setLightmapChart`. One transaction before the root becomes active; invalid source, placement, texture/tracked budget or assignment error falls back to original materials, with warning and package resources released. Existing owner model retains atlas/materials across clones and releases them at final instance destruction. Existing placement guard rejects moved charts; `bakingLights:'off'` selects realtime. No direct light or shadow suppression, new shader or per-frame system. Source signature binds the GLB, not external lighting dependencies; user must bake for matching authored illumination and geometry. Package is an in-memory API, not a serialized sidecar format; generated UV2 installation, regional streaming integration, dynamic receiver GI and full invalidation of external scene changes are pending. UV2 meshes stay on existing non-partitioned path; late rollback retains decoded UV2, so may forgo streaming/autoLOD. Auto HDR format can differ from independent maps; 1024 B is a conservative RGBA16F upper bound, not a proof of physical VRAM or independent packed-format savings.
- Tests: 615/615, 216 syntax checks. Actual GLB + existing Renderer/TextureManager with mock WebGPU: two receivers/one atlas/one variant, original and clone lifetime, move/restore, invalid identity/duplicate receiver/matrix/nonfinite irradiance/budget and failure after first chart assignment. Original material preserved and tracked fixture resources released. Native `staticGLBTransportAudit` now also imports through public API and checks HDR toggles, move fallback, restoration, commands, release. Native execution pending; no new FPS measurement. Core 83→84 JS, 669704→674745 B (+0.7527%), gzip 231431→233489 B (+0.8892%), 3 core files changed/added. No new manager or shader.
- START.bat port 8502. Run static GLB transport audit first in Lighting Lab, then all if successful. Next: generated UV2 install, package serialization and streamed residency, external bake validity and dynamic receiver lighting. Keep UV2 LOD opt-in and strict diagnostic. Path Tracing Baker deferred.

## API (offline producer → runtime consumer)

```js
import { bakeStaticGLBLightmaps } from './tools/lightmap-baker.js';
const input = await (await fetch('./scene.glb')).arrayBuffer();
const result = await bakeStaticGLBLightmaps(input, {
    selectReceiver: s => s.mesh.uv2 != null,
    tileWidth: 32, samples: 64,
    sun: { direction: [0,-1,0], color: [1,1,1], intensity: 2 }
});
const model = await engine.loadGLB(input, { bakedLightmaps: result.package });
// Check model.warnings for fallback. The package is optional.
// No direct-light replacement is inferred from indirect irradiance.
```


# 0.5.3 — Generated UV2 in imported indirect lightmaps (B)

- Native 0.5.2 Lighting Lab: 77 passed, 0 blocking, 1 known experimental UV2 LOD failure, 8 skipped. Two imported receivers share one RGB9E5 atlas (512 B), exact HDR restoration and moved fallback, zero added draws/dispatches, owner release. Textured bounce remains exact at 789 rays. GPU post P50/P95 0.524288/1.507328 ms; CPU render P95 0.365 ms. 96 callbacks, no moving frames, no gaps >25 ms. No causal timing comparison; mobile and 600 s gates open.
- `bakeStaticGLBLightmaps` now accepts eligible rigid primitives without TEXCOORD_1. The existing page planner generates UV2 once per unique geometry; the producer preserves the exact chart UVs and remapped corner indices used by that bake. Optional `layouts` in the in-memory version 1 package; authored-only packages remain compatible. No runtime unwrap or duplicate generator. GLB source hash remains mandatory.
- Import validates layout identity, typed arrays, range, geometry budget (8 MiB generated geometry), device buffer limits and receiver membership before GPU upload. Each generated vertex is reconstructed exclusively from the original corner mapping, preserving position, normal, UV0, triangle order and winding. Staged replacements commit only after every layout succeeds; invalid layout uses original geometry and realtime lighting. Shared mesh, material and texture ownership unchanged. Late atlas/material failure preserves realtime materials but can retain generated geometry; the non-partitioned UV2 path and default UV2 autoLOD restriction still apply. Budget measures logical payload, not transient JS/driver memory. Source hash does not bind external illumination. Packages are trusted authored data, not proof of chart validity for arbitrary edits.
- Tests: real GLB without receiver UV2, exact uploaded corner attributes and indices, one layout for two receivers, clone lifetime, five invalid layout cases and folded seam (4→6 vertices, same two triangles). Plane fixture geometry 140→172 B (+22.86% vs no UV2), 44 B layout payload, 1024 B nominal atlas budget unchanged vs authored fixture. Folded seam geometry 140→252 B (+80%, includes UV2). Node 617/617, 216 syntax checks. Core 84 JS, 674745→677936 B (+0.473%), sum individual gzip 233489→234337 B (+0.363%). Two core files modified, no new shaders, managers or frame algorithms. Existing native static GLB audit now covers authored and generated input, HDR toggles, move fallback, restoration, commands and release. Native 0.5.3 pending.
- START.bat port 8503. Run static GLB transport audit in Lighting Lab first. Next: persist packages (bounded format), regional residency, external lighting invalidation, dynamic receiver GI and lightmapped LOD/impostors. Path Tracing Baker deferred.

## API

```js
const result = await bakeStaticGLBLightmaps(input, {
    selectReceiver: s => s.material === 0, // example selection, not a core rule
    tileWidth: 32, padding: 3, texelsPerUnit: 2, samples: 64
});
const model = await engine.loadGLB(input, { bakedLightmaps: result.package });
// Unsupported/insufficient chart layouts fail closed offline; inspect admitted/warnings.
```


---
# 0.5.4 — Persistent binary GLB lightmap packages (B)

- Native 0.5.3 Lighting Lab: 77 passed, 0 blocking, 1 known UV2 LOD experimental failure, 8 skipped. Authored and generated UV2 both imported two receivers sharing one 512 B RGB9E5 atlas, exact HDR restoration, zero added draw/dispatch calls, moved fallback and owner release. Generated layout 44 B. Textured bounce exact (789 rays). GPU post P50/P95 0.524288/0.589824 ms; CPU render P95 0.370 ms. 175 callbacks, no moving frames, no gaps >25 ms. Timings are not controlled version comparisons. Long run and mobile certification remain open.
- WGLM binary sidecar stores exact Float32 RGB and UV2, Uint16/32 corner indices and a compact JSON manifest. Little-endian magic WLM1, manifest length, aligned payload, SHA-256 trailer. Entire file <=48 MiB, manifest <=16 MiB, existing 32 MiB logical atlas/8 MiB generated geometry limits. Read actual network bytes with a cap, validate checksum before JSON parsing and array views; then use the original GLB source hash, semantic validation, topology, budget, texture ownership and rollback path. Checksum detects corruption, not authenticity or external lighting changes. Little-endian hosts only. Input snapshot and network concatenation can temporarily duplicate CPU payload; limits are logical, not peak heap. No compression of HDR on disk beyond avoiding JSON number strings; GPU format selection remains existing RGB9E5/other supported path.
- Public `bakedLightmaps` option accepts the old in-memory object, ArrayBuffer/typed view, Blob/File or URL. HTTP/decode/integrity/semantic failures keep realtime and emit warning. No automatic URL discovery or per-frame work. Explicit sidecar path avoids a second fetch for models without a bake. No new manager, shader or GPU pass.
- Node 619/619, 217 syntax checks. Real disk roundtrip of authored and generated fixture, exact decoded values, deterministic encoding, mock GPU upload/lifetime, corruption/truncation/invalid manifest/oversized stream/stale GLB fallback. Generated fixture 2036 B vs 6552 B compact JSON with numeric arrays (-68.93%); authored 1928 vs 7697 (-74.95%). Both comparisons include metadata, not compressed JSON. No rebake required on load. Native audit now exercises binary Blob for authored and persisted URL for generated, retaining all prior HDR assertions. Native 0.5.4 pending.
- Core 85 JS, 677936→683795 B (+0.864%), sum individual gzip 234337→236596 B (+0.964%). One new codec module and one importer integration. START.bat port 8504.

## API

```js
import {bakeStaticGLBLightmaps} from './tools/lightmap-baker.js';
import {encodeGLBLightmapPackage} from './src/assets/glb-lightmap-package.js';
const result = await bakeStaticGLBLightmaps(glbBytes, settings);
if (!result.admitted) throw Error(result.reason);
const binary = await encodeGLBLightmapPackage(result.package);
// Store binary as model.wglm using fs.writeFile or a browser File/Blob.
// In a future session, load without running the baker:
const model = await engine.loadGLB('model.glb', {bakedLightmaps: 'model.wglm'});
```

The fixture `examples/assets/bake-transport-generated.wglm` is already baked; it is generated from the corresponding GLB with the exact settings in `tests/lightmaps.test.js`. The test reads it and verifies byte equality. Next: regional atlas residency for imported packages, external light invalidation, dynamic receiver GI, lightmapped LOD/impostors. Path Tracing Baker deferred.

# 0.5.5 — Regional residency for persistent GLB lightmaps (B)

- Native 0.5.4 Lighting Lab: 77 passed, 0 blocking, 1 known UV2 LOD experimental failure, 8 skipped. Binary Blob (1928 B) and persisted URL (2036 B) each import two receivers sharing a 512 B RGB9E5 atlas, exact HDR restore/moved fallback, zero extra draw/dispatch commands, owner release. Textured bounce still exact, 789 rays. Post GPU P50/P95 0.524288/0.917504 ms; live render CPU P95 0.300 ms (121 samples; performance audit line missing). P95 GPU +55.56% from 0.5.3, not a controlled comparison. 121 callbacks, no moving frames, no gaps >25 ms. Mobile and prolonged movement not certified.
- Opt-in `streamingOptions:{lightmaps:true}` with `bakedLightmaps` uses the existing StaticAssetStreaming selector and VisualStreaming regional atlas material/texture ownership. Each compatible rigid UV2 primitive remains whole, no HLOD/LOD/impostor rewriting. Shared geometry is one page per mesh; per-atlas receiver groups share variants and release their GPU atlas owner when the last attached receiver leaves, even if another atlas keeps the same geometry resident. Camera reach, existing budgets, and one shared geometry upload turn are unchanged. Authored absolute matrix is preserved across eviction, cloning and floating origin; moved charts fall back instead of reauthoring at the new transform. The base material is preserved on budget denial or allocation failure (unexpected allocation failures are reported).
- The source WGLM is read and validated in full; no HTTP range requests or network streaming. Atlas RGB is snapshotted, charged conservatively per mesh against existing CPU streaming source budget, and cleared on last asset release. Geometry upload bounded to min(8 MiB, tracked target/32); no splitting of oversized primitives. If regional preparation fails, the existing resident import is attempted within its budgets; if that fails, realtime. Regional texture denial remains until eviction/reentry; no new per-frame retry. Existing authored/generated UV2 validation remains, including conservative layout admission and full logical package limits. No automatic external light invalidation, no dynamic receiver GI, no UV2 HLOD. `streaming:false` overrides the new option. No changes to default import behavior.
- Node 622/622; syntax 217. Mock GPU tests: 0→512→0→512→0 B atlas; two distinct atlas pages over one mesh 1024→512 B while geometry stays resident; clones, transform fallback across unload/reload, origin rebasing, budget/exception fallback and CPU source release. Native audit extended with persisted URL, isolated streaming manager over actual GPU world, real HDR and eviction checks; native 0.5.5 pending. No new manager class, shader, or pass. Core 85 JS, 683795→688821 B (+0.735%), gzip 236596→238035 B (+0.608%). START.bat port 8505.


# 0.5.7 — Shared offline GI for dynamic receivers (B)

- Native 0.5.6 Lighting Lab: 77 passed, 0 blocking, 1 known UV2 LOD experimental failure, 8 skipped. Imported lightmap context changes/restoration exact, 32 B chart uploads and 0 B matrix or idle chart uploads; regional context restored exactly. GPU post P50/P95 0.524288/1.703936 ms; CPU render P95 0.335 ms. Compared to 0.5.5, -11.11%/-13.33%/+6.35% respectively (independent sessions, not controlled). Native 0.5.7 pending.
- `bakeLocalProbes` reuses the existing static transport BVH, face radiosity and environment SH/reflection baker. Up to four authored volumes, one transport preparation per group; bounded 1–4 bounces. Optional sky bounce uses face-averaged sky contribution; first-hit solar visibility remains point-sampled. SH-only by default, no new GPU resources or runtime paths. Legacy single-probe API retains reflection default. `prepareTexturedStaticGLBTransport` geometry can be used directly.
- Two probes: 1536 shared radiosity rays vs 3072 independent (-50%); 288 B SH payload. Tests compare exact independent coefficients/cubemaps, black absorption, sky bounce, budget limits and colored GLB regional contrast. 626/626 tests, 217 syntax checks. Core src byte-for-byte unchanged (85 JS, 691185 B, 238634 B gzip by previous audit method). Native diffuse probe audit extended with skinned receiver, animation seek, region exit, exact restore, resource release and no additional steady draw/dispatch/cube bytes assertions.
- Scope: probes are authored regional environment descriptors, not per-object lightmaps. Install before importing WGLM so lightmap guard captures the correct probe configuration. Probe persistence, automatic validity/lifetime under changed lighting, and large-world probe selection remain pending; no automatic WGLM initial lighting provenance, full UV2 LOD/impostor support, mobile or sustained certification. Path Tracing Baker deferred.


# 0.5.8 — Baked SH probe validity (B)

- Native 0.5.7 Lighting Lab, two complete runs: 77 passes, 0 blocking, 1 unchanged experimental UV2 LOD failure, 8 skipped each. Baked actor probe HDR, rigid equivalence, animation pose Y=.125, exit and restoration exact, no additional draw/dispatch/cube bytes, resources released. 2 probes, 288 B SH, 1536 radiosity rays. GPU post P50/P95 .524288/2.031616 and .524288/.917504 ms; CPU render P95 .330/.305 ms. Independent runs, not a controlled speedup. Lifetime 340 callbacks, no moving frames, no gaps >25 ms; no sustained/mobile test.
- `engine.setEnvironmentProbes(probes, {baked:true})` opts into existing live lighting context guard for SH-only authored probes. Install with environment enabled, under the intended lighting, before importing WGLM. Directional/ambient, static/mixed local lights, sky source identity, environment intensity, weather scales and shadow strength are checked; dynamic local lights remain realtime. Existing ordinary SH/reflection probes are unchanged. Baked reflections are deliberately rejected for this guard until their residency policy is established.
- Reuse captureBakeLighting/matchesBakeLighting and existing uniform; the probe-set identity is the last element and excluded only for the probes' own guard. Renderer passes the current context from environment.prepare through updateCamera to updateInstances, avoiding a duplicate light scan when both guarded atlas batches and probes are active. No additional scan for ordinary scenes without guards. `bakingLights:'off'` disables guarded SH without affecting ordinary environmental probes. On invalidity or restore, upload existing 784 B local-probe block once; stable frames keep existing 160 B global uniform upload only. No extra resources, shaders, passes or managers. The comparison still has CPU cost proportional to relevant lights; native cost not isolated.
- 627/627 Node tests, 217 JS syntax checks. Mock GPU test covers changed directional light, dynamic local exclusion, weather, off/on, enable/disable, rejected reflection payload, restoration, no idle block uploads, unchanged cubemap revision/bytes and resource disposal. Native probe audit now compares invalidated HDR to off with the same changed light and checks exact restore after removal. Native 0.5.8 pending.
- Core 85 JS, 691185→692577 B (+0.201%), per-file gzip9 238634→239058 B (+0.178%). Changed: src/engine.js, src/renderer/mobility.js, src/renderer/environment.js, src/renderer/renderer.js. START.bat port 8508. No new dependencies.
- Scope: this is an installation-time signature, not portable bake provenance. Probes still require explicit placement/installation, max four authored volumes; persistence can be done by the author storing descriptors and reconstructing Float32Array, but automatic package loading is pending. External geometry/material edits and arbitrary HDR in-place mutations are not tracked by this guard. WGLM initial lighting validation, safe lightmapped LOD/impostors, large-world probes, mobile and sustained certification remain open. Path Tracing Baker deferred.


# 0.5.9 — Conservative lightmapped LOD admission (B)

- Native 0.5.8 Lighting Lab: 77 passed, zero blocking, one unchanged experimental UV2 LOD failure, eight skipped. Baked SH actor dependency fallback and restore exactly zero differing channels, rigid equivalence and outside-volume behavior exact, zero additional draw/dispatch/cubemap bytes, resources released. 216 live callbacks, no moving frames or >25 ms gaps; no sustained/mobile certification. Post current GPU P50/P95 0.524288/1.441792 ms, CPU render P95 0.330 ms. Independent sessions, not a causal speedup/regression.
- Nonstreamed indirect WGLM import now admits automatic affine UV2 LOD only for a globally constant RGB page, untextured dielectric material, and geometry accepted by the existing exact rectangular UV2 simplifier. No new simplifier. Optional allocation starts after atlas admission, uses the existing LOD worker and resource reservation, and stores the approved material/atlas pairs on the shared LOD spec. Batches with variable irradiance retain LOD0 while baking is active even if they share a mesh with an approved receiver. Texture changes also reject the restricted LOD. `autoLOD:false` or `lodOptions.allowUV2:false` disables this path; `allowUV2:true` remains the existing explicit experimental opt-in for arbitrary UV2. Generic createMesh defaults unchanged. Streaming regional whole primitives unchanged.
- Lightmapped materials are mesh-LOD-only in the existing mobility policy; GLB impostor requests inspect the final material instead of the pre-bake base. No wasted jobs solely for already baked receivers; ordinary materials can still request impostors. No HDR impostor implementation, no new shaders, managers, passes or dependencies. Existing LOD visibility buffers and draw/dispatch overhead still apply when LOD is active.
- 628/628 Node tests, 217 syntax checks. New actual GLB and WGLM fixture (`bake-lod-affine`) contains two instances of the same 2048-triangle affine mesh, one uniform and one variable authored HDR page. Mock GPU test confirms one shared 2-triangle optional mesh (172 B), one eligible batch, variable batch full mesh, texture change/restore, no impostor jobs, opt-out, rejected placement, shared clone lifetime and exact resource cleanup. Expected mixed geometry submission 4096→2050 (-49.95%), single eligible receiver 2048→2 (-99.90%); these are topology counts, not measured FPS or actual native submission yet. Native audit extends `Static GLB transport GPU audit JSON` with `safeLOD` and strict full-image equality, actual GPU triangle counts, return to full resolution, no impostor jobs, resource release and draw/dispatch counts. Existing variable-atlas diagnostic retains max delta <=2 requirement; failure still explicitly reported.
- Core 85 JS, 692577→693944 B (+0.197%); sum per-file gzip9 239058→239557 B (+0.209%). Four core files changed. START.bat port 8509. Native 0.5.9 pending.
- Scope: this is limited LOD admission, not general UV2 LOD or lightmapped impostors. Keep the experimental variable-irradiance branch disabled by default. To avoid extending B indefinitely, validate this conservative path, then advance to C with unsupported features explicitly deferred (portable lighting provenance, automatic SH persistence/large-world probe selection, variable UV2 and HDR impostors, regional baked LOD). Mobile and long-session gates remain open. Path Tracing Baker deferred.



# 0.6.0 — PBR specular anti-aliasing (C)

- Native 0.5.9 Lighting Lab: 77 passed, zero blocking, one unchanged experimental UV2 LOD failure, eight skipped. Native safeLOD: 4096→2050 triangles (-49.95%), 172 B optional geometry, identical full HDR and restore, no incompatible impostors, released; +1 draw and +1 dispatch from mixed LOD batches. GPU P50/P95 .524288/.851968 ms; CPU render P95 .315 ms. Independent sessions, not a controlled improvement. Lifecycle 8076→0 tracked bytes, 28→0 resources; weather exact. No mobile or sustained certification.
- Block B closed for the conservative validated scope, not the entire original lighting roadmap. Deferred: variable-irradiance UV2 LOD, HDR impostors, regional baked LOD, portable lighting provenance, automatic SH persistence and large-world probe selection, external geometry/material invalidation. Strict variable-UV2 diagnostic remains unchanged and explicitly experimental. Path Tracing Baker deferred.
- Specular AA uses the existing PBR material uniform word: -1 Lambert, 0 ordinary PBR, .25 PBR with filtering, 1 unlit. No material buffer enlargement. Default enabled when a normal map is supplied at material creation; explicit `specularAA:true` enables geometric normal filtering, false disables it. `loadGLB` forwards optional override, undefined uses per-material default. Texture changes do not change the creation-time choice. Lightmapped variants inherit the choice, impostor materials copy the word, streaming recognizes lit .25. Existing direct Lambert bake and unlit behavior unchanged.
- Existing fragment shader computes screen-space variance from final normalized normal derivatives before discard, caps the variance at .25, broadens GGX roughness as `(rough^4 + variance)^(1/4)` capped at 1; exact original roughness if zero variance. Uses same roughness for direct lighting and IBL. No extra sampling, geometry, buffers, bindings, passes, dependencies or manager. Cost of derivatives, precision, filtering quality and temporal stability require real GPU validation; no claim of FPS improvement. This is spatial specular filtering, not TAA and not full normal-map mip variance preservation. Diffuse Fresnel can also vary with IBL roughness.
- Existing Material GPU audit now calls isolated HDR fixture: changing normal gradient must alter HDR, flat normal must be exactly unchanged, off restore exact, no draw/dispatch increase. Reports center and peak half codes, not a temporal flicker benchmark. Native shader compilation and image checks pending; Node tests check code ordering and material ABI/variant/import ownership with mock GPU. 630/630 tests, 217 JS syntax checks. Core 85 JS, 693944→694398 B (+0.065%), sum individual gzip9 239557→239750 B (+0.081%). 4 core files modified. START.bat port 8600.
- Next C: verify the actual material shader in native GPU, then prioritize missing glTF PBR material features (emissive, separate AO, tangent compatibility) and evaluate contact shadows and AA against cost. Do not add a duplicate rendering path for a feature that can share the existing renderer. Finish remaining roadmap blocks D–J with mobile and long-run release gates still open.

## 0.6.1 update

# 0.6.1 — Independent glTF ambient occlusion (C)

Native 0.6.0: 77 passed, zero blocking, one known experimental UV2 LOD failure, eight skipped. Specular AA changes 291096 HDR channels in the varying-normal fixture; flat-normal and OFF restoration are exact, zero additional draws/dispatches, unchanged 64 B material. Spatial filtering proven, temporal flicker reduction and isolated timing not measured. GPU P50/P95 .524288/.851968 ms; CPU render P95 .305 ms. Independent sessions, no causal speed claim.

- `createMaterial({aoMap,ormMap,aoStrength})` and `setMaterialTextures(material,{aoMap})` support a separate linear AO map in the red channel. GLB `occlusionTexture` uses it automatically when not shared with metallicRoughnessTexture. Shared ORM uses one sample, AO-only preserves roughness and metallic factors; strength uses existing mix and affects indirect, not direct BRDF. Existing UV0/no texture transforms/global sampler restrictions remain; unsupported AO UV/transform now fails consistently with other maps instead of silently omitting AO.
- Shared `surfaceORM` used by existing PBR and impostor capture: combines AO into existing ORM red, preserves G/B, no additional impostor atlas. Existing map uniform word encodes flags 0/1/2/3, material buffer remains 64/80 B. One extra sampled-texture binding in main PBR (binding 5; lightmap and sampler move to 6/7). Pinned white texture fallback; no new default textures or buffers. Separate AO with ORM requires one additional sample when enabled. Impostor capture samples AO, proxy uses packed ORM. Native correctness and timing not yet measured. Indirect lightmap variants retain AO, direct Lambert bake rejects AO conservatively. Safe lightmapped LOD excludes materials with AO via existing map flags. Existing texture owner/residency paths include AO, dependency snapshots track its identity.
- Embedded `material-ao.glb` fixture contains three actual PNG images, 1x1 RGBA8 each, and separate, packed, and AO-only materials. Node tests mock decode and exercise real import, texture ownership, clone lifetime, texture replacement, lightmap variants, 64/80 B ABI and cleanup. Native material audit `independentAO` loads this asset and compares the same plane under separate vs packed vs AO-only ambient, direct-only AO OFF/ON, lightmapped variants and restore. No measured native result yet.
- Local: 632/632 tests; 217 JS syntax checks. Core 85 JS, 694398→694924 B (+0.076%), sum individual gzip9 239750→239907 B (+0.065%). Six core files changed. No new managers, shader modules, passes or dependencies. Native WGSL compilation pending. START.bat port 8601. Next: emissive RGB/texture, tangent compatibility, then remaining C quality gates. Path Tracing Baker deferred; mobile and sustained certification pending.

```js
const mat = engine.renderer.createMaterial({ormMap, aoMap, aoStrength:0.5});
engine.renderer.setMaterialTextures(mat,{aoMap:null});
```
Run `Auditar materiales GPU` and check `independentAO` in Material GPU audit JSON. Full native 0.6.0 log and release metrics included.


## 0.6.3

Core 85 JS, 696784 B, gzip9 240440 B. 8 existing files changed: src/assets/glb-lightmaps.js, src/assets/glb.js, src/renderer/impostors.js, src/renderer/lod.js, src/renderer/material-policy.js, src/renderer/renderer.js, src/renderer/shaders.js, src/streaming/visual.js. Shared PBR material ABI 80/96 B; regional/resident budgets updated. No duplicate renderer, manager or shader module. Existing impostor material group reused. Local 635 tests and 217 syntax checks; native pending. See REALISM_063.md.


## 0.6.4

Core 85 JS, 696778 B, gzip9 240436 B. Only src/assets/glb.js changed: existing direct PNG decoder now shared by all GLB PNG maps. No extra manager, pipeline, shader or material ABI. 636 tests, 217 syntax checks; native pending. See REALISM_064.md.


## 0.6.5

85 JS core, 697694 B / 240737 B individual gzip9. Two core files changed: shared normal basis shader and GLB compatibility report. 638 Node tests passed, 217 syntax checks. No new resource allocations or passes. Native pending; authored tangent data still omitted, explicitly reported.

## 0.7.0

85 core JS, 697694→698576 B, gzip9 240737→241051 B. Shared weather controller, SH alpha, existing material flag and PBR shader; no new managers or passes. 641 tests, 217 checks. Native pending. See ENVIRONMENT_070.md.

# 0.7.1 — Weather rain (D)

0.7.0 native Lighting Lab: 77 passed, 0 blocking failures, 1 known experimental UV2 LOD failure, 8 skipped. Wetness reference/protected/restore/lightmapped HDR differences all zero; no added draws or dispatches. GPU post P50/P95 .524288/.786432 ms versus .524288/1.900544 ms in .65; independent sessions, no causal speedup. CPU render P95 .310 ms. Native log retained.

- `engine.weather.transitionTo('rain',{duration:5})` uses the same weather clock; preset sets rain and wetness to 1 with overcast lighting and fog. `transitionTo({rain:0},{duration:3})` stops precipitation but preserves target wetness; clear or an explicit wetness change dries it. Rain intensity in [0,1]. Default off. No automatic moisture accumulation/drying yet.
- Existing ParticleSystem, WGSL and additive/depth-tested pipeline reused; one internal emitter, no entities, per-drop CPU work, storage buffers, compute or extra render pass. One instanced draw and 96-byte uniform while admitted; 96 bytes uploaded per active frame; removed on intensity zero. Pipeline lazily initialized, shared with ordinary emitters, retained for reuse; errors reported in `rainError` and no retries until dry. Existing emitters receive priority. Density 2400 at normal quality, 800 at low tier/performance, subject to existing count, tracked resource and conservative square screen coverage budgets; 2.5% screen-height maximum quad extent. `rainInstances` is actual admitted count. Wrapped fixed-size local volume (24 x 20 x 24 units), world-aligned phase using absolute origin modulo period, boundary fading and camera-projected elongated drops. Wind horizontal velocity sampled once per emitter via existing field; depth-tested additive visual approximation. No physical collisions, splash spawning, roof/shelter detection, snow, puddles, refraction or water simulation; drops may be visible indoors. Camera movement/wind can change wrapping/fades; no claim of full trajectory continuity.
- Three local regression tests cover weather transition, memory/particle/screen admission, origin rebase, disable/release. Existing particle GPU audit now checks frozen HDR repeat, animated phase, exact off restore, full/quarter count, cap, auto screen budget, release, and 12 warmed GPU timestamp samples per on/off mode when supported. No tolerance changes. Actual WGSL compile, appearance and GPU timing still pending native run. Native audit should be run on all scenes eventually; mobiles and long-duration tests remain open.
- Node 644/644, 217 syntax checks. Core 85 JS files, 698576 → 700718 bytes (+0.307%), per-file gzip9 241051 → 241752 bytes (+0.291%). Two existing core files changed. No new manager or shader module. START.bat port 8701. Next: sheltered precipitation/splashes, accumulation, snow, clouds and water, within measured budgets. Path Tracing Baker deferred.

## 0.7.3 — Local rain splashes

Native 0.7.2 Lighting Lab: 77 passed, 0 blocking, 1 known experimental variable UV2 LOD, 8 skipped. Shelter 2400 → 0 → 2400 drops, 96 → 0 → 96 B, exact HDR inside/exit/restore; cached checks zero. Post GPU P50/P95 .589824/2.162688 ms vs .589824/1.114112 (independent sessions, not causal); CPU render P95 .310 vs .300 ms. Native log retained.

- Existing ParticleSystem gains optional camera-local splash patch (default on; `engine.renderer.particles.rainSplashes=false`). A bounded downward static collider query at 4 Hz game time, max distance 4 units, only when exposed rain count >=20. First eligible hit must have upward normal >=.99. Cache stored in absolute coordinates, suppress patch if camera moves outside its radius or height range. Reuse static hit predicate with rain shelter. No queries when dry or sheltered. Patch is a 4×4 unit approximation, fade at edges, short ballistic additive flecks generated by the existing WGSL pipeline. No per-drop collision, no new manager, shader module, textures or dispatch. One additional 96-byte emitter/draw while admitted; 120 normal/40 low requested at full intensity, after existing emitters and rain; shared count, screen and memory admission. Does not guarantee actual floor coverage, may spill at ledges or adjacent roofs, only local near-horizontal static surfaces; no accumulated puddles or physical simulation. Cached updates can lag .25 game seconds. No per-drop CPU work. No splash GPU timings yet; native audit compares rain-only vs splash on, repeat/restore, budget, cache, missing floor, dry release and 12 GPU samples each if supported. Phase comparison includes rain motion.
- Local 648/648 Node tests, 217 syntax checks. Core 85 JS, 701544 → 703387 bytes (+0.263%), gzip9 242051 → 242561 bytes, one core file changed. Native WGSL and mobile tests pending. Next: accumulation/puddles, snow, clouds and water. Path Tracing Baker deferred.


# 0.7.4 — Standing water coating (D)

Native 0.7.3 Lighting Lab: 77 passed, 0 blocking, 1 known experimental variable UV2 LOD, 8 skipped. Splash fixture: 44,511 changed HDR channels, repeat/restore/dry exact, 2,520 particles and 192 B with splashes. GPU P50/P95 .327680/1.310720 ms both modes (12 samples each), no measured overhead in fixture; not zero-cost universally. Post GPU P50/P95 .524288/.851968 vs .589824/2.162688 (independent sessions). CPU render profile missing from supplied log; particle JSON truncated after partial on state. Native log retained as received.

- `engine.weather.transitionTo('rain',{duration:5})` now targets wetness and puddles 1 alongside rain. `transitionTo({rain:0},{duration:3})` retains accumulation; `transitionTo({puddles:0},{duration:10})` drains standing water while keeping wetness. `puddles` preset is standing water without rain; `clear`/disable reset. Value [0,1], same game clock and smooth transition. Explicit weather choreography, not autonomous hydrology or evaporation. Partial weather updates retain target values.
- Existing opt-in `weatherExposure` controls standing water together with wetness and slope: smoothstep(.9,.99,meshNormal.y) on upward-facing PBR non-impostor surfaces, roughness lowered toward .045, mapped normal blended toward mesh normal before specular AA; degenerate blend guarded. No change to albedo beyond existing wetness, no direct modification of emission, no puddles on Lambert/unlit/impostor paths. Existing UV/lightmap sampling unchanged. Reuses environment SH alpha word 7, existing 160-byte recurring upload; no new material fields, textures, passes, managers or pipelines. Uses interpolated mesh normal rather than geometric drainage or elevation. Uniform film over authored exposed regions, not shaped puddles, physical water, flow, ripples, refraction or planar reflections; artists can delimit regions with material assignment. No spatial shelter for materials beyond authored exposure.
- Native fixture in material audit compares wet vs standing water, explicit PBR equivalent, mid state, dry/protected/sloped exact restoration and lightmapped variant, draw/dispatch/bytes, 12 serialized GPU timestamps per mode. Separate console line `Puddles GPU audit JSON` to avoid truncation. Native compilation, visuals and timings pending; no mobile claims. Existing experimental UV2 unchanged. Path Tracing Baker deferred.
- Local 650/650 Node tests, 217 syntax checks. Core 85 JS, 703387 → 703936 bytes (+0.078%), per-file gzip9 242561 → 242714 bytes. Two core files changed. Next: snow and clouds, water, then streaming/memory; preserve conservative gates.


# 0.7.5 — Snowfall and surface snow (D)

Native 0.7.4 Lighting Lab: 77 passed, 0 blocking, 1 known experimental variable UV2 LOD, 8 skipped. Puddles reference, repeated/restore, slope, protected/dry and lightmapped HDR comparisons exact; 500814 changed channels; no extra draws, dispatches or bytes. Wet vs puddles GPU P50 .360448/.327680 ms (-9.09%), P95 1.245184/.655360 (-47.37%), 12 samples per mode. Not a causal acceleration. Native log retained. Post profile .589824/1.507328 ms versus .524288/.851968, independent runs.

- `engine.weather.transitionTo('snow',{duration:5})` drives snowfall and snowCover to 1. `{snow:0}` retains cover; `{snowCover:0}` melts it through explicit transition. Both validated [0,1], clock and interpolation shared; clear/disable reset. No autonomous temperature, melting or accumulation simulation.
- Existing ParticleSystem mode 3 uses wrapped camera-local volume, slower fall (-2 units/sec), round additive flakes, shared wind, culling, screen/count/memory budget, same shelter query (legacy `rainShelter` controls both). 1200 normal / 400 low requested, rain before snow before splashes when mixed. 96 bytes and one instanced draw per admitted snowfall emitter; zero when disabled or sheltered, no per-flake data, texture, dispatch, new pipeline or manager. Snow/rain may coexist. Additive flakes are a visual approximation; no opaque flake occlusion of underlying color, physical collisions, snowfall visible through windows or snowdrifts.
- Existing weatherExposure opt-in on lit PBR non-impostor surfaces. Snow cover uses SH alpha word 11, upward-facing mesh-normal mask smoothstep(.5,.95,y), mixes roughness toward .85, metallic toward 0 and base RGB toward [.85,.9,.95]. Existing wetness precedes snow color; emission/normal maps unchanged by snow. No extra textures, material bytes, passes or uniform upload. Approximate surface coating, not new geometry or snow GI; baked lighting remains an approximation, no per-surface shelter detection. No claim of wet/snow impostor equivalence.
- Native `Snow cover GPU audit JSON`: reference, mid, protected/slope, repeat/restore, lightmap and resource/draw checks. `Snowfall GPU audit JSON`: phase, count, roof, cap, release and 12 GPU timestamps per mode. Both within existing registered audits; native WGSL and mobile validation pending. Local 653/653 tests, 217 syntax checks. Core 85 JS, 703936 -> 705061 B (+0.160%), gzip9 242714 -> 242979 B. Three existing core files changed. Next: clouds and open water, then streaming/memory. Path Tracing Baker deferred.


## 0.7.6 — Cloud layer

- Local 654/654 tests, 217 syntax checks. Core 85 JS, 705061 -> 706094 B (+0.147%), gzip9 242979 -> 243426 B (+0.184%), one existing source file modified. Next: open water, then consolidate conservative D and move toward streaming/memory. Path Tracing Baker deferred.


No new module or GPU resource. Existing environment shader and weather clock reused.

# 0.7.7 — Open water (D)

Native 0.7.6 Lighting Lab: 77 passed, 0 blocking, 1 known experimental variable UV2 LOD, 8 skipped. Clouds: 5176490 changed HDR channels, 2166884 mid-transition and 5168798 phase-dependent; exact repeat, restore and hidden-sky comparison; no extra GPU bytes, draws or dispatches, cube revision unchanged. Off/on P50 .458752/.393216 ms, P95 1.507328/.720896 ms, 12 samples per mode; no causal speedup claimed. Post P50/P95 .524288/2.097152 vs .589824/1.900544, independent sessions. CPU render P95 .305 ms; previous full CPU profile absent. Native log preserved.

- `renderer.createMaterial({water:true})` creates an opaque nonmetallic realtime PBR material, defaults dark teal linear RGB and roughness .12. Color and roughness configurable; existing textures, lights, shadow reception, fog, local/global IBL, batching and mesh LOD remain available. `specularAA:false` opts out of normal variance filtering, while wave footprint fade remains active. Two wave modes occupy unused material surface.w values .125/.375; 80-byte material layout, bindings and ordinary paths unchanged. Water rejects lightmaps, weather coatings, unlit/Lambert and blend/mask modes; direct regional lightmap and impostor requests reject water. Mesh LOD remains permitted. No new pipeline or shader module.
- Two analytic periodic normal waves, existing camera game clock (8-second phase repeat), world XZ period 16 units, upward-facing normal mask; derivative footprint fades undersampled waves before existing specular AA. SH alpha words 23/27 contain origin X/Z remainder, same 160-byte global update (two extra remainder operations per frame, even with no water). No extra textures, GPU buffers, per-instance fields, draw or dispatch for replacing an ordinary material. An additional water surface still has normal mesh costs. This is opaque visual water, not refraction, geometric waves, fluid/shoreline, underwater rendering, buoyancy, wind-coupled spectrum or planar/SSR reflections. Existing generic dielectric Fresnel F0=.04, not physically exact water IOR. No cloud reflection integration. Large coordinate precision depends on Floating Origin; origin packing tested in Node, native rebase visual comparison not performed.
- Optional preview `?scene=lighting&lightmaps=1&water=1`; standard audit baseline without water query flag. `Water GPU audit JSON` within material audit uses black diffuse and HDR gradient environment, compares ordinary and water materials, frozen repeat, moving phase, 8-second loop, no-reflection, restoration, draw/dispatch/bytes invariance and 12 interleaved GPU samples per mode. Native WGSL compile, HDR and GPU timings pending. Node tests exercise ABI, validation, LOD/impostor exclusion, resource release, origin packing and derivative placement. First full test run 655/656 due to old specular-AA source regex; updated to assert both branches and derivative order, final 656/656.
- Local 656/656 tests, 217 syntax checks. Core 85 JS, 706094 -> 707349 B (+0.178%), per-file gzip9 243426 -> 243902 B. 6 existing source files changed. No new managers or dependencies. D baseline completion conditional on native water validation; mobile/long-run and advanced environment scope remain open. Next: E, streaming and memory, avoiding redundant systems. Path Tracing Baker deferred.

# 0.9.5 — Gizmos WebGPU nativos y Scene Studio profesional (G/H)

- **F (personajes/animación/gameplay) sigue abierto**: 0.9.2 se reasignó al contrato espacial Unity. No se confunde la implementación previa de skinning/LOD/retarget/blend trees/controller/física con la consolidación jugable final. Retomar F tras validar esta prioridad de autoría.
- `Gizmos` opcional en el núcleo, una pipeline WGSL y pasada después de present; traslación global/local por eje/plano, rotación Euler y escala local/uniforme, snap, picking conservador, grilla XZ depth-aware, iconos de cámara/luces y wireframe. Sin crear entidades auxiliares ni activos duplicados. Buffer hasta 512 KiB, sin render targets nuevos; cuando no se crea no hay trabajo geométrico/recursos GPU/pases exclusivos. La GPU nativa debe validar la pipeline.
- `editor/` Scene Studio: layout `viewport` (`panelentity`, `panelvieport`, `panelatributes`, splitters) y `scripteditor`; inspiración Unity/Unreal/PCSE sin dependencia de PlayCanvas. RMB+WASD, Q/E, Shift, rueda, F, jerarquía, búsqueda, drag/drop, historial, inspector por metadata y tipos reales. Script editor local de texto, no ejecución ni vinculación. Paleta fija de assets, no importación general todavía.
- Escena v2 mapa de entidades por ID con parent/children/componentes, coordenadas explícitas, assets compartidos. Editor guarda v2; loader v1/v2 comparte plan, compatibilidad API v1. Inspector usa `sceneComponentSchemas`, `sceneComponentOptions` y `validateSceneComponent`; campos desconocidos no se guardan silenciosamente.
- Node 706/706, sintaxis 235. Núcleo 88→89 JS, 728293→756269 B (+3.841%), gzip individual 250448→259621 B (+3.663%). Cuatro archivos existentes modificados, uno nuevo de gizmos; sin nuevos gestores globales, dependencias ni shaders de juego. Chromium DOM con mock GPU aprobado, hardware WebGPU no validado por bloqueo de navegación. No se atribuyen mejoras de FPS ni certificación móvil. START.bat puerto 8905. Ver `docs/EDITOR_095.md` y `validation/release-0.9.5.json`.



## 0.9.11 — Auditoría focalizada de autoría PBR

- 249 JS, 933 aristas literales únicas, cero ciclos, imports relativos ausentes o no nativos detectados; no equivale a análisis semántico exhaustivo. 89 JS del núcleo idénticos byte por byte. Editor 139152→145528 B, sin nuevos módulos de producción.
- Responsabilidades: `materialDocument` único contrato de autoría; `EditorProjects` valida referencias de disco; `ProjectResources` traduce a opciones del renderer y posee materiales; `TextureManager` es dueño de handles y deduplicación; `CooperativeWork`/`ResourcePolicy` conservan reservas centrales. No nueva caché global ni código por frame.
- Revisión de fallos: color space incompatible, referencias desconocidas, rollback de carga parcial y guardado, liberación tras último propietario, cambio solo de parámetros sin releer. Deuda: caché de modelos/materiales aún retenida por proyecto, RAM de backing/decodificadores no completamente acotada, GPU nativa pendiente; ver `EDITOR_0911.md`.

## 0.9.14 — Revisión focalizada de previews

249 módulos JS, 961 aristas literales, sin ciclos, imports ausentes ni externos detectados por el análisis léxico aproximado. Núcleo byte a byte idéntico (757.785 B). Editor 158.394 → 162.479 B (+2,58%). Se reutilizan ProjectResources, parseGLB, decodeGLBImage, CooperativeWork, ResourcePolicy y API confinada assetRead; no nuevas cachés, gestores ni cargas por frame. Se corrigió el wrapper withProject para propagar el resultado y preservar su exclusión en finally. No se afirma ausencia exhaustiva de duplicaciones semánticas. El preview usa un canvas de autoría y memoria del navegador no cuantificada por el TextureManager.

## 0.9.16 — Importación de paquetes GLB

Importación en carpeta actual; carpeta exclusiva por modelo con original intacto, imágenes extraídas, materiales PBR editables y descriptores de malla, animación, skin y morph por ID/índice. Parser y receta PBR compartidos con runtime; sin dependencias. Materiales separados aún no vinculados automáticamente al modelo, GLB animado no instanciable en editor; límite 16 MiB de entrada y extracción. 741 Node, 250 checks, Chromium/HTTP real con GPU simulada, auditoría léxica 0 ciclos/ausentes/externos. Núcleo +0,0424%; no nuevo trabajo por frame ni validación nativa nueva. Ver `docs/EDITOR_0916.md`, `docs/CONTINUITY_0916.md` y `validation/release-0.9.16.json`. START 8916. Los gates de estabilidad y móvil y los bloques de gameplay continúan abiertos.


# Xactora Engine 0.9.20 — Importación binaria de archivos grandes

- Corrección del límite reportado por el operador: transferencia binaria de File/Blob, 256 MiB por archivo y hasta 256 MiB extraídos por paquete GLB, lectura binaria acotada y reemplazo por ID. Se conserva API JSON/Base64 legada de 16 MiB, proyecto obligatorio, parser, formatos, confinamiento, registro y presupuesto del runtime. No promete memoria constante ni cargar en viewport todo archivo admitido en disco.
- 747/747 Node, 250 controles de sintaxis, HTTP real de GLB y PNG superiores a 16 MiB, comparación de bytes, límite exacto de 256 MiB con archivo genérico; Chromium con HTTP real por puente y GPU/LocalStorage simulados. Núcleo idéntico; benchmark de transporte P50 149,074 → 51,011 ms (8 MiB, 12 muestras por modalidad). START fijo 8918. Sin dependencias nuevas; ZIP sin validation/. Ver `docs/EDITOR_0920.md` y `docs/CONTINUITY_0920.md`.



# Xactora Engine 0.9.31 — Control temporal de animaciones

- Operador aprobó auditoría WebGPU 0.9.30 completa, clipControls incluido. Control temporal del clip en Inspector: seek 0..duración, pausa local, último fotograma, retorno al loop nativo, sin persistir tiempo/pausa ni crear historial. Reutiliza GLB, codec y animador; no polling ni reloj adicional. No cambia formato. Preview de assets interactivo sigue pendiente.
- 775/775 Node y 252/252 sintaxis. Nueva regresión esquelética/morph, límites y liberación; integración Chromium con GPU/LocalStorage simulados. Grafo 252 módulos/960 aristas, 0 ciclos/imports ausentes/externos no nativos. Núcleo +0.1641%, editor JS +1.5800%, herramientas idénticas; cero nuevas dependencias, módulos y shaders. Seek + lectura P50/P95/P99 esquelético 0.005148/0.007186/0.040242 ms (1000 muestras, sin pose/render). Ver `docs/EDITOR_0931.md`, `docs/CONTINUITY_0931.md`.
- Nuevo gate preview3D.seekControls pendiente de ejecución física. START 8918; ZIP sin validation/. Siguiente: preview interactivo de assets y resto de roadmap, estabilidad y móviles sin cerrar.



## 0.9.207
Auditoría local, cambios acotados al transporte delta, feedback de escritura de geometría, contabilidad de texturas y diagnóstico. 1157/1157; sin modificación de física o Clock. Las variantes físicas no demostraron mejora integral y fueron revertidas. Ver [continuidad y límites de evidencia](CONTINUITY_09207.md).
