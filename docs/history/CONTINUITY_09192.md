# Continuidad 0.9.192 — Physics & Import Recovery (candidata)

Base .191 original, no reiniciar. AGENTS.md exclusivo del operador, SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`. Leer íntegramente AGENTS.md, CODING_RULES.md, COORDINATES.md, CONTINUITY_0970.md, EDITOR_0970.md, ROADMAP_1_0.md, README y CHANGELOG. JS ES Modules/WGSL, único Clock, Worker autoritativo, Main propietario GPU, GUID no reutilizable y retiro por fence; sin dependencias, downscale o cambios de presupuesto/gates. Datos CPU recuperables de paso, scratch acotado. No distribuir validation/.

## Base física .191

Informe `xactora-unified-update-0.9.191.json` SHA-256 `373ffd192687ed06cbe43ecc17f1806f731f7ace451784dd66625a2aef230058`. Windows Node 26.14.0, referencia 4 GB sin emulación, 318/318 producto, PASS funcional. Checkpoint 13/16: simulationContinuity, importTiming, repeatedTiming FAIL. Simulación física 1000/2500/5000: 120/61/38 pasos durante 2.00331/2.00972/2.000535 segundos de pared; descartes 0/.4763767/.813125 s. Fría rAF 216.725 ms, bloque CPU 38.165 ms, mayor operación textureKTXWriteStart 37.35 ms. Recargas 83.385/216.665/33.310 ms rAF máximo; bloques CPU 18.790/22.945/21.270 ms. El salto de la segunda recarga no demuestra causa exclusiva en el importador; `textureDiskUpload` máximo frío 3.44 ms y warm 3.99 ms, por lo que la banda adaptativa es una medida preventiva acotada, no una corrección causal demostrada. No variar los gates.

## Cambios .192

- `lengthExceeds` en math.js: decisión exacta de comparación positiva mediante máximo absoluto (si supera el límite, verdadero; si no supera su mitad, falso); en casos ambiguos o no finitos usar `vectorLength` anterior. Conserva umbral `1e-8`, operaciones de velocidad, iteraciones, CCD, orden y precisión. Usado para continuar movimiento e impulsos de fricción; no cambia el cálculo de norma cuando se necesita su magnitud. Nueva prueba exhaustiva de valores finitos, extremos, NaN, Infinity, signed zero y Float32Array.
- `TextureManager.uploadDisk`: conservar rango/scratch máximo 1 MiB y fence por rango. Empezar escrituras nativas en 512 KiB; mismo `adaptTransferBand`, entre una fila BC7 y el máximo previo según medida de inicio nativo, con crecimiento sólo tras ocho llamadas rápidas. Usar subarray sin copiar, filas completas y posiciones globales exactas, scope de validación/OOM cerrado antes de cualquier await, comprobar cancelación y presupuesto entre bandas. `uploadedBytes` se contabiliza tras fence como antes. Contadores `diskWrites`, `diskMaxWriteBytes`, `diskMinWriteBytes`, `diskReductions`, `diskGrowths` en informe existente. No reducir cantidad de datos, read ranges, resolución ni calidad; no añadir buffers. En fallo/abort/device lost se conserva el finally y la liberación de staging no publicado, manteniendo el recurso anterior cuando procede. Posible coste extra de llamadas nativas en recargas; medir en hardware.
- KTX2 incremental inicia con 128 KiB en lugar de 256 KiB, misma realimentación, mínimo y máximo anteriores; no alterar bytes KTX ni encoder. No se ha demostrado una relación entre tamaño de banda y el stall de .191.
- Sin nuevos módulos runtime ni dependencias. `src/` 112 JS: 1,222,004 → 1,223,779 bytes (+1775), suma gzip9 por archivo 388,065 → 388,502 (+437), medida con Python gzip mtime=0. Cinco módulos de src modificados. Referencia .184 intacta.

## Evidencia interna CPU

Linux, Node 22.16.0. Microbenchmark aislado: 5,000 vectores `[.5+(i%37)*.001,-.163,.25]`, 100 repeticiones por bloque, 10 bloques alternando orden, descartar primero. Mediana aproximada 18.48 → 3.38 ms para 500,000 comparaciones (~81.7% menos). No extrapolar a toda la física; para vectores ambiguos se mantiene la norma y el coste puede ser mayor.

`node tests/physics-integration-benchmark.mjs --moving <base .191> <candidata .192>` y orden inverso, sólo interno. 130 iteraciones, 50 muestras tras calentamiento. Las columnas de este runner dev son posicionales; tabla orientada explícitamente por identidad. No es prueba GPU, ni certificación N5030/60 Hz.

| Actantes | Orden | .191 P50 total ms | .192 P50 total ms | .191 P95 total ms | .192 P95 total ms |
|---:|---|---:|---:|---:|---:|
| 2500 | .191/.192 | 5.295 | 4.763 | 9.644 | 8.678 |
| 2500 | .192/.191 | 5.056 | 5.040 | 8.437 | 8.825 |
| 5000 | .191/.192 | 12.201 | 10.328 | 18.671 | 17.797 |
| 5000 | .192/.191 | 11.180 | 14.240 | 23.746 | 24.617 |

Paridad autoritativa y visual exacta. Rendimiento completo mixto, no afirmar recuperación sostenida. Comparación de contactos/raycast y 180 pasos mixtos exacta. Mantener pruebas y referencia histórica única .184.

## Validación interna

`node --test --test-concurrency=2 tests/*.test.js`: 1107/1107, 0 fallos/omisiones. Suite fija `auditProduct()` 318/318. 44/44 focalizadas (core, native-compression, texture-transfer, physics-ab). `npm run check`: 369 JS. Chromium Workers dedicados con puente Blob clásico sólo de prueba, comprobación digest simulada por bytes en origen opaco (Node comprueba digest real), ambos órdenes, 10 integraciones, 360 pasos mixtos, cancelación/terminación PASS. GPU double de recarga BC7 comprueba bytes, offsets, reducción de 512 a 256 KiB tras inicio lento simulado, conservación de máximo 1 MiB pendiente, misma cantidad de lecturas/fences, rollback al cancelar y reservas a cero. No equivale a medición de GPU física ni de OPFS, ni demuestra disminución de stalls. Pruebas del checkpoint intactas.

## Próximo paso

START.bat → Unified Update Lab → seleccionar Krampus → ejecutar todas las pruebas → descargar únicamente `xactora-unified-update-0.9.192.json`. Pestaña visible. Evaluar tres gates pendientes, carga concurrente, latencia fría/repetida, contadores de bandas y presupuestos. Priorizar diagnóstico profundo de integración masiva y coste de scheduling nativo, no perseguir microbenchmarks aislados si no se trasladan al total. Si es imprescindible una modificación arquitectónica importante, solicitar autorización explícita según AGENTS.md. No cambiar Clock, deuda, cantidad de cuerpos, precisión o calidad para aprobar. Certificación authored baker, interacción real editor, juego autónomo WebGPU y móvil aún pendientes. No declarar 1.0 estable.
