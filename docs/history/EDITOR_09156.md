# 0.9.156 — Worker Presentation Pacing (candidata)

## Evidencia anterior y objetivo

ZIP .155 original SHA-256 `4d5d5ac705a04da8781e972c9811b55f8a13c65801a01afe3f14ecff4ea1c8b7`; 719 archivos, CRC correcto. Informe físico .155 SHA-256 `e9f51a32a524c4f8cf7ecf05ca57be7419ed9f0e4f55b7997f190a7a1ab70b8d`. Lenovo IdeaPad Pentium N5030 / UHD 605, RAM 4 GB. Informe completo `passed:true`, 24 subsecciones Worker directas aprobadas; 600/600 pasos durante bloqueo main de 10 s, dropped0. En ABBA de 139 Actantes, dos ventanas por modo, misma escena/viewport y calidad fija:

| Métrica | Main referencia de laboratorio | Worker .155 |
|---|---:|---:|
| Envíos/s | 56,675739 | 32,983098 |
| Pasos fijos/s | 59,669489 | 59,969268 |
| P95 intervalo ms | 25,3825 | 33,8050 |
| CPU submit P50 ms | 1,1725 | 1,0150 |
| Primer envío ms | 15,8800 | 185,2625 |
| GPU contabilizada B | 10.078.044 | 10.078.044 |

Déficit de Worker −41,80%; 66 envíos en cada ventana Worker, sin queueSkips ni droppedSimulationTime, intervalos P50 33,140/32,935 ms. En RTX .146 fue 59,71 vs 59,97 envíos/s; no es una comparación de hardware controlada. La aprobación del laboratorio no certifica rendimiento ni FPS de pantalla. El informe .155 no contiene los nuevos contadores: no se puede atribuir cuantitativamente su caída completa al defecto encontrado.

## Reproducción y solución

`tests/worker-pacing.test.js` ejecuta el `WorkerSceneSession` real con rAF y transporte simulados, reloj virtual en ms, cámara/renderer y admisión de GPU simulados. Dos segundos por escenario (120 oportunidades a 60 Hz), sin coste de render en el fixture. Antes: código de .155 sin modificación productiva, las tres pruebas nuevas fallaron por cadencia. Después: mismo fixture y expectativas, PASS.

| Latencia de intercambio virtual | .155 envíos/2 s | .156 envíos/2 s | Cambio |
|---|---:|---:|---:|
| 0 ms | 120 | 120 | 0% |
| 1 ms | 120 | 120 | 0% |
| 3 ms | 60 | 120 | +100% |
| 5 ms | 60 | 120 | +100% |
| 10 ms | 60 | 120 | +100% |
| 20 ms | 30 | 60 | +100% |
| Ciclo 0/1/3/5/10 ms | 73 | 120 | +64,38% |

La .155 rechazaba por pacing 60 de 120 callbacks con 3/5/10 ms. Con 20 ms, sólo 60 callbacks observados (el bucle esperó la resolución) y 30 rechazados por pacing. La .156 observa 120 callbacks, 60 ocupados, 0 rechazados por pacing y 60 envíos. Con jitter de la secuencia indicada, 47 skips de pacing antes y 0 después. Son envíos virtuales, no hardware. Prueba adicional: objetivos 30/60/120 y sin límite en pantallas virtuales de 60/120/144 Hz, sin deriva ni duplicar callbacks. Con GPU denegada los primeros 500 ms y ausencia de callbacks en 500 ms posteriores, 60 envíos, 30 polls, 90 intercambios, ningún catch-up. El fixture no simula coste de CPU ni throughput real de memoria.

`src/core/worker-scene-session.js`: sustituir pacing referido a `lastSubmit` por deadline de admisión basado en timestamp rAF, con tolerancia de fase equivalente a Clock (máximo 2 ms/15% del intervalo), avance por intervalos enteros sin recuperar imágenes pasadas, rebase al reanudar o cambiar FPS. `lastSubmit` conserva su significado anterior para tiempos de frame. Solicitar el siguiente rAF desde el callback y descartar callbacks con `inFlight` activo; no iniciar intercambio, no consumir input ni producir snapshot en ese caso. Continúa una sola petición, un buffer reutilizado y el mismo ciclo de polling para input/audio/topología cuando no se admite imagen. GPU conserva su límite, renderer, calidad y fences. No se añade otro Clock, Worker, planificador, buffer, fallback, dependencia ni modo de gameplay. `force` conserva la captura de estado para pausa/paso/edición; visibilidad, cancelación, inspección y lifecycle permanecen en la sesión.

## Telemetría ABBA en el único Unified Update

