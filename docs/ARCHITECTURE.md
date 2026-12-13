# Contratos vigentes de producto (0.9.185)

El núcleo .184 permanece congelado. Editor y herramientas consumen los codecs y registros existentes; una sesión Worker autoritativa, Main propietario de WebGPU y Clock global. Las escrituras capturan su destino al encolarse. El servicio local exporta el runtime intacto y comprueba el grafo estático de scripts antes de publicar. Unified Update integra regresiones de producto fuera de las ventanas de medición de núcleo. Los resultados de Node (fixtures/dobles GPU) no certifican autoría visual o ejecución física autónoma. El bake authored necesita un contrato explícito de enlace escena/asset/atlas, invalidación y ownership compatible con WGLM; no hay un formato paralelo introducido.

> Desde 0.9.4, `editor/` consume World y `core/scene.js` directamente; autoría fuera del runtime, sin segundo ECS, renderer o registro de assets del núcleo. Ver `EDITOR_094.md`.

## Entrada pública vigente

`src/engine.js` exporta la clase `xactoraengine`. `new xactoraengine()` seguido de `await init(canvas, options)` y `await xactoraengine.create(canvas, options)` inicializan el mismo runtime. El alias `Engine` conserva compatibilidad de importación. `src/xactoraengine.global.js` es una entrada clásica opcional que expone la clase original después de resolver `xactoraengineReady`, sin instanciarla ni duplicar módulos. No ejecutar automáticamente código de assets del editor. Los documentos históricos conservan su contexto de versión; ver README para el uso público vigente.


> Desde 0.9.3: `core/scene.js` es la única frontera inicial de serialización de subárboles de autoría (ver `SCENES_093.md`). World sigue siendo propietario del árbol y Renderer de los assets; sin sistema por frame ni registro persistente adicional.

> Contrato espacial vigente desde 0.9.2: `COORDINATES.md`. Mundo LH como Unity; vista GPU privada -Z; importación GLB y audio convierten solo en sus fronteras.

> Registro histórico incremental. Para responsabilidades, ABI actual y reglas obligatorias de la 0.8.1, consultar `STABILITY_081.md` como registro histórico. Las reglas vigentes están exclusivamente en `../AGENTS.md`; `CODING_RULES.md` se retiró el 11/12/2026. Los estados iniciales de 0.0.5 de abajo no describen el runtime actual.

# Arquitectura de 0.0.5

`Engine` coordina `World`, `Clock`, `Renderer`, `Physics` y `AudioSystem`. `World` registra entidades y componentes por tipo; transformaciones jerárquicas cacheadas. La implementación inicial usa Maps/Sets y arrays tipados, NO un ECS SoA completo todavía. `Clock` separa simulation fixed update del render.

`Renderer` agrupa renders por identidad mesh/material/castShadows; un buffer de instancias de 112 bytes por elemento (modelo 64, color 16, bounds 16, flags 16); uploads por tramos de transformaciones modificadas. `World.revision` invalida grupos al cambiar componentes. Recorre las instancias por frame para detectar cambios: sustituir por dirty queues en una versión posterior. Un dispatch compute por grupo compacta IDs visibles e incrementa atómicamente instanceCount del buffer indirecto; luego un draw indirecto por grupo. Hi-Z opcional por OcclusionManager (ver abajo). El radio de esfera usa una cota conservadora de escala aun con shear; geometría debe centrarse en origen. Límite de tamaño de binding del adaptador: esta versión rechaza grupos demasiado grandes, futura partición.

