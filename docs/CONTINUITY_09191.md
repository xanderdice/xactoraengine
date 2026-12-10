# Continuidad 0.9.191 — Physics Regression Recovery (candidata)

Base .190 original, no reiniciar. AGENTS.md exclusivo del operador, SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`. Leer íntegramente AGENTS.md y CODING_RULES.md, COORDINATES.md, CONTINUITY_0970.md, EDITOR_0970.md, ROADMAP_1_0.md, README y CHANGELOG. Mantener único Clock, Worker autoritativo, Main propietario GPU, JS ES Modules/WGSL sin dependencias nuevas, identidad y retiro por fence, sin downscale, memoria CPU de paso y presupuestos/criterios intactos.

## Evidencia física .190 y corrección de interpretación

Informe `xactora-unified-update-0.9.190.json`, SHA-256 `6b91d420011fdc951a5ce624392e6208e77ba71993fe83cca4407cf3981648d9`: Windows Node 26.14.0, referencia 4 GB sin emulación, 318/318 producto, PASS funcional, checkpoint 14/16. No se certifica rendimiento físico 1.0. Simulación física 1000/2500/5000 actantes: 62.798/39.480/11.988 pasos por segundo de pared, descarte 0/0.01246/1.010435 segundos. Importación fría 14.597 s, intervalo rAF 133.335 ms, intervalo real entre callbacks 159.220 ms, bloque CPU 14.300 ms. Sólo falla el rAF frío entre las condiciones de importTiming. Coincide con espera de decode raster e instrumentación nativa; no se demuestra causa exclusiva.

En informes hasta .190, `base` y `candidate` eran posiciones del array de módulos, no roles fijos. El segundo run tiene `order=[.190,.184]`: P50 de 5000 cuerpos en movimiento .184→.190 es 28.825→32.625 ms en primera pasada y 38.660→34.905 ms en segunda, no una regresión en ambas. Se retira la conclusión previa de regresión consistente. De 39 módulos de referencia .184 sólo difieren cuatro en .190: physics.js (validación identidad), physics-presentation.js (lectura/comparación TRS), scene.js y scripts.js (producto). Solver y grid son idénticos. No revertir funcionalidades para perseguir variación temporal.

## Cambios .191

- `PhysicsPresentation.cancelRate`: evita consultar el mapa si está vacío; conserva cancelación selectiva, absoluta y registros vivos. `begin`: un rigidbody dinámico habilitado ya cumple el criterio de presentación, consultar Character sólo como alternativa. No cambiar captura, interpolación, poses, solver, precisión, Clock, cantidad de cuerpos, shaders, importador ni memoria. Sin nuevas cachés.
- `physics-ab-worker.js` orienta las filas de integración, movimiento y contactos/raycast por identidad al construir el informe, conserva orden real de ejecución y métricas originales, agrega `roles={base:versión referencia,candidate:versión candidata}`. El auditor verifica identidades. No cambia criterios del checkpoint; los benchmarks internos dev conservan resultados posicionales. Referencia .184 de 39 módulos intacta. Prueba específica con valores conocidos y ambos órdenes; prueba del caso de canales vivos/cancelación y alternativa Character.
- Experimentos de overlaps/grid y copia TRS y recorrido directo del registro descartados por resultados temporales mixtos; no se incluyen.

## A/B interno CPU local

Linux Node 22.16.0, mismo fixture `compareIntegration(...,true)`, 130 ciclos por versión (50 muestras posteriores al calentamiento), orden de módulos invertido en procesos nuevos. `tests/physics-integration-benchmark.mjs` admite `--moving` para desarrollo (no pedir comando al operador). Paridad exacta de estado autoritativo y visual; no es un resultado de GPU/Worker físico, ni certificación de 60 Hz.

| Actantes | Orden | .190 P50 total ms | .191 P50 total ms | .190 P95 total ms | .191 P95 total ms |
|---:|---|---:|---:|---:|---:|
| 2500 | .190/.191 | 4.729 | 4.139 | 9.502 | 10.710 |
| 2500 | .191/.190 | 4.129 | 4.506 | 5.209 | 5.410 |
| 5000 | .190/.191 | 12.997 | 10.706 | 22.570 | 18.734 |
| 5000 | .191/.190 | 10.731 | 13.455 | 16.768 | 18.799 |

**Corrección de lectura del A/B local:** en el orden inverso del runner interno, las columnas originales también son posicionales. Para 5000 el segundo run favorece .190, no .191: los tiempos totales son mixtos. Los cambios eliminan trabajo redundante en una ruta concreta; no afirmar mejora consistente del ciclo total. La comparación aislada de presentación, en procesos separados por versión, también tiene variación por orden/host. Contactos/raycast y 180 pasos mixtos conservan paridad exacta, tiempos mixtos. Mantener los resultados físicos como puerta decisiva.

## Validación interna

`node --test --test-concurrency=2 tests/*.test.js`: 1105/1105, 0 fallos/omisiones. La ejecución inicial de npm test con concurrencia predeterminada se interrumpió en el entorno después de 1090 OK; `worker-scene.test.js` aislado 21/21, nueva ejecución completa con concurrencia 2 aprobada; no se modificaron criterios ni tests para ocultarlo. Suite fija producto 318/318, 24/24 focalizadas, `npm run check` 369/369. Chromium con Workers dedicados reales, puente Blob clásico sólo en tests y comprobación digest simulada por bytes en origen opaco, 10 casos de integración, 360 pasos mixtos, cancelación y terminación PASS. El test Node usa digest nativo. Sin GPU física local ni prueba de Windows de la candidata.

## Próximo paso

START.bat → Unified Update Lab → seleccionar Krampus → ejecutar todas las pruebas → descargar únicamente `xactora-unified-update-0.9.191.json`. Mantener pestaña visible. No solicitar comandos, suites o informes separados. Revisar resultados con los roles explícitos de ambas pasadas. Si persiste simulationContinuity, buscar optimización medida de integración/consultas/presentación y considerar propuesta arquitectónica al operador sólo si necesaria; no aumentar deuda, bajar frecuencia ni cantidad de cuerpos. ImportTiming pendiente; mantener resolución y compresión. Continuar cierre authored baker, editor, exportación, API y certificación de juegos/móviles según roadmap. No declarar versión estable 1.0 sin evidencia completa.
