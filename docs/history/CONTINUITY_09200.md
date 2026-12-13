# Continuidad 0.9.200 — Shared Physics Optimization

## Base y reglas

Base ZIP .199, evidencia física .199 PASS funcional, 319/319 producto, checkpoint 14/16 (`simulationContinuity`, `importTiming` pendientes). .196 conserva 15/16 como referencia de estabilidad; .184 sigue congelada para A/B de checkpoint. AGENTS.md es exclusivo del usuario, idéntico byte a byte, SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`. JS ES Modules, sin dependencias nuevas. Clock, solver base, dimensiones de texturas, shaders, presupuestos y criterios originales intactos.

## Implementación de los nueve puntos

1. Reutilizar SAB y registros numéricos; comparar `Object.is` contra los campos efectivos antes de escribir, incluyendo cero con signo. No crear copia sombra. Los campos públicos siguen siendo mutables y se comprueban cada paso admitido.
2. `packedComparedBytes` y `packedWrittenBytes` cuentan campos examinados y escrituras, respectivamente, incluidos calentamientos. `packedBytes` conserva el significado anterior (longitud lógica del mensaje de trabajo compartido). Ninguno equivale a memoria física ni bytes de snapshot Main/Worker.
3. Reutilizar mapeo de articulaciones sólo si las identidades vivas coinciden con el roster actual. Reutilizar extremos en registros del helper sólo si las entradas del pool coinciden. Registro espacial del único estático compatible se mantiene mientras centro y semiextensiones coincidan; actualiza filtros y demás campos necesarios. Invalidar al cambiar de modo o desaparecer collider. Comprobar padres dentro del mismo preflight síncrono; integrar con validación por cuerpo original. No asumir inmutabilidad de scripts.
4. Consolidar únicamente el roster remoto en orden original, sin repetir contactos locales ni almacenar ejes iguales. Contadores `consolidatedCompared`, `consolidatedWrites`. Fallback conserva resolución exacta.
5. Caché de partición: mismo tamaño, número y orden exacto de aristas de contactos y articulaciones efectivas; en otro caso reconstruir. Sin autoridad duplicada ni referencias persistentes a cuerpos del mundo. Scratch numérico acotado, contabilizado junto con SAB dentro del límite de 4 MiB; liberar al perder admisión o cerrar. `partitionHits`, `partitionBuilds`, `jointMappingHits`, `helperEndpointReuses`.
6. `phaseMs` separa validación, partición, empaquetado, cómputo local/auxiliar, commit y consolidación. En movimiento, local incluye prefijo y consolidación incluye sufijo/commit normal. Los acumulados pueden solaparse, no sumarlos como wall time. La barrera mantiene límite y fallback anteriores.
7. `textureTransfers.bc7` registra número/bytes de bandas, máximo, submit, espera de mapeo, inicio map, acceso a rango, escritura al destino, unmap, número de esperas superiores a 32/100 ms y peor banda con mip y filas. Mismo shader, tamaño de bandas, orden y fences. La espera map incluye cola/driver/GPU/planificación, no es GPU timestamp. No se demuestra causa del stall ni reducción de latencia física con esta instrumentación.
8. Reconciliación: comprobar cámaras en el recorrido existente de propietarios de matrices, eliminando búsqueda adicional. Sin nueva copia ni caché entre snapshots. No se midió mejora integral aislada de reconciliación.
9. A/B directo de ZIP originales .196/.198/.199 contra candidata, en ambos órdenes, con pruebas estacionarias y en movimiento. 12 ejecuciones, 30 filas por tamaño/orden, paridad exacta. No confundir pruebas CPU aisladas con rendimiento concurrente físico.

## Evidencia local Linux Node 22.16.0

### 5.000 cuerpos en movimiento, P50 / P95 total (ms), referencia → .200

| Referencia | Orden directo P50 | Orden inverso P50 | Directo P95 | Inverso P95 |
|---|---|---|---|---|
| .196 | 10.181→9.862 | 11.575→10.930 | 17.115→16.762 | 18.488→13.891 |
| .198 | 10.458→10.873 | 10.253→10.604 | 12.670→16.086 | 26.784→16.936 |
| .199 | 10.939→9.722 | 8.347→10.024 | 17.426→15.190 | 9.806→11.808 |

### Runtime real, Worker anidado, comparación serial/adaptativa

Dos órdenes de ejecución .199/.200, seis escenarios por candidata (1.000/2.500/5.000, suelo e islas con contactos/articulaciones), 40 pasos por escenario. 480 pasos .200 comparados, exactitud completa, 88 realmente paralelos, un fallback exacto. La mediana adaptativa incluye la ruta serial, calentamientos, medición y desactivación; no son muestras exclusivamente paralelas.

| Caso 5.000 | .199 adaptativo P50/P95 | .200 adaptativo P50/P95 |
|---|---|---|
| Suelo, directo | 10.329/18.784 | 9.776/26.634 |
| Suelo, inverso | 7.781/13.742 | 7.407/22.344 |
| Islas, directo | 16.053/26.023 | 17.087/40.869 |
| Islas, inverso | 19.742/47.249 | 15.300/29.188 |

En .200 suelo ambos órdenes: 3.001.200 bytes examinados, 780.152 escritos, 2.221.048 evitados (74.01%). Islas 5.000 directo: 3.360.000 examinados, 1.145.184 escritos, 40.000/120.000 ejes de consolidación escritos; 2.506 extremos reutilizados. El grafo del fixture cambia, por lo que puede no haber hits; regresiones específicas prueban hits en grafo estable e invalidación con cambio de orden y articulación puente. Máximo registrado de trabajo explícito .200: comprobar reportes de `sharedBytes` y `coordinatorScratchBytes`; no equivale a RAM física. Payload binario transferido al auxiliar: 0 (igual que .199). El snapshot Main/Worker mantiene su ABI.

P95 de suelo empeoró ambos órdenes. En islas inverso, .200 hizo fallback antes de completar paso paralelo en 5.000 cuerpos; no atribuir su mediana a paralelismo. No se demuestra recuperación de 60 Hz. Política conserva rechazo adaptativo de latencia.

### Evidencia física histórica, no extrapolar a .200

| Versión | Importación fría (s) | rAF máx (ms) | BC7 map acumulado/máx (ms) | Física 1k/2.5k/5k pasos/s | Checkpoint |
|---|---:|---:|---|---|---|
| .196 | 12.184 | 17.735 | 3043.245/18.185 | 64.489/44.491/14.998 | 15/16 |
| .198 | 13.689 | 300.040 | 3111.895/94.740 | 64.465/43.492/16.916 | 14/16 |
| .199 | 13.846 | 116.655 | 3131.720/129.895 | 54.460/35.489/18.997 | 14/16 |
| .200 | pendiente | pendiente | pendiente | pendiente | pendiente |

282 bandas en cada ejecución previa. El peor rAF .199 coincide con espera map y LoAF sin scripts atribuidos. No prueba causal; submit acumulado ~38 ms, map ~3.13 s. El máximo map aumentó, no un aumento equivalente de todo el trabajo. No modificar tamaños ni sincronización sin medición suficiente.

## Validación y entrega

Suite final Node 1140/1140, producto 319/319, sintaxis 374/374; sin errores, cancelaciones ni skips. Pruebas reales de Worker y dobles GPU donde corresponde, no WebGPU físico en entorno local. AGENTS.md, .184, Clock, puertas, texturas y solver base preservados. Validar con START.bat → Unified Update Lab → seleccionar Krampus → ejecutar todas las pruebas → descargar únicamente `xactora-unified-update-0.9.200.json`. Inspeccionar `adaptivePhysics`, `physicsParallel`, `phaseMs`, `textureTransfers.bc7`, recargas, soak y checkpoint sin cambiar cobertura. Producto integral (bake arbitrario, interacción real del editor y standalone WebGPU) pendiente.
