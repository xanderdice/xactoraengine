# Xactora Engine — Traspaso de conocimiento y continuidad

**Fecha:** 4 de diciembre de 2026. **Base de trabajo:** 0.9.165. **Próximo objetivo:** .166, streaming por visibilidad y caché TTL, con prioridad en consolidar un checkpoint estable. Este documento complementa el repositorio; no sustituye AGENTS.md ni autoriza por sí mismo cambios de arquitectura.

## 1. Punto exacto de partida

La 0.9.165 es el último ZIP entregado y probado físicamente. Unified Update completo devuelve `passed:true`; las 25 subsecciones Worker aprobaron. Se logró el objetivo explícito de .165 de reducir las escrituras RGBA y segmentos de importación a menos de 32 ms. No obstante, el indicador `coldRafUnder100ms` quedó en false (133,37 ms durante una espera asíncrona GPU), y el incremento normalizado de heap de recarga prácticamente no mejoró. El último asistente propuso aceptar .165 como checkpoint funcional con esa salvedad y no inició .166 porque el usuario había condicionado el avance al resultado. El usuario ahora quiere trasladar la conversación y llegar a un checkpoint estable. No afirmar que .166 existe ni que la estabilidad 1.0 está certificada. El prompt adjunto pide continuar desde este punto, no repetir .155–.165 ni reiniciar el proyecto.

### Archivos para adjuntar al nuevo chat

1. `xactora-engine-0.9.165.zip` (base indispensable, 2.822.081 B, 750 entradas, verificación ZIP sin errores).
2. `xactora-unified-update-0.9.165.json` (auditoría física indispensable, 482.707 B).
3. `krampus.glb` (34.116.444 B; necesario para repetir la prueba real de importación; no incluir en ZIP del motor).
4. Este documento y `Xactora_0.9.165_Prompt_nuevo_chat.txt`. Opcionales: informes .163/.164 para comparación, parche .164→.165 y registro de consola original .162.

### Integridad verificada al preparar el traspaso

| Archivo | SHA-256 |
|---|---|
| ZIP .165 | `62163e7a380605be57105510409008a09ad23d55494d4bc37dd41bfe09c599da` |
| AGENTS.md dentro de ZIP | `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e` |
| src/core/clock.js | `476d8d32dcdc2b33af13d8c3b933a42fd5b0ef4fa60b0a21a984d18b582862c3` |
| JSON .165 | `0372bbf7ca006ee545e486c56d2883a7bd6885115126df78975d50579e49ccd6` |
| Parche .164→.165 | `9d5dbd8dc169bcccab662cb104e2d46ab77031ab1cb4a891803fe2e5fabf6b9e` |
| krampus.glb | `b184170bca22ac4bf84e46b2f8a93b7eece894e1327d1ffa94ad7ddce59f1188` |

En este traspaso se inspeccionaron el ZIP, AGENTS.md, documentación y archivos relevantes de streaming, además de parsear los JSON físicos disponibles. No se modificó el motor ni se ejecutó nuevamente la suite de regresión; los resultados de tests de entrega provienen de su documentación. No confundir una prueba física del operador con una simulación de GPU. Si el usuario aporta un ZIP más reciente o modifica legítimamente AGENTS.md, verificar la nueva base y no restaurar archivos antiguos por cuenta propia.

## 2. Reglas permanentes y proceso de trabajo

- AGENTS.md es de edición exclusiva del usuario. Leerlo íntegro antes de programar. Nunca editar, borrar, renombrar, sustituir, regenerar ni incorporar decisiones particulares allí. Verificar SHA-256 antes/después. Los cambios de funcionalidad van en documentación técnica, README, CHANGELOG, roadmap y continuidad.
- Máxima calidad, mínima complejidad, cero redundancia injustificada. KISS, DRY, SOLID pragmático, YAGNI, SoC, SSOT, Clean Code, Fail Fast, Secure by Design, Composition over Inheritance, Least Privilege. Reutilizar lo existente. No crear managers paralelos, capas vacías, soluciones específicas para demos, compatibilidad obsoleta ni refactorizaciones por estética.
- Solicitar autorización explícita antes de nuevas dependencias, servicios externos, cambios significativos de arquitectura, tecnologías/herramientas, patrones complejos, refactorizaciones masivas, incompatibilidades, eliminación de funciones, cambios destructivos, costos, riesgos o hardware adicional. Las correcciones ordinarias coherentes con la arquitectura no requieren aprobación individual. Ante una anomalía material, no ocultarla; detener la fase que requiera autorización, proponer solución simple y sus riesgos.
- JavaScript ES Modules y WGSL nativo; sin TypeScript. Node >=20. Comandos reales de package.json: `npm test` (`node --test tests/*.test.js`), `npm run check` (`node tools/check.js`), `npm start` (`node tools/server.js`). `START.bat` en Windows. `XACTORA_KRAMPUS_GLB` habilita la prueba opcional con el GLB original; revisar código del test antes de ejecutar.
- Auditar antes/después. Entregar ZIP completo versionado y parche incremental, verificar que el parche reproduce los archivos finales, sin `.git/`, `validation/`, ni GLB externos de prueba. Mantener tests y documentación. No modificar tolerancias para conseguir PASS; no afirmar resultados no ejecutados. Actualizar versiones coherentemente en archivos pertinentes y documentación. Informar cambios concretos, métricas y límites.
- Unified Update Lab existente, una acción «Ejecutar todas las pruebas», progreso y un JSON descargable. No multiplicar laboratorios ni exigir copias repetidas de logs. Pruebas focalizadas opcionales. Diferenciar resultado funcional, objetivos de rendimiento y hardware realmente probado.

