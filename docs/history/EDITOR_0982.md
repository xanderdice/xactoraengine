# 0.9.82 — Descriptor & Texture Ownership Consolidation (candidata)

Base 0.9.81 ZIP SHA-256 `89dad2dee30e6c0d55c573b11c38d42561d69bb674e041b0d29f4ab3ccec7ee8`. Consola del operador: `passed:true`, `validationError:null`, 799870 triángulos, 23 draw calls, 1061×278, CPU submit 0,405 ms, GPU instrumentada 0,98304 ms, frame 16,685 ms; heap final 40020507 B, GPU contabilizada 33447372 B. 274 capturas interactivas, mediana 5,5275 ms, máximo 11,66 ms. Sesiones distintas, no comparación causal. Regresión completa Chromium DOM 0.9.81 repetida sobre ZIP original: código 0, GPU simulada.

## Cambios

- `tools/editor-projects.js`: durante `previewKey` y `materialPreviewDependents`, reutilizar los descriptores de malla ya leídos por `previewSource` al recorrer `modelLinks`. El mapa es local a la operación de servicio, no un índice persistente; mantiene referencias a los objetos ya decodificados hasta terminar la consulta. No se cambia el hash, orden, validación, registro, caché ni la comprobación de clave en previewWrite. Cada solicitud nueva relee y valida el disco. El recorrido de otros descriptores permanece; se conservan límites individuales de archivo y candidatos existentes, no se afirma un límite global de heap del servidor. No cambia la lectura de descriptores por captura interactiva del cliente.
- `src/gpu/textures.js`: `rgbaMipChain` posee todos sus niveles; copiar el input mediante `new Uint8Array(rgba)` (incluidas vistas Buffer). `TextureManager.rgba` reutiliza `_create` con propiedad de niveles, igual que preparación asíncrona; evita la segunda copia de los mips. `create` público y KTX2 conservan copia defensiva. No cambia política de compactación, calidad, mips, bytes GPU o deduplicación. No elimina backing residente requerido para upgrades de mip, recuperación, comparación exacta o consumidores CPU.
- Sin nuevo módulo de producción, dependencia o cambio de formato/API pública. JS productivo (bytes): src 825279→825381; editor excluyendo audits 259169→259169; tools 111415→111776; total 1195863→1196326 (+463 B, +0,0387%). El incremento incluye comentarios de ownership y mapa de corta vida. No se presenta como reducción de código.

## A/B reproducible

`node tests/preview-descriptor-benchmark.mjs /ruta/0.9.81 /ruta/0.9.82`: servicio real, filesystem temporal, 12 copias del GLB animado fixture, 12 mallas y 24 clips; 5 calentamientos y 20 muestras intercaladas; igualdad exacta de respuestas. Lecturas instrumentadas de .mesh.json mediante `syncBuiltinESMExports`. Incluye manifest y resolución segura; no GPU ni I/O remoto. Ejecución con carga concurrente de la regresión base, timings sensibles al sistema.

| Operación | Lecturas base→candidata | P50 ms base→candidata | P95 ms base→candidata |
|---|---|---|---|
| previewRead de malla | 13→12 | 6,036→5,499 | 8,372→7,113 |
| materialPreviewDependents | 24→12 | 15,200→11,706 | 20,375→14,391 |

`node tests/rgba-ownership-benchmark.mjs /ruta/0.9.81 /ruta/0.9.82`: ruta RGBA síncrona real, device simulado, 4 calentamientos y 20 muestras intercaladas, píxeles idénticos y liberación. Instrumenta exclusivamente copias Uint8Array.slice dentro de `_create`, no la copia inicial (se conserva). No es heap total ni VRAM física.

| Dimensión | Bytes de copia en commit base→candidata | P50 ms base→candidata | P95 ms base→candidata | Fuente residente en ambas |
|---|---|---|---|---|
|128²|87380→0|2,084→2,024|3,826→2,816|87380|
|512²|1398100→0|34,252→33,520|38,498→37,464|1398100|
|1024²|5592404→0|136,237→134,057|147,591→148,426|5592404|

No afirmar mejora global de CPU/FPS. P95 de 1024² ligeramente peor; la eliminación de copias es determinista. Sin cambio de memoria residente final.

## Validación y backlog

882/882 Node, 265/265 JS sintaxis, ambos benchmarks MJS sintaxis comprobada, Chromium DOM, Assets Layout y Virtual Layout completos (código 0). GPU simulada; GPU física 0.9.82 pendiente.

- Regresión de disco: lectura única por descriptor, cambio externo observado entre operaciones, versión inválida rechazada. Texturas: entrada Buffer no aliased, igualdad de mips, downgrade/upgrade, dedup y liberación. 100 ciclos de modelo/segundo material con textura compartida; recursos propietarios, GUID, entidades, reservas GLB y texturas vuelven a baseline por ciclo y liberación final a cero de bytes GPU contabilizados y fuentes de textura. Renderer simulado; importador y gestión de recursos reales.
- Chromium DOM 0.9.82 código 0 con `XE_HISTORY_STRESS=1 XE_HISTORY_STRESS_CYCLES=12`: 144 pasos (48 edits, 48 Undo, 48 Redo), persistencia real, 22 entidades/GUID, 3 mallas y 3 materiales constantes, skinAssets 0. Heap tras GC explícito inicial 5392528 B, mínimo 5016488 B, máximo 5912188 B, final 5066760 B. No certifica ausencia de fugas ni uso de RAM/VRAM física.
- Cribado léxico local de JS productivo: sin declaraciones de función privada top-level ni imports nombrados con una sola aparición textual detectados; ningún bloque exacto interarchivo de cinco líneas no vacías/no comentario de al menos 220 caracteres. No es análisis de alcanzabilidad, no demuestra inexistencia de duplicación semántica ni código muerto; exports públicos, handlers y ramas dinámicas no se eliminan por coincidencias textuales.
- Se revisaron fuentes de geometría y texturas: streaming estático y terreno reportan 0 B en consola, no evidencia que permita descartarlas en otras escenas; backing de mips 5592412 B, tiene consumidores de restauración. Compactación lossless existente en perfil pequeño para RGBA asíncrono, backing archivado opcional. No habilitar nueva política global ni destruir datos requeridos sin A/B de calidad/latencia. Sigue pendiente estrés de mundo grande, sesión de horas y móvil real.
- UI: VirtualRows y selectores compartidos ya implementados; no se fusionaron formularios con validación/semántica distinta para ahorrar líneas. Consolidación semántica restante abierta.
- Roadmap 1.0: A/E/J mantienen gates de memoria, sesiones largas, mundo abierto y móvil; B/C/D conservan cierre conservador; F/G/H/I necesitan los contratos restantes y la integración de juego. Networking, Pixel Streaming, build monofichero y Path Tracing Baker mantienen decisiones particulares de standby hasta resolver su autorización/alcance, conforme a AGENTS.md. La petición de continuar todo el backlog no es permiso para cambios de arquitectura, dependencias o incompatibilidad específicos. No se declara 1.0 estable.
