# 0.9.157 — Physics Hot Path & Dirty Instances (candidata)

## Alcance

Base .156 física aprobada por informe Lenovo N5030/UHD 605, 4 GB (SHA-256 `6ecaad513255bf15fc50d636b93d22ccdcf73c4b9a3df24f40914528a490e318`). ABBA 139 Actantes: Main 58,4424, Worker 57,7330 envíos/s (−1,21%), P95 Worker 18,6325 ms, CPU submit P50 1,1975 ms, simulación 59,9823 Hz, dropped 0; nueve skips de cola, cero pacing/ocupados. 24 subsecciones Worker aprobadas. No es FPS de pantalla ni certificación móvil. Autorizadas sólo prioridades 1 y 2.

## Cambios

- `src/physics/dynamic-solver.js`: scratch por solver para velocidad relativa, impulso, tangente, normales y pares; preserva coerción de TypedArrays, orden de contactos y operaciones. Recicla consultas y libera referencias tras resolver. `primitiveContact` admite salida interna reutilizable; llamadas públicas conservan resultados independientes.
- `src/physics/physics.js`: reutilización de listas, proxies simples, bounds, candidatos, vectores y hits internos del paso fijo; limpieza de referencias y destrucción; consultas y eventos públicos conservan propiedad de sus resultados. `src/physics/spatial.js`: recicla celdas, bounds, rangos y colecciones internas; conserva fallback de colliders grandes y orden. `src/physics/casts.js`: scratch opcional en sweepBox/capsuleDistance, conserva resultados públicos.
- `src/core/world.js` y `src/core/physics-presentation.js`: notificaciones de invalidación de transformaciones (incluida jerarquía e interpolación). `src/renderer/renderer.js`: mapa residente transform→batch/índice y set de índices sucios por batch; restaura poses al finalizar interpolación, limpia índices al reconstruir/liberar, conserva escaneo inicial/completo cuando necesario, versiones de iluminación y uploads parciales por rangos contiguos. Sin modificar shaders, calidad, culling, fences ni protocolo de Worker. Fallback de recorrido completo para batches aislados de pruebas sin registro, no otro runtime.
- `tests/dynamic-solver.test.js`, `tests/lightmaps.test.js`: tres pruebas añadidas para reutilización/ownership, 1.000 instancias, actualizaciones dispersas, jerarquía, interpolación, visibilidad y reconstrucción. `tests/physics-step-benchmark.mjs`: A/B exacto contra código .156 y secuencia continua mixta.
- `editor/audits/dynamic-audit.js`, `unified-update-audit.js`: estrés de pila de 24 cuerpos (300 pasos, 240 muestras), contadores scratch y liberación de referencias en `cpu.physicsHotPath`. `worker-scene-audit.js`: contadores por ventana ABBA en `instanceProcessing` (samples, registered, checked, updated, uploadBytes, maxChecked, meanChecked, avoidedChecksPercent). `unified-update-lab.js`: exige muestras correspondientes a envíos y conserva el JSON único. Los contadores se refieren a filas inspeccionadas/actualizadas, no a draw calls ni memoria física.

## Resultados reproducibles

Node v22.16.0, entorno de desarrollo, no Lenovo. `node tests/physics-step-benchmark.mjs /ruta/base156 /ruta/candidata157`. 15 warmups, 30 muestras por variante de solver, orden alternado, reset fuera de tiempo medido; cajas y esferas en pares solapados. P50/P95 en ms:

| Cuerpos | Contactos | .156 P50 | .157 P50 | .156 P95 | .157 P95 |
|---:|---:|---:|---:|---:|---:|
| 50 | 25 | 1,205 | 0,778 | 1,783 | 1,131 |
| 200 | 100 | 4,249 | 1,473 | 6,675 | 2,441 |
| 1000 | 500 | 17,296 | 6,977 | 23,183 | 11,015 |

Paridad exacta de posiciones, velocidades y estadísticas salvo stepMs en cada iteración A/B; 180 pasos continuos mixtos con cuerpos compuestos, suelo, trigger, joint, velocidades tipadas, estado de sueño y eventos iguales. No prueba formal de todas las escenas. Prueba adicional bounded-ray (50 muestras): P50 100 cuerpos 0,041→0,085 ms, 1000 0,274→0,296 ms, 5000 1,545→1,547 ms. Regresión observada en consultas pequeñas, fuera del paso fijo; vigilar antes de declarar mejora universal.

Fixture 1.000 instancias: inicial 1.000 checks, 112.000 bytes; inmóvil 0 checks y 0 bytes; tres modificadas 3 checks/3 updates/336 bytes, dos escrituras agrupando las contiguas. Antes se recorrían las 1.000 filas por update, pero ya se evitaban uploads sin cambios. La ganancia es eliminar el escaneo, no atribuirle un ahorro de uploads previamente existente. El coste de invalidación y agrupación se mueve hacia los cambios reales; un frame totalmente dinámico no garantiza ganancia.

Base 1.014/1.014 Node; candidata final 1.017/1.017 Node y 303 JS sintaxis. Chromium runtime-entry PASS (grafo de módulos, input emulado, laboratorio con GPU simulada, controles CPU y dobles de sesión). No se ejecutó laboratorio completo WebGPU físico en este entorno. Sin tolerancias relajadas. Validación física .157 pendiente.

## Límites y siguiente paso

No es cero asignación absoluta: formas compuestas/casts especializados, joints/angular, controllers, eventos, consultas públicas, claves de celdas y objetos internos JS aún pueden asignar; los pools crecen según carga y se reutilizan/limpian conforme a su propietario. No se midieron pausas GC ni RSS. No se garantiza rendimiento en Lenovo a partir del benchmark Node. No hay cambio de arquitectura ni dependencia nueva. Ejecutar el único Unified Update completo en Lenovo, enviar JSON .157. Preservar calidad y comparar mismas condiciones. AGENTS.md SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`; Clock SHA-256 `476d8d32dcdc2b33af13d8c3b933a42fd5b0ef4fa60b0a21a984d18b582862c3`; ambos byte por byte.