### Lectura inicial obligatoria en la base .165

`AGENTS.md`, `docs/CODING_RULES.md`, `docs/ARCHITECTURE.md`, `docs/COORDINATES.md`, `README.md`, `CHANGELOG.md`, `docs/PROJECT_DECISIONS_HISTORY.md`, `docs/ROADMAP_1_0.md`, `docs/CONTINUITY_09165.md`, `docs/CONTINUITY_09164.md`, `docs/CONTINUITY_09163.md`, `docs/CONTINUITY_09162.md`, `docs/CONTINUITY_09161.md`, `docs/TEXTURES_09160.md`. También `docs/CONTINUITY_09155.md`, `docs/EDITOR_09155.md`, `docs/CONTINUITY_09148.md`, `docs/EDITOR_09148.md`, históricos `docs/CONTINUITY_0970.md`, `docs/EDITOR_0970.md` y contratos pertinentes. Revisar código y tests afectados. Todos los documentos históricos deben interpretarse según las decisiones vigentes; la selección Main/Worker para gameplay está revocada desde .148.

## 3. Identidad y arquitectura permanente

- Motor propio Xactora Engine; Actant (inglés) / Actante (español). Editor profesional estilo Unity/PlayCanvas, API componentes y ECS interno, composición, jerarquía, scripts, prefabs, serialización y eventos. Meta: máxima calidad y rendimiento en celulares de gama baja, escalable a hardware potente; optimizaciones del núcleo para cualquier escena y asset, no sólo demos.
- Ejes LH estilo Unity, +X derecha, +Y arriba, +Z adelante, metro; gravedad -Y. Consultar COORDINATES: conversión GLB RH→LH en frontera una sola vez. Matrices column-major, vectores columna y quaternions xyzw; audio Web Audio en frontera correspondiente.
- Lifecycle `onInitialize`, `onEnable`, `onUpdate()`, `onDisable`, `onDestroy`; `this.actant` y `this.dt` en segundos, no `this.entity`, no dt como parámetro ni reinstaurar fases script redundantes. Clock autoritativo global por sesión; script/física/render con frecuencias independientes. Simulación en tiempo real mientras la CPU pueda sostenerla; omitir presentaciones antiguas en vez de frenar gameplay o acumular colas infinitas. No cambiar Clock sin autorización.
- Worker-only Gameplay desde .148: no selector convencional/multihilo, no fallback de juego en Main. Main posee WebGPU, Web Audio, input nativo, reconciliación/presentación, autoría y planificador visual. Worker de simulación tiene World autoritativo, Clock, scripts, física, animación lógica, cámaras y topología. Workers de recursos existentes preparan GLB, raster y geometría; transferir ownership, cancelar trabajos, no afirmar zero-copy global (decode, driver y structured clone pueden copiar). Referencia Main en tests ABBA es oráculo, no otro modo de juego.
- Admisión de presentación antes de producir snapshots, intercambio acotado, polling ligero cuando no se admite render; no esperar GPU desde paso fijo. Recursos GPU de Main se retiran después del fence de los trabajos que los usan; contabilizar retiro pendiente y compartir por ownership. Nunca reutilizar GUID de Actant destruido en la sesión. Distinguir identidad lógica authored, identidad de runtime y residencias visuales: expulsar una celda no equivale a destruir/recrear el Actante lógico. Mantener invariantes de reimportación y cambio de escena.
- `.mat` es fuente de verdad; resolver por GUID contra registro del proyecto al cargar, refrescar derivados sólo cuando cambian. No duplicar assets pesados. Reimportación explícita conserva GUID y reemplaza derivados con validación, invalidación de caché y retiro seguro. No reinstaurar rutas legacy.

### Directrices de memoria y calidad (decisiones del usuario)

**Heap JS como memoria de paso y lógica, nunca como almacén persistente de binarios recuperables sin consumidores.** Mantener el mínimo de memoria necesario; liberar referencias a geometría/texturas/buffers cuando termine transferencia y nadie más los necesita. Usar scratch acotado, Transferable y reservas explícitas, no forzar GC ni I/O por frame. Los datos indispensables para consumidores activos (p. ej. skin/morph, colisión, datos procedurales o de restauración sin backing) necesitan contrato de vida útil seguro; no destruirlos a ciegas. Las fuentes recuperables persistentes deben poder reconstruirse sin copias residentes injustificadas. Medir heap, reservas CPU, fuente explícita, GPU contabilizada, temporales y retiro por separado; categorías solapadas no se suman. Heap reportado no equivale a RAM física total; GPU contabilizada no es VRAM de driver. iGPU usa RAM compartida.

