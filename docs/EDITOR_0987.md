# 0.9.87 — Light Preparation Efficiency (candidata)

Base 0.9.86 ZIP SHA-256 `fbd5cc40b0b8cb27f5d1a3e009cab00e63e7e906771b1de50c2f84651be001a1`. Auditoría física del operador: passed true, validationError null, 799870 triángulos, 23 draws, CPU submit 0.625 ms, GPU instrumentada 0.393216 ms, frame 16.655 ms, viewport 1061×470; heap inicial 23284591 B, final 38145332 B; GPU contabilizada final 35891916 B; reservas de importación pendientes 0. Muestras aisladas, no prueba de regresión de tiempos ni de heap físico.

## Núcleo

`Renderer.updateCamera`: conserva la vista de los planos de frustum para toda la preparación. Sólo calcula dirección para la primera direccional y luces locales que pasan intensidad, visibilidad y presupuesto. Conserva actualización de Transform, orden de admisión, márgenes, estadísticas y layout de los buffers. Reutiliza posición local para registrar sombras (ShadowManager consume esa posición de manera síncrona). Sin otra caché, cambios de calidad, ABI, shaders, módulos productivos o dependencias.

## Benchmark reproducible

`node tests/light-preparation-benchmark.mjs /ruta/0.9.86 /ruta/0.9.87` (Node v22.16.0). World y Renderer reales; preparación de cámara y luces, cola GPU y registro de sombras simulados. Luces puntuales/spot, 1/11 intensidad cero; escenario de descarte con 9/10 fuera del frustum. 20 calentamientos y 80 muestras alternadas por escenario. Comprueba igualdad exacta de buffers de cámara/luces y stats al finalizar cada escenario. No mide shading, sombras reales, GPU ni tiempo de frame completo.

| Luces | Admitidas | P50 ms base → candidata | P95 ms base → candidata |
|---:|---:|---:|---:|
| 100 | 9 | .129575 → .080912 | .393387 → .170416 |
| 1000 | 90 | .450741 → .121231 | 1.125613 → .532632 |
| 4000 | 363 | 1.220500 → .509328 | 2.135830 → .827934 |
| 100 | 90 | .042444 → .036520 | .160753 → .129426 |
| 1000 | 909 | .444355 → .376835 | .695926 → .640631 |
| 4000 | 3636 | 1.932574 → 1.654281 | 2.646940 → 2.537145 |

Control previo base/base con dispersión de P50: descarte 100 .080655/.083728, 1000 .292381/.296352, 4000 1.155549/1.260844; admisión 100 .041683/.041884, 1000 .437165/.441029, 4000 1.881071/1.832206 ms. El coste de lotes pequeños y el primer calentamiento varía; no afirmar aceleración universal ni ahorro de heap físico. El cambio evita operaciones y asignaciones de forma comprobable.

## Tamaño y pruebas

JS productivo: src 826420→826549 B (+129 B); gzip9 sumado por archivo 281046→281067 B (+21 B). Editor sin audits 259169 B y tools 111776 B intactos. Total 1197365→1197494 B (+0.01077%). AGENTS.md intacto. La regresión amplía el test existente para comprobar dirección sólo de luces admitidas, primera direccional, ambiente, saturación del presupuesto, layout y orden. 10/10 focalizados, 890/890 Node, 265 JS sintaxis, MJS benchmark sintaxis; Assets Layout y Virtual Layout código 0. No se activó el ensayo opcional de historial. Pendiente validación GPU física de 0.9.87, no certificación móvil.

Chromium DOM completo código 0: incluye gameplay, GLB, materiales, previews, persistencia, scripts y prefabs. GPU simulada en las suites de navegador.
