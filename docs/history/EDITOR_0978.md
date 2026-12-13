# 0.9.78 — Persistent Viewport Camera

## Base y contrato

Base 0.9.77 ZIP SHA-256 `a0ebd69846e8d11b6a0d6a0123d12be9b58a5882d15c1a1a3e5819e09d5d5eab`. Auditoría GPU física 0.9.77 del operador: `passed:true`, `validationError:null`, 799858 triángulos, 23 draw calls, CPU 0,44 ms, GPU instrumentada 1,048576 ms, frame 16,655 ms, viewport 1061×470. Heap antes/después 28891115/41869454 B; GPU contabilizada 40062968/35859148 B. Muestras no controladas, sin inferencia de fuga, mejora de FPS ni memoria física.

`editorViewport: {position:[x,y,z], rotation:[rx,ry,rz]}` es metadata opcional de escena v1/v2; posición en metros y rotación Euler XYZ en radianes, LH. Se valida con la misma función de vectores y esquema en codec y servicio. El motor runtime acepta e ignora metadata; no crea actante ni cámara extra. No se agrega a prefabs, checkpoints, capturas de historial, ni LocalStorage. Las escenas anteriores sin campo abren la vista predeterminada; una nueva escena incluye la vista inicial. Versiones anteriores del codec que rechazan campos desconocidos no pueden cargar automáticamente documentos con la nueva propiedad; no se cambia el número de formato. No hay migración masiva ni escritura por frame.

El editor guarda al terminar navegación RMB (incluidos cancelación/pérdida de foco) y tras 250 ms de inactividad de rueda/encuadre/reset. Guarda la pose junto al autoguardado/guardado explícito existente. No restaura la vista al deshacer/rehacer o al pasar por Play/Stop; sí al abrir una escena/proyecto o importar explícitamente un documento de escena. Antes de cambiar de escena, el guardado completo existente incluye la última pose. La vista de cámara del juego y la preview no sustituyen el transform de la cámara de autoría. Una salida abrupta o cierre forzado antes de completar la escritura puede perder la última navegación; se conserva el aviso de escrituras pendientes del navegador.

`ProjectSession.save` y el endpoint `sceneSave` existentes admiten una solicitud sólo de metadata sin documento. En la misma cola FIFO y con los mismos permisos y límites, el servicio lee el JSON de esa escena, valida la pose, modifica la propiedad y escribe atómicamente. Conserva entidades, GUID, cursor y receta derivada de assets; no consulta `.mat` ni reconstruye recursos sólo para mover cámara. La escritura completa conserva la receta y el contrato previo de autoridad `.mat`. No se crea endpoint separado, dependencia, nuevo manager, almacenamiento paralelo o temporizador por frame. Si falla una escritura sólo de vista se informa y no se considera persistida; no puede limpiar el indicador de cambios authored sin guardar. Un guardado posterior completo incluye la pose actual.

## Comparación de estrategias

`node tests/editor-viewport-benchmark.js`: Node 22.16.0, 3 calentamientos y 10 muestras por estrategia, orden alternado. World/codec reales, HTTP loopback, servicio y disco del entorno, sin GPU ni DOM. Escena plana sintética sin assets importados. Se verifica identidad de todos los datos resultantes. Es comparación de estrategias en 0.9.78, no A/B entre versiones (0.9.77 carece de persistencia de cámara). Carga concurrente de pruebas: latencias absolutas sujetas a ruido. P95 de 100 actantes empeoró; el cuerpo de la solicitud disminuye estructuralmente. El servicio todavía parsea y reescribe el JSON completo de manera atómica, no es I/O constante.

| Actantes | P50 completa / metadata (ms) | P95 completa / metadata (ms) | Cuerpo HTTP mediano completa / metadata (B) |
|---:|---:|---:|---:|
|100|4.899 / 4.525|15.029 / 18.124|30119 / 172|
|1000|15.942 / 8.672|32.653 / 16.380|300120 / 173|
|5000|102.041 / 53.214|146.041 / 80.203|1504120 / 173|
|10000|125.905 / 47.330|183.381 / 77.436|3009121 / 174|

La comparación no mide FPS, uso global de RAM, GPU ni escenas con todos los tipos de assets.

## Pruebas

Pruebas nuevas Node: metadata v1/v2 válida/inválida, ausencia de cámara runtime y capturas limpias, FIFO HTTP de escritura completa y de vista, escenas independientes, rechazo sin modificar disco y preservación del estado authored no guardado. Chromium: navegación real en DOM, 20 eventos de rueda agrupados, no escritura en mitad del gesto, no historial, restauración tras reinicio/reset, cambio de escena e independencia. Primera ejecución focalizada falló al restaurar el fetch instrumentado en la prueba (Playwright ejecutaba la función fetch devuelta sin argumentos); corregido para no devolverla y reejecutado con código 0. No se deshabilitaron comprobaciones.

## Medición sostenida del historial

`XE_HISTORY_STRESS=1 XE_HISTORY_STRESS_CYCLES=12 python tests/editor-dom.py` amplía el ensayo de 48 a 144 operaciones (48 ediciones, 48 Undo, 48 Redo) después de saturar historial. Las dos ejecuciones completaron esos ciclos con los mismos contadores (22 entidades y GUID, 3 mallas, 3 materiales, 0 skins). Muestras del heap en bytes tras GC explícito CDP, sólo de prueba:

- Primera: 4987076, 5049956, 5027384, 4964220, 5453612, 5013000, 5443876, 5054760, 5063404, 5471340, 5476464, 5075540, 5924948 B.
- Segunda: 5254648, 5025904, 4988060, 4989772, 5448964, 5008076, 4999412, 5906544, 5074272, 5045564, 5483452, 5085020, 5119124 B.

No se concluye ausencia de fugas ni mejora universal; fixture pequeño con GPU simulada, no prueba de memoria física total. Primera regresión completa falló después de los 144 pasos: la espera nueva para comprobar el guardado de vista de la escena vacía coincidió con una preview en curso (2 materiales/20 bytes de textura en vez de 1/0). Se mantuvo la comprobación original de residencia antes de esa espera adicional, sin cambiar sus valores esperados. Segunda regresión completa, incluido aislamiento de vistas, terminó con código 0.

## Resultado final

- 876/876 tests Node; 265 archivos JS pasan sintaxis.
- Chromium DOM completo con 144 operaciones de historial, Assets Layout y Virtual Layout: código 0. GPU simulada; validación física de 0.9.78 pendiente.
- Sin nuevas dependencias, cambios de shaders, gestores ni cachés paralelos. Cambios de núcleo acotados a validación de metadata en `src/core/scene.js`.
- AGENTS.md íntegro SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`.
- Próximo: cuantificar fuentes CPU recuperables por tipo de recurso, memoria retenida en escenas grandes y ciclos de carga/liberación; consolidación de UI y fases autorizadas del backlog.
