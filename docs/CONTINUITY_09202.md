# Continuidad 0.9.202 — Consolidation (candidata, NO checkpoint certificado)

## Base física exacta

Informe `xactora-unified-update-0.9.201.json`, SHA-256 `361df69700fcd4ad88c96b21aa2e04f618b034b9a7ddb9a08d62602f31948844`. PASS funcional, 320/320 producto Windows Node 26.14.0, checkpoint 14/16, ningún incompleto, tres ventanas de soak 100 s completas (300.00285 s, todos sus checks pass). Fallan `simulationContinuity` e `importTiming`. Perfil reference-4gb real, 4 procesadores lógicos, Chrome 158 Windows, 1368×610, resolución 1 y calidad adaptativa OFF. Intel N5030/UHD605/4GB como referencia de proyecto (el JSON no identifica modelo de adaptador). Krampus 34.116.444 bytes, 800.000 triángulos, 3 texturas 4096² BC7.

| Versión física | Pass | Fail | Incomplete |
|---|---:|---:|---:|
| .196 | 15 | 1 | 0 |
| .197 | 14 | 2 | 0 |
| .198 | 14 | 2 | 0 |
| .199 | 14 | 2 | 0 |
| .200 | 4 | 3 | 9 |
| .201 | 14 | 2 | 0 |

La .196 es referencia de estabilidad, no checkpoint 16/16. La .184 permanece referencia A/B exacta.

### Diagnóstico .201

- 1000/2500/5000 físicos: 60.472/22.989/8.995 pasos por segundo de pared, pérdida 0/0.615732/1.086203 s. La puerta real `simulationContinuity` exige cero descarte en las nueve mediciones; 60 Hz sostenidos es objetivo de rendimiento adicional, no la expresión exacta del gate. No cambiar el Clock, tamaño de escena, warmup, duración, presupuesto temporal, carga, deuda o política de precisión para ocultar el FAIL.
- 5000: 18 pasos en 2.001055 s, 18 ticks limitados; deuda inicial .150512 s, final .983333 s. Pipeline: 14 snapshots completos, 0 delta (escenario masivo en movimiento distinto del fixture sparse), pack medio 4.096 ms, reconciliación 10.207 ms, round trip 98.965 ms. En esa ventana completó cuatro pasos auxiliares, con validación acumulada 256.950 ms, empaquetado 117.430 ms, consolidación 38.170 ms, espera 2.075 ms. No atribuir toda la diferencia frente a otras versiones a código: host y render concurrentes varían.
- Los seis escenarios aislados serial/adaptativo .201 empeoraron P95: suelo 1000 5.20→11.71, 2500 12.14→20.68, 5000 27.92→49.92 ms; islas 1000 20.77→34.95, 2500 55.10→64.58, 5000 79.78→121.80. Paridad exacta. El auxiliar ya tiene protección adaptativa; no añadir más Workers ni migrar almacenamiento autoritativo masivamente sin evidencia y autorización conforme a AGENTS.md.
- Importación fría 15.52627 s, máximo rAF 349.95 ms, slice máximo 26.47 ms. Único subgate de importTiming fallido: coldRafUnder100ms. Recargas tres 17.60/16.775/16.885 ms, máximo slice 4.765/4.445/5.880 ms. Peor LoAF 366.235 ms, blocking 0, atribución a `observe` 5.89 ms; no long task solapada. Otro LoAF 116.065 ms atribuye 71.285 ms a PerformanceObserver; coste medido de ese observador 45.625 ms máximo. No prueba causa de la pausa más larga. Evitar eliminar telemetría para aprobar artificialmente.
- BC7 282 bandas, 67.108.944 bytes lógicos, envío 42.995 ms, mapWait 3232.355 ms (máximo 100.155 ms, mip2, 262144 bytes), mapStart 11.955 ms, acceso rango 13.425 ms, sink 1576.435 ms, unmap 10.285 ms. La espera no equivale a CPU bloqueada; no se cambia banda, formato, dimensiones, shader ni fences sin causalidad medida.
- Pico heap JS 132.845 MiB, GPU contabilizada 171.316.972 bytes (163.38 MiB), inventario antes/después 14.235.496 bytes (13.58 MiB), texturas residentes 67.108.952 bytes (64 MiB). No sumar categorías solapadas ni confundir con RAM/VRAM física. Reservas fuente/decodificada 60.702.300/67.633.152 bytes. Snapshot sparse: 120 pasos, 119 deltas y 2 completos, 8.228.000→193.852 bytes, ahorro 97.644%, diferencias binarias 0; pico Worker 136.000 bytes.

## Cambios .202