**Cero reducción automática de dimensiones de texturas** desde .160. Mantener todas las dimensiones originales (4/8/16/32K), baseColor, normal, metallic, roughness, etc.; sólo escalado/límite explícito del usuario en configuración. Ahorrar mediante compresión nativa BC/ASTC, residencia/streaming y presupuesto, no reducir píxeles a escondidas. Si formato/hardware/presupuesto no permite resolución completa, fallback legítimo cuando cabe o error explícito; no fingir soporte de virtual texturing. BC7 modo 6 nativo WGSL, sRGB color/emisivo y lineal normal/datos. Persistir KTX2 con receta de caché y original intacto. Recarga reutiliza el cache, reimportación explícita regenera. El futuro VT deberá conservar fuente completa y política de calidad, no confundirlo con mip downsizing automático.

Posiciones geométricas siempre float32x3. .163: normales SNORM8x4 y UV float32x2 (24 B) o float16x2 exacto (20 B) según representabilidad. No aproximar UV indiscriminadamente en mapas grandes. Tangentes derivadas por shader. Mallas esqueléticas/morph, pequeñas y páginas de streaming mantienen layout completo 32 B según contrato actual; no generalizar compacto a ellas sin pruebas. Originales GLB intactos.

## 4. Evolución reciente y alcance implementado

| Versiones | Hito |
|---|---|
| .132–.141 | Checkpoint inicial, Worker experimental→estable, protocolo de identidades/topología/recursos compartidos, skin/morph. |
| .142–.148 | ABBA, inspección/audio/topología dinámica, prefabs diferidos, cancelación y streaming espacial, unificación; .148 Worker único para juego. |
| .149–.155 | Toolbar Play/Stop, estadísticas y diagnóstico, editor de scripts nativo, JSON/MD/TXT, dependencias y layout. |
| .156–.159 | Pacing, recursos y preparación de importación; ver continuidad específica para cada cambio. Perfil real UHD 605. |
| .160 | Compresión nativa BC7 y KTX2; regla de resolución original; eliminación de downsizing automático. |
| .161 | Reimportación con identidad estable, persistencia, subida geométrica cooperativa, inventario GPU central y mejora reconciliación. |
| .162 | Lectura KTX2 por rangos 1 MiB, liberación de copias CPU persistentes, timeline de memoria. Editor real .161→.162: heap observado ~71,65→7,42 MiB, fuentes CPU ~64 MiB→8 B, GPU BC7 intacta. |
| .163 | Vértices compactos, scratch 256 KiB transferible, 4.246.464 B menos en Krampus. Subida geométrica acotada; mayor pico heap inicial motivó .164. |
| .164 | BC7 por bandas, buffers GPU auxiliares 2×256 KiB, raster por regiones, escritura incremental OPFS/KTX2, sin BlobJoin completo; mip pirámide temporal en GPU, BC7 regional bit-exact en fixture físico. |
| .165 | Bandas RGBA adaptativas 128 KiB inicial/256 KiB máx, fence por 256 KiB pendientes, scratch raster transferible y lector reutilizable KTX2 de 1 MiB (BYOB/default stream), objetivos temporales explícitos separados de PASS funcional. |

### Implementación .165 a preservar

`src/assets/texture-transfer.js`: límite común raster y lectura acotada exacta, devuelve backing de BYOB cuando cambia propiedad; fallback copia al scratch y valida EOF. `src/assets/glb.js`: scratch raster por sesión, Worker de recursos devuelve el backing; VideoFrame.copyTo y Canvas getImageData (este último sí asigna una banda temporal); reservas conservadoras del decode nativo y bandas. `src/gpu/textures.js`: adapta altura de banda según duración medida (halve/grow tras ocho rápidas), mínimo una fila; cede presupuesto antes/después y sincroniza cuando corresponde. No puede garantizar tiempo de una llamada indivisible de navegador/driver. KTX2 cache persistente usa rangos y valida versión/tamaño/longitud, no serializa scratch hacia servicio. `editor/projects.js`, `editor/main.js`, `src/assets/project-game.js` y OPFS de lab consumen lector. Mantener receta `bc7m6-v1`, mips y escritura incremental .164. No hay evidencia de que el decode nativo del navegador jamás mantenga imagen completa internamente.

## 5. Auditoría física .165 (datos del informe original)

Global PASS, 16 casos CPU, 70 cámara, 4 estrés, 600/600 pasos Worker durante bloqueo Main de 10 s, 0 pérdida en esa prueba. 25/25 subsecciones Worker directas; 9 escenarios escalabilidad medidos. Recorrido recursivo del JSON: ningún `passed:false`, ningún `validationError` no nulo. **Esto no implica que todos los `performanceTargets` sean true.**

| Medición | .163 | .164 | .165 |
|---|---:|---:|---:|
| Importación fría, s | 15,349 | 13,379 | 10,922 |
| Recarga KTX2, s | 2,677 | 2,707 | 2,122 |
| Heap frío pico muestreado, MiB | 241,09 | 129,82 | 79,08 |
| Heap recarga pico muestreado, MiB | 208,13 | 122,74 | 102,51 |
| Mayor tramo frío, ms | 41,94 | 68,395 | 14,12 |
| Mayor intervalo rAF frío, ms | 999,315 | 99,99 | 133,37 |
| Mayor intervalo rAF recarga, ms | 99,93 | 33,585 | 17,69 |

