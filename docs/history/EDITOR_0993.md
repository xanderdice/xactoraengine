# 0.9.93 — Common Component Authoring (candidata)

Base 0.9.92 SHA-256 `ed4bde940837ea3ceed0b417911786b750b6cd37b3b9bd1f60dc1f1e4f68e1b0`. Auditoría física del operador aprobada: passed true, validationError null; 799858 triángulos, 23 draws, CPU submit 0.480 ms, GPU instrumentada 2.162688 ms, frame 16.910 ms, viewport 1080×591. Heap 25237128→43959505 B, GPU contabilizada 41738288→37534468 B, pico 42679036 B, sin reservas de importación pendientes, 2 assets residentes. Muestras puntuales; resolución distinta a 0.9.91.

## Contratos

- Inspector comparte sección/field/vector, sugerencias y codec. Selección múltiple de actantes authored normales: intersección de componentes con esquema soportado, propiedades presentes y compatibles en todos, sin pickers de referencias ni controles de transporte múltiples. Los modelos nativos conservan TRS y activación, sin exposición de componentes internos. Valores escalares distintos vacíos (checkbox indeterminado, enum con opción mixta deshabilitada), vectores por eje conservan restantes valores individuales. Color múltiple por ejes lineales, selector sRGB individual intacto. Campos opcionales ausentes en alguno no se muestran en edición colectiva; se mantienen los controles individuales. Camera Controller muestra campos compatibles con los modos de todos los seleccionados. No cambia el formato de escena.
- Añadir tipos que faltan a todos los seleccionados y quitar componentes comunes. Valida todos los documentos y restricciones físicas antes de publicar parches y altas; se conserva rollback, autoguardado FIFO y un Undo por operación del editor. No copia assets ni cambia sus propietarios. Las altas generan recetas independientes de datos mediante el codec. No se introducen nuevas estructuras residentes ni trabajo por frame.
- `validateSceneComponents(type,documents,context)` es una extensión aditiva del codec para lotes síncronos acotados a sceneLimits.maxEntities. Una única validación del registro de assets por lote, mismo algoritmo de validación de componentes y comprobación de propiedad de renderer, sin caché persistente. `validateSceneComponent` reutiliza el mismo recorrido; `componentPatch` reutiliza el parche común. Se mantienen las validaciones de física existentes. La API no muta los documentos ni los actantes durante la validación. Ningún shader ni dependencia nueva.

## Pruebas y mediciones

- Node 904/904, sintaxis 266/266, focalizadas inspector/escena 20/20. Dos recorridos completos Chromium DOM código 0 (primero antes de consolidar validación por lote, segundo final), Assets Layout y Virtual Layout finales código 0 sin errores de página. DOM: alta colectiva de AudioSource, volumen y loop mixtos, cambio colectivo, Undo byte-idéntico y selección restaurada, eliminación colectiva y escena byte-idéntica anterior. Unitarias: fallo de nearClip en segundo actante sin mutar el primero, FOV común, eje de color sin alterar otros, filtro de tipos disponibles, identidad de mallas/materiales, vectores independientes y un recorrido de registro por lote, rechazo de registro ambiguo y lote superior al límite. Se mantienen pruebas de modo juego, gizmos, previews, GLB, scripts y prefabs. No repetido estrés opcional de historial. GPU simulada; falta prueba física.
- Benchmark reproducible `node tests/editor-common-component-benchmark.mjs`: World y codec reales, 3 calentamientos y 12 muestras alternadas por ruta, registro residente sintético. Comparación de validación repetida usando la API individual frente a validación compartida de la candidata, no A/B de versiones (0.9.92 no tenía edición común). Verifica igualdad del valor final y cuenta recorridos del registro. No mide DOM, serialización, historial, disco, GPU ni tiempo total de edición.

| Actantes | Entradas de registro | P50/P95 repetida ms | P50/P95 compartida ms | Recorridos |
|---:|---:|---:|---:|---:|
|100|100|0.822/1.572|0.202/0.416|100→1|
|1000|1000|44.051/52.404|0.688/1.607|1000→1|
|1000|10000|999.068/1043.524|1.481/2.347|1000→1|

- JS productivo sin editor/audits: src 832469→832893 (+424 B), editor 271578→274214 (+2636 B), tools 111776 sin cambios; total 1215823→1218883 (+3060 B, +0.252%). Crecimiento por funcionalidad nueva, no reducción neta. No hay módulo productivo nuevo. AGENTS.md intacto. Diff revisado; rutas de controles y validación compartidas, sin dependencias/gestores nuevos. No se elimina cobertura previa.

## Backlog restante

Se avanzó en componentes comunes antes de ortografía y visibilidad/bloqueo: una vista ortográfica real requiere revisar proyección de renderer, LOD, clusters, efectos y postprocesado; no se emula con perspectiva ni se desactivan efectos silenciosamente. Visibilidad independiente de estado runtime y bloqueo de autoría siguen pendientes. También copia/pega/reset/drop de componentes y referencias colectivas, operaciones multi-assets y referencias, timeline editable/keyframes/curvas/eventos, instrumentación temporal por sistema, integración de gameplay/juego completo, gestos grandes y certificación móvil/física. Mantener A–J y autorizaciones de AGENTS.md; no declarar estable 1.0.
