# Xactora Engine 0.9.198 — Import Handoff & Physics Islands (candidata)

## Base, alcance y decisión

Se recibió autorización para el punto 6 completo de la revisión física .197, incluido el estudio de arquitectura de islas. .196 sigue siendo la referencia de estabilidad (15/16, importación 12.184 ms, rAF 17,735 ms); .197 es la base de código (14/16, 318/318 producto, importación 15,58 s, rAF 199,975 ms, slice 39,49 ms, continuidad e importación pendientes). El `passed` funcional no certifica 16/16. La comparación histórica .184 y los gates permanecen intactos. No cambiar Clock, dimensiones, precisión, calidad, presupuestos ni añadir dependencias. AGENTS.md solo lectura.

## Importación y transporte

- En .197 el peor LoAF atribuye 166,32 ms a Worker.onmessage en chunk-jobs.js y otro LoAF atribuye 43,91 ms al observador. Sin embargo, la lectura raster más lenta (406,38 ms) mide 336,98 ms de Worker y solo 0,06 ms de recepción Main, y no coincide con el peor intervalo rAF. `textureRasterBandReadStart` alcanzó 36,905 ms. Los tiempos de atribución incluyen planificación y posibles continuaciones; no demuestran un coste JS puro ni GC/driver específico. No revertir indiscriminadamente mejoras exactas de .197.
- `chunkPayload`: camino directo para una única vista o ArrayBuffer, sin los dos Sets ni visita recursiva. Valida backing completo y presupuesto, rechaza SharedArrayBuffer; los payloads estructurados conservan deduplicación, límites de profundidad/nodos y recorrido original. `VisualChunkJobs` registra máximos de recepción y de postMessage nativo sin dejar de validar, cancelar o liberar. `CooperativeWork` registra máximos de recepción, máximo de postMessage de vida del Worker y cesiones/tiempo de handoff.
- `withAssetWorker`: una lectura regional con roundtrip >= cinco presupuestos de slice (16,67 ms a 60 Hz) cede a tarea normal antes de entregar la banda a su consumidor. Funciona también con motor detenido y editor activo. No cede forzosamente por cada banda rápida; conserva guard de slice, ownership, un único scratch de hasta 256 KiB, solapamiento GPU/fence y cancelación. Reutiliza la vista cuando ocupa todo el backing. No añade buffers, no cambia resolución ni aumenta el límite de escrituras GPU pendientes. La cesión puede aumentar tiempo total de importación; medir en host físico.
- Reconciliación `scene.js`: una comprobación de existencia para cada secuencia de meshes/materiales compartidos en una publicación síncrona. Se valida identidad, finitud, jerarquía y activación de cada Actante, y se revalida recursos en cada snapshot. La prueba cuenta dos consultas Set.has para un par compartido y rechaza recurso retirado en publicación posterior. No persiste cachés ni retiene datos transferidos; ABI y codec delta sin cambios. No se demostró reducción de bytes de transferencia: no alterar el protocolo por especulación.

## A/B directo de ZIPs originales .196 y .197

Node 22.16.0 Linux, benchmarks existentes, dos órdenes, sin GPU ni pruebas concurrentes. Columnas orientadas por versión, no por ejecución. 50 muestras por fila de integración; resultados exactos en fixtures moving, contactos, raycasts y 180 pasos de física mixta. 

| Caso | Orden | .196 P50/P95 ms | .197 P50/P95 ms |
|---|---|---:|---:|
| 2.500 moving | .196/.197 | 4,127 / 8,607 | 4,024 / 6,822 |
| 2.500 moving | .197/.196 | 3,707 / 4,722 | 3,984 / 5,354 |
| 5.000 moving | .196/.197 | 10,972 / 15,073 | 10,583 / 18,987 |
| 5.000 moving | .197/.196 | 10,888 / 15,657 | 10,161 / 12,789 |
| 1.000 cuerpos contacto | .196/.197 | 1,176 / 1,543 | 1,149 / 1,491 |
| 1.000 cuerpos contacto | .197/.196 | 1,181 / 1,394 | 1,211 / 1,442 |

P50 de 5.000 moving mejora 3,5% y 6,7%; P95 mixto. Consultas espaciales mixtas. No demuestra recuperación física. Mantener optimizaciones .197 con paridad y no promover .197 como checkpoint estable. Evidencia histórica local no equivale a comparación física directa Windows de ambos ZIPs; el informe físico mantiene referencia .184.