.165: heap frío 82.916.607 B; inicio 17.727.980 B, incremento 65.188.627 B (62,17 MiB). Recarga 107.494.082 B; inicio 73.068.735 B, incremento 34.425.347 B (32,83 MiB). .164 incrementos 81,35 y 32,91 MiB respectivamente. Reducción normalizada fría 23,57%; recarga prácticamente igual (0,23% menor), NO afirmar caída drástica normalizada ni condiciones iniciales idénticas. Las muestras son cada ~100 ms y no capturan picos subintervalo; no se fuerza GC. Tras liberar, el heap puede seguir alto por GC/historial del lab, sin que necesariamente sea fuga; verificar consumidores y crecimiento repetido. El dato de 7,42 MiB de .162 era editor en reposo, no heap del laboratorio .165. No hay medición nueva de heap final del editor .165 aportada aquí.

### Último objetivo temporal pendiente

`performanceTargets` de .165: `coldMaxSliceUnder32ms:true`, `coldRGBAWriteUnder32ms:true`, `warmMaxSliceUnder32ms:true`, `warmRafUnder100ms:true`, **`coldRafUnder100ms:false`**. No hay Long Tasks registradas (supported=true, entries=[]). Mayor operación síncrona fría `textureHashStart` 12,575 ms; `textureRGBAUpload` 780 escrituras, acumulado 69,515 ms, máximo 0,345 ms; tramo máximo 14,12 ms. Mayor intervalo rAF 133,37 ms, durante espera `textureRGBAFence`, no prueba de que fence sea causa. Su inicio fue 87.120,075 ms dentro del intervalo 87.032,835–87.166,205; inicio instrumentado 0,03 ms. Esperas GPU/Worker son asíncronas, no sumarlas a bloqueo CPU. Máximo wait fence RGBA 62,995 ms. Recarga mayor tramo 11,265 ms, writeTexture de disco 0,415 ms máx. No perseguir fluctuación aislada sin reproducir ni maquillar objetivo. Repetir un ensayo frío/recarga si se requiere certificar estabilidad temporal; si se reproduce, diagnosticar con timestamps y esperas existentes. No volver a reescribir compresor por defecto.

### Krampus, memoria y calidad

- Archivo 34.116.444 B; 800.000 tris, 530.808 vértices. Stride 24, 12.739.392 B vértices + 9.600.000 B índices = 22.339.392 B (21,30 MiB), antes 26.585.856 B. Ahorro 4.246.464 B (4,05 MiB). No se ha reducido geometría base ni índices.
- Tres mapas 4096×4096 original=virtual=residente, baseMip=0, BC7 1 sRGB + 2 linear, 22.369.648 B cada uno (13 mips); total 67.108.944 B. KTX2 total 67.110.288 B con metadatos. Fallback CPU/GPU 8 B. Sin fuente BC7 CPU persistente; sin geometría estática fuente contabilizada en este ensayo. No extrapolar a todo tipo de asset.
- Inventario lab antes=después **objeto exacto**: 10.042.816 B, tras carga 99.491.264 B (~94,88 MiB), geometría total 22.354.848 B, compresión residente 67.108.944 B, render targets 10.013.764 B, fallback 8 B y otros 13.700 B. Retiro y compresión temporal 0 al finalizar. Pico GPU muestreado 167.124.292 B (~159,38 MiB), temporales 90.002.788 B (~85,83 MiB). No equivale a consumo del viewport de editor ni VRAM física.
- Perfil `auto`, tier `medium`, memoryHint 4, target 60: fuente entrada 64 MiB, decoded 128 MiB, texture 96 MiB, tracked GPU 256 MiB, LOD 32 MiB. Preservar presupuestos. Pico entrada reservado 60.702.300 B (57,89 MiB), decodificación 67.633.152 B (64,5 MiB); recarga decoded 43.571.712 B. `accountedBudget.passed:true`.
- 768 lecturas scratch raster 262.144 B, 780 writes (131.072–262.144 B), 3 crecimientos, 0 reducciones; 840 trabajos Worker sin fallos (frío). Recarga 3 cache hits, 0 RGBA writes, 93 rangos reutilizados, 67.108.944 B leídos, 1 MiB máximo pendiente, 0 fuente CPU BC7, 66 trabajos Worker sin fallos. La recarga todavía lee/prepara GLB completo.
- `nativeVertexPacking`: 20 y 24 B aprobados, error posición/UV=0, error máximo componente normal 0,0031496137. No es auditoría visual de todos los materiales. `nativeTextures.regionalCompression`: 2 fixtures 512×516 sRGB y linear normal, 10 mips cada uno, 353.136 B comparados por fixture, 706.272 B en total, bitExact=true ambos. No afirmar certificación bit-exact de toda imagen arbitraria sólo con fixtures. BC7 modo 6 no equivale a encoder general de todos los modos.

### Rendimiento Worker y backlog medible

| Actantes | Variante | Envíos/s | Fixed steps/s | Pack medio ms | Reconcile medio ms | Tiempo sim descartado s |
|---:|---|---:|---:|---:|---:|---:|---:|
|1000|estático|47,971|59,975|0,845|1,126|0|
|1000|físico|33,491|60,119|0,630|1,116|0|
|1000|animado (83)|17,993|60,016|2,493|5,535|0|
|2500|estático|41,986|59,998|1,820|1,307|0|
|2500|físico|23,494|22,715|1,517|4,309|0,571|
|2500|animado (208)|9,990|59,956|6,368|15,304|0|
|5000|estático|43,446|59,998|3,268|3,132|0|
|5000|físico|13,496|13,290|3,581|11,767|0,933|
|5000|animado (416)|4,997|59,991|13,257|29,103|0|

