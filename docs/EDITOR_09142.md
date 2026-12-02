# Xactora Engine 0.9.142 — Authoritative Inspection & Runtime Comparison

## Base aprobada

ZIP .141 SHA-256 `a9782f773416592cdb17e1a1a3f39cb5dfe9dff93e291f68f1ad9af1648be232`. Informe completo .141 global PASS: altas GLB 36 GUID, seis comparaciones exactas, dos layouts inválidos rechazados, nueve buffers retenidos y retirados tras fence; bajas authored tres raíces, cuatro comparaciones exactas, seis buffers retenidos. Sin errores de validación. Auditoría nativa editor PASS, 945/945 envíos completados, cero descartes y 3,86487 ms media de fence (máximo 72,29 ms). El informe no certifica sonido audible Worker.

## Implementación

- `session.inspectActant(guid)` y `client.inspectActant(guid)`: consulta de sólo lectura al World autoritativo authored, no al espejo gráfico. Incluye fixedFrame, GUID, nombre, padre, activación, TRS/matriz local, matriz global y lista de componentes con enabled y datos de schema compatibles; render lógico dinámico con IDs. Script/animator sólo resumen, no estado arbitrario; visuales exclusivos de proyección fija no están en World headless. `actant:null` tras destrucción o ausencia. Validación de GUID existente. El cliente conserva una sola solicitud en vuelo, la sesión limita a una consulta pendiente y la sirve tras el exchange de un callback; no envía mensajes adicionales sin solicitud. Si se pausa/aborta/cierra, se rechaza la consulta pendiente; en pausa se consulta explícitamente sin simular ni renderizar. No sustituye Inspector UI ni permite edición. No cambia identidad ni ownership.
- `workerScene.runtimeComparison`: cuatro ventanas alternadas main/Worker/Worker/main de 2 s tras 0,5 s de calentamiento, cada una con reconstrucción del mismo documento de 139 Actantes authored (128 instancias rígidas añadidas; incluye tres raíces GLB, una inactiva), sin input interactivo. Mismo renderer/viewport, calidad adaptativa suspendida y objetivo 60/s, mismo script de giro y sistemas convencionales/autónomos. Registra envíos/s, pasos/s, descartes, intervalos P50/P95/P99/máximo, CPU de submit, tiempo al primer envío, bytes de snapshots, memoria GPU contabilizada del renderer (incluye recursos comunes residentes), diferencias porcentuales de medias de ventanas. Inicio de medición no es refresco de pantalla. `passed` significa comparación completada, no que Worker gane. No selecciona modalidad automáticamente. Restaura cámara, callbacks, registro, calidad y FPS; libera escena y espera trabajo GPU antes de cambiar de modo. La cronología del Clock local del laboratorio avanza en las ventanas main como corresponde, no se simula localmente durante Worker.

## Pruebas

- 998/998 Node (21,03 s última ejecución); 299 JS sintaxis; Chromium Runtime Entry PASS (grafo, touch, controles, cancelación e informe descargable con GPU simulada). Sin ejecución completa del laboratorio físico en el entorno: Chromium impidió la navegación localhost en el intento de adapter software. Prueba física corresponde al operador.
- Ampliación de regresión existente: inspección viva mientras no hay imágenes, segunda consulta rechazada, GUID inválido, pausa cancela pendiente, consulta pausada válida, ausencia tras destrucción, consulta de render lógico de instancia 127. Prueba exacta del documento de comparación en ambos codecs, renderer real con GPU simulada; Worker Node real y 3 rigs. Cuatro ventanas de 180 ms/80 ms de warmup en Node con GPU simulada (escena rígida de 8 Actantes) verifican ambos bucles, contador y limpieza; tiempos de esa prueba no son evidencia GPU física. No se eliminan aserciones anteriores. El laboratorio completo ahora incorpora consulta en runtime/topology y comparación A/B.

## Medición aislada de transporte sin inspecciones

Tres procesos alternados por versión, cuatro ventanas de 300 intercambios por modalidad por proceso, audio metadata habilitado y Worker Node real pausado. Mediana de P50/P95/total de ventanas (ms). No mide el render ni la simulación en vivo:

| Modalidad | P50 .141 / .142 | P95 .141 / .142 | Total .141 / .142 |
|---|---|---|---|
| poll | 0.05331 / 0.05377 (+0.86%) | 0.17532 / 0.17761 (+1.31%) | 22.14974 / 24.46617 (+10.46%) |
| combined | 0.06963 / 0.05665 (-18.63%) | 0.15684 / 0.19426 (+23.86%) | 25.50092 / 26.10886 (+2.38%) |
| separate | 0.12326 / 0.11223 (-8.95%) | 0.33128 / 0.34150 (+3.09%) | 47.89686 / 51.26337 (+7.03%) |

No se demuestra una mejora causal; P95 combinado superior y dispersión. No atribuir mejoras generales de FPS, consumo o selección adaptativa a estas mediciones.

## Pendientes y límites

Carga diferida/streaming de assets, altas/cambios de componentes luz/cámara/audio, paridad de APIs/imports, UI y edición de Inspector, política adaptativa, prueba audible, estrés prolongado y certificación móvil. Mantener ejecución convencional predeterminada hasta evidencia y decisión; no declarar cierre total. AGENTS.md y Clock intactos; sin dependencias ni módulos productivos nuevos. No incluir `validation/`.
