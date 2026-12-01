# 0.9.112 — Asynchronous Frame Pipeline (candidata)

Base funcional 0.9.111. Autorización del operador para investigar e integrar simulación en hilo separado, sin sustituir prematuramente el flujo de autoría existente. AGENTS.md protegido; sin dependencias nuevas.

## Núcleo y contrato temporal

- `stepSimulation` comparte la fase fija entre Engine y el Worker. `onUpdate()` continúa siendo el único callback periódico público; `this.dt`, `this.actant` y `updateHz` conservan su contrato.
- Avance de animación en simulación antes de física, con pose inicial preparada. Las consultas de un script observan el último estado completo; las órdenes afectan al paso siguiente en el orden definido. Los vínculos usados por gameplay no dependen de un frame gráfico. Las poses exclusivamente visuales se evalúan bajo demanda, reutilizando el sistema de animación existente.
- Se extiende la interpolación TRS existente a `moveAt`, `rotateAt`, `scaleAt`. Los setters absolutos invalidan muestras correspondientes. Estado autoritativo y presentación separados; sin extrapolación. La primera muestra y un intervalo de script lento pueden implicar latencia visual (hasta aproximadamente 200 ms a 5 Hz). No equivale a interpolación de cualquier escritura arbitraria ni de todas las poses de esqueletos.
- Un Clock por simulación. El Engine normal usa tiempo de presentación coherente con pasos completados y conserva tiempo de pared no escalado. Puede omitir presentaciones durante recuperación y limita a dos los envíos gráficos regulares pendientes cuando hay fences WebGPU. No espera a la GPU para continuar. Preview, render directo y paso manual mantienen contratos propios, no sujetos a ese límite regular. No se generan ráfagas para recuperar frames perdidos.
- El flujo habitual del editor y juego exportado sigue ejecutando simulación en el hilo principal. Un bloqueo real de ese hilo todavía impide que simule; la deuda y pasos se mantienen acotados. No se garantiza tiempo real si la CPU no puede sostener la simulación.

## Worker experimental

`SimulationWorker` comparte núcleo de simulación mediante un módulo de confianza `configureSimulation(engine)`. El Worker es propietario del Clock y del estado simulado; el laboratorio usa un mundo espejo de presentación, sin otra simulación activa. Solicitudes de snapshot bajo demanda, una pendiente como máximo, buffer transferible reutilizado (17 floats por Actant seleccionado); pausa, reanudación y disposición. No es una sandbox. El bootstrap headless ofrece un subconjunto de la API; no migra de forma automática escenas, scripts, audio, recursos GPU ni editor. No se habilita por defecto en Play o exportación.

Ayuda > Laboratorio Unified Update: controles de FPS y Hz independientes, objetos decorativos de tasa, auditoría CPU, enlace a Laboratorio multihilo experimental. Este último comienza pausado, permite iniciar, pausar, bloquear el hilo gráfico durante 1/5/10 s y limitar FPS. Recargar para repetir el recorrido de 100 m. La prueba de bloqueo arranca si está pausado. Consola: `Unified Update CPU JSON` y `Async Pipeline JSON`.

## Evidencia de regresión

- Base: 934/934 Node. Candidata: 937/937 Node, 285 controles de sintaxis. Después del ajuste final de arranque pausado del Worker se comprobaron sintaxis de los módulos modificados y el probe real.
- Chromium con GPU simulada: Assets Layout, Virtual Layout, Runtime Entry, Editor DOM aprobados. Editor DOM falló una primera vez en la comprobación de persistencia de cámara (wheel/autosave); repetición aislada sin cambiar la prueba aprobada. Causa no establecida.
- 16 combinaciones de frecuencia de scripts/renderizado. Estrés CPU con timestamps sintéticos, 10 s, render a 240/20/1/0,1 FPS: 600 pasos, 99,9996 m, cero raycasts fallidos contra espada (0.9.111: 595 fallidos a 0,1 FPS). No hay GPU real en esta prueba.
- Decoración 5 Hz a 120 FPS, 2 s: 230 intervalos sin cambio de rotación en base frente a 23 en candidata (arranque), sin cambiar estado autoritativo.
- `node tests/async-worker-probe.mjs` usa Worker real Node y protocolo productivo: bloqueo 10000,188 ms, 600 pasos durante bloqueo, 99,999641 m, llegada simulada 10 s, 0 tiempo descartado, 0 raycasts fallidos, 204 bytes de snapshot para tres Actants; pausa/reanudación y rechazo de segunda solicitud pendiente correctos. Chromium local impide cargar páginas HTTP/crear Workers en este entorno; Worker de navegador y GPU física pendientes.

## Rendimiento A/B

`node tests/animation-pipeline-benchmark.mjs RUTA_09111 RUTA_09112`: tiempo CPU total de animación en un segundo sintético, no tiempo por frame, cuatro iteraciones medidas alternando versiones, sin GPU. 100 animadores visuales: 30 FPS 13,43→11,98 ms; 60 FPS 15,92→14,53; 120 FPS 18,01→14,67. 1000 animadores: 30 FPS 31,08→41,05 ms (+32,1%); 60 FPS 68,68→67,98 (-1,0%); 120 FPS 224,45→146,79 (-34,6%). No se oculta la regresión en la carga densa a 30 FPS: el avance lógico independiente añade trabajo respecto de un sistema que avanzaba sólo al presentar. Optimización y medición física pendientes. En prueba física A/B, estados idénticos; p50 50/200/1000 cuerpos 2,356→2,377 / 6,564→6,477 / 30,999→31,036 ms; raycast 5000 cuerpos 3,706→4,027 ms. No es certificación de mejora universal.

## Gates abiertos

Validar el Worker HTTP y WebGPU real, CPU/GPU saturadas independientemente, memoria/energía en móviles, regresión de autoría bajo carga, plataformas móviles, eventos de animación, ragdolls, cámaras que intervienen en gameplay, casos de colisiones/pose dependientes, interpolación esquelética y dependencia entre sistemas especializados. No se afirma que todos los casos de gameplay ni la migración multihilo del editor estén resueltos. No activar el Worker como backend general sin paridad funcional y datos de rendimiento. Mantener versión candidata; no declarar 1.0 estable.
