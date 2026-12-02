# Checkpoint 0.9.143 — Dynamic Audio & View Components

Base .142 SHA-256 `97542cfea1914bcac6fc606e1393e539832d82cb5202afaa65ba5f8a1bcead9c`. No se recibió informe .142. Último checkpoint físico .141.

## Contrato

- `dynamicTopology:true`, `remoteAudio:true`: fuentes y listeners authored rígidos pueden aparecer desde roster inicialmente vacío. Invalidación de órdenes pendientes por identidad de componente, clip o activación. Audio sigue siendo propiedad de main; sin PCM transferido. Prioridad de listener según orden autoritativo activo. El audio se transporta aun sin presentación. No reproducción audible en las auditorías nuevas.
- `light` y `camera` se reconcilian en el layout existente; `cameraController` reside en simulación. La cámara seleccionada se toma del snapshot. Cambios de intensidad, registro, altas/bajas de componentes y destrucción probados. Se agrupan liberaciones de render ante revisión visual usando `Resources.deferReleases`. No se certifica aún la retirada específica de sombras en GPU física. Guards nativos intactos.
- Codec de prefab admite componentes de audio/vista, referencias locales de controlador. Prueba de codec convencional; el ciclo de vida dinámico Worker se prueba con altas programáticas. No afirmar validación de catálogo audio/vista exportado.

## Pruebas

998/998 Node, 299/299 sintaxis. Chromium Runtime Entry PASS (grafo, touch emulado, controles/cancelación/descarga de laboratorio con GPU simulada); no laboratorio completo físico. `dynamicAudio`: 7 pasos, 7 polls, 0 envíos, 4 secuencias, reemplazo cancelado, identidad conservada, recursos liberados. `dynamicView`: 6 pasos, 5 revisiones, 19 matrices comparadas, error 0, 3 polls sin imagen, 7 envíos simulados incluyendo inicial, orden de luces y cámara seleccionada correctos. Se reemplazó caso negativo de luz válida (ahora permitida) por enum inválido y se añadió aceptación de luz, cámara, controlador local y fuente de audio al test de prefab.

Benchmark `tests/worker-exchange-benchmark.mjs --audio`: Worker Node, modalidad fija, tres ejecuciones intercaladas por versión, medianas de 12 ventanas por modalidad (300 intercambios). P50/P95 ms .142 → .143: poll .055037/.228116 → .057687/.298947; combinado .072360/.308079 → .063914/.294752; separado .121843/.626446 → .132036/.660778. No mide topología dinámica, FPS, energía ni GPU física; dispersión, no selección automática.

## Aceptación

Ayuda → Laboratorio Unified Update → Ejecutar todas las pruebas → Descargar informe JSON. Revisar `workerScene.dynamicAudio`, `dynamicView` y `runtimeComparison` en el mismo reporte. No exigir ejecutar .142 aparte. Pendientes: streaming/carga bajo demanda, interfaz y edición remota, paridad API restante, selección adaptativa según evidencia, sonido audible, estabilidad prolongada y móvil. Mantener main y guards. No ampliar efectos ni declarar cierre total.
