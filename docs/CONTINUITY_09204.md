# Continuidad 0.9.204 — Authoritative Physics Data Path (prototipo / diagnóstico)

**No checkpoint físico certificado.** La .203 sigue siendo la última base física; la .204 no activa el nuevo almacenamiento autoritativo. Operador autorizó evaluación y migración condicionada a evidencia reproducible.

## Base física .203

PASS funcional, producto 320/320 Windows Node 26.14.0, estabilidad 300.007785 s, checkpoint 14/16. Fallan `simulationContinuity` e `importTiming`. Perfil reference-4gb no emulado, 4 procesadores lógicos, Chrome 158, Windows, 1368×610, calidad adaptativa OFF, adaptador no identificado en JSON. 1000/2500/5000 físicos: 59.929/60.471/27.986 Hz pared; descarte 0/0/.478160 s, deuda final .001532/.333263/.983333 s. .203 Krampus frío 13.307495 s, rAF 199.965 ms, slice 13.425 ms, escritura RGBA 10.465 ms, 3 texturas 4096² BC7 y 800.000 triángulos. Sólo falla coldRafUnder100ms; peor LoAF 206.185 ms sin scripts atribuidos ni long task solapada, no prueba causa de GC, disco o driver. Inventario GPU final 14.235.496 bytes, pico 171.316.972 bytes, residentes texturas 67.108.952 bytes; no inferir RAM/VRAM física. .196 15/16, .184 referencia congelada.

SHA-256 informe .203: `e4f0908e331f61432b4ef04e1903982add4ccb521d4419032460977a138de63c`. ZIP .203: `c5ba2f5f34068fb40f3486e63f5f9dc1760f13929111ad5377ec49a317082baa`.

## Experimentos implementados y resultado

En `tests/fixtures/compact-physics-fixture.mjs` se reutiliza el fixture real de suelo/islas. Antes de la primera simulación se alojan posiciones Float32 de los Actantes en un backing contiguo, vistas de 3 elementos, sin espejo persistente, sin nuevos hilos de producción. Las velocidades ordinarias Array se mantienen. Segunda variante compara ambos lados con Float64Array de velocidad, backing individual frente a contiguo. No sustituye arrays públicos vivos, no modifica el solver ni el layout de snapshots. Un buffer compartido entre vistas podría exponer posiciones vecinas mediante `.buffer` y prolongar vida de memoria; no utilizarlo en runtime authored sin resolver identidad, acceso y liberación. El prototipo no implementa una migración definitiva del solver a SoA ni un nuevo kernel.

Benchmark reproducible de desarrollo `tests/compact-physics-benchmark.mjs`: cuatro corridas separadas (normal e inversa, con y sin `--typed-velocities`); dos Workers reales por caso, una sola ejecución de cada paso por lado, 40 pasos, 12 warmup, 28 muestras. Compara buffers de matrices y estados Float64 bit a bit, contadores de contactos, joints, cuerpos y narrow tests. Paso manual más snapshot completo, dos solicitudes consecutivas; no render ni reconciliación gráfica. Paridad 24/24 casos, 960 pares de pasos, trazas SHA-256 idénticas entre órdenes de cada variante. Primer intento con opción visual en fixture no authored fue rechazado por contrato existente; se retiró esa opción antes de medir, no se cambió el runtime. Las pruebas funcionales de interpolación real son separadas. Los cambios finales del fixture sólo añaden preflight anterior al primer paso y amplían campos de memoria/variante.

| Variante | Cuerpos | Escena | P95 original → compacto (ms), directo | P95 original → compacto (ms), inverso |
|---|---:|---|---:|---:|
| positions | 1000 | floor | 3.597 → 2.404 | 4.383 → 3.188 |
| positions | 1000 | islands | 4.865 → 4.755 | 6.885 → 6.848 |
| positions | 2500 | floor | 5.918 → 7.015 | 10.966 → 23.356 |
| positions | 2500 | islands | 13.137 → 14.312 | 15.440 → 15.912 |
| positions | 5000 | floor | 20.359 → 18.131 | 16.595 → 16.242 |
| positions | 5000 | islands | 25.364 → 21.969 | 25.422 → 26.069 |
| positions-and-typed-velocities | 1000 | floor | 4.972 → 3.483 | 4.308 → 2.738 |
| positions-and-typed-velocities | 1000 | islands | 6.578 → 6.013 | 5.876 → 6.355 |
| positions-and-typed-velocities | 2500 | floor | 13.613 → 13.614 | 7.915 → 8.426 |
| positions-and-typed-velocities | 2500 | islands | 13.629 → 12.042 | 14.772 → 12.211 |
| positions-and-typed-velocities | 5000 | floor | 18.425 → 16.619 | 22.186 → 18.517 |
| positions-and-typed-velocities | 5000 | islands | 24.376 → 27.485 | 42.922 → 31.171 |

