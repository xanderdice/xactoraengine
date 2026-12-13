# 0.9.116 — Fixed Gameplay Camera

## Base y autorización

El operador confirmó 0.9.115 con Unified Update completo aprobado (16 combinaciones CPU, estrés, 600/600 pasos durante bloqueo real de 10 s, llegada 10 s, 99,999641 m, cero descartes y raycasts fallidos; GPU 59,926–59,998 envíos/s, P99 máximo 17,365 ms, sin queue/recovery/pacing skips). La vista Worker experimental dio RTT de snapshot 1,185 ms, snapshot 204 B. Auditoría general PASS, ~799.078 triángulos enviados, 23 draw calls, CPU submit 0,59 ms, GPU instrumentada 5,308416 ms, sin error de validación; muestra puntual 33,625 ms no certifica 30 FPS sostenidos. Cola 2/4 equivalente en esa carga. El operador autorizó ejecutar la corrección propuesta en 0.9.115 si la evidencia era suficiente. No se cambia Clock, límites de cola, protocolo Worker, formatos de escena, dependencias ni UI de autoría.

## Contrato causal y alcance

- `stepSimulation` publica cámara activa después de scripts, animación y física; física y scripts leen la vista de simulación anterior completa. Se evita un ciclo personaje→cámara→personaje dentro del mismo paso. La orientación nueva puede influir en el movimiento del paso siguiente (latencia causal nominal de un paso a 60 Hz). Los deltas del navegador se consumen una vez por paso fijo interactivo; no en render ni en inicialización. No constituye replay determinista de timestamps de eventos arbitrarios ni mide latencia física input-to-display. La captura de input se mantiene perezosa; los listeners de cámara interactiva se preparan al arrancar.
- El reloj fijo rige el controlador de gameplay, incluida velocidad de vuelo y recuperación de colisión; `timeScale=0` lo congela. Es una decisión explícita de autoridad temporal (antes se usaba delta de presentación sin escalar). Pausa/Step/Stop conservan el reloj y el controlador, sin consumir input en fotogramas puramente visuales. Navegación de autoría independiente del Camera Controller del juego.
- `cameraRelativeMove` obtiene matriz/objetivo autoritativos incluso si se invoca durante una presentación. Origen flotante de gameplay toma posición autoritativa y se actualiza desde la fase fija; la navegación de autoría conserva actualización de origen de presentación. Callbacks internos `frameSystems` que escriban directamente estado de gameplay siguen fuera del contrato; no se promete independencia de código que explícitamente escribe por frame.
- Con `interpolatePhysics:true`, vuelo utiliza la captura TRS/SLERP existente (sin duplicar registros físicos ni reloj). Si existe objetivo authored inicial sin `viewDelta`, la primera transición no interpola una orientación TRS que no corresponda a la vista. Seguimiento explícito/legacy de target o padre interpolado usa el mismo `updateCameraController` en modo visual: pose local temporal y objetivo sólo del epoch, no escribe Transform, target authored, `viewDelta`, `controlState`, ni consume input. Colisión visual puede retraer ante obstáculo sin adelantar recuperación autoritativa, con consultas de geometría autoritativa. No promete continuidad general de la trayectoria de cámara ni ausencia de toda penetración inicial. En Step manual no interpolar. Se reutiliza la jerarquía de matrices de `PhysicsPresentation`, sin segundo ECS/controlador. Con interpolación deshabilitada se presenta estado fijo, sin suavizado adicional; editor y export actuales solicitan interpolación. No se promete interpolación de todos los estados internos de look/orbit ni latencia idéntica a la presentación variable anterior a refrescos altos.
- Worker fixture sigue headless con cámara nula; se reutiliza `stepSimulation`. No se añaden input remoto, recursos, pose visual, snapshots de cámara ni soporte de proyectos reales. P1 cámara→gameplay resuelto para escenarios probados; P1 restante/P2–P6 abiertos.

## Reproducción y pruebas

La reproducción 0.9.115 se describe en EDITOR_09115.md. Mismo script rota target 90°/s, jugador 2 m/s, Character Controller relativo a cámara, sin gravedad, cámara firstPerson, 60 pasos, interpolación habilitada. Antes vs después (X,Z en m):

| FPS | 0.9.115 | 0.9.116 |
|---:|---|---|
| 60 | 1,223178; 1,322295 | 1,256500; 1,289834 |
| 20 | 1,190162; 1,354170 | 1,256500; 1,289834 |
| 1 | 0; 1,999999 | 1,256500; 1,289834 |
| 0,1 | 0; 1,999999 | 1,256500; 1,289834 |

