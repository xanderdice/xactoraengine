# Continuidad 0.9.190 — Diagnostic Efficiency (candidata)

Base .189 original. AGENTS.md exclusivo del usuario, SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`. Referencia A/B .184 y assessCheckpoint inalterados.

## Evidencia física .189

Windows Node 26.14.0, reference-4gb sin emulación, PASS funcional, producto 318/318, checkpoint 14/16: simulationContinuity e importTiming fallan. Importación fría rAF máximo 149.99 ms, todas las otras condiciones importTiming aprobadas. Muestreo memoria: 274 llamadas, 155.55 ms totales, máximo 27.305 ms; contexto rAF 12 capturas, 23.435 ms total, máximo 22.465 ms. Son medidas de pared y no establecen causa única de los stalls. Física aislada 1000 cuerpos P50 7.615 ms, P95 12.340 ms. Certificación producto pendiente.

## Cambios .190

- TextureManager.report(false) devuelve el mismo subconjunto de contadores de memoria, con deduplicación por identidad de fuente, sin calcular histogramas, tamaño completo, baseline, formatos ni informe de worker. Engine.memoryReport reutiliza esta ruta; report() conserva contenido detallado. Sin caché contable nueva ni cambio de bytes admitidos.
- MemoryTrace evita arrays de pares en los picos, conserva entradas, periodicidad 100 ms, muestreo de fases y verificación del inventario. Observador rAF busca la cola de operaciones que pueden solaparse por orden de finalización y conserva el orden de salida. No filtra frames ni cambia umbrales. Se mantiene el informe completo del laboratorio.
- Nueva prueba de paridad de informe detallado y reducido con fuente compartida y liberación. Prueba focalizada 20/20, npm test 1103/1103, producto 318/318, npm run check 369/369, Linux Node 22.16.0. No certifica GPU física.
- Benchmark interno `tests/memory-report-benchmark.mjs`: inventario sintético 3/256 handles, 70 muestras por versión, 1000/50 consultas por muestra, orden alternado. .189→.190 P50 1.192→0.108 µs y 55.205→11.975 µs (90.9% y 78.3% de reducción); orden inverso 1.196→0.110 y 47.277→11.313 µs (90.8% y 76.1%). No representa tiempo de importación ni recuperación de rAF.
- Experimento de acceso directo a componentes del solver descartado; comparación CPU contacto/ray y continuidad mixta exacta, tiempos inconsistentes. Archivos de física y referencia histórica intactos; no se afirma mejora de simulationContinuity. Sin nuevas dependencias, cambios de arquitectura, calidad, resolución, Clock ni criterios.

## Próximo paso

START.bat → Unified Update Lab → seleccionar Krampus → ejecutar todas las pruebas → descargar sólo `xactora-unified-update-0.9.190.json`. Si persisten fallos, contrastar los nuevos costes de instrumentación y contexto con la .189; investigar coste dominante de física bajo carga real con comparación .184 dentro de la misma sesión. No inferir que los picos de pared se deben exclusivamente al JS; no desactivar diagnósticos ni reducir criterios. Continuar baker authored, .mat, editor, exportación, API, HDR y móviles según roadmap. No certificar 1.0 sin evidencia completa.