A 5000, posiciones + velocidades: 60.000 bytes de posiciones y 120.000 de velocidades por lado; 10.000 backings individuales frente a 2 contiguos (mantiene vistas por cuerpo). No equivale a 99.98% de ahorro RAM: bytes útiles iguales, overhead de heap no medido. Ganancia P95 suelo 9.8/16.5%, islas regresión 12.8% en orden directo y mejora 27.4% inverso. Posiciones solas: 2500 suelo regresiones 18.5/113%. Beneficio no uniforme, no activar. No inferir 60 Hz reales en N5030 a partir de Node Linux.

## Cambios activos de diagnóstico (sin ampliar la carga del operador)

- `editor/audits/physics-islands-audit.js`: las mediciones adaptativas conservan `physics` y `wall`; agregan `pack`, `snapshotRoundTrip`, `stepAndSnapshot` en la misma petición ya existente, mismo número de muestras, perfiles y fixtures. El informe no atribuye diferencia entre round trip y pack a una sola causa.
- `editor/audits/texture-audit.js`: el contexto de los máximos rAF conserva intervalo de timestamps, intervalo entre entradas reales, demora del callback anterior y su diferencia; primer intervalo desde reset se identifica como tal. No añade timers, frames, lecturas de heap ni modifica gates.
- `src/core/frame-diagnostics.js`: incluye styleAndLayoutStart y firstUIEventTimestamp nativos cuando estén disponibles en LoAF, materializados fuera de callbacks como la atribución existente. No cambia ruta física, importador, render, Clock, shader, calidad ni presupuesto. Diagnóstico no certifica causalidad.
- Versionado, manifest candidato y documentación actualizados; referencia .184 permanece idéntica.

## Validaciones locales

- Linux Node 22.16.0: suite general emitió 1104/1104 resultados aprobados hasta final de visual-streaming, herramienta interrumpió antes de últimas cuatro suites; esas cuatro 47/47 aprobadas en ejecución separada. Cobertura 1151 casos, no una única corrida completa. Ningún not ok observado. 17/17 focalizadas de compact, native textures y frame diagnostics; 6/6 de islas/A-B. Producto 320/320 (16.813 s). Sintaxis 375 JS y dos nuevos MJS comprobados.
- Nuevas pruebas: 100 pasos de paridad exacta de posiciones, solver, triggers, sleeping, scripts, jerarquía, articulación, reemplazo componente, deshabilitación, origen flotante, destrucción y presentación; rechazo previo de vistas inválidas y GUID no reutilizable; auditoría adaptativa real conserva muestras y añade desglose. No certifica almacenamiento compacto para scripts arbitrarios ni GPU real.

## Cierre en máquina de gama baja y continuidad

No pedir otra ejecución completa de la .204 sólo para repetir la misma física. Puede ejecutarse si se necesita evidencia de las nuevas métricas, pero no hay mejora de producción demostrada que justifique por sí sola volver a medir. Continuar desarrollo y pruebas CPU en máquina más potente; próxima candidata con cambio de producción medido y exacto se valida en N5030/UHD605/4 GB, luego repetir íntegramente si obtiene 16/16. Mínimo dos ejecuciones físicas completas consecutivas aprobadas, con 600 segundos de soak total más resto del lab. No se sabe cuántos intentos fallidos faltan ni se garantiza que 5000 cuerpos a 60 Hz sea viable en ese hardware. Objetivo de simulación adicional: 60 Hz sin deuda sostenida cuando hardware permita; gate real cero tiempo descartado. No confundir 14/16 con porcentaje de producto 1.0.

Siguiente investigación: reducir trabajo integral de roster/shape/commit/solver en el mismo núcleo; medir rutas antes de migrar a SoA o sustituir tipos de API. Resolver exposición/vida del backing, mantener redondeos y aliasing de scripts; no forzar SAB. Correlacionar rAF con los nuevos campos, sin precalentamiento oculto ni cambios de carga. Mantener una acción de Unified Update y un JSON, todos los gates originales, perfil 4 GB y las tres ventanas de 100 s. Si se llega a un límite físico reproducible, comunicarlo al operador; no rebajar criterio sin su decisión. Pendientes 1.0: baker authored general, editor real, export autónomo WebGPU, API, móviles, memoria física y recuperación device lost.

AGENTS.md sólo operador; SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`. Leer AGENTS.md, CODING_RULES.md, COORDINATES.md, CONTINUITY_0970.md, EDITOR_0970.md, ROADMAP_1_0.md, README.md, CHANGELOG.md y continuidad vigente. JS ES Modules/WGSL, sin TS ni dependencias nuevas; Worker autoritativo y Main WebGPU exclusivo; retiro por fence; GUID no reutilizable; Clock global; texturas sin downscale, heap mínimo, presupuestos CPU/GPU separados. No incluir validation/ ni informes históricos en ZIP.