Envíos/s no son FPS de scanout. PASS de escalabilidad significa prueba completada, no alcanzar 60 fps ni eliminar pérdida de simulación. Fixed rate usa tiempo de productor Worker (corregido .161), no ventana Main. Pico runtime muestreado entre fases ~67,96 MiB heap. ABBA 139 Actantes: Main ref 55,45 vs Worker 58,71 envíos/s (+5,87%), fixed 60,003 vs 59,997 Hz; frame P95 25,61→18,45 ms (−27,96%), CPU submit P50 1,0925→1,1625 ms, primer envío 14,225→191,908 ms; GPU idéntica 10.078.044 B. GPU pacing cola 4: 59,989 y 59,451 envíos/s; cola 2: 49,980 y 59,864. No afirmar mejor rendimiento universal con Worker. Física masiva y reconciliación animada siguen siendo cuellos importantes, no introducir cambios ahora para arreglar todo a la vez.

### Pruebas de entrega .165 (según docs/CONTINUITY_09165.md)

1.043/1.043 Node, incluyendo ciclo opcional Krampus con disco real y GPU/decoder dobles; 317 archivos JS de sintaxis; Chromium PNG/JPEG 512×516 en cinco franjas exactas y Blob BYOB/default stream, `tests/runtime-entry.py` PASS. No equivalen a ejecución física por sí solas; el informe de operador posterior certificó WebGPU/OPFS del lab dentro de su alcance. No se repitieron en este traspaso.

## 6. Próxima tarea: .166 — Streaming por visibilidad + caché TTL

El usuario quiere checkpoint estable y evitar prolongar indefinidamente optimización aislada. El plan acordado es .166 después de la validación .165; el último asistente no inició .166 por el indicador rAF pendiente. Mantener .165 como base reproducible. El nuevo prompt expresa autorización para avanzar en el alcance ordinario indicado, sin dispensar AGENTS.md. Si una modificación implica arquitectura significativa, obtener permiso antes de implementarla.

### Estado real de código que evita duplicaciones

Existe `src/streaming/visibility-priority.js`: `StreamingVisibility`, `StreamingHint` visible/outside/occluded, `classifyStreamingBounds`, `requestPriority`, `chunkDirectionHint`, `cameraReach`. Es explícitamente **hint de planificación, no veto de residencia**; clasificador conservador, near objects normales aun detrás de cámara, no GPU readback, ni decisiones físicas. Occluders CPU acotados (hasta 128 visitados/8 candidatos, intervalo 100 ms) y caché por firma. Existe `src/streaming/visual.js` `VisualStreaming`: mapas tiles/pending/errors/blocked, jobs, budget, release, prioridades, material y lightmaps compartidos, ownership; `src/streaming/static-assets.js`, hierarchical/simplified pages, chunk jobs. `Engine.updateStreaming(camera)` coordina. `ResourcePolicy` y `Resources` ya centralizan presupuestos y retiro. Hay que leer el código completo vigente, no asumir que falta todo.

Prueba espacial .165: HTTP GLB real 334.608 B; 2 requests/1 cancelación, 2 pasos durante descarga; 1 Worker de particionado, 660.152 B transferidos, 36 páginas; máximo 1 commit/tick en fixture, 4 cargas/4 descargas, 25.900 B retirados tras fence, 34 pasos/34 envíos, pérdida=0, celdas visuales excluidas de simulación, liberación final PASS. Hoy existe descarga GLB monolítica y fuentes de páginas CPU para recarga mientras template reside; no afirmar HTTP ranges por celda ni VT. Verificar responsabilidad exacta en fuentes.

### Alcance propuesto (diseño a validar al leer código)

- Reutilizar el planificador, identidad y contabilidad existentes. TTL/histeresis de residencias visuales no visibles para evitar descargar/recargar al girar cámara repetidamente; dimensionar TTL y capacidad con mediciones, no hardcode arbitrario universal ni crear otro reloj global. Configuración acotada en política existente; elegir valor justificado y documentarlo. Presupuesto manda sobre TTL: expulsar frías si se necesita espacio, nunca superar límite por caché, tener en cuenta bytes retirándose y trabajos pendientes.
- Visibilidad prioriza carga; no expulsar inmediatamente lo ocluido ni confundir frustum con innecesidad física, audio, sombras, reflejos o consumidores de assets. Evitar falsos negativos y pop-in: precarga conservadora por proximidad/cámara/alcance; conservar objetos inminentes y distinguir estados wanted/cached/retiring. Tratar teletransporte/cambios de cámara, ida/vuelta, culling desactivado y ausencia de cámara. No añadir readbacks GPU bloqueantes ni escaneo completo por frame. No cambiar topología autoritativa de Worker ni crear Actantes duplicados. No reutilizar GUID destruidos; instancia visual y Actante lógico son conceptos diferentes.
- No cargar asset completo de disco cada frame. Recuperación bajo demanda con identidad persistente, cancelación/coalescing y backpressure; reusar KTX2 persistentes y fuentes disponibles. Mantener recursos compartidos mientras exista consumidor; liberar únicamente según ownership/fence. Evitar retener binarios recuperables en heap para TTL. Si hace falta nuevo formato de páginas persistentes, cambiar protocolo/arquitectura o nueva infraestructura, proponerlo y pedir autorización antes; no mezclar esa migración con una política TTL simple.
- Revisar que cambio de escena/Stop/disable/reimportación/undo invalide correctamente caché y jobs; no dejar residentes huérfanos, no cargar dos veces la misma clave, no permitir un completion tardío resucitar recursos expirados. No alterar dimensiones texturas ni aumentar budgets, ni cambiar Clock/layout/codec.
- Integrar pruebas a Unified Update existente y suite Node. Pruebas deterministas con reloj inyectado si ya existe infraestructura: TTL hit antes de vencimiento, expiración y reactivación, giro oscilatorio/cámara rápida, presión de presupuesto y expulsión, objeto compartido con otro visible, cancelación durante carga, unload/retire fence, disable y cambio de escena, ausencia de fugas y de GUID reutilizados. Prueba física con HTTP GLB real, escenario que muestre reducciones de cargas/descargas sin degradar visibilidad/iluminación ni ralentizar simulación. No ocultar artefactos ni pérdida de datos de juego.
- Medir baseline vs nuevo: hits/misses, solicitudes evitadas, cargas/descargas, bytes GPU residentes/retiring, memoria CPU y reservas, TTL expirados, commits y cancelaciones, latencia desde entrada en visibilidad a residencia, FPS de envío y fixed Hz, variación de cámara. No prometer ahorro si TTL aumenta working set; informar tradeoff. Mantener 25/25 subsecciones Worker actuales y todas las pruebas de texturas/importación.

