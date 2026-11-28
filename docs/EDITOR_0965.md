# Contrato 0.9.65 — Filtros flotantes, interruptores y ramas

## Interfaz y autoría

- `#hierarchy` usa dos filas CSS Grid, una para la barra y una para árbol y panel de búsqueda superpuestos. El panel no desplaza ni redimensiona la lista, no cambia scroll al abrir/cerrar y se puede desplazar internamente si no entra. Sin portal, popup manager ni listener de resize adicional. Se conserva el orden +, búsqueda, lupa y el catálogo compartido de creación.
- Clic exterior, Escape, cambio de pestaña/capa/escena y blur cierran el panel. Escape no se propaga a navegación del viewport. Mientras está abierto, los atajos globales de autoría no editan actantes por accidente. Los filtros siguen siendo temporales y no escriben escenas.
- `editor/switch.css` es la única implementación visual de checkbox, usada por el editor y `editor/audits/index.html` (41 controles existentes). Los inputs siguen siendo checkbox HTML nativos, no divs simulados: preservan checked/change, foco/teclado, labels y disabled. Reutilizan colores del tema y escala tipográfica; fallback nativo en forced-colors. Se retiró el CSS especial de Smart Search y los márgenes redundantes. Las páginas diagnósticas conservan sus layouts independientes.
- El menú contextual ofrece **Expandir rama / Contraer rama**. Se aplica al actante seleccionado y sus descendientes authored transitables; en la raíz abarca el árbol completo. No entra a los nodos generados de GLB. Sólo altera el Set de GUIDs colapsados existente y refresca una vez; no muta el ECS, no guarda en disco ni registra Undo/Redo. Las hojas y las ramas durante una consulta no vacía tienen comandos deshabilitados; el filtro revela coincidencias temporalmente sin modificar ese estado.

## Revisión de simplicidad y consistencia

Se inspeccionó el diff de la entrega, el flujo selección/menús/virtualización/Inspector/SceneSession y las responsabilidades de creación y persistencia. Se analizaron los 258 JS de src/editor/tools/tests, incluidos diagnósticos, para imports relativos literales, imports dinámicos literales, new URL estáticos con import.meta.url, bindings y ciclos. Se revisaron los 16 módulos JS de autoría (sin diagnósticos) buscando funciones locales de nivel superior sin referencia y bloques idénticos sustanciales. El análisis AST utilizó un parser ya presente sólo en el entorno de análisis; no se incorporó a proyecto ni a dependencias de ejecución o build. El análisis es conservador: no prueba alcanzabilidad dinámica, equivalencia semántica ni ausencia exhaustiva de bugs/código muerto.

Correcciones comprobadas:
- Una sola comprobación de padre y capacidad (`SceneSession.childCapacity`) para add/placePrefab/paste. Conserva límites y validación del codec; rechaza explícitamente falta de capacidad antes de instanciar. No cambia los formatos ni los recursos. En caso de varios errores simultáneos puede cambiar cuál se reporta primero.
- Una sola actualización de botones de gizmos (`refreshModeButtons`), sin dos recorridos de botones en `setMode`.
- Una rama de UI para seleccionar/quitar referencias de audio y scripts, conservando etiquetas, data attributes y callbacks existentes. No ejecuta JS authored.
- `isHierarchyBranch` centraliza la regla de ramas editables; las acciones de colapso utilizan el mismo Set del árbol. Cierre de menú/panel inactivo no toca el DOM; traducción de etiquetas y selección global se calculan una sola vez por valor. Se eliminó el campo obsoleto `path:[]` del estado de importación de escena (se usa GUID).
- Se retiraron cuatro imports realmente sin uso (uno en auditoría Skin LOD y tres en tests). `cookTriangleMesh` se conserva porque es reexport público. Se corrigieron tres etiquetas antiguas de versión en diagnósticos: UI, log y JSON usan `window.demoVersion`; el test verifica correspondencia con package.json y el editor. Los dos puntos de metadata de versión son mirrors comprobados por test, no una nueva carga de red ni un sistema de versionado.
- El núcleo y las herramientas no cambiaron. No se añadieron archivos JS, managers, dependencias, trabajo por frame, pipelines ni formatos.

## Evidencia de aceptación

Base 0.9.64 SHA-256 `806e8d797fd7fa6a8749d87b4623ffe55eb1b30e5e9e66fc4a6e71856a291461`. No se recibió auditoría nativa nueva del operador. Los tests de UI usan DOM, HTTP y disco reales y puente de WebGPU/LocalStorage simulados; no certifican GPU física.

- Node 859/859, sintaxis 258/258.
- Import graph: 258 módulos, 1054 aristas únicas de referencias literales JS; sin ciclos, destinos relativos ausentes ni bindings importados sin referencia detectados. Sin funciones locales superiores no referenciadas o bloques idénticos sustanciales detectados en los 16 módulos de autoría con este criterio; no es certificación exhaustiva.
- Chromium: comprobaciones de rectángulo del árbol y scroll invariantes al desplegar/cerrar, switches reales con Space y estados, teclado de filtro protegido, rama expandida/contraída y hojas/filtro deshabilitados, escena byte-idéntica, pruebas de autoría anteriores. 41 checkbox de diagnóstico con estilo compartido y fallback forced-colors comprobados por DOM separado sin ejecutar GPU.
- Virtualización: 10.000 actantes/assets, máximo 53/84 filas montadas respectivamente en ensayo, comandos reales sobre raíz, drag entre clusters. Assets/layout aprobados.
- JS producción (excluye diagnósticos): src 810954 B, editor 233413 B (+388 B, +0.1665%), tools 103414 B. Total 1147781 B frente a 1147393 B (+0.0338%). Diagnósticos JS 553726 B frente a 553729 B. No confundir tamaño fuente con FPS ni memoria.
