# 0.9.85 — Skeletal Pose Allocation Efficiency (candidata)

Base 0.9.84 ZIP SHA-256 `d03e6c8d0d0c9f4ddbbf0bcc5bd26af5f33699bc1fb8b82018e99cb814991c9d`. Auditoría física del operador 0.9.84: passed true, validationError null, 799870 triángulos, 23 draws, CPU 0,535 ms, GPU instrumentada 2,359296 ms, frame 16,725 ms, viewport 1061×470; heap inicial 98356157 B, final 37360865 B, GPU contabilizada final 35891916 B, reservas de importación 0. No comparar muestras aisladas como benchmark.

## Núcleo

`src/animation/pose.js`: la función privada de matriz usa el TRS interleaved y su offset en lugar de tres vistas subarray por articulación, tanto para bind como para animación. En `sampleLocal` se evita consultar clipWork y copiar rest cuando toBlend recursivo reemplaza ambos resultados. No se modifican interpolación, matrices, máscaras, jerarquías, pesos, APIs, formato de pose ni ownership. Los resultados públicos siguen siendo buffers independientes. No se estima ahorro físico por las vistas evitadas, pues depende del motor JS/JIT. Sin caché, módulo productivo ni dependencia nuevos.

## Benchmark reproducible

`node tests/pose-benchmark.mjs /ruta/0.9.84 /ruta/0.9.85` (Node v22.16.0). 15 calentamientos + 45 muestras alternadas, 50 poses independientes por lote, esqueletos sintéticos de 55/128/256 articulaciones, dos tracks por articulación (traslación y rotación). Escenario anidado con tres evaluaciones de clip. Comprueba todos los buffers, métricas y poses por igualdad exacta en 21 tiempos por escenario. Sin GPU, rendering, disco ni compartición de poses. P50 floor(n*.5), P95 nearest rank.

| Articulaciones | Mezcla anidada | P50 ms base → candidata | P95 ms base → candidata |
|---:|---|---:|---:|
| 55 | No | 2.382942 → 2.001110 | 5.066613 → 3.834808 |
| 55 | Sí | 5.392295 → 4.991417 | 6.962896 → 6.349069 |
| 128 | No | 4.861316 → 4.281230 | 5.554471 → 5.041615 |
| 128 | Sí | 12.480950 → 11.904648 | 14.479837 → 17.171070 |
| 256 | No | 9.794288 → 8.488617 | 15.000579 → 12.957409 |
| 256 | Sí | 22.960605 → 21.820268 | 33.735536 → 31.841732 |

P50 mejoró en los seis escenarios; P95 de 128 articulaciones con mezcla anidada regresó. Control previo base/base (P50): 55 sin mezcla 2,447/2,437 ms; 128 sin mezcla 5,382/5,502 ms; 256 sin mezcla 10,458/10,227 ms. No prometer aceleración universal ni FPS.

## Tamaño y auditoría

JS productivo: src 825935→825908 B (−27 B), suma gzip9 por archivo 280920→280935 B (+15 B); editor sin audits 259169 B y tools 111776 B intactos. Total 1196880→1196853 B (−0,00226%). Cambios productivos limitados a pose.js y versiones de distribución. AGENTS.md intacto.

Regresión adicional: TRS packed con raíces independientes, escala negativa/no uniforme, STEP, subconjunto exacto de articulaciones y snapshots detached. 31/31 focalizados, 888/888 Node, 265 JS sintaxis y benchmark MJS sintaxis; Chromium Assets Layout y Virtual Layout código 0.
 Chromium DOM completo código 0, incluidos modelos animados, previews, persistencia, scripts y prefabs. No se activó XE_HISTORY_STRESS en esta ejecución; las pruebas anteriores de 144 pasos no se presentan como repetidas. GPU simulada en navegador; no certifica WebGPU física ni sesiones largas.
