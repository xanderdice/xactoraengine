# 0.9.88 — Instance Packing Consolidation (candidata)

Base 0.9.87 ZIP SHA-256 `5af3ead24ee945200697efc2308ff6d75004d78bbe7be00d4cc1abe349b3dd57`. Auditoría física del operador: passed true, validationError null, 799870 triángulos, 23 draws, CPU submit 0.735 ms, GPU instrumentada 1.048576 ms, frame 16.670 ms, viewport 1061×470; heap inicial 100125603 B, final 47034917 B; GPU contabilizada final 35891916 B; reservas de importación pendientes 0. Muestras aisladas, sin inferir regresiones ni fugas.

## Núcleo

`Renderer.updateInstances`: calcula bend una vez para empaquetado y lo comparte con el predicado existente `canOcclude`; usa un solo resultado de oclusión para flags e invalidación. El predicado conserva la misma elegibilidad y evita consultar viento si los requisitos previos no se cumplen. La clasificación de batches retenidos reutiliza el bend calculado. Las filas sin color explícito se rellenan en el TypedArray con el blanco por defecto, sin un array temporal. `rebuild` clasifica batches opacos/transparentes en un recorrido conservando el orden. Sin nuevos módulos productivos, cachés, cambios de layout GPU o dependencias. Se conserva el algoritmo de rangos de subida sin cambios; se descartó una variante que evitaba invocar flush en filas estáticas porque no aportó beneficio consistente en el ensayo. No se modifican atlas, lightmaps, bounds, visibilidad, LOD, ownership ni invalidación de sombras.

## Benchmark reproducible

`node tests/instance-update-benchmark.mjs /ruta/0.9.87 /ruta/0.9.88` (Node v22.16.0). World y Renderer reales, escritura GPU simulada con registro de rangos. Cuatro batches (rígidos opacos, viento, mask, sin sombras), centro de bounds desplazado, color explícito o por defecto, escala no uniforme y casters/occluders. 20 calentamientos y 80 muestras alternadas; cambios de Transform fuera de la región medida. En cada iteración se comparan buffers completos, versiones, rangos, stats, revisiones de caster/occluder y bounds de sombra/viento. No incluye GPU, rendering, física, actualización de Transform authored, ni rebuild; no afirma mejoras de FPS. El control base/base muestra variación de P50 de 0.143808/0.156176 ms en estático 10000, y 2.735669/2.706785 ms en dinámico 10000. Lotes pequeños y escenarios estáticos pueden empeorar.

| Instancias | Dirty | Bytes de subida | Escrituras | P50 ms base → candidata | P95 ms base → candidata | Variación P50 |
|---:|---:|---:|---:|---:|---:|---:|
| 100 | 0% | 0 | 0 | 0.012265 → 0.012137 | 0.018868 → 0.031078 | -1.04% |
| 100 | 10% | 1120 | 10 | 0.064432 → 0.074182 | 0.197346 → 0.121328 | +15.13% |
| 100 | 100% | 11200 | 4 | 0.207630 → 0.216191 | 0.381420 → 0.426715 | +4.12% |
| 1000 | 0% | 0 | 0 | 0.007911 → 0.008760 | 0.012715 → 0.012946 | +10.73% |
| 1000 | 10% | 11200 | 100 | 0.046825 → 0.048242 | 0.107477 → 0.104699 | +3.03% |
| 1000 | 100% | 112000 | 4 | 0.401751 → 0.275296 | 0.611200 → 0.413095 | -31.48% |
| 10000 | 0% | 0 | 0 | 0.170514 → 0.178346 | 0.286013 → 0.321771 | +4.59% |
| 10000 | 10% | 112000 | 1000 | 0.692214 → 0.608150 | 0.968033 → 0.888507 | -12.14% |
| 10000 | 100% | 1120000 | 4 | 2.840042 → 2.402363 | 4.871867 → 3.361299 | -15.41% |

Ensayo preliminar con variante de guardia de flush (descartada): dinámico 10000 P50 2.806569→2.496074 ms, estático 10000 .145100→.154075 ms. Los datos de la tabla corresponden al código final, no a la variante descartada. No se atribuye una mejora universal. Reducción comprobada de consultas de viento para filas rígidas modificadas (antes tres por fila, ahora una), y cero arrays de color blanco por fila cuando no hay color authored. Los datos de subida y rangos no disminuyen.

## Tamaño y pruebas

JS productivo: src 826549→826590 B (+41 B); gzip9 sumado por archivo 281067→281110 B (+43 B). Editor sin audits 259169 B, tools 111776 B sin cambios. Total 1197494→1197535 B (+0.00342%). AGENTS.md intacto. El test focalizado nuevo comprueba consulta de viento una vez por fila rígida modificada, color por defecto restaurado, flags de oclusión, filas estáticas sin escrituras, rangos contiguos y separados y revisiones. 112/112 focalizados; 891/891 Node; 265 JS sintaxis y MJS benchmark sintaxis. Chromium DOM completo, Assets Layout y Virtual Layout código 0. Las suites DOM simulan GPU, pero verifican archivos reales, HTTP, autoría, GLB, gameplay CPU, scripts y prefabs. No se repitió el estrés opcional de historial. Pendiente validación GPU física 0.9.88 y certificación móvil.