Grafo: shadows → occluderDepth → hiZ → visibility → opaque HDR → present. Los pases Hi-Z se omiten si no están activos o su caché sigue válida. Grafo de orden/dependencia, no aliasing automático todavía. Un render target rgba16float + depth32float, resolución interna separada del canvas. PBR simplificado GGX/Schlick, una direccional, ambient, hasta 32 point/spot sin clustering, descartados conservadoramente por volumen de influencia y frustum, con sombras de profundidad; no IBL ni transparencia. Textura base RGBA8 sRGB, normal y ORM lineales opcionales, una mip, sin compresión. Materiales con color/metal/roughness/emissive/unlit; todavía no shaders externos. Presentación SDR con Neutral, Reinhard, Linear/None (clipping) y ajuste ACES aproximado (no ACES completo). La API `createMaterial` recibe colores lineales; textura base se decodifica sRGB en GPU. El shader final hace una sola conversión sRGB según formato de salida.

`Resources` es propietario de buffers/texturas del renderer y estima bytes propios. `dispose()` libera globalmente. Todavía no hay refcount/dedupe por contenido, presupuesto real, mips residentes, ni liberación individual pública de assets; estos son hitos posteriores. Los buffers por batch y render targets al redimensionar sí se liberan/reemplazan. Contadores GPU bajo demanda o muestreo opt-in, mediante staging MAP_READ asíncrono. GPU timestamps no implementados.

Física baseline: cajas AABB (rotadas aproximadas por AABB), esferas, raycast exacto para esfera/AABB, layers/masks, triggers consultables, gravedad y colisión discreta dinámica vs caja estática; cuerpos dinámicos deben ser hijos directos de root sin transformar. No hay dinámica entre cuerpos, rotación física, solver de masa, CCD, capsule, joints ni eventos de contacto. No usar para producción.

Audio: Web Audio, un listener activo, una voz por entidad, HRTF, distancia, volumen, loop y unlock mediante gesto. Mixer, oclusión, Doppler y zonas pendientes. No se crean contextos hasta que el usuario activa audio.

Demo: cielo de color y luces en función de la hora, no simulación atmosférica. No editor, animación esquelética, agua, lluvia, partículas o GI implementadas aún. Sin dependencias npm. WebGPU requiere contexto seguro y dispositivo compatible; pérdida de device detiene y reporta error, aún no reconstruye recursos.

## Siguientes pasos

Primero validar la demo en GPU real; corregir cualquier error de WGSL/API; registrar versión de browser, adaptador, resolución y auditoría. Después implementar dirty queues SoA y resource handles/refcounts antes de aumentar complejidad gráfica. Añadir tests GPU con escenas pequeñas de visibilidad conocida y comparaciones de imágenes. No aumentar scope si hay regresiones abiertas.

## ShadowManager

Propietario lógico del depth array y uniforme de vistas, asignados por `Resources`. Reutiliza cullingWGSL con cámaras de luz y un juego de buffers auxiliares por batch caster. Cada vista sucia ejecuta clear indirect count, compute cull, depth pass; luego el opaque lee el array en grupo 2. Sin lectura de GPU en el loop. El caché se invalida globalmente por cambios de casters, por cambio de matriz o reasignación. La comparación PCF atenúa solo iluminación directa, no emisividad ni ambiente. El punto utiliza seis proyecciones de 90 grados; el filtro en bordes no es seamless. No hay cascadas ni atlas de resolución heterogénea.


## OcclusionManager

Reusa el pipeline depth-only de sombras y la profundidad principal (se limpia antes de opaque), las listas y argumentos indirectos de cámara. `render.occluder` y `render.occlusionCull` ocupan flags ya reservados en los 112 bytes por instancia, sin aumentar el stride. Prepass cull con selección de oclusores, render depth, reducción máxima (depth normal, clear=1), frustum+Hi-Z y draw indirect. El límite conservador se proyecta con ocho esquinas de una caja que contiene la esfera; si cruza near o la proyección no es válida, se mantiene. Un margen en profundidad y expansión de un pixel evitan rechazos demasiado agresivos. Se muestrean todas las celdas cubiertas del mip elegido, sin filtering. El padding de la pirámide es profundidad 1. R32Float usa layouts explícitos unfilterable-float, sin features opcionales. Cada mip se genera en un compute pass separado con vistas no solapadas. La caché requiere igualdad de matriz VP, revisión de oclusores y textura depth; se invalida conservadoramente ante reconstrucción de batches. Desactivar el sistema o no tener oclusores libera recursos de pirámide y grupos asociados. Nunca usa la lista de cámara para proyectar sombras; las físicas siguen independientes. `hiZBytes` contabiliza la textura de pirámide, no el uniforme de 16 bytes ni overhead de driver. Los tests CPU de referencia no sustituyen la auditoría real en el navegador.