## Islas: evaluación completa de alcance experimental

`physics-islands-audit.js` se ejecuta automáticamente al final de Unified Update, fuera de ventanas de rendimiento, después del A/B original. Usa el transporte acotado `VisualChunkJobs` y el mismo World/Physics/Joints en Workers reales. Sin segundo solver, ni rutas alternativas en runtime. 1.004 cuerpos en 251 componentes independientes definidos por fixture, contactos reales y articulaciones rope. La división nominal a 502 corta una articulación; la división válida 504/500 conserva la isla. Cada grupo conserva envolvente espacial, con orden interno intacto. 64 pasos por ejecución, barrera, comparación bit a bit de posición/velocidad Float64 y conteos de contactos/joints; ambos órdenes 1→2 y 2→1. 48.192 bytes transferidos por paso, traza de 3.084.288 bytes por orden, admisión explícita de 3.180.672 bytes (no heap físico). Las trazas no salen en informe y se liberan; Workers cerrados incluso en error/cancelación. El módulo es diagnóstico, no modifica criterio simulationContinuity.

Local Node worker_threads: cada ejecución 32.128 contactos y 16.064 joints acumulados; paridad exacta. P50 un Worker→dos 2,301→2,120 ms (−7,9%), inverso 1,999→1,476 ms (−26,2%). P95 2,882→4,531 e inverso 2,512→3,726 ms, ambos peores. No promover a producción con P95 regresivo. Ejecución inicial de benchmark desde `--input-type=module` falló por herencia de argumentos de Worker Node; repetición mediante archivo .mjs aprobada; no es fallo de física ni prueba de navegador físico.

### Diseño de admisión y arquitectura posterior

`physicsWorkerPlan` en ResourcePolicy: propuesta evaluable, no activa Workers de gameplay. Un carril por defecto; máximo dos carriles (coordinador incluido) solo con pistas >=4 núcleos y >=4 GB, sin recurso activo competidor y capacidad explícita suficiente. Si datos desconocidos o memoria insuficiente, no se lanza ensayo paralelo. Mantiene 2 núcleos de margen para Main/navegador; la capacidad real no se deduce del hint. El lab usa máximo 4 MiB de capacidad de traza dentro de disponibilidad existente, no aumenta presupuestos; no mide heap adicional de mundos Workers. Producción requeriría contabilizar todos los trabajos activos y heap/scratch propios, no solo bytes de prueba.

Diseño autorizado, todavía no desplegado: autoridad única en Worker coordinador. Después de scripts/input y preparación de formas, generar grafo conservador con pares potenciales del grid existente, articulaciones y dependencias de formas/jerarquía; componentes conexas conservan el orden original de restricciones. No dividir por distancia o conteo si una pareja puede interactuar. Admitir trabajos solo con suficiente carga, capacidad y evidencia P95; si una dependencia es desconocida, cuerpo atraviesa envolvente, trigger/constraint cruza componentes o script puede mutar topología, ejecutar el paso con la ruta autoritativa original antes de publicar. Integración y solución por isla solo cuando sea demostrable la independencia durante todo el paso; no replicar mundos activos ni dividir identidad GUID, no exponer estados parciales, barrera y publicación determinista única, eventos ordenados, cancelación y retiro GPU exclusivo Main intactos. Necesario medir coste de discovery, preparación/merge, migración, contactos nuevos, joints cruzados, triggers/scripts y errores en hardware físico, con paridad y sin pérdida de tiempo. El ensayo actual verifica grupos de contactos/joints conocidos, no descubre islas dinámicamente ni implementa migración/solver paralelo de producción. No se promete 60 Hz por agregar hilos.

## Validación y continuidad

Linux Node 22.16.0: 1133/1133 pruebas generales (33,300 s), 319/319 producto (incluye nueva regresión de reconciliación), 371 JS comprobados. Ensayo de 1.004 cuerpos en Worker real Node, ambos órdenes, paridad exacta; pruebas de handoff y cancelación, backing binario, admisión y recursos compartidos aprobadas. No GPU física. No afirmar checkpoint aprobado sin JSON físico. START.bat → Unified Update Lab → Krampus → ejecutar todas → descargar un único `xactora-unified-update-0.9.198.json`. Incluye `physicsIslands` (diagnóstico), contadores de handoff y transporte; no se piden comandos aparte. AGENTS.md SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`, referencia .184 intacta. Sin carpeta validation/.
