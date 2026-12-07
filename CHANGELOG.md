# Xactora Engine 0.9.166 — Visibility streaming & TTL (candidata a checkpoint)

- Reutilización acotada en `StaticAssetStreaming` y `VisualStreaming`: TTL 1 s, prioridad activa sobre caché, límites derivados de `ResourcePolicy`, un único turno de commit compartido. Visibilidad sigue siendo hint, no veto de cobertura; ninguna reducción de texturas, cambio de Clock, shader o gameplay.
- Páginas de detalle GPU sin consumidores, reentrada con nueva proyección y raíz intacta, expiración/teletransporte/disable/reconfiguración, presión compartida y retiro mediante fences existentes. Procedural preserva histéresis anterior y añade una extensión fría elegible sin nuevas copias CPU.
- Unified Update integra la prueba TTL en la subsección HTTP existente. 1.045/1.045 Node (sin original externo), 317 JS y runtime-entry Chromium con dobles. A/B local de cuatro reentradas: 4→0 recargas tanto GLB como procedural, fuentes CPU y pico del fixture GLB sin aumento. Retención breve adicional durante la salida; no es medición física.
- Base .165 aprobada físicamente como funcional, no objetivo rAF frío (133,37 ms). .166 requiere la auditoría física y visual final con Krampus original; [continuidad, métricas y límites](docs/CONTINUITY_09166.md). AGENTS.md y Clock intactos; sin dependencias nuevas.

# Xactora Engine 0.9.165 — Adaptive raster transfers & reusable KTX2 ranges (candidata)

- Subida BC7 raster compartida: bandas RGBA de hasta 256 KiB, inicio 128 KiB, reducción/crecimiento por tiempo medido y fence con máximo 256 KiB pendiente. Cesión real si se alcanza el presupuesto cooperativo, incluso con el motor detenido en el laboratorio.
- Scratch de raster reutilizado y transferido por propiedad entre Worker y Main; `VideoFrame.copyTo` escribe en él y Canvas requiere una banda temporal adicional contabilizada. Recarga KTX2 por streams BYOB o copia de chunks acotados a un scratch por textura, sin volver a materializar el rango completo; transporte de editor, paquete HTTP y OPFS. Sin alterar receta ni mips.
- Métricas `textureTransfers`, verificación de scratch en recarga OPFS y objetivos explícitos de escritura/segmento <32 ms sin falsear los tiempos indivisibles. [Continuidad .165](docs/CONTINUITY_09165.md). Validación física pendiente; no se declara eliminado todo bloqueo del navegador.

# Xactora Engine 0.9.164 — Regional BC7 & incremental KTX2 (candidata)

- BC7 por bandas de bloques globales, dos buffers reutilizables de hasta 256 KiB y uniform de 16 B; pirámide WGSL original, fence por nivel y banda. Mismo formato, receta, resolución y datos originales.
- Decodificación nativa regional: lease exclusivo del Worker existente, canvas acotado, máximo 1 MiB de píxeles transferidos por banda. El decodificador nativo puede alojar la imagen completa fuera del array JS; no es decodificación JPEG streaming real.
- KTX2 incremental OPFS, publicación de File al endpoint existente y escritura/validación atómica del lado servidor sin concatenar el archivo completo. Comparación de bloques antes de sustituir fuentes vivas, conservación de versión de archivo idéntico. Compatibilidad de lectura .163.
- Unified Update: prueba de igualdad byte a byte regional/full raster de todos los mips en sRGB/normal, esperas GPU, contexto rAF, Long Tasks si disponible, baselines de heap por fase y objetivos temporales separados del PASS funcional. No fuerza GC.
- [Continuidad .164](docs/CONTINUITY_09164.md). Validación física pendiente; no se afirma eliminación de pausa ni reducción del pico real antes de recibir el informe del operador.

# Xactora Engine 0.9.163 — Compact rigid vertices & bounded import (candidata)

- ABI rígido compacto 20/24 B: posiciones float32, normales SNORM8, UV half sólo exacta; fallback de 32 B. Variantes de pipelines compartidas por PBR, sombras, oclusión, LOD e impostores. Skin/morph conservan ABI completo.
- Scratch transferible de 256 KiB para empaquetado, reutiliza Worker de recursos; subida de geometría antes de decodificación raster cuando no hay consumidores adicionales. Transferencia exclusiva a LOD cuando procede.
- Carga RGBA por franjas <=1 MiB, fence por ráfaga de 4 MiB; readback BC7 copiado por franjas, KTX2 en Blob multipartes sin segundo ArrayBuffer completo en caché de proyecto y OPFS.
- Unified Update: readback físico de atributos compactos, inventario geométrico, picos por fase, memoria de escalabilidad, contexto del máximo intervalo rAF y operación síncrona máxima; presupuestos existentes sin cambios.
- Krampus original: prueba numérica CPU y ciclo real en disco con GPU simulada; 530.808 vértices, ahorro exacto 4.246.464 B. Auditoría física .163 pendiente, no se garantiza eliminación de pausa ni pico heap físico. AGENTS.md y Clock intactos.

# Xactora Engine 0.9.162 — Persistent BC7 backing (candidata)

- Derivados BC7 KTX2 persistentes por rangos de hasta 1 MiB, publicación después de validar y transferir, liberación de respaldo CPU recuperable, restauración explícita, métricas separadas de disco y timeline de importación. Compatibilidad con paquetes HTTP que soporten rangos y ETag fuerte, incluida vista previa local. Sin cambios de resolución, presupuestos ni Clock. [Detalle](docs/CONTINUITY_09162.md).

# Xactora Engine 0.9.161 — KTX2/BC7 Stabilization (candidata)

- Reimportación compatible sin EEXIST ni GUID duplicados, regeneración explícita BC7 y prueba de persistencia KTX2 real en disco. Subida de geometría rígida GLB cooperativa, inventario GPU por categoría, control de staging, optimización local de matrices y ventana de medición alineada con Clock remoto. Validación física pendiente. [Detalle](docs/CONTINUITY_09161.md).

# Xactora Engine 0.9.160 — Native BC7 & Paged Sources (candidata experimental)

- Política de resolución nativa estricta, compresión WGSL BC7 modo 6 y derivados KTX2 persistentes, preparación raster/geometría base en Worker, páginas PNG acotadas. Validación física pendiente. [Detalle](docs/TEXTURES_09160.md).

# Xactora Engine 0.9.159 — Native Texture Pipeline (candidata)

- Admisión raster secuencial con fuente codificada recuperable, liberación parcial exacta de reservas CPU, generación WGSL de mips, residencia y restauración por presupuesto, límites efectivos y miniaturas desde Blob. KTX2 nativo conservado. Unified Update agrega readback WGSL y carga GLB local opcional bajo perfil 4 GB. 1.023/1.023 Node y 305 JS; Krampus original decodificado en Chromium con GPU simulada, validación GPU física pendiente. [Detalle](docs/TEXTURES_09159.md).

# Xactora Engine 0.9.158 — GPU Inventory & Worker Scalability (candidata)

- Sólo auditorías: inventario GPU por etiqueta, tipo, dimensiones y formato en streaming; escalabilidad Worker secuencial a 1.000/2.500/5.000 Actantes estáticos, físicos y animados, con resolución/calidad fija, métricas de pipeline y límites de ResourcePolicy. .157 física aprobada; diferencia histórica de 3.201.036 B fuera de las celdas, atribución exacta pendiente por falta de inventario y resolución históricos. Sin cambios en src/ ni AGENTS.md. [Detalle](docs/EDITOR_09158.md).

# Xactora Engine 0.9.157 — Physics Hot Path & Dirty Instances (candidata)

- Reutiliza scratch, cuerpos/contactos y celdas del solver y pipeline físico; mantiene orden y precisión de operaciones. Invalida instancias por cambios de transformaciones, jerarquía, interpolación y batches; conserva uploads parciales y recuperación completa cuando corresponde. Unified Update incorpora estrés físico y contadores de instancias ABBA. .156 física aprobada en Lenovo; .157 con 1.017/1.017 pruebas Node, 303 JS y paridad exacta A/B en los fixtures. Validación física pendiente. [Detalle y límites](docs/EDITOR_09157.md).

# Xactora Engine 0.9.156 — Worker Presentation Pacing (candidata)

- Corrige la admisión gráfica dependiente del instante de envío anterior: fase rAF estable con crédito temprano y sin catch-up. Observa callbacks ocupados sin generar solicitudes paralelas, conserva un buffer transferible y mantiene Clock, ownership y calidad. Telemetría acotada de intercambio, preparación, reconciliación/aplicación y edad de snapshot en ABBA del laboratorio existente. Pruebas virtuales antes/después y regresión con Worker Node real y GPU simulada. .155 física aprobada funcionalmente en UHD 605 con déficit de 41,80%; .156 física pendiente. [Detalle](docs/EDITOR_09156.md).

# Xactora Engine 0.9.155 — Editable Project Text & Game Splitters (candidata)

- Edición de JSON de escenas y prefabs con validación y recarga de autoría activa; Markdown/TXT, archivos de proyecto por ruta o GUID, copias editables de JSON protegidos. Marca de dependencia de scripts asignados en escenas y prefabs, incluidos deshabilitados, actualizada tras cambios de referencias. Separadores de paneles activos durante Play sin reactivar autoría. Núcleo intacto, sin dependencias. [Detalle](docs/EDITOR_09155.md).

# Xactora Engine 0.9.154 — Multi-language Code Workspace (candidata)

- Resaltado de parejas de llaves, paréntesis, corchetes y etiquetas explícitas, colores por profundidad, diagnósticos de línea automáticos y manuales. Edición de JS, JSON, HTML y CSS desde el árbol o archivo suelto; el guardado protegido conserva el registro de scripts y los codecs de escenas y subassets. Node para sintaxis JS, JSON.parse para JSON, análisis estructural HTML/CSS y valores CSS conocidos; sin ejecutar contenido ni dependencias. [Detalle](docs/EDITOR_09154.md).

# Xactora Engine 0.9.153 — Contextual Script UI (candidata)

- Scripts con paleta de sintaxis multicolor sin sombra de texto en los tres temas, iconos por clase de archivo y sugerencia, menú principal contextual para Escena/Scripts/Configuración y eliminación de la toolbar redundante de scripts. Guardar, abrir, verificar sintaxis, autocompletar, deshacer/rehacer nativos y refrescar reutilizan el espacio activo. Núcleo intacto, sin dependencias. [Detalle](docs/EDITOR_09153.md).

# Xactora Engine 0.9.152 — Script Workspace (candidata)

- Espacio Scripts con árbol del proyecto, virtualización, resaltado, asistencia contextual API Worker, firmas y parámetro activo, correcciones sugeridas, pares e indentación, validación sintáctica Node sin ejecución y guardado protegido por hash. Implementación específica en un archivo de editor; sin dependencias. Espacios de trabajo excluyentes, pausa del render de autoría, desmontaje de Scripts con borrador conservado. Sin cambios en `src/`, Clock ni AGENTS. [Detalle y límites](docs/EDITOR_09152.md).

# Xactora Engine 0.9.151 — Editor Consolidation (candidata)

- Estado único de Play, comandos de iframe reutilizados, guards de autoría y limpieza de CSS/i18n. −1146 B de código fuente, núcleo intacto, 1002 Node/300 JS y Chromium focalizado PASS; no nueva validación física. [Detalle y límites](docs/EDITOR_09151.md).

# Xactora Engine 0.9.150 — Dedicated Game Toolbar (candidata)

- Toolbar de autoría sin diagnóstico redundante ni selector de resolución. Diagnóstico desde Ver; resolución de Play en Configuración → Juego con persistencia local. `toolbargame` reemplaza la toolbar de autoría durante Play embebido, con iconos de reanudar/pausa/paso/Inspector en pausa/Stop/maximizar, borde de 3 px y menú/paneles/splitters inertes y atenuados. El iframe oculta su nav y estado normal; mantiene errores visibles. Stop restaura autoría y foco; maximización comparte estado. Los paquetes autónomos mantienen controles. Sin cambios en `src/`, Clock, AGENTS ni protocolo Worker. Validación Node 1002/1002, 300 JS, Chromium focalizado PASS con dobles; pendiente WebGPU física. [Checkpoint](docs/EDITOR_09150.md).

# Xactora Engine 0.9.149 — Viewport & Floating Diagnostics (candidata)

- Ocho mejoras de editor: iconos gobiernan cursor conservando preferencia; HUD VRAM contabilizada y heap JS, arrastrable y compacto con doble clic; controles Play agrupados con destino seleccionado por tilde; diagnóstico no modal arrastrable con cierre y actualización, sin controles manuales de comparación de colas (prueba y métricas conservadas). Worker único, Clock y AGENTS intactos. 1002/1002 Node, 300 JS, Chromium focalizado PASS simulado; validación física pendiente. [Checkpoint](docs/EDITOR_09149.md).

# Xactora Engine 0.9.148 — Worker-only Gameplay (candidata)

- Por autorización explícita del operador, Worker es el único runtime de juego. Eliminados selector, Play de clases locales registradas, rama local de paquetes y loop fijo productivo de main. `startPreview()` sólo autoría; `start()` requiere Worker. Manifest v2, reexportar paquetes anteriores. Crystal Run migrado a script remoto. Referencia CPU aislada exclusivamente en auditorías. 1002 Node, 300 JS, Chromium focalizado PASS simulado. Núcleo -7017 B; AGENTS y Clock intactos. Pendiente física. [Checkpoint](docs/EDITOR_09148.md).

# Xactora Engine 0.9.147 — Unified Worker Architecture (candidata)

- .146 aprobada físicamente. Por pedido del operador, README destaca la arquitectura multihilo vigente y se elimina el protocolo authored fijo, las matrices globales alternativas de descendientes GLB y la variante de audio fijo. Único roster revisionado, reconciliación y retiro GPU; no se cambia Clock, streaming compartido ni formatos persistentes. Main útil se conserva. Núcleo -4030 B; 1002/1002 Node, 299 sintaxis, Chromium PASS simulado. Pendiente GPU física .147. [Checkpoint](docs/EDITOR_09147.md).

# Xactora Engine 0.9.146 — Shared Spatial Streaming (candidata)

- .145 aprobada; integración autorizada por operador. Una entrada de planificación visual main/Worker, cámara proyectada, celdas GLB nativas estáticas y preparación procedural existente. Propiedad WebGPU main, buffers transferibles y retiro por fence; abort propaga hasta partición. Auditoría única `spatialStreaming`: GLB HTTP real 334608 B, cancelación y reintento, 34 pasos/envíos, celdas GPU 13160→0→13160 B en prueba interna, liberación; prueba del servidor estándar y registro de recursos empaquetados con material enlazado. Sin migración de escenas planas, rangos HTTP ni certificación física nueva. [Checkpoint](docs/EDITOR_09146.md).

# Xactora Engine 0.9.145 — Deferred Lifecycle Hardening (candidata)

- .144 aprobada físicamente mediante segundo informe; se repite ventaja parcial de CPU submit Worker (-19.35%) con cadencias equivalentes. Corregidos dos bloqueos reproducidos: cierre concurrente y cambio de escena durante lectura diferida pendiente. Cancelación voluntaria sin fallo permanente, reintento tras destino inválido en main/Worker; no cambia Clock, GUID, retirada GPU, formatos ni modo por defecto. 20 ciclos adicionales de transición con Worker Node real, 22 GUID distintos observados y residencia estable. Auditoría única añade cancelación/reintento GLB diferido. 998/998 Node, 299 sintaxis. Sin Chromium ni GPU física nueva; límites de alcance y benchmark en [checkpoint](docs/EDITOR_09145.md).

# Xactora Engine 0.9.144 — Deferred Prefabs & Runtime Inspector (candidata)

- .143 aprobada en el equipo del operador. Carga opcional bajo demanda de catálogo por `requestPrefab(guid)` síncrono de disponibilidad; propietario importa de forma asíncrona y admite referencias/definiciones lógicas antes de instanciar. Un trabajo pendiente, fallos explícitos, cierre cancela, liberación de recursos no usados entre escenas. Inspector Play Worker en pausa: consulta y edición acotada de hojas rígidas, no cambios authored. Mantener Clock, GUID y retirada GPU. 998 Node, 299 sintaxis, Chromium Runtime Entry + formulario con doble de sesión PASS. Sin selección automática, expulsión intraescena, streaming espacial, edición de componentes complejos ni certificación móvil. [Checkpoint](docs/EDITOR_09144.md).

# Xactora Engine 0.9.143 — Dynamic Audio & View Components (candidata)

- Base .142 verificada por hash, informe físico .142 no recibido. Altas/bajas/reemplazos de fuentes y listeners incluso sin audio inicial; cancelación ante reemplazo de componente, prioridad de listener del productor, sin PCM transferido. Luces y cámaras dinámicas, proyección de cámara activa, orden de luces y retirada agrupada en cambios de layout. Codec de prefab acepta esos componentes con referencias locales de cámara. Auditorías `dynamicAudio` (7 pasos sin imágenes) y `dynamicView` (19 estados exactos, 3 polls sin imágenes), Worker Node real y renderer simulado. 998/998 Node, 299 sintaxis, Chromium Runtime Entry PASS. No se certifican aún las nuevas rutas en GPU física, audio audible, streaming, Inspector UI/edición, adaptación o móvil. [Checkpoint](docs/EDITOR_09143.md).

# Xactora Engine 0.9.142 — Authoritative Inspection & Runtime Comparison (candidata)

- .141 validada por operador con informe completo y auditoría nativa. Consulta remota por GUID de sólo lectura, acotada, cancelable, sin depender de admisión gráfica ni copiar el World. Reutiliza schemas existentes y devuelve ausencia tras destrucción. Laboratorio único añade comparación de producción main/Worker/Worker/main con calidad fija y mismo documento mixto, sin selección automática. Conserva GUID, Clock, retirada GPU y ruta convencional. Pendiente validación física .142 y carga bajo demanda, streaming, Inspector UI/edición, paridad restante, adaptación y móvil. [Checkpoint](docs/EDITOR_09142.md).

# Xactora Engine 0.9.141 — Resident Native GLB Lifecycle (candidata)

- .140 aprobada mediante informe físico completo. Alta de GLB residentes mediante prefabs v1 (también catálogo por GUID sin rigs en escena inicial), baja completa por `destroy()`, revisión de roster y offsets compartida, rechazo de grupos nativos parciales o assets no registrados, pose/morph externos y retirada GPU diferida de buffers de deformación. Conserva identidades emitidas y recursos compartidos. Empaquetador incluye GLB referenciado sólo por prefab. Auditorías `nativeRetirement` y `nativeSpawn`: 3 bajas authored, 3 altas y bajas de prefab, 36 GUID de nuevas instancias, 10 comparaciones de malla exactas, layouts inválidos rechazados y liberación completa. 998 Node, 299 sintaxis, Chromium Runtime Entry PASS simulado. Falta verificación física de nuevas rutas, carga diferida/streaming y selección adaptativa. [Checkpoint](docs/EDITOR_09141.md).

# Xactora Engine 0.9.140 — Mixed Rigid / Native GLB Runtime (candidata)

- .139 aprobada mediante informe físico completo. El runtime Worker ya admite topología lógica/visual rígida y catálogo de prefabs junto a modelos GLB nativos residentes de identidad fija. Revisión estructural conserva correspondencia de matrices, paletas y morph; invalida la historia al cambiar layout, vuelve a interpolar en muestras continuas. El empaquetador admite escena mixta, con el mismo codec y registro de scripts. Retirada diferida del subárbol gráfico nativo al abortar cuando hay trabajo pendiente. Protecciones de identidad, jerarquía y componentes de los modelos nativos conservadas. Auditoría única `workerScene.mixedTopology`: 16 estados rígidos, 12 muestras de deformación, error cero, tres cortes y reanudación de interpolación. No habilita instanciación/destrucción GLB dinámica, streaming, selección adaptativa ni certificación móvil. [Checkpoint](docs/EDITOR_09140.md).

# Xactora Engine 0.9.139 — Packaged Rigid Prefab Catalog (candidata)

- .138 aprobada con informe físico completo. Catálogo explícito de prefabs rígidos por GUID, selección persistente para Play y exportación y override por exportación; codec, empaquetador, registro de scripts y recursos compartidos existentes. Runtime precarga una sola vez y conserva dependencias entre escenas. Worker recibe catálogo al abrir sesión; no cambia snapshots gráficos. Límites explícitos y rechazo de modelos nativos dinámicos; mantiene identidad y retirada GPU. Auditoría única `workerScene.prefabCatalog` con material exclusivo y 16 estados exactos. Export main y Worker Node real con cambios de escena probados. 998 Node, 299 sintaxis, Runtime Entry Chromium simulado PASS. [Checkpoint](docs/EDITOR_09139.md).

# Xactora Engine 0.9.138 — Resident Rigid Runtime Prefabs (candidata)

- Informe físico .137 completo PASS, confirma `topology` y `visualTopology` con fence, recursos compartidos, errores cero y 28 estados gráficos exactos. Nuevo `SceneManager.instantiatePrefab(document,{parent})` para prefabs v1 independientes rígidos: mismo codec y registro de recursos residentes, GUID nuevos, validación de presupuesto, física y scripts previamente registrados, rollback. Validador de documento compartido con editor; conjunto de componentes compartido con guard Worker. Conteo exacto de subárboles sólo cuando el límite rápido conservador de World es insuficiente. Sin cambio de protocolo ni duplicación de activos; no GLB nativo, catálogo/empaquetado automático de prefabs ni nuevos recursos. Nueva sección `workerScene.prefabTopology` en laboratorio único: 3 instancias, 6 identidades, 16 estados exactos, 6 polls sin imagen y retirada segura simulada. 997 Node, 299 sintaxis, Runtime Entry Chromium PASS. [Checkpoint](docs/EDITOR_09138.md).

# Xactora Engine 0.9.137 — Resident Rigid Visual Topology (candidata)

- Informe físico .136 global PASS, truncado antes de topology. Worker rígido dinámico admite altas y cambios de render con malla/material inicialmente referenciados y residentes; referencias lógicas inmutables, descriptor revisionado validado, espejo conserva identidad al retirar y reponer render. Reutiliza retirada GPU por fence también al crecer lotes; no duplica assets ni recaptura descriptores sin cambios de datos. Laboratorio único `workerScene.visualTopology`: 28 estados, error cero, crecimiento 4→8, GPU simulada. 995 Node, 299 sintaxis, Runtime Entry Chromium PASS. Sin certificación física nueva; GLB dinámico, streaming, altas de luz/cámara/audio y adaptación pendientes. [Checkpoint](docs/EDITOR_09137.md).

# Xactora Engine 0.9.136 — Dynamic Identities & GPU Retirement (candidata)

- Operador confirma `passed:true` de .135 y reparentado (61 estados, seis cortes, cero error y validación WebGPU nula; consola truncada al final). Autoriza protocolo estructural y exige no reutilizar GUID destruidos y esperar la terminación GPU para liberar instancias. Worker rígido authored optativo: altas lógicas, bajas de Actantes existentes, cambios de componentes lógicos y reconciliación revisionada en polls sin render. Historial de GUID por sesión acotado; reutilización rechazada en productor y consumidor. Rebuild existente retira membresías, conserva recursos compartidos y difiere la destrucción real de buffers hasta la fence de cola; bytes pendientes siguen contabilizados. Cierre incluso tras aborto espera retiradas antes de liberar recursos. Play/export Worker rígido adopta la capacidad. Nueva prueba central `workerScene.topology`; 992 pruebas Node, 299 sintaxis, entrada Chromium simulada. No altas visuales/GLB, streaming ni certificación física nueva. [Checkpoint](docs/EDITOR_09136.md).

# Xactora Engine 0.9.135 — Authored Rigid Reparenting (candidata)

- Operador confirma Unified Update físico 0.9.134 completo (59,980–59,997 envíos/s, 599/600 pasos durante bloqueo, 600 totales, cero descartes); audioRuntime y audioCommands PASS, cuatro lotes sin replay; no sonido audible. Worker admite reparentado de Actantes rígidos existentes dentro de la escena gestionada con matrices globales, activación heredada y audio exacto; conserva layout, identidades, recursos, Clock y API existentes. Se invalida interpolación al cortar jerarquía. Creación/destrucción/cambios de componentes/origen, cambios de jerarquía nativa GLB y escape de escena siguen rechazados. Auditoría única añade `workerScene.reparent`. 986 Node y 299 sintaxis; GPU física nueva pendiente. [Checkpoint](docs/EDITOR_09135.md).

# Xactora Engine 0.9.134 — Authored Audio Commands (candidata)

- Operador confirma Unified Update físico 0.9.133 completo, incluido audioRuntime (23 muestras, 0,735 ms de aplicación, 0,5 m durante rechazo gráfico, cero snapshots gráficos y descartes); sin sonido audible probado. API común `playClip`, `stopClip`, `setClipBusVolume` para scripts de paquetes main/Worker; secuencia ordenada independiente de presentación, límites de cola, invalidación fija, gesto de desbloqueo, cancelación, un decode en vuelo, reutilización de buffers activos del mismo clip y mixer existente. Se retira duplicación de suspensión/reanudación en UI de juego. Se conserva API AudioBuffer nativa convencional. Nueva auditoría `workerScene.audioCommands`, sin segunda UI. No se retira guard topológico ni ruta main. [Checkpoint](docs/EDITOR_09134.md).

# Xactora Engine 0.9.133 — Worker Audio State & Lifecycle (candidata parcial)

- Audio authored de topología fija optativo en Worker: matrices exactas y parámetros por GUID en poll y snapshot, revisión monotónica de invalidación de voz, sin transferir PCM ni depender de admisión gráfica. Reutiliza AudioSystem/ProjectResources y `game.playAudio` para clips empaquetados desde el consumidor; pausa/cancelación, cierre y aborto liberan el trabajo y las voces. Audio convencional actualiza también en callbacks CPU sin imagen. Auditoría centralizada `workerScene.audioRuntime`. Node 982/982, sintaxis 299/299, Runtime Entry Chromium aprobado (alcance simulado); Web Audio simulado en prueba empaquetada, no prueba audible ni WebGPU físico nuevo. Sigue pendiente iniciar audio desde scripts Worker, topología dinámica, streaming, Inspector remoto, selección adaptativa y certificación móvil. [Checkpoint](docs/EDITOR_09133.md).

# Xactora Engine 0.9.132 — Project Dialog Recovery (candidata correctiva)

- Operador confirma funcionamiento visual de script authored en Play multihilo 0.9.131; reporta errores al abrir con ruta no absoluta y crear en carpeta existente. Validación temprana del formulario según convención de rutas del servidor; conflicto de creación exclusivo devuelve HTTP 409 con ruta, el diálogo ofrece abrirla explícitamente sin sobrescribir ni relajar validación de manifiesto. No se modifica el núcleo/Worker ni se amplían capacidades multihilo. Regresión Node 980/980, sintaxis 299/299. Ver [checkpoint](docs/EDITOR_09132.md).

# Xactora Engine 0.9.131 — Packaged Worker Scripts (candidata)

- Operador confirma Play convencional y Worker 0.9.130. Se retira el rechazo general de scripts authored en paquetes Worker y se centraliza el registro de módulos de confianza en `registerModuleScripts`. Exportador genera un módulo de registro derivado sólo cuando hay scripts en paquete Worker; adapta exclusivamente la primera cabecera estándar `import { Script } from "xactora";` (ventana de 512 bytes) a la ruta relativa del mismo `Script` de núcleo. Resto de bytes y fuentes authored intactos; sin parser JS general ni fallback silencioso. Prueba real Worker con script 5 Hz y helper relativo en carpeta con espacios y `#`: 60 pasos, 2 m, 1 rad, escala Y 1,5, cero registros locales; fallo de import no admitido limpia sesión. 979 Node, 299 sintaxis, Runtime Entry Chromium y estrés Node PASS. No se certifica aún GPU física con scripts, audio, topología, streaming, import maps generales ni selección adaptativa. Ver [checkpoint](docs/EDITOR_09131.md).

# Xactora Engine 0.9.130 — Packaged Worker Manifest Fix (candidata)

- Corrige el fallo reportado por operador en Play multihilo 0.9.129 con manifiesto de recursos no vacío. `openProjectGame` prepara recursos y separa el manifiesto derivado antes de abrir la sesión Worker; mantiene el codec headless estricto y los archivos originales. Foco de canvas únicamente durante activación de usuario, sin ampliar permisos del iframe. Prueba de regresión con paquete real de exportación, material authored compartido, Worker Node real, cambio de escena y liberación; reproduce el error anterior y aprueba tras corrección. 979 Node, 299 sintaxis, Runtime Entry Chromium PASS. Pendiente confirmación en navegador del operador. Ver [checkpoint](docs/EDITOR_09130.md).

# Xactora Engine 0.9.129 — Packaged Play (candidata)

- 0.9.128 aprobada físicamente. Play viewport/nueva pestaña reutiliza el empaquetador y runtime de exportación, con origen temporal de sólo lectura y cierre; depuración local registrada explícita. Worker optativo en Play/export para escenas compatibles sin scripts. `openProjectGame` comparte controles Play/Pause/Step y reutiliza sesión Worker existente. 979 Node, 299 sintaxis, servidor/export y DOM focalizado aprobados; navegación HTTP real bloqueada por entorno. Sin promesa de GPU física o paridad universal. Ver [checkpoint](docs/EDITOR_09129.md).

# Xactora Engine 0.9.128 — Independent Editor Navigation (candidata)

- El movimiento WASD/Q/E del viewport deja de depender de frameSystems: usa el tick CPU no escalado del Clock antes de pacing/admisión GPU. Registro sólo durante gesto, sin otro reloj/timer ni Worker de cámara. Comparación real del loop con GPU simulada: 6 m/s durante un segundo CPU a 60/1/0,1 FPS o rechazo total, 0.9.127 = 6/0,3/0/0 m, 0.9.128 = 6/6/6/6 m. Node 977/977, sintaxis 298/298, navegador DOM focalizado de arranque y persistencia aprobado. No certifica suite DOM completa ni coste móvil. La 0.9.127 fue aprobada por operador en Unified Update físico; Play/export multihilo y ejecución segura de scripts authored siguen abiertos. Ver [checkpoint](docs/EDITOR_09128.md).

# Xactora Engine 0.9.127 — Animated Worker Session (candidata experimental)

- Combina el muestreo rígido del productor y la interpolación esquelética/morph del consumidor a la misma fracción temporal. Snapshot exacto y bloque visual separado, sin otro Clock ni Animator. Sesión autónoma con GLB authored en movimiento, cámara de seguimiento e input; pruebas de rechazo gráfico, pausa, paso, cierre y aborto. 976 Node/298 sintaxis; tres suites Chromium aprobadas, Editor DOM incompleta por límite de ejecución. Worker real Node y referencia CPU aprobados; validación WebGPU física nueva pendiente. Ver [checkpoint](docs/EDITOR_09127.md).

# Xactora Engine 0.9.126 — Engine-owned Worker Session (candidata experimental)

- Primera integración explícita en `engine.openWorkerScene`: apertura/ownership de proyección y Worker, bucle autónomo de input/presentación, pausa, paso, reanudación, cierre y aborto. No activa Play/export multihilo. El Clock local permanece inactivo; el renderer/AdaptiveQuality y admisión GPU existentes se reutilizan. `exchange` reúne input y snapshot o devuelve sólo timing sin transferencia de matrices ante omisión gráfica. Prueba real Node de 15 pasos, 0,5 m de movimiento y cero snapshots durante rechazo gráfico; 975 Node/298 sintaxis; cuatro suites Chromium (GPU simulada) durante desarrollo, Runtime Entry final. Ruta HTTP/GPU física nueva pendiente; [checkpoint](docs/EDITOR_09126.md).

# Xactora Engine 0.9.125 — Consumer Pose Interpolation (candidata experimental)

- Nueva opción `interpolatePoses:true` para GLB authored: TRS locales de rig en snapshot optativo, indicador de continuidad, dos capturas en consumidor, `sample(alpha)` con reconstrucción de paleta y morph mediante funciones existentes, identidad visual independiente del paso. Sin Animator local, sin reloj adicional; preserva snapshot exacto y ruta anterior. Alcance limitado a matrices externas estables y pistas lineales; cortes y casos no soportados conservan el estado exacto. 972 Node, 297 sintaxis, cuatro suites Chromium aprobadas (GPU simulada); Unified Update añade `workerScene.poseInterpolation` y diez lecturas GPU pendientes de confirmación física; ver [checkpoint](docs/EDITOR_09125.md).

# Xactora Engine 0.9.124 — Remote Controls, Rigid Visual Sampling & Morph (candidata experimental)

- Tres capacidades optativas agrupadas: input procesado remoto, muestreo visual rígido reutilizando PhysicsPresentation y transferencia authored de pesos morph junto con paletas/matrices. 970 Node, 297 sintaxis, cuatro Chromium PASS (GPU simulada); paridad exacta con Worker Node real y referencia CPU de deformación. Pendiente GPU física nueva, interpolación del consumidor y de rigs, audio/topología/streaming, Play/export y adaptación. Clock intacto. Ver [checkpoint](docs/EDITOR_09124.md).

# Xactora Engine 0.9.123 — Authored GLB Presentation (candidata experimental)

- Binding gráfico de escenas GLB authored con clones compactos, matrices locales de descendientes y paletas del Worker; validación previa de matrices y poses, sin Animator local ni duplicación de recursos. 967 Node, 297 sintaxis y cuatro suites Chromium aprobadas (GPU simulada). Pendiente readback WebGPU físico, interpolación y paridad completa Play/export. Ver [checkpoint](docs/EDITOR_09123.md).

# Xactora Engine 0.9.122 — Authored GLB Simulation (candidata experimental)

- Carga de instancias GLB nativas desde escena authored v2 en Worker headless, con definición lógica explícita compartida por asset; codec y SceneManager existentes, misma receta de nodos y aplicación de clips, sin duplicar recursos gráficos. Identidades de origen, snapshots con paletas y estado inactivo. 966 Node, 297 sintaxis y cuatro suites Chromium aprobadas (GPU simulada). Paridad exacta en Worker Node real para 37 Actantes, tres modelos (dos activos), 61 estados. Pendiente nueva prueba browser, binding de presentación authored, interpolación, morph y Play/export. Ver [checkpoint](docs/EDITOR_09122.md).

# Xactora Engine 0.9.121 — GLB Source Identity (candidata experimental)

- Identidad estructural GLB scoped a raíz GUID para importación, clones compactos y targets de Worker configurado; prueba de dos instancias y poses diferentes integrada en Unified Update. No cambia codec ni Clock. 964 Node, 296 sintaxis, tres suites Chromium aprobadas; Editor DOM incompleto por límite de ejecución. Ver [checkpoint](docs/EDITOR_09121.md).

# Xactora Engine 0.9.120 — Transferable Skin Poses (candidata experimental)

- Paletas de rigs fijos en el buffer transferible existente y consumo explícito mediante SkinningManager sin Animator local; conserva compactación, recursos, shader y caché. Nueva comprobación de deformación GPU dentro de Unified Update, pendiente GPU física. No integra GLB authored ni morph/interpolación remotos. 962 Node, 295 sintaxis y cuatro suites Chromium aprobadas (GPU simulada). Ver [checkpoint](docs/EDITOR_09120.md).

# Xactora Engine 0.9.119 — Headless GLB Animation Assets (candidata experimental)

- Preparación GLB CPU trasladada a módulo compartido sin dependencias gráficas, mantiene importador y API convencionales. Descriptor inicial de rig con inverse bind matrices completas y clips, reconstrucción mediante fábricas existentes; comprobación Worker real de paleta/accesorio/collider en Unified Update. No integra skinning remoto en escena authored ni modifica Clock. 961 Node, 295 sintaxis y cuatro suites Chromium aprobadas (GPU simulada); rig en Worker Node real, 61 estados sin error. Ver [checkpoint](docs/EDITOR_09119.md).

# Xactora Engine 0.9.118 — Rigid Worker Scene Presentation (candidata experimental)

- Proyección explícita de escena authored rígida con recursos del renderer existentes, codec compartido, espejos mínimos por GUID sin gameplay duplicado, validación de snapshots y proyección de cámara. Cuarta etapa Unified Update compara 61 estados y prepara frame real; no Play/export multihilo ni activación automática. 957 Node, 293 sintaxis, cuatro suites Chromium (GPU simulada; ver alcance de ejecución), paridad de seis espejos sin error. Ver [checkpoint](docs/EDITOR_09118.md).

# Xactora Engine 0.9.117 — Authored Scene Worker (candidata experimental)

- Worker headless carga una escena authored v2 sin recursos mediante codec y SceneManager existentes; GUID, scripts registrados, física, cámara y snapshots completos. Rechazo explícito de capacidades no soportadas, estructura fija, cierre ordenado y Step unitario con deuda ordinaria. Cuarta etapa del informe Unified Update, sin otra interfaz. No Play/export multihilo general. 954 Node, 293 sintaxis, cuatro suites Chromium aprobadas (GPU simulada); Worker Node real 600 pasos/10 s en base y candidata. Ver [checkpoint](docs/EDITOR_09117.md).

# Xactora Engine 0.9.116 — Fixed Gameplay Camera (candidata)

- Autoridad de cámara al final del paso fijo, input consumido una vez; movimiento relativo y origen usan estado de simulación. Reutiliza interpolación TRS y el mismo controlador en modo visual sin mutar autoridad. Pruebas de paridad (70 combinaciones adicionales) integradas al informe Unified Update; coste CPU y memoria bajo investigación documentada. Worker de proyectos completos no integrado. Ver [checkpoint](docs/EDITOR_09116.md).

# Xactora Engine 0.9.115 — Editor Navigation Stability & Simulation Ownership Audit (candidata)

- Rueda de autoría durante preview activo: reproducción controlada fallida en 0.9.114, aceptación y persistencia metadata-only en candidata; cámara temporal independiente, sin cambios en src/. Nuevas comprobaciones DOM y readback. 944/944 Node, 288 sintaxis, cuatro suites Chromium aprobadas (GPU simulada). P1: dependencia cámara→gameplay demostrada, integración multihilo detenida hasta resolverla; ver [checkpoint](docs/EDITOR_09115.md).

# Xactora Engine 0.9.114 — Unified Update Test Consolidation (candidata)

- Unified Update Lab: ejecutar auditoría CPU, comparación GPU con percentiles y Worker real secuencialmente desde un botón; informe descargable, progreso, cancelación explícita, restauración de controles y límites. Reutiliza comparación GPU en profiler avanzado; núcleo intacto. Ver [checkpoint](docs/EDITOR_09114.md).

# Xactora Engine 0.9.113 — Asynchronous Pipeline Consolidation (candidata)

- Admisión GPU regular 2–4, comparación A/B y métricas; Worker con despertar por plazo y paso pausado; resolución de poses bajo demanda sin registro intermedio; auditorías de estrés y resumen breve. No migrar proyectos completos sin paridad funcional. 940 Node, 285 sintaxis, cuatro Chromium y probe Worker. Ver [checkpoint](docs/EDITOR_09113.md) para evidencia, rendimiento mixto y límites.

# Xactora Engine 0.9.112 — Asynchronous Frame Pipeline (candidata)

- Fase fija compartida, animación de gameplay independiente de presentación, interpolación de comandos temporales y control de envíos GPU regulares. Worker de simulación experimental y laboratorio, sin sustituir Play normal. Validación y benchmark mixto, gates de hardware abiertos. Ver [checkpoint](docs/EDITOR_09112.md).

# Xactora Engine 0.9.111 — Independent Update Lab (candidata)

- Corregir la confusión entre límite de FPS y frecuencia del script en el laboratorio. Controles independientes, medición por reloj único, 16 combinaciones CPU y regresión de cambio de FPS. Sin cambios del núcleo ni promesa de interpolación universal. Ver [checkpoint](docs/EDITOR_09111.md).

# Xactora Engine 0.9.110 — Unified Update y scripts (candidata)

- API Actant, ciclo unificado sin fase legacy, tasas de Transform, interpolación física TRS, bindings múltiples, guardado JS atómico, exportación autorizada y laboratorio visual. Límites de seguridad y validación en [checkpoint](docs/EDITOR_09110.md).

# Xactora Engine 0.9.109 — Unified Update (candidata experimental)

- Nuevo callback `onUpdate()` sin argumentos, `this.dt` de solo lectura, `this.actant`, frecuencia por script, compatibilidad legacy temporal. Interpolación experimental de traslaciones físicas y auditoría de cámara/attachment integrada al editor. Ver [checkpoint](docs/EDITOR_09109.md), incluidas limitaciones y gates de rendimiento.

# Xactora Engine 0.9.108 — Standalone Game Authoring (candidata)

- Exportación estática sin editor, cargador de proyecto compartido, HUD 2D y zonas táctiles, copias de escenas y recuperación controlada, ejemplo Crystal Run. No ejecuta assets JS arbitrarios. Gates físicos, UI 3D y baking abiertos. Ver [checkpoint](docs/EDITOR_09108.md).

# Xactora Engine 0.9.107 — Managed Scene Lifecycle (candidata)

- Eliminar referencias a raíces gestionadas destruidas directamente mediante `onDestroy`, recuperar cámara cuando corresponde y conservar limpieza del flujo normal. Benchmark de retención y coste, regresión de escenas aditivas. Ver [checkpoint](docs/EDITOR_09107.md).

# Xactora Engine 0.9.106 — Scene Open Consolidation (candidata)

- Comparar solo recetas derivadas de assets al abrir escenas; conservar validación, sincronización y guardado atómico. Benchmark A/B y regresión v1/v2. Ver [checkpoint](docs/EDITOR_09106.md).

# Xactora Engine 0.9.105 — Request Registry Consolidation (candidata)

- Validar registro de assets una vez por petición y reutilizar índices de GUID/ruta, sin caché persistente ni cambio de formatos. Benchmark del servicio real y pruebas de manifest inválido. Ver [checkpoint](docs/EDITOR_09105.md).

# Xactora Engine 0.9.104 — Material Property Reset (candidata)

- Compartir menú contextual de propiedades entre actantes y materiales, reutilizar receta de creación de `.mat` y sugerencias PBR, guardar por el flujo existente con swatches y no-op. Ver [checkpoint](docs/EDITOR_09104.md).

# Xactora Engine 0.9.103 — CPU System Profiling (candidata)

- Extender el registro CPU circular existente con diez etapas de gameplay, simulación y streaming, acumuladas entre presentaciones. Liberar buffers al disponer; conservar métricas de render previas. Ver [checkpoint](docs/EDITOR_09103.md).

# Xactora Engine 0.9.102 — Branch Authoring Lock (candidata)

- Ampliar bloqueo de picking a protección de autoría local por rama, compartir guardia de edición y validar destinos; inspector de solo lectura para selecciones protegidas. Ver [checkpoint](docs/EDITOR_09102.md).

# Xactora Engine 0.9.101 — Mesh Descriptor Drop (candidata)

- Arrastre de descriptores de malla a la propiedad Render, asignación directa o selector filtrado por primitivas, lectura y preparación compartidas. Ver [checkpoint](docs/EDITOR_09101.md).

# Xactora Engine 0.9.100 — Material Texture Drop (candidata)

- Arrastre directo de texturas a mapas del material con consulta acotada por GUID y commit compartido con el selector. Vistas ortográficas y timeline pospuestos por el operador. Ver [checkpoint](docs/EDITOR_09100.md).

# Xactora Engine 0.9.99 — Asset Reference Report (candidata)

- Consulta de referencias de assets y vínculos de modelos sobre escenas guardadas y registro de proyecto, sin modificar archivos. Ver [checkpoint 0.9.99](docs/EDITOR_0999.md).

# Xactora Engine 0.9.98 — Asset Multi-selection (candidata)

- Selección múltiple virtualizada, inspector colectivo y movimiento por lote con una sola publicación del registro. Ver [checkpoint 0.9.98](docs/EDITOR_0998.md).

# Xactora Engine 0.9.97 — Inspector Property Actions (candidata)

- Arrastre de referencias al inspector y restablecimiento individual/colectivo mediante controles y menú existentes. Ver [checkpoint 0.9.97](docs/EDITOR_0997.md).

# Xactora Engine 0.9.96 — Common References (candidata)

- Asignación colectiva de referencias mediante selector y codec existentes. Ver [checkpoint 0.9.96](docs/EDITOR_0996.md).

# Xactora Engine 0.9.95 — Viewport Visibility & Picking (candidata)

- Filtros temporales de geometría, partículas, iconos y picking por rama, aislados de Play/Stop. Ver [checkpoint 0.9.95](docs/EDITOR_0995.md) para contratos, límites y pruebas.

# Xactora Engine 0.9.94 — Component Clipboard (candidata)

- Copia authored por ID, pegado colectivo con validación previa y carga bajo demanda. Ver [checkpoint 0.9.94](docs/EDITOR_0994.md) para contratos, pruebas y pendientes.

# Xactora Engine 0.9.93 — Common Component Authoring (candidata)

- Inspector de componentes comunes, validación de lotes y registro de assets compartido; ver [checkpoint 0.9.93](docs/EDITOR_0993.md) para contratos, pruebas, coste y pendientes.

# Xactora Engine 0.9.92 — Game Step & Resolution Preview (candidata)

- Avance de una presentación mientras el juego está pausado y presets de resolución fija del canvas; reuso de Clock, renderer y checkpoint. Ver [checkpoint 0.9.92](docs/EDITOR_0992.md) para contratos, pruebas, coste y pendientes.

# Xactora Engine 0.9.91 — Multi-selection Gizmos & Editor Controls (candidata)

- Manipulación directa colectiva W/E/R, pivot y espacio, arrastre de jerarquía, snapping configurable y registro CPU reutilizado. Ver [checkpoint 0.9.91](docs/EDITOR_0991.md) para contratos, pruebas, coste y pendientes.

# Xactora Engine 0.9.90 — Multi-selection, Asset Filtering & On-demand Profiler (candidata)

- Selección múltiple, agrupación, TRS común, encuadre, filtro de assets y diagnóstico bajo demanda; reutilización de controles y bounds. Ver [checkpoint 0.9.90](docs/EDITOR_0990.md) para contratos, resultados y backlog pendiente.

# Xactora Engine 0.9.89 — Inspector & Documentation Consolidation (candidata)

- Consolidación de controles de inspector y eliminación de duplicación documental exacta, preservando historial y pruebas. Ver [checkpoint 0.9.89](docs/EDITOR_0989.md).

# Xactora Engine 0.9.88 — Instance Packing Consolidation (candidata)

- Auditoría física 0.9.87 aprobada (`passed:true`, `validationError:null`). Renderer: comparte bend y elegibilidad de oclusión por instancia modificada; evita array de color blanco y clasifica batches en un recorrido. Mantiene buffers, rangos de subida, límites y revisiones. Sin módulos productivos nuevos, dependencias ni shaders.
- A/B CPU: 10000 instancias dinámicas P50 2,840→2,402 ms; con 10% dirty, 0,692→0,608 ms. Algunos escenarios pequeños y estáticos regresan; variante de flush descartada. Igualdad exacta en nueve escenarios, JS productivo +41 B, gzip9 núcleo +43 B.
- 891/891 Node, 265 sintaxis, 112/112 focalizados, Chromium DOM/Assets Layout/Virtual Layout código 0. Sin repetición del estrés opcional de historial. AGENTS.md intacto; pendiente GPU física 0.9.88 y backlog general. Ver `docs/EDITOR_0988.md` y `docs/CONTINUITY_0988.md`.

# Xactora Engine 0.9.87 — Light Preparation Efficiency (candidata)

- Auditoría física 0.9.86 aprobada (`passed:true`, `validationError:null`). Renderer: evita normalizar direcciones de luces descartadas por intensidad, frustum o presupuesto, y reutiliza planos y posición. Mantiene orden, márgenes, layout y sombras. Sin módulos productivos nuevos, dependencias ni shaders.
- A/B CPU: 4000 luces, 363 admitidas, P50 1,221→0,509 ms; 3636 admitidas, 1,933→1,654 ms. Buffers y estadísticas idénticos en seis escenarios; control base/base variable. JS productivo +129 B, gzip9 núcleo +21 B.
- 890/890 Node, 265 sintaxis, 10/10 focalizados, Chromium DOM/Assets Layout/Virtual Layout código 0. Sin repetición de estrés opcional de historial. AGENTS.md intacto; pendiente GPU física 0.9.87 y backlog general. Ver `docs/EDITOR_0987.md` y `docs/CONTINUITY_0987.md`.

# Xactora Engine 0.9.86 — Physics Efficiency & Robustness (candidata)

- Auditoría física 0.9.85 aprobada por operador (`passed:true`, `validationError:null`). 35 draws incluyen 12 de sombra, repetición cacheada. Física: calcula normas de escala sólo para esferas, aplica impulsos con función privada sin closure ni arrays de pares y evita bucles de grilla con índices fuera del rango entero seguro. Conserva solver y fallback existentes.
- A/B aislado: step 200 cuerpos P50 5,161→4,614 ms; raycast 5000 cajas dinámicas 2,230→1,780 ms; estados y estadísticas funcionales idénticos. P95 de step 50 y 200 regresó; ejecuciones preliminares variables. JS productivo +512 B, sin módulos productivos nuevos, dependencias ni shaders.
- 890/890 Node, 265 sintaxis, 39 focalizados, Chromium DOM/Assets Layout/Virtual Layout código 0; no se repitió estrés opcional de historial. Pendiente validación física 0.9.86 y resto del backlog. AGENTS.md intacto. Ver `docs/EDITOR_0986.md` y `docs/CONTINUITY_0986.md`.

# Xactora Engine 0.9.85 — Skeletal Pose Allocation Efficiency (candidata)

- Auditoría física 0.9.84 aprobada por operador (`passed:true`, `validationError:null`). El núcleo calcula matrices directamente desde TRS interleaved y evita copiar rest/consultar tracks descartados en mezcla anidada. A/B 50 poses de 55 articulaciones P50 2,383→2,001 ms; 256 articulaciones 9,794→8,489 ms. P95 de 128 con mezcla anidada regresó. Buffers y métricas de poses idénticos; JS productivo −27 B, gzip9 por archivo del núcleo +15 B. Sin dependencias, nuevos módulos productivos ni cambios WGSL.
- 888/888 Node, 265 sintaxis, 31 focalizados, DOM/Assets Layout/Virtual Layout código 0; no repetición del estrés opcional de historial. Ver `docs/EDITOR_0985.md` y `docs/CONTINUITY_0985.md`. Pendiente validación física 0.9.85, consolidación y resto del backlog general. AGENTS.md intacto.

# Xactora Engine 0.9.84 — Transform Allocation Efficiency (candidata)

- Auditoría física 0.9.83 aprobada por operador (passed true, validationError null). Transform TRS y compose escriben en buffers existentes; conserva precisión, matrices y dirty propagation. A/B 10000 actantes P50 3,317→1,873 ms; una medición pequeña preliminar regresó. Sin módulos productivos nuevos ni shaders.
- Test DOM identifica la captura del canvas en vez de la última captura global, sin cambios de producción. Código productivo +381 B. 887/887 Node, 265 sintaxis, DOM/Assets Layout/Virtual Layout código 0, historial 144 operaciones. Ver `docs/EDITOR_0984.md` y `docs/CONTINUITY_0984.md` para resultados y límites; pendiente GPU física 0.9.84 y backlog restante.

# Xactora Engine 0.9.83 — GLB Geometry Packing & Streaming Regression (candidata)

- Auditoría física 0.9.82 aprobada. El importador del núcleo empaqueta directamente atributos GLB y calcula una vez la normal de cada cara; conserva validaciones, winding, UV2, presupuestos y formato. A/B 300000 vértices P50 170,044→120,604 ms; sin normales authored 133,411→104,789 ms. Sin cambios en shaders, API, dependencias ni nuevos módulos productivos. JS productivo +173 B.
- Regresión de streaming GLB: 24 round trips, 28800 updates, presupuesto respetado y bytes contabilizados de fuente/GPU a cero al liberar. GPU simulada, no certificación física ni mundo grande.
- 885 Node, 265 sintaxis, Assets Layout y Virtual Layout código 0. DOM: código 0 en la segunda ejecución completa, sin modificar la prueba. GPU física 0.9.83 pendiente; AGENTS.md intacto. Ver `docs/EDITOR_0983.md` y `docs/CONTINUITY_0983.md`.
- Backlog general abierto; mantener autorizaciones específicas, consolidación y gates pendientes.

---

# Xactora Engine 0.9.82 — Descriptor & Texture Ownership Consolidation (candidata)

- Operador aprobó 0.9.81; regresión Chromium DOM original repetida completa código 0. Reusar descriptores de malla dentro de la operación de dependencias, sin caché persistente; 24→12 lecturas en prueba de 12 modelos, P50 15,200→11,706 ms.
- Núcleo RGBA síncrono reutiliza propiedad de mips generados, conserva copia defensiva del input (incluye Buffer). Copias redundantes de commit 5592404→0 B para 1024²; memoria residente y píxeles idénticos. JS productivo +463 B. No dependencia, módulo productivo ni cambio de formato.
- 882/882 Node, 265 JS sintaxis (dos benchmarks MJS comprobados aparte), Chromium DOM completo, Assets Layout y Virtual Layout código 0; 144 operaciones de historial y 100 ciclos de modelos/materiales/texturas compartidas. Ver EDITOR_0982.md y CONTINUITY_0982.md para resultados, límites y backlog. GPU física 0.9.82 pendiente. AGENTS.md intacto.

---

# Xactora Engine 0.9.81 — Single-pass GLB Import (candidata)

- 0.9.80 aprobada físicamente por operador. 0.9.81 elimina el segundo análisis JSON en ProjectResources; el importador admite la fuente y resuelve materiales mediante preparación interna, sin caché nueva.
- A/B Node con GPU simulada: 2→1 análisis por carga; P50 1,625→1,180 ms (36,7 KB), 9,030→4,433 ms (633 KB), 50,931→30,042 ms (3,15 MB, metadata sintética). JS productivo +963 B. El presupuesto agregado ahora incluye la fuente GLB mientras se preparan texturas vinculadas; posibles rechazos cerca del límite.
- 879 Node, 265 sintaxis, Assets Layout y Virtual Layout código 0; Chromium DOM parcial por límite de ejecución. GPU física pendiente. Ver docs/EDITOR_0981.md y docs/CONTINUITY_0981.md. AGENTS.md intacto.
- Siguiente: completar regresión DOM, validar físicamente y medir relectura de descriptores, residencia CPU y duplicaciones restantes. Autorizaciones y tareas pospuestas vigentes.

---

# Xactora Engine 0.9.80 — Interactive Preview No-op Elimination (candidata)

- 0.9.79 aprobada físicamente por el operador (`passed:true`, `validationError:null`). 0.9.80 evita capturas 3D de vistas idénticas ya mostradas o en ejecución; conserva reintentos tras fallo y los movimientos efectivos. La cola existente identifica prioridad 2 sin materializar array temporal.
- A/B Chromium: diez eventos de rueda en el límite y diez resets neutros, 20→0 capturas interactivas; 5 MiB acumulados de salida evitada en el ensayo. GPU simulada; no implica reducción de memoria residente o FPS. JS productivo 1194681→1194900 B (+219 B); sin nuevos módulos de producción, `src/` y `tools/` intactos.
- 877 Node, 265 JS sintaxis, Chromium DOM completo, Assets Layout y Virtual Layout aprobados. AGENTS.md intacto. Ver EDITOR_0980.md y CONTINUITY_0980.md.
- Siguiente: validar GPU física 0.9.80, medir recarga de descriptores/GLB, fuentes CPU y cargas/liberaciones sostenidas; consolidar duplicaciones con evidencia. No iniciar cambios sujetos a autorización sin cumplir AGENTS.md.

---

# Xactora Engine 0.9.79 — Preview Readback & Code Consolidation (candidata)

- 0.9.78 aprobada físicamente por el operador (`passed:true`, `validationError:null`). 0.9.79 reutiliza `assetBytes`, consolida el reset de seguimiento de previews de Assets y evita su duplicación al remontar filas virtuales; copia nativa de píxeles RGBA/BGRA y conservación de alpha opaco, padding y ownership.
- A/B 256×256: P50 conversión RGBA 0,312→0,174 ms, BGRA 0,300→0,146 ms; readback GPU y número de capturas no cambian. Observador desconectado 2→1 veces por render probado. JavaScript de src/editor sin auditorías/tools 1.194.731→1.194.681 B, sin archivos productivos nuevos, `src/` y `tools/` idénticos. Ver EDITOR_0979.md.
- 877 Node, 265 JS sintaxis y benchmark MJS comprobado por separado; Chromium DOM, Assets Layout y Virtual Layout terminados con código 0 (GPU simulada). AGENTS.md intacto.
- Siguiente: GPU física 0.9.79, revisar capturas interactivas y relectura de descriptores, cuantificar fuentes CPU y cargas/liberaciones sostenidas, consolidar duplicaciones comprobadas. No eliminar funcionalidades, pruebas ni documentación para reducir tamaño artificialmente; autorizaciones específicas y tareas pospuestas siguen vigentes.

---

# Xactora Engine 0.9.78 — Persistent Viewport Camera (candidata)

- 0.9.77 aprobada físicamente por el operador. 0.9.78 persiste `editorViewport` por escena, sin guardar navegación en historial ni modificar cámaras runtime. Guardado automático de vista mediante FIFO y escritura atómica, sin serializar World ni resolver assets para cambios exclusivos de vista.
- Comparación de estrategias en 10000 actantes: cuerpo de solicitud 3009121→174 B, P50 local 125,905→47,330 ms; no A/B de versiones ni mejora global de FPS. Dos ensayos de historial de 144 operaciones, contadores constantes; heap inconcluyente.
- 876 Node, 265 sintaxis, Chromium DOM completo con estrés y layouts aprobados; GPU simulada. Consultar `docs/EDITOR_0978.md` y `docs/CONTINUITY_0978.md` para detalle, fallo inicial y limitaciones.
- Siguiente: GPU física 0.9.78, residencia de fuentes CPU recuperables y mediciones de carga/liberación en escenas grandes; backlog general abierto, autorizaciones AGENTS.md vigentes.

---

# Xactora Engine 0.9.77 — Resource Residency Efficiency (candidata)

- 0.9.76 validada físicamente por el operador; 0.9.77 optimiza ProjectResources sin alterar el contrato de residencia, eliminando recorrido con registro vacío y copia/ordenación de entradas retenidas. A/B de 10000 entradas conservadas P50 1,511→0,272 ms (operación aislada).
- Ensayo Chromium de 48 ediciones/Undo/Redo: contadores constantes y cinco muestras heap tras GC; incremento final 501312 B, sin diagnóstico concluyente de fugas. 874 Node, 264 sintaxis, DOM completo con estrés y layouts aprobados (GPU simulada). Ver EDITOR_0977.md y CONTINUITY_0977.md para resultados y límites.
- Siguiente: GPU física de 0.9.77, medición sostenida en escenas grandes y residencia de fuentes CPU; restantes fases abiertas. AGENTS.md intacto y autorizaciones específicas vigentes.

---

# Xactora Engine 0.9.76 — Direct Scene Serialization (candidata)

- Auditoría física de 0.9.75 aprobada (`passed:true`, `validationError:null`); 799858 triángulos, 23 draw calls. No prueba de fugas ni benchmark controlado.
- Codec compartido: generar v2 directamente en BFS, sin grafo v1 intermedio ni conversión posterior. Conservar formato, GUID, validaciones, orden, referencias y modelos nativos. Sin cambios en renderer o formatos persistentes.
- Benchmark Node A/B con semi-space de prueba ampliado: 10k P50 31,655→28,225 ms, delta heap P50 32366088→25671888 B; ejecución predeterminada muestra mayor delta heap en 10k. No es pico ni heap estabilizado; P95 de 5k no mejora. 873 Node, 263 sintaxis y Chromium DOM/Assets/Virtual Layout aprobados (GPU simulada). Ver EDITOR_0976.md para limitaciones. AGENTS.md intacto; GPU física de candidata pendiente.

---

# Xactora Engine 0.9.75 — Material Commit & Preview Efficiency (candidata)

- Dos auditorías físicas 0.9.74 aprobadas. La consola muestra 10 invalidaciones selectivas y 139 misses de preview; no atribuirlos a un fallo de dependencias sin más evidencia.
- El Inspector omite guardados sin cambios efectivos, conserva el mismo mapa sin otra lectura raster y registra la comparación únicamente tras éxito explícito. Reutiliza los valores de los controles y el guardado existente. Los cambios reales mantienen validación, escritura y previews.
- Recuperar prioridad de miniaturas visibles al reanudar la cola tras invalidación, sin esperar otro evento de intersección. No cambia criterio de dependencias ni política de prewarm.
- A/B Chromium: 40→0 llamadas de guardado ante 40 confirmaciones idénticas; mismo mapa 1→0 guardados. Reintento tras rechazo probado. 872 Node y 262 sintaxis, layout virtual y Assets aprobados; ver estado DOM y límites en EDITOR_0975.md. GPU física pendiente. AGENTS.md, src/ y tools/ intactos; sin dependencias nuevas.

---

# Xactora Engine 0.9.74 — Unified Virtual Asset Pickers & Color Editing (candidata)

- Auditoría física 0.9.73 del operador aprobada (`passed:true`, `validationError:null`). No atribuir cambios de tiempo GPU a la versión sin controlar viewport y carga.
- Muestras cuadradas de color base, especular y emisión con selector nativo y conversión sRGB/lineal reutilizando el núcleo. Preserva alfa, HDR de canales no modificados y edición numérica. Un único commit por cambio confirmado.
- Modelos GLB y mallas usan el selector virtual compartido existente. Elimina diálogo y selects separados; carga modelo sólo al confirmar, cancela y libera recursos temporales. Materiales, mapas, audio, scripts, prefabs y actantes conservan el mismo mecanismo. Pruebas con 10k entradas de modelos/materiales/texturas: máximo 32 filas montadas en el viewport probado.
- Referencias de assets de historial: un recorrido principal, sin tres arrays completos temporales; preserva orden de descubrimiento, filtros y codec v1/v2. Benchmark aislado de 10k P50 4,716→3,788 ms (19,7%).
- 872/872 Node, DOM completo, Assets Layout y Virtual Layout aprobados; GPU simulada en Chromium. Primera ejecución Node detectó metadata de versión del auditor independiente desactualizada; corregida, repetición aprobada. GPU física 0.9.74 pendiente. Sin cambios en src/, tools/, AGENTS.md ni dependencias. Ver docs/EDITOR_0974.md y CONTINUITY_0974.md.

---

# Xactora Engine 0.9.73 — Material Swatches & Snapshot Efficiency (candidata)

- Auditoría física 0.9.72 aprobada: `passed:true`, `validationError:null`. Las tandas de previews no identifican su operación de origen; no comparar tiempos de GPU/heap sin controlar viewport y carga.
- Muestras de mapas asignados: reutilizar imagen raster existente de Assets o lectura acotada por ID, sin archivos nuevos, otra caché o textura GPU. Reutilizar una lectura para slots con el mismo ID; mantener selector virtual y fallback por nombre. Color base/specular/emisión con muestra sRGB de valores lineales, HDR recortado sólo en la muestra, sin guardados extra.
- Capturas: comprobación de tamaño UTF-8 por límite seguro de longitud, Blob sólo en casos ambiguos. Límite 8 MiB intacto. Benchmark de 5000 actantes P50 9,842→7,380 ms, no mide heap ni FPS; 10k usa fallback.
- 871/871 Node, 261 sintaxis y DOM/Assets/Virtual Layout código 0. GPU física 0.9.73 pendiente. `src/`, `tools/` y `AGENTS.md` intactos, sin dependencias nuevas. Ver `docs/EDITOR_0973.md` y `docs/CONTINUITY_0973.md`.

---

# Xactora Engine 0.9.72 — Selective Preview Invalidation (candidata)

- 0.9.71 aprobada en auditoría WebGPU física del operador y regresión DOM completa reejecutada. No comparar tiempos con 0.9.70 sin controlar viewport y visibilidad.
- Invalidación selectiva de miniaturas 3D y estados de preview al editar material sin modificar mapas; reutiliza `.xac`, descriptores y resolución de fuente de caché existente. Conserva invalidación global ante cambios de enlaces o fallo de consulta. Fixture disco: 41→5 candidatos invalidados; Chromium: 63→2 canvas 3D descartados. No es una medición de FPS ni latencia integral.
- 870/870 Node y 260 sintaxis aprobados; pruebas focalizadas de servicio 39/39 y layout Assets aprobadas. Ver `docs/EDITOR_0972.md` para estado completo de regresiones. Sin cambios en src/ ni AGENTS.md, sin nuevas dependencias ni módulos de producción.

---

# Xactora Engine 0.9.71 — Editor Transaction & History Optimization (candidata)

- Auditoría WebGPU física del operador 0.9.70: `passed:true`, `validationError:null`, incluidos preview, audio e input sintético. Muestra de 799858 triángulos, 23 draws, CPU submit 0,620 ms, GPU instrumentada 0,983 ms, frame 16,565 ms; no benchmark controlado ni certificación móvil.
- Reutilizar JSON de transacción validado para autoguardado y Undo/Redo. Evitar recorrido JSON redundante en transporte y retención de un documento completo como trabajo pendiente en esa ruta; conservar contrato HTTP, FIFO, rollback, GUID, límites y adaptadores de prueba. No se modifica servidor ni codec.
- A/B Node 22: preparación de solicitud con 10.000 actantes, mediana 34,405 → 16,869 ms; P95 44,958 → 33,621 ms. Bytes de payload idénticos. No mide disco, red, FPS ni heap total.
- 869/869 tests Node, 260/260 sintaxis. Chromium DOM parcial: FIFO, TRS, Undo/Redo, materiales y controles comprobados antes del límite externo de ejecución; suite completa no certificada. GPU física 0.9.71 pendiente. `src/`, `tools/` y `AGENTS.md` idénticos; sin dependencias nuevas. Ver `docs/EDITOR_0971.md` y `docs/CONTINUITY_0971.md`.

---

# Xactora Engine 0.9.70 — Editor Optimization & Consolidation

- Selección incremental de actantes/Assets/Escenas, sin remontar filas dentro de la ventana virtual; expansión/reveal y cambios estructurales mantienen la reconstrucción necesaria. TRS usa los vectores actuales y conserva controles DOM, historial, validación y autoguardado.
- Material: un botón de asignación y uno de retirada por slot, reutilizando el diálogo virtualizado existente. El Inspector resuelve sólo IDs asignados mediante `textureAssets` acotado; catálogo completo únicamente al abrir el selector. No cambia `.mat`, manifest, GUID, WGSL ni ownership GPU.
- Cola de previews: admisión especulativa de hasta 16 pendientes (visible/seleccionado tienen prioridad y pueden añadir trabajos), relleno progresivo mediante iteradores existentes; audio conserva activación por gesto, auditoría nativa e input se importan bajo demanda en el mismo botón.
- `AGENTS.md` intacto byte por byte, `src/` idéntico a 0.9.69. Sin nuevos módulos JS/dependencias. Ver `docs/EDITOR_0970.md`, `docs/CONTINUITY_0970.md`.

---

# Xactora Engine 0.9.69 — Asset Inspectors & Unified Audit

- Inspector inspirado en documentación oficial PlayCanvas: preview automático, material por secciones, datos geométricos de sólo lectura, mouse/teclado sin sliders. Texturas raster: zoom y pan de canvas limitado, sin texturas GPU nuevas. KTX2 no tiene preview raster. Operaciones de archivo trasladadas a menú contextual de assets, sin duplicar menús ni perder reemplazo/renombrado.
- Ayuda → Auditar editor ejecuta memoria antes/después, audio nativo, input sintético y la suite nativa editor en la misma consola; no abre diálogo. Laboratorios City/Mountain/Character/Lighting siguen independientes por URL, no ejecutados automáticamente. Próximos gates del editor integrados al mismo comando.
- GPU física 0.9.68 aprobada en consola del operador (incluido Specular 6457 y Glossiness 41168 píxeles). 0.9.69 sin cambios en `src/`, sin nuevas dependencias. Ver docs/EDITOR_0969.md y CONTINUITY_0969.md.

- Documentación: AGENTS.md queda reservado a reglas generales y edición exclusiva del usuario; contratos anteriores trasladados a docs/PROJECT_DECISIONS_HISTORY.md. Resultados finales: 868/868 Node, 259 sintaxis y DOM/assets/virtualización Chromium con código 0; GPU/LocalStorage simulados, GPU física 0.9.69 pendiente.

---

# Xactora Engine 0.9.68 — Material & Memory Consolidation

- Validación especular compartida por material JSON y renderer; índices descriptivos del buffer sin modificar ABI WGSL. Recetas residentes sin procedencia GLB; el servicio de proyecto preserva metadatos e identidad al guardar. No cambia la autoridad `.mat`, sincronización diferida de escenas ni reimportación.
- Backing compacto sin pérdida en perfil pequeño; deduplicación exacta de fuentes compactadas y reducción de asignaciones temporales al generar mips. Sin modificar formato GPU ni resultados de mipmaps.
- Diagnóstico de memoria bajo demanda en motor/editor y auditoría nativa. Reglas permanentes de residencia mínima y medición en AGENTS.md. 868/868 Node, 259 sintaxis, DOM completo y layouts aprobados (GPU/LocalStorage simulados). GPU física y móvil pendientes. Ver docs/EDITOR_0968.md y CONTINUITY_0968.md.
- Mantener historial y geometría necesarios, sin paging especulativo; invalidación fina de previews y presupuesto total de heap pendientes de medición. Build, networking y streaming remoto pospuestos.

---

# Xactora Engine 0.9.67 — Materiales autoritativos y workflows especulares

- `.mat` es SSOT de propiedades. `.xac` registra identidad/ruta; `scene.json` mantiene el manifest derivado de recursos usados, sin procedencia GLB voluminosa. Actualizar escena activa al editar, y escenas cerradas sólo al abrir; refrescar recursos residentes y previews afectados. Texturas/mallas incluyen ID, nombre de archivo y ruta en el manifest. No watcher continuo.
- Importación GLB conserva identidad authored cuando es válida y única para el registro, y fallback persistente; conserva GUID original del material. Reimportación explícita compatible restablece sus `.mat`, incluso con GLB idéntico; preservar referencias, validar antes de escribir, rollback ante fallos ordinarios. Layout, nombres, IDs y bytes de imágenes deben seguir siendo compatibles.
- Specular y Specular Glossiness integrados en importador, Inspector, materiales y PBR WGSL; dos mapas opcionales, canales alpha lineal y RGB sRGB, sin segundo renderer. Mantener metadata de extensiones no renderizadas. Materiales especulares avanzados excluidos del impostor convencional. GPU física pendiente; nuevo gate `preview3D.specularVisual`.
- Build del juego (unificación/minificación de scene.json), networking, servidores y streaming pospuestos. No nuevas dependencias ni migración automática. Ver docs/EDITOR_0967.md y CONTINUITY_0967.md.
# Validación: 864/864 Node, 259 sintaxis, Chromium editor-dom final y layouts aprobados; GPU física pendiente.

---

# Xactora Engine 0.9.66 — Identidad y metadatos de materiales GLB

- Extraer cada material GLB a .mat v1 con GUID/ID fuente o ID persistente de registro, defaults, mapas ausentes, extensiones, extras y procedencia de texturas; preservar original y compartir el material por descriptor. Si una primitiva no declara material, generar uno implícito compartido. Colisiones de identificador no fusionan assets. Inspector muestra GUID y datos fuente plegables, mantiene PBR activo editable y autoguardado. Preservar procedencia al guardar, sin copiarla al manifest derivado de escena.
- Extensiones avanzadas, UV/sampler y doubleSided preservados como datos, no implementados visualmente. No se cambia ABI WGSL ni render loop. Mantener restricciones de importación para extensiones requeridas/formatos/rangos no soportados. Sin dependencias nuevas; no migración automática de .mat históricos.
- Networking, servidor autoritativo y Pixel Streaming en standby por decisión del operador. Ver docs/EDITOR_0966.md y docs/CONTINUITY_0966.md.

- Validación: 861/861 Node, 259 sintaxis, Chromium editor-dom final y layouts assets/virtual aprobados. GPU física pendiente.

---

# Xactora Engine 0.9.65 — Filtros flotantes, interruptores y auditoría de simplicidad

- Filtros de búsqueda superpuestos sobre árbol sin desplazar filas ni modificar scroll, interruptores booleanos nativos con CSS común para autoría y diagnósticos, expansión/contracción recursiva desde menú contextual. Sin cambios de escena o historial; filtro revela coincidencias temporalmente.
- Limpieza de validación de creación/pegado, botones de gizmos, pickers de audio/scripts, cierres inactivos, campo de selección histórico, cuatro imports obsoletos y metadata de versión de auditorías. Conserva API y compatibilidad. No nuevo JS de producción, dependencias, procesamiento por frame ni cambios de núcleo/herramientas. Ver docs/EDITOR_0965.md y CONTINUITY_0965.md.
- 859/859 pruebas Node, 258 sintaxis, regresión Chromium completa, assets/layout y virtualización aprobadas. Grafo estático 258 módulos/1054 relaciones literales, sin ciclos, destinos relativos ausentes ni imports sin referencia detectados; revisión no exhaustiva de alcanzabilidad. GPU/LocalStorage simulados. 41 switches de diagnóstico comprobados sin ejecutar GPU; 10000 actantes/assets. No se recibió auditoría física nueva desde 0.9.62. START 8918, ZIP sin validation/.

---

# Xactora Engine 0.9.64 — Menú compartido y búsqueda avanzada de jerarquía

- Base 0.9.63 SHA-256 `cedbb8e69f9ddfc65ffe5e4e2a9c9d0c727c90b912a4a8548e0298060c82cddf`. No se recibió JSON de auditoría nativa del operador en esta solicitud. Cambios exclusivamente de editor: no nuevo gate GPU.
- Barra +, texto, lupa con filtros. Smart Search por tokens, insensible a mayúsculas/diacríticos, y subcadena literal opcional; nombre/tags/GUID activos por defecto, componente/script seleccionables, seleccionar/deseleccionar todos. Catálogo real de scripts authored por ID, actualización bajo demanda al abrir/activar, cambio de escena, picker, refresh y renombrado; no leer código ni ejecutarlo. Preserva ancestros, contador, colapso y virtualización. No guarda preferencias en escena ni añade trabajo por frame.
- Una única definición de creación y ContextMenu compartidos por botón + y Nuevo actante contextual; sin catálogo HTML duplicado. Retirar Añadir componente y Prefab sólo de clic derecho, mantener Inspector y Edición. Menú con cierre al repetir +, teclado y límites de viewport. Sin modificar acciones de autoría existentes.
- Validación final: 857/857 Node y 258/258 sintaxis, Chromium editor-dom final código 0; virtual-layout y assets-layout código 0. Búsqueda real por componente, tags, script/renombrado, palabras y campos combinados, selector todos, orden de toolbar, ausencia de opciones retiradas, toggle +, persistencia de disco intacta; regresiones del editor aprobadas. Virtualización 10000 actantes/10000 assets con máximo 53 filas de árbol y 84 de assets montadas en el ensayo. WebGPU/LocalStorage simulados, DOM/HTTP/disco/física CPU/Web Audio reales. GPU física 0.9.63/0.9.64 pendientes.
- JS producción sin auditorías: src 810954 B y tools 103414 B idénticos byte a byte; editor 229439→233025 B (+1,563%), total 1143807→1147393 B (+0,314%). Grafo léxico 258 módulos/1048 relaciones sin ciclos/imports relativos ausentes. Cero dependencias/módulos JS nuevos. Revisión focalizada, no certificación exhaustiva. Ver docs/EDITOR_0964.md y docs/CONTINUITY_0964.md. START 8918, ZIP sin validation/. No retomar funcionalidades pospuestas ni BUILD externo sin autorización.

---

# Xactora Engine 0.9.63 — Autoguardado del proyecto y menú contextual en cascada

- Base 0.9.62 SHA-256 `0b96d459d3d7228d3a1a28801080fe095907bc9f5aae384885f1b5ac298cd057`. Auditoría nativa del operador aprobada: sceneManager, npcTags, pointerLockInput y todos los gates anteriores true; validationError null. 14 registradas, 13 visibles, 799858 triángulos enviados, 23 draws, cero draws de sombras; CPU envío .935 ms, GPU instrumentada .262144 ms, frame 16.625 ms a 819×470. Muestra aislada, no benchmark.
- Inspector de proyecto: autoguardado de descripción al confirmar edición y escena inicial al cambiar select; parches independientes en FIFO `ProjectSession`, snapshots de configuración, disquete global durante todas las escrituras. Sin botones Guardar/Convertir, sin migración de proyecto legacy, sin recarga del Inspector al responder. Error explícito y rollback de campo confirmado si sigue vigente, no sobrescribir edición más nueva. No tocar escenas al guardar metadatos. Conversión de servicio anterior conservada por compatibilidad, sin UI.
- Menú contextual en cascada independiente del toolbar y del scroll virtualizado. Iconos de tema, grupos de creación 3D/audio/cámara/luces, componentes derivados del Inspector, prefab, renombrar, activar/desactivar, encuadrar, copiar/pegar, duplicar y eliminar. Hover/teclado, posición dentro de viewport, cierre fuera/Escape, acciones reales. Copiar/pegar interno por proyecto mediante codec y recursos existentes; TRS local, tags, GUIDs nuevos, recursos compartidos, validación, undo/redo y autosave; sin clipboard de SO, sin duplicación GPU. Sólo funcionalidades soportadas. No añadir trabajo por frame.
- Corrección de navegación: selección de fila de escena ya no bloquea el doble clic al cancelar previews; el árbol espera la liberación del estado temporal y la apertura usa la acción protegida. Una regresión ampliada reprodujo el doble clic perdido, se corrigió la causa y la ejecución final aprobó. Una captura focalizada inicial falló por comprobar el Inspector antes de que terminara la selección asíncrona del proyecto; prueba corregida esperando el control real. Captura final y revisión visual aprobadas.
- Pruebas finales: 856/856 Node, 258/258 sintaxis; editor-dom completo, assets-layout y virtual-layout código 0. Autoguardado con respuesta detenida y disquete visible, fallo inyectado y recuperación, escena inicial sin abrir otra escena, copia/pega y componentes, creación de hijo, menú de tres niveles, teclado y bordes, disco y escena restaurada, regresiones previas. DOM/HTTP/disco/física CPU/Web Audio reales; WebGPU/LocalStorage simulados. GPU física 0.9.63 pendiente; no nuevo gate GPU porque núcleo intacto.
- JS de producción excluyendo editor/audits: src 810954 B y tools 103414 B idénticos byte por byte, editor 221902→229439 B, total 1136270→1143807 B (+0,663%). Grafo léxico de 258 módulos/1046 relaciones, 0 ciclos/imports relativos ausentes detectados. Un nuevo módulo UI, ninguna dependencia, ningún shader/codec/paso GPU modificado. Revisión focalizada, no certificación exhaustiva de código muerto. Ver docs/EDITOR_0963.md y docs/CONTINUITY_0963.md. Puerto 8918; ZIP sin validation/. BUILD monofichero y herramientas externas pendientes de autorización; funcionalidades pospuestas no retomadas.

---

# Xactora Engine 0.9.62 — Escenas de runtime, NPC, tags y proyecto XAC

- Base 0.9.61 (SHA-256 `0ff00f280ae2d5080b5fd1890ebe50a8288667a465cbdd07126493c5c0d4d683`). El operador aprobó auditoría WebGPU nativa 0.9.61: touchControls y gates anteriores true, validationError null; 799858 triángulos, 23 draws, GPU instrumentada 0.32768 ms, CPU envío 1.285 ms, frame 16.545 ms a 1061×470. Muestra individual, no benchmark.
- `engine.scenes`/`SceneManager`: carga documento v1/v2, URL asíncrona limitada a 8 MiB con AbortController, reemplazo o aditiva, descarte de documento inválido antes de sustituir, selección de cámara, unload/clear, sólo raíces gestionadas. Hasta 10000 actantes gestionados; usa codec y mismo World. Recursos compartidos suministrados y poseídos por consumidor; no cargador de proyectos ni assets automático. `prepareScripts` opt-in sólo registrados; libera scripts/física/audio de actantes destruidos. Cancelación al perder dispositivo/Stop de editor; no promete rollback de efectos arbitrarios de scripts ni cleanup que lance excepciones. 
- Tags persistentes de actantes, OR/AND, sensibilidad de mayúsculas, búsqueda bajo demanda; límite 128 etiquetas únicas de hasta 128 caracteres, rechazar vacías, comas, controles y espacios extremos. NPC `npc` habilitable indica control IA, excluye input humano y seguimiento legacy de jugador; API manual de Character Controller intacta. Camera Controller explícito independiente. Sin NavMesh, pathfinding, avoidance ni decisiones IA.
- Pointer Lock opt-in en canvas, requiere gesto y permiso; eventos relativos de mouse sin duplicar movimiento, soporta retorno Promise y legacy, limpia al cancelar/perder foco/salir/Stop/dispose. Botón durante Play. Auditoría sintética, no certificación OS.
- Nuevos proyectos `<nombre>.xac` JSON en raíz, mismo registro y directorios `assets/`, `scenes/`. Lectura legacy `project.json`, conversión explícita por hardlink sin sobrescritura y eliminación del nombre antiguo (requiere filesystem compatible). Nunca migrar automáticamente. Apertura carpeta o archivo. Padre de proyecto en pestaña Escenas, inspector con nombre/ruta/formato/coordenadas/cantidad y descripción/escena inicial editables. Cola y escritura atómica existentes. Menú contextual: renombrar, duplicar, eliminar, activar/desactivar, encuadrar, guardar prefab y crear hijos; reusar comandos, respetar protecciones de autoría.
- Se trasladaron examples y fixtures completos a `editor/audits/`, accesibles desde Ayuda, redirección HTTP 308 de `/examples/*`, inicio raíz editor. No se duplican fixtures ni se eliminan auditorías. Las páginas técnicas siguen separadas del viewport activo para aislar pruebas. Actualizados imports y rutas de tests.
- Pruebas: 854/854 Node, 257/257 sintaxis. 57 focalizadas nuevas/relacionadas; 84 focalizadas previas a últimos ajustes. Chromium editor-dom completo, assets/layout y virtualización (10k actantes/assets) código 0; nuevo flujo `.xac`, raíz/Inspector, menú duplicar/eliminar, tags/NPC, búsqueda y disco. Primera regresión DOM falló por versión estática 0.9.61 en ayuda; corregida a 0.9.62, segunda ejecución completa aprobó. GPU/LocalStorage simulados; DOM, HTTP, disco, física CPU reales. Nuevos gates `sceneManager`, `npcTags`, `pointerLockInput` pendientes de ejecución nativa del operador. No se midió FPS adicional, RAM física ni captura de mouse OS real.
- Sin nuevas dependencias. Código JS de producción sin auditorías: src 801493→810954 B, editor autoría 212822→221902 B, tools 100375→103414 B; total 1114690→1136270 B (+1.94%). Auditorías trasladadas 553297→553729 B. Revisión focalizada, no certificación exhaustiva de código muerto. START 8918. ZIP sin validation/.
- Pendiente de autorización: BUILD.bat y único JS minificado en src/build; requiere bundler/minificador probado (propuesta esbuild build-only), workers y recursos de código embebidos, conservar una sola clase y validar ambos modos de entrada. No hay bundle ni BAT falsamente funcional en esta entrega. Animaciones automáticas, Root Motion, IK y prefabs vinculados/overrides pospuestos; JS authored no autorizado.

---

# Xactora Engine 0.9.61 — Entrada táctil de gameplay

- Base 0.9.60, SHA-256 `ae7c3612929098e66b2f68073b09b9076ca67123098cc7d368e9c9e49e150d2f`. La auditoría nativa 0.9.60 no fue recibida; se conserva el resultado previo de 0.9.59, no se declara otra aprobación física.
- Input: `setTouchControls(true/false)` opt-in en canvas enfocable. Roles fijos por contacto: mitad izquierda stick flotante X/Z (radio CSS 12–64 px según área, zona muerta radial 15%, magnitud acotada a 1), mitad derecha vista, esquina inferior derecha (último 25% en ambos ejes) salto por flanco. Tres roles simultáneos, no reasignar al cruzar zonas, ignorar contactos extra. Prioridad teclado, stick táctil activo, gamepad. Deltas de vista consumidos una vez; limpiar al soltar/cancelar/perder captura/foco, ocultar documento, Stop o dispose. No añadir listeners de otro sistema; reutilizar eventos Pointer, Input y lectura por paso físico/render existentes. `touch-action` se restaura al deshabilitar; no bloquear la página fuera del canvas.
- Camera Controller: Free Fly/WASD Fly admiten stick analógico y vista táctil, sin exigir RMB en touch; mouse conserva contrato. First Person/Third Person/Orbit admiten arrastre de vista. Fixed/Top Down/Look At no consumen vista táctil. Cámara de vuelo consume movimiento humano cuando corresponde; NPC/solver intactos. Sin pinza, vuelo vertical táctil, cámara gamepad ni UI de juego personalizable. No modificar codec ni renderer. Editor sólo habilita en Play/Resume, deshabilita en Pause/Stop; guías generales no interactivas en puntero grueso, acciones dependen de los componentes activos. Dos entradas públicas 0.9.60 conservadas.
- Pruebas: 847/847 Node (17 focalizadas en tests/input.test.js); 255/255 sintaxis. Chromium editor-dom completo código 0: PointerEvents sintéticos en canvas real, movimiento/salto, Pause/Resume, Stop conserva archivo byte a byte, regresiones anteriores sin errores de página reportados. Assets/layout y virtualización código 0. Runtime-entry código 0 con emulación CDP de tres contactos simultáneos, movimiento, delta de vista, salto único, cancelación/liberación y restauración CSS; prueba de navegador real emulado, no teléfono físico. Navegador usa puente de módulos de pruebas; HTTP/disco/física CPU/Web Audio reales en editor, GPU/LocalStorage simulados. Gate `touchControls` sintético en auditoría editor, aún no ejecutado en GPU física. No medir FPS, latencia táctil ni RAM física en este incremento.
- Grafo léxico de imports literales 255 módulos/1035 relaciones, sin ciclos ni destinos relativos ausentes tras normalizar query/fragment de URL. Núcleo JS 798295→801493 B, editor 211415→212822 B, tools 100375 B iguales; total 1110085→1114690 B (+0.415%). Sin nuevos módulos JS, dependencias, gestores, shaders o pasadas GPU. Revisión focalizada, no prueba exhaustiva de código muerto. START 8918, ZIP sin validation/.
- Próximo F: locomoción y selección de animaciones Idle/Walk/Run/Jump reutilizando Animation y Character Controller; luego integración de juego, navegación y exportación. Prefabs vinculados/overrides y ejecución externa de JS permanecen pospuestos. Certificación móvil y estabilidad larga abiertas.

---

# Xactora Engine 0.9.60 — API pública y dos entradas de carga

- Auditoría WebGPU nativa 0.9.59 aprobada por operador en dos ejecuciones: `cameraCollision:true`, `cameraControllers:true`, `passed:true`, `validationError:null`, GUIDs y liberación correctos. Ambas 799.858 triángulos, 23 draws, 0 draws de sombras; GPU instrumentada 2,097152/1,048576 ms a 1007×470/1061×470 respectivamente; CPU envío 0,880/1,125 ms. Muestras aisladas, sin inferir cambios sistemáticos.
- Clase principal real `xactoraengine` (minúsculas), exportada por `src/engine.js`. Construcción `new xactoraengine()` y `await init(canvas, options)`; `create(canvas, options)` comparte la inicialización. Alias `Engine` apunta a la misma clase por compatibilidad; se mantiene construcción avanzada con dispositivo GPU suministrado. Rechazo de doble inicialización, uso prematuro de start/input, dispose durante inicialización y limpieza de errores. No solicitar GPU al construir sin argumentos.
- Entrada clásica opcional `src/xactoraengine.global.js`: `xactoraengineReady` Promise de importación nativa, expone `globalThis.xactoraengine` y entrega exports auxiliares. Sin import en código consumidor clásico, sin bundle ni dependencias, sin duplicar implementación o carga en el mismo origen. Esperar disponibilidad e init; no es carga síncrona de módulos, conservar árbol src y rutas relativas. No ejecutar scripts authored del editor.
- README de producto incorpora el logo oficial existente (180 px en HTML, sin duplicar asset) y ambos ejemplos. Editor, demos, pruebas y referencias de API documental usan el nombre canónico. Historial CHANGELOG preservado. No cambia codec, shaders, renderer, cámara ni física.
- Validación: 844/844 Node, 255 sintaxis, 16 pruebas focalizadas lifecycle; test HTTP real de script clásico, módulo y logo; Chromium runtime-entry mediante puente de import map, clase idéntica, carga repetida, helpers y logo original decodificado 1024×1024. Navegación HTTP Chromium bloqueada por el entorno (ERR_BLOCKED_BY_ADMINISTRATOR), no afirmar carga HTTP real en Chromium; HTTP se comprueba aparte en Node. Editor DOM, assets y virtualización alcanzaron sus comprobaciones finales sin errores reportados, GPU/LocalStorage simulados. Test inicial lifecycle falló por fixture que esperaba una microtarea de más; corregido para verificar antes de completar init. Auditoría física 0.9.60 pendiente.
- Grafo léxico 255 módulos, 1035 relaciones, 0 ciclos o imports relativos ausentes detectados. JS núcleo 796639→798295 B, editor 211401→211415 B, tools 100375 B iguales; total 1108415→1110085 B (+0,151%). Un módulo nuevo de entrada de 305 B; sin nuevos managers, dependencias o pasos GPU. No medición de FPS para este cambio de arranque. START 8918, ZIP sin validation/. Próximo F/I: touch y locomoción/animación; prefabs vinculados/overrides y scripts externos pospuestos.

---

# Xactora Engine 0.9.59 — Colisiones de cámara para mundo abierto y README de producto

- Auditoría WebGPU nativa 0.9.58 aprobada por operador: `cameraControllers:true`, `cameraFollow:true`, todos los gates anteriores, `validationError:null`, `released:true`, `passed:true`. 1061×470, 799.858 triángulos, 23 draws, 0 draws de sombra y 1 vista cacheada; CPU envío 1,165 ms, GPU instrumentada 1,048576 ms, intervalo 16,530 ms. Muestra individual; no atribuir cambios entre sesiones al código.
- Third Person/Orbit con colisión opt-in consulta el estado físico actual. SphereCast más cercano (sin ordenar todos los impactos), filtro previo de jerarquías cámara/target y broad phase acotada para dinámicos/compound. Se reutiliza Physics y PhysicsStreaming. Región desconocida no se considera vacía: prefijo residente conservador, sin I/O adicional desde cámara. Retracción inmediata, recuperación exponencial acotada y estado escalar transitorio. No resuelve toda penetración inicial ni CCD entre poses; anclas físicas siguen bajo control del juego. Codec, Inspector, Character Controller y renderer intactos. No activar scripts externos ni prefabs vinculados/overrides.
- A/B CPU 502 colliders dinámicos, 150 warmup y 600 medidas por versión alternadas: candidatos 502→2 (-99,60%), P50 .364388→.175053 ms (-51,96%), P95 .481244→.282274 (-41,34%), P99 .756388→.355545 (-52,99%). Igual impacto 1,6 m. No extrapolar a FPS, GPU ni móvil. Conserva recorrido O(N) de índice/dinámicos.
- 842/842 Node, 254 sintaxis, 42 focalizadas; Chromium DOM completo código 0, incluida prueba nueva de collider runtime movido y Stop byte-idéntico; assets y virtualización código 0. Una corrida larga interrumpida por timeout del entorno tras scripts; corrida final completa aprobada. Dos intentos de reproducción aislada de gate necesitaron renderer/root del fixture; fixture completo aprobó con CPU/renderer stub. GPU y LocalStorage simulados en DOM, física/HTTP/disco/DOM/Web Audio reales, RAF simplificado. `cameraCollision` nuevo gate nativo pendiente física. Grafo léxico (incluye imports dinámicos literales) 254 módulos, 1032 relaciones, 0 ciclos/destinos relativos ausentes. Núcleo 794.501→796.639 B, editor 210.028→211.401 B, tools 100.375 B iguales; total 1.104.904→1.108.415 (+0,318%). Sin nuevos módulos JS, dependencias, managers o pasadas GPU.
- README centrado en alcance, capacidades y limitaciones, arranque, API y arquitectura. Detalles históricos únicos del antiguo README se preservan en apéndice de CHANGELOG. No añadir futuras notas de release al README. Ver `docs/EDITOR_0959.md` y `docs/CONTINUITY_0959.md`. Siguiente touch/locomoción e integración de juego, no descuidar validación móvil. START 8918. ZIP sin validation/.

---

# Xactora Engine 0.9.58 — Controladores independientes

- Solicitud explícita del operador: Character Controller sólo movimiento físico (IA/jugador); Camera Controller independiente con `target` de actante y modos Fixed, Free Fly, WASD Fly, Third Person, First Person, Orbit, Top Down y Look At. Nuevo `cameraController` opcional, fixed por defecto. El target GUID no exige Character Controller. Cámara activa en Play, Stop restaura checkpoint; catálogo virtualizado y atributos según modo.
- Reutilizar Input, Transform, Physics, loop, codec y renderer. Matemática de vuelo compartida con editor; colisión opcional Third Person/Orbit mediante sphereCastAll, dirección común a render/LOD/streaming/input. No nueva pasada GPU, módulo de producción, manager o dependencia. Cámara de vuelo consume entrada humana para evitar movimiento involuntario de personaje; IA manual intacta. Sin suavizado, pointer lock ni touch/gamepad de cámara.
- V2 GUID; referencias internas remapeadas en copias (V1 índice local convertido a GUID), externas conservadas e inertes si no resuelven. Compatibilidad de lectura anterior; cámaras 0.9.57 con followPlayer funcionan sólo sin controlador explícito. No se cambian prefabs vinculados/overrides ni ejecución de JS externo (pospuestos). No se recibió auditoría nativa 0.9.57 en este turno.
- 838/838 Node, 254 sintaxis, 42 pruebas focalizadas, editor DOM completo, assets y virtualización código 0. DOM/HTTP/disco/física CPU/Web Audio reales; GPU y LocalStorage simulados. Gate nuevo `cameraControllers` pendiente validación física. No certificación de FPS, móvil o gamepad físico. Ver docs/EDITOR_0958.md y docs/CONTINUITY_0958.md. START 8918, ZIP sin validation/.
- Siguiente F/I: suavizado opcional si se justifica, touch y animaciones Idle/Walk/Run/Jump. No reintroducir dependencia de la cámara con el jugador.

---

# Xactora Engine 0.9.57 — Cámara de seguimiento

- Operador aprobó auditoría WebGPU nativa 0.9.56 (`cameraRelativeControls:true`, `passed:true`, `validationError:null`, GUID y liberación correctos). 1061×470, 799.858 triángulos, 23 draws, cero draws de sombra, una vista cacheada; CPU envío 1,330 ms, GPU instrumentada 1,048576 ms, frame 16,005 ms. Muestra aislada; no evidencia de regresión sistemática.
- Cámara activa con `followPlayer:true` opcional y `followOffset` mundial desde el centro de la cápsula (default [0,2,-5] m). Sigue un único Character Controller activo con `playerInput:true`; no selecciona arbitrariamente entre varios. Se actualiza al iniciar simulación y después de gameplay/física, antes de streaming/render. Usa target y Transform existentes, misma dirección de cámara para input. Stop restaura checkpoint; sin seguimiento en edición o pausa. Codec v1/v2 conserva lectura de escenas anteriores; los lectores antiguos estrictos no aceptan campos nuevos. Sin referencias de prefab nuevas ni JS externo.
- `parentLocalDelta` se centraliza en math y se reexporta desde gizmos para conservar API; nuevo módulo focalizado core/camera.js, sin dependencias, manager, reloj, shader ni pasada GPU. No sigue si falta candidato único, padre singular, cámara con matriz local/solver propio o antecesora del jugador. No hay aún suavizado, órbita, obstáculos ni multijugador.
- 833/833 Node, 254 controles de sintaxis, 37 pruebas focalizadas, Chromium completo código 0 (CPU/DOM/HTTP/disco/Web Audio reales; GPU/LocalStorage simulados, RAF simplificado). Núcleo 782456→784620 B; editor 203748→205432 B; tools 100375 B; total 1086579→1090427 B (+0,354%). Grafo léxico 254 módulos/927 aristas, 0 ciclos/imports ausentes detectados. No certificación exhaustiva de código muerto ni FPS. Gate `cameraFollow` pendiente GPU física. Ver docs/EDITOR_0957.md y docs/CONTINUITY_0957.md.
- Siguiente F/I: colisión de cámara, touch y animaciones; preservar prefabs vinculados/overrides pospuestos, JS externo no autorizado. START 8918, ZIP sin validation/.

---

# Xactora Engine 0.9.56 — Movimiento relativo a cámara

- Dos auditorías WebGPU nativas 0.9.55 aprobadas por operador: `playerControls`, `passed`, liberación y GUIDs true, `validationError:null`. Misma geometría y resolución que 0.9.54: 799.858 triángulos, 23 draws, cero draws de sombras, una vista cacheada. GPU instrumentada 0,196608/0,98304 ms; frame 16,695/16,705 ms; muestras individuales, no benchmark controlado. No modificar renderer por estos datos.
- `character.cameraRelative` opcional, false/ausente conserva ejes mundo. Con `playerInput:true`, WASD/flechas/stick se orientan por cámara activa, target o frente mundial, sin afectar magnitud, salto ni solver. Una conversión compartida por paso fijo sólo si hay consumidor relativo. Sin nuevo sistema, polling en edición ni cambios de renderer. Codec v1/v2 y checkpoint conservan configuración; lectores anteriores estrictos no reconocen nuevo campo. Sin prefabs vinculados/overrides ni JS externo.
- 830/830 Node, 253 sintaxis, 49 focalizadas iniciales, Chromium completo código 0 (DOM/HTTP/disco/física CPU y Web Audio reales, GPU/LocalStorage simulados, RAF simplificado). Nuevo gate `cameraRelativeControls` reproducido con CPU/renderer stub; GPU física pendiente. Núcleo 781306→782456 B, editor 202628→203748 B, tools 100375 B; total 1084309→1086579 B (+0,209%). Grafo léxico 253 módulos/921 aristas, 0 ciclos/imports ausentes detectados; sin certificación exhaustiva de código muerto. Sin dependencias/módulos/pasadas nuevos. Ver docs/EDITOR_0956.md y docs/CONTINUITY_0956.md.
- Siguiente F/I: cámara de seguimiento, touch y animaciones. Prefabs vinculados/overrides pospuestos por operador y JS externo no autorizado. START 8918, ZIP sin validation/.

---

# Xactora Engine 0.9.55 — Control jugable de personajes

- Auditoría WebGPU nativa 0.9.54 aprobada por operador, `passed:true`, `validationError:null`; la prueba específica de audio en su dispositivo no fue enviada. Misma resolución 1061×470 que 0.9.52: 13 instancias visibles, 799.858 triángulos, 23 draws, 0 draws de sombras, 1 vista cacheada; CPU envío 1,005 ms frente a 1,125 ms (−10,67%), GPU instrumentada 0,196608 ms igual, frame 16,690 frente a 16,615 ms (+0,45%). Muestras individuales, no benchmark A/B. No modificar renderer/LOD/sombras por estos datos.
- Character Controller añade opción authored `playerInput` booleana opcional (false/ausente conserva control manual). Inspector: Control del jugador; WASD/flechas, Espacio, stick izquierdo y botón 0 de gamepad estándar índice 0. Ejes mundo LH, movimiento normalizado por solver, zona muerta radial .2 y teclado prioritario. Salto por flanco, tap de teclado entre pasos retenido una vez. Reutiliza Input, Engine, Physics y codec v1/v2, sin scripts externos, nuevos sistemas o trabajo de sondeo en edición. Sólo una muestra por paso fijo si hay controladores activos aptos; todos los opt-in comparten la entrada. Stop restaura GUIDs/configuración y descarta movimiento transitorio. Escenas anteriores compatibles al leer; motor anterior no acepta el nuevo campo estricto. No se modifica identidad/vinculación/propagación de prefabs ni overrides (pospuestos por el operador).
- 828/828 Node, 253 sintaxis, 47 pruebas focalizadas, Chromium editor completo código 0 (teclado real del navegador automatizado, DOM/HTTP/disco/física CPU y Web Audio reales; RAF de simulación simplificado, GPU/LocalStorage simulados); gamepad sólo simulado. Núcleo 779.210→781.306 B (+0,269%), editor 201.651→202.628 B (+0,484%), tools 100.375 B sin cambios; total JS 1.081.236→1.084.309 B (+0,284%). Grafo léxico 253 módulos/918 aristas, 0 ciclos/imports relativos ausentes detectados. Sin módulos, dependencias, shaders, pasadas ni managers nuevos. No es certificación exhaustiva de código muerto ni medición de FPS. Gate `playerControls` pendiente de GPU nativa (entrada sintética, no certificación gamepad físico).
- Siguiente F/I: cámara de juego y entrada relativa a cámara, controles touch, luego animación, audio automático e integración. Mantener prefabs vinculados/overrides pospuestos, no ejecutar JS de proyecto sin autorización. START 8918, ZIP sin validation/. Ver docs/EDITOR_0955.md y docs/CONTINUITY_0955.md.

---

# Xactora Engine 0.9.54 — Presupuesto acumulado PCM de audio

- Operador aprobó auditoría nativa 0.9.53 (`prefabTemplates`, `gameCheckpoint`, `guidIdentity`, `guidReleased`, `released`, `passed` true, `validationError:null`). **Operador no autorizó prefabs vinculados/overrides y pidió dejar ese bloque para más adelante.** Se conservan plantillas independientes y su edición, sin alterar codec ni formato. La ejecución de JS externo sigue sin autorización.
- AudioSystem centraliza la admisión PCM acumulada de buffers únicos usados por voces activas, con el valor de `ResourcePolicy.decodedImportBudget()` como presupuesto independiente de importación; fallback sin política 128 MiB. Rechaza exceso antes de crear nodos Web Audio, conserva voz anterior ante rechazo/fallo, cuenta una sola vez un AudioBuffer compartido y deriva `activePCMBytes` de `active`, sin caché, contador mutable duplicado ni trabajo nuevo por frame. El editor conserva límite de fuente y elimina su guarda PCM por clip redundante. No promete limitar pico de decode, RAM física, copias internas del navegador ni buffers de consumidores externos. No hay deduplicación de decodes por ID ni streaming, autoplay o cambios del codec.
- Ensayo A/B Node con Web Audio simulado: 16 clips distintos nominales de 8 MiB, gama baja, 128→48 MiB admitidos (-62,5%), 16→6 voces (10 rechazos), no ahorro a igual carga. Un mismo buffer de 8 MiB compartido por 16 voces: 8→8 MiB lógicos, sin rechazos. Prueba Web Audio real en Chromium headless: 16 voces de un buffer silencioso de 17.640 B, cero PCM activo al terminar, contexto cerrado. No mide salida audible, RAM física o FPS.
- 823/823 Node, 253 controles de sintaxis, Chromium editor completo aprobado (GPU/LocalStorage simulados, DOM/HTTP/disco y decode Web Audio reales); núcleo 777.764→779.210 B (+0,186%), editor JS 201.776→201.651 B (-0,062%), tools 100.375 B sin cambios. Total JS 1.079.915→1.081.236 B (+0,122%). Sin módulos de producción, dependencias ni pasadas nuevos. GPU física 0.9.54 y audio en dispositivo del operador pendientes. START 8918, ZIP sin validation/. Ver docs/EDITOR_0954.md y docs/CONTINUITY_0954.md.
- Siguiente: retomar gameplay F e integración I (input/controller, cámaras y audio); presupuesto de picos de decode/streaming musical y estabilidad móvil siguen abiertos. No continuar prefabs vinculados ni ejecutar JS de proyecto sin autorización explícita.

---

# Xactora Engine 0.9.53 — Edición explícita de plantillas de prefab

- Auditoría nativa 0.9.52 aprobada por operador: `prefabTemplates`, `scriptBindings`, `gameplayComponents`, `gameCheckpoint`, `guidIdentity`, `guidReleased`, `released`, `passed` verdaderos; `validationError:null`. Escena 1061×470, 13 instancias visibles, 12 lotes, 1 instanciado, 8 con LOD, 799.858 triángulos LOD0 y 23 draws. Sombras: 0 draws, 1 vista cacheada en ambas muestras; CPU submit 1,125 ms (−5,46% vs muestra 0.9.51), frame 16,615 ms (−0,72%), GPU instrumentada 0,196608 ms (igual). Muestras individuales, no benchmark A/B ni evidencia de saturación; mantener calidad/LOD/sombras.
- Edición → Actualizar prefab…: seleccionar actante authored, elegir plantilla existente mediante el catálogo virtualizado compartido, confirmar reemplazo explícito. Usa `SceneSession.prefab`, el codec v1, `ProjectSession` FIFO y `EditorProjects` con escritura atómica. No crea otro archivo ni cambia ID/ruta/registro, escenas, GUIDs o historial. Cancelar no escribe; contenido byte-idéntico no vuelve a escribir. Los siguientes ejemplares usan la plantilla actualizada; los anteriores permanecen independientes. Límite 2 MiB UTF-8 y referencias verificadas antes de escribir; validación de componentes/hierarquía completa al capturar/instanciar en el codec, no prometer un validador completo de codec en servidor. No ejecuta scripts.
- Núcleo idéntico 777.764 B; editor JS 200.298→201.776 B; tools 99.675→100.375 B; total 1.077.737→1.079.915 B (+0,2021%). Sin módulos JS nuevos, dependencias, recursos GPU ni trabajo por frame. Se consolidaron los metadatos de los cuatro tipos del selector en una tabla local, no un manager. 820/820 Node, 253 sintaxis; grafo léxico de imports literales al inicio de línea y dinámicos literales 253 módulos/918 aristas, 0 ciclos/imports relativos ausentes detectados (no certificación exhaustiva de código muerto). Chromium focalizado de actualización aprobado; layout de assets y virtualización 10.000+10.000 aprobados. Chromium completo en la segunda ejecución código 0, incluida actualización de prefab; primera ejecución llegó a prefab y falló por fixture que consultaba Main.json en lugar de la escena activa Audio.json, corregido para consultar xeProjectScene. GPU/LocalStorage simulados; DOM, HTTP, disco y física CPU reales. GPU nativa 0.9.53 pendiente. START 8918; ZIP sin validation/.
- Siguiente: diseñar identidad estable de nodos de prefab, correspondencia con GUIDs de instancia y política de overrides/reconciliación antes de propagar cambios. No inferir vínculo de copias v1 por posición, nombre o índice de nodo; preservar proyectos existentes. Solicitar autorización antes de cambios significativos del contrato del codec. Ejecución directa de JS externo sigue pendiente de autorización. Ver docs/EDITOR_0953.md y docs/CONTINUITY_0953.md.

---

# Xactora Engine 0.9.52 — Plantillas de prefabs independientes

- Auditoría nativa 0.9.51 aprobada por operador: `passed:true`, `validationError:null`, todos los gates anteriores verdaderos. Una muestra de escena 1061×470, 13 instancias visibles, 12 lotes, 1 instanciado, 799.858 triángulos LOD0, 23 draws, 0 draws de sombra, 1 vista cacheada; CPU submit 1,190 ms, intervalo 16,735 ms; GPU timestamp medido 0,196608 ms (cuantizado, sólo pasadas instrumentadas). Ocho mallas con LOD disponible: 798.385→106.466 triángulos en sus últimos niveles; total potencial 107.939 (−86,51%), no medición de uso efectivo. Falta comparar una y varias copias del GLB real; no modificar umbrales o sombras por esta muestra.
- Edición → Guardar como prefab… serializa un actante y sus descendientes authored con codec de nodos v1, en `.prefab.json` de hasta 2 MiB en la carpeta actual de assets. Reutiliza importación binaria, registro, no overwrite y validación de dependencias del servidor. La plantilla no contiene GUIDs de escena ni binarios ni manifest derivado. La validación completa de componentes y jerarquía ocurre en el codec al instanciar; el servidor valida envelope, tamaño y referencias como en escenas. No ejecutar scripts importados.
- Asset Prefab → Añadir a escena o arrastrar al viewport: cargar referencias con ProjectResources, instanciar con codec, GUIDs nuevos, mover raíz al cursor conservando rotación/escala y descendientes, guardar por FIFO y permitir Undo/Redo. Fallo libera recursos recién cargados y restaura escena. Renombrar conserva ID. Son copias independientes: sin enlace vivo al prefab, overrides, actualización automática, anidación por referencia ni edición del archivo prefab aún. El scene manifest contiene dependencias efectivamente usadas, no el prefab fuente. Guardar la plantilla no cambia escena ni su historial. Mismo origen de mundo requerido por codec.
- 819/819 Node, 253 controles sintaxis, 45 pruebas focalizadas, Chromium focalizado de prefab/HTTP/disco/DOM/codec real aprobado (GPU/LocalStorage simulados); primera ejecución focalizada falló al consultar un global antes de boot y se corrigió la espera. La regresión larga Chromium fue interrumpida por límite del entorno después de material/preview, no se certifica su aprobación completa. Auditoría estática relativa 253 módulos, 983 aristas, 0 imports ausentes/ciclos detectados. Diff focalizado, no certificación exhaustiva de código muerto. Núcleo idéntico 777.764 B, gzip9 266.030 B; editor 196.287→200.298 B, tools 99.261→99.675 B; total 1.073.312→1.077.737 B (+0,412%). Sin nuevo módulo, dependencia, sistema ni trabajo por frame. Gate `prefabTemplates` pendiente de GPU nativa 0.9.52. START 8918, ZIP sin validation/. Ver docs/EDITOR_0952.md y docs/CONTINUITY_0952.md.

---

# Xactora Engine 0.9.51 — Diagnóstico preciso de GPU y LOD

- Auditoría nativa 0.9.50 aprobada por operador: `passed:true`, `validationError:null`, gameplay/scripts/GUID/liberación verdaderos. Escena abierta: 13 instancias visibles, 12 lotes/mallas únicas, 1 lote instanciado, 8 lotes LOD, 799.858 triángulos enviados (todo LOD0), 23 draws, sombras 0 draws y 1 vista cacheada también al repetir; CPU submit 1,795 ms, Frame previo 16,605 ms. Una muestra, no A/B, no identifica el coste del GLB de 25 MB ni demuestra saturación GPU. `gpuTiming:null` no es tiempo cero.
- Corregir conexión con el profiler existente: HUD visible muestrea timestamps cada 600 ms sólo con soporte, al ocultar desactiva muestreo. Auditoría fuerza una muestra y espera su promesa de lectura asíncrona, exige mismo frame que geometría, informa disponibilidad/error/truncamiento y restaura intervalo/última fecha incluso al fallar. Las fixtures de auditoría no perfilan. No se agrega otro reloj, profiler, pipeline ni política de calidad.
- `scenePerformance` incluye dimensiones, perfil/modo LOD y hasta diez lotes de mayor geometría enviada, con ID de malla, ejemplo de actante/padre, elegibilidad, error de generación, umbrales, niveles y conteos de indirectos reales. Reutiliza el summarizer existente; no hay desglose adicional en muestras ordinarias. No cambiar umbrales ni desactivar sombras por una única muestra. GPU física 0.9.51 pendiente. Ver `docs/EDITOR_0951.md` y `docs/CONTINUITY_0951.md`.

---

# Xactora Engine 0.9.50 — Viewport completo, HUD compacto y LOD de GLB rígidos

- Auditoría WebGPU nativa 0.9.49 aprobada por el operador: `passed:true`, `validationError:null`, todos los gates de gameplay/scripts/GUID/liberación verdaderos; `selectionVisiblePixels:116`, `handlesVisibleThroughDepth:401`, `cursorVisiblePixels:56`, `cursorHiddenPixels:0`, `gridOccludedPixels:0`. Los dos logs idénticos se consideran una ejecución.
- Maximizar oculta menú, footer y paneles, conserva toolbar y restauración; Escape conserva su comportamiento. HUD con X junto al FPS, altura por contenido, conserva opacidad y preferencia. Footer con estado comprensible y velocidad de navegación sólo al cambiarla, sin métricas gizmo en UI (se mantienen en auditoría).
- Habilitar LOD automático de mallas rígidas GLB authored en ProjectResources, no importaciones de preview aisladas ni modelos animados. El importador permite LOD con materiales prestados en carga no streamed/no bake/sin autoimpostor. Reutiliza LOD jobs, presupuesto, batching y ownership; no nuevo sistema. Sombras mantienen caché y geometría conservadora existente. Auditoría nativa añade `scenePerformance` de escena real (conteos indirectos GPU, lotes, LOD, sombras y siguiente frame), no readback permanente. Sin cambios de formato de escena ni scripts de confianza.
- 813/813 Node, 253 controles de sintaxis, Chromium DOM completo, assets y virtualización 10000+10000 aprobados. Prueba local 100 copias GLB de 36.700 B, 200 instancias, un lote, un draw de sombra al cambiar y cero al repetir sin cambios, un job de LOD compartido; 1.536→256 triángulos por malla al usar LOD2 (−83,33%, no GPU física ni FPS). GPU/encoder simulados y simplificación CPU real. Ver `docs/EDITOR_0950.md` y `docs/CONTINUITY_0950.md`. GPU física 0.9.50 pendiente; START 8918, ZIP sin validation/. Prefabs y ejecución autorizada de scripts pendientes.

---

# Xactora Engine 0.9.49 — Viewport maximizado, HUD y glow reforzado

- Auditoría WebGPU nativa 0.9.48 aprobada por el operador: `passed`, `gameCheckpoint`, `scriptBindings`, `gameplayComponents`, `guidIdentity`, `guidReleased`, `released` true, `validationError:null`; `selectionVisiblePixels:106`, `handlesVisibleThroughDepth:381`, `cursorVisiblePixels:48`, `cursorHiddenPixels:0`, `gridOccludedPixels:0`. No repetir checkpoint 0.9.48; no inferir modelo de GPU del campo adapter vacío.
- Maximización ocupa exclusivamente main entre header/menu y footer reales; soporta cabecera envuelta en pantallas estrechas sin alturas vh arbitrarias. Conserva toolbar, restauración y estado de paneles. HUD cuadrado con botón cerrar, reapertura desde Ver > Estadísticas del viewport y Configuración, mismo flag `stats` en xePreferences. Opacidad .45 en reposo, 1 con hover/foco (táctil sin hover: 1), transición breve y respeto reduced-motion. Frame sustituye Despachos y usa `engine.frameTimeMs` (intervalo entre inicios de frames renderizados, no tiempo GPU ni simulación); no otro reloj, misma cadencia 250 ms. Preferencia no altera escena. Glow CSS reforzado por tema en letras, bordes, divisores y controles activos, no bloom del renderer.
- 812/812 Node, 253 sintaxis, Chromium completo y layout assets/virtualización 10000+10000 aprobados. JS producción 1069698→1070089 B (+0.0366%), núcleo y tools idénticos, sin dependencias/módulos ni pasadas de render nuevas. Ver `docs/EDITOR_0949.md`, `docs/CONTINUITY_0949.md`. GPU nativa 0.9.49 pendiente; START 8918, ZIP sin validation/. Prefabs y backlog F/G/H/I/A/J pendientes. No habilitar ejecución de JS externos sin autorización explícita.

---

# Xactora Engine 0.9.48 — Editor glow, cursor y selección AABB

- Auditoría nativa 0.9.47 aprobada por el operador (`passed:true`, `validationError:null`, `scriptBindings`, `gameplayComponents`, `gameCheckpoint`, `guidIdentity`, `guidReleased`, `released` true). No se atribuyen las variaciones de readback entre sesiones a cambios de código.
- START.bat abre directamente `/editor/` en 8918; `npm start` y la raíz histórica de examples siguen accesibles. Fuente responsive +10% en todos sus límites y escalas; glow CSS sutil por tema, sin filtro fullscreen ni nueva pasada GPU.
- Cursor: visibilidad desde Inspector y preferencias, en `xePreferences`, independiente de posición, autoguardado e historial. Oculto: no icono, handles ni picking; conserva colocación de nuevos actantes. Grilla fija XZ de 1 m, extensión local acotada de 48×48 m, mayor cada 5 m, sin cambio automático de escala. Selección: AABB de mundo con geometría y descendientes activos; no esferas ni volúmenes de luz/cámara seleccionados. Para actantes sin malla, marcador cúbico de 0.5 m. Cajas conservadoras para mallas animadas (radio disponible) y transformaciones; no medición exacta por vértice deformado.
- Reutilización: límites geométricos calculados al crear malla, mismo algoritmo de AABB local en streaming, misma transformación de bounds en math; sin segundo renderer ni ECS. A/B esfera visible, sólo overlay de selección: 576→72 vértices y 18432→2304 B (−87.5%), no FPS ni tiempo GPU. Corrección de redondeo de columnas de assets con tamaños fraccionales.
- 812/812 Node, 253 sintaxis. Chromium assets y virtualización 10000+10000 aprobados. Ver `docs/EDITOR_0948.md` y `docs/CONTINUITY_0948.md`. GPU nativa 0.9.48 pendiente, nuevos controles `selectionVisiblePixels>0`, `cursorHiddenPixels===0`, y manijas comprobadas independientemente. START 8918; ZIP sin validation/. No se autoriza implícitamente ejecución de JS externos; prefabs y backlog F/G/H/I/A/J pendientes.

---

# Xactora Engine 0.9.47 — Editor adaptable y transporte binario de previews

- Auditoría WebGPU nativa 0.9.46 aprobada por operador (`scriptBindings`, `gameplayComponents`, `gameCheckpoint`, `guidIdentity`, `guidReleased`, `released`, `passed` true; `validationError:null`).
- Editor: retirar leyenda WASD/RMB (Ayuda y comandos intactos), proyecto después de menú, HUD cuadrado con FPS/draw calls/GPU/CPU submit/dispatches existentes, fuente nativa responsive y labels no seleccionables alineados arriba/izquierda. Ajuste de tarjetas y filas; corregir cluster de VirtualRows al filtrar desde el final.
- Completa lectura binaria de preview RGBA con negociación HTTP y compatibilidad JSON; 349614→262144 B (−25.02% cuerpo HTTP) y A/B P50 25.998→3.961 ms (−84.77%, Node HTTP+decode, 40 pares, no GPU/FPS). Núcleo sin cambios; JS producción +0.090%, 0 nuevas dependencias o módulos.
- 809/809 Node, 253 sintaxis; Chromium DOM completo y layout assets/VirtualRows aprobados. Ver `docs/EDITOR_0947.md` y `docs/CONTINUITY_0947.md`. GPU nativa 0.9.47 pendiente, START 8918, ZIP sin validation/. Frontera de confianza de JS externo aún sin autorización específica, no habilitar ejecución. Prefabs y resto de F/G/H/I/A/J pendientes.

---

# Xactora Engine 0.9.46 — Scripts authored: vínculo y lifecycle seguro

- Auditoría nativa 0.9.45 aprobada por operador (`gameplayComponents`, `gameCheckpoint`, `guidIdentity`, `guidReleased`, `released`, `passed` true; `validationError:null`). No repetir etapa física.
- Componente script authored por ID de `.js`, selector virtualizado, codec, manifest, historial, autoguardado y GUIDs existentes. Registro explícito de clases confiables por código y preparación antes de Play. El editor **no ejecuta archivos JS del proyecto**; vínculo no registrado bloquea Play. No sandbox ni ejecución implícita. Un vínculo authored por actante.
- Stop ejecuta destroy/onDisable, libera records y descarta entradas runtime; fallo de reconstrucción bloquea Resume y permite reintentar Stop. A/B Node 1000 registros retenidos→0, 0→1000 callbacks destroy; no medición de RAM/FPS. El script confiable debe limpiar timers/listeners propios.
- 809/809 Node, 253 sintaxis, Chromium completo código 0 (GPU/LocalStorage simulados; CPU/HTTP/disco/DOM reales). Auditoría léxica 253 módulos/906 aristas únicas, sin ciclos/imports ausentes/externos detectados. JS producción +0.596%; sin nuevos módulos JS ni dependencias. Nuevo gate `scriptBindings` pendiente de GPU física; no certificación móvil. START 8918, ZIP sin validation/.
- Próxima decisión: autorización del operador para frontera de ejecución de JS de proyecto (módulos confiables en mismo origen frente a aislamiento explícito); luego prefabs y resto de F/G/H/I/A/J. Ver `docs/EDITOR_0946.md` y `docs/CONTINUITY_0946.md`.

---

# Xactora Engine 0.9.45 — Rigidbody y Character Controller persistentes

- Operador aprobó auditoría nativa 0.9.44: `passed:true`, `validationError:null`, `gameCheckpoint:true`, `guidIdentity:true`, `guidReleased:true`, `released:true`. Evidencia aportada en el traspaso, no reejecutada aquí.
- Rigidbody estático/dinámico y Character Controller authored en Inspector y codec v1/v2. Solo configuración validada; nunca velocidades, sleep, contactos, flags o entradas temporales. Reutiliza Physics, SceneSession, historial, GUIDs, autoguardado y checkpoint existentes. No se agrega sistema, dependencia ni módulo de producción.
- Física durante Play, no Edit ni Pause. El solver admite contenedores authored de transformación mundial identidad, sin antecesores móviles; preflight rechaza jerarquías incompatibles. Corrección de contacto en barrido de AABB: tolerancia espacial en metros, no fracción del desplazamiento. Limpieza de referencias físicas destruidas al reemplazar escena, sin emitir eventos de gameplay en edición.
- 802/802 pruebas Node, 253 controles de sintaxis, Chromium completo código 0 con CPU physics real, HTTP/disco/DOM/GLB/PNG y Web Audio decode reales; GPU/LocalStorage simulados. Gate `gameplayComponents` añadido a auditoría nativa; pendiente de GPU física. No certificación móvil ni medición FPS. START 8918, ZIP sin validation/.
- Siguiente: scripts JS explícitos y su lifecycle/ownership, luego prefabs. Ver `docs/EDITOR_0945.md` y `docs/CONTINUITY_0945.md` para contrato, evidencia y límites.

---

# Xactora Engine 0.9.44 — Play / Pause / Stop (primera fase)

- Operador aprobó auditoría WebGPU 0.9.43 (GUID, HDR, personajes, recursos); audio audible no comprobado. Tres controles de juego en toolbar; cámara activa seleccionada o primera cámara authored activa. Sin cámara, no entra en ejecución. Esperar FIFO de guardado y rechazar si queda fallo de escena. Checkpoint detached del codec v2 existente; reconstruir al iniciar y al detener, conservar GUIDs y recursos compartidos. Sin escribir cambios de gameplay, sin reset del historial. Bloqueo de autoría y previews mientras juega o está pausado.
- Un solo Engine/World/renderer y Clock. `simulationEnabled:false` en editor impide scripts y fixed systems/física en la ruta existente; presentación, frameSystems (navegación/estadísticas), animación de autoría y streaming siguen activos. Runtime por defecto no cambia. Pause detiene RAF y suspende AudioContext previamente activo; Resume reusa el reloj con rebase; Stop detiene voces y reconstruye escena. No autoplay ni scripts importados ejecutados. No cambia esquema ni servidor.
- Primera fase: protege el subtree authored, no sandbox de código arbitrario, no restaura mutaciones de assets compartidos, entidades fuera de la escena o sistemas globales; no preserva posición temporal de previews de clips. Los componentes de gameplay authored (rigidbody, character, scripts), limpieza global, audio automático y aislamiento de código quedan pendientes. Reconstrucción puede solapar instancias temporales, no promete RAM constante. El checkpoint está acotado por el límite de escena existente de 8 MiB. No se duplica el ECS ni se crea otro reloj.
- 796 pruebas Node aprobadas tras corregir default en fixture de frame timing. Grafo 253 módulos/970 aristas, sin imports ausentes/ciclos/externos no nativos. Núcleo +170 B, editor JS +3784 B; tools sin cambios. Gate nativo `gameCheckpoint` pendiente GPU física. START 8918; ZIP sin validation/.
- Siguiente: componentes de gameplay persistentes y vinculación explícita de scripts, ciclo de vida/ownership en modo juego, prefabs; audio streaming/presupuesto, guardado incremental, caché de lectura, picos de staging, reimportación estructural, gameplay F y certificación móvil.
- Chromium completo segunda ejecución código 0: checkpoint, GUID, disco byte-idéntico y bloqueo de autoría, rechazo sin cámara y regresión anterior. Primera ejecución timeout de reapertura no reproducido; GPU/LocalStorage simulados. 253 sintaxis aprobadas. Ver docs/EDITOR_0944.md y docs/CONTINUITY_0944.md.


# Xactora Engine 0.9.43 — Audio externo persistente

- Operador aprobó auditoría 0.9.42. AudioSource/AudioListener authored en codec v1/v2; clip por ID de proyecto, manifiesto derivado, catálogo virtualizado compartido, carga bajo demanda mediante Web Audio nativo, Play/Stop manual y liberación de voces. Sin autoplay, PCM persistente ni streaming. Límites por clip; pico decode y presupuesto acumulado pendientes. Ver docs/EDITOR_0943.md y docs/CONTINUITY_0943.md.
- 795 pruebas Node y 253 sintaxis aprobadas; grafo 253/970 sin ciclos ni imports ausentes. Núcleo +906 B, editor JS +3628 B, tools +280 B. Sin dependencias ni nuevos módulos de producción. START 8918; ZIP sin validation/.
- Siguiente: Play/Pause/Stop del juego, scripts/prefabs, lectura caché, guardado/historial incremental, picos de staging, audio streaming/presupuesto acumulado, reimportación estructural, gameplay F, estabilidad/móviles.

# Xactora Engine 0.9.42 — Escritura binaria de previsualizaciones

- Operador aprobó auditoría nativa 0.9.41. Reutilizar transporte binario para escribir previews RGBA de 256 KiB, conservar ruta JSON/Base64 anterior, misma cola, claves, invalidación y resolución. Sin cambiar núcleo, renderer, caché de lectura o trabajo por frame.
- Benchmark Node/HTTP local con escritura real y 50 muestras por modo: P50 19.66→3.66 ms (-81.38%), P95 36.13→4.77 ms (-86.80%). Cuerpo HTTP -25.05%. 791 pruebas Node, 253 controles sintácticos JS, grafo 253/966 sin ciclos ni imports ausentes; benchmark separado. Núcleo idéntico. Ver docs/EDITOR_0942.md y docs/CONTINUITY_0942.md. GPU/Windows pendiente. START 8918; ZIP sin validation/.
- Pendiente: audio externo, Play/Pause/Stop, scripts/prefabs, lectura de caché, picos de staging, historial/guardado incremental, reimportación estructural, gameplay F y estabilidad móvil.

# Xactora Engine 0.9.41 — Coste de edición y autoguardado

- Operador aprobó auditoría nativa 0.9.40. Creación de actantes sin serializar todo el árbol, reutilizando encabezado y validador del codec. Autoguardado transfiere documentos detached al FIFO sin clonarlos; guardado público conserva copia defensiva. Se omite cálculo de referencias de historial descartadas. No cambia formato, límites, GUID, manifiesto, atomicidad ni trabajo por frame. Ver docs/EDITOR_0941.md y docs/CONTINUITY_0941.md.
- 790/790 Node, 253 sintaxis, grafo 253/966 sin ciclos/imports ausentes/externos. Chromium salida 0, GPU/LocalStorage simulados. A/B 5000 actantes, 50 muestras: creación P50 11.35→0.29 ms (-97.46%), encolar documento existente 17.22→0.008 ms (-99.96%), sin medir disco ni latencia total. Núcleo +211 B, editor JS +325 B. START 8918; ZIP sin validation/.
- Pendiente: optimizar escritura de caché, picos de staging, historial/guardado incremental, audio, Play/Pause/Stop, scripts/prefabs, reimportación estructural, gameplay F, estabilidad/móviles.

# Xactora Engine 0.9.40 — Catálogo de materiales no residentes

- Operador aprobó auditoría nativa 0.9.39. Selector Render filtrable y virtualizado mediante VirtualRows: catálogo de `.mat` / `.material.json` por ID/ruta, materiales existentes, carga al aplicar, validación, Undo/Redo, autoguardado y rollback. Reutiliza catálogo GLB y ProjectResources, sin cambios del núcleo ni dependencias. Límite de recorrido 10000 entradas. Ver docs/EDITOR_0940.md y docs/CONTINUITY_0940.md.
- 788/788 Node, 253 controles de sintaxis, grafo 253/966 sin ciclos ni imports ausentes/externos no nativos. Núcleo idéntico; editor JS +2.1977%, tools +0.1037%. Pendiente validación GPU física del flujo. START 8918; ZIP sin validation/.
- Siguiente: picos de autosave/staging e historial, escritura de caché, audio externo, Play/Pause/Stop, scripts/prefabs, reimportación estructural, gameplay F, estabilidad/móviles.

# Xactora Engine 0.9.39 — Persistencia de escenas grandes

- Operador aprobó 0.9.38, GUIDs incluidos. Presupuesto de escena 8 MiB UTF-8 independiente de JSON normal 2 MiB; límite codec 10000 actantes. JSON compacto si el formato legible excede 2 MiB. HTTP acotado por operación; cierre correcto de solicitudes excesivas. Conserva autoguardado FIFO, historial, GUID, manifest y compatibilidad.
- Ensayo real HTTP/disco/ECS con 10000 actantes: 4948983→3008955 B (-39.20% por formato), reabre, recupera GUIDs, sincroniza material, rechaza exceso. No mide FPS ni RAM física. Núcleo idéntico. Ver docs/EDITOR_0939.md y docs/CONTINUITY_0939.md. START 8918, ZIP sin validation/.
- Pendiente: catálogo materiales no residentes, picos de autosave/staging, audio externo, Play/Pause/Stop, scripts/prefabs, reimportación estructural, gameplay F y certificación móvil.

# Xactora Engine 0.9.38 — GUIDs persistentes y virtualización del editor

- UUID v4 inmutable en el motor (`Entity.guid`), `World.guids` para lookup y liberación. Codec v2 y jerarquía por GUID; selección/historial, reapertura y reimportación conservan identidad; duplicados y escenas nuevas generan IDs propios. Compatibilidad con IDs históricos, v1 migrado al guardar desde editor. ID numérico de runtime intacto.
- Un `VirtualRows` compartido para jerarquía y assets grid/detalle, grupos de filas según viewport, scroll nativo, sin dependencias. A/B 10000 actantes + 10000 assets: elementos HTML 100002→466 (-99.53%), no memoria física; arrastre entre clusters probado. 786/786 Node, 253 sintaxis, Chromium completo/layout/estrés salida 0, grafo 253/964 sin ciclos/imports ausentes. Nuevo gate guidIdentity/guidReleased pendiente de GPU física. Ver docs/EDITOR_0938.md y docs/CONTINUITY_0938.md.
- Límite JSON de escena 2 MiB conservado; el estrés DOM no equivale a persistencia 10000 actantes. Pendiente: presupuesto coherente para escenas grandes/autosave/historial, catálogo materiales no residentes, picos de staging/previews, audio, Play/Pause/Stop, scripts/prefabs, reimportación estructural, gameplay F, estabilidad/móviles. START 8918, ZIP sin validation/.

# Xactora Engine 0.9.37 — Persistencia de escenas y autoguardado

- Array `assets` raíz derivado de referencias reales y dependencias de materiales; sincronización de `.mat` en escena activa, migración al abrir/guardar, sin binarios duplicados. Autosave de ediciones confirmadas y Undo/Redo, FIFO, atomic rename, reintentos acotados, indicador de disquete, aviso al cerrar con guardado pendiente/fallido. Sin nuevo gestor ni trabajo por frame. No merge de sesiones ni watcher externo; ver límites en `docs/EDITOR_0937.md` y `docs/CONTINUITY_0937.md`.
- 784/784 Node, 252 sintaxis, grafo 252/961 sin ciclos/imports ausentes. Núcleo +111 B (codec), editor JS +1.0544%, tools JS +3.8952%. GPU/Windows físico pendiente; se conservan auditorías. Operador entregó log 0.9.35 aprobado. START 8918; ZIP sin validation/.
- Pendiente: catálogo de materiales no residentes, picos de staging/previews, audio externo, Play/Pause/Stop, scripts, prefabs, reimportación estructural, gameplay F, estabilidad/móviles.

# Xactora Engine 0.9.36 — Planificación de caché y métricas de previews

- Operador aprobó 0.9.35 completa, historyResidency incluido. PreviewQueue conserva una sola tarea activa, prioridad, cancelación y margen inicial; un hit confirmado no reinicia el cooldown de 80 ms, las capturas y fallos sí. Sin cambiar caché, ownership, GPU ni núcleo. Nuevas métricas cacheReadMs/captureMs/loadMs/cacheWriteMs; no se ha identificado la causa de la pausa de ~15.2 s del log anterior.
- 780/780 Node, 252 sintaxis; grafo 252 módulos/960 aristas sin ciclos/imports ausentes/externos no nativos. Núcleo idéntico, editor JS +0.4034%. A/B de 12 hits instantáneos simulados, tres repeticiones: mediana 963.871→92.302 ms (−90.42%), solo timers/cola, no I/O ni GPU. Ver `docs/EDITOR_0936.md` y `docs/CONTINUITY_0936.md`. START 8918, ZIP sin validation/.
- Pendiente: medir logs físicos, optimizar preparación de previews, catálogo de materiales no residentes y picos de staging, audio externo, Play/Pause/Stop, scripts, prefabs, reimportación estructural, gameplay F, estabilidad/móviles.

# Xactora Engine 0.9.35 — Residencia de recursos del historial

- Operador aprobó auditoría nativa 0.9.34, incluido sceneResidency (3→1→0 entradas, modelo conservado hasta dejar de necesitarlo), HDR exacto y cero errores. El log de arranque 0→0 corresponde a una escena sin entradas de proyecto; no mide una liberación adicional.
- Cada snapshot existente conserva el conjunto de IDs de recursos referenciados. Al expirar un snapshot por los límites vigentes de cantidad/tamaño o descartar Redo al crear una nueva rama, se reutiliza ProjectResources.releaseUnused para conservar escena activa, Undo, Redo y materiales prestados. No se cambian límites, codec, disco, renderer ni se agrega trabajo por frame.
- 779/779 Node, 252 controles sintácticos; grafo de 252 módulos/960 aristas sin ciclos/imports ausentes/externos no nativos. Núcleo idéntico; editor JS +0.8066%. Nuevo log Editor history resources JSON y gate preview3D.historyResidency pendiente de GPU física. Ver `docs/EDITOR_0935.md` y `docs/CONTINUITY_0935.md`. START 8918; ZIP sin validation/.
- Pendiente: catálogo de materiales no residentes, liberación de cargas no referenciadas entre podas, picos de staging, optimización previews/caché, reimportación estructural, audio, Play/Pause/Stop, scripts, gameplay F y certificación móvil.

# Xactora Engine 0.9.34 — Residencia de assets por escena

- Operador aprobó auditoría nativa 0.9.33 completa, sin comprobar reimportación en ese log. Tras cambiar de escena o reconstruirla por reimportación, liberar modelos/materiales no referenciados; conservar materiales prestados por plantillas activas. No modificar disco, codec, historial durante edición ni presupuesto del núcleo. Rollback de preparación conserva recursos anteriores. Nuevo log Editor scene resources JSON y gate preview3D.sceneResidency pendiente de GPU física.
- 778/778 Node, 252 controles sintácticos, Chromium salida 0 con GPU/LocalStorage simulados. Escena poblada→vacía: 9→0 entradas de proyecto, 9→2 mallas, 7→1 materiales, 1→0 skin assets, 20→0 bytes lógicos de textura; reapertura recupera recursos. Poda 0.20 ms (una muestra). Núcleo intacto; editor JS +1.2844%, grafo estático 252 módulos/960 aristas, sin ciclos/imports ausentes/externos. Ver `docs/EDITOR_0934.md`, `docs/CONTINUITY_0934.md`. START 8918; ZIP sin validation/.
- Pendiente: liberación durante edición con historial, picos de staging, optimización previews, reimportación estructural, audio, Play/Pause/Stop, scripts, gameplay F, estabilidad/móviles.

# Xactora Engine 0.9.33 — Reimportación compatible de GLB

- Reimportación binaria con IDs estables, validación de layout y de imágenes, preflight nativo existente y staging de escena residente antes de sustituir la fuente. Conserva materiales/texturas authored, no sobrescribe subassets ni escenas guardadas. Reinicio de historial y playback confirmado; cambios estructurales rechazados.
- Operador aprobó auditoría 0.9.32 completa (viewControls). 777/777 Node, 252 controles sintácticos, Chromium con GPU/LocalStorage simulados salida 0; reimportación rígida y de dos personajes, rechazo y rollback. Núcleo idéntico, sin nuevas dependencias. Ver `docs/EDITOR_0933.md` y `docs/CONTINUITY_0933.md`. Prueba de reimportación en Windows/GPU física pendiente. START 8918; ZIP sin validation/.

# Xactora Engine 0.9.32 — Controles de vista de assets 3D

- Operador aprobó 0.9.31, seekControls incluido. Inspector de GLB/mallas/.mat/clips compatibles: órbita, elevación y zoom al confirmar cambios. Reutiliza cola y renderer, coalescing de cambios rápidos, vista manual sin alterar caché canónica ni escena. No vista continua, no segundo renderer.
- 776/776 Node, 252 controles de sintaxis, Chromium/HTTP/disco reales con GPU/LocalStorage simulados, cero errores de página. Grafo 252 módulos/960 aristas, cero ciclos/imports ausentes/externos no nativos. Núcleo 89 JS idénticos; editor JS +2.6405%; herramientas intactas. Tres cambios rápidos: 1 captura, 130.4 ms (una muestra de UI simulada, no GPU). Nuevo gate preview3D.viewControls pendiente de ejecución física. Ver `docs/EDITOR_0932.md`, `docs/CONTINUITY_0932.md`.
- START 8918; ZIP sin validation/. Próximo: reimportación estable, memoria, audio, Play/Pause/Stop, scripts, gameplay F y estabilidad/móviles. No cerrar preview continuo sin medir costes.

# Xactora Engine 0.9.31 — Control temporal de animaciones

- Operador aprobó auditoría WebGPU 0.9.30 completa, clipControls incluido. Control temporal del clip en Inspector: seek 0..duración, pausa local, último fotograma, retorno al loop nativo, sin persistir tiempo/pausa ni crear historial. Reutiliza GLB, codec y animador; no polling ni reloj adicional. No cambia formato. Preview de assets interactivo sigue pendiente.
- 775/775 Node y 252/252 sintaxis. Nueva regresión esquelética/morph, límites y liberación; integración Chromium con GPU/LocalStorage simulados. Grafo 252 módulos/960 aristas, 0 ciclos/imports ausentes/externos no nativos. Núcleo +0.1641%, editor JS +1.5800%, herramientas idénticas; cero nuevas dependencias, módulos y shaders. Seek + lectura P50/P95/P99 esquelético 0.005148/0.007186/0.040242 ms (1000 muestras, sin pose/render). Ver `docs/EDITOR_0931.md`, `docs/CONTINUITY_0931.md`.
- Nuevo gate preview3D.seekControls pendiente de ejecución física. START 8918; ZIP sin validation/. Siguiente: preview interactivo de assets y resto de roadmap, estabilidad y móviles sin cerrar.

# Xactora Engine 0.9.30 — Controles de animación

- Operador aprobó la auditoría WebGPU nativa 0.9.29, incluido sceneRoundtrip. 0.9.30 expone selección persistente de clip por índice GLB original y reproducción/pausa/reinicio/detención transitorios en el Inspector del actante raíz. Reutiliza codec, instancia, animador y reloj; no cambia formato ni agrega trabajo por frame. Sin edición de rig o timeline.
- 774/774 Node, 252 controles de sintaxis, Chromium/HTTP/disco/GLB/PNG reales con GPU/LocalStorage simulados, cero errores de página. Grafo 252 módulos/960 aristas, cero ciclos/imports ausentes/externos no nativos. Núcleo +0,2129%, editor JS +1,5334%, herramientas intactas; sin nuevos módulos, dependencias ni shaders. CPU despacho de cinco comandos P50/P95/P99 0,007409/0,010386/0,042220 ms (1000 muestras; sin render). Ver `docs/EDITOR_0930.md` y `docs/CONTINUITY_0930.md`.
- Nuevo gate preview3D.clipControls pendiente en GPU física. START 8918; ZIP sin validation/. Próximo: preview interactivo/control de tiempo y resto de roadmap, sin cerrar estabilidad ni certificación móvil.

# Xactora Engine 0.9.29 — Corrección de la auditoría nativa

- La auditoría 0.9.28 del operador terminó con `passed:false`, `animatedId is not defined` en `auditTextureVisual`. La causa era una copia accidental de `sceneRoundtrip` dentro de la auditoría de texturas; se elimina exclusivamente esa copia. El gate de personajes permanece en `auditPreview3D`, sin cambios ni relajación de criterios. El fallo de JavaScript no demuestra un fallo gráfico ni una auditoría aprobada.
- Nueva regresión ejecutable en `tests/editor-resources.test.js` reproduce la excepción exacta sobre el código anterior (exponiendo la función de auditoría para invocarla); pasa tras el fix. Usa TextureManager, material, ownership y escena reales con decodificador y HDR sintéticos y dispositivo simulado. Verifica restauración, reemplazo, liberación y ausencia de referencias temporales. No sustituye prueba física.
- 773/773 Node, 252/252 sintaxis, regresión Chromium con HTTP, disco, GLB y PNG reales, GPU/LocalStorage simulados, 0 errores de página. Grafo estático: 252 módulos, 959 aristas, 0 ciclos, imports ausentes o externos. Núcleo 89 JS / 764154 B idénticos; editor JS 151097→149671 B (−1426 B, −0,9438%); herramientas idénticas. Sin dependencias, cambios de formato o trabajo por frame. No se midió mejora de FPS.
- Operador 0.9.28: 13 hits de caché, P50 19,03 ms, rango 15,615–20,18 ms, sin cola; último trabajo de fondo registrado 1203,4 ms incluyendo cola. No hay misses en el log y no permite comparar causalmente contra otra versión. Auditoría física completa 0.9.29 pendiente.
- START 8918, ZIP sin validation/. Siguiente: confirmar `preview3D.sceneRoundtrip` y auditoría global en GPU física, luego controles y selección persistente de clips. Ver `docs/EDITOR_0929.md` y `docs/CONTINUITY_0929.md`.

# Xactora Engine 0.9.28 — Instancias animadas de escena

- Inserción, guardado, reapertura, duplicación y undo/redo de modelos GLB con skin/morph mediante el codec existente y referencias nativas por ID. Raíz authored editable; internos protegidos, límites expandidos y rollback. Se conserva compatibilidad con documentos rígidos. Auditoría nativa 0.9.27 aprobada por operador; nuevo gate `preview3D.sceneRoundtrip` pendiente. Ver `docs/EDITOR_0928.md` y `docs/CONTINUITY_0928.md`.
- 772/772 Node, 252 sintaxis; Chromium con HTTP/archivos/GLB/PNG reales y GPU/LocalStorage simulados, cero page errors. Sin nuevas dependencias, módulos de producción ni shaders. START 8918; ZIP sin validation/. Playback UI, edición de internos, reimportación y certificación móvil pendientes.

# Xactora Engine 0.9.27 — Ownership GLB y materiales compartidos

- Liberación por destrucción del padre/escena, una sola ruta de ownership GLB y actualización del material prestado para instancias existentes y futuras. Preparación necesaria para serialización de personajes; placement animado sigue bloqueado. Auditoría nativa 0.9.26 aprobada por operador; nueva ampliación pendiente. Ver `docs/EDITOR_0927.md` y `docs/CONTINUITY_0927.md`.

# Xactora Engine 0.9.26 — Previsualización de personajes y clips

- El editor admite preview automático de GLB con skin/morph y de `.animation.json` mediante el importador, AnimationSystem y renderer existentes. Muestra pose inicial o una muestra al 25% de duración del clip, sin playback continuo. Índice original preservado incluso si se omiten clips incompatibles. Caché temporal, cola exclusiva, material vinculado y liberación de ownership existentes. No se permite aún insertar/serializar personajes animados; malla skinned individual, playback y edición quedan abiertos. Nuevo gate nativo de personajes y clips pendiente de ejecutar.
- Operador 0.9.25: auditoría nativa aprobada; 12 misses mediana 332,5125 ms, 3 hits mediana 18,695 ms (sin cola). 768/768 Node, 252 sintaxis; Chromium/HTTP/disco/GLB/PNG reales, GPU y LocalStorage simulados, sin errores de página. Auditoría de importaciones 252 módulos/955 aristas, cero ciclos, imports ausentes o externos. Núcleo +44 B, sin nuevos módulos/shaders/dependencias ni trabajo por frame. START 8918; ZIP sin validation/. Ver `docs/EDITOR_0926.md` y `docs/CONTINUITY_0926.md`.

# Xactora Engine 0.9.25 — Inspector adaptable y materiales directos

- Inspector ajustado al panel, valores y labels arriba, wrap vertical sin desbordamiento. .mat con preview primero y formulario PBR automático, sin botones retirados por el operador; autoguardado y actualización de materiales compartidos. Lectura del JSON y catálogo independiente de GPU. Se retira también drop implícito de material; Render y referencias existentes permanecen.
- Dos auditorías nativas 0.9.24 aprobadas por operador, 12 misses P50 324.99 ms y 17 hits P50 16.575 ms (sin cola). 763/763 Node, 252 sintaxis; Chromium/HTTP/disco reales con GPU/LocalStorage simulados, 40 combinaciones de Inspector sin scroll horizontal y cero errores de página. Núcleo idéntico, sin dependencias. Ver `docs/EDITOR_0925.md` y `docs/CONTINUITY_0925.md`. START 8918; ZIP sin validation/. Próximo GLB animado/codec de personajes.

# Xactora Engine 0.9.24 — Cola de previsualizaciones priorizada

- Precálculo de GLB rígidos, mallas y .mat al importar un paquete o entrar en carpeta. Una captura 3D activa con cola por ID; último seleccionado primero, visibles después, fondo al final. Reutilizar tarea activa/pendiente, no publicar Inspector obsoleto, pausar/drain con operaciones de autoría, proteger miniaturas visibles. Caché temporal existente y presupuestos intactos. Sin cambios de núcleo ni nuevas dependencias.
- Operador aprobó nativamente 0.9.23 (incluida malla individual); 11 misses medianos 328.53 ms, un hit del mismo asset 21.285 vs 408.195 ms. 763/763 Node, 252 sintaxis, Chromium/HTTP/disco reales con GPU/LocalStorage simulados, cero page errors, cache UI P50 75.5 vs 129.2 ms (hit/miss forzado, diez muestras por modalidad). GPU física y fluidez de fondo nuevas pendientes. START 8918; ZIP sin validation/. Ver `docs/EDITOR_0924.md` y `docs/CONTINUITY_0924.md`.

# Xactora Engine 0.9.23 — Preview automático y caché temporal

- Selección de GLB rígido, malla y .mat genera preview 3D automático cancelable; cache de salida en tmpdir del OS, 64 entradas LRU/16 MiB por servidor, claves por ID y dependencias. Sin render en cache hit. Retirados los botones solicitados de GLB/mallas. Malla individual reutiliza las primitivas originales. No render por scroll ni segundo renderer.
- Operador aprobó auditoría nativa 0.9.22. Nueva auditoría de malla pendiente; 761/761 Node, 252 sintaxis, Chromium/HTTP/disco reales y GPU/LocalStorage simulados, 0 errores de página. Benchmark local UI P50 hit 147,4 vs miss forzado 200,6 ms (−26,52%). START 8918; ZIP sin validation/. Ver `docs/EDITOR_0923.md` y `docs/CONTINUITY_0923.md`.

# Xactora Engine 0.9.22 — Previsualizaciones 3D explícitas

- Preview de GLB rígido y material `.mat` con el renderer PBR existente, salida offscreen 256 px y encuadre conservador; miniatura 64 px bajo demanda en caché compartida, liberación de recursos temporales y restauración de escena. No preview automático de modelos por scroll ni preview interactivo todavía, por coste de reconstrucción de batches y targets. Sin dependencias ni shaders nuevos.
- 755/755 Node, 252 sintaxis, Chromium real con GPU/LocalStorage simulados. Nueva auditoría nativa `preview3D` de material/GLB, restauración HDR y ownership, pendiente en GPU física. Núcleo +0,0468%, editor +5,9809%; sin pasada nueva en frames normales. START 8918; ZIP sin validation/. Ver `docs/EDITOR_0922.md` y `docs/CONTINUITY_0922.md`.

# Xactora Engine 0.9.21 — Panel Assets y miniaturas raster

- Iconos de tamaño constante y filas sin compresión; scroll vertical sin horizontal; detalle con tres columnas ajustables mediante ratón/teclado y scroll ambos ejes. Miniaturas PNG/JPEG/WebP visibles bajo demanda usando el decoder y presupuestos existentes, máximo 64 px, 64 resultados, una tarea concurrente, lectura máxima 8 MiB y fallback de icono. Se conservan vínculos y se invalidan miniaturas al actualizar recursos.
- 747/747 Node, 250 sintaxis, Chromium de layout (80 assets, cinco tamaños), HTTP/PNG/GLB reales mediante puente de prueba, GPU/LocalStorage simulados. Núcleo intacto, cero dependencias nuevas. START 8918; ZIP sin validation/. Ver `docs/EDITOR_0921.md` y `docs/CONTINUITY_0921.md`. Previews 3D y GLB animado pendientes.

# Xactora Engine 0.9.20 — Importación binaria de archivos grandes

- Corrección del límite reportado por el operador: transferencia binaria de File/Blob, 256 MiB por archivo y hasta 256 MiB extraídos por paquete GLB, lectura binaria acotada y reemplazo por ID. Se conserva API JSON/Base64 legada de 16 MiB, proyecto obligatorio, parser, formatos, confinamiento, registro y presupuesto del runtime. No promete memoria constante ni cargar en viewport todo archivo admitido en disco.
- 747/747 Node, 250 controles de sintaxis, HTTP real de GLB y PNG superiores a 16 MiB, comparación de bytes, límite exacto de 256 MiB con archivo genérico; Chromium con HTTP real por puente y GPU/LocalStorage simulados. Núcleo idéntico; benchmark de transporte P50 149,074 → 51,011 ms (8 MiB, 12 muestras por modalidad). START fijo 8918. Sin dependencias nuevas; ZIP sin validation/. Ver `docs/EDITOR_0920.md` y `docs/CONTINUITY_0920.md`.

# Xactora Engine 0.9.19 — Proyecto obligatorio y sesión local del navegador

- Eliminada la configuración global en disco: preferencias y sesión se guardan exclusivamente en LocalStorage, con claves `xeProjectName`, `xeProjectPath`, `xeProjectScene` y `xePreferences`. Los proyectos externos y `project.json` permanecen compatibles.
- Al entrar: restaurar proyecto/escena si ambos identificadores existen y el proyecto es válido; de lo contrario, mostrar modal obligatorio para crear o abrir un proyecto, con el editor bloqueado y el bucle del viewport detenido. Importar abre el selector nativo únicamente después de activar un proyecto.
- Puerto fijo de START: 8918; `npm start` conserva 8080, origen independiente. Si está ocupado, detener el servidor anterior; no hay cambio de puerto automático. Las referencias antiguas a configuración global en las secciones históricas no son instrucciones vigentes.
- Pruebas: 746/746 Node, 250 sintaxis; integración Chromium con HTTP/disco/GLB/PNG reales y almacenamiento de navegador/GPU simulados por restricciones del entorno. Núcleo 89 módulos idénticos. Sin dependencias nuevas. No incluir `validation/`. Ver `docs/EDITOR_0919.md` y `docs/CONTINUITY_0919.md`.

# Xactora Engine 0.9.18 — Selector de importación y distribución

- Importar abre el selector de archivos nativo antes de comprobar si hay proyecto. Sin destino, después de seleccionar, se permite abrir o crear un proyecto explícitamente, manteniendo la selección; cancelar no escribe nada. Con proyecto activo, conserva la carpeta del panel. Mismo servicio, límite 16 MiB, IDs y desglose de GLB.
- ZIP sin `validation/` por decisión del operador; las referencias históricas de la documentación apuntan a entregas anteriores. Pruebas Node y auditorías ejecutables conservadas. START 8918. Ver `docs/EDITOR_0918.md` y `docs/CONTINUITY_0918.md`.

# Xactora Engine 0.9.17 — Materiales vinculados y texturas actualizables

- `.mat` JSON por defecto; legado `.material.json` compatible. Materiales de paquetes GLB rígidos resueltos por ID y prestados al importador; edición al confirmar cambios, reemplazo/recarga de imagen por ID, badges según relaciones reales. Sin nuevos módulos de producción, dependencias ni shaders; sin procesamiento extra por frame.
- 744/744 Node, 250 syntax, Chromium/HTTP/PNG/GLB reales con GPU simulada, 0 errores de página. Benchmark de ownership: 2→1 materiales, 160→80 bytes lógicos uniformes; no mejora CPU demostrada. Auditoría nativa del reemplazo añadida y pendiente en hardware real. START 8917. Ver `docs/EDITOR_0917.md`, `docs/CONTINUITY_0917.md`, `validation/release-0.9.17.json`.
- Pendientes: miniaturas reales, preview 3D, GLB animado, reimportación estable, archivos grandes, cache/desalojo, audio y gameplay.

# Xactora Engine 0.9.15 — Corrección de importación de assets

- Importar responde sin proyecto, selector nativo síncrono, arrastre externo al panel, progreso y resultados por archivo, sin abortar el lote por un error. Mantiene límite 16 MiB y no sobrescribe; añade `Editor asset import JSON` para diagnóstico. El fallo exacto del operador no se reprodujo con proyecto válido en Chromium Linux.
- 739/739 Node, 249 controles de sintaxis, regresión Chromium con selector real, HTTP real por puente y GPU simulada. Límite exacto comprobado por HTTP/bytes en disco. Núcleo idéntico; editor +1,95%. START 8915. Ver `docs/EDITOR_0915.md`, `docs/CONTINUITY_0915.md` y `validation/release-0.9.15.json`.

# Xactora Engine 0.9.14 — Identidad compacta y previsualización de assets

- Auditoría WebGPU nativa de 0.9.13 aprobada por el operador: gizmos, cursor, HDR, PBR, restauración y liberación; `validation/native-editor-0.9.13-operator.json`. El campo adapter está vacío, no identifica hardware por sí mismo. No implica certificación móvil ni una ejecución nativa de 0.9.14.
- Cabecera: símbolo XE y palabra XACTORA recortados por CSS desde un único `editor/xactoraengine.webp` original (94.914 B). Versión en Ayuda > Acerca de; auditorías permanecen agrupadas. Favicon WebP explícito y redirect HTTP de `/favicon.ico` al mismo archivo, sin imagen adicional.
- Assets: previsualización explícita en Inspector de PNG/JPEG/WebP, resolución original y canvas de hasta 256 px; información GLB (incluida estructura animada) mediante parser existente, sin importar mallas ni texturas. 738/738 Node, 249 checks, DOM Chromium + HTTP real con GPU simulada aprobado. Núcleo 89 JS idénticos; editor +2,58%. START 8914. Ver `docs/EDITOR_0914.md`, `docs/CONTINUITY_0914.md` y `validation/release-0.9.14.json`.

## 0.9.13 — Cursor y selección de modelos

- Logo oficial original único; iconos de importación, parent y material; auditorías en diálogo; conteo de actantes por escena; inspector sin ID.
- Cursor de autoría real protegido, colocación en cursor, metadata opcional y codec compatible hacia adelante; selección explícita de malla GLB de proyecto por ID.
- 737/737 Node, 249 checks, DOM/HTTP/GLB/PNG reales con GPU simulada. Auditoría nativa del cursor agregada, ejecución pendiente. Ver EDITOR_0913.md.

# Xactora Engine 0.9.12 — Identidad y editor profesional

- Xactora Engine; Actant/Actante, alias de API compatible y mismo ECS. Cabecera compacta Assets, toolbar por iconos, doble clic en carpetas y entrada `...` solo si existe padre; `models`/`materials` virtuales. Contador total en pestaña Jerarquía, inspector Actante, menú contextual nativo cancelado. Ayuda centraliza auditorías con icono insecto y enlaces a demos/smokes.
- Auditoría GPU editor ampliada con textura PNG por ID y comparación HDR/restauración/liberación. Ejecución nativa pendiente (localhost bloqueado). 733/733 Node, 249 checks; DOM + HTTP real con GPU simulada aprobado. Medición de cabecera/toolbar 93.36→42.59 px (-54.38%) en viewport 1440x900; +55 px de listado. START 8912; ver `docs/EDITOR_0912.md`, `docs/CONTINUITY_0912.md` y `validation/release-0.9.12.json`.

# 0.9.11 — Texturas persistentes y ampliación PBR (G/H)

- Materiales de proyecto con mapas de color base, normal, ORM, AO separado y emisión; color HDR emisivo, modos alpha opaque/mask/blend, cutoff, escala normal e intensidad AO. IDs persistentes, restauración al reabrir, propiedad y deduplicación del TextureManager existente. PNG/JPEG/WebP/KTX2 según capacidades. Sin nuevos shaders ni sistemas de runtime. Ver `docs/EDITOR_0911.md`.
- 731/731 Node, 249 sintaxis; Chromium DOM + HTTP real + decodificación PNG real + TextureManager real con dispositivo simulado. Núcleo 89 JS idénticos a 0.9.10 (756870 B); editor 139152→145528 B (+4.58%). Benchmark CPU de autoría A/B aislado: P50 17.822→0.008 ms al editar parámetros sin recargar mapas; no es FPS ni prueba GPU. Native GPU pendiente por bloqueo de navegación local. START 8911, npm start 8080, `/editor/`. Audio externo, GLB animado, Play/Stop y bloque F abiertos.

# 0.9.10 — Assets persistentes y materiales básicos (G/H)

- Importación acotada de archivos, IDs persistentes en project.json, movimiento/rename individual sin sobrescritura, GLB rígido reutilizando loader y codec, material PBR básico editable y asignable, reconstrucción de referencias. Texturas/audio aún archivos, no vinculados; animación/prefabs completos, play/stop y exportación pendientes. Ver `docs/EDITOR_0910.md`.
- 727/727 pruebas Node, 249 sintaxis, DOM Chromium + HTTP real + importador GLB real con renderer simulado aprobado. 89 JS de núcleo idénticos a 0.9.9; 0% crecimiento. No GPU nativa ni medición de FPS. START 8910, npm start 8080, `/editor/`. F/A/G/H/I/J abiertos.

# 0.9.9 — Proyectos locales e idiomas (G/H)

- Proyectos persistentes fuera del directorio del motor: `project.json`, `assets/`, `scenes/Main.json`; base editable sugerida `Documents/projects webgpu`. Configuración global `editor/editorconfig.json` con autoguardado y último proyecto/escena. Node local, sin dependencias nuevas ni API genérica de archivos.
- Editor español/inglés, panel assets redimensionable verticalmente, navegación real por carpetas, creación exclusiva de assets de autoría, inspector de escenas, menú contextual de entidades y SVG en menús. Assets creados aún no se importan al renderer. Guardar escena explícitamente o al cambiar, sin autoguardado continuo de escenas.
- 720/720 Node, 246 sintaxis, 942 importaciones estáticas sin ciclos/imports ausentes. 89 módulos del núcleo idénticos byte a byte. DOM Chromium aprobado para nuevos workflows mediante GPU simulada y HTTP real con puente de test. No GPU nativa ni certificación móvil. Detalles: `docs/EDITOR_099.md` y `validation/release-0.9.9.json`.

# 0.9.8 — Editor workspace, assets y reglas universales (A/G/H)

- `AGENTS.md`: reglas universales completas del operador + apéndice específico. Autorización explícita previa para dependencias, cambios mayores, destructivos, costos y riesgos. `CODING_RULES.md` complementa. Ver `docs/EDITOR_098.md` para alcance, deuda y evidencia.
- Editor: toolbar SVG CSS, expansión/restauración de viewport, biblioteca inferior con mosaico/detalle, navegación, miniaturas representativas e inspector de assets, jerarquía/escenas, reordenado/parenting sobre ECS, ajustes por grupos, fuente escalable y esquineros Ice. Una raíz activa y snapshots inactivos acotados; guardado individual JSON. Assets aún internos, sin importación externa ni render individual de thumbnails. No compatibilidad universal: WebGPU depende de navegador/hardware.
- DRY: reutiliza conversión sRGB/lineal, Worker adapter y diagnósticos. ECS admite inserción ordenada opcional de hermano; mantiene API anterior. 715/715 Node, 242 sintaxis, 930 relaciones estáticas, 0 ciclos/imports ausentes/externos no nativos, 14 grupos de cuerpos idénticos en tests/ejemplos, 0 en núcleo/editor bajo criterio exacto. No certifica ausencia de duplicación semántica. Chromium DOM GPU mock aprobado, no GPU nativa. Núcleo 89 JS, 756292→756870 B (+0.0764%), gzip9 259634→259783 B (+0.0574%), dos archivos modificados, cero nuevos managers/shaders/dependencias. Editor 62978→95451 B (+51.56%) con 3 módulos de autoría y SVG CSS, sin carga en juegos. START 8908, npm start 8080, `/editor/`. F/H y certificación nativa/móvil abiertos.

# 0.9.7 — KISS/DRY, menús, preferencias y tema PCSE (A/H)

- Reglas obligatorias para **todo el repositorio**: KISS, DRY, SOLID pragmático, YAGNI, separación de responsabilidades, fuente única de verdad y Performance First. Leer `AGENTS.md` y `docs/CODING_RULES.md`. Auditoría y deuda explícita en `docs/AUDIT_097.md`.
- Editor: Archivo, Edición, Ver, Help; layer `settings` con tema Ice/Matrix/Graphite, navegación, estadísticas, ayuda y gizmos; preferencias locales por origen. Estilo adaptado de los tokens y patrones CSS de PCSE/Scenvex, sin overlays costosos. Comandos y límites compartidos; elimina reconstrucciones redundantes. Corrección de orientación de audioListener al rebasear mundo. Reusa matemática de núcleo en gizmos y referencia CPU de skinning.
- 710/710 pruebas Node, 238 controles de sintaxis. 95 módulos, 240 relaciones estáticas, sin ciclos/rutas ausentes/cuerpos idénticos sobre umbral. Chromium DOM con GPU mock aprobado. Núcleo 89 JS, 756269 → 756292 B (+0.0030%), gzip9 259621 → 259634 B; cinco archivos modificados, cero nuevos shaders/managers/dependencias. No certifica GPU, móvil ni ausencia de duplicaciones semánticas. `START.bat` puerto 8907, `npm start` 8080: `/editor/`. F sigue abierto; validar GPU nativa de gizmos/editor antes de continuar.

# 0.9.6 — Corrección de rutas del editor (H/A)

- `tools/server.js`: las URLs de directorios sin barra final redirigen con HTTP 308 a la URL canónica, conservando el query string y sin cachear la redirección. Antes `/editor` devolvía HTML con URL base incorrecta; el navegador solicitaba `/style.css` y `/main.js` en lugar de `/editor/style.css` y `/editor/main.js`. No se duplican assets ni se hardcodean puertos.
- Nueva regresión HTTP real `tests/server.test.js`: `/editor`, `/editor/`, `/editor/index.html`, query, otros directorios, CSS/JS/MIME, import de núcleo, raíz y 404. 707/707 pruebas Node; 236 controles de sintaxis. Los 89 archivos JS del núcleo quedan idénticos byte a byte. Sin cambios gráficos ni de rendimiento esperado en runtime; GPU nativa de gizmos y validación visual siguen pendientes. START puerto 8906; `npm start` puerto 8080 por defecto.

# 0.9.5 — Gizmos WebGPU nativos y Scene Studio profesional (G/H)

- **F (personajes/animación/gameplay) sigue abierto**: 0.9.2 se reasignó al contrato espacial Unity. No se confunde la implementación previa de skinning/LOD/retarget/blend trees/controller/física con la consolidación jugable final. Retomar F tras validar esta prioridad de autoría.
- `Gizmos` opcional en el núcleo, una pipeline WGSL y pasada después de present; traslación global/local por eje/plano, rotación Euler y escala local/uniforme, snap, picking conservador, grilla XZ depth-aware, iconos de cámara/luces y wireframe. Sin crear entidades auxiliares ni activos duplicados. Buffer hasta 512 KiB, sin render targets nuevos; cuando no se crea no hay trabajo geométrico/recursos GPU/pases exclusivos. La GPU nativa debe validar la pipeline.
- `editor/` Scene Studio: layout `viewport` (`panelentity`, `panelvieport`, `panelatributes`, splitters) y `scripteditor`; inspiración Unity/Unreal/PCSE sin dependencia de PlayCanvas. RMB+WASD, Q/E, Shift, rueda, F, jerarquía, búsqueda, drag/drop, historial, inspector por metadata y tipos reales. Script editor local de texto, no ejecución ni vinculación. Paleta fija de assets, no importación general todavía.
- Escena v2 mapa de entidades por ID con parent/children/componentes, coordenadas explícitas, assets compartidos. Editor guarda v2; loader v1/v2 comparte plan, compatibilidad API v1. Inspector usa `sceneComponentSchemas`, `sceneComponentOptions` y `validateSceneComponent`; campos desconocidos no se guardan silenciosamente.
- Node 706/706, sintaxis 235. Núcleo 88→89 JS, 728293→756269 B (+3.841%), gzip individual 250448→259621 B (+3.663%). Cuatro archivos existentes modificados, uno nuevo de gizmos; sin nuevos gestores globales, dependencias ni shaders de juego. Chromium DOM con mock GPU aprobado, hardware WebGPU no validado por bloqueo de navegación. No se atribuyen mejoras de FPS ni certificación móvil. START.bat puerto 8905. Ver `docs/EDITOR_095.md` y `validation/release-0.9.5.json`.

# 0.9.4 — Editor de escenas mínimo (H/G)

- 0.9.3 nativa: 233 aprobadas, cero bloqueantes, tres UV2 experimentales conocidos, 22 omitidas. Scene roundtrip HDR exacto y assets compartidos en las tres escenas; logs preservados. Post GPU P50/P95 City 1.572864/1.835008, Mountain 1.048576/1.245184, Lighting .32768/1.703936 ms (sesiones independientes).
- Editor independiente en `editor/`: jerarquía, creación de primitivas/grupos/luces/cámaras, inspector parcial, duplicado/eliminación, viewport y JSON versionado con paleta fija. Reutiliza World, Renderer y API de escenas; no copia assets ni agrega código al runtime. Contrato y prueba manual en `docs/EDITOR_094.md`. No es un editor completo ni un juego publicado.
- 694/694 tests, 229 checks, núcleo 88 JS / 728293 B sin cambios byte a byte. START puerto 8904. HTTP local verificado; Chromium bloqueó localhost en este entorno. Editor nativo/UI pendiente, junto con undo/redo, gizmos, assets externos e integración jugable, audio/input reales, sesión larga y móvil. Path Tracing Baker pospuesto.

# 0.9.3 — Escenas y prefabs básicos (G/A)

- 0.9.2 nativa: 233 aprobadas, 0 bloqueantes, 3 experimentales UV2 conocidos, 22 omitidas. World axes GPU exacto en City, Mountain y Lighting. 11968 callbacks / 2476 moving frames, ninguno >25 ms; no sesión de diez minutos. Logs conservados.
- API inicial `serializeScene` / `instantiateScene`: descriptor versionado LH, jerarquía, TRS o matriz, enabled, render rígido con assets compartidos, cámaras, luces y colliders primitivos. Valida antes de crear entidades, verifica ownership/kind en sets existentes del renderer, rollback si falla el commit. Sin otro manager ni trabajo por frame. No serializa estado vivo ni assets GPU. Ver `docs/SCENES_093.md`.
- 691/691 tests Node, 226 checks, núcleo 87→88 JS, 719027→728293 B (+1.289%), gzip9 247400→250448 B. Un módulo nuevo y una exportación. START puerto 8903, Run All incluye `Scene roundtrip GPU audit JSON` dentro de materiales. Validación nativa 0.9.3 pendiente. Path Tracing Baker pospuesto.

# 0.9.2 — Coordenadas Unity (A/F/G)

- Mundo LH: +X derecha, +Y arriba, +Z adelante; cámara/luz sin objetivo usan +Z. Vista GPU privada -Z; GLB convertido una vez al importar, audio en la frontera Web Audio. Contrato obligatorio: `docs/COORDINATES.md`. Cambio incompatible de semántica espacial; regenerar sidecars GLB de versión semántica 1 (ahora 2).
- 0.9.1 nativa: 233 aprobadas, 0 bloqueantes, 3 experimentales UV2 conocidos, 22 omitidas. 0.9.2: 685/685 tests Node, 224 checks de sintaxis, 87 archivos JS núcleo, 718363→719027 B (+0.092%), gzip9 247175→247400 B. Sin nuevos managers ni shaders/pipelines nuevos; se ajusta código existente. START puerto 8902. Run All incluye World axes GPU audit JSON; GPU nativa 0.9.2 pendiente.

# 0.9.1 — Runtime: entrada (F/A)

- 0.9.0 Lighting nativa: 77 aprobadas, cero bloqueantes, 1 experimental UV2 conocido, 8 omitidas. Web Audio nativo pendiente.
- Input perezoso en `engine.input`, teclado del canvas enfocado, punteros activos mouse/touch/pen y gamepad bajo demanda. Sin trabajo automático por frame, sin cambios de shaders, sin dependencias. 678/678 tests, 224 checks, núcleo 86→87 JS, 715434→718363 B (+0.409%), gzip9 246325→247175 B. Ver `docs/RUNTIME_091.md`. START puerto 8901. Auditoría sintética en navegador y prueba manual de dispositivos, más audio nativo, sesión prolongada y móvil pendientes.
- Agrupación propuesta: 0.9.2 gameplay/personajes, 0.9.3 API/escenas, 0.9.4 editor mínimo/integración, 1.0 RC tras gates. No calendario ni garantía de que cada bloque se cierre en una versión. Path Tracing Baker pospuesto.

# 0.9.0 — Runtime: audio (F/A)

- 0.8.3 nativa: 233 aprobadas en tres escenas, cero bloqueantes, 3 experimentales UV2 conocidos, 22 omitidas. Entrada y asignaciones decodificadas válidas, reservas finales cero. Logs conservados.
- AudioSystem: buses master/music/sfx/voice perezosos, límite central de voces 16/32/64, reemplazo seguro, desconexión inmediata y cierre idempotente. Sin nuevo manager ni shader. 674/674 tests, 221 checks, 86 JS núcleo, 713044→715434 B (+0.335%), gzip9 245770→246325 B. Ver `docs/RUNTIME_090.md`. START puerto 8900. Prueba Web Audio nativa independiente por gesto; Run All GPU, sesión larga y móvil pendientes. Path Tracing Baker pospuesto.

# 0.8.3 — Admisión de asignaciones decodificadas GLB (A/E)

- 0.8.2 GPU nativa Lighting: 77 aprobadas, 0 bloqueantes, 1 experimental UV2 conocido, 8 omitidas. Presupuesto agregado y cancelación correctos, reserva final 0, sin asignaciones rechazadas. Post GPU P50/P95 .32768/.32768 ms, igual a 0.8.1; CPU render P95 .295 vs .315 ms (sesiones independientes).
- `ResourcePolicy` reutiliza validación central de reservas con un presupuesto decodificado separado (50% del trackedTarget, 48/128/256 MiB en auto). `CooperativeWork` carga cumulativamente las asignaciones explícitas de accessors, vértices intercalados, índices generados/convertidos y readback RGBA antes de crear esos arrays. Rechaza exceso y libera su reserva en finally. Conservador: puede contar temporales ya liberados y rechazar una importación válida grande; no es una medida del pico de RAM física.
- 670/670 tests, 219 controles de sintaxis, 86 archivos núcleo, 711838→713044 B (+0.169%), gzip9 245482→245770 B. Tres archivos de núcleo modificados, cero managers/shaders/pipelines nuevos, cero trabajo por frame. Ver `docs/STABILITY_083.md`. START puerto 8803. GPU nativa 0.8.3 pendiente.

# 0.8.2 — Presupuesto agregado de entrada (A/E)

- 0.8.1 nativa: City 78, Mountain 78 y Lighting 77 aprobadas; total 233, cero bloqueantes, tres fallos experimentales UV2 conocidos, 22 omitidas. Logs preservados. Regresión de escritorio aprobada; estabilidad prolongada y móvil pendientes.
- ResourcePolicy contabiliza bytes fuente GLB/WGLM de importaciones activas; CooperativeWork libera la reserva al finalizar, cancelar o fallar. El lector compartido reserva longitud declarada válida y ajusta por bytes reales. No hay espera ni cola nueva: rechaza exceso de presupuesto y permite reintentar. `maxInputBytes` ya no permite sobrepasar el presupuesto agregado del perfil. No es límite de RAM real o datos decodificados.
- 667/667 tests, 219 checks; 86 archivos núcleo, 710633→711838 B (+0.170%), gzip9 245106→245482 B. Sin managers, shaders, pipelines ni trabajo por frame nuevos. Ver `docs/STABILITY_082.md`. START puerto 8802, validación nativa 0.8.2 pendiente. Path Tracing Baker pospuesto.

# 0.8.1 — Core stabilization & architecture cleanup (A)

- 0.8.0 nativa: 77 aprobadas, 0 bloqueantes, 1 experimental UV2 conocido, 8 omitidas. Entrada GLB limitada/abortada sin asignaciones rechazadas. Ciclo de vida 8092 B/28 → 0.
- Consolidación de lista de texturas, preparación de grupos y guard de propiedad; corrección de flags de mapas explícitos y rollback al fallar una máscara durante streaming. Sin features visuales, shaders, managers ni layouts nuevos. Cuatro regresiones nuevas; 665/665 pruebas, 219 checks. Núcleo 86 JS, 709280→710633 B (+0,191%), gzip9 244728→245106 B (+0,154%).
- Reglas obligatorias `AGENTS.md` y `docs/CODING_RULES.md`; auditoría, ownership, ABI y pendientes en `docs/STABILITY_081.md`. START puerto 8801. Validación nativa 0.8.1 pendiente: Run All de las tres escenas, giro sostenido, móvil y freeze API. A continúa transversalmente, E retoma presupuesto agregado tras validar sin bloqueantes. Path Tracing Baker pospuesto.

# 0.8.0 — Streaming y memoria (E)

D cerrado para el alcance básico validado: tres corridas 0.7.7, 231 aprobadas, 0 bloqueantes, 3 experimentales UV2 conocidos, 24 omitidas. Agua HDR/restauración exacta, P50/P95 iguales al PBR convencional dentro de cada corrida. Nubes P50 +62.5%, +25%, +100% en las tres nuevas sesiones A/B; coste no nulo, móvil pendiente. Alcance avanzado ambiental diferido.

- Entrada GLB/WGLM compartida y acotada; GLB por defecto usa presupuesto de fuente existente por perfil, override `maxInputBytes` y cancelación `signal`. Rechazo previo a parse/GPU y aborto de red al disponer o perder dispositivo. Cap por archivo, no RAM total, ni decodificación, ni reserva concurrente. No nuevo manager/pipeline.
- 661/661 pruebas, 219 controles JS, 86 archivos núcleo, 707349→709280 B (+0.273%), gzip9 243902→244728 B. Ver `docs/STREAMING_080.md` para límites, compatibilidad y auditoría nativa pendiente. START puerto 8800. Próximo E: memoria agregada y streaming regional; F–J pendientes. Path Tracing Baker pospuesto.

# 0.7.7 — Open water (D)

Native 0.7.6 Lighting Lab: 77 passed, 0 blocking, 1 known experimental variable UV2 LOD, 8 skipped. Clouds: 5176490 changed HDR channels, 2166884 mid-transition and 5168798 phase-dependent; exact repeat, restore and hidden-sky comparison; no extra GPU bytes, draws or dispatches, cube revision unchanged. Off/on P50 .458752/.393216 ms, P95 1.507328/.720896 ms, 12 samples per mode; no causal speedup claimed. Post P50/P95 .524288/2.097152 vs .589824/1.900544, independent sessions. CPU render P95 .305 ms; previous full CPU profile absent. Native log preserved.

- `renderer.createMaterial({water:true})` creates an opaque nonmetallic realtime PBR material, defaults dark teal linear RGB and roughness .12. Color and roughness configurable; existing textures, lights, shadow reception, fog, local/global IBL, batching and mesh LOD remain available. `specularAA:false` opts out of normal variance filtering, while wave footprint fade remains active. Two wave modes occupy unused material surface.w values .125/.375; 80-byte material layout, bindings and ordinary paths unchanged. Water rejects lightmaps, weather coatings, unlit/Lambert and blend/mask modes; direct regional lightmap and impostor requests reject water. Mesh LOD remains permitted. No new pipeline or shader module.
- Two analytic periodic normal waves, existing camera game clock (8-second phase repeat), world XZ period 16 units, upward-facing normal mask; derivative footprint fades undersampled waves before existing specular AA. SH alpha words 23/27 contain origin X/Z remainder, same 160-byte global update (two extra remainder operations per frame, even with no water). No extra textures, GPU buffers, per-instance fields, draw or dispatch for replacing an ordinary material. An additional water surface still has normal mesh costs. This is opaque visual water, not refraction, geometric waves, fluid/shoreline, underwater rendering, buoyancy, wind-coupled spectrum or planar/SSR reflections. Existing generic dielectric Fresnel F0=.04, not physically exact water IOR. No cloud reflection integration. Large coordinate precision depends on Floating Origin; origin packing tested in Node, native rebase visual comparison not performed.
- Optional preview `?scene=lighting&lightmaps=1&water=1`; standard audit baseline without water query flag. `Water GPU audit JSON` within material audit uses black diffuse and HDR gradient environment, compares ordinary and water materials, frozen repeat, moving phase, 8-second loop, no-reflection, restoration, draw/dispatch/bytes invariance and 12 interleaved GPU samples per mode. Native WGSL compile, HDR and GPU timings pending. Node tests exercise ABI, validation, LOD/impostor exclusion, resource release, origin packing and derivative placement. First full test run 655/656 due to old specular-AA source regex; updated to assert both branches and derivative order, final 656/656.
- Local 656/656 tests, 217 syntax checks. Core 85 JS, 706094 -> 707349 B (+0.178%), per-file gzip9 243426 -> 243902 B. 6 existing source files changed. No new managers or dependencies. D baseline completion conditional on native water validation; mobile/long-run and advanced environment scope remain open. Next: E, streaming and memory, avoiding redundant systems. Path Tracing Baker deferred.

# 0.7.6 — Procedural cloud layer (D)

Native 0.7.5 Lighting Lab: 77 passed, 0 blocking, 1 known experimental variable UV2 LOD, 8 skipped. Snow cover reference 13 channels differing by one FP16 code; exact center, repeat, restore, protected/slope and lightmap. Snowfall 1200 flakes, one draw and 96 B, 64 under budget restriction, roof/release exact. Snowfall GPU P50 .327680/.327680 ms off/on, P95 .589824/1.900544 ms (+222.22%), 12 samples each; investigate sustained tail latency, no causal attribution from this small sample. Post GPU P50/P95 .589824/1.900544 vs .589824/1.507328 independent sessions. CPU profile omitted in pasted log. Native log preserved.

- `engine.weather.transitionTo('clouds',{duration:5})` selects .65 cloud coverage, otherwise clear weather. `transitionTo({clouds:.85},{duration:5})` modifies coverage without resetting other weather targets; `clouds:0` or disable removes layer. Validated [0,1], default zero; existing presets unchanged. Game time drives a bounded periodic diagonal drift; no extra clock, no phase accumulation or drift while paused. This initial layer uses fixed drift, not the wind field. Coverage and phase occupy unused SH alpha words 15 and 19, same 160-byte recurring global upload, no changes to RGB SH or probe ABI.
- Existing sky WGSL uses two frequencies of periodic interpolated value noise projected along sky direction, horizon fade and a neutral cloud color based on existing sky luminance; applied before fog. Branch skipped when coverage is zero or ray below horizon. No new manager, shader module, pipeline, draw, dispatch, texture, sampler, bind group or buffer. Sky hidden or IBL disabled means no cloud render. Cloud layer affects only the visible sky; existing cubemap, reflections, SH, direct lighting and lightmap provenance are unchanged. Not physically based atmospheric scattering, wind-coupled transport, volumetric clouds, cloud shadows, cloud reflections or automatic weather simulation. Use existing weather light scales explicitly for lighting changes.
- `Clouds GPU audit JSON` inside existing weather audit uses isolated upward sky camera, unchanged light settings, checks coverage/phase, frozen repeat, exact restore and hidden sky, resource/draw/dispatch/cube revision invariance, and 12 interleaved serialized GPU timing samples per mode if timestamps supported. Native WGSL and mobile cost pending. No FPS claim from Node tests.
- Local 654/654 tests, 217 syntax checks. Core 85 JS, 705061 -> 706094 B (+0.147%), gzip9 242979 -> 243426 B (+0.184%), one existing source file modified. Next: open water, then consolidate conservative D and move toward streaming/memory. Path Tracing Baker deferred.

# 0.7.5 — Snowfall and surface snow (D)

Native 0.7.4 Lighting Lab: 77 passed, 0 blocking, 1 known experimental variable UV2 LOD, 8 skipped. Puddles reference, repeated/restore, slope, protected/dry and lightmapped HDR comparisons exact; 500814 changed channels; no extra draws, dispatches or bytes. Wet vs puddles GPU P50 .360448/.327680 ms (-9.09%), P95 1.245184/.655360 (-47.37%), 12 samples per mode. Not a causal acceleration. Native log retained. Post profile .589824/1.507328 ms versus .524288/.851968, independent runs.

- `engine.weather.transitionTo('snow',{duration:5})` drives snowfall and snowCover to 1. `{snow:0}` retains cover; `{snowCover:0}` melts it through explicit transition. Both validated [0,1], clock and interpolation shared; clear/disable reset. No autonomous temperature, melting or accumulation simulation.
- Existing ParticleSystem mode 3 uses wrapped camera-local volume, slower fall (-2 units/sec), round additive flakes, shared wind, culling, screen/count/memory budget, same shelter query (legacy `rainShelter` controls both). 1200 normal / 400 low requested, rain before snow before splashes when mixed. 96 bytes and one instanced draw per admitted snowfall emitter; zero when disabled or sheltered, no per-flake data, texture, dispatch, new pipeline or manager. Snow/rain may coexist. Additive flakes are a visual approximation; no opaque flake occlusion of underlying color, physical collisions, snowfall visible through windows or snowdrifts.
- Existing weatherExposure opt-in on lit PBR non-impostor surfaces. Snow cover uses SH alpha word 11, upward-facing mesh-normal mask smoothstep(.5,.95,y), mixes roughness toward .85, metallic toward 0 and base RGB toward [.85,.9,.95]. Existing wetness precedes snow color; emission/normal maps unchanged by snow. No extra textures, material bytes, passes or uniform upload. Approximate surface coating, not new geometry or snow GI; baked lighting remains an approximation, no per-surface shelter detection. No claim of wet/snow impostor equivalence.
- Native `Snow cover GPU audit JSON`: reference, mid, protected/slope, repeat/restore, lightmap and resource/draw checks. `Snowfall GPU audit JSON`: phase, count, roof, cap, release and 12 GPU timestamps per mode. Both within existing registered audits; native WGSL and mobile validation pending. Local 653/653 tests, 217 syntax checks. Core 85 JS, 703936 -> 705061 B (+0.160%), gzip9 242714 -> 242979 B. Three existing core files changed. Next: clouds and open water, then streaming/memory. Path Tracing Baker deferred.

# 0.7.4 — Standing water coating (D)

Native 0.7.3 Lighting Lab: 77 passed, 0 blocking, 1 known experimental variable UV2 LOD, 8 skipped. Splash fixture: 44,511 changed HDR channels, repeat/restore/dry exact, 2,520 particles and 192 B with splashes. GPU P50/P95 .327680/1.310720 ms both modes (12 samples each), no measured overhead in fixture; not zero-cost universally. Post GPU P50/P95 .524288/.851968 vs .589824/2.162688 (independent sessions). CPU render profile missing from supplied log; particle JSON truncated after partial on state. Native log retained as received.

- `engine.weather.transitionTo('rain',{duration:5})` now targets wetness and puddles 1 alongside rain. `transitionTo({rain:0},{duration:3})` retains accumulation; `transitionTo({puddles:0},{duration:10})` drains standing water while keeping wetness. `puddles` preset is standing water without rain; `clear`/disable reset. Value [0,1], same game clock and smooth transition. Explicit weather choreography, not autonomous hydrology or evaporation. Partial weather updates retain target values.
- Existing opt-in `weatherExposure` controls standing water together with wetness and slope: smoothstep(.9,.99,meshNormal.y) on upward-facing PBR non-impostor surfaces, roughness lowered toward .045, mapped normal blended toward mesh normal before specular AA; degenerate blend guarded. No change to albedo beyond existing wetness, no direct modification of emission, no puddles on Lambert/unlit/impostor paths. Existing UV/lightmap sampling unchanged. Reuses environment SH alpha word 7, existing 160-byte recurring upload; no new material fields, textures, passes, managers or pipelines. Uses interpolated mesh normal rather than geometric drainage or elevation. Uniform film over authored exposed regions, not shaped puddles, physical water, flow, ripples, refraction or planar reflections; artists can delimit regions with material assignment. No spatial shelter for materials beyond authored exposure.
- Native fixture in material audit compares wet vs standing water, explicit PBR equivalent, mid state, dry/protected/sloped exact restoration and lightmapped variant, draw/dispatch/bytes, 12 serialized GPU timestamps per mode. Separate console line `Puddles GPU audit JSON` to avoid truncation. Native compilation, visuals and timings pending; no mobile claims. Existing experimental UV2 unchanged. Path Tracing Baker deferred.
- Local 650/650 Node tests, 217 syntax checks. Core 85 JS, 703387 → 703936 bytes (+0.078%), per-file gzip9 242561 → 242714 bytes. Two core files changed. Next: snow and clouds, water, then streaming/memory; preserve conservative gates.

# 0.7.3 — Local rain splashes (D)

Native 0.7.2 Lighting Lab: 77 passed, 0 blocking, 1 known experimental variable UV2 LOD, 8 skipped. Shelter 2400 → 0 → 2400 drops, 96 → 0 → 96 B, exact HDR inside/exit/restore; cached checks zero. Post GPU P50/P95 .589824/2.162688 ms vs .589824/1.114112 (independent sessions, not causal); CPU render P95 .310 vs .300 ms. Native log retained.

- Existing ParticleSystem gains optional camera-local splash patch (default on; `engine.renderer.particles.rainSplashes=false`). A bounded downward static collider query at 4 Hz game time, max distance 4 units, only when exposed rain count >=20. First eligible hit must have upward normal >=.99. Cache stored in absolute coordinates, suppress patch if camera moves outside its radius or height range. Reuse static hit predicate with rain shelter. No queries when dry or sheltered. Patch is a 4×4 unit approximation, fade at edges, short ballistic additive flecks generated by the existing WGSL pipeline. No per-drop collision, no new manager, shader module, textures or dispatch. One additional 96-byte emitter/draw while admitted; 120 normal/40 low requested at full intensity, after existing emitters and rain; shared count, screen and memory admission. Does not guarantee actual floor coverage, may spill at ledges or adjacent roofs, only local near-horizontal static surfaces; no accumulated puddles or physical simulation. Cached updates can lag .25 game seconds. No per-drop CPU work. No splash GPU timings yet; native audit compares rain-only vs splash on, repeat/restore, budget, cache, missing floor, dry release and 12 GPU samples each if supported. Phase comparison includes rain motion.
- Local 648/648 Node tests, 217 syntax checks. Core 85 JS, 701544 → 703387 bytes (+0.263%), gzip9 242051 → 242561 bytes, one core file changed. Native WGSL and mobile tests pending. Next: accumulation/puddles, snow, clouds and water. Path Tracing Baker deferred.

# 0.7.2 — Camera-local rain shelter (D)

Native 0.7.1 Lighting Lab: 77 passed, 0 blocking failures, 1 known experimental variable UV2 LOD failure, 8 skipped. Rain repeat/restore HDR exact, 2400/600/64 drops at full/quarter/capped intensity, one draw, 96 B while active, zero on release. Paired GPU P50 off/on .294912/.327680 ms (+11.11%, +.032768 ms), P95 .917504/1.179648 ms (+28.57%, 12 samples per mode). These are native fixture timings, not sustained or mobile performance. Post GPU P50/P95 .589824/1.114112 ms vs .524288/.786432 (+12.5%/+41.67%), separate sessions, CPU render P95 .300 vs .310 ms (-3.23%).

- Camera-local rain protection enabled by default in Engine; existing ParticleSystem receives the existing Physics instance. Optional `engine.renderer.particles.rainShelter=false` bypasses it. One bounded upward physics query per 250 ms of advancing game time, first active frame and time rollback; no queries when dry. Reuses the existing collider index and streamed colliders; ignores triggers, enabled dynamic/kinematic bodies, character controllers and distance-zero hits. Maximum ray length is twice the existing rain volume vertical extent (20 world units). Cache resets when rain stops or bypass is enabled. `rainSheltered` and `rainShelterChecks` report the state and queries per prepare. Suppression removes the single camera-relative rain emitter, so zero rain draws, uploads and exclusive GPU bytes under shelter. Ordinary particle emitters unchanged.
- This is a coarse camera-local approximation, not per-drop collision or a roof depth atlas. Rain outside windows disappears when the camera is sheltered; high roofs, missing/nonresident colliders and overhangs not covering the camera are not detected. Weather wetness and lighting are independent. Paused game-time cache remains frozen; changes can take up to .25 game seconds. Existing public physics raycast refreshes collider index and considers dynamic query shapes; bounded frequency does not guarantee bounded CPU time in large scenes. No shader changes, no new manager or GPU resource. No splashes yet.
- Native particle audit adds a physics-only roof, exact dry-vs-sheltered HDR and return equality, cached query count, release check; also clears preexisting rain before general particle checks. Native test pending; no GPU measurement for this release yet. Two CPU tests exercise real physics, cached calls, moving roof, opt-out, triggers/dynamic/inside/distant shapes, rebase and rollback.
- Local Node 646/646, 217 syntax checks. Core 85 JS files, 700718 → 701544 bytes (+0.118%), per-file gzip9 241752 → 242051 bytes. Two core files changed. START.bat port 8702. Next: bounded splashes/accumulation, snow, clouds and water. Path Tracing Baker deferred; mobile and long-run gates open.

# 0.7.1 — Weather rain (D)

0.7.0 native Lighting Lab: 77 passed, 0 blocking failures, 1 known experimental UV2 LOD failure, 8 skipped. Wetness reference/protected/restore/lightmapped HDR differences all zero; no added draws or dispatches. GPU post P50/P95 .524288/.786432 ms versus .524288/1.900544 ms in .65; independent sessions, no causal speedup. CPU render P95 .310 ms. Native log retained.

- `engine.weather.transitionTo('rain',{duration:5})` uses the same weather clock; preset sets rain and wetness to 1 with overcast lighting and fog. `transitionTo({rain:0},{duration:3})` stops precipitation but preserves target wetness; clear or an explicit wetness change dries it. Rain intensity in [0,1]. Default off. No automatic moisture accumulation/drying yet.
- Existing ParticleSystem, WGSL and additive/depth-tested pipeline reused; one internal emitter, no entities, per-drop CPU work, storage buffers, compute or extra render pass. One instanced draw and 96-byte uniform while admitted; 96 bytes uploaded per active frame; removed on intensity zero. Pipeline lazily initialized, shared with ordinary emitters, retained for reuse; errors reported in `rainError` and no retries until dry. Existing emitters receive priority. Density 2400 at normal quality, 800 at low tier/performance, subject to existing count, tracked resource and conservative square screen coverage budgets; 2.5% screen-height maximum quad extent. `rainInstances` is actual admitted count. Wrapped fixed-size local volume (24 x 20 x 24 units), world-aligned phase using absolute origin modulo period, boundary fading and camera-projected elongated drops. Wind horizontal velocity sampled once per emitter via existing field; depth-tested additive visual approximation. No physical collisions, splash spawning, roof/shelter detection, snow, puddles, refraction or water simulation; drops may be visible indoors. Camera movement/wind can change wrapping/fades; no claim of full trajectory continuity.
- Three local regression tests cover weather transition, memory/particle/screen admission, origin rebase, disable/release. Existing particle GPU audit now checks frozen HDR repeat, animated phase, exact off restore, full/quarter count, cap, auto screen budget, release, and 12 warmed GPU timestamp samples per on/off mode when supported. No tolerance changes. Actual WGSL compile, appearance and GPU timing still pending native run. Native audit should be run on all scenes eventually; mobiles and long-duration tests remain open.
- Node 644/644, 217 syntax checks. Core 85 JS files, 698576 → 700718 bytes (+0.307%), per-file gzip9 241051 → 241752 bytes (+0.291%). Two existing core files changed. No new manager or shader module. START.bat port 8701. Next: sheltered precipitation/splashes, accumulation, snow, clouds and water, within measured budgets. Path Tracing Baker deferred.

# 0.7.0 — Environment surface wetness (D)

Native 0.6.5 Lighting Lab: 77 passed, zero blocking, one unchanged experimental variable UV2 failure, eight skipped. Tangent basis normal/tiny UV full HDR exact in both axes, mirrored and degenerate checks pass, no extra draw/dispatch. GPU post P50/P95 .524288/1.900544 ms vs .524288/.589824 in .64; P95 +222.22%, independent sessions, not attributable to tangents. CPU render P95 .285 ms. AO exact; paired AO P50 both .32768 ms, P95 .65536/1.31072 ms (12 samples each, not a general regression estimate). C closed for conservative implemented scope only; authored tangent fidelity, temporal AA, advanced shadows/reflections remain deferred. A/mobile/long-run gates open.

- `engine.weather.transitionTo({wetness:1},{duration:5})` uses the existing clock and smooth transition; `wet` preset changes only wetness relative to clear; `clear` dries, `disable()` resets. Partial options retain target weather; existing fog override still applies. Wetness [0,1]. `createMaterial({weatherExposure:1})` opt-in, default 0 protects indoor/legacy materials; GLB import option applies to all imported materials. Exposed PBR surfaces darken linear base by up to 35% and lower roughness toward .08 (never increase roughness); normal variance filtering follows the wet roughness. Legacy scalar emission and independent RGB emission stay unchanged, Lambert/unlit unaffected. Approximate coating, not measured material-specific physics or water simulation.
- Reuse unused alpha of first global SH coefficient, already uploaded every frame even with IBL disabled. Pack exposure in fractional emission flag (.25*exposure; map flag remains integer 0/1); preserve across texture edits, atlas variants and copied impostor data. Existing shader path, no expanded uniforms, geometry, bind groups, new passes, samplers, textures, managers or clocks. Existing impostor capture remains dry, final PBR applies coating; native wet impostor equality not yet tested. Wetness modifies outgoing reflectance only; frozen baked irradiance/probes do not simulate changed bounce. Direct Lambert bake unchanged. No claim of zero GPU arithmetic cost.
- Demo opts in existing ground and open lab matte, adds wet preset to existing weather selector; all core logic independent of demo. `materialAudit` adds `wetness` fixture comparing exposed/sheltered surfaces, intermediate state, explicit color/roughness equivalent, roughness effect, exact restore, same lightmapped receiver, draw/dispatch deltas. New reference tolerance <=2 FP16 codes; prior gates unchanged. Native validation pending.
- Local Node 641/641 and 217 JS checks. Core 85 JS files, 697694→698576 B (+0.126%), per-file gzip9 240737→241051 B (+0.130%). Four core files changed. START.bat port 8700.
- Next D: precipitation via existing particle system, scalable wet/dry accumulation, snow, clouds and water. No precipitation, shelter detection, puddles, water, dynamic GI, thermal/mobile certification yet. Path Tracing Baker deferred.


# 0.6.5 — Scale-robust derivative tangent basis (C)

Native 0.6.4 Lighting Lab: 77 passed, zero blocking, one unchanged experimental variable UV2 LOD failure, eight skipped. Emissive RGB source PNG bytes [255,0,255,255], HDR half codes [16384,0,14336] match expected exactly. Constant, restore and lightmap comparisons exact, no extra draws or dispatches. AO remains exact. GPU P50/P95 .524288/.589824 ms, CPU render P95 .290 ms; independent sessions, no causal speedup. Full native log archived.

- Existing `surfaceNormal` shared by PBR (including baked variants) and impostor capture now rescales tiny UV derivatives before the determinant guard, rejecting near-collinear bases on the recovery path. Tiny raw tangent/bitangent vectors are rescaled before the existing length guard. Ordinary well-conditioned basis arithmetic is preserved; original `textureSampleGrad` gradients are retained. No extra texture samples, vertex attributes, buffers, bindings, passes, shader modules or managers. Additional conditional arithmetic in normal-mapped pixels; real cost not yet measured.
- GLB import reports `compatibility.authoredTangentPrimitives` and warns once with a count of unique source primitives whose authored TANGENT is not used. Existing morph tangent warning remains. This is robust derivative fallback, NOT full authored tangent support or MikkTSpace equivalence. To preserve authored bases correctly across LOD, skinning, morphs and regional streaming requires a separate planned integration, not a silent claim of support. No added runtime geometry cost. UV0/global sampler only.
- Native `tangentBasis` fixture uses one constant linear normal map and existing Lambert path with horizontal directional light. Compares ordinary UV to scale 1e-6, mirrored U and V, zero-area UV fallback, exact restore, and draw/dispatch counts. New numerical gate: expected interior within 2 FP16 codes, full scaled HDR within 2 codes, mirror and degeneracy black with opposing light; no existing thresholds relaxed. WGSL native compilation and numerical result pending.
- Local 638/638 tests, 217 syntax checks; core 85 JS files, 696778→697694 B (+0.131%), sum individual gzip9 240436→240737 B (+0.125%). Two existing core files changed. No new dependencies. START.bat port 8605.
- Next: validate shared tangent fallback, then close C for a conservative scope (authored tangent fidelity, temporal AA/upscaling and advanced shadows/reflections remain open pending justified budget and integration). Start D with existing environment, weather and particles; prioritize core and mobile without duplicating systems. Long-session and mobile certification still open. Path Tracing Baker deferred.

Run `Auditar materiales GPU` and inspect `tangentBasis`; also run impostor audit since it shares the function. Full native 0.6.4 log and local reports included.


# 0.6.4 — Preserve GLB PNG source channels (C)

Native 0.6.3: 76 passed, one blocking material audit, one known experimental UV2 LOD failure, eight skipped. Emissive HDR expected half codes [16384,0,14336], actual [16368,3328,14336]; 333876 differing channels compared with constant emission. Restore and lightmapped emission exact; legacy scalar and black OFF exact, no extra draws/dispatches. Native impostor audit passed. Lighting Lab GPU P50/P95 .557056/1.835008 ms (−5.56%/−3.45% against 0.6.2 uncontrolled sessions), CPU render P95 .335 ms (+9.84%).

- The embedded fixture PNG independently verified as RGBA [255,0,255,255], no metadata. Actual HDR is consistent with a red texel decremented by one and green incremented by one in Canvas decoding; actual imported 0.6.3 texels were not logged, so this is a hypothesis, not a confirmed cause. Reuse existing direct ImageDecoder PNG path for all embedded GLB PNG maps (linear and sRGB), before texture upload. Keep sRGB GPU format and sampling conversion; no CPU gamma conversion, no shader or material ABI changes. KTX2 and JPEG unchanged; Canvas fallback remains for unsupported API/formats.
- Regression test exercises public GLB import with mock RGB decoder and forbidden Canvas path, exact encoded bytes in CPU source and GPU upload, sRGB format, decoder/frame closure and resource release. Prior Canvas fallback test remains. Native emissive audit now also requires exact original source texels; existing strict HDR equality unchanged. Native compilation/appearance and real cost of 0.6.4 pending. Broader PNG import applies to albedo as well; rerun full audit.
- Local 636/636 tests, 217 syntax checks; core 85 JS files, 696784→696778 B (−6 B), per-file gzip9 240440→240436 B (−4 B), one existing core file modified. No new manager, shaders, buffers or passes. Next C: validate emission, tangents, consolidate remaining essential visual quality gates. Emissive GI and mapped impostors, alternate UVs, mobile/long-run certification pending. Path Tracing Baker deferred.

START.bat (8604), `Ejecutar TODAS las auditorías`; inspect `emissiveHDR.texels`, `exactTexels`, HDR diffs, and summary. Full native 0.6.3 log and release metrics included.


# 0.6.3 — Linear RGB/HDR emissive materials (C)

Native 0.6.2: 77 passed, zero blocking, one known experimental variable UV2 LOD failure, eight skipped. Independent AO source texels exact, packed/separate/only/direct/restore/lightmapped HDR exactly equal. Both AO modes 12 samples GPU P50/P95 .32768/.65536 ms. The previous AO gate is closed on the tested desktop. Lighting Lab post GPU P50/P95 .589824/1.900544 ms versus 1.179648/2.490368 ms in 0.6.1 (−50%/−23.68% across uncontrolled sessions); CPU render P95 .305 ms. No isolated version-to-version speedup claim.

- Existing PBR adds independent linear RGB emission to the legacy `base*emissive` term. `createMaterial({emissiveColor:[2,0,.5],emissiveMap})` accepts finite nonnegative RGB up to 65504 per channel; optional sRGB map modulates RGB. Legacy scalar and unlit behavior retained. Emission is not multiplied by base color, AO, or baked irradiance. GLB `emissiveFactor`, `emissiveTexture` and required/optional `KHR_materials_emissive_strength` supported; texture uses existing decode, owner/cache, residency and replacement mechanisms. Existing UV0/global sampler restrictions remain. No guarantee of exact PNG bytes in the sRGB Canvas path.
- Material uniform gains one vec4 before optional lightmap rect: ordinary 64→80 B (+25%), lightmapped 80→96 B (+20%). Rect moves to words 20..23, existing scalar, alpha, lightmap strength and normal/ORM indices unchanged. A common constant governs regional and resident lightmap budget checks. New material texture binding 6; lightmap texture/sampler move to 7/8. Default uses existing pinned white texture; one texture sample only when map supplied. No new shader modules, passes, managers or dependencies. Uniform and texture costs are explicit, no GPU timing claim.
- Lightmap variants inherit RGB and texture; replacement updates map flag and existing bindings, texture references retained by shared GLB clones. Conservative constant-lightmap LOD excludes emissive maps. Impostor capture reuses the explicit main material bind group, no duplicate binding creation; constant RGB remains in the copied proxy uniform, texture-mapped emission excludes impostor requests and pending bakes (no emissive atlas). Native impostor compatibility still pending. Emission does not illuminate other surfaces; offline GI transport continues rejecting emissive GLB materials. Summed HDR lighting can exceed target representable range; no new clamping of combined result.
- Embedded fixture `examples/assets/material-emissive.glb`: black albedo, magenta 1x1 sRGB PNG, factor [.5,.25,.125], strength 4, analytic emission [2,0,.5]. Constant material [2,0,.5] and off material on same plane; native audit requires exact full-frame equality for texture/constant, restore and lightmapped variants, black OFF and legacy scalar [1,.5,0] at center. Zero extra draws/dispatches for emission ON/OFF. Tests verify layouts, validation, ownership, GLB clone lifetime, texture replacement and exclusion of mapped impostors with mock device.
- Local 635/635 tests, 217 syntax checks. Core 85 JS, 694949→696784 B (+0.264%), gzip9 per-file sum 239909→240440 B (+0.221%), 8 core files changed. Native 0.6.3 pending, including WGSL compile and actual performance. Next C: verify emissive HDR and impostors, then tangent compatibility and consolidate remaining visual quality gates. Path Tracing Baker deferred; mobile/long-run gates open.

Run START.bat (8603) and **Auditar materiales GPU**; inspect `emissiveHDR`. Also run **Auditar impostores GPU** because the material layout changed. Full prior native log and release metrics included.

# 0.6.2 — Linear data-map fidelity and AO regression gate (C)

Native 0.6.1: 76 passed, one blocking materialAudit, one known experimental UV2 LOD failure, eight skipped. Independent AO center matches analytic half 14593, AO-only/restore/direct exact; packed difference 500814 channels max 4 half codes; lightmapped difference 500814 max 5. A one-level 8-bit AO discrepancy is consistent with the magnitude, but the root cause is not proven. Previous Canvas PNG color conversion in 0.5.0 was independently reproduced; do not classify this new failure as experimental or relax tolerance. GPU post P50/P95 1.179648/2.490368 ms vs .524288/.851968 ms in 0.6.0 (+125%/+192.31%), CPU render P95 .295 vs .305 ms. Uncontrolled sessions; other isolated audits remained fast. Scene pixels also changed because GLB MR without occlusionTexture now correctly uses strength zero. No causal GPU regression attributed yet.

- Runtime embedded linear PNG maps (ORM, AO, normal) now request the existing direct ImageDecoder path shared with offline bake. Direct packed RGBA/RGBX/BGRA/BGRX preserves RGB bytes and avoids Canvas color conversion/quantization. Existing Canvas fallback, sRGB import, JPEG and KTX2 paths retained. No guarantee of exact bytes when direct native RGB decoding is unavailable. No new decoder, worker or manager. Import test injects the direct decoder and asserts exact source and GPU upload bytes, one decode per source, frame/decoder cleanup and release. Actual browser decode pending.
- `surfaceORM` uses float comparisons of the existing 0/1/2/3 flags instead of converting to u32. Zero map samples for flags 0, one for 1/2 and two for 3 (not a measured GPU speedup). Same bindings, material ABI, atlas, texture ownership and shaders/modules. No new passes. This small change removes integer conversion without speculative pipeline variants.
- Native `independentAO` now logs exact three source texels and both HDR centers, requires the original PNG values, keeps strict full-image equality for packed/separate/only/lightmapped/restore/direct, and measures 12 serialized warmed GPU timestamps each for packed/separate with reversed order. The timing remains a controlled fixture, not a mobile benchmark or a comparison against the 0.6.0 shader. If bytes match but HDR differs, investigate sampling/precision, not decoder. No tolerance changes.
- Local 633/633 tests, 217 syntax checks. Core 85 JS, 694924→694949 B, gzip9 per-file sum 239907→239909 B. Two existing core files changed. No additional resource allocation or shader module. Full native 0.6.1 log and release metrics retained. Native 0.6.2 pending, so C stays open; emissive RGB and tangents remain next after correctness/performance gate. Path Tracing Baker deferred; mobile/sustained certification pending.

Run START.bat (8602) and **Auditar materiales GPU**. Inspect `independentAO.texels`, `exactTexels`, `packedActual`, `packedDiff`, `lightmappedDiff`, and `timing`. Repeat post benchmark under the same scene/settings to check the observed slowdown. No native results claimed for this release.

---

# 0.6.1 — Independent glTF ambient occlusion (C)

Native 0.6.0: 77 passed, zero blocking, one known experimental UV2 LOD failure, eight skipped. Specular AA changes 291096 HDR channels in the varying-normal fixture; flat-normal and OFF restoration are exact, zero additional draws/dispatches, unchanged 64 B material. Spatial filtering proven, temporal flicker reduction and isolated timing not measured. GPU P50/P95 .524288/.851968 ms; CPU render P95 .305 ms. Independent sessions, no causal speed claim.

- `createMaterial({aoMap,ormMap,aoStrength})` and `setMaterialTextures(material,{aoMap})` support a separate linear AO map in the red channel. GLB `occlusionTexture` uses it automatically when not shared with metallicRoughnessTexture. Shared ORM uses one sample, AO-only preserves roughness and metallic factors; strength uses existing mix and affects indirect, not direct BRDF. Existing UV0/no texture transforms/global sampler restrictions remain; unsupported AO UV/transform now fails consistently with other maps instead of silently omitting AO.
- Shared `surfaceORM` used by existing PBR and impostor capture: combines AO into existing ORM red, preserves G/B, no additional impostor atlas. Existing map uniform word encodes flags 0/1/2/3, material buffer remains 64/80 B. One extra sampled-texture binding in main PBR (binding 5; lightmap and sampler move to 6/7). Pinned white texture fallback; no new default textures or buffers. Separate AO with ORM requires one additional sample when enabled. Impostor capture samples AO, proxy uses packed ORM. Native correctness and timing not yet measured. Indirect lightmap variants retain AO, direct Lambert bake rejects AO conservatively. Safe lightmapped LOD excludes materials with AO via existing map flags. Existing texture owner/residency paths include AO, dependency snapshots track its identity.
- Embedded `material-ao.glb` fixture contains three actual PNG images, 1x1 RGBA8 each, and separate, packed, and AO-only materials. Node tests mock decode and exercise real import, texture ownership, clone lifetime, texture replacement, lightmap variants, 64/80 B ABI and cleanup. Native material audit `independentAO` loads this asset and compares the same plane under separate vs packed vs AO-only ambient, direct-only AO OFF/ON, lightmapped variants and restore. No measured native result yet.
- Local: 632/632 tests; 217 JS syntax checks. Core 85 JS, 694398→694924 B (+0.076%), sum individual gzip9 239750→239907 B (+0.065%). Six core files changed. No new managers, shader modules, passes or dependencies. Native WGSL compilation pending. START.bat port 8601. Next: emissive RGB/texture, tangent compatibility, then remaining C quality gates. Path Tracing Baker deferred; mobile and sustained certification pending.

```js
const mat = engine.renderer.createMaterial({ormMap, aoMap, aoStrength:0.5});
engine.renderer.setMaterialTextures(mat,{aoMap:null});
```
Run `Auditar materiales GPU` and check `independentAO` in Material GPU audit JSON. Full native 0.6.0 log and release metrics included.

---

# 0.6.0 — PBR specular anti-aliasing (C)

- Native 0.5.9 Lighting Lab: 77 passed, zero blocking, one unchanged experimental UV2 LOD failure, eight skipped. Native safeLOD: 4096→2050 triangles (-49.95%), 172 B optional geometry, identical full HDR and restore, no incompatible impostors, released; +1 draw and +1 dispatch from mixed LOD batches. GPU P50/P95 .524288/.851968 ms; CPU render P95 .315 ms. Independent sessions, not a controlled improvement. Lifecycle 8076→0 tracked bytes, 28→0 resources; weather exact. No mobile or sustained certification.
- Block B closed for the conservative validated scope, not the entire original lighting roadmap. Deferred: variable-irradiance UV2 LOD, HDR impostors, regional baked LOD, portable lighting provenance, automatic SH persistence and large-world probe selection, external geometry/material invalidation. Strict variable-UV2 diagnostic remains unchanged and explicitly experimental. Path Tracing Baker deferred.
- Specular AA uses the existing PBR material uniform word: -1 Lambert, 0 ordinary PBR, .25 PBR with filtering, 1 unlit. No material buffer enlargement. Default enabled when a normal map is supplied at material creation; explicit `specularAA:true` enables geometric normal filtering, false disables it. `loadGLB` forwards optional override, undefined uses per-material default. Texture changes do not change the creation-time choice. Lightmapped variants inherit the choice, impostor materials copy the word, streaming recognizes lit .25. Existing direct Lambert bake and unlit behavior unchanged.
- Existing fragment shader computes screen-space variance from final normalized normal derivatives before discard, caps the variance at .25, broadens GGX roughness as `(rough^4 + variance)^(1/4)` capped at 1; exact original roughness if zero variance. Uses same roughness for direct lighting and IBL. No extra sampling, geometry, buffers, bindings, passes, dependencies or manager. Cost of derivatives, precision, filtering quality and temporal stability require real GPU validation; no claim of FPS improvement. This is spatial specular filtering, not TAA and not full normal-map mip variance preservation. Diffuse Fresnel can also vary with IBL roughness.
- Existing Material GPU audit now calls isolated HDR fixture: changing normal gradient must alter HDR, flat normal must be exactly unchanged, off restore exact, no draw/dispatch increase. Reports center and peak half codes, not a temporal flicker benchmark. Native shader compilation and image checks pending; Node tests check code ordering and material ABI/variant/import ownership with mock GPU. 630/630 tests, 217 JS syntax checks. Core 85 JS, 693944→694398 B (+0.065%), sum individual gzip9 239557→239750 B (+0.081%). 4 core files modified. START.bat port 8600.
- Next C: verify the actual material shader in native GPU, then prioritize missing glTF PBR material features (emissive, separate AO, tangent compatibility) and evaluate contact shadows and AA against cost. Do not add a duplicate rendering path for a feature that can share the existing renderer. Finish remaining roadmap blocks D–J with mobile and long-run release gates still open.

# 0.5.9 — Conservative lightmapped LOD admission (B)

- Native 0.5.8 Lighting Lab: 77 passed, zero blocking, one unchanged experimental UV2 LOD failure, eight skipped. Baked SH actor dependency fallback and restore exactly zero differing channels, rigid equivalence and outside-volume behavior exact, zero additional draw/dispatch/cubemap bytes, resources released. 216 live callbacks, no moving frames or >25 ms gaps; no sustained/mobile certification. Post current GPU P50/P95 0.524288/1.441792 ms, CPU render P95 0.330 ms. Independent sessions, not a causal speedup/regression.
- Nonstreamed indirect WGLM import now admits automatic affine UV2 LOD only for a globally constant RGB page, untextured dielectric material, and geometry accepted by the existing exact rectangular UV2 simplifier. No new simplifier. Optional allocation starts after atlas admission, uses the existing LOD worker and resource reservation, and stores the approved material/atlas pairs on the shared LOD spec. Batches with variable irradiance retain LOD0 while baking is active even if they share a mesh with an approved receiver. Texture changes also reject the restricted LOD. `autoLOD:false` or `lodOptions.allowUV2:false` disables this path; `allowUV2:true` remains the existing explicit experimental opt-in for arbitrary UV2. Generic createMesh defaults unchanged. Streaming regional whole primitives unchanged.
- Lightmapped materials are mesh-LOD-only in the existing mobility policy; GLB impostor requests inspect the final material instead of the pre-bake base. No wasted jobs solely for already baked receivers; ordinary materials can still request impostors. No HDR impostor implementation, no new shaders, managers, passes or dependencies. Existing LOD visibility buffers and draw/dispatch overhead still apply when LOD is active.
- 628/628 Node tests, 217 syntax checks. New actual GLB and WGLM fixture (`bake-lod-affine`) contains two instances of the same 2048-triangle affine mesh, one uniform and one variable authored HDR page. Mock GPU test confirms one shared 2-triangle optional mesh (172 B), one eligible batch, variable batch full mesh, texture change/restore, no impostor jobs, opt-out, rejected placement, shared clone lifetime and exact resource cleanup. Expected mixed geometry submission 4096→2050 (-49.95%), single eligible receiver 2048→2 (-99.90%); these are topology counts, not measured FPS or actual native submission yet. Native audit extends `Static GLB transport GPU audit JSON` with `safeLOD` and strict full-image equality, actual GPU triangle counts, return to full resolution, no impostor jobs, resource release and draw/dispatch counts. Existing variable-atlas diagnostic retains max delta <=2 requirement; failure still explicitly reported.
- Core 85 JS, 692577→693944 B (+0.197%); sum per-file gzip9 239058→239557 B (+0.209%). Four core files changed. START.bat port 8509. Native 0.5.9 pending.
- Scope: this is limited LOD admission, not general UV2 LOD or lightmapped impostors. Keep the experimental variable-irradiance branch disabled by default. To avoid extending B indefinitely, validate this conservative path, then advance to C with unsupported features explicitly deferred (portable lighting provenance, automatic SH persistence/large-world probe selection, variable UV2 and HDR impostors, regional baked LOD). Mobile and long-session gates remain open. Path Tracing Baker deferred.

# 0.5.8 — Baked SH probe validity (B)

- Native 0.5.7 Lighting Lab, two complete runs: 77 passes, 0 blocking, 1 unchanged experimental UV2 LOD failure, 8 skipped each. Baked actor probe HDR, rigid equivalence, animation pose Y=.125, exit and restoration exact, no additional draw/dispatch/cube bytes, resources released. 2 probes, 288 B SH, 1536 radiosity rays. GPU post P50/P95 .524288/2.031616 and .524288/.917504 ms; CPU render P95 .330/.305 ms. Independent runs, not a controlled speedup. Lifetime 340 callbacks, no moving frames, no gaps >25 ms; no sustained/mobile test.
- `engine.setEnvironmentProbes(probes, {baked:true})` opts into existing live lighting context guard for SH-only authored probes. Install with environment enabled, under the intended lighting, before importing WGLM. Directional/ambient, static/mixed local lights, sky source identity, environment intensity, weather scales and shadow strength are checked; dynamic local lights remain realtime. Existing ordinary SH/reflection probes are unchanged. Baked reflections are deliberately rejected for this guard until their residency policy is established.
- Reuse captureBakeLighting/matchesBakeLighting and existing uniform; the probe-set identity is the last element and excluded only for the probes' own guard. Renderer passes the current context from environment.prepare through updateCamera to updateInstances, avoiding a duplicate light scan when both guarded atlas batches and probes are active. No additional scan for ordinary scenes without guards. `bakingLights:'off'` disables guarded SH without affecting ordinary environmental probes. On invalidity or restore, upload existing 784 B local-probe block once; stable frames keep existing 160 B global uniform upload only. No extra resources, shaders, passes or managers. The comparison still has CPU cost proportional to relevant lights; native cost not isolated.
- 627/627 Node tests, 217 JS syntax checks. Mock GPU test covers changed directional light, dynamic local exclusion, weather, off/on, enable/disable, rejected reflection payload, restoration, no idle block uploads, unchanged cubemap revision/bytes and resource disposal. Native probe audit now compares invalidated HDR to off with the same changed light and checks exact restore after removal. Native 0.5.8 pending.
- Core 85 JS, 691185→692577 B (+0.201%), per-file gzip9 238634→239058 B (+0.178%). Changed: src/engine.js, src/renderer/mobility.js, src/renderer/environment.js, src/renderer/renderer.js. START.bat port 8508. No new dependencies.
- Scope: this is an installation-time signature, not portable bake provenance. Probes still require explicit placement/installation, max four authored volumes; persistence can be done by the author storing descriptors and reconstructing Float32Array, but automatic package loading is pending. External geometry/material edits and arbitrary HDR in-place mutations are not tracked by this guard. WGLM initial lighting validation, safe lightmapped LOD/impostors, large-world probes, mobile and sustained certification remain open. Path Tracing Baker deferred.


# 0.5.7 — Shared offline GI for dynamic receivers (B)

- Native 0.5.6 Lighting Lab: 77 passed, 0 blocking, 1 known UV2 LOD experimental failure, 8 skipped. Imported lightmap context changes/restoration exact, 32 B chart uploads and 0 B matrix or idle chart uploads; regional context restored exactly. GPU post P50/P95 0.524288/1.703936 ms; CPU render P95 0.335 ms. Compared to 0.5.5, -11.11%/-13.33%/+6.35% respectively (independent sessions, not controlled). Native 0.5.7 pending.
- `bakeLocalProbes` reuses the existing static transport BVH, face radiosity and environment SH/reflection baker. Up to four authored volumes, one transport preparation per group; bounded 1–4 bounces. Optional sky bounce uses face-averaged sky contribution; first-hit solar visibility remains point-sampled. SH-only by default, no new GPU resources or runtime paths. Legacy single-probe API retains reflection default. `prepareTexturedStaticGLBTransport` geometry can be used directly.
- Two probes: 1536 shared radiosity rays vs 3072 independent (-50%); 288 B SH payload. Tests compare exact independent coefficients/cubemaps, black absorption, sky bounce, budget limits and colored GLB regional contrast. 626/626 tests, 217 syntax checks. Core src byte-for-byte unchanged (85 JS, 691185 B, 238634 B gzip by previous audit method). Native diffuse probe audit extended with skinned receiver, animation seek, region exit, exact restore, resource release and no additional steady draw/dispatch/cube bytes assertions.
- Scope: probes are authored regional environment descriptors, not per-object lightmaps. Install before importing WGLM so lightmap guard captures the correct probe configuration. Probe persistence, automatic validity/lifetime under changed lighting, and large-world probe selection remain pending; no automatic WGLM initial lighting provenance, full UV2 LOD/impostor support, mobile or sustained certification. Path Tracing Baker deferred.

# 0.5.6 — External lighting guard for imported indirect lightmaps (B)

- Native 0.5.5 Lighting Lab: 77 passed, 0 blocking, 1 known UV2 LOD experimental failure, 8 skipped. Regional atlas 0→512→0→512→0 B; source 1708 B, geometry 172 B; exact HDR restoration and moved fallback, released. Textured bounce exact (789 rays). GPU post P50/P95 0.589824/1.966080 ms; CPU render P95 0.315 ms; 268 callbacks, no moving frames or gaps >25 ms. Compared with 0.5.4, P50 +12.50%, P95 +114.29%, CPU P95 +5.00%; independent sessions, not a controlled regression. Native 0.5.6 pending. CPU render metrics extracted from truncated console JSON, not fabricated.
- Imported indirect packages capture live import-time lighting after identity/semantic validation, not at region attachment. Reuse existing light signature fields with absolute placement. Include enabled directional/ambient lights, static/mixed point/spot lights, enabled environment source/probe identity and intensity, weather sun/ambient/environment scales, shadow strength. Dynamic point/spot lights stay realtime and are excluded. Weak identity keys avoid retaining old HDR assets. Snapshot shared by variants, regional pages and clones. WGLM v1 and authored standalone maps unchanged.
- Only active imported atlas batches capture a common live context once per updateInstances call; compare per guarded batch. Validity transitions update the existing rect buffer (zero rect = existing realtime fallback) without matrix upload, geometry recreation or shadow invalidation. No upload when validity stays unchanged; restore charts when lighting returns and placement is valid. Texture stays resident until ordinary eviction. No new GPU passes, managers, shaders or core files. CPU cost scales with relevant lights and guarded batches, native overhead unmeasured.
- Limitation: initial WGLM must be authored for current lighting. v1 does not contain portable offline scene-light signature; guard detects changes after import, including eviction, not initial compatibility or external occluder/material changes, arbitrary mutable environment internals, or per-light coverage. Whole imported indirect atlas conservatively falls back on tracked changes; no rebake or direct-light suppression. Existing direct bake snapshot unchanged. UV2 LOD remains opt-in experimental.
- Node 624/624; syntax 217. Mock GPU tests: 32 B atlas update for 2 receivers, 0 matrix bytes, 0 idle atlas bytes, unchanged caster revision; light/ambient/weather changes, dynamic local exclusion, eviction, clone and rebase. Native static GLB transport audit compares invalidated HDR to bakingLights=off, restoration to original, resident and regional. Core 85 JS, 688821→691185 B (+0.343%), per-file gzip9 238035→238634 B (+0.252%). START.bat port 8506.
- Next: native validation, existing probes for dynamic GI, safe lightmapped LOD/impostors. Portable initial lighting compatibility remains an authoring requirement. Mobile/prolonged movement certification still open; Path Tracing Baker deferred.

# 0.5.5 — Regional residency for persistent GLB lightmaps (B)

- Native 0.5.4 Lighting Lab: 77 passed, 0 blocking, 1 known UV2 LOD experimental failure, 8 skipped. Binary Blob (1928 B) and persisted URL (2036 B) each import two receivers sharing a 512 B RGB9E5 atlas, exact HDR restore/moved fallback, zero extra draw/dispatch commands, owner release. Textured bounce still exact, 789 rays. Post GPU P50/P95 0.524288/0.917504 ms; live render CPU P95 0.300 ms (121 samples; performance audit line missing). P95 GPU +55.56% from 0.5.3, not a controlled comparison. 121 callbacks, no moving frames, no gaps >25 ms. Mobile and prolonged movement not certified.
- Opt-in `streamingOptions:{lightmaps:true}` with `bakedLightmaps` uses the existing StaticAssetStreaming selector and VisualStreaming regional atlas material/texture ownership. Each compatible rigid UV2 primitive remains whole, no HLOD/LOD/impostor rewriting. Shared geometry is one page per mesh; per-atlas receiver groups share variants and release their GPU atlas owner when the last attached receiver leaves, even if another atlas keeps the same geometry resident. Camera reach, existing budgets, and one shared geometry upload turn are unchanged. Authored absolute matrix is preserved across eviction, cloning and floating origin; moved charts fall back instead of reauthoring at the new transform. The base material is preserved on budget denial or allocation failure (unexpected allocation failures are reported).
- The source WGLM is read and validated in full; no HTTP range requests or network streaming. Atlas RGB is snapshotted, charged conservatively per mesh against existing CPU streaming source budget, and cleared on last asset release. Geometry upload bounded to min(8 MiB, tracked target/32); no splitting of oversized primitives. If regional preparation fails, the existing resident import is attempted within its budgets; if that fails, realtime. Regional texture denial remains until eviction/reentry; no new per-frame retry. Existing authored/generated UV2 validation remains, including conservative layout admission and full logical package limits. No automatic external light invalidation, no dynamic receiver GI, no UV2 HLOD. `streaming:false` overrides the new option. No changes to default import behavior.
- Node 622/622; syntax 217. Mock GPU tests: 0→512→0→512→0 B atlas; two distinct atlas pages over one mesh 1024→512 B while geometry stays resident; clones, transform fallback across unload/reload, origin rebasing, budget/exception fallback and CPU source release. Native audit extended with persisted URL, isolated streaming manager over actual GPU world, real HDR and eviction checks; native 0.5.5 pending. No new manager class, shader, or pass. Core 85 JS, 683795→688821 B (+0.735%), gzip 236596→238035 B (+0.608%). START.bat port 8505.

# 0.5.4 — Persistent binary GLB lightmap packages (B)

- Native 0.5.3 Lighting Lab: 77 passed, 0 blocking, 1 known UV2 LOD experimental failure, 8 skipped. Authored and generated UV2 both imported two receivers sharing one 512 B RGB9E5 atlas, exact HDR restoration, zero added draw/dispatch calls, moved fallback and owner release. Generated layout 44 B. Textured bounce exact (789 rays). GPU post P50/P95 0.524288/0.589824 ms; CPU render P95 0.370 ms. 175 callbacks, no moving frames, no gaps >25 ms. Timings are not controlled version comparisons. Long run and mobile certification remain open.
- WGLM binary sidecar stores exact Float32 RGB and UV2, Uint16/32 corner indices and a compact JSON manifest. Little-endian magic WLM1, manifest length, aligned payload, SHA-256 trailer. Entire file <=48 MiB, manifest <=16 MiB, existing 32 MiB logical atlas/8 MiB generated geometry limits. Read actual network bytes with a cap, validate checksum before JSON parsing and array views; then use the original GLB source hash, semantic validation, topology, budget, texture ownership and rollback path. Checksum detects corruption, not authenticity or external lighting changes. Little-endian hosts only. Input snapshot and network concatenation can temporarily duplicate CPU payload; limits are logical, not peak heap. No compression of HDR on disk beyond avoiding JSON number strings; GPU format selection remains existing RGB9E5/other supported path.
- Public `bakedLightmaps` option accepts the old in-memory object, ArrayBuffer/typed view, Blob/File or URL. HTTP/decode/integrity/semantic failures keep realtime and emit warning. No automatic URL discovery or per-frame work. Explicit sidecar path avoids a second fetch for models without a bake. No new manager, shader or GPU pass.
- Node 619/619, 217 syntax checks. Real disk roundtrip of authored and generated fixture, exact decoded values, deterministic encoding, mock GPU upload/lifetime, corruption/truncation/invalid manifest/oversized stream/stale GLB fallback. Generated fixture 2036 B vs 6552 B compact JSON with numeric arrays (-68.93%); authored 1928 vs 7697 (-74.95%). Both comparisons include metadata, not compressed JSON. No rebake required on load. Native audit now exercises binary Blob for authored and persisted URL for generated, retaining all prior HDR assertions. Native 0.5.4 pending.
- Core 85 JS, 677936→683795 B (+0.864%), sum individual gzip 234337→236596 B (+0.964%). One new codec module and one importer integration. START.bat port 8504.

## API

```js
import {bakeStaticGLBLightmaps} from './tools/lightmap-baker.js';
import {encodeGLBLightmapPackage} from './src/assets/glb-lightmap-package.js';
const result = await bakeStaticGLBLightmaps(glbBytes, settings);
if (!result.admitted) throw Error(result.reason);
const binary = await encodeGLBLightmapPackage(result.package);
// Store binary as model.wglm using fs.writeFile or a browser File/Blob.
// In a future session, load without running the baker:
const model = await engine.loadGLB('model.glb', {bakedLightmaps: 'model.wglm'});
```

The fixture `examples/assets/bake-transport-generated.wglm` is already baked; it is generated from the corresponding GLB with the exact settings in `tests/lightmaps.test.js`. The test reads it and verifies byte equality. Next: regional atlas residency for imported packages, external light invalidation, dynamic receiver GI, lightmapped LOD/impostors. Path Tracing Baker deferred.

---
# 0.5.3 — Generated UV2 in imported indirect lightmaps (B)

- Native 0.5.2 Lighting Lab: 77 passed, 0 blocking, 1 known experimental UV2 LOD failure, 8 skipped. Two imported receivers share one RGB9E5 atlas (512 B), exact HDR restoration and moved fallback, zero added draws/dispatches, owner release. Textured bounce remains exact at 789 rays. GPU post P50/P95 0.524288/1.507328 ms; CPU render P95 0.365 ms. 96 callbacks, no moving frames, no gaps >25 ms. No causal timing comparison; mobile and 600 s gates open.
- `bakeStaticGLBLightmaps` now accepts eligible rigid primitives without TEXCOORD_1. The existing page planner generates UV2 once per unique geometry; the producer preserves the exact chart UVs and remapped corner indices used by that bake. Optional `layouts` in the in-memory version 1 package; authored-only packages remain compatible. No runtime unwrap or duplicate generator. GLB source hash remains mandatory.
- Import validates layout identity, typed arrays, range, geometry budget (8 MiB generated geometry), device buffer limits and receiver membership before GPU upload. Each generated vertex is reconstructed exclusively from the original corner mapping, preserving position, normal, UV0, triangle order and winding. Staged replacements commit only after every layout succeeds; invalid layout uses original geometry and realtime lighting. Shared mesh, material and texture ownership unchanged. Late atlas/material failure preserves realtime materials but can retain generated geometry; the non-partitioned UV2 path and default UV2 autoLOD restriction still apply. Budget measures logical payload, not transient JS/driver memory. Source hash does not bind external illumination. Packages are trusted authored data, not proof of chart validity for arbitrary edits.
- Tests: real GLB without receiver UV2, exact uploaded corner attributes and indices, one layout for two receivers, clone lifetime, five invalid layout cases and folded seam (4→6 vertices, same two triangles). Plane fixture geometry 140→172 B (+22.86% vs no UV2), 44 B layout payload, 1024 B nominal atlas budget unchanged vs authored fixture. Folded seam geometry 140→252 B (+80%, includes UV2). Node 617/617, 216 syntax checks. Core 84 JS, 674745→677936 B (+0.473%), sum individual gzip 233489→234337 B (+0.363%). Two core files modified, no new shaders, managers or frame algorithms. Existing native static GLB audit now covers authored and generated input, HDR toggles, move fallback, restoration, commands and release. Native 0.5.3 pending.
- START.bat port 8503. Run static GLB transport audit in Lighting Lab first. Next: persist packages (bounded format), regional residency, external lighting invalidation, dynamic receiver GI and lightmapped LOD/impostors. Path Tracing Baker deferred.

## API

```js
const result = await bakeStaticGLBLightmaps(input, {
    selectReceiver: s => s.material === 0, // example selection, not a core rule
    tileWidth: 32, padding: 3, texelsPerUnit: 2, samples: 64
});
const model = await engine.loadGLB(input, { bakedLightmaps: result.package });
// Unsupported/insufficient chart layouts fail closed offline; inspect admitted/warnings.
```

---

# 0.5.2 — Imported indirect lightmap pages (B)

- Native 0.5.1 Lighting Lab: 77 passed, 0 blocking, 1 experimental UV2 failure, 8 skipped. Native ImageDecoder confirmed; face error 6.623e-9, 789 bounce rays, RGB [0.6768272612,3.4024910182,0], direct irradiance exact. Weather and GPU lifecycle pass. 210 callbacks, 18 moving, 0 gaps >25 ms; the 600 s and mobile gates remain open. GPU current post P50/P95 0.589824/2.162688 ms, CPU render P95 0.295 ms; no causal comparison across sessions.
- Offline `bakeStaticGLBLightmaps(input,settings)` reuses textured transport and memory-neutral receiver page planner. Returns `admitted`, `package`, receiver count, nominal RGBA16F atlas bytes. Package v1 includes SHA-256 of the GLB bytes, indirect-only Float32 RGB pages, node/primitive identities, exact source world matrices and texel-aligned rects. Explicit authored UV2 only. The tool rejects direct irradiance/shadow mask and unsupported transport content; no bake during gameplay. A dedup rejection returns `package:null` rather than silently expanding the atlas.
- `engine.loadGLB(input,{bakedLightmaps:package})` validates source and page layout, loads UV2 for affected meshes, maps by node/primitive, allocates via existing texture manager (auto HDR encoding), uses existing `createLightmapVariant` and `setLightmapChart`. One transaction before the root becomes active; invalid source, placement, texture/tracked budget or assignment error falls back to original materials, with warning and package resources released. Existing owner model retains atlas/materials across clones and releases them at final instance destruction. Existing placement guard rejects moved charts; `bakingLights:'off'` selects realtime. No direct light or shadow suppression, new shader or per-frame system. Source signature binds the GLB, not external lighting dependencies; user must bake for matching authored illumination and geometry. Package is an in-memory API, not a serialized sidecar format; generated UV2 installation, regional streaming integration, dynamic receiver GI and full invalidation of external scene changes are pending. UV2 meshes stay on existing non-partitioned path; late rollback retains decoded UV2, so may forgo streaming/autoLOD. Auto HDR format can differ from independent maps; 1024 B is a conservative RGBA16F upper bound, not a proof of physical VRAM or independent packed-format savings.
- Tests: 615/615, 216 syntax checks. Actual GLB + existing Renderer/TextureManager with mock WebGPU: two receivers/one atlas/one variant, original and clone lifetime, move/restore, invalid identity/duplicate receiver/matrix/nonfinite irradiance/budget and failure after first chart assignment. Original material preserved and tracked fixture resources released. Native `staticGLBTransportAudit` now also imports through public API and checks HDR toggles, move fallback, restoration, commands, release. Native execution pending; no new FPS measurement. Core 83→84 JS, 669704→674745 B (+0.7527%), gzip 231431→233489 B (+0.8892%), 3 core files changed/added. No new manager or shader.
- START.bat port 8502. Run static GLB transport audit first in Lighting Lab, then all if successful. Next: generated UV2 install, package serialization and streamed residency, external bake validity and dynamic receiver lighting. Keep UV2 LOD opt-in and strict diagnostic. Path Tracing Baker deferred.

## API (offline producer → runtime consumer)

```js
import { bakeStaticGLBLightmaps } from './tools/lightmap-baker.js';
const input = await (await fetch('./scene.glb')).arrayBuffer();
const result = await bakeStaticGLBLightmaps(input, {
    selectReceiver: s => s.mesh.uv2 != null,
    tileWidth: 32, samples: 64,
    sun: { direction: [0,-1,0], color: [1,1,1], intensity: 2 }
});
const model = await engine.loadGLB(input, { bakedLightmaps: result.package });
// Check model.warnings for fallback. The package is optional.
// No direct-light replacement is inferred from indirect irradiance.
```

---

# 0.5.1 — Exact PNG readback candidate (B)

- Native 0.5.0 Lighting Lab: 76 passed, 1 blocking textured GLB diffuse-bounce failure, 1 known experimental UV2 failure, 8 skipped. Weather exact, game smoke and lifecycle pass. 1369 live callbacks, 29 moving, one gap >25 ms; long 600 s and mobile gates remain open. GPU post P50/P95 0.589824/2.228224 ms (different sessions, no causal regression claim).
- Actual embedded PNG decoded independently with Pillow: RGBA [128,0,0,255,0,255,0,255]. Replaying unchanged JS bake with first texel [129,0,1,255] reproduces all three reported bounce sums exactly. This is consistent with pixel readback variation; the underlying browser cause is unconfirmed.
- Shared decodeGLBImage now accepts direct:true for offline PNG. Native ImageDecoder packed RGB frame copy with no colorSpaceConversion, BGRA/BGRX swizzle and X alpha fill; release frame and decoder on all exits. Canvas path remains for runtime import, JPEG, unsupported type/API/format. Decode/copy failures propagate; no silent acceptance of altered pixels. Existing decoded-byte cap applies before copying; transient decoder memory not bounded. Strict face-color audit runs before bounce and reports backend and actual/expected face colors. No tolerance change, no new frame work or GPU resources. Native exactness not yet confirmed.
- Node 613/613 and 215 syntax checks; new mock test covers direct BGRA, budget/cleanup, unsupported format/type and existing import path. Core 83 files, 668501→669704 B (+0.180%), gzip 231022→231431 B (+0.177%). Native WebGPU unavailable in this environment; no measured speedup claimed. START.bat port 8501. Run only static GLB transport audit first, then Run All if it passes. Next: complete material transport and integrated atlas ownership/rollback, dynamic receiver GI, LOD/impostors. Path Tracing Baker deferred.

# 0.5.0 — Textured diffuse transport (bloque B)

- Baseline native 0.4.4: 233 passed, 0 blocking, 3 known experimental UV2 failures, 22 skipped. Game smoke, lifecycle and weather exact/valid in all three scenes. 624 callbacks, zero moving; no completed 10-minute run. Freeze limited runtime API provisionally and advance B; long live session, mobile certification and strict UV2 diagnostic remain open. No stable/production claim.
- `prepareTexturedStaticGLBTransport` (browser/offline) and `prepareStaticGLBTransport(input,{decodedImages})` (sync, externally decoded RGBA8 Map keyed by image index) share the existing parser, geometry, transforms and transport builder. Embedded PNG/JPEG base-color, opaque rigid geometry, UV0, repeat wrapping and linear sampling at mip0. Three interior barycentric samples per triangle, sRGB decoded before interpolation, baseColorFactor × (1−metallicFactor). Reuses existing per-face linear RGB transport for planar, UV2, multibounce and probes. It is a coarse approximation, not texel-level ray-hit material sampling; high-frequency/large triangles may lose detail. No automatic bake installation or Path Tracing.
- Shared GLB source validation and browser image decoder now also used by realtime import; no new frame work, managers, shader, buffer layout or render pass. Decodes each embedded source once per bake; decoded RGBA budget 16 MiB, source budget includes per-face colors, transport budget unchanged. Browser transient decode memory is not bounded by the RGBA budget. Unsupported samplers, UV sets, transforms, texture formats, metallic-roughness/normal/emissive/AO maps, alpha and animated content rejected; runtime import remains as before. No automatic fallback to constant colors.
- Existing static GLB transport audit extended with real PNG fixture, linear interpolation analytic reference, shared face colors and direct-atlas equality, colored bounce vs black wall. Existing native GPU atlas test retained. Node 612/612, 215 syntax checks; new browser decode/native GPU audit pending. Fixture: source 344→368 B (+6.98%) plus 8 B decoded RGBA; transport 288→288 B; 789 bounce rays, red/green nonzero, blue zero and direct exact. Core 83 JS, 667969→668501 B (+0.07964%), gzip per file 230809→231022 B (+0.09228%). No measured GPU speedup.
- START.bat port 8500. Test Lighting Lab static GLB transport and Run All; keep Mountain 600 s session as remaining release gate. Next B: finish material transport and integrated atlas/material ownership/rollback, GI with LOD/impostors and dynamic receivers; then C–J. Path Tracing Baker deferred.

# 0.4.4 — Cierre de validación del runtime (candidata)

- Native 0.4.3: 232 passed, one blocking City runtime smoke timeout, three known experimental UV2 failures, 22 skipped. Mountain and Lighting Lab game/lifecycle passed (74 frames, 69 fixed steps, 28 GPU resources released, 8076→0 tracked bytes). Weather exact in all three. City timeout cause not established. No completed ten-minute sweep in supplied logs.
- Existing smoke audit now rejects hidden tabs immediately, propagates engine errors, and reports progress on timeout (same 8-second watchdog). The isolated device loss audit is attempted even after a smoke failure; the failure remains blocking. The long sweep displays active seconds and cannot be silently cancelled by audit buttons. Runtime src byte-identical; no new shaders, managers or dependencies. 609/609 Node tests; 215 syntax checks. Native 0.4.4 pending.
- START.bat 8404. City isolated smoke and Mountain completed ten-minute session are the remaining desktop validation tasks. Keep tab visible; wait for completion then download full report. Mobile remains unqualified; B–J unchanged; Path Tracing Baker deferred. See docs/STABILITY_044.md and validation/release-0.4.4.json.

# 0.4.3 — Integrated runtime smoke and long-session candidate

- Native .42: 233 passed, zero blocking failures, 3 known UV2 experimental failures, 22 skipped; 425 mesh generations per scene checked with zero tracked residual bytes. Weather and isolated GPU lifecycle exact. No sustained movement yet.
- Actual Engine loop integration fixture for character, triggers, scripts, hierarchy, pause/restart and teardown. Node with mock GPU: 74 frames, 69 fixed steps, 607/607 tests and 215 syntax checks. Existing isolated-device audit now renders the fixture before testing loss/disposal; native .43 pending. No extra runtime passes or managers; src byte-identical.
- Existing camera sweep extends to 600 seconds with sampled tracked allocation endpoints and peak. Mountain long run and native smoke remain required for desktop closure; mobile separately. Public contract proposal in docs/STABILITY_043.md. START.bat 8403. Full metrics in validation/release-0.4.3.json. Path Tracing Baker deferred.

# 0.4.2 — Streaming ownership stress (runtime candidate)

- Native 0.4.1: 233 passed, zero blocking failures, three known UV2 experimental failures, 22 skipped. Weather HDR restored exactly in all three scenes. Ordered visibility default unchanged. City A/B cost still significant.
- Existing visual streaming audit now verifies eight disjoint round trips, all outgoing mesh generations, matching return residency and final cleanup. Node mock verifies 425 meshes, peak 25 regions / 21000 B, final 0 B. 606 Node tests and 215 syntax checks. No runtime source changes. Native 0.4.2 and mobile pending; isolated audit is not a sustained session. START.bat port 8402. See docs/STABILITY_042.md and validation/release-0.4.2.json.
- Next: native stress, long live movement, API freeze and minimum game; mobile qualification separately. Path Tracing Baker deferred.

# 0.4.1 — Stable visibility default (runtime candidate)

- Native 0.4.0: 232 passed, 1 blocking weather failure in Mountain, 3 known experimental UV2 failures, 22 skipped. Lifecycle passed all three. Ordered diagnostics exact; native A/B GPU P50 City +30.14%, Mountain +6%, Lab −11.11%; not a general optimization. No new WGSL or manager.
- `Engine.create(canvas,{stableVisibility:false})` explicitly selects fast atomic compaction. Default true prepares the existing four ordered pipeline variants during renderer initialization; singleton bypass retained. Demo `stableVisibility=0` is opt-out. Strict weather and UV2 gates unchanged. 605 Node tests, 215 syntax checks. Native 0.4.1 GPU and mobile pending. START.bat port 8401. See `docs/STABILITY_041.md` and `validation/release-0.4.1.json`.
- Next: confirm native ordered default and cost; long streaming/ownership/gameplay session, API freeze, mobile gate. Keep scope bounded; Path Tracing Baker deferred.

# 0.4.0 — Runtime stabilization candidate (not certified stable)

- Reverified the exact 0.3.99 archive against the continuity SHA-256. Baseline 598/598 Node tests and 214 JS syntax checks. Candidate 604/604 tests and 215 syntax checks, 86 audit IDs in HTML; 267 unique IDs and no missing literal selectors. Browser navigation was blocked by the environment; native .4.0 GPU and mobile performance not measured.
- Engine lifecycle: device loss stops the loop, records `engine.deviceLoss` and prevents restart/cooperative GLB work on the lost device. No transparent GPU recovery; dispose then create a new engine. `dispose()` shares one completion promise, attempts all independent cleanup operations even after failure, aggregates errors, removes the uncaptured-error listener and destroys the device; constructor failures inside `Engine.create` destroy the acquired device. Invalid origin and baking mode are rejected before renderer construction. Old RAF callbacks cannot restart a stopped/restarted loop. Run All adds an isolated-device native lifecycle audit; it does not destroy the live demo device.
- Strict UV2 LOD audit remains unchanged (max half-code delta 2); only the documented bounded variable-atlas mismatch is classified as an experimental failure, still counted in raw failed totals. New coverage/restore/numerical regressions, GPU validation errors and weather mismatches remain blocking. The baked fixture no longer loses a GPU validation error when its inner test throws. No default UV2 or stable visibility changes. No shading, lightmap baker, streaming algorithm, GPU passes or manager added.
- Core: 83 files, 666533 → 667833 B (+0.1950%); per-file gzip (Python gzip level 9, mtime=0) 230429 → 230784 B (+0.1541%). Two source files changed. No CPU/GPU frame-time speedup claimed. START.bat opens port 8400 by default, with existing occupied-port fallback. See docs/STABILITY_040.md and validation/release-0.4.0.json.
- Next: native City/Mountain/Lighting Lab (Lab .99 not supplied), fast vs ordered weather reproducibility, UV interpolation/texture filtering diagnostics, ownership/device-loss review and long-session/mobile gates. Path Tracing Baker remains deferred.

# 0.3.99 — Budgeted receiver atlas pages

- Native .98: City 76/1/7, Mountain 76/1/7, Lighting Lab 75/1/8; total 227 passed, 3 failed, 22 skipped. Static GLB transport passed in all three: 344 B decoded geometry, 288 B world transport, 2 receivers/1 mesh, 64 lit and 64 blocked texels, 1024 B atlas, exact CPU irradiance and restoration, no additional draws/dispatches in the fixture. Offline preparation 3.365–4.135 ms. UV2 LOD strict failure remains (1554 HDR channels, max half-code delta 15); weather passes this run but fast ordering remains an open intermittent issue. 383 live callbacks, all stationary, no gaps >25 ms, maximum 18.425 ms. No mobile claims.
- `bakeReceiverPages` takes explicitly selected rigid receiver descriptors (including the output of `prepareStaticGLBTransport`), groups by original mesh and material identity, prepares missing UV2 once per source mesh, and divides compatible groups into full rectangular pages within individual page texel/dimension, index and geometry caps. Preflights total RGBA16F texture bytes (32 MiB default), unique prepared geometry (8 MiB), per-page geometry (8 MiB), and retained bake arrays (128 MiB). No outer gutters or unused tile slots; no implicit resolution reduction. Temporary BVH/rasterization memory and JS/driver overhead are not included in these logical budgets. Reuses one BVH and radiosity preparation across pages in the same call, rather than rebuilding for each page. All changes are offline tools or diagnostics; no src changes.
- Conservative RGBA16F dedup admission: each tile's encoded RGB and optional mask are fingerprinted with a 32-bit hash. Equal native tiles always match; collisions can only reduce the independent-cache byte lower bound and reject a candidate, not admit memory overhead. `admitted:false, reason:'independent-dedup'` means callers should keep independently cached maps rather than apply the shared pages. Candidate data remains available for inspection. This is a conservative estimate for the intended mip-0 RGBA16F format, not a physical VRAM measurement or a comparison with compressed RGB textures. Material identity is necessary but callers must also select compatible static render configurations; no automatic material or scene replacement yet.
- Example: `const t=prepareStaticGLBTransport(bytes); const p=bakeReceiverPages({receivers:t.surfaces.filter(s=>eligible(s)),geometry:t.geometry,tileWidth:32,padding:3,sun,samples:64});` Inspect `p.admitted` before using `p.pages`. Each page has `material`, `receiverIndices`, `items` with geometry/transform/rect and `bake` data. Indices refer to the selected receivers array, not original GLB node indices. All receiver transforms remain subject to existing affine validation.
- `Receiver pages GPU audit JSON` compares five individually lit receivers across two material groups and a 1024 B page cap: expected 5→3 batches, two fewer draws/dispatches, 2560 B texture payload in both modes, actual active buffer subtotal, native HDR equivalence and exact restoration. Four-blocker fixture uses 384 radiosity preparation rays once versus 1920 for five independent preparations (−80%, verified offline); total offline time and GPU speedup are not assumed. Identical-tile grouping is rejected by the new admission check. Native GPU validation pending.
- Next: textured material transport and integrated offline asset/material binding lifecycle, GI/impostors, general lit moving receivers, and the two known stability diagnostics. Path Tracing Baker deferred.

# 0.3.98 — Static GLB transport for offline lighting

- Native .97: City 75/1/7, Mountain 74/2/7, Lighting Lab 74/1/8; total 223/4/22. Mixed shadow mask passed all three. CPU full/mixed P50 City .1825/.240, Mountain .180/.2725, Lab .160/.1825 ms. Mixed validation P50 .075/.110/.035 ms. GPU full/mixed .262144/.262144, .360448/.393216, .458752/.393216 ms; 12 samples per mode, high variability in Mountain/Lab. Compared to .96 the mixed CPU P50 fell about 5–6%/4%/5%, but these are separate sessions, not a controlled version A/B. 452 live callbacks, none moving, no gaps >25 ms, max 19.36 ms. UV2 LOD strict variable atlas mismatch and fast-order weather mismatch remain open; ordered diagnostics exact.
- New offline `meshBakeGeometry(surfaces, options)` accepts actual rigid mesh vertices/indices, linear RGB albedo per primitive and translation or positive affine world matrix. Reuses one position transform with receiver baking and the old box proxy path. Bounded typed arrays: positions, indices, per-triangle RGB; no runtime buffer or geometry duplication. Legacy City (30,648 triangles) and Lighting Lab (96 triangles) transport arrays match .97 exactly in local A/B. Rejects oversized, malformed, reflected or degenerate matrices; existing BVH rejects degenerate triangles. Logical transport budget does not include temporary BVH memory.
- `prepareStaticGLBTransport(bytes, options)` reuses GLB parser, primitive decoder, validated node hierarchy and transform composition. Deduplicates local decoded geometry by primitive; preserves authored UV2; produces complete world-space transport arrays and descriptors with stable node/primitive indices. Only fully rigid static, opaque constant-material GLB files are supported; animations, skin/morph, textured, emissive, vertex-colored and extended materials are rejected rather than silently omitting transport. Diffuse proxy is baseColorFactor.rgb * (1-metallicFactor), not full PBR light transport. Explicit source and transport budgets; no automatic ECS/GLB material replacement, no worker/job, no cross-scene bake. Caller selects receivers and uses the existing atlas baker and runtime APIs. No automatic runtime enablement.
- Native audit `Static GLB transport GPU audit JSON` (Run All) decodes a 1424 B GLB with hierarchy, two instances of one receiver mesh and another occluding primitive. 344 B local decoded mesh payload, 288 B world-space transport, six triangles, 64 lit/64 blocked texels in 1024 B RGBA16F atlas, exact CPU analytic irradiance. GPU fixture uploads one receiver geometry and one instanced atlas, no realtime sun; checks interior HDR, unchanged draw/dispatch counts and exact restore. GPU validation pending. 594 Node tests, 214 JS syntax checks, 83 core JS files all byte-identical. No new runtime shader, manager, pass, dependency or persistent allocation for unbaked scenes.
- Next: generalize static GLB receiver grouping/paging and material transport, integrate bake into scene asset workflow. Dynamic lit receiver shadow separation and GI/impostors remain pending; do not add a second full depth map automatically. Path tracing deferred.

# 0.3.97 — Lower-cost bake dependency validation

- Native .96: City 75/1/7, Mountain 75/1/7, Lighting Lab 74/1/8; 224 passed, 3 failed, 22 skipped. Mixed shadow mask passed all: interior RGB matches indirect-only for static and moving shadows, 2→1 shadow draws, same depth map 262144 B, 4 B fallback when no moving casters, exact restoration. GPU P50 full/mixed City .32768/.32768, Mountain .393216/.393216, Lab .393216/.32768 ms. CPU P50 .1775/.255, .1775/.285, .1675/.1925 ms. 1537 live callbacks, 424 moving, no gaps >25 ms, max 18.685 ms. Known strict UV2 LOD mismatch remains; weather exact this run, fast-order issue not proven fixed.
- Exact dependency checking now compares live numeric arrays directly with the captured records rather than copying/spreading all geometry rows on every validation. Checks all active static records, identity, matrix, color, material channels and texture references, and preserves public changes/count reports and conservative fallback. No revision-only shortcut, shader changes, GPU allocations, or additional passes. Light/environment signatures and claim/caster maps still evaluated; static snapshot layout changes in memory only (nonportable). No default enablement.
- Local alternating A/B benchmark (`node tools/benchmark-direct-bake.js <previous engine folder>`) compares actual .96/.97 functions, 12 paired samples after warmup, direct and shadowMask fixtures. Direct 1/128/1024 receivers: 0.004124→0.003599, 0.138036→0.083652, 1.092535→0.680196 ms (−12.72/39.40/37.74%). Mixed: 0.005642→0.004690, 0.176119→0.117617, 1.474043→0.968927 ms (−16.87/33.22/34.27%). Mixed includes static caster instances (max(1,count/4)) and one moving caster, all nonreceiving/unlit. CPU validation function only, not frame or GPU performance. First slower implementation discarded. Native performance still pending.
- 591 local tests, 214 syntax checks. Core 83 JS files, 1 changed, +1775 B (+0.2670%), compressed +0.2118% (per-file gzip). No extra runtime resources. Next: native retest and evaluate economical coverage for lit moving receivers (avoid a second full map by default), GI/impostors, automatic GLB bake. Path tracing deferred.

# 0.3.96 — Mixed directional shadow mask (opt-in)

- Native .95: City 74/1/7, Mountain 74/1/7, Lighting Lab 73/1/8; 221/3/22 total. Static mask storage passed all: 32 visible and 32 blocked texels, exact alpha/RGB readback, 512 B either way, no additional runtime draws/dispatches, exact HDR restore. UV2 LOD strict variable-atlas failure persists; Mountain weather passed this run, intermittent fast-order issue remains open. 3006 callbacks, 1386 moving, zero gaps >25 ms, max 19.52 ms. Scene configurations differed, so no cross-version speed claim.
- Explicit `setDirectBake({mode:'shadowMask',snapshot,light,receivers})` reuses the existing coverage validation, native HDR lightmap and directional shadow manager. Full-strength instanced RGBA16F lightmap materials declared `shadowMask:true` use existing sample alpha to modulate the sun's direct BRDF only, leaving indirect RGB unchanged. No extra texture fetch, buffer binding, pass or depth atlas. Static-only opaque caster batches are omitted from the directional map; if no moving casters, the existing shadow manager drops that view. Mixed caster batches, uncovered lit shadow receivers, stale snapshots, unsupported lights/weather/probes or non-full shadow strength revert to complete realtime shadows. Inactive mask materials retain normal indirect RGB while ignoring alpha; bakingLights off disables lightmaps as before. Author must supply complete matching bake geometry. This is not general mixed lighting for fully lit moving characters, not a portable asset format, and not a proof that filtered shadow boundaries match offline binary masks. No conversion from RGB compressed assets.
- Mixed mask GPU audit checks indirect-only reference at interior pixels, static shadow, moving caster, removal of static draws, mode-switch cache invalidation and HDR restoration, uncovered receiver fallback, map bytes and 12 forced-redraw CPU/GPU measurements per mode. Native validation pending, including WGSL and actual timings. CPU validation scans components and allocates temporary maps/sets only when installed; benefit must be measured. No default enablement or demo scene changes. Core 83 JS files, 4 changed, +2497 bytes (+0.377%). 590 local tests passed, 214 syntax checks. No new manager, dependency or runtime pass.
- Next: native validation, improve eligibility/coverage and resource economics for dynamic receivers, then GI/impostors and GLB bake integration. Path tracing deferred.

# 0.3.95 — Static directional shadow mask preparation

- Native .94: five completed audit runs (two City, one Mountain, two Lighting Lab): 362 passed, 6 failed, 37 skipped. All receiver atlas and affine atlas tests pass with exact HDR and restoration. The known fast visibility weather and variable UV2 LOD failures remain; no tolerance/default changes. Latest cumulative live session per scene: 2217 callbacks, 90 moving, zero gaps >25 ms, max 21.845 ms. No mobile claims.
- Atlas balance: 1024 B textures either way; active counted buffers 440→368 B (−16.36%); logical subtotal 1464→1392 B (−4.92%); 2→1 batches and dispatches. GPU medians equal in four runs, −12.5% in Mountain. CPU median varies, total offline bake slower in small fixture. Retain zero extra texture overhead policy. No global allocator/physical VRAM claim.
- B/lighting: `bakePlanar`, `bakeMeshUV2`, `bakeAutomaticUV2` and `bakeReceiverAtlas` now support opt-in `shadowMask:true` with indirect-only RGB. Reuse BVH and existing direct visibility ray; 1 byte/texel temporary binary visibility (0 back-facing or blocked; 1 front-facing and visible to the static directional source). `includeDirect:true` and mask together are rejected to prevent mixing incompatible bake contracts. Dilation uses the same owner/receiver region boundaries. `createLightmap(width,height,rgb,{shadowMask:Uint8Array})` stores binary visibility in the existing RGBA16F alpha channel, same 8 B/texel; no additional persistent GPU resource. Explicit RGB9E5 and auto format selection are rejected for masks, to prevent silent expansion of compressed RGB assets. No portable mask KTX2 loader integration yet; no PBR, soft-mask, point/spot or dynamic-only shadow evaluation yet. Current render shader deliberately ignores alpha and behaves exactly as before. Bake caller must provide the full relevant static geometry.
- Audit `Static shadow mask GPU audit JSON`: 8x8 partial static blocker fixture, 32 visible/32 blocked, indirect RGB identical, native textureLoad and pack2x16float in an audit-only compute shader (1024 B temporary buffers released; no new COPY_SRC usage on runtime textures), actual RGB render and restore equality, draw/dispatch counts and bytes. Native execution pending. Node 588/588, syntax 214 JS files. Core 83 JS files, one changed (renderer.js upload only), +378 B raw (+0.0571%). No new runtime shaders, passes, managers or dependencies. Next: conservative mixed shadow coverage and dynamic-only caster filtering with safe realtime fallback, using the existing shadow manager; evaluate full CPU/GPU/memory costs before enabling. Path tracing deferred.

# 0.3.94 — Memory-neutral receiver atlas

- Native .93: four unique executions (one duplicated City log excluded): City 73/1/7 twice, Mountain 72/2/7, Lab 72/1/8. Total 290/5/29. Affine and shared receiver audits pass with exact HDR/restoration. Known fast visibility weather and variable UV2 LOD diagnostics still open; no tolerance changes. 1601 live callbacks (47 moving), one gap 25.03 ms in City outside movement. GPU P50 post 1.835008/.786432/1.769472/.524288 ms; separate cameras/sessions, not A/B. Prior compact atlas still 2304 vs 1024 B (+125%).
- `planReceiverAtlas` selects minimum area (aspect is tie-breaker), checks logical RGBA16F bytes and rejects extra texture memory by default (`maxAtlasOverhead:0`, `maxAtlasBytes:2097152`, explicit opt-in for overhead). Existing runtime clamps each rect to interior texel centers with linear mip-0 sampling, so outer gutters default to zero. Internal UV2 padding stays unchanged; offline dilation is restricted to each receiver slot (temporary region IDs, max 1 MiB). The two 8x8 maps now use 8x16 = 1024 B, equal to independent textures, −55.56% vs .93, −75% vs .92. No shader or core change. Local tests compare all texels (including uncovered and padded areas) to independent bakes. Older explicit padded pages require `outerPadding` and explicit allowed overhead. This is a same-format logical texture budget, not a global VRAM/CPU allocator or automatic scene installer. Device budgets still apply on upload; caller can keep individual maps or split pages if rejected. BC6H block alignment and mipmapped atlases are not part of this change.
- Receiver atlas GPU audit now verifies equal texture bytes, actual active instance/visible/indirect/chart/material buffer bytes and combined logical subtotal, rejection of padded page, HDR and restoration; adds 12 warmed GPU/CPU measurements per mode in reversed order. Not yet native validated. 585 Node tests, 214 JS syntax checks. No new runtime passes, managers, dependencies, or source changes. B (lighting) remains active: mixed dynamic/static shadows next, followed by GI on LOD/impostors and GLB bake integration. Path tracing deferred.

# 0.3.93 — Compact affine receiver atlas

- Native .92: City 72/1/7, Mountain 71/2/7, Lab 71/1/8; 214/4/22 total. Shared atlas passed all: 2→1 batches, 2→1 dispatches, 7→6 draws in City/Mountain and 4→3 in Lab; HDR and restoration exact. 192→96 radiosity preparation rays, but total offline bake 47–50% slower and atlas 1024→4096 B. Mountain fast weather mismatch recurs; ordered diagnostics exact. UV2 LOD strict nonuniform comparison remains open, opt-in only. 1447 callbacks, 81 moving, no gaps >25 ms. Current GPU P50 2.359296/1.769472/.393216 ms, separate scenes; browser memory hint changed from 4 to 8, budgets doubled by existing policy, not a code change or a VRAM measurement.
- `bakeReceiverAtlas` can infer balanced page dimensions from equal padded tiles, retaining explicit width/height compatibility. Two 8×8 tiles with padding 2 fit 12×24 (2304 B RGBA16F) instead of 32×16 (4096 B), −43.75%, still 125% above independent maps without padding. Local tests compare exact interior texels including partially occluded receivers. Uncompressed HDR dimensions need not be powers of two; BC6H authoring alignment remains a separate constraint.
- Optional `matrix` per receiver: finite column-major affine positive determinant, position and cofactor inverse-transpose normal transforms offline. Preserves one local geometry per source, supports rotation, positive nonuniform scale and shear; rejects reflected/degenerate/projective transforms, does not auto-resize texel density for scale. `matrix` and `translation` mutually exclusive. Caller supplies transport geometry in same world coordinates and matching runtime transforms. No automatic GLB/ECS extraction yet.
- Existing Receiver atlas GPU audit uses compact page; new Affine receiver atlas GPU audit compares analytic irradiance, independent textures versus shared atlas, batch/draw count, movement chart invalidation and exact restoration. Native validation pending. No src changes, shaders, passes, dependencies or per-frame bake calculations. Path Tracing deferred. Mixed static/dynamic shadows not implemented in this version; require separated direct irradiance/visibility and conservative fallback, not multiplication of total baked GI.

# 0.3.92 — Shared offline receiver atlas

- Native .91: City 71/1/7, Mountain 70/2/7, Lab 70/1/8 (pass/fail/skip). Automatic UV2 succeeds in all three: six charts, 24 vertices, 384 covered texels, exact geometry HDR and restoration, zero extra draw calls/dispatches. UV2 LOD strict nonuniform comparison remains open and automatic simplification opt-in. Mountain fast weather mismatch recurs; ordered GPU and orderedAll diagnostics exact. No tolerance changes. 2445 renders, 792 moving, one 33.925 ms City gap outside movement, no moving gap over budget. GPU current P50 1.6384/1.703936/.49152 ms (separate scenes, not version A/B).
- Offline `bakeReceiverAtlas` prepares authored or generated local UV2 once per shared rigid mesh; packs fixed-size receiver tiles with padding and bakes all translated instances in a single world-space rasterization using existing BVH and radiosity. Explicit caller-supplied transport geometry; no automatic GLB or ECS extraction, rotation/scale, arbitrary chart sizing or streaming installer. Exact CPU texel match against separately baked lit/blocked receivers; 96 vs 192 radiosity preparation rays in the two-receiver fixture. Shared mesh, per-instance rect and HDR atlas reuse existing renderer. Atlas padding/unused space can increase texture bytes; no FPS or GPU savings claimed until measured.
- Independent `Receiver atlas GPU audit JSON` compares separate HDR maps with one instanced atlas, checks exact CPU texels, <=2 HDR code deviation, exact restoration, 2 -> 1 opaque batches/draw reduction, records offline time and GPU bytes/commands. Native validation pending. 580 Node tests, 214 JS syntax checks. Zero changes to src, no shader/pass/manager/dependency. Path Tracing deferred.

# 0.3.91 — Offline automatic UV2 charts

- Native .90: 279 passed, 4 failed (one UV2 LOD audit in each run), 29 skipped. Constant atlas exactly matches; nonuniform atlas still differs (1554 channels, max half-code delta 15). Strict check and automatic UV2 LOD opt-in unchanged. Weather passed four runs; no universal determinism claim.
- New offline automatic chart generation for rigid indexed geometry. Connected coplanar faces share chart, seam vertices split only when required; UV0, normals, positions and triangle order preserved. Reuses shelf packing, existing UV2 rasterization, BVH and diffuse transport. Explicit atlas/geometry limits and refusal of empty triangle coverage; continuous overlap and optimal curved unwrap not guaranteed. No automatic GLB integration and no Path Tracing.
- Independent automatic UV2 native audit: original and remapped box HDR comparison, native baked atlas, restoration, timing and command counts. Native validation pending. No src changes, new shader, render pass, manager or dependency.

# 0.3.90 — Packed ordered visibility and UV2 isolation

- Native .89: City 70/1/7, Mountain fast 69/2/7, Mountain ordered 70/1/7, Lighting Lab 69/1/8. Ordered mode fixed strict weather repeats/restoration in the diagnostic; fast mode still varies at a few pixels. Live same-camera ordered GPU overhead: +34.4% City, +6.7%/+3.8% Mountain, 0% Lab. UV2 still differs by 1554 channels/max code 15, but both meshes have max analytic error 23, essentially equal mean error and identical coverage. Neither issue is declared fully fixed.
- Ordered WGSL compaction caches per-lane visibility decisions in a u32 mask for up to 32 items, emits using firstTrailingBit, and packs LOD selections in four u32 words. Longer ranges retain the previous second-evaluation path. Shared prefix offsets accumulate only active bins. No new persistent GPU allocation, extra pass, manager, dispatch, or fast-path instruction; register pressure and native speed still need measurement. New CPU reference test covers 0..4097 instances and five bins; native ordered audit also exercises 2049 instances and fallback. The default is still fast.
- UV2 audit additionally switches the same actual LOD receiver to a constant nonblack irradiance atlas and requires exact whole-image equality, exact restoration, two submitted triangles, and center reference agreement. The original nonuniform atlas strict max delta <=2 and opt-in generation remain unchanged. Native validation pending. No Path Tracing Baker.
- Local regression: 574 Node tests, 214 JS syntax checks, 83 core modules, two modified core files, +680 bytes (+0.103% raw, +0.142% sum of per-file gzip). New `docs/ROADMAP_1_0.md` defines six remaining runtime blocks and four product/release blocks; scope estimates, not dates or completion percentages. See it before expanding the next feature.

# 0.3.89 — Native singleton visibility fast path and strict UV2 diagnostics

- Native .88: City 70/1/7, Lighting Lab 69/1/8, Mountain fast 69/2/7, Mountain ordered 70/1/7 (pass/fail/skip). Ordered coplanar/LOD/Hi-Z fixture passed four times; Mountain ordered weather passed, fast restore differed in six HDR channels. Both modes still failed UV2 LOD with identical 1554 channels and maximum half-code difference 15. The sampler change did not solve this. No evidence of missing UV2 or invalid atlas index; interpolation/rasterization is a hypothesis, not proven. UV2 auto-generation remains opt-in; original maximum code difference <=2 and exact restoration retained. Audit now measures each geometry against a CPU analytic pixel-center bilinear reference for its fixed front-facing rectangle (interior only), reports silhouette/coverage mismatch, and records paired timing even when strict HDR fails. No extra runtime shader instructions for this diagnostic.
- Ordered visibility now selects the existing fast compute pipeline for singleton batches: no ordering ambiguity exists within one element. Multi-instance batches still use the same ordered WGSL path; applies to frustum, Hi-Z occluder selection/filter and LOD selection. Pipeline changes only when selection changes, same compute pass, buffers and dispatch count. Avoids ordered workgroup prefix and barriers for singleton batches; default remains fast. No new shaders or persistent allocations. This is a reduction of algorithmic work, not yet a measured frame-time improvement. Node tests cover mixed singleton/multi dispatch and pipeline identity.
- `Ordered visibility GPU audit JSON` additionally benchmarks the live paused scene at the same camera with 12 warmed measurements each, reports batch census, visibility and whole-frame timings and command counts. It excludes new impostor jobs and restores configuration; pending unrelated preparation may still influence timing. Weather diagnostics now run for restoration-only differences as well as repeat differences and test restoration in each mode, preserving original strict failure. Native validation pending; Path Tracing Baker and further GI features deferred until these regressions are characterized.

# 0.3.88 — Native irradiance sampler and optional ordered GPU visibility

- Native .87: City 69/1/7, Mountain 68/2/7, Lighting Lab 68/1/8 (pass/fail/skip). All three UV2 LOD tests reduced 2048 to 2 triangles but showed 1554 differing HDR channels, maximum half-code delta 15 (center identical). Mountain weather repeat differed in three channels at one pixel, max delta 13; disabling only LOD still reproduced the difference, while disabling culling and LOD produced two exact repeats. This supports but does not prove the compaction-order hypothesis.
- Lightmaps now use a shared, lazy native WebGPU linear clamp sampler with anisotropy 1 and explicit mip 0. Base material samplers remain unchanged; atlas interior clamping remains. This removes an unnecessary anisotropic material sampler dependency from single-level HDR irradiance. Native correction of the LOD discrepancy is unconfirmed. The native audit retains max code delta <=2 and exact restoration, and adds pixel coordinates on failure. Automatic UV2 geometry reduction is gated: `createMesh(g,{autoLOD:true,lodOptions:{allowUV2:true}})` (also GLB `lodOptions`) explicitly opts in; default UV2 autoLOD resolves to no new levels. Manual `generateLOD` and compatible authored LOD remain available. No general UV2 simplification or impostor integration claim.
- Optional `await renderer.prepareOrderedVisibility(); renderer.stableVisibility=true` compiles four native compute pipeline variants lazily, using the same explicit binding layouts and existing visibility/indirect buffers. The demo URL accepts `?stableVisibility=1`. The default fast atomic compaction shader does not contain the ordered workgroup scratch or barriers. Ordered mode uses one workgroup per batch, contiguous lane ranges, shared exclusive prefix offsets for up to five output bins (four mesh levels plus impostor). It evaluates the predicate/LOD twice, writes disjoint ordered ranges and stores counts once; no extra persistent GPU buffer, pass, dispatch command, CPU sort or readback during play. Uses 1300 bytes workgroup scratch per ordered workgroup; large batches and Hi-Z may be slower than the normal parallel path. This stabilizes source order within each visible/LOD bin, not arbitrary equal-depth geometry across different draws or all possible GPU numerical variation. Normal fast mode stays default; ordered mode is not a confirmed optimization.
- Independent `Ordered visibility GPU audit JSON` stresses 129 overlapping instances (128 visible) with a deterministic first-color tie, LOD off/on, Hi-Z activation, exact repeat and 12 warmed CPU/GPU samples for fast vs ordered mode. Existing weather audit still reports original strict failure, adding ordered GPU diagnostics with culling and LOD retained if a failure occurs. New Node tests cover lazy pipeline/layout and dispatch wiring, retry and five-bin source contract; mock tests do not compile WGSL. Native browser verification is pending (local navigation blocked by administrator policy). No path tracing or other roadmap features added in this correction release.

# 0.3.87 — Affine UV2 geometry LOD with shared HDR lightmaps

- `createMesh(geometry,{autoLOD:true})` and `loadGLB(...,{lightmapUV2:true,autoLOD:true})` can now generate one exact lower geometry level for a verified single rectangular affine UV2 chart. The existing LOD worker tests the UV2 domain, constant nonzero normal, affine position/UV0, winding, manifold edge pairing, boundary and area coverage; incompatible, curved, seamed, malformed or non-rectangular meshes keep LOD0. Strict float comparisons can conservatively reject valid charts. The exact rectangle is reduced to four original corner vertices and two triangles regardless of requested nonempty ratio list. The usual minimum triangle count still applies. This is preparation at import, not an additional per-frame CPU algorithm.
- Existing Worker input/output transfers preserve UV2. The existing optional LOD budget charges all three buffers (vertex, index, UV2); destruction releases them through the established mesh ownership path. Existing GPU LOD selection and indirect draws are unchanged, including atlas rectangle indexing. No new shader, pass type, manager, dependencies or mandatory GPU bytes. Eligible assets allocate 172 bytes of lower geometry plus existing per-batch LOD buffers; using an extra level can add indirect draws/dispatches, so a triangle reduction alone does not prove a frame-time gain. A more direct import-time exact simplification may be preferable for such geometry if the original tessellation is unnecessary.
- Independent `Lightmap LOD GPU audit JSON` tests the Worker, optional allocation, nonuniform shared HDR atlas, actual GPU geometry counts (2048 to 2 triangles), HDR maximum code delta <=2 and exact restoration. Includes 12 warmed CPU/GPU timing samples per mode when timestamp queries are supported. Native validation is pending; no claim of FPS improvement. Local tests cover winding, holes, overlaps, nonlinear attributes, invalid indices, budget fallback, release and transfer contract.
- .86 native logs: City 69, Mountain 69, Lighting Lab 68 completed; zero failures, 22 skipped. Multibounce fixture retained identical atlas size and commands. The intermittent weather mismatch did not recur; root cause remains unconfirmed. Direct-bake GPU medians tied in this capture; CPU validation remains a cost. No dynamic/static shadow split, general chart simplification, UV2 generation or lightmapped impostors yet. Path Tracing Baker remains deferred.

# 0.3.86 — Offline diffuse radiosity and weather repeat diagnostics

- Native .85: City 68/0/7, Mountain 67/1/7, Lighting Lab 67/0/8 (pass/fail/skip). Mountain weather strict repeats differed in 3 and 9 HDR channels (1 and 3 pixels, max half-code delta 338); restore exact. No proof of cause yet. Atomic append of visible/LOD indices can produce variable ordering when fragments compete at nearly equal depths. Main visibility with culling explicitly disabled now writes indices in source order and sets the indirect instance count once instead of atomically appending each instance. Default enabled culling/LOD unchanged. If strict weather repeats fail, the existing audit additionally tests original settings, LOD off, and ordered all (LOD, Hi-Z and frustum off), then restores settings and still reports failure. This is diagnostic isolation, not a confirmed correction or a claim of pixel equality across different visibility settings.
- `bakePlanar` and `bakeMeshUV2` accept `bounces: 1..4` (default 1) and `radiositySamples: 8..256` (default 64). For additional diffuse bounces, build face-centroid cosine-sampled visibility links using the existing BVH, then propagate reflected radiance in bounded Jacobi iterations. Preserve historical first-bounce evaluation at actual hit position and add only higher-order contributions; no recursive paths or Path Tracing Baker. Optional sky bounce contributes to source face radiance. Maximum 2,097,152 transport links (8 MiB link array, plus face radiance arrays and existing BVH); work is per bake call, not shared across charts. The centroid approximation is not a production-quality radiosity solver: coarse triangles can miss partial occlusion and lighting variation, no textured bounce, specular transport or dynamic lighting. Existing shipped demo atlases are unchanged; explicit opt-in for authored UV2/planar charts.
- Independent `multiBounceAudit` compares 1 vs 4 bounces on the same vertical receiver, red floor and neutral reflecting wall; verifies black absorption on CPU, increased red HDR, same atlas dimensions and bytes, same draws/dispatches, exact restoration. Offline fixture total sampled irradiance 35.1796875 → 45.6264478 (+29.6954%); the increase is not a quality percentage or FPS improvement. Native GPU validation pending. Existing audits retained.
- Core 83 JS files, shader change +200 bytes (+0.0307%; per-file gzip +74 bytes/+0.0328%). No extra GPU allocations, passes, managers or dependencies. The radiosity integrator is offline; the small visibility branch is the only runtime change. Node 567 tests and 214 syntax checks. Next: confirm weather diagnostic and multibounce native, then combined baked/dynamic shadows and compatible GI/LOD; Path Tracing reserved.

# 0.3.85 — Lower direct bake CPU validation cost

- Native .84: City 68/0/7, Mountain 68/0/7, Lighting Lab 67/0/8. Structural shadow cache fixed in Mountain: two views retained, receiver-only add/remove zero shadow draws and exact HDR; caster add/remove redraw. Mesh UV2 native fixture passes in all scenes: 256 covered texels, two distinct normals, one half-code difference from analytic reference, exact restore, no additional draws/dispatches. Oriented red bounce and five .82 lighting audits also pass. Mountain had one isolated stationary 34.935 ms callback gap, no moving missed budget. Live render CPU P95 .450/.470/.340 ms respectively, not a matched speed benchmark.
- Direct bake runtime now checks only the selected directional light and declared claims, combining receiver validation and shadow policy into one render traversal instead of constructing a complete diagnostic report then scanning again. Shared readiness/claim helpers preserve the public coverage inspection and full exact dependency validation. No revision-only cache, no dropped invalidation checks. Still O(scene size), still allocates dependency rows; this is not general PBR or combined static/dynamic shadow compositing. New regressions check direct field changes, chart removal, duplicates, wrong atlas, wrong rectangle, blend, LOD, light role/color and disabled receiver. Existing GPU shadow audit now reports validation P50/P95 across the 12 paired submissions.
- Reproducible local Node benchmark: `node tools/benchmark-direct-bake.js <previous engine folder>` compares actual .84 and .85 modules on the same synthetic scene, warmed alternating 12 pairs. Local sample 1 receiver .00657→.00378 ms (-42.4%), 128 .17629→.12522 (-29.0%), 1024 1.46807→1.03441 (-29.5%). CPU-only validation, not GPU frame times or mobile performance. Native .85 validation pending. No new GPU allocations, passes, shaders or managers. No Path Tracing Baker.

# 0.3.84 — Offline mesh UV2 irradiance

- No new .83 native logs supplied. Rechecked .82 Mountain `Structural shadow cache mismatch`: receiver-only add/remove each issued two shadow draws; exact HDR. Retain .83 fix and its mock custom-material caster regression; native confirmation still pending.
- `bakeMeshUV2` rasterizes authored UV2 triangle charts in world-space, interpolates positions and normals, offsets rays using the geometric normal, and uses the same first-hit diffuse irradiance integrator and BVH as `bakePlanar`. Deterministic texel-center ownership, bounded raster work, sampled overlap rejection, bounded empty-texel dilation. No automatic unwrap, full geometric overlap validation, subtexel coverage, guaranteed island padding or recursive GI. Supply rigid non-overlapping UV2, world-space vertices and occluders; keep direct contribution off when the corresponding light is realtime. Existing atlas and lightmap API unchanged. No renderer/core changes or additional runtime passes.
- `meshUV2BakeAudit` tests HDR against analytic irradiance on a folded mesh, black baseline and exact restoration. Native verification pending. Local regression tests cover two normals, shared edges, sampled overlap, padding, degenerate UV2, reversed normals and visibility. Existing oriented and structural shadow audits retained.

# 0.3.83 — Oriented planar lightmaps and opaque custom batch retention

- Native .82: City 66/0/7, Mountain 65/1/7, Lighting Lab 65/0/8 (pass/fail/skip). All five new audits passed. Structural shadow cache failed only in Mountain: receiver-only add/remove redrew 2 views each, HDR remained exact. The opaque custom terrain material was excluded from batch retention; the custom surface hook changes fragment base color, not instance packing or the separate shadow pipeline. Permit opaque nonskinned custom batches through the existing retention checks, keeping explicit touch, transforms, membership, colors, wind and LOD changes conservative. Masked/blended/skinned remain excluded. Mock regression verifies caster revision and buffer identity, movement and touch invalidation. Native confirmation pending.
- Direct bake isolated forced-shadow test: 1 view/draw/dispatch → 0, depth array logical bytes 262144 → 4; HDR exact. GPU P50 City .131072→.131072 ms, Mountain .262144→.196608, Lab .196608→.131072; CPU P50 .1875→.240, .1725→.300, .175→.190 ms. Coverage validation overhead remains a concern; do not equate elimination of shadow work with a net speedup. SH/reflection isolated GPU medians unchanged, no additional draws or dispatches, 4080 B local reflection payload released. Native live CPU render P95 .470/1.515/.305 ms; varying scenes and runs. No >25 ms callback gaps.
- Extend the existing offline planar baker with optional `axes: [uAxis,vAxis]`. Axes follow increasing UV, normalized and orthogonal; cross(U,V) defines receiver normal. Rotate cosine-weighted hemisphere, surface positions and direct cosine; reuse BVH and existing first-hit sun/sky bounce. Default X/-Z floor chart remains unchanged. Unit tests verify directional visibility, reversed surface, occlusion, ceiling, invalid axes, default equivalence and red color transfer. New `orientedBakeAudit` compares a white vertical receiver with/without baked red floor irradiance in HDR and exact restoration; no realtime light or LUT. Native audit pending. No general UV2 rasterizer, arbitrary curved surfaces, multibounce GI, or Path Tracing Baker.
- Core 83 JS files, only renderer.js changed (+54 bytes, +0.0083%; per-file gzip +25 bytes/+0.0111%). Node 561/561, 213 JS syntax checks. No new GPU passes, shaders, allocations or runtime managers. Next priorities: native regression confirmation, reduce direct-coverage validation cost without stale-light risks, expand offline baking to arbitrary UV2 and actual production scene/probe assets, then resume general roadmap.

# 0.3.82 — Directional direct bake, local SH and reflection probes

- .81 City and Lighting Lab native audits passed; duplicate City log counted once. No recurrence of static streaming allocation mismatch in that run.
- Optional Lambert total-irradiance directional bake with explicit snapshot and receiver chart claims; covered receivers skip directional direct evaluation, and views/light are omitted only when unused. Dynamic caster or stale dependency restores full realtime, including global ambient/IBL fallback. Existing PBR materials remain unchanged in lighting model. Directional-only, planar hard visibility, no normal maps or LOD on direct receivers; not general PBR or mixed static/dynamic shadow compositing.
- Noncaster-only structural streaming preserves caster revision and depth views. Local SH and reflection boxes reuse one environment manager, one cube-array texture and the existing IBL evaluation. Four bounded volumes, global fallback, independent diffuse/specular weights, box projection and memory admission. Fixed uniform +784 B; no per-instance buffer/pass. Offline first-hit probe source shares existing BVH with planar bake. No Path Tracing Baker.
- Five individual native audits plus structural shadow cache check, paired timings for forced shadow redraw and local probes. Local native browser navigation blocked; native WGSL/readback validation pending. See [BAKED_LIGHTING_082.md](docs/BAKED_LIGHTING_082.md) for limits and API.

# 0.3.81 — Strict streaming allocation audit

- Native .80: City 60 passed / 1 failed / 7 skipped, Mountain 61 / 0 / 7, Lighting Lab 60 / 0 / 8. City staticStreamingAudit reported a total allocation mismatch without a resource breakdown; cause remains unconfirmed. Mountain weather exact repeats and restore passed in this run. Wind retention native fixture 112→0 B with exact HDR in all three scenes. Regional BC6H 4096 B shared, exact reload and zero bytes after release. Paired CPU structural submission P50 forced→incremental: City 1.9075→1.2875 ms (-32.50%), Mountain 1.7325→1.3575 (-21.65%), Lab .1975→.1500 (-24.05%). P95 forced→incremental 4.020→1.585, 2.055→1.530, .240→.180 ms; 12 pairs, not sustained FPS or mobile performance. Live callbacks City 170, Mountain 335, Lab 219; max gaps 18.745/17.095/18.665 ms, no >25 ms gaps.
- Preserve the existing optional automatic geometry-readback promise in geometryPending instead of a boolean, keeping the same one-in-flight condition. Protected demo audits temporarily suspend automatic geometry sampling, drain pending readback before measurement, and restore prior settings. Static streaming audit also waits for preexisting LOD jobs before its baseline. No new game-loop waits, GPU allocations, shaders, or new systems. These remove possible measurement interference; they do not establish the actual cause of the City failure.
- Static streaming audit compares GPU resource identities as well as total bytes and verifies source, asset, page, procedural tile and allocation counts return to baseline. A mismatch still fails, reporting added/removed labels and byte sizes rather than relaxing the criterion. Tests simulate pending readback/LOD completion and a genuine leaked material offset by freeing a preexisting allocation of equal size. Node 552/552, 212 JS syntax checks. Native .81 pending. Defer lighting expansion until the static streaming regression is resolved or explained.

# 0.3.80 — Wind batch reuse and controlled structural benchmark

- Native .79: City 61 passed / 0 failed / 7 skipped, Lighting Lab 60 / 0 / 8, Mountain 60 / 1 / 7. Regional BC6H fixture shares one 4096 B atlas, releases the last owner to 0 B and restores HDR exactly in all three scenes. Mountain weather repeat differed in one half channel (repeatDelta=1, restoredDelta=0); cause unproven, not dismissed as harmless. Live callbacks City 1967, Mountain 357, Lab 169; maximum gaps 18.610/24.405/18.955 ms, zero >25 ms. CPU render P95 0.495/1.655/0.305 ms; different scenes/camera/sample windows, not a controlled speed comparison. Real floor previews were off before the audit; temporary City and Lab A/B restore exactly, warm draws 14/14 and 9/10. No direct-light suppression yet.
- Extend the existing opaque noncustom nonskinned batch retention predicate to GPU wind receivers. Compare packed bend and wind LOD flags (Float32), colors, receiver/occluder/LOD flags and membership. Changed transforms use existing versioned upload and invalidate cached wind/shadow bounds; changes of displacement/LOD or membership refresh the affected batch. Masked, transparent, custom and skeletal paths remain conservative. Explicit world.touch retains full refresh. No new runtime pass, shader, manager, resource or per-frame scan. Mock regression: 2000 wind receivers + independent page uploads 112 B instead of 224112 B, zero wind bytes, preserves binding and bounds; edits, movement, disabling wind and explicit touch covered.
- Existing native wind audit compares incremental vs full-refresh HDR and restored scene, binding retention, and wind bytes. Existing lightmap structural audit now performs 12 paired, alternating CPU submission measurements for the same off-camera page, frozen camera and serialized GPU queue; waits/readbacks excluded from CPU timing. Reports P50/P95 plus instance/chart bytes. These are CPU submission timings, not FPS or GPU execution timings; native .80 pending. Weather audit warms each state, serializes and checks two exact repeats plus restore; reports first differing positions and half codes on failure without relaxing tolerance. Does not claim root cause fixed.
- Prioritize performance and regression validation before extending lighting. Light probes, direct diffuse substitution, advanced bake and clock/script API remain pending. Node 550/550; 212 JS syntax checks. No new dependencies.

# 0.3.79 — Regional native HDR streaming

- Native .78 City 61/0/7, Lighting Lab 60/0/8. Regional RGB fixture: one shared 8 B atlas across two regions, zero bytes after last release, exact HDR on reload. Live frames City 538/124 moving, Lab 151/13 moving; max callback gaps 23.195/16.985 ms, no >25 ms intervals. Short captures, not physical presentation timing.
- Regional CPU atlas descriptors now accept `ktx2: Uint8Array | ArrayBuffer` for single-level linear native BC6H, RGB9E5 or RGBA16F, with optional `rgb: Float32Array` fallback. Share standalone native selection and the existing texture manager; no native CPU decompression or RGB conversion when supported. Reserve actual native level bytes instead of worst-case expanded RGBA16F. Source work limit counts parsed KTX2 bytes and RGB bytes if used. Unsupported native format/alignment without RGB, oversize or texture budget denial uses normal material; invalid in-budget KTX2 fails the chunk and rolls back. Conservative admission may still reject a shared atlas near the global cap. No automatic retry until reload, no progressive mip streaming, no new encoder or Basis HDR decoder. Source callbacks can fetch only the compatible asset, but the commit itself remains synchronous and bounded, not a guarantee of hitch-free streaming.
- Mock GPU regression uses a 512x512 BC6H atlas (256 KiB vs 2 MiB RGBA16F), two regions share one upload and release on last owner; tests missing RGB, unsupported GPU, budget denial, malformed KTX2 and source cap. Existing native audit adds a distinct 64x64 BC6H fixture with RGB fallback, analytic pixels and reload comparison. No shader changes, new manager, direct-light suppression, or clock changes. Native .79 pending.

# 0.3.78 — Regional HDR atlas residency

- Native .77: City 61 passed / 0 failed / 7 skipped; Lighting Lab 60 / 0 / 8. Atlas structural transfers (instance + chart) 112/288992 B and 112/1936 B respectively; retained binding, exact HDR and chart-edit restore. City one callback gap of 33.44 ms without movement; Lab maximum 18.07 ms. Real scene previews off in both reports; no direct diffuse coverage.
- Optional `VisualStreaming` CPU descriptors can supply a regional HDR RGB atlas and per-receiver rect. Existing texture-manager owner tokens deduplicate identical atlas data across regions; the last owner releases it unless an external/manual reference remains. The chunk owns its material variants, not the original mesh/material. Shared base material and atlas within one tile use one instanced material variant. Release and failed commit roll back using the existing ownership path. Geometry is admitted independently; budget failure falls back to the original material, not missing geometry. Atlas residency/fallback counts are exposed in `visualStreaming.report().lightmaps`. No extra per-frame pass, shaders, or manager.
- Preparation is synchronous at the existing maximum-one-chunk commit, bounded by existing worker limit (or a conservative policy share for nonworker sources). This is not proof of hitch-free uploads. Reserve worst-case RGBA16F size against tracked budget, plus remaining geometry and pending LOD. Texture manager enforces its own budget; conservatively rejected pages may fit after deduplication or packing. Fallback receivers retry on region reload, not automatically while resident. Native KTX2 regional inputs and progressive/mip atlas streaming remain pending; standalone `loadLightmap` still supports KTX2 and now accepts optional owner.
- Chart placement comparison accounts for horizontal origin shifts exactly when representable; actual object movement still invalidates it. Precision loss during very large rebases may conservatively invalidate. Bake dependency snapshots still conservatively invalidate on rebase. No new direct-light solver/suppression, no clock/physics changes.
- Node tests: 548/548; regional deduplication, last-owner release, reload, chart rebase, budget fallback and failed commit cleanup. Native fixture checks two analytic HDR receivers and exact reload pixels; GPU execution pending.

# 0.3.77 — Retain rigid lightmapped batches during structural churn

- Native .76 audit: City 61/0/7, Lighting Lab 60/0/8, Mountain 61/0/7. Structural uploads (incremental vs full) 112/288848 B, 112/1792 B and 11312/291536 B respectively; all HDR channel comparisons and binding checks pass. Mountain last rebuild retained 2500 instances; rolling CPU render P95 0.465 ms vs 1.975 ms in .75 (different sample windows; not a controlled CPU speedup). No movement-associated callback gaps >25 ms in any scene; City and Lab one isolated gap each.
- Extend the existing rigid batch retention predicate to opaque lightmapped materials, including fallback groups. Instanced atlas rects are checked against uploaded values on structural rebuild when transform version is unchanged; moved receivers use the existing transform-driven update/fallback. No new per-frame work, GPU buffers, shaders or managers. Direct chart edits refresh the affected batch conservatively; explicit world.touch still forces refresh. Clearing an old chart is allowed after receiver mobility or material changes; assigning a chart still requires a static atlas receiver.
- Mock GPU regression: 100 instanced atlas receivers and one ordinary lightmapped receiver; an unrelated page uploads only 112 B, zero chart bytes and retains the atlas binding. Transform movement uploads one 16 B chart plus one 112 B instance, exact chart restore, chart edits/removal, dynamic fallback and global OFF covered. Existing native lightmap audit adds atlasBatchReuse, comparing HDR against forced refresh, page removal and chart edit/restore. Native .77 pending.
- Direct diffuse suppression remains pending, since current real atlas content is indirect-only. No new bake algorithm, no changes to physics or clock. Shared across all scenes; prepares regional atlas streaming without duplicate batch logic.

# 0.3.76 — Retain unchanged rigid batches during structural churn

- Native .75: City 61/0/7, Lab 60/0/8, Mountain 61/0/7. RGB9E5 and BC6H fixtures plus spatial cache all pass. Actual floor preview was off before the audit; temporary City and Lab A/B changed 443175 and 335581 pixels with exact restore, 14/14 and 9/10 warm draws. Mountain has 426880 registered triangles, 110842 submitted, 100 resident terrain pages and an early 30.88 ms callback gap without camera motion. CPU render P95 1.975 ms, instancesAndSkinning peak 3.785 ms.
- Structural regroup now retains unchanged plain rigid opaque batches: exact ordered component membership and packed color, receiver/occluder/LOD flags must match. Transform updates still flow through the existing versioned instance upload. Explicit world.touch(), direct rebuild without revision change, skinning, wind, lightmaps, custom pipelines and nonopaque groups remain conservative. Retains existing compute/render groups, LOD buffers and instance contents; no new GPU buffers, shaders or managers. Shadow/occluder global revisions remain conservative. Mesh/material source metadata is treated as immutable unless explicitly refreshed via world.touch().
- Mock GPU regression 2000 persistent instances + one independent new page: 112 B instance upload vs 224112 B on full refresh, unchanged bindings; subsequent movement, removal, color/flags and explicit touch verified. Native HDR comparison with forced refresh included in existing lightmap fixture; native validation pending. Last structural rebuild counters describe retention, not number of subsequent transform writes. No FPS claim yet.
- Direct-light suppression remains pending: current atlases are indirect-only, no new baker, no changes to clock or physics. Prioritized structural loading overhead identified in Mountain while keeping the change general.

# 0.3.75 — Direct diffuse bake coverage inspection

- Native .74: City 61/0/7, Lighting Lab 60/0/8. Native BC6H constant-block fixture 64 vs 512 logical bytes (-87.5%), no fallback calls, zero HDR channel differences. Real scene atlases remain RGB9E5 (64/16 KiB); warmed City 14/14 draws, Lab 9/10, exact restore. Live diagnostics City 440 frames/85 moving, max real gap 19.040 ms; Lab 300/81, 17.065 ms; no >25 ms gaps. Short samples, not physical presentation timing.
- `engine.inspectBakeCoverage({snapshot,directDiffuse})` inspects active lit receivers and candidate static/mixed lights using existing mobility, chart and snapshot checks. Records are explicit producer declarations `{receiver,light,atlas,rect}` with exact live component/atlas ownership and chart region; rejects stale dependencies, invalid/moved charts, duplicate records and modified blend/intensity. All active lit receivers count conservatively even outside a local light range; off-camera receivers are not omitted. Reports declared/uncovered per light, never infers direct coverage from an indirect atlas. Snapshot must be captured after material installation and validated against the scene actually used by the producer. Declaration is not pixel-level proof. Diffuse coverage cannot prove specular or dynamic-caster coverage: `realtimeSuppression:false`, all lights still rendered. No shader changes, new baker, render passes, GPU allocations, new managers or frame work.
- Live audit adds coverage summary (no per-receiver dump). Demo floor applies latest GI control after asynchronous pipeline preparation, preventing a stale intensity/blend if the slider is moved while loading. No changes to Clock or physics.

# 0.3.74 — Native HDR atlas selection and fallback

- Native .73: City 61/0/7, Lab 60/0/8. Spatial shadow fixture cached two views, 0 shadow draws versus 2 forced draws; exact HDR equality outside, on entry and on exit. Warm floor bake City 14/14 draws, Lab 9/10; exact restore and RGB9E5 64/16 KiB. Live diagnostics City 526 renders/131 moving, max real gap 18 ms; Lab 1316/690, 17.325 ms; no >25 ms gaps or browser long frames in these samples. No physical presentation claim.
- `renderer.loadLightmap({width,height,ktx2,rgb,format:'auto'})` accepts an already-encoded single-level native linear HDR KTX2 (BC6H unsigned, RGB9E5, RGBA16F); checks exact dimensions, feature and block alignment, uses existing TextureManager directly, no duplicate parsing or new manager. RGB fallback may be a Float32Array or lazy async function, invoked only if no native variant or unsupported GPU/alignment. Invalid asset or allocation failure is not silently swallowed. Format controls only RGB fallback, not supplied native variant. No native encoder or Basis HDR yet, no mip/atlas streaming or direct-light elimination. Intended for preparation, not arbitrary hot-path uploads.
- Native audit adds synthetic nonzero BC6H mode-11 fixture (minimal KTX2 level index; not a standards-complete exporter) versus RGBA16F, or lazy fallback on hardware without BC. Expected logical payload 64 vs 512 bytes, checks center HDR and command counts; reports full-image channel differences. Native GPU verification pending. CPU tests validate selection, dedup, fallback and release.
- `?lightmaps=1` overrides saved zero GI strength with 1; `?lightmapStrength=0..2` is explicit and retained across scene switches. Other saved lighting settings may still make a reference bake incompatible. No shader, clock or new bake algorithm changes.

# 0.3.73 — Spatial shadow cache invalidation

- Native .72: City 61/0/7 and Lab 60/0/8. RGB9E5 fixture exact HDR equality, 50% smaller logical atlas payload (64/16 KiB). Actual scene comparisons temporarily enabled the floor bake; restored exactly. Warmed draw counts City 14/14, Lab 9/10 (floor splits from shared matte geometry/material); dispatches 6/6 and 6/7. No sustained on/off GPU timing or native BC6H validation.
- Live .72 City: 4804 frames, 478 moving, two callback/render gaps (31.025 and 35.225 ms) while stationary despite rAF timestamp gaps ~16.7 ms; prior CPU tick 0.330 and 0.660 ms. Lab 258 frames, 35 moving, max 17.625 ms. No evidence of a streaming/HUD stall or physical presentation timing; no claim of a resolved hitch.
- Reuse existing shadow depth cache and conservative sphere broad phase. During dirty rigid-caster instance writes only, accumulate old/new packed sphere bounds into one reusable 56-byte CPU array. If a view has unchanged projection, identity and valid depth, and exactly one revision was caused solely by those tracked transform writes, retain it only when the union is wholly outside its frustum. Rebuilds, skinning, wind, masked material changes, unknown bounds, changed light projections or other revisions retain the original conservative invalidation. No separate shadow cache, GPU allocations, new passes or shader changes. Aggregated bounds can conservatively trigger unnecessary updates; this is not static lightmap direct coverage or a guarantee of savings in City.
- Existing cascade audit now compares spatially retained views against forced redraw HDR, including entry and exit. Local mock tests cover outside moves, entry/exit, multiple views, combined revisions and coarse-culling OFF. Native .73 GPU validation pending. No new baker or change to Clock.

# 0.3.72 — Packed HDR lightmap storage and warmed audits

- Native .71: City 61/0/7, Lab 60/0/8. Temporary actual floor bake comparison succeeded: 85,437 and 208,840 changed pixels respectively, exact restore in both. City 35/35 draws; Lab 21/24 draws before warm-up correction; no causal performance attribution. Live samples short (City 134 frames, no movement; Lab 353 frames, 136 moving); no >25ms callback gaps. No proof of physical presentation or resolved hitch.
- `renderer.createLightmap(w,h,rgb,{format:'auto'})` selects native filterable RGB9E5 (4 B/texel) only if all RGB channels are within max(0.0005 absolute, 1% relative) of the original value and representable range; otherwise falls back to RGBA16F (8 B/texel). Default without options stays RGBA16F for compatibility. Explicit `rgb9e5ufloat` rejects insufficient precision. Both demo atlases pass the gate; City 128→64 KiB, Lab 32→16 KiB logical GPU payload. No shader decode, new bind groups, passes or per-frame packing. Shared exponent can lose dim colors near intense channels, hence conservative fallback.
- Existing KTX2 loader recognizes native Vulkan format 123 (RGB9E5) and 143 (BC6H unsigned HDR, requires texture-compression-bc), and lightmapped material accepts those formats when single-level. BC6H requires supplied, already encoded aligned blocks; no encoder, no Basis HDR transcode, no native BC6H visual validation yet. LDR Basis path unchanged. Atlas mips and streaming remain pending.
- Demo floor uses auto format; `?lightmapFormat=rgba16float` selects original precision. Scene switches preserve explicit lightmaps, lightmapFormat, bakingLights, fps, hud. Scene bake comparisons warm once in each state before HDR readback and report cold draw/dispatch counts too. Native fixture additionally compares exact representable RGB9E5 and RGBA16F pixels and command counts; native GPU execution pending.
- No new baker or realtime light/shadow removal: current atlas contains indirect irradiance, not direct visibility or complete receiver coverage. No clock refactor. Next: direct coverage and safe mixed shadows; actual encoded BC6H/Basis assets, streaming and probes.

# 0.3.71 — Bake dependency snapshots and reliable audit controls

- Native .70: City 61/0/7 and Lighting Lab 60/0/8. Atlas A/B exact HDR in both, one fewer draw and dispatch; both scene floor previews off. Lifetime fluency exports: City 1469 callbacks / 178 moving / max real gap 17.420 ms; Lab 313 / 123 / 18.680 ms. Both marks captured without long callback/render events, no browser long frames. This is not physical presentation timing or evidence that all perceived stutter is gone.
- `engine.captureBakeDependencies({referenceLights:[]})` and `engine.validateBakeDependencies(snapshot)` are explicit preparation-time, same-renderer snapshots. Compare active static rigid non-wind render components, authored mesh/material handles, transforms, material values and source texture handles, static/mixed direct candidates plus specified active reference lights (e.g. dynamic sun), environment and origin. Never scan each frame. Ignore dynamic actor changes and lightmap intensity/blend, not changes to the underlying static inputs. Snapshot tokens are in-memory only, with weak ownership; no persistent manifest, automatic invalidation or proof of direct-light/receiver coverage. `directCoverage` remains false. No runtime light/shadow omission.
- Fix root HTTP redirect preserving query parameters (scene, lightmaps, hud, fps, etc.). Paused demo scene bake audit now temporarily prepares and compares an inactive preview at compatible reference lighting when global AutoBake is enabled, restoring prior UI/owned resources. Explicit global OFF or incompatible reference skips. Manual hitch marks now include preceding frame/callback gaps, movement, previous work and GPU sample age; not causal or display timing.
- No shader, physical clock, baker algorithm, mandatory GPU resource or dependency changes. 535/535 local tests, 212 JS syntax checks, real HTTP redirect/version verified. Native GPU for .71 pending.

# 0.3.70 — Light bake participation (preparation policy)

- Native .69 City: 61 completed, 0 failed, 7 skipped; isolated atlas equality passed, floor bake off. Lifetime diagnostics 786 callbacks, 198 moving frames, one 32.07 ms callback/render gap while stationary (rAF stamp gap 16.72 ms, previous callback work 0.345 ms), zero >50 ms and zero moving over-budget. No cause established. Shared Clock already drives visual and fixed simulation; no timing refactor.
- `light.bakeMode: 'auto'|'static'|'mixed'|'dynamic'` (default auto). Auto uses existing hierarchy mobility; moving/deforming hierarchies fall back to dynamic, external animation must declare dynamic. `engine.inspectBakingLights()` enumerates active lights, candidate counts, and exact light dependency signatures for eligible directional/spot/point lights. Ambient is not a direct bake candidate. This inspection is on demand, not per frame. Signatures are partial light dependency metadata, not validation of scene geometry, environment, receiver coverage or a portable bake cache key. No realtime lighting or shadows removed; no new bake algorithm.
- Demo solar and ambient lights explicitly dynamic because time-of-day changes them; fixed spot mixed; report includes light roles in compact lighting JSON. GPU shaders and resources unchanged.

# 0.3.69 — Visual camera clock / compact diagnostics

- Native 0.3.68 logs: two City runs 61/0/7; Lighting Lab 60/0/8. Both scene bakes disabled; instanced atlas pixel equality passed. City second drag 537 frames, P99 16.855 ms, no >50 ms. Console clips full diagnostics; no hitch cause established.
- Free-camera WASD navigation now uses visual delta instead of fixed physics ticks; character controller unchanged. No input smoothing, shader changes or new GPU allocations.
- Add explicit FPS query override (0,30,60,120), compact lifetime summary and separate recent events to console, full diagnostic download includes FPS/HUD/bake settings. No claim of a native stutter fix.

# 0.3.68 — Bake configuration and lifetime frame diagnostics

- Native .67 reports: City 61/0/7, Lighting 60/0/8, atlas fixture 0 HDR differences, draw and dispatch -1, zero atlas instance bytes after off. Both scene bakes off during audit. City 114 intervals, no drag; Lab 1531 drag frames, 0 long intervals.
- Global validated bakeMethod/bakeQuality preferences only. No new algorithms or compressed lightmaps. Document HDR compression roadmap.
- Opt-in engine diagnostics capture all active callback entry gaps and actual render cadence, lifetime counts, rare-event history, camera transform changes, previous callback work, HUD work, asynchronous GPU sample age and supported browser long-frame attribution. Independent download and manual markers; no extra rAF, synchronous GPU queries or visual quality changes.

# 0.3.67 — AutoBake policy / instanced irradiance atlas (experimental)

- Native 0.3.66: Lighting Lab 60 completed / 0 failed / 8 skipped, City 61 / 0 / 7. The user reports better shadows, but both reports had the floor bake OFF (not a native active-scene bake acceptance). Isolated zero-blend ambient/IBL and exact restoration passed. Ordinary drag: Lab 731 frames P99 16.875 ms/max 17.055; City 1814 frames (1200 retained) P99 16.850 ms/max 16.910, zero >50 ms intervals. These are rAF intervals, not display timing.
- Global `Engine.create(canvas,{bakingLights:'autobake'|'off'})`, `engine.bakingLights` and renderer property, default `autobake`. This first policy consumes explicitly prepared indirect lightmaps on static opaque rigid UV2 receivers, uses legacy lighting otherwise. Existing direct lights and shadow caster/receiver rules unchanged. `off` switches to normal materials' pipeline and frees instance-chart buffers on rebuild. Demo global selector and URL `?bakingLights=off`; demo-owned floor assets release when disabled, user-owned assets remain owned by caller. No gameplay bake scheduler and no automatic light classification or direct-shadow bake yet.
- Optional material `lightmap.instanced:true` and `renderer.setLightmapChart(entity,rect)` associate atlas region with a static receiver, including a snapshot of the world matrix, mesh and material. The shared batch key excludes the rect, uses the same UV2 mesh, material and atlas. New lazy PBR variant fetches 4 floats by the original visible instance index in the vertex shader, forwards a flat rect. Missing/moved charts fall back to global diffuse; returning to the exact baked transform restores the chart. No geometry stride or standard shader changes, no extra pass. 16 B GPU + 16 B CPU staging per allocated atlas instance slot (power-of-two batch capacity), transform/rect writes use existing dirty ranges. Snapshot metadata adds CPU overhead per registered chart; no per-frame chart allocations. Manual compatible LOD uses the same chart buffer; ordinary LOD rules remain. Explicit caller invalidation required if other geometry/lights change; demo floor maintains its reference-light compatibility guard.
- Offline `packLightmapAtlas` deterministic single-page shelf placement, configurable padded/dilated edges, hard limits on dimensions and CPU output bytes. No UV unwrap, chart rasterizer, direct-light atlas, multi-page streaming or dynamic probes yet. Native audit adds two visible objects with separate material rects versus one shared atlas material, exact HDR/command A/B, move/reentry, global off/restore and idle upload test. Node mock tests verify actual batch membership, packed values, partial updates, buffer release and packing. Native GPU validation pending. Next: general static receiver baking, direct/indirect light roles and per-light coverage proof, then shadowmask/dynamic caster separation and probes. Never omit realtime shadows for a light merely because a receiver has an indirect map.
- Local verification: 525/525 Node tests, 210 JS syntax checks; nine previous exported WGSL strings and original lightmap variant byte-identical; HTTP version 0.3.67 verified. Core JS 606979 → 610753 B (+0.62%), concatenated gzip 182117 → 183150 B (+0.57%); still 82 JS files, no dependency. Chromium headless attempt timed out with GPU process initialization error; no native GPU or mobile performance assertion.


# 0.3.66 — Mixed baked diffuse / sky bounce / shadow diagnostic defaults

- Native 0.3.65 Lighting Lab: two suites 60 completed / 0 failed / 8 skipped. Actual floor bake A/B active in second report: 466740 changed pixels, exact restore; first report skipped because bake incompatible/inactive. User screenshot shows near-black floor shadows, intensity slider near minimum, and repeating edge/self-shadow artifacts. Exact slider value at capture is not available. In 0.3.65 intensity zero removed baked diffuse without restoring ambient. Latest ordinary drag report: 3027 frames, 896 zero-motion frames, 1200 recent intervals P95 16.785/P99 16.840/max 16.975 ms, 0 long/>50 ms; max event gap 548.09 ms can include deliberate pauses. This is not display timing and does not establish a stutter cause.
- `lightmap.blend` (0–1, default 1) and `renderer.setLightmapBlend(material,value)` reuse material float slot 15 (offset 60). Blend 0 restores ordinary diffuse, 1 retains previous full-bake semantics; intermediate values linearly weight baked diffuse and existing diffuse IBL/ambient. Specular IBL and direct lights/shadows remain unchanged; no full diffuse double counting. Existing intensity API remains independent (0–16). No new GPU allocations/bindings/passes/instance data. Mixed diffuse may evaluate existing 9-term SH per shaded pixel (only lightmapped materials with nonzero ambient share); timing needs native A/B. Default conventional shaders verified byte-identical. Added native fixture for zero blend, nonzero ambient with zero baked intensity, half mix, IBL restoration and mixed timestamp profile.
- Demo slider 0–1 crossfades from original material (at zero) to 80% bake / 20% original diffuse; 1–2 boosts baked term only. The 20% unoccluded environment is an explicit conservative visual approximation that may leak light into closed spaces; not a physically correct universal minimum, not a change in engine default. No fake point/fill lights. At slider zero no lightmapped draw; prepared assets retained while checkbox checked, released on uncheck. Native scene A/B includes actual configuration and short `Baked lighting live JSON`. Migrates legacy saved settings, resets only incompatible old GI slider/solar filter/radius once; default Lab PCF instead of experimental 6-degree PCSS, optional PCSS reference radius .27 degrees. Does not claim to fix all shadow acne or change the shadow shader.
- Offline baker optional `skyBounce:true` adds one cosine-weighted secondary direction at each front-face hit, accepts upward rays with unoccluded sky and multiplies returned radiance by hit albedo. No direct solar bake and no extra gameplay tracing. Lower-hemisphere sky reflection, second and later surface bounces, textured albedo, and general UV unwrap remain absent. City and Lab regenerated at identical resolutions and sample counts. Mean luminance of raw atlas texels +7.85% City and +6.72% Lab; includes texels inside solids, not pixel brightness or GPU speedup. New floor maps same GPU bytes (128/32 KiB). Still floor-only receivers; expanding atlas coverage and probes deferred until this visual correction is accepted.
- 523 Node tests, 210 JS syntax checks. HTTP version and binary identity verified. Native Chromium headless timed out with ANGLE/EGL display initialization errors; native GPU compile/pixel/timing and mobile acceptance pending. Keep manual/automatic drag diagnostics; no speculative pacing or quality reduction. See `docs/LIGHTMAPS.md`.

# 0.3.65 — Offline planar diffuse bake / ordinary-drag diagnostics

- 0.3.64 native Lighting Lab: 60 completed, 0 failed, 8 skipped; HDR intensity/fallback/restore exact and expected half-code tolerance satisfied. Paired fixture GPU P50 .393216 ms and P95 .458752 ms both modes. 724 live frames (723 intervals) P95 16.805/P99 16.875/max 17.090 ms; CPU render P95 .290 ms. Console truncated, no explicit completed mouse/automatic sweep. User still reports hitches and insufficient City realism; do not claim resolved.
- First offline planar bake (`npm run bake:demo`): cosine-weighted integration of visible procedural sky and one diffuse reflection of directional sunlight from actual static box triangles, with occlusion ray to the sun; reuses the existing CPU triangle BVH and intersection. No direct solar term baked on receiver; runtime still handles direct lights and shadows. City and Lighting Lab share deterministic scene descriptors with the offline tool. City 2554 boxes, 128²/48 samples, 786432 primary rays, 106186 sun-visible bounce hits; Lab 8 boxes, 64²/128 samples, 524288 primary rays, 98920 bounce hits. HDR binaries shipped ready to load, no ray work or extra render pass in gameplay. Atlas GPU bytes 131072 City / 32768 Lab; extra duplicate floor geometry 840 B, UV2 192 B, material 80 B. Original textures, normals and instance color retained. Other batches and WGSL unchanged. No direct/mobile timing claim.
- Demo enables baked floor at original City 14:00 and Lab 10:30 with original procedural sky and IBL strength 1, no weather. `?lightmaps=0` or checkbox disables/releases the preview. Changing those lighting controls switches to normal material until compatible again (keeps prepared assets while requested); no live rebake. Intensity default 1, adjustable. Optional actual-scene paused HDR A/B under existing lightmap audit; reports changed pixels/restore/commands, no strict restore assertion for a scene with unrelated pending work. Analytic isolated GPU audit unchanged. Missing/invalid asset or pipeline fails open to legacy, with visible message. Planar upper floor only, edge mapping on sides, static boxes only as bounce sources, no spheres, textured bounce albedo, multi-bounce, unwrap, probes, dynamic GI or indirect-only AO. City buildings themselves still use legacy IBL and dynamic shadows. Small atlas may show coarse contact edges; full UV2-preserving LOD and chunk residency remain future work.
- Automatic drag trace records ordinary mouse/touch intervals, zero-motion frames, event gaps, >50ms intervals and long intervals relative to cap, in `cameraTests.drag` and short console JSON. Bounded 1200 Float32 samples (4800 B demo CPU); cumulative counts since scene load, percentiles from recent drag samples; not display/compositor timestamps. Existing manual/automatic sweep retained. Adaptive controller compares its authored settings in reusable array instead of constructing flatMap arrays and joined strings per frame; same thresholds/quality policy. No visual reduction or assertion that it fixes hitches.
- 520/520 Node tests, 210 JS syntax checks, HTTP version and binary identity verified. Chromium local navigation blocked by ERR_BLOCKED_BY_ADMINISTRATOR; new scene integration and timings still need native browser verification. Next: UV2-aware LOD/partition and more receiver surfaces, static bake with sky bounce and atlas charts, SH probes for dynamic actors, then mixed lighting; continue profiling drag and mobile hardware.

# 0.3.64 — Lightmap intensity and input diagnostics

- Native 0.3.63 Lighting Lab: 60 completed, 0 failed, 8 skipped. Lightmap HDR exact repeat/fallback/restore, zero owned bytes after release; paired 8-sample GPU P50 .393216 ms both modes, P95 .393216→.458752 ms. Live profile only 126 intervals (~2.1 s), P99 16.835 ms, max 16.965 ms, no long intervals. User reports excessive authored irradiance and mouse-turn stutter; neither a sustained motion benchmark nor a mobile result. 14 shadow draws and no cached views in recorded spike rows; not evidence of causation.
- Optional `lightmap.intensity` (0–16, default 1) and `renderer.setLightmapIntensity(material,value)`. Reuses otherwise unused material slot 14 (impostor.z in WGSL; lightmapped materials cannot be impostors). Only affects baked diffuse term. One 4-byte write on changed value, no additional resource, bind group, pass or pipeline. Zero removes baked diffuse without restoring legacy ambient; use normal material to do that. Existing default energy and legacy shader unchanged. Lighting Lab authored gradient default intensity .3 (70% reduction of that term only), adjustable 0–2. Not a bake or a physical calibration of the entire scene. Native audit checks quarter intensity and exact restoration, same counts/bytes.
- Demo orbit input uses captured primary pointer ID, absolute CSS coordinates rather than platform-specific movementX/Y, consumes deltas once per rendered frame; release retains final delta, blur/cancel discard pending input. No input smoothing/lag introduced. Manual 20 s mouse/touch test and automatic sweep retain independent completed reports in the exported audit JSON (`cameraTests`), with input frame/event counts, max event gap/delta, live quality and configuration. `?hud=0` suppresses periodic HUD work for diagnostic A/B; not a default quality reduction. Profiler is still a bounded rolling ring, not compositor/presentation timing. No native proof that this resolves the reported stutter.
- Demo initial FPS cap follows existing auto resource tier (30 small, 60 medium/large), with 120 and uncapped manual options. Runtime explicit FPS API unchanged. Tier is a memory hint, not actual GPU speed; adaptive quality feedback and independent physics unchanged. Live quality captured before audit suspension, so `active:false` inside individual audits is no longer mistaken for live state. Mobile validation remains pending.
- 512 Node tests passed; pending native validation of the revised lightmap shader, input behavior and motion diagnostics. Baker and GI probes deliberately deferred until motion is isolated; no quality reductions to mask the issue.

# 0.3.63 — Optional HDR lightmap / UV2 foundation (experimental)

- 0.3.62 native Lighting Lab: 59 completed, 0 failed, 8 skipped. Live 479 intervals P50/P95/P99 16.665/16.815/17.100 ms; max 17.230 ms. No explicit camera sweep result in the supplied report. Shadow broad phase fixture 14→2 draws and dispatches (−85.71%), exact HDR; no measured sustained speedup claim.
- Optional separate UV2 vertex buffer (8 B/vertex); original 32 B vertex payload unchanged. `engine.loadGLB(input,{lightmapUV2:true})` retains eligible rigid TEXCOORD_1. Lazy asynchronous shared PBR pipeline, 16 extra uniform bytes/material, existing texture manager handles single-level linear RGBA16F irradiance (8 B/texel), atlas scale/offset. Replaces diffuse ambient/IBL with Lambert irradiance; direct lights, shadows and specular IBL retained. No additional pass or instance data. Missing UV2/skinned/wind receivers fall back to legacy. Only opaque lit materials supported. Legacy PBR and both shadow shader strings verified byte-identical to 0.3.62.
- Preserve atlas coordinates: automatic simplification/static partition are disabled for opt-in UV2 geometry; compatible manual LOD works, incompatible LOD falls back, lightmapped impostors disabled. This is a deliberate scope limit, not a world-streaming solution. See `docs/LIGHTMAPS.md`.
- Lighting Lab opt-in `?lightmaps=1` toggles authored irradiance on the floor (not a bake). New native HDR audit checks UV2/atlas/fallback, exact repeat and restoration, allocation and command counts, paired GPU timestamps. 508 Node tests passed, 203 JavaScript syntax checks, HTTP version endpoint verified. Local Chromium blocked navigation with ERR_BLOCKED_BY_ADMINISTRATOR; native GPU validation and mobile measurements pending. No GI baker, probes, shadowmask or indirect-only screen AO yet. Next: validate native runtime and motion, then visibility-aware bake and UV2-aware asset processing before scaling lightmaps.

# 0.3.62 — Shadow broad phase / version-safe launch

- The user console showed 0.3.60 rather than 0.3.61, so the frame pacing fix is not yet validated on their GPU. `START.bat` launches on the version-specific port 8362 for 0.3.62; if occupied and PORT is not explicitly set, use an available port. Server logs version, actual URL and root; `/__engine/version` returns version. `npm start` retains port 8080 unless PORT is set. New browser `demoVersion`, `Prueba de cámara (20 s)` button (orbit scenes), and `lastCameraSweep` provide explicit diagnosis. Two concurrent server processes verified via HTTP, including actual served demo source; Windows browser opening itself not tested here.
- Shadow coarse culling: cache center AABB + maximum radius of the existing packed instance spheres (56 bytes of numeric CPU payload per processed batch, plus JS overhead). Before each dirty light view's per-instance GPU culling, reject an entire batch only if a common light-frustum plane excludes every sphere, including conservative float margin. Bounds are rebuilt lazily on actual instance writes or batch rebuild, reusing their typed arrays. No new shader, GPU memory requirement, render pass, binding or per-instance storage; skipped batches avoid shadow scratch allocation if not previously allocated, compute dispatch, indirect draw and bind work. Existing depth cache and GPU fine culling remain authoritative; unknown bounds fail open. All light types, independent of camera visibility; a geographically spread batch may not benefit, moving batches incur a bounds scan. `?shadowBatchCulling=0` disables the optimization. Existing cascade audit adds cache-disabled native HDR A/B with off-volume caster and command counts; native result pending.
- CPU live profiler records cached shadow views and coarse rejected batches with preceding work; fixed ring now 1200 × 24 Float64 values + 9 scratch = 230472 bytes (19200 additional CPU bytes when enabled). No GPU readback added. Node test verifies conservative rejection against original sphere culling across 500 batches × 8 views, reentry on transform change, no allocation for excluded batch, cache reuse, and fallback. Do not infer frame-time speedup from command counts. Prioritize measured rotating/streaming frame P95/P99 and real phones; next GI foundations remain planned after motion diagnosis (lightmap UV2, bake and probe sampling).

# 0.3.61 — Frame pacing / live camera diagnostics

- Signed presentation phase with bounded jitter tolerance (up to 2 ms, at most 15% of the target interval). Fixed simulation and game time remain independent. Synthetic 60 Hz alternating ±0.9 ms: 301/601 presentations with 0.3.60, 601/601 with 0.3.61; longest interval 33.33 → 17.57 ms. This is not a hardware benchmark.
- Demo applies orbit/zoom/fixed-step camera motion once per presented frame; removes expensive backdrop blur and reuses HUD DOM nodes. Periodic geometry GPU readback is opt-in (`?geometryMetrics=1` or checkbox); manual audits unchanged. No render quality reduction.
- CPU profile enabled in demos (disable with `?cpuProfile=0`), optional in the engine: 1200 × 22 Float64 fields + nine scratch values = 211272 bytes. Includes rAF callbacks/max gap, preceding frame CPU stages, and long-interval counts. `cpuProfile()` prints recent actual gameplay; `cameraSweep(20,2)` rotates the live orbit camera twice in 20 seconds and logs `Camera sweep live JSON`. It leaves the final camera angle and does not serialize GPU work. Complete audit JSON captures `liveCPUProfile` before pausing. Native presentation/display timestamps are not available through this profiler.
- Roadmap gate: reproduce motion hitches and separate intentional cap skips, rAF gaps, CPU work, shadow/cache rebuilds and streaming. Continue PSO precaching and budgeted streaming only as evidence warrants; validate P95/P99 and long intervals on real mobile hardware before claiming open-world fluency.

# 0.3.60 — Lighting Lab / horizon AO (experimental)

- City 0.3.59 native: 60 completed, 0 failed, 7 skipped. PCSS audit passed; its detailed timing object was abbreviated in the pasted console. City current post GPU P50 2.097152 ms / P95 2.359296 ms (48 samples, paused, 1920×899), not a matched version comparison. The user reports insufficient visual change.
- `?scene=lighting` adds an open-front test room with colored walls, contact geometry, raised caster, matte/ceramic/metal materials. It is real engine geometry, not a reference render, baked AO or fake bounce lights. Switch ambient occlusion OFF / SSAO / AO por horizontes and PCF / PCSS in the existing controls. Light Lab defaults to horizon AO, high resolution on medium/large tiers and low on small; PCSS is on only for medium/large tiers (6° illustrative radius). Other scenes retain their previous defaults. Explicit `?aoMode=horizon&shadowFilter=pcss&shadowAngle=6&shadowCascades=2` takes precedence over saved settings for those fields.
- `renderer.postprocessing.ao.mode = 'horizon'` enables a screen-space horizon-envelope approximation: 4 directions × 3 taps at quarter dimensions or 8 × 4 at half dimensions, quadratic radial distribution and one distance-weighted cosine-squared maximum per direction. Shares normal/depth reconstruction, target, bind group, pipeline, upsample and composition; the signed sample-count uniform distinguishes modes. Default `ssao` retains the legacy algorithm. No extra allocation or render pass at equal resolution. More samples increase shader work; half dimensions allocate four times the AO target pixels of quarter. Not full GTAO, no temporal accumulation, no off-screen blockers, and AO still attenuates combined HDR (not indirect only). No GI/color bounce yet.
- Existing post audit now checks real AO texture difference, contact/background range, exact legacy restoration, unchanged allocations/draws and paired warmed AO pass times (8 each, low quality, if timestamps supported). Cascade audit now prints JSON rather than abbreviated object. Native validation and visual acceptance pending. Next prioritize GI foundations (lightmaps/probes and indirect-only occlusion) rather than more shadow filters.

# 0.3.59 — Directional PCSS (experimental, opt-in)

- City 0.3.58 native audit: 60 completed / 0 failed / 7 skipped; 1600 live frames before auditing confirm the startup fix. CSM HDR/cache audit passed. Mountain weather discrepancy remains open.
- Solar lights may use `shadowFilter: 'pcss'`, `shadowAngularRadius` in degrees (default .27, clamped 0–12), `shadowMaxPenumbra` in shadow texels (default 12, clamped 1–24). PCF remains the default, including on Point/Spot. Demo selector and `?shadowFilter=pcss&shadowAngle=3`; 3 degrees is exaggerated for visual comparison, not physical sun size. The same depth array, CSM and cache are reused. Orthographic depth separation is converted into penumbra radius with the projection scale. A fixed 3×3 blocker search followed by the existing 3×3 PCF gives a bounded approximation; up to 9 depth loads plus 9 comparison samples per shadow view; cascade blend may sample two views. Contact uses a single bilinear comparison for small radii. Sparse samples can produce imperfect or stepped penumbras; no physical area-light integration, contact-shadow raymarch or temporal filtering. Clamped edges and resolution limit quality. No extra render passes, maps or bindings; existing uniform grows 128 bytes CPU and GPU. The filter changes sampling only and does not invalidate depth cache. Explicitly opt in for mobile after measuring.
- Extended cascade audit checks PCF/PCSS HDR difference, exact repeat/restoration, cached depth, unchanged map allocation, and paired warmed timestamp measurements (8 each, exaggerated 12° fixture). Native validation and visual acceptance pending; Node tests cover conversion and cache/packing. Shadow LOD/atlas, GTAO and GI remain pending.

# 0.3.58 — City startup hotfix

- Fix obsolete two-view startup assertion after CSM. Validate selected solar cascades plus spot and report actual/expected counts. No shader/runtime changes. Native 0.3.57 City: 60 completed, 0 failed, 7 skipped despite startup exception.

# 0.3.56 — Physical direct lighting and cluster cache

- Native 0.3.55 Mountain: 59 passed, 0 failed, 7 skipped. Weather HDR restore exact; 0 additional GPU bytes. Cluster distributed 95 active lights / 3.4417 average candidates, zero HDR differences; overflow uses exact fallback. Particle GPU A/B P50 2.031616→.851968 ms. Isolated CPU submit 48.95 ms, profiler disabled in this capture.
- Stable GGX and correlated Smith visibility; shadow normal bias separates mesh normal from detail normal. Exact camera/light-sphere cluster cache, CPU-only snapshot. New audit-only analytic BRDF check and cached/uncached pixel comparison; 487 Node tests / 201 JS syntax checks. Native verification pending. Weather deferred, complete roadmap revised.

# 0.3.55 — Weather foundation

- 0.3.54 Mountain 58 completed, 0 failed, 7 skipped. Live CPU profiler 240 frames: interval P50/P95/max 16.67/16.82/17.35 ms; render P50/P95/max .38/.635/.92 ms; particle CPU P50/P95 .015/.025 ms. No recurrence of prior isolated spike in this window. Particle GPU stress P50 1.96608→.786432 ms (−60%), P95 2.031616→.851968 ms (−58.06%); 8 samples per mode. City/mobile unverified.
- Opt-in weather presets and smooth retargetable game-time transitions over existing fog, directional/ambient lights, sky/IBL intensity and wind (global, turbulence and local zones). Underlying settings retained. No shader, GPU resource or pass additions. Weather owns global fog while active. New native HDR audit; no native execution in this environment. 485 Node tests, 201 syntax checks.

# 0.3.54 — Optional CPU frame diagnostics

- 0.3.53 native Mountain: 58 passed, 0 failed, 7 skipped. Near particles GPU P50 -60.32%, P95 -62.16%, HDR P50 -97.22%; 8 samples per mode. Impostor and Hi-Z regression audits pass. Single CPU submit sample 41.87 ms; no proof of root cause.
- Opt-in rolling CPU wall-clock diagnostics, stage breakdown and top spikes; bounded 36,552 B CPU storage; no new GPU resources, dependencies or shader changes. Direct audit renders excluded from history. No new GPU performance claim.

# 0.3.53 — Rigid Hi-Z and particle screen budget

- 0.3.52 user report: City startup validation failed; Mountain 54 completed, 4 failed, 7 skipped (animationWallAudit, cpuAnimationCullingAudit, windAudit, occlusionAudit), repeated 3 vs 4 bindings error. Also reported near-particle stutter; existing GPU timing does not isolate cause.
- Fix rigid occluder depth entry/pipeline and exact binding regression test. No change to conservative Hi-Z selection or wind/impostor rules.
- Bound procedural particle projected size and total estimated quad area by tier/profile. Existing 96 B emitter uniform uses reserved projection.z; no per-particle data or extra pass. Count and wind LOD remain independent. Added native HDR/pixel and timestamp A/B stress in existing particle audit, plus Node policy and integration tests.

- 477 Node tests and 200 JavaScript syntax checks passed. GPU-like error objects now preserve their message in the audit report. Chromium headless attempt timed out with ANGLE display initialization errors; native browser validation remains pending.

# 0.3.52 — Impostor-aware wind LOD

- 0.3.51 Mountain browser: 58 completed, 0 failed, 7 skipped; exact wind LOD/restore pixels, compact Hi-Z 2→1, distant shadow cache retained with zero draws, particle LOD off zero wind samples/draws/uploads. Current post GPU P50/P95 .851968/1.048576 ms (different camera load, not a wind benchmark).
- Remove wind-only exclusion from opaque mesh impostor eligibility. Final impostor draw always rigid; ordinary mesh LOD can retain configurable wind. Shared selection in independent opaque shadow pass suppresses deformation for impostor-selected casters; conservative all-impostor batch bypass also avoids unnecessary wind-driven cache invalidation. Reuse existing LOD uniform, 32 B shared fallback, no per-instance increase. Keep prior mask/custom/skin/explicit opt-out restrictions. Particles never use impostors. Native audit extended, browser verification pending.

# 0.3.51 — Configurable Wind and Particle LOD

- `windLOD: 'auto' | false | number` on both Wind receivers and procedural particles: automatic projected-size attenuation (2–8 px proxy), no attenuation with `false`, or explicit cutoff in meters (1–1,000,000; smoothly fades over final 25%). `false` does not disable wind itself. Use entity `updateComponent` for mesh receiver updates. Particle wind cutoff uses calm emitter extent; wind is a visual approximation, not a stateful simulation.
- `particleLOD` uses the same policy independently for particle count, default `auto`. Reduces deterministic prefix count and skips zero-count effects before wind sampling, resource upload or draws. Frustum prefilter uses a conservative velocity upper bound; exact sphere after sample. Budget-exhausted effects skip sampling. Counters: `particleWindSamples`, `particleWindLODSkipped`, `particleLODClipped`. Count changes are discrete. Existing tiny buffers remain until component removal.
- Wind receiver LOD encoded in sign/magnitude of existing occlusion exemption flag; no extra GPU bytes or shader modules. Same LOD in main and shadow vertex code. Aggregate batch bounds cached on instance writes; if all receivers in a batch are beyond cutoff, use normal vertex variant. If all wind casters are inactive, field changes no longer invalidate shadow cache; transition back/from active invalidates. Mixed batches still use per-vertex early-outs; conservative batch bounds and per-instance spheres remain enlarged. `windActiveBatches`, `windInactiveInstances` report batch-level bypass only. No extra compute pass.
- 0.3.50 Mountain log: 57 completed, 1 failed (Wind conservative Hi-Z mismatch), 7 skipped. Previous audit assumed rejection even when enlarged sphere touched padded depth cells. CPU reference reproduces retention at 1920x899; exact cause of the original browser failure not fully established because old log lacks detailed per-check values. Keep Hi-Z algorithm unchanged; audit now requires exact pixels and legal counts for large bound, independently requires 2→1 for compact bound, cached counts and reveal. Error now includes dimensions, counts and pixel deltas. Additional HDR LOD/caching audits; native execution pending. Wind and Niagara design references in `docs/WIND_DEFORMATION.md`.
- 469 Node tests, 200 JS syntax checks. No dependency added. Mock GPU and independent CPU visibility reference, not native WGSL compilation or performance benchmark.

# 0.3.50 — GPU wind deformation

Shared Wind receiver component and vertex variant, bounded displacement, same shader function for opaque/masked shadows, conservative visibility, screen-space fade and streamed grass. See `docs/WIND_DEFORMATION.md`.

# Changelog

## 0.3.57 — Cascaded directional shadows

- Opt-in 2–3 camera-frustum cascades with stable sphere fitting, practical splits, overlap, distance fade and shared shadow cache. Demo toggle enabled by default except small memory tier.
- 16 additional bytes in shared shadow sampling uniform; one depth map and camera buffer per additional cascade. No new per-instance buffer or mandatory dependency. Local lights remain unchanged but compete for views.
- Added CPU projection/budget tests and isolated native HDR cascade audit. Native validation remains pending. Weather repeat discrepancy from 0.3.56 remains open.

## 0.3.49 — Environmental wind field (experimental)

- `engine.wind.configure({enabled:true,velocity:[2,0,.5],gust:.4,period:6,turbulence:.3,wavelength:32})` configures a shared world-axis velocity field (m/s). Gust is a sinusoidal fractional modulation of global velocity, `period` seconds, turbulence is a bounded analytic periodic spatial perturbation (m/s), `wavelength` meters. The field is disabled by default. `engine.createWindZone(entity,{velocity:[-2,0,0],radius:10})` adds a spherical zone with smooth falloff; overlapping zones add their velocities. Zone position follows the hierarchy; rotation/scale do not rotate/scale the world-axis vector or radius. Up to 64 registered zones via this API; active snapshot is bounded to 64 even for direct component additions. Normal entity enable/disable/removal/destruction applies. Configuration is validated atomically; `wind.prepare(time)` captures settings and active zones, `wind.sample(localPosition)` samples the last prepared frame. Renderer prepares once before particle drawing; scripts needing a current pre-render snapshot may explicitly prepare with engine game time. `engine.audit().wind` reports the prepared field. Periodic spatial phase uses global origin modulo wavelength so horizontal rebasing preserves the field.
- Particle emitters opt in using `windResponse` (default 0, units s^-1, range 0–10). Effective acceleration is configured acceleration plus sampled wind velocity times response. The existing 96-byte emitter uniform, billboard shader, draw call and conservative culling sphere are reused. Sampling is once per admitted/candidate emitter on CPU, not per particle; no new GPU buffer, shader, binding or compute pass. No new dependency. This is an instantaneous closed-form approximation: changing wind changes all current trajectories, not an integrated drag history or per-particle field. Spatial variation inside one emitter is not simulated. Vegetation and physics do not consume wind yet; the shared API is the foundation for later consumers, not an implementation of GPU vegetation deformation or weather. Global wind must be enabled for local zones too. The field can affect particles even if the environment sky is disabled.
- Demo `?scene=mountain&vegetationStreaming=1&particles=1&wind=1`; wind remains opt-in. Existing particles audit now also compares HDR at fixed phase with no wind, global wind, equal local wind and disabled local zone; requires actual wind-induced pixel change, identical global/local output and exact calm recovery, unchanged allocation/upload. Native wind readback not run locally; browser 0.3.48 validated previous particle shader: 256→4096 instances, one draw, 96 B upload, 192 B total tracked emitter buffers (includes disabled preview), repeated phase and opaque blocker both zero differing channels. Mountain 57 completed/0 failed/7 skipped; GPU current P50/P95 .851968/.98304 ms, different camera load precludes attribution.
- Node 459 tests, 199 JS syntax checks. Coverage includes gust/time wrapping, zone falloff/overlap/lifecycle and admission, spatial rebase invariance at ±1e9 m, existing acceleration uniform and conservative particle culling. Mock GPU, not a sustained GPU or mobile benchmark. Next: vegetation deformation using the shared field with consistent visible/shadow/culling bounds.

## 0.3.48 — Procedural GPU particles (experimental)

- `await engine.createParticleEmitter(entity,{count:1024,lifetime:2,size:.05,velocity:[0,2,0],spread:[1,1,1],acceleration:[0,-1,0],color:[4,1,.15,.7],seed:1})` registers an entity component; change values with `entity.updateComponent('particles', {...})`, disable with `setComponentEnabled`, remove with `removeComponent` or destroy the entity. A shader/pipeline is initialized lazily once, no particle-specific GPU allocation without visible admitted emitters. `size` is billboard half-width in meters, velocity/spread in world axes, acceleration in m/s², color linear HDR with alpha 0–1. Position follows the entity hierarchy; orientation/scale do not rotate or scale the effect. Root is not an emitter. Each emitter loops with seed-defined phase and a constant acceleration trajectory; the pattern repeats every lifetime. Uses engine clock with phase reduced in Number precision, no frame-by-frame CPU particle simulation or separate compute pass. This is not a general stateful particle solver.
- Each drawn emitter has a 96-byte tracked uniform and one instanced draw of six vertices per particle; no per-particle state buffers, textures or meshes. Same HDR pass, additive blend, opaque depth test (no depth write), existing fog attenuation. Emitter-level conservative frustum sphere; profile memory tier defaults cap total submitted particles at 8192/32768/65536 (small/medium/large); `renderer.particles.maxParticles` overrides. Allocation admission uses remaining tracked budget. First eligible emitter consumes capacity first; no per-particle culling, density adaptation, sorting or overdraw control. Disabled/culling-inactive emitters retain their tiny uniform until component removal (released on next render) or renderer dispose. No true emission bursts, moving-emitter trails, collisions, alpha smoke, texture animation, wind field or weather simulation yet. Additive-only particles can saturate HDR under heavy overlap.
- Optional demo `?scene=mountain&vegetationStreaming=1&particles=1`; regular audits temporarily disable the preview. New particle audit samples actual HDR at frozen time, repeated phase, changed phase, opaque blocker, 256/4096 instances and cleanup. Node checks constant tracked storage/upload, cap, culling, component lifecycle and origin conversion with simulated GPU. Browser execution was attempted but the environment blocked localhost navigation (`ERR_BLOCKED_BY_ADMINISTRATOR`); native WGSL compilation/pixels/timing remain to be validated in the user's browser. No claim of performance improvement versus a different particle algorithm or measured mobile FPS.
- Browser 0.3.47 Mountain: 56 completed, 0 failed, 7 skipped. Floating origin at ±1e9 m: local F32 error 0 at tested point, max clip delta 1.90735e-6, box/terrain hits 5.5/8 m, no extra chunk requests, release 0 B. Native allocation and CPU projection, not pixel equivalence. Mountain P50/P95 .851968/1.114112 ms; different camera load precludes attribution to this feature.

## 0.3.47 — Floating Origin XZ (experimental)

- `Engine.create(canvas,{floatingOrigin:true,originThreshold:4096})` enables horizontal quantized rebases at game-loop boundaries. Default off. `engine.rebaseOrigin(dx,dz)` is an explicit integer displacement; `engine.origin`, `toLocal(point)`, `toGlobal(point)` expose global/local conversion. Initialize a distant world by rebasing before placing its local entities, rather than rounding global positions to float32 first.
- Root must have identity transform and no spatial components. Root children and detached entities are shifted; child-local transforms are unchanged. The first shift upgrades top-level positions and matrix overrides to Float64Array; new transforms use Float64 positions, but GPU and composed matrices stay Float32. Previously cached references to position/override arrays must be reacquired. Camera targets and stored sleeping positions shift; physics broadphase and GPU instance/shadow/occlusion caches refresh. Origin shifts may cause a one-frame CPU/upload cost; no mobile measurement yet.
- Chunk keys, source descriptors and explicit raw physics anchor arrays are global XZ. Visual descriptors convert at commit, including late worker results. Physics boxes accept Float64Array for distant absolute coordinates; heightfields and mesh vertices stay tile-local with global XZ tile offsets. Existing resident tile identities and geometry buffers are preserved across a pure rebase. Static imported pages follow their entity transforms. Public physics queries and camera targets use local coordinates. Game-owned local caches must subscribe to `engine.originShiftListeners.add((delta,origin)=>{...})` and subtract delta, or use global positions and convert. Do not rebase during physics solver or renderer execution. This does not compensate for large coordinates baked into mesh vertices, arbitrary custom shader world-space patterns, or vertical shifts. Demo automatic origin remains off to avoid changing existing script coordinates.
- New isolated-world audit at ±1e9 m checks local projection, hierarchy, streamed box/heightfield raycasts, chunk identity and allocation release. Node GPU mock; browser audit uses native allocations but no pixel or GPU timing comparison. Further live rendering, custom shader, animation/audio and long-travel validation required.

## 0.3.46 — Streamed vegetation (experimental)

- Existing `VisualStreaming` chunks may contain one owned terrain mesh followed by any number of shared static meshes (within existing descriptor/entity limits). Terrain LOD transitions preserve shared decorations and count their triangles; no new runtime manager, shader or dependency. The entity cap now evicts farther/hysteresis-only chunks when a nearer shared-instance chunk needs capacity, not only when geometry bytes exceed budget. `sharedInstances` reports resident shared descriptors, including disabled entities.
- Opt-in Mountain `?scene=mountain&vegetationStreaming=1`: deterministic tile-local grass/rock placements use already prepared terrain vertices, original triangle interpolation and slope filter; no eager global list. Existing shared grass/rock meshes, renderer instancing, culling and the normal chunk lifecycle are reused. Worker prepares terrain; lightweight placement and entities are produced on the main thread during resolution/commit. Terrain geometry, source allocation and physics stay independently managed. Density slider toggles resident grass and pending resolved descriptors; future chunks honor current density. Placement is different from the legacy Mountain scene, which remains the default. Grass is not yet GPU-generated and has no wind; rock LOD uses existing mesh policy if available.
- Camera far/FOV/aspect control the same chunk selection, not an independent vegetation distance. At the original Mountain far clip of 460 all 100 tiles can be resident. At 30 m far clip the 854×480 Node fixture uses 25/100 tiles and 995/3,196 shared instances (−68.87%), restores all 3,196 after expanding the far clip, shared prototype buffers 1,380 B, release 0 B. This uses real Worker threads and simulated GPU buffers, not equal visual coverage, RSS, GPU instance-buffer memory or FPS. `validation/run-vegetation-streaming.mjs` reproduces the measurements.
- New `vegetationStreamingAudit` uses an isolated camera, actual shared GPU meshes and two disjoint pairs of terrain tiles, verifies identical return transforms/colors, owned allocation cleanup and unchanged physics streaming. Can run in any scene. Combined terrain LOD is supported structurally, but decorations are grounded on the original terrain, not adjusted to coarse surface geometry (possible floating/burial); pixel fidelity and sustained performance remain unverified. Existing 16,384 entity ceiling applies, so dense grass still requires a future packed/GPU representation rather than one Entity per blade.
- Browser 0.3.45 Character: 59 completed, 0 failed, 2 skipped. Material residency fixture 349,524 → 87,380 B (−75.00%), 436,904 native GPU bytes checked, exact restore. Far Avaturn CPU + GPU 52,304,076 B (−62.44% vs full), restore wait 94.60 ms, max CPU update 1.19 ms; first import 864.485 ms. Experimental streaming off before the audit. Mobile validation pending.

## 0.3.45 — Idle material residency (experimental)

- Opt-in `renderer.materialStreamingEnabled=true` together with `textureStreamingEnabled=true` (demo `materialStreaming=1` or checkbox). Uses existing per-material `textureStreaming` consent. If no active batch or protected material references a handle for two seconds of continuous valid sampling, the normal texture demand policy reduces it toward the existing 128-texel floor; the existing adaptive CPU backing can subsequently compress nonresident mips. Active shared handles, pinned textures, alpha/custom/nonopted consumers and impostor requests/retained atlases retain protection. Incomplete scans and long sampling gaps reset the idle dwell. No extra manager, shader or dependency.
- On reactivation normal projected demand takes precedence, with the existing one-replacement-per-tick and asynchronous restoration policy. A pending impostor bake waits for the requested finest texture mip when idle material streaming is active; other pending jobs get turns. A tight texture budget can delay the bake indefinitely. No material/pipeline eviction, texture placeholder, network loading or guarantee of instant detail on reentry. Disabling the option freezes idle residency until active demand or manual restoration.
- Texture audit includes isolated synthetic active/idle/active material demand using the real texture manager and native GPU mip readback. Crowd audit isolates idle policy and reports both full global and initial-residency baselines. Node fixture (16 textures of 512², 4 active, 12 idle) measures actual engine allocations against a simulated GPU: 22,369,600 → 6,640,960 B (−70.31%), all restored, zero residual; this is not a browser timing or memory RSS benchmark.
- Browser 0.3.44 Character: 59 completed, 0 failed, 2 skipped. Live enabled texture streaming/backing before audits: GPU 53,892,412 B, CPU 58,869,952 B versus 69,621,052 B each full. Far controlled crowd combined 52,304,076 B (−62.44% vs full), 88.9 ms accumulated partial restore wait, maximum recorded update 1.06 ms. CPU backing source restored for audits, not original compressed representation. Mobile sustained performance and visual detail remain unverified.

## 0.3.44 — Adaptive CPU mip backing (experimental)

- Opt-in `textureManager.autoBackingEnabled=true` with GPU texture streaming enabled. Demo URL `?scene=character&textureStreaming=1&textureBacking=1` or the two checkboxes. Both remain off by default. After 2 s of settled, unblocked demand, archive the largest eligible nonresident raw mip (256 KiB–16 MiB) per job. One native asynchronous codec operation per manager, no repeated compression of unchanged incompressible input. Shared, pinned, unknown and protected consumers prevent archival; stale demand or disposal discards results. A new demand can wait for an in-flight native codec operation to finish; native streams may allocate temporary memory or use CPU time. No frame-time guarantees.
- Adaptive upgrades restore only the mip interval needed by the selected GPU replacement, not every archived mip. Public `restoreSource()` still restores all. Protected material-only consumers request original detail subject to the GPU budget. Automatic compression pauses if residency is not settled or cannot meet demand. Disabling automatic backing freezes compressed bytes until needed, not an immediate RAM expansion. Synchronous `setMip` still rejects an archived upgrade; use `setMipAsync`.
- Crowd audit exercises the real automatic policy with synthetic 100 ms ticks and awaits codec jobs, reports `autoJobs`, `archiveMs`, `returned.restoreWaitMs`, `cleanupRestoreMs`, memory and GPU traffic. It restores original GPU residency and uncompressed CPU backing; entering any demo audit expands previously archived CPU data while temporarily disabling streaming, so pre-audit archived storage is not preserved. New short audit summary survives console truncation. No new dependency, runtime module or shader.
- Browser 0.3.43 Avaturn: CPU sources 69,621,052 → 32,752,528 B (−52.96%), GPU 69,621,052 → 19,551,548 B (−71.92%), combined 139,242,104 → 52,304,076 B (−62.44%). Explicit archive 676.28 ms accumulated, full restore 147.10 ms. Automatic policy still needs browser and mobile gameplay validation; source bytes exclude temporary codec allocations and are not process RSS. Last console report truncated.

## 0.3.43 — Experimental CPU mip backing

- Optional exact deflate backing for nonresident RGBA mips, asynchronous restoration before GPU upgrades, bounded single operation, telemetry and browser byte audit.
- Default texture behavior unchanged. No disk/network eviction.

## 0.3.42 — GPU mip transfers

- RGBA8 residency replacements reuse overlapping mip levels through native `copyTextureToTexture`, and upload only missing finer levels. One command submission per replacement, no blocking GPU readback in runtime. Compressed textures keep their previous CPU upload path. Copy usage is declared at texture creation; synchronous errors retain old residency. This saves CPU-to-GPU traffic, not resident memory or guaranteed frame time. Source backing is still retained, and old/new allocations can overlap.
- `uploadedBytes`, `copiedBytes`, `copySubmissions` count logical successful replacement work (not measured bus traffic). Crowd audit reports per-phase deltas; texture audit reads every byte of nonuniform RGBA8 mips after downgrade and restoration on real WebGPU, with a validation error scope. Unit tests use a simulated queue, including odd dimensions, rollback, and compressed fallback.
- Browser 0.3.41: Avaturn first import 869.49 ms, 22 Worker jobs and one early source hit; repeat fixture 2.235 → 0.200 ms, zero repeated Worker jobs/transfers. Far global GPU residency reduction 71.92% reproduced. Active CPU source eviction, quality validation of adaptive selection, mobile timing and asynchronous GPU error recovery remain pending.

## 0.3.41 — Shared CPU texture sources and early preparation reuse

- Repeated async RGBA imports match dimensions, color space, normal-map and mip generation recipe; a sampled key narrows candidates, then exact comparison of every base byte is mandatory. Eligible unpacked bases of 256 KiB–16 MiB skip mip generation, hashing and Worker transfer on a hit. No extra pixel copies are retained; aliases are removed with their handles. Cold imports, compact bases and misses keep the existing preparation path.
- Distinct texture handles with identical canonical mip chains share one immutable CPU backing, while retaining independent residency/pinning/ownership. `sourceBytes` now counts unique backing and `uniqueSources` reports the number. This does not evict active mip levels or change GPU memory policy. Reuse is logged as `textureBaseLookup` and `texturePreparation.reusedSources`.
- Existing texture audit checks a second RGBA preparation without another Worker job. Streaming and compact sources remain opt-in. Browser 0.3.40 first import: 856.10 ms, 23 worker jobs and 22 actual texture uploads; 71.92% far global residency reduction reproduced. No complete reimport measurement available from that log.

## 0.3.40 — Exact texture cache lookup

- Replace per-byte TypedArray callback equality with aligned 32-bit comparison and exact byte fallback (unaligned inputs and trailing bytes). Hash remains a candidate selector, never proof of equality. Compact backing comparison and ownership unchanged.
- Async import reports `textureCacheLookup` separately from `textureUpload` (actual texture allocation and queue writes; cache hits do not issue upload calls). This is CPU instrumentation, not GPU timestamps. No change to mipmaps, quality, source/residency or material ownership.
- Crowd audit reports savings against near residency, full model resolution and global baseline separately. Original `farReductionPercent` retains its near-residency meaning.
- Browser 0.3.39 log: 100 Avaturn clones, global 69,621,052 → 19,551,548 bytes at far position, 71.92% reduction; original restored. Reimport's 279.19 ms textureUpload may include exact cache comparison; old log does not isolate it. No claim of browser speedup until retest. Streaming and compact backing remain opt-in.

## 0.3.39 — Controlled GLB texture residency audit

The Character audit suite now runs an additional automatic near/far/near residency experiment on the selected animated GLB, regardless of the live streaming checkbox. It reuses the existing crowd and renderer demand policy, uses frozen animation and synthetic 100 ms streaming ticks (one replacement per tick), reports unique model texture bytes, global source/residency, mip histogram, maximum update time and scan diagnostics. The original model is temporarily disabled to avoid an unrelated instance forcing full demand; all original mips and user settings are restored, including on failure. Zero savings is a valid result (protected consumers, minimum mip, or high projected demand). No visual comparison or mobile benchmark; automatic streaming and CPU compaction remain opt-in. No new runtime modules or dependencies.

## 0.3.38 — Experimental lossless CPU texture backing

- Store constant RGBA channels once per large mip, preserving exact original GPU uploads and content deduplication. Reuse the texture preparation Worker and cooperative fallback; opt-in only. Source memory and transfer bytes reflect the compact representation.
- Add visible GPU residency and CPU source compaction controls, plus an allocation/recovery check in the existing texture audit. No new runtime modules, shaders or dependencies.
- CPU reconstruction costs and savings depend on image content; no CPU mip eviction or network streaming.

## 0.3.37 — Shared texture lifetime

- Track imported texture ownership per GLB asset family in the existing TextureManager; protect independently imported owners, manually acquired textures and external material references. Release unused CPU/GPU arrays on final owner destruction and import rollback.
- Preserve the live texture residency snapshot before full audit and freeze automatic replacement during the suite; add original allocation and resident mip histogram to reports. Fix stale console version. Extend existing texture audit with ownership allocation/release checks.
- No live CPU mip eviction, network streaming, new runtime modules or shader changes.

## 0.3.36 — Experimental texture residency

- Reuse TextureManager physical mip replacement and material rebinding; one change per 100 ms on live renders, maximum demand across shared consumers, 25/20% hysteresis, 128 texel minimum for automatic reduction and manual mip limit.
- Use packed static instance spheres and current-pose skin bounds, protect alpha/custom/non-opted materials and potential impostor users; abort partial demand sampling at 4096 instances. Default off; no changes to filtering, shader layout, physics or geometry.
- Audit real allocation downgrade/restore in existing textureAudit and expose live texture report; tests exercise shared demand and memory budget. No CPU mip eviction, network streaming or UV-density guarantee.

## 0.3.35 — Texture preparation in Workers

- Reuse persistent module-worker transport for RGBA mip generation and hashing, with bounded transfer, one in-flight job and cooperative fallback.
- Cache exact sRGB byte-to-linear conversion and remove redundant copies of internally owned mip chains. Preserve original filtering and texture deduplication.
- Close texture jobs on renderer disposal; report per-import worker and cooperative counters, and extend the existing texture audit with sync/Worker equality.

## 0.3.34 — Shared visual residency scheduling

- Share frustum corner reach and use the same commit permission for both streaming sources. Alternate first choice; unused turns can be consumed by the other source. Failed commit attempts consume their turn too.
- Preserve CPU preparation, cancellation, eviction, independent physics and existing resource limits. Keep distinct ownership of generated tiles and shared GLB pages; this is not a complete merger of residency algorithms.
- Extend existing static GLB audit with simultaneous procedural and GLB residency, and export live procedural report at the top level.

## 0.3.33 — Compact terrain recipes

- Store original geometry plus cell mask, error and size metadata instead of complete LOD meshes. Materialize only the selected reduced mesh after budget admission; reuse the same topology emitter for preparation and commit.
- Retain exact border, error thresholds, GPU residency, physics and transactional replacement. Report materialization count and main-thread cost. No new runtime modules, shaders, managers or dependencies.
- Still experimental: error estimation is eager in the existing Worker; reduced mesh materialization is synchronous on the main thread and bounded by the existing grid limit.

## 0.3.32 — Experimental crack-free Terrain LOD

- Existing procedural streaming Workers prepare regular-grid variants; no new runtime modules, manager, shaders, GPU passes or dependencies.
- Exact outer edge segments/attributes, conservative projected vertical error, near detail, hysteresis, one GPU allocation commit per tick, atomic mesh replacement.
- Shared CPU-source admission budget with static GLB streaming, exact fallback when optional variants exceed transfer/admission limits.
- Opt-in: the measured Mountain default view has no savings at 899p; preprocessing and CPU cache overhead are explicit. Dedicated audit and Node measurements included. No geomorphing or device FPS claim.

## 0.3.31 — Core consolidation

- Reuse common Number-precision vector/quaternion primitives without converting physics to Float32.
- Share the streaming geometry budget and construct a single visibility cache for the paired managers.
- Centralize static mesh release, GLB shared resource cleanup and clip name resolution.
- Fix stale demo version label; 398/398 Node tests, 190 JS syntax checks. No new runtime modules, GPU passes or dependencies.

## 0.3.30 — Simplified HLOD + Screen Space Error

- Worker-only bounded terrain-like simplification as an extra representation for existing GLB page groups; exact HLOD remains available.
- Conservative projected point-displacement error, transformed bounds, hysteresis and fixed boundary/UV eligibility.
- Atomic exact/simplified/detail switches with shared GPU allocations and budget-aware overlap.
- Cross-scene allocation audit, six additional regression tests. No new GPU passes or dependencies.

## 0.3.29 — Unified Adaptive Time

- Global scaled/unscaled presentation clock, fixed simulation time and explicit debt/overflow telemetry. Scripts and frame systems receive the full game delta; fixed-step callers keep the safe solver cadence.
- Shared camera uniform exposes game and unscaled time to WGSL; auto exposure consumes presentation delta during engine rendering.
- Morph decoding per target and CSR packing by blocks share the synchronous implementation and cooperate with frame scheduling.
- Expanded frame timing audit with actual CPU solver catch-up, movement and overload.

## 0.3.28 — Real-time Animation & Responsive GLB Import

- Separate actual presentation delta from bounded gameplay and fixed simulation; preserve animation time through frame drops and FPS cap changes. Reset clock on explicit pause or hidden tab.
- Cooperative GLB import checkpoints and exact sliced RGBA mip/hash processing; expose per-import stage and frame-interval diagnostics.
- New CPU frame timing audit and six regression tests; 383 passing. GPU browser and mobile responsiveness still need measurement. Simplified HLOD/SSE remains next after this reliability gate.

## 0.3.27 — Hierarchical World Streaming

- Bounded exact merged HLOD groups for eligible static GLB pages; shared CPU vertex storage, additional parent indices, atomic parent/children replacement, overlap budget and shared clone residency.
- One core streaming visibility scheduler: view-frustum/directional request priorities, conservative certified-box occlusion hints and optional bounds metadata for procedural sources. No hard visibility eviction or GPU readback.
- New cross-scene HLOD/priority allocation audit, regression tests and documentation. Simplified HLOD, procedural hierarchy, offscreen shadow/multicamera residency and device profiling remain pending.

## 0.3.26 — Smart World Streaming

- Engine-owned static GLB spatial page residency with pre-upload classification, Worker partitioning and conservative transformed bounds.
- Shared CPU pages and GPU geometry across nodes and clones, independent from physics, shared geometry policy with procedural streaming.
- New synthetic GLB and cross-scene allocation audit; no mandatory dependencies or WGSL changes.
- Limitations and opt-out documented in `docs/SMART_WORLD_STREAMING.md`.

## 0.3.25+fix.1 — Audit scheduling fix

- Drain remaining Worker results even when pending requests do not fill the pool. Reproduced the prior failure with eight logical cores in Node worker_threads; regression tests now exercise one and two worker slots.
- Audit exhaustion includes residency/error/worker diagnostics. No changes to frame-loop scheduling, shaders, or dependencies.
- Document scene-independent world residency and GLB import requirements; automatic GLB world partitioning is not implemented in this hotfix.

## 0.3.25 — Asynchronous World Streaming

- Native persistent module workers for CPU-only chunk preparation, transferable backing buffers, adaptive bounded concurrency, payload/commit byte caps, cancellation by terminating obsolete jobs, timeout, retry and cleanup. Existing synchronous and Promise providers remain compatible.
- Mountain uses the same deterministic terrain generator in workers; independent physical heightfields and existing visual appearance preserved by construction. Initial priming awaits prepared chunks outside the render loop.
- New cross-scene A/B audit 55 with worker/submit/receive/commit timings, geometry equivalence, cancellation, residency and release; ten additional automated tests including actual worker-thread transport. No shaders or npm dependencies added.
- No hard per-frame wall-time guarantee, GPU uploads are still one whole chunk per frame; distant fallback and continuous terrain LOD are next. Real browser WebGPU validation pending.

## 0.3.24 — Static visual world streaming

- Camera-derived XZ chunk selection, hysteresis, incremental commits, cancellable sync/async CPU descriptors, nearest-first loading, global tracked-memory headroom and automatic owned-geometry budget. Static shared assets remain caller-owned; owned mesh buffers and render-only entities are released on eviction.
- Mountain terrain now streams its original regions independently of physical heightfields. Vegetation remains resident; worker terrain generation, distant fallback and texture/material streaming pending.
- Transactional vertex/index buffer upload failure cleanup, five new simulated-device tests, browser GPU audit 54. No new shaders, dependencies or passes.
- Defer Lip Sync (future optional provider component), IK, advanced locomotion/navigation, ragdolls and Basis.

## 0.3.23 — Offline skeletal animation retargeting

- Convert rotation curves and optional translation deltas between compatible skeletons in rest-model space, with automatic proportion scaling, explicit name mapping, hierarchy checks, diagnostics and cubic tangent support. Preserve target rest offsets and scales by default.
- CPU-only GLB source clip extraction, shared per-family converted clips, native and GLB APIs, source-file demo selector and GPU audit 53. No new shaders or GPU buffers; source geometry not uploaded.
- Seven new CPU/simulated-device tests. Real humanoid pairing, animated scale/morph retargeting, arbitrary topology and contact IK remain unsupported.

## 0.3.22 — Directional 2D blend spaces

- Immutable rectangular-grid and cardinal-cross blend spaces with barycentric interpolation, convex boundary projection and cached selections. Shared phase and up to three weighted samples, standalone or in graph states.
- Reuse nested local TRS/morph blending, visibility envelopes and pose sharing; up to six samples in a tree-to-tree fade. No new GPU resources.
- Six new CPU/simulated-device tests and GPU audit 52. Arbitrary scattered layouts and immediate interruption remain pending.

## 0.3.21 — Unified animation graph

- 1D trees as graph states, numeric parameter binding, normalized-cycle exit time, one current and one outgoing state, continuous tree/clip and tree/tree crossfades in local TRS and morph space.
- Complete nested sample identity for shared poses, compact palettes and temporal sampling; conservative multi-clip early visibility with bounded per-asset cache. No new shaders, passes or atlases.
- Five new CPU/simulated-device tests and one new GPU audit (51 total). Queued transitions retained; 2D trees and phase matching on re-entry are not implemented.

## 0.3.20 — 1D animation blend trees

- Shared immutable sorted thresholds, binary selection of adjacent clips, normalized looping phase with blended cycle duration, independent per-model parameters. Reuses existing TRS/morph mixing, LOD and deferred poses; exact endpoints evaluate one clip.
- GLB standalone `createBlendTreeController(tree, options)` and public `createBlendTree`. Correct cached pose identity includes both source and destination clips. No new GPU shaders, passes or atlas.
- Four new tests and a GPU audit registered automatically in the 50-entry audit suite. State-graph embedded trees and transition-continuous switching remain pending.

## 0.3.19 — Animation state machine and sequential audits

- Shared immutable graph, independent typed parameters/triggers, outgoing transition rules with global state/priority/exit time, single transition per update. Queue during an active blend to preserve continuity without nested source poses. Native Character now drives Idle/Walk with a state parameter.
- GLB `createAnimationController(graph)` resolves clips by name/index, attaches once per model, advances before visual animation sampling and unregisters on destruction or explicit playback. Pose sharing, hidden-clock progression, morph blending and compact palettes maintained.
- Single sequential audit button discovers 49 verification/benchmark actions, awaits each protected action and reports completed, failed, skipped and reasons. Individual controls remain; aggregate console JSON and local downloadable report include model metadata. Scene-specific tests remain conditional. No new GPU shaders, passes, render targets, atlases or dependencies.
- Seven additional automated tests, including shared deferred poses, GLB handoff, trigger priority and audit failure continuation. Real GPU and browser batch execution require validation.

## 0.3.18 — Shared animation blending

- Optional GLB `playAnimation(index, {fade: seconds})` and native animator `fadeDuration`: two independent clip clocks, local TRS/quaternion crossfade, exact endpoint, same temporal LOD. Default immediate playback remains compatible.
- Shared blended poses keyed by both clips/times/weight/plan; existing static branches, compact palettes, morph state, LOD, instancing and deferred visibility maintained. Conservative mixed-clip envelopes for early culling; source removed at completion. No new GPU shaders, render passes, atlas or dependencies.
- Facial tracks crossfade with missing-track defaults and explicit overrides. Demo selector uses 250 ms fade; new GPU audit exercises skeletal + facial interpolation and cleanup. Mid-fade interruption starts from previous destination (not an interruption-continuous snapshot); state machine and additive/masked layering not yet implemented.
- Eight additional automated tests; GPU audit requires real browser validation.

## 0.3.17 — Compact GPU skin palettes

- Exact per-geometry positive-weight joint index remap and compact GPU matrix buffers; original skeleton, CPU pose, bounds and weights unchanged. No shader or pass changes.
- Contiguous views and one lazily reused sparse staging array; no duplicate influence buffer or skeleton. Track resident and uploaded palette bytes versus equivalent full palettes.
- Four new regression tests, enhanced GLB import/crowd diagnostics, skeletal GPU audit and sparse morph+LOD GPU audit. GPU validation pending. CPU pose-track evaluation and weighted per-vertex arithmetic unchanged.

## 0.3.16 — Ordered transparent instancing

- Share compatible BLEND buffers and merge only adjacent globally depth-sorted runs. CPU frustum and ordered indices replace per-object GPU visibility dispatches when Hi-Z is inactive; keep legacy GPU path when Hi-Z is active.
- Report transparent groups, actual draw runs, visibility dispatches, and dirty index uploads separately. No new shaders, passes, textures or readback in normal frames.
- Six added automated tests, updated material GPU audit, and matched moving GLB crowd A/B with HDR code comparison. Real GPU validation pending; draw merging depends on depth interleaving.

## 0.3.15 — Adaptive final skeletal geometry LOD

- Retain a useful final animated geometry candidate when the strict third ratio cannot be reached, requiring at least 25% additional triangle reduction. Same worker search and existing seam/bone partition rules; no new atlas or runtime passes.
- Import diagnostics distinguish candidate limitations from global budget refusal, small meshes and errors, and report actual allocated LOD bytes.
- Add regression tests for the adaptive fallback and diagnostics; retain exact vertex skin/morph values. Real Avaturn LOD3 validation pending.

## 0.3.14 — Ultra-low skeletal LOD and independent animation visibility

- Rebase on 0.3.12; remove animated impostor experiment from the active branch; static impostors unchanged. Default third animated geometry level targets 5% under shared LOD memory budget.
- Fourth temporal tier for imported visual animators, adjusted for zoom and world scale; original and full GLB instances can defer poses as well as compact ones. Preserve fixed-step movement, clip clock, attachments, explicit rate overrides and on-demand pose queries.
- Conservative current-frame early occlusion using up to eight verified opaque built-in axis-aligned box occluders and existing animated envelopes. Keep shadows and fail open for unsupported walls. No new GPU shader or atlas.
- Add wall movement/reentry GPU audit, temporal CPU audit and extend geometric LOD audit. 296 automated tests; GPU validation pending.

## 0.3.12 — Deferred CPU animation visibility

- Compact GLB render-only instances automatically defer skeletal sampling in the gameplay loop. Their clip time advances normally; visible, shadow-needed, attached, or explicitly queried poses resolve on demand using the existing exact phase cache.
- Conservative clip-wide skin envelopes derived from translation/scale key bounds (including cubic Hermite control points), hierarchy and affine inverse binds, with current morph weights and world transform. Reuse current camera and shadow frusta before sampling. Unknown bounds fail open.
- Track unevaluated actors, actual pose evaluation, deferred CPU time and early mesh rejects; synthetic moving 100-actor audit and imported crowd A/B measure update plus submit without double counting deferred work.
- 289 automated tests; GPU/browser validation pending. No Hi-Z CPU pose culling, reduced morph CPU sampling or reflection support yet.

## 0.3.11 — Exact skeletal LOD

- Compile animated dependency lists and reuse exact static bind branches for all skeletons; track cached typed-array bytes.
- Compact GLB instances share exact joint dependency plans across all weighted primitives and LODs; far render poses prune unused branches, public poses remain complete, attachments and newly attached meshes fall back.
- Bound deformation using only positive-weight joints. Add CPU/GPU skeletal audits and moving imported crowd comparison using the existing benchmark.
- 282 automated tests; actual GPU validation pending. No approximate bone reduction, compact palette upload, or CPU visibility culling yet.

## 0.3.10 — Intelligent Morph LOD

- Automatic conservative screen-size and displacement heuristic for shared animated meshes, profile-aware with hysteresis; no new public load parameters.
- Reuse plain skinning kernel and buffers when morphs are suppressed, merge compatible distant expressions, restore latest weights on return, preserve manual weights and shadow casters.
- Expose diagnostic toggle and counters; add GPU accuracy and moving GLB crowd A/B audits, isolate the existing geometry-only benchmark.
- 277 automated tests; real GPU validation pending. No eviction of resident morph assets or CPU morph sampling optimization in this release.

## 0.3.9 — Animation visibility before GPU skinning
- Conservative current-pose frustum checks against camera and active shadow maps before shared deformation grouping; retain meshes used by any applicable pass. Release unused shared output slots, skip private output dispatches, refresh on reentry.
- Cache conservative world scale by transform version and reuse for skinned LOD. Preserve existing GPU culling, shadow cache invalidation, global resource policy and simple public API. CPU animation evaluation remains active; no Hi-Z-based early skinning or reflection integration yet.
- Character diagnostic toggle and 100-mesh GPU audit; new culling counters and matching optional GPU timestamp samples for imported crowd LOD A/B. Four simulated-device/math tests (274 total); GPU validation pending.

## 0.3.8 — Global resource policy
- Default `loadGLB(input)` generates eligible animated/static LOD automatically; legacy advanced options remain optional.
- Shared admission and reservation budget for automatic LOD source buffers, aligned allocation accounting and release on last owner; concurrent imports, failure and cancellation covered.
- `engine.setQuality()` defaults to auto; profiles use coarse device-memory hints, existing adaptive controller, texture manager, LOD and animation presets. Manual keeps authored settings and previous budget.
- Global policy diagnostics and demo controls. No new WGSL or dependencies. Tracked GPU threshold is advisory, no physical VRAM detection or forced resident eviction. Browser validation pending.

## 0.3.7 — Animated geometry LOD
- Opt-in GLB skin LOD generation in existing worker, dominant-bone clustering, retained vertex/skin/morph attributes, sparse remapping, capped extra asset budget.
- Screen-size selection before shared skinning groups with hysteresis; shared per-level assets and outputs, existing render/shadow paths, LOD0 fallback and last-owner release.
- Character LOD toggle, synthetic GPU audit and imported crowd A/B report; CPU reference and simulated renderer tests, real worker transfer test. No shader changes. GPU validation pending.

## 0.3.6 — Imported GLB instances
- Instantiate imported GLB models from a reusable blueprint, independent playback and morph state, shared materials/geometry/rig/clip/morph assets. Reference-count shared resources across instances, including destruction of the original first. Optional compact hierarchy, shadow flag and independent skin output. Imported GLB pose sharing enabled by default; low-level API unchanged.
- Actor-local mesh lookup in skinning manager. No shader changes.
- Character preview for 10/50/100 instances of the imported GLB, preview counters, GPU fixture audit and five regression tests (259 total). Browser GPU audit pending. Texture cache lifetime unchanged.

## 0.3.5 — Animated GPU Instancing
- Opt-in logical skin meshes group by exact asset, shared pose identity and morph weights; stable GPU slots reuse vertex/palette/weight buffers, split/merge and release automatically.
- Existing indirect renderer batches by resolved slot, material and shadow policy; transparent instances remain sorted separately. No new WGSL.
- Character crowd preview and GPU audit for 100/500/1000 robots and independent morph weights. Six additional tests (254 total) with simulated device; actual GPU crowd audit pending. Imported GLB cloning and skinned mesh LOD are not implemented yet.

## 0.3.4 — Native GPU Morph Targets
- Native POSITION/NORMAL morph deltas, names, default weights, facial-only and mixed animation clips; LINEAR/STEP/CUBICSPLINE; generic GLB node control and identity skin for morph-only geometry.
- Shared sparse target buffers, optional fused morph/skin compute pipeline, independent weight caching, conservative bounds and shadow invalidation. Unchanged skeleton is reused for facial-only animation.
- Character demo selectors, synthetic morph GLB and GPU audit. Six additional tests (248 total); real GPU and original Avaturn file not verified here.

## 0.3.3 — GLB compatibility hotfix
- Preserve supported skeletal animation and base geometry when morph targets or unsupported rigid-node channels are present; explicit compatibility warnings and optional strict mode.
- Native sparse accessor decoding with bounds and index checks.
- Report file name and compatibility counters in demo; six regression tests. Actual Avaturn file not tested.

## 0.3.2 — Animated GLB import
- Native GLB skin joints, normalized weights, explicit inverse bind matrices, ancestor hierarchy and joint index remapping; reuse native GPU skinning and material pipelines.
- STEP and CUBICSPLINE animation sampling alongside LINEAR; clip replay/selection and explicit imported mesh/skin/material cleanup.
- Original animated robot GLB, sample loader and GPU readback audit in demo; six new tests. Browser GPU verification pending; no new dependencies or shaders.

## 0.3.1 — Compute GPU Skinning
- Four weighted bone influences, packed joint indices, compute deformation of position and normals, shared source geometry and indices; per-actor output reused for PBR and shadows.
- Pose-change dispatch gating, conservative animated bounds, shadow invalidation, explicit resource release and automatic mesh pruning on actor destruction.
- Single skinned robot mesh in Character; GPU audit with CPU reference and unchanged-frame check. Six new Node tests; real browser GPU execution pending.

## 0.3.0 — Skeleton and animation runtime
- Shared skeleton and keyframe clip assets, validated hierarchy and inverse bind matrices, TRS and quaternion interpolation, model-space pose and skinning palette.
- Animator component, phase-quantized shared poses, distance-based sample rate presets, native Engine integration and profiler.
- Character lab articulated robot with walk/idle, 256-animator CPU audit and eight regression tests. No GPU skinning or animation import yet; no shader or dependency changes.

## 0.2.11 — Limited hinge joints
- Fixed-support sphere hinge, local axes and reference directions, optional angular limits, anchor-preserving angular projection and velocity correction.
- Character lab yellow hinge (H), profiler counters and isolated CPU audit. Six regression tests. No WGSL or dependency changes. Dynamic-to-dynamic hinge and full angular contacts remain pending.

## 0.2.10 — Local anchor joints and springs
- Ball joint with local metre offsets and inverse-inertia response for opted-in spheres; bounded position projection through existing static collision/streaming checks.
- Implicit damped spring joint, one impulse per tick; separate spring deviation metric.
- Point impulse API, shared quaternion integration, new Character lab examples and isolated CPU audit.
- Eight regression tests; no shader changes. Hinge, angular limits and ragdoll remain pending.

## 0.2.9 — Distance joints, ropes and sphere angular motion
- Native centre-to-centre `joint` component for dynamic bodies, static anchors or another dynamic body. Distance and unilateral rope constraints with mass-weighted corrections using existing static sweeps and streaming checks.
- Opt-in angular velocity, solid sphere inertia, quaternion integration, damping, explicit torque and angular impulses. Sphere only; no angular contact torque, dynamic OBB or hinge yet.
- Character lab pendulum and rope with visible links, J impulse, joint profiler counters and isolated CPU audit. No shaders changed.

## 0.2.8 — Static OBB and authored convex solids
- Opt-in static OBB with orthonormal transformed axes, local ray slabs, exact exterior capsule distance and continuous AABB-vs-OBB SAT. Precise static OBB triggers; existing box behavior unchanged.
- Authored static convex solids: bounded validated closed triangulation, shared cooked mesh/BVH and support planes, ray clipping and capsule interior recovery. No automatic hull generation or dynamic convex solver yet.
- Isolated CPU audit and regression tests, available in all demo scenes. No graphics changes.

## 0.2.7 — Shared compound colliders
- Immutable shared compound assets with 1–32 box/sphere children, offsets, static child proxies and dynamic aggregate broadphase with per-child sweeps/contact selection.
- Ray/sphere casts expose child index; static compound trigger events deduplicated by entity pair.
- CPU audit with shared arch geometry, character passage and dynamic landing. No graphics changes, angular solver, full contact manifolds or convex hull yet.

## 0.2.6 — Dynamic primitive contact solver
- CPU dynamic broadphase, unique contacts, mass, restitution, friction and bounded position corrections against static and streamed geometry. Linear-only, discrete dynamic contacts; no angular solver or dynamic CCD.
- Dynamic physics CPU audit and profiler counters.
- Isolate clustered lighting fixture, freeze LOD/impostor baking and shadows, compare repeated direct frames and current scene, preserve prior threshold and restore settings. GPU confirmation pending.
- No fog/terrain shader changes.

## 0.2.5 — Native fog modes, mountain detail and spatial physics queries
- Three native fog modes, camera-relative distance fade to HDR sky or clear color, shared camera layout, global/dense fog on sky and unlit materials.
- Shared procedural 512² albedo/normal detail maps, resident mip presets, closer terrain camera, gentler fog. No photographic assets or volumetric lighting.
- Hi-Z audit isolated above mountain; detailed mismatch diagnostics.
- Finite physics casts use static spatial index and preserve sleeping invalidation across queries.
- 171 CPU/worker tests, 81 JS files checked. New GPU fog audit requires browser validation.


## 0.2.4 — Multi-scene demo, alpine benchmark and async collider cooking
- Ciudad / Jugador / Montaña: same demo controls, independent scene lifetime via navigation and session-scoped settings. Only active scene entities are created.
- Procedural 640 m alpine terrain, slope/height-based material, instanced grass and rocks, streamed physical heightfields from the same lattice.
- Native optional distance fog in PBR shader; no additional full-screen pass. Camera and shadow-camera uniforms grow from 240 to 256 bytes.
- Cancellable off-thread BVH cooking, optional `cookInWorker` streaming mode; transfer cooked buffers and preserve original inputs.
- 165 CPU/worker tests and 78 JavaScript files checked. Browser GPU and visual validation pending; no full volumetric fog or visual tile streaming yet.


## 0.2.3
- Static indexed triangle collider with reusable cooked typed-array BVH, translation-only instances.
- Streamed mesh tiles with independent resident byte and per-tile triangle budgets.
- Shared triangle narrow phase for ray/sphere/capsule/AABB queries, and mesh CPU audit.
- No changes to GPU shaders; mesh cooking remains synchronous; general dynamic solver pending.

## 0.2.2
- Streamed static heightfields with implicit triangles, bounded float32 residency, optional colocated box colliders.
- Local triangle queries, continuous capsule/AABB casts, ray and sphere casts.
- Procedural hills CPU audit and regression tests. Rapier acquisition still blocked; no new dependencies or shaders.


## 0.2.1
- Streaming físico XZ opcional; carga incremental, cancelación, histéresis y presupuestos de tiles/colliders.
- Protección de personajes y cuerpos con collider frente a zonas no residentes. Consultas de colisión sobre cajas residentes sin crear entidades gráficas.
- Auditoría CPU de mundo procedural y pruebas de regresión. Backend JS conservado; Rapier WASM pendiente de adquisición y benchmark.


## 0.2.0 — Static-world physics and Character Controller
- Native `character` component: upright capsule, fixed-step locomotion, gravity, jump, wall slide, step-up, ground snap and contact flags; render mobility recognized.
- Reused uniform-grid broadphase, continuous AABB body sweeps, sphere casts, static trigger overlap events and opt-in sleeping.
- Playable optional physics lab, CPU timings and isolated 1,028-collider audit.
- 138 tests, 63 JS files checked. No new WGSL. Limitations: no dynamic-dynamic solver, oriented/mesh colliders or moving platform response yet; GPU/browser demo validation pending.

## 0.1.5 — Alpha materials and WGSL surface hook
- Opaque, MASK and BLEND alpha modes, glTF GLB import, masked depth shadows, conservative Hi-Z occluder exclusion.
- Shared explicit PBR layout; sorted per-object HDR blend without depth writes or extra framebuffer.
- Optional native WGSL base-color hook, asynchronous pipeline cache, conservative LOD/impostor policy.
- Material GPU audit for blend order, mask coverage and custom RGB; 124 CPU/mock tests, 58 JS files checked. Browser GPU validation pending.

## 0.1.4 — Adaptive quality
- Opt-in runtime feedback controller using asynchronous GPU timestamps, with sustained-load hysteresis, cooldowns, and a conservative frame-time fallback when timestamps are unavailable.
- Five quality levels; relative render scale, non-manual post quality, optional shadow cap and automatic LOD profile. Authored settings are restored after every render.
- Demo controls, telemetry, synthetic policy audit, and isolation from existing audit jobs. No new GPU passes or WGSL.
- 116 CPU/mock tests, 56 JS files syntax checked. Real-device validation pending.

## 0.1.3 — Spatial antialiasing and sharpening
- Optional original contrast-adaptive directional AA and bounded local sharpening, shared LDR internal-resolution target and a single additional fullscreen pass.
- Independent presets/intensity, diagnostic bypass and shader error fallback.
- Synthetic screen GPU audit and 48-sample benchmark per profile; explicit P50/P95 frame-budget percentages.
- 106 CPU/mock tests, 54 JS files syntax checked. GPU execution pending.

## 0.1.2 — Native color LUTs and controlled GPU benchmark
- Seven original display-referred color looks, one lazy RGBA16F 3D LUT, native 17³/33³ profiles, trilinear filtering and intensity blend in existing composition.
- Strict 3D .cube parser (2–65), custom LUT, input domain support, no shapers; disabled resource release.
- Isolated LUT GPU interpolation audit and controlled OFF/performance/current timestamp benchmark with warm-up, P50/P95, per-pass time and resource statistics.
- 102 CPU/mock tests and 53 JS files checked. Real GPU execution pending.

## 0.1.1 — Cinematic presets and eye adaptation
- Native global and per-effect performance/balanced/realistic/manual presets; preserve activation and expose intensity separately.
- Continuous anamorphic filter with independent highlight threshold and quality, two overlapping horizontal kernels and compatible scratch reuse.
- GPU auto exposure (64 samples, one workgroup), asymmetric adaptation, manual compensation and fused contrast/saturation. Optional AgX analytical approximation with attribution.
- Extended GPU audit with synthetic impulse and exposure convergence; 94 CPU/mock tests, 50 JavaScript files syntax checked. Real browser validation pending.

## 0.1.0 — Native HDR postprocessing (initial)
- Depth-only reduced-resolution SSAO with low/high profiles and edge-sensitive composition.
- HDR classic and thresholdless bloom; ping-pong surfaces shared with anamorphic extraction, optional vignette.
- One prioritized light/HDRI flare candidate; current-frame depth visibility on GPU, no readback during gameplay.
- Unified HDR composition and tone mapping; separate minimal base pipeline from shared shader functions; optional initialization failure preserves base rendering.
- Resource/parameter caching, post VRAM/pass metrics, diagnostics and isolated GPU audit.
- 90 automated CPU/mock-resource tests; browser GPU execution unverified due to environment restrictions.

## 0.0.12 — Audit isolation, mobility and incremental atlases
- Serialize asynchronous demo actions, close showcase before audits, canonical test policy, restore configuration and emit failure details.
- Native static-first LOD/impostor eligibility with rigid dynamic opt-in; shared instancing unchanged; cached per-batch eligibility. Deforming assets reserved for later animation support.
- Update only the new atlas slot mip region; expose occupied and total slots.
- CPU/unit tests and JavaScript syntax checks; GPU validation remains pending.

## 0.0.11-hotfix.1 — WGSL LOD startup regression
- Split the two ambiguous inline comparison pairs in WGSL select() into named boolean values; preserve pixel/distance selection semantics.
- Mark intentional engine disposal before destroying the GPU device on startup failure, retaining the original error.
- Add regression checks for the actual shader source passed to LODManager.init. Browser GPU validation remains pending.

## 0.0.11 — Adaptive LOD policy and visual diagnosis
- Automatic per-mesh projected-size thresholds from estimated vertex-cluster displacement, three quality profiles, global manual pixel thresholds, and per-mesh explicit world-space distances.
- Native GPU debug colors by actual indirect draw level, dedicated LOD showcase, projected transition depth display, and policy-based LOD audit.
- Cache LOD uniform uploads until policy/projection changes; preserve manually supplied mesh thresholds, independent physics and conservative shadow/occluder LOD0.
- 75 CPU/unit tests, 42 JavaScript files. GPU browser validation blocked by local environment; hysteresis, crossfade, depth-correct impostors and Basis binaries pending.

## 0.0.10 — Native six-view impostors
- Native GPU baker (six orthographic views): albedo sRGB, object-space normal including normal map, ORM; shared atlas pages, 4 assets/page, three padded mip levels.
- One queued bake per rendered frame by default, deduplicated by mesh/material, budgeted page allocations, fallback to mesh. GPU billboard uses nearest view; shared PBR lighting and instance tint, original geometry for shadow and occlusion passes.
- GLB static import queues eligible impostors automatically; manual LODs take priority. Component opt-out, atlas metrics and six-view GPU audit.
- 68 CPU/unit tests, 40 JS files. Browser GPU runtime not verified in this environment. No depth reconstruction, view blending, compression, persistent cache, animated impostors or automatic eviction yet.

## 0.0.9 — GPU LOD & native static GLB
- GPU projected-size LOD partition of the already-visible instance list, shared meshes and indirect draws. Independent shadows/occluders at LOD0.
- Optional reusable background worker for mesh simplification; manual LOD support; geometry and per-level statistics.
- Native initial static GLB importer, shared mesh/material handles and hierarchy transforms; supported subset documented in README.
- Demo LOD toggle, GLB file loader and isolated GPU LOD audit. Impostor baker/atlas and full asset lifecycle remain pending.
- 63 CPU/unit tests; actual GPU runtime still requires validation.

## 0.0.8 — Material texture residency
- KTX2 2D native LDR compressed texture loader, feature negotiation, sRGB/linear and normal-aware mips, anisotropy, exact content deduplication, physical mip residency and budget.
- Optional local Basis Universal adapter (codec JS/WASM not bundled or real-tested); mock validated.
- Demo memory metrics and GPU texture audit, import and residency controls; favicon fix.
- 56 CPU/unit tests; GPU real validation pending.

## 0.0.7
- Native optional GPU timestamp profiler: per-pass and frame GPU span, asynchronous readback, separate gameplay/submit/frame timing.
- Global HDR environment IBL: SH diffuse, GGX-prefiltered cubemap, approximate split-sum specular, optional sky background, HDR RGBE import and procedural fallback.
- Demo toggles, environment memory, GPU timing and HDR comparison diagnostics.
- Preserves 0.0.6 culling, clusters, shadow, materials, script and physics APIs.
- 46 automated CPU/unit tests; real GPU validation pending due to browser policy.


## 0.0.6 — Clustered Forward+ inicial
- Luces locales con buffer dinámico y presupuesto configurable; eliminación del límite rígido de 32.
- Clusters 3D GPU, slicing logarítmico, listas limitadas a 64 con fallback exacto a todas las luces, ruta directa para pocas luces.
- Demo con 96 luces opcionales y auditoría de equivalencia HDR (distribución y saturación), métricas de clusters.
- Captura manual de geometría fuerza el contador de frustum/Hi-Z en el mismo frame.
- 39 pruebas CPU/mocks aprobadas, 27 archivos JS verificados. GPU real pendiente por bloqueo de Chromium. Área, IES, IBL, oclusión de luces por paredes, transparencias y materiales WGSL personalizados pendientes.

## 0.0.5 — visibilidad medible y PBR de superficie
- Métricas GPU del pase principal: instancias, desglose frustum/Hi-Z, triángulos, vértices de malla e índices. Muestreo opcional asíncrono, sin lectura bloqueante por frame.
- Descarte conservador de Point/Spot por esfera de influencia y frustum antes de registrar sombras. No oclusión de luces por paredes todavía.
- Normal maps por derivadas, ORM, texturas lineales de datos y factores de material.
- Auditoría Hi-Z con JSON de geometría y comparación en caliente.
- 34 pruebas CPU/mocks aprobadas; 25 JS verificados; GPU real pendiente (Chromium bloquea localhost). Alpha test, transparencia, WGSL personalizado, GLB y clustered lighting pendientes.

## 0.0.4 — GPU Hi-Z Occlusion Culling
- Prepass de oclusores opacos marcados por componente, pirámide conservadora de profundidad máxima R32Float, selección GPU frustum + Hi-Z, indirect rendering; listas de sombras independientes.
- Reutilización de buffers de visibilidad y profundidad existente; caché de pirámide por VP/revisión/tamaño; desactivación y liberación bajo demanda.
- Controles de oclusión y auditoría GPU de escena aislada, caché, movimiento de pared, resize, profundidad vacía, memoria OFF y comparación en ciudad.
- 28 pruebas CPU/mocks aprobadas, 23 archivos JS verificados; ejecución GPU pendiente por bloqueo de navegador. 0.0.3 validada por usuario.
- Pendientes: selección automática de oclusores, backface culling por material, LOD, PBR avanzado, clustering, IBL y demás plan maestro.

## 0.0.3 — sombras dinámicas
- Directional, Spot y Point shadows (6 vistas), PCF, bias y normal bias, controles cast/receive.
- Depth array compartido, culling por luz usando el mismo compute, indirect instancing, caché conservadora, límite de vistas y liberación bajo demanda.
- Demo con spot cálido, objetos de prueba y controles de resolución, distancia, suavidad, fuerza y caché; Point opcional. Auditoría GPU de ocho vistas y caché desde el panel.
- Setters de transform no invalidan valores idénticos. 22 pruebas CPU/mocks y 21 archivos JS verificados. GPU real pendiente por bloqueo del navegador del entorno.
- Pendientes: Hi-Z, CSM, PCSS, clustered lighting, IBL, GI, compresión/streaming, animaciones y restantes hitos.

## 0.0.2 — arranque y scripts
- START.bat para Windows, apertura del navegador y errores de arranque visibles.
- ScriptSystem y Script, múltiples scripts por entidad, lifecycle y atributos. Demo con luz orbital programada.
- 16 pruebas CPU y 18 archivos JS verificados. La GPU real y el launcher Windows siguen pendientes de prueba.
- La compatibilidad WebGPU sigue dependiendo de navegador, sistema y GPU; WebGL2 opcional en evaluación, no implementado.

## 0.0.1 — alpha técnica
- Núcleo por componentes y jerarquía, reloj fijo e independiente del límite de render.
- WebGPU renderer, buffers, tracking de recursos, grafo básico, instancing automático por mesh/material, GPU frustum culling y draw indexed indirect.
- HDR interno RGBA16F, PBR simplificado, luz directional/ambient/point/spot, base texture, exposición, Neutral/Linear/Reinhard/ACES aproximado.
- Física básica de gravedad y colisión con AABB estática, raycasts con máscaras; audio espacial inicial.
- Demo procedural, ajustes gráficos, hora simple y diagnóstico asíncrono de visibilidad.
- Plan maestro, contratos, reglas y tests.
- Verificación: tests CPU y sintaxis correctos; ejecución de shaders en GPU real pendiente por bloqueo del navegador del entorno. No es una versión de producción.

## 0.9.16 — Importación de paquetes GLB

Importación en carpeta actual; carpeta exclusiva por modelo con original intacto, imágenes extraídas, materiales PBR editables y descriptores de malla, animación, skin y morph por ID/índice. Parser y receta PBR compartidos con runtime; sin dependencias. Materiales separados aún no vinculados automáticamente al modelo, GLB animado no instanciable en editor; límite 16 MiB de entrada y extracción. 741 Node, 250 checks, Chromium/HTTP real con GPU simulada, auditoría léxica 0 ciclos/ausentes/externos. Núcleo +0,0424%; no nuevo trabajo por frame ni validación nativa nueva. Ver `docs/EDITOR_0916.md`, `docs/CONTINUITY_0916.md` y `validation/release-0.9.16.json`. START 8916. Los gates de estabilidad y móvil y los bloques de gameplay continúan abiertos.

---

## Archivo histórico complementario del antiguo README

Se conservan aquí los bloques de descripción y ejemplos históricos que no estaban reproducidos literalmente en el CHANGELOG. Sus versiones, puertos, resultados, APIs y limitaciones corresponden al contexto de cada entrada; no son instrucciones vigentes. El README actual es la descripción del producto. Consultar los contratos técnicos y checkpoints para resolver diferencias.

### Xactora Engine 0.9.13 — Cursor, modelos y editor profesional

- Logo WebP original único, iconos revisados, diálogo de auditorías, conteo por escena, selector de mallas GLB y cursor de autoría persistente. 737/737 Node, 249 checks; GPU nativa pendiente. START 8913. Ver `docs/EDITOR_0913.md`, `docs/CONTINUITY_0913.md` y `validation/release-0.9.13.json`.

### 0.3.75 — Direct diffuse bake coverage

`engine.inspectBakeCoverage()` reports static/mixed-light candidates, lit receivers, atlas readiness and uncovered counts. A future asset producer may explicitly declare direct diffuse pairs using a live dependency snapshot and the actual atlas/rect; see `docs/LIGHTMAPS.md`. No realtime light removal or new baker yet. Native .74 BC6H constant-block fixture validated on both City and Lighting Lab: 64 vs 512 bytes, zero HDR differences; actual scene atlas remains RGB9E5.

### 0.3.69 — Visual camera clock / compact diagnostics

Free orbit WASD navigation uses the visual clock; character physics remains fixed-step. `?fps=0` uses uncapped rAF presentation. Audit console prints separate bounded diagnostic summaries and events. Download the full JSON for all records.

### 0.3.68 — Bake preferences / lifetime frame diagnostics

`bakeMethod` (`normal`, `raytracing`, `pathtracing`) and `bakeQuality` (`preview`, `balanced`, `high`, `production`) are validated preparation preferences only. No new baker, runtime shader or compression added. Demo live diagnostics enabled by default; runtime opt-in via `frameDiagnostics: true`. See `docs/FRAME_TIMING.md` and `docs/LIGHTMAPS.md`.

### 0.3.58 — City startup hotfix

- Initial City smoke validation checks the selected solar cascade count plus the spot shadow (2/3/4 views for 1/2/3 cascades), rather than a fixed count of two. Native 0.3.57 City audit completed 60/67, zero failures, seven skipped, but startup stopped before `engine.start()`. No renderer or shader changes. Native startup still needs retesting.

### 0.3.57 — Cascaded directional shadow maps (experimental)

- `light.shadowCascades`: 1 (legacy default), 2 or 3. With CSM, `shadowDistance` is the maximum view-space depth; `shadowSplitLambda` mixes logarithmic/uniform splits (default .75); `shadowCasterDistance` controls conservative upstream caster coverage (default shadow distance). 10% overlap and final-distance fade, texel-snapped bounding spheres, per-view cache and shared existing depth array.
- The demo uses two cascades by default (one on small memory tier), switch via panel or `?shadowCascades=1`. City/Character/Mountain use CSM depths 48/36/160 m; legacy coverage restored when switching. More layers consume memory and compete with point/spot shadows within the existing eight-view budget. CSM does not implement contact shadows, PCSS, GI or atlas allocation yet.
- New native isolated `cascadeAudit` verifies HDR shadow effect, repeat, switch/reentry, cache, and texel density. Native WGSL validation pending; Node coverage tests include portrait/wide cameras, blend overlap, upstream casters and budget fallback. The 0.3.56 Mountain weather audit reported a small exact-repeat mismatch; not attributed or suppressed here.

### 0.3.56 — Physical direct lighting and cluster cache

- Direct PBR uses GGX with numerically stable distribution and height-correlated Smith visibility (Schlick Fresnel retained). The same WGSL function serves directional and local lights; no new render passes, bindings or GPU resources. Normal bias uses the interpolated transformed mesh normal (including wind deformation) rather than the tangent-space normal map; impostors use their baked normals. This is not CSM, specular AA or GI. Changes to appearance, bright highlights and GPU cost require native A/B and mobile testing.
- `renderer.clusters.cache = true` (default) skips assignment and the 112-byte cluster parameter upload only when the exact packed camera/projection/grid/viewport/count and ordered light spheres match the last encoded assignment. Color, intensity, cone and shadow changes that do not alter sphere membership need no rebuild. The light buffer still updates normally. Changing view, light range/position/order, count, resize/reallocation or disabling the cache invalidates it. Cache uses 112 bytes plus 16 bytes per allocated light capacity in CPU memory, no GPU increase; moving cameras still rebuild. `clusterCached`, `clusterDispatches`, `clusterCacheCPUBytes` report the result. As with other render caches, normal frame encoding/submission must complete; native GPU failure recovery remains pending.
- Material audit now executes the actual shared direct BRDF in a small audit-only compute pass, comparing four analytic cases. Cluster audit compares cached and uncached HDR and dispatch counts. Node tests and JS syntax checks pass; native GPU validation not run here.
- 0.3.55 Mountain confirmed 59 completed, 0 failed, 7 skipped; weather HDR restored exactly and allocated zero additional GPU bytes. User pauses weather; lighting realism takes priority. See `docs/MASTER_PLAN.md` for the updated roadmap. No GI bounce yet.

### 0.3.55 — Weather foundation (experimental)

- `engine.weather.transitionTo('overcast', {duration: 5})` smoothly transitions in scaled game seconds; presets `clear`, `overcast`, `mist`. `engine.weather.transitionTo({sunScale: .5, ambientScale: .8, environmentScale: .7, windScale: 2, fogDensity: .006, fogColor: [.4,.45,.5]}, {duration: 10})` supports partial settings (unspecified fields retain the previous target). Multipliers 0–4; fog density 0–10, linear RGB color 0–64. Duration 0–86400 seconds. Retargeting starts from the sampled in-flight state; duration 0 applies instantly. The optional `time` is scaled game seconds, default last renderer game time. `engine.weather.disable()` restores the underlying settings and resets weather to neutral. `engine.weather.report()` or `engine.audit().weather` exposes the state. Disabled by default.
- While enabled, weather explicitly owns **global exponential fog** (replacing manual fog temporarily, including distance/dense modes); activation starts from neutral weather, so switching from an already fogged manual scene can change appearance immediately. Disabling restores the unmodified manual fog. Sun and ambient intensities, sky/IBL intensity and the entire enabled global/local wind field are scaled using existing uniforms. Local point/spot lights unchanged. No cubemap rebake from weather alone; no new GPU buffers, render passes, shaders or dependencies. Wind scale 0 suppresses field sampling and deformation; wind must be enabled separately. Existing windLOD, impostor, particleLOD, screen budgets and shadow cache remain in control. Wind changes may legitimately refresh moving shadows. Exposure, if enabled, adapts via the existing HDR pipeline rather than an independent weather exposure override.
- This is an artistic atmospheric foundation, not physical scattering, cloud geometry, precipitation, wet materials, puddles, lightning or temperature. Preset "overcast" changes lighting/fog only; no cloud silhouettes or cloud shadow simulation. The environment cube retains its existing source and angular distribution. No mobile performance guarantee.
- Demo `?scene=mountain&vegetationStreaming=1&particles=1&wind=1&weather=overcast`; select weather in Atmósfera or use `weather('mist', 8)`, `weather('clear', 5)`, `weather('off')` in console. Existing audits temporarily suspend weather. New Weather GPU audit reads HDR and existing CPU-side uniform values at frozen timestamps, checks transition, repeated endpoint and restoration, stable cube revision, allocations and non-shadow/non-occlusion draw count. Native validation pending; Node and syntax checks only in this release.

### 0.3.54 — Optional CPU frame diagnostics

- `?cpuProfile=1` enables a rolling 240-frame CPU profile of actual game-loop renders; run `cpuProfile()` in the browser console or inspect `Performance GPU audit JSON`. Without the flag no sample buffers are allocated and no extra timing calls execute. Runtime API: `engine.renderer.cpuProfiler.configure(true/false)`, `.report()`, `.reset()`. The fixed storage is 36,552 B CPU (240 × 19 Float64 fields plus nine scratch values). No GPU allocations, new shaders, readbacks or waits.
- Includes P50/P95/P99/max CPU game/render times, frame intervals, nine render stages (resize/wind, camera/lights, particles, instances/skinning, texture/LOD, wind/shadows, visibility/post, command encoding and submission), five worst CPU-work samples with draw/particle/batch counts and separate worst frame intervals. Actual wall time, not pure CPU execution or proof of driver stalls. Intervals belong to the gap preceding the recorded frame; nonconsecutive render serials excluded. Direct/audit renders do not enter the rolling history, and suspended quality/game-loop renders are excluded. Browser scheduling, GC, async work and audit pauses can still influence intervals. No performance or quality policy change.
- 0.3.53 Mountain browser confirmed 58 completed, 0 failed, 7 skipped. Near-particle native A/B GPU P50 2.064384→0.8192 ms, P95 2.424832→0.917504 ms; HDR P50 1.179648→0.032768 ms, 8 samples each. Exact distant pixels, impostor wind/Hi-Z audits passed. Single CPU submit sample 41.87 ms is not a sustained benchmark; cause unknown. City startup and low-end mobile testing still outstanding.

### 0.3.53 — Rigid Hi-Z and particle screen budget

- Fixed the missing fourth binding from 0.3.52: Hi-Z certified occluders now use a rigid vertex entry in the existing shadow shader module, with exactly three bindings. No wind or shadow LOD evaluation in this prepass. Opaque shadow passes keep the separate four-binding layout; masked shadows unchanged.
- In addition to count, frustum and distance LOD, particles now have automatic screen-area budgets. `renderer.particles.maxScreenCoverage = null` uses tier/profile defaults (0.5 / 1 / 2 screen equivalents, small or performance / medium / large). `renderer.particles.maxScreenSize = null` uses a maximum billboard full width/height of 4 / 6 / 8% of render height. Both allow `Infinity` for explicit unbounded reference testing; coverage also accepts 0 to disable all particle draws. These controls are global, not per emitter. Explicit overrides take precedence over adaptive profile. The count cap is still independent. No impostors.
- The vertex shader clamps near-camera billboards in projected space; CPU estimates a conservative square footprint from nearest possible trajectory depth and the same clamp. Remaining shared pixel budget determines admitted count. `particleEstimatedPixels`, `particleScreenBudgetPixels`, `particleScreenClipped`, `particleScreenSizeFraction` are diagnostic estimates, not GPU fragment counters. Existing insertion-order admission can starve later emitters, counts change discretely, and close effects may look smaller/sparser. Actual raster work depends on clipping, depth rejection, driver and MSAA; budgets do not guarantee FPS or exact fragment counts. No extra GPU buffers, compute passes or waits in gameplay.
- Particle audit preserves unbounded reference checks, then compares warmed serialized GPU timestamps for a fixed near-camera stress; verifies native pixel coverage shrinks, dense estimated coverage obeys the budget and distant pixels match. Results remain pending native browser verification. No claims of actual GPU savings from CPU estimates.

### 0.3.52 — Impostor-aware wind LOD

Wind receivers retain normal opaque impostor eligibility. The actual impostor draw always uses the rigid pipeline, even with `windLOD:false`; the shadow pass reuses the same main-camera LOD selection and suppresses wind on its base-mesh caster. Conservative whole-batch proof avoids wind-driven shadow invalidation when all receivers are impostors. Particles never use the mesh impostor path. Existing alpha-mask/custom/skin restrictions remain; grass demo still opts out of impostors. See `docs/WIND_DEFORMATION.md`.

### 0.3.43 — Experimental CPU mip backing

`await textureManager.archiveSource(handle)` compresses only nonresident raw RGBA mip prefixes using native deflate streams. Each level must be 256 KiB–16 MiB and save at least 25%. Shared/pinned resident levels are protected. No automatic archival or network/disk storage; opt-in. `await textureManager.setMipAsync(handle, mip)` restores exact backing before upgrading; synchronous `setMip` rejects an upgrade requiring archived bytes. Automatic streaming requests an asynchronous restore and commits on a later tick. Archived sources skip cross-source deduplication until restored. Source accounting excludes transient codec allocations. The existing texture audit validates restored GPU bytes; the GLB crowd audit measures actual compressibility at far residency and restores the backing before returning. Native codecs are asynchronous, not guaranteed to run entirely off the main thread.

### 0.3.38 — Experimental lossless CPU texture backing

Optional `engine.renderer.textureManager.compactSources = true` before RGBA async import (demo checkbox or query `textureCompact=1`). Omit channels constant within each sufficiently large mip; the existing Worker or cooperative fallback packs them after computing the original hash. Reconstruct the exact RGBA bytes at every upload. GPU format, residency, filtering and texture identity unchanged. Report counts compact backing buffers, including four constant bytes per packed mip; JS metadata and transient buffers are not included. Existing cached handles are reused without repacking. No savings for fully varying levels, no network or live CPU mip eviction. Expansion is synchronous and may increase upload stalls; default off. Native compressed KTX2 and sync creation unchanged. GPU residency checkbox is now visible; disabling freezes current mip levels (does not restore them).

### 0.3.37 — Shared texture lifetime

Imported textures now have one owner per GLB asset family, not per clone. Independent imports with identical content retain the same handle until their final owners release it; failed imports release their acquired texture ownership as well. Manual creations retain the existing explicit-release contract. Textures still referenced by external materials are preserved; the application must explicitly release them when no longer used. Destroy the GLB model using `model.destroy()` (not only its entity). The final release discards CPU mip arrays and GPU allocation. Live mip residency is captured before the audit suite moves the camera, and automatic streaming is suspended during the complete suite. This does not evict CPU mip levels of live textures.

### 0.3.36 — Experimental texture residency

Enable `engine.renderer.textureStreamingEnabled = true` (demo query `textureStreaming=1`). The renderer samples existing instance bounds and projects their diameter; a shared texture retains the maximum demand. GLB materials are eligible, procedural materials must explicitly opt in with `textureStreaming:true`. Opaque only; shared noneligible/alpha/custom materials and potential impostor users protect detail. Every 100 ms at most one physical texture replacement; manual mip requests and existing budgets remain respected. CPU source mip chains remain resident. This is an estimated screen-size heuristic, not UV-density or GPU sampler feedback; no guarantee of invisible transitions. Disable by default; manual `setMip` restores a texture after disabling. Large uploads can still stall. See changelog.

### 0.3.35 — Texture preparation in Workers

The existing bounded module-worker transport prepares RGBA mip chains and content hashes for eligible imports; the synchronous and cooperative paths use the same filter, including linear-light sRGB and normalized normals. A single lazy persistent texture Worker, no new runtime modules. Small/oversized inputs and unavailable/busy Workers retain cooperative fallback. `glb.importPerformance.texturePreparation` records worker jobs, failures, elapsed wait and transferred bytes. GPU upload and image decoding still run on the main thread.

### 0.3.34 — Shared visual residency scheduling

One camera reach calculation and one fair commit scheduler for GLB pages and procedural chunks. Both sources still own their different residency data and share the existing memory policy. The static streaming audit exercises concurrent loading, alternating first choice and release; regression tests additionally check failure isolation and budget recovery; one commit attempt per engine presentation (a procedural chunk may contain multiple meshes). No new runtime modules or shaders.

### 0.3.33 — Compact terrain recipes

Terrain LOD retains only the original geometry, compact cell selection and projected errors; selected reduced meshes are materialized at commit, without a persistent variant cache. Same topology and shared borders, no new runtime modules. Still opt-in: error preparation remains eager and main-thread materialization is measured. See `docs/TERRAIN_LOD.md`.

### 0.3.32 — Experimental crack-free Terrain LOD

Optional regular-grid terrain LOD in the existing visual streaming Worker pipeline, three reduced representations with exact shared borders, projected height error, one resident GPU mesh per tile, and transactional refinement. Opt-in only: Mountain’s default view did not benefit enough to justify preprocessing and CPU source retention. Use `?scene=mountain&terrainLOD=1` or run the dedicated audit in any scene. See `docs/TERRAIN_LOD.md`.

### 0.3.31 — Core consolidation

Maintenance release: shared mathematical primitives, one streaming budget formula, one static mesh release path, shared GLB cleanup and clip validation. No new runtime modules, WGSL, GPU passes or dependencies. See `docs/ARCHITECTURE_AUDIT.md`.

### 0.3.30 — Simplified HLOD + Screen Space Error

Optional Worker-prepared simplified heightfield-like proxies alongside exact HLOD, with boundary-preserving collapses, affine UV eligibility, bounded source memory, projected geometric error and atomic representation switches. See `docs/SIMPLIFIED_HLOD.md`.

### 0.3.29 — Unified Adaptive Time

One active game timeline for animation, scripts, procedural motion, camera shader time and automatic exposure. Fixed simulation retains bounded catch-up debt, limits steps and CPU work, and reports time dropped under sustained overload. Morph decoding and packing now have cooperative checkpoints. See `docs/GLOBAL_TIMING.md`.

### 0.3.28 — Real-time Animation & Responsive GLB Import

Presentation/animation clocks consume actual monotonic elapsed time, not the capped physics accumulator. Fixed simulation remains bounded; variable gameplay update receives a bounded delta and an optional real delta as its third argument. GLB imports cooperatively yield between preparation and upload stages; RGBA mip generation and hashing are sliced without changing texture bytes. Import telemetry is exported in the audit JSON. See `docs/FRAME_TIMING.md` for scope and limitations.

### 0.3.27 — Hierarchical World Streaming (exact merged HLOD + visibility priority)

The core prepares bounded, same-primitive exact HLOD groups in its existing partition worker. Distant compact groups can replace detailed pages with one exact mesh; parent/children switch atomically when the requested replacement is resident. No triangle simplification yet. A shared streaming visibility scheduler uses current camera frustum and conservative certified-box occlusion as soft request priorities for imported and procedural geometry. No new GPU passes or readback. See `docs/HIERARCHICAL_WORLD_STREAMING.md` for API, costs, limitations and references.

### 0.3.26 — Smart World Streaming (static GLB residency)

Automatic partition and GPU residency for eligible large opaque static GLB primitives in the engine core. Shared pages across instances, worker preparation, transformed spatial bounds and shared procedural geometry budget. See `docs/SMART_WORLD_STREAMING.md` for API, tests and limitations. The previous async audit fix was confirmed in City, Character and Mountain.

### 0.3.25+fix.1 — Audit scheduling fix

Corrects asynchronous audit starvation with two worker slots and a partially filled final batch. Runtime streaming behavior is unchanged. See `docs/WORLD_STREAMING_ARCHITECTURE.md` for the scene-independent streaming requirements and remaining GLB limitations.

### 0.3.25 — Asynchronous World Streaming

Visual chunks can now be prepared by persistent native module Workers without sending GPU handles or entities across threads. The original synchronous/Promise source API is unchanged; `source` remains the fallback for environments without Worker support or where the first worker cannot be constructed.

```js
engine.visualStreaming.configure({
  chunkSize: 64,
  contains: (x, z) => x >= 0 && z >= 0 && x < 1024 && z < 1024,
  source: (x, z) => terrainItems(terrainGeometry(x, z), x, z),
  worker: {
    module: new URL('./terrain-geometry.js', import.meta.url),
    exportName: 'terrainGeometry',
    resolve: (geometry, x, z) => terrainItems(geometry, x, z)
  }
});
```

The generator is an explicitly trusted application ES module, not arbitrary user-provided code. Its named export receives `(x, z, {chunkSize, maxBytes})` and may return a CPU-only payload or Promise. Return plain data and transferable typed arrays; ownership of their backing buffers is transferred, not copied. Do not reuse detached buffers in the worker. `resolve` is a synchronous, lightweight mapping to the existing static descriptors, attaching caller-owned materials/meshes in the main thread. Do not create GPU resources or entities there. See [ASYNC_WORLD_STREAMING.md](docs/ASYNC_WORLD_STREAMING.md) for lifecycle, limits and benchmark interpretation.

Mountain now prepares the same height lattice, normals, UVs and indices off-thread; its physics heightfields remain independent. The audit button `asyncStreamingAudit` compares both paths and checks cancellation and GPU resource release (55 registered audits). No new WGSL, GPU passes or npm dependencies. Terrain LOD continuity and coarse fallback, materials/textures, vegetation streaming and floating origin remain future stages. Browser GPU validation is still required on the target device.

### 0.3.24 — Streaming visual estático

```js
engine.visualStreaming.configure({
  chunkSize: 64,
  contains: (x, z) => x >= 0 && z >= 0 && x < 1024 && z < 1024,
  source: async (x, z, {signal}) => {
    // Return CPU geometry from a procedural generator, fetch or worker.
    const geometry = await loadTerrainTile(x, z, signal);
    return [{geometry, material: sharedTerrainMaterial,
      position: [(x + .5) * 64, 0, (z + .5) * 64]}];
  }
});
// engine.visualStreaming.report(), retryFailed(), disable()
```

Opt-in camera-centered XZ chunk residency, independent of physical streaming and game logic. Source returns an array of static render descriptors or `null` for a certified empty chunk (sync or Promise). World-space `position`, optional `scale`, `rotation` (Euler radians), `color`, `name`, `castShadows`, `occluder`; either `geometry` (interleaved position/normal/UV Float32Array, Uint16/32 indices, radius) or a pre-existing **caller-owned** static `mesh`. Materials must already belong to the renderer; their lifetime and shared mesh lifetime remain caller-owned. Geometry instances within a single chunk may reuse the same geometry object; the manager owns that chunk's vertex/index buffers and render-only entities. Owned geometries do not generate LODs/impostors yet; existing shared mesh LOD/impostor settings may opt in. No scripts, physics, gameplay state or arbitrary GLB hierarchy in a visual descriptor.

Requested radius derives from camera far, FOV, aspect and chunk size; conservative square coverage up to 16 tiles radius with one extra retention ring. Nearest chunks first, bounded two logical pending source requests, at most one commit and one new request per frame; stale results ignored after cancellation. Providers must respect AbortSignal, must not retain the entire world, and should use a worker/async IO for expensive preparation. A synchronous source can still block the main thread. Automatic geometry allowance is min(1/8 tracked target, current tracked headroom excluding its own geometry and outstanding LOD reservations); no user memory parameter. It counts only owned vertex/index allocations, not shared assets, transient CPU data, or renderer batch buffers. 16,384 resident render entities and 4,096 descriptors/chunk safety limits. New loads may be denied under pressure; report includes missing, blocked, failed, requested radius, resident geometry and release counts. This is not a hard total VRAM cap. No visible low-resolution fallback during loading or budget denial yet; far view may be incomplete for huge far clips. Multi-camera, priority from view direction, streaming materials/textures, worker terrain preparation, adaptive terrain LOD and persistent disk cache remain pending. Explicit retry or changing area can recover failed chunks.

Mountain now uses the manager for its original 100 terrain tiles, preserving height samples, materials, far clip and independent physical heightfields; grass and rocks still use the previous resident instancing route. The new `visualStreamingAudit` (54 total) moves an isolated camera through a procedural million-region address space, verifies GPU mesh visibility and release, and checks that a persistent collider and physics-streaming state remain unchanged. The five new automated tests use simulated GPU resources. Real GPU audit pending. Lip Sync (optional interchangeable provider component), IK, advanced locomotion/navigation, ragdolls and Basis intentionally deferred.

### 0.3.23 — Offline skeletal animation retargeting

```js
import {loadGLBAnimationClips, retargetAnimationClip} from './src/engine.js';
const target = await engine.loadGLB('character.glb');
// Read source curves and rig on CPU; no source meshes or textures on GPU.
const source = await loadGLBAnimationClips('source-character.glb');
const {index, clip, report} = target.addRetargetedAnimation(source.clips[0], {
  name: 'NewWalk'
});
target.playAnimation(index, {fade: .15});
// Graph and Blend Tree states can reference 'NewWalk'.
// Optional explicit map uses target name -> source name (null excludes a joint).
// e.g. map: {'hips#1':'mixamorig:Hips'}, motionJoint:'hips#1'
// Native rigs: retargetAnimationClip(source.clips[0], targetSkeleton, options)
```

The conversion preserves target rest translations/scales by default, transfers local rotation curves through constant rest-model bases, and scales the motion-joint translation delta by the median ratio of comparable mapped rest-chain lengths (fallback 1 if none). The motion joint defaults to hips or a unique mapped root; `translation:'all'` transfers all mapped translation deltas, `translation:'none'` leaves all target offsets, `translationScale` may override the automatic ratio. Rotations, translations and cubic tangents are transformed at key preparation, preserving STEP/LINEAR/CUBICSPLINE interpolation. No runtime retargeting pass, resampling grid, extra skeleton, shader, or GPU buffer. Converted clips are shared within a GLB instance family, including existing clones; repeated conversions of the same source clip and options return the same entry. The source clip can be released. `getAnimationClip(index, animatorIndex=0)` exposes an existing immutable clip asset; `getSkeletonDefinition` and `getAnimationTracks` return detached snapshots.

Automatic matching strips importer node suffixes, namespace and common Mixamo prefixes and supports a limited set of bilateral aliases. Ambiguous names are not guessed; the map can override or exclude them. Corresponding mapped ancestor chains are required. A moving unmapped ancestor is rejected unless explicitly permitted with `allowPartial:true`; omitted source tracks and unmatched joints appear in the report. Positive uniform reference scales and a common model-space coordinate convention are required. Animated scale tracks and source morph curves are not transferred. No automatic foot/contact IK, twist distribution, arbitrary hierarchy conversion, humanoid orientation calibration, FBX or animation-only GLB without a skinned scene node. `loadGLBAnimationClips` requires a skeletal GLB rig (select `skinIndex` for multiple source rigs); appending to a target currently requires a single skeletal rig. Existing GLB restrictions remain. Real Avaturn/Mixamo pairing is not yet validated. The demo adds a second file selector for source GLB clips and an automatically registered `retargetAudit` (53 total), using a synthetic half-size, differently oriented source rig and the original native robot oracle.

### 0.3.22 — Directional 2D blend spaces

```js
import {createBlendTree2D, createAnimationGraph} from './src/engine.js';
const tree = createBlendTree2D({parameters:['strafe','forward'],points:[
  {x:0,y:0,clip:'Idle'}, {x:0,y:1,clip:'WalkForward'},
  {x:0,y:-1,clip:'WalkBack'}, {x:-1,y:0,clip:'WalkLeft'},
  {x:1,y:0,clip:'WalkRight'}
]});
const graph = createAnimationGraph({initial:'move',parameters:{strafe:0,forward:0},states:{move:{tree}}});
const c = model.createAnimationController(graph);
c.set('strafe', .25).set('forward', .5);
// Or standalone: model.createBlendTreeController(tree,{value:{strafe:0,forward:0}})
```

The immutable topology is compiled once. Supported layouts are a complete rectangular grid (including unequal axis spacing) or a five-point cardinal cross, with 4–64 points. Interpolate barycentric weights within a triangle, project outside onto its convex boundary; exact points use one sample. Up to three samples in one state, six during a 2D-to-2D fade. Local TRS mixing uses deterministic nested shortest-path slerp; the hierarchy is evaluated once. Morphs use the same nested weights. Normalized cycle phase, pose sharing and conservative visibility use the existing machinery; no additional GPU buffers or shaders. Per-controller selection is cached while inputs stay unchanged. Arbitrary scattered point triangulation, phase matching between states and immediate fade interruption remain unsupported. The fixture uses three existing synthetic clips, not authored directional locomotion assets. New individual and automatic GPU audit `blendSpaceAudit`.

### 0.3.21 — Unified animation graph

A graph state can contain an ordinary clip or an immutable 1D blend tree. One controller owns the gameplay parameters, triggers, priorities and transitions. The tree parameter must be declared numeric in the graph. Clip-only graphs and standalone trees remain compatible.

```js
import {createAnimationGraph, createBlendTree} from './src/engine.js';
const locomotion = createBlendTree({parameter:'speed', points:[
  {value:0, clip:'Idle'}, {value:2, clip:'Walk'}, {value:5, clip:'Run'}
]});
const graph = createAnimationGraph({initial:'move',
  parameters:{speed:0, jump:{type:'trigger'}},
  states:{move:{tree:locomotion}, jump:{clip:'Jump',loop:false}},
  transitions:[
    {from:'move',to:'jump',when:[{param:'jump'}],fade:.1},
    {from:'jump',to:'move',exitTime:1,fade:.15}
  ]
});
const character = await engine.loadGLB('character.glb');
const animation = character.createAnimationController(graph);
animation.set('speed', 3.5);
animation.trigger('jump');
```

Tree states loop, start at normalized phase zero on entry, and use elapsed normalized cycles for exit time. During a fade the outgoing tree retains its last applied blend parameter but its phase advances; the incoming state uses live parameters. Only the current and outgoing state are retained, with up to four clip samples during tree-to-tree fades. Blend local TRS and morphs, evaluate hierarchy once, and share identical complete sample keys. Conservative early culling combines local translation/scale bounds for every participating clip, with a bounded cache of 32 combinations per skin asset. Non-affine/invalid bounds fail open. No new GPU shader, pass or atlas. Requests during a fade are queued, not immediately interrupted; phase matching on state re-entry, nested trees and 2D trees remain future work.

**Auditar grafo de animación unificado GPU** is registered in the complete 51-entry report. It uses the bundled morph robot and checks both directions of a tree/clip transition against independent vertex references, trigger queuing, shared outputs and resource release. Five new automated CPU/simulated-device tests cover nested local poses, graph validation, 100 synchronized clones, transitions, morphs and early visibility. Real GPU validation remains required.

### 0.3.20 — 1D Animation Blend Trees

A shared immutable 1D tree selects the two adjacent clips using a numeric gameplay parameter. Each model has its own normalized phase, playback speed and value. The effective cycle duration is the weighted duration of those clips; both are sampled at the same normalized phase. At exact thresholds and beyond the range, only one clip is evaluated. Existing local TRS and morph blending, temporal phase sampling, conservative paired clip bounds, deferred visual evaluation and GPU pose sharing are reused. No new shaders, atlas or render passes.

```js
import {createBlendTree} from './src/engine.js';
const locomotion = createBlendTree({parameter:'speed', points:[
  {value:0, clip:'Idle'}, {value:2, clip:'Walk'}, {value:5, clip:'Run'}
]});
const player = await engine.loadGLB('character.glb'); // requires these named clips
const animation = player.createBlendTreeController(locomotion);
animation.set('speed', 3.5); // 50% Walk, 50% Run
```

`{value, phase, speed}` are optional controller initial settings. Set `playing=false` to freeze the clock (parameter changes still change the pose), or `speed` to a nonnegative playback multiplier. The tree assumes looping, phase-aligned authored clips; it does not automatically align foot contacts. This first version is a standalone controller, not a node embedded inside a state graph. Switching to `playAnimation` or another controller replaces it; continuous crossfades between trees and state-machine states are not yet supported. Pose phase is sampled at the existing temporal LOD rate; changing the blend parameter itself can require a new pose immediately. Exact sharing requires matching clip pairs, sampled times and weight. There is no artificial weight quantization. `clearAnimationController()` removes the controller and returns to normal clip playback.

The new **Auditar Blend Tree GPU** button joins **Ejecutar TODAS las auditorías** automatically (50 entries). Select 100 GLB instances for comparison with previous 100-character measurements. Single-frame performance reports are last-sample snapshots, not sustained scene benchmarks. Four new CPU/simulated-device tests; real GPU verification remains required.

### 0.3.19 — Animation State Machine + sequential audit suite

Inspired by PlayCanvas Anim State Graphs and Unreal Animation State Machines, the new graph API uses immutable shared compiled states and transitions, with independent per-instance parameter values and clocks. No code evaluation, GPU shaders, new render targets, animation atlases or dependencies. The native Character robot uses the same controller for Idle/Walk; physics movement remains separate. The controller runs before visual sampling; render-only actors may defer their skeletons even while their state and clip clocks advance. Existing pose sharing, temporal LOD, compact palettes, morph blending and skinning are unchanged.

```js
import {createAnimationGraph} from './src/engine.js';
const graph = createAnimationGraph({
  initial: 'idle',
  parameters: { speed: 0, grounded: true, jump: {type: 'trigger'} },
  states: {
    idle: {clip: 'Idle'},
    walk: {clip: 'Walk'},
    jump: {clip: 'Jump', loop: false}
  },
  transitions: [
    {from:'idle', to:'walk', when:[{param:'speed',op:'>',value:0.1}], fade:0.15},
    {from:'walk', to:'idle', when:[{param:'speed',op:'<=',value:0.05}], fade:0.15},
    {from:'*', to:'jump', when:[{param:'jump'},{param:'grounded'}], priority:10, fade:0.08},
    {from:'jump', to:'idle', exitTime:1, fade:0.15}
  ]
});
const player = await engine.loadGLB('character.glb'); // requires these three clips
const animation = player.createAnimationController(graph);
animation.set('speed', 2.5); // from gameplay / actual velocity
animation.set('grounded', true);
animation.trigger('jump');
console.log(animation.report());
```

State `clip` accepts a unique GLB clip name or integer index. `loop` defaults to true, `speed` to 1 (non-negative), and `seek` to 0 seconds. All conditions in `when` must match. Boolean and trigger comparisons default to equality with `true`; numeric comparisons support `==`, `!=`, `>`, `>=`, `<`, `<=`. A trigger latches until a transition consumes it or `resetTrigger(name)` clears it. `*` means any state except the destination. Highest priority wins; equal priority prefers the explicit source and then declaration order. `exitTime` is a normalized cumulative playback threshold, not a per-loop phase; `1` is one clip duration at the state's playback speed (including seek). It is checked at the next update boundary. Only one transition per update; default fade 0.15 seconds. While blending, rules wait until the current fade completes, with triggers retained. This avoids a mid-blend snap without storing another hierarchy or mixing a third clip. It is **not** immediate interrupt/inertialization; changes to boolean/number parameters during the fade are evaluated using their latest values. Same-clip state changes use the existing immediate restart behavior. Direct `model.playAnimation()` detaches the controller; `model.clearAnimationController()` detaches without changing the current clip. A clone can attach the same graph with independent parameters; attaching does not clone the current machine. Destroy removes the controller. An inactive root pauses the state machine and its animators; visual invisibility does not. Native rigs can use `new AnimationController(graph,{play,duration})` and register via `engine.animation.addController(root,controller)`; remove with `removeController(root,controller)`.

This release implements the runtime graph, not a full visual editor, Blend Trees, masked/additive layers, root motion or immediate interruption. `animation.state`, `animation.fadeRemaining`, `animation.report()` and the `stateControllers`/`stateTransitions` stats support debugging. The new GPU audit uses the bundled morph robot, checks queued trigger, exit time, deferred pose before handoff, independent vertex oracle at the handoff/end and releases resources. Automated tests use a simulated GPU, so browser validation is required.

### One-click audit report

Select Character, import the desired GLB and select 100 instances if measuring Avaturn. Click **Ejecutar TODAS las auditorías** once; all 49 registered audit/benchmark actions are considered in deterministic HTML order, each awaited before the next. Existing individual buttons remain. The suite pauses the normal engine loop, prevents simultaneous audit operations, and restores the previous running state after completion. Scene-specific audits (Mountain height/City shadow test) and GLB benchmarks with no compatible imported animated model are explicitly skipped with a reason; they are not counted as completed. Run those scene-specific tests in their respective tabs if needed. Preview/showcase modes are closed as with individual audits; the imported model is retained. Diagnostic tests can advance animation clocks and warm caches; the suite is not a fresh process or an FPS benchmark. Controls are locked while running; avoid resizing/navigating during a GPU test. Errors are collected and subsequent tests continue. `completed` means the action emitted a result without an error, not that every diagnostic metric is a formal correctness assertion.

The console keeps each original diagnostic and prints `Complete engine audit JSON` with version, scene, imported model/LOD metadata, selected clip and count, timings, completed/failed/skipped counts, and per-audit results/errors. Click **Descargar informe completo** to save the complete JSON locally. Future audit buttons whose ID ends in `Audit` are automatically registered; a dedicated precondition should be added for any scene/asset-specific test. No file uploads or external requests are made by the report runner.

### 0.3.18 — Shared animation crossfades

`model.playAnimation(clipIndex, {fade: 0.25})` optionally blends the currently playing clip into a new compatible clip in seconds. Default `fade: 0` preserves the existing immediate play/seek API. The demo's animation selector uses a 0.25 s crossfade; no quality or resource setting is mandatory. Native animators can set `fadeDuration` when changing `clip` (and `playRevision` when replaying). Source and target clocks advance independently using their loop/speed settings; pausing the animator pauses the fade and both clocks. The fade uses elapsed wall simulation time, not signed playback speed. Sampling follows existing temporal LOD, including the blend weight, so distant actors do not require per-frame bone work. A fade to the same clip or from/to a missing clip is an immediate change. If a new transition interrupts an unfinished one, the previous destination becomes the new source; this first implementation does not capture an interrupted blended pose, so abrupt rapid transitions can pop. Animation State Machine, queued/interruption-continuous transitions, masked/additive layers, root motion and animation events are future work.

Mix local translation/scale linearly and shortest-arc normalized quaternion rotations before hierarchy/inverse-bind evaluation. Missing tracks use bind-local TRS. Reuse static branches; evaluate only the union of required moving joints, preserving existing exact joint plans. Compatible source/target clip identities, sampled clocks, blend weight and joint plan share one pose, and existing deformation sharing also checks morph weights. No added GPU shader, pass, buffer format or atlas. Source clip is retired at completion. Morph weights blend at the same sampled times, falling back to authored defaults when a clip lacks that node's channel; manual overrides remain authoritative. The same per-mesh compact palettes and morphology LOD paths are used. Pose evaluation remains lazy for render-only actors: conservative paired-clip envelopes combine local translation/scale bounds before propagation (rather than just taking the maximum of two final radii). Shadows, attachment and explicit bone queries preserve evaluation as needed. Movement, physics and gameplay root transforms are unaffected. During a transition two sets of tracks can need sampling, but a shared pose calculates the hierarchy once. Temporary CPU TRS arrays and lazily computed paired envelope caches are additional costs; no additional persistent GPU geometry is allocated per pose group. No universal speedup is claimed.

**Auditar transición de animaciones GPU** uses the bundled morph robot (Walk to Facial, duration 0.5 s), verifies endpoint and midpoint deformation against an independent authored-angle/hip-translation reference, manual morph override/reset, no unchanged dispatch and release. Automated tests cover shortest arc, missing tracks, exact endpoints, shared clocks/poses, pause, temporal/deferred evaluation, conservative paired envelopes and reentry, and GLB compact-palette/morph upload data with a simulated device. 100 synthetic synchronized actors in four phases evaluate four poses instead of 100, and zero new poses when paused. Real GPU validation pending. The feature is not an animated impostor.

### 0.3.17 — Compact GPU bone palettes per geometry level

Every skin asset (LOD0 and each generated LOD) remaps its positive-weight packed joint indices to a dense, local palette during creation. No joint weights are dropped, no vertex attributes are changed, and no new skeletons or GPU shader variants are created. The original joint indices remain available for CPU pose evaluation, conservative bounds and dependency plans. Zero-weight slots are harmlessly remapped to zero. Fully weighted rigs keep the original layout. Contiguous subsets use a typed-array view; sparse subsets gather into one lazily allocated reusable manager scratch array (less than 16 KiB). The GPU still performs the same weighted skinning calculation. Each active deformation output allocates only the required palette matrices; pose sharing and LOD switching use the existing resource lifecycle. All CPU animation poses and public bone queries retain their original full skeleton size. There is no new approximation, no animated impostor and no change to movement, visibility or physics.

Diagnostics: `skinPaletteJoints` in GLB import lists the rig joint count and positively weighted joint counts per geometry level. `skinPaletteBytes` / `skinFullPaletteEquivalentBytes` report resident GPU palette bytes (including retained private outputs), while `skinPaletteUploadBytes` / `skinFullPaletteUploadEquivalentBytes` report transfers in a given frame (excluding morph weights). Crowd reports show crowd-specific allocated palettes; moving benchmark upload statistics are renderer-wide. Equivalents assume the old full matrix palette for the exact same allocated outputs/changed poses, not measured GPU timings. The existing skeletal GPU audit checks 16 out of 64 matrices, and animated LOD GPU audit now exercises a noncontiguous 2-of-64 palette with morphs through all four levels and reentry. Four new automated tests validate remapping index 255, zero weights, contiguous/full layouts, LOD switching, transfer counts, original public pose, resource cleanup and retained geometry. Simulated 256-joint case uses 192 instead of 16,384 bytes (3 matrices), switching to a one-joint LOD uses 64 bytes. CPU matrix evaluation is unchanged: compact palettes alone do not eliminate bone-track evaluation, and sparse gather can add a small CPU cost. GPU runtime performance and real GLB joint counts require browser verification. Do not infer frame speed from memory savings.

### 0.3.16 — Ordered transparent instancing

Compatible BLEND entities share the existing instance/index/indirect buffers by resolved mesh (including animated pose and geometry level) and material. Sort globally by the same camera-space object center and entity-ID tie-breaker as the previous implementation; preserve order by drawing only adjacent compatible runs with direct `drawIndexed(..., firstInstance)` and a CPU-written ordered visible-index list. No new shaders, render targets, extra GPU pass, or per-frame readback. CPU conservative sphere-frustum test replaces per-object visibility dispatches on this path; it may retain a boundary object due to numerical tolerance. Index lists/counts upload only when changed. Allocations for fresh transparent batches use exact capacity; growth may reallocate and shrinking retains capacity until release. If Hi-Z is enabled and any eligible occluder exists, automatically retain the old per-object GPU visibility path and sorted indirect draws. `renderer.transparentBatchingEnabled=false` is an optional diagnostic switch, not a required API setting.

`transparentBatches` now counts shared buffer groups; `transparentDraws` counts actual submitted ordered runs (or legacy draws); `visibilityDispatches` and `transparentOrderUploadBytes` distinguish compute work and index uploads. No guarantee that interleaved materials/poses merge into a single draw; ordering remains object-center based, not per-triangle order-independent transparency. Existing alpha mode/material/LOD and shadow policy unchanged. No extra atlas. CPU sorting/frustum work is a tradeoff and needs real GPU/CPU measurements. In the simulated 100-compatible-instance case: 100 buffers groups → 1, 100 potential draws → 1, 100 visibility dispatches → 0, raw instance/visible/args allocations 14,000 → 11,624 bytes (16.97% savings, excludes allocation overhead). Six new tests cover grouping, fallback and cleanup, ordered runs, ties, culling, dirty upload, draw offsets and dispatch skipping. Existing material audit compares overlapping shared and interleaved transparent surfaces. **Comparar transparencias GLB GPU** compares 16 moving frames per arm and HDR pixel codes at the same final animation time, with Hi-Z disabled to isolate this feature. Hardware validation pending.

### 0.3.15 — Adaptive final skeletal geometry LOD

Based on GPU-validated 0.3.14. The strict third target of 5% may reject useful intermediate geometry when clustering by UV, normal and dominant bone prevents reaching that interval. The animated simplifier now retains one additional candidate during its existing worker search and uses it only if the strict third candidate is missing and it reduces the previous accepted triangle count by at least 25%. Earlier targets and static geometry are unchanged. No additional GPU passes or per-frame work. Original retained vertex attributes, influences and morph deltas are preserved; the visual silhouette and topology are still approximate. An extra level consumes shared LOD budget and can be refused. No animated impostors.

`GLB import JSON` now includes `skinLODDiagnostics` per mesh: base triangle count, requested ratios, candidate/generated counts, worker budget and used bytes (when available), actual allocated `residentBytes`, and reason (`complete`, `candidateLimit`, `budget`, `smallMesh`, `disabled`, `disposed`, `error`, or `unknown` for custom worker adapters). Complete means all requested slots were produced, not exact target ratios. The synthetic 128-triangle split-influence fixture now generates 60/24/12 triangles rather than 60/24; retained vertex deformation error is zero. Actual Avaturn file not available in development environment; reimport to verify real LOD results. Temporal LOD and wall/offscreen culling unchanged.

### 0.3.14 — Ultra-low skeletal geometry and animation visibility

Based directly on 0.3.12; the 0.3.13 animated impostor experiment is **not included**. Static impostors are unchanged. Animated GLB imports request three optional simplified levels (50%, 20%, 5% target triangle ratios) under the existing shared resource budget. The third level uses the same representative-vertex simplifier, preserving original bone influences and morph deltas. Small meshes or unsuitable simplification candidates retain their existing levels; 5% is a target, not a guaranteed count or silhouette quality. No new textures or animated atlas. Existing LOD levels are shared across instances and occupy additional resident geometry memory until final owner release.

Imported render-only animators (original and clones, including full hierarchy) advance their clip clock even when pose evaluation is deferred. Their automatic temporal LOD uses the existing near/far distance policy with apparent-size adjustment for transform scale and camera FOV, plus a fourth distant tier (twice the existing far threshold). Profiles: performance 30/15/5/3 Hz, balanced 60/20/10/5 Hz, realistic 60/30/15/10 Hz. This is a distance/scale/FOV heuristic, independent of the per-mesh geometric LOD selection, not an exact projected-motion error bound. Explicit updateHz still overrides it. Attachments use the previous policy and are not deferred. Standalone animators retain the previous three-tier behavior. Preview GLB crowds now use automatic rates; existing A/B benchmarks keep fixed rates to isolate their measured feature. Entity transforms, fixed-step physics and gameplay scripts are not gated by animation visibility. Root motion authored into an animation is not a replacement for gameplay movement: gameplay root transforms must be advanced independently. A queried pose is resolved on demand at the selected sample time.

Animation wall culling: with both frustum and occlusion culling enabled, use at most eight eligible built-in opaque box occluders (render.occluder=true), verified at mesh creation. From the current camera, construct conservative side planes through one box face and a depth plane; require the full animated bounding sphere to be behind the face and inside all sides, with a pixel/numeric margin. Use current world transforms and near/far clipping; rotated/sheared boxes, arbitrary geometry, masked/blended materials and unknown bounds fail open. No inference from physics collider bounds. The existing clip-wide conservative envelope and current morph weights are used before requesting the CPU pose; when that is not possible, the current pose sphere may still skip GPU deformation. Any applicable shadow view retains the mesh. The actual GPU Hi-Z continues handling general scene occlusion after skinning. No new GPU buffers/shaders/readbacks or previous-frame visibility dependency for this feature. CPU cone checks are bounded, not a general-purpose CPU occlusion system. Future reflection passes must be included in visibility requirements. Profiler: skinWallRejected counts early mesh rejects that involve box occlusion; skinWallOccluders counts eligible cones. `renderer.skinning.boxOcclusionEnabled=false` is a diagnostic override.

Character: **Auditar movimiento oculto y LOD temporal** simulates 20 fixed movement steps behind a wall, turns/moves the camera, verifies current pose through GPU readback and then turns away and back again. Includes CPU temporal-rate test (60 vs 5 pose changes, 60 fixed steps, 6 m movement). **Auditar LOD animado GPU** now tests all four geometry levels. 296 automated tests, real GPU validation pending. Existing general Hi-Z does not skip CPU pose evaluation for arbitrary GLB walls.

### 0.3.12 — Deferred CPU animation visibility

The gameplay loop automatically defers pose sampling for render-only compact GLB instances with an animated skeletal clip and no active bone attachments, when both frustum and animation culling are enabled. The clock, clip looping, seek and distance-dependent sample rate still advance during `animation.update()`. The current render pass requests the pose only if needed, and the existing frame phase cache still shares equal poses. Public `animation.getPose()` resolves a deferred pose (complete matrices) on demand. Explicit attachments, noncompact instances and unsupported conditions use the normal eager path. No change to the public GLB loading API, GPU shaders, physics or morph weights.

An origin-centered all-clip envelope is compiled lazily and shared per clip; translation and scale component bounds include STEP/LINEAR keys and cubic Bezier control points of Hermite curves. Unit rotations preserve length, hierarchy bounds accumulate parent translation and scale, and affine inverse bind bounds are included. Each skin asset caches a conservative offset and scale for its positively weighted joints. Current full morph displacement and world scale are added before testing the current camera and all applicable current shadow frusta. The early path only tries rejection when all render-user origins are outside the camera. A mesh with any potentially visible or shadow-relevant use resolves the pose normally; unknown/nonfinite bounds fail open. Large root motion may produce a loose envelope, reducing savings rather than incorrectly discarding an actor. No GPU readback, new shader or new GPU allocation. Additional CPU cache: two Float64 arrays per compiled clip (16 bytes per skeleton node) plus two scalars per skin asset/clip, temporary import-like envelope computation on first use and pending records for deferred actors. Not a complete CPU animation culling system for future reflections or occlusion; morph weight sampling, time advances and per-mesh frustum checks still occur. Noncompact and standalone animators keep eager evaluation. Runtime performance with all actors visible may incur overhead; measure combined update+submit, not update in isolation.

`animation.cpuCullingEnabled=false` is an optional diagnostic switch; `loadGLB()` remains unchanged. Profiler reports `deferredActors`, `deferredResolved`, `deferredUnevaluated`, `deferredMs` and `skinCPUEarlyRejected`. `stepMs` is the update phase only; `deferredMs` is already included in renderer submit time when poses are demanded during rendering. Pose bytes count sampled poses in the current update, not the full JS heap. The manual `animation.update(dt,camera)` used by existing diagnostics remains eager unless the internal third-argument flag is supplied.

Character: **Auditar descarte animado CPU** compares 100 moving synthetic actors in four phases, 25 visible, GPU culling enabled in both arms, 16 measured frames and GPU readback on reentry. **Comparar multitud GLB descarte CPU** compares the same imported crowd with 75% placed outside the view, four warmup frames, 16 measured frames and equal visible geometry. CPU counters include other live animators; `updatePlusSubmitP50Ms` measures the per-frame sum without double counting deferred evaluation. 289 automated tests, including four-to-one phase evaluation, shadow-only and multiple render users, root motion reentry, cubic bounds, attachments and public pose queries. Browser/GPU audit pending.

### 0.3.11 — Exact skeletal LOD (first stage)

All skeletal clips now compile the list of dynamically affected joints once: unanimated branches with no animated ancestor reuse the cached bind model and palette matrices, including explicitly authored inverse binds. The extra shared bind cache is 128 bytes per joint plus a 2-byte entry for each dynamically affected joint per clip. This avoids redundant matrix calculations without approximating any animated joint.

Compact GLB instances (`model.instantiate({compact:true})`, already used by crowd previews) automatically share an exact joint dependency plan compiled from positive normalized skin weights in every primitive and existing LOD, retaining all ancestors. At the existing far animation distance, only that dependency closure is sampled for rendering. Missing metadata, complete dependency closures, near actors, and bone attachments fall back to full sampling. Adding a skin mesh invalidates the plan. Public `animation.getPose()` still returns all bone matrices, evaluated lazily if necessary; internal renderer uses `getRenderPose()`. Bounds use the weighted joints, including those of each selected LOD. No changes to skinning shaders, bone indices, GPU palette sizes or source geometry. `animation.skeletalLODEnabled=false` is a diagnostic switch for the compact subset only, not the exact static-branch cache. Separate full and compact pose identities may split sharing between near and far actors. This is exact dependency pruning, not approximate bone collapse or retargeting; models with all bones weighted or ancestral may not benefit from the compact subset. The actor's animation clock, existing update frequency, morphs and physics are unchanged.

Character: **Auditar LOD esquelético CPU** compares 100 actors, four phases, 64 joints (56 dynamically affected, 16 required), 120 measured frames, exact CPU vertex equivalence, public pose and resource release. **Auditar LOD esquelético GPU** validates near/far outputs against the complete CPU pose. **Comparar multitud GLB LOD esquelético** reuses the moving crowd A/B benchmark with only skeletal subset toggled and reports medians for CPU animation, bones and tracks evaluated, GPU times and slots. Static cache remains active in both arms; the benchmark includes other live animators in global CPU counters. 282 automated tests; GPU verification pending.

### 0.3.10 — Intelligent Morph LOD

Imported shared-pose meshes automatically select full morph deformation or the existing plain skinning kernel, independently of geometric LOD. The internal screen-space heuristic requires both a small projected bounding sphere and a small estimated positional displacement. Performance/balanced/quality presets use internal thresholds, with 20% hysteresis for recovery. No parameters are required in `loadGLB`. The heuristic is not a perceptual error guarantee, especially for normal-only deltas and silhouettes. Full morphs are preserved for manual weights, render LOD opt-outs, private skin meshes, shadow casters when shadows are enabled, manual LOD mode, missing visibility data and large projected changes. Bounds for early culling still use the full authored current morph state. `renderer.skinning.morphLODEnabled=false` is an advanced diagnostic override.

Suppressed morphs use a lazily created plain skinning bind group referencing the existing source, palette and output buffers; no new shader or vertex buffer is needed. Different facial states can share a slot only if they are both suppressed and share the exact skeletal pose, asset and geometric LOD. Manual and original weights remain intact, and the latest animated weights return when full detail is needed. No CPU morph track sampling or asset residency is skipped yet. `skinMorphLODMeshes` reports active logical meshes in this mode; `skinMorphLODDispatches` and `skinMorphLODSkippedEntries` count actual plain-skinning dispatches replacing morph work and avoided sparse contributions for those dispatches (not measured GPU time). Morph weight buffers and original delta assets remain resident.

Character: **Auditar Morph LOD GPU** compares two meshes with distinct signed animated weights, verifies plain-skinning output and restoration after advancing the clip, and checks resource release. **Comparar multitud GLB Morph LOD GPU** compares fresh instances at the same far camera and fixed animation steps (four warmup, 16 measured frames), with serialized submissions, matched timestamp samples, GPU Skinning pass medians, CPU submission medians, logical morph suppression and slot counts. Previous exact-reference audits temporarily disable the approximation; the geometry-only LOD benchmark disables it to isolate geometry. All GPU diagnostics still require the user's browser. No measured speedup is claimed yet.

### 0.3.9 — Conservative animation visibility

Default early animation visibility checks the current camera and every registered shadow frustum before skinning slot grouping. Bounds use the current skeleton palette, morph weights and conservative world scale. A logical mesh remains active if any render use can be visible in any applicable pass. Shadow-only casters remain eligible; blend materials use the existing no-shadow policy. The main GPU frustum/Hi-Z path stays unchanged for the retained batches. Camera/light registration is computed before skinning; shadow cache preparation remains after batch and instance updates. No new shader or user-supplied bounds. The advanced diagnostic `renderer.skinning.cullingEnabled=false` bypasses early culling, as does disabling main culling. Existing offscreen readback diagnostics temporarily bypass it.

Hidden shared outputs are released when their last visible user disappears; private output buffers remain allocated but do not dispatch. On return the current animation pose and morph state are used. World-scale bounds are cached by transform version and reused for LOD selection. `skinCulledMeshes`, `skinShadowOnlyMeshes` and `skinCulledBaseVertices` report logical meshes, not a direct count of saved dispatches. Registered GPU geometry counts now exclude early-culled skin meshes. CPU animation sampling continues, since the bounds depend on the current pose. No Hi-Z-based skin culling, animation clock suspension, reflection visibility or full CPU animation culling yet. Repeated visibility transitions can still cause batch/slot allocations; no claim of net performance improvement without GPU measurements.

Character: **Auditar descarte animado GPU** compares a fixed 100-instance fixture, four independent phase groups, 75 outside the main frustum, and verifies reentry after advancing animation. Shadow-only retention, multi-render use and scaling are covered by simulated-device tests. The imported-crowd LOD comparison also collects up to eight matching GPU timestamp samples per case (null if not supported/available). GPU timings are for the whole frozen-pose scene, not gameplay or an isolated skinning pass. Browser GPU execution is pending.

### 0.3.8 — Global resource policy and simple quality API

```js
const engine = await Engine.create(canvas); // auto by default
const model = await engine.loadGLB('character.glb');
const npc = model.instantiate({compact:true});
engine.setQuality('performance'); // optional: auto, performance, balanced, realistic, manual
console.log(engine.audit().resourcePolicy);
```

Automatic LOD generation is now enabled for eligible imported static and shared-pose animated geometry by default. `autoLOD:false` disables both unless explicitly overridden with `animatedLOD:true`. Existing advanced options remain compatible; `skinLODOptions.maxBytes` can only further restrict the automatic global budget. Low-level `createMesh` remains explicit about generating LOD. No extra shader or new per-frame memory scans.

`ResourcePolicy` shares a global admission budget between automatic static and animated LOD source GPU buffers, including concurrent jobs. It reserves before worker submission, checks tracked GPU pressure before uploading, commits actual aligned bytes, and closes reservations on success, failure or cancellation. The resource registry returns capacity when buffers are released. Required original assets take priority; budget exhaustion skips optional levels, preserving LOD0. Instantiation shares these allocations. Existing resident levels are not forcibly evicted when switching to a smaller budget; new optional work is refused until capacity becomes available. Manual low-level LOD assets, transient worker memory, skin output buffers, textures and other GPU allocations are not part of the LOD source sub-budget; tracked allocations still contribute to its global admission threshold.

Device tiers use the coarse `navigator.deviceMemory` hint when present, otherwise the medium tier. This is not measured VRAM or available memory. Initial auto targets (MiB): small = tracked 96, textures 36, LOD 12; medium = 256, 96, 32; large = 512, 192, 64. Profiles change targets and reuse the existing texture budget, automatic LOD thresholds and animation presets. Auto enables the existing feedback controller (30 FPS target for small tier, 60 otherwise), with temporary lower animation sampling at severe adaptive levels. This is an adaptive target, not a change to physics or the application's frame-rate setting. Fixed profiles leave feedback off; manual preserves the previous resource plan and authored settings. Existing per-effect controls remain advanced overrides. Texture mip downscaling uses the existing manager; increasing a budget does not automatically restore mips. Infeasible texture budgets are reported rather than silently claiming success.

**Limits:** tracked memory is an estimate and the global tracked target is an admission threshold for optional LOD, not a hard cap on all GPU/RAM. No automatic LRU eviction, global pressure-driven texture streaming, or per-device hardware benchmarks yet. Physics, shadows, effects and other managers retain their existing policies; adaptive rendering continues to adjust its supported settings in auto mode. Animation culling remains next on the roadmap. The new demo profile control and **Auditar recursos globales CPU** report tier, target, actual resident/pending LOD bytes, texture cap and actual residency, and quality state. Demo settings use a new session key to avoid old manual controls overriding the new default. GPU/browser validation pending.

### 0.3.7 — Animated geometry LOD (historical; API and budget superseded by 0.3.8)

The existing LOD worker generates up to three optional skinned geometry levels (default targets 50% and 20% of original triangles). It reuses vertex clustering, partitions by dominant joint, and selects original representative vertices instead of averaging skin influences. UVs, normals, four bone influences and sparse position/normal morph deltas of retained vertices are exact. Topology and silhouette are approximate; there is no animation-space error bound or automatic retargeting. Small/unsimplifiable meshes retain LOD0. The generation budget defaults to 16 MiB of additional GPU source buffers per imported model; all generated levels are shared across clones. Runtime only allocates deformation slots for levels in use. Opt-in at import; the Character demo enables it. No new shader or per-frame vertex transfers.

```js
const model = await engine.loadGLB('character.glb', {
    animatedLOD: true, skinLODOptions: {ratios:[.5,.2], maxBytes:16*1024*1024}
});
engine.renderer.skinning.lodEnabled = true;
```

LOD selection is CPU-side, before exact pose grouping, using conservative projected animated bounds and 10% hysteresis. Existing LOD quality presets/manual pixel thresholds and adaptive resolution apply. `render.lod:false` forces LOD0; independent non-shared skin outputs remain LOD0. Shadow passes use the same chosen geometry, retaining independent visibility; no animation culling or separate shadow LOD yet. Different primitives may select different levels, and transparent batches remain sorted individually. Runtime disabling selects LOD0 but does not free generated shared source levels until the final model owner is destroyed. The worker runs at import; generating LODs increases import time and source memory. The `skinLODLevels`/`skinLODSelectedTriangles` counters describe logical shared meshes before GPU culling, while `measureGeometry()` counts selected submitted geometry. `registeredTriangles` there now reflects the selected level, not original triangles; use `skinLODBaseTriangles` for original eligible geometry.

Character: **Auditar LOD animado GPU** tests generated LODs against retained LOD0 vertices, switches detail by distance and verifies indirect GPU counts. **Comparar multitud GLB LOD GPU** compares the loaded character with LOD off/on at the same frozen crowd pose and camera, both at the initial distance and 4× farther; reports selected and GPU submitted triangles, batches, shared buffer bytes, extra source bytes and CPU submit P50/P95 (not frame time or GPU time). `GLB import JSON` includes triangle counts per generated level. In synthetic CPU fixture 2048→1152→312 triangles, 1089→625→182 vertices, zero retained-vertex reference error. GPU audit pending user browser validation.

### 0.3.6 — Imported GLB instances

`model.instantiate()` creates an independent entity hierarchy, animator and per-node morph state from an immutable import blueprint. Geometry, indices, materials/textures, skeletons, clips, sparse morph deltas and compatible deformed slots are reused; no reparsing, fetch, or upload of source assets. GLB imports default to `sharePose:true` (use `sharePose:false` on load or instantiate for independent GPU outputs). Low-level `createMesh` keeps its previous opt-in default. Instance creation looks up logical meshes per actor rather than scanning all skin meshes.

```js
const original = await engine.loadGLB('character.glb');
const npc = original.instantiate({name:'NPC', compact:true});
npc.root.transform.setPosition(2, 0, 0);
npc.playAnimation(0, {seek:0.25});
original.destroy(); // NPC still owns the shared resources
npc.destroy(); // last owner releases meshes/materials/skin assets
```

Instances start with authored transforms, initial clip and morph defaults, not a live copy of the source's current playback or custom components. `compact:true` omits imported nodes that have no rendering/animator role or required descendants; rig matrices are still evaluated by AnimationSystem. `castShadows:false` is optional. Materials are shared (edits affect all instances). Use `model.destroy()` for lifetime tracking rather than only destroying its root. Textures remain in the renderer cache as before; repeated independent imports do not deduplicate all source assets. Alpha-blended materials remain separately sorted. No geometry LOD for skinned meshes, approximate phase clustering, or arbitrary GLB extensions added. Off-camera skinning still runs for active renders.

Character: import a GLB, choose 10/50/100 and click **Multitud del GLB cargado**. Preview uses four phases, fixed 30 Hz animation sampling, no individual physics/shadows, and prints `GLB crowd preview JSON` (logical batches and buffer sizes, not a frame-time benchmark). **Auditar instancias GLB GPU** uses the morph robot to check shared and independent output, facial isolation, merging, original destruction before clones, and last-owner resource release. 259 automated CPU/simulated-device tests pass; new browser GPU audit not yet executed here. The user GPU logs for 0.3.5 validated both morph deformation and robot instancing at 100/500/1000.

### 0.3.5 — Animated GPU Instancing (exact pose sharing)

The existing compute skinning and morph pipelines now support opt-in shared deformation outputs. Logical meshes have independent actors, transforms and morph states. Before batch construction, the manager groups active rendered meshes by **the same skin asset, shared CPU pose identity and exact Float32 morph weight vector**. Each group owns a single vertex buffer, joint palette and optional morph-weight buffer. A stable group reuses its slot as animation advances; split/merge, actor removal and disabled render components release unused outputs. Material and shadow policy remain independent batch keys; alpha-blended objects stay individually sorted. Bounds and shadow invalidation use the actual deformed slot. No changes to WGSL. This is exact reuse, not approximate pose clustering.

```js
const mesh = engine.renderer.skinning.createMesh(asset, actor, morphStateOrNull, {sharePose: true});
actor.addComponent('render', {mesh, material});
```

Use the same `asset` for all compatible characters. `actor` must have an animator using its skeleton. A shared logical mesh has no allocated output before its first active render; use `readMesh` after rendering for diagnostics. Default behavior remains independent to preserve compatibility. This version does **not** clone an imported GLB hierarchy or deduplicate assets across repeated file imports. Exact sharing works for arbitrary compatible skin and morph assets through this API. Automatic crowd phase bucketing, independent imported-model instantiation, geometric LOD for skinned meshes and visibility-aware skin dispatch are future work. Grouping can rebuild batches when membership changes and scans active render components only while opt-in handles exist. CPU pose identity depends on AnimationSystem cache; distinct pose objects are not merged merely because their matrices coincide. Large crowds with unique poses or expressions can still need one output per actor.

Character adds a selectable synthetic crowd (100, 500, 1000 robots; four phase cohorts; fixed 30 Hz animation sampling; no per-robot physics or shadows). Preview uses an isolated camera; `Auditar instancing animado GPU` tests actual indirect visibility and GPU readback against CPU for four representative poses, unchanged dispatches, stable slots, different facial weights and cleanup. Other audits close the preview first. Six additional Node tests verify grouping with 100/500/1000 actors, renderer batch construction, split/merge, shadow policy via material keys, transparency, and resource release using a simulated device. Real GPU validation pending. The 0.3.4 Avaturn console confirmed 187 morph targets and six channels imported, but did not contain the dedicated morph readback audit.

### 0.3.4 — Native GPU Morph Targets

GLB 2.0 imports POSITION and NORMAL morph deltas (including sparse accessors), mesh/node default weights, optional `extras.targetNames`, and weight channels with LINEAR, STEP and CUBICSPLINE interpolation. Facial-only clips are retained. Morph-only rigid meshes use an identity skeleton and the same compute deformation route, while skeletal meshes combine morphs before skinning. The shared vertex-major sparse buffer removes exact zero deltas; individual nodes retain independent weights. No hardcoded avatar naming or target semantics. Up to 1024 targets per primitive, constrained by GPU buffer limits. The sparse representation may be larger than dense for very dense targets; temporary decoded arrays are used during import. Meshes without morphs still use the original compute pipeline. No extra deformation pass; unchanged weights and poses skip dispatch, facial-only clips do not re-evaluate the unchanged skeleton. Existing depth and shadow passes consume the deformed buffer; bounds include signed morph displacement. Morph tangents are not imported (the material path derives tangents); rigid TRS animation outside the rig, additional skin influences, Draco/Meshopt, separate AO, unsupported required extensions and other previously documented restrictions remain. This is not full glTF conformance.

```js
const model = await engine.loadGLB('character.glb');
console.log(model.morphs); // [{node, name, targets: [...]}]
const m = model.morphs[0];
if (m) {
  const weights = model.getMorphWeights(m.node);
  const i = m.targets.indexOf('jawOpen');
  if (i >= 0) { weights[i] = 0.8; model.setMorphWeights(m.node, weights); }
  // Restore animated/default weights:
  model.resetMorphWeights(m.node);
}
```

`setMorphWeights` overrides the entire node's animated vector until reset. Demo selectors expose each imported target; controls operate on the selected node. The standalone morph robot fixture contains two sparse targets, default weights and skeletal+facial and facial-only clips. `Auditar Morph GPU` compares GPU readback against an independent known reference at animated, facial-only, manual and reset weights, verifies dispatch caching and release. CPU tests cover the fixture, 187-target indices, interpolation, bounds, identity-skin morphs, simulated GPU resource management and regression cases. Actual Avaturn file not supplied and real GPU audit remains pending. The existing CPU tests and JavaScript syntax checks pass.

### 0.3.3 — GLB compatibility hotfix

Imported avatars no longer fail solely because they contain morph targets, weight animation channels or TRS animation channels outside the skeletal rig. By default the importer uses the unmodified base geometry, preserves supported skeletal clips and original clip duration, and reports skipped features in `model.warnings` and `model.compatibility`. Morph weights (including initial weights) are not evaluated; animated rigid attachments remain in their base pose. Clips with no supported skeletal channels are omitted. To reject these unsupported features instead, use `engine.loadGLB(input, {strict:true})`.

Native sparse accessors now support dense or implicit-zero bases and validated sparse index/value ranges, including normalized integer values. The importer limits individual decoded accessors to 16,777,216 scalar values. Other unsupported features, invalid supported animation data, and unsupported required extensions still cause errors. Demo import logging includes the filename and compatibility counters. The previously failing channel-selection path is covered by synthetic mixed GLB regression tests; the actual Avaturn GLB has not been supplied or tested. Facial morph deformation, additional skin influences, Draco/Meshopt and non-skeletal animation remain pending. No new WGSL or dependencies.

### 0.3.2 — Animated GLB import

Native import of self-contained GLB 2.0 with skinning and skeletal TRS animation. Reuses the existing material/texture, AnimationSystem and Compute Skinning paths. A skin builds a parent-before-child rig including non-joint ancestors in the active scene; JOINTS_0 indices are remapped to this rig. Explicit Float32 MAT4 inverse binds are preserved (identity when omitted, per glTF). Skin output is in imported scene-root coordinates: the skinned mesh node transform is not applied a second time. Supports normalized unsigned byte/short weights or Float32, four influences; LINEAR, STEP and CUBICSPLINE interpolation. Static GLBs continue to use automatic LOD/impostors; skinned meshes do not. Multiple primitive meshes share their source material and skin rig within the import.

```js
const model = await engine.loadGLB('examples/assets/animated-robot.glb');
console.log(model.animations); // [{name:'Idle',duration:2}, ...]
model.playAnimation(1, {loop:true,speed:1});
model.root.transform.setPosition(0,0,0);
// Explicitly dispose when no external render references use imported assets:
model.destroy();
```

The demo includes `Cargar robot GLB`, clip selector, `Quitar GLB` and `Auditar GLB animado GPU`. The original generated sample has 168 vertices, 84 triangles, seven skin joints plus one ancestor, two clips, reversed joint order, nontrivial inverse binds and quantized normalized weights; source generator `node tools/make-animated-glb.js`. The GPU audit imports the sample, compares rest and animated readback with a separately built native robot reference, verifies unchanged dispatch count and release of skin assets/meshes. CPU regression tests cover five poses, interpolation, malformed influences, replay and disposal. Browser GPU audit pending.

Limits: 256 rig nodes including ancestors, TRS-only joint/ancestor nodes, no morph targets, sparse accessors, Draco/Meshopt or non-skeletal/rigid-node animation; no standalone external .gltf files. Unsupported animation channels reject the import rather than silently freezing. Existing material limitations remain. `destroy()` releases owned mesh, skin and material resources, but deduplicated textures remain in the renderer cache (shared texture lifecycle is not yet reference counted). The sample uses no textures. No GPU crowd instancing or per-actor skin output sharing yet; no new WGSL/dependencies.

### 0.3.1 — Compute GPU Skinning

Native WebGPU compute deformation with four normalized influences per vertex (packed 8-bit joint indices plus Float32 weights, 20 bytes/vertex). Source geometry and indices are shared; each actor has its own output vertex buffer (32 bytes/vertex) and palette (64 bytes/bone). The existing PBR, masked depth and shadow pipelines consume the same GPU output, with no normal-frame GPU readback. Unchanged pose identity skips the upload and dispatch; scenes without skins allocate no skin buffers. An additional compute pass is used only when a pose changes. Conservative mesh bounds are updated using the bone matrices and shadow cache is invalidated on deformation. Skinned meshes are not static Hi-Z occluders and are excluded from automatic static LOD/impostors. The pass currently deforms changed meshes even if offscreen, since shadows may need them.

```js
entity.addComponent('animator',{skeleton,clip,loop:true});
const skin = engine.renderer.skinning;
const asset = skin.createAsset(geometry,joints,weights,skeleton);
const mesh = skin.createMesh(asset,entity);
entity.addComponent('render',{mesh,material});
// Geometry: interleaved Float32 position xyz, normal xyz, UV xy;
// Uint16/Uint32 triangle indices. Four joint IDs and four weights per vertex.
// Explicitly release after removing all render references:
entity.destroy();
skin.releaseMesh(mesh); // also pruned on next render if actor destroyed
skin.releaseAsset(asset); // succeeds only when no meshes reference it
```

Use an identity-local render transform on the animator entity, or reuse its deformed mesh deliberately for the same pose in another entity. Distinct animators currently have separate output/palette allocations; no animated crowd instancing yet. Character demo robot now uses one 168-vertex mesh with blended shoulder/hip edge weights; physics capsule and joint lab unchanged. `Auditar GPU Skinning` runs a three-vertex, two-bone fixture with translation, rotation, scale and mixed weights, reads back GPU vertices and compares all channels against a CPU oracle (1e-5 absolute tolerance); verifies zero dispatches in an unchanged render. The GPU profiler records the compute pass if timestamps are available. Automated Node tests validate CPU math and mocked resource/dispatch management, not real shader execution. Browser WebGPU audit remains to be run. glTF animated loading, shared GPU pose outputs, blending and crowd optimization remain future work.

### 0.3.0 — Skeleton and animation runtime (CPU foundation)

Native shared skeleton/clip assets, parent-before-child hierarchy (1–256 bones), local TRS rest pose, calculated inverse bind matrices, binary-search linear key interpolation and shortest-arc quaternion slerp. `samplePose` returns packed model-space bone matrices and skinning palette (`model * inverseBind`), 16 Float32 values per bone per array. These arrays must be treated as read-only by callers. Data is not uploaded to GPU yet.

```js
import {createSkeleton,createAnimationClip} from './src/engine.js';
const skeleton=createSkeleton([{name:'root'},{name:'arm',parent:0,translation:[0,1,0]}]);
const clip=createAnimationClip(skeleton,{name:'Wave',duration:1,tracks:[
  {joint:'arm',path:'rotation',times:[0,0.5,1],values:[0,0,0,1, 0,0,.70710678,.70710678, 0,0,0,1]}
]});
entity.addComponent('animator',{skeleton,clip,loop:true,speed:1});
// After animation.update, get read-only matrices:
const pose=engine.animation.getPose(entity);
```

`animator` accepts `playing:false`, `seek` (changing this value resets phase), `loop:false`, negative `speed`, optional `updateHz`, and optional `preset`. Missing tracks retain rest TRS; switching clips resets phase (no blend yet). `attachments` is an array indexed by bone, containing optional direct-child entities that receive model-space matrices. A visual child of each attachment can define its own offset and scale. Do not attach rigidbodies/colliders to these animated visual attachments. The Character demo replaces the capsule visual with a rigid articulated seven-bone robot; its actual capsule character collider is unchanged. Walk/idle selection is input-driven, not root motion; J/K/L/H joints remain.

By default `engine.animation.preset` is balanced (60/20/10 pose samples per second at distances <15 m, 15–45 m, >=45 m). Performance: 30/15/5; realistic: 60/30/15. `nearDistance`, `farDistance` and `updateHz` are configurable. Playback phase advances with elapsed rendered time, sampling is quantized, not interpolated between reduced-rate samples. Actual rate is bounded by render FPS. This is visual only, not a physics or gameplay clock. Disabled animators pause and retain their last state for reuse; destroyed components can be collected. The per-frame cache shares identical asset/phase poses across animators; unchanged samples reuse the previous pose. Per-actor iteration, world transforms and rigid attachments still cost CPU. No pose sharing for different asset/phase pairs. Profiler counts active unique pose/asset typed-array payload, not heap/GC or GPU allocation. `Auditar animación CPU` tests 256 synchronized animators without render attachments; it is not a 256-character rendering benchmark.

No skin vertex deformation, glTF skin/animation import, animation blending, root motion, IK or animated impostors in this release. GPU skinning will consume the palette in a subsequent release. No new WGSL or dependency changes; browser visual validation remains pending.

### 0.2.11 — Limited hinge joints

Native `hinge` is a one-axis point constraint with optional angular stops. The owner must be an opted-in dynamic sphere, connected to a stationary root-level anchor (not another dynamic body). The local metre offsets `anchor` / `connectedAnchor` use the same convention as ball joints. `axis` and `connectedAxis` default to `[0,0,1]` / owner axis, and `referenceAxis` / `connectedReferenceAxis` optionally set the zero-angle tangents. Directions are normalized. Angles are radians in [-π,π], non-wrapping interval, default unrestricted.

```js
body.addComponent('joint',{type:'hinge',connected:pivot,anchor:[-1,0,0],axis:[0,0,1],minAngle:-.6,maxAngle:.6});
```

Reuses ball point constraints, angular sphere integration and swept static corrections. Angular projection compensates the centre translation and anchor velocity for a fixed support. Six iterations by default. No motor, dynamic-to-dynamic hinge, angular contact torque, multi-turn limits or ragdoll support yet. Very large steps, blocked corrections and incompatible contacts can produce constraint error. Stats: `hingeJoints`, `hingeAxisError`, `hingeLimitError` (radians). Character lab yellow hinge responds to H; existing J/K/L remain. `Auditar bisagras CPU` executes a 240-tick isolated test. No graphics changes; visual integration still requires browser testing.

### 0.2.10 — Local anchor joints and springs

- `ball`: keeps two anchor points coincident while allowing free relative rotation. `anchor` and `connectedAnchor` are local rotation-relative offsets in metres (default `[0,0,0]`, independent of render scale). Root-level TRS entities only. Noncentral dynamic anchors require an opted-in angular sphere; static anchors can have arbitrary rotation. Central anchors work on existing solid dynamic shapes. One joint per owner remains the limit.
- `spring`: damped distance spring with `length` (rest length, metres), `stiffness` (N/m, default 30), `damping` (N·s/m, default 5), and the same optional local anchors. Uses a backward-Euler impulse once per tick, not a hard position projection. Gravity can cause a persistent extension. `springMaxDeviation` reports absolute deviation from rest length, separately from the hard-joint error.
- Ball constraints use inverse mass and solid sphere inverse inertia, bounded positional corrections through the existing static/streaming sweeps and iterative anchor-velocity impulses. `applyImpulseAtPoint(entity, impulse, worldPoint)` adds linear and angular momentum to an opted-in dynamic sphere. Units: impulse N·s, point metres, angular velocity rad/s.

```js
body.addComponent('rigidbody', {type:'dynamic',mass:2,angular:true});
body.addComponent('joint', {type:'ball',connected:pivot,anchor:[-.5,0,0]});
// body must also have a solid sphere collider.
engine.physics.applyImpulseAtPoint(body,[0,0,1],[1,2,3]);
// Another entity can use a spring:
other.addComponent('joint',{type:'spring',connected:pivot,length:1.5,stiffness:50,damping:12});
```

Character scene includes a green ball joint (K to apply an off-centre impulse) and a violet spring (L to pull downward), in addition to the previous pendulum (J) and rope. Links are straight visual indicators. `Auditar anclajes y resortes CPU` runs a controlled isolated 360-tick test. The new profiler counters distinguish ball joints and springs. No new graphics resources beyond demo instances sharing existing meshes/materials.

Limitations: no hinge, fixed or angular limits, no angular contacts or inertia tensors for boxes/convex shapes. Static anchors are assumed stationary during a tick; movement of an anchor does not contribute an explicit velocity term. Existing distance/rope types remain centre-based. Position constraints are solved after dynamic contacts; dense chains, arbitrary ragdolls and inter-body CCD are not yet validated. No WASM backend integrated. No browser GPU validation in this release.

### 0.2.9 — Joints and angular motion

`entity.addComponent('joint', {type: 'distance', connected: anchor, length: 2})` joins the centres of a dynamic solid collider and a static root-level anchor or another supported dynamic solid collider. `rope` is a maximum-distance-only constraint. One joint component per owner; no local anchors, angular hinges, spring, contact manifold coupling or breakable joints yet. Corrections are bounded and respect static sweeps and streaming; incompatible constraints may retain error, reported by the profiler. Dynamic contacts are solved before joints, so dense articulated assemblies are not production-ready.

For an opted-in dynamic sphere, set `angular: true` on its rigidbody; `angularDamping` defaults to 0.05. Call `engine.physics.applyTorque(entity, [x,y,z])` once per fixed tick for continuous torque (consumed on next simulated tick), or `applyAngularImpulse` for instantaneous angular momentum. `angularVelocity` is world-space rad/s. Collision-generated spin is not implemented. Root-level transforms only.

Character scene: orange pendulum, blue rope (straight distance indicator), J to nudge pendulum; use WASD and Space as before. `Auditar articulaciones CPU` runs isolated numerical tests in all scenes.

### 0.2.8 — Oriented boxes and authored convex colliders

`obb` es un collider estático explícito: conserva rotación y escala no uniforme sin shear. Usa un AABB conservador únicamente para broadphase; raycasts por slabs locales, cápsula vertical por distancia segmento-caja y barridos de AABB por SAT continuo. Las esferas dinámicas usan barrido redondeado contra OBB. Los triggers OBB estáticos prueban la forma real. El tipo `box` anterior y las piezas compound conservan su comportamiento AABB. No hay rotación física de cuerpos dinámicos.

```js
ramp.transform.setRotation(0, 0, Math.PI / 12);
ramp.addComponent('collider', {type:'obb',halfExtents:[5,.25,2]});
```

`convex` admite un sólido convexo estático preparado a partir de una triangulación cerrada de 4–64 vértices y 4–124 caras. No genera un hull a partir de puntos ni admite una malla cóncava. Se validan caras, planos de soporte, aristas y topología; se comparte el asset BVH y sus planos entre instancias trasladadas. El raycast usa clipping de planos (origen interior: distancia 0); sphere/capsule casts exteriores y AABB sweeps reutilizan las consultas de malla; la recuperación interior de cápsula se aproxima mediante un plano separador. No soporta triggers convexos, transformaciones distintas de traslación, streaming específico de estos tipos ni contactos dinámicos convex-convex. Los arrays del asset cocinado deben tratarse como de solo lectura.

```js
import {cookConvex} from './src/engine.js';
const asset = cookConvex(positions, indices); // Float32Array, Uint16Array/Uint32Array
entity.addComponent('collider', {type:'convex',asset});
```

`Auditar OBB y convex CPU` valida la rampa, normales, sphere cast, 120 ticks del character sobre la pendiente, dos instancias de un sólido y raycasts dentro/fuera. Sin cambios en shaders ni dependencias. Las medidas de CPU corresponden a una escena pequeña, no a un teléfono real.

### 0.2.7 — Compound Colliders

`import {cookCompound} from './src/engine.js'`. Preparar una vez un asset inmutable y reutilizarlo en entidades estáticas o dinámicas:

```js
const asset = cookCompound([
    {type:'box', offset:[-1,0,0], halfExtents:[.4,.5,.5]},
    {type:'sphere', offset:[1,0,0], radius:.5}
]);
entity.addComponent('collider', {type:'compound',asset});
// Opcional: entity.addComponent('rigidbody', {type:'dynamic',mass:2});
```

1–32 piezas por asset; cajas AABB y esferas; offsets locales. El asset se valida y congela, comparte descriptores y no requiere entidades hijas. Los proxies transformados son individuales: cada pieza estática entra en la grilla; el cuerpo dinámico usa bounds agregados para broadphase y las piezas para barridos y contactos. La masa, los filtros y el trigger se definen por collider/cuerpo, no por pieza. `raycastAll` y `sphereCastAll` pueden devolver múltiples hits del mismo collider, identificados por `partIndex`; las versiones singulares devuelven el más próximo. Triggers estáticos compuestos emiten un evento por pareja de entidades, no por pieza. Las cajas rotadas se aproximan mediante AABB, las esferas escaladas mediante radio máximo; no hay rotación física. El solver dinámico lineal usa el contacto más profundo por pareja de cuerpos, no un manifold completo; no hay CCD dinámico-dinámico. Los barridos de cajas contra esferas conservan la aproximación AABB existente. No hay convex hull, streaming de assets compound ni interacción física dinámica con characters aún. No se modifican shaders ni escenas.

`Auditar colliders compuestos CPU` valida huecos, raycast, spherecast, paso de character, caída de un compound y reutilización de un asset entre 64 arcos. El contador de colliders estáticos de físicas contabiliza proxies individuales; cada instancia conserva sus propios datos de posición e índice. Los tiempos de auditoría no garantizan rendimiento móvil.

### 0.2.6 — Contactos dinámicos y auditoría de luces estable

Solver CPU propio inicial de impulsos lineales, cajas AABB y esferas, con masa (`mass`, 1 por defecto), restitución (`restitution`, 0), fricción entre cuerpos (`friction`, .5) y filtros layer/mask. Los contactos se generan después de barrer los cuerpos contra el mundo estático. Grilla dinámica separada, pares únicos, seis iteraciones por defecto (`engine.physics.solver.iterations`, limitado a 1–12), desactivable (`engine.physics.solver.enabled=false`). No se crean pares si hay menos de dos sólidos dinámicos. Se corrige penetración con límite y comprobación de colisión estática y de streaming; los actores bloqueados por streaming no se desplazan por el solver. Un impacto puede despertar un cuerpo dormido. No se mantiene historial de contactos ni se implementa sleeping por islas. No hay rotación/inercia, CCD entre dinámicos, interacción con character/kinematic, triggers dinámico-dinámico, fricción con terreno ni OBB; la fase estática conserva los barridos anteriores (AABB también para esfera dinámica). No es todavía un sustituto completo de Rapier/Jolt. No se introducen dependencias.

`Auditar solver dinámico CPU` ejecuta un choque elástico entre esferas y ocho pilas de tres cajas, mide P50/P95 de 240 ticks tras calentamiento y cuenta candidatos y contactos. Los tiempos de esta prueba no acreditan rendimiento móvil. El profiler registra candidatos y contactos dinámicos. El solver opera independientemente de visibilidad gráfica.

La auditoría de iluminación crea una escena controlada a Y=10000 y además compara la escena actual. Pausa la simulación, desactiva temporalmente LOD (también detiene cocción de impostores) y sombras, y calienta cada configuración; compara dos capturas directas antes de comparar con clustering. Mantiene la tolerancia anterior de 1 código Float16 y registra la primera diferencia, estabilidad, overflow y si el clustering está activo. No cambia el algoritmo de clustering y no confirma por sí sola que la discrepancia anterior esté solucionada; validar en GPU. Las opciones originales se restauran. No se modifica la niebla ni el material de montaña.

### 0.2.5 — Niebla nativa, detalle de terreno y consultas físicas

Niebla en las tres escenas, con `enabled`, `mode` (`global`, `distance`, `dense`), `preset`, `intensity` 0–1. `import {fogPreset} from './src/engine.js'`; `Object.assign(engine.renderer.fog,fogPreset('distance','balanced'),{enabled:true,intensity:1})`. Presets son ajustes visuales, no distintos niveles de muestreo. Modo global exponencial, modo denso exp² (inspiración Silent Hill, no volumetría), modo distancia smoothstep entre fracciones `start/end` del far clip; con intensidad 1 y fin <=1 funde la geometría lejana con el mismo HDRI que el fondo (o clearColor si cielo desactivado). Global y denso afectan también el cielo y materiales unlit. Todos se aplican sin nuevos pases ni texturas; uniform compartido cámara/sombra de 272 bytes. No hay raymarch, scattering volumétrico, sombras en niebla ni fog volumes. No garantiza ocultar un borde de mundo dentro de la distancia de inicio. Ajustar far clip según escena. Botón `Fog GPU audit JSON` compara colores HDR de planos unlit a distancias conocidas; validación navegador pendiente.

Montaña: dos mapas procedurales compartidos RGBA8 de detalle y normales (512²), mipmaps, filtrado anisotrópico existente, UV de 2 m por repetición, variación de color macro por pendiente/altura. Presets de detalle 128²/256²/512² cambian residencia física de mips; la fuente CPU de mayor resolución sigue disponible para restaurar. Generación única durante creación de escena, no por frame. Cámara inicial más baja y niebla más sutil. No son texturas fotográficas ni un material terrain triplanar completo; la calidad visual requiere validar en navegador. Se conserva la cuadrícula física y el instancing. `Mountain audit JSON` incluye resolución y bytes de los mapas y captura nueva de geometría.

Hi-Z: la prueba de geometría sintética pasa a altura Y=10000, fuera del relieve de montaña; se deshabilitan LOD/impostor de los objetos de prueba. En caso de fallo se incluyen contadores completos.

Físicas: raycast y spherecast de alcance finito reutilizan el índice espacial estático, incluyendo streaming; conservan búsqueda de colliders dinámicos y actualizan el índice antes de consultar. `physics.queryStats` distingue candidatos estáticos/dinámicos/streaming. El mantenimiento del índice sigue recorriendo colliders estáticos para detectar cambios. Se conserva la invalidación de sleeping aunque haya una consulta antes del tick. No es un solver dinámico nuevo.

### 0.2.4 — Demo multi-escena y montaña

Las solapas Ciudad, Jugador y Montaña cargan una escena independiente mediante navegación a `?scene=...`; se crea un único Engine por página. Conservan los controles seleccionados durante la sesión al cambiar de solapa. Los archivos importados no se conservan al navegar. Profiler, benchmark y controles comunes pertenecen a la escena activa. Las pruebas de sombras específicas de la ciudad se mantienen allí. Montaña: WASD desplaza el objetivo, arrastrar orbita, rueda acerca/aleja; la cámara es el ancla física de esta demo, no un personaje. El relieve procedural comparte una cuadrícula de 33² alturas por tile de 64 m entre render y colisiones. En la versión 0.2.4 las 100 regiones visuales (204.800 triángulos de terreno) estaban residentes; desde 0.3.24 el terreno utiliza streaming visual. Las físicas se cargan por regiones alrededor del ancla. El pasto y las rocas comparten geometría por instancing. Los presets de vegetación activan una fracción determinista de grupos (25%, 70%, 100% aproximadamente), ajustable con Densidad; los grupos inactivos conservan sus entidades CPU, pero no se registran en los lotes gráficos activos. En 0.2.4 todavía no era streaming visual ni terreno AAA fotográfico. La niebla es exponencial por distancia y se aplica a materiales PBR iluminados; no es volumetría con sombras ni rayos de sol. `renderer.fog = {enabled:true,color:[.38,.46,.53],density:.006}`. Los shaders de material y culling conservan el layout de cámara compartido ampliado a 256 bytes. `Mountain audit JSON` compara la altura visual interpolada con un raycast físico y registra el estado del streaming y los recursos.

### BVH en Worker

`import {cookTriangleMeshAsync} from './src/engine.js'` permite cocinar un collider fuera del hilo principal con `{signal,maxTriangles}`. Devuelve el mismo formato de asset que `cookTriangleMesh`; no modifica ni transfiere los arrays originales del usuario, sino copias. Las salidas se transfieren sin nueva copia. Un Worker temporal por trabajo; el streaming limita los trabajos simultáneos mediante `maxPending`, cancela los innecesarios y termina los Workers al completar o cancelar. Activar con `engine.physics.streaming.configure({source, cookInWorker:true, ...})`; el proveedor devuelve el payload trimesh existente. No hay fallback silencioso a cocción síncrona si Worker falla. La región queda no disponible y puede reintentarse. El modo síncrono se conserva para tests y escenas pequeñas. La auditoría `Mesh worker CPU audit JSON` compara buffers exactos, verifica la carga asíncrona y liberación de residencia; mide tiempo de envío y tiempo total (incluye creación Worker). No mide heap ni coste móvil. El solver dinámico, Rapier WASM y colisiones rotadas siguen pendientes.

### 0.2.3 — Triangle Mesh Colliders y BVH

`import {cookTriangleMesh} from './src/engine.js'`: prepara una geometría física indexada una sola vez. Recibe posiciones XYZ Float32Array y triángulos Uint16Array o Uint32Array. El resultado posee buffers propios, se debe tratar como inmutable y se puede compartir entre entidades. `entity.addComponent('collider',{type:'trimesh',asset})` crea un collider estático; esta primera versión permite traslación, no rotación/escala (hornear esas transformaciones en los vértices previamente). Mallas exclusivamente estáticas y sólidas (no triggers). Son superficies de dos lados, no sólidos volumétricos; evitar colocar cuerpos penetrando en la geometría. Los raycasts, spherecasts, cápsulas verticales de personaje y barridos AABB reutilizan el narrow phase de triángulos del heightfield. No hay solver dinámico-dinámico.

El streaming físico acepta `{type:'trimesh',positions,indices,boxes?}`. Posiciones XZ relativas al origen del tile, Y mundial; no pueden cruzar sus límites. Cajas opcionales en coordenadas mundiales como antes. `maxMeshTrianglesPerChunk` (16384) y `maxResidentMeshBytes` (4 MiB) limitan el asset residente (vértices, índices y BVH), no el heap ni el espacio de construcción temporal. El BVH se cocina síncronamente al instalar la región; para producción aún falta cocción fuera del hilo principal, serialización precalculada y deduplicación de assets entre regiones. Mantener las regiones pequeñas. Una región fallida no se marca como lista. Las consultas solo ven regiones residentes. El proveedor debe evitar conservar todo el mundo en memoria.

Auditoría `Mesh collider CPU audit JSON`: túnel subdividido con piso, techo y pared; comprueba consultas, movimiento, reutilización del asset y liberación de streaming. El contador de candidatos corresponde a una consulta local, no a todos los contactos del tick. Sin nuevos shaders ni dependencias. Rapier WASM y solver general siguen pendientes.

### 0.2.2 — Heightfields físicos por regiones

El backend JS incorpora terrenos 2.5D estáticos, sin crear una entidad o collider por triángulo. El proveedor de streaming existente también puede devolver `{type:'heightfield',width,depth,heights:Float32Array,boxes?:Float32Array}`. Muestras en orden Z-major (`heights[z*width+x]`), alturas mundiales, límites XZ del tile; cada celda usa la diagonal entre (x+1,z) y (x,z+1). Las regiones vecinas deben compartir alturas y resolución de borde para evitar grietas. `boxes` opcional usa el formato de cajas existente. No se permite sobrehang/cuevas. Carga/descarga y colisiones independientes de render. Raycast, spherecast, cápsula del personaje y barrido de AABB consultan triángulos implícitos; no es un solver dinámico general. `maxHeightSamplesPerChunk` (66049 por defecto) y `maxResidentHeightBytes` (4 MiB por defecto) limitan muestras residentes; no incluyen transitorios, índices ni heap. Presupuesto debe cubrir todas las zonas de carga/retención necesarias; las regiones rechazadas quedan no disponibles hasta retry explícito. Las consultas solo ven regiones residentes. No teletransportar dentro/debajo del terreno; la superficie no representa un sólido volumétrico. La auditoría `Terrain CPU audit JSON` recorre colinas procedurales con 33² muestras por región y mide tiempos del tick. Rapier sigue pendiente: npm devuelve EAI_AGAIN. Sin cambios de shaders. Ver `docs/PHYSICS_STREAMING.md`.

### 0.2.1 — Streaming físico por regiones

Opt-in, independiente de cámara, render y LOD. El backend JS existente se conserva. `engine.physics.streaming.configure({source,chunkSize:32,loadRadius:1,retainRadius:2,maxChunks:49,maxResidentBoxes:8192})`. `source(x,z,{signal,chunkSize})` devuelve un Float32Array de cajas en coordenadas mundiales (cx,cy,cz,hx,hy,hz), `null` si la región está certificada vacía, o una Promise de uno de esos resultados. Las cajas deben estar contenidas horizontalmente en su tile. No se generan entidades ECS para ellas. Los recursos se instalan en el siguiente tick físico; las cargas síncronas pequeñas se instalan en el mismo tick. Utilizar `setAnchors([player,...])` para centros de interés explícitos; por defecto se usan los personajes activos. Los cuerpos con collider y personajes se congelan cuando su área requerida no está residente; para teletransportes, proyectiles rápidos o NPC remotos, preparar anclas/regiones por anticipado. Las consultas raycast/spherecast solo ven datos residentes; `streaming.ready({min,max})` permite consultar cobertura. No confundir no-hit con región descargada. `retryFailed()` habilita reintentos explícitos. `disable()` cancela solicitudes y libera referencias. El proveedor debe respetar AbortSignal y no mantener el mundo completo en memoria.

La auditoría CPU usa una superficie procedural plana de 1024² tiles, no una montaña real ni un benchmark móvil. Límites por cantidad de colliders y tiles; bytes reportados son equivalencia de payload Float32, no heap JS real. No incluye todavía heightfields, trimesh, solver dinámico, generación offline ni un backend WASM. Rapier y Jolt deben compararse en dispositivos reales; npm no estuvo accesible durante el desarrollo de esta versión. Ver `docs/PHYSICS_STREAMING.md`.

Motor propio en JavaScript ES Modules + WGSL, sin dependencia de motores gráficos, sin TypeScript y sin paquetes npm de ejecución. Nombre provisional. El objetivo a largo plazo es un motor AAA escalable; esta entrega es una primera sección vertical, no el producto final.

### 0.2.0 — Físicas y Character Controller

El componente nativo `character` representa un controlador cinemático con cápsula vertical y origen en los pies. No necesita un rigidbody ni un collider adicional. El tamaño de la cápsula se define en unidades del mundo y no depende de la escala del modelo gráfico. No combinar con un rigidbody activo. El nodo físico debe ser hijo directo de `world.root` (raíz identidad); colocar el modelo visual como hijo y animarlo independientemente.

```js
const player = engine.createEntity('Player');
player.transform.setPosition(0, 2, 0);
const controller = player.addComponent('character', {
    radius: .35, height: 1.8, speed: 4,
    stepHeight: .28, jumpSpeed: 5
});
// Desde un fixedUpdate o un sistema de input:
engine.physics.setCharacterMove(player, 1, 0); // dirección X,Z, persistente
engine.physics.jump(player); // pedido de salto consumido en el siguiente tick
// controller.grounded, controller.velocity, controller.collisionFlags
```

El controller aplica gravedad vertical, deslizamiento, recuperación limitada de penetraciones, subida de escalones y ground snap. `slopeLimit` (45° por defecto) clasifica las normales de contacto disponibles; todavía no hay colliders de rampas orientadas ni mallas de triángulos. `CollisionFlags` exporta `SIDES`, `ABOVE`, `BELOW`. El movimiento se procesa en fixed tick, no en el render. La política gráfica reconoce personajes y sus descendientes como dinámicos, conserva instancing rígido y no aplica LOD por defecto.

La física utiliza un índice espacial uniforme reutilizado para colliders estáticos (cajas AABB, esferas); las formas grandes se guardan aparte. Las transformaciones deben cambiar mediante setters y los colliders mediante `updateComponent` para invalidar correctamente el índice. Hay barridos AABB para rigidbodies dinámicos contra estáticos (incluida aproximación AABB para esferas), sphere casts con contacto redondeado, filtros de capas y triggers estáticos de enter/stay/exit mediante `physics.triggerEvents` del último tick. El sleeping se activa con `allowSleep:true`; `physics.wake(entity)` lo revierte. No se simulan colisiones entre cuerpos móviles, empujes, rotación física, plataformas móviles, articulaciones ni contactos de mallas/OBB. Los raycasts y sphere casts consultan colliders explícitos activos; el collider implícito de character no participa en esas consultas aún. Triggers son detección de solapamiento al final de cada tick, no barrido de trigger. El índice reduce narrow phase, pero todavía recorre los colliders estáticos para detectar cambios y las consultas públicas recorren colliders explícitos. La escena de prueba no añade colliders a la ciudad original.

Demo: `Escena de personaje` (WASD y Espacio; click en el canvas si el foco está en otro control), `Auditar físicas CPU` (escena aislada con 1.028 colliders, pruebas de escalón, pared, salto, trigger, sphere cast y cuerpo veloz). Métricas de física por tick en el panel. La escena es opcional y se cierra al ejecutar otras auditorías. No hay shaders WGSL nuevos. Las 138 pruebas automatizadas incluyen 14 nuevas pruebas de CPU. La prueba de renderizado real debe realizarse en navegador WebGPU.

### Arranque en Windows / Linux / macOS

En Windows: extraé el ZIP y ejecutá `START.bat` con doble clic. Requiere Node.js 20+. Abre el servidor local y solicita abrir el navegador predeterminado; si no se abre, ingresá a la URL que imprime la consola (normalmente http://127.0.0.1:8362/ para 0.3.62). Mantené la ventana del servidor abierta.

Arranque manual:

1. Extraer el ZIP. Abrir una terminal en la carpeta `webgpu-engine` (donde está `package.json`).
2. Tener Node.js 20+ instalado. No es necesario `npm install`.
3. Ejecutar:

```bash
npm start
```

4. Abrir http://127.0.0.1:8080/ en Chrome o Edge con WebGPU y aceleración gráfica disponibles. No abrir `index.html` directamente con `file://`.

Para usar otro puerto, en PowerShell: `$env:PORT=8090; npm start`. En bash: `PORT=8090 npm start`.

### Demo

Escena procedural de 2.576 instancias iniciales: 2.552 bloques, 12 esferas metálicas, piso, emisor, dos objetos de prueba de sombras y 8 esferas dinámicas. Orbitar arrastrando, zoom con rueda, WASD para trasladar el objetivo. El panel controla FPS 30/60/libre, escala interna, tone mapping, exposición, hora, GPU frustum culling, pantalla completa, sonido 3D, raycast y lectura diagnóstica de instancias visibles. La hora modifica luz y color de fondo; **no es todavía una atmósfera física**.

El navegador ejecuta un smoke test al arrancar: compilación de WGSL, validación de un frame y lectura de los contadores indirectos con culling activado y desactivado. El estado muestra un error si falla. El diagnóstico no bloquea el loop normal.

### Validación

```bash
npm test
npm run check
```

39 tests de CPU (incluyendo referencia matemática de Hi-Z y lógica con GPU simulada) y 27 archivos JS comprobados en el entorno de creación. Se verificó que el servidor local responde; el navegador gestionado bloqueó la navegación local (ERR_BLOCKED_BY_ADMINISTRATOR), por lo que **no se verificó aquí la ejecución GPU real**. Los FPS, visibilidad y VRAM deben medirse en hardware real. Las cifras de memoria son estimaciones de asignaciones propias, no VRAM total del sistema.

### API inicial

```js
import { Engine, boxGeometry } from './src/engine.js';
const engine = await Engine.create(document.querySelector('canvas'));
const mesh = engine.renderer.createMesh(boxGeometry());
const material = engine.renderer.createMaterial({ roughness: 0.6 });
const cube = engine.createEntity('Cube');
cube.transform.setPosition(0, 1, 0);
cube.addComponent('render', { mesh, material });
cube.addComponent('collider', { type: 'box' });
const camera = engine.createEntity('Camera');
camera.transform.setPosition(5, 4, 6);
camera.addComponent('camera', { target: [0, 0, 0] });
engine.camera = camera;
const light = engine.createEntity('Sun');
light.addComponent('light', { type: 'directional', direction: [-1,-1,-1], intensity: 3, castShadows: true, shadowDistance: 24 });
engine.start();
```

Cambiar componentes con `entity.updateComponent(type, patch)` y `setComponentEnabled`. Usar setters de Transform o `markDirty()` después de editar sus arrays. Para cambios estructurales, usar la API de entidades, no editar mapas internos directamente. El componente render usa geometrías centradas en origen con radio conservador. Los componentes personalizados son datos; sus sistemas se pueden registrar en `fixedSystems` / `frameSystems`. Los scripts de entidades se pueden adjuntar con la API siguiente.

### Documentación

- `docs/MASTER_PLAN.md`: requisitos y fases de aceptación.
- `docs/ARCHITECTURE.md`: contratos y limitaciones actuales.
- `docs/CODING_RULES.md`: reglas de desarrollo y auditoría.
- `CHANGELOG.md`: alcance de esta versión.

### Scripts de entidades

```js
import { Script } from './src/engine.js';
class Rotator extends Script {
    initialize() { this.angle = 0; }
    update(dt) {
        this.angle += dt * this.attributes.speed;
        this.entity.transform.setRotation(0, this.angle, 0);
    }
}
const handle = engine.scripts.add(cube, Rotator, { speed: 1 });
// handle.enabled = false;
// engine.scripts.remove(cube, handle);
```

También se admite `entity.addComponent('script', { scripts: [{ type: Rotator, attributes: { speed: 1 } }] })`. Los hooks síncronos opcionales son `initialize`, `onEnable`, `update(dt, alpha)`, `fixedUpdate(dt)`, `onDisable`, `destroy`. Los cambios de ciclo de vida se procesan en el siguiente paso del sistema. `update` sigue la frecuencia de render; `fixedUpdate` es independiente. El editor de scripts y la serialización de clases aún no están implementados. La demo contiene un script de luz orbital con un interruptor.

### Compatibilidad

El backend actual requiere WebGPU, un adaptador disponible y localhost o HTTPS. Se detectan las capacidades, no la marca del navegador. No se garantiza compatibilidad con navegadores/dispositivos sin WebGPU. El posible backend WebGL2 opcional de compatibilidad se evaluará antes de implementarlo, con componentes compartidos y renderizador reducido, sin prometer paridad AAA.

### Sombras 0.0.3

- Directional, Spot y Point (seis caras). Una direccional y hasta 32 luces locales en el renderer actual; límite compartido configurable de hasta 8 vistas de sombra, asignadas en orden de luces. El Point cuesta seis vistas.
- Depth32float texture array, resolución global seleccionable, PCF de comparación bilineal (una consulta) o 3×3, bias de profundidad, normal bias, suavidad e intensidad por luz. No CSM, PCSS, atlas por resolución individual ni GI todavía.
- Cada vista ejecuta el mismo compute shader de frustum culling con sus propios planos y usa el mismo buffer de instancias que el pase principal. Las listas/argumentos auxiliares se reutilizan entre vistas. No se usa la lista visible de cámara para calcular sombras.
- Caché conservadora: reusa mapas si la matriz, la identidad de la luz y la revisión de emisores de sombra no cambian. Cualquier cambio de un caster invalida las vistas; no hay invalidación espacial por luz todavía. La direccional usa una proyección ortográfica centrada en el objetivo con snapping de texel, no cascadas; `shadowDistance` es su semiextensión (en metros), no una distancia radial a cámara.
- Desactivar sombras libera mapas y buffers de visibilidad auxiliares; permanece una textura auxiliar 1×1 (4 bytes estimados) y un uniforme compartido. El uso estimado de los mapas es resolución² × 4 × vistas; no es VRAM real del driver.

```js
cube.updateComponent('render', { castShadows: true, receiveShadows: true });
light.updateComponent('light', { castShadows: true, shadowDistance: 24,
    shadowBias: .001, shadowNormalBias: .025, shadowSoftness: 1, shadowStrength: 1 });
engine.renderer.shadows.resolution = 1024;
engine.renderer.shadows.enabled = true;
```

Los renders proyectan/reciben por defecto; las luces deben habilitar `castShadows: true`. El panel activa Point por separado (por coste). El botón **Auditar sombras GPU** prueba ocho vistas a 256px, caché en escena detenida y liberación, y restaura los parámetros. No sustituye una prueba visual de sombras, ni certifica rendimiento de hardware. La prueba inicial verifica las dos vistas predeterminadas (sol y spot) y la visibilidad. La ejecución GPU en el entorno de creación sigue bloqueada por la política del navegador; pendiente de comprobar en hardware real. Clustered Lighting, IBL y CSM siguen pendientes. La versión 0.0.3 fue validada por el usuario con su auditoría de sombras.

### Hi-Z GPU Occlusion Culling — 0.0.4

La oclusión se activa cuando `renderer.occlusion.enabled` y `renderer.culling` están activos y existe algún render opaco marcado como oclusor. El render graph genera la profundidad de los oclusores con la cámara actual, reduce máximos 2×2 en una pirámide R32Float de media resolución (con padding conservador), y compacta instancias visibles por frustum + Hi-Z. No usa profundidad de una cámara anterior. Si la matriz VP, la revisión de oclusores y el tamaño no cambian, reutiliza la pirámide. Los oclusores se conservan en la lista visible principal cuando pasan el frustum; las sombras usan sus listas independientes. No hay lectura CPU de visibilidad durante el loop normal.

```js
wall.updateComponent('render', { occluder: true }); // opaco, geometría real
// Opcional: preservar un objeto aunque parezca ocluido.
player.updateComponent('render', { occlusionCull: false });
engine.renderer.culling = true;
engine.renderer.occlusion.enabled = true;
engine.renderer.occlusion.cache = true;
engine.renderer.occlusion.bias = 0.0002; // margen conservador en profundidad normalizada
```

Solo marcar como oclusores superficies realmente opacas; al añadir transparencia, alpha testing, animación/deformación de vértices o shaders personalizados, sus pases de profundidad deberán respetarlos o quedar excluidos. Por ahora todos los materiales del renderer son opacos. La selección automática de los mejores oclusores, backface culling robusto por material y GPU LOD se reservan para versiones posteriores. La proyección conservadora de esferas puede dejar visibles objetos totalmente ocultos, sobre todo los grandes y los cercanos a la cámara. Es preferible a descartar incorrectamente. El coste del prepass y la reducción puede superar el ahorro en escenas abiertas; usar los controles para comparar. Desactivar Hi-Z libera la pirámide y uniforme, y omite el prepass y sus dispatches; la textura de profundidad principal permanece (la necesita el renderer). El coste de las pipelines compiladas permanece.

**Auditar oclusión GPU** prueba una escena temporal aislada con 25 cajas detrás de una pared: espera 26 → 1 instancias, caché en segundo frame, 25 instancias al mover la pared detrás de cámara, 1 tras redimensionar, 26 si se desmarca la pared como oclusor, 0 bytes de pirámide al desactivar. Después compara ciudad congelada con frustum solo / Hi-Z / Hi-Z cacheado. Imprime `window.occlusionAudit` con estadísticas y restaura la escena y las opciones. Resultados de GPU de esta versión aún pendientes: Chromium gestionado bloqueó el acceso local, incluidas pruebas offline de carga. Los 28 tests verifican CPU, la referencia matemática y mocks, no la compilación real WGSL ni los FPS. La auditoría GPU de sombras sigue disponible y desactiva temporalmente Hi-Z para comparar con 0.0.3.

### 0.0.5 — métricas GPU, descarte de luces y PBR de superficie

El panel muestra una muestra asíncrona cada 600 ms, tomada de los argumentos indirectos GPU del pase principal. Se puede apagar con «Métricas GPU». No son contadores de fragmentos ni de invocaciones reales de vertex shader: triángulos = índices / 3 × instancias visibles; vértices = vértices almacenados en la malla × instancias visibles (el caché de vértices, clipping y rasterización pueden cambiar el trabajo real). No incluyen sombras, prepass ni triángulo de presentación. La antigüedad de muestra es visible.

```js
renderer.geometryMetricsInterval = 600; // 0: desactivar muestreo continuo
renderer.lightCulling = true;
renderer.captureGeometry = true; // solicitar desglose frustum/Hi-Z en el próximo render
renderer.render(camera);
const geometry = await renderer.measureGeometry();
console.log(geometry);
```

`engine.audit().geometry` contiene la última muestra periódica. Si no se solicitó el contador extra de Hi-Z en el frame, el desglose es `null`, nunca cero inventado. El test de oclusión imprime `Occlusion GPU geometry JSON` completo y compara ciudad fría, frustum caliente y Hi-Z cacheado. No se espera que los draw calls disminuyan al reducir instancias en un grupo.

Descarte conservador de Point/Spot: se excluyen luces sin intensidad positiva o cuya esfera de influencia no toca el frustum; no se registran sus sombras. Se conserva una luz con origen fuera de pantalla si su alcance toca el frustum. No descarta luces por ocultación detrás de paredes, todavía no hay prueba de contribución indirecta o por habitación. El límite de 32 luces locales sigue vigente hasta clustered lighting.

```js
const normal = renderer.createTexture(w, h, normalRGBA, {colorSpace:'linear'});
const orm = renderer.createTexture(w, h, ormRGBA, {colorSpace:'linear'});
const mat = renderer.createMaterial({texture: albedo, normalMap: normal, ormMap: orm,
    metallic: 1, roughness: 1, normalScale: 1, aoStrength: 1});
```

Albedo sRGB por defecto; datos normales y ORM deben ser lineales. ORM usa R=occlusion (afecta ambiente), G=roughness y B=metallic (multiplican los factores de material). Normal map tangent-space +Y mediante derivadas, sin buffer de tangentes; UV degeneradas preservan normal geométrica. La demo usa mapas procedurales en el suelo. Sin mipmaps ni compresión todavía. Transparencias, alpha test, materiales WGSL personalizados y GLB siguen pendientes; requieren compatibilidad correcta con pases de profundidad y sombras. No se ha validado todavía la compilación GPU de esta versión en navegador: Chromium del entorno devuelve ERR_BLOCKED_BY_ADMINISTRATOR. 34 pruebas CPU/mocks y 25 archivos JS verificados.

### 0.0.6 — Clustered Forward+

Lista de luces locales con crecimiento geométrico bajo demanda, presupuesto configurable de 4.096 por defecto y límites del adaptador. Se reemplaza el límite anterior de 32; el buffer inicial conserva 32 entradas. El máximo de mapas de sombra continúa siendo ocho. Directional y ambient permanecen fuera de las listas de luces locales.

```js
renderer.maxLocalLights = 4096;
renderer.clusters.enabled = true;
renderer.clusters.minLights = 8; // por debajo, ruta directa sin compute
renderer.clusters.tileSize = 96; // tamaño orientativo de tile, ajustado al presupuesto
renderer.clusters.depthSlices = 16;
renderer.clusters.maxBytes = 8 * 1024 * 1024;
const geometry = await renderer.captureGeometryNow(camera); // fuerza ambos contadores
```

La GPU asigna Point/Spot a clusters 3D con profundidad logarítmica y pruebas conservadoras de esferas. Un único shader PBR usa la lista local o la lista global. Si un cluster supera 64 candidatos, se usa la lista completa, sin eliminar luces por saturación del cluster. La ruta directa reserva solo una palabra auxiliar (4 B) y el uniforme compartido (112 B). La asignación se reconstruye cada frame activo; la caché y las listas compactas son optimizaciones futuras. No es todavía culling de luces por paredes ni descarte de clusters sin receptores visibles. El rendimiento depende de la distribución de luces, la resolución y la GPU.

El panel permite añadir 96 luces y cambiar entre iluminación agrupada/directa. **Auditar iluminación GPU** detiene el juego y compara imágenes HDR (tolerancia de una unidad de código FP16 por canal) con luces distribuidas y superpuestas; informa candidatos promedio, clusters saturados y capacidad de luces. La auditoría lee buffers solo bajo demanda y restaura las opciones. `Cluster GPU audit JSON` es el resultado a compartir. `Medir geometría GPU` ahora fuerza un render con contadores frustum/Hi-Z activos.

Validación de esta entrega: 39 pruebas CPU/mocks, 27 archivos JS comprobados; Chromium bloqueó el acceso a localhost, por lo que compilación/ejecución WGSL y comparación HDR siguen pendientes en GPU real.

### 0.0.7 — HDR environment + profiler

The demo exposes **Frame time ms** (elapsed time between scheduled game frames), **CPU gameplay ms** (scripts, fixed physics, game callbacks and audio update accumulated between rendered frames), **CPU submit ms** (renderer preparation and submission), and **GPU render ms** (timestamp span from first to last recorded GPU pass, including intervening work; excludes browser presentation and CPU). GPU timing is optional (`timestamp-query` feature) and sampled asynchronously at 600 ms in the demo. Individual pass times are summed by label; Hi-Z mips are aggregated. Samples can be quantized by the browser and delayed. No synthetic GPU timing is used. Engine audits can inspect `engine.audit().gpuTiming`. Disabled sampling incurs no timestamp encoding or readback (previously allocated diagnostic buffers remain reusable until disposal).

```js
engine.renderer.profiler.interval = 600; // 0 disables sampling
const env = engine.renderer.environment;
env.enabled = true;
env.intensity = 1;
env.background = true;
env.useProcedural();
// await env.loadHDR('/assets/environment.hdr', { size: 64 });
// env.setHDR(width, height, linearRGBFloat32, { size: 32 });
```

The initial global environment uses cosine-convolved SH (9 coefficients), a GGX-prefiltered RGBA16F cube, and an approximate split-sum specular BRDF. It replaces the legacy ambient contribution when enabled, rather than adding a second diffuse ambient term. Directional and local lighting remain independent. The procedural sky is an artistic gradient, not a physical atmosphere. The demo varies its intensity with time of day; it is not dynamic GI. The HDR decoder supports standard Radiance RGBE `-Y +X` with modern scanline RLE or uncompressed data (not legacy repeat markers or alternative orientations). Source CPU data is retained for rebuilding; baking runs synchronously only when source/resolution changes or after re-enabling. Cube sizes up to 64 are intentionally conservative. Default 32 has 65,520 bytes including mip levels. Disabled IBL retains a 48-byte fallback cube. Local reflection probes, parallax correction, screen-space reflections, DDGI and physical sky remain pending.

Use **Auditar tiempos GPU**, **Auditar IBL GPU**, **Auditar iluminación GPU** and **Auditar oclusión GPU** in the demo. IBL audit compares primary HDR pixels with the environment enabled/disabled; it detects changes, not physical accuracy. Actual WebGPU shader compilation and rendering must be verified on a supported browser; the development container's Chromium navigation is blocked by policy.

### 0.0.8 — Material texture residency y KTX2

- Mipmaps RGBA8 al cargar, promedio lineal para sRGB, opción `normal:true` para normal maps lineales. Coste inicial CPU; no por frame.
- KTX2 2D LDR (subset: RGBA8, BC1/2/3/7, ETC2 RGB/A1/RGBA y ASTC LDR) con bloques GPU directos, sin supercompresión adicional. Solo orientación `rd`; no cubemaps, arrays, HDR, BC5/BC6H ni KTX2 con Zstd nativo. Para archivos universales ETC1S/UASTC LDR, adaptador Basis opcional. El JS/WASM no se incluye (red no disponible); instrucciones en `vendor/basis/README.md`. Codec real no validado; la demo funciona sin él. Si el formato nativo no es admitido, se rechaza con mensaje explícito.
- Detección de features WebGPU, sampler anisotrópico 4×, mipmaps, deduplicación con hash + comparación exacta. Las texturas idénticas comparten su handle y residencia; si se quiere una calidad distinta se puede crear con `baseMip` distinto.
- `renderer.createTexture()` conserva la API de material pero retorna un **handle** estable, no un GPUTexture crudo. Se accede a la asignación actual por `handle.texture`; no conservar esa referencia si se cambia la residencia. `handle.createView()` delega en la asignación actual. El motor rehace bind groups de materiales afectados.
- Presupuesto de texturas de materiales (128 MiB por defecto), reducción física de mip base al cargar o bajar el presupuesto; restauración explícita. Fuentes/mips en CPU; reportes de RAM de datos y memoria GPU lógica. No hay todavía streaming por distancia/página, expulsión LRU, ni presupuesto global inteligente de VRAM. Durante una sustitución pueden coexistir temporalmente dos asignaciones. En formatos comprimidos la dimensión base debe estar alineada al bloque.

```js
const r = engine.renderer;
const t = await r.loadKTX2(await (await fetch('assets/stone.ktx2')).arrayBuffer(), {colorSpace:'srgb'});
const material = r.createMaterial({texture:t});
r.textureManager.setMip(t, 1); // reduce asignación física
r.textureManager.setBudget(32 * 1048576);
console.log(engine.audit().textures);
// Para ETC1S/UASTC: primero instalar el codec local y ejecutar
// await r.textureManager.enableBasis('/vendor/basis/');
```

La demo importa albedo KTX2, cambia mip residente del suelo y compara bytes en «Auditar texturas GPU» (256² RGBA8 full 349524 bytes, mip 2 21844 bytes, restauración y deduplicación; además prueba bloques comprimidos disponibles). Usar presupuesto >= 1 MiB para la prueba. Las cifras son datos lógicos sin overhead driver. No confundir ahorro de bytes con FPS.

### 0.0.9 — GPU LOD + GLB estático

- Los LOD se seleccionan por diámetro proyectado en píxeles internos después de frustum/Hi-Z. Un compute dispatch adicional por grupo con LOD, sin readback en frames normales. Un buffer de índices visibles segmentado por nivel y argumentos indirectos propios. Sombras y oclusores conservan LOD0; física no cambia. LOD global desactivable, y por componente `lod:false`.
- Creación automática opcional en un Web Worker reutilizado mediante clustering de vértices (aproximación inicial, sin garantía de error geométrico ni preservación perfecta de costuras). Una tarea por mesh; hasta 3 niveles inferiores; no simplifica meshes pequeños. Si se proporcionan LOD manuales, estos prevalecen. Los niveles comparten material y se reutilizan por todas las instancias del mesh base.
- Los contadores del pase principal distinguen instancias por LOD y triángulos ahorrados, conservando las estadísticas de frustum/Hi-Z. Cada LOD añade un comando indirecto por grupo; un comando vacío sigue contabilizado.
- GLB 2.0 autocontenido estático: buffers, accessors intercalados, índices, posición, normales, UV0, jerarquía y matrices TRS, primitivas triangulares, texturas embebidas PNG/JPEG y KTX2 compatible, PBR opaco, normal y metallic/roughness, AO si comparte mapa ORM. Los modelos con skinning/morph/animación o alpha blend/mask se rechazan explícitamente. No incluye Draco, Meshopt, sparse accessors ni extensiones requeridas distintas de KHR_materials_unlit/KHR_texture_basisu. Sampler global, AO independiente/emisión no soportados (warnings), otros atributos y extensiones opcionales pueden no representarse. El sistema de importación todavía no tiene ciclo de vida completo de assets ni liberación transaccional de texturas; usarlo como API inicial.
- La selección LOD no usa histéresis todavía; pueden existir saltos visuales. No incluye impostores ni atlas de impostores. El plan del baker se describe en docs/LOD_IMPOSTORS.md.

```js
const mesh = engine.renderer.createMesh(geometry, {autoLOD:true, lodOptions:{ratios:[.5,.2],thresholds:[100,35]}});
await mesh.lodReady;
// O niveles propios (geometrías de menor complejidad, mismo espacio/material):
engine.renderer.lod.set(mesh, [meshLOD1, meshLOD2], [100,35]);
const model = await engine.loadGLB('assets/model.glb', {autoLOD:true});
model.root.transform.setPosition(0,0,0);
await model.lodReady; // opcional; no impide visualizar LOD0 durante la generación
```

Demo: `GPU LOD`, `Importar GLB estático`, `Auditar LOD GPU`. El audit aísla una esfera y compara los niveles según distancia. Las texturas Basis requieren ambos binarios locales con soporte KTX2.

Archivo de prueba incluido: `examples/assets/lod-sample.glb` (dos nodos con una misma malla de esfera, generada proceduralmente por este proyecto). Importarlo desde el selector GLB. Pruebas: 63 CPU/unit tests. El navegador del entorno de desarrollo bloqueó localhost con `ERR_BLOCKED_BY_ADMINISTRATOR`; ejecución real de GPU pendiente de validar.

### 0.0.10 — Impostores nativos (alpha)

El motor genera una captura por combinación de malla y material, compartida por todas sus instancias. Los modelos GLB estáticos elegibles se encolan automáticamente. Para objetos creados mediante API, la detección predeterminada exige 64 triángulos y dos instancias compatibles; se puede ajustar o solicitar un bake explícito.

```js
const im = engine.renderer.impostors;
im.enabled = true;
im.auto = true;
im.threshold = 12; // diámetro proyectado en píxeles
im.budgetBytes = 16 * 1024 * 1024; // presupuesto de páginas del atlas
im.jobsPerFrame = 1;
im.request(mesh, material); // opcional: fuerza el trabajo si aún no existe
entity.updateComponent('render', {impostor: false}); // conserva LOD de malla
```

- Atlas: 384 × 256 por mapa, 4 assets por página, 6 vistas por asset, tile 64 × 64 con margen de 4 píxeles y 3 mip levels. Albedo sRGB, normal local y ORM; 1.4765625 MiB estimados por página (sin uniformes ni scratch).
- El quad se comparte y se instancia. El shader selecciona la vista cardinal más cercana y orienta el billboard hacia la cámara en el espacio local. Se conserva el tintado de instancia y PBR dinámico. Dos triángulos por impostor en el pase principal.
- Los LOD de malla manuales no se reemplazan; el impostor se añade como último nivel. Si no hay memoria o captura válida, se conserva la malla. Los oclusores y proyectores de sombras permanecen en LOD0.
- Desactivar impostores libera atlas, uniformes y quad. Los datos transitorios del baker se liberan cuando termina la cola. `im.clear()` elimina caché y permite regenerar; los cambios de texturas mediante API invalidan la captura.
- El presupuesto se aplica a las páginas nuevas, no a toda la VRAM; reducir el límite no expulsa páginas existentes automáticamente. No existe todavía caché persistente, compresión de atlas, blending entre vistas, reconstrucción de profundidad ni garantía de equivalencia visual. Los impostores son para objetos estáticos opacos lejanos, no para personajes animados. Un bake por frame es un límite de trabajos, no de milisegundos. Su coste GPU no está incluido en el profiler del render principal.

### Validación en GPU

Abrir START.bat. Probar el umbral 12/24/48 px y comparar las estadísticas de impostores y los triángulos. Ejecutar «Auditar LOD GPU» y «Auditar impostores GPU»: la última coloca una esfera aislada en seis direcciones, compara su cobertura con el fondo, verifica dos triángulos y el retorno al LOD de malla. Copiar `LOD GPU audit JSON` y `Impostor GPU audit JSON`. El coste total depende del fill-rate y del número de mapas, no sólo de los triángulos evitados.

Basis sigue opcional, pendiente de los archivos locales JS/WASM.

### 0.0.11 — Intelligent LOD policy y diagnóstico

- Los LOD automáticos guardan una estimación de desplazamiento máximo de los vértices agrupados respecto del diámetro de la malla original. Los umbrales se calculan por perfil y se limitan para que permanezcan descendentes; esto no es una garantía de error de superficie ni de silueta.
- Perfiles `quality`, `balanced` (predeterminado), `performance`. Cada cámara usa el FOV, resolución interna y profundidad de la esfera envolvente. La profundidad estimada de transición se muestra para una esfera de radio 1 unidad.
- En la demo, «Transiciones LOD» permite umbrales manuales globales por píxeles para los assets sin umbral explícito. Los umbrales de malla especificados por asset prevalecen; el último impostor se limita para conservar el orden. En código también se admiten distancias por asset.
- El diagnóstico pinta el nivel realmente enviado por la GPU: verde LOD0, azul LOD1, amarillo LOD2, violeta LOD3, rojo impostor. No agrega pases ni draw calls, usa un uniforme de 16 bytes por color (80 bytes compartidos). Desactivar para juzgar la calidad de la iluminación y medir rendimiento normal.
- «Vista de prueba LOD» crea una cámara y esferas temporales a profundidades calculadas para mostrar cada nivel, incluyendo impostor si está disponible. Cerrar y reabrir si cambia el perfil/resolución; no es un benchmark.
- Umbrales GPU se suben sólo al modificar política, proyección o asignación del batch. No se incorpora una lectura GPU bloqueante. Sombras y oclusores siguen en LOD0.

```js
const lod = engine.renderer.lod;
lod.configure({mode:'auto', profile:'balanced'});
lod.configure({mode:'manual', thresholds:[150,60,24], impostor:16});
lod.debug = true;
// Umbrales explícitos de pantalla por asset: no cambian con los perfiles globales.
lod.set(meshLOD0, [meshLOD1,meshLOD2], [100,35]);
// Alternativamente, distancias euclidianas desde cámara al centro del bound, en unidades de mundo.
lod.setDistances(meshLOD0, [meshLOD1,meshLOD2], [20,60], {impostorDistance:120});
// Sin impostorDistance se mantiene el criterio de píxeles para el último nivel.
engine.renderer.impostors.threshold = null; // perfil automático; número para override de píxeles
console.log(lod.describe(meshLOD0, {radius:1, height:1080, fov:60}));
```

Pendientes: histéresis, transición dither/crossfade, error de superficie medido, LOD de sombras, coste GPU real comparado en la misma escena, atlas comprimidos y reconstrucción de profundidad. Basis sigue opcional sin binarios incluidos.

### 0.0.12 — Estabilidad de auditorías, movilidad y atlas

- Las auditorías cierran la vista de prueba LOD, usan política automática equilibrada en las pruebas LOD/impostor y restauran los ajustes. Las operaciones asíncronas del panel son exclusivas; se registran contadores y umbrales detallados si falla una prueba. No es una confirmación de que el fallo intermitente haya desaparecido en hardware real.
- `render.mobility`: `'static'` o `'dynamic'`; si no se especifica, se infieren cuerpos rígidos, scripts, controladores y ancestros. Los objetos movidos desde scripts externos deben marcarse explícitamente dinámicos. Las entidades con componentes de deformación no usan estos LOD/impostores. La animación esquelética todavía no está implementada.
- Estáticas: LOD e impostores automáticos si existe geometría derivada compatible. Dinámicas rígidas: instancing conservado, LOD/impostores opt-in. Los colliders no cambian.
- Cada página de atlas contiene 4 combinaciones malla/material (24 vistas), tres texturas PBR y 3 mips. Se llena antes de crear otra, bajo el presupuesto; se actualizan solo los mips del slot nuevo (25% de los píxeles por página). No se reconstruyen los otros slots. Todavía no hay compresión de atlas, expulsión LRU ni agrupamiento de distintas variantes materiales en un solo draw.

```js
entity.updateComponent('render', { mobility:'dynamic', lod:true, impostor:false });
// Para una malla rígida que se mueve pero cuyo aspecto es compatible con el proxy:
entity.updateComponent('render', { impostor:true });
```

Para verificar: cerrar todas las versiones previas del servidor, arrancar START.bat de 0.0.12, comprobar el número de versión, abrir vista LOD y ejecutar la auditoría de impostores y la de LOD (se cierra la vista automáticamente). Repetir con los perfiles manual y automático. Comprobar también sombras, clustering y Hi-Z. Validación real de GPU pendiente.

### 0.1.0 — Postprocesado HDR de bajo coste

`engine.renderer.postprocessing` es un sistema nativo del Render Graph. No modifica el buffer HDR principal ni las auditorías de geometría. Por defecto el runtime deja los efectos opcionales apagados; la demo activa SSAO y bloom de baja resolución.

```js
const post = engine.renderer.postprocessing;
post.enabled = true;
Object.assign(post.ao, {enabled:true, quality:'low', radius:1, strength:.65});
Object.assign(post.bloom, {enabled:true, mode:'classic', quality:'low', threshold:1, intensity:.18});
Object.assign(post.streak, {enabled:true, intensity:.16, length:5});
Object.assign(post.flare, {enabled:true, hdr:true, intensity:.75});
post.vignette.enabled = true;
post.debug = 'ao'; // 'none', 'ao', 'bloom', 'streak'
light.lensFlare = true; // componente light, no entidad
light.flareRadius = .3; // opcional, radio físico de la superficie luminosa
```

- SSAO de 4 muestras de oclusión en baja (1/4 de ancho y alto) y 8 en alta (1/2), con reconstrucción en espacio de vista, normales desde profundidad y composición sensible a bordes. Es SSAO de composición, no GTAO ni iluminación indirecta aislada: oscurece el color HDR total, incluidas contribuciones directas. No usa un G-buffer adicional.
- Bloom HDR clásico con umbral suave o dispersión sin umbral (mezcla aproximada conservativa). Extracción reducida y blur separable; las dos superficies se reutilizan en ping-pong. El modo anamórfico utiliza la misma extracción y corre antes de sobrescribirla. No es un sistema de volumetría 3D.
- Lens flare inicial: una fuente prioritaria visible en pantalla por cámara, seleccionada entre luces con `lensFlare:true` y un candidato brillante extraído del HDRI. La visibilidad se calcula en GPU con cinco muestras de profundidad del frame actual en una textura 1x1; completamente oculto = cero destello. El bloom usa radiancia visible, no esta máscara. No hay todavía varios flares simultáneos, estabilización temporal, ghost textures personalizadas ni garantía de detectar todos los soles HDRI (el cubemap actual puede perder detalles de fuentes pequeñas).
- Viñeta integrada. Composición y tone mapping en un único pase final. Con todo apagado, ruta base sin muestreo de efectos, sin targets exclusivos y sin preservar profundidad para post. Los parámetros y grupos se actualizan cuando cambian. Si los shaders opcionales fallan en inicialización, se notifica el error y se conserva la ruta base de tone mapping.
- Profiler: pases etiquetados, bytes adicionales y número de pases en el panel. `postBytes` excluye el uniforme y la textura mínima de compatibilidad. A 1920x1080, SSAO bajo y bloom bajo necesitan tres superficies RGBA16F de 480x270 (~2.97 MiB teóricos). No son timings medidos.
- Diagnóstico: `Auditar post GPU` comprueba oclusión ambiental, señales HDR de bloom y streak, visibilidad y ocultamiento del flare y liberación de targets. Repite en tu dispositivo y consulta `Post GPU audit JSON`.
- Próximos pasos: exposición automática, AgX, LUT, antialias temporal, bloom multiescala, lens flares múltiples, mejor preservación del sol del HDRI, specular AA/glints y volumetría real.

Validación: 90 pruebas CPU/lógica de recursos y 49 archivos JavaScript con sintaxis verificada. El navegador del entorno de desarrollo bloquea el acceso de prueba; no hay certificación GPU ni medición de rendimiento de esta versión.

### 0.1.1 — Presets cinematográficos, adaptación ocular y anamórfico continuo

Los efectos SSAO, bloom, anamórfico, lens flare, viñeta, exposición automática y corrección de color comparten cuatro modos: rendimiento (`performance`, predeterminado), equilibrado (`balanced`), realista (`realistic`) y manual (`manual`). El preset no modifica la activación de cada efecto; ajusta sus parámetros e intensidad inicial. La intensidad puede modificarse en todos los modos. Manual conserva los valores actuales al seleccionarse.

```js
const post = engine.renderer.postprocessing;
post.preset('performance'); // todos los efectos, sin activarlos
post.preset('realistic', 'bloom'); // solo uno
post.bloom.enabled = true;
post.bloom.intensity = 0.12;
post.preset('manual', 'streak');
post.streak.enabled = true;
post.streak.length = 5; // entero 1–5, longitud relativa a la resolución del efecto
post.autoExposure.enabled = true;
post.autoExposure.compensation = 0; // EV
engine.renderer.tonemap = 'agx'; // aproximación analítica, opcional
```

- Bloom físico sin umbral por defecto y clásico disponible en manual. SSAO de 4/8 muestras y profundidad reconstruida.
- Anamórfico: extracción propia de altas luces, dos convoluciones horizontales triangulares solapadas, sin copias separadas del impulso ideal; reutiliza el scratch de bloom si ambos tamaños coinciden. Un pase reducido adicional respecto a 0.1.0 cuando ambos efectos están activos.
- Exposición automática: 64 muestras de luminancia logarítmica, un workgroup de compute por frame activo, adaptación exponencial con dos velocidades y límites. El multiplicador manual sigue disponible. Sin readback en gameplay. No es histograma completo ni mide todos los píxeles; puede omitir luces muy pequeñas.
- AgX aproximado y corrección de contraste/saturación integrados en la salida existente. Ver `docs/THIRD_PARTY.md`.
- Auditoría post ampliada: impulso sintético horizontal y convergencia de exposición. Los 16 bytes de estado de exposición se contabilizan en la memoria general; `postBytes` refleja los render targets adicionales y puede ser cero.

Validación: 94 pruebas CPU/mock, 50 archivos JS comprobados; servidor HTTP y ZIP verificados. WebGPU real pendiente por bloqueo del navegador del entorno. Los perfiles son puntos de partida, no benchmarks móviles. LUT 3D, bloom multiescala, SSAO aplicado solamente a luz indirecta y materiales avanzados siguen pendientes.

### 0.1.2 — LUT de color nativa y benchmark post GPU

- Siete looks originales generados bajo demanda por el motor, sin descargas ni assets externos: Natural, Cinematográfico, Cálido, Frío, Teal & Orange, Vintage y Blanco y negro.
- LUT 3D RGBA16F, interpolación trilineal por hardware y una única muestra en la composición final; sin nuevo pase. Estilo, intensidad y preset de calidad independientes. Rendimiento/Equilibrado: 17³; Realista: 33³; Manual: 17³ o 33³.
- La LUT activa ocupa 39.304 bytes (17³) o 287.496 bytes (33³); sólo una activa y liberada cuando se desactiva o su intensidad es cero. Se conserva una textura de compatibilidad de 8 bytes y, si existe, la última LUT importada en CPU.
- Carga de archivos .cube 3D (2–65 por eje) con TITLE, DOMAIN_MIN/MAX o LUT_3D_INPUT_RANGE. No admite tablas 1D ni shapers combinados. Los archivos deben ser LUT creativas para entrada y salida sRGB de pantalla (SDR), no LUT de conversión de cámara Log/HDR. Se aplican después de tone mapping y corrección de color, antes de la conversión necesaria al formato del canvas. Las salidas de pantalla se limitan a [0,1].
- `examples/assets/lut-test.cube` invierte R/B para verificar la importación. No es un look de producción.

```js
const post = engine.renderer.postprocessing;
post.lut.setLook('cinematic');
post.lut.enabled = true;
post.lut.intensity = 0.65;
post.preset('realistic', 'lut'); // 33³ para looks nativos; conserva estilo e intensidad
// const text = await file.text();
// post.lut.loadCube(text); // cambia a custom; conserva el estado enabled
```

### Validación de rendimiento

Activá los efectos que querés medir y pulsá **Comparar coste GPU de post**. El benchmark congela gameplay, mantiene la cámara y las resoluciones internas y de salida, y mide OFF / Rendimiento / configuración actual. Calienta cuatro frames por bloque, realiza 12 muestras por modo (dos bloques en orden inverso), espera timestamps exactos del frame y reporta P50/P95, coste incremental, bytes, pases y presupuesto a 30/60 FPS. El modo Rendimiento ajusta los presets de los efectos habilitados, no los activa automáticamente. No es un benchmark de FPS sostenido ni una emulación de hardware móvil: las entregas GPU se serializan para medir tiempos controlados. Repetir en dispositivos reales, a resolución nativa y reducida, con escenas complejas y pruebas térmicas sostenidas. Si no hay timestamp-query, el benchmark indica que no está disponible. No sustituye tiempos GPU por CPU.

**Auditar LUT GPU** comprueba una tabla RGB invertida, interpolación e intensidades 0/50/100% mediante una prueba aislada que comparte el mismo lookup WGSL. Enviar `LUT GPU audit JSON` y `Post benchmark GPU JSON` para validación. Antialiasing y sharpening quedan para una etapa posterior.

### 0.1.3 — Antialiasing espacial y sharpening

- Filtro direccional por contraste, inspirado en FXAA, de implementación propia (no es el código de referencia de NVIDIA); dos o cuatro muestras adicionales en bordes.
- Sharpening local limitado al rango de los vecinos, con atenuación en bordes de alto contraste; no es AMD CAS.
- Ambos comparten una textura LDR de 4 bytes/píxel a resolución interna y un solo pase adicional después de tone mapping/LUT. Sin MSAA ni historial temporal; no elimina todo el aliasing temporal.
- Desactivados por defecto, con presets e intensidad. Sin asignación cuando ambos están apagados o tienen intensidad cero.
- `post.aa.enabled = true; post.sharpen.enabled = true; post.preset('performance');`
- `Auditar AA y sharpening GPU`: prueba sintética aislada, conserva zona uniforme y comprueba cambios en bordes. `Screen GPU audit JSON`.
- Benchmark de post: 48 muestras por perfil, P50/P95 y ambos porcentajes de presupuesto. No simula hardware móvil.
- Referencias conceptuales: https://developer.download.nvidia.com/assets/gamedev/files/sdk/11/FXAA_WhitePaper.pdf y https://gpuopen.com/fidelityfx-cas/
- 106 pruebas CPU/mock; GPU real pendiente de validación.

### 0.1.4 — Calidad adaptativa automática

Activación opcional (desactivada de fábrica para no modificar proyectos existentes):

```js
engine.quality.configure({enabled:true,targetFPS:60});
console.log(engine.quality.report());
// Opcional: proteger la calidad de sombras, LOD o post:
engine.quality.configure({adaptShadows:false,adaptLOD:false,adaptPost:false});
// Restaurar ajustes del autor:
engine.quality.configure({enabled:false});
```

El objetivo efectivo nunca supera el límite FPS de `engine.setFPS`. El controlador usa las timestamp queries asíncronas existentes cada 600 ms (o el intervalo del profiler si es menor). Baja un nivel tras 3 muestras por encima del 85% del presupuesto GPU y recupera un nivel tras 8 por debajo del 62%, con enfriamientos de 3/8 segundos. Ignora muestras repetidas, antiguas, incompletas y anteriores al último cambio o reanudación. No modifica la frecuencia de simulación física.

| Nivel | Escala relativa al máximo del autor | Post elegible | Resolución máxima de sombras | LOD automático |
| --- | --- | --- | --- | --- |
| 0 | 100% | Original | Original | Original |
| 1 | 90% | Low | Original | Original |
| 2 | 85% | Low | Original | Original |
| 3 | 70% | Low | 512 | Performance |
| 4 | 50% | Low | 256 | Performance |

La escala absoluta mínima es .25. El controlador nunca aumenta el máximo de resolución configurado por el autor; las sombras no aumentan sobre su configuración original. Los efectos activos conservan su intensidad y estado; sólo AO/bloom/streak/AA con calidad alta y preset no manual se reducen. No modifica las distancias explícitas de LOD ni su perfil si el modo es manual; los umbrales en píxeles siguen dependiendo de la resolución interna. No toca LUT, texturas, físicas ni geometrías/atlas. Los parámetros efectivos se aplican temporalmente al renderizar desde el bucle normal de Engine y se restauran incluso si falla el render. Las auditorías de la demo suspenden el controlador y descartan sus muestras; las llamadas directas a `renderer.render` usan los ajustes del autor. La memoria se reasigna al siguiente render cuando cambia la escala.

Sin `timestamp-query`, se usa una heurística conservadora de intervalos entre frames: cuatro ventanas de 600 ms con mediana >125% del presupuesto y CPU medida por debajo del 65%. Sólo puede reducir calidad; no mide tiempo GPU ni recupera automáticamente. No garantiza FPS objetivo (CPU, compositor, refresco de pantalla y carga térmica pueden limitarlo). Si existe timestamp-query pero las muestras fallan, el control espera muestras válidas. No se realiza una clasificación de hardware ni detección por user agent.

La demo permite activar la calidad automática y elegir objetivo 30/60/120 FPS. «Auditar política adaptativa» simula sobrecarga y recuperación **en CPU**, registra las transiciones y el estado real del controlador por separado; no es un benchmark de hardware. Para evaluar el comportamiento real, activá la calidad automática, aumentá la carga de escena, y observá nivel, resolución interna y GPU ms. El benchmark de post se sigue ejecutando con los ajustes del autor, sin adaptación. Probar en teléfonos físicos es necesario.

### 0.1.5 — Materiales alpha y extensión WGSL

`createMaterial({alphaMode:'opaque'|'mask'|'blend', alphaCutoff:0.5, color:[r,g,b,a]})`.
Los modos son inmutables durante la vida del material; para cambiarlos crear otro material y reasignar el componente render. La opacidad multiplica alfa de textura, material e instancia. OPAQUE ignora alfa. MASK conserva instancing, LOD de malla y sombras recortadas; queda excluido como oclusor Hi-Z y de impostores automáticos hasta soportar cobertura alpha en el baker. BLEND usa mezcla HDR de alfa recto, orden por centro en espacio de cámara (lejos a cerca), depth test sin depth write, sin sombras propias; la geometría estática BLEND conserva LOD0, y la ruta de instancing ordenado se describe en 0.3.16; no resuelve transparencia entre triángulos de la misma malla ni geometrías interpenetradas. No hay framebuffer extra. SSAO y lens flares continúan usando profundidad opaca/recortada; BLEND no bloquea flares. GLB admite OPAQUE, MASK, BLEND y alphaCutoff (0–1); materiales aún a dos caras, sin transmisión/refracción física.

Extensión inicial de color base lineal (WGSL de confianza del desarrollador):
```js
const mat = await engine.renderer.createCustomMaterial(`
fn customSurface(base:vec3f, worldPosition:vec3f, uv:vec2f, normal:vec3f)->vec3f {
    return base * mix(vec3f(0.4),vec3f(1.0),0.5+0.5*sin(worldPosition.y*5.0));
}`, {roughness:0.7});
```
Comparte PBR, iluminación, sombras y bindings; compila una variante por fuente y modo de mezcla. El contrato de este hook solo admite personalización RGB, sin nuevos bindings, desplazamiento de vértices, cambios de alfa, descarte manual ni efectos de profundidad. No es un sandbox de shaders. Los materiales personalizados conservan LOD de malla e instancing según las restricciones del modo alpha; impostores deshabilitados para ellos. La compilación es asíncrona y un error rechaza la creación. Cache de pipelines hasta dispose. No incluye editor de nodos.

Demo: «Auditar materiales GPU» comprueba una composición de dos planos semitransparentes, alfa recortado transparente/sólido y color WGSL personalizado con comparación de valores HDR float16. Pruebas CPU y GPU simuladas no sustituyen la ejecución WebGPU real.

### Wind deformation

See [Wind receiver](docs/WIND_DEFORMATION.md) for component API, shader integration, culling and limitations.
