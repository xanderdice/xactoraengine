# 0.9.113 — Asynchronous Pipeline Consolidation (candidata)

Base 0.9.112. Operador confirmó la prueba real en navegador: 601 pasos en bloqueo de diez segundos, llegada simulada 10 s, cero raycasts fallidos y tiempo descartado, deuda 8–9,54 ms. Una muestra del viewport mostró 33,36 ms de intervalo, frente a 16,665 ms en 0.9.111. No permite atribuir causalidad ni afirmar una regresión sostenida. AGENTS.md protegido.

## Cambios del núcleo

- Admisión de envíos regulares GPU centralizada: `canSubmitFrame()`, `setFrameQueueLimit(2..4)`, opción de creación `frameQueueLimit` (por defecto 4 en esta candidata, antes 2). No espera al GPU ni elimina pasos físicos. Si se reduce el límite con trabajo pendiente, se bloquea la admisión hasta volver debajo del nuevo límite; no se resetean contadores. El límite no incluye cada comando, previews, auditorías directas ni el paso manual. La finalización por `onSubmittedWorkDone()` comprende trabajo anterior y latencia del navegador: no es tiempo de ejecución GPU ni latencia a pantalla. El límite mayor puede incrementar latencia con GPU saturada. No hay selección automática de límite o hilos todavía.
- `framePipelineReport()` expone acumulados: envíos, completados, pendientes/pico, skips GPU, recuperación CPU, callbacks/pacing del Clock, deuda y descartes. Se incluye en `audit()`. Sin lecturas GPU nuevas; mantiene una promesa de fence por envío regular, como la base. No se cambian WGSL, solver, Clock, API de scripts ni orden de sincronización.
- Worker: programar próximo despertar según deuda y tiempo hasta el próximo paso, descontando trabajo del callback; mínimo 1 ms y redondeo hacia arriba. El reloj sigue siendo la única autoridad y los presupuestos de recuperación no cambian. Se mantienen solicitudes bajo demanda y un buffer transferible reutilizado. `step()` requiere pausa y reutiliza el paso manual del Clock (puede incluir recuperación de deuda preexistente, igual al contrato del Engine); pausa/resume/dispose conservados. Captura marca temporal monotónica traducida a época con `performance.timeOrigin`; sólo estima edad del snapshot al envío, no presentación física.
- Animación visual: una solicitud directa de pose resuelve la preparación perezosa sin crear una segunda entrada pendiente intermedia. Consultas de metadatos mantienen su contrato diferido. Se preservan pose compartida, blending, culling, LOD y contadores. No cambia el avance lógico ni la sincronización de accesorios de gameplay.
- Auditoría de estrés registra llegada al paso 600 desde el estado autoritativo con tolerancia de 1 mm (el script registra el mismo tiempo al paso siguiente); comprueba explícitamente 10 s. No cambia el movimiento.

## Editor y laboratorio

Ver > Diagnóstico de rendimiento: campos de cola, skips CPU/GPU, tiempo de notificación; selector 2/3/4 (sesión actual, no persistente). Comparar cola GPU (2 / 4) desde edición con viewport activo, sin mover cámara ni modificar escena: orden 2,4,4,2, calentamiento 500 ms y ventanas de ~2 s; registra envíos reales, skips, callbacks, media de notificación y FPS de envío, restaura límite previo incluso al fallar. No modifica la calidad authored. `Editor GPU queue comparison JSON` se imprime en consola. Esto no mide FPS físicos del monitor. `Editor frame pipeline JSON` y `Editor audit summary JSON` son líneas cortas independientes del JSON grande para evitar truncamiento. Laboratorio multihilo: selector de cola, paso manual pausado, bytes de snapshot, roundtrip y edad hasta envío. Mismo Worker de confianza; no se ejecuta código arbitrario en el editor.

## Evidencia