`src/core/simulation-worker-runtime.js` añade un escalar diagnóstico `packMs` al snapshot existente (validación, entrada, preparación de audio, poses/morph/matrices y trabajo de construcción hasta `capturedAt`; no mide structured clone ni restauración posterior de interpolación). `WorkerSceneSession.report()` acumula tiempos y contadores en memoria acotada O(1), sin arrays ni logs por frame. `editor/audits/worker-scene-audit.js` calcula diferencias de las mismas ventanas ABBA. El JSON conserva campos anteriores y añade `rafCallbacks`, `pacingSkips`, `presentationSkips` y, sólo para Worker, `workerPipeline`:

- `busyCallbacks`: rAF observados con operación en vuelo (incluye inspección y registro de prefab si coinciden), no todos son oportunidades de presentación elegibles a FPS menor que refresco. Un callback que el navegador no entrega por bloqueo de main no se cuenta; no inferir scanout.
- `snapshots`, `polls`: capturas/polls completados. En bordes de ventana pueden no coincidir exactamente con callbacks que iniciaron la operación.
- `snapshotRoundTripMeanMs`, `pollRoundTripMeanMs`: inicio de exchange a recepción, incluye colas de ambos hilos, controles, respuesta/transport, no es sólo tiempo de bus.
- `snapshotPackMeanMs`: tiempo de construcción en Worker, como se definió arriba.
- `snapshotReceiveAgeMeanMs`: desde `capturedAt` hasta recepción main, incluye metadata, transporte y scheduling. No es latencia de input ni edad de la física.
- `snapshotReconcileApplyMeanMs`: recepción a aplicación/interpolación del snapshot, incluye reconciliación y audio. Se divide por publicaciones; no mide render.
- `snapshotSubmitAgeMeanMs`: desde `capturedAt` hasta que retorna la ruta de envío gráfica con serial cambiado, incluye main/reconciliación/streaming/encode, no fence ni scanout.

Los promedios sin muestras son `null`. Los campos de edad usan origen temporal de cada contexto y clamp conservador a cero. La instrumentación tiene coste de llamadas a reloj y un escalar por snapshot; no se ha medido su impacto en Lenovo. Los contadores de admisión, callback ocupado y recepción describen etapas diferentes; no sumarlos como una partición de frames reales sin considerar la ventana, ocultación y FPS objetivo. No se añade otro laboratorio ni archivo JSON de ejecución.

## Validación y límites

- Base .155: `npm test` 1.011/1.011. Nuevo fixture: 0/3 antes por cadencia; 3/3 después. La comparación ABBA existente en `tests/engine-lifecycle.test.js` comprueba los nuevos campos con Worker de Node real y GPU simulada; mantiene la comparación funcional y no cambia las tolerancias. En la primera regresión .156 se observaron 11 envíos por ventana Worker de ~180 ms (60,03/60,89 envíos/s), sin dropped ni skips GPU. Ventanas cortas y rAF simulado, no prueba de mejora física. No comparar contra la Lenovo.
- `npm test`: 1.014/1.014 tanto en la primera regresión .156 como en la repetición final tras consolidar la lectura temporal del productor. `npm run check`: 303 JS en ambas ejecuciones. Chromium `python tests/runtime-entry.py`: PASS, módulos reales, input multitouch emulado, laboratorio consolidado y descarga/cancelación con GPU simulada, controles CPU e Inspector/Play con doble de sesión. No es una ejecución del Worker con WebGPU físico.
- Se intentó abrir el laboratorio completo por HTTP local en Chromium headless con SwiftShader; el navegador bloqueó la navegación con `ERR_BLOCKED_BY_ADMINISTRATOR` antes de consultar el adaptador. No hubo ejecución del laboratorio GPU por software, no se eludió el bloqueo. No se ejecutó la suite DOM larga de editor por no cambiar UI. Pendiente informe físico completo .156 en Lenovo y después, si es posible, RTX; pendientes audio audible, estabilidad prolongada, certificación móvil y otras puertas del roadmap.

## Integridad y alcance

`AGENTS.md` exclusivamente del operador, SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`. `src/core/clock.js` SHA-256 `476d8d32dcdc2b33af13d8c3b933a42fd5b0ef4fa60b0a21a984d18b582862c3`. Ambos conservados byte por byte. No se cambió el consumidor de GPU, shaders, política de calidad, formato authored, identidad, streaming, input/audio o editor (salvo versiones visibles y diagnóstico ABBA). Nuevas pruebas reproducibles, actualización de versión/documentación; sin dependencias ni `validation/`. El núcleo total pasa de 1.051.214 a 1.053.239 B (+2.025 B, +0,19%) en los dos módulos de sesión/runtime; el incremento incluye contadores de diagnóstico. Sin archivos eliminados; 719→722 archivos (dos documentos y una prueba).