### Criterios de checkpoint y orden posterior

1. Estabilizar .166 acotada, probar en Lenovo con mismo perfil y GLB; incluir repetición del caso de 133 ms si es pertinente. El objetivo explícito es checkpoint funcional estable, no postergar indefinidamente por una fluctuación no reproducida. Para declarar requisito rAF <=100 ms logrado, hace falta evidencia física; si excede, registrar con contexto, no cambiar el criterio silenciosamente. Verificar visualmente cámara/giro, carga/reapertura/reimportación, Play/Stop y editor. Separar objetivos funcionales y de rendimiento.
2. LOD geométrico + sombras (propuesta .167): medir error de pantalla, transiciones, conservadurismo de sombras y reutilización; no bajar calidad arbitrariamente. Últimos logs Krampus .162 tenían dos instancias LOD0, ~1,6 M tris, GPU 75,01 ms, shadow depth 35,67 y HDR opaque 32,86; no son métricas .165 ni evidencia de regresión. LOD niveles del modelo 800.000/250.310/157.042, umbrales históricos 256/60,875 px. Revisar código y perf real antes de ajustar. No tocar texturas.
3. Snapshots incrementales (.168 propuesta): reducir transferencia y reconciliación de Actantes que no cambiaron, reutilizar estructuras, no alterar precisión, topología, orden, vida útil o clocks. Cambio de protocolo significativo requiere autorización. Revisar .165 baseline y consumidores dinámicos.
4. Física/animación masiva (.169 propuesta): 2500/5000 físicos pierden sim time, 416 animados ~5 envíos/s; perf profiler y causa raíz separada. No reducir frecuencia gameplay a escondidas. Priorizar corrección temporal, luego CPU/GPU; no forzar nueva arquitectura sin autorización.
5. Auditoría integral y estabilización (.170 propuesta): regresiones editor+runtime, seguridad, importación, exportación y reimportación, memoria repetida, escenarios reales bajo restricciones, documentación y limpieza. Las versiones son propuestas, no compromisos ni autorización automática para cada refactor. Se puede cerrar checkpoint antes si cumple los criterios acordados; no confundir checkpoint con 1.0 completa.

Backlog posterior, no incorporar simultáneamente: codecs BC1/BC4/BC5/ASTC según soporte y error visual; BC1 acopla canales RGB y puede dañar ORM, BC5 ocupa tanto como BC7, BC4 sólo ahorra si scalar; medir mapas reales. Virtual texturing completo (page tables, borders, sampling, cache GPU, mips y fuentes gigantes), no implementado por mera persistencia de tiles PNG. Recuperación de fuentes CPU estáticas y páginas desde disco cuando no haya consumidores; conservar originales. DDGI/avanzada GI, IK/root motion y controladores Idle/Walk/Run/Jump están diferidos; environment completo y otras mejoras visuales forman parte de roadmap largo, no bloquean checkpoint actual salvo nueva exigencia. Certificación real de móviles Android/iOS sigue pendiente; UHD 605 no los sustituye.

## 7. Mapa de código y pruebas para continuar

