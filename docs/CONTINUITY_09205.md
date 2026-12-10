# Continuidad 0.9.205 — Adaptive Latency Guard

Candidata, NO checkpoint físico certificado. Última evidencia real: informe .204 SHA-256 `09f0748d49df22cebc57ef36f54f017e865338567079a9be8fe134de1f5c07a0`. ZIP base .204 SHA-256 `e1a25e23af87b85ce42fcaa8e33a15d1eb87be4395a09902c71e29e3d31acd3e`.

## Auditoría física .204
PASS funcional, producto 320/320 Windows Node 26.14.0, estabilidad 300.002685 s, checkpoint 14/16; fallan simulationContinuity e importTiming. Perfil reference-4gb no emulado, cuatro procesadores lógicos, Chrome 158 Windows, 1368x610, calidad adaptativa OFF. Adaptador no identificado por JSON.

| Cuerpos | .203 Hz pared | .204 Hz pared | .204 descarte s | .204 deuda final s |
|---:|---:|---:|---:|---:|
|1000|59.929|61.460|0|.001252|
|2500|60.471|31.991|.372413|.983333|
|5000|27.986|10.464|1.064762|.983333|

5000: pack 4.453 ms, reconciliación 9.590 ms, round trip 67.749 ms, 17 completos y 3 delta. 2500: auxiliar ejecutó 53 pasos, validación acumulada 171.425 ms, pack 117.745 ms, 633.690 ms de tiempo de ruta paralela; no atribuir todo el descarte a estas fases. 5000: primer intento paralelo 90.340 ms y rechazo por latencia. Serial P95 integral manual en .204: 1000/2500/5000 suelo 7.025/16.980/38.030 ms, islas 19.410/58.645/94.445 ms. Adaptativo 10.445/23.595/51.440 y 25.055/86.465/134.010 ms. No confundir paso manual más snapshot sin render con ventana concurrente ni atribuir variaciones de host a código. Backing compacto experimental de .204 nunca activo en producción.

Krampus: 800000 triángulos, 3 texturas 4096² BC7. Frío 14.26829 s, rAF máximo 216.660 ms, callback gap máximo 218.730 ms, demora callback 204.260 ms; intervalo timestamps 16.630 ms en ese callback y retraso anterior 2.160 ms. LoAF 222.095 ms, blocking 0, script observe 12.980 ms, layout 0 atribuido al script; ningún long task solapado. No causalidad establecida. Slice máximo 37.720 ms; peor operación textureRasterBandReadStart 35.510 ms; escritura RGBA 19.945 ms. Fallan coldRafUnder100ms y coldMaxSliceUnder32ms; los otros 3 subgates pasan. GPU inventario final 14235496 bytes, glbRelease PASS, delta sparse 97.644% de ahorro, cero diferencias binarias. No confundir contadores con memoria física.

## Cambio de producción
`src/physics/parallel-contacts.js`: rejectSample antes devolvía false incondicionalmente después de ocho muestras; el auxiliar nunca volvía a verificar si seguía siendo rentable. Mantener una ventana rodante de ocho muestras; comparar cada muestra con máximo serial x 1.05 y mediana/máximo originales para las ocho más recientes. Un rechazo sigue deshabilitando la ruta según política existente, sin repetir trabajo ni publicar datos parciales. Aplica a integración y contactos. Baseline serial original sigue fijo durante la sesión; cambios de carga/ruido pueden causar fallback conservador. No pretende certificar una mejora integral ni cambiar el contrato de precisión. No migrar backing compacto ni agregar Workers. Nueva regresión verifica 40 muestras posteriores a calibración, límite de cola y rechazo tardío por cola/mediana. No tocar Clock, solver, importador, shaders, formatos, presupuestos, fixtures ni gates. Referencia .184 idéntica.

## A/B local y pruebas
Node 22.16.0 Linux. Benchmark existente con Workers reales, seis escenarios y 40 pasos por corrida, paridad interna serial/adaptativo exacta 24/24. Orden base/candidata/candidata/base; cuarto proceso inicial interrumpido, base final reejecutada tras otras pruebas. Por eso la comparación no es un ABBA continuo. P95 ciclo paso manual + snapshot adaptativo, ms:

| Cuerpos | Escena | .204 A | .205 A | .205 B | .204 B (reintento) |
|---:|---|---:|---:|---:|---:|
| 1000 | floor | 9.879 | 9.563 | 7.714 | 10.844 |
| 1000 | islands | 17.522 | 21.400 | 10.840 | 17.627 |
| 2500 | floor | 16.896 | 21.229 | 17.554 | 12.082 |
| 2500 | islands | 38.035 | 49.375 | 38.494 | 23.452 |
| 5000 | floor | 30.299 | 121.438 | 24.905 | 27.909 |
| 5000 | islands | 63.366 | 45.386 | 67.464 | 42.555 |

1000 suelo completó 22 pasos paralelos en primera base frente a 1 en primera candidata; 8 y 8 en segundo orden. Candidata P95 mixto, especialmente 5000 suelo (121.438 ms en primera corrida). No afirmar mejora universal ni causalidad por diferencia de un único proceso. El test determinista demuestra que ya no se ignora una regresión tardía. Informe A/B externo conserva los cuatro JSON completos. Suite general interrumpida después de 395 aprobaciones sin fallo observado; ejecución posterior en cuatro lotes disjuntos de archivos: 165+234+430+323=1152/1152. Producto 320/320, focalizadas 18/18, integración adicional 126/126 (solapadas, no sumar), sintaxis 375 JS. GPU física no disponible localmente. AGENTS.md protegido SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`.

## Cierre Low-End
No ejecutar otra auditoría completa en el N5030/UHD605/4GB por esta corrección sola: no se ha demostrado aceleración global, no se han resuelto los dos gates. Continuar en equipo potente con trabajo integral CPU y snapshots, evaluar de manera controlada serial vs adaptativo en ventanas concurrentes, mantener baseline y límites originales. No rebajar el checkpoint ni realizar migración de datos sin beneficio reproducible y compatibilidad. Investigar pausas de importación sin atribuir a driver/GC sin evidencia; mantener medición fría y textura intacta. Si una candidata mejora de forma reproducible, ejecutar Unified Update Lab completo en la computadora de referencia y repetir si llega a 16/16. Mínimo dos ejecuciones consecutivas aprobadas (600 s de soak más resto); número de intentos desconocido. Mantener una acción y un informe JSON, sin CLI adicional al operador. Pendientes 1.0: baker authored general, editor real, export autónomo WebGPU, API, móviles, memoria física, device lost. Leer AGENTS.md y documentos obligatorios en cada etapa; no modificar AGENTS.md. No incluir validation/ ni informes históricos en ZIP.
