# 0.9.75 — Material Commit & Preview Efficiency

## Base física

ZIP 0.9.74 SHA-256 `bba002397c66ee54fbef52c2d663716ba2c2a45c77a157e1a62e7d82610c75bc`. Dos auditorías físicas del operador aprobadas (`passed:true`, `validationError:null`), 799858 triángulos, 23 draws, CPU submit 0,560/0,360 ms, GPU instrumentada 0,393/1,638 ms, frame 16,705/16,650 ms; viewport 1061×470/1061×183. Heap final 32317088/48054519 B, GPU contabilizada final 35859148/32205064 B. No es una comparación controlada ni certificación de fugas. Consola completa: 142 previews de assets (139 misses), 10 invalidaciones selectivas (115 entradas, sin fallback), máximo de cola 1405,09 ms. No se deduce que las dependencias fueran incorrectas ni que las ediciones reales fueran redundantes.

## Cambios

- El formulario de material deriva los valores editables de los controles existentes; compara su representación pequeña, sin procedencia GLB, incluyendo defaults mostrados. Evita llamar a guardado ante confirmación sin cambio; elegir el mismo ID tampoco remonta/lee su muestra. No materializa defaults en disco en un no-op. El estado de comparación es local al formulario y se actualiza únicamente tras confirmación explícita del guardado. La acción existente devuelve el resultado de su callback; rechazo o acción no admitida no se registran como guardados. Cambio real conserva el flujo `saveMaterial`, persistencia `.mat`/manifest, invalidación y preview, sin otro cache o registro. No modifica autoridad `.mat`, HDR, alfa, shaders ni sistema de historial. Cambios externos de archivo siguen sujetos al contrato de recarga existente.
- Al reanudar la cola tras una invalidación, las filas visibles que perdieron su miniatura solicitan prioridad visible con el callback ya existente. No necesitan una segunda notificación del IntersectionObserver. Se preservan prioridad de selección, deduplicación, límites especulativos, cooldown y precarga de fondo; no se altera el criterio de dependencias. No se midió latencia integral de esta priorización.

## A/B reproducible

`XE_BASELINE_ROOT=/ruta/0.9.74 python tests/editor-virtual-layout.py` y `python tests/editor-virtual-layout.py`. Chromium real, formulario real, callback de guardado de prueba, sin transporte ni GPU. Misma secuencia: 40 confirmaciones sin cambio, seleccionar misma textura, editar valor y reconfirmar, simular rechazo y reintento.

| Métrica | 0.9.74 | 0.9.75 |
|---|---:|---:|
| Guardados 40 confirmaciones | 40 | 0 |
| Guardados al seleccionar mismo ID | 1 | 0 |
| Lecturas raster acumuladas en ese punto | 2 | 1 |
| Guardado de cambio real | 1 | 1 |
| Confirmación repetida del cambio | 1 | 0 |
| Intentos en rechazo y reintento | 2 | 2 |
| Reconfirmación tras reintento exitoso | 1 | 0 |

La prueba aislada también conserva los checks de 10k filas virtuales, muestras cuadradas, colores lineales, alfa y HDR. No extrapolar conteos a la consola del operador; los cambios reales siguen invalidando sus dependencias. No es una reducción medida de FPS, heap total o tiempo de GPU. DOM/HTTP real prueba que la confirmación sin cambio preserva bytes y mtime del .mat.

## Validación

- `npm test`: 872/872, código 0, repetido después de ajustar la confirmación explícita de guardado. `npm run check`: 262 módulos.
- `python tests/editor-virtual-layout.py` y baseline A/B: código 0 en las ejecuciones finales, sin page errors. `python tests/editor-assets-layout.py`: código 0 (Assets no modificado).
- DOM completo: código 0 en ejecución final, incluidos no-op con bytes y mtime intactos, persistencia, recursos, Undo/Redo y prefabs. GPU simulada; validación física de 0.9.75 pendiente. No certificación móvil ni de selector nativo de SO.
- `src/`, `tools/`, `AGENTS.md` sin cambios, sin nuevas dependencias ni módulos de producción. SHA-256 AGENTS.md `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`.

Pendientes: medir heap estabilizado con ediciones y Undo/Redo, coste integral de previews de cambios reales, invalidación selectiva cuando cambian los mapas, residencia CPU recuperable, restantes bloques del roadmap. No confundir el no-op con una mejora de las dependencias de cambios reales.
