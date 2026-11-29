# 0.9.77 — Resource Residency Efficiency

## Base y alcance

Base 0.9.76, ZIP SHA-256 `1bdb9bdc88d01304e60ebcd19140988a6a89046512afbeedd7cc4a9183c281e5`. Auditoría física del operador 0.9.76: `passed:true`, `validationError:null`, 799858 triángulos, 23 draw calls, 0,545 ms CPU submit, 0,393216 ms GPU instrumentada, frame 16,69 ms, viewport 1061×470. Heap antes/después 74799287/47233253 B; GPU contabilizada 40062968/35859148 B. Muestras no controladas, sin inferencia de FPS, fugas o memoria física total.

`ProjectResources.releaseUnused` evita recorrer escena/historial si no hay recursos importados residentes. `releaseExcept` prepara sólo los candidatos a expulsión, en lugar de copiar y ordenar todo el registro. Conserva orden de inserción dentro de cada tipo y destrucción de modelos antes de materiales prestados. No cambia ownership, historia, formatos, API, renderer, importador, shaders, cachés o política de recursos. Las referencias necesarias de escena/historial siguen retenidas; no se introduce I/O por frame. Cambio de autoría en el propietario existente de la responsabilidad. Test focalizado de registro vacío, orden, aliases de malla, retención y dispose; regresiones previas cubren GLB y materiales reales con GPU simulada.

## Benchmark A/B

`XE_BASELINE_ROOT=/ruta/0.9.76 node tests/editor-residency-benchmark.js` (PowerShell: `$env:XE_BASELINE_ROOT=...`). Node 22.16.0, 20 calentamientos, 100 muestras por variante, alternancia A/B. Colecciones sintéticas: `allRetained` mide releaseExcept con todos los IDs conservados y tipos alternados; `noResidents` mide releaseUnused con registro vacío y documento v2 de primitivas incorporadas y referencias de audio (metadatos). No se crean mallas/materiales GPU ni se mide liberación real, disco, red, importación, frame o latencia completa de edición. Pruebas concurrentes en el entorno; tiempos absolutos sujetos a ruido. Segunda ejecución:

| Entradas | Escenario | P50 base/candidata ms | P95 base/candidata ms |
|---:|---|---:|---:|
|100|allRetained|0.023876 / 0.018839|0.092944 / 0.060576|
|100|noResidents|0.058632 / 0.001640|0.100357 / 0.003871|
|1000|allRetained|0.154746 / 0.024450|0.323575 / 0.042004|
|1000|noResidents|0.141762 / 0.000932|0.451198 / 0.012449|
|5000|allRetained|0.879791 / 0.142306|1.446424 / 0.271447|
|5000|noResidents|2.719668 / 0.001150|4.140773 / 0.001758|
|10000|allRetained|1.511462 / 0.271633|2.728095 / 0.455319|
|10000|noResidents|4.906288 / 0.000760|8.312965 / 0.001823|

En primera ejecución bajo carga concurrente, allRetained de 100 entradas tuvo P50 0,016881→0,020710 ms, P95 0,199480→0,132829 ms; no mejora universal. Segunda ejecución con 10000 conservados: P50 -82,03%. Se elimina estructuralmente el recorrido para registro vacío y la copia/ordenación de entradas conservadas; no se afirma reducción de heap global.

## Historial repetido y memoria

`XE_HISTORY_STRESS=1 python tests/editor-dom.py` añade a la regresión existente cuatro ciclos de cuatro renombres, cuatro Undo y cuatro Redo tras saturar el historial. Cada ciclo comprueba el nombre persistido y mantiene contadores de entidades, GUID, mallas, materiales y skinning. Medición test-only con CDP HeapProfiler.collectGarbage y Runtime.getHeapUsage tras drenar autoguardado. Incluye instrumentación de prueba y navegador con GPU simulada. No fuerza GC en el producto. Cinco muestras (bytes):

- 0: 4927884 B; {'entities': 22, 'guids': 22, 'meshes': 3, 'materials': 3, 'skinAssets': 0}.
- 1: 5044244 B; {'entities': 22, 'guids': 22, 'meshes': 3, 'materials': 3, 'skinAssets': 0}.
- 2: 5018424 B; {'entities': 22, 'guids': 22, 'meshes': 3, 'materials': 3, 'skinAssets': 0}.
- 3: 5010980 B; {'entities': 22, 'guids': 22, 'meshes': 3, 'materials': 3, 'skinAssets': 0}.
- 4: 5429196 B; {'entities': 22, 'guids': 22, 'meshes': 3, 'materials': 3, 'skinAssets': 0}.

Incremento final de 501312 B; no se demuestra fuga ni reducción. Sin comparación A/B de heap estabilizado, escenario pequeño y duración limitada, todavía no certificación sostenida de móvil/desktop. Se conservaron 22 entidades y GUID, 3 mallas, 3 materiales y 0 skinAssets durante las cinco muestras. El ensayo se incluye en el mismo script de pruebas automatizadas, no en el flujo de usuario de Ayuda ni se añaden botones.

## Validación

- Node: 874/874, código 0. Focalizadas 22/22. Sintaxis 264 archivos, código 0.
- Chromium Assets Layout y Virtual Layout código 0. Prueba de historial completó sus 48 pasos y checks con GPU simulada. Resultado final de DOM completo con XE_HISTORY_STRESS=1: código 0.
- Sin nuevas dependencias ni cambios en src/ o tools/. AGENTS.md conservado byte por byte, SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`.
- GPU física 0.9.77 pendiente. Próximo: investigar retención sostenida en escenas grandes/cambios de escena y fuentes CPU recuperables, sin paging especulativo ni arquitectura paralela. Backlog general y autorizaciones vigentes.
