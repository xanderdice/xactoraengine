# 0.9.136 — Dynamic Identities & GPU Retirement

Base .135 SHA-256 `6aed122190d6a74937792009f62ed24e0fb453d7827032cd37abbbfd8215f77e`. Operador reporta PASS global .135 (consola truncada al final), reparent 6 cortes/6 polls, 61 capturas, errores de matrices y audio cero, render validación nula, 599 pasos durante bloqueo 10 s y 600 totales, cero descartes. Autoriza protocolo estructural y exige no reutilizar GUID destruido y liberar instancias GPU únicamente tras terminar trabajo de la cola que las usa.

## Implementación

- `World` autoritativo de Worker reserva todos los GUID emitidos hasta el cierre, incluidos los que no llegaron a publicarse. Rechaza identidad explícita repetida y evita colisión de GUID generados. Presupuesto acumulado 100.000 identidades incluida World.root; activo authored máximo 10.000, límite de profundidad 64. No se recicla al agotar. El consumidor conserva su historial de GUID observados y rechaza duplicados/reapariciones. Esta garantía es por sesión Worker; la restauración de identidad authored en main/editor/Undo y nuevas sesiones no cambia. No hay registro global persistente entre proyectos.
- `dynamicTopology:true` admite escena authored v2 rígida sin modelos nativos: alta lógica, destrucción de actores existentes incluidos render/audio, reparentado interno, alta/baja/reemplazo de npc/collider/rigidbody/character y scripts por ScriptSystem.add. Actor nuevo debe estar bajo escena gestionada al terminar fase fija. Se usa World y codec/validadores existentes; no se inventa renderer headless. Root/escena/origen, alta visual/nativa/audio, componentes visuales y cambios estructurales anteriores a bind inicial no admitidos. Las rutas fijas GLB conservan guard. Worker empaquetado elegido explícitamente activa dinámica sólo en escenas sin modelos nativos; main sigue predeterminado.
- Publica `topologyRevision` y roster completo sólo al variar identidades, incluso poll sin gráfico; coalescer revisiones no autoriza reciclar GUID. El consumidor valida revisión, identidades únicas, root, límite, tamaño y matrices pertinentes antes de cambiar el layout. Actualiza slots de supervivientes y retira espejos muertos. La proyección no crea espejos de nuevos actores lógicos. El productor resetea interpolación ante corte estructural, invalida audio y ejecuta lifecycle mediante los sistemas existentes. No mueve autoridad al main, ni añade timers/Clock/ECS. Una solicitud en vuelo, un propietario del intercambio: no consumir respuestas de layout fuera de la sesión si se usa su pump.
- `Resources.deferReleases` agrupa liberaciones síncronas del `renderer.rebuild` que retira instancias. Desaparición inmediata de membresías y audio al reconciliar; no hay espera GPU en simulación ni captura ordinaria. Sólo se retiran físicamente buffers liberados tras `queue.onSubmittedWorkDone` (trabajo encolado, no presentación de pantalla); los compartidos sobreviven. Reuso de lote superviviente mantiene buffers y orden de escrituras GPU. Una fence por lote de retiro, ninguna adicional por polling ordinario. Contabilidad incluye memoria pendiente `retiringBytes`/`gpuTrackedRetiringBytes` dentro de bytes totales. Rechazo de fence informa fallo y mantiene recursos hasta teardown terminal. Cierre normal y close después de abort esperan las retiradas antes de que el dueño del paquete libere recursos. La GPU real se debe confirmar en el laboratorio; no se promete certificación general de otras rutas de destrucción de recursos ni de teardown terminal.

## Evidencia local

- Node Worker real: crea primer actor lógico y collider/script, elimina collider y un actor de render/audio, destruye primero y crea segundo con GUID nuevo, cambia componente lógico. 4 pasos, 3 revisiones de roster, 3 polls sin imagen, 1 espejo retirado, snapshot final 612 B. Se comprueba rechazo de layout repetido/duplicado/inválido y de reutilización de GUID tanto en World como consumidor; una prueba específica incluye identidad creada y destruida sin publicar. Lifecycle onDestroy ejecutado. GPU simulada retenida intencionalmente: buffer permanece vivo y contabilizado hasta completar fence, ninguna segunda destrucción, assets compartidos intactos. Renderer real con dispositivo simulado verifica instancia/índices visibles/indirect args y preservación de batch superviviente. También se prueba fence rechazada y cierre tras aborto con fence retenida. No se modifica ninguna aserción original.
- `workerScene.topology` incorporado al laboratorio único: escenario anterior con renderer de navegador, comprobación síncrona de recursos pendientes antes de resolver fence, espera y valida liberación, error scope WebGPU. Prueba de la misma función con Worker Node real + renderer simulado: 4 pasos, 3 polls sin gráfica, 0 envíos durante rechazo, 3 buffers, 96 B simulados pendientes, 612 B snapshot, Clock local intacto. La auditoría WebGPU física aún no se ejecutó en este entorno.
- Regresión 992/992 Node, sintaxis 299/299, entrada/touch/controles/cancelación/descarga JSON Chromium PASS con GPU simulada o sin GPU. No sonido audible, suite DOM/layout completa ni certificación física/móvil.
- Benchmark aislado Worker Node real, 3 ejecuciones intercaladas por opción, misma escena sin cambios de cardinalidad, 100 pasos calentamiento, 300 pasos+capturas, 600 polls y 600 capturas. Medianas de ejecución:

| Métrica | .135 fijo | .136 fijo | .136 dinámico |
|---|---:|---:|---:|
| 300 pasos + capturas (ms) | 58,7196 | 70,9715 | 57,9229 |
| Poll P50 (ms) | 0,038986 | 0,039908 | 0,039344 |
| Poll P95 (ms) | 0,099423 | 0,099149 | 0,089610 |
| Captura P50 (ms) | 0,048863 | 0,046962 | 0,048097 |
| Captura P95 (ms) | 0,122382 | 0,106036 | 0,112305 |
| Buffer gráfico (bytes) | 544 | 544 | 544 |

La ruta fija muestra +20,87% en round-trip de 300 pasos, dinámica -1,36%; variabilidad (incluidos extremos de latencia) impide atribución causal. No se mide FPS, tráfico total de structured clone, energía, GPU física ni coste de churn masivo. Roster sólo ante cambios; el registro de identidades y validación estructural son costes nuevos, acotados. No inferir aceleración general ni certificación móvil.

## Pendientes

Altas visuales de recursos residentes y componentes render/audio/cámara/luz, GLB/prefabs dinámicos, streaming lógico/gráfico, Inspector remoto, API/imports, prueba audible, comparación real main/Worker, adaptación, sesiones largas, dispositivo perdido y móvil. No eliminar ruta fija ni main sin sustitución probada. Mantener ramas aplazadas.

AGENTS.md SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`; Clock SHA-256 `476d8d32dcdc2b33af13d8c3b933a42fd5b0ef4fa60b0a21a984d18b582862c3`.
