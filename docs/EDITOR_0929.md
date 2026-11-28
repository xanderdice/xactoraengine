# Xactora Engine 0.9.29 — Corrección de la auditoría nativa

- La auditoría 0.9.28 del operador terminó con `passed:false`, `animatedId is not defined` en `auditTextureVisual`. La causa era una copia accidental de `sceneRoundtrip` dentro de la auditoría de texturas; se elimina exclusivamente esa copia. El gate de personajes permanece en `auditPreview3D`, sin cambios ni relajación de criterios. El fallo de JavaScript no demuestra un fallo gráfico ni una auditoría aprobada.
- Nueva regresión ejecutable en `tests/editor-resources.test.js` reproduce la excepción exacta sobre el código anterior (exponiendo la función de auditoría para invocarla); pasa tras el fix. Usa TextureManager, material, ownership y escena reales con decodificador y HDR sintéticos y dispositivo simulado. Verifica restauración, reemplazo, liberación y ausencia de referencias temporales. No sustituye prueba física.
- 773/773 Node, 252/252 sintaxis, regresión Chromium con HTTP, disco, GLB y PNG reales, GPU/LocalStorage simulados, 0 errores de página. Grafo estático: 252 módulos, 959 aristas, 0 ciclos, imports ausentes o externos. Núcleo 89 JS / 764154 B idénticos; editor JS 151097→149671 B (−1426 B, −0,9438%); herramientas idénticas. Sin dependencias, cambios de formato o trabajo por frame. No se midió mejora de FPS.
- Operador 0.9.28: 13 hits de caché, P50 19,03 ms, rango 15,615–20,18 ms, sin cola; último trabajo de fondo registrado 1203,4 ms incluyendo cola. No hay misses en el log y no permite comparar causalmente contra otra versión. Auditoría física completa 0.9.29 pendiente.
- START 8918, ZIP sin validation/. Siguiente: confirmar `preview3D.sceneRoundtrip` y auditoría global en GPU física, luego controles y selección persistente de clips. Ver `docs/EDITOR_0929.md` y `docs/CONTINUITY_0929.md`.

## Reproducción

`node --test --test-name-pattern="texture visual audit completes" tests/editor-resources.test.js` (1/1). `npm test` (773/773, exit 0), `npm run check` (252, exit 0), `python tests/editor-dom.py` (exit 0). La prueba de Chromium no ejecuta el gate físico completo. En hardware del operador, Ayuda → Auditar editor → Auditoría WebGPU nativa. Conservar el JSON completo, aunque falle.
