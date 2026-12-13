# Xactora Engine 0.9.30 — Selección y reproducción de clips

## Validación física del operador (0.9.29)

Auditoría completa `passed:true`, `validationError:null`, `released:true`; `sceneRoundtrip` referenceCount=2, roundtrip, independent, stableSkin, released y passed todos true. `instanceLifecycle` todos true. Materiales: 3171 píxeles cambiados, reemplazo 3166, residencia lógica 5592412→5592432→5592412 B, restauración 0 canales. Preview3D: 41308 píxeles distintos de materiales, modelo 12892, malla 41465, personaje 3998, clip 2035 y diferencia de poses 3788. HDR restaurado sin diferencias. Gizmos 1 draw, 672 vértices, 21504 B. Adapter vacío: no identificación independiente del dispositivo.

12 misses: P50 procesamiento 343.115 ms, readback 14.6075 ms, cola 2368.9075 ms. Último trabajo registrado 4956.755 ms desde encolado; no hits en este registro. No atribuir cambios de rendimiento a versiones distintas ni inferir FPS. Gates de estabilidad y móviles siguen abiertos.

## Contrato

El actante raíz de un modelo nativo con clips compatibles muestra una sección Animación con selección por sourceIndex, nombre y duración; Reproducir (reanuda), Pausar (conserva tiempo), Reiniciar (reproduce desde cero) y Detener (pausa desde cero). Sin clips no se muestran controles. El codec existente conserva la instancia nativa en su WeakMap y ofrece `sceneModelAnimation(entity)`, `setSceneModelClip(entity,sourceIndex)`, `controlSceneModelAnimation(entity,command)` vía API pública. Validación de índice compartida entre carga y edición. Se reutilizan `model.playAnimation` y `animator.playing` de cada actor; no se modifica el animador, el importador, los shaders ni el esquema de escena. Los nombres no son identidad; retargets de runtime sin sourceIndex no se exponen como clips authored.

Cambiar clip reinicia ese clip y conserva el estado de pausa/reproducción; se registra en historial y se persiste al guardar la escena. Duplicar y reabrir conservan el clip, no el tiempo ni la pausa. Los botones de transporte son transitorios y no crean historial de autoría. Undo/redo reconstruye la escena con el codec existente; puede reiniciar playback. No hay reloj nuevo, polling adicional ni trabajo nuevo por frame. Los nodos internos siguen protegidos. Se mantienen los presets, loop y velocidad nativos por defecto. No se añade edición de curvas, timeline, state graphs authored, scrubbing ni playback interactivo de assets independientes.

## Reproducción y métricas

`npm test`; `npm run check`; `python tests/editor-dom.py` (entorno de pruebas Chromium/Playwright existente). `XE_SCENE_METRICS=1 node --test --test-name-pattern='authored clip controls' tests/editor-preview.test.js` (PowerShell: `$env:XE_SCENE_METRICS='1'`). 1000 muestras de cinco comandos (cambio de clip + pausa + play + stop + restart): P50 0.007409 ms, P95 0.010386 ms, P99 0.042220 ms. CPU de despacho del comando con ECS/GLB reales y GPU simulada, sin muestreo de pose, render, disco ni actualización de interfaz en el intervalo medido. No hay equivalente de UI anterior; no afirmar mejora porcentual de CPU/FPS. Prueba funcional verifica tiempo de muestreo, independencia, rechazo de índices/acciones inválidas, persistencia, duplicación y liberación.

Análisis estático mediante vm.SourceTextModule (Node): 252 módulos, 960 aristas únicas locales, 0 ciclos, imports ausentes o externos no nativos. Núcleo 764154→765781 B (+0.2129%), editor JS 149671→151966 B (+1.5334%), herramientas 91974 B idénticas. Dos archivos de núcleo y cuatro de editor modificados; sin nuevos módulos de producción, shaders ni dependencias. Auditoría focalizada, no exhaustiva.

Auditoría nativa amplía preview3D con clipControls: independencia, reanudar, detener, reiniciar y persistencia del índice; mantiene gates anteriores. El nuevo gate comprueba estado y persistencia, no mide fluidez ni valida por píxeles cada comando. Pendiente de ejecución física 0.9.30. START 8918; ZIP sin validation/.

Siguiente: previsualizador interactivo y controles de tiempo, luego reimportación estable, caché/memoria, audio persistente, Play/Pause/Stop, scripts y gameplay F. No tocar Path Tracing Baker sin aprobación.

Regresión final sobre código entregado: 774/774 Node, 252/252 sintaxis, Chromium/HTTP/disco/GLB/PNG reales con GPU y LocalStorage simulados, exit 0 y cero errores de página. DOM comprueba selección, botones, undo/redo del clip, duplicación/undo/redo, guardado de ambos clips por sourceIndex y ancho de Inspector de personaje 180/220/320/460 px. También pasan regresiones PBR, reapertura de proyecto e importación binaria >16 MiB. No equivale a prueba física de 0.9.30.
