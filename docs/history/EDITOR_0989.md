# 0.9.89 — Inspector & Documentation Consolidation (candidata)

Base ZIP 0.9.88 SHA-256 `2edf8b2e0e2dc9b7980468d5afa3e590d8b4ca1151669053b354536fb5b66d09`. Auditoría física 0.9.88: passed true, validationError null, 799870 triángulos, 23 draws, CPU submit 0.600 ms, GPU instrumentada 2.031616 ms, frame 16.675 ms, viewport 1061×470. Heap 97668123→37329196 B; GPU contabilizada final 35891916 B; importaciones pendientes 0. Muestras puntuales, no prueba sostenida.

## Código

`editor/fields.js`: construcción DOM compartida de label/span/control, select/options y details/summary/body, consumida por los inspectores de actantes, materiales y proyecto. Módulo UI cohesivo sin estado ni dependencias; no incorpora validación ni reglas de negocio, mantiene el contexto de traducción, atributos, orden de opciones, eventos y commits en sus responsables existentes. No modifica estilos, esquemas, autoguardado, recursos, previews ni núcleo. La consolidación reduce 1084 B en los tres consumidores y añade 989 B de implementación común: -95 B netos. Un módulo adicional está justificado por evitar acoplar el servicio local (que importa material.js) al Inspector de actantes y su importación del motor. Sin dependencias nuevas.

## Documentación

Se compararon los bloques delimitados por `# Xactora Engine` del roadmap y CHANGELOG de la base. Se sustituyeron únicamente 26 entradas completas idénticas por el mismo encabezado y referencia al CHANGELOG. 46227 B de texto repetido, 42772 B netos menos en el roadmap antes de su nuevo checkpoint. Las otras 49 secciones se conservaron sin cambios; el historial original del CHANGELOG se conserva íntegro y se mantienen los encabezados del roadmap. Las tablas de entregables y gates A–J no cambian. Los detalles de esta versión residen aquí, sin duplicar el informe en README, roadmap y changelog.

## Verificación

891/891 Node; 266 archivos JS sintaxis; Chromium DOM completo, Assets Layout y Virtual Layout, los cinco códigos 0. Las pruebas existentes cubren edición de materiales, selección de componentes y escena inicial, traducciones, guardado, previews, virtualización y prefabs. Sin modificación de pruebas previas ni del código de simulación. Comparación adicional A/B aislada en Chromium sobre los dos árboles reales: dos idiomas, actante con cámara y luz antes/después de plegar Transform y materiales MR/SG; ocho escenarios. Árbol, atributos (como conjunto, no orden de serialización), textos, valores y flags de inputs/selects, apertura de secciones idénticos. La primera comparación textual mostró distinto orden de atributos `open`/`data-section`; la comparación semántica conserva ambos. No se afirma ganancia de FPS por este cambio de autoría. No se repitió el estrés opcional de 144 operaciones. GPU física candidata y certificación móvil pendientes.

## Tamaño y continuidad

JavaScript productivo sin auditorías: núcleo 826590 B, editor 259169→259074 B, tools 111776 B. Total 1197535→1197440 B (-0.00793%). No se eliminan funcionalidades, pruebas, archivos de historia ni recursos binarios. AGENTS.md intacto. Priorizar consolidación semántica adicional y residencia de recursos antes de incorporar funcionalidades; mantener el backlog A–J, las tareas pospuestas y los gates físicos, sin reescrituras masivas ni otras acciones que requieren autorización específica.