`src/physics/parallel-contacts.js`: durante baseline o warmup pendiente, si existe auxiliar, saltar la validación completa de registros porque no se despacha un cálculo remoto ni se publica su resultado. Se mantienen guards de admisión y todas las validaciones antes de despachar. Se revalida incluso una mutación sin notificación desde un script. Si una muestra paralela excede el máximo serial × 1.05, el máximo de las ocho muestras jamás puede satisfacer el criterio original: desactivar esa ruta anticipadamente. Mantener la comparación mediana y máximo de ocho cuando todavía sea posible aprobar. No cambiar límites ni el número de muestras del benchmark. `tests/parallel-physics.test.js` agrega dos regresiones: baseline sin validación repetida y dependencia mutada antes de dispatch; rechazo temprano con borde exacto y comparación de ocho muestras. No se cambian importador, Clock, solver, shaders, texturas, política de memoria, topología autoritativa, gates o A/B .184.

## Evidencia local final

Linux Node 22.16.0, 1146/1146 `node --test --test-concurrency=2 tests/*.test.js`, 320/320 `auditProduct`, 374 JS `npm run check`, 9/9 focalizadas. Benchmarks reales `tests/adaptive-physics-benchmark.mjs` en procesos separados y orden .201/.202/.202/.201 sin GPU, seis escenarios y 40 pasos cada uno, todos exactos. Se conservan los datos de 28 muestras temporales por escenario. No confundir repetición local con 300 s WebGPU física.

| Orden | Validación acumulada seis escenarios, ms | Pasos auxiliares completados | Fallbacks |
|---|---:|---:|---:|
| .201 primera | 152.710863 | 48 | 0 |
| .202 primera | 44.363428 | 11 | 0 |
| .202 inversa | 47.567999 | 7 | 0 |
| .201 inversa | 150.430287 | 32 | 2 |

Reducción 68.38–70.95% de validación acumulada y menos ensayos improductivos; incluye reducción de cantidad de intentos, no prueba 70% de mejora por paso ni aceleración integral. P95 adaptativo todavía mixto respecto de .201 y mayor al serial en la mayoría de escenarios; no forzar paralelismo. No certificado físicamente .202.

## Protocolo y continuidad

1. Conservar el ZIP original .202 y .201/.196. Leer AGENTS.md completo del ZIP vigente (edición exclusiva del operador, SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`), docs/CODING_RULES.md, COORDINATES.md, CONTINUITY_0970.md, EDITOR_0970.md, ROADMAP_1_0.md, README.md, CHANGELOG.md y este documento. No escribir AGENTS.md, verificar hash antes/después. Mantener JS ES Modules + WGSL nativo, ninguna dependencia nueva, sin TS, un Clock global, Worker autoritativo + Main dueño exclusivo de WebGPU. Núcleo único, KISS/DRY/SSOT/YAGNI/SoC. GUID destruido nunca reutilizable. Retiro GPU diferido por fence. Sin downscale de texturas; compresión nativa cuando disponible. Heap mínimo, binarios recuperables fuera del heap persistente, scratch acotado, Transferable, medir CPU/GPU por separado.
2. Operador: iniciar START.bat, Unified Update Lab, seleccionar Krampus, ejecutar todas las pruebas y devolver único `xactora-unified-update-0.9.202.json`. No pedir CLI, informes ni pruebas manuales separadas. Si falla una prueba independiente, conservar el fallo y completar restantes siempre que sea seguro; .201 corrigió la salida temprana. No declarar una versión consolidada hasta 16/16 físico confirmado en ejecuciones consecutivas, sin modificar criterios.
3. Si persiste FAIL, no repetir microoptimizaciones indiscriminadas. Comparar CPU serial/auxiliar, fase de validación y pack/reconcile; observar los ticks perdidos, deuda y P95 de pasos completos, no sólo kernel aislado. Priorizar solución general de núcleo que reduzca trabajo autoritativo y sincronización, con paridad exacta y presupuesto. Arquitectura directamente compartida sólo evaluada en prototipo .201; requiere diseño seguro y autorización antes de migración mayor. Para importación, investigar con datos existentes qué se solapa con el peor rAF, no atribuir causalidad a BC7, GC, navegador o controlador sin prueba. Conservar dimensiones, formatos, presupuesto, reloj, fixtures, calidad, límites, precisión y gates. No ampliar Workers por mera disponibilidad de hilos.
4. Pendientes 1.0 además del checkpoint: baker general de escenas authored (no confundir WGLM de GLB estático con baker arbitrario), auditoría funcional de editor en interfaz real, export autónomo WebGPU físico, documentación API, pruebas de dispositivo perdido, móviles y memoria física. Roadmap contiene los demás bloques. No reabrir Root Motion, IK, Idle/Walk/Run/Jump automáticos, Path Tracing Baker u otras decisiones pospuestas sin decisión del operador.
5. No incluir validation/ ni informes históricos en ZIP. Mantener pruebas ejecutables y documentación. No reescribir el proyecto ni declarar 1.0 por número de versión. Ante nuevo cambio, medir, auditar y documentar límites. No afirmar que .202 está consolidada sin evidencia del operador.
