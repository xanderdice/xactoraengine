# Xactora Engine 0.9.223 — Independent Selection Contexts (candidata)

> Actualización normativa (11/12/2026): la copia vigente de [AGENTS.md](../AGENTS.md) fue proporcionada por el operador y tiene SHA-256 `b847db7635609638f941662ecd6a2ac319d99286ebfe87aa6955b29daed1310b`. Es la única fuente de reglas de desarrollo. `CODING_RULES.md` fue eliminado; las referencias a ese documento y los hashes anteriores en registros históricos no son instrucciones vigentes. Leer AGENTS.md íntegro y conservarlo byte por byte. Mantener los contratos técnicos del proyecto y las puertas de aceptación vigentes. Esta revisión es exclusivamente documental y no cambia la evidencia de pruebas de la candidata original.

Base .222 ZIP SHA-256 `e303a94f776344d161757621948c545b54d7f827210899c30f5e229ec60e9f73`. AGENTS.md de edición exclusiva del operador, SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`. Núcleo `src/` intacto. No nuevas dependencias, módulos productivos, formatos ni gates. Mantener checkpoint .217 y evidencias físicas originales.

## Contrato

- `editor/main.js`: selección de escena (Set existente, primary y anchor) compartida por jerarquía y viewport; selección de assets propiedad de AssetBrowser; `inspectorContext` indica escena, asset o metadatos de proyecto. Seleccionar en un panel no borra el otro. Render de jerarquía siempre utiliza la selección real. Clic en referencias de Render conserva selección y gizmos; el botón de carpeta mantiene el selector anterior.
- Clic vacío en Assets limpia sólo assets; si se inspeccionaba un asset, vuelve a la escena seleccionada. Clic vacío en jerarquía/viewport selecciona raíz segura según contrato existente. Navegar carpetas limpia selección del catálogo anterior, no la de escena. Cambio de proyecto reinicia catálogo; cambios reales de escena y reconstrucciones siguen su ciclo de vida previo. No persiste estado de UI en documentos de escena.
- Atajos de mutación de escena (incluido historial mediante teclado) bloqueados en contexto de asset/metadatos o foco en Assets/escenas. No se agrega eliminación de archivos. Menú explícito de historial conserva comportamiento. Gizmos conservan selección; interacción con ellos reactiva Inspector de escena. Se conservan guardas de edición, multi-selección y render incremental. No se añade trabajo por frame.

## Evidencia local

Linux Node 22.16.0: sintaxis 377/377; producto 325/325 final; regresión general final 1182/1183, con fallo temporal `opt-in Engine worker scene automatically pumps controls, independent of GPU admission, and closes without a local Clock` (`Worker session input, backpressure or clock ownership`), que pasó al ejecutarse aisladamente 1/1. Primera regresión y producto detectaron referencia obsoleta de versión HTML, corregida sin cambiar pruebas ni tolerancias. No se declara PASS integral ni causa del fallo temporal demostrada.

Chromium: `XE_INDEPENDENT_SELECTION_ONLY=1 python tests/editor-dom.py` PASS con dos materiales reales, selección múltiple de Actantes y assets, gizmos, protección Delete/Ctrl+D, clicks vacíos, referencia residente y picker, selección desde canvas con pick determinista en harness y escena byte a byte intacta. `XE_RENDER_REFERENCES_ONLY=1 python tests/editor-dom.py` PASS (previews, referencias, GLB dos materiales, navegación, picker e historial); `python tests/editor-virtual-layout.py` PASS (10.000 actantes y assets, selección incremental y rango). GPU simulada; no se ejecutó suite DOM integral ni WebGPU física/móviles/Windows. Se mantienen criterios de auditoría.

Siguiente: continuar correcciones IDE del operador. Mantener un único informe físico Unified Update Lab y un solo Clock global; no relajar criterios.