### Métricas 0.0.5
Los primeros 20 bytes del buffer indirecto mantienen el ABI WebGPU; un sexto u32 guarda candidatos frustum solo en frames de diagnóstico Hi-Z. La GPU compacta instancias como antes; el CPU lee los contadores de cada batch y calcula geometría principal con metadatos de malla. Sombras usan el mismo layout, sin muestreo. Las métricas no son invocaciones reales del hardware. Los contadores por pase de sombras y prepass se dejan para profiler avanzado.

### Clustered Forward+ (0.0.6)

`ClusterManager` genera listas de candidatos en GPU sobre la misma tabla de luces y la misma cámara que el pase PBR. Cada cluster usa un contador y hasta 64 índices; overflow activa el recorrido directo sin pérdida de luces. El layout de luz y constantes WGSL son compartidos. Grilla adaptada a resolución, profundidad logarítmica y presupuesto de memoria. El buffer de luces crece geométricamente respetando límites GPU y `maxLocalLights`. Se conservan los pases de sombras y Hi-Z independientes. La asignación inicial recorre todas las luces por cluster; cacheado, listas compactas, agrupamiento por receptores visibles y culling de luces por oclusión son trabajos futuros. No duplicar el BRDF.

### Environment and profiling (0.0.7)
EnvironmentManager owns its uniform, cube and sampling state, appended to existing fragment group 3 alongside cluster data to respect the portable four-bind-group layout. The cluster manager rebuilds its render bind group when environment residency changes. Sky renders at cleared depth after opaque geometry. Shader-side IBL replaces the old ambient term when enabled. GPUProfiler decorates the command encoder only on sampled frames, recording timestamp writes on render/compute passes. It resolves all queries to one reusable buffer and maps one staging buffer asynchronously; no per-frame waiting. Engine measures wall-clock frame interval and CPU gameplay independently from renderer submit and GPU time.

### Material textures (0.0.8)
TextureManager owns material image data and stable handles; Resources owns allocations. Resident mip changes create smaller/larger physical textures and refresh dependent bind groups before freeing the old handle allocation. Sources stay in CPU, shared per exact content; budget applies to resident material image bytes only. KTX2 native formats upload as blocks; Basis adapter uses optional local codec. No camera-driven streaming or global VRAM eviction yet.

# 0.5.6 — External lighting guard for imported indirect lightmaps (B)