Se preservan las 16 combinaciones de scripts/física/espada y 4 estrés. La aserción de coherencia de la vista compara el objetivo realmente usado por Renderer (`cameraViewTarget`) en vez de asumir que `viewDelta` autoritativo representa el render interpolado; se conserva tolerancia 1e-5 y se añade aserción de que la presentación no modifica la autoridad. Nueva `cpu.camera` ejecuta 70 combinaciones: 7 modos (firstPerson, thirdPerson, orbit, topDown, lookAt, freeFly, wasdFly), 2 estados de interpolación y 5 caps (60,20,1,0,1,120 FPS), 60 pasos con movimiento y rotación del objetivo, input sintético idéntico y delta de mouse en paso 15. Comparación de cada posición/matriz/objetivo autoritativo contra misma referencia, máximo error cero observado, 60 lecturas en modos interactivos y 0 en no interactivos. El fixture de paridad prueba proyección matemática, no prioridad real de input de cámara de vuelo sobre jugador; las pruebas Input existentes conservan esa cobertura. Test de `Engine.start` con 600 pasos, render admitido vs totalmente rechazado, mismas matrices/posición y lecturas, sin descarte. Tests de cámara con target interpolado y colisión, vuelo/TRS, teletransporte, estado e input no mutados. No añadir laboratorios: CPU-only o completo descargan el mismo informe, resumen `cameraScenarios` y `camera`.

## Coste y memoria (diagnóstico local, no GPU física)

A/B Node 22.16.0, timestamps sintéticos a 120 callbacks/s durante 10 s simulados, 600 pasos, 3 calentamientos y mediana de 9 ensayos por combinación. Misma escena de reproducción anterior, variante thirdPerson collision con 30 colliders estáticos (.4 m de semiextensión, distribución en cuadrícula de 3 m); los costes incluyen paso fijo, scripts, animación, física, cámara y preparación de presentación CPU sin renderer/streaming/audio. Procesos separados y secuenciales; variabilidad y orden/JIT limitan inferencias. No medir energía ni latencia física. Las posiciones nuevas son exactamente iguales entre cuatro caps dentro de cada variante. La cámara correcta cuesta más que omitir actualizaciones de gameplay cuando no se dibuja. La reevaluación visual de seguimiento puede aumentar el coste, especialmente con colisión.

| Modo | FPS | 0.9.115 ms/10 s | 0.9.116 ms/10 s | Cambio |
|---|---:|---:|---:|---:|
| firstPerson | 60 | 13,045 | 21,287 | +63,2% |
| firstPerson | 20 | 10,053 | 10,082 | +0,3% |
| firstPerson | 1 | 5,353 | 12,967 | +142,2% |
| firstPerson | 0,1 | 4,655 | 9,071 | +94,9% |
| thirdPerson con colisión | 60 | 21,283 | 35,079 | +64,8% |
| thirdPerson con colisión | 20 | 9,898 | 19,014 | +92,1% |
| thirdPerson con colisión | 1 | 6,056 | 16,062 | +165,3% |
| thirdPerson con colisión | 0,1 | 6,842 | 14,484 | +111,7% |

A 60 FPS, diferencia absoluta acumulada de 8,242/13,796 ms por 10 s simulados, aproximadamente 0,0137/0,0230 ms por paso de 600. No extrapolar a escenas grandes, hardware móvil o FPS físicos. No bajar precisión de cámara para ganar benchmark. Las muestras se tomaron antes de dos guardas finales (cámara nula y primera transición authored de vuelo), que no afectan a las variantes medidas.

Heap operador 0.9.115: 99.195.924 B (~94,60 MiB) puntuales, vs 25.664.001 B (~24,48 MiB) previos; GPU rastreada 39.986.576 B (~38,13 MiB) estable. No es prueba de fuga. Diagnóstico Node: repetir 15 veces `auditUnifiedUpdate()` en cada versión, GC explícita sólo en proceso de diagnóstico (`node --expose-gc`), muestrear `process.memoryUsage().heapUsed` antes/después de auditoría y GC. En 0.9.115 después de auditoría 10,77–16,62 MiB, después de GC últimas 5 muestras 6,47–6,56 MiB; en 0.9.116 (70 escenarios adicionales) 12,17–25,69 MiB, después de GC últimas 5 muestras 6,68–6,94 MiB. No se observa crecimiento sostenido en últimas muestras del fixture CPU; no reproduce heap completo de Chromium/editor/WebGPU ni exonera fugas de sesión. El reporte de auditoría se descarta entre iteraciones; no forzar GC en producto. No cambiar política de memoria sin evidencia de retención real. Si se repite heap elevado, comparar misma sesión antes/después de auditoría y en reposo, no mezclar tamaño total del heap, GPU contabilizada ni RAM física.

## Validación final

947/947 Node, 288 archivos JS comprobados, cero fallos/omitidas. Cuatro suites Chromium aprobadas durante la candidata (Editor DOM, Assets Layout, Virtual Layout, Runtime Entry), GPU simulada; Runtime Entry repetida en árbol final tras guardas menores y ampliación de aserciones Node. No se reejecutaron las tres suites de autoría tras esas guardas de cámara de gameplay. Worker real Node `--unified` final PASS: bloqueo 10000,030456 ms, 600 pasos, 10,000 s simulados, llegada 10,000 s, 0 rayMisses/descartes, deuda 1,016188 ms, 204 B, paso manual y reanudación aprobados. La evidencia de navegador físico de 0.9.115 se conserva; la nueva versión requiere validar fluidez de cámara en hardware real, no declarar paridad general de proyectos Worker. AGENTS byte por byte intacto, SHA-256 verificado; sin dependencias ni validation/.
