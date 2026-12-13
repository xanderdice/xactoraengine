# Xactora Engine 0.9.238 — HDR Working Set Consolidation (candidata)

## Base y alcance

ZIP original 0.9.237 SHA-256 `c09a200acf1aa741d60a192f34f3c87e2bfcd52a078848ce36c7db123ee75711`. Informe físico complete 0.9.237: 16/16 checkpoint, continuidad estricta PASS, producto 354/354, A/B y A/B concurrente PASS; HDR BC6H nativo con error relativo 0.0009765625 y retiro/restauración de 32 B del fixture. El informe declara perfil presupuestario de 4 GB sin emulación, memoria de host superior; no certifica N5030 ni móviles. Checkpoint aprobado por el operador. AGENTS.md leído completo y preservado: `b847db7635609638f941662ecd6a2ac319d99286ebfe87aa6955b29daed1310b`.

Se recibió el ZIP, el JSON físico y el prompt TXT de continuidad; el documento externo Xactora-Continuidad-0.9.237.md mencionado en el prompt no estaba adjunto. Se empleó el documento interno `CONTINUITY_09237.md` y el backlog explícito del prompt. No se presupone contenido adicional del archivo ausente.

## Implementación

- `compressIBLProfiles`: comparte la cola BC6H de 1×1 (seis caras, rugosidad 1) entre perfiles de 4 a 128. Los perfiles de 1 y 2 mantienen FP16 y su semántica original. Se elimina la codificación y retención duplicada sin aproximación, sin nuevo sistema de almacenamiento. Los niveles se tratan como datos preparados de sólo lectura internamente; el motor no los muta. La contabilidad refleja buffers únicos. Se preservan todas las variantes con contenido distinto para cambios síncronos de calidad, incluidas resoluciones pequeñas y cambios de probes.
- `prepareEnvironmentHDRStream`: suelta referencias y reservas de scratch de entrada, scanline, banda y encoder panorámico antes del bake angular; luego acumuladores y finalmente rejilla/sampler antes de comprimir los perfiles. No se fuerza GC ni se confunde reserva explícita con heap o RAM física. El resultado, algoritmo SH/GGX, dimensiones del panorama y formato BC6H/RGBE no cambian.
- `EnvironmentManager`: una transición común de ownership para `setHDR`, `loadHDR` (a través de `usePreparedHDR`), activos de proyecto y reset procedural. Se mantienen cancelación y retiro diferido de panoramas recuperables. `setHDR` devuelve síncronamente, conserva los píxeles prestados y el bake diferido, permite cambio posterior de tamaño y no exige un origen recuperable. Se añade diagnóstico separado `environmentHDRSourceCPUBytes` para el tamaño del backing buffer de esos píxeles, que antes no se contabilizaba en las estadísticas IBL; no sumarlo como heap adicional. No se convierte la API a Promise, no se convierte el camino FP32 prestado a RGBE ni se altera su precisión.
- Unified Update Lab: misma acción y mismo informe; el audit de HDR nativo existente valida identidad de la cola compartida y bytes de buffers únicos (11520 en fixture BC6H 32), además de las pruebas existentes de muestreo, mips, retiro y restauración. Sin nuevas puertas independientes ni reducción de umbrales. Regenerada identidad A/B candidata (módulos y árbol src); referencia .184 intacta.
- No se añade caché persistente, dependencias, permisos de escritura, cambios al Clock/Worker/físicas, formatos de escena, BC7 existente ni código de editor específico para gestionar la RAM del IBL.

## Medición reproducible de desarrollo

Linux / Node 22.16.0. HDR sintético no uniforme de 1024×512, perfiles hasta 128, lectura incremental 64 KiB, GPU simulada sin retención de copias de upload; una corrida por versión, no panorama real 8K. `node tests/hdr-residency-benchmark.mjs <directorio-de-version>` permite repetir ambos caminos. El hash recorre todos los perfiles, incluidas las referencias compartidas, y SH. Los tiempos son diagnósticos, no evidencia estadística de velocidad ni FPS. El benchmark sólo prepara el panorama/IBL CPU, no asigna la textura cubemap final del manager.