- Native 0.5.5 Lighting Lab: 77 passed, 0 blocking, 1 known UV2 LOD experimental failure, 8 skipped. Regional atlas 0→512→0→512→0 B; source 1708 B, geometry 172 B; exact HDR restoration and moved fallback, released. Textured bounce exact (789 rays). GPU post P50/P95 0.589824/1.966080 ms; CPU render P95 0.315 ms; 268 callbacks, no moving frames or gaps >25 ms. Compared with 0.5.4, P50 +12.50%, P95 +114.29%, CPU P95 +5.00%; independent sessions, not a controlled regression. Native 0.5.6 pending. CPU render metrics extracted from truncated console JSON, not fabricated.
- Imported indirect packages capture live import-time lighting after identity/semantic validation, not at region attachment. Reuse existing light signature fields with absolute placement. Include enabled directional/ambient lights, static/mixed point/spot lights, enabled environment source/probe identity and intensity, weather sun/ambient/environment scales, shadow strength. Dynamic point/spot lights stay realtime and are excluded. Weak identity keys avoid retaining old HDR assets. Snapshot shared by variants, regional pages and clones. WGLM v1 and authored standalone maps unchanged.
- Only active imported atlas batches capture a common live context once per updateInstances call; compare per guarded batch. Validity transitions update the existing rect buffer (zero rect = existing realtime fallback) without matrix upload, geometry recreation or shadow invalidation. No upload when validity stays unchanged; restore charts when lighting returns and placement is valid. Texture stays resident until ordinary eviction. No new GPU passes, managers, shaders or core files. CPU cost scales with relevant lights and guarded batches, native overhead unmeasured.
- Limitation: initial WGLM must be authored for current lighting. v1 does not contain portable offline scene-light signature; guard detects changes after import, including eviction, not initial compatibility or external occluder/material changes, arbitrary mutable environment internals, or per-light coverage. Whole imported indirect atlas conservatively falls back on tracked changes; no rebake or direct-light suppression. Existing direct bake snapshot unchanged. UV2 LOD remains opt-in experimental.
- Node 624/624; syntax 217. Mock GPU tests: 32 B atlas update for 2 receivers, 0 matrix bytes, 0 idle atlas bytes, unchanged caster revision; light/ambient/weather changes, dynamic local exclusion, eviction, clone and rebase. Native static GLB transport audit compares invalidated HDR to bakingLights=off, restoration to original, resident and regional. Core 85 JS, 688821→691185 B (+0.343%), per-file gzip9 238035→238634 B (+0.252%). START.bat port 8506.
- Next: native validation, existing probes for dynamic GI, safe lightmapped LOD/impostors. Portable initial lighting compatibility remains an authoring requirement. Mobile/prolonged movement certification still open; Path Tracing Baker deferred.


0.6.2: Linear GLB PNG data maps reuse direct ImageDecoder from offline transport where available; Canvas fallback retained. Existing float AO flags select zero/one/two samples. No new manager or runtime pass.

### 0.7.2 — Rain shelter

ParticleSystem reuses Engine Physics for a bounded camera-local roof query at 4 Hz game time during rain. No per-drop simulation, new shader or GPU allocation. Scope and limitations: ENVIRONMENT_072.md.


# 0.8.0 — Streaming y memoria (E)

D cerrado para el alcance básico validado: tres corridas 0.7.7, 231 aprobadas, 0 bloqueantes, 3 experimentales UV2 conocidos, 24 omitidas. Agua HDR/restauración exacta, P50/P95 iguales al PBR convencional dentro de cada corrida. Nubes P50 +62.5%, +25%, +100% en las tres nuevas sesiones A/B; coste no nulo, móvil pendiente. Alcance avanzado ambiental diferido.

- Entrada GLB/WGLM compartida y acotada; GLB por defecto usa presupuesto de fuente existente por perfil, override `maxInputBytes` y cancelación `signal`. Rechazo previo a parse/GPU y aborto de red al disponer o perder dispositivo. Cap por archivo, no RAM total, ni decodificación, ni reserva concurrente. No nuevo manager/pipeline.
- 661/661 pruebas, 219 controles JS, 86 archivos núcleo, 707349→709280 B (+0.273%), gzip9 243902→244728 B. Ver `docs/STREAMING_080.md` para límites, compatibilidad y auditoría nativa pendiente. START puerto 8800. Próximo E: memoria agregada y streaming regional; F–J pendientes. Path Tracing Baker pospuesto.


## Autoría opcional 0.9.5

`src/core/scene.js` es el codec único de autoría v1/v2 y metadata de componentes. `src/renderer/gizmos.js` es una herramienta reutilizable del motor que se acopla solo al solicitarla; usa la salida existente tras postprocessing y profundidad, sin añadir entidades o render targets. La aplicación `editor/` consume World y API, no forma parte del runtime publicado. Ver `EDITOR_095.md`.
