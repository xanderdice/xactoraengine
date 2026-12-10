# Continuidad 0.9.188 — Import Scheduling (candidata)

Base .187; referencia A/B .184 inalterada. AGENTS.md exclusivo del operador, SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`.

## Evidencia física de la base

Informe completo .187 Windows Node 26.14.0, referencia 4 GB no emulada: PASS funcional, producto 318/318 (persistencia de 10.000 actantes aprobada), checkpoint 14/16; certificación de producto pendiente. Se mantuvieron los gates. Simulación física con 2.500/5.000 actantes: 30,98/21,96 pasos fijos por segundo de pared, tiempo descartado 0,32108/0,717215 s. Soak de 300 s aprobado. En .186 eran 59,43/27,98 pasos/s de pared; no atribuir diferencias de ejecución a cambios de física porque su código no cambió.

Importación fría .187: rAF máximo 149,965 ms (límite 100), slice CPU 23,38 ms y escritura RGBA 23,255 ms (ambas <32); caché rAF 33,355 ms. Importación fría 15.703,41 ms vs 12.511,99 ms .186. Mayor intervalo rAF coincide con lectura de banda raster (167,37 ms de espera, 2,675 ms trabajo reportado en Worker, 0,145 ms submit, 0,065 ms recepción JS); no identifica por sí solo el origen de la espera ni prueba causal. .186 coincidía con fence RGBA. No bajar resolución, compresión, presupuestos ni quitar fences para aprobar.

## Cambio .188

- `src/assets/glb.js`: después de consumir una banda regional proveniente del Worker, ceder explícitamente sólo según el guard de slice existente; la siguiente respuesta de Worker ya cruza una frontera de tarea. La ruta directa sin Worker mantiene cesión forzada. No se aumenta concurrencia, ni tamaño de banda, ni scratch, ni se cambia la secuencia lectura/upload/fence/cierre. Cancelación y liberación intactas.
- Transporte existente (`src/streaming/chunk-jobs.js`, `chunk-worker.js`): para lecturas raster únicamente, marcas temporales opcionales en envío Main, entrada Worker, salida Worker y entrada Main. `slowestRasterRead.transportTiming` en el mismo JSON informa `toWorkerMs`, `workerHandlerMs`, `toMainMs`. Incluyen espera, transporte y planificación; no son mediciones puras de CPU ni GPU. Pueden aparecer pequeñas diferencias negativas por resolución/origen del reloj; no recortar datos. Si faltan marcas, queda null. Sin nuevos mensajes ni buffers binarios.
- Prueba con Worker real Node y decoder/consumo simulados: 2 bandas rápidas, cesiones 2→0; dos bandas con coste CPU simulado 5 ms conservan 2→2; igualdad de píxeles de fixture y reservas finales cero. No extrapolar a tiempos reales ni FPS.
- La prueba Chromium nativa directa PNG/JPEG (`tests/texture-bands-browser.py`) verifica 1.056.768 bytes por imagen, igualdad regional, cancelación y rangos, sin GPU. Intento adicional A/B de Worker nativo vía HTTP localhost bloqueado por la política del entorno (`ERR_BLOCKED_BY_ADMINISTRATOR`). No presentar ese intento como aprobado.

## Validación interna

Linux Node 22.16.0: npm test 1101/1101; npm run check 369 archivos; suite específica de transferencias 9/9; producto 318/318. Chromium directo aprobado (sin GPU ni OPFS). Sin cambios en Clock, física, renderer, WGSL, política de memoria, límites de admisión, BC7 ni `assessCheckpoint`. Referencia física .184 conservada. No certificar importTiming, simulationContinuity ni 1.0 hasta obtener evidencia física.

## Siguiente paso

START.bat → Unified Update Lab → seleccionar Krampus → ejecutar todas las pruebas → descargar sólo `xactora-unified-update-0.9.188.json`. Comparar las nuevas marcas de transporte y máximo rAF. Continuar diagnóstico de física masiva, optimizaciones exactas y certificación de editor, bake authored, materiales .mat, exportación autónoma, API, HDR y móviles según roadmap. No debilitar puertas ni modificar AGENTS.md.
