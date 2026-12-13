# Xactora Engine 0.9.196 — Diagnostic & Memory Recovery (candidata)

## Base física

Informe `xactora-unified-update-0.9.195.json`: PASS funcional, Windows Node 26.14.0, producto 318/318, checkpoint 14/16; pendientes `simulationContinuity` e `importTiming`. Krampus 34.116.444 B, 800.000 triángulos, 3 mapas BC7 4096². Importación fría 11187,055 ms; máximo rAF 283,395 ms; slice 13,265 ms. LoAF 238,22 ms, blocking 187,27 ms, atribución PerformanceObserverCallback 181,73 ms; atribución no prueba causal exclusiva. `geometryPreparation`: source/view/copied 26.585.856 B, decodedAllocationBytes 43.571.712 B, decodedAvoidedBytes 0. No se conoce si Krampus usa Float32 intercalado alineado elegible. No modificar Clock, dimensiones, calidad, shaders, presupuestos, fences ni gates.

## Implementación

1. `src/core/frame-diagnostics.js`: conserva hasta el límite previo de entradas nativas (64 en el laboratorio) y total de entradas elegibles. No consulta scripts ni construye sus registros dentro del callback. `report()` materializa los mismos primeros ocho scripts por entrada y reemplaza cada referencia nativa por el registro ordinario, sin repetir la extracción en informes posteriores. Conserva los filtros y política de descarte originales; el laboratorio llama report después de cancelar rAF y terminar las recargas medidas. Las referencias nativas se retienen hasta expulsión/reset/informe; no se certifica memoria nativa. `browserObserverCost` cuenta exclusivamente callbacks entregados (incluye getEntries y capture; no toma registros manual ni materialización). `editor/audits/texture-audit.js` lo expone en `longAnimationFrames.observerCost`; sin modificar condiciones del checkpoint ni la cadencia de muestreo. La llamada nativa getEntries o GC todavía puede provocar pausas.
2. `src/assets/glb-data.js` extiende el préstamo Float32 explícito con opción `borrowStridedFloat32`; el modo por defecto y el préstamo denso anterior permanecen compatibles. En little-endian, alineado, stride entero múltiplo de cuatro y ancho válido, sin sparse ni backing compartido, devuelve vista con stride en elementos Float32. `primitiveGeometry` usa pasos de posición/normal/UV por separado. Sin retener fuente en resultados ni alterar reflexión LH, winding, radio, atributos, índices o mallas finales. Fallback de datos desalineados, sparse y otros formatos conserva decoder general y validaciones. Reserva previa del Worker continúa conservadora; asignaciones reales evitadas se contabilizan por el mismo mecanismo. Beneficio en importación fría y recargas de modelos elegibles; no cambiar layouts de render.
3. `src/assets/texture-transfer.js` devuelve la vista scratch existente cuando ocupa el rango completo; `src/gpu/textures.js` reutiliza la vista devuelta si representa la capacidad completa. No altera reservas, BYOB, verificación EOF, cancelación, datos, llamadas GPU o fences. Ahorro de objetos/vistas, no de megabytes residentes.
4. `src/core/snapshot-delta.js`: copia directa de palabras Uint32 de bloques modificados al codificar y reconstruir, sin crear subarray por bloque. Formato, máscara, límites, validación antes de mutación, signed zero y valores bit-exactos intactos. `src/core/scene.js` reutiliza equalRange para snapshots del mismo frame y época; cuando cambia época conserva la excepción de flags original. No altera ownership, topología ni pasos físicos.
5. Se probaron asignaciones explícitas de gravedad y del desplazamiento de 3 componentes en integración y compartir parentVersion en captura. Se descartaron ambas: primera P50 total moving 5000 11,33→9,88 ms y orden inverso 12,48→12,30 ms, P95 mixto y contactos 1000 1,31→1,34 ms; segunda captura estacionaria 5000 P50 0,589→0,759 ms y 0,656→0,748 ms. Sin beneficio consistente de integración/solver. No publicar cambios experimentales en física. El núcleo físico de .195 y el Clock se preservan byte a byte. No se garantiza cierre de simulationContinuity.

## A/B local Node 22.16.0

Geometría: 20 muestras por orden tras cuatro de calentamiento, sin GPU/IO. Resultados exactos comparados con assert.deepEqual; asignaciones explícitas derivadas del mecanismo reserveDecoded.

| Fixture | .195 P50 | .196 P50 | Reducción |
|---|---:|---:|---:|
| 300.000 vértices intercalados | 98,229 ms | 29,081 ms | 70,40% |
| Idem, orden inverso | 88,641 ms | 26,843 ms | 69,72% |
| Asignaciones explícitas | 20.400.000 B | 10.800.000 B | 47,06% |
| 300.000 intercalados sin normales | 86,773 ms | 42,206 ms | 51,36% |
| Idem, orden inverso | 75,115 ms | 37,388 ms | 50,23% |

Denso P50 27,94→30,31 ms y orden inverso 25,35→26,71 ms: leve coste adicional, no mejora. Asignaciones densas iguales. Alineación real de cada rango determina beneficio. No equivale a tiempo integral ni heap/VRAM físicos.

Codec delta: 85.000 palabras (340.000 B), 50 muestras después de 20 de calentamiento, orden alternado; comparación inversa en proceso separado. 1% bloques modificados, encode P50 0,10093→0,09362 ms y 0,11652→0,09029 ms; apply P50 0,00764→0,00176 ms y 0,00695→0,00179 ms. 25% cambios encode 0,16542→0,14841 ms y 0,16952→0,15683 ms; apply 0,04390→0,03835 ms y 0,04677→0,04154 ms. 75% cambios encode 0,11564→0,10781 ms y 0,13401→0,10751 ms; apply 0,06982→0,07040 ms y 0,06895→0,07033 ms (leve coste). Payload exacto y sin vistas de bloque. No extrapolar a Hz del Worker/render. Reproducir con `node tests/glb-geometry-benchmark.mjs BASE CANDIDATE` y `node tests/snapshot-codec-benchmark.mjs BASE CANDIDATE` solo internamente.

## Validación

Linux Node 22.16.0: 1125/1125 pruebas, una corrida completa con concurrencia 2 (40,649 s), 318/318 producto, 130/130 focalizadas, 369 archivos JavaScript comprobados. Nuevas regresiones de atribución perezosa y limitada, geometría intercalada con fallback/bounds y scratch completo; suites existentes verifican Worker real Node, cancelación, codec, reconciliación, paridad y liberación. El modelo de GPU de Node no certifica WebGPU físico, LoAF nativo Windows ni RAM real. No se ejecutó prueba GPU física ni se obtuvo evidencia física de mejora .196. Sin dependencias ni Workers nuevos; AGENTS.md SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`. Referencia A/B .184, física y Clock intactos. No incluir carpeta validation/.

## Siguiente validación

START.bat → Unified Update Lab → Krampus → ejecutar todas las pruebas → descargar únicamente `xactora-unified-update-0.9.196.json`. Revisar `longAnimationFrames.observerCost`, rAF/slices, geometryPreparation, memoria por fases, tres recargas, wire bytes/paridad, pack/apply, continuidad física y A/B orientado por versión. Criterios de aprobación intactos, objetivo no certificado. No declarar checkpoint 16/16 ni 1.0 estable.