- Base 937/937 Node. Candidata final 940/940 Node, 285 archivos JS con sintaxis correcta. Benchmark MJS comprobado aparte. Nuevas pruebas de admisión (4 intervalos de retraso artificial: 2 pendientes admite 300/600, 4 admite 600/600; con 20 intervalos de retraso limita a 120/600), disminución de límite con trabajo pendiente, poses diferidas compartidas. Ambas políticas mantienen los pasos de simulación. Mock de notificación, no GPU real.
- Chromium Runtime Entry, Assets Layout, Virtual Layout y Editor DOM completos con código 0. Primera ejecución DOM falló al abrir profiler porque su clase simulada no tenía la API nueva. Se conectaron métodos reales al mock de pruebas, sin quitar comprobaciones originales, y repetición aprobada, incluido selector de cola y Play/Pause/Step/Stop. No valida WGSL, GPU física ni el nuevo botón A/B bajo hardware real.
- Worker real Node A/B 10 s: 2301→605 despertares medidos (-73,7%), pasos durante bloqueo 600→599 (captura justo antes del siguiente despertar; al finalizar la comprobación llegada simulada exactamente 10 s y distancia 99,999641 m en ambas). 0 descartes, 0 raycasts fallidos, buffer 204 B, pausa/avance manual/reanudación correctos. El probe original acepta una variación de hasta tres pasos por planificación del SO; no se modificó tolerancia. No es medición de energía. La validación Worker HTTP de 0.9.112 por operador no equivale a validar esta nueva versión.
- Animación CPU A/B: `node tests/animation-pipeline-benchmark.mjs RUTA_09112 RUTA_09113`; ambas usan 60 Hz fijos, cuatro iteraciones medidas alternando versiones; para reproducir el ensayo histórico con 0.9.111 usar `--legacy-base`. Tiempos acumulados durante un segundo sintético, no por frame ni GPU. Se incluyen tres series abajo, segunda concurrente con pruebas y por tanto ruidosa; tercera sin esas suites. No afirmar mejora universal.

| Escenario | Ensayo 1 base → nueva (ms) | Ensayo 2 bajo carga | Ensayo 3 aislado |
|---|---:|---:|---:|
| 0 animadores, 30 FPS | 0.175 → 0.143 | 2.407 → 0.325 | 0.585 → 0.162 |
| 0 animadores, 60 FPS | 0.336 → 0.175 | 0.781 → 0.325 | 0.490 → 0.164 |
| 0 animadores, 120 FPS | 0.179 → 0.176 | 0.371 → 0.414 | 0.312 → 0.189 |
| 100 animadores, 30 FPS | 9.124 → 10.767 | 40.010 → 27.436 | 15.158 → 9.213 |
| 100 animadores, 60 FPS | 13.146 → 12.901 | 26.306 → 39.523 | 12.683 → 12.437 |
| 100 animadores, 120 FPS | 14.027 → 11.914 | 47.293 → 47.992 | 15.715 → 12.614 |
| 1000 animadores, 30 FPS | 35.441 → 29.633 | 158.396 → 168.555 | 36.641 → 28.614 |
| 1000 animadores, 60 FPS | 70.923 → 53.504 | 168.040 → 142.628 | 64.928 → 53.085 |
| 1000 animadores, 120 FPS | 78.481 → 57.640 | 230.131 → 168.672 | 68.523 → 57.174 |

## Gates pendientes

No se migraron proyectos completos a Worker ni se eligió automáticamente modo multihilo. Play/Stop y exportación mantienen el núcleo convencional; el Worker es un subconjunto headless experimental, sin paridad de recursos, escenas, scripts, input y audio. Las transferencias siguen acotadas como en 0.9.112; no se afirma escalabilidad de 10.000 actantes en otro hilo ni se añadió sincronización de assets. Comparación física 2/4, latencia real, prueba prolongada y móvil, gestión de GPU saturada, benchmarks de proyectos reales y paridad antes de extender multihilo. Mantener pendientes de eventos de animación, poses y ragdolls según checkpoint anterior, seguridad de scripts y release. No garantizar tiempo real ante CPU insuficiente. No nueva dependencia ni cambio de lenguaje. AGENTS.md byte por byte, SHA-256 3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e. Sin validation/.
