# 0.9.72 — Selective Preview Invalidation

## Base y validación

ZIP 0.9.71 SHA-256 `ce43a49d5cee13fdd323a91d98063cbe82013828c14acb1ee11caef9c19c746b`. Consola física 0.9.71 del operador: `passed:true`, `validationError:null` en auditoría nativa y rendimiento, incluyendo materiales especulares, previews, recursos, gameplay, audio e input sintético. 14 instancias registradas/12 visibles, 699678 triángulos, 23 draws, CPU submit 0,460 ms, GPU instrumentada 0,852 ms, frame 16,680 ms, viewport 1061×393. Heap 24791827→35604432 B, GPU contabilizada 39082604→34878784 B. No son comparaciones controladas contra 0.9.70 (viewport/visibilidad diferentes), ni evidencia de fuga o certificación móvil. Regresión Chromium DOM de 0.9.71 completada nuevamente con código 0 (GPU y LocalStorage simulados).

## Implementación

- `tools/editor-projects.js`: resolución compartida de fuente de previews en `previewSource`; consulta local acotada a 10000 IDs de previews conocidas en el cliente. Reutiliza registro persistente y `modelLinks` para resolver modelos candidatos agrupados por fuente, sin almacenar otro grafo de dependencias. Conservador: toda vista del modelo (GLB, malla y clip) sigue las dependencias de materiales de ese GLB, coherente con las claves de la caché existente. Los materiales independientes solo dependen de sí mismos para cambios de receta de otro material. La consulta usa las validaciones de ID, proyecto abierto y paths existentes.
- `editor/main.js`: después de confirmar un cambio de material sin cambio de mapas y dentro de la barrera de mutación existente, consulta dependencias para las entradas de `previewDone`. Solo elimina el estado de los IDs afectados; reinicia los iteradores de programación existentes. Si la consulta falla, registra advertencia y conserva la invalidación global legítima. La consulta no forma parte de la transacción de escritura del material ni cambia su autoridad. `Editor preview invalidation JSON` informa candidatos (incluye previews completadas o fallidas), invalidados, fallback y latencia de la consulta + invalidación. No mide renders, ni FPS ni heap.
- `editor/assets.js`: descarta solo los canvas 3D de los IDs afectados, conservando identidad de los otros canvas y previews raster. Sin nuevo renderer, caché, recurso GPU ni formato persistente. Cambios de enlaces de textura, reemplazos, reimportaciones, navegación y sincronización de materiales al abrir escena conservan su comportamiento previo. El renderer y su cola siguen siendo únicos.

## Medición reproducible

`node --test tests/editor-projects.test.js`: fixture de dos GLB animados independientes y 32 materiales independientes en disco. Compara las claves de caché antes/después de editar una receta y exige igualdad exacta con la selección de afectados. 41 candidatos → 5 afectados (36 conservados, 87,80% menos candidatos invalidados respecto a vaciar todo el estado). Lookup 21,64 ms en ejecución focalizada, 31,70 ms en regresión paralela; no es benchmark de latencia end-to-end. La consulta añade I/O de metadata y una solicitud local, por lo que el beneficio temporal neto depende del tamaño del catálogo, visibilidad y coste de recaptura; no se afirma una mejora de latencia global.

`python tests/editor-assets-layout.py`: mismo método global vs selectivo con 63 canvas 3D y uno raster, 63→2 canvas descartados (96,83% menos en fixture), 62/64 conservados y referencia de canvas no afectados intacta. Conserva los checks de layout, límite de caché y decodificación serial. `tests/editor-dom.py` añade una comprobación de identidad del canvas de un GLB independiente al editar un material. GPU simulada; canvas, HTTP y disco reales.

## Alcance y protección

`src/` idéntico byte por byte. AGENTS.md intacto SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`. JS editor principal 249334→250251 B (+917); tools 109294→110694 B (+1400); no módulos de producción ni dependencias nuevas. La consulta utiliza el servicio local existente, no añade infraestructura. No se cambian contratos de historial ni serialización de escena. Candidata, no certificación física ni 1.0.

## Pruebas finales

- `npm test`: 870/870, 0 fallos.
- `npm run check`: 260 JS, código 0.
- `node --test tests/editor-projects.test.js`: 39/39, 0 fallos.
- `python tests/editor-dom.py`: código 0, incluida conservación del canvas independiente en el flujo de material, persistencia, historial, reimportación, audio, scripts, prefabs y liberación. GPU y LocalStorage simulados.
- `python tests/editor-assets-layout.py` y `python tests/editor-virtual-layout.py`: código 0, Chromium real sin prueba de GPU física.
- Pendiente auditoría WebGPU física 0.9.72, medición end-to-end/heap sostenido y certificación móvil. No se ha ejecutado el resto del backlog.
