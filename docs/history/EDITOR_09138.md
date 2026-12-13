# 0.9.138 — Resident Rigid Runtime Prefabs (candidata)

## Base y contrato

ZIP .137 verificado SHA-256 `d3aec0952614485e6a4d2036bf717ddf84dd2941a588d70a0ba419c139a61b77`. Operador aporta informe JSON completo .137: resultado global PASS, `topology` y `visualTopology` PASS, 28 estados main/Worker, error cero, capacidad 4→8, retirada 140/488 B confirmada, assets compartidos y validación WebGPU nula. Cadencia media 59,9646 envíos/s, P50/P95 de snapshot básico 0,035/0,085 ms, 599 pasos durante bloqueo de 10 s, 600 totales, sin descarte. Esto no certifica comparativa de juego ni móvil.

- `engine.scenes.instantiatePrefab(document,{parent=this.current})`: documento independiente v1 del editor, padre dentro de una escena gestionada, registro original de assets de esa escena (referencia, no copia ni ownership nuevo). El codec `instantiateScene` valida antes de crear; cada nodo obtiene GUID nuevo por World, sin reutilizar GUID emitidos en la sesión Worker. Preservar jerarquía, TRS, tags, render, NPC, colliders, rigidbody, character y bindings de scripts registrados. El manager comprueba física y prepara scripts con sistemas existentes; destruye el subárbol en caso de error. No ejecuta módulos nuevos, no crea otro root gestionado ni guarda estado de Play. La destrucción normal y el protocolo .137 ya reconcilian mirrors y retiran buffers por fence.
- Mismo subconjunto de componentes dinámicos rígidos en ambos contextos. v1 permitido en headless exclusivamente por la ruta de prefab dinámica con referencias lógicas registradas; apertura de escena Worker sigue exigiendo v2. Validación de formato de prefab movida del editor al codec del núcleo, compartida con editor y servidor. Presupuesto: límite conservador a partir de World.size; conteo exacto de subárboles sólo si plantillas/datos externos podrían provocar un rechazo injustificado. No se añade caché, cola, duplicación de geometría, reloj ni campo de protocolo.
- En un paquete existente, el código confiable puede suministrar el documento como objeto JS y llamar a la API; los recursos y scripts deben estar ya preparados por la escena. No hay carga por GUID de `.prefab.json`, selección/empaquetado automático de dependencias de prefab, importación bajo demanda ni vinculación con un asset editable. No se permiten modelos GLB nativos ni altas de cámara/luz/audio por esta ruta; layout fijo de GLB intacto. La garantía estricta de no reutilización se refiere a la sesión Worker; identidad authored/Undo entre sesiones no se redefine. Main usa los GUID nuevos normales del World.

## Evidencia

- Prueba de integración con Worker Node real y renderer del núcleo con GPU simulada: 6 pasos, 3 instancias (incluida recreación del mismo documento), 6 GUID nuevos, 6 espejos retirados, 6 polls sin transferencia gráfica, 16 estados comparados con main, error cero. Collider de hijo consultable, script registered en fase fija, activación heredada y destrucción. 488 B pendientes de fence simulada, 3.269 B de layout JSON equivalente en revisiones (no tamaño de wire real), recursos compartidos, Clock local intacto, liberación final. La auditoría anterior de visualTopology se conserva.
- Regresión final: `npm test` 997/997, `npm run check` 299 archivos JS, `python tests/runtime-entry.py` PASS (Chromium: entrada, touch, controles de laboratorio, cancelación y descarga; GPU simulada o sin render). No suite completa DOM nueva ni WebGPU físico.
- Pruebas de documentos inválidos, assets ausentes, componente no admitido, bindings vacíos, registro de scripts ausente, padre externo, presupuesto con 9.996 plantillas externas y desbordamiento de escena gestionada, preservación del documento y lifecycle. No se debilitan aserciones originales.
- Benchmark CPU aislado, Node 22.16: 300 altas/bajas de prefab de 2 nodos sin script, no render ni transporte; 8 series medidas intercaladas por ruta después de 3 de calentamiento. Mediana superior de series, ms. Comparación primera implementación (conteo por subárbol) vs optimizada (cota World, fallback exacto):

| Actantes base | Inicial | Optimizada | Diferencia | Codec directo equivalente, optimizada |
|---:|---:|---:|---:|---:|
| 8 | 4,469 | 4,472 | +0,05% | 3,759 |
| 520 | 7,375 | 3,664 | -50,32% | 3,504 |
| 2.000 | 19,269 | 3,690 | -80,85% | 3,476 |

La ruta directa usa instantiateScene + validación física + preparación de scripts con presupuesto ya conocido, no cuenta managed roots. El resultado mide coste de instanciación en un ensayo aislado, no mejora del motor en general, no FPS, móvil ni coste GPU. Reproducción: `node tests/prefab-instantiation-benchmark.mjs` (mide versión presente). No se requiere otra auditoría al operador.

## Aceptación

Laboratorio Unified Update único, sección `workerScene.prefabTopology`, error scope WebGPU físico pendiente. No anunciar paridad universal ni retirar main/GLB fijo. No ampliar permisos o ramas aplazadas. AGENTS.md y Clock intactos.
