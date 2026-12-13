# 0.9.76 — Direct Scene Serialization

## Base física

ZIP 0.9.75 SHA-256 `16d420c18aa5ce59b6c0d8a1a1fad51c1bad115facd0a0431cc39ceb44b4f4d0`. Auditoría física del operador 0.9.75: `passed:true`, `validationError:null`, 799858 triángulos, 23 draw calls, CPU submit 0,520 ms, GPU instrumentada 0,983 ms, frame 16,675 ms, viewport 1061×470. Heap antes/después 74986978/47240608 B; GPU contabilizada 40062968/35859148 B. No es benchmark controlado de FPS ni prueba de fugas.

## Cambio y contrato

`serializeScene` en `src/core/scene.js` conserva la validación y recorrido BFS compartidos. Para v2 emite directamente el mapa de actantes con componentes indexados, padre e hijos en orden, en lugar de construir todos los nodos v1, listas de componentes, arreglo de GUID y Set de duplicados, y convertir después. La comprobación de GUID duplicados utiliza el mapa de salida existente. V1 conserva su lista de nodos y remapeo de referencias de cámara; v2 conserva GUID. Se mantienen validación de assets, límites de jerarquía, exclusión de cursor, modelos nativos sin descendientes generados, TRS/matriz, tags y propiedades authored. No hay nueva caché, esquema, versión persistente, cambios WGSL, renderer ni dependencias. Beneficia al codec público, no sólo al editor. Nuevo test verifica JSON exacto respecto de la conversión v1 en un caso con hijos ordenados, exclusión, matriz, tags y componentes; checks existentes cubren modelos nativos, cámaras, restauración y otros contratos.

## Benchmark A/B

`XE_BASELINE_ROOT=/ruta/0.9.75 node --expose-gc --max-semi-space-size=128 tests/scene-serialization-benchmark.js` (PowerShell: configurar `$env:XE_BASELINE_ROOT`). Node 22.16.0, World real con actantes, render y luces; alternancia A/B, 4 calentamientos y 20 muestras por variante y tamaño, GC explícito antes de cada muestra sólo en el proceso de prueba. Compara bytes JSON de salida en cada fixture. Tiempo mide serializeScene, no JSON.stringify, Undo/Redo completos, HTTP, disco, navegador ni GPU. Heap es la diferencia de `heapUsed` inmediatamente antes/después, no pico, suma de asignaciones ni memoria retenida estable. Semi-space ampliado sólo en el benchmark para reducir GC durante la operación; no se cambian parámetros del producto.

| Actantes | P50 ms base/candidata | P95 ms base/candidata | Delta heap P50 B base/candidata |
|---:|---:|---:|---:|
|100|0,830 / 0,759|1,208 / 0,900|401624 / 331168|
|1000|3,457 / 3,058|5,335 / 4,335|3290008 / 2600880|
|5000|14,293 / 14,138|17,947 / 19,086|16378936 / 12967328|
|10000|31,655 / 28,225|34,422 / 30,186|32366088 / 25671888|

P50 10000: -10,83% tiempo, -20,68% incremento de heap observado. P95 5000: +6,34%, no mejora en todas las muestras. Primera ejecución A/B con semi-space predeterminado: P50 10000 32,097→27,974 ms, delta heap 9486760→12885944 B (aumento de muestra, susceptible a GC interno). No se descarta esa observación ni se afirma reducción universal de heap o de picos. La eliminación del grafo intermedio es estructural; falta medición estabilizada de navegador bajo carga repetida.

## Validación

- Node: 873/873, código 0; sintaxis 263 módulos, código 0. Focalizadas previas 51/51. Sin dependencias nuevas.
- Chromium: `python tests/editor-dom.py`, `python tests/editor-virtual-layout.py`, `python tests/editor-assets-layout.py` terminaron con código 0. DOM/HTTP/disco reales según prueba; GPU simulada, no certificación física de esta candidata.
- Único cambio en `src/`: `core/scene.js`; tools intacto. `AGENTS.md` idéntico byte a byte, SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`.
- Siguiente: validación física 0.9.76; medir heap estabilizado de sesiones de edición/Undo/Redo y residencia CPU real, evaluar cambios de mapas y restantes bloques de consolidación. No iniciar tareas pospuestas sin cumplir autorizaciones de AGENTS.md.
