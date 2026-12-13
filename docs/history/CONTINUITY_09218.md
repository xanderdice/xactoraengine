# Xactora Engine 0.9.218 — Editor Inline Properties (candidata)

## Base y alcance

ZIP .217 original: SHA-256 `bd329477b72363f673fcb55b9f966853fa9bf95f21a670aff38c055e922602f0`. Checkpoint de desarrollo congelado: High-End 16/16 en continuity; Low-End 15/16 con excepción importTiming aceptada por el operador, continuidad estricta FAIL. La .218 no hereda certificación física. La prioridad actual son las mejoras del editor solicitadas, no nuevas optimizaciones del núcleo.

## Contrato de autoría

- Se reemplaza el botón que fijaba un valor sugerido antes de mostrar el control por edición directa. Sin fijar: borde discontinuo, opacidad .6 y placeholder «Sin definir»; los ejes de un vector muestran un guion con tooltip, los booleanos usan el estado indeterminado nativo. No se presenta una sugerencia de autoría como si fuera necesariamente el valor efectivo del runtime. Fijado: borde sólido y contraste activo; reset × discreto sólo al fijar o editar un borrador. Deshabilitado: control nativo disabled, borde transparente, opacidad .35, sin hover y tooltip de motivo cuando se conoce.
- Focus no modifica el componente. Los eventos input reflejan el borrador, change confirma mediante la transacción existente. Eliminar el texto y confirmar vacío retira la propiedad opcional; números inválidos no se guardan como valores. El reset de un borrador sin fijar no modifica el documento. El menú contextual «Restablecer valor sugerido» se conserva como acción diferente.
- El codec de escena existente valida todos los Actantes antes de publicar. Ausencia real mediante eliminación de clave, conservando identidad del componente y revisiones del World. No se serializa undefined. Referencias de script/audio/actante conservan el sentinela vacío de sus pickers. Enabled, mesh/material y tipo obligatorio de light/rigidbody no se eliminan. No se modifica el codec, el formato de escenas ni los valores por defecto del motor.
- Los vectores se fijan y limpian como propiedad completa; al editar un eje ausente se utiliza la sugerencia de autoría existente para los restantes. En edición múltiple se preservan los demás ejes de cada Actante; los valores distintos se distinguen sin escribir al mostrar la UI. Se preservan validación, historial, Undo/Redo, autosave y selector virtualizado de referencias.
- Las propiedades de Camera Controller no aplicables al modo actual se muestran bloqueadas. Los campos de seguimiento de Camera antes ocultos por ausencia son visibles. Se conserva el bloqueo por selección y Play. Los mapas de textura ya visibles adoptan los mismos estados y su botón × se oculta si no hay textura. Las acciones de crear componente, actante, script, atributo y widget no se eliminan.

## Implementación y límites

Responsabilidades existentes: `editor/fields.js` (presentación reusable), `editor/inspector.js` (codec y commit), `editor/style.css` (tokens de tema), `editor/material.js` (mapas), `editor/i18n.js` (textos), `editor/main.js` (bloqueo). Sin nuevos módulos JS productivos, dependencias ni cambios arquitectónicos. Sin trabajo añadido al bucle de render. `src/` completo byte idéntico: 115 archivos, 114 JS; 1.305.597 bytes JS raw y 411.539 bytes gzip9 por archivo. Referencia .184 intacta. El manifest A/B actualiza sólo la etiqueta de candidata a .218, conservando hashes de módulos. AGENTS.md intacto SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`.

## Evidencia local

- Node 22.16.0, Linux. Regresión `node --test --test-concurrency=2 tests/*.test.js`: una ejecución completa pasó 1179/1179; la última ejecución (tras ajuste visual de placeholder/checkbox) pasó 1178/1179, con un fallo temporal en `opt-in Engine worker scene automatically pumps controls, independent of GPU admission, and closes without a local Clock` (`Worker session input, backpressure or clock ownership`). Se reprodujo ese fallo en otra corrida anterior. La prueba aislada posterior, sin cambios ni tolerancias alteradas, pasó 1/1. No se demostró la causa y no se promueve a checkpoint estable.
- `npm run check`: 377 archivos JS PASS, después de los ajustes finales.
- `auditProduct()` (la función consumida por Unified Update Lab): 321/321 PASS, sin fallos, cancelados ni skips.
- `XE_INLINE_PROPERTIES_ONLY=1 python tests/editor-dom.py`: PASS Chromium, editor DOM real y proyecto HTTP/disco temporal, GPU simulada. Cobertura: número, booleano false/true/ausente, vector, select, disabled, borrador, blur, persistencia de ausencia, Undo/Redo byte exacto, layout a 180/220/320/460 px, tres temas. Repetido tras ajuste final.
- `XE_COMMON_REFERENCES_ONLY=1 python tests/editor-dom.py`: PASS, selección común, pickers y drag/drop, GLB, cancelación, audio/script, referencias y Undo byte exacto, FOV mixto y TRS. Ejecutado antes del ajuste final puramente visual de los placeholders y checkbox.
- `python tests/product-audit-browser.py`: PASS; se elimina la expectativa obsoleta hardcodeada de .193 y se verifica contra package.json. No se cambian criterios de auditoría. No se ejecutó la suite DOM completa ni WebGPU física, no se certificó rendimiento, Windows o móviles en esta entrega.

## Siguiente paso

Continuar las mejoras del editor indicadas por el operador. Mantener .217 como respaldo y .218 como candidata. Validación física cuando corresponda: START.bat, Unified Update Lab, una acción y un JSON, sin relajar gates. No promover mientras persista incertidumbre sobre la prueba temporal de Worker. AGENTS.md sólo usuario.
