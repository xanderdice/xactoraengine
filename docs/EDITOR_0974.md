# 0.9.74 — Unified Virtual Asset Pickers & Color Editing

## Base

ZIP 0.9.73 SHA-256 `27406b8691ac3cf4118fdb56b8575b0a582abad7810614b4439c0c08cab2f159`. Auditoría física del operador: `passed:true`, `validationError:null`; 799858 triángulos, 23 draws, CPU submit 0,415 ms, GPU 2,294 ms, frame 16,675 ms, viewport 852×470. Heap 25704239→33010528 B, GPU contabilizada 38916976→34713156 B. No benchmark controlado ni prueba de fugas. Input sintético, hardware manual pendiente.

## Inspector y selector compartido

- Color base, specular y emisión: cuadrado de 1,8 rem con muestra CSS RGBA y control nativo `input[type=color]` accesible. Usa `toLinear`/`toSRGB` existentes; edición confirma RGB en espacio sRGB de 8 bits y convierte a lineal. Canales cuya muestra no cambia conservan precisión/HDR; alfa y controles numéricos conservados. Para cambiar un canal HDR a un valor cuya muestra SDR coincide, usar campo numérico. Sin commit adicional en input numérico ni cambios de formato/shader. Las pruebas sintetizan change; apertura visual del picker de SO requiere verificación manual.
- Modelos y mallas se integran en `bindAssetPicker` y `VirtualRows`. Seleccionar GLB y confirmar Cargar mallas; mostrar sus mallas en el mismo diálogo y confirmar Aplicar. Cancelación libera los recursos nuevos de una carga provisional mediante `releaseExcept` existente; preserva residentes anteriores. Mesh residente usa el mismo diálogo. Se elimina el diálogo duplicado y sus selects no acotados. Conserva las otras rutas de picker y validación existente. El catálogo completo de metadatos se obtiene bajo demanda y se filtra en CPU; no se promete paginación de disco ni carga de todas las texturas. El selector de escena inicial y listas de opciones/estados de componentes no son el catálogo de assets.
- Prueba Chromium: 10000 texturas, 10000 materiales, 10000 modelos sintéticos (metadata). 32/32/32/32/20 filas de modelos y texturas en cinco posiciones de scroll; materiales 32/32/32/32/23 (incluye residentes). No genera 10k nodos ni carga 10k archivos. Se comprobó último elemento, filtro, cancelación, modelo real, aplicación de malla y liberación provisional. Inspector: tres muestras de 23,75×23,75 px; prueba de color #804020 devuelve RGB lineal [0.2158605001, 0.0512694584, 0.0144438436], alfa 0.5; canal HDR 2 se conserva cuando cambia otro canal. Prueba HTTP real de persistencia `.mat` aprobada. GPU simulada.

## Backlog — referencias del historial

`referencedAssets` en `editor/scenes.js` evita varios arrays de entidades/componentes y hace un recorrido principal con sets de referencias por categoría. Se conserva orden de descubrimiento model/render/audio/script, identidad, deduplicación, opciones includeAudio/includeScripts y compatibilidad v1/v2. No se cambia el algoritmo de Undo/Redo, formato persistente ni límite de historial. Test unitario nuevo verifica orden y filtros en ambos formatos.

Reproducción: `node tests/editor-asset-reference-benchmark.js`. Node 22, documento sintético v2, 80 muestras por tamaño, 20 de warmup, orden alternado. Baseline usa el algoritmo exacto 0.9.73, mismas referencias verificadas. Sólo detección de referencias, no serialización ECS, snapshots completos, disco, GPU o heap estabilizado.

| Actantes | P50/P95 0.9.73 ms | P50/P95 0.9.74 ms | Reducción P50 |
|---:|---:|---:|---:|
|100|0.159 / 0.665|0.138 / 0.524|13.3%|
|1000|0.726 / 2.584|0.514 / 1.054|29.2%|
|5000|2.305 / 3.016|1.908 / 2.432|17.2%|
|10000|4.716 / 10.572|3.788 / 7.387|19.7%|

Una primera medición concurrente con regresiones fue más ruidosa; tabla corresponde a ejecución posterior. No se mide RAM/VRAM física ni heap global.

## Validación

- `npm test`: primera ejecución 870/871, falla exclusiva de metadata de versión de auditor independiente. Actualizada `editor/audits/demo.js`, agregado test de referencias; repetición completa 872/872, sin fallos. No se alteró la aserción de versión.
- `python tests/editor-dom.py`, `python tests/editor-assets-layout.py`, `python tests/editor-virtual-layout.py`: código 0. GPU simulada, DOM real; DOM completo con servicio/disco reales. Incluye pruebas existentes de persistencia, historial, previews y recursos; nuevos checks de catálogo y color.
- `src/` y `tools/` intactos. AGENTS.md intacto, SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`. Sin nuevas dependencias ni módulos de producción. GPU física 0.9.74, hardware input, móvil y heap sostenido pendientes. No certificación 1.0.
- `npm run check`: 262 JavaScript files syntax checked, código 0.