| Métrica | 0.9.237 | 0.9.238 | Diferencia |
|---|---:|---:|---:|
| IBL CPU retenido (buffers únicos) | 175968 B | 175488 B | −480 B (−0.273%) |
| Pico reserva decoded | 7131448 B | 6693100 B | −438348 B (−6.147%) |
| Pico reserva input | 327684 B | 327684 B | 0 |
| Panorama GPU contabilizado | 524288 B | 524288 B | 0 |
| Reservas input/decoded finales | 0 / 0 B | 0 / 0 B | 0 |
| Tiempo observado | 709.46 ms | 682.27 ms | −3.83%, no concluyente |

SHA-256 perfiles + SH, idéntico en ambas versiones: `bff60e559cb318fef842bb9c9a4c37fbeebbd749d4d5e353e436a7058332e7ca`. No implica certificación visual de hardware; prueba paridad de payload de este fixture.

## Auditoría de desarrollo

- Focalizadas environment/HDR/scene-settings/A-B: 52/52; nuevas pruebas no uniformes comparan todos los bytes de perfiles con la referencia FP16 + encoder y conmutan 64/32/4/2/1/16/64 inmediatamente. Otra prueba verifica transición URL→píxeles→procedural, retiro, propiedad prestada, bake diferido, cambio de tamaño y métricas.
- Producto fijo `auditProduct`: 356/356, sin omitidas ni canceladas. Sintaxis: 386 JS aprobados.
- Regresión completa `npm test`: primera corrida completa 1217/1218, falló `tests/engine-lifecycle.test.js:193`, error `Worker session input, backpressure or clock ownership` en `worker-scene-audit.js:418:329`. Prueba aislada pasó tanto en .237 como en .238. Repetición completa con comando idéntico: 1218/1218. Causa exacta de la intermitencia no demostrada; no se modificaron pruebas, física ni umbrales para resolverla. La primera ejecución simultánea de suites fue interrumpida por límite del entorno y no se utiliza como PASS.
- No se ejecutó Unified Update Lab completo en Windows/WebGPU real en esta entrega. No afirmar 16/16 para .238 hasta recibir su propio JSON físico; .237 sigue como checkpoint.

## Pendientes y autorización

La deduplicación permanente es pequeña: las variantes diferentes siguen siendo consumidores potenciales del cambio inmediato de calidad, de la reactivación y de probes; no es correcto eliminar todas fingiendo que la API permanece idéntica. `setHDR` comparte la transición de estado pero no el decoder incremental: recibe floats ya decodificados sin origen reabrible. La consolidación integral requeriría decidir el contrato de los píxeles prestados y la transición a IBL recuperable asíncrono (mantener último cube mientras se reabre y reconstruye, un intento por transición, cancelación y fallo observable, sin I/O estable por frame). No se implementó ese cambio de comportamiento sin autorización expresa. Tampoco se puede liberar una fuente de memoria no recuperable sin cambiar ownership. No se introduce una caché nueva.

1. Validar .238 con Unified Update Lab completo (una acción/un JSON) y confirmar los 16 gates intactos, producto 356/356, HDR nativo y A/B. Observar intermitencia del Worker si reaparece. Mantener .237 como punto de retorno.
2. Tras autorización, estudiar IBL recuperable sólo en conjunto de trabajo activo y conmutación de calidad asíncrona, comparando latencia de reactivación, RAM/VRAM, CPU/GPU, estabilidad y calidad. Evaluar evitar mantener derivados recuperables de HDR referenciados sólo por historial, sin romper undo/redo.
3. ASTC móvil y cubemap de seis caras; pixelRatio; Horizon AO; GI y volumétricas, probes y efectos según los presupuestos existentes. Completar auditoría integral del editor, exportación de juegos, API/documentación y certificación física por gama. No declarar 1.0 ni certificación de gama baja/móvil por una configuración de 4 GB en hardware alto. El editor consume el núcleo y no al revés.