| Responsabilidad | Rutas (verificar consumidores actuales) |
|---|---|
| Entrypoint/planificador | `src/engine.js`, `src/core/clock.js`, `src/core/cooperative-work.js` |
| Runtime Worker | `src/core/simulation-worker-runtime.js`, módulos de snapshots y recursos existentes |
| Visibilidad | `src/streaming/visibility-priority.js`, `src/renderer/box-occlusion.js`, `src/renderer/material-policy.js` |
| Residencia espacial | `src/streaming/visual.js`, `static-assets.js`, `static-partition.js`, `chunk-jobs.js`, `chunk-payload.js`, `chunk-worker.js`, `hierarchical-pages.js`, `simplified-pages.js` (todos bajo src/streaming/) |
| Presupuestos, ownership/fence | `src/gpu/resource-policy.js`, `src/gpu/resources.js`, `src/gpu/textures.js` |
| Importación y transferencias | `src/assets/glb.js`, `src/assets/texture-transfer.js`, `src/assets/project-resources.js`, `src/assets/project-game.js` |
| Servicio/editor | `editor/project-resources.js`, `editor/projects.js`, `editor/main.js`, `tools/server.js` |
| Laboratorio | `editor/audits/unified-update-lab.js`, `worker-scene-audit.js`, `texture-audit.js` y auditorías streaming existentes |
| Tests | `tests/visual-streaming.test.js`, `static-streaming.test.js`, `hierarchical-streaming.test.js`, `simplified-streaming.test.js`, `physics-streaming.test.js`, `resource-policy.test.js`, `texture-transfer.test.js`, `cooperative-work.test.js`, `tests/runtime-entry.py` |

No crear duplicados de clases o helpers sin comprobar las implementaciones existentes.

## 8. Editor, funcionalidades y hardware que deben preservarse

### Estado del editor (decisiones históricas vigentes; contrastar código .165)

#### Autoría y Play

- Menú Archivo/Edición/Ver/Ayuda contextual; Escena, Scripts y Configuración excluyentes. LocalStorage con prefijo `xe`; preferencias de UI no deben contaminar escena. Proyectos bajo «projects webgpu» (Documentos), assets/scenes, sin editorconfig.json. Crear/Abrir bloqueante si no hay proyecto; Importar abre selector nativo primero.
- Jerarquía con total de Actantes, Transform, multi-selección, AABB de selección, grid de 1 m, navegación RMB+WASD, gizmos nativos. Cámara viewport serializada en scene.json. Temas y UI escalable, estilo Ice/esquineros, glow de UI excepto zona de código.
- Botón general mostrar iconos domina visibilidad efectiva del cursor. Si apagado, cursor oculto y checkbox individual deshabilitado sin cambiar su preferencia; restaurar preferencia al reactivar.
- Stats viewport: FPS, draw calls, CPU/GPU/frame, GPU contabilizada y heap JS. Panel arrastrable dentro del viewport, doble clic alterna sólo FPS/completo, botón X. Diagnóstico desde Ver, flotante no modal, título arrastrable con flecha normal, cerrar. Sin selector manual de profundidad de cola en editor; conservar métricas y comparación 2/4 en laboratorio porque sigue siendo útil.
- Toolbar de edición: Play con mini desplegable de destino marcado (viewport / nueva pestaña); resolución libre/presets en Configuración > Juego. Durante Play embebido, sustituir por `toolbargame` iconos nativos con pausa/reanudar/paso/Stop y maximizar/restaurar; Inspector remoto en pausa. Sin comandos feos duplicados dentro del iframe. Paneles y menú inertes/atenuados, borde del viewport de 3px, tres separadores arrastrables; no recrear iframe, reiniciar juego ni modificar authored scene al ajustar layout. Stop restaura edición. En pestaña independiente se conservan controles autónomos pertinentes.

#### Assets y datos

- Biblioteca virtualizada, miniaturas/caché, carpetas models/materials, búsqueda, navegación doble clic y subir nivel cuando procede, inspector por schema, dependencia de texturas/materiales/scripts. Reutilizar icono `asset-linked` para scripts referenciados, incluye deshabilitados, otras escenas y prefabs. Actualizar por cambios de referencias/Undo/Redo y guardado; no escanear por frame ni confundir import JS con dependencia authored.
- `.mat` fuente de verdad; escena resuelve GUID de material contra registro del proyecto al cargar, deriva datos si cambiaron. No duplicar procedencia GLB pesada ni copiar assets completos al guardar. Preservar identidades y archivos authored, separar backup y formatos administrados.
- Previews GPU 256×256 por prioridad/caché; detener cola fuera de autoría. Importación GLB desglosa materiales/texturas/animaciones/esqueleto; LOD/streaming/instancing en núcleo para cualquier GLB, no en demo.

#### Editor de código

- Toda lógica específica en un único `editor/script-editor.js`; reutilizar CSS, i18n, menús y servicios existentes. Sin Monaco, CodeMirror, TS, frameworks o LSP externos. No añadir editor paralelo ni cientos de wrappers.
- Árbol de proyecto real, carpetas lazy y virtualización (prueba 1.000 archivos con <120 filas DOM); iconos diferenciados de extensiones. Un documento activo; apertura desde árbol, no barra Abrir/Guardar duplicada. Menú contextual, Ctrl+S, Ctrl+Espacio, Tab/Shift+Tab, flechas/Enter/Escape. Resaltado sin text-shadow/glow en tres temas, parejas por nivel, contorno de pareja activa, rojo si falta cierre; tags HTML explícitos. Indentación y pares automáticos donde aplica; MD/TXT texto plano.
- Admitidos JS, JSON, HTML/HTM, CSS, MD, TXT. Límite de archivo 2 MiB, UTF-8, BOM/CRLF preservados, hash esperado y escritura atómica. Sin symlinks/ocultos/rutas fuera de proyecto. Sin ejecutar script, montar HTML ni aplicar CSS authored. JSON de escena/prefab se prevalidan con codec, recursos temporales y limpieza sin gameplay; escena activa se recarga, otras actualizan catálogo. Si falla recarga, no sobrescribir nueva escena con datos viejos. Descriptores generados, backups y manifiesto legado: borrador editable descargable, no sobreescritura directa. `.xac` y binarios no editables.
- IntelliSense contextual JS de API real de Worker (no sugerir renderer), tipos simples y firmas, sugerencia de corrección explícita. No AST/semántica completa, importación entre archivos ni equivalencia VS Code. Validación automática a 750ms; JS Node parser sin ejecutar, JSON.parse estricto, HTML/CSS estructural y CSS.supports donde procede. Primer problema detectado; señalar línea y footer. Asistencia hasta 64 Ki caracteres, 4.096 spans; archivos mayores texto plano, manual JS/JSON según presupuesto. No prometer análisis exhaustivo HTML/CSS ni sintaxis avanzada de JS.
- Al salir de Escena se detiene render de autoría, audio y previews; al salir de Scripts se desmontan DOM/observadores/temporizadores, se conserva borrador/selección/scroll (no historial undo nativo tras desmontaje). Escena y Configuración DOM/recursos authored residentes; no afirmar liberación total de RAM. Sólo un workspace activo; hidden/inert para demás.

