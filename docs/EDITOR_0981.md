# 0.9.81 — Single-pass GLB Import (candidata)

Base 0.9.80 SHA-256 `5ee377c979efcc7ab83e743aab0147ce929afed1ff1fcb09e262c8b77bdfe5ac`. Consola física del operador aprobada (`passed:true`, `validationError:null`): 799870 triángulos, 23 draw calls, viewport 1061×324, CPU submit 0,450 ms, GPU instrumentada 1,048576 ms, frame 16,660 ms, heap final 40284661 B y GPU contabilizada final 34033044 B. 996 previews interactivas, mediana 5,470 ms, máximo 11,230 ms; el operador confirma buena fluidez de previews y thumbnails. No es una comparación controlada de sesiones.

## Contrato y alcance

- `src/assets/glb.js` conserva la admisión de entrada, análisis, validación, geometría, rig, texturas y propiedad en el importador existente. La opción interna de autoría `prepareImport(json, signal)` permite resolver materiales prestados y elegir autoLOD después del único análisis, antes de importar geometría. Debe ser código de confianza, no scripts de proyecto; leer el JSON sin modificarlo. Devuelve `{materialOverrides: Map|null, autoLOD: boolean}`. Sólo importación sin streaming, bake ni autoimpostores. Incompatible con pasar `materialOverrides` simultáneamente; la ruta Map directa sigue disponible. `animatedLOD` conserva el default de autoLOD efectivo si no se especifica.
- `editor/project-resources.js` ya no llama `parseGLB`. Resuelve los enlaces `.xac` y descriptores con el JSON admitido; conserva materiales canónicos, alias, clasificación animada y flags previos de LOD. El signal interno propaga cancelación de la importación durante la preparación. No retener JSON en otra caché.
- La reserva central de fuente GLB ahora cubre también la resolución de enlaces de material. Texturas vinculadas comparten el presupuesto agregado. Una carga antes aceptada con fuentes combinadas sobre el límite puede rechazarse; no relajar límites. La lectura del archivo por el servicio editor sigue el contrato existente y precede a la reserva; no se afirma limitar todo el heap físico ni el coste de transporte. El JSON decodificado no queda cuantificado por el presupuesto de fuentes.
- JS productivo: src 824500→825279 B; editor sin audits 258985→259169 B; tools 111415 B sin cambios. Total 1194900→1195863 B (+963 B, +0,081%). Sin nuevos módulos productivos ni dependencias, sin cambios en shaders, UI de previews o formato de archivos.

## A/B

`node tests/glb-single-pass-benchmark.mjs /ruta/version` (5 calentamientos y 30 muestras; p50 índice 14, p95 índice 28). Carga con ProjectResources, World e importador reales, renderer simulado y bytes en memoria; fixture lod-sample.glb de 36700 B y dos variantes con extras sintéticos de 10000/50000 registros; no son modelos geométricamente más complejos. JSON.parse instrumentado sólo durante la carga. No mide GPU, I/O ni memoria residente.

| Bytes | P50 base ms | P50 candidata ms | P95 base ms | P95 candidata ms | Análisis JSON |
|---:|---:|---:|---:|---:|---|
|36700|1.625080|1.179828|3.654618|2.324884|2→1|
|633396|9.029862|4.433400|27.555824|6.790097|2→1|
|3153396|50.930522|30.041749|87.673059|44.322829|2→1|

Mediciones secuenciales en Node v22.16.0, sensibles a GC y carga de sistema. Se incluye benchmark reproducible; no implica mejora global en todos los modelos.

## Validación

- 879/879 Node; 265 JS sintaxis y benchmark MJS verificado por separado. Nuevas pruebas: un análisis, reserva activa, liberación tras éxito/rechazo/cancelación, presupuesto GLB+textura compartido. Prueba focalizada previa 109/109 (antes de añadir dos casos).
- Chromium Assets Layout y Virtual Layout completos código 0. Chromium DOM interrumpido por límite de ejecución; llegaron a aprobar importación/reimportación, no-op previews, cache A/B, selector de modelos/materiales 10000 entradas, liberación al cancelar, preview raster, entre otros. No equivale a suite completa aprobada. GPU simulada. Repetir suite completa y validación física antes de cerrar candidata.
- AGENTS.md protegido, SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`.

Siguiente: terminar regresión DOM, validar GPU física, medir relectura de descriptores y fuentes CPU recuperables con sus consumidores reales; mantener el comportamiento de previews confirmado por operador. Consolidación y resto del backlog abiertos; no iniciar cambios sujetos a autorización sin cumplir AGENTS.md.
