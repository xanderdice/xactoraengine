# 0.9.71 — Editor Transaction & History Optimization

## Alcance y contrato

Base: ZIP 0.9.70 SHA-256 `77ccd3769208159a9ba5420a0229874ef1e424f3d41d8db2d63d40c8f4e691e6`. La consola física del operador 0.9.70 confirma `passed:true`, `validationError:null`, material specular, textureVisual, preview3D, GUID, checkpoint, liberación, escena/historial, gameplay, cámaras, audio y eventos de input sintéticos. Muestra: 799858 triángulos, 23 draws, CPU submit 0,620 ms, GPU instrumentada 0,983 ms, frame 16,565 ms a 1061×470. No es comparación controlada ni prueba de hardware móvil/input físico.

- `editor/main.js`: `record()` conserva el resultado de `snapshotJSON()` y lo entrega a autoguardado. Undo/Redo utiliza el JSON del estado restaurado, sin reserializar el documento reconstruido. Se mantienen comparación exacta, captura anterior/posterior, tamaño máximo de escena, límites de historial, referencia de recursos, rollback y restauración.
- `editor/projects.js`: `ProjectSession.save(...,{serialized:true})` para snapshots internos generados por el editor con `JSON.stringify` y control de tamaño. La cola FIFO conserva el string inmutable en vez de un árbol de objetos en esta ruta. El transporte compone el mismo envelope JSON de `sceneSave` sin recorrer de nuevo la escena. No suministrar texto authored/arbitrario al parámetro de snapshot serializado: es exclusivamente el resultado de la serialización interna, no entrada del usuario. Los adaptadores de request inyectados conservan el contrato de documento objeto, mediante parseo en esa ruta. Las demás escrituras conservan su comportamiento. El servidor sigue validando todos los documentos, permisos y límites; no se modificó formato, autoridad `.mat`, registro `.xac`, atomicidad de disco ni API de runtime.
- No se introduce command history ni se omite validación por tamaño. No se reduce el número de capturas ECS. No se afirma una reducción de heap total: la cola retiene una representación distinta, y el motor JS puede mantener copias temporales al codificar.

## A/B reproducible

`XE_BASELINE_ROOT=/ruta/xactora-engine-0.9.70 node tests/editor-history-benchmark.js` (en PowerShell configurar `$env:XE_BASELINE_ROOT`). Node v22.16.0. World y codec reales, documento plano con nombres Unicode, 24 iteraciones alternadas por variante y tamaño; descartar cuatro primeras, 20 muestras P50/P95. Ambas variantes reciben un documento ya capturado; la candidata reutiliza el JSON ya disponible. Se prepara Request y se consume su cuerpo UTF-8 sin envío. Comparación de cuerpos parseados y tamaño exacto en cada muestra. Se excluyen captura previa, serialización inicial, disco, red, paint, GPU, FPS y heap global. Por inspección del camino de código, una serialización de escena en preparación de transporte → cero; metadata del request aún se serializa.

| Actantes | Bytes escena | Bytes solicitud (ambas) | P50 base → nueva (ms) | P95 base → nueva (ms) |
|---:|---:|---:|---:|---:|
| 100 | 30135 | 30243 | 0,385 → 0,328 | 2,041 → 0,881 |
| 1000 | 301935 | 302043 | 2,081 → 1,209 | 5,482 → 5,535 |
| 5000 | 1513935 | 1514043 | 9,622 → 6,756 | 28,647 → 18,886 |
| 10000 | 3028935 | 3029043 | 34,405 → 16,869 | 44,958 → 33,621 |

Medianas: reducciones 14,7%, 41,9%, 29,8%, 51,0%. P95 1000 ligeramente mayor (+0,97%); no se oculta ni se atribuye a una causa no medida. Resultados aislados de una ejecución; latencias varían con GC, CPU y entorno.

## Pruebas de entrega

- `npm test`: 869/869, 0 fallos. `npm run check`: 260 archivos, código 0.
- `node --test tests/editor-projects.test.js`: 38/38. Nueva prueba HTTP/disco verifica JSON con Unicode y escapes, FIFO, identidad de proyecto/escena, contenido persistido, indicador lógico y compatibilidad de adaptador; ruta incorrecta rechazada.
- `python tests/editor-dom.py`: ejecución interrumpida por límite externo de 200 s. Hasta ese punto, mensajes de éxito en creación, jerarquía, TRS, autosave FIFO, gameplay, Undo/Redo, selección, reimportación, material y preview. Fallos de importación/reimportación inyectados esperados por el test. No se observó traceback ni se completaron los checks posteriores. No certificar suite completa. WebGPU y LocalStorage simulados; no prueba GPU física.
- Pendientes: completar suite DOM, layouts pertinentes, auditoría física 0.9.71, heap sostenido y móvil. No ampliar otros bloques sin cerrar estos gates.

## Tamaño y protección

Comparación de JS en los subsistemas (gzip9 por archivo):

| Subsistema | Base bytes → nueva | Gzip9 base → nueva |
|---|---:|---:|
| src | 824052 → 824052 | 280364 → 280364 |
| editor principal | 248454 → 249334 | 76726 → 77038 |
| tools | 109294 → 109294 | 35083 → 35083 |

Editor principal: +880 bytes (+0,35%); no nuevos módulos de producción. Un script de benchmark reproducible añadido. No nuevas dependencias. `src/`, `tools/` y `AGENTS.md` intactos byte por byte frente al ZIP original. AGENTS SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`. Candidata, no certificación 1.0.
