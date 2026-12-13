# Continuidad 0.9.189 — Physics Hot Path (candidata)

Base .188 original. AGENTS.md sólo lectura, SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`. Referencia física .184 y assessCheckpoint inalterados.

## Evidencia física .188

Windows Node 26.14.0, perfil reference-4gb no emulado: PASS funcional, producto 318/318, checkpoint 14/16 (`simulationContinuity`, `importTiming` pendientes). Física 1000/2500/5000 actantes: 69.99/24.99/12.50 pasos fijos por segundo de pared; tiempo descartado 0/0.528843/0.970462 s. La caída entre .186 y .188 no es atribuible directamente al código de física, idéntico entre esas versiones. Importación fría rAF máximo 133.34 ms (límite <100), resto de condiciones de importTiming aprobadas. Salto rAF durante decode raster; no demuestra causalidad. Soak PASS. Certificación de producto pendiente.

## Cambios y evidencia

- `Physics.supportsMotion`: comparar directamente los 16 componentes de la matriz identidad en vez de bucle, módulo y conversión; no omitir ancestros, matriz override, actualización dirty ni ningún elemento. No cachear identidad mutable.
- `PhysicsPresentation.read/matches`: acceso directo a nueve componentes TRS; misma disposición y comparaciones, sin nuevos buffers. Captura, interpolación y descarte de endpoints estacionarios intactos.
- Regresión explícita de los 16 componentes de matriz, ancestro desplazado/dinámico y nueve componentes TRS. 22/22 pruebas focalizadas, 1102/1102 npm test, 318/318 suite fija de producto, npm run check 369 JS. Linux Node 22.16.0, no GPU física.
- Experimento local de captura y complete estacionario bajo contenedor authored, 5000 actantes, 40 rondas warmup, 100 muestras promedio de 10 operaciones, orden alternado. .188→.189 P50 1.374733→0.998495 ms; P95 1.923037→1.279930 ms. Orden inverso: P50 .188 1.136665→.189 0.962169 ms; P95 1.470069→1.225264 ms. Reducciones P50 27.37% /15.35%. Diagnóstico aislado; no extrapolar a 60 Hz. Se conserva script interno `tests/physics-capture-benchmark.mjs` con verificación adicional de cardinalidad. No se exige al operador ninguna ejecución separada.
- Experimentos previos de grid, bounds y norma de cápsula descartados; resultados globales de integración mixtos, no adjudicar sus tiempos a la candidata final. No se modifica solver, grid, Clock, importador, renderer, WGSL, calidad, memoria, políticas ni dependencias. No se resuelven por decreto los dos gates restantes.

## Siguiente paso

START.bat → Unified Update Lab → seleccionar Krampus → ejecutar todas las pruebas → descargar sólo `xactora-unified-update-0.9.189.json`. Mantener todas las puertas y validar A/B .184. Si persiste simulationContinuity, identificar coste dominante del Worker (física, captura, publicación y competencia CPU/GPU) mediante el laboratorio existente; si persiste importTiming, investigar decode raster y planificación sin reducir resolución. Continuar baker authored, materiales .mat, editor, exportación, API, HDR y móviles según roadmap. No certificar 1.0 antes de evidencia física y funcional completa.
