# 0.9.105 — Request Registry Consolidation (candidata)

Base 0.9.104 SHA-256 `5579c7e40959d9a6abdb53f4cb997a1d2a8b3b05b970429ff198e0f8d58e8ee7`. Auditoría física 0.9.104 del operador: passed true, validationError null, 799858 triángulos, 23 draws, 1061×464, CPU .500 ms, GPU 1.048576 ms, frame 16.665 ms, heap final 32347696 B, GPU contabilizada final 35782756 B, reservas de importación 0. Muestra puntual, no certificación móvil ni prueba física explícita de todos los gestos.

## Consolidación

- `EditorProjects.project()` valida el registro una vez y conserva ambos sentidos (GUID→ruta y ruta→GUID) dentro de esa petición. Reutilizar la comprobación de rutas duplicadas como índice inverso para las operaciones que lo necesitan. Antes se construía un Set de rutas durante validación y se reconstruían registro e índice para operaciones generales. `activate`, `sceneSave`, `sceneCreate` y el resto del servicio usan el mismo registro validado; `projectInfo` obtiene el conteo del registro.
- No persistir los índices entre peticiones: `.xac` sigue siendo la autoridad y se vuelve a leer/validar incluso para operaciones de solo lectura. Preservar validaciones de GUID, ruta, colisiones, links y límites; mantener cola y escritura atómica existentes. Ningún cambio en formato, API HTTP, ECS o runtime. Las operaciones de movimiento actualizan el índice directo; el inverso solo se consulta antes de publicar y ambos se descartan al finalizar. No nueva caché, gestor, dependencia, módulo productivo ni procesamiento por frame.
- Revisión estática acotada de 119 módulos JS productivos (excluidas auditorías y tests): 329 aristas literales locales entre ellos, ninguna ruta relativa literal faltante, ningún ciclo detectado en ese grafo y ningún archivo completo idéntico. No incluye imports dinámicos, duplicación semántica ni certifica ausencia de bugs. Revisados particularmente los flujos de registro, escenas, asignación de referencias y recursos. La auditoría arquitectónica global sigue abierta; no autoriza reescrituras masivas.

## Benchmark

`node tests/editor-registry-benchmark.mjs /ruta/al/repositorio/0.9.104`. Dos servicios reales en el mismo proceso y proyecto, orden alternado, 8 calentamientos + 20 muestras por versión/operación, archivos `.txt` reales de 5 B y una escena de un actante. Validación de bytes de escena y manifest fuera de la ventana medida; lectura binaria comparada. JS de la base utilizado en el benchmark verificado contra ZIP original. No incluye HTTP, GPU, escenas complejas ni escritura de material; medición del entorno local con posible carga concurrente del ensayo DOM.

| Assets | Operación | Antes P50/P95/P99 ms | Después P50/P95/P99 ms |
|---:|---|---|---|
|100|assetRead|1.546/3.155/3.185|0.983/2.633/4.115|
|100|sceneSave|1.139/4.616/4.763|1.199/2.483/4.525|
|1000|assetRead|2.530/3.113/3.121|1.828/2.367/2.641|
|1000|sceneSave|2.642/3.562/8.019|1.966/2.949/3.580|
|10000|assetRead|25.336/33.253/40.387|13.767/20.168/22.969|
|10000|sceneSave|22.068/27.672/28.692|15.889/17.613/18.483|

Mediana a 10000 registros: lectura -45.7%, guardado -28.0%. A 100, guardado P50 y lectura P99 empeoran; no prometer mejora universal ni FPS. El recuento de validaciones completas por petición pasa de 2 a 1 (assetRead, sceneSave y sceneOpen), 3 a 1 (sceneCreate). No se midió memoria del proceso del servidor ni disco físico bajo presión.

## Evidencia

915/915 Node, 44/44 focalizadas del servicio, 266/266 sintaxis más nuevo benchmark `.mjs` comprobado. Nuevo ensayo comprueba identidad de registro en sceneSave/sceneCreate/sceneOpen, registro distinto entre peticiones, rechazo de manifest externo inválido antes de escritura y movimiento/lectura por GUID. Chromium DOM completo, Assets Layout y Virtual Layout código 0; GPU simulada. Pendiente auditoría física de esta candidata y estrés prolongado del historial.

JS productivo src 835955 B idéntico (gzip9 por archivo 283612 B), editor sin auditorías 294022 B idéntico, tools 116741→116752 B (+11 B, incluido comentario explicativo). Total 1246718→1246729 B (+11 B, +0.00088%). AGENTS.md preservado byte por byte. Vistas ortográficas y timeline/keyframes/curvas permanecen pospuestos, igual que Path Tracing Baker. Priorizar integración gameplay/juego completo, consolidación y gates de estabilidad escritorio/móvil. No declarar estable.
