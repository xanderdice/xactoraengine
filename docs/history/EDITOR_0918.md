# Editor 0.9.18 — Corrección del selector de importación

## Causa

En 0.9.17 `importReady()` comprobaba `project.current` antes de `showPicker()` y llamaba directamente a `showProjectDialog`. Por ello, sin proyecto activo (por ejemplo en una distribución con editorconfig limpio), el clic mostraba Crear proyecto en vez del selector. La prueba previa consideraba este comportamiento esperado.

## Corrección

- Importar abre el selector nativo de archivos de forma síncrona durante el clic, sin exigir un proyecto previo. Los guardas de operación ocupada y dispositivo perdido permanecen. Cancelar el selector no tiene efectos.
- Si hay proyecto, el lote sigue la misma ruta existente, usando la carpeta actual del panel Assets. Sin proyecto, únicamente después de elegir archivos (o drop) se presenta la elección explícita de abrir/crear destino; no se crean proyectos automáticamente. Se retienen objetos File, no se leen bytes hasta confirmar el proyecto. Cancelar el diálogo de importación o el de proyecto descarta la selección; confirmar usa la raíz Assets del destino elegido. No se introduce almacenamiento provisional, otro importador ni nuevas rutas HTTP.
- Se conserva el diálogo inicial de proyecto al arrancar sin configuración previa; se puede cancelar. El ZIP lleva editorconfig limpio: para recuperar un proyecto anterior se debe abrir su ruta existente. El selector del sistema puede recordar su última carpeta según navegador/SO; el editor web no puede imponer libremente un directorio inicial del equipo. La carpeta de destino sí la determina el editor.
- Límites, whitelist, protección de no sobrescritura, IDs y desglose GLB sin cambios. Se conserva el diagnóstico de importación por archivo y las auditorías ejecutables.
- Por pedido explícito del operador, el ZIP excluye toda la carpeta validation/. Las menciones históricas a esa carpeta corresponden a versiones anteriores, no a archivos incluidos. El test de integración DOM consolidado queda en tests/editor-dom.py, opcional (Python Playwright/Chromium ya usados para las pruebas; no son dependencias del motor). Ejecutar `python tests/editor-dom.py` en entorno que ya disponga de esas herramientas.

## Auditoría y métricas

744/744 Node; 250 controles de sintaxis. Núcleo 89 módulos idénticos byte a byte, 758815 bytes (0%); editor JS/HTML/CSS 175290 → 176217 bytes (+0,529%). Solo cambian main.js e index.html en producción, además de versión en package.json. Sin imports, nuevos shaders, dependencias ni procesamiento por frame. No se midió GPU ni FPS porque no hay cambio de render; no se afirma mejora de latencia. Revisión focalizada de guardas, selección, diálogo, cancelación y flujo de disco. No certificación exhaustiva.

## Prueba de integración en Chromium

Prueba ejecutada dos veces con clic real del navegador y selector interceptado por Playwright, HTTP real y escritura en disco, ECS/importador GLB/decodificación PNG reales, renderer/GPU simulados. Confirmó: selector sin proyecto, cancelación del selector, cancelación de elección de destino y del formulario de proyecto, creación explícita con selección conservada, apertura de proyecto existente tras limpiar configuración, importación múltiple en carpeta anidada, duplicado sin sobrescritura, extensión no válida y rechazo >16 MiB con resto del lote exitoso. Pasaron también las regresiones de cursor, jerarquía, PBR, texturas, GLB desglosado, vínculos, rename/reopen. Cero errores de página. No prueba Windows ni WebGPU nativa nueva. El resultado nativo 0.9.13 del operador permanece histórico; la validación del reemplazo de 0.9.17 sigue pendiente.
