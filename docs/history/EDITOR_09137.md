# 0.9.137 — Resident Rigid Visual Topology (candidata)

Base .136: el operador aporta informe completo con resultado global `passed:true`, 599 pasos durante bloqueo de 10 s, 600 totales, cero descarte y cero skips de GPU. La consola termina en audioRuntime, antes de topology; no se certifican individualmente sus campos físicos truncados.

## Contrato

Se amplía únicamente `dynamicTopology:true` para escenas authored rígidas sin GLB nativo. Los scripts pueden crear Actantes gráficos reutilizando las referencias mesh/material de componentes render authored iniciales. El Worker posee referencias lógicas inmutables por identidad/rol; no recibe geometría ni objetos GPU. El consumidor resuelve los objetos originales ya residentes. No hay una API o almacén de recursos alternativo. El codec y las operaciones normales de componentes conservan sus contratos. Ejemplo: `const {mesh,material}=source.getComponent('render'); target.addComponent('render',{mesh,material});`. Cambios de datos mediante updateComponent o world.touch(); altas, bajas y activación mediante operaciones existentes. No se cubren mutaciones directas sin invalidación.

Revisión estructural incluye descriptores render cuando cambian; validación previa de roster, rol, identidad y residencia. Un espejo sólo recibe matrices de su layout correspondiente; quitar render sin destruir Actante conserva su identidad. Se mantienen protección de GUID retirados dentro de sesión (100.000 acumulados y 10.000 activos), no se redefine identidad authored/Undo ni se promete persistencia global. El crecimiento de lotes durante presentación usa la misma retirada diferida de .136: agrupar liberaciones efectivas, mantener bytes contabilizados y esperar asíncronamente GPUQueue.onSubmittedWorkDone antes de destruir buffers retirados. No significa scanout ni bloqueo de simulación. Se agrega revisión genérica de datos de componentes a World para no recapturar descriptores ante cambios de jerarquía/activación sin datos modificados.

Archivos de núcleo: world.js, scene.js, simulation-worker-runtime.js, worker-scene-session.js. Sin módulos productivos nuevos, Clock/AGENTS intactos. Play/export reutilizan automáticamente el contrato ya seleccionado para Worker rígido; no se cambia predeterminado main ni el layout fijo GLB.

## Evidencia

- Node real Worker, Renderer real con GPU simulada: nueva prueba `workerScene.visualTopology` compara mismo script main/Worker, 5 pasos, 4 revisiones estructurales, 5 polls sin imagen, 28 estados de render, error cero, capacidad 4→8, 488 B pendientes de fence, 6 buffers retenidos observados en mock, 3 espejos retirados, identidad conservada al quitar/reponer render, assets compartidos, Clock local intacto, liberación final. Layout JSON equivalente 3.531 B acumulados; snapshot final 544 B. No es medición de bytes de transporte reales.
- Pruebas de layout inválido (asset desconocido/rol incorrecto) y referencia lógica falsificada: rechazo antes de aplicar roster, sin replay ni publicación parcial. Durante desarrollo se detectó requisito de fence en primera imagen sin lotes y mock de writeBuffer incompleto; corregidos sin debilitar aserciones anteriores.
- 99/99 focalizadas; npm test 995/995; npm run check 299 JS. Runtime Entry Chromium: mismo módulo/clase, loader, input táctil, controles y descarga del informe PASS (GPU simulada o sin render). No se repitió la suite DOM completa ni GPU física.

### Coste aislado de transporte

Node Worker, 520 Actantes, 100 intercambios calentamiento, 300 pasos/capturas, tres ejecuciones intercaladas por variante/versión (ABBAAB); medianas entre ejecuciones, ms. Churn = cambio de activación de un Actante por paso, no altas/bajas gráficas masivas. Snapshot 35.360 B en ambas. Primera implementación recapturaba descriptores innecesariamente y fue optimizada antes de entregar.

| Escenario | Métrica | .136 | .137 | Diferencia |
|---|---|---:|---:|---:|
| Estable | Round trip P50 | 0,189814 | 0,195755 | +3,13% |
| Estable | Round trip P95 | 0,516494 | 0,506353 | -1,96% |
| Estable | 300 intercambios | 71,898096 | 83,471907 | +16,10% |
| Churn | Round trip P50 | 0,518014 | 0,512389 | -1,09% |
| Churn | Round trip P95 | 1,170382 | 1,470956 | +25,68% |
| Churn | 300 intercambios | 183,010519 | 195,288234 | +6,71% |

Dispersión considerable; no afirmar mejora causal ni rendimiento físico. Falta medir churn visual real, juego main/Worker controlado, móvil, energía y memoria sostenida.

## Aceptación y límites

Ayuda > Laboratorio Unified Update > Ejecutar todas las pruebas > Descargar informe JSON: sección `workerScene.visualTopology`, incluyendo validationError y fence física. No otra UI. No se solicita repetir .136 aparte. Preferir adjuntar JSON a consola truncada. Pendiente creación de mallas/materiales no residentes, prefabs/GLB dinámicos, altas/cambios estructurales de luz/cámara/audio, streaming, Inspector, imports/API general, audio audible y selección adaptativa. No declarar producción universal ni retirar main/GLB fijo. No reactivar standby.
