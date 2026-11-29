# 0.9.73 — Material Swatches & Snapshot Efficiency

## Base y evidencia física

Base ZIP 0.9.72 SHA-256 `b1ce9a8410dc1fab1e3f13bb746332afcad36009186137ae2cfc8feddbdefa98`. Consola física del operador 0.9.72: `passed:true`, `validationError:null`; 799858 triángulos, 23 draws, CPU submit 0,450 ms, GPU instrumentada 0,852 ms, frame 16,665 ms, viewport 1037×215. Heap 23550197→33991645 B y GPU contabilizada 36787156→32583336 B; muestras aisladas, no comparables directamente con viewport anterior ni evidencia de fuga. 37 registros de preview, 36 no cacheados, máximo queueMs 1391,725. No hay registros de `Editor preview invalidation JSON` en la consola; no se puede atribuir cada recaptura a una edición. La invalidación global de cambios de mapas sigue siendo una ruta conocida y pendiente de medición.

## Inspector de materiales

- Cada botón de mapa conserva nombre, selección virtualizada y retirada. Si hay raster asignado muestra la imagen con un canvas pequeño (máximo 64 px por eje). Reutiliza el canvas raster ya presente en `AssetBrowser.previews`, si existe; de lo contrario lee el asset por ID con `ProjectResources.previewTexture` y sus límites actuales. No mueve el canvas de Assets, no crea otra caché ni archivo de miniatura ni textura WebGPU. Los slots con el mismo ID reutilizan una muestra visible; las lecturas se serializan dentro del Inspector montado y las respuestas obsoletas no se publican (revisión del slot y conexión DOM). Una lectura fría puede decodificar la fuente y consumir presupuesto CPU temporal; errores se registran y conservan nombre. KTX2 no tiene preview raster; no se añade transcodificador. No cargar todo el catálogo ni generar imágenes para opciones fuera del Inspector.
- Color base RGBA, especular RGB y emisión RGB: muestra CSS de los factores lineales convertidos a sRGB, con fondo de transparencia. El HDR se recorta únicamente para la visualización SDR de la muestra; los valores numéricos authored siguen completos y editables. La muestra cambia en el evento input sin escribir disco adicional; el contrato onchange existente guarda los valores. No se añade picker de color que cuantice los valores HDR ni se cambia WGSL.
- No se cambia el formato `.mat`, GUID, registro `.xac`, codec ni ownership. UI únicamente para materiales, sin cambiar inspectores de luces/otros componentes.

## Backlog: capturas de historial

Se traslada la función `snapshotJSON` desde `editor/main.js` a `editor/scenes.js`, propietario de utilidades de documentos authored. Se conserva JSON.stringify y el límite exacto de 8 MiB UTF-8. Un texto JSON de hasta floor(8 MiB / 3) unidades UTF-16 siempre cabe, incluso caracteres no ASCII, surrogates y pares; para tamaños ambiguos se conserva `new Blob([json]).size` y los de longitud superior al límite se rechazan directamente. Se evita la asignación de Blob sin cambiar bytes ni historial, FIFO, rollback, detección de cambios o GUID. No se afirma que desaparezcan las capturas anterior/posterior.

Medición reproducible: `node tests/editor-snapshot-benchmark.js`, Node 22, 30 muestras por tamaño, orden alternado, mismo documento. Compara la implementación exacta de 0.9.72 con la función actual. P50/P95 ms de JSON.stringify + comprobación de tamaño; no incluye serialización ECS, HTTP, disco, GPU ni FPS.

| Actantes | Bytes JSON | Base P50/P95 | 0.9.73 P50/P95 | Reducción P50 | Blob por captura |
|---:|---:|---:|---:|---:|---:|
| 100 | 30135 | 0.118 / 0.479 | 0.069 / 0.169 | 41.3% | 1→0 |
| 1000 | 301935 | 1.706 / 3.100 | 1.263 / 1.980 | 26.0% | 1→0 |
| 5000 | 1513935 | 9.842 / 16.450 | 7.380 / 9.038 | 25.0% | 1→0 |
| 10000 | 3028935 | 17.773 / 49.413 | 17.702 / 39.049 | 0.4% | 1→1 |

El caso 10k cae en fallback y no elimina Blob; la variación de tiempos no implica mejora material ahí. No se ha medido heap estabilizado ni RAM física total. Una medición inicial concurrente con las regresiones fue más ruidosa; tabla corresponde a ejecución posterior. Se conservan pruebas exactas del límite con ASCII, multibyte y astral.

## Pruebas y alcance

- `npm test`: 871/871, 0 fallos. `npm run check`: 261 JS, código 0 final (incluido benchmark nuevo).
- `python tests/editor-dom.py`: código 0, incluyendo mapas asignados, canvas de ambos slots, eliminación, persistencia, renombrado, reimportación, recurso compartido, historial y liberación. GPU y LocalStorage simulados; DOM/HTTP/disco reales.
- `python tests/editor-virtual-layout.py`: código 0, 10k actantes/assets, catálogo virtual, fixture de swatches: 2 canvas de textura para un asset, una lectura, 3 muestras de color, conversión lineal correcta, cambio visual sin guardado extra, retirada/reasignación, KTX2 sin canvas, sin errores de página. `python tests/editor-assets-layout.py`: código 0, mantiene pruebas de caché e invalidación selectiva.
- `src/` y `tools/` idénticos byte por byte; AGENTS.md intacto, SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`. Sin nuevas dependencias ni módulos de producción. No certifica 1.0 ni GPU física de 0.9.73. Próximos pasos: validar físicamente, medir heap/capturas sostenidas, evaluar costo neto de previews y enlaces de mapas, residencia de fuentes y duplicaciones reales de UI.
