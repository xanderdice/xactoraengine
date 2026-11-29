# 0.9.79 — Preview Readback & Code Consolidation

## Base y consola física

ZIP base 0.9.78 SHA-256 `a4156e71619a578f32deaa1861775fd8d343ece0f2686d7005cea2987a498a0b`. Consola del operador: 1799 líneas, `passed:true`, `validationError:null`, 799870 triángulos, 23 draw calls, CPU submit 0,515 ms, GPU instrumentada 0,98304 ms, frame 16,675 ms, viewport 1064×198. Heap utilizado antes/después 49315505/38560291 B; GPU contabilizada 36606992/32403172 B, pico 53353364 B. Dos assets residentes, 13 miniaturas y cero escrituras pendientes al finalizar. No demuestra ausencia de fugas ni aceleración frente a otros tamaños de viewport. El log no prueba manualmente la reapertura de la cámara de autoría.

1780 capturas interactivas sobre dos IDs (394 y 1386), mediana total 6,020 ms, máximo 47,150 ms; mediana readback 4,6975 ms, mediana cola 0,060 ms; 466616320 B de salida acumulada (445 MiB), no RAM/VRAM residente. 15 previews de assets adicionales. El log no identifica si todos los movimientos fueron necesarios ni cuánto tiempo duró cada gesto. No se infiere un fallo por la cantidad de eventos. El código aún lee descriptores de malla/clip en cada captura y carga/libera recursos no residentes; evaluar conjuntamente propiedad, presupuesto y cancelación antes de cambiar ese contrato.

## Cambios

- `editor/preview.js`: `previewPixels` copia bytes directamente cuando las filas son contiguas, o copia cada fila útil cuando hay padding. Ajusta canales BGRA y alpha opaco sobre la salida independiente, sin retener el buffer mapeado. Mismas dimensiones, resolución, captura GPU, orden de liberación y alcance de la API. No se altera shader, propiedad GPU ni cola de capturas.
- `editor/assets.js`: una implementación de reset de observador, cola y referencias de filas; `VirtualRows` la llama al remontar. Se evita reset duplicado antes del remonte conectado; se conserva limpieza cuando panel desconectado y cuando se invalida caché. La caché mantiene su límite y reglas de prioridad y cancelación.
- `editor/main.js`: reutiliza `assetBytes` para leer preview cacheado (binario y fallback base64). Sin otro decodificador.

## Medición

`XE_BASELINE_ROOT=/ruta/xactora-engine-0.9.78 node tests/editor-preview-pixels-benchmark.mjs` (PowerShell: establecer `$env:XE_BASELINE_ROOT`). Importa módulos reales de ambas versiones, Node 22.16.0, 100 calentamientos por implementación, 50 lotes alternados de 20 conversiones. Datos deterministas; identidad de bytes comprobada. Cuantiles sobre medias de lote, ms por conversión; no GPU, Canvas, HTTP, FPS, ni heap global. P95 BGRA con padding empeoró; no extrapolar.

| Formato | P50 base/candidata ms | P95 base/candidata ms |
|---|---:|---:|
| RGBA 256×256 | 0,311731 / 0,173908 | 0,429687 / 0,252605 |
| BGRA 256×256 | 0,299559 / 0,145580 | 0,379916 / 0,286927 |
| RGBA 257×256, padding | 0,307402 / 0,125962 | 0,544249 / 0,323954 |
| BGRA 257×256, padding | 0,296410 / 0,179523 | 0,415771 / 0,511449 |

Prueba Chromium con `AssetBrowser` real y fuente raster controlada: 2→1 llamadas a `IntersectionObserver.disconnect` en remonte normal con scroll inicial cero. Nuevo test conserva las pruebas de cache visible y navegación existentes; medición base realizada sobre código original extraído con instrumentación temporal equivalente. No implica mitad de coste total de render.

## Tamaño y auditoría

Comparación directa de ZIP 0.9.70→0.9.78: JS `src` 824052→824500 B, JS editor sin `editor/audits` 248454→258816 B, JS `tools` 109294→111415 B; auditorías independientes JS 553899 B sin cambios. Total productivo de esos tres grupos 1181800→1194731 B (+1,09%). Docs Markdown y tests crecen por historial y cobertura; no retirar cobertura para reducir bytes. ZIP 2091883→2138241 B. En 0.9.79, `editor/preview.js` +87 B, `editor/assets.js` -102 B, `editor/main.js` -35 B, total -50 B productivos; sin nuevos archivos productivos. Código `src/` y `tools/` byte por byte igual. No se certifica ausencia absoluta de duplicaciones o código muerto.

877/877 Node; `npm run check` 265 JS; `node --check tests/editor-preview-pixels-benchmark.mjs`; `python tests/editor-dom.py`, `python tests/editor-assets-layout.py` (repetido con nuevo check del observador) y `python tests/editor-virtual-layout.py` código 0. Casos de conversión tight/padded, subview y formatos RGBA/BGRA, release y errores de preview, catálogo de 10000, escenas y materiales. Chromium usa GPU simulada; GPU física 0.9.79 pendiente. AGENTS.md protegido e intacto SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`.

Próximo: medir coste integral de capturas y residencia de fuentes de geometría/texturas recuperables; examinar por qué descriptor se lee en cada interacción y reducir sólo si se preservan actualizaciones, propiedad, presupuesto, orden de liberación y fallbacks. La consolidación sigue siendo incremental y guiada por evidencia; no cambiar arquitectura ni introducir cachés paralelos para perseguir un tamaño objetivo.
