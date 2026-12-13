# Xactora Engine 0.9.141 — Resident Native GLB Lifecycle

## Base y contrato

ZIP .140 SHA-256 `59d53d0b0d71cccdcc139bff94e080cab6348e1e9e5ee4fd94570a768fb7f4cd`. Informe físico .140 global PASS, 16 estados rígidos y 12 muestras de deformación exactos, tres layouts negativos, seis muestras de vértice GPU con error máximo 2.38418579e-7, retirada GPU PASS. 481 envíos en 8,00239 s (60,11/s; no FPS de pantalla), ninguna omisión, 600 pasos totales y cero descartes. Sin prueba audible.

El protocolo estructural autorizado admite ahora altas de grupos GLB completos residentes a través de `scenes.instantiatePrefab(guid)` o documento v1 con referencias de modelo registradas, y bajas completas por `root.destroy()`. Permite iniciar sin rigs y crearlos después. El codec valida el presupuesto expandido y la estructura de prefab antes de crear; el productor contrasta grupos nuevos con el blueprint de su template lógico, emite `modelAsset` en la raíz y conserva identidades y orden de supervivientes. El consumidor valida grupos, referencias, poses y morphs, crea representación compacta con assets residentes, retira Animator local y aplica estado remoto. No se envía geometría por frame. Cambios de roster reconstruyen offsets de la sección de deformación con el mismo método de inicialización, incluido layout vacío y recuperación de interpolación. Destruir parte de un modelo, reparentarlo, añadir hijos authored bajo él o sustituir componentes internos sigue rechazado. Las altas desde catálogo se preparan al abrir el runtime, no son streaming. Las nuevas pruebas no amplían garantía de GUID a sesiones independientes; el World Worker conserva todas las identidades emitidas de la sesión. Los recursos de deformación retirados se mantienen vivos en Resources hasta fence, sin bloquear fase fija; no liberar mallas compartidas por templates/instancias supervivientes.

## Evidencia

- `npm test` 998/998, 0 fallos (24,15 s última ejecución), `npm run check` 299 JS PASS. Se ampliaron pruebas existentes, no se eliminaron aserciones. `python tests/runtime-entry.py` PASS: grafo de módulos, entradas, touch, controles e informe descargable con GPU simulada. No se ejecutó WebGPU físico aquí.
- `workerScene.nativeRetirement`: Worker Node real y renderer de producción con GPU simulada; destrucción de tres raíces authored (una deshabilitada). Rigs [2,2,1,1,0,0], snapshots [6176,6176,3700,3700,1224,1224] B. Cuatro comparaciones de malla superviviente, matrices/paleta/morph exactos. Seis buffers de deformación retenidos y máximo 5972 B de retirada, sin publicación gráfica en polls de rechazo. Baja parcial de descendiente rechazada por Worker real.
- `workerScene.nativeSpawn`: mismo script y prefab registrado por GUID en main y Worker real, partiendo de escena sin GLB. Tres altas/bajas, 36 identidades únicas de runtime, rigs [1,2,1,2,0,0], snapshots [3564,6040,3564,6040,1088,1088] B; seis comparaciones de malla con matriz, paleta y morph exactos, dos layouts inválidos rechazados sin publicar propietarios (asset no registrado y grupo incompleto). Nueve buffers de deformación retenidos y máximo 11944 B pendientes de retirada. Seis polls sin transferencia gráfica, Clock local intacto, liberación final PASS. Laboratorio físico captura error de validación de ambas rutas; se conserva prueba de readback de vértices preexistente en mixedTopology, las nuevas rutas no añaden readback de vértices.
- Export de catálogo con GLB exclusivo del prefab, sin referencia en la escena inicial: empaqueta el modelo y conserva los bytes del documento; test de export 8/8. No se certificó ejecución de ese paquete GLB en navegador físico. No se han añadido dependencias ni módulos productivos.

## Medición aislada

Mismo documento headless con 3 rigs de 8 joints procedentes de animated-robot.glb, blueprint reducido de dos nodos/modelo, más 0/480 Actantes rígidos; Worker Node real, layout dinámico en ambos, sin render ni cambios de roster. 60 pasos de calentamiento y 300 exchanges por ejecución (medición sólo de exchange tras cada paso). Tres ejecuciones intercaladas por versión. Medianas de P50, P95 y total por ejecución, ms:

| Targets | P50 .140 / .141 | P95 .140 / .141 | Total .140 / .141 | Snapshot |
|---|---|---|---|---|
| 7 | 0,089510 / 0,090201 (+0,77%) | 0,228333 / 0,222229 (-2,67%) | 38,826 / 32,708 (-15,76%) | 3460 B |
| 487 | 0,071843 / 0,073832 (+2,77%) | 0,183458 / 0,193724 (+5,60%) | 28,190 / 28,575 (+1,36%) | 68740 B |

No demuestra aceleración causal; dispersión entre muestras. No mide coste de cambios de roster, FPS, RAM/VRAM física ni energía. El benchmark de juego comparable sigue pendiente.

## Integridad y cierre

AGENTS.md `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e` y Clock `476d8d32dcdc2b33af13d8c3b933a42fd5b0ef4fa60b0a21a984d18b582862c3` intactos. Cinco archivos productivos modificados, sin nuevos módulos ni archivos originales eliminados. El usuario solicita finalizar el multihilo: priorizar recursos bajo demanda/streaming, API/Inspector y selección adaptativa basada en comparación real. No abrir nuevas ramas ni eliminar main útil. Pendientes sonido audible, estabilidad prolongada, móvil y validación física .141. Las restricciones de GLB interno y modalidades incompatibles siguen explícitas; no se declara paridad universal.
