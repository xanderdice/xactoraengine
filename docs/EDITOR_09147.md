# Checkpoint 0.9.147 — Unified Worker Architecture (candidata)

Base .146 aprobada por el operador: ZIP SHA-256 `4ceeb3f6857a7fb61a863fd071bb4e6e541ed001498bf4bedbd519ff63f02f12`, informe físico completo SHA-256 `5d1129f343b2316eed22bcb41391ddc530aeb4560ff133ea46b6abf3e1c5db25`. Streaming HTTP real, cancelación, 34 pasos/envíos, celdas GPU 25480→0→25480 B, 25900 B retenidos hasta fence y validación sin errores. El operador pide destacar el multihilo en README y retirar técnicas obsoletas; no conservar implementaciones por eventual rollback.

## Consolidación

- `simulation-worker-runtime.js`: única topología authored revisionada. Retirados el modo fijo y `dynamicTopology`; todo roster authored admite reconciliación compatible y comunica revisión, con descriptores lógicos de render, luces y cámaras. Descendientes GLB siempre usan matrices locales; retirado `modelLocalMatrices` y la representación alternativa global. Audio usa roster dinámico único. El Worker de diagnóstico sin escena authored conserva targets explícitos: no es otro motor.
- `scene.js`: proyección y reconciliación únicas, mismo codec y referencias lógicas, sin documento alternativo que quite render/luces. Verificación de identidad nativa previa a commit. Disposición segura de recursos gráficos, incluso en escenas antes consideradas fijas. API de bajo nivel: pasar `simulationOptions`, reconciliar revisiones; `dispose({gpuIdle:true})` sólo cuando se haya observado la fence de cola, o usar retirada diferida con notificación de fallo. Usar `WorkerSceneSession` para gestión normal.
- `worker-scene-session.js` y `project-game.js`: sin selector de protocolo ni rama de retirada antigua. Cierre espera retiros; no añade fences por frame cuando no hay recursos retirados. Main permanece propietario WebGPU; mismo planificador de streaming, mismo Clock, mismas identidades por sesión.
- No se modifica formato persistente, no se elimina el runtime local útil para autoría y capacidades aún no certificadas en Worker. No es implementación de rollback. No se convierte automáticamente escena plana a GLB nativo, no se elimina alias público de clase ni se quitan funcionalidades activas. Se conservan documentos históricos y pruebas, no implementaciones alternativas por precaución. No se introduce otra arquitectura.
- README pasa a describir como capacidad central la arquitectura vigente, ownership, pipeline, topología, streaming, API y límites comprobados. La historia sigue en CHANGELOG y documentos de decisiones.

## Tamaño y medición

Entre .132 y .146 el núcleo `src/` creció 88.799 B (973.287→1.062.086 B, +9,12%); docs/editor/tests en conjunto crecieron 292.992 B. El número de archivos de núcleo es 108 en ambas versiones. El crecimiento del núcleo se concentra en scene, simulation-worker-runtime, session, audio y project-game, correspondientes a capacidades incorporadas. No se encontraron archivos de respaldo por nombre en src/editor/tools; esto no equivale a certificar todo el código como mínimo.

En .147 `src/` queda en 1.058.056 B: -4.030 B (-0,38%) sin eliminar archivos de producción. Cambios de tamaño: simulation-worker-runtime -2463 B, scene -1236 B, worker-scene-session -310 B, project-game -21 B. README se reduce aproximadamente 23%. Los documentos históricos permanecen para continuidad, no se cargan en runtime.

Benchmark de transporte Node real, .146 usando su protocolo dinámico contra el único protocolo .147: tres ejecuciones intercaladas por variante y tamaño, 50 calentamiento y 300 mediciones por operación, medianas de los percentiles por ejecución, ms. Poll y conjunto input+snapshot visual, sin avance de simulación ni GPU.

| Actantes | Operación | P50 .146 | P50 .147 | P95 .146 | P95 .147 |
|---:|---|---:|---:|---:|---:|
|8|Poll|0.026020|0.039209|0.055674|0.068003|
|8|Combinada|0.037827|0.061192|0.097798|0.102165|
|488|Poll|0.038408|0.025549|0.063375|0.064197|
|488|Combinada|0.090326|0.056575|0.160212|0.139581|

Snapshots conservan 544 y 33184 bytes respectivamente. Resultados mixtos y dispersos: no demuestran mejora general de latencia, FPS, CPU total ni energía. No cambian selección explícita de runtime.

## Verificación

1002/1002 Node, 299 JS sintaxis, Chromium Runtime Entry PASS (GPU simulada, Inspector con doble de sesión). Prueba nueva verifica roster revisionado sin opt-in, baja de Actante, revisión y consulta de ausencia sin presentación. Pruebas anteriores migradas al único contrato, preservando controles negativos y tolerancias. No quedan menciones de las dos opciones retiradas en src/editor/tools/tests. AGENTS.md y Clock intactos. No dependencias nuevas ni módulos productivos nuevos. No se ejecutó WebGPU físico .147 en este entorno; aceptación mediante el mismo laboratorio Unified Update completo. .146 permanece checkpoint físico aprobado, no se conserva código de rollback en .147.

Pendientes de estabilización: paridad de componentes complejos, memoria CPU y expulsión general de assets, selección adaptativa sólo con evidencia, audio audible, sesiones prolongadas y celulares reales. No ampliar arquitectura multihilo indefinidamente ni prometer paridad universal. GLB monolítico se descarga entero; residencia GPU por celdas, no rangos HTTP.
