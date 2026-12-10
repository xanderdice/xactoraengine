# Continuidad 0.9.206 — Low-End Efficiency

Candidata, NO checkpoint físico certificado. Base: ZIP .205 SHA-256 `836dd04315ad0fe3b55d7c55b1648eb006e28e92a22a5a8f916a3fb0e5e3d35c`; informe físico .205 SHA-256 `8df81fd658f8f4c842cfdc2b1bd2d84b1e2e5609efdb131ffbc6768413dbc583`.

## Auditoría física .205
PASS funcional, producto 320/320, soak 300 s en tres ventanas, checkpoint 14/16. Fallan exclusivamente simulationContinuity e importTiming. Perfil reference-4gb no emulado, cuatro procesadores lógicos, Chrome 158 Windows, 1368x610, escala 1, calidad adaptativa OFF. Adaptador no identificado por el JSON. No atribuir variación entre ejecuciones al código por sí sola.

| Cuerpos | .204 Hz | .205 Hz | .205 descarte s | .205 deuda final s |
|---:|---:|---:|---:|---:|
|1000|61.460|62.471|0|.001323|
|2500|31.991|35.471|.249228|.962223|
|5000|10.464|15.454|.951358|.983333|

2500 y 5000: un paso paralelo completado tras dos de warmup, rechazo latency-regression. No se fuerza el auxiliar. P95 integral aislado serial/adaptativo, sin render: suelo 1000 7.675/11.715, 2500 14.250/23.380, 5000 34.060/55.570 ms; islas 27.690/41.200, 55.350/73.400, 87.160/146.050 ms. Paridad exacta. En carga concurrente de 5000, pack 3.25 ms, reconciliación 7.47 ms, round trip 42.76 ms. No sumar fases solapadas como si fueran independientes.

Krampus: 800000 triángulos, 3 texturas 4096² BC7. Frío 13.94 s, rAF máximo 449.965 ms, demora del callback anterior 448.165 ms, intervalo entre entradas 15.07 ms, actividad de lectura de banda raster. Slice máximo 47.800 ms, operación creación material 38.990 ms en otro momento. Fallan coldRafUnder100ms y coldMaxSliceUnder32ms; otros 3 subcriterios pasan. No se ha probado causa de la pausa rAF, ni que eliminar llamadas de material la resuelva.

## Desarrollo
`src/renderer/renderer.js`: resolución local de vistas predeterminadas por handle en construcción de grupos normal, lightmap y shadow; un resolver por transacción síncrona. Reemplazo de textura comparte resolver entre grupos afectados, publica sólo después de construir todos; mantiene rollback. No persiste Map ni vistas adicionales entre transacciones, no modifica la lógica de retiro/liberación. No modifica importador, shaders, formato, dimensiones, calidad, Clock, solver ni presupuestos. GPU simulada con métodos reales de renderer y TextureManager: 7→2, 8→2, 15→3, 48→3 llamadas createView para material básico, mask, lightmap y reemplazo de seis materiales mask. Esto no demuestra ahorro temporal físico. `tests/material-binding.test.js` verifica grupos, identidad, refresh, rollback y recuperación. Dos nuevos casos.

## Experimentos descartados
Node 22.16.0 Linux. Proyección: roster y snapshot inicial Worker real, matrices modificadas de modo determinista, seis escenarios de 80 frames, 50 cronometrados por orden. Actualización de matriz sólo traslación: paridad exacta 12/12; P95 mixto. Ejemplo 5000 traslación, base→experimental 2.595→3.258 ms en orden A; experimental→base 2.359→2.352 ms en B. Variante de elegibilidad de integración: escena física authored en Worker real, sin render/light, 90 pasos, 50 cronometrados por orden; paridad binaria de snapshots 6/6 (no prueba igualdad de todo estado interno). 5000 P95 total base→experimental 18.549→14.253 ms en A; experimental→base 15.912→10.155 ms en B. Resultados insuficientes para producción. Ambos módulos experimentales revertidos byte por byte, únicamente benchmarks reutilizables `tests/snapshot-projection-benchmark.mjs` y `tests/authoritative-step-benchmark.mjs`. Informe A/B externo conserva muestras y órdenes; no es auditoría física. No incorporar variantes inactivas al motor.

## Validación local final
Suite completa Node 22.16.0 Linux: 1154/1154 en una única ejecución, sin fallos, omisiones ni cancelaciones, 55.276 s. Auditoría de producto fija 320/320, 25.595 s. Cinco pruebas focalizadas (incluidas en la suite) aprobadas. Sintaxis 376 JS y ambos MJS nuevos. Único cambio bajo src/ es renderer.js; física, world, Clock, importador, shaders y referencia .184 intactos. AGENTS SHA-256 verificado antes/después. No se ejecutó WebGPU física en el entorno local; .206 no certificada.

## Protocolo de continuidad
Desarrollo diario en equipo potente, sin reducir objetivo de gama baja. Reservar N5030/UHD605/4GB para candidata con mejora integral reproducible y dos ejecuciones consecutivas 16/16, mínimo 600 s de soak total más resto. No pedir otra corrida Low-End por esta intervención sola. No inventar plazo máximo de intentos. Hardware potente no sustituye certificación de referencia; cualquier perfil limitado artificialmente es diagnóstico, no evidencia física. Una acción Unified Update y un JSON, no comandos adicionales al operador. No alterar cargas, duración, gates, precisión, Clock ni calidad. Evaluar la ruta autoritativa completa y reconciliación, mantener guard adaptativo .205, conservar A/B .184; no añadir Workers ni migrar backing sin mejoras reproducibles y autorización cuando corresponda. Pendientes 1.0: baker general authored, auditoría editor real, export autónomo físico, API, móvil, memoria física y recuperación device lost. Leer AGENTS y documentación obligatoria; AGENTS exclusivamente operador, SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`. No incluir validation/ ni informes históricos en ZIP.