### Capacidades y contratos del núcleo

- PBR, iluminación HDR lineal/IBL, tone mapping seleccionable, AO, sombras dinámicas/cache, iluminación clustered; frustum/HiZ, LOD por píxeles (4 niveles + impostor), batching e instancing, streaming espacial estático/procedural, animación skin/morph e interpolación. No afirmar calidad AAA universal sin tests. Nuevas optimizaciones deben mantener la calidad visual y respetar budgets, no desactivar funciones a escondidas.
- `ResourcePolicy` decide presupuestos, `Resources` contabiliza asignaciones y retiros, `TextureManager` identidad/mips/ownership. Categorías de memoria pueden solaparse; no sumarlas. GPU contabilizada no equivale a VRAM física y en iGPU comparte RAM.
- .146: `Engine.updateStreaming(camera)` un planificador para visual/static, alterna commits con máximo 1 por tick del fixture. Celdas visuales no son roster de gameplay. La física regional no se cambió. Static GLB nativo `model:{asset:guid}` elegible (opaco, no deformación no soportada) conserva blueprint lógico y celdas GPU; assets compartidos. Antiguas referencias flat `asset:mesh:N` no se migran automáticamente; conflictos flat/nativo particionado se rechazan explícitamente para no duplicar geometría. Compatibilidad de escenas persistentes no es un modo convencional.
- Descarga monolítica HTTP del GLB al inicio; celdas GPU se expulsan y recargan desde fuentes CPU preparadas mientras template reside. No prometer HTTP range por celda ni expulsión general de texturas/audio. Retiro por fence, al cierre esperar liberaciones de forma ordenada. Cancelación en vuelo, rollback de preparación y reintento.
- Prefabs: `requestPrefab(id)` devuelve disponibilidad y solicita una carga diferida cuando corresponde; `instantiatePrefab` síncrono una vez residente. No esperar I/O desde paso fijo. Un job pendiente acotado, cancelar antes de esperar en cierre/cambio. Inspector Worker en pausa sólo hojas rígidas seguras (TRS/enabled), no edición arbitraria de rig/GLB/jerarquía compleja.

### Equipos del operador

| Característica | Desarrollo / alto rendimiento | Referencia de escritorio gama baja (actual) |
|---|---|---|
| Equipo | Laptop Windows X-Lite | Lenovo IdeaPad 1 14IGL7, modelo 82V6 |
| CPU | Intel Core Ultra 9 275HX, 24C/24T | Intel Pentium Silver N5030 @1,10 GHz, 4C/4T |
| GPU | RTX 5060 Laptop, 8 GB dedicados | Intel UHD Graphics 605 integrada, sin GPU dedicada |
| RAM instalada | 64 GB DDR5 | 4 GB, 3,65 GB utilizables |
| RAM disponible al capturar datos | No medido en esta sesión | 539 MB |
| OS | Windows | Windows 10 Pro x64, 10.0.19045 Build 19045 |
| Memoria virtual | No medido | 7,65 GB total; 4,56 GB disponible; pagefile 4 GB |

No es necesario conservar hostname ni nombre de cuenta. La Lenovo es un buen banco de pruebas de CPU/GPU/memoria limitados, no un sustituto de móviles reales. RAM disponible es una captura del sistema, no consumo de Xactora ni prueba directa de paginación. Comparar en mismas condiciones de tamaño viewport, calidad, navegador, alimentación/energía, temperatura y actividad de fondo; registrar si no se conocen.


**Nota:** El estado del editor de esta sección conserva decisiones del traspaso .155; verificar código y documentos vigentes antes de alterar una función. Las reglas de memoria/compresión posteriores de las secciones anteriores prevalecen. La Lenovo sigue siendo el banco de pruebas reciente, no asumir que las cifras históricas de RAM disponible son actuales.

## 9. Cómo arrancar el siguiente chat

Adjuntar ZIP .165, JSON .165, GLB original y este archivo; pegar el prompt complementario. El nuevo agente debe leerlos y trabajar sobre la base real, no recrear el motor desde la descripción. No preguntar nuevamente por datos que ya estén aquí o en el repositorio. Si falta un archivo imprescindible, identificar cuál y no inventar resultados.
