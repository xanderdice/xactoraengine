# 0.4.0 — primera candidata de estabilización

**Estado: candidata, no release estable.** El alcance del runtime actual no equivale al producto 1.0. JavaScript ESM, WGSL nativo, sin nuevas dependencias. Path Tracing Baker pospuesto. `autobake` sigue por defecto; no cambia ninguna política de calidad ni optimización de demos.

## Cambios y contratos

- `xactoraengine.create`: conserva el error original y destruye el dispositivo adquirido si falla la construcción. Valida `originThreshold` y `bakingLights` antes de configurar renderer. La destrucción del dispositivo no garantiza limpiar todos los objetos JS de un constructor que falle parcialmente después de configurar el canvas; pendiente para la auditoría de ownership.
- `engine.deviceLoss`: `null` hasta que se resuelve device.lost no intencional; luego Error. No reutilizar ese dispositivo. `start()` y los checkpoints de `CooperativeWork` rechazan el uso. `stop()` cancela RAF y las callbacks antiguas no pueden competir con un nuevo arranque. El error GPU no capturado sigue deteniendo el loop, no se asume necesariamente device lost.
- `dispose()` conserva una promesa compartida para llamadas simultáneas. Marca el motor dispuesto y no running inmediatamente; la limpieza empieza en microtask, intenta streaming, scripts, audio, renderer y device aunque falle una etapa, y devuelve AggregateError cuando corresponde. No hay recreación automática de GPU ni de escena. El usuario puede crear otro Engine después de disponer el anterior.
- Run All añade `deviceLifecycleAudit` en dispositivo/canvas independiente: destroy/lost explícito, rechazo de reinicio, una notificación, promesa compartida y cero bytes y recursos lógicos tras dispose. No mide VRAM física ni overhead de recuperación. Usa un segundo dispositivo solo durante la prueba, no en gameplay.
- `lightmapLODAudit` mantiene gate estricto de 2 códigos half. El informe conserva `failed`, `errors`, `knownExperimentalFailure`, `blockingFailures` y `experimentalFailures`. Solo se reconoce como experimental el mismatch variable conocido con delta >2 y <=15, cobertura idéntica, referencia analítica <=23 en ambas geometrías, atlas constante y restauración exactos. Son límites de clasificación histórica, NO un nuevo umbral de aceptación de calidad. Cualquier fallo fuera de esa firma (o validación GPU) es bloqueante. El fixture conserva errores de validación incluso cuando el test interno falla. No se habilita autoLOD UV2 por defecto. Weather fast continúa bloqueante: no se cambia su tolerancia, política o shader.

## Resultados locales

| Métrica | 0.3.99 reejecutada | 0.4.0 | Delta |
|---|---:|---:|---:|
| Pruebas Node aprobadas | 598 | 604 | +1.00% |
| Checks JS | 214 | 215 | +0.47% |
| Archivos JS src | 83 | 83 | 0% |
| Fuente src bytes | 666533 | 667833 | +0.195% |
| Gzip individual suma bytes | 230429 | 230784 | +0.154% |
| Pases/shaders/asignaciones GPU nuevos en runtime | 0 | 0 | sin cambios |

No hubo medición de P50/P95/P99 CPU/GPU/FPS ni RAM/VRAM física en .4.0. No se infiere velocidad a partir de checks o tamaño. Logs completos en validation. Chromium bloqueó localhost (ERR_BLOCKED_BY_ADMINISTRATOR), por lo que no se ejecutó GPU nativa ni se comprobó equivalencia visual. El servidor HTTP, versión, redirección y headers COOP/COEP sí se verificaron con Node. Gzip: suma de gzip por JS de src (nivel 9, mtime=0), no tamaño del ZIP.

## Baseline GPU nativa 0.3.99 (documento de continuidad; no reejecutada aquí)

City 77/1/7; Mountain 77/1/7; Lab pendiente; segundo y tercer log duplicados. GPU post P50/P95 City 1.966080/2.228224 ms, Mountain 1.703936/1.966080 ms. CPU render P95 .405/1.060 ms. Los dos fallos corresponden al diagnóstico UV2, weather pasó en estas sesiones sin probar determinismo. Receiver pages: 5→3 lotes (−40%), 10→8 draws (−20%), 5→3 dispatches (−40%), buffers 1100→972 B (−11.64%), subtotal lógico 3660→3532 B (−3.50%), bake offline City +25.26%, Mountain +26.15%. No son medidas de .4.0 ni FPS.

## Validación nativa solicitada

1. Descomprimir en carpeta nueva, ejecutar START.bat y verificar versión 0.4.0 y URL del servidor. Puerto por defecto 8400; si ocupado usar puerto impreso. Cerrar instancias viejas si corresponde.
2. City: `http://127.0.0.1:8400/?scene=city&lightmaps=1`; Mountain: `http://127.0.0.1:8400/?scene=mountain`; Lighting Lab: `http://127.0.0.1:8400/?scene=lighting&lightmaps=1`. Ejecutar giro automático (20 s), luego Run All y descargar **informe completo JSON** para cada escena. No confiar en una consola truncada.
3. Comparar Mountain rápido y `&stableVisibility=1` con misma cámara/resolución/calidad; reportar cualquier divergencia de weather y los percentiles nativos. No prometer coste cero de ordered. Verificar resultado de `GPU lifecycle audit JSON` y el total de fallos (incluyendo experimentales). Si falla el dispositivo secundario, registrar el error; no confundir fallo de prueba con pérdida del motor principal.
4. Aceptación posterior: cerrar/aíslar los diagnósticos experimentales con evidencia, cero fallos bloqueantes en suites representativas, sesiones largas de movimiento/streaming, liberación de recursos y presupuestos, API congelada y móvil real compatible. Falta la certificación móvil y desktop. Roadmap A–J permanece en ROADMAP_1_0.md.
