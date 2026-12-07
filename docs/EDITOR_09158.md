# 0.9.158 — GPU Inventory & Worker Scalability

## Alcance y evidencia

Sólo auditorías, pruebas y documentación/versionado. `src/` completo, Clock y AGENTS.md idénticos a .157. Worker sigue siendo propietario de la simulación y Main de WebGPU. Sin nuevos requisitos de hardware, dependencias, cambios de calidad productiva o arquitectura. Reutilización de la medición ABBA y ResourcePolicy, sin otro laboratorio. AGENTS.md se conserva byte por byte (SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`).

## Forense de streaming físico

Fuentes: JSON completos .156 y .157 (Lenovo Pentium Silver N5030/UHD 605/4 GB). `workerScene.spatialStreaming`:

| Estado | .156 (B) | .157 (B) | Diferencia (B) |
|---|---:|---:|---:|
| near | 4961700 | 8162736 | 3201036 |
| far | 4935800 | 8136836 | 3201036 |
| returned | 4961700 | 8162736 | 3201036 |

3.052745819 MiB adicionales en los tres estados. Near-far=25900 B en ambas versiones; 25480 B de geometría de celdas, otros 420 B de diferencia contable sin desglose histórico. `retiringBytes=25900`, `released=true`, `validationError=null`, `runtimeComparison` 10078044 B en ambas. No evidencia de fuga creciente de celdas. No se certifica la ausencia de todas las fugas posibles.

Código .156/.157 cotejado: `src/gpu/resources.js:11–33` suma tamaño alineado de buffers y estimaciones de texturas; `39–72` retiros por fence. Sin cambios de bytes en este archivo, `resource-policy.js`, `occlusion.js`, `postprocessing.js`, `clusters.js`, `shadows.js`, `skinning.js`. `renderer.js:545–549` conserva capacidad y bytes de instancias, índices visibles e indirect args; dirty tracking añade estructuras JS, no GPUBuffer. Pools físicos CPU. `renderer.js:77–78,431–452`: DPR limitado a 2, canvas CSS u override, escala interna y recreación de HDR RGBA16Float (8 B/píxel) + depth32float (4 B/píxel). `occlusion.js:5–12,67–72`: Hi-Z media resolución, potencias de dos y mipmaps; `postprocessing.js:51–54,82–91`: targets de dimensiones/calidad variables. `adaptive-quality.js:4–10,78–85`: aplica escala y calidad temporalmente. ABBA suspende adaptación, streaming histórico no. La diferencia es real en el ledger de asignaciones estimadas, no medida de RAM/VRAM física. Resolución/calidad y otros recursos no asociados a celdas son candidatos, NO causa histórica confirmada. Los informes históricos no guardaron inventario, resolución ni calidad efectiva en cada estado. No es posible recuperar la etiqueta exacta de los 3201036 B a partir de los totales. No corresponde parchear el contador o forzar calidad para igualar cifras.

`auditGPUInventory()` lee Resources.live únicamente en fronteras de auditoría y agrupa por etiqueta, formato/dimensiones/mips y retiro; valida suma y retiringBytes. Streaming reporta `memoryBefore`, `near/far/returned.gpuMemory`, `memoryAfter`, DPR, canvas y render interno, estado de calidad. La medición permanece fiel al streaming existente (no suspende adaptación). Comparar por etiqueta y dimensiones en nuevo informe. Si se requiere atribución causal interversión, repetir .156 y .157 con la misma instrumentación y condiciones controladas; no afirmar que una sola ejecución nueva reconstruya el pasado.

## Escalabilidad Worker

`worker-scene-fixture.js::makeWorkerScalabilityScene` y `worker-scene-audit.js::auditWorkerScalability` / `auditRuntimeComparison` (rama de auditoría exclusivamente Worker). Nueve escenarios secuenciales (1000,2500,5000 × static,physics,animated). Cuenta roster real Worker sin raíz interna World, incluyendo raíz de escena/luz, cámara, piso y nodos GLB generados. Un modelo `morph-robot.glb` tiene 12 Actantes; se crean 83/208/416 robots completos y cajas de relleno para alcanzar el total exacto (no son 1000/2500/5000 personajes). Cajas estáticas/rigidbody dinámicos comparten geometría/material; cuerpos activos sin sleep, separados en grilla, contactos con el piso, no es un estrés de 5000 contactos cuerpo-cuerpo. Animados usan clips nativos del GLB y morph/pose; no VAT. Cámara fija, una luz direccional sin sombras, piso y escala de salida fija; adaptación suspendida durante la suite y restaurada al finalizar. Se mantienen resto de ajustes y límite de cola existentes. 500 ms de calentamiento y ventana solicitada 2000 ms por caso (segundos reales registrados; no incluyen arranque ni cierre). Escenas secuenciales y retiro por fences; el modelo compartido se destruye al terminar.

Métricas `workerScene.scalability.results[]`: `count`, `workerTargets`, `animated`, `rigid`, `dynamicBodies`, `joints`, `morphWeights`, `workerPipeline.snapshotPackMeanMs`, `snapshotPayloadMeanKiB`, `snapshotBytes` (bytes binarios publicados, no structured-clone completo ni ancho de banda físico), `workerPipeline.snapshotReconcileApplyMeanMs`, `cpuSubmitMs.p50/p95/p99/max`, `queueSkips`, `submissionsPerSecond`, `fixedStepsPerSecond`, `droppedSimulationTime`, `physicsDebtSeconds`, `gpuTrackedBytes`, `gpuTrackedObservedPeakBytes`, `budget`, `viewport`, `instanceProcessing`. Los tiempos se solapan; los pasos son diferencias de contadores recibidos en Main, sujetos a demora de publicación. No equivalen a display FPS ni total CPU/GPU/GC. Picos de GPU observados en guardas de admisión/envío, no máximos físicos. Medición contiene coste de instrumentación de auditoría (no producción).

Presupuestos: `sceneLimits`, límites de pose/morph del protocolo existente (10000 cada uno), `ResourcePolicy.report`, `TextureManager.bytes` y límites existentes del renderer; preflight estimativo de buffers de la escena, verificación al abrir, admitir/envíar y al cerrar la ventana. No se suman categorías solapadas. No es garantía de RAM del SO o de máximo instantáneo de asignación. Si no cabe, `budget-limited` y omitidos mayores de esa variante; si sobrepasa presupuesto observado o falla el dispositivo/validación, no aprobar la suite. Se distingue `no-progress`, `skipped`, `measured`, `budget-exceeded`; `complete` indica los nueve medidos. No se impone 60 Hz para aprobar una medición; se registran tasas bajas y pérdida de tiempo real si ocurre. Si se interrumpe, se conserva resultados previos en el JSON. No mantener pestaña oculta durante medición.

## Validación local

- Base .157: 1017/1017 pruebas Node. .158: 1018/1018; 303 archivos JS verificados.
- Nueve fixtures: Worker real Node, roster exacto, un paso y snapshot. Binarios estático/físico de 68000/170000/340000 B; animado 206052/515552/1031104 B. Son tamaños de snapshots de prueba, no tasas físicas.
- 5000 Actantes de cada variante: sesión y proyección del renderer real, GPU simulada; paso/envío, cierre, liberación comprobados. Rama de medición probada con 1000 estáticos en Worker real y GPU simulada; guardia de presupuesto con recurso de prueba sobre target.
- Streaming HTTP GLB, cancelación/reintento, Workers reales, ledger/retirement e inventario comprobados con GPU simulada. Sin benchmark WebGPU físico nuevo; faltan nueve ventanas físicas y diagnóstico por etiquetas del equipo real.

## Uso

Descomprimir .158, START.bat, abrir Unified Update Lab y Ejecutar todas las pruebas. Mantener ventana visible, sin alterar zoom o tamaño ni abrir otras tareas durante la suite. Descargar un único `xactora-unified-update-0.9.158.json` incluso si incompleto. Conservar datos de los ensayos previos para comparación.
