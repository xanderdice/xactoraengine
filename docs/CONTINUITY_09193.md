# Xactora Engine 0.9.193 — Non-Blocking Import (candidata)

## Base y causa medida

.192 PASS funcional, producto Windows/Node 26.14.0 318/318; checkpoint 14/16, repeatedTiming recuperado. Pendientes simulationContinuity e importTiming. En el JSON físico .192 Krampus original 34,116,444 bytes, tres BC7 4096², `textureHashStart` máximo 50.45 ms, RGBA upload 38 ms, slice 50.615 ms, pico de entrada contabilizada 60,702,300 bytes de 67,108,864. No confundir este presupuesto con RAM física. A/B .184 de física aislada mejoró en ambos órdenes pero no se cerró continuidad bajo render concurrente.

## Cambios

- `loadRasterTexture` aporta `decode.digest` al `TextureManager.compressedRasterAsync`; SHA-256 nativo por trabajo `sha256` del `prepareAssetTask` existente. Una sola fuente de verdad del recipe `bc7m6-v1-...`: mismo digest sobre exactamente la vista de bytes de entrada y mismos parámetros. No se modifica el formato KTX2, compresión, resolución, mips ni claves.
- `encodedWork` admite hash junto con decode y upload BC7. No se crea otro pool ni se aumenta la concurrencia. Se copia sólo la vista de imagen, no el backing GLB. `copyRasterInput` usa una asignación contabilizada y tramos cooperativos de hasta `RGBA_BAND_BYTES` (256 KiB), mide asignación y copia, verifica abort y cede según el presupuesto existente. Reutilizado para las dos rutas raster Worker anteriores. El buffer de la copia se transfiere una vez, no se conserva. El digest de 32 bytes se valida; se mantiene el `finally` que libera reserva. Una copia comprimida completa adicional es necesaria para no desprender la entrada compartida; se reserva temporalmente y libera antes de la decodificación. No se mide memoria nativa interna de WebCrypto.
- Si no hay Worker o la reserva explícita adicional no cabe, se mantiene SHA-256 nativo directo de la .192, sin elevar el presupuesto. Contadores `hashWorkerJobs`, `hashDirectJobs`, `hashBudgetFallbacks`, `hashCopyBytes` en el informe existente. El fallback puede conservar bloqueos del hilo principal; no se aplica en fallo de Worker, que se propaga. No modificar caché ni fallback de otras rutas. No se introduce caché de hashes persistente.
- El Worker puede quedar retenido sólo dentro de una importación GLB registrada en `_activeGLBImports`, para reutilizarlo en el siguiente trabajo; `loadGLB` conserva su limpieza de workers ociosos, y renderer.dispose cancela. Las llamadas raster independientes cierran la lease. Cancelación previa a dispatch o durante el Worker cubierta por pruebas. `textureHashDispatch` mide construcción/postMessage real en Main (la lease es diferida); `textureSourceAllocate` y `textureSourceCopy` mantienen el coste en el informe. `slowestRGBAWrite` incluye ms, bytes, rows, width, y, sin modificar tamaños de bandas ni feedback, fences o límites. No existe evidencia suficiente para bajar el máximo de banda o aumentar Workers simultáneos todavía.
- Sólo tres módulos src modificados (`assets/glb.js`, `core/cooperative-work.js`, `gpu/textures.js`), no nuevos módulos, dependencias, cambios de Clock, física, WGSL o resolución. Referencia .184, gates y AGENTS.md intactos. Hashes candidate actualizados.

## Evidencia interna CPU (no hardware de referencia)

Linux, Node 22.16.0; comparación de la ruta de hash de `loadRasterTexture` con consumidor aislado, `BrowserWorkerAdapter` (worker_threads), bytes sintéticos de imagen con vista de backing más grande; 9 iteraciones alternando orden por tamaño, mediana de las 8 posteriores a la primera. Se reutiliza Worker en scope de GLB durante el ensayo, no prueba de importación integral. Se compara digest exacto; no se ejecuta decoder/GPU en el benchmark.

| Entrada | P50 operación máxima Main .192 / .193 ms | P50 slice .192 / .193 ms | P50 tiempo total .192 / .193 ms |
|---|---:|---:|---:|
| 8 MiB | 12.062 / 0.333 | 12.062 / 1.249 | 17.324 / 8.202 |
| 20 MiB | 49.715 / 0.984 | 49.715 / 3.213 | 58.297 / 18.243 |

Primera muestra 8 MiB (arranque Worker frío): total 9.105 → 71.984 ms, operación máxima 3.523 → 2.374 ms. 20 MiB primera muestra con Worker ya existente: 69.232 → 68.683 ms. La latencia total fría puede subir; no extrapolar resultados aislados a N5030 ni rAF. Pico de entrada explícito aislado 8 MiB: 8,388,640 → 16,777,248 bytes; 20 MiB: 20,971,552 → 41,943,072 bytes; no incluye memoria interna nativa. En la carga GLB fría la copia hash es secuencial a la copia raster ya existente; en cache hit puede aumentar el pico local, siempre acotado. La copia completa del GLB no se realiza para hash. No afirmar ahorro de memoria física, ni eliminación de todos los bloqueos del driver.

## Validación interna

Linux Node 22.16.0: suite completa 1112/1112 en dos grupos disjuntos (82 archivos, 917 pruebas; 15 archivos, 195 pruebas), concurrencia 2. Primera ejecución monolítica interrumpida por timeout tras 922 pruebas aprobadas; los dos lotes finales se completaron sin omisiones o fallos. Suite fija auditProduct 318/318. Pruebas focalizadas de native-compression y texture-transfer 23/23. npm run check 369 JS. Chromium: decoder nativo directo regional PNG/JPEG, comparación píxel a píxel, cancelación y Blob stream PASS. Worker real Node: SHA-256 exacto, receta cacheada BC7 con GPU double, vista fuente intacta, reserva y liberación, fallback acotado, reutilización Worker y cancelación PASS. No se certifica Worker de navegador con WebCrypto en origen seguro, WebGPU físico, OPFS ni latencia GPU real en este entorno. No se reejecutó la comparación física A/B de navegador independiente porque el subsistema físico quedó intacto; pruebas Node incluidas.

## Próxima puerta

START.bat → Unified Update Lab → seleccionar Krampus → ejecutar todas las pruebas → descargar sólo `xactora-unified-update-0.9.193.json`. Evaluar `textureHashDispatch`, `textureSourceAllocate`, `textureSourceCopy`, hashWorkerJobs/direct/budgetFallbacks, slowestRGBAWrite, memoria, rAF frío y tres recargas. La .193 no cambia el solver ni soluciona por sí misma simulationContinuity. Si los stalls siguen presentes, distinguir CPU, driver y scheduling nativo; no alterar Clock, resolución, mipmaps, calidad ni gates. Sólo considerar más paralelismo si evidencia física demuestra beneficio con reservas acotadas; autorización explícita previa si requiere cambio arquitectónico según AGENTS.md. Certificación authored baker, interacción editor, juego autónomo WebGPU y móvil pendientes.
