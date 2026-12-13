# 0.9.114 — Unified Update: pruebas consolidadas

Base funcional 0.9.113. El operador confirmó la auditoría general y pidió concentrar pruebas temporales, sin tener que buscar acciones dispersas ni copiar consola repetida. No se cambia el núcleo `src/`, shaders, escena, APIs, pipeline, reloj, límites de cola por defecto, recursos, scripts ni exportación de juegos.

## Único flujo de pruebas temporales

Ayuda > Laboratorio Unified Update > **Ejecutar todas las pruebas**. No se necesita navegar a otra página. Orden secuencial:

1. Auditoría CPU existente (16 combinaciones de FPS/Hz y 4 de estrés), sin tocar tolerancias.
2. Comparación GPU 2/4/4/2 con límite temporal de 60 FPS, misma escena visual de laboratorio, calentamiento y ventanas de medida existentes. Captura el P50/P95/P99/máximo de intervalos mediante el CPUFrameProfiler existente. Cadencia de envíos, no FPS físicos de pantalla; la escena de laboratorio no es equivalente al proyecto del usuario.
3. Worker real del fixture existente, independiente de la presentación, bloqueo intencional del hilo de esta pestaña durante 10 s; comprobar progreso dentro de ±3 pasos respecto del intervalo real, llegada en 10 s con tolerancia espacial de 1 mm, raycasts, edad de pose, tiempo descartado, paso manual y reanudación. El Worker se libera incluso en error. El test no afirma tiempo real ante CPU insuficiente.

Mostrar progreso, resultado por etapa, descarga de un solo JSON (CPU completo, GPU y Worker), una línea resumida `Unified Update Report JSON`. No requiere copiar consola. Los controles quedan bloqueados mientras dura la ejecución, se restauran al terminar. El GPU benchmark restaura el límite anterior, el laboratorio restaura el límite de FPS y el estado inicial de ejecución; los tests no guardan proyecto. No ejecutar etapas en paralelo ni simular éxito por ausencia de resultados. Si la pestaña se oculta durante la comparación, aun transitoriamente, marcar cancelación con motivo y conservar resultados parciales; no convertirla en excepción genérica. Si la prueba falla o se interrumpe, descargar informe igualmente. El modo CPU aislado también usa el mismo informe (modo `cpu-only`).

Controles visuales normales conservados. La vista gráfica interactiva del Worker se conserva como opción avanzada, no necesaria para la prueba completa. Comparación de la escena real se conserva como opción avanzada del profiler para mediciones específicas del proyecto; utiliza exactamente la misma función que el laboratorio, no duplica el algoritmo. Auditoría general del editor permanece separada para funcionalidades de autoría, audio, input, etc., sin obligación de repetirla para el nuevo flujo temporal.

## Evidencia de la base en el equipo del operador

0.9.113: `Editor audit summary JSON` aprobado, 16/16 combinaciones y 4/4 estrés; 600 pasos, llegada 10 s, cero raycasts fallidos, cero descartes. Últimas ocho ventanas A/B: límite 2 entre 58,41 y 59,94 envíos/s y límite 4 entre 59,95 y 60,00, sin skips por cola ni recuperación. 4261 envíos completados de 4262 oportunidades, una omitida, deuda final 0,93 ms. Intervalo puntual 33,35 ms no demuestra caída sostenida. Comparación interrumpida se originaba en guardas de visibilidad, pérdida de dispositivo o viewport detenido; el log antiguo no permite identificar cuál. No se cambian límites del núcleo sin evidencia comparable.

## Validación

943/943 Node (incluye tres nuevos casos de restauración/cancelación de cola), 288 controles de sintaxis. Probe del nuevo flujo Worker real Node (`node tests/async-worker-probe.mjs --unified`): bloqueo 10000,23 ms, 600 pasos, 594 despertares, llegada 10 s, 99,999641 m, cero raycasts fallidos/descartes, deuda 2,44 ms, 204 B snapshot, paso manual/reanudación aprobados. Chromium con GPU simulada comprueba controles independientes, botón consolidado, cancelación incluso con cambio transitorio de visibilidad, restauración del límite y controles y descarga del informe; no certifica todo el flujo GPU/Worker de navegador real. La primera ejecución de Runtime Entry no leyó un pre plegado; se corrigió la lectura DOM a textContent, manteniendo la aserción original. Ver resultados finales de suites en continuidad.

No se migra Play normal a Worker, no se promete aceleración nueva ni certificación física/móvil. AGENTS.md protegido, sin dependencias externas, sin validation/.

Resultados finales de navegador: Runtime Entry, Assets Layout y Virtual Layout aprobados. Editor DOM no certificado en esta entrega: primera ejecución concurrente falló en `editor-dom.py:821` (registro de preview interactivo dentro de 300 ms); repetición aislada superó esa comprobación y falló en `editor-dom.py:1102` (persistencia de cámara en Empty.json después de rueda). No se modificaron esas pruebas ni los sistemas de previews/cámara. No se atribuye causalidad ni se descartan como falsas alarmas. La candidata queda disponible para evaluar la interfaz de pruebas, no como nuevo checkpoint estable. El flujo completo con GPU/Worker físicos en navegador permanece pendiente.
