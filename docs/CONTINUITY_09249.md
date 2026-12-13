# Xactora Engine 0.9.249 — Regional BC7 & Memory Consolidation

## Base y restricciones

ZIP .248 SHA-256 `45ff6be4a789750eb39dab60fb24dbb1e45737e49804d1d14f10628bad506b96`; JSON .248 SHA-256 `f5ceaa71c5eabd9c058fa7a9d8a4f5db4569dd1dc1bd209abbf56ceb1e880ecb`. Complete, passed:true, 16/16 gates, producto 412/412 Windows Node v24.16.0, continuidad estricta, paridad regional BC7 sRGB/normal exacta. Heap natural 56,36→18,19 MiB a 60 s, GPU final 14239620 B. Krampus 34116444 B, 800000 triángulos, tres texturas BC7 4096², 67108944 B residentes, fuente codificada retenida cero, cold 2183,42 ms. Perfil reference-4gb presupuestario, no emulado; host 68047794176 B, 5 procesadores lógicos, deviceMemoryHint 32. PhysicsIslands/adaptivePhysics no admitidos; certificación física N5030/UHD605/móvil y producto pendientes.

AGENTS.md leído íntegro antes de cambios; SHA-256 `b847db7635609638f941662ecd6a2ac319d99286ebfe87aa6955b29daed1310b`. Referencia .184 y 16 gates intactos. Sin nuevas dependencias ni cachés persistentes, no cambios de Clock/solver/API incompatibles.

## Implementación

- `src/gpu/bc7.js`: consumidor común de bloques con coordenadas locales para lectura y globales para destino y persistencia. Proveedor ascendente opcional, valida cobertura consecutiva, reutiliza scratch. Ruta original descendente para escritor secuencial. Mismo shader BC7.
- `src/gpu/textures.js`: base block-aligned por bandas full-width con scratch de media banda, copia de primer mip a textura completa y mipmaps siguientes uno a uno con retiro por fence/map. Filtro WGSL idéntico; conserva tratamiento de dimensiones impares en mips posteriores. Reservas y admisión GPU/CPU explícitas (incluye comparador de backing previo en disco). Conserva camino serializado cuando no hay presupuesto para residente simultáneo. Sin escritor posicional, usa ruta anterior; sin almacenamiento escribible, rolling de base completa y mips sucesivos, sin serialización innecesaria; mantiene respaldo comprimido exigido por `setMip()` síncrono. La decodificación nativa aún puede materializar imagen completa en memoria nativa.
- `editor/projects.js`, `editor/main.js`: capacidad posicional explícita sobre escritor OPFS existente, cobertura exacta, límites, rechazo de solapamientos, huecos e invalidación; mantiene escritura secuencial. No nuevo almacén ni cambio de receta KTX2. Un derivado válido confirmado puede quedar si falla posteriormente la publicación residente.
- `editor/audits/texture-audit.js`: compara ruta full staging secuencial contra regional, KTX2 y residente de cada mip sRGB/normal; comprueba restauración sin disco. Misma acción completa del laboratorio y mismos gates.
- `editor/audits/worker-scene-audit.js` y prueba lifecycle: diagnóstico de ventana sin avance con modo, frames, pasos, ticks y contadores; no cambia umbrales ni resuelve por sí solo intermitencia.

## A/B reproducible con doble GPU

`node --test tests/native-compression.test.js` incluye oráculo de bloques no uniformes, raster 512×516 en bandas de 73 filas, tail de 4 filas, salida exacta frente a ruta original. Medición de ledger y asignaciones, no GPU física, no latencia certificada. Ruta directa: staging 1408852→919552 B (−34,73%), pico GPU 2286292→1796992 B (−21,40%), 353136 B BC7 exactos (351792 GPU→GPU y 1344 CPU upload); sin reread de disco. Rolling no regional: 1320960 B staging, 2198400 B pico. Ruta serializada bajo presión: pico 1933156→1443856 B; 10 lecturas de rango. Fallos de escritor/commit/validación/cancelación/raster incompleto liberan recursos y reservas. Posicional comprueba cobertura y bytes; integración de proyecto escribe archivo real con Node, GPU simulada. Sin disco: restauración 3→0, respaldo exacto y liberación final.

Cálculo 4096²: cadena RGBA 89478484 B (85,33 MiB); base regional 64 filas de 4096 texels, 1 MiB, half 0,25 MiB y mip1 16 MiB; pico mip1+mip2 20 MiB (20971520 B), reducción 76,56%. No predice pico físico global, no suma categorías superpuestas ni extrapola a heap/driver; comprobar paridad y latencia GPU reales con Unified Update Lab completo. Sin almacenamiento escribible no se descarta backing: requeriría otro contrato de recuperación, no se rompe API existente.

## Validación final

Linux Node v22.16.0. Regresión integral `node --test --test-concurrency=2 tests/*.test.js`: 1255/1255, 261379,53 ms, sin fallos, omisiones, cancelaciones ni todo. Producto oficial `auditProduct()`: 413/413, 137252,96 ms, sin fallos, omisiones, cancelaciones ni todo. Focalizadas finales de compresión/transferencia: 38/38, 2926,93 ms. Sintaxis `npm run check`: 387/387 JavaScript; primer chequeo concurrente interrumpido por timeout de herramienta, repetición completa aprobada. Una ejecución preliminar integral interrumpida no constituye resultado de suite; corrida final completa aprobada. Prueba temporal histórica PASS en la corrida final; causa exacta de intermitencia anterior no demostrada. Referencia 39/39 hashes y candidato 60/60 hashes verificados, 118/120 archivos de núcleo byte idénticos, ningún original eliminado. Validación física .249 pendiente; .248 es checkpoint aprobado.

## Cierre de etapa

Congelar .249 como checkpoint de desarrollo únicamente tras una corrida física completa aprobada que ejercite staging regional y restauración sin disco. No se recomienda continuar generando ZIP por optimizaciones hipotéticas. No se certifica 1.0, dispositivos físicos low-end/móviles, heap/driver exhaustivo o causa definitiva de intermitencia temporal. Mantener respaldo comprimido sin almacenamiento mientras exista el contrato síncrono; cualquier sustitución debe ser autorizada y demostrar recuperación equivalente.
