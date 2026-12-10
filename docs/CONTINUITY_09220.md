# Xactora Engine 0.9.220 — Inspector & Component Consistency (candidata)

## Base y alcance

Base íntegra .219: SHA-256 ZIP `0caf54aa2422b7d7e0656884e229be0fe7bc9e366169977478164c5ea1a74`. Checkpoint .217 congelado; no se hereda certificación física. AGENTS.md de edición exclusiva del operador, SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`.

## Contratos de interfaz y componentes

- `componentSection` comparte cabecera entre secciones estáticas y plegables. Actante y Añadir componente son secciones estáticas contiguas; si no queda ningún tipo compatible, el panel permanece visible con controles deshabilitados. Se respetan cursor, selección múltiple y bloqueo de descendientes internos nativos. No se habilita añadir componentes a internals GLB.
- CSS compartido: etiquetas y valores alineados al inicio en Inspector y configuración general, columna de etiquetas acotada, reset sin desplazar la columna, vectores/referencias en una segunda línea cuando el ancho no admite ambas columnas. El icono de carpeta se centra sólo respecto de su miniatura, no respecto del panel. Se conserva caché y cola .219.
- La cabecera de cada uno de los once componentes con codec de autoría incluye el interruptor `enabled` y papelera existente. Funciona plegado; estado mixto en selección múltiple. El commit valida todos los objetivos antes de mutar y usa `Actant.setComponentEnabled`, no un estado paralelo. La desactivación no borra la receta ni desactiva el Actante; el motor filtra componentes inactivos mediante sus contratos existentes. Los demás campos pueden seguir editándose. No se relaja la incompatibilidad de `rigidbody` y `character` simultáneamente activos ni otras condiciones físicas.
- Identidad canónica exacta: `npc`, `camera`, `cameraController`, `light`, `render`, `collider`, `rigidbody`, `character`, `script`, `audioListener`, `audioSource`. Sin función de alias `componentLabel` en producción; los nombres se leen del esquema o del mapa de componentes. Inspector, selector, búsqueda, copia y menú de creación conservan la clave. `character` no se renombra a `characterController`: el primero es el contrato existente. Se elimina la consulta redundante del segundo en `src/renderer/mobility.js`; el diagnóstico de incompatibilidad física utiliza los identificadores reales. Los documentos y APIs existentes no requieren migración. No se modifican las referencias históricas.
- El resumen de materiales de un modelo agrupado es informativo, no un componente propio; no recibe interruptor. Componentes internos no serializables (p. ej. animator nativo) y Transform no se convierten en componentes de autoría. No se modifica el protocolo Worker, el solver, la gestión de memoria ni los presupuestos. No se agregan dependencias ni módulos JS de producción.

## Evidencia

- `npm test`: 1181/1181 PASS, cero omitidas o canceladas (Linux Node 22.16.0). `auditProduct()`: 323/323 PASS. `npm run check`: 377 JS PASS. Inventario A/B actualizado únicamente para candidata, referencia histórica intacta.
- `XE_COMPONENT_LAYOUT_ONLY=1 python tests/editor-dom.py`: PASS final: 11 componentes, estado real World.query, independencia del Actante, persistencia, Undo/Redo, sección plegada, panel de adición incluso sin opciones, nombres exactos. Alineación geométrica de carpeta/miniatura a menos de un píxel para 180/220/320/460 px. GPU simulada.
- `XE_COMMON_REFERENCES_ONLY=1`: PASS final, selección múltiple, referencias, drag/drop, cancelación, Undo byte exacto.
- `XE_RENDER_REFERENCES_ONLY=1` y `XE_INLINE_PROPERTIES_ONLY=1`: PASS antes del ajuste final del panel vacío y del diagnóstico, incluyendo disposición, caché, materiales y ausencia de valores opcionales. No se ha ejecutado la suite DOM completa ni WebGPU física; no se certifica Windows, GPU, dispositivos móviles o rendimiento. Las consultas World.query y persistencia verificadas no equivalen a certificación física de todos los sistemas durante Play.

## Siguiente paso

Continuar correcciones del editor indicadas por el operador. Conservar checkpoint .217; nueva candidata .220 separada. Validación física desde Unified Update Lab cuando corresponda; una acción y un JSON, sin relajar gates.
